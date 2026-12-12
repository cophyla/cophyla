// The kv namespaces the grants live in. `grants` is minted on the primary and replicated with
// the rest of its kv, so a backup the user makes the primary knows every phone and node;
// `grants.local` is minted on any other node (a phone paired on a secondary) and never leaves
// it; `cluster` holds the cluster's id. They are the daemon's own: the brain's store methods refuse them,
// and so they refuse `controllers`, where the paired phones lived before grants,
// `listeners`, whose fires the platform counts (the brain goes through `listener.*`),
// `voice.origins`, the device each user message came from, which no backup carries,
// `assistant`, the user's choice of what the chat runs on, and `sessions.scope`, which of the
// user's sessions the node connects to.

export const GRANTS_NS = "grants";
export const LOCAL_GRANTS_NS = "grants.local";
export const CLUSTER_NS = "cluster";
/** Where the paired phones lived before grants; migrated in place. */
export const LEGACY_CONTROLLERS_NS = "controllers";
/** The brain's listeners, one key each (see `listeners/`). */
export const LISTENERS_NS = "listeners";

/** Where each user message was made, and whether what it brings back was hushed (see `voice/delivery.ts`). */
export const VOICE_ORIGINS_NS = "voice.origins";

/** Which harness and account the chat's own session runs on, as the user chose (see `assistant/`). */
export const ASSISTANT_NS = "assistant";

/**
 * The connections to other users' terminals (see `connections/`): their keys, relay tokens and
 * the messages waiting either way. Replicated to the backups; never the brain's, never in the
 * cloud backup.
 */
export const CONNECTIONS_KV_NS = "connections";

/** Which of the user's own sessions the node connects to (see `sessions/scope.ts`): the user's word alone. */
export const SESSION_SCOPE_NS = "sessions.scope";

/**
 * The group chats (see `groups/`): each group's row, and its posts under `groups.posts`, one key
 * per post. Replicated to the backups; never the brain's. In the cloud backup since milestone 35,
 * sealed with the backup's key as all of it is: the server holds a copy it cannot read, the
 * user's alone, and no key that lets anyone in goes with it.
 */
export const GROUPS_KV_NS = "groups";
export const GROUP_POSTS_KV_NS = "groups.posts";
/** Each group's log of what this side's people and agents did, which teammates catch up from. */
export const GROUP_LOG_KV_NS = "groups.log";

/** The agents in focus and what waits for each (see `agentmsg/focus.ts`). */
export const FOCUS_KV_NS = "focus";

/** The teammates (see `teammates/`): their keys, relay tokens, what each side shares, and messages waiting. */
export const TEAMMATES_KV_NS = "teammates";

/**
 * The teams (see `teams/`): this account's team keys, each team's chain as this side checked it
 * and what this side shares with it, and the invites waiting. Replicated to the backups; never
 * the brain's, never in the cloud backup, since the keys are the account's alone.
 */
export const TEAMS_KV_NS = "teams";

/** The leaders (see `leaders/`): who speaks to which of the user's sessions as the user. Replicated to the backups; never the brain's, never in the cloud backup. */
export const LEADERS_KV_NS = "leaders";

/**
 * The pinned agents (see `pins/`): one key each by session, and their settings under
 * `pins.settings`. Replicated to the backups; never the brain's, never in the cloud backup.
 */
export const PINS_KV_NS = "pins";
export const PINS_SETTINGS_NS = "pins.settings";

/**
 * The rail's sections (see `sections/`): the user's own headings in the apps' rail and the tabs
 * put in them, one row. Replicated to the backups; never the brain's, never in the cloud backup.
 */
export const SECTIONS_KV_NS = "rail.sections";

/**
 * Files between two people (see `peerfiles/`): what this side's agents offered another person's,
 * with where each is, and what this primary lets its machines read of other people's.
 */
export const PEER_FILES_NS = "peer-files";
export const PEER_PULLS_NS = "peer-pulls";

/**
 * Agents' conversations (see `agentmsg/talk.ts`): every message between agents the primary
 * carried, under each of the user's sessions it concerns (`<session>/<number>`), and each
 * session's count and what the user read under `talk.sessions`. Replicated to the backups;
 * never the brain's, never in the cloud backup, since they hold other people's agents' words.
 */
export const TALK_KV_NS = "talk";
export const TALK_SESSIONS_NS = "talk.sessions";

/**
 * The tracker (see `tracker/`): the asks it follows, one key each under their session
 * (`<session>/<id>`), with how far each session's events were read (`~seen/<session>`), and
 * its settings under `tracker.settings`. Replicated to the backups; never the brain's, never
 * in the cloud backup, since they hold what the user asked their agents.
 */
export const TRACKER_KV_NS = "tracker";
export const TRACKER_SETTINGS_NS = "tracker.settings";

/**
 * Notes (see `notes/`): what agents left the user to read, one key each by id, and whether
 * agents may leave them under `notes.settings`. Replicated to the backups; never the brain's,
 * never in the cloud backup, since they hold what agents wrote for the user.
 */
export const NOTES_KV_NS = "notes";
export const NOTES_SETTINGS_NS = "notes.settings";

/**
 * Web tabs (see `webtabs/`): where a link in an agent's chat opens, a web tab beside it or the
 * user's browser, under `webtabs.settings`. The tabs themselves are never kept. Replicated to
 * the backups; never the brain's, never in the cloud backup, as the notes' switch.
 */
export const WEBTABS_SETTINGS_NS = "webtabs.settings";

/** The namespaces no store request of the brain may read or write. */
export const RESERVED_KV_NS: readonly string[] = [
  GRANTS_NS,
  LOCAL_GRANTS_NS,
  CLUSTER_NS,
  LEGACY_CONTROLLERS_NS,
  LISTENERS_NS,
  VOICE_ORIGINS_NS,
  ASSISTANT_NS,
  CONNECTIONS_KV_NS,
  SESSION_SCOPE_NS,
  GROUPS_KV_NS,
  GROUP_POSTS_KV_NS,
  GROUP_LOG_KV_NS,
  FOCUS_KV_NS,
  TEAMMATES_KV_NS,
  TEAMS_KV_NS,
  LEADERS_KV_NS,
  PINS_KV_NS,
  PINS_SETTINGS_NS,
  SECTIONS_KV_NS,
  PEER_FILES_NS,
  PEER_PULLS_NS,
  TALK_KV_NS,
  TALK_SESSIONS_NS,
  TRACKER_KV_NS,
  TRACKER_SETTINGS_NS,
  NOTES_KV_NS,
  NOTES_SETTINGS_NS,
  WEBTABS_SETTINGS_NS,
];
