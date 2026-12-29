// @ts-check
// Parts made for the soft finish (docs/design/creature-finish.md), after the horned grazer of the user's mock-up: ones that
// grow out of the skin in its own colours, with no cuff or collar where they leave it. They go on any body as the rest do.

import { add, bump, cross, dial, egg, lerp, melted, moved, relief, smooth, surface, sweep, through, unit } from "./clay.js";
import { graph, sewn, spike } from "./clay-kit.js";
import { lens, lid } from "./eyes.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */
/** @typedef {import("./clay.js").Coat} Coat */

/** A leaf-shaped blade along a curve: broad and thick at its foot, drawn to a soft point. @param {Clay} m @param {V3[]} points @param {{ wide: number, thick: number, side: V3, full?: number }} o `full` where it is broadest */
const blade = (m, points, { wide, thick, side, full = 0.25 }) =>
  sweep(through(points), (t) => wide * (0.72 + 0.28 * smooth(0, full, t)) * (1 - smooth(full, 1.06, t) ** 1.5) + 0.02, { steps: m.n(26, 9), round: m.n(20, 9), side, flat: (t) => lerp(thick, 0.3, smooth(0, 0.7, t)), cap: 3 });

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const SOFT_PARTS = {
  // A blunt snout of horn that the face runs into: a rounded upper lip hanging a little over a short lower jaw.
  snubBeak(m, a, b) {
    const l = dial(a, 0.36, 0.52, 0.9);
    const droop = dial(b, 0.02, 0.1, 0.24);
    const jaw = m.bone({ name: "jaw", pivot: [-0.2, 0, -0.05], axis: [0, 1, 0], angle: 0.42, port: "open" });
    // The line of the mouth: up into the cheek behind, level, then down over the tip.
    const edge = graph([[-0.34, 0.1], [-0.12, 0.02], [0.4 * l, 0.0], [l, -0.05 - droop]]);
    const high = graph([[0, 0.5], [0.35, 0.48], [0.65, 0.42], [0.86, 0.29], [1, 0.02]]);
    const wide = graph([[0, 0.54], [0.35, 0.51], [0.65, 0.43], [0.86, 0.29], [1, 0.02]]);
    const out = (/** @type {number} */ s) => 1 - (1 - s) ** 1.4;
    m.add(
      relief(
        surface(m.n(36, 14), m.n(46, 18), (s, t) => {
          const x = lerp(-0.34, l, out(s));
          const g = t * 2 * Math.PI;
          const [c, n] = [Math.cos(g), Math.sin(g)];
          return [x, wide(s) * Math.sign(c) * Math.abs(c) ** 0.85, edge(x) + (n > 0 ? high(s) * n ** 0.9 : -0.05 * (1 - s ** 6) * Math.abs(n))];
        }, { first: true, last: true }),
        // Nostrils: two slits near the tip.
        (p) => (p[2] > 0.08 ? -0.045 * Math.exp(-(((p[0] - 0.6 * l) / 0.035) ** 2 + ((Math.abs(p[1]) - 0.2) / 0.03) ** 2)) : 0),
      ),
      { a: "skin", b: "hornDark", mix: (_s, _t, p) => smooth(l - 0.58, l - 0.42, p[0] + 0.22 * p[2] - 0.2 * Math.abs(p[1])) },
    );
    m.add(
      surface(m.n(28, 11), m.n(40, 16), (s, t) => {
        const x = lerp(-0.34, 0.6 * l, out(s));
        const g = t * 2 * Math.PI;
        const [c, n] = [Math.cos(g), Math.sin(g)];
        const deep = graph([[0, 0.36], [0.5, 0.3], [0.85, 0.18], [1, 0.02]])(s);
        // A little open at rest, so there is a mouth to see.
        return [x, 0.92 * wide(s) * Math.sign(c) * Math.abs(c) ** 0.85, edge(x) - 0.01 - 0.12 * smooth(-0.12, 0.5 * l, x) + (n > 0 ? 0.03 * n : -deep * Math.abs(n) ** 0.9)];
      }, { first: true, last: true }),
      { a: "skin", b: "soft", mix: (s) => 0.4 * smooth(0.3, 0.8, s) },
      jaw,
    );
    m.add(egg([0.05 * l, 0, -0.03], [0.55 * l, 0.4, 0.075], m.n(8, 5), m.n(20, 8)), "throat");
    m.add(sweep(through([[-0.15, 0, -0.06], [0.2 * l, 0, -0.08], [0.46 * l, 0, -0.1]]), (t) => 0.2 * (1 - 0.5 * t ** 2), { steps: m.n(14, 6), round: m.n(14, 7), flat: () => 0.3, side: [0, 1, 0] }), "tongue", jaw);
  },

  // A blade of the skin itself, swept back: a row of them down the back.
  skinBlade(m, a, b) {
    const l = dial(a, 0.5, 0.9, 1.4);
    const back = dial(b, 0.12, 0.42, 0.85);
    m.add(blade(m, [[-0.24, 0, 0.12], [0.26 * l, 0, 0.1], [0.68 * l, 0, -0.16 * back * l], [0.96 * l, 0, -0.95 * back * l]], { wide: 0.36, thick: 0.46, side: [0, 0, 1], full: 0.3 }), { a: "skin", b: "membrane", mix: (s) => smooth(0.16, 0.42, s) });
  },

  // A short soft spike of the skin, as on a cheek.
  skinSpike(m, a, b) {
    const l = dial(a, 0.4, 0.7, 1.1);
    const back = dial(b, -0.3, 0.35, 0.9);
    m.add(sweep(through([[-0.2, 0, 0], [0.4 * l, 0, -0.08 * back], [l, 0, -0.5 * back * l]]), (t) => 0.25 * (1 - t) ** 0.85 + 0.018, { steps: m.n(18, 7), round: m.n(18, 8), cap: 3 }), { a: "skin", b: "soft", mix: (s) => 0.8 * smooth(0.35, 0.95, s) });
  },

  // A bull's: smooth and tapering, with a few shallow cracks, swept back, out or forward.
  stoutHorn(m, a, b) {
    const l = dial(a, 0.8, 1.3, 1.9);
    // Swept back, or straight out, or forward.
    const way = dial(b, -1, 0.05, 1);
    const curve = through([[-0.14, 0, 0], [0.34 * l, 0, 0.05 * way * l], [0.66 * l, 0, 0.3 * way * l], [0.84 * l, 0, 0.72 * way * l]]);
    // A few shallow cracks round it, not rings.
    const crack = (/** @type {number} */ t) => [0.14, 0.27, 0.42, 0.6].reduce((n, at) => n + bump(t, at, 0.008), 0);
    m.add(sweep(curve, (t, g) => (0.215 * (1 - t) ** 0.78 + 0.018) * (1 - 0.05 * crack(t + 0.02 * Math.sin(g * 2))), { steps: m.n(70, 18), round: m.n(24, 9), cap: 4 }), { a: "bone", b: "hornDark", mix: (s, t) => 0.2 + 0.4 * crack(s + 0.02 * Math.sin(t * 4 * Math.PI)) + 0.16 * smooth(0.6, 1, s) + 0.14 * smooth(0.25, 0, s) });
  },

  // A leg that is all column down to the ground: a round block with four big blunt claws set in its front.
  columnFoot(m, a, b) {
    const wide = dial(a, 0.26, 0.33, 0.42);
    const claw = dial(b, 0.6, 1, 1.45);
    const bone = m.bone({ name: "toes", pivot: [0.06, 0, 0.05], axis: [0, 1, 0], angle: 0.35, port: "toeCurl" });
    /** @type {import("./clay.js").Lump[]} */
    const lumps = [{ from: [0, 0, 0.19], r: [0.255, 0.255, 0.115] }, { from: [0.05, 0, 0.11], r: [wide * 1.16, wide * 1.06, 0.135], melt: 0.09 }];
    const turns = [-1.0, -0.34, 0.34, 1.0];
    for (const g of turns) lumps.push({ from: [0.07 + wide * 0.86 * Math.cos(g), wide * 0.84 * Math.sin(g), 0.085], r: [0.12, 0.105, 0.092], melt: 0.05 });
    const flat = (/** @type {V3} */ p) => /** @type {V3} */ ([p[0], p[1], p[2] < 0.03 ? 0.012 + 0.018 * Math.exp((p[2] - 0.03) / 0.018) : p[2]]);
    m.add(moved(melted(lumps, m.n(60, 22)), flat), "skin", (p) => [bone, smooth(0.05, 0.3, p[0])]);
    for (const g of turns) {
      const d = /** @type {V3} */ ([Math.cos(g * 0.8), Math.sin(g * 0.8), 0]);
      const root = /** @type {V3} */ ([0.07 + wide * 1.0 * Math.cos(g), wide * 0.94 * Math.sin(g), 0.1]);
      m.add(spike(m, root, [d[0], d[1], -0.25], [0, 0, -1], { long: 0.19 * claw, thick: 0.092 * claw ** 0.5, curl: 0.2, blunt: 0.5, steps: 9, round: 14 }), { a: "hornDark", b: "horn", mix: (s) => 0.35 + 0.3 * smooth(0.2, 0.9, s) }, bone);
    }
  },

  // The tail runs out in three long leaves of its own skin.
  leafTail(m, a, b) {
    const l = dial(a, 0.6, 1, 1.5);
    const fan = dial(b, 0.2, 0.42, 0.85);
    const bone = m.bone({ name: "leaves", pivot: [0, 0, 0], axis: [0, 0, 1], angle: 0.5, port: "swing" });
    m.add(sweep(through([[-0.3, 0, 0], [0.05, 0, 0], [0.24, 0, 0]]), (t) => 0.14 * (1 - 0.35 * t * t), { steps: m.n(12, 6), round: m.n(18, 8), cap: 4 }), "skin");
    for (const k of [-1, 0, 1]) {
      const g = k * fan + 0.12;
      const at = (/** @type {number} */ r, /** @type {number} */ lift) => /** @type {V3} */ ([0.04 + r * Math.cos(g), 0.05 * k, r * Math.sin(g) + lift]);
      const long = l * (k ? 0.9 : 1);
      m.add(blade(m, [at(-0.1, 0), at(0.35 * long, 0), at(0.7 * long, -0.02 * k), at(long, -0.07 * k)], { wide: 0.1, thick: 0.7, side: [-Math.sin(g), 0, Math.cos(g)], full: 0.5 }), { a: "skin", b: "membrane", mix: (s) => smooth(0.16, 0.3, s) }, bone);
    }
  },

  // A great soft eye in a thick rim of skin, looking ahead and a little down.
  wideEye(m, a, b) {
    const open = dial(a, 0.5, 0.86, 1.1);
    const ahead = dial(b, 0, 0.5, 0.85);
    const top = m.bone({ name: "lid.upper", pivot: [0, 0, 0], axis: [0, 1, 0], angle: open + 0.5, port: "blink" });
    const under = m.bone({ name: "lid.lower", pivot: [0, 0, 0], axis: [0, 1, 0], angle: -(open + 0.45), port: "blink" });
    // Warmer towards its corners, where the lids shade it.
    m.add(egg([0, 0, 0], [0.5, 0.5, 0.5], m.n(18, 8), m.n(30, 12)), { a: "sclera", b: "gum", mix: (_s, _t, p) => 0.42 * smooth(0.44, 0.22, p[0]) });
    // Its outer corner is behind, on either side of the head.
    const x = unit([Math.cos(ahead), Math.sin(ahead), -0.3]);
    const y = unit(cross([0, 0, 1], x));
    const z = cross(x, y);
    const turn = (/** @type {V3} */ p) => add(add([x[0] * p[0], x[1] * p[0], x[2] * p[0]], y, p[1]), z, p[2]);
    const round = (/** @type {number} */ r, k = 1) => (/** @type {number} */ t) => /** @type {[number, number]} */ ([r * k * Math.cos(t * 2 * Math.PI), r * Math.sin(t * 2 * Math.PI)]);
    m.add(moved(lens(m, round(0.6), 0.497, 0.012), turn), { a: "iris", b: "sclera", mix: (r) => 0.62 * smooth(1, 0.62, r) });
    m.add(moved(lens(m, round(0.42), 0.502, 0.016), turn), "pupil");
    // A glint, high and behind the middle.
    const g = unit(add(add(x, z, 0.3), y, -0.3));
    m.add(egg([g[0] * 0.514, g[1] * 0.514, g[2] * 0.514], [0.026, 0.07, 0.06], m.n(8, 5), m.n(12, 6)), "sclera");
    /** The rim's middle line, a little open towards the front and heavier over the top. @type {Coat} */
    const rim = { a: "skin", b: "soft", mix: (_s, t) => 1.0 * smooth(0.36, 0.44, t) * smooth(0.62, 0.54, t) };
    m.add(
      sewn(surface(m.n(44, 16), m.n(22, 9), (s, t) => {
        const q = s * 2 * Math.PI;
        const w = t * 2 * Math.PI;
        const up = Math.max(0, Math.sin(q));
        const fat = 0.105 + 0.05 * up;
        const r = 0.5 + fat * Math.cos(w);
        return [0.13 + 0.03 * up + fat * 0.9 * Math.sin(w) - 1.7 * Math.max(0, r - 0.5), r * Math.cos(q) * 1.04, r * Math.sin(q) * (0.86 + 0.1 * open)];
      })),
      rim,
    );
    m.add(egg([-0.2, 0, 0], [0.42, 0.5, 0.5], m.n(12, 6), m.n(22, 10)), "skin");
    m.add(lid(m, open + 0.38, 0.05), "skin", top);
    m.add(lid(m, -(open + 0.55), 0.03), "skin", under);
  },
};
