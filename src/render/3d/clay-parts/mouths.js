// @ts-check
// Mouths and the claw, drawn by code (clay.js). A mouth faces along x with z up, its hinge at the origin and about 1
// across, as the mouth rigblocks are; the pincer reaches along x from its socket, as the pincer rigblock does.

import { bump, clamp, dial, egg, lerp, melted, peg, relief, slab, smooth, surface, sweep, through } from "./clay.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** A row of values through marks, by share of the way. @param {[number, number][]} marks @returns {(s: number) => [number, number]} */
function line(marks) {
  const c = through(marks.map(([x, z]) => /** @type {V3} */ ([x, 0, z])));
  return (s) => {
    const p = c(s);
    return [p[0], p[2]];
  };
}

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const MOUTHS = {
  beak(m, a, b) {
    const l = dial(a, 0.72, 1, 1.42);
    const hook = dial(b, 0.15, 1, 1.9);
    const jaw = m.bone({ name: "jaw", pivot: [0, 0, 0], axis: [0, 1, 0], angle: 0.55, port: "open" });
    /** Where a section is cut flat along the gape. @param {number} g the angle from up @param {number} cut how far down the flat is @param {number} way 1 cut below, -1 above */
    const flatCut = (g, cut, way) => {
      const c = -way * Math.cos(g);
      // A soft corner between the round side and the flat.
      return c <= 0.001 ? 1 : 1 / ((1 + (c / cut) ** 7) ** (1 / 7));
    };
    const x = (/** @type {number} */ q) => q * l;
    const upper = through([[-0.16, 0, 0.13], [x(0.2), 0, 0.14], [x(0.5), 0, 0.105], [x(0.74), 0, 0.02], [x(0.88), 0, -0.1 * hook], [x(0.92), 0, -0.13 - 0.12 * hook]]);
    const high = (/** @type {number} */ t) => 0.36 * (1 - t) ** 0.62 + 0.035 - 0.045 * t;
    m.add(
      relief(
        sweep(upper, (t, g) => high(t) * flatCut(g, lerp(0.42, 0.75, t), 1) * (1 + 0.1 * bump(Math.cos(g), 1, 0.12) * smooth(0, 0.3, t)), { steps: m.n(44, 16), round: m.n(36, 14), flat: (t) => lerp(1.22, 0.72, smooth(0, 0.8, t)) }),
        // Nostrils, and the line where the cere ends.
        (p) => -0.055 * Math.exp(-(((p[0] - 0.2 * l) / 0.05) ** 2 + ((p[2] - 0.3) / 0.03) ** 2)) - 0.014 * bump(p[0], 0.31 * l + 0.4 * (p[2] - 0.2), 0.022),
      ),
      { a: "horn", b: "hornDark", mix: (s, _t, p) => 0.85 * smooth(0.62, 1, s) + 0.95 * Math.exp(-(((p[0] - 0.2 * l) / 0.045) ** 2 + ((p[2] - 0.29) / 0.032) ** 2)) + 0.35 * bump(p[0], 0.31 * l + 0.4 * (p[2] - 0.2), 0.022) },
    );
    const under = through([[-0.16, 0, -0.1], [x(0.2), 0, -0.115], [x(0.48), 0, -0.1], [x(0.68), 0, -0.06], [x(0.76), 0, -0.035]]);
    m.add(
      sweep(under, (t, g) => (0.27 * (1 - t) ** 0.6 + 0.03) * flatCut(g, lerp(0.3, 0.5, t), -1), { steps: m.n(30, 12), round: m.n(30, 12), flat: (t) => lerp(1.5, 0.95, smooth(0, 0.8, t)) }),
      { a: "horn", b: "hornDark", mix: (s) => 0.6 * smooth(0.6, 1, s) + 0.15 },
      jaw,
    );
    // Inside: the palate, the tongue and the throat.
    m.add(egg([0.12 * l, 0, 0.0], [0.42 * l, 0.27, 0.05], m.n(8, 5), m.n(18, 8)), { a: "throat", b: "gum", mix: (_s, _t, p) => smooth(0, 0.4, p[0]) });
    m.add(sweep(through([[-0.05, 0, -0.05], [0.25 * l, 0, -0.035], [0.52 * l, 0, -0.045]]), (t) => 0.12 * (1 - 0.6 * t ** 2), { steps: m.n(14, 6), round: m.n(14, 7), flat: () => 1.0, side: [0, 0, 1] }), "tongue", jaw);
  },

  grindingMouth(m, a, b) {
    const wide = dial(a, 0.5, 0.62, 0.76);
    const long = dial(b, 0.62, 0.8, 1.06);
    const jaw = m.bone({ name: "jaw", pivot: [-0.02, 0, 0], axis: [0, 1, 0], angle: 0.5, port: "open" });
    const back = -0.08;
    const half = 1.72;
    /** The lips from above: a blunt U. `g` the way round from straight ahead. @param {number} g @param {number} k how far out from the back's middle @param {number} [size] @returns {[number, number]} */
    const plan = (g, k, size = 1) => {
      const c = Math.cos(g);
      const s = Math.sin(g);
      const x = c > 0 ? c ** 0.72 * (long - 0.02) * size : c * 0.25;
      return [back + 0.05 + k * (x + 0.02), k * wide * size * Math.sign(s) * Math.abs(s) ** 0.72];
    };
    /** How near a place is to the mouth's corner, where the two lips are one. */
    const corner = (/** @type {number} */ g) => smooth(0.75, 1.32, Math.abs(g));
    // From the crown down over the muzzle, round the lip and in to the palate: how far out, and how high.
    const over = line([[0, 0.44], [0.3, 0.435], [0.58, 0.41], [0.8, 0.345], [0.93, 0.24], [0.955, 0.135], [1.045, 0.07], [1.04, 0.004], [0.95, -0.004], [0.87, 0.035], [0.8, 0.09], [0.62, 0.17], [0.3, 0.2], [0, 0.2]]);
    const below = line([[0, -0.42], [0.3, -0.415], [0.56, -0.39], [0.76, -0.33], [0.89, -0.23], [0.905, -0.135], [1.0, -0.07], [1.0, 0.0], [0.91, 0.006], [0.84, -0.035], [0.78, -0.08], [0.6, -0.14], [0.3, -0.16], [0, -0.16]]);
    // At the corners there are no lips: the cheek runs straight from one jaw to the other.
    const overCheek = line([[0, 0.44], [0.3, 0.435], [0.6, 0.41], [0.82, 0.34], [0.94, 0.23], [0.975, 0.13], [0.985, 0.05], [0.98, -0.012], [0.93, -0.012], [0.87, 0.035], [0.8, 0.09], [0.62, 0.17], [0.3, 0.2], [0, 0.2]]);
    const belowCheek = line([[0, -0.42], [0.3, -0.415], [0.58, -0.39], [0.8, -0.33], [0.93, -0.23], [0.975, -0.135], [0.985, -0.06], [0.98, 0.006], [0.92, 0.004], [0.84, -0.035], [0.78, -0.08], [0.6, -0.14], [0.3, -0.16], [0, -0.16]]);
    const lipless = (/** @type {number} */ g) => smooth(0.7, 1.12, Math.abs(g));
    /** Where along the row the lip's crest is. */
    const crest = 0.565;
    const lip = (/** @type {number} */ s) => bump(s, crest, 0.13);
    /** @param {(s: number) => [number, number]} rows @param {(s: number) => [number, number]} cheek @param {number} size @param {(g: number, s: number) => number} lift */
    const shell = (rows, cheek, size, lift) =>
      surface(m.n(54, 20), m.n(46, 16), (s, t) => {
        const g = (t - 0.5) * 2 * half;
        const [p, q] = [rows(s), cheek(s)];
        const c = lipless(g);
        const [x, y] = plan(g, lerp(p[0], q[0], c), lerp(size, 1, c));
        return [x, y, lerp(p[1], q[1], c) + lift(g, s) * (1 - c)];
      }, { wrap: false });
    const nostril = (/** @type {V3} */ p) => {
      const d = ((Math.abs(p[1]) - 0.22 * (wide / 0.62)) / 0.055) ** 2 + ((p[2] - 0.29) / 0.042) ** 2;
      return d + 12 * smooth(0.6, 0.4, p[0] / long);
    };
    const top = relief(
      shell(over, overCheek, 1, (g, s) => -0.03 * Math.cos(g) * smooth(0.12, 0.35, s) * smooth(0.5, 0.36, s) + 0.012 * lip(s) * bump(g, 0, 0.16) - 0.012 * lip(s) * smooth(0.2, 0.7, Math.abs(g)) * smooth(1.4, 0.9, Math.abs(g))),
      (p, s) => {
        if (s > 0.5) return 0;
        const d = nostril(p);
        // Raised wings round each nostril, folds of the lip, and a dimple at the corner.
        return 0.065 * Math.exp(-d * 0.2) - 0.115 * Math.exp(-d);
      },
    );
    /** Lips fading to cream, and gum inside that darkens to the throat. @type {import("./clay.js").Coat} */
    const coat = {
      a: "skin", b: "soft", mix: (s, t, p) => 0.9 * smooth(0.36, 0.5, s) * (1 - lipless((t - 0.5) * 2 * half)) + 0.35 * smooth(0.15, 0.6, p[0]),
      lined: { from: 0.62, coat: { a: "gum", b: "throat", mix: (s, _t, p) => smooth(0.4, 0.05, p[0]) * smooth(0.62, 0.75, s) } },
    };
    /** At the corners each lip goes half way with the other, so they stay one and the cheek stretches. */
    const shared = (/** @type {number} */ s, /** @type {number} */ t) => 0.5 * corner((t - 0.5) * 2 * half) * smooth(0.12, crest - 0.06, s) * smooth(0.95, crest + 0.08, s);
    m.add(top, coat, jaw, shared);
    // The dark of each nostril, at the bottom of its pit.
    for (const side of [1, -1]) {
      let [best, at] = [9, /** @type {V3} */ ([0, 0, 0])];
      for (let v = 0; v < top.position.length; v += 3) {
        if (top.at[(v / 3) * 2] > 0.5 || top.position[v + 1] * side < 0) continue;
        const p = /** @type {V3} */ ([top.position[v], top.position[v + 1], top.position[v + 2]]);
        if (nostril(p) < best) [best, at] = [nostril(p), p];
      }
      m.add(egg([at[0] - 0.012, at[1], at[2] - 0.006], [0.024, 0.042, 0.026], m.n(8, 5), m.n(14, 7)), "throat");
    }
    const low = relief(shell(below, belowCheek, 0.965, (g, s) => 0.03 * Math.cos(g) * smooth(0.1, 0.3, s) * smooth(0.5, 0.36, s)), (p, s) => (s > 0.5 ? 0 : 0.03 * Math.exp(-(((p[0] - long * 0.9) / 0.16) ** 2) - (p[1] / 0.16) ** 2 - ((p[2] + 0.27) / 0.1) ** 2)));
    m.add(low, coat, jaw, (s, t) => 1 - shared(s, t));
    // The back of the throat.
    m.add(slab(m.n(4, 2), m.n(20, 8), (r, t, h) => [back + 0.02 + h * 0.02, wide * 0.92 * r * Math.cos(t * 2 * Math.PI), 0.02 + 0.33 * r * Math.sin(t * 2 * Math.PI)], 1), "throat");
    // Broad pegs of teeth: cutters in front, grinders behind the corner.
    const teeth = 9;
    for (const [row, size, bone, k] of /** @type {const} */ ([[1, 1, 0, 0.79], [-1, 0.965, 1, 0.775]])) {
      for (let i = 0; i < teeth; i++) {
        const u = i / (teeth - 1) - 0.5;
        const g = u * 2 * 1.13;
        const [x, y] = plan(g, k, size);
        const front = smooth(0.75, 0.2, Math.abs(g));
        const w = (0.073 + 0.012 * front) * (wide / 0.62);
        const h = lerp(0.072, 0.098, front);
        // Set square to the arch: turned with the way round.
        const face = Math.atan2(Math.sign(g) * Math.abs(Math.sin(g)) ** 0.8 * long, Math.cos(g) * wide);
        const tooth = peg([0, 0, 0], [lerp(0.066, 0.036, front), w, h], 0.55, m.n(9, 5), m.n(14, 8));
        for (let v = 0; v < tooth.position.length; v += 3) {
          const [px, py, pz] = [tooth.position[v], tooth.position[v + 1], tooth.position[v + 2]];
          tooth.position[v] = x + px * Math.cos(face) - py * Math.sin(face);
          tooth.position[v + 1] = y + px * Math.sin(face) + py * Math.cos(face);
          tooth.position[v + 2] = (row > 0 ? 0.052 : -0.064) + pz;
        }
        m.add(tooth, { a: "tooth", b: "gum", mix: (_s, _t, p) => 0.35 * smooth(0.07, 0.13, Math.abs(p[2])) }, bone ? jaw : 0);
      }
    }
    m.add(
      relief(sweep(through([[-0.05, 0, -0.12], [0.3 * long, 0, -0.085], [0.66 * long, 0, -0.1]]), (t) => 0.095 * (0.9 + 0.25 * Math.sin(Math.PI * t)), { steps: m.n(18, 7), round: m.n(20, 8), flat: () => 2.35 * (wide / 0.62) }), (p) => (p[2] > -0.1 ? -0.022 * bump(p[1], 0, 0.03) : 0)),
      "tongue",
      jaw,
    );
  },
};

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const CLAWS = {
  pincer(m, a, b) {
    const l = dial(a, 0.3, 0.43, 0.66);
    const fat = dial(b, 0.78, 1, 1.3);
    // The palm swells from a short collar at the socket, with a knobbly back.
    /** @type {import("./clay.js").Lump[]} */
    const lumps = [
      { from: [0.03, 0, 0], r: [0.12, 0.155, 0.155] },
      { from: [0.32, 0, -0.01], r: [0.3, 0.17 * fat, 0.235 * fat], melt: 0.1 },
      { from: [0.53, 0, -0.07 * fat], r: [0.17, 0.125 * fat, 0.14 * fat], melt: 0.09 },
      { from: [0.55, 0, 0.11 * fat], r: [0.1, 0.11 * fat, 0.095 * fat], melt: 0.06 },
    ];
    for (const [x, y, z, r] of [[0.2, 0.05, 0.2, 0.042], [0.36, -0.05, 0.225, 0.05], [0.5, 0.05, 0.19, 0.04], [0.29, 0.15, 0.07, 0.04], [0.43, 0.135, 0.12, 0.034], [0.42, 0.15, -0.04, 0.036], [0.29, -0.15, 0.07, 0.04], [0.43, -0.135, 0.12, 0.034], [0.42, -0.15, -0.04, 0.036]]) lumps.push({ from: [x, y * fat, z * fat], r, melt: 0.03 });
    m.add(melted(lumps, m.n(56, 24)), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.75 * smooth(0.12, 0.5, p[0]) });
    const teeth = 4;
    /** @param {(t: number) => V3} curve @param {number} r @param {number} way which way its biting edge faces */
    const finger = (curve, r, way) =>
      sweep(curve, (t, g) => {
        const edge = smooth(0.3, 0.95, way * Math.cos(g));
        const tooth = Math.abs(Math.sin(Math.PI * clamp((t - 0.24) / 0.62) * teeth)) ** 1.2 * smooth(0.2, 0.28, t) * smooth(0.92, 0.84, t);
        return (r * (1 - t) ** 0.62 + 0.028) * (1 + edge * (0.42 * tooth - 0.08));
      }, { steps: m.n(44, 16), round: m.n(18, 8), flat: (t) => lerp(0.86, 0.75, t) });
    const coat = /** @type {import("./clay.js").Coat} */ ({ a: "horn", b: "hornDark", mix: (s) => 0.25 + 0.75 * smooth(0.25, 0.75, s) });
    const f = fat;
    m.add(finger(through([[0.5, 0, -0.1 * f], [0.5 + 0.42 * l, 0, -0.2 * f], [0.5 + 0.86 * l, 0, -0.15 * f], [0.5 + 1.12 * l, 0, -0.02]]), 0.105 * f, 1), coat);
    const grip = m.bone({ name: "digit.0.0", pivot: [0.56, 0, 0.12 * f], axis: [0, 1, 0], angle: -0.5, port: "open" });
    m.add(finger(through([[0.54, 0, 0.12 * f], [0.54 + 0.4 * l, 0, 0.215 * f], [0.54 + 0.86 * l, 0, 0.155 * f], [0.54 + 1.08 * l, 0, 0.03]]), 0.1 * f, -1), coat, grip);
    // The knuckle it turns on.
    m.add(egg([0.56, 0, 0.12 * f], [0.09 * f, 0.118 * f, 0.09 * f], m.n(10, 6), m.n(16, 8)), "horn", grip);
  },
};
