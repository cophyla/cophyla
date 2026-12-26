// Composes the daemon: paths, config, store, gate, node identity, profiles, workspaces,
// sessions, views, chat, tasks and their scheduler, tools, the event stream and catalogue,
// the editable layer, the llm router, the update module, the sidecars, the voice pipeline,
// the metrics sampler, the remote desktop and the cloud account, the api and, when the
// controller is on or other nodes may link here, a second listener on the LAN, the nodes
// module that settles the role, and, on the primary, the brain-link last, with the assistant
// (the session the chat runs in) beside it. `main.ts` runs it for real; the tests run it
// against a temporary home.

import { existsSync, rmSync } from "node:fs";
import { dirname, join, posix, resolve, win32 } from "node:path";
import { newId, nodeLinkRequests, PROTOCOL_VERSION, RpcError } from "@cophyla/protocol";
import type { AgentMode, Client, Node, PairedLan, RelayAccess, Session, Transfer } from "@cophyla/protocol";
import { pskFromHex } from "@cophyla/relay";
import pkg from "../package.json" with { type: "json" };
import { accountMethods, assistantMethods, attachMethods, backupMethods, brainContextMethods, chatMethods, chatSignals, eventMethods, fileMethods, foundationMethods, listenerMethods, metricsMethods, pairAsk, pairingMethods, pipeSignals, portMethods, remoteMethods, taskMethods, terminalMethods, terminalSignals, updateMethods, viewMethods, viewStageMethods, voiceMethods, voiceSignals } from "./api/methods.ts";
import { ClientRegistry } from "./api/clients.ts";
import { GRANTS_NS, LOCAL_GRANTS_NS } from "./grants/namespaces.ts";
import { GrantClock } from "./grants/clock.ts";
import { guestMethods } from "./grants/guest-methods.ts";
import { SessionLinger } from "./grants/linger.ts";
import { grantMethods } from "./grants/methods.ts";
import { PhoneInvites } from "./grants/phones.ts";
import { Grants } from "./grants/store.ts";
import type { RedeemHow } from "./grants/store.ts";
import { Pairing } from "./api/pairing.ts";
import { startApi } from "./api/server.ts";
import { CodexHost } from "./assistant/codex.ts";
import { Assistant } from "./assistant/index.ts";
import type { AccountPaired, ApiServer } from "./api/server.ts";
import { ViewTickets } from "./api/tickets.ts";
import type { LimiterOptions } from "./api/guard.ts";
import { Lan, lanMethods } from "./api/lan.ts";
import { lanEndpoints } from "./api/tls.ts";
import { BrainLink } from "./brain-link/link.ts";
import { locateBrain, repoRootFromHere } from "./brain-link/locate.ts";
import { Bus } from "./bus.ts";
import { Activity } from "./chat/activity.ts";
import { Chat } from "./chat/index.ts";
import { BackupSync } from "./cloud/backup.ts";
import { Cloud } from "./cloud/index.ts";
import { ENTITLEMENT_KEYS } from "./cloud/keys.ts";
import type { EntitlementKey } from "./cloud/keys.ts";
import type { Opener } from "./cloud/opener.ts";
import { openProviderKeys } from "./cloud/provider-keys.ts";
import { Hooks } from "./editable/hooks.ts";
import { Editable } from "./editable/index.ts";
import { MemoryFiles } from "./editable/memory.ts";
import { Prompts } from "./editable/prompts.ts";
import { ensureReadme } from "./editable/readme.ts";
import { ensureDirs, loadConfig, loadOrCreateToken, paths, resolveHome } from "./config/load.ts";
import type { BrainLinkDeps } from "./brain-link/link.ts";
import type { Paths } from "./config/load.ts";
import { streamPortOf } from "./config/schema.ts";
import type { Config } from "./config/schema.ts";
import { EventCatalogue } from "./events/catalogue.ts";
import { recordCustomEvents } from "./events/recorder.ts";
import { EventStream } from "./events/stream.ts";
import { Listeners } from "./listeners/index.ts";
import { Asks } from "./gate/asks.ts";
import { Audit } from "./gate/audit.ts";
import { Gate } from "./gate/index.ts";
import { Policy } from "./gate/policy.ts";
import { GeminiProvider } from "./llm/gemini.ts";
import { Llm } from "./llm/index.ts";
import type { Provider } from "./llm/index.ts";
import { createLogger, daemonSink, flushLogs } from "./log.ts";
import type { Logger } from "./log.ts";
import { Watchdog } from "./watchdog/index.ts";
import type { LoginEnvNote } from "./login-env.ts";
import { hostEngine } from "./metrics/engine.ts";
import type { MetricsEngine } from "./metrics/engine.ts";
import { workerEngine } from "./metrics/worker-engine.ts";
import { InlineBackground, LanedBackground } from "./background/client.ts";
import type { Background } from "./background/client.ts";
import { Maintenance } from "./background/maintenance.ts";
import { Metrics } from "./metrics/index.ts";
import { PlanLimits } from "./metrics/limits.ts";
import { conversationSpend } from "./metrics/conversation.ts";
import { Pricer, priceTable } from "./metrics/prices.ts";
import { SpendBackfill } from "./usage/backfill.ts";
import { SpendLedger } from "./usage/ledger.ts";
import type { DiscoveryTransport } from "./nodes/discovery.ts";
import { withForwarding } from "./nodes/forward.ts";
import { Nodes } from "./nodes/index.ts";
import { loadNodeIdentity, selfNode } from "./nodes/self.ts";
import type { NodeIdentity } from "./nodes/self.ts";
import { readGuests, readRetired } from "./nodes/guest-files.ts";
import { Guests } from "./nodes/guests.ts";
import { Owners } from "./nodes/owners.ts";
import { nodeServedTable } from "./nodes/served.ts";
import { AgentMessages } from "./agentmsg/index.ts";
import type { AgentFiles, AgentLeadOps } from "./agentmsg/index.ts";
import { Remote } from "./remote/index.ts";
import { startStreamListener } from "./remote/listener.ts";
import type { RemoteDeps } from "./remote/index.ts";
import { checkSuccessor, Restart, spawnSuccessor } from "./restart.ts";
import { ClaudeAdapter } from "./sessions/claude/adapter.ts";
import { isAlive } from "./sessions/claude/registry.ts";
import { CodexAdapter } from "./sessions/codex/adapter.ts";
import { CodexAppServer } from "./sessions/codex/appserver.ts";
import { MuseAdapter } from "./sessions/muse/adapter.ts";
import { EditorTerminalOpener, withEditorWindows } from "./sessions/editors.ts";
import { scrub } from "./sessions/env.ts";
import { Direct } from "./direct/index.ts";
import type { DirectDeps } from "./direct/index.ts";
import { helperEnv } from "./direct/helper.ts";
import { locateNet, stageNet } from "./direct/locate.ts";
import { locateMcp, stageMcp } from "./agentmsg/locate.ts";
import { agentMethods } from "./agentmsg/methods.ts";
import { Connections } from "./connections/index.ts";
import { connectionMethods } from "./connections/methods.ts";
import { Focuses } from "./agentmsg/focus.ts";
import { peerAlias } from "./agentmsg/envelope.ts";
import type { EnvelopeInfo } from "./agentmsg/envelope.ts";
import { folderOf } from "./agentmsg/directory.ts";
import { peerParty, TalkLog } from "./agentmsg/talk.ts";
import { talkMethods } from "./agentmsg/talkmethods.ts";
import { Groups } from "./groups/index.ts";
import { GroupMedia } from "./groups/media.ts";
import { PeerFiles } from "./peerfiles/index.ts";
import { groupMethods } from "./groups/methods.ts";
import { Leaders } from "./leaders/index.ts";
import { leaderMethods } from "./leaders/methods.ts";
import { Reports } from "./leaders/reports.ts";
import { Pins } from "./pins/index.ts";
import { pinMethods } from "./pins/methods.ts";
import { Sections } from "./sections/index.ts";
import { sectionMethods } from "./sections/methods.ts";
import { SelfLogin } from "./teammates/login.ts";
import { Teammates } from "./teammates/index.ts";
import { teammateMethods } from "./teammates/methods.ts";
import { Teams } from "./teams/index.ts";
import { teamMethods } from "./teams/methods.ts";
import { Transfers } from "./transfers/index.ts";
import { transferMethods } from "./transfers/methods.ts";
import { Uploads } from "./transfers/uploads.ts";
import { Tracker } from "./tracker/index.ts";
import { ClaudeJudge } from "./tracker/judge.ts";
import { trackerMethods } from "./tracker/methods.ts";
import { usersApp } from "./tracker/apps.ts";
import { Notes } from "./notes/index.ts";
import { notesMethods } from "./notes/methods.ts";
import { WebTabs } from "./webtabs/index.ts";
import type { WebTabsSeam } from "./api/server.ts";
import { webTabsMethods } from "./webtabs/methods.ts";
import { cdpEndpoint, readCdpToken } from "./webtabs/token.ts";
import { agentEndpoint } from "./webtabs/endpoint.ts";
import { CdpProxy, connectUpstream } from "./webtabs/cdp.ts";
import { openSource } from "./transfers/source.ts";
import { HOOK_JSON_FILENAME } from "./sessions/shim.ts";
import type { AgentInstall } from "./sessions/model.ts";
import { DirectClients } from "./direct/clients.ts";
import { directMethods, directSignals } from "./direct/methods.ts";
import { PipeHub } from "./remote/pipes.ts";
import { Ports, speaksTls } from "./remote/ports.ts";
import type { PortsDeps } from "./remote/ports.ts";
import { listPorts, windowsProcessesAsync } from "./remote/listening.ts";
import { SHARE_TIMEOUT_MS } from "./nodes/ports.ts";
import type { LinkDirectTiming } from "./nodes/direct.ts";
import { defaultRaiser, withProcessTable, withTmux } from "./sessions/focus.ts";
import type { WindowRaiser } from "./sessions/focus.ts";
import { SessionFiles } from "./sessions/files.ts";
import { systemRevealer } from "./sessions/reveal.ts";
import type { Revealer } from "./sessions/reveal.ts";
import { Sessions } from "./sessions/index.ts";
import type { HarnessAdapter, SessionHost } from "./sessions/model.ts";
import { claudeKeychainSecret, Profiles } from "./sessions/profiles.ts";
import { OsTerminalOpener } from "./sessions/terminals.ts";
import type { TerminalOpener } from "./sessions/terminals.ts";
import { Tether } from "./sessions/tether/index.ts";
import { putCommandOnPath, putCophylaOnPath } from "./sessions/tether/command.ts";
import { writeEntryPoints } from "./sessions/tether/entry.ts";
import { TerminalRows, TerminalStreams } from "./sessions/tether/streams.ts";
import type { ViewerSink } from "./sessions/tether/streams.ts";
import { listFolders, systemFolderDeps } from "./sessions/tether/folders.ts";
import { LINK_VIEWER } from "./nodes/terminals.ts";
import type { NodeTerminals } from "./nodes/terminals.ts";
import { Push } from "./push/index.ts";
import { Sidecars } from "./sidecars/index.ts";
import { TtsPy } from "./sidecars/tts-py.ts";
import { Store, WORKER_CACHE_KIB } from "./store/index.ts";
import { loadEmbedder } from "./store/index/embed.ts";
import type { Embedder } from "./store/index/embed.ts";
import { Tasks } from "./tasks/index.ts";
import { TaskScheduler } from "./tasks/scheduler.ts";
import { nodeTz } from "./tasks/triggers.ts";
import { Tools } from "./tools/index.ts";
import { Update } from "./update/index.ts";
import { RELEASE_KEYS } from "./update/keys.ts";
import { detectInstall, hostOs, relaunchAfterUpdate } from "./update/platform.ts";
import { DoorManager } from "./door/manager.ts";
import type { DoorManagerDeps } from "./door/manager.ts";
import { buildKit } from "./door/kit.ts";
import { displaySize } from "./remote/display.ts";
import { StreamLinks } from "./nodes/streams.ts";
import { defaultExec } from "./sidecars/tts-py.ts";
import { freeOwnPort, helperPaths } from "./portheld.ts";
import { spawnsGuarded } from "./inherit.ts";
import { BUILTIN_VIEWS_DIR, Views } from "./views/index.ts";
import { resolveAffinity } from "./voice/affinity.ts";
import type { SpeechNames } from "./voice/compose.ts";
import type { EngineFactory } from "./voice/engines.ts";
import { Delivery } from "./voice/delivery.ts";
import { windowsForeground, WindowChains } from "./voice/foreground.ts";
import type { Foreground } from "./voice/foreground.ts";
import { AUDIO_CODECS, Voice } from "./voice/index.ts";
import { Presence } from "./voice/presence.ts";
import { localEngines } from "./voice/local.ts";
import { modelResolver } from "./voice/models.ts";
import { onlineLiveStt, onlineStt, onlineTts, routesFor } from "./voice/online.ts";
import { LIVE_MAX_SECONDS } from "./voice/gemini-live.ts";
import type { OnlineDeps } from "./voice/online.ts";
import type { LiveConnect } from "./voice/gemini-live.ts";
import { storePrefs } from "./voice/prefs.ts";
import { Workspaces } from "./workspaces/index.ts";

export const PLATFORM_VERSION: string = pkg.version;
/** Where the node keeps the app's agent messaging switch. */
const AGENT_SWITCH_NS = "agentmsg";

/** The embedding model the platform ships: `apps/cophylad/models/<name>`, beside `src/` in a checkout and in the staged tree alike. */
export const DEFAULT_MODEL_DIR: string = resolve(dirname(import.meta.dir), "models", "bge-small-en-v1.5");

/** The built controller app: `apps/controller/dist`, in a checkout and in a staged tree alike. */
export const CONTROLLER_DIST: string = resolve(dirname(import.meta.dir), "..", "controller", "dist");

/** The speech sidecar's sources and locks, shipped with the platform and built on demand. */
export const TTS_PY_DIR: string = resolve(dirname(import.meta.dir), "..", "..", "sidecars", "tts-py");

/** How long an agent's idle holds before a listener hears it: past a turn's end reported twice, and an agent its own background work wakes again within seconds. */
export const LISTENER_SETTLE_MS = 3000;

export interface DaemonOptions {
  home?: string;
  /** The transfers' backoff, the size over which a relayed one asks first, and how long an agent's `send_file` waits before it answers; the tests' own. */
  transfers?: { backoff?: { firstMs: number; maxMs: number }; relayConfirmBytes?: number; toolWaitMs?: number; downloads?: string };
  /** The agents' MCP shim the profiles are given, over the one found; a test sets it to install in its own profiles. */
  agentShim?: string;
  /** Overrides config.api.port; 0 picks a free one. */
  port?: number;
  log?: Logger;
  /** Replaces the harness adapters, for tests that drive `Sessions` with a fake. */
  adapters?: (host: SessionHost, log: Logger) => HarnessAdapter[];
  raiser?: WindowRaiser;
  /** Replaces where a session cophylad starts is shown; `[]` opens no terminal, which is what a test wants. */
  terminals?: TerminalOpener[];
  /** Replaces this computer's file manager for `session.reveal`; a test run has none unless it gives one. */
  revealer?: Revealer;
  /** Replaces tether; a test run has none unless it gives one, because a real one reaches the user's own hosts. */
  tether?: Tether;
  /** Replaces the daemon's own `views/` directory, for tests. */
  builtinViews?: string;
  /** Replaces the vendor providers behind `llm.complete`, for tests. */
  providers?: Provider[];
  /** The environment the daemon reads keys and the brain's location from. */
  env?: Record<string, string | undefined>;
  /** What main.ts took from the user's login shell before the start (macOS outside a terminal), for the log. */
  loginEnv?: LoginEnvNote;
  /** Overrides `[brain].enabled`, for tests that want no brain. */
  brain?: boolean;
  /** Overrides `[assistant].enabled`. Under test the chat runs in no session unless a test asks for one: a suite never starts an agent on someone's account. */
  assistant?: boolean;
  /** Runs the background jobs on a worker of their own (the default, but under test) or inline. */
  backgroundWorker?: boolean;
  /** Watches the event loop from a worker (the default, but under test). */
  watchdog?: boolean;
  /** Replaces the embedding model behind recall: a fake for tests, `null` for full-text only. */
  embedder?: Embedder | null;
  /** The voice module's seams: the engines and the CPU mask, both faked in the tests. */
  voice?: {
    engines?: EngineFactory;
    /** The socket own-key live transcription opens: a fake Gemini Live in the tests. */
    liveConnect?: LiveConnect;
    /** Overrides `[voice] cpu_affinity`; `null` pins nothing. */
    affinity?: bigint | null;
    /** What says which window is in front on this machine: the system's on Windows outside the tests; `null` asks nothing. */
    foreground?: Foreground | null;
  };
  /** The metrics module's seams: a scripted engine, a clock and no timer, for tests; and the plan limits' fetch, which a test must give for them to be read. */
  metrics?: {
    engine?: MetricsEngine;
    now?: () => number;
    manual?: boolean;
    limitsFetch?: typeof fetch;
  };
  /** The listeners' seams: how long an idle holds before a listener hears it (3000 ms; 0, at once, for tests that want the fire with the event). A leader's report waits as long. */
  listeners?: { settleMs?: number };
  /** The nodes module's seams: the discovery transport (a LAN in memory for tests) and a clock. */
  nodes?: {
    discovery?: DiscoveryTransport;
    now?: () => number;
  };
  /** The remote module's seams: the command runner, the host API, the viewer, the web sidecar's command, the capture, the display's size. */
  remote?: Pick<RemoteDeps, "exec" | "fetch" | "hostApi" | "moonlight" | "web" | "screenshot" | "display" | "os" | "env">;
  /** The ports' seams: what listens here, whether a port speaks TLS or is free here, how long a forward waits unused and a share lasts. */
  ports?: Partial<Pick<PortsDeps, "list" | "tls" | "free" | "idleMs" | "shareMs" | "now">>;
  /** The direct connections' seams: the helper's command and spawner (a test has no helper unless it gives one, since a real one binds the machine's addresses), a clock. */
  direct?: Pick<DirectDeps, "command" | "spawn" | "now"> & { openTimeoutMs?: number; link?: LinkDirectTiming };
  /** The sign-in door's seams: the OS it believes it is on, its pipe and how it opens, the elevated run, the platform it installs from. */
  door?: Partial<Pick<DoorManagerDeps, "os" | "pipe" | "client" | "elevate" | "install" | "exec" | "now">>;
  /** The cloud module's seams: the fetch for the login and the revoke, the entitlement keys, the browser opener, a clock. */
  cloud?: {
    fetch?: typeof fetch;
    keys?: EntitlementKey[];
    openBrowser?: Opener;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  };
  /** The push module's clock. */
  push?: { now?: () => number };
  /** The cloud backup's timings, shorter in the tests. */
  backup?: { debounceMs?: number; workspaceDebounceMs?: number };
  /** The update module's seams: the release keys, an install tree, the fetch, the exit, the timings. */
  update?: {
    keys?: string[];
    /** An install directory to run as if installed there, at this daemon's own version. */
    installDir?: string;
    fetch?: typeof fetch;
    exit?: (code: number, how?: { relaunch: boolean }) => void;
    target?: { os: string; arch: string };
    applyRetryMs?: number;
    exitDelayMs?: number;
    idlePollMs?: number;
  };
  /** The LAN listener's seams: the address a peer is taken to come from (every test's peer is this machine otherwise). */
  lan?: { peer?: (address: string) => string; limiter?: LimiterOptions; sessionLingerMs?: number; ownCertificatePollMs?: number };
  /** How long a phone is held for its return, and what it may be kept meanwhile; the tests' own. */
  holds?: { holdMs?: number; maxBytes?: number };
  /** `node.restart`'s seams: the successor's check and start, the exit, the delay before the stop. */
  restart?: {
    preflight?: () => void;
    respawn?: () => number;
    exit?: (code: number) => void;
    delayMs?: number;
  };
}

export interface Daemon {
  paths: Paths;
  config: Config;
  store: Store;
  /** The background jobs' scheduler and the worker they read on (a kit forces the jobs). */
  maintenance: Maintenance;
  /** The daemon's log: what the entry point writes a failure nothing caught to. */
  log: Logger;
  identity: NodeIdentity;
  node: () => Node;
  token: string;
  hookToken: string;
  bus: Bus;
  policy: Policy;
  asks: Asks;
  audit: Audit;
  gate: Gate;
  profiles: Profiles;
  workspaces: Workspaces;
  sessions: Sessions;
  /** Agent messaging: the `cophyla-agents` MCP server's calls, the directory and the router. */
  agentMessages: AgentMessages;
  /** Connections between this user's terminals and other users'. */
  connections: Connections;
  /** The agents in focus, and what waits for each. */
  focus: Focuses;
  /** The group chats. */
  groups: Groups;
  /** The leaders: the sessions, and the chat, that speak to a group of the user's sessions as the user. */
  leaders: Leaders;
  /** The pinned agents: kept for the long term, closed once idle where the user says, turned back on by a message. */
  pins: Pins;
  /** The rail's sections: the user's own headings in the apps' rail, and the tabs in them. */
  sections: Sections;
  tracker: Tracker;
  /** The notes agents leave the user (`notify_user`). */
  notes: Notes;
  /** The web tabs beside agents' chats on this machine. */
  webTabs: WebTabs;
  /** What a session a leader messaged does next, told to the leader. */
  reports: Reports;
  /** The user's teammates: other Cophyla users whose agents reach theirs in the folders shared. */
  teammates: Teammates;
  teams: Teams;
  views: Views;
  chat: Chat;
  activity: Activity;
  tasks: Tasks;
  scheduler: TaskScheduler;
  listeners: Listeners;
  tools: Tools;
  prompts: Prompts;
  memory: MemoryFiles;
  events: EventStream;
  catalogue: EventCatalogue;
  hooks: Hooks;
  editable: Editable;
  /** The zone schedules run in and the brain tells the time in. */
  tz: string;
  cloud: Cloud;
  backup: BackupSync;
  llm: Llm;
  update: Update;
  /** Present while this node is the primary and a brain is located; absent otherwise. */
  readonly brain: BrainLink | undefined;
  /** The keeper of the session the chat runs in: up while the brain is. */
  assistant: Assistant;
  api: ApiServer;
  /** Every client of the node, on either listener. */
  clients: ClientRegistry;
  grants: Grants;
  pairing: Pairing;
  tickets: ViewTickets;
  sidecars: Sidecars;
  voice: Voice;
  metrics: Metrics;
  remote: Remote;
  /** The machine's sign-in door (Windows). */
  door: DoorManager;
  /** The pipes stream pages ride where there is no route to their desktop, and transfers' files. */
  pipes: PipeHub;
  /** This machine's ports opened on the user's other devices, and theirs opened here. */
  ports: Ports;
  /** The transfers this machine receives. */
  transfers: Transfers;
  direct: Direct;
  nodes: Nodes;
  /** The workspace nodes this machine hosts. */
  guests: Guests;
  /** Which workspace node owns a folder here. */
  owners: Owners;
  push: Push;
  /** The LAN listener, while it is up: devices on this network are served there when that is switched on, and other nodes link there. */
  readonly controller: ApiServer | undefined;
  /** This node on its own network: the listener and its switch. */
  lan: Lan;
  stop(): Promise<void>;
}

export async function startDaemon(opts: DaemonOptions = {}): Promise<Daemon> {
  const p = paths(resolveHome(opts.home));
  ensureDirs(p);
  ensureReadme(p.readme);
  const config = loadConfig(p);
  // The daemon's own lines, buffered: to the file its spawner named, rotated, or to stderr (log.ts).
  // A test's daemon writes as it always did.
  const startEnv = opts.env ?? process.env;
  const logTo = opts.log || startEnv["NODE_ENV"] === "test" ? undefined : daemonSink(startEnv);
  const log = opts.log ?? createLogger(config.log.level, logTo?.sink);
  // The event loop watched from a thread of its own: a stall is logged while it lasts, with what was running.
  const watchdog = (opts.watchdog ?? startEnv["NODE_ENV"] !== "test") ? new Watchdog({ log: log.child("watchdog"), ...(logTo?.file ? { logFile: logTo.file } : {}) }) : undefined;
  watchdog?.start();
  const tz = config.node.tz ?? nodeTz();

  // Before anything is opened: a loopback port a stopped daemon's leftovers still hold is freed
  // (and with it the LAN and stream ports they hold too), and one something else holds stops the
  // start with what holds it (portheld.ts).
  const helpers = helperPaths(p.data, opts.update?.installDir ?? detectInstall(opts.env ?? process.env)?.dir);
  await freeOwnPort({ host: config.api.host, port: opts.port ?? config.api.port, helpers, log });
  if (process.platform === "win32") log.info(spawnsGuarded() ? "spawns sealed: no child inherits the daemon's handles" : "spawns not sealed: a child may inherit the daemon's handles");

  const store = new Store(p.db);
  store.db.log = log.child("store");
  const version = store.migrate();
  log.info("store open", { path: p.db, schema: version });
  // The long reads, the passive checkpoints and the machine's process list, off this thread: a
  // worker with its own connection, made once and kept. A store with no file has none.
  // A test's daemon runs them inline unless it asks: Bun on Windows never frees a worker, and a suite starts hundreds of daemons.
  const threaded = p.db !== ":memory:" && (opts.backgroundWorker ?? startEnv["NODE_ENV"] !== "test");
  const background: Background = threaded ? new LanedBackground({ path: p.db, cacheKib: WORKER_CACHE_KIB, log: log.child("background") }) : new InlineBackground(store.db, log.child("background"));
  if (opts.loginEnv) {
    const { shellPath: _shellPath, ...note } = opts.loginEnv;
    log.info("the login environment taken", note);
  }

  const identity = loadNodeIdentity(store, config);
  const env = opts.env ?? process.env;
  // Where this daemon is installed, if it is: the update module's, and where tether ships.
  const install = opts.update?.installDir
    ? detectInstall({ COPHYLA_INSTALL_DIR: opts.update.installDir, COPHYLA_PLATFORM_DIR: join(opts.update.installDir, "versions", PLATFORM_VERSION) })
    : detectInstall(env);
  // The folders lent to workspace nodes, and whose items the machine's own apps never see:
  // what every session, ask, workspace and terminal is stamped by when it is made.
  const owners = new Owners({ guests: readGuests(p.data).map((g) => ({ id: g.manifest.id, folder: g.manifest.folder })), retired: readRetired(p.data), cophylaHome: p.home, ...(install ? { installRoot: install.dir } : {}) });
  // what the store never replicates, backs up or recalls for the machine
  store.privateNodes = () => [...owners.guests(), ...owners.retired()];
  const token = loadOrCreateToken(p.clientToken);
  const hookToken = loadOrCreateToken(p.hookToken);
  // Before grants every node of a cluster shared data/node.token. It opens nothing now: each
  // node holds a grant of its own, and one that had only the token is invited again.
  if (existsSync(p.legacyNodeToken)) {
    rmSync(p.legacyNodeToken, { force: true });
    log.warn("the shared node token is gone: each node holds a grant of its own now, and every other node of this cluster must be invited again (cophylad invite on the primary, cophylad join on the node)", { path: p.legacyNodeToken });
  }
  if (config.nodes.token !== undefined) log.warn("[nodes] token is ignored: each node holds a grant of its own now; it can be removed from config.toml");

  const bus = new Bus();
  // The store's upkeep and the other background jobs, paced on this thread (background/scheduler.ts).
  // a test's store is too small to say anything of the real one's plans: none of its statistics
  const maintenance = new Maintenance({ store, background, bus, nodeId: identity.id, log: log.child("background"), auditRetentionDays: config.store.audit_retention_days, onClearsFilled: () => maintenance.scheduler.trigger("spend.backfill"), optimize: startEnv["NODE_ENV"] !== "test" });
  maintenance.start();
  // `sessions` is built below; only a session's own events ask for its node.
  bus.partitions = { isPrivate: (node) => owners.isPrivate(node), sessionNode: (id) => sessions.getAny(id)?.node };
  const policy = new Policy(config.gate, store);
  const asks = new Asks(store, identity.id, bus, { isPrivate: (node) => owners.isPrivate(node) });
  const stale = asks.closeStale();
  if (stale > 0) log.info("closed asks left open by the previous run", { count: stale });
  const audit = new Audit(store, identity.id, config.gate.audit_result_cap, bus);
  const gate = new Gate({ config: config.gate, policy, asks, audit, log: log.child("gate") });

  const profiles = new Profiles({ store, nodeId: identity.id, config, log: log.child("profiles") });
  // `voice`, `nodes` and `remote` are built further down and consulted here, so a stage coming up, a role change or the desktop host changes the node's row.
  let voice: Voice | undefined;
  let nodes: Nodes | undefined;
  /** The workspace nodes this machine hosts, built after `nodes`. */
  let guests: Guests | undefined;
  /** The connections to other users' terminals, built with the terminals; the relay reaches them through the cloud. */
  let connections: Connections | undefined;
  /** The teammates, built with the groups; the relay reaches them through the cloud as it does connections. */
  let teammates: Teammates | undefined;
  let teamsLive: Teams | undefined;
  let brain: BrainLink | undefined;
  let remote: Remote | undefined;
  /** The machine's sign-in door (Windows), built beside the remote module. */
  let door: DoorManager | undefined;
  let backup: BackupSync | undefined;
  /** This node's terminals as its link serves them, and whether it starts any for the cluster's clients, once built. */
  let nodeTerminals: NodeTerminals | undefined;
  let servesTerminals: () => boolean = () => false;
  // Agent messaging's switch: sessions that run without prompts let agents' messages in, with
  // neither Claude's hold nor the gate's ask. The app's switch, kept on the node, wins over
  // `[agent_messages]`.
  const acceptInBypass = (): boolean => {
    const kept = store.kv.get(AGENT_SWITCH_NS, "accept_in_bypass");
    return typeof kept === "boolean" ? kept : config.agent_messages.accept_in_bypass;
  };
  /** The transfers this machine receives, built with the nodes module, and what an agent's `send_file` reaches them through. */
  let transfers: Transfers | undefined;
  let agentFiles: AgentFiles | undefined;
  /** Files between this user and other people, kept by the primary. */
  let peerFilesLive: PeerFiles | undefined;
  // a hands node sends and receives no files
  const node = () => selfNode(identity, config, PLATFORM_VERSION, Date.now(), profiles.harnessesOk(), voice?.capabilities(), nodes?.roleOf() ?? config.node.role, brain?.brainVersion, remote?.capable() ?? false, nodes?.via() ?? "direct", servesTerminals(), config.agent_messages.enabled ? { acceptInBypass: acceptInBypass() } : undefined, true, nodes?.confinement()?.active ?? false);
  // The agents' MCP shim every session runs, from a copy in a folder that never moves, found
  // once; a test run gives the profiles none, unless it names one.
  let agentShim: string | null | undefined = opts.agentShim;
  const shimCommand = (): string | undefined => {
    if (agentShim !== undefined) return agentShim ?? undefined;
    agentShim = null;
    if (env["NODE_ENV"] === "test") return undefined;
    const found = locateMcp({ config: config.agent_messages, env, ...(install ? { versionDir: install.versionDir } : { repoRoot: repoRootFromHere() }) });
    if (!found) {
      log.warn("cophyla-mcp was not found: agent sessions get no cophyla-agents server", { version: install?.versionDir });
      return undefined;
    }
    try {
      agentShim = stageMcp(found.path, install ? join(install.dir, "bin") : join(p.data, "mcp"));
    } catch (e) {
      log.warn("cophyla-mcp could not be put in place", { from: found.path, error: e instanceof Error ? e.message : String(e) });
    }
    return agentShim ?? undefined;
  };
  /** What each profile is to have of the agents' server: taken out when messaging or its install is off; left as it is when there is no shim. */
  const agentInstall = (): AgentInstall | undefined => {
    const c = config.agent_messages;
    if (!c.enabled || !c.install) return env["NODE_ENV"] === "test" && opts.agentShim === undefined ? undefined : { kind: "remove" };
    const command = shimCommand();
    if (command === undefined) return undefined;
    const hookJson = join(p.data, HOOK_JSON_FILENAME);
    return { kind: "install", spec: { command, args: (harness, profileId, nonce) => [hookJson, harness, profileId, ...(nonce !== undefined ? [nonce] : [])] }, acceptInBypass: acceptInBypass() };
  };
  const workspaces = new Workspaces({ store, nodeId: identity.id, bus, owners });
  workspaces.fromScope(config.node.scope);
  workspaces.home(p.home);
  const views = new Views({
    store,
    log: log.child("views"),
    bus,
    dirs: [
      { dir: opts.builtinViews ?? BUILTIN_VIEWS_DIR, source: "builtin" },
      { dir: p.views, source: "editable" },
    ],
  });
  const chat = new Chat({ store, bus, asks });
  const activity = new Activity({ bus });
  const tasks = new Tasks({ store, bus, tz });
  const tools = new Tools({ nodeId: identity.id, config: config.tools, workspaces, log: log.child("tools"), home: p.home });
  const prompts = new Prompts(p.prompts);
  const memory = new MemoryFiles(p.memory);
  memory.onChange = (name, m) => store.index.reindexMemory(name, m);
  // The account before the llm router, the update module and the voice pipeline, which each take a seam from it.
  const cloud = new Cloud({
    config: config.cloud,
    paths: p,
    store,
    bus,
    log: log.child("cloud"),
    nodeId: identity.id,
    // read at each sign-in: the name the user gave the machine by then
    get nodeName() {
      return identity.name;
    },
    keys: opts.cloud?.keys ?? ENTITLEMENT_KEYS,
    ...(opts.cloud?.fetch ? { fetch: opts.cloud.fetch } : {}),
    ...(opts.cloud?.openBrowser ? { openBrowser: opts.cloud.openBrowser } : {}),
    ...(opts.cloud?.now ? { now: opts.cloud.now } : {}),
    ...(opts.cloud?.sleep ? { sleep: opts.cloud.sleep } : {}),
    // the relay's seams are thunks: the grants, the api and the nodes module are built below
    nodesRelay: config.nodes.relay,
    grantOf: (peer) => {
      const row = grants.get(peer);
      // a pending grant has no tunnel yet, and one that ran out has none any more
      if (!row || grants.status(row) === "pending" || grants.expired(row)) return undefined;
      const key = grants.key(peer);
      return { kind: row.kind, ...(key !== undefined ? { key } : {}), ...(row.expiresAt !== undefined ? { expiresAt: row.expiresAt } : {}) };
    },
    acceptClient: () => (api ? (sock) => api!.acceptTunnel(sock) : undefined),
    acceptPairing: () => (api && config.controller.account_pairing ? (sock, pairing) => api!.acceptTunnel(sock, { pairing }) : undefined),
    acceptNode: (peer) => {
      if (!nodes) throw new RpcError("unavailable", "the nodes module is not up", { provider: "node" });
      return nodes.relayedLink(peer);
    },
    acceptInvite: (peer) => {
      const row = grants.byInvitePeer(peer);
      if (!row?.invite || row.kind !== "controller" || !api) return undefined;
      const invite = { grant: row.id, peer };
      return { psk: pskFromHex(row.invite.secretHash), accept: (sock) => api!.acceptTunnel(sock, { invite }) };
    },
    // another user's Cophyla on one of this node's connections or teammates, or redeeming one's invite
    acceptConnection: (peer) => connections?.acceptTunnel(peer) ?? teammates?.acceptTunnel(peer),
  });
  // The vendors' keys: typed in the app, config.toml's, or the environment's, asked at every call.
  const keys = openProviderKeys({ dataDir: p.data, config: config.providers, env, log: log.child("keys") });
  const llm = new Llm({ config: config.providers, log: log.child("llm"), env, geminiKey: () => keys.gemini(), providers: [...(opts.providers ?? [new GeminiProvider({ apiKey: () => keys.gemini(), baseUrl: config.providers.gemini.base_url, timeoutMs: config.providers.timeout_ms, log: log.child("gemini") })]), cloud.llmProvider()] });
  /** The fast tier's model as `vendor/model`, where the brain's turns go; none when no model is configured for it. */
  const nextModel = (): string | undefined => {
    try {
      const r = llm.resolve({ tier: "fast" });
      return `${r.vendor}/${r.model}`;
    } catch {
      return undefined;
    }
  };

  const sessionsLog = log.child("sessions");
  // The process table the agent CLI in a terminal is found in, and a hook's ancestors: an engine
  // of its own, so it reads with [metrics] off too, built at the first look. One that cannot
  // read marks no terminal, and the raiser walks the tree its own way.
  let processEngine: MetricsEngine | undefined;
  const processes = async () => {
    processEngine ??= background.threaded ? workerEngine(background, { gpu: false }) : hostEngine({ gpu: false, log: sessionsLog.child("processes") });
    return (await processEngine.sample()).processes;
  };
  // A session in tmux is raised through the client attached to it, which may be in an editor's
  // terminal: tmux outermost, then the editor windows, then the platform's own raise.
  const platformRaiser = withEditorWindows(withProcessTable(
      defaultRaiser(process.platform, {
        env,
        log: sessionsLog.child("focus"),
        // read on the background worker: a call of a millisecond, five under load
        ...(background.threaded ? { commandLine: (pid: number) => background.call<string | false | null>("proc.commandLine", { pid }, { class: "read" }).then((r) => (r === false ? undefined : r)) } : {}),
      }),
      processes,
    ), { dir: join(p.home, "editors"), log: sessionsLog.child("focus") });
  const raiser = opts.raiser ?? (process.platform === "win32" ? platformRaiser : withTmux(platformRaiser));
  // tether, which the sessions cophylad starts run in, so what the user sends them is typed as theirs.
  // The PATH the user's own shells have, where a command they type is found: the login shell's
  // on a Mac started outside a terminal, else the daemon's own, which is the terminal's.
  const userPath = opts.loginEnv?.shellPath;
  const tether =
    opts.tether ??
    (env["NODE_ENV"] === "test"
      ? undefined
      : new Tether({ config: config.tether, env: scrub(env), dataDir: p.data, nodeId: identity.id, log: sessionsLog.child("tether"), ...(userPath !== undefined ? { userPath } : {}), ...(install ? { versionDir: install.versionDir } : { repoRoot: repoRootFromHere() }) }));
  // Muse's adapter also reads each login's plan usage off its host, for the limits below.
  let muse: MuseAdapter | undefined;
  const adapters = (host: SessionHost): HarnessAdapter[] => {
    if (opts.adapters) return opts.adapters(host, sessionsLog);
    muse = new MuseAdapter({ host, log: sessionsLog.child("muse"), version: PLATFORM_VERSION, dataDir: p.data, raiser, isAlive, asks, askTimeoutS: config.sessions.hook_timeout_s, env });
    return [
      // A Claude session's cost is each model's tokens at that model's prices, its sub-agents' among them.
      // Every call it counts goes to the spend ledger too, the Usage page's.
      new ClaudeAdapter({ host, log: sessionsLog.child("claude"), raiser, price: (model, tokens) => pricer.cost(model, tokens), ledger }),
      // A Codex session known by its hooks and its process ends when the process does, SessionEnd or not.
      // Its questions to the user are asks; a dialog's answers are typed into its terminal.
      new CodexAdapter({ host, log: sessionsLog.child("codex"), version: PLATFORM_VERSION, raiser, isAlive, asks, askTimeoutS: config.sessions.hook_timeout_s, ...(tether ? { terminal: tether } : {}) }),
      muse,
    ];
  };
  // The price table prices a harness session's tokens where the harness states no cost, and the brain's calls in the samples.
  // (The adapters above are made inside `new Sessions`, after it.)
  const prices = priceTable(config.metrics.prices);
  const pricer = new Pricer(prices, log.child("metrics"));
  // The spend ledger the Usage page reads: the Claude adapter feeds it as it reads transcripts,
  // the backfill fills in the ones it does not read (made below, once the sessions are up).
  const ledger = new SpendLedger({
    store,
    price: (model, tokens) => pricer.cost(model, tokens),
    log: log.child("usage"),
    retentionDays: config.metrics.spend_retention_days,
    profiles: () => profiles.list(identity.id),
    sessionName: (id) => {
      const s = sessions.get(id) ?? store.sessions.get(id);
      return s?.name ?? s?.title ?? s?.intent;
    },
    scope: () => sessions.scopeState().scope,
    platform: process.platform,
  });
  const sessions = new Sessions({
    store,
    bus,
    asks,
    // the sessions it starts drive the web tabs with their Playwright: the endpoint names the session, sealed with the hook token
    agentEnv: (native): Record<string, string> => (api ? { PLAYWRIGHT_MCP_CDP_ENDPOINT: cdpEndpoint(api.port, hookToken, native) } : {}),
    // what a session has not read in its group chats, beside the prompt it is given (the router is made further down)
    promptNote: (s) => (config.agent_messages.enabled ? agentMessages.promptNote(s) : Promise.resolve(undefined)),
    config: config.sessions,
    nodeId: identity.id,
    log: sessionsLog,
    profiles,
    workspaces,
    adapters,
    raiser,
    hookToken,
    dataDir: p.data,
    // the tracker's judge runs its `claude -p` there: no session of the user's
    privateDirs: [join(p.data, "tracker")],
    acp: { config: config.acp, env },
    // Where a session cophylad starts is shown: the editor's panel first, a terminal of the
    // platform's otherwise, and on a node with neither the session is headless. A test run
    // opens neither whatever its configuration says — both of these reach the real desktop,
    // and a suite that leaves windows behind, or opens one in the editor being worked in, is
    // a suite nobody can run.
    terminals: opts.terminals ?? (env["NODE_ENV"] === "test" ? [] : [
      new EditorTerminalOpener({ dir: join(p.home, "editors"), log: sessionsLog.child("terminal") }),
      new OsTerminalOpener({ platform: process.platform, dataDir: p.data, log: sessionsLog.child("terminal"), env: scrub(env), terminal: config.tether.window }),
    ]),
    ...(tether ? { tether, env: scrub(env), processes } : {}),
    pricer: (model, tokens) => pricer.cost(model, tokens),
    owners,
    agents: agentInstall,
  });
  // a harness's ask about a session is on the session's node
  asks.sessionNode = (id) => sessions.getAny(id)?.node;
  // What an explorer shows of a session: the folders under its directory, and its repository.
  const revealer = opts.revealer ?? (env["NODE_ENV"] === "test" ? undefined : systemRevealer());
  const files = new SessionFiles({ session: (id) => sessions.get(id), ...(revealer ? { revealer } : {}) });

  // The event stream every listener shares, the catalogue, the hooks and the editable layer
  // over them. The stream knows this node's sessions only: a session on another node is
  // announced by that node's stream, and its events arrive here up the link, injected once.
  const events = new EventStream({ bus, sessions, log: log.child("events") });
  const catalogue = new EventCatalogue({ node: identity.id, bus });
  const hooks = new Hooks({ stream: events, catalogue, log: log.child("hooks"), home: p.home, node: identity.id });
  const editable = new Editable({
    paths: p,
    tools,
    hooks,
    catalogue,
    views,
    memory,
    onMemory: (name, m) => store.index.reindexMemory(name, m),
    bus,
    log: log.child("editable"),
    pollMs: config.editable.poll_ms,
    hooksActive: () => (nodes?.roleOf() ?? config.node.role) === "primary",
    onFile: (rel, kind) => {
      nodes?.onFile(rel, kind);
      backup?.onFile(rel, kind);
    },
  });
  const scheduler = new TaskScheduler({ tasks, bus, stream: events, tz, log: log.child("tasks") });

  // The update module before the api, whose methods call it; its checks start after the brain.
  let api: ApiServer | undefined;
  let assistant: Assistant | undefined;
  let stopper: (() => Promise<void>) | undefined;
  const locate = () => locateBrain({ config: config.brain, env, home: p.home, ...(install ? { installDir: install.dir } : {}) });
  const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
  /** What a stop now would cut off, for an update and a restart alike. Empty means idle. */
  const busyReasons = (): string[] => {
    const reasons: string[] = [];
    const open = asks.listOpenAll().length;
    if (open > 0) reasons.push(plural(open, "open ask"));
    const held = sessions.heldCount();
    if (held > 0) reasons.push(plural(held, "held hook response"));
    const prompts = sessions.acpInFlight();
    if (prompts > 0) reasons.push(`${plural(prompts, "agent prompt")} in flight`);
    if (brain?.state === "starting") reasons.push("brain starting");
    const inflight = brain?.inflightCount ?? 0;
    if (inflight > 0) reasons.push(`${plural(inflight, "brain request")} in flight`);
    if (assistant?.busy) reasons.push("the chat mid-turn");
    return reasons;
  };
  const update = new Update({
    config: config.update,
    dataDir: p.data,
    nodeId: identity.id,
    platformVersion: PLATFORM_VERSION,
    keys: opts.update?.keys ?? RELEASE_KEYS,
    ...(install ? { install } : {}),
    brain: () => brain,
    locate,
    busy: busyReasons,
    uiConnected: () => api?.clients().some((c) => c.kind === "ui") ?? false,
    desktopAttached: () => clients.desktopAttached(),
    exit:
      opts.update?.exit ??
      ((code, how) => {
        void (stopper ? stopper() : Promise.resolve()).finally(() => {
          // No desktop app to start the next version: the launcher does, once this process is gone.
          if (how?.relaunch && install) relaunchAfterUpdate(install, env, log.child("update"));
          // the last lines written now: with a worker started, Bun exits without the exit event
          flushLogs();
          process.exit(code);
        });
      }),
    store,
    bus,
    log: log.child("update"),
    onModel: (name, dir) => voice?.onModel(name, dir),
    voiceIdle: () => voice?.idle() ?? true,
    beta: () => cloud.betaFeed(),
    ...(opts.update?.fetch ? { fetch: opts.update.fetch } : {}),
    ...(opts.update?.target ? { target: opts.update.target } : {}),
    ...(opts.update?.applyRetryMs !== undefined ? { applyRetryMs: opts.update.applyRetryMs } : {}),
    ...(opts.update?.idlePollMs !== undefined ? { idlePollMs: opts.update.idlePollMs } : {}),
    ...(opts.update?.exitDelayMs !== undefined ? { exitDelayMs: opts.update.exitDelayMs } : {}),
  });

  // The clients of both listeners, the grants they authenticate with, and the pairing
  // window that makes one. The registry is shared: a notification reaches a phone and a
  // desktop alike, and speech reaches exactly one client. What this node mints while it is
  // not the primary is its own alone. The phones paired before grants move in place: into
  // the primary's grants on a node whose rows were the primary's (a primary, a backup), into
  // its own on any other.
  const clients = new ClientRegistry();
  const grants = new Grants({ store, registry: clients, local: () => (nodes?.roleOf() ?? config.node.role) !== "primary" });
  const migrated = grants.migrate(config.node.role === "primary" || config.node.backup ? GRANTS_NS : LOCAL_GRANTS_NS);
  if (migrated > 0) log.info("paired phones moved to grants, with full access", { count: migrated });
  // `node.restart`: a desktop app on this machine starts the next daemon, else this one does.
  const restart = new Restart({
    busy: busyReasons,
    desktopAttached: () => clients.desktopAttached(),
    preflight: opts.restart?.preflight ?? (() => checkSuccessor(join(p.data, "cophylad.log"))),
    respawn: opts.restart?.respawn ?? (() => spawnSuccessor(join(p.data, "cophylad.log"))),
    stop: () => (stopper ? stopper() : Promise.resolve()),
    exit:
      opts.restart?.exit ??
      ((code) => {
        flushLogs();
        process.exit(code);
      }),
    log: log.child("restart"),
    ...(opts.restart?.delayMs !== undefined ? { delayMs: opts.restart.delayMs } : {}),
  });
  const pairing = new Pairing({ grants });
  const tickets = new ViewTickets();
  const sidecars = new Sidecars({ dir: p.sidecars, log: log.child("sidecars") });

  // The sampler: this machine through the OS engine, owned by session, delivered to the clients that subscribed.
  const metricsLog = log.child("metrics");
  // Each login's plan limits: on every sample while someone watches, and read now for `profile.limits`.
  // Under test a login's limits are read only through a fetch the test hands in: never the network.
  const limits =
    config.metrics.limits && (opts.metrics?.limitsFetch || env["NODE_ENV"] !== "test")
      ? new PlanLimits({
          profiles: () => profiles.list(identity.id),
          log: metricsLog.child("limits"),
          meta: store.meta,
          muse: (id) => muse?.limits(id) ?? Promise.resolve(undefined),
          // a Mac keeps a Claude login in the Keychain, not in `.credentials.json`
          ...(process.platform === "darwin" && !opts.metrics?.limitsFetch ? { keychain: (dir: string) => claudeKeychainSecret(dir) } : {}),
          ...(opts.metrics?.limitsFetch ? { fetch: opts.metrics.limitsFetch } : {}),
          ...(opts.metrics?.now ? { now: opts.metrics.now } : {}),
        })
      : undefined;
  // Under test the daemon reads no GPU: a reader's first sample holds the loop for its driver or
  // PDH's counter catalogue, up to half a second, past a test link's two missed heartbeats. The
  // readers have tests of their own.
  const metrics = new Metrics({
    config: config.metrics,
    nodeId: identity.id,
    store,
    bus,
    log: metricsLog,
    engine:
      opts.metrics?.engine ??
      (config.metrics.enabled
        ? background.threaded
          ? workerEngine(background, { gpu: config.metrics.gpu && env["NODE_ENV"] !== "test" })
          : hostEngine({ gpu: config.metrics.gpu && env["NODE_ENV"] !== "test", log: metricsLog })
        : { name: "off", sample: () => ({ at: Date.now(), monoNs: 0n, cores: 1, cpu: { busyNs: 0, totalNs: 0 }, memory: { used: 0, total: 0 }, processes: [] }) }),
    // every partition's sessions are owned; the workspace nodes' are then kept from the machine's audience
    sessions: { pids: () => sessions.pidsAll(), list: () => sessions.list() },
    partitions: { sessionNode: (id) => sessions.getAny(id)?.node, isPrivate: (node) => owners.isPrivate(node) },
    brainPid: () => brain?.pid,
    loopLag: () => watchdog?.lag(),
    // tether's hosts count as sidecars: what a session's own tree does not claim of them (a terminal's console host) is theirs.
    sidecarPids: () => new Map([...sidecars.list().flatMap((s) => (s.pid !== undefined ? [[s.pid, s.name] as [number, string]] : [])), ...(tether?.hostPids() ?? []).map((pid) => [pid, "tether"] as [number, string]), ...(direct.pid !== undefined ? [[direct.pid, "cophyla-net"] as [number, string]] : [])]),
    // A subscriber named `link:…` is the primary watching this node: its samples go up the node link;
    // one named `guest:<node>:…` is a workspace node's primary, whose go up that node's link alone.
    deliver: (id, sample) => (id.startsWith("guest:") ? (guests?.deliverSample(id, sample) ?? false) : id.startsWith("link:") ? (nodes?.deliverSample(sample) ?? false) : clients.send(id, "metrics.sample", sample)),
    ...(limits ? { limits } : {}),
    ...(opts.metrics?.now ? { now: opts.metrics.now } : {}),
    ...(opts.metrics?.manual ? { manual: true } : {}),
  });
  // The brain's listeners: on the primary, beside the scheduler; a metric one watches its node's samples.
  const listeners = new Listeners({
    store,
    bus,
    stream: events,
    nodeId: identity.id,
    knownEvent: (name) => catalogue.ownerOf(name) !== undefined,
    knownNode: (id) => nodes?.forwardHost.registryList().some((n) => n.id === id) ?? false,
    session: (id) => sessions.get(id) ?? nodes?.forwardHost.mirrorSessions().find((s) => s.id === id),
    task: (id) => tasks.get(id),
    metrics,
    remote: {
      watch: (client, node, intervalMs) => nodes!.forwardHost.remoteMetrics.subscribe(client, node, intervalMs, "owners"),
      unwatch: (client) => nodes!.forwardHost.remoteMetrics.unsubscribe(client),
    },
    log: log.child("listeners"),
    settleMs: opts.listeners?.settleMs ?? LISTENER_SETTLE_MS,
  });
  /** Where replies are read out, decided on the primary; built once the terminals are. */
  let delivery: Delivery | undefined;
  /** What runs on the primary alone beside the brain, started and stopped with the role. */
  const automation = {
    start: () => {
      scheduler.start();
      listeners.start();
      delivery?.start();
    },
    stop: () => {
      scheduler.stop();
      listeners.stop();
      delivery?.stop();
    },
  };

  const affinity = opts.voice?.affinity === null ? undefined : (opts.voice?.affinity ?? (config.voice.enabled ? resolveAffinity(config.voice.cpu_affinity, log.child("voice")) : undefined));
  const voiceLog = log.child("voice");
  const ttsPy = new TtsPy({
    root: join(p.sidecars, "tts-py"),
    shipped: TTS_PY_DIR,
    config: config.voice,
    log: voiceLog.child("tts-py"),
    sidecars,
    progress: (event) => voice?.setup(event),
    ...(affinity !== undefined ? { affinity } : {}),
  });
  /** What a reply's references are called when they are read out. */
  const names: SpeechNames = {
    session: (id) => {
      const s = sessions.get(id);
      if (!s) return undefined;
      const ws = s.workspace ? workspaces.get(s.workspace) : undefined;
      return ws?.name ?? s.title ?? s.intent;
    },
    task: (id) => tasks.get(id)?.title,
    thread: (id) => chat.get(id)?.topic,
    ask: (id) => asks.get(id)?.title,
  };
  /** The app's voice picks, the routes among them. */
  const voicePrefs = storePrefs(store);
  /** Transcription and speech over the network, routed as the model is, first where the app said. */
  const online: OnlineDeps = {
    sttRoutes: () => routesFor(config.providers.stt, voicePrefs.read().sttRoute),
    ttsRoutes: () => routesFor(config.providers.tts, voicePrefs.read().ttsRoute),
    // Settings' Clean up speech, read as each utterance begins.
    clean: () => voicePrefs.read().sttClean === true,
    // One live session on the server is one of Gemini's: a longer utterance goes on in the next (`live.ts`).
    server: cloud.speechRoute({ maxSeconds: LIVE_MAX_SECONDS }),
    gemini: {
      apiKey: () => keys.gemini(),
      baseUrl: config.providers.gemini.base_url,
      model: config.providers.gemini.stt_model,
      liveModel: config.providers.gemini.stt_live_model,
      cleanModel: config.providers.gemini.stt_clean_model,
      ...(opts.voice?.liveConnect ? { connect: opts.voice.liveConnect } : {}),
    },
    deepinfra: { apiKey: () => keys.deepinfra(), baseUrl: config.providers.deepinfra.base_url, model: config.providers.deepinfra.tts_model },
    ...(config.voice.stt_language ? { language: config.voice.stt_language } : {}),
    log: voiceLog.child("online"),
  };
  voice = new Voice({
    config: config.voice,
    dataDir: p.data,
    bus,
    log: voiceLog,
    clients,
    chat,
    activity,
    models: modelResolver({ ...(config.voice.models_dir ? { override: config.voice.models_dir } : {}), dataDir: p.data, update, log: voiceLog }),
    sidecars,
    engines:
      opts.voice?.engines ??
      localEngines({ dataDir: p.data, log: voiceLog, ...(affinity !== undefined ? { affinity } : {}), ttsPy, ...(config.voice.models_dir ? { modelsDir: config.voice.models_dir } : {}) }),
    hosted: { stt: (engine) => (engine === "gemini" ? onlineStt(online) : onlineLiveStt(online)), tts: () => onlineTts(online) },
    names,
    onStageChange: () => bus.emit("node.state", node()),
    prefs: voicePrefs,
    keys: () => keys.status(),
    routes: { stt: config.providers.stt, tts: config.providers.tts },
  });

  /** This node on its own network: built once the api is, and asked from here on by what names the LAN listener. */
  let lan: Lan | undefined;

  // The pipes a stream page's connections ride where there is no route to its desktop: from a
  // phone's forwarder or a window's forwarder here, over the links, to the host's loopback proxy.
  // A transfer's files ride them too, from the file on the machine that has it.
  const pipes = new PipeHub({
    selfId: () => identity.id,
    loopbackPort: () => remote!.loopback.port(),
    clientWire: (client) => ({
      data: (pipe, data) => clients.sendLocal(client, "remote.pipe.data", { pipe, data }),
      ack: (pipe, bytes) => void clients.sendLocal(client, "remote.pipe.ack", { pipe, bytes }),
      close: (pipe, reason) => void clients.sendLocal(client, "remote.pipe.close", { pipe, reason: reason.slice(0, 200) }),
    }),
    linkWire: (target) => nodes?.linkWire(target),
    nextHop: (target) => nodes?.nextHop(target),
    openOnLink: (hop, params) => nodes!.openPipeOn(hop, params),
    openFileOnLink: (hop, params) => nodes!.openFilePipeOn(hop, params),
    openFile: (target, deliver, gone) => {
      const require = nodes?.requirePath();
      return openSource(target, deliver, gone, require ? { require } : {});
    },
    openPortOnLink: (hop, params) => nodes!.openPortPipeOn(hop, params),
    portOf: (share, viewer) => ports.portOf(share, viewer),
    meter: (share) => ports.meter(share),
    // a port's bytes ride only a link or a client that carries them straight, never the relay
    straight: (source) => {
      if (source.startsWith("link:")) return nodes?.straight(source.slice("link:".length)) ?? false;
      const entry = clients.get(source.slice("client:".length));
      if (!entry) return false;
      if (entry.listener === "loopback" || entry.listener === "controller") return true;
      return entry.listener === "p2p" && entry.client.path !== "turn";
    },
    log: log.child("pipes"),
  });

  // A machine's localhost opened on another of the user's devices: the shares of this machine's
  // ports, and the forwards of other machines' this node's clients opened, their pipes the ones above.
  const portsOs = hostOs();
  const ports: Ports = new Ports({
    selfId: identity.id,
    get selfName() {
      return identity.name;
    },
    hands: () => nodes?.role.hands === true,
    sharesNone: () => (config.node.scope.kind !== "machine" || nodes?.confinement()?.active ? "this machine shares some folders alone, not its localhost" : nodes?.role.hands ? "this machine is lent as hands: its localhost is its owner's" : undefined),
    hub: pipes,
    gate,
    log: log.child("ports"),
    request: (target, method, params) => nodes!.linkRequest(target, method, params, { timeoutMs: SHARE_TIMEOUT_MS }),
    host: (target) => {
      const row = nodes?.registry.get(target);
      if (!row) return undefined;
      return { name: row.name, online: row.status === "online", machine: row.scope.kind === "machine", hands: row.hands === true, door: row.door !== undefined, ports: row.capabilities.ports === true };
    },
    primaryName: () => {
      const id = nodes?.primaryId();
      return id ? nodes?.registry.get(id)?.name : undefined;
    },
    way: (target) => nodes?.portWay(target) ?? { refused: "none" },
    notify: (client, forwards) => void clients.sendLocal(client, "port.state", { forwards }),
    list: () =>
      listPorts({
        os: portsOs,
        exec: defaultExec,
        own: () => [process.pid],
        helpers: () => sidecars.list().flatMap((s) => (s.pid !== undefined ? [s.pid] : [])),
        ...(portsOs === "windows" ? { processes: () => windowsProcessesAsync(defaultExec) } : {}),
      }),
    tls: (port) => speaksTls(port),
    ...(opts.ports ?? {}),
  });

  // The remote desktop: this node's host, the viewers it runs for its clients, the brain's
  // screenshot. A viewer's PIN reaches the desktop's owner through the nodes module; a
  // stream with no route to its desktop gets its ticket there over the links, and its pipes.
  remote = new Remote({
    config: config.remote,
    store,
    nodeId: identity.id,
    // read each time: the user may rename the machine while it runs
    get nodeName() {
      return identity.name;
    },
    nodeNamed: (name) => (name === identity.name ? identity.id : nodes?.registry.list().find((n) => n.name === name)?.id),
    dir: join(p.data, "remote"),
    sidecarsDir: p.sidecars,
    bus,
    log: log.child("remote"),
    sidecars,
    // This node's own host is asked through the gate as the client that opened the desktop, so the
    // pairing is audited here like any other; another node's is carried there and gated by its owner.
    pairOn: async (target, pin, via) => {
      if (target !== identity.id) return nodes!.pairOn(target, pin);
      const principal = { kind: "user", client: via } as const;
      await gate.run({ principal, via, action: "remote.pair", target: pin.name, args: { node: target, ...pin }, sessionKey: via, ask: pairAsk(pin.name) }, () => remote!.pair(pin.pin, pin.name));
    },
    addressOf: (target) => nodes!.addressOf(target),
    lanRoute: (target) => nodes!.lanRoute(target),
    lanIps: () => lanEndpoints().ips,
    onStateChange: () => bus.emit("node.state", node()),
    links: { request: (target, method, params, o) => nodes!.linkRequest(target, method, params, o) },
    pipes,
    streamPort: () => lan?.streamPort,
    direct: {
      get ready() {
        return direct.ready;
      },
      get choice() {
        return direct.choice;
      },
      get reason() {
        return direct.reason;
      },
      switchOn: () => direct.enable(),
      whenReady: (ms) => direct.whenReady(ms),
      iceServers: () => direct.iceServers(),
      request: (method, params) => direct.request(method, params),
    },
    doorState: () => door?.state(),
    ...(opts.remote ?? {}),
  });

  // Direct connections: the helper, run while the owner has them switched on, signed in, on a
  // plan that has them. It runs from a copy in a folder that never moves, which a firewall rule can name.
  const direct = new Direct({
    config: config.direct,
    nodeId: identity.id,
    store,
    bus,
    log: log.child("direct"),
    // A node with no account of its own (a guest) runs its direct connections on its
    // primary's while it is linked: the plan's word and the TURN credentials come over the link.
    cloud: {
      get signedIn() {
        return cloud.signedIn || (nodes?.linked() ?? false);
      },
      entitlement: () => {
        const e = cloud.entitlement();
        return cloud.signedIn || !nodes?.linked() ? e : { ...e, hosted: { ...e.hosted, direct: true } };
      },
      turnCredentials: () => (cloud.signedIn ? cloud.turnCredentials() : nodes!.turnFromPrimary()),
      directReport: (report) => (cloud.signedIn ? cloud.directReport(report) : Promise.resolve()),
      onUp: (fn) => cloud.onUp(fn),
    },
    command:
      env["NODE_ENV"] === "test"
        ? () => undefined
        : () => {
            const found = locateNet({ config: config.direct, env, ...(install ? { versionDir: install.versionDir } : { repoRoot: repoRootFromHere() }) });
            return found ? stageNet(found.path, install ? join(install.dir, "bin") : join(p.data, "net")) : undefined;
          },
    env: helperEnv(env),
    remoteDir: join(p.data, "remote"),
    ...(opts.direct?.command ? { command: opts.direct.command } : {}),
    ...(opts.direct?.spawn ? { spawn: opts.direct.spawn } : {}),
    ...(opts.direct?.now ? { now: opts.direct.now } : {}),
  });
  // a guest's direct connections follow its link: they may run while it is linked, on the primary's plan
  bus.on("node.state", (row) => {
    if (row.id === identity.id && !cloud.signedIn) void direct.evaluate();
  });
  // Phones on data channels: offered over the relay, served by the api once open.
  const directClients = new DirectClients({
    direct,
    log: log.child("direct"),
    // a phone's data channel is keyed from its grant's key, as its relay tunnels are: a grant that ended opens none
    controllerKey: (controller) => {
      const row = grants.get(controller);
      return row?.kind === "controller" && !grants.expired(row) ? grants.key(controller) : undefined;
    },
    accept: () => (api ? (sock, o) => api!.acceptTunnel(sock, o) : undefined),
    sendTo: (client, method, params) => clients.sendLocal(client, method, params),
    ...(opts.direct?.openTimeoutMs !== undefined ? { openTimeoutMs: opts.direct.openTimeoutMs } : {}),
  });

  // The sign-in door (Windows): the switch, the pipe to its service, the kit it is handed. It
  // is attached before the links start, so a door that holds this machine's link stands down
  // first and hands back what it held.
  // a test daemon looks for no door unless it is given one
  const doorOs = opts.door?.os ?? (env["NODE_ENV"] === "test" ? "linux" : hostOs());
  const doorRefusal = (): string | undefined => {
    if (nodes?.roleOf() === "primary") return "this machine is the primary: it cannot be reached at its sign-in screen yet";
    if (nodes?.confinement()?.active) return "this machine shares some folders alone, not its desktop";
    if (!remote?.enabled) return "share this desktop first";
    return undefined;
  };
  const doorManager = new DoorManager({
    os: doorOs,
    meta: store.meta,
    log: log.child("door"),
    kit: () =>
      buildKit({
        node: () => ({ id: identity.id, name: identity.name }),
        linkFile: p.linkFile,
        remoteDir: join(p.data, "remote"),
        config,
        role: () => nodes!.roleOf(),
        hands: () => nodes!.member()?.role === "hands",
        confined: () => nodes!.confinement()?.active === true,
        registry: () => nodes!.registry.list(),
        epoch: () => nodes!.epoch(),
        lastPrimary: () => nodes!.lastPrimary(),
        hostKind: () => remote!.state().host.kind,
        display: () => remote!.state().host.display ?? displaySize(doorOs),
        sharing: () => remote!.enabled,
        directEnabled: () => direct.enabled,
        machines: () => remote!.pairedMachines(),
        platform: { version: PLATFORM_VERSION, protocol: PROTOCOL_VERSION },
      }),
    nodes: { adoptKey: (key) => nodes!.adoptKey(key), revokedAway: () => nodes!.revokedAway() },
    refusal: doorRefusal,
    install: () => (install ? { versionDir: install.versionDir, version: install.version } : undefined),
    exec: defaultExec,
    tmpDir: join(p.data, "door"),
    ...(env["COPHYLA_DOOR_PIPE"] ? { pipe: env["COPHYLA_DOOR_PIPE"] } : {}),
    onChange: () => remote?.changed(),
    ...(opts.door ?? {}),
  });
  door = doorManager;

  // The nodes module: the role, the links, the mirrors. The brain is started and stopped
  // through it, since a promotion or a step-down moves the brain with the role.
  const speech = { target: (p: Parameters<Delivery["target"]>[0]) => (delivery ? delivery.target(p) : ("legacy" as const)) };
  // The assistant: the session the chat runs in, on the user's own Claude Code or Codex. It
  // comes up and goes down with the brain, so it runs on the primary alone. Its Codex host is
  // a thread on an app-server of its own under the profile, apart from the adapter's.
  const assistantLog = log.child("assistant");
  const chatAgent = new Assistant({
    config: { ...config.assistant, enabled: opts.assistant ?? (env["NODE_ENV"] === "test" ? false : config.assistant.enabled) },
    dataDir: p.data,
    nodeId: identity.id,
    kv: store.kv,
    bus,
    log: assistantLog,
    sessions,
    profiles,
    chat,
    brain: () => {
      const b = brain;
      return b ? { up: b.state === "up", request: (method, params, timeoutMs) => b.request(method, params, timeoutMs), send: (event) => b.send(event) } : undefined;
    },
    port: () => api!.port,
    hookToken,
    codex: (profile, hostEvents, o) =>
      new CodexHost({
        profile,
        events: hostEvents,
        config: o.config,
        system: o.system,
        cwd: o.cwd,
        server: (handlers) =>
          new CodexAppServer({
            command: profile.exec?.command ?? "codex",
            args: profile.exec?.args ?? [],
            env: { ...env, ...profile.env, CODEX_HOME: profile.configDir },
            log: assistantLog.child("codex"),
            version: PLATFORM_VERSION,
            ...handlers,
          }),
        claim: (thread) => sessions.claimAssistant("codex", thread),
        log: assistantLog,
      }),
  });
  assistant = chatAgent;
  /** The daemon is stopping: the chat's session is left running for the next one to meet again. */
  let stopping = false;
  const capDeps = { node, asks, profiles, sessions, workspaces, chat, tasks, prompts, memory, tools, catalogue, llm, store, voice, speech, metrics, remote, listeners, files, assistant: () => chatAgent, terminals: { list: () => nodeTerminals?.rows.list() ?? [] }, leaders: () => (routesHere() ? leadersLive : undefined), ...(limits ? { limits } : {}) };
  // The link is built before anything can raise an event, so a hook's first emit or a
  // trigger missed while the daemon was down waits in its outbox for the handshake; the
  // brain itself is spawned once everything it can ask for is there.
  const buildBrain = (): BrainLink | undefined => {
    if (brain) return brain;
    if (!(opts.brain ?? config.brain.enabled ?? true)) return undefined;
    if (!locate()) {
      log.info("brain off: nothing to run", { home: p.home });
      return undefined;
    }
    brain = new BrainLink({
      config: config.brain,
      locate,
      beforeSpawn: () => update.beforeBrainSpawn(),
      verify: (loc) => update.verifyBrain(loc),
      onRefused: (loc, reason) => update.onBrainRefused(loc, reason),
      nodeId: identity.id,
      role: "primary",
      platformVersion: PLATFORM_VERSION,
      tz,
      log: log.child("brain-link"),
      bus,
      stream: events,
      gate,
      policy,
      chat,
      store,
      env,
      methods: capDeps,
      wrapMethods: (table) => withForwarding(table, nodes!.forwardHost),
      entitlement: () => cloud.entitlementToken(),
      onUp: () => chatAgent.onBrainUp(),
    } satisfies BrainLinkDeps);
    return brain;
  };
  let brainSpawned = false;
  const startBrain = async () => {
    const b = buildBrain();
    if (!b || brainSpawned) return;
    brainSpawned = true;
    events.prime(sessions.list());
    chatAgent.start();
    await b.start();
  };
  const stopBrain = async () => {
    const b = brain;
    // Before the brain goes, so it hears the session's last state; a role given away ends the session's program.
    await chatAgent.stop({ keep: stopping });
    brain = undefined;
    brainSpawned = false;
    if (b) await b.stop();
  };
  // The pinned agents, once built: a closed one's machine is where its requests go.
  let pinsRef: Pins | undefined;
  nodes = new Nodes({
    config,
    paths: p,
    store,
    background,
    bus,
    gate,
    policy,
    clients,
    samples: (client, sample) => (client.startsWith("listener:") ? listeners.sample(client, sample) : undefined),
    events,
    editable,
    scheduler: automation,
    tasks,
    asks,
    chat,
    sessions,
    workspaces,
    served: (primaryId) =>
      nodeServedTable({ ...capDeps, quotes: { entry: () => undefined }, stream: { take: () => undefined, push: () => undefined, reset: () => undefined } as never }, primaryId, {
        confine: () => (nodes?.confinement()?.active ? nodes.confinement() : undefined),
        agents: () => (config.agent_messages.enabled ? agentMessages : undefined),
        trusted: () => nodes?.trustsPrimary() ?? false,
      }),
    startBrain,
    stopBrain,
    self: node,
    identity,
    metrics,
    ledger,
    remote: () => remote,
    door: doorManager,
    // the viewers the door held while no one was signed in here open this desktop again unasked, a moment
    ticketDecide: (t, from) => (doorManager.allowsReopen(StreamLinks.viewerKey(from.id, t.viewer)) ? { decision: "allow", why: "it was watching this desktop through its sign-in door moments ago" } : undefined),
    profiles,
    scope: sessions,
    files,
    terminals: () => nodeTerminals,
    direct: () => direct,
    pipes: () => pipes,
    ports: () => ports,
    transfers: () => transfers,
    folders: (path, opts) => folders(path, opts),
    ...(opts.direct?.link ? { directTiming: opts.direct.link } : {}),
    log: log.child("nodes"),
    platformVersion: PLATFORM_VERSION,
    tz,
    grants,
    relayGrant: (peer, o) => cloud.relayGrant(peer, o),
    revokeRelay: (peer) => cloud.revokeRelay(peer),
    lanSpki: () => lan?.spki,
    account: () => cloud.account,
    turn: () => direct.turn.get(),
    tools: { source: (name) => tools.source(name), risk: (name) => tools.risk(name) },
    onGrantsChanged: () => sweepGrants(),
    ...(opts.nodes?.discovery ? { discovery: opts.nodes.discovery } : {}),
    relayHost: () => api?.relayHost,
    lanPort: () => lan?.server?.port,
    lanIps: () => lanEndpoints().ips,
    arbiter: () => cloud.arbiter,
    signedIn: () => cloud.signedIn,
    onRole: (primary) => {
      backup?.onRole(primary);
      // what this node ends by itself follows the role
      grantClock?.arm(true);
      if (primary) {
        // the retired brain_sends is read once by the primary, as soon as this node is it
        leadersLive.migrate();
        // a view that connected while this node claimed the role was refused what only the primary
        // keeps (its groups, leaders, conversations); the claim at start is announced nowhere else
        bus.emit("node.state", node());
      }
    },
    guests: () => guests,
    agents: () => (config.agent_messages.enabled ? agentMessages : undefined),
    // a secondary reads another person's file through here, for a transfer started for it
    peerFiles: () => {
      const pf = peerFilesLive;
      if (!pf || !(nodes!.roleOf() === "primary" || nodes!.member() === undefined)) return undefined;
      return {
        tree: async (n, src, from) => {
          if (!pf.mayPull(n, src)) throw new RpcError("denied", "that machine was sent no such file");
          return pf.pullTree(src, from);
        },
        read: async (n, src, rel, at) => {
          if (!pf.mayPull(n, src)) throw new RpcError("denied", "that machine was sent no such file");
          const r = await pf.pullRead(src, rel, at);
          return { data: Buffer.from(r.data).toString("base64"), size: r.size, mtimeMs: r.mtimeMs };
        },
      };
    },
    // the chat's message to a session of another node: as the user's words where it leads it
    chatLead: (id) => {
      const s = routesHere() ? knownSessions().find((x) => x.id === id) : undefined;
      return s ? leadersLive.route("chat", s) : undefined;
    },
    pinnedNode: (id) => pinsRef?.nodeOf(id),
    ...(opts.nodes?.now ? { now: opts.nodes.now } : {}),
  });
  const forwardHost = nodes.forwardHost;
  // Agent messaging: every agent session's `cophyla-agents` server, routed by the primary.
  const cluster = nodes;
  // A workspace of this machine's, or of a linked node's as its mirror here has it: a folder an agent may lead.
  const anyWorkspace = (id: string) => workspaces.get(id) ?? forwardHost.mirrorWorkspaces().find((w) => w.id === id);
  // A leader of a folder starting an agent there, as the brain's start goes, and ending one, as the user's own stop does.
  const leadOps: AgentLeadOps = {
    workspace: anyWorkspace,
    spawn: async ({ harness, workspace, prompt, mode }) => {
      const params = { harness, workspace: workspace.id, prompt, ...(mode !== undefined ? { mode } : {}) };
      if (workspace.node === identity.id) return { id: (await sessions.spawn(params, { profiles })).id };
      return (await forwardHost.forward(workspace.node, "session.spawn", params, {})) as { id: string };
    },
    stop: async (s) => {
      if (s.node === identity.id) await sessions.stopSession(s.id, { as: "user" });
      else await forwardHost.forward(s.node, "session.stop", { id: s.id, as: "user" }, {});
    },
  };
  const agentMessages: AgentMessages = new AgentMessages({
    config: () => config.agent_messages,
    self: () => ({ id: identity.id, name: node().name }),
    sessions: {
      list: () => sessions.list(),
      get: (id) => sessions.get(id),
      send: (id, text, o) => sessions.send(id, text, o),
      codexThread: (id) => sessions.live("codex", id),
      claudeSession: (id) => sessions.live("claude", id),
      byPipe: (pipe) => sessions.byPipe(pipe),
      byPid: (pid) => sessions.byPid(pid),
      byNonce: (nonce) => sessions.byNonce(nonce),
      byTerminal: (id) => sessions.byTerminalId(id),
      bypasses: (id) => sessions.bypasses(id),
      acceptsInbound: (id) => sessions.acceptsInbound(id),
    },
    cluster: {
      // the primary routes, and so does a node in no cluster; a secondary's go up its link
      routes: () => cluster.roleOf() === "primary" || cluster.member() === undefined,
      primaryName: () => cluster.primaryName(),
      primaryLinked: () => cluster.linked(),
      mirrorSessions: () => forwardHost.mirrorSessions(),
      ownerOfSession: (id) => forwardHost.ownerOfSession(id),
      nodes: () => forwardHost.registryList(),
      linked: (n) => forwardHost.linked(n),
      forward: (n, method, params, o) => forwardHost.forward(n, method, params, o),
      requestPrimary: (method, params, o) => cluster.requestPrimary(method, params, o),
      grant: (id) => grants.get(id),
      mirrorAsk: (id) => forwardHost.mirrorAsk(id),
    },
    gate,
    log: log.child("agentmsg"),
    version: PLATFORM_VERSION,
    connections: () => connections,
    focus: () => focusLive,
    groups: () => groupsLive,
    teammates: () => (routesHere() ? teammatesLive : undefined),
    peerFiles: () => (routesHere() ? peerFilesLive : undefined),
    leaders: () => (routesHere() ? leadersLive : undefined),
    reports: () => (routesHere() ? reportsLive : undefined),
    talk: () => talkHere(),
    notes: () => (routesHere() ? notesLive : undefined),
    pins: () => (routesHere() ? pinsRef : undefined),
    lead: () => (routesHere() ? leadOps : undefined),
    files: () => agentFiles,
    asks,
    ...(opts.transfers?.toolWaitMs !== undefined ? { toolWaitMs: opts.transfers.toolWaitMs } : {}),
    accepting: acceptInBypass,
    accept: (on) => {
      store.kv.put(AGENT_SWITCH_NS, "accept_in_bypass", on);
      log.info("agents' messages into bypass sessions", { accept: on });
      void sessions.installAgents();
      bus.emit("node.state", node());
    },
  });
  // The transfers this machine receives: it pulls each from the machine that has it, over the pipes.
  const nodesLive = nodes;
  transfers = new Transfers({
    selfId: () => identity.id,
    nodeName: (id) => (id === identity.id ? node().name : (nodesLive.registry.get(id)?.name ?? id)),
    dataDir: p.data,
    bus,
    pipes,
    tree: (n, path, from) => nodesLive.tree(n, path, from),
    reachable: (n) => nodesLive.reachable(n),
    nodes: () => nodesLive.registry.list(),
    primary: () => nodesLive.primaryId(),
    hop: (n) => nodesLive.hopOf(n),
    require: (path) => nodesLive.requirePath()?.(path),
    // a message of cophyla's own, to an agent session of this machine
    tell: async (session, text) => {
      await agentMessages.deliverHere(session, text, { messageId: newId("agentMessage") });
    },
    // another person's file: read through the primary, which holds the link to their Cophyla
    peer: {
      tree: async (src, from) => {
        if (routesHere()) return peerFilesLive!.pullTree(src, from);
        return nodeLinkRequests["peer.file.tree"].result.parse(await cluster.requestPrimary("peer.file.tree", { peer: src, ...(from !== undefined ? { from } : {}) }, { timeoutMs: 120_000 }));
      },
      read: async (src, rel, at) => {
        if (routesHere()) return peerFilesLive!.pullRead(src, rel, at);
        const r = nodeLinkRequests["peer.file.read"].result.parse(await cluster.requestPrimary("peer.file.read", { peer: src, ...(rel !== undefined ? { rel } : {}), at }, { timeoutMs: 120_000 }));
        return { data: new Uint8Array(Buffer.from(r.data, "base64")), size: r.size, mtimeMs: r.mtimeMs };
      },
    },
    log: log.child("transfers"),
    ...(opts.transfers?.backoff ? { backoff: opts.transfers.backoff } : {}),
    ...(opts.transfers?.relayConfirmBytes !== undefined ? { relayConfirmBytes: opts.transfers.relayConfirmBytes } : {}),
    ...(opts.transfers?.downloads !== undefined ? { downloads: () => opts.transfers!.downloads! } : {}),
  });
  // a machine back on its link: what waits for it tries now
  bus.on("node.state", (n) => {
    if (n.id === identity.id) transfers?.poke();
    else if (n.status === "online") transfers?.poke(n.id);
  });
  // An agent's `send_file`, on the router: what a path holds, a transfer started where it goes, and its end.
  const transfersLive = transfers;
  const ended = (t: Transfer) => t.dismissed === true || t.state === "done" || t.state === "failed" || t.state === "cancelled";
  agentFiles = {
    peek: async (n, path) => {
      const page = await nodesLive.tree(n, path);
      return { kind: page.kind, name: page.name, total: page.total, files: page.files };
    },
    start: async (params) => (params.to.node === identity.id ? transfersLive.begin(params) : ((await forwardHost.forward(params.to.node, "transfer.start", params, {})) as Awaited<ReturnType<Transfers["begin"]>>)),
    ended: (id) =>
      new Promise<Transfer>((resolve) => {
        const now = transfersLive.get(id) ?? forwardHost.mirrorTransfers().find((t) => t.id === id);
        if (now && ended(now)) return resolve(now);
        const off = bus.on("transfer.state", (t) => {
          if (t.id !== id || !ended(t)) return;
          off();
          resolve(t);
        });
      }),
  };
  // The workspace nodes: each a hands member of another person's cluster, over one folder.
  guests = new Guests({
    paths: p,
    config,
    bus,
    asks,
    audit,
    sessions,
    workspaces,
    profiles,
    tools,
    store,
    metrics,
    owners,
    identity,
    machine: { cluster: () => nodes!.member()?.cluster, knows: (id) => nodes!.registry.get(id) !== undefined },
    platformVersion: PLATFORM_VERSION,
    log: log.child("guests"),
    ...(opts.nodes?.now ? { now: opts.nodes.now } : {}),
  });
  // On a node that shares some folders alone, a session's workspace is recorded inside them.
  // A workspace node's are recorded inside the folder it owns.
  const confinementOf = (node: string) => (node === identity.id ? nodes?.confinement() : owners.confinement(node));
  workspaces.clampRoot = (root, cwd, node) => confinementOf(node)?.clamp(root, cwd) ?? root;
  // and a repository is kept on it only when its root is inside them too
  workspaces.repoInside = (node, root) => confinementOf(node)?.contains(root) ?? true;
  // What a limited client's requests and rows are about is looked up the way the forwarder routes them.
  clients.look = nodes.lookup;
  // The cloud backup's sender: hears the store and the editable layer, sends on the primary, restores onto a fresh install.
  backup = new BackupSync({
    store,
    background,
    paths: p,
    log: log.child("backup"),
    nodeId: identity.id,
    link: cloud.serverLink,
    allowed: () => cloud.hostedAllowed("backup"),
    planHasBackup: () => cloud.entitlement().hosted.backup === true,
    planBytes: () => cloud.entitlement().limits.backupBytes,
    isPrimary: () => nodes!.roleOf() === "primary",
    linkedBackups: () => nodes!.attachedBackups(),
    stopBrain,
    startBrain,
    scheduler: automation,
    tasks,
    asks,
    editable,
    clients,
    onChange: () => bus.emit("account.state", cloud.state()),
    ...(opts.cloud?.now ? { now: opts.cloud.now } : {}),
    ...(opts.backup ?? {}),
  });
  cloud.attachBackup(backup);
  // The push module: an open ask reaches a paired phone with nothing open, through the server.
  const push = new Push({
    config: config.push,
    bus,
    log: log.child("push"),
    grants,
    clients,
    cloud,
    nodeId: identity.id,
    ...(opts.push?.now ? { now: opts.push.now } : {}),
  });
  /** The relay access a freshly paired phone gets with its token, when the cloud can mint it now. */
  let relayAccessWarned = false;
  const relayAccess = async (id: string, name: string): Promise<RelayAccess | undefined> => {
    try {
      const access = await cloud.relayAccess(id, name);
      grants.setRelay(id, true);
      return access;
    } catch (e) {
      if (!relayAccessWarned) {
        relayAccessWarned = true;
        log.info("a paired phone got no relay access; it can ask relay.info later", { reason: e instanceof Error ? e.message : String(e) });
      }
      return undefined;
    }
  };
  let grantClock: GrantClock | undefined;
  /** A grant that went, or ran out, closes what it authenticated here: on a backup the primary's grants change under the replica. */
  const sweepGrants = (): void => {
    const at = Date.now();
    for (const entry of clients.withGrants()) {
      const row = grants.get(entry.client.controller!);
      if (!row || grants.expired(row, at)) clients.close(entry.client.id, 4401, "grant ended");
    }
  };
  /**
   * A phone that signed in with the account, on its pairing tunnel: a controller of its own
   * and the relay access it needs to come back (without it the pairing fails and leaves no
   * row), and the LAN listener's address and key for when it is home.
   */
  const accountPairing = async (name: string, login: string, how: RedeemHow): Promise<AccountPaired> => {
    // a browser's grant ends, and a shared computer's is never written: its page is all that holds the token
    const { controller: row, token } = grants.createController(name, { account: login, ...(how.browser ? { form: "browser" as const } : {}), ...(how.session ? { session: true } : {}) });
    let relay: RelayAccess;
    try {
      relay = await cloud.relayAccess(row.id, row.name);
    } catch (e) {
      grants.revoke(row.id);
      if (e instanceof RpcError) throw e;
      throw new RpcError("unavailable", `the relay could not be granted: ${e instanceof Error ? e.message : String(e)}`, { provider: "server" });
    }
    grants.setRelay(row.id, true);
    // a page on another origin cannot open the LAN listener: its certificate is this node's own
    const pin = how.browser ? undefined : lan?.pin();
    return { token, client: { ...row, relay: true }, relay, ...(pin ? { lan: pin } : {}) };
  };
  // The node's terminals as clients see them: a row each, and the screens a client opens; a
  // client of the primary's that opened one through the link (`link:<client>`) has its output
  // carried up.
  const terminalRows = tether ? new TerminalRows({ tether, bus, nodeId: identity.id, workspaces, env: scrub(env), sessionOf: (ref) => sessions.sessionOfTerminal(ref), agentsOf: (ref) => sessions.agentsOf(ref), onAgents: (fn) => sessions.onAgents(fn), cliOf: (ref) => sessions.cliOf(ref), owners, log: sessionsLog.child("terminals") }) : undefined;
  const viewers: ViewerSink = {
    get: (id) => (id.startsWith(LINK_VIEWER) ? nodes?.linkViewers.get() : clients.get(id)),
    send: (id, method, params) => (id.startsWith(LINK_VIEWER) ? (nodes?.linkViewers.send(id.slice(LINK_VIEWER.length), params) ?? false) : clients.send(id, method, params)),
  };
  const terminalStreams = tether && terminalRows ? new TerminalStreams({ tether, registry: viewers, rows: terminalRows, log: sessionsLog.child("terminals") }) : undefined;
  // Delivery into a session wherever it is, past focus: here, or forwarded to its node. A
  // message from another person's agent goes into the session's conversation as it lands; one
  // of the user's own agents' that focus held is there already, and lands now. `more`: messages
  // handed over with it as one (what focus held), each in its own envelope; a node older than
  // that is handed them one by one. One left out, there or on the way, is named in `dropped`.
  type Dropped = { messageId: string; why: string };
  const deliverAnywhere = async (s: Session, text: string, info: EnvelopeInfo & { mode?: AgentMode; quiet?: boolean }, more: readonly (EnvelopeInfo & { mode?: AgentMode; text: string })[] = []): Promise<{ status: "queued" | "held"; dropped?: Dropped[] }> => {
    const parts = [{ ...info, text }, ...more];
    if (more.length > 0 && s.node !== identity.id && forwardHost.registryList().find((n) => n.id === s.node)?.capabilities.bundle !== true) {
      let status: "queued" | "held" = "queued";
      const dropped: Dropped[] = [];
      for (const { text: words, ...one } of parts) {
        try {
          status = (await deliverAnywhere(s, words, one)).status;
        } catch (e) {
          dropped.push({ messageId: one.messageId, why: e instanceof Error ? e.message : String(e) });
        }
      }
      return dropped.length > 0 ? { status, dropped } : { status };
    }
    const r =
      s.node === identity.id
        ? await agentMessages.deliverHere(s.id, text, info, undefined, more)
        : ((await forwardHost.forward(s.node, "session.send", { id: s.id, text, as: "agent", agent: more.length > 0 ? { ...info, more } : info }, {})) as { status: "queued" | "held"; dropped?: Dropped[] });
    const left = new Map((r.dropped ?? []).map((d) => [d.messageId, d.why]));
    for (const { text: words, ...one } of parts) {
      const why = left.get(one.messageId);
      if (one.peer && !one.group) {
        if (why !== undefined) continue;
        const via = "teammate" in one.peer ? { teammate: one.peer.teammate } : { connection: one.peer.connection };
        talkHere()?.add(s.id, { id: one.messageId, text: words, ...(one.replyTo ? { replyTo: one.replyTo } : {}), dir: "in", with: peerParty(peerAlias(one.peer), via, one.peer.harness), ...(r.status === "held" ? { status: "held" as const } : {}) });
      } else if (one.from && !one.group) talkHere()?.settle(one.messageId, why !== undefined ? "failed" : r.status === "held" ? "held" : "sent", why);
    }
    return r;
  };
  const knownSessions = (): Session[] => {
    const own = sessions.list();
    const ids = new Set(own.map((s) => s.id));
    return [...own, ...forwardHost.mirrorSessions().filter((s) => !ids.has(s.id))];
  };
  const routesHere = () => nodes!.roleOf() === "primary" || nodes!.member() === undefined;
  // Agents' conversations: every message the router carries, kept by the primary. The first time
  // this node routes, the old ones go and, once ever, the audit log's are taken in.
  const talkLive = new TalkLog({ store, bus, log: log.child("talk") });
  let talkReady = false;
  const talkHere = (): TalkLog | undefined => {
    if (!routesHere()) return undefined;
    if (!talkReady) {
      talkReady = true;
      try {
        talkLive.prune();
        let names: Map<string, { alias: string }> | undefined;
        talkLive.importOnce((id) => {
          const s = sessions.get(id) ?? forwardHost.mirrorSessions().find((x) => x.id === id) ?? store.sessions.get(id);
          if (!s) return undefined;
          names ??= agentMessages.agentNames();
          const name = names.get(id)?.alias;
          const machine = s.node === identity.id ? node().name : forwardHost.registryList().find((x) => x.id === s.node)?.name;
          const folder = folderOf(s.cwd);
          return { ...(name ? { name } : {}), harness: s.harness, ...(machine ? { machine } : {}), ...(folder ? { folder } : {}) };
        });
      } catch (e) {
        log.warn("agents' conversations could not be prepared", { error: e instanceof Error ? e.message : String(e) });
      }
    }
    return talkLive;
  };
  // The user's own GitHub login, from the server's word on this account, for their name in group chats and to teammates.
  const selfLogin = new SelfLogin({ store, log: log.child("account"), account: () => cloud.account, attest: (aud) => cloud.attest(aud), verify: (token, aud) => cloud.verifyIdentity(token, aud) });
  const offSelfLogin = cloud.onUp(() => void selfLogin.refresh());
  void selfLogin.refresh();
  // Focus: an agent out of reach of other agents for an hour or two, or until its turn ends; kept by the primary.
  const focusLive = new Focuses({
    store,
    bus,
    log: log.child("focus"),
    routes: routesHere,
    sessions: knownSessions,
    deliver: (s, text, info, opts) => deliverAnywhere(s, text, info, opts?.more),
    lead: (s, text, by, ids) => agentMessages.typeHeld(s, text, by, ids),
    linked: (n) => n === identity.id || forwardHost.linked(n),
    ended: (session, told) => groupsLive.focusEnded(session, told),
  });
  focusLive.start();
  // Leaders: the sessions, and the chat, whose words reach a group of the user's sessions as the user's; kept by the primary.
  const leadersLive = new Leaders({
    store,
    bus,
    log: log.child("leaders"),
    routes: routesHere,
    sessions: knownSessions,
    closedPinned: (id) => pinsRef?.closedOne(id),
    node: (id) => (id === identity.id ? node() : forwardHost.registryList().find((n) => n.id === id)),
    workspace: (id) => {
      const w = anyWorkspace(id);
      return w ? { node: w.node, name: w.name } : undefined;
    },
    legacyTyped: () => config.sessions.brain_sends === "typed",
  });
  leadersLive.start();
  // Pinned agents: sessions kept for the long term, closed once idle where the user says, turned back on by a message; kept by the primary.
  const pinsLive = new Pins({
    store,
    bus,
    log: log.child("pins"),
    routes: routesHere,
    sessions: knownSessions,
    stored: (id) => sessions.get(id),
    node: (id) => (id === identity.id ? node() : forwardHost.registryList().find((n) => n.id === id)),
    linked: (n) => n === identity.id || forwardHost.linked(n),
    stop: async (s) => {
      if (s.node === identity.id) await sessions.stopSession(s.id, { as: "user" });
      else await forwardHost.forward(s.node, "session.stop", { id: s.id, as: "user" }, {});
    },
    keepOpen: (s) => (connections?.connects(s) ? "connected to another person's agent" : undefined),
    reopen: async ({ id, node: on }) => {
      if (on === identity.id) await sessions.reopen(id, { profiles });
      else await forwardHost.forward(on, "session.reopen", { id }, {});
    },
  });
  pinsRef = pinsLive;
  pinsLive.start();
  // The rail's sections the user makes in the apps, kept by the primary for every app alike.
  const sectionsLive = new Sections({ store, bus, log: log.child("sections") });
  // What a session a leader messaged does next, told to the leader as the listeners hear an idle.
  const reportsLive = new Reports({
    bus,
    log: log.child("leaders"),
    routes: routesHere,
    linked: (n) => n === identity.id || forwardHost.linked(n),
    leads: (leader, target) => leadersLive.leads(leader, target),
    alias: (id) => agentMessages.agentNames().get(id)?.alias ?? id,
    tell: (leader, text, from) => agentMessages.report(leader, text, from),
    settleMs: opts.listeners?.settleMs ?? LISTENER_SETTLE_MS,
  });
  reportsLive.start();
  // The tracker: what the user asked each agent, followed until the agent's messages answer it; kept by the primary.
  const trackerJudgeProfile = () => {
    const chosen = trackerLive.profile();
    const named = chosen !== undefined ? profiles.get(chosen) : undefined;
    const p = named?.harness === "claude" ? named : profiles.defaultFor("claude");
    // a kit's stand-in judge needs no login; the real one does
    return p && (p.status === "ok" || config.tracker.command !== undefined) ? p : undefined;
  };
  const trackerLive: Tracker = new Tracker({
    store,
    bus,
    log: log.child("tracker"),
    routes: routesHere,
    session: (id) => sessions.get(id) ?? forwardHost.mirrorSessions().find((s) => s.id === id) ?? store.sessions.get(id),
    history: (id, o) => sessions.history(id, o),
    judge: new ClaudeJudge({
      profile: trackerJudgeProfile,
      cwd: join(p.data, "tracker", "work"),
      model: config.tracker.claude_model,
      effort: config.tracker.claude_effort,
      timeoutMs: config.tracker.timeout_ms,
      ...(config.tracker.command ? { command: config.tracker.command } : {}),
      env,
      log: log.child("tracker"),
    }),
    busyEveryMs: config.tracker.busy_every_ms,
  });
  trackerLive.start();
  // Notes: what agents leave the user to read (`notify_user`), each opening at its point in the session; kept by the primary.
  const notesLive: Notes = new Notes({
    store,
    bus,
    log: log.child("notes"),
    routes: routesHere,
    history: (id, o) => sessions.history(id, o),
  });
  notesLive.start();
  // Web tabs beside agents' chats, opened by the desktop app on this machine.
  const webTabs = new WebTabs({
    bus,
    store,
    refuse: (session) => {
      const s = sessions.get(session);
      if (!s) return `no session ${session}`;
      return s.node === identity.id ? undefined : "a web tab opens on the machine the agent runs on, and this session runs on another one";
    },
    machine: () => identity.name,
    log: log.child("webtabs"),
  });
  const webTabsSeam: WebTabsSeam = {
    hello: (client) => webTabs.hostConnected(client.id),
    cdp: (token) => {
      const native = readCdpToken(hookToken, token);
      if (!native) return { refuse: "no such web tab endpoint", status: 404 };
      const rec = sessions.find("claude", native);
      if (!rec) return { refuse: "that session is not running on this machine", status: 404 };
      if (!webTabs.hosted) return { refuse: `open Cophyla's desktop app on ${identity.name}: the agent's browser is a tab in it`, status: 503 };
      const session = rec.session.id;
      const wlog = log.child("webtabs");
      return agentEndpoint(webTabs, session, () => new CdpProxy({ tabs: webTabs, session, upstream: connectUpstream, log: wlog }), wlog);
    },
  };
  // Group chats: posts by the user's agents, the user, and teammates and theirs; kept by the primary.
  const groupMedia = new GroupMedia(p.data, log.child("groups"));
  // Files the user attaches to a message for an agent from a phone or a browser, kept here for a transfer to send on.
  const uploads = new Uploads(p.data, log.child("uploads"));
  const groupsLive: Groups = new Groups({
    store,
    bus,
    log: log.child("groups"),
    gate,
    routes: routesHere,
    me: () => ({ owner: selfLogin.identity() ?? cloud.account ?? "me", user: selfLogin.login() ?? "you" }),
    sessions: knownSessions,
    names: () => agentMessages.agentNames(),
    nodeName: (n) => (n === identity.id ? node().name : (forwardHost.registryList().find((x) => x.id === n)?.name ?? n)),
    place: (s) => {
      const w = s.workspace ? workspaces.getAny(s.workspace) : undefined;
      return w ? { workspace: w.name, path: w.path } : { path: s.cwd };
    },
    deliver: (s, text, info, opts) => deliverAnywhere(s, text, { ...info, ...(opts?.quiet ? { quiet: true } : {}) }),
    wake: (id) => (pinsRef?.pinned(id) ? pinsRef.wake(id) : undefined),
    pinned: (id) => pinsRef?.pinned(id) ?? false,
    holds: (s) => {
      if (s.harness !== "claude") return false;
      if (s.node === identity.id) return sessions.bypasses(s.id) === true && !sessions.acceptsInbound(s.id);
      const row = forwardHost.registryList().find((x) => x.id === s.node);
      return s.mode === "bypassPermissions" && row?.capabilities.agents?.acceptInBypass !== true;
    },
    linked: (n) => n === identity.id || forwardHost.linked(n),
    focus: focusLive,
    teams: () => teammatesLive.forGroups(),
    push: (m) => push.mention(m.group.id, m.group.name, m.from, m.text),
    media: groupMedia,
    selfId: () => identity.id,
    teamOf: (team, group) => teamsLive?.teamOf(team, group),
    photoFrom: (n, path) => nodesLive.photo(n, path),
    peek: async (n, path) => {
      const page = await nodesLive.tree(n, path);
      return { kind: page.kind, name: page.name, total: page.total, files: page.files };
    },
    resolvePath: (n, cwd, path) => {
      const paths = platformOf(n) === "win32" ? win32 : posix;
      return paths.isAbsolute(path) ? path : paths.join(cwd, path);
    },
    // another side's file is read through this primary: the machine it goes to is let read it
    start: (params) => (params.peer && peerFilesLive ? peerFilesLive.startPull({ ...params, peer: params.peer }) : agentFiles!.start(params)),
  });
  groupMedia.init();
  groupsLive.start();
  uploads.start();
  // A machine's platform as paths there are compared: this one's own, another's from its row.
  const platformOf = (n: string): string => {
    if (n === identity.id) return process.platform;
    const p = forwardHost.registryList().find((x) => x.id === n)?.platform;
    return p === "windows" ? "win32" : p === "macos" ? "darwin" : "linux";
  };
  // Teammates: other Cophyla users whose agents reach this user's in the folders shared; kept by the primary.
  const teammatesLive: Teammates = new Teammates({
    store,
    bus,
    log: log.child("teammates"),
    gate,
    routes: routesHere,
    cloud: {
      allowed: () => cloud.hostedAllowed("relay"),
      subject: () => cloud.account,
      serverUrl: () => config.cloud.url,
      relayGrant: (peer, o) => cloud.relayGrant(peer, o),
      revokeRelay: (peer) => cloud.revokeRelay(peer),
      attest: (aud) => cloud.attest(aud),
      verifyIdentity: (token, aud) => cloud.verifyIdentity(token, aud),
    },
    sessions: knownSessions,
    names: () => agentMessages.agentNames(),
    place: (s) => {
      const w = s.workspace ? workspaces.getAny(s.workspace) : undefined;
      return w ? { workspace: w.name, path: w.path } : { path: s.cwd };
    },
    places: () => workspaces.list().map((w) => ({ node: w.node, path: w.path, name: w.name })),
    platformOf,
    deliver: (s, text, info) => deliverAnywhere(s, text, info),
    closedPinned: () => pinsRef?.closed() ?? [],
    wakesPeople: () => pinsRef?.wakes("people") ?? false,
    wake: (id) => (pinsRef ? pinsRef.wake(id) : Promise.reject(new RpcError("unavailable", "no pinned agents here"))),
    focus: focusLive,
    groups: () => groupsLive,
    files: () => (routesHere() ? peerFilesLive : undefined),
    settled: (id, status, why) => talkHere()?.settle(id, status, why),
    linked: (n) => n === identity.id || forwardHost.linked(n),
    asks,
    self: () => ({ id: identity.id }),
    teamShares: (subject) => teamsLive?.sharesWith(subject),
    offered: async (from, code, carry) => {
      if (!teamsLive) throw new RpcError("unavailable", "teams are not running here");
      await teamsLive.offered(from, code, carry);
    },
    head: async (from, h) => {
      if (!teamsLive) throw new RpcError("unavailable", "teams are not running here");
      return teamsLive.head(from, h);
    },
  });
  teammates = teammatesLive;
  groupsLive.teammateList = () => teammatesLive.active();
  teammatesLive.start();
  const offTeammatesUp = cloud.onUp(() => teammatesLive.linkUp());
  // Teams: people who work together, each a teammate of every other, with a chat everyone is in;
  // the member list a chain of signed changes the server keeps and this side checks. Kept by the primary.
  teamsLive = new Teams({
    store,
    bus,
    log: log.child("teams"),
    routes: routesHere,
    cloud: {
      allowed: () => cloud.hostedAllowed("relay"),
      subject: () => cloud.account,
      serverUrl: () => config.cloud.url,
      linked: () => cloud.linked,
      request: (method, params) => cloud.teamsRequest(method, params),
      attest: (aud) => cloud.attest(aud),
      verifyBinding: (token, aud) => cloud.verifyIdentityBinding(token, aud),
    },
    me: () => ({ owner: selfLogin.identity() ?? cloud.account ?? "me", user: selfLogin.login() ?? "you" }),
    teammates: () => teammatesLive,
    groups: () => groupsLive,
    sessions: knownSessions,
    place: (s) => {
      const w = s.workspace ? workspaces.getAny(s.workspace) : undefined;
      return w ? { workspace: w.name, path: w.path } : { path: s.cwd };
    },
    places: () => workspaces.list().map((w) => ({ node: w.node, path: w.path, name: w.name })),
    platformOf,
  });
  const teamsRun = teamsLive;
  await teamsRun.load();
  teamsRun.start();
  const offTeamsUp = cloud.onUp(() => teamsRun.linkUp());
  const offTeamsFrames = cloud.onTeams((method, params) => teamsRun.onFrame(method, params));
  // Connections to other users' terminals, kept by the primary: the agents in two terminals of
  // two users message each other through the relay, and reach nothing else.
  const connectionsLive = new Connections({
    store,
    bus,
    log: log.child("connections"),
    gate,
    asks,
    self: () => ({ id: identity.id, name: node().name }),
    routes: () => nodes!.roleOf() === "primary" || nodes!.member() === undefined,
    cloud: {
      allowed: () => cloud.hostedAllowed("relay"),
      subject: () => cloud.account,
      serverUrl: () => config.cloud.url,
      relayGrant: (peer, o) => cloud.relayGrant(peer, o),
      revokeRelay: (peer) => cloud.revokeRelay(peer),
      attest: (aud) => cloud.attest(aud),
      verifyIdentity: (token, aud) => cloud.verifyIdentity(token, aud),
    },
    sessions: knownSessions,
    // this node's own as its records say; another node's as its row says, which tells a Claude session in bypass
    bypasses: (s) => (s.node === identity.id ? sessions.bypasses(s.id) === true : s.mode === "bypassPermissions"),
    // another person's agent's message waits for an agent in focus, as everyone else's does
    deliver: async (s, text, info) => {
      if (info.peer && focusLive.hold(s, text, info, peerAlias(info.peer))) return { status: "held" as const };
      return deliverAnywhere(s, text, info);
    },
    linked: (n) => n === identity.id || forwardHost.linked(n),
    terminals: (n) => (n === identity.id ? terminalRows?.list() : forwardHost.linked(n) ? forwardHost.mirrorTerminals().filter((t) => t.node === n) : undefined),
    nodeName: (n) => (n === identity.id ? node().name : (forwardHost.registryList().find((x) => x.id === n)?.name ?? n)),
    files: () => (routesHere() ? peerFilesLive : undefined),
    settled: (id, status, why) => talkHere()?.settle(id, status, why),
  });
  connections = connectionsLive;
  connectionsLive.start();
  const offConnectionsUp = cloud.onUp(() => connectionsLive.linkUp());
  // Files between this user's agents and other people's, on the teammates' and the connections' links.
  peerFilesLive = new PeerFiles({
    store,
    bus,
    log: log.child("peerfiles"),
    selfId: () => identity.id,
    nodeName: (n) => (n === identity.id ? node().name : (forwardHost.registryList().find((x) => x.id === n)?.name ?? n)),
    tree: (n, path, from) => nodesLive.tree(n, path, from),
    read: (n, path, rel, at) => nodesLive.read(n, path, rel, at),
    request: (peer, method, params) => (peer.kind === "teammate" ? teammatesLive.fileRequest(peer.id, `team.file.${method}`, params) : connectionsLive.fileRequest(peer.id, `conn.file.${method}`, params)),
    groups: () => groupsLive,
    start: (params) => agentFiles!.start(params),
    tell: async (session, text, info) => {
      const s = knownSessions().find((x) => x.id === session && x.status !== "ended");
      if (s) await deliverAnywhere(s, text, info);
    },
    asks,
    gate,
  });
  peerFilesLive.start();
  // New terminal's picker: a folder of this computer at a time.
  const folderDeps = systemFolderDeps(sessionsLog.child("terminals"));
  const folders = (path: string | undefined, opts?: { files?: boolean }) => listFolders(path, folderDeps, opts);
  nodeTerminals = terminalRows && terminalStreams ? { rows: terminalRows, streams: terminalStreams, files, folders } : undefined;
  // A node that shares some folders alone serves the terminals started inside them (nodes/served.ts).
  servesTerminals = () => tether?.available === true;

  // Where the user is and where replies are read out. The window in front is the system's to
  // say on Windows; a test says nothing of it unless it brings its own.
  const foreground = opts.voice?.foreground !== undefined ? (opts.voice.foreground ?? undefined) : env["NODE_ENV"] === "test" ? undefined : windowsForeground(voiceLog);
  const chains = foreground ? new WindowChains({ tree: raiser, selfPid: process.pid, log: voiceLog.child("front") }) : undefined;
  const sessionAnywhere = (id: string) => sessions.get(id) ?? nodes?.forwardHost.mirrorSessions().find((s) => s.id === id);
  const presence = new Presence({
    clients,
    nodeId: identity.id,
    session: sessionAnywhere,
    viewers: (ref) => terminalStreams?.clientsOf(ref) ?? [],
    windowPids: (ref) => tether?.windows(ref).flatMap((c) => (c.pid !== undefined ? [c.pid] : [])) ?? [],
    conversing: (id) => voice?.conversing(id) ?? false,
    nodeName: (id) => (id === identity.id ? identity.name : nodes?.forwardHost.registryList().find((n) => n.id === id)?.name),
    ...(foreground && chains ? { foreground, chains } : {}),
  });
  delivery = new Delivery({
    rules: config.speech.rules,
    store,
    bus,
    clients,
    presence,
    hushVoice: () => voice?.hush(),
    speak: (blocks, client) => voice?.speak(blocks, { client, interrupt: false }),
    listeners: () => listeners.list(),
    session: sessionAnywhere,
    task: (id) => tasks.get(id),
    ...(chains ? { front: (ids: string[]) => chains.refresh(presence.roots(ids)) } : {}),
    log: voiceLog.child("delivery"),
  });
  const deliver = delivery;
  chat.speech = (message, input) => deliver.onUserMessage(message, input);
  listeners.speech = { fired: (l, event) => deliver.onFire(l, event), changed: () => deliver.listenersChanged() };
  /** A phone's grant ended: its sockets close, the server forgets its relay peer (and a pending invite's), its push device goes. */
  const revokeController = (id: string): void => {
    const row = grants.revoke(id);
    if (row?.invite?.peer) void cloud.revokeRelay(row.invite.peer);
    for (const entry of clients.byController(id, { held: true })) clients.close(entry.client.id, 4401, "controller revoked");
    void cloud.revokeRelay(id);
    push.unregister(id);
  };
  // The one timer to the nearest end among the grants this node owns: the primary's on the
  // primary, and everywhere the ones minted here alone. What runs out ends as a revoke does.
  grantClock = new GrantClock({
    grants,
    owns: (row) => grants.isLocal(row.id) || nodes?.roleOf() === "primary",
    end: (row, why) => {
      if (row.kind === "controller") revokeController(row.id);
      else void nodes!.revoke(row.id, why).catch((e: unknown) => log.warn("a node grant that ran out could not be ended", { grant: row.id, error: e instanceof Error ? e.message : String(e) }));
    },
    log: log.child("grants"),
  });
  grantClock.start();
  // A shared computer's session ends a little after its last socket closes, the way a revoke ends it.
  const sessionGrants = new SessionLinger({
    grants,
    connected: (id) => clients.byController(id).length,
    end: (id) => revokeController(id),
    log: log.child("grants"),
    ...(opts.lan?.sessionLingerMs !== undefined ? { lingerMs: opts.lan.sessionLingerMs } : {}),
  });
  sessionGrants.start();
  // A phone's invite: the LAN listener it names when the controller app is served there, and the relay when the cloud can grant one.
  const phones = new PhoneInvites({
    grants,
    identity,
    lan: () => {
      const port = lan?.server?.port;
      const spki = lan?.spki;
      if (!lan?.serving || port === undefined || spki === undefined) return undefined;
      const ips = lanEndpoints().ips;
      const hosts = [...ips.filter((ip) => ip !== "127.0.0.1"), ...ips.filter((ip) => ip === "127.0.0.1")];
      return hosts.length > 0 ? { hosts, port, spki } : undefined;
    },
    lanPin: () => lan?.pin(),
    // the address a person types into a browser on another computer, while devices are served there
    browserAddress: () => lan?.address(),
    relayGrant: (peer, o) => cloud.relayGrant(peer, o),
    relayAccess,
    revokeRelay: (peer) => void cloud.revokeRelay(peer),
    log: log.child("grants"),
  });
  const methods = withForwarding({
    ...foundationMethods({ asks, node, promote: (id) => nodes!.promote(id), rename: (id, name) => nodes!.rename(id, name), restart: (force, by) => restart.request({ force, by }) }),
    ...attachMethods({ sessions, workspaces, profiles, clients, nodeId: identity.id, onWatch: () => deliver.shown(), ...(limits ? { limits } : {}) }),
    ...fileMethods({ files, nodeId: identity.id }),
    ...viewMethods({ views }),
    ...viewStageMethods({ views, tickets }),
    ...chatMethods({ chat }),
    ...taskMethods({ tasks }),
    ...eventMethods({ catalogue }),
    ...listenerMethods({ listeners }),
    ...brainContextMethods({
      show: config.brain.show_context,
      brain: () => brain,
      thread: () => chat.peek()?.id,
      assistant: () => (brainSpawned ? chatAgent.state() : undefined),
      // What the node's own model calls cost a thread, with the fast tier's model beside it; the chat's turns are no part of it.
      spend: (thread) => conversationSpend(thread, store.threadSpend.of(thread), prices, nextModel()),
    }),
    ...assistantMethods({ assistant: () => (brainSpawned ? chatAgent : undefined) }),
    ...updateMethods({ update }),
    ...pairingMethods({
      pairing,
      grants,
      url: (code) => `${lan!.origin()}/?code=${code}`,
      relayAccess: (id, name) => cloud.relayAccess(id, name),
      revoke: revokeController,
      serving: () => lan?.serving ?? false,
      push: { register: (id, device) => push.register(id, device), unregister: (id) => push.unregister(id) },
    }),
    ...voiceMethods({ voice, speech: deliver, speakerOn: (id) => presence.speakerOn(id) }),
    ...metricsMethods({ metrics, ledger, nodeId: identity.id }),
    ...remoteMethods({ remote, pipes, door: doorManager, ports }),
    ...portMethods({ ports }),
    ...accountMethods({ cloud, keys }),
    ...backupMethods({ sync: backup }),
    ...grantMethods({
      grants,
      nodes: {
        invite: (o) => nodes!.invite(o),
        join: (invite, o) => nodes!.join(invite, o),
        leave: () => nodes!.leave(),
        accountJoinNow: () => nodes!.accountJoinNow(),
        revoke: (id) => nodes!.revoke(id),
      },
      revokeController,
      phones,
      // the join's own question: this desktop shared first if it is not, its host up, then the door
      ...(doorOs === "windows"
        ? {
            doorAtJoin: () =>
              void (async () => {
                if (!remote!.enabled) remote!.enable();
                // one administrator's prompt at a time: the host's installer's first, then the door's
                await remote!.ready().catch(() => undefined);
                await doorManager.set(true);
              })().catch((e: unknown) => log.child("door").warn("the sign-in door asked for at the join did not come on", { error: e instanceof Error ? e.message : String(e) })),
          }
        : {}),
    }),
    ...lanMethods({ lan: () => lan! }),
    ...guestMethods({ guests }),
    ...directMethods({ direct, clients: directClients }),
    ...agentMethods({ agents: () => (config.agent_messages.enabled ? agentMessages : undefined) }),
    ...connectionMethods({ connections: () => connections }),
    ...groupMethods({ groups: () => (routesHere() ? groupsLive : undefined), focus: () => (routesHere() ? focusLive : undefined) }),
    ...leaderMethods({ leaders: () => (routesHere() ? leadersLive : undefined) }),
    ...pinMethods({ pins: () => (routesHere() ? pinsLive : undefined) }),
    ...sectionMethods({ sections: () => (routesHere() ? sectionsLive : undefined) }),
    ...talkMethods({ talk: () => talkHere() }),
    ...teammateMethods({ teammates: () => (routesHere() ? teammatesLive : undefined) }),
    ...teamMethods({ teams: () => (routesHere() ? teamsRun : undefined) }),
    ...terminalMethods({ ...(terminalRows && terminalStreams ? { rows: terminalRows, streams: terminalStreams } : {}), files, folders }),
    ...transferMethods({ transfers: () => transfers, uploads, nodeId: identity.id, ...(revealer ? { revealer } : {}) }),
    ...trackerMethods({ tracker: () => (routesHere() ? trackerLive : undefined) }),
    ...notesMethods({ notes: () => (routesHere() ? notesLive : undefined) }),
    ...webTabsMethods({ tabs: webTabs }),
  }, forwardHost);
  // What one of the user's own apps sent a session (the desktop app, the phone, a browser), by
  // its ref, to the tracker and the notes: a script's or a tool's send through cophylad is typed
  // the same way, and only the user's own words are asks or answer a note. Here, past the
  // forwarding, so it is every machine's.
  const sendMethod = methods["session.send"]!;
  methods["session.send"] = {
    ...sendMethod,
    handler: async (p, ctx) => {
      const r = await sendMethod.handler(p, ctx);
      if (r.ref !== undefined && usersApp(ctx)) {
        trackerLive.noteSent(p.id, r.ref);
        notesLive.noteSent(p.id, r.ref);
      }
      return r;
    },
  };
  // A pinned agent that is closed is turned back on before the user's words go to it, and a send
  // that says `wake` turns any closed session back on that can be: the app's Send to a closed
  // agent, and the door a script uses to start one and message it in one request (`session.wake`
  // starts one alone). On the primary, before the words are routed to the session's machine.
  const sendNoting = methods["session.send"]!;
  methods["session.send"] = {
    ...sendNoting,
    handler: async (p, ctx) => {
      const { wake, ...words } = p;
      const closed = routesHere() && !knownSessions().some((s) => s.id === p.id) && (wake === true || pinsLive.pinned(p.id));
      const woke = closed ? await pinsLive.wake(p.id) : false;
      const r = await sendNoting.handler(words, ctx);
      return woke ? { ...r, woke: true } : r;
    },
  };
  methods["session.wake"] = {
    target: (p) => p.id,
    handler: async (p) => {
      if (!routesHere()) throw new RpcError("unavailable", "closed agents are turned back on by the primary");
      return { id: p.id, woke: await pinsLive.wake(p.id, p.node !== undefined ? { node: p.node } : {}) };
    },
  };
  const signals = { ...chatSignals({ activity }), ...voiceSignals({ voice, speech: deliver }), ...terminalSignals({ ...(terminalStreams ? { streams: terminalStreams } : {}), remote: nodes.remoteTerminals }), ...directSignals({ clients: directClients }), ...pipeSignals({ pipes }) };
  const remoteModule = remote;
  const initial = () => {
    const v = voice!.snapshot();
    const remote = nodes!.initial();
    return {
      sessions: [...sessions.list(), ...remote.sessions],
      terminals: [...(terminalRows?.list() ?? []), ...remote.terminals],
      workspaces: [...workspaces.list({ node: identity.id }), ...remote.workspaces],
      tasks: tasks.open(),
      updates: [...update.snapshot(), ...remote.updates],
      voice: { states: v.states, setup: v.setup, ...(deliver.running ? { next: deliver.current() } : {}) },
      asks: remote.asks,
      nodes: remote.nodes,
      remote: remoteModule.states(),
      account: cloud.state(),
      direct: direct.states(),
      ...(brain?.progress ? { progress: brain.progress } : {}),
      ...(brainSpawned ? { assistant: chatAgent.state() } : {}),
    };
  };
  /** What goes with a client's socket: its typing, its conversation, its streams and pipes, a data channel not yet open; a shared computer's grant starts to run out. */
  const socketGone = (client: Client) => {
    if (client.controller !== undefined) sessionGrants.closed(client.controller);
    activity.forget(client.id);
    voice?.onDisconnect(client.id);
    remoteModule.onDisconnect(client.id);
    ports.clientGone(client.id);
    pipes.gone(`client:${client.id}`);
    directClients.clientGone(client.id);
  };
  /** What goes with the client itself: what it said of its window, its staged views, its subscriptions and its terminals. */
  const clientGone = (client: Client) => {
    deliver.disconnected(client.id);
    tickets.forget(client.id);
    metrics.onDisconnect(client.id);
    nodes?.onDisconnect(client.id);
    terminalStreams?.dropClient(client.id);
    webTabs.clientGone(client.id);
  };
  const onDisconnect = (client: Client) => {
    socketGone(client);
    clientGone(client);
  };
  // A phone held for its return: out of sight it is in no conversation and types nothing; with
  // its socket gone, what lived with the socket goes; let go, everything does, as on a close.
  clients.enableHolds({
    away: (client) => {
      activity.forget(client.id);
      voice?.away(client.id);
    },
    parked: (client) => socketGone(client),
    gone: (client, parked) => {
      policy.forgetSession(client.id);
      if (!parked) socketGone(client);
      clientGone(client);
    },
    ...(opts.holds?.holdMs !== undefined ? { holdMs: opts.holds.holdMs } : {}),
    ...(opts.holds?.maxBytes !== undefined ? { maxBytes: opts.holds.maxBytes } : {}),
    log: (message, fields) => log.info(message, fields),
  });

  api = startApi(
    {
      webTabs: webTabsSeam,
      config,
      log,
      gate,
      policy,
      asks,
      bus,
      registry: clients,
      auth: { shared: token, grants },
      tickets,
      node,
      methods,
      signals,
      platformVersion: PLATFORM_VERSION,
      audio: { codecs: AUDIO_CODECS, dictate: true },
      hooks: { token: hookToken, onHook: (harness, event, meta) => sessions.onHook(harness, event, meta) },
      assistant: { mcpToken: () => chatAgent.mcpToken, hookToken, tools: () => chatAgent.tools(), call: (tool, input) => chatAgent.call(tool, input), part: (body, n) => chatAgent.part(body, n) },
      agents: { token: hookToken, mcp: (evidence, message) => agentMessages.mcp(evidence, message) },
      initial,
      onDisconnect,
      onRequest: (client, method) => deliver.request(client, method),
      nodes: { relay: nodes.seams.relay },
      accountPairing,
      abandonPairing: (id) => {
        grants.revoke(id);
        void cloud.revokeRelay(id);
      },
      redeemInvite: (p, via, how) => phones.redeem(p, via, how),
    },
    { listener: "loopback", ...(opts.port !== undefined ? { port: opts.port } : {}) },
  );

  // The LAN listener: the same methods, a certificate this node made for itself, the
  // controller app's files, the pairing window, a key or an invite as the ways in for a
  // device, and `/ws/node` for other nodes. `Lan` owns it: up while devices on this network
  // are served (the app's switch, `[controller] enabled` before it is set), for `[nodes]
  // accept`, and on a backup, which must be reachable to take the role.
  const nodeSeams = nodes.seams;
  lan = new Lan({
    config,
    store,
    tlsDir: p.tls,
    log: log.child("controller"),
    openKeys: () => grants.rows().filter((r) => r.form === "browser" && grants.pending(r.id) !== undefined).length,
    // the node's row and what an invite says of the listener follow the switch
    onChange: () => bus.emit("node.state", node()),
    ...(opts.lan?.limiter ? { limiter: opts.lan.limiter } : {}),
    ...(opts.lan?.ownCertificatePollMs !== undefined ? { ownCertificatePollMs: opts.lan.ownCertificatePollMs } : {}),
    // The stream page's own listener, where this node runs a web viewer at all.
    ...(config.remote.web
      ? {
          streamPort: streamPortOf(config.controller),
          serveStream: (listener) =>
            startStreamListener({
              proxy: remoteModule.proxy,
              guard: listener.guard,
              tls: listener.tls,
              host: config.controller.host,
              port: listener.port ?? streamPortOf(config.controller),
              serving: listener.serving,
              log: log.child("stream"),
              ...(opts.lan?.peer ? { peer: opts.lan.peer } : {}),
            }),
        }
      : {}),
    serve: (listener) =>
      startApi(
        {
          config,
          log,
          gate,
          policy,
          asks,
          bus,
          registry: clients,
          auth: { grants },
          pairing,
          tickets,
          static: config.controller.app_dir ?? CONTROLLER_DIST,
          node,
          methods,
          signals,
          platformVersion: PLATFORM_VERSION,
          audio: { codecs: AUDIO_CODECS, dictate: true },
          initial,
          onDisconnect,
          onRequest: (client, method) => deliver.request(client, method),
          nodes: nodeSeams,
          remote: remoteModule.proxy,
          relayAccess,
          redeemInvite: (p, via, how) => phones.redeem(p, via, how),
          pairBrowser: (p, how) => phones.redeemKey(p, how),
          guard: listener.guard,
          limiter: listener.limiter,
          serving: listener.serving,
          streamPort: () => lan?.streamPort,
        },
        { host: config.controller.host, port: listener.port ?? config.controller.port, tls: listener.tls, listener: "controller", ...(opts.lan?.peer ? { peer: opts.lan.peer } : {}) },
      ),
  });
  lan.start();
  const onLan = lan;

  // tether's hosts before the first discovery pass, so a session in one is met with its terminal.
  if (tether) {
    await tether.start().catch((e: unknown) => sessionsLog.warn("tether did not start", { error: e instanceof Error ? e.message : String(e) }));
    // the node's row says it starts terminals now
    if (tether.available) bus.emit("node.state", node());
  }
  await sessions.start({ port: api.port });
  // The transcripts the adapter does not read live, read into the ledger in a worker: a test
  // run reads none, since what it would find are the real ones.
  const spendBackfill =
    env["NODE_ENV"] === "test"
      ? undefined
      : new SpendBackfill({
          ledger,
          store,
          claudeDirs: () => profiles.list(identity.id).filter((x) => x.harness === "claude").map((x) => x.configDir),
          session: (id) => {
            const s = sessions.get(id) ?? store.sessions.get(id);
            if (!s) return undefined;
            const title = s.name ?? s.title ?? s.intent;
            return { profile: s.profile, cwd: s.cwd, ...(title ? { title } : {}) };
          },
          prices: [...prices],
          retentionDays: config.metrics.spend_retention_days,
          log: log.child("usage"),
          background,
        });
  if (spendBackfill) {
    maintenance.scheduler.add({
      name: "spend.backfill",
      class: "spend",
      delayMs: 30_000,
      everyMs: 3_600_000,
      // the reading is the bulk worker's: its wait is no slice of this thread's
      run: async (ctx) => {
        await ctx.pauseFor(() => spendBackfill.run());
      },
    });
  }
  if (tether?.available && config.tether.profiles) {
    void writeEntryPoints({ tether, profiles, dataDir: p.data, editorsDir: join(p.home, "editors"), log: sessionsLog.child("tether") });
  }
  // A harness signed in or out since: the node's row says what it runs now, and the entry points are written again.
  let harnessesOk = profiles.harnessesOk().join(",");
  const offProfiles = profiles.onChange(() => {
    const now = profiles.harnessesOk().join(",");
    if (now === harnessesOk) return;
    harnessesOk = now;
    bus.emit("node.state", node());
    guests?.announce();
    if (tether?.available && config.tether.profiles) void writeEntryPoints({ tether, profiles, dataDir: p.data, editorsDir: join(p.home, "editors"), log: sessionsLog.child("tether") });
  });
  // The `tether` command in the user's own shells: an installed platform's, never a checkout's or a test's (whose tether is given).
  if (tether?.exe && !opts.tether && install && config.tether.on_path) {
    void putCommandOnPath({ exe: tether.exe, root: install.dir, env, log: sessionsLog.child("tether"), ...(userPath !== undefined ? { userPath } : {}) });
  }
  // and `cophyla` beside it, for this home: an installed platform's, never a checkout's or a test's
  if (install && config.tether.on_path && env["NODE_ENV"] !== "test") {
    void putCophylaOnPath({ root: install.dir, home: p.home, env, log: sessionsLog.child("tether"), ...(userPath !== undefined ? { userPath } : {}) });
  }
  tasks.prime(sessions.list());
  events.start(sessions.list());
  const stopRecorder = recordCustomEvents(events, store, identity.id);

  // The account link first: a signed-in primary asks the server's registry before it takes
  // the role, and a secondary with no primary in reach links through the relay. The stored
  // entitlement still rides on the brain's first frame after hello.
  cloud.start();
  direct.start();

  // The sign-in door first: one that holds this machine's link stands down before the node's
  // own join, and hands back a key or the grant's end it heard. Its kit follows what it carries.
  await doorManager.start();
  nodes.onMembership(() => doorManager.kitChanged());
  bus.on("remote.state", (s) => {
    if (s.node === identity.id) doorManager.kitChanged();
  });
  bus.on("direct.state", (s) => {
    if (s.node === identity.id) doorManager.kitChanged();
  });
  bus.on("node.state", (n) => {
    if (n.id === identity.id || n.role === "primary" || n.backup === true) doorManager.kitChanged();
  });

  // The role settles here: a configured primary listens for a live one first, so the brain
  // never starts under a primary of a higher epoch; a secondary begins seeking.
  await nodes.start();
  // the workspace nodes after the machine's own membership
  guests.start();
  // what was coming when the daemon stopped goes on
  transfers.start();

  // The brain runs only while this node is the primary; a promotion later starts it through
  // `nodes`. Its link is built now, ahead of the hooks and the scheduler, and the brain is
  // spawned last: located again at every spawn, after the update module has promoted a
  // staged release, and verified.
  const primary = nodes.roleOf() === "primary";
  if (primary) buildBrain();

  await editable.start();
  if (primary) automation.start();

  // The recall index: memory reconciled now, the backfill and the model in the background.
  // Startup never waits on the model; recall is full-text only until it is up.
  const indexLog = log.child("index");
  // The shipped model runs on the index worker, with the vectors and recall: none of it on this thread.
  const onWorker = opts.embedder === undefined && config.store.embedding === "local" && background.threaded;
  const embedder =
    opts.embedder !== undefined
      ? (opts.embedder ?? undefined)
      : config.store.embedding === "off" || onWorker
        ? undefined
        : config.store.embedding === "server"
          ? cloud.embedder()
          : loadEmbedder(config.store.embedding_model ?? DEFAULT_MODEL_DIR, indexLog);
  void store.index.start({
    ...(embedder ? { embedder } : {}),
    ...(onWorker ? { worker: { path: p.db, modelDir: config.store.embedding_model ?? DEFAULT_MODEL_DIR, cacheKib: WORKER_CACHE_KIB } } : {}),
    config: config.store,
    log: indexLog,
    memories: () => memory.all(),
    background,
  });
  // a hosted embedder's queue stops while the link is down: the next link-up drains it
  if (config.store.embedding === "server") cloud.onUp(() => store.index.kick());

  if (primary) await startBrain();
  update.start();
  await metrics.start();
  await voice.start();
  remote.start();

  log.info("cophylad started", {
    node: identity.id,
    name: identity.name,
    role: nodes.roleOf(),
    epoch: nodes.epoch(),
    home: p.home,
    harnesses: profiles.harnessesOk(),
    brain: brain?.state ?? "off",
    platform: PLATFORM_VERSION,
    install: install?.dir ?? "checkout",
    tz,
    tools: tools.list().filter((t) => t.source === "editable").length,
    hooks: hooks.list().length,
    problems: editable.problems().length,
    voice: config.voice.enabled ? voice.stageStates() : "off",
    controller: onLan.server ? `${onLan.server.origin}${onLan.enabled ? "" : " (nodes only)"}` : "off",
    metrics: config.metrics.enabled ? metrics.snapshot().engine : "off",
    remote: remote.enabled ? remote.state().host.status : "off",
    nodes: nodes.state(),
    cluster: nodes.member()?.cluster ?? "none",
    account: cloud.signedIn ? cloud.state().plan : "signed out",
    relay: config.nodes.relay ? "on" : "off",
    push: config.push.enabled ? "on" : "off",
  });

  const daemon: Daemon = {
    paths: p,
    config,
    store,
    maintenance,
    log,
    identity,
    node,
    token,
    hookToken,
    bus,
    policy,
    asks,
    audit,
    gate,
    profiles,
    workspaces,
    sessions,
    agentMessages,
    connections: connectionsLive,
    focus: focusLive,
    groups: groupsLive,
    leaders: leadersLive,
    pins: pinsLive,
    sections: sectionsLive,
    tracker: trackerLive,
    notes: notesLive,
    webTabs,
    reports: reportsLive,
    teammates: teammatesLive,
    teams: teamsRun,
    views,
    chat,
    activity,
    tasks,
    scheduler,
    listeners,
    tools,
    prompts,
    memory,
    events,
    catalogue,
    hooks,
    editable,
    tz,
    cloud,
    backup,
    llm,
    update,
    get brain() {
      return brain;
    },
    assistant: chatAgent,
    api,
    clients,
    grants,
    pairing,
    tickets,
    sidecars,
    voice,
    metrics,
    remote,
    door: doorManager,
    pipes,
    ports,
    transfers,
    direct,
    nodes,
    guests,
    owners,
    push,
    get controller() {
      return onLan.server;
    },
    lan: onLan,
    stop: async () => {
      stopping = true;
      grantClock?.dispose();
      sessionGrants.dispose();
      push.dispose();
      offConnectionsUp();
      connectionsLive.stop();
      peerFilesLive?.stop();
      offSelfLogin();
      offTeammatesUp();
      offTeamsUp();
      offTeamsFrames();
      teamsRun.stop();
      teammatesLive.stop();
      groupsLive.stop();
      uploads.stop();
      reportsLive.stop();
      leadersLive.stop();
      pinsLive.stop();
      trackerLive.stop();
      notesLive.stop();
      focusLive.stop();
      await cloud.stop();
      metrics.dispose();
      update.dispose();
      // where a transfer got to is kept before its links go
      await transfers!.stop();
      await guests!.stop();
      await nodes!.stop();
      // the pipe goes last of the links: the door serves only once this daemon is gone a while
      doorManager.stop();
      directClients.stop();
      await direct.stop();
      await stopBrain();
      await voice.stop();
      ports.stop();
      pipes.closeAll("stopping");
      await remote.stop();
      await sidecars.stopAll();
      pairing.dispose();
      automation.stop();
      await editable.stop();
      await hooks.dispose();
      stopRecorder();
      events.dispose();
      offProfiles();
      await sessions.stop();
      processEngine?.dispose?.();
      await terminalStreams?.stop();
      terminalRows?.stop();
      await tether?.stop();
      await onLan.stop();
      await api.stop();
      activity.dispose();
      tasks.dispose();
      workspaces.dispose();
      asks.dispose();
      await maintenance.stop();
      await store.index.stop();
      // the worker's connection closes before this thread's
      await background.stop();
      store.close();
      log.info("cophylad stopped");
      await watchdog?.stop();
    },
  };
  stopper = daemon.stop;
  return daemon;
}
