// @ts-check
// Display flesh, drawn by code: a rooster's comb and a turkey's wattle. Each stands on the skin, x out of it and z ahead,
// and wobbles by its own port.

import { bump, clamp, dial, egg, lerp, relief, smooth, sweep, through, web } from "./clay.js";
import { chain } from "./clay-chain.js";
import { cuff } from "./horns.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const DISPLAY = {
  // One soft upright ridge in rounded points, the middle one tallest, thick at the root.
  comb(m, a, b) {
    const high = dial(a, 0.32, 0.55, 0.85);
    const points = Math.round(dial(b, 3, 5, 8));
    const base = 0.42;
    const make = (/** @type {number} */ k) =>
      web(m.n(points * 12, points * 5), m.n(15, 7), (u, v, h) => {
        const q = u * points;
        const tooth = Math.abs(Math.sin(Math.PI * q)) ** 0.62;
        const tall = high * (0.5 + 0.5 * Math.sin(Math.PI * clamp(0.12 + 0.76 * u)) ** 1.2);
        // The points lean back, more towards the rear, and part a little from side to side.
        const l = tall * lerp(0.44, 1, tooth);
        const z = lerp(base, -base, u);
        const r = v * (l + 0.12);
        const lean = lerp(0.05, 0.62, u);
        const thick = lerp(0.12, 0.036, smooth(0, 0.7, v)) + 0.028 * tooth * smooth(0.4, 0.8, v);
        return [-0.12 + r * Math.cos(lean * v), h * thick + (0.035 * Math.sin(q * 2.1) + k * 0.2 * high * Math.sin(u * 5 + 0.7)) * v ** 1.6, z - r * Math.sin(lean * v)];
      });
    m.morph("flick", make, { a: "gum", b: "soft", mix: (v) => 0.32 * smooth(0.5, 1, v) });
  },

  // Two long soft drops side by side from one short base; on a chin or a throat x is down.
  wattle(m, a, b) {
    const long = dial(a, 0.42, 0.7, 1.1);
    const fat = dial(b, 0.75, 1, 1.32);
    cuff(m, 0.15, 0.13, 0.07);
    m.add(egg([0.02, 0, 0], [0.11, 0.17, 0.13], m.n(9, 5), m.n(16, 8)), "gum");
    for (const side of [1, -1]) {
      const l = long * (side > 0 ? 1 : 0.93);
      const curve = through([[-0.02, side * 0.05, 0], [0.32 * l, side * 0.085, 0.015], [0.72 * l, side * 0.105, 0.0], [l, side * 0.11, -0.04]]);
      const bend = chain(m, curve, { port: "flick", turn: (u) => 0.35 + 0.8 * u, axis: [0, 1, 0.35 * side], joints: 5, name: `lobe${side > 0 ? "L" : "R"}` });
      const r = (/** @type {number} */ t) => fat * (0.052 + 0.092 * smooth(0.15, 0.78, t) * (1 - 0.35 * smooth(0.85, 1, t)));
      const s = relief(sweep(curve, r, { steps: m.n(26, 12), round: m.n(16, 8), side: [0, 0, 1], flat: () => 0.72, cap: 6 }), (_p, t) => -0.008 * bump(Math.abs(Math.sin(t * 22)), 0, 0.35) * smooth(0.75, 0.4, t));
      let i = 0;
      m.add(s, { a: "gum", b: "soft", mix: (t) => 0.3 * smooth(0.5, 1, t) }, () => bend(s.at[2 * i++]));
    }
  },
};
