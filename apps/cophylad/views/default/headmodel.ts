// A session's ⚙ menu, pure: what it offers to switch (the Claude profile it runs under, its
// model, its effort), what each shows now, and why one cannot be switched from here. The rest of
// the menu (text size, Pin, Track, Web, Connect, Lead) is the header's own controls moved in.
//
// The model and the effort are typed into the session's terminal as `/model` and `/effort`
// (`session.setModel`), so only a Claude session in a terminal Cophyla runs takes them; the
// session says what it runs at in its stats, from its next turn, so what the user picked here
// shows until then. Another profile means another account: the session is ended and its
// conversation reopened under that one (`session.reopen` with `restart`), asked first.

import type { EffortLevel, HarnessProfile, ClientSession as Session } from "@cophyla/protocol";
import type { ViewState } from "./model.ts";

/** The protocol's effort levels, low to max: a view takes nothing from the protocol but its types. */
export const EFFORT_LEVELS: readonly EffortLevel[] = ["low", "medium", "high", "xhigh", "max"];

/** Claude Code's aliases for its latest models, which `/model` takes: the default first. */
export const MODEL_CHOICES = [
  { value: "default", label: "Default" },
  { value: "fable", label: "Fable" },
  { value: "opus", label: "Opus" },
  { value: "sonnet", label: "Sonnet" },
  { value: "haiku", label: "Haiku" },
] as const;

export const EFFORT_WORDS: Record<EffortLevel, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };

/** What the user picked here for a session, and what its stats said then: shown until they move. */
export interface HeadPick {
  model?: string;
  effort?: EffortLevel;
  was: { model?: string; effort?: string };
}

/** One of the menu's three rows: what it shows, what it offers, and why it is not offered when it is not. */
export interface HeadRow<T extends string> {
  /** The value picked in it now, when it is one of the choices. */
  value?: T;
  /** What it runs at, in words, when it is known. */
  words?: string;
  choices: { value: T; label: string }[];
  /** Why it cannot be switched from here; absent when it can. */
  why?: string;
}

export interface HeadSettings {
  profile: HeadRow<string>;
  model: HeadRow<string>;
  effort: HeadRow<EffortLevel>;
  /** The menu offers these rows at all: a Claude session's. */
  claude: boolean;
}

/** The alias of a model id the session ran: `claude-opus-5-5` is `opus`; one of none is undefined. */
export function modelAlias(id: string | undefined): string | undefined {
  if (!id) return undefined;
  const m = /^(?:claude-)?(fable|opus|sonnet|haiku)\b/i.exec(id);
  return m ? m[1]!.toLowerCase() : MODEL_CHOICES.some((c) => c.value === id) ? id : undefined;
}

/** A model id in words: `claude-opus-5-5` is Opus 5.5, `claude-sonnet-5-5[1m]` Sonnet 5.5 (1M); another as it is. */
export function modelWords(id: string | undefined): string | undefined {
  if (!id) return undefined;
  const m = /^claude-(fable|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/i.exec(id);
  if (!m) return MODEL_CHOICES.find((c) => c.value === id)?.label ?? id;
  const family = m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1).toLowerCase();
  return `${family} ${m[2]}${m[3] !== undefined ? `.${m[3]}` : ""}${m[4] ? " (1M)" : ""}`;
}

/**
 * What of a pick still shows for a session: each part until its stats name another model, or
 * another effort, than they did when it was picked. Claude Code may never write the effort down,
 * so an effort picked shows until another is picked or the stats say one.
 */
export function livePick(s: Session, pick: HeadPick | undefined): HeadPick | undefined {
  if (!pick) return undefined;
  const out: HeadPick = { was: pick.was };
  if (pick.model !== undefined && s.stats?.model === pick.was.model) out.model = pick.model;
  if (pick.effort !== undefined && s.stats?.effort === pick.was.effort) out.effort = pick.effort;
  return out.model !== undefined || out.effort !== undefined ? out : undefined;
}

function machineName(state: ViewState, s: Session): string {
  return state.nodes.get(s.node)?.name ?? "that machine";
}

/** The Claude profiles of the session's machine it could run under, its own among them. */
export function profileChoices(state: ViewState, s: Session): HarnessProfile[] {
  return [...state.profiles.values()].filter((p) => p.node === s.node && p.harness === s.harness && (p.status !== "missing" || p.id === s.profile)).sort((a, b) => (a.id === s.profile ? -1 : b.id === s.profile ? 1 : a.name.localeCompare(b.name)));
}

/** Why none of the three can be switched from here, said once for all: a session not Claude's in a terminal Cophyla types into. */
function typedWhy(state: ViewState, s: Session): string | undefined {
  if (!state.scopes.includes("sessions:write")) return "This app may not change agents";
  if (s.status === "ended") return "Turn it on to change it";
  if (s.harness === "codex") return "Codex changes these with /model in its terminal";
  if (s.harness !== "claude") return `${s.harness} changes these in its own terminal`;
  if (s.native.transport === "acp") return "It runs headless, at what it was started with";
  if (s.native.terminal === undefined) return "It runs in a window of your own: /model and /effort there change it";
  if (state.nodes.get(s.node)?.capabilities.models !== true) return `Update Cophyla on ${machineName(state, s)} to change it from here`;
  return undefined;
}

/** Why the session cannot move to another profile from here, or undefined. */
function profileWhy(state: ViewState, s: Session, choices: HarnessProfile[]): string | undefined {
  if (!state.scopes.includes("sessions:write")) return "This app may not change agents";
  if (s.harness !== "claude") return "Only a Claude agent moves to another account";
  if (s.native.transport === "acp") return "It runs headless, under the account it was started with";
  if (choices.length < 2) return `${machineName(state, s)} has no other Claude account`;
  const caps = state.nodes.get(s.node)?.capabilities;
  if (caps?.reopenProfile !== true || (s.status !== "ended" && caps.restart !== true)) return `Update Cophyla on ${machineName(state, s)} to move it from here`;
  return undefined;
}

/** What the session's ⚙ menu offers: its profile, model and effort, as each stands. */
export function headSettings(state: ViewState, s: Session, pick?: HeadPick): HeadSettings {
  const claude = s.harness === "claude";
  const live = livePick(s, pick);
  const profiles = profileChoices(state, s);
  const own = state.profiles.get(s.profile);
  const typed = typedWhy(state, s);
  const ranModel = s.stats?.model;
  const ranEffort = s.stats?.effort;
  const modelValue = live?.model ?? modelAlias(ranModel);
  const effortValue = live?.effort ?? (EFFORT_LEVELS as readonly string[]).find((e) => e === ranEffort);
  const profileRow: HeadRow<string> = { value: s.profile, words: own?.name ?? s.profile.replace(/^prof_/, "").slice(0, 6), choices: profiles.map((p) => ({ value: p.id, label: p.status === "unauthenticated" ? `${p.name} (signed out)` : p.name })) };
  const pWhy = profileWhy(state, s, profiles);
  if (pWhy) profileRow.why = pWhy;
  if (!profileRow.choices.some((c) => c.value === s.profile)) profileRow.choices.unshift({ value: s.profile, label: profileRow.words! });
  const modelRow: HeadRow<string> = { choices: MODEL_CHOICES.map((c) => ({ ...c })) };
  if (modelValue !== undefined) modelRow.value = modelValue;
  const mWords = live?.model !== undefined ? MODEL_CHOICES.find((c) => c.value === live.model)?.label : modelWords(ranModel);
  if (mWords !== undefined) modelRow.words = mWords;
  if (typed) modelRow.why = typed;
  const effortRow: HeadRow<EffortLevel> = { choices: EFFORT_LEVELS.map((e) => ({ value: e, label: EFFORT_WORDS[e] })) };
  if (effortValue !== undefined) {
    effortRow.value = effortValue as EffortLevel;
    effortRow.words = EFFORT_WORDS[effortValue as EffortLevel];
  } else if (ranEffort) effortRow.words = ranEffort;
  if (typed) effortRow.why = typed;
  return { claude, profile: profileRow, model: modelRow, effort: effortRow };
}

/** The question before a session moves to another profile: what happens to it, in a line. */
export function restartWords(state: ViewState, s: Session, profile: string): { title: string; detail: string } {
  const name = state.profiles.get(profile)?.name ?? "that account";
  // One ended for its restart is still being restarted, not turned on.
  if (s.status === "ended" && !state.restarting.has(s.id)) return { title: `Turn it on under ${name}?`, detail: `It goes on with the same conversation, signed in as ${name}.` };
  const cut = s.status === "busy" ? " Its turn now is cut short." : "";
  return { title: `Restart it under ${name}?`, detail: `It ends this agent's process and reopens the same conversation signed in as ${name}, in the mode it is in.${cut}` };
}
