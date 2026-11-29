// A frame too long for one message through the server, cut before it is sealed: each piece is
// a record of its own, so no message comes near what the server takes, and an urgent frame
// (speech, a heartbeat's answer) leaves between two pieces where it would wait for all of a
// record cut after its seal. Both ends say they take pieces as the tunnel opens (`pieces` in
// `relay.open` and its answer, which the server passes on); to one that did not, a frame goes
// whole as it always did. (A data channel's pieces are another thing: chunk.ts cuts records.)
//
// The far end says which pieces came, and no more than PIECES_AHEAD are on their way at once:
// a slow line is never sent more than about 1 MiB ahead, so nothing piles up at the server,
// which ends a tunnel whose far end falls behind, and a heartbeat's answer is never behind
// more than that.
//
// Frames are JSON, so they start with none of the three markers:
//
//   piece = ("+" | "=") | slice     `+` while more of the frame follow, `=` on its last
//   came  = "^" | count             how many pieces came since the last one said so

/** Characters of a frame in one piece: at most 3 bytes each, some 512 KiB sealed and in base64. */
export const PIECE_CHARS = 128 * 1024;
/** Pieces sent and not yet said to have come. */
export const PIECES_AHEAD = 6;
/** The far end is told after this many pieces, and after a frame's last. */
export const CAME_EVERY = 2;
/** The longest frame taken in pieces, in characters. */
export const FRAME_MAX = 64 * 1024 * 1024;

export class PiecesError extends Error {}

/** What waits to be sealed: urgent frames first, then the rest in order, a long one a piece at a time. */
export class OutFrames {
  private readonly pieces: boolean;
  private urgent: string[] = [];
  private normal: string[] = [];
  /** The frame being sent in pieces, and how much of it was. */
  private cut?: { text: string; at: number };
  private ahead = 0;
  /** Characters that wait, for a stream's backpressure. */
  waiting = 0;

  constructor(pieces: boolean) {
    this.pieces = pieces;
  }

  push(text: string, urgent = false): void {
    (urgent ? this.urgent : this.normal).push(text);
    this.waiting += text.length;
  }

  /**
   * What to seal next. `undefined` when nothing waits, or when what does waits for the far end
   * to say that pieces came; with `flush` (a close, which sends what is queued) it waits for none.
   */
  next(flush = false): string | undefined {
    const first = this.urgent.shift();
    if (first !== undefined) {
      this.waiting -= first.length;
      return first;
    }
    if (!this.cut) {
      const text = this.normal[0];
      if (text === undefined) return undefined;
      this.normal.shift();
      if (!this.pieces || text.length <= PIECE_CHARS) {
        this.waiting -= text.length;
        return text;
      }
      this.cut = { text, at: 0 };
    }
    if (this.ahead >= PIECES_AHEAD && !flush) return undefined;
    const { text, at } = this.cut;
    let end = at + PIECE_CHARS;
    // never inside a character of two units: half of one does not survive its encoding
    if (end < text.length && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;
    const last = end >= text.length;
    if (last) this.cut = undefined;
    else this.cut.at = end;
    this.ahead++;
    const slice = text.slice(at, end);
    this.waiting -= slice.length;
    return (last ? "=" : "+") + slice;
  }

  /** The far end said that `count` more pieces came. */
  came(count: number): void {
    this.ahead = Math.max(0, this.ahead - count);
  }

  clear(): void {
    this.urgent = [];
    this.normal = [];
    this.cut = undefined;
    this.waiting = 0;
  }
}

/** Puts the frames that came in pieces back together. */
export class InFrames {
  private parts: string[] = [];
  private size = 0;
  private untold = 0;
  private readonly onCame: (count: number) => void;
  private readonly tell: (text: string) => void;
  private readonly max: number;

  /** `onCame`: the far end said that pieces of ours came; `tell` sends it what this end says of its own. */
  constructor(onCame: (count: number) => void, tell: (text: string) => void, max = FRAME_MAX) {
    this.onCame = onCame;
    this.tell = tell;
    this.max = max;
  }

  /** One record's text: a whole frame, or `undefined` for a piece with more to follow or a `came`. Throws on one that is malformed or too long. */
  push(text: string): string | undefined {
    const marker = text[0];
    if (marker === "^") {
      const count = Number(text.slice(1));
      if (!Number.isInteger(count) || count < 1) throw new PiecesError("a malformed count of pieces");
      this.onCame(count);
      return undefined;
    }
    if (marker !== "+" && marker !== "=") return text;
    this.size += text.length - 1;
    if (this.size > this.max) {
      this.parts = [];
      throw new PiecesError(`a frame over ${this.max} characters`);
    }
    this.parts.push(text.slice(1));
    this.untold++;
    if (marker === "=" || this.untold >= CAME_EVERY) {
      this.tell(`^${this.untold}`);
      this.untold = 0;
    }
    if (marker === "+") return undefined;
    const frame = this.parts.join("");
    this.parts = [];
    this.size = 0;
    return frame;
  }
}
