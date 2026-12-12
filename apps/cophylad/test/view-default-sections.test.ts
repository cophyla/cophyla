// The default view's sections, pure: the sections and the tabs in them as the node says them,
// refused by an older node or app; where a tab stands (a section among the folders by name, its
// tabs taken from under their folders, a folder left empty gone, a section kept while empty; a
// section under a folder's heading, inside another, grouped by folder; a session in a terminal a
// section holds; a bare terminal out of Terminals); a group chat in a section; the menus' list of
// places and what Delete says; the tabs Move its tabs moves; a new section's name.

import { describe, expect, test } from "bun:test";
import { ACCESS_PRESETS } from "@cophyla/protocol";
import type { Client, Group, Node, RailLayout, RailSection, ClientSession as Session, Terminal, ClientWorkspace as Workspace } from "@cophyla/protocol";
import { apply, initialState, leadTargets, placeGroupChats, selectGroups } from "../views/default/model.ts";
import type { HostReady, SessionGroup, ViewState } from "../views/default/model.ts";
import { folderItems, freshName, heldWords, removeWords, sectionFamily, sectionOfItem, sectionRows } from "../views/default/sectionmodel.ts";

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const LAPTOP = "node_01ARZ3NDEKTSV4RRFFQ69G5FAW";
const A = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB1";
const B = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB2";
const C = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB3";
const D = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB4";
const G1 = "grp_01ARZ3NDEKTSV4RRFFQ69G5FC1";
const REL = "sec_01ARZ3NDEKTSV4RRFFQ69G5SE1";
const DOCS = "sec_01ARZ3NDEKTSV4RRFFQ69G5SE2";
const IDEAS = "sec_01ARZ3NDEKTSV4RRFFQ69G5SE3";

function node(id: string, name: string, over: Partial<Node> = {}): Node {
  return { id, name, role: "secondary", status: "online", via: "direct", platform: "windows", scope: { kind: "machine" }, capabilities: { brain: false, harnesses: ["claude"], voice: { wake: false, stt: false, tts: false }, remote: false }, versions: { platform: "0.17.0", protocol: 1 }, lastSeen: 0, ...over } as Node;
}

function connected(): ViewState {
  const scopes = [...ACCESS_PRESETS.full.scopes];
  const client: Client = { id: "cli_01ARZ3NDEKTSV4RRFFQ69G5FB7", kind: "ui", node: DESK, scopes, via: "direct", audio: { in: false, out: false }, connectedAt: 1 } as Client;
  const ready: HostReady = { client, node: DESK, protocolVersion: 1, platformVersion: "0.17.0", view: { id: "default", name: "Chat", entry: "index.html", default: true, source: "builtin" }, scopes };
  const state = initialState();
  apply(state, { type: "host.ready", params: ready });
  apply(state, { type: "host.state", params: { connected: true } });
  apply(state, { type: "nodes", nodes: [node(DESK, "Desk", { role: "primary" }), node(LAPTOP, "Laptop")] });
  return state;
}

const session = (id: string, startedAt: number, over: Partial<Session> = {}): Session =>
  ({ id, node: DESK, harness: "claude", profile: "prof_01ARZ3NDEKTSV4RRFFQ69G5FB8", native: { id: id + "-n", transport: "pipe" }, origin: "user", cwd: "C:\\work\\web", status: "idle", startedAt, lastActivity: 1, ...over }) as Session;
const workspace = (id: string, path: string, name: string): Workspace => ({ id, node: DESK, path, name, origin: "user", lastActivity: 1 }) as Workspace;
const term = (id: string, startedAt: number, extra: Partial<Terminal> = {}): Terminal => ({ id, node: DESK, host: "h1", argv0: "pwsh.exe", cwd: "C:\\work\\web", cols: 120, rows: 32, status: "running", windows: 0, startedAt, ...extra });
const section = (id: string, name: string, over: Partial<RailSection> = {}): RailSection => ({ id, name, createdAt: 1, ...over });
const group = (over: Partial<Group> = {}): Group => ({ id: G1, name: "release", by: "alice", members: [], createdAt: 10, updatedAt: 10, unread: 0, tagged: 0, ...over }) as Group;

/** The rail with its sections: work (C:\work) holding web, and the sessions A in web, B in work, C in api, D on the laptop. */
function rail(layout: RailLayout): ViewState {
  const s = connected();
  apply(s, { type: "workspace.state", params: workspace("ws_01ARZ3NDEKTSV4RRFFQ69G5FD1", "C:\\work", "work") });
  apply(s, { type: "workspace.state", params: workspace("ws_01ARZ3NDEKTSV4RRFFQ69G5FD2", "C:\\work\\web", "web") });
  apply(s, { type: "session.state", params: session(A, 1, { workspace: "ws_01ARZ3NDEKTSV4RRFFQ69G5FD2" }) });
  apply(s, { type: "session.state", params: session(B, 2, { workspace: "ws_01ARZ3NDEKTSV4RRFFQ69G5FD1", cwd: "C:\\work" }) });
  apply(s, { type: "session.state", params: session(C, 3, { cwd: "C:\\api" }) });
  apply(s, { type: "session.state", params: session(D, 4, { node: LAPTOP, cwd: "/home/me/notes" }) });
  apply(s, { type: "sections", layout });
  return s;
}

type Shape = [name: string, tabs: string[], inner?: Shape[]];
function shape(groups: SessionGroup[]): Shape[] {
  return groups.map((g) => {
    const tabs = [...g.sessions.map((c) => c.session.id.slice(-3)), ...g.terminals.map((t) => t.id)];
    const prefix = g.section !== undefined ? "§ " : "";
    return g.groups.length > 0 ? [`${prefix}${g.name}`, tabs, shape(g.groups)] : [`${prefix}${g.name}`, tabs];
  });
}

const at = (item: { kind: "session" | "group" | "terminal"; id: string }, s: string) => ({ ...item, section: s, at: 1 });

describe("the rail's sections", () => {
  test("as the node lists them, or none where it refused: every tab under its folder", () => {
    const s = rail({ sections: [section(REL, "Release")], items: [at({ kind: "session", id: A }, REL)] });
    expect(s.sectionsOn).toBe(true);
    expect(sectionOfItem(s, { kind: "session", id: A })).toBe(REL);
    apply(s, { type: "sections" });
    expect(s.sectionsOn).toBe(false);
    expect(s.sections.size).toBe(0);
    expect(shape(selectGroups(s))).toEqual([
      ["api", ["FB3"]],
      ["notes · Laptop", ["FB4"]],
      ["work", ["FB2"], [["web", ["FB1"]]]],
    ]);
    // a place in a section the list does not have is none
    apply(s, { type: "section.state", params: { sections: [], items: [at({ kind: "session", id: A }, REL)] } });
    expect(s.sectionOf.size).toBe(0);
  });

  test("a section stands among the folders by name, its tabs taken from under theirs: a folder left empty goes, an empty section stays", () => {
    const s = rail({
      sections: [section(REL, "Release"), section(IDEAS, "Ideas")],
      items: [at({ kind: "session", id: A }, REL), at({ kind: "session", id: C }, REL)],
    });
    const groups = selectGroups(s);
    expect(shape(groups)).toEqual([
      ["§ Ideas", []],
      ["notes · Laptop", ["FB4"]],
      ["§ Release", ["FB1", "FB3"]],
      ["work", ["FB2"]],
    ]);
    const rel = groups.find((g) => g.section === REL)!;
    expect(rel.key).toBe(`section:${REL}`);
    expect(rel.count).toBe(2);
    expect(groups.find((g) => g.section === IDEAS)!.count).toBe(0);
    // moved back, it stands under its folder again
    apply(s, { type: "section.placed", items: [{ kind: "session", id: A }], section: null });
    expect(shape(selectGroups(s)).find(([n]) => n === "work")).toEqual(["work", ["FB2"], [["web", ["FB1"]]]]);
  });

  test("grouped by folder, its tabs stand under their folders inside it, keyed apart from the same folders outside", () => {
    const s = rail({
      sections: [section(REL, "Release", { byFolder: true })],
      items: [at({ kind: "session", id: A }, REL), at({ kind: "session", id: C }, REL), at({ kind: "session", id: D }, REL)],
    });
    const groups = selectGroups(s);
    expect(shape(groups)).toEqual([
      ["§ Release", [], [["api", ["FB3"]], ["notes · Laptop", ["FB4"]], ["web", ["FB1"]]]],
      ["work", ["FB2"]],
    ]);
    const rel = groups.find((g) => g.section === REL)!;
    expect(rel.count).toBe(3);
    const web = rel.groups.find((g) => g.name === "web")!;
    expect(web.key).toBe(`section:${REL}\n${DESK}\nc:/work/web`);
    expect(web).toMatchObject({ node: DESK, place: "c:/work/web", path: "C:\\work\\web" });
    expect(groups.find((g) => g.name === "work")!.key).toBe(`${DESK}\nc:/work`);
  });

  test("a section inside another, and one under a folder's heading, kept there with no tab of the folder's own", () => {
    const s = rail({
      sections: [section(REL, "Release"), section(DOCS, "Docs", { parent: REL }), section(IDEAS, "Ideas", { folder: { node: DESK, path: "C:\\work\\web" } })],
      items: [at({ kind: "session", id: A }, DOCS), at({ kind: "session", id: B }, REL)],
    });
    expect(shape(selectGroups(s))).toEqual([
      ["api", ["FB3"]],
      ["notes · Laptop", ["FB4"]],
      ["§ Release", ["FB2"], [["§ Docs", ["FB1"]]]],
      // web's own session moved into Docs and work's into Release: work's heading goes, and web's stays for Ideas
      ["web", [], [["§ Ideas", []]]],
    ]);
    // under a folder no tab works in: that folder's heading, standing for it
    apply(s, { type: "section.state", params: { sections: [section(IDEAS, "Ideas", { folder: { node: DESK, path: "D:\\later" } })], items: [] } });
    expect(shape(selectGroups(s)).map(([n, , inner]) => [n, inner?.map(([x]) => x)])).toEqual([
      ["api", undefined],
      ["later", ["§ Ideas"]],
      ["notes · Laptop", undefined],
      ["work", ["web"]],
    ]);
  });

  test("inside a section grouping by folder, a section with a folder stands under that folder there", () => {
    const s = rail({
      sections: [section(REL, "Release", { byFolder: true }), section(DOCS, "Docs", { parent: REL, folder: { node: DESK, path: "C:\\api" } }), section(IDEAS, "Ideas", { parent: REL })],
      items: [at({ kind: "session", id: C }, REL)],
    });
    expect(shape(selectGroups(s)).find(([n]) => n === "§ Release")).toEqual(["§ Release", [], [["api", ["FB3"], [["§ Docs", []]]], ["§ Ideas", []]]]);
    // one not grouping by folder lists its sections as they are, the folder not minded
    apply(s, { type: "section.state", params: { sections: [section(REL, "Release"), section(DOCS, "Docs", { parent: REL, folder: { node: DESK, path: "C:\\api" } })], items: [at({ kind: "session", id: C }, REL)] } });
    expect(shape(selectGroups(s)).find(([n]) => n === "§ Release")).toEqual(["§ Release", ["FB3"], [["§ Docs", []]]]);
  });

  test("a section whose parent is gone, or caught in a loop, stands at the top", () => {
    const s = rail({
      sections: [section(DOCS, "Docs", { parent: "sec_01ARZ3NDEKTSV4RRFFQ69G5SE9" }), section(REL, "Release", { parent: IDEAS }), section(IDEAS, "Ideas", { parent: REL })],
      items: [],
    });
    // each once, at the top, none inside another
    expect(
      selectGroups(s)
        .filter((g) => g.section !== undefined)
        .map((g) => [g.name, g.groups.length]),
    ).toEqual([
      ["Docs", 0],
      ["Ideas", 0],
      ["Release", 0],
    ]);
  });

  test("a session in a terminal a section holds stands in it; a bare terminal in one leaves Terminals for it", () => {
    const s = rail({ sections: [section(REL, "Release")], items: [at({ kind: "terminal", id: "t-cli" }, REL), at({ kind: "terminal", id: "t-shell" }, REL)] });
    apply(s, { type: "session.state", params: session("sess_01ARZ3NDEKTSV4RRFFQ69G5FB9", 9, { cwd: "C:\\api", native: { id: "n", transport: "pipe", terminal: { host: "h1", id: "t-cli" } } }) });
    const shell = term("t-shell", 5);
    const other = term("t-other", 6);
    const groups = selectGroups(s, [], undefined, [shell, other]);
    const rel = groups.find((g) => g.section === REL)!;
    expect(rel.sessions.map((c) => c.session.id)).toEqual(["sess_01ARZ3NDEKTSV4RRFFQ69G5FB9"]);
    expect(rel.terminals.map((t) => t.id)).toEqual(["t-shell"]);
    // a bare terminal in no section is Terminals', not the folders'
    expect(JSON.stringify(shape(groups))).not.toContain("t-other");
  });

  test("a group chat in a section stands in it, under its home's folder there when the section groups by folder", () => {
    const s = rail({ sections: [section(REL, "Release")], items: [at({ kind: "group", id: G1 }, REL)] });
    apply(s, { type: "groups", groups: [group({ home: { node: DESK, path: "C:\\work\\web" } })] });
    let groups = selectGroups(s);
    let placed = placeGroupChats(s, groups).placed;
    const rel = groups.find((g) => g.section === REL)!;
    expect(placed.get(rel.key)!.map((g) => g.id)).toEqual([G1]);
    expect(rel.count).toBe(1);
    // not in its home folder's group any more
    expect(placed.get(`${DESK}\nc:/work/web`)).toBeUndefined();
    apply(s, { type: "section.state", params: { sections: [section(REL, "Release", { byFolder: true })], items: [at({ kind: "group", id: G1 }, REL), at({ kind: "session", id: A }, REL)] } });
    groups = selectGroups(s);
    placed = placeGroupChats(s, groups).placed;
    const inner = groups.find((g) => g.section === REL)!.groups[0]!;
    expect(inner.name).toBe("web");
    expect(placed.get(inner.key)!.map((g) => g.id)).toEqual([G1]);
    expect(groups.find((g) => g.section === REL)!.count).toBe(2);
  });

  test("a leader's list names a section's agents under its name", () => {
    const s = rail({ sections: [section(REL, "Release")], items: [at({ kind: "session", id: A }, REL)] });
    expect(leadTargets(s, C).find((g) => g.title === "Release")?.items.map((i) => i.id)).toEqual([A]);
  });
});

describe("the sections' menus", () => {
  const layout: RailLayout = {
    sections: [section(REL, "Release"), section(DOCS, "Docs", { parent: REL }), section(IDEAS, "Ideas"), section("sec_01ARZ3NDEKTSV4RRFFQ69G5SE4", "API", { parent: DOCS })],
    items: [at({ kind: "session", id: A }, REL), at({ kind: "session", id: B }, DOCS), at({ kind: "terminal", id: "t-1" }, REL)],
  };

  test("Move to lists them as the rail has them, a section's own left out where it is moved", () => {
    const s = rail(layout);
    expect(sectionRows(s).map((r) => [r.section.name, r.depth, r.path])).toEqual([
      ["Ideas", 0, "Ideas"],
      ["Release", 0, "Release"],
      ["Docs", 1, "Release › Docs"],
      ["API", 2, "Release › Docs › API"],
    ]);
    expect(sectionRows(s, DOCS).map((r) => r.section.name)).toEqual(["Ideas", "Release"]);
    expect([...sectionFamily(s, REL)].length).toBe(3);
  });

  test("Delete says where what is in it goes", () => {
    const s = rail(layout);
    expect(removeWords(s, REL)).toBe("Delete “Release”? Its 2 tabs go back to their folders, and the section in it moves to the top.");
    expect(removeWords(s, DOCS)).toBe("Delete “Docs”? Its tab goes into “Release”, and the section in it moves into “Release”.");
    expect(removeWords(s, IDEAS)).toBe("Delete “Ideas”? It is empty.");
    apply(s, { type: "section.placed", items: [{ kind: "session", id: C }], section: IDEAS });
    expect(removeWords(s, IDEAS)).toBe("Delete “Ideas”? Its tab goes back to its folder.");
    expect(heldWords(s, REL)).toEqual({ tabs: 3, sections: 2 });
  });

  test("Move its tabs takes every tab under a folder's heading and the folders inside it, never a section's", () => {
    const s = rail({ sections: [section(IDEAS, "Ideas", { folder: { node: DESK, path: "C:\\work\\web" } })], items: [] });
    apply(s, { type: "groups", groups: [group({ home: { node: DESK, path: "C:\\work\\web" } })] });
    const groups = selectGroups(s);
    const placed = placeGroupChats(s, groups).placed;
    const work = groups.find((g) => g.name === "work")!;
    expect(folderItems(work, placed)).toEqual([
      { kind: "session", id: B },
      { kind: "session", id: A },
      { kind: "group", id: G1 },
    ]);
  });

  test("a new section is named for the first name no section has", () => {
    const s = rail({ sections: [], items: [] });
    expect(freshName(s)).toBe("New section");
    apply(s, { type: "section.made", section: section(REL, "New section") });
    apply(s, { type: "section.made", section: section(DOCS, "New section 2") });
    expect(freshName(s)).toBe("New section 3");
  });
});
