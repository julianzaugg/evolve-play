// @ts-check
// What sits on a tail's end, drawn by code: a club, spikes, a sting, a whip, a blade, a plume. Each goes on along x from the
// end of the spine, z up and y left, about as thick at its root as 0.14, and swings on a chain of bones.

import { add, bump, clamp, dial, egg, lerp, melted, relief, smooth, through } from "./clay.js";
import { chain, limberTube } from "./clay-chain.js";
import { feather } from "./feathers.js";
import { graph, spike } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** A tail swings from side to side. @type {V3} */
const YAW = [0, 0, 1];
/** Its root sinks into the tail it is on. */
const IN = -0.14;

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const TAILS = {
  // An ankylosaur's: a stiff neck, two great fused lobes of bone and two small ones at the tip.
  tailClub(m, a, b) {
    const size = dial(a, 0.72, 1, 1.34);
    const lobes = dial(b, 0.55, 1, 1.4);
    const neck = through([[IN, 0, 0], [0.2, 0, -0.01], [0.5, 0, 0.0]]);
    const bend = chain(m, neck, { port: "swing", turn: () => 0.95, axis: YAW, joints: 4 });
    limberTube(m, neck, (t) => lerp(0.15, 0.115, smooth(0, 0.7, t)) * (1 + 0.09 * Math.abs(Math.sin(Math.PI * t * 5)) ** 0.6), { steps: m.n(30, 12), round: m.n(16, 8), cap: 2 }, { a: "skin", b: "soft", mix: (s) => 0.5 * smooth(0.4, 1, s) }, bend);
    const x = 0.5 + 0.2 * size;
    const k = size;
    const club = melted([
      { from: [x, 0, 0], r: [0.28 * k, 0.2 * k, 0.15 * k] },
      { from: [x - 0.03 * k, 0.2 * k * lobes, 0], r: [0.23 * k, 0.2 * k, 0.165 * k], melt: 0.05 },
      { from: [x - 0.03 * k, -0.2 * k * lobes, 0], r: [0.23 * k, 0.2 * k, 0.165 * k], melt: 0.05 },
      { from: [x + 0.2 * k, 0.085 * k, 0], r: [0.12 * k, 0.095 * k, 0.11 * k], melt: 0.035 },
      { from: [x + 0.2 * k, -0.085 * k, 0], r: [0.12 * k, 0.095 * k, 0.11 * k], melt: 0.035 },
    ], m.n(44, 20));
    // Bone, pitted and seamed.
    m.add(relief(club, (p) => -0.012 * k * bump(Math.sin(p[1] * 21 / k) * Math.sin((p[0] - x) * 19 / k + 0.6), 1, 0.35)), { a: "plate", b: "bone", mix: (_s, _t, p) => 0.35 + 0.5 * smooth(0.0, 0.13 * k, p[2]) }, () => bend(1));
    for (const side of [1, -1]) m.add(egg([0.36, side * 0.115, 0.04], [0.06, 0.035, 0.045], m.n(7, 4), m.n(12, 6)), "bone", () => bend(0.8));
  },

  // A stegosaur's: a thick tail end with pairs of long spikes, out and back.
  tailSpikes(m, a, b) {
    const long = dial(a, 0.32, 0.55, 0.9);
    const pairs = Math.round(dial(b, 1, 2, 4));
    const neck = through([[IN, 0, 0], [0.25, 0, 0], [0.5, 0, 0.01], [0.68, 0, 0.0]]);
    const bend = chain(m, neck, { port: "swing", turn: () => 1.1, axis: YAW, joints: 5 });
    limberTube(m, neck, (t) => lerp(0.15, 0.065, smooth(0.1, 1, t)), { steps: m.n(24, 10), round: m.n(16, 8), cap: 5 }, { a: "skin", b: "soft", mix: (s) => 0.45 * smooth(0.3, 1, s) }, bend);
    for (let i = 0; i < pairs; i++) {
      const u = lerp(0.36, 0.86, pairs > 1 ? i / (pairs - 1) : 0.55);
      const p = neck(u);
      const l = long * lerp(1, 0.8, i / Math.max(1, pairs));
      for (const side of [1, -1]) {
        const root = /** @type {V3} */ ([p[0], side * 0.03, p[2] + 0.03]);
        const dir = /** @type {V3} */ ([0.42, side * 0.85, 0.42]);
        m.add(egg(add(root, dir, 0.055), [0.082, 0.07, 0.07], m.n(8, 5), m.n(14, 7)), { a: "skin", b: "soft", mix: () => 0.45 }, () => bend(u));
        m.add(spike(m, root, dir, [1, 0, 0.1], { long: l + 0.06, thick: 0.062, curl: 0.24, blunt: 0.08, steps: 11, round: 12 }), { a: "hornDark", b: "horn", mix: (s) => 0.25 + 0.7 * smooth(0.12, 0.6, s) }, () => bend(u));
      }
    }
  },

  // A scorpion's: beads of tail that arch up, a swollen bulb, one thin curved barb.
  tailStinger(m, a, b) {
    const bulb = dial(a, 0.13, 0.18, 0.25);
    const barb = dial(b, 0.14, 0.25, 0.42);
    const curve = through([[IN, 0, 0], [0.16, 0, 0.02], [0.4, 0, 0.13], [0.52, 0, 0.36], [0.48, 0, 0.56]]);
    const n = 4;
    const bend = chain(m, curve, { port: "strike", turn: (u) => -0.35 - 1.2 * u, joints: 6 });
    limberTube(m, curve, (t) => lerp(0.145, 0.088, t) * (0.72 + 0.34 * Math.abs(Math.sin(Math.PI * clamp(t * 1.04 - 0.04) * n)) ** 0.5), { steps: m.n(48, 20), round: m.n(16, 8), cap: 2 }, { a: "plate", b: "plateDark", mix: (s) => 0.7 * bump(Math.abs(Math.sin(Math.PI * clamp(s * 1.04 - 0.04) * n)), 0, 0.3) }, bend);
    const end = curve(1);
    const c = /** @type {V3} */ ([end[0] - 0.02, 0, end[2] + bulb * 0.8]);
    m.add(relief(egg(c, [bulb * 0.92, bulb * 0.86, bulb * 1.05], m.n(13, 7), m.n(20, 10)), (p) => -0.012 * bump(p[1], 0, 0.014)), { a: "plate", b: "soft", mix: (_s, _t, p) => 0.55 * smooth(c[2], c[2] + bulb, p[2]) }, () => bend(1));
    // Over the back, towards the head.
    m.add(spike(m, add(c, [-0.25, 0, 0.75], bulb * 0.75), [-0.45, 0, 1], [-1, 0, -0.35], { long: barb + 0.05, thick: 0.052 + 0.04 * barb, curl: 0.85, blunt: 0.03, steps: 13, round: 12 }), { a: "hornDark", b: "horn", mix: (s) => 0.25 * smooth(0.3, 1, s) }, () => bend(1));
  },

  // A lizard's: nothing on it at all, a long taper that cracks.
  whipTail(m, a, b) {
    const long = dial(a, 0.9, 1.6, 2.6);
    const thick = dial(b, 0.105, 0.14, 0.18);
    const curve = through([[IN, 0, 0], [0.3 * long, 0, -0.03 * long], [0.65 * long, 0, -0.02 * long], [long, 0, 0.09 * long]]);
    const bend = chain(m, curve, { port: "swing", turn: (u) => 2.6 * Math.cos(u * 4.2), axis: YAW, joints: 12 });
    const rings = 16;
    limberTube(m, curve, (t) => (thick * (1 - t) ** 0.9 + 0.012) * (1 - 0.07 * bump(Math.abs(Math.sin(Math.PI * t * rings)), 0, 0.25) * smooth(1, 0.7, t)), { steps: m.n(72, 28), round: m.n(14, 7), cap: 2 }, { a: "skin", b: "soft", mix: (s) => 0.6 * smooth(0.4, 1, s) - 0.25 * bump(Math.abs(Math.sin(Math.PI * s * rings)), 0, 0.25) }, bend);
  },

  // A beaver's set on edge, or a newt's: a flat upright paddle with a firm middle and a thin rim.
  bladeTail(m, a, b) {
    const long = dial(a, 0.6, 0.95, 1.4);
    const deep = dial(b, 0.16, 0.27, 0.42);
    const mid = through([[IN, 0, 0], [0.4 * long, 0, 0], [long, 0, 0.03]]);
    const bend = chain(m, mid, { port: "swing", turn: (u) => 0.6 + 1.1 * u, axis: YAW, joints: 6 });
    // The outline: narrow at the tail, broadest past the middle, a round end.
    const edge = graph([[0, 0.14], [0.16, 0.145], [0.38, deep * 0.84], [0.62, deep], [0.82, deep * 0.86], [0.94, deep * 0.52], [1, deep * 0.16]]);
    const thick = graph([[0, 0.135], [0.2, 0.115], [0.5, 0.055], [1, 0.02]]);
    limberTube(m, mid, (t, g) => edge(t) * (1 - 0.05 * bump(Math.sin(t * 46 + 2.5 * Math.abs(Math.cos(g))), 1, 0.5) * smooth(0.25, 0.4, t) * Math.abs(Math.cos(g))), { steps: m.n(44, 18), round: m.n(26, 12), flat: (t) => thick(t) / edge(t), cap: 4, spread: (u) => 1 - (1 - u) ** 1.25 }, { a: "skin", b: "membrane", mix: (t, g) => 0.9 * smooth(0.45, 0.95, Math.abs(Math.cos(g * 2 * Math.PI))) * smooth(0.12, 0.35, t) + 0.12 * Math.max(0, Math.sin(t * 46 + 2.5 * Math.abs(Math.cos(g * 2 * Math.PI)))) * smooth(0.25, 0.4, t) }, bend);
  },

  // A lyrebird's or a turkey's: a short tail end and a fan of broad round feathers that shuts.
  plumeTail(m, a, b) {
    const long = dial(a, 0.6, 0.95, 1.4);
    const spread = dial(b, 0.7, 1.45, 2.4);
    m.add(melted([{ from: [IN + 0.1, 0, 0], r: [0.17, 0.145, 0.14] }, { from: [0.12, 0, 0.02], r: [0.13, 0.16, 0.11], melt: 0.06 }], m.n(24, 12)), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.5 * smooth(0, 0.2, p[0]) });
    const n = 7;
    // Half of the fan turns each way, each feather by how far out it is.
    const [l, r] = [1, -1].map((side) => m.bone({ name: side > 0 ? "fan.L" : "fan.R", pivot: [0.06, 0, 0.02], axis: [0, 0, 1], angle: -side * spread * 0.42, port: "fold" }));
    // The middle ones lie on top.
    for (const i of [0, 6, 1, 5, 2, 4, 3]) {
      const u = (i / (n - 1)) * 2 - 1;
      const g = u * spread * 0.5;
      const rise = 0.1 * (1 - Math.abs(u));
      feather(m, [0.06, 0.05 * u, 0.02 + rise * 0.45], [Math.cos(g), Math.sin(g), 0.12 + rise], [-0.1, 0, 1], { long: long * (1 - 0.13 * u * u), wide: 0.13 * lerp(0.85, 1.05, long / 1.4), bow: 0.1, thick: 0.024, tip: 0.8, coat: { a: "skin", b: "soft", mix: (s) => 0.8 * smooth(0.15, 0.6, s) - 0.55 * bump(s, 0.8, 0.09) } }, u > 0 ? l : r, () => Math.abs(u));
    }
    // Short feathers over their roots.
    for (let i = 0; i < 5; i++) {
      const u = i / 2 - 1;
      feather(m, [0.05, 0.06 * u, 0.085], [Math.cos(u * spread * 0.42), Math.sin(u * spread * 0.42), 0.2], [-0.1, 0, 1], { long: long * 0.36, wide: 0.1, bow: 0.16, thick: 0.024, tip: 0.8, quill: false }, u > 0 ? l : r, () => Math.abs(u) * 0.85);
    }
  },
};
