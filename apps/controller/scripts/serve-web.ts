// Serves `dist-web/` as its static host does, for working on the hosted page and for driving it
// in a browser: the headers `_headers` gives each path, `/x` from `x.html`, and `404.html` for
// the rest. Build it for this address first, and have the server send browsers back here
// (`WEB_APP_URL` in its environment):
//
//   bun run apps/controller/scripts/build.ts --web --origin http://127.0.0.1:4830 --server http://127.0.0.1:8080
//   bun run apps/controller/scripts/serve-web.ts [--port 4830] [--server http://127.0.0.1:8080]
//
// `127.0.0.1` is a secure context, so the keys, the microphone and the storage all work.

import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { headersFor, siteHeaders } from "../src/web/site.ts";

const { values } = parseArgs({ args: Bun.argv.slice(2), options: { port: { type: "string", default: "4830" }, server: { type: "string", default: "http://127.0.0.1:8080" }, dist: { type: "string" } }, strict: true });
const dist = resolve(values.dist ?? join(import.meta.dir, "..", "dist-web"));
if (!existsSync(join(dist, "index.html"))) {
  console.error(`no build at ${dist}: run apps/controller/scripts/build.ts --web first`);
  process.exit(1);
}

const origin = `http://127.0.0.1:${values.port}`;
const rules = siteHeaders(origin, values.server.replace(/\/$/, ""));
const isFile = (path: string): boolean => path.startsWith(dist) && existsSync(path) && statSync(path).isFile();

Bun.serve({
  hostname: "127.0.0.1",
  port: Number(values.port),
  fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname);
    const asked = resolve(dist, `.${path === "/" ? "/index.html" : path}`);
    const found = isFile(asked) && !asked.endsWith("_headers") ? asked : isFile(`${asked}.html`) ? `${asked}.html` : undefined;
    const headers = headersFor(rules, path);
    if (!found) return new Response(Bun.file(join(dist, "404.html")), { status: 404, headers });
    return new Response(Bun.file(found), { headers });
  },
});
console.log(`the hosted page on ${origin}, signing in to ${values.server}`);
