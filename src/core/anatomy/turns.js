// @ts-check
// A part's turn from the way it is set down (layout 10, `A.turn`): the player's, from the editor's ring and ball. A rotation
// vector in the part's own frame at rest (x out of the skin, or ahead along a foot; y its left; z its up), written for the
// left part of a pair; the right one takes it mirrored. Pure.

import * as V from "./vec3.js";

/** @typedef {import("./vec3.js").Vec3} Vec3 */
/** @typedef {{ x: Vec3, y: Vec3, z: Vec3 }} Frame a right-handed frame, unit axes */

/**
 * A right-handed frame looking along `x`, its up as near `up` as it can be.
 * @param {Vec3} x unit
 * @param {Vec3} [up]
 * @returns {Frame}
 */
export function frameAlong(x, up = [0, 0, 1]) {
  const z = V.perpendicular(x, up);
  return { x, y: V.cross(z, x), z };
}

/**
 * A frame turned by a part's turn.
 * @param {Frame} f
 * @param {ArrayLike<number> | null} turn
 * @param {boolean} [mirrored] the right part of a pair
 * @returns {Frame}
 */
export function turnFrame(f, turn, mirrored = false) {
  if (!turn) return f;
  const angle = Math.hypot(turn[0], turn[1], turn[2]);
  if (angle < 1e-6) return f;
  const m = mirrored ? -1 : 1;
  // Mirrored across the body's side, a turn keeps its part about the side axis and reverses the others.
  const axis = V.normalize(V.add(V.scale(f.x, (m * turn[0]) / angle), V.add(V.scale(f.y, turn[1] / angle), V.scale(f.z, (m * turn[2]) / angle))));
  return { x: V.rotate(f.x, axis, angle), y: V.rotate(f.y, axis, angle), z: V.rotate(f.z, axis, angle) };
}

/** @typedef {[number, number, number, number]} Quat x, y, z, w */

/** @param {ArrayLike<number> | null} v a rotation vector @returns {Quat} */
export function quatOf(v) {
  const a = v ? Math.hypot(v[0], v[1], v[2]) : 0;
  if (!v || a < 1e-9) return [0, 0, 0, 1];
  const s = Math.sin(a / 2) / a;
  return [v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)];
}

/**
 * A turn followed by a further one about an axis of the space the first was made in: how a drag of the ring or the ball adds
 * to the turn a part has. The result is the shortest way round (at most half a turn).
 * @param {ArrayLike<number> | null} turn
 * @param {Vec3} axis unit, in the part's frame at rest
 * @param {number} angle radians
 * @returns {Vec3}
 */
export function turnBy(turn, axis, angle) {
  const p = quatOf([axis[0] * angle, axis[1] * angle, axis[2] * angle]);
  const q = quatOf(turn);
  // p q: q first, then p.
  let r = /** @type {Quat} */ ([
    p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1],
    p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0],
    p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3],
    p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2],
  ]);
  if (r[3] < 0) r = /** @type {Quat} */ (r.map((c) => -c));
  const s = Math.hypot(r[0], r[1], r[2]);
  if (s < 1e-9) return [0, 0, 0];
  const a = (2 * Math.atan2(s, r[3])) / s;
  return [r[0] * a, r[1] * a, r[2] * a];
}

/**
 * A turn that points the part's own ahead (`x`) along a direction and keeps the roll it has: the least turn there from
 * where it points now.
 * @param {ArrayLike<number> | null} turn
 * @param {Vec3} want unit, in the part's frame at rest
 * @returns {Vec3}
 */
export function aimTurn(turn, want) {
  const now = turnFrame({ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, turn).x;
  const axis = V.cross(now, want);
  const s = V.length(axis);
  const angle = Math.atan2(s, V.dot(now, want));
  if (s < 1e-9) return angle < 1 ? (turn ? [turn[0], turn[1], turn[2]] : [0, 0, 0]) : turnBy(turn, V.perpendicular(now, [0, 0, 1]), Math.PI);
  return turnBy(turn, V.scale(axis, 1 / s), angle);
}
