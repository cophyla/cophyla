// The nodes module: the registry, the link to the primary or the links from the
// secondaries, discovery on the network, replication to the backups, and the role this
// node holds. The primary is the machine the user chose, and no other: the choice is kept
// in the store (`chosen_primary`), and the epoch counts the user's choices. The chosen node
// listens for a live primary of a higher epoch (a later choice) before it takes the role;
// every other node seeks it (the configured endpoint, then whoever answers a broadcast, then
// the registry's last primary and backups by rank), links, and serves what the primary
// forwards. A secondary that loses its primary seeks it again and never takes the role on
// its own. The user moves the role with `node.promote`: on the primary it hands the role to
// a linked backup; on a secondary that reaches no primary it names that machine, which takes
// the role a choice above every one it knows of. A primary that hears a chosen higher epoch
// steps down and links to it. Every role change is announced as `node.state` and closes
// this node's own clients, which reconnect into the right mode.
//
// Membership is a grant, kept in `data/link.json`: the cluster's first primary mints the
// cluster's id and a grant for itself; any other machine joins by redeeming an invite the
// primary minted (`invite`, `join`) and leaves with `leave`. A node in no cluster runs
// alone: configured primary, it starts a cluster of its own; configured secondary, it waits,
// UNLINKED, for an invite. Every link and every probe is sealed with the linking node's
// grant key, which only the primary and the backups holding its replica know besides the
// node itself: a datagram is never believed on its own, the endpoint it names is probed
// first, and the probe's sealed answer is what counts. A node joined as hands is never a
// backup and never takes the role. A node whose owner shared some folders alone (the join's
// `paths`, or `[node.scope]`'s workspaces) confines what its primary sees and does there to
// them (`confine.ts`); its own apps see the machine.
//
// Across networks the server's registry arbitrates, through the cloud module's `Arbiter`:
// while it is active (signed in, a plan with the relay, `[nodes] relay` on, the link up) a
// node *takes* the role only with a grant — the chosen node claims as it starts, a takeover
// the user handed over claims, the user's choice of an unlinked secondary claims, each as
// `chosen` — and *keeps* a role through a link outage, reconciling at every link-up with
// `registry.register`. A grant that went elsewhere arrives as `registry.primary` and the
// holder steps down to it. The relay, reached with the relay token this node's own grant
// was given at enrollment and no account of its own, is the last candidate of a seek, and
// the first after a step-down to a node with no LAN endpoint.
//
// The account's machines are one cluster, which the registry names in every answer: a holder
// of another cluster than this node's is no primary of ours, never stepped down to or sought,
// and this node joins the account's machines instead (`account.ts`), through the server: an
// invite the account's primary mints for it alone (`account.invite`, answered here), redeemed
// as any other. A primary with others moves them in first (`node.move`, inside each link).

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join as joinPath, resolve as resolvePath } from "node:path";
import { FILE_PIECE_BYTES, FULL, inviteLink, inviteText, newId, nodeLinkRequests, parseInvite, RpcError, UNNAMED_NODE } from "@cophyla/protocol";
import type { Ask, ClientNotificationParams, FolderPick, Grant, GrantRole, IceServer, InviteBody, InviteOffer, LinkLeaveReason, MetricsSample, Node, NodeRecord, NodeRole, RiskClass, Session, TargetLookup, Terminal, ToolSource, Transfer, Via, Workspace } from "@cophyla/protocol";
import { pskFromHex } from "@cophyla/relay";
import type { SealedKind } from "@cophyla/relay";
import { readLinkFile, removeLinkFile, writeLinkFile } from "../grants/link-file.ts";
import type { LinkFile } from "../grants/link-file.ts";
import { targetLookup } from "../grants/lookup.ts";
import { freshSecret } from "../grants/store.ts";
import type { GrantRow, Grants } from "../grants/store.ts";
import type { NodeTunnel } from "../cloud/tunnels.ts";
import type { ClientRegistry } from "../api/clients.ts";
import { CLOSE_ROLE_CHANGED } from "../api/server.ts";
import type { NodeSocket, NodeSocketHandler, RelayHost, RelayUplink } from "../api/server.ts";
import type { BrainMethodTable } from "../brain-link/methods.ts";
import type { Bus } from "../bus.ts";
import type { Paths } from "../config/load.ts";
import type { Config } from "../config/schema.ts";
import type { Editable } from "../editable/index.ts";
import type { EventStream } from "../events/stream.ts";
import type { Asks } from "../gate/asks.ts";
import type { Gate } from "../gate/index.ts";
import type { AgentMessages } from "../agentmsg/index.ts";
import type { Policy } from "../gate/policy.ts";
import type { Logger } from "../log.ts";
import type { Metrics } from "../metrics/index.ts";
import type { SpendLedger } from "../usage/ledger.ts";
import type { Direct } from "../direct/index.ts";
import type { LinkDirectTiming } from "./direct.ts";
import type { Remote as RemoteModule } from "../remote/index.ts";
import type { DoorSwitch } from "../api/methods.ts";
import type { SessionFiles } from "../sessions/files.ts";
import type { Profiles } from "../sessions/profiles.ts";
import type { ScopeHost } from "../sessions/scope.ts";
import type { PipeHub, PipeWire } from "../remote/pipes.ts";
import type { LinkWay, Ports } from "../remote/ports.ts";
import { PortLinks } from "./ports.ts";
import type { Store } from "../store/index.ts";
import type { Background } from "../background/client.ts";
import type { Tasks } from "../tasks/index.ts";
import type { TaskScheduler } from "../tasks/scheduler.ts";
import type { Chat } from "../chat/index.ts";
import type { Arbiter, HolderAnswer, InviteAsk } from "../cloud/registry.ts";
import type { Workspaces } from "../workspaces/index.ts";
import { udpTransport } from "./discovery.ts";
import type { Datagram, DiscoverySocket, DiscoveryTransport, Remote } from "./discovery.ts";
import type { ForwardHost } from "./forward.ts";
import { Confinement } from "./confine.ts";
import { redeemNodeInvite } from "./enroll.ts";
import { Inbound } from "./inbound.ts";
import type { EnrollResult, LinkCredential, PeerFileServe } from "./inbound.ts";
import { Mirror } from "./mirror.ts";
import { Outbound } from "./outbound.ts";
import type { LinkTarget } from "./outbound.ts";
import { Registry } from "./registry.ts";
import { editableFiles, EXCLUDED_KV_NS, Replica, Replicator } from "./replication.ts";
import { CLUSTER_NS, GRANTS_NS } from "../grants/namespaces.ts";
import { AccountJoin } from "./account.ts";
import type { Joined, Member, Stance } from "./account.ts";
import { RoleMachine } from "./role.ts";
import { endpointCandidates, linkCandidates, Seeker } from "./seek.ts";
import type { CandidateSources } from "./seek.ts";
import { PIPE_OPEN_TIMEOUT_MS, StreamLinks } from "./streams.ts";
import type { StreamLinkDeps } from "./streams.ts";
import type { NodeTerminals, TerminalViews } from "./terminals.ts";
import { HandsPulls, TransferEnds, TransferLinks } from "./transfers.ts";
import { PhotoMaker } from "../groups/photo.ts";
import type { PreparedPhoto } from "../groups/photo.ts";
import { readPiece } from "../transfers/source.ts";
import { systemConverter } from "../sessions/convert.ts";
import type { ImageConverter } from "../sessions/convert.ts";
import { TreeCache } from "../transfers/tree.ts";
import { TREE_TIMEOUT_MS } from "../transfers/index.ts";
import type { Hop, Transfers } from "../transfers/index.ts";
import type { TreePage } from "../transfers/tree.ts";
import type { RoleState } from "./role.ts";
import { openRelayLink } from "./sealed-link.ts";
import type { NodeIdentity } from "./self.ts";

export interface NodesDeps {
  config: Config;
  paths: Paths;
  store: Store;
  /** Where a replication snapshot is read: the background worker. */
  background?: Background;
  bus: Bus;
  gate: Gate;
  policy: Policy;
  clients: ClientRegistry;
  /** A metrics watcher that is not a client (`listener:<id>`): its samples of another node go here; undefined for a client's. */
  samples?: (client: string, sample: MetricsSample) => boolean | undefined;
  events: EventStream;
  editable: Editable;
  /** What runs only on the primary beside the brain: the task scheduler and the brain's listeners. */
  scheduler: Pick<TaskScheduler, "start" | "stop">;
  tasks: Tasks;
  asks: Asks;
  chat: Chat;
  sessions: { list(): Session[]; get(id: string): Session | undefined };
  workspaces: Workspaces;
  served: (primaryId: string) => BrainMethodTable;
  startBrain: () => Promise<void>;
  stopBrain: () => Promise<void>;
  /** This node's row at the current role. */
  self: () => Node;
  identity: NodeIdentity;
  metrics?: Metrics;
  /** The spend ledger a primary's `usage.report` for this node is answered from. */
  ledger?: SpendLedger;
  /** The remote module, once built: what the served table and the upward `remote.pair` reach. */
  remote?: () => RemoteModule | undefined;
  /** This machine's sign-in door, which the primary's clients may switch over the link. */
  door?: DoorSwitch;
  /** Decides a ticket for this desktop before the gate: the viewers the door held, let back in a moment. */
  ticketDecide?: StreamLinkDeps["decide"];
  /** This node's profiles, which the primary's clients may set over the link. */
  profiles?: Pick<Profiles, "update">;
  /** This node's scope, which the primary's clients may read and set over the link. */
  scope?: ScopeHost;
  /** This node's sessions' folders, repositories and files, which the primary's clients' explorer lists and viewer reads over the link; and a file anywhere on it, for a viewer. */
  files?: Pick<SessionFiles, "list" | "git" | "read"> & Partial<Pick<SessionFiles, "readAt">>;
  /** This node's terminals, once built: their rows go up a link, and the primary's clients open them. */
  terminals?: () => NodeTerminals | undefined;
  /** The direct connections, once built: switched from the primary's clients, their state carried up on link. */
  direct?: () => Direct | undefined;
  /** The pipes a stream page rides where there is no route to its desktop, and a transfer's files, once built. */
  pipes?: () => PipeHub | undefined;
  /** This machine's ports opened from the user's other devices, and theirs opened here, once built. */
  ports?: () => Ports | undefined;
  /** The transfers this node receives, once built: their rows go up with the join, and the primary's clients start them here. */
  transfers?: () => Transfers | undefined;
  /** This computer's folders, for a picker on the primary's clients (Send to…'s), terminals here or not; with their files for a viewer. */
  folders?: (path: string | undefined, opts?: { files?: boolean }) => Promise<FolderPick>;
  /** How soon a relayed link tries its data channel, and again; shorter in the tests. */
  directTiming?: LinkDirectTiming;
  log: Logger;
  platformVersion: string;
  tz: string;
  /** Every credential that reaches this node from outside: the node grants are the cluster's membership. */
  grants: Grants;
  /** A relay token for one of this node's grants, when the server can grant it now; throws otherwise. */
  relayGrant?: (peer: string, opts: { kind: "node"; name?: string; expiresAt?: number }) => Promise<{ url: string; token: string }>;
  /** Tells the server a relay peer is over; best effort. */
  revokeRelay?: (peer: string) => Promise<boolean>;
  /** The SHA-256 of the LAN listener's key, once it is up: what an invite pins. */
  lanSpki?: () => string | undefined;
  /** The account this node is signed in to: a machine on the same account as the primary joins as a full node. */
  account?: () => string | undefined;
  /** On a backup, the replica changed the primary's grants: what a grant that went held here is closed. */
  onGrantsChanged?: () => void;
  /** TURN credentials on this node's account, for a linked node with none of its own. */
  turn?: () => Promise<{ iceServers: IceServer[]; expiresAt: number }>;
  /** Where a tool comes from and its risk: what a confined node refuses its primary. */
  tools?: { source(name: string): ToolSource | undefined; risk(name: string): RiskClass | undefined };
  discovery?: DiscoveryTransport;
  /** The primary's relay host, once the listeners are up. */
  relayHost: () => RelayHost | undefined;
  /** The LAN listener's port, once it is up: what other nodes link to. */
  lanPort: () => number | undefined;
  lanIps: () => string[];
  /** The server's registry client, once the cloud module is built; absent in a daemon without it. */
  arbiter?: () => Arbiter | undefined;
  /** Whether an account token is on disk: a starting primary then waits for the link before it takes the role alone. */
  signedIn?: () => boolean;
  /** The role taken or given up: what the cloud backup's sender starts and stops on. */
  onRole?: (primary: boolean) => void;
  /** The workspace nodes here: the machine joins none of their clusters, and takes no invite from a node they know. */
  guests?: () => { clusters(): string[]; knows(node: string): boolean } | undefined;
  /** The agent router, once built: what a secondary's sessions' `agent.list` and `agent.send` reach, and the switch the primary's clients may set here. */
  agents?: () => Pick<AgentMessages, "upwardRequest" | "setAccept"> | undefined;
  /** How the chat's message reaches a session it leads, from the leaders this node keeps as the primary. */
  chatLead?: (session: string) => { lead: true } | { fallback: string } | undefined;
  /** The machine a pinned session runs on: where one that is closed, and so left the mirror, is routed. */
  pinnedNode?: (session: string) => string | undefined;
  /** Files of other people's a secondary's transfer reads through this primary. */
  peerFiles?: () => PeerFileServe | undefined;
  now?: () => number;
}

/**
 * The machine the user chose as the primary, as this node knew it at start: the one kept in
 * the store; else, from before it was kept, the node that minted the cluster (this one) or the
 * one that invited this node. A higher epoch a joined node held then was its own failover's,
 * never the user's choice, so it counts for nothing here.
 */
export function chosenPrimary(opts: { kept?: string; self: string; via?: "self" | "join"; inviter?: string }): string {
  if (opts.kept) return opts.kept;
  return opts.via === "join" && opts.inviter ? opts.inviter : opts.self;
}

/** How long a node invite may be redeemed, unless the minter says otherwise. */
export const DEFAULT_INVITE_MS = 60 * 60 * 1000;
/** How long a revoke waits for the node to be told before its relay token goes anyway. */
const REVOKE_TOLD_MS = 2000;
/** How long an invite the account's primary mints for a machine of the account may be redeemed. */
export const ACCOUNT_INVITE_MS = 5 * 60_000;
/** How long a machine being moved into the account's machines may take to redeem its invite: the LAN's ways and the relay. */
const ACCOUNT_MOVE_TIMEOUT_MS = 60_000;

/** How often one endpoint a datagram named may be probed, and how many probes may run at once. */
const PROBE_INTERVAL_MS = 1000;
const MAX_PROBES = 4;

/** How a join goes: the folders shared and how asks go, as the user said; `moving`, into the account's machines, from a cluster this node is not alone in. */
type JoinOpts = { paths?: string[]; answerHere?: boolean; askPrimary?: boolean; moving?: boolean };

interface Candidate {
  endpoint: string;
  nodeId?: string;
  epoch?: number;
  /** The node answered as a primary the user chose: what makes a primary step down to a higher epoch. */
  chosen?: boolean;
  heardAt: number;
}

export class Nodes {
  private deps: NodesDeps;
  private log: Logger;
  readonly registry: Registry;
  readonly mirror: Mirror;
  readonly role: RoleMachine;
  private inbound: Inbound;
  private outbound: Outbound;
  /** This node's walks of what a transfer pulls from it, kept for their next pages. */
  private trees: TreeCache;
  /** Photos made of this machine's images, for a group chat's post. */
  readonly photos: PhotoMaker;
  /** What this node, as the primary, sent its hands nodes: what they may pull. */
  private handsPulls: HandsPulls;
  private transferEnds: TransferEnds;
  private replicator: Replicator;
  private replica?: Replica;
  private discovery?: DiscoverySocket;
  private beaconTimer?: ReturnType<typeof setTimeout>;
  private queryTimer?: ReturnType<typeof setTimeout>;
  /** The loop that tries the ways to the primary while this node seeks it. */
  private seeker: Seeker;
  /** Primaries heard on the network, newest first. */
  private heard: Candidate[] = [];
  /** An endpoint to try first at the next seek: the primary that told us where to go. */
  private preferred?: string;
  /** The relay first at the next seek: the holder the registry named has no LAN endpoint we know. */
  private preferRelay = false;
  /** When this secondary last lost its link or began to seek: its own clients' hellos wait for the link a moment from then. */
  private seekingSince?: number;
  private registryTimer?: ReturnType<typeof setTimeout>;
  private offArbiter: (() => void)[] = [];
  /** This node's membership: its grant, key and cluster; none while it is in no cluster. */
  private membership?: LinkFile;
  /** A join in flight: a second one waits for no one. */
  private joining = false;
  /** The account's machines: joining them on its own while the server names another cluster than this one's. */
  readonly account: AccountJoin;
  /** A primary the registry did not grant: the account's machines are another cluster, so it holds no lease to renew. */
  private apartFromAccount = false;
  private stopped = false;
  private started = false;
  private offBus: (() => void)[] = [];
  /** Role changes, for the tests and the log. */
  readonly transitions: { from: RoleState; to: RoleState; at: number }[] = [];

  constructor(deps: NodesDeps) {
    this.deps = deps;
    this.log = deps.log;
    const epoch = Number(deps.store.meta.get("epoch") ?? "1") || 1;
    const configured: NodeRole = deps.config.node.role;
    const membership = readLinkFile(deps.paths.linkFile);
    if (membership) this.membership = membership;
    const hands = membership?.role === "hands";
    // A node joined as hands never claims the role, whatever it was configured; one in no cluster waits for an invite unless it starts one;
    // in a cluster, the machine the user chose claims it and every other seeks it.
    let start: RoleState;
    if (hands) start = "seeking";
    else if (!membership) start = configured === "primary" ? "claiming" : "unlinked";
    else start = this.chosenAtStart(deps, membership) === deps.identity.id ? "claiming" : "seeking";
    this.role = new RoleMachine({ configured, epoch, start });
    this.role.hands = hands;
    this.role.configuredBackup = deps.config.node.backup;
    this.role.onChange((from, to) => {
      this.transitions.push({ from, to, at: this.now() });
      this.log.info("role", { from, to, epoch: this.role.epoch });
    });
    this.account = new AccountJoin({
      log: this.log.child("account"),
      enabled: () => deps.config.nodes.account_join && deps.config.nodes.relay,
      arbiter: () => (this.arbiterActive() ? this.arbiter() : undefined),
      self: () => ({ id: deps.identity.id, name: deps.identity.name }),
      cluster: () => this.membership?.cluster,
      stance: () => this.accountStance(),
      joinSelf: (invite, how) => this.accountJoinSelf(invite, how),
      move: (member, invite) => this.inbound.move(member, invite, ACCOUNT_MOVE_TIMEOUT_MS),
      meta: deps.store.meta,
      changed: () => this.announce(),
      ...(deps.now ? { now: deps.now } : {}),
    });
    this.registry = new Registry({
      store: deps.store,
      bus: deps.bus,
      self: () => this.self(),
      selfEndpoints: () => this.selfEndpoints(),
      selfRank: () => (this.role.backup ? deps.config.node.backup_rank : undefined),
      ...(deps.now ? { now: deps.now } : {}),
    });
    this.mirror = new Mirror();
    this.replicator = new Replicator({ store: deps.store, paths: deps.paths, epoch: () => this.role.epoch, log: this.log.child("replication"), ...(deps.background ? { background: deps.background } : {}) });
    const streams = new StreamLinks({
      selfId: () => deps.identity.id,
      gate: deps.gate,
      remote: () => deps.remote?.(),
      pipes: () => deps.pipes?.(),
      // only the primary carries a stream on: to the secondary whose desktop it is
      carry: (node, method, params, opts) => {
        if (this.role.role !== "primary") return Promise.reject(new RpcError("unavailable", `no route to ${node} from here`));
        return this.inbound.forward(node, method, params, opts);
      },
      ...(deps.ticketDecide ? { decide: deps.ticketDecide } : {}),
      log: this.log.child("streams"),
    });
    this.trees = new TreeCache(deps.now);
    let converter: ImageConverter | undefined;
    this.photos = new PhotoMaker({ converter: (path, kind, o) => (converter ??= systemConverter())(path, kind, o) }, deps.now);
    this.handsPulls = new HandsPulls(deps.store.kv, deps.now);
    this.transferEnds = new TransferEnds(deps.store.kv, deps.now);
    // what the primary sent a hands node is pulled no more once it ends, wherever that is heard
    deps.bus.on("transfer.state", (t) => {
      if (t.dismissed || t.state === "done" || t.state === "cancelled") this.handsPulls.ended(t.id);
    });
    const transfers = new TransferLinks({
      selfId: () => deps.identity.id,
      gate: deps.gate,
      pipes: () => deps.pipes?.(),
      // only the primary carries a listing on, to the secondary that has the path
      carry: (node, method, params, opts) => {
        if (this.role.role !== "primary") return Promise.reject(new RpcError("unavailable", `no route to ${node} from here`));
        return this.inbound.forward(node, method, params, opts);
      },
      row: (node) => this.registry.get(node),
      trees: this.trees,
      photos: this.photos,
      require: () => this.requirePath(),
      sends: () => true,
      handsPull: (hands, node, path) => this.role.role === "primary" && this.handsPulls.allows(hands, node, path),
      // the primary, let work here unasked at the join
      trusted: (node) => this.role.role !== "primary" && node === this.outbound.primaryId && this.membership !== undefined && this.membership.askPrimary !== true,
      log: this.log.child("transfers"),
      ...(deps.now ? { now: deps.now } : {}),
    });
    const ports = new PortLinks({
      selfId: () => deps.identity.id,
      primary: () => this.role.role === "primary",
      gate: deps.gate,
      ports: () => deps.ports?.(),
      pipes: () => deps.pipes?.(),
      // only the primary carries a port on: to the secondary whose port it is
      carry: (node, method, params, opts) => {
        if (this.role.role !== "primary") return Promise.reject(new RpcError("unavailable", `no route to ${node} from here`));
        return this.inbound.forward(node, method, params, opts);
      },
      row: (node) => this.registry.get(node),
      straight: (node) => this.straight(node),
      // the primary, let work here unasked at the join
      trusted: (node) => this.role.role !== "primary" && node === this.outbound.primaryId && this.membership !== undefined && this.membership.askPrimary !== true,
      log: this.log.child("ports"),
    });
    // a link that falls back to the relay closes the ports' pipes on it, never moving them onto it
    const onRelay = (node: string) => {
      const closed = deps.pipes?.()?.offStraight(`link:${node}`) ?? 0;
      if (closed > 0) this.log.info("ports' pipes closed: their link fell back to the relay", { node, pipes: closed });
    };
    this.inbound = new Inbound({
      credential: (grant, kind) => this.credential(grant, kind),
      cluster: () => this.membership?.cluster,
      enroll: (grant, node, account) => this.enroll(grant, node, account),
      onEnrollClosed: (grant) => this.onEnrollClosed(grant),
      onLeft: (node, grant) => this.onLeft(node, grant),
      onBackupAttached: (grant) => this.deps.grants.markReplica(grant),
      transfersBack: (node, listed) => this.transfersBack(node, listed),
      ...(deps.turn ? { turn: deps.turn } : {}),
      selfId: () => deps.identity.id,
      role: () => this.role.role,
      epoch: () => this.role.epoch,
      primaryEndpoint: () => this.outbound.info?.endpoint,
      tz: deps.tz,
      registry: this.registry,
      mirror: this.mirror,
      bus: deps.bus,
      events: deps.events,
      gate: deps.gate,
      policy: deps.policy,
      clients: deps.clients,
      ...(deps.samples ? { samples: deps.samples } : {}),
      relayHost: deps.relayHost,
      replicator: this.replicator,
      heartbeatMs: deps.config.nodes.heartbeat_ms,
      helloTimeoutMs: deps.config.nodes.hello_timeout_ms,
      log: this.log.child("inbound"),
      onHigherEpoch: (epoch, nodeId) => this.log.warn("a node joined at a higher epoch than this primary's", { epoch, node: nodeId, mine: this.role.epoch }),
      pairOn: (node, p, opts) => this.pairOn(node, p, opts),
      isLocal: (kind, id) => this.isLocal(kind, id),
      ...(deps.direct ? { direct: deps.direct } : {}),
      directNodes: () => deps.config.direct.nodes,
      streams,
      transfers,
      ports,
      onRelay,
      ...(deps.agents ? { agents: deps.agents } : {}),
      ...(deps.peerFiles ? { peerFiles: deps.peerFiles } : {}),
      ...(deps.now ? { now: deps.now } : {}),
    });
    this.outbound = new Outbound({
      membership: () => this.membership,
      hands: () => this.role.hands,
      onRekey: (key) => this.onRekey(key),
      onMove: (invite) => this.onMove(invite),
      confine: () => this.confinement(),
      answerHere: () => this.membership?.answerHere === true,
      trusted: () => this.trustsPrimary(),
      local: {
        session: (id) => deps.sessions.get(id),
        workspace: (id) => deps.workspaces.get(id),
        ask: (id) => deps.asks.get(id),
      },
      ...(deps.tools ? { tools: deps.tools } : {}),
      platformVersion: deps.platformVersion,
      self: () => this.self(),
      selfEndpoints: () => this.selfEndpoints(),
      backup: () => this.role.backup,
      rank: () => deps.config.node.backup_rank,
      epoch: () => this.role.epoch,
      sessions: () => deps.sessions.list(),
      workspaces: () => deps.workspaces.list({ node: deps.identity.id }),
      asks: () => deps.asks.listOpen(),
      registry: this.registry,
      bus: deps.bus,
      events: deps.events,
      gate: deps.gate,
      served: deps.served,
      ...(deps.metrics ? { metrics: deps.metrics } : {}),
      ...(deps.ledger ? { usage: { ledger: deps.ledger, node: deps.self().id } } : {}),
      ...(deps.remote ? { remote: deps.remote() } : {}),
      ...(deps.door ? { door: deps.door } : {}),
      ...(deps.profiles ? { profiles: deps.profiles } : {}),
      ...(deps.scope ? { scope: deps.scope } : {}),
      rename: (name) => this.renameSelf(name),
      ...(deps.files ? { files: deps.files } : {}),
      ...(deps.terminals ? { terminals: deps.terminals } : {}),
      ...(deps.direct?.() ? { direct: deps.direct()! } : {}),
      ...(deps.agents ? { agents: deps.agents } : {}),
      directNodes: () => deps.config.direct.nodes,
      ...(deps.directTiming ? { directTiming: deps.directTiming } : {}),
      streams,
      transfers,
      ports,
      onRelay,
      listPorts: () => {
        const p = deps.ports?.();
        if (!p) return Promise.reject(new RpcError("unsupported", "this machine lists no ports"));
        return p.list();
      },
      ...(deps.transfers ? { receiving: deps.transfers } : {}),
      ...(deps.folders ? { folders: deps.folders } : {}),
      replica: () => this.replica,
      heartbeatMs: deps.config.nodes.heartbeat_ms,
      helloTimeoutMs: deps.config.nodes.hello_timeout_ms,
      log: this.log.child("outbound"),
      onLinked: (info) => this.onLinked(info.primary, info.epoch, info.via),
      onLost: (reason) => this.onLost(reason),
      onTakeover: (epoch) => this.promoteSelf(epoch),
      onLeave: (reason, primary) => this.onPrimaryLeaving(reason, primary),
      ...(deps.now ? { now: deps.now } : {}),
    });
    this.seeker = new Seeker({
      candidates: () => this.candidates(),
      connect: (target, claim) => this.outbound.connect(target, claim),
      active: () => this.role.state === "seeking" && !this.stopped,
      reconnectMs: deps.config.nodes.reconnect_ms,
      reconnectMaxMs: deps.config.nodes.reconnect_max_ms,
      linked: () => {
        this.preferred = undefined;
        this.preferRelay = false;
      },
      missed: () => this.missed(),
      log: this.log,
    });
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  /** The machine the user chose, as this node knew it when it stopped. */
  private chosenAtStart(deps: NodesDeps, membership: LinkFile): string {
    const kept = deps.store.meta.get("chosen_primary");
    return chosenPrimary({ ...(kept ? { kept } : {}), self: deps.identity.id, via: membership.via, ...(membership.primary ? { inviter: membership.primary.id } : {}) });
  }

  /** Keeps the machine the user chose, so a restart claims or seeks by it. */
  private keepChosen(node: string): void {
    if (this.deps.store.meta.get("chosen_primary") !== node) this.deps.store.meta.set("chosen_primary", node);
  }

  /** The machine the user chose, as this node knows it now. */
  chosen(): string | undefined {
    return this.role.role === "primary" ? this.deps.identity.id : (this.deps.store.meta.get("chosen_primary") ?? this.outbound.primaryId ?? undefined);
  }

  private arbiter(): Arbiter | undefined {
    return this.deps.arbiter?.();
  }

  /** Whether the server may be asked now. */
  private arbiterActive(): boolean {
    return this.deps.config.nodes.relay && (this.arbiter()?.active() ?? false);
  }

  // --- what the rest of the daemon reads ------------------------------------------------------

  /** This node's row at the current role, with the brain's version when it runs here, and how it stands toward the account's machines. */
  self(): Node {
    const row = this.deps.self();
    const account = this.account?.state();
    return account ? { ...row, account } : row;
  }

  roleOf(): NodeRole {
    return this.role.role;
  }

  epoch(): number {
    return this.role.epoch;
  }

  state(): RoleState {
    return this.role.state;
  }

  /** Whether this secondary has a live link to the primary. */
  linked(): boolean {
    return this.outbound.linked();
  }

  primaryId(): string | undefined {
    return this.role.role === "primary" ? this.deps.identity.id : this.outbound.primaryId;
  }

  /** How this node reaches its primary: through a tunnel, or on the LAN (and `direct` for a primary). */
  via(): Via {
    return this.outbound.info?.via ?? "direct";
  }

  /** Whether a node is linked to this primary. */
  linkedTo(node: string): boolean {
    return this.inbound.linked(node);
  }

  linkedNodes(): string[] {
    return this.inbound.linkedIds();
  }

  /** How many backup nodes take this primary's replication now: a cloud restore with one is refused. */
  attachedBackups(): number {
    return this.replicator.attached;
  }

  /**
   * Where a node's machine is, for a viewer of its desktop: its first endpoint, or, for a node
   * with no LAN listener, the address it linked here from (known on the primary only).
   */
  addressOf(id: string): string | undefined {
    return this.registry.endpointsOf(id)[0] ?? this.inbound.addressOf(id);
  }

  /**
   * Whether this machine has a route to `node`'s: this node, or one linked over the LAN as
   * this node sees it. A node that came through the relay has none, nor has any node when
   * this one did (the primary's LAN is not this one's): its desktop is shown through the links.
   */
  lanRoute(node: string): boolean {
    if (node === this.deps.identity.id) return true;
    if (this.addressOf(node) === undefined) return false;
    if (this.role.role !== "primary" && this.outbound.info?.via !== "direct") return false;
    return this.registry.get(node)?.via !== "relay";
  }

  /** A request to `node` over the links: straight to it from the primary, through the primary from a secondary. */
  linkRequest(node: string, method: string, params: unknown, opts: { timeoutMs?: number } = {}): Promise<unknown> {
    if (this.role.role === "primary") return this.inbound.forward(node, method, params, opts);
    return this.outbound.requestPrimary(method, params, opts);
  }

  /** The node a pipe toward `node` goes to next: `node` itself when it is linked here, the primary from a secondary. */
  nextHop(node: string): string | undefined {
    if (node === this.deps.identity.id) return undefined;
    if (this.role.role === "primary") return this.inbound.linked(node) ? node : undefined;
    return this.outbound.linked() ? this.outbound.primaryId : undefined;
  }

  /** How a pipe's frames go on the link to `node`, while there is one. */
  linkWire(node: string): PipeWire | undefined {
    let notify: ((method: string, params: unknown) => boolean) | undefined;
    if (this.role.role === "primary") {
      if (this.inbound.linked(node)) notify = (m, p) => this.inbound.peer(node)?.notify(m, p) ?? false;
    } else if (this.outbound.linked() && this.outbound.primaryId === node) {
      notify = (m, p) => this.outbound.notifyPrimary(m, p);
    }
    if (!notify) return undefined;
    const send = notify;
    return {
      data: (pipe, data) => send("pipe.data", { pipe, data }),
      ack: (pipe, bytes) => void send("pipe.ack", { pipe, bytes }),
      close: (pipe, reason) => void send("pipe.close", { pipe, reason: reason.slice(0, 200) }),
    };
  }

  /** Opens a pipe on the link to `hop`, toward `params.node`. */
  async openPipeOn(hop: string, params: { node: string; pipe: string }): Promise<{ window: number }> {
    return (await this.linkRequest(hop, "remote.pipe.open", params, { timeoutMs: PIPE_OPEN_TIMEOUT_MS })) as { window: number };
  }

  /** Opens a port's pipe on the link to `hop`, toward the share `params.share` names on `params.node`. */
  async openPortPipeOn(hop: string, params: { node: string; pipe: string; share: string; viewer: string }): Promise<{ window: number }> {
    return (await this.linkRequest(hop, "port.pipe.open", params, { timeoutMs: PIPE_OPEN_TIMEOUT_MS })) as { window: number };
  }

  /** Opens a file's pipe on the link to `hop`, from `params.node`: what that node found of the file. */
  async openFilePipeOn(hop: string, params: { node: string; pipe: string; path: string; rel?: string; at: number }): Promise<{ window: number; size: number; mtimeMs: number }> {
    return (await this.linkRequest(hop, "files.pipe.open", params, { timeoutMs: PIPE_OPEN_TIMEOUT_MS })) as { window: number; size: number; mtimeMs: number };
  }

  /** A page of what `path` on `node` holds, for a transfer: walked here for this node, asked over the links for another. */
  async tree(node: string, path: string, from?: number): Promise<TreePage> {
    if (node === this.deps.identity.id) {
      const require = this.requirePath();
      return this.trees.page(path, from, require ? { require } : {});
    }
    return (await this.linkRequest(node, "files.tree", { node, path, ...(from !== undefined ? { from } : {}) }, { timeoutMs: TREE_TIMEOUT_MS })) as TreePage;
  }

  /** A piece of a file on `node`: this node's read here, another's asked over the links. */
  async read(node: string, path: string, rel: string | undefined, at: number): Promise<{ data: Uint8Array; size: number; mtimeMs: number }> {
    if (node === this.deps.identity.id) {
      const require = this.requirePath();
      return readPiece({ path, ...(rel !== undefined ? { rel } : {}) }, at, FILE_PIECE_BYTES, require ? { require } : {});
    }
    const r = nodeLinkRequests["files.read"].result.parse(await this.linkRequest(node, "files.read", { node, path, ...(rel !== undefined ? { rel } : {}), at }, { timeoutMs: TREE_TIMEOUT_MS }));
    return { data: new Uint8Array(Buffer.from(r.data, "base64")), size: r.size, mtimeMs: r.mtimeMs };
  }

  /** An image on `node` made a photo, whole: this node's here, another's a piece at a time over the links. */
  async photo(node: string, path: string): Promise<PreparedPhoto> {
    const parts: Uint8Array[] = [];
    let at = 0;
    let total = 1;
    let info: { type: PreparedPhoto["type"]; width: number; height: number; name: string } | undefined;
    while (at < total) {
      let r: { type: PreparedPhoto["type"]; data: Uint8Array; at: number; total: number; width: number; height: number; name: string };
      if (node === this.deps.identity.id) r = await this.photos.piece(path, at, this.requirePath());
      else {
        const x = nodeLinkRequests["files.photo"].result.parse(await this.linkRequest(node, "files.photo", { node, path, ...(at > 0 ? { at } : {}) }, { timeoutMs: TREE_TIMEOUT_MS }));
        r = { ...x, data: new Uint8Array(Buffer.from(x.data, "base64")) };
      }
      if (r.at !== at || (r.data.length === 0 && at < r.total)) throw new RpcError("unavailable", "the photo came short");
      info ??= { type: r.type, width: r.width, height: r.height, name: r.name };
      parts.push(r.data);
      at += r.data.length;
      total = r.total;
    }
    const bytes = new Uint8Array(at);
    let o = 0;
    for (const part of parts) {
      bytes.set(part, o);
      o += part.length;
    }
    return { ...info!, bytes };
  }

  /** What refuses a path outside the folders this node shares with its primary, when it shares some alone. */
  requirePath(): ((path: string) => void) | undefined {
    const c = this.confinement();
    return c?.active ? (path) => c.require(path, "that path") : undefined;
  }

  /**
   * Whether a pipe toward `node` could open now: this node; the primary, while linked to it;
   * a secondary the primary holds a link to, as this node's registry says.
   */
  reachable(node: string): boolean {
    if (node === this.deps.identity.id) return true;
    if (this.nextHop(node) === undefined) return false;
    if (this.role.role === "primary" || node === this.outbound.primaryId) return true;
    const row = this.registry.get(node);
    // a hands node hears of no machine but its primary, which knows the way to the rest
    if (!row) return this.role.hands;
    return row.status === "online";
  }

  /**
   * Whether the link this node holds to `node` carries its frames straight, not through the
   * relay: on the LAN, or a relayed link's data channel that no TURN server relays. On a
   * secondary, its link to the primary; on the primary, its link to `node`.
   */
  straight(node: string): boolean {
    if (node === this.deps.identity.id) return true;
    if (this.role.role !== "primary") return node === this.outbound.primaryId && this.outbound.way !== undefined && this.outbound.way !== "relay";
    if (!this.inbound.linked(node)) return false;
    const row = this.registry.get(node);
    if (!row) return false;
    if (row.via !== "relay") return true;
    return row.p2p !== undefined && row.p2p.path !== "relay";
  }

  /**
   * How a port of `node`'s would go from here: each link between this machine, the primary and
   * `node` straight (the LAN, or a data channel no TURN server relays), the worst of them the
   * route; or why not.
   */
  portWay(node: string): LinkWay {
    const self = this.deps.identity.id;
    if (node === self) return { route: "lan" };
    if (this.nextHop(node) === undefined) return { refused: "none" };
    const primary = this.primaryId();
    let route: "lan" | "direct" = "lan";
    for (const n of [self, node]) {
      if (n === primary) continue;
      const row = n === self ? undefined : this.registry.get(n);
      const hop = this.hopOf(n);
      if (hop === undefined) return { refused: "none" };
      if (hop === "relay" || row?.p2p?.path === "relay") return { refused: "relay" };
      if (hop === "direct") route = "direct";
    }
    return { route };
  }

  /**
   * The way the link between `node` and the primary goes, as this node knows it: the LAN, a
   * relayed link's data channel, or the relay; none for the primary, or a node with no link.
   */
  hopOf(node: string): Hop | undefined {
    if (node === this.primaryId()) return undefined;
    if (node === this.deps.identity.id) return this.role.role === "primary" ? undefined : this.outbound.way;
    const row = this.registry.get(node);
    // a machine a hands node does not hear of may ride the relay: so it is taken to, and a big one asks
    if (!row) return this.role.hands ? "relay" : undefined;
    if (row.via !== "relay") return "lan";
    return row.p2p ? "direct" : "relay";
  }

  /**
   * A request forwarded to `node`. A transfer it starts on a hands node, or a retry of one,
   * writes down what that node may pull, the source machine and its path, nothing more: before
   * it goes, since the start lists the path at once, and under the transfer's id once known.
   */
  private async forwardNoting(node: string, method: string, params: unknown, opts: { signal?: AbortSignal; onPending?: (ask: Ask) => void }): Promise<unknown> {
    const hands = this.registry.get(node)?.hands === true;
    const from = (params as { from?: { node?: unknown; path?: unknown } } | undefined)?.from;
    if (!hands || method !== "transfer.start" || typeof from?.node !== "string" || typeof from.path !== "string") {
      const r = await this.inbound.forward(node, method, params, opts);
      if (hands && method === "transfer.retry") {
        const id = (params as { id?: unknown } | undefined)?.id;
        if (typeof id === "string") this.handsPulls.renew(id);
      }
      return r;
    }
    const asking = `start_${randomBytes(8).toString("hex")}`;
    this.handsPulls.sent(node, { id: asking, from: { node: from.node, path: from.path } });
    try {
      const r = await this.inbound.forward(node, method, params, opts);
      const t = (r as { transfer?: Transfer } | undefined)?.transfer;
      if (t) this.handsPulls.sent(node, t);
      return r;
    } finally {
      this.handsPulls.ended(asking);
    }
  }

  /**
   * A cancel or dismiss of a transfer whose machine is offline: it goes from every list now, as
   * cancelled or as it stood, and is ended on that machine when it is back.
   */
  private endAway(node: string, t: Transfer, cancel: boolean): Record<string, never> {
    if (cancel && (t.state === "done" || t.state === "cancelled")) throw new RpcError("conflict", `${t.name} has ended: dismiss it instead`);
    if (!cancel && t.state !== "done" && t.state !== "failed" && t.state !== "cancelled") throw new RpcError("conflict", `${t.name} has not ended: cancel it first`);
    this.mirror.forgetGone(t.id);
    this.transferEnds.asked(node, t.id, cancel);
    const { rate: _rate, error: _error, ...rest } = t;
    this.deps.bus.emit("transfer.state", cancel ? { ...rest, state: "cancelled", endedAt: (this.deps.now ?? Date.now)(), dismissed: true } : { ...t, dismissed: true });
    this.log.info("a transfer ended while its machine is offline", { node, id: t.id, cancel });
    return {};
  }

  /** At a join: what the user ended of the node's transfers while it was away, held out of the lists and ended there once the join is answered. */
  private transfersBack(node: string, listed: Transfer[]): string[] {
    const ends = this.transferEnds.take(node).filter((e) => listed.some((t) => t.id === e.id));
    if (ends.length > 0) setTimeout(() => void this.endOnReturn(node, ends, listed), 0);
    return ends.map((e) => e.id);
  }

  private async endOnReturn(node: string, ends: { id: string; cancel: boolean }[], listed: Transfer[]): Promise<void> {
    for (const e of ends) {
      const t = listed.find((x) => x.id === e.id);
      try {
        if (e.cancel && t && t.state !== "done" && t.state !== "failed" && t.state !== "cancelled") {
          // it may have landed in the moment before: then it is only dismissed
          await this.inbound.forward(node, "transfer.cancel", { id: e.id }, {}).catch((err: unknown) => {
            if (!(err instanceof RpcError && err.error.code === "conflict")) throw err;
          });
        }
        await this.inbound.forward(node, "transfer.dismiss", { id: e.id }, {});
        this.log.info("a transfer ended while its machine was away, ended there", { node, id: e.id, cancel: e.cancel });
      } catch (err) {
        // the link went again: at the next join; else the user sees it again, to end it there
        if (err instanceof RpcError && err.error.code === "unavailable") this.transferEnds.asked(node, e.id, e.cancel);
        else this.mirror.release(e.id);
        this.log.warn("a transfer ended while its machine was away could not be ended there", { node, id: e.id, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  /** How other nodes reach this one: the LAN listener on every address, the LAN ones first. */
  selfEndpoints(): string[] {
    const port = this.deps.lanPort();
    if (port === undefined) return [];
    const ips = this.deps.lanIps();
    return [...ips.filter((ip) => ip !== "127.0.0.1"), ...ips.filter((ip) => ip === "127.0.0.1")].map((ip) => `${ip}:${port}`);
  }

  /** The seams a listener gets: accepting links on `/ws/node`, and relaying this node's clients up. */
  get seams(): { accepting: () => boolean; acceptSocket: (sock: NodeSocket) => NodeSocketHandler; relay: RelayUplink } {
    return {
      accepting: () => !this.stopped && this.membership !== undefined,
      acceptSocket: (sock) => this.inbound.acceptSocket(sock),
      relay: { ...this.outbound.relay, settle: () => this.settle() },
    };
  }

  /** Hellos held for a link that may be back in a moment, released when it is or the moment is over. */
  private settling = new Set<() => void>();

  /**
   * A secondary that lost its link, or began to seek it, within `relink_grace_ms`: a hello of
   * its own clients waits for the link until then, so the app goes on seeing the primary's
   * state through a blip instead of this node's alone and then the primary's again, each
   * swap a reconnect. Undefined when there is nothing to wait for.
   */
  private settle(): Promise<void> | undefined {
    const grace = this.deps.config.nodes.relink_grace_ms;
    if (this.stopped || this.role.hands || grace === 0 || this.role.state !== "seeking" || this.seekingSince === undefined) return undefined;
    const left = this.seekingSince + grace - this.now();
    if (left <= 0) return undefined;
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.settling.delete(done);
        resolve();
      };
      const timer = setTimeout(done, left);
      this.settling.add(done);
    });
  }

  /** The link is back, or the wait is over for another reason: every held hello goes on. */
  private settled(): void {
    for (const done of [...this.settling]) done();
  }

  /** What a new client of the primary hears beside this node's own: the mirrors and the registry. */
  initial(): { sessions: Session[]; workspaces: Workspace[]; asks: Ask[]; terminals: Terminal[]; nodes: NodeRecord[]; updates: ReturnType<Mirror["updates"]> } {
    return { sessions: this.mirror.sessions(), workspaces: this.mirror.workspaces(), asks: this.mirror.asks(), terminals: this.mirror.terminals(), nodes: this.registry.list(), updates: this.mirror.updates() };
  }

  /** The terminals of linked nodes the primary's clients have open: their keys and sizes go down the links. */
  get remoteTerminals(): Pick<TerminalViews, "input" | "resize"> {
    return this.inbound.terminals;
  }

  /** Where a terminal viewer of the primary's is on this node: its output goes up the link, and how far behind the link is. */
  readonly linkViewers = {
    get: (): { socket: { buffered(): number }; listener: "relayed" } | undefined => (this.outbound.linked() ? { socket: { buffered: () => this.outbound.buffered }, listener: "relayed" } : undefined),
    send: (client: string, params: ClientNotificationParams<"terminal.output">): boolean => this.outbound.terminalOutput(client, params),
  };

  mirrorSession(id: string): Session | undefined {
    return this.mirror.sessions().find((s) => s.id === id);
  }

  /** Whether this node holds a session, an ask, a workspace or a terminal itself, whatever a mirror says. */
  isLocal(kind: "session" | "ask" | "workspace" | "terminal", id: string): boolean {
    if (kind === "session") return this.deps.sessions.get(id) !== undefined;
    if (kind === "ask") return this.deps.asks.get(id) !== undefined;
    if (kind === "terminal") return this.deps.terminals?.()?.rows.list().some((t) => t.id === id) ?? false;
    return this.deps.workspaces.get(id)?.node === this.deps.identity.id;
  }

  /**
   * What a session, an ask or a workspace is about: this node's own row first, a linked node's
   * mirror after, the same sources the forwarder routes by. What the access checks read.
   */
  readonly lookup: TargetLookup = targetLookup({
    self: () => this.deps.identity.id,
    session: (id) => this.deps.sessions.get(id) ?? this.mirrorSession(id),
    ask: (id) => this.deps.asks.get(id) ?? this.mirror.ask(id),
    workspace: (id) => this.deps.workspaces.get(id) ?? this.mirror.workspaces().find((w) => w.id === id),
  });

  /** A closed pinned session's machine, when it is another one: an ended session leaves the mirror, its pin does not. */
  private pinnedElsewhere(id: string): string | undefined {
    const n = this.deps.pinnedNode?.(id);
    return n !== undefined && n !== this.deps.identity.id ? n : undefined;
  }

  /** The forwarder's view of this module. What this node holds itself is routed here, whatever a mirror claims. */
  get forwardHost(): ForwardHost {
    return {
      selfId: () => this.deps.identity.id,
      ownerOfSession: (id) => (this.isLocal("session", id) ? undefined : (this.mirror.ownerOfSession(id) ?? this.pinnedElsewhere(id))),
      ownerOfAsk: (id) => (this.isLocal("ask", id) ? undefined : this.mirror.ownerOfAsk(id)),
      ownerOfWorkspace: (id) => (this.isLocal("workspace", id) ? undefined : this.mirror.ownerOfWorkspace(id)),
      ownerOfTerminal: (id) => (this.isLocal("terminal", id) ? undefined : this.mirror.ownerOfTerminal(id)),
      ownerOfTransfer: (id) => (this.deps.transfers?.()?.get(id) ? undefined : this.mirror.ownerOfTransfer(id)),
      mirrorTransfers: () => this.mirror.transfers(),
      noteTerminal: (node, t) => {
        if (this.inbound.linked(node)) this.mirror.apply(node, "terminal.state", t);
      },
      mirrorAsk: (id) => this.mirror.ask(id),
      mirrorSessions: () => this.mirror.sessions(),
      mirrorWorkspaces: () => this.mirror.workspaces(),
      mirrorTerminals: () => this.mirror.terminals(),
      registryList: () => this.registry.list(),
      linked: (node) => this.inbound.linked(node),
      endTransferAway: (node, id, cancel) => {
        const away = this.mirror.goneTransfer(id);
        return away?.node === node ? this.endAway(node, away.transfer, cancel) : undefined;
      },
      forward: (node, method, params, opts) => this.forwardNoting(node, method, params, opts),
      fanout: (method, params) => this.inbound.fanout(method, params),
      remoteMetrics: {
        subscribe: (client, node, intervalMs, processes, spend) => this.inbound.watchMetrics(client, node, intervalMs, processes, spend),
        unsubscribe: (client) => this.inbound.unwatchMetrics(client),
      },
      remoteTerminals: {
        open: (client, node, p, opts) => this.inbound.terminals.open(client, node, p, opts),
        close: (client, node, p, opts) => this.inbound.terminals.close(client, node, p, opts),
      },
      chat: this.deps.chat,
      localWorkspaces: () => this.deps.workspaces.list({ node: this.deps.identity.id }),
      chatLead: (session) => this.deps.chatLead?.(session),
    };
  }

  /**
   * Has `node`'s desktop host accept a viewer's PIN: this node's own host, a linked
   * secondary's over a forward, or, from a secondary, the primary's routing over the link.
   */
  async pairOn(node: string, p: { pin: string; name: string }, opts: { signal?: AbortSignal; onPending?: (ask: Ask) => void } = {}): Promise<void> {
    if (node === this.deps.identity.id) {
      const remote = this.deps.remote?.();
      if (!remote) throw new RpcError("unsupported", "this node has no remote module");
      await remote.pair(p.pin, p.name, opts.signal ? { signal: opts.signal } : {});
      return;
    }
    if (this.role.role === "primary") {
      if (!this.inbound.linked(node)) {
        const known = this.registry.get(node) !== undefined;
        throw known ? new RpcError("unavailable", `node ${node} is not linked`) : new RpcError("not_found", `no node ${node}`);
      }
      await this.inbound.forward(node, "remote.pair", { node, pin: p.pin, name: p.name }, opts);
      return;
    }
    await this.outbound.requestPrimary("remote.pair", { node, pin: p.pin, name: p.name }, { timeoutMs: 120_000, ...(opts.signal ? { signal: opts.signal } : {}) });
  }

  /** One request up the link to the primary; `unavailable` when this node is not linked to it. */
  requestPrimary(method: string, params: unknown, opts: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<unknown> {
    return this.outbound.requestPrimary(method, params, opts);
  }

  /** The primary's name, as the registry has it, when this node knows which it is. */
  primaryName(): string | undefined {
    const id = this.primaryId();
    return id !== undefined ? this.registry.get(id)?.name : undefined;
  }

  /** TURN credentials from the primary, for this node's direct connections when it has no account of its own. */
  async turnFromPrimary(): Promise<{ iceServers: IceServer[]; expiresAt: number }> {
    if (this.role.role === "primary" || !this.outbound.linked()) throw new RpcError("unavailable", "no primary to ask for TURN credentials");
    return this.outbound.turn();
  }

  /** A sample of this node for the primary, when it watches. */
  deliverSample(sample: MetricsSample): boolean {
    return this.outbound.deliverSample(sample);
  }

  onDisconnect(client: string): void {
    this.inbound.onDisconnect(client);
  }

  /** An editable file changed here: sent to the backups while this node is the primary. */
  onFile(rel: string, kind: "changed" | "removed"): void {
    if (this.role.role === "primary") this.replicator.file(rel, kind);
  }

  // --- lifecycle ---------------------------------------------------------------------------------

  /** Settles the starting role: resolves once the chosen primary has claimed or yielded, or a secondary has begun seeking. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const { config } = this.deps;
    if (!this.membership) {
      if (this.role.state === "unlinked") {
        this.log.warn("this node is in no cluster and runs alone: join one with `cophylad join` and an invite from the primary", { role: config.node.role });
        // signed in, the account's machines are named at the link-up, and joined
        this.watchArbiter();
        return;
      }
      this.foundCluster();
    }
    this.armMembershipClock();
    if (config.nodes.discovery) await this.openDiscovery();
    if (!this.role.hands) this.watchArbiter();
    if (this.role.state === "claiming") {
      // a signed-in node always claims: the registry may hold the role elsewhere
      const known = this.registry.peers().length > 0 || this.discovery !== undefined || this.deps.signedIn?.() === true;
      if (!known || config.nodes.claim_wait_ms === 0) {
        this.becomePrimary({ initial: true });
        return;
      }
      await this.claim();
      return;
    }
    this.startSeeking();
  }

  /** The registry's two signals: the link up (register, reconcile) and a grant that went elsewhere. */
  private watchArbiter(): void {
    const arb = this.arbiter();
    if (!arb || !this.deps.config.nodes.relay || this.offArbiter.length > 0) return;
    this.offArbiter.push(arb.onUp(() => void this.onArbiterUp()));
    this.offArbiter.push(arb.onPrimary((primary, epoch, cluster) => this.onRegistryPrimary(primary, epoch, cluster)));
    arb.onInvite((ask) => this.accountInvite(ask));
    this.offArbiter.push(() => arb.onInvite(undefined));
  }

  /** Listens `claim_wait_ms` for a live primary before taking the role: a returning primary yields to the one that took over. */
  private async claim(): Promise<void> {
    const wait = this.deps.config.nodes.claim_wait_ms;
    this.log.info("claiming the primary role", { waitMs: wait, epoch: this.role.epoch });
    const deadline = this.now() + wait;
    this.query();
    // The registry's last primary and backups are asked directly, since a broadcast may not reach them.
    // Only a primary's answer is a rival: a secondary's (a backup waiting for this very node) names
    // at most where its primary is, which is probed in turn; taking its own id and epoch for a
    // primary's made a returning primary yield to its backup at the same epoch.
    const endpoints = [...(this.registry.primary()?.endpoints ?? []), ...this.registry.backups().flatMap((b) => b.endpoints)];
    void Promise.all(
      endpoints.map((e) =>
        this.outbound
          .probe(e)
          .then((a) => {
            if (a.role === "primary") this.heardPrimary({ endpoint: e, nodeId: a.nodeId, epoch: a.epoch, ...(a.chosen ? { chosen: true } : {}), heardAt: this.now() });
            else if (a.primary) this.verifyCandidate(a.primary);
          })
          .catch(() => undefined),
      ),
    );
    while (this.now() < deadline && this.role.state === "claiming") await Bun.sleep(Math.min(100, Math.max(1, deadline - this.now())));
    if (this.role.state !== "claiming") return;
    // Signed in: the registry may hold the role elsewhere, so the link is given a moment to come up before the LAN's answer stands.
    if (this.deps.signedIn?.() && this.deps.config.nodes.relay && this.arbiter()) {
      const linkDeadline = this.now() + this.deps.config.cloud.hello_timeout_ms;
      while (this.now() < linkDeadline && this.role.state === "claiming" && !this.arbiter()!.ready()) await Bun.sleep(Math.min(100, Math.max(1, linkDeadline - this.now())));
      if (this.role.state !== "claiming") return;
      if (this.arbiterActive()) {
        const granted = await this.claimAtRegistry(this.role.epoch);
        if (this.role.state !== "claiming") return;
        if (!granted) return;
      } else this.log.info("the registry could not be asked; the LAN's answer stands", { link: this.arbiter()!.ready() ? "up, no relay on the plan" : "down" });
    }
    this.becomePrimary({ initial: true });
  }

  /**
   * Asks the registry for the role at `epoch`. Granted, the answered epoch is taken and
   * true returned; refused, this node becomes a backup seeking the holder (the relay first
   * when the holder has no endpoint we know) and false is returned. A failed request counts
   * as a grant withheld only when the caller says so: the LAN rules stand otherwise.
   */
  private async claimAtRegistry(epoch: number): Promise<boolean> {
    const arb = this.arbiter()!;
    let answer: Awaited<ReturnType<Arbiter["claim"]>>;
    try {
      answer = await arb.claim(epoch, this.membership?.cluster);
    } catch (e) {
      this.log.warn("the registry did not answer the claim; the LAN's answer stands", { error: e instanceof Error ? e.message : String(e) });
      return true;
    }
    this.account.hear(answer);
    if (answer.granted) {
      this.apartFromAccount = false;
      if (answer.epoch !== undefined) this.role.setEpoch(answer.epoch);
      this.log.info("the registry granted the primary role", { epoch: this.role.epoch });
      return true;
    }
    if (this.stranger(answer)) {
      // the account's machines are another cluster: this one keeps its own role, and joins them
      this.log.warn("the account's machines are another cluster; this node keeps its own role and joins them", { holder: answer.primary ?? null, cluster: answer.cluster ?? null });
      this.apartFromAccount = true;
      return true;
    }
    this.log.warn("the registry refused the primary role; another node holds it", { holder: answer.primary, epoch: answer.epoch, mine: epoch });
    if (answer.epoch !== undefined) this.role.setEpoch(answer.epoch);
    this.deps.store.meta.set("epoch", String(this.role.epoch));
    this.role.configuredBackup = true;
    // the user chose it after this node: a later choice
    if (answer.primary) this.keepChosen(answer.primary);
    if (answer.primary) this.aimAt(answer.primary, answer.epoch);
    if (this.role.state !== "seeking") this.role.go("seeking");
    this.startSeeking();
    return false;
  }

  /** Points the next seek at a node the registry named: the relay first (the server knows it, so it is likely on another network), its LAN endpoints after. */
  private aimAt(node: string, epoch?: number): void {
    const endpoints = this.registry.endpointsOf(node);
    this.preferred = endpoints[0];
    this.preferRelay = true;
    for (const e of endpoints) this.heard.unshift({ endpoint: e, nodeId: node, ...(epoch !== undefined ? { epoch } : {}), heardAt: this.now() });
  }

  /** The link came up with the plan known: this node registers, and the answer reconciles the role. */
  private async onArbiterUp(): Promise<void> {
    if (this.stopped || !this.arbiterActive()) return;
    void this.ensureRelayToken();
    const arb = this.arbiter()!;
    let answer: Awaited<ReturnType<Arbiter["register"]>>;
    try {
      answer = await arb.register(this.self(), this.role.epoch, this.membership?.cluster);
    } catch (e) {
      this.log.warn("registry.register failed", { error: e instanceof Error ? e.message : String(e) });
      return;
    }
    if (this.stopped) return;
    const me = this.deps.identity.id;
    this.account.hear(answer);
    if (answer.primary && this.isHands(answer.primary)) {
      this.log.warn("the registry names a hands node as the primary; ignored", { node: answer.primary });
      return;
    }
    // a holder of another cluster is no primary of this node's: it joins the account's machines instead
    const stranger = this.stranger(answer);
    switch (this.role.state) {
      case "primary":
        if (answer.primary === me) {
          this.apartFromAccount = false;
          if (answer.epoch !== undefined) this.role.setEpoch(answer.epoch);
          this.startRegistryHeartbeat();
        } else if (stranger) {
          // its own primary still, with no lease to renew
          this.apartFromAccount = true;
          this.stopRegistryHeartbeat();
        } else if (answer.primary) {
          this.log.warn("the registry holds the primary role elsewhere; stepping down", { holder: answer.primary, epoch: answer.epoch });
          void this.stepDown(answer.primary, this.registry.endpointsOf(answer.primary), answer.epoch ?? this.role.epoch + 1, true);
        }
        return;
      case "seeking":
        if (answer.primary && answer.primary !== me && !stranger) this.aimAt(answer.primary, answer.epoch);
        this.kickSeek();
        return;
      default:
        return;
    }
  }

  /** A grant went to another node: a primary of a lower epoch steps down to it; a seeker aims at it. One of another cluster: a join of the account's machines tries now. */
  private onRegistryPrimary(primary: string, epoch: number, cluster?: string): void {
    if (this.stopped) return;
    const told: HolderAnswer = { primary, epoch, ...(cluster !== undefined ? { cluster } : {}) };
    this.account.hear(told);
    if (this.stranger(told)) {
      this.account.kick();
      return;
    }
    if (this.isHands(primary)) {
      this.log.warn("the registry names a hands node as the primary; ignored", { node: primary, epoch });
      return;
    }
    const me = this.deps.identity.id;
    if (primary === me) {
      if (this.role.role === "primary") this.role.setEpoch(epoch);
      return;
    }
    switch (this.role.state) {
      case "primary":
        if (primary === this.handingOver) return;
        if (epoch > this.role.epoch) {
          this.log.warn("the registry granted the primary role to another node; stepping down", { holder: primary, epoch });
          void this.stepDown(primary, this.registry.endpointsOf(primary), epoch, true);
        }
        return;
      case "seeking":
        this.aimAt(primary, epoch);
        if (!this.seeker.seeking) this.kickSeek();
        return;
      default:
        return;
    }
  }

  /** While primary and granted: the lease renewed every `registry_heartbeat_ms`; an answer naming another holder steps down. */
  private startRegistryHeartbeat(): void {
    this.stopRegistryHeartbeat();
    const tick = () => {
      this.registryTimer = undefined;
      if (this.stopped || this.role.state !== "primary" || !this.arbiterActive()) return;
      void this.arbiter()!
        .heartbeat()
        .then((a) => {
          if (this.stopped || this.role.state !== "primary") return;
          this.account.hear(a);
          if (this.stranger(a)) {
            this.apartFromAccount = true;
            this.stopRegistryHeartbeat();
            return;
          }
          if (a.primary && a.primary !== this.deps.identity.id && a.primary !== this.handingOver) {
            this.log.warn("the registry names another primary; stepping down", { holder: a.primary, epoch: a.epoch });
            void this.stepDown(a.primary, this.registry.endpointsOf(a.primary), a.epoch ?? this.role.epoch + 1, true);
            return;
          }
          this.arm();
        })
        .catch((e: unknown) => {
          this.log.debug("registry heartbeat failed", { error: e instanceof Error ? e.message : String(e) });
          this.arm();
        });
    };
    const arm = () => {
      if (this.registryTimer) clearTimeout(this.registryTimer);
      this.registryTimer = setTimeout(tick, this.deps.config.nodes.registry_heartbeat_ms);
      if (typeof this.registryTimer === "object" && "unref" in this.registryTimer) this.registryTimer.unref();
    };
    this.arm = arm;
    arm();
  }

  private arm: () => void = () => undefined;

  private stopRegistryHeartbeat(): void {
    if (this.registryTimer) clearTimeout(this.registryTimer);
    this.registryTimer = undefined;
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.account.stop();
    this.clearTimers();
    this.settled();
    this.stopMembershipClock();
    this.stopRegistryHeartbeat();
    for (const off of this.offArbiter) off();
    this.offArbiter = [];
    for (const off of this.offBus) off();
    this.offBus = [];
    if (this.role.role === "primary") this.inbound.leaveAll("stopping");
    else this.outbound.leave("stopping");
    this.inbound.closeAll();
    this.replicator.stop();
    this.replica?.dispose();
    this.discovery?.close();
    this.discovery = undefined;
    if (this.role.state !== "stopped") this.role.go("stopped");
  }

  private clearTimers(): void {
    for (const t of [this.beaconTimer, this.queryTimer]) if (t) clearTimeout(t);
    this.beaconTimer = this.queryTimer = undefined;
    this.seeker.clearTimer();
  }

  private announce(): void {
    this.deps.bus.emit("node.state", this.self());
  }

  /** Closes this node's own clients so they reconnect into the new mode; `after` the current request is answered, when one caused it. */
  private closeOwnClients(reason: string, after = false): void {
    const close = () => {
      const n = this.deps.clients.closeOn(CLOSE_ROLE_CHANGED, reason, ["loopback", "controller", "cloud", "p2p"]);
      if (n > 0) this.log.info("clients closed to reconnect", { reason, count: n });
    };
    if (!after) {
      close();
      return;
    }
    const t = setTimeout(close, 0);
    if (typeof t === "object" && "unref" in t) t.unref();
  }

  // --- primary --------------------------------------------------------------------------------------

  private becomePrimary(opts: { initial: boolean }): void {
    if (!this.membership) this.foundCluster();
    else this.deps.grants.setCluster(this.membership.cluster);
    if (this.role.state !== "primary") this.role.go("primary");
    this.keepChosen(this.deps.identity.id);
    // the primary is this node: a row that still says another one is from before
    this.registry.demoteOthers();
    this.replicator.start();
    this.startBeacon();
    // granted by the registry (the claim came through it): the lease is renewed from now on; a primary apart from the account's machines holds none
    if (this.arbiterActive() && !this.apartFromAccount) {
      this.startRegistryHeartbeat();
      void this.ensureRelayToken();
    }
    this.deps.store.meta.set("epoch", String(this.role.epoch));
    this.log.info("primary", { epoch: this.role.epoch, initial: opts.initial, endpoints: this.selfEndpoints() });
    this.deps.onRole?.(true);
    if (!opts.initial) this.announce();
    // the role settled: a join of the account's machines that waited on it goes now
    this.account.kick();
  }

  /**
   * The primary handed the role here by the user's choice (`node.takeover`). With the registry
   * reachable the role is claimed there first, at the epoch the primary handed over; refused,
   * the primary that asked hears `conflict`.
   */
  private async promoteSelf(epoch: number): Promise<void> {
    if (this.role.role === "primary") return;
    if (this.arbiterActive()) {
      const arb = this.arbiter()!;
      let answer: Awaited<ReturnType<Arbiter["claim"]>>;
      try {
        answer = await arb.claim(epoch, this.membership?.cluster);
      } catch (e) {
        throw new RpcError("unavailable", `the registry did not answer the claim: ${e instanceof Error ? e.message : String(e)}`, { provider: "server" });
      }
      if (!answer.granted) {
        this.log.warn("the registry refused the takeover; another node holds the role", { holder: answer.primary, epoch: answer.epoch });
        if (answer.epoch !== undefined) this.role.setEpoch(answer.epoch);
        throw new RpcError("conflict", `the registry holds the primary role at ${answer.primary ?? "another node"}`);
      }
      if (answer.epoch !== undefined) epoch = Math.max(epoch, answer.epoch);
      this.log.info("the registry granted the takeover", { epoch });
    }
    await this.takeRole(epoch, "takeover");
  }

  /**
   * The user chose this machine while it reaches no primary: it takes the role a choice above
   * every one it knows of, its own epoch's and, when the registry can be asked, the holder's
   * there. The old primary, back, hears the later choice and links here.
   */
  private async chooseSelf(): Promise<void> {
    if (this.role.hands) throw new RpcError("denied", "a machine joined as hands is never the primary");
    if (!this.membership || this.role.state === "unlinked") throw new RpcError("conflict", "this machine is in no cluster");
    if (!this.role.is("seeking", "linked")) throw new RpcError("conflict", "the role is changing here already");
    if (this.outbound.linked()) {
      const name = this.outbound.primaryId ? (this.registry.get(this.outbound.primaryId)?.name ?? this.outbound.primaryId) : "the primary";
      throw new RpcError("conflict", `this machine is linked to ${name}: choose it from there`);
    }
    let epoch = this.role.epoch + 1;
    if (this.arbiterActive()) {
      const arb = this.arbiter()!;
      let answer: Awaited<ReturnType<Arbiter["claim"]>>;
      try {
        // a secondary's register names the holder and takes nothing: the choice lands above it
        const holder = await arb.register(this.self(), this.role.epoch, this.membership?.cluster);
        if (holder.epoch !== undefined) epoch = Math.max(epoch, holder.epoch + 1);
        answer = await arb.claim(epoch, this.membership?.cluster);
      } catch (e) {
        throw new RpcError("unavailable", `the registry did not answer: ${e instanceof Error ? e.message : String(e)}`, { provider: "server" });
      }
      if (!answer.granted) throw new RpcError("conflict", `the registry holds the primary role at ${answer.primary ?? "another node"}, chosen later`);
      if (answer.epoch !== undefined) epoch = Math.max(epoch, answer.epoch);
    }
    if (!this.role.is("seeking", "linked") || this.outbound.linked()) throw new RpcError("conflict", "the primary came back while the choice was made: choose it from there");
    this.log.warn("the user chose this machine as the primary", { epoch });
    await this.takeRole(epoch, "chosen");
  }

  /** This node is the primary from here on, at `epoch`: handed over, or chosen while it reached no primary. */
  private async takeRole(epoch: number, cause: "takeover" | "chosen"): Promise<void> {
    this.clearTimers();
    this.seeker.abandon();
    this.seekingSince = undefined;
    this.settled();
    this.role.setEpoch(epoch);
    this.role.go("promoting");
    this.log.warn("promoting to primary", { epoch: this.role.epoch, cause });
    if (cause === "chosen") this.outbound.close("promoting");
    this.replica?.dispose();
    this.replica = undefined;
    this.deps.store.meta.set("epoch", String(this.role.epoch));
    // Tasks parked on asks that were open on the old primary have nothing to wait for here.
    const released = this.deps.tasks.releaseUnknownAsks((id) => this.deps.asks.get(id)?.status === "open");
    if (released > 0) this.log.info("tasks released from asks that went with the old primary", { count: released });
    this.becomePrimary({ initial: false });
    await this.deps.startBrain();
    this.deps.scheduler.start();
    await this.deps.editable.rescan();
    // the client that chose it is answered first
    this.closeOwnClients("promoted to primary", cause === "chosen");
    this.announce();
  }

  /**
   * `node.rename`: the name the user gives a machine. This machine's is kept here; a linked
   * node's is set on it over its link, from the primary, and comes back up as its row.
   */
  async rename(id: string, name: string): Promise<void> {
    if (id === this.deps.identity.id) {
      this.renameSelf(name);
      return;
    }
    if (this.role.role !== "primary") throw new RpcError("unavailable", "another machine is named through the primary, which this machine does not reach now");
    if (!this.inbound.linked(id)) throw this.registry.get(id) ? new RpcError("unavailable", `${this.registry.get(id)!.name} is not connected: name it while it is`) : new RpcError("not_found", `no node ${id}`);
    await this.inbound.forward(id, "node.rename", { id, name });
  }

  /** This machine's name, as the user gave it: kept in the store, over `[node] name` and the host's, and announced. */
  private renameSelf(name: string): void {
    const clean = name.trim();
    if (!clean || clean === this.deps.identity.name) return;
    this.deps.identity.name = clean;
    this.deps.store.meta.set("node_name", clean);
    this.log.info("this machine's name", { name: clean });
    this.announce();
    // the other nodes' copies of the registry follow, so an app that sees one of them alone names this machine right too
    if (this.role.role === "primary") this.inbound.broadcastRegistry();
  }

  /** The node this primary is handing the role to, while the takeover is in flight. */
  private handingOver?: string;

  /**
   * The user makes a machine the primary. On the primary: a linked backup takes the next
   * epoch, then this node steps down to it. On a secondary that reaches no primary: this
   * machine, chosen, takes the role.
   */
  async promote(id: string): Promise<void> {
    if (this.role.role !== "primary") {
      if (id !== this.deps.identity.id) throw new RpcError("conflict", "only the primary hands the role to another machine; a machine that reaches no primary can only be made the primary itself");
      await this.chooseSelf();
      return;
    }
    if (id === this.deps.identity.id) throw new RpcError("invalid", "this node is the primary already");
    const peer = this.inbound.peer(id);
    if (!peer?.open) throw new RpcError("not_found", `node ${id} is not linked`);
    if (!peer.info.backup) throw new RpcError("conflict", `node ${id} is not a backup`);
    const epoch = this.role.epoch + 1;
    // The backup announces its new epoch the moment it has it; that beacon is not a rival, it is the answer on its way.
    this.handingOver = id;
    try {
      await peer.request("node.takeover", { epoch }, { timeoutMs: 30_000 });
    } catch (e) {
      // The answer was lost to the step-down it caused: the role is where the user wanted it.
      if (this.role.role !== "primary") return;
      throw e;
    } finally {
      this.handingOver = undefined;
    }
    await this.stepDown(id, peer.info.endpoints, epoch);
  }

  /** A higher-epoch primary is live, or the user chose another: this node becomes a backup of it; `viaRegistry` when the server named it, so the relay is tried first. */
  private async stepDown(to: string, endpoints: string[], epoch: number, viaRegistry = false): Promise<void> {
    if (this.role.role !== "primary") return;
    this.role.go("stepping_down");
    this.log.warn("stepping down", { to, epoch, endpoints: endpoints.length > 0 ? endpoints : "relay" });
    this.stopBeacon();
    this.stopRegistryHeartbeat();
    this.role.setEpoch(epoch);
    this.deps.store.meta.set("epoch", String(this.role.epoch));
    this.keepChosen(to);
    await this.deps.stopBrain();
    this.deps.scheduler.stop();
    this.replicator.stop();
    this.deps.onRole?.(false);
    await this.deps.editable.rescan();
    this.inbound.leaveAll("stepdown", to);
    this.role.configuredBackup = true;
    this.role.go("seeking");
    this.preferred = endpoints[0];
    this.preferRelay = viaRegistry || endpoints.length === 0;
    for (const e of endpoints) this.heard.unshift({ endpoint: e, nodeId: to, epoch, heardAt: this.now() });
    this.closeOwnClients("stepped down", true);
    this.announce();
    this.startSeeking();
  }

  // --- secondary ------------------------------------------------------------------------------------

  private startSeeking(): void {
    if (this.stopped) return;
    if (this.role.state !== "seeking") this.role.go("seeking");
    // the moment this node's own clients' hellos wait for the link, from the first try
    this.seekingSince ??= this.now();
    this.startQueries();
    this.kickSeek();
  }

  /** Runs one round of attempts now, then again after the backoff while still seeking. */
  private kickSeek(): void {
    this.seeker.kick();
  }

  /** The LAN endpoints to try, in order. */
  private endpointCandidates(): string[] {
    return endpointCandidates(this.candidateSources());
  }

  private candidateSources(): CandidateSources {
    return {
      ...(this.preferred !== undefined ? { preferred: this.preferred } : {}),
      ...(this.deps.config.nodes.primary !== undefined ? { configured: this.deps.config.nodes.primary } : {}),
      membership: this.membership?.endpoints ?? [],
      heard: this.heard,
      registryPrimary: this.registry.primary()?.endpoints ?? [],
      registryBackups: this.registry.backups().map((b) => b.endpoints),
      self: this.selfEndpoints(),
    };
  }

  /**
   * Every way to the primary, in order: the LAN endpoints, then the relay when this node's
   * grant has a relay token (the server sends it to whichever node holds the role); the
   * relay first after a step-down to a node with no endpoint.
   */
  private candidates(): LinkTarget[] {
    const m = this.membership;
    const relay = m?.relay;
    const target: LinkTarget | undefined =
      m && relay && this.deps.config.nodes.relay
        ? { kind: "relay", open: () => openRelayLink({ url: relay.url, token: relay.token, peer: m.grant, psk: pskFromHex(m.key), kind: "node", timeoutMs: this.deps.config.nodes.hello_timeout_ms }) }
        : undefined;
    return linkCandidates({ ...this.candidateSources(), ...(target ? { relay: target, relayFirst: this.preferRelay } : {}) });
  }

  /**
   * A round found no primary. The registry, when it can be asked, names the holder to try
   * next (a register at this node's role takes nothing); the network is asked again. Nothing
   * here takes the role: only the user does.
   */
  private async missed(): Promise<boolean> {
    if (this.arbiterActive()) {
      try {
        const answer = await this.arbiter()!.register(this.self(), this.role.epoch, this.membership?.cluster);
        this.account.hear(answer);
        if (this.role.state !== "seeking" || this.stopped) return true;
        if (answer.primary && answer.primary !== this.deps.identity.id && !this.stranger(answer)) this.aimAt(answer.primary, answer.epoch);
      } catch (e) {
        this.log.debug("registry register after a fruitless seek failed", { error: e instanceof Error ? e.message : String(e) });
      }
    }
    this.query();
    return false;
  }

  private onLinked(primary: string, epoch: number, _via: Via): void {
    this.clearTimers();
    this.role.setEpoch(epoch);
    this.deps.store.meta.set("epoch", String(this.role.epoch));
    const row = this.registry.get(primary);
    if (row) this.deps.store.meta.set("last_primary", JSON.stringify({ id: primary, epoch, endpoints: row.endpoints }));
    this.keepChosen(primary);
    this.seekingSince = undefined;
    this.settled();
    if (this.role.state !== "linked") this.role.go("linked");
    if (this.role.backup) {
      this.replica = new Replica({
        store: this.deps.store,
        paths: this.deps.paths,
        selfNode: this.deps.identity.id,
        rescan: () => this.deps.editable.rescan(),
        fetchSnapshot: () => this.outbound.fetchSnapshot(),
        ...(this.deps.onGrantsChanged ? { onGrantsChanged: this.deps.onGrantsChanged } : {}),
        log: this.log.child("replica"),
      });
      void this.replica.sync().catch((e: unknown) => this.log.warn("replica snapshot failed", { error: e instanceof Error ? e.message : String(e) }));
    }
    // This node's own clients reconnect, to be relayed to the primary from now on.
    this.closeOwnClients("linked to the primary");
    this.announce();
  }

  /** The link to the primary went: this node seeks it again, and its own clients' hellos wait a moment for it. */
  private onLost(reason: string): void {
    if (this.stopped || this.role.role === "primary") return;
    const primary = this.outbound.primaryId ?? this.registry.primary()?.id;
    if (primary) this.registry.markOffline(primary);
    this.replica?.dispose();
    this.replica = undefined;
    if (this.role.state === "linked") {
      this.log.warn("link to the primary lost; seeking it again", { primary, reason });
      this.seekingSince = undefined;
      this.startSeeking();
    }
    this.announce();
  }

  /** The primary said it is going: to `primary` if it named one, else whoever answers. */
  private onPrimaryLeaving(reason: LinkLeaveReason, primary?: string): void {
    if (reason === "revoked") {
      this.forget("the primary ended this node's grant");
      this.account.keepApart("removed by its primary");
      return;
    }
    if (reason === "stepdown" && primary === this.deps.identity.id) return;
    if (primary) {
      this.preferred = this.registry.endpointsOf(primary)[0];
      this.role.configuredBackup = this.role.backup;
    }
  }

  /** A primary announced itself: by beacon, by an answer, or by a probe. */
  private heardPrimary(c: Candidate): void {
    if (c.nodeId === this.deps.identity.id) return;
    this.heard = [c, ...this.heard.filter((h) => h.endpoint !== c.endpoint)].slice(0, 8);
    const mine = this.role.epoch;
    switch (this.role.state) {
      case "claiming": {
        const theirs = c.epoch ?? 0;
        const yields = theirs > mine || (theirs === mine && c.nodeId !== undefined && c.nodeId < this.deps.identity.id);
        if (!yields) return;
        this.log.warn("a live primary answered; this node joins it as a backup", { endpoint: c.endpoint, node: c.nodeId, epoch: theirs, mine });
        this.role.configuredBackup = true;
        this.preferred = c.endpoint;
        this.role.go("seeking");
        this.startSeeking();
        return;
      }
      case "primary": {
        if (c.nodeId === this.handingOver) return;
        if ((c.epoch ?? 0) <= mine || !c.nodeId) return;
        // A later choice of the user's moves the role; an older node that gave itself a higher epoch while it was cut off does not.
        if (!c.chosen) {
          this.log.warn("a primary of a higher epoch the user did not choose is live; this node keeps the role", { endpoint: c.endpoint, node: c.nodeId, epoch: c.epoch, mine });
          return;
        }
        this.log.warn("the user chose another primary later; stepping down to it", { endpoint: c.endpoint, node: c.nodeId, epoch: c.epoch });
        void this.stepDown(c.nodeId, [c.endpoint], c.epoch!);
        return;
      }
      case "seeking": {
        if (!this.seeker.seeking) {
          this.preferred = c.endpoint;
          this.kickSeek();
        }
        return;
      }
      default:
        return;
    }
  }

  // --- membership --------------------------------------------------------------------------------

  private confined?: { key: string; value: Confinement };

  /**
   * The folders this node shares with its primary: the join's, or `[node.scope]`'s
   * workspaces; none on a primary, or when the owner named none. Resolved once per list.
   */
  confinement(): Confinement | undefined {
    if (this.role.role === "primary" || !this.membership) return undefined;
    const scope = this.deps.config.node.scope;
    const paths = this.membership.paths ?? (scope.kind === "workspaces" ? scope.paths : undefined);
    if (!paths || paths.length === 0) return undefined;
    const key = JSON.stringify(paths);
    if (this.confined?.key !== key) this.confined = { key, value: new Confinement(paths) };
    return this.confined.value;
  }

  /**
   * Whether the owner let this node's primary work here without asking, at the join: what the
   * class default would ask of it is allowed, and the folder trust dialog of a session it starts
   * is answered here. A membership from before the question was asked trusts its primary, as
   * the default answer does; a node with no membership, or the primary itself, trusts none.
   */
  trustsPrimary(): boolean {
    return this.membership !== undefined && this.membership.askPrimary !== true;
  }

  /** This node's membership as the status line and the tests read it: no key. */
  member(): { grant: string; cluster: string; role: GrantRole; via: "self" | "join"; primary?: { id: string; name: string }; expiresAt?: number } | undefined {
    const m = this.membership;
    if (!m) return undefined;
    return { grant: m.grant, cluster: m.cluster, role: m.role, via: m.via, ...(m.primary ? { primary: m.primary } : {}), ...(m.expiresAt !== undefined ? { expiresAt: m.expiresAt } : {}) };
  }

  /**
   * The key a link naming `grant` is sealed with, when the grant may link here now: a node
   * grant that was redeemed, has not ended and is bound to a node other than this one; or,
   * for `enroll`, a node grant whose invite is still open, keyed from the invite's secret.
   */
  private credential(id: string, kind: SealedKind): LinkCredential | undefined {
    const grants = this.deps.grants;
    if (kind === "enroll") {
      const row = grants.pending(id);
      if (!row?.invite || row.kind !== "node") return undefined;
      return { grant: row, kind, psk: pskFromHex(row.invite.secretHash) };
    }
    const row = grants.get(id);
    if (!row || row.kind !== "node" || grants.status(row) !== "active" || grants.expired(row) || !row.key || !row.node) return undefined;
    if (row.node === this.deps.identity.id) return undefined;
    return { grant: row, kind, psk: pskFromHex(row.key) };
  }

  /**
   * A node link the server relays here: a grant's own peer, or an invite's throwaway peer,
   * which is sealed as an enrollment. Taken while this node is the primary alone.
   */
  relayedLink(peer: string): NodeTunnel {
    if (this.stopped || this.role.role !== "primary" || !this.membership) throw new RpcError("denied", "this node is not the primary");
    let cred = this.credential(peer, "node");
    if (!cred) {
      const invite = this.deps.grants.byInvitePeer(peer);
      if (invite) cred = this.credential(invite.id, "enroll");
    }
    if (!cred) throw new RpcError("denied", "no grant of this node may link as that peer");
    const c = cred;
    return { kind: c.kind, psk: c.psk, accept: (sock) => this.inbound.acceptSealed(c, sock) };
  }

  /** This node starts a cluster of its own: its id, a full grant for itself, and the file that keeps them. */
  private foundCluster(): void {
    const grants = this.deps.grants;
    const cluster = grants.cluster(true)!;
    const self = grants.ensureSelf(this.deps.identity.id, this.deps.identity.name);
    const file: LinkFile = { v: 1, grant: self.id, key: self.key!, cluster, role: "full", via: "self" };
    writeLinkFile(this.deps.paths.linkFile, file);
    this.membership = file;
    this.log.info("a cluster of its own", { cluster, grant: self.id });
  }

  /** How long a link's handshake may take, the enrollment's too. */
  private get helloTimeoutMs(): number {
    return this.deps.config.nodes.hello_timeout_ms;
  }

  /**
   * Mints a node invite: a pending grant and the text that redeems it, naming this node's LAN
   * listener and, when the server can grant one, a throwaway relay peer. The primary alone.
   */
  async invite(opts: { name: string; role: GrantRole; expiresIn?: number; inviteExpiresIn?: number; endsBy?: number; forNode?: string }): Promise<{ grant: Grant; invite: InviteOffer }> {
    if (this.role.role !== "primary" || !this.membership) throw new RpcError("conflict", "only the primary invites a node");
    const now = this.now();
    const inviteExpiresAt = now + (opts.inviteExpiresIn ?? DEFAULT_INVITE_MS);
    // `endsBy` is the end of the grant of the client that asked: the node's grant ends no later
    const asked = opts.expiresIn !== undefined ? now + opts.expiresIn : undefined;
    const expiresAt = opts.endsBy !== undefined ? Math.min(asked ?? Infinity, opts.endsBy) : asked;
    const port = this.deps.lanPort();
    const spki = this.deps.lanSpki?.();
    const ips = this.deps.lanIps();
    const hosts = [...ips.filter((ip) => ip !== "127.0.0.1"), ...ips.filter((ip) => ip === "127.0.0.1")];
    const lan = port !== undefined && spki !== undefined && hosts.length > 0 ? { hosts, port, spki } : undefined;
    let relay: InviteBody["relay"];
    if (this.deps.relayGrant && this.deps.config.nodes.relay) {
      const peer = newId("grant", now);
      try {
        const r = await this.deps.relayGrant(peer, { kind: "node", name: `invite for ${opts.name}`, expiresAt: inviteExpiresAt });
        relay = { url: r.url, peer, token: r.token };
      } catch (e) {
        this.log.debug("no relay for the invite", { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (!lan && !relay) throw new RpcError("unavailable", "no way in for a new node: turn on [nodes] accept for the LAN listener, or sign in for the relay");
    const { row, secret } = this.deps.grants.mint({ kind: "node", name: opts.name, access: FULL, role: opts.role, ...(expiresAt !== undefined ? { expiresAt } : {}), inviteExpiresAt, ...(relay ? { invitePeer: relay.peer } : {}), ...(opts.forNode !== undefined ? { forNode: opts.forNode } : {}) });
    const body: InviteBody = { v: 1, kind: "node", grant: row.id, secret, expiresAt: inviteExpiresAt, node: { id: this.deps.identity.id, name: this.deps.identity.name }, ...(lan ? { lan } : {}), ...(relay ? { relay } : {}) };
    this.log.info("node invited", { grant: row.id, name: opts.name, role: opts.role, lan: lan !== undefined, relay: relay !== undefined, inviteExpiresAt, ...(expiresAt !== undefined ? { expiresAt } : {}) });
    return { grant: this.deps.grants.entity(row), invite: { text: inviteText(body), link: inviteLink(body), expiresAt: inviteExpiresAt } };
  }

  /** `node.enroll`, the primary's side: the grant bound, its key, the cluster, and the ways back here. */
  private async enroll(grant: GrantRow, node: { id: string; name: string }, account?: string): Promise<EnrollResult> {
    const m = this.membership;
    if (this.role.role !== "primary" || !m) throw new RpcError("conflict", "only the primary redeems an invite");
    // A machine signed in to this account could take the role at the server's registry: it is no guest.
    const own = this.deps.account?.();
    if (grant.role === "hands" && own !== undefined && account === own) throw new RpcError("denied", "a machine signed in to this node's own account joins as a full node, not hands");
    // Checked and spent in one step, with nothing awaited between: a second redemption finds it gone.
    const { row, key } = this.deps.grants.enrollNode(grant.id, node.id, this.deps.identity.id);
    let relay: EnrollResult["relay"];
    if (this.deps.relayGrant && this.deps.config.nodes.relay) {
      try {
        relay = await this.deps.relayGrant(row.id, { kind: "node", name: row.name, ...(row.expiresAt !== undefined ? { expiresAt: row.expiresAt } : {}) });
        this.deps.grants.setRelay(row.id, true);
      } catch (e) {
        this.log.debug("no relay for the enrolled node", { grant: row.id, error: e instanceof Error ? e.message : String(e) });
      }
    }
    const endpoints = this.selfEndpoints();
    const spki = this.deps.lanSpki?.();
    return {
      grant: row.id,
      key,
      cluster: m.cluster,
      primary: { id: this.deps.identity.id, name: this.deps.identity.name },
      role: row.role ?? "full",
      ...(row.name !== UNNAMED_NODE ? { name: row.name } : {}),
      ...(row.expiresAt !== undefined ? { expiresAt: row.expiresAt } : {}),
      ...(endpoints.length > 0 && spki !== undefined ? { lan: { endpoints, spki } } : {}),
      ...(relay ? { relay } : {}),
    };
  }

  /**
   * A signed-in node whose grant holds no relay token asks its own account for one: the
   * cluster's first primary, whose grant was never enrolled, and a node that joined while
   * the primary could not grant it. The server sends the grant's tunnels to whichever node
   * holds the role on the account, which only a node of this cluster can answer.
   */
  private async ensureRelayToken(): Promise<void> {
    const m = this.membership;
    if (!m || m.relay || !this.deps.relayGrant || !this.deps.config.nodes.relay) return;
    try {
      const relay = await this.deps.relayGrant(m.grant, { kind: "node", name: this.deps.identity.name, ...(m.expiresAt !== undefined ? { expiresAt: m.expiresAt } : {}) });
      const now = this.membership;
      if (!now || now.grant !== m.grant || now.relay) return;
      this.membership = { ...now, relay };
      writeLinkFile(this.deps.paths.linkFile, this.membership);
      this.membershipChanged();
      this.log.info("a relay token for this node's grant", { grant: m.grant });
    } catch (e) {
      this.log.debug("no relay token for this node's grant", { grant: m.grant, error: e instanceof Error ? e.message : String(e) });
    }
  }

  /** An invite's link closed: once redeemed, its throwaway relay peer is let go. */
  private onEnrollClosed(grant: GrantRow): void {
    const peer = grant.invite?.peer;
    if (!peer || this.deps.grants.pending(grant.id)) return;
    void this.deps.revokeRelay?.(peer);
  }

  /** Alone in a cluster of its own: no node linked, and no node grant, redeemed or open, but its own. */
  private aloneHere(): boolean {
    const m = this.membership;
    return m !== undefined && m.via === "self" && this.inbound.linkedIds().length === 0 && this.deps.grants.rows().every((r) => r.kind !== "node" || r.node === this.deps.identity.id);
  }

  /** Whether this node may join a cluster now: in none, or alone in one of its own. */
  private mayJoin(): void {
    if (this.stopped) throw new RpcError("unavailable", "this node is stopping");
    const m = this.membership;
    if (!m) return;
    if (this.aloneHere()) return;
    throw new RpcError("conflict", m.via === "self" ? "this node is the primary of a cluster with other nodes, or open invites, in it" : "this node is in a cluster already: leave it first");
  }

  /**
   * A registry answer names the account's machines as another cluster than this node's: its
   * holder is no primary of ours, to step down to or to seek. From an older server, which
   * names no cluster, a holder this node never heard of is one, for a node alone in a cluster
   * of its own.
   */
  private stranger(a: HolderAnswer): boolean {
    if (a.cluster !== undefined) return a.cluster !== this.membership?.cluster;
    const holder = a.primary;
    if (holder === undefined || holder === this.deps.identity.id || this.registry.get(holder) !== undefined || holder === this.membership?.primary?.id) return false;
    return this.aloneHere();
  }

  /**
   * Redeems a node invite and joins the primary that minted it. A node alone in a cluster of
   * its own gives that cluster up first (the role, if it held it); `paths`, `answerHere` and
   * `askPrimary` are kept for what the primary may reach here and whether it asks first.
   */
  async join(text: string, opts: JoinOpts = {}): Promise<{ primary: { id: string; name: string }; role: GrantRole }> {
    const body = this.parseInviteText(text);
    const paths = this.joinChecks(body, opts);
    this.joining = true;
    try {
      const answer = await this.redeem(body);
      return await this.adopt(answer, paths, opts);
    } finally {
      this.joining = false;
    }
  }

  private parseInviteText(text: string): InviteBody {
    try {
      return parseInvite(text);
    } catch (e) {
      throw new RpcError("invalid", e instanceof Error ? e.message : String(e));
    }
  }

  /** What a join checks before anything is redeemed; the folders it shares, resolved. A move (`moving`) is not alone, and joins anyway. */
  private joinChecks(body: InviteBody, opts: JoinOpts): string[] {
    if (opts.moving) {
      if (this.stopped) throw new RpcError("unavailable", "this node is stopping");
    } else this.mayJoin();
    if (this.joining) throw new RpcError("conflict", "a join is in flight");
    if (this.deps.guests?.()?.knows(body.node.id)) throw new RpcError("conflict", "that invite is from a cluster a workspace node here is in: the machine joins a cluster of its own");
    // The folders to share must be there, and absolute, before anything is redeemed.
    const paths = (opts.paths ?? []).map((p) => resolvePath(p));
    for (const p of paths) {
      if (!existsSync(p) || !statSync(p).isDirectory()) throw new RpcError("invalid", `no folder ${p} to share`);
    }
    return paths;
  }

  private redeem(body: InviteBody): ReturnType<typeof redeemNodeInvite> {
    const account = this.deps.account?.();
    return redeemNodeInvite(body, { id: this.deps.identity.id, name: this.deps.identity.name }, { timeoutMs: this.helloTimeoutMs, log: this.log.child("enroll"), now: this.now(), ...(account !== undefined ? { account } : {}) });
  }

  /** The invite was redeemed: this node gives up what it was in and is the new primary's, from here on. */
  private async adopt(answer: Awaited<ReturnType<typeof redeemNodeInvite>>, paths: string[], opts: JoinOpts): Promise<{ primary: { id: string; name: string }; role: GrantRole }> {
    {
      if (!opts.moving) this.mayJoin();
      if (this.deps.guests?.()?.clusters().includes(answer.cluster)) throw new RpcError("conflict", "a workspace node here is in that cluster: the machine joins a cluster of its own");
      if (this.role.role === "primary") await this.abdicate("joined another primary");
      else if (opts.moving) this.dropOldLink();
      this.apartFromAccount = false;
      // what this node knew of its old cluster's machines is theirs no more
      if (opts.moving) for (const r of this.registry.peers()) this.registry.forget(r.id);
      this.deps.grants.forgetCluster();
      const file: LinkFile = {
        v: 1,
        grant: answer.grant,
        key: answer.key,
        cluster: answer.cluster,
        role: answer.role,
        via: "join",
        primary: answer.primary,
        ...(answer.lan ? { endpoints: answer.lan.endpoints } : {}),
        ...(answer.relay ? { relay: answer.relay } : {}),
        ...(answer.expiresAt !== undefined ? { expiresAt: answer.expiresAt } : {}),
        ...(paths.length > 0 ? { paths } : {}),
        ...(opts.answerHere ? { answerHere: true } : {}),
        ...(opts.askPrimary ? { askPrimary: true } : {}),
      };
      writeLinkFile(this.deps.paths.linkFile, file);
      this.membership = file;
      this.membershipChanged();
      this.role.hands = file.role === "hands";
      // the name the user gave this machine in the invite is its name, unless the user named it here already
      if (answer.name && this.deps.store.meta.get("node_name") === undefined && this.deps.config.node.name === undefined) this.renameSelf(answer.name);
      this.keepChosen(answer.primary.id);
      // the folders shared are this node's workspaces, so the primary has somewhere to start a session
      if (paths.length > 0) this.deps.workspaces.fromScope({ kind: "workspaces", paths });
      this.log.info("joined a cluster", { primary: answer.primary.id, name: answer.primary.name, grant: answer.grant, role: answer.role, via: answer.via, relay: answer.relay !== undefined });
      if (this.deps.config.nodes.discovery && !this.discovery) await this.openDiscovery();
      if (!this.role.hands) this.watchArbiter();
      this.armMembershipClock();
      // `[nodes] primary` still comes first; the endpoints the enrollment gave follow it.
      this.preferRelay = file.endpoints === undefined && file.relay !== undefined;
      this.seeker.resetBackoff();
      this.startSeeking();
      this.announce();
      // the server's row of this node follows the join: its cluster is the new one from now on
      void this.registerCluster();
      return { primary: answer.primary, role: answer.role };
    }
  }

  /** Tells the registry, when it can be asked, which cluster this node is in now. */
  private async registerCluster(): Promise<void> {
    const arb = this.arbiter();
    if (!arb || this.stopped || !this.arbiterActive()) return;
    try {
      this.account.hear(await arb.register(this.self(), this.role.epoch, this.membership?.cluster));
    } catch (e) {
      this.log.debug("registry register after a join failed", { error: e instanceof Error ? e.message : String(e) });
    }
  }

  /** A secondary moving into the account's machines: the old link, the seek and the replica go, and the old primary hears this node left for good. */
  private dropOldLink(): void {
    this.clearTimers();
    this.seeker.abandon();
    this.seekingSince = undefined;
    this.settled();
    if (this.outbound.linked()) this.outbound.leave("left");
    this.replica?.dispose();
    this.replica = undefined;
  }

  // --- the account's machines ------------------------------------------------------------------

  /** What this node is, for joining the account's machines. */
  private accountStance(): Stance {
    if (this.role.hands) return { kind: "hands" };
    if (this.joining || this.stopped || this.role.is("claiming", "promoting", "stepping_down")) return { kind: "busy" };
    // alone in a cluster of its own whatever its role: a machine an older daemon left seeking the
    // account's primary, which never gave it a grant, is one, and joins as any machine alone does
    if (!this.membership || this.aloneHere()) return { kind: "alone" };
    if (this.role.role !== "primary") return { kind: "follows" };
    const me = this.deps.identity.id;
    const members: Member[] = [];
    for (const row of this.deps.grants.rows()) {
      if (row.kind !== "node" || !row.node || row.node === me || this.deps.grants.status(row) !== "active") continue;
      members.push({ node: row.node, name: this.registry.get(row.node)?.name ?? row.name, role: row.role ?? "full", linked: this.inbound.linked(row.node) });
    }
    return members.length === 0 ? { kind: "alone" } : { kind: "leads", members };
  }

  /**
   * Joins the account's machines with the invite the server handed over. A primary saves what
   * it had first; one that led others lets their relay tokens go, since what it held of them is
   * forgotten; a secondary keeps what it shares and how it asks.
   */
  private async accountJoinSelf(invite: string, how: "alone" | "leads" | "follows"): Promise<Joined> {
    const m = this.membership;
    // what the machine had is its own when it is a primary, or founded its cluster and was left seeking another
    const saved = this.role.role === "primary" || m?.via === "self" ? this.saveBeforeJoin() : undefined;
    if (how === "leads") this.letMembersGo();
    const keep: JoinOpts = how === "follows" && m ? { ...(m.paths ? { paths: m.paths } : {}), ...(m.answerHere ? { answerHere: true } : {}), ...(m.askPrimary ? { askPrimary: true } : {}) } : {};
    // a machine that is not the primary of what it is in lets its old seek and link go as it joins
    const moving = how !== "alone" || (m !== undefined && this.role.role !== "primary");
    const r = await this.join(invite, { ...keep, ...(moving ? { moving: true } : {}) });
    return { primary: r.primary, ...(saved ? { saved } : {}) };
  }

  /** The machines this primary led, as it moves: their relay tokens and its open invites' peers go; no one is told, the moved ones have left already. */
  private letMembersGo(): void {
    for (const row of this.deps.grants.rows()) {
      if (row.kind !== "node" || row.node === this.deps.identity.id) continue;
      if (row.relay) void this.deps.revokeRelay?.(row.id);
      if (row.invite?.peer) void this.deps.revokeRelay?.(row.invite.peer);
    }
  }

  /**
   * What this machine had as a primary, kept before the account's replaces it: its threads and
   * messages, tasks, workspaces, its state and its editable files, as a replica snapshot would
   * carry them, without the cluster's grants and keys. `data/before-join/<time>.json`, readable
   * by its owner alone.
   */
  private saveBeforeJoin(): string | undefined {
    try {
      const dir = joinPath(this.deps.paths.data, "before-join");
      mkdirSync(dir, { recursive: true });
      const at = this.now();
      const file = joinPath(dir, `${new Date(at).toISOString().replace(/[:.]/g, "-")}.json`);
      const copy = {
        v: 1,
        at,
        node: { id: this.deps.identity.id, name: this.deps.identity.name },
        cluster: this.membership?.cluster ?? null,
        tables: this.deps.store.replicaSnapshot([...EXCLUDED_KV_NS, GRANTS_NS, CLUSTER_NS]),
        files: editableFiles(this.deps.paths),
      };
      writeFileSync(file, JSON.stringify(copy), { mode: 0o600 });
      this.log.info("what this machine had is saved before it joins the account's machines", { file, threads: copy.tables.threads.length, messages: copy.tables.messages.length, tasks: copy.tables.tasks.length, files: copy.files.length });
      return file;
    } catch (e) {
      this.log.warn("what this machine had could not be saved before the join", { error: e instanceof Error ? e.message : String(e) });
      return undefined;
    }
  }

  /**
   * The server's `account.invite`: a machine signed in to this account (`by`, for itself or a
   * machine it leads) asks to join. The account's primary invites it, for that machine alone and
   * for a few minutes, with no one asked: the account is the trust, as for a phone signing in.
   * A grant this node still holds for that machine is stale (it is in another cluster now) and
   * goes first.
   */
  private async accountInvite(ask: InviteAsk): Promise<string> {
    const name = this.deps.identity.name;
    if (!this.deps.config.nodes.account_join) throw new RpcError("denied", `${name} lets no machine in through the account: [nodes] account_join is off there`);
    if (this.role.role !== "primary" || !this.membership) throw new RpcError("unavailable", `${name} is not the primary now`);
    if (this.role.hands) throw new RpcError("denied", "a machine joined as hands lets no one in");
    if (ask.node.id === this.deps.identity.id) throw new RpcError("conflict", "this machine does not join itself");
    const bound = this.deps.grants.forNode(ask.node.id);
    if (bound) {
      this.log.info("a machine of the account asks to join again; its old grant goes", { node: ask.node.id, grant: bound.id });
      await this.revoke(bound.id);
    }
    const { invite } = await this.invite({ name: ask.node.name, role: ask.role, inviteExpiresIn: ACCOUNT_INVITE_MS, forNode: ask.node.id });
    this.log.info("a machine of the account asked to join; invited", { node: ask.node.id, name: ask.node.name, role: ask.role, by: ask.by });
    return invite.text;
  }

  /**
   * `node.move` from this node's primary: its cluster moves into the account's machines, and
   * this is this node's invite there. Answered once it is redeemed; the old link goes after the
   * answer has left, and this node seeks its new primary, keeping what it shares.
   */
  private async onMove(text: string): Promise<void> {
    const m = this.membership;
    if (this.role.role === "primary" || !m) throw new RpcError("conflict", "only a secondary is moved");
    const body = this.parseInviteText(text);
    const keep: JoinOpts = { ...(m.paths ? { paths: m.paths } : {}), ...(m.answerHere ? { answerHere: true } : {}), ...(m.askPrimary ? { askPrimary: true } : {}), moving: true };
    const paths = this.joinChecks(body, keep);
    this.joining = true;
    let answer: Awaited<ReturnType<typeof redeemNodeInvite>>;
    try {
      answer = await this.redeem(body);
    } catch (e) {
      this.joining = false;
      throw e;
    }
    this.log.info("moved into the account's machines by this node's primary", { primary: answer.primary.id, name: answer.primary.name });
    const t = setTimeout(() => {
      void this.adopt(answer, paths, keep)
        .then((r) => this.account.moved(r.primary))
        .catch((e: unknown) => this.log.warn("the move into the account's machines failed after the invite was spent", { error: e instanceof Error ? e.message : String(e) }))
        .finally(() => {
          this.joining = false;
        });
    }, 0);
    if (typeof t === "object" && "unref" in t) t.unref();
  }

  /** `node.accountJoin`: this machine joins the account's machines now, on its own word, the server asked afresh where they are. */
  async accountJoinNow(): Promise<void> {
    if (this.role.hands) throw new RpcError("denied", "a machine joined as hands joins nothing on its own");
    this.watchArbiter();
    const arb = this.arbiter();
    if (arb && this.arbiterActive()) {
      try {
        this.account.hear(await arb.register(this.self(), this.role.epoch, this.membership?.cluster));
      } catch (e) {
        this.log.debug("registry register before joining the account's machines failed", { error: e instanceof Error ? e.message : String(e) });
      }
    }
    await this.account.joinNow();
  }

  /** A primary alone in its cluster gives the role up to join another: the brain and the scheduler stop, its clients reconnect. */
  private async abdicate(reason: string): Promise<void> {
    this.role.go("stepping_down");
    this.log.info("giving up the primary role", { reason });
    this.stopBeacon();
    this.stopRegistryHeartbeat();
    // The registry's signals were this cluster's: a node joining as hands must not hear them.
    for (const off of this.offArbiter) off();
    this.offArbiter = [];
    await this.deps.stopBrain();
    this.deps.scheduler.stop();
    this.replicator.stop();
    this.deps.onRole?.(false);
    await this.deps.editable.rescan();
    this.inbound.leaveAll("stopping");
    this.closeOwnClients(reason, true);
  }

  /**
   * Ends a node grant, revoked by the user or run out: the node hears it inside its link and
   * the link closes, the grant's relay peers go, and the node, if one was bound, is forgotten
   * here. A pending grant's invite is dead with it. A full node that took the replica took
   * every other node's key with it: the others are re-keyed.
   */
  async revoke(id: string, why: "revoked" | "expired" | "invite expired" = "revoked"): Promise<void> {
    const row = this.deps.grants.get(id);
    if (!row || row.kind !== "node") throw new RpcError("not_found", `no node grant ${id}`);
    if (row.node === this.deps.identity.id) throw new RpcError("conflict", "this node's own grant is not revoked");
    if (this.role.role !== "primary") throw new RpcError("conflict", "only the primary revokes a node's grant");
    this.deps.grants.revoke(id);
    const told = row.node ? this.inbound.revoked(row.node) : Promise.resolve();
    // The relay token goes once the node was told inside its link, or the server would cut the
    // link first and the node, never hearing why, would keep knocking; a node that never hears
    // does not hold the revoke up for long.
    if (row.relay) void Promise.race([told, Bun.sleep(REVOKE_TOLD_MS)]).then(() => this.deps.revokeRelay?.(id));
    if (row.invite?.peer) void this.deps.revokeRelay?.(row.invite.peer);
    this.log.info("node grant ended", { grant: id, name: row.name, node: row.node, why, pending: row.invite !== undefined });
    if (row.replica && row.role !== "hands") await this.rekeyAll(id);
  }

  /** A node left the cluster over its own link: its grant is given up, as a revoke would, and it is forgotten. */
  private onLeft(node: string, grant: string): void {
    const row = this.deps.grants.get(grant);
    if (!row || row.kind !== "node" || row.node !== node || this.role.role !== "primary") return;
    this.deps.grants.revoke(grant);
    this.inbound.revoked(node);
    if (row.relay) void this.deps.revokeRelay?.(grant);
    this.log.info("node left the cluster; its grant is gone", { grant, name: row.name, node });
    if (row.replica && row.role !== "hands") void this.rekeyAll(grant);
  }

  /**
   * A node that held the replica is gone, and every key in it with it: every other node grant
   * gets a new one. A linked node is handed its key inside its live link first; one that is
   * not linked, or does not take it, is marked to be invited again. This node's own grant
   * changes here and in its file.
   */
  private async rekeyAll(gone: string): Promise<void> {
    const grants = this.deps.grants;
    let handed = 0;
    let reinvite = 0;
    for (const row of grants.rows()) {
      if (row.kind !== "node" || row.id === gone || grants.status(row) !== "active" || !row.node) continue;
      if (row.node === this.deps.identity.id) {
        const key = grants.rekey(row.id);
        if (key && this.membership?.grant === row.id) {
          this.membership = { ...this.membership, key };
          writeLinkFile(this.deps.paths.linkFile, this.membership);
          this.membershipChanged();
        }
        continue;
      }
      const key = freshSecret();
      if (await this.inbound.rekey(row.node, key, this.helloTimeoutMs)) {
        grants.rekey(row.id, key);
        handed++;
      } else {
        grants.markReinvite(row.id);
        reinvite++;
      }
    }
    this.log.warn("node grants re-keyed after a node that held the replica went", { gone, handed, reinvite });
  }

  /** The primary handed this node's grant a new key, inside the link: every link after this one is keyed from it. */
  private onRekey(key: string): void {
    const m = this.membership;
    if (!m) return;
    this.membership = { ...m, key };
    writeLinkFile(this.deps.paths.linkFile, this.membership);
    this.membershipChanged();
    this.log.info("this node's grant has a new key", { grant: m.grant });
  }

  /**
   * The key the primary handed this machine's sign-in door while it held the link: taken as a
   * re-key over the node's own link would be. Before `start`, so the first link is keyed from it.
   */
  adoptKey(key: string): void {
    if (this.membership && this.membership.key !== key) this.onRekey(key);
  }

  /** The primary ended this node's grant while its sign-in door held the link: the node forgets its membership, as it would have heard it itself. */
  revokedAway(): void {
    this.forget("the primary ended this node's grant while it was at its sign-in screen");
    this.account.keepApart("removed by its primary");
  }

  private membershipListeners = new Set<() => void>();

  /** Calls `fn` whenever this node's membership changes: joined, re-keyed, given a relay token, or forgotten. */
  onMembership(fn: () => void): () => void {
    this.membershipListeners.add(fn);
    return () => void this.membershipListeners.delete(fn);
  }

  private membershipChanged(): void {
    for (const fn of [...this.membershipListeners]) {
      try {
        fn();
      } catch (e) {
        this.log.warn("a membership listener failed", { error: e instanceof Error ? e.message : String(e) });
      }
    }
  }

  /** The primary this node last linked to, as it kept it: its id, epoch and endpoints. */
  lastPrimary(): { id: string; epoch: number; endpoints: string[] } | undefined {
    const text = this.deps.store.meta.get("last_primary");
    if (!text) return undefined;
    try {
      const v = JSON.parse(text) as { id?: unknown; epoch?: unknown; endpoints?: unknown };
      if (typeof v.id !== "string" || typeof v.epoch !== "number" || !Array.isArray(v.endpoints)) return undefined;
      return { id: v.id, epoch: v.epoch, endpoints: v.endpoints.filter((e): e is string => typeof e === "string") };
    } catch {
      return undefined;
    }
  }

  /**
   * This node leaves the cluster it joined: the primary hears it is for good and drops the
   * grant, the membership file goes, and this node runs alone, unlinked. Offline, the primary
   * keeps the grant until its user removes it.
   */
  async leave(): Promise<void> {
    const m = this.membership;
    if (!m) throw new RpcError("conflict", "this node is in no cluster");
    if (this.role.role === "primary" || this.role.is("promoting", "stepping_down")) throw new RpcError("conflict", "the primary cannot leave its cluster: hand the role to another node first");
    if (this.joining) throw new RpcError("conflict", "a join is in flight");
    // The link goes once the answer has left, since the client that asked may be relayed over it.
    this.forget("left the cluster", () => {
      const t = setTimeout(() => this.outbound.leave("left"), 0);
      if (typeof t === "object" && "unref" in t) t.unref();
    });
    this.account.keepApart("left its cluster");
  }

  /**
   * This node's membership is over: it left, the primary said its grant ended, or the grant
   * ran out. Unlinked first, so the link's close is not taken for a primary lost; then the
   * link, the replica, discovery and the file go, and the cluster's grants with them.
   */
  private forget(why: string, closeLink: () => void = () => this.outbound.close(why)): void {
    const m = this.membership;
    if (!m || this.stopped) return;
    if (this.role.role === "primary" || this.role.is("promoting", "stepping_down")) {
      this.log.warn("this node's grant ended while it holds the primary role; it keeps the role", { why, grant: m.grant });
      return;
    }
    this.clearTimers();
    this.stopMembershipClock();
    this.seeker.abandon();
    this.seekingSince = undefined;
    this.settled();
    this.role.go("unlinked");
    closeLink();
    this.replica?.dispose();
    this.replica = undefined;
    for (const off of this.offArbiter) off();
    this.offArbiter = [];
    this.discovery?.close();
    this.discovery = undefined;
    removeLinkFile(this.deps.paths.linkFile);
    this.membership = undefined;
    this.membershipChanged();
    this.role.hands = false;
    // the cluster's machines are no longer this node's to show
    for (const r of this.registry.peers()) this.registry.forget(r.id);
    const forgotten = this.deps.grants.forgetCluster();
    this.log.warn("this node is in no cluster now and runs alone", { why, cluster: m.cluster, grant: m.grant, forgotten });
    this.closeOwnClients(why, true);
    this.announce();
  }

  private membershipTimer?: ReturnType<typeof setTimeout>;

  /** A grant with an end: this node forgets the cluster when it comes, whether or not the primary says so. */
  private armMembershipClock(): void {
    this.stopMembershipClock();
    const end = this.membership?.expiresAt;
    if (end === undefined || this.stopped) return;
    this.membershipTimer = setTimeout(() => {
      this.membershipTimer = undefined;
      if (this.membership?.expiresAt === undefined) return;
      if (this.membership.expiresAt <= this.now()) {
        this.forget("this node's grant ran out");
        this.account.keepApart("its grant ran out");
      }
      else this.armMembershipClock();
    }, Math.min(Math.max(0, end - this.now()), 2 ** 31 - 1));
    if (typeof this.membershipTimer === "object" && "unref" in this.membershipTimer) this.membershipTimer.unref();
  }

  private stopMembershipClock(): void {
    if (this.membershipTimer) clearTimeout(this.membershipTimer);
    this.membershipTimer = undefined;
  }

  /** A node bound to a hands grant here: never followed as a primary, whatever the registry says. */
  private isHands(node: string): boolean {
    return this.deps.grants.forNode(node)?.role === "hands";
  }

  // --- discovery ---------------------------------------------------------------------------------

  private async openDiscovery(): Promise<void> {
    const transport = this.deps.discovery ?? udpTransport();
    try {
      this.discovery = await transport.open({ port: this.deps.config.nodes.discovery_port, onMessage: (msg, from) => this.onDatagram(msg, from), log: this.log.child("discovery") });
      this.log.info("discovery on", { port: this.discovery.port, cluster: this.membership?.cluster });
    } catch (e) {
      this.log.warn("discovery off: socket failed", { error: e instanceof Error ? e.message : String(e) });
    }
  }

  private datagram(t: Datagram["t"]): Datagram {
    return { cophyla: 1, t, cluster: this.membership?.cluster ?? "", nodeId: this.deps.identity.id, name: this.deps.identity.name, port: this.deps.lanPort() ?? 0, epoch: this.role.epoch, role: this.role.role };
  }

  private onDatagram(msg: Datagram, from: Remote): void {
    if (!this.membership || msg.cluster !== this.membership.cluster || msg.nodeId === this.deps.identity.id) return;
    if (msg.t === "q") {
      if (this.role.state === "primary" && this.discovery) this.discovery.send(this.datagram("a"), from.port, from.address);
      return;
    }
    if (msg.role !== "primary" || msg.port === 0) return;
    this.verifyCandidate(`${from.address}:${msg.port}`);
  }

  /** When each endpoint a datagram named was last probed, and the probes in flight. */
  private probedAt = new Map<string, number>();
  private probing = new Set<string>();

  /**
   * A datagram proves nothing: anyone on the network can send one. The endpoint it names is
   * acted on, in whatever state this node is, only once a probe there completes the handshake
   * with this node's secret, and then on what the probe answered, not on what the datagram
   * said. One probe per endpoint per `PROBE_INTERVAL_MS`, and a few at a time, so a flood of
   * datagrams costs little.
   */
  private verifyCandidate(endpoint: string): void {
    if (this.stopped || this.selfEndpoints().includes(endpoint) || this.probing.has(endpoint) || this.probing.size >= MAX_PROBES) return;
    const now = this.now();
    if (now - (this.probedAt.get(endpoint) ?? Number.NEGATIVE_INFINITY) < PROBE_INTERVAL_MS) return;
    if (this.probedAt.size > 64) for (const [e, at] of this.probedAt) if (now - at >= PROBE_INTERVAL_MS) this.probedAt.delete(e);
    this.probedAt.set(endpoint, now);
    this.probing.add(endpoint);
    void this.outbound
      .probe(endpoint)
      .then((a) => {
        if (this.stopped || a.role !== "primary") return;
        this.heardPrimary({ endpoint, nodeId: a.nodeId, epoch: a.epoch, ...(a.chosen ? { chosen: true } : {}), heardAt: this.now() });
      })
      .catch((e: unknown) => this.log.debug("a datagram's endpoint failed its probe", { endpoint, error: e instanceof Error ? e.message : String(e) }))
      .finally(() => this.probing.delete(endpoint));
  }

  private query(): void {
    if (this.discovery) this.discovery.broadcast(this.datagram("q"), this.deps.config.nodes.discovery_port);
  }

  private startQueries(): void {
    if (!this.discovery || this.queryTimer) return;
    const tick = () => {
      this.queryTimer = undefined;
      if (this.stopped || !this.role.is("seeking", "claiming")) return;
      this.query();
      this.queryTimer = setTimeout(tick, this.deps.config.nodes.discovery_interval_ms);
      if (typeof this.queryTimer === "object" && "unref" in this.queryTimer) this.queryTimer.unref();
    };
    tick();
  }

  private startBeacon(): void {
    if (!this.discovery || this.beaconTimer) return;
    const tick = () => {
      this.beaconTimer = undefined;
      if (this.stopped || this.role.state !== "primary") return;
      this.discovery!.broadcast(this.datagram("b"), this.deps.config.nodes.discovery_port);
      this.beaconTimer = setTimeout(tick, this.deps.config.nodes.beacon_ms);
      if (typeof this.beaconTimer === "object" && "unref" in this.beaconTimer) this.beaconTimer.unref();
    };
    tick();
  }

  private stopBeacon(): void {
    if (this.beaconTimer) clearTimeout(this.beaconTimer);
    this.beaconTimer = undefined;
  }

  /** For the tests: the replica on a backup. */
  get replicaState(): { position: { epoch: number; seq: number }; snapshots: number } | undefined {
    return this.replica ? { position: this.replica.position, snapshots: this.replica.snapshots } : undefined;
  }

  /** For the tests: requests served for the primary so far. */
  get servedCount(): number {
    return this.outbound.served;
  }
}
