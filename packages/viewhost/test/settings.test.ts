// The host's settings, without a DOM: the rows the panel draws for each machine, harness and
// profile (the usual account and what Automatic would pick, sign-in state, usage, where a
// launch came from), what a save and a reset send, and the note a failure leaves beside
// what failed. Then the node's speech: the engine, its voice counted from 1, its status in
// words, what a pick and a reset send, and the second-by-second read while an engine loads.
// Where an online engine goes first and the node's own keys: the choice under an online engine
// only, the key rows in words with only the last four, and what a route, a key and a clear send.
// The node's wake words: a box per phrase with how it is said, what listens in words, and the
// list a tick, an untick and a reset send. Then what Cophyla listens for: each listener's
// line, a Remove, and a node with none. Last, the chat: where the session it runs in stands,
// the harness and the account it runs on with what Automatic picked, what a pick and a
// restart send, and a node from before the chat ran in a session. And the host itself, where it
// is a paired device of its own: when its access ends, in words. On the Sessions page, the
// switches for asks and notes, and where a link in an agent's chat opens, on a host with web tabs only.

import { describe, expect, test } from "bun:test";
import type { AssistantState, HarnessProfile, Listener, Node, VoiceSettings } from "@cophyla/protocol";
import { chatRow, CLEAN_HELP, deviceEnds, durationWords, joinFlags, keyRows, launchKey, listenerLine, megabytes, micOptions, speakerOptions, RECORDING_LIMITS, ROUTE_CHOICES, SettingsModel, settingsRows, SPEECH_POLL_MS, SPEECH_SPEEDS, speechRow, splitFlags, sttRow, trackerRow, notesRow, pinsRows, PIN_IDLE_CHOICES, usageText, usualKey, WEB_LINKS_CHOICES, webLinksRow, wakeRow } from "../src/settings.ts";

const DESK = "node_01ARZ3NDEKTSV4RRFFQ69G5FAV";
const LAPTOP = "node_01ARZ3NDEKTSV4RRFFQ69G5FAW";

const node = (id: string, name: string): Node => ({
  id,
  name,
  role: "primary",
  status: "online",
  via: "direct",
  platform: "windows",
  scope: { kind: "machine" },
  capabilities: { harnesses: ["claude"], voice: { wake: false, stt: false, tts: false }, remote: false, brain: false },
  versions: { platform: "0.8.0", protocol: 1 },
  lastSeen: 1,
});

const profile = (id: string, over: Partial<HarnessProfile> = {}): HarnessProfile => ({ id, node: DESK, harness: "claude", name: id, configDir: `C:/${id}`, env: {}, origin: "user", status: "ok", ...over });

const PROFILES: HarnessProfile[] = [
  profile("prof_home", { name: "home", origin: "discovered", default: true, defaultBy: "recent", automatic: "recent", launch: { mode: "auto", args: ["--settings", "C:/Users/me/.claude/settings.json"], source: "mirrored", at: 1000 } }),
  profile("prof_work", { name: "work", launch: { args: ["--effort", "high"], source: "config" } }),
  profile("prof_codex", { name: "default", harness: "codex", origin: "discovered", default: true, defaultBy: "discovered", automatic: "discovered" }),
  profile("prof_far", { node: LAPTOP, name: "far", status: "unauthenticated", default: true, defaultBy: "discovered", automatic: "discovered" }),
];

const time = (at: number) => `t${at}`;

describe("settings rows", () => {
  test("a machine each by name, Claude before Codex; the usual account, what Automatic picks and why, sign-in, usage and each launch's source", () => {
    const rows = settingsRows({ nodes: [node(DESK, "desk"), node(LAPTOP, "air")], profiles: PROFILES, limits: { prof_home: { at: 1, session: { percent: 41.4 }, weekly: { percent: 93 } } }, now: 2000, time });
    expect(rows.map((m) => m.name)).toEqual(["air", "desk"]);
    const desk = rows[1]!;
    expect(desk.harnesses.map((h) => h.label)).toEqual(["Claude", "Codex"]);
    const claude = desk.harnesses[0]!;
    expect(claude.usual).toMatchObject({ key: usualKey(DESK, "claude"), value: "" });
    expect(claude.usual.options).toEqual([
      { value: "", label: "Automatic (home, your latest session's)" },
      { value: "prof_home", label: "home" },
      { value: "prof_work", label: "work" },
    ]);
    const [home, work] = claude.profiles;
    expect(home).toMatchObject({ name: "home", signedIn: "Signed in", usage: "Session 41% · Week 93%", usual: true });
    expect(home!.launch).toMatchObject({ mode: "auto", flags: "--settings C:/Users/me/.claude/settings.json", source: "Mirrored from your own session at t1000.", reset: false, dirty: false });
    expect(work).toMatchObject({ usage: "Usage not known", usual: false });
    expect(work!.launch).toMatchObject({ mode: "", flags: "--effort high", source: "From config.toml ([[profiles]] args)." });
    // Codex has usage and the usual account, no launch.
    expect(desk.harnesses[1]!.profiles[0]!.launch).toBeUndefined();
    // Another machine's signed-out profile says so in the choice.
    expect(rows[0]!.harnesses[0]!.usual.options[1]).toEqual({ value: "prof_far", label: "far (not signed in)" });
    expect(rows[0]!.harnesses[0]!.profiles[0]!.signedIn).toBe("Not signed in");
  });

  test("Muse comes after Claude and Codex, with its usual account and usage and no launch", () => {
    const muse = profile("prof_muse", { name: "default", harness: "muse", origin: "discovered", default: true, defaultBy: "discovered", automatic: "discovered" });
    const rows = settingsRows({ nodes: [node(DESK, "desk")], profiles: [muse, ...PROFILES.filter((p) => p.node === DESK)], limits: { prof_muse: { at: 1, session: { percent: 12 }, weekly: { percent: 3 } } }, now: 2000, time });
    expect(rows[0]!.harnesses.map((h) => h.label)).toEqual(["Claude", "Codex", "Muse"]);
    const section = rows[0]!.harnesses[2]!;
    expect(section.usual).toMatchObject({ key: usualKey(DESK, "muse"), value: "" });
    expect(section.profiles[0]).toMatchObject({ name: "default", signedIn: "Signed in", usage: "Session 12% · Week 3%", usual: true });
    expect(section.profiles[0]!.launch).toBeUndefined();
  });

  test("a profile picked in the app is the choice; one with nothing set says where a launch will come from; a draft shows and is dirty only when it differs", () => {
    const picked = PROFILES.map((p) => (p.id === "prof_work" ? { ...p, default: true, defaultBy: "you" as const, launch: { mode: "plan" as const, args: [], source: "you" as const } } : p.id === "prof_home" ? { ...p, default: undefined, defaultBy: undefined } : p));
    const bare = { ...PROFILES[0]!, launch: undefined };
    const drafts = new Map([
      ["prof_work", { mode: "plan", flags: "" }],
      ["prof_home", { mode: "", flags: "--effort low" }],
    ]);
    const rows = settingsRows({ nodes: [], profiles: [...picked.filter((p) => p.id !== "prof_home"), bare], limits: {}, drafts, now: 2000, time });
    const claude = rows[0]!.harnesses[0]!;
    expect(rows[0]!.name).toBe(DESK);
    expect(claude.usual.value).toBe("prof_work");
    const work = claude.profiles.find((p) => p.id === "prof_work")!.launch!;
    expect(work).toMatchObject({ source: "Set here.", reset: true, dirty: false });
    const home = claude.profiles.find((p) => p.id === "prof_home")!.launch!;
    expect(home).toMatchObject({ flags: "--effort low", dirty: true });
    expect(home.source).toBe("Nothing set: sessions start as this profile's own settings say. Start one yourself and its flags are used.");
  });

  test("a mode the list does not name is kept as a choice", () => {
    const rows = settingsRows({ nodes: [], profiles: [profile("p", { launch: { mode: "dontAsk", args: [], source: "mirrored" } })], limits: {}, now: 1, time });
    expect(rows[0]!.harnesses[0]!.profiles[0]!.launch!.extraMode).toEqual({ value: "dontAsk", label: "Don't ask" });
  });

  test("usage reads each window it has", () => {
    expect(usageText(undefined)).toBe("Usage not known");
    expect(usageText({ at: 1 })).toBe("Usage not known");
    expect(usageText({ at: 1, weekly: { percent: 7.6 } })).toBe("Week 8%");
  });

  test("flags split as a shell splits them, and join back to the same words", () => {
    const words = ["--add-dir", "C:\\My Code", "--append-system-prompt", 'be "brief"', "--effort", "high", "C:\\plain", "C:\\my dir\\", 'a\\"b', "a\\\\b c", ""];
    expect(splitFlags(joinFlags(words))).toEqual(words);
    // A Windows path shows as it is typed.
    expect(joinFlags(["--add-dir", "C:\\My Code"])).toBe('--add-dir "C:\\My Code"');
    expect(splitFlags(`--a 'x y' --b\\ c --c C:\\dir`)).toEqual(["--a", "x y", "--b c", "--c", "C:\\dir"]);
    expect(splitFlags("   ")).toEqual([]);
  });
});

/** A connection that answers from handlers and records what it was asked. */
function fakeConnection(handlers: Record<string, (params: Record<string, unknown>) => unknown>) {
  const asked: { method: string; params: Record<string, unknown> }[] = [];
  const request = async <T>(method: string, params: unknown): Promise<T> => {
    asked.push({ method, params: params as Record<string, unknown> });
    const h = handlers[method];
    if (!h) throw new Error(`no ${method}`);
    return h(params as Record<string, unknown>) as T;
  };
  return { request, asked };
}

describe("the settings model", () => {
  test("loads the profiles, the machines and then the limits; a failed limits read leaves usage unknown", async () => {
    const { request, asked } = fakeConnection({
      "profile.list": () => ({ profiles: PROFILES }),
      "node.list": () => ({ nodes: [node(DESK, "desk")] }),
      "profile.limits": () => {
        throw new Error("slow");
      },
    });
    let draws = 0;
    const m = new SettingsModel(request, () => draws++);
    await m.load();
    expect(asked.map((a) => a.method)).toEqual(["profile.list", "node.list", "profile.limits"]);
    expect(m.note).toBe("");
    expect(m.limits).toEqual({});
    expect(draws).toBeGreaterThanOrEqual(3);
  });

  test("a save sends the draft's mode and split flags; a reset sends null; the usual account goes out and the list is read again", async () => {
    let profiles = PROFILES;
    const { request, asked } = fakeConnection({
      "profile.list": () => ({ profiles }),
      "node.list": () => ({ nodes: [] }),
      "profile.limits": () => ({ limits: {} }),
      "profile.update": (p) => ({ profile: { ...profiles.find((x) => x.id === p["id"])!, launch: { args: [], source: "you" } } }),
    });
    const m = new SettingsModel(request, () => {});
    await m.load();
    m.edit("prof_work", { mode: "bypassPermissions", flags: `--effort high --add-dir "C:\\My Code"` });
    const drawn: boolean[] = [];
    const watching = new SettingsModel(request, () => drawn.push(watching.drafts.has("prof_work")));
    watching.profiles = m.profiles;
    watching.edit("prof_work", { mode: "", flags: "--effort low" });
    await watching.saveLaunch("prof_work");
    // The last draw after a save shows the saved launch, not the draft.
    expect(drawn.at(-1)).toBe(false);
    await m.saveLaunch("prof_work");
    expect(asked.at(-1)).toEqual({ method: "profile.update", params: { node: DESK, id: "prof_work", patch: { launch: { mode: "bypassPermissions", args: ["--effort", "high", "--add-dir", "C:\\My Code"] } } } });
    expect(m.drafts.has("prof_work")).toBe(false);
    await m.resetLaunch("prof_work");
    expect(asked.at(-1)!.params).toEqual({ node: DESK, id: "prof_work", patch: { launch: null } });
    // Picking a profile, then Automatic again: the picked one is let go.
    await m.setUsual(DESK, "claude", "prof_work");
    expect(asked.at(-2)!.params).toEqual({ node: DESK, id: "prof_work", patch: { usual: true } });
    expect(asked.at(-1)!.method).toBe("profile.list");
    profiles = profiles.map((p) => (p.id === "prof_work" ? { ...p, defaultBy: "you" } : p));
    m.profiles = profiles;
    await m.setUsual(DESK, "claude", "");
    expect(asked.at(-2)!.params).toEqual({ node: DESK, id: "prof_work", patch: { usual: null } });
  });

  test("a failed save leaves a note beside it and keeps the draft; the next edit clears the note", async () => {
    const { request } = fakeConnection({
      "profile.list": () => ({ profiles: PROFILES }),
      "node.list": () => ({ nodes: [] }),
      "profile.limits": () => ({ limits: {} }),
      "profile.update": () => {
        throw new Error("--resume is cophylad's to set");
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.load();
    m.edit("prof_home", { mode: "", flags: "--resume x" });
    await m.saveLaunch("prof_home");
    expect(m.notes.get(launchKey("prof_home"))).toBe("Not saved: --resume is cophylad's to set");
    expect(m.drafts.get("prof_home")).toEqual({ mode: "", flags: "--resume x" });
    const row = m.sections(2000, time)[0]!.harnesses[0]!.profiles.find((p) => p.id === "prof_home")!.launch!;
    expect(row).toMatchObject({ note: "Not saved: --resume is cophylad's to set", flags: "--resume x", dirty: true, busy: false });
    m.edit("prof_home", { mode: "", flags: "--effort low" });
    expect(m.notes.has(launchKey("prof_home"))).toBe(false);
  });

  test("the profiles that cannot be read say so where the list would be", async () => {
    const { request } = fakeConnection({ "node.list": () => ({ nodes: [] }) });
    const m = new SettingsModel(request, () => {});
    await m.load();
    expect(m.note).toBe("The agents' settings could not be read: no profile.list");
    expect(m.sections()).toEqual([]);
  });
});

const GPL = { covers: "espeak-ng, built into the runtime", name: "GPL-3.0", url: "https://github.com/espeak-ng/espeak-ng/blob/master/COPYING" };
const ENGINES: VoiceSettings["engines"] = [
  { id: "piper", stage: "tts", label: "Piper", detail: "The fastest.", local: true, installed: true, licences: [GPL] },
  { id: "kokoro", stage: "tts", label: "Kokoro", detail: "Sounds the most natural.", local: true, installed: false, bytes: 329_000_000, licences: [{ covers: "Kokoro 82M", name: "Apache-2.0", url: "https://huggingface.co/hexgrad/Kokoro-82M" }, GPL] },
  { id: "chatterbox", stage: "tts", label: "Chatterbox", detail: "Your own voice.", local: false },
  { id: "off", stage: "tts", label: "Off", detail: "Replies are shown, not spoken.", local: false },
  { id: "nemotron", stage: "stt", label: "Nemotron", detail: "On this computer.", local: true, installed: false, bytes: 484_000_000, licences: [GPL] },
  { id: "server", stage: "stt", label: "Hosted", detail: "Your account's.", local: false },
  { id: "off", stage: "stt", label: "Off", detail: "Nothing is transcribed.", local: false },
];
/** The same, with Kokoro installed. */
const KOKORO_IN = ENGINES.map((e) => (e.id === "kokoro" ? { ...e, installed: true } : e));
const speech = (over: Partial<VoiceSettings> = {}): VoiceSettings => ({
  enabled: true,
  tts: "piper",
  source: "config",
  voice: 0,
  voices: 904,
  speed: 1,
  stage: { status: "ready", engine: "piper" },
  stt: "server",
  sttSource: "config",
  sttStage: { status: "ready", engine: "server" },
  engines: ENGINES,
  ...over,
});

describe("the node's speech", () => {
  test("the row: the engine, its voice from 1, its status in words, and where the choice came from", () => {
    expect(speechRow(speech())).toMatchObject({ engine: "piper", voice: 1, voices: 904, status: "Piper is ready.", trouble: false, canPreview: true, source: "From config.toml.", reset: false, detail: "The fastest." });
    expect(speechRow(speech({ tts: "kokoro", source: "app", voice: 3, voices: 11, stage: { status: "loading", engine: "kokoro" }, engines: KOKORO_IN }))).toMatchObject({ status: "Loading Kokoro…", canPreview: false, voice: 4, source: "Picked here.", reset: true });
    expect(speechRow(speech({ tts: "chatterbox", stage: { status: "loading" } })).status).toContain("the first time takes several minutes");
    expect(speechRow(speech({ tts: "chatterbox", voices: 1, stage: { status: "unavailable", reason: "no GPU" } }))).toMatchObject({ status: "Chatterbox cannot speak: no GPU", trouble: true, canPreview: false });
    // One voice is no choice: the number is not shown.
    expect(speechRow(speech({ tts: "chatterbox", voices: 1 })).voices).toBeUndefined();
    expect(speechRow(speech({ tts: "off", stage: { status: "off" } }))).toMatchObject({ status: "Replies are not spoken.", canPreview: false });
    expect(speechRow(speech({ enabled: false }))).toMatchObject({ trouble: true, canPreview: false });
    expect(speechRow(speech({ enabled: false })).status).toContain("config.toml");
  });

  test("the speed: every one offered, one set some other way among them, and none where nothing is read out", () => {
    const row = speechRow(speech());
    expect(row.speed).toBe(1);
    expect(row.speeds!.map((o) => o.label)).toEqual(["0.75×", "1×", "1.25×", "1.5×", "1.75×", "2×", "2.5×"]);
    expect(row.speeds!.map((o) => Number(o.value))).toEqual(SPEECH_SPEEDS);
    expect(speechRow(speech({ speed: 3 })).speeds!.map((o) => o.label).slice(-2)).toEqual(["2.5×", "3×"]);
    expect(speechRow(speech({ speed: 1.1 })).speeds!.map((o) => o.value).slice(0, 3)).toEqual(["0.75", "1", "1.1"]);
    // Every engine reads at it, whatever its voices: Chatterbox has one.
    expect(speechRow(speech({ tts: "chatterbox", voices: 1, speed: 2 }))).toMatchObject({ speed: 2 });
    expect(speechRow(speech({ tts: "off", stage: { status: "off" } })).speeds).toBeUndefined();
    expect(speechRow(speech({ enabled: false })).speeds).toBeUndefined();
    expect(sttRow(speech()).speeds).toBeUndefined();
    const { speed: _, ...old } = speech();
    expect(speechRow(old as VoiceSettings).speeds).toBeUndefined();
  });

  test("the longest recording: ten minutes to an hour, one set some other way among them, the engine's own limit said, and none where nothing is transcribed", () => {
    const row = sttRow(speech({ recordingLimit: 600 }));
    expect(row.recording).toBe(600);
    expect(row.recordings!.map((o) => o.label)).toEqual(["10 minutes", "15 minutes", "20 minutes", "30 minutes", "45 minutes", "1 hour"]);
    expect(row.recordings!.map((o) => Number(o.value))).toEqual(RECORDING_LIMITS);
    expect(row.recordingHelp).toBe("How long one recording can go on before it stops by itself. A sound tells you when it does.");
    expect(sttRow(speech({ recordingLimit: 120 })).recordings!.map((o) => o.label).slice(0, 2)).toEqual(["2 minutes", "10 minutes"]);
    // An engine that hears less says so.
    const whisper = sttRow(speech({ stt: "whisper-base", sttStage: { status: "ready", engine: "whisper-base" }, recordingLimit: 1800, sttLimit: 30 }));
    expect(whisper.recordingHelp).toContain("hears 30 seconds at most, so a recording stops there.");
    expect(sttRow(speech({ recordingLimit: 1800, sttLimit: 3000 })).recordingHelp).not.toContain("at most");
    // Speech has none; nor transcription turned off, voice off, or a node that cannot set it.
    expect(speechRow(speech({ recordingLimit: 600 })).recordings).toBeUndefined();
    expect(sttRow(speech({ stt: "off", sttStage: { status: "off" }, recordingLimit: 600 })).recordings).toBeUndefined();
    expect(sttRow(speech({ enabled: false, recordingLimit: 600 })).recordings).toBeUndefined();
    expect(sttRow(speech()).recordings).toBeUndefined();
    expect(durationWords(60)).toBe("1 minute");
    expect(durationWords(7200)).toBe("2 hours");
    expect(durationWords(90)).toBe("1.5 minutes");
  });

  test("Clean up speech: a switch for an online engine, saying what it does, and none for one on this computer or from a node that cannot", () => {
    const row = sttRow(speech({ sttClean: false }));
    expect(row.clean).toBe(false);
    expect(sttRow(speech({ sttClean: true })).clean).toBe(true);
    expect(CLEAN_HELP).toContain("ums, uhs, stutters and false starts");
    expect(CLEAN_HELP).toContain("word for word");
    // local engines do no cleanup; nor transcription turned off, speech, or an older node
    expect(sttRow(speech({ stt: "moonshine-tiny", sttStage: { status: "ready", engine: "moonshine-tiny" }, sttClean: false, engines: [...ENGINES, { id: "moonshine-tiny", stage: "stt", label: "Moonshine Tiny", detail: "", local: true, installed: true }] })).clean).toBeUndefined();
    expect(sttRow(speech({ stt: "off", sttStage: { status: "off" }, sttClean: false })).clean).toBeUndefined();
    expect(speechRow(speech({ sttClean: false })).clean).toBeUndefined();
    expect(sttRow(speech()).clean).toBeUndefined();
  });

  test("Clean up speech on sends it, off hands it back, and the state it is in already sends nothing", async () => {
    let now = speech({ sttClean: false });
    const { request, asked } = fakeConnection({
      "voice.settings": () => now,
      "voice.configure": (p) => (now = { ...now, sttClean: p["sttClean"] === true }),
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.setClean(true);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { sttClean: true } });
    expect(m.sttRow()?.clean).toBe(true);
    await m.setClean(false);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { sttClean: null } });
    const before = asked.length;
    await m.setClean(false);
    expect(asked.length).toBe(before);
    m.dispose();
  });

  test("a recording's length goes out as it is, ten minutes as the node's own, and the one set already sends nothing", async () => {
    let now = speech({ recordingLimit: 600 });
    const { request, asked } = fakeConnection({
      "voice.settings": () => now,
      "voice.configure": (p) => (now = { ...now, recordingLimit: (p["recordingLimit"] as number | null) ?? 600 }),
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.setRecordingLimit(1800);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { recordingLimit: 1800 } });
    expect(m.sttRow()?.recording).toBe(1800);
    await m.setRecordingLimit(600);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { recordingLimit: null } });
    const before = asked.length;
    await m.setRecordingLimit(600);
    await m.setRecordingLimit(Number.NaN);
    expect(asked.length).toBe(before);
    m.dispose();
  });

  test("a speed goes out as it is, and the one set already, or none, sends nothing", async () => {
    let now = speech();
    const { request, asked } = fakeConnection({
      "voice.settings": () => now,
      "voice.configure": (p) => (now = { ...now, speed: p["speed"] as number }),
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.setSpeed(2);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { speed: 2 } });
    expect(m.speechRow()?.speed).toBe(2);
    const before = asked.length;
    await m.setSpeed(2);
    await m.setSpeed(Number.NaN);
    expect(asked.length).toBe(before);
    m.dispose();
  });

  test("a pick sends the engine, a voice goes out counted from 0, and a reset hands both back", async () => {
    let now = speech();
    const { request, asked } = fakeConnection({
      "voice.settings": () => now,
      "voice.configure": (p) => {
        now = { ...now, ...(p["tts"] ? { tts: p["tts"] as VoiceSettings["tts"], source: "app" as const } : {}), ...(typeof p["voice"] === "number" ? { voice: p["voice"] } : {}) };
        return now;
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    expect(m.speechRow()?.engine).toBe("piper");
    await m.setEngine("kokoro");
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { tts: "kokoro" } });
    await m.setVoice(5);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { voice: 4 } });
    // The voice already set, one out of range, and nothing at all send nothing.
    const before = asked.length;
    await m.setVoice(5);
    await m.setVoice(0);
    await m.setVoice(905);
    await m.setVoice(Number.NaN);
    expect(asked.length).toBe(before);
    await m.setEngine(null);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { tts: null, voice: null } });
    m.dispose();
  });

  test("while an engine loads the model asks again each second, and stops when the panel closes", async () => {
    let reads = 0;
    const { request } = fakeConnection({
      "voice.settings": () => {
        reads++;
        return speech({ tts: "kokoro", engines: KOKORO_IN, stage: reads >= 2 ? { status: "ready", engine: "kokoro" } : { status: "loading", engine: "kokoro" } });
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    expect(m.speechRow()?.status).toBe("Loading Kokoro…");
    await new Promise((r) => setTimeout(r, SPEECH_POLL_MS + 300));
    expect(m.speechRow()?.status).toBe("Kokoro is ready.");
    expect(reads).toBe(2);
    await new Promise((r) => setTimeout(r, SPEECH_POLL_MS + 200));
    expect(reads).toBe(2);

    let loading = 0;
    const slow = fakeConnection({ "voice.settings": () => (loading++, speech({ stage: { status: "loading", engine: "piper" } })) });
    const closed = new SettingsModel(slow.request, () => {});
    await closed.loadSpeech();
    closed.dispose();
    await new Promise((r) => setTimeout(r, SPEECH_POLL_MS + 200));
    expect(loading).toBe(1);
  }, 10_000);

  test("an engine not installed says so, lists what it comes under, and offers the install with its size; one not local offers none", () => {
    const row = speechRow(speech({ tts: "kokoro", source: "app", stage: { status: "uninstalled", engine: "kokoro" } }));
    expect(row).toMatchObject({ status: "Kokoro is not installed on this computer.", trouble: false, canPreview: false });
    expect(row.install).toEqual({ licences: ENGINES[1]!.licences!, bytes: 329_000_000 });
    expect(row.options.find((o) => o.value === "kokoro")!.label).toBe("Kokoro (not installed)");
    expect(megabytes(329_000_000)).toBe("329 MB");
    expect(speechRow(speech()).install).toBeUndefined();
    expect(speechRow(speech({ tts: "chatterbox", stage: { status: "loading", engine: "chatterbox" } })).install).toBeUndefined();
    // While it installs the row says how far, and every control waits; a failed one says why.
    const installing = speechRow(speech({ tts: "kokoro", stage: { status: "uninstalled" }, installing: { engine: "kokoro", step: "model", progress: 0.421 } }));
    expect(installing).toMatchObject({ busy: true, install: { progress: "Installing Kokoro: the model, 42%" } });
    expect(speechRow(speech({ tts: "kokoro", stage: { status: "uninstalled" }, installError: { engine: "kokoro", message: "sha256 mismatch" } })).install!.error).toBe("The install failed: sha256 mismatch");
  });

  test("the transcription row: its engines only, not installed or ready, and hosted needing nothing", () => {
    expect(sttRow(speech())).toMatchObject({ stage: "stt", engine: "server", status: "Hosted is ready.", canPreview: false, source: "From config.toml." });
    expect(sttRow(speech()).options.map((o) => o.value)).toEqual(["nemotron", "server", "off"]);
    expect(sttRow(speech()).voices).toBeUndefined();
    const local = sttRow(speech({ stt: "nemotron", sttSource: "app", sttStage: { status: "uninstalled", engine: "nemotron" } }));
    expect(local).toMatchObject({ status: "Nemotron is not installed on this computer.", reset: true, install: { bytes: 484_000_000 } });
    expect(sttRow(speech({ stt: "off", sttStage: { status: "off" } })).status).toBe("Nothing is transcribed.");
  });

  test("an install goes out for the engine picked, and the model asks again until it is in", async () => {
    let now = speech({ tts: "kokoro", source: "app", stage: { status: "uninstalled", engine: "kokoro" } });
    let reads = 0;
    const { request, asked } = fakeConnection({
      "voice.settings": () => {
        reads++;
        // Two reads into the install it is in, and the engine loads.
        if (reads >= 2) now = { ...now, installing: undefined, engines: ENGINES.map((e) => (e.id === "kokoro" ? { ...e, installed: true } : e)), stage: { status: "ready", engine: "kokoro" } };
        return now;
      },
      "voice.install": (p) => {
        now = { ...now, installing: { engine: String(p["engine"]), step: "runtime", progress: 0 } };
        return now;
      },
      "voice.configure": (p) => ({ ...now, stt: p["stt"] as VoiceSettings["stt"], sttSource: "app" as const }),
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.install("kokoro", "tts");
    expect(asked.at(-1)).toEqual({ method: "voice.install", params: { engine: "kokoro" } });
    expect(m.speechRow()!.install!.progress).toBe("Installing Kokoro: the runtime, 0%");
    await new Promise((r) => setTimeout(r, SPEECH_POLL_MS * 2 + 400));
    expect(m.speechRow()).toMatchObject({ status: "Kokoro is ready." });
    expect(m.speechRow()!.install).toBeUndefined();
    await m.setStt("server");
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { stt: "server" } });
    m.dispose();
  }, 10_000);

  test("a node from before transcription could be picked still shows its speech engines, and no transcription row", async () => {
    const old = { enabled: true, tts: "piper", source: "config", voice: 0, voices: 904, stage: { status: "ready", engine: "piper" }, engines: [{ id: "piper", label: "Piper", detail: "The fastest." }, { id: "kokoro", label: "Kokoro", detail: "Natural." }] };
    const m = new SettingsModel(fakeConnection({ "voice.settings": () => old }).request, () => {});
    await m.loadSpeech();
    expect(m.speechRow()).toMatchObject({ engine: "piper", status: "Piper is ready." });
    expect(m.speechRow()!.options.map((o) => o.value)).toEqual(["piper", "kokoro"]);
    expect(m.sttRow()).toBeUndefined();
    m.dispose();
  });

  test("a node that cannot say leaves the part out; a failed pick or preview says so beside it", async () => {
    const none = new SettingsModel(fakeConnection({}).request, () => {});
    await none.loadSpeech();
    expect(none.speechRow()).toBeUndefined();

    const { request } = fakeConnection({
      "voice.settings": () => speech(),
      "voice.configure": () => {
        throw new Error("denied: voice.configure needs scope voice");
      },
      "voice.preview": () => {
        throw new Error("unavailable: speech is loading");
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.setEngine("kokoro");
    expect(m.speechRow()).toMatchObject({ engine: "piper", busy: false, note: "Not saved: denied: voice.configure needs scope voice" });
    await m.preview();
    expect(m.speechRow()?.note).toBe("Could not play it: unavailable: speech is loading");
    m.dispose();
  });
});

const ONLINE: VoiceSettings["engines"] = [
  ...ENGINES,
  { id: "kokoro-online", stage: "tts", label: "Kokoro online", detail: "Online.", local: false },
  { id: "gemini-live", stage: "stt", label: "Gemini Live", detail: "Words as you speak.", local: false },
  { id: "gemini", stage: "stt", label: "Gemini Flash-Lite", detail: "Once you stop.", local: false },
];
const KEYS: NonNullable<VoiceSettings["keys"]> = { gemini: { source: "app", last4: "x9Qa" }, deepinfra: { source: "none" } };
const online = (over: Partial<VoiceSettings> = {}): VoiceSettings => speech({ engines: ONLINE, stt: "gemini-live", sttStage: { status: "ready", engine: "gemini-live" }, tts: "kokoro-online", stage: { status: "ready", engine: "kokoro-online" }, keys: KEYS, ...over });

describe("routes and keys", () => {
  test("an online engine offers where it goes, Cophyla cloud unless set; one on this computer, and a node that cannot say, offer none", () => {
    const stt = sttRow(online());
    expect(stt.route).toMatchObject({ value: "cloud", options: [...ROUTE_CHOICES], trouble: false });
    expect(stt.route!.detail).toBe("Through your account's server on a Pro plan; your own Gemini key when the server cannot.");
    expect(sttRow(online({ stt: "gemini" })).route?.value).toBe("cloud");
    expect(sttRow(online({ sttRoute: "own" })).route).toMatchObject({ value: "own", trouble: false, detail: "Straight to Gemini with your own key, never through Cophyla's server." });
    // Speech goes to DeepInfra, which has no key here: the own route cannot work and says so.
    expect(speechRow(online({ ttsRoute: "own" })).route).toMatchObject({ value: "own", trouble: true, detail: "Your own DeepInfra key is needed: give one below." });
    expect(speechRow(online()).route!.detail).toBe("Through your account's server on a Pro plan; without one, your own DeepInfra key is needed.");
    expect(sttRow(online({ stt: "nemotron", sttStage: { status: "ready", engine: "nemotron" } })).route).toBeUndefined();
    expect(speechRow(online({ tts: "piper", stage: { status: "ready", engine: "piper" } })).route).toBeUndefined();
    expect(sttRow(online({ stt: "off", sttStage: { status: "off" } })).route).toBeUndefined();
    const { keys: _, ...old } = online();
    expect(sttRow(old as VoiceSettings).route).toBeUndefined();
  });

  test("a key row says where the key comes from and how it ends, never more; only one given here can be cleared", () => {
    const rows = keyRows(online({ keys: { gemini: { source: "app", last4: "x9Qa" }, deepinfra: { source: "env", last4: "3f9a" } } }));
    expect(rows.map((r) => [r.provider, r.label, r.status, r.clearable])).toEqual([
      ["gemini", "Gemini key", "Set here, ending ••••x9Qa.", true],
      ["deepinfra", "DeepInfra key", "From DEEPINFRA_API_KEY in the environment, ending ••••3f9a.", false],
    ]);
    expect(keyRows(online({ keys: { gemini: { source: "config" }, deepinfra: { source: "none" } } })).map((r) => r.status)).toEqual(["From config.toml.", "No key."]);
    expect(keyRows(speech())).toEqual([]);
  });

  test("a route goes out as voice.configure, and the one in place sends nothing", async () => {
    let now = online();
    const { request, asked } = fakeConnection({
      "voice.settings": () => now,
      "voice.configure": (p) => (now = { ...now, ...(p["sttRoute"] ? { sttRoute: p["sttRoute"] as "own" } : {}), ...(p["ttsRoute"] ? { ttsRoute: p["ttsRoute"] as "own" } : {}) }),
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.setRoute("stt", "cloud");
    expect(asked.length).toBe(1);
    await m.setRoute("stt", "own");
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { sttRoute: "own" } });
    expect(m.sttRow()!.route!.value).toBe("own");
    await m.setRoute("tts", "own");
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { ttsRoute: "own" } });
    m.dispose();
  });

  test("a key goes out trimmed as account.apiKey and the row shows the answer's last four; a clear sends null; empty sends nothing; a refusal says so", async () => {
    const typed = "  AIzaSyD-a-long-example-key-Zq7w  ";
    let fail = false;
    const { request, asked } = fakeConnection({
      "voice.settings": () => online(),
      "account.apiKey": (p) => {
        if (fail) throw new Error("invalid: account.apiKey: apiKey: too short");
        const key = p["apiKey"] as string | null;
        return { ...KEYS, deepinfra: key === null ? { source: "none" } : { source: "app", last4: key.slice(-4) } };
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    expect(await m.setKey("deepinfra", typed)).toBe(true);
    expect(asked.at(-1)).toEqual({ method: "account.apiKey", params: { provider: "deepinfra", apiKey: typed.trim() } });
    expect(m.keyRows()[1]).toMatchObject({ status: "Set here, ending ••••Zq7w.", clearable: true, busy: false });
    // What the panel draws holds the last four and nothing more of the key.
    expect(JSON.stringify(m.keyRows())).not.toContain("a-long-example");
    expect(JSON.stringify(m.speechRow())).not.toContain("a-long-example");
    const before = asked.length;
    expect(await m.setKey("gemini", "   ")).toBe(false);
    expect(asked.length).toBe(before);
    expect(await m.setKey("deepinfra", null)).toBe(true);
    expect(asked.at(-1)).toEqual({ method: "account.apiKey", params: { provider: "deepinfra", apiKey: null } });
    expect(m.keyRows()[1]).toMatchObject({ status: "No key.", clearable: false });
    fail = true;
    expect(await m.setKey("gemini", "short")).toBe(false);
    expect(m.keyRows()[0]!.note).toBe("Not saved: invalid: account.apiKey: apiKey: too short");
    m.dispose();
  });
});

describe("the node's wake words", () => {
  const WAKE: NonNullable<VoiceSettings["wake"]> = [
    { head: "cophyla_v0.2.onnx", phrase: "Cophyla", sound: "ko-FILL-uh", on: true },
    { head: "hey_phyla_v0.2.onnx", phrase: "Hey Phyla", sound: "hey FILL-uh", on: true },
    { head: "cophyla_v0.1.onnx", phrase: "Cophyla", sound: "ko-FY-la", on: false },
    { head: "hey_jarvis_v0.1.onnx", phrase: "hey jarvis", on: false },
  ];
  const withWake = (over: Partial<VoiceSettings> = {}) => speech({ wake: WAKE, wakeSource: "config", wakeStage: { status: "ready", engine: "openwakeword" }, ...over });

  test("a box per phrase with how it is said, what listens in words, and where the pick came from", () => {
    const row = wakeRow(withWake())!;
    expect(row.choices).toEqual([
      { head: "cophyla_v0.2.onnx", label: "Cophyla", sound: "ko-FILL-uh", on: true },
      { head: "hey_phyla_v0.2.onnx", label: "Hey Phyla", sound: "hey FILL-uh", on: true },
      { head: "cophyla_v0.1.onnx", label: "Cophyla", sound: "ko-FY-la", on: false },
      { head: "hey_jarvis_v0.1.onnx", label: "Hey Jarvis", on: false },
    ]);
    expect(row).toMatchObject({ status: "Listening for “Cophyla” and “Hey Phyla”.", trouble: false, source: "From config.toml.", reset: false });
    // Both ways of saying a name read as the name once.
    const both = WAKE.map((h) => (h.head.startsWith("cophyla") ? { ...h, on: true } : { ...h, on: false }));
    expect(wakeRow(withWake({ wake: both, wakeSource: "app" }))).toMatchObject({ status: "Listening for “Cophyla”.", source: "Picked here.", reset: true });
    expect(wakeRow(withWake({ wake: WAKE.map((h) => ({ ...h, on: false })) }))!.status).toBe("No wake word listens: hold the talk key, or the button, to talk.");
    expect(wakeRow(withWake({ wakeStage: { status: "loading" } }))!.status).toBe("Loading the wake words…");
    expect(wakeRow(withWake({ wakeStage: { status: "unavailable", reason: "no model" } }))).toMatchObject({ status: "The wake words cannot listen: no model", trouble: true });
    expect(wakeRow(withWake({ enabled: false }))!.trouble).toBe(true);
    // A node that cannot pick them, or whose wake word is off, leaves the part out.
    expect(wakeRow(speech())).toBeUndefined();
    expect(wakeRow(speech({ wake: [] }))).toBeUndefined();
  });

  test("a tick and an untick send the whole list in the model's order, the box as it is sends nothing, and a reset hands it back", async () => {
    let now = withWake();
    const { request, asked } = fakeConnection({
      "voice.settings": () => now,
      "voice.configure": (p) => {
        const wake = p["wake"] as string[] | null;
        now = { ...now, wake: WAKE.map((h) => ({ ...h, on: wake === null ? h.head.includes("v0.2") : wake.includes(h.head) })), wakeSource: wake === null ? "config" : "app" };
        return now;
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.setWake("cophyla_v0.1.onnx", true);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { wake: ["cophyla_v0.2.onnx", "hey_phyla_v0.2.onnx", "cophyla_v0.1.onnx"] } });
    await m.setWake("cophyla_v0.2.onnx", false);
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { wake: ["hey_phyla_v0.2.onnx", "cophyla_v0.1.onnx"] } });
    expect(m.wakeRow()).toMatchObject({ source: "Picked here.", reset: true });
    const before = asked.length;
    await m.setWake("hey_phyla_v0.2.onnx", true);
    await m.setWake("nope.onnx", true);
    expect(asked.length).toBe(before);
    await m.resetWake();
    expect(asked.at(-1)).toEqual({ method: "voice.configure", params: { wake: null } });
    // Back on config.toml's, a reset sends nothing.
    const after = asked.length;
    await m.resetWake();
    expect(asked.length).toBe(after);
    m.dispose();
  });

  test("a refused pick says so beside the boxes", async () => {
    const { request } = fakeConnection({
      "voice.settings": () => withWake(),
      "voice.configure": () => {
        throw new Error("invalid: the wake model has no cophyla_v0.1.onnx");
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadSpeech();
    await m.setWake("cophyla_v0.1.onnx", true);
    expect(m.wakeRow()!.note).toBe("Not saved: invalid: the wake model has no cophyla_v0.1.onnx");
    m.dispose();
  });
});

describe("listening for", () => {
  const listener = (over: Partial<Listener> & Pick<Listener, "on">): Listener => ({ id: "lst_01ARZ3NDEKTSV4RRFFQ69G5FC1", deliver: "wake", why: "why", createdAt: 1, fired: 0, ...over });

  test("a listener's line: on what and for what, how it tells, the fires left and made", () => {
    expect(listenerLine(listener({ on: ["session.idle", "session.ask"], session: "sess_01ARZ3NDEKTSV4RRFFQ69G5FB2", until: "task_01ARZ3NDEKTSV4RRFFQ69G5FB2", fired: 2 }))).toBe(
      "a session finishes or a session asks · session sess_…5FB2 · until task_…5FB2 is over · wakes Cophyla · until removed · fired twice",
    );
    expect(listenerLine(listener({ on: ["metric"], node: DESK, metric: { resource: "cpu", above: 90, forS: 10 }, deliver: "notify", times: 1 }))).toBe("CPU above 90% for 10 s · machine node_…5FAV · tells you in a line · 1 fire left · not fired yet");
    expect(listenerLine(listener({ on: ["custom"], name: "ci.failed", match: { branch: "main" }, deliver: "note", cooldownS: 30, times: 3, fired: 5 }))).toBe(
      'the event ci.failed · branch = "main" · a note for the next time you talk · at most once in 30 s · 3 fires left · fired 5 times',
    );
    expect(listenerLine(listener({ on: ["session.tool"], origin: "user", harness: "codex", tool: "Bash", fired: 1 }))).toBe("a session uses a tool · Codex · your sessions · tool Bash · wakes Cophyla · until removed · fired once");
  });

  test("the listeners are read, one is removed and the list read again, a failed removal says why, and a node that has none leaves the section out", async () => {
    let listeners = [listener({ on: ["node.pressure"] }), listener({ id: "lst_01ARZ3NDEKTSV4RRFFQ69G5FC2", on: ["session.said"] })];
    const { request, asked } = fakeConnection({
      "listener.list": () => ({ listeners }),
      "listener.remove": (p) => {
        if (p["id"] === "lst_01ARZ3NDEKTSV4RRFFQ69G5FC9") throw new Error("not_found: no listener lst_01ARZ3NDEKTSV4RRFFQ69G5FC9");
        listeners = listeners.filter((l) => l.id !== p["id"]);
        return {};
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadListeners();
    expect(m.listeners?.map((l) => l.on)).toEqual([["node.pressure"], ["session.said"]]);
    await m.removeListener("lst_01ARZ3NDEKTSV4RRFFQ69G5FC1");
    expect(asked.map((a) => a.method)).toEqual(["listener.list", "listener.remove", "listener.list"]);
    expect(asked[1]!.params).toEqual({ id: "lst_01ARZ3NDEKTSV4RRFFQ69G5FC1" });
    expect(m.listeners?.map((l) => l.id)).toEqual(["lst_01ARZ3NDEKTSV4RRFFQ69G5FC2"]);
    expect(m.removing.size).toBe(0);
    await m.removeListener("lst_01ARZ3NDEKTSV4RRFFQ69G5FC9");
    expect(m.listenerNotes.get("lst_01ARZ3NDEKTSV4RRFFQ69G5FC9")).toBe("Not removed: not_found: no listener lst_01ARZ3NDEKTSV4RRFFQ69G5FC9");
    expect(asked).toHaveLength(4);
    const old = new SettingsModel(fakeConnection({}).request, () => {});
    await old.loadListeners();
    expect(old.listeners).toBeUndefined();
  });
});

describe("the chat", () => {
  const running: AssistantState = { status: "idle", harness: "claude", profile: "prof_home", model: "sonnet", effort: "low", context: { used: 41_200, limit: 300_000 } };
  const nodes = [node(DESK, "desk"), { ...node(LAPTOP, "laptop"), role: "secondary" as const }];

  test("the row: where it stands, what it runs with, Automatic naming what was picked, and the accounts signed in on its machine", () => {
    expect(chatRow({ state: running, profiles: PROFILES, nodes, busy: false })).toEqual({
      status: "Ready",
      trouble: false,
      runs: "sonnet · low effort · 41k of 300k tokens of context",
      harness: { value: "", options: [{ value: "", label: "Automatic (Claude Code)" }, { value: "claude", label: "Claude Code" }, { value: "codex", label: "Codex" }] },
      // The laptop's account is not offered, nor one that is not signed in.
      account: { value: "", options: [{ value: "", label: "Automatic (home)" }, { value: "prof_home", label: "Claude Code · home" }, { value: "prof_work", label: "Claude Code · work" }, { value: "prof_codex", label: "Codex · default" }] },
      restartable: true,
      busy: false,
    });
  });

  test("a harness picked narrows the accounts to its own; an account picked that has gone stays listed", () => {
    const codex = chatRow({ state: { ...running, harness: "codex", profile: "prof_codex", model: "gpt-6.1-sol", chosen: { harness: "codex" } }, profiles: PROFILES, nodes, busy: false });
    expect(codex.harness.value).toBe("codex");
    expect(codex.harness.options[0]).toEqual({ value: "", label: "Automatic" });
    expect(codex.account.options).toEqual([{ value: "", label: "Automatic (default)" }, { value: "prof_codex", label: "Codex · default" }]);
    const gone = chatRow({ state: { ...running, chosen: { profile: "prof_gone" } }, profiles: PROFILES, nodes, busy: false });
    expect(gone.account.value).toBe("prof_gone");
    expect(gone.account.options.at(-1)).toEqual({ value: "prof_gone", label: "An account that is gone" });
    expect(gone.account.options[0]).toEqual({ value: "", label: "Automatic" });
  });

  test("no account signed in is trouble, with the node's own words; off cannot be restarted", () => {
    const none = chatRow({ state: { status: "unavailable", detail: "Sign in to one." }, profiles: PROFILES, nodes, busy: false, note: "Not changed: no" });
    expect(none).toMatchObject({ status: "No account is signed in", trouble: true, detail: "Sign in to one.", restartable: true, note: "Not changed: no" });
    expect(none.runs).toBeUndefined();
    expect(none.harness.options[0]).toEqual({ value: "", label: "Automatic" });
    expect(chatRow({ state: { status: "off" }, profiles: [], nodes: [], busy: false })).toMatchObject({ status: "Off", trouble: false, restartable: false });
  });

  test("a harness goes out as assistant.configure, taking an account of another harness with it; an account moves the harness to its own; the choice in place sends nothing", async () => {
    let state: AssistantState = { ...running, chosen: { profile: "prof_work" } };
    const { request, asked } = fakeConnection({
      "profile.list": () => ({ profiles: PROFILES }),
      "node.list": () => ({ nodes }),
      "profile.limits": () => ({ limits: {} }),
      "assistant.state": () => ({ state }),
      "assistant.configure": (p) => {
        const chosen = { ...state.chosen } as Record<string, unknown>;
        for (const k of ["harness", "profile"]) {
          if (p[k] === null) delete chosen[k];
          else if (p[k] !== undefined) chosen[k] = p[k];
        }
        state = { ...state, chosen };
        return { state };
      },
      "assistant.restart": () => ({ state }),
    });
    const m = new SettingsModel(request, () => {});
    await m.load();
    await m.loadChat();
    expect(m.chatRow()?.account.value).toBe("prof_work");
    const sent = () => asked.filter((a) => a.method.startsWith("assistant.") && a.method !== "assistant.state");
    // The same harness as the account's: the account stays.
    await m.setChatHarness("claude");
    expect(sent().at(-1)).toEqual({ method: "assistant.configure", params: { harness: "claude" } });
    // Another harness: the Claude account picked goes with it.
    await m.setChatHarness("codex");
    expect(sent().at(-1)).toEqual({ method: "assistant.configure", params: { harness: "codex", profile: null } });
    await m.setChatHarness("codex");
    expect(sent()).toHaveLength(2);
    // An account of the other harness moves the harness to its own.
    await m.setChatAccount("prof_home");
    expect(sent().at(-1)).toEqual({ method: "assistant.configure", params: { profile: "prof_home", harness: "claude" } });
    await m.setChatAccount("");
    expect(sent().at(-1)).toEqual({ method: "assistant.configure", params: { profile: null } });
    await m.setChatHarness("");
    expect(sent().at(-1)).toEqual({ method: "assistant.configure", params: { harness: null } });
    expect(m.chat?.chosen).toEqual({});
    await m.restartChat();
    expect(sent().at(-1)).toEqual({ method: "assistant.restart", params: {} });
    expect(m.chatBusy).toBe(false);
  });

  test("a refusal says so beside it and keeps what was shown; a node from before the chat ran in a session leaves the section out", async () => {
    const { request } = fakeConnection({
      "assistant.state": () => ({ state: running }),
      "assistant.restart": () => {
        throw new Error("unavailable: the chat's session runs on the primary, while its brain runs");
      },
      "assistant.configure": () => {
        throw new Error("no");
      },
    });
    const m = new SettingsModel(request, () => {});
    await m.loadChat();
    await m.restartChat();
    expect(m.chatRow()).toMatchObject({ status: "Ready", note: "Not restarted: unavailable: the chat's session runs on the primary, while its brain runs", busy: false });
    await m.setChatHarness("codex");
    expect(m.chatNote).toBe("Not changed: no");
    const old = new SettingsModel(fakeConnection({}).request, () => {});
    await old.loadChat();
    expect(old.chat).toBeUndefined();
    expect(old.chatRow()).toBeUndefined();
  });
});

describe("the microphone row", () => {
  const base = { listening: true, speak: true, talkKey: "", phrases: [], status: "" };
  const usb = { id: "usb-1", label: "Microphone (USB Advanced Audio Device)" };
  const brio = { id: "brio-1", label: "Microphone (Brio 101)" };

  test("the system's default comes first, named when the host knows it, then each device", () => {
    const { options, value } = micOptions({ ...base, mics: [usb, brio], defaultMic: usb.label });
    expect(options).toEqual([{ value: "", label: `System default (${usb.label})` }, { value: "usb-1", label: usb.label }, { value: "brio-1", label: brio.label }]);
    expect(value).toBe("");
    expect(micOptions({ ...base }).options).toEqual([{ value: "", label: "System default" }]);
  });

  test("a pick is selected by its id, or by its name when its id moved", () => {
    expect(micOptions({ ...base, mics: [usb, brio], micChoice: brio }).value).toBe("brio-1");
    expect(micOptions({ ...base, mics: [usb, brio], micChoice: { id: "brio-old", label: brio.label } }).value).toBe("brio-1");
  });

  test("a pick that is not connected stays listed, marked, so the choice still shows", () => {
    const { options, value } = micOptions({ ...base, mics: [brio], micChoice: usb });
    expect(options.at(-1)).toEqual({ value: "usb-1", label: `${usb.label} (not connected)` });
    expect(value).toBe("usb-1");
  });

  test("the speaker row's choices are made as the microphone's, from the speakers", () => {
    const rt = { id: "rt-1", label: "Speakers (Realtek(R) Audio)" };
    const hdmi = { id: "hdmi-1", label: "Speakers (HDMI)" };
    const { options, value } = speakerOptions({ ...base, mics: [usb], speakers: [rt, hdmi], defaultSpeaker: rt.label, speakerChoice: hdmi });
    expect(options).toEqual([{ value: "", label: `System default (${rt.label})` }, { value: "rt-1", label: rt.label }, { value: "hdmi-1", label: hdmi.label }]);
    expect(value).toBe("hdmi-1");
    expect(speakerOptions({ ...base, speakers: [rt], speakerChoice: hdmi }).options.at(-1)).toEqual({ value: "hdmi-1", label: `${hdmi.label} (not connected)` });
  });
});

describe("the host as a paired device", () => {
  const now = Date.UTC(2026, 9, 6, 12, 0, 0);
  const day = 86_400_000;
  const at = { address: "https://192.168.1.44:4818", connected: true };

  test("says when its access ends: a date and the days left, tomorrow at the latest, ended, or never", () => {
    expect(deviceEnds({ ...at, name: "Chrome on Windows", expiresAt: now + 30 * day }, now, "en-GB")).toBe("Its access ends on 5 November 2026 (in 30 days). Pair it again then, from a device that is already in.");
    expect(deviceEnds({ ...at, name: "Chrome on Windows", expiresAt: now + day / 2 }, now, "en-GB")).toMatch(/^Its access ends on [67] October 2026 \(tomorrow at the latest\)\. Pair it again then, from a device that is already in\.$/);
    expect(deviceEnds({ ...at, name: "Chrome on Windows", expiresAt: now - 1 }, now, "en-GB")).toBe("Its access has ended.");
    expect(deviceEnds({ ...at, name: "Chrome on Windows", signedIn: true, expiresAt: now + 30 * day }, now, "en-GB")).toBe("Its access ends on 5 November 2026 (in 30 days). Sign in again then.");
    expect(deviceEnds({ ...at, name: "Pixel" }, now, "en-GB")).toBe("Its access has no end: it lasts until it is forgotten here or removed on the node.");
  });

  test("a shared computer says nothing is kept, and the hour it ends at the latest", () => {
    const words = deviceEnds({ ...at, name: "Library PC", session: true, expiresAt: now + 12 * 3_600_000 }, now, "en-GB");
    expect(words).toMatch(/^This is a shared computer: nothing is kept here, and its access ends when this tab closes, and by \d\d:\d\d at the latest\.$/);
    expect(deviceEnds({ ...at, name: "Library PC", session: true }, now)).toBe("This is a shared computer: nothing is kept here, and its access ends when this tab closes.");
  });
});

describe("the Sessions page's Asks", () => {
  test("the switch says what on and off follow, counts the agents set on their own, and says when the checking stops", () => {
    const on = trackerRow({ on: true, sessions: {} });
    expect(on.on).toBe(true);
    expect(on.help).toContain("Turn one agent off with Track in its header.");
    expect(on.note).toBeUndefined();
    const off = trackerRow({ on: false, sessions: { a: true, b: false } });
    expect(off.help).toContain("Only the agents you turn on with Track in their header are followed. 2 agents have their own switch set.");
    expect(trackerRow({ on: false, sessions: { a: true } }).help).toContain("One agent has its own switch set.");
    expect(trackerRow({ on: true, sessions: {}, health: { state: "limited", at: 1 } }).note).toContain("usage limit");
    expect(trackerRow({ on: true, sessions: {}, health: { state: "unavailable", detail: "no Claude account is signed in on this machine to judge with", at: 1 } }).note).toBe("Not checking: no Claude account is signed in on this machine to judge with.");
    // what failed to change it says so over the health
    expect(trackerRow({ on: true, sessions: {}, health: { state: "limited", at: 1 } }, { note: "It could not be changed: offline", busy: true })).toMatchObject({ note: "It could not be changed: offline", busy: true });
  });

  test("the model reads the settings, changes them, and has none from a node without a tracker", async () => {
    const calls: [string, unknown][] = [];
    let refuse = false;
    const request = async <T,>(method: string, params: unknown): Promise<T> => {
      calls.push([method, params]);
      if (refuse) throw new Error("unknown method tracker.get");
      if (method === "tracker.get") return { on: false, sessions: {} } as T;
      if (method === "tracker.set") return { on: (params as { on: boolean }).on, sessions: {} } as T;
      throw new Error(`unexpected ${method}`);
    };
    const m = new SettingsModel(request as never, () => {});
    await m.loadTracker();
    expect(m.tracker).toEqual({ on: false, sessions: {} });
    await m.setTracker(true);
    expect(m.tracker?.on).toBe(true);
    expect(calls.at(-1)).toEqual(["tracker.set", { on: true }]);
    await m.setTracker(true);
    expect(calls).toHaveLength(2);
    refuse = true;
    await m.loadTracker();
    expect(m.tracker).toBeNull();
  });
});

describe("the Sessions page's Pinned agents", () => {
  test("each switch says what it means, an hour is offered first among the times, and one set elsewhere is offered too", () => {
    const r = pinsRows({ autoClose: false, idleMinutes: 60, wakeOnAgents: false, wakeOnPeople: false });
    expect(r).toMatchObject({ autoClose: false, idle: "60", agents: false, people: false, busy: false });
    expect(r.autoHelp).toContain("stay open until you close them");
    expect(r.agentsHelp).toContain("the agents that lead it and a tag in a group chat");
    expect(r.idleOptions.map((o) => o.value)).toEqual(PIN_IDLE_CHOICES.map(String));
    expect(r.idleOptions.find((o) => o.value === "60")!.label).toContain("prompt cache");
    const odd = pinsRows({ autoClose: true, idleMinutes: 45, wakeOnAgents: true, wakeOnPeople: true }, { note: "It could not be changed: offline", busy: true });
    expect(odd.idleOptions.map((o) => o.value)).toContain("45");
    expect(odd.autoHelp).toContain("closes itself once it has idled");
    expect(odd).toMatchObject({ note: "It could not be changed: offline", busy: true, agents: true, people: true });
  });

  test("the model reads them, changes the one named, and has none from a node without pins", async () => {
    const calls: [string, unknown][] = [];
    let refuse = false;
    let now = { autoClose: false, idleMinutes: 60, wakeOnAgents: false, wakeOnPeople: false };
    const request = async <T,>(method: string, params: unknown): Promise<T> => {
      calls.push([method, params]);
      if (refuse) throw new Error("unknown method pins.get");
      if (method === "pins.get") return now as T;
      if (method === "pins.set") return (now = { ...now, ...(params as object) }) as T;
      throw new Error(`unexpected ${method}`);
    };
    const m = new SettingsModel(request, () => undefined);
    await m.loadPins();
    expect(m.pins).toEqual(now);
    await m.setPins({ autoClose: true, idleMinutes: 30 });
    expect(m.pins).toMatchObject({ autoClose: true, idleMinutes: 30 });
    await m.setPins({ autoClose: true });
    expect(calls.filter(([c]) => c === "pins.set")).toHaveLength(1);
    refuse = true;
    await m.loadPins();
    expect(m.pins).toBeNull();
  });
});

describe("the Sessions page's Notes", () => {
  test("the switch says what on and off mean, and says when it could not be changed", () => {
    const on = notesRow({ on: true });
    expect(on).toMatchObject({ on: true, busy: false });
    expect(on.help).toContain("The bell over your sessions counts them");
    expect(on.note).toBeUndefined();
    expect(notesRow({ on: false }).help).toContain("one that tries is told they are off");
    expect(notesRow({ on: true }, { note: "It could not be changed: offline", busy: true })).toMatchObject({ note: "It could not be changed: offline", busy: true });
  });

  test("the model reads the switch, changes it, and has none from a node without notes", async () => {
    const calls: [string, unknown][] = [];
    let refuse = false;
    const request = async <T,>(method: string, params: unknown): Promise<T> => {
      calls.push([method, params]);
      if (refuse) throw new Error("unknown method notes.get");
      if (method === "notes.get") return { on: true } as T;
      if (method === "notes.set") return { on: (params as { on: boolean }).on } as T;
      throw new Error(`unexpected ${method}`);
    };
    const m = new SettingsModel(request as never, () => {});
    await m.loadNotes();
    expect(m.notesSetting).toEqual({ on: true });
    await m.setNotes(false);
    expect(m.notesSetting).toEqual({ on: false });
    expect(calls.at(-1)).toEqual(["notes.set", { on: false }]);
    await m.setNotes(false);
    expect(calls).toHaveLength(2);
    refuse = true;
    await m.loadNotes();
    expect(m.notesSetting).toBeNull();
  });
});

describe("the Sessions page's Web tabs", () => {
  test("the row offers the three places in plain words, and says what the one picked means", () => {
    expect(WEB_LINKS_CHOICES).toEqual([
      { value: "localhost", label: "A web tab beside it, for localhost links" },
      { value: "all", label: "A web tab beside it, for every link" },
      { value: "browser", label: "Your browser" },
    ]);
    const local = webLinksRow({ links: "localhost" });
    expect(local).toMatchObject({ value: "localhost", options: WEB_LINKS_CHOICES, busy: false });
    expect(local.help).toContain("such as localhost:3000, opens in a web tab beside the agent's chat; other links open in your browser.");
    expect(local.help).toContain("as in Chat or an agent on another machine, open in your browser.");
    expect(local.note).toBeUndefined();
    expect(webLinksRow({ links: "all" }).help).toStartWith("Every web link opens in a web tab beside the agent's chat.");
    expect(webLinksRow({ links: "browser" }).help).toBe("Every link opens in your browser.");
    expect(webLinksRow({ links: "all" }, { note: "It could not be changed: offline", busy: true })).toMatchObject({ value: "all", note: "It could not be changed: offline", busy: true });
  });

  test("the model reads the setting, changes it, and has no row from a node without it", async () => {
    const calls: [string, unknown][] = [];
    let refuse = false;
    let fail = false;
    const request = async <T,>(method: string, params: unknown): Promise<T> => {
      calls.push([method, params]);
      if (refuse) throw new Error("unknown method webtabs.get");
      if (method === "webtabs.get") return { links: "localhost" } as T;
      if (method === "webtabs.set") {
        if (fail) throw new Error("offline");
        return { links: (params as { links: string }).links } as T;
      }
      throw new Error(`unexpected ${method}`);
    };
    let drawn = 0;
    const m = new SettingsModel(request as never, () => drawn++, { webTabs: true });
    expect(m.webLinksRow()).toBeUndefined();
    await m.loadWebTabs();
    expect(m.webTabs).toEqual({ links: "localhost" });
    expect(m.webLinksRow()?.value).toBe("localhost");
    await m.setWebLinks("all");
    expect(m.webTabs).toEqual({ links: "all" });
    expect(calls.at(-1)).toEqual(["webtabs.set", { links: "all" }]);
    expect(m.webLinksRow()).toMatchObject({ value: "all", busy: false });
    // the same pick again sends nothing
    await m.setWebLinks("all");
    expect(calls).toHaveLength(2);
    // one that fails keeps the setting as it was, and says why beside it
    fail = true;
    await m.setWebLinks("browser");
    expect(m.webTabs).toEqual({ links: "all" });
    expect(m.webLinksRow()).toMatchObject({ value: "all", note: "It could not be changed: offline", busy: false });
    fail = false;
    await m.setWebLinks("browser");
    expect(m.webLinksRow()?.note).toBeUndefined();
    expect(drawn).toBeGreaterThan(0);
    refuse = true;
    await m.loadWebTabs();
    expect(m.webTabs).toBeNull();
    expect(m.webLinksRow()).toBeUndefined();
  });

  test("a host that opens no web tabs asks nothing and shows no row", async () => {
    const calls: string[] = [];
    const request = async <T,>(method: string): Promise<T> => {
      calls.push(method);
      return { links: "all" } as T;
    };
    for (const m of [new SettingsModel(request as never, () => {}), new SettingsModel(request as never, () => {}, { webTabs: false })]) {
      await m.loadWebTabs();
      expect(m.webTabs).toBeNull();
      expect(m.webLinksRow()).toBeUndefined();
      await m.setWebLinks("browser");
    }
    expect(calls).toEqual([]);
    // even a setting put there by hand draws no row where the host has no web tabs
    const m = new SettingsModel(request as never, () => {});
    m.webTabs = { links: "all" };
    expect(m.webLinksRow()).toBeUndefined();
  });
});
