// Pinned agents: sessions of the user's kept for the long term. A pinned agent may be closed and
// still be listed, read and messaged by its name; a message turns it back on where it last ran
// (`wake`, a reopen on its machine under the profile and in the mode it last had) and goes once it
// is up. Which messages wake one: the user's own (an app, or a script through the client API,
// `session.send` and `session.wake`), a leader's, and a group's tag always; another of the user's
// agents' and another person's agent's as the settings say (`wakeOnAgents`, `wakeOnPeople`), else
// they are refused with why. A pinned agent may close itself once idle (`autoClose`, the
// settings' or its own over them) after `idleMinutes` with nothing to do: no turn running,
// nothing open in it, nothing waiting on the user or its own shells, no sub-agent at work. Claude's
// prompt cache lasts an hour, so an agent kept up past that saves nothing and only holds memory.
//
// The primary keeps them, one kv row per session in `pins`, replicated to the backups like the
// leaders, never the brain's and never in the cloud backup, with the settings under
// `pins.settings`. A pin is keyed by the cophylad session id, which a `/clear` and a reopen
// keep; it holds the machine the session runs on and the session as it was last seen, since no
// machine lists an ended session and a Claude session's name is not stored. Only the user's
// clients pin and unpin (`pin.*`, `pins.*`); every change is told as `pin.state` and `pins.state`.

import { PIN_IDLE_DEFAULT_MINUTES, PINS_MAX, PinsSettings, RpcError } from "@cophyla/protocol";
import type { NodeScope, Pin, Session } from "@cophyla/protocol";
import type { Bus } from "../bus.ts";
import { PINS_KV_NS, PINS_SETTINGS_NS } from "../grants/namespaces.ts";
import type { Logger } from "../log.ts";
import type { Store } from "../store/index.ts";

/** The settings until the user changes them: nothing closes by itself, and only the user's own, a leader's and a group's tag wake a closed agent. */
export const DEFAULT_PINS_SETTINGS: PinsSettings = { autoClose: false, idleMinutes: PIN_IDLE_DEFAULT_MINUTES, wakeOnAgents: false, wakeOnPeople: false };
const SETTINGS_KEY = "settings";
/** How often the idle agents are looked at. */
const SWEEP_MS = 60_000;
/** How long a wake waits for the session to come back before it gives up. */
export const WAKE_TIMEOUT_MS = 90_000;

/** Who a message that would wake a closed pinned agent is from. */
export type WakeBy = "user" | "lead" | "group" | "agent" | "people";

/** What a node's row says that decides whether its sessions may be pinned. */
export interface PinNode {
  name: string;
  scope: NodeScope;
  hands?: boolean;
}

/** What a pin keeps of its session: all but what is bulky or read afresh from the screen. */
export type PinnedSession = Pin["last"];

export interface PinsDeps {
  store: Pick<Store, "kv">;
  bus: Pick<Bus, "on" | "emit">;
  log: Logger;
  /** Whether this node keeps the pins: the primary, or a node in no cluster. */
  routes: () => boolean;
  /** Every live session this node knows: its own and its linked nodes'. */
  sessions: () => Session[];
  /** A session this node holds, live or ended (its store's), for pinning one that just ended. */
  stored?: (id: string) => Session | undefined;
  /** A node's row, this one's own included. */
  node: (id: string) => PinNode | undefined;
  /** Whether a node is linked now (this one always is): a machine whose link dropped lists its sessions as ended. */
  linked: (node: string) => boolean;
  /** Ends a session on its machine, as the user's End does. */
  stop: (s: Pick<Session, "id" | "node">) => Promise<void>;
  /** Why a session idle its time is left open after all, or undefined: one connected to another person's agent, whose connection its end would end. */
  keepOpen?: (s: Session) => string | undefined;
  /** Starts an ended session again where it left off, on its machine. */
  reopen: (s: { id: string; node: string }) => Promise<void>;
  now?: () => number;
  sweepMs?: number;
  wakeTimeoutMs?: number;
}

/** A session done for now: idle with nothing open in it, nothing it waits on, no sub-agent at work. */
export function restful(s: Session): boolean {
  if (s.status !== "idle" || s.waiting !== undefined || s.ask !== undefined || s.dialog !== undefined) return false;
  return !(s.subagents ?? []).some((a) => a.finished !== true);
}

/** Whether a status is work under way, whose end is something new for the user to read. */
function working(status: Session["status"] | undefined): boolean {
  return status === "busy";
}

/** What a pin keeps of a session. */
export function snapshot(s: Session, prev?: PinnedSession): PinnedSession {
  const { summary: _s, tags: _t, subagents: _a, dialog: _d, ...rest } = s;
  const name = s.name ?? prev?.name;
  return { ...rest, ...(name !== undefined ? { name } : {}) };
}

/** The fields of a kept session that are worth writing again when they change: not its activity's time. */
function shown(s: PinnedSession): string {
  return JSON.stringify([s.status, s.name, s.title, s.intent, s.cwd, s.profile, s.workspace, s.harness, s.native.id, s.native.terminal?.id, s.endedAt]);
}

export class Pins {
  private deps: PinsDeps;
  private log: Logger;
  private now: () => number;
  private prefs: PinsSettings;
  private timer?: ReturnType<typeof setInterval>;
  private offs: (() => void)[] = [];
  /** When each live pinned session last came to rest, for closing it once idle. */
  private idleSince = new Map<string, number>();
  /** Each live pinned session's last status, so the end of a turn is seen. */
  private statusOf = new Map<string, Session["status"]>();
  /** The wakes under way: a second message to the same agent waits on the first. */
  private waking = new Map<string, Promise<boolean>>();
  /** Sessions being closed for idling, so a sweep does not end one twice. */
  private closing = new Set<string>();
  /** Waiters for a session to come back, by id. */
  private back = new Map<string, Set<(s: Session) => void>>();

  constructor(deps: PinsDeps) {
    this.deps = deps;
    this.log = deps.log;
    this.now = deps.now ?? Date.now;
    // a row this version cannot read (a value from a later one, say) leaves the default
    const kept = PinsSettings.safeParse(deps.store.kv.get(PINS_SETTINGS_NS, SETTINGS_KEY));
    this.prefs = kept.success ? kept.data : { ...DEFAULT_PINS_SETTINGS };
  }

  start(): void {
    this.offs.push(this.deps.bus.on("session.state", (s) => this.onSession(s)));
    const now = this.now();
    // what rests already is counted from now: the clock does not run while the daemon is down
    for (const s of this.deps.sessions()) {
      if (!this.row(s.id)) continue;
      this.statusOf.set(s.id, s.status);
      if (restful(s)) this.idleSince.set(s.id, now);
    }
    this.timer = setInterval(() => void this.sweep(), this.deps.sweepMs ?? SWEEP_MS);
    if (typeof this.timer === "object" && "unref" in this.timer) this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    for (const off of this.offs.splice(0)) off();
  }

  // --- rows ------------------------------------------------------------------------------------

  private row(id: string): Pin | undefined {
    return this.deps.store.kv.get(PINS_KV_NS, id) as Pin | undefined;
  }

  private rows(): Pin[] {
    const out: Pin[] = [];
    for (const k of this.deps.store.kv.list(PINS_KV_NS)) {
      const r = this.row(k);
      if (r) out.push(r);
    }
    return out;
  }

  private put(row: Pin): void {
    this.deps.store.kv.put(PINS_KV_NS, row.session, row, this.now());
  }

  private changed(): void {
    this.deps.bus.emit("pin.state", { pins: this.list() });
  }

  /** Every pinned agent, the first pinned first. */
  list(): Pin[] {
    if (!this.deps.routes()) return [];
    return this.rows().sort((a, b) => a.since - b.since || (a.session < b.session ? -1 : 1));
  }

  /** A pinned agent's row, or undefined when `id` is not pinned. */
  get(id: string): Pin | undefined {
    if (!this.deps.routes()) return undefined;
    return this.row(id);
  }

  /** Whether `id` is pinned. */
  pinned(id: string): boolean {
    return this.get(id) !== undefined;
  }

  /** The machine a pinned session runs on: where a closed one, which no mirror lists, is routed. */
  nodeOf(id: string): string | undefined {
    return this.get(id)?.node;
  }

  private live(id: string): Session | undefined {
    return this.deps.sessions().find((s) => s.id === id);
  }

  /**
   * The pinned agents that are closed now, as last seen and marked ended: what the agents'
   * directory lists beside the live ones, and what a message to one wakes. One whose machine's
   * link dropped counts too: its machine says whether it may be woken.
   */
  closed(): Session[] {
    if (!this.deps.routes()) return [];
    const live = new Set(this.deps.sessions().map((s) => s.id));
    return this.rows()
      .filter((r) => !live.has(r.session))
      .map((r) => this.closedOf(r));
  }

  /** A pinned agent that is closed now, as last seen and marked ended; undefined when it runs or is not pinned. */
  closedOne(id: string): Session | undefined {
    const r = this.get(id);
    if (!r || this.live(id)) return undefined;
    return this.closedOf(r);
  }

  private closedOf(r: Pin): Session {
    return { ...r.last, tags: [], status: "ended", endedAt: r.last.endedAt ?? r.since };
  }

  /** Whether the agent closes itself once idle: its own say, else the settings'. */
  autoCloses(row: Pin): boolean {
    return row.autoClose ?? this.prefs.autoClose;
  }

  // --- the user's word -------------------------------------------------------------------------

  /** Why `s` may not be pinned, or undefined when it may: one of the user's own sessions that can be taken up again. */
  private refuse(s: Session | undefined, id: string): string | undefined {
    if (!s) return `no session ${id} is known`;
    if (s.role === "assistant") return "the chat's own session is not an agent of yours";
    const n = this.deps.node(s.node);
    if (n?.hands === true && n.scope.kind === "workspaces") return `${s.id} runs in a folder another person lent, and is not one of your own sessions`;
    if (s.native.transport === "acp") return `${s.id} runs headless, and could not be turned back on once closed`;
    return undefined;
  }

  /**
   * Pins a session, or changes whether a pinned one closes itself once idle: `autoClose` true or
   * false over the settings, null to follow them again, absent to leave it as it is.
   */
  set(id: string, opts: { autoClose?: boolean | null } = {}): Pin {
    if (!this.deps.routes()) throw new RpcError("unavailable", "the pinned agents are kept by the primary");
    const prev = this.row(id);
    const s = this.live(id) ?? this.deps.stored?.(id);
    if (!prev) {
      const why = this.refuse(s, id);
      if (why) throw new RpcError("invalid", `${why}: it cannot be pinned`);
      if (this.deps.store.kv.list(PINS_KV_NS).length >= PINS_MAX) throw new RpcError("conflict", `at most ${PINS_MAX} agents may be pinned: unpin one first`);
    }
    const last = s ? snapshot(s, prev?.last) : prev!.last;
    const auto = opts.autoClose === undefined ? prev?.autoClose : opts.autoClose === null ? undefined : opts.autoClose;
    const row: Pin = {
      session: id,
      node: s?.node ?? prev!.node,
      since: prev?.since ?? this.now(),
      last,
      ...(auto !== undefined ? { autoClose: auto } : {}),
      ...(prev?.idleClosed !== undefined ? { idleClosed: prev.idleClosed } : {}),
      ...(prev?.unread !== undefined ? { unread: prev.unread } : {}),
    };
    this.put(row);
    if (!prev) {
      const now = this.now();
      const live = this.live(id);
      if (live) {
        this.statusOf.set(id, live.status);
        if (restful(live)) this.idleSince.set(id, now);
      }
      this.log.info("an agent pinned", { session: id });
    }
    this.changed();
    return row;
  }

  /** Unpins `id`; false when it was not pinned. */
  remove(id: string): boolean {
    if (!this.deps.routes()) throw new RpcError("unavailable", "the pinned agents are kept by the primary");
    if (!this.row(id)) return false;
    this.deps.store.kv.delete(PINS_KV_NS, id);
    this.idleSince.delete(id);
    this.statusOf.delete(id);
    this.log.info("an agent unpinned", { session: id });
    this.changed();
    return true;
  }

  /** The user looked at what the agent last did. */
  read(id: string): void {
    if (!this.deps.routes()) throw new RpcError("unavailable", "the pinned agents are kept by the primary");
    const row = this.row(id);
    if (!row || row.unread === undefined) return;
    const { unread: _u, ...rest } = row;
    this.put(rest);
    this.changed();
  }

  settings(): PinsSettings {
    return { ...this.prefs };
  }

  /** Changes the settings named: kept, and told to every client when they changed. */
  configure(p: Partial<PinsSettings>): PinsSettings {
    const next = PinsSettings.parse({ ...this.prefs, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) });
    if (JSON.stringify(next) !== JSON.stringify(this.prefs)) {
      this.prefs = next;
      this.deps.store.kv.put(PINS_SETTINGS_NS, SETTINGS_KEY, next, this.now());
      this.log.info("the pinned agents' settings changed", { ...next });
      this.deps.bus.emit("pins.state", this.settings());
    }
    return this.settings();
  }

  // --- what a session does -----------------------------------------------------------------------

  private onSession(s: Session): void {
    if (!this.deps.routes()) return;
    const row = this.row(s.id);
    for (const fn of s.status !== "ended" ? [...(this.back.get(s.id) ?? [])] : []) fn(s);
    if (!row) return;
    const before = this.statusOf.get(s.id);
    if (s.status === "ended") {
      this.idleSince.delete(s.id);
      this.statusOf.delete(s.id);
      // a machine whose link dropped lists its sessions as ended: the pin keeps what it last saw
      if (!this.deps.linked(s.node)) return;
      const last = snapshot({ ...s, status: "ended", endedAt: s.endedAt ?? this.now() }, row.last);
      const unread = working(before) ? this.now() : row.unread;
      const next: Pin = { ...row, last, ...(unread !== undefined ? { unread } : {}) };
      this.write(row, next);
      return;
    }
    this.statusOf.set(s.id, s.status);
    if (restful(s)) {
      if (!this.idleSince.has(s.id)) this.idleSince.set(s.id, this.now());
    } else this.idleSince.delete(s.id);
    const last = snapshot(s, row.last);
    // work came to an end: there is something new to read, until the user looks
    const unread = working(before) && !working(s.status) ? this.now() : row.unread;
    const { idleClosed: _i, ...rest } = row;
    const next: Pin = { ...rest, node: s.node, last, ...(unread !== undefined ? { unread } : {}) };
    this.write(row, next);
  }

  /** Writes a row that changed in what is shown, and tells the clients. */
  private write(prev: Pin, next: Pin): void {
    if (shown(prev.last) === shown(next.last) && prev.unread === next.unread && prev.idleClosed === next.idleClosed && prev.node === next.node) return;
    this.put(next);
    this.changed();
  }

  /**
   * Closes the pinned agents that idled their time with nothing to do, where they close
   * themselves; a machine away is left alone.
   */
  async sweep(): Promise<void> {
    if (!this.deps.routes()) return;
    const now = this.now();
    const idleMs = this.prefs.idleMinutes * 60_000;
    for (const row of this.rows()) {
      if (!this.autoCloses(row)) continue;
      const s = this.live(row.session);
      const since = this.idleSince.get(row.session);
      if (!s || since === undefined || !restful(s) || now - since < idleMs) continue;
      if (this.closing.has(s.id) || this.waking.has(s.id) || !this.deps.linked(s.node)) continue;
      if (this.deps.keepOpen?.(s) !== undefined) continue;
      this.closing.add(s.id);
      try {
        await this.deps.stop(s);
        const fresh = this.row(s.id);
        if (fresh) {
          this.put({ ...fresh, idleClosed: this.now() });
          this.changed();
        }
        this.log.info("a pinned agent closed: idle its time", { session: s.id, idleMinutes: Math.round((now - since) / 60_000) });
      } catch (e) {
        this.log.warn("a pinned agent idle its time did not close", { session: s.id, error: e instanceof Error ? e.message : String(e) });
      } finally {
        this.closing.delete(s.id);
        this.idleSince.delete(s.id);
      }
    }
  }

  // --- waking ------------------------------------------------------------------------------------

  /** Whether a message from `by` turns a closed pinned agent back on. */
  wakes(by: WakeBy): boolean {
    if (by === "agent") return this.prefs.wakeOnAgents;
    if (by === "people") return this.prefs.wakeOnPeople;
    return true;
  }

  /** Why another agent's message does not turn closed pinned agent `name` back on, for the sender. */
  refusal(name: string): string {
    return `${name} is a pinned agent that is closed, and your user's settings let no other agent's message turn it back on; not sent`;
  }

  /**
   * Turns a closed session back on where it left off and waits until it is up: a pinned one by
   * its pin, another by the machine named (`node`). False when it was running already. A second
   * call for the same session while one is under way waits on the first.
   */
  wake(id: string, opts: { node?: string } = {}): Promise<boolean> {
    if (!this.deps.routes()) return Promise.reject(new RpcError("unavailable", "closed agents are turned back on by the primary"));
    if (this.live(id)) return Promise.resolve(false);
    const under = this.waking.get(id);
    if (under) return under;
    const node = this.row(id)?.node ?? opts.node ?? this.deps.stored?.(id)?.node;
    if (node === undefined) return Promise.reject(new RpcError("not_found", `no closed session ${id} is known: name its machine (node), as session.closed does`));
    const p = this.run(id, node).finally(() => this.waking.delete(id));
    this.waking.set(id, p);
    return p;
  }

  private async run(id: string, node: string): Promise<boolean> {
    const n = this.deps.node(node);
    if (!this.deps.linked(node)) throw new RpcError("unavailable", `${n?.name ?? "its machine"} is offline; it cannot be turned back on now`);
    const up = this.until(id);
    try {
      this.log.info("turning a closed agent back on", { session: id, node });
      await this.deps.reopen({ id, node });
      await up.wait;
      return true;
    } finally {
      up.cancel();
    }
  }

  /** Resolves once `id` is live again, rejecting after the wake's time. */
  private until(id: string): { wait: Promise<Session>; cancel: () => void } {
    let done: ((s: Session) => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = new Promise<Session>((ok, fail) => {
      const now = this.live(id);
      done = (s: Session) => {
        if (timer) clearTimeout(timer);
        ok(s);
      };
      if (now) return ok(now);
      let set = this.back.get(id);
      if (!set) this.back.set(id, (set = new Set()));
      set.add(done);
      // not unref'd: a wake under way is work the daemon waits on
      timer = setTimeout(() => fail(new RpcError("timeout", "it did not come back in time; it may still be starting")), this.deps.wakeTimeoutMs ?? WAKE_TIMEOUT_MS);
    });
    return {
      wait,
      cancel: () => {
        if (timer) clearTimeout(timer);
        const set = this.back.get(id);
        if (set && done) {
          set.delete(done);
          if (set.size === 0) this.back.delete(id);
        }
      },
    };
  }
}
