// The rail's sections on the host's line: what the view asks for as it connects (`section.list`),
// the notice it folds in (`section.state`), and what its controls ask of the node: New section in
// the ⋮ menu and in the rail's menu of a tab or a heading, Move to, Take out, Rename, Group by
// folder and Delete there (`section.create`, `section.place`, `section.update`,
// `section.remove`), and a tab or a section's heading dragged onto a section, a folder's heading
// or the list. The menu opens on a right-click, the keyboard's menu key, a long press on a
// touch screen, and ⋮ on a section's heading. Which sections are folded is this device's
// choice, kept in the host's prefs with the rest. A node or an app older than sections refuses
// `section.list` (`unsupported`): no section control shows then, and every tab is under its folder.

import type { RailFolder, RailItem, RailLayout, RailSection } from "@cophyla/protocol";
import type { Action, SessionGroup, ViewState } from "./model.ts";
import type { UiState } from "./render.ts";
import type { HostRpc } from "./rpc.ts";
import { ViewRpcError } from "./rpc.ts";
import { findGroup, folderItems, freshName, itemKey, parentOf, sectionFamily, sectionKey, sectionOfItem } from "./sectionmodel.ts";
import type { SectionTarget } from "./sectionmodel.ts";
import { sectionsWritable } from "./sectionview.ts";

/** What a dragged tab or section heading carries, for the view's own drops alone. */
const RAIL_TYPE = "application/x-cophyla-rail";
/** How long a finger rests on a tab or a heading before its menu opens. */
const LONG_PRESS_MS = 500;
/** How far it may wander meanwhile, in CSS pixels, before it is a scroll instead. */
const PRESS_SLOP = 10;

export interface SectionDeps {
  rpc: HostRpc;
  state: ViewState;
  ui: UiState;
  dispatch: (action: Action) => void;
  draw: () => void;
  /** The rail as last laid out: its tree of headings, and the group chats placed in it by key. */
  tree: () => { groups: SessionGroup[]; chats: Map<string, { id: string }[]> };
  /** Keeps one of this device's choices in the host's prefs. */
  savePrefs: (key: string, value: unknown) => void;
  fail: (what: string, e: unknown) => void;
}

/** Where a drag would land: the element marked, and what the drop does there. */
type Landing = { el: HTMLElement; section: string | null } | { el: HTMLElement; parent: string | null; folder: RailFolder | null };

export class SectionControl {
  private d: SectionDeps;
  /** `section.list` was refused as kept by the primary: asked again once the node may be it. */
  private refused = false;
  private drag?: { item?: RailItem; section?: string; el: HTMLElement };
  private marked?: HTMLElement;
  private press?: { timer: ReturnType<typeof setTimeout>; x: number; y: number; el: HTMLElement; id: number };
  /** Until when a click is the end of the long press that opened the menu, not a press of its own. */
  private swallowUntil = 0;

  constructor(deps: SectionDeps) {
    this.d = deps;
  }

  /** The folded sections this device kept, as the host gave them back at `host.ready`. */
  restore(folded: unknown): void {
    if (!Array.isArray(folded)) return;
    for (const k of folded) if (typeof k === "string" && k.startsWith("section:")) this.d.ui.folded.add(k);
  }

  /** A heading was folded or unfolded: a section's is kept for this device. */
  folded(key: string): void {
    if (!key.startsWith("section:")) return;
    this.d.savePrefs(
      "railFolded",
      [...this.d.ui.folded].filter((k) => k.startsWith("section:")),
    );
  }

  /** The line is up: the sections asked for afresh. */
  connected(): void {
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.d.state.scopes.includes("sessions:read")) return;
    try {
      const layout = await this.d.rpc.request<RailLayout>("section.list", {});
      this.refused = false;
      this.d.dispatch({ type: "sections", layout });
    } catch (e) {
      // Older than sections, or not this view's to see: no section shows, every tab under its
      // folder. Anything else leaves things as they were, and the next connect asks again.
      if (e instanceof ViewRpcError && (e.code === "unsupported" || e.code === "denied")) {
        this.d.ui.sectionMenu = undefined;
        this.d.ui.sectionRename = undefined;
        this.d.dispatch({ type: "sections" });
      }
      if (e instanceof ViewRpcError && e.code === "unavailable") this.refused = true;
    }
  }

  /** The node's own row changed (it took the primary role, say): a refused list is asked again. */
  again(): void {
    if (this.refused) void this.load();
  }

  notification(method: string, params: unknown): boolean {
    if (method !== "section.state") return false;
    this.d.dispatch({ type: "section.state", params: params as RailLayout });
    const { ui, state } = this.d;
    // a menu or a field of a section gone goes with it
    if (ui.sectionMenu?.target.kind === "section" && !state.sections.has(ui.sectionMenu.target.id)) ui.sectionMenu = undefined;
    if (ui.sectionRename && !state.sections.has(ui.sectionRename.id)) ui.sectionRename = undefined;
    return true;
  }

  // --- the menu ----------------------------------------------------------------------------------

  click(target: HTMLElement): boolean {
    const { ui } = this.d;
    const m = ui.sectionMenu;
    switch (target.dataset["action"]) {
      case "section-new":
        ui.railMenu = undefined;
        void this.create({});
        return true;
      case "section-menu": {
        const id = target.dataset["section"];
        if (!id) return true;
        if (m?.target.kind === "section" && m.target.id === id) this.close();
        else {
          const r = target.getBoundingClientRect();
          this.open({ kind: "section", id }, r.left, r.bottom + 2);
        }
        return true;
      }
      case "section-move-open":
        if (m) this.redraw({ ...m, moving: true, confirm: false, note: undefined }, ".section-place:not(:disabled)");
        return true;
      case "section-move-back":
        if (m) this.redraw({ ...m, moving: false, note: undefined }, ".section-menu-items .rail-menu-item:not([hidden]):not(:disabled)");
        return true;
      case "section-move-to":
        if (m && target.dataset["to"]) void this.moveTo(m.target, target.dataset["to"]);
        return true;
      case "section-new-with":
        if (m?.target.kind === "item") {
          const inside = sectionOfItem(this.d.state, m.target.item);
          const items = [m.target.item];
          this.close();
          void this.create({ items, ...(inside !== undefined ? { parent: inside } : {}) });
        }
        return true;
      case "section-unplace":
        if (m?.target.kind === "item") {
          const items = [m.target.item];
          this.close();
          void this.place(items, null);
        }
        return true;
      case "section-rename":
        if (m?.target.kind === "section") {
          const id = m.target.id;
          this.close();
          this.rename(id);
        }
        return true;
      case "section-new-inside":
        if (m?.target.kind === "section") {
          const parent = m.target.id;
          this.close();
          void this.create({ parent });
        }
        return true;
      case "section-byfolder":
        if (m?.target.kind === "section") {
          const s = this.d.state.sections.get(m.target.id);
          this.close();
          if (s) void this.update({ id: s.id, byFolder: s.byFolder !== true });
        }
        return true;
      case "section-delete":
        if (m) this.redraw({ ...m, confirm: true, moving: false }, ".section-confirm-no");
        return true;
      case "section-delete-no":
        if (m) this.redraw({ ...m, confirm: false }, ".section-menu-items .rail-menu-item:not([hidden]):not(:disabled)");
        return true;
      case "section-delete-yes":
        if (m?.target.kind === "section") void this.remove(m.target.id);
        return true;
      case "section-new-here":
        if (m?.target.kind === "folder") {
          const t = m.target;
          this.close();
          void this.create({ folder: t.folder, ...(t.within !== undefined ? { parent: t.within } : {}), unfold: t.key });
        }
        return true;
      default:
        return false;
    }
  }

  /** A click anywhere: the menu closes unless it was in it or on a ⋮ that opens one. */
  outside(target: Element | null): void {
    if (this.d.ui.sectionMenu && !this.d.ui.sectionMenu.busy && !target?.closest(".section-menu, .section-more")) this.close();
  }

  /** Escape: a field being named is left as it was; the menu steps back to its items, else goes. */
  escape(): boolean {
    const { ui } = this.d;
    if (ui.sectionRename) {
      this.cancelRename();
      return true;
    }
    const m = ui.sectionMenu;
    if (!m) return false;
    if (m.moving || m.confirm) this.redraw({ ...m, moving: false, confirm: false }, ".section-menu-items .rail-menu-item:not([hidden]):not(:disabled)");
    else this.close(true);
    return true;
  }

  private open(target: SectionTarget, x: number, y: number): void {
    const { ui } = this.d;
    ui.railMenu = undefined;
    ui.fileMenu = undefined;
    ui.sectionMenu = { target, x, y };
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.d.draw();
    document.querySelector<HTMLButtonElement>(".section-menu .section-menu-items .rail-menu-item:not([hidden]):not(:disabled)")?.focus({ preventScroll: true });
  }

  /** What had the focus as the menu opened, which has it back once the menu goes by the keyboard. */
  private opener?: HTMLElement;

  private close(refocus = false): void {
    if (!this.d.ui.sectionMenu) return;
    const inside = document.querySelector(".section-menu")?.contains(document.activeElement) ?? false;
    this.d.ui.sectionMenu = undefined;
    this.d.draw();
    if ((refocus || inside) && this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = undefined;
  }

  private redraw(next: NonNullable<UiState["sectionMenu"]>, focus: string): void {
    this.d.ui.sectionMenu = next;
    this.d.draw();
    document.querySelector<HTMLElement>(`.section-menu ${focus}`)?.focus({ preventScroll: true });
  }

  private async moveTo(t: SectionTarget, to: string): Promise<void> {
    this.close();
    if (t.kind === "section") {
      await this.update({ id: t.id, parent: to === "top" ? null : to, folder: null });
      return;
    }
    const items = t.kind === "item" ? [t.item] : t.items;
    if (to === "new") await this.create({ items });
    else await this.place(items, to === "none" ? null : to);
  }

  // --- the requests ------------------------------------------------------------------------------

  /** Makes a section, shows it (its outer headings unfolded), and opens its name to be typed. */
  async create(p: { parent?: string; folder?: RailFolder; items?: RailItem[]; unfold?: string }): Promise<void> {
    const { state, ui } = this.d;
    const { unfold, ...params } = p;
    try {
      const { section } = await this.d.rpc.request<{ section: RailSection }>("section.create", { name: freshName(state), ...params });
      this.d.dispatch({ type: "section.made", section });
      if (p.items && p.items.length > 0) this.d.dispatch({ type: "section.placed", items: p.items, section: section.id });
      if (unfold !== undefined) ui.folded.delete(unfold);
      const seen = new Set<string>();
      for (let s = parentOf(state, section); s !== undefined && !seen.has(s); s = parentOf(state, state.sections.get(s)!)) {
        seen.add(s);
        ui.folded.delete(sectionKey(s));
      }
      this.rename(section.id);
    } catch (e) {
      this.d.fail("section", e);
    }
  }

  async place(items: RailItem[], section: string | null): Promise<void> {
    if (items.length === 0) return;
    this.d.dispatch({ type: "section.placed", items, section });
    try {
      await this.d.rpc.request("section.place", { items, section });
    } catch (e) {
      this.d.fail("move", e);
      void this.load();
    }
  }

  async update(p: { id: string; name?: string; parent?: string | null; folder?: RailFolder | null; byFolder?: boolean }): Promise<void> {
    try {
      const { section } = await this.d.rpc.request<{ section: RailSection }>("section.update", p);
      this.d.dispatch({ type: "section.made", section });
    } catch (e) {
      this.d.fail("section", e);
      void this.load();
    }
  }

  private async remove(id: string): Promise<void> {
    const m = this.d.ui.sectionMenu;
    if (m) this.d.ui.sectionMenu = { ...m, busy: true };
    this.d.draw();
    try {
      await this.d.rpc.request("section.remove", { id });
      this.d.ui.folded.delete(sectionKey(id));
      this.folded(sectionKey(id));
      this.close();
    } catch (e) {
      const now = this.d.ui.sectionMenu;
      if (now) this.d.ui.sectionMenu = { ...now, busy: false, note: e instanceof Error ? e.message : String(e) };
      this.d.draw();
    }
  }

  // --- naming ------------------------------------------------------------------------------------

  /** Opens a section's name to be typed, in its heading's place, its text picked. */
  rename(id: string): void {
    const s = this.d.state.sections.get(id);
    if (!s) return;
    this.d.ui.sectionRename = { id, draft: s.name };
    this.d.draw();
    const field = document.querySelector<HTMLInputElement>(`.section-group[data-section="${id}"] > .section-head > .section-rename`);
    if (field) {
      field.focus({ preventScroll: true });
      field.select();
      field.scrollIntoView({ block: "nearest" });
    }
  }

  private async commitRename(): Promise<void> {
    const { ui, state } = this.d;
    const r = ui.sectionRename;
    if (!r || r.busy) return;
    ui.sectionRename = undefined;
    const s = state.sections.get(r.id);
    const name = r.draft.replace(/\s+/g, " ").trim();
    if (!s || name === "" || name === s.name) {
      this.d.draw();
      return;
    }
    // shown at once, as the node will have it
    this.d.dispatch({ type: "section.made", section: { ...s, name } });
    await this.update({ id: s.id, name });
  }

  private cancelRename(): void {
    const r = this.d.ui.sectionRename;
    this.d.ui.sectionRename = undefined;
    this.d.draw();
    if (r) document.querySelector<HTMLElement>(`.section-group[data-section="${r.id}"] > .section-head > .section-name`)?.focus({ preventScroll: true });
  }

  // --- what a press, a key or a drag in the rail is about ----------------------------------------

  /** The tab or heading of the rail's list an element is in, as the menu takes it; none for any other. */
  private targetAt(node: Element | null): SectionTarget | undefined {
    if (!node?.closest(".tab-sessions")) return undefined;
    const tab = node.closest<HTMLElement>(".tab");
    if (tab) {
      const name = tab.querySelector(".tab-title")?.textContent ?? "";
      if (tab.dataset["chat"]) return { kind: "item", item: { kind: "group", id: tab.dataset["chat"] }, name };
      if (tab.dataset["session"]) return { kind: "item", item: { kind: "session", id: tab.dataset["session"] }, name };
      if (tab.dataset["terminal"]) return { kind: "item", item: { kind: "terminal", id: tab.dataset["terminal"] }, name };
      return undefined;
    }
    const head = node.closest<HTMLElement>(".section-head");
    if (head) {
      const id = head.closest<HTMLElement>(".section-group")?.dataset["section"];
      return id !== undefined && this.d.state.sections.has(id) ? { kind: "section", id } : undefined;
    }
    const name = node.closest<HTMLElement>(".tab-group-name");
    const group = name?.parentElement;
    const key = name?.dataset["group"];
    const folderNode = group?.dataset["node"];
    const path = group?.dataset["path"];
    if (!group || key === undefined || !folderNode || !path) return undefined;
    const tree = this.d.tree();
    const g = findGroup(tree.groups, key);
    if (!g) return undefined;
    const within = group.parentElement?.closest<HTMLElement>(".section-group")?.dataset["section"];
    return { kind: "folder", key, folder: { node: folderNode, path }, ...(within !== undefined ? { within } : {}), name: g.name, items: folderItems(g, tree.chats) };
  }

  /** A right-click, or the keyboard's menu key, on a tab or a heading of the list. */
  contextmenu(ev: MouseEvent): boolean {
    if (!sectionsWritable(this.d.state)) return false;
    const target = this.targetAt(ev.target as Element | null);
    if (!target) return false;
    ev.preventDefault();
    // the keyboard's menu key: at the element, not where the pointer happens to be
    let { clientX: x, clientY: y } = ev;
    if (x === 0 && y === 0 && ev.target instanceof HTMLElement) {
      const r = ev.target.getBoundingClientRect();
      x = r.left + 12;
      y = r.bottom;
    }
    if (this.swallowUntil > Date.now() && this.d.ui.sectionMenu) return true;
    this.open(target, x, y);
    return true;
  }

  private pointerdown(ev: PointerEvent): void {
    if (ev.pointerType === "mouse" || !sectionsWritable(this.d.state)) return;
    const node = ev.target as Element | null;
    const el = node?.closest<HTMLElement>(".tab-sessions .tab, .tab-sessions .section-head, .tab-sessions .tab-group-name");
    if (!el || !this.targetAt(node)) return;
    this.cancelPress();
    const at = { x: ev.clientX, y: ev.clientY };
    this.press = {
      timer: setTimeout(() => {
        const p = this.press;
        this.press = undefined;
        if (!p) return;
        const target = this.targetAt(p.el);
        if (!target) return;
        this.swallowUntil = Date.now() + 1000;
        navigator.vibrate?.(10);
        this.open(target, at.x, at.y);
      }, LONG_PRESS_MS),
      x: ev.clientX,
      y: ev.clientY,
      el,
      id: ev.pointerId,
    };
  }

  private cancelPress(): void {
    if (this.press) clearTimeout(this.press.timer);
    this.press = undefined;
  }

  /** Registers the view's own listeners for the list: presses, drags and the name being typed. */
  listen(): void {
    document.addEventListener("contextmenu", (ev) => void this.contextmenu(ev));
    document.addEventListener("pointerdown", (ev) => this.pointerdown(ev), { passive: true });
    document.addEventListener(
      "pointermove",
      (ev) => {
        const p = this.press;
        if (p && ev.pointerId === p.id && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > PRESS_SLOP) this.cancelPress();
      },
      { passive: true },
    );
    for (const type of ["pointerup", "pointercancel", "scroll"] as const) document.addEventListener(type, () => this.cancelPress(), { passive: true, capture: true });
    // the press that opened the menu is not a click on the tab under it
    document.addEventListener(
      "click",
      (ev) => {
        if (this.swallowUntil <= Date.now()) return;
        if ((ev.target as Element | null)?.closest(".section-menu")) return;
        this.swallowUntil = 0;
        ev.preventDefault();
        ev.stopPropagation();
      },
      true,
    );
    document.addEventListener("dragstart", (ev) => this.dragstart(ev));
    document.addEventListener("dragend", () => this.endDrag());
    document.addEventListener("input", (ev) => {
      const field = ev.target as HTMLInputElement | null;
      if (field?.classList?.contains("section-rename") && this.d.ui.sectionRename) this.d.ui.sectionRename.draft = field.value;
    });
    document.addEventListener(
      "keydown",
      (ev) => {
        const field = ev.target as HTMLElement | null;
        if (!field?.classList?.contains("section-rename") || !this.d.ui.sectionRename) return;
        if (ev.key === "Enter") {
          ev.preventDefault();
          ev.stopPropagation();
          const id = this.d.ui.sectionRename.id;
          void this.commitRename().then(() => document.querySelector<HTMLElement>(`.section-group[data-section="${id}"] > .section-head > .section-name`)?.focus({ preventScroll: true }));
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          this.cancelRename();
        }
      },
      true,
    );
    document.addEventListener("focusout", (ev) => {
      const field = ev.target as HTMLElement | null;
      if (field?.classList?.contains("section-rename") && this.d.ui.sectionRename) void this.commitRename();
    });
  }

  // --- dragging ----------------------------------------------------------------------------------

  private dragstart(ev: DragEvent): void {
    const node = ev.target as Element | null;
    const el = node?.closest?.<HTMLElement>(".tab-sessions .tab[draggable=true], .tab-sessions .section-name[draggable=true]");
    if (!el || !ev.dataTransfer || !sectionsWritable(this.d.state)) return;
    const target = this.targetAt(el);
    if (!target || target.kind === "folder") return;
    this.cancelPress();
    this.drag = target.kind === "item" ? { item: target.item, el } : { section: target.id, el };
    ev.dataTransfer.setData(RAIL_TYPE, target.kind === "item" ? itemKey(target.item) : sectionKey(target.id));
    ev.dataTransfer.effectAllowed = "move";
    el.dataset["dragging"] = "1";
  }

  /** Where a drag over `node` would land, or nowhere. */
  private landing(node: Element | null): Landing | undefined {
    const drag = this.drag;
    if (!drag || !node?.closest(".tab-sessions")) return undefined;
    const { state } = this.d;
    const list = document.querySelector<HTMLElement>(".tab-sessions .tab-groups");
    const group = node.closest<HTMLElement>(".tab-group");
    const section = group?.closest<HTMLElement>(".section-group");
    const sectionId = section?.dataset["section"];
    if (drag.item) {
      const now = sectionOfItem(state, drag.item);
      if (sectionId !== undefined) return sectionId === now ? undefined : { el: section!, section: sectionId };
      // anywhere outside the sections: back under its folder, when it is in one
      return now !== undefined && list ? { el: list, section: null } : undefined;
    }
    const id = drag.section!;
    const s = state.sections.get(id);
    if (!s) return undefined;
    const family = sectionFamily(state, id);
    const folderNode = group?.dataset["node"];
    const path = group?.dataset["path"];
    if (group && !group.classList.contains("section-group") && folderNode && path) {
      // a folder's group: under its heading, in the section around it if any
      const within = sectionId ?? null;
      if (within !== null && family.has(within)) return undefined;
      return { el: group, parent: within, folder: { node: folderNode, path } };
    }
    if (sectionId !== undefined) return family.has(sectionId) || (parentOf(state, s) === sectionId && s.folder === undefined) ? undefined : { el: section!, parent: sectionId, folder: null };
    if (parentOf(state, s) === undefined && s.folder === undefined) return undefined;
    return list ? { el: list, parent: null, folder: null } : undefined;
  }

  private mark(el: HTMLElement | undefined): void {
    if (this.marked === el) return;
    if (this.marked) delete this.marked.dataset["dropTarget"];
    this.marked = el;
    if (el) el.dataset["dropTarget"] = "1";
  }

  /** A drag over the view: one of the list's own is this control's, landing or not; any other is the view's. */
  dragover(ev: DragEvent): boolean {
    if (!this.drag) return false;
    const at = this.landing(ev.target as Element | null);
    this.mark(at?.el);
    if (at) {
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
    }
    return true;
  }

  drop(ev: DragEvent): boolean {
    if (!this.drag) return false;
    ev.preventDefault();
    const at = this.landing(ev.target as Element | null);
    const drag = this.drag;
    this.endDrag();
    if (!at) return true;
    if ("section" in at && drag.item) void this.place([drag.item], at.section);
    else if ("parent" in at && drag.section) {
      const folder = at.folder;
      if (folder && at.parent !== null) this.d.ui.folded.delete(sectionKey(at.parent));
      void this.update({ id: drag.section, parent: at.parent, folder });
    }
    return true;
  }

  private endDrag(): void {
    if (this.drag) delete this.drag.el.dataset["dragging"];
    this.drag = undefined;
    this.mark(undefined);
  }
}
