// The rail's sections the primary keeps: its own namespace (replicated to the backups, never the
// brain's, never in the cloud backup), changed by clients alone and told on every change; made,
// named, nested and moved, never inside themselves nor past the depth; a tab in one section at
// most, moved back under its folder; a deleted section's tabs and sections going where it stood;
// the cap on the tabs kept; a row this version cannot read left alone until one is changed.

import { describe, expect, test } from "bun:test";
import { AGENT_TOOLS, capabilityRequests, clientRequests, clientNotifications, RAIL_ITEMS_MAX, RAIL_SECTION_DEPTH_MAX, RAIL_SECTIONS_MAX } from "@cophyla/protocol";
import type { AuditEntry, RailLayout, RailSection } from "@cophyla/protocol";
import { Bus } from "../src/bus.ts";
import { toldToClients } from "../src/gate/audit.ts";
import { BACKUP_EXCLUDED_KV_NS } from "../src/cloud/backup.ts";
import { RESERVED_KV_NS, SECTIONS_KV_NS } from "../src/grants/namespaces.ts";
import { EXCLUDED_KV_NS } from "../src/nodes/replication.ts";
import { Sections } from "../src/sections/index.ts";
import { sectionMethods } from "../src/sections/methods.ts";
import { Store } from "../src/store/index.ts";

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const S1 = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB1";
const S2 = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB2";
const G1 = "grp_01ARZ3NDEKTSV4RRFFQ69G5GR1";

function rig() {
  const store = new Store(":memory:");
  store.migrate();
  const bus = new Bus();
  const told: RailLayout[] = [];
  bus.on("section.state", (l) => told.push(l));
  let now = 1_000_000;
  const sections = new Sections({ store, bus, now: () => (now += 1) });
  return { store, bus, sections, told };
}

const failure = (f: () => unknown) => {
  try {
    f();
    return undefined;
  } catch (e) {
    return e;
  }
};

const places = (l: RailLayout) => Object.fromEntries(l.items.map((i) => [`${i.kind}:${i.id}`, i.section]));

describe("the rail's sections the primary keeps", () => {
  test("are the daemon's own: never the brain's to read or write, replicated to the backups, never in the cloud backup", () => {
    expect(RESERVED_KV_NS).toContain(SECTIONS_KV_NS);
    expect(EXCLUDED_KV_NS).not.toContain(SECTIONS_KV_NS);
    expect(BACKUP_EXCLUDED_KV_NS).toContain(SECTIONS_KV_NS);
  });

  test("only a client changes them, and no agent tool reaches them", () => {
    for (const name of ["section.list", "section.create", "section.update", "section.remove", "section.place"]) {
      expect(Object.keys(clientRequests)).toContain(name);
      expect(Object.keys(capabilityRequests)).not.toContain(name);
    }
    expect(Object.keys(clientNotifications)).toContain("section.state");
    expect(AGENT_TOOLS.map((t) => t.name).filter((n) => n.includes("section"))).toEqual([]);
  });

  test("a change is kept in the audit but not told in the chat, unless it failed: every app redraws from section.state", () => {
    const entry = (action: string, outcome?: "ok" | "error") => ({ id: "aud_1", node: DESK, at: 1, principal: { kind: "client", id: "cli_1" }, action, target: "", args: {}, decision: "allow", ...(outcome ? { outcome } : {}) }) as unknown as AuditEntry;
    for (const action of ["section.create", "section.update", "section.remove", "section.place"]) {
      expect(toldToClients(entry(action))).toBe(false);
      expect(toldToClients(entry(action, "ok"))).toBe(false);
      expect(toldToClients(entry(action, "error"))).toBe(true);
    }
    expect(toldToClients(entry("pin.set", "ok"))).toBe(true);
  });

  test("are refused, not empty, on a node that is not the primary", () => {
    const off = sectionMethods({ sections: () => undefined }) as Record<string, { handler: (p: unknown) => unknown }>;
    expect(failure(() => off["section.list"]!.handler({}))).toMatchObject({ code: "unavailable" });
    expect(failure(() => off["section.create"]!.handler({ name: "x" }))).toMatchObject({ code: "unavailable" });
  });

  test("made, with the tabs named moved in, kept in the row and told", () => {
    const r = rig();
    expect(r.sections.layout()).toEqual({ sections: [], items: [] });
    const methods = sectionMethods({ sections: () => r.sections }) as Record<string, { handler: (p: unknown) => unknown }>;
    const { section } = methods["section.create"]!.handler({ name: "  Release\n 1.0 ", items: [{ kind: "session", id: S1 }, { kind: "group", id: G1 }] }) as { section: RailSection };
    expect(section).toMatchObject({ id: expect.stringMatching(/^sec_/), name: "Release 1.0" });
    expect(section.parent).toBeUndefined();
    expect(section.byFolder).toBeUndefined();
    const layout = methods["section.list"]!.handler({}) as RailLayout;
    expect(layout.sections).toEqual([section]);
    expect(places(layout)).toEqual({ [`session:${S1}`]: section.id, [`group:${G1}`]: section.id });
    expect(r.told.at(-1)).toEqual(layout);
    // the row is what a backup is sent, and what a new Sections over the same store reads
    expect(r.store.kv.get(SECTIONS_KV_NS, "layout")).toEqual(layout);
    expect(new Sections({ store: r.store, bus: new Bus() }).layout()).toEqual(layout);
  });

  test("a name of nothing but spaces is refused", () => {
    const r = rig();
    expect(failure(() => r.sections.create({ name: " \t " }))).toMatchObject({ code: "invalid" });
    expect(r.told).toEqual([]);
  });

  test("nested, under a folder's heading, grouped by folder, renamed and moved back to the top", () => {
    const r = rig();
    const outer = r.sections.create({ name: "Client work" });
    const inner = r.sections.create({ name: "Docs", parent: outer.id, folder: { node: DESK, path: "C:\\D\\api" }, byFolder: true });
    expect(inner).toMatchObject({ parent: outer.id, folder: { node: DESK, path: "C:\\D\\api" }, byFolder: true });
    expect(r.sections.update({ id: inner.id, name: "API docs", byFolder: false })).toMatchObject({ name: "API docs", parent: outer.id });
    expect(r.sections.update({ id: inner.id }).byFolder).toBeUndefined();
    const top = r.sections.update({ id: inner.id, parent: null, folder: null });
    expect(top.parent).toBeUndefined();
    expect(top.folder).toBeUndefined();
    expect(r.sections.layout().sections.map((s) => s.name)).toEqual(["Client work", "API docs"]);
  });

  test("never inside itself or one of its own, nor into a section that is gone", () => {
    const r = rig();
    const a = r.sections.create({ name: "a" });
    const b = r.sections.create({ name: "b", parent: a.id });
    const c = r.sections.create({ name: "c", parent: b.id });
    expect(failure(() => r.sections.update({ id: a.id, parent: a.id }))).toMatchObject({ code: "invalid" });
    expect(failure(() => r.sections.update({ id: a.id, parent: c.id }))).toMatchObject({ code: "invalid" });
    expect(failure(() => r.sections.update({ id: b.id, parent: "sec_01ARZ3NDEKTSV4RRFFQ69G5SE9" }))).toMatchObject({ code: "not_found" });
    expect(failure(() => r.sections.create({ name: "x", parent: "sec_01ARZ3NDEKTSV4RRFFQ69G5SE9" }))).toMatchObject({ code: "not_found" });
    // a section moved elsewhere takes the ones inside it along
    const d = r.sections.create({ name: "d" });
    r.sections.update({ id: b.id, parent: d.id });
    expect(r.sections.layout().sections.map((s) => [s.name, s.parent])).toEqual([
      ["a", undefined],
      ["b", d.id],
      ["c", b.id],
      ["d", undefined],
    ]);
  });

  test(`at most ${RAIL_SECTION_DEPTH_MAX} deep, counting the ones inside a section moved`, () => {
    const r = rig();
    let parent: string | undefined;
    const chain: RailSection[] = [];
    for (let i = 0; i < RAIL_SECTION_DEPTH_MAX; i++) {
      const s = r.sections.create({ name: `level ${i + 1}`, ...(parent ? { parent } : {}) });
      chain.push(s);
      parent = s.id;
    }
    expect(failure(() => r.sections.create({ name: "too deep", parent: chain.at(-1)!.id }))).toMatchObject({ code: "invalid" });
    // two deep, moved under the second: 2 + 2 levels stand fine; under the seventh it would be 7 + 2
    const loose = r.sections.create({ name: "loose" });
    r.sections.create({ name: "loose inner", parent: loose.id });
    expect(r.sections.update({ id: loose.id, parent: chain[1]!.id }).parent).toBe(chain[1]!.id);
    expect(failure(() => r.sections.update({ id: loose.id, parent: chain[6]!.id }))).toMatchObject({ code: "invalid" });
  });

  test(`at most ${RAIL_SECTIONS_MAX} sections`, () => {
    const r = rig();
    for (let i = 0; i < RAIL_SECTIONS_MAX; i++) r.sections.create({ name: `s${i}` });
    expect(failure(() => r.sections.create({ name: "one more" }))).toMatchObject({ code: "conflict" });
  });

  test("a tab is in one section at most: moved from one to another, and back under its folder", () => {
    const r = rig();
    const a = r.sections.create({ name: "a" });
    const b = r.sections.create({ name: "b" });
    r.sections.place([{ kind: "session", id: S1 }, { kind: "terminal", id: "t-1" }], a.id);
    r.sections.place([{ kind: "session", id: S1 }], b.id);
    expect(places(r.sections.layout())).toEqual({ [`session:${S1}`]: b.id, "terminal:t-1": a.id });
    r.sections.place([{ kind: "session", id: S1 }, { kind: "session", id: S2 }], null);
    expect(places(r.sections.layout())).toEqual({ "terminal:t-1": a.id });
    expect(failure(() => r.sections.place([{ kind: "session", id: S2 }], "sec_01ARZ3NDEKTSV4RRFFQ69G5SE9"))).toMatchObject({ code: "not_found" });
    // a session's or a group's id that is none is refused, and nothing of the request is moved
    expect(failure(() => r.sections.place([{ kind: "session", id: S2 }, { kind: "session", id: "grp_x" }], a.id))).toMatchObject({ code: "invalid" });
    expect(failure(() => r.sections.place([{ kind: "group", id: S1 }], a.id))).toMatchObject({ code: "invalid" });
    expect(places(r.sections.layout())).toEqual({ "terminal:t-1": a.id });
  });

  test("deleted, nothing in it goes: its tabs and sections go where it stood", () => {
    const r = rig();
    const top = r.sections.create({ name: "top", folder: { node: DESK, path: "C:/code" } });
    const mid = r.sections.create({ name: "mid", parent: top.id });
    const low = r.sections.create({ name: "low", parent: mid.id });
    const own = r.sections.create({ name: "own folder", parent: mid.id, folder: { node: DESK, path: "C:/code/web" } });
    r.sections.place([{ kind: "session", id: S1 }], mid.id);
    r.sections.place([{ kind: "session", id: S2 }], low.id);
    r.sections.place([{ kind: "group", id: G1 }], top.id);
    // the middle one: into the section around it
    r.sections.remove(mid.id);
    let l = r.sections.layout();
    expect(l.sections.find((s) => s.id === low.id)).toMatchObject({ parent: top.id });
    expect(l.sections.find((s) => s.id === own.id)).toMatchObject({ parent: top.id, folder: { path: "C:/code/web" } });
    expect(places(l)).toEqual({ [`session:${S1}`]: top.id, [`session:${S2}`]: low.id, [`group:${G1}`]: top.id });
    // the top one: its sections to the top, under its folder's heading where they had none; its tabs back to their folders
    r.sections.remove(top.id);
    l = r.sections.layout();
    expect(l.sections.find((s) => s.id === low.id)).toEqual({ id: low.id, name: "low", folder: { node: DESK, path: "C:/code" }, createdAt: low.createdAt });
    expect(l.sections.find((s) => s.id === own.id)?.folder).toEqual({ node: DESK, path: "C:/code/web" });
    expect(places(l)).toEqual({ [`session:${S2}`]: low.id });
    expect(failure(() => r.sections.remove(top.id))).toMatchObject({ code: "not_found" });
  });

  test(`past ${RAIL_ITEMS_MAX} tabs, the ones put in longest ago go back to their folders`, () => {
    const r = rig();
    const a = r.sections.create({ name: "a" });
    const ids = Array.from({ length: RAIL_ITEMS_MAX }, (_, i) => `t-${i}`);
    for (let i = 0; i < ids.length; i += 500) r.sections.place(ids.slice(i, i + 500).map((id) => ({ kind: "terminal" as const, id })), a.id);
    // the first one moved again is the newest now: the second goes
    r.sections.place([{ kind: "terminal", id: "t-0" }], a.id);
    r.sections.place([{ kind: "session", id: S1 }], a.id);
    const kept = places(r.sections.layout());
    expect(Object.keys(kept).length).toBe(RAIL_ITEMS_MAX);
    expect(kept["terminal:t-0"]).toBe(a.id);
    expect(kept["terminal:t-1"]).toBeUndefined();
    expect(kept[`session:${S1}`]).toBe(a.id);
  });

  test("a row this version cannot read reads as none, and is written over only by a change", () => {
    const r = rig();
    r.store.kv.put(SECTIONS_KV_NS, "layout", { sections: [{ id: "sec_bad" }], items: [], later: true });
    const s = new Sections({ store: r.store, bus: r.bus });
    expect(s.layout()).toEqual({ sections: [], items: [] });
    expect(r.store.kv.get(SECTIONS_KV_NS, "layout")).toMatchObject({ later: true });
    s.create({ name: "fresh" });
    expect((r.store.kv.get(SECTIONS_KV_NS, "layout") as RailLayout).sections.map((x) => x.name)).toEqual(["fresh"]);
  });
});
