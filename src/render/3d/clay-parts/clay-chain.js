// @ts-check
// Long limber parts, drawn by code: a tube along a curve with a chain of bones down it, so it curls, uncoils or sways as
// one smooth bend (a proboscis, a tentacle, a tail, a wattle).

import { clamp, cross, dot, smooth, sub, sweep, unit } from "./clay.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * A chain of bones down a curve, each turned by its share of a port.
 * @param {Clay} m @param {(t: number) => V3} curve by share of its length
 * @param {{ port: string, turn: (u: number) => number, axis?: V3 | ((u: number) => V3), joints?: number, from?: number, parent?: number, name?: string }} o
 *   `turn` how far it bends in all, spread as `turn(u)` for each stretch (added up over the joints); `axis` what it bends about (as it lies at rest); `from` where along it the first joint is
 * @returns {(t: number) => [number, number]} for a place along it, its bone and its share of that bone's turn
 */
export function chain(m, curve, { port, turn, axis = [0, 1, 0], joints = 8, from = 0.04, parent = 0, name = "chain" }) {
  const first = m.bones.length + 1;
  for (let k = 0; k < joints; k++) {
    // In the middle of its stretch, so the bend is even on both sides of it.
    const u = (k + 0.5) / joints;
    m.bone({ name: `${name}.${k}`, pivot: curve(from + (1 - from) * u), axis: unit(typeof axis === "function" ? axis(u) : axis), angle: turn(u) / joints, port, parent: k ? first + k - 1 : parent });
  }
  return (t) => {
    const x = clamp((t - from) / (1 - from)) * joints;
    if (t <= from) return [first, 0];
    const k = Math.min(joints - 1, Math.floor(x));
    return [first + k, smooth(0, 1, x - k)];
  };
}

/** Where along a curve a point is: the nearest of many marks. @param {(t: number) => V3} curve @param {number} [marks] @returns {(p: V3) => number} */
export function nearest(curve, marks = 80) {
  const pts = Array.from({ length: marks + 1 }, (_, i) => curve(i / marks));
  return (p) => {
    let [best, at] = [Infinity, 0];
    for (let i = 0; i < marks; i++) {
      const ab = sub(pts[i + 1], pts[i]);
      const t = clamp(dot(sub(p, pts[i]), ab) / Math.max(1e-12, dot(ab, ab)));
      const d = Math.hypot(p[0] - pts[i][0] - ab[0] * t, p[1] - pts[i][1] - ab[1] * t, p[2] - pts[i][2] - ab[2] * t);
      if (d < best) [best, at] = [d, (i + t) / marks];
    }
    return at;
  };
}

/**
 * A limber tube: `sweep` with its chain.
 * @param {Clay} m @param {(t: number) => V3} curve @param {(t: number, a: number) => number} radius @param {NonNullable<Parameters<typeof sweep>[2]>} shape
 * @param {import("./clay.js").Slot | import("./clay.js").Coat} coat @param {(t: number) => [number, number]} bend from `chain`
 */
export function limberTube(m, curve, radius, shape, coat, bend) {
  const s = sweep(curve, radius, shape);
  let v = 0;
  // The points come in the order they were made, so each is asked for by its own place along.
  m.add(s, coat, () => bend(s.at[2 * v++]));
}

/** A frame along a curve: its place, the way on, and two ways out, carried without twisting from `side`. @param {(t: number) => V3} curve @param {number} t @param {V3} side @returns {{ p: V3, d: V3, u: V3, w: V3 }} */
export function frameAt(curve, t, side) {
  const e = 0.004;
  const d = unit(sub(curve(Math.min(1, t + e)), curve(Math.max(0, t - e))));
  const k = dot(side, d);
  const u = unit([side[0] - d[0] * k, side[1] - d[1] * k, side[2] - d[2] * k]);
  return { p: curve(t), d, u, w: cross(d, u) };
}
