// The pinned agents' client methods: a client lists them, pins and unpins a session, says it
// looked at what one last did, and reads and changes their settings (`pin.*` and `pins.*`,
// `sessions:read` to list and `sessions:write` to change, refused to limited access by the filter
// tables). Clients alone: the brain and the agents' tools cannot reach them. The pins are the
// primary's: a client of a secondary is the primary's client, and its requests are answered there.
// `session.wake` turns a closed session back on for a client (a script's door as much as the
// app's), and is the daemon's to wire, past the forwarding.

import { RpcError } from "@cophyla/protocol";
import type { MethodTable } from "../api/methods.ts";
import type { Pins } from "./index.ts";

export function pinMethods(deps: { pins: () => Pins | undefined }): MethodTable {
  const get = (): Pins => {
    const p = deps.pins();
    if (!p) throw new RpcError("unavailable", "the pinned agents are kept by the primary");
    return p;
  };
  return {
    // refused, not empty, before this node is the primary, as `lead.list` is
    "pin.list": { handler: () => ({ pins: get().list() }) },
    "pin.set": {
      target: (p) => p.session,
      handler: (p) => ({ pin: get().set(p.session, p.autoClose !== undefined ? { autoClose: p.autoClose } : {}) }),
    },
    "pin.remove": {
      target: (p) => p.session,
      handler: (p) => {
        get().remove(p.session);
        return {};
      },
    },
    "pin.read": {
      target: (p) => p.session,
      handler: (p) => {
        get().read(p.session);
        return {};
      },
    },
    "pins.get": { handler: () => get().settings() },
    "pins.set": { handler: (p) => get().configure(p) },
  };
}
