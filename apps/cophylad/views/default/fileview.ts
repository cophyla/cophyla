// A file of the folder an agent works in, or of the folder a bare terminal started in, shown in
// the view: read from its node (`session.file`, `terminal.file`) and laid over the pane or
// docked beside it, as the user picks, on a window wide enough for that choice; a narrow one
// always lays it over. Docked, a divider on its left edge sets its share of the width. The view
// opens it from the explorer, from a file's chip in the chat and from a path Ctrl+clicked in a
// terminal, and keeps one open per tab.
//
// Code is coloured by speed-highlight's tokenizer (vendored, CC0): each language's grammar is
// loaded the first time a file needs it, and the tokens become elements with `textContent`, as
// everything else in the view does: nothing in a file is ever parsed as HTML in the view's own
// document. An HTML file is the one drawn as a page, and never here: in the document frame the
// host serves (`docFrame` in `host.ready`), apart from the view, its scripts running under that
// frame's policy, which lets them reach nothing, once what it loads from its folder is put in it
// as data (htmldoc.ts); a link clicked there opens in the viewer, a file of the folder, or in the
// user's browser, a web page. On a host that serves no document frame it is drawn with its
// scripts off, in a frame sandboxed to nothing, and says so. A file past
// COLOUR_MAX shows uncoloured, since an element per token is what costs. Lines are numbered in
// a gutter that stays put as they scroll sideways, and they scroll or wrap as the user picks;
// they are laid out a chunk at a time, only near the screen (`content-visibility`), so a long
// file opens about as fast as a short one. A copy takes the file's own text between the ends of
// what is selected, not what the page draws of it. Markdown shows drawn, as a README is on
// GitHub (markdown.ts, its fenced code coloured too), its images in the file's folder read and
// drawn with it, its links followed as a drawn page's are (one to a heading of its own scrolled
// to, as GitHub names its headings), or as written, and an SVG drawn or as written the same way. An image comes
// whole, a piece at a time (`whole` in the ask, `image` too for an older node, which sends a
// small one at once), a TIFF or a HEIC as the PNG its node's codecs make of it, and is drawn
// fitted to the viewer, a click showing it at its own size. A PDF comes whole the same way and
// is drawn by pdf.js (pdfview.ts), its pages fitted to the viewer or at their own size, a click
// switching, its text there to select. A file that is not text, or longer than its node sends,
// says so over what shows. Ctrl+F searches what shows: every match marked (the CSS
// Custom Highlight API, so nothing in the page changes), Enter and Shift+Enter going from one to
// the next, any case unless Aa is on. The view reads the file again as the agent works and when
// the window comes back, and the viewer keeps its place and its search.
//
// A video or a sound plays in the document frame (videoplayer.ts), since the view's own policy
// lets no media in, the browser's controls beside buttons and keys for play, pause, back and
// forward. A host that streams media (`media` in `host.ready`) serves it to the player from a
// URL of its own (`host.media`, @cophyla/viewhost's media.ts), so it plays as it comes, seeks
// as it plays and plays again from the device; the viewer reads only the file's size and when
// it changed, and opens the stream again when it changes. Anywhere else, or should the player
// never reach the host's URL, it comes whole as an image does, a piece at a time, and its bytes
// go to the player as they came, never as one string of base64. A host with no document frame
// plays none, and says so.
//
// A file no agent's or terminal's folder holds is read from its computer by its full path
// (`terminal.file` with no terminal), and a folder of those shows as what it holds
// (`terminal.folders` with its files): the folder above, its folders, then its files, each
// opening in the same viewer.

import type { FileText, FolderPick } from "@cophyla/protocol";
import { renderText } from "./markdown.ts";
import { bytesOf, fileErrorWords, fileLanguage, fileLines, fileSizeWords, findInLines, findPattern, findWords, FIND_MAX, folderMeta, fullRel, grammarName, headingAnchors, imageKind, isHtml, isPdf, joinPath, linesBetween, mediaKind, readsWhole, resolveRel, viewerMeta, viewerNote } from "./model.ts";
import type { ViewerDock, ViewerSource } from "./model.ts";
import { inlineDocument } from "./htmldoc.ts";
import { assetBytes, Lanes, PageFiles } from "./pagefiles.ts";
import { PLAYER_KEYS, playerPage } from "./videoplayer.ts";
import type { Inlined } from "./htmldoc.ts";
import type { Asset, PageLoad } from "./pagefiles.ts";
import { PdfError, PdfView } from "./pdfview.ts";
import { ViewRpcError } from "./rpc.ts";
import type { HostRpc } from "./rpc.ts";
import type { ShjLanguageData, ShjToken, tokenizer as Tokenizer } from "./vendor/shj-tokenize.mjs";

/** Characters past which a file shows uncoloured: tokenizing is quick, an element per token for megabytes is not. */
export const COLOUR_MAX = 256 * 1024;
/** Lines laid out together, and only once they come near the screen. */
const CHUNK_LINES = 200;
/**
 * Characters past which a line is too long for chunks laid out lazily, while lines do not wrap:
 * Chromium stops painting a `content-visibility` chunk scrolled a few thousand pixels sideways,
 * so a file with a line that long lays every chunk out.
 */
const LAZY_LINE_MAX = 400;
/** How long the line a chip or a link opened at stays marked. */
const FLASH_MS = 1600;
/** Images a drawn markdown file reads, at most: past them, the rest are their alt text. */
const MD_IMAGES_MAX = 100;
/** Pixels left above a heading a drawn markdown file's link scrolls to. */
const HEADING_GAP = 12;
/** Times a whole read starts again because the file changed under it, before it gives up. */
const WHOLE_RETRIES = 2;
/** How long a click on a PDF waits for a second one before it switches the fit. */
/** How far a press on an image at its own size moves before it is a drag, not a click. */
const PAN_SLOP_PX = 4;
const IMAGE_FIT_TITLE = "Click for its own size, where you click";
const IMAGE_OWN_TITLE = "Drag to look around; click to fit it again";
const PDF_CLICK_MS = 250;

/** The file to show: what it is read through, its path under that one's folder, and the folder, for its full path. */
export interface ViewerTarget {
  from: ViewerSource;
  rel: string;
  root: string;
  /** A line to show, and each opening's own number: one opened again goes back to its line, read afresh. */
  line?: number;
  opened: number;
  /** A computer's folder, to show as what it holds. */
  folder?: true;
}

export interface ViewerOptions {
  dock: ViewerDock;
  /** Its share of the width beside the pane, in percent, while docked there. */
  width: number;
  /** Long lines wrap rather than scroll sideways. */
  wrap: boolean;
  /** Markdown, SVG and HTML show as written rather than drawn. */
  source: boolean;
  /** The window is wide enough for the viewer to sit beside the pane: its dock may be switched. */
  dockable: boolean;
  connected: boolean;
  /** Where the host serves the document frame an HTML file's scripts run in; none on an older host. */
  docFrame?: string;
  /** The host streams videos and sounds to the player (`host.media`): the desktop app, the phone app. */
  media?: boolean;
  /** The node the file is on, when the view knows it: the host keeps a file of another computer's on the device. */
  node?: string;
}

/** A page made to be drawn (htmldoc.ts), or why it could not be read. */
type DrawnPage = Inlined & { failed?: string };

/**
 * An HTML file drawn in the document frame: the frame, the page made for it once it is, and
 * whether the frame said it is ready and has had it; the files the page reads, what it shows
 * that comes after it, sent once the page's script says it is ready (and held till then), and
 * how many are still to come; the host's streams of its videos and sounds, closed when it goes.
 */
interface DocFrame {
  frame: HTMLIFrameElement;
  page: Promise<DrawnPage>;
  drawn?: DrawnPage;
  sent: boolean;
  files: PageFiles;
  ready: boolean;
  out: { msg: unknown; transfer: Transferable[] }[];
  left: number;
  streams: string[];
  gone: boolean;
}

/** A video or a sound for its player: where the host streams it (its URL, and the stream's id), or its bytes read whole. */
interface Clip {
  key: string;
  url?: string;
  stream?: string;
  parts?: Uint8Array[];
}

/** A video or a sound playing in the document frame: the frame, the player page, and what the player gets once it is ready. */
interface MediaFrame {
  frame: HTMLIFrameElement;
  html: string;
  clip: Clip;
  type: string;
  audio: boolean;
}

/** The CSS Custom Highlight API, where the engine has it: search marks without touching the page. */
const highlights: HighlightRegistry | undefined = typeof CSS !== "undefined" && "highlights" in CSS ? CSS.highlights : undefined;

// --- colouring ---------------------------------------------------------------------------------

let tokenizing: Promise<typeof Tokenizer | undefined> | undefined;
const grammars = new Map<string, Promise<ShjLanguageData | undefined>>();
const loaded = new Map<string, ShjLanguageData | undefined>();

function loadTokenizer(): Promise<typeof Tokenizer | undefined> {
  tokenizing ??= import("./vendor/shj-tokenize.mjs").then(
    (m) => m.tokenizer,
    () => undefined,
  );
  return tokenizing;
}

/** A grammar by name, once: `grammarName` has made sure it is one vendored, so nothing else is ever imported. */
function loadGrammar(name: string): Promise<ShjLanguageData | undefined> {
  let g = grammars.get(name);
  if (!g) {
    g = import(`./vendor/shj/${name}.js`).then(
      (m: { default: ShjLanguageData }) => m.default,
      () => undefined,
    );
    g.then((data) => loaded.set(name, data));
    grammars.set(name, g);
  }
  return g;
}

/**
 * Each token of `src` in `language`, in order, to `onToken`: a grammar another reaches into (a
 * comment's TODO, a fence's language) is loaded as the tokenizer asks for it, and a region in
 * one there is none for comes as plain text. False when the tokenizer itself could not load.
 */
async function tokenize(src: string, language: string, onToken: (text: string, type?: ShjToken) => void): Promise<boolean> {
  const tokenizer = await loadTokenizer();
  if (!tokenizer) return false;
  const it = tokenizer(src, language, onToken);
  for (let r = it.next(); !r.done; ) {
    // A fence's info string may say more than the language: its first word names it.
    const name = grammarName(r.value.split(/[\s{,]/)[0] ?? "");
    r = it.next(name === undefined ? undefined : loaded.has(name) ? loaded.get(name) : await loadGrammar(name));
  }
  return true;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function button(className: string, text: string, title: string): HTMLButtonElement {
  const b = el("button", className, text);
  b.type = "button";
  b.dataset["action"] = className.split(" ")[0]!;
  b.title = title;
  b.setAttribute("aria-label", title);
  return b;
}

/** A file's lines as elements: numbered, each one's text in a span of its own, a chunk of them at a time. */
class LineBuilder {
  readonly code: HTMLElement;
  private chunk!: HTMLElement;
  private text!: HTMLElement;
  private n = 0;

  constructor(code: HTMLElement) {
    this.code = code;
    this.next();
  }

  /** Text on the line under way and the ones after it, a new line at each line ending; a token's in a span of its type's colour. */
  put(text: string, type?: string): void {
    const parts = text.split("\n");
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) this.next();
      const part = parts[i]!;
      if (part === "") continue;
      this.text.append(type ? el("span", `tk-${type}`, part) : part);
    }
  }

  /** The lines built, cut back to the file's own: its last line ending starts none. */
  finish(count: number): void {
    while (this.n > count) {
      this.chunk.lastElementChild?.remove();
      this.n--;
      if (this.chunk.childElementCount === 0 && this.n > 0) {
        this.chunk.remove();
        this.chunk = this.code.lastElementChild as HTMLElement;
      }
    }
    this.chunk.style.setProperty("--n", String(this.chunk.childElementCount));
    this.code.style.setProperty("--digits", String(Math.max(2, String(count).length)));
  }

  private next(): void {
    if (this.n % CHUNK_LINES === 0) {
      this.chunk = el("div", "fv-chunk");
      this.chunk.style.setProperty("--n", String(CHUNK_LINES));
      this.code.append(this.chunk);
    }
    this.n++;
    const line = el("div", "fv-line");
    line.dataset["n"] = String(this.n);
    this.text = el("span", "fv-text");
    line.append(this.text);
    this.chunk.append(line);
  }
}

// --- the viewer --------------------------------------------------------------------------------

export class FileViewer {
  /** The viewer: its head (the file, what it is, Preview | Source, Wrap, Refresh, the dock, Close), a note, and the file. */
  readonly el: HTMLElement;
  private note: HTMLElement;
  private body: HTMLElement;
  private rpc: HostRpc;
  private folder: (target: ViewerTarget) => boolean;
  private open: (target: ViewerTarget, rel: string, folder?: boolean) => void;
  /** A computer's folder shown, as what it holds; and the paths read through a computer found to be folders. */
  private listing?: FolderPick;
  private folders = new Set<string>();
  /** An HTML file drawn, and what the viewer says of how it is drawn. */
  private doc?: DocFrame;
  private drawNote?: string;
  private target?: ViewerTarget;
  private opts?: ViewerOptions;
  private file?: FileText;
  private lines: string[] = [];
  private error?: string;
  private loading = false;
  /** How much of a file read a piece at a time has come, while it comes. */
  private progress?: number;
  private generation = 0;
  /** What the body shows, and what it is being drawn as: the file, its version, and whether as drawn markdown. */
  private drawn?: Drawn;
  private painting?: Drawn;
  private paints = 0;
  /** Markdown opened at a line shows as written, until the user picks. */
  private sourceFor?: string;
  /** The line to go to once the file shows. */
  private pendingLine?: number;
  /** An image's size in pixels, once drawn. */
  private pixels?: { width: number; height: number };
  /** A video or a sound for its player, by the file's key; the frame it plays in; how long it runs, once the player knows. */
  private clip?: Clip;
  private media?: MediaFrame;
  /** The host's streams never reached the player here: media is read whole from now on. */
  private streamOff = false;
  private seconds?: number;
  /** A PDF drawn, and how many pages it has; a click on it waiting to see whether a second follows. */
  private pdf?: PdfView;
  private pages?: number;
  private fitTimer?: ReturnType<typeof setTimeout>;
  /** An image at its own size was just dragged: the click that ends the drag does not fit it again. */
  private dragged = false;
  /** The search bar, its field and its count; the matches of what shows, and the one gone to. */
  private findBar: HTMLElement;
  private findInput: HTMLInputElement;
  private findCount: HTMLElement;
  private findCase: HTMLButtonElement;
  private matches: Range[] = [];
  private current = -1;
  private findTimer?: ReturnType<typeof setTimeout>;

  /**
   * `folder` is told when a path it was asked to show turns out to be a folder, and says whether
   * it showed it elsewhere; if not, the viewer lists one read through a computer, and says any
   * other is one. `open` opens a file of the folder a drawn page links to, and a file or a folder
   * (`folder`) a folder shown holds.
   */
  constructor(rpc: HostRpc, folder: (target: ViewerTarget) => boolean, open: (target: ViewerTarget, rel: string, folder?: boolean) => void) {
    this.rpc = rpc;
    this.folder = folder;
    this.open = open;
    // The document frame's words, from that frame alone: that it is ready for the page, that the page is ready for what it shows, and a link clicked in it.
    window.addEventListener("message", (ev) => {
      const media = this.media;
      if (media?.frame.contentWindow && ev.source === media.frame.contentWindow) return this.fromPlayer(media, ev.data);
      const doc = this.doc;
      if (!doc?.frame.contentWindow || ev.source !== doc.frame.contentWindow) return;
      const data = ev.data as { cophylaDocReady?: unknown; cophylaPageReady?: unknown; cophylaLink?: unknown } | null;
      if (data?.cophylaDocReady === true) void this.sendDoc(doc);
      else if (data?.cophylaPageReady === true && doc.sent) this.pageReady(doc);
      else if (typeof data?.cophylaLink === "string") this.follow(data.cophylaLink);
    });
    this.el = el("aside", "viewer");
    this.el.hidden = true;
    // The divider on the viewer's left edge, while it sits beside the pane: view.ts drags it.
    const split = el("div", "viewer-split");
    split.setAttribute("role", "separator");
    split.setAttribute("aria-orientation", "vertical");
    split.setAttribute("aria-label", "The file's width beside the pane");
    split.setAttribute("aria-valuemin", "0");
    split.setAttribute("aria-valuemax", "100");
    split.title = "Drag to widen the file or the pane; double-click for the usual width";
    split.tabIndex = 0;
    const head = el("header", "viewer-head");
    const title = el("span", "viewer-title");
    title.append(el("span", "viewer-name"), el("span", "viewer-dir"));
    const modes = el("span", "viewer-modes");
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Show the file");
    for (const [mode, label, words] of [
      ["preview", "Preview", "Show the file drawn"],
      ["source", "Source", "Show the file as written"],
    ] as const) {
      const b = button("viewer-mode", label, words);
      b.dataset["mode"] = mode;
      modes.append(b);
    }
    const find = el("button", "viewer-find-open viewer-tool");
    find.type = "button";
    find.title = "Find in the file (Ctrl+F)";
    find.setAttribute("aria-label", "Find in the file");
    find.addEventListener("click", () => this.openFind());
    const tools = el("span", "viewer-tools");
    tools.append(
      modes,
      button("viewer-wrap", "Wrap", "Wrap long lines"),
      find,
      button("viewer-refresh viewer-tool", "", "Read the file again"),
      button("viewer-dock viewer-tool", "", "Dock beside the pane"),
      button("viewer-close viewer-tool", "", "Close the file (Esc)"),
    );
    head.append(el("span", "viewer-mark"), title, el("span", "viewer-meta"), tools);
    // The search: its field, which match of how many, Aa, the one before and after, and Close.
    this.findBar = el("div", "viewer-find");
    this.findBar.hidden = true;
    this.findBar.setAttribute("role", "search");
    this.findInput = el("input", "viewer-find-text");
    this.findInput.type = "text";
    this.findInput.placeholder = "Find";
    this.findInput.setAttribute("aria-label", "Find in the file");
    this.findInput.autocomplete = "off";
    this.findInput.spellcheck = false;
    this.findCount = el("span", "viewer-find-count");
    this.findCount.setAttribute("aria-live", "polite");
    this.findCase = this.findTool("viewer-find-case", "Aa", "Match case", () => {
      this.findCase.setAttribute("aria-pressed", this.findCase.getAttribute("aria-pressed") === "true" ? "false" : "true");
      this.runFind(true);
    });
    this.findCase.setAttribute("aria-pressed", "false");
    this.findBar.append(
      this.findInput,
      this.findCount,
      this.findCase,
      this.findTool("viewer-find-prev", "↑", "The match before (Shift+Enter)", () => this.step(-1)),
      this.findTool("viewer-find-next", "↓", "The match after (Enter)", () => this.step(1)),
      this.findTool("viewer-find-close", "✕", "Close the search (Esc)", () => this.closeFind()),
    );
    this.findInput.addEventListener("input", () => {
      clearTimeout(this.findTimer);
      this.findTimer = setTimeout(
        () => {
          this.findTimer = undefined;
          this.runFind(true);
        },
        this.lines.length > 20_000 ? 250 : 80,
      );
    });
    this.findInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        // Typed a moment ago: the search runs now, and shows its first match from here.
        if (this.findTimer !== undefined) {
          clearTimeout(this.findTimer);
          this.findTimer = undefined;
          this.runFind(true);
        } else {
          this.step(ev.shiftKey ? -1 : 1);
        }
      } else if (ev.key === "Escape") {
        // The search closes, not the file: the view's own Escape never hears it.
        ev.preventDefault();
        ev.stopPropagation();
        this.closeFind();
      }
    });
    this.note = el("p", "viewer-note");
    this.note.setAttribute("role", "status");
    this.body = el("div", "viewer-body");
    this.body.tabIndex = 0;
    this.el.append(split, head, this.findBar, this.note, this.body);
    this.body.addEventListener("copy", (ev) => this.copy(ev));
    // A video's keys, pressed while the viewer has the focus, go on to its player.
    this.body.addEventListener("keydown", (ev) => {
      const media = this.media;
      if (!media || ev.ctrlKey || ev.metaKey || ev.altKey || !(PLAYER_KEYS as readonly string[]).includes(ev.key)) return;
      ev.preventDefault();
      media.frame.contentWindow?.postMessage({ cophylaMediaKey: ev.key }, "*");
    });
    this.body.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === "a") {
        ev.preventDefault();
        const content = this.body.firstElementChild;
        if (content) getSelection()?.selectAllChildren(content);
      }
    });
    this.el.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === "f") {
        ev.preventDefault();
        this.openFind();
      } else if (ev.key === "F3" || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "g")) {
        if (this.findBar.hidden) return;
        ev.preventDefault();
        this.step(ev.shiftKey ? -1 : 1);
      }
    });
    // An image at its own size is dragged to look around it, as a map is: with the mouse or a pen
    // (a finger scrolls it already). A drag is no click, so it never fits the image again.
    this.body.addEventListener("pointerdown", (ev) => this.panStart(ev));
    // An image or a PDF fits the viewer; a click shows it at its own size, and back. On a PDF a
    // click on its words, or one that ends a selection, is for selecting; a click elsewhere on it
    // switches once no second click follows, since two select a word.
    this.body.addEventListener("click", (ev) => {
      const target = ev.target as Element | null;
      const link = target?.closest<HTMLElement>(".viewer-md a[data-href]");
      if (link) {
        // A drag that selected the link's words is no click on it.
        if (getSelection()?.isCollapsed ?? true) this.followMd(link.dataset["href"]!);
        return;
      }
      const box = target?.closest<HTMLElement>(".viewer-image");
      if (box) {
        if (this.dragged) {
          this.dragged = false;
          return;
        }
        this.toggleImage(box, ev);
        return;
      }
      clearTimeout(this.fitTimer);
      if (!target?.closest(".viewer-pdf") || target.closest(".textLayer span") || ev.detail > 1 || !(getSelection()?.isCollapsed ?? true)) return;
      this.fitTimer = setTimeout(() => this.pdf?.toggleFit(), PDF_CLICK_MS);
    });
    this.body.addEventListener("keydown", (ev) => {
      const link = (ev.target as Element | null)?.closest<HTMLElement>(".viewer-md a[data-href]");
      if (ev.key !== "Enter" || !link) return;
      ev.preventDefault();
      this.followMd(link.dataset["href"]!);
    });
  }

  private findTool(className: string, text: string, title: string, onClick: () => void): HTMLButtonElement {
    const b = el("button", className, text);
    b.type = "button";
    b.title = title;
    b.setAttribute("aria-label", title);
    b.addEventListener("click", onClick);
    return b;
  }

  /** The file shown, if one is. */
  get shown(): ViewerTarget | undefined {
    return this.el.hidden ? undefined : this.target;
  }

  /** Shows `target` in `parent`, reading it when it is another file or opened again; the options only redraw what they change. */
  show(target: ViewerTarget, parent: HTMLElement, opts: ViewerOptions): void {
    if (this.el.parentElement !== parent) {
      const top = this.body.scrollTop;
      const left = this.body.scrollLeft;
      parent.append(this.el);
      this.body.scrollTop = top;
      this.body.scrollLeft = left;
    }
    this.el.hidden = false;
    this.setWidth(opts.width);
    const was = this.target;
    this.target = target;
    this.opts = opts;
    const key = keyOf(target);
    if (!was || keyOf(was) !== key) {
      this.file = undefined;
      this.listing = undefined;
      this.lines = [];
      this.error = undefined;
      this.drawn = undefined;
      this.pixels = undefined;
      this.pages = undefined;
      this.dropClip();
      this.seconds = undefined;
      this.clearMatches();
      this.setBody();
      this.body.scrollTop = 0;
      this.sourceFor = target.line !== undefined ? key : undefined;
      this.pendingLine = target.line;
      void this.load(false);
    } else if (was.opened !== target.opened) {
      if (target.line !== undefined) {
        this.sourceFor = key;
        this.pendingLine = target.line;
      }
      void this.load(true);
    }
    this.update();
    void this.paint();
  }

  /** Its share of the width beside the pane, in percent: its divider moves it without a draw. */
  setWidth(width: number): void {
    const value = `${width}%`;
    if (this.el.style.getPropertyValue("--viewer-width") === value) return;
    this.el.style.setProperty("--viewer-width", value);
    this.el.querySelector(".viewer-split")!.setAttribute("aria-valuenow", String(Math.round(width)));
  }

  /** Puts the viewer away; what it read is let go. */
  hide(): void {
    if (this.el.hidden && !this.target) return;
    this.generation++;
    this.paints++;
    this.painting = undefined;
    this.target = undefined;
    this.file = undefined;
    this.listing = undefined;
    this.lines = [];
    this.drawn = undefined;
    this.pixels = undefined;
    this.pages = undefined;
    this.dropClip();
    this.seconds = undefined;
    clearTimeout(this.fitTimer);
    this.closeFind(false);
    this.setBody();
    this.el.hidden = true;
    this.el.remove();
  }

  /** Reads the file shown again: what changed is drawn where the user was; the same file is left as it is. */
  reload(): void {
    if (this.target && !this.el.hidden) void this.load(true);
  }

  /** Markdown shows as the user picked again, drawn or written, whatever line it opened at. */
  pick(): void {
    this.sourceFor = undefined;
  }

  focus(): void {
    this.body.focus({ preventScroll: true });
  }

  /** Whether the focus is in the viewer. */
  get focused(): boolean {
    return this.el.contains(document.activeElement);
  }

  private async load(again: boolean): Promise<void> {
    const target = this.target;
    if (!target) return;
    const generation = ++this.generation;
    this.loading = true;
    if (!again) this.update();
    try {
      // A computer's folder, asked for as one or found to be one, shows as what it holds.
      if ("node" in target.from && (target.folder || this.folders.has(keyOf(target)))) return await this.loadFolder(target, target.from.node, generation);
      // A video or a sound streams to its player from the host, or comes whole as its bytes; read again, only when it changed.
      const media = mediaKind(target.rel);
      if (media !== undefined) {
        const read = this.streams()
          ? await this.openStream(target, again, media.type)
          : await this.readMedia(target, again, (p) => {
              if (generation !== this.generation) return;
              this.progress = p;
              this.update();
            });
        if (generation !== this.generation) {
          if (read.clip?.stream) this.closeStream(read.clip.stream);
          return;
        }
        this.error = undefined;
        this.file = read.file;
        this.lines = [];
        if (read.clip) {
          this.dropClip();
          this.clip = read.clip;
        }
        this.loading = false;
        this.progress = undefined;
        this.update();
        await this.paint();
        return;
      }
      // An image comes whole, a piece at a time, to be drawn; an SVG comes as the text it is either way.
      const file = readsWhole(target.rel)
        ? await this.readWhole(target.from, target.rel, (p) => {
            if (generation !== this.generation) return;
            this.progress = p;
            this.update();
          })
        : await this.request(target.from, { path: target.rel, ...(imageKind(target.rel) !== undefined ? { image: true } : {}) });
      if (generation !== this.generation) return;
      this.error = undefined;
      this.file = file;
      this.lines = file.text !== undefined ? fileLines(file.text) : [];
    } catch (e) {
      if (generation !== this.generation) return;
      const code = e instanceof ViewRpcError ? e.code : undefined;
      const message = e instanceof Error ? e.message : String(e);
      if (code === "invalid" && / a folder$/.test(message) && this.folder(target)) {
        this.loading = false;
        return;
      }
      if (code === "invalid" && / a folder$/.test(message) && "node" in target.from && !this.folders.has(keyOf(target))) {
        this.folders.add(keyOf(target));
        return this.load(again);
      }
      // Read again, a file that went away says so; one read before stays as it was otherwise.
      if (!again || code === "not_found") {
        this.file = undefined;
        this.lines = [];
        this.drawn = undefined;
        this.clearMatches();
        this.setBody();
      }
      this.error = fileErrorWords(code, message);
    }
    this.loading = false;
    this.progress = undefined;
    this.update();
    await this.paint();
  }

  /** One ask of a file, through what the viewer reads it through: an agent's session, a bare terminal, or a computer, by the file's full path. */
  private request(from: ViewerSource, ask: Record<string, unknown>): Promise<FileText> {
    const read = this.readOf(from, "");
    return this.rpc.request<FileText>(read.method, { ...read.params, ...ask });
  }

  /** The read a file is asked for with, as the host's stream makes it too. */
  private readOf(from: ViewerSource, path: string): { method: "session.file" | "terminal.file"; params: Record<string, string> } {
    const at: Record<string, string> = path === "" ? {} : { path };
    if ("session" in from) return { method: "session.file", params: { id: from.session, ...at } };
    if ("terminal" in from) return { method: "terminal.file", params: { terminal: from.terminal, ...at } };
    return { method: "terminal.file", params: { node: from.node, ...at } };
  }

  /** Whether a video or a sound streams from the host here. */
  private streams(): boolean {
    return this.opts?.media === true && this.opts.docFrame !== undefined && !this.streamOff;
  }

  /**
   * A video or a sound opened where the host streams it: only its size and when it changed are
   * read here (a file that is not text says no more), and the player is given the host's URL;
   * read again, a file that has not changed keeps the stream it had.
   */
  private async openStream(target: ViewerTarget, again: boolean, type: string): Promise<{ file: FileText; clip?: Clip }> {
    const head = await this.request(target.from, { path: target.rel });
    const had = this.file;
    if (again && had && this.clip?.url !== undefined && this.clip.key === keyOf(target) && head.modified === had.modified && head.size === had.size) return { file: had };
    const name = target.rel.slice(target.rel.lastIndexOf("/") + 1) || target.rel;
    const node = this.opts?.node;
    const opened = await this.rpc.request<{ id: string; url: string }>("host.media", { op: "open", read: this.readOf(target.from, target.rel), size: head.size, modified: head.modified, mime: type, name, ...(node ? { node } : {}) });
    // the file shows as played whole: nothing of it is said to be missing
    const { text: _text, truncated: _cut, ...file } = head;
    return { file: { ...file, base64: "" }, clip: { key: keyOf(target), url: opened.url, stream: opened.id } };
  }

  /** The clip goes, and the host's stream with it. */
  private dropClip(): void {
    const stream = this.clip?.stream;
    this.clip = undefined;
    if (stream) this.closeStream(stream);
  }

  private closeStream(id: string): void {
    void this.rpc.request("host.media", { op: "close", id }).catch(() => undefined);
  }

  /** A computer's folder read and shown as what it holds, unless another file was asked for meanwhile; what goes wrong is the load's to say. */
  private async loadFolder(target: ViewerTarget, node: string, generation: number): Promise<void> {
    const listing = await this.rpc.request<FolderPick>("terminal.folders", { node, path: target.rel, files: true });
    if (generation !== this.generation) return;
    this.error = undefined;
    this.file = undefined;
    this.lines = [];
    this.drawn = undefined;
    this.clearMatches();
    this.listing = listing;
    this.drawFolder(target, listing);
    this.loading = false;
    this.progress = undefined;
    this.update();
  }

  /** What a folder holds: the folder above, its folders, then its files with their sizes; a press opens one in this viewer. */
  private drawFolder(target: ViewerTarget, listing: FolderPick): void {
    const list = el("nav", "viewer-list");
    list.setAttribute("aria-label", "What the folder holds");
    const row = (kind: "up" | "dir" | "file", name: string, path: string, size?: number) => {
      const b = el("button", "viewer-entry");
      b.type = "button";
      b.dataset["kind"] = kind;
      b.append(el("span", "viewer-entry-mark"), el("span", "viewer-entry-name", name));
      if (size !== undefined) b.append(el("span", "viewer-entry-size", fileSizeWords(size)));
      b.title = kind === "up" ? `Up to ${path}` : path;
      b.addEventListener("click", () => this.open(target, fullRel(path), kind !== "file"));
      list.append(b);
    };
    if (listing.parent !== undefined) row("up", "..", listing.parent);
    for (const f of listing.folders) row("dir", f.name, f.path);
    for (const f of listing.files ?? []) row("file", f.name, f.path, f.size);
    if (listing.folders.length === 0 && (listing.files ?? []).length === 0) list.append(el("p", "viewer-list-empty", listing.files ? "Nothing in this folder." : "No folders in this folder."));
    const top = this.body.scrollTop;
    this.setBody(list);
    this.body.scrollTop = top;
  }

  /**
   * A file's bytes, read a piece at a time (`whole`), as one answer holding all of its base64;
   * `progress` hears how much has come. An older node, which knows no pieces, answers the first
   * ask as it would have (`image` sends a small image whole), and that answer is the file. Read
   * again from the start should the file change between pieces.
   */
  async readWhole(from: ViewerSource, rel: string, progress?: (share: number) => void): Promise<FileText> {
    const read = await this.readPieces(from, rel, (b64) => b64, progress);
    return read.pieces ? { ...read.first, base64: read.pieces.join(""), at: 0 } : read.first;
  }

  /**
   * A file's pieces, each as `keep` makes it as it comes, after its first answer: none when that
   * answer is the file (an older node, one too big to send). Read again from the start should
   * the file change between pieces.
   */
  private async readPieces<T>(from: ViewerSource, rel: string, keep: (base64: string) => T, progress?: (share: number) => void, first?: FileText): Promise<{ first: FileText; pieces?: T[] }> {
    for (let attempt = 0; ; attempt++) {
      const head = attempt === 0 && first ? first : await this.request(from, { path: rel, whole: true, image: true });
      if (head.base64 === undefined || head.total === undefined) return { first: head };
      const pieces = [keep(head.base64)];
      let at = (head.at ?? 0) + pieceBytes(head.base64);
      let changed = false;
      while (at < head.total) {
        progress?.(at / head.total);
        const next = await this.request(from, { path: rel, whole: true, image: true, at });
        const got = next.base64 !== undefined ? pieceBytes(next.base64) : 0;
        if (got === 0 || next.modified !== head.modified || next.size !== head.size || next.total !== head.total) {
          changed = true;
          break;
        }
        pieces.push(keep(next.base64!));
        at += got;
      }
      if (!changed) return { first: { ...head, base64: undefined, at: 0 }, pieces };
      if (attempt >= WHOLE_RETRIES) throw new Error(`${rel} kept changing while it was read`);
    }
  }

  /**
   * A video's or a sound's bytes, each piece decoded as it comes, so no string of all its base64
   * is ever made; read again (`again`), one that has not changed since keeps the bytes it had.
   * The file it gives says it came whole (`base64` empty) when it did; `clip` is none when nothing
   * changed, or when it did not come whole (too big, an older node).
   */
  private async readMedia(target: ViewerTarget, again: boolean, progress: (share: number) => void): Promise<{ file: FileText; clip?: Clip }> {
    const first = await this.request(target.from, { path: target.rel, whole: true, image: true });
    const had = this.file;
    if (again && had && this.clip?.parts !== undefined && this.clip.key === keyOf(target) && first.modified === had.modified && first.size === had.size) return { file: had };
    const read = await this.readPieces(target.from, target.rel, (b64) => bytesOf(b64), progress, first);
    if (!read.pieces) return { file: read.first };
    return { file: { ...read.first, base64: "" }, clip: { key: keyOf(target), parts: read.pieces } };
  }

  /** The head and the note, from what is known: cheap, so every draw calls it. */
  private update(): void {
    const target = this.target;
    const opts = this.opts;
    if (!target || !opts) return;
    const slash = target.rel.lastIndexOf("/");
    // A drive's root, `C:/` or `/`, is its own name.
    const name = target.rel.slice(slash + 1) || target.rel;
    const dir = slash > 0 && slash < target.rel.length - 1 ? target.rel.slice(0, slash) : "";
    this.el.dataset["dock"] = opts.dock;
    const folder = this.listing !== undefined || target.folder === true;
    if (this.el.dataset["kind"] !== (folder ? "folder" : "file")) this.el.dataset["kind"] = folder ? "folder" : "file";
    this.el.setAttribute("aria-label", `${folder ? "Folder" : "File"} ${name}`);
    setText(this.el.querySelector(".viewer-name")!, name);
    setText(this.el.querySelector(".viewer-dir")!, dir);
    this.el.querySelector<HTMLElement>(".viewer-title")!.title = joinPath(target.root, target.rel);
    // A file drawn whole has no text to show, whatever an older node sent of it.
    const text = this.file?.text !== undefined && !readsWhole(target.rel);
    setText(this.el.querySelector(".viewer-meta")!, this.file ? viewerMeta(this.file, text ? this.lines.length : undefined, this.pixels, this.pages, this.seconds) : this.listing ? folderMeta(this.listing) : "");
    const drawable = previewable(target.rel) && text;
    const source = this.source();
    const modes = this.el.querySelector<HTMLElement>(".viewer-modes")!;
    modes.hidden = !drawable;
    for (const b of Array.from(modes.querySelectorAll<HTMLButtonElement>("button"))) b.setAttribute("aria-pressed", (b.dataset["mode"] === "source") === source ? "true" : "false");
    const wrap = this.el.querySelector<HTMLButtonElement>(".viewer-wrap")!;
    wrap.setAttribute("aria-pressed", opts.wrap ? "true" : "false");
    // Wrapping and searching are the text's: a drawing has none, an image has none.
    wrap.hidden = !text || (drawable && !source);
    const searchable = text && !(drawable && !source && fileLanguage(target.rel) !== "md");
    this.el.querySelector<HTMLButtonElement>(".viewer-find-open")!.hidden = !searchable;
    if (this.file !== undefined && !searchable && !this.findBar.hidden) this.closeFind(false);
    this.el.querySelector<HTMLButtonElement>(".viewer-refresh")!.disabled = !opts.connected || this.loading;
    const dock = this.el.querySelector<HTMLButtonElement>(".viewer-dock")!;
    dock.hidden = !opts.dockable;
    dock.dataset["dock"] = opts.dock;
    const dockWords = opts.dock === "over" ? "Dock beside the pane" : "Lay over the pane";
    if (dock.title !== dockWords) {
      dock.title = dockWords;
      dock.setAttribute("aria-label", dockWords);
    }
    const code = this.body.querySelector<HTMLElement>(".viewer-code");
    if (code && code.dataset["wrap"] !== (opts.wrap ? "1" : "0")) code.dataset["wrap"] = opts.wrap ? "1" : "0";
    const words = this.error ?? (this.file ? viewerNote(this.file) || (this.drawNote ?? "") : this.loading ? (this.progress !== undefined ? `Loading… ${Math.round(this.progress * 100)}%` : "Loading…") : "");
    setText(this.note, words);
    this.note.hidden = words === "";
    this.note.dataset["error"] = this.error !== undefined ? "1" : "0";
  }

  /** Markdown or an SVG shows as written: the user picked it, or it opened at a line. */
  private source(): boolean {
    const target = this.target;
    return (this.opts?.source ?? false) || (target !== undefined && this.sourceFor === keyOf(target));
  }

  /** The body, from the file read: drawn again only when the file, or how it shows, changed. */
  private async paint(): Promise<void> {
    const target = this.target;
    const file = this.file;
    if (!target || !file) return;
    const language = fileLanguage(target.rel);
    const want: Drawn = { key: keyOf(target), version: `${file.modified}:${file.size}:${file.text?.length ?? file.base64?.length ?? -1}`, preview: previewable(target.rel) && !this.source() };
    if (same(this.drawn, want)) return this.goToLine();
    if (same(this.painting, want)) return;
    this.painting = want;
    const paint = ++this.paints;
    if (file.text === undefined || readsWhole(target.rel)) {
      if (isPdf(target.rel) && file.base64 !== undefined) return this.paintPdf(want, paint, file.base64);
      const media = mediaKind(target.rel);
      if (media !== undefined) {
        this.painting = undefined;
        this.drawn = want;
        this.clearMatches();
        const clip = this.clip?.key === want.key ? this.clip : undefined;
        this.setBody(...(clip ? [this.player(target, clip, media)] : []));
        return;
      }
      this.painting = undefined;
      this.drawn = want;
      this.clearMatches();
      this.setBody(...(file.base64 !== undefined && file.mime !== undefined ? [this.image(`data:${file.mime};base64,${file.base64}`, target.rel)] : []));
      return;
    }
    const text = file.text.replace(/\r\n?/g, "\n");
    let content: HTMLElement;
    if (want.preview && isHtml(target.rel)) {
      content = this.page(target, file.truncated ? undefined : text);
    } else if (want.preview && language !== "md") {
      // An SVG drawn as an image: in an `img`, where nothing in it runs and it reaches nothing.
      content = this.image(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.text)}`, target.rel);
    } else if (want.preview) {
      content = el("div", "viewer-md");
      let images = 0;
      // its images read a few at a time: one on another computer comes over the network
      const lanes = new Lanes();
      renderText(content, text, true, { file: true, image: (href, alt, title) => (++images <= MD_IMAGES_MAX ? this.mdImage(target, href, alt, title, lanes) : undefined) });
      for (const code of Array.from(content.querySelectorAll<HTMLElement>("pre[data-lang] > code"))) {
        const lang = grammarName(code.parentElement!.dataset["lang"] ?? "");
        const src = code.textContent ?? "";
        if (lang === undefined || src.length > COLOUR_MAX) continue;
        const coloured = document.createDocumentFragment();
        if (await tokenize(src, lang, (t, type) => coloured.append(type ? el("span", `tk-${type}`, t) : t))) code.replaceChildren(coloured);
      }
    } else {
      content = el("div", "viewer-code");
      content.dataset["wrap"] = this.opts?.wrap ? "1" : "0";
      content.dataset["long"] = this.lines.some((l) => l.length > LAZY_LINE_MAX) ? "1" : "0";
      const lines = new LineBuilder(content);
      const coloured = language !== undefined && language !== "todo" && text.length <= COLOUR_MAX && (await tokenize(text, language, (t, type) => lines.put(t, type)));
      if (!coloured) lines.put(text);
      lines.finish(this.lines.length);
    }
    // A newer paint, another file or none since: this one is dropped.
    if (paint !== this.paints || !this.target || keyOf(this.target) !== want.key) return;
    this.painting = undefined;
    this.drawn = want;
    // Drawn again in place: the user's place is kept, a changed file's lines shifting under it as they would in an editor.
    const top = this.body.scrollTop;
    const left = this.body.scrollLeft;
    this.setBody(content);
    this.body.scrollTop = top;
    this.body.scrollLeft = left;
    this.goToLine();
    // A search open over what was drawn before looks again, at about the same match.
    if (this.findBar.hidden) this.clearMatches();
    else this.runFind(false);
  }

  /**
   * An image a drawn markdown file shows: one in the file's folder is read whole through what
   * the viewer reads the file through and drawn as data once it comes, its alt text standing in
   * should it not; one given as data is drawn as it is. One on the web is left its alt text
   * (undefined), since the frame has no network. Read in `lanes`, a few at a time, and not at
   * all once another file shows.
   */
  private mdImage(target: ViewerTarget, href: string, alt: string, title: string | null, lanes: Lanes): HTMLElement | undefined {
    const img = el("img", "md-img");
    img.alt = alt;
    img.decoding = "async";
    if (title) img.title = title;
    if (/^data:image\//i.test(href)) {
      img.src = href;
      return img;
    }
    const rel = resolveRel(target.rel, href);
    if (rel === undefined) return undefined;
    const key = keyOf(target);
    const instead = (why: string) => {
      const words = el("span", "md-image", alt || href);
      words.title = `${href}: ${why}`;
      img.replaceWith(words);
    };
    img.dataset["loading"] = "1";
    img.addEventListener("load", () => delete img.dataset["loading"], { once: true });
    img.addEventListener("error", () => instead("it cannot be drawn"), { once: true });
    const shown = () => this.target !== undefined && keyOf(this.target) === key;
    lanes.run(() => (shown() ? this.readWhole(target.from, rel) : Promise.resolve(undefined))).then(
      (file) => {
        if (!file || !shown()) return;
        if (file.base64 !== undefined) img.src = `data:${file.mime ?? "application/octet-stream"};base64,${file.base64}`;
        else if (file.text !== undefined && imageKind(rel) === "SVG") img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.text)}`;
        else instead(viewerNote(file) || "not an image this viewer draws");
      },
      (e: unknown) => instead(e instanceof ViewRpcError ? fileErrorWords(e.code, e.message) : e instanceof Error ? e.message : String(e)),
    );
    return img;
  }

  /** What the body shows, in place of what it showed: a PDF drawn before lets its pages and its document go, and a page its frame. */
  private setBody(...nodes: Node[]): void {
    if (this.pdf && !nodes.includes(this.pdf.el)) {
      this.pdf.destroy();
      this.pdf = undefined;
    }
    const doc = this.doc;
    if (doc && !nodes.some((n) => n.contains(doc.frame))) {
      this.doc = undefined;
      this.drawNote = undefined;
      this.dropPage(doc);
    }
    const media = this.media;
    if (media && !nodes.some((n) => n.contains(media.frame))) {
      this.media = undefined;
      this.drawNote = undefined;
    }
    this.body.replaceChildren(...nodes);
  }

  /**
   * An HTML file drawn as a page: in the document frame the host serves, its scripts running,
   * once the frame says it is ready and the page is made (`source` is its text, or undefined
   * when only part of it came, and it is read whole), what it shows coming after it as it is
   * read (loadPage); on a host that serves none, made whole, in a frame sandboxed to nothing,
   * its scripts off, saying so.
   */
  private page(target: ViewerTarget, source: string | undefined): HTMLElement {
    const box = el("div", "viewer-html");
    const frame = el("iframe");
    frame.title = target.rel.slice(target.rel.lastIndexOf("/") + 1);
    box.append(frame);
    const files = new PageFiles((rel) => this.asset(target.from, rel));
    const docFrame = this.opts?.docFrame;
    const page = (source !== undefined ? Promise.resolve(source) : this.asset(target.from, target.rel).then((a) => (a === undefined ? "" : "text" in a ? a.text : new TextDecoder().decode(bytesOf(a.base64)))))
      .then((html): Promise<DrawnPage> => inlineDocument(html, target.rel, files, docFrame !== undefined))
      .catch((e: unknown): DrawnPage => ({ html: "", missing: [], capped: false, loads: [], failed: e instanceof ViewRpcError ? fileErrorWords(e.code, e.message) : e instanceof Error ? e.message : String(e) }));
    if (docFrame) {
      frame.setAttribute("sandbox", "allow-scripts");
      const doc: DocFrame = { frame, page, sent: false, files, ready: false, out: [], left: 0, streams: [], gone: false };
      this.doc = doc;
      void page.then((p) => {
        doc.drawn = p;
        return this.loadPage(doc, target, p.loads);
      });
      frame.src = docFrame;
    } else {
      frame.setAttribute("sandbox", "");
      void page.then((p) => {
        // Another file, or the page as written, shows by now: this one is dropped.
        if (!frame.isConnected) return;
        frame.srcdoc = p.html;
        this.noteDrawn(p, "This app runs no page's scripts: update it to run them. The page shows without them.");
      });
    }
    return box;
  }

  /**
   * A video's or a sound's player, in the document frame the host serves: the frame is given the
   * player page each time it says it is ready (a frame moved to another place loads again), and
   * the player the host's URL or the bytes once it asks. A host that serves no frame plays none,
   * and says so.
   */
  private player(target: ViewerTarget, clip: Clip, media: { type: string; audio: boolean }): HTMLElement {
    const box = el("div", media.audio ? "viewer-html viewer-video viewer-audio" : "viewer-html viewer-video");
    const docFrame = this.opts?.docFrame;
    if (!docFrame) {
      this.drawNote = media.audio ? "This app plays no audio files: update it to play them here." : "This app plays no videos: update it to play them here.";
      this.update();
      return box;
    }
    const frame = el("iframe");
    const name = target.rel.slice(target.rel.lastIndexOf("/") + 1);
    frame.title = name;
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("allow", "fullscreen; autoplay");
    frame.allowFullscreen = true;
    box.append(frame);
    this.media = { frame, html: playerPage(name, media.audio), clip, type: media.type, audio: media.audio };
    frame.src = docFrame;
    return box;
  }

  /** What the player says: that it is ready for its page or for the video, how big and how long the video is, or that it cannot play it; Escape pressed in it closes the viewer. */
  private fromPlayer(media: MediaFrame, data: unknown): void {
    const d = data as { cophylaDocReady?: unknown; cophylaMediaReady?: unknown; cophylaMediaInfo?: { width?: unknown; height?: unknown; duration?: unknown; error?: unknown }; cophylaMediaKey?: unknown } | null;
    const win = media.frame.contentWindow;
    if (!d || !win) return;
    if (d.cophylaDocReady === true) win.postMessage({ cophylaDoc: media.html }, "*");
    else if (d.cophylaMediaReady === true) win.postMessage({ cophylaMedia: media.clip.url !== undefined ? { url: media.clip.url } : { parts: media.clip.parts, type: media.type } }, "*");
    else if (d.cophylaMediaInfo) {
      const info = d.cophylaMediaInfo;
      if (typeof info.error === "string" && media.clip.stream !== undefined) return void this.streamFailed(media, info.error.slice(0, 300));
      if (typeof info.error === "string") this.drawNote = info.error.slice(0, 300);
      if (typeof info.width === "number" && typeof info.height === "number" && info.width > 0) this.pixels = { width: info.width, height: info.height };
      if (typeof info.duration === "number" && Number.isFinite(info.duration)) this.seconds = info.duration;
      this.update();
    } else if (d.cophylaMediaKey === "Escape") this.el.querySelector<HTMLButtonElement>('[data-action="viewer-close"]')?.click();
  }

  /**
   * The player found nothing to play at the host's URL: where the host answered none of its
   * requests, the engine never reached it, and the file is read whole from now on; else the
   * piece the host could not read says why, or the player does.
   */
  private async streamFailed(media: MediaFrame, words: string): Promise<void> {
    const id = media.clip.stream!;
    const stats = await this.rpc.request<{ requests?: number; error?: string }>("host.media", { op: "stats", id }).catch(() => undefined);
    if (this.media !== media) return;
    if (stats?.requests === 0 && !this.streamOff) {
      this.streamOff = true;
      this.dropClip();
      this.file = undefined;
      this.drawn = undefined;
      this.setBody();
      void this.load(false);
      return;
    }
    this.drawNote = stats?.error ? `This ${media.audio ? "audio file" : "video"} could not be read from its computer: ${stats.error}.`.slice(0, 300) : words;
    this.update();
  }

  /** The page, into the document frame that said it is ready, once. */
  private async sendDoc(doc: DocFrame): Promise<void> {
    if (doc.sent) return;
    doc.sent = true;
    const p = await doc.page;
    if (this.doc !== doc) return;
    doc.drawn ??= p;
    doc.frame.contentWindow?.postMessage({ cophylaDoc: p.html }, "*");
    this.pageNote(doc);
  }

  /**
   * What a page shows from its folder, each file sent to it as it comes: a video or a sound the
   * host streams as the host's URL, first, since opening a stream reads next to nothing; the rest
   * read whole (a video too, where the host streams none), a few at a time, in the page's order.
   */
  private async loadPage(doc: DocFrame, target: ViewerTarget, loads: PageLoad[]): Promise<void> {
    if (loads.length === 0 || doc.gone) return;
    doc.left = loads.length;
    this.pageNote(doc);
    const order = this.streams() ? [...loads.filter((l) => l.media), ...loads.filter((l) => !l.media)] : loads;
    await Promise.all(
      order.map(async (load) => {
        const asset = await this.pageAsset(doc, target.from, load).catch(() => undefined);
        if (doc.gone) return;
        if (asset) this.post(doc, asset.msg, asset.transfer);
        doc.left--;
        this.pageNote(doc);
      }),
    );
  }

  /** One file a page shows, as sent to it; none when it cannot be had, which the page's files say. */
  private async pageAsset(doc: DocFrame, from: ViewerSource, load: PageLoad): Promise<{ msg: unknown; transfer: Transferable[] } | undefined> {
    const media = load.media ? mediaKind(load.rel) : undefined;
    if (media && this.streams()) {
      const url = await doc.files.lanes.run(() => (doc.gone ? Promise.resolve(undefined) : this.pageStream(doc, from, load.rel, media.type))).catch(() => undefined);
      if (url !== undefined) return { msg: { cophylaAsset: { id: load.id, url } }, transfer: [] };
      if (doc.gone) return undefined;
    }
    const asset = await doc.files.get(load.rel);
    if (!asset || doc.gone) return undefined;
    const { bytes, type } = assetBytes(asset, load.rel);
    return { msg: { cophylaAsset: { id: load.id, bytes, type } }, transfer: [bytes.buffer] };
  }

  /** A video or a sound a page shows, opened as a stream of the host's: its URL, the stream kept to be closed with the page. */
  private async pageStream(doc: DocFrame, from: ViewerSource, rel: string, type: string): Promise<string | undefined> {
    const head = await this.request(from, { path: rel });
    if (doc.gone) return undefined;
    const name = rel.slice(rel.lastIndexOf("/") + 1) || rel;
    const node = this.opts?.node;
    const opened = await this.rpc.request<{ id: string; url: string }>("host.media", { op: "open", read: this.readOf(from, rel), size: head.size, modified: head.modified, mime: type, name, ...(node ? { node } : {}) });
    if (doc.gone) {
      this.closeStream(opened.id);
      return undefined;
    }
    doc.streams.push(opened.id);
    return opened.url;
  }

  /** To the page's script once it said it is ready, held till then. */
  private post(doc: DocFrame, msg: unknown, transfer: Transferable[]): void {
    if (!doc.ready) {
      doc.out.push({ msg, transfer });
      return;
    }
    doc.frame.contentWindow?.postMessage(msg, "*", transfer);
  }

  /** The page's script is ready: what came for it before goes now. */
  private pageReady(doc: DocFrame): void {
    if (doc.ready) return;
    doc.ready = true;
    for (const o of doc.out.splice(0)) this.post(doc, o.msg, o.transfer);
  }

  /** The page went: what it held is let go, and the host's streams of its videos closed. */
  private dropPage(doc: DocFrame): void {
    doc.gone = true;
    doc.out = [];
    for (const id of doc.streams.splice(0)) this.closeStream(id);
  }

  /** What the viewer says of a page drawn: how much of what it shows is still coming, then what could not be put in. */
  private pageNote(doc: DocFrame): void {
    const p = doc.drawn;
    if (this.doc !== doc || !p) return;
    if (doc.left > 0 && p.failed === undefined) {
      const total = p.loads.length;
      this.drawNote = `Loading what the page shows… ${total - doc.left} of ${total}`;
      this.update();
      return;
    }
    this.noteDrawn({ ...p, missing: [...doc.files.missing], capped: doc.files.capped });
  }

  /** What the viewer says of a page drawn: what it could not put in, and why its scripts are off. */
  private noteDrawn(p: DrawnPage, why?: string): void {
    const words = [p.failed !== undefined ? `This page could not be read whole: ${p.failed}` : undefined, why, p.missing.length > 0 ? `Not found beside it: ${p.missing.slice(0, 3).join(", ")}${p.missing.length > 3 ? ` and ${p.missing.length - 3} more` : ""}.` : undefined, p.capped ? "It loads more than the viewer puts in a page; the rest is left out." : undefined].filter(Boolean).join(" ");
    this.drawNote = words === "" ? undefined : words;
    this.update();
  }

  /** A file a page loads, read whole through what the viewer reads it through: its bytes, or an older node's text; nothing when it cannot be read. */
  private async asset(from: ViewerSource, rel: string): Promise<Asset | undefined> {
    const f = await this.readWhole(from, rel);
    if (f.base64 !== undefined) return { base64: f.base64, mime: f.mime ?? "application/octet-stream" };
    if (f.text !== undefined && !f.truncated) return { text: f.text };
    return undefined;
  }

  /** A link clicked in a drawn page: a web page to the user's browser, a file of the folder to the viewer. */
  private follow(href: string): void {
    const target = this.target;
    if (!target) return;
    if (/^https?:\/\//i.test(href)) {
      this.rpc.request("host.openLink", { url: href }).catch((e: unknown) => console.warn(`the link did not open: ${e instanceof Error ? e.message : String(e)}`));
      return;
    }
    const rel = resolveRel(target.rel, href);
    if (rel !== undefined) this.open(target, rel);
  }

  /** A link clicked in a drawn markdown file: one to a heading of its own scrolled to, its top for a bare `#`, the rest followed as a drawn page's are. */
  private followMd(href: string): void {
    if (!href.startsWith("#")) return this.follow(href);
    let want = href.slice(1);
    try {
      want = decodeURIComponent(want);
    } catch {
      // Left as written.
    }
    if (want === "") {
      this.body.scrollTop = 0;
      return;
    }
    const headings = Array.from(this.body.querySelectorAll<HTMLElement>(".viewer-md :is(h1, h2, h3, h4, h5, h6)"));
    const heading = headings[headingAnchors(headings.map((h) => h.textContent ?? "")).indexOf(want.toLowerCase())];
    if (!heading) return;
    this.body.scrollTop += heading.getBoundingClientRect().top - this.body.getBoundingClientRect().top - HEADING_GAP;
  }

  /** A PDF opened by pdf.js and its pages laid out in the body, the place kept when it is drawn again; why not, when it cannot be. */
  private async paintPdf(want: Drawn, paint: number, base64: string): Promise<void> {
    let view: PdfView | undefined;
    let why: string | undefined;
    try {
      view = await PdfView.open(bytesOf(base64));
    } catch (e) {
      why = e instanceof PdfError ? e.message : `This PDF cannot be drawn: ${e instanceof Error ? e.message : String(e)}`;
    }
    // A newer paint, another file or none since: this one is dropped.
    if (paint !== this.paints || !this.target || keyOf(this.target) !== want.key) {
      view?.destroy();
      return;
    }
    this.painting = undefined;
    this.drawn = want;
    this.clearMatches();
    const top = this.body.scrollTop;
    this.setBody(...(view ? [view.el] : []));
    this.pdf = view;
    this.pages = view?.pages;
    if (why !== undefined) this.error = why;
    view?.attach(this.body);
    this.body.scrollTop = top;
    this.update();
  }

  /** An image, fitted to the viewer until clicked, on a checkerboard its transparent parts show; its size in pixels goes in the head once it is drawn. */
  private image(src: string, rel: string): HTMLElement {
    const box = el("div", "viewer-image");
    box.dataset["fit"] = "1";
    box.title = IMAGE_FIT_TITLE;
    const img = el("img");
    img.alt = rel.slice(rel.lastIndexOf("/") + 1);
    img.decoding = "async";
    // dragged to look around, never picked up as a file
    img.draggable = false;
    img.addEventListener("load", () => {
      this.pixels = { width: img.naturalWidth, height: img.naturalHeight };
      this.update();
    });
    img.addEventListener("error", () => {
      this.error = "This image cannot be drawn: it may be damaged, or of a kind this app does not read.";
      this.update();
    });
    img.src = src;
    box.append(img);
    return box;
  }

  /**
   * An image between fitted and its own size. Going to its own size keeps the point clicked
   * under the pointer, so a click on a corner shows that corner, and a click beside the image
   * shows its middle in the viewer's; back to fitted, from the top.
   */
  private toggleImage(box: HTMLElement, ev: MouseEvent): void {
    const img = box.querySelector("img");
    if (box.dataset["fit"] === "0" || !img) {
      box.dataset["fit"] = "1";
      box.title = IMAGE_FIT_TITLE;
      this.body.scrollTo(0, 0);
      return;
    }
    const was = img.getBoundingClientRect();
    const view = this.body.getBoundingClientRect();
    // on each axis: the share of the image clicked, and where it is to stay
    const axis = (p: number, start: number, size: number, viewStart: number, viewSize: number): { share: number; at: number } =>
      size > 0 && p >= start && p <= start + size ? { share: (p - start) / size, at: p } : { share: 0.5, at: viewStart + viewSize / 2 };
    const x = axis(ev.clientX, was.left, was.width, view.left, view.width);
    const y = axis(ev.clientY, was.top, was.height, view.top, view.height);
    box.dataset["fit"] = "0";
    box.title = IMAGE_OWN_TITLE;
    const now = img.getBoundingClientRect();
    this.body.scrollLeft += now.left + x.share * now.width - x.at;
    this.body.scrollTop += now.top + y.share * now.height - y.at;
  }

  /** A press on an image at its own size: dragging it scrolls the viewer, once it has moved past a slip of the hand. */
  private panStart(ev: PointerEvent): void {
    const box = (ev.target as Element | null)?.closest<HTMLElement>(".viewer-image");
    this.dragged = false;
    if (!box || box.dataset["fit"] !== "0" || ev.pointerType === "touch" || ev.button !== 0) return;
    ev.preventDefault();
    const body = this.body;
    const from = { x: ev.clientX, y: ev.clientY, left: body.scrollLeft, top: body.scrollTop };
    let moving = false;
    box.setPointerCapture(ev.pointerId);
    const move = (e: PointerEvent): void => {
      // a release never told (let go outside the window): the drag is over
      if (e.buttons === 0) {
        end();
        return;
      }
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      if (!moving) {
        if (Math.hypot(dx, dy) < PAN_SLOP_PX) return;
        moving = true;
        box.dataset["dragging"] = "1";
      }
      body.scrollLeft = from.left - dx;
      body.scrollTop = from.top - dy;
    };
    const end = (): void => {
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerup", end);
      box.removeEventListener("pointercancel", end);
      box.removeEventListener("lostpointercapture", end);
      delete box.dataset["dragging"];
      if (moving) this.dragged = true;
    };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", end);
    box.addEventListener("pointercancel", end);
    box.addEventListener("lostpointercapture", end);
  }

  // --- search ------------------------------------------------------------------------------------

  /** Opens the search, or goes back to its field, with what it holds selected so typing replaces it. */
  openFind(): void {
    if (this.el.querySelector<HTMLElement>(".viewer-find-open")!.hidden) return;
    const was = this.findBar.hidden;
    this.findBar.hidden = false;
    this.findInput.focus();
    this.findInput.select();
    if (was && this.findInput.value !== "") this.runFind(true);
  }

  /** Closes the search, its marks going; the focus goes back to the file when it was in the search. */
  closeFind(refocus = true): void {
    if (this.findBar.hidden) return;
    const inside = this.findBar.contains(document.activeElement);
    this.findBar.hidden = true;
    clearTimeout(this.findTimer);
    this.findTimer = undefined;
    this.clearMatches();
    setText(this.findCount, "");
    if (refocus && inside) this.focus();
  }

  private clearMatches(): void {
    this.matches = [];
    this.current = -1;
    highlights?.delete("fv-match");
    highlights?.delete("fv-current");
  }

  /**
   * Finds what the field holds in what shows: in code by the file's own lines, each match
   * mapped to where its characters are drawn; in drawn markdown within each run of text. From
   * the view (`fromView`) the match gone to is the first at or under the top of what shows;
   * otherwise it stays about where it was.
   */
  private runFind(fromView: boolean): void {
    const query = this.findInput.value;
    const was = this.current;
    this.clearMatches();
    const content = this.body.firstElementChild;
    if (query === "" || !content) {
      setText(this.findCount, findWords(query, 0, 0));
      return;
    }
    const matchCase = this.findCase.getAttribute("aria-pressed") === "true";
    if (content.classList.contains("viewer-code")) {
      const texts = content.querySelectorAll<HTMLElement>(".fv-text");
      for (const m of findInLines(this.lines, query, matchCase)) {
        const r = texts[m.line] ? rangeIn(texts[m.line]!, m.start, m.end) : undefined;
        if (r) this.matches.push(r);
      }
    } else {
      const re = findPattern(query, matchCase);
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode() as Text | null; n && this.matches.length < FIND_MAX; n = walker.nextNode() as Text | null) {
        re.lastIndex = 0;
        for (let m = re.exec(n.data); m && this.matches.length < FIND_MAX; m = re.exec(n.data)) {
          const r = document.createRange();
          r.setStart(n, m.index);
          r.setEnd(n, m.index + m[0].length);
          this.matches.push(r);
        }
      }
    }
    if (this.matches.length === 0) {
      setText(this.findCount, findWords(query, 0, 0));
      return;
    }
    highlights?.set("fv-match", new Highlight(...this.matches));
    this.current = fromView ? this.firstInView() : Math.min(Math.max(was, 0), this.matches.length - 1);
    this.showMatch();
  }

  /** The first match at or under the top of what shows, or the first of all when none is. */
  private firstInView(): number {
    const top = this.body.getBoundingClientRect().top;
    const i = this.matches.findIndex((r) => lineOf(r).getBoundingClientRect().bottom > top);
    return i === -1 ? 0 : i;
  }

  /** The next match, or the one before, round from the last to the first. */
  private step(by: 1 | -1): void {
    if (this.matches.length === 0) {
      if (this.findInput.value !== "") this.runFind(true);
      return;
    }
    this.current = (this.current + by + this.matches.length) % this.matches.length;
    this.showMatch();
  }

  /** The match gone to: marked apart from the rest, and brought into view mid-height, and sideways when it is off the side. */
  private showMatch(): void {
    const r = this.matches[this.current];
    if (!r) return;
    setText(this.findCount, findWords(this.findInput.value, this.matches.length, this.current));
    if (highlights) highlights.set("fv-current", new Highlight(r));
    const box = this.body.getBoundingClientRect();
    const line = lineOf(r).getBoundingClientRect();
    if (line.top < box.top + 24 || line.bottom > box.bottom - 24) this.body.scrollTop += line.top - box.top - (box.height - line.height) / 2;
    const at = r.getBoundingClientRect();
    const gutter = this.body.querySelector(".fv-line")?.getBoundingClientRect().left ?? box.left;
    if (at.left < gutter + 48 || at.right > box.right - 24) this.body.scrollLeft += at.left - box.left - box.width / 3;
    // Where the engine has no highlights, the match is shown as a selection instead.
    if (!highlights && !this.findBar.contains(document.activeElement)) {
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
  }

  /** The line a chip or a link opened the file at, once it shows: scrolled to the middle and marked a moment. */
  private goToLine(): void {
    const n = this.pendingLine;
    if (n === undefined) return;
    const line = this.body.querySelector<HTMLElement>(`.fv-line[data-n="${Math.max(1, Math.min(n, this.lines.length))}"]`);
    if (!line) return;
    this.pendingLine = undefined;
    const box = this.body.getBoundingClientRect();
    const at = line.getBoundingClientRect();
    this.body.scrollTop += at.top - box.top - (box.height - at.height) / 2;
    line.dataset["flash"] = "1";
    setTimeout(() => delete line.dataset["flash"], FLASH_MS);
  }

  /** A copy of lines selected takes the file's own text between the selection's ends, blank lines, tabs and all. */
  private copy(ev: ClipboardEvent): void {
    const code = this.body.querySelector<HTMLElement>(".viewer-code");
    const sel = getSelection();
    if (!code || !sel || sel.rangeCount === 0 || sel.isCollapsed || !ev.clipboardData) return;
    const range = sel.getRangeAt(0);
    if (!range.intersectsNode(code)) return;
    const text = linesBetween(this.lines, this.point(code, range.startContainer, range.startOffset), this.point(code, range.endContainer, range.endOffset));
    ev.clipboardData.setData("text/plain", text);
    ev.preventDefault();
  }

  /** Where a selection's end falls in the file: a line's index and a column in its text. */
  private point(code: HTMLElement, node: Node, offset: number): [number, number] {
    const last = Math.max(0, this.lines.length - 1);
    const end: [number, number] = [last, this.lines[last]?.length ?? 0];
    if (!code.contains(node)) return code.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING ? [0, 0] : end;
    const owner = node instanceof Element ? node : node.parentElement;
    const line = owner?.closest<HTMLElement>(".fv-line");
    if (line && code.contains(line)) {
      const index = Number(line.dataset["n"]) - 1;
      const text = line.querySelector(".fv-text");
      if (!text || !text.contains(node)) return node === line && offset === 0 ? [index, 0] : [index, this.lines[index]?.length ?? 0];
      const r = document.createRange();
      r.setStart(text, 0);
      r.setEnd(node, offset);
      return [index, r.toString().length];
    }
    // Between lines or chunks: the next line's start, or past the last one.
    const after = node.childNodes[offset];
    const next = after instanceof Element ? (after.matches(".fv-line") ? after : after.querySelector(".fv-line")) : null;
    if (next instanceof HTMLElement) return [Number(next.dataset["n"]) - 1, 0];
    const lines = node instanceof Element ? node.querySelectorAll<HTMLElement>(".fv-line") : undefined;
    const before = lines?.[lines.length - 1];
    if (before) {
      const index = Number(before.dataset["n"]) - 1;
      return [index, this.lines[index]?.length ?? 0];
    }
    return end;
  }
}

interface Drawn {
  key: string;
  version: string;
  preview: boolean;
}

function same(a: Drawn | undefined, b: Drawn): boolean {
  return a !== undefined && a.key === b.key && a.version === b.version && a.preview === b.preview;
}

/** How many bytes a piece's base64 holds. */
function pieceBytes(base64: string): number {
  return (base64.length / 4) * 3 - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
}

function keyOf(t: ViewerTarget): string {
  return `${"session" in t.from ? t.from.session : "terminal" in t.from ? `terminal:${t.from.terminal}` : `node:${t.from.node}`}\n${t.rel}`;
}

/** Markdown, SVG and HTML can be drawn, or shown as written. */
function previewable(rel: string): boolean {
  return fileLanguage(rel) === "md" || imageKind(rel) === "SVG" || isHtml(rel);
}

/** A range over characters `start` to `end` of an element's text, however its text is split into nodes. */
function rangeIn(el: Element, start: number, end: number): Range | undefined {
  const r = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let at = 0;
  let started = false;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const len = n.data.length;
    if (!started && start < at + len) {
      r.setStart(n, start - at);
      started = true;
    }
    if (started && end <= at + len) {
      r.setEnd(n, end - at);
      return r;
    }
    at += len;
  }
  return undefined;
}

/** The element a range's line is drawn in: a file's line, or the run of drawn markdown it is in. */
function lineOf(r: Range): Element {
  const node = r.startContainer;
  const owner = node instanceof Element ? node : node.parentElement!;
  return owner.closest(".fv-line") ?? owner;
}
