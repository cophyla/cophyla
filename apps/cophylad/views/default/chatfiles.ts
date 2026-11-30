// Files attached to a message for an agent: in a session's chat, or in Cophyla's own chat,
// whose session runs on the primary. Whatever the device, each file goes to the machine the
// agent works on as soon as it is attached, by the transfers every machine has
// (`transfer.start`), into that machine's Downloads folder. A file the desktop app can say the
// path of (a drop from the desktop, a row of Files, a file picked in the app on Windows) is
// sent from where it is; one already on the agent's machine stays where it is. A file from a
// phone or a browser, which no transfer could pull from, is uploaded first, a piece at a time,
// to the machine the app is connected to (`transfer.upload`), and sent on from there. Send waits
// until every file is there, then the message goes with their paths first, a line each, as the
// agent's machine spells them: the timeline links them, and the agent can read them.

import type { NodeId, Transfer, TransferConfirm } from "@cophyla/protocol";
import { bytesWords, dropText, machineName, sessionLabel } from "./model.ts";
import type { ViewState } from "./model.ts";
import { lastName, toBase64 } from "./attach.ts";

/** A piece of an upload: what a relayed frame takes once base64'd and sealed. */
const PIECE = 1.5 * 1024 * 1024;
/** The most an upload from a phone or a browser holds, as the node takes it. */
const UPLOAD_MAX = 1024 ** 3;
/** Files one message carries at most. */
export const CHAT_FILES_MAX = 10;
/** Whose composer: a session's id, or Cophyla's own chat. */
export const CHAT = "chat";

/** A file from this device as the page has it (a picked, pasted or dropped `File`): its bytes read a slice at a time. */
export interface PickedFile {
  readonly name: string;
  readonly size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

/** What the composer asks its node: the host's RPC (rpc.ts). */
export interface ChatRpc {
  request<T = unknown>(method: string, params?: unknown): Promise<T>;
}

/** A file attached to a message, on its way to the agent's machine or there. */
export interface ChatFile {
  key: string;
  name: string;
  bytes?: number;
  /** An upload from this device under way: how much of it went. */
  sent?: number;
  /** Where it comes from: a path on one of the user's machines (an upload's, once it all went). */
  from?: { node: NodeId; path: string };
  /** The transfer that brings it. */
  transfer?: string;
  /** It would ride the server's relay and is big: sent only once the user says so. */
  confirm?: number;
  /** Where it is on the agent's machine: once it landed, or where it was already. */
  path?: string;
  error?: string;
}

/** What one composer has attached, and the message that waits for them. */
export interface ChatFileList {
  /** The machine they go to. */
  node: NodeId;
  files: ChatFile[];
  /** Sent once every file is there: what was typed. */
  waiting?: string;
  /** The message is on its way. */
  sending?: boolean;
}

/** Every composer's attachments, by owner (a session's id, or `chat`). */
export type ChatFilesUi = Map<string, ChatFileList>;

export interface ChatFilesDeps {
  rpc: ChatRpc;
  state: ViewState;
  files: ChatFilesUi;
  draw: () => void;
  /** A transfer's row as it was answered, before its first `transfer.state`. */
  transfer: (t: Transfer) => void;
  /** Where files picked in the app are on this computer, where the app can say (WebView2); refused elsewhere. */
  pathsOf?: (files: PickedFile[]) => Promise<string[]>;
  /** Sends what was typed, with the files' paths before it: whether it went. */
  deliver: (owner: string, typed: string, prefix: string) => Promise<boolean>;
  /** A refusal the user should see by the composer. */
  fail: (prefix: string, e: unknown) => void;
}

/** The machine a chat's agent works on: a session's own; Cophyla's chat's session, else the primary, which runs it. */
export function chatNode(state: ViewState, owner: string): NodeId | undefined {
  if (owner !== CHAT) return state.sessions.get(owner)?.session.node;
  const id = state.assistant?.session;
  const own = id !== undefined ? state.sessions.get(id)?.session.node : undefined;
  if (own !== undefined) return own;
  return [...state.nodes.values()].find((n) => n.role === "primary")?.id ?? state.node;
}

/** Why a chat's machine takes no files now, or nothing when it does. */
export function closedWords(state: ViewState, node: NodeId | undefined): string | undefined {
  if (node === undefined) return "There is no machine to send files to";
  const n = state.nodes.get(node);
  // a view that knows no machines (no nodes scope) sends to the one it reaches; that one says
  if (!n) return undefined;
  if (n.scope.kind === "workspaces") return `${n.name} lends folders of another person's machine: it takes no files`;
  if (n.capabilities.files !== true) return `${n.name} runs an older Cophyla: update it to take files`;
  if (n.status !== "online") return `${n.name} is offline`;
  return undefined;
}

/** The paths a message starts with: a line each, spelled as a dropped path is (`"…"` around one with a space). */
export function pathsPrefix(paths: readonly string[], typed: string): string {
  if (paths.length === 0) return "";
  const lines = paths.map(dropText).join("\n");
  return typed.trim() === "" ? lines : `${lines}\n\n`;
}

/** A refusal in words: an app built before uploads refuses them by name, in its own host. */
function words(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === "unsupported" && e instanceof Error && /unknown method/.test(e.message)) return "update the app to attach files from this device";
  return e instanceof Error ? e.message : String(e);
}

/** Where a file stands, as its chip says it. */
export function fileWords(state: ViewState, list: ChatFileList, f: ChatFile): string {
  if (f.error !== undefined) return f.error;
  const to = machineName(state, list.node);
  if (f.path !== undefined) return `on ${to}`;
  if (f.confirm !== undefined) return `${bytesWords(f.confirm)} through the Cophyla server's relay`;
  const t = f.transfer !== undefined ? state.transfers.get(f.transfer) : undefined;
  if (t) {
    if (t.state === "queued") return `waiting to go to ${to}`;
    if (t.state === "waiting") return `waiting for ${machineName(state, t.from.node)}`;
    return t.total > 0 ? `${Math.floor((t.bytes / t.total) * 100)}% of ${bytesWords(t.total)} to ${to}` : `going to ${to}`;
  }
  if (f.transfer !== undefined) return `going to ${to}`;
  if (f.sent !== undefined && f.bytes) return `uploading ${Math.floor((f.sent / f.bytes) * 100)}% of ${bytesWords(f.bytes)}`;
  return "getting ready…";
}

export class ChatFiles {
  private d: ChatFilesDeps;
  private n = 0;

  constructor(deps: ChatFilesDeps) {
    this.d = deps;
  }

  list(owner: string): ChatFileList | undefined {
    return this.d.files.get(owner);
  }

  /** Whether a composer has files attached, or a message waiting for them. */
  has(owner: string): boolean {
    return (this.d.files.get(owner)?.files.length ?? 0) > 0;
  }

  /** The composer's list, made for the chat's machine now; refused when it takes no files. */
  private open(owner: string): ChatFileList | undefined {
    const node = chatNode(this.d.state, owner);
    const closed = closedWords(this.d.state, node);
    if (closed !== undefined || node === undefined) {
      this.d.fail("attach", new Error(closed ?? "there is no machine to send files to"));
      return undefined;
    }
    let l = this.d.files.get(owner);
    if (!l || l.node !== node) this.d.files.set(owner, (l = { node, files: [] }));
    return l;
  }

  private add(l: ChatFileList, f: ChatFile): boolean {
    if (l.files.length >= CHAT_FILES_MAX) {
      this.d.fail("attach", new Error(`a message carries ${CHAT_FILES_MAX} files at most`));
      return false;
    }
    l.files.push(f);
    return true;
  }

  /**
   * Files picked, pasted or dropped from this device: sent from where they are when the app can
   * say (WebView2 knows a picked file's path), else uploaded first.
   */
  pick(owner: string, files: readonly PickedFile[]): void {
    const l = this.open(owner);
    if (!l || files.length === 0) return;
    const here = this.d.state.client?.node;
    const pathsOf = this.d.pathsOf;
    if (pathsOf && here !== undefined) {
      void pathsOf([...files]).then(
        (paths) => {
          // a pasted picture has no path: every file is uploaded then
          if (paths.length === files.length && paths.every((p) => p !== "")) this.paths(owner, here, paths);
          else this.upload(owner, files);
        },
        () => this.upload(owner, files),
      );
      return;
    }
    this.upload(owner, files);
  }

  private upload(owner: string, files: readonly PickedFile[]): void {
    const l = this.open(owner);
    if (!l) return;
    for (const file of files) {
      const f: ChatFile = { key: `f${++this.n}`, name: file.name || "file", bytes: file.size };
      if (!this.add(l, f)) break;
      void this.send(owner, l, f, file);
    }
    this.d.draw();
  }

  /** Paths on one of the user's machines (a desktop drop, a row of Files): sent from there; ones on the agent's machine stay where they are. */
  paths(owner: string, node: NodeId, paths: readonly string[]): void {
    const l = this.open(owner);
    if (!l) return;
    for (const path of paths) {
      const f: ChatFile = { key: `f${++this.n}`, name: lastName(path), from: { node, path } };
      if (node === l.node) f.path = path;
      if (!this.add(l, f)) break;
      if (f.path === undefined) void this.start(owner, l, f);
    }
    this.d.draw();
    this.sync();
  }

  /** An upload a piece at a time, then the transfer that sends it on from the machine it went to. */
  private async send(owner: string, l: ChatFileList, f: ChatFile, file: PickedFile): Promise<void> {
    try {
      if (file.size > UPLOAD_MAX) throw new Error("over 1 GB: drop it from the desktop app on the computer it is on instead");
      if (file.size === 0) throw new Error("it is empty");
      let sent = 0;
      let upload: string | undefined;
      f.sent = 0;
      while (sent < file.size) {
        // taken off meanwhile: nothing more goes
        if (!l.files.includes(f)) return;
        const end = Math.min(file.size, sent + PIECE);
        const piece = new Uint8Array(await file.slice(sent, end).arrayBuffer());
        const r = await this.d.rpc.request<{ upload: string; received: number; node?: string; path?: string }>("transfer.upload", { ...(upload ? { upload } : {}), name: f.name, size: file.size, at: sent, data: toBase64(piece) });
        upload = r.upload;
        f.sent = sent = r.received;
        if (r.node !== undefined && r.path !== undefined) f.from = { node: r.node, path: r.path };
        this.d.draw();
      }
      if (!f.from) throw new Error("the upload did not say where it went");
    } catch (e) {
      f.error = words(e);
      this.d.draw();
      this.sync();
      return;
    }
    await this.start(owner, l, f);
  }

  /** The transfer to the agent's machine; a big one through the relay waits for the user's word. */
  private async start(owner: string, l: ChatFileList, f: ChatFile, relayOk = false): Promise<void> {
    if (!f.from || !l.files.includes(f)) return;
    try {
      const reason = this.reason(owner);
      const r = await this.d.rpc.request<{ transfer?: Transfer; confirm?: TransferConfirm }>("transfer.start", { from: f.from, to: { node: l.node }, ...(reason ? { reason } : {}), ...(relayOk ? { relayOk: true } : {}) });
      if (r.confirm) f.confirm = r.confirm.bytes;
      else if (r.transfer) {
        delete f.confirm;
        f.transfer = r.transfer.id;
        this.d.transfer(r.transfer);
      }
    } catch (e) {
      f.error = words(e);
    }
    this.d.draw();
    this.sync();
  }

  /** What the transfer's row says it is for. */
  private reason(owner: string): string {
    if (owner === CHAT) return "attached to a message for Cophyla's chat";
    const s = this.d.state.sessions.get(owner)?.session;
    const name = s ? sessionLabel(s) : "";
    const line = `attached to a message for ${name || "an agent"}`;
    return line.length <= 120 ? line : `${line.slice(0, 119).trimEnd()}…`;
  }

  /** Send through the relay after all: the user said so. */
  relayOk(owner: string, key: string): void {
    const l = this.d.files.get(owner);
    const f = l?.files.find((x) => x.key === key);
    if (!l || !f || f.confirm === undefined) return;
    delete f.confirm;
    this.d.draw();
    void this.start(owner, l, f, true);
  }

  /** Takes a file off; one still on its way stops. */
  remove(owner: string, key: string): void {
    const l = this.d.files.get(owner);
    if (!l) return;
    const i = l.files.findIndex((f) => f.key === key);
    if (i < 0) return;
    const [f] = l.files.splice(i, 1);
    const t = f?.transfer !== undefined ? this.d.state.transfers.get(f.transfer) : undefined;
    if (f?.transfer !== undefined && (!t || t.state === "queued" || t.state === "running" || t.state === "waiting")) {
      this.d.rpc.request("transfer.cancel", { id: f.transfer }).catch(() => undefined);
    }
    if (l.files.length === 0) this.d.files.delete(owner);
    this.d.draw();
    this.sync();
  }

  /**
   * Send pressed with files attached: the message goes now when every file is there, else once
   * they are; with one that failed, nothing goes and the chip says why. False when none is
   * attached, for the composer to send as it would.
   */
  submit(owner: string, typed: string): boolean {
    const l = this.d.files.get(owner);
    if (!l || l.files.length === 0) return false;
    if (l.sending) return true;
    l.waiting = typed;
    this.d.draw();
    this.sync();
    return true;
  }

  /** The message waits no more; what was typed stays in the field. */
  cancelWait(owner: string): void {
    const l = this.d.files.get(owner);
    if (!l || l.waiting === undefined) return;
    delete l.waiting;
    this.d.draw();
  }

  /** Whether a composer's message waits for its files. */
  waiting(owner: string): boolean {
    const l = this.d.files.get(owner);
    return l?.waiting !== undefined || l?.sending === true;
  }

  /** Files that landed take their paths, and a message waiting for them goes once they all are there. */
  sync(): void {
    for (const [owner, l] of [...this.d.files]) {
      for (const f of l.files) {
        if (f.transfer === undefined || f.path !== undefined || f.error !== undefined) continue;
        const t = this.d.state.transfers.get(f.transfer);
        if (!t) continue;
        if (t.state === "done" && t.to.path !== undefined) f.path = t.to.path;
        else if (t.state === "failed") f.error = t.error ?? "it did not come";
        else if (t.state === "cancelled") f.error = "it was cancelled";
      }
      if (l.waiting === undefined) continue;
      if (l.files.some((f) => f.error !== undefined)) {
        delete l.waiting;
        this.d.fail("send", new Error("a file did not reach the agent's machine: take it off, or attach it again"));
        continue;
      }
      if (l.files.some((f) => f.path === undefined)) continue;
      const typed = l.waiting;
      delete l.waiting;
      l.sending = true;
      void this.d.deliver(owner, typed, pathsPrefix(l.files.map((f) => f.path!), typed)).then((went) => {
        delete l.sending;
        // gone with the message; one that failed keeps them, to send again
        if (went && this.d.files.get(owner) === l) this.d.files.delete(owner);
        this.d.draw();
      });
    }
  }
}
