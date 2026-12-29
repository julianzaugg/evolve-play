// @ts-check
// Mouths that bite flesh, drawn by code: the fanged jaw and its variants, each the muzzle of jaws.js with other numbers.

import { bump, dial, scatter, smooth } from "./clay.js";
import { graph } from "./clay-kit.js";
import { wetNose } from "./noses.js";
import { gumRidge, muzzle, nostrils, tongue, toothRow } from "./jaws.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * A cat's or a dog's jaw: jowls that hang over a tucked chin, a fang down each side, a snarl.
 * @param {Clay} m @param {{ long: number, fang: number, curl?: number, gape?: number, jowl?: number, high?: number, chin?: number }} o `jowl` how full over the fangs; `high` how deep the face; `chin` how deep under the lower lip
 */
function fanged(m, { long, fang, curl = 0.22, gape = 0.74, jowl = 1, high = 1, chin = 0 }) {
  const canine = 0.34;
  const k = long / 0.8;
  const l = muzzle(m, {
    plan: [[long, 0], [long * 0.97, 0.15], [long * 0.82, 0.285], [long * 0.55, 0.345], [0.24, 0.4], [0.05, 0.455], [-0.08, 0.47]],
    corner: 0.74,
    ridge: graph([[-0.08, 0.5 * high], [0.12, 0.47 * high], [long * 0.55, 0.36 * high], [long * 0.86, 0.31], [long, 0.27]]),
    keel: graph([[-0.08, -0.43], [0.15, -0.4], [long * 0.5, -0.31 - 0.5 * chin], [long * 0.8, -0.29 - chin], [long, -0.27 - chin]]),
    line: graph([[0, 0.0], [0.12, -0.01], [0.34, -0.045], [0.55, 0.0], [0.72, 0.05], [0.85, 0.04]]),
    front: 0.26,
    square: [0.78, 0.8],
    upper: { thick: 0.05, hang: (h) => 0.035 + 0.035 * bump(h, 0.34, 0.2) - 0.03 * bump(h, 0, 0.05), full: (h) => 0.075 * jowl * bump(h, 0.27, 0.2) },
    // The lower lip folds in under each fang.
    lower: { thick: 0.042, inset: (h) => 0.055 * smooth(0.6, 0.4, h) + 0.055 * bump(h, canine, 0.075) + 0.02 * smooth(0.2, 0, h), hang: () => -0.02, full: (h) => 0.035 * bump(h, 0, 0.22) },
    gape,
    snarl: { up: (h) => 0.12 * bump(h, 0.36, 0.26) + 0.045 * bump(h, 0, 0.16), down: (h) => 0.055 * bump(h, 0.12, 0.35), wrinkle: 0.02, reach: 0.85 },
    dent: (p, h) => -0.03 * bump(p[1], 0, 0.022) * smooth(0.2, 0.06, h) * smooth(0.2, 0.1, p[2]) + 0.018 * bump(p[0], 0.3 * long, 0.08) * smooth(0.55, 0.7, h),
    palate: 0.2,
  });
  gumRidge(m, l, { way: 1, to: 0.62, r: 0.042 });
  gumRidge(m, l, { way: -1, to: 0.62, r: 0.036 });
  toothRow(m, l, 1, [
    { at: 0.055, long: 0.075, thick: 0.037, blunt: 0.6 }, { at: 0.165, long: 0.085, thick: 0.04, blunt: 0.5 },
    { at: canine - 0.015, long: fang, thick: Math.min(0.075, 0.042 + 0.1 * fang), deep: -0.03, lean: 0.18, curl, flat: 0.88 },
    { at: 0.445, long: 0.085, thick: 0.046 * k, flat: 1.25 }, { at: 0.545, long: 0.09, thick: 0.05 * k, flat: 1.3 },
  ]);
  const under = Math.min(fang, 0.25);
  toothRow(m, l, -1, [
    { at: 0.055, long: 0.06, thick: 0.032, blunt: 0.6 }, { at: 0.15, long: 0.065, thick: 0.032, blunt: 0.6 },
    { at: 0.25, long: 0.12 + 0.35 * under, thick: 0.038 + 0.06 * under, lean: 0.1, curl: 0.2, flat: 0.9 },
    { at: 0.415, long: 0.065, thick: 0.042 * k, flat: 1.25 }, { at: 0.515, long: 0.075, thick: 0.046 * k, flat: 1.3 },
  ]);
  tongue(m, l.jaw, { long: long * 0.74, wide: 0.17, thick: 0.065, z: -0.04 });
  wetNose(m, [long - 0.015, 0, 0.245], 0.15, { up: 0.035 });
}

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const CARNIVORES = {
  fangedJaw(m, a, b) {
    fanged(m, { long: dial(a, 0.62, 0.8, 1.06), fang: dial(b, 0.13, 0.25, 0.4) });
  },

  // A sabre-toothed cat's: a short deep face, two blades down past the chin, and a gape to clear them.
  sabreJaw(m, a, b) {
    fanged(m, { long: 0.7, fang: dial(a, 0.42, 0.62, 0.92), curl: dial(b, 0.08, 0.3, 0.55), gape: 1.0, jowl: 1.35, high: 1.12, chin: 0.05 });
  },

  // A crocodile's: a long low snout, conical teeth all down it, and no lips to hide them.
  longSnout(m, a, b) {
    const long = dial(a, 1.0, 1.4, 1.85);
    const size = dial(b, 0.6, 1, 1.5);
    const tip = 0.17;
    // The lip line rises and falls, and the teeth are longest where it bulges.
    const wave = (/** @type {number} */ h) => Math.cos((h - 0.13) * 2 * Math.PI * 2.6);
    const l = muzzle(m, {
      plan: [[long, 0], [long - 0.03, tip * 0.72], [long - 0.15, tip * 1.05], [long - 0.33, tip * 0.86], [long * 0.55, tip * 1.05], [0.3, 0.29], [0.08, 0.42], [-0.08, 0.46]],
      corner: 0.84,
      ridge: graph([[-0.08, 0.44], [0.12, 0.4], [0.38, 0.24], [long * 0.6, 0.155], [long - 0.3, 0.14], [long - 0.12, 0.19], [long, 0.15]]),
      keel: graph([[-0.08, -0.36], [0.15, -0.3], [0.42, -0.17], [long * 0.65, -0.125], [long - 0.1, -0.15], [long, -0.12]]),
      line: (h) => -0.022 * wave(h) * smooth(0.8, 0.6, h) + 0.05 * smooth(0.72, 0.9, h),
      front: 0.14,
      square: [0.85, 0.85],
      upper: { thick: 0.034, hang: () => 0.004 },
      lower: { thick: 0.032, inset: () => 0.022 },
      gape: 0.62,
      snarl: { up: (h) => 0.035 * smooth(0.75, 0.5, h), down: (h) => 0.03 * smooth(0.75, 0.5, h), reach: 0.5 },
      // Two rows of knobs down the snout.
      dent: (p) => 0.014 * Math.max(0, Math.sin(p[0] * 24)) * smooth(0.25, 0.4, p[0]) * smooth(long - 0.25, long - 0.45, p[0]) * bump(Math.abs(p[1]), 0.08, 0.05),
      palate: 0.09,
      soft: 0.6,
    });
    const n = Math.round(long * 7.5);
    for (const way of [1, -1]) {
      toothRow(m, l, way, Array.from({ length: n }, (_, i) => {
        const at = 0.05 + ((i + (way < 0 ? 0.5 : 0)) / n) * 0.7;
        const big = (0.65 + 0.42 * way * wave(at) + 0.12 * scatter(i, way)) * size * (way > 0 ? 1 : 0.62);
        return { at, long: 0.045 + 0.085 * big, thick: 0.026 + 0.012 * big, deep: way > 0 ? -0.06 : -0.088, lean: way > 0 ? 0.3 : 0.42, curl: way > 0 ? 0.12 : 0.05, flat: 1, blunt: 0.15 };
      }));
    }
    tongue(m, l.jaw, { long: long * 0.62, wide: 0.11, thick: 0.035, z: -0.03, lift: 0.0 });
    nostrils(m, [long - 0.12, 0.055, 0.172], [0.3, 0.3, 1], 0.04, { mound: 0.8, long: 1.5, tilt: [1, -0.5, 0] });
  },

  // A bulldog's: half as long, very wide, all jowl, with the lower jaw and its fangs out in front.
  underbiteJaw(m, a, b) {
    const jut = dial(a, 0.05, 0.12, 0.21);
    const fang = dial(b, 0.1, 0.19, 0.32);
    const long = 0.5;
    const l = muzzle(m, {
      plan: [[long, 0], [long * 0.98, 0.16], [long * 0.84, 0.33], [long * 0.55, 0.45], [0.12, 0.5], [0.0, 0.5], [-0.08, 0.49]],
      corner: 0.78,
      ridge: graph([[-0.08, 0.5], [0.12, 0.5], [0.3, 0.43], [long, 0.38]]),
      keel: graph([[-0.08, -0.42], [0.15, -0.42], [0.45, -0.36], [long + jut, -0.31]]),
      line: graph([[0, 0.05], [0.2, 0.04], [0.45, -0.05], [0.62, -0.1], [0.8, -0.02], [0.9, 0.0]]),
      front: 0.2,
      square: [0.66, 0.66],
      // The jowls hang over the corners of the mouth, and part in the middle.
      upper: { thick: 0.056, hang: (h) => 0.02 + 0.11 * bump(h, 0.5, 0.2) - 0.05 * bump(h, 0, 0.08), full: (h) => 0.13 * bump(h, 0.42, 0.24) },
      lower: { thick: 0.055, inset: (h) => -jut * smooth(0.5, 0.26, h) + 0.05 * bump(h, 0.58, 0.16), hang: (h) => -0.02 * smooth(0.5, 0.2, h), full: (h) => 0.03 * bump(h, 0, 0.25) },
      gape: 0.7,
      snarl: { up: (h) => 0.09 * bump(h, 0.42, 0.24) + 0.03 * bump(h, 0, 0.2), down: (h) => 0.05 * bump(h, 0, 0.35), wrinkle: 0.028, reach: 0.9 },
      dent: (p, h) => -0.035 * bump(p[1], 0, 0.025) * smooth(0.25, 0.08, h) * smooth(0.26, 0.16, p[2]) - 0.028 * bump(p[2] + 0.55 * Math.abs(p[1]), 0.43, 0.03) * smooth(0.1, 0.25, Math.abs(p[1])),
      palate: 0.18,
    });
    gumRidge(m, l, { way: 1, to: 0.6, r: 0.044 });
    gumRidge(m, l, { way: -1, to: 0.6, r: 0.042 });
    toothRow(m, l, 1, [{ at: 0.06, long: 0.06, thick: 0.036, blunt: 0.7 }, { at: 0.18, long: 0.065, thick: 0.038, blunt: 0.7 }, { at: 0.31, long: 0.1, thick: 0.045 }, { at: 0.44, long: 0.06, thick: 0.045, flat: 1.2 }, { at: 0.55, long: 0.06, thick: 0.045, flat: 1.2 }]);
    toothRow(m, l, -1, [
      { at: 0.05, long: 0.055, thick: 0.034, blunt: 0.8 }, { at: 0.14, long: 0.055, thick: 0.034, blunt: 0.8 },
      { at: 0.27, long: fang, thick: 0.045 + 0.09 * fang, deep: -0.045, lean: 0.12, curl: 0.12, flat: 0.95, blunt: 0.4 },
      { at: 0.45, long: 0.06, thick: 0.045, flat: 1.2 },
    ]);
    tongue(m, l.jaw, { long: long * 0.95, wide: 0.22, thick: 0.065, z: -0.05 });
    wetNose(m, [long - 0.03, 0, 0.32], 0.15, { up: 0.03 });
  },

  // An anglerfish's: an upturned gape as wide as the head, thin lips, and needles standing outside them.
  needleMaw(m, a, b) {
    const size = dial(a, 0.55, 1, 1.6);
    const up = dial(b, 0.02, 0.17, 0.3);
    const l = muzzle(m, {
      plan: [[0.46, 0], [0.44, 0.19], [0.35, 0.37], [0.18, 0.49], [0.04, 0.52], [-0.03, 0.51], [-0.08, 0.5]],
      corner: 0.87,
      ridge: graph([[-0.08, 0.5], [0.1, 0.5], [0.3, 0.44], [0.46, 0.33]]),
      keel: graph([[-0.08, -0.5], [0.1, -0.53], [0.3, -0.45], [0.5, -0.28]]),
      line: graph([[0, up], [0.3, up * 0.8], [0.65, -up * 0.3], [0.88, -up * 1.1], [1, -up * 1.1]]),
      front: 0.24,
      square: [0.8, 0.85],
      upper: { thick: 0.036, hang: () => 0.02 },
      lower: { thick: 0.042, inset: (h) => -0.055 * smooth(0.8, 0.45, h), hang: () => 0 },
      gape: 0.95,
      snarl: { up: (h) => 0.05 * smooth(0.85, 0.5, h), down: (h) => 0.05 * smooth(0.85, 0.5, h), reach: 0.5 },
      // A heavy chin.
      dentLow: (p, h) => 0.04 * bump(p[2], -0.36, 0.09) * smooth(0.9, 0.4, h),
      palate: 0.24,
    });
    const n = 9;
    for (const way of [1, -1]) {
      toothRow(m, l, way, Array.from({ length: n }, (_, i) => {
        const at = 0.045 + ((i + (way < 0 ? 0.45 : 0)) / n) * 0.76;
        const long = (0.13 + 0.2 * scatter(i, way > 0 ? 3 : 8) * smooth(0.95, 0.5, at)) * size;
        return { at, long, thick: 0.02 + 0.035 * long, deep: way > 0 ? -0.075 : -0.05, lean: 0.24, curl: 0.24, flat: 1, blunt: 0.05 };
      }));
    }
    tongue(m, l.jaw, { long: 0.34, wide: 0.2, thick: 0.05, z: -0.06 });
  },
};
