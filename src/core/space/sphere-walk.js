// @ts-check
// Moving about on a sphere of unit directions: tangents, steps along great circles and distances. Vectors are
// plain arrays written in place, so a tick can use them without making any.

/** @typedef {number[] | Float32Array | Float64Array} Vec */

/** @param {Vec} a @param {Vec} b */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Scale a vector to unit length in place. @template {Vec} T @param {T} a @returns {T} */
export function unit(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  a[0] /= l;
  a[1] /= l;
  a[2] /= l;
  return a;
}

/** Angle between two unit directions, radians. @param {Vec} a @param {Vec} b */
export const angleBetween = (a, b) => {
  const c = dot(a, b);
  // Near zero the arc cosine loses its precision; the chord does not.
  return c > 0.99 ? 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2)) : Math.acos(Math.max(-1, c));
};

/**
 * Make `t` a unit tangent at `at`, in place (any tangent when it has no part along the surface).
 * @template {Vec} T
 * @param {T} t
 * @param {Vec} at
 * @returns {T}
 */
export function tangentAt(t, at) {
  const d = dot(t, at);
  t[0] -= at[0] * d;
  t[1] -= at[1] * d;
  t[2] -= at[2] * d;
  if (Math.hypot(t[0], t[1], t[2]) < 1e-9) {
    const x = Math.abs(at[0]) < 0.8 ? 1 : 0;
    const k = x ? at[0] : at[1];
    t[0] = x - at[0] * k;
    t[1] = 1 - x - at[1] * k;
    t[2] = -at[2] * k;
  }
  return unit(t);
}

/**
 * Step along a unit tangent by an angle, carrying the tangent along the great circle, both in place.
 * @param {Vec} at
 * @param {Vec} t
 * @param {number} angle radians
 */
export function stepAlong(at, t, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let k = 0; k < 3; k++) {
    const p = at[k];
    at[k] = p * c + t[k] * s;
    t[k] = t[k] * c - p * s;
  }
  unit(at);
  tangentAt(t, at);
}

/**
 * The unit tangent at `at` towards `to`, into `out`.
 * @template {Vec} T
 * @param {T} out
 * @param {Vec} at
 * @param {Vec} to
 */
export function towards(out, at, to) {
  out[0] = to[0] - at[0];
  out[1] = to[1] - at[1];
  out[2] = to[2] - at[2];
  return tangentAt(out, at);
}

/**
 * A direction beside `at`: `ahead` radians along `t` and `right` radians across it.
 * @param {Vec} at
 * @param {Vec} t unit tangent
 * @param {number} ahead
 * @param {number} right
 * @returns {number[]}
 */
export function beside(at, t, ahead, right) {
  const rx = t[1] * at[2] - t[2] * at[1];
  const ry = t[2] * at[0] - t[0] * at[2];
  const rz = t[0] * at[1] - t[1] * at[0];
  return unit([at[0] + t[0] * ahead + rx * right, at[1] + t[1] * ahead + ry * right, at[2] + t[2] * ahead + rz * right]);
}
