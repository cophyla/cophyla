// A tab on a computer keeps its link while it is hidden, so an agent's question still shows as a
// notification. On the relay that is not free: every message counts against the account's month,
// which the user's machines link through as well, and a busy node sends a client a few a second,
// so one tab forgotten on the relay could spend the month and take every machine's link with it.
// So a tab hidden a while steps away when the relay carries it, as the phone app does out of
// sight, and takes the same client up again when it is looked at. On a direct connection, which
// costs the account nothing, it stays; the wait then starts over, since the link may fall back
// to the relay meanwhile.

import type { TransportKind } from "../transport.ts";

/** How long a tab is hidden before it steps off the relay. */
export const HIDDEN_AWAY_MS = 5 * 60_000;

export interface HiddenDeps {
  via: () => TransportKind | undefined;
  away: () => void;
  back: () => void;
  timers?: { setTimeout(handler: () => void, ms: number): unknown; clearTimeout(handle: unknown): void };
  awayMs?: number;
}

export class HiddenTab {
  private deps: HiddenDeps;
  private timer: unknown;
  private stepped = false;

  constructor(deps: HiddenDeps) {
    this.deps = deps;
  }

  /** The tab was hidden, or shown again. */
  set(hidden: boolean): void {
    const timers = this.deps.timers ?? globalThis;
    if (this.timer !== undefined) timers.clearTimeout(this.timer as never);
    this.timer = undefined;
    if (hidden) {
      if (!this.stepped) this.arm();
      return;
    }
    if (!this.stepped) return;
    this.stepped = false;
    this.deps.back();
  }

  private arm(): void {
    this.timer = (this.deps.timers ?? globalThis).setTimeout(() => {
      this.timer = undefined;
      if (this.deps.via() === "p2p") {
        this.arm();
        return;
      }
      this.stepped = true;
      this.deps.away();
    }, this.deps.awayMs ?? HIDDEN_AWAY_MS);
  }
}
