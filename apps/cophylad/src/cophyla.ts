// `cophyla`: the Cophyla commands in a terminal. A client of the running daemon on its
// loopback listener, asking to be served on this machine even while it is a node of a
// cluster; it never starts a daemon itself. The installed platform puts a launcher for it on
// the PATH beside `tether` (`<root>/bin/cophyla`, `cophyla.cmd` on Windows).
//
//   cophyla node add <folder> [--name N] [--profile P] [--file F|-]
//       lends a folder to another person's cluster as a workspace node of it: checks the
//       folder, says what lending it means, then reads the invite that person's primary
//       minted (`cophylad invite --role hands`) from F or stdin, never the command line
//   cophyla node list
//   cophyla node join <name> [--file F|-]     a workspace node joins a cluster again
//   cophyla node leave <name>                 it leaves its cluster; what it holds stays
//   cophyla node remove <name>                it leaves, and what it held here goes
//   cophyla connections [list|invite|accept|end]
//                                             the user's agents connected to other
//                                             people's (`connection.*`, on the primary)
//   cophyla teammates [list|invite|accept|connect|disconnect|end] the user's teammates, what is shared, and agents connected
//                                             with each (`teammate.*`, on the primary)
//   cophyla invite | join | leave             as `cophylad invite | join | leave`
//   cophyla agents pins | pin | unpin | wake | send
//                                             the pinned agents, and the door a script takes to
//                                             turn a closed agent back on and message it
//                                             (`pin.*`, `session.wake`, `session.send`, on the primary)
//   cophyla agents uninstall                  takes the agents' MCP server out of every
//                                             profile, with no daemon running (the
//                                             uninstaller runs it)
//
// Each takes --home and --port as the daemon does.

import { resolve } from "node:path";
import { parseArgs } from "node:util";
import type { ClientResult } from "@cophyla/protocol";
import { call, COMMANDS, readInvite, runCommand } from "./cli.ts";
import type { Command } from "./cli.ts";
import { uninstallAgents } from "./agentmsg/uninstall.ts";

function connectionLine(c: ClientResult<"connection.list">["connections"][number]): string {
  const theirs = c.state === "pending" ? `(a code${c.expiresAt !== undefined ? `, until ${new Date(c.expiresAt).toLocaleTimeString()}` : ""})` : c.peer ? `${c.peer.user}/${c.peer.name}` : "?";
  const counts = c.state === "active" ? `${c.sent} sent, ${c.received} received${c.queued ? `, ${c.queued} waiting` : ""}` : "";
  return [c.id, c.state, c.name ?? c.session ?? "terminal", theirs, counts].join("\t");
}

/**
 * `cophyla connections [list] | invite --session S [--for LOGIN] | accept --session S [--file F|-] | end <id>`:
 * the user's agents connected to other people's. Asked of the primary, which keeps them, from
 * whichever machine it runs on; a code is read from F or stdin, never the command line.
 */
async function connectionsCommand(argv: string[]): Promise<number> {
  let verb = "";
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      options: { home: { type: "string" }, port: { type: "string" }, session: { type: "string" }, for: { type: "string" }, file: { type: "string" } },
      allowPositionals: true,
      strict: true,
    });
    verb = positionals[0] ?? "list";
    const where = { ...(values.home !== undefined ? { home: values.home } : {}), ...(values.port !== undefined ? { port: values.port } : {}) };
    // not `local`: a secondary passes the request to its primary
    const how = { name: "cophyla" };
    const session = (): string => {
      if (!values.session) throw new Error(`give the session: cophyla connections ${verb} --session <sess_…>`);
      return values.session;
    };
    switch (verb) {
      case "list": {
        const r = await call(where, "connection.list", {}, how);
        if (r.connections.length === 0) process.stdout.write("None of your agents is connected to anyone else's.\n");
        else process.stdout.write(r.connections.map(connectionLine).join("\n") + "\n");
        return 0;
      }
      case "invite": {
        const r = await call(where, "connection.invite", { session: session(), ...(values.for ? { for: values.for } : {}) }, how);
        process.stderr.write(`A code for ${r.connection.name ?? r.connection.session}, good once until ${new Date(r.invite.expiresAt).toLocaleTimeString()}${values.for ? `, for ${values.for} alone` : ""}. Give it to the other person:\n`);
        process.stdout.write(r.invite.code + "\n");
        return 0;
      }
      case "accept": {
        const code = await readInvite(values.file);
        const r = await call(where, "connection.accept", { session: session(), code: code.trim() }, how);
        process.stdout.write(`Connected to ${r.connection.peer ? `${r.connection.peer.user}/${r.connection.peer.name}` : "the other side"} (${r.connection.id}).\n`);
        return 0;
      }
      case "end": {
        const id = positionals[1];
        if (!id) throw new Error("give the connection: cophyla connections end <con_…>");
        await call(where, "connection.end", { id }, how);
        process.stdout.write(`${id} has ended at both ends.\n`);
        return 0;
      }
      default:
        process.stderr.write(`cophyla connections: no command ${verb}\n\n${HELP}`);
        return 2;
    }
  } catch (e) {
    process.stderr.write(`cophyla connections${verb ? ` ${verb}` : ""}: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
}

function teammateLine(t: ClientResult<"teammate.list">["teammates"][number]): string {
  const who = t.state === "pending" ? `(a code${t.expiresAt !== undefined ? `, until ${new Date(t.expiresAt).toLocaleString()}` : ""})` : (t.user ?? "?");
  const share = `${t.share.mode === "include" ? "shares" : "shares all but"} ${t.share.folders.map((f) => f.path).join(", ") || "nothing"}, ${t.share.open === "always" ? "always open" : "opened by hand"}`;
  const theirs = t.theirs ? `; theirs: ${t.theirs.workspaces.join(", ") || "nothing"} (${t.theirs.open === "always" ? "always open" : "opened by hand"})` : "";
  const line = [t.id, t.state, who, share + theirs].join("\t");
  const joined = (t.connections ?? []).map((c) => {
    const how = c.state === "active" ? "connected" : c.state === "declined" ? `declined${c.reason ? ` (${c.reason})` : ""}` : c.by === "us" ? "asked, waiting for their answer" : "they ask: answer in the app";
    return `  ${c.id}\t${c.session} <-> ${t.user ?? "?"}/${c.agent.name}\t${how}`;
  });
  return [line, ...joined].join("\n");
}

/**
 * `cophyla teammates [list] | invite (--folder P)… [--exclude] [--chosen] | accept (--folder P)… [--exclude] [--chosen] [--file F|-] | connect <login> --session S --agent A | disconnect <tc_…> | end <id>`:
 * the user's teammates. A folder is a path on this machine, shared with every folder under it;
 * --exclude shares every workspace but those named; --chosen opens agents by hand only. Asked
 * of the primary, which keeps them; a code is read from F or stdin, never the command line.
 * `connect` joins one of the user's agents to one of a teammate's (by its name or session in
 * their directory): at once when theirs is open, else their user is asked.
 */
async function teammatesCommand(argv: string[]): Promise<number> {
  let verb = "";
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      options: {
        home: { type: "string" },
        port: { type: "string" },
        folder: { type: "string", multiple: true },
        node: { type: "string" },
        exclude: { type: "boolean" },
        chosen: { type: "boolean" },
        file: { type: "string" },
        session: { type: "string" },
        agent: { type: "string" },
      },
      allowPositionals: true,
      strict: true,
    });
    verb = positionals[0] ?? "list";
    const where = { ...(values.home !== undefined ? { home: values.home } : {}), ...(values.port !== undefined ? { port: values.port } : {}) };
    const how = { name: "cophyla" };
    const share = async () => {
      let node = values.node;
      if (!node) await call(where, "node.list", {}, { ...how, local: true, onHello: (h) => (node = h.node) });
      if (!node) throw new Error("this machine's node is not known: give it with --node");
      const folders = (values.folder ?? []).map((f) => ({ node, path: resolve(f) }));
      if (!values.exclude && folders.length === 0) throw new Error(`name what to share: cophyla teammates ${verb} --folder <path> (or --exclude to share every workspace but those named)`);
      return { mode: values.exclude ? ("exclude" as const) : ("include" as const), folders, open: values.chosen ? ("chosen" as const) : ("always" as const) };
    };
    switch (verb) {
      case "list": {
        const r = await call(where, "teammate.list", {}, how);
        if (r.teammates.length === 0) process.stdout.write("You have no teammates yet.\n");
        else process.stdout.write(r.teammates.map(teammateLine).join("\n") + "\n");
        return 0;
      }
      case "invite": {
        const r = await call(where, "teammate.invite", { share: await share() }, how);
        process.stderr.write(`A teammate's code, good once until ${new Date(r.invite.expiresAt).toLocaleString()}. Give it to the other person:\n`);
        process.stdout.write(r.invite.code + "\n");
        return 0;
      }
      case "accept": {
        const s = await share();
        const code = await readInvite(values.file);
        const r = await call(where, "teammate.accept", { code: code.trim(), share: s }, how);
        process.stdout.write(`${r.teammate.user ?? "They"} and you are teammates (${r.teammate.id}).\n`);
        return 0;
      }
      case "connect": {
        const who = positionals[1];
        if (!who || !values.session || !values.agent) throw new Error("give the teammate, your agent and theirs: cophyla teammates connect <login> --session <sess_…> --agent <name>");
        const list = await call(where, "teammate.list", {}, how);
        const t = list.teammates.find((x) => x.state === "active" && (x.id === who || x.user?.toLowerCase() === who.toLowerCase()));
        if (!t) throw new Error(`${who} is not your teammate`);
        const dir = await call(where, "teammate.agents", { teammate: t.id, fresh: true }, how);
        const want = values.agent.toLowerCase();
        const found = [...dir.agents, ...dir.closed].find((a) => a.session === values.agent || a.name.toLowerCase() === want);
        if (!found?.session) throw new Error(`${t.user} has no agent called ${values.agent} in what they share with you`);
        const r = await call(where, "teammate.connect", { teammate: t.id, session: values.session, agent: found.session }, how);
        const c = (r.teammate.connections ?? []).find((x) => x.session === values.session && x.agent.session === found.session);
        process.stdout.write(c?.state === "active" ? `Connected: ${values.session} and ${t.user}/${found.name} may message each other (${c.id}).\n` : `Asked ${t.user}: ${found.name} is closed, so their user decides (${c?.id ?? "asked"}).\n`);
        return 0;
      }
      case "disconnect": {
        const id = positionals[1];
        if (!id) throw new Error("give the connection: cophyla teammates disconnect <tc_…>");
        const list = await call(where, "teammate.list", {}, how);
        const t = list.teammates.find((x) => (x.connections ?? []).some((c) => c.id === id));
        if (!t) throw new Error(`no connection ${id}`);
        await call(where, "teammate.disconnect", { teammate: t.id, id }, how);
        process.stdout.write(`${id} has ended at both sides.\n`);
        return 0;
      }
      case "end": {
        const id = positionals[1];
        if (!id) throw new Error("give the teammate: cophyla teammates end <tm_…>");
        await call(where, "teammate.end", { id }, how);
        process.stdout.write(`${id} has ended at both sides.\n`);
        return 0;
      }
      default:
        process.stderr.write(`cophyla teammates: no command ${verb}\n\n${HELP}`);
        return 2;
    }
  } catch (e) {
    process.stderr.write(`cophyla teammates${verb ? ` ${verb}` : ""}: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
}

/** One of the user's agents as a command names it: running, or pinned and closed. */
interface NamedAgent {
  id: string;
  name?: string;
  title?: string;
  status: string;
  pinned: boolean;
}

/** The agent `want` names: its `sess_` id, or its name, a running one before a closed one; refused when it names none, or more than one. */
export function pickAgent(agents: NamedAgent[], want: string): NamedAgent {
  const key = want.trim().toLowerCase();
  const byId = agents.find((a) => a.id.toLowerCase() === key);
  if (byId) return byId;
  const named = agents.filter((a) => [a.name, a.title].some((n) => n !== undefined && n.trim().toLowerCase() === key));
  const running = named.filter((a) => a.status !== "ended");
  const pick = running.length > 0 ? running : named;
  if (pick.length === 1) return pick[0]!;
  if (pick.length > 1) throw new Error(`${want} names ${pick.length} agents: give its id (${pick.map((a) => a.id).join(", ")})`);
  throw new Error(`no running or pinned agent is called ${want}: cophyla agents pins lists the pinned ones`);
}

/** The user's running agents and their pinned ones, closed or not. */
async function namedAgents(where: { home?: string; port?: string }, how: { name: string }): Promise<{ agents: NamedAgent[]; pins: ClientResult<"pin.list">["pins"] }> {
  const [{ sessions }, { pins }] = await Promise.all([call(where, "session.list", {}, how), call(where, "pin.list", {}, how)]);
  const pinned = new Set(pins.map((p) => p.session));
  const live = new Set(sessions.map((s) => s.id));
  const agents: NamedAgent[] = sessions.map((s) => ({ id: s.id, ...(s.name !== undefined ? { name: s.name } : {}), ...(s.title !== undefined ? { title: s.title } : {}), status: s.status, pinned: pinned.has(s.id) }));
  for (const p of pins) if (!live.has(p.session)) agents.push({ id: p.session, ...(p.last.name !== undefined ? { name: p.last.name } : {}), ...(p.last.title !== undefined ? { title: p.last.title } : {}), status: "ended", pinned: true });
  return { agents, pins };
}

/** What a message to an agent says: the words given, else stdin's (`-`, or none given and stdin not a terminal). */
async function wordsOf(given: string[]): Promise<string> {
  if (given.length > 0 && !(given.length === 1 && given[0] === "-")) return given.join(" ");
  if (given.length === 0 && process.stdin.isTTY) throw new Error("say what to send: cophyla agents send <agent> <words…>, or - to read them from stdin");
  let text = "";
  for await (const chunk of process.stdin) text += String(chunk);
  return text.replace(/\r?\n$/, "");
}

const AGENTS_USAGE = "usage: cophyla agents pins | pin <agent> [--auto-close on|off|default] | unpin <agent> | wake <agent> [--node <node_…>] | send <agent> [--wake] <words…|-> | uninstall\n";

/**
 * `cophyla agents …`: the pinned agents, listed, pinned and unpinned; `wake` turns a closed agent
 * back on and waits until it is up; `send` gives an agent the user's words, typed into it as
 * theirs (a slash command too, `/clear` say), turning it back on first when it is pinned and
 * closed, or with `--wake` whenever it is closed. What a script calls to keep long-lived agents
 * that sleep between messages. `uninstall` takes the agents' MCP server out of every profile.
 */
async function agentsCommand(argv: string[]): Promise<number> {
  let verb = "";
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { home: { type: "string" }, port: { type: "string" }, node: { type: "string" }, wake: { type: "boolean" }, "auto-close": { type: "string" } },
      strict: true,
    });
    verb = positionals[0] ?? "";
    if (verb === "uninstall") {
      if (positionals.length !== 1) throw new Error("uninstall takes nothing more");
      const r = await uninstallAgents(values.home);
      for (const line of r.lines) process.stdout.write(line + "\n");
      return r.ok ? 0 : 1;
    }
    const where = { ...(values.home !== undefined ? { home: values.home } : {}), ...(values.port !== undefined ? { port: values.port } : {}) };
    // not `local`: a secondary passes these to its primary, which keeps the pins
    const how = { name: "cophyla" };
    const agent = async (): Promise<NamedAgent> => {
      const want = positionals[1];
      if (want === undefined) throw new Error(`name the agent: cophyla agents ${verb} <name|sess_…>`);
      return pickAgent((await namedAgents(where, how)).agents, want);
    };
    const label = (a: NamedAgent) => a.name ?? a.title ?? a.id;
    switch (verb) {
      case "pins": {
        const { pins, agents } = await namedAgents(where, how);
        for (const p of pins) {
          const a = agents.find((x) => x.id === p.session);
          const auto = p.autoClose === undefined ? "" : p.autoClose ? "closes when idle" : "stays open";
          process.stdout.write([p.session, a ? label(a) : p.session, a?.status === "ended" ? "closed" : (a?.status ?? "closed"), p.last.cwd, auto].join("\t") + "\n");
        }
        return 0;
      }
      case "pin": {
        const a = await agent();
        const ac = values["auto-close"];
        if (ac !== undefined && !["on", "off", "default"].includes(ac)) throw new Error("--auto-close is on, off or default");
        const r = await call(where, "pin.set", { session: a.id, ...(ac !== undefined ? { autoClose: ac === "default" ? null : ac === "on" } : {}) }, how);
        process.stdout.write(`Pinned ${label(a)}${r.pin.autoClose === undefined ? "" : r.pin.autoClose ? ", closing itself once idle" : ", never closing itself"}.\n`);
        return 0;
      }
      case "unpin": {
        const a = await agent();
        await call(where, "pin.remove", { session: a.id }, how);
        process.stdout.write(`Unpinned ${label(a)}.\n`);
        return 0;
      }
      case "wake": {
        const want = positionals[1];
        if (want === undefined) throw new Error("name the agent: cophyla agents wake <name|sess_…>");
        // a closed session that is not pinned is named by its id, with its machine when it is not this one
        const id = /^sess_/i.test(want) ? want : (await agent()).id;
        const r = await call(where, "session.wake", { id, ...(values.node !== undefined ? { node: values.node } : {}) }, how);
        process.stdout.write(r.woke ? `Turned ${want} back on.\n` : `${want} was running already.\n`);
        return 0;
      }
      case "send": {
        const want = positionals[1];
        if (want === undefined) throw new Error("name the agent: cophyla agents send <name|sess_…> <words…>");
        const id = /^sess_/i.test(want) ? want : (await agent()).id;
        const text = await wordsOf(positionals.slice(2));
        if (text.trim() === "") throw new Error("nothing to send");
        const r = await call(where, "session.send", { id, text, ...(values.wake ? { wake: true } : {}) }, how);
        process.stdout.write(`${r.woke ? "Turned it back on, and sent" : "Sent"}${r.status === "held" ? " (held until it takes messages)" : ""}.${r.ref !== undefined ? ` ${r.ref}` : ""}\n`);
        return 0;
      }
      default:
        process.stderr.write(AGENTS_USAGE);
        return 2;
    }
  } catch (e) {
    process.stderr.write(`cophyla agents${verb ? ` ${verb}` : ""}: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
}

const HELP = `cophyla: the Cophyla commands, for the daemon running on this machine

  cophyla node add <folder> [--name N] [--profile P] [--file F|-]
                 lend a folder to another person's cluster, with the invite their primary
                 minted (cophylad invite --role hands) read from F or stdin
  cophyla node list
                 the folders lent, the cluster each is in, and whether it is linked
  cophyla node join <name> [--file F|-]
                 a workspace node that left its cluster, or was let go, joins one again
  cophyla node leave <name>
                 it leaves its cluster; what it holds here stays until it joins another
  cophyla node remove <name>
                 it leaves, and its sessions' records, asks and audit go with it

  cophyla connections [list]
                 your agents connected to other people's, and the codes still open
  cophyla connections invite --session <sess_…> [--for <login>]
                 a code another Cophyla user enters to connect one of their agents to
                 that session's terminal; --for keeps it to one GitHub login
  cophyla connections accept --session <sess_…> [--file F|-]
                 connect that session to another person's agent with their code, read
                 from F or stdin
  cophyla connections end <con_…>
                 end a connection at both ends, or cancel a code

  cophyla teammates [list]
                 your teammates, what you share with each and what they share with you
  cophyla teammates invite --folder <path>… [--exclude] [--chosen]
                 a code another Cophyla user enters to become your teammate, good for a
                 day; the folders shared (each with every folder under it), or with
                 --exclude every workspace but those; --chosen opens agents by hand only
  cophyla teammates accept --folder <path>… [--exclude] [--chosen] [--file F|-]
                 become the teammate of the person whose code is read from F or stdin
  cophyla teammates connect <login> --session <sess_…> --agent <name>
                 join one of your agents to one of the teammate's, so the two message each
                 other both ways: at once when theirs is open to you, else they are asked
  cophyla teammates disconnect <tc_…>
                 end a connection between two agents, take back an ask, or decline one
  cophyla teammates end <tm_…>
                 end a teammate at both sides, or cancel a code

  cophyla invite | join | leave
                 as cophylad invite | join | leave
  cophyla agents pins
                 your pinned agents: running or closed, and whether each closes itself
  cophyla agents pin <agent> [--auto-close on|off|default]
                 keep an agent for the long term: closed, it is still listed and a
                 message turns it back on; --auto-close over the Settings' choice
  cophyla agents unpin <agent>
  cophyla agents wake <agent> [--node <node_…>]
                 turn a closed agent back on where it last ran, and wait until it is up;
                 one that is not pinned by its sess_ id, with --node when on another machine
  cophyla agents send <agent> [--wake] <words…|->
                 type your words into an agent (a slash command too, /clear say), turning
                 a pinned one back on first when it is closed, any closed one with --wake;
                 - reads the words from stdin
  cophyla agents uninstall
                 take the agents' MCP server (cophyla-agents) out of every Claude and Codex
                 profile; run with the daemon stopped, as the uninstaller does

  --home <dir>   the Cophyla home (default: $COPHYLA_HOME or ~/.cophyla)
  --port <n>     the daemon's loopback port, when config.toml does not say it
`;

/** What lending a folder means, said before the invite is asked for. */
export function caveats(folder: string, name: string): string {
  return [
    `Lending ${folder} to another person's cluster, as the workspace node "${name}".`,
    "",
    "  - Anything started in this folder belongs to that cluster from now on, your own",
    "    sessions included: your apps will not show them.",
    "  - Its sessions run as this computer's user, on your own harness logins and plan.",
    "  - This is not a sandbox. The other cluster's agents can do in this folder what",
    "    you can, and an agent can reach past it as any program you run can.",
    "",
  ].join("\n");
}

function guestLine(g: ClientResult<"guest.list">["guests"][number]): string {
  const where = g.primary ? `${g.primary.name}'s cluster` : "no cluster";
  const how = g.state === "linked" ? `linked${g.via === "relay" ? " through the relay" : ""}` : g.state;
  return `${g.name}\t${how}\t${where}\t${g.folder}`;
}

export async function main(argv: string[]): Promise<number> {
  const [group, ...rest] = argv;
  if (group === undefined || group === "help" || group === "--help" || group === "-h") {
    process.stdout.write(HELP);
    return 0;
  }
  if ((COMMANDS as readonly string[]).includes(group)) return runCommand(group as Command, rest, { local: true, prog: "cophyla" });
  if (group === "agents") return agentsCommand(rest);
  if (group === "connections") return connectionsCommand(rest);
  if (group === "teammates") return teammatesCommand(rest);
  if (group !== "node") {
    process.stderr.write(`cophyla: no command ${group}\n\n${HELP}`);
    return 2;
  }
  let verb = "";
  try {
    const { values, positionals } = parseArgs({
      args: rest,
      options: {
        home: { type: "string" },
        port: { type: "string" },
        name: { type: "string" },
        profile: { type: "string" },
        file: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: true,
      strict: true,
    });
    verb = positionals[0] ?? "";
    const arg = positionals[1];
    if (values.help || verb === "") {
      process.stdout.write(HELP);
      return 0;
    }
    const where = { ...(values.home !== undefined ? { home: values.home } : {}), ...(values.port !== undefined ? { port: values.port } : {}) };
    const how = { local: true, name: "cophyla" };
    const need = (what: string): string => {
      if (arg === undefined) throw new Error(`give the ${what}: cophyla node ${verb} <${what}>`);
      return arg;
    };
    switch (verb) {
      case "add": {
        const folder = resolve(need("folder"));
        const ask = { folder, ...(values.name !== undefined ? { name: values.name } : {}), ...(values.profile !== undefined ? { profile: values.profile } : {}) };
        const checked = await call(where, "guest.add", ask, how);
        process.stderr.write(caveats(checked.folder, checked.name));
        const invite = await readInvite(values.file);
        const r = await call(where, "guest.add", { ...ask, invite: invite.trim() }, how);
        const g = r.guest!;
        process.stdout.write(`Lent ${g.folder} to ${g.primary?.name ?? "the other"}'s cluster as ${g.name}.\n`);
        return 0;
      }
      case "list": {
        const r = await call(where, "guest.list", {}, how);
        if (r.guests.length === 0) process.stdout.write("No folder of this machine is lent to another cluster.\n");
        else process.stdout.write(r.guests.map(guestLine).join("\n") + "\n");
        return 0;
      }
      case "join": {
        const name = need("name");
        const invite = await readInvite(values.file);
        const r = await call(where, "guest.join", { name, invite: invite.trim() }, how);
        process.stdout.write(`${r.guest.name} joined ${r.guest.primary?.name ?? "the other"}'s cluster.\n`);
        return 0;
      }
      case "leave": {
        const r = await call(where, "guest.leave", { name: need("name") }, how);
        process.stdout.write(`${r.guest.name} left its cluster; what it holds here stays until it joins another or is removed.\n`);
        return 0;
      }
      case "remove": {
        const name = need("name");
        await call(where, "guest.remove", { name }, how);
        process.stdout.write(`${name} is removed: its folder is this machine's again.\n`);
        return 0;
      }
      default:
        process.stderr.write(`cophyla node: no command ${verb}\n\n${HELP}`);
        return 2;
    }
  } catch (e) {
    process.stderr.write(`cophyla node${verb ? ` ${verb}` : ""}: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));
