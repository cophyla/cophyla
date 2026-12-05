// The default view's pinned agents, pure: the pins as the node says them (`pin.list`,
// `pin.state`), a node older than pins; a pinned agent that ends keeping its card, closed, and one
// unpinned while closed leaving; the rail's choice of which agents it lists, and the one shown
// never hidden; the closed ones New terminal's menu lists; what a pin says about closing itself.

import { describe, expect, test } from "bun:test";
import { ACCESS_PRESETS } from "@cophyla/protocol";
import type { Client, Node, Pin, PinsSettings, ClientSession as Session, Terminal } from "@cophyla/protocol";
import { apply, initialState, selectGroups, selectWaitingAgents } from "../views/default/model.ts";
import type { HostReady, ViewState } from "../views/default/model.ts";
import { autoCloses, closedPin, closedPins, closedWords, minutesWords, pinnable, railLists } from "../views/default/pinmodel.ts";

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const LAPTOP = "node_01ARZ3NDEKTSV4RRFFQ69G5FAW";
const WEB = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB1";
const API = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB2";
const DOCS = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB3";
const ACP = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB4";
const TERM = { host: "tether_1", id: "t1" };

function node(id: string, name: string, over: Partial<Node> = {}): Node {
  return { id, name, role: "secondary", status: "online", via: "direct", platform: "windows", scope: { kind: "machine" }, capabilities: { brain: false, harnesses: ["claude", "codex"], voice: { wake: false, stt: false, tts: false }, remote: false }, versions: { platform: "0.34.0", protocol: 1 }, lastSeen: 0, ...over } as Node;
}

function connected(scopes: string[] = [...ACCESS_PRESETS.full.scopes]): ViewState {
  const client: Client = { id: "cli_01ARZ3NDEKTSV4RRFFQ69G5FC7", kind: "ui", node: DESK, scopes, via: "direct", audio: { in: false, out: false }, connectedAt: 1 } as Client;
  const ready: HostReady = { client, node: DESK, protocolVersion: 1, platformVersion: "0.34.0", view: { id: "default", name: "Chat", entry: "index.html", default: true, source: "builtin" }, scopes: scopes as HostReady["scopes"] };
  const state = initialState();
  apply(state, { type: "host.ready", params: ready });
  apply(state, { type: "host.state", params: { connected: true } });
  apply(state, { type: "nodes", nodes: [node(DESK, "Desk", { role: "primary" }), node(LAPTOP, "Laptop")] });
  return state;
}

const session = (id: string, over: Partial<Session> = {}): Session => ({ id, node: DESK, harness: "claude", profile: "prof_01ARZ3NDEKTSV4RRFFQ69G5FC8", native: { id: id + "-n", transport: "pipe", terminal: TERM }, origin: "user", cwd: "C:\\work\\web", status: "idle", startedAt: 1, lastActivity: 1, ...over }) as Session;
const pin = (s: Session, over: Partial<Pin> = {}): Pin => ({ session: s.id, node: s.node, since: 10, last: s, ...over }) as Pin;
const SETTINGS: PinsSettings = { autoClose: true, idleMinutes: 60, wakeOnAgents: false, wakeOnPeople: false };

/** The tab ids the rail lists, folder by folder. */
function railIds(state: ViewState, shown?: string): string[] {
  const out: string[] = [];
  const walk = (gs: ReturnType<typeof selectGroups>) => {
    for (const g of gs) {
      out.push(...g.sessions.map((c) => c.session.id));
      walk(g.groups);
    }
  };
  walk(selectGroups(state, [], shown));
  return out;
}

describe("pins as the node says them", () => {
  test("a closed pinned agent gets a card, as last seen and ended; a live one keeps its own", () => {
    const state = connected();
    apply(state, { type: "session.state", params: session(WEB, { title: "web" }) });
    const docs = session(DOCS, { title: "docs", cwd: "C:\\work\\docs", status: "idle", endedAt: 500 });
    apply(state, { type: "pins", pins: [pin(session(WEB, { title: "web" })), pin(docs)] });
    expect(state.pinsOn).toBe(true);
    expect(state.sessions.get(WEB)!.session.status).toBe("idle");
    expect(state.sessions.get(DOCS)!.session).toMatchObject({ status: "ended", title: "docs", endedAt: 500 });
    expect(closedPin(state, state.sessions.get(DOCS)!.session)).toBe(true);
    expect(closedPin(state, state.sessions.get(WEB)!.session)).toBe(false);
  });

  test("a pinned agent that ends stays, closed; one not pinned leaves; the node's list no longer naming it keeps it too", () => {
    const state = connected();
    apply(state, { type: "session.state", params: session(WEB, { title: "web" }) });
    apply(state, { type: "session.state", params: session(API, { title: "api", node: LAPTOP }) });
    apply(state, { type: "pins", pins: [pin(session(WEB))] });
    apply(state, { type: "session.state", params: session(WEB, { status: "busy" }) });
    apply(state, { type: "session.state", params: session(WEB, { status: "ended", endedAt: 900 }) });
    apply(state, { type: "session.state", params: session(API, { status: "ended", endedAt: 900 }) });
    expect(state.sessions.get(WEB)!.session.status).toBe("ended");
    // it ended mid-work while its tab was closed: something to look at
    expect(state.sessions.get(WEB)!.unseen).toBe(true);
    expect(state.sessions.has(API)).toBe(false);
    apply(state, { type: "session.state", params: session(DOCS) });
    apply(state, { type: "pin.state", params: { pins: [pin(session(WEB)), pin(session(DOCS))] } });
    apply(state, { type: "sessions.live", ids: [] });
    expect(state.sessions.get(DOCS)!.session.status).toBe("ended");
    expect(state.sessions.has(WEB)).toBe(true);
  });

  test("unpinned while closed, it leaves; an older node's refusal takes every closed one away", () => {
    const state = connected();
    apply(state, { type: "pins", pins: [pin(session(WEB, { status: "ended" })), pin(session(DOCS, { status: "ended" }))] });
    apply(state, { type: "pin.state", params: { pins: [pin(session(DOCS, { status: "ended" }))] } });
    expect(state.sessions.has(WEB)).toBe(false);
    expect(state.sessions.has(DOCS)).toBe(true);
    apply(state, { type: "pins" });
    expect(state.pinsOn).toBe(false);
    expect(state.sessions.size).toBe(0);
  });

  test("turned back on, the node's own state replaces the pin's sight of it", () => {
    const state = connected();
    apply(state, { type: "pins", pins: [pin(session(WEB, { status: "ended", title: "old" }))] });
    apply(state, { type: "pin.waking", session: WEB, on: true });
    expect(state.pinWaking.has(WEB)).toBe(true);
    apply(state, { type: "session.state", params: session(WEB, { status: "idle", title: "web" }) });
    apply(state, { type: "pin.waking", session: WEB, on: false });
    expect(state.sessions.get(WEB)!.session).toMatchObject({ status: "idle", title: "web" });
    expect(closedPin(state, state.sessions.get(WEB)!.session)).toBe(false);
    expect(state.pinWaking.size).toBe(0);
  });
});

describe("which agents the rail lists", () => {
  function three(): ViewState {
    const state = connected();
    apply(state, { type: "session.state", params: session(WEB, { title: "web", startedAt: 1 }) });
    apply(state, {
      type: "pins",
      pins: [pin(session(WEB, { startedAt: 1 })), pin(session(DOCS, { status: "ended", startedAt: 2 }), { unread: 50 }), pin(session(API, { status: "ended", node: LAPTOP, startedAt: 3 }))],
    });
    return state;
  }

  test("All lists the closed pinned ones too; Running the running alone; Unread those and the closed ones with something new", () => {
    const state = three();
    expect(railIds(state).sort()).toEqual([WEB, API, DOCS].sort());
    apply(state, { type: "pins.show", show: "running" });
    expect(railIds(state)).toEqual([WEB]);
    apply(state, { type: "pins.show", show: "unread" });
    expect(railIds(state).sort()).toEqual([WEB, DOCS].sort());
    // read: it goes from Unread's list
    apply(state, { type: "pin.state", params: { pins: [pin(session(WEB)), pin(session(DOCS, { status: "ended" })), pin(session(API, { status: "ended", node: LAPTOP }))] } });
    expect(railIds(state)).toEqual([WEB]);
  });

  test("the one shown stays listed whatever the choice, so it does not vanish under the user", () => {
    const state = three();
    apply(state, { type: "pins.show", show: "running" });
    expect(railIds(state, API).sort()).toEqual([WEB, API].sort());
    expect(railLists(state, state.sessions.get(API)!, API)).toBe(true);
    expect(railLists(state, state.sessions.get(API)!)).toBe(false);
  });

  test("the CLI coming back in its folder is no tab of its own while this view turns it on", () => {
    const state = connected();
    apply(state, { type: "pins", pins: [pin(session(WEB, { status: "ended", cwd: "C:\\work\\web" }))] });
    const cli: Terminal = { id: "t9", node: DESK, host: "tether_1", argv0: "claude.exe", harness: "claude", cwd: "C:\\work\\web", cols: 120, rows: 32, status: "running", windows: 0, startedAt: 5 } as Terminal;
    const elsewhere: Terminal = { ...cli, id: "t10", cwd: "C:\\work\\api" };
    apply(state, { type: "terminals", terminals: [cli, elsewhere] });
    expect(selectWaitingAgents(state).map((t) => t.id)).toEqual(["t9", "t10"]);
    apply(state, { type: "pin.waking", session: WEB, on: true });
    expect(selectWaitingAgents(state).map((t) => t.id)).toEqual(["t10"]);
  });

  test("New terminal's menu lists the closed ones, the last to close first", () => {
    const state = connected();
    apply(state, { type: "session.state", params: session(WEB) });
    apply(state, { type: "pins", pins: [pin(session(DOCS, { status: "ended", endedAt: 100 })), pin(session(API, { status: "ended", endedAt: 300 })), pin(session(WEB))] });
    expect(closedPins(state).map((s) => s.id)).toEqual([API, DOCS]);
  });
});

describe("what a pin says", () => {
  test("whether it closes itself: its own say, else the settings'", () => {
    const state = connected();
    apply(state, { type: "pins.settings", settings: SETTINGS });
    expect(autoCloses(state, pin(session(WEB)))).toEqual({ on: true, own: false });
    expect(autoCloses(state, pin(session(WEB), { autoClose: false }))).toEqual({ on: false, own: true });
    apply(state, { type: "pins.state", params: { ...SETTINGS, autoClose: false } });
    expect(autoCloses(state, pin(session(WEB)))).toEqual({ on: false, own: false });
  });

  test("a closed one's bar says whether it closed after idling", () => {
    const state = connected();
    apply(state, { type: "pins", pins: [pin(session(WEB, { status: "ended", endedAt: 1000 }), { idleClosed: 1000 }), pin(session(DOCS, { status: "ended", endedAt: 1000 }))] });
    expect(closedWords(state, state.sessions.get(WEB)!.session)).toStartWith("Closed after idling.");
    expect(closedWords(state, state.sessions.get(DOCS)!.session)).toStartWith("Closed.");
  });

  test("Pin shows where the node keeps pins and this view may change sessions, for an agent that can be taken up again", () => {
    const state = connected();
    apply(state, { type: "pins", pins: [] });
    expect(pinnable(state, session(WEB))).toBe(true);
    expect(pinnable(state, session(ACP, { native: { id: "g", transport: "acp" } }))).toBe(false);
    expect(pinnable(state, session(WEB, { role: "assistant" }))).toBe(false);
    const view = connected([...ACCESS_PRESETS.view.scopes]);
    apply(view, { type: "pins", pins: [] });
    expect(pinnable(view, session(WEB))).toBe(false);
    apply(state, { type: "pins" });
    expect(pinnable(state, session(WEB))).toBe(false);
  });

  test("minutes in words", () => {
    expect(minutesWords(60)).toBe("an hour");
    expect(minutesWords(30)).toBe("30 minutes");
    expect(minutesWords(120)).toBe("2 hours");
    expect(minutesWords(90)).toBe("1 h 30 min");
  });
});
