# cophylad

The daemon. Runs once per user per machine; every install is the same daemon, with the brain
on when the node is the primary.

```
bun run apps/cophylad/src/main.ts [--home <dir>] [--port <n>]
bun run apps/cophylad/src/main.ts invite [--name N] [--role hands|full] [--expires 1d] [--invite-expires 1h]
bun run apps/cophylad/src/main.ts invite --phone [--name N] [--access full|sessions|view] [--expires 1d] [--invite-expires 15m]
bun run apps/cophylad/src/main.ts join [--file F|-] [--workspace P]... [--answer-here] [--ask|--trust] [--door|--no-door]
bun run apps/cophylad/src/main.ts leave
```

`invite`, `join` and `leave` are thin clients of the running daemon on its loopback listener,
authenticated with `data/client.token` like the desktop app, and take `--home` and `--port`
as the daemon does. `invite` asks the primary for a node's invite (hands unless `--role
full`) and prints its text on stdout, for the new machine's `cophylad join`; with `--phone` it
is a phone's, with the access preset named (everything by default), and on a terminal its QR
code is printed beside it on stderr for the phone's camera. `--expires` ends the grant
itself, `--invite-expires` the invite (an hour for a node's, fifteen minutes for a phone's);
durations are `90s`, `30m`, `12h`, `1d`, `2w`. `join` reads the invite from a file or stdin,
never the command line, so it stays out of the process list and the shell's history; each
`--workspace` is a folder the primary may use here, and none shares the machine; `--answer-here`
keeps the asks raised here to this machine's own clients. At a terminal `join` asks whether the
primary may start sessions and terminals, run commands and edit files here without asking each
time, yes unless answered no; `--trust` and `--ask` answer it beforehand, and with no terminal
the answer is yes. A yes also answers the folder trust dialog of each Claude session the
primary starts here in a tether terminal, so no one need be at this machine. A no is kept in
`data/link.json`, and then `[gate.policy.node]` decides for the primary's requests as for any
other node's, and the dialog waits for whoever is here. On Windows, joining the whole machine (no
`--workspace`), it asks too whether the machine's sign-in door comes on (Remote desktop,
below), no unless answered yes, which `--door` and `--no-door` answer beforehand; with no
terminal the answer is no. `node.join {door}` then shares the desktop if it is not shared, waits
for its host, and switches the door on, Windows' administrator prompt on this screen, after
the join is answered. `leave` leaves the cluster, and the machine runs alone.

`--home` defaults to `$COPHYLA_HOME`, then `~/.cophyla`. On first start the daemon writes a
commented `config.toml` there, creates `data/cophyla.sqlite`, and generates `data/client.token`,
the token a client presents in `hello` on `ws://127.0.0.1:4817/ws/client`. It also generates
`data/hook.token`, the bearer token the harness hooks present at `/hooks/*`, and writes the
hook shim and `data/hook.json` beside it. A node's membership of a cluster is
`data/link.json`: the first primary writes it for itself when it mints the cluster, and any
other machine when it redeems an invite (`cophylad join`). A `data/node.token` left from an
install that shared one token between nodes is removed at start with a line in the log, and
`[nodes] token` is ignored with a warning: each node holds a grant of its own and is invited
again.

## Modules

| Directory | Milestone | Role |
|---|---|---|
| `config/` | 0 | `config.toml` schema with defaults, the user data directory layout |
| `store/` | 0, 6 | SQLite: the tables from architecture.md, migrations, row ↔ entity mapping; the main connection's plan guard and slow-statement log (`guard.ts`); the clears read in from older events once (`clears.ts`); `index/` is the recall index: chunks written with every message and session event and on each memory change, FTS5 over their text, int8 vectors for prose from the embedding model under `models/` (`embed.ts`; `queue.ts` drains `embed_queue`), both legs fused in `recall.ts`, the pre-index rows swept by `backfill.ts`, the model, the vectors and recall on the index worker (`worker.ts`, `remote.ts`) |
| `background/` | — | the background workers, each with its own read-only connection to the store and the jobs of `jobs.ts` (the fills' reads a quarter of a second a call, the passive checkpoints, the machine's process list, a process's command line, the spend backfill's reading, snapshots): one for the reads something waits on (`read`), one for the long jobs (`bulk`), so a read never waits behind a fill (`worker.ts`, `client.ts`, inline for a store with no file); the scheduler that paces background jobs in 8 ms slices and holds them while the user talks or the CPU is critical (`scheduler.ts`); the store's upkeep on it (`maintenance.ts`) |
| `watchdog/` | — | the event-loop watchdog: the main thread's beat and current task in shared memory (`task.ts`), a worker that logs a stall while it lasts and when it ends (`worker.ts`), the loop's lag for the metrics samples (`index.ts`) |
| `os/` | — | how Windows schedules the daemon's threads and processes: the main thread above normal, the EcoQoS opt-out (`priority.ts`) |
| `gate/` | 0 | policy per risk class with remembered answers, asks, the audit table |
| `api/` | 0, 1, 6, 8, 12 | WebSocket server, token auth on `hello`, JSON-RPC dispatch through the gate, the `/hooks/*` ingress; `server.ts` serves one listener and a node runs one or two, both registering into one `clients.ts` registry, and accepts a relay tunnel as a socket of the `cloud` kind (`acceptTunnel`); `agents.ts` is `/mcp/agents`, where every session's `cophyla-agents` shim hands its lines; `tls.ts` makes the node's own certificate and keeps its key across re-makes, `pairing.ts` the six-digit code, `tickets.ts` a view's files under the frame policy, `static.ts` the built controller app; a limited client's welcome, broadcasts and lists cut by the protocol's filter tables, and `invite.redeem` answered before `hello` on the LAN listener or an invite's tunnel |
| `grants/` | 17 | every credential that reaches this node from outside, a phone's or a node's, with its own key and access (`store.ts`, over the `kv` namespaces in `namespaces.ts`, the paired phones of an older install moved in place), the one timer that ends what runs out (`clock.ts`), `data/link.json` (`link-file.ts`), phone invites and their redemption (`phones.ts`), and `grant.invite`, `grant.list`, `grant.revoke`, `node.join`, `node.leave` and `node.accountJoin` (`methods.ts`); an invite minted for a machine of the account opens for that machine alone (`forNode`) |
| `sessions/` | 1, 3, 18 | every live Claude Code, Codex and Muse session in one model: discovery, tailing, injection, the ask lifecycle, profiles, focus; `acp/` spawns a harness through its ACP adapter and owns the session it made; `muse/` reads and runs Muse sessions through `muse serve` |
| `agentmsg/` | 23 | agent messaging (`index.ts`): the `cophyla-agents` MCP server's calls from every agent session's shim, answered as MCP; who is calling, read by the harness the shim was installed for (`caller.ts`); the cluster's agent sessions under their aliases (`directory.ts`); the size, rate, duplicate and hop limits (`limits.ts`); the envelope a message travels in and the turn it is recorded as (`envelope.ts`); routing through the primary, with the parity ask on the receiver's node and a notice back when a held message is not delivered; a leader's message to a session it leads, typed as the user's words past the parity ask, and past focus when sent `past_focus` (else once the session's focus ends, before what else came), and its `answer_ask` (milestone 30); a leader of a folder's `spawn_agent` and `close_agent` (`leadtools.ts`), through the primary as `lead.tool`; each agent's conversation with other agents, kept by the primary as it routes them (`talk.ts`: every message under each of the user's sessions it concerns, in the reserved kv namespaces `talk` and `talk.sessions`, the last 2000 a session's, a month after its last; once, the audit log's as read), for clients alone (`talkmethods.ts`: `talk.list`, `talk.messages`, `talk.read`, told as `talk.state` to everyone and `talk.said` to the clients watching the session); finding and placing the shim (`locate.ts`), the bypass switch's `agents.accept` (`methods.ts`), and `cophyla agents uninstall` (`uninstall.ts`) |
| `leaders/` | 30 | the leaders, on the primary (`index.ts`): the sessions, and the chat, that the user made speak to a group of their sessions as the user, and the agents the user made lead folders (every session working in one, now and later, being in its group, and the agent starting agents there and ending them with `spawn_agent` and `close_agent`, which `agentmsg/leadtools.ts` reads and the router gates as `agent.spawn` and `agent.close`), in the reserved kv namespace `leaders`, changed by clients alone (`methods.ts`: `lead.list`, `lead.set`, `lead.remove`, told as `lead.state`), pruned a week after their sessions end, and the retired `brain_sends = "typed"` read once as the chat leading every agent; what a led session does next told to its leader (`reports.ts`): an ask, its last words once it settles, its end |
| `workspaces/` | 1 | the registry of directories where work happens, from the node's scope and discovered sessions |
| `views/` | 2 | `view.list`, `view.get` and `view.setDefault` over the built-in views in `../views/`, `.ts` type-stripped on serve |
| `rpc/` | 3, 9 | JSON-RPC over any transport (`peer.ts`): a child process's stdio for the brain and the ACP adapters (`stdio.ts`), a WebSocket for the node link (`ws.ts`) |
| `chat/` | 3 | the chat stream: threads and messages, `chat.send` as `user.message` for the brain, `ui.say` stored and streamed with the steps its turn took, `ui.ask`, typing as `user.activity` |
| `tasks/` | 3 | the task table and the blockers the platform clears itself (an answered ask, a done task, a session gone idle or ended) with `task.ready` on each, naming the blocker that `cleared`; a blocker on something already settled settles at once, and a harness ask answered while its agent runs hands the task back to the session; a session the task waits on, or whose `task` names it, joins its `sessions`; `task.list` filters by `parent` for a plan's steps |
| `listeners/` | — | what the brain hears beyond the user: its listeners in the `kv` namespace `listeners` (the brain's store requests refuse it), each event on the stream matched by kind and filter (`match.ts`), a fire counted down, held back by its cooldown and raised as `listener.fired` a microtask after the event, every removal (spent, `until` over, the session it filters on ended, the user's, the brain's) as `listener.removed`; a metric condition watched over its node's samples with a re-arm after five points back (`metric.ts`), this node's through the metrics module's in-process watcher, another's over the link's watch as `listener:<id>`; started and stopped with the primary role beside the scheduler (`index.ts`) |
| `tools/` | 3 | the built-in tools behind `tool.run`: `fs.read`, `fs.grep`, `fs.glob`, `fs.outline`, `http.get`, paths relative to a workspace, caps from `[tools]` |
| `editable/` | 3, 6 | prompts and memory as markdown files with frontmatter under `~/.cophyla/prompts` and `~/.cophyla/memory`; a memory write or delete reaches the index through `onChange` |
| `llm/` | 3, 11 | `llm.complete` walked along the `[providers] llm` route list: a tier or a `vendor/model` to a provider (`gemini.ts`, the cloud module's `server`), streamed as `llm.delta`; `unavailable` and `quota_exceeded` pass a call to the next route |
| `cloud/` | 11, 12 | the account: the device-code login (`login.ts`) with the browser opened by `opener.ts`, the token file (`account.ts`), the outbound server link with `auth` first and backoff (`link.ts`), the entitlement verified against `keys.ts` (`entitlement.ts`), local usage counters (`usage.ts`), the hosted `server` route for the model and for speech (`hosted-llm.ts`, `hosted-stt.ts`, `hosted-tts.ts`), the beta feed with its bearer, the relay tunnels this daemon ends (`tunnels.ts`, over `@cophyla/relay`'s `SealedSocket`: a phone's served by `api`, a node's or a node invite's by `nodes`, a phone invite's by `api` for `invite.redeem` alone), the registry client the role machine asks, with this node's cluster on every call and the account's in every answer, `account.join` and the server's `account.invite` to it (`registry.ts`), and `account.login`/`account.logout`/`account.state`, `relay.grant`/`relay.revoke` for any grant, with its kind and end, and the push requests (`index.ts`) |
| `push/` | 12 | an ask that opens with no connection from a controller that registered a push device goes to the server as `push.send` once, trimmed to a title, a detail and three options, and is dismissed when the ask leaves `open`; `push.register` forwarded or kept until the link is up |
| `brain-link/` | 3 | spawns the brain, the `hello` handshake, every brain request through the gate with the brain as principal (`methods.ts`, `listener.add`, `listener.remove` and `listener.list` among them), the event feed, the outbox while the brain is down, restart with backoff, quote expansion from the audit body, a `reply` completion's `llm.delta` as `chat.delta` with `chat.retract` for a placeholder nothing takes (`stream.ts`), the brain's `ui.progress` signal as `chat.progress`, kept for a client that connects mid-turn and cleared when the brain exits |
| `assistant/` | 21 | the session the chat runs in, on the user's own Claude Code or Codex account (`index.ts`): which harness and account, started and met again through a host, a user's message and the brain's wakes typed in one at a time, a user's message joining whatever turn runs, the turn told to the brain as it goes, what the brain says the session is told cut into parts a harness carries whole (`context.ts`); `claude.ts` is the CLI's command line and its three files, `codex.ts` a thread on an app-server of cophylad's own, `mcp-main.ts` the `cophyla` MCP server the CLI runs, which only forwards to the daemon |
| `update/` | 4, 8 | the public release feed read on a schedule (`feed.ts`: signed, this OS/arch/channel, inside our protocol version), downloads checked by size and hash (`download.ts`), platform versions staged behind the `staged` pointer (`platform.ts`), brain releases under `data/brain/` verified before every spawn (`brain.ts`), voice models unpacked under `data/models/<name>/<version>/` and checked against their own manifest (`models.ts`), and `update.check`/`update.apply`/`update.state` (`index.ts`); the release keys' public halves in `keys.ts` |
| `voice/` | 8, 14 | the three stages behind engine interfaces (`engines.ts`) with the local ones beside them — `openwakeword.ts` (the sessions; the streaming pipeline is `@cophyla/wake`'s, which the phone runs too), `silero.ts` (on onnxruntime-node, which ships), `nemotron.ts`, `sherpa-stt.ts` (Moonshine and Whisper, read whole), `sherpa-tts.ts` (Piper, Kokoro and Supertonic, with `pieces.ts` cutting a reply into what each makes whole), `chatterbox.ts` — assembled by `local.ts` and `fake.ts`, the transcription and speech engines running in the speech process (`speech-process.ts` starts it for a turn and kills it after; `speech-worker.ts` is the process), and the online ones over the `stt` and `tts` routes (`online.ts`, with `wav-stream.ts`; `live.ts` streams an utterance as it is said, `gemini-live.ts` over the user's own key); `catalog.ts` names what each local engine needs, where it comes from and its licences, and `install.ts` installs one when asked; `prefs.ts` keeps the engines and voice the app picked; `runtime.ts` fixes the ONNX load order, `affinity.ts` finds the performance cores, `models.ts` and `manifest.ts` resolve and check a model directory, `conversation.ts` is the per-controller state machine, `compose.ts` turns blocks into speakable text with a lead-in for each quote, and `index.ts` is the module the daemon holds |
| `sidecars/` | 8 | an external process supervised: a free loopback port, a health poll, restart with backoff, a buffered and rotated log under `data/sidecars/`, the performance cores' mask `[voice] cpu_affinity` gives (`index.ts`); `tts-py.ts` builds what ships as sources — `uv`, the environment, the locked requirements, the weights — each step marked so an interrupted run resumes, each reported as `voice.setup` |
| `metrics/` | 9 | the machine sampled without a shell: the engines behind one interface (`windows.ts` through `bun:ffi` and `NtQuerySystemInformation`, `linux.ts` over `/proc`, `macos.ts` over libproc, `nvml.ts` for an NVIDIA GPU, `windows-gpu.ts` for any other on Windows (the GPU counters Task Manager reads, through PDH: each adapter's busiest engine, its dedicated memory in use and each process's, the adapters named and sized by DXGI), taking over where NVML is not there, and `apple-gpu.ts` for a Mac's (IOKit's IOAccelerator statistics: utilisation and the unified memory it holds, no per-process share), `fake.ts` for tests), owners from the process tree (`owners.ts`), the sample built from two raw readings (`sampler.ts`), pressure with hysteresis (`pressure.ts`), per-minute rollups (`rollup.ts`), the price table and the token counters (`prices.ts`, `tokens.ts`), each login's plan limits from Claude's usage endpoint, Codex's rollouts or Muse's host (`limits.ts`), each subscriber's share of the samples with the counts it skipped carried on and the rows summed per owner (`delivery.ts`), and the module with its ring, its subscribers and in-process watchers (a metric listener's, which move the rate and read no plan limits), its adaptive rate and a range's spend (`index.ts`) |
| `remote/` | 10 | the remote desktop: the host found or installed with the package manager (`install.ts`), its API with the cookie login, the blind PIN and the viewer grant (`host.ts`), the Windows service or a spawned host (`service.ts`), moonlight-qt driven by its CLI (`moonlight.ts`), the moonlight-web sidecar fetched from its pinned release (`manifest.ts`, `web.ts`), the tickets and the reverse proxy under `/remote` (`proxy.ts`), the OS screenshot (`screenshot.ts`), and the module with `remote.state` and the viewers (`index.ts`) |
| `transfers/` | 25 | files and folders sent between the user's machines, kept and pulled by the machine they go to (`index.ts`: the rows in `transfers.json`, one running per machine, the partials and their first free names, resuming after a drop, the relay's confirm over 1 GiB); what a path holds, walked without following a link (`tree.ts`); a file read into a pipe from an offset (`source.ts`) and written from one (`sink.ts`); `transfer.*` (`methods.ts`) |
| `nodes/` | 0, 9, 12, 17 | this node's identity (`self.ts`); the sealed sockets every link runs in (`sealed-link.ts`) and redeeming an invite (`enroll.ts`); confinement to the folders a join shares (`confine.ts`); the registry in the `nodes` table (`registry.ts`), the mirrors of remote sessions, asks, workspaces, terminals and transfers (`mirror.ts`), the terminals across the links (`terminals.ts`), a transfer's walk and file pipes served and carried on (`transfers.ts`), the link's peer (`peer.ts`), the primary's side of the link with the relay host and the fan-out (`inbound.ts`), the secondary's side with reconnect, heartbeat and the upward stream over a direct socket or a relay tunnel (`outbound.ts`), the requests a secondary serves as principal `node` (`served.ts`), forwarding over both method tables (`forward.ts`), UDP discovery (`discovery.ts`), replication to a backup (`replication.ts`), the role machine with its epoch (`role.ts`), joining the account's machines on its own when the registry names another cluster than this node's (`account.ts`: alone it asks for an invite and joins, leading others it moves each one in with `node.move` and then itself, following another primary it waits to be moved or for `merged`; what a primary had is saved to `data/before-join/<time>.json` first; taken out, it stays out until `node.accountJoin`), and the module with the server registry's grants folded into the role, a holder of another cluster never stepped down to (`index.ts`) |

`bus.ts` carries `ask.state`, `audit.entry`, `session.state`, `session.event`,
`workspace.state`, `chat.message`, `chat.delta`, `chat.retract`, `chat.progress`, `assistant.state`, `task.state`, `task.ready`, `thread.state`,
`user.message`, `user.activity`, `voice.state`, `voice.transcript`, `voice.setup` and
`update.state`, `transfer.state`, `node.state`, `node.joined`, `node.left`, `node.pressure`, `remote.state`, `account.state`, `entitlement.updated`, `listener.fired` and `listener.removed` from the modules
that raise them to the api and brain-link in-process; on a secondary the same bus feeds the
node link upward, and on the primary what a link reports is re-emitted here; `session.event`
goes out per stored event, undebounced, so a timeline in a view grows as the harness works,
to the clients watching that session alone (`api/clients.ts` keeps who watches what, holds
back a `session.state` that only moved its counters from everyone else, and a
`workspace.state` that only moved its activity from everyone, and hands a client every
session, workspace and thread row without the archive's summary and tags, which are the
brain's, and sends no row again whose only change is to those);
`thread.state` reaches clients with `chat` as the notification of the same name, and a
`session.state` whose row alone changed reaches the brain as a `session.updated` without an
`event`. `daemon.ts` composes the modules and is what
the tests start against a temporary home; the brain is started last and stopped first, the
assistant with it (under test it runs no session unless a test asks for one); the
index starts after the sessions and never holds startup up (recall is full-text only until
the model is loaded), and stops before the store closes. `restart.ts` serves `node.restart`:
refused while busy unless forced, then the stop, and a successor started by the daemon itself
unless the desktop app on this machine is attached to start one; `main.ts` holds a successor
back until its predecessor's pid is gone.

## Responsiveness

The daemon's thread answers every client, voice packet and hook, and under a loaded machine
anything it does in one go is time they all wait. What it is held to:

1. The main thread is a control plane: every synchronous step is bounded, ten milliseconds the
   target.
2. A statement on the main connection is bounded by an index. `store/guard.ts` plans each one
   the first time it is prepared; a full scan of a table off the small list, or of a whole index
   of a big one, is a violation (logged, and thrown under `COPHYLA_STRICT_SQL=1`, which the test
   preload sets, so it fails the suite where it was written). A scan bounded by its own
   `LIMIT`, of a virtual table or a partial index, or annotated `/* scan-ok: reason */` passes.
   A statement past 20 ms is logged with its plan.
3. Heavy reads, CPU work and blocking system calls run on long-lived workers (`background/`,
   the index worker), at their own priority: one lowered (Windows' background mode, or below
   normal) was starved on a loaded machine while the daemon's thread waited on something it held,
   and the daemon froze for up to a minute. Writes stay on the main connection, the single
   writer, in small batches. A worker is made once: Bun on Windows never frees a terminated one,
   and one that loaded onnxruntime-node is never terminated at all (Bun panics tearing it down).
4. Periodic work is incremental: work-queue tables (`embed_queue`, `session_clears`,
   `metrics_spend`) and watermarks in `meta`, never a rescan.
5. Background work yields to interactive work: the scheduler's slices, held while a conversation
   listens or transcribes and while the CPU is critical, for a bounded time.
6. Real-time input carries its own timeline (a frame's sequence and capture time, a press's and
   a release's time); nothing is inferred from when it arrived.
7. A UI thread carries no data-plane traffic and makes no blocking system call (the desktop
   app's side, `apps/ui`).
8. Stalls, slow statements and long jobs are logged with what was running, in rotated logs:
   started by a spawner that names it in `COPHYLAD_LOG_FILE`, the daemon writes and rotates
   `data/cophylad.log` itself (20 MB, five kept), its stderr going to `cophylad.stderr.log`.

The store runs WAL with `synchronous = NORMAL`, a 32 MB page cache on the main connection (8 MB
on a worker's), `journal_size_limit` 64 MB and `PRAGMA optimize` five minutes after the start and hourly; with the
background worker running, the main connection does no checkpoint of its own and the worker
runs a passive one every few seconds. The audit is kept 90 days (`[store] audit_retention_days`),
dropped a batch at a time; a stored minute of metrics folds each session's and sidecar's tree
into one row and keeps the twenty busiest other processes by CPU and by memory.

## Sessions

`sessions/` attaches to the Claude Code, Codex and Muse sessions the user already runs and
drives them from outside the terminal, and spawns sessions of its own for the brain. Each
harness has an adapter under `claude/`, `codex/` and `muse/`; `Sessions` owns the records keyed by cophylad id
with an index on the harness's native id, so a Claude session resumed under a new pid keeps
its id. `acp/` runs `@agentclientprotocol/claude-agent-acp` or `codex-acp` as a child under
`[acp].runtime` for `session.spawn`; the ACP session id is the harness's own, so the spawned
session's hooks are answered under the record the adapter made, and the attached adapters
skip ACP-owned records; when the harness's registry entry appears before `session/new`
returns and an attached adapter makes the record first, the ACP adapter claims it. A spawned
session carries `origin: orchestrator` and its `task`;
`session.stop` ends one and is `unsupported` on an attached session, unless a client asks:
the user's `session.stop` ends an attached session with its terminal when cophylad started
that terminal (New terminal's shell), and otherwise its process alone, leaving the user's shell.

- **Discovery.** Claude from each profile's `sessions/*.json` registry and its sibling key
  file; Codex from `thread/list` on a `codex app-server` child cophylad runs per profile, which
  sees a thread from its first turn; Muse from the hooks of cophylad's plugin, since Muse lists a
  session only once it is closed (so one `session/list` shows ends), read on a `muse serve`
  child cophylad runs per profile (`muse/host.ts`, on the binary `muse/locate.ts` finds: the
  profile's command, else the launcher's active `muse-bin-<version>`, else `muse`). Before
  its first prompt a Codex or Muse CLI is known only by its tether terminal: a terminal no
  session holds that retitles itself is looked for a `codex`, `claude` or `muse-bin` below
  its program, in one read of the process table shared by every terminal waiting and spaced
  at least 2 s apart, and looked at again when a session that held it ends; its row carries
  `harness` until a session holds it, and the mark when its CLI started
  (`sessions/tether/cli.ts`). The profiles are rebuilt when a login file changes, looked at
  every five seconds by `stat` alone: a harness installed or signed in after start gets its
  hooks and its host then, and a new Codex or Muse login restarts that profile's app-server
  or `muse serve`.
- **Ending and resuming.** An ended session is resumed under its id only on evidence that it
  ran again: a pid other than the one it ended with, a complete line in its transcript past
  where it was recorded to, or any hook but `SessionEnd`. A registry entry still naming the
  process it ended in, or a thread list still showing it, leaves it ended, and no status read
  un-ends one. A Claude session known only from its hooks (its profile's registry does not
  list it) has its pid looked up through a command-mode hook's shim ancestors; with none
  known, the registry sweep keeps it for `claude_hook_grace_ms` after its last hook and then
  ends it `inactive`.
- **Whose a Claude session is.** The profile whose registry lists it, else the one whose
  directory holds its transcript (`<configDir>/projects/<project>/<session>.jsonl`); the
  `x-cophyla-profile` a hook carries is a hint, used only when neither says. A transcript in
  a Claude directory no profile has is an account cophylad was not told of (a wrapper that
  sets `CLAUDE_CONFIG_DIR` and passes another profile's `--settings`): the session is listed
  under the profile its hooks name, else the usual one, reads its registry and settings from
  its own directory, gets an `unknown_account` notification in its timeline, and the log
  warns once per directory. Once `[[profiles]]` declares the directory, the registry there
  moves the record to it. Hooks of one profile on a session in another's directory are logged
  once, as information: the directory decides.
- **History once.** A transcript or rollout is parsed whole whenever a tail opens (a daemon
  start, a resume), but only lines past the offset the last tail recorded to become events;
  the offset is kept per session in the store's `transcript_tails`, never on the `Session`.
  A file no tail has recorded gives its last 256 KB. A session that ends gets one more tail
  pass first, so its last lines land before `ended`. A Muse session is read through its view
  instead (`view/page`, folded by `muse/view.ts`), from the cursor kept in the same row, and
  whenever its log is written; one never read gives its last 200 events.
- **Status and asks** come from hooks at `/hooks/claude`, `/hooks/codex` and `/hooks/muse`,
  installed under cophylad's marker beside other tools' hooks; Muse's through a plugin cophylad
  writes per profile, installs and approves (`muse/plugin.ts`), each hook running its own copy
  of the shim, told where `hook.json` is. A Muse hook under a child's id is answered `{}` at
  once, and the view's turns settle a turn cancelled in the TUI, which sends no Stop. A held `PermissionRequest` becomes an `Ask` a
  client answers from anywhere; a terminal answer closes it on the next `PostToolUse` or
  `Stop`. An `AskUserQuestion` is held the same way as one `choice` Ask per question
  (`sessions/questions.ts`), and the answers are released into the tool's input; in a spawned
  session the same questions arrive as an ACP form elicitation. See "Hook ingress" in
  architecture.md.
- **Injection** with receipts: `session.send` returns `queued` (or `held` for a bypass Claude
  session), and delivery is confirmed by the `UserPromptSubmit` hook or the rollout's
  `UserMessage` carrying cophylad's `client_id`. Codex withdraws a message no thread picked up.
  A Claude session in a tether terminal is typed into instead, for the user (below), and a
  Muse session in one is typed into for everyone (`muse/screen.ts` reads its prompt); Muse
  takes nothing else. A Muse session cophylad runs headless is prompted on its host.
- **tether.** `sessions/tether/` runs Claude sessions in tether, the pseudo-terminal host
  under `tether/` at the repository root: `locate.ts` finds the binary (`[tether].command`,
  `COPHYLA_TETHER`, the version folder's `bin/`, a checkout's `tether/target/release` then
  `debug`) and copies it under `data/tether/<version>-<hash>/` before running it; `index.ts`
  adopts the hosts already running, starts one on demand through `@tether-pty/client`, and
  knows every terminal by host, id and pid. A session cophylad starts is spawned there under
  its profile's directory (Claude's own `~/.claude` by leaving `CLAUDE_CONFIG_DIR` unset),
  with the profile's launch (its mode replaced by the one `session.spawn` names, `bypassPermissions`
  as `--dangerously-skip-permissions`) and one `--settings <data>/claude/settings-<profile>.json` that
  folds in the launch's own (`claude/start.ts`, `claude/launch-args.ts`). With
  `[sessions].claude_status_line = false` it runs no status line: Claude has no switch for that
  alone (`statusLine` takes only a shell command, run through Git Bash on Windows, where every
  program Git Bash starts can leak kernel memory until a reboot), so the session leaves the user
  scope out (`--setting-sources` less `user`), the file carries the profile's `settings.json`
  less `statusLine` and `subagentStatusLine`, and `--mcp-config <data>/claude/mcp-<profile>.json`
  its user-scope MCP servers, cophyla-agents among them; the user's CLAUDE.md, skills, agents
  and commands are not loaded, project and local scope and auto-memory are. It shows in the apps
  with no window of its own (`[tether].window_on_start` opens one at once; `session.focus`
  does when asked), and has its first prompt typed once it registers.
  A client's `session.send` is typed with no prefix, waiting while an ask is open or the
  prompt holds half-typed text (`claude/screen.ts` reads Claude's screen; with
  `[sessions].type_into_busy`, off by default, a busy session is typed into without waiting
  for its prompt, and a prompt not free in 30 s with no ask open is typed into all the same),
  and so is a leader's (`from: "lead"`, see `leaders/`), recorded as the user's turn sent by it; the brain's
  sends stay on the pipe unless the user made the chat the session's leader. A send may prepare
  the session first, in order: `clear` types `/clear` whoever sends it and waits for the new
  context, `mode` (plan or default) is set as `session.mode` sets it, and `task` is written
  on the session; empty text only prepares. A new session id in the same
  process (`/clear`, the clear-context row) re-keys the record (`Sessions.rekey`), keeping a
  name the user gave it, and a plan's "Yes, clear context" is pressed by key in the terminal;
  built in a fresh session instead, the plan takes the old session's task with it. `entry.ts` writes the
  Windows Terminal profile that starts the user's own `claude` in tether, and
  `<home>/editors/tether.json`, the tether command the VS Code extension's terminal runs (on a
  Mac with iTerm2, an iTerm2 dynamic profile in place of Windows Terminal's).
  `command.ts` gives an installed platform's user a `tether` command: a copy of the staged
  binary in the root's `bin/`, that folder added once to the user's PATH on Windows (the
  registry value keeps its kind; running programs are told) and linked elsewhere into the first
  of `~/.local/bin`, `~/bin` their shells' PATH names (or `/usr/local/bin` when it is on it and
  theirs to write), else `~/.local/bin`, never over another tether. Which PATH is the user's:
  the login shell's on a Mac started outside a terminal (`login-env.ts` keeps it), which is
  also where `attachCommand` looks for `tether` by name. A copy a host still runs is renamed aside, since
  Windows will not overwrite it, and removed at a later start.
  `streams.ts` serves terminals to clients (`terminal.*`): one subscription per terminal,
  output batched per connection, a repaint for a client that fell behind; `folders.ts` lists
  a folder of this computer for New terminal's picker (`terminal.folders`), hidden ones left
  out, the drives as roots on Windows. Another node's terminals reach the primary's clients
  through the link (`nodes/terminals.ts`): its rows go up, what a client asks of one is
  forwarded to it, and its output comes back to that client alone. A node that shares some
  folders alone sends up and serves the terminals started inside them, starts one for the
  primary in a folder or a workspace inside, never its home, and lists no folder for a picker
  (its row says `confined`, and New terminal offers its workspaces alone). Without tether,
  sessions start in a terminal window of their own as before: on a Mac iTerm2 when it is
  installed (or `[tether] window` names `terminal` or `iterm2`), else Terminal, only while
  this user owns the console, and a launcher's refusal is an error, not a window nobody sees. A Muse session cophylad starts
  runs `muse` in tether as the user does, and the adapter claims the session whose
  SessionStart comes from below the terminal's process; with `launch = "acp"` or no tether,
  it runs headless on its host, its approvals and questions as asks.
- **Token counts, `model` and `intent`** come from the transcript (Claude), rollout (Codex)
  or view (Muse); `cost` is priced by `metrics` from the model each delta was counted under, when
  the adapter states none itself.
- **Permission mode.** A Claude session's `mode` is what its hooks' `permission_mode`, its
  transcript's `permission-mode` rows or its ACP agent last said; it is not stored.
  `session.mode` sets it: over ACP with `session/set_mode` (bypassing permissions only for a
  session started in it), and in a tether terminal by pressing Shift+Tab until the footer
  under the prompt names the mode (`claude/screen.ts`), the footer read after each press, since
  the cycle (manual, accept edits, plan, then bypass for a session whose launch opens it, then
  auto on a model that has it) differs by session: coming round to a mode already passed means
  the one asked for is not on offer. Nothing is pressed while an ask is open or no prompt shows,
  nor while the session works when the way there passes a mode looser than both ends
  (`claude/launch.ts`); a message typed meanwhile waits for the presses. Its risk is `exec`
  into a looser mode than manual, `write` otherwise. A session in a window of the user's own,
  or of another harness, is `unsupported`.
- **Model.** `session.models {id}` lists the models a session can be put on and the one it is
  on: over ACP, the list the agent gave at `session/new` (Claude's and Codex's own ids), with
  the current one from the last `session/set_model`; in a Claude Code tether terminal, Claude's
  aliases (`default`, `opus`, `sonnet`, `haiku`), with no current one known. A Codex session in
  a terminal has none offered. `session.setModel {id, model}` sets it: over ACP with
  `session/set_model`, a name the agent did not offer is `unsupported` (a base name stands for
  an id with a bracketed suffix, `gpt-6-astra` for `gpt-6-astra[low]`); in a Claude terminal
  `/model <name>` is typed there as the user would, once the prompt is free, and a name that is
  not a plain alias or id (letters, digits, `.`, `_`, `-`, brackets) is `invalid` and never
  typed. The chat's session is `AssistantState.session`.
- **Focus.** `session.focus` on a session in tether raises the window used on it most
  recently, walking up from its `tether attach`, and opens one with `tether open` when none
  is attached; a background job gets `claude attach` in a tether terminal first. With
  `open: false`, as the apps' session chip asks, none is opened: the answer's `attach` is the
  command that shows the terminal in one of the user's own (`tether attach <id>`, with the
  state folder when it is not the default, by name where the PATH has `tether`), which the
  app copies. Otherwise it raises the terminal that runs a session by walking the process
  tree up from its pid (`sessions/focus.ts`): PowerShell and `SetForegroundWindow` on
  Windows; the metrics engine's libproc table (`ps` where it cannot be read) and System
  Events on macOS, which asks for the Automation permission the first time (refused, focus
  answers `unavailable` and the log names System Settings › Privacy & Security › Automation;
  while the prompt is still up it answers that it is waiting, and opens no second window; the
  prompt appears only for cophylad run under the installed app, whose bundle declares the
  usage and carries the Apple Events entitlement). In Terminal and iTerm2 the session's own
  tab (and iTerm2's split pane) is selected by its tty, and a shell under iTerm2's
  `iTermServer`, which launchd adopts, is found in iTerm2 that way too. On every platform a
  session in an editor's terminal is shown by the window that runs it (`editors.ts`: the
  chain goes to each VS Code window's `/focus`, and the one whose terminal runs it shows that
  tab and comes forward), and a session in tmux is raised through the client attached to its
  session, after its pane is selected (`withTmux`: the tmux server is adopted by launchd or
  init, so no window is above it). `/proc` and `xdotool` (or `wmctrl`) on Linux, over X11
  and XWayland windows, `unsupported` without a display. Under WSL a terminal is not an X
  window, so a session there is `not_found` unless it runs in an `xterm` under WSLg. Codex's
  and Muse's pids are learned from the same walk, wherever raising works or not.
- **Paths and platforms.** One code path on Windows, macOS and Linux: paths compare
  case-folded on the two case-insensitive platforms, and in NFC on a Mac, whose file system
  takes either Unicode form of a name as the same (`sessions/paths.ts`), the Codex hook
  file carries the sh and the PowerShell command forms, and a macOS Claude login is found in
  the Keychain: `Claude Code-credentials` for `~/.claude`, and with `-` and the first 8 hex
  digits of the directory's SHA-256 for any other (`claudeKeychainServices`, Claude Code's
  own rule), which is also where the plan limits read the login from on a Mac. A daemon a
  Mac starts outside a terminal (the Finder, a login item: launchd's bare PATH, no `LANG`)
  takes the user's login-shell PATH and locale before anything else (`login-env.ts`), and
  a terminal cophylad opens starts `$SHELL -l` there. The Mac process table names
  another user's processes too (root's `login` sits between Terminal and every shell), a
  natively installed Claude by its install rather than its version file, and a process's
  arguments are read whole (`KERN_PROCARGS2`), spaces and all. macOS asks the user before an
  app first reads Desktop, Documents, Downloads, iCloud Drive or a volume, and the read waits
  for the answer: the first read of each is made off the daemon's thread
  (`sessions/protected.ts`), a session met in one is listed at once and gets its workspace
  when the folder settles, and the brain's tools are told to try again meanwhile. A Mac
  without the developer tools has only Apple's stub at `/usr/bin/git`, which opens their
  installer's dialog at every run, so no repository is read there (`findGit`). A node's name,
  unset, is a Mac's Computer Name ("Ada's MacBook Pro"), not its `.local` host name.

**Codex liveness caveat.** With trusted hooks and the thread's process found, a Codex
thread's state is exact, across a restart too: a thread met again from the store keeps that
process, once the process table shows the pid still names a `codex` started before the thread
was last active (a pid another process took meanwhile is let go). Without them, a thread that predates the daemon is listed while it
changed within `codex_recent_ms` and its status is inferred from the last
`task_started`/`task_complete`; it goes `ended` after that window with no rollout growth and
no hook. Only lines written since a tail opened count as growth: the history a fresh tail
reads counts by the file's mtime. An ended thread is listed again while it stays recent, and
resumed only when its rollout grew past where it was recorded to; a stale row stops the
paging unless its thread is live. A thread the shared app-server daemon runs
(`--managed-daemon`) has its hooks run below the daemon, whose pid is no session's. The daemon
is told by its command line, read once per process (natively on Windows); a read that fails
says nothing, and a later hook reads it again. The thread's process is the CLI marked in a
terminal that fits it: its title (Codex's `<thread name> | <project>`) naming the thread, then
its folder or one above, then the shell's folder; a terminal titled for another folder never,
and a thread holding one lets it go. Of several that fit as well, the one whose CLI started
just before the thread (its id says when it was made), and none when two started too close
together to tell. A CLI that goes on to another thread (`/new`, `/resume`) hands it
the terminal at its first hook, or, with another CLI's terminal held in the folder too, when
Codex ends the thread it left, about a minute on; a thread resumed, a terminal freed by a
session that ended, and a restart look again; after a restart, a thread no hook has told
apart yet takes only a terminal whose title carries its name. A thread a Codex desktop app
started takes none. Until one fits, a thread
is judged by the window too, and it cannot be stopped from the app: its only pid would be the
daemon's, which runs every CLI's threads. The README of a shipped build says so.

`[sessions]` in `config.toml` tunes it: `poll_ms`, `codex_list_ms`, `hook_timeout_s`,
`receipt_timeout_ms`, `codex_recent_ms`, `claude_hook_grace_ms`, `install_hooks`,
`discover`, `launch`, `type_into_busy`, `resume_takes_terminal` (a Claude CLI that resumes another thread in a terminal takes the terminal to it; off), `claude_window_and_effort` (a Claude session's stats infer its context window and carry its effort; off), `record_sent_text` (a message's receipts carry the text the user sent; off), and a repeatable `[[profiles]]` block for an installation beyond the
discovered one; the retired `brain_sends` is still read once, on the primary, where `typed`
becomes the chat leading every agent. `[tether]` names the binary (`command`), tether's state folder (`dir`), a
host's idle exit (`idle_exit_s`, 600), where a window opens (`window`: `auto`, `wt`,
`console`, `conhost` or `none`), whether a session cophylad starts gets one at once
(`window_on_start`, off), whether the entry points are written (`profiles`), and
whether an installed platform keeps the `tether` command on the user's PATH (`on_path`).

**Profiles: the usual account and the launch** (`sessions/profiles.ts`). Each harness's
usual account on the node, the profile a spawn that names none runs under, is the one picked
in the app's settings (kv `profiles.usual`), else `default = true`, else the profile of the
user's own latest session of that harness, else the discovered one. A Claude profile's
launch is what the app set (kv `profiles.launch`), else `[[profiles]].args` — applied to
Claude launches now, with or without `command` — else the allow-listed flags of the user's
own last session under it, read once off its command line when it registers (kv
`profiles.mirror`). So a second account needs `config_dir` and, if it wants them, `args`.
A `claude-<name>` wrapper script (`.cmd`, `.bat`, `.ps1`, `.sh` or none) in a folder on PATH,
WinGet's Links folder or `~/.local/bin` that sets `CLAUDE_CONFIG_DIR` is found by discovery,
and its directory is a profile named after it while the directory is there
(`sessions/claude/wrappers.ts`: a folder is read again only when its time moves, a script only
when its own does); one declared on the same directory wins. `profile.update` sets both from the app; `profile.limits` reads the plan limits
now (`metrics/limits.ts`, `fresh`). A profile whose Claude global config never went through
the first run (`~/.claude.json`, or `<dir>/.claude.json`) is `unauthenticated`, since Claude
will ask to log in. These kv namespaces are the node's own and never replicated.

## The brain

`[brain]` in `config.toml` turns it on (the default on a primary node) and may name its
`command`; otherwise brain-link looks at `COPHYLA_BRAIN`, then `<home>/data/brain/current/`
(a release the update module installed), then `<install>/brain/` (the brain bundled with an
installed platform), then, in a checkout only, `../../brain/src/main.ts` under Bun. The
lookup runs again before every spawn, after a staged release is promoted. An installed or
bundled brain is verified first: the signed `release.json` beside it must check against a
release key and the binary must hash to what the entry says; one that fails is refused,
removed, and the previous release (or the bundled seed) runs. The brain gets a scrubbed
environment (`COPHYLA_*` passes through) and the brain directory as its cwd. `[providers]`
routes `llm.complete`: `llm` is a route or an ordered list of them, `["server", "byok:gemini"]`
by default, `byok:gemini` with the Gemini key typed in the app's Settings, else
`[providers.gemini] api_key`, else `GEMINI_API_KEY` (`cloud/provider-keys.ts` keeps the typed
ones in `data/provider-keys.json` at 0600, on this node alone, and `account.apiKey` sets or
forgets one; only their last four characters ever reach a client) and
`[providers.tiers.fast|smart] model, thinking`; `server` is the hosted model behind the
account and never serves the `local` tier. `[cloud]` names that server (`url`, `enabled`,
`refresh_interval_ms`, `reconnect_ms` and `reconnect_max_ms`, `request_timeout_ms`,
`hello_timeout_ms` — how long a signed-in node waits for the link before it claims the
primary role on its own — and `allow_insecure` for an `http:` server while testing).
`[push] enabled` turns the push for asks off without signing out. `[acp]` names the
runtime and, per harness, a command to run instead of the package. `[tools]` caps what the
built-in tools read and fetch. `[store]` runs the recall index: `embedding = "local" | "off"`,
`embedding_model` (a directory with `manifest.json`, `model.onnx` and the tokenizer files;
the platform's own under `apps/cophylad/models/` when absent, fetched once by
`scripts/fetch-models.ts` with pinned hashes), `embed_batch`, `embed_max_chars`,
`vector_max_rows` (vectors kept in memory, newest first) and `backfill_batch`. Every brain
request is a gate action under the `brain`
principal, so `[gate.rules] "brain:session.spawn" = "ask"` puts an agent start in front of
the user. A start in a mode looser than manual (`acceptEdits`, `auto`, `bypassPermissions`) is
not covered by the built-in rule (`loosens` on the gate's query), so the class default
decides, an allow unless `[gate.policy.brain]` asks, or `[gate.rules]` or a remembered answer
does. A workspace node refuses one from the other cluster outright.

`[brain] show_context = true` puts a Context button in the chat's composer: `brain.context` asks
the brain what the chat's session would be told now (`assistant.context {kind: "preview"}`,
built with nothing taken or moved) and hands it back with the conversation's thread, the
context the session holds and the size it is folded at. Off, the default, the request is
`unsupported` and the button is not drawn; `check` answers `{}` without asking the brain. It
is a global request, so a limited or phone grant never reaches it, and its audit row keeps the
thread and the token counts, not the text. A request's own `thinking` in `llm.complete` beats
its tier's.

## The chat's session

The chat runs in an agent session of its own, on the user's own Claude Code or Codex account:
the brain makes no model call for it. `assistant/` keeps that session. It comes up and goes
down with the brain, so it runs on the primary alone; a daemon that stops leaves a Claude
session running for the next to meet again, and a node that gives the role away ends it.

```toml
[assistant]
# enabled = true
# harness = "claude"          # claude | codex; the usual account's when absent, Claude Code first
# profile = "work"            # by name or id; the harness's usual account when absent
# claude_model = "sonnet"
# claude_effort = "low"
# codex_model = "gpt-6.1-sol"
# codex_effort = "low"
# autocompact_tokens = 300000 # where its context is folded; a Codex thread folds at 230000 at most
# tools = ["Read", "Grep", "Glob", "WebSearch", "WebFetch"]   # Claude Code's own tools it keeps
```

What the user picks in Settings (`assistant.configure`, kept in the `kv` namespace
`assistant`) wins over the file; `assistant.restart` ends the session and starts it again
where it was; `assistant.state` says where it stands (off, unavailable, starting, idle, busy,
down) with the harness, the model, the context it holds against the size it is folded at, and
its terminal. With no account signed in it is `unavailable`, and a message to the chat is
answered with a line that says so.

**On Claude Code** it is the CLI itself in a tether terminal with no window, under the
profile: `--session-id` (or `--resume`), `--name Cophyla`, the model and effort,
`--autocompact`, `--tools` (read and web tools only: no shell, no writes),
`--strict-mcp-config --mcp-config` (the one server, `cophyla`), `--append-system-prompt-file`
(the brain's rules), `--setting-sources project,local` (none of the user's settings, memory
file, skills or plugins), `--settings` (cophylad's hooks and the allow rules) and
`--permission-mode dontAsk`. Its files are under `data/assistant/`: `system.md`, `mcp.json`,
`settings.json`, the folder it runs in (`work/`, whose first-run trust dialog cophylad
answers itself, since the folder is its own and no window shows it) and `session.json`, what
the next daemon needs to go on with it. **On Codex** it is a thread on an app-server of
cophylad's own under the profile: read-only sandbox, approvals never asked, the brain's rules
as developer instructions, Cophyla's tools as the thread's dynamic tools.

A turn: the user's message (`user.message`) is typed into the session as their words. The
session's hooks, or the app-server's notifications, tell the module as it goes, and the module
tells the brain: `assistant.prompted` when a prompt is taken, `assistant.step` for a tool of
the harness's own, `assistant.replied` with the turn's last message, which the brain parses
and says (`ui.say`, then `voice.speak` for a spoken turn). Beside each prompt, and at each
start, the brain is asked what the session is to be told (`assistant.context`); the answer is
cut into parts a harness carries whole (9,000 characters a hook on Claude Code, up to four
hooks; 3,400 an entry on Codex) and the last telling that arrived is named in the next ask,
so one that went astray is made up for. The session's tool calls reach the brain as
`tool.call`: through `GET /mcp/tools` and `POST /mcp/call` on the loopback listener, behind
the token of this spawn, on Claude Code; over the app-server's own connection on Codex. The
brain wakes the session with `assistant.wake` (a listener's fire, due work, a notification,
the outcome of a held request).

Prompts go one at a time, with one exception: a user's message does not wait. It is typed
into whatever turn runs, the user's own or a wake's, the harness folds it in, and the one
reply serves both. A running turn is never cut short for it. A wake that could not be handed
over, or whose turn went with the session's program, goes back to the brain, which owes it
again. A new chat thread clears the session's context once it is idle. A program that went is
started again where it was; a brain that comes back with other rules has the session started
again under them once it is idle.

The session is in no list: its record is in a partition of its own (`role: assistant`), its
events are neither stored nor sent, and its terminal carries a label that keeps it out of
`terminal.list`. It can still be opened by id, which is how the view's Chat | Terminal shows
it; words typed straight into it are stored as the user's chat message.

## Updates

`[update]` names the feed (`feed`, a URL whose only request is `<feed>/<channel>/<os>-<arch>.json`:
no query, no header of ours), the `channel`, `check_interval_ms` and `first_check_delay_ms`,
`auto_apply` and `allow_insecure_feed` (`http:` off loopback, for a LAN feed while testing;
logged loudly). Every entry is checked against `RELEASE_KEYS` (Ed25519 over the entry
without `url` and `signature`), its OS, architecture and channel, and its protocol range;
drops are logged with their reason. The newest platform and brain above what runs are
downloaded (size and hash checked, `data/downloads/`) and staged: the platform into
`<install>/versions/<v>/` with its `release.json`, then the `staged` pointer; the brain
into `data/brain/staged/<v>/`. A staged brain is applied by restarting brain-link (promoted
to `data/brain/current`, the old one to `previous`) when the daemon is idle; a staged
platform by stopping the daemon when idle and, on the automatic path, no desktop app is
attached (the tray offers the restart otherwise); a desktop app this node closed to connect
again (4409: a role change, or the link it was relayed on gone) counts as attached until it
is back, 30 s at most, so the gap of a laptop's wake is no moment to stop in; the launcher
rotates the pointers at the next start. Idle means no open ask, no held hook response, no agent prompt in flight or
queued, the brain not starting and no brain request in flight, no download running.
`update.apply` needs only idle and answers `conflict` with the reasons otherwise; for the
platform, `whenIdle` waits instead (it answers `{waiting}`, `update.state` carries the same
`waiting` while it does, and it is looked at every 2 s and applied once idle, desktop app or
not), `force` does not wait, and `cancel` ends the wait; the last `update.state` before the
stop says `restarting`. The default view's rail note asks
with `whenIdle`, and offers Update now and Cancel while it waits. The stop leaves the next
start to the desktop app on this machine (`DESKTOP_NAME` on loopback); with none attached it
starts the launcher (`COPHYLA_LAUNCHER`, else the root's `launcher` file, else the one beside
the root) with `--wait-pid <pid> --hidden` once the daemon has stopped, so the node comes back
on the new version in the tray. On
`channel = "beta"` the feed is the account's server, `<cloud url>/releases`, read with the
account token as a bearer that goes to that origin alone; signed out, or on a plan without
the channel, the daemon warns and reads the stable feed. A daemon
whose `current` pointer names another version is stale and stops the same way. The
platform is only updated when the daemon runs from an install (`COPHYLA_INSTALL_DIR` and
`COPHYLA_PLATFORM_DIR` from the shell, else its own place under `versions/<v>/`); a checkout
updates with git. Versions the launcher marked `.broken` are remembered in the store and
never staged again.

## Voice and the controller

`[controller]` opens a second listener on the LAN over TLS, and `[voice]` turns the pipeline
on; both are off by default, so a fresh node neither opens a port nor fetches a model.

### The node on its network

The LAN listener serves Cophyla as a web app, to a browser on another computer and to the
phone app, and is where other nodes link. `api/lan.ts` owns it. `[controller] enabled` is
where it starts; the app's Devices page and `cophylad lan on|off|status` turn it on and off
from then on (`lan.enable`, asked on the machine itself alone, `lan.disable`, `lan.info`),
and that is kept in the store over the config. It is also up for `[nodes] accept` and on a
backup, and then answers `/ws/node` and refuses everything else at HTTP: a phone turned away
there falls back to the relay with its credential intact. Turning it off closes the devices
connected on it.

Every request passes the guard first (`api/guard.ts`), `/ws/node` included:

- **Peers.** Served from this machine and from the private networks it is directly on, by its
  adapters' subnets, and from the ranges in `[controller] networks` (`"any"` turns the check
  off). Bun has no hook before the TLS handshake, so the refusal is a 403 after it. A cluster
  across a router, a tailnet or a VPN needs its range there; the refusal is logged with the
  line to add, and `lan.info` shows the last one.
- **Host.** The `Host` name (its port ignored, so a port mapping works) is one of this
  machine's: its addresses and names now, its certificate's, `[controller] address`, a name
  of the user's own certificate. Anything else is a 421. Under `/remote` a loopback `Host`
  is the phone app's forwarder.
- **Origin.** A WebSocket upgrade carries no `Origin` (the phone app, the command line, a
  node) or exactly this listener's own; a foreign page's is a 403. A socket from the
  listener's own page is a browser's: it cannot ask for a forwarder's stream page.
- **Headers.** The page goes out with its content-security policy as a header
  (`controllerCsp` in `@cophyla/protocol`: its own origin, its own manifest, which a browser
  installs it by and is served as `application/manifest+json`, the stream listener's as the
  one other frame, framed by nobody), `nosniff`, no referrer, and a same-origin opener policy.
  No HSTS: it would bind every port of the host.
- **Pairing limiter.** Per address (IPv6 by /64): ten misses of a code, a key, an invite or
  a token in ten minutes, and that address's pairing requests are refused for a minute,
  doubling to fifteen; sixteen sockets that have not said who they are. A blocked address
  still says `hello`, so a paired device behind a shared address is never locked out.

The certificate is the node's own, self-signed, in `data/tls`. It is re-made only when it no
longer names the address the node is reached at (`[controller] address`, else its first
private address on a real adapter: a hypervisor's switch or a VPN moving is no reason), when
it nears its end or cannot be read; it keeps its key, and up to four addresses of the one
before. `[controller] cert_file` and `key_file` add a certificate of the user's own, checked
before it is served (the key is its own, today is inside its dates, it names a host) and
served by name beside the node's (`Bun.serve` with a list: the first answers a connection
that names no host or an unknown one). Its files are looked at every thirty seconds and a
changed pair is put in service by starting the listener again; one that fails leaves what is
served as it is, and `lan.info` says why. The phone app pins the node's own key and connects
by address, so what it is told stays an address.

A device is paired before it is served. A browser on another computer is given a key
(`browser.invite`, Add a browser in Devices, `cophylad invite --browser`): ten random bytes
as sixteen characters in fours (`@cophyla/protocol`'s `key.ts`), good once for fifteen
minutes, typed at the node's address or carried there in a link's fragment, which the page
reads and clears. `browser.pair` before `hello` spends it, compared in constant time against
every open key, for a token of that browser's own. The grant has the form `browser` and an
end fixed when it was minted: thirty days unless less is asked, ninety at the most. A code
or an invite spent from a browser's socket gives the same form and no later an end, so the
page's origin can only shorten a grant. A grant with an end mints nothing that outlives it
(`grants/lifetime.ts`): an invite, a key, a pairing code or a node's invite from such a
client ends when it does. **Shared computer** (`keep: false` from the page, `session` from
the minter) makes the grant a session's: kept in the node's memory alone, never in the
store, a replica or a backup, ended two minutes after its last socket closes and after
twelve hours at the latest, and able to mint nothing. These rules close the protocol's own
ways around an end. They are not a wall: a full-access grant holds `terminal`, and a shell
is the machine.

A remote desktop's page is served to a browser from a second listener, `[controller]
stream_port` (two above `port`), up beside the main one while devices are served: the same
certificates, the same guard, `/remote` alone (`remote/listener.ts`). The viewer's page so
never shares an origin with the app. A stream ticket is minted for one door (`stream` for a
browser, `forward` for the phone app's forwarder on the main listener, `loopback` for the
desktop app and pages that come through pipes), claimed there and nowhere else, and its
session is served through that door alone, since a cookie goes to every port of its host.
On the stream door the pages may be framed by the app's page the ticket was minted for and
no other, a socket must come from the stream page itself, and the claim page tells its
frame it loaded; `/remote/ready` is a page a browser opens once where it keeps a
certificate's exception per port. For a desktop this node has no route to, the browser's
ticket is still this node's, on the stream door: claiming it, the proxy claims the host's
ticket through a forwarder and pipes, keeps the host's cookie to itself, and serves the
host's pages and stream socket from there under the same rules (`through` on the session,
`proxy.ts`). The phone app on the LAN gets the path and WebRTC for such a desktop, as it does
on the relay. No door serves a service worker's script.

### Phones

A phone cannot read the shared token, so it pairs: `pair.start`
on the desktop opens one six-digit code for five minutes and one use, `pair.claim` before
`hello` spends it for a token of that controller's own, and `controller.revoke` (or
`grant.revoke`) drops the row and closes the socket. Or the desktop makes it an invite
(`grant.invite {kind: controller}`, Add a phone in Devices in the default view, `cophylad invite
--phone`) with the access the phone gets, no wider than the minter's own, and the phone
redeems it with `invite.redeem` before `hello`, on this listener pinned to its key or through
the invite's own relay peer (`grants/phones.ts`). A phone is held to its grant's access: its
scopes, and the nodes, workspaces or paths it is kept to. The shared token is refused off
loopback; a controller token works on either listener. `view.stage` hands a controller an unguessable base URL its sandboxed frame
loads a view from, with the same content-security policy the desktop shell applies.

A signed-in node on a plan with the relay also hands the phone relay access at `pair.claim`
or `invite.redeem` (`relay.info` later, on the LAN): a token the server holds hashed and the
grant's key, which only the phone and this node share. A phone off the LAN then opens a tunnel through the server
(`cloud/tunnels.ts` is this end of it) that `api` serves like a socket on the LAN listener,
`hello` by the controller token, with `pair.claim`, `view.stage`, `remote.open` and
`relay.info` refused on it; a native phone app stages views itself from `view.get`. A phone
that signed in with the account pairs through a tunnel of its own with `pair.account`, and a
browser at app.getcophyla.com with `pair.browser`, whose grant ends; that page takes a view's
files by their hash, with `view.files` and `view.read`. The
server forwards records by peer and cannot open one. `controller.revoke` also revokes the
relay token and the push device. A phone that registered a device (`push.register`) is sent
an ask as a push when it has no connection here (`push/`), and the notification's buttons
answer it.

The stages load in the background at start, so a daemon with voice on is up as fast as one
without; each reports itself in the node's capabilities as it comes up. The wake word's and
the VAD's models are fetched from the feed the first time; they run on onnxruntime-node,
which the platform ships. A local speech or transcription engine is not Cophyla's to ship:
it runs on sherpa-onnx, whose native library carries espeak-ng (GPL-3.0), with a model under
its own licence, so its stage stays `uninstalled` until the user asks for it in Settings,
which shows those licences first; `voice.install` then fetches the runtime from the npm
registry and the model from its makers, each held to the hash `voice/catalog.ts` pins,
into `data/voice/`, told as `voice.setup`, and the stage loads. With `models_dir` set (a
checkout developing against local folders) the checkout's own sherpa-onnx and those folders
stand in. The online engines need no model: `stt = "gemini-live"` (or `server`, its old name)
streams each utterance as it is said over `[providers] stt` — the account's server
(`stt.stream`), then Gemini Live with the user's own key — and the words come back while the
user speaks; `stt = "gemini"` sends the utterance whole when the VAD closes it, in pieces of
at most a minute, for about a thirteenth of the price; `tts = "kokoro-online"` (or `server`)
brings speech back in 24 kHz chunks. The app's Settings says where they go first
(`voice.configure {sttRoute, ttsRoute}`: `cloud`, the server and then the key, or `own`, the
key alone). A live session opens only once the VAD has heard speech, so a tap costs nothing,
and one that fails under an utterance leaves it to the whole-utterance route at its end. The
wake word and the VAD stay local. An utterance lasts as long as the user lets one, ten
minutes unless Settings says otherwise (`voice.configure {recordingLimit}`, a minute to an
hour), or what its recogniser hears when that is less (30 s on Moonshine and Whisper), told
with `listening` (`limit`); at that limit, or where the account's allowance ends, it stops with
the button still held and the `transcribing` after it says why (`stopped`). A Gemini Live
session hears about ten minutes, so a longer utterance is handed to a new one at a quiet
moment 80 s before its end, the words of both joined (`voice/live.ts`). The words come as
said unless Settings has them cleaned up (`voice.configure {sttClean}`, off by default): then
Gemini's own transcription models do it in smart mode, fillers, stutters and false starts out
and corrections said out loud resolved, live (SMART on `gemini-3.5-transcribe-live`) or whole
(`gemini-3.5-transcribe` over the Interactions API, `[providers.gemini] stt_clean_model`), and
the server is asked the same (`clean` on `stt.transcribe` and `stt.stream`). The words so far go to the speaking client alone as `voice.partial`,
four times a second at most and only what changed, the last naming the chat message they
became; the brain hears `voice.transcript` once a second while the user speaks. `onnxruntime-node` is imported before
`sherpa-onnx-node` (`voice/runtime.ts`): both load a native ONNX Runtime and the first one in
wins, and sherpa ships the older. Each engine runs on two threads with spinning off, and on a
hybrid CPU the threads are pinned to the performance cores. Audio arrives as base64 int16
inside `voice.audio` and belongs to one controller at a time, while `voice.state` — which names
the controller — reaches every client; a reply is read out on one device at most, the one the
speech rules below choose. An utterance
the button held that comes to nothing wakes no one, and its `idle` says why (`unheard`): no
frame came (`no-audio`, once it was held a second), only digital silence did (`silence`, what
a microphone unplugged or muted sends), no speech was in it (`no-speech`), or the recogniser
made no words of it (`no-words`); the log's `utterance was empty` line says the same with the
frames and the loudest sample. One the wake word began gives no reason: a false accept is
not the user's to hear about.

Replies are read out by Piper unless `tts` names another: Piper, a VITS voice, starts about a
tenth of a second after the reply on two threads; Kokoro sounds more natural and runs at about
half real time; Supertonic speaks 31 languages at about a tenth; all three through sherpa-onnx,
their speech resampled to 24 kHz so Opus carries it. Each makes a piece of text whole before
any of it plays, so a reply is cut first (`voice/pieces.ts`): the first sentence alone, or the
first clause of a long one, then pieces that grow with the speech already queued, so a long
sentence after a short one does not leave a silence mid-reply. The app's Settings picks the
engine and its voice (`voice.settings`, `voice.configure`, both with the `voice` scope), kept
in the store over config.toml as this node's own (the `voice` kv namespace, never
replicated), `null` handing either back; a new engine loads behind the answer while the one
before it goes on speaking, a new voice needs no load, and `voice.preview` speaks a line to
the client that asked. The transcription engine is picked the same way (`stt`), and a
hosted one needs nothing installed. The speed replies are read at is set there too
(`speed`, 0.5 to 3, `null` or 1 the engine's own pace), one for every engine: each line is
made at the engine's pace and changed on its way out at the same pitch (`voice/tempo.ts`,
Sonic's method: whole periods of the voice dropped, or repeated to slow it), since the
engines' own speed settings fall short of the speed asked or garble the words.

A conversation reads its lines one at a time, each a numbered reply with its own `end`: a line
waits for the one before it, and for an utterance being heard or transcribed to end, a line
that interrupts drops those waiting, and a new utterance drops them too
(`voice/conversation.ts`). Where a reply is read out is decided on the primary before the brain
writes it (`voice/delivery.ts`), by `[speech]` in config.toml, read at start, first match wins:

```toml
[[speech.rules]]
reply = "answer"          # the reply to what you said or typed
asked = "voice"           # voice | typed | any (the default)

[[speech.rules]]
reply = "result"          # what an agent or a wait you asked for brings back
asked = "voice"
watching = false          # only while its session is not in front of you
used_within_min = 5       # only on a device used in the app in the last five minutes
# speak_on = "asker"      # asker (the default) | recent | off, which ends the list
```

Those two are the built-in rules; listed ones replace them, `rules = []` reads nothing out, and
a misspelt field stops the daemon at start. A rule whose device cannot be heard now (gone, no
speaker, muted, short of full access) gives way to the next. A device is a machine's desktop
app (`desktop@<node>`), a phone by its grant, or another connection alone (`voice/presence.ts`);
each user message's is kept in the `voice.origins` kv namespace, which the brain cannot read and
no backup carries, pruned after 30 days. The answer's verdict rides `user.message {speak}`; a
listener the brain set for the message (`asked`) gets one per wake or notify fire on
`listener.fired {speak}`; and `voice.speak {asked, fire}` goes to that device, checked again
first, while one naming neither goes to the client that spoke last. Every request and signal of
the user's kind counts as an action on its device (`USER_ACTIONS`), and `voice.presence` says
a window's focus, visibility and speaker; a session is watched when a client with the user's
attention shows its tab or terminal, or, on Windows, when its window is in front
(`voice/foreground.ts`: user32 through bun:ffi, and each session's process chain up to the
first ancestor that stands for many). `voice.next` tells the clients whether the next reply
will be read out, and where; `voice.hush {on}` stops what plays and silences what is pending,
and the same request's later results, until `off`. With nothing to read out, `off` turns speech
on for the device that pressed: the pending results are read out there whatever the rules say
(the origin's `forced`), and so is the next reply, a request asked next being that device's to
hear; a reply the brain was not told to speak is then read out by the node itself.

The wake word listens for several phrases at once, one keyword head each: `wake_model` names
them (by default "Cophyla" and "Hey Phyla" as the name is said, ko-FILL-uh; the model also has
the v0.1 heads, which hear ko-FY-la), each at its own threshold, patience (the 80 ms chunks in a
row it must score over its threshold before it fires) and input scale from the model's manifest
(`head_params`) unless `wake_threshold` or `wake_scale` says otherwise, and a head the model
folder lacks is skipped with a warning. The app's Settings picks which heads listen over
`wake_model` (`voice.configure` `wake`, kept in the store like the engines, `null` handing it
back, an empty list none at all): `voice.settings` lists every head the model has (`wake`, each
with its phrase, how it is said and whether it listens), where the pick came from
(`wakeSource`) and the wake stage (`wakeStage`, `off` with none picked). A new pick loads behind
the answer; once it is up every client is told (`voice.setup`, stage `wake`, step `ready`) and
asks `voice.wakeword` again, and a `voice.wake` from a head that no longer listens is let go.
It is heard on the client — the phone or the desktop app — when the client carries every one
of them. A client names the heads it carries with `voice.wakeword`; when they cover the node's
the answer is `phone` with `heads`, each with its threshold, patience, scale and phrase (and
the first again as `head`, `threshold` and `scale` for an older app), the node runs no wake
word over that client's frames, and the client sends `voice.wake` and then the audio once it
heard a word.
The answer waits up to ten seconds for a wake stage still loading. Otherwise the answer is
`node` and the client streams while it listens, as does a controller that never asks; `off`
means voice or the wake word is off here, or no head is picked. A word fires a moment after it ends, often inside the
next word, so the recogniser also hears the 160 ms before it fired: the node keeps them for a
client it listens for, and a client sends them after `voice.wake` and counts them in its
`lead`; the VAD does not hear them, so a false accept is still abandoned untranscribed. Each
utterance's recogniser hears 200 ms of silence first: Nemotron, started on audio that begins
mid-word, can give nothing back for the whole utterance. An empty list,
a disconnect or a stop hands the word back. The engines are looked up per utterance, so a
controller that streamed before a stage came up is heard once it does. An utterance the
wake word began — on the phone or here — is abandoned without transcribing when the VAD
hears no speech in its first five seconds of audio, or when four seconds pass without a
frame; the recogniser is dropped, not drained, so a hosted one is never sent silence, and a
held button is never abandoned. The button's edges keep their place among the frames: a
release that comes while frames are still queued waits behind them, and the button holds until
it is reached, so a press handled late arrives with its release and still loses nothing; a
press behind a queued release waits too. A release that names the last frame the client sent
(`upTo`) waits for that frame, or 1.5 s when it never comes, and hears nothing past it; its
answer comes once it was reached, after the states it moved. While the button holds an
utterance, or one is heard, no frame is shed short of a minute's backlog. The `utterance` lines
say what a release waited for (`backfilled` frames over `spreadMs`) and the hold the client
measured (`clientHeldMs`, from the two edges' `at`). `voice.ptt` with `cancel` (Escape in the default view) takes
back the caller's own utterance while it is heard or transcribed, however it began: the
recogniser is dropped, a transcript already on its way is thrown away, nothing reaches the
chat, and the button is let go, so its own release later ends nothing. It rides on
`voice.ptt` rather than a method of its own so that a host built before it, which passes on
only the requests it knows, carries it too.

## Remote desktop

Sharing this node's desktop is a switch: `remote.enable` and `remote.disable` (the app's Share
and Stop sharing, forwarded to the node they name and gated there), kept in the store as
`remote_enabled` over `[remote] enabled`, which is only where it starts. Viewing another
node's needs no flag, since every `remote.open` is gated. A machine lent to a cluster, joined
as hands or sharing some folders alone, lends its desktop too unless its owner sets `[remote]
lend = false`: its primary's apps switch its sharing, pair with it and connect to it as on
one of the user's own machines (`capabilities.lendsDesktop`; one that shares some folders
alone sends its `remote.state` up then). Kept, Share and Stop sharing from elsewhere are refused
there, a Retry while its owner shares it taken, and a folders-alone machine shows no desktop.
With it on, the module finds the host (Apollo, else
Sunshine, or `[remote] host_command`), installs it with winget, brew or flatpak when it is
missing and `[remote] install` is on (the Windows installer elevates, so the user answers
UAC), starts the Windows service if it is stopped, sets the host's credentials through its
welcome endpoint into `data/remote/host.json` unless `host_user` and `host_password` are
set, writes the node's name into its config, and polls `/api/clients/list` every `poll_ms`
for the viewers and whether one streams, reading its primary display's size with each poll
(`display.ts`: `EnumDisplaySettingsW` on Windows, CoreGraphics on macOS, none on Linux) into
`remote.state.host.display`. Each viewer says which of the user's machines it is
(`pairedBy`, and `browser` for that machine's moonlight-web): cophylad pairs a machine's
moonlight-qt under the machine's name and its moonlight-web under the name and " web", so a
client the store does not know yet is matched to the machine that goes by its name then, and
the match is kept in the store (`remote_paired_by`), so a machine renamed later keeps its
pairings; a client paired by hand, or by another app, is nobody's. Each step is `remote.state.host`; the node's
`capabilities.remote` is true while the host is `ready`. Switched on again while it is
`unavailable`, it tries again; switched off while it comes up, the bring-up gives way. Off, the
host's connected clients are disconnected and the web sessions showing this desktop end, and
the pairings stay: a sidecar host stops, while a Windows service keeps running and is still
polled, so its viewers are listed and can be revoked (they can still connect to it directly).
A node that starts off reads such a service the same way when it knows the credentials.

`remote.open` is answered by the node the client's socket is on. For the desktop app on
this machine (a loopback `ui` client, named by this node) it runs moonlight-qt: `list` to
see whether it is paired, else `pair --pin` with a random PIN that `remote.pair` has the
host's node accept, then `stream <host> Desktop` in a window, given `--resolution`, `--fps`
and `--bitrate` (`quality.ts`: the host's screen, 60 fps, a quarter bit per pixel per frame
held to 10–150 Mbps) unless the user saved moonlight-qt's own settings, which it finds by
their `width` key (the registry, `defaults`, or `Moonlight.conf`); with `settings` it opens
moonlight-qt's own window instead, where they are saved. Asked to `embed` it, for the
desktop app to show beside its view, it answers instead a ticket to this node's own
moonlight-web on the stream proxy's loopback port (`loopback.ts`), WebSocket transport and
low-latency settings (canvas renderer, HEVC where the page decodes it) at the same size and
bitrate, which it answers as `video`, the stream page given a script that tells its video
decoder the stream's size (WebView2's hardware HEVC decoder, told none, shows only a
1280×720 corner of each frame) and a style that hides the user's pointer over the picture;
or, with no route to the host, the host's ticket through a forwarder as for a window, sized
there and held to 15 Mbps. For a controller on the LAN
listener it fetches moonlight-web v2.10.0 into `data/sidecars/moonlight-web/` the first
time, starts it on a loopback port under `/remote`, adds and pairs the host through its REST
API (`hosts.json` beside it keeps the ids), and answers a one-use URL
`/remote/?t=<ticket>`; the ticket becomes an `cophyla_remote` cookie, and every request and the
stream's WebSocket under `/remote/` is proxied to the sidecar with the user in
`x-cophyla-user`. `[remote] web_transport` seeds the page's transport, WebSocket by default.
`remote.pair` is gated on the host's node with the host's own ask and the viewer's name as
target (a secondary's viewer goes up the node link as `remote.pair`), `remote.invite` mints
Apollo's code and `art://` link, and `remote.revoke` ends a web session or unpairs a client.
`remote.screenshot` needs no host: PowerShell's `System.Drawing` to a temp JPEG on Windows,
`screencapture` and `sips` on macOS, `grim` or ImageMagick's `import` on Linux, scaled to
`screenshot_width`. Pins, codes, passphrases, the link's query and the stream URL's ticket are
redacted in audit rows, and any `base64` field is kept as its size, so no frame is stored there.

On a Mac the host is Sunshine (Apollo is Windows-only): `brew install
lizardbyte/homebrew/sunshine`, with `brew` taken from the PATH or Homebrew's own folders, and
the viewer `brew install --cask moonlight`. Sunshine runs as a sidecar, so macOS asks for
Screen Recording and Accessibility in Cophyla's name. The screenshot checks Screen Recording
first (CoreGraphics' preflight): without it `screencapture` still succeeds with the wallpaper
alone, so it answers `unavailable` instead and asks the system once, which lists Cophyla under
Privacy & Security for the user to switch on (the grant takes effect at the next start).
moonlight-web publishes no macOS build, so a Mac serves phones from one built from source
(`apps/installer/scripts/build-moonlight-web.ts`: the pinned tag, its frontend as `static/`
beside `web-server` and `streamer`, OpenSSL linked in statically) and named by `[remote]
web_server` until its archive is published and pinned in `manifest.ts`; with neither,
`remote.open` from a phone answers `unsupported`.

### Sign-in door

A Windows machine that is not the primary, its desktop shared, can be reached while no one is
signed in there, or its screen is locked with Cophyla not running, after a restart too: its
sign-in door. `remote.door {node?, on}` is the switch (`remote_enabled`'s neighbour
`door_enabled` in the store), asked about on the machine like Share when it comes from
elsewhere (`doorAsk`); a hands node's is its owner's to switch, in Cophyla on that machine,
even while it lends its desktop (the primary's is refused in `served.ts`), and its door joins as hands, as the
node does. It is one of the join's questions too (`node.join {door}`: the join form's box,
`join --door`), the machine's own setup. The first time on it installs the door's Windows service,
**CophylaDoor**, with one administrator's prompt on that machine's own screen
(`door/elevate.ts`: `ShellExecuteExW runas` on `versions/<v>/bin/cophyla-door.exe install
--from <versionDir> --user-sid <sid>`, its outcome in a file named by `--result`, declining it
said in words); off it holds nothing for the machine and the service stays; `remove` takes the
service off, with the prompt again. The service is the Rust shim `apps/door` (its README has
the folders, the protocols and the security reasoning) under the virtual account `NT
SERVICE\CophylaDoor`, SeImpersonate stripped, supervising `main.ts door --home <ProgramData>\Cophyla
Door\home --program <ProgramFiles>\Cophyla Door\program` (`door/index.ts`).

The daemon attaches to the door's pipe (`\\.\pipe\cophyla-door`, the user's alone, its server
checked to be the service's own process before anything is sent: `door/client.ts`) as it starts,
before `nodes.start()`, and holds it for life (`door/manager.ts`). It hands the door a kit
(`door/kit.ts`): the node's id and name, `link.json` with its key, the last primary and the
cluster's primary and backups, the host's credentials, the screen's size, the remote,
direct-connection, node-link and update settings, the machines that paired a viewer with this
desktop (`remote_paired_by`), whether the node is hands, and whether it is confined, the
primary or not sharing, which open no door; again whenever any of it changes. The door serves (`door/serve.ts`) only with a kit
that opens a door, no daemon attached for 30 s and the console at the sign-in screen or
locked; someone who signs in through a stream it holds keeps the stream 2 minutes, for Cophyla
to start and take it. Serving (`door/serving.ts`), it brings the desktop module up on the
host's own service (nothing installed or started, its web viewer the copy in the program
folder, paired as "<name> sign-in", so the daemon's list flags it `door`) and the direct
connections on the primary's account, and joins the primary as the machine (`door/link.ts`,
`node.join {door: true}`): its row says `door: signin|locked`, and only its desktop is reached.
A ticket is let in by who the primary says the viewer is (`remote.ticket`'s `by`): the user's
own phones and browsers (never a shared computer's session) and the machines in the kit, with
no one asked (`GateRequest.decided`, audited as `source: door`); anything else is refused.
While the daemon is attached the door readies itself: moonlight-web staged in the program
folder from its pinned release, and paired (`door/prepare.ts`). When the daemon attaches, a
serving door stands down before it answers: its streams end, it leaves the link with
`stopping`, its sidecars stop and the streamer's ports are let go; the answer carries a key the
primary handed the grant meanwhile (`nodes.adoptKey`), the grant's end (`nodes.revokedAway`)
and the viewers that were watching, whose next ticket here is let in unasked within 3 minutes.
The default view opens those streams again once the machine is itself. The door looks at the
feed when the daemon asks after a platform update, or when the primary refused its protocol,
and moves to that version on its own (`door/program.ts`), the shim falling back to the previous
one if it keeps failing. It keeps the machine awake on mains power while ready at the sign-in or
lock screen, and during any stream (the shim's power rule).

## Views

`views/default/` is the default view, served as it is on disk: `view.json` names the entry
and the scopes the view needs, `index.html` loads `view.css` and `view.ts`, and the `.ts`
files import each other by their own names. The daemon strips the types when it serves them,
so nothing here is built. `model.ts` is the pure reducer over what the host sends
(`test/view-default-model.test.ts`), `render.ts` the keyed DOM renderer, `markdown.ts` the
elements of what a model wrote, built from marked's tokens, `rpc.ts` the postMessage line to
the host, `terminal.ts` a terminal's screen, `fileview.ts` the file viewer (a file of an
agent's folder, `session.file`, or of the folder a bare terminal started in, `terminal.file`,
over the pane or beside it: code coloured, markdown, SVG and HTML drawn, images, PDFs, search;
`pdfview.ts` draws a PDF with pdf.js, `htmldoc.ts` makes an HTML file whole for the host's
document frame, where its scripts run),
`waves.ts` the host's microphone drawn over the input while it records (`host.recording`,
`host.levels`) and `waveclock.ts` how tall each of its bars stands (`test/view-waves.test.ts`),
`contextview.ts` what the brain sees on its next turn, over the pane (`brain.context`), and
`view.ts` the loop. `vendor/`
holds the libraries it loads, xterm.js (with its fit, unicode11 and web-links addons), marked,
uqr, speed-highlight's tokenizer with the grammars under `vendor/shj/`, loaded as a file
needs them, and pdf.js under `vendor/pdfjs/`, loaded with the first PDF, its worker run on the
page's own thread, copied and pinned by `scripts/vendor-view.ts`. A view's `id` is its directory name.
Every view offers Change view, a control that asks the host `host.chooseView` for its view
picker (`test/views.test.ts` holds the built-in ones to it); the default's is in the ⋮ beside
the chat's tab.
`views/tsconfig.json` typechecks them with the DOM library.

The files a view shows come from `sessions/files.ts`: `session.files` lists a session's folder
a level at a time, `session.git` reads its repository (with `log`, its last commits too; the
brain reads it as well), and `session.file` (and `terminal.file`,
for the folder a bare terminal started in) reads a file under it, its text, or with `whole` its
bytes 1.5 MiB at a time up to 64 MiB, for what the viewer draws: an image, a PDF, what a page
loads. `resolveUnder` holds every one of them under the folder, past `..` and links. A TIFF or a
HEIC comes as the PNG the computer's own codecs make of it (`sessions/convert.ts`: WIC through
PowerShell, `sips`, ImageMagick or `heif-convert`), kept a while for its next pieces.
`session.reveal` shows a file or a folder in the computer's file manager
(`sessions/reveal.ts`: `explorer.exe /select,`, `open -R`, FileManager1 over D-Bus or
`xdg-open`), for the desktop app on this node alone, and is never forwarded. The node's
controller listener serves the document frame at `/doc/frame.html`, beside the views it serves
under tickets, and `view.stage` names it.

## The gate

Every request calls `gate.run(request, handler)`. The policy decides `allow`, `deny` or
`ask` from, in order: a control action; an answer remembered for this session; an answer
remembered always (the `policy` table); a `[gate.rules]` entry; a built-in rule
(`BUILTIN_RULES` in `gate/policy.ts`: the brain's `ui.say`, `ui.ask`, `llm.complete`,
`thread.start`, `task.*`, `annotate`, `store.*`, `memory.write` and `prompt.write` are
allowed, so it can converse without a prompt per reply); the `[gate.policy.<kind>]`
default for the principal kind and the action's risk class. `ask` opens an `Ask`, streams it
as `ask.state`, and holds the request until `ask.answer` arrives; `remember` on the answer
writes it into policy. The audit row is inserted with the decision and completed with the
outcome, the result whole up to `audit_result_cap` bytes and as hash and size beyond it, and
streamed to clients as `audit.entry` both times, unless it is a read's or the brain's own
bookkeeping, what a built-in rule allowed it (`toldToClients` in `gate/audit.ts`).
Credential-shaped keys in `args` and the result are redacted before they are written, and a
`base64` field is kept as its size.

## Nodes

A secondary is this daemon that joined the primary's cluster with an invite: `cophylad invite`
on the primary (or Add a computer in Devices in the default view) prints it, `cophylad join` on the new
machine redeems it, over the primary's LAN listener or through the server relay as the
invite's own throwaway peer, and `data/link.json` keeps the grant and its key from then on.
A node in no cluster runs alone: `[node] role = "primary"` starts a cluster of its own, a
secondary waits for an invite. It finds the primary by a UDP query on `[nodes] discovery_port`
(4819), believed only once a probe of the endpoint answers sealed with its grant, or is told
with `[nodes] primary = "host:port"`, and links to `/ws/node` on the primary's LAN listener,
which is up when `[controller]` is on, `[nodes] accept = true`, or the node is a backup.
Every link is a `SealedSocket` keyed from the node's own grant (`nodes/sealed-link.ts`): two
frames in the clear name the grant and trade ephemeral keys, and every record after is
sealed, so TLS is only the transport. A node joined as hands (`cophylad invite --role hands`,
the default) is driven and drives nothing: never a backup, its clients never relayed, no
custom events, no viewer pairing, and it hears of no node but the primary and the backups.
Unless it joined with `--ask`, what `[gate.policy.node]` would ask of its primary is
allowed (`nodes/served.ts`), a deny and `[gate.rules]` still deciding; a workspace node never.
One joined with `--workspace` folders keeps what the primary sees and does here to them
(`nodes/confine.ts`), its terminals included (judged by the folder each started in), which is
not a sandbox: a shell or an agent session started inside reaches as far as this machine's
user does. A grant revoked or run out closes its link with
a sealed `node.leave {reason: revoked}`, and the node forgets the cluster. A machine's sign-in
door (Remote desktop, above) links as the node itself with `node.join {door: true}`, only to a
primary whose hello says `door: true`: it brings no lists, is never a backup, settles no
transfers and raises no events; a hands grant's door is hands as the node is; the primary
refuses one for a confined node, and while the node holds a link of its own, and a node's own join replaces a door's. From a door
the primary takes only its heartbeat, `direct.turn`, `direct.offer` and the frames of its row,
its desktop, its pipes and its audit, carries on to it only `remote.ticket`, `remote.close` and
`remote.pipe.open` (anything else is told the machine is at its sign-in screen), leaves it out
of a fan-out, and sends it the primary and the backups alone of the registry. The primary sets
`remote.ticket`'s `by` on every ticket it carries on, the node that asked, over what that node
said. After the join the
secondary streams its sessions, asks,
workspaces, audit rows and samples up and serves the requests the primary forwards, each
gated here as principal `node` under `[gate.policy.node]`; its own clients are relayed to
the primary while the link holds; when it drops, a hello waits up to `[nodes]
relink_grace_ms` (15 s) for it, and is served locally after. Seeking, the LAN endpoints are
tried one after another and the relay beside them once they have had 1.5 s (`seek.ts`), the
first way to reach the primary joining it and a later one let go before it joins: away from
home every LAN endpoint took its whole hello timeout, and a laptop's link came back over the
relay 20 s after a wake, past that wait. A backup (`[node] backup = true`)
also takes a replica of the primary-only tables and the editable files, applied at the store
with the scheduler and the hooks inactive.

Signed in, a machine needs no invite to join its own other machines: the machines of one
account are one cluster, the one the server's registry names in every answer (its lease's
holders'), and a machine in another (a new install starts a cluster of its own) joins it on
its own (`nodes/account.ts`), and so does one an older version left seeking that primary,
alone in a cluster of its own. It never steps down to that holder, which it holds no key for;
it asks the server with `account.join`, the server asks the account's primary
(`account.invite`), which mints a full invite for that machine alone, good for five minutes,
with no one asked (the account is the trust, as for a phone signing in), and the machine
redeems it as any invite, on the LAN or through the relay. Before its own is replaced by the
replica, a primary saves its threads, messages, tasks, workspaces, state and editable files
(the cluster's grants and keys left out) to `data/before-join/<time>.json`. A primary that leads
other machines moves each one it reaches first: an invite for it, of its role, handed over its
link as `node.move`, which it redeems keeping what it shares and how it asks; then it joins,
and the server keeps that its cluster moved in, so a machine of it that was away and is signed
in hears `merged` at its register and joins on its own. The ones not reached and not signed in
are named on its card, to be invited again. With the account's primary away the machine runs
as its own primary, refused the lease while the account's machines are about (one registered in
the last thirty days), says it waits, and joins when the primary takes the role again. A
machine the user took out (it left, was removed, or its grant ran out) stays out until Join
them on its card (`node.accountJoin`, asked on that machine alone); `[nodes] account_join =
false` keeps a machine to invites, and keeps the account's primary from letting one in. The
machine's row carries how it stands (`account`: joining, moving, waiting, failed, off, and for a
day joined, with where its data went), and its card says so.

The primary is the machine the user chose, and nothing else moves the role: a secondary that
loses its primary seeks it again however long it is gone, and never promotes itself. The
choice is `node.promote` (Make primary on a machine's card): on the primary it hands the role
to a linked backup at the next epoch; on a secondary that reaches no primary it names that
machine, which takes the role an epoch above every one it knows of, and the old primary,
back, hears the later choice and links to it. The choice is kept in the store
(`chosen_primary`), so a restart claims or seeks by it whatever `[node] role` says; the
epoch counts the choices, and a primary steps down only to a higher one the other end says
was chosen. A machine's name is the user's too: `node.rename` (Rename on its card) keeps it
in that machine's store over `[node] name` and the host name, and a machine that joins takes
the name its invite was given. Every transition of the role machine is a `node.state`.

Across networks the link goes through the server relay (`[nodes] relay = true`, the last
candidate): the secondary is a relay peer of its own grant, with the relay token its
enrollment gave it and no account of its own, the server routes it to the primary its
registry names, the same handshake runs inside the tunnel, and the join says `via: relay`.
The server's registry then arbitrates the role: a signed-in node waits for its link before
it claims, takes the primary role only with a grant, registers at every link-up, renews its
lease every `[nodes] registry_heartbeat_ms` while primary, and steps down when the server
names another holder. Its claims and a primary's register say `chosen`, and the server lets
no higher epoch without it (an older daemon that promoted itself while cut off) take a live
lease. Signed out, or on the free plan, the one-network rules above hold unchanged.

## Transfers

Send to… in a Files panel's menu, a file dropped from the desktop onto Files, or an agent's
`send_file` start a transfer on the machine it goes to, which pulls it from the sending one
over the node links, through the primary between two secondaries. It lands in the folder
picked, or that machine's Downloads folder, as `<name>.cophyla-part` until it is all there,
then under the first free of `name`, `name (1)`, …; nothing is overwritten. A link that drops
or a daemon that restarts leaves it `waiting`, and it carries on from what came. Cancel deletes
what came; a failed one keeps it for Retry until it is dismissed. Cancel or Dismiss of one whose
machine is offline takes it from every list at once; the primary keeps what was asked (kv
`transfer-ends`, 30 days) and does it on that machine when it rejoins. One a machine came back
without, its daemon having stopped before it kept it, ends as failed. Over 1 GiB through the relay
asks first, since the relay counts what it carries. The rows are in `<data>/transfers.json`.

An agent's `send_file` says why it sends (`reason`, one line of at most 120 characters, folded
and cut by the daemon): the user's ask shows it, the agent session it is sent to is told it
with where it landed, and the rail lists it under the file's or folder's name, above who sent
it between which machines. Dismiss all beside the Transfers heading dismisses every one that
ended, one `transfer.dismiss` each on the machine that keeps it.

A machine that shares folders alone (`--workspace`) sends and receives inside them, a workspace
node lending another person's folder neither, and a machine on an older Cophyla is named as
one to update. A hands machine sends and receives too, but pulls only what its primary sent it:
the primary writes down the source and path of each transfer it forwards to one (kv
`hands-pulls`, until it ends or a week) and serves that hands machine nothing else. A file pipe sends 128 KiB pieces with a 1 MiB window, acknowledged a quarter window at
a time.

## Tests

`bun test apps/cophylad` runs the hermetic suite, with the store's plan guard strict
(`bunfig.toml` preloads `test/preload.ts`); a statement a test prepares itself is not checked.
Under test a daemon runs its background jobs inline and starts no watchdog, unless it asks
(`backgroundWorker`, `watchdog`): a suite starts hundreds of daemons in one process. `test/foundation.test.ts` is milestone 0's
"done when" over a real socket; `test/attach.test.ts` is milestone 1's, over the socket with a
fake Claude registry and hook posts, no harness; `test/brain.test.ts` is milestone 3's, over
the socket with a scripted fake brain (`test/fakes/brain.ts`), a fake ACP agent
(`test/fakes/acp-agent.ts`) and a fake Gemini (`test/fakes/gemini.ts`), the real brain being
private and tested in its own repository; `test/brain-link.test.ts`,
`test/sessions-acp.test.ts`, `test/chat.test.ts`, `test/tasks.test.ts`, `test/tools.test.ts`,
`test/editable.test.ts`, `test/llm.test.ts`, `test/rpc-stdio.test.ts` and
`test/rpc-peer.test.ts` test those modules in pieces, and `test/llm-gemini.live.test.ts` runs
the real API when `GEMINI_API_KEY` is set; the `test/metrics-*.test.ts` files test the
metrics module on the fake engine, the Linux engine on `test/fixtures/proc/`, the Windows
engine on this machine when it is one, and the whole over the socket with the fake brain;
the `test/nodes-*.test.ts` files start two or three daemons in one process, invited and
joined over the loopback LAN listener with `test/nodes-helpers.ts`, for the link, forwarding,
forged rows and beacons (`test/nodes-hardening.test.ts`), the relay,
discovery on an in-memory LAN, replication, the user's choice of primary and the names
(`test/nodes-choice.test.ts`, `test/nodes-names.test.ts`) and metrics across the link, and, in
`test/nodes-relay-server.test.ts` and `test/nodes-registry.test.ts`, linked through the fake
server's relay with its registry arbitrating the role; the `test/grants-*.test.ts` files test
the store, enrollment and its refusals, the sealed link against injected and replayed records,
hands containment, the ends of grants and re-keying, confinement, and phone invites, and
`test/access-limited.test.ts` a phone its grant limits;
the `test/remote-*.test.ts` files and `test/remote.test.ts` test the remote desktop against
a fake Apollo over TLS (`test/fakes/apollo.ts`), a fake moonlight-web
(`test/fakes/moonlight-web.ts`) and a recorded exec in place of winget and moonlight
(`test/fakes/remote.ts`): the host API, the daemon with the host coming up, pairing and
opening through the gate, the proxy's ticket, cookie and WebSocket bridge, and the parts
alone, and `test/nodes-remote.test.ts` opens one node's desktop from another;
`test/views.test.ts` serves a fake view
directory through the module and the socket and checks the real `views/` for consistency;
the `test/cloud*.test.ts` files test the account against a fake server (`test/fakes/server.ts`:
the device flow over HTTP, the link with its own entitlement key, scripted hosted calls, the
beta feed behind the bearer, the relay routed by peer between its sockets, the registry's
lease, the pushes it was sent): login and logout through the socket, the route walk, forged
and expired tokens, hosted speech with the fake engines around it, the beta feed, the audit
without tokens, the exact set of methods the server ever sees, and reconnects;
`test/cloud-relay.test.ts` pairs a fake phone (`@cophyla/relay` against the fake server) and
says hello through the tunnel, `test/api-tunnel.test.ts` serves a tunnel with no cloud at
all, and `test/push.test.ts` opens asks with and without a phone connected. `test/sessions-claude.test.ts` and
`test/sessions-codex.test.ts` test each adapter in pieces, the Codex one against a fake
app-server (`test/fakes/codex-app-server.ts`); `test/sessions-muse.test.ts` tests Muse's
against a fake `muse serve` and `muse plugins` (`test/fakes/muse-serve.ts`), in tether and
headless. `test/codex-hooks-trust.test.ts` runs the trust
step against the real Codex binary in a throwaway `CODEX_HOME`, and skips when the binary is
absent; it touches nothing under the real `~/.codex`.

The harness integration tests drive real terminals in a pty (ConPTY on Windows) and are
skipped unless `COPHYLA_HARNESS_TESTS=1`:

```
COPHYLA_HARNESS_TESTS=1 bun test apps/cophylad/test/harness
```

They need `@lydell/node-pty` (a cophylad devDependency) hosted under Node
(`test/harness/pty-broker.mjs`; under Bun the typed input is lost on Windows and the child
is hung up on Linux, so `pty.ts` starts a Node broker whenever Node is on PATH,
`COPHYLA_PTY_HOST` forcing either host), a Claude and a Codex login (`CLAUDE_BIN`/`CODEX_BIN`
override the Windows install paths; elsewhere PATH), and, for `profiles.test.ts`, a second
Claude install under `~/.claude-accounts/extra`. Each runs the daemon in a temp home and
loads cophylad's hooks from a temp settings file or a temp `CODEX_HOME`, so nothing under the
real `~/.claude` or `~/.codex` is written. `test/harness/pty.test.ts` checks the driver
itself against a shell and runs with the suite.

Against this machine, `bun run cophylad --home <scratch>` with `install_hooks = false` lists the
live sessions without changing any harness config; `bun run apps/cophylad/scripts/peek.ts --home
<scratch>` prints `profile.list`, `session.list` and `workspace.list` from a running daemon, and
`bun run apps/cophylad/scripts/talk.ts --home <scratch>` is a chat client on stdin for the brain:
messages go out as `chat.send` (`/quick …` in quick mode), replies stream in, prompts print
with their options and are answered with `/answer <ask> <option>`, and tasks and sessions
print as they change.
