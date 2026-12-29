// @ts-check
// The fold solver: reach a limb of any number of segments to a goal by folding it in its own bend plane,
// every joint in proportion to the bend it has at rest. A two-segment leg bends at the knee as a two-bone
// solve would; a three-segment leg (a dog's or a bird's: thigh, shin, long foot) folds into a Z at the
// knee and the ankle together, so the ankle flexes as the leg works instead of staying rigid; four segments
// fold as a spring. This is the paper's aim preconditioner (Hecker et al. 2008, "Limb Phase") taken to its
// end: the rest pose is the shape the solution keeps, scaled.
//
// - The chain's bend plane is the plane its posed rest shape lies in, so a knee keeps the side it bulges
//   to and can never flip; a straight chain bends in the plane of a hint (the body's sideways axis).
// - The fold is one number s (0 straight, 1 the rest shape, more is more folded); the distance from the
//   root to the end falls as s rises, so s is found by bisection.
// - Near full stretch the goal distance is eased (soft IK), so a leg straightens smoothly instead of
//   snapping straight, the usual cause of a knee that pops.
//
// Render-side, pure, no allocation beyond its small result arrays.

import { clamp, cross, dot, norm, qconj, qfromBasis, qfromTo, qmul, qrot, sub } from "./math.js";

/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */

/** Share of full stretch beyond which the goal distance is eased. */
const SOFT = 0.96;
/**
 * The deepest fold used, as a share of the fold at which the chain is shortest: there the distance hardly
 * changes with the fold, so a goal moving near it would flick the joints; the goal distance is eased
 * towards this fold's distance instead, as at full stretch.
 */
const DEEP = 0.85;
/**
 * The least fold used, as a share of the rest bend: a chain pulled dead straight turns its joints fast for
 * the last bit of reach (the distance hardly changes with the fold there), so legs keep soft knees.
 */
const SHALLOW = 0.18;

/** The most a one-knee leg's knee folds, radians (about 115 degrees): a knee never closes like a hinge on a hip. */
const MAX_BEND = 2.0;
/** The same for a leg in the air, which carries nothing: a running leg folds right up under its hip. */
export const SWING_BEND = 2.2;
/** The fold every chain may reach whatever its caps, as a share of its rest bend: its rest pose and a little more. */
const BUILT_FOLD = 1.25;

/**
 * @typedef {object} FoldResult
 * @property {Vec3[]} points the new joint positions, root first (the root does not move)
 * @property {Quat[]} turns for each segment, the rotation taking it from its pre-solve pose to the new one
 * @property {number} fold the fold reached (0 straight, 1 rest)
 * @property {number} reachShare how far the end reached as a share of the goal distance (1 when it got there)
 */

/**
 * Fold a chain to a goal.
 * @param {Vec3[]} joints the chain's joints as posed with the body before the solve, root first
 * @param {Vec3} goal where the end should be
 * @param {Vec3} hint a fallback bend-plane normal for a straight chain (the body's sideways axis)
 * @param {number} [limit] the furthest the end may be from the root (defaults to the chain's full length):
 *   a limb of three or more segments looks wrong pulled dead straight, so its legs are held to less
 * @param {number} [restBend] bend to give a chain that is straight at rest, radians at its middle joint
 * @param {number} [most] the most a leg with one knee folds it, radians
 * @returns {FoldResult}
 */
export function foldChain(joints, goal, hint, limit = Infinity, restBend = 0.5, most = MAX_BEND) {
  const n = joints.length - 1;
  const root = joints[0];
  /** @type {number[]} */
  const len = [];
  for (let k = 0; k < n; k++) len.push(Math.hypot(joints[k + 1][0] - joints[k][0], joints[k + 1][1] - joints[k][1], joints[k + 1][2] - joints[k][2]));
  const full = len.reduce((a, b) => a + b, 0);
  const chord = sub(joints[n], root);
  const chordLen = Math.hypot(chord[0], chord[1], chord[2]) || 1e-9;
  const e1 = /** @type {Vec3} */ ([chord[0] / chordLen, chord[1] / chordLen, chord[2] / chordLen]);

  // The bend plane's normal: from the first joint that really bends (the knee), else the hint. Not a sum over the
  // joints: a zigzag leg's knee and ankle bend opposite ways, and their sum can cancel and flip sign frame to frame.
  let N = /** @type {Vec3} */ ([0, 0, 0]);
  for (let k = 1; k < n; k++) {
    const a = sub(joints[k], joints[k - 1]);
    const b = sub(joints[k + 1], joints[k]);
    const c = cross(a, b);
    if (Math.hypot(c[0], c[1], c[2]) > 0.05 * Math.hypot(a[0], a[1], a[2]) * Math.hypot(b[0], b[1], b[2])) {
      N = c;
      break;
    }
  }
  if (Math.hypot(N[0], N[1], N[2]) < 1e-9) {
    const h = dot(hint, e1);
    N = [hint[0] - e1[0] * h, hint[1] - e1[1] * h, hint[2] - e1[2] * h];
  }
  N = norm(N);
  const e2 = cross(N, e1);

  // Each segment's angle in the plane, and the bends between them.
  /** @type {number[]} */
  const bend = [];
  let prev = 0;
  for (let k = 0; k < n; k++) {
    const d = sub(joints[k + 1], joints[k]);
    const a = Math.atan2(dot(d, e2), dot(d, e1));
    if (k > 0) {
      let b = a - prev;
      b -= Math.PI * 2 * Math.round(b / (Math.PI * 2));
      bend.push(b);
    }
    prev = a;
  }
  if (n > 1 && bend.reduce((s, b) => s + Math.abs(b), 0) < 0.05) {
    // A straight chain: give it a bend to fold with, a knee at the middle.
    for (let k = 0; k < bend.length; k++) bend[k] = k === Math.floor((n - 1) / 2) ? restBend : 0;
  }

  /** The end's offset in the plane for a fold s. @param {number} s @returns {[number, number]} */
  const endAt = (s) => {
    let x = 0;
    let y = 0;
    let phi = 0;
    for (let k = 0; k < n; k++) {
      if (k > 0) phi += s * bend[k - 1];
      x += len[k] * Math.cos(phi);
      y += len[k] * Math.sin(phi);
    }
    return [x, y];
  };
  const distAt = (/** @type {number} */ s) => {
    const [x, y] = endAt(s);
    return Math.hypot(x, y);
  };

  // How far the chain can fold before it starts to open again (or folds back on itself).
  let sMax = 0;
  let dMin = full;
  if (n > 1) {
    const maxBend = Math.max(...bend.map(Math.abs), 1e-6);
    // A leg with one knee (its lower leg one straight stretch) has only that joint to fold with, and without a cap its knee
    // is flung round over the hip to bring the foot in; it folds no further than MAX_BEND. Legs with a zigzag keep their own limit.
    const oneKnee = n === 3 && Math.abs(bend[0]) > 0.05 && Math.abs(bend[1]) < 0.25 * Math.abs(bend[0]);
    // The leg as built (fold 1), and a little past it to step from, is always allowed: a leg the player folded deeper than
    // these caps (a grasshopper's zigzag hind leg) could otherwise not even reach its own rest pose, and its foot was flung
    // far from its goal.
    const limit = Math.max(BUILT_FOLD, Math.min(4, (Math.PI * 0.92) / maxBend, oneKnee ? most / maxBend : Infinity));
    let shortest = full;
    let sShort = 0;
    for (let s = 0.05; s <= limit + 1e-9; s += 0.05) {
      const d = distAt(s);
      if (d >= shortest) break;
      shortest = d;
      sShort = s;
    }
    sMax = Math.max(DEEP * sShort, Math.min(BUILT_FOLD, sShort));
    dMin = distAt(sMax);
  }

  const toGoal = sub(goal, root);
  const dGoal = Math.hypot(toGoal[0], toGoal[1], toGoal[2]) || 1e-9;
  // Soft IK: the distance asked of the chain eases towards full stretch instead of reaching it.
  const top = Math.min(n > 1 ? distAt(SHALLOW) : full, limit);
  const soft = SOFT * top;
  let want = dGoal;
  if (want > soft) want = soft + (top - soft) * (1 - Math.exp(-(want - soft) / ((top - soft) || 1e-9)));
  // ... and eases towards the deepest fold the same way.
  const low = Math.min(dMin * 1.06, 0.5 * (dMin + top));
  if (want < low) want = low - (low - dMin) * (1 - Math.exp(-(low - want) / ((low - dMin) || 1e-9)));
  want = clamp(want, dMin, top);

  // Bisection: the distance falls as the fold rises.
  let s = 0;
  if (n > 1) {
    let lo = 0;
    let hi = Math.max(sMax, SHALLOW);
    lo = SHALLOW;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (distAt(mid) > want) lo = mid;
      else hi = mid;
    }
    s = (lo + hi) / 2;
  }

  // The folded chain in the plane, turned so its end lies along the goal.
  const [ex, ey] = endAt(s);
  const turn = -Math.atan2(ey, ex);
  const ct = Math.cos(turn);
  const st = Math.sin(turn);
  const t1 = /** @type {Vec3} */ ([toGoal[0] / dGoal, toGoal[1] / dGoal, toGoal[2] / dGoal]);
  // The new plane holds the goal line: the old plane carried by the least turn that takes the chord onto it (parallel
  // transport). Projecting the old normal instead would vanish, and flip, when the goal lies along that normal.
  const N2 = norm(qrot(qfromTo(e1, t1), N));
  const e2n = cross(N2, t1);
  /** @type {Vec3[]} */
  const points = [[root[0], root[1], root[2]]];
  let x = 0;
  let y = 0;
  let phi = 0;
  for (let k = 0; k < n; k++) {
    if (k > 0) phi += s * bend[k - 1];
    x += len[k] * Math.cos(phi);
    y += len[k] * Math.sin(phi);
    const px = x * ct - y * st;
    const py = x * st + y * ct;
    points.push([root[0] + t1[0] * px + e2n[0] * py, root[1] + t1[1] * px + e2n[1] * py, root[2] + t1[2] * px + e2n[2] * py]);
  }

  // Each segment's rotation: its direction onto the new one, its bend plane onto the new plane.
  /** @type {Quat[]} */
  const turns = [];
  for (let k = 0; k < n; k++) {
    const from = norm(sub(joints[k + 1], joints[k]));
    const to = norm(sub(points[k + 1], points[k]));
    turns.push(qmul(frame(to, N2), qconj(frame(from, N))));
  }
  const reached = Math.hypot(points[n][0] - goal[0], points[n][1] - goal[1], points[n][2] - goal[2]);
  return { points, turns, fold: s, reachShare: 1 - reached / dGoal };
}

/**
 * An orthonormal frame with x along a direction and z as near a normal as it can be.
 * @param {Vec3} x unit
 * @param {Vec3} n
 * @returns {Quat}
 */
function frame(x, n) {
  const d = dot(n, x);
  const z = norm([n[0] - x[0] * d, n[1] - x[1] * d, n[2] - x[2] * d]);
  return qfromBasis(x, cross(z, x), z);
}
