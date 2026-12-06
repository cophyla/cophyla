// A session's ⚙ menu in the default view, pure: what it offers to switch (the Claude profile, the
// model and the effort) and why it does not when it cannot (another harness, a closed agent, one in
// a window of the user's own, headless, a machine older than the menu, an app that may not
// change agents, a machine with one account); what it shows the session runs at, in words; a pick
// shown until the session's stats move; and the question before a profile is switched.

import { describe, expect, test } from "bun:test";
import { ACCESS_PRESETS, EFFORT_LEVELS as PROTOCOL_EFFORTS } from "@cophyla/protocol";
import type { Client, HarnessProfile, Node, ClientSession as Session } from "@cophyla/protocol";
import { EFFORT_LEVELS, headSettings, livePick, modelAlias, modelWords, profileChoices, restartWords } from "../views/default/headmodel.ts";
import { apply, initialState } from "../views/default/model.ts";
import { railLists } from "../views/default/pinmodel.ts";
import type { HostReady, ViewState } from "../views/default/model.ts";

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const MAC = "node_01ARZ3NDEKTSV4RRFFQ69G5FAW";
const WORK = "prof_01ARZ3NDEKTSV4RRFFQ69G5FC8";
const HOME = "prof_01ARZ3NDEKTSV4RRFFQ69G5FC9";
const GONE = "prof_01ARZ3NDEKTSV4RRFFQ69G5FCA";
const CODEX = "prof_01ARZ3NDEKTSV4RRFFQ69G5FCB";
const MACS = "prof_01ARZ3NDEKTSV4RRFFQ69G5FCC";
const S = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB1";
const TERM = { host: "tether_1", id: "t1" };
const NOW = { brain: false, harnesses: ["claude", "codex"], voice: { wake: false, stt: false, tts: false }, remote: false, reopenProfile: true, reopenMode: true, restart: true, models: true };

function node(id: string, name: string, over: Partial<Node> = {}): Node {
  return { id, name, role: "secondary", status: "online", via: "direct", platform: "windows", scope: { kind: "machine" }, capabilities: { ...NOW }, versions: { platform: "0.35.0", protocol: 1 }, lastSeen: 0, ...over } as Node;
}

const profile = (id: string, name: string, over: Partial<HarnessProfile> = {}): HarnessProfile => ({ id, node: DESK, harness: "claude", name, configDir: `C:\\Users\\me\\.claude-${name}`, env: {}, origin: "config", status: "ok", ...over }) as HarnessProfile;

function connected(scopes: string[] = [...ACCESS_PRESETS.full.scopes], nodes: Node[] = [node(DESK, "Desk", { role: "primary" }), node(MAC, "macbook")]): ViewState {
  const client: Client = { id: "cli_01ARZ3NDEKTSV4RRFFQ69G5FC7", kind: "ui", node: DESK, scopes, via: "direct", audio: { in: false, out: false }, connectedAt: 1 } as Client;
  const ready: HostReady = { client, node: DESK, protocolVersion: 1, platformVersion: "0.35.0", view: { id: "default", name: "Chat", entry: "index.html", default: true, source: "builtin" }, scopes: scopes as HostReady["scopes"] };
  const state = initialState();
  apply(state, { type: "host.ready", params: ready });
  apply(state, { type: "host.state", params: { connected: true } });
  apply(state, { type: "nodes", nodes });
  apply(state, { type: "profiles", profiles: [profile(WORK, "work"), profile(HOME, "home"), profile(GONE, "old", { status: "missing" }), profile(CODEX, "codex", { harness: "codex" }), profile(MACS, "mac", { node: MAC })] });
  return state;
}

const session = (over: Partial<Session> = {}): Session =>
  ({ id: S, node: DESK, harness: "claude", profile: WORK, native: { id: "n1", transport: "pipe", terminal: TERM }, origin: "user", cwd: "C:\\work\\web", status: "idle", startedAt: 1, lastActivity: 1, stats: { turns: 3, cost: 0, tokens: { in: 1, out: 1 }, model: "claude-opus-5-5", effort: "high" }, ...over }) as Session;

describe("what a session's ⚙ menu offers", () => {
  test("a Claude session in a terminal Cophyla runs: its machine's other Claude accounts, the model and the effort it runs at", () => {
    const state = connected();
    const h = headSettings(state, session());
    expect(h.claude).toBe(true);
    expect(h.profile).toMatchObject({ value: WORK, words: "work" });
    expect(h.profile.why).toBeUndefined();
    // its own first, then the others of its machine and harness; one with no directory left out
    expect(h.profile.choices.map((c) => c.label)).toEqual(["work", "home"]);
    expect(h.model).toMatchObject({ value: "opus", words: "Opus 5.5" });
    expect(h.model.choices.map((c) => c.value)).toEqual(["default", "fable", "opus", "sonnet", "haiku"]);
    expect(h.effort).toMatchObject({ value: "high", words: "High" });
    expect(h.effort.choices.map((c) => c.value)).toEqual(["low", "medium", "high", "xhigh", "max"]);
    expect([h.model.why, h.effort.why]).toEqual([undefined, undefined]);
  });

  test("a session that has not said its model yet shows none picked", () => {
    const h = headSettings(connected(), session({ stats: undefined }));
    expect(h.model.value).toBeUndefined();
    expect(h.effort.value).toBeUndefined();
  });

  test("the model and effort are not switched from here, each with why: closed, Codex, headless, a window of the user's own, an older machine, an app that may not", () => {
    const state = connected();
    expect(headSettings(state, session({ status: "ended" })).model.why).toBe("Turn it on to change it");
    expect(headSettings(state, session({ harness: "codex", profile: CODEX })).effort.why).toContain("Codex changes these with /model in its terminal");
    expect(headSettings(state, session({ native: { id: "n1", transport: "acp" } })).model.why).toContain("headless");
    expect(headSettings(state, session({ native: { id: "n1", transport: "pipe" } })).model.why).toContain("a window of your own");
    const old = connected(undefined, [node(DESK, "Desk", { role: "primary" }), node(MAC, "macbook", { capabilities: { ...NOW, models: undefined, restart: undefined } as Node["capabilities"] })]);
    expect(headSettings(old, session({ node: MAC, profile: MACS })).model.why).toBe("Update Cophyla on macbook to change it from here");
    const read = connected(["sessions:read"]);
    expect(headSettings(read, session()).effort.why).toBe("This app may not change agents");
  });

  test("the profile is not switched from here on a machine with one account, nor on one too old to restart a running session, but a closed one there may turn on under another", () => {
    const old = connected(undefined, [node(DESK, "Desk", { role: "primary", capabilities: { ...NOW, restart: undefined } as Node["capabilities"] }), node(MAC, "macbook")]);
    expect(headSettings(old, session()).profile.why).toBe("Update Cophyla on Desk to move it from here");
    expect(headSettings(old, session({ status: "ended" })).profile.why).toBeUndefined();
    const mac = headSettings(connected(), session({ node: MAC, profile: MACS }));
    expect(mac.profile.why).toBe("macbook has no other Claude account");
    expect(profileChoices(connected(), session({ node: MAC, profile: MACS })).map((p) => p.name)).toEqual(["mac"]);
    expect(headSettings(connected(), session({ harness: "codex", profile: CODEX })).profile.why).toBe("Only a Claude agent moves to another account");
  });
});

describe("what it shows the session runs at", () => {
  test("the effort levels are the protocol's, which a view does not import at run time", () => {
    expect([...EFFORT_LEVELS]).toEqual([...PROTOCOL_EFFORTS]);
  });

  test("a model id in words, and the alias /model takes", () => {
    expect(modelWords("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelWords("claude-fable-5-2")).toBe("Fable 5.2");
    expect(modelWords("claude-sonnet-5-5[1m]")).toBe("Sonnet 5.5 (1M)");
    expect(modelWords("claude-haiku-4-5-20251001")).toBe("Haiku 4.5");
    expect(modelWords("gpt-6.1-sol")).toBe("gpt-6.1-sol");
    expect(modelAlias("claude-sonnet-5-5[1m]")).toBe("sonnet");
    expect(modelAlias("gpt-6.1-sol")).toBeUndefined();
  });

  test("what was picked shows until the session's stats move, then what they say", () => {
    const state = connected();
    const s = session();
    const pick = { model: "sonnet", effort: "low" as const, was: { model: "claude-opus-5-5", effort: "high" } };
    expect(headSettings(state, s, pick)).toMatchObject({ model: { value: "sonnet", words: "Sonnet" }, effort: { value: "low", words: "Low" } });
    const moved = session({ stats: { turns: 4, cost: 0, tokens: { in: 1, out: 1 }, model: "claude-sonnet-5-5", effort: "low" } });
    expect(livePick(moved, pick)).toBeUndefined();
    expect(headSettings(state, moved, pick)).toMatchObject({ model: { value: "sonnet", words: "Sonnet 5.5" }, effort: { value: "low" } });
    // An effort Claude Code never wrote down shows as picked, though the model moved on.
    const unsaid = { effort: "max" as const, model: "haiku", was: { model: "claude-opus-5-5" } };
    const onHaiku = session({ stats: { turns: 5, cost: 0, tokens: { in: 1, out: 1 }, model: "claude-haiku-5-5" } });
    expect(livePick(onHaiku, unsaid)).toEqual({ effort: "max", was: { model: "claude-opus-5-5" } });
    expect(headSettings(state, onHaiku, unsaid)).toMatchObject({ model: { value: "haiku", words: "Haiku 5.5" }, effort: { value: "max", words: "Max" } });
  });

  test("the question before another profile: a running one restarts, a busy one's turn is cut short, a closed one turns on", () => {
    const state = connected();
    expect(restartWords(state, session(), HOME)).toEqual({ title: "Restart it under home?", detail: "It ends this agent's process and reopens the same conversation signed in as home, in the mode it is in." });
    expect(restartWords(state, session({ status: "busy" }), HOME).detail).toEndWith("Its turn now is cut short.");
    expect(restartWords(state, session({ status: "ended" }), HOME).title).toBe("Turn it on under home?");
  });
});

describe("a session restarted under another profile", () => {
  test("keeps its card while it is down and comes back in it; one that never comes back goes once the restart is over", () => {
    const state = connected();
    apply(state, { type: "session.state", params: session() });
    apply(state, { type: "session.restarting", id: S, on: true });
    apply(state, { type: "session.state", params: session({ status: "ended", endedAt: 9 }) });
    expect(state.sessions.get(S)?.session.status).toBe("ended");
    apply(state, { type: "sessions.live", ids: [] });
    expect(state.sessions.has(S)).toBe(true);
    // its tab stays on the rail while it is down
    expect(railLists(state, state.sessions.get(S)!)).toBe(true);
    apply(state, { type: "session.state", params: session({ profile: HOME }) });
    apply(state, { type: "session.restarting", id: S, on: false });
    expect(state.sessions.get(S)?.session).toMatchObject({ status: "idle", profile: HOME });
    // ended, and the reopen refused: it leaves as a closed session does
    apply(state, { type: "session.restarting", id: S, on: true });
    apply(state, { type: "session.state", params: session({ status: "ended", endedAt: 12 }) });
    apply(state, { type: "session.restarting", id: S, on: false });
    expect(state.sessions.has(S)).toBe(false);
  });
});
