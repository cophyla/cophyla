// Loads the default view into a sandboxed frame and runs a Bridge over it, and loads it
// again when a reconnect, or a `view.changed` from cophylad, finds it serving a different
// version. The frame has `sandbox="allow-scripts allow-forms"` and no `allow-same-origin`,
// so its document has an opaque origin: `event.origin` is "null" and nothing it holds is the
// host's. `allow-forms` is there because without it Chromium drops a submission before its
// `submit` event fires, and a view's forms (Send, Enter, Answer) are its handlers; where a
// submission may go is the frame's CSP's, `form-action 'none'`, so it goes nowhere.
// Messages are accepted only from that frame's window, and posted only to it. The host's
// view picker (`ViewChooser`) lies over the frame when a view asks for it (`host.chooseView`),
// and so do its settings (`SettingsPanel`, `host.settings`). A host that draws no talk button
// of its own tells the view when its microphone goes off or comes back (`host.mic`), and a host
// whose voice takes the view's talk button (`ptt`) gets its `voice.ptt` to answer. A host
// with a microphone tells it when recording starts and stops and how loud it is meanwhile
// (`recording`, `levels`: `host.recording`, `host.levels`). A link a view asks it to open
// (`host.openLink`) opens only on a fresh click: a click in the frame activates this page too,
// so a view cannot open pages the user never asked for. What a view saves with `host.savePrefs`
// is kept in this page's storage, under the view's id, and comes back in its `host.ready`.
// Where the files come from is the host's: the desktop app fetches them with `view.get` and
// stages them on its native side, the controller asks the node for a `view.stage` ticket, and
// the hosted page, which has neither, loads a page of its own in the frame and hands it the
// files by message (`Staged.page`).
// Staging also says where the host serves the document frame, when it does, and the view is
// told in its `host.ready`. A host that lays stream pages over the view (`embed`) hears when
// what it laid there must go under the page's own layers (`onOverlay`, while the picker or
// the settings are open) and when it must go altogether (`onUnmount`: the view was replaced,
// or reloaded itself), and tells the view a stream is gone with `streamClosed`; one that opens
// web tabs beside agents' chats (`webTabs`, answering `host.webtab`) hears the same of them, and its
// settings say where a link in an agent's chat opens. A host that is
// a wide window on a computer without being the desktop app says so (`desk`), and the view is
// told in its `host.ready`; one that is a paired device of its own shows itself in the settings
// (`device`). Before the first view mounts, a node whose user has not yet said which of their
// sessions it connects to (`session.scope` with no `setupAt`) has the host's first-run screen
// (`SetupPanel`) ask, and the view waits for the answer; a node too old to say, or a client
// that may not ask it, mounts the view at once.

import type { RpcMessage, SessionScopeState, ViewManifest } from "@cophyla/protocol";
import { Bridge, envelope, isEnvelope } from "./bridge.ts";
import type { HostMic, HostPtt, HostRequests, PrefsStore, ViewPrefs } from "./bridge.ts";
import { ViewChooser } from "./chooser.ts";
import { isSettingsPage, SettingsPanel } from "./settings.ts";
import type { UpdateChecker } from "./updates.ts";
import { SetupPanel } from "./setup.ts";
import type { DeviceSettings, VoiceSettings } from "./settings.ts";
import type { Connection, LinkSnapshot } from "./connection.ts";
import type { SnapshotCache } from "./snapshot.ts";

/**
 * Where a view's files are served for the frame: `base` + the manifest's entry is the URL;
 * `version` is what was staged when the host knows it; `docFrame` where the host serves the
 * document frame, when it does; `page` when what the frame loads is a page of the host's own
 * that is handed the view's files by message, rather than the view's entry.
 */
export interface Staged {
  base: string;
  version?: string;
  docFrame?: string;
  page?: ViewPage;
}

/** The host's side of a frame page that takes the view's files by message: the hosted page, which has nowhere to serve them from. */
export interface ViewPage {
  /** A message from the frame that is not the view's own; `post` answers it. True once the view's document has loaded. */
  message(data: unknown, post: (message: unknown) => void): boolean;
}

export interface ViewHostDeps {
  conn: Connection;
  cache: SnapshotCache;
  container: HTMLElement;
  /** Makes a view's files loadable by the frame and says where. */
  stage: (manifest: ViewManifest) => Promise<Staged>;
  /** The host's own requests a view may make (`host.open`); the desktop app has none. */
  host?: HostRequests;
  /** The host has a menu button of its own, and calls `menu()` when it is pressed: the phone's bar. */
  menu?: boolean;
  /** The host has a microphone and no talk button of its own, so the view may draw one: the desktop app. */
  talk?: boolean;
  /** The host's voice takes the view's `voice.ptt` (its press, release and cancel), answered as the node answers; absent, it goes on to cophylad. */
  ptt?: (params: HostPtt) => Promise<unknown>;
  /** The host's own voice, for the Voice section of its settings. */
  voice?: VoiceSettings;
  /** Opens a web page in the user's browser, for a view's `host.openLink`. */
  openLink?: (url: string) => Promise<void>;
  /** Where views' prefs are kept; absent, this page's localStorage, when it has one. */
  store?: Pick<Storage, "getItem" | "setItem">;
  /** Where the files just dropped on a view from the desktop are, by their names or with none, for a view's `host.filePaths`: the desktop app's shell. */
  filePaths?: (names?: string[]) => Promise<string[]>;
  /** The host lays stream pages over the view (`host.open {embed}`, `host.place`, `host.close`): the desktop app. */
  embed?: boolean;
  /** The host opens web tabs beside agents' chats and lays them over the view (`host.webtab`, through `host`): the desktop app on Windows. */
  webTabs?: boolean;
  /** The host streams videos and sounds to the view's player (`host.media`, through `host`; media.ts): the desktop app, the phone app. */
  media?: boolean;
  /** The host shows no other machine's desktop or pages, and says where one opens instead: the hosted page. */
  elsewhere?: string;
  /** The view's document went: replaced, or reloaded by the view itself. What the host laid over it goes. */
  onUnmount?: () => void;
  /** The picker or the settings opened (`true`) or both are closed again: what the host laid over the view hides meanwhile. */
  onOverlay?: (open: boolean) => void;
  /** The host is a wide window with a pointer on a computer: the controller page in a desktop browser. */
  desk?: boolean;
  /** The host as the paired device it is, for a section of its own in the settings: a browser on another computer. */
  device?: DeviceSettings;
  /** Checking for a new Cophyla by hand, for the settings' Updates page: the desktop app. */
  updates?: UpdateChecker;
  onError?: (message: string) => void;
}

interface Mounted {
  frame: HTMLIFrameElement;
  bridge: Bridge;
  manifest: ViewManifest;
  /** Where the view stands: told the line is open, or kept as it was while the host stepped away. */
  link?: "up" | "paused";
  /** The host's own frame page, when the files go in by message. */
  page?: ViewPage;
  /** The view's document loaded. */
  loaded: () => void;
}

/** The view the host shows from a `view.list`: the default, else the first. */
export function chooseView(views: ViewManifest[]): ViewManifest | undefined {
  return views.find((v) => v.default) ?? views[0];
}

/**
 * Whether a mounted view is behind what cophylad serves now: the default moved to another
 * view, or the same view's files changed (its `version` is a hash of them). A version
 * unknown on either side is not a change; a list with no view at all is not one either,
 * since there is nothing to mount instead.
 */
export function isStale(mounted: ViewManifest, served: ViewManifest | undefined): boolean {
  if (!served) return false;
  if (served.id !== mounted.id) return true;
  return served.version !== undefined && mounted.version !== undefined && served.version !== mounted.version;
}

/** The storage key a view's prefs are kept under. */
export function prefsKey(viewId: string): string {
  return `cophyla.view-prefs.${viewId}`;
}

/** A view's prefs in a store: what it saved, if it reads back as an object; saving where the store refuses is lost quietly. */
export function prefsStore(store: Pick<Storage, "getItem" | "setItem"> | undefined, viewId: string): PrefsStore {
  const key = prefsKey(viewId);
  return {
    load: () => {
      try {
        const raw = store?.getItem(key);
        const prefs: unknown = raw ? JSON.parse(raw) : undefined;
        return typeof prefs === "object" && prefs !== null && !Array.isArray(prefs) ? (prefs as ViewPrefs) : undefined;
      } catch {
        return undefined;
      }
    },
    save: (prefs) => {
      try {
        store?.setItem(key, JSON.stringify(prefs));
      } catch {
        // full, or refused: the layout is as the user left it until the view reloads
      }
    },
  };
}

function pageStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** What `host.mic` says of the host's voice: why its microphone is off, while it is. */
function hostMic(voice: VoiceSettings): HostMic {
  const error = voice.state().micError;
  return error !== undefined ? { error } : {};
}

/** How long the view waits on the node's word on whether to ask which sessions it connects to. */
export const SETUP_WAIT_MS = 3000;

/** A request's answer, or undefined once it failed or took longer than `ms`. */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(undefined), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(undefined);
      },
    );
  });
}

/** Whether an answer is a node's scope: one that names its node and holds a scope. */
function isScopeState(v: unknown): v is SessionScopeState {
  if (v === null || typeof v !== "object") return false;
  const o = v as { node?: unknown; scope?: unknown };
  return typeof o.node === "string" && o.scope !== null && typeof o.scope === "object";
}

/** Milliseconds `view.changed` notices are gathered for before one `view.list` asks what moved. */
export const CHANGED_COALESCE_MS = 300;

/** The frame's sandbox: scripts, and forms that fire `submit`; never `allow-same-origin`. */
export const FRAME_SANDBOX = "allow-scripts allow-forms";

export class ViewHost {
  private deps: ViewHostDeps;
  private mounted?: Mounted;
  private instances = 0;
  private loading?: Promise<void>;
  private changedTimer?: ReturnType<typeof setTimeout>;
  private chooser: ViewChooser;
  private settings: SettingsPanel;
  private setup: SetupPanel;
  /** The node was asked whether its user has said which sessions it connects to, and answered. */
  private setupChecked = false;
  private recordingNow = false;

  constructor(deps: ViewHostDeps) {
    this.deps = deps;
    this.chooser = new ViewChooser({
      request: (method, params) => deps.conn.request(method, params),
      showing: () => this.mounted?.manifest.id,
      reload: () => this.load(),
      refocus: () => this.mounted?.frame.focus(),
      onToggle: () => this.overlay(),
    });
    this.settings = new SettingsPanel({
      request: (method, params) => deps.conn.request(method, params),
      refocus: () => this.mounted?.frame.focus(),
      onToggle: () => this.overlay(),
      ...(deps.voice ? { voice: deps.voice } : {}),
      ...(deps.device ? { device: deps.device } : {}),
      ...(deps.updates ? { updates: deps.updates } : {}),
      ...(deps.openLink ? { openLink: deps.openLink } : {}),
      ...(deps.webTabs ? { webTabs: true } : {}),
    });
    this.setup = new SetupPanel({ request: (method, params) => deps.conn.request(method, params) });
    // A view that draws the talk button hears when the microphone behind it goes off.
    const voice = deps.voice;
    if (deps.talk && voice) voice.subscribe(() => this.mounted?.bridge.mic(hostMic(voice)));
    window.addEventListener("message", (ev) => this.onMessage(ev));
  }

  get manifest(): ViewManifest | undefined {
    return this.mounted?.manifest;
  }

  /** `view.list` → the default → `view.get` → stage → frame. Once at a time. */
  load(): Promise<void> {
    if (!this.loading) {
      this.loading = this.doLoad().finally(() => {
        this.loading = undefined;
      });
    }
    return this.loading;
  }

  private async doLoad(): Promise<void> {
    const { conn, container } = this.deps;
    // Asked beside the view's own requests, so a node that was set up costs no wait; one that
    // does not answer in a moment never keeps the view from mounting.
    const scope = this.setupChecked ? undefined : withTimeout(conn.request<SessionScopeState>("session.scope", {}), SETUP_WAIT_MS);
    const { views } = await conn.request<{ views: ViewManifest[] }>("view.list", {});
    const listed = chooseView(views);
    if (!listed) throw new Error("cophylad serves no view");
    const staged = await this.deps.stage(listed);
    if (scope) await this.firstRun(await scope);
    // The version that was staged is the one mounted: a later `view.list` compares against it.
    const manifest: ViewManifest = staged.version !== undefined ? { ...listed, version: staged.version } : listed;
    const base = staged.base;

    this.unmount();
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", FRAME_SANDBOX);
    frame.setAttribute("title", manifest.name);
    frame.src = base + manifest.entry;
    const bridge = new Bridge(
      {
        manifest,
        clientScopes: conn.state.hello?.client.scopes ?? [],
        instance: ++this.instances,
        ...(this.deps.host ? { host: this.deps.host } : {}),
        ...(this.deps.menu ? { menu: true } : {}),
        ...(this.deps.talk ? { talk: true } : {}),
        ...(this.deps.ptt ? { ptt: this.deps.ptt } : {}),
        chooseView: () => this.chooseView(),
        openSettings: (page?: string) => this.openSettings(page),
        ...(this.deps.openLink ? { openLink: (url: string) => this.openLink(url) } : {}),
        ...(this.deps.filePaths ? { filePaths: this.deps.filePaths } : {}),
        ...(staged.docFrame ? { docFrame: staged.docFrame } : {}),
        ...(this.deps.embed ? { embed: true } : {}),
        ...(this.deps.webTabs ? { webTabs: true } : {}),
        ...(this.deps.media ? { media: true } : {}),
        ...(this.deps.elsewhere !== undefined ? { elsewhere: this.deps.elsewhere } : {}),
        ...(this.deps.desk ? { desk: true } : {}),
        prefs: prefsStore(this.deps.store ?? pageStorage(), manifest.id),
      },
      {
        toCophylad: (req) => conn.send(req).catch((e) => this.fail(String(e instanceof Error ? e.message : e))),
        toView: (msg) => frame.contentWindow?.postMessage(envelope(msg), "*"),
      },
    );
    let loaded = false;
    const onLoaded = (): void => {
      if (this.mounted?.frame !== frame) return;
      // the view loaded itself again: what the host laid over its last document goes
      if (loaded) this.deps.onUnmount?.();
      loaded = true;
      const m = this.mounted;
      if (conn.connected && conn.state.hello) {
        bridge.ready(conn.state.hello);
        for (const n of this.deps.cache.replay()) bridge.fromCophylad(n);
        if (m) m.link = "up";
      } else {
        bridge.disconnected();
        if (m) delete m.link;
      }
    };
    this.mounted = { frame, bridge, manifest, loaded: onLoaded, ...(staged.page ? { page: staged.page } : {}) };
    // Kept by the bridge until the view is ready to hear it.
    if (this.deps.talk && this.deps.voice) bridge.mic(hostMic(this.deps.voice));
    if (this.recordingNow) bridge.recording(true);
    // A page of the host's own loads before the view's document does: that page says when the view's has.
    if (!staged.page) frame.addEventListener("load", onLoaded);
    container.replaceChildren(frame);
  }

  /**
   * The node's answer to `session.scope`: a scope never set has the first-run screen ask before
   * anything mounts. No answer (an older node, a client that may not ask) asks nothing. Either
   * way the node is asked once a page: a node updated meanwhile asks at the app's next start.
   */
  private async firstRun(state: SessionScopeState | undefined): Promise<void> {
    this.setupChecked = true;
    if (isScopeState(state) && state.setupAt === undefined) await this.setup.run();
  }

  private unmount(): void {
    if (!this.mounted) return;
    this.mounted.frame.remove();
    this.mounted = undefined;
    this.deps.onUnmount?.();
  }

  /** The picker or the settings opened or closed: the host hears whether either is open now. */
  private overlay(): void {
    this.deps.onOverlay?.(this.chooser.isOpen || this.settings.isOpen);
  }

  /** The view picker over the frame: what a view's `host.chooseView` opens. */
  chooseView(): void {
    this.chooser.open();
  }

  /** The host's settings over the frame: what a view's `host.settings` opens, at the page it names when it is one. */
  openSettings(page?: string): void {
    this.settings.open(isSettingsPage(page) ? page : undefined);
  }

  /** A view's `host.openLink`, while the user's click is fresh: in a browser without the signal, as it comes. */
  private async openLink(url: string): Promise<void> {
    if (navigator.userActivation && !navigator.userActivation.isActive) throw new Error("a link opens only when it is clicked");
    await this.deps.openLink!(url);
  }

  /** The host's menu button: the mounted view is told, and shows or hides what it keeps there. */
  menu(): void {
    this.mounted?.bridge.menu();
  }

  /** A toast for a point in a session was clicked (a note's): the mounted view goes to it. */
  reveal(at: { session: string; seq: number; note?: string }): void {
    this.mounted?.bridge.reveal(at);
  }

  /** The host's microphone started or stopped recording an utterance: the mounted view is told, and one mounted later. */
  recording(active: boolean): void {
    this.recordingNow = active;
    this.mounted?.bridge.recording(active);
  }

  /** How loud the microphone was over its last frame, while it records. */
  levels(levels: number[]): void {
    this.mounted?.bridge.levels(levels);
  }

  /** A stream the host showed for the view is gone: the mounted view is told. */
  streamClosed(stream: string): void {
    this.mounted?.bridge.streamClosed(stream);
  }

  /** Every frame from cophylad that is not the host's own response. */
  handleFrame(frame: RpcMessage): void {
    this.mounted?.bridge.fromCophylad(frame);
  }

  /**
   * The link's state, as the view hears it. A pause (the host stepped away and means to come
   * back) is kept from the view: it goes on showing what it showed, and what it asks waits for
   * the link. A hello that took the same client up again (`resumed`) ends the pause, or a move
   * between connections, with nothing to tell: the node sends what the client missed. Any other
   * hello is a new client, and the view hears the gap and the new line, and loads again.
   */
  handleState(snapshot: LinkSnapshot): void {
    const m = this.mounted;
    if (!m) return;
    if (snapshot.state === "connected" && snapshot.hello) {
      const was = m.link;
      m.link = "up";
      if (snapshot.hello.resumed === true && was !== undefined) {
        m.bridge.resume();
        return;
      }
      if (was === "paused") m.bridge.disconnected();
      m.bridge.ready(snapshot.hello);
      for (const n of this.deps.cache.replay()) m.bridge.fromCophylad(n);
      void this.reloadIfStale(m.manifest);
      return;
    }
    if (snapshot.paused && m.link !== undefined) {
      m.link = "paused";
      m.bridge.hold();
      return;
    }
    delete m.link;
    m.bridge.disconnected();
  }

  /**
   * cophylad says a view's files moved, or the default did. An edit lands as a burst of
   * notices, so they are gathered for a moment and one `view.list` decides; a view half
   * written keeps the mounted one, since a load swaps frames only once `view.get` and the
   * staging have succeeded.
   */
  onChanged(_id: string): void {
    if (!this.mounted || this.changedTimer) return;
    this.changedTimer = setTimeout(() => {
      this.changedTimer = undefined;
      const m = this.mounted;
      if (m) void this.reloadIfStale(m.manifest);
    }, CHANGED_COALESCE_MS);
  }

  /**
   * After a reconnect the daemon may be a newer one, serving newer files: the mounted view
   * is readied at once so the reconnect costs nothing, and replaced only when `view.list`
   * says it moved. A load already in flight fetches the fresh view on its own.
   */
  private async reloadIfStale(mounted: ViewManifest): Promise<void> {
    if (this.loading) return;
    try {
      const { views } = await this.deps.conn.request<{ views: ViewManifest[] }>("view.list", {});
      if (this.mounted?.manifest !== mounted) return;
      if (isStale(mounted, chooseView(views))) await this.load();
    } catch (e) {
      this.fail(`view: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private onMessage(ev: MessageEvent): void {
    const m = this.mounted;
    if (!m || !m.frame.contentWindow || ev.source !== m.frame.contentWindow) return;
    if (!isEnvelope(ev.data)) {
      const to = m.frame.contentWindow;
      if (m.page?.message(ev.data, (message) => to.postMessage(message, "*"))) m.loaded();
      return;
    }
    m.bridge.fromView(ev.data);
  }

  private fail(message: string): void {
    this.deps.onError?.(message);
  }
}
