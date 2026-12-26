// The client protocol: WebSocket at /ws/client, spoken by the desktop app and the controller,
// and by the views inside them over the host's connection. JSON-RPC, like the capability
// protocol. See architecture.md, "Client protocol".

import { z } from "zod";
import {
  Access,
  Ask,
  AssistantHarness,
  AssistantState,
  AudioCapabilities,
  AudioCodec,
  AuditEntry,
  BackupState,
  BrowserInvite,
  Client,
  ClientKind,
  ClosedSession,
  Connection,
  ContentBlock,
  Controller,
  DirectState,
  EventDefinition,
  Focus,
  Group,
  Leader,
  LeaderSpeaker,
  LEAD_TARGETS_MAX,
  LEAD_WORKSPACES_MAX,
  Pin,
  PinsSettings,
  PIN_IDLE_MAX_MINUTES,
  PIN_IDLE_MIN_MINUTES,
  RailFolder,
  RailItem,
  RailLayout,
  RailSection,
  RAIL_MOVE_MAX,
  RAIL_SECTION_NAME_MAX,
  GroupMemberKey,
  GroupNotify,
  GroupPost,
  GROUP_POST_FILES_MAX,
  GROUP_POST_PHOTOS_MAX,
  Grant,
  GrantKind,
  GrantRole,
  GuestInfo,
  HarnessProfile,
  SessionScope,
  SessionScopeState,
  LanState,
  EffortLevel,
  LaunchMode,
  IceServer,
  Listener,
  Message,
  MetricsSample,
  Node,
  ProfileLimits,
  PushPlatform,
  Remember,
  Session,
  SessionEvent,
  SpendTotals,
  UsageDimension,
  UsageFilter,
  UsageReport,
  TalkMessage,
  TalkSummary,
  Tracked,
  TrackedStatus,
  TrackerState,
  Note,
  WebTab,
  WEB_TAB_URL_MAX,
  WebTabsLinks,
  WebTabsSettings,
  NotesState,
  Task,
  Teammate,
  TeammateShare,
  Team,
  TeamOffer,
  TeamMemberRole,
  Terminal,
  TerminalRef,
  Thread,
  Transfer,
  TransferBy,
  TransferReason,
  Usage,
  ViewManifest,
  VoiceState,
  VoiceStopped,
  VoiceUnheard,
  Workspace,
} from "./entities.ts";
import { DialogKey, DialogView } from "./entities.ts";
import { AskId, ClientId, ConnectionId, ControllerId, GrantRef, GroupFileId, GroupId, GroupPostId, ListenerId, MessageId, NodeId, PortShareId, ProfileId, RailSectionId, SessionId, TaskId, TeammateConnectionId, TeammateId, TeamId, TeamInviteId, ThreadId, Timestamp, TrackedId, NoteId, WebTabId, TransferId, UploadId, WorkspaceId } from "./ids.ts";
import { FILE_PIECE_BASE64, GroupPhotoRef, PeerSource, PhotoPiece } from "./peer-files.ts";
import { CLOSED_MAX, GIT_LOG_MAX, GitState, LlmMessage, SendResult, TaskCreate, TaskFilter, TaskPatch, TimeRange, TurnProgress } from "./capability.ts";
import { Secret } from "./invite.ts";
import { TeamAgent, TeamClosedAgent } from "./team.ts";

const Empty = z.object({});

/** The longest line `voice.preview` speaks to try a voice out. */
export const VOICE_PREVIEW_MAX = 500;
/** The longest message `voice.preview {read}` takes; what is said of it is cut shorter. */
export const VOICE_READ_MAX = 100_000;

export const ViewFile = z.object({
  path: z.string(),
  mime: z.string(),
  /** Text files carry `text`; binary ones carry `base64`. */
  text: z.string().optional(),
  base64: z.string().optional(),
});
export type ViewFile = z.infer<typeof ViewFile>;

export const ViewContent = z.object({
  id: z.string(),
  version: z.string(),
  files: z.array(ViewFile),
});
export type ViewContent = z.infer<typeof ViewContent>;

/** One of a view's files by what is in it: the SHA-256 (hex) of the bytes as they are served, and how many. */
export const ViewFileRef = z.object({
  path: z.string(),
  mime: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().nonnegative(),
});
export type ViewFileRef = z.infer<typeof ViewFileRef>;

/** The most files one `view.read` may name. */
export const VIEW_READ_MAX = 256;

export const UpdateComponent = z.enum(["platform", "brain", "model"]);

/**
 * What the chat's own session is told, as the brain would tell it now and with nothing taken:
 * the rules it was started with, the situation whole, the notes waiting for its next prompt,
 * the tools it may call by name, and the estimated tokens of each. `used` and `window` are the
 * session's own: the context it holds now, and the size it compacts at.
 *
 * `working`, `loaded`, `log`, `total`, `budgets`, `log` and `messages` are a brain's own
 * window, tier by tier, from when it ran the chat's model itself: a node whose chat runs in
 * a session sends none of them.
 */
export const BrainContext = z.object({
  thread: ThreadId.optional(),
  at: Timestamp,
  tokens: z.object({
    rules: z.number(),
    situation: z.number(),
    tools: z.number(),
    used: z.number().optional(),
    window: z.number().optional(),
    working: z.number().optional(),
    loaded: z.number().optional(),
    log: z.number().optional(),
    total: z.number().optional(),
  }),
  budgets: z.object({ situation: z.number(), working: z.number(), loaded: z.number(), total: z.number() }).optional(),
  rules: z.string(),
  situation: z.string(),
  notes: z.array(z.string()),
  log: z.string().optional(),
  messages: z.array(LlmMessage).optional(),
  tools: z.array(z.string()),
});
export type BrainContext = z.infer<typeof BrainContext>;

/** A model's list prices in USD per million tokens: input, output, and input read from or written to a cache where it is priced apart. */
export const ModelPrice = z.object({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
  cacheRead: z.number().nonnegative().optional(),
  cacheWrite: z.number().nonnegative().optional(),
});
export type ModelPrice = z.infer<typeof ModelPrice>;

/**
 * One model's calls in a conversation: how many, between when, and their tokens summed as the
 * model reported them. `in` is the whole of each prompt, `cacheRead` the part of it the
 * provider read from its cache; `out` counts any thinking. `cost` is USD at `price`, the
 * cached part at the cached rate; both are absent for a model with no price.
 */
export const ModelSpend = z.object({
  model: z.string(),
  calls: z.number().int().nonnegative(),
  since: Timestamp,
  last: Timestamp,
  tokens: z.object({
    in: z.number().int().nonnegative(),
    out: z.number().int().nonnegative(),
    cacheRead: z.number().int().nonnegative(),
    cacheWrite: z.number().int().nonnegative(),
  }),
  price: ModelPrice.optional(),
  cost: z.number().nonnegative().optional(),
});
export type ModelSpend = z.infer<typeof ModelSpend>;

/**
 * What the node's own model calls have cost one conversation: every call made while it was
 * the current thread, by model, and the fast tier's model with its price. The chat's turns run
 * in the user's agent session and are none of them.
 */
export const ConversationSpend = z.object({
  thread: ThreadId,
  models: z.array(ModelSpend),
  next: z.object({ model: z.string(), price: ModelPrice.optional() }).optional(),
});
export type ConversationSpend = z.infer<typeof ConversationSpend>;

/**
 * What a controller needs to reach its node through the server relay from any network:
 * the server's origin, the peer id it speaks as, the relay token it presents there, and
 * the pairing secret (32 bytes as hex) the tunnel keys are derived from. Minted at
 * pairing; only ever answered on the pairing node's own sockets.
 */
export const RelayAccess = z.object({
  url: z.string(),
  peer: ControllerId,
  token: z.string(),
  key: z.string().regex(/^[0-9a-f]{64}$/, { message: "expected 32 bytes as hex" }),
});
export type RelayAccess = z.infer<typeof RelayAccess>;

/** The node's LAN listener as the native app pins it: where it answers, and the SHA-256 of its key (SPKI, base64). */
export const PairedLan = z.object({
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  spki: z.string().min(1),
});
export type PairedLan = z.infer<typeof PairedLan>;

/** An invite as the node that minted it hands it out: the text to paste, the link a QR code holds, and until when it may be redeemed. */
export const InviteOffer = z.object({ text: z.string(), link: z.string(), expiresAt: Timestamp });
export type InviteOffer = z.infer<typeof InviteOffer>;

/** Which terminal a connection is for: the one a session runs in, or one by its ref on `node` (this node without it). */
export const ConnectionEndpoint = z.object({ session: SessionId.optional(), terminal: TerminalRef.optional(), node: NodeId.optional() });
export type ConnectionEndpoint = z.infer<typeof ConnectionEndpoint>;

/** A connection's invite as the node that minted it hands it out, once: the code to give the other person, and its end. */
export const ConnectionInvite = z.object({ code: z.string(), expiresAt: Timestamp });
export type ConnectionInvite = z.infer<typeof ConnectionInvite>;

/** A teammate's invite as the primary hands it out, once: the code to give the other person, and when it runs out. */
export const TeammateInvite = z.object({ code: z.string(), expiresAt: Timestamp });
export type TeammateInvite = z.infer<typeof TeammateInvite>;

/**
 * Who to put in a group: one of the user's own sessions, a teammate's agent by its name in their
 * directory (one working in what they share with this user, open or not), or a teammate by
 * themselves, with none of their agents.
 */
export const GroupMemberRef = z.union([z.object({ session: SessionId }), z.object({ teammate: TeammateId, name: z.string().min(1).max(120) }), z.object({ teammate: TeammateId })]);
export type GroupMemberRef = z.infer<typeof GroupMemberRef>;

/**
 * An agent a group may take, as the picker shows it: what to add it by, its handle, harness,
 * owner, workspace, folder and machine (the user's own alone), and how it stands. A teammate's
 * agent carries its session too, so a picker leaves it out of a group it is in under an older name.
 * `person` is a teammate by themselves. A teammate's agents and the teammate carry `peers`: the
 * logins of this user's other teammates that teammate is a teammate of too, as their side says,
 * since everyone in a group is a teammate of everyone else; without it their side could not say.
 */
export const GroupCandidate = z.object({
  ref: GroupMemberRef,
  handle: z.string().min(1).max(200),
  session: SessionId.optional(),
  person: z.boolean().optional(),
  harness: z.string().max(40).optional(),
  user: z.string().max(64).optional(),
  workspace: z.string().max(200).optional(),
  folder: z.string().max(200).optional(),
  node: NodeId.optional(),
  machine: z.string().max(120).optional(),
  status: z.string().max(40).optional(),
  intent: z.string().max(300).optional(),
  peers: z.array(z.string().max(64)).max(500).optional(),
});
export type GroupCandidate = z.infer<typeof GroupCandidate>;

/** The most bytes one file an app uploads to post holds. */
export const GROUP_UPLOAD_MAX_BYTES = 1024 ** 3;

/** The most bytes one file an app uploads to attach to a message for an agent holds (`transfer.upload`). */
export const TRANSFER_UPLOAD_MAX_BYTES = 1024 ** 3;

/**
 * A photo or a file a post carries, as the app names it: bytes it uploaded (`group.upload`),
 * or a file or a folder on one of the user's machines, by its path there (one the desktop app
 * was handed by a drop, or one picked in Files).
 */
export const GroupAttach = z.union([z.object({ upload: UploadId }), z.object({ node: NodeId, path: z.string().min(1).max(4096) })]);
export type GroupAttach = z.infer<typeof GroupAttach>;

/** A six-digit pairing code, shown on the desktop and typed on the phone. */
export const PairingCode = z.string().regex(/^\d{6}$/, { message: "expected six digits" });

/** A voice stage's engine being set up on demand: the bootstrap of a sidecar, step by step. */
export const VoiceSetupStage = z.enum(["wake", "stt", "tts"]);
export const VoiceSetupStep = z.enum(["uv", "venv", "deps", "weights", "runtime", "model", "starting", "ready", "failed"]);

/**
 * One phrase a client's wake word listens for: the head's file, the score it fires at, the
 * chunks in a row it must score so before it fires (1 when absent), its input scale, what is said.
 */
export const WakeHeadMode = z.object({
  head: z.string().min(1),
  threshold: z.number().min(0).max(1),
  patience: z.number().int().min(1).max(16).optional(),
  scale: z.enum(["int16", "unit"]),
  phrase: z.string().min(1).max(64).optional(),
});
export type WakeHeadMode = z.infer<typeof WakeHeadMode>;

/**
 * Where a controller's wake word is detected. `phone`: the client runs the node's configured
 * heads itself, each at the node's threshold and input scale, and sends audio only once it
 * heard a word; `heads` lists them all, and `head`, `threshold` and `scale` repeat the first
 * for a client from before there were several. `node`: the client does not carry every one
 * of them, so it streams while listening and the node detects. `off`: there is no wake word;
 * audio goes up only while the button is held.
 */
export const WakewordMode = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("phone"), head: z.string().min(1), threshold: z.number().min(0).max(1), scale: z.enum(["int16", "unit"]), heads: z.array(WakeHeadMode).min(1).max(16).optional() }),
  z.object({ mode: z.literal("node") }),
  z.object({ mode: z.literal("off") }),
]);
export type WakewordMode = z.infer<typeof WakewordMode>;

/**
 * The engines a node can speak with, as `[voice] tts` names them. `kokoro-online` goes through
 * the node's speech routes (the account's server, then the user's own key); `server` is the
 * name it had before, and a node reads it as `kokoro-online`.
 */
export const TtsEngineId = z.enum(["piper", "kokoro", "supertonic", "chatterbox", "kokoro-online", "server", "off"]);
export type TtsEngineId = z.infer<typeof TtsEngineId>;

/**
 * The engines a node can transcribe with, as `[voice] stt` names them. `gemini-live` and
 * `gemini` go through the node's transcription routes (the account's server, then the user's
 * own key): `gemini-live` streams the words as they are said, `gemini` sends each utterance
 * once it ends, for less. `server` is the name the online one had before, and a node reads it
 * as `gemini-live`.
 */
export const SttEngineId = z.enum(["moonshine-tiny", "moonshine-base", "whisper-base", "nemotron", "gemini-live", "gemini", "server", "off"]);
export type SttEngineId = z.infer<typeof SttEngineId>;

/**
 * Where the online engines go first: `cloud`, the account's server (a plan with hosted voice),
 * with the user's own key after it when the server cannot; `own`, the user's own key alone.
 */
export const VoiceRoute = z.enum(["cloud", "own"]);
export type VoiceRoute = z.infer<typeof VoiceRoute>;

/** The vendors whose keys the user can give the node, for the online engines and the model. */
export const ProviderKeyName = z.enum(["gemini", "deepinfra"]);
export type ProviderKeyName = z.infer<typeof ProviderKeyName>;

/**
 * Whether the node has a vendor's key, and from where: typed in the app (`app`), config.toml
 * (`config`) or the environment (`env`), the first of them winning. Only the key's last four
 * characters ever leave the node.
 */
export const ProviderKeyState = z.object({
  source: z.enum(["app", "config", "env", "none"]),
  last4: z.string().max(4).optional(),
});
export type ProviderKeyState = z.infer<typeof ProviderKeyState>;

export const ProviderKeys = z.object({ gemini: ProviderKeyState, deepinfra: ProviderKeyState });
export type ProviderKeys = z.infer<typeof ProviderKeys>;

/** How fast replies are read, the engine's own pace being 1: from half as fast to three times as fast. */
export const SpeechSpeed = z.number().min(0.5).max(3);

/** The most seconds one recording lasts unless the user sets another: ten minutes. */
export const DEFAULT_RECORDING_SECONDS = 600;
/** The longest a recording may be set to last: an hour. */
export const MAX_RECORDING_SECONDS = 3600;
/** The most seconds one recording lasts, as the user sets it: from a minute to an hour. */
export const RecordingLimit = z.number().int().min(60).max(MAX_RECORDING_SECONDS);

/** A licence a local engine comes under: what it covers, its name, where to read it. */
export const SpeechLicence = z.object({ covers: z.string(), name: z.string().min(1), url: z.string().url() });
export type SpeechLicence = z.infer<typeof SpeechLicence>;

/**
 * One engine a node offers, for the app's picker: the stage it serves, its name and what it is
 * like. A `local` one runs on the node and is installed there only when the user asks, from
 * where its makers publish it, so it says whether it is `installed`, the `bytes` installing it
 * would still fetch, and the `licences` it comes under, for the user to read first.
 */
export const SpeechEngineInfo = z.object({
  id: z.string().min(1),
  stage: z.enum(["stt", "tts"]),
  label: z.string().min(1),
  detail: z.string(),
  local: z.boolean(),
  installed: z.boolean().optional(),
  bytes: z.number().int().nonnegative().optional(),
  licences: z.array(SpeechLicence).optional(),
});
export type SpeechEngineInfo = z.infer<typeof SpeechEngineInfo>;

/**
 * One phrase the node's wake model can listen for, for the app's picker: its head's file, what
 * is said, how it is said when the model has heads for more than one way of saying it, and
 * whether it listens now.
 */
export const WakeHeadChoice = z.object({
  head: z.string().min(1).max(128),
  phrase: z.string().min(1).max(64),
  sound: z.string().min(1).max(64).optional(),
  on: z.boolean(),
});
export type WakeHeadChoice = z.infer<typeof WakeHeadChoice>;

/** A voice stage as the app shows it: loading, ready, not installed on this machine, or why it is not up. */
export const VoiceStageState = z.object({
  status: z.enum(["off", "uninstalled", "unavailable", "loading", "ready", "failed"]),
  reason: z.string().optional(),
  engine: z.string().optional(),
});
export type VoiceStageState = z.infer<typeof VoiceStageState>;

/**
 * A node's voice as the app's Settings shows it: whether voice is on at all; the engine that
 * speaks, where that choice came from (`app`: set in Settings; `config`: config.toml), the
 * voice among the engine's `voices` (the model's own default when absent; `voices` is known
 * once the engine is loaded), the `speed` replies are read at, whichever engine reads them,
 * and the speech stage; the same for transcription (`stt`,
 * `sttSource`, `sttStage`); how long one recording may last (`recordingLimit`, in seconds),
 * and less when the engine that transcribes hears less (`sttLimit`); whether the online engines
 * clean the words up (`sttClean`); where the online engines go first (`sttRoute`, `ttsRoute`) and
 * the keys they would use; every engine there is for either; the install under way or the
 * last one that failed; and the wake words: every phrase the wake model has, each saying
 * whether it listens (`wake`), where that pick came from (`wakeSource`) and the wake stage,
 * none from a node whose wake word is off in config.toml.
 */
export const VoiceSettings = z.object({
  enabled: z.boolean(),
  tts: TtsEngineId,
  source: z.enum(["app", "config"]),
  voice: z.number().int().nonnegative().optional(),
  voices: z.number().int().positive().optional(),
  speed: SpeechSpeed,
  stage: VoiceStageState,
  stt: SttEngineId,
  sttSource: z.enum(["app", "config"]),
  sttStage: VoiceStageState,
  /** The most seconds one recording lasts, as set in the app or `DEFAULT_RECORDING_SECONDS`; none from a node that cannot set it. */
  recordingLimit: z.number().int().positive().optional(),
  /** The most seconds the engine that transcribes hears, when that is less than a recording may be set to last. */
  sttLimit: z.number().positive().optional(),
  /** Whether the online engines clean the words up (Gemini's smart transcription) rather than give them word for word; none from a node that cannot. */
  sttClean: z.boolean().optional(),
  /** Where online transcription and speech go first; `cloud` unless the app set another. */
  sttRoute: VoiceRoute.optional(),
  ttsRoute: VoiceRoute.optional(),
  /** The vendors' keys the online engines use, as their source and last four characters. */
  keys: ProviderKeys.optional(),
  engines: z.array(SpeechEngineInfo),
  installing: z.object({ engine: z.string(), step: z.enum(["runtime", "model"]), progress: z.number().min(0).max(1) }).optional(),
  installError: z.object({ engine: z.string(), message: z.string() }).optional(),
  wake: z.array(WakeHeadChoice).max(32).optional(),
  wakeSource: z.enum(["app", "config"]).optional(),
  wakeStage: VoiceStageState.optional(),
});
export type VoiceSettings = z.infer<typeof VoiceSettings>;

/**
 * Whether the next reply or result is to be read out, for the speaker button: `speak` when it
 * is, on the client `target` (called `name`); `hushed` when the user silenced what was pending,
 * which the button undoes.
 */
export const VoiceNext = z.object({
  speak: z.boolean(),
  hushed: z.boolean().optional(),
  target: ClientId.optional(),
  name: z.string().optional(),
});
export type VoiceNext = z.infer<typeof VoiceNext>;

/**
 * An ICE candidate as a browser's `RTCIceCandidateInit` has it, between a phone and its node
 * for a data channel.
 */
export const IceCandidate = z.object({
  candidate: z.string().max(1024),
  sdpMid: z.string().max(64).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
  usernameFragment: z.string().max(256).nullable().optional(),
});
export type IceCandidate = z.infer<typeof IceCandidate>;

/** How a stream page reaches its desktop's video: moonlight-web's WebSocket (the LAN), or its WebRTC (off it). */
export const StreamTransport = z.enum(["websocket", "webrtc"]);
export type StreamTransport = z.infer<typeof StreamTransport>;

/** A screen's size in physical pixels: a desktop host's display, or a stream's picture. */
export const DisplaySize = z.object({ width: z.number().int().positive().max(16384), height: z.number().int().positive().max(16384) });
export type DisplaySize = z.infer<typeof DisplaySize>;

/** A pipe's id: one TCP connection of a stream page, carried over the links. */
export const PipeId = z.string().min(1).max(64);

/** A TCP port number; a machine's localhost pages are opened by one. */
export const PortNumber = z.number().int().min(1).max(65535);

/**
 * A port something listens on, on a machine: on its loopback or on every address, IPv4
 * (`v4`), IPv6 (`v6`) or both, and the program that listens, where the machine can tell.
 */
export const ListeningPort = z.object({ port: PortNumber, v4: z.boolean(), v6: z.boolean(), process: z.string().max(200).optional() });
export type ListeningPort = z.infer<typeof ListeningPort>;

/**
 * How an open port's bytes go between the device and the machine: `here`, the machine is this
 * one; `lan`, on the network; `direct`, over a data channel. Never the relay: a port opens
 * only where the bytes go straight between the two.
 */
export const PortRoute = z.enum(["here", "lan", "direct"]);
export type PortRoute = z.infer<typeof PortRoute>;

/**
 * A port of `node`'s this client opened (`port.open`): `local` is the port it is reached at on
 * this machine (the same number where it was free here), `url` the page to open, `connections`
 * how many are open through it now, and `bytes` how many went either way. A phone's forwarder
 * is its own, so its row has neither `local` nor `url`.
 */
export const PortForward = z.object({
  id: PortShareId,
  node: NodeId,
  port: PortNumber,
  local: PortNumber.optional(),
  url: z.string().max(200).optional(),
  route: PortRoute,
  since: Timestamp,
  connections: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
});
export type PortForward = z.infer<typeof PortForward>;

/** One side's candidate for the data channel `peer`, either way; `null` ends that side's. */
const DirectCandidate = z.object({ peer: z.string().min(1).max(64), candidate: IceCandidate.nullable() });
/** Bytes of a stream page's connection, base64, in order; at most the window the pipe has left. */
const PipeData = z.object({ pipe: PipeId, data: z.string().max(90_000) });
/** The receiver took `bytes` more of a pipe's data: that much window back to its sender. */
const PipeAck = z.object({ pipe: PipeId, bytes: z.number().int().positive() });
/** The connection behind a pipe ended, at either end. */
const PipeClose = z.object({ pipe: PipeId, reason: z.string().max(200).optional() });

/** A terminal's size in character cells. */
export const TerminalSize = z.object({ cols: z.number().int().min(2).max(1000), rows: z.number().int().min(2).max(1000) });
export type TerminalSize = z.infer<typeof TerminalSize>;

/** One entry of a folder as `session.files` lists it: a folder (a link to one too), or a file. */
export const FileEntry = z.object({ name: z.string().min(1), kind: z.enum(["dir", "file"]) });
export type FileEntry = z.infer<typeof FileEntry>;

/**
 * A folder under a session's working directory: its path there (`/` between the names, `""`
 * the directory itself) and its entries, folders first and then files, each by name, cut
 * short where `truncated` says; or why it could not be read.
 */
export const FolderListing = z.object({
  dir: z.string(),
  entries: z.array(FileEntry).optional(),
  truncated: z.literal(true).optional(),
  error: z.string().optional(),
});
export type FolderListing = z.infer<typeof FolderListing>;

/**
 * A folder of a node as `terminal.folders` lists it, for picking where a terminal starts: its
 * path as the node resolved it, its parent's (none at a root), the folders in it by name and
 * path (a link to one too, hidden ones left out), cut short where `truncated` says, the user's
 * home, and the roots to start from: a Windows computer's drives, `/` anywhere else. Asked for
 * them (`files`), its files too, the same way, with their sizes: for a viewer showing a folder
 * no agent works in.
 */
export const FolderPick = z.object({
  path: z.string(),
  parent: z.string().optional(),
  folders: z.array(z.object({ name: z.string().min(1), path: z.string() })),
  files: z.array(z.object({ name: z.string().min(1), path: z.string(), size: z.number().int().nonnegative() })).optional(),
  truncated: z.literal(true).optional(),
  home: z.string(),
  roots: z.array(z.string()),
});
export type FolderPick = z.infer<typeof FolderPick>;

/**
 * A file under a session's working directory as a viewer shows it: its path there as it was
 * asked for, its size in bytes and when it last changed (ms since the epoch), and its text,
 * the first MiB of it where `truncated` says; a file that is not text (`binary`) comes
 * without any. An image asked for as one (`image` in the request) comes whole, as `base64`
 * with its `mime` type, when it is small enough to show. A file asked for `whole` comes as
 * its bytes, whatever it is, a piece at a time: `base64` holds the piece starting `at` bytes
 * in, of `total` bytes in all, the size and the time the same for every piece while the file
 * stays as it was. A TIFF or a HEIC image comes as the PNG this computer's own codecs make of
 * it, which `total` counts; one past what is sent whole, or one no codec here reads, comes as
 * `binary` without bytes, with a `note` saying why when it is not the size.
 */
export const FileText = z.object({
  path: z.string(),
  size: z.number().int().nonnegative(),
  modified: z.number().int().nonnegative(),
  text: z.string().optional(),
  truncated: z.literal(true).optional(),
  binary: z.literal(true).optional(),
  mime: z.string().max(100).optional(),
  base64: z.string().optional(),
  at: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative().optional(),
  note: z.string().max(500).optional(),
});
export type FileText = z.infer<typeof FileText>;

/**
 * What a viewer asks of a file: its path under the folder, `/` between the names, whether an
 * image is to come whole (as an older node reads it), and whether the file is to come as its
 * bytes (`whole`), the piece starting `at` bytes in; `stream`, for a player that asks only for
 * the pieces it plays: a video or a sound of any size comes (an older node sends none past
 * 256 MiB, and says it is binary).
 */
const FileAsk = { path: z.string().min(1).max(4096), image: z.literal(true).optional(), whole: z.literal(true).optional(), at: z.number().int().nonnegative().optional(), stream: z.literal(true).optional() };

/**
 * A session, a workspace and a thread as a client gets them: without the summary and tags
 * the archive writes, which are the brain's and never leave the node for a client.
 */
export const ClientSession = Session.omit({ summary: true, tags: true });
export type ClientSession = z.infer<typeof ClientSession>;
export const ClientClosedSession = ClosedSession.extend({ session: ClientSession });
export type ClientClosedSession = z.infer<typeof ClientClosedSession>;
export const ClientWorkspace = Workspace.omit({ summary: true, tags: true });
export type ClientWorkspace = z.infer<typeof ClientWorkspace>;
export const ClientThread = Thread.omit({ summary: true, tags: true });
export type ClientThread = z.infer<typeof ClientThread>;

/**
 * What `transfer.start` answers instead of starting, for the user's word first: the transfer
 * is over 1 GB and a hop of it rides the server's relay, which counts every message it
 * carries. `relayHops` names the machines whose link to the primary rides it.
 */
export const TransferConfirm = z.object({ bytes: z.number().int().nonnegative(), relayHops: z.array(NodeId).min(1) });
export type TransferConfirm = z.infer<typeof TransferConfirm>;

export const clientRequests = {
  hello: {
    params: z.object({
      token: z.string(),
      kind: ClientKind,
      name: z.string().optional(),
      node: NodeId.optional(),
      audio: AudioCapabilities,
      /** The desktop app on the node's own machine, which opens web tabs beside agents' chats (`webtab.*`) and says how each is (`webtab.report`). */
      webTabs: z.literal(true).optional(),
      /**
       * This client shows a stream page through a forwarder of its own (the phone app's
       * loopback one): `remote.open` answers it a path to fetch through it, not a URL.
       */
      forward: z.boolean().optional(),
      /**
       * On the loopback listener, a terminal command of this machine: served by this node even
       * while it is a node of a cluster, never relayed to the primary.
       */
      local: z.boolean().optional(),
      /**
       * The client this connection takes up again: one the same token was answered as, held by
       * the node since it went out of sight (`client.away`) or its connection closed, with what
       * it subscribed to and the notifications it missed. The node holds one for a few minutes;
       * one it no longer holds, or holds no more, is not resumed, and the hello answers a new
       * client as ever.
       */
      resume: ClientId.optional(),
      /**
       * With `resume`, from a client moving off a connection it still holds open (a phone going
       * from the relay to a data channel or to the LAN): the client is taken up even though that
       * connection is live, and `client.moved` is the last thing sent on it, so what was on its
       * way there is heard before what comes here. Without it a live client is not resumed: what
       * a connection that died unseen was sent is lost.
       */
      move: z.literal(true).optional(),
    }),
    result: z.object({
      client: Client,
      node: NodeId,
      protocolVersion: z.number().int().positive(),
      platformVersion: z.string(),
      /**
       * The codecs the node takes and sends `voice.audio` in; PCM alone when absent. `dictate`:
       * the node types a press's words for the client that asks (`voice.ptt {dictate}`); a node
       * without it would send them to the chat, so a host asks only a node that says it.
       */
      audio: z.object({ codecs: z.array(AudioCodec), dictate: z.literal(true).optional() }).optional(),
      /**
       * The client named by `resume` was taken up: after this answer come the notifications it
       * missed, in order, and no welcome. What it subscribed to holds.
       */
      resumed: z.literal(true).optional(),
    }),
  },
  "chat.send": {
    params: z.object({ text: z.string(), mode: z.literal("quick").optional() }),
    result: z.object({ message: MessageId }),
  },
  "chat.load": {
    params: z.object({ before: ThreadId.optional(), limit: z.number().int().positive().optional() }),
    result: z.object({ threads: z.array(ClientThread), messages: z.array(Message) }),
  },
  /**
   * The newest `limit` chat messages said before `before` (a message's id; the newest when absent),
   * oldest first, across the threads they are in, with those threads for their dividers and whether
   * older messages remain. The chat pages by message, so a long thread does not hold a page back.
   */
  "chat.history": {
    params: z.object({ before: MessageId.optional(), limit: z.number().int().positive().max(200).optional() }),
    result: z.object({ messages: z.array(Message), threads: z.array(ClientThread), more: z.boolean() }),
  },
  "session.list": { params: Empty, result: z.object({ sessions: z.array(ClientSession) }) },
  "session.history": {
    params: z.object({
      id: SessionId,
      before: z.number().int().nonnegative().optional(),
      /** A seq to centre the window on: half the limit before it, half after. */
      around: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional(),
    }),
    result: z.object({ events: z.array(SessionEvent) }),
  },
  /**
   * Sends a session the user's words. A pinned agent that is closed is turned back on first, where
   * it last ran, and the words go once it is up; `wake` does that for any closed session that can
   * be taken up again (what `session.reopen` takes), so a script may start one and message it in
   * one request. The answer says `woke` when it was turned back on.
   */
  "session.send": {
    params: z.object({ id: SessionId, text: z.string(), wake: z.boolean().optional() }),
    result: SendResult,
  },
  /**
   * Turns a closed session back on where it left off, as `session.reopen` does, and answers once
   * it takes messages: `woke` false when it was running already. The node it ran on is found from
   * its pin, or named (`node`) as a `session.closed` row names it.
   */
  "session.wake": { params: z.object({ id: SessionId, node: NodeId.optional() }), result: z.object({ id: SessionId, woke: z.boolean() }) },
  /**
   * Raises the window a session runs in, or opens one. With `open: false` none is opened: where
   * no window shows a session in a tether terminal, or a background job it attaches into one,
   * `attach` is the command that shows it in a terminal of the user's own.
   */
  "session.focus": {
    params: z.object({ id: SessionId, open: z.boolean().optional() }),
    result: z.object({ attach: z.string().optional() }),
  },
  /**
   * Ends a session by the user's hand: one cophylad started as the brain's `session.stop` would,
   * and one of the user's own too, with its terminal when the node started that terminal, else
   * its process alone, so a shell in a window of the user's stays. A session
   * whose process the node does not know is `unsupported`, one that already ended a `conflict`.
   */
  "session.stop": { params: z.object({ id: SessionId }), result: Empty },
  /**
   * The sessions that ended lately, the last to end first, as the capability request of that
   * name lists them: on every node, or on the one named.
   */
  "session.closed": {
    params: z.object({ since: Timestamp.optional(), limit: z.number().int().positive().max(CLOSED_MAX).optional(), node: NodeId.optional() }),
    result: z.object({ closed: z.array(ClientClosedSession) }),
  },
  /**
   * Starts an ended session again where it left off, as the capability request of that name does:
   * under another profile, or in another mode than the one it was last in, when one is named. With
   * `restart` a session still running is ended first, as `session.stop` ends it, and then reopened:
   * how it moves to another profile. Everything is checked before it is ended, so a reopen refused
   * leaves it running; a node without `restart` refuses it.
   */
  "session.reopen": { params: z.object({ id: SessionId, node: NodeId.optional(), profile: ProfileId.optional(), mode: LaunchMode.optional(), restart: z.literal(true).optional() }), result: z.object({ id: SessionId }) },
  /**
   * Puts a Claude session in a permission mode, as Shift+Tab in its terminal does: pressed in
   * its tether terminal until the footer shows the mode, or set over ACP for a session cophylad
   * runs that way. The mode it is in afterwards comes back. A mode the session does not offer
   * (bypassing permissions when it was not started allowing it, auto on a model without it,
   * `dontAsk`, which Shift+Tab never reaches) and a session in a window cophylad cannot type
   * into are `unsupported`; an open ask, a screen with no prompt on it, and a busy session whose
   * way there passes a looser mode are a `conflict`.
   */
  "session.mode": { params: z.object({ id: SessionId, mode: LaunchMode }), result: z.object({ mode: LaunchMode }) },
  /** The models a session can be put on, and the one it is on where the agent says: an ACP agent's own list, or Claude Code's aliases for a session in a tether terminal. */
  "session.models": {
    params: z.object({ id: SessionId }),
    result: z.object({ current: z.string().optional(), models: z.array(z.object({ value: z.string(), label: z.string() })) }),
  },
  /**
   * Puts a session on a model, an effort, or both: over ACP the model with `session/set_model`; in
   * a Claude Code tether terminal by typing `/model`, then `/effort`, there, as the user would, so
   * the session takes them when its turn is free. Claude Code keeps each as its account's default
   * for new sessions too, as when they are picked in its terminal. Naming neither is `invalid`; an
   * effort over ACP, or a Codex session's, `unsupported`; a node without `models` refuses it.
   */
  "session.setModel": {
    params: z.object({ id: SessionId, model: z.string().min(1).max(200).optional(), effort: EffortLevel.optional() }),
    result: z.object({ model: z.string().optional(), effort: EffortLevel.optional() }),
  },
  /**
   * Presses one thing on a session's dialog the way its terminal takes it: a row of a choice (the pointer
   * moved there, then Enter), a tab of a panel (Left or Right), or a key its footer names. Answers with the
   * dialog the screen shows after the press. `conflict` when no dialog is on the screen, or the row, tab or
   * key is not one it offers.
   */
  "session.dialogPress": {
    params: z.object({
      id: SessionId,
      press: z.union([z.object({ row: z.number().int().nonnegative() }), z.object({ tab: z.number().int().nonnegative() }), z.object({ key: DialogKey })]),
    }),
    result: z.object({ dialog: DialogView.optional() }),
  },
  /**
   * The sessions whose every event this client hears as it lands, as `session.event`: the
   * tab that is open. The list replaces the one before; an empty one stops them. Without
   * it a client hears a session only as `session.state` and `ask.state`.
   */
  "session.watch": { params: z.object({ ids: z.array(SessionId).max(16) }), result: Empty },
  /**
   * Folders under a session's working directory, a level each, for a file explorer: each by
   * its path there, the directory itself when none is named. One that is not under it (through
   * `..` or a link that leads out) comes back with an error of its own. Answered by the
   * session's node.
   */
  "session.files": {
    params: z.object({ id: SessionId, dirs: z.array(z.string().max(4096)).min(1).max(64).optional() }),
    result: z.object({ root: z.string(), dirs: z.array(FolderListing) }),
  },
  /**
   * The repository a session's working directory is in, as a status bar shows it, without
   * fetching; with `log`, its last commits too; none outside one, or without git. Answered by
   * the session's node.
   */
  "session.git": { params: z.object({ id: SessionId, log: z.number().int().positive().max(GIT_LOG_MAX).optional() }), result: z.object({ git: GitState.optional() }) },
  /**
   * A file under a session's working directory, by its path there (`/` between the names), for
   * a viewer: its text, decoded from UTF-8 or from UTF-16 by its byte order mark, or that it is
   * not text; with `image`, a PNG, JPEG, GIF, WebP, BMP, ICO or AVIF whole, as base64, up to
   * 5 MiB; with `whole`, its bytes up to 64 MiB, a piece of 1.5 MiB from `at` per answer, a TIFF
   * or a HEIC image as the PNG this computer's codecs make of it. One that is not under the
   * directory (through `..` or a link that leads out), a folder or anything but a plain file is
   * refused. Answered by the session's node.
   */
  "session.file": { params: z.object({ id: SessionId, ...FileAsk }), result: FileText },
  /**
   * Shows a file or a folder under a session's working directory in the file manager of the
   * computer it is on (File Explorer, the Finder, the desktop's own): a file selected in its
   * folder, a folder opened; `""` the directory itself. The window opens on that computer, so
   * only the desktop app there may ask: from anywhere else, and on a computer with no desktop,
   * it is `unsupported`. A path not under the directory is refused as `session.file` refuses
   * it. Answered by this node alone, never forwarded.
   */
  "session.reveal": { params: z.object({ id: SessionId, path: z.string().max(4096) }), result: Empty },
  /** The terminals the cluster's tether hosts hold, each node's: harness sessions' own, and any program started in one. */
  "terminal.list": { params: Empty, result: z.object({ terminals: z.array(Terminal) }) },
  /**
   * Starts a program in a terminal on `node` (this node without it), the user's shell without
   * `argv`, in `cwd` or a workspace's folder (the user's home without either); one started in a
   * workspace starts on the workspace's node.
   */
  "terminal.spawn": {
    params: z.object({
      argv: z.array(z.string().min(1)).min(1).max(64).optional(),
      cwd: z.string().optional(),
      workspace: WorkspaceId.optional(),
      node: NodeId.optional(),
      name: z.string().max(64).optional(),
      size: TerminalSize.optional(),
    }),
    result: z.object({ terminal: Terminal }),
  },
  /**
   * The folders in one folder of `node` (this node without it), for picking where a terminal
   * starts: `path` (the user's home without it) as that computer resolves it; its files too
   * with `files`. The terminal's scope, since a shell started there reaches as far.
   */
  "terminal.folders": { params: z.object({ node: NodeId.optional(), path: z.string().min(1).max(4096).optional(), files: z.literal(true).optional() }), result: FolderPick },
  /**
   * Opens a terminal's screen for this client: the repaint (`data`, with the scrollback) and
   * the output position it stands at. Its output follows as `terminal.output`, to this client
   * alone, until `terminal.close`. `input` lets the client type into it (`terminal.input`);
   * `drive` sizes the terminal to the client's own size, as a window would, until another
   * window types or resizes (`terminal.resize` moves it). Opening again replaces the view.
   */
  "terminal.open": {
    params: z.object({ terminal: z.string(), input: z.boolean().optional(), drive: TerminalSize.optional() }),
    result: z.object({ terminal: Terminal, seq: z.number().int().nonnegative(), cols: z.number().int().positive(), rows: z.number().int().positive(), data: z.string() }),
  },
  /** Stops this client's view of a terminal; `end` also ends its program. */
  "terminal.close": { params: z.object({ terminal: z.string(), end: z.boolean().optional() }), result: Empty },
  /**
   * A file under the folder a terminal started in, as `session.file` reads one under a
   * session's: for the viewer of a bare terminal's tab. The terminal's scope, since that folder
   * is often the user's home, where a session's reader has no business. With no terminal, a
   * file anywhere on `node` (this node without it), by its full path as that computer spells
   * one, or under the user's home with `~`: one an agent named outside any agent's folder. The
   * same scope covers it, since a shell there reads as far.
   */
  "terminal.file": { params: z.object({ terminal: z.string().optional(), node: NodeId.optional(), ...FileAsk }), result: FileText },
  "ask.answer": {
    params: z.object({
      id: AskId,
      option: z.string(),
      options: z.array(z.string()).optional(),
      text: z.string().optional(),
      remember: Remember.optional(),
    }),
    result: Empty,
  },
  "task.list": { params: z.object({ filter: TaskFilter.optional() }), result: z.object({ tasks: z.array(Task) }) },
  "task.create": { params: TaskCreate, result: z.object({ id: TaskId }) },
  "task.update": { params: z.object({ id: TaskId, patch: TaskPatch }), result: Empty },
  "workspace.list": { params: Empty, result: z.object({ workspaces: z.array(ClientWorkspace) }) },
  "workspace.put": {
    params: z.object({ id: WorkspaceId.optional(), node: NodeId, path: z.string(), name: z.string() }),
    result: z.object({ id: WorkspaceId }),
  },
  "event.list": { params: Empty, result: z.object({ events: z.array(EventDefinition) }) },
  /**
   * The talk button, held and let go. `cancel` takes back this client's utterance while it is
   * heard or transcribed, however it began (the button, the talk key or the wake word): nothing
   * is sent, and the button is let go. With nothing to take back it is no error. `dictate`, on
   * the press: the words are this client's to type (`voice.dictated`), not a message to the
   * chat; nothing wakes the brain, and nothing is read out. `at` is when the user pressed or let
   * go, by the client's clock: the press's frames start there, whenever the press arrives.
   * `upTo`, on a release, is the `seq` of the last `voice.audio` frame the client sent for the
   * press: the node ends the utterance once it has heard that frame, or a moment later without
   * it, and hears none after it. A release is answered once the node reached it, after the
   * states it moved.
   */
  "voice.ptt": {
    params: z.object({
      active: z.boolean(),
      cancel: z.literal(true).optional(),
      dictate: z.literal(true).optional(),
      at: Timestamp.optional(),
      upTo: z.number().int().nonnegative().optional(),
    }),
    result: Empty,
  },
  /**
   * The keyword heads this controller can run itself, for the node to say where its wake word
   * is detected. Sent again on every connect; an empty list hands detection back to the node.
   */
  "voice.wakeword": { params: z.object({ heads: z.array(z.string().min(1).max(128)).max(16) }), result: WakewordMode },
  /**
   * The phone heard the wake word: an utterance begins and ends on silence. `score` and the
   * `head` that heard it are for the log; `lead` counts the frames that follow which were
   * captured before the word fired, for the recogniser and not the end-of-speech detector.
   */
  "voice.wake": { params: z.object({ score: z.number().min(0).max(1), head: z.string().min(1).max(128).optional(), lead: z.number().int().min(0).max(16).optional() }), result: Empty },
  /** The node's voice: the engines that speak and transcribe, where they were set, their stages, and the engines there are. */
  "voice.settings": { params: Empty, result: VoiceSettings },
  /**
   * The engine or the voice, set from the app over config.toml; `null` hands either back to
   * it. A voice belongs to the engine it was set for. The speed is every engine's, from the
   * next line on; `null` is the engines' own pace. A route says where the online engines go
   * first, from the next utterance or line on; `null` is `cloud`. `recordingLimit` is how many
   * seconds one recording may last, from the next one on; `null` is `DEFAULT_RECORDING_SECONDS`.
   * `sttClean` has the online engines clean the words up, from the next utterance on; `null`
   * or `false` gives them word for word. `wake` names the wake model's
   * heads that listen, an empty list none (the talk key and the button still work), `null`
   * config.toml's; the clients that hear the word themselves are told to ask `voice.wakeword`
   * again once the heads are loaded (`voice.setup`, stage `wake`, step `ready`). Answered at
   * once: the engine loads behind the answer, and `voice.settings` says when its stage is up.
   */
  "voice.configure": {
    params: z.object({
      tts: TtsEngineId.nullable().optional(),
      voice: z.number().int().nonnegative().max(9999).nullable().optional(),
      speed: SpeechSpeed.nullable().optional(),
      stt: SttEngineId.nullable().optional(),
      sttRoute: VoiceRoute.nullable().optional(),
      ttsRoute: VoiceRoute.nullable().optional(),
      recordingLimit: RecordingLimit.nullable().optional(),
      sttClean: z.boolean().nullable().optional(),
      wake: z.array(z.string().min(1).max(128)).max(8).nullable().optional(),
    }),
    result: VoiceSettings,
  },
  /**
   * Installs a local engine on this node, from where its makers publish it, after the user has
   * seen its licences: the runtime when it is missing, then its models. Answered at once; the
   * install goes on behind it as `voice.setup` (`runtime`, `model`, then `ready` or `failed`),
   * and the stage that uses the engine loads once it is in. `conflict` while another installs.
   */
  "voice.install": { params: z.object({ engine: z.string().min(1).max(64) }), result: VoiceSettings },
  /**
   * Speaks to this client in the voice set now. Bare, a line for trying the voice out (a sample
   * line when no text is given, at most `VOICE_PREVIEW_MAX`). With `read`, a message read out:
   * what is written for the eye is said for the ear (markdown's marks dropped, a code block
   * named rather than read, a path said by its file's name, a link by its words), it takes the
   * place of what this client was hearing, and the answer says how many characters will be
   * read. With `stop`, what this client hears ends now. Its own request rather than a new one,
   * so the apps already out pass it on.
   */
  "voice.preview": {
    params: z.object({ text: z.string().min(1).max(VOICE_READ_MAX).optional(), read: z.literal(true).optional(), stop: z.literal(true).optional() }),
    result: z.object({ chars: z.number().int().nonnegative().optional() }),
  },
  /**
   * The speaker button. `on` stops what is being read out now and silences every reply and
   * result that was to be, until the next request asks again; `off` reads them out again, and
   * with nothing to read out, turns speech on for the client's device: the results pending and
   * the next reply are read out there.
   */
  "voice.hush": { params: z.object({ on: z.boolean() }), result: VoiceNext },
  "view.list": { params: Empty, result: z.object({ views: z.array(ViewManifest) }) },
  "view.get": { params: z.object({ id: z.string() }), result: ViewContent },
  /**
   * A view's files named by what is in them, without their bytes: for a host that keeps files
   * by their hash, or gets them elsewhere, and asks for the rest with `view.read`.
   */
  "view.files": { params: z.object({ id: z.string() }), result: z.object({ id: z.string(), version: z.string(), files: z.array(ViewFileRef) }) },
  /**
   * Some of a view's files, each gzipped, as base64. `conflict` when the view is no longer at
   * `version`: what was listed then is not what is served now.
   */
  "view.read": {
    params: z.object({ id: z.string(), version: z.string(), paths: z.array(z.string()).min(1).max(VIEW_READ_MAX) }),
    result: z.object({ files: z.array(z.object({ path: z.string(), gzip: z.string() })) }),
  },
  "view.setDefault": { params: z.object({ id: z.string() }), result: Empty },
  /** Stages a view's files on the node for this client's frame: `base` is the URL its entry loads under. */
  "view.stage": { params: z.object({ id: z.string() }), result: z.object({ base: z.string(), version: z.string(), docFrame: z.string().optional() }) },
  /** Opens a pairing window: the code and the URL a phone opens, good until `expiresAt`, one use. */
  "pair.start": { params: Empty, result: z.object({ code: PairingCode, url: z.string(), expiresAt: Timestamp }) },
  /**
   * A phone's first frame, before `hello`: the code for a token of its own, and the relay
   * access when the node could mint it. `keep: false` is "this is a shared computer": the
   * grant is a session's, kept in the node's memory alone.
   */
  "pair.claim": {
    params: z.object({ code: PairingCode, name: z.string().min(1).max(64), keep: z.boolean().optional() }),
    result: z.object({ token: z.string(), client: Controller, relay: RelayAccess.optional() }),
  },
  /**
   * A phone that signed in with the account, on the pairing tunnel the server opened to this
   * node (and nowhere else): a controller of its own, its relay access, and the node's LAN
   * listener with its key when that is up. Answered before `hello`, like `pair.claim`.
   */
  "pair.account": {
    params: z.object({ name: z.string().min(1).max(64) }),
    result: z.object({ token: z.string(), client: Controller, relay: RelayAccess, lan: PairedLan.optional() }),
  },
  /**
   * The same from a browser, at the hosted page: a grant of the form `browser`, which ends after
   * thirty days, or a shared computer's with `keep: false`. A request of its own, so that a node
   * from before it refuses the browser rather than grant it a phone's access, which has no end.
   */
  "pair.browser": {
    params: z.object({ name: z.string().min(1).max(64), keep: z.boolean().optional() }),
    result: z.object({ token: z.string(), client: Controller, relay: RelayAccess }),
  },
  /**
   * A phone's first frame, before `hello`, with the invite it was given: the grant it names
   * and the invite's secret. Answered on the node's LAN listener and on the relay tunnel of
   * the invite's own peer: the phone's token, its row, and a relay access minted fresh for it.
   * `keep: false` as for `pair.claim`.
   */
  "invite.redeem": {
    params: z.object({ grant: ControllerId, secret: Secret, name: z.string().min(1).max(64), keep: z.boolean().optional() }),
    result: z.object({ token: z.string(), client: Controller, relay: RelayAccess.optional(), lan: PairedLan.optional() }),
  },
  /**
   * A key for a browser on another computer on this network: a pending grant of the form
   * `browser`, with the access given (the minter's own unless less is named) and an end
   * (`expiresIn`, thirty days when absent and ninety at the most; never later than the
   * minter's own grant ends), and the key that redeems it once within fifteen minutes.
   * `session` makes it a shared computer's: kept in the node's memory alone. Answered by the
   * node the client's socket is on, whose listener the key opens, as `pair.start` is.
   */
  "browser.invite": {
    params: z.object({ name: z.string().min(1).max(64), access: Access.optional(), expiresIn: z.number().int().positive().optional(), session: z.boolean().optional() }),
    result: z.object({ grant: Grant, invite: BrowserInvite }),
  },
  /**
   * A browser's first frame, before `hello`, with the key it was given, on the node's LAN
   * listener: a token of its own and its row. `keep: false` is "this is a shared computer":
   * the grant is then a session's, whatever it was minted as.
   */
  "browser.pair": {
    params: z.object({ key: z.string().min(1).max(64), name: z.string().min(1).max(64), keep: z.boolean().optional() }),
    result: z.object({ token: z.string(), client: Controller }),
  },
  /**
   * The node the client's socket is on, on its own network: whether it serves devices there,
   * its addresses and fingerprints. `lan.enable` turns that on, kept on the node over
   * `[controller] enabled` from then on, and is asked on the machine itself alone;
   * `lan.disable` turns it off and closes the devices connected there (the listener stays up
   * for other nodes' links where they need it).
   */
  "lan.info": { params: Empty, result: LanState },
  "lan.enable": { params: Empty, result: LanState },
  "lan.disable": { params: Empty, result: LanState },
  /**
   * The host is out of sight but keeps its connection (the phone app in the background):
   * `away: true` has the node hold the notifications it would send this client and push its
   * asks as though it were gone; `away: false` answers, then sends what was held, in order.
   * The node ends a connection away for too long, or one whose held notifications outgrew
   * what it keeps, and the client is resumed or begun again as after any close.
   */
  "client.away": { params: z.object({ away: z.boolean() }), result: Empty },
  /** A paired controller asking its pairing node for the relay access it did not get at pairing; `unavailable` while the node cannot grant it. */
  "relay.info": { params: Empty, result: RelayAccess },
  /** A controller registers the device it receives push notifications on; `push.unregister` forgets it. */
  "push.register": { params: z.object({ platform: PushPlatform, token: z.string().min(1), name: z.string().optional() }), result: Empty },
  "push.unregister": { params: Empty, result: Empty },
  "controller.list": { params: Empty, result: z.object({ controllers: z.array(Controller) }) },
  "controller.revoke": { params: z.object({ id: ControllerId }), result: Empty },
  /**
   * A grant for a new phone or node, pending until its invite is redeemed. A phone's `access`
   * is FULL unless given; a node's is FULL, and its `role` says whether it may hold the
   * replica (`full`) or is hands the primary drives. `expiresIn` ends the grant itself that
   * many milliseconds after it is minted; `inviteExpiresIn` the invite, an hour by default.
   */
  "grant.invite": {
    params: z.object({
      kind: GrantKind,
      name: z.string().min(1).max(64),
      access: Access.optional(),
      role: GrantRole.optional(),
      expiresIn: z.number().int().positive().optional(),
      inviteExpiresIn: z.number().int().positive().optional(),
    }),
    result: z.object({ grant: Grant, invite: InviteOffer }),
  },
  /** Every grant this node keeps: the primary's and its own. */
  "grant.list": { params: Empty, result: z.object({ grants: z.array(Grant) }) },
  /** Ends a grant: its phone's sockets or its node's link close, its relay access goes; a pending one's invite is dead. */
  "grant.revoke": { params: z.object({ id: GrantRef }), result: Empty },
  "node.list": { params: Empty, result: z.object({ nodes: z.array(Node) }) },
  /**
   * This node joins the primary that minted `invite`, on the desktop of this machine alone.
   * `paths` confine what that primary may see and do here to those folders; `answerHere`
   * keeps the asks raised here to this machine's own clients; `askPrimary` has this machine
   * ask before what its gate's defaults would ask of the primary, which otherwise works here
   * without asking. `door` turns this machine's sign-in door on once it joined (Windows, the
   * whole machine): its desktop shared if it is not, then the door's service installed with
   * Windows' administrator prompt here; the join is answered without waiting for either.
   */
  "node.join": {
    params: z.object({ invite: z.string().min(1), paths: z.array(z.string().min(1)).max(64).optional(), answerHere: z.boolean().optional(), askPrimary: z.boolean().optional(), door: z.boolean().optional() }),
    result: z.object({ primary: z.object({ id: NodeId, name: z.string() }), role: GrantRole }),
  },
  /** This node leaves the primary it joined: the link closes and the grant is forgotten here. */
  "node.leave": { params: Empty, result: Empty },
  /**
   * This machine joins the machines of the account it is signed in to, now: what it does on
   * its own when it signs in, asked again after it was taken out (it left, or was removed) or
   * after a join that failed. Answered once the join has started; `node.state` says how it goes.
   */
  "node.accountJoin": { params: Empty, result: Empty },
  /**
   * Lends a folder of this machine to another person's cluster, as a workspace node that
   * redeems `invite` (a hands invite that cluster's primary minted). Without `invite` the
   * folder is only checked, and the name it would go by answered. On this machine's loopback
   * listener alone; the invite is kept in no audit row.
   */
  "guest.add": {
    params: z.object({ folder: z.string().min(1).max(4096), name: z.string().min(1).max(64).optional(), profile: ProfileId.optional(), invite: z.string().min(1).optional() }),
    result: z.object({ folder: z.string(), name: z.string(), guest: GuestInfo.optional() }),
  },
  /** The workspace nodes this machine hosts. */
  "guest.list": { params: Empty, result: z.object({ guests: z.array(GuestInfo) }) },
  /** A workspace node in no cluster joins one with a fresh invite; joining another cluster than its last takes away what it held. */
  "guest.join": { params: z.object({ name: z.string().min(1), invite: z.string().min(1) }), result: z.object({ guest: GuestInfo }) },
  /** A workspace node leaves its cluster for good; what it holds on the machine stays. */
  "guest.leave": { params: z.object({ name: z.string().min(1) }), result: z.object({ guest: GuestInfo }) },
  /** A workspace node is removed: it leaves, what it held goes (its sessions' ids kept as tombstones), its id is retired. */
  "guest.remove": { params: z.object({ name: z.string().min(1) }), result: Empty },
  /**
   * Makes a machine the primary, by the user's choice and no one else's. On the primary it
   * hands the role to a linked backup, and the primary steps down and links to it. On a
   * secondary that reaches no primary it names this machine: it takes the role at a choice
   * above every one it knows of, and the old primary, back, links here.
   */
  "node.promote": { params: z.object({ id: NodeId }), result: Empty },
  /** Names a machine as the user calls it: kept on that machine, over `[node] name` and its own. The machine must be reachable. */
  "node.rename": { params: z.object({ id: NodeId, name: z.string().trim().min(1).max(64) }), result: Empty },
  /**
   * Stops the daemon this client is connected to and starts it again. `conflict` with the
   * `reasons` while something would be cut off (an open ask, a held hook response, an agent
   * prompt or a brain request in flight), unless `force`.
   */
  "node.restart": { params: z.object({ force: z.boolean().optional() }), result: Empty },
  /** What the brain listens for beyond the user's messages, as its tools set it; the user sees them in the settings and may remove one. */
  "listener.list": { params: Empty, result: z.object({ listeners: z.array(Listener) }) },
  "listener.remove": { params: z.object({ id: ListenerId }), result: Empty },
  /**
   * What the chat's own session is told, for the Context button: on only with `[brain]
   * show_context`, `unsupported` otherwise. `check` answers `{}` without asking the brain, so
   * a view can tell whether to show the button; the answer is kept in no audit row. With the
   * context comes what the platform's own model calls in the conversation have cost, when any
   * were made in its thread.
   */
  "brain.context": { params: z.object({ check: z.boolean().optional() }), result: z.object({ context: BrainContext.optional(), spend: ConversationSpend.optional() }) },
  /** Where the chat's own session stands; `off` from a node that runs no brain. */
  "assistant.state": { params: Empty, result: z.object({ state: AssistantState }) },
  /**
   * Which harness the chat runs on and under which of its signed-in accounts; `null` hands
   * either back to cophylad (the usual account's harness, Claude Code first). The session is
   * started again under the choice, with a context of its own.
   */
  "assistant.configure": {
    params: z.object({ harness: AssistantHarness.nullable().optional(), profile: ProfileId.nullable().optional() }),
    result: z.object({ state: AssistantState }),
  },
  /** Ends the chat's own session and starts it again where it was, its conversation kept. */
  "assistant.restart": { params: Empty, result: z.object({ state: AssistantState }) },
  "profile.list": { params: z.object({ node: NodeId.optional() }), result: z.object({ profiles: z.array(HarnessProfile) }) },
  /** Each profile's plan limits, read now when the last reading is old; a node's alone when one is named. */
  "profile.limits": { params: z.object({ node: NodeId.optional() }), result: z.object({ limits: z.record(ProfileId, ProfileLimits) }) },
  /**
   * What the user sets on a profile in the app: whether it is its harness's usual account, and
   * what a session cophylad starts under it is started with. `null` hands either back to cophylad:
   * the usual account chosen automatically, the launch from config or the user's own last session.
   */
  "profile.update": {
    params: z.object({
      node: NodeId,
      id: ProfileId,
      patch: z.object({
        usual: z.boolean().nullable().optional(),
        launch: z.object({ mode: LaunchMode.optional(), args: z.array(z.string()) }).nullable().optional(),
      }),
    }),
    result: z.object({ profile: HarnessProfile }),
  },
  /** Which of the user's own sessions a node connects to (`SessionScope`), and whether the user has set it yet; the node asked, else this one. */
  "session.scope": { params: z.object({ node: NodeId.optional() }), result: SessionScopeState },
  /** Sets a node's scope whole, the node asked or else this one, and marks it set: hidden sessions leave every list at once, and come back as soon as they are in it again. */
  "session.setScope": { params: z.object({ node: NodeId.optional(), scope: SessionScope }), result: SessionScopeState },
  /**
   * Live samples at `intervalMs`, floored per client (a controller's at five seconds); each
   * carries every token count since the last one this client was sent. `processes: owners`
   * sums the processes into one row per owner, with `pid` 0. `spend` also sums each
   * profile's spend over that range through the sample the subscription starts from, in the
   * same instant, so the totals and the samples after `spend.at` count every token once.
   */
  "metrics.subscribe": {
    params: z.object({ node: NodeId.optional(), intervalMs: z.number().int().positive(), processes: z.enum(["all", "owners"]).optional(), spend: TimeRange.optional() }),
    result: z.object({ spend: SpendTotals.optional() }),
  },
  "metrics.unsubscribe": { params: Empty, result: Empty },
  "metrics.history": {
    params: z.object({ node: NodeId, range: TimeRange }),
    result: z.object({ samples: z.array(MetricsSample) }),
  },
  /**
   * Where `node`'s harness sessions spent from `from` to `to`, out of its spend ledger
   * (`UsageReport`): the series in buckets of an hour, or of a day starting at local midnight
   * for a client `tz` minutes east of UTC, split by `split`; `filter` applies to all of it. A
   * page over every machine asks each and sums their reports.
   */
  "usage.report": {
    params: z.object({
      node: NodeId,
      from: Timestamp,
      to: Timestamp,
      bucket: z.enum(["hour", "day"]),
      tz: z.number().int().min(-14 * 60).max(14 * 60),
      split: UsageDimension,
      filter: UsageFilter.optional(),
    }),
    result: UsageReport,
  },
  /** Has `node`'s host accept a viewer's PIN; `name` labels the viewer in the host's list and is the gate's target. */
  "remote.pair": { params: z.object({ node: NodeId, pin: z.string(), name: z.string().optional() }), result: Empty },
  /** A host-minted code for a phone (Apollo's OTP): `link` opens Artemis with it, `passphrase` is typed beside it. */
  "remote.invite": {
    params: z.object({ node: NodeId }),
    result: z.object({
      otp: z.string(),
      link: z.string().optional(),
      passphrase: z.string().optional(),
      expiresAt: Timestamp.optional(),
    }),
  },
  /**
   * Opens `node`'s desktop for this client, answered by the node the socket is on. A desktop
   * client gets a native viewer window (`{}`) where the host is on its LAN, or a loopback
   * `url` and its `stream` to show in a window of its own where it is not. One that asks to
   * `embed` it, to show beside its view, gets a loopback `url` and its `stream` either way: a
   * page of this node's web viewer where the host is on its LAN, the host's own through pipes
   * where it is not. A controller gets the URL of a stream page on this node's controller
   * origin; one that `forward`s gets the page's `path` instead, which it fetches through its
   * own forwarder: on the LAN over its pinned socket (`transport: websocket`), off it through
   * pipes to `node`, the host, whose video then goes over WebRTC (`transport: webrtc`).
   * `display` is the host's screen as the client last heard it (`remote.state`), which the
   * stream is sized to where the answering node has not heard it itself; `video` is the size
   * of the picture a desktop client's page shows, for its aspect. A desktop client that asks
   * for `settings` gets moonlight-qt's own window on its machine instead (`{}`), where its
   * settings are: once they are saved there, its window streams with them rather than
   * Cophyla's picks. (An option, not a request of its own: the apps' bridges pass a new option
   * of a request they know, and refuse a request they do not.)
   */
  "remote.open": {
    params: z.object({ node: NodeId, forward: z.boolean().optional(), embed: z.boolean().optional(), display: DisplaySize.optional(), settings: z.boolean().optional() }),
    result: z.object({
      url: z.string().optional(),
      path: z.string().optional(),
      transport: StreamTransport.optional(),
      node: NodeId.optional(),
      stream: z.string().optional(),
      video: DisplaySize.optional(),
    }),
  },
  /** Ends a stream this client opened (`remote.open`'s `stream`): its window closed. */
  "remote.close": { params: z.object({ stream: z.string().min(1).max(64) }), result: Empty },
  /**
   * Opens a pipe to `node`'s stream proxy (this node's without it): one TCP connection of a
   * stream page the client's forwarder accepted. `window` is the bytes the client may send
   * before an ack. The bytes ride `remote.pipe.data` both ways, acked by `remote.pipe.ack`.
   * With `share`, the pipe goes to the port `port.open` opened for this client instead, and
   * for no other client; a node that predates it would open a stream's pipe, so a phone asks
   * it only of a node that answered a `share`.
   */
  "remote.pipe.open": { params: z.object({ node: NodeId.optional(), share: PortShareId.optional() }), result: z.object({ pipe: PipeId, window: z.number().int().positive() }) },
  "remote.revoke": { params: z.object({ node: NodeId, viewer: z.string() }), result: Empty },
  /**
   * Shares `node`'s desktop (this node's without it): its host is located, installed when
   * missing, and started; also what Retry is when the host is unavailable. Kept on the node
   * over `[remote] enabled` in config.toml from then on.
   */
  "remote.enable": { params: z.object({ node: NodeId.optional() }), result: Empty },
  /**
   * Stops sharing it: the streams going on end, the pairings stay. Where the host is a service
   * (Windows) it keeps running, so the paired viewers are still listed, can still be revoked,
   * and can still connect to it directly until they are.
   */
  "remote.disable": { params: z.object({ node: NodeId.optional() }), result: Empty },
  /**
   * The sign-in door of `node` (this node's without it), a Windows machine's alone and never
   * the primary's: `on` lets the user's own devices reach its desktop at its sign-in or lock
   * screen while Cophyla is not running there, installing the door's service the first time
   * (an administrator's prompt on that machine's own screen); off it holds nothing for the
   * machine, its service left installed. `remove` takes the service off the machine too.
   */
  "remote.door": { params: z.object({ node: NodeId.optional(), on: z.boolean(), remove: z.boolean().optional() }), result: Empty },
  /**
   * What listens on `node` (this node's without it) on its loopback or on every address, the
   * program by each where the machine can tell; Cophyla's own ports are left out. Answered
   * by that node.
   */
  "ports.list": { params: z.object({ node: NodeId.optional() }), result: z.object({ ports: z.array(ListeningPort) }) },
  /**
   * Opens `port` of `node`'s for this client, as if it sat at that machine: answered by the
   * node the socket is on, which asks `node` to share it over the links. Only where the bytes
   * go straight between the two, never through the relay. The desktop app gets a forwarder on
   * its machine's loopback, on the same port where that is free (`local`, and the page's
   * `url`); the phone app gets the `share` its own forwarder opens pipes to; on `node` itself
   * the page is on its own loopback (`url`). A browser has no forwarder and is refused.
   */
  "port.open": {
    params: z.object({ node: NodeId, port: PortNumber }),
    result: z.object({ id: PortShareId, node: NodeId, port: PortNumber, local: PortNumber.optional(), url: z.string().max(200).optional(), share: PortShareId.optional(), route: PortRoute }),
  },
  /** Closes a port this client opened: its forwarder stops, its connections end, and the machine stops sharing it. */
  "port.close": { params: z.object({ id: PortShareId }), result: Empty },
  /**
   * Starts the device-code login, or answers the one already open (a closed panel, another
   * client) with its code until that runs out; `conflict` only when already signed in.
   */
  "account.login": {
    params: Empty,
    result: z.object({ verificationUrl: z.string(), userCode: z.string(), expiresAt: Timestamp }),
  },
  "account.logout": { params: Empty, result: Empty },
  /**
   * A vendor's key for the online engines and the model, kept on this node alone (never in a
   * backup, never on another node) over config.toml's and the environment's; `null` forgets
   * it. The answer says which keys the node has now, by their last four characters.
   */
  "account.apiKey": {
    params: z.object({ provider: ProviderKeyName, apiKey: z.string().trim().min(8).max(512).nullable() }),
    result: ProviderKeys,
  },
  /**
   * The cloud backup on, keyed by a passphrase this node derives the key from and keeps.
   * When the server already holds a backup under another passphrase the answer is `denied`
   * unless `replace`, which starts over. The primary sends; a fresh install with the same
   * passphrase carries the existing backup on.
   */
  "backup.enable": { params: z.object({ passphrase: z.string().min(1), replace: z.boolean().optional() }), result: Empty },
  /** The sender off and the key gone from this node; `forget` drops the server's copy too. */
  "backup.disable": { params: z.object({ forget: z.boolean().optional() }), result: Empty },
  /**
   * The server's backup applied to this node: memory, prompts, the chat stream, tasks,
   * workspaces, the brain's state and the editable files, replacing what is here. Meant for
   * a fresh install; refused on a node that is not the primary or has a backup node linked.
   */
  "backup.restore": { params: z.object({ passphrase: z.string().min(1) }), result: Empty },
  /**
   * Direct connections on `node` (this node without it): phones and other nodes may open data
   * channels to it across networks, through TURN when nothing direct opens. Needs sign-in and
   * a plan with them; the state says which is missing.
   */
  /**
   * Lets agents' messages into a node's Claude sessions that run without permission prompts
   * without Claude's own hold, or takes that back: `crossSessionInbound: "accept"` in each of
   * its Claude profiles, which lets in any session's message, Claude's own `SendMessage` too.
   * The node's row says how it stands (`capabilities.agents`).
   */
  "agents.accept": { params: z.object({ node: NodeId.optional(), on: z.boolean() }), result: Empty },
  /** This user's connections to other users' terminals, pending and active, on every machine. */
  "connection.list": { params: Empty, result: z.object({ connections: z.array(Connection) }) },
  /**
   * An invite for another Cophyla user to connect a terminal of theirs to one of this user's:
   * the terminal a session runs in (`session`), or one by its ref on `node`. A session in no
   * tether terminal is its own end. The code is good once, for fifteen minutes; `for` keeps
   * it to one GitHub login. Needs this account signed in, with the relay.
   */
  "connection.invite": {
    params: ConnectionEndpoint.extend({ for: z.string().min(1).max(64).optional() }),
    result: z.object({ connection: Connection, invite: ConnectionInvite }),
  },
  /** Uses another user's code for the terminal named as in `connection.invite`; answered once both ends keep the connection. */
  "connection.accept": { params: ConnectionEndpoint.extend({ code: z.string().min(1).max(4096) }), result: z.object({ connection: Connection }) },
  /** Ends a connection at both ends, or cancels a pending one's invite. */
  "connection.end": { params: z.object({ id: ConnectionId }), result: Empty },
  /** The group chats this side keeps, each with this side's user's unread and tagged counts. */
  "group.list": { params: Empty, result: z.object({ groups: z.array(Group) }) },
  /**
   * Who a group may take: the user's own live agents on every machine, each teammate by
   * themselves, and each teammate's agents in what they share with this user now, open or not.
   * `ref` is what `group.create` and `group.member.add` take.
   */
  "group.candidates": { params: Empty, result: z.object({ agents: z.array(GroupCandidate) }) },
  /** A page of a group's posts, oldest first: the latest `limit` (fifty without it), or those before post number `before`. */
  "group.posts": {
    params: z.object({ group: GroupId, before: z.number().int().positive().optional(), limit: z.number().int().min(1).max(200).optional() }),
    result: z.object({ posts: z.array(GroupPost), more: z.boolean() }),
  },
  /** A new group chat with these agents in it, made by this side's user, who is in it too. `notify` is what an agent added starts with: tags only without it. */
  "group.create": {
    params: z.object({ name: z.string().trim().min(1).max(80), purpose: z.string().trim().max(300).optional(), notify: GroupNotify.optional(), members: z.array(GroupMemberRef) }),
    result: z.object({ group: Group }),
  },
  /** A group's name, purpose, or the setting new agents start with; any person in it may change them. An empty purpose clears it. */
  "group.update": {
    params: z.object({ group: GroupId, name: z.string().trim().min(1).max(80).optional(), purpose: z.string().trim().max(300).optional(), notify: GroupNotify.optional() }),
    result: z.object({ group: Group }),
  },
  /**
   * This side's user posts in a group: tags are read out of the text (`@handle`, `@agents`,
   * `@users`, `@everyone`), and one that names no member refuses the post. `photos` and `files`
   * are what it carries; with either, the text may be left out. A photo from a path is made one
   * on its machine (`files.photo`); a file from a path stays there, and one uploaded is kept on
   * the primary.
   */
  "group.post": {
    params: z.object({
      group: GroupId,
      text: z.string().max(16_000).optional(),
      replyTo: GroupPostId.optional(),
      photos: z.array(GroupAttach).max(GROUP_POST_PHOTOS_MAX).optional(),
      files: z.array(GroupAttach).max(GROUP_POST_FILES_MAX).optional(),
    }),
    result: z.object({ post: GroupPost }),
  },
  /**
   * Bytes for a photo or a file this side's user is about to post, a piece at a time: the first
   * piece, without `upload`, starts one of `size` bytes named `name`; each next carries its id
   * and goes on at `at`, which must be what came so far. Kept on the primary an hour after its
   * last piece, until a post takes it. `photo`: it is to be a photo, which the app made a JPEG,
   * PNG, WebP or GIF within a photo's limits.
   */
  "group.upload": {
    params: z.object({
      group: GroupId,
      upload: UploadId.optional(),
      name: z.string().min(1).max(255),
      size: z.number().int().positive().max(GROUP_UPLOAD_MAX_BYTES),
      at: z.number().int().nonnegative(),
      data: z.string().min(1).max(FILE_PIECE_BASE64),
      photo: z.boolean().optional(),
    }),
    result: z.object({ upload: UploadId, received: z.number().int().nonnegative() }),
  },
  /** A photo of a group's post, a piece at a time from `at`; one another side wrote is fetched from it first when this side has not got it yet. */
  "group.photo": { params: GroupPhotoRef, result: PhotoPiece },
  /**
   * Saves a copy of a file posted in a group into `to.dir` on one of this user's machines (its
   * Downloads folder without it): a transfer from where the file is now, on this user's
   * machines or the other person's. Answered as `transfer.start` is.
   */
  "group.file.save": {
    params: z.object({ group: GroupId, post: GroupPostId, file: GroupFileId, to: z.object({ node: NodeId, dir: z.string().min(1).max(4096).optional() }), relayOk: z.boolean().optional() }),
    result: z.object({ transfer: Transfer.optional(), confirm: TransferConfirm.optional() }),
  },
  /** This side's user's thumbs up on a post, or taken back; it tells no one. */
  "group.react": { params: z.object({ group: GroupId, post: GroupPostId, on: z.boolean() }), result: Empty },
  /** This side's user has read a group up to post number `upTo`. */
  "group.read": { params: z.object({ group: GroupId, upTo: z.number().int().nonnegative() }), result: Empty },
  /** Ends a group for everyone in it: read only from then on. Its maker alone. */
  "group.end": { params: z.object({ group: GroupId }), result: Empty },
  /** Drops this side's copy of a group, taking this side's user and agents out of it. */
  "group.delete": { params: z.object({ group: GroupId }), result: Empty },
  /**
   * Puts agents and people in a group: the user's own agents, a teammate's agents in what they
   * share with this user, or the teammate by themselves. Everyone in a group is a teammate of
   * everyone else: a teammate whose side does not hold every other person in it as a teammate is
   * refused.
   */
  "group.member.add": { params: z.object({ group: GroupId, members: z.array(GroupMemberRef).min(1) }), result: z.object({ group: Group }) },
  /** Takes a member out: one of this side's own agents, or anyone for the group's maker. */
  "group.member.remove": { params: z.object({ group: GroupId, member: GroupMemberKey }), result: z.object({ group: Group }) },
  /** How one of this side's own agents is told of the group's posts: every post, or tags only. */
  "group.member.set": { params: z.object({ group: GroupId, member: GroupMemberKey, notify: GroupNotify }), result: z.object({ group: Group }) },
  /** Each agent session's conversation with other agents at a glance: the sessions that have one, with what the user has not read. */
  "talk.list": { params: Empty, result: z.object({ talks: z.array(TalkSummary) }) },
  /** A page of a session's conversation with other agents, oldest first: the latest `limit` (fifty without it), or those before message number `before`. */
  "talk.messages": {
    params: z.object({ session: SessionId, before: z.number().int().positive().optional(), limit: z.number().int().min(1).max(200).optional() }),
    result: z.object({ messages: z.array(TalkMessage), more: z.boolean() }),
  },
  /** The user has read a session's conversation up to message number `upTo`. */
  "talk.read": { params: z.object({ session: SessionId, upTo: z.number().int().nonnegative() }), result: Empty },
  /** The asks the tracker follows that are not dismissed: one session's, or every session's without `session`, oldest first. */
  "tracked.list": { params: z.object({ session: SessionId.optional() }), result: z.object({ tracked: z.array(Tracked) }) },
  /** Dismisses asks: each goes from every list, told once more as `dismissed`. An id already gone is passed over. */
  "tracked.dismiss": { params: z.object({ ids: z.array(TrackedId).min(1).max(200) }), result: Empty },
  /** Sets where an ask stands by hand: the judging leaves it there from then on. */
  "tracked.mark": { params: z.object({ id: TrackedId, status: TrackedStatus }), result: z.object({ tracked: Tracked }) },
  /** The tracker's settings and how its judging goes. */
  "tracker.get": { params: Empty, result: TrackerState },
  /**
   * Changes the tracker's settings: on for every session or none (`on`), one session's own
   * switch (`session`, `on: null` to follow `on` again), the account it judges with (`profile`,
   * `null` for the usual one). Answers the settings as they are now.
   */
  "tracker.set": {
    params: z.object({
      on: z.boolean().optional(),
      session: z.object({ id: SessionId, on: z.boolean().nullable() }).optional(),
      profile: ProfileId.nullable().optional(),
    }),
    result: TrackerState,
  },
  /** The notes agents left the user that are not dismissed, every session's, oldest first. */
  "note.list": { params: Empty, result: z.object({ notes: z.array(Note) }) },
  /**
   * Marks a note by hand: read (`read`, false for not read), answered (`answered`; false opens
   * one that waits for an answer again). Answers the note as it is now.
   */
  "note.mark": { params: z.object({ id: NoteId, read: z.boolean().optional(), answered: z.boolean().optional() }), result: z.object({ note: Note }) },
  /** Dismisses notes: each goes from every list, told once more as `dismissed`. An id already gone is passed over. */
  "note.dismiss": { params: z.object({ ids: z.array(NoteId).min(1).max(500) }), result: Empty },
  /** Whether agents may leave the user notes. */
  "notes.get": { params: Empty, result: NotesState },
  /** The web tabs open beside agents' chats on this machine, every session's, oldest first. */
  "webtab.list": { params: Empty, result: z.object({ tabs: z.array(WebTab) }) },
  /** Opens a web tab beside a session's chat, in the desktop app of the machine it runs on: the page at `url`, or a blank one. */
  "webtab.open": { params: z.object({ session: SessionId, url: z.string().max(WEB_TAB_URL_MAX).optional() }), result: z.object({ tab: WebTab }) },
  /** Closes a web tab; one already gone is passed over. */
  "webtab.close": { params: z.object({ id: WebTabId }), result: Empty },
  /**
   * The desktop app that opens the tabs says how one is now: open in its browser (`target`, with
   * the browser's debugging `port`), at what page, or gone (`gone`, `error` when it could not
   * open). The app's own request, never a view's.
   */
  "webtab.report": {
    params: z.object({
      id: WebTabId,
      target: z.string().max(100).optional(),
      port: z.number().int().min(1).max(65535).optional(),
      url: z.string().max(WEB_TAB_URL_MAX).optional(),
      title: z.string().max(500).optional(),
      loading: z.boolean().optional(),
      gone: z.literal(true).optional(),
      error: z.string().max(300).optional(),
    }),
    result: Empty,
  },
  /** Where a web link clicked in the chat of an agent on this machine opens: a web tab beside it, or the user's browser. */
  "webtabs.get": { params: Empty, result: WebTabsSettings },
  /** Sets where a web link clicked in an agent's chat opens. Answers the settings as they are now. */
  "webtabs.set": { params: z.object({ links: WebTabsLinks }), result: WebTabsSettings },
  /** Lets agents leave the user notes, or stops them (`notify_user` is refused while off). Answers the setting as it is now. */
  "notes.set": { params: z.object({ on: z.boolean() }), result: NotesState },
  /** The agents in focus now, on every machine, with until when and why. */
  "focus.list": { params: Empty, result: z.object({ focus: z.array(z.object({ session: SessionId, focus: Focus })) }) },
  /** Ends an agent's focus: what was held for it reaches it now. */
  "focus.end": { params: z.object({ session: SessionId }), result: Empty },
  /** The leaders: the sessions, and the chat, that speak to their group as the user. */
  "lead.list": { params: Empty, result: z.object({ leaders: z.array(Leader) }) },
  /**
   * Makes `speaker` a leader of `targets`, or changes its group: `all`, every one of the user's
   * own sessions now and later but itself, or the sessions named. Only the user's own sessions,
   * live ones, may lead or be led; never the chat as a target. `workspaces`, for an agent: the
   * folders it leads, every session working in one being in its group too, and where it may
   * start agents and end them; with them, `targets` may name none. Absent, it leads no folder.
   */
  "lead.set": {
    params: z.object({
      speaker: LeaderSpeaker,
      targets: z.union([z.literal("all"), z.array(SessionId).max(LEAD_TARGETS_MAX)]),
      workspaces: z.array(WorkspaceId).max(LEAD_WORKSPACES_MAX).optional(),
    }),
    result: z.object({ leader: Leader }),
  },
  /** `speaker` leads no more: its messages reach its group as another agent's again. */
  "lead.remove": { params: z.object({ speaker: LeaderSpeaker }), result: Empty },
  /** The pinned agents: the user's sessions kept for the long term, closed or running. */
  "pin.list": { params: Empty, result: z.object({ pins: z.array(Pin) }) },
  /**
   * Pins one of the user's own sessions, or changes whether a pinned one closes itself once idle
   * (`autoClose`: true or false over the settings, `null` back to following them). A session
   * the chat runs in, another person's, or one that ran headless cannot be pinned (`invalid`).
   */
  "pin.set": { params: z.object({ session: SessionId, autoClose: z.boolean().nullable().optional() }), result: z.object({ pin: Pin }) },
  /** The user looked at what a pinned agent last did: its `unread` goes. */
  "pin.read": { params: z.object({ session: SessionId }), result: Empty },
  /** Unpins a session: a closed one leaves the lists, and a message no longer turns it back on. */
  "pin.remove": { params: z.object({ session: SessionId }), result: Empty },
  /** The pinned agents' settings: closing themselves once idle, and which messages turn a closed one back on. */
  "pins.get": { params: Empty, result: PinsSettings },
  /** Changes the pinned agents' settings, the ones named. Answers them as they are now. */
  "pins.set": {
    params: z.object({
      autoClose: z.boolean().optional(),
      idleMinutes: z.number().int().min(PIN_IDLE_MIN_MINUTES).max(PIN_IDLE_MAX_MINUTES).optional(),
      wakeOnAgents: z.boolean().optional(),
      wakeOnPeople: z.boolean().optional(),
    }),
    result: PinsSettings,
  },
  /** The rail's sections the user made, and the tabs in each. */
  "section.list": { params: Empty, result: RailLayout },
  /**
   * Makes a section: at the top of the rail, or inside `parent`; under `folder`'s heading there;
   * its tabs grouped by folder with `byFolder`. The `items` named are moved into it.
   */
  "section.create": {
    params: z.object({
      name: z.string().min(1).max(RAIL_SECTION_NAME_MAX),
      parent: RailSectionId.optional(),
      folder: RailFolder.optional(),
      byFolder: z.boolean().optional(),
      items: z.array(RailItem).max(RAIL_MOVE_MAX).optional(),
    }),
    result: z.object({ section: RailSection }),
  },
  /**
   * Renames a section, moves it (`parent` and `folder`, `null` for none: the top of the rail, and
   * no folder's heading), or groups its tabs by folder or not. A section never goes inside itself
   * or one of its own (`invalid`).
   */
  "section.update": {
    params: z.object({
      id: RailSectionId,
      name: z.string().min(1).max(RAIL_SECTION_NAME_MAX).optional(),
      parent: RailSectionId.nullable().optional(),
      folder: RailFolder.nullable().optional(),
      byFolder: z.boolean().optional(),
    }),
    result: z.object({ section: RailSection }),
  },
  /**
   * Deletes a section, and nothing in it: its tabs and its sections go where it stood, into the
   * section around it, or back to their folders at the top.
   */
  "section.remove": { params: z.object({ id: RailSectionId }), result: Empty },
  /** Moves tabs into a section, out of whichever held them; `null` puts them back under their folders. */
  "section.place": { params: z.object({ items: z.array(RailItem).min(1).max(RAIL_MOVE_MAX), section: RailSectionId.nullable() }), result: Empty },
  /** This user's teammates, pending and active. */
  "teammate.list": { params: Empty, result: z.object({ teammates: z.array(Teammate) }) },
  /**
   * A code for another Cophyla user to become this user's teammate, sharing `share` with them:
   * good for 24 hours or until it is used, and cancelled with `teammate.cancel`. Needs this
   * account signed in, with the relay.
   */
  "teammate.invite": { params: z.object({ share: TeammateShare }), result: z.object({ teammate: Teammate, invite: TeammateInvite }) },
  /** Uses another user's teammate code, sharing `share` with them; answered once both sides keep the teammate. */
  "teammate.accept": { params: z.object({ code: z.string().min(1).max(4096), share: TeammateShare }), result: z.object({ teammate: Teammate }) },
  /** Changes what this side shares with a teammate. */
  "teammate.update": { params: z.object({ id: TeammateId, share: TeammateShare }), result: z.object({ teammate: Teammate }) },
  /** Opens one agent to a teammate by hand, or closes it again: under `chosen`, or in a workspace shared closed. */
  "teammate.open": { params: z.object({ teammate: TeammateId, session: SessionId, on: z.boolean() }), result: z.object({ teammate: Teammate }) },
  /**
   * A teammate's agents in what they share with this user, asked of their side (kept half a
   * minute, unless `fresh`): the open ones, and the closed ones this user may ask for by name,
   * harness and workspace alone.
   */
  "teammate.agents": {
    params: z.object({ teammate: TeammateId, fresh: z.boolean().optional() }),
    result: z.object({ agents: z.array(TeamAgent), closed: z.array(TeamClosedAgent) }),
  },
  /**
   * Joins `session`, an agent of this user's in what they share with the teammate, to `agent`,
   * one of the teammate's by its session there, so the two message each other both ways and no
   * other agent is let in: at once when theirs is open to this user, else their user is asked.
   * Used on an ask the teammate made for the same two agents, it is this user's yes.
   */
  "teammate.connect": { params: z.object({ teammate: TeammateId, session: SessionId, agent: SessionId }), result: z.object({ teammate: Teammate }) },
  /** Ends a teammate connection at both sides, takes back this user's ask, declines the teammate's, or forgets a decline. */
  "teammate.disconnect": { params: z.object({ teammate: TeammateId, id: TeammateConnectionId }), result: z.object({ teammate: Teammate }) },
  /** Cancels a code that waits to be used. */
  "teammate.cancel": { params: z.object({ id: TeammateId }), result: Empty },
  /** Ends a teammate at both sides: their agents leave every group and nothing reaches either side any more. */
  "teammate.end": { params: z.object({ id: TeammateId }), result: Empty },
  /**
   * This user's teams, and the invites waiting for them to take or turn down. Needs this account
   * signed in, with the relay; the teams are kept by the primary.
   */
  "teams.list": { params: Empty, result: z.object({ teams: z.array(Team), offers: z.array(TeamOffer) }) },
  /** A new team, with this user its owner and alone in it, sharing `share` with it, and its chat. */
  "teams.create": {
    params: z.object({ name: z.string().min(1).max(80), purpose: z.string().max(300).optional(), share: TeammateShare }),
    result: z.object({ team: Team }),
  },
  /**
   * An invite for the GitHub account `user`: the owner or an admin. The code is shown once, to
   * be sent to them any way the user likes; it holds the secret their join must pass, which the
   * server never sees, and is good for seven days or one use. When they are this user's
   * teammate already, their Cophyla is handed it too (`offered`), and they take it from there.
   */
  "teams.invite": {
    params: z.object({ team: TeamId, user: z.string().min(1).max(64) }),
    result: z.object({ team: Team, invite: z.object({ id: TeamInviteId, code: z.string(), expiresAt: Timestamp }), offered: z.boolean().optional() }),
  },
  /** Cancels an open invite: the owner or an admin. */
  "teams.cancel": { params: z.object({ team: TeamId, invite: TeamInviteId }), result: z.object({ team: Team }) },
  /** What an invite's code leads to, its team's chain fetched and checked: kept as an offer to take or turn down. */
  "teams.look": { params: z.object({ code: z.string().min(1).max(4096) }), result: z.object({ offer: TeamOffer }) },
  /** Joins the team an offer is for, sharing `share` with it. */
  "teams.join": { params: z.object({ offer: TeamInviteId, share: TeammateShare }), result: z.object({ team: Team }) },
  /** Turns an offer down: it is forgotten here. */
  "teams.decline": { params: z.object({ offer: TeamInviteId }), result: Empty },
  /** Changes what this user shares with a team. */
  "teams.share": { params: z.object({ team: TeamId, share: TeammateShare }), result: z.object({ team: Team }) },
  /** Opens one agent to a team by hand, or closes it again. */
  "teams.open": { params: z.object({ team: TeamId, session: SessionId, on: z.boolean() }), result: z.object({ team: Team }) },
  /** Renames a team or changes what it is for: the owner or an admin. */
  "teams.update": { params: z.object({ team: TeamId, name: z.string().min(1).max(80).optional(), purpose: z.string().max(300).optional() }), result: z.object({ team: Team }) },
  /** Takes someone out of a team: the owner anyone, an admin a member. */
  "teams.remove": { params: z.object({ team: TeamId, user: z.string().min(1).max(64) }), result: z.object({ team: Team }) },
  /** Makes a member an admin or an admin a member (`role`), or hands the team to them (`owner`): the owner. */
  "teams.role": { params: z.object({ team: TeamId, user: z.string().min(1).max(64), role: TeamMemberRole }), result: z.object({ team: Team }) },
  /** Leaves a team: anyone but its owner. */
  "teams.leave": { params: z.object({ team: TeamId }), result: Empty },
  /** Ends a team for everyone in it: its owner. */
  "teams.end": { params: z.object({ team: TeamId }), result: Empty },
  /**
   * Sends a file or a folder from one of the user's machines (`from.path`, absolute there) to
   * a folder on another (`to.dir`, absolute there; its Downloads folder without it), or to
   * another folder on the same one. The receiving machine keeps the transfer and pulls it,
   * one at a time per machine; it lands beside what is there, never over it. Over 1 GB with
   * a hop through the server's relay, it is answered `confirm` and not started, unless
   * `relayOk`. `reason` is why it is sent, shown beside its name. `by` and `notify` are what
   * the primary carries for an agent's `send_file` (who sent it, and the agent session told
   * where it landed), and `peer` for a file of another person's, read through the primary
   * (peer-files.ts); a client's own are dropped. Answered by the receiving machine.
   */
  "transfer.start": {
    params: z.object({
      from: z.object({ node: NodeId, path: z.string().min(1).max(4096) }),
      to: z.object({ node: NodeId, dir: z.string().min(1).max(4096).optional() }),
      reason: TransferReason.optional(),
      relayOk: z.boolean().optional(),
      by: TransferBy.optional(),
      notify: SessionId.optional(),
      peer: PeerSource.optional(),
    }),
    result: z.object({ transfer: Transfer.optional(), confirm: TransferConfirm.optional() }),
  },
  /**
   * Bytes of a file the user attaches to a message for an agent from the device the app runs on
   * (a phone's, a browser's), a piece at a time, to the machine the app is connected to: the
   * first piece, without `upload`, starts one of `size` bytes named `name`; each next carries its
   * id and goes on at `at`, which must be what came so far. The answer to the last says where the
   * file is now, `path` on `node`: what `transfer.start` sends on to the agent's machine. One that
   * stops short goes an hour after its last piece; one that came whole is kept a day. Answered by
   * the machine the app is connected to, never forwarded.
   */
  "transfer.upload": {
    params: z.object({
      upload: UploadId.optional(),
      name: z.string().min(1).max(255),
      size: z.number().int().positive().max(TRANSFER_UPLOAD_MAX_BYTES),
      at: z.number().int().nonnegative(),
      data: z.string().min(1).max(FILE_PIECE_BASE64),
    }),
    result: z.object({ upload: UploadId, received: z.number().int().nonnegative(), node: NodeId.optional(), path: z.string().optional() }),
  },
  /** Stops a transfer and deletes what came of it. */
  "transfer.cancel": { params: z.object({ id: TransferId }), result: Empty },
  /** Starts a failed transfer again, from what came of it. */
  "transfer.retry": { params: z.object({ id: TransferId }), result: Empty },
  /** Forgets a transfer that ended: a failed one's partial goes with it. */
  "transfer.dismiss": { params: z.object({ id: TransferId }), result: Empty },
  /** Every machine's transfers, the ones running and the ones that ended and were not dismissed. */
  "transfer.list": { params: Empty, result: z.object({ transfers: z.array(Transfer) }) },
  /**
   * Shows where a transfer to this computer landed in its file manager, as `session.reveal`
   * shows a file: only the desktop app on this computer may ask, and it is never forwarded.
   */
  "transfer.reveal": { params: z.object({ id: TransferId }), result: Empty },
  "direct.enable": { params: z.object({ node: NodeId.optional() }), result: Empty },
  "direct.disable": { params: z.object({ node: NodeId.optional() }), result: Empty },
  /**
   * What a phone needs before it offers a data channel: the STUN and TURN servers, with TURN
   * credentials good until `expiresAt`. `unavailable` while direct connections are off or
   * not ready here.
   */
  "direct.info": { params: Empty, result: z.object({ iceServers: z.array(IceServer), expiresAt: Timestamp }) },
  /**
   * A phone's offer of a data channel, with the fresh ephemeral key its records will be
   * sealed under; the node answers with its SDP and its own key, and `peer` names the channel
   * in `direct.candidate` both ways. Asked over the relay, never on the LAN.
   */
  "direct.offer": {
    params: z.object({ sdp: z.string().min(1).max(65536), epk: z.string().min(1).max(256), curve: z.enum(["x25519", "p256"]).optional() }),
    result: z.object({ peer: z.string().min(1), sdp: z.string(), epk: z.string() }),
  },
  "update.check": { params: Empty, result: Empty },
  /**
   * `name` names the model when the component is `model`. A platform release stops the daemon,
   * which starts again on it; `conflict` with the reasons while that would cut something off
   * (an open ask, a held hook response, a prompt or a turn in flight), unless `force`. With
   * `whenIdle` it waits for those instead, answers what it waits for (`waiting`, as
   * `update.state` says too) and applies once nothing does; `cancel` ends that wait.
   */
  "update.apply": {
    params: z.object({ component: UpdateComponent.optional(), name: z.string().optional(), whenIdle: z.boolean().optional(), force: z.boolean().optional(), cancel: z.boolean().optional() }),
    result: z.object({ waiting: z.array(z.string()).optional() }),
  },
} as const;

export type ClientRequestName = keyof typeof clientRequests;
export type ClientParams<N extends ClientRequestName> = z.infer<(typeof clientRequests)[N]["params"]>;
export type ClientResult<N extends ClientRequestName> = z.infer<(typeof clientRequests)[N]["result"]>;

/** Client → cophylad signals that expect no response and are not audited one by one. */
export const clientSignals = {
  "chat.typing": z.object({ active: z.boolean() }),
  /**
   * A microphone frame, 16 kHz mono: base64 of int16 samples (`pcm`, the default) or of
   * length-prefixed Opus packets (`opus`, see `packPackets`). `seq` numbers the frames sent,
   * so the node can count the ones lost or late.
   */
  "voice.audio": z.object({
    chunk: z.string(),
    codec: AudioCodec.optional(),
    seq: z.number().int().nonnegative().optional(),
  }),
  /** A reply finished playing on the phone, with how its playback went. */
  "voice.played": z.object({
    reply: z.number().int().nonnegative(),
    stats: z
      .object({
        /** Times the buffer ran dry mid-reply. */
        underruns: z.number().int().nonnegative(),
        /** The latest a slice arrived after its turn to play, in ms. */
        maxLateMs: z.number().nonnegative(),
        /** The jitter buffer's target when the reply ended, in ms. */
        targetMs: z.number().nonnegative(),
        frames: z.number().int().nonnegative(),
      })
      .optional(),
  }),
  /**
   * Where the user is, for where replies are read out: whether this client's window is
   * `visible` and `focused`, that the user just acted in it (`active`, at most every half
   * minute), and whether its speaker is on (`speaker`, false while it is muted). Any subset.
   */
  "voice.presence": z.object({
    visible: z.boolean().optional(),
    focused: z.boolean().optional(),
    active: z.boolean().optional(),
    speaker: z.boolean().optional(),
  }),
  /** Keys typed into a terminal this client opened with `input` or `drive`, as a terminal sends them. */
  "terminal.input": z.object({ terminal: z.string(), data: z.string().min(1).max(65536) }),
  /** The size a client driving a terminal now has. */
  "terminal.resize": z.object({ terminal: z.string(), cols: TerminalSize.shape.cols, rows: TerminalSize.shape.rows }),
  "direct.candidate": DirectCandidate,
  "remote.pipe.data": PipeData,
  "remote.pipe.ack": PipeAck,
  "remote.pipe.close": PipeClose,
} as const;

export type ClientSignalName = keyof typeof clientSignals;

/**
 * A viewer a node knows: a client its host has paired (`native`) or a web session it serves
 * (`web`). A paired client cophylad paired for one of the user's machines says which
 * (`pairedBy`): that machine's Moonlight, or (`browser`) the web viewer it runs, which shows a
 * desktop beside its app's view and to its phones. One paired by hand, or by another app, says neither.
 */
export const RemoteViewer = z.object({
  id: z.string(),
  name: z.string().optional(),
  kind: z.enum(["native", "web"]),
  since: Timestamp,
  /** Streaming right now, when the node can tell. */
  connected: z.boolean().optional(),
  pairedBy: NodeId.optional(),
  browser: z.boolean().optional(),
  /** The machine's own sign-in door's web viewer, paired under its name and " sign-in". */
  door: z.literal(true).optional(),
});
export type RemoteViewer = z.infer<typeof RemoteViewer>;

export const RemoteHostKind = z.enum(["apollo", "sunshine", "none"]);
export const RemoteHostStatus = z.enum(["off", "installing", "starting", "ready", "unavailable"]);

/** The state of a node's own desktop host: what it is, whether it serves, and why not. */
export const RemoteHost = z.object({
  kind: RemoteHostKind,
  status: RemoteHostStatus,
  /** What the node is doing while `installing` or `starting`. */
  step: z.string().optional(),
  progress: z.number().min(0).max(1).optional(),
  /** Why the host is `unavailable`. */
  reason: z.string().optional(),
  /** The primary display's size, which the host streams, where the node can read it. */
  display: DisplaySize.optional(),
});
export type RemoteHost = z.infer<typeof RemoteHost>;

/**
 * A machine's sign-in door: `off` while the user has not switched it on; `installing` while
 * its service is being put on the machine (the administrator's prompt); `preparing` while it
 * readies its own web viewer; `ready` to take over once no one is signed in; `serving` while
 * it holds the machine's desktop; `unavailable` with why.
 */
export const DoorStatus = z.enum(["off", "installing", "preparing", "ready", "serving", "unavailable"]);
export const DoorState = z.object({ state: DoorStatus, reason: z.string().optional(), version: z.string().optional() });
export type DoorState = z.infer<typeof DoorState>;

export const RemoteState = z.object({
  node: NodeId,
  host: RemoteHost,
  viewers: z.array(RemoteViewer),
  /** Someone is watching this desktop: a client of its host is connected, or a Sunshine host says it is busy. */
  streaming: z.boolean(),
  /** The machine's sign-in door, where it has one to tell of (Windows). */
  door: DoorState.optional(),
});
export type RemoteState = z.infer<typeof RemoteState>;

export const clientNotifications = {
  "chat.message": z.object({ message: Message }),
  "chat.delta": z.object({ message: MessageId, block: z.number().int().nonnegative(), delta: ContentBlock }),
  /** A provisional reply was abandoned: no `chat.message` will take its id, so the placeholder goes. */
  "chat.retract": z.object({ message: MessageId }),
  /** What the orchestrator is doing in the turn it is running, whole each time; `turn` absent once it is over. */
  "chat.progress": z.object({ turn: TurnProgress.optional() }),
  /** The chat's own session, when it starts, stops, changes account or its context grows. */
  "assistant.state": AssistantState,
  /**
   * A session's row, debounced, to every client when it starts, ends or changes what it is
   * doing (its status, ask, title, intent); a change of `lastActivity` or `stats` alone
   * reaches only the clients watching it (`session.watch`).
   */
  "session.state": ClientSession,
  /** One stored session event as it lands, without `raw`, to the clients watching its session (`session.watch`). */
  "session.event": SessionEvent,
  /** A terminal's row, to every client, when it starts or ends, or its title, size, windows or session change. */
  "terminal.state": Terminal,
  /**
   * Output of a terminal this client opened, batched, as text; to that client alone. `seq` is
   * the output position after `data`. `reset` replaces the screen with `data`, a repaint: what
   * a client that fell behind gets instead of what it missed. `cols` and `rows` come when the
   * terminal's size changed since the output before, and with every reset: `data` is drawn at it.
   */
  "terminal.output": z.object({
    terminal: z.string(),
    seq: z.number().int().nonnegative(),
    data: z.string(),
    reset: z.boolean().optional(),
    cols: z.number().int().positive().optional(),
    rows: z.number().int().positive().optional(),
  }),
  "task.state": Task,
  /** A thread's row changed: opened, closed, or given a topic or a workspace. Its messages ride `chat.message`. */
  "thread.state": ClientThread,
  /** A workspace's row when it is added or changed; one that moved only `lastActivity` is not streamed. */
  "workspace.state": ClientWorkspace,
  "ask.state": Ask,
  /**
   * `client` is the controller whose conversation the state belongs to; absent when idle with none.
   * `unheard` says why an utterance the button held ended with nothing sent. `limit` comes with
   * `listening`: the seconds the utterance may last. `stopped` comes with the `transcribing` a
   * stop forced while the user was still speaking: the limit or the allowance was reached.
   * `sounding` comes with a `speaking` said again once a line's first audio has gone to the
   * client, and `failed` with the `idle` after a line the voice could not speak: why, in the
   * user's words, for the app to show where it was asked for.
   */
  "voice.state": z.object({
    state: VoiceState,
    client: ClientId.optional(),
    unheard: VoiceUnheard.optional(),
    limit: z.number().positive().optional(),
    stopped: VoiceStopped.optional(),
    sounding: z.literal(true).optional(),
    failed: z.string().max(300).optional(),
  }),
  /**
   * The words heard so far of this client's utterance, to that client alone, as they grow.
   * `from` is how much of the text before to keep, `text` what follows it: a long transcript
   * is not sent again whole. The last one, once the utterance is in the chat, names its
   * `message`. `dictate`: the utterance is being dictated, and its words are typed where the
   * client is writing, not shown on their way to the chat.
   */
  "voice.partial": z.object({
    client: ClientId.optional(),
    text: z.string(),
    from: z.number().int().nonnegative().optional(),
    message: MessageId.optional(),
    dictate: z.literal(true).optional(),
  }),
  /**
   * A dictated utterance's words, whole, to the client that dictated it (`voice.ptt {dictate}`):
   * to be typed where it is writing, and sent only when the user sends them.
   */
  "voice.dictated": z.object({ client: ClientId, text: z.string() }),
  /**
   * Speech for one controller: base64 of int16 samples (`pcm`, the default) or of
   * length-prefixed Opus packets, at `rate` (24 kHz when absent). `reply` numbers the reply
   * it belongs to and `seq` the frame within it; the last frame of a reply says `end`, and
   * may carry no audio. A client that said `played` answers the end with `voice.played`.
   */
  "voice.audio": z.object({
    chunk: z.string(),
    codec: AudioCodec.optional(),
    rate: z.number().int().positive().optional(),
    seq: z.number().int().nonnegative().optional(),
    reply: z.number().int().nonnegative().optional(),
    end: z.literal(true).optional(),
    /** A message the user asked to hear (`voice.preview {read}`): played even where replies are muted. */
    asked: z.literal(true).optional(),
  }),
  /** Whether the next reply or result is to be read out, and where; whenever that changes. */
  "voice.next": VoiceNext,
  /** A voice engine being bootstrapped on the node; `progress` is 0..1 within the step. */
  "voice.setup": z.object({
    stage: VoiceSetupStage,
    engine: z.string(),
    step: VoiceSetupStep,
    progress: z.number().min(0).max(1).optional(),
    message: z.string().optional(),
  }),
  "view.content": ViewContent,
  "view.changed": z.object({ id: z.string() }),
  "node.state": Node,
  "metrics.sample": MetricsSample,
  "remote.state": RemoteState,
  /** The ports this client opened (`port.open`), whole, to that client alone, whenever one opens, closes or its connections change. */
  "port.state": z.object({ forwards: z.array(PortForward) }),
  /**
   * An audit entry with its result summarised: `result.body` is never streamed, and the entry
   * of a read-class action, or of the brain's own bookkeeping (what the gate's built-in rules
   * let it do: speak, ask, call the model, keep its threads, tasks, memory and prompts), is
   * kept but not streamed.
   */
  "audit.entry": AuditEntry,
  /**
   * The account as this node sees it: the plan its verified entitlement grants (free when
   * signed out, forged or long expired), `subject` while signed in, `connected` whether the
   * server link is up, `usage` once a refresh reported the period's meter, `backup` the
   * cloud backup once the plan has one.
   */
  "account.state": z.object({
    plan: z.string(),
    limits: z.record(z.string(), z.unknown()),
    usage: Usage.optional(),
    subject: z.string().optional(),
    connected: z.boolean().optional(),
    backup: BackupState.optional(),
  }),
  /** A node's direct connections: on or off, ready or why not, and the channels open now. */
  "direct.state": DirectState,
  /** The node's candidates for a phone's data channel. */
  "direct.candidate": DirectCandidate,
  /** A pipe's bytes, window and end, toward the client that opened it. */
  "remote.pipe.data": PipeData,
  "remote.pipe.ack": PipeAck,
  "remote.pipe.close": PipeClose,
  /** The last thing sent on a connection its client moved off (`hello` with `resume` and `move`): from here on it is sent on the new one. */
  "client.moved": Empty,
  /** A connection's row when it is made, used, changes end or ends (`state: ended`, the last word about it). */
  "connection.state": Connection,
  /** A group's row when it is made, changes, or this side's copy goes (`left`, the last word about it). */
  "group.state": Group.extend({ left: z.boolean().optional() }),
  /** A post in a group, new or changed (a thumbs up, an answer), as this side shows it. */
  "group.posted": z.object({ group: GroupId, post: GroupPost }),
  /** A message in a session's conversation with other agents, new or changed (where it stands), to the clients watching that session. */
  "talk.said": z.object({ message: TalkMessage }),
  /** A session's conversation at a glance, whenever a message comes or the user reads it. */
  "talk.state": TalkSummary,
  /** An ask the tracker follows, when it is made, answered, marked or renamed, and once more when it is dismissed (`dismissed`, the last word about it). */
  "tracked.state": Tracked,
  /** The tracker's settings and health, whenever either changes. */
  "tracker.state": TrackerState,
  /** A note an agent left the user, when it is left, placed at its tool call, read, answered or reopened, and once more when it is dismissed (`dismissed`, the last word about it). */
  "note.state": Note,
  /** A web tab beside an agent's chat, when it opens, moves to another page or loads, and once more when it closes (`closed`, the last word about it). */
  "webtab.state": WebTab,
  /** Where a web link clicked in an agent's chat opens, whenever it changes. */
  "webtabs.state": WebTabsSettings,
  /** Whether agents may leave the user notes, whenever it changes. */
  "notes.state": NotesState,
  /** An agent took focus, or came out of it (no `focus`). */
  "focus.state": z.object({ session: SessionId, focus: Focus.optional() }),
  /** The leaders, every one, whenever one is made, changes or goes. */
  "lead.state": z.object({ leaders: z.array(Leader) }),
  /** The pinned agents, every one, whenever one is pinned, unpinned or changes. */
  "pin.state": z.object({ pins: z.array(Pin) }),
  /** The pinned agents' settings, whenever they change. */
  "pins.state": PinsSettings,
  /** The rail's sections and the tabs in them, every one, whenever one is made, changes or goes. */
  "section.state": RailLayout,
  /** A teammate's row when it is made, used, changes or ends (`state: ended`, the last word about it). */
  "teammate.state": Teammate,
  /** A team's row when it is made, changes, or this side's user is no longer in it (`gone`, the last word about it). */
  "teams.state": Team.extend({ gone: z.boolean().optional() }),
  /** An invite waiting for this side's user, or one taken, turned down or run out (`gone`). */
  "teams.offer": TeamOffer.extend({ gone: z.boolean().optional() }),
  /** A transfer's row, when it starts, ends or changes state, and about once a second while its bytes come. */
  "transfer.state": Transfer,
  "update.state": z.object({
    node: NodeId,
    component: UpdateComponent,
    /** The model's name when the component is `model`. */
    name: z.string().optional(),
    current: z.string(),
    available: z.string().optional(),
    staged: z.string().optional(),
    progress: z.number().min(0).max(1).optional(),
    /** The platform: the user asked for the staged release `whenIdle`, and it waits on these to finish. */
    waiting: z.array(z.string()).optional(),
    /** The platform: the daemon is stopping to start again on the staged release; its last word before the line goes. */
    restarting: z.boolean().optional(),
  }),
} as const;

export type ClientNotificationName = keyof typeof clientNotifications;
export type ClientNotificationParams<N extends ClientNotificationName> = z.infer<(typeof clientNotifications)[N]>;
