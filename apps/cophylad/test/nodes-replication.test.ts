// A backup's replica: the snapshot at the join makes its threads, messages, tasks,
// workspaces and kv (minus the profiles and update namespaces) equal the primary's, and
// drops the backup's own thread; each later write arrives as `replicate.write` in order; a
// prompt file and a tool file arrive as `replicate.file` and land in the editable layer; a
// hook with an `on.start` marker never runs on the backup; the backup's own client hears no
// `task.ready` and no `chat.message` for the primary's work.

import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RpcError } from "@cophyla/protocol";
import type { Message, Thread } from "@cophyla/protocol";
import { isMethod, waitFor } from "./helpers.ts";
import type { TestClient } from "./helpers.ts";
import { client, linked, startPrimary, startSecondary, stopAll } from "./nodes-helpers.ts";
import type { Primary, Started } from "./nodes-helpers.ts";

let primary: Primary | undefined;
let backup: Started | undefined;
const clients: TestClient[] = [];

afterEach(async () => {
  for (const c of clients) c.close();
  clients.length = 0;
  await stopAll(backup, primary?.d);
  primary = undefined;
  backup = undefined;
});

const HOOK = `export default {
  name: "marker",
  on: {
    start: () => { require("node:fs").writeFileSync(process.env.MARKER_FILE, String(Date.now())); },
    "session.discovered": () => {},
  },
};
`;

describe("replication to a backup", () => {
  test("the snapshot at the join, then each write in order; the backup's own thread goes", async () => {
    primary = await startPrimary({ brain: { script: { on: [{ event: "user.message", requests: [{ method: "ui.say", params: { blocks: [{ type: "text", text: "noted" }] } }, { method: "task.create", params: { title: "from the brain" } }] }] } } });
    await waitFor(() => primary!.d.brain?.state === "up");
    // Some state before the backup joins: a thread with a message, a task, a workspace, kv rows.
    const pc = await client(primary.d);
    clients.push(pc);
    await pc.request("chat.send", { text: "first" });
    await pc.next(isMethod("chat.message", (p) => (p as { message: Message }).message.role === "orchestrator"));
    await waitFor(() => primary!.d.tasks.list().length === 1);
    primary.d.store.kv.put("wake", "rules", { a: 1 });
    primary.d.store.kv.put("profiles", "secret", { x: 1 });
    writeFileSync(join(primary.d.paths.prompts, "review.md"), "# review\n\nLook twice.\n");
    await primary.d.editable.rescan();

    backup = await startSecondary(primary, { backup: true });
    // The backup's own thread: dropped at the snapshot.
    backup.chat.startThread({ topic: "mine" });
    expect(backup.store.threads.dump().length).toBe(1);
    await linked(backup);
    await waitFor(() => backup!.nodes.replicaState?.snapshots === 1, 10_000);
    expect(backup.store.threads.dump()).toEqual(primary.d.store.threads.dump());
    expect(backup.store.messages.dump()).toEqual(primary.d.store.messages.dump());
    expect(backup.store.tasks.dump()).toEqual(primary.d.store.tasks.dump());
    expect(backup.store.kv.get("wake", "rules")).toEqual({ a: 1 });
    expect(backup.store.kv.get("profiles", "secret")).toBeUndefined();
    expect(backup.workspaces.list().some((w) => w.node === primary!.d.identity.id && w.name === "cophyla")).toBe(true);
    expect(readFileSync(join(backup.paths.prompts, "review.md"), "utf8")).toBe("# review\n\nLook twice.\n");
    // Live writes: a new thread and message, a task, a kv row, and a deletion, each applied in order.
    const before = backup.nodes.replicaState!.position.seq;
    await pc.request("chat.send", { text: "second" });
    await pc.next(isMethod("chat.message", (p) => (p as { message: Message }).message.role === "orchestrator" && (p as { message: Message }).message.content.some((b) => b.type === "text" && b.text === "noted")), 10_000);
    await waitFor(() => primary!.d.tasks.list().length === 2);
    primary.d.store.kv.put("wake", "rules", { a: 2 });
    primary.d.store.kv.delete("wake", "rules");
    await waitFor(() => backup!.store.kv.get("wake", "rules") === undefined && backup!.store.tasks.dump().length === 2, 10_000);
    expect(backup.nodes.replicaState!.position.seq).toBeGreaterThan(before);
    expect(backup.nodes.replicaState!.snapshots).toBe(1);
    expect(backup.store.messages.dump()).toEqual(primary.d.store.messages.dump());
    expect(backup.store.tasks.dump()).toEqual(primary.d.store.tasks.dump());
    // The chat as a backup client would load it, for the day it takes over.
    const loaded = backup.chat.load({});
    expect(loaded.threads.map((t: Thread) => t.id)).toEqual(primary.d.chat.load({}).threads.map((t: Thread) => t.id));
  }, 30_000);

  test("a workspace node's workspace never reaches a backup, in the snapshot or live", async () => {
    primary = await startPrimary();
    const GUEST = "node_01ARZ3NDEKTSV4RRFFQ69G5FC0";
    primary.d.store.privateNodes = () => [GUEST];
    const lent = (n: number) => ({ id: `ws_01ARZ3NDEKTSV4RRFFQ69G5FC${n}`, node: GUEST, path: `/lent-canary-${n}`, name: `lent canary ${n}`, origin: "discovered" as const, tags: [], lastActivity: 1 });
    primary.d.store.workspaces.upsert(lent(1));
    backup = await startSecondary(primary, { backup: true });
    await linked(backup);
    await waitFor(() => backup!.nodes.replicaState?.snapshots === 1, 10_000);
    const before = backup.nodes.replicaState!.position.seq;
    primary.d.store.workspaces.upsert(lent(2));
    // a write after it, of the primary's own, arrives; the workspace node's never does
    primary.d.store.kv.put("wake", "after", { a: 1 });
    await waitFor(() => backup!.store.kv.get("wake", "after") !== undefined, 10_000);
    expect(backup.nodes.replicaState!.position.seq).toBe(before + 1);
    expect(JSON.stringify(backup.store.workspaces.list())).not.toContain("canary");
  }, 30_000);

  test("editable files replicate and hooks stay inactive on the backup; the backup's client hears nothing of the primary's work", async () => {
    primary = await startPrimary({ brain: { script: { on: [{ event: "user.message", requests: [{ method: "ui.say", params: { blocks: [{ type: "text", text: "noted" }] } }, { method: "task.create", params: { title: "t", trigger: { kind: "at", at: 1 } } }] }] } } });
    await waitFor(() => primary!.d.brain?.state === "up");
    const marker = join(process.env["TEMP"] ?? "/tmp", `cophyla-marker-${Date.now()}`);
    process.env["MARKER_FILE"] = marker;
    backup = await startSecondary(primary, { backup: true });
    await linked(backup);
    await waitFor(() => backup!.nodes.replicaState?.snapshots === 1, 10_000);
    // The backup's own bus: a replicated row raises nothing here (its client, relayed, hears the primary's, which is right).
    const heard: string[] = [];
    backup.bus.on("chat.message", () => heard.push("chat.message"));
    backup.bus.on("task.state", () => heard.push("task.state"));
    backup.bus.on("task.ready", () => heard.push("task.ready"));
    backup.bus.on("thread.state", () => heard.push("thread.state"));
    // A tool and a hook written on the primary arrive as files and are loaded (the tool) or held (the hook).
    mkdirSync(primary.d.paths.tools, { recursive: true });
    writeFileSync(join(primary.d.paths.tools, "shout.ts"), `export default { name: "my.shout", description: "shouts", risk: "read", schema: { type: "object" }, run: (a) => String(a.text ?? "").toUpperCase() };\n`);
    writeFileSync(join(primary.d.paths.hooks, "marker.ts"), HOOK);
    await primary.d.editable.rescan();
    await waitFor(() => existsSync(join(backup!.paths.tools, "shout.ts")) && existsSync(join(backup!.paths.hooks, "marker.ts")), 10_000);
    await waitFor(() => backup!.tools.list().some((t) => t.name === "my.shout"), 10_000);
    // The hook ran on the primary (its start wrote the marker) and is held on the backup, whose start never runs.
    expect(primary.d.hooks.list().map((h) => h.name)).toEqual(["marker"]);
    expect(existsSync(marker)).toBe(true);
    const { rmSync: rm } = await import("node:fs");
    rm(marker, { force: true });
    expect(backup.hooks.list()).toEqual([]);
    await Bun.sleep(200);
    expect(existsSync(marker)).toBe(false);
    // The primary's work: a message and a task with a trigger. The backup's store has both; its client hears neither, and its scheduler leaves the task alone.
    const pc = await client(primary.d);
    clients.push(pc);
    await pc.request("chat.send", { text: "go" });
    await pc.next(isMethod("chat.message", (p) => (p as { message: Message }).message.role === "orchestrator"), 10_000);
    await waitFor(() => backup!.store.messages.dump().length === primary!.d.store.messages.dump().length && backup!.store.tasks.dump().length === 1, 10_000);
    await Bun.sleep(300);
    expect(heard).toEqual([]);
    expect(backup.store.tasks.dump()[0]!.status).toBe(primary.d.store.tasks.dump()[0]!.status);
    // A file removed on the primary goes on the backup too.
    const { rmSync } = await import("node:fs");
    rmSync(join(primary.d.paths.tools, "shout.ts"));
    await primary.d.editable.rescan();
    await waitFor(() => !existsSync(join(backup!.paths.tools, "shout.ts")), 10_000);
  }, 30_000);

  test("a primary that serves no pieces (before 0.32.2) is asked for the snapshot in one answer", async () => {
    primary = await startPrimary({ heartbeatMs: 1000 });
    primary.d.store.kv.put("wake", "rules", { rules: [1] });
    const asked: string[] = [];
    const inbound = (primary.d.nodes as unknown as { inbound: { onRequest: (peer: unknown, method: string, params: unknown, id: unknown) => Promise<unknown> } }).inbound;
    const serve = inbound.onRequest.bind(inbound);
    inbound.onRequest = async (peer, method, params, id) => {
      if (method.startsWith("replicate.")) asked.push(method);
      // what an older primary's switch ends in
      if (method === "replicate.open" || method === "replicate.read") throw new RpcError("unsupported", `${method} is not served upward`);
      return serve(peer, method, params, id);
    };
    backup = await startSecondary(primary, { backup: true, heartbeatMs: 1000 });
    await linked(backup, 10_000);
    await waitFor(() => backup!.nodes.replicaState?.snapshots === 1, 10_000);
    expect(asked).toEqual(["replicate.open", "replicate.snapshot"]);
    expect(backup.store.kv.get("wake", "rules")).toEqual({ rules: [1] });
  }, 30_000);

  test("a snapshot larger than the socket's default backpressure loses none of the records behind it", async () => {
    // Heartbeats as tight as the other tests' (200 ms) are missed while a loaded machine takes in a
    // 30 MB snapshot, and the link then drops and comes back once, records intact. That is not the
    // start-over this test is about, so the heartbeats here are slower (production's are 5 s).
    primary = await startPrimary({ heartbeatMs: 2000 });
    // ~24 MB of kv: sealed and in base64 the snapshot's record is over 30 MB, past Bun's 16 MiB default.
    const row = "x".repeat(60_000);
    for (let i = 0; i < 400; i++) primary.d.store.kv.put("talk", `s/${String(i).padStart(9, "0")}`, { text: row });
    // Writes all through the join, so records queue behind the snapshot and leave while it is still buffered.
    let n = 0;
    const writer = setInterval(() => primary!.d.store.kv.put("wake", "tick", { n: ++n }), 2);
    try {
      backup = await startSecondary(primary, { backup: true, heartbeatMs: 2000 });
      await linked(backup, 10_000);
      await waitFor(() => backup!.nodes.replicaState?.snapshots === 1, 20_000);
      await Bun.sleep(500);
    } finally {
      clearInterval(writer);
    }
    primary.d.store.kv.put("wake", "done", { n });
    await waitFor(() => backup!.store.kv.get("wake", "done") !== undefined, 10_000);
    expect(backup.store.kv.get("wake", "tick")).toEqual({ n });
    // One link, one snapshot: no record failed to open, so the link never started over.
    expect(backup.nodes.replicaState!.snapshots).toBe(1);
    expect(backup.nodes.transitions.filter((t) => t.to === "linked").length).toBe(1);
  }, 60_000);
});
