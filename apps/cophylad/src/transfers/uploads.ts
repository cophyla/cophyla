// Files an app attaches to a message for an agent from the device it runs on (a phone, a
// browser), which is no machine of the user's a transfer could pull from: their bytes come to
// the machine the app is connected to a piece at a time (`transfer.upload`), into
// `<data>/uploads/<upl_…>/<name>.cophyla-part`, renamed to `<name>` once every byte came. From
// there a transfer (`transfer.start`) sends the file on to the agent's machine, as it sends any
// other file of this machine's. An upload that stops short goes an hour after its last piece; one
// that came whole stays a day, time enough for the transfer that sends it on, then goes too. A
// daemon that starts again drops what stopped short and what is past its day.

import { readdirSync, rmSync, statSync } from "node:fs";
import { appendFile, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { newId, RpcError } from "@cophyla/protocol";
import type { Logger } from "../log.ts";
import { safeName } from "../groups/media.ts";
import { PART } from "./index.ts";

/** How long an upload that has not all come waits for its next piece. */
export const UPLOAD_IDLE_MS = 60 * 60_000;
/** How long an upload that came whole is kept for the transfer that sends it on. */
export const UPLOAD_KEEP_MS = 24 * 60 * 60_000;
/** Uploads under way on one machine at once. */
const UPLOADS_MAX = 32;
/** How often what is past its time is looked for. */
const SWEEP_MS = 10 * 60_000;

interface Upload {
  id: string;
  name: string;
  size: number;
  received: number;
  /** When its last piece came. */
  at: number;
  done: boolean;
}

export interface UploadPiece {
  upload?: string;
  name: string;
  size: number;
  at: number;
  data: Uint8Array;
}

export class Uploads {
  private root: string;
  private log: Logger;
  private now: () => number;
  private uploads = new Map<string, Upload>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(dataDir: string, log: Logger, now: () => number = Date.now) {
    this.root = join(dataDir, "uploads");
    this.log = log;
    this.now = now;
  }

  private dir(id: string): string {
    return join(this.root, id);
  }

  private file(u: Upload): string {
    return join(this.dir(u.id), u.done ? u.name : `${u.name}${PART}`);
  }

  /** Drops what a run before left (uploads that stopped short, and whole ones past their day), then looks again every few minutes. */
  start(): void {
    this.clearStale();
    this.timer ??= setInterval(() => this.sweep(), SWEEP_MS);
    (this.timer as { unref?: () => void }).unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /**
   * One piece of an upload: the first starts it, each next goes on where the last ended. With the
   * last, where the file is now on this machine.
   */
  async put(p: UploadPiece): Promise<{ upload: string; received: number; path?: string }> {
    this.sweep();
    let u: Upload | undefined;
    if (p.upload === undefined) {
      if (p.at !== 0) throw new RpcError("invalid", "a new upload starts at 0");
      const live = [...this.uploads.values()].filter((x) => !x.done).length;
      if (live >= UPLOADS_MAX) throw new RpcError("unavailable", "too many uploads at once: wait for some to finish");
      u = { id: newId("upload"), name: safeName(p.name), size: p.size, received: 0, at: this.now(), done: false };
      await mkdir(this.dir(u.id), { recursive: true });
      await writeFile(this.file(u), new Uint8Array(0));
      this.uploads.set(u.id, u);
    } else {
      u = this.uploads.get(p.upload);
      if (!u || u.done) throw new RpcError("not_found", "no such upload: it may have waited too long; attach it again");
      if (p.at !== u.received) throw new RpcError("conflict", `the upload has ${u.received} bytes; the next piece starts there`);
    }
    if (u.received + p.data.length > u.size) throw new RpcError("invalid", "more than the upload's size");
    await appendFile(this.file(u), p.data);
    u.received += p.data.length;
    u.at = this.now();
    if (u.received < u.size) return { upload: u.id, received: u.received };
    const part = this.file(u);
    u.done = true;
    await rename(part, this.file(u));
    this.log.info("upload came", { id: u.id, name: u.name, bytes: u.size });
    return { upload: u.id, received: u.received, path: this.file(u) };
  }

  /** Uploads past their time go: one that stopped short an hour after its last piece, a whole one after its day. */
  sweep(): void {
    const at = this.now();
    for (const [id, u] of this.uploads) {
      if (at - u.at <= (u.done ? UPLOAD_KEEP_MS : UPLOAD_IDLE_MS)) continue;
      this.uploads.delete(id);
      void rm(this.dir(id), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** What a run that stopped left: uploads that never came whole, and whole ones past their day. */
  private clearStale(): void {
    let names: string[];
    try {
      names = readdirSync(this.root);
    } catch {
      return;
    }
    const at = this.now();
    for (const id of names) {
      if (this.uploads.has(id)) continue;
      const dir = join(this.root, id);
      try {
        const files = readdirSync(dir);
        const whole = files.length === 1 && !files[0]!.endsWith(PART);
        if (whole && at - statSync(join(dir, files[0]!)).mtimeMs <= UPLOAD_KEEP_MS) continue;
      } catch {
        // not a folder of ours: it goes as well
      }
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch (e) {
        this.log.warn("an old upload could not be removed", { dir, error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
}
