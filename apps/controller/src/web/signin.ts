// The hosted page's sign-in: to GitHub by way of the server and back to this page, as the phone
// app's goes. The page keeps a PKCE verifier and leaves; the server sends the browser back with a
// grant in the fragment, or why there is none, and the grant is worth nothing without the
// verifier. So a link with someone else's grant in it pairs nothing here, and one that carries
// this browser's away pairs nothing there.
//
// What waits is kept in the page's storage and not the tab's: a page installed as an app may come
// back in another. It is taken out the moment the page is back, once, and is no use ten minutes on.

import { pkcePair, signInUrl, SIGN_IN_TTL_MS } from "../pairing.ts";
import type { Storage } from "../pairing.ts";

export const PENDING_KEY = "cophyla.controller.signin";

export interface PendingWebSignIn {
  verifier: string;
  startedAt: number;
  /** "This is a shared computer" was ticked when it started. */
  shared: boolean;
}

/** What the page was opened with: the grant a sign-in ended in, or why it ended in none. */
export type SignInReturn = { grant: string } | { error: string };

const FAILED: Record<string, string> = {
  denied: "GitHub did not sign you in: the request was cancelled there.",
  plan: "Your plan does not include reaching your computers from another network.",
};

/** Reads the fragment the server sent the browser back with; undefined for any other. */
export function readReturn(hash: string): SignInReturn | undefined {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const grant = params.get("grant");
  if (grant && /^[A-Za-z0-9_-]{8,256}$/.test(grant)) return { grant };
  const error = params.get("error");
  if (error) return { error: (Object.hasOwn(FAILED, error) ? FAILED[error] : undefined) ?? "The sign-in did not finish: try it again." };
  return undefined;
}

/** Starts a sign-in: what to keep is kept, and the address to go to is answered. */
export async function beginSignIn(storage: Storage, server: string, shared: boolean, now = Date.now()): Promise<string> {
  const { verifier, challenge } = await pkcePair();
  const pending: PendingWebSignIn = { verifier, startedAt: now, shared };
  storage.setItem(PENDING_KEY, JSON.stringify(pending));
  return `${signInUrl(server, challenge)}&to=web`;
}

/** The sign-in this browser started, taken out: undefined when it started none, or too long ago. */
export function takeSignIn(storage: Storage, now = Date.now()): PendingWebSignIn | undefined {
  const raw = storage.getItem(PENDING_KEY);
  storage.removeItem(PENDING_KEY);
  try {
    const p = JSON.parse(raw ?? "null") as Partial<PendingWebSignIn> | null;
    if (!p || typeof p.verifier !== "string" || typeof p.startedAt !== "number") return undefined;
    if (now - p.startedAt > SIGN_IN_TTL_MS || p.startedAt > now + SIGN_IN_TTL_MS) return undefined;
    return { verifier: p.verifier, startedAt: p.startedAt, shared: p.shared === true };
  } catch {
    return undefined;
  }
}
