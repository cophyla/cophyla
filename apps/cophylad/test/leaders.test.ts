// Leaders: the store the primary keeps (the daemon's own namespace, replicated to the backups and
// never in the cloud backup, changed by clients alone, told on every change, the retired
// `brain_sends = "typed"` read once as the chat leading every agent, a grant whose sessions
// ended a week ago pruned); the router's lead path over a real gate (typed as the user's words,
// past focus and the parity ask, the limits kept; a non-leader, a session that cannot take the
// user's words, an older machine and a teammate's agent as ever, the leader told why);
// `answer_ask` and each refusal; and what a led session does next, reported to its leader.

import { describe, expect, test } from "bun:test";
import { actionDefinition, AGENT_TOOLS, capabilityRequests, clientRequests, newId } from "@cophyla/protocol";
import type { Access, Ask, Leader, NodeRecord, Session, SessionEvent, Workspace } from "@cophyla/protocol";
import { Focuses } from "../src/agentmsg/focus.ts";
import { AgentMessages } from "../src/agentmsg/index.ts";
import type { AgentCluster, AgentLeadOps, AgentSessions, AgentTeammates } from "../src/agentmsg/index.ts";
import { Bus } from "../src/bus.ts";
import { BACKUP_EXCLUDED_KV_NS } from "../src/cloud/backup.ts";
import { Config } from "../src/config/schema.ts";
import { Asks } from "../src/gate/asks.ts";
import { Audit } from "../src/gate/audit.ts";
import { Gate } from "../src/gate/index.ts";
import { BUILTIN_RULES, Policy } from "../src/gate/policy.ts";
import { LEADERS_KV_NS, RESERVED_KV_NS } from "../src/grants/namespaces.ts";
import { Leaders, MIGRATED_KEY, PRUNE_MS } from "../src/leaders/index.ts";
import type { LeadNode } from "../src/leaders/index.ts";
import { leaderMethods } from "../src/leaders/methods.ts";
import { askNotice, Reports } from "../src/leaders/reports.ts";
import { silentLogger } from "../src/log.ts";
import { EXCLUDED_KV_NS } from "../src/nodes/replication.ts";
import type { SendOptions } from "../src/sessions/index.ts";
import { Store } from "../src/store/index.ts";
import { sleep, waitFor } from "./helpers.ts";

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const LAPTOP = "node_01ARZ3NDEKTSV4RRFFQ69G5FAW";
const OLD = "node_01ARZ3NDEKTSV4RRFFQ69G5FAX";
const LENT = "node_01ARZ3NDEKTSV4RRFFQ69G5FAY";
const SHARES = "node_01ARZ3NDEKTSV4RRFFQ69G5FAZ";

let started = 1_000;
/** A session; a Claude one runs in a tether terminal unless `native` says otherwise. */
function sess(harness: Session["harness"], cwd: string, extra: Partial<Session> = {}): Session {
  return {
    id: newId("session"),
    node: DESK,
    harness,
    profile: "prof_01ARZ3NDEKTSV4RRFFQ69G5FB8",
    native: harness === "codex" ? { id: crypto.randomUUID(), transport: "app-server" } : { id: crypto.randomUUID(), transport: "pipe", terminal: { host: "h1", id: `t${started}` } },
    origin: "user",
    cwd,
    tags: [],
    status: "idle",
    startedAt: started++,
    lastActivity: 0,
    ...extra,
  };
}

function nodeRow(id: string, name: string, extra: Partial<NodeRecord> = {}, caps: Partial<NodeRecord["capabilities"]> = { lead: true }): NodeRecord {
  return {
    id,
    name,
    role: "secondary",
    status: "online",
    via: "direct",
    platform: "windows",
    scope: { kind: "machine" },
    capabilities: { harnesses: ["claude", "codex"], voice: { wake: false, stt: false, tts: false }, remote: false, brain: false, agents: { acceptInBypass: false }, ...caps },
    versions: { platform: "0.19.0", protocol: 1 },
    lastSeen: 0,
    endpoints: [],
    ...extra,
  } as NodeRecord;
}

const SELF: LeadNode = { name: "Desk", scope: { kind: "machine" }, capabilities: { lead: true } };

function store(): Store {
  const s = new Store(":memory:");
  s.migrate();
  return s;
}

// --- the store ---------------------------------------------------------------------------------

function leadersRig(opts: { sessions: Session[]; nodes?: NodeRecord[]; legacy?: boolean; routes?: boolean; now?: () => number; workspaces?: Workspace[] }) {
  const st = store();
  const bus = new Bus();
  const states: Leader[][] = [];
  bus.on("lead.state", (s) => states.push(s.leaders));
  const leaders = new Leaders({
    store: st,
    bus,
    log: silentLogger,
    routes: () => opts.routes ?? true,
    sessions: () => opts.sessions,
    node: (id) => (id === DESK ? SELF : opts.nodes?.find((n) => n.id === id)),
    workspace: (id) => {
      const w = opts.workspaces?.find((x) => x.id === id);
      return w ? { node: w.node, name: w.name } : undefined;
    },
    legacyTyped: () => opts.legacy ?? false,
    ...(opts.now ? { now: opts.now } : {}),
  });
  return { store: st, bus, leaders, states };
}

const failure = (f: () => unknown) => {
  try {
    f();
    return undefined;
  } catch (e) {
    return e;
  }
};

describe("the leaders the primary keeps", () => {
  test("are the daemon's own: never the brain's to read or write, replicated to the backups, never in the cloud backup", () => {
    expect(LEADERS_KV_NS).toBe("leaders");
    expect(RESERVED_KV_NS).toContain(LEADERS_KV_NS);
    expect(EXCLUDED_KV_NS).not.toContain(LEADERS_KV_NS);
    expect(BACKUP_EXCLUDED_KV_NS).toContain(LEADERS_KV_NS);
  });

  test("only a client changes them: the brain reads them, and no agent tool reaches them", () => {
    for (const name of ["lead.list", "lead.set", "lead.remove"]) expect(Object.keys(clientRequests)).toContain(name);
    expect(Object.keys(capabilityRequests)).toContain("lead.list");
    expect(Object.keys(capabilityRequests)).not.toContain("lead.set");
    expect(Object.keys(capabilityRequests)).not.toContain("lead.remove");
    expect(AGENT_TOOLS.map((t) => t.name).filter((n) => n.includes("lead"))).toEqual([]);
    expect(actionDefinition("lead.set")?.risk).toBe("write");
    expect(actionDefinition("agent.lead")?.risk).toBe("exec");
    expect(actionDefinition("agent.answer")?.risk).toBe("exec");
    // the user's promotion is the consent: a leader's message and its answer are allowed as built in
    expect(BUILTIN_RULES["harness:agent.lead"]).toBe("allow");
    expect(BUILTIN_RULES["harness:agent.answer"]).toBe("allow");
  });

  test("a client makes a leader, changes its group and ends it; every change is told, the chat first in the list", () => {
    const a = sess("claude", "C:/code/api");
    const b = sess("codex", "C:/code/web");
    const c = sess("claude", "C:/code/docs");
    const r = leadersRig({ sessions: [a, b, c] });
    const methods = leaderMethods({ leaders: () => r.leaders }) as Record<string, { handler: (p: unknown) => unknown }>;
    const made = methods["lead.set"]!.handler({ speaker: a.id, targets: [b.id, c.id, b.id] }) as { leader: Leader };
    expect(made.leader).toMatchObject({ speaker: a.id, targets: [b.id, c.id] });
    methods["lead.set"]!.handler({ speaker: "chat", targets: "all" });
    expect((methods["lead.list"]!.handler({}) as { leaders: Leader[] }).leaders.map((l) => l.speaker)).toEqual(["chat", a.id]);
    // a new group keeps when it became a leader
    const since = made.leader.since;
    expect(r.leaders.set(a.id, [c.id]).since).toBe(since);
    expect(r.leaders.leads(a.id, b.id)).toBe(false);
    expect(r.leaders.leads(a.id, c.id)).toBe(true);
    methods["lead.remove"]!.handler({ speaker: a.id });
    expect(r.leaders.list().map((l) => l.speaker)).toEqual(["chat"]);
    expect(r.states).toHaveLength(4);
    expect(r.states.at(-1)!.map((l) => l.speaker)).toEqual(["chat"]);
    // on a node that does not keep them (yet: it claims the primary role a moment after it starts),
    // the list is refused rather than empty, so an app asks again once it does; nothing is changed
    const off = leaderMethods({ leaders: () => undefined }) as Record<string, { handler: (p: unknown) => unknown }>;
    expect(failure(() => off["lead.list"]!.handler({}))).toMatchObject({ code: "unavailable" });
    expect(failure(() => off["lead.set"]!.handler({ speaker: "chat", targets: "all" }))).toMatchObject({ code: "unavailable" });
  });

  test("only the user's own live sessions lead or are led: never the chat's own, a workspace node's, an ended one, itself, or one cophylad cannot type into", () => {
    const a = sess("claude", "C:/code/api");
    const own = sess("claude", "C:/code/x", { role: "assistant" });
    const lent = sess("claude", "C:/them/shared", { node: LENT });
    const ended = sess("codex", "C:/code/old", { status: "ended", endedAt: 5 });
    const windowed = sess("claude", "C:/code/win", { native: { id: "n", transport: "pipe" } });
    const r = leadersRig({ sessions: [a, own, lent, ended, windowed], nodes: [nodeRow(LENT, "Bob's laptop", { hands: true, scope: { kind: "workspaces", paths: ["C:/them/shared"] } })] });
    expect(failure(() => r.leaders.set("sess_01ARZ3NDEKTSV4RRFFQ69G5FC9", "all"))).toMatchObject({ code: "invalid", message: expect.stringContaining("no session") });
    expect(failure(() => r.leaders.set(own.id, "all"))).toMatchObject({ code: "invalid", message: expect.stringContaining("not one of your own") });
    expect(failure(() => r.leaders.set(lent.id, "all"))).toMatchObject({ code: "invalid", message: expect.stringContaining("not one of your own") });
    expect(failure(() => r.leaders.set(ended.id, "all"))).toMatchObject({ code: "invalid", message: expect.stringContaining("has ended") });
    expect(failure(() => r.leaders.set(a.id, [a.id]))).toMatchObject({ code: "invalid", message: expect.stringContaining("does not lead itself") });
    expect(failure(() => r.leaders.set(a.id, [windowed.id]))).toMatchObject({ code: "invalid", message: expect.stringContaining("outside a Cophyla terminal") });
    expect(failure(() => r.leaders.set("chat", [lent.id]))).toMatchObject({ code: "invalid" });
    expect(failure(() => r.leaders.set("chat", []))).toMatchObject({ code: "invalid" });
    // `all`: every one of the user's own but the leader itself and the chat's own; a workspace node's never
    r.leaders.set(a.id, "all");
    expect(r.leaders.leads(a.id, a.id)).toBe(false);
    expect(r.leaders.leads(a.id, own.id)).toBe(false);
    expect(r.leaders.leads(a.id, lent.id)).toBe(false);
    expect(r.leaders.leads(a.id, windowed.id)).toBe(true);
    expect(r.leaders.leads(a.id, "chat")).toBe(false);
    expect(r.leaders.leadersOf(windowed.id)).toEqual([a.id]);
    expect(r.states).toHaveLength(1);
  });

  test("a led session that cannot take the user's words says why: no terminal to type into, an older Cophyla, a machine that shares some folders alone", () => {
    const a = sess("codex", "C:/code/api");
    const windowed = sess("claude", "C:/code/win", { native: { id: "n", transport: "pipe" } });
    const acp = sess("claude", "C:/code/acp", { native: { id: "n2", transport: "acp" } });
    const old = sess("claude", "C:/code/old", { node: OLD });
    const shares = sess("codex", "C:/code/shared", { node: SHARES });
    const fine = sess("claude", "C:/code/web", { node: LAPTOP });
    const r = leadersRig({ sessions: [a, windowed, acp, old, shares, fine], nodes: [nodeRow(OLD, "Studio", {}, {}), nodeRow(SHARES, "Work", { scope: { kind: "workspaces", paths: ["C:/code/shared"] } }), nodeRow(LAPTOP, "Laptop")] });
    r.leaders.set(a.id, "all");
    expect(r.leaders.route(a.id, windowed)).toEqual({ fallback: expect.stringContaining("outside a Cophyla terminal") });
    expect(r.leaders.route(a.id, acp)).toEqual({ lead: true });
    expect(r.leaders.route(a.id, old)).toEqual({ fallback: "Studio runs an older Cophyla" });
    expect(r.leaders.route(a.id, shares)).toEqual({ fallback: expect.stringContaining("shares some folders alone") });
    expect(r.leaders.route(a.id, fine)).toEqual({ lead: true });
    expect(r.leaders.route("chat", fine)).toBeUndefined();
  });

  test("brain_sends = typed becomes the chat leading every agent, once, on the primary", () => {
    const a = sess("claude", "C:/code/api");
    const sec = leadersRig({ sessions: [a], legacy: true, routes: false });
    sec.leaders.migrate();
    expect(sec.store.kv.list(LEADERS_KV_NS)).toEqual([]);
    const r = leadersRig({ sessions: [a], legacy: true });
    r.leaders.start();
    r.leaders.stop();
    expect(r.leaders.list()).toMatchObject([{ speaker: "chat", targets: "all" }]);
    expect(r.store.kv.get(LEADERS_KV_NS, MIGRATED_KEY)).toMatchObject({ from: "brain_sends" });
    expect(r.states).toHaveLength(1);
    // the user stops it: it stays stopped
    r.leaders.remove("chat");
    r.leaders.migrate();
    r.leaders.sweep();
    expect(r.leaders.list()).toEqual([]);
    // a config that says pipe migrates nothing, and leaves no marker
    const p = leadersRig({ sessions: [a] });
    p.leaders.migrate();
    expect(p.store.kv.list(LEADERS_KV_NS)).toEqual([]);
  });

  test("a grant whose sessions ended lies dormant, comes back with a reopen, and goes a week after the end", () => {
    let now = 1_000_000;
    const a = sess("claude", "C:/code/api");
    const b = sess("codex", "C:/code/web");
    const c = sess("codex", "C:/code/docs");
    const list = [a, b, c];
    const r = leadersRig({ sessions: list, now: () => now });
    r.leaders.set(a.id, [b.id, c.id]);
    r.states.length = 0;
    // b ends: still in the group, a week from its end
    b.status = "ended";
    b.endedAt = now;
    r.leaders.sweep();
    expect(r.leaders.get(a.id)!.targets).toEqual([b.id, c.id]);
    // c ends, then is reopened before its week is up
    c.status = "ended";
    c.endedAt = now;
    now += PRUNE_MS / 2;
    r.leaders.sweep();
    c.status = "idle";
    delete c.endedAt;
    r.leaders.sweep();
    now += PRUNE_MS / 2 + 1;
    r.leaders.sweep();
    expect(r.leaders.get(a.id)!.targets).toEqual([c.id]);
    expect(r.states).toHaveLength(1);
    // the leader's own end takes its row a week later; a session no one knows any more counts from when it was missed
    a.status = "ended";
    a.endedAt = now;
    list.splice(list.indexOf(c), 1);
    r.leaders.sweep();
    expect(r.leaders.get(a.id)).toBeDefined();
    now += PRUNE_MS;
    r.leaders.sweep();
    expect(r.leaders.get(a.id)).toBeUndefined();
    expect(r.states).toHaveLength(2);
  });

  test("a group left empty goes with its last session; the chat's own row never ends with it", () => {
    let now = 1_000_000;
    const b = sess("codex", "C:/code/web");
    const r = leadersRig({ sessions: [b], now: () => now });
    r.leaders.set("chat", [b.id]);
    b.status = "ended";
    b.endedAt = now;
    r.leaders.sweep();
    now += PRUNE_MS;
    r.leaders.sweep();
    expect(r.leaders.list()).toEqual([]);
  });
});

// --- the router's lead path -------------------------------------------------------------------

interface Sent {
  id: string;
  text: string;
  opts: SendOptions;
}

function routerRig(opts: { local: Session[]; mirror?: Session[]; nodes?: NodeRecord[]; bypass?: Record<string, boolean>; linked?: Set<string>; toml?: string; teammates?: AgentTeammates; grants?: Record<string, Access>; landMs?: number; workspaces?: Workspace[]; toolWaitMs?: number }) {
  const config = Config.parse(Bun.TOML.parse(opts.toml ?? ""));
  const st = store();
  const bus = new Bus();
  const asks = new Asks(st, DESK, bus);
  const audit = new Audit(st, DESK, config.gate.audit_result_cap, bus);
  const policy = new Policy(config.gate, st);
  const gate = new Gate({ config: config.gate, policy, asks, audit, log: silentLogger });
  const sent: Sent[] = [];
  const forwarded: { node: string; method: string; params: Record<string, unknown> }[] = [];
  const all = () => [...opts.local, ...(opts.mirror ?? [])];
  const mirrorAsks = new Map<string, Ask>();
  const sessions: AgentSessions = {
    list: () => opts.local.filter((s) => s.status !== "ended"),
    get: (id) => opts.local.find((s) => s.id === id),
    send: async (id, text, o) => {
      sent.push({ id, text, opts: o });
      return { status: "queued", ref: `cophylad-${sent.length}` };
    },
    codexThread: (id) => opts.local.find((s) => s.native.id === id),
    claudeSession: (id) => opts.local.find((s) => s.native.id === id),
    byPipe: () => undefined,
    byPid: (pid) => opts.local.find((s) => s.native.pid === pid),
    byNonce: () => undefined,
    byTerminal: () => undefined,
    bypasses: (id) => opts.bypass?.[id],
    acceptsInbound: () => false,
  };
  const cluster: AgentCluster = {
    routes: () => true,
    primaryName: () => "Desk",
    primaryLinked: () => true,
    mirrorSessions: () => opts.mirror ?? [],
    ownerOfSession: (id) => (opts.mirror ?? []).find((s) => s.id === id)?.node,
    nodes: () => opts.nodes ?? [],
    linked: (n) => opts.linked?.has(n) ?? false,
    forward: async (node, method, params) => {
      forwarded.push({ node, method, params: params as Record<string, unknown> });
      return method === "session.send" ? { status: "queued", ref: `cophylad-f${forwarded.length}` } : {};
    },
    requestPrimary: async () => {
      throw new Error("no primary in this rig");
    },
    grant: (id) => (opts.grants?.[id] ? { access: opts.grants[id]! } : undefined),
    mirrorAsk: (id) => mirrorAsks.get(id),
  };
  const findWorkspace = (id: string) => opts.workspaces?.find((w) => w.id === id);
  const leaders = new Leaders({
    store: st,
    bus,
    log: silentLogger,
    routes: () => true,
    sessions: all,
    node: (id) => (id === DESK ? SELF : opts.nodes?.find((n) => n.id === id)),
    workspace: (id) => {
      const w = findWorkspace(id);
      return w ? { node: w.node, name: w.name } : undefined;
    },
  });
  // a leader of a folder's starts and stops: a started agent is a session of the folder's machine at once
  const spawned: { harness: string; workspace: string; prompt: string; mode?: string; session: string }[] = [];
  const stopped: string[] = [];
  const lead: AgentLeadOps = {
    workspace: findWorkspace,
    spawn: async ({ harness, workspace, prompt, mode }) => {
      const s = sess(harness, workspace.path, { node: workspace.node, workspace: workspace.id, origin: "orchestrator", status: "busy" });
      (workspace.node === DESK ? opts.local : (opts.mirror ??= [])).push(s);
      spawned.push({ harness, workspace: workspace.id, prompt, ...(mode ? { mode } : {}), session: s.id });
      return { id: s.id };
    },
    stop: async (s) => {
      stopped.push(s.id);
      const row = all().find((x) => x.id === s.id);
      if (row) row.status = "ended";
    },
  };
  const focus = new Focuses({
    store: st,
    bus,
    log: silentLogger,
    routes: () => true,
    sessions: all,
    deliver: async (s, text, info, o) => router.deliverHere(s.id, text, info, undefined, o?.more),
    lead: (s, text, by, ids) => router.typeHeld(s, text, by, ids),
    // nothing here records a landing unless a test says so: what follows a leader's words waits only a moment
    landMs: opts.landMs ?? 20,
    linked: () => true,
  });
  const reports: Reports = new Reports({
    bus,
    log: silentLogger,
    routes: () => true,
    linked: (n) => n === DESK || (opts.linked?.has(n) ?? false),
    leads: (l, t) => leaders.leads(l, t),
    alias: (id) => router.agentNames().get(id)?.alias ?? id,
    tell: (l, text, from) => router.report(l, text, from),
    settleMs: 30,
  });
  reports.start();
  const router: AgentMessages = new AgentMessages({
    config: () => config.agent_messages,
    self: () => ({ id: DESK, name: "Desk" }),
    sessions,
    cluster,
    gate,
    log: silentLogger,
    version: "test",
    leaders: () => leaders,
    reports: () => reports,
    focus: () => focus,
    lead: () => lead,
    asks,
    ...(opts.teammates ? { teammates: () => opts.teammates } : {}),
    ...(opts.toolWaitMs !== undefined ? { toolWaitMs: opts.toolWaitMs } : {}),
  });
  const call = async (caller: Session, tool: string, args: Record<string, unknown>) => {
    const answer = (await router.mcp({ harness: caller.harness, ...(caller.native.pid ? { ppid: caller.native.pid } : {}) }, { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: tool, arguments: args, ...(caller.harness === "codex" ? { _meta: { threadId: caller.native.id } } : {}) } })) as { result: { content: { text: string }[]; isError?: boolean } };
    return { text: answer.result.content[0]!.text, ...(answer.result.isError ? { isError: true } : {}) };
  };
  let seq = 0;
  const event = (session: string, kind: SessionEvent["kind"], payload: Record<string, unknown>) => bus.emit("session.event", { session, seq: seq++, at: 0, kind, payload });
  return { router, asks, store: st, bus, leaders, focus, reports, sent, forwarded, mirrorAsks, call, event, spawned, stopped };
}

/** A session with a pid, so a tool call is known to come from it. */
let pid = 4000;
const withPid = (s: Session): Session => ({ ...s, native: { ...s.native, pid: pid++ } });

describe("a leader's message", () => {
  test("to a session it leads goes as the user's words, gated as agent.lead, and the leader is told so", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    r.leaders.set(lead.id, [web.id]);
    const a = await r.call(lead, "send_message", { to: "web-codex", text: "Run the login tests and fix what fails." });
    expect(a.isError).toBeUndefined();
    expect(a.text).toContain("as your user's own words");
    const last = r.sent.at(-1)!;
    expect(last.id).toBe(web.id);
    expect(last.text).toBe("Run the login tests and fix what fails.");
    expect(last.opts).toEqual({ from: "lead", lead: { by: expect.objectContaining({ session: lead.id, alias: "api-claude", harness: "claude", nodeName: "Desk" }) } });
    const row = r.store.audit.list({ limit: 10 }).find((e) => e.action === "agent.lead")!;
    expect(row.principal).toEqual({ kind: "harness", session: lead.id });
    expect(row.target).toBe(web.id);
    expect(r.reports.list()).toEqual([{ leader: lead.id, target: web.id, refs: ["cophylad-1"] }]);
  });

  test("sent past focus, skips the focus hold and the parity ask, and still counts against the limits", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web], bypass: { [web.id]: true } });
    r.leaders.set(lead.id, "all");
    r.focus.take(web, 60, "the migration");
    const a = await r.call(lead, "send_message", { to: "web-codex", text: "Stop and commit what you have.", past_focus: true });
    expect(a.text).toContain("as your user's own words");
    expect(r.sent.at(-1)!.opts.from).toBe("lead");
    expect(r.asks.listOpen()).toEqual([]);
    expect(r.focus.get(web.id)).toBeDefined();
    // the audit row says it went past the session's focus
    expect(r.store.audit.list({ limit: 10 }).find((e) => e.action === "agent.lead")!.args).toMatchObject({ pastFocus: true });
    // the same words again within the window are refused, as any message's are
    const again = await r.call(lead, "send_message", { to: "web-codex", text: "Stop and commit what you have.", past_focus: true });
    expect(again.isError).toBe(true);
    expect(r.sent).toHaveLength(1);
  });

  test("waits for the led session's focus to end, then is typed in as the user's words, one message per leader, before what else came", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const other = withPid(sess("claude", "C:/code/docs"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, other, web] });
    r.leaders.set(lead.id, "all");
    r.focus.take(web, 60, "the migration");
    // the leader is shown how to reach it now
    expect((await r.call(lead, "list_agents", {})).text).toContain("One in focus gets yours when its focus ends; past_focus: true types them in now, for what cannot wait.");
    const a = await r.call(lead, "send_message", { to: "web-codex", text: "Commit what you have." });
    expect(a.text).toMatch(/^Held for web-codex \(pmsg_\w+\): it is in focus until \d\d:\d\d, 1 h from now, or until its turn ends \(the migration\)\. Your message is typed into it as your user's own words when its focus ends/);
    expect(a.text).toContain("past_focus: true");
    await r.call(lead, "send_message", { to: "web-codex", text: "Then run the tests." });
    // a slash command goes alone, as it must be the whole prompt
    await r.call(lead, "send_message", { to: "web-codex", text: "/compact" });
    // another agent's message waits too, and goes after the leader's words
    await r.call(other, "send_message", { to: "web-codex", text: "the docs are merged" });
    expect(r.sent).toHaveLength(0);
    expect(r.reports.list()).toEqual([]);
    expect(r.store.audit.list({ limit: 10 }).filter((e) => e.action === "agent.lead").map((e) => e.args)).toEqual(expect.arrayContaining([expect.objectContaining({ focus: true })]));

    await r.focus.end(web.id, "user");
    expect(r.sent.map((x) => x.opts.from)).toEqual(["lead", "lead", "agent"]);
    expect(r.sent[0]).toMatchObject({ id: web.id, text: "Commit what you have.\n\nThen run the tests.", opts: { from: "lead", lead: { by: expect.objectContaining({ session: lead.id }) } } });
    expect(r.sent[1]!.text).toBe("/compact");
    // the rest is one message: the notice, then the other agent's in its own envelope
    expect(r.sent[2]!.text).toBe("Your user ended your focus. While you were in focus: 1 message (from docs-claude), below.");
    expect(r.sent[2]!.opts.agent!.from).toBeUndefined();
    expect(r.sent[2]!.opts.more).toHaveLength(1);
    expect(r.sent[2]!.opts.more![0]).toMatchObject({ text: "the docs are merged", info: { from: expect.objectContaining({ session: other.id }) } });
    // what the session does next is told to the leader, as for words typed in at once
    expect(r.reports.list()).toEqual([{ leader: lead.id, target: web.id, refs: ["cophylad-1", "cophylad-2"] }]);
  });

  test("what else came waits for the leader's words to land before it goes", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const other = withPid(sess("claude", "C:/code/docs"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, other, web], landMs: 10_000 });
    r.leaders.set(lead.id, "all");
    r.focus.take(web, 60, "the migration");
    await r.call(lead, "send_message", { to: "web-codex", text: "Commit what you have." });
    await r.call(other, "send_message", { to: "web-codex", text: "the docs are merged" });
    const ending = r.focus.end(web.id, "user");
    await waitFor(() => r.sent.length === 1);
    await sleep(50);
    expect(r.sent).toHaveLength(1);
    // the session records the leader's words as its user's turn: the rest goes after them
    r.event(web.id, "user_turn", { source: "lead", text: "Commit what you have.", ref: "cophylad-1" });
    await ending;
    expect(r.sent.map((x) => x.opts.from)).toEqual(["lead", "agent"]);
  });

  test("held for focus but no longer led by then, goes as the leader's own message with the rest", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    r.leaders.set(lead.id, [web.id]);
    r.focus.take(web, 60, "the migration");
    await r.call(lead, "send_message", { to: "web-codex", text: "Commit what you have." });
    r.leaders.remove(lead.id);
    await r.focus.end(web.id, "time");
    expect(r.sent).toHaveLength(1);
    expect(r.sent[0]!.opts.from).toBe("agent");
    expect(r.sent[0]!.text).toBe("Your focus ran its time. While you were in focus: 1 message (from api-claude), below.");
    expect(r.sent[0]!.opts.more![0]).toMatchObject({ text: "Commit what you have.", info: { from: expect.objectContaining({ session: lead.id }) } });
  });

  test("past_focus is a leader's: to a session the caller does not lead it is refused", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    const a = await r.call(lead, "send_message", { to: "web-codex", text: "status?", past_focus: true });
    expect(a.isError).toBe(true);
    expect(a.text).toContain("past_focus is for a session you lead, and you do not lead web-codex");
    expect(r.sent).toHaveLength(0);
    const b = await r.call(lead, "send_message", { to: "web-codex", text: "status?", past_focus: "yes" });
    expect(b).toEqual({ text: "past_focus is true or false.", isError: true });
  });

  test("from a session that leads no one, or to one it does not lead, goes as ever, in the envelope", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const other = withPid(sess("claude", "C:/code/docs"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, other, web] });
    r.leaders.set(lead.id, [other.id]);
    await r.call(other, "send_message", { to: "web-codex", text: "the schema is merged" });
    expect(r.sent.at(-1)!.opts).toMatchObject({ from: "agent", agent: { from: { session: other.id } } });
    const a = await r.call(lead, "send_message", { to: "web-codex", text: "and the docs" });
    expect(r.sent.at(-1)!.opts.from).toBe("agent");
    expect(a.text).not.toContain("You lead");
    expect(r.reports.list()).toEqual([]);
  });

  test("to a led session that cannot take the user's words goes as another agent's, and the leader is told why", async () => {
    const lead = withPid(sess("codex", "C:/code/api"));
    const windowed = sess("claude", "C:/code/win", { native: { id: "n", transport: "pipe" } });
    const r = routerRig({ local: [lead, windowed] });
    r.leaders.set(lead.id, "all");
    const a = await r.call(lead, "send_message", { to: "win-claude", text: "status?" });
    expect(r.sent.at(-1)!.opts.from).toBe("agent");
    expect(a.text).toContain("You lead win-claude, but this went as another agent's message");
    expect(a.text).toContain("outside a Cophyla terminal");
  });

  test("to a led session on another machine is forwarded as lead; one with an older Cophyla as an agent's, with why", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("claude", "C:/code/web", { node: LAPTOP });
    const old = sess("codex", "C:/code/old", { node: OLD });
    const r = routerRig({ local: [lead], mirror: [web, old], nodes: [nodeRow(LAPTOP, "Laptop"), nodeRow(OLD, "Studio", {}, {})], linked: new Set([LAPTOP, OLD]) });
    r.leaders.set(lead.id, "all");
    const a = await r.call(lead, "send_message", { to: "web-claude", text: "go on" });
    expect(a.text).toContain("as your user's own words");
    expect(r.forwarded.at(-1)).toEqual({ node: LAPTOP, method: "session.send", params: { id: web.id, text: "go on", as: "lead", lead: { by: expect.objectContaining({ session: lead.id }) } } });
    const b = await r.call(lead, "send_message", { to: "old-codex", text: "go on too" });
    expect(r.forwarded.at(-1)!.params).toMatchObject({ id: old.id, as: "agent" });
    expect(b.text).toContain("Studio runs an older Cophyla");
  });

  test("to a teammate's agent is never the user's words", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const got: string[] = [];
    const teammates: AgentTeammates = { listing: async () => [], names: (to) => to.startsWith("bob/"), send: async (_c, _m, p) => (got.push(p.to), { status: "sent", id: "pmsg_01ARZ3NDEKTSV4RRFFQ69G5FD1", teammate: "tm_01ARZ3NDEKTSV4RRFFQ69G5TM1", alias: p.to }), fileTarget: () => { throw new Error("no files here"); } };
    const r = routerRig({ local: [lead], teammates });
    r.leaders.set(lead.id, "all");
    const a = await r.call(lead, "send_message", { to: "bob/web", text: "hello" });
    expect(got).toEqual(["bob/web"]);
    expect(a.text).not.toContain("your user's own words");
    expect(r.sent).toEqual([]);
  });

  test("that starts with ! is refused before anything is sent or counted; one that starts with / goes, as the user's slash command", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    r.leaders.set(lead.id, [web.id]);
    const bang = await r.call(lead, "send_message", { to: "web-codex", text: "\n  !git push --force" });
    expect(bang).toEqual({ text: expect.stringContaining("Not sent: a leader's message may not start with !"), isError: true });
    expect(bang.text).toContain("shell command");
    expect(r.sent).toEqual([]);
    // the same text sent plainly is not taken for a duplicate of what was refused
    expect((await r.call(lead, "send_message", { to: "web-codex", text: "push when green" })).isError).toBeUndefined();
    const slash = await r.call(lead, "send_message", { to: "web-codex", text: "/compact" });
    expect(slash.isError).toBeUndefined();
    expect(slash.text).toContain("as your user's own words");
    expect(r.sent.at(-1)).toMatchObject({ id: web.id, text: "/compact", opts: { from: "lead" } });
  });

  test("list_agents marks the sessions the caller leads, with the ask open in each", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web", { status: "needs_permission", ask: "ask_01ARZ3NDEKTSV4RRFFQ69G5FB7" });
    const docs = sess("claude", "C:/code/docs");
    const r = routerRig({ local: [lead, web, docs] });
    r.leaders.set(lead.id, [web.id]);
    const rows = await r.router.list(lead);
    expect(rows.find((x) => x.session === web.id)).toMatchObject({ led: true, ask: "ask_01ARZ3NDEKTSV4RRFFQ69G5FB7" });
    expect(rows.find((x) => x.session === docs.id)?.led).toBeUndefined();
    const text = (await r.call(lead, "list_agents", {})).text;
    expect(text).toContain("web-codex: Codex on Desk, in web, needs permission, led by you, asking (ask_01ARZ3NDEKTSV4RRFFQ69G5FB7)");
    expect(text).toContain("reach it as your user's own words");
    expect((await r.call(withPid(docs), "list_agents", {})).text).not.toContain("led by you");
  });
});

// --- answer_ask --------------------------------------------------------------------------------

describe("answer_ask", () => {
  const options = [
    { id: "allow", label: "Allow" },
    { id: "deny", label: "Deny" },
  ];

  test("answers an ask of a session the caller leads as the user, here or where the ask is", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const far = sess("claude", "C:/code/far", { node: LAPTOP });
    const r = routerRig({ local: [lead, web], mirror: [far], nodes: [nodeRow(LAPTOP, "Laptop")], linked: new Set([LAPTOP]) });
    r.leaders.set(lead.id, "all");
    const ask = r.asks.open({ type: "permission", source: { kind: "harness", session: web.id }, title: "Run npm test?", options, answerableBy: ["user", "brain"] }, 1, DESK);
    const a = await r.call(lead, "answer_ask", { ask: ask.id, option: "allow" });
    expect(a).toEqual({ text: `Answered ${ask.id} in web-codex as your user: Allow.` });
    expect(r.asks.get(ask.id)).toMatchObject({ status: "answered", answer: { option: "allow", by: { kind: "harness", session: lead.id } } });
    expect(r.store.audit.list({ limit: 10 }).some((e) => e.action === "agent.answer" && e.target === ask.id)).toBe(true);
    // one on another machine is answered there, as the brain's answers are
    const away = { ...ask, id: "ask_01ARZ3NDEKTSV4RRFFQ69G5FC1", node: LAPTOP, source: { kind: "harness" as const, session: far.id }, status: "open" as const };
    delete (away as { answer?: unknown }).answer;
    r.mirrorAsks.set(away.id, away);
    expect((await r.call(lead, "answer_ask", { ask: away.id, option: "deny" })).isError).toBeUndefined();
    expect(r.forwarded.at(-1)).toEqual({ node: LAPTOP, method: "ask.answer", params: { id: away.id, option: "deny" } });
  });

  test("is refused unless the caller leads the session, the ask is its harness's, open, and one the user answers", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const other = withPid(sess("claude", "C:/code/docs"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, other, web] });
    r.leaders.set(lead.id, [web.id]);
    const harness = r.asks.open({ type: "permission", source: { kind: "harness", session: web.id }, title: "Run npm test?", options, answerableBy: ["user"] }, 1, DESK);
    expect(await r.call(other, "answer_ask", { ask: harness.id, option: "allow" })).toEqual({ text: "Not answered: you do not lead web-codex, so its asks are your user's alone.", isError: true });
    const gateAsk = r.asks.open({ type: "permission", source: { kind: "gate", action: "session.spawn", principal: { kind: "brain" } }, title: "Start?", options, answerableBy: ["user"] }, 1, DESK);
    expect((await r.call(lead, "answer_ask", { ask: gateAsk.id, option: "allow" })).text).toContain("not an agent session's ask");
    const brainOnly = r.asks.open({ type: "permission", source: { kind: "harness", session: web.id }, title: "x", options, answerableBy: ["brain"] }, 1, DESK);
    expect((await r.call(lead, "answer_ask", { ask: brainOnly.id, option: "allow" })).text).toContain("not one your user answers");
    expect((await r.call(lead, "answer_ask", { ask: harness.id, option: "maybe" })).text).toContain("has no option maybe: its options are allow (Allow), deny (Deny)");
    expect((await r.call(lead, "answer_ask", { ask: "ask_01ARZ3NDEKTSV4RRFFQ69G5FC9", option: "allow" })).text).toContain("no ask ask_01ARZ3NDEKTSV4RRFFQ69G5FC9");
    expect((await r.call(lead, "answer_ask", { ask: "nope", option: "allow" })).text).toContain("answer_ask needs ask");
    r.asks.answer(harness.id, { option: "deny" }, { kind: "user", client: "cli_01ARZ3NDEKTSV4RRFFQ69G5FB7" });
    expect((await r.call(lead, "answer_ask", { ask: harness.id, option: "allow" })).text).toContain("is answered already");
    expect(r.asks.get(harness.id)!.answer!.option).toBe("deny");
  });

  test("from a secondary's leader comes up the link, checked against the node that asked", async () => {
    const lead = sess("claude", "C:/code/api", { node: LAPTOP });
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [web], mirror: [lead], nodes: [nodeRow(LAPTOP, "Laptop")], linked: new Set([LAPTOP]), grants: { grt_1: { scopes: [], messages: "send" } } });
    r.leaders.set(lead.id, "all");
    const ask = r.asks.open({ type: "permission", source: { kind: "harness", session: web.id }, title: "Run npm test?", options, answerableBy: ["user"] }, 1, DESK);
    const answered = await r.router.upwardRequest({ id: LAPTOP, grant: "grt_1" }, "agent.answer", { caller: lead.id, ask: ask.id, option: "allow" });
    expect(answered).toEqual({ text: `Answered ${ask.id} in web-codex as your user: Allow.` });
    await expect(r.router.upwardRequest({ id: OLD, grant: "grt_1" }, "agent.answer", { caller: lead.id, ask: ask.id, option: "allow" })).rejects.toMatchObject({ code: "denied" });
  });
});

// --- reports -------------------------------------------------------------------------------------

describe("what a led session does next", () => {
  async function sentTo(r: ReturnType<typeof routerRig>, lead: Session, web: Session, text = "Run the tests.") {
    r.leaders.set(lead.id, [web.id]);
    await r.call(lead, "send_message", { to: "web-codex", text });
    const ref = r.reports.list()[0]!.refs.at(-1)!;
    const before = r.sent.length;
    return { ref, before, toLeader: () => r.sent.slice(before).filter((x) => x.id === lead.id) };
  }

  test("its last words reach the leader in its envelope once it settles after the message landed, and the watch closes", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    const { ref, toLeader } = await sentTo(r, lead, web);
    // an idle before the message landed is no settle
    r.event(web.id, "status", { status: "idle", lastAssistantMessage: "earlier work" });
    await sleep(60);
    expect(toLeader()).toEqual([]);
    r.event(web.id, "user_turn", { text: "Run the tests.", source: "lead", ref });
    r.event(web.id, "status", { status: "busy" });
    r.event(web.id, "status", { status: "idle", lastAssistantMessage: "14 passed, 0 failed." });
    // a second idle with no words keeps the first one's
    r.event(web.id, "status", { status: "idle" });
    await waitFor(() => toLeader().length > 0, 2000);
    const told = toLeader();
    expect(told).toHaveLength(1);
    expect(told[0]!.text).toBe("14 passed, 0 failed.");
    expect(told[0]!.opts).toMatchObject({ from: "agent", agent: { from: { session: web.id, alias: "web-codex" } } });
    expect((told[0]!.opts.agent as { replyTo?: string }).replyTo).toMatch(/^pmsg_/);
    expect(r.reports.list()).toEqual([]);
  });

  test("a busy period after an idle means it went on: only the idle that holds is heard", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    const { ref, toLeader } = await sentTo(r, lead, web);
    r.event(web.id, "notification", { type: "message", ref, state: "delivered" });
    r.event(web.id, "status", { status: "idle", lastAssistantMessage: "halfway" });
    r.event(web.id, "status", { status: "busy" });
    await sleep(80);
    expect(toLeader()).toEqual([]);
    // waiting on its own shells is no settle either
    r.event(web.id, "status", { status: "idle", waiting: { on: "shell" } });
    await sleep(80);
    expect(toLeader()).toEqual([]);
    r.event(web.id, "status", { status: "idle", lastAssistantMessage: "all done" });
    await waitFor(() => toLeader().length > 0, 2000);
    await sleep(60);
    expect(toLeader().map((x) => x.text)).toEqual(["all done"]);
  });

  test("an ask it raises reaches the leader as a notice with its id and options, once", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    const { toLeader } = await sentTo(r, lead, web);
    const ask = r.asks.open({ type: "permission", source: { kind: "harness", session: web.id }, title: "Run npm test?", detail: "npm test -- --watch=false", options: [{ id: "allow", label: "Allow" }, { id: "deny", label: "Deny" }], answerableBy: ["user", "brain"] }, 1, DESK);
    await waitFor(() => toLeader().length > 0, 2000);
    r.bus.emit("ask.state", ask);
    await sleep(30);
    const told = toLeader();
    expect(told).toHaveLength(1);
    expect(told[0]!.text).toBe(askNotice("web-codex", ask));
    expect(told[0]!.text).toContain(`answer_ask (ask ${ask.id})`);
    expect(told[0]!.text).toContain("allow (Allow), deny (Deny)");
    // a notice from cophyla: no sender
    expect((told[0]!.opts.agent as { from?: unknown }).from).toBeUndefined();
  });

  test("a message withdrawn is told as not delivered; the session's end is told; the leader's end drops its watches", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    const first = await sentTo(r, lead, web);
    r.event(web.id, "notification", { type: "message", ref: first.ref, state: "withdrawn", message: "the session's prompt was never free to type into" });
    await waitFor(() => first.toLeader().length > 0, 2000);
    expect(first.toLeader()[0]!.text).toMatch(/^Your message pmsg_\w+ to web-codex was not delivered: the session's prompt was never free to type into\.$/);
    expect(r.reports.list()).toEqual([]);
    const second = await sentTo(r, lead, web, "Try again.");
    r.bus.emit("session.state", { ...web, status: "ended", endedAt: 9 });
    await waitFor(() => second.toLeader().length > 0, 2000);
    expect(second.toLeader()[0]!.text).toBe("web-codex ended.");
    expect(r.reports.list()).toEqual([]);
    await sentTo(r, lead, web, "Once more.");
    r.bus.emit("session.state", { ...lead, status: "ended", endedAt: 10 });
    expect(r.reports.list()).toEqual([]);
  });

  test("what the session does before its send is answered is heard once the ref is known", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    r.leaders.set(lead.id, [web.id]);
    const going = r.reports.begin(lead.id, web.id);
    r.event(web.id, "user_turn", { text: "go", source: "lead", ref: "cophylad-early" });
    r.event(web.id, "assistant_text", { text: "On it. Done." });
    r.event(web.id, "status", { status: "idle", stopReason: "end_turn" });
    await sleep(60);
    expect(r.sent).toEqual([]);
    going.sent("cophylad-early", "pmsg_01ARZ3NDEKTSV4RRFFQ69G5FD1");
    await waitFor(() => r.sent.length > 0, 2000);
    // a harness whose idle says no words: the last text it wrote
    expect(r.sent[0]).toMatchObject({ id: lead.id, text: "On it. Done.", opts: { agent: { from: { session: web.id }, replyTo: "pmsg_01ARZ3NDEKTSV4RRFFQ69G5FD1" } } });
    // a send that fails leaves no watch behind
    r.reports.begin(lead.id, web.id).failed();
    expect(r.reports.list()).toEqual([]);
  });

  test("a leader the user stops leading hears no more of it", async () => {
    const lead = withPid(sess("claude", "C:/code/api"));
    const web = sess("codex", "C:/code/web");
    const r = routerRig({ local: [lead, web] });
    await sentTo(r, lead, web);
    r.leaders.remove(lead.id);
    expect(r.reports.list()).toEqual([]);
  });
});


// --- leaders of folders --------------------------------------------------------------------------

function ws(name: string, path: string, node = DESK): Workspace {
  return { id: newId("workspace"), node, path, name, origin: "discovered", tags: [], lastActivity: 0 };
}

describe("a leader of a folder", () => {
  test("leads every session of the user's working in it, now and later, as the client set it; never the chat, an unknown folder or a lent one", () => {
    const api = ws("api", "C:/code/api");
    const web = ws("web", "C:/code/web");
    const shared = ws("shared", "C:/them/shared", LENT);
    const lead = sess("claude", "C:/code/api", { workspace: api.id });
    const inApi = sess("codex", "C:/code/api/src", { workspace: api.id });
    const inWeb = sess("claude", "C:/code/web", { workspace: web.id });
    const sessions = [lead, inApi, inWeb];
    const r = leadersRig({ sessions, workspaces: [api, web, shared], nodes: [nodeRow(LENT, "Bob's laptop", { hands: true, scope: { kind: "workspaces", paths: ["C:/them/shared"] } })] });
    const methods = leaderMethods({ leaders: () => r.leaders }) as Record<string, { handler: (p: unknown) => unknown }>;
    const made = methods["lead.set"]!.handler({ speaker: lead.id, targets: [], workspaces: [api.id] }) as { leader: Leader };
    expect(made.leader).toMatchObject({ speaker: lead.id, targets: [], workspaces: [api.id] });
    expect(r.states.at(-1)![0]!.workspaces).toEqual([api.id]);
    expect(r.leaders.folders(lead.id)).toEqual([api.id]);
    expect(r.leaders.leads(lead.id, inApi.id)).toBe(true);
    expect(r.leaders.inFolder(lead.id, inApi.id)).toBe(true);
    expect(r.leaders.leads(lead.id, inWeb.id)).toBe(false);
    // never itself, though it works there too
    expect(r.leaders.leads(lead.id, lead.id)).toBe(false);
    expect(r.leaders.inFolder(lead.id, lead.id)).toBe(false);
    // one that comes later is led as it starts
    const later = sess("claude", "C:/code/api", { workspace: api.id });
    sessions.push(later);
    expect(r.leaders.leadersOf(later.id)).toEqual([lead.id]);
    // a session named and a folder together; the named one is led, not in the folder
    r.leaders.set(lead.id, [inWeb.id], [api.id]);
    expect(r.leaders.leads(lead.id, inWeb.id)).toBe(true);
    expect(r.leaders.inFolder(lead.id, inWeb.id)).toBe(false);
    // the refusals
    expect(failure(() => r.leaders.set("chat", "all", [api.id]))).toMatchObject({ code: "invalid", message: expect.stringContaining("not a folder") });
    expect(failure(() => r.leaders.set(lead.id, [], ["ws_01ARZ3NDEKTSV4RRFFQ69G5FC9"]))).toMatchObject({ code: "invalid", message: expect.stringContaining("no folder") });
    expect(failure(() => r.leaders.set(lead.id, [], [shared.id]))).toMatchObject({ code: "invalid", message: expect.stringContaining("lent to another person's cluster") });
    expect(failure(() => r.leaders.set(lead.id, []))).toMatchObject({ code: "invalid", message: expect.stringContaining("or a folder") });
    // set again without folders: it leads none
    r.leaders.set(lead.id, [inWeb.id]);
    expect(r.leaders.folders(lead.id)).toEqual([]);
    expect(r.leaders.get(lead.id)).toEqual({ speaker: lead.id, targets: [inWeb.id], since: made.leader.since });
  });

  test("keeps its folders when the sessions it named went a week ago", () => {
    const api = ws("api", "C:/code/api");
    let now = 10_000;
    const lead = sess("claude", "C:/code/api", { workspace: api.id });
    const gone = sess("codex", "C:/code/web", { status: "ended", endedAt: 9_000 });
    const sessions = [lead, sess("codex", "C:/code/x")];
    const r = leadersRig({ sessions, workspaces: [api], now: () => now });
    sessions.push({ ...gone, status: "idle" });
    r.leaders.set(lead.id, [gone.id], [api.id]);
    sessions.pop();
    r.leaders.sweep();
    now += PRUNE_MS + 1;
    r.leaders.sweep();
    expect(r.leaders.get(lead.id)).toMatchObject({ targets: [], workspaces: [api.id] });
  });

  test("starts an agent there with spawn_agent: its own kind, the prompt as its first message, gated as agent.spawn, led and watched", async () => {
    const api = ws("api", "C:/code/api");
    const lead = withPid(sess("claude", "C:/code/api", { workspace: api.id }));
    const r = routerRig({ local: [lead], workspaces: [api] });
    // not a leader of a folder yet
    const refused = await r.call(lead, "spawn_agent", { prompt: "Write the tests." });
    expect(refused).toEqual({ text: "Not started: you lead no folder: your user makes you the leader of one from Lead in Cophyla, and only then do you start agents.", isError: true });
    expect(r.spawned).toEqual([]);
    r.leaders.set(lead.id, [], [api.id]);
    const a = await r.call(lead, "spawn_agent", { prompt: "Write the tests for the login page." });
    expect(a.isError).toBeUndefined();
    expect(r.spawned).toEqual([{ harness: "claude", workspace: api.id, prompt: "Write the tests for the login page.", session: expect.stringMatching(/^sess_/) }]);
    const started = r.spawned[0]!.session;
    expect(a.text).toMatch(/^Started api-claude\S*, a Claude Code agent, in api on Desk, with your prompt as its first message \(pmsg_\w+\)\. You lead it/);
    const row = r.store.audit.list({ limit: 10 }).find((e) => e.action === "agent.spawn")!;
    expect(row.principal).toEqual({ kind: "harness", session: lead.id });
    expect(row.target).toBe(api.id);
    expect(row.args).toMatchObject({ folder: "api", harness: "claude", prompt: "Write the tests for the login page." });
    expect(r.leaders.leads(lead.id, started)).toBe(true);
    expect(r.reports.list()).toEqual([{ leader: lead.id, target: started, refs: [expect.stringMatching(/^spawn:pmsg_/)] }]);
    // its last words reach the leader once it settles, answering the start
    const before = r.sent.length;
    r.event(started, "status", { status: "idle", lastAssistantMessage: "Wrote 6 tests; all pass." });
    await waitFor(() => r.sent.slice(before).some((x) => x.id === lead.id), 2000);
    const told = r.sent.slice(before).find((x) => x.id === lead.id)!;
    expect(told.text).toBe("Wrote 6 tests; all pass.");
    expect(told.opts).toMatchObject({ from: "agent", agent: { from: { session: started }, replyTo: expect.stringMatching(/^pmsg_/) } });
    expect(r.reports.list()).toEqual([]);
    // list_agents says which folders it leads
    const listed = await r.call(lead, "list_agents", {});
    expect(listed.text).toContain("Folders you lead: every agent of your user's working in one is led by you, now and later.");
    expect(listed.text).toContain("- api (on Desk)");
  });

  test("names the folder when it leads several, takes the kind and mode asked, and refuses what does not fit", async () => {
    const api = ws("api", "C:/code/api");
    const web = ws("web", "C:/code/web", LAPTOP);
    const lead = withPid(sess("claude", "C:/code/api", { workspace: api.id }));
    const r = routerRig({ local: [lead], workspaces: [api, web], nodes: [nodeRow(LAPTOP, "Laptop")], linked: new Set([LAPTOP]), bypass: { [lead.id]: true }, toml: '[gate.policy.harness]\nexec = "ask"\n' });
    r.leaders.set(lead.id, [], [api.id, web.id]);
    expect(await r.call(lead, "spawn_agent", { prompt: "x" })).toEqual({ text: "Not started: you lead 2 folders: name one in folder (api, web).", isError: true });
    expect(await r.call(lead, "spawn_agent", { prompt: "x", folder: "docs" })).toEqual({ text: "Not started: you do not lead a folder docs: the ones you lead are api, web.", isError: true });
    expect((await r.call(lead, "spawn_agent", { prompt: "x", harness: "codex", mode: "plan" })).text).toBe("Not started: a Codex agent starts in default or bypassPermissions mode.");
    expect((await r.call(lead, "spawn_agent", { prompt: "  " })).text).toContain("spawn_agent needs prompt");
    expect((await r.call(lead, "spawn_agent", { prompt: "x", harness: "muse" })).text).toContain("harness is claude or codex");
    const a = await r.call(lead, "spawn_agent", { prompt: "Fix the build.", folder: "WEB", harness: "codex", mode: "bypassPermissions" });
    expect(a.text).toMatch(/^Started web-codex\S*, a Codex agent, in web on Laptop in bypass permissions mode/);
    expect(r.spawned.at(-1)).toMatchObject({ harness: "codex", workspace: web.id, mode: "bypassPermissions" });
    // a leader that runs without prompts starts one that asks nothing, as built in, where the user's policy asks
    expect(r.store.audit.list({ limit: 10 }).find((e) => e.action === "agent.spawn")!.decision).toBe("allow");
    expect(r.asks.listOpen()).toEqual([]);
    // a folder on a machine that is offline
    const offline = routerRig({ local: [lead], workspaces: [api, web], nodes: [nodeRow(LAPTOP, "Laptop")] });
    offline.leaders.set(lead.id, [], [web.id]);
    expect(await offline.call(lead, "spawn_agent", { prompt: "x" })).toEqual({ text: "Not started: Laptop is offline.", isError: true });
  });

  test("a start that asks nothing, from a leader that asks itself, falls to the class: an ask where the user's policy asks", async () => {
    const api = ws("api", "C:/code/api");
    const lead = withPid(sess("claude", "C:/code/api", { workspace: api.id }));
    const r = routerRig({ local: [lead], workspaces: [api], toml: '[gate.policy.harness]\nexec = "ask"\n', toolWaitMs: 50 });
    r.leaders.set(lead.id, [], [api.id]);
    // asking before each edit is the leader's own to start, as built in
    expect((await r.call(lead, "spawn_agent", { prompt: "Read the code." })).text).toMatch(/^Started /);
    const a = await r.call(lead, "spawn_agent", { prompt: "Rewrite it all.", mode: "bypassPermissions" });
    expect(a.text).toBe("Starting a Claude Code agent in api on Desk takes a while: you are told when it is up, or why it is not.");
    const ask = r.asks.listOpen()[0]!;
    expect(ask.title).toBe("Let api-claude start a Claude Code agent in api in bypass permissions mode?");
    expect(r.spawned).toHaveLength(1);
    const before = r.sent.length;
    r.asks.answer(ask.id, { option: "allow" }, { kind: "user", client: "cli_01ARZ3NDEKTSV4RRFFQ69G5FB7" });
    await waitFor(() => r.sent.slice(before).some((x) => x.id === lead.id), 2000);
    expect(r.spawned).toHaveLength(2);
    expect(r.sent.slice(before).find((x) => x.id === lead.id)!.text).toMatch(/^Started .* in bypass permissions mode/);
  });

  test("ends an agent working there with close_agent, gated as agent.close; never one outside, nor itself", async () => {
    const api = ws("api", "C:/code/api");
    const web = ws("web", "C:/code/web");
    const lead = withPid(sess("claude", "C:/code/api", { workspace: api.id }));
    const worker = sess("codex", "C:/code/api", { workspace: api.id });
    const other = sess("codex", "C:/code/web", { workspace: web.id });
    const r = routerRig({ local: [lead, worker, other], workspaces: [api, web] });
    // not a leader of a folder: refused, though it leads the session by name
    r.leaders.set(lead.id, [worker.id]);
    expect(await r.call(lead, "close_agent", { to: "api-codex" })).toEqual({ text: "Not closed: api-codex does not work in a folder you lead, so it is your user's to end.", isError: true });
    r.leaders.set(lead.id, "all", [api.id]);
    expect(await r.call(lead, "close_agent", { to: "web-codex" })).toEqual({ text: "Not closed: web-codex does not work in a folder you lead, so it is your user's to end.", isError: true });
    expect((await r.call(lead, "close_agent", { to: "api-claude" })).text).toContain("that is this session");
    expect((await r.call(lead, "close_agent", { to: "nobody" })).isError).toBe(true);
    expect(r.stopped).toEqual([]);
    expect(await r.call(lead, "close_agent", { to: "api-codex" })).toEqual({ text: "Closed api-codex. Its conversation is kept: your user can reopen it." });
    expect(r.stopped).toEqual([worker.id]);
    const row = r.store.audit.list({ limit: 10 }).find((e) => e.action === "agent.close")!;
    expect(row.principal).toEqual({ kind: "harness", session: lead.id });
    expect(row.target).toBe(worker.id);
  });

  test("from a secondary's session comes up the link as lead.tool, checked against the node that asked", async () => {
    const api = ws("api", "C:/code/api");
    const lead = sess("claude", "C:/code/api", { node: LAPTOP, workspace: api.id });
    const r = routerRig({ local: [], mirror: [lead], workspaces: [api], nodes: [nodeRow(LAPTOP, "Laptop")], linked: new Set([LAPTOP]), grants: { grt_1: { scopes: [], messages: "send" }, grt_2: { scopes: [], messages: "reply" } } });
    r.leaders.set(lead.id, [], [api.id]);
    const a = (await r.router.upwardRequest({ id: LAPTOP, grant: "grt_1" }, "lead.tool", { caller: lead.id, mode: "prompting", tool: "spawn_agent", args: { prompt: "Go." } })) as { text: string };
    expect(a.text).toMatch(/^Started /);
    expect(r.spawned).toHaveLength(1);
    // a machine whose access lets its sessions start no conversation starts no agent
    expect(await r.router.upwardRequest({ id: LAPTOP, grant: "grt_2" }, "lead.tool", { caller: lead.id, mode: "prompting", tool: "spawn_agent", args: { prompt: "Go." } })).toMatchObject({ isError: true, text: expect.stringContaining("start no conversations") });
    await expect(r.router.upwardRequest({ id: OLD, grant: "grt_1" }, "lead.tool", { caller: lead.id, mode: "prompting", tool: "spawn_agent", args: { prompt: "Go." } })).rejects.toMatchObject({ code: "denied" });
  });
});
