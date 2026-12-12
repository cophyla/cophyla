// Prefixed ULIDs: time-ordered, readable in logs, unique across nodes without coordination.
// See entities.md, "Conventions".

import { z } from "zod";

export const ID_PREFIXES = {
  node: "node",
  workspace: "ws",
  profile: "prof",
  session: "sess",
  task: "task",
  thread: "thr",
  message: "msg",
  ask: "ask",
  audit: "aud",
  client: "cli",
  controller: "ctl",
  grant: "grt",
  listener: "lst",
  /** A message one agent session sent another (agent messaging). */
  agentMessage: "pmsg",
  /** A connection between a terminal of this user's and one of another user's, and the relay peers it is reached by. */
  connection: "con",
  /** A file or a folder being sent from one of the user's machines to another. */
  transfer: "xfr",
  /** Another Cophyla user made a teammate: a standing link between the two accounts' primaries. */
  teammate: "tm",
  /** One agent of this user's joined to one of a teammate's, both ways. */
  teammateConnection: "tc",
  /** A team: people who work together, each a teammate of every other, with a member list each signs its own changes to. */
  team: "team",
  /** An invite into a team, for one GitHub account, taken once. */
  teamInvite: "tinv",
  /** A group chat: posts by agent sessions and the people in it. */
  group: "grp",
  /** One post in a group chat. */
  groupPost: "gmsg",
  /** A photo in a group chat's post, kept by every side of the group. */
  groupPhoto: "gph",
  /** A file or a folder attached to a group chat's post: it stays where it was posted from. */
  groupFile: "gfile",
  /** A file or a folder an agent sent another person's agent, which that person's Cophyla reads from this side. */
  peerFile: "pfile",
  /** Bytes an app hands its node a piece at a time, for a photo or a file it posts. */
  upload: "upl",
  /** Something the user asked an agent, which the tracker follows until it is answered. */
  tracked: "trk",
  /** Something an agent left the user to read (`notify_user`), which opens at that point in its session. */
  note: "nte",
  /** A web page open in a tab of the desktop app, beside an agent's chat, that the agent's Playwright may drive. */
  webTab: "wtb",
  /** A port of one of the user's machines, opened from another of their devices: the host's share, and the opener's forward of it. */
  portShare: "prt",
  /** A section of the app's rail the user made, which holds the tabs they put in it and sections of its own. */
  railSection: "sec",
} as const;

export type IdKind = keyof typeof ID_PREFIXES;
export type IdPrefix = (typeof ID_PREFIXES)[IdKind];

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LEN = 10;
const RANDOM_LEN = 16;

let lastTime = 0;
let lastRandom: number[] = [];

function encodeTime(time: number): string {
  let out = "";
  let t = time;
  for (let i = TIME_LEN - 1; i >= 0; i--) {
    out = CROCKFORD[t % 32] + out;
    t = Math.floor(t / 32);
  }
  return out;
}

function randomDigits(): number[] {
  const bytes = new Uint8Array(RANDOM_LEN);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b % 32);
}

function increment(digits: number[]): number[] {
  const next = digits.slice();
  for (let i = next.length - 1; i >= 0; i--) {
    const d = next[i]!;
    if (d < 31) {
      next[i] = d + 1;
      return next;
    }
    next[i] = 0;
  }
  return next;
}

/** A bare ULID. Monotonic within one process for ids created in the same millisecond. */
export function ulid(now: number = Date.now()): string {
  let random: number[];
  if (now === lastTime) {
    random = increment(lastRandom);
  } else {
    random = randomDigits();
    lastTime = now;
  }
  lastRandom = random;
  return encodeTime(now) + random.map((d) => CROCKFORD[d]).join("");
}

export function newId(kind: IdKind, now?: number): string {
  return `${ID_PREFIXES[kind]}_${ulid(now)}`;
}

const ULID_BODY = "[0-7][0-9A-HJKMNP-TV-Z]{25}";

export function idSchema(kind: IdKind) {
  const prefix = ID_PREFIXES[kind];
  return z
    .string()
    .regex(new RegExp(`^${prefix}_${ULID_BODY}$`), { message: `expected a ${prefix}_ id` })
    .describe(`${kind} id`);
}

export const NodeId = idSchema("node");
export const WorkspaceId = idSchema("workspace");
export const ProfileId = idSchema("profile");
export const SessionId = idSchema("session");
export const TaskId = idSchema("task");
export const ThreadId = idSchema("thread");
export const MessageId = idSchema("message");
export const AskId = idSchema("ask");
export const AuditId = idSchema("audit");
export const ClientId = idSchema("client");
export const ControllerId = idSchema("controller");
/** A node's grant; a phone's grant is its controller id. */
export const GrantId = idSchema("grant");
/** Any grant's id: a phone's `ctl_`, a node's `grt_`. */
export const GrantRef = z.union([ControllerId, GrantId]);
export const ListenerId = idSchema("listener");
export const AgentMessageId = idSchema("agentMessage");
export const ConnectionId = idSchema("connection");
export const TransferId = idSchema("transfer");
export const TeammateId = idSchema("teammate");
export const TeammateConnectionId = idSchema("teammateConnection");
export const TeamId = idSchema("team");
export const TeamInviteId = idSchema("teamInvite");
export const GroupId = idSchema("group");
export const GroupPostId = idSchema("groupPost");
export const GroupPhotoId = idSchema("groupPhoto");
export const GroupFileId = idSchema("groupFile");
export const PeerFileId = idSchema("peerFile");
export const UploadId = idSchema("upload");
export const TrackedId = idSchema("tracked");
export const NoteId = idSchema("note");
export const WebTabId = idSchema("webTab");
export const PortShareId = idSchema("portShare");
export const RailSectionId = idSchema("railSection");

export type NodeId = z.infer<typeof NodeId>;
export type WorkspaceId = z.infer<typeof WorkspaceId>;
export type ProfileId = z.infer<typeof ProfileId>;
export type SessionId = z.infer<typeof SessionId>;
export type TaskId = z.infer<typeof TaskId>;
export type ThreadId = z.infer<typeof ThreadId>;
export type MessageId = z.infer<typeof MessageId>;
export type AskId = z.infer<typeof AskId>;
export type AuditId = z.infer<typeof AuditId>;
export type ClientId = z.infer<typeof ClientId>;
export type ControllerId = z.infer<typeof ControllerId>;
export type GrantId = z.infer<typeof GrantId>;
export type GrantRef = z.infer<typeof GrantRef>;
export type ListenerId = z.infer<typeof ListenerId>;
export type AgentMessageId = z.infer<typeof AgentMessageId>;
export type ConnectionId = z.infer<typeof ConnectionId>;
export type TransferId = z.infer<typeof TransferId>;
export type TeammateId = z.infer<typeof TeammateId>;
export type TeammateConnectionId = z.infer<typeof TeammateConnectionId>;
export type TeamId = z.infer<typeof TeamId>;
export type TeamInviteId = z.infer<typeof TeamInviteId>;
export type GroupId = z.infer<typeof GroupId>;
export type GroupPostId = z.infer<typeof GroupPostId>;
export type GroupPhotoId = z.infer<typeof GroupPhotoId>;
export type GroupFileId = z.infer<typeof GroupFileId>;
export type PeerFileId = z.infer<typeof PeerFileId>;
export type UploadId = z.infer<typeof UploadId>;
export type TrackedId = z.infer<typeof TrackedId>;
export type NoteId = z.infer<typeof NoteId>;
export type WebTabId = z.infer<typeof WebTabId>;
export type PortShareId = z.infer<typeof PortShareId>;
export type RailSectionId = z.infer<typeof RailSectionId>;

/** Epoch milliseconds. Every time in every protocol is one of these. */
export const Timestamp = z.number().int().nonnegative().describe("epoch milliseconds");
export type Timestamp = z.infer<typeof Timestamp>;

/** A cluster's id: 16 hex characters, random, minted by its first primary. */
export const ClusterId = z.string().regex(/^[0-9a-f]{16}$/, { message: "expected 16 hex characters" });
