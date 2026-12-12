// The rail's sections' client methods (`section.*`, `sessions:read` to list and `sessions:write`
// to change, refused to limited access by the filter tables). Clients alone: the brain and the
// agents' tools cannot reach them. The sections are the primary's: a client of a secondary is
// the primary's client, and its requests are answered there.

import { RpcError } from "@cophyla/protocol";
import type { MethodTable } from "../api/methods.ts";
import type { Sections } from "./index.ts";

export function sectionMethods(deps: { sections: () => Sections | undefined }): MethodTable {
  const get = (): Sections => {
    const s = deps.sections();
    if (!s) throw new RpcError("unavailable", "the rail's sections are kept by the primary");
    return s;
  };
  return {
    // refused, not empty, before this node is the primary, as `pin.list` is
    "section.list": { handler: () => get().layout() },
    "section.create": {
      handler: (p) =>
        ({
          section: get().create({
            name: p.name,
            ...(p.parent !== undefined ? { parent: p.parent } : {}),
            ...(p.folder !== undefined ? { folder: p.folder } : {}),
            ...(p.byFolder !== undefined ? { byFolder: p.byFolder } : {}),
            ...(p.items !== undefined ? { items: p.items } : {}),
          }),
        }),
    },
    "section.update": {
      handler: (p) =>
        ({
          section: get().update({
            id: p.id,
            ...(p.name !== undefined ? { name: p.name } : {}),
            ...(p.parent !== undefined ? { parent: p.parent } : {}),
            ...(p.folder !== undefined ? { folder: p.folder } : {}),
            ...(p.byFolder !== undefined ? { byFolder: p.byFolder } : {}),
          }),
        }),
    },
    "section.remove": {
      handler: (p) => {
        get().remove(p.id);
        return {};
      },
    },
    "section.place": {
      handler: (p) => {
        get().place(p.items, p.section);
        return {};
      },
    },
  };
}
