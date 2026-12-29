// @ts-check
// A chain solver for necks and spines (docs/design/animation-clips.md, "The runtime"): FABRIK (Aristidou and Lasenby
// 2011) over a serial chain whose base is fixed, with a cone limit at every joint so the chain bends along its length
// instead of kinking, warm-started from the pose locomotion gave it this frame (which is itself rebuilt from the rest
// pose every frame, so the solve is path independent). Then `reposeChain` turns the solved joints back into bone
// rotations (each bone turned by the least rotation from its old direction to its new one, so its roll is kept) and
// carries every bone that hangs from a moved bone (a jaw, eyes, feelers) along with it. Render-side, pure, free of three.

import { add, cross, dot, len, qconj, qfromTo, qmul, qrot, scale, sub } from "../body-rig/math.js";

/** @typedef {import("../body-rig/math.js").Quat} QuatT */

/** @typedef {import("../body-rig/math.js").Vec3} Vec3 */
/** @typedef {import("../body-rig/math.js").Quat} Quat */

/** @param {Vec3} a */
const unit = (a) => {
  const l = len(a);
  return l > 1e-12 ? scale(a, 1 / l) : /** @type {Vec3} */ ([1, 0, 0]);
};

/**
 * Turn `d` towards `ref` so the angle between them is at most `max` (radians), in the plane they share.
 * @param {Vec3} d unit
 * @param {Vec3} ref unit
 * @param {number} max
 * @returns {Vec3}
 */
export function coneLimit(d, ref, max) {
  const c = Math.max(-1, Math.min(1, dot(d, ref)));
  const a = Math.acos(c);
  if (a <= max) return d;
  // The part of d perpendicular to ref, then rebuilt at the limit angle.
  let perp = sub(d, scale(ref, c));
  if (len(perp) < 1e-9) perp = cross(ref, Math.abs(ref[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  perp = unit(perp);
  return add(scale(ref, Math.cos(max)), scale(perp, Math.sin(max)));
}

/**
 * Bend a chain so its first joint reaches towards `goal`, its last joint fixed: joint 0 is the free end (a nose), joint
 * n the base (the shoulders). A distributed bend: each pass walks from the base to the tip, and each joint turns
 * everything ahead of it towards the goal by its share of the angle still needed (the base a small share, the tip the
 * rest), capped so no joint turns more than `maxBend` from the pose it was given. Every step is continuous in the goal,
 * so a goal that moves smoothly gives a chain that moves smoothly (no flips between solutions, unlike FABRIK with cone
 * limits), and the pose it starts from is locomotion's, rebuilt from the rest pose each frame, so it is path independent.
 * Lengths are kept exactly (joints only turn about one another).
 * @param {Vec3[]} joints current positions, n + 1 of them (not changed)
 * @param {Vec3} goal
 * @param {{ maxBend?: number, iterations?: number, axis?: Vec3 }} [opts] `maxBend` per joint (radians), `iterations`
 *   passes, `axis` the axis to bend about when the goal lies nearly opposite the tip (the body's side axis, so a neck
 *   reaching straight down past itself bends forward rather than any way at random)
 * @returns {Vec3[]} the solved joints
 */
export function bendChain(joints, goal, opts = {}) {
  return bendChainTurns(joints, goal, opts).joints;
}

/**
 * `bendChain`, with each bone's total turn as well (bone k from joint k to k + 1): the composition of the turns applied
 * at every joint behind it, in order. Rebuilding bone rotations from these, not from the bones' old and new directions,
 * keeps them continuous even when a bone turns through half a circle (where the shortest turn between directions flips).
 * @param {Vec3[]} joints
 * @param {Vec3} goal
 * @param {{ maxBend?: number, iterations?: number, axis?: Vec3 }} [opts]
 * @returns {{ joints: Vec3[], turns: QuatT[] }}
 */
export function bendChainTurns(joints, goal, opts = {}) {
  const n = joints.length - 1;
  /** @type {QuatT[]} */
  const turns = Array.from({ length: n }, () => /** @type {QuatT} */ ([0, 0, 0, 1]));
  const maxBend = opts.maxBend ?? 0.55;
  const passes = opts.iterations ?? 4;
  /** @type {Vec3[]} */
  const J = joints.map((p) => /** @type {Vec3} */ ([...p]));
  /** How far each joint has turned so far (radians). */
  const turned = new Float64Array(n + 1);
  for (let it = 0; it < passes; it++) {
    for (let k = n; k >= 1; k--) {
      const pivot = J[k];
      const toTip = sub(J[0], pivot);
      const toGoal = sub(goal, pivot);
      if (len(toTip) < 1e-12 || len(toGoal) < 1e-12) continue;
      const a = unit(toTip);
      const b = unit(toGoal);
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
      if (ang < 1e-9) continue;
      // The base joints take a small share, the tip all that is left; a joint near its cap takes less.
      // A goal near the pivot gives no sure direction (it would flip the chain): such a joint lets go.
      const near = Math.max(0, Math.min(1, (len(toGoal) / len(toTip) - 0.35) / 0.4));
      const share = (1 / k) * near * near * (3 - 2 * near);
      const room = Math.max(0, maxBend - turned[k]);
      const take = Math.min(ang * share, room);
      if (take < 1e-9) continue;
      let axis = cross(a, b);
      const al = len(axis);
      // Nearly opposite, the shortest turn's axis is ill-defined and would jump between frames: lean on the preferred one.
      const flat = opts.axis ? Math.max(0, Math.min(1, (ang - 2.0) / 0.8)) : 0;
      if (flat > 0 && opts.axis) {
        let pref = opts.axis;
        if (dot(cross(pref, a), b) < 0) pref = scale(pref, -1);
        const fa = al > 1e-12 ? scale(axis, 1 / al) : pref;
        const t = flat * flat * (3 - 2 * flat);
        axis = add(scale(fa, 1 - t), scale(pref, t));
      } else if (al < 1e-12) continue;
      const nl = len(axis);
      if (nl < 1e-12) continue;
      axis = scale(axis, 1 / nl);
      const q = /** @type {QuatT} */ ([axis[0] * Math.sin(take / 2), axis[1] * Math.sin(take / 2), axis[2] * Math.sin(take / 2), Math.cos(take / 2)]);
      turned[k] += take;
      for (let j = 0; j < k; j++) {
        J[j] = add(pivot, qrot(q, sub(J[j], pivot)));
        turns[j] = qmul(q, turns[j]);
      }
    }
  }
  return { joints: J, turns };
}

/** The chain solver used by the rig; kept under its old name too. */
export const fabrik = bendChain;

/**
 * Write a solved chain back into a pose: chain bone k runs from joint k to joint k + 1 (head first, as the spine's
 * bones do), and is turned by the least rotation from its old direction to its new one. Every other bone whose parent
 * moved is carried rigidly with its parent, keeping its own local turn (a jaw's opening, an eye's look), in index order.
 * @param {{ P: Vec3[], Q: Quat[] }} pose world positions and rotations, changed in place
 * @param {number[]} parent each bone's parent (-1 for the root)
 * @param {number[]} chain bone ids, head first; chain[k] has its head at joint k
 * @param {Vec3[]} oldJ the joints before solving (n + 1)
 * @param {Vec3[]} newJ the joints after
 * @param {Set<number>} [fixed] bones never moved (the trunk behind the chain)
 * @param {Map<number, Quat>} [set] chain bones whose new rotation is given outright (a head turned by the look), not
 *   found from their joints
 */
export function reposeChain(pose, parent, chain, oldJ, newJ, fixed, set) {
  const { P, Q } = pose;
  const n = P.length;
  const oldP = P.map((p) => /** @type {Vec3} */ ([...p]));
  const oldQ = Q.map((q) => /** @type {Quat} */ ([...q]));
  const moved = new Uint8Array(n);
  chain.forEach((b, k) => {
    const turn = qfromTo(unit(sub(oldJ[k + 1], oldJ[k])), unit(sub(newJ[k + 1], newJ[k])));
    Q[b] = set && set.has(b) ? /** @type {Quat} */ (set.get(b)) : qmul(turn, oldQ[b]);
    P[b] = [...newJ[k]];
    moved[b] = 1;
  });
  const inChain = new Set(chain);
  // Bones are listed parents first in an anatomy, but walk until nothing changes to be safe.
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      const p = parent[i];
      if (p < 0 || moved[i] || !moved[p] || inChain.has(i) || (fixed && fixed.has(i))) continue;
      const rq = qmul(qconj(oldQ[p]), oldQ[i]);
      const rp = qrot(qconj(oldQ[p]), sub(oldP[i], oldP[p]));
      Q[i] = qmul(Q[p], rq);
      P[i] = add(P[p], qrot(Q[p], rp));
      moved[i] = 1;
      changed = true;
    }
    if (!changed) break;
  }
}
