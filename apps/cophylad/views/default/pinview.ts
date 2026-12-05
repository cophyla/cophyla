// Pinned agents in the default view, drawn as render.ts draws the rest: built once, updated in
// place, the clicks carried by `data-action` to pinctl.ts.
//
// Pin, in a session's head beside Track, keeps the agent for the long term; once pinned it opens a
// small menu: whether it closes itself when idle (as Settings says, always, never) and Unpin. A
// pinned agent's tab has a pin on it, and a closed one's is dimmed: its timeline still shows, a
// bar over it says it is closed with Turn on, and a message sent to it turns it back on first.
// Over the rail's folders, once anything is pinned, which agents it lists: All, Running, Unread.
// New terminal's menu lists the closed pinned agents to turn back on.

import type { ClientSession as Session } from "@cophyla/protocol";
import type { ViewState } from "./model.ts";
import { autoCloses, closedPin, closedPins, closedWords, minutesWords, pinnable, pinOf, PINS_SHOW, PINS_SHOW_WORDS } from "./pinmodel.ts";
import { actionButton, el, lineIcon, reconcile, setData, setHidden, setText } from "./render.ts";
import type { UiState } from "./render.ts";

/** A pushpin, drawn in the button's own colour. */
export const pinIcon = (): SVGSVGElement => lineIcon("0 0 24 24", ["M9 4h6l-1 5 3 3H7l3-3z", "M12 12v8"]);

// --- Pin, and its menu ---------------------------------------------------------------------------

export function createPinControl(): HTMLElement {
  const wrap = el("div", "pin-control");
  const start = actionButton("pin-start", "", "pin-toggle");
  start.setAttribute("aria-haspopup", "menu");
  start.append(pinIcon(), el("span", "pin-word", "Pin"));
  const menu = el("div", "pin-menu");
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  const auto = el("div", "pin-auto");
  auto.setAttribute("role", "group");
  auto.setAttribute("aria-label", "Closes itself when idle");
  for (const [value, label] of [
    ["default", "As Settings say"],
    ["on", "Always"],
    ["off", "Never"],
  ] as const) {
    const b = actionButton("pin-auto-choice", label, "pin-auto");
    b.setAttribute("role", "menuitemradio");
    b.dataset["value"] = value;
    auto.append(b);
  }
  const unpin = actionButton("pin-remove", "Unpin", "pin-remove");
  unpin.setAttribute("role", "menuitem");
  unpin.title = "No longer kept: once closed it leaves the rail, and a message no longer turns it back on";
  const error = el("p", "pin-error");
  error.setAttribute("role", "alert");
  menu.append(el("p", "pin-menu-title", "Pinned"), el("p", "pin-menu-label", "Closes itself when idle"), auto, el("p", "pin-menu-note"), error, unpin);
  wrap.append(start, menu);
  return wrap;
}

export function updatePinControl(wrap: HTMLElement, s: Session, state: ViewState, ui: UiState): void {
  const shown = pinnable(state, s);
  setHidden(wrap, !shown);
  if (!shown) return;
  const p = pinOf(state, s.id);
  const start = wrap.querySelector<HTMLButtonElement>(".pin-start")!;
  setData(start, "session", s.id);
  setData(start, "pinned", p ? "1" : "");
  start.setAttribute("aria-pressed", p ? "true" : "false");
  start.disabled = !state.connected || ui.pinBusy === s.id;
  setText(start.querySelector(".pin-word")!, p ? "Pinned" : "Pin");
  const words = p ? "Pinned: kept for the long term. Change whether it closes itself when idle, or unpin it" : "Pin this agent: keep it for the long term, closed or running, and a message turns it back on once closed";
  if (start.title !== words) {
    start.title = words;
    start.setAttribute("aria-label", words);
  }
  const open = p !== undefined && ui.pinMenu === s.id;
  start.setAttribute("aria-expanded", String(open));
  const menu = wrap.querySelector<HTMLElement>(".pin-menu")!;
  setHidden(menu, !open);
  if (!open || !p) return;
  const auto = autoCloses(state, p);
  const settingsWord = state.pinsSettings ? (state.pinsSettings.autoClose ? `on, after ${minutesWords(state.pinsSettings.idleMinutes)}` : "off") : "";
  const value = p.autoClose === undefined ? "default" : p.autoClose ? "on" : "off";
  for (const b of Array.from(menu.querySelectorAll<HTMLButtonElement>(".pin-auto-choice"))) {
    setData(b, "session", s.id);
    b.setAttribute("aria-checked", b.dataset["value"] === value ? "true" : "false");
    b.disabled = !state.connected || ui.pinBusy === s.id;
    if (b.dataset["value"] === "default") setText(b, settingsWord ? `As Settings say (${settingsWord})` : "As Settings say");
  }
  const idle = state.pinsSettings?.idleMinutes;
  setText(menu.querySelector(".pin-menu-note")!, auto.on ? `It closes once it has idled ${idle !== undefined ? minutesWords(idle) : "its time"} with nothing to do. Its chat stays here, and a message turns it back on.` : "It stays open until you close it. Closed, its chat stays here, and a message turns it back on.");
  const error = menu.querySelector<HTMLElement>(".pin-error")!;
  setText(error, ui.pinError?.session === s.id ? ui.pinError.text : "");
  setHidden(error, ui.pinError?.session !== s.id);
  const unpin = menu.querySelector<HTMLButtonElement>(".pin-remove")!;
  setData(unpin, "session", s.id);
  unpin.disabled = !state.connected || ui.pinBusy === s.id;
}

// --- a closed one's bar ----------------------------------------------------------------------------

export function createClosedBar(): HTMLElement {
  const bar = el("div", "pin-closed");
  bar.setAttribute("role", "status");
  bar.append(pinIcon(), el("span", "pin-closed-words"), actionButton("pin-wake", "Turn on", "pin-wake"));
  bar.hidden = true;
  return bar;
}

export function updateClosedBar(bar: HTMLElement, s: Session, state: ViewState, ui: UiState): void {
  const closed = closedPin(state, s);
  setHidden(bar, !closed);
  if (!closed) return;
  const waking = state.pinWaking.has(s.id);
  const failed = ui.pinError?.session === s.id && ui.pinError.wake === true ? ui.pinError.text : undefined;
  setText(bar.querySelector(".pin-closed-words")!, waking ? "Turning it back on where it last ran…" : failed ? `It did not come back: ${failed}` : closedWords(state, s));
  const wake = bar.querySelector<HTMLButtonElement>(".pin-wake")!;
  setData(wake, "session", s.id);
  setText(wake, waking ? "Turning on…" : "Turn on");
  wake.disabled = !state.connected || waking || !state.scopes.includes("sessions:write");
  wake.title = "Start it again where it left off, under the account and in the mode it last had";
}

// --- which agents the rail lists -------------------------------------------------------------------

export function createRailShow(): HTMLElement {
  const row = el("div", "rail-show");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Which agents the list shows");
  for (const show of PINS_SHOW) {
    const b = actionButton("rail-show-choice", PINS_SHOW_WORDS[show].label, "pins-show");
    b.dataset["show"] = show;
    b.title = PINS_SHOW_WORDS[show].title;
    row.append(b);
  }
  row.hidden = true;
  return row;
}

/** Shown once something is pinned: without a closed agent to hide, every choice lists the same. */
export function updateRailShow(row: HTMLElement, state: ViewState): void {
  setHidden(row, state.pinsOn !== true || state.agentPins.size === 0);
  for (const b of Array.from(row.querySelectorAll<HTMLButtonElement>(".rail-show-choice"))) b.setAttribute("aria-pressed", b.dataset["show"] === state.pinsShow ? "true" : "false");
}

// --- a tab's pin ------------------------------------------------------------------------------------

/** A pin on a pinned agent's tab, and a closed one's tab dimmed: the words for its title, or "". */
export function updateTabPin(tab: HTMLElement, s: Session, state: ViewState): string {
  const pinned = pinOf(state, s.id) !== undefined;
  const closed = pinned && s.status === "ended";
  setData(tab, "pinned", pinned ? "1" : "");
  setData(tab, "closed", closed ? "1" : "");
  let mark = tab.querySelector<HTMLElement>(":scope > .tab-pin");
  if (pinned && !mark) {
    mark = el("span", "tab-pin");
    mark.setAttribute("role", "img");
    mark.append(pinIcon());
    tab.querySelector(".tab-title")!.after(mark);
  }
  if (mark) {
    setHidden(mark, !pinned);
    mark.setAttribute("aria-label", closed ? "pinned, closed" : "pinned");
  }
  return closed ? "Pinned, closed: a message turns it back on" : pinned ? "Pinned" : "";
}

// --- New terminal's closed agents ----------------------------------------------------------------

export function createPinRows(): HTMLElement {
  const section = el("div", "new-terminal-pins");
  section.setAttribute("role", "group");
  section.setAttribute("aria-label", "Pinned agents, closed");
  section.append(el("p", "new-terminal-machine-name new-terminal-pins-name", "Pinned agents"), el("div", "new-terminal-pins-list"));
  section.hidden = true;
  return section;
}

/** The closed pinned agents whose name or folder holds the menu's filter, each turned back on by a press. */
export function updatePinRows(section: HTMLElement, state: ViewState, filter: string, label: (s: Session) => string, machine: (s: Session) => string | undefined): void {
  const want = filter.trim().toLowerCase();
  const rows = state.pinsOn === true && state.scopes.includes("sessions:write") ? closedPins(state).filter((s) => !want || label(s).toLowerCase().includes(want) || s.cwd.toLowerCase().includes(want)) : [];
  setHidden(section, rows.length === 0);
  reconcile(
    section.querySelector<HTMLElement>(".new-terminal-pins-list")!,
    rows,
    (s) => s.id,
    () => {
      const b = actionButton("new-terminal-place new-terminal-pin", "", "pin-reopen");
      const hint = el("span", "place-hint");
      hint.append(el("bdi"));
      b.append(pinIcon(), el("span", "place-name"), hint);
      return b;
    },
    (b, s) => {
      setData(b, "session", s.id);
      const waking = state.pinWaking.has(s.id);
      setText(b.querySelector(".place-name")!, label(s));
      const on = machine(s);
      setText(b.querySelector(".place-hint bdi")!, waking ? "Turning on…" : `${on ? `${on} · ` : ""}${s.cwd}`);
      (b as HTMLButtonElement).disabled = waking || !state.connected;
      b.title = `Turn ${label(s)} back on in ${s.cwd}, and show it`;
    },
  );
}
