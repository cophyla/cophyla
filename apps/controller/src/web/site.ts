// What the hosted page's static host must send with each path: `_headers`, as Cloudflare's
// static hosting reads it, and the same table for the local server that stands in for it
// (scripts/serve-web.ts), so what is tested is what is served.
//
// The page's own origin holds credentials. Its policy lets in no script but its own files, no
// connection but its own origin and the server's relay, and no frame but the two under
// `/frame/`; nothing may frame it. A worker takes the policy it is served with, not the page's,
// and the wake word's compiles WebAssembly, so only the page itself carries this one.

import { docFrameHeaders } from "@cophyla/protocol";
import { HOSTED_DOC_FRAME_PATH, VIEW_FRAME_PATH, viewFrameCsp } from "./viewframe.ts";

export function hostedCsp(origin: string, server: string): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    `connect-src 'self' ${server.replace(/^http/, "ws")}`,
    `frame-src ${origin}/frame/`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** The headers by path, as `_headers` matches them: every rule that matches a path applies. */
export function siteHeaders(origin: string, server: string): { path: string; headers: Record<string, string> }[] {
  const secure: Record<string, string> = origin.startsWith("https:") ? { "strict-transport-security": "max-age=63072000" } : {};
  return [
    { path: "/*", headers: { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...secure } },
    {
      path: "/",
      headers: {
        "content-security-policy": hostedCsp(origin, server),
        "cross-origin-opener-policy": "same-origin",
        "permissions-policy": "microphone=(self), camera=(), geolocation=(), payment=(), usb=()",
        "cache-control": "no-cache",
      },
    },
    { path: VIEW_FRAME_PATH, headers: { "content-security-policy": viewFrameCsp(origin), "cache-control": "no-cache" } },
    { path: HOSTED_DOC_FRAME_PATH, headers: { "content-security-policy": docFrameHeaders()["content-security-policy"]!, "cache-control": "no-cache" } },
    // named by what is in them: a browser need never ask again
    { path: "/v/*", headers: { "cache-control": "public, max-age=31536000, immutable" } },
  ];
}

/** The table as a `_headers` file. */
export function headersFile(rules: ReturnType<typeof siteHeaders>): string {
  return rules.map((r) => [r.path, ...Object.entries(r.headers).map(([k, v]) => `  ${k}: ${v}`)].join("\n")).join("\n\n") + "\n";
}

/** What the table says of one path: the rules that match it, the later ones over the earlier. */
export function headersFor(rules: ReturnType<typeof siteHeaders>, path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rules) if (r.path.endsWith("*") ? path.startsWith(r.path.slice(0, -1)) : r.path === path) Object.assign(out, r.headers);
  return out;
}
