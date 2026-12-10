// The view frame: the page a view runs in at the hosted address, where no node serves the
// view's files and no native side stages them. A view's frame sits on an opaque origin (its
// sandbox has no `allow-same-origin`), so no service worker can hand it files either. The host
// serves this small page instead, hands it the view's files by message, and the page makes a
// blob of each and writes the view's document over itself: the view ends where it does in the
// other hosts, on an opaque origin of its own, with no network and nothing of the host's.
//
// What is written begins with a policy of its own (`viewDocCsp`), stricter than the one this
// page is served with: scripts are the view's blobs and the two of the host's that carry a
// nonce made for this one document, so markup a view puts in its own page runs nothing. The
// policy here must let the first script run and cannot name that nonce.
//
// The messages: the page says `{cophylaView: "ready"}` to the page that framed it; the host
// answers `{cophylaView: "open", key, html, files}`; the written document says
// `{cophylaView: "loaded"}` once it has loaded. A module the view imports only when it needs it,
// or an image it names later, is asked for with `{cophylaView: "need", id, path}` and answered
// `{cophylaView: "files", id, files}` or `{…, id, error}`. A file that names others carries
// `<key>:<path>;` in place of each, and comes after the ones it names.

/** Where the hosted page serves the frame, and the document frame beside it: with no `.html`, which its host would send elsewhere. */
export const VIEW_FRAME_PATH = "/frame/view";
export const HOSTED_DOC_FRAME_PATH = "/frame/doc";

/** The global the rewritten modules call in place of `import()`. */
export const IMPORT_FN = "__cophylaImport";

/** The scheme a view's modules name each other by, in the document's import map. */
export const VIEW_SCHEME = "view:/";

/** One of a view's files as the frame takes it. */
export interface FrameFile {
  path: string;
  mime: string;
  text?: string;
  bytes?: Uint8Array<ArrayBuffer>;
}

/** What both policies say alike: a view's files are blobs, and it frames the document frame alone. */
const common = (origin: string): string[] => [
  "style-src 'unsafe-inline' blob:",
  "img-src blob: data:",
  "font-src blob: data:",
  "connect-src 'none'",
  `frame-src ${origin}${HOSTED_DOC_FRAME_PATH}`,
  "base-uri 'none'",
  "form-action 'none'",
];

/** The policy the frame's page is served with; `origin` is the hosted page's, which alone may frame it. */
export function viewFrameCsp(origin: string): string {
  return ["sandbox allow-scripts allow-forms", "default-src 'none'", "script-src 'unsafe-inline' blob:", ...common(origin), `frame-ancestors ${origin}`].join("; ");
}

/** The policy at the head of the document written into the frame: no script but the view's blobs and the host's own two. */
export function viewDocCsp(origin: string, nonce: string): string {
  return ["default-src 'none'", `script-src 'nonce-${nonce}' blob:`, ...common(origin)].join("; ");
}

/**
 * The frame's page. What it keeps (the blobs' addresses, by path) it hands to the written
 * document on the window, which `document.open` leaves in place though it drops every listener.
 */
export const VIEW_FRAME_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>View</title></head>
<body>
<script>
(function () {
  var opened = false;
  addEventListener("message", function (ev) {
    var m = ev.data;
    if (opened || ev.source !== parent || !m || m.cophylaView !== "open") return;
    opened = true;
    var urls = Object.create(null);
    var named = new RegExp(m.key + ":([^;]*);", "g");
    var fill = function (text) {
      return text.replace(named, function (_, p) { return urls[decodeURIComponent(p)] || "about:blank"; });
    };
    var add = function (files) {
      files.forEach(function (f) {
        if (!urls[f.path]) urls[f.path] = URL.createObjectURL(new Blob([f.bytes || fill(f.text)], { type: f.mime }));
      });
    };
    add(m.files);
    window.__cophylaFiles = { urls: urls, add: add };
    document.open();
    document.write(fill(m.html));
    document.close();
  });
  parent.postMessage({ cophylaView: "ready" }, "*");
})();
</script>
</body>
</html>
`;

/**
 * The host's script at the head of a view's document: `import()`, which waits for a module that
 * has not come yet; the images and media a view names by a relative path once it is running;
 * and the word that the document has loaded. `base` is the entry page's directory.
 */
export function viewRuntime(base: string): string {
  return `(function () {
  var files = window.__cophylaFiles, urls = files.urls, asked = Object.create(null), waiting = Object.create(null), next = 0;
  delete window.__cophylaFiles;
  var base = ${JSON.stringify(VIEW_SCHEME + base)};
  function pathOf(spec, from) {
    if (!/^(\\.{1,2}\\/|view:\\/)/.test(spec)) return undefined;
    try { return decodeURIComponent(new URL(spec, from).pathname.slice(1)); } catch (e) { return undefined; }
  }
  function need(path) {
    if (urls[path]) return Promise.resolve(urls[path]);
    return asked[path] || (asked[path] = new Promise(function (resolve, reject) {
      var id = ++next;
      waiting[id] = function (m) {
        delete waiting[id];
        delete asked[path];
        if (m.files) files.add(m.files);
        if (urls[path]) resolve(urls[path]);
        else reject(new TypeError(m.error || "the view has no " + path));
      };
      parent.postMessage({ cophylaView: "need", id: id, path: path }, "*");
    }));
  }
  addEventListener("message", function (ev) {
    var m = ev.data;
    if (ev.source !== parent || !m || m.cophylaView !== "files") return;
    ev.stopImmediatePropagation();
    if (waiting[m.id]) waiting[m.id](m);
  });
  Object.defineProperty(window, ${JSON.stringify(IMPORT_FN)}, { value: function (spec, from, options) {
    return Promise.resolve().then(function () {
      var path = pathOf(String(spec), from);
      return path === undefined ? String(spec) : need(path);
    }).then(function (url) { return options === undefined ? import(url) : import(url, options); });
  } });
  function swap(el) {
    ["src", "href", "poster"].forEach(function (name) {
      var v = el.getAttribute(name);
      if (!v || /^(?!view:)[a-z][a-z0-9+.-]*:|^[#\\/]/i.test(v)) return;
      var path = pathOf(/^(\\.{1,2}\\/|view:)/.test(v) ? v : "./" + v, base);
      if (path !== undefined) need(path).then(function (url) { if (el.getAttribute(name) === v) el.setAttribute(name, url); }, function () {});
    });
  }
  var wanted = "img,source,video,audio,track,link,image,use";
  new MutationObserver(function (records) {
    records.forEach(function (r) {
      if (r.type === "attributes") { if (r.target.matches(wanted)) swap(r.target); return; }
      r.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.matches(wanted)) swap(n);
        if (n.firstElementChild) n.querySelectorAll(wanted).forEach(swap);
      });
    });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "href", "poster"] });
  addEventListener("load", function () { parent.postMessage({ cophylaView: "loaded" }, "*"); });
})();`;
}
