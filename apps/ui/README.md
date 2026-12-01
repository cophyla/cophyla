# ui

The desktop app: a Tauri 2 shell around one web view. It holds no product logic. The native
side keeps the client-protocol credential and the connection to cophylad, starts cophylad when
none is listening and never stops it, serves views to a sandboxed frame, puts asks on OS
notifications, and lives in the tray when the window is closed. The host page it loads is a
multiplexer between that native side and the view.

```
$env:PATH += ";$HOME\.cargo\bin"; $env:CARGO_BUILD_JOBS = 12   # Windows, one-off per shell
cd apps/ui
bun run dev             # builds the host page, then `tauri dev`; starts cophylad on ~/.cophyla
bun run build           # `tauri build --no-bundle`: target/release/cophyla-ui.exe; apps/installer packages it
bun test                # the host page's units and the command-manifest check
```

Prerequisites: Rust stable and Bun, which the shell runs cophylad with; then per OS. Windows:
the MSVC toolchain and the WebView2 runtime (spike 07 lists the versions). macOS: the Xcode
command line tools (`xcode-select --install`). Linux (Ubuntu 24.04): `libwebkit2gtk-4.1-dev
libayatana-appindicator3-dev librsvg2-dev libxdo-dev libgtk-3-dev patchelf`, and `xdotool`
or `wmctrl` at run time for `session.focus`. A cold `cargo build` takes about three minutes
at `-j 12`; `target/` is gitignored and reaches 3.5 GB. Pointing `CARGO_TARGET_DIR` at spike
07's `target/` reuses its compiled crates and brings the first build under a minute.

`bun run dev` passes `--no-dev-server`, so the host page is embedded exactly as in a build
and served from the app's own scheme (`http://tauri.localhost` on Windows, `tauri://localhost`
on macOS and Linux); a change under `host/` needs `bun run build:host`
and a rebuild. Two things `tauri dev` does that the app itself never does: it restarts the
app when `src-tauri/` changes by killing the app's whole process tree, cophylad included, and
it takes that tree down when the dev session ends the same way. Run the built exe to see
cophylad outlive the app.

## Layout

| Path | What |
|---|---|
| `src-tauri/` | the Rust shell: `main.rs` composition, `cophylad.rs` the link and the spawn, `page.rs` the host page's link socket, `applog.rs` the app's log file, `uiwatch.rs` the UI thread's watchdog, `talkkey.rs` the talk key's timeline and hook, `install.rs` installed mode, `views.rs` the `view` protocol, `commands.rs` the five app commands, `notify.rs` toasts and the AUMID, `stream.rs` a remote desktop's window, or its page laid over the host window beside the view (`Window::add_child`, which is why `tauri` has its `unstable` feature), `links.rs` a clicked link in the system browser, `voice.rs` the microphone grant and the talk key, `dropped.rs` the paths of files dropped on a view (`dropped/` a small piece per platform), `tray.rs` |
| `src-tauri/commands.txt` | the app manifest's command list, read by `build.rs` |
| `src-tauri/capabilities/host.json` | what the `host` web view may call, granted by the web view's label and never the window's, which a stream's page beside the view shares; the only capability file |
| `host/` | the host page: `main.ts`, `voice.ts`, `index.html`, `host.css`, `inliner.ts` — the shell's half, the rest is `@cophyla/viewhost`, whose view picker's `chooser.css` the build copies beside them, and `@cophyla/voicehost`, whose worklet, wake worker and `wake/` files it copies too |
| `scripts/build-host.ts` | bundles `host/` into `dist/`, which is `frontendDist` |
| `test/` | `bun test`: the shell's own host modules over fakes, and the manifest check |

`connection.ts`, `snapshot.ts`, `bridge.ts`, `viewhost.ts` and `notify.ts` moved to
[`packages/viewhost`](../../packages/viewhost) in milestone 8, because the controller needs
the same host and a phone is not a Tauri window. What stays here is what only the shell has:
the Tauri IPC that carries frames to and from the native side, the toast plumbing, the
`srcdoc` fallback, and `main.ts` wiring the three together. Staging a view is the one seam
the shared host leaves open — the shell serves it from the `view` protocol, the controller
asks the node for a ticket — so a change to how a view is isolated is made in both.

## Environment

| Variable | Effect |
|---|---|
| `COPHYLA_HOME` | the user data directory, `~/.cophyla` by default; the shell reads `config.toml` `[api]` and `data/client.token` from it and starts cophylad on it |
| `COPHYLAD_COMMAND`, `COPHYLAD_ARGS` | what to run when cophylad is not listening; by default `bun run <repo>/apps/cophylad/src/main.ts --home <home>` from a checkout, `<version dir>\bun.exe run <version dir>\cophylad\apps\cophylad\src\main.ts --home <home>` when installed |
| `COPHYLA_INSTALL_DIR`, `COPHYLA_PLATFORM_DIR` | set by the launcher: the install directory and this version's directory; the shell derives them from its own path when absent, and passes them to cophylad |
| `RUST_LOG` | the shell's own log level, `info` by default: to stderr and to `logs/cophyla-ui.log` in the app's local data (`cophyla-ui-dev.log` for a debug build), 5 MB rotated to `.1` and `.2`, with the host page's lines (target `page`) and the UI thread's stalls (`UI thread stalled`) |
| `--hidden` | start with the window hidden, in the tray; launch at login passes it |

cophylad writes its own log to `<home>/data/cophylad.log` (the shell names it in `COPHYLAD_LOG_FILE`),
and its stdout and stderr go to `<home>/data/cophylad.stderr.log`. The shell starts cophylad only when a
connection is refused, at most once every 15 s, so a daemon the user started is found, not
duplicated. A hello's answer may take 20 s: a secondary holds its own app's hello up to 15 s
while its link to the primary comes back (`[nodes] relink_grace_ms`), and a shell that gave
up sooner found the machine alone and then the primary again, two loads after every wake of
a laptop. A second launch of the app focuses the first, unless it says `--hidden` (the login
item, an update's relaunch). On macOS a lock on `shell.lock` in the app's local data folder
(`single.rs`) is taken before anything else: the single-instance plugin there listens on a
socket in `/tmp` only after it found none, and two shells started in the same instant (the
two launchers an update once started) both ran; the one that finds the lock taken hands its
arguments to the holder through that socket and exits.

## Installed mode

Installed, the shell is `<root>/versions/<v>/cophyla-ui.exe` (`Cophyla.app/Contents/MacOS/
cophyla-ui` on macOS, `cophyla-ui` on Linux) and the Start Menu shortcut, the launch agent or
the desktop entry points at the launcher: `Cophyla.exe` beside `versions\` on Windows,
`/Applications/Cophyla.app` or `/usr/bin/Cophyla` elsewhere, where the root is the user's data
directory (see [apps/installer](../installer/README.md)). The shell learns the root from
`COPHYLA_INSTALL_DIR`/`COPHYLA_PLATFORM_DIR` or its own path (four levels up inside the macOS
bundle), and the launcher from `COPHYLA_LAUNCHER`, then the root's `launcher` file, then a
launcher beside the root. Two rules make an update land: before starting cophylad, if another
version waits (cophylad wrote `staged`, or the launcher already moved `current` past this one),
the shell relaunches through `<launcher> --wait-pid <self>` instead and exits, so the
launcher rotates the pointers and starts the current version; and while connected to a
daemon whose `platformVersion` is not this shell's, or while `current` names another
version, it sends `update.apply {component: platform}` and again every minute, so the
daemon stops when idle and the first rule takes over. A staged platform the daemon reports
in `update.state` puts "Restart to update <v>" in the tray, and the default view shows it in
a note at the top of its rail; both send `update.apply {component: platform, whenIdle: true}`,
so cophylad stops as soon as nothing waits on it (the note says on what meanwhile). Launch at login registers the launcher with `--hidden` (through `auto-launch`:
the value `Cophyla` under the Run key, the launch agent `~/Library/LaunchAgents/
com.fareaststudios.cophyla.launcher.plist`, the entry `~/.config/autostart/Cophyla.desktop`), so the entry
survives updates; from a checkout it registers this executable; the item is disabled when no
launcher is known. On Unix cophylad and a relaunched launcher get their own process group, so
launchd ending the shell's group at login never takes the daemon with it. On macOS the Dock
icon is there while the window is: closing the window hides both, a click on the app in the
Finder or the Dock (`Reopen`) shows them again, and Cmd+Q hides. Cmd+Q is the app menu's own
"Close Cophyla": the stock Quit is AppKit's `terminate:`, which tao ends the process on
before `ExitRequested` could hold it; "Quit Cophyla" in that menu, with no key, ends it as the
tray's Quit does. The menu keeps Edit, which gives the web view copy and paste. A launch
agent left naming another launcher (the app moved) is written again for this one. The
notification permission is asked on a thread of its own: the first time it waits on the
user's answer, and the window, the tray and the daemon never wait on it. Notifications take
their icon from `versions/<v>/icons/`. The menu bar's icon is a template image made from the
frog when the tray is built (its shape in black, its white eyes open), so the menu bar draws it
in its own colour on a light or dark bar, as it does its own icons.

## How a view is isolated

The host page never holds the token: the shell says `hello` itself and pumps frames to the
page over the page's link socket, a WebSocket to the shell's loopback server that only the host
page's origin may open (`page.rs`), or as one `cophylad:frames` event a batch when it is not
open; the page sends over the socket, or through `cophylad_send`, a batch a turn, which refuses
`hello` either way. None of it runs on the app's UI thread.
The page fetches a view with `view.get` on that connection and hands its files to
`view_stage`; the shell serves them from memory on the `view` scheme, at
`<view origin>/<id>/<version>/<path>`, to the `host` webview only. The web view decides the
scheme's form: WebView2 serves it as `http://view.localhost` and the host page as
`http://tauri.localhost` (Windows), WebKit as `view://localhost` and `tauri://localhost`
(macOS, Linux); `ORIGIN` and `HOST_ORIGIN` in `views.rs` follow, and the host CSP's
`frame-src` names both forms. Each file goes out with `Content-Security-Policy: default-src
'none'; script-src <view origin>; style-src <view origin> 'unsafe-inline'; img-src <view
origin> data:; font-src <view origin>; connect-src 'none'; frame-src <doc origin>;
frame-ancestors <host origin>; base-uri 'none'; form-action 'none'`,
`Access-Control-Allow-Origin: *` (a module script from an opaque origin is a CORS fetch) and
`X-Content-Type-Options: nosniff`. The URL standard gives `view://` an opaque origin, which
matches none, so the shell tells a URL on the view origin by its scheme, host and port
(`views::is_view`).

The one origin a view may frame is the document frame's, a `doc` scheme of its own
(`docframe.rs`: `http://doc.localhost` on Windows, `doc://localhost` on macOS and Linux),
where a view runs an HTML file's scripts apart from its own. The shell serves one page there,
`/doc/frame.html`, to the `host` webview only: `@cophyla/protocol`'s `DOC_FRAME_HTML`, embedded
from `src/docframe.html` with `include_str!`, under that page's own policy (`sandbox
allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'
data: blob:; …; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`),
so the page's scripts run and reach nothing. `test/docframe.test.ts` holds the shell's copies
to the protocol's. `view_stage` names the page's URL (`docFrame`) for the host to tell the view
in `host.ready`; the navigation filter lets the doc origin by, since WebKit shows it a frame's
navigations; and being apart from the view origin keeps it outside `views::is_view`, so the
dropped files' handler never answers it. The page loads the entry in
`<iframe sandbox="allow-scripts allow-forms">`, so the document has an opaque origin: no
storage, no cookies, no IPC, and by its CSP no network and nowhere for a form to submit to
(`allow-forms` only lets a form's `submit` event fire; without it Chromium drops the
submission first, and the view's Send and Answer never run). It talks to the host by `postMessage` in the
`cophyla.view/1` envelope; `bridge.ts` validates each request, refuses `hello` and unknown
methods with `unsupported`, refuses methods outside the manifest's `scopes` with `denied`,
remaps ids into `v<instance>-<n>`, forwards on the host's connection and restores the ids on
the way back. A signal (a frame with a method and no id, `chat.typing` today) is forwarded
unchanged when its scope is among the view's, dropped otherwise; nothing comes back for it.
Notifications reach the view only within its scopes. The snapshot cache replays the latest
`session.state`, `workspace.state`, open `ask.state` and open `task.state` to a view mounted
later; the chat itself the view loads with `chat.load`. When the link comes back after a
reconnect the mounted view is readied at once and `view.list` is asked once more: a default
whose `version` (a hash of its files) moved, or that moved to another view, is loaded again,
so a view edited under a restarted daemon shows without relaunching the app. A `view.changed`
from cophylad (a view's files edited under `~/.cophyla/views`, or the default moved by
`view.setDefault`) does the same while the app runs: the notices of one edit are gathered
for a moment, one `view.list` decides, and the mounted frame is replaced only once the new
files are fetched and staged, so a view half written keeps the old one on screen.

A view may ask where the files dropped on it from the desktop are, which a page knows only
by name; `filePaths` in `host.ready` tells it it may. On Windows that is the one thing that
leaves the frame past the host page. It hands WebView2 the `File`s with
`chrome.webview.postMessageWithAdditionalObjects({ cophyla: "cophyla.filePaths", id }, files)`,
and `dropped.rs` answers that frame with `{ cophyla: "cophyla.filePaths", id, paths }`. It
has to be the frame: WebView2 grants a dropped file to the process of the frame it
was dropped on alone, and a view's frame is a process of its own, so the host page handing
the files on would be a bad message, and WebView2 ends a renderer that sends one. A frame's
WebView2 messages reach only the handlers on that frame, which Tauri's IPC never adds; the
shell reads only this message and only from the view origin, and WebView2 refuses a file
the frame was not given, so a view learns only the paths of files the user dropped or picked
there. The page's own document could not post files to the shell either: wry's handler on
it reads strings alone and ends the dispatch at anything else.

macOS and Linux have no such seam, and WebKit hides even `text/uri-list` from a drop that
carries files, so the shell reads the paths natively as the drop passes into the page
(`dropped/macos.rs` wraps wry's `performDragOperation:` and reads the Finder's
`NSFilenamesPboardType`, `dropped/linux.rs` reads the file URIs WebKitGTK is handed on
`drag-data-received` and keeps them on `drag-drop`) and keeps the last drop's, then lets
WebKit hand the drop to the page as usual. On macOS the view asks the bridge,
`host.filePaths { names }` with the dropped `File`s' names; the host page asks the shell
(`dropped_paths`), which answers the paths in the names' order only when the drop is under
five seconds old, has as many files and each name is one of its paths' own. WebKitGTK shows a
page no dropped file at all (`DataTransfer::allowsFileAccess` is false for its drags,
webkit.org/b/271957): the drop comes as a `text/uri-list` with nothing in it and no `Files`.
So on Linux the view, seeing that, asks `host.filePaths {}` with no names, and the shell
answers every path of a drop under five seconds old, in its order; elsewhere it refuses to
answer without names. Either way it hands a drop over once, whatever the answer. Tauri's own
drag and drop stays off: it would take every drop from the page.

### Probe results (Windows 11, WebView2 153, tauri 2.11.5)

Measured before any host code was written, with a probe view staged by the shell:

- A frame on `http://view.localhost` renders; a module script served as `text/javascript`
  with `Access-Control-Allow-Origin: *` runs, and `import "./lib.ts"` inside it resolves.
- `postMessage` works both ways; the host sees `event.origin === "null"`, the frame sees
  `http://tauri.localhost`.
- In the frame: `localStorage` and `document.cookie` throw (`SecurityError`, sandboxed);
  `fetch` to `http://ipc.localhost`, to `http://127.0.0.1:4817`, to the host's own assets and
  to the internet all fail (`TypeError: Failed to fetch`, the CSP); a `WebSocket` to cophylad
  errors. Tauri's init script is injected into the frame, so `__TAURI_INTERNALS__` exists
  there, but `invoke` never resolves: the IPC fetch is blocked, and the `postMessage`
  fallback never reaches the process (no command ran, no record was written). A frame cannot
  call a command, declared or not.
- `on_navigation` does not see a frame's navigation; the host CSP's `frame-src
  http://view.localhost` is what keeps a frame from navigating elsewhere.

### Probe results (Linux, WebKitGTK 2.52, tauri 2.11.5)

Measured in WSL on a headless X server, with a probe view set as the node's default:

- A frame on `view://localhost` renders under the `tauri://localhost` page, with no CORS
  registration of the scheme; its module scripts run, and its origin is `"null"`.
  `postMessage` works both ways, and `frame-ancestors tauri://localhost` holds.
- In the frame: `localStorage`, `sessionStorage` and `indexedDB` throw (`SecurityError`);
  `document.cookie` reads empty and a write is dropped; `fetch` to `ipc://localhost`,
  `http://ipc.localhost`, cophylad, the host's assets, the view origin and the internet are
  refused by the CSP (`TypeError: Load failed`); `new WebSocket` throws.
- Tauri's init script runs in the main frame only: the frame has no `__TAURI_INTERNALS__`.
  WebKit gives every frame `window.webkit.messageHandlers.ipc`, so the frame can post to
  Tauri's IPC, but never with the invoke key the init script holds: Tauri refuses a post
  without it and one with a wrong key, and no command runs (a talk key posted that way
  registered nothing).
- `on_navigation` sees the frame's navigation, which `views::is_view` allows. A link dropped
  where the page does not take it is loaded in the main frame by WebKit, and refused there.
- The host page's `localStorage` on `tauri://localhost` keeps what a view saves with
  `host.savePrefs` across a relaunch.

The `srcdoc` fallback (`host/inliner.ts`) is kept and tested for a platform where a
custom-protocol frame does not load. Its limits: the document inherits the host's CSP, so
inlined scripts and styles need the host's per-launch nonce, and a module cannot import
another file.

## The command manifest

Spike 07 found that a `#[tauri::command]` registered in `generate_handler!` is callable from
every web view unless the app manifest names it, and nothing warns. `build.rs` declares the
commands from `commands.txt`; `test/manifest.test.ts` fails when the Rust sources,
`generate_handler!`, `commands.txt` and the `allow-*` grants in `capabilities/` disagree,
when a grant goes to any window but `host`, when the host CSP's `frame-src` is not both forms
of the view origin, or when an updater plugin appears in `Cargo.toml`. Adding a command
means adding it in all four places, and the test says which one was missed.

## Voice

The app has a microphone and a speaker, as the phone does, through the same
`@cophyla/voicehost`: the host page (`host/voice.ts`) captures 16 kHz mono from launch, hears
the node's wake words itself in a worker ("Cophyla" and "Hey Phyla" by default:
the ones `[voice] wake_model` names on the node, or those picked in Settings, after which it
asks again which to listen for), sends audio to cophylad only after a word
or while the talk key or the view's talk button is held, and plays the spoken replies. It
keeps running while the window is hidden in the tray, so a wake word works with the app out
of sight. The hello says what the page has (`audio: {in, out, codecs, played}`), passed to
the shell with `cophylad_attach`, which says it in every hello from then on.

- **The microphone** is granted to the host page without a prompt and to nothing else
  (`voice.rs`): WebView2's `PermissionRequested` on Windows, WebKitGTK's `permission-request`
  on Linux, both for the app's own origin only; on macOS the UI delegate's media request,
  granted for the host page's own frame and the microphone alone (wry's grants every origin
  every device, camera included, so its method is replaced once for the class), and the system
  then asks with the text in `Info.plist`. Windows' own privacy switch for desktop apps still
  applies; a refused microphone shows in Settings with a retry.
- **Which microphone**: the system's default, followed as it moves (a headset plugged in and
  made the default is listened on), or one picked in Settings, kept by its id and its name; a
  pick that is not connected falls back to the default until it is back. A device that goes
  away (unplugged, turned off) ends the capture: the page asks at once for what is there now,
  and with nothing there says the microphone is off, in Settings and beside the view's talk
  button (`host.mic`), until a device arrives.
- **Recording, heard and seen**: whenever the microphone records an utterance, however it
  began (the wake word, the talk key, the view's talk button), a short tone rises as it starts
  and falls as it stops, played past the replies' mute (one the node stopped at its limit or
  the allowance ends on a louder run of four notes falling, twice), and the view draws the microphone's
  wave just over its input meanwhile (`host.recording`, `host.levels`). The phone does the same.
- **Audio from launch**: WebView2 is started with `--autoplay-policy=no-user-gesture-required`
  (with wry's own flags repeated, since the argument replaces them). Where there is no such
  switch the page starts its audio at the first click the view passes up.
- **The talk key**, Ctrl+Alt+Space (Ctrl+Shift+Space on a Mac, where Control+Option+Space is
  the system's "Select next source in Input menu") unless the user sets another in Settings, is a global
  shortcut (`tauri-plugin-global-shortcut`): held anywhere on the desktop it is push-to-talk,
  told to the page as `voice:ptt {down, at}`, `at` when the key really went down or up: on
  Windows a low-level keyboard hook on a thread of its own times it (`talkkey.rs`), so a press
  the UI thread handled late keeps its length. The page keeps the choice and registers it with
  `ptt_shortcut` at every start; a key another app holds is refused with a word.
- **The talk buttons** are the view's: `host.ready` says `talk`, and the default view draws a
  microphone beside Send in the chat, in every agent's chat and in every group's post, that
  holds `voice.ptt {dictate}` while pressed: what is said is typed into that field as it is
  heard (`voice.partial {dictate}`, then `voice.dictated`), and the user sends it. The talk key
  still speaks to the chat. Escape in the view takes back
  what is being heard or transcribed (`voice.ptt` with `cancel`), whether the wake word, the
  talk key or the button began it. A press that came to nothing says why in the view's voice
  row for a few seconds: no sound reached the node, only silence did (a microphone unplugged
  or muted sends that), no speech was in it, or no words were made of it (`unheard`).
- **Settings → Voice** shows what voice is doing, listening for the wake words and speaking
  the replies as switches (kept in the page's storage), the talk key, and the microphone.

`window.__cophylaWake` and `window.__cophylaVoice` show where the wake word and the audio
stand, for Playwright over WebView2's debugger (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=
--remote-debugging-port=…`, plus `--use-fake-device-for-media-stream
--use-file-for-fake-audio-capture=<wav>` for a microphone that plays a file).

## Notifications

An open ask a person may answer becomes an OS notification with its options as buttons; a
button answers it through the host's connection, the body shows the window; an ask that
takes several options at once gets no buttons. The action ids are `<ask>|<option>` on every
platform. An ask that opens while the window has the focus gets none, since the view shows
it, and when the window gets the focus every notification still up is taken down: the
toasts are cleared from the app's history on Windows, closed by id over D-Bus on Linux, and
removed from the delivered ones on macOS. An ask settled anywhere (answered in the terminal,
the view or the phone, expired, cancelled) takes its own down the same way through
`dismiss_ask`, and so does one that cophylad leaves out of its replay after a reconnect: the
Windows toast is tagged with the ask id. Windows: a WinRT toast, attributed by AppUserModelID: the process sets
`com.fareaststudios.cophyla.desktop` before any window and registers it under
`HKCU\Software\Classes\AppUserModelId` with the display name and icon, best-effort, so a
dev run says "Cophyla" rather than the name of the shell that launched it; milestone 4's
installer shortcut carries the same id. Linux: `org.freedesktop.Notifications` over D-Bus
through `notify-rust`, with the app name, the desktop entry and the icon, buttons where the
desktop shows actions (GNOME, KDE, dunst). macOS: `UNUserNotificationCenter` through
`mac-usernotifications` (`notify-rust`'s `preview-macos-un` backend, used directly), which
needs a code-signed bundle with an identifier, so a dev run from a checkout gets
`unsupported`; the installed app asks for permission once at start, the buttons sit under
the notification's Options, and the body is the default action (no "Open" button). macOS
says nothing when an app takes its own notification down, so each one's wait races a stop
that `dismiss` and `clear` fire, and its thread ends with it. The permission is kept per
code signature: an ad-hoc build at a new path was answered `false` without a prompt until the
user switched it on in System Settings, which a Developer ID signature should keep across
updates.
