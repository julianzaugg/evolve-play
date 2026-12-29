// @ts-check
// What a swimmer does to the water round it (the user, 2026-12-28, after Spore: food and debris move in the water and are
// moved by whoever swims by). At a cell's size water is thick: a body drags the water near it along with it, less the further
// off, as the flow round a sphere at low Reynolds number (Stokes) runs, and what drifts there goes too and glides on a
// moment. A swimmer does not push away from its own mouth what it could eat: the current it feeds by draws that in, so
// straight ahead of it the water parts for food. Pure and allocation-free.

/** How far from its middle a swimmer moves the water, in its own radii; the drag fades to nothing there. */
export const STIR_REACH = 3;
/** The share of the water's motion that what drifts in it takes up, and how fast (per second). */
export const STIR_SHARE = 0.5;
export const STIR_GRIP = 5;
/** Seconds stirred water, and what drifts in it, takes to come to rest. */
export const STIR_SETTLE = 0.9;
/** A swimmer slower than this (world units a second) stirs nothing worth working out. */
export const STIR_FROM = 3;

/**
 * The water's velocity at an offset from a swimmer.
 * @param {number} dx from the swimmer's middle
 * @param {number} dy
 * @param {number} r its radius
 * @param {number} vx its velocity through the water
 * @param {number} vy
 * @param {boolean} food whether what drifts there is food it would take: spared the push straight ahead
 * @param {Float64Array | number[]} out [vx, vy]
 */
export function stirred(dx, dy, r, vx, vy, food, out) {
  const d = Math.hypot(dx, dy);
  const reach = r * STIR_REACH;
  out[0] = 0;
  out[1] = 0;
  if (d >= reach || r <= 0) return;
  // Inside the body, as at its skin.
  const q = Math.min(1, r / Math.max(d, 1e-6));
  const nx = d > 1e-6 ? dx / d : 0;
  const ny = d > 1e-6 ? dy / d : 0;
  const along = vx * nx + vy * ny;
  const near = 0.75 * q;
  const close = 0.25 * q * q * q;
  // The pool ends the flow sooner than open water would.
  const edge = 1 - Math.max(0, (d - r) / (reach - r));
  let k = edge * edge * (3 - 2 * edge);
  if (food) {
    const speed = Math.hypot(vx, vy);
    const ahead = speed > 0 ? along / speed : 0;
    k *= 1 - Math.max(0, Math.min(1, (ahead - 0.1) / 0.5));
  }
  out[0] = k * (near * (vx + along * nx) + close * (vx - 3 * along * nx));
  out[1] = k * (near * (vy + along * ny) + close * (vy - 3 * along * ny));
}
