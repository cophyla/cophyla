// A leader of a folder's tools (`spawn_agent`, `close_agent`): what their arguments say, which
// folder a start goes to, and the words the model reads. The router (index.ts) checks them
// against the leaders, gates them as the caller (`agent.spawn`, `agent.close`), and starts or
// ends the agent where it runs, as the brain's starts and the user's stops go.

import { sessionModeRisk } from "@cophyla/protocol";
import type { LaunchMode, Workspace } from "@cophyla/protocol";

/** The modes a leader may start an agent in; a Codex agent takes the first and the last alone. */
export const SPAWN_MODES = ["default", "acceptEdits", "plan", "bypassPermissions"] as const;
export type SpawnMode = (typeof SPAWN_MODES)[number];

/** The longest first prompt a leader's start carries. */
export const SPAWN_PROMPT_MAX = 16_000;

export interface SpawnArgs {
  prompt: string;
  harness: "claude" | "codex";
  folder?: string;
  mode?: SpawnMode;
}

/** A folder a leader leads, with the machine it is on, as a start finds it. */
export interface LedFolder {
  workspace: Workspace;
  machine: string;
}

const MODE_WORDS: Record<SpawnMode, string> = { default: "default", acceptEdits: "accept edits", plan: "plan", bypassPermissions: "bypass permissions" };
export const HARNESS_NAMES: Record<"claude" | "codex", string> = { claude: "Claude Code", codex: "Codex" };

/** What `spawn_agent` was called with, or what is wrong with it; the harness the caller's own when it is one a leader starts. */
export function spawnArgs(args: Record<string, unknown>, callerHarness: string): SpawnArgs | { error: string } {
  const prompt = typeof args["prompt"] === "string" ? args["prompt"].trim() : "";
  if (!prompt) return { error: "spawn_agent needs prompt: what the agent is to do, its first message." };
  if (prompt.length > SPAWN_PROMPT_MAX) return { error: `prompt is at most ${SPAWN_PROMPT_MAX} characters; put the rest in a file in the folder and name it.` };
  const h = args["harness"];
  if (h !== undefined && h !== "claude" && h !== "codex") return { error: "harness is claude or codex." };
  const harness = h ?? (callerHarness === "codex" ? "codex" : "claude");
  const f = args["folder"];
  if (f !== undefined && typeof f !== "string") return { error: "folder is the name list_agents gives a folder you lead." };
  const m = args["mode"];
  if (m !== undefined && !(SPAWN_MODES as readonly unknown[]).includes(m)) return { error: `mode is one of ${SPAWN_MODES.join(", ")}.` };
  const mode = m as SpawnMode | undefined;
  if (harness === "codex" && mode !== undefined && mode !== "default" && mode !== "bypassPermissions") return { error: "a Codex agent starts in default or bypassPermissions mode." };
  return { prompt, harness, ...(typeof f === "string" && f.trim() ? { folder: f.trim() } : {}), ...(mode ? { mode } : {}) };
}

/** Whether a start lets the agent do more unasked than asking before each edit. */
export function spawnLoosens(mode: LaunchMode | undefined): boolean {
  return mode !== undefined && sessionModeRisk(mode) === "exec";
}

/** A folder as list_agents names it: its name, with its machine's when another folder it leads shares the name. */
export function folderName(f: LedFolder, all: LedFolder[]): string {
  const twin = all.some((o) => o !== f && o.workspace.name.toLowerCase() === f.workspace.name.toLowerCase());
  return twin ? `${f.workspace.name} on ${f.machine}` : f.workspace.name;
}

/**
 * The folder a start goes to: the one `named` names (by its name, its name and machine, its
 * path or its id), else the only one the leader leads; what is wrong otherwise.
 */
export function pickFolder(folders: LedFolder[], named: string | undefined): LedFolder | { error: string } {
  const names = folders.map((f) => folderName(f, folders)).join(", ");
  if (named === undefined) {
    if (folders.length === 1) return folders[0]!;
    return { error: `you lead ${folders.length} folders: name one in folder (${names}).` };
  }
  const key = named.toLowerCase();
  const slashes = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const matches = folders.filter(
    (f) => f.workspace.id === named || folderName(f, folders).toLowerCase() === key || `${f.workspace.name} on ${f.machine}`.toLowerCase() === key || slashes(f.workspace.path) === slashes(named),
  );
  if (matches.length === 1) return matches[0]!;
  const byName = matches.length === 0 ? folders.filter((f) => f.workspace.name.toLowerCase() === key) : matches;
  if (byName.length === 1) return byName[0]!;
  if (byName.length > 1) return { error: `${named} names more than one folder you lead: name it with its machine (${names}).` };
  return { error: `you do not lead a folder ${named}: the ones you lead are ${names}.` };
}

/** The words of the ask, when a start is asked about: who starts what, where, in which mode. */
export function spawnAsk(leader: string, harness: "claude" | "codex", folder: string, mode: SpawnMode | undefined, prompt: string): { title: string; detail: string } {
  return { title: `Let ${leader} start a ${HARNESS_NAMES[harness]} agent in ${folder}${mode ? ` in ${MODE_WORDS[mode]} mode` : ""}?`, detail: prompt };
}

/** A start, as the model reads it. */
export function startedText(p: { alias?: string; harness: "claude" | "codex"; folder: string; machine: string; id: string; mode?: SpawnMode }): string {
  const who = p.alias ? `${p.alias}, a ${HARNESS_NAMES[p.harness]} agent,` : `a ${HARNESS_NAMES[p.harness]} agent`;
  return `Started ${who} in ${p.folder} on ${p.machine}${p.mode ? ` in ${MODE_WORDS[p.mode]} mode` : ""}, with your prompt as its first message (${p.id}). You lead it: its asks and its last words come to you, send_message reaches it as your user, and close_agent ends it.`;
}

/** A refusal of `spawn_agent` or `close_agent`, as the model reads it. */
export function leadToolRefusal(tool: "spawn_agent" | "close_agent", e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  const why = text.endsWith(".") ? text.slice(0, -1) : text;
  const lead = tool === "spawn_agent" ? "Not started" : "Not closed";
  return /^not (started|closed)/i.test(why) ? `${why}.` : `${lead}: ${why}.`;
}
