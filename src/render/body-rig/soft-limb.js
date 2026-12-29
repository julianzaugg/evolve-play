// @ts-check
// Soft limbs: a tentacle laid from its root to a goal as one even bow, whichever its length and number of bones. A limb of bone folds at its knee (`fold-ik.js`); a soft one has none, and folded so it kinked and
// flipped. The bow has one number, how much it bends in all, found so that its end comes to the goal; the way it bows is
// given by the caller, never read back from last frame, so it can neither flip nor drift.
//
// Render-side, pure.

import { cross, dot, norm, qaxis, qfromBasis, qfromTo, qmul, qrot, sub } from "./math.js";

/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */

/** The most a limb bends in all to bring its end in, radians: a little over a half circle, a loop would tangle. */
const MOST = 4.4;

/**
 * @typedef {object} Bow
 * @property {Vec3[]} points the joints, root first
 * @property {Vec3[]} dirs each bone's direction
 * @property {Vec3} normal of the plane it bows in: a turn about it bends the limb on the way it already bends
 * @property {number} bend how much it bends in all, radians
 */

/**
 * Lay a chain on an even bow from its root to a goal.
 * @param {number[]} lens each bone's length, root first
 * @param {Vec3} root
 * @param {Vec3} goal
 * @param {Vec3} out the way the middle bows
 * @returns {Bow}
 */
export function bowChain(lens, root, goal, out) {
  const n = lens.length;
  const total = lens.reduce((a, b) => a + b, 0);
  const to = sub(goal, root);
  const far = Math.hypot(to[0], to[1], to[2]);
  const e1 = far > 1e-9 ? /** @type {Vec3} */ ([to[0] / far, to[1] / far, to[2] / far]) : /** @type {Vec3} */ ([0, 0, -1]);
  let k = dot(out, e1);
  let e2 = /** @type {Vec3} */ ([out[0] - e1[0] * k, out[1] - e1[1] * k, out[2] - e1[2] * k]);
  if (Math.hypot(e2[0], e2[1], e2[2]) < 1e-3) {
    const other = /** @type {Vec3} */ (Math.abs(e1[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
    k = dot(other, e1);
    e2 = [other[0] - e1[0] * k, other[1] - e1[1] * k, other[2] - e1[2] * k];
  }
  e2 = norm(e2);
  /** Each joint's share of the bend: by the lengths that meet there. */
  const share = lens.slice(1).map((l, i) => (l + lens[i]) / 2);
  const sum = share.reduce((a, b) => a + b, 0) || 1;
  /** The end and the headings for a bend, starting along e1. @param {number} bend */
  const lay = (bend) => {
    let [x, y, a] = [0, 0, 0];
    /** @type {number[]} */
    const heads = [];
    for (let i = 0; i < n; i++) {
      if (i) a -= (bend * share[i - 1]) / sum;
      heads.push(a);
      x += lens[i] * Math.cos(a);
      y += lens[i] * Math.sin(a);
    }
    return { x, y, heads };
  };
  // Eased short of dead straight, as a leg's knees are kept soft; the end comes in as the bend grows.
  const soft = 0.94 * total;
  const want = far > soft ? soft + (0.995 * total - soft) * (1 - Math.exp(-(far - soft) / (0.055 * total))) : far;
  let lo = 0;
  let hi = MOST;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    const { x, y } = lay(mid);
    if (Math.hypot(x, y) > want) lo = mid;
    else hi = mid;
  }
  const bend = (lo + hi) / 2;
  const { x, y, heads } = lay(bend);
  // Turned so that its end lies on the way to the goal: it sets off to the side it bows to.
  const turn = -Math.atan2(y, x);
  /** @type {Vec3[]} */
  const points = [[...root]];
  const dirs = heads.map((h, i) => {
    const c = Math.cos(h + turn);
    const s = Math.sin(h + turn);
    const d = /** @type {Vec3} */ ([e1[0] * c + e2[0] * s, e1[1] * c + e2[1] * s, e1[2] * c + e2[2] * s]);
    const p = points[i];
    points.push([p[0] + d[0] * lens[i], p[1] + d[1] * lens[i], p[2] + d[2] * lens[i]]);
    return d;
  });
  return { points, dirs, normal: cross(e2, e1), bend };
}

/** The bones over which a limb turns about its own length to face the way it bows, as a share of them all. */
const TWIST_OVER = 0.6;

/**
 * Lay a limb's bones along a bow. Each bone's own bending axis is carried down the limb from its root as the body holds it,
 * and turned over the first bones to the plane it bows in, so the skin takes the twist gently and the suckers face in.
 * @param {{ P: Vec3[], Q: Quat[] }} pose
 * @param {number[]} chain bones, root first
 * @param {Bow} bow
 * @param {number} [sign] 1 the limb bends about its axis as it is built to, -1 the other way (`bowSign`)
 */
export function layBow(pose, chain, bow, sign = 1) {
  const { P, Q } = pose;
  let along = qrot(Q[chain[0]], [1, 0, 0]);
  let up = qrot(Q[chain[0]], [0, 0, 1]);
  const normal = /** @type {Vec3} */ ([bow.normal[0] * sign, bow.normal[1] * sign, bow.normal[2] * sign]);
  let theta = 0;
  chain.forEach((b, k) => {
    const d = bow.dirs[k];
    up = qrot(qfromTo(along, d), up);
    along = d;
    if (k === 0) theta = Math.atan2(dot(cross(up, normal), d), dot(up, normal));
    const share = Math.min(1, (k + 1) / (TWIST_OVER * chain.length));
    P[b] = [...bow.points[k]];
    Q[b] = qmul(qaxis(d, theta * share), boneFrame(d, up));
  });
}

/**
 * Which way round a limb bends to bow as it is asked to with the least twist: found once, as the body is built.
 * @param {Vec3} up the root bone's bending axis at rest
 * @param {Vec3} normal the plane's normal as the limb would be laid at rest
 */
export const bowSign = (up, normal) => (dot(up, normal) < 0 ? -1 : 1);

/**
 * A bone's turn, along a direction with its bending axis as near another as it can be (`restQuat`'s frame).
 * @param {Vec3} dir
 * @param {Vec3} axis
 * @returns {Quat}
 */
export function boneFrame(dir, axis) {
  const x = norm(dir);
  const d = dot(axis, x);
  let z = /** @type {Vec3} */ ([axis[0] - x[0] * d, axis[1] - x[1] * d, axis[2] - x[2] * d]);
  if (Math.hypot(z[0], z[1], z[2]) < 1e-6) z = Math.abs(x[2]) < 0.9 ? [-x[0] * x[2], -x[1] * x[2], 1 - x[2] * x[2]] : [1 - x[0] * x[0], -x[0] * x[1], -x[0] * x[2]];
  z = norm(z);
  return qfromBasis(x, cross(z, x), z);
}
