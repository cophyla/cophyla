// The gate's vocabulary: every request name on the capability and client protocols with its
// risk class. Default policy is per risk class; `tool.run` takes the risk of the tool it
// runs. See entities.md, "Tool risk is the gate's vocabulary".

import type { LaunchMode, RiskClass } from "./entities.ts";
import { capabilityRequests } from "./capability.ts";
import { clientRequests } from "./client.ts";

export interface ActionDefinition {
  risk: RiskClass;
  /**
   * Settled by structure, never by policy: the gate allows these for any principal that is
   * entitled to them and still audits every one. Opening an ask to answer an ask would loop.
   */
  control?: true;
}

export const actions = {
  hello: { risk: "read", control: true },
  "ask.answer": { risk: "write", control: true },
  cancel: { risk: "write", control: true },

  "node.list": { risk: "read" },
  "node.promote": { risk: "exec" },
  "node.rename": { risk: "write" },
  "node.restart": { risk: "exec" },
  "profile.list": { risk: "read" },
  "profile.limits": { risk: "read" },
  "profile.update": { risk: "write" },
  "session.scope": { risk: "read" },
  "session.setScope": { risk: "write" },
  "session.list": { risk: "read" },
  "session.history": { risk: "read" },
  "session.send": { risk: "write" },
  "session.spawn": { risk: "exec" },
  "session.stop": { risk: "exec" },
  "session.closed": { risk: "read" },
  // Starts a program, as a spawn does, though nothing is typed into it.
  "session.reopen": { risk: "exec" },
  "session.wake": { risk: "exec" },
  // `exec` at most: `sessionModeRisk` says which a given mode is.
  "session.mode": { risk: "exec" },
  "session.models": { risk: "read" },
  "session.setModel": { risk: "write" },
  "session.dialogPress": { risk: "write" },
  "session.focus": { risk: "write" },
  "session.watch": { risk: "read" },
  "session.files": { risk: "read" },
  "session.git": { risk: "read" },
  "session.file": { risk: "read" },
  "session.reveal": { risk: "read" },
  "terminal.list": { risk: "read" },
  // A first prompt typed into the user's waiting CLI: a message to a session of theirs.
  "terminal.prompt": { risk: "write" },
  "terminal.spawn": { risk: "exec" },
  // Watching is a read; typing into it (`input`, `drive`) is `exec`, and so is ending it.
  "terminal.open": { risk: "read" },
  "terminal.close": { risk: "read" },
  "terminal.file": { risk: "read" },
  "terminal.folders": { risk: "read" },
  "workspace.list": { risk: "read" },
  "workspace.put": { risk: "write" },
  annotate: { risk: "write" },
  "task.list": { risk: "read" },
  "task.get": { risk: "read" },
  "task.create": { risk: "write" },
  "task.update": { risk: "write" },
  "prompt.list": { risk: "read" },
  "prompt.search": { risk: "read" },
  "prompt.read": { risk: "read" },
  "prompt.write": { risk: "write" },
  "prompt.delete": { risk: "write" },
  "memory.list": { risk: "read" },
  "memory.read": { risk: "read" },
  "memory.write": { risk: "write" },
  "memory.delete": { risk: "write" },
  "event.list": { risk: "read" },
  "event.history": { risk: "read" },
  "tool.list": { risk: "read" },
  "tool.run": { risk: "exec" },
  recall: { risk: "read" },
  "voice.speak": { risk: "write" },
  "ui.say": { risk: "write" },
  "ui.ask": { risk: "write" },
  "thread.start": { risk: "write" },
  "thread.list": { risk: "read" },
  "thread.history": { risk: "read" },
  "llm.complete": { risk: "network" },
  "compute.embed": { risk: "network" },
  "store.get": { risk: "read" },
  "store.put": { risk: "write" },
  "store.delete": { risk: "write" },
  "store.list": { risk: "read" },
  "metrics.query": { risk: "read" },
  "listener.add": { risk: "write" },
  "listener.remove": { risk: "write" },
  "listener.list": { risk: "read" },
  "brain.context": { risk: "read" },
  "assistant.state": { risk: "read" },
  "assistant.configure": { risk: "write" },
  "assistant.restart": { risk: "write" },
  // The brain's own words to the chat's own session: typed where the user's are.
  "assistant.wake": { risk: "write" },
  "metrics.subscribe": { risk: "read" },
  "metrics.unsubscribe": { risk: "read" },
  "metrics.history": { risk: "read" },
  "usage.report": { risk: "read" },
  "remote.pair": { risk: "exec" },
  "remote.invite": { risk: "exec" },
  "remote.open": { risk: "exec" },
  "remote.close": { risk: "write" },
  // A connection to the stream proxy, which itself asks for the ticket `remote.open` minted.
  "remote.pipe.open": { risk: "read", control: true },
  "remote.revoke": { risk: "write" },
  // Starting the desktop's host may install it; stopping only ends what streams.
  "remote.enable": { risk: "exec" },
  "remote.disable": { risk: "write" },
  // The door's service is installed elevated the first time, and it lets the user's own devices in unasked.
  "remote.door": { risk: "exec" },
  // A node asking for a stream page of this desktop for a viewer of its own (the node link's).
  "remote.ticket": { risk: "exec" },
  "remote.screenshot": { risk: "exec" },
  // A machine's localhost opened on another of the user's devices: what listens there is a read;
  // opening one reaches whatever serves on it, as a program on that machine could; closing ends it.
  "ports.list": { risk: "read" },
  "port.open": { risk: "exec" },
  "port.close": { risk: "write" },
  // The node link's: a node asking this machine to share a port of its own with a device of the
  // user's (asked of no one by default: the user opened it from that device), and ending it.
  "port.share": { risk: "exec" },
  "port.unshare": { risk: "write" },
  "chat.send": { risk: "write" },
  "chat.load": { risk: "read" },
  "chat.history": { risk: "read" },
  "voice.ptt": { risk: "write" },
  "voice.wakeword": { risk: "read" },
  "voice.wake": { risk: "write" },
  "voice.settings": { risk: "read" },
  "voice.configure": { risk: "write" },
  "voice.preview": { risk: "write" },
  "voice.hush": { risk: "write" },
  // Fetches an engine and its runtime from the network onto this machine.
  "voice.install": { risk: "network" },
  "view.list": { risk: "read" },
  "view.get": { risk: "read" },
  "view.files": { risk: "read" },
  "view.read": { risk: "read" },
  "view.setDefault": { risk: "write" },
  "view.stage": { risk: "read" },
  "pair.start": { risk: "write" },
  "pair.claim": { risk: "write", control: true },
  "pair.account": { risk: "write", control: true },
  "pair.browser": { risk: "write", control: true },
  "invite.redeem": { risk: "write", control: true },
  "browser.invite": { risk: "write" },
  "browser.pair": { risk: "write", control: true },
  "lan.info": { risk: "read" },
  // Opens the node to the devices on its network; turning it off only closes what is connected there.
  "lan.enable": { risk: "write" },
  "lan.disable": { risk: "write" },
  "relay.info": { risk: "read", control: true },
  "client.away": { risk: "read", control: true },
  "push.register": { risk: "write" },
  "push.unregister": { risk: "write" },
  "controller.list": { risk: "read" },
  "controller.revoke": { risk: "write" },
  "grant.invite": { risk: "write" },
  "grant.list": { risk: "read" },
  "grant.revoke": { risk: "write" },
  "grant.rekey": { risk: "write", control: true },
  "node.join": { risk: "exec" },
  "node.leave": { risk: "write" },
  "node.accountJoin": { risk: "write" },
  "guest.add": { risk: "exec" },
  "guest.list": { risk: "read" },
  "guest.join": { risk: "exec" },
  "guest.leave": { risk: "write" },
  "guest.remove": { risk: "write" },
  "node.enroll": { risk: "write", control: true },
  "direct.turn": { risk: "network", control: true },
  "account.login": { risk: "network" },
  "account.logout": { risk: "write" },
  // A vendor's key kept on this node; the audit row keeps it redacted.
  "account.apiKey": { risk: "write" },
  "backup.enable": { risk: "network" },
  "backup.disable": { risk: "write" },
  "backup.restore": { risk: "exec" },
  "direct.enable": { risk: "network" },
  "direct.disable": { risk: "write" },
  // The phone's own link moving to a data channel: signalling, settled by structure.
  "direct.info": { risk: "read", control: true },
  "direct.offer": { risk: "read", control: true },
  "update.check": { risk: "network" },
  "update.apply": { risk: "exec" },
  // Agent messaging: one agent session listing and messaging the user's others. A message to a
  // session that bypasses its prompts from one that does not is also `agent.escalate`.
  "agent.list": { risk: "read" },
  "agent.send": { risk: "write" },
  "agent.escalate": { risk: "exec" },
  // A node's Claude sessions that run without prompts taking agents' messages without their hold.
  "agents.accept": { risk: "exec" },
  // Connections to other users' terminals. Making one lets another user's agent into a
  // terminal (`exec`); an agent's own invite or acceptance always asks its user, outside the
  // gate. `connection.send` is a message out on one; `connection.deliver` one coming in.
  "connection.list": { risk: "read" },
  "connection.invite": { risk: "exec" },
  "connection.accept": { risk: "exec" },
  "connection.end": { risk: "write" },
  "connection.send": { risk: "network" },
  "connection.deliver": { risk: "write" },
  // Group chats: the app's requests, and an agent's tools as the actions they are gated as
  // (`group.read` an agent reading, `group.post` its post, `group.ack` its thumbs up). A notice
  // or gathered posts into a session is `group.deliver`, the system's.
  "group.list": { risk: "read" },
  "group.candidates": { risk: "read" },
  "group.posts": { risk: "read" },
  "group.create": { risk: "write" },
  "group.update": { risk: "write" },
  "group.post": { risk: "write" },
  "group.react": { risk: "write" },
  "group.read": { risk: "read" },
  "group.end": { risk: "write" },
  "group.delete": { risk: "write" },
  "group.member.add": { risk: "write" },
  "group.member.remove": { risk: "write" },
  "group.member.set": { risk: "write" },
  "group.ack": { risk: "write" },
  "group.deliver": { risk: "write" },
  // Photos and files in group chats: the app's upload, a photo read, a file saved to one of the
  // user's machines; an agent's post that carries photos or files into a group with other
  // people in it (`group.share`, which a built-in rule asks about unless the agent runs without
  // prompts), and its `get_file` (`group.file.get`).
  "group.upload": { risk: "write" },
  "group.photo": { risk: "read" },
  "group.file.save": { risk: "write" },
  "group.share": { risk: "network" },
  "group.file.get": { risk: "write" },
  // Agents' conversations, which the primary keeps as it routes their messages: the app reads them and marks what the user read.
  "talk.list": { risk: "read" },
  "talk.messages": { risk: "read" },
  "talk.read": { risk: "read" },
  "tracked.list": { risk: "read" },
  "tracked.dismiss": { risk: "write" },
  "tracked.mark": { risk: "write" },
  "tracker.get": { risk: "read" },
  "tracker.set": { risk: "write" },
  // Notes: the app's requests (`note.*`, `notes.*`), and an agent leaving the user one (`notify_user`, `agent.notify`).
  "note.list": { risk: "read" },
  "webtab.list": { risk: "read" },
  "webtab.open": { risk: "write" },
  "webtab.close": { risk: "write" },
  "webtab.report": { risk: "read" },
  // Where a link in an agent's chat opens: a web tab beside it, or the user's browser.
  "webtabs.get": { risk: "read" },
  "webtabs.set": { risk: "write" },
  "note.mark": { risk: "write" },
  "note.dismiss": { risk: "write" },
  "notes.get": { risk: "read" },
  "notes.set": { risk: "write" },
  "agent.notify": { risk: "write" },
  // An agent's focus: taken or ended by the agent (`agent.focus`), ended by the user (`focus.end`).
  "focus.list": { risk: "read" },
  "focus.end": { risk: "write" },
  "agent.focus": { risk: "write" },
  // Leaders: the app's requests (`lead.*`, the brain's `lead.list` too), an agent's message
  // typed as the user's into a session it leads (`agent.lead`), and its answer to such a
  // session's ask as the user (`answer_ask`, `agent.answer`). The user's promotion is the consent.
  "lead.list": { risk: "read" },
  "lead.set": { risk: "write" },
  "lead.remove": { risk: "write" },
  // Pinned agents: sessions kept for the long term, which a message turns back on once closed.
  "pin.list": { risk: "read" },
  "pin.set": { risk: "write" },
  "pin.read": { risk: "write" },
  "pin.remove": { risk: "write" },
  "pins.get": { risk: "read" },
  "pins.set": { risk: "write" },
  // The rail's sections: how the user's apps lay out their tabs, nothing an agent does.
  "section.list": { risk: "read" },
  "section.create": { risk: "write" },
  "section.update": { risk: "write" },
  "section.remove": { risk: "write" },
  "section.place": { risk: "write" },
  "agent.lead": { risk: "exec" },
  "agent.answer": { risk: "exec" },
  // A leader of a folder starting an agent there (`spawn_agent`) and ending one it leads there (`close_agent`).
  "agent.spawn": { risk: "exec" },
  "agent.close": { risk: "exec" },
  // Teammates: the app's requests; `teammate.send` an agent's message to a teammate's agent,
  // `teammate.deliver` one coming in.
  "teammate.list": { risk: "read" },
  "teammate.invite": { risk: "exec" },
  "teammate.accept": { risk: "exec" },
  "teammate.update": { risk: "exec" },
  "teammate.open": { risk: "exec" },
  "teammate.agents": { risk: "read" },
  "teammate.connect": { risk: "exec" },
  "teammate.disconnect": { risk: "write" },
  "teammate.cancel": { risk: "write" },
  "teammate.end": { risk: "write" },
  "teammate.send": { risk: "network" },
  "teammate.deliver": { risk: "write" },
  // Teams: the app's requests.
  "teams.list": { risk: "read" },
  "teams.create": { risk: "exec" },
  "teams.invite": { risk: "exec" },
  "teams.cancel": { risk: "write" },
  "teams.look": { risk: "read" },
  "teams.join": { risk: "exec" },
  "teams.decline": { risk: "write" },
  "teams.share": { risk: "exec" },
  "teams.open": { risk: "exec" },
  "teams.update": { risk: "write" },
  "teams.remove": { risk: "write" },
  "teams.role": { risk: "write" },
  "teams.leave": { risk: "write" },
  "teams.end": { risk: "write" },
  // Files and folders between the user's machines. Starting one writes on the receiving machine;
  // the sending one reads what the receiving one asks of it (the node link's `files.*`). An
  // agent's `send_file` is also `transfer.send`, which a built-in rule asks about unless the
  // agent runs without prompts.
  "transfer.start": { risk: "write" },
  // the bytes of a file the user attaches from a phone or a browser, kept on the machine the app is connected to for a transfer to send on
  "transfer.upload": { risk: "write" },
  "transfer.cancel": { risk: "write" },
  "transfer.retry": { risk: "write" },
  "transfer.dismiss": { risk: "write" },
  "transfer.list": { risk: "read" },
  "transfer.reveal": { risk: "read" },
  "transfer.send": { risk: "write" },
  "files.tree": { risk: "read" },
  "files.pipe.open": { risk: "read" },
  // A piece of a file, and an image made a photo, read on one of the user's machines for the
  // primary: for another person's Cophyla reading a file it was let read, and for a photo posted
  // from a path.
  "files.read": { risk: "read" },
  "files.photo": { risk: "read" },
  // Files between two people: an agent's file to another person's agent (`peer.file.send`, which
  // a built-in rule asks about unless the agent runs without prompts, as `transfer.send`), and one
  // coming in (`peer.file.receive`, the system's, audited), pulled into the agent's machine.
  "peer.file.send": { risk: "network" },
  "peer.file.receive": { risk: "write" },
} as const satisfies Record<string, ActionDefinition>;

export type ActionName = keyof typeof actions;

/** Compile-time check that every request on both protocols has an action entry. */
type MissingCapability = Exclude<keyof typeof capabilityRequests, ActionName>;
type MissingClient = Exclude<keyof typeof clientRequests, ActionName>;
const _missingCapability: MissingCapability extends never ? true : MissingCapability = true;
const _missingClient: MissingClient extends never ? true : MissingClient = true;
void _missingCapability;
void _missingClient;

export function actionDefinition(name: string): ActionDefinition | undefined {
  return (actions as Record<string, ActionDefinition>)[name];
}

/**
 * The risk of putting a session in a permission mode: `exec` for one that lets it do more
 * unasked than asking before each edit, `write` for manual and the stricter ones.
 */
export function sessionModeRisk(mode: LaunchMode): RiskClass {
  return mode === "default" || mode === "plan" || mode === "dontAsk" ? "write" : "exec";
}
