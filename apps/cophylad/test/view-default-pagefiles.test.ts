// A drawn HTML page's files in the default view, DOM-free: they are read a few at a time in the
// order asked for, so a computer reached over the network is never asked for them all at once;
// each once however often the page names it; what could not be read is said, and so is the most
// a page reads being reached; a file comes to the page as bytes with its type; and the scripts
// put first in the page are ones a browser reads.

import { describe, expect, test } from "bun:test";
import { ASSET_SCRIPT, assetBytes, INLINE_BYTES, INLINE_FILES, Lanes, LINK_SCRIPT, mimeOf, PageFiles, READS_AT_ONCE } from "../views/default/pagefiles.ts";
import type { Asset } from "../views/default/pagefiles.ts";

/** A read the test answers by hand, which counts how many are out at once. */
function reads() {
  const out = new Map<string, (a: Asset | undefined) => void>();
  const asked: string[] = [];
  let most = 0;
  const read = (rel: string) =>
    new Promise<Asset | undefined>((resolve) => {
      asked.push(rel);
      out.set(rel, (a) => {
        out.delete(rel);
        resolve(a);
      });
      most = Math.max(most, out.size);
    });
  return { read, out, asked, most: () => most };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const png = (bytes: number): Asset => ({ base64: Buffer.alloc(bytes).toString("base64"), mime: "image/png" });

describe("a drawn page's files", () => {
  test("read two at a time, in the order the page names them; the rest wait their turn", async () => {
    expect(READS_AT_ONCE).toBe(2);
    const r = reads();
    const files = new PageFiles(r.read);
    const got = Array.from({ length: 25 }, (_, i) => files.get(`img/${i}.png`));
    await tick();
    expect(r.asked).toEqual(["img/0.png", "img/1.png"]);
    for (let i = 0; i < 25; i++) {
      r.out.get(`img/${i}.png`)!(png(10));
      await tick();
    }
    expect(r.asked).toEqual(Array.from({ length: 25 }, (_, i) => `img/${i}.png`));
    expect(r.most()).toBe(2);
    expect((await Promise.all(got)).every((a) => a !== undefined)).toBe(true);
    expect(files.missing).toEqual([]);
  });

  test("a file named twice is read once; one that cannot be read, or whose read fails, is said to be missing", async () => {
    let n = 0;
    const files = new PageFiles(async (rel) => {
      n++;
      if (rel === "gone.png") return undefined;
      if (rel === "broken.png") throw new Error("link closed");
      return png(4);
    });
    const [a, b, gone, broken] = await Promise.all([files.get("a.png"), files.get("a.png"), files.get("gone.png"), files.get("broken.png")]);
    expect(a).toBe(b!);
    expect(n).toBe(3);
    expect(gone).toBeUndefined();
    expect(broken).toBeUndefined();
    expect(files.missing.sort()).toEqual(["broken.png", "gone.png"]);
    expect(files.capped).toBe(false);
  });

  test("past the most a page reads, in bytes or in files, the rest load nothing, and that is said", async () => {
    const big = new PageFiles(async () => png(INLINE_BYTES / 2 + 1));
    expect(await big.get("a.png")).toBeDefined();
    expect(await big.get("b.png")).toBeUndefined();
    expect(big.capped).toBe(true);
    const many = new PageFiles(async () => png(1));
    for (let i = 0; i < INLINE_FILES; i++) expect(await many.get(`${i}.png`)).toBeDefined();
    expect(many.capped).toBe(false);
    expect(await many.get("one-more.png")).toBeUndefined();
    expect(many.capped).toBe(true);
  });

  test("the page's other asks wait in the same lanes, and a job that throws frees its lane", async () => {
    const lanes = new Lanes(1);
    const order: string[] = [];
    const first = lanes.run(async () => {
      order.push("first");
      throw new Error("no");
    });
    const second = lanes.run(async () => {
      order.push("second");
      return 2;
    });
    await expect(first).rejects.toThrow("no");
    expect(await second).toBe(2);
    expect(order).toEqual(["first", "second"]);
  });

  test("a file comes to the page as its bytes with its type: an older node's text by its extension", () => {
    const fromBytes = assetBytes({ base64: Buffer.from("PNG!").toString("base64"), mime: "image/png" }, "a.png");
    expect(new TextDecoder().decode(fromBytes.bytes)).toBe("PNG!");
    expect(fromBytes.type).toBe("image/png");
    // its buffer is its own, so it can be handed to the page rather than copied
    expect(fromBytes.bytes.byteLength).toBe(fromBytes.bytes.buffer.byteLength);
    const fromText = assetBytes({ text: "<svg/>" }, "icons/logo.svg");
    expect(new TextDecoder().decode(fromText.bytes)).toBe("<svg/>");
    expect(fromText.type).toBe("image/svg+xml");
    expect(mimeOf("subs/en.vtt")).toBe("text/vtt");
  });

  test("the scripts put first in a page are ones a browser reads", () => {
    expect(() => new Function(LINK_SCRIPT)).not.toThrow();
    expect(() => new Function(ASSET_SCRIPT)).not.toThrow();
    // a file is set where the page named it by its number, from the view alone
    expect(ASSET_SCRIPT).toContain("ev.source===parent");
    expect(ASSET_SCRIPT).toContain("[data-cophyla-");
    expect(ASSET_SCRIPT).toContain("cophylaPageReady");
  });
});
