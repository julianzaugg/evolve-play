// @ts-check
// Turns (unit quaternions, [x, y, z, w]) and small vectors as plain arrays, for things put together out of
// pieces. Pure.

/** @typedef {[number, number, number]} Vec3 */
/** @typedef {[number, number, number, number]} Quat */

/** @type {Quat} */
export const NO_TURN = [0, 0, 0, 1];

/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @returns {Vec3} */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @returns {Vec3} */
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** @param {ArrayLike<number>} a @param {number} s @returns {Vec3} */
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @returns {Vec3} */
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** @param {ArrayLike<number>} a */
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
/** @param {ArrayLike<number>} a @returns {Vec3} */
export const unit = (a) => scale(a, 1 / (length(a) || 1));

/** b, then a. @param {ArrayLike<number>} a @param {ArrayLike<number>} b @returns {Quat} */
export function mul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** @param {ArrayLike<number>} q @returns {Quat} */
export const undo = (q) => [-q[0], -q[1], -q[2], q[3]];

/** @param {ArrayLike<number>} q @returns {Quat} */
export function normalise(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/** @param {ArrayLike<number>} axis unit @param {number} angle @returns {Quat} */
export function about(axis, angle) {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

/** A vector turned. @param {ArrayLike<number>} q @param {ArrayLike<number>} v @returns {Vec3} */
export function turned(q, v) {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]);
  const ty = 2 * (q[2] * v[0] - q[0] * v[2]);
  const tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [v[0] + q[3] * tx + q[1] * tz - q[2] * ty, v[1] + q[3] * ty + q[2] * tx - q[0] * tz, v[2] + q[3] * tz + q[0] * ty - q[1] * tx];
}

/**
 * The turn whose x, y and z axes are these (unit, square to each other, right-handed).
 * @param {ArrayLike<number>} x @param {ArrayLike<number>} y @param {ArrayLike<number>} z
 * @returns {Quat}
 */
export function fromAxes(x, y, z) {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    return normalise([(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s]);
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return normalise([0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]);
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return normalise([(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s]);
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return normalise([(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s]);
}

/**
 * The turn that points x along one way and y as near as it can to another.
 * @param {ArrayLike<number>} ahead @param {ArrayLike<number>} up
 * @returns {Quat}
 */
export function facing(ahead, up) {
  const x = unit(ahead);
  let y = sub(up, scale(x, dot(up, x)));
  // Pointing straight along "up": any side will do, so take the one that keeps z to the right.
  if (length(y) < 1e-4) y = sub([-1, 0, 0], scale(x, -x[0]));
  if (length(y) < 1e-4) y = [0, 1, 0];
  y = unit(y);
  return fromAxes(x, y, cross(x, y));
}
