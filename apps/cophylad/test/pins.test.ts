// Pinned agents: the store the primary keeps (the daemon's own namespace, replicated to the
// backups and never in the cloud backup, changed by clients alone, told on every change); what is
// pinned and what is refused; the session as last seen, its name kept past its end and a dropped
// link not taken for an end; what is new to read; closing itself once idle, and what keeps one
// open; turned back on where it ran, a second wake waiting on the first; and the router's side:
// a closed pinned agent listed and messaged by its name, a leader's message and (as the settings
// say) another agent's turning it back on, the rest refused with why, a leader keeping it led
// under `all` and never pruning it.

import { describe, expect, test } from "bun:test";
import { AGENT_TOOLS, capabilityRequests, clientRequests, newId, PIN_IDLE_DEFAULT_MINUTES } from "@cophyla/protocol";
import type { NodeRecord, Pin, PinsSettings, Session } from "@cophyla/protocol";
import { Focuses } from "../src/agentmsg/focus.ts";
import { AgentMessages } from "../src/agentmsg/index.ts";
import type { AgentCluster, AgentSessions } from "../src/agentmsg/index.ts";
import { Bus } from "../src/bus.ts";
import { BACKUP_EXCLUDED_KV_NS } from "../src/cloud/backup.ts";
import { Config } from "../src/config/schema.ts";
import { Asks } from "../src/gate/asks.ts";
import { Audit } from "../src/gate/audit.ts";
import { Gate } from "../src/gate/index.ts";
import { Policy } from "../src/gate/policy.ts";
import { PINS_KV_NS, PINS_SETTINGS_NS, RESERVED_KV_NS } from "../src/grants/namespaces.ts";
import { Leaders, PRUNE_MS } from "../src/leaders/index.ts";
import { silentLogger } from "../src/log.ts";
import { EXCLUDED_KV_NS } from "../src/nodes/replication.ts";
import { DEFAULT_PINS_SETTINGS, Pins, restful } from "../src/pins/index.ts";
import type { PinNode, PinsDeps } from "../src/pins/index.ts";
import { pinMethods } from "../src/pins/methods.ts";
import type { SendOptions } from "../src/sessions/index.ts";
import { Store } from "../src/store/index.ts";
import { pickAgent } from "../src/cophyla.ts";
import { waitFor } from "./helpers.ts";

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const LAPTOP = "node_01ARZ3NDEKTSV4RRFFQ69G5FAW";
const LENT = "node_01ARZ3NDEKTSV4RRFFQ69G5FAY";

let started = 1_000;
function sess(harness: Session["harness"], cwd: string, extra: Partial<Session> = {}): Session {
  return {
    id: newId("session"),
    node: DESK,
    harness,
    profile: "prof_01ARZ3NDEKTSV4RRFFQ69G5FB8",
    native: harness === "codex" ? { id: crypto.randomUUID(), transport: "app-server" } : { id: crypto.randomUUID(), transport: "pipe", terminal: { host: "h1", id: `t${started}` } },
    origin: "user",
    cwd,
    tags: [],
    status: "idle",
    startedAt: started++,
    lastActivity: 0,
    ...extra,
  };
}

function store(): Store {
  const s = new Store(":memory:");
  s.migrate();
  return s;
}

const SELF: PinNode = { name: "Desk", scope: { kind: "machine" } };
const NODES: Record<string, PinNode> = {
  [DESK]: SELF,
  [LAPTOP]: { name: "Laptop", scope: { kind: "machine" } },
  [LENT]: { name: "Bob's laptop", scope: { kind: "workspaces", paths: ["C:/them"] }, hands: true },
};

const failure = (f: () => unknown) => {
  try {
    f();
    return undefined;
  } catch (e) {
    return e;
  }
};

/** A pins module over a list of live sessions the test changes, with a clock it moves. */
function rig(opts: { live: Session[]; stored?: Session[]; linked?: Set<string>; wakeTimeoutMs?: number; reopenFails?: boolean; keepOpen?: (s: Session) => string | undefined } = { live: [] }) {
  const st = store();
  const bus = new Bus();
  let now = 1_000_000;
  const states: Pin[][] = [];
  const settings: PinsSettings[] = [];
  bus.on("pin.state", (s) => states.push(s.pins));
  bus.on("pins.state", (s) => settings.push(s));
  const stopped: string[] = [];
  const reopened: { id: string; node: string }[] = [];
  const live = opts.live;
  const deps: PinsDeps = {
    store: st,
    bus,
    log: silentLogger,
    routes: () => true,
    sessions: () => live.filter((s) => s.status !== "ended"),
    stored: (id) => live.find((s) => s.id === id) ?? opts.stored?.find((s) => s.id === id),
    node: (id) => NODES[id],
    linked: (n) => n === DESK || (opts.linked ?? new Set([LAPTOP])).has(n),
    stop: async (s) => {
      stopped.push(s.id);
      end(s.id);
    },
    reopen: async (s) => {
      reopened.push(s);
      if (opts.reopenFails) throw new Error("its folder is gone");
    },
    now: () => now,
    sweepMs: 60 * 60_000,
    ...(opts.wakeTimeoutMs !== undefined ? { wakeTimeoutMs: opts.wakeTimeoutMs } : {}),
    ...(opts.keepOpen ? { keepOpen: opts.keepOpen } : {}),
  };
  const pins = new Pins(deps);
  pins.start();
  /** A session's state changes: the list is updated and the change heard. */
  const state = (id: string, patch: Partial<Session>) => {
    const i = live.findIndex((s) => s.id === id);
    const next = { ...live[i]!, ...patch };
    live[i] = next;
    bus.emit("session.state", next);
    return next;
  };
  const end = (id: string, at = now) => state(id, { status: "ended", endedAt: at });
  return { store: st, bus, pins, states, settings, stopped, reopened, state, end, live, tick: (ms: number) => (now += ms), now: () => now };
}

describe("the pins the primary keeps", () => {
  test("are the daemon's own: never the brain's to read or write, replicated to the backups, never in the cloud backup", () => {
    for (const ns of [PINS_KV_NS, PINS_SETTINGS_NS]) {
      expect(RESERVED_KV_NS).toContain(ns);
      expect(EXCLUDED_KV_NS).not.toContain(ns);
      expect(BACKUP_EXCLUDED_KV_NS).toContain(ns);
    }
  });

  test("only a client changes them, and no agent tool reaches them", () => {
    for (const name of ["pin.list", "pin.set", "pin.remove", "pin.read", "pins.get", "pins.set", "session.wake"]) expect(Object.keys(clientRequests)).toContain(name);
    for (const name of ["pin.list", "pin.set", "pins.set", "session.wake"]) expect(Object.keys(capabilityRequests)).not.toContain(name);
    expect(AGENT_TOOLS.map((t) => t.name).filter((n) => n.includes("pin") || n.includes("wake"))).toEqual([]);
  });

  test("a client pins and unpins a session, and every change is told; a node that does not keep them refuses", () => {
    const a = sess("claude", "C:/code/api", { name: "api-review" });
    const b = sess("codex", "C:/code/web", { node: LAPTOP, title: "web" });
    const r = rig({ live: [a, b] });
    const methods = pinMethods({ pins: () => r.pins }) as Record<string, { handler: (p: unknown) => unknown }>;
    const made = (methods["pin.set"]!.handler({ session: a.id }) as { pin: Pin }).pin;
    expect(made).toMatchObject({ session: a.id, node: DESK, last: { id: a.id, name: "api-review", status: "idle" } });
    expect(made.autoClose).toBeUndefined();
    r.tick(10);
    methods["pin.set"]!.handler({ session: b.id, autoClose: true });
    expect((methods["pin.list"]!.handler({}) as { pins: Pin[] }).pins.map((p) => [p.session, p.node, p.autoClose])).toEqual([
      [a.id, DESK, undefined],
      [b.id, LAPTOP, true],
    ]);
    // pinned again: its own say over the settings changed, or back to following them, and when it was pinned kept
    expect(r.pins.set(b.id, { autoClose: false })).toMatchObject({ autoClose: false, since: made.since + 10 });
    expect(r.pins.set(b.id, { autoClose: null }).autoClose).toBeUndefined();
    expect(r.pins.set(b.id).autoClose).toBeUndefined();
    methods["pin.remove"]!.handler({ session: a.id });
    expect(r.pins.list().map((p) => p.session)).toEqual([b.id]);
    expect(r.pins.remove(a.id)).toBe(false);
    expect(r.states).toHaveLength(6);
    expect(r.states.at(-1)!.map((p) => p.session)).toEqual([b.id]);
    const off = pinMethods({ pins: () => undefined }) as Record<string, { handler: (p: unknown) => unknown }>;
    expect(failure(() => off["pin.list"]!.handler({}))).toMatchObject({ code: "unavailable" });
    expect(failure(() => off["pins.set"]!.handler({ autoClose: true }))).toMatchObject({ code: "unavailable" });
  });

  test("only the user's own sessions that can be taken up again: never the chat's own, a lent folder's, a headless one, or one unknown", () => {
    const own = sess("claude", "C:/code/x", { role: "assistant" });
    const lent = sess("claude", "C:/them/shared", { node: LENT });
    const headless = sess("claude", "C:/code/acp", { native: { id: "n", transport: "acp" } });
    const ended = sess("codex", "C:/code/old", { status: "ended", endedAt: 5 });
    const r = rig({ live: [own, lent, headless], stored: [ended] });
    expect(failure(() => r.pins.set("sess_01ARZ3NDEKTSV4RRFFQ69G5FC9"))).toMatchObject({ code: "invalid", message: expect.stringContaining("no session") });
    expect(failure(() => r.pins.set(own.id))).toMatchObject({ code: "invalid", message: expect.stringContaining("chat's own") });
    expect(failure(() => r.pins.set(lent.id))).toMatchObject({ code: "invalid", message: expect.stringContaining("another person lent") });
    expect(failure(() => r.pins.set(headless.id))).toMatchObject({ code: "invalid", message: expect.stringContaining("headless") });
    // one that ended already is pinned closed, as it last was
    expect(r.pins.set(ended.id)).toMatchObject({ session: ended.id, last: { status: "ended" } });
    expect(r.pins.closed().map((s) => s.id)).toEqual([ended.id]);
  });

  test("the settings: nothing closes by itself until the user says, kept and told when they change, a value out of range refused", () => {
    const r = rig({ live: [] });
    expect(r.pins.settings()).toEqual(DEFAULT_PINS_SETTINGS);
    expect(DEFAULT_PINS_SETTINGS).toEqual({ autoClose: false, idleMinutes: PIN_IDLE_DEFAULT_MINUTES, wakeOnAgents: false, wakeOnPeople: false });
    expect(r.pins.configure({ autoClose: true, idleMinutes: 90 })).toMatchObject({ autoClose: true, idleMinutes: 90, wakeOnAgents: false });
    r.pins.configure({ autoClose: true });
    expect(r.settings).toHaveLength(1);
    expect(failure(() => r.pins.configure({ idleMinutes: 1 }))).toBeDefined();
    // a daemon that starts again reads them back
    const again = new Pins({ store: r.store, bus: new Bus(), log: silentLogger, routes: () => true, sessions: () => [], node: () => SELF, linked: () => true, stop: async () => undefined, reopen: async () => undefined });
    expect(again.settings()).toMatchObject({ autoClose: true, idleMinutes: 90 });
    expect(r.pins.wakes("user")).toBe(true);
    expect(r.pins.wakes("lead")).toBe(true);
    expect(r.pins.wakes("group")).toBe(true);
    expect(r.pins.wakes("agent")).toBe(false);
    expect(r.pins.wakes("people")).toBe(false);
    r.pins.configure({ wakeOnAgents: true, wakeOnPeople: true });
    expect(r.pins.wakes("agent")).toBe(true);
    expect(r.pins.wakes("people")).toBe(true);
  });
});

describe("a pinned agent as it runs and ends", () => {
  test("keeps the session as last seen, its name past its end; a dropped link is no end", () => {
    const a = sess("claude", "C:/code/api", { name: "api-review" });
    const b = sess("codex", "C:/code/web", { node: LAPTOP, title: "web" });
    const linked = new Set([LAPTOP]);
    const r = rig({ live: [a, b], linked });
    r.pins.set(a.id);
    r.pins.set(b.id);
    r.state(a.id, { intent: "review the API" });
    // the name a registry gave is not stored: a state without it keeps the one the pin knew
    r.state(a.id, { name: undefined as unknown as string });
    r.end(a.id);
    const pa = r.pins.get(a.id)!;
    expect(pa.last).toMatchObject({ status: "ended", name: "api-review", intent: "review the API" });
    expect(r.pins.closed().map((s) => [s.id, s.status, s.name])).toEqual([[a.id, "ended", "api-review"]]);
    // the laptop's link drops: its sessions are told ended, but the pin keeps it as it was
    linked.delete(LAPTOP);
    r.end(b.id);
    expect(r.pins.get(b.id)!.last.status).toBe("idle");
  });

  test("work that ended is new to read until the user looks; a running agent's activity alone writes nothing", () => {
    const a = sess("claude", "C:/code/api");
    const r = rig({ live: [a] });
    r.pins.set(a.id);
    const told = r.states.length;
    r.state(a.id, { lastActivity: 50 });
    expect(r.states).toHaveLength(told);
    r.state(a.id, { status: "busy" });
    expect(r.pins.get(a.id)!.unread).toBeUndefined();
    r.tick(5);
    r.state(a.id, { status: "idle" });
    expect(r.pins.get(a.id)!.unread).toBe(r.now());
    r.pins.read(a.id);
    expect(r.pins.get(a.id)!.unread).toBeUndefined();
    // a turn cut off by its end is new to read too
    r.state(a.id, { status: "busy" });
    r.end(a.id);
    expect(r.pins.get(a.id)!.unread).toBe(r.now());
  });
});

describe("closing itself once idle", () => {
  test("an agent that idled its time with nothing to do is closed, marked so, and the mark goes when it runs again", async () => {
    const a = sess("claude", "C:/code/api");
    const r = rig({ live: [a] });
    r.pins.configure({ autoClose: true, idleMinutes: 30 });
    r.pins.set(a.id);
    r.tick(29 * 60_000);
    await r.pins.sweep();
    expect(r.stopped).toEqual([]);
    r.tick(60_000);
    await r.pins.sweep();
    expect(r.stopped).toEqual([a.id]);
    expect(r.pins.get(a.id)!.idleClosed).toBe(r.now());
    expect(r.pins.get(a.id)!.last.status).toBe("ended");
    r.state(a.id, { status: "idle", endedAt: undefined as unknown as number });
    expect(r.pins.get(a.id)!.idleClosed).toBeUndefined();
  });

  test("the clock starts when it comes to rest, and anything at work or waiting stops it", async () => {
    const a = sess("claude", "C:/code/api");
    const r = rig({ live: [a] });
    r.pins.configure({ autoClose: true, idleMinutes: 10 });
    r.pins.set(a.id);
    r.tick(9 * 60_000);
    r.state(a.id, { status: "busy" });
    r.tick(5 * 60_000);
    r.state(a.id, { status: "idle" });
    r.tick(9 * 60_000);
    await r.pins.sweep();
    expect(r.stopped).toEqual([]);
    for (const patch of [{ waiting: { on: "shell" as const } }, { ask: "ask_01ARZ3NDEKTSV4RRFFQ69G5FC1" }, { subagents: [{ call: "toolu_1", type: "explore", description: "look", startedAt: 1, steps: 1, lastAt: 1 }] }]) {
      const s = r.state(a.id, patch);
      expect(restful(s)).toBe(false);
      r.tick(60 * 60_000);
      await r.pins.sweep();
      expect(r.stopped).toEqual([]);
      r.state(a.id, { waiting: undefined, ask: undefined, subagents: undefined } as unknown as Partial<Session>);
    }
    r.tick(10 * 60_000);
    await r.pins.sweep();
    expect(r.stopped).toEqual([a.id]);
  });

  test("an agent's own say goes over the settings', and one connected to another person's agent, or on a machine away, is left open", async () => {
    const a = sess("claude", "C:/code/a");
    const b = sess("claude", "C:/code/b");
    const c = sess("claude", "C:/code/c");
    const d = sess("codex", "C:/code/d", { node: LAPTOP });
    const linked = new Set<string>();
    const r = rig({ live: [a, b, c, d], linked, keepOpen: (s) => (s.id === c.id ? "connected" : undefined) });
    r.pins.configure({ idleMinutes: 5 });
    r.pins.set(a.id, { autoClose: true });
    r.pins.set(b.id);
    r.pins.set(c.id, { autoClose: true });
    r.pins.set(d.id, { autoClose: true });
    r.tick(6 * 60_000);
    await r.pins.sweep();
    expect(r.stopped).toEqual([a.id]);
    r.pins.configure({ autoClose: true });
    r.pins.set(b.id, { autoClose: false });
    r.tick(6 * 60_000);
    await r.pins.sweep();
    expect(r.stopped).toEqual([a.id]);
  });
});

describe("turning a closed one back on", () => {
  test("reopens it on its machine and waits until it is up; a second wake waits on the first; a running one is not reopened", async () => {
    const a = sess("codex", "C:/code/web", { node: LAPTOP });
    const r = rig({ live: [a] });
    r.pins.set(a.id);
    r.end(a.id);
    const first = r.pins.wake(a.id);
    const second = r.pins.wake(a.id);
    await waitFor(() => r.reopened.length > 0);
    expect(r.reopened).toEqual([{ id: a.id, node: LAPTOP }]);
    let done = false;
    void first.then(() => (done = true));
    await Bun.sleep(20);
    expect(done).toBe(false);
    r.state(a.id, { status: "idle", endedAt: undefined as unknown as number });
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(r.reopened).toHaveLength(1);
    expect(await r.pins.wake(a.id)).toBe(false);
  });

  test("a machine away, a reopen that fails and one that never comes back are refused with why", async () => {
    const a = sess("codex", "C:/code/web", { node: LAPTOP });
    const away = rig({ live: [a], linked: new Set() });
    away.pins.set(a.id);
    away.end(a.id);
    await expect(away.pins.wake(a.id)).rejects.toMatchObject({ code: "unavailable", message: expect.stringContaining("Laptop is offline") });
    const b = sess("claude", "C:/code/api");
    const fails = rig({ live: [b], reopenFails: true });
    fails.pins.set(b.id);
    fails.end(b.id);
    await expect(fails.pins.wake(b.id)).rejects.toThrow("its folder is gone");
    const c = sess("claude", "C:/code/api");
    const slow = rig({ live: [c], wakeTimeoutMs: 30 });
    slow.pins.set(c.id);
    slow.end(c.id);
    await expect(slow.pins.wake(c.id)).rejects.toMatchObject({ code: "timeout" });
    // one not pinned is turned back on where the caller says it ran, or where this machine kept it
    const d = sess("claude", "C:/code/old", { status: "ended", endedAt: 3 });
    const plain = rig({ live: [], stored: [d], wakeTimeoutMs: 30 });
    void plain.pins.wake(d.id).catch(() => undefined);
    await waitFor(() => plain.reopened.length > 0);
    expect(plain.reopened).toEqual([{ id: d.id, node: DESK }]);
    await expect(plain.pins.wake("sess_01ARZ3NDEKTSV4RRFFQ69G5FC9")).rejects.toMatchObject({ code: "not_found" });
  });
});

// --- the router ---------------------------------------------------------------------------------

interface Sent {
  id: string;
  text: string;
  opts: SendOptions;
}

function nodeRow(id: string, name: string): NodeRecord {
  return {
    id,
    name,
    role: "secondary",
    status: "online",
    via: "direct",
    platform: "windows",
    scope: { kind: "machine" },
    capabilities: { harnesses: ["claude", "codex"], voice: { wake: false, stt: false, tts: false }, remote: false, brain: false, agents: { acceptInBypass: false }, lead: true },
    versions: { platform: "0.34.0", protocol: 1 },
    lastSeen: 0,
    endpoints: [],
  } as NodeRecord;
}

/** The router over live sessions the test ends and brings back, with pins and leaders beside it. */
function routerRig(local: Session[]) {
  const config = Config.parse({});
  const st = store();
  const bus = new Bus();
  const asks = new Asks(st, DESK, bus);
  const audit = new Audit(st, DESK, config.gate.audit_result_cap, bus);
  const policy = new Policy(config.gate, st);
  const gate = new Gate({ config: config.gate, policy, asks, audit, log: silentLogger });
  const sent: Sent[] = [];
  const live = () => local.filter((s) => s.status !== "ended");
  const sessions: AgentSessions = {
    list: live,
    get: (id) => local.find((s) => s.id === id),
    send: async (id, text, o) => {
      sent.push({ id, text, opts: o });
      return { status: "queued", ref: `cophylad-${sent.length}` };
    },
    codexThread: (id) => local.find((s) => s.native.id === id),
    claudeSession: (id) => local.find((s) => s.native.id === id),
    byPipe: () => undefined,
    byPid: (pid) => local.find((s) => s.native.pid === pid && s.status !== "ended"),
    byNonce: () => undefined,
    byTerminal: () => undefined,
    bypasses: () => false,
    acceptsInbound: () => false,
  };
  const cluster: AgentCluster = {
    routes: () => true,
    primaryName: () => "Desk",
    primaryLinked: () => true,
    mirrorSessions: () => [],
    ownerOfSession: () => undefined,
    nodes: () => [nodeRow(LAPTOP, "Laptop")],
    linked: () => true,
    forward: async () => ({}),
    requestPrimary: async () => {
      throw new Error("no primary in this rig");
    },
    grant: () => undefined,
  };
  const state = (id: string, patch: Partial<Session>) => {
    const i = local.findIndex((s) => s.id === id);
    local[i] = { ...local[i]!, ...patch };
    bus.emit("session.state", local[i]!);
  };
  const reopened: string[] = [];
  const pins = new Pins({
    store: st,
    bus,
    log: silentLogger,
    routes: () => true,
    sessions: live,
    stored: (id) => local.find((s) => s.id === id),
    node: () => SELF,
    linked: () => true,
    stop: async (s) => state(s.id, { status: "ended", endedAt: 5 }),
    // it comes back a moment after its reopen starts, as a resumed CLI does
    reopen: async (s) => {
      reopened.push(s.id);
      setTimeout(() => state(s.id, { status: "idle", endedAt: undefined as unknown as number }), 10);
    },
  });
  pins.start();
  const leaders = new Leaders({ store: st, bus, log: silentLogger, routes: () => true, sessions: live, closedPinned: (id) => pins.closedOne(id), node: () => ({ name: "Desk", scope: { kind: "machine" }, capabilities: { lead: true } }) });
  const focus = new Focuses({ store: st, bus, log: silentLogger, routes: () => true, sessions: live, deliver: async (s, text, info, o) => router.deliverHere(s.id, text, info, undefined, o?.more), lead: (s, text, by, ids) => router.typeHeld(s, text, by, ids), landMs: 20, linked: () => true });
  const router: AgentMessages = new AgentMessages({
    config: () => config.agent_messages,
    self: () => ({ id: DESK, name: "Desk" }),
    sessions,
    cluster,
    gate,
    log: silentLogger,
    version: "test",
    leaders: () => leaders,
    focus: () => focus,
    pins: () => pins,
    asks,
  });
  const call = async (caller: Session, tool: string, args: Record<string, unknown>) => {
    const answer = (await router.mcp({ harness: caller.harness, ...(caller.native.pid ? { ppid: caller.native.pid } : {}) }, { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: tool, arguments: args, ...(caller.harness === "codex" ? { _meta: { threadId: caller.native.id } } : {}) } })) as { result: { content: { text: string }[]; isError?: boolean } };
    return { text: answer.result.content[0]!.text, ...(answer.result.isError ? { isError: true } : {}) };
  };
  return { router, pins, leaders, sent, reopened, state, call, local };
}

let pid = 7000;
const withPid = (s: Session): Session => ({ ...s, native: { ...s.native, pid: pid++ } });

describe("a closed pinned agent to other agents", () => {
  test("is listed by its name, marked closed and pinned, and whether the caller's message turns it back on", async () => {
    const me = withPid(sess("claude", "C:/code/api"));
    const helper = sess("claude", "C:/code/docs", { name: "docs-keeper" });
    const r = routerRig([me, helper]);
    r.pins.set(helper.id);
    r.state(helper.id, { status: "ended", endedAt: 5 });
    const rows = await r.router.list(r.local[0]!);
    expect(rows.find((x) => x.session === helper.id)).toMatchObject({ alias: "docs-keeper", status: "ended", pinned: true, wakes: false });
    r.pins.configure({ wakeOnAgents: true });
    expect((await r.router.list(r.local[0]!)).find((x) => x.session === helper.id)?.wakes).toBe(true);
    const listed = await r.call(me, "list_agents", {});
    expect(listed.text).toContain("docs-keeper");
  });

  test("another agent's message is refused with why, until the user lets agents turn one back on; then it is woken and delivered", async () => {
    const me = withPid(sess("claude", "C:/code/api"));
    const helper = sess("claude", "C:/code/docs", { name: "docs-keeper" });
    const r = routerRig([me, helper]);
    r.pins.set(helper.id);
    r.state(helper.id, { status: "ended", endedAt: 5 });
    const no = await r.call(me, "send_message", { to: "docs-keeper", text: "Update the README." });
    expect(no.isError).toBe(true);
    expect(no.text).toContain("pinned agent that is closed");
    expect(r.reopened).toEqual([]);
    r.pins.configure({ wakeOnAgents: true });
    const yes = await r.call(me, "send_message", { to: "docs-keeper", text: "Update the README." });
    expect(yes.isError).toBeUndefined();
    expect(r.reopened).toEqual([helper.id]);
    expect(r.sent.at(-1)).toMatchObject({ id: helper.id, text: "Update the README.", opts: { from: "agent" } });
  });

  test("a leader's message always turns it back on, typed as the user's words, under `all` too", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const helper = sess("claude", "C:/code/docs", { name: "docs-keeper" });
    const r = routerRig([lead, helper]);
    r.pins.set(helper.id);
    r.leaders.set(lead.id, "all");
    r.state(helper.id, { status: "ended", endedAt: 5 });
    expect(r.leaders.leads(lead.id, helper.id)).toBe(true);
    const a = await r.call(lead, "send_message", { to: "docs-keeper", text: "/clear" });
    expect(a.isError).toBeUndefined();
    expect(r.reopened).toEqual([helper.id]);
    expect(r.sent.at(-1)).toMatchObject({ id: helper.id, text: "/clear", opts: { from: "lead" } });
  });

  test("one that is not pinned is not listed once ended, and a message to it is refused as before", async () => {
    const me = withPid(sess("claude", "C:/code/api"));
    const gone = sess("claude", "C:/code/docs", { name: "docs-keeper" });
    const r = routerRig([me, gone]);
    r.state(gone.id, { status: "ended", endedAt: 5 });
    expect((await r.router.list(r.local[0]!)).map((x) => x.session)).not.toContain(gone.id);
    const no = await r.call(me, "send_message", { to: "docs-keeper", text: "hi" });
    expect(no.isError).toBe(true);
    expect(r.reopened).toEqual([]);
  });
});

describe("a leader of a pinned agent", () => {
  test("keeps it led while it is closed, past the week an ended session's grant lasts", () => {
    let now = 1_000;
    const lead = sess("claude", "C:/code/api");
    const helper = sess("claude", "C:/code/docs");
    const plain = sess("claude", "C:/code/web");
    const local = [lead, helper, plain];
    const st = store();
    const bus = new Bus();
    const live = () => local.filter((s) => s.status !== "ended");
    const pins = new Pins({ store: st, bus, log: silentLogger, routes: () => true, sessions: live, stored: (id) => local.find((s) => s.id === id), node: () => SELF, linked: () => true, stop: async () => undefined, reopen: async () => undefined, now: () => now });
    const leaders = new Leaders({ store: st, bus, log: silentLogger, routes: () => true, sessions: live, closedPinned: (id) => pins.closedOne(id), node: () => ({ name: "Desk", scope: { kind: "machine" }, capabilities: { lead: true } }), now: () => now });
    pins.set(helper.id);
    leaders.set(lead.id, [helper.id, plain.id]);
    local[1] = { ...helper, status: "ended", endedAt: now };
    local[2] = { ...plain, status: "ended", endedAt: now };
    leaders.sweep();
    now += PRUNE_MS + 1;
    leaders.sweep();
    expect(leaders.get(lead.id)?.targets).toEqual([helper.id]);
    // and the user may make a closed pinned agent a leader's, or a leader
    expect(leaders.set(helper.id, [lead.id]).speaker).toBe(helper.id);
  });
});

describe("the command line's agents", () => {
  test("are named by id or by name, a running one before a closed one; two of a name, or none, are refused", () => {
    const agents = [
      { id: "sess_01ARZ3NDEKTSV4RRFFQ69G5FB1", name: "docs", status: "ended", pinned: true },
      { id: "sess_01ARZ3NDEKTSV4RRFFQ69G5FB2", name: "docs", status: "idle", pinned: false },
      { id: "sess_01ARZ3NDEKTSV4RRFFQ69G5FB3", title: "web", status: "ended", pinned: true },
      { id: "sess_01ARZ3NDEKTSV4RRFFQ69G5FB4", name: "api", status: "idle", pinned: true },
      { id: "sess_01ARZ3NDEKTSV4RRFFQ69G5FB5", name: "api", status: "busy", pinned: false },
    ];
    expect(pickAgent(agents, "sess_01ARZ3NDEKTSV4RRFFQ69G5FB1").id).toBe("sess_01ARZ3NDEKTSV4RRFFQ69G5FB1");
    expect(pickAgent(agents, "Docs").id).toBe("sess_01ARZ3NDEKTSV4RRFFQ69G5FB2");
    expect(pickAgent(agents, "web").id).toBe("sess_01ARZ3NDEKTSV4RRFFQ69G5FB3");
    expect(() => pickAgent(agents, "api")).toThrow("names 2 agents");
    expect(() => pickAgent(agents, "nobody")).toThrow("no running or pinned agent");
  });
});
