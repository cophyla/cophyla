// A session's ⚙ menu on the host's line: ⚙ opens and closes it, a press outside it or Escape
// closes it, and so do Connect and Web, which open something of their own. A model or an effort
// picked is typed into the session (`session.setModel`), and what was picked shows until the
// session's stats say it; a profile picked is asked about first, then the session is ended and
// reopened under it (`session.reopen` with `restart`), or a closed one turned on under it, its tab
// kept while it is down and until its news says it is back, which may come after the answer.

import type { EffortLevel } from "@cophyla/protocol";
import { EFFORT_WORDS, livePick, MODEL_CHOICES } from "./headmodel.ts";
import type { Action, ViewState } from "./model.ts";
import type { UiState } from "./render.ts";
import type { HostRpc } from "./rpc.ts";

export interface HeadDeps {
  rpc: HostRpc;
  state: ViewState;
  ui: UiState;
  dispatch: (action: Action) => void;
  draw: () => void;
  fail: (what: string, e: unknown) => void;
}

/** How long a session reopened under another profile is waited for to show again, once the node answered. */
export const RESTART_BACK_MS = 20_000;
const RESTART_POLL_MS = 100;

/** What went wrong, in the words the node gave. */
function why(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export class HeadControl {
  private d: HeadDeps;

  constructor(deps: HeadDeps) {
    this.d = deps;
  }

  /** ⚙, the restart's Restart and Cancel; Connect and Web pressed in the menu close it, and are the view's to carry out. */
  click(target: HTMLElement): boolean {
    const session = target.dataset["session"];
    switch (target.dataset["action"]) {
      case "head-menu":
        if (session) this.toggle(session);
        return true;
      case "head-restart":
        if (session) void this.restart(session);
        return true;
      case "head-restart-cancel":
        if (this.d.ui.headMenu) {
          this.d.ui.headMenu.restart = undefined;
          this.d.draw();
        }
        return true;
      case "session-connect":
      case "session-web":
        if (target.closest(".head-menu")) this.close();
        return false;
      default:
        return false;
    }
  }

  /** A pick in one of the three lists. */
  change(target: HTMLElement): boolean {
    if (!(target instanceof HTMLSelectElement) || !target.classList.contains("head-select")) return false;
    const session = target.dataset["session"];
    const pick = target.dataset["pick"];
    const value = target.value;
    if (!session || !value) return true;
    if (pick === "profile") {
      const s = this.d.state.sessions.get(session)?.session;
      const open = this.d.ui.headMenu;
      if (s && open?.session === session && value !== s.profile) {
        open.restart = value;
        open.error = undefined;
      }
      this.d.draw();
    } else if (pick === "model" || pick === "effort") void this.setModel(session, pick, value);
    return true;
  }

  /** A press anywhere but in ⚙ or its menu closes it, unless a switch is on its way. */
  outside(target: Element | null): void {
    const open = this.d.ui.headMenu;
    if (open !== undefined && open.busy === undefined && !target?.closest(".head-menu-control")) this.close();
  }

  /** Escape: the restart's question first, then the menu, the focus back on ⚙. */
  escape(): boolean {
    const open = this.d.ui.headMenu;
    if (!open || open.busy !== undefined) return false;
    if (open.restart !== undefined) {
      open.restart = undefined;
      this.d.draw();
      return true;
    }
    this.close();
    document.querySelector<HTMLButtonElement>(`.session[data-session="${open.session}"] .head-menu-start`)?.focus();
    return true;
  }

  close(): void {
    if (this.d.ui.headMenu === undefined) return;
    this.d.ui.headMenu = undefined;
    this.d.draw();
  }

  private toggle(session: string): void {
    const { ui } = this.d;
    if (ui.headMenu?.session === session) {
      if (ui.headMenu.busy === undefined) ui.headMenu = undefined;
    } else ui.headMenu = { session };
    this.d.draw();
  }

  private async setModel(session: string, key: "model" | "effort", value: string): Promise<void> {
    const { ui, state } = this.d;
    const open = ui.headMenu;
    const s = state.sessions.get(session)?.session;
    if (!open || open.session !== session || !s || open.busy !== undefined) return;
    open.busy = key;
    open.error = undefined;
    open.note = undefined;
    this.d.draw();
    try {
      await this.d.rpc.request("session.setModel", { id: session, [key]: value });
      const was = { ...(s.stats?.model !== undefined ? { model: s.stats.model } : {}), ...(s.stats?.effort !== undefined ? { effort: s.stats.effort } : {}) };
      const before = livePick(s, ui.headPicks.get(session));
      ui.headPicks.set(session, { ...before, [key]: value, was });
      const words = key === "model" ? (MODEL_CHOICES.find((c) => c.value === value)?.label ?? value) : (EFFORT_WORDS[value as EffortLevel] ?? value);
      open.note = key === "model" ? `/model ${value} sent: it switches to ${words} at its prompt, Claude Code's question about it answered yes, and runs on it from its next turn.` : `/effort ${value} sent: it takes ${words} effort at its prompt, from its next turn on.`;
    } catch (e) {
      open.error = why(e);
      this.d.fail(key, e);
    } finally {
      open.busy = undefined;
      this.d.draw();
    }
  }

  private async restart(session: string): Promise<void> {
    const { ui, state } = this.d;
    const open = ui.headMenu;
    const s = state.sessions.get(session)?.session;
    if (!open || open.session !== session || open.restart === undefined || !s || open.busy !== undefined) return;
    const profile = open.restart;
    open.busy = "profile";
    open.error = undefined;
    // Its tab stays while it is down, and shows it again once it is back.
    this.d.dispatch({ type: "session.restarting", id: session, on: true });
    this.d.draw();
    try {
      await this.d.rpc.request("session.reopen", { id: session, node: s.node, profile, ...(s.status !== "ended" ? { restart: true } : {}) });
      ui.headPicks.delete(session);
      if (ui.headMenu === open) ui.headMenu = undefined;
      // The node answers as it is back; the news of it may come a moment later.
      await this.back(session);
    } catch (e) {
      open.error = why(e);
      open.restart = undefined;
      this.d.fail("restart", e);
    } finally {
      open.busy = undefined;
      this.d.dispatch({ type: "session.restarting", id: session, on: false });
      this.d.draw();
    }
  }

  /** Waits for a session reopened to show running again, `RESTART_BACK_MS` at most. */
  private async back(session: string): Promise<void> {
    const until = Date.now() + RESTART_BACK_MS;
    while (Date.now() < until) {
      const c = this.d.state.sessions.get(session);
      if (c !== undefined && c.session.status !== "ended") return;
      await new Promise((r) => setTimeout(r, RESTART_POLL_MS));
    }
  }
}
