// What the page shows, as a value: which of the three screens, the line of status, the state
// of each control. Pure, so the rules about when a button is live are testable without a
// browser — and there are a few, because a phone can be paired but disconnected, connected
// but with no microphone yet, or listening while the node has nothing to transcribe with;
// and which way each microphone frame goes: up to the node, into the phone's own wake word,
// both, or nowhere.

import type { VoiceState } from "@cophyla/protocol";
import type { LinkState } from "@cophyla/viewhost";
import { route } from "@cophyla/voicehost";
import type { WakeMode } from "@cophyla/voicehost";

export type Screen = "pair" | "reach" | "gate" | "main";

export interface ChromeInput {
  link: LinkState;
  /** Why the link is where it is: the node's own words. */
  error?: string;
  paired: boolean;
  /** The audio context exists and is running: the Start gesture happened, or the app started it itself. */
  audioReady: boolean;
  /** The app starts its audio itself, with no tap; the gate shows only once that failed. A browser needs the tap. */
  autoStart?: boolean;
  /** The node's voice state for this controller, when it has said one. */
  voice?: VoiceState;
  /** The node cannot transcribe: the stage is off or its engine did not load. */
  sttReady: boolean;
  /** Listening for the wake word, on unless turned off in the menu. */
  listening: boolean;
  /** Where the wake word is detected: the node's last answer, kept across reconnects; `node` before the first. */
  wake: WakeMode;
  /** The phone heard the word and the node has not yet said `listening`. */
  pending: boolean;
  /** The button is held. */
  talking: boolean;
  muted: boolean;
  /** The page was not served by the node, and waits: for the node to answer, then for its view. Absent once the view has shown. */
  reach?: "node" | "view";
  /** Why the node's view could not be shown, when it could not. */
  reachError?: string;
  /** Another of the browser's tabs has the link. */
  aside?: boolean;
  /** A message to show over everything: a refusal the user must act on. */
  overlay?: string;
  /** Which way the link runs: on the LAN, through the server relay, or on a data channel. */
  via?: "lan" | "relay" | "p2p";
  /** On a data channel: straight to the node, or through TURN. */
  path?: "direct" | "turn";
  /** A remote desktop covers the app: nothing listens meanwhile. */
  watching?: boolean;
  /** A wide window with a pointer: no Start screen, since the audio starts at the first click anywhere, and no bar. */
  desk?: boolean;
}

export interface Chrome {
  screen: Screen;
  status: string;
  /** The talk button's words: Hold to talk when it is live, else what it waits on, or what the conversation is doing. */
  pttLabel: string;
  /** The colour word the dot takes; a view's CSS keys on it. */
  dot: "idle" | "listening" | "transcribing" | "thinking" | "speaking" | "offline";
  /** What the conversation is doing, in words. */
  voiceWord: string;
  /** Frames should be going up right now. */
  streaming: boolean;
  /** Frames should be going to the phone's own wake word right now. */
  detecting: boolean;
  /** The screen should stay on: something is listening, here or on the node. */
  awakeLock: boolean;
  pttEnabled: boolean;
  muted: boolean;
  overlay?: string;
  /** On the `reach` screen: what it waits for, or what is wrong, and the node's or the server's own words for that. */
  reach?: { text: string; detail?: string; /** Another tab has the link, and it may be taken here. */ take?: true };
}

const VOICE_WORD: Record<VoiceState, string> = {
  idle: "",
  listening: "listening",
  transcribing: "transcribing",
  thinking: "thinking",
  speaking: "speaking",
};

export function deriveChrome(input: ChromeInput): Chrome {
  const connected = input.link === "connected";
  const screen: Screen = !input.paired ? "pair" : input.reach || input.aside ? "reach" : !input.audioReady && !input.autoStart && !input.desk ? "gate" : "main";
  const dot = connected ? (input.voice ? (input.voice === "idle" ? "idle" : input.voice) : "idle") : "offline";
  const status = statusOf(input, connected);
  const live = connected && input.audioReady && input.watching !== true;
  const frames = route({ ...input, connected });
  const chrome: Chrome = {
    screen,
    status,
    pttLabel: pttLabelOf(input, connected),
    dot,
    voiceWord: connected && input.voice ? VOICE_WORD[input.voice] : "",
    // Where frames go is voicehost's, which the desktop app follows too.
    streaming: frames.streaming,
    detecting: frames.detecting,
    awakeLock: live && (input.talking || input.voice === "listening" || (input.listening && input.wake !== "off")),
    pttEnabled: connected && input.audioReady && input.sttReady,
    muted: input.muted,
  };
  if (input.overlay !== undefined) chrome.overlay = input.overlay;
  if (screen === "reach") chrome.reach = reachOf(input, connected);
  return chrome;
}

function reachOf(input: ChromeInput, connected: boolean): NonNullable<Chrome["reach"]> {
  if (input.aside) return { text: "Cophyla is open in another tab of this browser.", take: true };
  if (connected) return input.reachError ? { text: "Your computer answered, but its view could not be shown.", detail: input.reachError } : { text: "Loading…" };
  // the first try says nothing is wrong until it has failed; a retry keeps saying what is
  if (!input.error) return { text: "Connecting to your computer…" };
  return { text: "Your computer is not answering. Check that it is on and that Cophyla is running there: this page keeps trying.", detail: input.error };
}

function pttLabelOf(input: ChromeInput, connected: boolean): string {
  if (!connected) return input.link === "disconnected" ? "offline" : input.link === "unauthorized" ? "refused" : "connecting…";
  if (!input.audioReady) return "starting…";
  if (!input.sttReady) return "cannot transcribe";
  if (input.voice && input.voice !== "idle") return VOICE_WORD[input.voice];
  if (input.talking) return "listening";
  return "Hold to talk";
}

function statusOf(input: ChromeInput, connected: boolean): string {
  if (!input.paired) return "not paired";
  switch (input.link) {
    case "starting":
    case "connecting":
      return "connecting…";
    case "disconnected":
      return input.error ? `offline — ${input.error}` : "offline";
    case "unauthorized":
      return input.error ? `refused — ${input.error}` : "refused";
    case "connected":
      break;
  }
  if (!connected) return "offline";
  if (!input.audioReady) return input.autoStart ? "starting the microphone…" : "tap to start";
  const via = input.via === "relay" ? " (relay)" : input.via === "p2p" ? (input.path === "turn" ? " (TURN)" : " (direct)") : "";
  if (!input.sttReady) return `connected — the node cannot transcribe${via}`;
  if (input.voice && input.voice !== "idle") return VOICE_WORD[input.voice] + via;
  if (input.listening && input.wake === "off") return `ready — the wake word is off on the node${via}`;
  if (input.listening) return `listening for the wake word${via}`;
  return `ready${via}`;
}
