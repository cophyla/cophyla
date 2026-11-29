// A long frame goes in pieces, each a record: it comes back whole, characters of two units
// included; no more than PIECES_AHEAD are on their way until the far end says they came; an
// urgent frame leaves between two of them, and the others keep their order; a close sends
// what is left without waiting; to an end that takes no pieces a frame goes whole; and a
// malformed count or a frame too long closes the socket.

import { describe, expect, test } from "bun:test";
import { derive, ephemeral, InFrames, OutFrames, PIECE_CHARS, PIECES_AHEAD, PiecesError, pskFromHex, SEALED_BAD_RECORD, SealedSocket } from "../src/index.ts";
import type { Tunnel } from "../src/index.ts";

const KEY = pskFromHex("9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08");

async function tunnels(): Promise<{ a: Tunnel; b: Tunnel }> {
  const [ea, eb] = [await ephemeral(), await ephemeral()];
  const binding = { kind: "node" as const, peer: "grt_1" };
  return { a: await derive("initiator", ea, eb.publicKey, KEY, binding), b: await derive("responder", eb, ea.publicKey, KEY, binding) };
}

/** Two sealed sockets on a wire the test can hold: what `a` sent waits in `held` while `hold` is on. */
async function wire(opts: { a?: boolean; b?: boolean } = { a: true, b: true }) {
  const { a, b } = await tunnels();
  const w = { hold: false, held: [] as string[], sizes: [] as number[], heard: [] as string[], back: [] as string[], closedA: [] as number[], closedB: [] as number[] };
  let sa: SealedSocket;
  let sb: SealedSocket;
  sa = new SealedSocket(
    a,
    { send: (f) => (w.sizes.push(f.length), w.hold ? void w.held.push(f) : sb.receive(f)), close: (c, r) => sb.transportClosed(c, r) },
    { onText: (t) => w.back.push(t), onClose: (c) => w.closedA.push(c) },
    { pieces: opts.a === true },
  );
  sb = new SealedSocket(b, { send: (f) => sa.receive(f), close: (c, r) => sa.transportClosed(c, r) }, { onText: (t) => w.heard.push(t), onClose: (c) => w.closedB.push(c) }, { pieces: opts.b === true });
  const release = () => {
    w.hold = false;
    for (const f of w.held.splice(0)) sb.receive(f);
  };
  return { sa, sb, w, release };
}

const until = async (test: () => boolean, ms = 5000) => {
  const end = Date.now() + ms;
  while (!test()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await Bun.sleep(2);
  }
};

const long = (n: number) => JSON.stringify({ text: "x".repeat(n) });

describe("frames in pieces", () => {
  test("a frame of 20 MB comes back whole between its neighbours, and no message is near the server's smallest limit", async () => {
    const { sa, sb, w } = await wire();
    const frame = long(20_000_000);
    sa.send('{"n":1}');
    sa.send(frame);
    sa.send('{"n":2}');
    sb.send('{"back":1}');
    await until(() => w.heard.length === 3);
    expect(w.heard[0]).toBe('{"n":1}');
    expect(w.heard[1] === frame).toBe(true);
    expect(w.heard[2]).toBe('{"n":2}');
    expect(w.back).toEqual(['{"back":1}']);
    expect(Math.max(...w.sizes)).toBeLessThan(1024 * 1024);
    expect(w.closedA).toEqual([]);
    expect(w.closedB).toEqual([]);
  });

  test("a cut never falls inside a character: emoji at both parities, and text of three bytes a unit, come back as they were", async () => {
    const { sa, w } = await wire();
    const frames = [JSON.stringify({ t: "\u{1F600}".repeat(PIECE_CHARS) }), JSON.stringify({ tt: "\u{1F600}".repeat(PIECE_CHARS) }), JSON.stringify({ t: "語".repeat(PIECE_CHARS * 3) })];
    for (const f of frames) sa.send(f);
    await until(() => w.heard.length === 3);
    for (const [i, f] of frames.entries()) expect(w.heard[i] === f).toBe(true);
    // three bytes a unit is the most a piece takes
    expect(Math.max(...w.sizes)).toBeLessThan(1024 * 1024);
  });

  test("no more than PIECES_AHEAD are on their way until the far end says they came", async () => {
    const { sa, w, release } = await wire();
    w.hold = true;
    const frame = long(PIECE_CHARS * 20);
    sa.send(frame);
    await until(() => w.held.length === PIECES_AHEAD);
    await Bun.sleep(30);
    expect(w.held.length).toBe(PIECES_AHEAD);
    release();
    await until(() => w.heard.length === 1);
    expect(w.heard[0] === frame).toBe(true);
  });

  test("an urgent frame leaves between two pieces, and the frames that are not keep their order behind the long one", async () => {
    const { sa, w, release } = await wire();
    w.hold = true;
    const frame = long(PIECE_CHARS * 20);
    sa.send(frame);
    sa.send('{"after":1}');
    await until(() => w.held.length === PIECES_AHEAD);
    // the far end has said nothing: a piece would wait, an urgent frame does not
    sa.send('{"heartbeat":1}', { urgent: true });
    await until(() => w.held.length === PIECES_AHEAD + 1);
    release();
    await until(() => w.heard.length === 3);
    expect(w.heard[0]).toBe('{"heartbeat":1}');
    expect(w.heard[1] === frame).toBe(true);
    expect(w.heard[2]).toBe('{"after":1}');
  });

  test("long frames both ways at once come back whole: each end's word of what came goes between its own pieces", async () => {
    const { sa, sb, w } = await wire();
    const up = long(PIECE_CHARS * 25);
    const down = JSON.stringify({ down: "y".repeat(PIECE_CHARS * 25) });
    sa.send(up);
    sb.send(down);
    await until(() => w.heard.length === 1 && w.back.length === 1);
    expect(w.heard[0] === up).toBe(true);
    expect(w.back[0] === down).toBe(true);
  });

  test("a close sends what is left of a long frame without waiting for the far end's word", async () => {
    const { sa, w, release } = await wire();
    w.hold = true;
    const frame = long(PIECE_CHARS * 20);
    sa.send(frame);
    sa.send('{"node.leave":1}');
    await until(() => w.held.length === PIECES_AHEAD);
    // the wire is let go as the close begins: what is queued arrives, then the close
    const closing = sa.close(1000, "bye");
    expect(sa.send("too late")).toBe(false);
    release();
    await closing;
    await until(() => w.closedB.length === 1);
    expect(w.heard.length).toBe(2);
    expect(w.heard[0] === frame).toBe(true);
    expect(w.heard[1]).toBe('{"node.leave":1}');
    expect(w.closedA).toEqual([1000]);
    expect(w.closedB).toEqual([1000]);
  });

  test("where the ends do not take pieces, a long frame is one record, as it always was", async () => {
    const { sa, w } = await wire({});
    const frame = long(PIECE_CHARS * 10);
    sa.send(frame);
    await until(() => w.heard.length === 1);
    expect(w.heard[0] === frame).toBe(true);
    expect(w.sizes.length).toBe(1);
  });

  test("a malformed count, and a frame over the limit, are refused; on a socket they close it", async () => {
    const told: string[] = [];
    const r = new InFrames(() => {}, (t) => told.push(t), 10);
    expect(r.push('{"whole":1}')).toBe('{"whole":1}');
    expect(r.push("+abcde")).toBeUndefined();
    expect(r.push("=fghij")).toBe("abcdefghij");
    expect(told).toEqual(["^2"]);
    r.push("+abcdef");
    expect(() => r.push("+ghijk")).toThrow(PiecesError);
    for (const bad of ["^", "^0", "^-1", "^1.5", "^x"]) expect(() => new InFrames(() => {}, () => {}).push(bad)).toThrow(PiecesError);

    const { sa, w } = await wire();
    sa.send("^nonsense", { urgent: true });
    await until(() => w.closedB.length === 1);
    expect(w.closedB).toEqual([SEALED_BAD_RECORD]);
    expect(w.heard).toEqual([]);
  });

  test("what waits is counted to the last character, and the far end's word is never taken for more than was sent", () => {
    const out = new OutFrames(true);
    const frame = long(PIECE_CHARS * 3);
    out.push(frame);
    out.push("{}");
    out.push("!", true);
    expect(out.waiting).toBe(frame.length + 3);
    // a far end that says more came than was sent gains no room by it
    out.came(1000);
    let n = 0;
    while (out.next() !== undefined) n++;
    expect(n).toBe(1 + 4 + 1);
    expect(out.waiting).toBe(0);
    out.push(long(PIECE_CHARS * 20));
    n = 0;
    while (out.next() !== undefined) n++;
    expect(n).toBe(PIECES_AHEAD - 4);
    out.clear();
    expect(out.waiting).toBe(0);
  });
});
