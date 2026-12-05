// Pinned agents on the host's line: what the view asks for as it connects (`pin.list`,
// `pins.get`), the notices it folds in (`pin.state`, `pins.state`), and what its controls ask of
// the node: Pin and the menu it opens (`pin.set`, `pin.remove`), Turn on (`session.wake`), the
// read of what a pinned agent last did once its tab is open (`pin.read`), and which agents the
// rail lists, this device's choice, kept in the host's prefs. A node or an app older than pins
// refuses `pin.list` (`unsupported`): no pin control shows then, and no closed agent stays.

import type { Pin, PinsSettings } from "@cophyla/protocol";
import type { Action, ViewState } from "./model.ts";
import { closedPin, pinOf, PINS_SHOW } from "./pinmodel.ts";
import type { PinsShow } from "./pinmodel.ts";
import type { UiState } from "./render.ts";
import type { HostRpc } from "./rpc.ts";
import { ViewRpcError } from "./rpc.ts";

export interface PinDeps {
  rpc: HostRpc;
  state: ViewState;
  ui: UiState;
  dispatch: (action: Action) => void;
  draw: () => void;
  /** Shows a session's tab, as a press on it in the rail does. */
  select: (session: string) => void;
  /** Keeps one of this device's choices in the host's prefs. */
  savePrefs: (key: string, value: unknown) => void;
  fail: (what: string, e: unknown) => void;
}

/** What went wrong, in the words the node gave. */
function why(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export class PinControl {
  private d: PinDeps;
  /** `pin.list` was refused as kept by the primary: asked again once the node may be it. */
  private refused = false;
  /** The unread mark last read for each session, so one is said once. */
  private read = new Map<string, number>();

  constructor(deps: PinDeps) {
    this.d = deps;
  }

  /** The rail's choice this device kept, as the host gave it back at `host.ready`. */
  restore(show: unknown): void {
    if (typeof show === "string" && (PINS_SHOW as readonly string[]).includes(show)) this.d.dispatch({ type: "pins.show", show: show as PinsShow });
  }

  /** The line is up: the pins and their settings, asked for afresh. */
  connected(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const { state, ui } = this.d;
    if (!state.scopes.includes("sessions:read")) return;
    try {
      const { pins } = await this.d.rpc.request<{ pins: Pin[] }>("pin.list", {});
      this.refused = false;
      this.d.dispatch({ type: "pins", pins });
      this.readShown();
    } catch (e) {
      // Older than pins: the controls and the closed agents go. Anything else leaves things as
      // they were, and the next connect asks again.
      if (e instanceof ViewRpcError && e.code === "unsupported") {
        ui.pinMenu = undefined;
        this.d.dispatch({ type: "pins" });
      }
      if (e instanceof ViewRpcError && e.code === "unavailable") this.refused = true;
      return;
    }
    try {
      const settings = await this.d.rpc.request<PinsSettings>("pins.get", {});
      this.d.dispatch({ type: "pins.settings", settings });
    } catch {
      this.d.dispatch({ type: "pins.settings" });
    }
  }

  /** The node's own row changed (it took the primary role, say): a refused list is asked again. */
  again(): void {
    if (this.refused) void this.load();
  }

  notification(method: string, params: unknown): boolean {
    switch (method) {
      case "pin.state": {
        this.d.dispatch({ type: "pin.state", params: params as { pins: Pin[] } });
        // a pinned agent's menu goes with its pin
        if (this.d.ui.pinMenu !== undefined && !this.d.state.agentPins.has(this.d.ui.pinMenu)) this.d.ui.pinMenu = undefined;
        this.readShown();
        return true;
      }
      case "pins.state":
        this.d.dispatch({ type: "pins.state", params: params as PinsSettings });
        return true;
      default:
        return false;
    }
  }

  /** The tab shown is a pinned agent's with something new: the user is looking at it. */
  readShown(): void {
    const { state, ui } = this.d;
    const id = ui.selected;
    if (id === undefined || !state.scopes.includes("sessions:write")) return;
    const unread = pinOf(state, id)?.unread;
    if (unread === undefined || this.read.get(id) === unread) return;
    this.read.set(id, unread);
    this.d.rpc.request("pin.read", { session: id }).catch(() => this.read.delete(id));
  }

  click(target: HTMLElement): boolean {
    const session = target.dataset["session"];
    switch (target.dataset["action"]) {
      case "pin-toggle":
        if (session) void this.toggle(session);
        return true;
      case "pin-auto":
        if (session) void this.autoClose(session, target.dataset["value"]);
        return true;
      case "pin-remove":
        if (session) void this.unpin(session);
        return true;
      case "pin-wake":
        if (session) void this.wake(session);
        return true;
      case "pin-reopen":
        if (session) {
          this.d.ui.newTerminal = undefined;
          this.d.select(session);
          void this.wake(session);
        }
        return true;
      case "pins-show": {
        const show = target.dataset["show"];
        if (show && (PINS_SHOW as readonly string[]).includes(show)) {
          this.d.dispatch({ type: "pins.show", show: show as PinsShow });
          this.d.savePrefs("pinsShow", show);
        }
        return true;
      }
      default:
        return false;
    }
  }

  /** A click anywhere: the menu closes unless it was in it or on a Pin. */
  outside(target: Element | null): void {
    if (this.d.ui.pinMenu !== undefined && this.d.ui.pinBusy === undefined && !target?.closest(".pin-menu, .pin-start")) this.dismiss();
  }

  /** Escape, or a press elsewhere: the menu goes. */
  dismiss(): boolean {
    if (this.d.ui.pinMenu === undefined) return false;
    this.d.ui.pinMenu = undefined;
    this.d.draw();
    return true;
  }

  /** Pin pins an agent; on a pinned one it opens its menu, and closes it again. */
  private async toggle(session: string): Promise<void> {
    const { ui, state } = this.d;
    if (pinOf(state, session)) {
      ui.pinMenu = ui.pinMenu === session ? undefined : session;
      ui.pinError = undefined;
      this.d.draw();
      return;
    }
    await this.busy(session, () => this.d.rpc.request("pin.set", { session }));
  }

  private async autoClose(session: string, value: string | undefined): Promise<void> {
    const autoClose = value === "on" ? true : value === "off" ? false : null;
    await this.busy(session, () => this.d.rpc.request("pin.set", { session, autoClose }));
  }

  private async unpin(session: string): Promise<void> {
    const ok = await this.busy(session, () => this.d.rpc.request("pin.remove", { session }));
    if (ok) this.d.ui.pinMenu = undefined;
    this.d.draw();
  }

  /** A request about one session's pin: its controls wait on it, and a refusal is said in its menu. */
  private async busy(session: string, request: () => Promise<unknown>): Promise<boolean> {
    const { ui } = this.d;
    ui.pinBusy = session;
    ui.pinError = undefined;
    this.d.draw();
    try {
      await request();
      return true;
    } catch (e) {
      ui.pinError = { session, text: why(e) };
      this.d.fail("pin", e);
      return false;
    } finally {
      if (ui.pinBusy === session) ui.pinBusy = undefined;
      this.d.draw();
    }
  }

  /** Turns a closed agent back on, and says so while it starts; a failure is said in its bar. */
  async wake(session: string): Promise<void> {
    const { state, ui } = this.d;
    const card = state.sessions.get(session);
    if (!card || !closedPin(state, card.session) || state.pinWaking.has(session)) return;
    if (ui.pinError?.session === session) ui.pinError = undefined;
    this.d.dispatch({ type: "pin.waking", session, on: true });
    try {
      await this.d.rpc.request("session.wake", { id: session });
    } catch (e) {
      ui.pinError = { session, text: why(e), wake: true };
    } finally {
      this.d.dispatch({ type: "pin.waking", session, on: false });
    }
  }
}
