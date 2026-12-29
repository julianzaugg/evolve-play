// @ts-check
// Built things as short texts, for links and for keeping: the part every design shares, its pieces. What is read may
// have been written by anybody, so anything that is not a list of known pieces is refused. Pure.

import { normalise } from "./turn.js";

/** @typedef {import("./pieces.js").Piece} Piece */

const round = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;

/** @param {readonly Piece[]} pieces @param {import("./pieces.js").Catalogue} kindOf */
export const packPieces = (pieces, kindOf) =>
  pieces.map((p) => {
    /** @type {any[]} */
    const out = [p.id, p.kind, p.at.map(round), p.turn.map(round), kindOf(p.kind).loft ? p.size.map(round) : round(p.size[0]), p.form.map(round), p.sym, p.on, p.coat ?? 0, p.own?.map(round) ?? 0, p.hub?.map(round) ?? 0];
    while (out[out.length - 1] === 0 && out.length > 8) out.pop();
    return out;
  });

/** Reads what a text holds and throws at what is not a `thing`. */
export class Reader {
  /** @param {string} thing */
  constructor(thing) {
    this.thing = thing;
  }

  /** @returns {never} */
  refuse() {
    throw new Error(`not a ${this.thing}`);
  }
  /** A number that can be used. @param {unknown} v @param {number} low @param {number} high */
  number(v, low, high) {
    if (typeof v !== "number" || !Number.isFinite(v)) this.refuse();
    return Math.max(low, Math.min(high, /** @type {number} */ (v)));
  }
  /** @param {unknown} v @param {number} n @param {number} low @param {number} high */
  numbers(v, n, low, high) {
    if (!Array.isArray(v) || v.length !== n) this.refuse();
    return /** @type {unknown[]} */ (v).map((x) => this.number(x, low, high));
  }
  /** @param {unknown} v */
  colour(v) {
    return Math.round(this.number(v, 0, 0xffffff));
  }
  /** @param {unknown} v */
  turn(v) {
    const q = this.numbers(v, 4, -1, 1);
    if (Math.hypot(...q) < 0.5) this.refuse();
    return normalise(q);
  }

  /**
   * @param {unknown} list
   * @param {{ isKind: (kind: string) => boolean, most: number, far: number, size: number }} o `far` how far from the middle a piece may be, `size` the largest side
   * @returns {Piece[]}
   */
  pieces(list, { isKind, most, far, size }) {
    if (!Array.isArray(list) || list.length > most) this.refuse();
    /** @type {Set<number>} */
    const ids = new Set();
    return /** @type {any[]} */ (list).map((p) => {
      if (!Array.isArray(p) || typeof p[1] !== "string" || !isKind(p[1])) this.refuse();
      const id = Math.round(this.number(p[0], 0, 1e6));
      if (ids.has(id)) this.refuse();
      ids.add(id);
      const c = p[8];
      const coat = c && typeof c === "object" ? { ...(c.main !== undefined ? { main: this.colour(c.main) } : {}), ...(c.second !== undefined ? { second: this.colour(c.second) } : {}), ...(typeof c.finish === "string" ? { finish: c.finish.slice(0, 20) } : {}) } : undefined;
      return /** @type {Piece} */ ({
        id,
        kind: p[1],
        at: this.numbers(p[2], 3, -far, far),
        turn: this.turn(p[3]),
        size: Array.isArray(p[4]) ? this.numbers(p[4], 3, 0.05, size) : [1, 1, 1].map(() => this.number(p[4], 0.05, size)),
        form: this.numbers(p[5], 3, -1, 1),
        sym: Math.round(this.number(p[6], -1, 12)),
        on: Math.round(this.number(p[7], -1, 1e6)),
        ...(coat ? { coat } : {}),
        ...(p[9] ? { own: this.turn(p[9]) } : {}),
        ...(p[10] ? { hub: this.numbers(p[10], 2, -far, far) } : {}),
      });
    });
  }
}
