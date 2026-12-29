// @ts-check
// Where each placed part is drawn in the dish, so that a press anywhere on it takes hold of it. The one place that
// says so: the pointer's search, the glow round a part and the stem of its knob all read it. It follows the
// shaders' own numbers (`cell-shaders.js`: where a part is seated between the middle and the membrane, how far it
// stands out, how wide it is); a part whose drawing moves must move here too (tests/cell-creator.test.js draws
// each kind alone and presses on its middle). Pure geometry over the dish.

import { PART } from "../../core/cell-kit.js";
import { angleAt, kindAt, partCount, sizeAt, turnAt } from "../../core/cell-layout.js";
import { eyeLook, patchOf } from "../../render/cell-look.js";
import { partScale } from "../../render/tissue-look.js";

/** @typedef {import("./dish-view.js").DishView} DishView */
/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */

/** How many points trace a patch of cilia. */
const CILIA_POINTS = 5;
/** A part is never harder to take hold of than this, in CSS pixels. */
const REACH_LEAST = 15;

/**
 * A kind's drawing, in body radii for a copy of ordinary size: `seat` how far out of the middle its root is drawn
 * (1 on the membrane), `out` how far it stands out from there, `wide` its half-width.
 * @type {Readonly<Record<number, { seat: number, out: number, wide: number }>>}
 */
const DRAWN = Object.freeze({
  [PART.filter]: { seat: 0.95, out: 0.42, wide: 0.32 },
  [PART.jaw]: { seat: 0.9, out: 0.5, wide: 0.34 },
  [PART.pod]: { seat: 0.85, out: 0.4, wide: 0.36 },
  [PART.flagellum]: { seat: 0.94, out: 1.2, wide: 0.2 },
  [PART.cilia]: { seat: 0.97, out: 0.2, wide: 0.2 },
  [PART.jet]: { seat: 0.93, out: 0.4, wide: 0.24 },
  [PART.spike]: { seat: 0.95, out: 0.7, wide: 0.24 },
  [PART.dart]: { seat: 0.84, out: 0.12, wide: 0.28 },
  [PART.toxin]: { seat: 0.86, out: 0, wide: 0.27 },
  [PART.eye]: { seat: 0.74, out: 0, wide: 0.3 },
  [PART.stylet]: { seat: 0.93, out: 0.85, wide: 0.14 },
  [PART.muscle]: { seat: 0.75, out: 0, wide: 0.17 },
  [PART.tentacle]: { seat: 0.95, out: 0.85, wide: 0.28 },
  [PART.gut]: { seat: 0.72, out: 0, wide: 0.15 },
  [PART.nerve]: { seat: 0.4, out: 0, wide: 0.17 },
});

/** An eye on the middle line lies further in, clear of the mouth, when the body has others (`EYE_VERTEX`). */
const AXIS_EYE = 0.5;

/** Kinds that are the body's own flesh, drawn at its scale rather than a part's (`partScale`). */
const FLESH = new Set([PART.pod, PART.muscle, PART.gut, PART.nerve]);

/**
 * How far out of the middle a placed part is drawn, 1 on the membrane.
 * @param {Float32Array} layout
 * @param {number} k
 */
export function seatOf(layout, k) {
  const kind = kindAt(layout, k);
  if (kind === PART.eye && Math.abs(Math.sin(angleAt(layout, k))) < 0.05) return AXIS_EYE;
  return DRAWN[kind].seat;
}

/**
 * The way a placed part points on screen before it is turned: straight out from the middle for most; a mouth faces
 * along the line from the middle to where it sits, which on a long body is another way (`MOUTH_VERTEX`).
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {Float32Array} layout
 * @param {number} k
 * @param {number} t
 * @param {number} seed
 */
export function facingOf(dish, p, layout, k, t, seed) {
  const a = angleAt(layout, k);
  const kind = kindAt(layout, k);
  if (kind !== PART.filter && kind !== PART.jaw) return dish.outward(a);
  const [x, y] = dish.rimPoint(p, a, t, seed);
  return Math.atan2(y - dish.cy, x - dish.cx);
}

/**
 * A placed part as drawn: a line along it on screen, and how far to either side of the line it reaches.
 * @typedef {object} Grip
 * @property {[number, number][]} line one point or more, CSS pixels in the dish
 * @property {number} reach CSS pixels
 */

/**
 * Where placed part k is drawn.
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {Float32Array} layout
 * @param {number} k
 * @param {number} t seconds, for the breathing membrane
 * @param {number} seed
 * @returns {Grip}
 */
export function gripOf(dish, p, layout, k, t, seed) {
  const kind = kindAt(layout, k);
  const a = angleAt(layout, k);
  const drawn = DRAWN[kind];
  const seat = seatOf(layout, k);
  const unit = p.radius * dish.scale;
  const size = sizeAt(layout, k) * (FLESH.has(kind) ? 1 : partScale(p));
  const eye = kind === PART.eye ? eyeLook(p, a) : null;
  const wide = eye ? p.eyeSize * eye.grown * 1.12 : drawn.wide;
  const reach = Math.max(REACH_LEAST, wide * size * unit);
  const base = dish.rimPoint(p, a, t, seed, seat);
  /** @type {[number, number][]} */
  const line = [];
  if (kind === PART.cilia) {
    // A patch lies along the membrane, not out from it.
    const patch = patchOf(p);
    const half = patch.half * Math.sqrt(sizeAt(layout, k));
    // Half way up its lashes, which a comb rakes back.
    const up = patch.length * size * unit * 0.5;
    for (let i = 0; i < CILIA_POINTS; i++) {
      const off = half * ((2 * i) / (CILIA_POINTS - 1) - 1);
      const [x, y] = dish.rimPoint(p, a + off, t, seed, seat);
      const aim = dish.outward(a + off + (1 - patch.fringe) * (0.3 * Math.sign(Math.sin(a)) - 0.45 * off) + turnAt(layout, k));
      line.push([x + Math.cos(aim) * up, y + Math.sin(aim) * up]);
    }
    return { line, reach: Math.max(reach, up) };
  }
  if (kind === PART.muscle) {
    // Its fibres run along the flank, half way out (`MUSCLE_VERTEX`).
    const hand = a < 0 ? -1 : 1;
    for (let i = -2; i <= 2; i++) {
      const x = Math.max(-0.92, Math.min(0.92, Math.cos(a) + i * 0.3));
      const [sx, sy] = dish.rimPoint(p, hand * Math.acos(x), t, seed);
      line.push([sx, dish.cy + (sy - dish.cy) * 0.5]);
    }
    return { line, reach };
  }
  if (kind === PART.gut) {
    // One tube from the mouth to where it is placed, bowed through the middle (`GUT_VERTEX`).
    const mouth = mouthAngle(layout) ?? a + Math.PI;
    const from = dish.rimPoint(p, mouth, t, seed, 0.8);
    const to = dish.rimPoint(p, a, t, seed, 0.8);
    const mid = [dish.cx - 0.45 * (from[0] + to[0] - 2 * dish.cx), dish.cy - 0.45 * (from[1] + to[1] - 2 * dish.cy)];
    for (let i = 1; i <= 5; i++) {
      const u = i / 5;
      const at = (/** @type {0 | 1} */ q) => (1 - u) * ((1 - u) * from[q] + u * mid[q]) + u * ((1 - u) * mid[q] + u * to[q]);
      line.push([at(0), at(1)]);
    }
    return { line, reach };
  }
  line.push(base);
  if (eye && eye.stalk > 0) {
    // Out along its stalk.
    const aim = dish.outward(a) + turnAt(layout, k);
    line.push([base[0] + Math.cos(aim) * eye.stalk * size * unit, base[1] + Math.sin(aim) * eye.stalk * size * unit]);
  }
  if (drawn.out > 0) {
    let aim = facingOf(dish, p, layout, k, t, seed) + turnAt(layout, k);
    if (kind === PART.flagellum) {
      // Swept towards the tail, as `FLAGELLUM_PLACE` draws it.
      const back = 0.8 * (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / Math.PI);
      aim = Math.atan2(-Math.sin(a), -(Math.cos(a) - back)) + turnAt(layout, k);
    }
    const out = drawn.out * size * unit;
    line.push([base[0] + Math.cos(aim) * out, base[1] + Math.sin(aim) * out]);
  }
  return { line, reach };
}

/** Where a body's first mouth sits, a jaw before a filter mouth, or null. @param {Float32Array} layout */
function mouthAngle(layout) {
  for (const want of [PART.jaw, PART.filter]) for (let k = 0; k < partCount(layout); k++) if (kindAt(layout, k) === want) return angleAt(layout, k);
  return null;
}

/**
 * How near a point is to a grip: 0 on its line, 1 at its edge, more outside it.
 * @param {Grip} grip
 * @param {number} x
 * @param {number} y
 */
export function nearGrip(grip, x, y) {
  let best = Infinity;
  const { line } = grip;
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[Math.min(line.length - 1, i + 1)];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const s = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + dx * s - x, ay + dy * s - y));
  }
  return best / grip.reach;
}
