// The files attached to a message for an agent, as the composer draws them (chatfiles.ts holds
// them): the paperclip beside the field, and the strip over the composer with each file and
// where it stands, and the line while the message waits for them.

import { machineName } from "./model.ts";
import type { ViewState } from "./model.ts";
import { actionButton, el, reconcile, setData, setHidden, setText } from "./render.ts";
import { chatNode, closedWords, fileWords } from "./chatfiles.ts";
import type { ChatFile, ChatFileList, ChatFilesUi } from "./chatfiles.ts";

/** The paperclip beside a message field, and the picker it opens. */
export function createChatAttach(): HTMLElement[] {
  const button = actionButton("chat-attach", "", "chat-attach");
  button.type = "button";
  button.append(el("span", "chat-attach-mark"));
  const pick = el("input", "chat-pick");
  pick.type = "file";
  pick.multiple = true;
  pick.hidden = true;
  return [button, pick];
}

/** The paperclip as things stand: live while the field is, and the chat's machine takes files. */
export function renderChatAttach(form: HTMLElement, state: ViewState, owner: string | undefined, live: boolean): void {
  const button = form.querySelector<HTMLButtonElement>(".chat-attach");
  if (!button) return;
  const node = owner !== undefined ? chatNode(state, owner) : undefined;
  setHidden(button, !state.scopes.includes("terminal"));
  const closed = owner === undefined ? "Nothing to attach to here" : closedWords(state, node);
  button.disabled = !live || !state.connected || closed !== undefined;
  const words = closed ?? `Attach files: they go to ${node !== undefined ? machineName(state, node) : "the agent's machine"} first, and the message starts with where they are there`;
  if (button.title !== words) {
    button.title = words;
    button.setAttribute("aria-label", words);
  }
  setData(button, "owner", owner ?? "");
}

/** The strip over the composer: the files attached for the message shown, each with where it stands, and whether the message waits for them. */
export function renderChatFiles(root: HTMLElement, state: ViewState, files: ChatFilesUi, owner: string | undefined, before: Element | null): void {
  let box = root.querySelector<HTMLElement>(":scope > .chat-files");
  if (!box) {
    box = el("div", "chat-files");
    const note = el("p", "chat-files-note");
    note.append(el("span", "chat-files-words"), actionButton("chat-files-cancel", "Cancel", "chat-files-cancel"));
    box.append(el("ul", "chat-files-list"), note);
    root.insertBefore(box, before);
  } else if (before && box.nextElementSibling !== before) root.insertBefore(box, before);
  const l = owner !== undefined ? files.get(owner) : undefined;
  setHidden(box, !l || l.files.length === 0);
  setData(box, "owner", owner ?? "");
  reconcile(box.querySelector<HTMLElement>(".chat-files-list")!, l ? [...l.files] : [], (f) => f.key, createChatFile, (li, f) => updateChatFile(li, f, state, l!));
  if (!l) return;
  const note = box.querySelector<HTMLElement>(".chat-files-note")!;
  setHidden(note, l.waiting === undefined && l.sending !== true);
  const left = l.files.filter((f) => f.path === undefined).length;
  setText(note.querySelector(".chat-files-words")!, left === 0 || l.sending ? "Sending…" : `Sends once ${left === 1 ? "the file is" : `${left} files are`} on ${machineName(state, l.node)}.`);
  setHidden(note.querySelector<HTMLElement>(".chat-files-cancel")!, l.waiting === undefined);
}

function createChatFile(): HTMLElement {
  const li = el("li", "chat-file");
  const x = actionButton("chat-file-x", "×", "chat-file-remove");
  li.append(el("span", "chat-file-mark"), el("span", "chat-file-name"), el("span", "chat-file-words"), actionButton("chat-file-relay", "Send it", "chat-file-relay"), x);
  return li;
}

function updateChatFile(li: HTMLElement, f: ChatFile, state: ViewState, l: ChatFileList): void {
  setData(li, "key", f.key);
  setData(li, "state", f.error !== undefined ? "error" : f.path !== undefined ? "there" : "going");
  setText(li.querySelector(".chat-file-name")!, f.name);
  setText(li.querySelector(".chat-file-words")!, fileWords(state, l, f));
  const relay = li.querySelector<HTMLButtonElement>(".chat-file-relay")!;
  setHidden(relay, f.confirm === undefined);
  setData(relay, "key", f.key);
  relay.title = "It counts against what the relay carries for you";
  const x = li.querySelector<HTMLButtonElement>(".chat-file-x")!;
  setData(x, "key", f.key);
  x.setAttribute("aria-label", `Take ${f.name} off`);
  x.title = `Take ${f.name} off`;
  li.title = f.path ?? f.from?.path ?? f.name;
}
