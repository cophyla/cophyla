// A backup's sync with writes still coming: what arrives while the snapshot is fetched is kept
// and applied after it, past its sequence, so the backup is in step at once rather than
// finding a gap and asking for another snapshot; too much of it does ask for one. The
// primary's snapshot goes out as JSON text read in one go.

import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ReplicaSnapshot, ReplicaWrite, Thread } from "@cophyla/protocol";
import { InlineBackground } from "../src/background/client.ts";
import { silentLogger } from "../src/log.ts";
import { Replica, Replicator, SYNC_RETRY_MS } from "../src/nodes/replication.ts";
import { Store } from "../src/store/index.ts";

const thread = (id: string, at: number): Thread => ({ id, startedAt: at, tags: [], sessions: [] });

function paths(home: string) {
  return { home, tools: join(home, "tools"), hooks: join(home, "hooks"), prompts: join(home, "prompts"), memory: join(home, "memory"), views: join(home, "views") };
}

describe("a backup's sync", () => {
  test("writes that come while the snapshot is fetched are applied after it, past its sequence", async () => {
    const home = mkdtempSync(join(tmpdir(), "cophyla-test-replica-"));
    const store = new Store(":memory:");
    store.migrate();
    let release!: (s: ReplicaSnapshot) => void;
    let fetched = 0;
    const replica = new Replica({
      store,
      paths: paths(home) as never,
      selfNode: "node_01ARZ3NDEKTSV4RRFFQ69G5FAV",
      rescan: async () => {},
      fetchSnapshot: () => {
        fetched++;
        return new Promise<ReplicaSnapshot>((resolve) => (release = resolve));
      },
      log: silentLogger,
    });
    try {
      const syncing = replica.sync();
      const w = (seq: number, t: Thread): ReplicaWrite => ({ epoch: 1, seq, table: "threads", op: "upsert", row: t });
      // seq 5 is in the snapshot already; 6 and 7 came after it was read
      replica.onWrite(w(5, thread("thr_01ARZ3NDEKTSV4RRFFQ69G5FB5", 5)));
      replica.onWrite(w(6, thread("thr_01ARZ3NDEKTSV4RRFFQ69G5FB6", 6)));
      replica.onWrite(w(7, thread("thr_01ARZ3NDEKTSV4RRFFQ69G5FB7", 7)));
      release({ epoch: 1, seq: 5, tables: { threads: [thread("thr_01ARZ3NDEKTSV4RRFFQ69G5FB5", 5)], messages: [], tasks: [], workspaces: [], kv: [] }, files: [] });
      await syncing;
      expect(replica.position).toEqual({ epoch: 1, seq: 7 });
      expect(store.threads.dump().map((t) => t.id)).toEqual(["thr_01ARZ3NDEKTSV4RRFFQ69G5FB5", "thr_01ARZ3NDEKTSV4RRFFQ69G5FB6", "thr_01ARZ3NDEKTSV4RRFFQ69G5FB7"]);
      expect(fetched).toBe(1);
      // the next write follows on: no gap, no snapshot
      replica.onWrite(w(8, thread("thr_01ARZ3NDEKTSV4RRFFQ69G5FB8", 8)));
      expect(replica.position.seq).toBe(8);
      expect(fetched).toBe(1);
    } finally {
      store.close();
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("the primary's snapshot is the JSON of its tables, at the sequence of the request", async () => {
    const home = mkdtempSync(join(tmpdir(), "cophyla-test-replica-"));
    const store = new Store(":memory:");
    store.migrate();
    try {
      const replicator = new Replicator({ store, paths: paths(home) as never, epoch: () => 3, log: silentLogger, background: new InlineBackground(store.db) });
      replicator.start();
      store.threads.insert(thread("thr_01ARZ3NDEKTSV4RRFFQ69G5FB1", 1));
      const raw = await replicator.snapshotJson();
      const parsed = JSON.parse(raw.json) as ReplicaSnapshot;
      expect(parsed.epoch).toBe(3);
      expect(parsed.tables.threads.map((t) => (t as Thread).id)).toEqual(["thr_01ARZ3NDEKTSV4RRFFQ69G5FB1"]);
      expect(parsed.files).toEqual([]);
      replicator.stop();
    } finally {
      store.close();
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("the snapshot is read in pieces that join into its JSON, and kept no longer than it is read", async () => {
    const home = mkdtempSync(join(tmpdir(), "cophyla-test-replica-"));
    const store = new Store(":memory:");
    store.migrate();
    try {
      const replicator = new Replicator({ store, paths: paths(home) as never, epoch: () => 3, log: silentLogger, background: new InlineBackground(store.db) });
      // two-unit characters all through, at both parities, so a cut falls inside one; quotes and backslashes grow in the frame
      store.kv.put("talk", "a", { text: "\u{1F600}".repeat(400_000) });
      store.kv.put("talk", "b", { text: "x" + "\u{1F600}".repeat(400_000) });
      store.kv.put("talk", "c", { text: '"\\'.repeat(200_000) });
      const whole = JSON.parse((await replicator.snapshotJson()).json) as ReplicaSnapshot;
      const read = (id: string, pieces: number) => {
        let text = "";
        for (let n = 0; n < pieces; n++) {
          // as the link carries it: a piece cut inside a character survives the frame
          const frame = JSON.stringify(replicator.readSnapshot("node_b", id, n));
          expect(Buffer.byteLength(frame)).toBeLessThan(2 * 1024 * 1024);
          text += (JSON.parse(Buffer.from(frame, "utf8").toString("utf8")) as { text: string }).text;
        }
        return JSON.parse(text) as ReplicaSnapshot;
      };

      // none for a node that is no attached backup
      await expect(replicator.openSnapshot("node_b")).rejects.toThrow(/link ended/);
      replicator.attach({ id: "node_b", notify: () => true });
      const a = await replicator.openSnapshot("node_b");
      expect(a.pieces).toBeGreaterThan(3);
      expect(read(a.id, a.pieces)).toEqual(whole);
      // its last piece was read: it is gone
      expect(replicator.reading).toBe(0);
      expect(() => replicator.readSnapshot("node_b", a.id, 0)).toThrow(/no such snapshot/);

      // another takes the place of one half read, and is no one else's
      const b = await replicator.openSnapshot("node_b");
      replicator.readSnapshot("node_b", b.id, 0);
      const c = await replicator.openSnapshot("node_b");
      expect(replicator.reading).toBe(1);
      expect(() => replicator.readSnapshot("node_b", b.id, 1)).toThrow(/no such snapshot/);
      expect(() => replicator.readSnapshot("node_c", c.id, 0)).toThrow(/no such snapshot/);
      expect(() => replicator.readSnapshot("node_b", c.id, c.pieces)).toThrow(/no piece/);
      // the link's end takes it, and one whose link ended while the tables were read is never kept
      replicator.detach("node_b");
      expect(replicator.reading).toBe(0);
      replicator.attach({ id: "node_b", notify: () => true });
      const late = replicator.openSnapshot("node_b");
      replicator.detach("node_b");
      replicator.attach({ id: "node_b", notify: () => true });
      await expect(late).rejects.toThrow(/link ended/);
      expect(replicator.reading).toBe(0);
      replicator.stop();
    } finally {
      store.close();
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("after a sync that failed, nothing is applied and none is tried for a while; then one is, and the writes go on", async () => {
    const home = mkdtempSync(join(tmpdir(), "cophyla-test-replica-"));
    const store = new Store(":memory:");
    store.migrate();
    let now = 1_000_000;
    let fetched = 0;
    let answer: () => Promise<ReplicaSnapshot> = () => Promise.reject(new Error("no answer"));
    const empty = (seq: number): ReplicaSnapshot => ({ epoch: 1, seq, tables: { threads: [], messages: [], tasks: [], workspaces: [], kv: [] }, files: [] });
    const replica = new Replica({
      store,
      paths: paths(home) as never,
      selfNode: "node_01ARZ3NDEKTSV4RRFFQ69G5FAV",
      rescan: async () => {},
      fetchSnapshot: () => {
        fetched++;
        return answer();
      },
      now: () => now,
      log: silentLogger,
    });
    const w = (seq: number): ReplicaWrite => ({ epoch: 1, seq, table: "threads", op: "upsert", row: thread(`thr_01ARZ3NDEKTSV4RRFFQ69G5F${String(seq).padStart(2, "0")}`, seq) });
    try {
      answer = () => Promise.resolve(empty(5));
      await replica.sync();
      expect(replica.position).toEqual({ epoch: 1, seq: 5 });
      expect(fetched).toBe(1);

      // a gap, and the snapshot it asks for fails with a write held meanwhile
      answer = () => Promise.reject(new Error("no answer"));
      replica.onWrite(w(9));
      replica.onWrite(w(10));
      await Bun.sleep(5);
      expect(fetched).toBe(2);
      // each of these asked the primary to read its tables whole, again and again; and 6, which
      // follows on from where this one is, may be another run's: the ones before it are unknown
      for (const seq of [11, 12, 6]) replica.onWrite(w(seq));
      await Bun.sleep(5);
      expect(fetched).toBe(2);
      expect(replica.position).toEqual({ epoch: 1, seq: 5 });
      expect(store.threads.dump()).toEqual([]);

      // later the next write asks again, and from there they are applied
      now += SYNC_RETRY_MS;
      answer = () => Promise.resolve(empty(13));
      replica.onWrite(w(13));
      await Bun.sleep(5);
      expect(fetched).toBe(3);
      expect(replica.position).toEqual({ epoch: 1, seq: 13 });
      replica.onWrite(w(14));
      expect(replica.position.seq).toBe(14);
      expect(store.threads.dump().length).toBe(1);
      expect(fetched).toBe(3);
    } finally {
      store.close();
      rmSync(home, { recursive: true, force: true });
    }
  });
});
