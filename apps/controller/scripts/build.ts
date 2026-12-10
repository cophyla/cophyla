// Bundles the controller app into `dist/`, which the node serves on the controller listener,
// or, with `--native`, into `dist-native/`, which the Capacitor shell wraps, or, with `--web`,
// into `dist-web/`, the page at an address of its own (`--origin`), for a static host; `--server`
// is the server the last two sign in to (the production one by default).
//   bun run apps/controller/scripts/build.ts [--native | --web [--origin https://app.example]] [--server https://orc.example]
// The page is one entry point; the native build takes `native.ts` as the page: the same app
// over the shell's plugins, with the relay on; the hosted one takes `web.ts`, and beside it the
// two frames a view runs in, what its host must send with each path (`_headers`), and under `v/`
// the built-in views' files by their hash, as a node of this version serves them, so that a
// browser need not take them through the link. Beside it, voicehost's assets, which the
// desktop app's host page carries too: the capture worklet, the wake word's worker, and the
// wake word's files under `wake/`, each checked against its pin, with a NOTICE of their
// licences. Neither build keeps the policy the page's source carries in a `<meta>`: the node
// sends the page its policy as a header, which can say more than a `<meta>` can, and the
// shell serves the native page from an origin of its own, where no `'self'` policy holds.
// The node's page and the hosted one take its manifest and its icons along, so a browser can install it as an
// app; the native page, which is installed as its shell, carries neither nor a word of them.

import { copyFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { CONTROLLER_INSTALL_TAGS, CONTROLLER_META_CSP, DOC_FRAME_HTML } from "@cophyla/protocol";
import { buildVoiceAssets } from "@cophyla/voicehost/build";
import { silentLogger } from "../../cophylad/src/log.ts";
import { Store } from "../../cophylad/src/store/index.ts";
import { Views } from "../../cophylad/src/views/index.ts";
import { headersFile, siteHeaders } from "../src/web/site.ts";
import { publishedPath } from "../src/web/stage.ts";
import { HOSTED_DOC_FRAME_PATH, VIEW_FRAME_HTML, VIEW_FRAME_PATH } from "../src/web/viewframe.ts";

const native = process.argv.includes("--native");
const web = process.argv.includes("--web");
if (native && web) {
  console.error("--native and --web are two builds: run it once for each");
  process.exit(1);
}
/** An origin named on the command line, with no slash after it. */
const originArg = (flag: string, otherwise: string): string => {
  const at = process.argv.indexOf(flag);
  const value = (at > 0 ? process.argv[at + 1] : otherwise)?.replace(/\/$/, "");
  if (!value || !/^https?:\/\/[^/]+$/.test(value)) {
    console.error(`${flag} must be an origin, like https://orc.example (got ${value ?? "nothing"})`);
    process.exit(1);
  }
  return value;
};
const server = originArg("--server", process.env["COPHYLA_SERVER_URL"] ?? "https://api.getcophyla.com");
const origin = originArg("--origin", "https://app.getcophyla.com");
const root = join(import.meta.dir, "..");
const dist = join(root, native ? "dist-native" : web ? "dist-web" : "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// The built-in views as a node of this version serves them, each file once, under its hash.
const published: string[] = [];
if (web) {
  mkdirSync(join(dist, "v"));
  const store = new Store(":memory:");
  store.migrate();
  const views = new Views({ store, log: silentLogger });
  for (const { id } of views.list()) {
    const { version, files } = views.files(id);
    const bytes = new Map(views.read(id, version, files.map((f) => f.path)).files.map((f) => [f.path, gunzipSync(Buffer.from(f.gzip, "base64"))]));
    for (const f of files) {
      if (published.includes(f.sha256)) continue;
      published.push(f.sha256);
      await Bun.write(join(dist, publishedPath(f.sha256, f.mime)), bytes.get(f.path)!);
    }
  }
  store.close();
}

const build = async (entry: string, naming: string) => {
  const result = await Bun.build({
    entrypoints: [join(root, "src", entry)],
    outdir: dist,
    target: "browser",
    format: "esm",
    naming,
    minify: web || process.env["NODE_ENV"] === "production",
    sourcemap: "none",
    define: { COPHYLA_SERVER_URL: JSON.stringify(server), ...(web ? { COPHYLA_VIEW_FILES: JSON.stringify(published) } : {}) },
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    process.exit(1);
  }
};

await build(native ? "native.ts" : web ? "web.ts" : "main.ts", "main.js");
copyFileSync(join(root, "src", "controller.css"), join(dist, "controller.css"));
const page = (await Bun.file(join(root, "src", "index.html")).text()).replace(CONTROLLER_META_CSP, "");
await Bun.write(join(dist, "index.html"), native ? page.replace(CONTROLLER_INSTALL_TAGS, "") : page);
if (!native) {
  copyFileSync(join(root, "src", "app.webmanifest"), join(dist, "app.webmanifest"));
  cpSync(join(root, "src", "icons"), join(dist, "icons"), { recursive: true });
}
// The view picker's and the settings' looks are viewhost's, shared with the desktop app.
copyFileSync(Bun.resolveSync("@cophyla/viewhost/chooser.css", root), join(dist, "chooser.css"));
copyFileSync(Bun.resolveSync("@cophyla/viewhost/settings.css", root), join(dist, "settings.css"));

await buildVoiceAssets({ outDir: dist, minify: web || process.env["NODE_ENV"] === "production" });

if (web) {
  mkdirSync(join(dist, "frame"));
  await Bun.write(join(dist, `${VIEW_FRAME_PATH}.html`), VIEW_FRAME_HTML);
  await Bun.write(join(dist, `${HOSTED_DOC_FRAME_PATH}.html`), DOC_FRAME_HTML);
  await Bun.write(join(dist, "_headers"), headersFile(siteHeaders(origin, server)));
  // what the page's script carries of others' comes with its licence
  copyFileSync(join(root, "..", "..", "NOTICE"), join(dist, "NOTICE.txt"));
  mkdirSync(join(dist, "licenses"));
  copyFileSync(join(dirname(Bun.resolveSync("es-module-lexer", root)), "..", "LICENSE"), join(dist, "licenses", "es-module-lexer.txt"));
  // without one, the host answers a path it does not have with the page itself
  await Bun.write(join(dist, "404.html"), "<!doctype html><meta charset=\"utf-8\"><title>Not found</title><p>There is nothing here. <a href=\"/\">Cophyla</a>\n");
}

console.log(`controller built into ${dist}${native ? ` (native, signs in to ${server})` : web ? ` (for ${origin}, signs in to ${server}; ${published.length} view files)` : ""}`);
