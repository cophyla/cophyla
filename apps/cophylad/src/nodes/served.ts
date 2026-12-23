// What a node serves the primary: the slice of the capability table a forwarded request
// may reach, run through this node's gate as principal `{kind: node}` with the link as the
// session key, so each machine enforces its own policy and keeps its own audit row. A
// request held on an ask reports `pending` up the link; `cancel` is served first, before
// the table; `metrics.subscribe`, `metrics.unsubscribe` and `metrics.history` (client
// methods, not capability ones) are served here too, so the primary's clients can watch
// this node, `remote.invite`, `remote.revoke`, `remote.enable` and `remote.disable` likewise,
// so they can hand out and take back access to this desktop and switch its sharing (a lent
// machine's too, hands or sharing some folders alone, unless its owner keeps its desktop with
// `[remote] lend = false`), and `remote.door`, its sign-in door (a hands
// node's is its owner's to switch too, on the machine), `profile.update`, so they can set this node's profiles,
// `direct.enable` and `direct.disable`, so they can switch this node's direct connections,
// `agents.accept`, so they can let agents' messages into its bypass sessions (not a lent
// machine's),
// `session.files`, `session.git` and `session.file`, so their explorer shows this node's
// sessions' files and their viewer a file's text, the terminal requests, so they see,
// open, start and pick a folder for this node's terminals (terminals.ts), as `link:<client>`,
// `node.rename`, so they name this machine (not a guest's or a confined one's: its name
// is its owner's), the transfer requests, so they send files here and see them come (not
// to a hands node), and `ports.list`, so their Web pages show what listens here (not a lent
// machine's).
//
// On a node whose owner shared some folders alone (`confine.ts`) this is where the primary's
// requests are checked: a session, a workspace or a path outside is refused, and so is the
// state of a repository whose root is above them; the lists and the searches answer what is
// inside, and the audit row keeps that answer; editable and network tools, the desktop (when
// its owner keeps it), this node's profiles and its terminals are refused, and so is a start in a mode looser than
// asking before each edit, a profile's launch being the owner's. An ask this node does not
// hold, or one about something outside, is `not_found`. On a node that answers its asks
// itself (`--answer-here`), the primary answers none of them. On a machine whose owner let
// its primary work there unasked at the join (the default; `--ask` keeps the asks), what
// `[gate.policy.node]` would ask is allowed; a workspace node never lets its primary in so.

import { capabilityRequests, ClientId, clientRequests, RpcError } from "@cophyla/protocol";
import type { Ask, CapabilityParams, CapabilityRequestName, CapabilityResult, FileText, FolderPick, Hit, LaunchMode, ListeningPort, MetricsSample, Principal, RiskClass, RpcId, Session, SessionScope, ToolDefinition, ToolSource, Workspace } from "@cophyla/protocol";
import type { Confinement } from "./confine.ts";
import type { ToolConfinement } from "../tools/index.ts";
import { brainMethods, sendOptions, spawnLoosens, spawnRequest } from "../brain-link/methods.ts";
import type { BrainMethodContext, BrainMethodDeps, BrainMethodTable } from "../brain-link/methods.ts";
import type { Gate, GateContext, GateRequest, RunOptions } from "../gate/index.ts";
import type { Logger } from "../log.ts";
import type { Metrics } from "../metrics/index.ts";
import type { SpendLedger } from "../usage/ledger.ts";
import type { Remote } from "../remote/index.ts";
import { doorAsk, revokeAsk, shareAsk, updatePatch } from "../api/methods.ts";
import type { DoorSwitch } from "../api/methods.ts";
import type { Profiles } from "../sessions/profiles.ts";
import { checkScope } from "../sessions/scope.ts";
import type { ScopeHost } from "../sessions/scope.ts";
import { fileSummary, listingSummary } from "../sessions/files.ts";
import type { FilesResult, SessionFiles } from "../sessions/files.ts";
import type { Direct } from "../direct/index.ts";
import { findRepo } from "../workspaces/index.ts";
import { terminalSpawnAsk } from "../api/methods.ts";
import { folderSummary } from "../sessions/tether/folders.ts";
import { linkViewer, terminalsRefused } from "./terminals.ts";
import type { NodeTerminals } from "./terminals.ts";
import type { AgentMessages } from "../agentmsg/index.ts";
import type { Transfers } from "../transfers/index.ts";
import { transferAsk } from "../transfers/methods.ts";

/** The capability requests a node answers for its primary. */
export const NODE_SERVED: readonly CapabilityRequestName[] = [
  "node.list",
  "profile.list",
  "profile.limits",
  "session.list",
  "session.history",
  "session.send",
  "session.spawn",
  "session.stop",
  "session.mode",
  "session.models",
  "session.setModel",
  "session.dialogPress",
  "session.closed",
  "session.reopen",
  "terminal.prompt",
  "ask.answer",
  "annotate",
  "workspace.list",
  "workspace.put",
  "event.list",
  "event.history",
  "tool.list",
  "tool.run",
  "recall",
  "metrics.query",
  "remote.pair",
  "remote.screenshot",
];

/** The client-protocol metrics requests a node serves over the link, on top of the capability slice. */
export const NODE_SERVED_METRICS = ["metrics.subscribe", "metrics.unsubscribe", "metrics.history"] as const;
/** And where this node's sessions spent, from its spend ledger, for the primary's Usage page. */
export const NODE_SERVED_USAGE = ["usage.report"] as const;
/** The client-protocol remote requests a node serves the same way: an invite from, and a revoke on, this desktop's host, its sharing switched, and its sign-in door. */
export const NODE_SERVED_REMOTE = ["remote.invite", "remote.revoke", "remote.enable", "remote.disable", "remote.door"] as const;
/** And what the user sets on this node's profiles from an app on the primary. */
export const NODE_SERVED_PROFILES = ["profile.update"] as const;
/** And the name the user gives this machine from an app on the primary. */
export const NODE_SERVED_NAME = ["node.rename"] as const;
/** And which of this machine's sessions it connects to, read and set from an app on the primary. */
export const NODE_SERVED_SCOPE = ["session.scope", "session.setScope"] as const;

/** The direct connections' switch, served for the primary's clients. */
export const NODE_SERVED_DIRECT = ["direct.enable", "direct.disable"] as const;

/** The switch that lets agents' messages into this node's Claude sessions that run without prompts. */
export const NODE_SERVED_AGENTS = ["agents.accept"] as const;

/** A session's folders, repository and files, for the explorer and the viewer of a view on the primary. */
export const NODE_SERVED_FILES = ["session.files", "session.git", "session.file"] as const;

/** This node's terminals, for the primary's clients: the rows, a shell started, one opened, closed or read under, a folder listed for the picker. */
export const NODE_SERVED_TERMINALS = ["terminal.list", "terminal.spawn", "terminal.open", "terminal.close", "terminal.file", "terminal.folders"] as const;

/** The transfers this node receives, for the primary's clients and its agents' `send_file`: one started here, stopped, tried again, forgotten, listed. */
export const NODE_SERVED_TRANSFERS = ["transfer.start", "transfer.cancel", "transfer.retry", "transfer.dismiss", "transfer.list"] as const;

/** What listens on this machine, for the Web pages of the primary's clients. */
export const NODE_SERVED_PORTS = ["ports.list"] as const;

/**
 * The served table: `brainMethods` narrowed to the allowlist, with `ui.say` and its kin never
 * reachable. `ask.answer` answers as the primary node, not as the brain: the primary already
 * checked who may answer, and the answer is recorded as coming through it. A session started
 * for a primary this node's owner let work here unasked (`trusted`) has its folder trust
 * dialog answered here, so nothing waits on someone at this machine.
 */
export function nodeServedTable(deps: BrainMethodDeps, primaryId: string, opts: { confine?: () => ToolConfinement | undefined; agents?: () => Pick<AgentMessages, "deliverHere"> | undefined; trusted?: () => boolean } = {}): BrainMethodTable {
  const all = brainMethods(deps) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const name of NODE_SERVED) if (all[name]) out[name] = all[name];
  if (out["session.spawn"]) {
    const spawn = out["session.spawn"] as BrainMethodTable["session.spawn"];
    out["session.spawn"] = {
      ...spawn,
      handler: async (p: CapabilityParams<"session.spawn">) => {
        const session = await deps.sessions.spawn(spawnRequest(p), { profiles: deps.profiles, ...(opts.trusted?.() ? { trustFolder: true } : {}) });
        return { id: session.id };
      },
    } satisfies BrainMethodTable["session.spawn"];
  }
  // A running session the primary's client moves to another profile is ended first, as the user's
  // own stop ends it, then reopened; the brain's table refuses that, as the brain never does it.
  const reopen = out["session.reopen"] as BrainMethodTable["session.reopen"] | undefined;
  if (reopen) {
    out["session.reopen"] = {
      ...reopen,
      ask: (p) => {
        const words = reopen.ask!(p);
        return p.restart ? { ...words, title: words.title.replace(/^Reopen /, "End and reopen ") } : words;
      },
      handler: async (p) => ({
        id: (await deps.sessions.reopen(p.id, { profiles: deps.profiles, ...(p.profile !== undefined ? { profile: p.profile } : {}), ...(p.mode !== undefined ? { mode: p.mode } : {}), ...(p.restart ? { restart: true } : {}) })).id,
      }),
    } satisfies BrainMethodTable["session.reopen"];
  }
  // A session's models, and its model and effort set, for the primary's clients: never the brain's.
  out["session.models"] = { target: (p) => p.id, handler: (p) => deps.sessions.models(p.id) } satisfies BrainMethodTable["session.models"];
  out["session.setModel"] = {
    target: (p) => p.id,
    handler: (p) => deps.sessions.setModel(p.id, { ...(p.model !== undefined ? { model: p.model } : {}), ...(p.effort !== undefined ? { effort: p.effort } : {}) }),
  } satisfies BrainMethodTable["session.setModel"];
  // A tool run for the primary on a confined node reaches its folders alone.
  const run: BrainMethodTable["tool.run"] = {
    target: (p) => p.name,
    risk: (p) => deps.tools.risk(p.name),
    handler: async (p, ctx) => {
      const confine = opts.confine?.();
      return { result: await deps.tools.run(p.name, p.args, { signal: ctx.signal, ...(confine ? { confine } : {}) }) };
    },
  };
  out["tool.run"] = run;
  const answer: BrainMethodTable["ask.answer"] = {
    target: (p) => p.id,
    handler: (p) => {
      const input: { option: string; options?: string[]; text?: string } = { option: p.option };
      if (p.options !== undefined) input.options = p.options;
      if (p.text !== undefined) input.text = p.text;
      deps.asks.answer(p.id, input, { kind: "node", id: primaryId });
      return {};
    },
  };
  out["ask.answer"] = answer;
  // A message forwarded by the primary says whose it is; the brain's own table never asks. An
  // agent's is delivered in its envelope, asked about here when it reaches a session that runs
  // without prompts from one that does not. A leader's goes as the user's words: the primary,
  // which keeps the leaders, says who leads the session.
  const send: BrainMethodTable["session.send"] = {
    target: (p) => p.id,
    handler: async (p, ctx) => {
      if (p.as === "lead") {
        if (!p.lead) throw new RpcError("invalid", "a leader's message says who leads the session");
        const r = await deps.sessions.send(p.id, p.text, { ...sendOptions(p, "brain"), from: "lead", lead: { by: p.lead.by } });
        return { ...r, asUser: true as const };
      }
      if (p.as === "agent") {
        const agents = opts.agents?.();
        if (!agents) throw new RpcError("unavailable", "agent messaging is off on this node");
        if (!p.agent) throw new RpcError("invalid", "an agent's message says who it is from");
        // `more`: what focus held, handed over with it as one, each in its own envelope and asked about as it would be alone
        const { more, ...agent } = p.agent;
        return agents.deliverHere(p.id, p.text, agent, ctx.onPending, more ?? []);
      }
      return deps.sessions.send(p.id, p.text, sendOptions(p, p.as ?? "brain"));
    },
  };
  out["session.send"] = send;
  // So does a stop: the user's may end a session of their own.
  const stop: BrainMethodTable["session.stop"] = {
    target: (p) => p.id,
    handler: async (p) => {
      await deps.sessions.stopSession(p.id, { as: p.as ?? "brain" });
      return {};
    },
  };
  out["session.stop"] = stop;
  return out as BrainMethodTable;
}

export interface ServeDeps {
  gate: Gate;
  table: BrainMethodTable;
  principal: Principal & { kind: "node" };
  /** The link id: the gate's session key for remembered answers. */
  sessionKey: string;
  log: Logger;
  /** Reports a held request up the link. */
  onPending: (id: RpcId, ask: Ask) => void;
  metrics?: Pick<Metrics, "subscribe" | "unsubscribe" | "history">;
  /** The spend ledger `usage.report` is answered from, with this node's id. */
  usage?: { ledger: Pick<SpendLedger, "report">; node: string };
  /** The subscriber id the metrics module delivers this link's samples to. */
  metricsSubscriber: string;
  remote?: Remote;
  /** This machine's sign-in door, for `remote.door`. */
  door?: DoorSwitch;
  /** This node's profiles, for `profile.update`. */
  profiles?: Pick<Profiles, "update">;
  /** This node's scope, for `session.scope` and `session.setScope`. */
  scope?: ScopeHost;
  /** Names this machine, for `node.rename`. */
  rename?: (name: string) => void;
  direct?: Direct;
  /** Agent messaging's switch here, for `agents.accept`. */
  agents?: () => Pick<AgentMessages, "setAccept"> | undefined;
  /** This node's sessions' folders, repositories and files, for `session.files`, `session.git` and `session.file`. */
  files?: Pick<SessionFiles, "list" | "git" | "read"> & Partial<Pick<SessionFiles, "readAt">>;
  /** This node's terminals, once built; none on a workspace node. */
  terminals?: () => NodeTerminals | undefined;
  /** The transfers this node receives, once built. */
  transfers?: () => Transfers | undefined;
  /** This computer's folders, for a picker on the primary's clients: Send to…'s needs no terminal here; with their files for a viewer. */
  folders?: (path: string | undefined, opts?: { files?: boolean }) => Promise<FolderPick>;
  /** What listens on this machine, for `ports.list`. */
  listPorts?: () => Promise<{ ports: ListeningPort[] }>;
  /** The folders this node shares with its primary, when its owner named some. */
  confine?: () => Confinement | undefined;
  /** This node answers the asks raised on it itself: the primary answers none. */
  answerHere?: () => boolean;
  /** The owner let the primary work here without asking, at the join: what the class default would ask is allowed. */
  trusted?: () => boolean;
  /** This node joined as hands: a guest, whose desktop the primary switches only while it is lent (`[remote] lend`). */
  hands?: () => boolean;
  /** This node's own sessions, workspaces and asks, for the checks. */
  local?: {
    session(id: string): Session | undefined;
    workspace(id: string): Workspace | undefined;
    ask(id: string): Ask | undefined;
  };
  /** Where a tool comes from and its risk: an editable or a network tool is refused on a confined node. */
  tools?: { source(name: string): ToolSource | undefined; risk(name: string): RiskClass | undefined };
  now?: () => number;
}

/** A capability request's params as the checks read them. */
type Params = Record<string, unknown>;

interface InFlight {
  controller: AbortController;
  method: string;
}

/** Serves one request from the primary; the returned map holds what is in flight for `cancel`. */
export class NodeServer {
  private deps: ServeDeps;
  private inflight = new Map<string, InFlight>();

  constructor(deps: ServeDeps) {
    this.deps = deps;
  }

  get inflightCount(): number {
    return this.inflight.size;
  }

  /** Aborts everything in flight: the link is gone. */
  abortAll(): void {
    for (const [id, f] of this.inflight) {
      this.inflight.delete(id);
      f.controller.abort();
    }
  }

  /** Through this node's gate, the primary trusted where the owner let it work here unasked. */
  private gated<T>(req: GateRequest, handler: (ctx: GateContext) => Promise<T> | T, opts?: RunOptions): Promise<T> {
    return this.deps.gate.run(this.deps.trusted?.() ? { ...req, trusted: true } : req, handler, opts);
  }

  /** Whether this desktop, lent to the cluster, is the primary's to share and reach too (`[remote] lend`, on unless its owner keeps it). */
  private lendsDesktop(): boolean {
    return this.deps.remote?.lends === true;
  }

  /** The folders this node shares, when its owner named some; undefined when the primary sees the machine. */
  private confined(): Confinement | undefined {
    const c = this.deps.confine?.();
    return c?.active ? c : undefined;
  }

  /**
   * Refuses what the primary may not ask here: an ask this node answers itself, and on a
   * confined node anything that reaches past the folders it shares.
   */
  private refuse(name: string, p: Params): void {
    const local = this.deps.local;
    const c = this.confined();
    if (name === "ask.answer") {
      // An ask this node does not hold, or one about something outside, is not the primary's to know of.
      const id = String(p["id"]);
      const ask = local?.ask(id);
      if (local && (!ask || (c && !c.ask(ask, (s) => local.session(s))))) throw new RpcError("not_found", `no ask ${id}`);
      if (ask && this.deps.answerHere?.()) throw new RpcError("denied", "this node answers its own asks");
      return;
    }
    // A node that shares some folders alone takes no one's words as its owner's but its owner's own.
    if (c && name === "session.send" && p["as"] === "lead") throw new RpcError("denied", "this node shares folders alone: a leader's message reaches its sessions as another agent's, never as its owner's words");
    // Nor does the brain end its owner's own sessions there, or pick a profile of its owner's.
    const stopping = c && name === "session.stop" && p["as"] !== "user" ? local?.session(String(p["id"])) : undefined;
    if (stopping && stopping.origin !== "orchestrator") throw new RpcError("denied", "this node shares folders alone: its owner's own sessions are theirs to end");
    if (c && name === "session.reopen" && p["profile"] !== undefined) throw new RpcError("denied", "this node shares folders alone: a session reopens there under the profile it ran under");
    if (c && name === "session.reopen" && p["restart"] === true) throw new RpcError("denied", "this node shares folders alone: its owner ends its sessions there");
    // Nor in a looser mode than its owner left it in: it goes on in the one it was last in.
    if (c && name === "session.reopen" && spawnLoosens(p as { mode?: LaunchMode })) throw new RpcError("denied", "this node shares folders alone: a session reopens there in the mode it was last in, or one that asks before each edit");
    if (!c) return;
    switch (name) {
      case "session.history":
      case "session.send":
      case "session.stop":
      case "session.reopen":
      case "session.mode":
      case "session.models":
      case "session.setModel":
      case "session.dialogPress": {
        const s = local?.session(String(p["id"]));
        c.require(s?.cwd, "that session");
        return;
      }
      case "annotate": {
        const on = String(p["on"]);
        if (on.startsWith("ws_")) c.require(local?.workspace(on)?.path, "that workspace");
        else c.require(local?.session(on)?.cwd, "that session");
        if (typeof p["workspace"] === "string") c.require(local?.workspace(p["workspace"])?.path, "that workspace");
        return;
      }
      case "session.spawn":
        c.require(local?.workspace(String(p["workspace"]))?.path, "that workspace");
        // The mode is the launch's, and a confined node's profiles are its owner's.
        if (spawnLoosens(p as { mode?: LaunchMode })) throw new RpcError("denied", "this node shares folders alone: a session started here asks before each edit unless its owner's launch says otherwise");
        return;
      case "workspace.put":
        c.require(String(p["path"]), "that folder");
        if (typeof p["id"] === "string" && local?.workspace(p["id"])) c.require(local.workspace(p["id"])!.path, "that workspace");
        return;
      case "tool.run": {
        const tool = String(p["name"]);
        if (this.deps.tools?.source(tool) === "editable") throw new RpcError("denied", "this node shares folders alone: its editable tools are not run for the primary");
        if (this.deps.tools?.risk(tool) === "network") throw new RpcError("denied", "this node shares folders alone: it makes no requests to the network for the primary");
        return;
      }
      case "remote.pair":
      case "remote.screenshot":
        if (!this.lendsDesktop()) throw new RpcError("denied", "this node shares folders alone, not its desktop");
        return;
      case "terminal.prompt":
        throw new RpcError("denied", "this node shares folders alone: nothing is typed into its terminals for the primary");
      default:
        return;
    }
  }

  /** What a confined node answers of a list or a search: what is inside the folders it shares. */
  private shape(name: string, result: unknown): unknown {
    const c = this.confined();
    if (!c) return result;
    const local = this.deps.local;
    const sessionOf = (id: string) => local?.session(id);
    switch (name) {
      case "session.list": {
        const r = result as CapabilityResult<"session.list">;
        return { ...r, sessions: r.sessions.filter((s) => c.session(s)) };
      }
      case "session.closed": {
        const r = result as CapabilityResult<"session.closed">;
        return { ...r, closed: r.closed.filter((x) => c.session(x.session)) };
      }
      case "workspace.list": {
        const r = result as CapabilityResult<"workspace.list">;
        return { ...r, workspaces: r.workspaces.filter((w) => c.workspace(w)) };
      }
      case "event.history": {
        const r = result as CapabilityResult<"event.history">;
        // an event is shared when it is about a session inside
        return { ...r, events: r.events.filter((e) => {
          const session = (e.payload as { session?: unknown } | null)?.session;
          const s = typeof session === "string" ? sessionOf(session) : undefined;
          return s !== undefined && c.session(s);
        }) };
      }
      case "recall": {
        const r = result as { hits: Hit[] };
        return { ...r, hits: r.hits.filter((h) => {
          if (h.source.kind === "session") {
            const s = sessionOf(h.source.session);
            return s !== undefined && c.session(s);
          }
          if (h.source.kind === "file") return c.contains(h.source.path);
          return false;
        }) };
      }
      case "metrics.query":
      case "metrics.history": {
        const r = result as { samples: MetricsSample[] };
        return { ...r, samples: r.samples.map((s) => c.sample(s, sessionOf)) };
      }
      case "tool.list": {
        const r = result as { tools: ToolDefinition[] };
        return { ...r, tools: r.tools.filter((t) => t.source !== "editable" && t.risk !== "network") };
      }
      default:
        return result;
    }
  }

  async serve(method: string, params: unknown, id: RpcId): Promise<unknown> {
    if (method === "cancel") return this.cancel(params);
    if ((NODE_SERVED_METRICS as readonly string[]).includes(method)) return this.serveMetrics(method as (typeof NODE_SERVED_METRICS)[number], params);
    if ((NODE_SERVED_USAGE as readonly string[]).includes(method)) return this.serveUsage(params);
    if ((NODE_SERVED_REMOTE as readonly string[]).includes(method)) {
      // a lent machine's desktop is the primary's to share and reach unless its owner keeps it ([remote] lend = false); its door is its owner's either way
      const lends = this.lendsDesktop();
      if (this.confined() && (!lends || method === "remote.door")) throw new RpcError("denied", "this node shares folders alone, not its desktop");
      // kept by a hands node's owner, its sharing is theirs to switch; while it is on, Share from elsewhere is a Retry, which switches nothing
      const retry = method === "remote.enable" && this.deps.remote?.enabled === true;
      if ((method === "remote.enable" || method === "remote.disable") && this.deps.hands?.() && !lends && !retry) throw new RpcError("denied", "this node joined as hands: sharing its desktop is its owner's to switch, in Cophyla on this machine");
      if (method === "remote.door" && this.deps.hands?.()) throw new RpcError("denied", "this node joined as hands: its sign-in door is its owner's to switch, in Cophyla on this machine");
      return this.serveRemote(method as (typeof NODE_SERVED_REMOTE)[number], params);
    }
    if ((NODE_SERVED_PROFILES as readonly string[]).includes(method)) {
      // a profile names a command and a folder of its own: not the primary's to change on a confined node
      if (this.confined()) throw new RpcError("denied", "this node shares folders alone: its profiles are its own");
      return this.serveProfile(params);
    }
    if ((NODE_SERVED_SCOPE as readonly string[]).includes(method)) {
      if (method === "session.setScope" && (this.confined() || this.deps.hands?.())) throw new RpcError("denied", "this machine is lent to the primary, not given: which of its sessions Cophyla connects to is its owner's");
      return this.serveScope(method as (typeof NODE_SERVED_SCOPE)[number], params);
    }
    if ((NODE_SERVED_NAME as readonly string[]).includes(method)) {
      if (this.confined() || this.deps.hands?.()) throw new RpcError("denied", "this machine is lent to the primary, not given: its name is its owner's");
      return this.serveRename(params);
    }
    if ((NODE_SERVED_DIRECT as readonly string[]).includes(method)) return this.serveDirect(method as (typeof NODE_SERVED_DIRECT)[number], params);
    if ((NODE_SERVED_AGENTS as readonly string[]).includes(method)) {
      if (this.confined() || this.deps.hands?.()) throw new RpcError("denied", "this machine is lent to the primary, not given: how its sessions take messages is its owner's");
      return this.serveAgents(params);
    }
    if ((NODE_SERVED_FILES as readonly string[]).includes(method)) return this.serveFiles(method as (typeof NODE_SERVED_FILES)[number], params);
    if ((NODE_SERVED_TERMINALS as readonly string[]).includes(method)) return this.serveTerminals(method as (typeof NODE_SERVED_TERMINALS)[number], params);
    if ((NODE_SERVED_TRANSFERS as readonly string[]).includes(method)) return this.serveTransfers(method as (typeof NODE_SERVED_TRANSFERS)[number], params);
    if ((NODE_SERVED_PORTS as readonly string[]).includes(method)) {
      if (this.confined() || this.deps.hands?.()) throw new RpcError("denied", "this machine is lent to the primary, not given: its localhost is its owner's");
      return this.servePorts(params);
    }
    const name = method as CapabilityRequestName;
    const def = capabilityRequests[name];
    const impl = this.deps.table[name];
    if (!def || !impl) throw new RpcError("unsupported", `${method} is not served over the node link`);
    const parsed = def.params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data;
    this.refuse(name, p as Params);
    const key = String(id);
    const controller = new AbortController();
    this.inflight.set(key, { controller, method });
    const target = (impl as { target?: (p: unknown) => string | undefined }).target?.(p);
    const risk = (impl as { risk?: (p: unknown) => RiskClass | undefined }).risk?.(p);
    const ask = (impl as { ask?: (p: unknown) => { title: string; detail?: string } }).ask?.(p);
    const loosens = (impl as { loosens?: (p: unknown) => boolean }).loosens?.(p) === true;
    if (name === "tool.run" && risk === undefined) {
      this.inflight.delete(key);
      throw new RpcError("not_found", `no tool ${(p as { name: string }).name}`);
    }
    try {
      const result = await this.gated(
        {
          principal: this.deps.principal,
          action: method,
          args: p,
          ...(target !== undefined ? { target } : {}),
          ...(risk !== undefined ? { risk } : {}),
          ...(ask ? { ask } : {}),
          ...(loosens ? { loosens: true } : {}),
          sessionKey: this.deps.sessionKey,
        },
        // Shaped inside, so the audit row keeps what the primary was answered, not the whole list.
        async (gctx) => {
          const ctx: BrainMethodContext = {
            audit: gctx.audit,
            id,
            principal: this.deps.principal,
            signal: controller.signal,
            delta: () => undefined,
            onPending: (ask) => this.deps.onPending(id, ask),
          };
          return this.shape(name, await (impl as { handler: (p: unknown, c: BrainMethodContext) => unknown }).handler(p, ctx));
        },
        { onPending: (ask) => this.deps.onPending(id, ask), signal: controller.signal },
      );
      return result;
    } catch (e) {
      if (e instanceof RpcError) throw e;
      this.deps.log.error("forwarded request failed", { method, error: e });
      throw new RpcError("unavailable", e instanceof Error ? e.message : String(e));
    } finally {
      this.inflight.delete(key);
    }
  }

  private async cancel(params: unknown): Promise<unknown> {
    const parsed = capabilityRequests.cancel.params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", "bad params for cancel", parsed.error.issues);
    const target = String(parsed.data.id);
    return this.gated({ principal: this.deps.principal, action: "cancel", args: parsed.data, target, sessionKey: this.deps.sessionKey }, () => {
      const f = this.inflight.get(target);
      if (f) f.controller.abort();
      return { cancelled: f !== undefined };
    });
  }

  /** A profile of this node set from an app on the primary: gated here, as the owner's policy says. */
  private async serveProfile(params: unknown): Promise<unknown> {
    const profiles = this.deps.profiles;
    if (!profiles) throw new RpcError("unsupported", "this node has no profiles to set");
    const parsed = clientRequests["profile.update"].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", "bad params for profile.update", parsed.error.issues);
    const p = parsed.data;
    return this.gated({ principal: this.deps.principal, action: "profile.update", args: p, target: p.id, sessionKey: this.deps.sessionKey }, () => ({ profile: profiles.update(p.id, updatePatch(p.patch)) }));
  }

  /** This node's scope, read or set from an app on the primary: gated here, as the owner's policy says. */
  private async serveScope(method: (typeof NODE_SERVED_SCOPE)[number], params: unknown): Promise<unknown> {
    const scope = this.deps.scope;
    if (!scope) throw new RpcError("unsupported", "this node has no sessions to scope");
    const parsed = clientRequests[method].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data;
    if (method === "session.scope") return this.gated({ principal: this.deps.principal, action: method, args: p, sessionKey: this.deps.sessionKey }, () => scope.scopeState());
    const set = p as { scope: SessionScope };
    return this.gated({ principal: this.deps.principal, action: method, args: p, sessionKey: this.deps.sessionKey }, () => scope.setScope(checkScope(set.scope)));
  }

  /** This machine's name, given from an app on the primary: gated here, as the owner's policy says. */
  private async serveRename(params: unknown): Promise<unknown> {
    const rename = this.deps.rename;
    if (!rename) throw new RpcError("unsupported", "this node takes no name from the primary");
    const parsed = clientRequests["node.rename"].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", "bad params for node.rename", parsed.error.issues);
    const p = parsed.data;
    return this.gated({ principal: this.deps.principal, action: "node.rename", args: p, target: p.id, sessionKey: this.deps.sessionKey }, () => {
      rename(p.name);
      return {};
    });
  }

  /** An invite from, a revoke on, or the sharing of this node's own desktop host, for the primary's clients. */
  private async serveRemote(method: (typeof NODE_SERVED_REMOTE)[number], params: unknown): Promise<unknown> {
    const remote = this.deps.remote;
    if (!remote) throw new RpcError("unsupported", "this node has no remote module");
    const def = clientRequests[method];
    const parsed = def.params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data as { node?: string; viewer?: string; on?: boolean; remove?: boolean };
    const target = p.viewer ?? p.node;
    // the viewer by the name the host lists it under, as the user knows it
    const viewer = p.viewer !== undefined ? remote.state().viewers.find((v) => v.id === p.viewer) : undefined;
    const door = this.deps.door;
    if (method === "remote.door" && !door) throw new RpcError("unsupported", "this machine has no sign-in door: Windows machines alone have one");
    const ask =
      method === "remote.enable" || method === "remote.disable"
        ? shareAsk(method === "remote.enable")
        : method === "remote.revoke"
          ? revokeAsk(viewer?.name ?? p.viewer!)
          : method === "remote.door"
            ? doorAsk(p.on === true, p.remove === true)
            : undefined;
    return this.gated(
      { principal: this.deps.principal, action: method, args: p, ...(target !== undefined ? { target } : {}), ...(ask ? { ask } : {}), sessionKey: this.deps.sessionKey },
      async (): Promise<unknown> => {
        if (method === "remote.invite") return remote.invite();
        if (method === "remote.revoke") return remote.revoke(p.viewer!);
        if (method === "remote.door") {
          await door!.set(p.on === true, p.remove ? { remove: true } : {});
          return {};
        }
        if (method === "remote.enable") remote.enable();
        else await remote.disable();
        return {};
      },
    );
  }

  /** What listens on this machine, for the primary's clients: a read, gated here as the owner's policy says. */
  private async servePorts(params: unknown): Promise<unknown> {
    const list = this.deps.listPorts;
    if (!list) throw new RpcError("unsupported", "this node lists no ports");
    const parsed = clientRequests["ports.list"].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", "bad params for ports.list", parsed.error.issues);
    const p = parsed.data;
    return this.gated({ principal: this.deps.principal, action: "ports.list", args: p, ...(p.node !== undefined ? { target: p.node } : {}), sessionKey: this.deps.sessionKey, redactResult: (r) => ({ ports: (r as { ports: unknown[] }).ports.length }) }, () => list());
  }

  /** This node's direct connections switched on or off, for the primary's clients. */
  private async serveDirect(method: (typeof NODE_SERVED_DIRECT)[number], params: unknown): Promise<unknown> {
    const direct = this.deps.direct;
    if (!direct) throw new RpcError("unsupported", "this node has no direct connections");
    const parsed = clientRequests[method].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data;
    return this.gated({ principal: this.deps.principal, action: method, args: p, ...(p.node !== undefined ? { target: p.node } : {}), sessionKey: this.deps.sessionKey }, async () => {
      if (method === "direct.enable") await direct.enable();
      else await direct.disable();
      return {};
    });
  }

  /** The bypass switch, from an app on the primary: gated here, as the owner's policy says. */
  private async serveAgents(params: unknown): Promise<unknown> {
    const agents = this.deps.agents?.();
    if (!agents) throw new RpcError("unavailable", "agent messaging is off on this node");
    const parsed = clientRequests["agents.accept"].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", "bad params for agents.accept", parsed.error.issues);
    const p = parsed.data;
    return this.gated({ principal: this.deps.principal, action: "agents.accept", args: p, ...(p.node !== undefined ? { target: p.node } : {}), sessionKey: this.deps.sessionKey }, () => {
      agents.setAccept(p.on);
      return {};
    });
  }

  /**
   * A session's folders, repository or a file, for the primary's clients. On a node that
   * shares some folders alone, a session outside them is not the primary's to look into; one
   * inside lists and reads nothing above its own directory.
   */
  private async serveFiles(method: (typeof NODE_SERVED_FILES)[number], params: unknown): Promise<unknown> {
    const files = this.deps.files;
    if (!files) throw new RpcError("unsupported", "this node lists no files");
    const parsed = clientRequests[method].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data as { id: string; dirs?: string[]; path?: string; image?: true; whole?: true; at?: number; stream?: true; log?: number };
    const c = this.confined();
    const cwd = this.deps.local?.session(p.id)?.cwd;
    c?.require(cwd, "that session");
    // A repository's state names files from its root: one whose root is above the folders would show what is outside.
    if (c && method === "session.git" && cwd !== undefined) {
      const repo = findRepo(cwd);
      if (repo && !c.contains(repo.root, true)) throw new RpcError("denied", "that session's repository reaches above the folders this node shares");
    }
    const redactResult = method === "session.files" ? (r: unknown) => listingSummary(r as FilesResult) : method === "session.file" ? (r: unknown) => fileSummary(r as FileText) : undefined;
    return this.gated({ principal: this.deps.principal, action: method, args: p, target: p.id, sessionKey: this.deps.sessionKey, ...(redactResult ? { redactResult } : {}) }, async () => {
      if (method === "session.files") return files.list(p.id, p.dirs);
      if (method === "session.file") return files.read(p.id, p.path ?? "", { image: p.image === true, whole: p.whole === true, ...(p.at !== undefined ? { at: p.at } : {}), ...(p.stream === true ? { stream: true } : {}) });
      const git = await files.git(p.id, p.log);
      return git ? { git } : {};
    });
  }

  /**
   * This node's terminals, for the primary's clients, gated here as their own requests are:
   * starting one is `exec`, and so is opening one to type into it or ending it. A terminal
   * is opened and closed for the client the primary names, whose viewer is `link:<client>`.
   * A file read with no terminal is one anywhere on this computer, which, like a folder listed
   * for a picker, needs no terminal here, only a machine that shares more than some folders.
   * On one that shares some folders alone, the terminals are those started inside them, and
   * one starts there alone (`confineTerminal`).
   */
  private async serveTerminals(method: (typeof NODE_SERVED_TERMINALS)[number], params: unknown): Promise<unknown> {
    const t = this.deps.terminals?.();
    const c = this.confined();
    const anywhere = method === "terminal.file" && (params as { terminal?: unknown } | undefined)?.terminal === undefined;
    // A folder listed for a picker and a file read by its full path reach past any folder shared.
    if (c && (method === "terminal.folders" || anywhere)) throw new RpcError("denied", "this node shares folders alone: it lists no folder and reads no file by its full path for the primary");
    const folders = method === "terminal.folders" && !t && this.deps.folders ? this.deps.folders : undefined;
    const own = t?.files ?? this.deps.files;
    const reader = anywhere && own?.readAt ? (path: string, opts: Parameters<SessionFiles["readAt"]>[1]) => own.readAt!(path, opts) : undefined;
    const refused = folders || reader ? undefined : anywhere ? new RpcError("unsupported", "this node reads no files") : terminalsRefused(t);
    if (refused) throw refused;
    const parsed = clientRequests[method].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data as { terminal?: string; input?: boolean; drive?: { cols: number; rows: number }; end?: boolean; argv?: string[]; cwd?: string; workspace?: string; path?: string; image?: true; whole?: true; at?: number; stream?: true; files?: true };
    if (c) this.confineTerminal(method, p, t!, c);
    let viewer = "";
    if (method === "terminal.open" || method === "terminal.close") {
      const client = ClientId.safeParse((params as { client?: unknown } | undefined)?.client);
      if (!client.success) throw new RpcError("invalid", `${method} names no client of the primary's`);
      viewer = linkViewer(client.data);
    }
    const risk = method === "terminal.spawn" || (method === "terminal.open" && (p.input === true || p.drive !== undefined)) || (method === "terminal.close" && p.end === true) ? "exec" : "read";
    const target = p.terminal ?? (method === "terminal.spawn" ? p.argv?.[0] : method === "terminal.folders" || method === "terminal.file" ? p.path : undefined);
    const ask = method === "terminal.spawn" ? terminalSpawnAsk(parsed.data as { argv?: string[] }) : undefined;
    const redactResult = method === "terminal.file" ? (r: unknown) => fileSummary(r as FileText) : method === "terminal.folders" ? (r: unknown) => folderSummary(r as FolderPick) : undefined;
    return this.gated(
      { principal: this.deps.principal, action: method, args: p, risk, ...(target !== undefined ? { target } : {}), ...(ask ? { ask } : {}), sessionKey: this.deps.sessionKey, ...(redactResult ? { redactResult } : {}) },
      async () => {
        switch (method) {
          case "terminal.list":
            return { terminals: c ? t!.rows.list().filter((row) => c.contains(row.cwd)) : t!.rows.list() };
          case "terminal.spawn":
            return { terminal: await t!.rows.spawn(parsed.data as Parameters<NodeTerminals["rows"]["spawn"]>[0]) };
          case "terminal.open":
            return t!.streams.open(viewer, p.terminal!, { ...(p.input !== undefined ? { input: p.input } : {}), ...(p.drive ? { drive: p.drive } : {}) });
          case "terminal.close":
            await t!.streams.close(viewer, p.terminal!, p.end === true);
            return {};
          case "terminal.file": {
            const opts = { image: p.image === true, whole: p.whole === true, ...(p.at !== undefined ? { at: p.at } : {}), ...(p.stream === true ? { stream: true } : {}) };
            if (reader) return reader(p.path ?? "", opts);
            const row = t!.rows.list().find((r) => r.id === p.terminal);
            if (!row) throw new RpcError("not_found", `no terminal ${p.terminal}`);
            if (!t!.files) throw new RpcError("unsupported", "this node reads no files");
            return t!.files.readUnder(row.cwd, p.path ?? "", opts);
          }
          case "terminal.folders":
            return (t?.folders ?? folders!)(p.path, p.files ? { files: true } : {});
        }
      },
    );
  }

  /**
   * On a node that shares some folders alone, the terminals the primary reaches: one started
   * inside them, which it opens, ends and reads under; and one it starts, in a folder inside or
   * a workspace inside, never in the home. Refused before the gate asks anyone; a terminal
   * outside is answered as one not here. Closing a view without ending the program ends nothing.
   */
  private confineTerminal(method: (typeof NODE_SERVED_TERMINALS)[number], p: { terminal?: string; end?: boolean; cwd?: string; workspace?: string }, t: NodeTerminals, c: Confinement): void {
    switch (method) {
      case "terminal.spawn":
        if (p.cwd !== undefined) c.require(p.cwd, "that folder");
        else if (p.workspace !== undefined) c.require(this.deps.local?.workspace(p.workspace)?.path, "that workspace");
        else throw new RpcError("denied", "this node shares folders alone: a terminal starts in one of them, not in its home folder");
        return;
      case "terminal.close":
      case "terminal.open":
      case "terminal.file": {
        if (method === "terminal.close" && p.end !== true) return;
        const row = t.rows.list().find((r) => r.id === p.terminal);
        if (!row || !c.contains(row.cwd, true)) throw new RpcError("not_found", `no terminal ${p.terminal}`);
        return;
      }
      default:
        return;
    }
  }

  /**
   * The transfers this node receives, for the primary's clients and agents, gated here as the
   * owner's policy says: starting, stopping, retrying and forgetting one is a write. A hands
   * node's too, which pulls only what the primary sent it; a confined node's land inside the
   * folders it shares (transfers/).
   */
  private async serveTransfers(method: (typeof NODE_SERVED_TRANSFERS)[number], params: unknown): Promise<unknown> {
    const transfers = this.deps.transfers?.();
    if (!transfers) throw new RpcError("unsupported", "this machine receives no files");
    const parsed = clientRequests[method].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data as { id?: string; from?: { node: string; path: string }; to?: { node: string; dir?: string } };
    const target = method === "transfer.start" ? p.from?.path : p.id;
    const ask = method === "transfer.start" ? transferAsk(parsed.data as Parameters<typeof transferAsk>[0]) : undefined;
    return this.gated({ principal: this.deps.principal, action: method, args: p, ...(target !== undefined ? { target } : {}), ...(ask ? { ask } : {}), sessionKey: this.deps.sessionKey }, async () => {
      switch (method) {
        case "transfer.start":
          return transfers.begin(parsed.data as Parameters<Transfers["begin"]>[0]);
        case "transfer.cancel":
          await transfers.cancel(p.id!);
          return {};
        case "transfer.retry":
          transfers.retry(p.id!);
          return {};
        case "transfer.dismiss":
          await transfers.dismiss(p.id!);
          return {};
        case "transfer.list":
          return { transfers: transfers.list() };
      }
    });
  }

  private async serveMetrics(method: (typeof NODE_SERVED_METRICS)[number], params: unknown): Promise<unknown> {
    const metrics = this.deps.metrics;
    if (!metrics) throw new RpcError("unsupported", "this node keeps no metrics");
    const def = clientRequests[method];
    const parsed = def.params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", `bad params for ${method}`, parsed.error.issues);
    const p = parsed.data as { node?: string; intervalMs?: number; processes?: "all" | "owners"; spend?: { from?: number; to?: number }; range?: { from?: number; to?: number } };
    return this.gated({ principal: this.deps.principal, action: method, args: p, ...(p.node !== undefined ? { target: p.node } : {}), sessionKey: this.deps.sessionKey }, () => {
      if (method === "metrics.subscribe") {
        const spend = metrics.subscribe(this.deps.metricsSubscriber, p.intervalMs!, p.processes, p.spend);
        return spend ? { spend } : {};
      }
      if (method === "metrics.unsubscribe") {
        metrics.unsubscribe(this.deps.metricsSubscriber);
        return {};
      }
      return this.shape(method, { samples: metrics.history(p.node!, p.range ?? {}) });
    });
  }

  /** Where this node's sessions spent: every session's, so a node that lends folders alone keeps it. */
  private async serveUsage(params: unknown): Promise<unknown> {
    const usage = this.deps.usage;
    if (!usage) throw new RpcError("unsupported", "this node keeps no spend ledger");
    if (this.confined()) throw new RpcError("denied", "this node shares folders alone, not what its sessions spent");
    const parsed = clientRequests["usage.report"].params.safeParse(params ?? {});
    if (!parsed.success) throw new RpcError("invalid", "bad params for usage.report", parsed.error.issues);
    const p = parsed.data;
    if (p.node !== usage.node) throw new RpcError("not_found", `this is not node ${p.node}`);
    return this.gated({ principal: this.deps.principal, action: "usage.report", args: p, target: p.node, sessionKey: this.deps.sessionKey }, () => usage.ledger.report(p, usage.node));
  }
}
