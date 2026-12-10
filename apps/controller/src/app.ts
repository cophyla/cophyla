// The controller app: the phone's microphone and speaker around the same view host the
// desktop app runs. It pairs once — with a code from the desktop, with an invite the desktop
// made for it (pasted, or opened as a link), or, in the native app, by signing in with the
// account from any network — keeps the token it is given, and from
// then on holds a link to the node while it is open: over the LAN, or through the server
// relay when the LAN is out of reach and the node granted the access.
//
// The parts it adds over the view host: voice (`@cophyla/voicehost`, which the desktop app
// runs too) — the microphone, which the app starts itself and the browser at the Start tap it
// needs, the wake word the phone listens for the whole time it is open (unless listening was
// turned off in its menu), and the speaker; its own bar, with the talk button; and views,
// staged by the platform — the node serves them under a ticket to the browser, the native app
// writes them to its own storage.
// `boot(platform)` is what the three entries call: `main.ts` for the browser the node serves,
// `native.ts` for the Capacitor app, `web.ts` for the page at an address of its own. That last
// one (`hosted`) pairs by signing in and nothing else, and until it has reached the node and
// shown its view it says what it is waiting for, since the node did not serve it.
//
// In a browser the page also pairs with a key someone typed (`browser.pair`), may say it is a
// shared computer (the credential then lives in the page's memory alone, and the page says so
// when it has gone), and shows itself in the settings as the device it is, where the
// notifications for agents' questions can be turned off (on by default). In a wide window on
// a computer (`desk`) it is the whole panel: no bar and no Start screen, the view draws the
// talk button, the Voice section is in the settings, the audio starts at the first click, and
// a remote desktop's page lies beside the view where the view places it.

import { Connection, MediaHost, SnapshotCache, ViewHost, AskNotifier } from "@cophyla/viewhost";
import type { DeviceSettings, LinkSnapshot, MediaNative, MediaNeed, RpcMessage, Staged } from "@cophyla/viewhost";
import { formatKey, parseKey } from "@cophyla/protocol";
import type { Controller, InviteBody, ViewManifest } from "@cophyla/protocol";
import type { NotifyAsk } from "@cophyla/viewhost";
import { VoiceHost } from "@cophyla/voicehost";
import type { Audio, FileCache } from "@cophyla/voicehost";
import { deriveChrome } from "./chrome.ts";
import type { ChromeInput } from "./chrome.ts";
import { ACCESS_ENDED, LinkCore, OPEN_ELSEWHERE } from "./link-core.ts";
import type { InviteWays, LinkCoreOptions } from "./link-core.ts";
import { parseCode, parseInviteLink, readAskPopups, readListen, SESSION_MARK, writeAskPopups, writeListen } from "./pairing.ts";
import type { NodeAddress } from "./pairing.ts";
import { StreamFrames } from "./remote.ts";
import type { Transport } from "./transport.ts";
import { bind, dress, elements, render, showInvite } from "./ui.ts";
import type { PairWith, UiElements } from "./ui.ts";
import type { InstallOffer } from "./install.ts";
import { BrowserVoice } from "./voice.ts";

/** What the browser and the native app each supply. */
export interface AppPlatform {
  /** The link core's transports and store. */
  link: Omit<LinkCoreOptions, "name">;
  name: string;
  /** Where a view's files come from, for the frame. */
  stage: (conn: Connection, manifest: ViewManifest) => Promise<Staged>;
  /** A `host.open` from a view, where the platform shows a stream its own way: the native app's dialog. */
  hostOpen?: (params: unknown) => Promise<unknown>;
  /** Where the platform streams a video or a sound to the view's player from (`host.media`): the native app. */
  media?: { native: MediaNative; onNeed: (listener: (need: MediaNeed) => void) => void };
  /** The page shows a stream in a frame of its own, from the node's stream port: a browser. */
  frames?: boolean;
  /** A wide window with a pointer, on a computer: the whole panel, with no bar and no Start screen. */
  desk?: boolean;
  /** What the page calls the device it runs on; a phone when not said. */
  device?: "phone" | "browser";
  /** The page is served from an address of its own and not by the node: it signs in, and may be open with no node to be reached. */
  hosted?: boolean;
  /** The platform shows no other machine's desktop or pages: where one opens instead, in words for the user. */
  elsewhere?: string;
  /** The pairing form takes a browser's key: the page is served by the node the key opens. */
  keyPairing?: boolean;
  /** A key the page was opened with, in its link's fragment. */
  keyFromLaunch?: string;
  /** Where the page reaches the node, as its settings say it. */
  address?: string;
  /** Where a tab marks that a shared computer's session was open in it: its session storage. Never the token. */
  marks?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** The browser's offer to install the page as an app of its own, while it makes one. */
  install?: Pick<InstallOffer, "available" | "prompt" | "subscribe">;
  /** A web page a view's user clicked (`host.openLink`), in the browser. */
  openLink?: (url: string) => Promise<void>;
  /** An ask to show while the app has a window; the native app leaves this to the push. */
  notify: (ask: NotifyAsk) => Promise<void>;
  /** A settled ask's notification taken down; the push withdraws its own. */
  dismiss: (id: string) => Promise<void>;
  /** The transport pairing goes over, from what the user typed (the native app's address field); the browser's own URL otherwise. */
  pairingTransport?: (address: NodeAddress | undefined) => Transport | undefined;
  /** The pairing form has an address field: the native app must be told where the node is. */
  askAddress?: boolean;
  /** Called once the link is built: the native app wires push and deep links here. */
  ready?: (app: App) => void;
  /** The sign-in with the account: the native app opens the server's page in the browser, and the grant comes back as a deep link; the hosted page goes there itself, and comes back with it. */
  signIn?: (how: PairWith) => Promise<void>;
  /** The ways to the node an invite names, as this platform opens them; absent where an invite cannot be used. */
  inviteWays?: (invite: InviteBody) => InviteWays;
  /** A code the app was opened with. */
  codeFromLaunch?: string;
  /** Names the first LAN URL for the credential, given the transport pairing used. */
  keepAwake?: (want: boolean) => Promise<void>;
  /** The microphone and the speaker start once paired, with no Start tap: the app's web view lets audio start without a gesture. */
  autoStart?: boolean;
  /** How the wake files are kept: the browser page caches and checks what it fetched; the app has them as assets. */
  wake?: { cache?: FileCache; verify?: boolean };
}

/** How long the app waits for its audio to start on its own before asking for the Start tap. */
export const AUTO_START_MS = 4000;
/** How long the hosted page waits before it asks again for a view that could not be shown. */
export const VIEW_RETRY_MS = 5000;
/** How long Forget waits for the node to say it heard, before the device forgets on its own side. */
export const FORGET_WAIT_MS = 2000;

export interface App {
  conn: Connection;
  io: LinkCore;
  voice: VoiceHost;
  audio: Audio;
  ui: UiElements;
  state: ChromeInput;
  paint(): void;
  /** The m8 rule on a phone going away: the microphone off and the button up at once; the link kept a while for a quick return, then paused. */
  background(): void;
  foreground(): void;
  /** A remote desktop covers the app, or no longer does: the microphone and the wake word stand down meanwhile, and the speaker is quiet. */
  watching(on: boolean): void;
  /** The sign-in came back with its grant: pairs over the tunnel it opens, and says how it went on the pairing screen. */
  pairThroughAccount(transport: Transport, as?: { browser?: boolean; shared?: boolean }): Promise<void>;
  /** A word on the pairing screen: what the sign-in is doing, or why it stopped. */
  pairNote(text: string, error?: boolean): void;
  /** An invite the app was opened with: the pairing screen names its node and asks to join. */
  offerInvite(text: string): void;
  /** The credential is a shared computer's: held in memory, ended when the tab goes. */
  readonly session: boolean;
  /** The streams the page shows in frames of its own, where it does. */
  frames?: StreamFrames;
}

export function boot(platform: AppPlatform, doc: Document = document): App {
  const ui = elements(doc);
  const desk = platform.desk === true;
  dress(ui, { device: platform.device ?? "phone", ...(platform.keyPairing ? { key: true } : {}), ...(desk ? { desk: true } : {}), ...(platform.hosted ? { hosted: true } : {}) });
  ui.pairName.placeholder = platform.name;
  if (platform.codeFromLaunch) ui.pairCode.value = platform.codeFromLaunch;
  if (platform.keyFromLaunch && ui.pairKey) ui.pairKey.value = formatKey(platform.keyFromLaunch);
  if (platform.askAddress && ui.pairAddress) ui.pairAddress.hidden = false;
  if (platform.signIn && ui.pairAccount) {
    ui.pairAccount.hidden = false;
    if (ui.pairOr && !platform.hosted) ui.pairOr.hidden = false;
  }

  const io = new LinkCore({ ...platform.link, name: platform.name });
  const conn = new Connection(io);
  const cache = new SnapshotCache();

  let storage: Storage | undefined;
  try {
    storage = doc.defaultView?.localStorage;
  } catch {
    storage = undefined;
  }

  const state: ChromeInput = {
    link: "starting",
    paired: false,
    audioReady: false,
    sttReady: true,
    listening: readListen(storage),
    wake: "node",
    pending: false,
    talking: false,
    muted: false,
    ...(platform.autoStart ? { autoStart: true } : {}),
    ...(desk ? { desk: true } : {}),
    ...(platform.hosted ? { reach: "node" as const } : {}),
  };

  // The microphone, the wake word and the speaker: what the phone says in its hello follows
  // what WebCodecs speaks. In a wide window on a computer it is the settings' Voice section too.
  // Nothing is painted until everything a paint reads has been made.
  let booted = false;
  const voiceDeps = {
    link: conn,
    backlog: () => io.backlog(),
    ...(platform.wake ? { wake: platform.wake } : {}),
    onChange: () => {
      if (booted) paint();
    },
    // The view draws the microphone while it records, over its input.
    onRecording: (on: boolean) => viewhost.recording(on),
    onLevels: (levels: number[]) => viewhost.levels(levels),
    onCodecs: (codecs: LinkCore["codecs"]) => {
      io.codecs = codecs;
    },
  };
  const deskVoice = desk ? new BrowserVoice({ ...voiceDeps, ...(storage ? { store: storage } : {}), log: (m) => console.info(m) }) : undefined;
  const voice = deskVoice?.host ?? new VoiceHost({ ...voiceDeps, listening: state.listening });
  if (deskVoice) state.listening = voice.view.listening;
  const audio = voice.audio;

  // A stream's page in a frame of the page's own: over everything, or beside the view in a wide window.
  const frames = platform.frames
    ? new StreamFrames({
        doc,
        origin: doc.defaultView?.location.origin ?? "",
        request: (method, params) => conn.request(method, params),
        frame: () => ui.view.querySelector("iframe")?.getBoundingClientRect(),
        embed: desk,
        onClosed: (stream) => viewhost.streamClosed(stream),
        log: (m) => console.warn(m),
      })
    : undefined;
  doc.defaultView?.addEventListener("resize", () => frames?.replace());

  /** Drops the credential here and on the node: the device is not paired any more. */
  const forget = async (): Promise<void> => {
    const credential = io.credential;
    if (credential && conn.connected) {
      // the node closes this connection as it ends the access, and on a data channel its answer may never come
      const told = conn.request("controller.revoke", { id: credential.controller }).catch(() => {});
      await Promise.race([told, new Promise((r) => setTimeout(r, FORGET_WAIT_MS))]);
    }
    io.forget();
    held = false;
    platform.marks?.removeItem(SESSION_MARK);
    state.paired = false;
    paint();
  };

  /** How the hosted page reaches the node now: there is no bar in a wide window to say it. */
  const wayWords = (): string => (io.via === "p2p" ? `your computer ${io.snapshot.path === "turn" ? "through a TURN server" : "directly"}` : io.via === "relay" ? "your computer through the relay" : "your computer");
  // The page as the paired device it is, for the settings: a browser's alone.
  const deviceWatchers = new Set<() => void>();
  /** Agents' questions shown as the system's notifications here; turned off on the device's page. */
  let askPopups = readAskPopups(storage);
  const device: DeviceSettings | undefined =
    platform.device === "browser"
      ? {
          state: () => {
            const c = io.credential;
            // a shared computer keeps nothing, an app of its own least of all
            const installable = platform.install?.available === true && !c?.session;
            return { name: c?.name ?? platform.name, address: platform.hosted ? wayWords() : (platform.address ?? ""), ...(platform.hosted ? { signedIn: true } : {}), connected: conn.connected, ...(c?.expiresAt !== undefined ? { expiresAt: c.expiresAt } : {}), ...(c?.session ? { session: true } : {}), ...(installable ? { installable: true } : {}), askPopups };
          },
          subscribe: (changed) => {
            deviceWatchers.add(changed);
            return () => deviceWatchers.delete(changed);
          },
          forget,
          ...(platform.install ? { install: async () => void (await platform.install!.prompt()) } : {}),
          setAskPopups: (on) => {
            askPopups = on;
            writeAskPopups(storage, on);
            for (const changed of [...deviceWatchers]) changed();
          },
        }
      : undefined;
  platform.install?.subscribe(() => {
    for (const changed of [...deviceWatchers]) changed();
  });

  const hostOpen = platform.hostOpen;
  // a video or a sound streams to the view's player where the platform serves it; each file is kept on the device
  const media = platform.media ? new MediaHost({ native: platform.media.native, request: (method, params) => conn.request(method, params), log: (m) => console.warn(m) }) : undefined;
  if (media) platform.media!.onNeed((need) => media.need(need));
  const ownHost = frames ? frames.host : (method: string, params: unknown) => (method === "host.open" && hostOpen ? hostOpen(params) : Promise.reject(new Error(`no ${method}`)));
  const viewhost = new ViewHost({
    conn,
    cache,
    container: ui.view,
    stage: (manifest) => platform.stage(conn, manifest),
    host: (method, params) => (method === "host.media" && media ? media.host(method, params) : ownHost(method, params)),
    // The view's talk button and its Escape are the voice's here: captured from the press, answered as the node answers.
    ptt: (params) => voice.viewPtt(params),
    ...(media ? { media: true } : {}),
    ...(platform.elsewhere !== undefined ? { elsewhere: platform.elsewhere } : {}),
    ...(platform.openLink ? { openLink: platform.openLink } : {}),
    ...(device ? { device } : {}),
    ...(desk
      ? {
          // No bar: the view draws the talk button, and a stream goes beside it, under the page's own layers.
          talk: true,
          desk: true,
          ...(frames ? { embed: true } : {}),
          ...(deskVoice ? { voice: deskVoice } : {}),
          onOverlay: (open: boolean) => frames?.overlay(open),
          onUnmount: () => frames?.unmounted(),
        }
      : {
          // The bar's menu button shows and hides the view's rail.
          menu: true,
        }),
    onError: (message) => console.warn(message),
  });

  const notifier = new AskNotifier({
    notify: (ask) => platform.notify(ask),
    dismiss: (id) => platform.dismiss(id),
    answer: (id, option) => conn.request("ask.answer", { id, option }),
    showWindow: () => {},
    onError: (message) => console.warn(message),
    enabled: () => askPopups,
  });

  let loaded = false;
  /** The link was up at the last state: a hello on a new connection moved it, with no gap. */
  let linkUp = false;
  /** A shared computer's credential is held: when it goes without being forgotten, the page says why. */
  let held = false;
  /** In a wide window the audio is started once, as soon as the page is paired: at the first click where the browser holds it back. */
  let deskStarted = false;
  function deskStart(): void {
    if (!deskVoice || deskStarted || !state.paired) return;
    deskStarted = true;
    void deskVoice.start().then(() => paint());
  }

  /** What voice shows, into the chrome's input. */
  function sync(): void {
    const v = voice.view;
    state.audioReady = v.audioReady;
    if (v.voice) state.voice = v.voice;
    else delete state.voice;
    state.wake = v.wake;
    state.pending = v.pending;
    state.talking = v.talking;
    state.listening = v.listening;
    state.muted = v.muted;
    if (v.watching) state.watching = true;
    else delete state.watching;
  }

  /** The bar and the screens, and the screen kept on while something listens. */
  function paint(): void {
    sync();
    const chrome = deriveChrome(state);
    render(ui, chrome, state.listening);
    void platform.keepAwake?.(chrome.awakeLock);
  }

  // Where the wake word and the voice's audio stand, for Playwright and chrome://inspect.
  const view = doc.defaultView as (Window & { __cophylaWake?: unknown; __cophylaVoice?: unknown }) | null;
  if (view) {
    view.__cophylaVoice = {
      get state() {
        return { ...voice.audioState, backlog: io.backlog() };
      },
    };
    view.__cophylaWake = {
      get state() {
        return voice.wakeState;
      },
    };
  }

  /** The context, the worklet, then the microphone: inside the Start tap in a browser, on its own in the app. */
  async function startAudio(): Promise<void> {
    await voice.start();
    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
    paint();
  }

  /**
   * The app listens from the moment it is paired and open. Only the context is timed: the
   * microphone may wait on the phone's permission prompt for as long as the user reads it.
   * A context the web view holds back, or a microphone refused, hands over to the Start
   * screen with the reason, and the tap does it instead.
   */
  let autoStarting = false;
  function autoStart(): void {
    if (!state.autoStart || !state.paired || voice.view.audioReady || autoStarting) return;
    autoStarting = true;
    const late = new Promise<"late">((resolve) => setTimeout(() => resolve("late"), AUTO_START_MS));
    void Promise.race([voice.openAudio().then(() => "open" as const), late])
      .then(async (how) => {
        if (how === "late") throw new Error("The audio did not start on its own: tap Start.");
        await startAudio();
      })
      .catch((e: unknown) => {
        state.autoStart = false;
        ui.gateError.textContent = e instanceof Error ? e.message : String(e);
        ui.gateError.hidden = false;
        paint();
      })
      .finally(() => {
        autoStarting = false;
      });
  }

  // --- frames from the node ------------------------------------------------------------------

  conn.onFrame((frame: RpcMessage) => {
    if ("method" in frame && !("id" in frame)) {
      // Speech is played here and never handed to the view.
      if (voice.handleFrame(frame)) return;
      cache.upsert(frame);
      notifier.onNotification(frame);
      if (frame.method === "view.changed") viewhost.onChanged((frame.params as { id: string }).id);
    }
    viewhost.handleFrame(frame);
  });

  conn.onState((snapshot: LinkSnapshot) => {
    state.link = snapshot.state;
    if (snapshot.error !== undefined) state.error = snapshot.error;
    else delete state.error;
    state.paired = io.credential !== undefined;
    if (snapshot.state === "disconnected" && snapshot.error === OPEN_ELSEWHERE) state.aside = true;
    else if (snapshot.state !== "connecting") delete state.aside;
    if (io.credential?.session) held = true;
    else if (held) {
      // the node no longer knows the session: it was restarted, the time ran out, or the tab was away too long
      held = false;
      platform.marks?.removeItem(SESSION_MARK);
      if (snapshot.state === "unauthorized") pairNote(`This shared computer's access has ended: the node was restarted, or its time ran out. ${platform.hosted ? "Sign in" : "Pair it"} again to carry on.`);
    }
    if (snapshot.state === "disconnected" || snapshot.state === "unauthorized") frames?.linkLost();
    for (const changed of [...deviceWatchers]) changed();
    state.via = io.via;
    if (io.via === "p2p" && io.snapshot.path) state.path = io.snapshot.path;
    else delete state.path;
    voice.setVia(io.via);
    // A pause keeps what the node said, for a node that takes the same client up again and
    // sends only what it missed; one that answers a new client says everything again.
    const resumed = snapshot.state === "connected" && snapshot.hello?.resumed === true;
    if (snapshot.state !== "connected") {
      if (!snapshot.paused) cache.clear();
    } else if (!resumed) {
      if (!linkUp) cache.clear();
      notifier.onConnected();
    }
    linkUp = snapshot.state === "connected";
    // Down, the conversation is gone; up, it is a new one: the phone's word starts over with it.
    voice.linkChanged(snapshot.state === "connected");
    if (platform.hosted && snapshot.state === "unauthorized" && snapshot.error === ACCESS_ENDED) pairNote(ACCESS_ENDED);
    paint();
    if (snapshot.state === "connected" && !loaded) {
      loadView();
      return;
    }
    viewhost.handleState(snapshot);
  });

  /** The first view, once the node answers. Where the node did not serve this page there is nothing else to show, so one that failed is tried again while the link is up. */
  function loadView(): void {
    loaded = true;
    if (state.reach) state.reach = "view";
    paint();
    viewhost.load().then(
      () => {
        delete state.reach;
        delete state.reachError;
        paint();
      },
      (e: unknown) => {
        loaded = false;
        console.warn("view", e);
        if (!state.reach) return;
        state.reachError = e instanceof Error ? e.message : String(e);
        paint();
        setTimeout(() => {
          if (!loaded && conn.connected) loadView();
        }, VIEW_RETRY_MS);
      },
    );
  }

  // --- what the user does -----------------------------------------------------------------------

  const pairNote = (text: string, error = false): void => {
    ui.pairError.textContent = error ? text : "";
    ui.pairError.hidden = !error;
    if (ui.pairStatus) {
      ui.pairStatus.textContent = error ? "" : text;
      ui.pairStatus.hidden = error || text === "";
    }
  };

  const pairThroughAccount = async (transport: Transport, as: { browser?: boolean; shared?: boolean } = {}): Promise<void> => {
    // A second grant, from Sign in tapped twice: the first one already paired this device.
    if (io.credential) return;
    const name = ui.pairName.value.trim() || ui.pairName.placeholder;
    pairNote(as.browser ? "Signed in: reaching your computer…" : "Signed in: pairing this phone through your account…");
    try {
      await io.pairAccount(name, transport, { ...(as.browser ? { browser: true } : {}), ...(as.shared ? { keep: false } : {}) });
      paired();
    } catch (e) {
      pairNote(e instanceof Error ? e.message : String(e), true);
    }
  };

  /** A pairing went through: the page shows the app, and a shared computer's tab is marked as one. */
  const paired = (): void => {
    if (io.credential?.session) {
      held = true;
      platform.marks?.setItem(SESSION_MARK, "1");
    } else platform.marks?.removeItem(SESSION_MARK);
    pairNote("");
    state.paired = true;
    paint();
    autoStart();
    deskStart();
  };
  const keep = (how: PairWith): { keep?: boolean } => (how.shared ? { keep: false } : {});

  /** The invite read last, waiting for Join. */
  let invite: InviteBody | undefined;
  const readInvite = (text: string): string => {
    const body = parseInviteLink(text);
    if (io.credential) throw new Error("this phone is paired already: forget it first, from the ⋯ menu");
    if (!platform.inviteWays) throw new Error("this app cannot use an invite");
    invite = body;
    return body.node.name;
  };
  const offerInvite = (text: string): void => {
    try {
      showInvite(ui, readInvite(text));
      pairNote("");
    } catch (e) {
      if (io.credential) console.warn("invite", e);
      else pairNote(e instanceof Error ? e.message : String(e), true);
    }
  };

  bind(ui, {
    readInvite,
    redeem: async (how) => {
      const body = invite;
      if (!body || !platform.inviteWays) throw new Error("paste the invite first");
      await io.redeem({ grant: body.grant, secret: body.secret }, how.name, platform.inviteWays(body), keep(how));
      invite = undefined;
      paired();
    },
    cancelInvite: () => {
      invite = undefined;
    },
    signIn: async (how) => {
      if (!platform.signIn) throw new Error("this app cannot sign in");
      await platform.signIn(how);
      pairNote(platform.hosted ? "Going to GitHub…" : "Finish signing in with GitHub in the browser; the app pairs as soon as it is back.");
    },
    pair: async (code, how, address) => {
      const digits = parseCode(code);
      if (!digits) throw new Error("the code is six digits");
      const transport = platform.pairingTransport?.(address);
      if (platform.askAddress && !transport) throw new Error("the node's address is host:port");
      await io.pair(digits, how.name, transport, keep(how));
      paired();
    },
    pairKey: async (key, how) => {
      // read here only to spare a trip: the node reads what was typed its own way
      if (!parseKey(key)) throw new Error("the key is sixteen letters and digits, in fours");
      await io.pairKey(key, how.name, keep(how));
      paired();
    },
    // Inside the gesture.
    start: startAudio,
    menu: () => viewhost.menu(),
    listen: (on) => {
      writeListen(storage, on);
      voice.listen(on);
    },
    // the bar's button dictates: the words are typed where the view is open, and the user sends them
    ptt: (down, at) => voice.ptt(down, { dictate: true, ...(at !== undefined ? { at } : {}) }),
    mute: (on) => voice.mute(on),
    forget,
    takeBack: () => io.takeBack(true),
  });

  const app: App = {
    conn,
    io,
    voice,
    audio,
    ui,
    state,
    paint,
    background: () => {
      voice.pause();
      // the connection stays a while, the node told the phone is away: back soon, nothing to wait for
      io.background();
    },
    watching: (on) => voice.watch(on),
    foreground: () => {
      io.foreground();
      // The microphone is back after a gap: what the word carried on from is gone.
      void voice.resume();
    },
    pairThroughAccount,
    pairNote,
    offerInvite,
    get session() {
      return io.credential?.session === true;
    },
    ...(frames ? { frames } : {}),
  };

  booted = true;
  paint();
  void io
    .load()
    .then(() => {
      state.paired = io.credential !== undefined;
      // a shared computer's tab that was reloaded: its credential went with the page, as it should
      if (!state.paired && platform.marks?.getItem(SESSION_MARK)) {
        platform.marks.removeItem(SESSION_MARK);
        pairNote(platform.hosted ? "This tab was signed in as a shared computer, and that ended when the page was reloaded. Sign in again to carry on." : "This tab was paired as a shared computer, and that ended when the page was reloaded. Pair it again to carry on.");
      }
      paint();
      platform.ready?.(app);
      autoStart();
      deskStart();
      return conn.attach();
    })
    .then((snapshot) => {
      state.link = snapshot.state;
      paint();
    })
    .catch((e: unknown) => console.warn("attach", e));
  return app;
}

/** The controller row a pairing answered, for a caller that wants it. */
export type Paired = Controller;
