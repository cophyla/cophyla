// `Views`: the view directories the daemon serves through `view.list`, `view.get` (or, for a
// host that keeps files by their hash, `view.files` and `view.read`) and `view.setDefault`. Built-in views live in the daemon's own `views/` directory, so every
// host on every machine shows the same ones; the user's live under `~/.cophyla/views`, and a
// user directory named like a built-in view is skipped. Each subdirectory with a valid
// `view.json` whose `id` is the directory's name is a view; the default is remembered in
// `kv` under `views/default`, and moving it raises `view.changed` so a host reloads.
// `versions` is what the editable watcher diffs to notice an edited view.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { RpcError, ViewManifest } from "@cophyla/protocol";
import type { ToolSource, ViewContent, ViewFileRef } from "@cophyla/protocol";
import type { Bus } from "../bus.ts";
import type { Logger } from "../log.ts";
import type { Store } from "../store/index.ts";
import { MANIFEST_FILE, servedBytes, toViewFile, toViewFileRef, versionOf, walk } from "./files.ts";
import type { Transpile } from "./files.ts";

export const BUILTIN_VIEWS_DIR: string = join(import.meta.dir, "..", "..", "views");

const KV_NS = "views";
/**
 * What a phone's view is served without: pdf.js (1.7 MB of the default view's 3.1), which the view
 * loads only when a PDF opens. The phone app takes the whole view in one request it gives 30 s,
 * after the platform or the view changes, and through the relay from a home connection's upload
 * that is not enough time for all of it (25 s for the view alone, measured 2026-11-30); a phone
 * then shows no view at all. Without it, the phone reads a PDF as a file it cannot show.
 */
export const LEAN_SKIPS: readonly string[] = ["vendor/pdfjs/"];
const KV_DEFAULT = "default";
const FALLBACK_ID = "default";

const ManifestFile = ViewManifest.pick({ id: true, name: true, entry: true, scopes: true });
type ManifestFile = ReturnType<typeof ManifestFile.parse>;

export interface ViewDir {
  dir: string;
  source: ToolSource;
}

export interface ViewsDeps {
  store: Store;
  log: Logger;
  /** The directories to serve, built-in first; the daemon's own `views/` alone when absent. */
  dirs?: ViewDir[];
  /** Where `view.changed` goes when the default moves. */
  bus?: Bus;
}

interface Found {
  manifest: ManifestFile;
  dir: string;
  source: ToolSource;
}

export class Views {
  private deps: ViewsDeps;
  private dirs: ViewDir[];
  private log: Logger;
  /**
   * Types stripped and the rest minified, local names shortened too (exported ones stay, so the
   * files still import each other by name): a phone on the relay takes the whole view in one
   * message, and teams took the default view past what one holds with whitespace alone. Bun's
   * transpiler takes `minify` as `Bun.build` does, though its types name only `minifyWhitespace`.
   */
  private transpiler = new Bun.Transpiler({ loader: "ts", target: "browser", minify: { whitespace: true, syntax: true, identifiers: true } } as Bun.TranspilerOptions);

  private listed = new Map<string, { version: string; files: ViewFileRef[] }>();

  constructor(deps: ViewsDeps) {
    this.deps = deps;
    this.dirs = deps.dirs ?? [{ dir: BUILTIN_VIEWS_DIR, source: "builtin" }];
    this.log = deps.log;
  }

  list(): ViewManifest[] {
    const found = this.scan();
    const def = this.defaultId(found);
    return found.map(({ manifest, dir, source }) => {
      const m: ViewManifest = {
        id: manifest.id,
        name: manifest.name,
        entry: manifest.entry,
        default: manifest.id === def,
        source,
        version: versionOf(walk(dir)),
      };
      if (manifest.scopes !== undefined) m.scopes = manifest.scopes;
      return m;
    });
  }

  /** Every view's version by id: a hash of its files, so an edit anywhere in a view moves it. */
  versions(): Map<string, string> {
    const out = new Map<string, string>();
    for (const { manifest, dir } of this.scan()) out.set(manifest.id, versionOf(walk(dir)));
    return out;
  }

  /** The directories a watcher should watch: every served directory and every view inside it. */
  watchDirs(): string[] {
    const out: string[] = [];
    for (const { dir } of this.dirs) {
      out.push(dir);
      for (const v of this.scan()) if (v.dir.startsWith(dir)) out.push(v.dir);
    }
    return [...new Set(out)];
  }

  /** A view's files; `lean`, without what only some of it loads late (`LEAN_SKIPS`), for a phone. Its version is the whole view's either way. */
  get(id: string, opts: { lean?: boolean } = {}): ViewContent {
    const view = this.find(id);
    const files = walk(view.dir, { onSkip: (path, reason) => this.log.debug("view file skipped", { view: id, path, reason }) });
    if (!files.some((f) => f.path === view.manifest.entry)) {
      throw new RpcError("not_found", `view ${id}: entry ${view.manifest.entry} is not among its files`);
    }
    const served = opts.lean ? files.filter((f) => !LEAN_SKIPS.some((skip) => f.path.startsWith(skip))) : files;
    return {
      id,
      version: versionOf(files),
      files: served.map((f) => toViewFile(f.path, f.bytes, this.transpile)),
    };
  }

  /**
   * A view's files by the hash of what is served, for a host that keeps them by it. Working the
   * hashes out means turning every file into what is served, so the last list of each view is
   * kept until its version moves; the files themselves are not.
   */
  files(id: string): { id: string; version: string; files: ViewFileRef[] } {
    const view = this.find(id);
    const walked = walk(view.dir);
    const version = versionOf(walked);
    let listed = this.listed.get(id);
    if (listed?.version !== version) {
      listed = { version, files: walked.map((f) => toViewFileRef(f.path, f.bytes, this.transpile)) };
      this.listed.set(id, listed);
    }
    return { id, ...listed };
  }

  /** Some of a view's files, gzipped: `conflict` once the view is past `version`, `not_found` for a path it does not have. */
  read(id: string, version: string, paths: string[]): { files: { path: string; gzip: string }[] } {
    const view = this.find(id);
    const walked = walk(view.dir);
    if (versionOf(walked) !== version) throw new RpcError("conflict", `view ${id} changed: list its files again`);
    const by = new Map(walked.map((f) => [f.path, f]));
    return {
      files: [...new Set(paths)].map((path) => {
        const f = by.get(path);
        if (!f) throw new RpcError("not_found", `view ${id} has no ${path}`);
        return { path, gzip: gzipSync(servedBytes(f.path, f.bytes, this.transpile)).toString("base64") };
      }),
    };
  }

  setDefault(id: string): void {
    this.find(id);
    this.deps.store.kv.put(KV_NS, KV_DEFAULT, id);
    this.deps.bus?.emit("view.changed", { id });
  }

  /** The default view's id, or undefined when there is no view at all. */
  default(): string | undefined {
    return this.defaultId(this.scan());
  }

  private transpile: Transpile = (source, path) => {
    try {
      return this.transpiler.transformSync(source);
    } catch (e) {
      throw new RpcError("invalid", `${path}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  private find(id: string): Found {
    const view = this.scan().find((v) => v.manifest.id === id);
    if (!view) throw new RpcError("not_found", `no view ${id}`);
    return view;
  }

  private defaultId(found: Found[]): string | undefined {
    const ids = new Set(found.map((v) => v.manifest.id));
    const remembered = this.deps.store.kv.get(KV_NS, KV_DEFAULT);
    if (typeof remembered === "string" && ids.has(remembered)) return remembered;
    if (ids.has(FALLBACK_ID)) return FALLBACK_ID;
    return found[0]?.manifest.id;
  }

  /**
   * Every directory with a valid manifest, sorted by id, the built-in directories scanned
   * first so a user view named like a built-in one is skipped. Invalid ones are logged and
   * left out.
   */
  private scan(): Found[] {
    const out: Found[] = [];
    const seen = new Set<string>();
    for (const { dir: root, source } of this.dirs) {
      for (const found of this.scanDir(root, source)) {
        if (seen.has(found.manifest.id)) {
          this.log.warn("view skipped: a built-in view has its id", { dir: found.dir, id: found.manifest.id });
          continue;
        }
        seen.add(found.manifest.id);
        out.push(found);
      }
    }
    out.sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
    return out;
  }

  private scanDir(root: string, source: ToolSource): Found[] {
    if (!existsSync(root)) return [];
    const out: Found[] = [];
    for (const name of readdirSync(root).sort()) {
      if (name.startsWith(".")) continue;
      const dir = join(root, name);
      let isDir = false;
      try {
        isDir = statSync(dir).isDirectory();
      } catch {
        continue;
      }
      if (!isDir) continue;
      const manifestPath = join(dir, MANIFEST_FILE);
      if (!existsSync(manifestPath)) continue;
      let raw: unknown;
      try {
        raw = JSON.parse(readFileSync(manifestPath, "utf8"));
      } catch (e) {
        this.log.warn("view manifest is not JSON", { dir, error: e });
        continue;
      }
      const parsed = ManifestFile.safeParse(raw);
      if (!parsed.success) {
        this.log.warn("view manifest is not valid", { dir, issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
        continue;
      }
      const manifest = parsed.data;
      if (manifest.id !== name) {
        this.log.warn("view manifest id does not match its directory", { dir, id: manifest.id });
        continue;
      }
      if (manifest.entry.includes("..") || manifest.entry.startsWith("/") || manifest.entry.includes("\\")) {
        this.log.warn("view entry must be a relative path inside the view", { dir, entry: manifest.entry });
        continue;
      }
      out.push({ manifest, dir, source });
    }
    return out;
  }
}
