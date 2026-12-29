// @ts-check
// Keyed curves: the authored shapes of motion (a foot's lift through its swing, its reach forward, the
// roll of its sole), written as keys the way an animator sets them in a curve editor, played back as a
// smooth cubic through the keys. Shapes may overshoot their ends between keys (a foot reaching a little
// past where it lands), which a monotone curve would forbid.
//
// Render-side, pure.

/**
 * A curve through keys `[t, v]` (t rising), a cubic Hermite with Catmull-Rom tangents (one-sided at the
 * ends), held flat outside the keys.
 * @param {[number, number][]} keys
 * @returns {(t: number) => number}
 */
export function keyed(keys) {
  const n = keys.length;
  const t = keys.map((k) => k[0]);
  const v = keys.map((k) => k[1]);
  /** Tangents, dv/dt. */
  const m = keys.map((_, i) => {
    if (n < 2) return 0;
    if (i === 0) return (v[1] - v[0]) / (t[1] - t[0]);
    if (i === n - 1) return (v[n - 1] - v[n - 2]) / (t[n - 1] - t[n - 2]);
    return (v[i + 1] - v[i - 1]) / (t[i + 1] - t[i - 1]);
  });
  return (x) => {
    if (n === 1 || x <= t[0]) return v[0];
    if (x >= t[n - 1]) return v[n - 1];
    let i = 0;
    while (i + 2 < n && x > t[i + 1]) i++;
    const h = t[i + 1] - t[i];
    const s = (x - t[i]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * v[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}

/**
 * A curve that repeats every 1 of t (a stroke, a wing beat): keys `[t, v]` with t rising in [0, 1), a cubic Hermite with
 * Catmull-Rom tangents that run on across the join, so the cycle has no seam.
 * @param {[number, number][]} keys
 * @returns {(t: number) => number}
 */
export function looped(keys) {
  const n = keys.length;
  if (n === 1) return () => keys[0][1];
  // Two keys either side of the cycle are enough for every span inside it to have its neighbours.
  const at = (/** @type {number} */ i) => {
    const w = Math.floor(i / n);
    const k = keys[i - w * n];
    return /** @type {[number, number]} */ ([k[0] + w, k[1]]);
  };
  const f = keyed(Array.from({ length: n + 4 }, (_, i) => at(i - 2)));
  return (t) => f(t - Math.floor(t));
}

/** @param {number} e0 @param {number} e1 @param {number} x */
export function smoothstep(e0, e1, x) {
  const s = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return s * s * (3 - 2 * s);
}
