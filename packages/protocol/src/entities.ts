// The shared entities from entities.md, one schema each. Objects strip unknown fields on
// parse rather than rejecting them, which is how "evolution is additive" holds on the wire.

import { z } from "zod";
import {
  AskId,
  AuditId,
  ClientId,
  ConnectionId,
  ControllerId,
  GrantRef,
  GroupFileId,
  GroupId,
  GroupPhotoId,
  GroupPostId,
  ListenerId,
  MessageId,
  NodeId,
  ProfileId,
  SessionId,
  TaskId,
  TeammateConnectionId,
  TeamId,
  TeamInviteId,
  TeammateId,
  ThreadId,
  Timestamp,
  TrackedId,
  NoteId,
  WebTabId,
  RailSectionId,
  TransferId,
  WorkspaceId,
} from "./ids.ts";
import { ErrorCode } from "./rpc.ts";

// ---------------------------------------------------------------------------------------
// Small shared vocabularies

export const HarnessKind = z.enum(["claude", "codex", "acp", "muse"]);
export type HarnessKind = z.infer<typeof HarnessKind>;

export const HarnessCapabilities = z.object({
  attach: z.boolean(),
  inject: z.boolean(),
  hooks: z.boolean(),
  spawn: z.boolean(),
  answerAsks: z.boolean(),
});
export type HarnessCapabilities = z.infer<typeof HarnessCapabilities>;

export const Platform = z.enum(["windows", "macos", "linux"]);
export type Platform = z.infer<typeof Platform>;

export const NodeRole = z.enum(["primary", "secondary"]);
export type NodeRole = z.infer<typeof NodeRole>;

export const NodeStatus = z.enum(["online", "offline", "degraded"]);
export type NodeStatus = z.infer<typeof NodeStatus>;

export const Via = z.enum(["direct", "relay"]);
export type Via = z.infer<typeof Via>;

export const RiskClass = z.enum(["read", "write", "exec", "network"]);
export type RiskClass = z.infer<typeof RiskClass>;

export const Tags = z.array(z.string());

/** A JSON Schema document. Kept opaque here; the consumer validates it. */
export const JSONSchema = z.record(z.string(), z.unknown());
export type JSONSchema = z.infer<typeof JSONSchema>;

export const Principal = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user"), client: ClientId }),
  z.object({ kind: z.literal("brain") }),
  z.object({ kind: z.literal("node"), id: NodeId }),
  z.object({ kind: z.literal("harness"), session: SessionId }),
  z.object({ kind: z.literal("system") }),
]);
export type Principal = z.infer<typeof Principal>;

export const PrincipalKind = z.enum(["user", "brain", "node", "harness", "system"]);
export type PrincipalKind = z.infer<typeof PrincipalKind>;

// ---------------------------------------------------------------------------------------
// Node

export const NodeScope = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("machine") }),
  z.object({ kind: z.literal("workspaces"), paths: z.array(z.string()) }),
]);
export type NodeScope = z.infer<typeof NodeScope>;

export const NodeCapabilities = z.object({
  harnesses: z.array(HarnessKind),
  voice: z.object({ wake: z.boolean(), stt: z.boolean(), tts: z.boolean() }),
  remote: z.boolean(),
  brain: z.boolean(),
  /** It starts terminals and serves them to the primary's clients: tether is on it. One that is `confined` starts and serves them inside the folders it shares alone. */
  terminals: z.boolean().optional(),
  /**
   * It shares some folders alone with its primary (`cophylad join --workspace`): what the
   * primary's clients start and open there stays inside them, so a terminal starts in one of its
   * workspaces, never in its home or a folder picked on it. Its own apps are not confined.
   */
  confined: z.literal(true).optional(),
  /**
   * Lent to the cluster (joined as hands, or `confined`), its desktop is the primary's apps' to
   * share and reach too, as on one of the user's own machines (`[remote] lend`, on unless its
   * owner keeps it). An older one, or one its owner keeps, refuses Share and Stop sharing from
   * elsewhere, and a `confined` one shows no desktop.
   */
  lendsDesktop: z.literal(true).optional(),
  /**
   * Its agent sessions have the `cophyla-agents` server, to list and message the cluster's;
   * `acceptInBypass`: its Claude sessions that run without prompts take another agent's
   * message without Claude's own hold (`agents.accept`).
   */
  agents: z.object({ acceptInBypass: z.boolean() }).optional(),
  /** It sends and receives files and folders (`transfer.*`): a member of the cluster, hands ones too, never a workspace node. */
  files: z.boolean().optional(),
  /** It takes a leader's message as its user's words (`session.send` `as: lead`); an older node takes it as another agent's. */
  lead: z.boolean().optional(),
  /** It takes several messages handed over as one (`session.send` `agent.more`): what focus held, given at once; an older node is sent them one by one. */
  bundle: z.boolean().optional(),
  /** It reopens a Claude session under another of its profiles (`session.reopen` `profile`); an older node would drop the profile, so it is not asked. */
  reopenProfile: z.boolean().optional(),
  /** It reopens a session in a mode it is named (`session.reopen` `mode`); an older node would drop the mode, so it is not asked. */
  reopenMode: z.boolean().optional(),
  /** It ends a running session and reopens it at once (`session.reopen` `restart`), to move it to another profile; an older node would refuse a running one. */
  restart: z.boolean().optional(),
  /** It serves its sessions' models to the primary's clients and sets one's model and effort (`session.models`, `session.setModel` with `effort`); an older node serves neither. */
  models: z.boolean().optional(),
  /** It opens a port of its own to the user's other devices, and carries one on (`port.*` on the links); an older node refuses them. */
  ports: z.boolean().optional(),
});
export type NodeCapabilities = z.infer<typeof NodeCapabilities>;

export const NodeVersions = z.object({
  platform: z.string(),
  protocol: z.number().int(),
  brain: z.string().optional(),
});
export type NodeVersions = z.infer<typeof NodeVersions>;

/**
 * How a data channel's selected pair reaches the far end, as the node's helper sees it:
 * `host` both ends' own addresses, `srflx` through a NAT's address STUN saw, `prflx` through
 * one the far end's own checks taught, `predicted` through a port the node predicted for a
 * sequential NAT, `mapped` through the mapping the node's router keeps, `relay` through a
 * TURN server the far end uses.
 */
export const DirectPathType = z.enum(["host", "srflx", "prflx", "predicted", "mapped", "relay"]);
export type DirectPathType = z.infer<typeof DirectPathType>;

/**
 * A machine signed in to an account whose machines are another cluster than its own, and what
 * it is doing about it: `joining` them; `moving` the machines it leads in with it; `waiting`
 * for their primary, which the server cannot reach now; `failed`, with the reason; `off`, kept
 * apart because the user took it out (it left, or was removed) or turned it off; `apart`,
 * because it leads machines a move could not take; and, for a day after, `joined`.
 * `primary` names the account's primary; `saved` is where what the machine had before the
 * join (its chat, tasks, memory and tools) was kept; `left` the machines it led that were not
 * reached, to be invited again.
 */
export const NodeAccount = z.object({
  state: z.enum(["joining", "moving", "waiting", "failed", "off", "apart", "joined"]),
  primary: z.string().optional(),
  detail: z.string().max(500).optional(),
  saved: z.string().optional(),
  left: z.array(z.string()).optional(),
  since: Timestamp,
});
export type NodeAccount = z.infer<typeof NodeAccount>;

export const Node = z.object({
  id: NodeId,
  name: z.string(),
  role: NodeRole,
  status: NodeStatus,
  backup: z.boolean().optional(),
  via: Via,
  platform: Platform,
  scope: NodeScope,
  capabilities: NodeCapabilities,
  versions: NodeVersions,
  lastSeen: Timestamp,
  /** Joined as hands only: the primary drives it, and it can reach no other node. */
  hands: z.boolean().optional(),
  /** A `via: relay` node's link running on a data channel: its path, round trip, and since when. The relay stays its fallback. */
  p2p: z.object({ path: DirectPathType, rttMs: z.number().nonnegative().optional(), since: Timestamp }).optional(),
  /**
   * The node is its sign-in door: no one is signed in there (`signin`) or the screen is
   * locked with Cophyla not running (`locked`), and only its desktop can be reached.
   */
  door: z.enum(["signin", "locked"]).optional(),
  /** How this machine stands toward the account's machines, while it is not one of them or has just become one (`NodeAccount`). */
  account: NodeAccount.optional(),
});
export type Node = z.infer<typeof Node>;

// ---------------------------------------------------------------------------------------
// Workspace

export const WorkspaceOrigin = z.enum(["scope", "discovered", "user", "brain"]);
export type WorkspaceOrigin = z.infer<typeof WorkspaceOrigin>;

export const Workspace = z.object({
  id: WorkspaceId,
  node: NodeId,
  path: z.string(),
  name: z.string(),
  origin: WorkspaceOrigin,
  repo: z.object({ root: z.string(), remote: z.string().optional() }).optional(),
  summary: z.string().optional(),
  tags: Tags,
  lastActivity: Timestamp,
});
export type Workspace = z.infer<typeof Workspace>;

// ---------------------------------------------------------------------------------------
// HarnessProfile: one installation of a harness, with its own login

export const ProfileOrigin = z.enum(["discovered", "user"]);
export type ProfileOrigin = z.infer<typeof ProfileOrigin>;

export const ProfileStatus = z.enum(["ok", "unauthenticated", "missing"]);
export type ProfileStatus = z.infer<typeof ProfileStatus>;

/**
 * A Claude session's permission mode: the one it starts in (`--permission-mode`, or
 * `--dangerously-skip-permissions` for `bypassPermissions`), and the one it is in now.
 */
export const LaunchMode = z.enum(["default", "acceptEdits", "plan", "auto", "bypassPermissions", "dontAsk"]);
export type LaunchMode = z.infer<typeof LaunchMode>;

/** How hard a Claude session thinks, as its `/effort` and `--effort` name it; a model may offer fewer. */
export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
export const EffortLevel = z.enum(EFFORT_LEVELS);
export type EffortLevel = z.infer<typeof EffortLevel>;

/** Where a profile's launch comes from: set in the app, `[[profiles]].args` in config, or the user's own last session under it. */
export const LaunchSource = z.enum(["you", "config", "mirrored"]);
export type LaunchSource = z.infer<typeof LaunchSource>;

/** How cophylad starts a Claude session under a profile: a mode and the other flags, in order. */
export const ProfileLaunch = z.object({
  mode: LaunchMode.optional(),
  /** Flags beyond the mode, as the command line has them. */
  args: z.array(z.string()),
  source: LaunchSource,
  /** A mirrored launch: when the session it was read from started. */
  at: Timestamp.optional(),
});
export type ProfileLaunch = z.infer<typeof ProfileLaunch>;

/** Why a profile is its harness's usual one: picked in the app, `default = true` in config, the user's latest session, or discovery. */
export const DefaultBy = z.enum(["you", "config", "recent", "discovered"]);
export type DefaultBy = z.infer<typeof DefaultBy>;

export const HarnessProfile = z.object({
  id: ProfileId,
  node: NodeId,
  harness: HarnessKind,
  /** The user's label: work, personal. */
  name: z.string(),
  /** Where its sessions, keys and credentials live. */
  configDir: z.string(),
  /** Which binary; the one on PATH by default. */
  exec: z.object({ command: z.string(), args: z.array(z.string()) }).optional(),
  /** CLAUDE_CONFIG_DIR, CODEX_HOME, XDG_CONFIG_HOME and XDG_DATA_HOME for Muse, a vendor key. */
  env: z.record(z.string(), z.string()),
  origin: ProfileOrigin,
  /** What session.spawn uses when none is named: its harness's usual account on the node. */
  default: z.boolean().optional(),
  /** On the default profile: why it is the one. */
  defaultBy: DefaultBy.optional(),
  /** On the profile cophylad picks as the usual account when none is picked in the app, and why; the default too unless another was picked. */
  automatic: DefaultBy.optional(),
  status: ProfileStatus,
  /** Claude: what a session cophylad starts under it is started with; absent when nothing is set. */
  launch: ProfileLaunch.optional(),
  /**
   * Signed in with a subscription: a mark of the account, the same on every machine and in
   * every directory signed in as it, so one subscription shows once. A hash of the vendor's
   * account ids, never the ids. Absent for a key, Muse, or no login.
   */
  account: z.string().optional(),
  /** Signed in with a subscription: the email address the vendor has for the login, which the user knows it by. Absent as `account` is. */
  email: z.string().optional(),
});
export type HarnessProfile = z.infer<typeof HarnessProfile>;

// ---------------------------------------------------------------------------------------
// SessionScope: which of the user's own sessions on a node Cophyla connects to

/**
 * Which of the user's own sessions a node connects to; every one by default. A session outside
 * it is not connected: no list shows it, none of its events is kept or told, its questions stay
 * in its own window, and no agent can message it. Sessions Cophyla starts are always connected.
 * A folder holds what is under it.
 */
export const SessionScope = z.object({
  /** Profiles whose sessions are left alone; any other, one found later too, is connected. */
  profilesOff: z.array(ProfileId),
  /** Only sessions running in a tether terminal: one Cophyla opened, or `tether` run by hand. */
  tetherOnly: z.boolean(),
  /** When any is listed, only sessions working in one of these folders are connected. */
  allowedFolders: z.array(z.string().min(1)),
  /** Sessions working in these folders are left alone, inside an allowed folder too. */
  hiddenFolders: z.array(z.string().min(1)),
});
export type SessionScope = z.infer<typeof SessionScope>;

/** A node's scope, and when the user first set it: the app asks once, before it shows any session, while `setupAt` is absent. */
export const SessionScopeState = z.object({
  node: NodeId,
  scope: SessionScope,
  setupAt: Timestamp.optional(),
});
export type SessionScopeState = z.infer<typeof SessionScopeState>;

// ---------------------------------------------------------------------------------------
// Session and SessionEvent

export const SessionStatus = z.enum(["idle", "busy", "needs_input", "needs_permission", "ended"]);
export type SessionStatus = z.infer<typeof SessionStatus>;

/** How cophylad reads and drives a session: Claude's messaging pipe, a Codex app-server, an ACP child, or a `muse serve` host (MSP). */
export const SessionTransport = z.enum(["pipe", "app-server", "acp", "msp"]);
export type SessionTransport = z.infer<typeof SessionTransport>;

export const SessionOrigin = z.enum(["user", "orchestrator"]);
export type SessionOrigin = z.infer<typeof SessionOrigin>;

export const TokenCounts = z.object({
  in: z.number().int().nonnegative(),
  out: z.number().int().nonnegative(),
  cacheRead: z.number().int().nonnegative().optional(),
  cacheWrite: z.number().int().nonnegative().optional(),
});
export type TokenCounts = z.infer<typeof TokenCounts>;

export const SessionStats = z.object({
  turns: z.number().int().nonnegative(),
  cost: z.number().nonnegative(),
  tokens: TokenCounts,
  context: z.object({ used: z.number().int().nonnegative(), limit: z.number().int().positive() }).optional(),
  /** The model the counters are priced at, as the harness names it. */
  model: z.string().optional(),
  /** The reasoning effort the last turn ran at, as the harness names it (`low`, `high`, ...), where the node records it. */
  effort: z.string().optional(),
});
export type SessionStats = z.infer<typeof SessionStats>;

/**
 * What an idle session is waiting on, when it is not done: `shell`, background shells of its own
 * that will wake it when they end; `user`, a dialog open in its terminal (`detail` says which).
 */
export const SessionWaiting = z.object({
  on: z.enum(["shell", "user"]),
  detail: z.string().optional(),
});
export type SessionWaiting = z.infer<typeof SessionWaiting>;

/** A terminal a tether host holds: the host's id and the host's own id for the terminal. */
export const TerminalRef = z.object({ host: z.string(), id: z.string() });
export type TerminalRef = z.infer<typeof TerminalRef>;

/** A key a dialog's footer names, pressed as the terminal presses it. */
export const DialogKey = z.enum(["Enter", "Escape", "s"]);

/**
 * What a session's terminal shows over its prompt, read off its screen the way the chat draws it: a
 * `choice` (rows to pick one of, the pointer on one, the one in use marked), a `panel` (text, with tabs
 * to move between), or `other`, which the view cannot draw natively and shows in its terminal instead.
 * Not stored: each screen read gives it again.
 */
export const DialogView = z.object({
  kind: z.enum(["choice", "panel", "other"]),
  title: z.string().max(200).optional(),
  /** Lines said above the rows or the text. */
  note: z.array(z.string().max(400)).max(20),
  tabs: z.array(z.object({ label: z.string().max(80), selected: z.boolean() })).max(12),
  rows: z
    .array(z.object({ label: z.string().max(200), detail: z.string().max(400).optional(), selected: z.boolean(), current: z.boolean() }))
    .max(60),
  /** A panel's text as drawn, the spacing kept. */
  lines: z.array(z.string().max(400)).max(200),
  /** The keys the footer offers, each with what it does. */
  keys: z.array(z.object({ key: DialogKey, label: z.string().max(120) })).max(8),
});

export type DialogKey = z.infer<typeof DialogKey>;
export type DialogView = z.infer<typeof DialogView>;

/** The most sub-agents a session lists, the newest. */
export const SUBAGENTS_MAX = 30;

/**
 * A sub-agent's work so far: the call that started it (`call`, a tool use id), what it is and was
 * asked to do, how many tools it has called, the last one in a few words, the model it runs, how
 * many tokens its context holds, when it started and last did something, and whether it has finished.
 */
export const SubagentRun = z.object({
  call: z.string().max(200),
  /** The sub-agent's own id, which its tools' results carry. */
  agent: z.string().max(200).optional(),
  /** Its kind, as the harness names it: Claude's agent type (`general-purpose`, `Explore`), Codex's role. */
  type: z.string().max(120).optional(),
  /** What it was started to do, in a few words: the call's description, or Codex's task name. */
  description: z.string().max(300).optional(),
  steps: z.number().int().nonnegative(),
  last: z.string().max(200).optional(),
  model: z.string().max(120).optional(),
  /** The tokens of its context at its latest model call, its answer included: what Claude Code's agent list shows. */
  tokens: z.number().int().nonnegative().optional(),
  /** Its context window, where the harness says it (Codex's `model_context_window`); a view otherwise reckons it from the model. */
  window: z.number().int().positive().optional(),
  startedAt: Timestamp,
  lastAt: Timestamp,
  /**
   * When it was last sent more work after it had stopped (Claude's `SendMessage` to it resumes
   * it, on in the same transcript): its present stretch of work starts here, not at `startedAt`.
   */
  resumedAt: Timestamp.optional(),
  finished: z.boolean().optional(),
});
export type SubagentRun = z.infer<typeof SubagentRun>;

export const Session = z.object({
  id: SessionId,
  node: NodeId,
  harness: HarnessKind,
  /** The installation the session was found under. */
  profile: ProfileId,
  native: z.object({
    id: z.string(),
    pid: z.number().int().positive().optional(),
    transport: SessionTransport,
    /** The terminal the session runs in, when a tether host holds it; it outlives a change of `id`. */
    terminal: TerminalRef.optional(),
    /** The harness's job id, when the session runs as a background job under the harness's own daemon, with no window of its own. */
    job: z.string().optional(),
  }),
  origin: SessionOrigin,
  workspace: WorkspaceId.optional(),
  task: TaskId.optional(),
  cwd: z.string(),
  title: z.string().optional(),
  /**
   * A Claude session's name as its registry gives it now, a rename included, which its alias in
   * agent messaging is made from (a Codex session's is made from its `title`, its thread's name).
   * It is not stored: a restart reads it again from the registry.
   */
  name: z.string().optional(),
  intent: z.string().optional(),
  summary: z.string().optional(),
  tags: Tags,
  status: SessionStatus,
  /** Set only while `status` is `idle`: the session is not done, it waits on its own shells or on the user. */
  waiting: SessionWaiting.optional(),
  /**
   * A Claude session's permission mode, as its hooks, its transcript or its terminal last
   * said. It is not stored: a restart learns it again from the session's next hook.
   */
  mode: LaunchMode.optional(),
  ask: AskId.optional(),
  /**
   * What the terminal of a Claude Code or Codex session shows over its prompt, when it shows one: a slash
   * command's view, a permission or a question. The chat draws it in place of the prompt. Not stored: each
   * screen read gives it again. Absent when the prompt is up, or for a session with no terminal of its own.
   */
  dialog: DialogView.optional(),
  /**
   * The sub-agents the session started and how far each has got, read off their own transcripts as
   * they work, for the chat's sub-agent cards: by the call that started each. Not stored: a restart
   * reads them again. Absent for a session that started none, or a harness whose sub-agents' work
   * cophylad does not read.
   */
  subagents: z.array(SubagentRun).max(SUBAGENTS_MAX).optional(),
  startedAt: Timestamp,
  lastActivity: Timestamp,
  endedAt: Timestamp.optional(),
  stats: SessionStats.optional(),
  transcript: z.object({ path: z.string() }).optional(),
  /**
   * `assistant`: the session the chat itself runs in, started and typed into by cophylad. It is
   * no agent of the user's: no list shows it, no event of it reaches a client or the brain.
   */
  role: z.literal("assistant").optional(),
});
export type Session = z.infer<typeof Session>;

/**
 * A session that ended, as `session.closed` lists it: why it ended, as its end was recorded
 * (`gone`, `inactive`, a harness's own exit reason such as `prompt_input_exit` or `resume`,
 * `stopped`), and whether that was an interruption — its program went without ending its
 * session (killed, crashed, its window or the machine gone) — rather than the user closing it.
 */
export const ClosedSession = z.object({
  session: Session,
  reason: z.string(),
  interrupted: z.boolean(),
});
export type ClosedSession = z.infer<typeof ClosedSession>;

/**
 * An agent session as another agent addresses it (agent messaging): the session, the short
 * alias the directory gives it, its harness, and the machine and folder it works in. A
 * message's sender is one, and so is each row `list_agents` answers.
 */
export const AgentRef = z.object({
  session: SessionId,
  /** Short and stable but for a rename: a Claude session's own name, else `<folder>-<harness>`, with `@machine` or an id suffix when two would meet. */
  alias: z.string().min(1).max(120),
  harness: HarnessKind,
  node: NodeId,
  /** The machine's name, as the user knows it. */
  nodeName: z.string(),
  /** The folder's name, not its path: a path means nothing on another machine. */
  folder: z.string().optional(),
});
export type AgentRef = z.infer<typeof AgentRef>;

/**
 * An agent in focus: it took an hour or two to work undisturbed, and nothing from other agents
 * or a group reaches it until `until`, its next plain idle, its session's end, or it or the
 * user ending it. `reason` is the line it gave: the work it is on. The primary keeps it.
 */
export const Focus = z.object({
  since: Timestamp,
  until: Timestamp,
  reason: z.string().min(1).max(200),
});
export type Focus = z.infer<typeof Focus>;

/** A row of the agent directory: who it is, and what it is doing now. */
export const AgentListing = AgentRef.extend({
  status: SessionStatus,
  waiting: SessionWaiting.optional(),
  /** What the session is for, on one line. */
  intent: z.string().optional(),
  /** It is in focus: a message to it is held until it comes out. */
  focus: Focus.optional(),
  /** The caller leads it: the caller's message reaches it as the user's words. */
  led: z.literal(true).optional(),
  /** On a row the caller leads: the ask open in it now, which the caller may answer as the user (`answer_ask`). */
  ask: AskId.optional(),
  /** The user pinned it: it is listed while closed (`status` `ended`), and a message may turn it back on. */
  pinned: z.literal(true).optional(),
  /** On a closed pinned row: whether the caller's message turns it back on; false when the user's settings keep it closed to the caller. */
  wakes: z.boolean().optional(),
});
export type AgentListing = z.infer<typeof AgentListing>;

/**
 * Who leads: the chat (Cophyla), or one of the user's own agent sessions, by its id. Only
 * the user promotes one, from the app.
 */
export const LeaderSpeaker = z.union([z.literal("chat"), SessionId]);
export type LeaderSpeaker = z.infer<typeof LeaderSpeaker>;

/** The most sessions a leader's group names; `all` names every one. */
export const LEAD_TARGETS_MAX = 64;
/** The most folders an agent leads. */
export const LEAD_WORKSPACES_MAX = 16;

/**
 * A leader: an agent session, or the chat, whose messages reach the sessions of its group as
 * the user's own words, and who answers their asks as the user. `targets` is the group:
 * `all`, every one of the user's own sessions now and later but the leader itself, or the
 * sessions named, none when it leads folders alone. `workspaces`, an agent's alone: the
 * folders it leads, every session of the user's working in one, now and later, being in its
 * group too, and an agent it starts there (`spawn_agent`) or ends (`close_agent`) one of its
 * own. The primary keeps them; only the user's clients change them.
 */
export const Leader = z.object({
  speaker: LeaderSpeaker,
  targets: z.union([z.literal("all"), z.array(SessionId).max(LEAD_TARGETS_MAX)]),
  workspaces: z.array(WorkspaceId).min(1).max(LEAD_WORKSPACES_MAX).optional(),
  since: Timestamp,
});
export type Leader = z.infer<typeof Leader>;

/** The most agents the user may pin. */
export const PINS_MAX = 500;
/** How long a pinned agent idles before it closes itself, unless the user picked another time: Claude's prompt cache lasts an hour, and keeping a session up past it saves nothing. */
export const PIN_IDLE_DEFAULT_MINUTES = 60;
export const PIN_IDLE_MIN_MINUTES = 5;
export const PIN_IDLE_MAX_MINUTES = 7 * 24 * 60;

/**
 * A pinned agent: one of the user's sessions kept for the long term. It may be closed and still
 * be listed, read and messaged by its name: the user's own message, a leader's, a group tag
 * (and, as the settings say, another agent's) turns it back on where it last ran, under the
 * profile and in the mode it last had, and the message goes once it is up. The primary keeps
 * them, keyed by the cophylad session id, which a `/clear` and a reopen keep; only the user's
 * clients pin and unpin.
 */
export const Pin = z.object({
  session: SessionId,
  /** The machine it runs on, which a closed one is turned back on at. */
  node: NodeId,
  since: Timestamp,
  /**
   * The session as it was last seen, for listing and showing a closed one, which no machine
   * lists among its sessions: `status` `ended` while it is closed. Its `name` is kept, so a closed
   * one is still found by the name it last had after a restart, when no registry names it.
   */
  last: Session.omit({ summary: true, tags: true, subagents: true, dialog: true }),
  /** Whether it closes itself once idle, over the settings' `autoClose`, which it follows when absent. */
  autoClose: z.boolean().optional(),
  /** When it last closed itself for idling: the app says so. Gone once it runs again. */
  idleClosed: Timestamp.optional(),
  /** When it last finished work the user has not looked at since (`pin.read` clears it): what keeps a closed one in the rail's unread filter. */
  unread: Timestamp.optional(),
});
export type Pin = z.infer<typeof Pin>;

/**
 * The pinned agents' settings: whether a pinned agent closes itself after `idleMinutes` with
 * nothing to do (no turn running, nothing waiting on the user or its own shells), and which
 * messages turn a closed one back on beyond the user's own, a leader's and a group's tag, which
 * always do: another of the user's agents' (`wakeOnAgents`), and another person's agent's, on a
 * connection or a teammate's (`wakeOnPeople`). A message that does not wake it is refused, and
 * the sender told why.
 */
export const PinsSettings = z.object({
  autoClose: z.boolean(),
  idleMinutes: z.number().int().min(PIN_IDLE_MIN_MINUTES).max(PIN_IDLE_MAX_MINUTES),
  wakeOnAgents: z.boolean(),
  wakeOnPeople: z.boolean(),
});
export type PinsSettings = z.infer<typeof PinsSettings>;

/** The most sections the user may make in the rail. */
export const RAIL_SECTIONS_MAX = 200;
/** How many sections deep one may stand inside others: a section at the top is at depth 1. */
export const RAIL_SECTION_DEPTH_MAX = 8;
/** The longest name a section takes. */
export const RAIL_SECTION_NAME_MAX = 80;
/** How many tabs the sections hold between them: past it, the ones put in a section longest ago go back to their folders. */
export const RAIL_ITEMS_MAX = 2000;
/** The most tabs one request moves. */
export const RAIL_MOVE_MAX = 500;

/** A tab of the rail, as a section holds it: an agent session, a group chat, or a terminal, by its id. */
export const RailItem = z.object({
  kind: z.enum(["session", "group", "terminal"]),
  id: z.string().min(1).max(200),
});
export type RailItem = z.infer<typeof RailItem>;

/** A folder on one of the user's machines, as the rail groups tabs by it. */
export const RailFolder = z.object({ node: NodeId, path: z.string().min(1).max(4096) });
export type RailFolder = z.infer<typeof RailFolder>;

/**
 * A section of the rail the user made: a named heading among the folders' (by name, as theirs
 * are), holding the tabs the user put in it and sections of its own. It stands at the top of the
 * rail, or inside `parent`; with `folder`, under that folder's heading there (where a session
 * working in that folder would stand). With `byFolder`, the tabs in it are grouped by the folders
 * they work in, as the rail's own are, and a section inside it may stand under one of those.
 */
export const RailSection = z.object({
  id: RailSectionId,
  name: z.string().min(1).max(RAIL_SECTION_NAME_MAX),
  parent: RailSectionId.optional(),
  folder: RailFolder.optional(),
  byFolder: z.boolean().optional(),
  createdAt: Timestamp,
});
export type RailSection = z.infer<typeof RailSection>;

/** A tab the user put in a section, and when: one tab is in one section at most. */
export const RailPlacement = RailItem.extend({ section: RailSectionId, at: Timestamp });
export type RailPlacement = z.infer<typeof RailPlacement>;

/**
 * The rail's sections, every one, and the tabs in them. The primary keeps them, for every app
 * of the user's alike; a tab in none stands under its folder, as it always did.
 */
export const RailLayout = z.object({ sections: z.array(RailSection), items: z.array(RailPlacement) });
export type RailLayout = z.infer<typeof RailLayout>;

/**
 * One of the user's machines as `list_agents` names it for `send_file`: whether it is
 * reachable now, and whether it takes files (an older Cophyla does not).
 */
export const MachineListing = z.object({
  node: NodeId,
  name: z.string(),
  online: z.boolean(),
  files: z.boolean(),
});
export type MachineListing = z.infer<typeof MachineListing>;

/** A folder an agent leads, as list_agents tells it: the name spawn_agent takes, and the machine it is on. */
export const LeadFolder = z.object({
  name: z.string(),
  machine: z.string(),
});
export type LeadFolder = z.infer<typeof LeadFolder>;

/**
 * A sender's permission class, for the parity rule: `bypass` when it runs with no prompts,
 * `prompting` otherwise, and when cophylad cannot tell.
 */
export const AgentMode = z.enum(["bypass", "prompting"]);
export type AgentMode = z.infer<typeof AgentMode>;

/**
 * A connection's far end: the other person, by the GitHub login the server vouched for when
 * the two connected, and their terminal's agent as their Cophyla last said: its name, its
 * harness, whether one runs there now. `seenAt` is when their Cophyla was last reached, or
 * reached this one.
 */
export const ConnectionPeer = z.object({
  user: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  harness: HarnessKind.optional(),
  live: z.boolean().optional(),
  seenAt: Timestamp.optional(),
});
export type ConnectionPeer = z.infer<typeof ConnectionPeer>;

/**
 * Who a message that came in on a connection is from, as the session it reaches is told:
 * the connection, the other person's login, their end's name and its harness. Set by the
 * primary from the connection it came in on, never from what the far end said of itself
 * beyond its name and harness.
 */
export const ConnectionSender = z.object({
  connection: ConnectionId,
  user: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  harness: HarnessKind.optional(),
});
export type ConnectionSender = z.infer<typeof ConnectionSender>;

/**
 * A connection as the agent at this end sees it in `list_agents`: the name to send to
 * (`<user>/<name>`, or the connection's id when two would meet), and the far end as its
 * Cophyla last said; `queued` counts this end's messages waiting for it to be reached.
 */
export const ConnectionListing = z.object({
  connection: ConnectionId,
  alias: z.string().min(1).max(200),
  user: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  harness: HarnessKind.optional(),
  live: z.boolean().optional(),
  seenAt: Timestamp.optional(),
  queued: z.number().int().nonnegative().optional(),
});
export type ConnectionListing = z.infer<typeof ConnectionListing>;

/** `pending` while its invite waits to be used; `active` once both ends keep it; `ended` in the last notice about it. */
export const ConnectionState = z.enum(["pending", "active", "ended"]);
export type ConnectionState = z.infer<typeof ConnectionState>;

/**
 * A connection between one terminal of this user's and one of another Cophyla user's: the
 * agents in the two may message each other, and nothing else of either side is reached. It
 * lives with its terminal (`node`, `terminal`): a `/clear`, a harness started again there, a
 * daemon restart or a machine asleep leave it as it is; the terminal closing, or either side
 * ending it, ends it. A session in no tether terminal is its own end (`session` alone).
 * `session` is the agent session in the terminal now. `name` is this end as the other side
 * sees it. `by` says who made it here: the app or the command line, or the agent through
 * its tools. `queued` counts messages waiting to go either way. A pending one's invite runs
 * out at `expiresAt`.
 */
export const Connection = z.object({
  id: ConnectionId,
  state: ConnectionState,
  node: NodeId,
  terminal: TerminalRef.optional(),
  session: SessionId.optional(),
  name: z.string().optional(),
  peer: ConnectionPeer.optional(),
  by: z.enum(["app", "agent"]),
  createdAt: Timestamp,
  expiresAt: Timestamp.optional(),
  lastAt: Timestamp.optional(),
  sent: z.number().int().nonnegative(),
  received: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative().optional(),
  /** Why it ended, in the notice that says it did. */
  reason: z.string().optional(),
});
export type Connection = z.infer<typeof Connection>;

// ---------------------------------------------------------------------------------------
// Teammates

/** A folder on one of the user's machines, as a teammate's share names it. */
export const TeammatePlace = z.object({ node: NodeId, path: z.string().min(1).max(4096) });
export type TeammatePlace = z.infer<typeof TeammatePlace>;

/** How open a share's agents are: `always`, every agent working in a shared folder; `chosen`, the ones opened by hand. */
export const TeammateOpen = z.enum(["always", "chosen"]);
export type TeammateOpen = z.infer<typeof TeammateOpen>;

/**
 * What one side shares with a teammate. `include`: the folders named, each with every folder
 * under it; `exclude`: every workspace but those named and what is under them, a workspace that
 * appears later shared `closed` until the user opens or excludes it. `opened`: agents opened by
 * hand, under `chosen` or in a closed workspace. A folder the session scope hides is never
 * shared, whatever the share says.
 */
export const TeammateShare = z.object({
  mode: z.enum(["include", "exclude"]),
  folders: z.array(TeammatePlace).max(200),
  open: TeammateOpen,
  opened: z.array(SessionId).max(500).optional(),
  closed: z.array(TeammatePlace).max(500).optional(),
});
export type TeammateShare = z.infer<typeof TeammateShare>;

/** What the teammate shares with this side, as their Cophyla said: how open, and their workspaces by name alone. */
export const TeammateTheirs = z.object({
  open: TeammateOpen,
  workspaces: z.array(z.string().min(1).max(200)).max(500),
});
export type TeammateTheirs = z.infer<typeof TeammateTheirs>;

export const TeammateState = z.enum(["pending", "active", "ended"]);
export type TeammateState = z.infer<typeof TeammateState>;

/**
 * Where a connection between two teammates' agents stands: `asked` while the side whose agent
 * was closed asks its user; `active` once both agents may message each other; `declined` kept a
 * day, so the asking side sees it and the asked side is not asked again for that day. An ended
 * one is dropped, and said once in the teammate's next notice.
 */
export const TeammateConnectionState = z.enum(["asked", "active", "declined"]);
export type TeammateConnectionState = z.infer<typeof TeammateConnectionState>;

/** The other side's agent in a teammate connection: its session on their side, its alias there, its harness and its workspace's name. */
export const TeammateConnectionAgent = z.object({
  session: SessionId,
  name: z.string().min(1).max(120),
  harness: HarnessKind.optional(),
  workspace: z.string().max(200).optional(),
});
export type TeammateConnectionAgent = z.infer<typeof TeammateConnectionAgent>;

/**
 * One agent of this side's joined to one of a teammate's, so the two message each other both
 * ways and no other agent is let in. `session` is this side's agent; `agent` theirs. `by`: which
 * side made it, or asked for it. An ask runs out at `expiresAt`, a decline is forgotten then.
 */
export const TeammateConnection = z.object({
  id: TeammateConnectionId,
  state: TeammateConnectionState,
  session: SessionId,
  agent: TeammateConnectionAgent,
  by: z.enum(["us", "them"]),
  createdAt: Timestamp,
  expiresAt: Timestamp.optional(),
  activeAt: Timestamp.optional(),
  reason: z.string().max(300).optional(),
});
export type TeammateConnection = z.infer<typeof TeammateConnection>;

/**
 * Another Cophyla user made a teammate: a standing link between the two accounts' primaries,
 * through which each side's agents reach the other's in the folders they share. `user` is
 * their GitHub login, as the server vouched (absent while the code waits). A pending one's code
 * runs out at `expiresAt`. `queued` counts messages waiting to go, either way; `reason`, in the
 * last notice about one, why it ended.
 */
export const Teammate = z.object({
  id: TeammateId,
  state: TeammateState,
  user: z.string().min(1).max(64).optional(),
  share: TeammateShare,
  theirs: TeammateTheirs.optional(),
  createdAt: Timestamp,
  expiresAt: Timestamp.optional(),
  acceptedAt: Timestamp.optional(),
  lastAt: Timestamp.optional(),
  seenAt: Timestamp.optional(),
  sent: z.number().int().nonnegative(),
  received: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative().optional(),
  /** This side's agents joined to one of theirs, asked for, or declined lately. */
  connections: z.array(TeammateConnection).max(500).optional(),
  reason: z.string().optional(),
  /** The teams both are in, which make what each shares with the other: none for one made with a code alone. */
  teams: z.array(TeamId).max(200).optional(),
});
export type Teammate = z.infer<typeof Teammate>;

/**
 * An open agent of a teammate's, or one connected to the caller, as `list_agents` gives it: the
 * name to send to (`<user>/<name>`), its harness, the name of its workspace (never a path or a
 * machine), how it stands, what it is for and its focus, as their Cophyla last said.
 * `connected`: a teammate connection joins it to the caller.
 */
export const TeammateListing = z.object({
  teammate: TeammateId,
  alias: z.string().min(1).max(200),
  user: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  harness: HarnessKind.optional(),
  workspace: z.string().max(200).optional(),
  status: SessionStatus.optional(),
  intent: z.string().max(300).optional(),
  focus: Focus.optional(),
  connected: z.boolean().optional(),
});
export type TeammateListing = z.infer<typeof TeammateListing>;

/** Who a message from a teammate's agent is from, as the session it reaches records it; set from the teammate, not the far end's word. */
export const TeammateSender = z.object({
  teammate: TeammateId,
  user: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  harness: HarnessKind.optional(),
});
export type TeammateSender = z.infer<typeof TeammateSender>;

// ---------------------------------------------------------------------------------------
// Teams

/** Someone's place in a team: the owner, an admin (adds and takes out people), or a member. */
export const TeamMemberRole = z.enum(["owner", "admin", "member"]);
export type TeamMemberRole = z.infer<typeof TeamMemberRole>;

/**
 * A person in a team as this side shows them: their login, their role, when they joined and
 * who invited them; `you` for this side's user. `teammate` is the link this side holds with
 * them, which every member holds with every other; `linked` while it reaches their Cophyla.
 * `theirs`: what they share with this team, as their side said (their workspaces by name).
 */
export const TeamMember = z.object({
  user: z.string().min(1).max(64),
  role: TeamMemberRole,
  joinedAt: Timestamp,
  invitedBy: z.string().max(64).optional(),
  you: z.boolean().optional(),
  teammate: TeammateId.optional(),
  linked: z.boolean().optional(),
  theirs: TeammateTheirs.optional(),
});
export type TeamMember = z.infer<typeof TeamMember>;

/** An invite into a team still open: for whom, who made it, and until when. */
export const TeamInvite = z.object({ id: TeamInviteId, user: z.string().min(1).max(64), by: z.string().max(64), at: Timestamp, expiresAt: Timestamp });
export type TeamInvite = z.infer<typeof TeamInvite>;

/**
 * A team: people who work together, each a teammate of every other, with a chat everyone in
 * it is in (`chat`). `role` is this side's user's; `share` what this side shares with the team.
 * Its member list is a chain of changes each signed by whoever made it, which this side checks
 * whole; `warning` says when it could not, or when another member's copy disagrees.
 */
export const Team = z.object({
  id: TeamId,
  name: z.string().min(1).max(80),
  purpose: z.string().max(300).optional(),
  chat: GroupId,
  role: TeamMemberRole,
  members: z.array(TeamMember).max(50),
  invites: z.array(TeamInvite).max(200),
  share: TeammateShare,
  ended: z.object({ at: Timestamp, by: z.string().max(64) }).optional(),
  warning: z.string().max(300).optional(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Team = z.infer<typeof Team>;

/**
 * An invite waiting for this side's user to take or turn down: one a teammate's Cophyla handed
 * over (`via: teammate`), or one pasted and looked at (`via: code`). `people` are who is in the
 * team, as its checked chain says.
 */
export const TeamOffer = z.object({
  id: TeamInviteId,
  team: TeamId,
  name: z.string().min(1).max(80),
  purpose: z.string().max(300).optional(),
  by: z.string().max(64),
  people: z.array(z.object({ user: z.string().min(1).max(64), role: TeamMemberRole })).max(50),
  via: z.enum(["teammate", "code"]),
  at: Timestamp,
  expiresAt: Timestamp,
});
export type TeamOffer = z.infer<typeof TeamOffer>;

// ---------------------------------------------------------------------------------------
// Group chats

/** How an agent member is told of posts: every post, gathered when it is free, or only the ones that tag it. */
export const GroupNotify = z.enum(["all", "tags"]);
export type GroupNotify = z.infer<typeof GroupNotify>;

/** A member's key, the same on every side: `agent:<sess_…>`, or `person:<account>` (`person:me` for this side's user while signed out). */
export const GroupMemberKey = z.string().min(1).max(120);

/**
 * A member of a group chat as this side shows it. An agent is its session record, so a
 * `/clear`, a restarted harness and a resume keep it; `gone` while its session has ended.
 * `handle` is what it is tagged by here; `user` its owner's login (absent for this side's own
 * while signed out); `mine` an agent of this side's user, whose `notify` this side sets.
 * `readTo` is the number of the last post it read; `held` says its notices wait in its own
 * terminal (Claude holds a message into a session that bypasses prompts until the bypass
 * switch is on).
 */
export const GroupMember = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("agent"),
    key: GroupMemberKey,
    session: SessionId,
    user: z.string().max(64).optional(),
    handle: z.string().min(1).max(200),
    harness: HarnessKind,
    workspace: z.string().max(200).optional(),
    notify: GroupNotify,
    readTo: z.number().int().nonnegative(),
    unread: z.number().int().nonnegative(),
    mine: z.boolean().optional(),
    gone: z.boolean().optional(),
    focus: Focus.optional(),
    held: z.boolean().optional(),
    addedBy: z.string().max(64),
    addedAt: Timestamp,
  }),
  z.object({
    kind: z.literal("person"),
    key: GroupMemberKey,
    user: z.string().min(1).max(64),
    readTo: z.number().int().nonnegative(),
    me: z.boolean().optional(),
  }),
]);
export type GroupMember = z.infer<typeof GroupMember>;

/**
 * A group chat as this side keeps it: its name and purpose (one line on what it is for), who
 * made it, the notify setting a new agent member starts with, the members, where the rail puts
 * it on this side (`home`, the folder of the first of this side's agents added), and this side's
 * user's unread and tagged counts. An ended one is read only.
 */
export const Group = z.object({
  id: GroupId,
  name: z.string().min(1).max(80),
  purpose: z.string().max(300).optional(),
  by: z.string().min(1).max(64),
  notify: GroupNotify,
  members: z.array(GroupMember),
  home: TeammatePlace.optional(),
  unread: z.number().int().nonnegative(),
  tagged: z.number().int().nonnegative(),
  lastAt: Timestamp.optional(),
  ended: z.object({ at: Timestamp, by: z.string().max(64) }).optional(),
  createdAt: Timestamp,
  /** The team it belongs to, which the rail puts it under; `teamChat` for the chat everyone in the team is in. */
  team: TeamId.optional(),
  teamChat: z.boolean().optional(),
});
export type Group = z.infer<typeof Group>;

/** Whom a post tags: one member, or everyone, every agent or every person in the group. */
export const GroupMention = z.union([z.object({ member: GroupMemberKey }), z.object({ all: z.enum(["everyone", "agents", "users"]) })]);
export type GroupMention = z.infer<typeof GroupMention>;

/** Who wrote a post: an agent member, a person, or cophyla itself (who joined or left). */
export const GroupPostFrom = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), key: GroupMemberKey, session: SessionId, user: z.string().max(64).optional(), handle: z.string().min(1).max(200), harness: HarnessKind }),
  z.object({ kind: z.literal("person"), key: GroupMemberKey, user: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("cophyla") }),
]);
export type GroupPostFrom = z.infer<typeof GroupPostFrom>;

/**
 * The most bytes a photo in a group chat holds: what an agent is shown whole, base64'd under the
 * five megabytes a model takes in one image.
 */
export const GROUP_PHOTO_MAX_BYTES = 3.5 * 1024 * 1024;
/** The longest side a photo may have, in pixels. */
export const GROUP_PHOTO_MAX_SIDE = 8000;
/** The most photos one post carries, and the most files. */
export const GROUP_POST_PHOTOS_MAX = 4;
export const GROUP_POST_FILES_MAX = 4;
/** What a photo may be: JPEG, PNG, WebP or GIF, which every view and model draws. */
export const GroupPhotoType = z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]);
export type GroupPhotoType = z.infer<typeof GroupPhotoType>;

/**
 * A photo in a post: its bytes are kept by every side of the group (the side that wrote it, and
 * each other side once it fetched them), and read with `group.photo`. `name` is the file it
 * came from, when it did.
 */
export const GroupPhoto = z.object({
  id: GroupPhotoId,
  type: GroupPhotoType,
  bytes: z.number().int().positive().max(GROUP_PHOTO_MAX_BYTES),
  width: z.number().int().positive().max(GROUP_PHOTO_MAX_SIDE),
  height: z.number().int().positive().max(GROUP_PHOTO_MAX_SIDE),
  name: z.string().min(1).max(255).optional(),
});
export type GroupPhoto = z.infer<typeof GroupPhoto>;

/**
 * A file or a folder attached to a post. It stays where it was posted from, on the machine of
 * the side that wrote the post, and a member who wants it saves a copy (`group.file.save`, an
 * agent's `get_file`), which is pulled from there then, as it is then: that machine must be on.
 * `bytes` and `files` are what it held when it was posted. `machine` names that machine, for
 * the side that holds it alone; one an app uploaded is kept on that side's primary.
 */
export const GroupFile = z.object({
  id: GroupFileId,
  name: z.string().min(1).max(255),
  kind: z.enum(["file", "folder"]),
  bytes: z.number().int().nonnegative(),
  files: z.number().int().nonnegative().optional(),
  machine: z.string().min(1).max(80).optional(),
});
export type GroupFile = z.infer<typeof GroupFile>;

/**
 * One post in a group chat, as this side shows it: `n` its number here, in the order it
 * arrived, so one that came late after a disconnect is unread rather than skipped; `text` with
 * each tag written as this side names the member; `expectsReply` until a reply comes
 * (`answered`); `acks`, the handles that gave it a thumbs up; its `photos` and `files`. A post
 * with a photo or a file may have no text.
 */
export const GroupPost = z.object({
  id: GroupPostId,
  group: GroupId,
  n: z.number().int().positive(),
  from: GroupPostFrom,
  text: z.string().max(20_000),
  mentions: z.array(GroupMention),
  replyTo: GroupPostId.optional(),
  expectsReply: z.boolean().optional(),
  answered: z.boolean().optional(),
  acks: z.array(z.string().max(200)),
  photos: z.array(GroupPhoto).max(GROUP_POST_PHOTOS_MAX).optional(),
  files: z.array(GroupFile).max(GROUP_POST_FILES_MAX).optional(),
  at: Timestamp,
});
export type GroupPost = z.infer<typeof GroupPost>;

// ---------------------------------------------------------------------------------------
// Agent conversations

/**
 * The other end of a message in an agent's conversation: another of the user's agents
 * (`session`), named as the message named it then, with its harness, machine and folder; or
 * another person's agent, `<user>/<name>`, a teammate's or one on a connection.
 */
export const TalkParty = z.object({
  session: SessionId.optional(),
  name: z.string().min(1).max(200),
  harness: HarnessKind.optional(),
  machine: z.string().max(80).optional(),
  folder: z.string().max(200).optional(),
  user: z.string().min(1).max(64).optional(),
  teammate: TeammateId.optional(),
  connection: ConnectionId.optional(),
});
export type TalkParty = z.infer<typeof TalkParty>;

/**
 * Where a message stands, as its send was answered: `sent`; `held` in the receiving terminal;
 * `pending` on the user's approval; `queued` until the other person's Cophyla is reached;
 * `waiting` for an agent to run in the connection's terminal; `focus` held for a receiver in
 * focus; `failed` when it never arrived.
 */
export const TalkStatus = z.enum(["sent", "held", "pending", "queued", "waiting", "focus", "failed"]);
export type TalkStatus = z.infer<typeof TalkStatus>;

/** The longest text a conversation keeps of one message. */
export const TALK_TEXT_MAX = 16_000;

/**
 * One message in an agent session's conversation with other agents, as the primary keeps it:
 * `n` its number in that session's conversation, `out` one the session sent and `in` one it
 * took in, `with` the other end. A message between two of the user's own agents is in both
 * conversations, out in one and in in the other, under the same `id`. `lead` when it went as
 * the user's words (the sender leads the receiver); `report` when cophyla carried a led
 * session's last words to its leader; `why` a failed one's reason.
 */
export const TalkMessage = z.object({
  session: SessionId,
  n: z.number().int().positive(),
  id: z.string().min(1).max(64),
  dir: z.enum(["in", "out"]),
  with: TalkParty,
  text: z.string().max(20_000),
  replyTo: z.string().max(64).optional(),
  lead: z.literal(true).optional(),
  report: z.literal(true).optional(),
  status: TalkStatus.optional(),
  why: z.string().max(300).optional(),
  at: Timestamp,
});
export type TalkMessage = z.infer<typeof TalkMessage>;

/** A session's conversation at a glance: its last message's number, the last the user read, what is unread, and when the last came. */
export const TalkSummary = z.object({
  session: SessionId,
  n: z.number().int().nonnegative(),
  readTo: z.number().int().nonnegative(),
  unread: z.number().int().nonnegative(),
  lastAt: Timestamp.optional(),
});
export type TalkSummary = z.infer<typeof TalkSummary>;

// ---------------------------------------------------------------------------------------
// Tracker

/**
 * Where something the user asked an agent stands: `open` while nothing the agent said answers
 * it, `partial` once something answers part of it, `answered` once it is answered whole.
 */
export const TrackedStatus = z.enum(["open", "partial", "answered"]);
export type TrackedStatus = z.infer<typeof TrackedStatus>;

/** A message of the agent's that answers a tracked ask, in part or whole: its event in the session, by seq. */
export const TrackedAnswer = z.object({
  seq: z.number().int().nonnegative(),
  at: Timestamp,
  status: z.enum(["partial", "answered"]),
});
export type TrackedAnswer = z.infer<typeof TrackedAnswer>;

/** The most answers a tracked ask lists: the first that answered it, as they came. */
export const TRACKED_ANSWERS_MAX = 12;
/** The longest a tracked ask's line may be. */
export const TRACKED_TITLE_MAX = 160;

/**
 * Something the user asked an agent, as the tracker follows it (the app calls it an ask): the
 * session and the user's turn it was asked in (`seq`), what was asked in a line, where it
 * stands, and the agent's messages that answer it. `marked` when the user set where it stands
 * by hand, which the judging then leaves; `dismissed` is the last word about it.
 */
export const Tracked = z.object({
  id: TrackedId,
  session: SessionId,
  seq: z.number().int().nonnegative(),
  title: z.string().min(1).max(TRACKED_TITLE_MAX),
  status: TrackedStatus,
  marked: z.boolean().optional(),
  answers: z.array(TrackedAnswer).max(TRACKED_ANSWERS_MAX),
  dismissed: z.boolean().optional(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Tracked = z.infer<typeof Tracked>;

/**
 * Whether the tracker can judge now: `ok`, `limited` while the account it judges with is at a
 * usage limit, `unavailable` when no judge runs (no signed-in Claude account, or it fails), with
 * a line for the user.
 */
export const TrackerHealth = z.object({
  state: z.enum(["ok", "limited", "unavailable"]),
  detail: z.string().max(300).optional(),
  at: Timestamp,
});
export type TrackerHealth = z.infer<typeof TrackerHealth>;

/**
 * The tracker as the user set it: on for every session or for none (`on`), each session's own
 * switch over that (`sessions`, by id: true on, false off), and the Claude account it judges
 * with (`profile`; the usual one when absent). `health` says how the judging goes.
 */
export const TrackerState = z.object({
  on: z.boolean(),
  sessions: z.record(z.string(), z.boolean()),
  profile: ProfileId.optional(),
  health: TrackerHealth.optional(),
});
export type TrackerState = z.infer<typeof TrackerState>;

// ---------------------------------------------------------------------------------------
// Notes

/** The longest a note's title may be: one line, read alone in a list. */
export const NOTE_TITLE_MAX = 80;
/** The longest a note's detail may be: a few lines of markdown. */
export const NOTE_DETAIL_MAX = 1000;
/** How much of the user's answer a note keeps. */
export const NOTE_ANSWER_MAX = 300;

/** The user's message that answered a note: its event in the session (`seq`), and its start. */
export const NoteAnswer = z.object({
  at: Timestamp,
  seq: z.number().int().nonnegative(),
  text: z.string().max(NOTE_ANSWER_MAX),
});
export type NoteAnswer = z.infer<typeof NoteAnswer>;

/**
 * Something an agent left the user to read (`notify_user`), so it is not lost in its output: the
 * session and the point in it the note opens at (`seq`: the agent's tool call once it is
 * written, `call` its id), what it says, whether it waits for the user's answer and whether it
 * is urgent. `read` when the user read it; `answered` by the user's next message to that session
 * when it waits for one; `dismissed` is the last word about it. Open while it waits for an answer
 * not given yet, or else is not read, and is not dismissed.
 */
export const Note = z.object({
  id: NoteId,
  session: SessionId,
  seq: z.number().int().nonnegative(),
  call: z.string().max(200).optional(),
  title: z.string().min(1).max(NOTE_TITLE_MAX),
  detail: z.string().max(NOTE_DETAIL_MAX).optional(),
  needsAnswer: z.boolean(),
  urgent: z.boolean(),
  at: Timestamp,
  read: Timestamp.optional(),
  answered: NoteAnswer.optional(),
  dismissed: z.boolean().optional(),
});
export type Note = z.infer<typeof Note>;

/** The longest address a web tab takes. */
export const WEB_TAB_URL_MAX = 8192;

/**
 * A web page open in a tab of the desktop app on the machine an agent runs on, beside its chat:
 * the user's own (`by: "user"`) or opened by the agent's Playwright (`by: "agent"`), which drives
 * the session's tabs. `url`, `title` and `loading` are what the tab last said; `target` is the
 * tab's id in the browser's debugging protocol, once the app has opened it. `closed` is the last
 * word about a tab.
 */
export const WebTab = z.object({
  id: WebTabId,
  session: SessionId,
  url: z.string().max(WEB_TAB_URL_MAX),
  title: z.string().max(500).optional(),
  loading: z.boolean().optional(),
  target: z.string().max(100).optional(),
  by: z.enum(["user", "agent"]),
  at: Timestamp,
  closed: z.literal(true).optional(),
});
export type WebTab = z.infer<typeof WebTab>;

/**
 * Where a web link clicked in an agent's chat opens, in the desktop app that opens web tabs:
 * `localhost` in a web tab beside the chat for a page on the agent's machine (localhost, a name
 * under it, 127.x.x.x, [::1], 0.0.0.0) and in the user's browser for the rest, `all` in a web
 * tab for every http and https link, `browser` in the user's browser for every one.
 */
export const WebTabsLinks = z.enum(["localhost", "all", "browser"]);
export type WebTabsLinks = z.infer<typeof WebTabsLinks>;

/** The web tabs' settings on a machine: where links in its agents' chats open (`localhost` unless the user picked another). */
export const WebTabsSettings = z.object({ links: WebTabsLinks });
export type WebTabsSettings = z.infer<typeof WebTabsSettings>;

/** Whether a note is open: waiting for an answer not given yet, or else not read, and not dismissed. */
export function noteOpen(n: Pick<Note, "needsAnswer" | "read" | "answered" | "dismissed">): boolean {
  if (n.dismissed) return false;
  return n.needsAnswer ? !n.answered : n.read === undefined;
}

/** Whether agents may leave the user notes (`notify_user`): on unless the user switched it off. */
export const NotesState = z.object({ on: z.boolean() });
export type NotesState = z.infer<typeof NotesState>;

// ---------------------------------------------------------------------------------------
// Transfer

/**
 * Where a transfer stands: `queued` behind another one to the same machine, `running`,
 * `waiting` for the sending machine to be reachable again (it carries on where it stopped),
 * `done`, `failed` (what came is kept for a retry until it is dismissed), `cancelled` (what
 * came is gone).
 */
export const TransferState = z.enum(["queued", "running", "waiting", "done", "failed", "cancelled"]);
export type TransferState = z.infer<typeof TransferState>;

/** The way a transfer's bytes go, at the slowest of its hops: the LAN, a data channel, or the server's relay. */
export const TransferVia = z.enum(["lan", "direct", "relay"]);
export type TransferVia = z.infer<typeof TransferVia>;

/** Who started a transfer: the user in an app, or an agent session through its `send_file` tool. */
export const TransferBy = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user") }),
  z.object({ kind: z.literal("agent"), alias: z.string().min(1).max(200), session: SessionId }),
]);
export type TransferBy = z.infer<typeof TransferBy>;

/**
 * A transfer from another person: their login, and the name of their agent that sent it when
 * one did. Its bytes come from their Cophyla through this user's primary, over the relay;
 * `from.node` is the primary, `from.path` the name it has there.
 */
export const TransferPeer = z.object({ user: z.string().min(1).max(64), agent: z.string().min(1).max(200).optional() });
export type TransferPeer = z.infer<typeof TransferPeer>;

/** The most a transfer's reason holds: a line, not a note. */
export const TRANSFER_REASON_MAX = 120;

/** Why a transfer was sent, in a few words, as the user reads it beside its name: `nightly backup of fauna-core`. */
export const TransferReason = z.string().min(1).max(TRANSFER_REASON_MAX);

/**
 * A file or a folder sent from one of the user's machines (`from`) to a folder on another
 * (`to.dir`), kept by the receiving machine, which pulls it. `name` is the file's or the
 * folder's own name. `to.path` is where it landed, once it is done: the first of `name`,
 * `name (1)`, … that was free, never over anything. `reason` is why it was sent, when the
 * sender said: an agent's `send_file` asks for one. `total` and `bytes` count the bytes to
 * send and the bytes come; a folder counts its files too (`files`). `rate` is bytes a second
 * lately, while it runs. `via` is the slowest way its bytes take. `error` says why it failed,
 * or what it waits for. `peer` is the other person it came from, when it did. `dismissed` is its
 * last row: the user took it off the list.
 */
export const Transfer = z.object({
  id: TransferId,
  from: z.object({ node: NodeId, path: z.string().min(1) }),
  to: z.object({ node: NodeId, dir: z.string().min(1), path: z.string().optional() }),
  kind: z.enum(["file", "folder"]),
  name: z.string().min(1),
  reason: TransferReason.optional(),
  total: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  files: z.object({ done: z.number().int().nonnegative(), total: z.number().int().nonnegative() }).optional(),
  state: TransferState,
  error: z.string().optional(),
  via: TransferVia.optional(),
  rate: z.number().nonnegative().optional(),
  by: TransferBy,
  peer: TransferPeer.optional(),
  startedAt: Timestamp,
  endedAt: Timestamp.optional(),
  dismissed: z.literal(true).optional(),
});
export type Transfer = z.infer<typeof Transfer>;

/** The harnesses the chat's own session runs on. */
export const AssistantHarness = z.enum(["claude", "codex"]);
export type AssistantHarness = z.infer<typeof AssistantHarness>;

/**
 * Where the chat's own session stands: `off` on a node that runs no brain, `unavailable` with
 * no signed-in profile to run it under, `starting` until its harness is up, `idle` or `busy`
 * while it runs, `down` when its program went and is being started again.
 */
export const AssistantStatus = z.enum(["off", "unavailable", "starting", "idle", "busy", "down"]);
export type AssistantStatus = z.infer<typeof AssistantStatus>;

/**
 * The chat's own session as a view shows it: the harness and the account it runs under, the
 * model and effort it was started with, the context it has used against the size it compacts
 * at, and the terminal it runs in when it has one. `chosen` is what the user picked in the
 * app, each part absent while cophylad picks it.
 */
export const AssistantState = z.object({
  status: AssistantStatus,
  harness: AssistantHarness.optional(),
  profile: ProfileId.optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
  context: z.object({ used: z.number().int().nonnegative(), limit: z.number().int().positive() }).optional(),
  terminal: TerminalRef.optional(),
  /** The session the chat runs in, where it is running: what `session.models` and `session.setModel` take. */
  session: SessionId.optional(),
  chosen: z.object({ harness: AssistantHarness.optional(), profile: ProfileId.optional() }).optional(),
  /** Why it is unavailable or down, in a line for the user. */
  detail: z.string().optional(),
});
export type AssistantState = z.infer<typeof AssistantState>;

export const TerminalStatus = z.enum(["running", "exited"]);
export type TerminalStatus = z.infer<typeof TerminalStatus>;

/**
 * A program a tether host holds in a pseudo-terminal on a node: a harness session's own
 * terminal, or any program at all. Its screen can be opened in a view.
 */
export const Terminal = z.object({
  /** The host's own id for it. */
  id: z.string(),
  node: NodeId,
  host: z.string(),
  name: z.string().optional(),
  argv0: z.string(),
  cwd: z.string(),
  pid: z.number().int().positive().optional(),
  cols: z.number().int().positive(),
  rows: z.number().int().positive(),
  /** The title its program set, without the spinner an agent CLI turns before it: a title that only spins is not a change. */
  title: z.string().optional(),
  status: TerminalStatus,
  exitCode: z.number().int().optional(),
  /** The harness session running in it, when one is. */
  session: SessionId.optional(),
  /** It shows that harness's agents screen (its background jobs), not a session. */
  agents: HarnessKind.optional(),
  /** An agent CLI runs in it that no session stands for yet: a Codex or Muse CLI before its first prompt. */
  harness: HarnessKind.optional(),
  /** Terminal windows attached to it. */
  windows: z.number().int().nonnegative(),
  startedAt: Timestamp,
});
export type Terminal = z.infer<typeof Terminal>;

export const SessionEventKind = z.enum([
  "status",
  "user_turn",
  "assistant_text",
  "tool_call",
  "tool_result",
  "ask",
  "notification",
  "ended",
]);
export type SessionEventKind = z.infer<typeof SessionEventKind>;

export const SessionEvent = z.object({
  session: SessionId,
  seq: z.number().int().nonnegative(),
  at: Timestamp,
  kind: SessionEventKind,
  payload: z.unknown(),
  raw: z.unknown().optional(),
});
export type SessionEvent = z.infer<typeof SessionEvent>;

// ---------------------------------------------------------------------------------------
// Task

export const TaskStatus = z.enum(["pending", "ready", "active", "paused", "blocked", "done", "cancelled"]);
export type TaskStatus = z.infer<typeof TaskStatus>;

export const TaskPriority = z.enum(["low", "normal", "high"]);
export type TaskPriority = z.infer<typeof TaskPriority>;

export const TaskTrigger = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("at"), at: Timestamp }),
  /** `tz` is an IANA zone; the platform's own when absent. */
  z.object({ kind: z.literal("cron"), expr: z.string(), tz: z.string().optional() }),
  z.object({ kind: z.literal("event"), name: z.string(), match: z.record(z.string(), z.unknown()).optional() }),
]);
export type TaskTrigger = z.infer<typeof TaskTrigger>;

export const TaskBlocker = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user") }),
  z.object({ kind: z.literal("ask"), ask: AskId }),
  z.object({ kind: z.literal("task"), task: TaskId }),
  z.object({ kind: z.literal("session"), session: SessionId }),
]);
export type TaskBlocker = z.infer<typeof TaskBlocker>;

export const Task = z.object({
  id: TaskId,
  title: z.string(),
  detail: z.string().optional(),
  workspace: WorkspaceId.optional(),
  thread: ThreadId.optional(),
  parent: TaskId.optional(),
  createdBy: Principal,
  status: TaskStatus,
  priority: TaskPriority,
  trigger: TaskTrigger.optional(),
  recurring: z.boolean().optional(),
  blocker: TaskBlocker.optional(),
  sessions: z.array(SessionId),
  result: z.object({ summary: z.string() }).optional(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  completedAt: Timestamp.optional(),
});
export type Task = z.infer<typeof Task>;

// ---------------------------------------------------------------------------------------
// Listener

/** A node resource, as pressure and metric conditions name it. */
export const PressureResource = z.enum(["cpu", "memory", "gpu", "vram"]);
export const PressureLevel = z.enum(["normal", "warn", "critical"]);

/**
 * What a listener hears. The session kinds are read off the session's events: `session.idle`
 * is idle and done, `session.waiting` idle but waiting on its shells or the user, `session.said`
 * its assistant text, `session.tool` a tool call. `metric` is a condition on the node's samples,
 * `custom` an event a hook raised.
 */
export const ListenerKind = z.enum([
  "session.started",
  "session.idle",
  "session.waiting",
  "session.ask",
  "session.said",
  "session.tool",
  "session.ended",
  "task.ready",
  "node.pressure",
  "node.joined",
  "node.left",
  "metric",
  "custom",
]);
export type ListenerKind = z.infer<typeof ListenerKind>;

/** What a fire does: a turn now, a note for the brain's next turn, or a turn with no tools that tells the user in a line or two. */
export const ListenerDelivery = z.enum(["wake", "note", "notify"]);
export type ListenerDelivery = z.infer<typeof ListenerDelivery>;

/** A resource past a line for a while: every sample of the last `forS` seconds above (or below) `pct` percent. */
export const MetricCondition = z.object({
  resource: PressureResource,
  above: z.number().min(0).max(100).optional(),
  below: z.number().min(0).max(100).optional(),
  forS: z.number().int().positive().max(3600),
});
export type MetricCondition = z.infer<typeof MetricCondition>;

/** What a listener hears, without the platform's bookkeeping: what `listener.add` takes. */
export const ListenerSpec = z.object({
  on: z.array(ListenerKind).min(1),
  /** Filters, all optional; an absent one matches anything. */
  session: SessionId.optional(),
  workspace: WorkspaceId.optional(),
  harness: HarnessKind.optional(),
  origin: SessionOrigin.optional(),
  node: NodeId.optional(),
  task: TaskId.optional(),
  /** `session.tool`: the tool's name. */
  tool: z.string().optional(),
  /** `node.pressure`: the level reached. */
  level: PressureLevel.optional(),
  /** `custom`: the event's name, and the payload values it must have (a shallow match, as a task trigger's). */
  name: z.string().optional(),
  match: z.record(z.string(), z.unknown()).optional(),
  /** Required when `on` has `metric`; its node is `node`, the primary when absent. */
  metric: MetricCondition.optional(),
  deliver: ListenerDelivery,
  /** Fires left; unlimited when absent. The listener is removed when it reaches 0. */
  times: z.number().int().nonnegative().optional(),
  /** The fewest seconds between two fires. */
  cooldownS: z.number().int().nonnegative().optional(),
  /** A task or session id: the listener is removed when that task settles or that session ends. */
  until: z.union([TaskId, SessionId]).optional(),
  /** One line from the brain: why it listens, shown in the fire's seed and in the app's settings. */
  why: z.string().min(1).max(200),
  /**
   * The user's message this listener serves: the request whose result its fires bring back.
   * Set by the brain, not the model; the node reads a fire's result out by how and where that
   * message was asked (config.toml's `[speech]`).
   */
  asked: MessageId.optional(),
});
export type ListenerSpec = z.infer<typeof ListenerSpec>;

export const Listener = ListenerSpec.extend({
  id: ListenerId,
  createdAt: Timestamp,
  fired: z.number().int().nonnegative(),
  lastFiredAt: Timestamp.optional(),
});
export type Listener = z.infer<typeof Listener>;

// ---------------------------------------------------------------------------------------
// Thread, Message, Source, Hit

export const Thread = z.object({
  id: ThreadId,
  topic: z.string().optional(),
  startedAt: Timestamp,
  endedAt: Timestamp.optional(),
  workspace: WorkspaceId.optional(),
  summary: z.string().optional(),
  tags: Tags,
  sessions: z.array(SessionId),
});
export type Thread = z.infer<typeof Thread>;

export const LineRange = z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]);

export const Source = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("file"), node: NodeId, path: z.string(), lines: LineRange.optional() }),
  z.object({ kind: z.literal("session"), session: SessionId, seq: LineRange.optional() }),
  z.object({ kind: z.literal("thread"), thread: ThreadId, message: MessageId.optional() }),
  z.object({ kind: z.literal("memory"), name: z.string(), lines: LineRange.optional() }),
]);
export type Source = z.infer<typeof Source>;

export const FileRef = z.object({ node: NodeId, path: z.string(), line: z.number().int().positive().optional() });
export type FileRef = z.infer<typeof FileRef>;

export const MessageRole = z.enum(["user", "orchestrator", "system"]);
export type MessageRole = z.infer<typeof MessageRole>;

export const MessageSource = z.enum(["ui", "controller", "voice", "brain", "gate"]);
export type MessageSource = z.infer<typeof MessageSource>;

/** A block as stored and streamed: quotes carry their expanded text and source. */
export const ContentBlock = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("quote"),
    text: z.string(),
    source: Source.optional(),
    /** The citation did not resolve; `text` is the block's own and a view marks it. */
    unresolved: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("ref"),
    session: SessionId.optional(),
    thread: ThreadId.optional(),
    task: TaskId.optional(),
    ask: AskId.optional(),
    audit: AuditId.optional(),
    file: FileRef.optional(),
  }),
  z.object({ type: z.literal("audio") }),
]);
export type ContentBlock = z.infer<typeof ContentBlock>;

/** One thing an orchestrator's turn did or is doing, in the user's words: "Reading plan.md" while it runs, "Read plan.md" once it has. */
export const TurnStep = z.object({
  text: z.string().max(200),
  status: z.enum(["running", "done", "failed"]),
});
export type TurnStep = z.infer<typeof TurnStep>;

export const Message = z.object({
  id: MessageId,
  thread: ThreadId,
  at: Timestamp,
  role: MessageRole,
  source: MessageSource,
  content: z.array(ContentBlock),
  streaming: z.boolean().optional(),
  /** An orchestrator's reply: what its turn did to get there, oldest first. */
  steps: z.array(TurnStep).optional(),
});
export type Message = z.infer<typeof Message>;

export const Corpus = z.enum(["thread", "session", "memory"]);
export type Corpus = z.infer<typeof Corpus>;

export const Hit = z.object({
  corpus: Corpus,
  source: Source,
  workspace: WorkspaceId.optional(),
  at: Timestamp,
  snippet: z.string(),
  tags: Tags,
  score: z.number(),
});
export type Hit = z.infer<typeof Hit>;

// ---------------------------------------------------------------------------------------
// Ask

export const AskType = z.enum(["permission", "input", "choice"]);
export type AskType = z.infer<typeof AskType>;

export const AskSource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("harness"), session: SessionId }),
  z.object({ kind: z.literal("gate"), action: z.string(), principal: Principal }),
  z.object({ kind: z.literal("brain"), task: TaskId.optional() }),
]);
export type AskSource = z.infer<typeof AskSource>;

export const AskOption = z.object({
  id: z.string(),
  label: z.string(),
  /** One line under the label. */
  description: z.string().optional(),
  style: z.enum(["primary", "danger", "default"]).optional(),
});
export type AskOption = z.infer<typeof AskOption>;

/** The reserved option id of a free-text answer on an ask that `allowsText`; the text rides in `AskAnswer.text`. */
export const ASK_TEXT_OPTION = "text";

export const AskStatus = z.enum(["open", "answered", "expired", "cancelled"]);
export type AskStatus = z.infer<typeof AskStatus>;

export const AskAnswerer = z.enum(["user", "brain"]);
export type AskAnswerer = z.infer<typeof AskAnswerer>;

export const Remember = z.enum(["once", "session", "always"]);
export type Remember = z.infer<typeof Remember>;

export const AskAnswer = z.object({
  /** The chosen option id; the reserved id `"text"` (`ASK_TEXT_OPTION`) is a free-text answer carried in `text`. */
  option: z.string(),
  /** Every chosen option id on a `multiple` ask, `option` first. */
  options: z.array(z.string()).optional(),
  text: z.string().optional(),
  by: Principal,
  at: Timestamp,
});
export type AskAnswer = z.infer<typeof AskAnswer>;

export const Ask = z.object({
  id: AskId,
  node: NodeId,
  type: AskType,
  source: AskSource,
  title: z.string(),
  detail: z.string().optional(),
  options: z.array(AskOption),
  /** Several options may be chosen at once. */
  multiple: z.boolean().optional(),
  allowsText: z.boolean().optional(),
  answerableBy: z.array(AskAnswerer),
  status: AskStatus,
  answer: AskAnswer.optional(),
  remember: Remember.optional(),
  createdAt: Timestamp,
  expiresAt: Timestamp.optional(),
});
export type Ask = z.infer<typeof Ask>;

// ---------------------------------------------------------------------------------------
// AuditEntry

export const Decision = z.enum(["allow", "deny", "ask"]);
export type Decision = z.infer<typeof Decision>;

export const Outcome = z.enum(["ok", "error", "denied", "cancelled"]);
export type Outcome = z.infer<typeof Outcome>;

export const AuditResult = z.object({
  summary: z.string(),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  body: z.unknown().optional(),
});
export type AuditResult = z.infer<typeof AuditResult>;

export const AuditEntry = z.object({
  id: AuditId,
  node: NodeId,
  at: Timestamp,
  principal: Principal,
  via: ClientId.optional(),
  action: z.string(),
  target: z.string().optional(),
  args: z.unknown(),
  decision: Decision,
  ask: AskId.optional(),
  outcome: Outcome.optional(),
  result: AuditResult.optional(),
  durationMs: z.number().int().nonnegative().optional(),
  thread: ThreadId.optional(),
  task: TaskId.optional(),
  correlation: z.string().optional(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;

// ---------------------------------------------------------------------------------------
// Metrics

export const ProcessOwner = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session"), session: SessionId }),
  z.object({ kind: z.literal("platform") }),
  z.object({ kind: z.literal("brain") }),
  z.object({ kind: z.literal("sidecar"), name: z.string() }),
  z.object({ kind: z.literal("other") }),
]);
export type ProcessOwner = z.infer<typeof ProcessOwner>;

/** One profile's harness tokens and cost, over a sample's span or a range. */
export const ProfileTokens = z.object({
  in: z.number().int().nonnegative(),
  out: z.number().int().nonnegative(),
  cached: z.number().int().nonnegative(),
  cost: z.number().nonnegative().optional(),
});
export type ProfileTokens = z.infer<typeof ProfileTokens>;

/** One of a plan's usage windows: the share of it the login has used, and when it starts over. */
export const LimitWindow = z.object({
  percent: z.number().min(0),
  resetsAt: Timestamp.optional(),
});
export type LimitWindow = z.infer<typeof LimitWindow>;

/** A profile's plan limits as the vendor last reported them: the session (five-hour) window and the weekly one. */
export const ProfileLimits = z.object({
  /** When the vendor reported them. */
  at: Timestamp,
  session: LimitWindow.optional(),
  weekly: LimitWindow.optional(),
});
export type ProfileLimits = z.infer<typeof ProfileLimits>;

export const MetricsSample = z.object({
  node: NodeId,
  at: Timestamp,
  cpu: z.number().min(0),
  memory: z.object({ used: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
  gpu: z
    .array(
      z.object({
        name: z.string(),
        util: z.number().min(0),
        vramUsed: z.number().int().nonnegative(),
        vramTotal: z.number().int().nonnegative(),
      }),
    )
    .optional(),
  processes: z.array(
    z.object({
      pid: z.number().int().nonnegative(),
      parent: z.number().int().nonnegative(),
      name: z.string(),
      cpu: z.number().min(0),
      memory: z.number().int().nonnegative(),
      vram: z.number().int().nonnegative().optional(),
      owner: ProcessOwner,
    }),
  ),
  llm: z.record(z.string(), z.object({ in: z.number().int().nonnegative(), out: z.number().int().nonnegative() })),
  /** Harness session tokens and cost per profile since the previous sample; a rollup sums them over its minute. */
  profiles: z.record(ProfileId, ProfileTokens).optional(),
  /** Each profile's plan limits, the latest known, on every sample: not a delta. */
  limits: z.record(ProfileId, ProfileLimits).optional(),
  /**
   * How late the node's daemon ran what it was due to run since the previous sample, in
   * milliseconds: the median, the 99th percentile and the worst. A rollup keeps the minute's
   * median of medians and its worst.
   */
  loop: z.object({ p50: z.number().nonnegative(), p99: z.number().nonnegative(), max: z.number().nonnegative() }).optional(),
});
export type MetricsSample = z.infer<typeof MetricsSample>;

/** What each profile's sessions spent over a range, summed on the node: the spend panel's base, which live samples add to. */
export const SpendTotals = z.object({
  /** The newest sample the sums include; a sample at or before it is already counted. */
  at: Timestamp,
  profiles: z.record(ProfileId, ProfileTokens),
});
export type SpendTotals = z.infer<typeof SpendTotals>;

// ---------------------------------------------------------------------------------------
// Usage: where the harness sessions' spend went, from each node's spend ledger

/**
 * What a usage report is split and filtered by. `account` a profile id ("" when not known);
 * `project` a session's folder; `session` a Cophyla session id, or `<harness>:<conversation id>`
 * for one Cophyla never tracked; `model` the model id; `agent` who made the calls (`main`, the
 * conversation itself; `sub:<type>`, a sub-agent of that type; `side`, the harness's own calls
 * no transcript holds); `trigger` what started the turn (`typed`, `peer` another agent's
 * message, `task` a background task's notice, `monitor` a Monitor's event, `compact` a
 * compaction's carry-over, `command` a slash command, `side`, `other`); `context` the bucket
 * of the context each call carried ("0" under 100K tokens, "1" to 200K, "2" to 300K, "3" to
 * 500K, "4" past it).
 */
export const UsageDimension = z.enum(["account", "project", "session", "model", "agent", "trigger", "context"]);
export type UsageDimension = z.infer<typeof UsageDimension>;

/** The context buckets' upper bounds, in tokens: a call with this much or more falls in the next. */
export const USAGE_CONTEXT_BOUNDS = [100_000, 200_000, 300_000, 500_000] as const;

/** Keys to keep, per dimension: a row passes when, in every dimension named, its key is one of them. */
export const UsageFilter = z.object({
  account: z.array(z.string()).optional(),
  project: z.array(z.string()).optional(),
  session: z.array(z.string()).optional(),
  model: z.array(z.string()).optional(),
  agent: z.array(z.string()).optional(),
  trigger: z.array(z.string()).optional(),
  context: z.array(z.string()).optional(),
});
export type UsageFilter = z.infer<typeof UsageFilter>;

/** Tokens by kind; `cacheWrite1h` is the part of `cacheWrite` kept an hour. */
export const UsageTokens = z.object({
  in: z.number().nonnegative(),
  out: z.number().nonnegative(),
  cacheRead: z.number().nonnegative(),
  cacheWrite: z.number().nonnegative(),
  cacheWrite1h: z.number().nonnegative(),
});
export type UsageTokens = z.infer<typeof UsageTokens>;

/** Spend summed: its cost at list prices (USD), the model calls and their tokens. */
export const UsageCell = z.object({ cost: z.number().nonnegative(), calls: z.number().int().nonnegative(), tokens: UsageTokens });
export type UsageCell = z.infer<typeof UsageCell>;

/** One key of a dimension and what it spent; `label` names it where the node knows a name (an account's, a session's). */
export const UsageGroup = UsageCell.extend({ key: z.string(), label: z.string().optional() });
export type UsageGroup = z.infer<typeof UsageGroup>;

/** A session's line in the report: its spend and what tells it apart. */
export const UsageSession = UsageGroup.extend({
  harness: z.string(),
  /** The folder it ran in. */
  project: z.string().optional(),
  account: z.string().optional(),
  firstAt: Timestamp,
  lastAt: Timestamp,
  /** What its sub-agents spent of `cost`. */
  subCost: z.number().nonnegative(),
  /** What calls carried of context, on average, in tokens. */
  contextAvg: z.number().nonnegative(),
});
export type UsageSession = z.infer<typeof UsageSession>;

/** One bucket of the series: what one key of the split dimension spent from `at` (an hour, or a local day). */
export const UsagePoint = z.object({ at: Timestamp, key: z.string(), cost: z.number().nonnegative() });
export type UsagePoint = z.infer<typeof UsagePoint>;

/**
 * Where one node's harness sessions spent over a range, with the filter applied to all of it:
 * the totals and those of the same span before it, the series split by one dimension (every
 * key when there are at most twelve, else the twelve that spent most and `other`), every
 * dimension's groups (the fifty that spent most each), the hundred sessions that spent most,
 * and how much less the sub-agents' calls on a costlier model would have cost on Sonnet. `since` is the
 * oldest hour the ledger holds; `filling` while it is still being filled from the transcripts
 * there were before it.
 */
export const UsageReport = z.object({
  node: NodeId,
  from: Timestamp,
  to: Timestamp,
  totals: UsageCell,
  previous: UsageCell,
  split: UsageDimension,
  series: z.array(UsagePoint),
  groups: z.record(UsageDimension, z.array(UsageGroup)),
  sessions: z.array(UsageSession),
  /**
   * What `totals.cost` was spent on: input, output, cache reads (a conversation re-read each
   * call), cache writes, and the harness's side calls, which come as a cost alone.
   */
  costs: z.object({ in: z.number().nonnegative(), out: z.number().nonnegative(), cacheRead: z.number().nonnegative(), cacheWrite: z.number().nonnegative(), side: z.number().nonnegative() }).optional(),
  /** How much less the sub-agents' calls on a costlier model would have cost on Sonnet; absent when none would. */
  sonnetSaves: z.number().nonnegative().optional(),
  since: Timestamp.optional(),
  filling: z.boolean().optional(),
});
export type UsageReport = z.infer<typeof UsageReport>;

// ---------------------------------------------------------------------------------------
// Tools, events, prompts, memory, views

export const ToolSource = z.enum(["builtin", "editable"]);
export type ToolSource = z.infer<typeof ToolSource>;

export const ToolDefinition = z.object({
  name: z.string(),
  description: z.string(),
  schema: JSONSchema,
  source: ToolSource,
  node: NodeId,
  risk: RiskClass,
});
export type ToolDefinition = z.infer<typeof ToolDefinition>;

export const EventDefinition = z.object({
  name: z.string(),
  description: z.string(),
  payload: JSONSchema.optional(),
  source: z.union([z.literal("builtin"), z.object({ hook: z.string() })]),
  node: NodeId,
});
export type EventDefinition = z.infer<typeof EventDefinition>;

export const Prompt = z.object({
  name: z.string(),
  description: z.string().optional(),
  tags: Tags,
  variables: z.array(z.string()).optional(),
  body: z.string(),
  updatedAt: Timestamp,
});
export type Prompt = z.infer<typeof Prompt>;

export const MemoryKind = z.enum(["user", "preference", "decision", "summary", "entity"]);
export type MemoryKind = z.infer<typeof MemoryKind>;

export const Memory = z.object({
  name: z.string(),
  description: z.string().optional(),
  kind: MemoryKind.optional(),
  tags: Tags,
  body: z.string(),
  updatedAt: Timestamp,
});
export type Memory = z.infer<typeof Memory>;

export const Scope = z.enum([
  "chat",
  "sessions:read",
  "sessions:write",
  "tasks:read",
  "tasks:write",
  "asks:answer",
  "voice",
  "views",
  "controllers",
  "nodes",
  "audit:read",
  "metrics:read",
  "account",
  "updates",
  "remote",
  "terminal",
]);
export type Scope = z.infer<typeof Scope>;

export const ViewManifest = z.object({
  id: z.string(),
  name: z.string(),
  entry: z.string(),
  default: z.boolean(),
  source: ToolSource,
  scopes: z.array(Scope).optional(),
  version: z.string().optional(),
});
export type ViewManifest = z.infer<typeof ViewManifest>;

// ---------------------------------------------------------------------------------------
// Access and grants

/** A grant's say in agent messaging: nothing, answering what reached it, or starting a conversation too. */
export const MessagesRule = z.enum(["none", "reply", "send"]);
export type MessagesRule = z.infer<typeof MessagesRule>;

/**
 * What one credential may do: its scopes, and, when it is limited, the nodes, workspaces and
 * paths it may reach. Access with any of the three is limited and never holds a global scope
 * (see access.ts); `messages` is what it may do in agent messaging.
 */
export const Access = z.object({
  scopes: z.array(Scope),
  nodes: z.array(NodeId).optional(),
  workspaces: z.array(WorkspaceId).optional(),
  paths: z.array(z.string().min(1)).optional(),
  messages: MessagesRule,
});
export type Access = z.infer<typeof Access>;

// ---------------------------------------------------------------------------------------
// Client

export const ClientKind = z.enum(["ui", "controller"]);
export type ClientKind = z.infer<typeof ClientKind>;

/** How `voice.audio` carries its samples: Opus packets, or raw little-endian int16. */
export const AudioCodec = z.enum(["opus", "pcm"]);
export type AudioCodec = z.infer<typeof AudioCodec>;

/**
 * What a client does with audio: a microphone (`in`), a speaker (`out`), the codecs it
 * speaks, best first (PCM alone when absent), whether it says when a reply finished playing
 * (`played`, with `voice.played`), and whether it plays a message the user asked to hear
 * (`voice.audio {asked}`) even while its speaker is muted (`asked`).
 */
export const AudioCapabilities = z.object({
  in: z.boolean(),
  out: z.boolean(),
  codecs: z.array(AudioCodec).optional(),
  played: z.boolean().optional(),
  asked: z.boolean().optional(),
});

/**
 * How a client that crossed networks reaches the node: `direct` on a data channel of its own
 * (a hole punched through both NATs, a predicted port, the router's mapping), `turn` on one
 * relayed by a TURN server. A client without it came in on the LAN or through the relay.
 */
export const ClientPath = z.enum(["direct", "turn"]);
export type ClientPath = z.infer<typeof ClientPath>;

export const Client = z.object({
  id: ClientId,
  kind: ClientKind,
  name: z.string().optional(),
  node: NodeId.optional(),
  /** The paired controller this connection authenticated as, for a `kind: controller` client. */
  controller: ControllerId.optional(),
  scopes: z.array(Scope),
  /** What the client may reach, from its grant: the scopes again, and the limits when it has any. */
  access: Access.optional(),
  via: Via,
  /** A data channel under a `via: relay` client: the relay stays its fallback. */
  path: ClientPath.optional(),
  audio: AudioCapabilities,
  connectedAt: Timestamp,
});
export type Client = z.infer<typeof Client>;

export const PushPlatform = z.enum(["android", "ios"]);
export type PushPlatform = z.infer<typeof PushPlatform>;

/**
 * What holds a grant's credential, where that changes its rules. A `browser` keeps its token
 * in page storage, which any script of the page's origin can read: its grant always has an
 * end, fixed when it is minted.
 */
export const GrantForm = z.enum(["browser"]);
export type GrantForm = z.infer<typeof GrantForm>;

/**
 * A paired controller: a phone or browser that claimed a pairing code once and holds a
 * token of its own from then on. It outlives its connections; `connected` says whether
 * one is open now. `relay` says the server relay was granted to it, so it reaches the
 * node from any network; `push` names the device it registered for push notifications
 * (the device token itself stays in the node's store). `account` is the GitHub login a
 * phone signed in with when it paired through the account rather than with a code.
 * `form: browser` is one paired from a page in a browser, with a key, a code or an invite:
 * its grant ends. `session` is one for a shared computer: kept in the node's memory alone,
 * it ends soon after its last connection closes, with the daemon, and within half a day.
 */
export const Controller = z.object({
  id: ControllerId,
  name: z.string(),
  pairedAt: Timestamp,
  lastSeen: Timestamp.optional(),
  connected: z.boolean(),
  relay: z.boolean().optional(),
  push: z.object({ platform: PushPlatform, registeredAt: Timestamp }).optional(),
  account: z.string().optional(),
  /** What the phone may do; absent on a node from before grants, where every phone had it all. */
  access: Access.optional(),
  /** When the phone's grant ends by itself. */
  expiresAt: Timestamp.optional(),
  /** How its connection reaches the node now, or last did: the LAN, the relay, a data channel direct or through TURN. */
  path: z.enum(["lan", "relay", "direct", "turn"]).optional(),
  form: GrantForm.optional(),
  session: z.boolean().optional(),
});
export type Controller = z.infer<typeof Controller>;

/** What a grant lets in: a phone (its controller id) or a node (a `grt_` id). */
export const GrantKind = z.enum(["controller", "node"]);
export type GrantKind = z.infer<typeof GrantKind>;

/** What a node grant makes the node: a full member, which can hold the replica and take over, or hands the primary drives and nothing else. */
export const GrantRole = z.enum(["full", "hands"]);
export type GrantRole = z.infer<typeof GrantRole>;

/**
 * `pending` until its invite is redeemed; `active` from then on; `reinvite` when a key it
 * held went with a node that held the replica and the grant could not be re-keyed over a
 * live link, so the machine must be invited again.
 */
export const GrantStatus = z.enum(["pending", "active", "reinvite"]);
export type GrantStatus = z.infer<typeof GrantStatus>;

/**
 * One credential that reaches this node from outside: a phone or a node, with its own key
 * and its own access. Its secrets never leave the node that keeps it: a client sees the row.
 * `node` is the node id a node grant was bound to when it was redeemed; `local` marks one
 * minted on this node alone rather than on the primary.
 */
export const Grant = z.object({
  id: GrantRef,
  kind: GrantKind,
  name: z.string(),
  access: Access,
  status: GrantStatus,
  role: GrantRole.optional(),
  node: NodeId.optional(),
  createdAt: Timestamp,
  expiresAt: Timestamp.optional(),
  /** Until when a pending grant's invite may be redeemed. */
  inviteExpiresAt: Timestamp.optional(),
  lastSeen: Timestamp.optional(),
  connected: z.boolean(),
  relay: z.boolean().optional(),
  push: z.object({ platform: PushPlatform, registeredAt: Timestamp }).optional(),
  account: z.string().optional(),
  local: z.boolean().optional(),
  /** `browser` for a browser's grant, pending or redeemed. */
  form: GrantForm.optional(),
  /** A shared computer's session, or a key minted for one: kept in the node's memory alone. */
  session: z.boolean().optional(),
});
export type Grant = z.infer<typeof Grant>;

/**
 * A key for a browser on another computer, as the node that minted it hands it out, once:
 * the key to type (in fours), the address to type it at (the node's own listener on this
 * network), and a link that carries both, for a QR code. Good for one pairing, until
 * `expiresAt`. The node keeps the key's hash; neither the key nor the link is audited.
 */
export const BrowserInvite = z.object({
  key: z.string(),
  address: z.string(),
  link: z.string(),
  expiresAt: Timestamp,
});
export type BrowserInvite = z.infer<typeof BrowserInvite>;

/**
 * This node on its own network: whether it serves devices there, and what someone needs to
 * reach it and to check it is the right machine. `enabled` is the switch (the app's, kept over
 * `[controller] enabled` once set). `state` is the listener itself: `on` serving devices,
 * `nodes` up for other nodes' links alone, `off`, or `failed` when it should be up and could
 * not be (`reason`). `addresses` are what a person types into a browser, best first.
 * `fingerprints` are the SHA-256 of the node's own certificate as a browser shows it, and of
 * its key (base64), which a new certificate keeps. `certificate` is the user's own, when one
 * is configured, with why it is not in use when it is not. `stream` is the second port, which
 * a remote desktop's page is served from to a browser, while devices are served: the port, or
 * why it is not open. `keys` counts the browser keys minted and not yet typed. `refused` is
 * the last request either listener turned away.
 */
export const LanState = z.object({
  enabled: z.boolean(),
  state: z.enum(["on", "nodes", "off", "failed"]),
  reason: z.string().optional(),
  port: z.number().int().min(1).max(65535).optional(),
  addresses: z.array(z.string()),
  fingerprints: z.object({ certificate: z.string(), key: z.string() }).optional(),
  certificate: z.object({ names: z.array(z.string()), validTo: Timestamp.optional(), error: z.string().optional() }).optional(),
  stream: z.object({ port: z.number().int().min(1).max(65535).optional(), error: z.string().optional() }).optional(),
  keys: z.number().int().nonnegative(),
  refused: z.object({ at: Timestamp, address: z.string(), why: z.enum(["peer", "host", "origin"]), detail: z.string() }).optional(),
});
export type LanState = z.infer<typeof LanState>;

/** A workspace node's membership: in no cluster, seeking its primary, linked, or its daemon stopping. */
export const GuestState = z.enum(["unlinked", "seeking", "linked", "stopped"]);
export type GuestState = z.infer<typeof GuestState>;

/**
 * A workspace node as the terminal on its machine lists it: one folder of the machine, lent
 * to another person's cluster as a hands node of it. Never shown to the machine's own apps.
 */
export const GuestInfo = z.object({
  id: NodeId,
  name: z.string(),
  /** The folder it owns, absolute. */
  folder: z.string(),
  /** The profile its sessions run on; absent, each harness's usual one on the machine. */
  profile: ProfileId.optional(),
  state: GuestState,
  /** The cluster it is in, and the primary it joined. */
  cluster: z.string().regex(/^[0-9a-f]{16}$/).optional(),
  primary: z.object({ id: NodeId, name: z.string() }).optional(),
  /** How it reaches its primary, while linked. */
  via: Via.optional(),
  /** When its grant ends by itself. */
  expiresAt: Timestamp.optional(),
});
export type GuestInfo = z.infer<typeof GuestInfo>;

// ---------------------------------------------------------------------------------------
// Entitlement, usage, releases

export const BrainChannel = z.enum(["stable", "beta"]);

export const Entitlement = z.object({
  subject: z.string(),
  plan: z.string(),
  issuedAt: Timestamp,
  expiresAt: Timestamp,
  graceSeconds: z.number().int().nonnegative(),
  limits: z.object({
    sessions: z.number().int().nonnegative(),
    nodes: z.number().int().nonnegative(),
    memoryTier: z.string(),
    planning: z.array(z.string()),
    /** The bytes of ciphertext the backup may hold; absent, none (tokens issued before the backup carry no field). */
    backupBytes: z.number().int().nonnegative().optional(),
  }),
  hosted: z.object({
    llm: z.boolean(),
    voice: z.boolean(),
    compute: z.boolean(),
    relay: z.boolean(),
    push: z.boolean(),
    /** The cloud backup; absent means no, so a token issued before it still parses. */
    backup: z.boolean().optional(),
    /** Direct connections: data channels across networks, and TURN when no direct path opens. */
    direct: z.boolean().optional(),
  }),
  brainChannel: BrainChannel,
});
export type Entitlement = z.infer<typeof Entitlement>;

/**
 * What a node has with no account, a forged token or one past its grace: the same object
 * in the daemon, the brain and the server, so the three never disagree about the floor.
 * Nothing hosted; two agents at once; memory limited to the recent tier; every planning
 * mode, since milestone 7 shipped them free. The timestamps are zero: it was never issued
 * and never expires.
 */
export const FREE_ENTITLEMENT: Entitlement = {
  subject: "",
  plan: "free",
  issuedAt: 0,
  expiresAt: 0,
  graceSeconds: 0,
  limits: { sessions: 2, nodes: 0, memoryTier: "recent", planning: ["now", "at", "cron", "event", "recurring", "steps"] },
  hosted: { llm: false, voice: false, compute: false, relay: false, push: false },
  brainChannel: "stable",
};

/**
 * The metered usage: what `Usage.metrics` is keyed by, counted per calendar month (UTC).
 * `relayed_nodes` and `backup_bytes` are gauges rather than counters: the nodes linked
 * through the relay right now against the plan's `limits.nodes`, and the ciphertext the
 * backup holds against its `limits.backupBytes`. `turn_credentials` counts the TURN
 * credentials minted, since the TURN service reports no bytes per credential.
 */
export const USAGE_METRICS = [
  "llm_tokens_in",
  "llm_tokens_out",
  "stt_seconds",
  "tts_chars",
  "embed_tokens",
  "relay_messages",
  "push_count",
  "relayed_nodes",
  "backup_bytes",
  "turn_credentials",
] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

export const Usage = z.object({
  period: z.string(),
  metrics: z.record(z.string(), z.object({ used: z.number().nonnegative(), cap: z.number().nonnegative() })),
});
export type Usage = z.infer<typeof Usage>;

/**
 * The cloud backup as this node sees it. `enabled` with the key in hand; `state` what the
 * sender is doing: `idle` when everything is on the server, `syncing` while objects are on
 * their way (`pending` how many), `paused` while the link, the plan or the role keep it
 * from sending, `conflict` when another node owns the account's backup, `full` when the
 * plan's bytes are spent, `restoring` while a restore runs (`progress` counts the objects).
 * `remote` describes the backup the server holds even when this node has no key for it,
 * which is how a fresh install offers a restore.
 */
export const BackupState = z.object({
  enabled: z.boolean(),
  keyId: z.string().optional(),
  state: z.enum(["idle", "syncing", "paused", "conflict", "full", "restoring"]),
  pending: z.number().int().nonnegative().optional(),
  lastSyncAt: Timestamp.optional(),
  bytes: z.number().int().nonnegative().optional(),
  limit: z.number().int().nonnegative().optional(),
  remote: z
    .object({
      objects: z.number().int().nonnegative(),
      bytes: z.number().int().nonnegative(),
      updatedAt: Timestamp.optional(),
      node: NodeId.optional(),
    })
    .optional(),
  progress: z.object({ done: z.number().int().nonnegative(), total: z.number().int().nonnegative() }).optional(),
  error: z.string().optional(),
});
export type BackupState = z.infer<typeof BackupState>;

// ---------------------------------------------------------------------------------------
// Direct connections

/** A STUN or TURN server as WebRTC's `RTCIceServer` has it; TURN ones carry short-lived credentials. */
export const IceServer = z.object({
  urls: z.union([z.string(), z.array(z.string())]),
  username: z.string().optional(),
  credential: z.string().optional(),
});
export type IceServer = z.infer<typeof IceServer>;

/** One data channel a node holds now: a phone (by its controller) or another node. */
export const DirectPeer = z.object({
  kind: z.enum(["controller", "node"]),
  id: z.string(),
  path: DirectPathType,
  rttMs: z.number().nonnegative().optional(),
  since: Timestamp,
});
export type DirectPeer = z.infer<typeof DirectPeer>;

/**
 * A node's direct connections: `off` while its owner has not switched them on, `starting`
 * while the helper comes up, `ready` when phones and nodes may open data channels to it,
 * `unavailable` when switched on but it cannot run (`reason`: signed out, a plan without
 * them, a helper that keeps failing). `port` is the helper's UDP port, `mapping` what the
 * node's router answered, `ipv6` whether a global IPv6 address is among its own.
 */
export const DirectState = z.object({
  node: NodeId,
  state: z.enum(["off", "starting", "ready", "unavailable"]),
  reason: z.string().optional(),
  port: z.number().int().min(0).max(65535).optional(),
  mapping: z.object({ status: z.enum(["off", "probing", "none", "mapped"]), protocols: z.array(z.string()).optional() }).optional(),
  ipv6: z.boolean().optional(),
  peers: z.array(DirectPeer),
});
export type DirectState = z.infer<typeof DirectState>;

/** A day's path counts, as a node reports them: no ids, no addresses, only how often each path won. */
export const DirectReport = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "expected YYYY-MM-DD" }),
  counts: z
    .array(
      z.object({
        kind: z.enum(["client", "node"]),
        path: z.union([DirectPathType, z.literal("failed")]),
        count: z.number().int().positive().max(1_000_000),
      }),
    )
    .max(64),
});
export type DirectReport = z.infer<typeof DirectReport>;

export const Release = z.object({
  component: z.enum(["platform", "brain", "model"]),
  name: z.string().optional(),
  version: z.string(),
  channel: BrainChannel,
  os: Platform.optional(),
  arch: z.string().optional(),
  protocol: z.object({ min: z.number().int(), max: z.number().int() }).optional(),
  url: z.string(),
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  signature: z.string(),
  publishedAt: Timestamp,
});
export type Release = z.infer<typeof Release>;

/** One channel's feed for one OS and architecture, at `<feed>/<channel>/<os>-<arch>.json`. */
export const ReleaseFeed = z.object({
  generatedAt: Timestamp.optional(),
  releases: z.array(Release),
});
export type ReleaseFeed = z.infer<typeof ReleaseFeed>;

// ---------------------------------------------------------------------------------------
// Misc

export const ProtocolErrorEntity = z.object({
  code: ErrorCode,
  message: z.string(),
  data: z.unknown().optional(),
  retryable: z.boolean(),
});

export const ModelRef = z.union([
  z.object({ tier: z.enum(["tiny", "fast", "smart", "local"]) }),
  z.object({ model: z.string().regex(/^[^/]+\/.+$/, { message: "expected provider/name" }) }),
]);
export type ModelRef = z.infer<typeof ModelRef>;

export const VoiceState = z.enum(["idle", "listening", "transcribing", "thinking", "speaking"]);
export type VoiceState = z.infer<typeof VoiceState>;

/**
 * Why an utterance the button held came to nothing, sent with the `idle` that ends it: no audio
 * reached the node from the microphone (`no-audio`), only digital silence did, as from a
 * microphone unplugged or muted (`silence`), sound with no speech in it did (`no-speech`),
 * speech did and the recogniser made no words of it (`no-words`), or speech did and no
 * transcription came back: every route rate-limited (`limited`), or none answering (`unavailable`).
 */
export const VoiceUnheard = z.enum(["no-audio", "silence", "no-speech", "no-words", "limited", "unavailable"]);
export type VoiceUnheard = z.infer<typeof VoiceUnheard>;

/**
 * Why an utterance stopped being recorded while the user was still speaking: it reached the
 * most one utterance may last (`limit`), or the account's transcription allowance ran out
 * (`quota`). What came after was not heard.
 */
export const VoiceStopped = z.enum(["limit", "quota"]);
export type VoiceStopped = z.infer<typeof VoiceStopped>;

/** Every entity schema by the name entities.md uses, for fixtures and the JSON Schema dump. */
export const entities = {
  Node,
  Workspace,
  HarnessKind,
  HarnessCapabilities,
  HarnessProfile,
  SessionScope,
  SessionScopeState,
  Session,
  ClosedSession,
  SessionEvent,
  Terminal,
  Task,
  Listener,
  Thread,
  Message,
  Source,
  Hit,
  Ask,
  AuditEntry,
  MetricsSample,
  ProfileTokens,
  ProfileLimits,
  SpendTotals,
  ProcessOwner,
  ToolDefinition,
  EventDefinition,
  Prompt,
  Memory,
  ViewManifest,
  Principal,
  AgentRef,
  AgentListing,
  AgentMode,
  MachineListing,
  LeadFolder,
  Connection,
  ConnectionListing,
  ConnectionPeer,
  ConnectionSender,
  ConnectionState,
  Focus,
  LeaderSpeaker,
  Leader,
  Teammate,
  Team,
  TeamMember,
  TeamInvite,
  TeamOffer,
  TeammateConnection,
  TeammateShare,
  TeammatePlace,
  TeammateTheirs,
  TeammateListing,
  TeammateSender,
  Group,
  GroupMember,
  GroupPost,
  GroupPhoto,
  GroupFile,
  GroupMention,
  Transfer,
  TransferState,
  TransferVia,
  TransferBy,
  TransferPeer,
  Client,
  Controller,
  Access,
  MessagesRule,
  Grant,
  GrantKind,
  GrantRole,
  GrantStatus,
  BrowserInvite,
  LanState,
  GuestState,
  GuestInfo,
  PushPlatform,
  Scope,
  Entitlement,
  Usage,
  BackupState,
  IceServer,
  DirectState,
  DirectReport,
  Release,
  ReleaseFeed,
  Error: ProtocolErrorEntity,
  ModelRef,
  AssistantHarness,
  AssistantStatus,
  AssistantState,
  VoiceState,
} as const;
