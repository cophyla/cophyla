// The rail's sections: headings the user makes in the apps' rail, among the folders' own, which
// hold the tabs the user puts in them (an agent session, a group chat, a terminal) and sections of
// their own, as deep as `RAIL_SECTION_DEPTH_MAX`. A tab is in one section at most; a tab in none
// stands under its folder, as it always did. A section stands at the top of the rail or inside
// another, under a folder's heading there when it has `folder`, and may group its own tabs by
// folder (`byFolder`), the apps drawing the folders as the rail's own.
//
// The primary keeps them for every app of the user's alike, in one kv row under `rail.sections`,
// replicated to the backups like the pins, never the brain's and never in the cloud backup. The
// row is read afresh for every request, so a node that becomes the primary answers from what was
// replicated to it. A tab's place is kept by its id, which a session keeps through a `/clear` and
// a reopen, so a closed agent opened again comes back to its section. The places are kept past a
// tab's end, for that; past `RAIL_ITEMS_MAX` the ones put longest ago go back to their folders.
// Only the user's clients change them (`section.*`); every change is told as `section.state`.

import { GroupId, newId, RAIL_ITEMS_MAX, RAIL_SECTION_DEPTH_MAX, RAIL_SECTION_NAME_MAX, RAIL_SECTIONS_MAX, RailLayout, RpcError, SessionId } from "@cophyla/protocol";
import type { RailFolder, RailItem, RailPlacement, RailSection } from "@cophyla/protocol";
import type { Bus } from "../bus.ts";
import { SECTIONS_KV_NS } from "../grants/namespaces.ts";
import type { Logger } from "../log.ts";
import type { Store } from "../store/index.ts";

const KEY = "layout";

export interface SectionsDeps {
  store: Pick<Store, "kv">;
  bus: Pick<Bus, "emit">;
  log?: Logger;
  now?: () => number;
}

export interface SectionCreate {
  name: string;
  parent?: string;
  folder?: RailFolder;
  byFolder?: boolean;
  items?: RailItem[];
}

export interface SectionUpdate {
  id: string;
  name?: string;
  parent?: string | null;
  folder?: RailFolder | null;
  byFolder?: boolean;
}

/** A tab's key among the places: its kind and its id. */
export function itemKey(item: RailItem): string {
  return `${item.kind}:${item.id}`;
}

/** A section's name as kept: no control characters, its spaces run together, trimmed. */
export function sectionName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (clean === "") throw new RpcError("invalid", "a section needs a name");
  return clean.slice(0, RAIL_SECTION_NAME_MAX);
}

/** The layout as the row holds it, by id and by tab. */
interface Layout {
  sections: Map<string, RailSection>;
  items: Map<string, RailPlacement>;
}

export class Sections {
  private deps: SectionsDeps;
  private now: () => number;
  /** The row was there but this version could not read it (one from a later version, say): it is not written over unasked. */
  private unread = false;

  constructor(deps: SectionsDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
  }

  /** Every section and every tab in one. */
  layout(): RailLayout {
    return shape(this.read());
  }

  create(p: SectionCreate): RailSection {
    const l = this.read();
    if (l.sections.size >= RAIL_SECTIONS_MAX) throw new RpcError("conflict", `at most ${RAIL_SECTIONS_MAX} sections may be made: delete one first`);
    const name = sectionName(p.name);
    if (p.parent !== undefined) {
      need(l, p.parent);
      if (depth(l, p.parent) + 1 > RAIL_SECTION_DEPTH_MAX) throw new RpcError("invalid", `sections go at most ${RAIL_SECTION_DEPTH_MAX} deep`);
    }
    const now = this.now();
    const section: RailSection = {
      id: newId("railSection", now),
      name,
      ...(p.parent !== undefined ? { parent: p.parent } : {}),
      ...(p.folder !== undefined ? { folder: p.folder } : {}),
      ...(p.byFolder ? { byFolder: true } : {}),
      createdAt: now,
    };
    l.sections.set(section.id, section);
    if (p.items && p.items.length > 0) put(l, p.items, section.id, now);
    this.write(l);
    return section;
  }

  update(p: SectionUpdate): RailSection {
    const l = this.read();
    const was = need(l, p.id);
    const next: RailSection = { ...was };
    if (p.name !== undefined) next.name = sectionName(p.name);
    if (p.parent !== undefined) {
      if (p.parent === null) delete next.parent;
      else {
        need(l, p.parent);
        if (p.parent === was.id || within(l, p.parent, was.id)) throw new RpcError("invalid", "a section cannot go inside itself or a section of its own");
        next.parent = p.parent;
      }
    }
    if (p.folder !== undefined) {
      if (p.folder === null) delete next.folder;
      else next.folder = p.folder;
    }
    if (p.byFolder !== undefined) {
      if (p.byFolder) next.byFolder = true;
      else delete next.byFolder;
    }
    if (next.parent !== was.parent && (next.parent !== undefined ? depth(l, next.parent) : 0) + height(l, was.id) > RAIL_SECTION_DEPTH_MAX) {
      throw new RpcError("invalid", `sections go at most ${RAIL_SECTION_DEPTH_MAX} deep`);
    }
    l.sections.set(next.id, next);
    this.write(l);
    return next;
  }

  /**
   * Deletes a section, and nothing in it: its sections stand where it stood (under its folder's
   * heading when they had none of their own), and its tabs go into the section around it, or
   * back to their folders when it stood at the top.
   */
  remove(id: string): void {
    const l = this.read();
    const gone = need(l, id);
    for (const s of [...l.sections.values()]) {
      if (s.parent !== id) continue;
      const moved: RailSection = { ...s };
      if (gone.parent !== undefined) moved.parent = gone.parent;
      else delete moved.parent;
      if (moved.folder === undefined && gone.folder !== undefined) moved.folder = gone.folder;
      l.sections.set(s.id, moved);
    }
    for (const [k, item] of [...l.items]) {
      if (item.section !== id) continue;
      if (gone.parent !== undefined) l.items.set(k, { ...item, section: gone.parent });
      else l.items.delete(k);
    }
    l.sections.delete(id);
    this.write(l);
  }

  /** Moves tabs into a section, out of whichever held them; `null` back under their folders. */
  place(items: RailItem[], section: string | null): void {
    const l = this.read();
    if (section !== null) need(l, section);
    put(l, items, section, this.now());
    this.write(l);
  }

  private read(): Layout {
    const raw = this.deps.store.kv.get(SECTIONS_KV_NS, KEY);
    const l: Layout = { sections: new Map(), items: new Map() };
    if (raw === undefined) return l;
    const kept = RailLayout.safeParse(raw);
    if (!kept.success) {
      if (!this.unread) this.deps.log?.warn("the rail's sections could not be read; they stay as they are until one is changed");
      this.unread = true;
      return l;
    }
    this.unread = false;
    for (const s of kept.data.sections) l.sections.set(s.id, s);
    // a tab of a section gone (a row written by hand, say) is back under its folder
    for (const item of kept.data.items) if (l.sections.has(item.section)) l.items.set(itemKey(item), item);
    return l;
  }

  private write(l: Layout): void {
    const layout = shape(l);
    this.deps.store.kv.put(SECTIONS_KV_NS, KEY, layout, this.now());
    this.unread = false;
    this.deps.bus.emit("section.state", layout);
  }
}

function shape(l: Layout): RailLayout {
  return { sections: [...l.sections.values()].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)), items: [...l.items.values()] };
}

function need(l: Layout, id: string): RailSection {
  const s = l.sections.get(id);
  if (!s) throw new RpcError("not_found", "no such section: it was deleted");
  return s;
}

/** How deep a section stands: 1 at the top. A loop in a row written by hand ends the count. */
function depth(l: Layout, id: string): number {
  let d = 0;
  const seen = new Set<string>();
  for (let s = l.sections.get(id); s && !seen.has(s.id); s = s.parent !== undefined ? l.sections.get(s.parent) : undefined) {
    seen.add(s.id);
    d++;
  }
  return d;
}

/** How many levels a section is with the ones inside it: 1 alone. */
function height(l: Layout, id: string, seen = new Set<string>()): number {
  if (seen.has(id)) return 0;
  seen.add(id);
  let inner = 0;
  for (const s of l.sections.values()) if (s.parent === id) inner = Math.max(inner, height(l, s.id, seen));
  return 1 + inner;
}

/** Whether section `id` stands somewhere inside `outer`. */
function within(l: Layout, id: string, outer: string): boolean {
  const seen = new Set<string>();
  for (let s = l.sections.get(id); s && !seen.has(s.id); s = s.parent !== undefined ? l.sections.get(s.parent) : undefined) {
    if (s.parent === outer) return true;
    seen.add(s.id);
  }
  return false;
}

function put(l: Layout, items: RailItem[], section: string | null, now: number): void {
  for (const item of items) {
    if (item.kind === "session" && !SessionId.safeParse(item.id).success) throw new RpcError("invalid", `not a session's id: ${item.id}`);
    if (item.kind === "group" && !GroupId.safeParse(item.id).success) throw new RpcError("invalid", `not a group chat's id: ${item.id}`);
  }
  for (const item of items) {
    const k = itemKey(item);
    // put last again, so the ones moved now are the last to go past the cap
    l.items.delete(k);
    if (section !== null) l.items.set(k, { kind: item.kind, id: item.id, section, at: now });
  }
  if (l.items.size <= RAIL_ITEMS_MAX) return;
  const oldest = [...l.items].sort((a, b) => a[1].at - b[1].at).slice(0, l.items.size - RAIL_ITEMS_MAX);
  for (const [k] of oldest) l.items.delete(k);
}
