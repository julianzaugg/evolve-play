// @ts-check
// A single cell's membrane outline: one function for both renderers, so the Canvas 2D cell (draw-cell.js)
// and the 3D cell (3d/cell-model.js, 3d/cell-batch.js) can never drift apart. The outline breathes, bulges
// at the head, flows out in pseudopod lobes, reaches for prey, squashes and stretches as the cell swims,
// flattens where it is pressed against another body, and dents where it is hit. Render-only and pure.
//
// The outline is in the cell's own frame: its nose along +x, its right flank along +y (the 2D canvas's
// y, which points down the screen; the 3D frame's +z).

import { hash01 } from "./procedural.js";
import { PART } from "../core/cell-kit.js";
import { alongShape } from "../core/cell-layout.js";

/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

const TAU = Math.PI * 2;
/** How far the head stretches out to food, in radii. */
const GRASPING = 0.34;

/**
 * How a cell's outline is posed: a subset of the 2D renderer's `CellDrawOptions`.
 * @typedef {object} OutlinePose
 * @property {boolean} [round] drawn round, as cells packed in a colony are (default false)
 * @property {number} [vx] the body's velocity in world units per second, to squash it as it swims
 * @property {number} [vy]
 * @property {Float64Array} [contacts] pairs of (angle from the heading, distance to the contact plane) for
 *   bodies it is pressed against, which dent its membrane
 * @property {number} [contactCount]
 * @property {number} [dent] 0..1 how hard it flinches from a hit
 * @property {number} [dentAt] where the hit landed, radians from its facing
 * @property {number} [scale] how grown it is, as current over adult radius (default 1)
 * @property {number} [reachAt] where its pseudopods reach for food or prey, radians from its facing (NaN for none)
 * @property {number} [reach] 0..1 how far they reach out (their arms are drawn by each renderer; a body whose plan places
 *   none reaches with its whole edge)
 * @property {number} [ripple] how far a tissue body's flanks ripple as it swims, in radii (0 for none)
 * @property {number} [beat] the phase of its swimming, radians
 * @property {number} [surge] how hard it gathers and surges with its stroke, 0 to about 0.05
 * @property {number} [yearn] how far it stretches out to food before its mouth, 0..1, or draws its neck in, to -1
 * @property {number} [grip] how its whiskers are held: 1 closed round food, 0 at rest, -1 spread wide (the 3D cell)
 * @property {number} [gulp] 0..1 how far a mouthful has gone down, from the lips to the middle (-1 for none)
 */

/**
 * A rigid wall barely breathes; a soft one wobbles and, with pseudopods, flows out in lobes.
 * @param {Phenotype} p
 */
export function cellSoftness(p) {
  return 1 - 0.85 * Math.min(1, p.armour * 1.2);
}

/**
 * How far out the membrane lies at an angle, as a share of the plain ellipse: a bigger head bulges the
 * front, a soft wall breathes, and pseudopods flow out in lobes.
 * @param {number} a radians from the nose, positive on the right flank
 * @param {number} headScale head radius over body radius
 * @param {number} pseudopods
 * @param {ArrayLike<number> | undefined} pods where its pseudopods sit (radians from the nose); without, its
 *   lobes flow round the whole body
 * @param {ArrayLike<number> | undefined} podSizes how big each is (default all ordinary)
 * @param {number} softness 1 for a soft membrane .. 0.15 for a rigid wall
 * @param {number} phase this cell's own phase, radians
 * @param {number} time seconds
 */
function outlineAt(a, headScale, pseudopods, pods, podSizes, softness, phase, time) {
  const c = Math.cos(a);
  const front = c > 0 ? 1 + (headScale - 1) * 0.35 * c : 1;
  let lobes = 0;
  if (pods) {
    // The shoulder each pseudopod's arm flows out of, swelling and settling in its own time (the arm itself is a part of
    // its own, `POD_PLACE` in 3d/cell-shaders.js: the outline has too few points to draw a finger).
    for (let k = 0; k < pods.length; k++) {
      const d = Math.atan2(Math.sin(a - pods[k]), Math.cos(a - pods[k]));
      const size = podSizes ? podSizes[k] : 1;
      lobes += 0.15 * size * (0.4 + 0.6 * softness) * Math.exp(-((d / (0.3 * Math.sqrt(size))) ** 2)) * (0.65 + 0.35 * Math.sin(time * 0.9 + phase + k * 2.1));
    }
  } else if (pseudopods > 0.15) {
    lobes = pseudopods * 0.22 * softness * Math.max(0, Math.sin(a * 3 - time * 0.8 + phase)) ** 2;
  }
  // Irregular breathing: three slow waves with this cell's own phases.
  const wobble =
    1 +
    softness *
      (0.035 * Math.sin(time * 1.7 + a * 2 + phase) +
        0.028 * Math.sin(time * 2.6 - a * 3 + phase * 2.3) +
        0.016 * Math.sin(time * 3.9 + a * 5 + phase * 3.1)) +
    lobes;
  return front * wobble;
}

/** Where a cell's pseudopods sit, if its body plan places them. @param {Phenotype} p */
const podsOf = (p) => p.partAngles?.[PART.pod];
/** How big each is. @param {Phenotype} p */
const podSizesOf = (p) => p.partSizes?.[PART.pod];

/**
 * How a cell's spine shapes its outline at an angle: how wide the body is there against the plain oval, and
 * how far its middle line is pulled aside, in radii.
 * @param {Phenotype} p
 * @param {number} a radians from the nose
 * @returns {[number, number]}
 */
export function shapeAt(p, a) {
  const shape = p.shape;
  if (!shape || shape.plain) return [1, 0];
  const u = (1 - Math.cos(a)) / 2;
  return [alongShape(shape.widths, u), alongShape(shape.bends, u)];
}

/**
 * How far out a resting cell's membrane lies at an angle, as `cellOutline` traces it with no motion,
 * contacts or dents: multiply by the radius (and, along the forward axis, the aspect; across it, shaped by the
 * spine as `shapeAt` says). The Cell editor
 * puts its handles on this outline, so they ride the membrane as it breathes and flows.
 * @param {Phenotype} p
 * @param {number} a radians from the nose, positive on the right flank
 * @param {number} time seconds
 * @param {number} seed the cell's decoration seed
 */
export function outlineRadius(p, a, time, seed) {
  return outlineAt(a, p.headRadius / p.radius, p.pseudopods, podsOf(p), podSizesOf(p), cellSoftness(p), hash01(seed, 0) * TAU, time);
}

/**
 * The membrane's outline at `n` evenly spaced angles from the nose, as (x, y) pairs in the cell's own
 * frame at its adult size, written into `out` (at least `2n` long). Allocation-free.
 * @param {Phenotype} p
 * @param {number} heading radians, the way the cell faces (to read its velocity in its own frame)
 * @param {number} time seconds
 * @param {number} seed the cell's decoration seed
 * @param {number} n points round the outline
 * @param {OutlinePose} pose
 * @param {Float64Array | Float32Array} out
 */
export function cellOutline(p, heading, time, seed, n, pose, out) {
  const { round = false, vx = 0, vy = 0, dent = 0, dentAt = 0, scale = 1, reachAt = NaN, reach = 0, ripple = 0, beat = 0, surge = 0, yearn = 0, gulp = -1 } = pose;
  const softness = cellSoftness(p);
  // A body whose plan places no pseudopods flows out either side of its prey, ready to close around it.
  const arms = p.partAngles || Number.isNaN(reachAt) || p.pseudopods <= 0.15 ? 0 : reach * p.pseudopods * softness;
  const r = p.radius;
  const aspect = round ? 1 : p.aspect;
  const headScale = round ? 1 : p.headRadius / p.radius;
  const phase = hash01(seed, 0) * TAU;
  const pods = podsOf(p);
  const podSizes = podSizesOf(p);
  const shape = round || !p.shape || p.shape.plain ? null : p.shape;

  // Squash and stretch along the swimming direction, in the body's frame.
  const speed = Math.hypot(vx, vy);
  const stretch = 1 + (Math.min(0.14, speed * 0.004) + surge * Math.sin(beat * 0.7)) * softness;
  // Stretching out for food draws the head forward and slims it; a mouthful swells it as it goes down.
  const neck = round ? 0 : yearn * (0.35 + 0.65 * softness);
  const swell = round || gulp < 0 ? 0 : 0.34 * softness * Math.sin(Math.PI * Math.min(1, gulp * 1.15 + 0.1));
  const lump = 0.06 + 0.64 * Math.max(0, gulp);
  const ux = speed > 0.01 ? (vx * Math.cos(heading) + vy * Math.sin(heading)) / speed : 1;
  const uy = speed > 0.01 ? (vy * Math.cos(heading) - vx * Math.sin(heading)) / speed : 0;
  const contacts = pose.contacts;
  const contactCount = contacts ? (pose.contactCount ?? contacts.length / 2) : 0;

  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let o = outlineAt(a, headScale, p.pseudopods, pods, podSizes, softness, phase, time);
    if (arms > 0) {
      const d = Math.atan2(Math.sin(a - reachAt), Math.cos(a - reachAt));
      const g = (/** @type {number} */ v) => Math.exp(-((v / 0.3) ** 2));
      o += arms * (0.7 * (g(d - 0.5) + g(d + 0.5)) + 0.2 * g(d)) * (1 + 0.08 * Math.sin(time * 5 + phase));
    }
    let px = c * r * aspect * o;
    let py = s * r * o;
    if (shape) {
      const u = (1 - c) / 2;
      py = (s * alongShape(shape.widths, u) + alongShape(shape.bends, u)) * r * o;
    }
    if (neck !== 0 && c > 0) {
      px += neck * GRASPING * r * c * c;
      py *= 1 - neck * 0.16 * c;
    }
    if (swell > 0) py *= 1 + swell * Math.exp(-((((1 - c) / 2 - lump) / 0.13) ** 2));
    // A body of many cells swims with its whole length: a wave runs down it, widest at the tail.
    if (ripple > 0) {
      const u = (1 - c) / 2;
      py += Math.sin(beat * 0.35 - u * 4.2) * ripple * r * (0.2 + 0.8 * u);
    }
    if (stretch !== 1) {
      const along = px * ux + py * uy;
      const across = -px * uy + py * ux;
      const al = along * stretch;
      const ac = across / Math.sqrt(stretch);
      px = al * ux - ac * uy;
      py = al * uy + ac * ux;
    }
    // Pressed against another body, the membrane flattens along the contact.
    for (let q = 0; q < contactCount; q++) {
      const ca = /** @type {Float64Array} */ (contacts)[q * 2];
      // Contact planes are measured on the grown body; the outline is traced at adult size.
      const plane = /** @type {Float64Array} */ (contacts)[q * 2 + 1] / scale;
      const along = px * Math.cos(ca) + py * Math.sin(ca);
      if (along > plane) {
        const push = (along - plane) * softness * 0.85;
        px -= Math.cos(ca) * push;
        py -= Math.sin(ca) * push;
      }
    }
    // A hit dents the membrane inward where it landed, for a moment.
    if (dent > 0) {
      const f = Math.max(0, Math.cos(a - dentAt)) ** 6;
      px *= 1 - dent * 0.25 * f;
      py *= 1 - dent * 0.25 * f;
    }
    out[k * 2] = px;
    out[k * 2 + 1] = py;
  }
}
