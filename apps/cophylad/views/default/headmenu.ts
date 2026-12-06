// A session's ⚙ menu in the default view, drawn as render.ts draws the rest: built once, updated
// in place, its clicks and picks carried to headctl.ts.
//
// A session's header keeps Timeline | Terminal | Messages and ⓧ (Kill); the rest is in here: the
// Claude profile it runs under, its model and its effort, each a list to pick from; the text
// size (the chat's, or its terminal's controls while the terminal shows folded); then Pin, Track,
// Web, Connect and Lead, the header's own controls moved in, Pin's and Lead's lists opening in
// place under their rows.

import type { ClientSession as Session } from "@cophyla/protocol";
import { headSettings, restartWords } from "./headmodel.ts";
import type { HeadPick, HeadRow } from "./headmodel.ts";
import type { ViewState } from "./model.ts";
import { actionButton, el, lineIcon, reconcile, setData, setHidden, setText } from "./render.ts";
import type { UiState } from "./render.ts";

/** The menu open over a pane: whose, a switch on its way, a profile asked about, and what came of the last. */
export interface HeadMenuUi {
  session: string;
  busy?: "profile" | "model" | "effort";
  /** A profile picked: the session restarts under it once the user says so. */
  restart?: string;
  error?: string;
  /** What was typed into the session last, said under the rows. */
  note?: string;
}

/** A gear, drawn in the button's own colour. */
export const gearIcon = (): SVGSVGElement =>
  lineIcon("0 0 24 24", ["M12 8.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8z", "M10.3 2.8h3.4l.5 2.4 1.8.9 2.1-1.3 2.4 2.4-1.3 2.1.9 1.8 2.4.5v3.4l-2.4.5-.9 1.8 1.3 2.1-2.4 2.4-2.1-1.3-1.8.9-.5 2.4h-3.4l-.5-2.4-1.8-.9-2.1 1.3-2.4-2.4 1.3-2.1-.9-1.8-2.4-.5v-3.4l2.4-.5.9-1.8-1.3-2.1 2.4-2.4 2.1 1.3 1.8-.9z"]);

/** A ring with a cross in it: Kill. */
export const killIcon = (): SVGSVGElement => lineIcon("0 0 24 24", ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z", "M9 9l6 6", "M15 9l-6 6"]);

/** What picking a model or an effort here does, said under the lists until something is picked. */
export const MENU_NOTE = "A pick is typed into the agent as /model or /effort, and Claude Code keeps it as this account's default for new sessions. A model switched mid-conversation reads the whole conversation again; Claude Code asks first, and Cophyla says yes for you.";

const ROWS = [
  ["profile", "Profile"],
  ["model", "Model"],
  ["effort", "Effort"],
] as const;

/**
 * ⚙ and its menu: `size` the text size's controls, `items` the header's controls that move in,
 * each on a row of its own.
 */
export function createHeadMenu(size: HTMLElement[], items: HTMLElement[]): HTMLElement {
  const wrap = el("div", "head-menu-control");
  const start = actionButton("head-menu-start", "", "head-menu");
  start.setAttribute("aria-haspopup", "dialog");
  start.setAttribute("aria-label", "Agent settings");
  start.title = "Agent settings: its profile, model and effort, text size, Pin, Track, Web, Connect and Lead";
  start.append(gearIcon());
  const menu = el("div", "head-menu");
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", "Agent settings");
  menu.hidden = true;
  const agent = el("section", "head-agent");
  for (const [key, label] of ROWS) {
    const row = el("label", `head-row head-row-${key}`);
    const select = el("select", "head-select");
    select.dataset["pick"] = key;
    row.append(el("span", "head-label", label), select);
    agent.append(row);
  }
  const confirm = el("div", "head-confirm");
  confirm.setAttribute("role", "alertdialog");
  const buttons = el("div", "head-confirm-buttons");
  buttons.append(actionButton("head-restart-confirm", "Restart", "head-restart"), actionButton("head-restart-cancel", "Cancel", "head-restart-cancel"));
  confirm.append(el("p", "head-confirm-title"), el("p", "head-confirm-detail"), buttons);
  const error = el("p", "head-error");
  error.setAttribute("role", "alert");
  agent.append(el("p", "head-why"), confirm, error, el("p", "head-note"));
  const sizeRow = el("div", "head-size");
  sizeRow.append(el("span", "head-label", "Text size"), ...size);
  const list = el("div", "head-items");
  list.append(...items);
  menu.append(agent, sizeRow, list);
  wrap.append(start, menu);
  return wrap;
}

function createOption(): HTMLElement {
  return el("option");
}

/** One of the three lists: its choices, the one picked, and whether it may be changed now. */
function updateSelect(select: HTMLSelectElement, row: HeadRow<string>, s: Session, busy: boolean, connected: boolean): void {
  setData(select, "session", s.id);
  // What it runs at, when it is none of the choices, heads the list unpickable.
  const items = row.value === undefined ? [{ value: "", label: row.words ?? "Not known yet", none: true }, ...row.choices] : row.choices;
  reconcile(select, items, (o) => `${o.value}`, createOption, (n, o) => {
    const opt = n as HTMLOptionElement;
    // Its value as an attribute: without one an option's value is its text, and "" would pick none.
    if (opt.getAttribute("value") !== o.value) opt.setAttribute("value", o.value);
    setText(opt, o.label);
    opt.disabled = "none" in o;
  });
  const want = row.value ?? "";
  if (select.value !== want) select.value = want;
  select.disabled = row.why !== undefined || busy || !connected;
  const title = row.why ?? (row.words ? `Now: ${row.words}` : "");
  if (select.title !== title) select.title = title;
}

/** ⚙ and its menu, for the session shown: open while `ui.headMenu` names it. */
export function updateHeadMenu(wrap: HTMLElement, s: Session, state: ViewState, ui: UiState): void {
  const open = ui.headMenu?.session === s.id ? ui.headMenu : undefined;
  const start = wrap.querySelector<HTMLButtonElement>(".head-menu-start")!;
  setData(start, "session", s.id);
  start.setAttribute("aria-expanded", String(open !== undefined));
  const menu = wrap.querySelector<HTMLElement>(".head-menu")!;
  setHidden(menu, open === undefined);
  if (!open) return;
  const pick: HeadPick | undefined = ui.headPicks.get(s.id);
  const h = headSettings(state, s, pick);
  const agent = menu.querySelector<HTMLElement>(".head-agent")!;
  setHidden(agent, !h.claude);
  for (const [key] of ROWS) {
    const row = h[key] as HeadRow<string>;
    updateSelect(agent.querySelector<HTMLSelectElement>(`.head-row-${key} .head-select`)!, row, s, open.busy !== undefined || open.restart !== undefined, state.connected);
    setData(agent.querySelector<HTMLElement>(`.head-row-${key}`)!, "busy", open.busy === key ? "1" : "");
  }
  // One reason for the model and the effort, said once; the profile's own beside it when it differs.
  const whys = [...new Set([h.model.why, h.profile.why].filter((w): w is string => w !== undefined))];
  const why = agent.querySelector<HTMLElement>(".head-why")!;
  setText(why, whys.join(". "));
  setHidden(why, whys.length === 0);
  const confirm = agent.querySelector<HTMLElement>(".head-confirm")!;
  setHidden(confirm, open.restart === undefined);
  if (open.restart !== undefined) {
    const words = restartWords(state, s, open.restart);
    setText(confirm.querySelector(".head-confirm-title")!, words.title);
    setText(confirm.querySelector(".head-confirm-detail")!, words.detail);
    const go = confirm.querySelector<HTMLButtonElement>(".head-restart-confirm")!;
    setData(go, "session", s.id);
    const closed = s.status === "ended" && !state.restarting.has(s.id);
    setText(go, open.busy === "profile" ? (closed ? "Turning on…" : "Restarting…") : closed ? "Turn on" : "Restart");
    go.disabled = open.busy !== undefined || !state.connected;
    const cancel = confirm.querySelector<HTMLButtonElement>(".head-restart-cancel")!;
    setData(cancel, "session", s.id);
    cancel.disabled = open.busy !== undefined;
  }
  const error = agent.querySelector<HTMLElement>(".head-error")!;
  setText(error, open.error ?? "");
  setHidden(error, open.error === undefined);
  const note = agent.querySelector<HTMLElement>(".head-note")!;
  const words = open.note ?? (h.model.why === undefined ? MENU_NOTE : "");
  setText(note, words);
  setHidden(note, words === "");
}
