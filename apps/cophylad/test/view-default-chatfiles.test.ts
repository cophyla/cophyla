// Files attached to a message for an agent, in the default view, with no page around them: the
// machine a chat's agent works on and whether it takes files; what a message starts with; and
// the composer's part: a file from this device uploaded a piece at a time and sent on to the
// agent's machine, one the desktop app knows the path of sent from where it is, one already on
// the agent's machine left where it is, and Send waiting until every file is there, then the
// message going with their paths first. A file that fails holds the message back; one taken
// off on its way stops; a big one through the relay waits for the user's word.

import { describe, expect, test } from "bun:test";
import { ACCESS_PRESETS } from "@cophyla/protocol";
import type { Client, Node, ClientSession as Session, Transfer } from "@cophyla/protocol";
import { apply, initialState } from "../views/default/model.ts";
import type { HostReady, SessionCard, ViewState } from "../views/default/model.ts";
import { CHAT, ChatFiles, chatNode, closedWords, fileWords, pathsPrefix } from "../views/default/chatfiles.ts";
import type { ChatFilesUi, ChatRpc, PickedFile } from "../views/default/chatfiles.ts";

/** The host's refusal of a request its own app does not know, as rpc.ts's ViewRpcError carries it. */
/** A file as a page hands it over (Bun's own `File` reads the same, though its types name no `slice`). */
function picked(parts: (string | Uint8Array)[], name: string, opts?: { type?: string }): PickedFile {
  return new File(parts, name, opts) as unknown as PickedFile;
}

function unknownMethod(method: string): Error {
  return Object.assign(new Error(`unknown method ${method}`), { code: "unsupported" });
}

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const LAPTOP = "node_01ARZ3NDEKTSV4RRFFQ69G5FAW";
const OLD = "node_01ARZ3NDEKTSV4RRFFQ69G5FAY";
const SESSION = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB2";
const ON_DESK = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB3";
const ON_OLD = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB4";
const ASSISTANT = "sess_01ARZ3NDEKTSV4RRFFQ69G5FB5";

function node(id: string, name: string, over: Partial<Node> = {}, files = true): Node {
  return { id, name, role: "secondary", status: "online", via: "direct", platform: "windows", scope: { kind: "machine" }, capabilities: { brain: false, harnesses: ["claude"], voice: { wake: false, stt: false, tts: false }, remote: false, ...(files ? { files: true } : {}) }, versions: { platform: "0.33.0", protocol: 1 }, lastSeen: 0, ...over } as Node;
}

function session(id: string, nodeId: string, title: string): SessionCard {
  return { session: { id, node: nodeId, harness: "claude", cwd: "C:\\D\\web", title, status: "idle" } as Session } as SessionCard;
}

/** A phone's view: connected to the desk, the primary; a session on the laptop, one on the desk, one on a machine too old for files. */
function phone(): ViewState {
  const scopes = [...ACCESS_PRESETS.full.scopes];
  const client: Client = { id: "cli_01ARZ3NDEKTSV4RRFFQ69G5FB7", kind: "controller", node: DESK, scopes, via: "relay", audio: { in: false, out: false }, connectedAt: 1 } as Client;
  const ready: HostReady = { client, node: DESK, protocolVersion: 1, platformVersion: "0.33.0", view: { id: "default", name: "Chat", entry: "index.html", default: true, source: "builtin" }, scopes };
  const state = initialState();
  apply(state, { type: "host.ready", params: ready });
  apply(state, { type: "host.state", params: { connected: true } });
  apply(state, { type: "nodes", nodes: [node(DESK, "Desk", { role: "primary" }), node(LAPTOP, "Laptop"), node(OLD, "Studio", {}, false)] });
  state.sessions.set(SESSION, session(SESSION, LAPTOP, "web-review"));
  state.sessions.set(ON_DESK, session(ON_DESK, DESK, "fauna"));
  state.sessions.set(ON_OLD, session(ON_OLD, OLD, "old"));
  return state;
}

interface Call {
  method: string;
  params: Record<string, unknown>;
}

/** A composer's controller over a fake node: uploads come whole in the pieces sent, transfers start queued. */
function harness(state: ViewState, opts: { pathsOf?: (files: PickedFile[]) => Promise<string[]>; start?: (p: Record<string, unknown>) => unknown } = {}) {
  const calls: Call[] = [];
  const sent: { owner: string; typed: string; prefix: string }[] = [];
  const failures: string[] = [];
  const files: ChatFilesUi = new Map();
  let n = 0;
  const received = new Map<string, number>();
  const rpc = {
    request: async (method: string, params: Record<string, unknown>) => {
      calls.push({ method, params });
      if (method === "transfer.upload") {
        const id = (params["upload"] as string | undefined) ?? `upl_${++n}`;
        const got = (received.get(id) ?? 0) + Buffer.from(params["data"] as string, "base64").length;
        received.set(id, got);
        const whole = got === params["size"];
        return { upload: id, received: got, ...(whole ? { node: DESK, path: `C:\\Users\\me\\.cophyla\\data\\uploads\\${id}\\${params["name"] as string}` } : {}) };
      }
      if (method === "transfer.start") {
        if (opts.start) return opts.start(params);
        const from = params["from"] as { node: string; path: string };
        const to = params["to"] as { node: string };
        const t: Transfer = { id: `xfr_${++n}`, from, to: { node: to.node, dir: "C:\\Users\\me\\Downloads" }, kind: "file", name: from.path.split(/[\\/]/).pop()!, total: 10, bytes: 0, state: "queued", by: { kind: "user" }, startedAt: 1 };
        return { transfer: t };
      }
      return {};
    },
  } as ChatRpc;
  const c = new ChatFiles({
    rpc,
    state,
    files,
    draw: () => undefined,
    transfer: (t) => apply(state, { type: "transfer.state", params: t }),
    ...(opts.pathsOf ? { pathsOf: opts.pathsOf } : {}),
    deliver: async (owner, typed, prefix) => {
      sent.push({ owner, typed, prefix });
      return true;
    },
    fail: (prefix, e) => void failures.push(`${prefix}: ${e instanceof Error ? e.message : String(e)}`),
  });
  return { c, calls, sent, failures, files };
}

/** The transfer a file's start made, landed where the agent's machine says. */
function land(state: ViewState, id: string, path: string): void {
  const t = state.transfers.get(id)!;
  apply(state, { type: "transfer.state", params: { ...t, state: "done", bytes: t.total, to: { ...t.to, path } } });
}

const settle = () => new Promise((r) => setTimeout(r, 0));
async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !check(); i++) await settle();
  expect(check()).toBe(true);
}

describe("which machine a chat's files go to", () => {
  test("a session's own; the chat's session's, else the primary", () => {
    const state = phone();
    expect(chatNode(state, SESSION)).toBe(LAPTOP);
    expect(chatNode(state, CHAT)).toBe(DESK);
    state.sessions.set(ASSISTANT, session(ASSISTANT, LAPTOP, "chat"));
    state.assistant = { status: "idle", session: ASSISTANT };
    expect(chatNode(state, CHAT)).toBe(LAPTOP);
  });

  test("one too old for files, one offline and one lending another person's folders take none", () => {
    const state = phone();
    expect(closedWords(state, LAPTOP)).toBeUndefined();
    expect(closedWords(state, OLD)).toBe("Studio runs an older Cophyla: update it to take files");
    apply(state, { type: "nodes", nodes: [node(DESK, "Desk", { role: "primary" }), node(LAPTOP, "Laptop", { status: "offline" }), node(OLD, "Lent", { scope: { kind: "workspaces", paths: ["C:\\shared"] } })] });
    expect(closedWords(state, LAPTOP)).toBe("Laptop is offline");
    expect(closedWords(state, OLD)).toMatch(/lends folders/);
  });
});

describe("what a message with files starts with", () => {
  test("their paths, a line each, one with a space in quotes, then a blank line before the words", () => {
    expect(pathsPrefix(["C:\\Users\\me\\Downloads\\a.png", "/home/me/My Notes.md"], "what is in these?")).toBe('C:\\Users\\me\\Downloads\\a.png\n"/home/me/My Notes.md"\n\n');
    expect(pathsPrefix(["/tmp/a.png"], "  ")).toBe("/tmp/a.png");
    expect(pathsPrefix([], "hi")).toBe("");
  });
});

describe("files attached in a composer", () => {
  test("one from a phone is uploaded a piece at a time, sent on, and the message waits for it, then goes with its path first", async () => {
    const state = phone();
    const h = harness(state);
    const bytes = new Uint8Array(4 * 1024 * 1024).fill(7);
    h.c.pick(SESSION, [picked([bytes], "IMG_2041.jpg", { type: "image/jpeg" })]);
    const l = h.files.get(SESSION)!;
    expect(l.node).toBe(LAPTOP);
    await until(() => l.files[0]?.transfer !== undefined);
    const uploads = h.calls.filter((x) => x.method === "transfer.upload");
    expect(uploads.length).toBe(3);
    expect(uploads.map((x) => x.params["at"])).toEqual([0, 1.5 * 1024 * 1024, 3 * 1024 * 1024]);
    expect(uploads[0]!.params["upload"]).toBeUndefined();
    expect(uploads[1]!.params["upload"]).toBe("upl_1");
    const start = h.calls.find((x) => x.method === "transfer.start")!;
    expect(start.params).toEqual({ from: { node: DESK, path: "C:\\Users\\me\\.cophyla\\data\\uploads\\upl_1\\IMG_2041.jpg" }, to: { node: LAPTOP }, reason: "attached to a message for web-review" });
    expect(fileWords(state, l, l.files[0]!)).toBe("waiting to go to Laptop");
    // Send before it landed: nothing goes yet
    expect(h.c.submit(SESSION, "what is in this photo?")).toBe(true);
    expect(h.c.waiting(SESSION)).toBe(true);
    expect(h.sent).toEqual([]);
    land(state, l.files[0]!.transfer!, "C:\\Users\\me\\Downloads\\IMG_2041.jpg");
    h.c.sync();
    expect(h.sent).toEqual([{ owner: SESSION, typed: "what is in this photo?", prefix: "C:\\Users\\me\\Downloads\\IMG_2041.jpg\n\n" }]);
    await settle();
    expect(h.files.has(SESSION)).toBe(false);
    expect(h.c.waiting(SESSION)).toBe(false);
  });

  test("with none attached, Send is the composer's own", () => {
    const h = harness(phone());
    expect(h.c.submit(SESSION, "hello")).toBe(false);
  });

  test("a file the desktop app knows the path of is sent from there; one on the agent's machine stays where it is and goes at once", async () => {
    const state = phone();
    const h = harness(state, { pathsOf: async (files) => files.map((f) => `C:\\Users\\me\\Pictures\\${f.name}`) });
    h.c.pick(SESSION, [picked(["x"], "shot.png")]);
    await until(() => h.calls.some((x) => x.method === "transfer.start"));
    expect(h.calls.some((x) => x.method === "transfer.upload")).toBe(false);
    expect(h.calls.find((x) => x.method === "transfer.start")!.params["from"]).toEqual({ node: DESK, path: "C:\\Users\\me\\Pictures\\shot.png" });
    // to a session on the desk itself: nothing to send, the path is right there
    h.c.paths(ON_DESK, DESK, ["C:\\D\\fauna\\data set.csv"]);
    expect(h.calls.filter((x) => x.method === "transfer.start").length).toBe(1);
    expect(h.c.submit(ON_DESK, "")).toBe(true);
    expect(h.sent).toEqual([{ owner: ON_DESK, typed: "", prefix: '"C:\\D\\fauna\\data set.csv"' }]);
  });

  test("a pasted picture the app has no path for is uploaded", async () => {
    const state = phone();
    const h = harness(state, { pathsOf: async () => [""] });
    h.c.pick(CHAT, [picked(["png"], "image.png")]);
    await until(() => h.calls.some((x) => x.method === "transfer.start"));
    expect(h.calls.filter((x) => x.method === "transfer.upload").length).toBe(1);
    expect(h.calls.find((x) => x.method === "transfer.start")!.params["to"]).toEqual({ node: DESK });
  });

  test("a file that did not come holds the message back and says why; taking it off lets the rest go", async () => {
    const state = phone();
    const h = harness(state);
    h.c.paths(SESSION, DESK, ["C:\\a.txt", "C:\\b.txt"]);
    const l = h.files.get(SESSION)!;
    await until(() => l.files.every((f) => f.transfer !== undefined));
    const [a, b] = l.files;
    const t = state.transfers.get(b!.transfer!)!;
    apply(state, { type: "transfer.state", params: { ...t, state: "failed", error: "Laptop went offline" } });
    land(state, a!.transfer!, "D:\\Downloads\\a.txt");
    h.c.submit(SESSION, "compare them");
    expect(h.sent).toEqual([]);
    expect(h.failures).toEqual(["send: a file did not reach the agent's machine: take it off, or attach it again"]);
    expect(fileWords(state, l, b!)).toBe("Laptop went offline");
    h.c.remove(SESSION, b!.key);
    h.c.submit(SESSION, "compare them");
    expect(h.sent).toEqual([{ owner: SESSION, typed: "compare them", prefix: "D:\\Downloads\\a.txt\n\n" }]);
  });

  test("one taken off on its way stops; Cancel leaves the message unsent", async () => {
    const state = phone();
    const h = harness(state);
    h.c.paths(SESSION, DESK, ["C:\\big.iso"]);
    const l = h.files.get(SESSION)!;
    await until(() => l.files[0]?.transfer !== undefined);
    h.c.submit(SESSION, "look");
    h.c.cancelWait(SESSION);
    expect(h.c.waiting(SESSION)).toBe(false);
    const id = l.files[0]!.transfer!;
    h.c.remove(SESSION, l.files[0]!.key);
    expect(h.calls.at(-1)).toEqual({ method: "transfer.cancel", params: { id } });
    expect(h.files.has(SESSION)).toBe(false);
  });

  test("a big one through the relay waits for the user's word, then goes with it", async () => {
    const state = phone();
    let asked = 0;
    const h = harness(state, {
      start: (p) => (++asked === 1 ? { confirm: { bytes: 3 * 1024 ** 3, relayHops: [LAPTOP] } } : { transfer: { id: "xfr_big", from: p["from"], to: { node: LAPTOP, dir: "/home/me/Downloads" }, kind: "file", name: "big.iso", total: 1, bytes: 0, state: "queued", by: { kind: "user" }, startedAt: 1 } }),
    });
    h.c.paths(SESSION, DESK, ["C:\\big.iso"]);
    const l = h.files.get(SESSION)!;
    await until(() => l.files[0]?.confirm !== undefined);
    expect(fileWords(state, l, l.files[0]!)).toBe("3.0 GB through the Cophyla server's relay");
    h.c.relayOk(SESSION, l.files[0]!.key);
    await until(() => l.files[0]?.transfer === "xfr_big");
    expect(h.calls.filter((x) => x.method === "transfer.start").at(-1)!.params["relayOk"]).toBe(true);
  });

  test("a machine too old for files takes none, and an app too old for uploads says to update it", async () => {
    const state = phone();
    const h = harness(state);
    h.c.paths(ON_OLD, DESK, ["C:\\a.txt"]);
    expect(h.files.has(ON_OLD)).toBe(false);
    expect(h.failures).toEqual(["attach: Studio runs an older Cophyla: update it to take files"]);
    const old = harness(state);
    (old.c as unknown as { d: { rpc: ChatRpc } }).d.rpc = { request: async () => Promise.reject(unknownMethod("transfer.upload")) } as ChatRpc;
    old.c.pick(SESSION, [picked(["x"], "a.txt")]);
    const l = old.files.get(SESSION)!;
    await until(() => l.files[0]?.error !== undefined);
    expect(l.files[0]!.error).toBe("update the app to attach files from this device");
  });
});
