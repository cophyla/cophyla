// An HTML file the viewer draws, made to be written into the document frame (@cophyla/protocol's
// docframe.ts), which reaches nothing: what the page needs before it runs (its scripts, its style
// sheets and what they reach with `url()`) is read through what the viewer reads the file through
// and put in as data; a `<base>`, and a refresh that would take the frame elsewhere, are dropped;
// and first in its head goes a small script that hands a click on a link to the view
// (`{cophylaLink}`, to `parent`): a link to a place in the page (`#…`) stays in the frame, and
// the view opens anything else, a file of the folder in the viewer and a web page in the user's
// browser. What the page shows from its folder (its images, videos, sounds and icon) is put in as
// data too, or, where the frame runs the page's scripts, left to come after it (`later`): each
// such attribute is taken off and named by the file's number (`data-cophyla-src="3"`), the page
// shows at once, and the view sends each file as it comes (`{cophylaAsset: {id, bytes, type}}`,
// or `{id, url}` for a video or a sound the host streams), which the script sets in its place.
// Files are read a few at a time (pagefiles.ts), so a computer reached over the network is never
// asked for all of them at once; at most INLINE_FILES files and INLINE_BYTES bytes are read, past
// them the rest load nothing. What a script asks for as it runs is not put in, so a module
// importing another and a `fetch` of a file beside it are refused, as the web is. The page is
// read with DOMParser, which runs nothing and loads nothing.

import { bytesOf, mediaKind, resolveRel } from "./model.ts";
import { ASSET_SCRIPT, LINK_SCRIPT, mimeOf } from "./pagefiles.ts";
import type { Asset, PageFiles, PageLoad } from "./pagefiles.ts";

/** The page made to be written, the files it names that could not be read so far, whether the most it may read was reached, and what comes after it. */
export interface Inlined {
  html: string;
  missing: string[];
  capped: boolean;
  /** Empty unless made `later`. */
  loads: PageLoad[];
}

/** What loads a file by an attribute: the element and the attribute. */
const LOADS: [string, string][] = [
  ["img", "src"],
  ["input[type=image i]", "src"],
  ["video", "src"],
  ["video", "poster"],
  ["audio", "src"],
  ["source", "src"],
  ["track", "src"],
  ["link[rel~=icon i]", "href"],
];

const URL_IN_CSS = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;

function textOf(asset: Asset): string {
  return "text" in asset ? asset.text : new TextDecoder().decode(bytesOf(asset.base64));
}

function dataUrl(asset: Asset, mime: string): string {
  return "base64" in asset ? `data:${asset.mime || mime};base64,${asset.base64}` : `data:${mime};charset=utf-8,${encodeURIComponent(asset.text)}`;
}

/**
 * Makes `source`, the HTML file at `fileRel`, ready to be written: what it needs to run, read
 * through `files` and put in as data; what it shows from its folder put in too, or, `later`,
 * taken off and listed to come after it, a number for each file however often it is named.
 */
export async function inlineDocument(source: string, fileRel: string, files: PageFiles, later = false): Promise<Inlined> {
  const doc = new DOMParser().parseFromString(source, "text/html");
  for (const el of Array.from(doc.querySelectorAll("base, meta[http-equiv=refresh i]"))) el.remove();

  /** An address in the file at `from` as data, or undefined to leave it as written (the web, `data:`, a place in the page, one not read). */
  const inline = async (href: string, from: string): Promise<string | undefined> => {
    const rel = resolveRel(from, href.trim());
    if (rel === undefined) return undefined;
    const asset = await files.get(rel);
    return asset ? dataUrl(asset, mimeOf(rel)) : undefined;
  };

  /** A style sheet's `url()`s, each resolved against the file the sheet is in, as data. */
  const css = async (text: string, from: string): Promise<string> => {
    const found = [...text.matchAll(URL_IN_CSS)];
    const urls = await Promise.all(found.map((m) => inline(m[2]!, from)));
    let i = 0;
    return text.replace(URL_IN_CSS, (whole) => {
      const url = urls[i++];
      return url !== undefined ? `url("${url}")` : whole;
    });
  };

  const jobs: Promise<void>[] = [];
  for (const script of Array.from(doc.querySelectorAll<HTMLScriptElement>("script[src]"))) {
    jobs.push(
      inline(script.getAttribute("src") ?? "", fileRel).then((url) => {
        if (url === undefined) return;
        script.setAttribute("src", url);
        script.removeAttribute("integrity");
      }),
    );
  }
  for (const link of Array.from(doc.querySelectorAll<HTMLLinkElement>("link[rel~=stylesheet i][href]"))) {
    const rel = resolveRel(fileRel, (link.getAttribute("href") ?? "").trim());
    if (rel === undefined) continue;
    jobs.push(
      files.get(rel).then(async (asset) => {
        if (!asset) return;
        const style = doc.createElement("style");
        const media = link.getAttribute("media");
        if (media) style.setAttribute("media", media);
        style.textContent = await css(textOf(asset), rel);
        link.replaceWith(style);
      }),
    );
  }
  for (const style of Array.from(doc.querySelectorAll("style"))) {
    const text = style.textContent ?? "";
    // not URL_IN_CSS.test: it would move the shared pattern past the first url(), where css's matchAll then starts
    if (/url\(/i.test(text)) jobs.push(css(text, fileRel).then((t) => void (style.textContent = t)));
  }
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("[style*='url(' i]"))) {
    jobs.push(css(el.getAttribute("style") ?? "", fileRel).then((t) => el.setAttribute("style", t)));
  }
  const loads: PageLoad[] = [];
  const ids = new Map<string, number>();
  for (const [selector, attr] of LOADS) {
    for (const el of Array.from(doc.querySelectorAll(`${selector}[${attr}]`))) {
      if (!later) {
        jobs.push(
          inline(el.getAttribute(attr) ?? "", fileRel).then((url) => {
            if (url !== undefined) el.setAttribute(attr, url);
          }),
        );
        continue;
      }
      const rel = resolveRel(fileRel, (el.getAttribute(attr) ?? "").trim());
      if (rel === undefined) continue;
      let id = ids.get(rel);
      if (id === undefined) {
        id = ids.size + 1;
        ids.set(rel, id);
        // a poster or an icon is a picture, whatever element names it
        loads.push({ id, rel, media: attr === "src" && mediaKind(rel) !== undefined });
      }
      el.removeAttribute(attr);
      el.setAttribute(`data-cophyla-${attr}`, String(id));
    }
  }
  // A choice of sizes would name files the frame cannot load: the one in `src` stands.
  for (const el of Array.from(doc.querySelectorAll("img[srcset], source[srcset]"))) el.removeAttribute("srcset");
  await Promise.all(jobs);

  const scripts = later && loads.length > 0 ? [LINK_SCRIPT, ASSET_SCRIPT] : [LINK_SCRIPT];
  for (const text of scripts.reverse()) {
    const script = doc.createElement("script");
    script.textContent = text;
    doc.head.prepend(script);
  }
  const doctype = doc.doctype ? `<!DOCTYPE ${doc.doctype.name}${doc.doctype.publicId ? ` PUBLIC "${doc.doctype.publicId}"` : ""}${doc.doctype.systemId ? ` "${doc.doctype.systemId}"` : ""}>\n` : "";
  return { html: doctype + doc.documentElement.outerHTML, missing: [...files.missing], capped: files.capped, loads };
}
