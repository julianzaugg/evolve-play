// @ts-check
// Mouths that crop, gnaw and gulp, drawn by code: the muzzle of jaws.js again, for plant eaters and for the wide soft
// mouths that swallow whole or strain the water. The first grinding mouth is in mouths.js.

import { bump, dial, egg, lerp, moved, peg, relief, scatter, smooth, sweep } from "./clay.js";
import { graph, placed, spike } from "./clay-kit.js";
import { gumRidge, muzzle, nostrils, tongue } from "./jaws.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */
/** @typedef {ReturnType<typeof muzzle>} Laid */

/**
 * Flat square-edged teeth side by side round a jaw.
 * @param {Clay} m @param {Laid} l @param {number} way @param {{ from: number, to: number, count: number, high: number, wide: number, thick: number, deep?: number }} o `from` and `to` how far round from the front
 */
function pegs(m, l, way, { from, to, count, high, wide, thick, deep = 0 }) {
  for (let i = 0; i < count; i++) {
    const at = count > 1 ? lerp(from, to, i / (count - 1)) : from;
    for (const side of [1, -1]) {
      const g = l.gum(way, 0.5 + (side * at) / 2, deep);
      const to3 = placed([g.at[0], g.at[1], g.at[2] - way * high * 0.45], g.out, [0, 0, 1]);
      m.add(moved(peg([0, 0, 0], [thick, wide, high], 0.5, m.n(8, 5), m.n(12, 8)), to3), { a: "tooth", b: "gum", mix: (_s, _t, p) => 0.4 * smooth(0.02, 0.08, way * (p[2] - g.at[2])) }, way > 0 ? 0 : l.jaw);
    }
  }
}

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const GRAZERS = {
  // A camel's or a giraffe's: narrow and long, the upper lip pointed, split, and hanging past the lower one.
  browsingLips(m, a, b) {
    const long = dial(a, 0.72, 0.98, 1.3);
    const droop = dial(b, 0.02, 0.12, 0.24);
    const l = muzzle(m, {
      plan: [[long, 0], [long * 0.985, 0.085], [long * 0.92, 0.19], [long * 0.76, 0.245], [long * 0.5, 0.255], [0.18, 0.37], [-0.08, 0.45]],
      corner: 0.66,
      ridge: graph([[-0.08, 0.48], [0.1, 0.46], [long * 0.45, 0.32], [long * 0.72, 0.3], [long, 0.26]]),
      keel: graph([[-0.08, -0.42], [0.12, -0.37], [long * 0.45, -0.24], [long * 0.75, -0.24], [long, -0.2]]),
      line: graph([[0, -0.01], [0.2, -0.015], [0.45, 0.0], [0.7, 0.03]]),
      front: 0.24,
      square: [0.8, 0.85],
      upper: { thick: 0.062, hang: (h) => 0.015 + droop * bump(h, 0.06, 0.17) - (0.06 + 0.35 * droop) * bump(h, 0, 0.035), full: (h) => 0.07 * bump(h, 0.13, 0.16) },
      lower: { thick: 0.055, inset: (h) => 0.075 * smooth(0.4, 0.05, h) - 0.01, full: (h) => 0.03 * bump(h, 0, 0.25) },
      gape: 0.5,
      // The lips reach and part, as a giraffe's do for a leaf.
      snarl: { up: (h) => (0.09 + droop * 0.6) * bump(h, 0.05, 0.3), down: (h) => 0.07 * bump(h, 0, 0.3), reach: 0.7 },
      dent: (p, h) => -0.045 * bump(p[1], 0, 0.02) * smooth(0.16, 0.03, h) * smooth(0.22, 0.02, p[2]),
      palate: 0.16,
    });
    gumRidge(m, l, { way: 1, to: 0.56, r: 0.044 });
    gumRidge(m, l, { way: -1, to: 0.56, r: 0.04 });
    // No front teeth above, as in any cud-chewer: a hard pad there, cutters below, grinders behind.
    pegs(m, l, -1, { from: 0.035, to: 0.2, count: 3, high: 0.06, wide: 0.038, thick: 0.022 });
    pegs(m, l, 1, { from: 0.36, to: 0.54, count: 3, high: 0.05, wide: 0.05, thick: 0.04 });
    pegs(m, l, -1, { from: 0.36, to: 0.54, count: 3, high: 0.055, wide: 0.05, thick: 0.038 });
    tongue(m, l.jaw, { long: long * 0.86, wide: 0.12, thick: 0.05, z: -0.05 });
    nostrils(m, [long - 0.13, 0.125, 0.2], [0.55, 0.75, 0.45], 0.05, { long: 1.9, tilt: [0.7, -0.2, -0.6], mound: 0.4 });
  },

  // A beaver's: short and round with stuffed cheeks, the lips shut behind four great chisels.
  gnawer(m, a, b) {
    const tooth = dial(a, 0.12, 0.2, 0.32);
    const cheek = dial(b, 0.0, 0.1, 0.22);
    const long = 0.56;
    const l = muzzle(m, {
      plan: [[long, 0], [long * 0.97, 0.12], [long * 0.82, 0.27], [long * 0.52, 0.39], [0.14, 0.46], [0.02, 0.47], [-0.08, 0.46]],
      corner: 0.6,
      ridge: graph([[-0.08, 0.47], [0.1, 0.48], [0.32, 0.42], [long, 0.3]]),
      keel: graph([[-0.08, -0.42], [0.1, -0.42], [0.34, -0.34], [long, -0.24]]),
      line: graph([[0, 0.03], [0.14, 0.0], [0.35, -0.02], [0.6, 0.03]]),
      front: 0.24,
      square: [0.78, 0.75],
      // The upper lip is split round the teeth.
      upper: { thick: 0.055, hang: (h) => 0.03 * smooth(0.1, 0.25, h) - 0.07 * bump(h, 0, 0.1), full: (h) => 0.06 * bump(h, 0.2, 0.14) + cheek * bump(h, 0.56, 0.24) },
      lower: { thick: 0.048, inset: (h) => 0.05 * smooth(0.5, 0.2, h), hang: (h) => -0.045 * bump(h, 0, 0.1), full: (h) => cheek * 0.9 * bump(h, 0.56, 0.24) },
      gape: 0.55,
      snarl: { up: (h) => 0.07 * bump(h, 0.1, 0.26), down: (h) => 0.05 * bump(h, 0, 0.28), reach: 0.7 },
      dent: (p, h) => -0.05 * bump(p[1], 0, 0.024) * smooth(0.2, 0.05, h) * smooth(0.24, 0.12, p[2]),
      palate: 0.18,
    });
    gumRidge(m, l, { way: 1, to: 0.5, r: 0.042 });
    gumRidge(m, l, { way: -1, to: 0.5, r: 0.038 });
    // Two chisels above and two below, each cut on a slant, bowed forward; a gap; then grinders.
    for (const way of [1, -1]) {
      const h = tooth * (way > 0 ? 1 : 0.72);
      for (const side of [1, -1]) {
        const w = way > 0 ? 0.062 : 0.05;
        const x0 = long - (way > 0 ? 0.045 : 0.075);
        const chisel = moved(peg([0, 0, 0], [0.034, w, 1], 0.42, m.n(12, 7), m.n(14, 8)), ([x, y, z]) => {
          const q = (z + 1) / 2;
          return [x0 + x * lerp(0.75, 1, q) + 0.045 * Math.sin(Math.PI * Math.min(1, q * 1.1)) - (way > 0 ? 0 : 0.02) + 0.02 * (1 - q) ** 6, side * (w + 0.004) + y * lerp(1, 0.94, q), way * (0.09 - (1 - q) * (h + 0.07) - x * 6 * 0.028 * (1 - q) ** 4)];
        });
        m.add(chisel, { a: "tooth", b: "horn", mix: (_s, _t, p) => 0.55 * smooth(x0 - 0.01, x0 + 0.04, p[0]) }, way > 0 ? 0 : l.jaw);
      }
      pegs(m, l, way, { from: 0.4, to: 0.5, count: 2, high: 0.048, wide: 0.05, thick: 0.04 });
    }
    tongue(m, l.jaw, { long: long * 0.7, wide: 0.17, thick: 0.05, z: -0.05 });
    nostrils(m, [long - 0.025, 0.075, 0.245], [0.85, 0.35, 0.35], 0.042, { long: 1.35, tilt: [0, 0.5, 0.8], coat: "nose" });
    m.add(egg([long - 0.05, 0, 0.255], [0.06, 0.11, 0.075], m.n(10, 6), m.n(18, 8)), "nose");
  },

  // A boar's: a long face with a flat round snout, and tusks that curl up out of the lower jaw.
  tuskedMouth(m, a, b) {
    const tusk = dial(a, 0.16, 0.34, 0.6);
    const long = dial(b, 0.66, 0.86, 1.14);
    const l = muzzle(m, {
      plan: [[long, 0], [long * 0.99, 0.1], [long * 0.93, 0.185], [long * 0.74, 0.235], [long * 0.45, 0.31], [0.12, 0.43], [-0.08, 0.47]],
      corner: 0.7,
      ridge: graph([[-0.08, 0.49], [0.12, 0.46], [long * 0.5, 0.32], [long * 0.8, 0.27], [long, 0.27]]),
      keel: graph([[-0.08, -0.43], [0.14, -0.39], [long * 0.5, -0.27], [long * 0.8, -0.21], [long, -0.16]]),
      line: graph([[0, -0.02], [0.2, -0.01], [0.42, -0.03], [0.6, 0.0], [0.76, 0.05]]),
      front: 0.2,
      square: [0.8, 0.85],
      upper: { thick: 0.045, hang: () => 0.014, inset: (h) => 0.045 * bump(h, 0.34, 0.09), full: (h) => 0.045 * bump(h, 0.36, 0.13) },
      lower: { thick: 0.045, inset: (h) => 0.06 * smooth(0.3, 0, h), full: (h) => 0.045 * bump(h, 0.36, 0.13) },
      gape: 0.55,
      snarl: { up: (h) => 0.07 * bump(h, 0.4, 0.25), down: (h) => 0.05 * bump(h, 0.35, 0.3), wrinkle: 0.022, reach: 0.8 },
      palate: 0.17,
    });
    gumRidge(m, l, { way: 1, to: 0.62, r: 0.04 });
    gumRidge(m, l, { way: -1, to: 0.62, r: 0.036 });
    pegs(m, l, -1, { from: 0.05, to: 0.16, count: 2, high: 0.055, wide: 0.036, thick: 0.024 });
    pegs(m, l, 1, { from: 0.06, to: 0.18, count: 2, high: 0.05, wide: 0.04, thick: 0.024 });
    for (const way of [1, -1]) pegs(m, l, way, { from: 0.47, to: 0.62, count: 3, high: 0.045, wide: 0.05, thick: 0.042 });
    for (const side of [1, -1]) {
      // The lower tusk, out over the lip and up round the snout; the upper one, short, grinding against it.
      const g = l.gum(-1, 0.5 + side * 0.17, -0.055);
      const root = /** @type {V3} */ ([g.at[0], g.at[1], g.at[2] - 0.04]);
      m.add(spike(m, root, [g.out[0] * 0.9 + 0.25, g.out[1] * 1.15, 0.62], [-0.45, side * -0.12, 1], { long: tusk + 0.1, thick: 0.045 + 0.05 * tusk, curl: 0.5, flat: 0.85, blunt: 0.12, steps: 13, round: 12 }), { a: "tooth", b: "hornDark", mix: (s) => 0.5 * smooth(0.25, 0, s) }, l.jaw);
      const u = l.gum(1, 0.5 + side * 0.205, -0.05);
      m.add(spike(m, u.at, [u.out[0] * 0.8, u.out[1] * 1.1, 0.12], [0, 0, 1], { long: 0.09 + 0.16 * tusk, thick: 0.045, curl: 0.45, blunt: 0.25 }), { a: "tooth", b: "hornDark", mix: (s) => 0.5 * smooth(0.25, 0, s) });
    }
    tongue(m, l.jaw, { long: long * 0.76, wide: 0.12, thick: 0.05, z: -0.045 });
    // The disc of the snout, tipped back, with two round nostrils.
    const disc = placed([long + 0.012, 0, 0.13], [1, 0, 0.16], [0, 0, 1]);
    const pit = (/** @type {V3} */ p) => (p[0] > -0.02 ? Math.exp(-(((Math.abs(p[1]) - 0.068) / 0.036) ** 2) - ((p[2] - 0.0) / 0.052) ** 2) : 0);
    const shape = relief(peg([0, 0, 0], [0.055, 0.185, 0.15], 0.86, m.n(20, 10), m.n(34, 14)), (p) => -0.055 * pit(p) + 0.012 * bump(Math.hypot(p[1] / 0.185, p[2] / 0.15), 0.86, 0.12) * smooth(-0.02, 0.02, p[0]));
    /** @type {number[]} */
    const dark = [];
    for (let i = 0; i < shape.position.length; i += 3) dark.push(pit([0, shape.position[i + 1], shape.position[i + 2]]) * smooth(-0.03, 0, shape.position[i]));
    let v = 0;
    m.add(moved(shape, disc), { a: "soft", b: "throat", mix: () => smooth(0.35, 0.8, dark[v++]) });
  },

  // A frog's: very wide and low, one long lip line in a slight smile, no teeth.
  plainMouth(m, a, b) {
    const wide = dial(a, 0.5, 0.62, 0.78);
    const smile = dial(b, -0.05, 0.075, 0.19);
    const l = muzzle(m, {
      plan: [[0.44, 0], [0.42, wide * 0.32], [0.33, wide * 0.64], [0.17, wide * 0.9], [0.03, wide], [-0.03, wide], [-0.08, wide * 0.98]],
      corner: 0.86,
      ridge: graph([[-0.08, 0.36], [0.08, 0.34], [0.26, 0.24], [0.44, 0.13]]),
      keel: graph([[-0.08, -0.33], [0.08, -0.32], [0.26, -0.23], [0.44, -0.11]]),
      line: graph([[0, -0.01], [0.35, -0.02], [0.62, 0.0], [0.86, smile], [1, smile * 1.2]]),
      front: 0.32,
      square: [0.82, 0.82],
      upper: { thick: 0.038, hang: () => 0.004 },
      lower: { thick: 0.042, inset: () => -0.004 },
      gape: 0.7,
      web: 0.24,
      // The throat fills like a bubble.
      fill: { deep: 0.34, wide: 0.1 },
      dent: (p) => 0.02 * bump(p[1], 0, 0.3) * bump(p[0], 0.2, 0.1),
      palate: 0.16,
      soft: 0.95,
    });
    tongue(m, l.jaw, { long: 0.36, wide: wide * 0.55, thick: 0.05, z: -0.075, lift: 0.015 });
    nostrils(m, [0.355, 0.085, 0.155], [0.6, 0.3, 0.75], 0.028, { long: 1.5, tilt: [0.5, 0.6, 0] });
  },

  // A filter feeder's: a narrow arched roof hung with a comb of plates, over a deep pleated pouch.
  filterMouth(m, a, b) {
    const comb = dial(a, 0.13, 0.22, 0.33);
    const deep = dial(b, 0.26, 0.4, 0.58);
    const long = 0.84;
    const arch = graph([[0, -0.02], [0.2, 0.05], [0.5, 0.13], [0.74, 0.06], [0.9, -0.08], [1, -0.1]]);
    const l = muzzle(m, {
      plan: [[long, 0], [long * 0.98, 0.13], [long * 0.86, 0.27], [long * 0.6, 0.38], [0.25, 0.45], [0.04, 0.48], [-0.08, 0.47]],
      corner: 0.86,
      ridge: graph([[-0.08, 0.42], [0.1, 0.42], [long * 0.5, 0.35], [long * 0.85, 0.2], [long, 0.12]]),
      keel: graph([[-0.08, -0.36], [0.12, -deep], [long * 0.5, -deep * 1.02], [long * 0.85, -deep * 0.66], [long, -deep * 0.42]]),
      line: (h) => arch(h) - 0.05,
      front: 0.34,
      square: [0.9, 0.68],
      upper: { thick: 0.032, hang: (h) => -0.075 * smooth(0.84, 0.6, h) - 0.02 * smooth(0.12, 0, h), inset: (h) => 0.075 * smooth(0.86, 0.55, h) },
      lower: { thick: 0.05, inset: () => -0.01, hang: (h) => 0.07 * smooth(0.84, 0.5, h) },
      gape: 0.5,
      fill: { deep: 0.2, wide: 0.12 },
      // Pleats run back under the chin and down the throat.
      dentLow: (p) => -0.016 * (1 + Math.cos(2 * Math.PI * 7 * Math.abs(p[1]))) * smooth(-0.13, -0.24, p[2]) * smooth(-0.05, 0.15, p[0]),
      palate: 0.2,
    });
    const n = Math.max(9, m.n(17, 9));
    for (let i = 0; i < n; i++) {
      const at = lerp(0.03, 0.74, i / (n - 1));
      for (const side of [1, -1]) {
        const g = l.gum(1, 0.5 + (side * at) / 2, 0.012);
        const h = comb * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, at / 0.8 + 0.22))) * (0.94 + 0.12 * scatter(i));
        const w = 0.02;
        // Each plate thins and frays to its lower edge.
        m.add(
          sweep((t) => [g.at[0] - g.out[0] * 0.05 * t * t, g.at[1] - g.out[1] * 0.05 * t * t, g.at[2] + 0.095 - t * (h + 0.09)], (t, q) => 0.052 * (1 - 0.55 * t * t) * (1 + 0.1 * Math.cos(6 * q) * t), { steps: m.n(5, 3), round: m.n(10, 6), side: g.out, flat: () => w / 0.052, cap: 1 }),
          { a: "bone", b: "hornDark", mix: (s) => 0.25 + 0.65 * smooth(0.35, 1, s) },
        );
      }
    }
    gumRidge(m, l, { way: 1, to: 0.74, r: 0.04 });
    tongue(m, l.jaw, { long: long * 0.7, wide: 0.2, thick: 0.07, z: -0.16, lift: 0.0 });
    nostrils(m, [0.3, 0.05, 0.385], [0.1, 0.15, 1], 0.036, { long: 2, tilt: [1, 0.35, 0], mound: 0.6 });
  },
};
