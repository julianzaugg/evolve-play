// @ts-check
// Horns, spines and antlers, drawn by code (clay.js). Each stands with x out of the skin and z ahead; `a` and `b` are its
// two dials, 0..1 with 0.5 as made.

import { clamp, dial, evenly, lerp, melted, scatter, smooth, surface, sweep, through } from "./clay.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * The roll of skin a hard part comes out of: spread at the foot to lie along the body, rolled over at the lip and tucked in
 * against the part. @param {Clay} m @param {number} ry the part's half width at the skin @param {number} rz and half length @param {number} h how high it stands
 */
export function cuff(m, ry, rz, h) {
  const r = Math.min(ry, rz);
  // [height in h, how far outside the part's edge in r]
  const line = through([[-0.85, 0, 0.12], [-0.5, 0, 0.26], [0.05, 0, 0.31], [0.6, 0, 0.24], [0.95, 0, 0.1], [0.88, 0, -0.04], [0.3, 0, -0.13]]);
  m.add(
    surface(m.n(12, 6), m.n(26, 10), (s, t) => {
      if (s === 0) return [-0.9 * h, 0, 0];
      const [x, , out] = line((s - 0.06) / 0.94);
      const a = t * 2 * Math.PI;
      if (s === 1) return [x * h, 0, 0];
      return [x * h, (ry + out * r) * Math.cos(a), (rz + out * r) * Math.sin(a)];
    }, { first: true, last: true }),
    { a: "skin", b: "soft", mix: (s) => 0.5 * smooth(0.35, 0.8, s) },
  );
}

/** Dark at the root, pale by the tip. @type {import("./clay.js").Coat} */
const HORN = { a: "hornDark", b: "horn", mix: (s) => smooth(0.02, 0.5, s) };

/** Growth rings: `n` plump swells round a horn, with a narrow furrow between each (0) and the next. */
const rings = (/** @type {number} */ t, /** @type {number} */ n) => Math.abs(Math.sin(Math.PI * t * n)) ** 0.55;

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const HORNS = {
  coneHorn(m, a, b) {
    const l = dial(a, 0.55, 0.92, 1.4);
    const back = dial(b, -0.2, 0.42, 0.9);
    cuff(m, 0.27, 0.3, 0.1);
    // Stout: a wide skirt of rough rings that draws in to a smooth point.
    m.add(sweep(through([[-0.08, 0, 0], [0.3 * l, 0, 0.05], [0.68 * l, 0, -0.1 * back * l], [l, 0, -0.52 * back * l]]), (t) => (0.27 * (1 - t) ** 1.02 + 0.035 * (1 - t) ** 6 + 0.035) * (1 + 0.17 * (rings(t, 11) - 1) * smooth(0.66, 0.3, t)), { steps: m.n(66, 20), round: m.n(22, 9), flat: () => 0.9 }), HORN);
  },
  curvedHorn(m, a, b) {
    const l = dial(a, 0.6, 1, 1.5);
    const curl = dial(b, 0.4, 1.35, 2.1);
    cuff(m, 0.17, 0.17, 0.1);
    // Out from the side of the head, then swept up: an arc that tightens.
    const bend = (/** @type {number} */ u) => curl * (0.15 * u + 1.05 * u * u);
    const pts = [/** @type {V3} */ ([-0.08, 0, 0])];
    for (let k = 0; k < 24; k++) {
      const p = pts[k];
      const g = bend(k / 24) - 0.25;
      pts.push([p[0] + (Math.cos(g) * 1.6 * l) / 24, 0, p[2] + (Math.sin(g) * 1.6 * l) / 24]);
    }
    m.add(sweep(through(pts), (t) => (0.17 * (1 - t) ** 0.7 + 0.022) * (1 + 0.15 * (rings(t, 22) - 1) * smooth(0.5, 0.32, t)), { steps: m.n(88, 24), round: m.n(18, 8) }), HORN);
  },
  ramHorn(m, a, b) {
    const turns = dial(a, 0.55, 0.98, 1.6);
    const thick = dial(b, 0.17, 0.235, 0.3);
    cuff(m, thick * 1.02, thick * 1.02, 0.1);
    // Up from the brow, back, down behind the cheek and forward again, winding outwards.
    const R = (/** @type {number} */ u) => 0.6 * (1 - 0.5 * u);
    const from = 0.9;
    const curve = evenly((u) => {
      const g = from + u * turns * 2 * Math.PI;
      return [-0.1 + 0.27 * (1 - Math.exp(-u * 9)) + 0.2 * u, R(u) * Math.sin(g) - R(0) * Math.sin(from), R(u) * Math.cos(g) - R(0) * Math.cos(from)];
    });
    const n = Math.round(15 * turns);
    m.add(
      sweep(curve, (t, g) => (thick * (1 - t) ** 0.62 + 0.03) * (1 + 0.24 * (rings(t, n) - 1) * smooth(1, 0.85, t)) * (1 + 0.07 * Math.cos(2 * g)), { steps: m.n(n * 8 + 6), round: m.n(18), cap: 3 }),
      { a: "hornDark", b: "horn", mix: (s) => (0.25 + 0.75 * smooth(0, 0.7, s)) * (0.25 + 0.75 * smooth(0.25, 0.75, rings(s, n))) },
    );
  },
  twistedHorn(m, a, b) {
    const h = dial(a, 0.8, 1.35, 1.9);
    const turns = dial(b, 0.8, 2, 3.2);
    cuff(m, 0.19, 0.19, 0.11);
    // The whole horn winds a little, and a keel runs round it.
    const curve = through(Array.from({ length: 22 }, (_, k) => {
      const u = k / 21;
      const w = 0.085 * smooth(0, 0.25, u) * (1 - 0.6 * u);
      const g = turns * 2 * Math.PI * u;
      return /** @type {V3} */ ([-0.12 + (h + 0.12) * u, w * Math.sin(g), w * Math.cos(g) - 0.12 * u * u * h]);
    }));
    m.add(
      sweep(curve, (t, g) => {
        const keel = Math.cos(g - turns * 2 * Math.PI * t);
        return (0.185 * (1 - t) ** 0.8 + 0.024) * (0.84 + 0.34 * smooth(0.1, 1, keel) + 0.1 * smooth(0.3, 1, -keel));
      }, { steps: m.n(64), round: m.n(24) }),
      { a: "hornDark", b: "horn", mix: (s, t) => smooth(0, 0.75, s) * 0.8 + 0.4 * smooth(0.2, 1, Math.cos(2 * Math.PI * (t - turns * s))) },
    );
  },
  antler(m, a, b) {
    const h = dial(a, 0.7, 1, 1.4);
    const tines = Math.round(dial(b, 1, 4, 6));
    const beam = through([[-0.07, 0, 0], [0.14, 0.02, -0.05], [0.42, 0.13, -0.2], [0.74, 0.27, -0.17], [1.02, 0.34, 0.03], [1.2, 0.33, 0.24]]);
    /** @type {import("./clay.js").Lump[]} */
    const lumps = [];
    /** @param {(t: number) => V3} c @param {number} n @param {(t: number) => number} r @param {number} melt */
    const chain = (c, n, r, melt) => {
      for (let k = 0; k < n; k++) lumps.push({ from: c(k / n), to: c((k + 1) / n), r: r(k / n), end: r((k + 1) / n), melt: k ? 0 : melt });
    };
    const tall = (/** @type {(t: number) => V3} */ c) => (/** @type {number} */ t) => {
      const p = c(t);
      return /** @type {V3} */ ([p[0] > 0 ? p[0] * h : p[0], p[1], p[2]]);
    };
    const thick = (/** @type {number} */ t) => lerp(0.098, 0.034, t ** 1.15);
    chain(tall(beam), 20, thick, 0);
    // Tines leave the front of the beam and curve up; the last one forks its end.
    const places = [[0.17, 0.42], [0.4, 0.34], [0.58, 0.36], [0.76, 0.3], [0.88, 0.22], [0.3, 0.26]].slice(0, tines);
    places.forEach(([u, l], k) => {
      const p = beam(u);
      const out = k % 2 ? 0.16 : 0.02;
      const back = k === 3 ? -1 : 1;
      chain(tall(through([p, [p[0] + 0.16 * l, p[1] + out * l, p[2] + back * 0.5 * l], [p[0] + 0.62 * l, p[1] + 1.6 * out * l, p[2] + back * 0.88 * l], [p[0] + 1.15 * l, p[1] + 1.7 * out * l, p[2] + back * 0.92 * l]])), 9, (t) => lerp(thick(u) * 0.8, 0.026, t), 0.07);
    });
    // The burr: a knobbled ring where the bone leaves the skin.
    for (let k = 0; k < 10; k++) {
      const g = (k / 10) * 2 * Math.PI;
      lumps.push({ from: [0.075, 0.095 * Math.cos(g), 0.095 * Math.sin(g)], r: 0.042 + 0.012 * scatter(k), melt: 0.03 });
    }
    m.add(melted(lumps, m.n(84, 34)), { a: "hornDark", b: "bone", mix: (_s, _t, p) => 0.25 + 0.75 * smooth(0.02, 0.5 * h, p[0]) });
    cuff(m, 0.1, 0.1, 0.07);
  },
  tallSpine(m, a, b) {
    const l = dial(a, 0.55, 1, 1.55);
    const back = dial(b, 0.1, 0.55, 1.1);
    cuff(m, 0.1, 0.19, 0.09);
    m.add(
      sweep(through([[-0.08, 0, 0.02], [0.32 * l, 0, 0.03], [0.78 * l, 0, -0.16 * back * l], [1.12 * l, 0, -0.66 * back * l]]), (t, g) => (0.16 * (1 - t) ** 0.8 + 0.02 + 0.05 * (1 - t) ** 6) * (1 - 0.16 * smooth(0.6, 1, Math.cos(4 * g + Math.PI)) * (1 - t)), { steps: m.n(26), round: m.n(24), flat: (t) => lerp(0.46, 0.85, t * t) }),
      HORN,
    );
  },
  thorn(m, a, b) {
    const l = dial(a, 0.3, 0.46, 0.7);
    const hook = dial(b, 0.1, 0.62, 1.15);
    // A rose's: a broad foot drawn straight up into a short thick hook.
    cuff(m, 0.145, 0.215, 0.075);
    m.add(
      sweep(through([[-0.08, 0, 0.02], [0.34 * l, 0, 0.02 - 0.05 * hook * l], [0.78 * l, 0, -0.3 * hook * l], [0.92 * l, 0, -0.78 * hook * l]]), (t, g) => (0.21 * (1 - t) ** 1.15 + 0.03 * (1 - t) + 0.014) * (1 + 0.1 * (1 - t) * Math.cos(g) ** 2), { steps: m.n(22, 9), round: m.n(20, 9), flat: (t) => lerp(0.72, 0.9, t) }),
      { a: "hornDark", b: "horn", mix: (s) => 0.25 + 0.65 * smooth(0.05, 0.5, s) * smooth(1.05, 0.8, s) },
    );
  },
  spineCluster(m, a, b) {
    const l = dial(a, 0.35, 0.62, 1);
    const n = Math.round(dial(b, 8, 17, 28));
    /** @type {import("./clay.js").Lump[]} */
    const lumps = [{ from: [-0.12, 0, 0], r: [0.24, 0.42, 0.42] }];
    for (let k = 0; k < n; k++) {
      // Spread evenly over a dome, the middle ones longest.
      const up = 1 - (0.86 * (k + 0.5)) / n;
      const g = k * 2.39996;
      const r = Math.sqrt(1 - up * up);
      const d = /** @type {V3} */ ([up, r * Math.cos(g), r * Math.sin(g)]);
      const foot = /** @type {V3} */ ([-0.12 + 0.22 * d[0], 0.36 * d[1], 0.36 * d[2]]);
      const long = l * (0.62 + 0.38 * up) * (0.82 + 0.3 * scatter(k));
      const thick = lerp(0.062, 0.05, clamp((n - 8) / 20));
      const at = (/** @type {number} */ q) => /** @type {V3} */ ([foot[0] + d[0] * q, foot[1] + d[1] * q, foot[2] + d[2] * q]);
      lumps.push({ from: at(-0.02), to: at(0.075), r: thick * 1.5, end: thick * 1.12, melt: 0.07 });
      m.add(sweep(through([at(0), at(0.4 * long), [at(long)[0], at(long)[1], at(long)[2] - 0.12 * long]]), (t) => thick * (1 - t) ** 0.8 + 0.012, { steps: m.n(8, 4), round: m.n(9, 5), cap: 2 }), { a: "horn", b: "hornDark", mix: (s) => smooth(0.3, 1, s) });
    }
    m.add(melted(lumps, m.n(44, 22)), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.8 * smooth(-0.05, 0.14, p[0]) });
  },
};
