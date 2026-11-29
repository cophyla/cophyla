// Replication of what only the primary writes: the threads, messages, tasks, workspaces
// and kv tables, and the files of the editable layer. The primary's `Replicator` hears
// every store write through `Store.onWrite` and every editable file change, numbers them
// and streams them to each backup; a backup asks for a whole snapshot when it joins and
// again whenever the sequence breaks. The backup's `Replica` applies at the store level, so
// nothing above the store hears a replicated row: no `task.ready`, no `chat.message`, no
// hook fires on a backup for work the primary is doing. Five kv namespaces stay local:
// `profiles` (this node's own harness installations), `update` (this node's own staging),
// `grants.local` (the phones paired on this node while it was not the primary), `voice`
// (the speech engine picked for this machine) and `sessions.scope` (which of this machine's
// sessions it connects to), which a snapshot keeps rather than wipes.
//
// A snapshot is read on the background worker, in one read transaction, and goes out as the
// JSON text it read: the daemon's thread neither walks the tables nor writes them out. Its
// sequence is the one at the request, so it may hold writes numbered after it; a backup keeps
// the writes that arrive while it syncs and applies the ones past the snapshot's sequence after
// it (each write is a whole row or a delete by key, so one applied twice is no harm), instead of
// dropping them and finding a gap that asks for another snapshot.
//
// The backup reads that text in pieces, each asked for once the one before it came, so no
// message is bigger than a link carries: whole (52 MB on a node with a long history, 69 MB
// sealed for the relay) it closed the primary's server link, and every machine's tunnel with it,
// when a backup joined over the relay, and ended a link on a data channel. After a sync that
// failed, the next is SYNC_RETRY_MS later at the soonest, and nothing is applied until one succeeds.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { RpcError } from "@cophyla/protocol";
import type { ReplicaFile, ReplicaSnapshot, ReplicaWrite } from "@cophyla/protocol";
import type { Paths } from "../config/load.ts";
import { snapshotFiles, snapshotTree } from "../editable/watcher.ts";
import type { Logger } from "../log.ts";
import type { Background } from "../background/client.ts";
import { RawJson } from "../rpc/peer.ts";
import type { Store, StoreWrite } from "../store/index.ts";
import { PROFILE_KV_NS } from "../sessions/profiles.ts";
import { GRANTS_NS, LOCAL_GRANTS_NS } from "../grants/namespaces.ts";
import { VOICE_KV_NS } from "../voice/prefs.ts";
import { SCOPE_KV_NS } from "../sessions/scope.ts";

/** The kv namespaces that are a node's own and never replicated: its profiles (their ids, usual accounts and launches), its updates, its own grants, its speech engine and which of its sessions it connects to. */
export const EXCLUDED_KV_NS = [...PROFILE_KV_NS, "update", LOCAL_GRANTS_NS, VOICE_KV_NS, SCOPE_KV_NS];

/** Writes and files a backup keeps while it syncs; past it, the sync ends in another snapshot. */
const HELD_MAX = 10_000;

/**
 * Characters of a snapshot's text in one piece: at their biggest (three bytes each, or a quote
 * or backslash escaped) sealed and in base64 some 2 MiB, under what any server takes (4 MiB
 * before 0.12.2) and what a data channel may have unacknowledged (8 MiB).
 */
export const SNAPSHOT_PIECE = 512 * 1024;
/** A snapshot none of whose pieces was read for this long is let go. */
export const SNAPSHOT_IDLE_MS = 2 * 60_000;
/** How long after a sync that failed a backup may try another: each has the primary read its tables whole. */
export const SYNC_RETRY_MS = 30_000;

const TEXT_EXT = new Set([".ts", ".js", ".mjs", ".md", ".json", ".html", ".css", ".txt", ".toml", ".svg"]);

type EditablePaths = Pick<Paths, "home" | "tools" | "hooks" | "prompts" | "memory" | "views">;

/** A file's wire form: text for source and markdown, base64 for the rest. */
export function fileRecord(home: string, abs: string): ReplicaFile | undefined {
  let bytes: Buffer;
  try {
    bytes = readFileSync(abs);
  } catch {
    return undefined;
  }
  const path = relative(home, abs).split(sep).join("/");
  const ext = abs.slice(abs.lastIndexOf(".")).toLowerCase();
  return TEXT_EXT.has(ext) ? { path, text: bytes.toString("utf8") } : { path, base64: bytes.toString("base64") };
}

/** Every file of the five editable directories: the flat module and markdown files, and the whole view trees. */
export function editableFiles(paths: EditablePaths): ReplicaFile[] {
  const out: ReplicaFile[] = [];
  const isModule = (n: string) => /^[^._][^/\\]*\.(ts|js|mjs)$/.test(n);
  const isMarkdown = (n: string) => /^[^/\\]+\.md$/.test(n);
  for (const [dir, keep] of [
    [paths.tools, isModule],
    [paths.hooks, isModule],
    [paths.prompts, isMarkdown],
    [paths.memory, isMarkdown],
  ] as const) {
    for (const abs of snapshotFiles(dir, keep).keys()) {
      const f = fileRecord(paths.home, abs);
      if (f) out.push(f);
    }
  }
  for (const abs of snapshotTree(paths.views).keys()) {
    const f = fileRecord(paths.home, abs);
    if (f) out.push(f);
  }
  return out;
}

/** The absolute path a relative one names, refused when it climbs out of the home. */
export function safePath(home: string, rel: string): string | undefined {
  if (rel.includes("\0")) return undefined;
  const abs = resolve(home, rel);
  const root = resolve(home);
  if (abs !== root && !abs.startsWith(root + sep)) return undefined;
  const top = relative(root, abs).split(sep)[0];
  return top && ["tools", "hooks", "prompts", "memory", "views"].includes(top) ? abs : undefined;
}

export interface Backup {
  id: string;
  notify(method: string, params: unknown): boolean;
}

export interface ReplicatorDeps {
  store: Store;
  paths: EditablePaths;
  epoch: () => number;
  log: Logger;
  /** Where a snapshot is read: the background worker, when there is one. */
  background?: Background;
}

/** The primary's side: numbers each write and file change and sends them to every backup. */
export class Replicator {
  private deps: ReplicatorDeps;
  private backups = new Map<string, Backup>();
  private seqValue = 0;
  /** The snapshot each backup is reading in pieces, by the backup: one at most. */
  private reads = new Map<string, { id: string; text: string; timer: ReturnType<typeof setTimeout> }>();
  private readSeq = 0;

  constructor(deps: ReplicatorDeps) {
    this.deps = deps;
  }

  get seq(): number {
    return this.seqValue;
  }

  /** How many backups are attached now. */
  get attached(): number {
    return this.backups.size;
  }

  /** Hooks the store; call once on becoming primary. */
  start(): void {
    this.deps.store.onWrite = (w) => this.write(w);
  }

  stop(): void {
    this.deps.store.onWrite = undefined;
    this.backups.clear();
    for (const id of [...this.reads.keys()]) this.endRead(id);
  }

  attach(backup: Backup): void {
    this.backups.set(backup.id, backup);
  }

  detach(id: string): void {
    this.backups.delete(id);
    this.endRead(id);
  }

  /** How many snapshots are kept to be read, for the tests. */
  get reading(): number {
    return this.reads.size;
  }

  /** A snapshot for an attached backup to read in pieces, taking the place of one it was reading. */
  async openSnapshot(backup: string): Promise<{ id: string; pieces: number }> {
    const link = this.backups.get(backup);
    const text = link ? (await this.snapshotJson()).json : "";
    // its link may have ended, or been replaced, while the tables were read
    if (!link || this.backups.get(backup) !== link) throw new RpcError("unavailable", "the backup's link ended");
    this.endRead(backup);
    const id = `snap-${++this.readSeq}`;
    this.reads.set(backup, { id, text, timer: this.idle(backup) });
    return { id, pieces: Math.ceil(text.length / SNAPSHOT_PIECE) };
  }

  /** One piece of the snapshot a backup opened; the snapshot is let go once its last was read. */
  readSnapshot(backup: string, id: string, piece: number): { text: string } {
    const read = this.reads.get(backup);
    if (!read || read.id !== id) throw new RpcError("not_found", "no such snapshot: it was read, replaced or let go");
    const at = piece * SNAPSHOT_PIECE;
    if (at >= read.text.length) throw new RpcError("invalid", `the snapshot has no piece ${piece}`);
    const text = read.text.slice(at, at + SNAPSHOT_PIECE);
    if (at + SNAPSHOT_PIECE >= read.text.length) this.endRead(backup);
    else {
      clearTimeout(read.timer);
      read.timer = this.idle(backup);
    }
    return { text };
  }

  private idle(backup: string): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => this.endRead(backup), SNAPSHOT_IDLE_MS);
    timer.unref?.();
    return timer;
  }

  private endRead(backup: string): void {
    const read = this.reads.get(backup);
    if (!read) return;
    clearTimeout(read.timer);
    this.reads.delete(backup);
  }

  private write(w: StoreWrite): void {
    if (w.table === "kv" && EXCLUDED_KV_NS.includes((w.row as { ns: string }).ns)) return;
    if (this.backups.size === 0) return;
    const frame: ReplicaWrite = { epoch: this.deps.epoch(), seq: ++this.seqValue, table: w.table, op: w.op, row: w.row };
    for (const b of this.backups.values()) b.notify("replicate.write", frame);
  }

  /** An editable file changed or went: sent to every backup as it is now. */
  file(rel: string, kind: "changed" | "removed"): void {
    if (this.backups.size === 0) return;
    const path = rel.split(sep).join("/");
    const frame: ReplicaFile = kind === "removed" ? { path } : (fileRecord(this.deps.paths.home, join(this.deps.paths.home, rel)) ?? { path });
    for (const b of this.backups.values()) b.notify("replicate.file", frame);
  }

  /** Everything a backup needs, at the current sequence. */
  snapshot(): ReplicaSnapshot {
    return { epoch: this.deps.epoch(), seq: this.seqValue, tables: this.deps.store.replicaSnapshot(EXCLUDED_KV_NS), files: editableFiles(this.deps.paths) };
  }

  /**
   * The snapshot as the JSON text the link sends: the sequence taken now, the tables read on the
   * background worker (here, with none), the editable files here.
   */
  async snapshotJson(): Promise<RawJson> {
    const epoch = this.deps.epoch();
    const seq = this.seqValue;
    const bg = this.deps.background;
    const tables = bg?.threaded
      ? await bg.call<string>("replica.snapshot", { excludeKvNs: EXCLUDED_KV_NS, privateNodes: [...this.deps.store.privateNodes()] }, { class: "read" })
      : JSON.stringify(this.deps.store.replicaSnapshot(EXCLUDED_KV_NS));
    return new RawJson(`{"epoch":${epoch},"seq":${seq},"tables":${tables},"files":${JSON.stringify(editableFiles(this.deps.paths))}}`);
  }
}

export interface ReplicaDeps {
  store: Store;
  paths: EditablePaths;
  selfNode: string;
  /** Reloads the editable layer after files landed. */
  rescan: () => Promise<void>;
  /** Asks the primary for a snapshot. */
  fetchSnapshot: () => Promise<ReplicaSnapshot>;
  /** The primary's grants changed here, by a write or a snapshot: whatever a grant that went held on this node is closed. */
  onGrantsChanged?: () => void;
  /** The time, for the tests. */
  now?: () => number;
  log: Logger;
}

/** The backup's side: takes the snapshot, then each write in order; a gap means another snapshot. */
export class Replica {
  private deps: ReplicaDeps;
  private epoch = -1;
  private seq = -1;
  private syncing?: Promise<void>;
  /** What came while a snapshot was being taken: applied after it, past its sequence. Too much and another snapshot is taken. */
  private held?: { writes: ReplicaWrite[]; files: ReplicaFile[]; over: boolean };
  /** A gap was found or a sync failed, and none has succeeded since: no write is applied, not even one that would follow on. */
  private behind = false;
  /** No sync before this: the last one failed. */
  private retryAt = 0;
  private rescanTimer?: ReturnType<typeof setTimeout>;
  /** Snapshots taken, for the tests. */
  snapshots = 0;

  constructor(deps: ReplicaDeps) {
    this.deps = deps;
    const saved = deps.store.meta.get("replica");
    if (saved) {
      try {
        const r = JSON.parse(saved) as { epoch: number; seq: number };
        this.epoch = r.epoch;
        this.seq = r.seq;
      } catch {
        // start over
      }
    }
  }

  get position(): { epoch: number; seq: number } {
    return { epoch: this.epoch, seq: this.seq };
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private remember(): void {
    this.deps.store.meta.set("replica", JSON.stringify({ epoch: this.epoch, seq: this.seq }));
  }

  /** Fetches and applies a snapshot; concurrent calls share one. */
  sync(): Promise<void> {
    if (this.syncing) return this.syncing;
    this.held = { writes: [], files: [], over: false };
    this.syncing = (async () => {
      try {
        const snapshot = await this.deps.fetchSnapshot();
        await this.applySnapshot(snapshot);
      } catch (e) {
        this.behind = true;
        this.retryAt = this.now() + SYNC_RETRY_MS;
        throw e;
      }
    })().finally(() => {
      this.syncing = undefined;
      const held = this.held;
      this.held = undefined;
      if (held) this.replay(held);
    });
    return this.syncing;
  }

  async applySnapshot(snapshot: ReplicaSnapshot): Promise<void> {
    this.snapshots++;
    // Files first, then the tables, so a hook file and the kv row it reads land in that order.
    const dirs = [this.deps.paths.tools, this.deps.paths.hooks, this.deps.paths.prompts, this.deps.paths.memory, this.deps.paths.views];
    const keep = new Set<string>();
    for (const f of snapshot.files) {
      const abs = this.writeFile(f);
      if (abs) keep.add(abs);
    }
    // What the primary does not have goes: the backup's own editable files are the primary's copy.
    for (const dir of dirs) for (const abs of snapshotTree(dir).keys()) if (!keep.has(abs)) this.remove(abs);
    this.deps.store.applySnapshot(snapshot, { selfNode: this.deps.selfNode, keepKvNs: EXCLUDED_KV_NS });
    this.epoch = snapshot.epoch;
    this.seq = snapshot.seq;
    this.behind = false;
    this.retryAt = 0;
    this.remember();
    this.deps.onGrantsChanged?.();
    await this.deps.rescan();
    this.deps.log.info("replica synced", { epoch: this.epoch, seq: this.seq, files: snapshot.files.length, threads: snapshot.tables.threads.length, tasks: snapshot.tables.tasks.length });
  }

  /** What came during a sync, after its snapshot: the writes past it in order, then the files. */
  private replay(held: { writes: ReplicaWrite[]; files: ReplicaFile[]; over: boolean }): void {
    if (held.over) {
      // what came in between was not kept: behind until another snapshot
      this.behind = true;
      if (this.now() < this.retryAt) return;
      this.deps.log.info("replica: too much came during the sync; taking another snapshot");
      void this.sync().catch((e: unknown) => this.deps.log.warn("replica sync failed", { error: e instanceof Error ? e.message : String(e) }));
      return;
    }
    for (const w of held.writes) {
      // already in the snapshot: the primary read its tables after this was written
      if (w.epoch === this.epoch && w.seq <= this.seq) continue;
      this.onWrite(w);
      if (this.syncing) return;
    }
    for (const f of held.files) this.onFile(f);
  }

  /** One write from the primary: applied in order, or the whole thing again on a gap or a new epoch. */
  onWrite(w: ReplicaWrite): void {
    if (this.syncing) {
      this.hold((h) => h.writes.push(w));
      return;
    }
    if (this.behind || w.epoch !== this.epoch || w.seq !== this.seq + 1) {
      this.behind = true;
      if (this.now() < this.retryAt) return;
      this.deps.log.info("replica behind; taking a snapshot", { have: this.position, got: { epoch: w.epoch, seq: w.seq } });
      void this.sync().catch((e: unknown) => this.deps.log.warn("replica sync failed", { error: e instanceof Error ? e.message : String(e) }));
      return;
    }
    this.deps.store.applyReplica(w);
    this.seq = w.seq;
    this.remember();
    if (w.table === "kv" && (w.row as { ns?: unknown } | null)?.ns === GRANTS_NS) this.deps.onGrantsChanged?.();
  }

  onFile(f: ReplicaFile): void {
    if (this.syncing) {
      this.hold((h) => h.files.push(f));
      return;
    }
    this.writeFile(f);
    if (this.rescanTimer) clearTimeout(this.rescanTimer);
    this.rescanTimer = setTimeout(() => void this.deps.rescan(), 50);
    if (typeof this.rescanTimer === "object" && "unref" in this.rescanTimer) this.rescanTimer.unref();
  }

  private hold(add: (h: { writes: ReplicaWrite[]; files: ReplicaFile[] }) => void): void {
    const h = this.held;
    if (!h || h.over) return;
    add(h);
    if (h.writes.length + h.files.length > HELD_MAX) {
      h.over = true;
      h.writes = [];
      h.files = [];
    }
  }

  /** Writes or removes the file the record names; returns the absolute path written. */
  private writeFile(f: ReplicaFile): string | undefined {
    const abs = safePath(this.deps.paths.home, f.path);
    if (!abs) {
      this.deps.log.warn("replicated file refused: outside the editable layer", { path: f.path });
      return undefined;
    }
    if (f.text === undefined && f.base64 === undefined) {
      this.remove(abs);
      return undefined;
    }
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, f.text !== undefined ? f.text : Buffer.from(f.base64!, "base64"));
    return abs;
  }

  private remove(abs: string): void {
    if (existsSync(abs)) rmSync(abs, { force: true });
  }

  dispose(): void {
    if (this.rescanTimer) clearTimeout(this.rescanTimer);
  }
}
