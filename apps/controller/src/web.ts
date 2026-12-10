// The hosted entry: the controller page at an address of its own (app.getcophyla.com), the same
// for everyone, served by a static host that knows nothing of any node. What differs from the
// page a node serves: the browser pairs by signing in with GitHub (`web/signin.ts`), as the phone
// app does, and the node it reaches is the account's primary; the link is the relay's tunnel and
// then a data channel straight to the node (`direct.ts`), with no LAN socket, since the node's
// certificate is its own and a page cannot accept it for another origin; and a view's files come
// by their hash, from this browser, from beside the page or from the node (`web/stage.ts`), into
// a frame that takes them by message (`web/viewframe.ts`).
//
// The page is the latest whatever the node runs; the view is always the node's own. A remote
// desktop and another machine's port open in the desktop app, the phone app and the node's own
// page: each needs an address to load from, which a page has only where the node serves it.
//
// This page's origin holds credentials, so nothing runs on it but what its build put there: its
// policy (`web/site.ts`) names one other address, the server's, and no script but its own.

import { indexedDbCache } from "@cophyla/voicehost";
import type { NotifyAsk } from "@cophyla/viewhost";
import { boot } from "./app.ts";
import { browserPeer } from "./direct.ts";
import { InstallOffer } from "./install.ts";
import { browserStore, guessBrowser, guessName } from "./pairing.ts";
import { openTarget } from "./remote.ts";
import { pairingTransport, relayTransport } from "./transport.ts";
import { HiddenTab } from "./web/hidden.ts";
import { Seat } from "./web/seat.ts";
import type { LocksLike } from "./web/seat.ts";
import { beginSignIn, readReturn, takeSignIn } from "./web/signin.ts";
import { stageHosted } from "./web/stage.ts";

/** The server the page signs in to, and the hashes of the view files published beside it: the build sets both. */
declare const COPHYLA_SERVER_URL: string;
declare const COPHYLA_VIEW_FILES: string[];

const ELSEWHERE = "Another machine's desktop or pages do not open here yet. Use the desktop app, the phone app, or the address your computer serves on its own network.";

// What the sign-in came back with: taken, and gone from the address bar before anything else runs.
const returned = readReturn(location.hash);
if (location.hash !== "") history.replaceState(null, "", location.pathname + location.search);

const desk = window.matchMedia("(min-width: 900px) and (pointer: fine)").matches;
const install = new InstallOffer(window, { hold: desk });
const asksShown = new Map<string, Notification>();

let marks: Storage | undefined;
try {
  marks = sessionStorage;
} catch {
  marks = undefined;
}

/** Which of this browser's tabs has the link: they share one access, and the relay keeps one connection of it. */
const seat = new Seat({ locks: navigator.locks as unknown as LocksLike | undefined, onLost: () => app.io.standAside(), onFree: () => app.io.takeBack() });
const published = new Set(COPHYLA_VIEW_FILES);
const p2p = browserPeer();

const app = boot({
  name: desk ? guessBrowser(navigator.userAgent) : guessName(navigator.userAgent),
  device: "browser",
  desk,
  hosted: true,
  elsewhere: ELSEWHERE,
  ...(marks ? { marks } : {}),
  install,
  link: {
    store: browserStore(localStorage),
    lan: () => [],
    relay: (access) => relayTransport(access),
    relayOnly: true,
    seat,
    ...(p2p ? { p2p } : {}),
    quiet: () => !app.state.talking,
  },
  signIn: async (how) => {
    location.assign(await beginSignIn(localStorage, COPHYLA_SERVER_URL, how.shared));
  },
  stage: (conn, manifest) =>
    stageHosted(
      {
        origin: location.origin,
        request: (method, params) => conn.request(method, params),
        published,
        fetch: (url, init) => fetch(url, init),
        // a shared computer keeps nothing of the user's, their own views included
        cache: (view) => (app.session ? undefined : indexedDbCache(indexedDB, `cophyla-view-${view}`)),
        onError: (message) => console.warn(message),
      },
      manifest,
    ),
  hostOpen: async (params) => {
    const p = (params ?? {}) as { url?: unknown; path?: unknown; port?: unknown };
    if (p.port !== undefined || p.path !== undefined) throw new Error(ELSEWHERE);
    const target = openTarget(p.url, location.origin);
    if (target.kind === "frame") throw new Error(ELSEWHERE);
    if (target.kind === "window") window.open(target.url, "_blank", "noopener,noreferrer");
    else location.href = target.url;
    return {};
  },
  openLink: async (url) => void window.open(url, "_blank", "noopener"),
  notify: async (ask: NotifyAsk) => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const shown = new Notification(ask.title, { body: ask.detail ?? "", tag: ask.id });
    asksShown.set(ask.id, shown);
    shown.onclick = () => window.focus();
    shown.onclose = () => {
      if (asksShown.get(ask.id) === shown) asksShown.delete(ask.id);
    };
  },
  dismiss: async (id: string) => {
    asksShown.get(id)?.close();
    asksShown.delete(id);
  },
  wake: { cache: indexedDbCache(), verify: true },
  ready: (a) => {
    if (!returned) return;
    if ("error" in returned) {
      takeSignIn(localStorage);
      a.pairNote(returned.error, true);
      return;
    }
    const pending = takeSignIn(localStorage);
    if (!pending) {
      a.pairNote("That sign-in was not started in this browser, or took too long: sign in again.", true);
      return;
    }
    void a.pairThroughAccount(pairingTransport(COPHYLA_SERVER_URL, returned.grant, pending.verifier), { browser: true, shared: pending.shared });
  },
});

const tab = new HiddenTab({ via: () => app.io.via, away: () => app.background(), back: () => app.foreground() });
document.addEventListener("visibilitychange", () => {
  const hidden = document.visibilityState === "hidden";
  // a shared computer's session ends a little after its last socket, so its tab keeps the one it has
  if (app.session) return;
  if (desk) tab.set(hidden);
  else if (hidden) app.background();
  else app.foreground();
});
window.addEventListener("online", () => void app.io.networkChanged());

// A shared computer's tab asks before it goes: what it holds cannot be got back without signing in
// again. It cannot tell the node as it goes, as the node's own page does, since what it sends is
// sealed first and the page is gone by then; the token goes with the page, and the node ends the
// session two minutes after its last connection.
window.addEventListener("beforeunload", (ev) => {
  if (!app.session) return;
  ev.preventDefault();
  ev.returnValue = "";
});
