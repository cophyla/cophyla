// Finding and acquiring the host and the desktop viewer. Both are third-party GPL programs
// cophylad drives at arm's length: they are
// looked for at their installers' paths and, with `[remote] install`, fetched through the
// platform's package manager — winget on Windows, Homebrew on macOS, Flatpak on Linux — and
// never bundled. Apollo installs as `sunshine.exe` under `Apollo\`, so the kind is read off
// the path, not the file name. Apollo is Windows-only; on macOS Sunshine is a formula in
// LizardByte's tap, not a cask, and Homebrew's `brew` is often off a GUI start's PATH, so it
// is also looked for where its installer puts it. winget's package of Apollo is typed
// portable, so `winget install` copies its setup program and never runs it (and says it is
// installed from then on): Apollo's setup is taken with `winget download` instead and run
// silently as an administrator (`installApolloWindows`).

import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { RemoteConfig } from "../config/schema.ts";
import type { Exec } from "../sidecars/tts-py.ts";
import type { HostOs } from "../update/platform.ts";

export type HostKind = "apollo" | "sunshine";

export interface Located {
  kind: HostKind;
  path: string;
}

interface Env {
  [key: string]: string | undefined;
}

/** The host binaries where their installers put them, Apollo before Sunshine. */
export function hostCandidates(os: HostOs, env: Env = process.env): Located[] {
  switch (os) {
    case "windows": {
      const pf = env["ProgramFiles"] ?? "C:\\Program Files";
      return [
        { kind: "apollo", path: join(pf, "Apollo", "sunshine.exe") },
        { kind: "apollo", path: join(pf, "Apollo", "Apollo.exe") },
        { kind: "sunshine", path: join(pf, "Sunshine", "sunshine.exe") },
      ];
    }
    case "macos":
      return [
        { kind: "sunshine", path: "/opt/homebrew/bin/sunshine" },
        { kind: "sunshine", path: "/usr/local/bin/sunshine" },
        { kind: "sunshine", path: "/opt/local/bin/sunshine" },
        { kind: "sunshine", path: "/Applications/Sunshine.app/Contents/MacOS/sunshine" },
      ];
    default:
      return [
        { kind: "apollo", path: "/usr/bin/apollo" },
        { kind: "apollo", path: "/usr/local/bin/apollo" },
        { kind: "sunshine", path: "/usr/bin/sunshine" },
        { kind: "sunshine", path: "/usr/local/bin/sunshine" },
        { kind: "sunshine", path: "/var/lib/flatpak/exports/bin/dev.lizardbyte.app.Sunshine" },
      ];
  }
}

/** The moonlight-qt binary where its installers put it. */
export function moonlightCandidates(os: HostOs, env: Env = process.env): string[] {
  switch (os) {
    case "windows": {
      const pf = env["ProgramFiles"] ?? "C:\\Program Files";
      const pf86 = env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
      return [
        join(pf, "Moonlight Game Streaming", "Moonlight.exe"),
        join(pf, "Moonlight Game Streaming Project", "Moonlight", "Moonlight.exe"),
        join(pf86, "Moonlight Game Streaming", "Moonlight.exe"),
      ];
    }
    case "macos":
      return ["/Applications/Moonlight.app/Contents/MacOS/Moonlight"];
    default:
      return ["/usr/bin/moonlight", "/usr/bin/moonlight-qt", "/usr/local/bin/moonlight", "/var/lib/flatpak/exports/bin/com.moonlight_stream.Moonlight"];
  }
}

/** The kind a path names: Apollo's tree, or a file called apollo, is Apollo. */
export function kindOf(path: string): HostKind {
  return /apollo/i.test(path) ? "apollo" : "sunshine";
}

/** The host to run: the configured command, else the first candidate on disk of the wanted kind. */
export function locateHost(config: RemoteConfig, os: HostOs, env: Env = process.env, exists: (p: string) => boolean = existsSync): Located | undefined {
  if (config.host_command) return { kind: kindOf(config.host_command), path: config.host_command };
  for (const c of hostCandidates(os, env)) {
    if (config.host !== "auto" && c.kind !== config.host) continue;
    if (exists(c.path)) return c;
  }
  return undefined;
}

export function locateMoonlight(config: RemoteConfig, os: HostOs, env: Env = process.env, exists: (p: string) => boolean = existsSync): string | undefined {
  if (config.moonlight) return config.moonlight;
  return moonlightCandidates(os, env).find((p) => exists(p));
}

/** The package manager command that installs a host of `kind`, or the viewer, on `os`. */
export function installCommand(what: HostKind | "moonlight", os: HostOs): string[] | undefined {
  const winget = (id: string) => ["winget", "install", "-e", "--id", id, "--accept-package-agreements", "--accept-source-agreements"];
  const brew = (...what: string[]) => ["brew", "install", ...what];
  const flatpak = (app: string) => ["flatpak", "install", "-y", "flathub", app];
  switch (what) {
    case "apollo":
      // Windows-only, and winget's package of it installs nothing: `installApolloWindows`
      return undefined;
    case "sunshine":
      return os === "windows" ? winget("LizardByte.Sunshine") : os === "macos" ? brew("lizardbyte/homebrew/sunshine") : flatpak("dev.lizardbyte.app.Sunshine");
    case "moonlight":
      return os === "windows" ? winget("MoonlightGameStreamingProject.Moonlight") : os === "macos" ? brew("--cask", "moonlight") : flatpak("com.moonlight_stream.Moonlight");
  }
}

/** Homebrew's `brew`: on the PATH, else where its installer puts it (Apple Silicon, then Intel). */
export function brewPath(env: Env = process.env, exists: (p: string) => boolean = existsSync): string | undefined {
  const found = Bun.which("brew", { PATH: env["PATH"] ?? "" });
  if (found) return found;
  return ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"].find((p) => exists(p));
}

export interface InstallDeps {
  exec: Exec;
  os: HostOs;
  /** Where `brew` is: `brewPath()` when not given. */
  brew?: string;
  /** Each line the installer prints, for `remote.state.host.step`. */
  onLine?: (line: string) => void;
  /** A folder of cophylad's for a setup program it downloads: Apollo's on Windows. */
  dir?: string;
}

/** Windows' code for a consent prompt that was declined. */
const ERROR_CANCELLED = 1223;

/**
 * Starts `$env:COPHYLA_SETUP` elevated and silent (`/S`, NSIS), waits for it, and exits with its
 * code, or 1223 when the consent prompt was declined. A child PowerShell waits on the prompt,
 * not the daemon. The path comes in the environment, so nothing in it is quoted.
 */
const ELEVATED_SETUP = [
  "$ErrorActionPreference = 'Stop'",
  "try { $p = Start-Process -FilePath $env:COPHYLA_SETUP -ArgumentList '/S' -Verb RunAs -Wait -PassThru; exit $p.ExitCode }",
  `catch { $e = $_.Exception; while ($e) { if ($e.NativeErrorCode -eq ${ERROR_CANCELLED}) { exit ${ERROR_CANCELLED} }; $e = $e.InnerException }; Write-Output $_.Exception.Message; exit 1 }`,
].join("\n");

/**
 * Apollo on Windows: its setup program, which winget downloads and checks against its hash,
 * run silently as an administrator. Windows asks for one on this machine's own screen; a
 * prompt declined, or no setup program, is said in words.
 */
export async function installApolloWindows(deps: InstallDeps): Promise<void> {
  if (!deps.dir) throw new Error("installing apollo needs a folder to download its setup to");
  const dir = join(deps.dir, "apollo-setup");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  try {
    const lines: string[] = [];
    const onLine = (line: string) => {
      const t = line.trim();
      if (!t) return;
      lines.push(t);
      deps.onLine?.(t);
    };
    const got = await deps.exec(["winget", "download", "-e", "--id", "ClassicOldSong.Apollo", "--accept-package-agreements", "--accept-source-agreements", "--download-directory", dir], { onLine });
    if (got.code !== 0) throw new Error(`winget exited ${got.code}: ${lines.slice(-3).join(" | ") || got.stderr.trim().slice(-200) || "no words"}`);
    const setup = readdirSync(dir).find((n) => n.toLowerCase().endsWith(".exe"));
    if (!setup) throw new Error("winget downloaded no setup program for apollo");
    deps.onLine?.("waiting for an administrator to approve Apollo's setup on this computer's screen");
    const ran = await deps.exec(["powershell", "-NoProfile", "-NonInteractive", "-Command", ELEVATED_SETUP], { env: { COPHYLA_SETUP: join(dir, setup) } });
    if (ran.code === ERROR_CANCELLED) throw new Error("Windows asked for an administrator on this computer to install Apollo, and the prompt was declined");
    if (ran.code !== 0) throw new Error(`Apollo's setup failed (exit ${ran.code})${ran.stdout.trim() ? `: ${ran.stdout.trim().slice(-200)}` : ""}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs the package manager; throws with its last words when it fails or when there is nothing to run. */
export async function install(what: HostKind | "moonlight", deps: InstallDeps): Promise<void> {
  if (what === "apollo" && deps.os === "windows") return installApolloWindows(deps);
  const command = installCommand(what, deps.os);
  if (!command) throw new Error(`no package manager install for ${what} on ${deps.os}`);
  if (command[0] === "brew") {
    const brew = deps.brew ?? brewPath();
    if (!brew) throw new Error(`installing ${what} needs Homebrew (https://brew.sh), and it is not installed`);
    command[0] = brew;
  }
  const lines: string[] = [];
  const result = await deps.exec(command, {
    onLine: (line) => {
      const t = line.trim();
      if (!t) return;
      lines.push(t);
      deps.onLine?.(t);
    },
  });
  if (result.code !== 0) {
    const tail = lines.slice(-3).join(" | ") || result.stderr.trim().slice(-200) || `exit ${result.code}`;
    throw new Error(`${command[0]} exited ${result.code}: ${tail}`);
  }
}
