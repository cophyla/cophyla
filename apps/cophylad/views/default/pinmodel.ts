// Pinned agents, as the view keeps them: every pin from `pin.list` and `pin.state`, their settings
// from `pins.get` and `pins.state`, and which agents the rail shows (`PinsShow`, the user's choice
// on this device). A pinned agent that is closed keeps its card among the sessions, its session
// as the pin last saw it and marked ended, so its tab, its timeline and its composer stay: a
// message to it turns it back on. One unpinned while closed leaves with its card. Kept apart from
// model.ts, which folds these in through `applyPin`. ("Pinned" alone is the prompts waiting for
// the user, the strip over the chat; these are agents.)

import type { Pin } from "@cophyla/protocol";
import type { Action, SessionCard, ViewState } from "./model.ts";

/** A session as the view keeps it. */
type Session = SessionCard["session"];
import { openNotesOf } from "./notemodel.ts";

/** Which agents the rail lists: every one, closed pinned ones too; the running ones alone; or those and the closed ones with something new to read. */
export type PinsShow = "all" | "running" | "unread";
export const PINS_SHOW: readonly PinsShow[] = ["all", "running", "unread"];

/** The words of each choice, short for the rail and long for its title. */
export const PINS_SHOW_WORDS: Record<PinsShow, { label: string; title: string }> = {
  all: { label: "All", title: "Every agent: the running ones, and the pinned ones that are closed" },
  running: { label: "Running", title: "Only the agents running now" },
  unread: { label: "Unread", title: "The running agents, and the closed pinned ones with something you have not read" },
};

/** A closed pinned agent's session: the pin's last sight of it, ended. */
export function closedSession(p: Pin): Session {
  return { ...p.last, status: "ended", endedAt: p.last.endedAt ?? p.since };
}

function newCard(session: Session): SessionCard {
  return { session, open: false, opened: 0, events: new Map(), exhausted: false, loading: false, draft: "", sends: new Map(), unseen: false };
}

/** Folds a pins action in; false when the action is none of them. */
export function applyPin(state: ViewState, action: Action): boolean {
  switch (action.type) {
    case "pins":
      // refused (an older node or app, or no primary yet): no pin control shows, and no closed agent stays
      state.pinsOn = action.pins !== undefined;
      setPins(state, action.pins ?? []);
      return true;
    case "pin.state":
      state.pinsOn = true;
      setPins(state, action.params.pins);
      return true;
    case "pins.settings":
      if (action.settings) state.pinsSettings = action.settings;
      else delete state.pinsSettings;
      return true;
    case "pins.state":
      state.pinsSettings = action.params;
      return true;
    case "pins.show":
      state.pinsShow = action.show;
      return true;
    case "pin.waking":
      if (action.on) state.pinWaking.add(action.session);
      else state.pinWaking.delete(action.session);
      return true;
    default:
      return false;
  }
}

/**
 * The pins now: a closed one gets a card if it has none (its session as last seen), and a card
 * of an ended session no longer pinned goes. A live session's card is the node's to keep.
 */
function setPins(state: ViewState, pins: Pin[]): void {
  state.agentPins = new Map(pins.map((p) => [p.session, p]));
  for (const p of pins) {
    const c = state.sessions.get(p.session);
    if (!c) state.sessions.set(p.session, newCard(closedSession(p)));
    else if (c.session.status === "ended") c.session = closedSession(p);
  }
  for (const [id, c] of [...state.sessions]) if (c.session.status === "ended" && !state.agentPins.has(id)) state.sessions.delete(id);
}

/** The pin of a session, when it is pinned. */
export function pinOf(state: ViewState, session: string): Pin | undefined {
  return state.agentPins.get(session);
}

/** Whether a session is a pinned agent that is closed now. */
export function closedPin(state: ViewState, session: Session): boolean {
  return session.status === "ended" && state.agentPins.has(session.id);
}

/** Whether a closed pinned agent has something the user has not read: work it finished, or a note for them. */
export function pinUnread(state: ViewState, session: string): boolean {
  return pinOf(state, session)?.unread !== undefined;
}

/**
 * Whether the rail lists a session's tab: a running one always; a closed pinned one as the
 * user's choice says, and always while it is the one shown, so it does not vanish under them.
 */
export function railLists(state: ViewState, card: SessionCard, shown?: string): boolean {
  const s = card.session;
  if (s.status !== "ended") return true;
  // Ended to be reopened under another profile: down for a moment, still its tab.
  if (state.restarting.has(s.id)) return true;
  if (!state.agentPins.has(s.id)) return false;
  if (s.id === shown) return true;
  if (state.pinsShow === "all") return true;
  if (state.pinsShow === "unread") return pinUnread(state, s.id) || openNotesOf(state, s.id).length > 0;
  return false;
}

/** Whether the pinned agent closes itself once idle, and why: its own say, else the settings'. */
export function autoCloses(state: ViewState, p: Pin): { on: boolean; own: boolean } {
  if (p.autoClose !== undefined) return { on: p.autoClose, own: true };
  return { on: state.pinsSettings?.autoClose ?? false, own: false };
}

/** The closed pinned agents, for the New terminal menu's list to turn back on: the last to close first. */
export function closedPins(state: ViewState): Session[] {
  const out: Session[] = [];
  for (const p of state.agentPins.values()) {
    const c = state.sessions.get(p.session);
    if (c && c.session.status === "ended") out.push(c.session);
  }
  return out.sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0) || (a.id < b.id ? -1 : 1));
}

/** What a closed pinned agent's pane says it is. */
export function closedWords(state: ViewState, session: Session): string {
  const p = pinOf(state, session.id);
  const idle = p?.idleClosed !== undefined && p.idleClosed >= (session.endedAt ?? 0) - 5_000;
  return `${idle ? "Closed after idling" : "Closed"}. A message turns it back on where it last ran.`;
}

/** Whether this view may pin `s`: the node keeps pins, this view may change sessions, and it is an agent of the user's that can be taken up again. */
export function pinnable(state: ViewState, s: Session): boolean {
  return state.pinsOn === true && state.scopes.includes("sessions:write") && s.role !== "assistant" && s.native.transport !== "acp";
}

/** `90` as "1 h 30 min", `60` as "an hour". */
export function minutesWords(m: number): string {
  if (m === 60) return "an hour";
  if (m < 60) return `${m} minutes`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} hours` : `${h} h ${rest} min`;
}
