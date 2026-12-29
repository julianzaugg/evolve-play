// @ts-check
// How a cell's hairs and eyes are drawn, shared by the 3D cell (3d/cell-batch.js), the 2D cell (draw-cell.js) and the
// editor's grips on them (ui/cell-creator/creator-grips.js), so that all three agree. Render-only and pure.

import { partScale } from "./tissue-look.js";

/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;
/** @param {number} x */
const smooth = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/**
 * One ordinary patch of cilia: a comb of a few long lashes, as Spore's are, on a cell with only some; a dense fringe
 * of short ones on a cell that lives by them (or is many cells, whose hairs are fine).
 * @param {Phenotype} p
 * @returns {{ half: number, lashes: number, length: number, rows: number, fringe: number }} half the arc it covers
 *   (radians), how many lashes stand in it, their length in radii, how many rows of them, and how much it is a fringe
 */
export function patchOf(p) {
  if ((p.cells ?? 1) > 1) {
    const fine = partScale(p);
    return { half: 0.7, lashes: Math.round((3 + p.ciliaDensity * 8) / (fine * fine)), length: 0.29, rows: 2, fringe: 1 };
  }
  const fringe = smooth((p.ciliaDensity - 0.56) / 0.16);
  return { half: lerp(0.34, 0.72, fringe), lashes: Math.round(lerp(3.6 + 3.2 * p.ciliaDensity, 13, fringe)), length: lerp(0.62, 0.36, fringe), rows: fringe > 0.5 ? 2 : 1, fringe };
}

/** How much bigger the eyes of a cell with one, two, three or four are drawn: a few big ones, as Spore's. */
const EYE_GROWN = Object.freeze([1, 1.7, 1.28, 1.08, 1.02]);
/** The angles round from the nose between which an eye comes to stand on a stalk, and the longest stalk, in radii. */
const STALK_FROM = 0.95;
const STALK_TO = 1.45;
const STALK = 0.42;

/**
 * How one eye is drawn: how much bigger than its gene has it, and how far it stands out on a stalk. An eye set round on
 * the flank, where it sees round the body and less far, stands off it on a stalk; one that faces forward sits in it.
 * @param {Phenotype} p
 * @param {number} a where it sits, radians from the nose
 * @returns {{ grown: number, stalk: number }} the stalk in radii of the body
 */
export function eyeLook(p, a) {
  if ((p.cells ?? 1) > 1) return { grown: 1, stalk: 0 };
  const side = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  const middle = Math.abs(Math.sin(a)) < 0.25;
  return { grown: EYE_GROWN[Math.min(4, p.eyeCount)], stalk: middle ? 0 : STALK * smooth((side - STALK_FROM) / (STALK_TO - STALK_FROM)) };
}
