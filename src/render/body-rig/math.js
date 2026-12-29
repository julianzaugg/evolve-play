// @ts-check
// Quaternion and vector helpers for the body rig, on plain [x, y, z] and [x, y, z, w] arrays. The rig is
// render-side but dimension-agnostic and free of three, so it can be tested headlessly and reused by any
// backend. Allocation is not a concern here (about forty bones a frame).

/** @typedef {[number, number, number]} Vec3 */
/** @typedef {[number, number, number, number]} Quat */

/** @type {() => Quat} */
export const qIdentity = () => [0, 0, 0, 1];

/** @param {Quat} a @param {Quat} b @returns {Quat} a * b (b first, then a) */
export function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** @param {Quat} q @returns {Quat} */
export const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];

/** @param {Quat} q @returns {Quat} */
export function qnorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/** Rotate a vector by a unit quaternion. @param {Quat} q @param {Vec3} v @returns {Vec3} */
export function qrot(q, v) {
  const [x, y, z, w] = q;
  // t = 2 * cross(q.xyz, v); v' = v + w * t + cross(q.xyz, t)
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** @param {Vec3} axis unit @param {number} angle @returns {Quat} */
export function qaxis(axis, angle) {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

/** @param {number} angle @returns {Quat} about +z (a turn to the left seen from above) */
export const qyaw = (angle) => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];
/** @param {number} angle @returns {Quat} about +y (positive pitches +x down) */
export const qpitch = (angle) => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
/** @param {number} angle @returns {Quat} about +x */
export const qroll = (angle) => [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];

/**
 * The shortest rotation taking unit `a` to unit `b`.
 * @param {Vec3} a
 * @param {Vec3} b
 * @returns {Quat}
 */
export function qfromTo(a, b) {
  const d = dot(a, b);
  if (d < -0.999999) {
    // Opposite: any perpendicular axis.
    const p = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    return qaxis(norm(p), Math.PI);
  }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}

/**
 * The rotation whose columns are the basis vectors x, y, z (a right-handed frame).
 * @param {Vec3} x
 * @param {Vec3} y
 * @param {Vec3} z
 * @returns {Quat}
 */
export function qfromBasis(x, y, z) {
  const m00 = x[0], m10 = x[1], m20 = x[2];
  const m01 = y[0], m11 = y[1], m21 = y[2];
  const m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return qnorm([(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return qnorm([s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return qnorm([(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return qnorm([(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]);
}

/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** @param {Vec3} a @param {number} s @returns {Vec3} */
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
/** @param {Vec3} a @param {Vec3} b @param {number} s @returns {Vec3} a + b * s */
export const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
/** @param {Vec3} a @param {Vec3} b */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** @param {Vec3} a */
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
/** @param {Vec3} a @param {Vec3} b */
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** @param {Vec3} a @returns {Vec3} */
export function norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [1, 0, 0];
}
/** @param {Vec3} a @param {Vec3} b @param {number} t @returns {Vec3} */
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** @param {number} a @param {number} b @param {number} t */
export const lerp = (a, b, t) => a + (b - a) * t;
/** @param {number} v @param {number} lo @param {number} hi */
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** @param {number} t */
export const smooth = (t) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};
/** An angle wrapped to [-pi, pi]. @param {number} a */
export const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * A bone's rest rotation: x along the bone (head to tail), z its `up`, y completing the frame. The same
 * frame `CreatureMesh` binds its skeleton in.
 * @param {{ head: Vec3, tail: Vec3, up: Vec3 }} bone
 * @returns {Quat}
 */
export function restQuat(bone) {
  let x = sub(bone.tail, bone.head);
  x = len(x) < 1e-7 ? [1, 0, 0] : norm(x);
  let z = addScaled(bone.up, x, -dot(bone.up, x));
  if (len(z) < 1e-5) z = addScaled([0, 0, 1], x, -x[2]);
  if (len(z) < 1e-5) z = [0, 1, 0];
  z = norm(z);
  const y = norm(cross(z, x));
  return qfromBasis(x, y, z);
}
