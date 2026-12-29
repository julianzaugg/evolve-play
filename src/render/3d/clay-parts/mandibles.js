// @ts-check
// Insects' jaws, drawn by code: one face of cheeks, lip and palps, and three pairs of mandibles that swing on it. Each
// faces along x with z up, as the mouth rigblocks do.

import { add, bump, clamp, dial, egg, lerp, melted, relief, smooth, sweep, through } from "./clay.js";
import { spike } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** The face they sit in: two cheeks that hold the hinges, a chin, and the upper lip, a small lobed shield. @param {Clay} m @param {number} [cheek] how big the cheeks, for the muscle the jaws want */
function face(m, cheek = 1) {
  const r = 0.2 * cheek;
  m.add(
    melted([
      { from: [-0.12, 0, 0], r: [0.24, 0.44 * cheek ** 0.5, 0.33 * cheek ** 0.5] },
      { from: [0.02, 0.33, 0.02], r: [r, r, r], melt: 0.12 },
      { from: [0.02, -0.33, 0.02], r: [r, r, r], melt: 0.12 },
      { from: [0.02, 0, -0.2], r: [0.17, 0.2, 0.13], melt: 0.1 },
    ], m.n(40, 20)),
    { a: "skin", b: "soft", mix: (_s, _t, p) => 0.7 * smooth(0, 0.2, p[0]) },
  );
  m.add(relief(egg([0.08, 0, 0.13], [0.15, 0.23, 0.15], m.n(16, 8), m.n(26, 10)), (p) => -0.022 * bump(p[1], 0, 0.02) - 0.02 * bump(p[2], 0.09, 0.018)), { a: "plate", b: "plateDark", mix: (_s, _t, p) => 0.8 * bump(p[2], 0.09, 0.03) + 0.7 * bump(p[1], 0, 0.02) });
}

/** Two pairs of palps under the chin: beads on a string. @param {Clay} m */
function palps(m) {
  for (const [y, long] of /** @type {const} */ ([[0.25, 0.42], [0.1, 0.27]])) {
    for (const side of [1, -1]) {
      const c = through([[0.05, side * y, -0.2], [0.05 + 0.5 * long, side * (y + 0.32 * long), -0.26 - 0.16 * long], [0.05 + 0.92 * long, side * (y + 0.2 * long), -0.3 - 0.62 * long]]);
      m.add(sweep(c, (t) => lerp(0.058, 0.034, t) * (0.7 + 0.42 * Math.abs(Math.sin(Math.PI * t * 3)) ** 0.5), { steps: m.n(24, 9), round: m.n(12, 6), cap: 3 }), { a: "soft", b: "hornDark", mix: (s) => 0.7 * bump(Math.abs(Math.sin(Math.PI * s * 3)), 0, 0.4) + 0.5 * smooth(0.75, 1, s) });
    }
  }
}

/** The two hinges the jaws swing on. @param {Clay} m @param {number} angle @returns {[number, number]} left, right */
const hinges = (m, angle) => /** @type {[number, number]} */ ([1, -1].map((side) => m.bone({ name: side > 0 ? "mandible.L" : "mandible.R", pivot: [0, side * 0.33, 0.02], axis: [0, 0, 1], angle: side * angle, port: "open" })));

/** Pale along the blade, dark at the root and the tip. @type {import("./clay.js").Coat} */
const JAW = { a: "hornDark", b: "horn", mix: (s) => 0.85 * smooth(0.05, 0.55, s) * smooth(1.15, 0.7, s) };

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const MANDIBLES = {
  mandibles(m, a, b) {
    const l = dial(a, 0.62, 0.95, 1.4);
    const hook = dial(b, 0.35, 0.8, 1.2);
    face(m);
    const teeth = 4;
    const out = 0.38;
    const curve = through([[-0.02, 0.33, 0.02], [0.3 * l, 0.33 + out * 0.42, 0.03], [0.68 * l, 0.36 + out * 0.2 - 0.12 * hook, 0.04], [0.94 * l, 0.36 - 0.36 * hook, 0.03], [1.02 * l, 0.31 - 0.43 * hook, 0.02]]);
    m.pair(sweep(curve, (t, g) => {
      // Angle 0 faces outwards; the teeth are on the inner edge.
      const inner = smooth(-0.35, -0.95, Math.cos(g));
      const tooth = Math.abs(Math.sin(Math.PI * clamp((t - 0.3) / 0.5) * teeth)) ** 1.3 * smooth(0.28, 0.36, t) * smooth(0.84, 0.76, t);
      return (0.145 * (1 - t) ** 0.55 + 0.03) * (1 + inner * (0.12 + 0.6 * tooth) + 0.12 * bump(t, 0.03, 0.05));
    }, { steps: m.n(52, 18), round: m.n(20, 8), side: [0, 1, 0], flat: (t) => lerp(0.95, 0.72, t) }), JAW, hinges(m, 0.62));
    palps(m);
  },

  // A stag beetle's: twice as long, slim and antlered, out and then in, one great tooth half way and a forked tip.
  stagMandibles(m, a, b) {
    const l = dial(a, 1.05, 1.5, 2.1);
    const bow = dial(b, 0.12, 0.3, 0.5);
    face(m);
    const bones = hinges(m, 0.42);
    const curve = through([[-0.02, 0.32, 0.02], [0.22 * l, 0.36 + bow * 0.62, 0.05], [0.52 * l, 0.37 + bow, 0.12], [0.8 * l, 0.3 + bow * 0.62, 0.17], [0.97 * l, 0.17 + bow * 0.16, 0.16]]);
    const thick = (/** @type {number} */ t) => 0.115 * (1 - t) ** 0.45 + 0.036 - 0.02 * bump(t, 0.3, 0.12);
    m.pair(sweep(curve, (t) => thick(t) * (1 + 0.12 * bump(t, 0.03, 0.05)), { steps: m.n(40, 16), round: m.n(16, 8), side: [0, 1, 0], flat: () => 0.8 }), JAW, bones);
    /** A tine off the inner edge. @param {number} u @param {number} long @param {V3} dir */
    const tine = (u, long, dir) => {
      const root = add(curve(u), [0, 1, 0], -0.3 * thick(u));
      m.pair(spike(m, root, dir, [1, 0, 0.1], { long, thick: thick(u) * 0.82, curl: 0.22, flat: 0.85, blunt: 0.12, steps: 9, round: 11 }), { a: "horn", b: "hornDark", mix: (s) => 0.15 + 0.6 * smooth(0.5, 1, s) }, bones);
    };
    tine(0.52, 0.17 + 0.13 * l, [0.25, -1, 0]);
    tine(0.72, 0.085 * l, [0.2, -1, 0]);
    // The fork: one point on ahead, one turned in.
    tine(0.93, 0.13 * l, [1, 0.5, 0.05]);
    palps(m);
  },

  // A leafcutter's: half as long, very thick, all but a triangle, with a row of blunt teeth along the inner edge.
  crushMandibles(m, a, b) {
    const l = dial(a, 0.42, 0.56, 0.78);
    const fat = dial(b, 0.75, 1, 1.32);
    face(m, 1.18);
    const bones = hinges(m, 0.5);
    const teeth = 4;
    // Seen from above: straight up the outside, then across to a row of teeth that meet in the middle.
    const curve = through([[-0.04, 0.37, 0.0], [0.4 * l, 0.42, 0.01], [0.82 * l, 0.31, 0.02], [1.04 * l, 0.15, 0.0]]);
    m.pair(
      sweep(curve, (t, g) => {
        const inner = smooth(-0.1, -0.95, Math.cos(g));
        const tooth = Math.abs(Math.sin(Math.PI * clamp((t - 0.28) / 0.72) * teeth)) ** 0.8 * smooth(0.26, 0.34, t);
        return fat * (0.165 * (1 - t ** 2.4) + 0.045) * (1 + inner * (0.5 * smooth(0.12, 0.5, t) * smooth(1.1, 0.75, t) + 0.42 * tooth));
      }, { steps: m.n(48, 18), round: m.n(24, 10), side: [0, 1, 0], flat: (t) => lerp(0.85, 0.5, smooth(0, 0.6, t)), cap: 4 }),
      { a: "hornDark", b: "horn", mix: (s, t) => 0.8 * smooth(0.02, 0.4, s) * (1 - 0.7 * bump(t, 0.5, 0.12) * smooth(0.3, 0.4, s)) },
      bones,
    );
    palps(m);
  },
};
