// The hosted page's own parts, with no browser: a view's files rewritten into one document and the
// files sent late, in order and once; where each file is read from and what is asked of the node;
// the sign-in's trip out and back; a hidden tab stepping off the relay; the headers its static host
// must send; and the link's two endings there, an access that is over and a node too old to ask.
// What only a browser can show (the document running, shut in) was driven by hand in three of them.

import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { RpcError } from "@cophyla/protocol";
import type { ViewFileRef, ViewManifest } from "@cophyla/protocol";
import { PeerSessionError } from "@cophyla/relay";
import type { FileCache } from "@cophyla/voicehost";
import { deriveChrome } from "../src/chrome.ts";
import type { ChromeInput } from "../src/chrome.ts";
import { ACCESS_ENDED, LinkCore, NODE_TOO_OLD, OPEN_ELSEWHERE } from "../src/link-core.ts";
import type { LinkCoreOptions, P2pDuplex, Timers } from "../src/link-core.ts";
import { browserStore, readCredential, SIGN_IN_TTL_MS, writeCredential } from "../src/pairing.ts";
import type { Storage } from "../src/pairing.ts";
import type { Duplex, Transport, TransportKind } from "../src/transport.ts";
import { HIDDEN_AWAY_MS, HiddenTab } from "../src/web/hidden.ts";
import { Seat } from "../src/web/seat.ts";
import { beginSignIn, PENDING_KEY, readReturn, takeSignIn } from "../src/web/signin.ts";
import { headersFile, headersFor, hostedCsp, siteHeaders } from "../src/web/site.ts";
import { publishedPath, readLots, stageHosted } from "../src/web/stage.ts";
import { resolvePath, rewriteCss, rewriteHtml, rewriteModule, staticImports, ViewDoc } from "../src/web/viewdoc.ts";
import type { FrameFile } from "../src/web/viewframe.ts";
import { VIEW_FRAME_HTML, viewDocCsp, viewFrameCsp, viewRuntime } from "../src/web/viewframe.ts";

const ORIGIN = "https://app.test";
const SERVER = "https://api.test";

class FakeStorage implements Storage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

class FakeTimers implements Timers {
  private handlers = new Map<number, { at: number; fn: () => void }>();
  private next = 1;
  now = 0;
  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.next++;
    this.handlers.set(id, { at: this.now + ms, fn });
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.handlers.delete(handle as number);
  }
  advance(ms: number): void {
    this.now += ms;
    for (const [id, entry] of [...this.handlers].sort((a, b) => a[1].at - b[1].at)) {
      if (entry.at > this.now) continue;
      this.handlers.delete(id);
      entry.fn();
    }
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));
/** Waits for what takes as long as it takes: a file unzipped, a document made. */
const until = async (done: () => boolean): Promise<void> => {
  for (let i = 0; i < 800 && !done(); i++) await new Promise((r) => setTimeout(r, 5));
};

// --- a view's document -----------------------------------------------------------------------------

const JS = "text/javascript";
const VIEW: Record<string, { mime: string; text?: string; bytes?: Uint8Array<ArrayBuffer> }> = {
  "index.html": {
    mime: "text/html",
    text: `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="script-src 'self'"><link rel="stylesheet" href="look.css"></head><body><img src='pic.png' alt="a > b"><a href="other.html">x</a><img src="https://x.test/a.png"><script type="module" src="./main.ts"></script></body></html>`,
  },
  "look.css": { mime: "text/css", text: `@import "sub/more.css";a{background:url(pic.png)}b{background:url("data:image/png;base64,AA")}` },
  "sub/more.css": { mime: "text/css", text: `c{background:url('../pic.png')}` },
  "pic.png": { mime: "image/png", bytes: new Uint8Array([1, 2, 3]) },
  "main.ts": { mime: JS, text: `import{a}from"./a.ts";import("./sub/late.ts");import(\`./sub/\${a}.ts\`);const u=import.meta.url;` },
  "a.ts": { mime: JS, text: `import{b}from"./b.ts";export const a=()=>b;` },
  "b.ts": { mime: JS, text: `import{a}from"./a.ts";export const b=()=>a;` },
  "sub/late.ts": { mime: JS, text: `import{a}from"../a.ts";import{deep}from"./deep.ts";export const late=[a,deep];` },
  "sub/deep.ts": { mime: JS, text: `export const deep=1;` },
  "ring/x.ts": { mime: JS, text: `import"./y.ts";` },
  "ring/y.ts": { mime: JS, text: `import"./x.ts";` },
};

function viewDoc(reads: string[][] = []): ViewDoc {
  let n = 0;
  return new ViewDoc("index.html", {
    has: (p) => Object.hasOwn(VIEW, p),
    read: async (paths) => {
      reads.push(paths);
      return paths.filter((p) => Object.hasOwn(VIEW, p)).map((p) => ({ path: p, ...VIEW[p]! }));
    },
    origin: ORIGIN,
    random: () => String(++n).repeat(4),
  });
}

describe("a view's document for its frame", () => {
  test("a reference is a path of the view's, or is left alone", () => {
    expect(resolvePath("./a.ts", "sub/x.ts")).toBe("sub/a.ts");
    expect(resolvePath("../a.ts?x#y", "sub/x.ts")).toBe("a.ts");
    expect(resolvePath("./with%20space.png", "x.ts")).toBe("with space.png");
    expect(resolvePath("a.png", "sub/x.css", true)).toBe("sub/a.png");
    for (const ref of ["a.ts", "/a.ts", "https://x.test/a.ts", "data:text/plain,x", "//x.test/a", "\\a", "../../a.ts", "./%zz"]) expect(resolvePath(ref, "sub/x.ts")).toBeUndefined();
    expect(resolvePath("#frag", "x.css", true)).toBeUndefined();
  });

  test("a module: static imports renamed, import() handed to the document's own with where it was written, import.meta.url its address", () => {
    const source = `import{a}from"./a.ts";export*from'../b.ts';import x from"bare";const p=()=>import ( n+".js" );import("./c.ts",{with:{type:"json"}});let u=import.meta.url,e=import.meta.env;const s='import("./no.ts")';`;
    expect(rewriteModule(source, "sub dir/m.ts", (to) => `view:/${to}`)).toBe(
      `import{a}from"view:/sub dir/a.ts";export*from'view:/b.ts';import x from"bare";const p=()=>__cophylaImport( n+".js","view:/sub%20dir/m.ts" );__cophylaImport("./c.ts","view:/sub%20dir/m.ts",{with:{type:"json"}});let u="view:/sub%20dir/m.ts",e=import.meta.env;const s='import("./no.ts")';`,
    );
    expect(staticImports(source, "sub/m.ts", (p) => p !== "b.ts")).toEqual(["sub/a.ts"]);
  });

  test("CSS and markup: the view's own files are marked, anything else is left as written", () => {
    const mark = (p: string) => (p === "s/gone.png" ? undefined : `K:${p};`);
    expect(rewriteCss(`@import 'b.css';a{src:url( "f.woff2" ) url(x.png) url(gone.png) url(data:x) url(#id)}`, "s/a.css", mark)).toEqual({
      text: `@import "K:s/b.css;";a{src:url("K:s/f.woff2;") url("K:s/x.png;") url(gone.png) url(data:x) url(#id)}`,
      refs: ["s/b.css", "s/f.woff2", "s/x.png"],
    });
    const html = rewriteHtml(VIEW["index.html"]!.text!, "index.html", mark);
    expect(html.refs).toEqual(["look.css", "pic.png", "main.ts"]);
    expect(html.text).not.toContain("http-equiv");
    expect(html.text).toContain(`<img src="K:pic.png;" alt="a > b">`);
    expect(html.text).toContain(`<a href="other.html">`);
    expect(html.text).toContain(`src="https://x.test/a.png"`);
  });

  test("open: what the page starts with and no more, each file after the ones it names, the modules in the import map whatever circles they make", async () => {
    const reads: string[][] = [];
    const opened = await viewDoc(reads).open();
    expect(opened.files.map((f) => f.path).sort()).toEqual(["a.ts", "b.ts", "look.css", "main.ts", "pic.png", "sub/more.css"]);
    const at = (p: string) => opened.files.findIndex((f) => f.path === p);
    expect(at("pic.png")).toBeLessThan(at("sub/more.css"));
    expect(at("sub/more.css")).toBeLessThan(at("look.css"));
    // a level at a time, nothing twice
    expect(reads.flat().sort()).toEqual([...new Set(reads.flat())].sort());
    const map = JSON.parse(/<script type="importmap" nonce="2222">(.*?)<\/script>/.exec(opened.html)![1]!) as { imports: Record<string, string> };
    expect(map.imports).toEqual({ "view:/main.ts": "cophyla-1111:main.ts;", "view:/a.ts": "cophyla-1111:a.ts;", "view:/b.ts": "cophyla-1111:b.ts;" });
    expect(opened.files[at("a.ts")]!.text).toContain(`from"view:/b.ts"`);
    // the policy comes before anything the view wrote
    expect(opened.html.indexOf("Content-Security-Policy")).toBeLessThan(opened.html.indexOf("<link"));
    expect(opened.html).toContain(viewDocCsp(ORIGIN, "2222"));
  });

  test("need: a late module with what it imports, which goes by blob; what the frame has is not sent again", async () => {
    const doc = viewDoc();
    await doc.open();
    const [first, second] = await Promise.all([doc.need("sub/late.ts"), doc.need("sub/late.ts")]);
    expect(first.map((f) => f.path)).toEqual(["sub/deep.ts", "sub/late.ts"]);
    expect(first[1]!.text).toBe(`import{a}from"view:/a.ts";import{deep}from"cophyla-1111:${encodeURIComponent("sub/deep.ts")};";export const late=[a,deep];`);
    expect(second).toEqual([]);
    expect(await doc.need("a.ts")).toEqual([]);
  });

  test("need: a path the view does not have, and late modules in a circle, are refused by name, and the next one is still answered", async () => {
    const doc = viewDoc();
    await doc.open();
    await expect(doc.need("none.ts")).rejects.toThrow("the view has no none.ts");
    await expect(doc.need("ring/x.ts")).rejects.toThrow("ring/x.ts, ring/y.ts, ring/x.ts");
    expect((await doc.need("sub/deep.ts")).map((f) => f.path)).toEqual(["sub/deep.ts"]);
  });

  test("the frame's scripts parse, and the one in the view's document cannot end its own tag", () => {
    const inline = /<script>([\s\S]*)<\/script>/.exec(VIEW_FRAME_HTML)![1]!;
    expect(() => new Function(inline)).not.toThrow();
    expect(() => new Function(viewRuntime("sub/"))).not.toThrow();
    expect(viewRuntime("sub/")).not.toMatch(/<\/script/i);
    // no network, nothing framed but the document frame, and only this page may frame it
    for (const csp of [viewFrameCsp(ORIGIN), viewDocCsp(ORIGIN, "n")]) {
      expect(csp).toContain("connect-src 'none'");
      expect(csp).toContain(`frame-src ${ORIGIN}/frame/doc;`);
      expect(csp).toContain("form-action 'none'");
    }
    expect(viewFrameCsp(ORIGIN)).toContain(`frame-ancestors ${ORIGIN}`);
    expect(viewFrameCsp(ORIGIN)).toStartWith("sandbox allow-scripts allow-forms;");
    expect(viewDocCsp(ORIGIN, "n")).not.toContain("script-src 'unsafe-inline'");
  });
});

// --- where the files come from ------------------------------------------------------------------------

const bytesOf = (f: { text?: string; bytes?: Uint8Array<ArrayBuffer> }): Buffer => (f.text !== undefined ? Buffer.from(f.text, "utf8") : Buffer.from(f.bytes!));
const shaOf = (f: { text?: string; bytes?: Uint8Array<ArrayBuffer> }): string => createHash("sha256").update(bytesOf(f)).digest("hex");
const REFS: ViewFileRef[] = Object.entries(VIEW).map(([path, f]) => ({ path, mime: f.mime, sha256: shaOf(f), bytes: bytesOf(f).length }));
const MANIFEST: ViewManifest = { id: "default", name: "Default", entry: "index.html", default: true, source: "builtin", version: "v1" };

function memoryCache(): FileCache & { map: Map<string, ArrayBuffer>; kept?: string[] } {
  const map = new Map<string, ArrayBuffer>();
  const cache: FileCache & { map: Map<string, ArrayBuffer>; kept?: string[] } = {
    map,
    get: async (k) => map.get(k),
    put: async (k, v) => void map.set(k, v),
    keep: async (keys) => {
      cache.kept = [...keys];
    },
  };
  return cache;
}

function hosting(opts: { published?: string[]; cache?: FileCache; gone?: boolean } = {}) {
  const read: string[] = [];
  const fetched: { url: string; init: RequestInit }[] = [];
  const errors: string[] = [];
  const deps = {
    origin: ORIGIN,
    request: async <T>(method: string, params: unknown): Promise<T> => {
      if (method === "view.files") return { id: "default", version: "v2", files: REFS } as T;
      const p = params as { version: string; paths: string[] };
      expect(p.version).toBe("v2");
      read.push(...p.paths);
      return { files: p.paths.map((path) => ({ path, gzip: gzipSync(bytesOf(VIEW[path]!)).toString("base64") })) } as T;
    },
    published: new Set((opts.published ?? []).map((p) => shaOf(VIEW[p]!))),
    fetch: async (url: string, init: RequestInit): Promise<Response> => {
      fetched.push({ url, init });
      if (opts.gone) throw new TypeError("Failed to fetch");
      const ref = REFS.find((r) => url === publishedPath(r.sha256, r.mime))!;
      return new Response(new Uint8Array(bytesOf(VIEW[ref.path]!)));
    },
    ...(opts.cache ? { cache: () => opts.cache } : {}),
    onError: (m: string) => void errors.push(m),
  };
  return { deps, read, fetched, errors };
}

describe("where the hosted page gets a view's files", () => {
  test("published files from beside the page, checked against the node's hash; the rest from the node, and kept", async () => {
    const cache = memoryCache();
    const h = hosting({ published: ["index.html", "main.ts", "pic.png"], cache });
    const staged = await stageHosted(h.deps, MANIFEST);
    expect(staged).toMatchObject({ base: `${ORIGIN}/frame/view#`, docFrame: `${ORIGIN}/frame/doc`, version: "v2" });
    expect(h.read.sort()).toEqual(["a.ts", "b.ts", "look.css", "sub/more.css"]);
    const main = h.fetched.find((f) => f.url === publishedPath(shaOf(VIEW["main.ts"]!), JS))!;
    expect(main.url).toEndWith(".txt");
    expect(main.init).toEqual({ integrity: `sha256-${createHash("sha256").update(bytesOf(VIEW["main.ts"]!)).digest("base64")}`, credentials: "omit" });
    expect(publishedPath(shaOf(VIEW["pic.png"]!), "image/png")).toEndWith(".bin");
    await tick();
    expect([...cache.map.keys()].sort()).toEqual(["a.ts", "b.ts", "look.css", "sub/more.css"].map((p) => shaOf(VIEW[p]!)).sort());
    // what is no longer the view's is let go
    expect(cache.kept!.sort()).toEqual(REFS.map((r) => r.sha256).sort());
    // the next visit asks the node for nothing but the list
    const again = hosting({ published: ["index.html", "main.ts", "pic.png"], cache });
    await stageHosted(again.deps, MANIFEST);
    expect(again.read).toEqual([]);
  });

  test("a published file that is gone, or is not what the node named, comes from the node", async () => {
    const h = hosting({ published: Object.keys(VIEW), gone: true });
    await stageHosted(h.deps, MANIFEST);
    expect(h.read).toContain("main.ts");
  });

  test("a view edited between the list and the read is listed again; one that never holds still is given up", async () => {
    const h = hosting();
    const request = h.deps.request;
    let lists = 0;
    let conflicts = 1;
    const moved = async <T>(method: string, params: unknown): Promise<T> => {
      if (method === "view.files") lists++;
      else if (conflicts-- > 0) throw new RpcError("conflict", "view default changed: list its files again");
      return request<T>(method, params);
    };
    expect((await stageHosted({ ...h.deps, request: moved }, MANIFEST)).version).toBe("v2");
    expect(lists).toBe(2);
    conflicts = 99;
    lists = 0;
    const gaveUp = await stageHosted({ ...h.deps, request: moved }, MANIFEST).catch((e: Error) => e.message);
    expect(gaveUp).toContain("changed");
    expect(lists).toBe(3);
  });

  test("a browser that will keep nothing still shows the view", async () => {
    const refuse = async (): Promise<never> => {
      throw new Error("storage is refused");
    };
    const h = hosting({ cache: { get: refuse, put: refuse, keep: refuse } });
    expect((await stageHosted(h.deps, MANIFEST)).version).toBe("v2");
  });

  test("the frame's messages: ready is answered with the document, need with files or why not, loaded says so; a frame that loads again starts over", async () => {
    const h = hosting();
    const { page } = await stageHosted(h.deps, MANIFEST);
    const posted: { cophylaView: string; id?: number; key?: string; files?: FrameFile[]; error?: string }[] = [];
    const say = (m: unknown): boolean => page!.message(m, (out) => void posted.push(out as (typeof posted)[number]));
    expect(say({ cophylaView: "ready" })).toBe(false);
    expect(posted[0]).toMatchObject({ cophylaView: "open" });
    expect(say({ cophylaView: "loaded" })).toBe(true);
    say({ cophylaView: "need", id: 1, path: "sub/late.ts" });
    say({ cophylaView: "need", id: 2, path: "none.ts" });
    for (const junk of [null, "x", 4, {}, { cophylaView: "need", id: "1", path: "a.ts" }, { cophylaView: "need", id: 3 }]) expect(say(junk)).toBe(false);
    await until(() => posted.length >= 3);
    expect(posted.find((p) => p.id === 1)!.files!.map((f) => f.path)).toEqual(["sub/deep.ts", "sub/late.ts"]);
    expect(posted.find((p) => p.id === 2)).toEqual({ cophylaView: "files", id: 2, error: "the view has no none.ts" });
    expect(posted).toHaveLength(3);
    say({ cophylaView: "ready" });
    await until(() => posted.length >= 4);
    expect(posted[3]).toMatchObject({ cophylaView: "open" });
    expect(posted[3]!.key).not.toBe(posted[0]!.key);
    expect(posted[3]!.files).toHaveLength(posted[0]!.files!.length);
  });

  test("what one request asks for is bounded, and a file bigger than that goes alone", () => {
    const ref = (path: string, bytes: number): ViewFileRef => ({ path, mime: JS, sha256: "0".repeat(64), bytes });
    expect(readLots([ref("a", 40), ref("b", 40), ref("c", 40), ref("d", 500), ref("e", 10)], 100)).toEqual([["a", "b"], ["c"], ["d"], ["e"]]);
    expect(readLots(Array.from({ length: 300 }, (_, i) => ref(`f${i}`, 0))).map((l) => l.length)).toEqual([256, 44]);
    expect(readLots([])).toEqual([]);
  });
});

// --- the sign-in ----------------------------------------------------------------------------------------

describe("the hosted page's sign-in", () => {
  test("out with a challenge and back with a grant: what waits is taken once, and not after ten minutes", async () => {
    const storage = new FakeStorage();
    const url = new URL(await beginSignIn(storage, SERVER, true, 1000));
    expect(url.origin + url.pathname).toBe(`${SERVER}/pair`);
    expect(url.searchParams.get("to")).toBe("web");
    const kept = JSON.parse(storage.getItem(PENDING_KEY)!) as { verifier: string };
    expect(url.searchParams.get("challenge")).toBe(createHash("sha256").update(kept.verifier).digest("base64url"));
    expect(url.href).not.toContain(kept.verifier);
    expect(takeSignIn(storage, 2000)).toEqual({ verifier: kept.verifier, startedAt: 1000, shared: true });
    expect(takeSignIn(storage, 2000)).toBeUndefined();
    await beginSignIn(storage, SERVER, false, 1000);
    expect(takeSignIn(storage, 1001 + SIGN_IN_TTL_MS)).toBeUndefined();
    expect(storage.map.size).toBe(0);
    storage.setItem(PENDING_KEY, "{not json");
    expect(takeSignIn(storage)).toBeUndefined();
  });

  test("the fragment: a grant, why there is none in words, and nothing else", () => {
    expect(readReturn("#grant=prg_abcdefgh123")).toEqual({ grant: "prg_abcdefgh123" });
    expect(readReturn("#error=denied")).toEqual({ error: expect.stringContaining("cancelled") });
    expect(readReturn("#error=plan")).toEqual({ error: expect.stringContaining("plan") });
    // never the fragment's own words: anyone can write a link
    for (const e of ["failed", "call+this+number", "constructor", "__proto__"]) expect(readReturn(`#error=${e}`)).toEqual({ error: "The sign-in did not finish: try it again." });
    for (const none of ["", "#", "#k=ABCD", "#grant=", "#grant=<script>"]) expect(readReturn(none)).toBeUndefined();
  });
});

// --- a hidden tab ------------------------------------------------------------------------------------------

describe("a hidden tab", () => {
  const tab = (via: () => TransportKind | undefined) => {
    const timers = new FakeTimers();
    const did: string[] = [];
    return { timers, did, tab: new HiddenTab({ via, away: () => did.push("away"), back: () => did.push("back"), timers }) };
  };

  test("on the relay it steps away after a while, and comes back when shown; a glance elsewhere costs nothing", () => {
    const t = tab(() => "relay");
    t.tab.set(true);
    t.timers.advance(HIDDEN_AWAY_MS - 1);
    t.tab.set(false);
    t.timers.advance(HIDDEN_AWAY_MS);
    expect(t.did).toEqual([]);
    t.tab.set(true);
    t.timers.advance(HIDDEN_AWAY_MS);
    t.timers.advance(HIDDEN_AWAY_MS * 3);
    expect(t.did).toEqual(["away"]);
    t.tab.set(false);
    t.tab.set(false);
    expect(t.did).toEqual(["away", "back"]);
  });

  test("on a direct connection it stays, until the link falls back to the relay", () => {
    let via: TransportKind = "p2p";
    const t = tab(() => via);
    t.tab.set(true);
    t.timers.advance(HIDDEN_AWAY_MS);
    t.timers.advance(HIDDEN_AWAY_MS);
    expect(t.did).toEqual([]);
    via = "relay";
    t.timers.advance(HIDDEN_AWAY_MS);
    expect(t.did).toEqual(["away"]);
  });
});

// --- the static host ------------------------------------------------------------------------------------------

describe("what the static host sends", () => {
  const rules = siteHeaders(ORIGIN, SERVER);

  test("the page: its own scripts alone, the server's relay alone, its two frames alone, and framed by nothing", () => {
    const csp = headersFor(rules, "/")["content-security-policy"]!;
    expect(csp).toBe(hostedCsp(ORIGIN, SERVER));
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("connect-src 'self' wss://api.test;");
    expect(csp).toContain("frame-src https://app.test/frame/;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe");
  });

  test("each frame its own policy, the worker none of the page's, published files kept for good", () => {
    expect(headersFor(rules, "/frame/view")["content-security-policy"]).toBe(viewFrameCsp(ORIGIN));
    expect(headersFor(rules, "/frame/doc")["content-security-policy"]).toStartWith("sandbox allow-scripts;");
    expect(headersFor(rules, "/wake-worker.js")["content-security-policy"]).toBeUndefined();
    expect(headersFor(rules, "/v/ab.txt")["cache-control"]).toContain("immutable");
    for (const path of ["/", "/main.js", "/frame/view"]) expect(headersFor(rules, path)).toMatchObject({ "x-content-type-options": "nosniff", "strict-transport-security": expect.any(String) });
  });

  test("the file says the same, a rule to a path", () => {
    const text = headersFile(rules);
    expect(text).toStartWith("/*\n  x-content-type-options: nosniff\n");
    expect(text).toContain(`\n\n/frame/view\n  content-security-policy: ${viewFrameCsp(ORIGIN)}\n`);
    // a line longer than this is dropped by the host without a word
    for (const line of text.split("\n")) expect(line.length).toBeLessThan(2000);
  });
});

// --- the link ------------------------------------------------------------------------------------------------------

class FakeDuplex implements Duplex {
  readonly sent: Record<string, unknown>[] = [];
  closed?: { code: number; reason: string };
  onmessage: ((text: string) => void) | null = null;
  onclose: ((code: number, reason: string) => void) | null = null;
  onfailing: (() => void) | null = null;
  send(text: string): void {
    this.sent.push(JSON.parse(text) as Record<string, unknown>);
  }
  close(code = 1000, reason = ""): void {
    if (this.closed) return;
    this.closed = { code, reason };
    this.onclose?.(code, reason);
  }
  answer(method: string, body: Record<string, unknown>): void {
    const id = [...this.sent].reverse().find((f) => f["method"] === method)!["id"];
    this.onmessage?.(JSON.stringify({ jsonrpc: "2.0", id, ...body }));
  }
}

class Refused extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`the relay said ${code}`);
    this.code = code;
  }
}

const ACCESS = { url: SERVER, peer: "ctl_1", token: "rly_x", key: "9f".repeat(32) };
const HELLO = { result: { client: { id: "cli_1", kind: "controller", scopes: [], via: "relay", audio: { in: true, out: true }, connectedAt: 1 }, node: "node_1", protocolVersion: 1, platformVersion: "0.36.0" } };

function relayOnly(extra: Partial<LinkCoreOptions> = {}) {
  const storage = new FakeStorage();
  const timers = new FakeTimers();
  const opened: FakeDuplex[] = [];
  const relay: Transport & { refuse?: string } = {
    kind: "relay",
    label: "relay",
    open: async () => {
      if (relay.refuse) throw new Refused(relay.refuse);
      const d = new FakeDuplex();
      opened.push(d);
      return d;
    },
  };
  const core = new LinkCore({ store: browserStore(storage), name: "Chrome on Windows", lan: () => [], relay: () => relay, relayOnly: true, timers, now: () => timers.now, random: () => 0.5, ...extra });
  return { core, storage, timers, relay, opened };
}

describe("the hosted page's link", () => {
  const paired = (more: Record<string, unknown> = {}) => ({ result: { token: "tok", client: { id: "ctl_1", name: "Chrome on Windows", pairedAt: 1, connected: false, relay: true, form: "browser", expiresAt: 9_000, ...more }, relay: ACCESS } });

  test("pair.browser on the pairing tunnel; the credential says when it ends, and the relay carries the link", async () => {
    const { core, storage, opened, relay } = relayOnly();
    await core.load();
    const done = core.pairAccount("Chrome on Windows", relay, { browser: true });
    await tick();
    expect(opened[0]!.sent).toEqual([{ jsonrpc: "2.0", id: expect.any(String), method: "pair.browser", params: { name: "Chrome on Windows" } }]);
    opened[0]!.answer("pair.browser", paired());
    await done;
    await tick();
    expect(readCredential(storage)).toEqual({ token: "tok", controller: "ctl_1", name: "Chrome on Windows", relay: ACCESS, expiresAt: 9_000 });
    opened[1]!.answer("hello", HELLO);
    expect(core.snapshot).toMatchObject({ state: "connected", via: "relay" });
  });

  test("a shared computer says so, and its credential is never written", async () => {
    const { core, storage, opened, relay } = relayOnly();
    await core.load();
    const done = core.pairAccount("x", relay, { browser: true, keep: false });
    await tick();
    expect(opened[0]!.sent[0]!["params"]).toEqual({ name: "x", keep: false });
    opened[0]!.answer("pair.browser", paired({ session: true }));
    await done;
    expect(storage.map.size).toBe(0);
    expect(core.credential?.session).toBe(true);
  });

  test("a node from before pair.browser mints nothing, and the page says to update it", async () => {
    const { core, opened, relay } = relayOnly();
    await core.load();
    const failed = core.pairAccount("x", relay, { browser: true }).then(
      () => "paired",
      (e: Error) => e.message,
    );
    await tick();
    opened[0]!.answer("pair.browser", { error: { code: -32000, message: "x", data: { code: "unsupported", message: "a pairing tunnel answers pair.account alone, not pair.browser" } } });
    expect(await failed).toBe(NODE_TOO_OLD);
    expect(core.credential).toBeUndefined();
  });

  const reopened = async (extra: Partial<LinkCoreOptions> = {}) => {
    const r = relayOnly(extra);
    writeCredential(r.storage, { token: "tok", controller: "ctl_1", name: "x", relay: ACCESS });
    await r.core.load();
    return r;
  };

  test("an access that is over asks for a sign-in: refused as the relay opens, or cut off by it", async () => {
    const a = await reopened();
    a.relay.refuse = "denied";
    a.core.connect();
    await tick();
    expect(a.core.snapshot).toMatchObject({ state: "unauthorized", error: ACCESS_ENDED });
    expect(a.storage.map.size).toBe(0);
    const b = await reopened();
    b.core.connect();
    await tick();
    b.opened[0]!.answer("hello", HELLO);
    b.opened[0]!.close(4401, "revoked");
    expect(b.core.snapshot).toMatchObject({ state: "unauthorized", error: ACCESS_ENDED });
    expect(b.core.credential).toBeUndefined();
  });

  test("a node that is off is not an access that is over: the credential stays and the page goes on trying", async () => {
    const { core, relay, timers, opened } = await reopened();
    relay.refuse = "unavailable";
    core.connect();
    await tick();
    expect(core.snapshot).toMatchObject({ state: "disconnected", error: "the relay said unavailable" });
    expect(core.credential).toBeDefined();
    delete relay.refuse;
    timers.advance(2000);
    await tick();
    expect(opened).toHaveLength(1);
  });

  test("revoked while a direct channel carries it: the channel goes quiet, the relay refuses, and the page says so without waiting for the channel to die", async () => {
    const channel = new FakeDuplex();
    const r = await reopened({ p2p: { label: "direct", open: async () => channel as P2pDuplex } });
    r.core.connect();
    await tick();
    r.opened[0]!.answer("hello", HELLO);
    r.timers.advance(2000);
    await tick();
    channel.answer("hello", HELLO);
    expect(r.core.via).toBe("p2p");
    r.relay.refuse = "denied";
    channel.onfailing!();
    await tick();
    expect(r.core.snapshot).toMatchObject({ state: "unauthorized", error: ACCESS_ENDED });
    expect(channel.closed).toBeDefined();
    expect(r.core.credential).toBeUndefined();
  });
});

/** A browser's locks, shared by its tabs: one holder to a name, a queue behind it, and a thief. */
class FakeLocks {
  private held = new Map<string, { stolen: (e: Error) => void }>();
  private queue = new Map<string, (() => void)[]>();
  request(name: string, o: { steal?: boolean; ifAvailable?: boolean; signal?: AbortSignal }, cb: (lock: unknown) => Promise<void> | undefined): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const grant = (): void => {
        const me = { stolen: reject };
        this.held.set(name, me);
        void Promise.resolve(cb({ name })).then(() => {
          resolve(undefined);
          if (this.held.get(name) !== me) return;
          this.held.delete(name);
          this.queue.get(name)?.shift()?.();
        });
      };
      if (o.steal) {
        this.held.get(name)?.stolen(new Error("AbortError"));
        grant();
      } else if (!this.held.has(name)) grant();
      else if (o.ifAvailable) void Promise.resolve(cb(null)).then(resolve);
      else {
        const waiting = this.queue.get(name) ?? [];
        this.queue.set(name, waiting);
        waiting.push(grant);
        o.signal?.addEventListener("abort", () => {
          const at = waiting.indexOf(grant);
          if (at >= 0) waiting.splice(at, 1);
          reject(new Error("AbortError"));
        });
      }
    });
  }
}

describe("two tabs of one browser", () => {
  const tab = async (locks: FakeLocks) => {
    let core!: LinkCore;
    const seat = new Seat({ locks, onLost: () => core.standAside(), onFree: () => core.takeBack() });
    const r = relayOnly({ seat });
    core = r.core;
    writeCredential(r.storage, { token: "tok", controller: "ctl_1", name: "x", relay: ACCESS });
    await core.load();
    core.connect();
    await tick();
    return { ...r, seat };
  };

  test("the second stands aside and opens nothing, however long it waits; taken there, the first stands aside; the link goes back when that tab is gone", async () => {
    const locks = new FakeLocks();
    const a = await tab(locks);
    a.opened[0]!.answer("hello", HELLO);
    const b = await tab(locks);
    expect(b.core.snapshot).toMatchObject({ state: "disconnected", error: OPEN_ELSEWHERE });
    b.core.foreground();
    b.core.connect();
    b.timers.advance(3_600_000);
    await tick();
    expect(b.opened).toHaveLength(0);
    expect(a.core.snapshot.state).toBe("connected");
    b.core.takeBack(true);
    await tick();
    b.opened[0]!.answer("hello", HELLO);
    expect(b.core.snapshot.state).toBe("connected");
    expect(a.core.snapshot).toMatchObject({ state: "disconnected", error: OPEN_ELSEWHERE });
    expect(a.opened[0]!.closed).toBeDefined();
    a.timers.advance(3_600_000);
    await tick();
    expect(a.opened).toHaveLength(1);
    // the second tab closes: the browser lets its lock go
    b.seat.release();
    await tick();
    expect(a.opened).toHaveLength(2);
    a.opened[1]!.answer("hello", HELLO);
    expect(a.core.snapshot.state).toBe("connected");
  });

  test("forgotten in the tab that has it, the other finds the access over and not a seat to fight for", async () => {
    const locks = new FakeLocks();
    const a = await tab(locks);
    a.opened[0]!.answer("hello", HELLO);
    const b = await tab(locks);
    b.relay.refuse = "denied";
    a.core.forget();
    await tick();
    await tick();
    expect(b.core.snapshot).toMatchObject({ state: "unauthorized", error: ACCESS_ENDED });
  });

  test("a browser without locks: a connection the relay replaced is not opened again unasked, and one that was lost is", async () => {
    const a = relayOnly({ seat: new Seat({ locks: undefined, onLost: () => {}, onFree: () => {} }) });
    writeCredential(a.storage, { token: "tok", controller: "ctl_1", name: "x", relay: ACCESS });
    await a.core.load();
    a.core.connect();
    await tick();
    a.opened[0]!.answer("hello", HELLO);
    a.opened[0]!.close(4409, "the node left");
    a.timers.advance(2000);
    await tick();
    expect(a.opened).toHaveLength(2);
    a.opened[1]!.answer("hello", HELLO);
    a.opened[1]!.close(4409, "replaced");
    a.timers.advance(3_600_000);
    await tick();
    expect(a.opened).toHaveLength(2);
    expect(a.core.snapshot.error).toBe(OPEN_ELSEWHERE);
    a.core.takeBack(true);
    await tick();
    expect(a.opened).toHaveLength(3);
  });

  test("replaced before it had opened, by a tab that opened in the same moment: not tried again either", async () => {
    const a = relayOnly();
    writeCredential(a.storage, { token: "tok", controller: "ctl_1", name: "x", relay: ACCESS });
    let tries = 0;
    a.relay.open = async () => {
      tries++;
      throw new PeerSessionError("unavailable", "relay: closed (4409 replaced)", "replaced");
    };
    await a.core.load();
    a.core.connect();
    await tick();
    a.timers.advance(3_600_000);
    await tick();
    expect(tries).toBe(1);
    expect(a.core.snapshot.error).toBe(OPEN_ELSEWHERE);
  });
});

describe("the screen before there is a view", () => {
  const input = (more: Partial<ChromeInput>): ChromeInput => ({ link: "connecting", paired: true, audioReady: false, sttReady: true, listening: false, wake: "node", pending: false, talking: false, muted: false, desk: true, reach: "node", ...more });

  test("says what it waits for, then what is wrong, and gives way to the view", () => {
    expect(deriveChrome(input({}))).toMatchObject({ screen: "reach", reach: { text: "Connecting to your computer…" } });
    expect(deriveChrome(input({ link: "disconnected", error: "nobody there" })).reach).toEqual({ text: expect.stringContaining("not answering"), detail: "nobody there" });
    expect(deriveChrome(input({ link: "connected", reach: "view" })).reach).toEqual({ text: "Loading…" });
    expect(deriveChrome(input({ link: "connected", reach: "view", reachError: "no view" })).reach).toMatchObject({ detail: "no view" });
    const { reach: _gone, ...shown } = input({ link: "connected" });
    expect(deriveChrome(shown).screen).toBe("main");
    expect(deriveChrome(input({ paired: false })).screen).toBe("pair");
    // another tab has the link: said over the view it had, with the way to take it here
    expect(deriveChrome({ ...shown, link: "disconnected", aside: true })).toMatchObject({ screen: "reach", reach: { take: true } });
  });
});
