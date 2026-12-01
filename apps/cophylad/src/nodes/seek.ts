// Seeking the primary: the ways to it in order (`linkCandidates`), and the loop that tries
// them (`Seeker`). A round tries each way once: a LAN endpoint the last primary told us to
// go to, the configured one, the enrollment's, the ones heard on the network newest first,
// the registry's primary and backups by rank, one after another, and the relay beside them
// once they have had `RELAY_HEAD_START_MS` (or all failed sooner); after a step-down to a
// node with no LAN endpoint the relay goes first and the LAN beside it. Whichever reaches the
// primary first joins it, and a later one is let go before it joins. A refusal that names the
// primary puts it next. A round that finds no one waits, twice as long each time up to a cap,
// and tries again while the owner still seeks. The machine's own membership (`Nodes`), each
// workspace node's (`GuestMember`) and the sign-in door's seek with it; what a fruitless round
// means beyond waiting is the owner's.
//
// Away from home the LAN endpoints answer nothing: each took its whole hello timeout, one after
// another, and a laptop's link came back over the relay some 20 s after it dropped (a Mac's
// every wake), long past the moment its own app's hello is held for it.

import { RpcError } from "@cophyla/protocol";
import type { Logger } from "../log.ts";
import type { LinkTarget } from "./outbound.ts";

export interface CandidateSources {
  /** An endpoint to try first: the primary that told us where to go. */
  preferred?: string;
  /** `[nodes] primary`. */
  configured?: string;
  /** Where the primary's LAN listener was at the enrollment. */
  membership?: readonly string[];
  /** Primaries heard on the network. */
  heard?: readonly { endpoint: string; heardAt: number }[];
  /** The registry's last primary's endpoints, then each backup's by rank. */
  registryPrimary?: readonly string[];
  registryBackups?: readonly (readonly string[])[];
  /** This node's own endpoints: never a way to the primary. */
  self?: readonly string[];
  /** The relay, when this node's grant has a token for it. */
  relay?: LinkTarget;
  /** The relay before the LAN: after a step-down to a node with no LAN endpoint. */
  relayFirst?: boolean;
}

/** The LAN endpoints to try, in order, each once. */
export function endpointCandidates(o: CandidateSources): string[] {
  const out: string[] = [];
  const push = (e: string | undefined) => {
    if (e && !out.includes(e)) out.push(e);
  };
  push(o.preferred);
  push(o.configured);
  for (const e of o.membership ?? []) push(e);
  for (const c of [...(o.heard ?? [])].sort((a, b) => b.heardAt - a.heardAt)) push(c.endpoint);
  for (const e of o.registryPrimary ?? []) push(e);
  for (const b of o.registryBackups ?? []) for (const e of b) push(e);
  const self = o.self ?? [];
  return out.filter((e) => !self.includes(e));
}

/** Every way to the primary, in order: the LAN endpoints, then the relay (first, when asked). */
export function linkCandidates(o: CandidateSources): LinkTarget[] {
  const direct: LinkTarget[] = endpointCandidates(o).map((endpoint) => ({ kind: "direct", endpoint }));
  if (!o.relay) return direct;
  return o.relayFirst ? [o.relay, ...direct] : [...direct, o.relay];
}

/** How long the ways tried first have to themselves before the other kind is tried beside them. */
export const RELAY_HEAD_START_MS = 1500;

export interface SeekerDeps {
  /** The ways to try this round, in order. */
  candidates: () => LinkTarget[];
  /**
   * Links over one way; resolves once linked, rejects when that way is no good now. `claim`,
   * asked once the way reached the primary and before it joins: false when another way of the
   * round got there first (or the owner stopped seeking), and this one must let go.
   */
  connect: (target: LinkTarget, claim: () => boolean) => Promise<unknown>;
  /** Whether the owner still seeks. */
  active: () => boolean;
  reconnectMs: number;
  reconnectMaxMs: number;
  /** A way answered: the owner forgets what pointed it there. */
  linked?: () => void;
  /** A round found no one; true when that settled things (a promotion) and no round follows. */
  missed?: () => Promise<boolean>;
  /** `RELAY_HEAD_START_MS` unless a test says otherwise. */
  headStartMs?: number;
  log: Logger;
}

export class Seeker {
  private deps: SeekerDeps;
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private backoffMs: number;

  constructor(deps: SeekerDeps) {
    this.deps = deps;
    this.backoffMs = deps.reconnectMs;
  }

  /** Whether a round is running now. */
  get seeking(): boolean {
    return this.running;
  }

  /** Runs one round now, then again after the backoff while the owner still seeks. */
  kick(): void {
    this.clearTimer();
    void this.once();
  }

  clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** The owner stopped seeking (it took the role, or left): no round is taken for running. */
  abandon(): void {
    this.clearTimer();
    this.running = false;
  }

  /** The next wait is the shortest again: a fresh membership. */
  resetBackoff(): void {
    this.backoffMs = this.deps.reconnectMs;
  }

  private async once(): Promise<void> {
    if (this.running || !this.deps.active()) return;
    this.running = true;
    let linked = false;
    try {
      linked = await this.round(this.deps.candidates());
    } finally {
      this.running = false;
    }
    if (linked) {
      this.deps.linked?.();
      this.backoffMs = this.deps.reconnectMs;
      return;
    }
    if (!this.deps.active()) return;
    if (this.deps.missed && (await this.deps.missed())) return;
    if (!this.deps.active()) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.once();
    }, this.backoffMs);
    if (typeof this.timer === "object" && "unref" in this.timer) this.timer.unref();
    this.backoffMs = Math.min(this.backoffMs * 2, this.deps.reconnectMaxMs);
  }

  /**
   * One round: the LAN ways one after another, and the relay beside them, whichever kind is
   * listed first going alone for the head start. True once a way linked; false when every way
   * failed. A way that reaches the primary after another did is let go before it joins.
   */
  private round(queue: LinkTarget[]): Promise<boolean> {
    const relay = queue.find((t) => t.kind === "relay");
    const lan = queue.filter((t) => t.kind === "direct");
    let winner: LinkTarget | undefined;
    // One way through: true when it linked; the primary a refusal named, else.
    const attempt = async (target: LinkTarget): Promise<{ linked: true } | { linked: false; hint?: string }> => {
      let claimed = false;
      const claim = (): boolean => {
        if (winner !== undefined || !this.deps.active()) return false;
        winner = target;
        claimed = true;
        return true;
      };
      try {
        await this.deps.connect(target, claim);
        return { linked: true };
      } catch (e) {
        // reached first but could not join: the round is open again
        if (claimed && winner === target) winner = undefined;
        const hint = e instanceof RpcError ? (e.error.data as { primary?: string } | undefined)?.primary : undefined;
        this.deps.log.debug("candidate refused", { endpoint: target.kind === "direct" ? target.endpoint : "relay", error: e instanceof Error ? e.message : String(e), ...(hint ? { primary: hint } : {}) });
        return { linked: false, ...(hint ? { hint } : {}) };
      }
    };
    const viaLan = async (): Promise<boolean> => {
      const tried = new Set<string>();
      const ways = [...lan];
      while (ways.length > 0 && winner === undefined && this.deps.active()) {
        const target = ways.shift() as LinkTarget & { kind: "direct" };
        if (tried.has(target.endpoint)) continue;
        tried.add(target.endpoint);
        const r = await attempt(target);
        if (r.linked) return true;
        if (r.hint && !tried.has(r.hint)) ways.unshift({ kind: "direct", endpoint: r.hint });
      }
      return false;
    };
    const viaRelay = async (): Promise<boolean> => (relay && winner === undefined && this.deps.active() ? (await attempt(relay)).linked : false);
    const [first, second] = relay !== undefined && queue[0] === relay ? [viaRelay, viaLan] : [viaLan, viaRelay];
    return new Promise<boolean>((resolve) => {
      let settled = false;
      let running = 0;
      let secondGone = false;
      const end = (linked: boolean) => {
        running--;
        if (settled) return;
        if (linked) {
          settled = true;
          clearTimeout(timer);
          resolve(true);
          return;
        }
        if (!secondGone) startSecond();
        else if (running === 0) {
          settled = true;
          resolve(false);
        }
      };
      const run = (way: () => Promise<boolean>) => {
        running++;
        void way().then(end, () => end(false));
      };
      const startSecond = () => {
        if (secondGone) return;
        secondGone = true;
        clearTimeout(timer);
        if (!settled) run(second);
      };
      const timer = setTimeout(startSecond, this.deps.headStartMs ?? RELAY_HEAD_START_MS);
      if (typeof timer === "object" && "unref" in timer) timer.unref();
      run(first);
    });
  }
}
