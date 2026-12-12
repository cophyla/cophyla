// The rail's sections, as the view keeps them: every section from `section.list` and
// `section.state`, and which section each tab is in (a session, a group chat, a terminal, by
// `kind:id`). `selectGroups` in model.ts lays the rail out from them: a section among the
// folders' headings, by name; its tabs taken from under their folders; with `byFolder`, those
// grouped by folder inside it. Kept apart from model.ts, which folds these in through
// `applySection`. A node or an app older than sections refuses `section.list`: `sectionsOn` is
// false then, and no section control shows.

import type { RailFolder, RailItem, RailLayout, RailSection } from "@cophyla/protocol";
import type { Action, SessionGroup, ViewState } from "./model.ts";

/**
 * What the rail's menu is about: a tab, a section's heading, or a folder's heading (inside the
 * section `within`, one grouping by folder) with the tabs under it as they were when it opened.
 */
export type SectionTarget =
  | { kind: "item"; item: RailItem; name: string }
  | { kind: "section"; id: string }
  | { kind: "folder"; key: string; folder: RailFolder; within?: string; name: string; items: RailItem[] };

/** The rail's menu of a tab or a heading, where it was asked for: its items, Move to's list of places in their place, or Delete's question. */
export interface SectionMenu {
  target: SectionTarget;
  x: number;
  y: number;
  moving?: boolean;
  confirm?: boolean;
  busy?: boolean;
  /** Why the last request from it failed. */
  note?: string;
}

/** A section being named, its field in its heading's place: `draft` what is typed so far. */
export interface SectionRename {
  id: string;
  draft: string;
  busy?: boolean;
}

/** A tab's key among the places: its kind and its id, as the node keeps it. */
export function itemKey(item: RailItem): string {
  return `${item.kind}:${item.id}`;
}

/** A section's key in the rail: what folds it, and what its heading is found by. No folder's key starts so: theirs start with a node's id. */
export function sectionKey(id: string): string {
  return `section:${id}`;
}

/** The name a new section takes until the user names it: the first of `New section`, `New section 2`, … no section has. */
export function freshName(state: Pick<ViewState, "sections">): string {
  const names = new Set([...state.sections.values()].map((s) => s.name));
  if (!names.has("New section")) return "New section";
  for (let n = 2; ; n++) if (!names.has(`New section ${n}`)) return `New section ${n}`;
}

/** Folds a section action in; false when the action is none of them. */
export function applySection(state: ViewState, action: Action): boolean {
  switch (action.type) {
    case "sections":
      // refused (an older node or app, limited access, or no primary yet): no section shows, and every tab is under its folder
      state.sectionsOn = action.layout !== undefined;
      setLayout(state, action.layout ?? { sections: [], items: [] });
      return true;
    case "section.state":
      state.sectionsOn = true;
      setLayout(state, action.params);
      return true;
    case "section.made":
      // the answer to a change from here, before the node's word of it comes
      state.sections.set(action.section.id, action.section);
      return true;
    case "section.placed":
      for (const item of action.items) {
        if (action.section === null) state.sectionOf.delete(itemKey(item));
        else state.sectionOf.set(itemKey(item), action.section);
      }
      return true;
    default:
      return false;
  }
}

function setLayout(state: ViewState, layout: RailLayout): void {
  state.sections = new Map(layout.sections.map((s) => [s.id, s]));
  state.sectionOf = new Map(layout.items.filter((i) => state.sections.has(i.section)).map((i) => [itemKey(i), i.section]));
}

/** The section a tab is in, of the ones there are. */
export function sectionOfItem(state: Pick<ViewState, "sections" | "sectionOf">, item: RailItem): string | undefined {
  const s = state.sectionOf.get(itemKey(item));
  return s !== undefined && state.sections.has(s) ? s : undefined;
}

/** A section's parent, of the ones there are: none for one at the top, or one whose parent went. */
export function parentOf(state: Pick<ViewState, "sections">, s: RailSection): string | undefined {
  return s.parent !== undefined && state.sections.has(s.parent) ? s.parent : undefined;
}

/** A section and every section inside it, by id. */
export function sectionFamily(state: Pick<ViewState, "sections">, id: string): Set<string> {
  const family = new Set<string>([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const s of state.sections.values()) {
      const p = parentOf(state, s);
      if (p !== undefined && family.has(p) && !family.has(s.id)) {
        family.add(s.id);
        grew = true;
      }
    }
  }
  return family;
}

/** A row of the list of sections a menu offers: the section, how deep it stands, and the path of names to it. */
export interface SectionRow {
  section: RailSection;
  depth: number;
  path: string;
}

/**
 * Every section as a menu lists them: each after the one it stands in, indented, the ones at a
 * level by name as the rail has them; the sections of `without` left out, with all inside them.
 */
export function sectionRows(state: Pick<ViewState, "sections">, without?: string): SectionRow[] {
  const skip = without !== undefined ? sectionFamily(state, without) : new Set<string>();
  const inside = new Map<string | undefined, RailSection[]>();
  for (const s of state.sections.values()) {
    const p = parentOf(state, s);
    const list = inside.get(p) ?? [];
    list.push(s);
    inside.set(p, list);
  }
  const rows: SectionRow[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | undefined, depth: number, over: string) => {
    const level = (inside.get(parent) ?? []).slice().sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
    for (const s of level) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      const path = over ? `${over} › ${s.name}` : s.name;
      if (!skip.has(s.id)) rows.push({ section: s, depth, path });
      walk(s.id, depth + 1, path);
    }
  };
  walk(undefined, 0, "");
  return rows;
}

/** What a section holds, in a few words: its tabs and its sections, every one inside it counted. */
export function heldWords(state: Pick<ViewState, "sections" | "sectionOf">, id: string): { tabs: number; sections: number } {
  const family = sectionFamily(state, id);
  let tabs = 0;
  for (const s of state.sectionOf.values()) if (family.has(s)) tabs++;
  return { tabs, sections: family.size - 1 };
}

/** What Delete says it does: where the section's tabs and sections go. */
export function removeWords(state: Pick<ViewState, "sections" | "sectionOf">, id: string): string {
  const s = state.sections.get(id);
  if (!s) return "";
  let tabs = 0;
  for (const sec of state.sectionOf.values()) if (sec === id) tabs++;
  let inner = 0;
  for (const x of state.sections.values()) if (parentOf(state, x) === id) inner++;
  const parent = parentOf(state, s);
  const into = parent !== undefined ? `into “${state.sections.get(parent)!.name}”` : "";
  const parts: string[] = [];
  if (tabs > 0) parts.push(`${tabs === 1 ? "its tab goes" : `its ${tabs} tabs go`} ${parent !== undefined ? into : tabs === 1 ? "back to its folder" : "back to their folders"}`);
  if (inner > 0) parts.push(`${inner === 1 ? "the section in it moves" : `the ${inner} sections in it move`} ${parent !== undefined ? into : "to the top"}`);
  const text = parts.join(", and ");
  return `Delete “${s.name}”? ${text === "" ? "It is empty." : `${text.charAt(0).toUpperCase()}${text.slice(1)}.`}`;
}

/** The tabs under a folder's heading, its own and those of the folders inside it, never a section's: what Move its tabs moves. */
export function folderItems(group: SessionGroup, chats: Map<string, { id: string }[]>): RailItem[] {
  const items: RailItem[] = [];
  const walk = (g: SessionGroup) => {
    if (g.section !== undefined) return;
    for (const c of g.sessions) items.push({ kind: "session", id: c.session.id });
    for (const t of g.terminals) items.push({ kind: "terminal", id: t.id });
    for (const chat of chats.get(g.key) ?? []) items.push({ kind: "group", id: chat.id });
    for (const inner of g.groups) walk(inner);
  };
  walk(group);
  return items;
}

/** The group in the rail's tree whose key is `key`, at any depth. */
export function findGroup(level: SessionGroup[], key: string): SessionGroup | undefined {
  for (const g of level) {
    if (g.key === key) return g;
    const inner = findGroup(g.groups, key);
    if (inner) return inner;
  }
  return undefined;
}
