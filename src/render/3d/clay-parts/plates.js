// @ts-check
// Plates, shells, frills, fins and feelers, drawn by code (clay.js). Each stands with x out of the skin and z ahead.

import { bump, clamp, dial, egg, lerp, slab, smooth, sweep, through, web } from "./clay.js";
import { cuff } from "./horns.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** A power that keeps its sign: squarer (under 1) or more pointed (over 1) outlines. */
const pow = (/** @type {number} */ x, /** @type {number} */ p) => Math.sign(x) * Math.abs(x) ** p;

/** The middles of a tortoise's scutes on a disc of radius 1 (ahead, across), the big ones and then the rim's. @type {[number, number][]} */
const SCUTES = [];
for (const z of [0.74, 0.37, 0, -0.37, -0.74]) SCUTES.push([z, 0]);
for (const y of [-0.55, 0.55]) for (const z of [0.54, 0.18, -0.18, -0.54]) SCUTES.push([z, y]);
for (let k = 0; k < 20; k++) SCUTES.push([1.02 * Math.cos(((k + 0.5) / 20) * 2 * Math.PI), 1.02 * Math.sin(((k + 0.5) / 20) * 2 * Math.PI)]);

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const PLATES = {
  backPlate(m, a, b) {
    const h = dial(a, 0.6, 1, 1.45);
    const w = dial(b, 0.32, 0.48, 0.72);
    cuff(m, 0.11, w * 0.6, 0.08);
    // A rounded diamond that leans back, thick at its foot, with ribs running out to a paler rim.
    const mid = 0.42 * h;
    m.add(
      slab(m.n(12, 5), m.n(44, 16), (r, t, side) => {
        const g = t * 2 * Math.PI;
        const c = Math.cos(g);
        const s = Math.sin(g);
        const up = c > 0 ? pow(c, 1.25) * (h - mid) : pow(c, 0.8) * (mid + 0.07);
        const x = mid + r * up;
        const z = r * w * pow(s, c > 0 ? 1.12 : 0.9) * (c > 0 ? 1 : lerp(0.62, 1, clamp(1 + c)));
        const rib = 0.5 + 0.5 * Math.cos(g * 14);
        const thick = lerp(0.12, 0.055, clamp(x / h)) * (1 - 0.35 * r) + 0.022 * rib * smooth(0.2, 0.7, r);
        return [x, side * thick, z - 0.16 * h * clamp(x / h) ** 2];
      }),
      { a: "plate", b: "horn", mix: (r, t) => smooth(0.45, 0.98, r) * 0.9 + 0.12 * (0.5 + 0.5 * Math.cos(t * 28 * Math.PI)) },
    );
  },
  scute(m, a, b) {
    const l = dial(a, 0.4, 0.58, 0.85);
    const keel = dial(b, 0.08, 0.24, 0.46);
    const w = 0.4;
    m.add(
      slab(m.n(24, 8), m.n(48, 16), (r, t, side) => {
        const g = t * 2 * Math.PI;
        const z = l * r * pow(Math.cos(g), 0.92);
        const y = w * r * pow(Math.sin(g), 0.92);
        // A low dome with a ridge that climbs towards the back, and rings where it has grown.
        const back = 0.5 - (0.5 * z) / l;
        const top = 0.1 * (1 - r ** 3) + keel * (0.35 * bump(y, 0, 0.16) + 0.65 * Math.exp(-Math.abs(y) / 0.05)) * smooth(1, 0.8, r) * smooth(-0.15, 0.82, back) - 0.02 * bump((r * 5) % 1, 0.5, 0.14) * smooth(0.25, 0.4, r);
        return [lerp(-0.13, top + 0.03, (side + 1) / 2), y, z];
      }),
      { a: "plate", b: "horn", mix: (r, t, p) => 0.95 * bump(p[1], 0, 0.06) * smooth(0.95, 0.6, r) * smooth(0.12, 0.25, p[0]) + 0.3 * smooth(0.85, 1, r) },
    );
  },
  domedShell(m, a, b) {
    const high = dial(a, 0.26, 0.44, 0.7);
    const knob = dial(b, 0, 0.05, 0.15);
    /** How far a point is from the seam between scutes, and from its own scute's middle. @param {number} z @param {number} y @returns {[number, number]} */
    const cell = (z, y) => {
      let d1 = 9;
      let d2 = 9;
      for (const c of SCUTES) {
        const d = Math.hypot(z - c[0], (y - c[1]) * 0.86);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
      return [d2 - d1, d1];
    };
    const seam = (/** @type {number} */ r, /** @type {number} */ t) => {
      const g = t * 2 * Math.PI;
      return cell(r * Math.cos(g), r * Math.sin(g));
    };
    m.add(
      slab(m.n(34, 9), m.n(76, 22), (r, t, side) => {
        const g = t * 2 * Math.PI;
        const [d, own] = seam(r, t);
        // The rim flares, and the whole shell is bent over the back it sits on.
        const lip = 1 + 0.07 * smooth(0.82, 1, r);
        const z = 0.66 * r * lip * Math.cos(g);
        const y = 0.54 * r * lip * Math.sin(g);
        const dome = high * (1 - r ** 2.3) ** 0.62 + 0.05 * smooth(0.86, 1, r);
        const relief = knob * smooth(0.3, 0, own) - 0.028 * smooth(0.075, 0.01, d) * smooth(1.02, 0.96, r);
        const over = 0.75 * y * y;
        return [lerp(-0.12, dome + relief + 0.045, (side + 1) / 2) - over, y, z];
      }, 3),
      { a: "plate", b: "plateDark", mix: (r, t) => {
        const [d, own] = seam(r, t);
        return 0.85 * smooth(0.11, 0.02, d) + 0.32 * smooth(0.12, 0.3, own);
      } },
    );
  },
  spiralShell(m, a, b) {
    const grow = dial(a, 1.55, 2.1, 3);
    const point = dial(b, 0.1, 0.62, 1.35);
    // A shell that grows slowly winds more often, so its middle always closes.
    const turns = dial(a, 4.6, 3.1, 2.6);
    // The tube grows by the same share each turn; its mouth goes down into the back.
    const R = (/** @type {number} */ t) => 0.4 * grow ** ((t - 1) * turns);
    const tube = (/** @type {number} */ t) => R(t) * lerp(0.74, 0.66, clamp((grow - 1.55) / 1.4));
    const end = Math.PI * 1.12;
    m.add(
      sweep((t) => {
        const g = end + (t - 1) * turns * 2 * Math.PI;
        return [0.46 + R(t) * Math.cos(g), 0.12 - point * (0.4 - R(t)) * -1, 0.02 - R(t) * Math.sin(g)];
      }, (t) => tube(t) * (1 + 0.035 * Math.cos(t * turns * 2 * Math.PI * 9) * smooth(0.35, 0.7, t)), { steps: m.n(38 * turns, 40), round: m.n(24, 10), side: [0, 1, 0] }),
      { a: "plate", b: "bone", mix: (s, t) => {
        // Two pale bands wind along the outside of the whorl.
        const band = (/** @type {number} */ q) => smooth(0.055, 0.03, Math.abs(((t - q + 1.5) % 1) - 0.5));
        return 0.9 * Math.max(band(0.66), band(0.84)) + 0.4 * smooth(0.55, 0.1, s);
      } },
    );
  },
  neckFrill(m, a, b) {
    const l = dial(a, 0.42, 0.72, 1.1);
    const back = dial(b, 1.25, 0.62, 0.05);
    const lobes = 9;
    const wide = 1.95;
    const neck = 0.46;
    /** Each lobe's swell at a place across. */
    const lobe = (/** @type {number} */ u) => Math.abs(Math.sin(u * lobes * Math.PI)) ** 0.7;
    const long = (/** @type {number} */ u) => l * (0.7 + 0.3 * Math.sin(Math.PI * u) ** 0.8);
    const place = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ h) => {
      const g = (u - 0.5) * 2 * wide;
      const out = v * long(u) * (0.93 + 0.07 * lobe(u));
      const r = neck + out;
      const thick = lerp(0.1, 0.045, smooth(0, 0.35, v)) + 0.03 * smooth(0.8, 1, v) + 0.022 * (1 - lobe(u)) * smooth(0.05, 0.3, v);
      return /** @type {V3} */ ([r * Math.cos(g) - neck, r * Math.sin(g), -back * out - 0.25 * out * out + h * thick]);
    };
    m.add(web(m.n(90, 27), m.n(18, 6), place), { a: "skin", b: "membrane", mix: (v, u) => smooth(0.3, 0.75, lobe(u)) * smooth(0.2, 0.42, v) * smooth(0.93, 0.8, v) * 0.95 });
    // A blunt stud of horn on every lobe.
    for (let k = 0; k < lobes; k++) {
      const u = (k + 0.5) / lobes;
      const p = place(u, 0.955, 0);
      const q = place(u, 1.2, 0);
      const r = 0.075 * (0.7 + 0.3 * Math.sin(Math.PI * u));
      m.add(sweep(through([p, q]), (t) => r * (1 - t) ** 0.6 + 0.02, { steps: m.n(6, 3), round: m.n(12, 6), cap: 3 }), { a: "hornDark", b: "horn", mix: (s) => 0.35 + s });
    }
  },
  rayedFin(m, a, b) {
    const l = dial(a, 0.6, 1, 1.5);
    const open = dial(b, 0.5, 1, 1.45);
    const rays = 7;
    const ray = (/** @type {number} */ u) => Math.abs(Math.cos(u * (rays - 1) * Math.PI)) ** 7;
    cuff(m, 0.075, 0.25, 0.08);
    m.add(
      web(m.n(66, 24), m.n(20, 7), (u, v, h) => {
        // From the leading ray swept back to the trailing one; the web dips between ray tips.
        const g = lerp(0.42, -0.95, u) * open - 0.28;
        const long = l * (1.02 - 0.42 * u ** 1.4) * (1 - 0.13 * (1 - ray(u)) * smooth(0.5, 1, v));
        const r = v * long;
        const z0 = lerp(0.24, -0.22, u);
        const curl = -0.3 * r * r * (0.5 + 0.5 * u);
        const thick = lerp(0.062, 0.014, smooth(0, 0.6, v)) + ray(u) * lerp(0.055, 0.014, v) * (u < 0.06 ? 1.5 : 1);
        const wave = 0.035 * Math.sin(u * 5 + 1) * r + 0.1 * r * r;
        return [-0.07 + r * Math.cos(g), wave + h * thick, z0 + r * Math.sin(g) + curl];
      }),
      { a: "membrane", b: "ray", mix: (v, u) => 0.8 * smooth(0.12, 0.75, ray(u)) * (1 - 0.5 * v) + 0.5 * smooth(0.25, 0, v) },
    );
  },
  clubAntenna(m, a, b) {
    const l = dial(a, 0.6, 1.1, 1.7);
    const club = dial(b, 0.06, 0.14, 0.23);
    const n = Math.max(5, Math.round(8 * l));
    cuff(m, 0.075, 0.075, 0.08);
    m.add(egg([0.06, 0, 0], [0.1, 0.09, 0.09], m.n(10, 6), m.n(16, 8)), "soft");
    const curve = through([[0.08, 0, 0], [0.4 * l, 0, -0.06 * l], [0.75 * l, 0, 0.04 * l], [l, 0, 0.3 * l]]);
    // Beads that lengthen outwards.
    m.add(
      sweep(curve, (t) => {
        const q = (t * n) % 1;
        return lerp(0.052, 0.036, t) * (0.72 + 0.42 * Math.sin(Math.PI * clamp(q * 0.94 + 0.06)) ** 0.5);
      }, { steps: m.n(n * 7), round: m.n(12, 6), cap: 2 }),
      { a: "soft", b: "hornDark", mix: (s) => 0.35 + 0.65 * smooth(0.3, 0, Math.min((s * n) % 1, 1 - ((s * n) % 1))) },
    );
    const p = curve(1);
    const q = curve(0.97);
    const d = Math.hypot(p[0] - q[0], p[2] - q[2]);
    const on = (/** @type {number} */ k) => /** @type {V3} */ ([p[0] + ((p[0] - q[0]) / d) * k, 0, p[2] + ((p[2] - q[2]) / d) * k]);
    // The club: three leaves pressed into one bud.
    const long = 0.16 + club * 1.5;
    m.add(
      sweep(through([on(-0.02), on(long * 0.5), on(long)]), (t) => club * (0.32 + 0.68 * Math.sin(Math.PI * clamp(0.1 + 0.74 * t)) ** 0.9) * (1 - 0.13 * (0.5 + 0.5 * Math.cos(t * 6 * Math.PI)) ** 5 * smooth(0, 0.1, t)), { steps: m.n(30, 10), round: m.n(18, 8), cap: 5 }),
      { a: "hornDark", b: "horn", mix: (s) => 0.25 + 0.7 * s },
    );
  },
  featherAntenna(m, a, b) {
    const l = dial(a, 0.65, 1.1, 1.6);
    const wide = dial(b, 0.16, 0.34, 0.55);
    cuff(m, 0.075, 0.075, 0.08);
    m.add(egg([0.06, 0, 0], [0.11, 0.09, 0.09], m.n(10, 6), m.n(16, 8)), "soft");
    const curve = through([[0.06, 0, 0], [0.38 * l, 0, -0.02 * l], [0.75 * l, 0, 0.1 * l], [l, 0, 0.36 * l]]);
    m.add(sweep(curve, (t) => lerp(0.044, 0.016, t), { steps: m.n(24, 8), round: m.n(10, 6), cap: 2 }), "hornDark");
    const barbs = Math.round(15 * m.fine ** 0.5);
    for (let k = 0; k < barbs; k++) {
      const u = 0.17 + (0.82 * k) / (barbs - 1);
      const p = curve(u);
      const out = wide * Math.sin(Math.PI * (0.12 + 0.8 * ((u - 0.17) / 0.82))) ** 0.75;
      for (const side of [1, -1]) {
        m.add(
          sweep(through([p, [p[0] + 0.24 * out, side * 0.55 * out, p[2] + 0.12 * out], [p[0] + 0.7 * out, side * out, p[2] + 0.42 * out]]), (t) => lerp(0.021, 0.012, t) * (1 + 0.5 * Math.sin(Math.PI * t)), { steps: m.n(8, 3), round: m.n(7, 4), cap: 2 }),
          { a: "hornDark", b: "horn", mix: (s) => 0.2 + s },
        );
      }
    }
  },
};
