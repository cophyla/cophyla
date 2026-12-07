// What a drawn HTML page reads, and what it is sent, with nothing of the DOM: the most a page
// reads, the scripts put first in it, a file read as the bytes a blob is made of, and the files
// it reads a few at a time (Lanes, PageFiles), so a computer reached over the network is never
// asked for all of them at once. htmldoc.ts makes the page with them.

import { bytesOf } from "./model.ts";

/** Files read for one page at most, and their bytes. */
export const INLINE_FILES = 200;
export const INLINE_BYTES = 64 * 1024 * 1024;
/** A page's files read at once: each answer is up to a piece of the node's (1.5 MiB), and a link carries a few at a time. */
export const READS_AT_ONCE = 2;

/** A file the page loads, as read: its bytes as base64 with their type, or its text, as an older node sends a text file. */
export type Asset = { base64: string; mime: string } | { text: string };

/** A file the page shows that comes after it: its number in the page, its path in the folder, and whether it is a video or a sound. */
export interface PageLoad {
  id: number;
  rel: string;
  media: boolean;
}

/** Hands a click on a link to the view; one to a place in the page stays. Runs before the page's own scripts, and hears a click after them, so a page that handles its own links keeps them. */
export const LINK_SCRIPT =
  '(function(){addEventListener("click",function(ev){if(ev.defaultPrevented||ev.button!==0)return;var t=ev.target;var a=t&&t.closest?t.closest("a[href]"):null;if(!a)return;var h=a.getAttribute("href")||"";if(h.charAt(0)==="#"||/^javascript:/i.test(h))return;ev.preventDefault();parent.postMessage({cophylaLink:h},"*");});})();';

/**
 * Sets each file the view sends, from `parent` alone, where the page named it: a blob of its
 * bytes, or the host's URL for a stream; a `<source>` set in a video or a sound that has picked
 * none yet has it look again. Says it is ready once it hears, so the view sends what came first.
 */
export const ASSET_SCRIPT =
  '(function(){var ATTRS=["src","poster","href"];addEventListener("message",function(ev){var a=ev.source===parent&&ev.data?ev.data.cophylaAsset:null;if(!a||typeof a.id!=="number")return;var url=typeof a.url==="string"?a.url:URL.createObjectURL(new Blob([a.bytes],{type:a.type||""}));for(var k=0;k<ATTRS.length;k++){var els=document.querySelectorAll("[data-cophyla-"+ATTRS[k]+"=\'"+a.id+"\']");for(var i=0;i<els.length;i++){var el=els[i];el.setAttribute(ATTRS[k],url);var m=el.parentElement;if(el.tagName==="SOURCE"&&m&&(m.tagName==="VIDEO"||m.tagName==="AUDIO")&&!m.currentSrc)m.load();}}});parent.postMessage({cophylaPageReady:true},"*");})();';

/** A type for a file read as text, by its extension, for its data URL. */
export function mimeOf(rel: string): string {
  const ext = rel.slice(rel.lastIndexOf(".") + 1).toLowerCase();
  return ext === "css" ? "text/css" : ext === "js" || ext === "mjs" ? "text/javascript" : ext === "svg" ? "image/svg+xml" : ext === "json" ? "application/json" : ext === "vtt" ? "text/vtt" : "text/plain";
}

/** A file read, as bytes with their type, for a blob in the page. */
export function assetBytes(asset: Asset, rel: string): { bytes: Uint8Array; type: string } {
  return "base64" in asset ? { bytes: bytesOf(asset.base64), type: asset.mime || mimeOf(rel) } : { bytes: new TextEncoder().encode(asset.text), type: mimeOf(rel) };
}

/** Asks that go out at most `atOnce` at a time, the rest waiting in the order they came. */
export class Lanes {
  private atOnce: number;
  private running = 0;
  private queue: (() => void)[] = [];

  constructor(atOnce = READS_AT_ONCE) {
    this.atOnce = Math.max(1, atOnce);
  }

  /** `job`, once fewer than `atOnce` are out. */
  run<T>(job: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.running++;
        let p: Promise<T>;
        try {
          p = job();
        } catch (e) {
          p = Promise.reject(e);
        }
        p.then(resolve, reject).finally(() => {
          this.running--;
          this.queue.shift()?.();
        });
      };
      if (this.running < this.atOnce) start();
      else this.queue.push(start);
    });
  }
}

/**
 * The files one page reads, through `read`: each once however often the page names it, a few at
 * a time in the order asked for (`lanes`), and none past INLINE_FILES files or INLINE_BYTES
 * bytes; what could not be read, and whether the most was reached. The page's other asks (a
 * stream opened for a video) go in the same lanes.
 */
export class PageFiles {
  readonly missing: string[] = [];
  capped = false;
  readonly lanes: Lanes;
  private read: (rel: string) => Promise<Asset | undefined>;
  private reads = new Map<string, Promise<Asset | undefined>>();
  private files = 0;
  private bytes = 0;

  constructor(read: (rel: string) => Promise<Asset | undefined>, lanes = new Lanes()) {
    this.read = read;
    this.lanes = lanes;
  }

  /** A file of the folder; nothing once the most is reached, or when it cannot be read. */
  get(rel: string): Promise<Asset | undefined> {
    let r = this.reads.get(rel);
    if (r) return r;
    if (this.files >= INLINE_FILES || this.bytes >= INLINE_BYTES) {
      this.capped = true;
      return Promise.resolve(undefined);
    }
    this.files++;
    r = this.lanes.run(() => this.read(rel)).then(
      (asset) => {
        if (!asset) this.missing.push(rel);
        else this.bytes += "base64" in asset ? (asset.base64.length * 3) / 4 : asset.text.length;
        if (this.bytes > INLINE_BYTES) this.capped = true;
        return asset && this.bytes <= INLINE_BYTES ? asset : undefined;
      },
      () => {
        this.missing.push(rel);
        return undefined;
      },
    );
    this.reads.set(rel, r);
    return r;
  }

}
