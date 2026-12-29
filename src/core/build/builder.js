// @ts-check
// Puts a thing together in code the way a hand does in an editor: solids by where they stand, fittings by where
// on a solid's skin they go. Ready-made designs and the maker of new ones are written with it. Pure.

import { pointAt } from "./loft.js";
import { formOf, hubOf, outOf, settle, swung, tidy } from "./pieces.js";
import { NO_TURN, about, cross, length, mul, normalise, scale, sub, turned, unit } from "./turn.js";

/** @typedef {import("./pieces.js").Piece} Piece */
/** @typedef {import("./pieces.js").Catalogue} Catalogue */
/** @typedef {import("./turn.js").Vec3} Vec3 */

/** A number, or one for each axis. @param {number | readonly number[] | undefined} s @param {readonly number[]} usual @returns {Vec3} */
const sized = (s, usual) => (typeof s === "number" ? scale(usual, s) : s ? [s[0], s[1], s[2]] : [usual[0], usual[1], usual[2]]);

/** Which way a run points: tail to nose. @param {import("./loft.js").Loft} loft @returns {Vec3} */
const runOf = (loft) => (loft.axis === "x" ? [1, 0, 0] : [0, 1, 0]);

/**
 * A place on a solid's skin, and which way it faces. At the very ends of the run `out` is how far from the
 * middle of the end face.
 * @param {Piece} p @param {import("./pieces.js").PieceKind} k @param {number} t @param {number} angle radians @param {number} [out]
 */
export function skinAt(p, k, t, angle, out = 0) {
  const loft = /** @type {import("./loft.js").Loft} */ (k.loft);
  const form = formOf(p);
  if (t <= 0 || t >= 1) {
    const end = t <= 0 ? 0.012 : 0.988;
    return { point: outOf(p, pointAt(loft, form, end, angle, out)), normal: turned(p.turn, scale(runOf(loft), t <= 0 ? -1 : 1)) };
  }
  const e = 0.004;
  const at = pointAt(loft, form, t, angle, 1);
  const along = sub(pointAt(loft, form, t + e, angle, 1), pointAt(loft, form, t - e, angle, 1));
  const round = sub(pointAt(loft, form, t, angle + e, 1), pointAt(loft, form, t, angle - e, 1));
  let n = unit(cross(along, round));
  const middle = pointAt(loft, form, t, angle, 0);
  const away = sub(at, middle);
  if (length(away) > 0 && n[0] * away[0] + n[1] * away[1] + n[2] * away[2] < 0) n = scale(n, -1);
  return { point: outOf(p, at), normal: turned(p.turn, n) };
}

export class Builder {
  /** @param {Catalogue} kindOf */
  constructor(kindOf) {
    this.kindOf = kindOf;
    /** @type {Piece[]} */
    this.pieces = [];
    /** A second colour for whoever builds with it. */
    this.trim = 0x808080;
  }

  /**
   * A solid at a place.
   * @param {string} kind
   * @param {{ at?: Vec3, size?: number | Vec3, form?: [number, number, number], pitch?: number, yaw?: number, roll?: number, sym?: number, on?: number, coat?: import("./pieces.js").Coat }} [o] angles in degrees
   */
  solid(kind, { at = [0, 0, 0], size, form = [0, 0, 0], pitch = 0, yaw = 0, roll = 0, sym = 1, on = this.pieces.length ? 0 : -1, coat } = {}) {
    const k = this.kindOf(kind);
    const r = Math.PI / 180;
    let turn = NO_TURN;
    if (roll) turn = mul(about([1, 0, 0], roll * r), turn);
    if (pitch) turn = mul(about([0, 0, 1], pitch * r), turn);
    if (yaw) turn = mul(about([0, 1, 0], -yaw * r), turn);
    const id = this.pieces.length;
    this.pieces.push(tidy({ id, kind, at: [...at], turn: normalise(turn), size: sized(size, k.usual), form, sym, on, ...(coat ? { coat } : {}) }, k));
    return id;
  }

  /**
   * A fitting on the skin of a solid.
   * @param {string} kind
   * @param {number} on
   * @param {{ t: number, angle?: number, out?: number, size?: number, dials?: [number, number], sym?: number, turn?: number, coat?: import("./pieces.js").Coat }} o
   *   `t` along the run, `angle` in degrees round it from the right side up, `turn` degrees about the way out
   */
  put(kind, on, { t, angle = 90, out = 0, size = 1, dials = [0, 0], sym = 1, turn = 0, coat }) {
    const k = this.kindOf(kind);
    const base = this.pieces[on];
    const spot = skinAt(base, this.kindOf(base.kind), t, (angle * Math.PI) / 180, out);
    const id = this.pieces.length;
    /** @type {Piece} */
    const fresh = { id, kind, at: [0, 0, 0], turn: NO_TURN, size: scale(k.usual, size), form: [dials[0], dials[1], 0], sym, on, ...(coat ? { coat } : {}) };
    let p = settle(fresh, k, { ...spot, on, sym, hub: hubOf(base) });
    if (turn) p = swung(p, k, turned(p.turn, [0, 1, 0]), (turn * Math.PI) / 180);
    this.pieces.push(p);
    return id;
  }
}
