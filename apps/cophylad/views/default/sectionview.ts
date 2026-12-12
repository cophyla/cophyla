// The rail's sections in the default view, drawn as render.ts draws the rest: built once, updated
// in place, the clicks carried by `data-action` to sectionctl.ts. A section's own heading and
// what is under it are render.ts's, beside a folder's; here are the menu a right-click (a long
// press on a phone, ⋮ on a section's heading) opens over a tab, a section's heading or a
// folder's, the list of places Move to puts in its place, the question Delete asks, and New
// section in the rail's ⋮ menu.

import type { ViewState } from "./model.ts";
import { actionButton, el, lineIcon, setData, setHidden, setText } from "./render.ts";
import type { UiState } from "./render.ts";
import { parentOf, removeWords, sectionOfItem, sectionRows } from "./sectionmodel.ts";
import type { SectionMenu } from "./sectionmodel.ts";

/** A section's mark before its name: two cards stacked, a folder's heading having none. */
export const sectionIcon = (): SVGSVGElement => lineIcon("0 0 24 24", ["M4 8h16v11H4z", "M7 4.5h10"]);

/** Whether this view may change the sections: the node keeps them, and the view may change sessions. */
export function sectionsWritable(state: ViewState): boolean {
  return state.sectionsOn === true && state.scopes.includes("sessions:write");
}

// --- New section, in the rail's ⋮ menu ---------------------------------------------------------

export function createNewSectionItem(): HTMLButtonElement {
  const item = actionButton("rail-menu-item section-new-item", "New section", "section-new");
  item.setAttribute("role", "menuitem");
  item.title = "A heading of your own in this list, to put agents, group chats and terminals in";
  return item;
}

export function renderNewSectionItem(menu: HTMLElement, state: ViewState): void {
  setHidden(menu.querySelector<HTMLElement>(".section-new-item")!, !sectionsWritable(state));
}

// --- the menu ------------------------------------------------------------------------------------

/** The menu's items, every one built once; which show is the target's kind's. */
const ITEMS: [action: string, kinds: string][] = [
  ["section-move-open", "item section folder"],
  ["section-new-with", "item"],
  ["section-unplace", "item"],
  ["section-rename", "section"],
  ["section-new-inside", "section"],
  ["section-byfolder", "section"],
  ["section-delete", "section"],
  ["section-new-here", "folder"],
];

function createSectionMenu(): HTMLElement {
  const menu = el("div", "rail-menu section-menu");
  menu.setAttribute("role", "menu");
  const items = el("div", "section-menu-items");
  for (const [action] of ITEMS) {
    const b = actionButton("rail-menu-item", "", action);
    b.setAttribute("role", action === "section-byfolder" ? "menuitemcheckbox" : "menuitem");
    if (action === "section-move-open") b.setAttribute("aria-haspopup", "true");
    if (action === "section-delete") b.classList.add("section-danger");
    items.append(b);
  }
  // Delete's question, in the items' place.
  const confirm = el("div", "section-confirm");
  confirm.setAttribute("role", "alert");
  const buttons = el("div", "section-confirm-buttons");
  buttons.append(actionButton("section-confirm-yes", "Delete", "section-delete-yes"), actionButton("section-confirm-no", "Cancel", "section-delete-no"));
  confirm.append(el("p", "section-confirm-words"), buttons);
  // Move to's places, in the items' place.
  const move = el("div", "section-move");
  const head = el("div", "folder-head section-move-head");
  const back = actionButton("folder-back", "‹", "section-move-back");
  back.setAttribute("aria-label", "Back");
  head.append(back, el("span", "folder-title section-move-title", "Move to"));
  const places = el("div", "section-places");
  places.setAttribute("role", "group");
  places.setAttribute("aria-label", "Places");
  move.append(head, places);
  menu.append(items, confirm, move, el("p", "rail-menu-note"));
  return menu;
}

/** A place Move to offers: where the target goes (`data-to`), its words, how far in, whether it is where the target is now. */
interface PlaceRow {
  to: string;
  label: string;
  title: string;
  depth: number;
  here: boolean;
  kind?: "out" | "new";
}

function placeRows(state: ViewState, m: SectionMenu): PlaceRow[] {
  const t = m.target;
  const rows: PlaceRow[] = [];
  if (t.kind === "section") {
    const s = state.sections.get(t.id);
    const atTop = s !== undefined && parentOf(state, s) === undefined && s.folder === undefined;
    rows.push({ to: "top", label: "The top of the list", title: "A heading of its own among the folders'", depth: 0, here: atTop, kind: "out" });
    for (const r of sectionRows(state, t.id)) {
      rows.push({ to: r.section.id, label: r.section.name, title: r.path, depth: r.depth, here: s !== undefined && parentOf(state, s) === r.section.id && s.folder === undefined });
    }
    return rows;
  }
  const items = t.kind === "item" ? [t.item] : t.items;
  const now = new Set(items.map((i) => sectionOfItem(state, i)));
  if ([...now].some((s) => s !== undefined)) {
    const one = items.length === 1;
    rows.push({ to: "none", label: one ? "Back to its folder" : "Back to their folders", title: "Out of the sections, under the folder it works in", depth: 0, here: false, kind: "out" });
  }
  const only = now.size === 1 ? [...now][0] : undefined;
  for (const r of sectionRows(state)) rows.push({ to: r.section.id, label: r.section.name, title: r.path, depth: r.depth, here: only === r.section.id });
  rows.push({ to: "new", label: "New section…", title: "Make a section with it in, and name it", depth: 0, here: false, kind: "new" });
  return rows;
}

/** The words of each item, by the target. */
function itemWords(state: ViewState, m: SectionMenu, action: string): { text: string; title: string; hidden: boolean; checked?: boolean } {
  const t = m.target;
  switch (action) {
    case "section-move-open":
      if (t.kind === "item") return { text: "Move to section…", title: "Put it in one of your sections, or take it out", hidden: false };
      if (t.kind === "section") return { text: "Move to…", title: "Put this section inside another, or at the top of the list", hidden: false };
      return { text: "Move its tabs to…", title: "Put every tab under this folder in one of your sections", hidden: t.items.length === 0 };
    case "section-new-with": {
      const inside = t.kind === "item" ? sectionOfItem(state, t.item) : undefined;
      return { text: inside !== undefined ? "New section with it, inside this one" : "New section with it", title: "Make a section with this tab in it, and name it", hidden: false };
    }
    case "section-unplace": {
      const inside = t.kind === "item" ? sectionOfItem(state, t.item) : undefined;
      const name = inside !== undefined ? state.sections.get(inside)?.name : undefined;
      return { text: name !== undefined ? `Take out of “${name}”` : "", title: "Back under the folder it works in", hidden: name === undefined };
    }
    case "section-rename":
      return { text: "Rename", title: "Give this section another name", hidden: false };
    case "section-new-inside":
      return { text: "New section inside", title: "Make a section in this one, and name it", hidden: false };
    case "section-byfolder": {
      const on = t.kind === "section" && state.sections.get(t.id)?.byFolder === true;
      return { text: "Group by folder", title: on ? "List its tabs as one list again" : "Group the tabs in it under the folders they work in, as the list's own are", hidden: false, checked: on };
    }
    case "section-delete":
      return { text: "Delete section…", title: "Delete it; nothing in it is closed or lost", hidden: false };
    case "section-new-here":
      return { text: "New section here", title: "Make a section under this folder's heading, and name it", hidden: false };
    default:
      return { text: "", title: "", hidden: true };
  }
}

/** The menu, fixed where it was asked for and kept inside the frame, over the phone's sliding rail too. */
export function renderSectionMenu(app: HTMLElement, state: ViewState, ui: UiState): void {
  let menu = app.querySelector<HTMLElement>(":scope > .section-menu");
  const m = ui.sectionMenu;
  if (!m) {
    if (menu) setHidden(menu, true);
    return;
  }
  if (!menu) {
    menu = createSectionMenu();
    app.append(menu);
  }
  const t = m.target;
  const label = t.kind === "item" ? t.name : t.kind === "folder" ? t.name : (state.sections.get(t.id)?.name ?? "Section");
  menu.setAttribute("aria-label", label);
  setData(menu, "kind", t.kind);
  const view = m.confirm ? "confirm" : m.moving ? "move" : "items";
  setData(menu, "view", view);
  const busy = m.busy === true || !state.connected;
  const items = menu.querySelector<HTMLElement>(".section-menu-items")!;
  setHidden(items, view !== "items");
  for (const b of Array.from(items.querySelectorAll<HTMLButtonElement>(".rail-menu-item"))) {
    const action = b.dataset["action"]!;
    const kinds = ITEMS.find(([a]) => a === action)?.[1] ?? "";
    const w = itemWords(state, m, action);
    setHidden(b, !kinds.split(" ").includes(t.kind) || w.hidden);
    setText(b, w.text);
    b.title = w.title;
    if (w.checked !== undefined) {
      b.setAttribute("aria-checked", String(w.checked));
      setData(b, "checked", String(w.checked));
    }
    b.disabled = busy;
  }
  const confirm = menu.querySelector<HTMLElement>(".section-confirm")!;
  setHidden(confirm, view !== "confirm");
  if (view === "confirm" && t.kind === "section") setText(confirm.querySelector(".section-confirm-words")!, removeWords(state, t.id));
  for (const b of Array.from(confirm.querySelectorAll<HTMLButtonElement>("button"))) b.disabled = busy;
  const move = menu.querySelector<HTMLElement>(".section-move")!;
  setHidden(move, view !== "move");
  if (view === "move") {
    setText(move.querySelector(".section-move-title")!, t.kind === "item" ? `Move ${t.name} to` : t.kind === "folder" ? `Move ${t.name}'s tabs to` : `Move ${label} to`);
    const list = move.querySelector<HTMLElement>(".section-places")!;
    const rows = placeRows(state, m);
    const key = JSON.stringify(rows);
    if (list.dataset["rows"] !== key) {
      list.dataset["rows"] = key;
      list.replaceChildren(
        ...rows.map((r) => {
          const b = actionButton("rail-menu-item section-place", r.here ? `${r.label} ✓` : r.label, "section-move-to");
          b.setAttribute("role", "menuitem");
          b.dataset["to"] = r.to;
          b.title = r.here ? `${r.title}: it is here now` : r.title;
          if (r.kind) b.dataset["kind"] = r.kind;
          b.style.setProperty("--depth", String(r.depth));
          if (r.to !== "top" && r.to !== "none" && r.to !== "new") b.prepend(sectionIcon());
          return b;
        }),
      );
    }
    for (const b of Array.from(list.querySelectorAll<HTMLButtonElement>("button"))) {
      const row = rows.find((r) => r.to === b.dataset["to"]);
      b.disabled = busy || row?.here === true;
    }
  }
  const note = menu.querySelector<HTMLElement>(":scope > .rail-menu-note")!;
  setText(note, m.note ?? "");
  setHidden(note, m.note === undefined);
  setHidden(menu, false);
  // Where it was asked for, moved in from an edge it would run past.
  const x = Math.max(4, Math.min(m.x, window.innerWidth - menu.offsetWidth - 4));
  const y = Math.max(4, Math.min(m.y, window.innerHeight - menu.offsetHeight - 4));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}
