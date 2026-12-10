// Puts the hosted page live: builds it from a clean tree, hands `dist-web/` to Cloudflare's static
// hosting (wrangler.jsonc), and reads the site back to check it serves what was built, with the
// headers it was told to send. That page holds credentials that reach people's machines, so what
// is live must be a commit, and nothing on the way may have changed it: a zone setting that
// rewrites pages or adds a script shows here.
//
//   bun run apps/controller/scripts/deploy-web.ts           build, and say what would go
//   bun run apps/controller/scripts/deploy-web.ts --yes     and put it live
//   bun run apps/controller/scripts/deploy-web.ts --check   read the live site against a fresh build
//
// It goes out before the release it was built with, or with it: the page refuses requests it has
// never heard of, so it must know whatever that release's view asks. A node older or newer than
// the page works with it, its view's files coming through the link where they differ.
//
// wrangler signs in on its own (`bunx wrangler login`), or with CLOUDFLARE_API_TOKEN.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { headersFor, siteHeaders } from "../src/web/site.ts";

const WRANGLER = "wrangler@4";
const ORIGIN = "https://app.getcophyla.com";
const SERVER = "https://api.getcophyla.com";
const root = join(import.meta.dir, "..");
const dist = join(root, "dist-web");
const yes = process.argv.includes("--yes");
const checkOnly = process.argv.includes("--check");

function run(cmd: string[], opts: { quiet?: boolean } = {}): string {
  const r = Bun.spawnSync(cmd, { cwd: root, stdout: opts.quiet ? "pipe" : "inherit", stderr: "inherit" });
  if (r.exitCode !== 0) {
    console.error(`${cmd.join(" ")} failed (${r.exitCode})`);
    process.exit(1);
  }
  return opts.quiet ? r.stdout!.toString().trim() : "";
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** Where a built file is served: a page under its name with no `.html`. */
const urlOf = (file: string): string => {
  const path = `/${relative(dist, file).replaceAll("\\", "/")}`;
  return path === "/index.html" ? "/" : path.replace(/\.html$/, "");
};

/** What is live against what was built: every file's bytes, and every header it was told to send. */
async function check(): Promise<string[]> {
  const rules = siteHeaders(ORIGIN, SERVER);
  const wrong: string[] = [];
  for (const file of walk(dist)) {
    const path = urlOf(file);
    if (path === "/_headers" || path === "/404") continue;
    const res = await fetch(`${ORIGIN}${path}`, { cache: "no-store", redirect: "manual" });
    if (res.status !== 200) {
      wrong.push(`${path}: ${res.status}`);
      continue;
    }
    if (!Buffer.from(await res.arrayBuffer()).equals(readFileSync(file))) wrong.push(`${path}: not what was built`);
    for (const [name, value] of Object.entries(headersFor(rules, path))) if (res.headers.get(name) !== value) wrong.push(`${path}: ${name} is ${res.headers.get(name) ?? "missing"}`);
  }
  return wrong;
}

const dirty = run(["git", "status", "--porcelain", "--untracked-files=no"], { quiet: true });
if (dirty && (yes || checkOnly)) {
  console.error(`the tree has changes that are in no commit:\n${dirty}`);
  process.exit(1);
}
const commit = run(["git", "rev-parse", "--short", "HEAD"], { quiet: true });
run(["bun", "run", join(root, "scripts", "build.ts"), "--web", "--origin", ORIGIN, "--server", SERVER]);

if (!yes && !checkOnly) {
  console.log(`${walk(dist).length} files from ${commit} would go to ${ORIGIN}. Run it with --yes to put them live.`);
  process.exit(0);
}
if (yes) run(["bunx", WRANGLER, "deploy", "--config", join(root, "wrangler.jsonc"), "--message", commit]);

// a deploy reaches every place it is served from within a few seconds
let wrong: string[] = [];
for (let i = 0; i < (yes ? 6 : 1); i++) {
  if (i > 0) await Bun.sleep(5000);
  wrong = await check().catch((e: unknown) => [`${ORIGIN}: ${e instanceof Error ? e.message : String(e)}`]);
  if (wrong.length === 0) break;
}
if (wrong.length > 0) {
  console.error(`${ORIGIN} does not serve what ${commit} builds:\n${wrong.slice(0, 20).join("\n")}`);
  process.exit(1);
}
console.log(`${ORIGIN} serves ${commit}`);
