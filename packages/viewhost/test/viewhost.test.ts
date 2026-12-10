// The view host's choice of view and its reload decision after a reconnect or a
// `view.changed`: the default wins, the first stands in for a missing default, a mounted
// view is stale only when the default moved to another view or its own files changed, and
// a burst of `view.changed` notices is answered by one `view.list`; the frame may run scripts
// and fire `submit`, and nothing more.

import { describe, expect, test } from "bun:test";
import type { ViewManifest } from "@cophyla/protocol";
import { CHANGED_COALESCE_MS, chooseView, FRAME_SANDBOX, isStale, ViewHost } from "../src/viewhost.ts";
import type { Connection } from "../src/connection.ts";
import type { SnapshotCache } from "../src/snapshot.ts";

const view = (id: string, def: boolean, version?: string): ViewManifest => ({ id, name: id, entry: "index.html", default: def, source: "builtin", ...(version !== undefined ? { version } : {}) });

describe("view host", () => {
  test("the default view is chosen, else the first, else nothing", () => {
    expect(chooseView([view("a", false), view("b", true)])?.id).toBe("b");
    expect(chooseView([view("a", false), view("b", false)])?.id).toBe("a");
    expect(chooseView([])).toBeUndefined();
  });

  test("a mounted view is stale when its files changed", () => {
    const mounted = view("default", true, "aaaa");
    expect(isStale(mounted, view("default", true, "aaaa"))).toBe(false);
    expect(isStale(mounted, view("default", true, "bbbb"))).toBe(true);
  });

  test("a mounted view is stale when the default moved to another view", () => {
    expect(isStale(view("default", true, "aaaa"), view("other", true, "aaaa"))).toBe(true);
  });

  test("a version unknown on either side, or no view served, is not a change", () => {
    expect(isStale(view("default", true), view("default", true, "bbbb"))).toBe(false);
    expect(isStale(view("default", true, "aaaa"), view("default", true))).toBe(false);
    expect(isStale(view("default", true, "aaaa"), undefined)).toBe(false);
  });

  test("the frame is sandboxed with scripts and forms, never its own origin", async () => {
    // Without allow-forms Chromium drops a submission before `submit` fires, and the view's Send does nothing.
    const attrs = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = { addEventListener: () => {} };
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({ setAttribute: (k: string, v: string) => attrs.set(k, v), addEventListener: () => {}, remove: () => {}, contentWindow: undefined, src: "" }),
    };
    const conn = {
      state: { state: "connected", hello: { client: { scopes: [] } } },
      connected: true,
      request: async () => ({ views: [view("default", true, "v1")] }),
      send: async () => ({}),
    } as unknown as Connection;
    const cache = { replay: () => [] } as unknown as SnapshotCache;
    const host = new ViewHost({ conn, cache, container: { replaceChildren: () => {} } as unknown as HTMLElement, stage: async () => ({ base: "http://view.localhost/" }) });
    await host.load();
    expect(attrs.get("sandbox")).toBe(FRAME_SANDBOX);
    expect(FRAME_SANDBOX.split(" ").sort()).toEqual(["allow-forms", "allow-scripts"]);
  });

  test("a frame page of the host's own is handed what it asks for, and the view is readied when that page says its document loaded, not when the frame did", async () => {
    const posted: { cophyla?: string; frame?: { method?: string; params?: { elsewhere?: string } }; answer?: string }[] = [];
    const loads: unknown[] = [];
    let hear: (ev: { source: unknown; data: unknown }) => void = () => {};
    (globalThis as unknown as { window: unknown }).window = { addEventListener: (type: string, fn: typeof hear) => (type === "message" ? void (hear = fn) : undefined) };
    const contentWindow = { postMessage: (m: unknown) => void posted.push(m as (typeof posted)[number]) };
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({ setAttribute: () => {}, addEventListener: (type: string, fn: unknown) => (type === "load" ? void loads.push(fn) : undefined), remove: () => {}, contentWindow, src: "" }),
    };
    const conn = {
      state: { state: "connected", hello: { client: { scopes: [] } } },
      connected: true,
      request: async () => ({ views: [view("default", true, "v1")] }),
      send: async () => ({}),
    } as unknown as Connection;
    const heard: unknown[] = [];
    let unmounted = 0;
    const page = {
      message: (data: unknown, post: (m: unknown) => void): boolean => {
        heard.push(data);
        if (data === "ready") post({ answer: "the files" });
        return data === "loaded";
      },
    };
    const host = new ViewHost({ conn, cache: { replay: () => [] } as unknown as SnapshotCache, container: { replaceChildren: () => {} } as unknown as HTMLElement, stage: async () => ({ base: "https://app.test/frame/view#", page }), elsewhere: "not here", onUnmount: () => void unmounted++ });
    await host.load();
    expect(loads).toHaveLength(0);
    hear({ source: {}, data: "ready" });
    expect(heard).toEqual([]);
    hear({ source: contentWindow, data: "ready" });
    expect(posted).toEqual([{ answer: "the files" }]);
    hear({ source: contentWindow, data: "loaded" });
    expect(posted[1]!.frame).toMatchObject({ method: "host.ready", params: { elsewhere: "not here" } });
    // the view loaded itself again: what was laid over it goes, and it is readied afresh
    expect(unmounted).toBe(0);
    hear({ source: contentWindow, data: "loaded" });
    expect(unmounted).toBe(1);
    expect(posted.filter((m) => m.frame?.method === "host.ready")).toHaveLength(2);
  });

  test("a pause is kept from the view; a resumed hello ends it with nothing said; one that is not resumed is the gap and a new line", async () => {
    const posted: { frame: { method?: string; params?: unknown } }[] = [];
    const loads: (() => void)[] = [];
    (globalThis as unknown as { window: unknown }).window = { addEventListener: () => {} };
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({ setAttribute: () => {}, addEventListener: (type: string, fn: () => void) => (type === "load" ? void loads.push(fn) : undefined), remove: () => {}, contentWindow: { postMessage: (m: unknown) => void posted.push(m as (typeof posted)[number]) }, src: "" }),
    };
    const hello = { client: { id: "cli_1", kind: "controller", scopes: [], via: "relay", audio: { in: true, out: true }, connectedAt: 1 }, node: "node_1", protocolVersion: 1, platformVersion: "0.1.0" };
    const conn = {
      state: { state: "connected", hello },
      connected: true,
      request: async (method: string) => (method === "view.list" ? { views: [view("default", true, "v1")] } : { node: "node_1", scope: { profilesOff: [], tetherOnly: false, allowedFolders: [], hiddenFolders: [] }, setupAt: 1 }),
      send: async () => ({}),
    } as unknown as Connection;
    const cache = { replay: () => [] } as unknown as SnapshotCache;
    const host = new ViewHost({ conn, cache, container: { replaceChildren: () => {} } as unknown as HTMLElement, stage: async () => ({ base: "http://view.localhost/", version: "v1" }) });
    await host.load();
    loads[0]!();
    const heard = () => posted.map((m) => m.frame).filter((f) => f.method?.startsWith("host.")).map((f) => (f.method === "host.state" ? `host.state ${(f.params as { connected: boolean }).connected}` : f.method));
    expect(heard()).toEqual(["host.ready", "host.state true"]);
    posted.length = 0;
    host.handleState({ state: "disconnected", since: 1, paused: true });
    host.handleState({ state: "connecting", since: 2, paused: true });
    host.handleState({ state: "connected", since: 3, hello: { ...hello, resumed: true } } as never);
    expect(heard()).toEqual([]);
    // a move between connections, the same client: nothing either
    host.handleState({ state: "connected", since: 4, hello: { ...hello, resumed: true } } as never);
    expect(heard()).toEqual([]);
    // a pause that ends in a new client: the gap, then the new line
    host.handleState({ state: "disconnected", since: 5, paused: true });
    host.handleState({ state: "connected", since: 6, hello: { ...hello, client: { ...hello.client, id: "cli_2" } } } as never);
    expect(heard()).toEqual(["host.state false", "host.ready", "host.state true"]);
    posted.length = 0;
    // a loss is heard at once
    host.handleState({ state: "disconnected", since: 7 });
    expect(heard()).toEqual(["host.state false"]);
  });

  test("a host that opens web tabs says so in the view's host.ready, and one that does not says nothing of them", async () => {
    const ready = async (webTabs: boolean) => {
      const posted: { frame: { method?: string; params?: unknown } }[] = [];
      const loads: (() => void)[] = [];
      (globalThis as unknown as { window: unknown }).window = { addEventListener: () => {} };
      (globalThis as unknown as { document: unknown }).document = {
        createElement: () => ({ setAttribute: () => {}, addEventListener: (type: string, fn: () => void) => (type === "load" ? void loads.push(fn) : undefined), remove: () => {}, contentWindow: { postMessage: (m: unknown) => void posted.push(m as (typeof posted)[number]) }, src: "" }),
      };
      const hello = { client: { id: "cli_1", kind: "ui", scopes: ["sessions:read", "sessions:write"], via: "direct", audio: { in: true, out: true }, connectedAt: 1 }, node: "node_1", protocolVersion: 1, platformVersion: "0.1.0" };
      const conn = {
        state: { state: "connected", hello },
        connected: true,
        request: async (method: string) => (method === "view.list" ? { views: [{ ...view("default", true, "v1"), scopes: ["sessions:read", "sessions:write"] }] } : { node: "node_1", scope: { profilesOff: [], tetherOnly: false, allowedFolders: [], hiddenFolders: [] }, setupAt: 1 }),
        send: async () => ({}),
      } as unknown as Connection;
      const cache = { replay: () => [] } as unknown as SnapshotCache;
      const host = new ViewHost({ conn, cache, container: { replaceChildren: () => {} } as unknown as HTMLElement, stage: async () => ({ base: "http://view.localhost/", version: "v1" }), host: async () => ({}), ...(webTabs ? { webTabs: true } : {}) });
      await host.load();
      loads[0]!();
      return posted.map((m) => m.frame).find((f) => f.method === "host.ready")?.params as Record<string, unknown>;
    };
    expect(await ready(true)).toMatchObject({ webTabs: true });
    expect(await ready(false)).not.toHaveProperty("webTabs");
  });

  test("a burst of view.changed notices makes one view.list; a changed version reloads the view, the same version does not", async () => {
    const win = { addEventListener: () => {} };
    const doc = {
      createElement: () => ({ setAttribute: () => {}, addEventListener: () => {}, remove: () => {}, contentWindow: undefined, src: "" }),
    };
    (globalThis as unknown as { window: unknown }).window = win;
    (globalThis as unknown as { document: unknown }).document = doc;
    const requests: string[] = [];
    let served = view("default", true, "v1");
    const conn = {
      state: { state: "connected", hello: { client: { scopes: [] } } },
      connected: true,
      request: async (method: string) => {
        requests.push(method);
        if (method === "view.list") return { views: [served] };
        if (method === "session.scope") return { node: "node_1", scope: { profilesOff: [], tetherOnly: false, allowedFolders: [], hiddenFolders: [] }, setupAt: 1 };
        return { id: served.id, version: served.version, files: [] };
      },
      send: async () => ({}),
    } as unknown as Connection;
    const cache = { replay: () => [] } as unknown as SnapshotCache;
    const host = new ViewHost({ conn, cache, container: { replaceChildren: () => {} } as unknown as HTMLElement, stage: async (m) => ({ base: "http://view.localhost/", ...(m.version !== undefined ? { version: m.version } : {}) }) });
    await host.load();
    // A node that was set up is asked once a page, beside the first view.list.
    expect(requests).toEqual(["session.scope", "view.list"]);
    expect(host.manifest?.version).toBe("v1");
    host.onChanged("default");
    host.onChanged("default");
    host.onChanged("other");
    await new Promise((r) => setTimeout(r, CHANGED_COALESCE_MS + 50));
    expect(requests).toEqual(["session.scope", "view.list", "view.list"]);
    served = view("default", true, "v2");
    host.onChanged("default");
    await new Promise((r) => setTimeout(r, CHANGED_COALESCE_MS + 50));
    // The stale check's view.list, then the load's own view.list.
    expect(requests).toEqual(["session.scope", "view.list", "view.list", "view.list", "view.list"]);
    expect(host.manifest?.version).toBe("v2");
  });

  test("what the host lays over the view goes when the view reloads itself or is replaced, and hides while the picker or the settings are open", async () => {
    // Any element: every property a no-op function or another such element, its listeners kept.
    const listeners: { type: string; fn: () => void }[] = [];
    const element = (): unknown =>
      new Proxy(function () {}, {
        get: (_t, key) => {
          if (key === "addEventListener") return (type: string, fn: () => void) => listeners.push({ type, fn });
          if (key === Symbol.iterator) return function* () {};
          if (key === "isConnected") return true;
          if (key === "then") return undefined;
          return element();
        },
        set: () => true,
        apply: () => element(),
      });
    (globalThis as unknown as { window: unknown }).window = { addEventListener: () => {} };
    (globalThis as unknown as { document: unknown }).document = { createElement: () => element(), body: element(), addEventListener: () => {}, removeEventListener: () => {} };
    const g = globalThis as unknown as { HTMLInputElement?: unknown };
    g.HTMLInputElement ??= class {};
    const conn = {
      state: { state: "connected", hello: { client: { scopes: [] } } },
      connected: true,
      // the picker's and the settings' own reads never answer: their layers are all this needs
      request: (method: string) =>
        method === "view.list"
          ? Promise.resolve({ views: [view("default", true, "v1")] })
          : method === "session.scope"
            ? Promise.resolve({ node: "node_1", scope: { profilesOff: [], tetherOnly: false, allowedFolders: [], hiddenFolders: [] }, setupAt: 1 })
            : new Promise(() => {}),
      send: async () => ({}),
    } as unknown as Connection;
    const cache = { replay: () => [] } as unknown as SnapshotCache;
    let unmounts = 0;
    const overlays: boolean[] = [];
    const host = new ViewHost({
      conn,
      cache,
      container: { replaceChildren: () => {} } as unknown as HTMLElement,
      stage: async () => ({ base: "http://view.localhost/" }),
      embed: true,
      onUnmount: () => void unmounts++,
      onOverlay: (open) => void overlays.push(open),
    });
    await host.load();
    const loads = () => listeners.filter((l) => l.type === "load");
    loads()[0]!.fn();
    expect(unmounts).toBe(0);
    // the view's document loaded again: the old one's stream goes
    loads()[0]!.fn();
    expect(unmounts).toBe(1);
    // the view replaced: so does this one's
    await host.load();
    expect(unmounts).toBe(2);

    host.chooseView();
    host.openSettings();
    expect(overlays).toEqual([true, true]);
  });
});
