// A file the user attaches to a message for an agent from a phone or a browser: its bytes come
// to the machine the app is connected to a piece at a time (`transfer.upload`), and once whole it
// is a path there that a transfer sends on to the agent's machine, as any other file. The store
// alone: pieces in order, what it refuses, its name made safe, and what goes when. Then across
// nodes: uploaded to the primary, sent to a secondary and to another folder of the primary's own,
// landing whole under its own name.

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { RpcError } from "@cophyla/protocol";
import type { RpcNotification, Transfer } from "@cophyla/protocol";
import { createLogger } from "../src/log.ts";
import { UPLOAD_IDLE_MS, UPLOAD_KEEP_MS, Uploads } from "../src/transfers/uploads.ts";
import { removeHome, tempHome, TestClient, waitFor } from "./helpers.ts";
import { client, linked, startPrimary, startSecondary, stopAll } from "./nodes-helpers.ts";
import type { Primary, Started } from "./nodes-helpers.ts";

const log = createLogger("error");

async function refused(p: Promise<unknown>): Promise<RpcError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof RpcError) return e;
    throw e;
  }
  throw new Error("expected a refusal");
}

describe("the uploads store", () => {
  let home: string;
  let now = 1_000_000;
  let up: Uploads;

  afterEach(() => {
    up?.stop();
    if (home) removeHome(home);
  });

  function fresh(): Uploads {
    home = tempHome();
    now = 1_000_000;
    up = new Uploads(home, log, () => now);
    return up;
  }

  test("pieces in order make the file, named as it was, and the last answer says where it is", async () => {
    const u = fresh();
    const bytes = randomBytes(5000);
    const first = await u.put({ name: "report 2026.pdf", size: 5000, at: 0, data: bytes.subarray(0, 2000) });
    expect(first.received).toBe(2000);
    expect(first.path).toBeUndefined();
    const last = await u.put({ upload: first.upload, name: "report 2026.pdf", size: 5000, at: 2000, data: bytes.subarray(2000) });
    expect(last.received).toBe(5000);
    expect(basename(last.path!)).toBe("report 2026.pdf");
    expect(new Uint8Array(readFileSync(last.path!))).toEqual(new Uint8Array(bytes));
    // nothing half-done is left beside it
    expect(readdirSync(dirname(last.path!))).toEqual(["report 2026.pdf"]);
  });

  test("a piece out of place, one past the size, and a piece of an upload that is whole are refused", async () => {
    const u = fresh();
    const first = await u.put({ name: "a.bin", size: 10, at: 0, data: new Uint8Array(4) });
    expect((await refused(u.put({ upload: first.upload, name: "a.bin", size: 10, at: 2, data: new Uint8Array(4) }))).code).toBe("conflict");
    expect((await refused(u.put({ upload: first.upload, name: "a.bin", size: 10, at: 4, data: new Uint8Array(7) }))).code).toBe("invalid");
    expect((await refused(u.put({ name: "b.bin", size: 10, at: 4, data: new Uint8Array(4) }))).code).toBe("invalid");
    await u.put({ upload: first.upload, name: "a.bin", size: 10, at: 4, data: new Uint8Array(6) });
    expect((await refused(u.put({ upload: first.upload, name: "a.bin", size: 10, at: 10, data: new Uint8Array(1) }))).code).toBe("not_found");
  });

  test("a name that would leave its folder, or one Windows refuses, is made safe", async () => {
    const u = fresh();
    const r = await u.put({ name: "..\\..\\evil:name?.txt", size: 1, at: 0, data: new Uint8Array(1) });
    expect(dirname(r.path!)).toBe(join(home, "uploads", r.upload));
    expect(basename(r.path!)).not.toMatch(/[\\/:?]/);
    const con = await u.put({ name: "CON", size: 1, at: 0, data: new Uint8Array(1) });
    expect(basename(con.path!)).not.toBe("CON");
  });

  test("one that stopped short goes an hour after its last piece; a whole one stays its day", async () => {
    const u = fresh();
    const short = await u.put({ name: "short.bin", size: 10, at: 0, data: new Uint8Array(4) });
    const whole = await u.put({ name: "whole.bin", size: 4, at: 0, data: new Uint8Array(4) });
    now += UPLOAD_IDLE_MS + 1;
    u.sweep();
    await waitFor(() => !existsSync(join(home, "uploads", short.upload)));
    expect(existsSync(whole.path!)).toBe(true);
    expect((await refused(u.put({ upload: short.upload, name: "short.bin", size: 10, at: 4, data: new Uint8Array(6) }))).code).toBe("not_found");
    now += UPLOAD_KEEP_MS;
    u.sweep();
    await waitFor(() => !existsSync(join(home, "uploads", whole.upload)));
  });

  test("a daemon that starts again drops what stopped short and what is past its day, and keeps the rest", () => {
    home = tempHome();
    const root = join(home, "uploads");
    const keep = join(root, "upl_keep");
    const old = join(root, "upl_old");
    const part = join(root, "upl_part");
    for (const d of [keep, old, part]) mkdirSync(d, { recursive: true });
    writeFileSync(join(keep, "photo.jpg"), "x");
    writeFileSync(join(old, "photo.jpg"), "x");
    writeFileSync(join(part, "photo.jpg.cophyla-part"), "x");
    const past = (Date.now() - UPLOAD_KEEP_MS - 60_000) / 1000;
    utimesSync(join(old, "photo.jpg"), past, past);
    up = new Uploads(home, log);
    up.start();
    expect(readdirSync(root).sort()).toEqual(["upl_keep"]);
  });
});

describe("an upload sent on to the agent's machine", () => {
  let scratch: string;
  let primary: Primary;
  let a: Started;
  let c: TestClient;

  beforeAll(async () => {
    scratch = tempHome();
    primary = await startPrimary({ heartbeatMs: 1000 });
    a = await startSecondary(primary, { heartbeatMs: 1000 });
    await linked(a);
    c = await client(primary.d);
    await waitFor(() => primary.d.nodes.registry.get(a.identity.id)?.capabilities.files);
  }, 60_000);

  afterAll(async () => {
    c?.close();
    await stopAll(a, primary?.d);
    removeHome(scratch);
  });

  async function upload(name: string, bytes: Uint8Array, piece: number): Promise<{ node: string; path: string }> {
    let at = 0;
    let id: string | undefined;
    let last: { upload: string; received: number; node?: string; path?: string } | undefined;
    while (at < bytes.length) {
      const data = Buffer.from(bytes.subarray(at, at + piece)).toString("base64");
      last = await c.request("transfer.upload", { ...(id ? { upload: id } : {}), name, size: bytes.length, at, data });
      id = last!.upload;
      at = last!.received;
    }
    expect(last?.node).toBe(primary.d.identity.id);
    return { node: last!.node!, path: last!.path! };
  }

  function landed(id: string): Promise<Transfer> {
    return c.next((n: RpcNotification) => n.method === "transfer.state" && (n.params as Transfer).id === id && ["done", "failed", "cancelled"].includes((n.params as Transfer).state), 20_000).then((n) => n.params as Transfer);
  }

  test("a photo from a phone, uploaded to the primary, lands on the secondary under its own name", async () => {
    const bytes = randomBytes(3 * 1024 * 1024 + 5);
    const from = await upload("IMG_2041.jpg", bytes, 1024 * 1024);
    expect(new Uint8Array(readFileSync(from.path))).toEqual(new Uint8Array(bytes));
    const dir = join(scratch, "a-downloads");
    const r = await c.request<{ transfer: Transfer }>("transfer.start", { from, to: { node: a.identity.id, dir }, reason: "attached to a message for web-review" });
    const t = await landed(r.transfer.id);
    expect(t.state).toBe("done");
    expect(t.to.path).toBe(join(dir, "IMG_2041.jpg"));
    expect(new Uint8Array(readFileSync(t.to.path!))).toEqual(new Uint8Array(bytes));
    expect(t.reason).toBe("attached to a message for web-review");
  }, 30_000);

  test("one for an agent on the machine the app is connected to is copied into a folder there, a second beside the first", async () => {
    const dir = join(scratch, "primary-downloads");
    for (const n of [1, 2]) {
      const from = await upload("notes.txt", new TextEncoder().encode(`note ${n}`), 4);
      const r = await c.request<{ transfer: Transfer }>("transfer.start", { from, to: { node: primary.d.identity.id, dir } });
      const t = await landed(r.transfer.id);
      expect(t.state).toBe("done");
      expect(readFileSync(t.to.path!, "utf8")).toBe(`note ${n}`);
    }
    expect(readdirSync(dir).sort()).toEqual(["notes (1).txt", "notes.txt"]);
  }, 30_000);
});
