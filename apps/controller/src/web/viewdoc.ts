// A view's files made into one document for the view frame (viewframe.ts), which has only
// blobs to load them from. A blob's address is known once it is made, inside the frame, and
// resolves nothing relative to itself, so what names another file is rewritten here:
//
// - A module's static imports name `view:/<path>`, which the document's import map sends to the
//   blob, so modules may import each other in circles as they do anywhere else.
// - `import()` becomes a call to the document's own, which resolves the path when it runs (it
//   may be computed) and asks the host for a module that has not come yet.
// - `import.meta.url` is the module's `view:/` address, so `new URL("x.png", import.meta.url)`
//   names a file the document knows.
// - In the entry page and in CSS, a path is left as `<key>:<path>;` for the frame to fill in.
//
// Only what the page needs to start goes in with it: the files its markup names and whatever
// those import statically. The rest (the PDF reader, the terminal, the highlighters) goes when
// the view asks, with what it imports in turn. The import map is fixed once the document is
// written, so modules that come late name each other by blob and must come in order: a circle
// among modules that are all late is refused, by name.
//
// Pure but for `read`, which is where the files come from.

import { parse } from "es-module-lexer/minimal/js";
import type { FrameFile } from "./viewframe.ts";
import { IMPORT_FN, viewDocCsp, viewRuntime, VIEW_SCHEME } from "./viewframe.ts";

/** Reads a view's files, several at once; rejects when one is not there. */
export type ReadFiles = (paths: string[]) => Promise<FrameFile[]>;

export interface ViewDocDeps {
  /** Every path the view has: what is not here is left as the view wrote it. */
  has: (path: string) => boolean;
  read: ReadFiles;
  /** The hosted page's origin, for the document's policy. */
  origin: string;
  /** Hex, fresh for each document: the key paths are marked with, and the nonce of the host's scripts. */
  random?: () => string;
}

const SCRIPT_MIME = /^(?:text|application)\/javascript$/;

const freshHex = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * A relative reference in `from` as a path of the view's; undefined for anything else: another
 * scheme, an absolute path, one that climbs out, and, unless `bare`, a name with no `./`.
 */
export function resolvePath(ref: string, from: string, bare = false): string | undefined {
  const clean = ref.trim().replace(/[?#].*$/s, "");
  if (clean === "" || clean.startsWith("/") || clean.startsWith("\\") || /^[a-z][a-z0-9+.-]*:/i.test(clean)) return undefined;
  if (!bare && !/^\.{1,2}\//.test(clean)) return undefined;
  let text: string;
  try {
    text = decodeURIComponent(clean);
  } catch {
    return undefined;
  }
  const parts = from.split("/").slice(0, -1);
  for (const seg of text.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg !== "..") parts.push(seg);
    else if (parts.pop() === undefined) return undefined;
  }
  return parts.join("/");
}

interface Edit {
  at: number;
  end: number;
  text: string;
}

function applyEdits(source: string, edits: Edit[]): string {
  let out = "";
  let i = 0;
  for (const e of [...edits].sort((a, b) => a.at - b.at || a.end - b.end)) {
    out += source.slice(i, e.at) + e.text;
    i = e.end;
  }
  return out + source.slice(i);
}

const viewUrl = (path: string): string => VIEW_SCHEME + path.split("/").map(encodeURIComponent).join("/");

/** A module's static imports, as paths of the view's, in order and once each. */
export function staticImports(source: string, path: string, has: (path: string) => boolean): string[] {
  const out = new Set<string>();
  for (const i of parse(source, path)[0]) {
    if (i.d !== -1 || i.n === undefined) continue;
    const to = resolvePath(i.n, path);
    if (to !== undefined && has(to)) out.add(to);
  }
  return [...out];
}

/** A module with its references rewritten; `name` says how it names a static import, or nothing to leave it. */
export function rewriteModule(source: string, path: string, name: (to: string) => string | undefined): string {
  const edits: Edit[] = [];
  const from = JSON.stringify(viewUrl(path));
  for (const i of parse(source, path)[0]) {
    if (i.d === -2) {
      const url = /^\s*\.\s*url\b/.exec(source.slice(i.e, i.e + 32));
      if (url) edits.push({ at: i.ss, end: i.e + url[0].length, text: from });
    } else if (i.d === -1) {
      const to = i.n === undefined ? undefined : resolvePath(i.n, path);
      const named = to === undefined ? undefined : name(to);
      if (named !== undefined) edits.push({ at: i.s, end: i.e, text: named });
    } else {
      edits.push({ at: i.ss, end: i.d + 1, text: `${IMPORT_FN}(` }, { at: i.e, end: i.e, text: `,${from}` });
    }
  }
  return applyEdits(source, edits);
}

type Mark = (to: string) => string | undefined;

const CSS_REF = /(@import\s+)(["'])([^"'\n]*)\2|url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^"'()\s]*))\s*\)/gi;

/** A style sheet with the files it names marked for the frame, and those files. */
export function rewriteCss(source: string, path: string, mark: Mark): { text: string; refs: string[] } {
  const refs: string[] = [];
  const text = source.replace(CSS_REF, (whole: string, lead?: string, _q?: string, imported?: string, double?: string, single?: string, plain?: string) => {
    const to = resolvePath(imported ?? double ?? single ?? plain ?? "", path, true);
    const marked = to === undefined ? undefined : mark(to);
    if (to === undefined || marked === undefined) return whole;
    refs.push(to);
    return lead !== undefined ? `${lead}"${marked}"` : `url("${marked}")`;
  });
  return { text, refs };
}

const TAG = /<(script|link|img|source|video|audio|track|image|use)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const REF_ATTR = /(\s(?:src|href|poster)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const META_CSP = /<meta\b(?=(?:"[^"]*"|'[^']*'|[^'">])*http-equiv\s*=\s*["']?content-security-policy)(?:"[^"]*"|'[^']*'|[^'">])*>/gi;

/**
 * An entry page with the files it names marked for the frame, and those files. A policy the page
 * brought goes: it was written for files on an origin, and the document's own lets less in.
 */
export function rewriteHtml(source: string, path: string, mark: Mark): { text: string; refs: string[] } {
  const refs: string[] = [];
  const text = source.replace(META_CSP, "").replace(TAG, (_whole: string, tag: string, attrs: string) => {
    const next = attrs.replace(REF_ATTR, (attr: string, lead: string, double?: string, single?: string, plain?: string) => {
      const to = resolvePath(double ?? single ?? plain ?? "", path, true);
      const marked = to === undefined ? undefined : mark(to);
      if (to === undefined || marked === undefined) return attr;
      refs.push(to);
      return `${lead}"${marked}"`;
    });
    return `<${tag}${next}>`;
  });
  return { text, refs };
}

/** What opens a view in its frame. */
export interface OpenedView {
  key: string;
  html: string;
  files: FrameFile[];
}

/**
 * One view's document: what its frame starts with (`open`), and what it asks for later
 * (`need`). It remembers what the frame has, so nothing is sent twice; a frame that loads again
 * gets a document of its own.
 */
export class ViewDoc {
  private deps: ViewDocDeps;
  private entry: string;
  private key: string;
  private nonce: string;
  /** Modules the document's import map names. */
  private mapped = new Set<string>();
  /** Files the frame has, or is about to. */
  private sent = new Set<string>();
  /** Files read and not yet sent. */
  private held = new Map<string, FrameFile>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(entry: string, deps: ViewDocDeps) {
    this.deps = deps;
    this.entry = entry;
    const random = deps.random ?? freshHex;
    this.key = `cophyla-${random()}`;
    this.nonce = random();
  }

  private mark: Mark = (path) => (this.deps.has(path) ? `${this.key}:${encodeURIComponent(path)};` : undefined);

  private async load(paths: string[]): Promise<void> {
    const missing = paths.filter((p) => !this.held.has(p));
    if (missing.length === 0) return;
    for (const f of await this.deps.read(missing)) this.held.set(f.path, f);
    const gone = missing.find((p) => !this.held.has(p));
    if (gone !== undefined) throw new Error(`the view has no ${gone}`);
  }

  /** The files a file needs beside it to run or to draw. */
  private refsOf(f: FrameFile): string[] {
    if (f.text === undefined) return [];
    if (SCRIPT_MIME.test(f.mime)) return staticImports(f.text, f.path, this.deps.has);
    if (f.mime === "text/css") return rewriteCss(f.text, f.path, this.mark).refs;
    return [];
  }

  /** `roots` and everything they need, read a level at a time, less what the frame has; each with what it names. */
  private async closure(roots: string[]): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    let level = [...new Set(roots)].filter((p) => !this.sent.has(p));
    while (level.length > 0) {
      await this.load(level);
      const next = new Set<string>();
      for (const path of level) {
        const refs = this.refsOf(this.held.get(path)!);
        found.set(path, refs);
        for (const r of refs) next.add(r);
      }
      level = [...next].filter((p) => !found.has(p) && !this.sent.has(p));
    }
    return found;
  }

  /** Each file after the ones it names by blob; a mapped module is named by its address instead, so it may come in any order. */
  private inOrder(found: Map<string, string[]>): string[] {
    const out: string[] = [];
    const done = new Set<string>();
    const visit = (path: string, trail: string[]): void => {
      if (done.has(path)) return;
      const at = trail.indexOf(path);
      if (at >= 0) throw new Error(`files loaded late name each other in a circle: ${[...trail.slice(at), path].join(", ")}`);
      for (const r of found.get(path)!) if (found.has(r) && !this.mapped.has(r)) visit(r, [...trail, path]);
      done.add(path);
      out.push(path);
    };
    for (const path of found.keys()) visit(path, []);
    return out;
  }

  private rewritten(path: string): FrameFile {
    const f = this.held.get(path)!;
    if (f.text === undefined) return f;
    if (SCRIPT_MIME.test(f.mime)) return { ...f, text: rewriteModule(f.text, path, (to) => (this.mapped.has(to) ? viewUrl(to) : this.mark(to))) };
    if (f.mime === "text/css") return { ...f, text: rewriteCss(f.text, path, this.mark).text };
    return f;
  }

  private take(found: Map<string, string[]>): FrameFile[] {
    const files = this.inOrder(found).map((p) => this.rewritten(p));
    for (const f of files) {
      this.sent.add(f.path);
      this.held.delete(f.path);
    }
    return files;
  }

  /** The document, and the files it starts with. */
  async open(): Promise<OpenedView> {
    await this.load([this.entry]);
    const page = this.held.get(this.entry)!;
    if (page.text === undefined) throw new Error(`the view's entry ${this.entry} is not a page`);
    const { text, refs } = rewriteHtml(page.text, this.entry, this.mark);
    const found = await this.closure(refs);
    for (const path of found.keys()) if (SCRIPT_MIME.test(this.held.get(path)!.mime)) this.mapped.add(path);
    const imports = Object.fromEntries([...this.mapped].map((p) => [viewUrl(p), this.mark(p)!]));
    const base = this.entry.slice(0, this.entry.lastIndexOf("/") + 1);
    const head =
      `<meta http-equiv="Content-Security-Policy" content="${viewDocCsp(this.deps.origin, this.nonce)}">` +
      `<script nonce="${this.nonce}">${viewRuntime(base)}</script>` +
      `<script type="importmap" nonce="${this.nonce}">${JSON.stringify({ imports })}</script>`;
    const at = /<head\b[^>]*>/i.exec(text) ?? /<html\b[^>]*>/i.exec(text) ?? /<!doctype[^>]*>/i.exec(text);
    const cut = at ? at.index + at[0].length : 0;
    return { key: this.key, html: text.slice(0, cut) + head + text.slice(cut), files: this.take(found) };
  }

  /** A file the view asked for once it was running, with what it needs: one at a time, so none goes twice. */
  need(path: string): Promise<FrameFile[]> {
    const run = this.queue.then(async () => {
      if (!this.deps.has(path)) throw new Error(`the view has no ${path}`);
      return this.take(await this.closure([path]));
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
