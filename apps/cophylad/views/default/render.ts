// The default view's renderer: keyed DOM reconciliation over the model's selectors. Every
// element is created once and updated in place, keyed on `data-key`, so inputs keep focus
// and the frame does not flicker. The rail on the left holds, on the desktop, a dot for the
// line to cophylad at the very top, one tab for the chat, fixed, the speaker beside it that says
// whether the next reply is read out and silences it; under them, while a Cophyla release is
// staged on the node, a note with Update, which restarts Cophyla into it once nothing waits on
// it, and while it waits, on what, with Update now and Cancel;
// and under it one tab per open session, the agent's mark and its name, grouped under the
// folder they work in, a workspace inside another's indented under it, a folded heading
// saying how many tabs it holds, the bare terminals under Terminals, each named by the folder it works
// in, then Status, a glance: a line per machine (its dot and name, what it is, its readings as
// meters, memory as used of total, its desktop's mark while shared, what wants the user, and
// Connect and Beside where this app can open its desktop), a row per login (its harness's mark,
// its name, its session and weekly limits used and what it spent today), a
// line per phone, and at its foot the way into Devices. While an
// agent's tab is selected that lower half has two tabs: Status, which holds all of it, and
// Files, the default, an explorer of the folder the agent works in, its folders folding open
// a level at a time, a file opening in the viewer at a click (fileview.ts, the file it shows
// marked in the tree), and each row dragged onto the chat or the terminal to drop its path
// there, and at its foot the repository's branch and the commits to pull and to push. A
// right-click on a row, or on the folder's name over them, opens a menu where it was clicked
// that shows the file or the folder in the file manager of the computer it is on, which only
// the desktop app there can do. Which of the two shows is the same for every agent;
// the chat stream and every session pane stay in the DOM and only the selected one shows,
// so the chat keeps its place when the user comes back, and a session's pane holds its
// timeline only while its tab is open, drawn as the chat is, a card per message and per turn. A
// timeline, like the chat, pages back by itself as the user scrolls up toward its top; a button
// above it reads Load history only while it shows nothing, for when its first page did not come,
// and the chat's top button pages back by hand too. Under the sessions, a tab per bare
// terminal (a shell started here). New terminal, in the chat's row, starts one with its + in the
// folder of the tab shown, or where the last one started, and its ⌄ drops a menu of each
// machine's recent workspaces, its home folder and a folder picker, filtered by what is typed
// over them, a path typed a place of its own; a session that runs in a terminal the node
// holds shows it in its pane, its timeline a click away (the screen itself is terminal.ts's), and
// a pane's head ends with Kill session, which asks in place before it ends anything. The
// input sits under the pane, the chat's or a timeline's, and there is none under a terminal,
// which takes the typing itself. Over it all the prompts waiting for the user are pinned,
// floating over the top middle of the frame and taking no room from it, under a bar that
// folds them to one line; a session's own leave them while its pane shows its terminal,
// where the harness asks them itself. On a phone's width the rail is put
// away and slides in over the pane from a menu button: the host's, on the bar under the
// frame, or on a host with none the view's own, in a thin bar over the pane beside the name
// of what it shows. Text is set with
// `textContent` only: nothing from a session, a message, an ask or an audit row is ever
// parsed as HTML. What a model wrote, Cophyla's messages and a session's replies, is drawn as
// markdown by building its elements (markdown.ts); what the user typed shows as typed.
// Devices lies over the panes, from Status's foot or a machine's or phone's line there: a card
// per machine (its name the user sets, what it is, its facts, its readings and processes, its
// desktop with who can view it a device a line, its localhost's web pages opened here and what
// listens there (portview.ts), and Make primary, Restart and Remove or Leave,
// each asked in place), a row per phone with Forget, and the account. Under the machines and
// the phones, the grants: Add a computer and Add a phone mint an invite and show it (its text
// to copy, its QR code, how long it holds) until Done or until it is used; the invites still
// open, each with Cancel; and on the desktop, for this node itself, Join another computer
// while it is alone and Leave once it joined one.
// Group chats are tabs too, a group's pane showing in the chat's place with its own composer;
// New group and Teammates lie over the panes as Devices does (teamview.ts draws them all).
// Lead, beside Kill and at the end of the chat's head, makes a session or the chat a leader of
// the user's other sessions, and the tabs and heads mark who leads whom (leadview.ts).
// Messages, after Timeline and Terminal, shows a session's conversation with other agents in
// its pane as a group's posts show, with what the user has not read counted on it; there is
// no input under it (talkview.ts).

import type { Ask, AuditEntry, Controller, FolderPick, GrantKind, Message, NodeId, ClientSession as Session, SessionEvent, Task, Terminal, ClientThread as Thread, TurnProgress, TurnStep, ClientWorkspace as Workspace } from "@cophyla/protocol";
import { renderBlocks } from "./blocks.ts";
import { busyWords, talkLook } from "./dictation.ts";
import type { TalkBusy } from "./dictation.ts";
import { renderText, setLinkedText } from "./markdown.ts";
import { qrModules, qrPath } from "./qr.ts";
import { accessWords, messageText, accountWords, answerParams, hereNode, answerWords, askEventText, BROWSER_ENDS, bytesWords, canRestartChat, chatButton, chatHead, chatMode, chipTitle, tabChoice, connectTitle, controllerWords, endWords, explorerKey, explorerNote, GRANT_ENDS, gitLine, keyWords, minterWords, selectBrowsers, selectLan, selectPhones, groupHeading, issuedWords, limitChoices, joinAsksDoor, membershipOffer, micOff, nodeGrantWords, PHONE_PRESETS, selectFileRows, selectPendingInvites, countWords, earlierButton, inTether, inviteWords, keyOf, linkWords, loginWords, pairingWords, paneMode, percentWords, profileName, promoteOffer, remoteHere, renamable, restartable, restartWords, selectAccount, selectControllers, selectGroups, selectNodes, selectRemote, selectSpend, selectStream, selectTerminalTabs, tabNode, terminalGroups, terminalMachines, placeRows, quickPlace, quickTitle, selectTimeline, sessionLabel, placeKey, viewingKey, joinPath, revealBlocked, revealLabel, dialogNative, dialogPanelFor, dialogTerminal, dockAsks, sessionTerminal, sessionWho, shortEmail, spendTitle, stoppable, tabTone, taskActions, terminalMark, terminalTabLabel, triggerWords, viewerTab, voiceBusy, voiceDot, voiceWords, workspaceName, heardText , tokenWords } from "./model.ts";
import type { AccountBar, AgentsCard, AskDraft, BackupRow, ChatDraw, DirectLine, DirectRow, FileRow, NodeBar, NodeCard, OwnerRow, PendingSend, RemoteCard, RemoteView, SessionCard, SessionGroup, SpendRow, StreamItem, Streaming, TaskAction, TerminalGroup, TerminalMachine, LastPlace, MachinePlaces, PlaceRow, ViewerDock, ViewerFile, ViewState, HeardWords } from "./model.ts";
import { selectAgents, selectWaitingAgents, waitingAgent, waitingLabel } from "./model.ts";
import { stepScale } from "./model.ts";
import type { DialogMode } from "./model.ts";
import { desktopWords, devicesWords, HARNESS_NAMES, limitLevel, limitWords, machineFacts, selectStatusMachines, selectStatusPhones, shortCost, stepWords, subagentOf, timelinePosts, viewerRows } from "./model.ts";
import { codeWords, connectableSessions, connectElseFolded, connectionBlock, connectNote, headConnectOffered, headConnectView, selectConnections, sessionLinks } from "./model.ts";
import { machineName, selectTransfers, sendBlocked, sendTargets } from "./model.ts";
import type { AgentRun, DiffFile, SendTarget, TimelinePost, TimelineStep, TransferRow, TurnPart } from "./model.ts";
import { agentFacts, agentKind, agentsAtWork, agentsGroupWords, agentState, agentWindow, backgroundWords, contextWords, elapsedWords, stepDiff, stepInput, workingAgents } from "./model.ts";
import type { WorkingAgent } from "./model.ts";
import type { HeadConnect } from "./model.ts";
import { selectUpdateNote, waitingWords } from "./model.ts";
import { placeGroupChats } from "./model.ts";
import { sectionOfItem } from "./sectionmodel.ts";
import type { SectionMenu, SectionRename } from "./sectionmodel.ts";
import { createNewSectionItem, renderNewSectionItem, renderSectionMenu, sectionIcon, sectionsWritable } from "./sectionview.ts";
import type { Group } from "@cophyla/protocol";
import { createConnectConnected, createConnectTeam, createGroupsHeading, createMenuItems, createSessionFocus, groupStream, renderGroupChats, renderGroupPane, renderGroupsHeading, renderMenuItems, renderTeamOverlay, updateConnectConnected, updateConnectTeam, updateSessionFocus, updateTabFocus } from "./teamview.ts";
import { createTeamsSection, createWaiting, renderTeamsSection, renderWaiting } from "./teamsview.ts";
import type { TeamUi } from "./teamview.ts";
import { createLeadControl, createLeaderChip, createLedChip, createTabLead, updateChatLeadChip, updateLeadChips, updateLeadControl, updateTabLead } from "./leadview.ts";
import type { LeadPop } from "./leadview.ts";
import { closedPin, pinUnread } from "./pinmodel.ts";
import { createClosedBar, createPinControl, createPinRows, createRailShow, updateClosedBar, updatePinControl, updatePinRows, updateRailShow, updateTabPin } from "./pinview.ts";
import { createHeadMenu, killIcon, updateHeadMenu } from "./headmenu.ts";
import type { HeadMenuUi } from "./headmenu.ts";
import type { HeadPick } from "./headmodel.ts";
import { createModeCount, createTalkPane, renderTalkPane, updateModeCount } from "./talkview.ts";
import type { TalkUi } from "./talkview.ts";
import { tabAsks } from "./trackmodel.ts";
import { openNotesOf } from "./notemodel.ts";
import { createBell, createNotesPanel, createNotesStrip, createNotifyCard, updateBell, updateNotesPanel, updateNotesStrip, updateNotifyCard } from "./noteview.ts";
import type { NoteUi } from "./noteview.ts";
import { createListen, createVoiceCard, listenIn, updateListen, updateVoiceCard } from "./listen.ts";
import type { ListenUi } from "./listenctl.ts";
import { turnText } from "./listenmodel.ts";
import { createTrackStrip, createTrackToggle, updateTrackStrip, updateTrackToggle } from "./trackview.ts";
import type { TrackUi } from "./trackview.ts";
import { createPorts, updatePorts } from "./portview.ts";
import type { PortsUi } from "./portmodel.ts";
import { CHAT } from "./chatfiles.ts";
import { createChatAttach, renderChatAttach, renderChatFiles } from "./chatfilesview.ts";
import type { ChatFilesUi } from "./chatfiles.ts";
import type { PaneMode } from "./model.ts";
import { canLead } from "./model.ts";
import type { StatusMachine, StatusMeter, StatusPhone, ViewerRow } from "./model.ts";
import { sessionTabs, webShown } from "./webtabmodel.ts";
import type { WebTabsUi } from "./webtabmodel.ts";

/** The folds the user opened, in `expanded`: a machine's processes in Devices. */
export const processesKey = (node: string): string => `node:${node}/processes`;

/** The sessions' share of the rail under the chat's row, in percent: the usual, and the least and most the divider goes to. */
export const RAIL_SPLIT = { usual: 45, min: 12, max: 88 } as const;

/** A share for the divider: a number held to its bounds, anything else the usual. */
export function railSplit(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return RAIL_SPLIT.usual;
  return Math.round(Math.min(RAIL_SPLIT.max, Math.max(RAIL_SPLIT.min, value)) * 10) / 10;
}

export interface UiState {
  /** Collapsibles the user opened: `<card key>/<row key>`, and the rail's folds. */
  expanded: Set<string>;
  /** Sessions whose agents panel, over the send box, the user folded to its line. */
  agentsFolded?: Set<string>;
  /** The session whose tab is selected; undefined is the chat, unless a bare terminal's or a group's is. */
  selected?: string;
  /** The bare terminal whose tab is selected. */
  terminal?: string;
  /** The group chat whose tab is selected: its pane shows in the chat's place. */
  group?: string;
  /** Group chats' and teammates' forms and requests (teamview.ts). */
  team: TeamUi;
  /** The files attached in each agent's chat's composer, and the message waiting for them (chatfiles.ts). */
  chatFiles: ChatFilesUi;
  /** Lead's list, open under a speaker's Lead: the session's, or the chat's (leadview.ts). */
  lead?: LeadPop;
  /** The pinned agent whose Pin menu is open (pinview.ts). */
  pinMenu?: string;
  /** The rail's menu of a tab, a section's heading or a folder's, where it was asked for (sectionview.ts). */
  sectionMenu?: SectionMenu;
  /** A section being named, its field in its heading's place. */
  sectionRename?: SectionRename;
  /** The session a pin request is on its way for: its controls wait. */
  pinBusy?: string;
  /** Why the last pin request about a session, or its Turn on, failed. */
  pinError?: { session: string; text: string; wake?: boolean };
  /** What the user chose a session's pane to show; its terminal, when it runs in one, until they choose (`paneMode`). */
  modes: Map<string, PaneMode>;
  /** What the dock shows of a session's dialog: its native panel (the default), or the terminal the user chose (`dialogNative`). */
  dialogModes: Map<string, DialogMode>;
  /** Messages panes: the party each one shows alone, and the read point as each opened, which marks the first new message (talkview.ts). */
  talk: TalkUi;
  /** The tracker's strips: which are folded, and the answer open in one. */
  track: TrackUi;
  /** The message this device reads out now (listen.ts). */
  listen: ListenUi;
  /** The notes: whether the bell's list is down, the strips folded, replies on their way. */
  notes: NoteUi;
  /** Machines' Web pages: what is on its way, and why the last Open did not go (portview.ts). */
  ports: PortsUi;
  /**
   * The view the user last chose, the chat or a terminal: each session's pane and the chat's pane
   * open on it until they choose again (`tabChoice`, `chatMode`). Unset until they first choose:
   * the chat then shows its conversation and a session its terminal, as they always did.
   */
  view?: "chat" | "terminal";
  /** The chat's session is being started again from the menu. */
  chatRestarting?: boolean;
  /**
   * The rail's update note: the release the user put away (×) until a newer one is staged, the
   * request made from it while it runs, and why one could not be made.
   */
  update?: { dismissed?: string; pending?: "update" | "now" | "cancel"; note?: string };
  /** Terminals shown here are sized to the pane ("Fit to this window") rather than followed. */
  fit: boolean;
  /** The chat's text size in percent, stepped through `SCALES` as a terminal's is; kept on the device. */
  chatScale: number;
  /** The font they are sized at, in percent of the default: − and + step it, and drive them. */
  scale: number;
  /** The rail's folder groups and sections the user folded away, by group key, and Terminals (`TERMINALS_GROUP`). A section's is kept for the device. */
  folded: Set<string>;
  /** What the rail's lower half shows while an agent's tab is selected: its folder's files (the default) or the status cards. The same for every agent. */
  railTab: RailTab;
  /** The sessions' share of the rail's height under the chat's row, in percent, the rest the lower half's: the divider between them sets it, the same under every tab. */
  railSplit: number;
  /** Status's Usage names each login by its profile rather than its email: a login's name sets it for all of them, kept on the device. */
  spendByProfile?: boolean;
  /** The folders the user opened in the explorer, by their path under the folder it shows, per folder (`explorerKey`). */
  openDirs: Map<string, Set<string>>;
  /** The explorer's row the user last picked, per folder it shows. */
  picked: Map<string, string>;
  /** A file or a folder the Files panel is to show: its row is scrolled to once it is listed, and focused when `focus` says (a chip's, a folder's). */
  reveal?: { place: string; rel: string; focus: boolean };
  /** The file open in each tab, over its pane or beside it (fileview.ts): an agent's by session, a bare terminal's by `terminal:<id>` (`viewerTab`). */
  viewers: Map<string, ViewerFile>;
  /** Where the viewer sits on a wide window and its share of the width beside the pane, whether long lines wrap, and whether markdown and SVG show as written: the same for every file, kept on the device. */
  viewerDock: ViewerDock;
  viewerWidth: number;
  viewerWrap: boolean;
  viewerSource: boolean;
  /** The tether command a session's chip copied, as no window showed it, and whether the clipboard took it: its pane says so a while. */
  attachCopied?: { session: string; command: string; ok: boolean };
  /** The user was working in the pinned prompts: when its ask is replaced by the next one, the focus follows. */
  pinnedFocus: boolean;
  /** The user folded the pinned prompts away to their bar's one line. */
  pinnedFolded?: boolean;
  /** The user opened a session pane's header to all it says; until then it is folded to one line. The same for every session. */
  headOpen?: boolean;
  /** A session being killed from its pane: the user is asked to confirm, then it is on its way until the session ends. */
  kill?: { session: string; phase: "asking" | "killing" };
  /** A session's ⚙ menu is open, with a switch on its way or a restart asked about. */
  headMenu?: HeadMenuUi;
  /** The model and effort the user picked in a session's ⚙ menu, shown until its stats say them. */
  headPicks: Map<string, HeadPick>;
  /** New terminal's menu is open. */
  newTerminal?: TerminalMenu;
  /** New terminal's + is starting a shell. */
  quickStarting?: boolean;
  /** Where a terminal last started from here, which + starts the next in when no tab says where: kept on the device. */
  lastPlace?: LastPlace;
  /** The folder New terminal's picker last showed on each machine: it opens there again. */
  folderAt: Map<NodeId, string>;
  /** The ⋮ menu beside the chat's tab is open, with what went wrong when Change view or Settings could not open the host's layer. */
  railMenu?: { note?: string };
  /** The node shows the brain's context (`[brain] show_context`): the Context button is there, in the chat's composer. */
  contextOn?: boolean;
  /** The user opened the Context overlay: it lies over the conversation while the chat shows, and waits while another tab does. */
  contextOpen?: boolean;
  /**
   * The Files panel's menu is open for a row (`rel`, `""` the folder itself), at the point it
   * was asked for; with what went wrong when the file manager could not show it, and while the
   * request is on its way; and Send to… while it shows in the menu's place.
   */
  fileMenu?: { place: string; rel: string; kind: "file" | "dir"; x: number; y: number; note?: string; busy?: boolean; send?: SendPanel };
  /** Transfers whose Cancel, Retry, Dismiss or Reveal is on its way. */
  transferBusy?: Set<string>;
  /** Files dropped on Files from the desktop that would ride the relay and are big: asked about in the panel, with how much. */
  dropConfirm?: { place: string; rel: string; paths: string[]; bytes: number };
  /** A bare terminal being ended from its bar: the user is asked to confirm, then it is on its way until it exits. */
  end?: { terminal: string; phase: "asking" | "ending" };
  /** This node's restart: asked, refused while busy with the reasons, or under way until the line is back. */
  restart?: { phase: "asking" | "busy" | "restarting"; reasons?: string[] };
  /** Nodes whose Connect is on its way: a viewer pairing can wait on an ask. */
  opening: Set<string>;
  /** Nodes whose desktop is being shared or stopped: the button waits for the answer, which can wait on an ask there. */
  sharing: Map<string, "on" | "off">;
  /** Another node's desktop shown beside the view (or over the pane): one at a time, kept across tabs. */
  remoteView?: RemoteView;
  /** Where that desktop sits on a wide window, and its share of the width beside the pane: kept on the device. */
  remoteDock: ViewerDock;
  remoteWidth: number;
  /** The web tabs beside agents' chats (webtabmodel.ts), and their panel's share of the width. */
  web: WebTabsUi;
  webWidth: number;
  /** The user showed or put away the rail; undefined is the width's own: beside the pane on a desk, away on a phone, where it slides in over the pane. */
  rail?: "open" | "closed";
  /** The backup's passphrase form is open, for turning it on (`replace` starting over) or restoring. */
  backupForm?: "enable" | "replace" | "restore";
  /** A backup request is on its way: the buttons wait for its answer. */
  backupBusy?: boolean;
  /** Nodes whose direct connections are being switched: their button waits for the answer. */
  directBusy?: Set<string>;
  /** Machines whose agent messaging switch is being set. */
  agentsBusy?: Set<string>;
  /** Machines whose sign-in door is being switched on, off or removed: the button waits, maybe on an administrator there. */
  doorBusy?: Map<string, "on" | "off" | "remove">;
  /** The grant form open under the machines, the phones or the browsers: Add a machine, Join another computer, Invite a phone, Add a browser. */
  grantForm?: "node" | "join" | "phone" | "browser";
  /** The switch for devices on this network is on its way. */
  lanBusy?: boolean;
  /** The talk button is pressed: Cophyla listens until it is let go, or, tapped, until Stop, Stop and send or Cancel. */
  talking?: boolean;
  /**
   * The talk button was tapped, not held: it listens on, and by every message field Cancel, Stop
   * and Stop and send take the talk and send buttons' place. What is said goes where the press
   * began (`owner`, as `fieldOwner` says it), and a field that is another's says so (`to`).
   */
  talkLatched?: { owner: string; to: string };
  /** A press let go whose words are still on their way: the field it began in says they are being transcribed until they are in (`talkLook`). */
  talkBusy?: TalkBusy;
  /** A grant request on its way: the forms' buttons wait for its answer. */
  grantBusy?: boolean;
  /** A machine being removed from its card: asked in place, then on its way. */
  removing?: { node: string; phase: "asking" | "removing" };
  /** A machine being made the primary from its card: asked in place, then on its way. */
  promoting?: { node: string; phase: "asking" | "promoting" };
  /** A machine being named from its card: a field in place of its buttons, and Save on its way. */
  renaming?: { node: string; busy?: boolean };
  /** This node leaving the primary it joined: asked in place, then on its way. */
  leaving?: "asking" | "leaving";
  /** This computer asked to join the account's machines, and the answer has not come. */
  accountJoining?: boolean;
  /** Whether Copy put the invite's text on the clipboard, for the invite it was pressed on. */
  copied?: { grant: string; ok: boolean };
  /** The invite's QR code shows large, over the view, for a camera across the desk. */
  qrZoom?: boolean;
  /** Devices' Connections: the form open (a code for one of this user's sessions, or using another person's), a request on its way, Copy's outcome. */
  connectionForm?: "invite" | "accept";
  /** Why the last code made or used from Devices' forms failed, said under the form. */
  connectionError?: string;
  connectionBusy?: boolean;
  connectionCopied?: { id: string; ok: boolean };
  /** A connection being ended from its row: asked in place. */
  endingConnection?: string;
  /** A session's Connect panel, open under its header: making a code for it, or using another person's. */
  headConnect?: HeadConnect;
  /**
   * Devices lies over the pane: every machine and phone with all they can do, and the account.
   * Once more errors came than `errorsAt`, the count as it opened, it says the last of them,
   * since it covers the input that says them otherwise.
   */
  devices?: { errorsAt: number };
}

export type RailTab = "files" | "status";

/**
 * New terminal's menu: every node's workspaces once listed, what its field holds, the row the
 * arrow keys are on (counted down through every machine's), the row whose shell is starting
 * (its key), why the last could not start, and the picker while it shows.
 */
export interface TerminalMenu {
  workspaces?: Workspace[];
  filter?: string;
  active?: number;
  starting?: string;
  error?: string;
  browse?: FolderBrowse;
}

/**
 * Send to…, in the Files panel's menu: the machine picked (its folders in the picker once it
 * is), the size asked about when a big one would ride the relay, why the last did not start,
 * and while one starts.
 */
export interface SendPanel {
  node?: NodeId;
  browse?: FolderBrowse;
  confirm?: { bytes: number };
  error?: string;
  busy?: boolean;
}

/** A folder picker's state, New terminal's or Send to…'s: the machine, the folder it shows once listed, one asked for and not answered yet, and why the last could not be listed. */
export interface FolderBrowse {
  node: NodeId;
  name: string;
  listing?: FolderPick;
  loading?: string;
  error?: string;
}

export interface RenderOptions {
  /** Keep the viewport anchored to what it showed: content was inserted above it. */
  anchor?: boolean;
  /** The rail shows at this width, as the user left it or by the width's own. */
  railShown?: boolean;
  /** How much of the chat's items to draw, as what changed asks (`chatDraw`); all of them unless said. */
  chat?: ChatDraw;
}

export interface Roots {
  /** The whole view: it carries whether the rail is shown and whether the host has the button for it. */
  app: HTMLElement;
  /** On a phone's width with no host button: the rail's own button and where the pane is. */
  railbar: HTMLElement;
  pinned: HTMLElement;
  tabs: HTMLElement;
  /** The chat's own pane, round its conversation: what lies over the chat lies in it, and goes with it. */
  chat: HTMLElement;
  stream: HTMLElement;
  sessions: HTMLElement;
  /** The pane a bare terminal shows in. */
  terminal: HTMLElement;
  composer: HTMLElement;
  /** Devices, over the panes while it is open. */
  devices: HTMLElement;
  /** The pane a group chat shows in. */
  groups: HTMLElement;
  /** New group's form or Teammates, over the panes while one is open. */
  team: HTMLElement;
}

// --- helpers ---------------------------------------------------------------------------------

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function setHidden(node: HTMLElement, hidden: boolean): void {
  if (node.hidden !== hidden) node.hidden = hidden;
}

export function setData(node: HTMLElement, name: string, value: string): void {
  if (node.dataset[name] !== value) node.dataset[name] = value;
}

/** Keeps `container`'s children in step with `items`, keyed, creating and moving as needed. */
export function reconcile<T>(container: HTMLElement, items: T[], key: (t: T) => string, create: (t: T) => HTMLElement, update: (e: HTMLElement, t: T) => void): void {
  const existing = new Map<string, HTMLElement>();
  for (const child of Array.from(container.children)) {
    const k = (child as HTMLElement).dataset["key"];
    if (k !== undefined) existing.set(k, child as HTMLElement);
  }
  let cursor: Element | null = container.firstElementChild;
  for (const item of items) {
    const k = key(item);
    let node = existing.get(k);
    if (node) {
      existing.delete(k);
    } else {
      node = create(item);
      node.dataset["key"] = k;
    }
    update(node, item);
    if (node !== cursor) container.insertBefore(node, cursor);
    else cursor = cursor.nextElementSibling;
  }
  for (const stale of existing.values()) stale.remove();
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function clock(at: number): string {
  const d = new Date(at);
  const today = new Date();
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? timeFormat.format(d) : dateFormat.format(d);
}

function pretty(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined) return "";
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function firstLine(value: unknown, max = 120): string {
  const text = typeof value === "string" ? value : pretty(value);
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
}

const STATUS_WORD: Record<Session["status"], string> = {
  idle: "idle",
  busy: "working",
  needs_input: "waiting for input",
  needs_permission: "waiting for permission",
  ended: "ended",
};

/** A status in words, with what an idle session waits on: its own shells, or a dialog in its terminal. */
function statusWord(s: { status: Session["status"]; waiting?: Session["waiting"] | undefined }): string {
  if (s.status === "idle" && s.waiting?.on === "shell") return "waiting on its shell";
  if (s.status === "idle" && s.waiting?.on === "user") return s.waiting.detail ? `waiting for you: ${s.waiting.detail}` : "waiting for you";
  return STATUS_WORD[s.status] ?? String(s.status);
}

/** The chip's dot: a status, or what an idle session waits on. */
function dotStatus(s: Session): string {
  if (s.status === "idle" && s.waiting) return s.waiting.on === "shell" ? "shell" : "waiting";
  return s.status;
}

// --- asks --------------------------------------------------------------------------------------

function askSource(ask: Ask, state: ViewState): string {
  switch (ask.source.kind) {
    case "harness": {
      const card = state.sessions.get(ask.source.session);
      return card ? `${card.session.harness} in ${card.session.title ?? card.session.intent ?? card.session.cwd}` : "a session";
    }
    case "gate":
      return `the gate, on ${ask.source.action}`;
    case "brain":
      return "the brain";
  }
}

/**
 * A chip naming a live session, as the chat's do: it opens the session's tab (`select`). Rows
 * that name one keep it beside their words, shown in their place while the session is live.
 */
function sessionChip(className: string): HTMLButtonElement {
  const chip = el("button", `chip ref ${className}`);
  chip.type = "button";
  chip.dataset["action"] = "select";
  return chip;
}

/** Shows `chip` for the session `card` in place of `words`, or `words` alone when there is no live session to go to. */
function updateSessionChip(chip: HTMLElement, words: HTMLElement, card: SessionCard | undefined, title = "Open its tab"): void {
  setHidden(chip, card === undefined);
  setHidden(words, card !== undefined);
  if (!card) return;
  const who = sessionWho(card.session);
  setText(chip, who);
  setData(chip, "session", card.session.id);
  chip.title = chipTitle(who, title);
}

/** An ask is a form: a single choice answers on the click, a multiple one or a bare field on Answer (or Enter). */
function createAsk(): HTMLElement {
  const root = el("article", "ask");
  const form = el("form", "ask-form");
  form.append(el("div", "ask-options"), el("div", "ask-extra"));
  root.append(el("div", "ask-head"), el("pre", "ask-detail"), form, el("p", "ask-note"));
  const head = root.querySelector(".ask-head")!;
  head.append(el("span", "ask-title"), el("span", "ask-source"), sessionChip("ask-session"));
  return root;
}

/** What the user has picked and typed on an ask's form; `clicked` stands in for the pick on a single choice. */
export function draftOf(form: HTMLFormElement, clicked?: string): AskDraft {
  const selected = clicked !== undefined ? [clicked] : Array.from(form.querySelectorAll<HTMLInputElement>("input.ask-check:checked")).map((i) => i.dataset["option"] ?? "");
  const text = form.querySelector<HTMLInputElement>("input.ask-text")?.value ?? "";
  const remember = form.querySelector<HTMLSelectElement>("select.ask-remember")?.value;
  return { selected, text, ...(remember !== undefined ? { remember } : {}) };
}

/** The Answer button follows the draft: enabled once it makes an answer. */
export function refreshAskForm(form: HTMLFormElement, state: ViewState): void {
  const ask = form.dataset["ask"] ? state.asks.get(form.dataset["ask"]) : undefined;
  const button = form.querySelector<HTMLButtonElement>("button.ask-answer");
  if (!ask || !button) return;
  const answerable = ask.status === "open" && ask.answerableBy.includes("user") && state.connected;
  button.disabled = !answerable || answerParams(ask, draftOf(form)) === undefined;
}

/**
 * The pinned prompts, floating over the frame: a bar saying how many wait, which folds them
 * away to that one line (then naming what they ask) and back, and the prompts under it.
 */
function renderPinned(root: HTMLElement, asks: Ask[], state: ViewState, ui: UiState): void {
  let bar = root.querySelector<HTMLButtonElement>(".pinned-fold");
  let list = root.querySelector<HTMLElement>(".pinned-list");
  if (!bar || !list) {
    bar = actionButton("fold pinned-fold", "", "pinned-fold");
    bar.append(el("span", "pinned-count"), el("span", "pinned-titles"));
    list = el("div", "pinned-list");
    root.append(bar, list);
  }
  setHidden(root, asks.length === 0);
  const folded = ui.pinnedFolded === true;
  bar.setAttribute("aria-expanded", folded ? "false" : "true");
  bar.title = folded ? "Show the prompts" : "Fold the prompts away";
  setText(bar.querySelector(".pinned-count")!, `${asks.length} ${asks.length === 1 ? "prompt" : "prompts"} waiting`);
  const titles = bar.querySelector<HTMLElement>(".pinned-titles")!;
  setText(titles, folded ? asks.map((a) => a.title).join(" · ") : "");
  setHidden(titles, !folded);
  setHidden(list, folded);
  reconcile(list, asks, (a) => `ask:${a.id}`, createAsk, (node, ask) => updateAsk(node, ask, state));
  // The ask the user was answering gave way to the next one of its sequence: the focus follows.
  if (!folded && ui.pinnedFocus && !root.contains(document.activeElement)) {
    list.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled)")?.focus();
  }
}

/**
 * A session's open asks as the dock's card, above the send box: each the form a pinned prompt is
 * (its question or the tool it would run, what it means, its options and what each does, a field
 * for another answer), answered as one is. Under them, the way to the terminal's own dialog, where
 * the session's terminal shows one (`showTerminal`). The panel and the terminal's bar make way.
 */
export function renderDockAsks(dock: HTMLElement, session: string, asks: Ask[], state: ViewState, showTerminal: (() => void) | undefined): void {
  dock.querySelectorAll(":scope > .dialog-panel, :scope > .dialog-switch").forEach((n) => n.remove());
  let card = dock.querySelector<HTMLElement>(":scope > .dock-asks");
  // The card is its session's: another session's is drawn afresh, its ticks and words with it.
  if (card && card.dataset["session"] !== session) {
    card.remove();
    card = null;
  }
  if (!card) {
    card = el("section", "dock-asks");
    card.dataset["session"] = session;
    card.setAttribute("aria-label", "What the session asks");
    const terminal = el("button", "dialog-terminal dock-asks-terminal", "Show terminal");
    terminal.type = "button";
    const foot = el("div", "dock-asks-foot");
    foot.append(terminal);
    card.append(el("div", "dock-asks-list"), foot);
    dock.append(card);
  }
  reconcile(card.querySelector<HTMLElement>(".dock-asks-list")!, asks, (a) => `ask:${a.id}`, createAsk, (node, ask) => updateAsk(node, ask, state));
  const terminal = card.querySelector<HTMLButtonElement>(".dock-asks-terminal")!;
  terminal.onclick = showTerminal ?? null;
  setHidden(card.querySelector<HTMLElement>(".dock-asks-foot")!, showTerminal === undefined);
}

function textPlaceholder(ask: Ask): string {
  if (ask.type === "permission") return "Add a note with your answer";
  if (ask.type === "input") return "Type your answer";
  return "Or type another answer";
}

function updateAsk(node: HTMLElement, ask: Ask, state: ViewState): void {
  setData(node, "ask", ask.id);
  setData(node, "status", ask.status);
  setData(node, "type", ask.type);
  setData(node, "multiple", ask.multiple ? "1" : "0");
  // An agent's ask: the paths in its words are that agent's, wherever the ask shows.
  if (ask.source.kind === "harness") setData(node, "asker", ask.source.session);
  else delete node.dataset["asker"];
  setLinkedText(node.querySelector<HTMLElement>(".ask-title")!, ask.title);
  const source = node.querySelector<HTMLElement>(".ask-source")!;
  setText(source, askSource(ask, state));
  // The session that asks, a press away; one only its terminal answers opens on the terminal, where the view can show it.
  const card = ask.source.kind === "harness" ? state.sessions.get(ask.source.session) : undefined;
  const chip = node.querySelector<HTMLElement>(".ask-session")!;
  const inTerminal = card !== undefined && ask.status === "open" && ask.answerableBy.length === 0 && sessionTerminal(state, card.session) !== undefined;
  updateSessionChip(chip, source, card, inTerminal ? "Answer it in its terminal" : "Open its tab");
  if (inTerminal) setData(chip, "mode", "terminal");
  else delete chip.dataset["mode"];
  // The tool's input or the question's words, its paths links as in a message.
  const detail = node.querySelector<HTMLElement>(".ask-detail")!;
  setLinkedText(detail, ask.detail ?? "");
  setHidden(detail, !ask.detail);

  const answerable = ask.status === "open" && ask.answerableBy.includes("user") && state.connected;
  const form = node.querySelector<HTMLFormElement>("form.ask-form")!;
  setData(form, "ask", ask.id);
  const options = node.querySelector<HTMLElement>(".ask-options")!;
  const described = ask.options.some((o) => o.description);
  setData(options, "layout", described || ask.multiple ? "column" : "row");
  if (ask.multiple) {
    // Ticks live in the DOM: the reconcile keeps them across renders.
    reconcile(
      options,
      ask.options,
      (o) => `check:${o.id}`,
      () => {
        const label = el("label", "ask-choice");
        const check = el("input", "ask-check");
        check.type = "checkbox";
        const text = el("span", "option-text");
        text.append(el("span", "option-label"), el("span", "option-desc"));
        label.append(check, text);
        return label;
      },
      (l, o) => {
        const check = l.querySelector<HTMLInputElement>("input.ask-check")!;
        setData(check, "option", o.id);
        check.disabled = !answerable;
        setText(l.querySelector(".option-label")!, o.label);
        const desc = l.querySelector<HTMLElement>(".option-desc")!;
        setText(desc, o.description ?? "");
        setHidden(desc, !o.description);
      },
    );
  } else {
    reconcile(
      options,
      ask.options,
      (o) => `button:${o.id}`,
      () => {
        const button = el("button", "option");
        button.type = "button";
        button.append(el("span", "option-label"), el("span", "option-desc"));
        return button;
      },
      (b, o) => {
        const button = b as HTMLButtonElement;
        setData(button, "action", "answer");
        setData(button, "ask", ask.id);
        setData(button, "option", o.id);
        setData(button, "style", o.style ?? "default");
        setText(button.querySelector(".option-label")!, o.label);
        const desc = button.querySelector<HTMLElement>(".option-desc")!;
        setText(desc, o.description ?? "");
        setHidden(desc, !o.description);
        button.disabled = !answerable;
      },
    );
  }

  const extra = node.querySelector<HTMLElement>(".ask-extra")!;
  const wantText = ask.allowsText === true && ask.status === "open";
  const wantRemember = ask.source.kind === "gate" && ask.status === "open";
  const wantAnswer = ask.status === "open" && (ask.multiple === true || ask.options.length === 0);
  let text = extra.querySelector<HTMLInputElement>("input.ask-text");
  if (wantText && !text) {
    text = el("input", "ask-text");
    text.type = "text";
    text.dataset["ask"] = ask.id;
    extra.prepend(text);
  } else if (!wantText && text) {
    text.remove();
    text = null;
  }
  if (text) {
    if (text.placeholder !== textPlaceholder(ask)) text.placeholder = textPlaceholder(ask);
    text.disabled = !answerable;
  }
  let remember = extra.querySelector<HTMLSelectElement>("select.ask-remember");
  if (wantRemember && !remember) {
    remember = el("select", "ask-remember");
    remember.dataset["ask"] = ask.id;
    for (const [value, label] of [
      ["once", "Just this once"],
      ["session", "For this session"],
      ["always", "Always"],
    ]) {
      const o = el("option", undefined, label);
      o.value = value!;
      remember.append(o);
    }
    extra.append(remember);
  } else if (!wantRemember && remember) {
    remember.remove();
  }
  let answer = extra.querySelector<HTMLButtonElement>("button.ask-answer");
  if (wantAnswer && !answer) {
    answer = el("button", "ask-answer", "Answer");
    answer.type = "submit";
    extra.append(answer);
  } else if (!wantAnswer && answer) {
    answer.remove();
    answer = null;
  }
  if (answer) refreshAskForm(form, state);
  setHidden(extra, !wantText && !wantRemember && !wantAnswer);

  const note = node.querySelector<HTMLElement>(".ask-note")!;
  let noteText = "";
  if (ask.status === "open" && ask.answerableBy.length === 0) noteText = "Answer this one in the terminal.";
  else if (ask.status === "open" && !state.connected) noteText = "Reconnecting to cophylad before this can be answered.";
  else if (ask.status === "answered" && ask.answer) noteText = `Answered ${answerWords(ask, ask.answer)}`;
  else if (ask.status === "expired") noteText = "Expired unanswered.";
  else if (ask.status === "cancelled") noteText = "Closed: answered in the terminal or no longer needed.";
  setText(note, noteText);
  setHidden(note, noteText === "");
}

// --- tabs ------------------------------------------------------------------------------------

const TONE_WORD: Record<ReturnType<typeof tabTone>, string> = { ask: "waiting for you", active: "working", shell: "waiting on its shell", done: "done, not looked at yet", quiet: "idle" };

/**
 * A tab is one line: the agent's mark and the name. The mark is in colour or grey, with a
 * dot or none, by what the session is doing (`tabTone`), and sits in a black terminal window
 * when the session runs in a terminal tether holds; a bare terminal is that window with a
 * prompt in it. A session the tracker follows has its asks at the end of the line, answered of
 * all ("1/3"), and the green dot on its mark while one has an answer not read here, at work or
 * not: only the yellow dot, waiting on the user, is over it.
 */
function createTab(): HTMLElement {
  const tab = el("button", "tab");
  tab.type = "button";
  tab.dataset["action"] = "select";
  const icon = el("span", "agent-icon");
  icon.setAttribute("role", "img");
  icon.append(el("span", "agent-mark"));
  // A crescent while the session is in focus, and before it a crown while it leads.
  const focus = el("span", "tab-focus");
  focus.setAttribute("role", "img");
  focus.setAttribute("aria-label", "in focus");
  focus.hidden = true;
  const asks = el("span", "tab-asks");
  asks.hidden = true;
  tab.append(icon, el("span", "tab-title"), createTabLead(), focus, asks);
  return tab;
}

function updateTab(tab: HTMLElement, card: SessionCard, state: ViewState, ui: UiState): void {
  const s = card.session;
  setData(tab, "session", s.id);
  setData(tab, "status", s.status);
  tab.setAttribute("aria-current", ui.selected === s.id ? "true" : "false");
  const tone = tabTone(card);
  const icon = tab.querySelector<HTMLElement>(".agent-icon")!;
  setData(icon, "harness", s.harness);
  setData(icon, "tone", tone);
  setData(icon, "tether", inTether(s) ? "1" : "0");
  const where = s.native.job !== undefined ? " background job" : inTether(s) ? " in a terminal" : "";
  const agents = agentsAtWork(s, Date.now());
  const toneWord =
    tone === "ask" && s.waiting?.on === "user" && s.waiting.detail
      ? `${TONE_WORD.ask}: ${s.waiting.detail}`
      : tone === "shell" && s.waiting?.on !== "shell" && agents > 0
        ? `waiting on ${agents === 1 ? "a sub-agent" : `${agents} sub-agents`}`
        : TONE_WORD[tone];
  const asks = tabAsks(state, s.id, ui.track.seen.get(s.id));
  const notes = openNotesOf(state, s.id);
  setData(icon, "unread", asks?.unread || notes.length > 0 || (s.status === "ended" && pinUnread(state, s.id)) ? "1" : "");
  const count = tab.querySelector<HTMLElement>(".tab-asks")!;
  setHidden(count, asks === undefined);
  let askWords = "";
  if (asks) {
    setText(count, `${asks.answered}/${asks.total}`);
    setData(count, "done", String(asks.answered === asks.total));
    setData(count, "unread", asks.unread ? "1" : "");
    askWords = `${asks.answered} of ${asks.total} ask${asks.total === 1 ? "" : "s"} answered${asks.unread ? ", an answer not read yet" : ""}`;
    count.setAttribute("aria-label", askWords);
  }
  const noteWords = notes.length === 0 ? "" : notes.length === 1 ? ", a note for you" : `, ${notes.length} notes for you`;
  const closedNow = s.status === "ended";
  const words = `${s.harness}${where}, ${closedNow ? "closed" : toneWord}${asks?.unread || (closedNow && pinUnread(state, s.id)) ? ", an answer to read" : ""}${noteWords}`;
  icon.setAttribute("aria-label", words);
  setText(tab.querySelector(".tab-title")!, sessionLabel(s));
  const ws = workspaceName(state, s);
  const focus = updateTabFocus(tab, state, s.id);
  const leads = updateTabLead(tab, state, s.id);
  const pinned = updateTabPin(tab, s, state);
  tab.title = `${pinned ? `${pinned}\n` : ""}${words}\n${ws ? `${ws}: ` : ""}${s.cwd}${leads ? `\n${leads}` : ""}${focus ? `\n${focus}` : ""}${askWords ? `\n${askWords}` : ""}`;
}

/**
 * A folder's heading, its sessions' tabs, the tabs of the agent CLIs waiting there for their
 * first prompt, and the workspaces inside it, each a group like this one.
 */
function createGroup(): HTMLElement {
  const group = el("div", "tab-group");
  // The name folds the group's tabs and the groups inside it away and back.
  // After the sessions' tabs and the waiting CLIs', the group chats whose home is this folder.
  group.append(actionButton("tab-group-name", "", "group-fold"), el("div", "tab-group-list"), el("div", "tab-group-list tab-group-waiting"), el("div", "tab-group-chats"), el("div", "tab-subgroups"));
  return group;
}

function updateGroup(node: HTMLElement, group: SessionGroup, state: ViewState, ui: UiState, chats: Map<string, Group[]>): void {
  // Its own parts only: the groups inside it hold the same ones.
  const name = node.querySelector<HTMLElement>(":scope > .tab-group-name")!;
  const folded = ui.folded.has(group.key);
  setText(name, groupHeading(group.name, group.count, folded));
  name.title = group.path;
  setData(name, "group", group.key);
  name.setAttribute("aria-expanded", folded ? "false" : "true");
  // Its folder, for a section dropped on it or made under its heading.
  setData(node, "node", group.node ?? "");
  setData(node, "path", group.path);
  updateGroupParts(node, group, folded, state, ui, chats);
}

/** A heading's tabs, its group chats and the groups inside it, a folder's or a section's alike. */
function updateGroupParts(node: HTMLElement, group: SessionGroup, folded: boolean, state: ViewState, ui: UiState, chats: Map<string, Group[]>): void {
  const list = node.querySelector<HTMLElement>(":scope > .tab-group-list:not(.tab-group-waiting)")!;
  setHidden(list, folded || (group.section !== undefined && group.sessions.length === 0));
  reconcile(list, group.sessions, (c) => c.session.id, createTab, (tab, c) => updateTab(tab, c, state, ui));
  const waiting = node.querySelector<HTMLElement>(":scope > .tab-group-waiting")!;
  setHidden(waiting, folded || group.terminals.length === 0);
  // A section holds bare terminals too: their tabs say what Terminals' would.
  reconcile(waiting, group.terminals, (t) => t.id, createTermTab, (tab, t) => updateTermTab(tab, t, state, ui, true, waitingAgent(state, t)));
  renderGroupChats(node.querySelector<HTMLElement>(":scope > .tab-group-chats")!, chats.get(group.key) ?? [], folded, ui);
  const inner = node.querySelector<HTMLElement>(":scope > .tab-subgroups")!;
  setHidden(inner, folded || group.groups.length === 0);
  reconcile(inner, group.groups, (g) => g.key, createRailGroup, (n, g) => updateRailGroup(n, g, state, ui, chats));
}

/** A heading of the rail's list, a folder's or a section's. */
function createRailGroup(g: SessionGroup): HTMLElement {
  return g.section !== undefined ? createSectionGroup() : createGroup();
}

function updateRailGroup(node: HTMLElement, g: SessionGroup, state: ViewState, ui: UiState, chats: Map<string, Group[]>): void {
  if (g.section !== undefined) updateSectionGroup(node, g, state, ui, chats);
  else updateGroup(node, g, state, ui, chats);
}

/**
 * A section the user made: its heading, which folds it as a folder's does and is dragged to move
 * it, with its mark and ⋮ (its menu), or the field its name is typed in; then the tabs in it, its
 * group chats, a line while it is empty, and the sections and folders inside it.
 */
function createSectionGroup(): HTMLElement {
  const group = el("div", "tab-group section-group");
  const head = el("div", "section-head");
  const name = actionButton("tab-group-name section-name", "", "group-fold");
  name.append(sectionIcon(), el("span", "section-title"));
  const field = el("input", "section-rename");
  field.type = "text";
  field.maxLength = 80;
  field.spellcheck = false;
  field.autocomplete = "off";
  field.setAttribute("aria-label", "The section's name");
  field.hidden = true;
  const more = actionButton("section-more", "", "section-menu");
  more.append(el("span", "dots-mark"));
  more.setAttribute("aria-haspopup", "menu");
  head.append(name, field, more);
  const empty = el("p", "section-empty", "Empty: drag a tab here, or move one in from its menu.");
  group.append(head, el("div", "tab-group-list"), el("div", "tab-group-list tab-group-waiting"), el("div", "tab-group-chats"), empty, el("div", "tab-subgroups"));
  return group;
}

function updateSectionGroup(node: HTMLElement, group: SessionGroup, state: ViewState, ui: UiState, chats: Map<string, Group[]>): void {
  const id = group.section!;
  const s = state.sections.get(id);
  setData(node, "section", id);
  setData(node, "byFolder", String(s?.byFolder === true));
  const head = node.querySelector<HTMLElement>(":scope > .section-head")!;
  const name = head.querySelector<HTMLButtonElement>(":scope > .section-name")!;
  const folded = ui.folded.has(group.key);
  setText(name.querySelector(".section-title")!, groupHeading(group.name, group.count, folded));
  setData(name, "group", group.key);
  setData(name, "section", id);
  name.setAttribute("aria-expanded", folded ? "false" : "true");
  name.title = `${group.name}: a section of yours${s?.byFolder ? ", grouped by folder" : ""}. Click to fold it; drag it to move it`;
  const renaming = ui.sectionRename?.id === id;
  setHidden(name, renaming);
  const field = head.querySelector<HTMLInputElement>(":scope > .section-rename")!;
  setHidden(field, !renaming);
  if (renaming && document.activeElement !== field && field.value !== ui.sectionRename!.draft) field.value = ui.sectionRename!.draft;
  const more = head.querySelector<HTMLButtonElement>(":scope > .section-more")!;
  setData(more, "section", id);
  more.setAttribute("aria-label", `${group.name}: its menu`);
  more.title = "Rename, group by folder, move or delete it";
  more.setAttribute("aria-expanded", ui.sectionMenu?.target.kind === "section" && ui.sectionMenu.target.id === id ? "true" : "false");
  setHidden(more, !sectionsWritable(state) || renaming);
  setHidden(node.querySelector<HTMLElement>(":scope > .section-empty")!, folded || group.count > 0 || group.groups.length > 0);
  updateGroupParts(node, group, folded, state, ui, chats);
}

function createTermTab(): HTMLElement {
  const tab = createTab();
  tab.classList.add("term-tab");
  tab.dataset["action"] = "select-terminal";
  return tab;
}

/**
 * Terminals: a heading like a folder's, which folds them away the same way, and the bare
 * terminals' tabs; with more than one machine, under each machine's name, which folds its own.
 */
function renderTerminals(node: HTMLElement, terminals: Terminal[], state: ViewState, ui: UiState): void {
  setHidden(node, terminals.length === 0);
  const name = node.querySelector<HTMLElement>(":scope > .tab-group-name")!;
  const folded = ui.folded.has(TERMINALS_GROUP);
  setText(name, groupHeading("Terminals", terminals.length, folded));
  name.setAttribute("aria-expanded", folded ? "false" : "true");
  const groups = terminalGroups(state, terminals);
  const list = node.querySelector<HTMLElement>(":scope > .tab-terminals")!;
  setHidden(list, folded || groups !== undefined);
  reconcile(list, groups ? [] : terminals, (t) => t.id, createTermTab, (tab, t) => updateTermTab(tab, t, state, ui, true));
  const machines = node.querySelector<HTMLElement>(":scope > .terminal-machines")!;
  setHidden(machines, folded || groups === undefined);
  reconcile(machines, groups ?? [], (g) => g.node, createMachineGroup, (n, g) => updateMachineGroup(n, g, state, ui));
}

/** The fold key of the Terminals heading: no folder group's, which all hold a newline. */
const TERMINALS_GROUP = "terminals";
/** And of the Transfers heading. */
const TRANSFERS_GROUP = "transfers";

/** A transfer's state, as its dot says it. */
const TRANSFER_STATE_WORDS: Record<TransferRow["state"], string> = { running: "Sending", queued: "Queued", waiting: "Waiting", done: "Landed", failed: "Failed", cancelled: "Cancelled" };

/** A line of `a · b · c` that wraps between its pieces alone, never inside `552 KB` or `6 MB/s`, each `·` kept with the piece before it. */
function setPieces(node: HTMLElement, text: string): void {
  if (node.dataset["text"] === text) return;
  node.dataset["text"] = text;
  const pieces = text === "" ? [] : text.split(" · ");
  node.replaceChildren(...pieces.flatMap((p, i) => [...(i > 0 ? [" "] : []), el("span", "transfer-piece", i < pieces.length - 1 ? `${p} ·` : p)]));
}

/**
 * Transfers, while there are any: a heading folded like a folder's, with Dismiss all while
 * some ended, and a row per transfer, the ones under way first: a dot for its state, the
 * file's or the folder's name, `via relay` when its bytes ride the server's relay, × to
 * dismiss one that ended; why it was sent; who sent it between which machines, with its size
 * and the time once it ended; while under way a bar; how far with the speed and the time
 * left, or why it waits or failed, beside Cancel or Retry; Show in folder where it landed on
 * this computer.
 */
function renderTransfers(node: HTMLElement, rows: TransferRow[], state: ViewState, ui: UiState): void {
  setHidden(node, rows.length === 0);
  const name = node.querySelector<HTMLElement>(":scope > .transfers-head > .tab-group-name")!;
  const folded = ui.folded.has(TRANSFERS_GROUP);
  setText(name, groupHeading("Transfers", rows.length, folded));
  name.setAttribute("aria-expanded", folded ? "false" : "true");
  const ended = rows.filter((r) => r.dismiss);
  const clear = node.querySelector<HTMLButtonElement>(":scope > .transfers-head > .transfers-clear")!;
  setHidden(clear, ended.length === 0);
  clear.disabled = !state.connected || ended.every((r) => ui.transferBusy?.has(r.id) === true);
  const list = node.querySelector<HTMLElement>(":scope > .transfer-list")!;
  setHidden(list, folded);
  reconcile(list, rows, (r) => r.id, createTransfer, (n, r) => updateTransfer(n, r, state, ui));
}

function createTransfer(): HTMLElement {
  const row = el("div", "transfer");
  const head = el("div", "transfer-head");
  const dot = el("span", "transfer-dot");
  dot.setAttribute("role", "img");
  const dismiss = actionButton("transfer-button transfer-x", "×", "transfer-dismiss");
  dismiss.title = "Dismiss: take it off the list";
  head.append(dot, el("span", "transfer-name"), el("span", "transfer-relay", "via relay"), dismiss);
  const bar = el("div", "transfer-bar");
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.append(el("span", "transfer-fill"));
  const foot = el("div", "transfer-foot");
  const show = actionButton("transfer-button transfer-show", "Show in folder", "transfer-reveal");
  show.title = "Show it in this computer's file manager";
  const retry = actionButton("transfer-button", "Retry", "transfer-retry");
  retry.title = "Try again from what came";
  const cancel = actionButton("transfer-button", "Cancel", "transfer-cancel");
  cancel.title = "Stop it and delete what came";
  foot.append(el("div", "transfer-words"), show, retry, cancel);
  row.append(head, el("div", "transfer-reason"), el("div", "transfer-meta"), bar, foot);
  return row;
}

function updateTransfer(row: HTMLElement, r: TransferRow, state: ViewState, ui: UiState): void {
  setData(row, "state", r.state);
  row.title = r.title;
  const dot = row.querySelector<HTMLElement>(".transfer-dot")!;
  if (dot.getAttribute("aria-label") !== TRANSFER_STATE_WORDS[r.state]) {
    dot.setAttribute("aria-label", TRANSFER_STATE_WORDS[r.state]);
    dot.title = TRANSFER_STATE_WORDS[r.state];
  }
  setText(row.querySelector(".transfer-name")!, r.name);
  setHidden(row.querySelector<HTMLElement>(".transfer-relay")!, !r.relay);
  const reason = row.querySelector<HTMLElement>(".transfer-reason")!;
  setText(reason, r.reason ?? "");
  setHidden(reason, r.reason === undefined);
  setPieces(row.querySelector<HTMLElement>(".transfer-meta")!, r.endedAt !== undefined ? `${r.meta} · ${clock(r.endedAt)}` : r.meta);
  const bar = row.querySelector<HTMLElement>(".transfer-bar")!;
  setHidden(bar, r.state !== "running" && r.state !== "queued" && r.state !== "waiting");
  const percent = String(Math.round(r.done * 1000) / 10);
  bar.setAttribute("aria-valuenow", percent);
  bar.setAttribute("aria-label", `${r.name}: ${percent}%`);
  if (bar.style.getPropertyValue("--done") !== `${percent}%`) bar.style.setProperty("--done", `${percent}%`);
  const words = row.querySelector<HTMLElement>(".transfer-words")!;
  // why it failed is a sentence, wrapped as one; how far one is goes in pieces
  if (r.state === "failed") {
    delete words.dataset["text"];
    setText(words, r.words);
  } else setPieces(words, r.words);
  setHidden(words, r.words === "");
  const busy = ui.transferBusy?.has(r.id) === true || !state.connected;
  for (const b of Array.from(row.querySelectorAll<HTMLButtonElement>(".transfer-button"))) {
    setData(b, "id", r.id);
    const action = b.dataset["action"];
    setHidden(b, !(action === "transfer-reveal" ? r.reveal : action === "transfer-retry" ? r.retry : action === "transfer-cancel" ? r.cancel : r.dismiss));
    b.disabled = busy;
  }
  const x = row.querySelector<HTMLElement>(".transfer-x")!;
  const label = `Dismiss ${r.name}`;
  if (x.getAttribute("aria-label") !== label) x.setAttribute("aria-label", label);
}
/** A machine's under Terminals. */
const machineGroupKey = (node: string): string => `${TERMINALS_GROUP}:${node}`;

/** One machine's terminals, headed by its name, which folds them as a folder's name does. */
function createMachineGroup(): HTMLElement {
  const group = el("div", "tab-group machine-group");
  group.append(actionButton("tab-group-name", "", "group-fold"), el("div", "tab-terminals"));
  return group;
}

function updateMachineGroup(node: HTMLElement, g: TerminalGroup, state: ViewState, ui: UiState): void {
  const key = machineGroupKey(g.node);
  const name = node.querySelector<HTMLElement>(":scope > .tab-group-name")!;
  const folded = ui.folded.has(key);
  setText(name, groupHeading(g.name, g.terminals.length, folded));
  setData(name, "group", key);
  name.title = g.node === state.client?.node ? `Terminals on ${g.name}, this computer` : `Terminals on ${g.name}`;
  name.setAttribute("aria-expanded", folded ? "false" : "true");
  const list = node.querySelector<HTMLElement>(":scope > .tab-terminals")!;
  setHidden(list, folded);
  // Under the machine's name, a tab need not say it again.
  reconcile(list, g.terminals, (t) => t.id, createTermTab, (tab, t) => updateTermTab(tab, t, state, ui, false));
}

/** A bare terminal's tab: under Terminals, or (`waiting`) in its folder's group, an agent CLI waiting for its first prompt. */
function updateTermTab(tab: HTMLElement, t: Terminal, state: ViewState, ui: UiState, withMachine: boolean, waiting = false): void {
  setData(tab, "terminal", t.id);
  setData(tab, "status", t.status === "running" ? "idle" : "ended");
  tab.setAttribute("aria-current", ui.terminal === t.id ? "true" : "false");
  const icon = tab.querySelector<HTMLElement>(".agent-icon")!;
  const mark = terminalMark(t);
  setData(icon, "harness", mark.harness);
  setData(icon, "tone", "quiet");
  // The same black window a session in a terminal has its mark in, with a prompt for a plain program.
  setData(icon, "tether", "1");
  icon.setAttribute("aria-label", t.status !== "running" ? `${mark.kind}, ended` : waiting ? `${mark.kind}, waiting for its first prompt` : mark.kind);
  setText(tab.querySelector(".tab-title")!, waiting ? waitingLabel(t) : terminalTabLabel(state, t, withMachine));
  tab.title = `${t.argv0} in ${t.cwd}${t.status === "running" ? "" : ", ended"}${t.windows > 0 ? `, ${t.windows} window${t.windows === 1 ? "" : "s"} open` : ""}`;
}

/** One paired phone: its name, whether it is here, and the button that forgets it. */
function createController(): HTMLElement {
  const row = el("div", "controller");
  const main = el("span", "controller-main");
  main.append(el("span", "controller-name"), el("span", "controller-sub"));
  const revoke = el("button", "controller-revoke", "Forget");
  revoke.type = "button";
  revoke.dataset["action"] = "controller-revoke";
  row.append(el("span", "dot"), main, revoke);
  return row;
}

function updateController(node: HTMLElement, controller: Controller, state: ViewState): void {
  setData(node, "controller", controller.id);
  setData(node.querySelector<HTMLElement>(".dot")!, "status", controller.connected ? "connected" : "gone");
  setText(node.querySelector(".controller-name")!, controller.name);
  const now = Date.now();
  const access = accessWords(controller.access, state);
  // a shared computer's session ends with its tab, and its hour is only the latest that can be
  const end = endWords(controller.expiresAt, now);
  setText(node.querySelector(".controller-sub")!, [controllerWords(controller, now, state.client?.controller), access === "everything" ? "" : access, end !== undefined && controller.session ? `${end} at the latest` : (end ?? "")].filter(Boolean).join(" · "));
  const revoke = node.querySelector<HTMLButtonElement>(".controller-revoke")!;
  revoke.dataset["controller"] = controller.id;
  revoke.disabled = !state.connected;
}

// --- nodes: one card per machine, and the spend ---------------------------------------------

function createOwner(): HTMLElement {
  const row = el("div", "node-session");
  row.append(el("span", "node-session-name"), el("span", "node-session-cpu"), el("span", "node-session-mem"));
  return row;
}

function updateOwner(node: HTMLElement, owner: OwnerRow): void {
  setData(node, "kind", owner.kind);
  setText(node.querySelector(".node-session-name")!, owner.label);
  setText(node.querySelector(".node-session-cpu")!, percentWords(owner.cpu));
  setText(node.querySelector(".node-session-mem")!, bytesWords(owner.memory));
}

/** A fold's switch: its label, and the arrow the stylesheet draws from `aria-expanded`. */
function createFold(className: string): HTMLButtonElement {
  const b = actionButton(`fold ${className}`, "", "toggle");
  b.append(el("span", "fold-label"));
  return b;
}

function updateFold(b: HTMLElement, key: string, label: string, open: boolean): void {
  setData(b, "target", key);
  setText(b.querySelector(".fold-label")!, label);
  b.setAttribute("aria-expanded", open ? "true" : "false");
}

/**
 * A machine's card in Devices: its name the user sets, with what it is beside it (this
 * computer, the primary, hands) and Rename; a line of facts; its readings, and its processes
 * folded until the user opens them; its desktop, and its localhost's web pages opened here
 * (portview.ts); and at its foot Make primary, Restart and Remove or Leave, each asked in place.
 */
function createNodeCard(): HTMLElement {
  const card = el("article", "node-card");
  const head = el("header", "node-head");
  const title = el("div", "node-title");
  const line = el("div", "node-name-line");
  line.append(el("h3", "node-name"), el("span", "node-tags"));
  const account = el("div", "node-account");
  account.append(el("p", "node-account-text"), actionButton("node-account-join", "Join them", "node-account-join"));
  title.append(line, createRenameForm(), el("p", "node-facts"), account);
  head.append(el("span", "dot"), title, actionButton("node-rename", "Rename", "node-rename"));
  const foot = el("footer", "node-foot");
  foot.append(createNodePromote(), createRestart(), createNodeGrant());
  card.append(head, el("div", "node-bars"), createFold("node-processes"), el("div", "node-sessions"), createRemote(), createPorts(), createAgents(), foot);
  return card;
}

/** The name, the user's to set: a field in place of it, with Save and Cancel. */
function createRenameForm(): HTMLFormElement {
  const form = el("form", "node-rename-form");
  const input = el("input", "node-rename-input");
  input.type = "text";
  input.maxLength = 64;
  input.required = true;
  input.autocomplete = "off";
  input.setAttribute("aria-label", "the machine's name");
  const save = el("button", "node-rename-save", "Save");
  save.type = "submit";
  form.append(input, save, actionButton("node-rename-cancel", "Cancel", "node-rename-cancel"));
  return form;
}

/** The role, the user's to choose: Make primary, asked in place. */
function createNodePromote(): HTMLElement {
  const block = el("div", "node-choose");
  const buttons = el("div", "node-choose-buttons");
  buttons.append(actionButton("node-promote", "Make primary", "node-promote"), actionButton("node-promote-confirm", "Make primary", "node-promote-confirm"), actionButton("node-promote-cancel", "Cancel", "node-promote-cancel"));
  block.append(el("p", "node-choose-ask"), buttons);
  return block;
}

/** The card's head: the name, or the field renaming it; what the machine is; its facts; and Rename. */
function updateNodeHead(node: HTMLElement, card: NodeCard, state: ViewState, ui: UiState): void {
  const renaming = ui.renaming?.node === card.node.id ? ui.renaming : undefined;
  const name = node.querySelector<HTMLElement>(".node-name")!;
  setText(name, card.node.name);
  setHidden(node.querySelector<HTMLElement>(".node-name-line")!, renaming !== undefined);
  const facts = machineFacts(state, card.node, Date.now());
  reconcile(
    node.querySelector<HTMLElement>(".node-tags")!,
    facts.tags,
    (t) => t.key,
    () => el("span", "node-tag"),
    (tag, t) => {
      setData(tag, "tag", t.key);
      setText(tag, t.label);
      tag.title = t.title;
    },
  );
  setText(node.querySelector(".node-facts")!, facts.line);
  const words = accountWords(state, card.node);
  const account = node.querySelector<HTMLElement>(".node-account")!;
  setHidden(account, words === undefined);
  if (words) {
    setData(account, "tone", words.tone);
    setText(account.querySelector(".node-account-text")!, words.text);
    const join = account.querySelector<HTMLButtonElement>(".node-account-join")!;
    setHidden(join, words.join === undefined);
    setText(join, ui.accountJoining ? "Joining…" : (words.join ?? "Join them"));
    join.disabled = !state.connected || ui.accountJoining === true;
    join.title = "Join the machines of the account this computer is signed in to";
  }
  const form = node.querySelector<HTMLFormElement>(".node-rename-form")!;
  setHidden(form, !renaming);
  form.dataset["node"] = card.node.id;
  const input = form.querySelector<HTMLInputElement>(".node-rename-input")!;
  // the field starts from the name once, as it opens, and is the user's after
  if (renaming && form.dataset["open"] !== card.node.id) {
    input.value = card.node.name;
    form.dataset["open"] = card.node.id;
  }
  if (!renaming) delete form.dataset["open"];
  input.disabled = renaming?.busy === true;
  const save = form.querySelector<HTMLButtonElement>(".node-rename-save")!;
  setText(save, renaming?.busy ? "Saving…" : "Save");
  save.disabled = !state.connected || renaming?.busy === true;
  const rename = node.querySelector<HTMLButtonElement>(".node-rename")!;
  setHidden(rename, !renamable(state, card.node) || renaming !== undefined);
  rename.dataset["node"] = card.node.id;
  rename.title = `Name ${card.node.name} as you call it`;
  rename.disabled = !state.connected;
}

function updateNodePromote(block: HTMLElement, card: NodeCard, state: ViewState, ui: UiState): void {
  const offer = promoteOffer(state, card.node);
  const promoting = ui.promoting?.node === card.node.id ? ui.promoting : undefined;
  setHidden(block, !offer && !promoting);
  setData(block, "asking", promoting ? "1" : "0");
  if (block.hidden) return;
  const ask = block.querySelector<HTMLElement>(".node-choose-ask")!;
  setText(ask, promoting?.phase === "asking" && offer ? offer.ask : "");
  setHidden(ask, promoting?.phase !== "asking");
  const start = block.querySelector<HTMLButtonElement>(".node-promote")!;
  setHidden(start, !offer || promoting !== undefined);
  start.dataset["node"] = card.node.id;
  start.title = offer?.title ?? "";
  start.disabled = !state.connected;
  const confirm = block.querySelector<HTMLButtonElement>(".node-promote-confirm")!;
  setHidden(confirm, promoting === undefined);
  confirm.dataset["node"] = card.node.id;
  setText(confirm, promoting?.phase === "promoting" ? "Making it the primary…" : "Make primary");
  confirm.disabled = !state.connected || promoting?.phase === "promoting";
  setHidden(block.querySelector<HTMLElement>(".node-promote-cancel")!, promoting?.phase !== "asking");
}

/** A machine's grant at its card's foot: Remove, asked in place; on this node, once it joined another, Leave. When it ends and whether to invite it again are in its head. */
function createNodeGrant(): HTMLElement {
  const block = el("div", "node-grant");
  const buttons = el("div", "node-grant-buttons");
  buttons.append(
    actionButton("node-remove", "Remove", "node-remove"),
    actionButton("node-remove-confirm", "Remove", "node-remove-confirm"),
    actionButton("node-leave", "Leave", "node-leave"),
    actionButton("node-leave-confirm", "Leave", "node-leave-confirm"),
    actionButton("node-grant-cancel", "Cancel", "node-grant-cancel"),
  );
  block.append(el("p", "node-grant-ask"), buttons);
  return block;
}

function updateNodeGrant(block: HTMLElement, card: NodeCard, state: ViewState, ui: UiState, words: ReturnType<typeof nodeGrantWords>): void {
  const self = card.node.id === hereNode(state);
  const leaving = self && membershipOffer(state) === "leave";
  const removing = ui.removing?.node === card.node.id ? ui.removing : undefined;
  setHidden(block, !(words.removable || leaving));
  setData(block, "asking", removing !== undefined || (leaving && ui.leaving !== undefined) ? "1" : "0");
  if (block.hidden) return;
  const asking = removing?.phase === "asking" || (leaving && ui.leaving === "asking");
  const ask = block.querySelector<HTMLElement>(".node-grant-ask")!;
  const primary = [...state.nodes.values()].find((n) => n.role === "primary")?.name ?? "the primary";
  setText(ask, removing ? words.removeWords : leaving ? `Leave ${primary}? It can no longer see or use this computer, and this computer forgets it.` : "");
  setHidden(ask, !asking);
  const remove = block.querySelector<HTMLButtonElement>(".node-remove")!;
  setHidden(remove, !words.removable || removing !== undefined);
  remove.dataset["node"] = card.node.id;
  remove.title = `Take ${card.node.name}'s key away: it can no longer reach this node`;
  const confirm = block.querySelector<HTMLButtonElement>(".node-remove-confirm")!;
  setHidden(confirm, removing === undefined);
  confirm.dataset["node"] = card.node.id;
  setText(confirm, removing?.phase === "removing" ? "Removing…" : "Remove");
  confirm.disabled = !state.connected || removing?.phase === "removing";
  const leave = block.querySelector<HTMLButtonElement>(".node-leave")!;
  setHidden(leave, !leaving || ui.leaving !== undefined);
  leave.title = `Stop sharing this computer with ${primary}`;
  const leaveConfirm = block.querySelector<HTMLButtonElement>(".node-leave-confirm")!;
  setHidden(leaveConfirm, !leaving || ui.leaving === undefined);
  setText(leaveConfirm, ui.leaving === "leaving" ? "Leaving…" : "Leave");
  leaveConfirm.disabled = !state.connected || ui.leaving === "leaving";
  setHidden(block.querySelector<HTMLElement>(".node-grant-cancel")!, !asking);
  for (const b of [remove, leave]) b.disabled = !state.connected;
}

function updateNodeCard(node: HTMLElement, card: NodeCard, state: ViewState, ui: UiState): void {
  setData(node, "node", card.node.id);
  setData(node, "status", card.node.status);
  setData(node.querySelector<HTMLElement>(".dot")!, "status", card.node.status === "online" ? "connected" : "gone");
  updateNodeHead(node, card, state, ui);
  const grant = nodeGrantWords(state, card.node, Date.now());
  // An offline machine has no readings: its bars would only say so.
  const online = card.node.status === "online";
  const bars = node.querySelector<HTMLElement>(".node-bars")!;
  setHidden(bars, !online);
  reconcile(bars, online ? card.bars : [], (b) => b.label, createMeter, (meter, b) => updateMeter(meter, barMeter(b)));
  const key = processesKey(card.node.id);
  const open = ui.expanded.has(key);
  const fold = node.querySelector<HTMLElement>(".node-processes")!;
  updateFold(fold, key, `Running (${card.owners.length})`, open);
  setHidden(fold, card.owners.length === 0);
  const owners = node.querySelector<HTMLElement>(".node-sessions")!;
  setHidden(owners, !open);
  reconcile(owners, open ? card.owners : [], (o) => o.key, createOwner, updateOwner);
  updateRemote(node.querySelector<HTMLElement>(".node-remote")!, selectRemote(state, card.node), state, ui);
  updatePorts(node.querySelector<HTMLElement>(".node-ports")!, card.node, state, ui);
  updateAgents(node.querySelector<HTMLElement>(".node-agents")!, selectAgents(state, card.node), state, ui);
  const foot = node.querySelector<HTMLElement>(".node-foot")!;
  updateNodePromote(foot.querySelector<HTMLElement>(".node-choose")!, card, state, ui);
  updateRestart(foot.querySelector<HTMLElement>(".node-restart")!, card, state, ui);
  updateNodeGrant(foot.querySelector<HTMLElement>(".node-grant")!, card, state, ui, grant);
  setHidden(foot, [...foot.children].every((c) => (c as HTMLElement).hidden));
}

// --- restarting cophylad on this node ---------------------------------------------------------

function createRestart(): HTMLElement {
  const block = el("div", "node-restart");
  const buttons = el("div", "node-restart-buttons");
  buttons.append(actionButton("node-restart-start", "Restart cophylad", "node-restart"), actionButton("node-restart-force", "Restart anyway", "node-restart-force"), actionButton("node-restart-cancel", "Cancel", "node-restart-cancel"));
  block.append(el("p", "node-restart-busy"), buttons);
  return block;
}

/** The node this app is connected to: Restart, or, when the node is busy, what it would cut off and Restart anyway. */
function updateRestart(block: HTMLElement, card: NodeCard, state: ViewState, ui: UiState): void {
  const shown = restartable(state, card.node);
  setHidden(block, !shown);
  if (!shown) return;
  const r = ui.restart;
  const refused = r?.phase === "busy";
  setData(block, "asking", refused ? "1" : "0");
  const start = block.querySelector<HTMLButtonElement>(".node-restart-start")!;
  setHidden(start, refused);
  setText(start, r === undefined ? "Restart cophylad" : "Restarting…");
  start.title = "Stop the daemon on this machine and start it again";
  start.disabled = !state.connected || r !== undefined;
  const busy = block.querySelector<HTMLElement>(".node-restart-busy")!;
  setHidden(busy, !refused);
  setText(busy, refused ? restartWords(r.reasons ?? []) : "");
  const force = block.querySelector<HTMLButtonElement>(".node-restart-force")!;
  setHidden(force, !refused);
  force.disabled = !state.connected;
  setHidden(block.querySelector<HTMLElement>(".node-restart-cancel")!, !refused);
}

// --- a node's desktop: its host, who views it, and the ways in ------------------------------

export function actionButton(className: string, text: string, action: string): HTMLButtonElement {
  const b = el("button", className, text);
  b.type = "button";
  b.dataset["action"] = action;
  return b;
}

/**
 * A machine's desktop in Devices: its state with the switch that shares it, then the ways in
 * from here (Connect, Beside, Moonlight's settings), who can view it, a device a line, and the
 * ways to pair one more: a viewer's PIN, or a code for Artemis on a phone.
 */
function createRemote(): HTMLElement {
  const block = el("section", "node-remote");
  const head = el("div", "remote-head");
  // Sharing this desktop: on, tried again, or off; the note says who can still connect, or who may have to approve the installer.
  const share = el("div", "remote-share");
  share.append(actionButton("remote-share-on", "Share this desktop", "remote-share"), actionButton("remote-retry", "Retry", "remote-share"), actionButton("remote-share-off", "Stop sharing", "remote-unshare"));
  head.append(el("h4", "remote-label", "Desktop"), el("span", "remote-words"), share);
  const connect = actionButton("remote-connect", "Connect", "remote-open");
  connect.title = "Open this desktop in Moonlight, in a window of its own";
  const beside = actionButton("remote-beside", "Beside", "remote-beside");
  beside.title = "Show this desktop beside the pane";
  // Moonlight's own window, where its settings are: once saved there, Connect follows them.
  const moonlight = actionButton("remote-moonlight", "Moonlight settings", "remote-moonlight");
  moonlight.title = "Moonlight's own window: once you save its settings, Connect uses them instead of Cophyla's picks";
  const viewing = el("div", "remote-viewing");
  viewing.append(connect, beside, moonlight);
  const who = el("div", "remote-who");
  who.append(el("p", "remote-who-head", "Who can view it"), el("div", "remote-viewers"));
  const actions = el("div", "remote-actions");
  const pinStart = actionButton("remote-pin-start", "Pair a viewer by PIN", "remote-pin");
  pinStart.title = "Moonlight on another device shows a PIN as it is added: type it here";
  const inviteStart = actionButton("remote-invite-start", "Pair Artemis on a phone", "remote-invite");
  inviteStart.title = "A code for the Artemis app on a phone, to view this desktop there";
  actions.append(pinStart, inviteStart);
  // The PIN a viewer shows when it is added: Moonlight on another machine, or Artemis without an invite.
  const form = el("form", "remote-pin-form");
  const pin = el("input", "remote-pin-code");
  pin.type = "text";
  pin.inputMode = "numeric";
  pin.autocomplete = "off";
  pin.maxLength = 4;
  pin.pattern = "\\d{4}";
  pin.required = true;
  pin.placeholder = "PIN";
  pin.setAttribute("aria-label", "the PIN the viewer shows");
  const name = el("input", "remote-pin-name");
  name.type = "text";
  name.autocomplete = "off";
  name.maxLength = 40;
  name.placeholder = "its name";
  name.setAttribute("aria-label", "a name for the viewer");
  const submit = el("button", "remote-pin-submit", "Pair");
  submit.type = "submit";
  form.append(pin, name, submit, actionButton("remote-pin-cancel", "Cancel", "remote-pin-cancel"));
  const invite = el("div", "remote-invite");
  const buttons = el("div", "remote-invite-buttons");
  buttons.append(actionButton("remote-invite-open", "Open in Artemis", "remote-invite-open"), actionButton("remote-invite-done", "Done", "remote-invite-close"));
  invite.append(el("p", "remote-invite-hint", "In Artemis on the phone, add this PC and pair with:"), el("p", "remote-invite-code"), el("p", "remote-invite-pass"), el("p", "remote-invite-left"), buttons);
  block.append(head, el("p", "remote-note"), createDoor(), viewing, who, actions, form, invite);
  return block;
}

/**
 * A machine's sign-in door, under its desktop's state: where it stands, the switch, and
 * Remove, a link, once its service is on the machine and the door is off.
 */
function createDoor(): HTMLElement {
  const block = el("div", "remote-door");
  const head = el("div", "door-head");
  const remove = actionButton("door-remove", "Remove", "door-remove");
  remove.classList.add("link");
  remove.title = "Take the door's service off this machine: Windows asks an administrator on its own screen";
  head.append(el("span", "door-label", "Sign-in door"), el("span", "door-words"), actionButton("door-switch", "", "door-switch"), remove);
  block.append(head, el("p", "door-note"));
  return block;
}

function updateDoor(block: HTMLElement, remote: RemoteCard, state: ViewState, ui: UiState): void {
  const door = remote.door;
  setHidden(block, door === undefined);
  if (!door) return;
  setData(block, "state", door.state);
  const busy = ui.doorBusy?.get(door.node);
  setText(block.querySelector(".door-words")!, door.words);
  const button = block.querySelector<HTMLButtonElement>(".door-switch")!;
  button.dataset["node"] = door.node;
  button.dataset["on"] = door.on ? "1" : "0";
  setText(button, busy === "on" ? "Turning on…" : busy === "off" ? "Turning off…" : door.on ? "Turn off" : "Turn on");
  button.title = door.on ? "Your devices reach this desktop only while someone is signed in and Cophyla runs" : "Let your devices reach this desktop at its sign-in screen, and after a restart";
  button.disabled = !state.connected || busy !== undefined || door.state === "installing";
  // a machine lent as hands: its owner switches its door, in Cophyla on the machine itself
  setHidden(button, door.lent === true);
  const remove = block.querySelector<HTMLButtonElement>(".door-remove")!;
  setHidden(remove, !door.remove);
  setText(remove, busy === "remove" ? "Removing…" : "Remove");
  remove.dataset["node"] = door.node;
  remove.disabled = !state.connected || busy !== undefined;
  setText(
    block.querySelector(".door-note")!,
    door.lent
      ? "This machine is lent as hands: its sign-in door is switched in Cophyla on the machine itself, as its sharing is."
      : door.on
        ? "While no one is signed in here, or the screen is locked with Cophyla not running, your phones and the machines that already view this desktop reach it without asking. Windows' password guards the rest."
        : "On, your phones and the machines that already view this desktop reach it at its sign-in screen and after a restart, without asking. The first time, Windows asks an administrator to approve it on this machine's own screen.",
  );
}

/** One device that can view a desktop: what it is, how it views it or that it watches now, and Forget. */
function createViewer(): HTMLElement {
  const row = el("div", "remote-viewer");
  const main = el("div", "remote-viewer-main");
  main.append(el("span", "remote-viewer-name"), el("span", "remote-viewer-sub"));
  row.append(el("span", "who-mark"), main, actionButton("remote-viewer-forget", "Forget", "remote-revoke"));
  return row;
}

function updateViewer(node: HTMLElement, row: ViewerRow, remote: RemoteCard, state: ViewState): void {
  setData(node, "kind", row.kind);
  setData(node, "connected", row.watching ? "1" : "0");
  node.title = row.title;
  setText(node.querySelector(".remote-viewer-name")!, row.name);
  setText(node.querySelector(".remote-viewer-sub")!, row.words);
  const forget = node.querySelector<HTMLButtonElement>(".remote-viewer-forget")!;
  // A browser's session ends; a paired app is unpaired and has to pair again; off, a pairing is revoked.
  setText(forget, row.forget);
  forget.title = row.forget === "End" ? `End ${row.name}'s session` : `${row.name} can no longer view this desktop until it pairs again`;
  forget.dataset["node"] = remote.node;
  forget.dataset["viewers"] = row.ids.join(",");
  forget.disabled = !state.connected;
}

/**
 * Connect and Beside onto a node's desktop, on its card and on its line in the rail: shown
 * where this client can, Connect waiting while a viewer pairs, Beside while the desktop opens
 * or shows on this tab already; on another tab, Beside shows it here too.
 */
function updateViewButtons(connect: HTMLButtonElement, beside: HTMLButtonElement, node: NodeId, canConnect: boolean, canBeside: boolean, state: ViewState, ui: UiState): void {
  const opening = ui.opening.has(node);
  setHidden(connect, !canConnect);
  setText(connect, opening ? "Connecting…" : "Connect");
  const title = connectTitle(state);
  if (connect.title !== title) connect.title = title;
  connect.dataset["node"] = node;
  connect.disabled = !state.connected || opening;
  const view = ui.remoteView?.node === node ? ui.remoteView : undefined;
  const shownHere = view !== undefined && remoteHere(view, viewerTab(ui.selected, ui.terminal) ?? "chat", tabNode(state, ui.selected, ui.terminal));
  setHidden(beside, !canBeside);
  setText(beside, view?.phase === "opening" ? "Opening…" : "Beside");
  beside.dataset["node"] = node;
  beside.disabled = !state.connected || (shownHere && view.phase !== "failed");
}

/**
 * A machine's agent messaging: whether its Claude sessions that skip permission prompts hold
 * other agents' messages, with the switch, and what turning it on means.
 */
function createAgents(): HTMLElement {
  const block = el("section", "node-agents");
  const head = el("div", "agents-head");
  head.append(el("h4", "agents-label", "Agents"), el("span", "agents-words"), actionButton("agents-accept", "", "agents-accept"));
  block.append(head, el("p", "agents-note"));
  return block;
}

function updateAgents(block: HTMLElement, agents: AgentsCard | undefined, state: ViewState, ui: UiState): void {
  setHidden(block, agents === undefined);
  if (!agents) return;
  setData(block, "accept", agents.accept ? "1" : "0");
  setText(block.querySelector(".agents-words")!, agents.words);
  const busy = ui.agentsBusy?.has(agents.node) === true;
  const button = block.querySelector<HTMLButtonElement>(".agents-accept")!;
  button.dataset["node"] = agents.node;
  button.dataset["on"] = agents.accept ? "1" : "0";
  setText(button, busy ? "…" : agents.accept ? "Hold them again" : "Let them in");
  button.title = agents.accept ? "Claude holds a message from another session for your approval again" : "Accept agent messages in bypass sessions";
  button.disabled = !state.connected || busy;
  setText(
    block.querySelector(".agents-note")!,
    agents.accept
      ? "Claude Code holds no cross-session message for approval in this machine's sessions that skip permission prompts: any session's gets in, its own SendMessage included."
      : "Letting them in stops Claude Code holding any cross-session message for approval in this machine's sessions that skip permission prompts, its own SendMessage included.",
  );
}

/**
 * The desktop block: hidden when the node has no host to show; Share while it is off, Stop
 * sharing (and Retry) while it is on; Connect, Beside, Moonlight's settings, the PIN form and
 * the phone code while it serves, opening in place; who can view it, a device a line.
 */
function updateRemote(block: HTMLElement, remote: RemoteCard | undefined, state: ViewState, ui: UiState): void {
  setHidden(block, remote === undefined);
  if (!remote) return;
  setData(block, "status", remote.host.status);
  setData(block, "streaming", remote.streaming ? "1" : "0");
  const words = block.querySelector<HTMLElement>(".remote-words")!;
  setText(words, desktopWords(remote));
  words.title = `${remote.host.kind === "none" ? "no host" : remote.host.kind} · ${remote.words}`;
  const note = block.querySelector<HTMLElement>(".remote-note")!;
  setText(note, remote.note ?? "");
  setHidden(note, remote.note === undefined);
  updateDoor(block.querySelector<HTMLElement>(".remote-door")!, remote, state, ui);
  updateViewButtons(block.querySelector<HTMLButtonElement>(".remote-connect")!, block.querySelector<HTMLButtonElement>(".remote-beside")!, remote.node, remote.connect, remote.beside, state, ui);
  const moonlight = block.querySelector<HTMLButtonElement>(".remote-moonlight")!;
  setHidden(moonlight, !remote.settings);
  moonlight.dataset["node"] = remote.node;
  moonlight.disabled = !state.connected;
  setHidden(block.querySelector<HTMLElement>(".remote-viewing")!, !remote.connect && !remote.beside && !remote.settings);
  const busy = ui.sharing.get(remote.node);
  const shareOn = block.querySelector<HTMLButtonElement>(".remote-share-on")!;
  const retry = block.querySelector<HTMLButtonElement>(".remote-retry")!;
  const shareOff = block.querySelector<HTMLButtonElement>(".remote-share-off")!;
  setHidden(shareOn, !remote.share);
  setText(shareOn, busy === "on" ? "Sharing…" : "Share this desktop");
  setHidden(retry, !remote.retry);
  setText(retry, busy === "on" ? "Retrying…" : "Retry");
  setHidden(shareOff, !remote.stop);
  setText(shareOff, busy === "off" ? "Stopping…" : "Stop sharing");
  for (const b of [shareOn, retry, shareOff]) {
    b.dataset["node"] = remote.node;
    b.disabled = !state.connected || busy !== undefined;
  }
  const rows = viewerRows(state, remote, Date.now());
  setHidden(block.querySelector<HTMLElement>(".remote-who")!, rows.length === 0);
  reconcile(block.querySelector<HTMLElement>(".remote-viewers")!, rows, (r) => r.key, createViewer, (node, r) => updateViewer(node, r, remote, state));

  const pinOpen = state.remotePin === remote.node && remote.pair;
  const invite = state.remoteInvite?.node === remote.node ? state.remoteInvite : undefined;
  const pinStart = block.querySelector<HTMLButtonElement>(".remote-pin-start")!;
  const inviteStart = block.querySelector<HTMLButtonElement>(".remote-invite-start")!;
  const noPin = !remote.pair || pinOpen;
  const noInvite = !remote.invite || invite !== undefined;
  setHidden(pinStart, noPin);
  setHidden(inviteStart, noInvite);
  for (const b of [pinStart, inviteStart]) {
    b.dataset["node"] = remote.node;
    b.disabled = !state.connected;
  }
  setHidden(block.querySelector<HTMLElement>(".remote-actions")!, noPin && noInvite);
  const form = block.querySelector<HTMLFormElement>(".remote-pin-form")!;
  setHidden(form, !pinOpen);
  form.dataset["node"] = remote.node;
  form.querySelector<HTMLButtonElement>(".remote-pin-submit")!.disabled = !state.connected;

  const panel = block.querySelector<HTMLElement>(".remote-invite")!;
  setHidden(panel, invite === undefined);
  if (!invite) return;
  const w = inviteWords(invite, Date.now());
  setText(panel.querySelector(".remote-invite-code")!, w.code);
  const pass = panel.querySelector<HTMLElement>(".remote-invite-pass")!;
  setText(pass, `passphrase ${w.passphrase}`);
  setHidden(pass, w.passphrase === "");
  const left = panel.querySelector<HTMLElement>(".remote-invite-left")!;
  setText(left, w.expired ? "that code has run out" : w.left ? `good for ${w.left}` : "");
  setHidden(left, !w.expired && w.left === "");
  // The link opens the app on the phone this view runs on; the desktop has nothing to open it with.
  setHidden(panel.querySelector<HTMLElement>(".remote-invite-open")!, state.client?.kind !== "controller" || !invite.link || w.expired);
}

/** Devices' computers: a card per machine, then Add a computer, Join another computer, and the invites still open. */
function renderComputers(section: HTMLElement, state: ViewState, ui: UiState): void {
  setHidden(section, state.nodes.size === 0);
  if (section.hidden) return;
  reconcile(section.querySelector<HTMLElement>(".node-cards")!, selectNodes(state), (c) => c.node.id, createNodeCard, (node, c) => updateNodeCard(node, c, state, ui));
  renderNodeTools(section.querySelector<HTMLElement>(".node-tools")!, state, ui);
}

/** A metered part of the plan as a meter: its name, used of its cap. */
function accountMeter(bar: AccountBar): StatusMeter {
  const label = bar.label.charAt(0).toUpperCase() + bar.label.slice(1);
  return { key: bar.label, label, percent: bar.percent, words: bar.words, level: bar.percent >= 95 ? "critical" : bar.percent >= 80 ? "warn" : "normal", title: `${label}: ${bar.words} this period` };
}

/** The backup row's passphrase form: the passphrase, typed twice when it is being set, and what the submit does. */
function createBackupForm(): HTMLFormElement {
  const form = el("form", "backup-form");
  const pass = el("input", "backup-pass");
  pass.type = "password";
  pass.name = "passphrase";
  pass.autocomplete = "off";
  pass.required = true;
  pass.minLength = 8;
  pass.placeholder = "passphrase";
  pass.setAttribute("aria-label", "the backup's passphrase");
  const again = el("input", "backup-pass-again");
  again.type = "password";
  again.name = "again";
  again.autocomplete = "off";
  again.placeholder = "again";
  again.setAttribute("aria-label", "the passphrase again");
  const submit = el("button", "backup-submit", "Turn on");
  submit.type = "submit";
  form.append(el("p", "backup-form-hint"), pass, again, submit, actionButton("backup-cancel", "Cancel", "backup-cancel"), actionButton("backup-replace", "Start over instead…", "backup-replace"));
  return form;
}

/**
 * The account card in Devices: signed out with a Sign in button; a login open with the
 * address, the code and a countdown; signed in with the link's dot, the plan, the usage bars,
 * the backup row, direct connections (a line and a switch per node) and Sign out.
 */
function renderAccount(root: HTMLElement, state: ViewState, ui: UiState): void {
  if (!root.querySelector(".account-head")) {
    const head = el("div", "account-head");
    head.append(el("span", "dot"), el("span", "account-title"), el("span", "account-id"));
    const signIn = actionButton("account-login", "Sign in", "account-login");
    const signOut = actionButton("account-logout", "Sign out", "account-logout");
    const open = actionButton("account-open", "Open the page", "account-open");
    const close = actionButton("account-login-close", "Cancel", "account-login-close");
    const panel = el("div", "account-login-panel");
    panel.append(el("p", "account-url"), el("p", "account-code"), el("p", "account-left"), open, close);
    const backup = el("div", "backup-row");
    const backupHead = el("div", "backup-head");
    backupHead.append(el("span", "backup-label", "Backup"), el("span", "backup-words"));
    const buttons = el("div", "backup-buttons");
    buttons.append(
      actionButton("backup-on", "Turn on…", "backup-on"),
      actionButton("backup-restore", "Restore…", "backup-restore"),
      actionButton("backup-takeover", "Take over…", "backup-on"),
      actionButton("backup-off", "Turn off", "backup-off"),
    );
    const progress = el("div", "backup-progress");
    progress.append(el("div", "backup-progress-fill"));
    backup.append(backupHead, progress, buttons, createBackupForm());
    const direct = el("div", "direct-row");
    const directHead = el("div", "direct-head");
    directHead.append(el("span", "direct-label", "Direct"), el("span", "direct-words"));
    direct.append(directHead, el("div", "direct-lines"));
    const details = el("div", "account-details");
    details.append(el("div", "account-bars"), backup, direct, signOut);
    // the plan in a line, or what signing in would change, under the head whatever the kind
    root.append(head, el("p", "account-sub"), details, panel, signIn);
  }
  setHidden(root, !state.scopes.includes("account"));
  const card = selectAccount(state);
  renderBackup(root.querySelector<HTMLElement>(".backup-row")!, card.backup, state, ui);
  renderDirect(root.querySelector<HTMLElement>(".direct-row")!, card.direct, state, ui);
  setData(root, "kind", card.kind);
  setText(root.querySelector(".account-title")!, card.title);
  const id = root.querySelector<HTMLElement>(".account-id")!;
  setText(id, card.id ?? "");
  setHidden(id, card.id === undefined);
  id.title = "Your account's id, as support knows it";
  setHidden(root.querySelector<HTMLElement>(".account-details")!, card.kind !== "in");
  const dot = root.querySelector<HTMLElement>(".dot")!;
  setHidden(dot, card.kind !== "in");
  setData(dot, "status", card.connected ? "connected" : "gone");
  dot.title = card.connected ? "linked to the server" : "the server link is down";
  setText(root.querySelector(".account-sub")!, card.sub);
  reconcile(root.querySelector<HTMLElement>(".account-bars")!, card.bars, (b) => b.label, createMeter, (meter, b) => updateMeter(meter, accountMeter(b)));
  const panel = root.querySelector<HTMLElement>(".account-login-panel")!;
  setHidden(panel, card.kind !== "login");
  if (state.login) {
    const words = loginWords(state.login, Date.now());
    setText(panel.querySelector(".account-url")!, state.login.verificationUrl.replace(/\?code=.*$/, ""));
    setText(panel.querySelector(".account-code")!, words.code);
    setText(panel.querySelector(".account-left")!, words.expired ? "that code has run out" : `good for ${words.left}`);
  }
  const signIn = root.querySelector<HTMLButtonElement>(".account-login")!;
  setHidden(signIn, card.kind !== "out");
  signIn.disabled = !state.connected;
  const signOut = root.querySelector<HTMLButtonElement>(".account-logout")!;
  setHidden(signOut, card.kind !== "in");
  signOut.disabled = !state.connected;
}

/** The backup row: its words, the buttons its kind offers, the passphrase form when open, a restore's progress. */
function renderBackup(row: HTMLElement, backup: BackupRow | undefined, state: ViewState, ui: UiState): void {
  setHidden(row, backup === undefined);
  if (!backup) return;
  setData(row, "kind", backup.kind);
  setData(row, "state", backup.state ?? "");
  setText(row.querySelector(".backup-words")!, backup.words);
  const busy = ui.backupBusy === true || !state.connected;
  const formOpen = ui.backupForm !== undefined;
  const on = row.querySelector<HTMLButtonElement>(".backup-on")!;
  setHidden(on, !(backup.kind === "off" || backup.kind === "available") || formOpen);
  on.disabled = busy;
  const restore = row.querySelector<HTMLButtonElement>(".backup-restore")!;
  setHidden(restore, backup.kind !== "available" || formOpen);
  restore.disabled = busy;
  const takeover = row.querySelector<HTMLButtonElement>(".backup-takeover")!;
  setHidden(takeover, !(backup.kind === "on" && backup.state === "conflict") || formOpen);
  takeover.disabled = busy;
  const off = row.querySelector<HTMLButtonElement>(".backup-off")!;
  setHidden(off, backup.kind !== "on" || formOpen);
  off.disabled = busy;
  const progress = row.querySelector<HTMLElement>(".backup-progress")!;
  setHidden(progress, backup.kind !== "restoring");
  progress.querySelector<HTMLElement>(".backup-progress-fill")!.style.width = `${backup.progress ?? 0}%`;
  const form = row.querySelector<HTMLFormElement>(".backup-form")!;
  const mode = ui.backupForm;
  setHidden(form, mode === undefined || backup.kind === "restoring" || backup.kind === "plan");
  if (mode === undefined) return;
  setData(form, "mode", mode);
  const again = form.querySelector<HTMLInputElement>(".backup-pass-again")!;
  setHidden(again, mode === "restore");
  again.required = mode !== "restore";
  const hint = form.querySelector<HTMLElement>(".backup-form-hint")!;
  const submit = form.querySelector<HTMLButtonElement>(".backup-submit")!;
  if (mode === "restore") {
    setText(hint, "The passphrase the backup was made with. What is on this computer is replaced by it.");
    setText(submit, "Restore");
  } else if (mode === "replace") {
    setText(hint, "A new passphrase. The backup on the server is dropped and made again from this computer.");
    setText(submit, "Start over");
  } else if (backup.kind === "available" || backup.state === "conflict") {
    setText(hint, "The backup's passphrase: this computer carries it on from here.");
    setText(submit, backup.state === "conflict" ? "Take over" : "Turn on");
  } else {
    setText(hint, "A passphrase only you know: the backup cannot be read without it, and it cannot be recovered.");
    setText(submit, "Turn on");
  }
  submit.disabled = busy;
  // turning on while the server holds a backup: the other way is to drop it and start over
  setHidden(form.querySelector<HTMLElement>(".backup-replace")!, !(mode === "enable" && backup.kind === "available" && backup.canReplace));
}

/** The direct connections row: the plan's refusal, or each node's line with its switch; the node's name only when there are several. */
function renderDirect(row: HTMLElement, direct: DirectRow | undefined, state: ViewState, ui: UiState): void {
  setHidden(row, direct === undefined);
  if (!direct) return;
  setData(row, "kind", direct.kind);
  setText(row.querySelector(".direct-words")!, direct.kind === "plan" || direct.lines.length === 0 ? direct.words : "");
  const named = direct.lines.length > 1;
  reconcile(row.querySelector<HTMLElement>(".direct-lines")!, direct.lines, (l) => l.node, createDirectLine, (e, l) => updateDirectLine(e, l, named, !state.connected || ui.directBusy?.has(l.node) === true));
}

function createDirectLine(): HTMLElement {
  const line = el("div", "direct-line");
  line.append(el("span", "direct-name"), el("span", "direct-state"), actionButton("direct-switch", "", "direct-switch"));
  return line;
}

function updateDirectLine(line: HTMLElement, l: DirectLine, named: boolean, busy: boolean): void {
  setData(line, "state", l.state);
  const name = line.querySelector<HTMLElement>(".direct-name")!;
  setHidden(name, !named);
  setText(name, l.name);
  setText(line.querySelector(".direct-state")!, l.words);
  const button = line.querySelector<HTMLButtonElement>(".direct-switch")!;
  button.dataset["node"] = l.node;
  button.dataset["on"] = l.on ? "1" : "0";
  setText(button, l.on ? "Turn off" : "Turn on");
  button.disabled = busy;
}

// --- grants: the invites a machine or a phone is let in with ---------------------------------

const SVG_NS = "http://www.w3.org/2000/svg";

/** An invite's QR code as an SVG that scales to its box: dark modules on white, the quiet zone within. */
function qrSvg(text: string, label: string): SVGSVGElement {
  const modules = qrModules(text);
  const n = modules.length;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${n} ${n}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  const light = document.createElementNS(SVG_NS, "rect");
  light.setAttribute("width", String(n));
  light.setAttribute("height", String(n));
  light.setAttribute("fill", "#fff");
  const dark = document.createElementNS(SVG_NS, "path");
  dark.setAttribute("d", qrPath(modules));
  dark.setAttribute("fill", "#000");
  svg.append(light, dark);
  return svg;
}

function option(value: string, label: string): HTMLOptionElement {
  const o = el("option", undefined, label);
  o.value = value;
  return o;
}

function endSelect(): HTMLSelectElement {
  const end = el("select", "grant-end");
  end.name = "end";
  end.setAttribute("aria-label", "How long it lasts");
  for (const e of GRANT_ENDS) end.append(option(e.key, e.key === "never" ? "Lasts until removed" : `Lasts ${e.label}`));
  end.value = "never";
  return end;
}

function nameInput(placeholder: string, label: string): HTMLInputElement {
  const name = el("input", "grant-name");
  name.name = "name";
  name.required = true;
  name.maxLength = 64;
  name.autocomplete = "off";
  name.placeholder = placeholder;
  name.setAttribute("aria-label", label);
  return name;
}

/** Add a computer: its name, hands or a full member, how long it lasts. */
function createNodeInviteForm(): HTMLFormElement {
  const form = el("form", "grant-form node-invite-form");
  const role = el("select", "grant-role");
  role.name = "role";
  role.setAttribute("aria-label", "What the machine may be");
  role.append(option("hands", "Hands: it runs what this computer asks, and reaches no other machine"), option("full", "Full member: you can make it the primary, with the chat and the tasks"));
  const submit = el("button", "grant-submit", "Make the invite");
  submit.type = "submit";
  form.append(el("p", "grant-form-head", "Add a computer"), nameInput("what to call it", "What to call the machine"), role, endSelect(), submit, actionButton("grant-form-cancel", "Cancel", "grant-form-close"));
  return form;
}

/** Join another computer: the invite it made for this one, the folders it may use here, whether it asks first, whose prompts are whose, and its sign-in door. */
function createJoinForm(): HTMLFormElement {
  const form = el("form", "grant-form node-join-form");
  const invite = el("textarea", "join-invite");
  invite.name = "invite";
  invite.required = true;
  invite.rows = 3;
  invite.spellcheck = false;
  invite.placeholder = "cophyla-invite:…";
  invite.setAttribute("aria-label", "The invite");
  const paths = el("textarea", "join-paths");
  paths.name = "paths";
  paths.rows = 2;
  paths.spellcheck = false;
  paths.placeholder = "Folders it may use, one per line; none shares all of this computer";
  paths.setAttribute("aria-label", "The folders it may use here");
  const here = el("label", "join-here");
  const box = el("input");
  box.type = "checkbox";
  box.name = "answerHere";
  here.append(box, el("span", undefined, "Prompts raised here are answered here only"));
  const trust = el("label", "join-here join-trust");
  const trusted = el("input");
  trusted.type = "checkbox";
  trusted.name = "trustPrimary";
  trusted.defaultChecked = true;
  trust.append(trusted, el("span", undefined, "It starts sessions and terminals, runs commands and edits files here without asking each time"));
  // the machine's sign-in door, asked here as the machine is set up: Windows alone (renderNodeTools)
  const door = el("label", "join-here join-door");
  const doorBox = el("input");
  doorBox.type = "checkbox";
  doorBox.name = "door";
  door.title =
    "Its phones and machines reach this desktop while no one is signed in here, or the screen is locked with Cophyla not running, without asking; Windows' password guards the rest. It shares this desktop if it is not shared, and Windows asks an administrator to approve, on this screen. The whole machine's: not with folders named.";
  door.append(doorBox, el("span", undefined, "Its devices reach this desktop at the sign-in screen too, and after a restart"));
  const submit = el("button", "grant-submit", "Join");
  submit.type = "submit";
  form.append(
    el("p", "grant-form-head", "Join another computer"),
    el("p", "grant-form-hint", "Paste the invite that computer made for this one. It sees and uses the folders you name here, or all of this computer if you name none."),
    invite,
    paths,
    trust,
    here,
    door,
    submit,
    actionButton("grant-form-cancel", "Cancel", "grant-form-close"),
  );
  return form;
}

/** Invite a phone: its name, what it may do, perhaps kept to one machine or workspace, and how long it lasts. */
function createPhoneInviteForm(): HTMLFormElement {
  const form = el("form", "grant-form phone-invite-form");
  const preset = el("select", "grant-preset");
  preset.name = "preset";
  preset.setAttribute("aria-label", "What the phone may do");
  for (const key of Object.keys(PHONE_PRESETS)) preset.append(option(key, key === "full" ? "Everything this app does" : key === "sessions" ? "Its sessions: read, answer and send" : "Look only: read the sessions"));
  const limit = el("select", "grant-limit");
  limit.name = "limit";
  limit.setAttribute("aria-label", "Where it may do it");
  const submit = el("button", "grant-submit", "Make the invite");
  submit.type = "submit";
  form.append(el("p", "grant-form-head", "Add a phone"), nameInput("what to call the phone", "What to call the phone"), preset, limit, endSelect(), submit, actionButton("grant-form-cancel", "Cancel", "grant-form-close"));
  return form;
}

/** Add a browser: its name, what it may do, perhaps kept to one machine or workspace, how long it lasts, or one session on a shared computer. */
function createBrowserInviteForm(): HTMLFormElement {
  const form = el("form", "grant-form browser-invite-form");
  const preset = el("select", "grant-preset");
  preset.name = "preset";
  preset.setAttribute("aria-label", "What the browser may do");
  for (const key of Object.keys(PHONE_PRESETS)) preset.append(option(key, key === "full" ? "Everything this app does" : key === "sessions" ? "Its sessions: read, answer and send" : "Look only: read the sessions"));
  const limit = el("select", "grant-limit");
  limit.name = "limit";
  limit.setAttribute("aria-label", "Where it may do it");
  const end = el("select", "grant-end");
  end.name = "end";
  end.setAttribute("aria-label", "How long it lasts");
  for (const e of BROWSER_ENDS) end.append(option(e.key, `Lasts ${e.label}`));
  end.value = BROWSER_ENDS[0].key;
  const shared = el("label", "join-here browser-shared");
  const box = el("input");
  box.type = "checkbox";
  box.name = "session";
  shared.append(box, el("span", undefined, "A shared computer: one session only, nothing kept in that browser"));
  const submit = el("button", "grant-submit", "Make the key");
  submit.type = "submit";
  form.append(
    el("p", "grant-form-head", "Add a browser"),
    el("p", "grant-form-hint", "For Cophyla in a browser on another computer on this network. It gets a key to type once, good for fifteen minutes."),
    nameInput("what to call it", "What to call the browser"),
    preset,
    limit,
    end,
    shared,
    submit,
    actionButton("grant-form-cancel", "Cancel", "grant-form-close"),
  );
  return form;
}

/** The key just minted, where it was asked for: the address to open, the key to type there, the link's QR code, how long it holds, and Done. */
function renderKeyPanel(slot: HTMLElement, state: ViewState, ui: UiState): void {
  const key = state.browserKey;
  let panel = slot.querySelector<HTMLElement>(".key-panel");
  if (panel && panel.dataset["grant"] !== key?.grant) {
    panel.remove();
    panel = null;
  }
  if (!key) return;
  if (!panel) {
    panel = el("div", "invite-panel key-panel");
    panel.dataset["grant"] = key.grant;
    const qr = actionButton("invite-qr", "", "invite-qr-zoom");
    qr.append(qrSvg(key.link, `The link for ${key.name}, as a QR code`));
    const buttons = el("div", "invite-buttons");
    buttons.append(actionButton("key-copy", "Copy the link", "key-copy"), actionButton("invite-done", "Done", "key-done"));
    panel.append(el("p", "invite-head"), el("p", "invite-hint key-hint"), el("p", "key-address"), el("p", "key-code"), qr, el("p", "invite-hint key-warn"), el("p", "invite-left"), buttons);
    slot.append(panel);
  }
  setText(panel.querySelector(".invite-head")!, `The key for ${key.name}`);
  setText(panel.querySelector(".key-hint")!, `On that computer, open this address in a browser and type the key, or scan the code, which carries both. It works once.${key.session ? " Nothing is kept in that browser: its access ends when its tab closes." : ""}`);
  setText(panel.querySelector(".key-address")!, key.address);
  setText(panel.querySelector(".key-code")!, key.key);
  const fingerprint = state.lan?.fingerprints?.certificate;
  const warn = panel.querySelector<HTMLElement>(".key-warn")!;
  setText(warn, fingerprint ? `The browser warns the first time: the certificate is one this computer made for itself. Before going on, its SHA-256 fingerprint should read ${fingerprint}` : "");
  setHidden(warn, !fingerprint);
  const qr = panel.querySelector<HTMLButtonElement>(".invite-qr")!;
  setData(qr, "zoom", ui.qrZoom ? "1" : "0");
  qr.title = ui.qrZoom ? "Show it smaller (Esc)" : "Show it larger";
  const words = keyWords(key, Date.now());
  const copied = ui.copied?.grant === key.grant ? ui.copied : undefined;
  setText(panel.querySelector(".invite-left")!, [words.expired ? "this key has run out" : `good for ${words.left}`, copied ? (copied.ok ? "copied" : "copy the address and type the key by hand") : ""].filter(Boolean).join(" · "));
  setData(panel, "expired", words.expired ? "1" : "0");
}

/** The phone form's limits: anywhere, or one machine or one workspace, kept as chosen while the choices stay. */
function updateLimits(select: HTMLSelectElement, state: ViewState): void {
  const choices = [{ key: "", label: "Anywhere it may" }, ...limitChoices(state)];
  const key = choices.map((c) => c.key).join("|");
  if (select.dataset["choices"] === key) return;
  const chosen = select.value;
  select.replaceChildren(...choices.map((c) => option(c.key, c.label)));
  select.dataset["choices"] = key;
  select.value = choices.some((c) => c.key === chosen) ? chosen : "";
}

/** The invite just minted, where it was asked for: its text and Copy, its QR code, how long it holds, and Done. */
function renderInvitePanel(slot: HTMLElement, state: ViewState, ui: UiState, kind: GrantKind): void {
  const invite = state.invite?.kind === kind ? state.invite : undefined;
  let panel = slot.querySelector<HTMLElement>(".invite-panel");
  if (panel && panel.dataset["grant"] !== invite?.grant) {
    panel.remove();
    panel = null;
  }
  if (!invite) return;
  if (!panel) {
    panel = el("div", "invite-panel");
    panel.dataset["grant"] = invite.grant;
    // a button: the rail's width is small for a camera, so a press shows it large over the view
    const qr = actionButton("invite-qr", "", "invite-qr-zoom");
    qr.append(qrSvg(invite.link, `The invite for ${invite.name}, as a QR code`));
    const text = el("textarea", "invite-text");
    text.readOnly = true;
    text.rows = 3;
    text.spellcheck = false;
    text.value = invite.text;
    text.setAttribute("aria-label", "The invite");
    const buttons = el("div", "invite-buttons");
    buttons.append(actionButton("invite-copy", "Copy", "invite-copy"), actionButton("invite-done", "Done", "invite-done"));
    panel.append(el("p", "invite-head"), el("p", "invite-hint"), qr, text, el("p", "invite-left"), buttons);
    slot.append(panel);
  }
  setText(panel.querySelector(".invite-head")!, `The invite for ${invite.name}`);
  setText(
    panel.querySelector(".invite-hint")!,
    kind === "node"
      ? "On that machine, give it to cophylad join, or paste it under Join another computer in its Cophyla app. It works once."
      : "Scan it with the phone's camera to open it in Cophyla, or paste the text in the app. It works once.",
  );
  const qr = panel.querySelector<HTMLButtonElement>(".invite-qr")!;
  setData(qr, "zoom", ui.qrZoom ? "1" : "0");
  qr.title = ui.qrZoom ? "Show it smaller (Esc)" : "Show it larger";
  const words = issuedWords(invite, Date.now());
  const copied = ui.copied?.grant === invite.grant ? ui.copied : undefined;
  setText(panel.querySelector(".invite-left")!, [words.expired ? "this invite has run out" : `good for ${words.left}`, copied ? (copied.ok ? "copied" : "select the text and copy it") : ""].filter(Boolean).join(" · "));
  setData(panel, "expired", words.expired ? "1" : "0");
}

/** The invites still open for machines or phones, or the keys still open for browsers, less the one on show, each with how long it holds and Cancel. */
function renderPending(list: HTMLElement, state: ViewState, kind: GrantKind, browsers = false): void {
  const now = Date.now();
  const rows = selectPendingInvites(state, now).filter((p) => p.grant.kind === kind && (kind === "node" || (p.grant.form === "browser") === browsers) && p.grant.id !== state.invite?.grant && p.grant.id !== state.browserKey?.grant);
  if (!list.firstChild) list.append(el("p", "invites-head", kind === "node" ? "Invited, not joined yet" : browsers ? "Keys not typed yet" : "Invited, not paired yet"), el("div", "invites-rows"));
  reconcile(
    list.querySelector<HTMLElement>(".invites-rows")!,
    rows,
    (p) => p.grant.id,
    () => {
      const row = el("div", "invite-pending");
      row.append(el("span", "invite-pending-name"), el("span", "invite-pending-left"), actionButton("invite-pending-cancel", "Cancel", "grant-cancel"));
      return row;
    },
    (row, p) => {
      setText(row.querySelector(".invite-pending-name")!, p.grant.name);
      setText(row.querySelector(".invite-pending-left")!, p.expired ? "ran out" : p.left);
      const what = browsers ? "key" : "invite";
      row.title = p.expired ? `The ${what} for ${p.grant.name} ran out` : `The ${what} for ${p.grant.name} holds for ${p.left} more`;
      const cancel = row.querySelector<HTMLButtonElement>(".invite-pending-cancel")!;
      cancel.dataset["grant"] = p.grant.id;
      cancel.disabled = !state.connected;
      cancel.title = `Cancel the ${what} for ${p.grant.name}`;
    },
  );
  setHidden(list, rows.length === 0);
}

function setFormBusy(form: HTMLFormElement, state: ViewState, ui: UiState): void {
  for (const b of form.querySelectorAll<HTMLButtonElement>("button")) b.disabled = !state.connected || ui.grantBusy === true;
}

/** Under the machines' cards: Add a computer and its invite, the invites still open, and Join another computer. */
function renderNodeTools(tools: HTMLElement, state: ViewState, ui: UiState): void {
  if (!tools.firstChild) {
    const buttons = el("div", "node-tools-buttons");
    buttons.append(actionButton("node-add", "Add a computer", "grant-form-node"), actionButton("node-join", "Join another computer", "grant-form-join"));
    tools.append(buttons, createNodeInviteForm(), createJoinForm(), el("div", "invite-slot"), el("div", "invites-pending"));
  }
  // a hands node reaches no other machine, and lets none in
  const hands = state.node !== undefined && state.nodes.get(state.node)?.hands === true;
  const canInvite = state.scopes.includes("controllers") && state.scopes.includes("nodes") && !hands;
  const joining = membershipOffer(state) === "join";
  setHidden(tools, !canInvite && !joining);
  if (tools.hidden) return;
  const add = tools.querySelector<HTMLButtonElement>(".node-add")!;
  setHidden(add, !canInvite || ui.grantForm === "node");
  add.disabled = !state.connected;
  add.title = "Signed in to your account on it, a computer joins by itself; this makes an invite for one that is not, which it redeems once";
  const join = tools.querySelector<HTMLButtonElement>(".node-join")!;
  setHidden(join, !joining || ui.grantForm === "join");
  join.disabled = !state.connected;
  join.title = "Let another computer use this one, with the invite it made for it";
  const nodeForm = tools.querySelector<HTMLFormElement>(".node-invite-form")!;
  setHidden(nodeForm, ui.grantForm !== "node");
  setFormBusy(nodeForm, state, ui);
  const joinForm = tools.querySelector<HTMLFormElement>(".node-join-form")!;
  setHidden(joinForm, ui.grantForm !== "join");
  setFormBusy(joinForm, state, ui);
  setHidden(joinForm.querySelector<HTMLElement>(".join-door")!, !joinAsksDoor(state));
  renderInvitePanel(tools.querySelector<HTMLElement>(".invite-slot")!, state, ui, "node");
  renderPending(tools.querySelector<HTMLElement>(".invites-pending")!, state, "node");
}

/** The pairing panel: the URL to open, the code in two groups, and how long it holds. */
function renderPairing(root: HTMLElement, state: ViewState): void {
  let panel = root.querySelector<HTMLElement>(".pair-panel");
  if (!panel) {
    panel = el("div", "pair-panel");
    const done = el("button", "pair-done", "Done");
    done.type = "button";
    done.dataset["action"] = "pair-close";
    panel.append(el("p", "pair-hint", "Open this on the phone and type the code:"), el("p", "pair-url"), el("p", "pair-code"), el("p", "pair-left"), done);
    root.append(panel);
  }
  setHidden(panel, state.pairing === undefined);
  if (!state.pairing) return;
  const words = pairingWords(state.pairing, Date.now());
  setText(panel.querySelector(".pair-url")!, state.pairing.url.replace(/\?code=\d+$/, ""));
  setText(panel.querySelector(".pair-code")!, words.code);
  setText(panel.querySelector(".pair-left")!, words.expired ? "that code has run out" : `good for ${words.left}`);
}

/**
 * The rail's list as it is laid out: its tree of folders and sections, an agent CLI waiting for
 * its first prompt standing with the sessions in its folder; where each group chat stands (under
 * the folder its home names, or the section the user put it in; a team's own chat, and a team's
 * group no folder here holds, under the team; else under Groups); and the bare terminals, which
 * stand under Terminals unless they are in a section.
 */
export function railTree(state: ViewState, ui: Pick<UiState, "selected" | "terminal">): { groups: SessionGroup[]; chats: ReturnType<typeof placeGroupChats>; bare: Terminal[] } {
  const canTerminal = state.scopes.includes("terminal");
  const bare = canTerminal ? selectTerminalTabs(state, ui.terminal).filter((t) => !waitingAgent(state, t)) : [];
  const groups = selectGroups(state, canTerminal ? selectWaitingAgents(state) : [], ui.selected, bare);
  return { groups, chats: placeGroupChats(state, groups), bare };
}

function renderTabs(root: HTMLElement, state: ViewState, ui: UiState): void {
  let chat = root.querySelector<HTMLButtonElement>(".tab.chat");
  if (!chat) {
    // The chat's row: its tab, and at its right the view's ⋮ menu.
    const top = el("div", "rail-top");
    chat = el("button", "tab chat");
    chat.type = "button";
    chat.dataset["action"] = "select";
    // At its very right, the line to cophylad: a dot.
    const dot = el("span", "dot link-dot");
    dot.setAttribute("role", "img");
    // After its name, a crown while the chat leads.
    chat.append(el("span", "tab-title", "Cophyla Chat"), createTabLead(), el("span", "pulse"), dot);
    const more = actionButton("rail-more", "", "rail-more");
    more.setAttribute("aria-haspopup", "menu");
    more.setAttribute("aria-label", "More");
    more.title = "More";
    more.append(el("span", "dots-mark"));
    // Change view opens the host's picker over the view, Settings the host's settings: every view must offer both somewhere.
    const moreMenu = el("div", "rail-menu");
    moreMenu.setAttribute("role", "menu");
    const change = actionButton("rail-menu-item", "Change view", "change-view");
    change.setAttribute("role", "menuitem");
    change.title = "Show another view in this app";
    const settings = actionButton("rail-menu-item", "Settings", "settings");
    settings.setAttribute("role", "menuitem");
    settings.title = "Which account agents start under, and with what";
    // The chat runs in an agent session of the user's own: ended and started again where it was.
    const restart = actionButton("rail-menu-item chat-restart", "Restart chat agent", "chat-restart");
    restart.setAttribute("role", "menuitem");
    restart.title = "End the agent session the chat runs in and start it again, with the conversation it had";
    moreMenu.append(createNewSectionItem(), ...createMenuItems(), change, settings, restart, el("p", "rail-menu-note"));
    // After the speaker, New terminal: + starts a shell at once where its title says, ⌄ opens the menu of places.
    const newTerminal = el("div", "new-terminal");
    newTerminal.setAttribute("role", "group");
    newTerminal.setAttribute("aria-label", "New terminal");
    const go = actionButton("new-terminal-go", "", "new-terminal-go");
    go.append(newTerminalIcon());
    const pick = actionButton("new-terminal-pick", "", "new-terminal");
    pick.setAttribute("aria-haspopup", "listbox");
    pick.setAttribute("aria-label", "New terminal in…");
    pick.title = "New terminal in… a workspace, a home folder, or any folder on a computer";
    pick.append(chevronIcon());
    newTerminal.append(go, pick);
    // Dropped over the sessions and the pane once ⌄ is pressed: a field that filters the places or
    // takes a path, then each machine's places, or in their place a folder picked on one.
    const menu = el("div", "new-terminal-menu");
    const filter = el("input", "new-terminal-filter");
    filter.type = "text";
    filter.spellcheck = false;
    filter.autocomplete = "off";
    filter.placeholder = "Filter, or type a path";
    filter.setAttribute("aria-label", "Where the terminal starts: filter the places, or type a folder's path");
    filter.setAttribute("role", "combobox");
    filter.setAttribute("aria-autocomplete", "list");
    filter.setAttribute("aria-expanded", "true");
    filter.setAttribute("aria-controls", "new-terminal-places");
    const places = el("div", "new-terminal-places");
    places.id = "new-terminal-places";
    places.setAttribute("role", "listbox");
    places.setAttribute("aria-label", "Places");
    // The pinned agents that are closed, over the places: a press turns one back on.
    menu.append(filter, createPinRows(), el("p", "new-terminal-loading", "Loading workspaces…"), el("p", "new-terminal-note"), places, createFolderPicker());
    // The notes agents left the user, before ⋮: how many are open, and a press drops their list.
    top.append(chat, newTerminal, createBell("rail-bell"), more, moreMenu, menu);
    const list = el("div", "tab-sessions");
    // The bare terminals under a heading of their own, which folds them like a folder's, by machine when there are several.
    const terminals = el("div", "tab-group terminals-group");
    const terminalsName = actionButton("tab-group-name", "Terminals", "group-fold");
    terminalsName.dataset["group"] = TERMINALS_GROUP;
    terminalsName.title = "Terminals no agent session runs in";
    terminals.append(terminalsName, el("div", "tab-terminals"), el("div", "tab-subgroups terminal-machines"));
    // The files on their way between the machines, and the ones that came, under a heading folded the same way, with Dismiss all beside it.
    const transfers = el("div", "tab-group transfers-group");
    const transfersHead = el("div", "transfers-head");
    const transfersName = actionButton("tab-group-name", "Transfers", "group-fold");
    transfersName.dataset["group"] = TRANSFERS_GROUP;
    transfersName.title = "Files and folders sent between your computers";
    const transfersClear = actionButton("transfers-clear", "Dismiss all", "transfer-dismiss-all");
    transfersClear.title = "Take every transfer that ended off the list: the ones that landed, failed or were cancelled";
    transfersHead.append(transfersName, transfersClear);
    transfers.append(transfersHead, el("div", "transfer-list"));
    list.append(createRailShow(), el("div", "tab-groups"), el("p", "tabs-empty", "Start Claude Code, Codex or Muse in a terminal and it appears here."), createTeamsSection(), createGroupsHeading(), terminals, transfers);
    // Under the sessions, a glance at the machines, the usage and the phones, and the way into Devices.
    const cards = createStatus();
    // While an agent's tab is selected they are the Status tab, beside its folder's files.
    const panel = el("div", "rail-panel");
    const strip = el("div", "rail-panel-tabs");
    strip.setAttribute("role", "tablist");
    strip.setAttribute("aria-label", "Under the sessions");
    for (const [tab, label, title] of [
      ["status", "Status", "The machines, the usage, the account and the phones"],
      ["files", "Files", "The folder this agent works in"],
    ] as const) {
      const b = actionButton("rail-panel-tab", label, "rail-tab");
      b.setAttribute("role", "tab");
      b.dataset["tab"] = tab;
      b.title = title;
      strip.append(b);
    }
    panel.append(strip, cards, createExplorer());
    // Between the two: a divider the user drags, or steps with the arrow keys.
    const split = el("div", "rail-split");
    split.setAttribute("role", "separator");
    split.setAttribute("aria-orientation", "horizontal");
    split.setAttribute("aria-label", "Between the sessions and the panel under them");
    split.tabIndex = 0;
    split.setAttribute("aria-valuemin", String(RAIL_SPLIT.min));
    split.setAttribute("aria-valuemax", String(RAIL_SPLIT.max));
    split.title = "Drag to share the height; double-click for the usual";
    root.append(top, createUpdateNote(), list, split, panel);
  }
  const link = linkWords(state);
  const dot = chat.querySelector<HTMLElement>(".link-dot")!;
  setHidden(dot, link === undefined);
  if (link) {
    setData(dot, "status", link.status);
    dot.title = link.title;
    dot.setAttribute("aria-label", link.title);
  }
  chat.setAttribute("aria-current", ui.selected === undefined && ui.terminal === undefined && ui.group === undefined ? "true" : "false");
  const chatLeads = updateTabLead(chat, state, "chat");
  chat.title = chatLeads ? `Cophyla Chat\n${chatLeads}` : "";
  updateBell(root.querySelector<HTMLButtonElement>(".rail-bell")!, state, ui);
  const split = String(ui.railSplit);
  if (root.style.getPropertyValue("--rail-split") !== split) root.style.setProperty("--rail-split", split);
  root.querySelector<HTMLElement>(".rail-split")!.setAttribute("aria-valuenow", split);
  renderRailMenu(root, state, ui);
  renderUpdateNote(root.querySelector<HTMLElement>(".update-note")!, state, ui);
  // The chat tab pulses while the orchestrator works or a reply streams, and while a phone is in a conversation.
  setHidden(chat.querySelector<HTMLElement>(".pulse")!, state.streaming.size === 0 && state.progress === undefined && !voiceBusy(state));

  const canTerminal = state.scopes.includes("terminal");
  updateRailShow(root.querySelector<HTMLElement>(".rail-show")!, state);
  const { groups, chats, bare } = railTree(state, ui);
  reconcile(root.querySelector<HTMLElement>(".tab-groups")!, groups, (g) => g.key, createRailGroup, (node, g) => updateRailGroup(node, g, state, ui, chats.placed));
  setHidden(root.querySelector<HTMLElement>(".tabs-empty")!, groups.length > 0 || chats.loose.length > 0);
  renderTeamsSection(root.querySelector<HTMLElement>(".teams-group")!, state, ui, chats.byTeam);
  renderGroupsHeading(root.querySelector<HTMLElement>(".groups-group")!, chats.loose, ui, groupHeading);
  // A bare terminal put in a section stands there, not under Terminals.
  renderTerminals(root.querySelector<HTMLElement>(".terminals-group")!, bare.filter((t) => sectionOfItem(state, { kind: "terminal", id: t.id }) === undefined), state, ui);
  // The tabs and the sections' headings are dragged into a section, where the view may change them.
  const drags = sectionsWritable(state);
  for (const tab of Array.from(root.querySelectorAll<HTMLElement>(".tab-sessions .tab[data-session], .tab-sessions .tab[data-terminal], .tab-sessions .group-tab[data-chat], .tab-sessions .section-name"))) {
    if (tab.draggable !== drags) tab.draggable = drags;
  }
  renderTransfers(root.querySelector<HTMLElement>(".transfers-group")!, canTerminal ? selectTransfers(state) : [], state, ui);
  renderNewTerminal(root, state, ui, canTerminal);

  renderPanel(root, state, ui);
  renderStatus(root.querySelector<HTMLElement>(".rail-cards")!, state, ui);
}

// --- the rail's update note --------------------------------------------------------------------

/**
 * Under the chat's row while a Cophyla release is staged on the node: what it is, and Update,
 * which restarts Cophyla into it once nothing waits on it; while it waits, on what, with Update
 * now and Cancel; then that it is restarting. × puts it away until a newer one.
 */
function createUpdateNote(): HTMLElement {
  const note = el("section", "update-note");
  note.setAttribute("aria-label", "Update");
  const text = el("div", "update-text");
  text.setAttribute("aria-live", "polite");
  text.append(el("p", "update-title"), el("p", "update-detail"));
  const dismiss = actionButton("update-dismiss viewer-tool viewer-close", "", "update-dismiss");
  dismiss.setAttribute("aria-label", "Not now");
  dismiss.title = "Not now: the tray's menu restarts into it too, and Cophyla starts on it the next time it starts";
  const actions = el("div", "update-actions");
  const apply = actionButton("update-apply", "Update", "update-apply");
  const now = actionButton("update-now", "Update now", "update-now");
  const cancel = actionButton("update-cancel", "Cancel", "update-cancel");
  cancel.title = "Stay on this version; Update starts the wait again";
  actions.append(apply, now, cancel);
  note.append(el("span", "update-mark"), text, dismiss, actions);
  return note;
}

function renderUpdateNote(note: HTMLElement, state: ViewState, ui: UiState): void {
  const u = selectUpdateNote(state);
  const shown = u !== undefined && (ui.update?.dismissed !== u.version || u.restarting === true);
  setHidden(note, !shown);
  if (!u || !shown) return;
  const restarting = u.restarting === true;
  const waiting = u.waiting;
  const pending = ui.update?.pending;
  const on = u.machine ? ` on ${u.machine}` : "";
  setData(note, "phase", restarting ? "restarting" : waiting ? "waiting" : "ready");
  setText(note.querySelector(".update-title")!, restarting ? `Restarting into ${u.version}…` : waiting ? `Updating to ${u.version} soon` : `Cophyla ${u.version} is ready${on}`);
  const detail = restarting
    ? `Cophyla${on} is back in a few seconds. Terminals and agent sessions keep running.`
    : waiting
      ? `Once nothing waits on Cophyla${on}: ${waitingWords(waiting)}.`
      : (ui.update?.note ?? "Restart Cophyla into it. Terminals and agent sessions keep running.");
  setText(note.querySelector(".update-detail")!, detail);
  setData(note.querySelector<HTMLElement>(".update-detail")!, "failed", ui.update?.note !== undefined && !restarting && !waiting ? "1" : "0");
  const apply = note.querySelector<HTMLButtonElement>(".update-apply")!;
  const now = note.querySelector<HTMLButtonElement>(".update-now")!;
  const cancel = note.querySelector<HTMLButtonElement>(".update-cancel")!;
  setHidden(apply, restarting || waiting !== undefined);
  setHidden(now, waiting === undefined);
  setHidden(cancel, waiting === undefined);
  setHidden(note.querySelector<HTMLElement>(".update-actions")!, restarting);
  setHidden(note.querySelector<HTMLElement>(".update-dismiss")!, restarting);
  apply.title = `Restart Cophyla${on} into ${u.version} as soon as nothing waits on it`;
  now.title = waiting ? `Restart now, cutting off ${waitingWords(waiting)}` : "";
  for (const b of [apply, now, cancel]) b.disabled = !state.connected || pending !== undefined;
  setText(apply, pending === "update" ? "Updating…" : "Update");
  setText(now, pending === "now" ? "Updating…" : "Update now");
}

// --- the rail's Status: a glance at the machines, the usage and the phones ----------------------

/**
 * The Status tab: a line per machine with its readings and its desktop's way in, each login's
 * limits and spend, a line per phone, and at its foot Devices, where everything else is. A
 * machine's or a phone's name opens Devices at its card.
 */
function createStatus(): HTMLElement {
  const cards = el("div", "rail-cards");
  const machines = el("section", "status-section status-machines");
  machines.setAttribute("aria-label", "Computers");
  machines.append(el("h3", "status-heading", "Computers"), el("div", "status-machine-rows"));
  const usage = el("section", "status-section spend");
  usage.setAttribute("aria-label", "Usage");
  const usageHead = el("div", "spend-row spend-head");
  usageHead.title = "Each login's share of its session (five-hour) and weekly limits, and what its sessions spent today";
  usageHead.append(el("h3", "status-heading spend-title", "Usage"), el("span", "spend-limit", "Session"), el("span", "spend-limit", "Week"), el("span", "spend-cost", "Today"));
  // the way to the settings' Usage page: where the spend went, not only how much
  const details = actionButton("spend-details", "", "usage-details");
  details.title = "Where the spend went: by project, account, model and what started it, and the sessions that spent most";
  details.append(el("span", "spend-details-label", "Where it went"), el("span", "chevron-mark"));
  usage.append(usageHead, el("div", "spend-rows"), details);
  const phones = el("section", "status-section status-phones");
  phones.setAttribute("aria-label", "Phones");
  phones.append(el("h3", "status-heading", "Phones"), el("div", "status-phone-rows"));
  const devices = actionButton("status-devices", "", "devices-open");
  devices.title = "Every computer and phone, what each can do, and the account";
  devices.append(el("span", "status-devices-label", "Machines and account"), el("span", "status-devices-count"), el("span", "chevron-mark"));
  cards.prepend(createWaiting());
  cards.append(machines, usage, phones, devices);
  return cards;
}

function renderStatus(cards: HTMLElement, state: ViewState, ui: UiState): void {
  const machines = selectStatusMachines(state);
  const machineSection = cards.querySelector<HTMLElement>(".status-machines")!;
  setHidden(machineSection, machines.length === 0);
  reconcile(machineSection.querySelector<HTMLElement>(".status-machine-rows")!, machines, (m) => m.node, createStatusMachine, (node, m) => updateStatusMachine(node, m, state, ui));
  const logins = state.scopes.includes("metrics:read") ? selectSpend(state) : [];
  const usage = cards.querySelector<HTMLElement>(".spend")!;
  setHidden(usage, logins.length === 0);
  reconcile(usage.querySelector<HTMLElement>(".spend-rows")!, logins, (r) => r.key, createSpend, (node, r) => updateSpend(node, r, ui));
  const phones = state.scopes.includes("controllers") ? selectStatusPhones(state) : [];
  const phoneSection = cards.querySelector<HTMLElement>(".status-phones")!;
  setHidden(phoneSection, phones.length === 0);
  reconcile(phoneSection.querySelector<HTMLElement>(".status-phone-rows")!, phones, (p) => p.id, createStatusPhone, updateStatusPhone);
  renderWaiting(cards.querySelector<HTMLElement>(".status-waiting")!, state, ui);
  const devices = cards.querySelector<HTMLButtonElement>(".status-devices")!;
  setHidden(devices, !devicesShown(state));
  devices.setAttribute("aria-pressed", ui.devices ? "true" : "false");
  setText(devices.querySelector(".status-devices-count")!, devicesWords(state));
}

/** A machine's line: its dot and name, which open its card in Devices; its desktop's mark while shared; its readings; what wants the user; and Connect and Beside. */
function createStatusMachine(): HTMLElement {
  const row = el("div", "status-machine");
  const head = actionButton("status-machine-head", "", "devices-open");
  head.append(el("span", "dot"), el("span", "status-machine-name"), el("span", "desktop-mark"), el("span", "status-machine-sub"));
  const actions = el("div", "status-machine-actions");
  const connect = actionButton("status-connect", "Connect", "remote-open");
  connect.title = "Open its desktop in Moonlight, in a window of its own";
  const beside = actionButton("status-beside", "Beside", "remote-beside");
  beside.title = "Show its desktop beside the pane";
  actions.append(connect, beside);
  row.append(head, el("div", "status-meters"), el("p", "status-alert"), actions);
  return row;
}

function updateStatusMachine(row: HTMLElement, m: StatusMachine, state: ViewState, ui: UiState): void {
  setData(row, "node", m.node);
  setData(row, "online", m.online ? "1" : "0");
  const head = row.querySelector<HTMLButtonElement>(".status-machine-head")!;
  head.dataset["focus"] = `node:${m.node}`;
  head.title = `${m.title}\nOpen it in Devices`;
  setData(head.querySelector<HTMLElement>(".dot")!, "status", m.online ? "connected" : "gone");
  setText(head.querySelector(".status-machine-name")!, m.name);
  setText(head.querySelector(".status-machine-sub")!, m.sub);
  const desktop = head.querySelector<HTMLElement>(".desktop-mark")!;
  setHidden(desktop, m.desktop === undefined);
  setData(desktop, "watched", m.desktop?.watched ? "1" : "0");
  desktop.title = m.desktop?.title ?? "";
  desktop.setAttribute("aria-label", m.desktop?.title ?? "");
  desktop.setAttribute("role", "img");
  const meters = row.querySelector<HTMLElement>(".status-meters")!;
  setHidden(meters, m.meters.length === 0);
  reconcile(meters, m.meters, (x) => x.key, createMeter, updateMeter);
  const alert = row.querySelector<HTMLElement>(".status-alert")!;
  setText(alert, m.alert ?? "");
  setHidden(alert, m.alert === undefined);
  const connect = row.querySelector<HTMLButtonElement>(".status-connect")!;
  const beside = row.querySelector<HTMLButtonElement>(".status-beside")!;
  updateViewButtons(connect, beside, m.node, m.connect, m.beside, state, ui);
  setHidden(row.querySelector<HTMLElement>(".status-machine-actions")!, !m.connect && !m.beside);
}

/** One reading: its label and value over a thin track. */
function createMeter(): HTMLElement {
  const meter = el("span", "status-meter");
  const track = el("span", "status-meter-track");
  track.append(el("span", "status-meter-fill"));
  meter.append(el("span", "status-meter-label"), el("span", "status-meter-value"), track);
  return meter;
}

function updateMeter(node: HTMLElement, m: StatusMeter): void {
  setData(node, "level", m.level);
  node.title = m.title;
  setText(node.querySelector(".status-meter-label")!, m.label);
  setText(node.querySelector(".status-meter-value")!, m.words);
  const fill = node.querySelector<HTMLElement>(".status-meter-fill")!;
  const width = `${m.percent}%`;
  if (fill.style.width !== width) fill.style.width = width;
}

/**
 * One login's row: its harness's mark and its email (or its profile's name, as the user chose by
 * clicking one), its session and weekly limits as a share used, and what its sessions spent today.
 */
function createSpend(): HTMLElement {
  const row = el("div", "spend-row");
  const name = actionButton("spend-name", "", "spend-names");
  const icon = el("span", "agent-icon spend-mark");
  icon.dataset["tone"] = "active";
  icon.setAttribute("role", "img");
  icon.append(el("span", "agent-mark"));
  name.append(icon, el("span", "spend-label"));
  row.append(name, el("span", "spend-limit spend-session"), el("span", "spend-limit spend-weekly"), el("span", "spend-cost"));
  return row;
}

function updateSpend(node: HTMLElement, row: SpendRow, ui: UiState): void {
  setData(node, "profile", row.profile);
  const title = spendTitle(row, Date.now());
  node.title = title;
  const icon = node.querySelector<HTMLElement>(".spend-mark")!;
  setData(icon, "harness", row.harness ?? "");
  setHidden(icon, row.harness === undefined);
  icon.setAttribute("aria-label", row.harness ? HARNESS_NAMES[row.harness] : "");
  setText(node.querySelector(".spend-label")!, ui.spendByProfile || !row.email ? row.label : shortEmail(row.email));
  node.querySelector<HTMLButtonElement>(".spend-name")!.title = `${title}\n${ui.spendByProfile ? "Click to show each login's email" : "Click to show each login's profile name"}`;
  for (const [cls, w] of [
    [".spend-session", row.limits?.session],
    [".spend-weekly", row.limits?.weekly],
  ] as const) {
    const cell = node.querySelector<HTMLElement>(cls)!;
    setText(cell, limitWords(w));
    setData(cell, "level", limitLevel(w));
  }
  setText(node.querySelector(".spend-cost")!, shortCost(row.spend.cost));
}

/** A machine's bar as a meter on its card: CPU and Memory by name, a GPU by its own. */
function barMeter(bar: NodeBar): StatusMeter {
  const label = bar.label === "cpu" ? "CPU" : bar.label === "memory" ? "Memory" : bar.label;
  const level = bar.percent === undefined ? "none" : bar.percent >= 95 ? "critical" : bar.percent >= 80 ? "warn" : "normal";
  return { key: bar.label, label, percent: bar.percent ?? 0, words: bar.words, level, title: `${label} ${bar.words}` };
}

/** A phone's line, which opens its row in Devices: its dot, its name, and here now or when it was last. */
function createStatusPhone(): HTMLElement {
  const row = actionButton("status-phone", "", "devices-open");
  row.append(el("span", "dot"), el("span", "status-phone-name"), el("span", "status-phone-sub"));
  return row;
}

function updateStatusPhone(row: HTMLElement, p: StatusPhone): void {
  row.dataset["focus"] = `phone:${p.id}`;
  row.title = `${p.title}\nOpen it in Devices`;
  setData(row.querySelector<HTMLElement>(".dot")!, "status", p.connected ? "connected" : "gone");
  setText(row.querySelector(".status-phone-name")!, p.name);
  setText(row.querySelector(".status-phone-sub")!, p.words);
}

// --- Devices: every machine and phone with all they can do, and the account --------------------

/** Whether Devices has anything to show this client: machines, phones it may manage, or the account. */
export function devicesShown(state: ViewState): boolean {
  return state.nodes.size > 0 || state.scopes.includes("controllers") || state.scopes.includes("account");
}

/**
 * Devices, laid over the panes while it is open: its head with the count and Close; the last
 * error since it opened, as it covers the input that says them otherwise; then Computers (a
 * card per machine, Add a computer, Join another computer), Phones (a row per phone, Add a
 * phone, Pair with a code), On this network (whether the node serves its network and at what
 * addresses, a row per browser on another computer, Add a browser) and the account.
 */
function createDevices(root: HTMLElement): void {
  const head = el("header", "devices-head");
  const close = actionButton("devices-close viewer-tool viewer-close", "", "devices-close");
  close.title = "Close (Esc)";
  close.setAttribute("aria-label", "Close Devices");
  head.append(el("span", "devices-mark"), el("h2", "devices-title", "Machines and account"), el("span", "devices-meta"), close);
  const note = el("p", "devices-note");
  note.setAttribute("role", "alert");
  const body = el("div", "devices-body");
  body.tabIndex = -1;
  const column = el("div", "devices-column");
  const computers = el("section", "devices-section devices-computers");
  computers.append(sectionHead("Computers", "This computer and the ones that joined it: which is the primary, what they run, and who can view their desktops. To add one, sign in to your account in Cophyla on it: it joins by itself."), el("div", "node-cards"), el("div", "node-tools"));
  const phones = el("section", "devices-section devices-phones");
  const tools = el("div", "phone-tools");
  const buttons = el("div", "phone-tools-buttons");
  const add = actionButton("phone-invite", "Add a phone", "grant-form-phone");
  add.title = "An invite the phone scans or pastes, with what it may do and for how long";
  const pair = actionButton("pair-start", "Pair with a code", "pair");
  pair.title = "On this network: open an address on the phone and type the code shown here";
  buttons.append(add, pair);
  tools.append(buttons, el("p", "devices-minter"), createPhoneInviteForm(), el("div", "invite-slot"), el("div", "invites-pending"));
  phones.append(sectionHead("Phones", "The phones that use Cophyla, what each may do, and until when."), el("div", "controllers"), el("p", "devices-empty", "No phone uses Cophyla yet."), tools);
  const network = el("section", "devices-section devices-network");
  const lan = el("div", "lan-card");
  const lanButtons = el("div", "lan-buttons");
  lanButtons.append(actionButton("lan-on", "Turn on", "lan-enable"), actionButton("lan-off", "Turn off", "lan-disable"));
  const lanHead = el("div", "lan-head");
  lanHead.append(el("p", "lan-words"), lanButtons);
  lan.append(lanHead, el("ul", "lan-addresses"), el("div", "lan-notes"));
  const browserTools = el("div", "phone-tools browser-tools");
  const browserButtons = el("div", "phone-tools-buttons");
  const addBrowser = actionButton("browser-invite", "Add a browser", "grant-form-browser");
  addBrowser.title = "A key typed once into a browser on another computer, with what it may do and for how long";
  browserButtons.append(addBrowser);
  browserTools.append(browserButtons, el("p", "devices-minter"), createBrowserInviteForm(), el("div", "invite-slot"), el("div", "invites-pending"));
  network.append(
    sectionHead("On this network", "Cophyla in a browser on another computer: open this computer's address there and type a key made here. The phone app pairs here too. From anywhere else, open app.getcophyla.com and sign in with the same GitHub account."),
    lan,
    el("div", "controllers browsers"),
    el("p", "devices-empty", "No browser on another computer is paired yet."),
    browserTools,
  );
  const account = el("section", "devices-section devices-account");
  account.append(sectionHead("Account", "Your plan, its usage, the backup and direct connections."), el("div", "account-card"));
  column.append(computers, createConnections(), phones, network, account);
  body.append(column);
  root.append(head, note, body);
}

export function sectionHead(title: string, lede: string): HTMLElement {
  const head = el("div", "devices-section-head");
  head.append(el("h3", "devices-heading", title), el("p", "devices-lede", lede));
  return head;
}

function renderDevices(root: HTMLElement, state: ViewState, ui: UiState): void {
  setHidden(root, ui.devices === undefined);
  if (!ui.devices) return;
  if (!root.firstChild) createDevices(root);
  setText(root.querySelector(".devices-meta")!, devicesWords(state));
  const error = state.errorsSeen > ui.devices.errorsAt ? state.errors.at(-1) : undefined;
  const note = root.querySelector<HTMLElement>(".devices-note")!;
  setText(note, error ?? "");
  setHidden(note, error === undefined);
  renderComputers(root.querySelector<HTMLElement>(".devices-computers")!, state, ui);
  renderConnections(root.querySelector<HTMLElement>(".devices-connections")!, state, ui);
  renderPhones(root.querySelector<HTMLElement>(".devices-phones")!, state, ui);
  renderNetwork(root.querySelector<HTMLElement>(".devices-network")!, state, ui);
  const account = root.querySelector<HTMLElement>(".devices-account")!;
  setHidden(account, !state.scopes.includes("account"));
  renderAccount(account.querySelector<HTMLElement>(".account-card")!, state, ui);
}

/** Devices' phones: a row per phone with Forget, then Add a phone, Pair with a code, the invite on show and the ones still open. */
function renderPhones(section: HTMLElement, state: ViewState, ui: UiState): void {
  setHidden(section, !state.scopes.includes("controllers"));
  if (section.hidden) return;
  const controllers = selectPhones(state);
  reconcile(section.querySelector<HTMLElement>(".controllers")!, controllers, (c) => c.id, createController, (node, c) => updateController(node, c, state));
  setHidden(section.querySelector<HTMLElement>(".devices-empty")!, controllers.length > 0);
  const tools = section.querySelector<HTMLElement>(".phone-tools")!;
  const minter = renderMinter(tools, state);
  const pair = tools.querySelector<HTMLButtonElement>(".pair-start")!;
  pair.disabled = !state.connected || minter;
  setHidden(pair, state.pairing !== undefined || ui.grantForm === "phone");
  renderPairing(tools, state);
  const invitePhone = tools.querySelector<HTMLButtonElement>(".phone-invite")!;
  setHidden(invitePhone, ui.grantForm === "phone");
  invitePhone.disabled = !state.connected || minter;
  const phoneForm = tools.querySelector<HTMLFormElement>(".phone-invite-form")!;
  setHidden(phoneForm, ui.grantForm !== "phone");
  updateLimits(phoneForm.querySelector<HTMLSelectElement>(".grant-limit")!, state);
  setFormBusy(phoneForm, state, ui);
  renderInvitePanel(tools.querySelector<HTMLElement>(":scope > .invite-slot")!, state, ui, "controller");
  renderPending(tools.querySelector<HTMLElement>(":scope > .invites-pending")!, state, "controller");
}

/**
 * Devices' Connections: a row per connection between one of this user's terminals and another
 * person's, with End (asked in place), the codes still open with Cancel, and the two forms: a
 * code for one of this user's sessions, and another person's code used for one.
 */
function createConnections(): HTMLElement {
  const section = el("section", "devices-section devices-connections");
  const buttons = el("div", "phone-tools-buttons");
  const invite = actionButton("connection-invite", "Invite someone", "connection-form-invite");
  invite.title = "A code another Cophyla user enters to connect one of their agents to one of yours";
  const accept = actionButton("connection-accept", "Enter a code", "connection-form-accept");
  accept.title = "Connect one of your agents to another person's, with the code they made";
  buttons.append(invite, accept);
  const tools = el("div", "phone-tools connection-tools");
  tools.append(buttons, el("p", "devices-minter"), createConnectionInviteForm(), createConnectionAcceptForm(), el("div", "connection-code-slot"));
  section.append(
    sectionHead("Guests", "One of your terminals connected to someone's outside your teams, with a code: the two agents may message each other until the terminal closes or either side ends it. Your teams link their people without codes."),
    el("div", "connections"),
    el("p", "devices-empty", "None of your agents is connected to anyone else's."),
    tools,
  );
  return section;
}

function sessionSelect(): HTMLSelectElement {
  const select = el("select", "connection-session");
  select.name = "session";
  select.setAttribute("aria-label", "Which of your sessions");
  return select;
}

function createConnectionInviteForm(): HTMLFormElement {
  const form = el("form", "grant-form connection-invite-form");
  const login = el("input", "connection-for");
  login.name = "for";
  login.placeholder = "only for this GitHub login (optional)";
  login.setAttribute("aria-label", "Only for this GitHub login");
  login.autocomplete = "off";
  login.spellcheck = false;
  const make = el("button", "grant-submit", "Make the code");
  make.type = "submit";
  form.append(el("p", "grant-form-head", "Invite someone"), sessionSelect(), login, el("p", "grant-form-hint grant-form-note"), connectionFormError(), make, actionButton("grant-form-cancel", "Cancel", "connection-form-close"));
  return form;
}

function createConnectionAcceptForm(): HTMLFormElement {
  const form = el("form", "grant-form connection-accept-form");
  const code = el("textarea", "connection-code-input");
  code.name = "code";
  code.rows = 3;
  code.spellcheck = false;
  code.placeholder = "their code: cophyla-connect:…";
  code.setAttribute("aria-label", "Their code");
  const go = el("button", "grant-submit", "Connect");
  go.type = "submit";
  form.append(el("p", "grant-form-head", "Enter a code"), sessionSelect(), code, el("p", "grant-form-hint grant-form-note"), connectionFormError(), go, actionButton("grant-form-cancel", "Cancel", "connection-form-close"));
  return form;
}

/** Why the form's last try failed, under it: a refusal the user would otherwise look for by the composer. */
function connectionFormError(): HTMLElement {
  const p = el("p", "grant-form-hint connection-form-error");
  p.setAttribute("role", "alert");
  return p;
}

function renderConnections(section: HTMLElement, state: ViewState, ui: UiState): void {
  setHidden(section, !state.scopes.includes("controllers"));
  if (section.hidden) return;
  const now = Date.now();
  const rows = selectConnections(state, now);
  reconcile(
    section.querySelector<HTMLElement>(".connections")!,
    rows,
    (r) => r.id,
    () => {
      const row = el("div", "controller connection");
      const main = el("span", "controller-main");
      const names = el("span", "controller-name");
      names.append(el("span", "connection-mine"), el("span", "connection-arrow", " ⇄ "), el("span", "connection-theirs"));
      main.append(names, el("span", "controller-sub"));
      const end = el("div", "connection-end");
      end.append(actionButton("controller-revoke connection-end-start", "End", "connection-end"), el("span", "connection-end-ask", "End it at both ends?"), actionButton("connection-end-confirm", "End", "connection-end-confirm"), actionButton("connection-end-cancel", "Cancel", "connection-end-cancel"));
      row.append(el("span", "dot"), main, end);
      return row;
    },
    (row, r) => {
      setData(row, "connection", r.id);
      setData(row.querySelector<HTMLElement>(".dot")!, "status", r.tone === "live" ? "connected" : r.tone === "idle" ? "idle" : "pending");
      setText(row.querySelector(".connection-mine")!, r.mine);
      setText(row.querySelector(".connection-theirs")!, r.theirs);
      setText(row.querySelector(".controller-sub")!, r.words);
      row.title = r.title;
      const asking = ui.endingConnection === r.id;
      setData(row.querySelector<HTMLElement>(".connection-end")!, "asking", asking ? "1" : "0");
      const start = row.querySelector<HTMLButtonElement>(".connection-end-start")!;
      setText(start, r.pending ? "Cancel" : "End");
      start.title = r.pending ? "Cancel this code: it connects nothing" : "End this connection: both agents lose it";
      for (const b of row.querySelectorAll<HTMLButtonElement>("button")) {
        b.dataset["connection"] = r.id;
        b.disabled = !state.connected;
      }
      setHidden(start, asking);
      setHidden(row.querySelector<HTMLElement>(".connection-end-ask")!, !asking);
      setHidden(row.querySelector<HTMLElement>(".connection-end-confirm")!, !asking);
      setHidden(row.querySelector<HTMLElement>(".connection-end-cancel")!, !asking);
    },
  );
  setHidden(section.querySelector<HTMLElement>(":scope > .devices-empty")!, rows.length > 0);
  const tools = section.querySelector<HTMLElement>(".connection-tools")!;
  const sessions = connectableSessions(state);
  for (const select of tools.querySelectorAll<HTMLSelectElement>(".connection-session")) {
    const keep = select.value;
    if (select.dataset["ids"] !== sessions.map((s) => s.id).join(",")) {
      select.replaceChildren(...sessions.map((s) => Object.assign(el("option", "", s.label), { value: s.id })));
      select.dataset["ids"] = sessions.map((s) => s.id).join(",");
      if (sessions.some((s) => s.id === keep)) select.value = keep;
    }
  }
  const inviteButton = tools.querySelector<HTMLButtonElement>(".connection-invite")!;
  const acceptButton = tools.querySelector<HTMLButtonElement>(".connection-accept")!;
  // a client whose access ends makes no connection: it is told why, in place of the buttons
  const blocked = connectionBlock(state);
  const why = tools.querySelector<HTMLElement>(":scope > .devices-minter")!;
  setText(why, blocked ?? "");
  setHidden(why, blocked === undefined);
  setHidden(tools.querySelector<HTMLElement>(".phone-tools-buttons")!, blocked !== undefined);
  setHidden(inviteButton, ui.connectionForm === "invite");
  setHidden(acceptButton, ui.connectionForm === "accept");
  inviteButton.disabled = acceptButton.disabled = !state.connected || sessions.length === 0;
  if (sessions.length === 0) inviteButton.title = acceptButton.title = "Start an agent session first: a connection joins one of your sessions' terminals to another person's";
  for (const [kind, cls] of [
    ["invite", ".connection-invite-form"],
    ["accept", ".connection-accept-form"],
  ] as const) {
    const form = tools.querySelector<HTMLFormElement>(cls)!;
    setHidden(form, ui.connectionForm !== kind || blocked !== undefined);
    for (const b of form.querySelectorAll<HTMLButtonElement>("button")) b.disabled = !state.connected || ui.connectionBusy === true;
    const chosen = state.sessions.get(form.querySelector<HTMLSelectElement>(".connection-session")!.value)?.session;
    setText(form.querySelector<HTMLElement>(".grant-form-note")!, connectNote(kind, chosen));
    const failed = form.querySelector<HTMLElement>(".connection-form-error")!;
    setText(failed, ui.connectionForm === kind ? (ui.connectionError ?? "") : "");
    setHidden(failed, ui.connectionForm !== kind || ui.connectionError === undefined);
  }
  renderConnectionCode(tools.querySelector<HTMLElement>(".connection-code-slot")!, state, ui);
}

/** The code just made: to copy and hand the other person, with how long it holds. */
function renderConnectionCode(slot: HTMLElement, state: ViewState, ui: UiState): void {
  const code = state.connectionCode;
  let panel = slot.querySelector<HTMLElement>(".invite-panel");
  if (panel && panel.dataset["connection"] !== code?.id) {
    panel.remove();
    panel = null;
  }
  if (!code) return;
  if (!panel) {
    panel = el("div", "invite-panel connection-code-panel");
    panel.dataset["connection"] = code.id;
    const text = el("textarea", "invite-text");
    text.readOnly = true;
    text.rows = 4;
    text.spellcheck = false;
    text.value = code.code;
    text.setAttribute("aria-label", "The code");
    const buttons = el("div", "invite-buttons");
    buttons.append(actionButton("invite-copy", "Copy", "connection-code-copy"), actionButton("invite-done", "Done", "connection-code-done"));
    panel.append(el("p", "invite-head", "The code"), el("p", "invite-hint"), text, el("p", "invite-left"), buttons);
    slot.append(panel);
  }
  setText(panel.querySelector(".invite-hint")!, `Give it to the other person${code.for ? ` (only ${code.for} may use it)` : ""}: they enter it in a session's Connect, or under Connections in Devices, or their agent uses it with accept_invite. It works once.`);
  const words = codeWords(code, Date.now());
  const copied = ui.connectionCopied?.id === code.id ? ui.connectionCopied : undefined;
  setText(panel.querySelector(".invite-left")!, [words.expired ? "this code has run out" : `good for ${words.left}`, copied ? (copied.ok ? "copied" : "select the text and copy it") : ""].filter(Boolean).join(" · "));
  setData(panel, "expired", words.expired ? "1" : "0");
}

/** What this client's own access means for what it adds, said over the forms; returns whether it may add nothing. */
function renderMinter(tools: HTMLElement, state: ViewState): boolean {
  const minter = minterWords(state, Date.now());
  const line = tools.querySelector<HTMLElement>(":scope > .devices-minter")!;
  setText(line, minter?.words ?? "");
  setHidden(line, minter === undefined);
  return minter?.blocked === true;
}

/**
 * Devices' network: how the node this client is on stands on its network (the switch where the
 * app is on the machine, the addresses to type, and what else there is to say), a row per
 * browser on another computer with Forget, then Add a browser, the key on show and the ones
 * not typed yet. Nothing of it shows for a node that does not say and has no browser paired.
 */
function renderNetwork(section: HTMLElement, state: ViewState, ui: UiState): void {
  const card = selectLan(state, Date.now());
  const browsers = selectBrowsers(state);
  setHidden(section, !state.scopes.includes("controllers") || (card === undefined && browsers.length === 0 && state.browserKey === undefined));
  if (section.hidden) return;
  const lan = section.querySelector<HTMLElement>(".lan-card")!;
  setHidden(lan, card === undefined);
  if (card) {
    setData(lan, "state", card.state);
    setText(lan.querySelector(".lan-words")!, card.words);
    const on = lan.querySelector<HTMLButtonElement>(".lan-on")!;
    setHidden(on, !card.turnOn);
    on.disabled = !state.connected || ui.lanBusy === true;
    on.title = "Phones and browsers on this network may reach Cophyla on this computer, each paired first";
    const off = lan.querySelector<HTMLButtonElement>(".lan-off")!;
    setHidden(off, !card.turnOff);
    off.disabled = !state.connected || ui.lanBusy === true;
    off.title = "The phones and browsers connected on this network are disconnected; a phone that can goes through the relay";
    const addresses = lan.querySelector<HTMLElement>(".lan-addresses")!;
    reconcile(addresses, card.addresses, (a) => a, () => el("li", "lan-address"), (row, a) => setText(row, a));
    setHidden(addresses, card.addresses.length === 0);
    reconcile(lan.querySelector<HTMLElement>(".lan-notes")!, card.notes, (n) => n.key, () => el("p", "lan-note"), (row, n) => {
      setText(row, n.text);
      setData(row, "note", n.key);
      setData(row, "trouble", n.trouble ? "1" : "0");
    });
  }
  reconcile(section.querySelector<HTMLElement>(".browsers")!, browsers, (c) => c.id, createController, (node, c) => updateController(node, c, state));
  const serving = card?.state === "on";
  setHidden(section.querySelector<HTMLElement>(".devices-empty")!, browsers.length > 0 || !serving);
  const tools = section.querySelector<HTMLElement>(".browser-tools")!;
  // a key is typed at the node's address on this network: there is none to give while it serves none
  setHidden(tools, !serving && state.browserKey === undefined);
  if (tools.hidden) return;
  const minter = renderMinter(tools, state);
  const add = tools.querySelector<HTMLButtonElement>(".browser-invite")!;
  setHidden(add, ui.grantForm === "browser" || !serving);
  add.disabled = !state.connected || minter;
  const form = tools.querySelector<HTMLFormElement>(".browser-invite-form")!;
  setHidden(form, ui.grantForm !== "browser" || !serving);
  updateLimits(form.querySelector<HTMLSelectElement>(".grant-limit")!, state);
  // one session has no length to pick
  const shared = form.querySelector<HTMLInputElement>('input[name="session"]')!.checked;
  form.querySelector<HTMLSelectElement>(".grant-end")!.disabled = shared;
  setFormBusy(form, state, ui);
  renderKeyPanel(tools.querySelector<HTMLElement>(":scope > .invite-slot")!, state, ui);
  renderPending(tools.querySelector<HTMLElement>(":scope > .invites-pending")!, state, "controller", true);
}

/** The session whose files the rail can show: the agent whose tab is selected, where the view may read sessions. */
export function explorerSession(state: ViewState, ui: UiState): Session | undefined {
  if (!state.scopes.includes("sessions:read")) return undefined;
  return ui.selected !== undefined ? state.sessions.get(ui.selected)?.session : undefined;
}

/**
 * The rail's lower half: the status cards alone while the chat or a bare terminal shows; with
 * an agent's tab selected, its two tabs, Status and Files, and the one picked.
 */
function renderPanel(root: HTMLElement, state: ViewState, ui: UiState): void {
  const panel = root.querySelector<HTMLElement>(".rail-panel")!;
  const session = explorerSession(state, ui);
  const tab = session ? ui.railTab : "status";
  setData(panel, "tab", tab);
  setHidden(panel.querySelector<HTMLElement>(".rail-panel-tabs")!, !session);
  for (const b of Array.from(panel.querySelectorAll<HTMLButtonElement>(".rail-panel-tab"))) {
    const on = b.dataset["tab"] === tab;
    b.setAttribute("aria-selected", on ? "true" : "false");
  }
  const cards = panel.querySelector<HTMLElement>(".rail-cards")!;
  setHidden(cards, tab !== "status");
  if (session) cards.setAttribute("role", "tabpanel");
  else cards.removeAttribute("role");
  renderExplorer(panel.querySelector<HTMLElement>(".explorer")!, state, ui, tab === "files" ? session : undefined);
}

/** The Files tab: the folder's name with Refresh and Collapse, its tree, a note while it has none, and the repository's line at its foot. */
function createExplorer(): HTMLElement {
  const block = el("section", "explorer");
  block.setAttribute("role", "tabpanel");
  const head = el("div", "explorer-head");
  const refresh = actionButton("explorer-tool explorer-refresh", "", "files-refresh");
  refresh.title = "Refresh";
  refresh.setAttribute("aria-label", "Refresh the files");
  const collapse = actionButton("explorer-tool explorer-collapse", "", "files-collapse");
  collapse.title = "Collapse folders";
  collapse.setAttribute("aria-label", "Collapse every folder");
  head.append(el("span", "explorer-root"), refresh, collapse);
  const tree = el("div", "explorer-tree");
  tree.setAttribute("role", "tree");
  const git = el("div", "explorer-git");
  git.setAttribute("role", "status");
  git.append(el("span", "git-mark"), el("span", "git-branch"), el("span", "git-sync"));
  // Files dropped from the desktop that are big and would ride the relay: asked about here.
  const drop = el("div", "explorer-drop");
  drop.setAttribute("role", "alert");
  const buttons = el("div", "send-confirm-buttons");
  buttons.append(actionButton("send-confirm-yes", "Copy", "drop-relay"), actionButton("send-confirm-no", "Cancel", "drop-relay-cancel"));
  drop.append(el("p", "explorer-drop-words"), buttons);
  block.append(head, tree, el("p", "explorer-note"), drop, git);
  return block;
}

const NO_FOLDERS: ReadonlySet<string> = new Set();

function renderExplorer(block: HTMLElement, state: ViewState, ui: UiState, session: Session | undefined): void {
  setHidden(block, session === undefined);
  if (!session) return;
  const place = explorerKey(state, session);
  const ex = state.explorers.get(place);
  const rootPath = ex?.root ?? session.cwd;
  const name = rootPath.split(/[\\/]/).filter((p) => p !== "").pop() ?? rootPath;
  const head = block.querySelector<HTMLElement>(".explorer-root")!;
  setText(head, name);
  head.title = rootPath;
  const tree = block.querySelector<HTMLElement>(".explorer-tree")!;
  tree.setAttribute("aria-label", `Files in ${name}`);
  const rows = ex ? selectFileRows(ex, ui.openDirs.get(place) ?? NO_FOLDERS) : [];
  const picked = ui.picked.get(place);
  // The file the tab's viewer shows, by its full path: read through this agent, another whose folder holds it, or a terminal.
  const viewing = viewingKey(state, session, ui.viewers.get(session.id));
  const platform = state.nodes.get(session.node)?.platform;
  // One row takes the Tab key, the one picked or else the first; the arrows move from it.
  const current = rows.find((r) => r.key === picked && (r.kind === "dir" || r.kind === "file"))?.key ?? rows.find((r) => r.kind === "dir" || r.kind === "file")?.key;
  reconcile(tree, rows, (r) => r.key, createFileRow, (row, r) => updateFileRow(row, r, picked, current, r.kind === "file" && viewing !== undefined && placeKey(r.path, platform) === viewing));
  const note = block.querySelector<HTMLElement>(".explorer-note")!;
  const words = explorerNote(ex);
  setText(note, words);
  setHidden(note, words === "");
  for (const b of Array.from(block.querySelectorAll<HTMLButtonElement>(".explorer-tool"))) b.disabled = !state.connected;
  const drop = block.querySelector<HTMLElement>(".explorer-drop")!;
  const asked = ui.dropConfirm?.place === place ? ui.dropConfirm : undefined;
  setHidden(drop, !asked);
  if (asked) setText(drop.querySelector(".explorer-drop-words")!, `Copy ${asked.paths.length === 1 ? (asked.paths[0]!.split(/[\\/]/).pop() ?? asked.paths[0]!) : `${asked.paths.length} items`} (${bytesWords(asked.bytes)}) through the relay? The two computers have no direct way between them, and the relay counts what it carries.`);
  const git = block.querySelector<HTMLElement>(".explorer-git")!;
  setHidden(git, ex?.git === undefined);
  if (!ex?.git) return;
  const line = gitLine(ex.git);
  setText(git.querySelector(".git-branch")!, line.branch);
  const sync = git.querySelector<HTMLElement>(".git-sync")!;
  setText(sync, line.sync);
  setHidden(sync, line.sync === "");
  setData(sync, "state", ex.git.upstream === undefined ? "none" : line.sync === "" ? "even" : "moved");
  git.title = line.title;
}

/** An explorer row: its twisty (a folder's), its mark, its name. A folder or a file is dragged by its path; the file the viewer shows is marked. */
function createFileRow(): HTMLElement {
  const row = el("div", "file-row");
  row.append(el("span", "file-twisty"), el("span", "file-mark"), el("span", "file-name"));
  return row;
}

function updateFileRow(row: HTMLElement, r: FileRow, picked: string | undefined, current: string | undefined, viewing: boolean): void {
  const item = r.kind === "dir" || r.kind === "file";
  setData(row, "kind", r.kind);
  setData(row, "viewing", viewing ? "1" : "0");
  setData(row, "rel", r.key);
  setData(row, "path", r.path);
  setData(row, "loading", r.loading ? "1" : "0");
  const depth = String(r.depth);
  if (row.style.getPropertyValue("--depth") !== depth) row.style.setProperty("--depth", depth);
  if (item) {
    setData(row, "action", "file");
    row.setAttribute("role", "treeitem");
    row.setAttribute("aria-level", String(r.depth + 1));
    row.setAttribute("aria-selected", picked === r.key ? "true" : "false");
    if (r.kind === "dir") row.setAttribute("aria-expanded", r.open ? "true" : "false");
    else row.removeAttribute("aria-expanded");
    row.draggable = true;
    row.tabIndex = r.key === current ? 0 : -1;
    row.title = r.path;
  } else {
    delete row.dataset["action"];
    row.setAttribute("role", "none");
    for (const a of ["aria-level", "aria-selected", "aria-expanded"]) row.removeAttribute(a);
    row.draggable = false;
    row.removeAttribute("tabindex");
    row.title = r.kind === "more" ? "This folder has more entries than the explorer lists" : r.path;
  }
  setText(row.querySelector(".file-name")!, r.name);
}

/**
 * The Files panel's menu, fixed where it was asked for and kept inside the frame: one item
 * shows the row in the file manager of the computer it is on, named as that computer names it,
 * and is disabled with the reason where this view cannot (only the desktop app there can);
 * Send to… puts in the menu's place the machines the row can go to, then a folder picker on
 * the one picked, from its Downloads folder, with Send here; a big one over the relay asks
 * there first.
 */
function renderFileMenu(app: HTMLElement, state: ViewState, ui: UiState): void {
  let menu = app.querySelector<HTMLElement>(":scope > .file-menu");
  const m = ui.fileMenu;
  const session = m ? explorerSession(state, ui) : undefined;
  if (!m || !session || explorerKey(state, session) !== m.place) {
    if (menu) setHidden(menu, true);
    return;
  }
  if (!menu) {
    menu = el("div", "rail-menu file-menu");
    menu.setAttribute("role", "menu");
    const item = actionButton("rail-menu-item file-menu-reveal", "", "file-reveal");
    item.setAttribute("role", "menuitem");
    const send = actionButton("rail-menu-item file-menu-send", "Send to…", "file-send");
    send.setAttribute("role", "menuitem");
    send.setAttribute("aria-haspopup", "true");
    menu.append(item, send, el("p", "rail-menu-note"), createSendPanel());
    app.append(menu);
  }
  const ex = state.explorers.get(m.place);
  const path = joinPath(ex?.root ?? session.cwd, m.rel);
  const name = m.rel === "" ? (path.split(/[\\/]/).filter((p) => p !== "").pop() ?? path) : (m.rel.split("/").pop() ?? m.rel);
  menu.setAttribute("aria-label", m.rel === "" ? "The folder" : name);
  const sending = m.send !== undefined;
  setData(menu, "send", String(sending));
  const item = menu.querySelector<HTMLButtonElement>(".file-menu-reveal")!;
  setHidden(item, sending);
  const label = revealLabel(state.nodes.get(session.node)?.platform, m.kind);
  setText(item, label);
  item.title = path;
  const blocked = revealBlocked(state, session);
  item.disabled = blocked !== undefined || !state.connected || m.busy === true;
  const send = menu.querySelector<HTMLButtonElement>(".file-menu-send")!;
  setHidden(send, sending);
  const sendBlock = sendBlocked(state, session.node);
  send.disabled = !state.connected || sendBlock !== undefined;
  send.title = sendBlock ?? `Copy ${name} to another of your computers`;
  const note = menu.querySelector<HTMLElement>(":scope > .rail-menu-note")!;
  const words = sending ? "" : (m.note ?? blocked ?? "");
  setText(note, words);
  setHidden(note, words === "");
  renderSendPanel(menu.querySelector<HTMLElement>(".send-panel")!, state, m.send, name, session.node);
  setHidden(menu, false);
  // Where it was asked for, moved in from an edge it would run past.
  const x = Math.max(4, Math.min(m.x, window.innerWidth - menu.offsetWidth - 4));
  const y = Math.max(4, Math.min(m.y, window.innerHeight - menu.offsetHeight - 4));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}

/**
 * Send to…, in the Files panel's menu's place: back, what is sent and where, the computers it
 * can go to, the folder picker on the one picked with Send here, the question a big one over
 * the relay asks first, and what went wrong.
 */
function createSendPanel(): HTMLElement {
  const panel = el("div", "send-panel");
  const head = el("div", "folder-head send-head");
  const back = actionButton("folder-back send-back", "‹", "send-back");
  back.setAttribute("aria-label", "Back");
  head.append(back, el("span", "folder-title send-title"));
  const machines = el("div", "send-machines");
  machines.setAttribute("role", "group");
  machines.setAttribute("aria-label", "Your computers");
  const confirm = el("div", "send-confirm");
  confirm.setAttribute("role", "alert");
  const buttons = el("div", "send-confirm-buttons");
  buttons.append(actionButton("send-confirm-yes", "Send", "send-relay"), actionButton("send-confirm-no", "Cancel", "send-relay-cancel"));
  confirm.append(el("p", "send-confirm-words"), buttons);
  panel.append(head, el("p", "send-none", "No other computer of yours takes files now"), machines, createFolderPicker("Send here", "send-here"), confirm, el("p", "rail-menu-note send-note"));
  return panel;
}

function renderSendPanel(panel: HTMLElement, state: ViewState, send: SendPanel | undefined, name: string, source: NodeId): void {
  setHidden(panel, !send);
  if (!send) return;
  const picked = send.node;
  setText(panel.querySelector(".send-title")!, picked ? `Send ${name} to ${machineName(state, picked)}` : `Send ${name} to…`);
  const back = panel.querySelector<HTMLButtonElement>(".send-back")!;
  back.title = picked ? "Back to the computers" : "Back to the menu";
  back.disabled = send.busy === true;
  const targets = picked ? [] : sendTargets(state, source);
  setHidden(panel.querySelector<HTMLElement>(".send-none")!, picked !== undefined || targets.length > 0);
  const machines = panel.querySelector<HTMLElement>(".send-machines")!;
  setHidden(machines, picked !== undefined);
  reconcile(machines, targets, (t) => t.node, createSendMachine, (b, t) => updateSendMachine(b as HTMLButtonElement, t, state));
  renderFolderPicker(panel.querySelector<HTMLElement>(".folder-picker")!, picked ? (send.browse ?? { node: picked, name: machineName(state, picked) }) : undefined, {
    title: (n) => `A folder on ${n}`,
    here: send.busy ? "Sending…" : "Send here",
    hereTitle: (path) => `Put ${name} in ${path}`,
    busy: send.busy === true || send.confirm !== undefined,
  });
  const confirm = panel.querySelector<HTMLElement>(".send-confirm")!;
  setHidden(confirm, !send.confirm);
  if (send.confirm) setText(confirm.querySelector(".send-confirm-words")!, `Send ${bytesWords(send.confirm.bytes)} through the relay? The two computers have no direct way between them, and the relay counts what it carries.`);
  for (const b of Array.from(confirm.querySelectorAll<HTMLButtonElement>("button"))) b.disabled = send.busy === true;
  const note = panel.querySelector<HTMLElement>(".send-note")!;
  setText(note, send.error ?? "");
  setHidden(note, send.error === undefined);
}

function createSendMachine(): HTMLElement {
  const b = actionButton("rail-menu-item send-machine", "", "send-machine");
  b.setAttribute("role", "menuitem");
  return b;
}

function updateSendMachine(b: HTMLButtonElement, t: SendTarget, state: ViewState): void {
  setData(b, "node", t.node);
  setText(b, t.here ? `${t.name} · this computer` : t.name);
  b.title = `Pick a folder on ${t.name}`;
  b.disabled = !state.connected;
}

/** The ⋮ menu beside the chat's tab: Change view, Settings and Restart chat agent, and why one did not do as asked when it could not. */
function renderRailMenu(root: HTMLElement, state: ViewState, ui: UiState): void {
  const more = root.querySelector<HTMLButtonElement>(".rail-more")!;
  more.setAttribute("aria-expanded", ui.railMenu ? "true" : "false");
  const menu = root.querySelector<HTMLElement>(".rail-menu")!;
  setHidden(menu, !ui.railMenu);
  for (const item of menu.querySelectorAll<HTMLButtonElement>(".rail-menu-item")) item.disabled = !state.connected;
  renderMenuItems(menu, state);
  renderNewSectionItem(menu, state);
  const restart = menu.querySelector<HTMLButtonElement>(".chat-restart")!;
  // Only where the node runs the chat in a session and this view may start it again.
  setHidden(restart, !canRestartChat(state));
  restart.disabled = !state.connected || ui.chatRestarting === true;
  setText(restart, ui.chatRestarting ? "Restarting chat agent…" : "Restart chat agent");
  const note = menu.querySelector<HTMLElement>(".rail-menu-note")!;
  setText(note, ui.railMenu?.note ?? "");
  setHidden(note, !ui.railMenu?.note);
}

/** The rail's own button, for a phone's width on a host with none, and the name of what the pane shows beside it. */
function renderRailbar(root: HTMLElement, state: ViewState, ui: UiState, shown: boolean): void {
  let toggle = root.querySelector<HTMLButtonElement>(".rail-toggle");
  if (!toggle) {
    toggle = el("button", "rail-toggle");
    toggle.type = "button";
    toggle.dataset["action"] = "rail-toggle";
    toggle.setAttribute("aria-label", "Sessions and machines");
    toggle.title = "Sessions and machines";
    toggle.append(el("span", "menu-mark"));
    root.append(toggle, el("span", "railbar-title"), createBell("railbar-bell"));
  }
  updateBell(root.querySelector<HTMLButtonElement>(".railbar-bell")!, state, ui);
  toggle.setAttribute("aria-expanded", shown ? "true" : "false");
  const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
  const bare = ui.terminal !== undefined ? state.terminals.get(ui.terminal) : undefined;
  const chat = ui.group !== undefined ? state.groups.get(ui.group) : undefined;
  const teamOver = ui.team.teamPage ? (state.teams.get(ui.team.teamPage.team)?.name ?? "Team") : undefined;
  const over = ui.devices ? "Machines and account" : ui.team.newGroup ? "New group" : ui.team.page ? "Teams" : teamOver;
  setText(root.querySelector(".railbar-title")!, over ?? (card ? sessionLabel(card.session) : bare ? terminalTabLabel(state, bare) : chat ? chat.name : "Cophyla Chat"));
}

/**
 * New terminal, in the chat's row: + starts a shell at once where its title says
 * (`quickPlace`), Starting… until it is up; ⌄ opens the menu under them. The menu: a field that
 * filters the places or takes a path, then each machine that starts terminals, this
 * computer's first, with its rows once the node listed its workspaces (`placeRows`), the one
 * the arrow keys are on marked, Starting… on the one picked, and what went wrong; Other
 * folder… shows the picker in their place.
 */
function renderNewTerminal(root: HTMLElement, state: ViewState, ui: UiState, canTerminal: boolean): void {
  const group = root.querySelector<HTMLElement>(".new-terminal")!;
  setHidden(group, !canTerminal);
  const go = group.querySelector<HTMLButtonElement>(".new-terminal-go")!;
  const pick = group.querySelector<HTMLButtonElement>(".new-terminal-pick")!;
  const menu = root.querySelector<HTMLElement>(".new-terminal-menu")!;
  const several = terminalMachines(state).length > 1;
  const quick = canTerminal ? quickPlace(state, { session: ui.selected, terminal: ui.terminal }, ui.lastPlace) : undefined;
  const title = ui.quickStarting ? "Starting a terminal…" : quick ? quickTitle(quick, several) : "No computer here starts terminals";
  go.title = title;
  go.setAttribute("aria-label", title.split("\n")[0]!);
  go.disabled = !state.connected || !quick || ui.quickStarting === true;
  setData(go, "starting", String(ui.quickStarting === true));
  pick.disabled = !state.connected;
  const m = canTerminal && state.connected ? ui.newTerminal : undefined;
  pick.setAttribute("aria-expanded", m ? "true" : "false");
  setHidden(menu, !m);
  if (!m) return;
  const browsing = m.browse !== undefined;
  const filter = menu.querySelector<HTMLInputElement>(".new-terminal-filter")!;
  setHidden(filter, browsing);
  // The field is the user's: set only when the menu's filter is not what it holds, as a new menu's empty one.
  if (filter.value !== (m.filter ?? "")) filter.value = m.filter ?? "";
  setHidden(menu.querySelector<HTMLElement>(".new-terminal-loading")!, browsing || m.workspaces !== undefined);
  const note = menu.querySelector<HTMLElement>(".new-terminal-note")!;
  setText(note, m.error ?? "");
  setHidden(note, browsing || m.error === undefined);
  const placesNode = menu.querySelector<HTMLElement>(".new-terminal-places")!;
  setHidden(placesNode, browsing);
  const pinRows = menu.querySelector<HTMLElement>(".new-terminal-pins")!;
  if (browsing) setHidden(pinRows, true);
  else updatePinRows(pinRows, state, m.filter ?? "", sessionLabel, (s) => (several ? state.nodes.get(s.node)?.name : undefined));
  const sections = m.workspaces ? placeRows(state, m.workspaces, m.filter ?? "") : [];
  const count = sections.reduce((n, s) => n + s.places.length, 0);
  const active = count === 0 ? -1 : Math.min(Math.max(m.active ?? 0, 0), count - 1);
  let at = 0;
  reconcile(placesNode, sections, (s) => s.machine.node, createMachinePlaces, (n, s) => {
    updateMachinePlaces(n, s, several, m.starting, at, active);
    at += s.places.length;
  });
  if (active >= 0 && !browsing) filter.setAttribute("aria-activedescendant", placeRowId(active));
  else filter.removeAttribute("aria-activedescendant");
  renderFolderPicker(menu.querySelector<HTMLElement>(".folder-picker")!, m.browse, {
    title: (name) => `A folder on ${name}`,
    here: m.starting !== undefined ? "Starting…" : "Open terminal here",
    hereTitle: (path) => `Start a shell in ${path}`,
    busy: m.starting !== undefined,
  });
}

/** The id of New terminal's row at `index`, counted down through every machine's. */
const placeRowId = (index: number): string => `new-terminal-row-${index}`;

function createMachinePlaces(): HTMLElement {
  const section = el("div", "new-terminal-machine");
  section.setAttribute("role", "group");
  section.append(el("p", "new-terminal-machine-name"), el("div", "new-terminal-machine-places"));
  return section;
}

function updateMachinePlaces(node: HTMLElement, s: MachinePlaces, several: boolean, starting: string | undefined, first: number, active: number): void {
  const name = node.querySelector<HTMLElement>(".new-terminal-machine-name")!;
  setHidden(name, !several);
  const words = s.machine.here ? `${s.machine.name} · this computer` : s.machine.name;
  setText(name, words);
  node.setAttribute("aria-label", words);
  let index = first;
  reconcile(node.querySelector<HTMLElement>(".new-terminal-machine-places")!, s.places, (p) => p.key, createPlace, (b, p) => updatePlace(b as HTMLButtonElement, p, s.machine, starting, index++, active));
}

function createPlace(): HTMLElement {
  const b = actionButton("new-terminal-place", "", "new-terminal-in");
  b.setAttribute("role", "option");
  b.tabIndex = -1;
  // The hint keeps its end, the part that tells folders apart, and drops its start (view.css).
  const hint = el("span", "place-hint");
  hint.append(el("bdi"));
  b.append(el("span", "place-name"), hint);
  return b;
}

function updatePlace(b: HTMLButtonElement, p: PlaceRow, machine: TerminalMachine, starting: string | undefined, index: number, active: number): void {
  setData(b, "action", p.browse ? "folder-browse" : "new-terminal-in");
  setData(b, "place", p.place);
  if (p.cwd !== undefined) setData(b, "cwd", p.cwd);
  else delete b.dataset["cwd"];
  setData(b, "node", machine.node);
  setData(b, "name", machine.name);
  const id = placeRowId(index);
  if (b.id !== id) b.id = id;
  b.setAttribute("aria-selected", index === active ? "true" : "false");
  setText(b.querySelector(".place-name")!, p.name);
  const hint = starting === p.key ? "Starting…" : (p.hint ?? "");
  setText(b.querySelector(".place-hint bdi")!, hint);
  setHidden(b.querySelector<HTMLElement>(".place-hint")!, hint === "");
  b.title = p.path ?? (p.browse ? `Pick a folder on ${machine.name}` : `Your home folder on ${machine.name}`);
  b.disabled = starting !== undefined;
}

/**
 * A folder picker: back to what it was opened from, the folder's path to type into, the home
 * and the roots, its folders, and the button that does it there (`here`, its `action`): Open
 * terminal here in New terminal's menu, Send here in Send to….
 */
export function createFolderPicker(here = "Open terminal here", action = "new-terminal-here"): HTMLElement {
  const picker = el("div", "folder-picker");
  const head = el("div", "folder-head");
  const back = actionButton("folder-back", "‹", "folder-back");
  back.title = "Back to the places";
  back.setAttribute("aria-label", "Back");
  head.append(back, el("span", "folder-title"));
  const form = el("form", "folder-go");
  const input = el("input", "folder-path");
  input.type = "text";
  input.spellcheck = false;
  input.autocomplete = "off";
  input.setAttribute("aria-label", "Folder");
  const go = el("button", "folder-go-button", "Go");
  go.type = "submit";
  form.append(input, go);
  const list = el("div", "folder-list");
  list.setAttribute("aria-label", "Folders");
  picker.append(head, form, el("div", "folder-roots"), el("p", "folder-status"), list, actionButton("folder-here", here, action));
  return picker;
}

/** What a picker's head and its button say: the head's words, the button's, its hover for the folder shown, and whether it waits. */
export interface PickerWords {
  title: (name: string) => string;
  here: string;
  hereTitle: (path: string) => string;
  busy: boolean;
}

/** A row of the picker: a folder in the one shown, or `..`, its parent. */
interface FolderRow {
  key: string;
  name: string;
  path: string;
  up?: true;
}

export function renderFolderPicker(picker: HTMLElement, b: FolderBrowse | undefined, say: PickerWords): void {
  setHidden(picker, !b);
  if (!b) return;
  const listing = b.listing;
  setText(picker.querySelector(".folder-title")!, say.title(b.name));
  // The field follows the folder shown, not each keystroke: it is set when the folder changes.
  const input = picker.querySelector<HTMLInputElement>(".folder-path")!;
  const shown = listing?.path ?? "";
  if (input.dataset["shown"] !== shown) {
    input.dataset["shown"] = shown;
    input.value = shown;
    // the deepest folder in view, not the drive
    input.scrollLeft = input.scrollWidth;
  }
  const roots = listing ? [{ label: "Home", path: listing.home }, ...listing.roots.map((r) => ({ label: r, path: r }))] : [];
  reconcile(picker.querySelector<HTMLElement>(".folder-roots")!, roots, (r) => `${r.label} ${r.path}`, (r) => {
    const chip = actionButton("folder-root", r.label, "folder-open");
    chip.dataset["path"] = r.path;
    chip.title = r.path;
    return chip;
  }, (chip, r) => setData(chip, "current", String(listing?.path === r.path)));
  const status = picker.querySelector<HTMLElement>(".folder-status")!;
  const words = b.loading !== undefined ? "Loading…" : (b.error ?? (listing?.truncated ? `The first ${listing.folders.length} folders: type a path for the rest` : listing && listing.folders.length === 0 ? "No folders in here" : ""));
  setText(status, words);
  setHidden(status, words === "");
  setData(status, "error", String(b.loading === undefined && b.error !== undefined));
  const rows: FolderRow[] = listing ? [...(listing.parent !== undefined ? [{ key: "..", name: "..", path: listing.parent, up: true as const }] : []), ...listing.folders.map((f) => ({ key: f.path, name: f.name, path: f.path }))] : [];
  reconcile(picker.querySelector<HTMLElement>(".folder-list")!, rows, (r) => r.key, createFolderRow, (n, r) => updateFolderRow(n as HTMLButtonElement, r));
  const here = picker.querySelector<HTMLButtonElement>(".folder-here")!;
  setText(here, say.here);
  here.disabled = !listing || b.loading !== undefined || say.busy;
  here.title = listing ? say.hereTitle(listing.path) : "";
}

function createFolderRow(): HTMLElement {
  const row = actionButton("folder-row", "", "folder-open");
  row.append(el("span", "folder-mark"), el("span", "folder-name"));
  return row;
}

function updateFolderRow(row: HTMLButtonElement, r: FolderRow): void {
  setData(row, "path", r.path);
  setData(row, "up", String(r.up === true));
  setText(row.querySelector(".folder-name")!, r.name);
  row.title = r.up ? `Up to ${r.path}` : r.path;
}

/** A workspace's path as a hover title on the chips that name it. */
function workspaceTitle(w: Workspace | undefined): string {
  return w?.path ?? "";
}

// --- session panes -----------------------------------------------------------------------

function createPane(): HTMLElement {
  const root = el("article", "session");
  // Folded to one line until opened: the status dot, what the session is doing, Timeline | Terminal.
  const head = el("header", "session-head");
  const fold = actionButton("fold session-fold", "", "session-fold");
  fold.setAttribute("aria-label", "Session details");
  const chip = el("button", "chip");
  chip.type = "button";
  chip.dataset["action"] = "focus";
  chip.append(el("span", "dot"), el("span", "chip-harness"), el("span", "chip-profile"));
  // The tether command the chip copied, on a line of its own under the head while it is fresh.
  const copied = el("p", "session-copied");
  copied.setAttribute("role", "status");
  copied.append(el("span", "session-copied-words"), el("code", "session-copied-command"));
  // Timeline | Terminal, when the session runs in a terminal the node holds, | Messages, where the node keeps them.
  const modes = el("div", "pane-mode");
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "Show");
  for (const [mode, label, title] of [
    ["timeline", "Timeline", "Show what the session said and did"],
    ["terminal", "Terminal", "Show the terminal it runs in"],
    ["messages", "Messages", "Show its messages with other agents"],
  ] as const) {
    const b = el("button", `pane-mode-${mode}`, label);
    b.type = "button";
    b.title = title;
    b.dataset["action"] = "pane-mode";
    b.dataset["mode"] = mode;
    if (mode === "messages") b.append(createModeCount());
    modes.append(b);
  }
  // ⓧ, Kill session, at the far end: a second press confirms it, since a session's process does not come back.
  const kill = el("div", "session-kill");
  const killStart = actionButton("session-kill-start", "", "session-kill");
  killStart.append(killIcon());
  kill.append(
    killStart,
    el("span", "session-kill-ask", "Kill this session?"),
    actionButton("session-kill-confirm", "Kill", "session-kill-confirm"),
    actionButton("session-kill-cancel", "Cancel", "session-kill-cancel"),
  );
  // Connect: this session's terminal joined to another person's, by a code made or used here.
  const connect = actionButton("session-connect-start", "", "session-connect");
  connect.append(el("span", "session-connect-glyph", "⇄"), el("span", "session-connect-word", "Connect"));
  connect.setAttribute("aria-label", "Connect this agent to a teammate's agent, or to someone else's with a code");
  connect.title = "Connect this agent to a teammate's agent, or to someone else's with a code";
  const actions = el("div", "session-actions");
  // On the line: Timeline | Terminal | Messages, ⚙ and ⓧ. In ⚙'s menu: the profile, model and
  // effort, the text size (folded, the terminal's own − scale + and Fit come into its slot,
  // `TerminalView.dock`), then Pin; Track, the tracker following what the user asks this session;
  // Web, its web tabs beside its pane, where the desktop app opens them; Connect; and Lead, this
  // session a leader of the user's others, speaking to them as the user.
  const web = actionButton("session-web", "Web", "session-web");
  web.title = "Show this agent's web tabs beside it, or open one: its Playwright drives them";
  const menu = createHeadMenu([chatScaleControl(), el("span", "session-term-slot")], [createPinControl(), createTrackToggle(), web, connect, createLeadControl()]);
  actions.append(modes, menu, kill);
  // The other people's agents this session is joined to, when it is: a press opens its Connect panel.
  const links = actionButton("session-links", "", "session-connect-show");
  // Beside them, what it leads while it leads, and the leaders that speak to it.
  head.append(fold, chip, links, createLeaderChip(), createLedChip(), el("span", "session-intent"), el("span", "session-workspace"), el("span", "session-cwd"), el("span", "session-stats"), actions, copied, createClosedBar(), createSessionFocus(), createHeadConnect(), createTrackStrip(), createNotesStrip());
  const body = el("div", "session-body");
  const earlier = el("button", "earlier", "Load history");
  earlier.type = "button";
  earlier.dataset["action"] = "earlier";
  // Shown far back (a note opened there): newer messages come as the user scrolls down, or Jump to latest.
  const later = el("div", "window-bar");
  later.hidden = true;
  later.append(el("span", "window-bar-words"), actionButton("window-latest", "Jump to latest", "window-latest"));
  body.append(earlier, el("ol", "timeline"), later, createWorking());
  root.append(head, body, createTalkPane());
  return root;
}

function updatePane(node: HTMLElement, card: SessionCard, state: ViewState, ui: UiState): void {
  const s = card.session;
  setData(node, "session", s.id);
  setData(node, "status", s.status);
  setHidden(node, ui.selected !== s.id);
  const open = ui.headOpen === true;
  const head = node.querySelector<HTMLElement>(".session-head")!;
  setData(head, "open", String(open));
  setData(head, "kill", ui.kill?.session === s.id ? ui.kill.phase : "");
  const fold = node.querySelector<HTMLButtonElement>(".session-fold")!;
  fold.setAttribute("aria-expanded", String(open));
  fold.title = open ? "Fold the session's details away" : "Show the session's details";
  const terminal = sessionTerminal(state, s);
  const talk = state.talkOn === true;
  const mode = paneMode(tabChoice(ui.modes.get(s.id), ui.view), terminal !== undefined, talk);
  setData(node, "mode", mode);
  const modes = node.querySelector<HTMLElement>(".pane-mode")!;
  setHidden(modes, terminal === undefined && !talk);
  for (const b of Array.from(modes.querySelectorAll<HTMLButtonElement>("button"))) {
    setData(b, "session", s.id);
    b.setAttribute("aria-pressed", b.dataset["mode"] === mode ? "true" : "false");
  }
  setHidden(modes.querySelector<HTMLElement>(".pane-mode-terminal")!, terminal === undefined);
  // The conversation's text size, where its timeline shows (a terminal has its own control); its zoom is the pane's.
  node.style.setProperty("--chat-zoom", String(ui.chatScale / 100));
  const scale = node.querySelector<HTMLElement>(".chat-scale")!;
  setHidden(scale, mode !== "timeline");
  showChatScale(scale, ui.chatScale);
  const messages = modes.querySelector<HTMLElement>(".pane-mode-messages")!;
  setHidden(messages, !talk);
  if (talk) updateModeCount(messages, state, s.id);
  // Its messages are drawn while they show alone: every session has a pane, one shows.
  if (mode === "messages" && ui.selected === s.id) renderTalkPane(node.querySelector<HTMLElement>(".talk-pane")!, s.id, state, ui);
  const web = node.querySelector<HTMLButtonElement>(".session-web")!;
  setHidden(web, !state.hostWebTabs || s.node !== state.node);
  setData(web, "session", s.id);
  const webCount = sessionTabs(ui.web, s.id).length;
  setText(web, webCount > 0 ? `Web ${webCount}` : "Web");
  web.setAttribute("aria-pressed", webShown(ui.web, s.id) ? "true" : "false");
  updateKill(node.querySelector<HTMLElement>(".session-kill")!, s, state, ui);
  updatePinControl(node.querySelector<HTMLElement>(".head-menu .pin-control")!, s, state, ui);
  updateHeadMenu(node.querySelector<HTMLElement>(".head-menu-control")!, s, state, ui);
  updateClosedBar(node.querySelector<HTMLElement>(".pin-closed")!, s, state, ui);
  updateSessionFocus(node.querySelector<HTMLElement>(".session-focus")!, s, state, ui);
  updateHeadConnect(node, s, state, ui);
  const linked = sessionLinks(state, s.id);
  const links = node.querySelector<HTMLButtonElement>(".session-links")!;
  setHidden(links, linked.length === 0 || !headConnectOffered(state, s));
  setData(links, "session", s.id);
  setText(links, linked.length === 0 ? "" : `⇄ ${linked[0]}${linked.length > 1 ? ` +${linked.length - 1}` : ""}`);
  links.title = linked.length === 0 ? "" : `Connected to ${linked.join(", ")}: their agents and this one may message each other. Open Connect`;
  updateLeadChips(head, s, state);
  updateLeadControl(node.querySelector<HTMLElement>(".head-menu .lead-control")!, s.id, state, ui);
  updateTrackToggle(node.querySelector<HTMLButtonElement>(".tracked-toggle")!, s.id, state);
  // Show in chat goes to an answer however far back it is (`showAt`): offered while the tab is open.
  updateTrackStrip(node.querySelector<HTMLElement>(".tracked")!, s.id, state, ui, () => card.open);
  updateNotesStrip(node.querySelector<HTMLElement>(".notes-strip")!, s.id, state, ui);
  const chip = node.querySelector<HTMLElement>(".chip")!;
  setData(chip, "session", s.id);
  // The window the session runs in, raised; a session in tether that no window shows, or a
  // background job, which has none, gets the tether command that opens one copied instead.
  const copies = s.native.terminal !== undefined || s.native.job !== undefined;
  const word = copies ? "raise its terminal window, or copy the tether command that opens one" : "raise its terminal window";
  chip.setAttribute("aria-label", `${s.harness}, ${statusWord(s)}; ${word}`);
  chip.title = copies ? "Raise its terminal window, or copy the tether command that opens one" : "Raise its terminal window";
  const copied = node.querySelector<HTMLElement>(".session-copied")!;
  const c = ui.attachCopied?.session === s.id ? ui.attachCopied : undefined;
  setHidden(copied, c === undefined);
  if (c) {
    setData(copied, "ok", c.ok ? "1" : "0");
    setText(copied.querySelector(".session-copied-words")!, c.ok ? "Tether command copied: paste it in a terminal to open this session" : "Copy this tether command and run it in a terminal to open this session");
    setText(copied.querySelector(".session-copied-command")!, c.command);
  }
  setText(chip.querySelector(".chip-harness")!, s.harness);
  setText(chip.querySelector(".chip-profile")!, profileName(state, s));
  const dot = chip.querySelector<HTMLElement>(".dot")!;
  setData(dot, "status", dotStatus(s));
  dot.title = statusWord(s);
  setText(node.querySelector(".session-intent")!, s.intent ?? s.title ?? "");
  const ws = workspaceName(state, s);
  const wsEl = node.querySelector<HTMLElement>(".session-workspace")!;
  setText(wsEl, ws ?? "");
  setHidden(wsEl, ws === undefined);
  wsEl.title = workspaceTitle(s.workspace ? state.workspaces.get(s.workspace) : undefined);
  setText(node.querySelector(".session-cwd")!, s.cwd);
  const stats = node.querySelector<HTMLElement>(".session-stats")!;
  const st = s.stats;
  setText(stats, st ? `${st.turns} turn${st.turns === 1 ? "" : "s"}, ${countWords(st.tokens.in)} in, ${countWords(st.tokens.out)} out` : "");
  setHidden(stats, !st);

  const earlier = node.querySelector<HTMLButtonElement>(".earlier")!;
  const button = earlierButton(state, card);
  setData(earlier, "session", s.id);
  setHidden(earlier, button === undefined);
  if (button) {
    earlier.disabled = button.disabled;
    setText(earlier, button.label);
  }

  const timeline = node.querySelector<HTMLElement>(".timeline")!;
  const cardKey = `session:${s.id}`;
  const posts = timelinePosts(selectTimeline(state, card), { ...(card.session.subagents ? { subagents: card.session.subagents } : {}) });
  shownPosts.set(s.id, posts);
  reconcile(timeline, posts, (p) => p.key, createTimelinePost, (li, post) => updateTimelinePost(li, post, s, cardKey, ui, state));
  setData(node, "window", card.window ? "1" : "");
  const later = node.querySelector<HTMLElement>(".window-bar")!;
  setHidden(later, !card.window || card.window.opening);
  if (card.window) {
    setText(later.querySelector(".window-bar-words")!, card.window.loading ? "Loading newer messages…" : "Newer messages");
    setData(later.querySelector<HTMLElement>(".window-latest")!, "session", s.id);
    later.querySelector<HTMLElement>(".window-latest")!.title = "Show the session's newest messages";
  }
  updateWorking(node.querySelector<HTMLElement>(".tl-working")!, s, posts);
}

/**
 * The Connect panel, on a line of its own under a session's header: Invite someone | Enter a
 * code, the one form, then the code to copy with the time it holds, or who it connected to.
 */
function createHeadConnect(): HTMLElement {
  const panel = el("div", "session-connect");
  const top = el("div", "session-connect-top");
  const tabs = el("div", "session-connect-tabs");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Connect");
  for (const [mode, label] of [
    ["invite", "Invite someone"],
    ["accept", "Enter a code"],
  ] as const) {
    const b = actionButton(`session-connect-tab session-connect-tab-${mode}`, label, "session-connect-mode");
    b.dataset["mode"] = mode;
    tabs.append(b);
  }
  const close = actionButton("session-connect-close", "×", "session-connect-close");
  close.setAttribute("aria-label", "Close");
  close.title = "Close";
  top.append(el("h3", "session-connect-title", "Connect this agent"), close);

  const invite = el("form", "session-connect-form session-connect-invite");
  const login = el("input", "session-connect-for");
  login.name = "for";
  login.placeholder = "only for this GitHub login (optional)";
  login.setAttribute("aria-label", "Only for this GitHub login");
  login.autocomplete = "off";
  login.spellcheck = false;
  const make = el("button", "session-connect-submit", "Make the code");
  make.type = "submit";
  invite.append(login, make);

  const accept = el("form", "session-connect-form session-connect-accept");
  const code = el("textarea", "session-connect-code-input");
  code.name = "code";
  code.rows = 2;
  code.spellcheck = false;
  code.placeholder = "their code: cophyla-connect:…";
  code.setAttribute("aria-label", "Their code");
  const go = el("button", "session-connect-submit", "Connect");
  go.type = "submit";
  accept.append(code, go);

  const issued = el("div", "session-connect-code");
  const text = el("textarea", "invite-text");
  text.readOnly = true;
  text.rows = 2;
  text.spellcheck = false;
  text.setAttribute("aria-label", "The code");
  const buttons = el("div", "invite-buttons");
  buttons.append(actionButton("invite-copy", "Copy", "connection-code-copy"), actionButton("invite-done", "Done", "session-connect-close"));
  issued.append(el("p", "invite-hint"), text, el("p", "invite-left"), buttons);

  const done = el("div", "session-connect-done");
  done.append(el("p", "session-connect-done-words"), actionButton("invite-done", "Done", "session-connect-close"));

  const error = el("p", "session-connect-error");
  error.setAttribute("role", "alert");
  // Someone else: a person who is not a teammate, by a code; folded to its heading while the user has a teammate.
  const others = el("section", "connect-section connect-else");
  const toggle = actionButton("connect-else-toggle", "", "connect-else");
  toggle.append(el("span", "connect-else-mark"), el("span", "connect-else-label", "Someone else"), el("span", "connect-else-hint", "not a teammate: make a code for them, or enter theirs"));
  const body = el("div", "connect-else-body");
  body.append(tabs, el("p", "session-connect-why"), invite, accept, error, el("p", "session-connect-note"), issued, done);
  others.append(toggle, body);
  panel.append(top, createConnectConnected(), createConnectTeam(), others);
  return panel;
}

function updateHeadConnect(node: HTMLElement, s: Session, state: ViewState, ui: UiState): void {
  const offered = headConnectOffered(state, s);
  const start = node.querySelector<HTMLButtonElement>(".session-connect-start")!;
  setHidden(start, !offered);
  setData(start, "session", s.id);
  const open = offered && ui.headConnect?.session === s.id ? ui.headConnect : undefined;
  start.setAttribute("aria-expanded", String(open !== undefined));
  start.disabled = !state.connected;
  const panel = node.querySelector<HTMLElement>(".session-connect")!;
  setHidden(panel, open === undefined);
  if (!open) return;
  const v = headConnectView(state, s, open, Date.now());
  setData(panel, "kind", v.kind);
  for (const b of Array.from(panel.querySelectorAll<HTMLElement>(".session-connect-top button, .connect-else button, .connect-else form"))) setData(b, "session", s.id);
  // What it is joined to, and the teammates, above; Someone else under them, folded while there are teammates.
  updateConnectConnected(panel.querySelector<HTMLElement>(".connect-connected")!, s, state, ui);
  updateConnectTeam(panel.querySelector<HTMLElement>(".connect-teammates")!, s, state, ui);
  const folded = connectElseFolded(state, open);
  const toggle = panel.querySelector<HTMLButtonElement>(".connect-else-toggle")!;
  toggle.setAttribute("aria-expanded", String(!folded));
  setText(toggle.querySelector(".connect-else-mark")!, folded ? "▸" : "▾");
  setData(panel.querySelector<HTMLElement>(".connect-else")!, "folded", String(folded));
  setHidden(panel.querySelector<HTMLElement>(".connect-else-body")!, folded);
  const tabs = panel.querySelector<HTMLElement>(".session-connect-tabs")!;
  setHidden(tabs, v.kind !== "form");
  for (const b of Array.from(tabs.querySelectorAll<HTMLButtonElement>("button"))) b.setAttribute("aria-pressed", String(b.dataset["mode"] === open.mode));
  const why = panel.querySelector<HTMLElement>(".session-connect-why")!;
  setText(why, v.kind === "blocked" ? v.why : "");
  setHidden(why, v.kind !== "blocked");
  const busy = !state.connected || ui.connectionBusy === true;
  for (const mode of ["invite", "accept"] as const) {
    const form = panel.querySelector<HTMLFormElement>(`.session-connect-${mode}`)!;
    setHidden(form, v.kind !== "form" || v.mode !== mode);
    for (const b of Array.from(form.querySelectorAll<HTMLButtonElement>("button"))) b.disabled = busy;
  }
  const error = panel.querySelector<HTMLElement>(".session-connect-error")!;
  setText(error, v.kind === "form" ? (v.error ?? "") : "");
  setHidden(error, v.kind !== "form" || v.error === undefined);
  const note = panel.querySelector<HTMLElement>(".session-connect-note")!;
  setText(note, v.kind === "form" ? v.note : "");
  setHidden(note, v.kind !== "form");
  const issued = panel.querySelector<HTMLElement>(".session-connect-code")!;
  setHidden(issued, v.kind !== "code");
  if (v.kind === "code") {
    const text = issued.querySelector<HTMLTextAreaElement>(".invite-text")!;
    if (text.value !== v.code.code) text.value = v.code.code;
    setText(issued.querySelector(".invite-hint")!, `Give it to the other person${v.code.for ? ` (only ${v.code.for} may use it)` : ""}: they enter it in a session's Connect, or their agent uses it with accept_invite. It works once.`);
    const copied = ui.connectionCopied?.id === v.code.id ? ui.connectionCopied : undefined;
    setText(issued.querySelector(".invite-left")!, [v.expired ? "this code has run out" : `good for ${v.left}`, copied ? (copied.ok ? "copied" : "select the text and copy it") : ""].filter(Boolean).join(" · "));
    setData(issued, "expired", v.expired ? "1" : "0");
  }
  const done = panel.querySelector<HTMLElement>(".session-connect-done")!;
  setHidden(done, v.kind !== "connected");
  setText(done.querySelector(".session-connect-done-words")!, v.kind === "connected" ? `Connected to ${v.peer}: their agent and this one can message each other now, until the terminal closes or either of you ends it.` : "");
}

/** Kill session, or, once pressed, the question and its Kill and Cancel; Killing… until the session ends. */
function updateKill(block: HTMLElement, s: Session, state: ViewState, ui: UiState): void {
  const shown = stoppable(state, s);
  setHidden(block, !shown);
  if (!shown) return;
  const phase = ui.kill?.session === s.id ? ui.kill.phase : undefined;
  for (const b of Array.from(block.querySelectorAll<HTMLButtonElement>("button"))) setData(b, "session", s.id);
  const start = block.querySelector<HTMLButtonElement>(".session-kill-start")!;
  setHidden(start, phase !== undefined);
  start.disabled = !state.connected;
  const words = s.origin === "orchestrator" && s.native.terminal ? "Kill session: end it and the terminal it runs in" : "Kill session: end its process";
  if (start.title !== words) {
    start.title = words;
    start.setAttribute("aria-label", words);
  }
  setHidden(block.querySelector<HTMLElement>(".session-kill-ask")!, phase !== "asking");
  const confirm = block.querySelector<HTMLButtonElement>(".session-kill-confirm")!;
  setHidden(confirm, phase === undefined);
  setText(confirm, phase === "killing" ? "Killing…" : "Kill");
  confirm.disabled = !state.connected || phase === "killing";
  setHidden(block.querySelector<HTMLElement>(".session-kill-cancel")!, phase !== "asking");
}

function sendWord(state: PendingSend["state"]): string {
  switch (state) {
    case "queued":
      return "queued";
    case "held":
      return "held until the session is idle";
    case "delivered":
      return "delivered";
    case "withdrawn":
      return "withdrawn: the session never picked it up";
    case "unconfirmed":
      return "unconfirmed: the session ended first";
  }
}

// --- a session's timeline, card by card --------------------------------------------------------

/**
 * One card of a session's timeline, built for its kind (a post's key never changes kind): its
 * head, who and when, the agent's mark on the session's turns and another agent's messages;
 * then a turn's parts, or the words; under the user's, where the message stands.
 */
/** On a question of Claude's whose call is not in its log yet. */
export const ASK_UNWRITTEN = "Claude's message before this question may only be in its terminal until you answer.";

function createTimelinePost(post: TimelinePost): HTMLElement {
  if (post.kind === "note") return el("li", "tl-note");
  const li = el("li", "message tl-post");
  li.dataset["kind"] = post.kind;
  const head = el("header", "message-head");
  if (post.kind === "agent" || post.kind === "turn") {
    const icon = el("span", "agent-icon");
    icon.append(el("span", "agent-mark"));
    head.append(icon);
  }
  head.append(el("span", "message-who"), el("time", "message-time"));
  // A turn's words can be listened to, from its head.
  if (post.kind === "turn") head.append(createListen());
  // An ask is drawn as the terminal draws its dialog: its title, its detail, its options with the one chosen marked, and where it stands.
  if (post.kind === "ask") {
    li.append(head, el("p", "tl-ask-unwritten", ASK_UNWRITTEN), el("div", "tl-ask-title"), el("pre", "tl-ask-detail"), el("ol", "tl-ask-options"), el("p", "tl-receipt"));
    return li;
  }
  li.append(head, el("div", post.kind === "turn" ? "tl-parts" : "tl-text"));
  if (post.kind === "user") li.append(el("p", "tl-receipt"));
  return li;
}

function updateTimelinePost(li: HTMLElement, post: TimelinePost, s: Session, cardKey: string, ui: UiState, state: ViewState): void {
  if (post.kind === "note") {
    setText(li, post.text);
    li.title = post.call !== undefined ? `${clock(post.at)} · show its card` : clock(post.at);
    // A sub-agent's end goes to its card, up where it was started.
    if (post.call !== undefined) {
      li.dataset["action"] = "agent-show";
      li.dataset["call"] = post.call;
    }
    setData(li, "agent", post.call !== undefined ? "end" : "");
    return;
  }
  const time = li.querySelector<HTMLElement>(".message-time")!;
  setText(time, clock(post.at));
  time.setAttribute("datetime", new Date(post.at).toISOString());
  const who = li.querySelector<HTMLElement>(".message-who")!;
  const icon = li.querySelector<HTMLElement>(".agent-icon");
  switch (post.kind) {
    case "user": {
      setData(li, "role", "user");
      setText(who, "you");
      renderText(li.querySelector<HTMLElement>(".tl-text")!, post.text, false);
      // A leader's: who sent it as the user's words, after the crown. Else where it stands, while that is not plainly delivered.
      const receipt = li.querySelector<HTMLElement>(".tl-receipt")!;
      const words = post.lead ?? (post.receipt ? (post.receipt.asPeer && post.receipt.state === "delivered" ? "delivered, as another agent's message" : sendWord(post.receipt.state)) : "");
      setText(receipt, words);
      setHidden(receipt, words === "");
      setData(li, "lead", String(post.lead !== undefined));
      return;
    }
    case "agent":
      setData(icon!, "harness", post.harness ?? "terminal");
      setData(icon!, "tone", "active");
      setText(who, post.who);
      renderText(li.querySelector<HTMLElement>(".tl-text")!, post.text, true);
      return;
    case "ask": {
      const { label, text } = askEventText(post.payload as Record<string, unknown>, post.ask);
      setText(who, label);
      const title = li.querySelector<HTMLElement>(".tl-ask-title")!;
      const detail = li.querySelector<HTMLElement>(".tl-ask-detail")!;
      const options = li.querySelector<HTMLElement>(".tl-ask-options")!;
      const receipt = li.querySelector<HTMLElement>(".tl-receipt")!;
      const ask = post.ask;
      // Open, and its call not in the log yet: what Claude wrote before it is in its terminal alone.
      setHidden(li.querySelector<HTMLElement>(".tl-ask-unwritten")!, post.unwritten !== true || ask?.status !== "open");
      // Without the ask itself (its record is gone), the event's words alone.
      if (ask === undefined) {
        setText(title, text);
        setHidden(detail, true);
        setHidden(options, true);
        setHidden(receipt, true);
        return;
      }
      setData(li, "status", ask.status);
      setData(li, "type", ask.type);
      setLinkedText(title, ask.title);
      setLinkedText(detail, ask.detail ?? "");
      setHidden(detail, !ask.detail);
      // Open, its options are the card's to press, above the send box; settled, they are what was picked.
      setHidden(options, ask.options.length === 0 || ask.status === "open");
      reconcile(options, ask.options, (o) => o.id, createAskOption, (n, o) => updateAskOption(n, o, ask));
      const words = askWords(ask);
      setText(receipt, words);
      setHidden(receipt, words === "");
      return;
    }
    case "turn":
      setData(icon!, "harness", s.harness);
      setData(icon!, "tone", "active");
      setText(who, HARNESS_NAMES[s.harness] ?? s.harness);
      reconcile(li.querySelector<HTMLElement>(".tl-parts")!, post.parts, (p) => p.key, createTurnPart, (n, p) => updateTurnPart(n, p, cardKey, ui, s, state));
      updateListen(li.querySelector<HTMLButtonElement>(".message-head > .listen")!, `${s.id}/${post.key}`, turnText(post), state, ui);
      return;
  }
}

/** What a turn wrote, as markdown; or the tools it called one after another, folded to a line as a chat reply's steps are. */
function createTurnPart(part: TurnPart): HTMLElement {
  if (part.kind === "text") return el("div", "tl-text");
  if (part.kind === "agent") return createAgentCard();
  if (part.kind === "notify") return createNotifyCard();
  if (part.kind === "voice") return createVoiceCard();
  if (part.kind === "agents") {
    const root = el("section", "tl-agents");
    const head = el("div", "tl-agents-head");
    head.append(el("span", "tl-agents-mark"), el("span", "tl-agents-words"));
    root.append(head, el("div", "tl-agents-list"));
    return root;
  }
  const root = el("details", "message-steps tl-steps");
  const summary = el("summary");
  summary.append(el("span", "steps-count"), el("span", "steps-line"));
  root.append(summary, el("ol", "steps-list"));
  return root;
}

function updateTurnPart(node: HTMLElement, part: TurnPart, cardKey: string, ui: UiState, s: Session, state: ViewState): void {
  if (part.kind === "text") {
    renderText(node, part.text, true);
    return;
  }
  if (part.kind === "notify") {
    updateNotifyCard(node, part.step, part.seq, s.id, state, ui);
    return;
  }
  if (part.kind === "voice") {
    updateVoiceCard(node, part.step, `${s.id}/${part.key}`, state, ui);
    return;
  }
  if (part.kind === "agent") {
    updateAgentCard(node, part.step, cardKey, ui, s);
    return;
  }
  if (part.kind === "agents") {
    // Started together: one line over them all, how many and how many are still at it, then each one's card.
    const working = part.steps.some((st) => {
      const state = agentState(st);
      return state === "running" || state === "waiting";
    });
    setData(node, "status", working ? "running" : "done");
    setText(node.querySelector(".tl-agents-mark")!, working ? "●" : "✓");
    setText(node.querySelector(".tl-agents-words")!, agentsGroupWords(part.steps));
    reconcile(node.querySelector<HTMLElement>(".tl-agents-list")!, part.steps, (st) => st.key, createAgentCard, (n, st) => updateAgentCard(n, st, cardKey, ui, s));
    return;
  }
  const n = part.steps.length;
  // Folded, the line still says what goes on in the background.
  const going = part.steps.filter((s) => s.run?.state === "running").length;
  setText(node.querySelector(".steps-count")!, `${n === 1 ? "1 step" : `${n} steps`}${going > 0 ? ` · ${going} in the background` : ""}`);
  setText(node.querySelector(".steps-line")!, part.steps.map(stepWords).join(" · "));
  reconcile(node.querySelector<HTMLElement>(".steps-list")!, part.steps, (st) => st.key, createTimelineStep, (li, st) => updateTimelineStep(li, st, `${cardKey}/${st.key}`, ui));
}

/**
 * A sub-agent a turn started: its type and what it was asked to do, how far it has got (its steps,
 * how long, its model) and where it stands at the head, and while it works the step it is on under
 * it; open, the report it came back with, written out, and the prompt it was given, folded.
 */
function createAgentCard(): HTMLElement {
  const root = el("details", "tl-agent");
  const summary = el("summary", "tl-agent-head");
  const doing = el("span", "tl-agent-doing");
  doing.append(el("span", "tl-agent-doing-mark", "›"), el("span", "tl-agent-doing-text"));
  summary.append(el("span", "tl-agent-mark"), el("span", "tl-agent-type"), el("span", "tl-agent-what"), el("span", "tl-agent-facts"), el("span", "tl-agent-status"), doing);
  const report = el("section", "tl-agent-section tl-agent-report");
  report.append(el("div", "tl-agent-label", "Report"), el("div", "tl-agent-result"));
  const work = el("details", "tl-agent-section tl-agent-work");
  work.append(el("summary", "tl-agent-label tl-agent-work-head"), el("ol", "steps-list tl-agent-steps"));
  const prompt = el("details", "tl-agent-section tl-agent-brief");
  const promptHead = el("summary", "tl-agent-label", "Prompt");
  prompt.append(promptHead, el("pre", "tl-agent-prompt"));
  root.append(summary, report, work, prompt);
  return root;
}

/** Where a sub-agent stands, in a word on its card's head, and its mark. */
const AGENT_WORD: Record<AgentRun["state"], string> = { running: "working", done: "done", failed: "failed", stopped: "stopped", waiting: "waiting on its own work" };
const AGENT_MARK: Record<AgentRun["state"], string> = { running: "●", done: "✓", failed: "✕", stopped: "■", waiting: "◐" };

function updateAgentCard(node: HTMLElement, step: TimelineStep, cardKey: string, ui: UiState, s: Session): void {
  const sub = subagentOf(step);
  if (sub === undefined) return;
  // What it did, step by step, folded: each one opens as the session's own steps do.
  const work = node.querySelector<HTMLElement>(".tl-agent-work")!;
  const own = step.steps ?? [];
  setText(work.querySelector(".tl-agent-work-head")!, own.length === 1 ? "1 step it took" : `${own.length} steps it took`);
  setHidden(work, own.length === 0);
  reconcile(work.querySelector<HTMLElement>(".tl-agent-steps")!, own, (st) => st.key, createTimelineStep, (li, st) => updateTimelineStep(li, st, `${cardKey}/${step.key}/${st.key}`, ui));
  const status = agentState(step);
  setData(node, "status", status);
  setData(node, "call", step.id ?? "");
  setText(node.querySelector(".tl-agent-mark")!, AGENT_MARK[status]);
  // What kind of agent it is: its model (as it ran, else as asked), its type, its name.
  const kind = agentKind({ ...sub, model: step.progress?.model ?? sub.model });
  const typeNode = node.querySelector<HTMLElement>(".tl-agent-type")!;
  setText(typeNode, kind);
  typeNode.title = [sub.name, sub.type, step.progress?.model ?? sub.model].filter(Boolean).join(" · ");
  setText(node.querySelector(".tl-agent-what")!, sub.description);
  const { facts, doing } = agentFacts(step, Date.now(), s);
  const factsNode = node.querySelector<HTMLElement>(".tl-agent-facts")!;
  setText(factsNode, facts);
  setHidden(factsNode, facts === "");
  const word = node.querySelector<HTMLElement>(".tl-agent-status")!;
  setText(word, AGENT_WORD[status]);
  // The notice's words, while it stands as they say: resumed since, a sub-agent's old "finished" says nothing.
  word.title = step.run?.state === status ? (step.run.summary ?? "") : "";
  const doingNode = node.querySelector<HTMLElement>(".tl-agent-doing")!;
  setText(doingNode.querySelector(".tl-agent-doing-text")!, doing ?? "");
  setHidden(doingNode, doing === undefined);
  const brief = node.querySelector<HTMLElement>(".tl-agent-brief")!;
  setText(brief.querySelector(".tl-agent-prompt")!, sub.prompt);
  setHidden(brief, sub.prompt === "");
  // Its report: a background one's comes in its notice (its call's words are only the launch's receipt); one its call ran, less the call's own line.
  const value = step.run !== undefined ? step.run.report : step.result?.value;
  let text = value === undefined ? "" : typeof value === "string" ? value : pretty(value);
  if (step.run === undefined && /^[a-z_]+: /.test(text) && text.split("\n", 1)[0]!.endsWith(sub.description)) {
    const nl = text.indexOf("\n");
    text = nl < 0 ? "" : text.slice(nl + 1);
  }
  if (step.run === undefined && step.result?.truncated) text += "\n\n…";
  const report = node.querySelector<HTMLElement>(".tl-agent-report")!;
  const result = report.querySelector<HTMLElement>(".tl-agent-result")!;
  setData(result, "error", status === "failed" ? "true" : "false");
  if (text.trim() !== "") renderText(result, text.trim(), true);
  setHidden(report, text.trim() === "");
}

/** An ask's options as the terminal lists its choices: the one answered, marked; each one's description under it. */
function createAskOption(): HTMLElement {
  const li = el("li", "tl-ask-option");
  li.append(el("span", "tl-ask-mark"), el("span", "tl-ask-label"), el("span", "tl-ask-desc"));
  return li;
}

function updateAskOption(li: HTMLElement, option: Ask["options"][number], ask: Ask): void {
  const picked = ask.answer !== undefined && (ask.answer.option === option.id || ask.answer.options?.includes(option.id) === true);
  setData(li, "picked", picked ? "1" : "0");
  setText(li.querySelector(".tl-ask-mark")!, picked ? "✓" : "");
  setText(li.querySelector(".tl-ask-label")!, option.label);
  const desc = li.querySelector<HTMLElement>(".tl-ask-desc")!;
  setText(desc, option.description ?? "");
  setHidden(desc, !option.description);
}

/** Where an ask stands, in the words the terminal would use: waiting on whom, answered how, or why it closed. */
function askWords(ask: Ask): string {
  switch (ask.status) {
    case "open":
      return ask.answerableBy.length === 0 ? "Waiting: answer it in the terminal." : "Waiting for your answer.";
    case "answered":
      return ask.answer ? `Answered ${answerWords(ask, ask.answer)}` : "Answered.";
    case "expired":
      return "Expired unanswered.";
    case "cancelled":
      return "Closed: answered in the terminal or no longer needed.";
  }
}

/** A step: its mark (done, failed, or still running), the tool and what it was pointed at; pressed, what went in and what came back. */
function createTimelineStep(): HTMLElement {
  const li = el("li", "progress-step tl-step");
  const line = el("button", "tl-step-line");
  line.type = "button";
  line.dataset["action"] = "toggle";
  line.append(el("span", "progress-mark"), el("span", "progress-text"), el("span", "tl-step-run"));
  const body = el("div", "tl-step-body");
  body.append(el("div", "tl-step-diff"), el("pre", "tl-step-in"), el("pre", "tl-step-out"));
  li.append(line, body);
  return li;
}

/**
 * A step's line: its mark and words, and for a call sent to the background where it stands (still
 * going, or how it ended). Pressed, what went in, as one reads it (a command line, an edit's diff),
 * and what came back (a background call's report, once it has one).
 */
function updateTimelineStep(li: HTMLElement, step: TimelineStep, key: string, ui: UiState): void {
  const run = step.run;
  const status = run ? (run.state === "running" ? "running" : run.state === "failed" || run.state === "stopped" ? "failed" : "done") : step.result === undefined ? "running" : step.result.error ? "failed" : "done";
  setData(li, "status", status);
  setData(li, "background", run ? "true" : "false");
  setText(li.querySelector(".progress-mark")!, STEP_MARK[status]);
  setText(li.querySelector(".progress-text")!, stepWords(step));
  const runNode = li.querySelector<HTMLElement>(".tl-step-run")!;
  const words = run ? backgroundWords(run) : "";
  setText(runNode, words);
  setHidden(runNode, words === "");
  const line = li.querySelector<HTMLButtonElement>(".tl-step-line")!;
  const open = ui.expanded.has(key);
  setData(line, "target", key);
  line.setAttribute("aria-expanded", String(open));
  line.title = open ? "Hide what went in and what came back" : "Show what went in and what came back";
  const body = li.querySelector<HTMLElement>(".tl-step-body")!;
  setHidden(body, !open);
  const diffNode = li.querySelector<HTMLElement>(".tl-step-diff")!;
  const input = li.querySelector<HTMLElement>(".tl-step-in")!;
  const output = li.querySelector<HTMLElement>(".tl-step-out")!;
  const diff = open ? stepDiff(step) : undefined;
  drawDiff(diffNode, diff);
  setHidden(diffNode, diff === undefined);
  // An edit's diff says what went in; another call's input reads as a command line where it is one.
  const args = diff !== undefined || step.args === undefined ? "" : (stepInput(step) ?? pretty(step.args)) + (step.truncated ? "\n…" : "");
  const came = run?.report ?? (step.result === undefined ? undefined : step.result.value);
  const result = came === undefined ? "" : pretty(came) + (run?.report === undefined && step.result?.truncated ? "\n…" : "");
  setLinkedText(input, open ? args : "");
  setHidden(input, !open || args === "");
  setLinkedText(output, open ? result : "");
  setHidden(output, !open || result === "");
  setData(output, "error", String(status === "failed"));
}

/** The diff a dock draws, by its node: one drawn again only when it changed. */
const drawnDiffs = new WeakMap<HTMLElement, string>();

/** An edit's files as a diff: each file's path, then its lines, what went out and what came in marked and coloured. */
function drawDiff(node: HTMLElement, files: DiffFile[] | undefined): void {
  const sig = files === undefined ? "" : JSON.stringify(files);
  if (drawnDiffs.get(node) === sig) return;
  drawnDiffs.set(node, sig);
  node.replaceChildren();
  for (const f of files ?? []) {
    const file = el("div", "tl-diff-file");
    if (f.path) {
      const path = el("div", "tl-diff-path");
      setLinkedText(path, f.path);
      file.append(path);
    }
    const lines = el("pre", "tl-diff-lines");
    for (const l of f.lines) {
      const row = el("span", `tl-diff-line tl-diff-${l.kind}`);
      row.textContent = `${l.kind === "add" ? "+" : l.kind === "del" ? "-" : l.kind === "hunk" ? "" : " "}${l.kind === "hunk" ? "" : " "}${l.text}\n`;
      lines.append(row);
    }
    file.append(lines);
    node.append(file);
  }
}

/** Under the timeline while the session works: a pulse, and the step it is on when one is running. */
function createWorking(): HTMLElement {
  const root = el("div", "progress tl-working");
  root.setAttribute("role", "status");
  const now = el("div", "progress-now");
  now.append(el("span", "pulse"), el("span", "progress-text"));
  root.append(now);
  root.hidden = true;
  return root;
}

function updateWorking(node: HTMLElement, s: Session, posts: TimelinePost[]): void {
  setHidden(node, s.status !== "busy");
  if (s.status !== "busy") return;
  const last = posts.at(-1);
  const part = last?.kind === "turn" ? last.parts.at(-1) : undefined;
  const step = part?.kind === "steps" ? part.steps.at(-1) : undefined;
  // Nothing of its own going on, only its sub-agents' work: it waits on them, as Claude Code's spinner says.
  const agents = step && step.result === undefined ? 0 : workingAgents(posts, s, Date.now()).length;
  setText(node.querySelector(".progress-text")!, step && step.result === undefined ? `${stepWords(step)}…` : agents > 0 ? `Waiting for ${agents === 1 ? "1 agent" : `${agents} agents`} to finish` : "Working…");
}

// --- audit rows ------------------------------------------------------------------------------

function principalWord(e: AuditEntry, state: ViewState): string {
  const p = e.principal;
  switch (p.kind) {
    case "user":
      return state.client && p.client === state.client.id ? "you" : `a client (${p.client.replace(/^cli_/, "").slice(0, 6)})`;
    case "brain":
      return "the brain";
    case "node":
      return `node ${p.id.replace(/^node_/, "").slice(0, 6)}`;
    case "harness":
      return `session ${p.session.replace(/^sess_/, "").slice(0, 6)}`;
    case "system":
      return "cophylad";
  }
}

function createAudit(): HTMLElement {
  const root = el("div", "audit");
  const line = el("div", "audit-line");
  line.append(el("span", "audit-time"), el("span", "audit-who"), sessionChip("audit-session"), el("span", "audit-action"), el("span", "audit-target"), el("span", "audit-outcome"), el("span", "audit-duration"), el("button", "audit-toggle"));
  const toggle = line.querySelector<HTMLButtonElement>(".audit-toggle")!;
  toggle.type = "button";
  toggle.dataset["action"] = "toggle";
  root.append(line, el("pre", "audit-args"));
  return root;
}

function updateAudit(node: HTMLElement, entry: AuditEntry, state: ViewState, ui: UiState): void {
  setData(node, "audit", entry.id);
  setData(node, "decision", entry.decision);
  setData(node, "outcome", entry.outcome ?? "pending");
  setText(node.querySelector(".audit-time")!, clock(entry.at));
  const who = node.querySelector<HTMLElement>(".audit-who")!;
  setText(who, principalWord(entry, state));
  updateSessionChip(node.querySelector<HTMLElement>(".audit-session")!, who, entry.principal.kind === "harness" ? state.sessions.get(entry.principal.session) : undefined);
  setText(node.querySelector(".audit-action")!, entry.action);
  const target = node.querySelector<HTMLElement>(".audit-target")!;
  setText(target, entry.target ?? "");
  setHidden(target, entry.target === undefined);
  const outcome = entry.outcome ?? (entry.decision === "ask" ? "waiting for an answer" : "running");
  const decision = entry.decision === "allow" ? "" : `${entry.decision} → `;
  const summary = entry.result?.summary && entry.outcome === "error" ? `: ${firstLine(entry.result.summary, 80)}` : "";
  setText(node.querySelector(".audit-outcome")!, `${decision}${outcome}${summary}`);
  setText(node.querySelector(".audit-duration")!, entry.durationMs !== undefined ? `${entry.durationMs} ms` : "");
  const key = `audit:${entry.id}/args`;
  const open = ui.expanded.has(key);
  const args = pretty(entry.args);
  const toggle = node.querySelector<HTMLButtonElement>(".audit-toggle")!;
  const hasArgs = args !== "" && args !== "{}" && args !== "null";
  setHidden(toggle, !hasArgs);
  setData(toggle, "target", key);
  setText(toggle, open ? "Hide" : "Show");
  toggle.setAttribute("aria-expanded", open ? "true" : "false");
  const pre = node.querySelector<HTMLElement>(".audit-args")!;
  setText(pre, open ? args : "");
  setHidden(pre, !open);
}

// --- the conversation --------------------------------------------------------------------

function createThread(): HTMLElement {
  const root = el("div", "thread");
  const line = el("div", "thread-line");
  line.append(el("span", "thread-time"), el("span", "thread-topic"), el("span", "thread-workspace"));
  root.append(line);
  return root;
}

function updateThread(node: HTMLElement, thread: Thread, state: ViewState): void {
  setData(node, "thread", thread.id);
  setData(node, "open", thread.endedAt === undefined ? "1" : "0");
  setText(node.querySelector(".thread-time")!, clock(thread.startedAt));
  setText(node.querySelector(".thread-topic")!, thread.topic ?? "New thread");
  const w = thread.workspace ? state.workspaces.get(thread.workspace) : undefined;
  const wsEl = node.querySelector<HTMLElement>(".thread-workspace")!;
  setText(wsEl, w?.name ?? "");
  setHidden(wsEl, w === undefined);
  wsEl.title = workspaceTitle(w);
}

function createMessage(): HTMLElement {
  const root = el("article", "message");
  const head = el("header", "message-head");
  head.append(el("span", "message-who"), el("span", "message-time"), createListen());
  root.append(head, createSteps(), el("div", "message-body"));
  return root;
}

/** What a reply's turn did, folded to one line above its words: the count and the steps, opened for the list. */
function createSteps(): HTMLElement {
  const root = el("details", "message-steps");
  const summary = el("summary");
  summary.append(el("span", "steps-count"), el("span", "steps-line"));
  root.append(summary, el("ol", "steps-list"));
  root.hidden = true;
  return root;
}

function updateSteps(node: HTMLElement, steps: TurnStep[] | undefined): void {
  const root = node.querySelector<HTMLElement>(".message-steps")!;
  setHidden(root, !steps?.length);
  if (!steps?.length) return;
  setText(root.querySelector(".steps-count")!, steps.length === 1 ? "1 step" : `${steps.length} steps`);
  setText(root.querySelector(".steps-line")!, steps.map((s) => s.text).join(" · "));
  reconcile(
    root.querySelector<HTMLElement>(".steps-list")!,
    steps.map((step, i) => ({ step, i })),
    (s) => String(s.i),
    () => {
      const li = el("li", "progress-step");
      li.append(el("span", "progress-mark"), el("span", "progress-text"));
      return li;
    },
    (li, { step }) => {
      setData(li, "status", step.status);
      setText(li.querySelector(".progress-mark")!, STEP_MARK[step.status]);
      setText(li.querySelector(".progress-text")!, step.text);
    },
  );
}

const ROLE_WORD: Record<Message["role"], string> = { user: "you", orchestrator: "Cophyla", system: "system" };

function updateMessage(node: HTMLElement, message: Message, state: ViewState, ui: UiState): void {
  // A reply that streamed keeps its element under the same key: it stops being a stream here.
  if (node.classList.contains("streaming")) {
    node.classList.remove("streaming");
    node.querySelector(".message-head .pulse")?.remove();
  }
  setData(node, "message", message.id);
  setData(node, "role", message.role);
  setData(node, "source", message.source);
  setText(node.querySelector(".message-who")!, ROLE_WORD[message.role]);
  setText(node.querySelector(".message-time")!, clock(message.at));
  updateSteps(node, message.steps);
  renderBlocks(node.querySelector<HTMLElement>(".message-body")!, message.content, state, message.role !== "user");
  // A reply can be listened to; the user's own words not.
  updateListen(listenIn(node.querySelector<HTMLElement>(".message-head")!), `chat/${message.id}`, message.role === "orchestrator" ? messageText(message.content) : "", state, ui);
}

/** A reply while it streams: a message's element with a pulse for the time, so the final message can take it over. */
function createStreaming(): HTMLElement {
  const root = el("article", "message streaming");
  const head = el("header", "message-head");
  head.append(el("span", "message-who", "Cophyla"), el("span", "message-time"), el("span", "pulse"));
  root.append(head, createSteps(), el("div", "message-body"));
  return root;
}

function updateStreaming(node: HTMLElement, streaming: Streaming, state: ViewState): void {
  setData(node, "message", streaming.id);
  setData(node, "role", "orchestrator");
  updateSteps(node, streaming.steps);
  renderBlocks(node.querySelector<HTMLElement>(".message-body")!, streaming.blocks.filter((b) => b !== undefined), state, true);
}

/** This view's utterance as it is heard: a user message's element, faint, with a pulse for the time until the message itself lands. */
function createHeard(): HTMLElement {
  const root = el("article", "message heard");
  root.setAttribute("aria-live", "polite");
  const head = el("header", "message-head");
  head.append(el("span", "message-who", "you"), el("span", "message-time"), el("span", "pulse"));
  root.append(head, el("div", "message-body"));
  return root;
}

function updateHeard(node: HTMLElement, heard: HeardWords, state: ViewState): void {
  setData(node, "role", "user");
  setData(node, "source", "voice");
  setText(node.querySelector(".message-time")!, clock(heard.at));
  renderBlocks(node.querySelector<HTMLElement>(".message-body")!, [{ type: "text", text: heard.text }], state, false);
}

/** What the orchestrator is doing while its turn runs: why it woke when the user did not wake it, each step so far, and Thinking while a model call is out. */
function createProgress(): HTMLElement {
  const root = el("div", "progress");
  root.setAttribute("role", "status");
  root.setAttribute("aria-label", "What Cophyla is doing");
  const now = el("div", "progress-now");
  now.append(el("span", "pulse"), el("span", "progress-text", "Thinking…"));
  root.append(el("div", "progress-about"), el("ol", "progress-steps"), now);
  return root;
}

const STEP_MARK: Record<TurnStep["status"], string> = { running: "", done: "✓", failed: "✕" };

function updateProgress(node: HTMLElement, progress: TurnProgress): void {
  const about = node.querySelector<HTMLElement>(".progress-about")!;
  setText(about, progress.about ?? "");
  setHidden(about, progress.about === undefined);
  const steps = node.querySelector<HTMLElement>(".progress-steps")!;
  // Steps only ever grow within a turn, and change in place from running to done.
  reconcile(
    steps,
    progress.steps.map((step, i) => ({ step, i })),
    (s) => String(s.i),
    () => {
      const li = el("li", "progress-step");
      li.append(el("span", "progress-mark"), el("span", "progress-text"));
      return li;
    },
    (li, { step }) => {
      setData(li, "status", step.status);
      const mark = li.querySelector<HTMLElement>(".progress-mark")!;
      setText(mark, STEP_MARK[step.status]);
      mark.classList.toggle("pulse", step.status === "running");
      setText(li.querySelector(".progress-text")!, step.text);
    },
  );
  setHidden(steps, progress.steps.length === 0);
  setHidden(node.querySelector<HTMLElement>(".progress-now")!, !progress.thinking);
}

function createTask(): HTMLElement {
  const root = el("div", "task");
  root.append(el("span", "task-status"), el("span", "task-title"), el("span", "task-trigger"), el("span", "task-blocker"), sessionChip("task-session"), el("span", "task-workspace"), el("span", "task-actions"));
  return root;
}

const TASK_ACTION_LABEL: Record<TaskAction, string> = { pause: "pause", resume: "resume", complete: "done" };

function blockerWord(task: Task, state: ViewState): string {
  const b = task.blocker;
  if (!b) return "";
  switch (b.kind) {
    case "user":
      return "waiting on you";
    case "ask": {
      const ask = state.asks.get(b.ask);
      return ask ? `waiting on: ${ask.title}` : "waiting on a prompt";
    }
    case "task":
      return `after ${state.tasks.get(b.task)?.title ?? "another task"}`;
    case "session": {
      const card = state.sessions.get(b.session);
      const name = card ? (card.session.title ?? card.session.intent) : undefined;
      return card ? `with ${card.session.harness}${name ? `: ${name}` : ""}` : "with an agent";
    }
  }
}

function updateTask(node: HTMLElement, task: Task, state: ViewState): void {
  setData(node, "task", task.id);
  setData(node, "status", task.status);
  setData(node, "priority", task.priority);
  setText(node.querySelector(".task-status")!, task.status);
  setText(node.querySelector(".task-title")!, task.title);
  const blocker = node.querySelector<HTMLElement>(".task-blocker")!;
  const word = blockerWord(task, state);
  setText(blocker, word);
  // Waiting with an agent still at it: the agent's chip in the words' place.
  updateSessionChip(node.querySelector<HTMLElement>(".task-session")!, blocker, task.blocker?.kind === "session" ? state.sessions.get(task.blocker.session) : undefined);
  if (word === "") setHidden(blocker, true);
  const ws = task.workspace ? state.workspaces.get(task.workspace)?.name : undefined;
  const wsEl = node.querySelector<HTMLElement>(".task-workspace")!;
  setText(wsEl, ws ?? "");
  setHidden(wsEl, ws === undefined);
  const trigger = node.querySelector<HTMLElement>(".task-trigger")!;
  const when = triggerWords(task);
  setText(trigger, when);
  setHidden(trigger, when === "");
  const actions = node.querySelector<HTMLElement>(".task-actions")!;
  const wanted = taskActions(task, state.scopes);
  const have = [...actions.querySelectorAll<HTMLButtonElement>("button")].map((b) => b.dataset["action"]?.replace(/^task-/, ""));
  if (have.join(",") !== wanted.join(",")) {
    actions.replaceChildren(
      ...wanted.map((action) => {
        const button = el("button", "task-action", TASK_ACTION_LABEL[action]) as HTMLButtonElement;
        button.type = "button";
        button.dataset["action"] = `task-${action}`;
        button.dataset["task"] = task.id;
        return button;
      }),
    );
  }
  setHidden(actions, wanted.length === 0);
}

// --- the stream ------------------------------------------------------------------------------

function createItem(item: StreamItem): HTMLElement {
  switch (item.kind) {
    case "ask":
      return createAsk();
    case "audit":
      return createAudit();
    case "thread":
      return createThread();
    case "message":
      return createMessage();
    case "streaming":
      return createStreaming();
    case "progress":
      return createProgress();
    case "heard":
      return createHeard();
    case "task":
      return createTask();
  }
}

function updateItem(node: HTMLElement, item: StreamItem, state: ViewState, ui: UiState): void {
  switch (item.kind) {
    case "ask":
      return updateAsk(node, item.ask, state);
    case "audit":
      return updateAudit(node, item.entry, state, ui);
    case "thread":
      return updateThread(node, item.thread, state);
    case "message":
      return updateMessage(node, item.message, state, ui);
    case "streaming":
      return updateStreaming(node, item.streaming, state);
    case "progress":
      return updateProgress(node, item.progress);
    case "heard":
      return updateHeard(node, item.heard, state);
    case "task":
      return updateTask(node, item.task, state);
  }
}

/**
 * The row an item shows, which the model replaces whole when it changes; none for what streams
 * into its object in place (a reply's words) or is short-lived (the turn's progress, the words
 * heard), which is drawn every time.
 */
function rowOf(item: StreamItem): object | undefined {
  switch (item.kind) {
    case "ask":
      return item.ask;
    case "audit":
      return item.entry;
    case "thread":
      return item.thread;
    case "message":
      return item.message;
    case "task":
      return item.task;
    case "streaming":
    case "progress":
    case "heard":
      return undefined;
  }
}

/** Each chat item's element and the row it was last drawn from. */
const drawnRows = new WeakMap<HTMLElement, object>();

/**
 * Draws a chat item: with `own`, an element already drawn from the same row is left as it is,
 * since nothing else it shows changed; with `all`, every one is drawn again.
 */
function drawItem(node: HTMLElement, item: StreamItem, state: ViewState, ui: UiState, chat: ChatDraw): void {
  const row = rowOf(item);
  if (chat === "own" && row !== undefined && drawnRows.get(node) === row) return;
  updateItem(node, item, state, ui);
  if (row !== undefined) drawnRows.set(node, row);
  else drawnRows.delete(node);
}

function ensureEmpty(stream: HTMLElement, state: ViewState): void {
  let empty = stream.querySelector<HTMLElement>(".empty");
  const show = state.audit.size === 0 && state.messages.size === 0 && state.streaming.size === 0 && state.tasks.size === 0 && heardText(state) === "";
  if (show && !empty) {
    empty = el("p", "empty");
    stream.prepend(empty);
  }
  if (empty) {
    setHidden(empty, !show);
    setText(empty, state.connected ? "Nothing yet. Ask about the work below." : "Waiting for cophylad.");
  }
}

/** The button at the top of the chat: Load history on a phone before anything is loaded, then Earlier; its action follows. */
function ensureEarlier(stream: HTMLElement, state: ViewState): void {
  let earlier = stream.querySelector<HTMLButtonElement>(".threads-earlier");
  if (!earlier) {
    earlier = el("button", "threads-earlier", "Earlier");
    earlier.type = "button";
    earlier.dataset["action"] = "threads-earlier";
    stream.prepend(earlier);
  }
  const button = chatButton(state);
  setHidden(earlier, button === undefined);
  if (!button) return;
  setData(earlier, "action", button.action);
  earlier.disabled = button.disabled;
  setText(earlier, button.label);
}

/** Lines drawn in the button's own colour. */
export function lineIcon(viewBox: string, paths: string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
  }
  return svg;
}

/** A shell's prompt with a plus at its corner: New terminal's +. */
const newTerminalIcon = (): SVGSVGElement => lineIcon("0 0 24 24", ["M3.5 9l4 3.5-4 3.5", "M10.5 16.5h5.5", "M18 3v6.5M14.75 6.25h6.5"]);

/** The point under a split button's arrow that opens its menu. */
const chevronIcon = (): SVGSVGElement => lineIcon("0 0 12 12", ["M3 4.75l3 3 3-3"]);

/** A microphone, drawn in the button's own colour. */
function micIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const body = document.createElementNS(SVG_NS, "rect");
  for (const [k, v] of Object.entries({ x: "9", y: "3", width: "6", height: "11", rx: "3" })) body.setAttribute(k, v);
  const cup = document.createElementNS(SVG_NS, "path");
  cup.setAttribute("d", "M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7");
  for (const part of [body, cup]) {
    part.setAttribute("fill", "none");
    part.setAttribute("stroke", "currentColor");
    part.setAttribute("stroke-width", "1.8");
    part.setAttribute("stroke-linecap", "round");
  }
  svg.append(body, cup);
  return svg;
}

/** What the phone is doing, over the composer: the dot, the word and whose phone it is; or why a press or the microphone went wrong. */
function renderVoice(root: HTMLElement, state: ViewState): void {
  let row = root.querySelector<HTMLElement>(".voice-row");
  if (!row) {
    row = el("div", "voice-row");
    row.append(el("span", "dot"), el("span", "voice-words"));
    root.prepend(row);
  }
  const words = voiceWords(state);
  setHidden(row, words === "");
  if (words === "") return;
  setData(row.querySelector<HTMLElement>(".dot")!, "status", voiceDot(state));
  setText(row.querySelector(".voice-words")!, words);
}

/** The session whose pane shows its terminal, if the selected one's does. */
function terminalSession(state: ViewState, ui: UiState): string | undefined {
  const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
  return card !== undefined && paneMode(tabChoice(ui.modes.get(card.session.id), ui.view), sessionTerminal(state, card.session) !== undefined, state.talkOn === true) === "terminal" ? card.session.id : undefined;
}

/** The selected session whose asks or terminal dialog the pane's dock draws, when it does: that session's id. */
export function dialogSession(state: ViewState, ui: UiState): string | undefined {
  const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
  if (card === undefined) return undefined;
  const pane = paneMode(tabChoice(ui.modes.get(card.session.id), ui.view), sessionTerminal(state, card.session) !== undefined, state.talkOn === true);
  // The dock draws the session's own asks: the pinned prompts leave them to it.
  if (dockAsks(state, card.session, pane, ui.dialogModes).length > 0) return card.session.id;
  const panel = dialogPanelFor(state, card.session, pane);
  if (panel === undefined) return undefined;
  // The native panel needs no terminal: it hides the session's pinned asks as soon as it is drawn.
  if (dialogNative(panel, ui.dialogModes, card.session.id)) return card.session.id;
  return dialogTerminal(state, card.session, pane) !== undefined ? card.session.id : undefined;
}

/** The chat's pane shows its session's own terminal: the chat's tab, and the user chose it. */
export function chatTerminal(state: ViewState, ui: UiState): string | undefined {
  if (ui.selected !== undefined || ui.terminal !== undefined || ui.group !== undefined) return undefined;
  return chatMode(ui.view, state) === "terminal" ? chatHead(state)?.terminal : undefined;
}

/** A terminal fills the pane: a bare one's tab, a session's shown on its terminal, or the chat's on its own. */
function terminalShown(state: ViewState, ui: UiState): boolean {
  return ui.terminal !== undefined || terminalSession(state, ui) !== undefined || chatTerminal(state, ui) !== undefined;
}

/**
 * The chat's text size, − 100% +, in the terminal's own look, over the chat and over a session's
 * timeline: the conversation takes it as a zoom (`--chat-zoom`), so everything in it scales
 * together and the lines reflow to the pane, and the message fields as their type size
 * (`--field-scale`, renderComposer).
 */
function chatScaleControl(): HTMLElement {
  const scale = el("span", "term-scale chat-scale");
  scale.setAttribute("role", "group");
  scale.setAttribute("aria-label", "Text size");
  // the terminal's own buttons and value, in its classes: the same look; the chat's actions take the clicks
  const smaller = actionButton("term-smaller", "−", "chat-smaller");
  smaller.title = "Smaller text";
  smaller.setAttribute("aria-label", "Smaller text");
  const value = el("span", "term-scale-value", "100%");
  const larger = actionButton("term-larger", "+", "chat-larger");
  larger.title = "Larger text";
  larger.setAttribute("aria-label", "Larger text");
  scale.append(smaller, value, larger);
  return scale;
}

/** The text size control as it stands: its percentage, and which of its buttons have a step left to take. */
function showChatScale(scale: HTMLElement, value: number): void {
  setText(scale.querySelector(".term-scale-value")!, `${value}%`);
  scale.querySelector<HTMLButtonElement>(".term-smaller")!.disabled = stepScale(value, -1) === undefined;
  scale.querySelector<HTMLButtonElement>(".term-larger")!.disabled = stepScale(value, 1) === undefined;
}

/**
 * Over the conversation: what runs the chat (the harness, its model and effort), where it
 * stands, how full its context is against the size it is folded at, and Chat | Terminal where
 * its own terminal can be shown, then the text size. Only Lead and the text size from a node
 * that says nothing of such a session.
 */
function renderChatHead(root: HTMLElement, state: ViewState, ui: UiState): void {
  let head = root.querySelector<HTMLElement>(":scope > .chat-head");
  if (!head) {
    head = el("header", "chat-head");
    const dot = el("span", "dot");
    dot.setAttribute("role", "img");
    const held = el("span", "chat-context");
    const bar = el("span", "context-meter");
    bar.setAttribute("role", "img");
    bar.append(el("span", "context-meter-fill"));
    held.append(bar, el("span", "chat-context-count"));
    const modes = el("div", "pane-mode chat-mode");
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Show");
    for (const [mode, label] of [["chat", "Chat"], ["terminal", "Terminal"]] as const) {
      const b = actionButton(`pane-mode-${mode}`, label, "chat-mode");
      b.dataset["mode"] = mode;
      modes.append(b);
    }
    // At its end, what Cophyla leads while it does, and Lead.
    const lead = el("div", "chat-lead");
    lead.append(createLeaderChip(), createLeadControl());
    head.append(dot, el("span", "chat-agent"), el("span", "chat-agent-note"), held, modes, lead, chatScaleControl());
    root.prepend(head);
  }
  const h = chatHead(state);
  // Lead shows wherever the node keeps leaders: from a node that says nothing of the chat's session, alone in the head.
  const leads = canLead(state, "chat");
  // The head always shows: its text size is the chat's own control, whatever the session.
  setHidden(head, false);
  setData(head, "agent", String(h !== undefined));
  const mode = chatMode(ui.view, state);
  setData(root, "mode", mode);
  root.style.setProperty("--chat-zoom", String(ui.chatScale / 100));
  const scale = head.querySelector<HTMLElement>(".chat-scale")!;
  setHidden(scale, mode === "terminal");
  showChatScale(scale, ui.chatScale);
  const lead = head.querySelector<HTMLElement>(".chat-lead")!;
  setHidden(lead, !leads);
  updateChatLeadChip(lead.querySelector<HTMLElement>(".lead-leads")!, state);
  updateLeadControl(lead.querySelector<HTMLElement>(".lead-control")!, "chat", state, ui);
  if (!h) {
    head.title = "";
    return;
  }
  setData(head, "status", h.status);
  head.title = h.title;
  const dot = head.querySelector<HTMLElement>(".dot")!;
  setData(dot, "status", h.status === "busy" ? "busy" : h.status === "idle" ? "connected" : h.status === "starting" || h.status === "down" ? "setup" : h.status === "unavailable" ? "trouble" : "ended");
  dot.setAttribute("aria-label", h.note ?? "ready");
  setText(head.querySelector(".chat-agent")!, h.words);
  const note = head.querySelector<HTMLElement>(".chat-agent-note")!;
  setText(note, h.note ?? "");
  setHidden(note, h.note === undefined);
  const held = head.querySelector<HTMLElement>(".chat-context")!;
  setHidden(held, h.context === undefined);
  if (h.context) {
    const words = `${tokenWords(h.context.used)} of ${tokenWords(h.context.limit)} tokens of context, where it is folded`;
    const bar = held.querySelector<HTMLElement>(".context-meter")!;
    setData(bar, "level", h.context.share > 1 ? "over" : h.context.share >= 0.8 ? "high" : "normal");
    bar.setAttribute("aria-label", words);
    held.title = words;
    bar.querySelector<HTMLElement>(".context-meter-fill")!.style.width = `${Math.min(100, Math.max(0, h.context.share * 100)).toFixed(1)}%`;
    setText(held.querySelector(".chat-context-count")!, `${countWords(h.context.used)} / ${countWords(h.context.limit)}`);
  }
  const modes = head.querySelector<HTMLElement>(".chat-mode")!;
  setHidden(modes, h.terminal === undefined);
  for (const b of Array.from(modes.querySelectorAll<HTMLButtonElement>("button"))) b.setAttribute("aria-pressed", b.dataset["mode"] === mode ? "true" : "false");
}

/**
 * A message field: a textarea a line high, over an unseen copy of its text that grows it with
 * its lines (view.css). Enter sends, Shift+Enter starts a line.
 */
export function messageField(className: string, placeholder: string): HTMLElement {
  const box = el("div", "field");
  const copy = el("div", "field-copy");
  copy.setAttribute("aria-hidden", "true");
  const input = el("textarea", className);
  input.name = "text";
  input.rows = 1;
  input.autocomplete = "off";
  input.placeholder = placeholder;
  // A phone's keyboard labels its Enter Send, which it does here.
  input.enterKeyHint = "send";
  box.append(copy, input);
  return box;
}

/** Copies a message field's text into its unseen twin, which sizes it: after it changes other than by typing too. */
export function fitField(input: HTMLTextAreaElement): void {
  const copy = input.previousElementSibling;
  // With a space after it, a last empty line is a line too. Empty, it is the placeholder's lines that
  // count: a placeholder that wraps (a text size that makes it so) keeps the field as tall as it.
  if (copy?.classList.contains("field-copy")) setText(copy, input.value === "" ? input.placeholder : `${input.value} `);
}

/** The talk button beside a message field: held, what the user says is typed into the field, for them to send. */
export function talkButton(): HTMLButtonElement {
  const talk = el("button", "talk");
  talk.type = "button";
  talk.append(micIcon());
  return talk;
}

/**
 * A talk button as things stand: shown where the host has a microphone and no button of its own,
 * live while the field beside it is. Tapped rather than held, it listens on, and it and the send
 * button beside it give way to Cancel, Stop and Stop and send until one of them is pressed. Once
 * a press is let go, the field it began in says its words are being transcribed until they are in.
 */
export function renderTalk(talk: HTMLButtonElement, state: ViewState, ui: UiState, fieldLive: boolean): void {
  const canTalk = state.hostTalk && state.connected && state.scopes.includes("voice") && fieldLive;
  setHidden(talk, !state.hostTalk);
  talk.disabled = !canTalk;
  talk.setAttribute("aria-pressed", ui.talking ? "true" : "false");
  const off = micOff(state);
  setData(talk, "mic", off !== undefined ? "off" : "on");
  const talkWords = !state.connected ? "Waiting for cophylad" : !state.scopes.includes("voice") ? "This view may not listen" : !fieldLive ? "Nothing to type into here" : off !== undefined ? `The microphone is off: ${off}` : "Hold to talk, or tap to talk until you stop: what you say is typed here, for you to send";
  if (talk.title !== talkWords) {
    talk.title = talkWords;
    talk.setAttribute("aria-label", talkWords);
  }
  const row = talk.parentElement;
  if (!row) return;
  const field = row.querySelector("textarea");
  const look = field !== null ? talkLook(ui, fieldOwner(field)) : "";
  const latch = look === "latched" ? ui.talkLatched : undefined;
  setData(row, "talking", look);
  let controls = row.querySelector<HTMLElement>(":scope > .talk-controls");
  if (!controls) {
    controls = createTalkControls();
    talk.after(controls);
  }
  setHidden(controls, look === "");
  // From the stop until the words are in: that they are being transcribed, in place of the three.
  setData(controls, "mode", look === "busy" ? "busy" : "");
  controls.setAttribute("aria-label", look === "busy" ? "Transcribing" : "Listening");
  const busy = controls.querySelector<HTMLElement>(".talk-busy")!;
  const words = busyWords(ui.talkBusy?.send === true);
  if (busy.title !== words.title) {
    busy.title = words.title;
    setText(busy.querySelector(".talk-busy-label")!, words.label);
  }
  for (const b of Array.from(controls.querySelectorAll<HTMLButtonElement>("button"))) b.disabled = !state.connected;
  // Begun by another session's, group's or the chat's field: the words go there, and the buttons say so.
  const away = latch !== undefined && field !== null && fieldOwner(field) !== latch.owner ? latch.to : undefined;
  const to = controls.querySelector<HTMLElement>(".talk-dest")!;
  setText(to, away !== undefined ? `To ${away}` : "");
  setHidden(to, away === undefined);
  for (const [kind, words] of Object.entries(talkControlWords(away))) {
    const b = controls.querySelector<HTMLButtonElement>(`.talk-${kind}`)!;
    if (b.title !== words) {
      b.title = words;
      b.setAttribute("aria-label", words);
    }
  }
}

/**
 * Whose a message field is now: the session's or the group's whose draft the shared send form or
 * group composer shows (each swaps to another's with its tab), else the field's own kind.
 */
export function fieldOwner(field: HTMLTextAreaElement | HTMLInputElement): string {
  return field.form?.dataset["session"] ?? field.form?.dataset["group"] ?? field.classList.item(0) ?? "";
}

/** What Cancel, Stop and Stop and send do: here, or (`away`) in the field the press began in. */
function talkControlWords(away: string | undefined): Record<"cancel" | "stop" | "send", string> {
  if (away === undefined) {
    return {
      cancel: "Cancel: what was said is dropped, the field as it was",
      stop: "Stop: what you said is typed here, for you to read over and send",
      send: "Stop and send: what you said is typed here and sent",
    };
  }
  return {
    cancel: `Cancel: what was said is dropped, and nothing goes to ${away}`,
    stop: `Stop: what you said goes to ${away}, where you began, for you to send there`,
    send: `Stop and send: what you said is sent to ${away}, where you began`,
  };
}

/**
 * What takes the talk and send buttons' place while a tapped talk button listens: Cancel (the
 * field as it was), Stop (what was said typed in, for the user to send) and Stop and send.
 */
function createTalkControls(): HTMLElement {
  const box = el("div", "talk-controls");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Listening");
  box.hidden = true;
  const button = (kind: "cancel" | "stop" | "send", label: string, title: string) => {
    const b = actionButton(`talk-control talk-${kind}`, "", `talk-${kind}`);
    b.title = title;
    b.setAttribute("aria-label", title);
    b.append(kind === "stop" ? el("span", "talk-live") : controlIcon(kind), el("span", "talk-control-label", label));
    return b;
  };
  const words = talkControlWords(undefined);
  // where the words go, when that is not this field (`renderTalk`)
  const to = el("span", "talk-dest");
  to.hidden = true;
  // in their place once the press is let go, until its words are in
  const busy = el("span", "talk-busy");
  busy.setAttribute("role", "status");
  busy.append(el("span", "talk-busy-mark"), el("span", "talk-busy-label", busyWords(false).label));
  box.append(to, button("cancel", "Cancel", words.cancel), button("stop", "Stop", words.stop), button("send", "Stop & send", words.send), busy);
  return box;
}

/** A cross (Cancel) or an arrow (Stop and send), drawn in the text's colour. */
function controlIcon(kind: "cancel" | "send"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", kind === "cancel" ? "M6.5 6.5l11 11M17.5 6.5l-11 11" : "M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

/** The input under the pane: the chat's, or the selected session's send when its timeline shows. */
function renderComposer(root: HTMLElement, state: ViewState, ui: UiState): void {
  let form = root.querySelector<HTMLFormElement>("form.composer-form");
  if (!form) {
    form = el("form", "composer-form");
    const quick = el("button", "quick", "Quick");
    quick.type = "button";
    quick.dataset["action"] = "quick";
    quick.title = "Answer from what Cophyla already knows, with no tool calls";
    const field = messageField("composer-text", "Ask about the work");
    const button = el("button", "composer-button", "Send");
    button.type = "submit";
    // Held, Cophyla listens (`voice.ptt {dictate}`); what was said is typed into the field, and the user sends it.
    const talk = talkButton();
    // First, when the node shows the brain's context: the button that lays it over the conversation.
    const context = actionButton("context-open", "", "context-open");
    context.title = "Context: what the chat's session is told, and how full its context is";
    context.setAttribute("aria-label", context.title);
    context.hidden = true;
    form.append(context, quick, ...createChatAttach(), field, talk, button);
    root.append(form);
  }
  const context = form.querySelector<HTMLButtonElement>(".context-open")!;
  setHidden(context, ui.contextOn !== true);
  context.setAttribute("aria-pressed", ui.contextOpen ? "true" : "false");
  // Under a terminal there is no input at all: the terminal takes the typing.
  setHidden(root, terminalShown(state, ui));
  // The conversation's text size reaches the message fields while a conversation is on show (the chat's or a session's timeline), not a terminal or a group: as their type size, never a zoom (view.css).
  const conversation = ui.terminal === undefined && ui.group === undefined && !terminalShown(state, ui);
  root.style.setProperty("--field-scale", String(conversation ? ui.chatScale / 100 : 1));
  // A group's pane has its own composer.
  setHidden(form, ui.selected !== undefined || ui.terminal !== undefined || ui.group !== undefined);
  const canChat = state.connected && state.scopes.includes("chat");
  const input = form.querySelector<HTMLTextAreaElement>(".composer-text")!;
  input.disabled = !canChat;
  input.placeholder = canChat ? (state.quick ? "Quick question" : "Ask about the work") : state.connected ? "This view may not chat" : "Waiting for cophylad";
  fitField(input);
  form.querySelector<HTMLButtonElement>(".composer-button")!.disabled = !canChat;
  const quick = form.querySelector<HTMLButtonElement>(".quick")!;
  quick.disabled = !canChat;
  quick.setAttribute("aria-pressed", state.quick ? "true" : "false");
  renderTalk(form.querySelector<HTMLButtonElement>(".talk")!, state, ui, canChat);
  renderSend(root, state, ui);
  // The files attached in the composer that shows, over it; its field waits while its message does.
  const send = root.querySelector<HTMLFormElement>("form.send")!;
  const owner = !send.hidden ? send.dataset["session"] : !form.hidden && !root.hidden ? CHAT : undefined;
  renderChatAttach(form, state, CHAT, canChat);
  renderChatAttach(send, state, send.dataset["session"], !send.querySelector<HTMLTextAreaElement>(".send-text")!.disabled);
  renderChatFiles(root, state, ui.chatFiles, owner, send);
  for (const [f, who] of [[input, CHAT], [send.querySelector<HTMLTextAreaElement>(".send-text")!, send.dataset["session"]]] as const) {
    const l = who !== undefined ? ui.chatFiles.get(who) : undefined;
    f.readOnly = l?.waiting !== undefined || l?.sending === true;
  }
  renderVoice(root, state);
  const errors = state.errors.slice(-1)[0];
  let err = root.querySelector<HTMLElement>(".composer-error");
  if (errors && !err) {
    err = el("p", "composer-error");
    root.append(err);
  }
  if (err) {
    setText(err, errors ?? "");
    setHidden(err, !errors);
  }
}

/** Each session's timeline as its pane last drew it: the agents panel lists the sub-agents on it still at work. */
const shownPosts = new Map<string, TimelinePost[]>();

/**
 * The agents panel: a line saying how many of the session's sub-agents are at work, which folds
 * the list away, then one row each, as Claude Code lists its background agents under its prompt
 * (and Codex's `/subagents`): its type, what it was asked, the step it is on, how long it has
 * worked and how full its context is. A row shows its card in the timeline.
 */
function createAgentsPanel(): HTMLElement {
  const panel = el("section", "agents-panel");
  panel.setAttribute("aria-label", "Sub-agents at work");
  panel.hidden = true;
  const head = actionButton("agents-head", "", "agents-fold");
  head.append(el("span", "agents-pulse"), el("span", "agents-count"), el("span", "agents-names"), el("span", "agents-chevron"));
  panel.append(head, el("ol", "agents-list"));
  return panel;
}

function updateAgentsPanel(panel: HTMLElement, agents: WorkingAgent[], session: string | undefined, ui: UiState): void {
  setHidden(panel, agents.length === 0 || session === undefined);
  if (agents.length === 0 || session === undefined) return;
  const folded = ui.agentsFolded?.has(session) === true;
  setData(panel, "folded", folded ? "true" : "false");
  setData(panel, "session", session);
  const head = panel.querySelector<HTMLButtonElement>(".agents-head")!;
  head.dataset["session"] = session;
  head.setAttribute("aria-expanded", folded ? "false" : "true");
  head.title = folded ? "Show the sub-agents at work" : "Fold the list to its line";
  const waiting = agents.filter((a) => a.waiting).length;
  const busy = agents.length - waiting;
  setText(head.querySelector(".agents-count")!, busy > 0 ? `${agents.length === 1 ? "1 agent" : `${agents.length} agents`} working` : `${agents.length === 1 ? "1 agent" : `${agents.length} agents`} waiting on their own work`);
  // Folded, the line names them.
  const names = head.querySelector<HTMLElement>(".agents-names")!;
  setText(names, folded ? agents.map((a) => a.description).join(" · ") : "");
  setHidden(names, !folded);
  setText(head.querySelector(".agents-chevron")!, folded ? "▴" : "▾");
  const list = panel.querySelector<HTMLElement>(".agents-list")!;
  setHidden(list, folded);
  reconcile(list, folded ? [] : agents, (a) => a.call, createAgentsRow, updateAgentsRow);
}

function createAgentsRow(): HTMLElement {
  const li = el("li", "agents-row");
  const line = actionButton("agents-row-line", "", "agent-show");
  const facts = el("span", "agents-row-facts");
  const meter = el("span", "agents-row-meter");
  meter.append(el("span", "agents-row-fill"));
  facts.append(el("span", "agents-row-clock"), el("span", "agents-row-tokens"), meter);
  line.append(el("span", "agents-row-mark"), el("span", "agents-row-type"), el("span", "agents-row-what"), el("span", "agents-row-doing"), facts);
  li.append(line);
  return li;
}

function updateAgentsRow(li: HTMLElement, a: WorkingAgent): void {
  const line = li.querySelector<HTMLButtonElement>(".agents-row-line")!;
  line.dataset["call"] = a.call;
  setData(li, "waiting", a.waiting ? "true" : "false");
  line.title = [`${a.kind}: ${a.description}`, a.steps === 1 ? "1 step so far" : `${a.steps} steps so far`, a.model, "Show its card"].filter(Boolean).join("\n");
  setText(li.querySelector(".agents-row-mark")!, a.waiting ? "◐" : "◌");
  setText(li.querySelector(".agents-row-type")!, a.kind);
  setText(li.querySelector(".agents-row-what")!, a.description);
  const doing = li.querySelector<HTMLElement>(".agents-row-doing")!;
  const words = a.waiting ? "waiting on its own work" : (a.doing ?? (a.steps === 0 ? "starting…" : ""));
  setText(doing, words);
  setHidden(doing, words === "");
  // Its time ticks on between draws (the view's clock), from here.
  const clock = li.querySelector<HTMLElement>(".agents-row-clock")!;
  clock.dataset["since"] = String(a.since);
  setText(clock, elapsedWords(Date.now() - a.since));
  // How full its context is: against its window, with a meter, where the window is known.
  const known = a.tokens !== undefined && a.tokens > 0;
  const tokens = li.querySelector<HTMLElement>(".agents-row-tokens")!;
  setText(tokens, known ? contextWords(a.tokens!, a.window) : "");
  setHidden(tokens, !known);
  const meter = li.querySelector<HTMLElement>(".agents-row-meter")!;
  const share = known && a.window !== undefined ? Math.min(1, a.tokens! / a.window) : undefined;
  setHidden(meter, share === undefined);
  if (share !== undefined) {
    const fill = meter.querySelector<HTMLElement>(".agents-row-fill")!;
    const width = `${Math.max(2, Math.round(share * 100))}%`;
    if (fill.style.width !== width) fill.style.width = width;
    setData(meter, "level", share >= 0.8 ? "high" : share >= 0.5 ? "mid" : "low");
  }
  const contextTitle = known ? `Context: ${a.tokens!.toLocaleString("en-US")}${a.window !== undefined ? ` of ${a.window.toLocaleString("en-US")} tokens (${Math.round((share ?? 0) * 100)}%)` : " tokens"}` : "";
  tokens.title = contextTitle;
  meter.title = contextTitle;
}

/** The agents panel's times, to the second, between draws: every working sub-agent's since it started. */
export function tickAgentClocks(root: ParentNode): void {
  const now = Date.now();
  for (const c of Array.from(root.querySelectorAll<HTMLElement>(".agents-row-clock[data-since]"))) {
    const since = Number(c.dataset["since"]);
    if (Number.isFinite(since)) setText(c, elapsedWords(now - since));
  }
}

/** One send form for whichever session is selected; the draft lives in the model, so the form swaps with the tab. */
function renderSend(root: HTMLElement, state: ViewState, ui: UiState): void {
  let form = root.querySelector<HTMLFormElement>("form.send");
  if (!form) {
    form = el("form", "send");
    const button = el("button", "send-button", "Send");
    button.type = "submit";
    // Held, what the user says is typed into the session's field, to send when they are ready.
    form.append(...createChatAttach(), messageField("send-text", "Message this session"), talkButton(), button);
    root.prepend(form);
  }
  // Where a dialog the session's terminal shows is drawn for the user to answer (`syncDialog` in the view).
  if (!root.querySelector(".dialog-dock")) {
    const dock = el("div", "dialog-dock");
    dock.hidden = true;
    form.before(dock);
  }
  // Over the dock, the session's sub-agents at work, as Claude Code lists them under its prompt.
  let panel = root.querySelector<HTMLElement>(":scope > .agents-panel");
  if (!panel) {
    panel = createAgentsPanel();
    root.querySelector(".dialog-dock")!.before(panel);
  }
  const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
  // its Messages pane is read alone: what is typed to the session goes from its timeline
  const reading = card !== undefined && paneMode(tabChoice(ui.modes.get(card.session.id), ui.view), sessionTerminal(state, card.session) !== undefined, state.talkOn === true) === "messages";
  setHidden(form, card === undefined || reading);
  const agents = card !== undefined && !reading ? workingAgents(shownPosts.get(card.session.id) ?? [], card.session, Date.now()) : [];
  updateAgentsPanel(panel, agents, card?.session.id, ui);
  if (!card) return;
  const s = card.session;
  const switched = form.dataset["session"] !== s.id;
  setData(form, "session", s.id);
  const input = form.querySelector<HTMLTextAreaElement>(".send-text")!;
  if (switched || (document.activeElement !== input && input.value !== card.draft)) input.value = card.draft;
  // a pinned agent that is closed takes a message, which turns it back on first
  const asleep = closedPin(state, s) && state.scopes.includes("sessions:write");
  const canSend = state.connected && (s.status !== "ended" || asleep);
  input.disabled = !canSend;
  input.placeholder = !canSend ? (!state.connected ? "Waiting for cophylad" : "This session has ended") : asleep ? `Message ${s.harness}: it turns back on first` : `Message ${s.harness}`;
  // After the placeholder: an empty field is sized by it.
  fitField(input);
  form.querySelector<HTMLButtonElement>(".send-button")!.disabled = !canSend;
  renderTalk(form.querySelector<HTMLButtonElement>(".talk")!, state, ui, canSend);
}

/** The pane that shows: the chat stream or the selected session's. */
export function activePane(roots: Roots): HTMLElement | undefined {
  if (!roots.chat.hidden) return roots.stream;
  const group = groupStream(roots.groups);
  if (group) return group;
  for (const child of Array.from(roots.sessions.children) as HTMLElement[]) {
    if (child.hidden) continue;
    // its messages scroll on their own, under the head
    return child.dataset["mode"] === "messages" ? (child.querySelector<HTMLElement>(".talk-stream") ?? child) : child;
  }
  return undefined;
}

export function render(roots: Roots, state: ViewState, ui: UiState, opts: RenderOptions = {}): void {
  if (ui.selected !== undefined && !state.sessions.has(ui.selected)) ui.selected = undefined;
  if (ui.terminal !== undefined && (!state.terminals.has(ui.terminal) || !state.scopes.includes("terminal"))) ui.terminal = undefined;
  if (ui.group !== undefined && !state.groups.has(ui.group)) ui.group = undefined;
  // Lead's list goes with its session, or with the node's leaders.
  if (ui.lead !== undefined && !canLead(state, ui.lead.speaker)) ui.lead = undefined;
  const before = activePane(roots);
  const atBottom = before !== undefined && before.scrollHeight - before.scrollTop - before.clientHeight < 8;
  const heightBefore = before?.scrollHeight ?? 0;
  const topBefore = before?.scrollTop ?? 0;

  const { pinned, items } = selectStream(state, terminalSession(state, ui) ?? dialogSession(state, ui));
  renderPinned(roots.pinned, pinned, state, ui);
  // The rail is put away or shown only where the user did it; the CSS keeps each width's own otherwise.
  if (ui.rail) setData(roots.app, "rail", ui.rail);
  else delete roots.app.dataset["rail"];
  setData(roots.app, "menu", state.hostMenu ? "host" : "view");
  renderRailbar(roots.railbar, state, ui, opts.railShown ?? false);
  renderTabs(roots.tabs, state, ui);
  let notesPanel = roots.app.querySelector<HTMLElement>(":scope > .notes-panel");
  if (!notesPanel) {
    notesPanel = createNotesPanel();
    roots.app.append(notesPanel);
  }
  updateNotesPanel(notesPanel, state, ui);
  renderFileMenu(roots.app, state, ui);
  renderSectionMenu(roots.app, state, ui);
  setHidden(roots.chat, ui.selected !== undefined || ui.terminal !== undefined || ui.group !== undefined);
  renderChatHead(roots.chat, state, ui);
  setHidden(roots.terminal, ui.terminal === undefined);
  ensureEmpty(roots.stream, state);
  ensureEarlier(roots.stream, state);
  // Keyed children live in their own holder, so the empty-state paragraph never moves them.
  let holder = roots.stream.querySelector<HTMLElement>(".items");
  if (!holder) {
    holder = el("div", "items");
    roots.stream.append(holder);
  }
  // A change no chat item shows (a terminal's title, a node's sample) leaves them as they are.
  const chat = opts.chat ?? "all";
  if (chat !== "none") reconcile(holder, items, keyOf, createItem, (node, item) => drawItem(node, item, state, ui, chat));
  reconcile(roots.sessions, [...state.sessions.values()], (c) => c.session.id, createPane, (node, c) => updatePane(node, c, state, ui));
  renderGroupPane(roots.groups, state, ui);
  renderComposer(roots.composer, state, ui);
  renderDevices(roots.devices, state, ui);
  renderTeamOverlay(roots.team, state, ui);

  // A pane just switched to opens at its newest; one that stayed keeps the user's place.
  const after = activePane(roots);
  if (!after) return;
  const windowed = after.classList.contains("session") && after.dataset["window"] === "1";
  if (after !== before) after.scrollTop = after.scrollHeight;
  else if (opts.anchor) after.scrollTop = topBefore + (after.scrollHeight - heightBefore);
  else if (atBottom && !windowed) after.scrollTop = after.scrollHeight;
}
