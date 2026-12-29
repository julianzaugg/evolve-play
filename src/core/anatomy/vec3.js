// @ts-check
// Small 3-vector helpers on plain [x, y, z] arrays, for building anatomies (not for per-tick loops).
// Coordinates follow the anatomy layer: x forward, y left, z up.

/** @typedef {[number, number, number]} Vec3 */

/** @param {number} x @param {number} y @param {number} z @returns {Vec3} */
export const v3 = (x, y, z) => [x, y, z];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** @param {Vec3} a @param {number} s @returns {Vec3} */
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
/** @param {Vec3} a @param {Vec3} b @param {number} s a + b * s @returns {Vec3} */
export const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
/** @param {Vec3} a @param {Vec3} b */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** @param {Vec3} a */
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
/** @param {Vec3} a @param {Vec3} b */
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** @param {Vec3} a @param {Vec3} b @param {number} t @returns {Vec3} */
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * @param {Vec3} a
 * @param {Vec3} [fallback] returned when `a` is (nearly) zero
 * @returns {Vec3}
 */
export function normalize(a, fallback = [1, 0, 0]) {
  const l = length(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [...fallback];
}

/**
 * `v` with its component along unit `n` removed.
 * @param {Vec3} v
 * @param {Vec3} n
 * @returns {Vec3}
 */
export const reject = (v, n) => addScaled(v, n, -dot(v, n));

/**
 * Rotate `v` about unit `axis` by `angle` radians (Rodrigues).
 * @param {Vec3} v
 * @param {Vec3} axis
 * @param {number} angle
 * @returns {Vec3}
 */
export function rotate(v, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = cross(axis, v);
  const d = dot(axis, v) * (1 - c);
  return [v[0] * c + k[0] * s + axis[0] * d, v[1] * c + k[1] * s + axis[1] * d, v[2] * c + k[2] * s + axis[2] * d];
}

/**
 * A unit vector perpendicular to unit `a`, as close to `hint` as possible.
 * @param {Vec3} a
 * @param {Vec3} hint
 * @returns {Vec3}
 */
export function perpendicular(a, hint) {
  const p = reject(hint, a);
  if (length(p) > 1e-6) return normalize(p);
  return normalize(reject(Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], a));
}
