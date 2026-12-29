// @ts-check
// Feelers and gills, drawn by code: beaded antennae, soft barbels, and an axolotl's feathery gills. They stand with x out of
// the skin and z ahead, on a chain of bones, so a `flick` runs down them. The clubbed and feathered feelers are in plates.js.

import { add, bump, clamp, dial, egg, lerp, moved, smooth, sweep, through, unit } from "./clay.js";
import { chain, frameAt, limberTube } from "./clay-chain.js";
import { placed } from "./clay-kit.js";
import { cuff } from "./horns.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** Beads on a string: 0 at each joint, 1 at a bead's middle. @param {number} t @param {number} n */
const bead = (t, n) => Math.abs(Math.sin(Math.PI * clamp(t) * n)) ** 0.55;

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const FEELERS = {
  // A cockroach's or a cricket's: a long whip of many small beads.
  threadAntenna(m, a, b) {
    const l = dial(a, 0.8, 1.35, 2.1);
    const arc = dial(b, 0.1, 0.5, 1.0);
    cuff(m, 0.085, 0.085, 0.07);
    const curve = through([[-0.05, 0, 0], [0.28 * l, 0, 0.1 * l * (1 - arc)], [0.62 * l, 0, 0.26 * l * (0.6 + arc * 0.4)], [0.9 * l * (1 - 0.18 * arc), 0, (0.4 + 0.24 * arc) * l]]);
    const n = Math.round(9 + l * 7);
    const bend = chain(m, curve, { port: "flick", turn: (u) => -0.5 - 1.5 * u, joints: 7 });
    limberTube(m, curve, (t) => (lerp(0.062, 0.02, t ** 0.7) + 0.03 * bump(t, 0.05, 0.035)) * (0.72 + 0.36 * bead(t, n)), { steps: m.n(n * 6, n * 2), round: m.n(11, 6), cap: 3 }, { a: "hornDark", b: "horn", mix: (s) => 0.2 + 0.55 * bead(s, n) * smooth(0.02, 0.6, s) }, bend);
  },

  // An ant's or a weevil's: one long stiff joint, a sharp elbow, then beads that swell to the end.
  elbowAntenna(m, a, b) {
    const l = dial(a, 0.6, 0.9, 1.3);
    const g = dial(b, 0.5, 1.25, 1.9);
    cuff(m, 0.1, 0.1, 0.07);
    const elbow = /** @type {V3} */ ([0.62 * l, 0, -0.06 * l]);
    const first = through([[-0.06, 0, 0], [0.3 * l, 0, -0.05 * l], elbow]);
    m.add(sweep(first, (t) => lerp(0.062, 0.082, smooth(0.1, 0.85, t)) * (1 + 0.3 * bump(t, 0.05, 0.05)) - 0.012 * smooth(0.92, 1, t), { steps: m.n(18, 8), round: m.n(13, 7), cap: 4 }), { a: "hornDark", b: "horn", mix: (s) => 0.12 + 0.3 * smooth(0.2, 0.9, s) });
    const dir = /** @type {V3} */ ([Math.cos(g), 0, Math.sin(g)]);
    const second = through([add(elbow, dir, -0.01), add(elbow, dir, 0.3 * l), add(add(elbow, dir, 0.66 * l), [Math.sin(g), 0, -Math.cos(g)], -0.06 * l)]);
    const n = 7;
    const hinge = m.bone({ name: "elbow", pivot: elbow, axis: [0, 1, 0], angle: 0.75, port: "flick" });
    const bend = chain(m, second, { port: "flick", turn: () => 0.55, joints: 4, parent: hinge });
    limberTube(m, second, (t) => lerp(0.042, 0.08, smooth(0.25, 0.95, t)) * (0.6 + 0.48 * bead(t, n)), { steps: m.n(n * 7, n * 3), round: m.n(12, 6), cap: 4 }, { a: "hornDark", b: "horn", mix: (s) => 0.12 + 0.5 * bead(s, n) * (1 - 0.5 * smooth(0.6, 1, s)) }, (t) => {
      const [k, w] = bend(t);
      return t <= 0.04 ? [hinge, 1] : [k, w];
    });
  },

  // A catfish's: a soft thread of flesh, thick at the root, trailing to a fine end.
  barbel(m, a, b) {
    const l = dial(a, 0.6, 1.05, 1.7);
    const thick = dial(b, 0.055, 0.085, 0.125);
    const curve = through([[-0.06, 0, 0], [0.2 * l, 0, 0.05], [0.55 * l, 0, -0.03 * l], [0.85 * l, 0, -0.27 * l], [0.95 * l, 0, -0.52 * l]]);
    const bend = chain(m, curve, { port: "flick", turn: (u) => -0.6 - 2.4 * u, joints: 8 });
    limberTube(m, curve, (t) => thick * (1 - t) ** 0.72 + 0.014 + 0.055 * (1 - smooth(0, 0.13, t)), { steps: m.n(34, 14), round: m.n(13, 7), cap: 3 }, { a: "skin", b: "soft", mix: (s) => 0.9 * smooth(0.1, 0.75, s) }, bend);
  },

  // A jellyfish's or a hydra's: the soft thread again, ringed with small round batteries of stings.
  stingFeeler(m, a, b) {
    const l = dial(a, 0.65, 1.1, 1.7);
    const size = dial(b, 0.026, 0.04, 0.054);
    const curve = through([[-0.06, 0, 0], [0.3 * l, 0, 0.07 * l], [0.62 * l, 0, 0.0], [0.85 * l, 0, 0.12 * l], [0.98 * l, 0, 0.3 * l]]);
    const bend = chain(m, curve, { port: "flick", turn: (u) => -0.5 - 1.8 * u, joints: 8 });
    const r = (/** @type {number} */ t) => 0.07 * (1 - t) ** 0.6 + 0.022;
    limberTube(m, curve, (t) => r(t) + 0.06 * (1 - smooth(0, 0.13, t)), { steps: m.n(32, 13), round: m.n(12, 7), cap: 3 }, { a: "skin", b: "soft", mix: (s) => 0.7 * smooth(0.1, 0.7, s) }, bend);
    const rings = m.fine > 0.4 ? 8 : 5;
    for (let k = 0; k < rings; k++) {
      const t = lerp(0.24, 0.95, k / (rings - 1));
      const { p, d, u, w } = frameAt(curve, t, [0, 1, 0]);
      const n = Math.round(lerp(7, 5, t));
      const s = size * lerp(1, 0.72, t);
      for (let i = 0; i < n; i++) {
        const g = ((i + (k % 2) / 2) / n) * 2 * Math.PI;
        const out = add(/** @type {V3} */ (u.map((x) => x * Math.cos(g))), w, Math.sin(g));
        m.add(moved(egg([0, 0, 0], [s * 1.12, s, s], m.n(7, 4), m.n(10, 6)), placed(add(p, out, r(t) + s * 0.35), out, d)), { a: "gum", b: "soft", mix: () => 0.3 }, () => bend(t));
      }
    }
  },

  // An axolotl's: three soft stalks fanned from one root, each fringed behind with short thick filaments.
  gills(m, a, b) {
    const l = dial(a, 0.55, 0.85, 1.2);
    const fringe = dial(b, 0.08, 0.15, 0.24);
    m.add(egg([-0.03, 0, 0], [0.12, 0.17, 0.3], m.n(11, 6), m.n(20, 9)), "skin");
    [0.62, -0.05, -0.75].forEach((g, k) => {
      const long = l * [0.9, 1.08, 0.94][k];
      const z0 = [0.15, 0, -0.15][k];
      // Out, and swept back; the fringe hangs from the rear edge.
      const curve = through([[-0.02, 0, z0], [long * 0.36 * Math.cos(g * 0.8), 0.06, z0 + long * 0.36 * Math.sin(g * 0.8)], [long * 0.72 * Math.cos(g), 0.1, z0 + long * 0.66 * Math.sin(g) - 0.05 * long], [long * 0.98 * Math.cos(g), 0.1, z0 + long * 0.86 * Math.sin(g) - 0.2 * long]]);
      const bend = chain(m, curve, { port: "flick", turn: (u) => 0.45 + 0.9 * u, axis: [0, 1, 0], joints: 5, name: `stalk${k}` });
      const r = (/** @type {number} */ t) => lerp(0.085, 0.032, t ** 0.8);
      limberTube(m, curve, (t) => r(t) + 0.03 * (1 - smooth(0, 0.15, t)), { steps: m.n(20, 9), round: m.n(12, 7), side: [0, 1, 0], cap: 3 }, { a: "skin", b: "gum", mix: (s) => 0.5 * smooth(0.15, 0.9, s) }, bend);
      const n = m.n(11, 6);
      for (let i = 0; i < n; i++) {
        const t = lerp(0.2, 0.97, i / (n - 1));
        for (const side of [1, -1]) {
          const { p, d, w } = frameAt(curve, t, [0, 1, 0]);
          const back = w[2] > 0 ? /** @type {V3} */ ([-w[0], -w[1], -w[2]]) : w;
          const dir = unit(add(add(back, [0, side, 0], 0.75), d, 0.35));
          const f = fringe * (0.7 + 0.45 * Math.sin(Math.PI * clamp(t * 0.95)));
          const from = add(p, dir, r(t) * 0.5);
          m.add(sweep((q) => add(add(from, dir, (f + r(t) * 0.5) * q), d, 0.22 * f * q * q), (q) => lerp(0.028, 0.021, q), { steps: m.n(3, 2), round: m.n(8, 5), side: d, cap: 2 }), { a: "gum", b: "soft", mix: (s) => 0.35 * smooth(0.4, 1, s) }, () => bend(t));
        }
      }
    });
  },
};
