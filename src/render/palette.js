// @ts-check
// One creature palette for every backend, as HSL triples (degrees, 0..1, 0..1).
// The 2D renderer turns these into CSS colours and the 3D renderer into linear-space colours, so a
// species is the same colour whichever way it is drawn.

import { HARDS, TINTS, lookIndex } from "../core/anatomy/looks.js";

/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {[number, number, number]} HSL */

/** @param {number} l */
const clamp01 = (l) => Math.max(0, Math.min(1, l));

/** Keratin and bone are the same for every species. */
export const BONE = /** @type {HSL} */ ([45, 0.3, 0.86]);
export const HOOF = /** @type {HSL} */ ([28, 0.22, 0.2]);

/**
 * @param {Phenotype} p
 * @returns {{ body: HSL, light: HSL, belly: HSL, limb: HSL, outline: HSL, pattern: HSL, palm: HSL, bone: HSL, hoof: HSL }}
 */
export function creaturePalette(p) {
  const { hue: h, saturation: s, lightness: l } = p;
  return {
    body: [h, s, l],
    light: [h, s * 0.9, clamp01(l + 0.16)],
    belly: [h, s * 0.7, clamp01(l + 0.16)],
    // Darken proportionally for dark species so limbs and outlines keep their hue instead of going black.
    limb: [h, s * 0.9, Math.max(l * 0.6, l - 0.2)],
    outline: [h, s * 0.8, Math.max(l * 0.38, l - 0.32)],
    pattern: [p.patternHue, Math.min(1, s + 0.1), clamp01(l < 0.5 ? l + 0.22 : l - 0.24)],
    palm: [h, s * 0.75, Math.max(l * 0.85, l - 0.06)],
    bone: BONE,
    hoof: HOOF,
  };
}

/**
 * @param {HSL} c
 * @param {number} [alpha]
 */
export function css(c, alpha = 1) {
  return `hsl(${c[0].toFixed(1)} ${(c[1] * 100).toFixed(1)}% ${(c[2] * 100).toFixed(1)}% / ${alpha})`;
}

/** Glow colour of a gene fragment, by what the gene does, so fragments read at a glance. */
const FRAGMENT_HUES = /** @type {const} */ ({
  body: [40, 0.25, 0.86],
  motion: [188, 0.75, 0.66],
  defence: [26, 0.85, 0.62],
  diet: [345, 0.7, 0.68],
  // Not violet: violet means toxin in the Cell stage.
  senses: [214, 0.7, 0.74],
  mind: [48, 0.95, 0.68],
  look: [120, 0.4, 0.75],
  limbs: [90, 0.4, 0.7],
});

/**
 * @param {import("../core/genome.js").GeneDef["group"]} group
 * @returns {HSL}
 */
export function fragmentColour(group) {
  return /** @type {HSL} */ ([...FRAGMENT_HUES[group]]);
}

/** The set colours (looks.js `TINTS`), those the colour genes cannot reach. @type {Readonly<Record<string, HSL>>} */
export const TINT_HSL = Object.freeze({
  snow: [40, 0.18, 0.9], cream: [42, 0.6, 0.83], sand: [37, 0.46, 0.67], tan: [28, 0.46, 0.48], cocoa: [18, 0.42, 0.25],
  slate: [212, 0.15, 0.4], charcoal: [220, 0.09, 0.19], ink: [245, 0.22, 0.075],
  rose: [345, 0.62, 0.72], peach: [20, 0.82, 0.69], butter: [47, 0.86, 0.67], mint: [150, 0.46, 0.67], sky: [203, 0.66, 0.68], lilac: [265, 0.48, 0.7],
});

/** @typedef {{ horn: HSL, hornDark: HSL, bone: HSL, plate: HSL, plateDark: HSL, tooth: HSL }} HardColours */

/** What each hard surface (looks.js `HARDS`) is coloured; ivory is the body's own, and painted follows the markings. @type {Readonly<Record<string, HardColours>>} */
const HARD_HSL = Object.freeze({
  ringed: { horn: [34, 0.42, 0.6], hornDark: [26, 0.36, 0.31], bone: [38, 0.42, 0.72], plate: [32, 0.34, 0.52], plateDark: [24, 0.34, 0.27], tooth: [44, 0.5, 0.86] },
  dark: { horn: [18, 0.16, 0.14], hornDark: [16, 0.2, 0.08], bone: [24, 0.14, 0.21], plate: [20, 0.13, 0.17], plateDark: [18, 0.18, 0.07], tooth: [44, 0.5, 0.88] },
  weathered: { horn: [41, 0.42, 0.74], hornDark: [34, 0.3, 0.5], bone: [40, 0.45, 0.71], plate: [37, 0.32, 0.61], plateDark: [31, 0.3, 0.38], tooth: [43, 0.55, 0.69] },
  pearl: { horn: [300, 0.18, 0.93], hornDark: [265, 0.2, 0.78], bone: [330, 0.14, 0.92], plate: [250, 0.2, 0.86], plateDark: [245, 0.16, 0.67], tooth: [320, 0.2, 0.95] },
  amber: { horn: [36, 0.82, 0.5], hornDark: [27, 0.76, 0.28], bone: [39, 0.76, 0.61], plate: [32, 0.72, 0.44], plateDark: [24, 0.7, 0.23], tooth: [42, 0.75, 0.74] },
  stone: { horn: [35, 0.07, 0.52], hornDark: [30, 0.07, 0.3], bone: [38, 0.09, 0.63], plate: [210, 0.05, 0.47], plateDark: [220, 0.06, 0.25], tooth: [40, 0.09, 0.71] },
});

/**
 * @typedef {object} AnatomyPalette
 * @property {HSL} base the ground colour of the skin
 * @property {HSL} coat the main pattern's colour
 * @property {HSL} detail the second pattern's colour (speckles, spots, eyes' irises)
 * @property {HSL} belly the countershaded underside
 * @property {HSL} fin fin membranes
 * @property {HSL} keratin horns, claws, beaks, teeth, spikes
 * @property {HSL} plate bony plates
 * @property {HSL} mouth inside the mouth and gill slits
 * @property {HSL} iris
 * @property {HSL} sclera
 * @property {HardColours | null} hard the chosen hard surface's colours, null for the body's own ivory
 */

/**
 * A creature's colours from its paint genes (src/core/anatomy/genes.js), in the same HSL as
 * `creaturePalette` so 2D and 3D agree. Friendly, like painted clay: saturation from soft to bright but
 * never neon, lightness kept off the extremes so patterns always read against the ground colour.
 * @param {Readonly<Record<string, number>>} paint
 * @returns {AnatomyPalette}
 */
export function anatomyPalette(paint) {
  const sat = (/** @type {number} */ g) => 0.18 + 0.6 * g;
  const light = (/** @type {number} */ g) => 0.24 + 0.5 * g;
  const h = paint.baseHue * 360;
  /** A set colour where one is chosen, else the genes' own. @param {number | undefined} gene @param {HSL} own */
  const tinted = (gene, own) => /** @type {HSL} */ ([...(TINT_HSL[TINTS[lookIndex(gene, TINTS)]] ?? own)]);
  const base = tinted(paint.baseTint, [h, sat(paint.baseSat), light(paint.baseLight)]);
  const coat = tinted(paint.coatTint, [paint.coatHue * 360, sat(paint.coatSat), light(paint.coatLight)]);
  const detail = tinted(paint.detailTint, [paint.detailHue * 360, sat(paint.detailSat) + 0.08, light(paint.detailLight)]);
  // A warm, pale belly, as on a painted toy.
  const belly = tinted(paint.bellyTint, [(base[0] + 30 * (base[0] < 200 ? 1 : -1) + 360) % 360, base[1] * 0.5, clamp01(Math.max(base[2] + 0.1, 0.55 + 0.33 * paint.bellyLight))]);
  const style = HARDS[lookIndex(paint.hard, HARDS)];
  /** @type {HardColours | null} */
  const hard = style === "painted"
    ? { horn: coat, hornDark: [coat[0], coat[1], coat[2] * 0.6], bone: [coat[0], coat[1] * 0.8, clamp01(coat[2] + 0.14)], plate: coat, plateDark: [detail[0], detail[1], detail[2] * 0.55], tooth: [44, 0.5, 0.88] }
    : (HARD_HSL[style] ?? null);
  const tint = paint.finTint;
  const fin = /** @type {HSL} */ ([
    (base[0] + ((((coat[0] - base[0] + 540) % 360) - 180) * tint) + 360) % 360,
    base[1] * (1 - tint) + coat[1] * tint,
    clamp01(base[2] * (1 - tint) + coat[2] * tint + 0.08),
  ]);
  return {
    base,
    coat,
    detail,
    belly,
    fin,
    keratin: hard?.horn ?? [42, 0.35, 0.82],
    plate: hard?.plate ?? [base[0], base[1] * 0.5, clamp01(base[2] * 0.75 + 0.08)],
    mouth: [350, 0.28, 0.2],
    iris: [detail[0], 0.6, 0.45],
    sclera: [48, 0.2, 0.92],
    hard,
  };
}
