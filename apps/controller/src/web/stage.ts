// Where the hosted page gets a view's files. The node names each by the hash of what it serves
// (`view.files`), and a file is taken from the nearest place that has it: kept in this browser
// from before; published beside this page, for the files of the release it was built with; or
// the node itself, through the link (`view.read`). So a view the user or an agent wrote, and one
// from a checkout ahead of any release, come from the node, and only what differs crosses the
// link. What was published is checked against the node's hash as it arrives (`integrity`), so
// the page's host can withhold a view's file and never change one.
//
// The document is made ready before the frame is put up, so a view that cannot be read leaves
// the one showing in place. A frame that loads again asks again, and gets a document of its own.

import type { ViewFileRef, ViewManifest } from "@cophyla/protocol";
import { VIEW_READ_MAX } from "@cophyla/protocol";
import type { Staged, ViewPage } from "@cophyla/viewhost";
import type { FileCache } from "@cophyla/voicehost";
import { ViewDoc } from "./viewdoc.ts";
import type { OpenedView } from "./viewdoc.ts";
import type { FrameFile } from "./viewframe.ts";
import { HOSTED_DOC_FRAME_PATH, VIEW_FRAME_PATH } from "./viewframe.ts";

/** Where a published file is, by its hash: text under a type its host compresses. */
export const publishedPath = (sha256: string, mime: string): string => `/v/${sha256}${isText(mime) ? ".txt" : ".bin"}`;

/** What one `view.read` asks for at the most, before gzip: an answer the relay carries well within a request's time. */
export const READ_BYTES = 768 * 1024;

/** How often a view that keeps changing as it is read is listed afresh. */
const STAGE_TRIES = 3;

export interface HostedStageDeps {
  origin: string;
  request: <T>(method: string, params: unknown) => Promise<T>;
  /** The hashes published beside this page. */
  published: ReadonlySet<string>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** What this browser kept of a view, by hash; none on a shared computer, which keeps nothing. */
  cache?: (view: string) => FileCache | undefined;
  onError?: (message: string) => void;
}

export function isText(mime: string): boolean {
  return mime.startsWith("text/") || mime === "application/json" || mime === "image/svg+xml";
}

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const hexToBase64 = (hex: string): string => btoa(String.fromCharCode(...(hex.match(/../g) ?? []).map((h) => parseInt(h, 16))));

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

/** The paths in lots a `view.read` each, by how much they hold; a file bigger than a lot goes alone. */
export function readLots(refs: ViewFileRef[], max = READ_BYTES): string[][] {
  const lots: string[][] = [];
  let room = 0;
  for (const r of refs) {
    const last = lots.at(-1);
    if (!last || r.bytes > room || last.length >= VIEW_READ_MAX) {
      lots.push([r.path]);
      room = max - r.bytes;
    } else {
      last.push(r.path);
      room -= r.bytes;
    }
  }
  return lots;
}

/** One version of one view, read from wherever each file is. */
class ViewFiles {
  private deps: HostedStageDeps;
  private view: string;
  private version: string;
  private refs: Map<string, ViewFileRef>;
  private cache: FileCache | undefined;

  constructor(deps: HostedStageDeps, listed: { id: string; version: string; files: ViewFileRef[] }) {
    this.deps = deps;
    this.view = listed.id;
    this.version = listed.version;
    this.refs = new Map(listed.files.map((f) => [f.path, f]));
    this.cache = deps.cache?.(listed.id);
  }

  readonly has = (path: string): boolean => this.refs.has(path);

  /** What was kept of the versions before this one goes. */
  prune(): void {
    void this.cache?.keep([...this.refs.values()].map((r) => r.sha256)).catch(() => undefined);
  }

  readonly read = async (paths: string[]): Promise<FrameFile[]> => {
    const refs = paths.map((p) => this.refs.get(p)).filter((r): r is ViewFileRef => r !== undefined);
    const out = new Map<string, ArrayBuffer>();
    await Promise.all(
      refs.map(async (r) => {
        const bytes = (await this.kept(r)) ?? (await this.fromPage(r));
        if (bytes) out.set(r.path, bytes);
      }),
    );
    const rest = refs.filter((r) => !out.has(r.path));
    // one lot after another: each has its whole time on a link that carries them in turn anyway
    for (const lot of readLots(rest)) {
      const { files } = await this.deps.request<{ files: { path: string; gzip: string }[] }>("view.read", { id: this.view, version: this.version, paths: lot });
      for (const f of files) {
        const bytes = await gunzip(fromBase64(f.gzip));
        out.set(f.path, bytes);
        const ref = this.refs.get(f.path);
        if (ref) void this.cache?.put(ref.sha256, bytes).catch(() => undefined);
      }
    }
    return refs.filter((r) => out.has(r.path)).map((r) => frameFile(r, out.get(r.path)!));
  };

  private async kept(ref: ViewFileRef): Promise<ArrayBuffer | undefined> {
    try {
      return await this.cache?.get(ref.sha256);
    } catch {
      // a browser that keeps nothing (a private window, storage refused) reads it again
      return undefined;
    }
  }

  private async fromPage(ref: ViewFileRef): Promise<ArrayBuffer | undefined> {
    if (!this.deps.published.has(ref.sha256)) return undefined;
    try {
      const res = await this.deps.fetch(publishedPath(ref.sha256, ref.mime), { integrity: `sha256-${hexToBase64(ref.sha256)}`, credentials: "omit" });
      return res.ok ? await res.arrayBuffer() : undefined;
    } catch {
      // gone with a newer page, or not what the node named: the node has it
      return undefined;
    }
  }
}

function frameFile(ref: ViewFileRef, bytes: ArrayBuffer): FrameFile {
  return isText(ref.mime) ? { path: ref.path, mime: ref.mime, text: new TextDecoder().decode(bytes) } : { path: ref.path, mime: ref.mime, bytes: new Uint8Array(bytes) };
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Makes a view ready for its frame: its files listed, its document made, the rest read as the view asks. One edited in between is listed again. */
export async function stageHosted(deps: HostedStageDeps, manifest: ViewManifest): Promise<Staged> {
  for (let tries = 1; ; tries++) {
    try {
      return await stageOnce(deps, manifest);
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code !== "conflict" || tries === STAGE_TRIES) throw e;
    }
  }
}

async function stageOnce(deps: HostedStageDeps, manifest: ViewManifest): Promise<Staged> {
  const listed = await deps.request<{ id: string; version: string; files: ViewFileRef[] }>("view.files", { id: manifest.id });
  const files = new ViewFiles(deps, listed);
  const make = (): ViewDoc => new ViewDoc(manifest.entry, { has: files.has, read: files.read, origin: deps.origin });
  let doc = make();
  let opened: OpenedView | undefined = await doc.open();
  files.prune();
  const page: ViewPage = {
    message: (data, post) => {
      const m = data as { cophylaView?: unknown; id?: unknown; path?: unknown } | null;
      if (typeof m !== "object" || m === null) return false;
      switch (m.cophylaView) {
        case "ready": {
          if (opened) {
            post({ cophylaView: "open", ...opened });
            opened = undefined;
            return false;
          }
          // the view loaded itself again: its frame starts over with nothing
          doc = make();
          doc.open().then(
            (o) => post({ cophylaView: "open", ...o }),
            (e: unknown) => deps.onError?.(`view: ${messageOf(e)}`),
          );
          return false;
        }
        case "need": {
          const { id, path } = m;
          if (typeof id !== "number" || typeof path !== "string") return false;
          doc.need(path).then(
            (found) => post({ cophylaView: "files", id, files: found }),
            (e: unknown) => post({ cophylaView: "files", id, error: messageOf(e) }),
          );
          return false;
        }
        case "loaded":
          return true;
        default:
          return false;
      }
    },
  };
  // the entry's name rides in the fragment, which the frame's page does not read
  return { base: `${deps.origin}${VIEW_FRAME_PATH}#`, version: listed.version, docFrame: `${deps.origin}${HOSTED_DOC_FRAME_PATH}`, page };
}
