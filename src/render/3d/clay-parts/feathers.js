// @ts-check
// Feathers, drawn by code: each one simple solid leaf with a quill, as Spore's are. A fan of them (a plume, a wing) folds by
// giving each the share of one bone's turn that it is across the fan.

import { add, cross, dot, lerp, smooth, surface, sweep, unit } from "./clay.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * A feather from a root: long, broad, round-ended. @param {Clay} m
 * @param {V3} root @param {V3} dir the way it runs @param {V3} face the way its flat upper side looks
 * @param {{ long: number, wide: number, bow?: number, thick?: number, tip?: number, coat?: import("./clay.js").Coat, quill?: boolean }} o `bow` how far it droops away from its face by the end; `tip` how blunt: 0.3 pointed, 1 square
 * @param {number | ((p: V3) => [number, number])} bone @param {(t: number) => number} [share] along it
 */
export function feather(m, root, dir, face, { long, wide, bow = 0.12, thick = 0.02, tip = 0.62, coat, quill = true }, bone = 0, share = () => 1) {
  const d = unit(dir);
  const n = unit(add(face, d, -dot(face, d)));
  const side = cross(n, d);
  const at = (/** @type {number} */ t) => add(add(root, d, long * t), n, -bow * long * t * t);
  // Narrow at the quill, broadest past the middle, rounded off.
  const w = (/** @type {number} */ t) => wide * lerp(0.22, 1, smooth(0, 0.45, t)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.62) / 0.38) ** (1.4 + 1.6 * tip)));
  m.add(
    surface(quill ? m.n(13, 6) : m.n(8, 4), quill ? m.n(10, 5) : m.n(8, 5), (s, t) => {
      const g = t * 2 * Math.PI;
      const u = Math.sign(Math.cos(g)) * Math.abs(Math.cos(g)) ** 0.8;
      // Its two vanes slope down from the quill.
      return add(add(at(s), side, w(s) * u), n, thick * Math.sin(g) * (0.6 + 0.4 * w(s) / wide) - 0.16 * w(s) * u * u);
    }, { first: true, last: true, spread: (u) => 1 - (1 - u) ** 1.7 }),
    coat ?? { a: "skin", b: "soft", mix: (s) => 0.85 * smooth(0.25, 0.9, s) },
    bone, (s) => share(s),
  );
  if (quill && m.fine > 0.4) m.add(sweep((t) => add(at(t * 0.86), n, thick * 0.75), (t) => lerp(0.017, 0.006, t) * (wide / 0.1) ** 0.5, { steps: m.n(7, 4), round: 6, side: n, cap: 1 }), "ray", bone, (s) => share(s * 0.86));
}
