// @ts-check
// How a body's shape varies at birth (docs/design/creature-stage.md, "Births"): the spine's chain of vertebrae is the player's
// data at a leap, and between leaps it varies like everything else, by small smooth changes on its own stream
// (`birthRng.fork("body")`), so no draw of `mutateAnatomy` ever shifts. What a shape costs follows from the geometry it
// builds (`physiologyOf`).

import { MAX_VERTEBRAE, MIN_VERTEBRAE } from "./genes.js";
import { DEPTH_EXP_MAX, MAX_TURN, WIDTH_MAX, WIDTH_MIN, readChain, resizeBody, withChain } from "./spine.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */

/** Share of births that change the shape at all. */
export const SHAPE_RATE = 0.25;
/** Share of births that gain or lose a vertebra at one end. */
export const VERTEBRA_RATE = 0.02;

/** The thinnest and thickest a body may be, and the closest and widest its vertebrae may stand, in body scales. */
const THICKNESS = Object.freeze([0.035, 0.17]);
const SPACING = Object.freeze([0.02, 0.12]);

/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * A copy of a block with its body's shape changed a little, or as it was; the parent is never modified.
 * @param {AnatomyGenes} parent
 * @param {Rng} rng its own stream, `birthRng.fork("body")`
 * @param {{ rate?: number, vertebraRate?: number, amount?: number }} [options] `amount` scales the size of the changes
 * @returns {AnatomyGenes}
 */
export function mutateBody(parent, rng, options = {}) {
  const { rate = SHAPE_RATE, vertebraRate = VERTEBRA_RATE, amount = 1 } = options;
  let c = readChain(parent);
  let changed = false;
  if (rng.chance(vertebraRate)) {
    const end = rng.chance(0.5) ? "tail" : "nose";
    c = resizeBody(parent, end, clamp(c.count + (rng.chance(0.5) ? 1 : -1), MIN_VERTEBRAE, MAX_VERTEBRAE));
    changed = true;
  }
  if (rng.chance(rate)) {
    changed = true;
    const kind = rng.int(0, 5);
    // A smooth bump along the spine: whole at its middle, nothing past its reach.
    const middle = rng.next();
    const reach = rng.range(0.2, 0.6);
    const step = rng.normal() * amount;
    const at = (/** @type {number} */ i, /** @type {number} */ n) => {
      const d = Math.abs((n > 1 ? i / (n - 1) : 0) - middle) / reach;
      return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d);
    };
    if (kind === 0) c.widths = c.widths.map((w, i) => clamp(w * Math.exp(0.18 * step * at(i, c.count)), WIDTH_MIN, WIDTH_MAX));
    else if (kind === 1) c.depthExps = c.depthExps.map((x, i) => clamp(x + 0.22 * step * at(i, c.count), -DEPTH_EXP_MAX, DEPTH_EXP_MAX));
    else if (kind === 2) {
      const from = c.dirs;
      c.dirs = from.map((d, i) => clamp(d + 0.12 * step * at(i, from.length), -1.5, 1.5));
      // No sharper turn at one vertebra than the skin stays smooth over.
      for (let i = 1; i < c.dirs.length; i++) c.dirs[i] = clamp(c.dirs[i], c.dirs[i - 1] - MAX_TURN, c.dirs[i - 1] + MAX_TURN);
    } else if (kind === 3) c.thickness = clamp(c.thickness * Math.exp(0.1 * step), THICKNESS[0], THICKNESS[1]);
    else c.spacing = clamp(c.spacing * Math.exp(0.08 * step), Math.min(c.spacing, SPACING[0]), Math.max(c.spacing, SPACING[1]));
  }
  return changed ? withChain(parent, c) : new Float32Array(parent);
}

/** Points along the two spines compared. */
const SAMPLES = 12;

/**
 * How different two bodies' shapes are, 0 (the same) to 1: bend, width and depth along the spine, and its thickness and
 * length, whatever their counts of vertebrae.
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 */
export function bodyShapeDistance(a, b) {
  const p = readChain(a);
  const q = readChain(b);
  const sample = (/** @type {number[]} */ v, /** @type {number} */ t) => {
    const s = t * (v.length - 1);
    const i = Math.min(v.length - 1, Math.floor(s));
    return v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (s - i);
  };
  let sum = 0;
  for (let k = 0; k < SAMPLES; k++) {
    const t = k / (SAMPLES - 1);
    const dir = (sample(p.dirs, t) - sample(q.dirs, t)) / 1.5;
    const width = Math.log(sample(p.widths, t) / sample(q.widths, t)) / 1.5;
    const depth = (sample(p.depthExps, t) - sample(q.depthExps, t)) / 2;
    sum += dir * dir + width * width + depth * depth;
  }
  const thick = Math.log(p.thickness / q.thickness) / 1.5;
  const long = Math.log(((p.count - 1) * p.spacing) / ((q.count - 1) * q.spacing)) / 1.5;
  return Math.min(1, Math.sqrt((sum / (SAMPLES * 3) + (thick * thick + long * long) / 2) / 2));
}
