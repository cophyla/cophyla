// One tab at a time. A browser is one device to the node and one peer to the relay, which keeps the
// newest connection of a peer and drops the one before it: two tabs with the same access would
// take turns throwing each other off for as long as both were open, each coming back with the
// whole welcome, every message of it counted against the account's month. So the tab that has the
// link holds a lock the browser's tabs share (Web Locks), named for the access it holds. A tab that
// finds it taken stands aside and says so; the user may take it there (`steal`), and the tab it
// was taken from stands aside in turn; and when the tab that holds it closes, the browser lets the
// lock go and one that waits takes it up by itself.
//
// A browser without Web Locks holds every seat it asks for, and the link core's own rule is left:
// a connection the relay says was replaced is not opened again unasked.

/** The slice of `LockManager` this drives. */
export interface LocksLike {
  request(name: string, options: { steal?: boolean; ifAvailable?: boolean; signal?: AbortSignal }, held: (lock: unknown) => Promise<void> | undefined): Promise<unknown>;
}

export interface SeatDeps {
  locks: LocksLike | undefined;
  /** Another tab took the seat this one held. */
  onLost: () => void;
  /** The tab that held the seat is gone, and this one, which waited, holds it now. */
  onFree: () => void;
}

const nameOf = (access: string): string => `cophyla-link-${access}`;

export class Seat {
  private deps: SeatDeps;
  private held?: { access: string; release: () => void };
  private waiting?: AbortController;

  constructor(deps: SeatDeps) {
    this.deps = deps;
  }

  /** Takes the seat of an access if it is free, or with `steal` from the tab that has it; when it is not to be had, waits for it and answers false. */
  async take(access: string, steal = false): Promise<boolean> {
    if (!this.deps.locks || this.held?.access === access) return true;
    this.release();
    if (await this.ask(access, steal ? { steal: true } : { ifAvailable: true })) return true;
    this.wait(access);
    return false;
  }

  /** Lets the seat go, or stops waiting for one: the access was forgotten, or is over. */
  release(): void {
    this.waiting?.abort();
    delete this.waiting;
    const held = this.held;
    delete this.held;
    held?.release();
  }

  private wait(access: string): void {
    const waiting = new AbortController();
    this.waiting = waiting;
    void this.ask(access, { signal: waiting.signal }).then((got) => {
      if (this.waiting === waiting) delete this.waiting;
      if (got) this.deps.onFree();
    });
  }

  /** One request: true once the lock is held, which it is until it is let go or stolen. */
  private ask(access: string, options: { steal?: boolean; ifAvailable?: boolean; signal?: AbortSignal }): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let mine: Seat["held"];
      this.deps
        .locks!.request(nameOf(access), options, (lock) => {
          if (!lock) {
            resolve(false);
            return undefined;
          }
          return new Promise<void>((release) => {
            mine = { access, release };
            this.held = mine;
            resolve(true);
          });
        })
        .catch(() => {
          // stolen, when it was held; else no longer waited for, or refused by the browser
          if (!mine || this.held !== mine) {
            resolve(false);
            return;
          }
          delete this.held;
          this.deps.onLost();
          this.wait(access);
        });
    });
  }
}
