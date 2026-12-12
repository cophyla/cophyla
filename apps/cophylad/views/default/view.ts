// The default view: a rail of tabs on the left, the chat first and then one per open
// session, grouped by the folder it works in, and the selected one's pane beside it. The chat is the conversation
// with the orchestrator, every prompt, the open tasks (a scheduled one paused, resumed or
// marked done from its row) and the audit trail; a session's pane is its timeline. The
// input under the pane sends to whichever is selected, `chat.send` or `session.send`, and
// none shows under a terminal; `ask.answer` is
// by hand. A session that runs in a terminal the node holds shows that terminal, its
// timeline a click away, and a bare terminal (New terminal: its + where the tab shown works, its ⌄ a place the user picks)
// has a tab and a pane of its own; one terminal shows at a time (terminal.ts). Notifications from the host become actions on the
// model; clicks and inputs become requests on the host's connection; every change renders,
// and the terminal screen moves to the pane that shows it. Under the tabs, Status gives a
// line per node of the user, what its machine is doing from the metrics it is subscribed
// to, with Connect onto its desktop (a window from the desktop app, a stream page the host
// shows on a phone); Devices, laid over the panes from there, holds every machine and phone
// with all they can do, where a PIN or a phone code pairs a viewer. At a phone's width the
// rail is put away and slides in over the pane, from the menu button on the host's bar
// (`host.menu`) or, on a host with none, the view's own. The ⋮ beside the chat's tab has
// Change view, which opens the host's view picker over the frame (`host.chooseView`), and
// Settings, which opens the host's settings there (`host.settings`). While an agent's tab is
// selected the rail's lower half shows its folder's files (`session.files`, a level at a time as
// folders open) or, a tab away, the status cards; a file clicked there, or named by a chip in the
// chat, opens in that tab's file viewer (`session.file`, fileview.ts), over the pane or docked
// beside it, and is read again as the agent works; a right-click there, or Shift+F10, shows a file
// or a folder in the computer's own file manager (`session.reveal`), from the desktop app on that
// computer; a file or a folder dragged from there onto the
// chat or the terminal drops its path, and so does one dragged in from the desktop where the
// shell can say where it is (`filePaths` in `host.ready`, dropped.ts), and the repository's
// line under the files (`session.git`) is read again as the agent works and every few
// seconds, since nothing says a push or a fetch happened. The divider between the sessions
// and that lower half moves, the same under every tab, and where the user left it is kept on
// the device (`host.savePrefs`, back in `host.ready`). While the host's microphone records an
// utterance (`host.recording`), however it began, its wave shows just over the input
// (`host.levels`, waves.ts), and over a terminal's foot where there is no input. What the node
// has heard of this view's utterance shows at the chat's end as it grows (`voice.partial`), and
// the voice row counts down the last seconds before the utterance's limit. For where replies are
// read out, the view tells the node whether it is in front and shown, and that the user acts in
// it (`voice.presence`). At the start of the chat's
// composer, while the node shows it (`[brain] show_context`, asked with `brain.context {check}`
// on every connect), Context lays what the chat's session is told, and how full its context
// is, over the conversation alone (contextview.ts). The chat runs in an agent session of the
// user's own, and the node says where it stands (`assistant.state`): the chat's head names
// the harness, its model and effort, shows its context against the size it is folded at, and
// has Chat | Terminal, which puts that session's own terminal in the conversation's place;
// Restart chat agent in the ⋮ menu ends it and starts it again (`assistant.restart`). Runs in a
// sandboxed frame with no
// network: the host is its whole world, but for where dropped files are in WebView2, which
// it asks the shell past the host (dropped.ts). Group chats, focus and teammates are
// teamctl.ts's: what they ask of the node and what their notices fold in; a group chat's tab
// shows its pane where the chat's would be, and New group and Teammates lie over the panes.
// Leaders are leadctl.ts's: `lead.list` on every connect, `lead.state` folded in, and Lead's
// list, beside a session's Kill and in the chat's head, sending `lead.set` and `lead.remove`.
// Agents' conversations are talkctl.ts's: `talk.list` on every connect, `talk.state` and
// `talk.said` folded in, a session's messages asked for as its Messages pane shows, and
// `talk.read` once their end is in view.
//
// The view pulls only what it shows. The node streams a session's events only while its
// tab is open (`session.watch`, sent again on every connect), and leaving a tab drops its
// timeline. The desktop app loads a tab's newest page as it opens and the chat's newest
// thread on connect; a phone or the web app loads neither unasked, and every page, the
// first included, is a press. A node's readings come summed per owner, and the spend is
// the node's own totals for the day with each live sample added. The grants come from
// `grant.list`, asked again after anything that changes them and every few seconds while an
// invite is on show or still open, since no notification says one was used.

import type { AssistantState, BrowserInvite, ClientResult, WebTab, WebTabsSettings, Connection, ContentBlock, Controller, FolderPick, GitState, Grant, GrantRole, HarnessProfile, InviteOffer, LanState, Message, MetricsSample, Node as CophylaNode, RemoteState, ClientSession as Session, SessionEvent, SpendTotals, Task, Terminal, ClientThread as Thread, Transfer, TransferConfirm, TurnProgress, VoiceState, VoiceStopped, VoiceUnheard, ClientWorkspace as Workspace } from "@cophyla/protocol";
import { CHAT_PAGE, answerParams, apply, connectionFailure, browserInviteParams, chatDraw, connectEmbeds, widerChatDraw, connectWords, REMOTE_VIEW_WIDTH, remoteHere, remoteViewStep, remoteViewWidth, tabNode, shareWords, dropText, dropTexts, enterSends, explorerKey, fileHome, filesErrorWords, HISTORY_PAGE, initialState, joinAsksDoor, joinPath, joinPaths, listedKind, historyPage, nodeGrant, nodeInviteParams, openFolders, paneMode, parseComposer, phoneInviteParams, tabChoice, spawnParams, folderPlace, lastPlace, quickPlace, relativeFile, relUnder, dialogNative, dialogPanelFor, dialogTerminal, dockAsks, sessionTerminal, sourceRoot, spendFrom, stepScale, underListedFolder, VIEWER_WIDTH, viewedPath, viewerTab, viewerWidth, untilTomorrow, VOICE_NOTE_MS, voiceCancellable, watchParams, countdownFrom } from "./model.ts";
import { selectUpdateNote, selectSpend, costWords, tokenWords, limitWords, profilesStale } from "./model.ts";
import { downloadsIn, machineName, transferEnded } from "./model.ts";
import { doorErrorWords, doorReopenStep } from "./model.ts";
import { keptChoices, wantsEarlier } from "./model.ts";
import { forwardParams, historyPage as pageSize, reachOf, WINDOW_PAGE } from "./model.ts";
import { fullRel, isFullPath, pathNode } from "./model.ts";
import { spelledPath } from "./spaced.ts";
import type { Names, Spelled } from "./spaced.ts";
import type { DoorStream } from "./model.ts";
import type { AccountState, Action, BrowserEnd, ChatDraw, DirectState, UpdateState, GrantEnd, HostReady, LastPlace, ViewerDock, LoginOffer, PairingOffer, PathInText, PhonePreset, RemoteInvite, TerminalOutput, ViewerSource, ViewState, VoiceNext, VoicePartial, VoiceSetup } from "./model.ts";
import { activePane, chatTerminal, dialogSession, draftOf, explorerSession, fitField, RAIL_SPLIT, railSplit, railTree, refreshAskForm, render, renderDockAsks, tickAgentClocks } from "./render.ts";
import type { FolderBrowse, RenderOptions, Roots, SendPanel, TerminalMenu, UiState } from "./render.ts";
import { DroppedPaths, linkText, webView2 } from "./dropped.ts";
import { ContextView } from "./contextview.ts";
import { FileViewer } from "./fileview.ts";
import { clearDialogDock, drawDialogPanel, drawDialogSwitch } from "./dialogview.ts";
import type { DialogPress } from "./model.ts";
import type { ViewerTarget } from "./fileview.ts";
import { RemotePanel } from "./remoteview.ts";
import type { RemoteCover } from "./remoteview.ts";
import { WebPanel } from "./webtabview.ts";
import { activeTab, foldWebLinks, foldWebTab, linkOpensInTab, resetWebTabs, sessionTabs, webShown, webTabsUi } from "./webtabmodel.ts";
import { HostRpc, ViewRpcError } from "./rpc.ts";
import { copyText, TerminalView } from "./terminal.ts";
import { Waves } from "./waves.ts";
import { chatScaleFrom } from "./model.ts";
import { sessionLabel } from "./model.ts";
import { fieldOwner } from "./render.ts";
import { grown, spliceAt, spliced, tapped, terminalWords } from "./dictation.ts";
import type { Splice } from "./dictation.ts";
import { TeamControl } from "./teamctl.ts";
import { newTeamUi } from "./teamview.ts";
import { LeadControl } from "./leadctl.ts";
import { PinControl } from "./pinctl.ts";
import { SectionControl } from "./sectionctl.ts";
import { HeadControl } from "./headctl.ts";
import { closedPin } from "./pinmodel.ts";
import { TalkControl } from "./talkctl.ts";
import { newTalkUi } from "./talkview.ts";
import { TrackControl } from "./trackctl.ts";
import { newTrackUi } from "./trackview.ts";
import { NoteControl } from "./notectl.ts";
import { newNoteUi } from "./noteview.ts";
import { PortsControl } from "./portctl.ts";
import { newPortsUi } from "./portmodel.ts";
import { paintListens } from "./listen.ts";
import { ListenControl, newListenUi } from "./listenctl.ts";
import { CHAT, ChatFiles, chatNode } from "./chatfiles.ts";

const rpc = new HostRpc();
const webview = webView2(window);
const dropped = new DroppedPaths(webview, (names) => rpc.request("host.filePaths", names ? { names } : {}));
const state: ViewState = initialState();
const ui: UiState = {
  expanded: new Set(),
  folderAt: new Map(),
  pinnedFocus: false,
  opening: new Set(),
  sharing: new Map(),
  remoteDock: "beside",
  remoteWidth: REMOTE_VIEW_WIDTH.usual,
  web: webTabsUi(),
  webWidth: REMOTE_VIEW_WIDTH.usual,
  modes: new Map(),
  dialogModes: new Map(),
  fit: false,
  scale: 100,
  chatScale: 100,
  folded: new Set(),
  directBusy: new Set(),
  agentsBusy: new Set(),
  doorBusy: new Map(),
  railTab: "files",
  railSplit: RAIL_SPLIT.usual,
  openDirs: new Map(),
  picked: new Map(),
  viewers: new Map(),
  viewerDock: "over",
  viewerWidth: VIEWER_WIDTH.usual,
  viewerWrap: false,
  viewerSource: false,
  team: newTeamUi(),
  chatFiles: new Map(),
  talk: newTalkUi(),
  track: newTrackUi(),
  notes: newNoteUi(),
  headPicks: new Map(),
  ports: newPortsUi(),
  listen: newListenUi(),
};
// A group chat's pane, beside the sessions' in the panes, and New group's form or Teammates
// over them, beside Devices: index.html has neither, so they are made here.
const groupPane = document.createElement("article");
groupPane.className = "group-pane";
groupPane.setAttribute("aria-label", "A group chat");
groupPane.hidden = true;
document.getElementById("sessions")!.after(groupPane);
const teamOverlay = document.createElement("section");
teamOverlay.className = "devices-view team-view";
teamOverlay.setAttribute("aria-label", "Group chats and teammates");
teamOverlay.hidden = true;
document.getElementById("devices")!.after(teamOverlay);
const roots: Roots = {
  app: document.getElementById("app")!,
  railbar: document.getElementById("railbar")!,
  pinned: document.getElementById("pinned")!,
  tabs: document.getElementById("tabs")!,
  chat: document.getElementById("chat")!,
  stream: document.getElementById("stream")!,
  sessions: document.getElementById("sessions")!,
  terminal: document.getElementById("terminal")!,
  composer: document.getElementById("composer")!,
  devices: document.getElementById("devices")!,
  groups: groupPane,
  team: teamOverlay,
};
const team = new TeamControl({
  rpc,
  state,
  ui,
  roots,
  dispatch: (action, opts) => dispatch(action, opts),
  draw: () => draw(),
  selectGroup: (id) => selectGroup(id),
  putRailAway: () => putRailAway(),
  phone: () => phone.matches,
});
// Files attached to a message for an agent: sent to its machine first, the message once they are there (chatfiles.ts).
const chatFiles = new ChatFiles({
  rpc,
  state,
  files: ui.chatFiles,
  draw: () => draw(),
  transfer: (t) => dispatch({ type: "transfer.state", params: t }),
  // WebView2 says where a file picked in the app is, as it says a dropped one's
  ...(webview ? { pathsOf: (files) => (state.hostFilePaths ? dropped.paths(files as File[]) : Promise.reject(new Error("no paths here"))) } : {}),
  deliver: (owner, typed, prefix) => (owner === CHAT ? chatTyped(typed, prefix) : send(owner, typed, prefix)),
  fail: (prefix, e) => fail(prefix, e),
});
const lead = new LeadControl({
  rpc,
  state,
  ui,
  roots,
  dispatch: (action) => dispatch(action),
  draw: () => draw(),
  phone: () => phone.matches,
});
const pins = new PinControl({
  rpc,
  state,
  ui,
  dispatch: (action) => dispatch(action),
  draw: () => draw(),
  select: (session) => void select(session),
  savePrefs: (key, value) => {
    prefs = { ...prefs, [key]: value };
    void rpc.request("host.savePrefs", { prefs }).catch(() => {});
  },
  fail: (what, e) => fail(what, e),
});
const sections = new SectionControl({
  rpc,
  state,
  ui,
  dispatch: (action) => dispatch(action),
  draw: () => draw(),
  tree: () => {
    const t = railTree(state, ui);
    return { groups: t.groups, chats: t.chats.placed };
  },
  savePrefs: (key, value) => {
    prefs = { ...prefs, [key]: value };
    void rpc.request("host.savePrefs", { prefs }).catch(() => {});
  },
  fail: (what, e) => fail(what, e),
});
sections.listen();
const head = new HeadControl({
  rpc,
  state,
  ui,
  dispatch: (action) => dispatch(action),
  draw: () => draw(),
  fail: (what, e) => fail(what, e),
});
const talks = new TalkControl({
  rpc,
  state,
  ui,
  roots,
  dispatch: (action, opts) => dispatch(action, opts),
  draw: () => draw(),
});
const track = new TrackControl({
  rpc,
  state,
  ui,
  roots,
  dispatch: (action) => dispatch(action),
  draw: () => draw(),
  showInChat: (session, seq) => void showAt(session, seq),
  savePrefs: (key, value) => {
    prefs = { ...prefs, [key]: value };
    void rpc.request("host.savePrefs", { prefs }).catch(() => {});
  },
});
const notes = new NoteControl({
  rpc,
  state,
  ui,
  dispatch: (action) => dispatch(action),
  draw: () => draw(),
  showAt: (session, seq) => void showAt(session, seq),
});
const listen = new ListenControl({ rpc, state, ui, draw: () => draw(), fail: (what, e) => fail(what, e) });
const ports = new PortsControl({ rpc, state, ui, dispatch: (action) => dispatch(action), draw: () => draw() });
const terminal = new TerminalView(rpc, () => draw(), { canOpen: (path) => withWritten(terminalWritten(), (at) => canOpenPath(path, at)) ?? false, open: (path) => withWritten(terminalWritten(), (at) => openPath(path, at)), spell: (path) => withWritten(terminalWritten(), (at) => spellPath(path, at)) ?? Promise.resolve(undefined) });
// The dialog a session's terminal shows, drawn in its chat where the user answers it (`syncDialog`).
const dialog = new TerminalView(rpc, () => draw(), { canOpen: (path) => withWritten(dialogWritten(), (at) => canOpenPath(path, at)) ?? false, open: (path) => withWritten(dialogWritten(), (at) => openPath(path, at)), spell: (path) => withWritten(dialogWritten(), (at) => spellPath(path, at)) ?? Promise.resolve(undefined) });
const viewer = new FileViewer(
  rpc,
  (t) => folderAsked(t),
  (t, rel, folder) => {
    // A file a drawn page links to, or one a folder shown holds, in the same tab's viewer, read the way that one was.
    openFile(viewerKey(), t.from, rel, { focus: true, ...(folder ? { folder: true } : {}) });
  },
);
/** What the chat's session is told, and how full its context is, over the conversation while the user has it open. */
const contextView = new ContextView(rpc);
/** Another node's desktop beside the pane, or over it, which the host lays over the view where the panel says. */
const remotePanel = new RemotePanel({
  place: (stream, rect) => rpc.request("host.place", { stream, rect }),
  cover: () => remoteCover(),
});
/** A session's web tabs beside the pane, or over it, whose pages the host lays over the view where the panel says. */
const webPanel = new WebPanel({
  host: (params) => rpc.request("host.webtab", params),
  open: (session, url) => void openWebTab(session, url),
  close: (tab) => {
    void rpc.request("webtab.close", { id: tab.id }).catch((e: unknown) => fail("The tab did not close", e));
  },
  choose: (tab) => {
    ui.web.active.set(tab.session, tab.id);
    draw();
  },
  putAway: (session) => {
    ui.web.away.add(session);
    draw();
  },
  cover: () => remoteCover(),
  fail: (words) => dispatch({ type: "error", message: words }),
});
/** The microphone's wave, just over the input, while the host records. */
const waves = new Waves();
roots.composer.before(waves.el);
/** The width at which the rail is put away until asked for (view.css has the same). */
const phone = matchMedia("(max-width: 640px)");
/** Under this width the file viewer lies over the pane, however it is docked: beside it, both would be too narrow. */
const narrow = matchMedia("(max-width: 1000px)");

/** Renders, then puts the terminal screen where the selected tab shows one, the file open in it over the pane or beside it, and a file a chip asked for in view. */
function draw(opts: RenderOptions = {}): void {
  render(roots, state, ui, { ...opts, railShown: railShown() });
  syncTerminal();
  syncDialog();
  syncViewer();
  syncContext();
  syncRemote();
  syncWeb();
  revealListed();
  team.afterDraw();
  talks.afterDraw();
  track.afterDraw();
  notes.afterDraw();
  paintListens(document, state, ui);
  pageBack();
  pageForward();
  revealWaiting();
  spellSoon();
}

/** Whether the rail shows: as the user left it, else beside the pane on a desk and away on a phone. */
function railShown(): boolean {
  return ui.rail !== undefined ? ui.rail === "open" : !phone.matches;
}

/** The menu button, the host's or the view's own: the rail shows, or goes away. */
function toggleRail(): void {
  ui.rail = railShown() ? "closed" : "open";
  if (ui.rail === "closed") {
    ui.newTerminal = undefined;
    ui.railMenu = undefined;
  }
  draw();
  refreshExplorer();
}

/** On a phone the rail lies over the pane: it goes once the user picked what the pane shows. */
function putRailAway(): void {
  if (phone.matches) ui.rail = undefined;
}

// Each width starts from its own: a turned phone, or a window narrowed, shows what it would at that width.
phone.addEventListener("change", () => {
  ui.rail = undefined;
  draw();
});
narrow.addEventListener("change", () => draw());

/** The terminal to show and where: a bare terminal's pane, or a session's pane showing its terminal; else none. */
function syncTerminal(): void {
  if (state.connected && state.scopes.includes("terminal")) {
    const bare = ui.terminal !== undefined ? state.terminals.get(ui.terminal) : undefined;
    if (bare) {
      terminal.show(bare.id, roots.terminal, { drive: ui.fit, scale: ui.scale, input: true });
      terminal.update(bare, true, ui.fit, ui.end?.terminal === bare.id ? ui.end.phase : undefined);
      terminal.dock();
      return;
    }
    const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
    const own = card ? sessionTerminal(state, card.session) : undefined;
    const pane = card ? roots.sessions.querySelector<HTMLElement>(`.session[data-session="${card.session.id}"]`) : null;
    if (card && own && pane && paneMode(tabChoice(ui.modes.get(card.session.id), ui.view), true, state.talkOn === true) === "terminal") {
      terminal.show(own.id, pane, { drive: ui.fit, scale: ui.scale, input: true });
      terminal.update(own, false, ui.fit);
      // Folded, the header's one line takes the terminal's controls too.
      terminal.dock(ui.headOpen ? undefined : (pane.querySelector<HTMLElement>(".session-term-slot") ?? undefined));
      return;
    }
    // The chat's own session, on its terminal: no row of the node's lists it, so the bar names nothing.
    const chats = chatTerminal(state, ui);
    if (chats !== undefined) {
      terminal.show(chats, roots.chat, { drive: ui.fit, scale: ui.scale, input: true });
      terminal.update(undefined, false, ui.fit);
      terminal.dock();
      return;
    }
  }
  terminal.hide();
}

/** Sessions whose dialog press is on its way: their panel's buttons wait for the answer. */
const dialogPresses = new Set<string>();

/**
 * The dialog the selected session's terminal shows over its prompt, drawn above the send box where
 * the user answers it: as a native panel of its title, text, tabs, rows and keys (`dialogview.ts`), or
 * else the terminal's own window, typed into as the terminal is, so a slash command's view and an ask's
 * question take the keys they take in the terminal. The panel is the default; the terminal is for a
 * dialog it cannot draw, or the one the user chose. While the session asks (a question, a permission,
 * a plan), the dock is its ask card instead, answered there as a pinned prompt is, and the terminal's
 * own dialog is a press away.
 */
function syncDialog(): void {
  const dock = roots.composer.querySelector<HTMLElement>(".dialog-dock");
  const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
  const pane = card !== undefined ? paneMode(tabChoice(ui.modes.get(card.session.id), ui.view), sessionTerminal(state, card.session) !== undefined, state.talkOn === true) : undefined;
  const asks = card !== undefined && pane !== undefined ? dockAsks(state, card.session, pane, ui.dialogModes) : [];
  if (dock !== null && card !== undefined && asks.length > 0) {
    const id = card.session.id;
    if (dialog.shown !== undefined) dialog.hide();
    dock.hidden = false;
    const terminal = pane !== undefined && dialogTerminal(state, card.session, pane) !== undefined;
    renderDockAsks(dock, id, asks, state, terminal ? () => {
      ui.dialogModes.set(id, "terminal");
      draw();
    } : undefined);
    return;
  }
  const panel = card !== undefined && pane !== undefined ? dialogPanelFor(state, card.session, pane) : undefined;
  if (dock === null || card === undefined || pane === undefined || panel === undefined) {
    hideDialog(dock);
    return;
  }
  const id = card.session.id;
  // The user chose the terminal over the session's ask card: the bar's way back is to the question.
  const asking = dockAsks(state, card.session, pane, new Map()).length > 0;
  if (dialogNative(panel, ui.dialogModes, id)) {
    if (dialog.shown !== undefined) dialog.hide();
    dock.hidden = false;
    drawDialogPanel(dock, id, panel, dialogPresses.has(id), {
      press: (press) => void pressDialog(id, press),
      showTerminal: () => {
        ui.dialogModes.set(id, "terminal");
        draw();
      },
      showNative: () => {
        ui.dialogModes.delete(id);
        draw();
      },
    });
    return;
  }
  const own = dialogTerminal(state, card.session, pane);
  if (own === undefined) {
    hideDialog(dock);
    return;
  }
  dock.hidden = false;
  drawDialogSwitch(dock, id, panel.native || asking ? () => {
    ui.dialogModes.delete(id);
    draw();
  } : undefined, asking ? "Show the question" : "Show panel");
  dialog.show(own.id, dock, { drive: false, scale: ui.scale, input: true });
  dialog.update(own, false, false);
  dialog.dock();
}

/** Takes the dock's dialog away: its terminal closed, its panel and bar cleared, and the dock put away. */
function hideDialog(dock: HTMLElement | null): void {
  if (dialog.shown !== undefined) dialog.hide();
  if (dock === null) return;
  clearDialogDock(dock);
  dock.hidden = true;
}

/**
 * Presses one thing on a session's dialog (a row, a tab, a footer key). Its buttons wait while the
 * press is on its way; the node publishes the dialog that follows, and the dock draws it (or takes it
 * away when the dialog has closed). A refusal says why in the error line.
 */
async function pressDialog(session: string, press: DialogPress): Promise<void> {
  if (dialogPresses.has(session)) return;
  dialogPresses.add(session);
  draw();
  try {
    await rpc.request("session.dialogPress", { id: session, press });
  } catch (e) {
    fail("dialog", e);
  } finally {
    dialogPresses.delete(session);
    draw();
  }
}

let scheduled = false;
let anchorNext = false;
/** The most of the chat the actions waiting to be drawn ask for. */
let chatNext: ChatDraw = "none";

function dispatch(action: Action, opts: { anchor?: boolean } = {}): void {
  apply(state, action);
  if (opts.anchor) anchorNext = true;
  chatNext = widerChatDraw(chatNext, chatDraw(action));
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    const anchor = anchorNext;
    const chat = chatNext;
    anchorNext = false;
    chatNext = "none";
    draw({ anchor, chat });
  });
}

function fail(prefix: string, e: unknown): void {
  const message = e instanceof Error ? e.message : String(e);
  dispatch({ type: "error", message: `${prefix}: ${message}` });
}

// --- from the host ------------------------------------------------------------------------------

rpc.onNotification((n) => {
  switch (n.method) {
    case "host.ready": {
      const ready = n.params as HostReady;
      // The link moved with no gap (a phone onto its data channel, or back to the LAN): the node
      // knows this view as a new client now, so what the old one subscribed to is asked again.
      if (state.connected && state.client !== undefined && state.client.id !== ready.client.id) watched.clear();
      if (ready.prefs) {
        prefs = ready.prefs;
        if (!splitDrag) ui.railSplit = railSplit(prefs["railSplit"]);
        ui.lastPlace = lastPlace(prefs["newTerminal"]);
        ui.spendByProfile = prefs["spendNames"] === "profile";
        restoreViewerPrefs(prefs["viewer"]);
        restoreRemotePrefs(prefs["remoteView"]);
        restoreViewChoice(prefs["view"]);
        ui.chatScale = chatScaleFrom(prefs["chatScale"]);
        track.restore(prefs);
        pins.restore(prefs["pinsShow"]);
        sections.restore(prefs["railFolded"]);
      }
      dispatch({ type: "host.ready", params: ready });
      return;
    }
    case "host.menu":
      toggleRail();
      return;
    case "host.reveal": {
      // A note's toast pressed on the desktop: the note, where it was left in its session.
      const r = (n.params ?? {}) as { session?: unknown; seq?: unknown; note?: unknown };
      if (typeof r.session === "string" && typeof r.seq === "number" && Number.isInteger(r.seq)) reveal({ session: r.session, seq: r.seq, ...(typeof r.note === "string" ? { note: r.note } : {}) });
      return;
    }
    case "host.streamClosed": {
      const stream = (n.params as { stream?: unknown } | undefined)?.stream;
      if (typeof stream !== "string") return;
      // closed by the user while its machine is still at its sign-in screen: not opened again
      const opened = doorStreams.find((s) => s.stream === stream);
      if (opened) forgetDoorStream(opened.node);
      const before = ui.remoteView;
      ui.remoteView = remoteViewStep(before, { type: "ended", stream });
      if (ui.remoteView !== before) draw();
      return;
    }
    case "host.mic":
      dispatch({ type: "host.mic", params: n.params as { error?: string } });
      return;
    case "host.recording":
      waves.show((n.params as { active?: unknown } | undefined)?.active === true);
      return;
    case "host.levels": {
      const levels = (n.params as { levels?: unknown } | undefined)?.levels;
      if (Array.isArray(levels)) waves.push(levels.filter((l): l is number => typeof l === "number"));
      return;
    }
    case "host.state": {
      const p = n.params as { connected: boolean };
      // The line is back: a restart asked for is done. Gone, the node let go of the button itself.
      if (p.connected) ui.restart = undefined;
      else {
        ui.talking = false;
        ui.talkLatched = undefined;
        // the stream read through the node: the host closes its page, and the panel goes
        ui.remoteView = remoteViewStep(ui.remoteView, { type: "lost" });
      }
      dispatch({ type: "host.state", params: p });
      if (p.connected) {
        void loadProfiles();
        void loadChat();
        void loadControllers();
        void loadGrants();
        void loadConnections();
        void loadNodes();
        void loadSessions();
        void loadTerminals();
        void loadTransfers();
        void loadContextOn();
        team.connected();
        lead.connected();
        pins.connected();
        sections.connected();
        talks.connected();
        track.connected();
        notes.connected();
        void loadWebTabs();
        void loadWebLinks();
        // The node forgot the watch with the line, or holds one from a view this frame
        // replaced: the tab shown opens afresh, and the watch is said again.
        openTab();
        whereNow();
      } else {
        typing(false);
        dictationGone();
        listen.disconnected();
        waves.show(false);
        tickVoice();
        stopPairingClock();
        stopLoginClock();
        stopInviteClock();
        stopGrantClock();
        watched.clear();
        ui.opening.clear();
        ui.newTerminal = undefined;
        ports.disconnected();
        team.disconnected();
        talks.disconnected();
        activeAt = 0;
      }
      return;
    }
    case "remote.state": {
      const s = n.params as RemoteState;
      dispatch({ type: "remote.state", params: s });
      // the desktop beside the view stopped sharing: its stream ended there, and the panel goes
      if (ui.remoteView?.node === s.node && s.host.status === "off") closeBeside();
      reopenDoorStreams();
      return;
    }
    case "account.state":
      dispatch({ type: "account.state", params: n.params as AccountState });
      if ((n.params as AccountState).subject !== undefined) stopLoginClock();
      return;
    case "direct.state":
      dispatch({ type: "direct.state", params: n.params as DirectState });
      return;
    case "port.state":
      ports.notification(n.method, n.params);
      return;
    case "update.state":
      dispatch({ type: "update.state", params: n.params as UpdateState });
      return;
    case "node.state": {
      const node = n.params as CophylaNode;
      const before = state.nodes.get(node.id);
      dispatch({ type: "node.state", params: node });
      // The node this view talks to took the primary role, a moment after it started, say: what
      // only the primary keeps, refused while it claimed the role, is asked for again.
      if (node.id === state.node) {
        team.again();
        lead.again();
        pins.again();
        sections.again();
        talks.again();
        track.again();
        notes.again();
      }
      // A machine back since the profiles were asked for (as every other one is a moment after
      // this node restarted), or a harness signed in or out there: its profiles, and the usage
      // rows they name and merge by account, again.
      if (profilesStale(before, node)) profilesSoon();
      // A node that went away takes its subscription with it; it is watched again when it is back.
      // One at its sign-in screen has nothing to watch but its desktop: it is watched once it is itself again.
      if (node.status === "online" && !node.door) void watchNode(node);
      else watched.delete(node.id);
      // a machine that joined used its invite; one that went may have been removed
      if (!nodeGrant(state, node.id)) grantsSoon();
      // the node's row follows its switch for this network: what Devices says of it, again
      if (ui.devices) lanSoon();
      // a stream its door served opens again once Cophyla holds its desktop there
      reopenDoorStreams();
      return;
    }
    case "metrics.sample":
      dispatch({ type: "metrics.sample", params: n.params as MetricsSample });
      return;
    case "chat.message":
      dispatch({ type: "chat.message", params: n.params as { message: Message } });
      return;
    case "chat.delta":
      dispatch({ type: "chat.delta", params: n.params as { message: string; block: number; delta: ContentBlock } });
      return;
    case "chat.retract":
      dispatch({ type: "chat.retract", params: n.params as { message: string } });
      return;
    case "chat.progress":
      dispatch({ type: "chat.progress", params: n.params as { turn?: TurnProgress } });
      return;
    case "assistant.state":
      dispatch({ type: "assistant.state", params: n.params as AssistantState });
      return;
    case "task.state":
      dispatch({ type: "task.state", params: n.params as Task });
      return;
    case "voice.state": {
      const p = n.params as { state: VoiceState; client?: string; unheard?: VoiceUnheard; limit?: number; stopped?: VoiceStopped };
      // this view's utterance is over: a dictation whose words never came leaves its field as it was
      if (p.state === "idle" && (p.client === undefined || p.client === state.client?.id)) dictationGone();
      // A tapped press the node ended itself (its limit): it no longer listens, and the talk and send buttons are back.
      if (ui.talkLatched !== undefined && ui.talking && p.state !== "listening" && (p.client === state.client?.id || (p.state === "idle" && p.client === undefined))) {
        ui.talking = false;
        ui.talkLatched = undefined;
        if (p.state === "transcribing") transcribing();
      }
      dispatch({ type: "voice.state", params: p });
      listen.voiceState(p);
      // Why a press came to nothing shows for a while, then the row goes back to what it was.
      if (p.unheard !== undefined) {
        const at = Date.now();
        setTimeout(() => dispatch({ type: "voice.note.expired", at }), VOICE_NOTE_MS);
      }
      tickVoice();
      return;
    }
    case "voice.partial": {
      const p = n.params as VoicePartial;
      if (p.dictate) dictationHeard(p);
      dispatch({ type: "voice.partial", params: p });
      return;
    }
    case "voice.dictated":
      dictationDone(n.params as { client: string; text: string });
      return;
    case "voice.setup":
      dispatch({ type: "voice.setup", params: n.params as VoiceSetup });
      return;
    case "voice.next":
      dispatch({ type: "voice.next", params: n.params as VoiceNext });
      return;
    case "thread.state":
      dispatch({ type: "thread.state", params: n.params as Thread });
      return;
    case "session.state": {
      const s = n.params as Session;
      dispatch({ type: "session.state", params: s });
      if (s.status === "ended" && ui.kill?.session === s.id) ui.kill = undefined;
      // The session shown ended and left the rail: the chat shows, and the node hears the tab closed. A pinned one stays, closed.
      if (s.status === "ended" && ui.selected === s.id && !state.sessions.has(s.id)) {
        ui.selected = undefined;
        openTab();
      }
      return;
    }
    case "connection.state":
      dispatch({ type: "connection.state", params: n.params as Connection });
      connectionClock();
      return;
    case "transfer.state": {
      const t = n.params as Transfer;
      dispatch({ type: "transfer.state", params: t });
      // a file attached to a message landed: the message waiting for it may go
      chatFiles.sync();
      // what landed in the folder Files shows is listed there
      if (t.state === "done" && t.to.node === shownExplorer()?.node) explorerSoon();
      return;
    }
    case "terminal.state": {
      const t = n.params as Terminal;
      dispatch({ type: "terminal.state", params: t });
      terminal.state(t);
      // A terminal ended from its bar went: its tab leaves with it and the chat shows, as after Kill session.
      if (t.status === "exited" && ui.end?.terminal === t.id) {
        ui.end = undefined;
        if (ui.terminal === t.id) {
          ui.terminal = undefined;
          openTab();
        }
      }
      return;
    }
    case "terminal.output":
      terminal.output(n.params as TerminalOutput);
      return;
    case "session.event": {
      const e = n.params as SessionEvent;
      dispatch({ type: "session.event", params: e });
      // Shown at its newest (or not drawn at all, its terminal in front), the tab lets go of
      // what is far above: scrolled up into, it pages back in.
      const pane = activePane(roots);
      if (pane?.dataset["session"] === e.session && (pane.dataset["mode"] !== "timeline" || (atEnd.get(pane) ?? true))) dispatch({ type: "timeline.trim", session: e.session });
      // A tool the agent ran may have written, moved or committed something: its folder, and
      // the file open in its tab, are read again once it settles.
      if (e.kind === "tool_result") {
        if (e.session === ui.selected) explorerSoon();
        viewerSoon(e.session);
      }
      return;
    }
    case "workspace.state":
    case "ask.state":
    case "audit.entry":
      dispatch({ type: n.method, params: n.params } as Action);
      return;
    case "group.state":
    case "group.posted":
    case "focus.state":
    case "teammate.state":
    case "teams.state":
    case "teams.offer":
      team.notification(n.method, n.params);
      return;
    case "lead.state":
      lead.notification(n.method, n.params);
      return;
    case "pin.state":
    case "pins.state":
      pins.notification(n.method, n.params);
      return;
    case "section.state":
      sections.notification(n.method, n.params);
      return;
    case "talk.state":
    case "talk.said":
      talks.notification(n.method, n.params);
      return;
    case "tracked.state":
    case "tracker.state":
      track.notification(n.method, n.params);
      return;
    case "note.state":
    case "notes.state":
      notes.notification(n.method, n.params);
      return;
    case "webtab.state": {
      const tab = n.params as WebTab;
      foldWebTab(ui.web, tab);
      if (tab.closed) webPanel.forget(tab.id);
      draw();
      return;
    }
    case "webtabs.state":
      foldWebLinks(ui.web, n.params as WebTabsSettings);
      return;
    default:
      return;
  }
});

// --- to the host ----------------------------------------------------------------------------------

/**
 * The node's live sessions, asked for as the line comes back: the node sends each live one
 * again, but one that ended while the line was down (a phone in a pocket, a node restarted)
 * sends nothing, so what it no longer lists leaves the rail, as its `ended` would have taken it.
 */
async function loadSessions(): Promise<void> {
  if (!state.scopes.includes("sessions:read")) return;
  try {
    const { sessions } = await rpc.request<{ sessions: Session[] }>("session.list", {});
    dispatch({ type: "sessions.live", ids: sessions.map((s) => s.id) });
    if (ui.kill !== undefined && !state.sessions.has(ui.kill.session)) ui.kill = undefined;
    // the session shown is gone: the chat shows, as when one ends while it is watched
    if (ui.selected !== undefined && !state.sessions.has(ui.selected)) {
      ui.selected = undefined;
      openTab();
    }
  } catch {
    // a node that cannot list them leaves the rail as the line left it
  }
}

/** The node's terminals; a node without tether has none, and says so quietly. */
async function loadTerminals(): Promise<void> {
  if (!state.scopes.includes("sessions:read")) return;
  try {
    const { terminals } = await rpc.request<{ terminals: Terminal[] }>("terminal.list", {});
    dispatch({ type: "terminals", terminals });
  } catch {
    dispatch({ type: "terminals", terminals: [] });
  }
}

/** Every machine's transfers, under Transfers; a node too old to list them has none. */
async function loadTransfers(): Promise<void> {
  if (!state.scopes.includes("terminal")) return;
  try {
    const { transfers } = await rpc.request<{ transfers: Transfer[] }>("transfer.list", {});
    dispatch({ type: "transfers", transfers });
    // one that landed while the link was down: a message waiting for it goes now
    chatFiles.sync();
  } catch {
    dispatch({ type: "transfers", transfers: [] });
  }
}

/** Whether the node shows the brain's context: the Context button is there only then, and any refusal hides it. */
async function loadContextOn(): Promise<void> {
  let on: boolean;
  try {
    await rpc.request("brain.context", { check: true });
    on = true;
  } catch {
    on = false;
  }
  if (ui.contextOn === on) return;
  ui.contextOn = on;
  if (!on) ui.contextOpen = false;
  draw();
}

/** Lays what the chat's session is told over the conversation, asked for afresh, or takes it away on a second press. */
function toggleContext(): void {
  if (ui.contextOpen) return closeContext();
  ui.devices = undefined;
  ui.contextOpen = true;
  draw();
  contextView.focus();
}

function closeContext(): void {
  if (!ui.contextOpen) return;
  ui.contextOpen = false;
  draw();
}

/** Whether the chat is the pane that shows: no session's tab, no terminal's and no group's is. */
function chatShown(): boolean {
  return ui.selected === undefined && ui.terminal === undefined && ui.group === undefined;
}

/**
 * The context lies in the chat's pane while the user has it open and the chat shows: another
 * tab takes it away with the chat, and the chat brings it back, asked for afresh, since the
 * brain's window will have moved on.
 */
function syncContext(): void {
  const shown = ui.contextOpen === true && ui.contextOn === true && chatShown() && chatTerminal(state, ui) === undefined;
  if (shown && !contextView.shown) contextView.show(roots.chat);
  else if (!shown && contextView.shown) contextView.hide();
}

/**
 * Lays Devices over the panes, the context put away; on a phone the rail goes, so it shows.
 * Opened from a machine's or a phone's line (`focus`, `node:<id>` or `phone:<id>`), it scrolls
 * to that card and marks it a moment; from its link, it opens at its top.
 */
function openDevices(focus?: string): void {
  // Devices lies over the panes: the context, under it, goes (the draw below takes it away), and so do New group and Teammates.
  ui.contextOpen = false;
  team.closeOverlay();
  const opening = ui.devices === undefined;
  ui.devices ??= { errorsAt: state.errorsSeen };
  putRailAway();
  void loadLan();
  // what listens on each machine, read again as the page opens
  if (opening) ports.devicesOpened();
  draw();
  const body = roots.devices.querySelector<HTMLElement>(".devices-body");
  const [kind, id] = focus?.split(/:(.*)/) ?? [];
  const target =
    kind === "node" && id
      ? roots.devices.querySelector<HTMLElement>(`.node-card[data-node="${id}"]`)
      : kind === "phone" && id
        ? roots.devices.querySelector<HTMLElement>(`.controller[data-controller="${id}"]`)
        : kind === "connections"
          ? roots.devices.querySelector<HTMLElement>(".devices-connections")
          : null;
  if (!target) {
    if (body) body.scrollTop = 0;
    body?.focus({ preventScroll: true });
    return;
  }
  target.scrollIntoView({ block: "start" });
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.dataset["flash"] = "1";
  setTimeout(() => delete target.dataset["flash"], 1200);
}

/** Takes Devices away; the focus goes back to its link in the rail when the rail shows. */
function closeDevices(refocus = false): void {
  if (!ui.devices) return;
  ui.devices = undefined;
  draw();
  if (refocus && railShown()) roots.tabs.querySelector<HTMLButtonElement>(".status-devices:not([hidden])")?.focus();
}

/**
 * Opens New terminal's menu, or closes it on a second press. The workspaces, every node's,
 * are asked of the node as it opens: the rows the view holds carry the activity they had when
 * it connected, since a row that moved only that is not sent again, and the menu's order is
 * the activity's.
 */
async function toggleNewTerminal(): Promise<void> {
  if (!state.scopes.includes("terminal")) return;
  if (ui.newTerminal) return closeNewTerminal();
  const menu: TerminalMenu = {};
  ui.newTerminal = menu;
  draw();
  // The field takes the typing at once, except on a phone, where it would bring up the keyboard.
  if (!phone.matches) roots.tabs.querySelector<HTMLInputElement>(".new-terminal-filter")?.focus();
  let workspaces: Iterable<Workspace>;
  try {
    workspaces = state.scopes.includes("sessions:read") ? (await rpc.request<{ workspaces: Workspace[] }>("workspace.list", {})).workspaces : [];
  } catch {
    // The rows from the connect still name the places, in an older order.
    workspaces = state.workspaces.values();
  }
  if (ui.newTerminal !== menu) return;
  menu.workspaces = [...workspaces];
  draw();
}

/** What is typed into New terminal's field: the places it leaves, the first of them to Enter. */
function filterNewTerminal(text: string): void {
  const menu = ui.newTerminal;
  if (!menu) return;
  menu.filter = text;
  menu.active = 0;
  menu.error = undefined;
  draw();
}

/** The arrow keys in New terminal's field: the row they are on moves, and stays in view. */
function stepNewTerminal(by: number): void {
  const menu = ui.newTerminal;
  const rows = roots.tabs.querySelectorAll<HTMLElement>(".new-terminal-place");
  if (!menu || rows.length === 0) return;
  menu.active = Math.min(Math.max((menu.active ?? 0) + by, 0), rows.length - 1);
  draw();
  rows[menu.active]?.scrollIntoView({ block: "nearest" });
}

function closeNewTerminal(): void {
  ui.newTerminal = undefined;
  draw();
}

/**
 * Change view, from the ⋮ menu: the host lays its view picker over the frame, and what is
 * picked there replaces this view. An older host has no picker, and the menu says so.
 */
async function changeView(): Promise<void> {
  ui.railMenu = undefined;
  draw();
  try {
    await rpc.request("host.chooseView", {});
  } catch (e) {
    const unsupported = e instanceof ViewRpcError && e.code === "unsupported";
    ui.railMenu = { note: unsupported ? "This app cannot change views yet: update it." : `Change view: ${e instanceof Error ? e.message : String(e)}` };
    draw();
  }
}

/**
 * Restart chat agent, from the ⋮ menu: the node ends the agent session the chat runs in and
 * starts it again where it was. The menu stays open until it answers, and says why when it
 * could not.
 */
async function restartChat(): Promise<void> {
  if (ui.chatRestarting) return;
  ui.chatRestarting = true;
  ui.railMenu = {};
  draw();
  try {
    const r = await rpc.request<{ state?: AssistantState }>("assistant.restart", {});
    if (r.state) dispatch({ type: "assistant.state", params: r.state });
    ui.railMenu = undefined;
  } catch (e) {
    const unsupported = e instanceof ViewRpcError && e.code === "unsupported";
    ui.railMenu = { note: unsupported ? "The chat agent cannot be restarted from here yet: update the app and the node." : `Restart chat agent: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    ui.chatRestarting = false;
    draw();
  }
}

/**
 * The rail's update note. Update asks the node to restart into the staged release once nothing
 * waits on it (`whenIdle`): idle, it restarts at once; busy, the node's `update.state` says on
 * what, and the note offers Update now, which does not wait, and Cancel. Either way the node's
 * last `update.state` says it is restarting, which the note shows until the node is back on the
 * new version. A refusal says why under the note.
 */
async function applyUpdate(kind: "update" | "now" | "cancel"): Promise<void> {
  const note = selectUpdateNote(state);
  if (!note || ui.update?.pending) return;
  ui.update = { pending: kind };
  draw();
  const params = kind === "cancel" ? { component: "platform", cancel: true } : kind === "now" ? { component: "platform", force: true } : { component: "platform", whenIdle: true };
  try {
    await rpc.request<{ waiting?: string[] }>("update.apply", params);
    ui.update = {};
  } catch (e) {
    ui.update = { note: `Not updated: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    draw();
  }
}

/**
 * Settings, from the ⋮ menu: the host lays its settings over the frame — which account agents
 * start under, and with what — at `page` when one is named (the rail's Usage opens its page;
 * an older host opens where it was). An older host has none, and the menu says so.
 */
async function openSettings(page?: string): Promise<void> {
  ui.railMenu = undefined;
  draw();
  try {
    await rpc.request("host.settings", page ? { page } : {});
  } catch (e) {
    const unsupported = e instanceof ViewRpcError && e.code === "unsupported";
    ui.railMenu = { note: unsupported ? "This app can't show settings yet: update it." : `Settings: ${e instanceof Error ? e.message : String(e)}` };
    draw();
  }
}

/**
 * Starts a shell in one of New terminal's places, on the machine the place is on, and shows it:
 * in a workspace's folder, the user's home there, or a folder picked or typed there (`cwd`).
 * From the menu (`row`, the key of the row picked) the row says Starting… and the menu says what
 * went wrong; from + at once (`row` undefined), + waits. The place is kept for +.
 */
async function newTerminal(place: string, cwd?: string, row?: string): Promise<void> {
  const menu = row !== undefined ? ui.newTerminal : undefined;
  if (!state.scopes.includes("terminal") || (row !== undefined && !menu) || ui.quickStarting || ui.newTerminal?.starting !== undefined) return;
  if (menu) {
    menu.starting = row;
    menu.error = undefined;
  } else ui.quickStarting = true;
  draw();
  try {
    const { terminal: t } = await rpc.request<{ terminal: Terminal }>("terminal.spawn", spawnParams(state, place, cwd));
    if (menu && ui.newTerminal === menu) ui.newTerminal = undefined;
    rememberPlace(cwd !== undefined ? { place, cwd } : { place });
    dispatch({ type: "terminal.state", params: t });
    selectTerminal(t.id);
  } catch (e) {
    const words = `The terminal did not start: ${e instanceof Error ? e.message : String(e)}`;
    // said in the menu, where the place was picked (in the picker for a folder picked there), while it is open
    if (menu && ui.newTerminal === menu) {
      if (menu.browse) menu.browse.error = words;
      else menu.error = words;
    } else fail("terminal", e);
  } finally {
    if (menu) menu.starting = undefined;
    else ui.quickStarting = false;
    draw();
  }
}

/** Where a terminal started from here, kept on the device for +. */
function rememberPlace(place: LastPlace): void {
  ui.lastPlace = place;
  prefs = { ...prefs, newTerminal: place };
  void rpc.request("host.savePrefs", { prefs }).catch(() => {});
}

/** Other folder…: the picker in place of the places, on that machine, at the folder it last showed there or the home. */
function browseFolders(node: string, name: string): void {
  const menu = ui.newTerminal;
  if (!menu || menu.starting !== undefined) return;
  menu.browse = { node, name };
  draw();
  if (!phone.matches) roots.tabs.querySelector<HTMLInputElement>(".folder-path")?.focus();
  void openFolder(ui.folderAt.get(node));
}

/**
 * Lists a folder of the picker's machine: one picked, typed, or the home without a path. One
 * that cannot be listed says why and leaves the folder shown as it was. New terminal's picker
 * or Send to…'s, which `send` says.
 */
async function openFolder(path: string | undefined, send = false): Promise<void> {
  if (send) {
    const b = ui.fileMenu?.send?.browse;
    if (b) await listFolder(b, path, () => ui.fileMenu?.send?.browse, roots.app.querySelector<HTMLElement>(".file-menu .folder-list"));
    return;
  }
  const b = ui.newTerminal?.browse;
  if (!b) return;
  await listFolder(b, path, () => ui.newTerminal?.browse, roots.tabs.querySelector<HTMLElement>(".new-terminal-menu .folder-list"));
  if (b.listing && ui.newTerminal?.browse === b) ui.folderAt.set(b.node, b.listing.path);
}

/** Lists a folder into a picker, `b`, while it is still the picker shown (`current`); the list scrolls back to its top. */
async function listFolder(b: FolderBrowse, path: string | undefined, current: () => FolderBrowse | undefined, list: HTMLElement | null): Promise<void> {
  b.loading = path ?? "~";
  b.error = undefined;
  draw();
  try {
    const listing = await rpc.request<FolderPick>("terminal.folders", { ...(b.node !== state.node ? { node: b.node } : {}), ...(path !== undefined ? { path } : {}) });
    if (current() !== b || b.loading !== (path ?? "~")) return;
    b.listing = listing;
  } catch (e) {
    if (current() !== b || b.loading !== (path ?? "~")) return;
    const unsupported = e instanceof ViewRpcError && e.code === "unsupported";
    b.error = unsupported && !b.listing ? "This app or that computer cannot list folders yet: update it." : e instanceof Error ? e.message : String(e);
  }
  b.loading = undefined;
  draw();
  list?.scrollTo({ top: 0 });
}

/** Back from the picker to the places. */
function closeFolders(): void {
  const menu = ui.newTerminal;
  if (!menu?.browse) return;
  menu.browse = undefined;
  draw();
  if (!phone.matches) roots.tabs.querySelector<HTMLInputElement>(".new-terminal-filter")?.focus();
}

/**
 * Ends a bare terminal's program once the user confirmed: Ending… shows until its
 * `terminal.state` says it exited and takes the tab away; a refusal puts End back and says why.
 */
async function endTerminal(id: string): Promise<void> {
  ui.end = { terminal: id, phase: "ending" };
  draw();
  try {
    await rpc.request("terminal.close", { terminal: id, end: true });
  } catch (e) {
    if (ui.end?.terminal === id) ui.end = undefined;
    fail("end", e);
  }
  draw();
}

/** The phones paired with this node, for the rail. */
async function loadControllers(): Promise<void> {
  if (!state.scopes.includes("controllers")) return;
  try {
    const { controllers } = await rpc.request<{ controllers: Controller[] }>("controller.list", {});
    dispatch({ type: "controllers", controllers });
  } catch (e) {
    fail("controllers", e);
  }
}

/**
 * Opens a pairing window and shows its code. The panel counts down, so it is re-rendered
 * every second until the code is spent or runs out.
 */
async function pair(): Promise<void> {
  if (!state.scopes.includes("controllers")) return;
  try {
    const offer = await rpc.request<PairingOffer>("pair.start", {});
    dispatch({ type: "pairing", offer });
    startPairingClock();
  } catch (e) {
    fail("pair", e);
  }
}

let pairingClock: ReturnType<typeof setInterval> | undefined;

let voiceClock: ReturnType<typeof setTimeout> | undefined;

/**
 * The voice row's countdown: once an utterance being heard is within `countdownFrom` of its
 * limit, the row is drawn again on each second it has left, and not before or after.
 */
function tickVoice(): void {
  if (voiceClock !== undefined) clearTimeout(voiceClock);
  voiceClock = undefined;
  const row = state.voice;
  if (row?.state !== "listening" || row.limit === undefined) return;
  const now = Date.now();
  const startsIn = row.at + (row.limit - countdownFrom(row.limit)) * 1000 - now;
  const wait = startsIn > 0 ? startsIn : 1000 - ((now - row.at) % 1000);
  voiceClock = setTimeout(() => {
    voiceClock = undefined;
    draw();
    tickVoice();
  }, wait);
}

function startPairingClock(): void {
  stopPairingClock();
  pairingClock = setInterval(() => {
    if (!state.pairing || state.pairing.expiresAt <= Date.now()) {
      stopPairingClock();
      // A window that ran out closes itself, and whatever paired shows up in the list.
      if (state.pairing && state.pairing.expiresAt <= Date.now()) dispatch({ type: "pairing" });
      void loadControllers();
      return;
    }
    draw();
  }, 1000);
}

function stopPairingClock(): void {
  if (pairingClock !== undefined) clearInterval(pairingClock);
  pairingClock = undefined;
}

/**
 * Starts the device-code login and shows its code. The daemon opens the browser for the
 * desktop app; on a phone the card offers the address. The card counts down until the
 * code is used (the node then says who signed in) or runs out.
 */
async function login(): Promise<void> {
  if (!state.scopes.includes("account")) return;
  try {
    const offer = await rpc.request<LoginOffer>("account.login", {});
    dispatch({ type: "login", offer });
    startLoginClock();
  } catch (e) {
    fail("login", e);
  }
}

let loginClock: ReturnType<typeof setInterval> | undefined;

function startLoginClock(): void {
  stopLoginClock();
  loginClock = setInterval(() => {
    if (!state.login || state.login.expiresAt <= Date.now()) {
      stopLoginClock();
      if (state.login && state.login.expiresAt <= Date.now()) dispatch({ type: "login" });
      return;
    }
    draw();
  }, 1000);
}

function stopLoginClock(): void {
  if (loginClock !== undefined) clearInterval(loginClock);
  loginClock = undefined;
}

async function logout(): Promise<void> {
  if (!state.scopes.includes("account")) return;
  try {
    await rpc.request("account.logout", {});
  } catch (e) {
    fail("logout", e);
  }
}

// --- the cloud backup -------------------------------------------------------------------------

/**
 * The passphrase form's submit: turning the backup on (carrying an existing one on, or
 * starting over with `replace`), or restoring the server's backup onto this node. A restore
 * and a start-over each ask once more here, since either replaces data. The passphrase
 * never touches the view's state: it goes straight from the form to the request.
 */
async function submitBackup(form: HTMLFormElement): Promise<void> {
  if (!state.scopes.includes("account") || ui.backupBusy) return;
  const mode = ui.backupForm;
  if (!mode) return;
  const pass = form.querySelector<HTMLInputElement>(".backup-pass")!;
  const again = form.querySelector<HTMLInputElement>(".backup-pass-again")!;
  const passphrase = pass.value;
  if (!passphrase) return;
  if (mode !== "restore" && passphrase !== again.value) {
    again.setCustomValidity("the two do not match");
    again.reportValidity();
    again.setCustomValidity("");
    return;
  }
  if (mode === "restore" && !window.confirm("Replace the memory, prompts, chat, tasks and editable files on this computer with the backup?")) return;
  if (mode === "replace" && !window.confirm("Drop the backup on the server and make a new one from this computer?")) return;
  ui.backupBusy = true;
  draw();
  try {
    if (mode === "restore") await rpc.request("backup.restore", { passphrase });
    else await rpc.request("backup.enable", { passphrase, ...(mode === "replace" ? { replace: true } : {}) });
    pass.value = "";
    again.value = "";
    ui.backupForm = undefined;
  } catch (e) {
    fail(mode === "restore" ? "restore" : "backup", e);
  } finally {
    ui.backupBusy = false;
    draw();
  }
}

/** A node's direct connections switched on or off; its `direct.state` says how it went. */
async function directSwitch(node: string, on: boolean): Promise<void> {
  if (!state.scopes.includes("account") || ui.directBusy!.has(node)) return;
  ui.directBusy!.add(node);
  draw();
  try {
    await rpc.request(on ? "direct.enable" : "direct.disable", { node });
  } catch (e) {
    fail("direct connections", e);
  } finally {
    ui.directBusy!.delete(node);
    draw();
  }
}

/** A machine's Claude sessions that skip prompts let other agents' messages in, or hold them again; the machine's row says how it went. */
async function acceptAgents(node: string, on: boolean): Promise<void> {
  if (!state.scopes.includes("sessions:write") || ui.agentsBusy!.has(node)) return;
  ui.agentsBusy!.add(node);
  draw();
  try {
    await rpc.request("agents.accept", { node, on });
  } catch (e) {
    fail("agent messages", e);
  } finally {
    ui.agentsBusy!.delete(node);
    draw();
  }
}

async function backupOff(): Promise<void> {
  if (!state.scopes.includes("account") || ui.backupBusy) return;
  const forget = window.confirm("Also drop the backup on the server? OK drops it; Cancel keeps it there, in case this computer turns it on again.");
  ui.backupBusy = true;
  draw();
  try {
    await rpc.request("backup.disable", forget ? { forget: true } : {});
  } catch (e) {
    fail("backup", e);
  } finally {
    ui.backupBusy = false;
    draw();
  }
}

/** Forgets a phone: shown at once, then confirmed by the platform's list. */
async function revokeController(id: string): Promise<void> {
  dispatch({ type: "controller.removed", id });
  try {
    await rpc.request("controller.revoke", { id });
  } catch (e) {
    fail("revoke", e);
  }
  void loadControllers();
}

// --- connections: this user's agents joined to other people's ---------------------------------

/** Every connection this user has, and the codes still open. */
async function loadConnections(): Promise<void> {
  if (!state.scopes.includes("controllers")) return;
  try {
    const { connections } = await rpc.request<{ connections: Connection[] }>("connection.list", {});
    dispatch({ type: "connections", connections });
    connectionClock();
  } catch (e) {
    fail("connections", e);
  }
}

let connectionTimer: ReturnType<typeof setInterval> | undefined;

/** While a code shows or one is open, its countdown moves every second; nothing else needs a clock. */
function connectionClock(): void {
  const ticking = state.connectionCode !== undefined || [...state.connections.values()].some((c) => c.state === "pending");
  if (ticking && connectionTimer === undefined) connectionTimer = setInterval(() => state.connected && draw(), 1000);
  if (!ticking && connectionTimer !== undefined) {
    clearInterval(connectionTimer);
    connectionTimer = undefined;
  }
}

/** The session a form is for: the one whose header it is under, or the one picked in Devices. */
const chosenSession = (form: HTMLFormElement): string => form.dataset["session"] ?? field(form, "session");
/** A form in a session's Connect panel rather than Devices'. */
const inHead = (form: HTMLFormElement): boolean => form.classList.contains("session-connect-form");

/** A code for one of this user's sessions, shown where it was asked for until Done or until it is used. */
async function makeConnectionCode(form: HTMLFormElement): Promise<void> {
  const session = chosenSession(form);
  if (!session) return;
  const only = field(form, "for").trim();
  ui.connectionBusy = true;
  connectionFailed(form, session, undefined);
  draw();
  try {
    const r = await rpc.request<{ connection: Connection; invite: { code: string; expiresAt: number } }>("connection.invite", { session, ...(only ? { for: only } : {}) });
    if (inHead(form)) {
      if (ui.headConnect?.session === session) ui.headConnect = { ...ui.headConnect, made: r.connection.id };
    } else ui.connectionForm = undefined;
    ui.connectionCopied = undefined;
    form.reset();
    dispatch({ type: "connection.state", params: r.connection });
    dispatch({ type: "connection.code", code: { id: r.connection.id, code: r.invite.code, expiresAt: r.invite.expiresAt, ...(only ? { for: only } : {}) } });
    connectionClock();
  } catch (e) {
    connectionFailed(form, session, e);
    fail("connection", e);
  } finally {
    ui.connectionBusy = false;
    draw();
  }
}

/** Another person's code, used for one of this user's sessions. */
async function useConnectionCode(form: HTMLFormElement): Promise<void> {
  const session = chosenSession(form);
  const code = field(form, "code").trim();
  if (!session || !code) return;
  ui.connectionBusy = true;
  connectionFailed(form, session, undefined);
  draw();
  try {
    const r = await rpc.request<{ connection: Connection }>("connection.accept", { session, code });
    if (inHead(form)) {
      if (ui.headConnect?.session === session) ui.headConnect = { ...ui.headConnect, made: r.connection.id };
    } else ui.connectionForm = undefined;
    form.reset();
    dispatch({ type: "connection.state", params: r.connection });
  } catch (e) {
    connectionFailed(form, session, e);
    fail("connection", e);
  } finally {
    ui.connectionBusy = false;
    draw();
  }
}

/** Says why a form's try failed beside the form it came from (the header's panel or Devices'), or clears it as a new try starts. */
function connectionFailed(form: HTMLFormElement, session: string, e: unknown): void {
  const words = e === undefined ? undefined : connectionFailure(e instanceof ViewRpcError ? e.code : undefined, e instanceof Error ? e.message : String(e));
  if (inHead(form)) {
    if (ui.headConnect?.session !== session) return;
    const { error: _old, ...rest } = ui.headConnect;
    ui.headConnect = words === undefined ? rest : { ...rest, error: words };
  } else if (words === undefined) delete ui.connectionError;
  else ui.connectionError = words;
}

async function endConnection(id: string): Promise<void> {
  try {
    await rpc.request("connection.end", { id });
  } catch (e) {
    fail("connection", e);
  }
  void loadConnections();
}

/** The open Connect panel's first field: the login for a code, or the box their code goes in. */
function focusHeadConnect(): void {
  const open = ui.headConnect;
  if (!open) return;
  const panel = document.querySelector<HTMLElement>(`.session[data-session="${open.session}"] .session-connect`);
  panel?.querySelector<HTMLElement>(open.mode === "invite" ? ".session-connect-for" : ".session-connect-code-input")?.focus();
}

async function copyConnectionCode(): Promise<void> {
  const code = state.connectionCode;
  if (!code) return;
  let ok = false;
  try {
    await navigator.clipboard.writeText(code.code);
    ok = true;
  } catch {
    const box = document.querySelector<HTMLTextAreaElement>(ui.headConnect?.made === code.id ? `.session[data-session="${ui.headConnect.session}"] .session-connect-code .invite-text` : ".connection-code-panel .invite-text");
    if (box) {
      box.focus();
      box.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
    }
  }
  ui.connectionCopied = { id: code.id, ok };
  draw();
}

// --- grants: invites for machines and phones, joining and leaving ------------------------------

/** Every grant this node keeps: the machines' roles and ends, the phones' access, the invites still open. */
async function loadGrants(): Promise<void> {
  if (!state.scopes.includes("controllers")) return;
  try {
    const { grants } = await rpc.request<{ grants: Grant[] }>("grant.list", {});
    dispatch({ type: "grants", grants });
    // an invite on show or still open counts down, and is asked after until it is used
    if (state.invite || state.browserKey || [...state.grants.values()].some((g) => g.status === "pending")) startGrantClock();
    else stopGrantClock();
  } catch (e) {
    fail("grants", e);
  }
}

let grantsTimer: ReturnType<typeof setTimeout> | undefined;

/** The grants again in a moment: several node rows at once ask once. */
function grantsSoon(): void {
  if (grantsTimer !== undefined || !state.scopes.includes("controllers")) return;
  grantsTimer = setTimeout(() => {
    grantsTimer = undefined;
    void loadGrants();
  }, 500);
}

let grantClock: ReturnType<typeof setInterval> | undefined;
let grantTicks = 0;

/** While an invite shows or is open, its countdown moves every second, and the grants are asked again every five: nothing says one was used. */
function startGrantClock(): void {
  if (grantClock !== undefined) return;
  grantTicks = 0;
  grantClock = setInterval(() => {
    if (!state.connected) return;
    if (++grantTicks % 5 === 0) void loadGrants();
    draw();
  }, 1000);
}

function stopGrantClock(): void {
  if (grantClock !== undefined) clearInterval(grantClock);
  grantClock = undefined;
}

function openGrantForm(kind: "node" | "join" | "phone" | "browser", from: HTMLElement): void {
  ui.grantForm = kind;
  draw();
  const form = from.closest(".node-tools, .phone-tools")?.querySelector(kind === "phone" ? ".phone-invite-form" : kind === "browser" ? ".browser-invite-form" : kind === "node" ? ".node-invite-form" : ".node-join-form");
  form?.querySelector<HTMLElement>("input, textarea")?.focus();
}

const field = (form: HTMLFormElement, name: string): string => (form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value ?? "";

/** Mints an invite and shows it where it was asked for, until Done or until it is used. */
async function mintInvite(params: Record<string, unknown>): Promise<void> {
  ui.grantBusy = true;
  draw();
  try {
    const r = await rpc.request<{ grant: Grant; invite: InviteOffer }>("grant.invite", params);
    ui.grantForm = undefined;
    ui.copied = undefined;
    dispatch({ type: "invite", invite: { grant: r.grant.id, kind: r.grant.kind, name: r.grant.name, text: r.invite.text, link: r.invite.link, expiresAt: r.invite.expiresAt } });
    startGrantClock();
    void loadGrants();
  } catch (e) {
    fail("invite", e);
  } finally {
    ui.grantBusy = false;
    draw();
  }
}

function submitNodeInvite(form: HTMLFormElement): void {
  const params = nodeInviteParams({ name: field(form, "name"), role: field(form, "role") as GrantRole, end: field(form, "end") as GrantEnd });
  if ("error" in params) fail("invite", new Error(params.error));
  else void mintInvite(params);
}

function submitPhoneInvite(form: HTMLFormElement): void {
  const limit = field(form, "limit");
  const params = phoneInviteParams({ name: field(form, "name"), preset: field(form, "preset") as PhonePreset, ...(limit ? { limit } : {}), end: field(form, "end") as GrantEnd });
  if ("error" in params) fail("invite", new Error(params.error));
  else void mintInvite(params);
}

/** Mints a browser's key and shows it where it was asked for, until Done or until it is typed. */
async function mintBrowserKey(params: { name: string; session?: true } & Record<string, unknown>): Promise<void> {
  ui.grantBusy = true;
  draw();
  try {
    const r = await rpc.request<{ grant: Grant; invite: BrowserInvite }>("browser.invite", params);
    ui.grantForm = undefined;
    ui.copied = undefined;
    dispatch({ type: "browser.key", key: { grant: r.grant.id, name: r.grant.name, key: r.invite.key, address: r.invite.address, link: r.invite.link, expiresAt: r.invite.expiresAt, session: params.session === true } });
    startGrantClock();
    void loadGrants();
    void loadLan();
  } catch (e) {
    fail("key", e);
  } finally {
    ui.grantBusy = false;
    draw();
  }
}

function submitBrowserInvite(form: HTMLFormElement): void {
  const limit = field(form, "limit");
  const session = (form.elements.namedItem("session") as HTMLInputElement | null)?.checked === true;
  const params = browserInviteParams({ name: field(form, "name"), preset: field(form, "preset") as PhonePreset, ...(limit ? { limit } : {}), end: field(form, "end") as BrowserEnd, session });
  if ("error" in params) fail("key", new Error(params.error));
  else void mintBrowserKey(params);
}

/** Copy puts the key's link on the clipboard where the frame may; where it may not, the panel says to copy by hand. */
async function copyKey(): Promise<void> {
  const key = state.browserKey;
  if (!key) return;
  let ok = false;
  try {
    await navigator.clipboard.writeText(key.link);
    ok = true;
  } catch {
    ok = false;
  }
  ui.copied = { grant: key.grant, ok };
  draw();
}

/**
 * How the node this client's socket is on stands on its own network, for Devices. A node from
 * before it said has nothing to say, and Devices shows nothing of it.
 */
async function loadLan(): Promise<void> {
  if (!state.scopes.includes("controllers")) return;
  try {
    dispatch({ type: "lan", lan: await rpc.request<LanState>("lan.info", {}) });
  } catch {
    dispatch({ type: "lan" });
  }
}

let lanTimer: ReturnType<typeof setTimeout> | undefined;

/** The same in a moment: several rows of the node at once ask once. */
function lanSoon(): void {
  if (lanTimer !== undefined) return;
  lanTimer = setTimeout(() => {
    lanTimer = undefined;
    void loadLan();
  }, 500);
}

/** Turns the node's access on this network on or off; its answer is how it stands from then on. */
async function setLan(on: boolean): Promise<void> {
  if (ui.lanBusy) return;
  ui.lanBusy = true;
  draw();
  try {
    dispatch({ type: "lan", lan: await rpc.request<LanState>(on ? "lan.enable" : "lan.disable", {}) });
    void loadControllers();
  } catch (e) {
    fail("this network", e);
  } finally {
    ui.lanBusy = false;
    draw();
  }
}

/** Copy puts the invite's text on the clipboard where the frame may, and otherwise selects it for the user to copy. */
async function copyInvite(): Promise<void> {
  const invite = state.invite;
  if (!invite) return;
  let ok = false;
  try {
    await navigator.clipboard.writeText(invite.text);
    ok = true;
  } catch {
    const box = document.querySelector<HTMLTextAreaElement>(".invite-panel .invite-text");
    if (box) {
      box.focus();
      box.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
    }
  }
  ui.copied = { grant: invite.grant, ok };
  draw();
}

/** Cancels an invite still open, or takes a phone's or a machine's grant away: shown at once, then confirmed by the list. */
async function revokeGrant(id: string): Promise<void> {
  dispatch({ type: "grant.removed", id });
  try {
    await rpc.request("grant.revoke", { id });
  } catch (e) {
    fail("revoke", e);
  }
  void loadGrants();
  void loadControllers();
}

/** Removes a machine once the user confirmed on its card: its grant goes, and with it its link. */
async function removeNode(node: string): Promise<void> {
  const grant = nodeGrant(state, node);
  if (!grant) return;
  ui.removing = { node, phase: "removing" };
  draw();
  try {
    await rpc.request("grant.revoke", { id: grant.id });
    dispatch({ type: "grant.removed", id: grant.id });
  } catch (e) {
    fail("remove", e);
  } finally {
    ui.removing = undefined;
    draw();
  }
  void loadGrants();
  void loadNodes();
}

/** Joins the computer that made the invite, sharing the folders named, asking first, keeping the prompts here and turning the sign-in door on when asked. */
async function submitJoin(form: HTMLFormElement): Promise<void> {
  const invite = field(form, "invite").trim();
  if (!invite) return;
  const paths = joinPaths(field(form, "paths"));
  const answerHere = (form.elements.namedItem("answerHere") as HTMLInputElement | null)?.checked === true;
  const askPrimary = (form.elements.namedItem("trustPrimary") as HTMLInputElement | null)?.checked === false;
  // asked only where the box shows: a Windows machine whose Cophyla has a door
  const door = joinAsksDoor(state) && (form.elements.namedItem("door") as HTMLInputElement | null)?.checked === true;
  ui.grantBusy = true;
  draw();
  try {
    await rpc.request("node.join", { invite, ...(paths.length > 0 ? { paths } : {}), ...(answerHere ? { answerHere: true } : {}), ...(askPrimary ? { askPrimary: true } : {}), ...(door ? { door: true } : {}) });
    ui.grantForm = undefined;
    form.reset();
  } catch (e) {
    fail("join", e);
  } finally {
    ui.grantBusy = false;
    draw();
  }
  void loadNodes();
  void loadGrants();
}

/** Makes a machine the primary once the user confirmed on its card: the role moves only this way. */
async function promoteNode(node: string): Promise<void> {
  ui.promoting = { node, phase: "promoting" };
  draw();
  try {
    await rpc.request("node.promote", { id: node });
  } catch (e) {
    fail("make primary", e);
  } finally {
    ui.promoting = undefined;
    draw();
  }
  void loadNodes();
}

/** Names a machine as the user typed it on its card. */
async function renameNode(form: HTMLFormElement): Promise<void> {
  const node = form.dataset["node"];
  const name = form.querySelector<HTMLInputElement>(".node-rename-input")?.value.trim() ?? "";
  if (!node || !name) return;
  ui.renaming = { node, busy: true };
  draw();
  try {
    await rpc.request("node.rename", { id: node, name });
    ui.renaming = undefined;
  } catch (e) {
    fail("rename", e);
    ui.renaming = { node };
  }
  draw();
  void loadNodes();
}

/** Leaves the primary once the user confirmed on this node's card. */
/** Join them: this computer joins the account's machines now, after it was taken out or a join failed. */
async function joinAccount(): Promise<void> {
  if (ui.accountJoining) return;
  ui.accountJoining = true;
  draw();
  try {
    await rpc.request("node.accountJoin", {});
  } catch (e) {
    fail("join your account's machines", e);
  } finally {
    ui.accountJoining = false;
    draw();
  }
  void loadNodes();
}

async function leavePrimary(): Promise<void> {
  ui.leaving = "leaving";
  draw();
  try {
    await rpc.request("node.leave", {});
  } catch (e) {
    fail("leave", e);
  } finally {
    ui.leaving = undefined;
    draw();
  }
  void loadNodes();
  void loadGrants();
}

/**
 * Opens a node's desktop. The desktop app's node starts a viewer window and answers `{}`; a
 * phone gets a stream page, a URL or (the app, which forwards it) a path, and the host shows
 * it; the node it came from goes along. A first viewer pairs on the way, which can wait on
 * the host's ask, so the button says so meanwhile.
 */
async function openRemote(node: string): Promise<void> {
  if (!state.scopes.includes("remote") || ui.opening.has(node)) return;
  // nothing is asked of the machine when this host could not show it
  if (state.hostElsewhere !== undefined) {
    dispatch({ type: "error", message: state.hostElsewhere });
    return;
  }
  ui.opening.add(node);
  draw();
  try {
    // in a desktop browser the page is seeded as Beside's is, and shown over the whole page; its stream goes along, so closing it ends it on the node
    const result = await rpc.request<{ url?: string; path?: string; node?: string; stream?: string }>("remote.open", remoteOpenParams(node, connectEmbeds(state) ? { embed: true } : {}));
    if (result.url || result.path) {
      await rpc.request("host.open", { node, ...result });
      // a page the machine's door serves goes with the door: opened again once Cophyla is back there
      noteDoorStream(node, "page", result.stream);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    dispatch({ type: "error", message: `connect: ${connectWords(e instanceof ViewRpcError ? e.code : undefined, message)}` });
  } finally {
    ui.opening.delete(node);
    draw();
  }
}

/** What `remote.open` is told: the node, and its screen as its `remote.state` said, which the stream is sized to. */
function remoteOpenParams(node: string, more: { embed?: true } = {}): { node: string; embed?: true; display?: { width: number; height: number } } {
  const display = state.remote.get(node)?.host.display;
  return { node, ...more, ...(display ? { display } : {}) };
}

/** Opens Moonlight's own window on this machine, where its settings are: once saved there, Connect follows them. */
async function moonlightSettings(node: string): Promise<void> {
  if (!state.scopes.includes("remote")) return;
  try {
    await rpc.request("remote.open", { node, settings: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    dispatch({ type: "error", message: `Moonlight settings: ${message}` });
  }
}

/** A viewer's PIN, typed on the node's card: the host takes it once the ask is answered. */
async function pairRemote(form: HTMLFormElement): Promise<void> {
  const node = form.dataset["node"];
  const pin = form.querySelector<HTMLInputElement>(".remote-pin-code");
  const name = form.querySelector<HTMLInputElement>(".remote-pin-name");
  if (!node || !pin || !/^\d{4}$/.test(pin.value.trim())) return;
  const params: { node: string; pin: string; name?: string } = { node, pin: pin.value.trim() };
  if (name?.value.trim()) params.name = name.value.trim();
  try {
    await rpc.request("remote.pair", params);
    pin.value = "";
    if (name) name.value = "";
    dispatch({ type: "remote.pin" });
  } catch (e) {
    fail("pair", e);
  }
}

/** A code for a phone from the node's host, shown on its card and counted down. */
async function inviteRemote(node: string): Promise<void> {
  try {
    const r = await rpc.request<Omit<RemoteInvite, "node">>("remote.invite", { node });
    dispatch({ type: "remote.invite", invite: { node, ...r } });
    startInviteClock();
  } catch (e) {
    fail("invite", e);
  }
}

/** Restarts the daemon this app is connected to; a busy one says what it would cut off, and the user may go ahead. */
async function restartNode(force: boolean): Promise<void> {
  ui.restart = { phase: "asking" };
  draw();
  try {
    await rpc.request("node.restart", force ? { force: true } : {});
    ui.restart = { phase: "restarting" };
  } catch (e) {
    const reasons = e instanceof ViewRpcError && e.code === "conflict" ? (e.data as { reasons?: string[] } | undefined)?.reasons : undefined;
    ui.restart = reasons ? { phase: "busy", reasons } : undefined;
    if (!reasons) fail("restart", e);
  }
  draw();
}

/** Ends a browser's session on a node, or unpairs apps from its host, one after another; the node's next `remote.state` shows it. */
async function revokeViewers(node: string, viewers: string[]): Promise<void> {
  for (const viewer of viewers) {
    try {
      await rpc.request("remote.revoke", { node, viewer });
    } catch (e) {
      fail("forget", e);
      return;
    }
  }
}

let inviteClock: ReturnType<typeof setInterval> | undefined;

/** The phone code counts down; once it has run out it says so until Done. */
function startInviteClock(): void {
  stopInviteClock();
  inviteClock = setInterval(() => {
    const invite = state.remoteInvite;
    if (!invite || invite.expiresAt === undefined) {
      stopInviteClock();
      return;
    }
    draw();
    if (invite.expiresAt <= Date.now()) stopInviteClock();
  }, 1000);
}

function stopInviteClock(): void {
  if (inviteClock !== undefined) clearInterval(inviteClock);
  inviteClock = undefined;
}

/** The nodes, then each one's readings: a subscription for what comes, and the day's spend so far. */
async function loadNodes(): Promise<void> {
  if (!state.scopes.includes("nodes")) return;
  try {
    const { nodes } = await rpc.request<{ nodes: CophylaNode[] }>("node.list", {});
    dispatch({ type: "nodes", nodes });
    for (const node of nodes) void watchNode(node);
  } catch (e) {
    fail("nodes", e);
  }
}

/** The nodes whose metrics this connection is subscribed to; a node that comes online is watched once. */
const watched = new Set<string>();
const METRICS_INTERVAL_MS = 2000;
/** Each node's latest subscription: an answer to an earlier one, overtaken by a reconnect, is dropped. */
const watchGeneration = new Map<string, number>();

/** Today starts over at local midnight: every node watched is subscribed to again, its spend summed from the new day. */
let dayTimer: ReturnType<typeof setTimeout> | undefined;
function armDay(): void {
  if (dayTimer !== undefined) clearTimeout(dayTimer);
  dayTimer = setTimeout(() => {
    dayTimer = undefined;
    for (const id of [...watched]) {
      const node = state.nodes.get(id);
      watched.delete(id);
      if (node) void watchNode(node);
    }
    armDay();
  }, untilTomorrow(Date.now()) + 1000);
}

/**
 * Subscribes to a node's samples, their processes summed per owner (all its card shows),
 * with its spend since midnight summed as the subscription starts: every token before the
 * totals is in them, every one after in the samples. The samples that land before the
 * answer are held, and counted once it arrives if the totals do not already hold them.
 */
async function watchNode(node: CophylaNode): Promise<void> {
  if (!state.connected || !state.scopes.includes("metrics:read") || node.status !== "online" || watched.has(node.id)) return;
  watched.add(node.id);
  if (dayTimer === undefined) armDay();
  const generation = (watchGeneration.get(node.id) ?? 0) + 1;
  watchGeneration.set(node.id, generation);
  dispatch({ type: "spend.loading", node: node.id });
  try {
    const { spend } = await rpc.request<{ spend?: SpendTotals }>("metrics.subscribe", { node: node.id, intervalMs: METRICS_INTERVAL_MS, processes: "owners", spend: { from: spendFrom(Date.now()) } });
    if (watchGeneration.get(node.id) !== generation) return;
    dispatch({ type: "metrics.spend", node: node.id, ...(spend ? { totals: spend } : {}) });
  } catch (e) {
    if (watchGeneration.get(node.id) !== generation) return;
    watched.delete(node.id);
    // Without the totals the samples count on from what the panel shows.
    dispatch({ type: "metrics.spend", node: node.id });
    fail("metrics", e);
  }
}

async function loadProfiles(): Promise<void> {
  if (!state.scopes.includes("nodes")) return;
  try {
    const { profiles } = await rpc.request<{ profiles: HarnessProfile[] }>("profile.list", {});
    dispatch({ type: "profiles", profiles });
  } catch (e) {
    fail("profiles", e);
  }
}

let profilesTimer: ReturnType<typeof setTimeout> | undefined;

/** The profiles asked for again in a moment: machines that come back together are asked about once. */
function profilesSoon(): void {
  if (profilesTimer !== undefined || !state.scopes.includes("nodes")) return;
  profilesTimer = setTimeout(() => {
    profilesTimer = undefined;
    // The line went meanwhile: the next connect asks anyway.
    if (state.connected) void loadProfiles();
  }, 500);
}

/** How close to the top of the chat the user scrolls before the page before it is loaded: about a screen. */
const CHAT_EDGE_PX = 300;

/**
 * The chat's messages, a page at a time: the newest on connect, on every client, so the chat is
 * full as it opens; then, as the user scrolls up to its top, the page before the earliest one
 * loaded. One request at a time, and none once the start of the chat is loaded. A page loaded
 * behind the user keeps the viewport on what it showed.
 */
async function loadChat(before?: string): Promise<void> {
  if (!state.connected || !state.scopes.includes("chat") || state.chatLoading) return;
  if (before === undefined && state.chatLoaded) return;
  if (before !== undefined && state.messagesExhausted) return;
  // A new request starts from the top: any retry still waiting is for a load that is no longer wanted.
  if (chatRetry !== undefined) clearTimeout(chatRetry);
  chatRetry = undefined;
  chatAttempts = 0;
  await fetchChat(before);
}

/** A chat load that failed and is waiting to be tried again, and how many tries it has had. */
let chatRetry: ReturnType<typeof setTimeout> | undefined;
let chatAttempts = 0;
/** How many more tries a chat load gets when its request fails on a line that is still up, before the failure is said. */
const CHAT_RETRIES = 4;

/**
 * One request for a page of the chat. A phone that moves between networks drops the request in
 * flight, and the line can be back a moment later: a failure while connected is tried again, the
 * button keeps saying Loading meanwhile, and only the last failure is said.
 */
async function fetchChat(before?: string): Promise<void> {
  dispatch({ type: "chat.loading" });
  try {
    const params: { limit: number; before?: string } = { limit: CHAT_PAGE };
    if (before !== undefined) params.before = before;
    const { threads, messages, more } = await rpc.request<{ threads: Thread[]; messages: Message[]; more: boolean }>("chat.history", params);
    chatAttempts = 0;
    dispatch({ type: "chat.loaded", threads, messages, more }, { anchor: before !== undefined });
    fillChat();
  } catch (e) {
    // Gone while the request was out: the next connect loads the chat, so there is nothing to retry or say.
    if (!state.connected) {
      dispatch({ type: "chat.failed" });
      return;
    }
    if (chatAttempts < CHAT_RETRIES) {
      chatAttempts++;
      chatRetry = setTimeout(() => {
        chatRetry = undefined;
        if (state.connected) void fetchChat(before);
      }, 500 * chatAttempts);
      return;
    }
    chatAttempts = 0;
    dispatch({ type: "chat.failed" });
    fail("chat", e);
  }
}

/**
 * Pages back while the chat is shown and does not yet fill its pane: a page of short messages on a
 * tall screen would otherwise leave the top bare and nothing to scroll to.
 */
function fillChat(): void {
  requestAnimationFrame(() => {
    const pane = roots.stream;
    if (!chatShown() || pane.clientHeight === 0) return;
    if (state.chatLoaded && !state.chatLoading && !state.messagesExhausted && pane.scrollHeight <= pane.clientHeight + CHAT_EDGE_PX) {
      void loadChat(state.oldestMessage);
    }
  });
}

/** Sends to the chat, with the paths of the files attached to it first (`prefix`): whether it went. */
async function chat(text: string, prefix = ""): Promise<boolean> {
  const parsed = parseComposer(text, state.quick);
  if (!parsed && !prefix) return false;
  const params = parsed ? { ...parsed, text: `${prefix}${parsed.text}` } : { text: prefix.trimEnd(), ...(state.quick ? { mode: "quick" as const } : {}) };
  typing(false);
  try {
    await rpc.request<{ message: string }>("chat.send", params);
    dispatch({ type: "quick.toggle", quick: false });
    return true;
  } catch (e) {
    fail("chat", e);
    return false;
  }
}

/** The chat's message that waited for its files: sent, and the field emptied of it then. */
async function chatTyped(typed: string, prefix: string): Promise<boolean> {
  const went = await chat(typed, prefix);
  const input = roots.composer.querySelector<HTMLTextAreaElement>(".composer-text");
  if (went && input && input.value === typed) {
    input.value = "";
    fitField(input);
  }
  draw();
  return went;
}

// `chat.typing` at most every TYPING_MS while the composer changes; `active: false` on send, empty input or blur.
const TYPING_MS = 2000;
let typingActive = false;
let typingSentAt = 0;

function typing(active: boolean): void {
  if (!state.connected || !state.scopes.includes("chat")) return;
  const now = Date.now();
  if (active) {
    if (typingActive && now - typingSentAt < TYPING_MS) return;
    typingActive = true;
    typingSentAt = now;
    rpc.signal("chat.typing", { active: true });
    return;
  }
  if (!typingActive) return;
  typingActive = false;
  rpc.signal("chat.typing", { active: false });
}

// Where the user is, for where the node reads replies out: whether this window is in front and
// shown, said as it changes and on every connect, and that the user acts in it, at most every ACTIVE_MS.
const ACTIVE_MS = 30_000;
let activeAt = 0;

function presence(p: { visible?: boolean; focused?: boolean; active?: boolean }): void {
  if (!state.connected || !state.scopes.includes("voice")) return;
  rpc.signal("voice.presence", p);
}

function whereNow(): void {
  presence({ visible: document.visibilityState === "visible", focused: document.hasFocus() });
}

function acted(): void {
  const now = Date.now();
  if (now - activeAt < ACTIVE_MS) return;
  activeAt = now;
  presence({ active: true });
}

window.addEventListener("focus", () => presence({ focused: true }));
window.addEventListener("blur", () => presence({ focused: false }));
document.addEventListener("visibilitychange", () => presence({ visible: document.visibilityState === "visible" }));
document.addEventListener("pointerdown", acted, true);
document.addEventListener("keydown", acted, true);

/** The last `session.watch` sent, settled once the node has it. */
let watching: Promise<void> = Promise.resolve();

/** Tells the node which session's events to stream: the tab shown, none for the chat. The list replaces the one before. */
function watch(): void {
  const params = watchParams(state, ui.selected);
  if (!params) return;
  watching = rpc.request("session.watch", params).then(
    () => undefined,
    (e: unknown) => fail("watch", e),
  );
}

/**
 * A page of an open tab's history: the newest when nothing is shown, else the one before the
 * oldest event shown. The page is read once the watch has landed, so every event is either
 * in it or streamed after it; a page that comes back after its tab closed is dropped.
 */
async function loadEarlier(session: string): Promise<void> {
  const card = state.sessions.get(session);
  if (!card || !card.open || card.loading || card.exhausted) return;
  const opened = card.opened;
  dispatch({ type: "history.loading", session });
  try {
    await watching;
    if (!card.open || card.opened !== opened) return;
    const limit = historyPage(state);
    const params: { id: string; limit: number; before?: number } = { id: session, limit };
    if (card.oldestSeq !== undefined) params.before = card.oldestSeq;
    const { events } = await rpc.request<{ events: SessionEvent[] }>("session.history", params);
    earlierFailed.delete(session);
    dispatch({ type: "history", session, opened, events, limit }, { anchor: true });
  } catch (e) {
    earlierFailed.set(session, Date.now());
    dispatch({ type: "history", session, opened, events: [], limit: 0 });
    fail("earlier", e);
  }
}

/** When a tab's last page failed to load: the timeline waits a moment before it asks again unasked, so a line that refuses is not asked on every scroll. */
const earlierFailed = new Map<string, number>();
const EARLIER_RETRY_MS = 3000;

/**
 * Pages back the timeline shown while the user is within about a screen of its top, after every
 * draw and on every scroll: a page that lands short of that, or a tab that opens on a short one,
 * brings the page before it in turn, so the user scrolling up seldom reaches the top before
 * what is above it is there. A pane showing a terminal or Messages loads nothing this way.
 */
function pageBack(): void {
  const pane = activePane(roots);
  const id = pane?.dataset["session"];
  if (!pane || id === undefined || !pane.classList.contains("session") || pane.dataset["mode"] !== "timeline") return;
  const card = state.sessions.get(id);
  if (!card || Date.now() - (earlierFailed.get(id) ?? 0) < EARLIER_RETRY_MS) return;
  if (wantsEarlier(state, card, pane)) void loadEarlier(id);
}

/**
 * The talk button, pressed and let go: `voice.ptt` on the host's own connection, dictating. The
 * host streams its microphone while the node listens to it, and what was said comes back as
 * words typed into the field beside the button pressed, for the user to send. Tapped rather
 * than held, it listens on until Stop, Stop and send or Cancel (`release`). The words go to the
 * session, group or chat whose field it was, wherever the user is by then (`Home`). Each edge
 * says when the user made it (`at`, the event's own time), so a host that captures from the
 * press records from there however late the page got to it.
 */
function talk(held: boolean, button?: HTMLButtonElement, at?: number): void {
  if ((ui.talking === true) === held) return;
  ui.talking = held;
  if (held) {
    const field = button?.closest("form")?.querySelector<HTMLTextAreaElement>("textarea");
    pressHome = field ? homeOf(field) : undefined;
    pressAt = Date.now();
    ui.talkBusy = undefined;
  } else {
    ui.talkLatched = undefined;
    // Let go: the field it began in says the words are being transcribed until they are in.
    transcribing();
  }
  draw();
  const when = at !== undefined ? { at } : {};
  rpc.request("voice.ptt", held ? { active: true, dictate: true, ...when } : { active: false, ...when }).catch((e: unknown) => {
    if (held) ui.talking = false;
    else ui.talkBusy = undefined;
    fail("talk", e);
  });
}

/** The press is over and its words are on their way: where it began, and whether Stop and send sends them. */
function transcribing(): void {
  ui.talkBusy = pressHome ? { owner: pressHome.owner, send: sendNext } : undefined;
}

/** When the talk button was pressed: let go within `TAP_MS`, it was a tap. */
let pressAt = 0;

/**
 * The talk button let go, by the pointer or the key: held a while, the listening ends there; tapped,
 * it goes on, and Cancel, Stop and Stop and send take the talk and send buttons' place beside its
 * field. Its second release (the pointer's capture let go after its `pointerup`) changes nothing.
 */
function release(at?: number): void {
  if (!ui.talking || ui.talkLatched !== undefined) return;
  const home = pressHome;
  const latches = home !== undefined && ["composer-text", "send-text", "group-text"].some((c) => home.field.classList.contains(c));
  if (!tapped(Date.now() - pressAt) || !latches) {
    talk(false, undefined, at);
    return;
  }
  // The key that tapped it leaves the focus on a button that goes: Stop takes it.
  const focused = (document.activeElement as Element | null)?.classList.contains("talk") === true;
  ui.talkLatched = { owner: home.owner, to: homeName(home) };
  draw();
  if (focused) home.field.closest("form")?.querySelector<HTMLButtonElement>(".talk-stop")?.focus();
}

/** Stop and send: the listening ends, and once its words are typed in, the field's form is sent. */
function stopAndSend(): void {
  sendNext = true;
  talk(false);
}

// --- dictation -------------------------------------------------------------------------------------

/**
 * Where a dictation's words go: the field it began in and whose that field was then (`owner`).
 * The shared send form and the group composer swap to another session's or group's draft with
 * their tab, so a session's (`session`) or a group's (`group`) words go on into its draft while
 * the field shows another's, and Stop and send sends them there.
 */
interface Home {
  field: HTMLTextAreaElement | HTMLInputElement;
  owner: string;
  session?: string;
  group?: string;
}

/** A dictation under way: its words so far, and where they are typed (the terminal takes only the whole). */
interface Dictation {
  words: string;
  home?: Home;
  splice?: Splice;
  terminal?: true;
}

/** Where the talk button pressed began: what is said goes there. */
let pressHome: Home | undefined;
let dictating: Dictation | undefined;
/** Stop and send was pressed: the dictation's words, once typed in, are sent where it began. */
let sendNext = false;

function homeOf(field: HTMLTextAreaElement | HTMLInputElement): Home {
  const session = field.classList.contains("send-text") ? field.form?.dataset["session"] : undefined;
  const group = field.classList.contains("group-text") ? field.form?.dataset["group"] : undefined;
  return { field, owner: fieldOwner(field), ...(session !== undefined ? { session } : {}), ...(group !== undefined ? { group } : {}) };
}

/** The field shows the draft the dictation began in (not another session's or group's). */
const holds = (home: Home): boolean => fieldOwner(home.field) === home.owner;

/** What is written where the dictation began: its field's, or the draft it shows no more. */
function homeText(home: Home): string {
  if (holds(home)) return home.field.value;
  if (home.session !== undefined) return state.sessions.get(home.session)?.draft ?? "";
  if (home.group !== undefined) return ui.team.drafts.get(home.group) ?? "";
  return home.field.value;
}

/** Where the dictation began, as the user knows it: the chat, a session by its tab's name, a group by its name. */
function homeName(home: Home): string {
  if (home.session !== undefined) {
    const card = state.sessions.get(home.session);
    return card ? `“${sessionLabel(card.session)}”` : "its session";
  }
  if (home.group !== undefined) {
    const group = state.groups.get(home.group);
    return group ? `“${group.name}”` : "its group";
  }
  return home.field.classList.contains("composer-text") ? "the chat" : "the field you began in";
}

const typable = (field: Element | null): field is HTMLTextAreaElement | HTMLInputElement =>
  (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type === "text")) && !field.disabled && !field.readOnly && field.offsetParent !== null;

/**
 * Where a dictation that no talk button began (a phone's bar) puts its words, fixed as its first
 * words come: the field the user was writing in, the terminal on show when it is typed into, a
 * group's post, or the chat's or the session's field. A session's Messages pane, or its terminal
 * when it is read only, gives way to its timeline and field; with nothing else, the chat's field,
 * its tab opened.
 */
function dictationPlace(): HTMLTextAreaElement | HTMLInputElement | "terminal" | undefined {
  if (typable(document.activeElement)) return document.activeElement;
  if (terminal.shown !== undefined && terminal.droppable) return "terminal";
  if (ui.group !== undefined) {
    const post = roots.groups.querySelector<HTMLTextAreaElement>(".group-text");
    if (typable(post)) return post;
  }
  if (ui.group === undefined && ui.terminal === undefined) {
    let field = composerInput();
    if (!field && ui.selected !== undefined && state.sessions.has(ui.selected)) {
      ui.modes.set(ui.selected, "timeline");
      draw();
      field = composerInput();
    }
    if (field) return field;
  }
  if (!state.scopes.includes("chat")) return undefined;
  select(undefined);
  return composerInput() ?? undefined;
}

/** A dictation's start: where the talk button pressed began (the user may have moved on since), else where its words fit now. */
function startDictation(): Dictation {
  if (pressHome?.field.isConnected) return dictationAt(pressHome);
  const place = dictationPlace();
  if (place === "terminal") return { words: "", terminal: true };
  if (!place) return { words: "" };
  return dictationAt(homeOf(place));
}

function dictationAt(home: Home): Dictation {
  const text = homeText(home);
  // at the caret when the field has the focus; at the end of what is there when it has not
  const focused = holds(home) && document.activeElement === home.field;
  const start = focused ? (home.field.selectionStart ?? text.length) : text.length;
  const end = focused ? (home.field.selectionEnd ?? start) : start;
  return { words: "", home, splice: spliceAt(text, start, end) };
}

/**
 * Puts `words` where the dictation types them, as if typed: the drafts keep them and the field
 * grows to them. A field that shows another session's or group's draft now is left alone, and
 * the words go into the draft of the one it began in, there when the user goes back.
 */
function showDictated(d: Dictation, words: string): void {
  const home = d.home;
  if (!home || !d.splice) return;
  const { value, caret } = spliced(d.splice, words);
  if (!holds(home)) {
    if (home.session !== undefined) apply(state, { type: "draft", session: home.session, text: value });
    else if (home.group !== undefined) ui.team.drafts.set(home.group, value);
    return;
  }
  const field = home.field;
  if (field.value === value) return;
  field.value = value;
  field.setSelectionRange(caret, caret);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Stop and send: what is written where the dictation began is sent there, as its Send would send it, whatever shows now. */
function sendHome(home: Home): void {
  if (holds(home)) home.field.form?.requestSubmit();
  else if (home.session !== undefined && !chatFiles.submit(home.session, homeText(home))) void send(home.session, homeText(home));
  else if (home.group !== undefined) void team.postText(home.group, homeText(home));
}

/** The words heard so far of this view's dictation: shown at the caret as they grow. */
function dictationHeard(p: VoicePartial): void {
  if (p.client !== undefined && p.client !== state.client?.id) return;
  dictating ??= startDictation();
  dictating.words = grown(dictating.words, p);
  showDictated(dictating, dictating.words);
}

/** A dictation's words, whole: typed in, and the field left for the user to read over and send. */
function dictationDone(p: { client: string; text: string }): void {
  if (p.client !== state.client?.id) return;
  const d = dictating ?? startDictation();
  dictating = undefined;
  pressHome = undefined;
  if (ui.talkBusy !== undefined) {
    ui.talkBusy = undefined;
    draw();
  }
  const said = p.text.trim() !== "";
  const sending = sendNext && said;
  sendNext = false;
  if (d.terminal) {
    terminal.paste(terminalWords(p.text));
    return;
  }
  const home = d.home;
  if (!home) {
    fail("dictation", new Error("there is nothing here to type what was said into"));
    return;
  }
  // The words go where the dictation began, though the user has moved to another session, group or the chat since.
  showDictated(d, p.text);
  const shown = holds(home) && home.field.offsetParent !== null;
  // Stop and send: what was typed and said there is sent there, as its Send would send it.
  if (sending) sendHome(home);
  // on a computer the user can read it over and press Enter; a phone's keyboard would cover the page
  else if (shown && !phone.matches) home.field.focus();
  // out of sight, the voice row says where they went
  if (!shown && said) dispatch({ type: "voice.went", to: homeName(home), sent: sending });
}

/** This view's utterance ended with no words (taken back, nothing heard), or the link went: the field as it was. */
function dictationGone(): void {
  const d = dictating;
  dictating = undefined;
  pressHome = undefined;
  sendNext = false;
  ui.talkBusy = undefined;
  if (d) showDictated(d, "");
}

/**
 * Escape while this view's utterance is heard or transcribed: `voice.ptt` with `cancel` drops
 * it unsent, whether the wake word, the talk key or the talk button began it. The button is let
 * go with it, so its own release later sends nothing.
 */
function cancelVoice(): void {
  sendNext = false;
  if (ui.talking || ui.talkBusy !== undefined) {
    ui.talking = false;
    ui.talkLatched = undefined;
    ui.talkBusy = undefined;
    draw();
  }
  rpc.request("voice.ptt", { active: false, cancel: true }).catch((e: unknown) => fail("cancel", e));
}

/** Sends to a session what was typed, with the paths of the files attached to it first (`prefix`): whether it went. */
async function send(session: string, text: string, prefix = ""): Promise<boolean> {
  const trimmed = `${prefix}${text.trim()}`.trimEnd();
  if (!trimmed) return false;
  // shown far back: the newest comes first, where what is sent lands
  if (state.sessions.get(session)?.window) await latest(session);
  const card = state.sessions.get(session);
  const asleep = card !== undefined && closedPin(state, card.session);
  if (asleep) dispatch({ type: "pin.waking", session, on: true });
  try {
    const r = await rpc.request<{ status: "queued" | "held"; ref: string }>("session.send", { id: session, text: trimmed });
    dispatch({ type: "send.result", session, ref: r.ref, text: trimmed, at: Date.now(), status: r.status });
    // The model just cleared the draft, but renderSend leaves a focused field alone, and after Enter it is focused.
    const input = document.querySelector<HTMLTextAreaElement>(`form.send[data-session="${CSS.escape(session)}"] .send-text`);
    if (input && input.value === text) {
      input.value = "";
      fitField(input);
    }
    return true;
  } catch (e) {
    fail("send", e);
    return false;
  } finally {
    if (asleep) dispatch({ type: "pin.waking", session, on: false });
  }
}

/** Answers an ask from its form: the clicked option, else what is ticked and typed. */
async function answer(askId: string, form: HTMLFormElement, clicked?: string): Promise<void> {
  const ask = state.asks.get(askId);
  if (!ask) return;
  const params = answerParams(ask, draftOf(form, clicked));
  if (!params) return;
  try {
    await rpc.request("ask.answer", params);
  } catch (e) {
    fail("answer", e);
  }
}

/**
 * Kills a session once the user confirmed: Killing… shows until its `session.state` says it
 * ended and takes the tab away; a refusal puts Kill session back and says why.
 */
async function killSession(session: string): Promise<void> {
  ui.kill = { session, phase: "killing" };
  draw();
  try {
    await rpc.request("session.stop", { id: session });
  } catch (e) {
    if (ui.kill?.session === session) ui.kill = undefined;
    fail("kill", e);
  }
  draw();
}

/** How long the pane says the tether command was copied. */
const COPIED_MS = 8000;
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

/** Sessions whose chip was pressed and whose answer is on its way: a second press waits for it. */
const focusing = new Set<string>();

/**
 * Raises the window a session runs in. Where none shows it, the node opens none (`open: false`)
 * and answers with the tether command that shows the session in a terminal of the user's own
 * (a background job attached into one first): it goes on the clipboard, and the pane says so.
 */
async function focus(session: string): Promise<void> {
  if (focusing.has(session)) return;
  focusing.add(session);
  try {
    const r = await rpc.request<{ attach?: string }>("session.focus", { id: session, open: false });
    if (r.attach) {
      const ok = await copyText(r.attach);
      ui.attachCopied = { session, command: r.attach, ok };
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => {
        ui.attachCopied = undefined;
        draw();
      }, COPIED_MS);
      draw();
    }
  } catch (e) {
    fail("focus", e);
  } finally {
    focusing.delete(session);
  }
}

/** How long an item a chip brought into view stays outlined. */
const FLASH_MS = 1500;

/**
 * A sub-agent's card in the selected session's timeline, opened, brought into view and outlined a
 * moment: from its row in the agents panel, or from the line its end left at the bottom.
 */
/** Each tab's newest page while it is on its way: `showAt` waits for it before it says how far back a point is. */
const firstPages = new Map<string, Promise<void>>();
/** Counts the points gone to: one asked for later takes over from one still loading. */
let showing = 0;

/**
 * Goes to a point in a session's chat (a note, an ask's answer), however far back: its tab
 * selected and its chat shown (its terminal or Messages showed), then the point scrolled to and
 * outlined a moment, with the steps around it unfolded. One the tab holds is there; one within
 * `REACH_BACK` of the oldest it holds comes in one page; one further back opens the tab as a
 * window around it, which pages on both ways (`pageForward`) until Jump to latest.
 */
async function showAt(session: string, seq: number): Promise<void> {
  if (!state.sessions.has(session)) return;
  const token = ++showing;
  if (ui.selected !== session || ui.terminal !== undefined || ui.group !== undefined || ui.devices !== undefined) select(session);
  const pane = (): HTMLElement | null => roots.sessions.querySelector<HTMLElement>(`.session[data-session="${CSS.escape(session)}"]`);
  if (pane()?.dataset["mode"] !== "timeline") {
    // as pressing Timeline does
    chooseView("chat", session);
    draw();
  }
  // away from the newest: nothing paged in for it is let go meanwhile
  const shown = pane();
  if (shown) atEnd.set(shown, false);
  await firstPages.get(session);
  await untilSettled(session);
  if (token !== showing || ui.selected !== session) return;
  const card = state.sessions.get(session);
  if (!card?.open) return;
  const reach = reachOf(card, seq);
  if (reach.how === "back") await loadBack(session, reach.before, reach.limit);
  else if (reach.how === "window") await openWindow(session, seq);
  if (token !== showing || ui.selected !== session) return;
  scrollToSeq(pane, seq);
}

/** Waits a moment for a page of the tab's on its way to land, so a point is judged against what it holds. */
async function untilSettled(session: string): Promise<void> {
  for (let i = 0; i < 100 && state.sessions.get(session)?.loading; i++) await new Promise((r) => setTimeout(r, 50));
}

/** The point, scrolled to and outlined, once drawn: the card at it or the nearest before it, the steps that hold it unfolded. */
function scrollToSeq(pane: () => HTMLElement | null, seq: number): void {
  requestAnimationFrame(() => {
    const timeline = pane()?.querySelector<HTMLElement>(".timeline");
    if (!timeline) return;
    let best: HTMLElement | undefined;
    let bestSeq = -1;
    for (const node of Array.from(timeline.querySelectorAll<HTMLElement>('[data-key^="e"]'))) {
      const k = Number(node.dataset["key"]!.slice(1));
      if (Number.isInteger(k) && k <= seq && k > bestSeq) {
        best = node;
        bestSeq = k;
      }
    }
    if (!best) return;
    for (let d = best.parentElement?.closest<HTMLDetailsElement>("details"); d; d = d.parentElement?.closest<HTMLDetailsElement>("details")) d.open = true;
    best.scrollIntoView({ block: "center" });
    best.dataset["flash"] = "1";
    setTimeout(() => delete best!.dataset["flash"], FLASH_MS);
  });
}

/** One page back from the oldest event a tab holds, as long as the gap to a point: `showAt`'s near case. */
async function loadBack(session: string, before: number, limit: number): Promise<void> {
  const card = state.sessions.get(session);
  if (!card?.open) return;
  const opened = card.opened;
  dispatch({ type: "history.loading", session });
  try {
    await watching;
    const { events } = await rpc.request<{ events: SessionEvent[] }>("session.history", { id: session, before, limit });
    dispatch({ type: "history", session, opened, events, limit }, { anchor: true });
  } catch (e) {
    dispatch({ type: "history", session, opened, events: [], limit: 0 });
    fail("earlier", e);
  }
}

/** A tab opened as a window around a point far back: what it showed goes, and what streams is held meanwhile. */
async function openWindow(session: string, seq: number): Promise<void> {
  const card = state.sessions.get(session);
  if (!card?.open) return;
  dispatch({ type: "window.opening", session, at: seq });
  const opened = card.opened;
  try {
    await watching;
    const { events } = await rpc.request<{ events: SessionEvent[] }>("session.history", { id: session, around: seq, limit: WINDOW_PAGE });
    dispatch({ type: "window.opened", session, opened, at: seq, events, limit: WINDOW_PAGE });
  } catch (e) {
    fail("open", e);
    // back at the newest, as the tab would open
    if (ui.selected === session && state.sessions.get(session)?.opened === opened) {
      openTab();
      draw();
    }
  }
}

/** When a windowed tab's last page forward failed: the timeline waits a moment before it asks again. */
const laterFailed = new Map<string, number>();

/**
 * Pages a windowed tab forward while the user is within about a screen of its foot, after every
 * draw and on every scroll, as `pageBack` pages back at its top.
 */
function pageForward(): void {
  const pane = activePane(roots);
  const id = pane?.dataset["session"];
  if (!pane || id === undefined || !pane.classList.contains("session") || pane.dataset["mode"] !== "timeline" || !state.connected) return;
  const card = state.sessions.get(id);
  if (!card?.window || Date.now() - (laterFailed.get(id) ?? 0) < EARLIER_RETRY_MS) return;
  if (pane.clientHeight === 0 || pane.scrollHeight - pane.scrollTop - pane.clientHeight > Math.max(300, pane.clientHeight)) return;
  void loadLater(id);
}

async function loadLater(session: string): Promise<void> {
  const card = state.sessions.get(session);
  if (!card) return;
  const params = forwardParams(card, pageSize(state));
  if (!params) return;
  const opened = card.opened;
  dispatch({ type: "window.loading", session });
  try {
    const { events } = await rpc.request<{ events: SessionEvent[] }>("session.history", { id: session, ...params });
    laterFailed.delete(session);
    dispatch({ type: "window.page", session, opened, newest: params.around, events, limit: params.limit });
  } catch (e) {
    laterFailed.set(session, Date.now());
    dispatch({ type: "window.page", session, opened, newest: params.around, events: [], limit: 0 });
    fail("later", e);
  }
}

/** Jump to latest: a windowed tab opens again at its newest, as when it is picked. */
async function latest(session: string): Promise<void> {
  if (ui.selected !== session) return;
  openTab();
  draw();
  await firstPages.get(session);
  const pane = roots.sessions.querySelector<HTMLElement>(`.session[data-session="${CSS.escape(session)}"]`);
  if (!pane) return;
  requestAnimationFrame(() => {
    pane.scrollTop = pane.scrollHeight;
    atEnd.set(pane, true);
  });
}

/** A point the host asked for (a note's toast) whose session the view does not know yet: gone to once it does, for a while. */
let revealing: { session: string; seq: number; note?: string; until: number } | undefined;
const REVEAL_WAIT_MS = 15_000;

function reveal(r: { session: string; seq: number; note?: string }): void {
  if (state.sessions.has(r.session)) {
    revealing = undefined;
    notes.open(r.note, r.session, r.seq);
    return;
  }
  revealing = { ...r, until: Date.now() + REVEAL_WAIT_MS };
}

function revealWaiting(): void {
  const r = revealing;
  if (!r) return;
  if (Date.now() > r.until) {
    revealing = undefined;
    return;
  }
  if (!state.sessions.has(r.session)) return;
  revealing = undefined;
  queueMicrotask(() => notes.open(r.note, r.session, r.seq));
}

function showAgentCard(call: string): void {
  if (ui.selected === undefined) return;
  const pane = roots.sessions.querySelector<HTMLElement>(`.session[data-session="${CSS.escape(ui.selected)}"]`);
  const card = pane?.querySelector<HTMLDetailsElement>(`.tl-agent[data-call="${CSS.escape(call)}"]`);
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ block: "center" });
  card.dataset["flash"] = "1";
  setTimeout(() => delete card.dataset["flash"], FLASH_MS);
}

// The agents panel's times tick to the second between draws, as Claude Code's list does.
setInterval(() => {
  if (document.visibilityState === "visible") tickAgentClocks(roots.composer);
}, 1000);

/** Brings what a chat chip names into view and outlines it a moment: a thread (or a message in it), a task, an audit row, or an open prompt. */
function goto(kind: string, id: string, message?: string): void {
  if (ui.selected !== undefined || ui.terminal !== undefined || ui.group !== undefined) select(undefined);
  let target: HTMLElement | null = null;
  switch (kind) {
    case "thread":
      target = (message !== undefined ? roots.stream.querySelector<HTMLElement>(`.message[data-message="${CSS.escape(message)}"]`) : null) ?? roots.stream.querySelector<HTMLElement>(`.thread[data-thread="${CSS.escape(id)}"]`);
      break;
    case "task":
      target = roots.stream.querySelector<HTMLElement>(`.task[data-task="${CSS.escape(id)}"]`);
      break;
    case "audit":
      target = roots.stream.querySelector<HTMLElement>(`.audit[data-audit="${CSS.escape(id)}"]`);
      break;
    case "ask":
      // Pinned over the pane: unfolded, and its first answer takes the focus.
      if (ui.pinnedFolded) {
        ui.pinnedFolded = false;
        draw();
      }
      target = roots.pinned.querySelector<HTMLElement>(`.ask[data-ask="${CSS.escape(id)}"]`);
      target?.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled)")?.focus({ preventScroll: true });
      break;
  }
  if (!target) return;
  // Mid-pane, clear of the prompts floating over its top.
  target.scrollIntoView({ block: "center" });
  target.dataset["flash"] = "1";
  const shown = target;
  setTimeout(() => delete shown.dataset["flash"], FLASH_MS);
}

/**
 * Opens a file a chip names: the tab of the agent whose folder holds it opens with the file in
 * its viewer, at `line` when the chip names one, and the Files panel shows it too, with Files
 * picked and the rail out (on a desk), the folders down to it open, and the file picked and
 * scrolled to once it is listed. A folder the chip names, known as one or found to be one by the
 * viewer, shows in Files alone. One no agent's folder holds opens in the viewer of the tab that
 * shows, read from its computer.
 */
function revealFile(node: string, path: string, line?: number): void {
  const home = fileHome(state, node, path);
  // No agent's folder holds it: the viewer of the tab that shows reads it from its computer, a folder as what it holds.
  if (!home) {
    if (state.scopes.includes("terminal") && isFullPath(path)) openFile(viewerKey(), { node }, fullRel(path), { focus: true, ...(line !== undefined ? { line } : {}), ...(/[\\/]$/.test(path) ? { folder: true } : {}) });
    return;
  }
  const place = explorerKey(state, home.session);
  if (home.rel === "" || /[\\/]$/.test(path) || listedKind(state.explorers.get(place), home.rel) === "dir") return showFolder(home.session, home.rel);
  openDown(place, home.rel, false);
  ui.picked.set(place, home.rel);
  ui.railTab = "files";
  const opened = select(home.session.id);
  ui.reveal = { place, rel: home.rel, focus: true };
  // On a phone the file shows over the pane, and the rail stays away.
  openFile(home.session.id, { session: home.session.id }, home.rel, line !== undefined ? { line } : {});
  // A tab that opened on a desk listed them already.
  if (!opened || phone.matches) refreshExplorer();
}

/**
 * Shows a folder of an agent's in its Files panel, as a chip or a link naming it does: the
 * agent's tab opens, Files is picked and the rail comes out, the folders down to it open and it
 * too, and its row is picked, scrolled to and focused once it is listed. The agent's folder
 * itself (`rel` "") shows the panel as it is.
 */
function showFolder(s: Session, rel: string): void {
  const place = explorerKey(state, s);
  if (rel !== "") {
    openDown(place, rel, true);
    ui.picked.set(place, rel);
  }
  ui.railTab = "files";
  const opened = select(s.id);
  // On a phone the rail was put away as the tab opened: it slides in with the files.
  if (!railShown()) ui.rail = "open";
  if (rel !== "") ui.reveal = { place, rel, focus: true };
  draw();
  // A tab that opened on a desk listed them already, the folders just opened among them.
  if (!opened || phone.matches) refreshExplorer();
}

/** Opens the folders of an explorer down to `rel`, and `rel` itself when `self`: the ones it opened, which are yet to be listed. */
function openDown(place: string, rel: string, self: boolean): string[] {
  let dirs = ui.openDirs.get(place);
  if (!dirs) {
    dirs = new Set();
    ui.openDirs.set(place, dirs);
  }
  const parts = rel.split("/");
  const opened: string[] = [];
  for (let i = 1; i <= parts.length - (self ? 0 : 1); i++) {
    const dir = parts.slice(0, i).join("/");
    if (dirs.has(dir)) continue;
    dirs.add(dir);
    opened.push(dir);
  }
  return opened;
}

/**
 * A file opened in an agent's tab, however it was opened, shows in that agent's Files panel
 * too when its folder holds it: the folders down to it open, once for this opening, so one the
 * user folds afterwards stays folded, and its row is scrolled to once listed, the focus staying
 * where it is. A reveal already asked for the same row (a chip's) keeps its focus.
 */
function revealOpened(tab: string, from: ViewerSource, rel: string): void {
  const s = state.sessions.get(tab)?.session;
  const at = s ? viewedPath(state, from, rel) : undefined;
  if (!s || !at || at.node !== s.node) return;
  const under = relUnder(s.cwd, at.path, state.nodes.get(s.node)?.platform);
  if (under === undefined || under === "") return;
  const place = explorerKey(state, s);
  const opened = openDown(place, under, false);
  if (ui.reveal?.place !== place || ui.reveal.rel !== under) ui.reveal = { place, rel: under, focus: false };
  const shown = shownExplorer();
  if (opened.length > 0 && shown?.id === s.id) void loadFiles(shown, opened);
}

/** The file or folder the Files panel was asked to show, once its row is listed: scrolled to, and focused when asked. */
function revealListed(): void {
  const r = ui.reveal;
  const s = shownExplorer();
  if (!r || !s || explorerKey(state, s) !== r.place) return;
  const row = roots.tabs.querySelector<HTMLElement>(`.explorer-tree .file-row[data-rel="${CSS.escape(r.rel)}"]`);
  if (!row) return;
  ui.reveal = undefined;
  row.scrollIntoView({ block: "nearest" });
  if (r.focus) row.focus({ preventScroll: true });
}

/** Pause, resume or complete a task from its row: a `task.update` the platform confirms with `task.state`. */
async function taskAction(id: string, action: "pause" | "resume" | "complete"): Promise<void> {
  const task = state.tasks.get(id);
  if (!task) return;
  const patch = action === "pause" ? { status: "paused" } : action === "resume" ? { status: task.trigger ? "pending" : "ready" } : { status: "done" };
  try {
    await rpc.request("task.update", { id, patch });
  } catch (e) {
    fail(action, e);
  }
}

// --- the explorer ------------------------------------------------------------------------------

/** How often the repository is read again while the files show: nothing says a push or a fetch happened. */
const GIT_POLL_MS = 15_000;
/** How long after an agent's tool result its folder is read again, so a burst of them reads it once. */
const FILES_SETTLE_MS = 700;

/** The agent whose files show: its tab is selected, Files is picked, and the rail is out. */
function shownExplorer(): Session | undefined {
  if (!state.connected || ui.railTab !== "files" || !railShown()) return undefined;
  return explorerSession(state, ui);
}

/** Lists folders of a session's explorer: the ones named, else the folder itself and every one open in it. */
async function loadFiles(s: Session, dirs?: string[]): Promise<void> {
  const place = explorerKey(state, s);
  const asked = dirs ?? openFolders(ui.openDirs.get(place) ?? new Set());
  dispatch({ type: "files.loading", place, dirs: asked });
  try {
    const r = await rpc.request<ClientResult<"session.files">>("session.files", { id: s.id, dirs: asked });
    dispatch({ type: "files", place, asked, root: r.root, dirs: r.dirs });
  } catch (e) {
    const code = e instanceof ViewRpcError ? e.code : undefined;
    dispatch({ type: "files", place, asked, error: filesErrorWords(code, e instanceof Error ? e.message : String(e)) });
  }
}

/** The repository the session's folder is in; its line goes when there is none, or it could not be read. */
async function loadGit(s: Session): Promise<void> {
  const place = explorerKey(state, s);
  try {
    const r = await rpc.request<{ git?: GitState }>("session.git", { id: s.id });
    dispatch({ type: "git", place, ...(r.git ? { git: r.git } : {}) });
  } catch {
    dispatch({ type: "git", place });
  }
}

/** The files shown, read again: every open folder, and the repository. */
function refreshExplorer(): void {
  const s = shownExplorer();
  if (!s) return;
  void loadFiles(s);
  void loadGit(s);
}

let explorerTimer: ReturnType<typeof setTimeout> | undefined;

function explorerSoon(): void {
  clearTimeout(explorerTimer);
  explorerTimer = setTimeout(refreshExplorer, FILES_SETTLE_MS);
}

setInterval(() => {
  const s = shownExplorer();
  if (s && document.visibilityState === "visible") void loadGit(s);
}, GIT_POLL_MS);

// The user was elsewhere, in an editor or a terminal of their own: what they changed shows as they come back.
window.addEventListener("focus", () => refreshExplorer());

/** Opens a folder of the explorer or closes it; an opened one is listed, what was listed before showing meanwhile. */
function toggleFolder(rel: string, open?: boolean): void {
  const s = shownExplorer();
  if (!s) return;
  const place = explorerKey(state, s);
  let dirs = ui.openDirs.get(place);
  if (!dirs) {
    dirs = new Set();
    ui.openDirs.set(place, dirs);
  }
  const opening = open ?? !dirs.has(rel);
  if (opening === dirs.has(rel)) return;
  if (opening) dirs.add(rel);
  else dirs.delete(rel);
  draw();
  if (opening) void loadFiles(s, [rel]);
}

/**
 * Opens the Files panel's menu for a row, or for the folder itself (`rel` ""), at a point in the
 * frame: the row is picked, and the menu's item takes the focus when it can be pressed.
 */
function openFileMenu(rel: string, kind: "file" | "dir", x: number, y: number): void {
  const s = shownExplorer();
  if (!s) return;
  const place = explorerKey(state, s);
  if (rel !== "") ui.picked.set(place, rel);
  ui.fileMenu = { place, rel, kind, x, y };
  draw();
  roots.app.querySelector<HTMLButtonElement>(".file-menu .rail-menu-item:not(:disabled)")?.focus({ preventScroll: true });
}

/** Closes the Files panel's menu; the focus goes back to its row when it was in the menu, or when `refocus` says. */
function closeFileMenu(refocus = false): void {
  const m = ui.fileMenu;
  if (!m) return;
  const inside = roots.app.querySelector(".file-menu")?.contains(document.activeElement) ?? false;
  ui.fileMenu = undefined;
  draw();
  if ((refocus || inside) && m.rel !== "") roots.tabs.querySelector<HTMLElement>(`.explorer-tree .file-row[data-rel="${CSS.escape(m.rel)}"]`)?.focus();
}

/**
 * The menu's item: the row shown in the file manager of the computer it is on. The menu stays
 * while the node answers; it closes once the window is on its way, or says why it is not: an
 * app too old to ask it, or what the node said.
 */
async function revealInFileManager(): Promise<void> {
  const m = ui.fileMenu;
  const s = shownExplorer();
  if (!m || m.busy || !s || explorerKey(state, s) !== m.place) return;
  ui.fileMenu = { ...m, busy: true };
  draw();
  try {
    await rpc.request("session.reveal", { id: s.id, path: m.rel });
    if (ui.fileMenu?.place === m.place && ui.fileMenu.rel === m.rel) closeFileMenu(true);
  } catch (e) {
    if (ui.fileMenu?.place !== m.place || ui.fileMenu.rel !== m.rel) return;
    const message = e instanceof Error ? e.message : String(e);
    const old = e instanceof ViewRpcError && e.code === "unsupported" && /unknown method/.test(message);
    ui.fileMenu = { ...m, note: old ? "Update the app to use this" : message };
    draw();
  }
}

/** Send to…, from the Files panel's menu: the computers the row can go to show in the menu's place. */
function openSend(): void {
  const m = ui.fileMenu;
  if (!m || m.send) return;
  ui.fileMenu = { ...m, send: {} };
  draw();
  roots.app.querySelector<HTMLButtonElement>(".file-menu .send-machine:not(:disabled)")?.focus({ preventScroll: true });
}

/** Back in Send to…: from a computer's folders to the computers, and from there to the menu. */
function sendBack(): void {
  const m = ui.fileMenu;
  const send = m?.send;
  if (!m || !send || send.busy) return;
  ui.fileMenu = send.node !== undefined ? { ...m, send: {} } : { ...m, send: undefined };
  draw();
  roots.app.querySelector<HTMLButtonElement>(".file-menu .send-machine:not(:disabled), .file-menu .file-menu-send")?.focus({ preventScroll: true });
}

/** A computer picked in Send to…: its folders, from its Downloads folder when its home has one. */
async function pickSendMachine(node: string): Promise<void> {
  const m = ui.fileMenu;
  if (!m?.send || m.send.busy) return;
  const browse: FolderBrowse = { node, name: machineName(state, node) };
  const send: SendPanel = { node, browse };
  ui.fileMenu = { ...m, send };
  const current = () => ui.fileMenu?.send?.browse;
  const list = () => roots.app.querySelector<HTMLElement>(".file-menu .folder-list");
  await listFolder(browse, undefined, current, list());
  const downloads = browse.listing ? downloadsIn(browse.listing) : undefined;
  if (downloads !== undefined && current() === browse) await listFolder(browse, downloads, current, list());
}

/**
 * Send here: the row goes from its computer to the folder the picker shows. A big one over the
 * relay is asked about first (`confirm`), and goes once the user says Send; once it started, the
 * menu goes and Transfers shows it, unfolded.
 */
async function sendHere(relayOk = false): Promise<void> {
  const m = ui.fileMenu;
  const send = m?.send;
  const s = shownExplorer();
  const dir = send?.browse?.listing?.path;
  if (!m || !send || send.busy || !s || send.node === undefined || dir === undefined || explorerKey(state, s) !== m.place) return;
  const path = joinPath(state.explorers.get(m.place)?.root ?? s.cwd, m.rel);
  send.busy = true;
  send.error = undefined;
  draw();
  try {
    const r = await rpc.request<{ transfer?: Transfer; confirm?: TransferConfirm }>("transfer.start", { from: { node: s.node, path }, to: { node: send.node, dir }, ...(relayOk ? { relayOk: true } : {}) });
    if (ui.fileMenu?.send !== send) return;
    if (r.confirm) {
      send.confirm = { bytes: r.confirm.bytes };
      return;
    }
    if (r.transfer) dispatch({ type: "transfer.state", params: r.transfer });
    ui.folded.delete("transfers");
    closeFileMenu(true);
  } catch (e) {
    if (ui.fileMenu?.send !== send) return;
    send.error = appTooOld(e) ? "Update the app to send files" : `Not sent: ${e instanceof Error ? e.message : String(e)}`;
    send.confirm = undefined;
  } finally {
    send.busy = false;
    draw();
  }
}

/**
 * The app this view runs in was built before transfers: its own host refuses their requests by
 * name ("unknown method") before the node sees them. The machines it offers all take files, so
 * that refusal is the app's, never theirs.
 */
function appTooOld(e: unknown): boolean {
  return e instanceof ViewRpcError && e.code === "unsupported" && /unknown method/.test(e.message);
}

/** A transfer's button: Cancel, Retry and Dismiss on the machine it goes to, Show in this computer's file manager. */
async function transferAction(id: string, action: "cancel" | "retry" | "dismiss" | "reveal"): Promise<void> {
  const busy = (ui.transferBusy ??= new Set());
  if (busy.has(id)) return;
  busy.add(id);
  draw();
  try {
    await rpc.request(`transfer.${action}`, { id });
  } catch (e) {
    // no machine holds it any more: there is nothing to cancel, retry or keep, so its row goes
    const t = state.transfers.get(id);
    if (e instanceof ViewRpcError && e.code === "not_found" && t && action !== "reveal") dispatch({ type: "transfer.state", params: { ...t, dismissed: true } });
    else fail(action === "reveal" ? "show" : action, e);
  } finally {
    busy.delete(id);
    draw();
  }
}

/** Dismiss all: every transfer that ended goes, each asked of the machine that keeps it. */
async function dismissEnded(): Promise<void> {
  await Promise.all([...state.transfers.values()].filter(transferEnded).map((t) => transferAction(t.id, "dismiss")));
}

/** When the keyboard opened the menu last: the `contextmenu` the same key sends after is not a second opening. */
let keyedMenuAt = 0;

// A right-click on a row, or on the folder's name over the rows, opens the menu where it was clicked.
document.addEventListener("contextmenu", (ev) => {
  const target = ev.target as Element | null;
  const row = target?.closest?.<HTMLElement>(".explorer-tree .file-row[data-action=file]");
  const head = row ? null : target?.closest?.<HTMLElement>(".explorer-root");
  if (!row && !head) return;
  ev.preventDefault();
  if (Date.now() - keyedMenuAt < 500) return;
  if (row) openFileMenu(row.dataset["rel"] ?? "", row.dataset["kind"] === "dir" ? "dir" : "file", ev.clientX, ev.clientY);
  else openFileMenu("", "dir", ev.clientX, ev.clientY);
});

// The menu goes as soon as what it points at may have moved: a scroll, the window resized or left.
document.addEventListener(
  "scroll",
  (ev) => {
    if (ui.fileMenu && !(ev.target instanceof Node && roots.app.querySelector(".file-menu")?.contains(ev.target))) closeFileMenu();
  },
  true,
);
window.addEventListener("resize", () => closeFileMenu());
window.addEventListener("blur", () => closeFileMenu());

/** Picks an explorer row: a folder opens or closes, a file opens in the viewer, which takes the focus when `focus` says. */
function pickFile(row: HTMLElement, focus = false): void {
  const s = shownExplorer();
  const rel = row.dataset["rel"];
  if (!s || rel === undefined) return;
  ui.picked.set(explorerKey(state, s), rel);
  if (row.dataset["kind"] === "dir") toggleFolder(rel);
  else openFile(s.id, { session: s.id }, rel, { focus });
}

// --- the file viewer ---------------------------------------------------------------------------

/** How many files were opened: each opening's number, so one opened again is read afresh and goes back to its line. */
let opens = 0;

/**
 * The tab whose viewer shows, by key: an agent's by its session id, a bare terminal's as
 * `terminal:<id>`, a group's as `group:<id>`, and the chat's as `chat`, where a file no agent's
 * folder holds opens.
 */
function viewerKey(): string {
  return viewerTab(ui.selected, ui.terminal) ?? (ui.group !== undefined ? `group:${ui.group}` : "chat");
}

/** The file open in the tab that shows, an agent's, a bare terminal's, the chat's or a group's, over its pane or beside it. */
function syncViewer(): void {
  // A tab gone, or what its file was read through, takes the file with it; a computer's file stays while the computer is away.
  for (const [tab, v] of ui.viewers) {
    const gone = tab === "chat" ? false : tab.startsWith("group:") ? !state.groups.has(tab.slice("group:".length)) : tab.startsWith("terminal:") ? !state.terminals.has(tab.slice("terminal:".length)) : !state.sessions.has(tab);
    const away = "session" in v.from ? !state.sessions.has(v.from.session) : "terminal" in v.from ? !state.terminals.has(v.from.terminal) : false;
    if (gone || away) ui.viewers.delete(tab);
  }
  const open = ui.viewers.get(viewerKey());
  const root = open ? sourceRoot(state, open.from) : undefined;
  if (!open || root === undefined) {
    viewer.hide();
    return;
  }
  // While a desktop sits beside the pane, a file lies over the pane: two columns beside it would leave it none.
  const crowded = narrow.matches || (remoteShown() && remoteDock() === "beside");
  const dock = crowded ? "over" : ui.viewerDock;
  const target: ViewerTarget = { from: open.from, rel: open.rel, root, opened: open.opened, ...(open.line !== undefined ? { line: open.line } : {}), ...(open.folder ? { folder: true as const } : {}) };
  // Over the pane it lies in the pane's column; beside it, it takes a column of its own.
  const parent = document.getElementById(dock === "over" ? "panes" : "body")!;
  const node = viewedPath(state, open.from, open.rel)?.node;
  viewer.show(target, parent, { dock, width: ui.viewerWidth, wrap: ui.viewerWrap, source: ui.viewerSource, dockable: !crowded, connected: state.connected, ...(state.hostDocFrame ? { docFrame: state.hostDocFrame } : {}), ...(state.hostMedia ? { media: true } : {}), ...(node ? { node } : {}) });
}

/**
 * Opens a file in the viewer of a tab, read through `from`, at a line when one is given, and shows
 * it in Files; on a phone the rail goes, so it shows. A computer's folder (`folder`) shows as what it holds.
 */
function openFile(tab: string, from: ViewerSource, rel: string, opts: { line?: number; focus?: boolean; folder?: boolean } = {}): void {
  ui.viewers.set(tab, { from, rel, opened: ++opens, ...(opts.line !== undefined ? { line: opts.line } : {}), ...(opts.folder ? { folder: true as const } : {}) });
  revealOpened(tab, from, rel);
  putRailAway();
  draw();
  if (opts.focus) viewer.focus();
}

/** The agent whose own terminal the pane shows, if it shows one: its paths name its files. */
function terminalAgent(): Session | undefined {
  const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
  if (!card || !sessionTerminal(state, card.session) || paneMode(tabChoice(ui.modes.get(card.session.id), ui.view), true, state.talkOn === true) !== "terminal") return undefined;
  return card.session;
}

/**
 * Where a path was written, which says what a relative one is under: an agent's terminal or its
 * timeline (that agent's folder), a bare terminal (the folder it started in), or the chat, a
 * group or a talk, where only an absolute path says where it is.
 */
type WrittenIn = { session: Session } | { terminal: Terminal } | "chat";

/** Where the paths the terminal shown writes are written: the agent's whose terminal it is, or the bare terminal's; none when neither shows. */
function terminalWritten(): WrittenIn | undefined {
  const s = terminalAgent();
  if (s) return { session: s };
  const t = ui.terminal !== undefined ? state.terminals.get(ui.terminal) : undefined;
  return t ? { terminal: t } : undefined;
}

/** Where the paths the session's dialog shows are written: in its agent's terminal, whatever the pane shows. */
function dialogWritten(): WrittenIn | undefined {
  const card = ui.selected !== undefined ? state.sessions.get(ui.selected) : undefined;
  return card ? { session: card.session } : undefined;
}

/**
 * Where a link in the view's words was written: in an agent's ask, wherever it shows, that
 * agent's words; in an agent's tab, that agent's timeline; elsewhere, the chat's or a group's.
 */
function linkWritten(node: Element): WrittenIn | undefined {
  const asker = node.closest<HTMLElement>("[data-asker]")?.dataset["asker"];
  const asking = asker !== undefined ? state.sessions.get(asker) : undefined;
  if (asking) return { session: asking.session };
  const pane = node.closest<HTMLElement>(".session[data-session]");
  if (!pane) return "chat";
  const card = state.sessions.get(pane.dataset["session"]!);
  return card ? { session: card.session } : undefined;
}

/** What `use` makes of where paths are written, when they are written anywhere. */
function withWritten<T>(at: WrittenIn | undefined, use: (at: WrittenIn) => T): T | undefined {
  return at !== undefined ? use(at) : undefined;
}

/** The live agent whose folder holds an absolute path, on whichever computer: the innermost folder, then the agent worked in last. */
function homeAnywhere(path: string): { session: Session; rel: string } | undefined {
  let best: { session: Session; rel: string } | undefined;
  for (const node of new Set([...state.sessions.values()].map((c) => c.session.node))) {
    const home = fileHome(state, node, path);
    if (home && (!best || home.session.cwd.length > best.session.cwd.length || (home.session.cwd.length === best.session.cwd.length && home.session.lastActivity > best.session.lastActivity))) best = home;
  }
  return best;
}

/**
 * Where a path is in a folder the view reads, and what reads it. Written by an agent: a relative
 * one under that agent's folder, an absolute one in whichever live agent's folder holds it, that
 * agent's first. In a bare terminal: one under the folder it started in (a shell that moved
 * elsewhere since writes paths that are not), else an absolute one in a live agent's folder. In
 * the chat or a group: an absolute one in a live agent's folder, on any computer.
 */
function inFolder(path: string, at: WrittenIn): { from: ViewerSource; rel: string } | undefined {
  if (at === "chat") {
    if (!state.scopes.includes("sessions:read")) return undefined;
    const home = homeAnywhere(path);
    return home && home.rel !== "" ? { from: { session: home.session.id }, rel: home.rel } : undefined;
  }
  if ("session" in at) {
    const s = at.session;
    if (!state.scopes.includes("sessions:read")) return undefined;
    const rel = relativeFile(path);
    if (rel !== undefined) return { from: { session: s.id }, rel };
    const home = fileHome(state, s.node, path, s.id);
    return home && home.rel !== "" ? { from: { session: home.session.id }, rel: home.rel } : undefined;
  }
  const t = at.terminal;
  if (state.scopes.includes("terminal")) {
    const rel = relativeFile(path) ?? relUnder(t.cwd, path, state.nodes.get(t.node)?.platform);
    if (rel !== undefined && rel !== "") return { from: { terminal: t.id }, rel };
  }
  if (!state.scopes.includes("sessions:read")) return undefined;
  const home = fileHome(state, t.node, path);
  return home && home.rel !== "" ? { from: { session: home.session.id }, rel: home.rel } : undefined;
}

/**
 * A full path no folder the view reads holds, read from its computer itself, as a shell there
 * would read it: so with `terminal` alone. Written by an agent or in a terminal, it is on that
 * one's computer; in the chat or a group, on the computer whose paths are spelled that way, this
 * view's own first.
 */
function pathAnywhere(path: string, at: WrittenIn): { from: ViewerSource; rel: string } | undefined {
  if (!state.scopes.includes("terminal") || !isFullPath(path)) return undefined;
  const node = at === "chat" ? pathNode(state, path) : "session" in at ? at.session.node : at.terminal.node;
  return node !== undefined ? { from: { node }, rel: fullRel(path) } : undefined;
}

/** Where a path is and what reads it: in a folder the view reads (`inFolder`), else on its computer (`pathAnywhere`). None past both. */
function pathHome(path: string, at: WrittenIn): { from: ViewerSource; rel: string } | undefined {
  return inFolder(path, at) ?? pathAnywhere(path, at);
}

// --- paths with spaces in their names ------------------------------------------------------------

/** How long a folder's names are kept for the paths spelled with them. */
const NAMES_KEEP_MS = 30_000;
/** Folders' names by computer and folder, as read; the oldest go past this many. */
const NAMES_MAX = 200;
const namesRead = new Map<string, { at: number; names: Promise<Names | undefined> }>();
/** How far each path with spaces went, by computer, path and the words after it. */
const spelled = new Map<string, Promise<Spelled | undefined>>();

/** A folder's names on a computer, its files too: read once a while, none when it cannot be. */
function namesIn(node: string, dir: string): Promise<Names | undefined> {
  const key = `${node}\n${dir}`;
  const had = namesRead.get(key);
  if (had && Date.now() - had.at < NAMES_KEEP_MS) return had.names;
  const names = rpc.request<FolderPick>("terminal.folders", { ...(node !== state.node ? { node } : {}), path: dir, files: true }).then(
    (r) => ({ folders: r.folders.map((f) => f.name), files: (r.files ?? []).map((f) => f.name) }),
    () => undefined,
  );
  namesRead.delete(key);
  namesRead.set(key, { at: Date.now(), names });
  if (namesRead.size > NAMES_MAX) namesRead.delete(namesRead.keys().next().value!);
  return names;
}

/**
 * How far a path with spaces goes (`more` the words after it), on the computer it was written
 * on, as that computer's names say: a full path read as a shell there would, so with `terminal`.
 */
function spellPath(p: PathInText, at: WrittenIn): Promise<Spelled | undefined> {
  if (p.more === undefined || !state.scopes.includes("terminal") || !isFullPath(p.path)) return Promise.resolve(undefined);
  const node = at === "chat" ? pathNode(state, p.path) : "session" in at ? at.session.node : at.terminal.node;
  if (node === undefined) return Promise.resolve(undefined);
  const key = `${node}\n${p.path}\n${p.more}`;
  let done = spelled.get(key);
  if (!done) {
    const platform = state.nodes.get(node)?.platform;
    const fold = platform === "windows" || platform === "macos" || (platform === undefined && /^[A-Za-z]:/.test(p.path));
    done = spelledPath(p.path, p.more, (dir) => namesIn(node, dir), fold);
    spelled.set(key, done);
    if (spelled.size > NAMES_MAX * 4) spelled.delete(spelled.keys().next().value!);
  }
  return done;
}

let spelling = false;

/** Once a draw has settled, the links to paths with spaces it drew are checked (`spellLinks`). */
function spellSoon(): void {
  if (spelling || !state.scopes.includes("terminal")) return;
  spelling = true;
  setTimeout(() => {
    spelling = false;
    spellLinks();
  }, 0);
}

/**
 * Each path link drawn as far as a space, with words after it that may go on with it, is checked
 * once against its computer's names, and grows over the words that do: a link to
 * `C:\Program` becomes one to `C:\Program Files\nodejs\node.exe`.
 */
function spellLinks(): void {
  for (const link of Array.from(document.querySelectorAll<HTMLElement>(".md-path[data-more]:not([data-spelling])"))) {
    link.dataset["spelling"] = "1";
    const at = linkWritten(link);
    const strict = link.dataset["path"] ?? "";
    const more = link.dataset["more"] ?? "";
    if (at === undefined || link.textContent !== strict) continue;
    void spellPath({ start: 0, end: strict.length, path: strict, more }, at).then((s) => {
      if (s && link.isConnected && link.dataset["path"] === strict) growLink(link, s.length - strict.length, more, s.folder);
    });
  }
}

/** A link grown over the `extra` characters of the words after it, when those still are the words it was checked with. */
function growLink(link: HTMLElement, extra: number, more: string, folder: boolean): void {
  const taken: { node: ChildNode; chars: number }[] = [];
  let words = "";
  for (let next = link.nextSibling; next && words.length < extra; next = next.nextSibling) {
    const text = next.textContent ?? "";
    const chars = Math.min(text.length, extra - words.length);
    taken.push({ node: next, chars });
    words += text.slice(0, chars);
  }
  if (words !== more.slice(0, extra)) return;
  for (const { node, chars } of taken) {
    const text = node.textContent ?? "";
    if (chars >= text.length) node.remove();
    else if (node.nodeType === Node.TEXT_NODE) (node as Text).data = text.slice(chars);
    else node.replaceWith(document.createTextNode(text.slice(chars)));
  }
  link.append(words);
  link.dataset["path"] = link.textContent ?? "";
  delete link.dataset["more"];
  delete link.dataset["plain"];
  if (folder) link.dataset["folder"] = "1";
  else delete link.dataset["folder"];
}

/**
 * Which agent's Files panel can show a path, and where under its folder: written by an agent, a
 * relative path is under that agent's folder, and an absolute one in whichever live agent's
 * folder holds it, that agent's first; in a bare terminal, a relative one is under the folder the
 * shell started in, and it or an absolute one goes to whichever live agent's folder holds it, as
 * a chip's does; in the chat or a group, an absolute one goes there too, on any computer.
 */
function folderHome(path: string, at: WrittenIn): { session: Session; rel: string } | undefined {
  if (!state.scopes.includes("sessions:read")) return undefined;
  if (at === "chat") return homeAnywhere(path);
  const rel = relativeFile(path.replace(/[\\/]+$/, ""));
  if ("session" in at) return rel !== undefined ? { session: at.session, rel } : fileHome(state, at.session.node, path, at.session.id);
  return fileHome(state, at.terminal.node, rel !== undefined ? joinPath(at.terminal.cwd, rel) : path);
}

/**
 * Whether a path is a link: a folder's when Files can show it, or the viewer can list it, anything
 * else when the viewer can read it. A relative path with no extension and no separator after it
 * is a folder, a file such as `Makefile`, or no path at all (`and/or`, `1/2`): it counts only
 * where an agent wrote it, when its first name is a folder the agent's Files listed at the top. In
 * a message (`words`), where `console.log` is no file, a name with no folder before it counts only
 * when Files listed it there too; a path a link goes to (`linked`) is taken as it is written.
 */
function canOpenPath(p: PathInText, at: WrittenIn, how: { words?: boolean; linked?: boolean } = {}): boolean {
  const rel = relativeFile(p.path);
  if (!how.linked && rel !== undefined && (p.plain || (how.words && !rel.includes("/")))) {
    if (at === "chat" || !("session" in at)) return false;
    const ex = state.explorers.get(explorerKey(state, at.session));
    if (p.plain ? !underListedFolder(ex, p.path) : !(ex?.dirs.get("")?.entries?.some((e) => e.name === rel) ?? false)) return false;
  }
  return p.folder ? folderHome(p.path, at) !== undefined || pathAnywhere(p.path, at) !== undefined : pathHome(p.path, at) !== undefined;
}

/**
 * A path Ctrl+clicked in a terminal, or clicked in a message. A folder, known as one by the
 * separator after it or by its listing in Files, shows in Files; anything else opens at its line
 * in the viewer of the tab it was written in, over or beside it, with the focus, and goes to Files
 * after all when the node says it is a folder (`folderAsked`). One written in the chat or a group
 * opens as a chip naming it does, in the tab of the agent whose folder holds it. One no folder the
 * view reads holds opens in the viewer of the tab it was written in, read from its computer; a
 * folder of those shows there as what it holds.
 */
function openPath(p: PathInText, at: WrittenIn): void {
  const folder = folderHome(p.path, at);
  if (folder && (p.folder || listedKind(state.explorers.get(explorerKey(state, folder.session)), folder.rel) === "dir")) return showFolder(folder.session, folder.rel);
  const line = p.line !== undefined ? { line: p.line } : {};
  // An agent's words shown outside its tab (its ask over the chat): its tab opens with the file.
  const shown = (tab: string) => {
    if (at !== "chat" && "session" in at && ui.selected !== at.session.id) select(at.session.id);
    return tab;
  };
  if (at === "chat") {
    const home = homeAnywhere(p.path);
    if (home) return revealFile(home.session.node, p.path, p.line);
  } else {
    const home = inFolder(p.path, at);
    const tab = "session" in at ? at.session.id : viewerTab(undefined, at.terminal.id)!;
    if (home && !p.folder) return openFile(shown(tab), home.from, home.rel, { focus: true, ...line });
  }
  const away = pathAnywhere(p.path, at);
  const tab = at === "chat" ? viewerKey() : "session" in at ? at.session.id : viewerTab(undefined, at.terminal.id)!;
  if (away) openFile(shown(tab), away.from, away.rel, { focus: true, ...line, ...(p.folder ? { folder: true } : {}) });
}

/** The path a link in a message names, from what it carries. */
function linkedPath(node: HTMLElement): PathInText {
  const line = Number(node.dataset["line"]);
  return { start: 0, end: 0, path: node.dataset["path"] ?? "", ...(Number.isInteger(line) && line > 0 ? { line } : {}), ...(node.dataset["folder"] === "1" ? { folder: true as const } : {}), ...(node.dataset["plain"] === "1" ? { plain: true as const } : {}) };
}

/** Whether a path's link in a message can open, said on it for the mouse that is on it: it then looks like a link and says what it does. */
function pathLinkOpens(node: HTMLElement): boolean {
  const at = linkWritten(node);
  const p = linkedPath(node);
  const opens = at !== undefined && p.path !== "" && canOpenPath(p, at, { words: true, linked: node.dataset["linked"] === "1" });
  const open = opens ? "1" : "0";
  if (node.dataset["open"] !== open) node.dataset["open"] = open;
  const inFiles = opens && p.folder && folderHome(p.path, at!) !== undefined;
  const title = !opens ? (node.dataset["linked"] === "1" ? p.path : "") : p.folder ? `Show the folder${inFiles ? " in Files" : ""}: ${p.path}` : `Open the file: ${p.path}${p.line !== undefined ? `, at line ${p.line}` : ""}`;
  if (title !== "") node.title = title;
  else node.removeAttribute("title");
  return opens;
}

/**
 * A link in a message was clicked: a web page opens in the browser, or in a web tab beside the
 * agent's chat it was clicked in where the user said links open there; a path opens in the
 * viewer or Files. Nothing opens when the click was a drag that selected the link's words.
 */
function followLink(node: HTMLElement): void {
  if (!(getSelection()?.isCollapsed ?? true)) return;
  if (node.dataset["action"] === "link") {
    const url = node.dataset["href"] ?? "";
    if (!/^https?:\/\//i.test(url)) return;
    const session = linkTabSession(node);
    // a tab that did not open (the app is closing, the session ended) leaves the page to the browser
    if (session !== undefined && linkOpensInTab(url, ui.web.links)) {
      void openWebTab(session, url, true).then((opened) => {
        if (!opened) openInBrowser(url);
      });
    } else openInBrowser(url);
    return;
  }
  const at = linkWritten(node);
  if (at !== undefined && pathLinkOpens(node)) openPath(linkedPath(node), at);
}

/** A web page in the user's browser, through the host. */
function openInBrowser(url: string): void {
  rpc.request("host.openLink", { url }).catch((e: unknown) => console.warn(`the link did not open: ${e instanceof Error ? e.message : String(e)}`));
}

/**
 * The session whose chat a link was clicked in, when a web tab beside it may open: in the
 * desktop app that opens them, in the pane of a session on this machine. None in the chat with
 * Cophyla, a group's, or an agent's on another machine, whose localhost is not this one.
 */
function linkTabSession(node: HTMLElement): string | undefined {
  if (!state.hostWebTabs || !state.scopes.includes("sessions:write")) return undefined;
  const id = node.closest<HTMLElement>(".session[data-session]")?.dataset["session"];
  const card = id !== undefined ? state.sessions.get(id) : undefined;
  return card !== undefined && card.session.node === state.node ? card.session.id : undefined;
}

// A path in a message is a link where the view can open it: it says so as the mouse comes onto it.
document.addEventListener("pointerover", (ev) => {
  const node = (ev.target as Element | null)?.closest<HTMLElement>(".md-path[data-action]");
  if (node && ev.pointerType !== "touch") pathLinkOpens(node);
});

/** Closes the file open in the tab that shows; the focus, when it was in the viewer, goes back to the terminal or to the file's row. */
function closeViewer(): void {
  const tab = viewerKey();
  const open = ui.viewers.get(tab);
  if (!open) return;
  const focused = viewer.focused;
  ui.viewers.delete(tab);
  draw();
  if (!focused) return;
  if (terminal.shown !== undefined) terminal.focus();
  else roots.tabs.querySelector<HTMLElement>(`.explorer-tree .file-row[data-rel="${CSS.escape(open.rel)}"], .explorer-tree .file-row[data-viewing="1"]`)?.focus();
}

/**
 * A path the viewer was asked for is a folder (a chip or a terminal's link names folders too):
 * the viewer closes and the Files panel of the agent whose folder holds it shows it, that tab's
 * agent first. With no agent's folder holding it, the viewer shows what it holds, read from its
 * computer, which may read it with `terminal`; else it stays, saying it is a folder.
 */
function folderAsked(t: ViewerTarget): boolean {
  const at = viewedPath(state, t.from, t.rel);
  const home = at ? fileHome(state, at.node, at.path, ui.selected) : undefined;
  if (!home) {
    // A computer's own is the viewer's to list; a bare terminal's is read from its computer and listed so.
    if ("node" in t.from || !at || !state.scopes.includes("terminal")) return false;
    for (const [tab, v] of ui.viewers) if (v.opened === t.opened) ui.viewers.set(tab, { from: { node: at.node }, rel: fullRel(at.path), opened: ++opens, folder: true });
    draw();
    return true;
  }
  for (const [tab, v] of ui.viewers) if (v.opened === t.opened) ui.viewers.delete(tab);
  showFolder(home.session, home.rel);
  return true;
}

let viewerTimer: ReturnType<typeof setTimeout> | undefined;

/** The file an agent's folder shows in the viewer, read again once the agent's burst of tool results settles: an edit shows as it lands. */
function viewerSoon(session: string): void {
  const shown = viewer.shown;
  if (!shown || !("session" in shown.from) || shown.from.session !== session) return;
  clearTimeout(viewerTimer);
  viewerTimer = setTimeout(() => viewer.reload(), FILES_SETTLE_MS);
}

// The user was elsewhere, perhaps editing the file: it shows as it is now.
window.addEventListener("focus", () => viewer.reload());

// Ctrl+F finds in the file shown, wherever the focus is but in a field or a terminal, which keep their own.
document.addEventListener("keydown", (ev) => {
  if (ev.defaultPrevented || !(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.key.toLowerCase() !== "f" || !viewer.shown) return;
  if ((ev.target as Element | null)?.closest?.(".xterm, input, textarea, select, [contenteditable]")) return;
  ev.preventDefault();
  viewer.openFind();
});

/** The viewer's choices as the device kept them: where it sits and how wide, whether lines wrap, whether markdown and SVG show as written. */
function restoreViewerPrefs(value: unknown): void {
  if (!value || typeof value !== "object") return;
  const v = value as { dock?: unknown; width?: unknown; wrap?: unknown; source?: unknown };
  if (v.dock === "over" || v.dock === "beside") ui.viewerDock = v.dock;
  if (!viewerDrag) ui.viewerWidth = viewerWidth(v.width);
  if (typeof v.wrap === "boolean") ui.viewerWrap = v.wrap;
  if (typeof v.source === "boolean") ui.viewerSource = v.source;
}

/** The view the user last chose, as the device kept it; unset until they chose one. */
function restoreViewChoice(value: unknown): void {
  if (value === "chat" || value === "terminal") ui.view = value;
}

/**
 * The user chose the chat or a terminal, on `session`'s pane or on the chat's: every session's
 * pane and the chat's pane open on that from now on, until they choose again. Another session's
 * Messages pane stays its own choice (`keptChoices`). Kept on the device.
 */
function chooseView(view: "chat" | "terminal", session?: string): void {
  ui.view = view;
  ui.modes = keptChoices(ui.modes, session);
  prefs = { ...prefs, view };
  void rpc.request("host.savePrefs", { prefs }).catch(() => {});
}

/**
 * The chat's text size, stepped to `to` and kept on the device. The conversation on show (the
 * chat's, or the selected session's timeline, each its own scroller) stays where the user read
 * it: the row that was at the top stays at the top, and at the foot it stays there.
 */
function setChatScale(to: number): void {
  const pane = ui.selected !== undefined ? roots.sessions.querySelector<HTMLElement>(`.session[data-session="${CSS.escape(ui.selected)}"]`) : null;
  const stream = pane && !pane.hidden ? pane : roots.stream;
  const top = stream.getBoundingClientRect().top;
  const atEnd = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 8;
  const seen = [...stream.querySelectorAll<HTMLElement>(stream === roots.stream ? ".items > *" : ".timeline > *")].find((n) => n.getBoundingClientRect().bottom > top + 1);
  const offset = seen ? seen.getBoundingClientRect().top - top : 0;
  ui.chatScale = to;
  prefs = { ...prefs, chatScale: to };
  void rpc.request("host.savePrefs", { prefs }).catch(() => {});
  draw();
  if (atEnd) stream.scrollTop = stream.scrollHeight;
  else if (seen?.isConnected) stream.scrollTop += seen.getBoundingClientRect().top - top - offset;
}

function saveViewerPrefs(): void {
  prefs = { ...prefs, viewer: { dock: ui.viewerDock, width: ui.viewerWidth, wrap: ui.viewerWrap, source: ui.viewerSource } };
  void rpc.request("host.savePrefs", { prefs }).catch(() => {});
}

// --- a desktop beside the pane -------------------------------------------------------------------

/** Where the desktop sits: as the user docked it, and over the pane on a narrow window. */
function remoteDock(): ViewerDock {
  return narrow.matches ? "over" : ui.remoteDock;
}

/** The selected tab, by `viewerTab`'s key, and `chat` for the chat. */
function selectedTab(): string {
  return viewerTab(ui.selected, ui.terminal) ?? "chat";
}

/** Whether the desktop shows on the selected tab: one of its machine's, or the one it was opened or last shown on. */
function remoteShown(): boolean {
  const v = ui.remoteView;
  return v !== undefined && remoteHere(v, selectedTab(), tabNode(state, ui.selected, ui.terminal));
}

/**
 * The desktop shown beside the view, or over the pane, on its machine's tabs and the one it
 * was opened on; on another tab, or under a file or the context lying over the same pane, it
 * waits, its stream hidden and kept, and the pane takes the width. Beside it, the pinned
 * prompts centre over the pane rather than the frame, clear of the stream.
 */
function syncRemote(): void {
  const v = ui.remoteView;
  if (!v) {
    remotePanel.hide();
    syncPinned(false);
    return;
  }
  const dock = remoteDock();
  const here = remoteShown();
  const parent = document.getElementById(dock === "over" ? "panes" : "body")!;
  remotePanel.show(v, parent, { dock, width: ui.remoteWidth, dockable: !narrow.matches, connected: state.connected, moonlight: state.client?.kind === "ui", concealed: !here || (dock === "over" && (viewer.shown !== undefined || contextView.shown || ui.devices !== undefined)) });
  syncPinned(here && dock === "beside");
}

/** The web tabs open beside agents' chats, as the node has them, once connected. */
async function loadWebTabs(): Promise<void> {
  if (!state.hostWebTabs || !state.scopes.includes("sessions:read")) return;
  try {
    const r = (await rpc.request("webtab.list", {})) as { tabs: WebTab[] };
    resetWebTabs(ui.web, r.tabs);
    draw();
  } catch {
    // a node too old to keep web tabs has none
  }
}

/** Where a link clicked in an agent's chat opens, as the node keeps it, once connected. */
async function loadWebLinks(): Promise<void> {
  if (!state.hostWebTabs || !state.scopes.includes("sessions:read")) return;
  try {
    foldWebLinks(ui.web, (await rpc.request("webtabs.get", {})) as WebTabsSettings);
  } catch {
    // refused, or a node that cannot say: what was known stands, else the default (localhost links in a tab)
  }
}

/**
 * Opens a web tab beside a session's chat: a blank one, whose address the user types, or a page.
 * Whether it opened; why not is said unless `quiet`, when the caller has somewhere else to open it.
 */
async function openWebTab(session: string, url?: string, quiet = false): Promise<boolean> {
  try {
    const r = (await rpc.request("webtab.open", { session, ...(url ? { url } : {}) })) as { tab: WebTab };
    foldWebTab(ui.web, r.tab);
    draw();
    return true;
  } catch (e) {
    if (!quiet) fail("The web tab did not open", e);
    return false;
  }
}

/** A session's Web button: its tabs shown or put away, or a first one opened. */
function toggleWeb(session: string): void {
  if (sessionTabs(ui.web, session).length === 0) {
    void openWebTab(session);
    return;
  }
  if (ui.web.away.has(session)) ui.web.away.delete(session);
  else ui.web.away.add(session);
  draw();
}

/**
 * The selected session's web tabs beside the pane, or over it on a narrow window. They wait,
 * their pages hidden and kept, on another tab, under the desktop beside the pane, a file, the
 * context or the devices page.
 */
function syncWeb(): void {
  const session = ui.terminal === undefined && ui.group === undefined ? ui.selected : undefined;
  const tab = session !== undefined && state.hostWebTabs && webShown(ui.web, session) ? activeTab(ui.web, session) : undefined;
  if (!session || !tab) {
    webPanel.hide();
    return;
  }
  const dock: ViewerDock = narrow.matches ? "over" : "beside";
  const parent = document.getElementById(dock === "over" ? "panes" : "body")!;
  webPanel.show(session, sessionTabs(ui.web, session), tab, parent, {
    dock,
    width: ui.webWidth,
    concealed: remoteShown() || viewer.shown !== undefined || contextView.shown || ui.devices !== undefined,
  });
}

/** The pinned prompts over the pane's column while the desktop takes the right of the window. */
function syncPinned(beside: boolean): void {
  if (!beside) {
    if (roots.app.dataset["remote"] !== undefined) delete roots.app.dataset["remote"];
    return;
  }
  const panes = document.getElementById("panes")!.getBoundingClientRect();
  roots.app.dataset["remote"] = "beside";
  roots.app.style.setProperty("--pinned-left", `${Math.round(panes.left + panes.width / 2)}px`);
  roots.app.style.setProperty("--pinned-room", `${Math.round(panes.width)}px`);
}

/** What of the view lies over the desktop now: the QR code shown large, a rail over a phone's pane, the menus, the pinned prompts. */
function remoteCover(): RemoteCover {
  const box = (e: Element) => {
    const r = e.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  };
  const menus = Array.from(roots.app.querySelectorAll<HTMLElement>(".rail-menu, .new-terminal-menu"))
    .filter((m) => !m.hidden && m.getClientRects().length > 0)
    .map(box);
  return {
    covered: ui.qrZoom === true || (phone.matches && railShown()),
    menus,
    ...(roots.pinned.hidden ? {} : { pinned: box(roots.pinned) }),
  };
}

/**
 * Shows a node's desktop beside the view: the node's ticket to a page the host lays over the
 * view, one desktop at a time. The first time, the host asks to pair this node's viewer, so
 * the panel says it is opening meanwhile. Closed before it opened, the stream ends.
 */
async function openBeside(node: string): Promise<void> {
  if (!state.scopes.includes("remote")) return;
  const name = state.nodes.get(node)?.name ?? node;
  const old = ui.remoteView;
  const from = selectedTab();
  if (old?.node === node && old.phase !== "failed") {
    // open already, hidden on this tab: it shows here too, as it was
    if (!remoteShown()) {
      ui.remoteView = remoteViewStep(old, { type: "show", from });
      putRailAway();
      draw();
    }
    return;
  }
  if (old?.stream) void rpc.request("host.close", { stream: old.stream }).catch(() => {});
  ui.remoteView = remoteViewStep(old, { type: "open", node, name, from });
  putRailAway();
  draw();
  try {
    const opened = await rpc.request<{ url?: string; stream?: string; video?: { width: number; height: number } }>("remote.open", remoteOpenParams(node, { embed: true }));
    if (!opened.url || !opened.stream) {
      // a node from before the desktop beside the view opens Moonlight's window instead
      ui.remoteView = remoteViewStep(ui.remoteView, { type: "failed", node, error: "Cophyla on this machine is older than the desktop beside the view: it opened Moonlight's window instead. Update it to show desktops here." });
      draw();
      return;
    }
    const stream = opened.stream;
    if (ui.remoteView?.node !== node || ui.remoteView.phase !== "opening") {
      void rpc.request("remote.close", { stream }).catch(() => {});
      return;
    }
    await rpc.request("host.open", { node, url: opened.url, stream, embed: true });
    const was = ui.remoteView;
    ui.remoteView = remoteViewStep(was, { type: "opened", node, stream, ...(opened.video ? { video: opened.video } : {}) });
    noteDoorStream(node, "beside", stream);
    // closed while the host opened it
    if (ui.remoteView?.stream !== stream) void rpc.request("host.close", { stream }).catch(() => {});
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ui.remoteView = remoteViewStep(ui.remoteView, { type: "failed", node, error: connectWords(e instanceof ViewRpcError ? e.code : undefined, message) });
  }
  draw();
}

/** Closes the desktop beside the view: the host closes its page, and the node ends the stream. */
function closeBeside(): void {
  const v = ui.remoteView;
  if (v) forgetDoorStream(v.node);
  ui.remoteView = remoteViewStep(v, { type: "close" });
  if (v?.stream) void rpc.request("host.close", { stream: v.stream }).catch(() => {});
  draw();
}

/** The desktop beside the view, in Moonlight's own window instead: the quickest it can be. */
function moonlightInstead(): void {
  const node = ui.remoteView?.node;
  if (!node) return;
  closeBeside();
  void openRemote(node);
}

/** Shares a node's desktop, or stops; the node's next `remote.state` shows how it went. */
async function shareRemote(node: string, on: boolean): Promise<void> {
  if (!state.scopes.includes("remote") || ui.sharing.has(node)) return;
  ui.sharing.set(node, on ? "on" : "off");
  draw();
  try {
    await rpc.request(on ? "remote.enable" : "remote.disable", { node });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    dispatch({ type: "error", message: `${on ? "share" : "stop sharing"}: ${shareWords(message, state.nodes.get(node)?.name ?? node)}` });
  } finally {
    ui.sharing.delete(node);
    draw();
  }
}

/**
 * Switches a machine's sign-in door on or off, or takes its service off the machine
 * (`remove`); the node's next `remote.state` shows how it went. On the first time, and for
 * Remove, Windows asks for an administrator on that machine's own screen.
 */
async function setDoor(node: string, on: boolean, remove = false): Promise<void> {
  if (!state.scopes.includes("remote") || ui.doorBusy!.has(node)) return;
  ui.doorBusy!.set(node, remove ? "remove" : on ? "on" : "off");
  draw();
  try {
    await rpc.request("remote.door", { node, on, ...(remove ? { remove: true } : {}) });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    dispatch({ type: "error", message: `sign-in door: ${doorErrorWords(message, state.nodes.get(node)?.name ?? node)}` });
  } finally {
    ui.doorBusy!.delete(node);
    draw();
  }
}

/** The streams this view opened to machines at their sign-in screens, to open again once someone signs in there and Cophyla takes the desktop over. */
let doorStreams: DoorStream[] = [];

/** A stream opened just now: kept, when its machine is at its sign-in screen. */
function noteDoorStream(node: string, how: DoorStream["how"], stream: string | undefined): void {
  if (!state.nodes.get(node)?.door) return;
  doorStreams = [...doorStreams.filter((s) => s.node !== node), { node, how, at: Date.now(), ...(stream ? { stream } : {}) }];
}

/** The user closed a stream themselves while its machine was still at its door: it is not opened again. */
function forgetDoorStream(node: string): void {
  if (state.nodes.get(node)?.door) doorStreams = doorStreams.filter((s) => s.node !== node);
}

/** Opens again, once each, the streams whose machine is itself again with its host ready. */
function reopenDoorStreams(): void {
  if (doorStreams.length === 0) return;
  const now = Date.now();
  const due: DoorStream[] = [];
  doorStreams = doorStreams.filter((s) => {
    const step = doorReopenStep(s, state, now);
    if (step === "reopen") due.push(s);
    return step === "wait";
  });
  for (const s of due) {
    if (s.how === "beside") {
      // the page the door served is gone with it: the panel opens again on the node's own
      if (ui.remoteView?.node === s.node) {
        const old = ui.remoteView;
        ui.remoteView = remoteViewStep(old, { type: "close" });
        if (old.stream) void rpc.request("host.close", { stream: old.stream }).catch(() => {});
      }
      void openBeside(s.node);
    } else void openRemote(s.node);
  }
}

/** The desktop panel's place as the device kept it: beside or over the pane, and how wide. */
function restoreRemotePrefs(value: unknown): void {
  if (!value || typeof value !== "object") return;
  const v = value as { dock?: unknown; width?: unknown };
  if (v.dock === "over" || v.dock === "beside") ui.remoteDock = v.dock;
  if (!viewerDrag) ui.remoteWidth = remoteViewWidth(v.width);
}

function saveRemotePrefs(): void {
  prefs = { ...prefs, remoteView: { dock: ui.remoteDock, width: ui.remoteWidth } };
  void rpc.request("host.savePrefs", { prefs }).catch(() => {});
}

// --- the dividers of the file viewer and the desktop ---------------------------------------------

/** The room the pane keeps beside the viewer, whatever the divider is dragged to. */
const PANE_MIN = 320;

/** The panels a divider widens: the file viewer, the desktop beside the pane, and the web tabs. */
type Panel = "file" | "remote" | "web";

/** A divider is held: whose, and where in the panel the pointer took it, from its left edge. */
let viewerDrag: { pointer: number; grab: number; panel: Panel } | undefined;

function panelOf(split: Element): Panel {
  return split.closest(".remote-view") ? "remote" : split.closest(".web-view") ? "web" : "file";
}

function panelEl(panel: Panel): HTMLElement {
  return panel === "remote" ? remotePanel.el : panel === "web" ? webPanel.el : viewer.el;
}

/** The most of the width a panel may take: what leaves the pane its room beside the rail. */
function widestViewer(): number | undefined {
  const body = document.getElementById("body")!.getBoundingClientRect();
  if (body.width <= 0) return undefined;
  const rail = railShown() && !phone.matches ? roots.tabs.getBoundingClientRect().width : 0;
  return ((body.width - rail - PANE_MIN) / body.width) * 100;
}

/** The share of the width a panel takes with its left edge at `x`, no more than the widest. */
function viewerWidthAt(x: number): number | undefined {
  const body = document.getElementById("body")!.getBoundingClientRect();
  const most = widestViewer();
  if (most === undefined) return undefined;
  return Math.min(((body.right - x) / body.width) * 100, most);
}

/** The divider moved: the viewer takes the width at once, and the device keeps it once it is let go. */
function setViewerWidth(value: number, save: boolean): void {
  ui.viewerWidth = viewerWidth(value);
  viewer.setWidth(ui.viewerWidth);
  if (save) saveViewerPrefs();
}

/** The same for the desktop, whose stream follows its slot; the pinned prompts follow the pane. */
function setRemoteWidth(value: number, save: boolean): void {
  ui.remoteWidth = remoteViewWidth(value);
  remotePanel.setWidth(ui.remoteWidth);
  syncPinned(remoteShown() && remoteDock() === "beside");
  if (save) saveRemotePrefs();
}

function setPanelWidth(panel: Panel, value: number, save: boolean): void {
  if (panel === "web") {
    ui.webWidth = remoteViewWidth(value);
    webPanel.setWidth(ui.webWidth);
    return;
  }
  if (panel === "remote") setRemoteWidth(value, save);
  else setViewerWidth(value, save);
}

document.addEventListener("pointerdown", (ev) => {
  const split = (ev.target as Element | null)?.closest<HTMLElement>(".viewer-split");
  if (!split || ev.button !== 0) return;
  ev.preventDefault();
  split.setPointerCapture(ev.pointerId);
  const panel = panelOf(split);
  viewerDrag = { pointer: ev.pointerId, grab: ev.clientX - panelEl(panel).getBoundingClientRect().left, panel };
  split.dataset["dragging"] = "true";
});
document.addEventListener("pointermove", (ev) => {
  if (!viewerDrag || ev.pointerId !== viewerDrag.pointer) return;
  const at = viewerWidthAt(ev.clientX - viewerDrag.grab);
  if (at !== undefined) setPanelWidth(viewerDrag.panel, at, false);
});
for (const type of ["pointerup", "pointercancel"] as const) {
  document.addEventListener(type, (ev) => {
    if (!viewerDrag || ev.pointerId !== viewerDrag.pointer) return;
    const panel = viewerDrag.panel;
    viewerDrag = undefined;
    const split = panelEl(panel).querySelector<HTMLElement>(".viewer-split");
    if (split) delete split.dataset["dragging"];
    setPanelWidth(panel, panel === "remote" ? ui.remoteWidth : ui.viewerWidth, true);
  });
}
document.addEventListener("dblclick", (ev) => {
  const split = (ev.target as Element | null)?.closest(".viewer-split");
  if (!split) return;
  const panel = panelOf(split);
  setPanelWidth(panel, panel === "remote" ? REMOTE_VIEW_WIDTH.usual : VIEWER_WIDTH.usual, true);
});
// From the keyboard: left widens the panel, right widens the pane, Shift by more.
document.addEventListener("keydown", (ev) => {
  const split = ev.target as Element | null;
  if (!split?.classList.contains("viewer-split")) return;
  const panel = panelOf(split);
  const [width, bounds] = panel === "remote" ? [ui.remoteWidth, REMOTE_VIEW_WIDTH] : [ui.viewerWidth, VIEWER_WIDTH];
  const step = ev.shiftKey ? 10 : 2;
  const to = ev.key === "ArrowLeft" ? width + step : ev.key === "ArrowRight" ? width - step : ev.key === "Home" ? bounds.min : ev.key === "End" ? bounds.max : undefined;
  if (to === undefined) return;
  ev.preventDefault();
  const most = widestViewer();
  setPanelWidth(panel, most !== undefined ? Math.min(to, most) : to, true);
});

/** The explorer's rows the arrows move through: folders and files, in order. */
function fileRows(): HTMLElement[] {
  return Array.from(roots.tabs.querySelectorAll<HTMLElement>(".explorer-tree .file-row[data-action=file]"));
}

/** Moves the focus to an explorer row, and marks it picked. */
function focusFile(row: HTMLElement | undefined): void {
  const s = shownExplorer();
  const rel = row?.dataset["rel"];
  if (!s || !row || rel === undefined) return;
  ui.picked.set(explorerKey(state, s), rel);
  draw();
  roots.tabs.querySelector<HTMLElement>(`.explorer-tree .file-row[data-rel="${CSS.escape(rel)}"]`)?.focus();
}

// The tree as VS Code's is walked: the arrows up and down, right to open a folder or step into
// it, left to close it or step out to its folder, Enter or Space to open or close one; on a
// file, Enter opens it in the viewer and goes there, Space opens it and stays in the tree.
document.addEventListener("keydown", (ev) => {
  const row = (ev.target as Element | null)?.closest?.<HTMLElement>(".explorer-tree .file-row[data-action=file]");
  const rel = row?.dataset["rel"];
  if (!row || rel === undefined || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  // Its menu, as the keyboard opens one: under the row's name.
  if (ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey)) {
    ev.preventDefault();
    keyedMenuAt = Date.now();
    const at = row.querySelector(".file-name")?.getBoundingClientRect() ?? row.getBoundingClientRect();
    openFileMenu(rel, row.dataset["kind"] === "dir" ? "dir" : "file", at.left, at.bottom + 2);
    return;
  }
  const rows = fileRows();
  const i = rows.indexOf(row);
  const dir = row.dataset["kind"] === "dir";
  const open = row.getAttribute("aria-expanded") === "true";
  switch (ev.key) {
    case "ArrowDown":
      focusFile(rows[i + 1]);
      break;
    case "ArrowUp":
      focusFile(rows[i - 1]);
      break;
    case "Home":
      focusFile(rows[0]);
      break;
    case "End":
      focusFile(rows[rows.length - 1]);
      break;
    case "ArrowRight":
      if (dir && !open) toggleFolder(rel, true);
      else if (dir) focusFile(rows[i + 1]?.dataset["rel"]?.startsWith(`${rel}/`) ? rows[i + 1] : undefined);
      break;
    case "ArrowLeft": {
      if (dir && open) {
        toggleFolder(rel, false);
        break;
      }
      const parent = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : undefined;
      if (parent !== undefined) focusFile(rows.find((r) => r.dataset["rel"] === parent));
      break;
    }
    case "Enter":
      pickFile(row, true);
      break;
    case " ":
      pickFile(row);
      break;
    default:
      return;
  }
  ev.preventDefault();
});

/** What an explorer row carries when dragged: its path, beside the text any other drop takes. */
const PATH_TYPE = "application/x-cophyla-path";

/**
 * What a drag brings that lands as paths: an explorer row, or files and folders from the
 * desktop (Explorer, the Finder, a file manager) when the host can say where they are, since a
 * page learns only their names (dropped.ts). WebKitGTK shows a page no dropped file at all,
 * only a `text/uri-list` it keeps empty ("uri"); a link dragged in has that type too, and the
 * two are told apart at the drop, the first moment a page may read what a drag carries.
 */
function dragKind(data: DataTransfer | null): "row" | "files" | "uri" | undefined {
  if (!data) return undefined;
  if (data.types.includes(PATH_TYPE)) return "row";
  if (!state.hostFilePaths) return undefined;
  if (data.types.includes("Files")) return "files";
  if (data.types.includes("text/uri-list") && !webview) return "uri";
  return undefined;
}

document.addEventListener("dragstart", (ev) => {
  const row = (ev.target as Element | null)?.closest?.<HTMLElement>(".file-row[draggable=true]");
  const path = row?.dataset["path"];
  if (!row || !path || !ev.dataTransfer) return;
  ev.dataTransfer.setData(PATH_TYPE, path);
  ev.dataTransfer.setData("text/plain", dropText(path));
  ev.dataTransfer.effectAllowed = "copy";
});

/** The input under the pane that shows, the chat's or the session's, where the user may type. */
function composerInput(): HTMLTextAreaElement | null {
  if (roots.composer.hidden) return null;
  return roots.composer.querySelector<HTMLTextAreaElement>("form:not([hidden]) textarea:not(:disabled)");
}

/**
 * Where a dragged path would land: the terminal on show, typed into as a paste; a text field,
 * which takes a row's text itself where it is dropped and files' paths at its caret; the pane
 * or its input's row, which puts it in the input at its caret; the Files panel, where files
 * from the desktop are copied into the folder they are dropped on; or nowhere.
 */
function dropTarget(target: EventTarget | null): "terminal" | "field" | "pane" | "files" | undefined {
  const node = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!node) return undefined;
  if (node.closest(".explorer") && shownExplorer() && state.scopes.includes("terminal")) return "files";
  if (terminal.el.contains(node)) return terminal.droppable ? "terminal" : undefined;
  if (node.matches("input[type=text], textarea")) return (node as HTMLInputElement).disabled ? undefined : "field";
  if (node.closest("#panes") && composerInput()) return "pane";
  return undefined;
}

/** Whose composer a form is: a session's send form (the session it shows), or the chat's. */
function composerOwner(form: Element | null): string | undefined {
  if (!form) return undefined;
  if (form.matches("form.send")) return (form as HTMLElement).dataset["session"] || undefined;
  if (form.matches("form.composer-form")) return CHAT;
  return undefined;
}

/** The paperclip and the strip of files attached to a message for an agent; false for any other press. */
function chatFilesClick(target: HTMLElement): boolean {
  const owner = target.closest<HTMLElement>(".chat-files")?.dataset["owner"];
  const key = target.dataset["key"];
  switch (target.dataset["action"]) {
    case "chat-attach":
      target.closest("form")?.querySelector<HTMLInputElement>(".chat-pick")?.click();
      return true;
    case "chat-file-remove":
      if (owner && key) chatFiles.remove(owner, key);
      return true;
    case "chat-file-relay":
      if (owner && key) chatFiles.relayOk(owner, key);
      return true;
    case "chat-files-cancel":
      if (owner) chatFiles.cancelWait(owner);
      return true;
    default:
      return false;
  }
}

/** The agent's chat a drop on the pane or on a composer's field goes to: the composer's under the pane, or the field's own. */
function dropOwner(where: "terminal" | "field" | "pane" | "files", target: EventTarget | null): string | undefined {
  if (where === "pane") return composerOwner(composerInput()?.closest("form") ?? null);
  if (where === "field") return composerOwner(target instanceof Element && target.matches(".send-text, .composer-text") ? target.closest("form") : null);
  return undefined;
}

/**
 * Files from a phone's or a browser's own device dropped on an agent's chat, where the app cannot
 * say their paths: uploaded and attached to the message. Handled here, before the rest.
 */
function chatUploadDrop(ev: DragEvent, drop: boolean): boolean {
  const data = ev.dataTransfer;
  if (state.hostFilePaths || !data || !data.types.includes("Files") || !state.scopes.includes("terminal")) return false;
  const where = dropTarget(ev.target);
  const owner = where === "pane" || where === "field" ? dropOwner(where, ev.target) : undefined;
  if (owner === undefined) return false;
  ev.preventDefault();
  data.dropEffect = "copy";
  if (drop) chatFiles.pick(owner, Array.from(data.files));
  return true;
}

/**
 * A drag over the group shown, which takes photos and files: a row of Files by its path, files
 * from the desktop by theirs where the host can say them (they stay where they are), and files
 * from a phone's or a browser's own picker as bytes, uploaded. Handled here, before the rest.
 */
function groupDrop(ev: DragEvent, drop: boolean): boolean {
  const node = ev.target instanceof Element ? ev.target : null;
  const group = node?.closest(".group-pane") ? team.mayAttach() : undefined;
  const data = ev.dataTransfer;
  if (group === undefined || !data || !(data.types.includes(PATH_TYPE) || data.types.includes("Files"))) return false;
  ev.preventDefault();
  data.dropEffect = "copy";
  if (!drop) return true;
  const row = data.getData(PATH_TYPE);
  const s = shownExplorer();
  if (row && s) {
    team.media.paths(group, s.node, [row]);
    return true;
  }
  const files = Array.from(data.files);
  const here = state.client?.node;
  if (state.hostFilePaths && here !== undefined && files.length > 0) {
    dropped.paths(files).then(
      (paths) => team.media.paths(group, here, paths),
      (e: unknown) => fail("attach", e),
    );
    return true;
  }
  team.media.pick(group, files, true);
  return true;
}

// Files pasted into an agent's chat's field are attached (a screenshot, files copied in a file manager), not their names typed.
document.addEventListener("paste", (ev) => {
  const field = ev.target as Element | null;
  const owner = field?.matches?.(".send-text, .composer-text") ? composerOwner(field.closest("form")) : undefined;
  const files = Array.from(ev.clipboardData?.files ?? []);
  if (owner === undefined || files.length === 0 || !state.scopes.includes("terminal")) return;
  ev.preventDefault();
  chatFiles.pick(owner, files);
});

// A photo pasted into a group's composer is attached, not its file name typed.
document.addEventListener("paste", (ev) => {
  const group = (ev.target as Element | null)?.matches?.(".group-text") ? team.mayAttach() : undefined;
  const files = Array.from(ev.clipboardData?.files ?? []);
  if (group === undefined || files.length === 0) return;
  ev.preventDefault();
  team.media.pick(group, files, true);
});

document.addEventListener("dragover", (ev) => {
  // a tab or a section's heading dragged within the rail's list
  if (sections.dragover(ev)) return;
  if (groupDrop(ev, false) || chatUploadDrop(ev, false)) return;
  const kind = dragKind(ev.dataTransfer);
  if (!kind) return;
  const where = dropTarget(ev.target);
  // A text field takes a row's text itself; files it would not, nor those WebKitGTK hid, of
  // which it would take the first one's URI. A row stays where it is in Files.
  if (where === undefined || ((where === "field" || where === "files") && kind === "row")) return;
  ev.preventDefault();
  ev.dataTransfer!.dropEffect = "copy";
  markDrop(where === "files" ? dropFolder(ev.target) : undefined);
});

document.addEventListener("dragleave", (ev) => {
  if (!roots.tabs.contains(ev.relatedTarget as Node | null)) markDrop(undefined);
});

/** The folder in Files a drop there goes into: the folder row under it, else the folder Files shows. */
function dropFolder(target: EventTarget | null): HTMLElement | undefined {
  const node = target instanceof Element ? target : null;
  return node?.closest<HTMLElement>(".explorer-tree .file-row[data-kind=dir]") ?? roots.tabs.querySelector<HTMLElement>(".explorer") ?? undefined;
}

let dropMarked: HTMLElement | undefined;

/** Marks where a drop into Files would go, while a drag is over it. */
function markDrop(el: HTMLElement | undefined): void {
  if (dropMarked === el) return;
  if (dropMarked) delete dropMarked.dataset["drop"];
  dropMarked = el;
  if (el) el.dataset["drop"] = "1";
}

document.addEventListener("drop", (ev) => {
  if (sections.drop(ev)) {
    markDrop(undefined);
    return;
  }
  markDrop(undefined);
  if (groupDrop(ev, true) || chatUploadDrop(ev, true)) return;
  const kind = dragKind(ev.dataTransfer);
  if (!kind) return;
  const where = dropTarget(ev.target);
  if (where === undefined || ((where === "field" || where === "files") && kind === "row")) return;
  if (where === "files") {
    // a link dragged in is no file
    if (kind === "uri" && ev.dataTransfer!.getData("text/uri-list") !== "") return;
    ev.preventDefault();
    const rel = dropFolder(ev.target)?.dataset["rel"] ?? "";
    const files = Array.from(ev.dataTransfer!.files);
    const paths = kind === "uri" ? dropped.hidden() : files.length > 0 ? dropped.paths(files) : Promise.resolve([]);
    paths.then(
      (p) => void copyDropped(p, rel),
      (e: unknown) => fail("copy", e),
    );
    return;
  }
  // A link has its URL in the list; files WebKitGTK hid leave the list empty. A field, which
  // would have put the link in had the view not taken the drag, is given it; elsewhere it is
  // the web view's.
  const links = kind === "uri" ? ev.dataTransfer!.getData("text/uri-list") : "";
  if (links !== "") {
    if (where !== "field") return;
    ev.preventDefault();
    const text = linkText(links);
    if (text !== "") land(where, text, ev.target as HTMLInputElement);
    return;
  }
  ev.preventDefault();
  // On an agent's chat whose agent works on another machine than the files are on, they are
  // attached, sent there first: their paths here would name nothing there.
  const owner = dropOwner(where, ev.target);
  const away = owner !== undefined && state.scopes.includes("terminal") ? chatNode(state, owner) : undefined;
  if (kind === "row") {
    const path = ev.dataTransfer!.getData(PATH_TYPE);
    const from = shownExplorer()?.node;
    if (owner !== undefined && away !== undefined && from !== undefined && from !== away) chatFiles.paths(owner, from, [path]);
    else land(where, dropText(path));
    return;
  }
  const here = state.client?.node;
  const field = where === "field" ? (ev.target as HTMLInputElement) : undefined;
  const put = (paths: string[]) => {
    if (owner !== undefined && away !== undefined && here !== undefined && here !== away) chatFiles.paths(owner, here, paths);
    else land(where, dropTexts(paths), field);
  };
  if (kind === "uri") {
    dropped.hidden().then(put, (e: unknown) => console.warn(`the dropped files did not land: ${e instanceof Error ? e.message : String(e)}`));
    return;
  }
  const files = Array.from(ev.dataTransfer!.files);
  if (files.length === 0) return;
  dropped.paths(files).then(put, (e: unknown) => console.warn(`the dropped files did not land: ${e instanceof Error ? e.message : String(e)}`));
});

/**
 * Files and folders dropped from the desktop onto Files: each is copied from this computer into
 * the folder dropped on, on the machine the agent works on, as Send to… sends. The ones that
 * would ride the relay and are big are asked about in the panel first.
 */
async function copyDropped(paths: string[], rel: string, relayOk = false): Promise<void> {
  const s = shownExplorer();
  const here = state.client?.node;
  if (!s || here === undefined || paths.length === 0) return;
  const place = explorerKey(state, s);
  const dir = joinPath(state.explorers.get(place)?.root ?? s.cwd, rel);
  const asked: { paths: string[]; bytes: number } = { paths: [], bytes: 0 };
  for (const path of paths) {
    try {
      const r = await rpc.request<{ transfer?: Transfer; confirm?: TransferConfirm }>("transfer.start", { from: { node: here, path }, to: { node: s.node, dir }, ...(relayOk ? { relayOk: true } : {}) });
      if (r.confirm) {
        asked.paths.push(path);
        asked.bytes += r.confirm.bytes;
      } else if (r.transfer) {
        dispatch({ type: "transfer.state", params: r.transfer });
        ui.folded.delete("transfers");
      }
    } catch (e) {
      // an app built before transfers refuses the request in its own host: the rest would be refused too
      if (appTooOld(e)) {
        fail("copy", new Error("update the app to send files"));
        break;
      }
      fail("copy", e);
    }
  }
  if (asked.paths.length > 0) ui.dropConfirm = { place, rel, ...asked };
  draw();
}

/** Dropped paths, landing where they were dropped: typed into the terminal, or put in a field at its caret (the pane's is its input's). */
function land(where: "terminal" | "field" | "pane" | "files", text: string, field?: HTMLInputElement | HTMLTextAreaElement): void {
  if (where === "files") return;
  if (where === "terminal") {
    // With a space after it, as macOS's terminals drop a file, so the next one dropped is a word of its own.
    terminal.paste(`${text} `);
    return;
  }
  const input = field ?? composerInput();
  if (!input) return;
  input.focus();
  // After what is there, never over it: a field leaves what was dropped on it selected. A
  // word right before it is kept apart by a space.
  const at = input.selectionEnd ?? input.value.length;
  const spaced = at > 0 && !/\s/.test(input.value[at - 1]!) ? ` ${text}` : text;
  input.setRangeText(spaced, at, at, "end");
  // As if typed: the session's draft keeps it.
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

// --- the user --------------------------------------------------------------------------------------

/**
 * Opens the selected tab afresh, or the chat: every other tab drops its timeline, the node is
 * told which session's events to stream, and the tab loads its newest page, on every client
 * (a phone's is smaller, `historyPage`). The chat loads its own newest page on connect.
 */
function openTab(): void {
  // A Kill or End left unconfirmed on the tab before is dropped; one on its way carries on.
  if (ui.kill?.phase === "asking") ui.kill = undefined;
  if (ui.end?.phase === "asking") ui.end = undefined;
  // A file a chip asked for, and the Files panel's menu, belonged to the tab before.
  ui.reveal = undefined;
  ui.fileMenu = undefined;
  dispatch({ type: "tab.open", session: ui.selected });
  watch();
  if (ui.selected !== undefined && state.connected) firstPages.set(ui.selected, loadEarlier(ui.selected));
  pins.readShown();
  // An agent's files show as its tab opens, read afresh.
  refreshExplorer();
}

/** Shows a session's tab, or the chat when `session` is undefined, and puts the cursor in its input. Says whether another tab was showing. */
function select(session: string | undefined): boolean {
  if (session !== undefined && !state.sessions.has(session)) return false;
  const changed = session !== ui.selected || ui.terminal !== undefined || ui.group !== undefined;
  ui.selected = session;
  ui.terminal = undefined;
  ui.group = undefined;
  // A tab picked is what the pane is to show: Devices, New group and Teammates go from over it.
  ui.devices = undefined;
  team.closeOverlay();
  putRailAway();
  if (changed) openTab();
  draw();
  roots.composer.querySelector<HTMLTextAreaElement>("form:not([hidden]) textarea")?.focus();
  return changed;
}

/** Shows a bare terminal's tab: no session's events stream meanwhile. */
function selectTerminal(id: string): void {
  if (!state.terminals.has(id)) return;
  const changed = ui.terminal !== id || ui.selected !== undefined || ui.group !== undefined;
  ui.selected = undefined;
  ui.terminal = id;
  ui.group = undefined;
  ui.devices = undefined;
  team.closeOverlay();
  putRailAway();
  if (changed) openTab();
  draw();
  terminal.focus();
}

/** Shows a group chat's tab, or the chat with none: no session's events stream meanwhile, and its posts are asked for unless they are here. */
function selectGroup(id: string | undefined): void {
  if (id === undefined) {
    select(undefined);
    return;
  }
  if (!state.groups.has(id)) return;
  const changed = ui.group !== id || ui.selected !== undefined || ui.terminal !== undefined;
  ui.selected = undefined;
  ui.terminal = undefined;
  ui.group = id;
  ui.devices = undefined;
  team.closeOverlay();
  putRailAway();
  if (changed) openTab();
  team.opened(id);
  draw();
  if (!phone.matches) roots.groups.querySelector<HTMLTextAreaElement>(".group-text:not(:disabled)")?.focus();
}

document.addEventListener("click", (ev) => {
  // New terminal's menu, and the ⋮ menu, close on a click anywhere but in them or on their buttons.
  if (ui.newTerminal && !(ev.target as Element | null)?.closest(".new-terminal-menu, .new-terminal-pick")) closeNewTerminal();
  if (ui.railMenu && !(ev.target as Element | null)?.closest(".rail-menu, .rail-more")) {
    ui.railMenu = undefined;
    draw();
  }
  notes.outside(ev.target as Element | null);
  if (ui.fileMenu && !(ev.target as Element | null)?.closest(".file-menu")) closeFileMenu();
  team.outside(ev.target as Element | null);
  lead.outside(ev.target as Element | null);
  pins.outside(ev.target as Element | null);
  sections.outside(ev.target as Element | null);
  head.outside(ev.target as Element | null);
  const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-action]");
  if (!target || (target as HTMLButtonElement).disabled) return;
  // Group chats' and teammates' own, and the share form's folder picker; then Lead and its list; then a session's ⚙ menu; then a Messages pane's.
  if (team.click(target) || lead.click(target) || pins.click(target) || sections.click(target) || head.click(target) || talks.click(target) || track.click(target) || notes.click(target) || listen.click(target) || ports.click(target)) return;
  if (chatFilesClick(target)) return;
  switch (target.dataset["action"]) {
    case "window-latest":
      if (target.dataset["session"]) void latest(target.dataset["session"]);
      return;
    case "answer": {
      const form = target.closest<HTMLFormElement>("form.ask-form");
      if (form && target.dataset["ask"] && target.dataset["option"]) void answer(target.dataset["ask"], form, target.dataset["option"]);
      return;
    }
    case "focus":
      if (target.dataset["session"]) void focus(target.dataset["session"]);
      return;
    case "goto":
      if (target.dataset["kind"] && target.dataset["ref"]) goto(target.dataset["kind"], target.dataset["ref"], target.dataset["message"]);
      return;
    case "link":
    case "path":
      followLink(target);
      return;
    case "reveal-file": {
      const line = Number(target.dataset["line"]);
      if (target.dataset["node"] && target.dataset["path"]) revealFile(target.dataset["node"], target.dataset["path"], Number.isInteger(line) && line > 0 ? line : undefined);
      return;
    }
    case "viewer-close":
      closeViewer();
      return;
    case "viewer-refresh":
      viewer.reload();
      return;
    case "viewer-wrap":
      ui.viewerWrap = !ui.viewerWrap;
      saveViewerPrefs();
      draw();
      return;
    case "viewer-mode": {
      const mode = target.dataset["mode"];
      if (mode !== "preview" && mode !== "source") return;
      ui.viewerSource = mode === "source";
      viewer.pick();
      saveViewerPrefs();
      draw();
      return;
    }
    case "viewer-dock":
      ui.viewerDock = ui.viewerDock === "over" ? "beside" : "over";
      saveViewerPrefs();
      draw();
      return;
    case "session-kill":
      if (target.dataset["session"]) ui.kill = { session: target.dataset["session"], phase: "asking" };
      draw();
      return;
    case "session-kill-confirm":
      if (target.dataset["session"] && ui.kill?.phase === "asking") void killSession(target.dataset["session"]);
      return;
    case "session-kill-cancel":
      ui.kill = undefined;
      draw();
      return;
    case "task-pause":
    case "task-resume":
    case "task-complete":
      if (target.dataset["task"]) void taskAction(target.dataset["task"], target.dataset["action"].slice("task-".length) as "pause" | "resume" | "complete");
      return;
    case "select": {
      // A prompt only its terminal answers opens the session on its terminal.
      const session = target.dataset["session"];
      const onTerminal = session !== undefined && target.dataset["mode"] === "terminal";
      if (onTerminal) ui.modes.set(session, "terminal");
      select(session);
      if (onTerminal) terminal.focus();
      return;
    }
    case "select-terminal":
      if (target.dataset["terminal"]) selectTerminal(target.dataset["terminal"]);
      return;
    case "new-terminal":
      void toggleNewTerminal();
      return;
    case "new-terminal-go": {
      const q = quickPlace(state, { session: ui.selected, terminal: ui.terminal }, ui.lastPlace);
      if (q) void newTerminal(q.place, q.cwd);
      return;
    }
    case "rail-more":
      ui.railMenu = ui.railMenu ? undefined : {};
      draw();
      if (ui.railMenu) roots.tabs.querySelector<HTMLButtonElement>(".rail-menu-item:not(:disabled)")?.focus();
      return;
    case "change-view":
      void changeView();
      return;
    case "chat-restart":
      void restartChat();
      return;
    case "update-apply":
      void applyUpdate("update");
      return;
    case "update-now":
      void applyUpdate("now");
      return;
    case "update-cancel":
      void applyUpdate("cancel");
      return;
    case "update-dismiss": {
      const note = selectUpdateNote(state);
      if (note) ui.update = { dismissed: note.version };
      draw();
      return;
    }
    case "chat-mode": {
      const mode = target.dataset["mode"];
      if (mode !== "chat" && mode !== "terminal") return;
      chooseView(mode);
      // The context lies over the conversation, not over a terminal.
      if (mode === "terminal") ui.contextOpen = false;
      draw();
      if (mode === "terminal") terminal.focus();
      return;
    }
    case "context-open":
      toggleContext();
      return;
    case "devices-open":
      openDevices(target.dataset["focus"]);
      return;
    case "devices-close":
      closeDevices(true);
      return;
    case "context-refresh":
      void contextView.refresh();
      return;
    case "context-close":
      closeContext();
      roots.composer.querySelector<HTMLButtonElement>(".context-open")?.focus();
      return;
    case "file-reveal":
      void revealInFileManager();
      return;
    case "settings":
      void openSettings();
      return;
    case "usage-details":
      void openSettings("usage");
      return;
    case "spend-names":
      ui.spendByProfile = !ui.spendByProfile;
      prefs = { ...prefs, spendNames: ui.spendByProfile ? "profile" : "email" };
      void rpc.request("host.savePrefs", { prefs }).catch(() => {});
      draw();
      return;
    case "new-terminal-in":
      if (target.dataset["place"]) void newTerminal(target.dataset["place"], target.dataset["cwd"], target.dataset["key"]);
      return;
    case "folder-browse":
      if (target.dataset["node"]) browseFolders(target.dataset["node"], target.dataset["name"] ?? "");
      return;
    case "folder-open":
      if (target.dataset["path"] !== undefined) void openFolder(target.dataset["path"], target.closest(".send-panel") !== null);
      return;
    case "folder-back":
      if (target.closest(".send-panel")) sendBack();
      else closeFolders();
      return;
    case "file-send":
      openSend();
      return;
    case "drop-relay": {
      const asked = ui.dropConfirm;
      ui.dropConfirm = undefined;
      if (asked) void copyDropped(asked.paths, asked.rel, true);
      draw();
      return;
    }
    case "drop-relay-cancel":
      ui.dropConfirm = undefined;
      draw();
      return;
    case "send-back":
      sendBack();
      return;
    case "send-machine":
      if (target.dataset["node"]) void pickSendMachine(target.dataset["node"]);
      return;
    case "send-here":
      void sendHere();
      return;
    case "send-relay":
      void sendHere(true);
      return;
    case "send-relay-cancel": {
      const send = ui.fileMenu?.send;
      if (send && !send.busy) send.confirm = undefined;
      draw();
      return;
    }
    case "transfer-cancel":
    case "transfer-retry":
    case "transfer-dismiss":
    case "transfer-reveal":
      if (target.dataset["id"]) void transferAction(target.dataset["id"], target.dataset["action"].slice("transfer-".length) as "cancel" | "retry" | "dismiss" | "reveal");
      return;
    case "transfer-dismiss-all":
      void dismissEnded();
      return;
    case "new-terminal-here": {
      const b = ui.newTerminal?.browse;
      if (b?.listing) void newTerminal(folderPlace(b.node), b.listing.path, folderPlace(b.node));
      return;
    }
    case "talk-stop":
      if (ui.talking) talk(false);
      return;
    case "talk-send":
      if (ui.talking) stopAndSend();
      return;
    case "talk-cancel":
      cancelVoice();
      return;
    case "agents-fold": {
      const session = target.dataset["session"];
      if (!session) return;
      ui.agentsFolded ??= new Set();
      if (ui.agentsFolded.has(session)) ui.agentsFolded.delete(session);
      else ui.agentsFolded.add(session);
      draw();
      return;
    }
    case "agent-show":
      if (target.dataset["call"]) showAgentCard(target.dataset["call"]);
      return;
    case "pane-mode": {
      const session = target.dataset["session"];
      const mode = target.dataset["mode"];
      if (!session || (mode !== "timeline" && mode !== "terminal" && mode !== "messages")) return;
      if (mode === "messages") ui.modes.set(session, mode);
      else chooseView(mode === "terminal" ? "terminal" : "chat", session);
      draw();
      if (mode === "terminal") terminal.focus();
      return;
    }
    case "chat-smaller":
    case "chat-larger": {
      const to = stepScale(ui.chatScale, target.dataset["action"] === "chat-larger" ? 1 : -1);
      if (to !== undefined) setChatScale(to);
      return;
    }
    case "term-fit":
      ui.fit = !ui.fit;
      draw();
      return;
    case "term-smaller":
    case "term-larger": {
      // A step from what it is drawn at, followed or driven, and fitted to the pane at it.
      const from = terminal.scale;
      const to = from !== undefined ? stepScale(from, target.dataset["action"] === "term-larger" ? 1 : -1) : undefined;
      if (to === undefined) return;
      ui.scale = to;
      ui.fit = true;
      draw();
      terminal.focus();
      return;
    }
    case "term-end":
      if (target.dataset["terminal"]) ui.end = { terminal: target.dataset["terminal"], phase: "asking" };
      draw();
      return;
    case "term-end-confirm":
      if (target.dataset["terminal"] && ui.end?.phase === "asking") void endTerminal(target.dataset["terminal"]);
      return;
    case "term-end-cancel":
      ui.end = undefined;
      draw();
      terminal.focus();
      return;
    case "session-fold":
      ui.headOpen = !ui.headOpen;
      draw();
      return;
    case "pinned-fold":
      ui.pinnedFolded = !ui.pinnedFolded;
      draw();
      return;
    case "group-fold": {
      const group = target.dataset["group"];
      if (group === undefined) return;
      if (ui.folded.has(group)) ui.folded.delete(group);
      else ui.folded.add(group);
      sections.folded(group);
      draw();
      return;
    }
    case "rail-tab": {
      const tab = target.dataset["tab"];
      if (tab !== "files" && tab !== "status") return;
      ui.railTab = tab;
      draw();
      if (tab === "files") refreshExplorer();
      return;
    }
    case "files-refresh":
      refreshExplorer();
      return;
    case "files-collapse": {
      const s = shownExplorer();
      if (s) ui.openDirs.delete(explorerKey(state, s));
      draw();
      return;
    }
    case "file":
      pickFile(target);
      return;
    case "rail-toggle":
      toggleRail();
      return;
    case "rail-close":
      putRailAway();
      draw();
      return;
    case "earlier":
      if (target.dataset["session"]) void loadEarlier(target.dataset["session"]);
      return;
    case "chat-history":
      // Load history before the first page is in, and Earlier after it: the page before the earliest loaded.
      void loadChat(state.chatLoaded ? state.oldestMessage : undefined);
      return;
    case "quick":
      dispatch({ type: "quick.toggle" });
      return;
    case "pair":
      void pair();
      return;
    case "pair-close":
      stopPairingClock();
      dispatch({ type: "pairing" });
      void loadControllers();
      return;
    case "account-login":
      void login();
      return;
    case "account-logout":
      void logout();
      return;
    case "account-open":
      // The daemon opened the browser for the desktop app; a phone opens the page through its host.
      if (state.login) void rpc.request("host.open", { url: state.login.verificationUrl }).catch((e: unknown) => fail("open", e));
      return;
    case "account-login-close":
      stopLoginClock();
      dispatch({ type: "login" });
      return;
    case "backup-on":
      // with a backup on the server under another passphrase, the form offers to start over instead
      ui.backupForm = target.classList.contains("backup-replace") ? "replace" : "enable";
      draw();
      target.closest(".backup-row")?.querySelector<HTMLInputElement>(".backup-pass")?.focus();
      return;
    case "backup-restore":
      ui.backupForm = "restore";
      draw();
      target.closest(".backup-row")?.querySelector<HTMLInputElement>(".backup-pass")?.focus();
      return;
    case "backup-replace":
      ui.backupForm = "replace";
      draw();
      return;
    case "backup-cancel":
      ui.backupForm = undefined;
      draw();
      return;
    case "backup-off":
      void backupOff();
      return;
    case "direct-switch":
      if (target.dataset["node"]) void directSwitch(target.dataset["node"], target.dataset["on"] !== "1");
      return;
    case "agents-accept":
      if (target.dataset["node"]) void acceptAgents(target.dataset["node"], target.dataset["on"] !== "1");
      return;
    case "controller-revoke":
      if (target.dataset["controller"]) void revokeController(target.dataset["controller"]);
      return;
    case "grant-form-node":
    case "grant-form-join":
    case "grant-form-phone":
    case "grant-form-browser":
      openGrantForm(target.dataset["action"].slice("grant-form-".length) as "node" | "join" | "phone" | "browser", target);
      return;
    case "key-copy":
      void copyKey();
      return;
    case "key-done":
      ui.copied = undefined;
      ui.qrZoom = false;
      dispatch({ type: "browser.key" });
      void loadGrants();
      void loadControllers();
      return;
    case "lan-enable":
      void setLan(true);
      return;
    case "lan-disable":
      void setLan(false);
      return;
    case "grant-form-close":
      ui.grantForm = undefined;
      draw();
      return;
    case "invite-copy":
      void copyInvite();
      return;
    case "invite-qr-zoom":
      ui.qrZoom = !ui.qrZoom;
      draw();
      return;
    case "invite-done":
      ui.copied = undefined;
      ui.qrZoom = false;
      dispatch({ type: "invite" });
      void loadGrants();
      void loadControllers();
      return;
    case "grant-cancel":
      if (target.dataset["grant"]) void revokeGrant(target.dataset["grant"]);
      return;
    case "connection-form-invite":
    case "connection-form-accept":
      ui.connectionForm = target.dataset["action"] === "connection-form-invite" ? "invite" : "accept";
      delete ui.connectionError;
      draw();
      roots.devices.querySelector<HTMLElement>(ui.connectionForm === "invite" ? ".connection-invite-form select" : ".connection-accept-form textarea")?.focus();
      return;
    case "connection-form-close":
      ui.connectionForm = undefined;
      delete ui.connectionError;
      draw();
      return;
    case "connection-end": {
      const id = target.dataset["connection"];
      // a code not used yet goes at once; a live connection is asked about in place
      if (id && state.connections.get(id)?.state === "pending") void endConnection(id);
      else ui.endingConnection = id;
      draw();
      return;
    }
    case "connection-end-confirm":
      ui.endingConnection = undefined;
      if (target.dataset["connection"]) void endConnection(target.dataset["connection"]);
      draw();
      return;
    case "connection-end-cancel":
      ui.endingConnection = undefined;
      draw();
      return;
    case "connection-code-copy":
      void copyConnectionCode();
      return;
    case "connection-code-done":
      ui.connectionCopied = undefined;
      dispatch({ type: "connection.code" });
      return;
    case "connections-open":
      openDevices("connections");
      return;
    case "session-web": {
      const session = target.dataset["session"];
      if (session) toggleWeb(session);
      return;
    }
    case "session-connect": {
      // the Connect panel under a session's header, opened on Invite someone, or closed again
      const session = target.dataset["session"];
      if (!session) return;
      ui.headConnect = ui.headConnect?.session === session ? undefined : { session, mode: "invite" };
      draw();
      focusHeadConnect();
      return;
    }
    case "session-connect-mode": {
      const mode = target.dataset["mode"] === "accept" ? "accept" : "invite";
      if (ui.headConnect && target.dataset["session"] === ui.headConnect.session) ui.headConnect = { session: ui.headConnect.session, mode };
      draw();
      focusHeadConnect();
      return;
    }
    case "session-connect-close": {
      // Done on the code takes it off the screen; the code stays good, listed in Devices until used or cancelled
      const made = ui.headConnect?.made;
      ui.headConnect = undefined;
      if (made !== undefined && state.connectionCode?.id === made) {
        ui.connectionCopied = undefined;
        dispatch({ type: "connection.code" });
        return;
      }
      draw();
      return;
    }
    case "node-remove":
      if (target.dataset["node"]) ui.removing = { node: target.dataset["node"], phase: "asking" };
      ui.leaving = undefined;
      draw();
      return;
    case "node-remove-confirm":
      if (target.dataset["node"]) void removeNode(target.dataset["node"]);
      return;
    case "node-leave":
      ui.leaving = "asking";
      ui.removing = undefined;
      draw();
      return;
    case "node-leave-confirm":
      void leavePrimary();
      return;
    case "node-account-join":
      void joinAccount();
      return;
    case "node-grant-cancel":
      ui.removing = undefined;
      ui.leaving = undefined;
      draw();
      return;
    case "node-promote":
      if (target.dataset["node"]) ui.promoting = { node: target.dataset["node"], phase: "asking" };
      ui.renaming = undefined;
      draw();
      return;
    case "node-promote-confirm":
      if (target.dataset["node"]) void promoteNode(target.dataset["node"]);
      return;
    case "node-promote-cancel":
      ui.promoting = undefined;
      draw();
      return;
    case "node-rename": {
      const node = target.dataset["node"];
      if (!node) return;
      ui.renaming = { node };
      ui.promoting = undefined;
      draw();
      const input = document.querySelector<HTMLInputElement>(`.node-card[data-node="${node}"] .node-rename-input`);
      input?.focus();
      input?.select();
      return;
    }
    case "node-rename-cancel":
      ui.renaming = undefined;
      draw();
      return;
    case "remote-open":
      if (target.dataset["node"]) void openRemote(target.dataset["node"]);
      return;
    case "remote-beside":
      if (target.dataset["node"]) void openBeside(target.dataset["node"]);
      return;
    case "remote-moonlight":
      if (target.dataset["node"]) void moonlightSettings(target.dataset["node"]);
      return;
    case "remote-share":
      if (target.dataset["node"]) void shareRemote(target.dataset["node"], true);
      return;
    case "remote-unshare":
      if (target.dataset["node"]) void shareRemote(target.dataset["node"], false);
      return;
    case "door-switch":
      if (target.dataset["node"]) void setDoor(target.dataset["node"], target.dataset["on"] !== "1");
      return;
    case "door-remove":
      if (target.dataset["node"]) void setDoor(target.dataset["node"], false, true);
      return;
    case "remote-view-moonlight":
      moonlightInstead();
      return;
    case "remote-view-dock":
      ui.remoteDock = remoteDock() === "over" ? "beside" : "over";
      saveRemotePrefs();
      draw();
      return;
    case "remote-view-close":
      closeBeside();
      return;
    case "remote-pin": {
      const node = target.dataset["node"];
      if (!node) return;
      apply(state, { type: "remote.pin", node });
      draw();
      target.closest(".node-remote")?.querySelector<HTMLInputElement>(".remote-pin-code")?.focus();
      return;
    }
    case "remote-pin-cancel":
      dispatch({ type: "remote.pin" });
      return;
    case "remote-invite":
      if (target.dataset["node"]) void inviteRemote(target.dataset["node"]);
      return;
    case "remote-invite-open":
      if (state.remoteInvite?.link) void rpc.request("host.open", { url: state.remoteInvite.link }).catch((e: unknown) => fail("open", e));
      return;
    case "remote-invite-close":
      stopInviteClock();
      dispatch({ type: "remote.invite" });
      return;
    case "remote-revoke": {
      // A device's line stands for each viewer it paired: its Moonlight and its web viewer go together.
      const node = target.dataset["node"];
      const viewers = (target.dataset["viewers"] ?? target.dataset["viewer"] ?? "").split(",").filter(Boolean);
      if (node && viewers.length > 0) void revokeViewers(node, viewers);
      return;
    }
    case "node-restart":
      void restartNode(false);
      return;
    case "node-restart-force":
      void restartNode(true);
      return;
    case "node-restart-cancel":
      ui.restart = undefined;
      draw();
      return;
    case "toggle": {
      const key = target.dataset["target"];
      if (!key) return;
      if (ui.expanded.has(key)) ui.expanded.delete(key);
      else ui.expanded.add(key);
      draw();
      return;
    }
    default:
      return;
  }
});

document.addEventListener("submit", (ev) => {
  const form = ev.target as HTMLFormElement;
  if (team.submit(form) || notes.submit(form) || ports.submit(form)) {
    ev.preventDefault();
    return;
  }
  if (form.classList.contains("ask-form")) {
    // Enter in the text box, or the Answer button: what is ticked and typed.
    ev.preventDefault();
    if (form.dataset["ask"]) void answer(form.dataset["ask"], form);
    return;
  }
  if (form.classList.contains("remote-pin-form")) {
    ev.preventDefault();
    void pairRemote(form);
    return;
  }
  if (form.classList.contains("node-rename-form")) {
    ev.preventDefault();
    void renameNode(form);
    return;
  }
  if (form.classList.contains("folder-go")) {
    // A path typed into the picker, gone to with Enter or Go.
    ev.preventDefault();
    const typed = form.querySelector<HTMLInputElement>(".folder-path")?.value.trim();
    if (typed) void openFolder(typed, form.closest(".send-panel") !== null);
    return;
  }
  if (form.classList.contains("backup-form")) {
    ev.preventDefault();
    void submitBackup(form);
    return;
  }
  if (form.classList.contains("node-invite-form")) {
    ev.preventDefault();
    submitNodeInvite(form);
    return;
  }
  if (form.classList.contains("phone-invite-form")) {
    ev.preventDefault();
    submitPhoneInvite(form);
    return;
  }
  if (form.classList.contains("browser-invite-form")) {
    ev.preventDefault();
    submitBrowserInvite(form);
    return;
  }
  if (form.classList.contains("node-join-form")) {
    ev.preventDefault();
    void submitJoin(form);
    return;
  }
  if (form.classList.contains("session-connect-invite")) {
    ev.preventDefault();
    void makeConnectionCode(form);
    return;
  }
  if (form.classList.contains("session-connect-accept")) {
    ev.preventDefault();
    void useConnectionCode(form);
    return;
  }
  if (form.classList.contains("connection-invite-form")) {
    ev.preventDefault();
    void makeConnectionCode(form);
    return;
  }
  if (form.classList.contains("connection-accept-form")) {
    ev.preventDefault();
    void useConnectionCode(form);
    return;
  }
  if (form.classList.contains("composer-form")) {
    ev.preventDefault();
    const input = form.querySelector<HTMLTextAreaElement>(".composer-text");
    if (input && !input.disabled && (input.value.trim() || chatFiles.has(CHAT))) {
      // with files attached it goes once they are on the chat's machine, and the field empties then
      if (chatFiles.submit(CHAT, input.value)) return;
      const text = input.value;
      input.value = "";
      fitField(input);
      void chat(text);
    }
    return;
  }
  if (!form.classList.contains("send")) return;
  ev.preventDefault();
  const session = form.dataset["session"];
  const input = form.querySelector<HTMLTextAreaElement>(".send-text");
  // The box empties once the send is taken (`send`): a send that fails leaves the text to send again.
  // With files attached it goes once they are on the session's machine.
  if (session && input && !input.disabled && !chatFiles.submit(session, input.value)) void send(session, input.value);
});

// In New terminal's field, the arrow keys move along the places and Enter starts the shell in the one they are on.
document.addEventListener("keydown", (ev) => {
  if (!(ev.target as HTMLElement | null)?.matches?.(".new-terminal-filter") || ev.isComposing) return;
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    ev.preventDefault();
    stepNewTerminal(ev.key === "ArrowDown" ? 1 : -1);
  } else if (ev.key === "Enter") {
    ev.preventDefault();
    roots.tabs.querySelector<HTMLButtonElement>(".new-terminal-place[aria-selected='true']")?.click();
  }
});

// In a group's composer, the tags offered take the arrow keys, Enter and Tab; else Enter posts.
document.addEventListener("keydown", (ev) => {
  team.keydown(ev);
});

// In a note's reply box, Enter sends and Shift+Enter starts a new line.
document.addEventListener("keydown", (ev) => {
  notes.keydown(ev, enterSends);
});

// In the chat's input or a session's, Enter sends and Shift+Enter starts a new line.
document.addEventListener("keydown", (ev) => {
  const input = ev.target as HTMLElement | null;
  if (ev.defaultPrevented || !input?.matches?.(".composer-text, .send-text") || !enterSends(ev)) return;
  ev.preventDefault();
  input.closest("form")?.requestSubmit();
});

document.addEventListener("input", (ev) => {
  const input = ev.target as HTMLInputElement | HTMLTextAreaElement;
  if (team.input(input)) return;
  if (input.classList.contains("new-terminal-filter")) {
    filterNewTerminal(input.value);
    return;
  }
  if (input.classList.contains("composer-text")) {
    fitField(input as HTMLTextAreaElement);
    typing(input.value.trim() !== "");
    return;
  }
  const askForm = input.closest<HTMLFormElement>("form.ask-form");
  if (askForm) {
    refreshAskForm(askForm, state);
    return;
  }
  if (!input.classList.contains("send-text")) return;
  fitField(input as HTMLTextAreaElement);
  const session = input.closest<HTMLElement>(".send")?.dataset["session"];
  if (session) apply(state, { type: "draft", session, text: input.value });
});

document.addEventListener("change", (ev) => {
  if (team.change(ev.target as HTMLElement) || lead.change(ev.target as HTMLElement) || head.change(ev.target as HTMLElement)) return;
  const picker = ev.target as HTMLInputElement | null;
  if (picker?.classList?.contains("chat-pick")) {
    const owner = composerOwner(picker.closest("form"));
    if (owner !== undefined && picker.files) chatFiles.pick(owner, Array.from(picker.files));
    picker.value = "";
    return;
  }
  const askForm = (ev.target as HTMLElement | null)?.closest<HTMLFormElement>("form.ask-form");
  if (askForm) refreshAskForm(askForm, state);
  // one session on a shared computer has no length to pick
  if ((ev.target as HTMLElement | null)?.closest("form.browser-invite-form")) draw();
});

// A group's posts scrolled to their end, or the window shown again: what the user read is told.
document.addEventListener(
  "scroll",
  (ev) => {
    if ((ev.target as HTMLElement | null)?.classList?.contains("group-stream")) team.syncRead();
  },
  true,
);
document.addEventListener("visibilitychange", () => {
  team.syncRead();
  talks.syncRead();
  track.afterDraw();
  notes.afterDraw();
});
// A chat in front of the user reads its notes: the user is at it while the view has the focus or
// they touch, click, scroll or type in it (notectl.ts).
window.addEventListener("focus", () => notes.afterDraw());
for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) document.addEventListener(type, () => notes.input(), { capture: true, passive: true });

// The focus follows a sequence of asks only while the user stays in the pinned prompts.
document.addEventListener("focusin", (ev) => {
  ui.pinnedFocus = roots.pinned.contains(ev.target as Node);
});
document.addEventListener("mousedown", (ev) => {
  if (!roots.pinned.contains(ev.target as Node)) ui.pinnedFocus = false;
});

// Escape takes back the utterance being heard or transcribed, before anything else; otherwise
// it shrinks an invite's QR code shown large, puts away a machine's name field or its Make
// primary question, closes the Files panel's menu, New terminal's menu, the ⋮ menu
// or Lead's list, and the focus goes back to its row or its button; with none open, it puts away
// the rail lying over a phone's pane, then a form open in Devices, then Devices, then the brain's
// context, and then the file open in the viewer. A terminal keeps its own Escape: xterm stops the
// key before it gets here.
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;
  if (voiceCancellable(state)) {
    ev.preventDefault();
    cancelVoice();
  } else if (ui.qrZoom) {
    ui.qrZoom = false;
    draw();
  } else if (ui.renaming && !ui.renaming.busy) {
    const node = ui.renaming.node;
    ui.renaming = undefined;
    draw();
    document.querySelector<HTMLButtonElement>(`.node-card[data-node="${node}"] .node-rename`)?.focus();
  } else if (ui.promoting?.phase === "asking") {
    ui.promoting = undefined;
    draw();
  } else if (ui.fileMenu) {
    ev.preventDefault();
    closeFileMenu(true);
  } else if (ui.newTerminal?.browse) {
    closeFolders();
  } else if (ui.newTerminal) {
    closeNewTerminal();
    roots.tabs.querySelector<HTMLButtonElement>(".new-terminal-pick")?.focus();
  } else if (ui.railMenu) {
    ui.railMenu = undefined;
    draw();
    roots.tabs.querySelector<HTMLButtonElement>(".rail-more")?.focus();
  } else if (notes.escape()) {
    // the bell's list, the focus back on its bell
    ev.preventDefault();
  } else if (lead.escape()) {
    // Lead's list, the focus back on its Lead
    ev.preventDefault();
  } else if (sections.escape()) {
    // the rail's menu of a tab or a heading, or a section's name being typed
    ev.preventDefault();
  } else if (pins.dismiss()) {
    // Pin's menu
    ev.preventDefault();
  } else if (head.escape()) {
    // a session's ⚙ menu, or the restart it asks about, the focus back on ⚙
    ev.preventDefault();
  } else if (team.escape()) {
    // the tags offered, a group's ⋮ or forms, the share form's parts, New group or Teammates
    ev.preventDefault();
  } else if (phone.matches && ui.rail === "open") {
    putRailAway();
    draw();
  } else if (ui.grantForm !== undefined && ui.devices) {
    ui.grantForm = undefined;
    draw();
  } else if (state.remotePin !== undefined && ui.devices) {
    dispatch({ type: "remote.pin" });
  } else if (ui.devices) {
    ev.preventDefault();
    closeDevices(true);
  } else if (contextView.shown) {
    ev.preventDefault();
    closeContext();
    roots.composer.querySelector<HTMLButtonElement>(".context-open")?.focus();
  } else if (viewer.shown) {
    ev.preventDefault();
    closeViewer();
  }
});

// --- the rail's divider --------------------------------------------------------------------------

/** What this view keeps on the device, as the host last handed it back: saved whole, each change on top. */
let prefs: Record<string, unknown> = {};
/** The divider is held: where in it the pointer took it, from its top. */
let splitDrag: { pointer: number; grab: number } | undefined;

/** The divider moved: the rail shows it at once, and the device keeps it. A host that keeps nothing forgets it with the frame. */
function setRailSplit(value: number, save: boolean): void {
  ui.railSplit = railSplit(value);
  roots.tabs.style.setProperty("--rail-split", String(ui.railSplit));
  roots.tabs.querySelector(".rail-split")?.setAttribute("aria-valuenow", String(ui.railSplit));
  if (!save) return;
  prefs = { ...prefs, railSplit: ui.railSplit };
  void rpc.request("host.savePrefs", { prefs }).catch(() => {});
}

/** The share the divider's top at `y` gives the sessions, of the height they and the lower half share. */
function splitAt(y: number): number | undefined {
  const list = roots.tabs.querySelector<HTMLElement>(".tab-sessions");
  const panel = roots.tabs.querySelector<HTMLElement>(".rail-panel");
  const split = roots.tabs.querySelector<HTMLElement>(".rail-split");
  if (!list || !panel || !split) return undefined;
  const top = list.getBoundingClientRect().top;
  const room = panel.getBoundingClientRect().bottom - top - split.offsetHeight;
  return room > 0 ? ((y - top) / room) * 100 : undefined;
}

document.addEventListener("pointerdown", (ev) => {
  const split = (ev.target as Element | null)?.closest<HTMLElement>(".rail-split");
  if (!split || ev.button !== 0) return;
  ev.preventDefault();
  split.setPointerCapture(ev.pointerId);
  splitDrag = { pointer: ev.pointerId, grab: ev.clientY - split.getBoundingClientRect().top };
  split.dataset["dragging"] = "true";
});
document.addEventListener("pointermove", (ev) => {
  if (!splitDrag || ev.pointerId !== splitDrag.pointer) return;
  const at = splitAt(ev.clientY - splitDrag.grab);
  if (at !== undefined) setRailSplit(at, false);
});
for (const type of ["pointerup", "pointercancel"] as const) {
  document.addEventListener(type, (ev) => {
    if (!splitDrag || ev.pointerId !== splitDrag.pointer) return;
    splitDrag = undefined;
    const split = roots.tabs.querySelector<HTMLElement>(".rail-split");
    if (split) delete split.dataset["dragging"];
    setRailSplit(ui.railSplit, true);
  });
}
document.addEventListener("dblclick", (ev) => {
  if ((ev.target as Element | null)?.closest(".rail-split")) setRailSplit(RAIL_SPLIT.usual, true);
});
document.addEventListener("keydown", (ev) => {
  if (!(ev.target as Element | null)?.classList.contains("rail-split")) return;
  const step = ev.shiftKey ? 10 : 2;
  const to = ev.key === "ArrowUp" ? ui.railSplit - step : ev.key === "ArrowDown" ? ui.railSplit + step : ev.key === "Home" ? RAIL_SPLIT.min : ev.key === "End" ? RAIL_SPLIT.max : undefined;
  if (to === undefined) return;
  ev.preventDefault();
  setRailSplit(to, true);
});

// The talk button listens while it is held: by the pointer, which it captures so a release
// outside it still counts, or by Space or Enter while it has the focus. Tapped, it listens on
// until Stop, Stop and send or Cancel (`release`).
document.addEventListener("pointerdown", (ev) => {
  const button = (ev.target as Element | null)?.closest<HTMLButtonElement>(".talk");
  if (!button || button.disabled || ev.button !== 0) return;
  ev.preventDefault();
  button.setPointerCapture(ev.pointerId);
  talk(true, button, eventTime(ev));
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
  document.addEventListener(type, (ev) => {
    if (ui.talking && (ev.target as Element | null)?.closest(".talk")) release(eventTime(ev));
  });
}
document.addEventListener("keydown", (ev) => {
  if ((ev.key === " " || ev.key === "Enter") && (ev.target as Element | null)?.classList.contains("talk")) {
    ev.preventDefault();
    if (!ev.repeat && !(ev.target as HTMLButtonElement).disabled) talk(true, ev.target as HTMLButtonElement, eventTime(ev));
  }
});
document.addEventListener("keyup", (ev) => {
  if ((ev.key === " " || ev.key === "Enter") && ui.talking && (ev.target as Element | null)?.classList.contains("talk")) release(eventTime(ev));
});
/** When an event happened, epoch ms: its time stamp on the frame's own clock. */
function eventTime(ev: Event): number {
  return Math.round(performance.timeOrigin + ev.timeStamp);
}
// A window that loses the focus mid-hold never sees the key come up; a tapped press is not held, and listens on.
window.addEventListener("blur", () => {
  if (ui.talking && ui.talkLatched === undefined) talk(false);
});
// While a tapped press listens, Enter in the field it began in is Stop and send (before a group's composer takes the key).
document.addEventListener(
  "keydown",
  (ev) => {
    // only in the field it began in, showing that draft still: in another session's, Enter sends that one's words
    if (ui.talkLatched === undefined || !ui.talking || !pressHome || ev.target !== pressHome.field || !holds(pressHome) || !enterSends(ev)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    stopAndSend();
  },
  true,
);

document.addEventListener("focusout", (ev) => {
  if ((ev.target as HTMLElement | null)?.classList.contains("composer-text")) typing(false);
});

// The chat pages back as the user scrolls up to its top, on every client: the page before the
// earliest one loaded comes in while the user is still about a screen from the start.
roots.stream.addEventListener("scroll", () => {
  if (state.chatLoaded && roots.stream.scrollTop < Math.max(CHAT_EDGE_PX, roots.stream.clientHeight)) void loadChat(state.oldestMessage);
});
// A session's timeline pages back the same way (`pageBack`); its pane is the one that scrolls.
document.addEventListener(
  "scroll",
  (ev) => {
    if (ev.target instanceof HTMLElement && ev.target.classList.contains("session")) {
      pageBack();
      pageForward();
    }
  },
  true,
);

// A pane showing its newest keeps showing it when its box changes size: the frame shown after
// the phone's Start (a render into a hidden frame cannot scroll), the keyboard opening. Each
// pane remembers where the user last left it; one never scrolled opens at its newest. Where the
// observer put a pane is kept too: its scroll event comes a frame later, after the input may have
// grown again (a held Shift+Enter), and the pane is still at its newest though it looks short.
const atEnd = new WeakMap<Element, boolean>();
const keptAt = new WeakMap<Element, number>();
document.addEventListener(
  "scroll",
  (ev) => {
    const pane = ev.target;
    if (pane instanceof HTMLElement && (pane === roots.stream || pane.classList.contains("session"))) {
      if (keptAt.get(pane) === pane.scrollTop) return;
      keptAt.delete(pane);
      // a window far back is never at the newest, however far down it is scrolled
      const end = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 8 && pane.dataset["window"] !== "1";
      // Back at the newest after paging far up: what was paged in is let go again.
      if (end && !atEnd.get(pane) && pane.dataset["session"] !== undefined) dispatch({ type: "timeline.trim", session: pane.dataset["session"] });
      atEnd.set(pane, end);
    }
  },
  true,
);
const keepEnd = new ResizeObserver(() => {
  const pane = activePane(roots);
  if (!pane || pane.clientHeight === 0 || !(atEnd.get(pane) ?? true) || pane.dataset["window"] === "1") return;
  pane.scrollTop = pane.scrollHeight;
  keptAt.set(pane, pane.scrollTop);
});
keepEnd.observe(document.getElementById("panes")!);
// The input shares the pane column: when it grows, shrinks or hides, the pane above it resizes.
keepEnd.observe(roots.composer);

draw();
