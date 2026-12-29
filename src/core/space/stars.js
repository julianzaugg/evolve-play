// @ts-check
// Kinds of star. A star is one byte (its class) plus where it is: everything else a system needs (mass,
// warmth, colour, size) is read from this table, so a galaxy of tens of thousands of stars stays small.

/**
 * @typedef {object} StarClass
 * @property {string} key spectral letter, or "giant" and "dwarf" for the evolved stars
 * @property {string} label what the player reads
 * @property {[number, number, number]} colour sRGB 0..255 of its light
 * @property {number} mass in suns: sets how fast its planets orbit
 * @property {number} warmth how much it heats a planet at a given orbit, relative to a sun like ours.
 *   Real luminosities span ten orders of magnitude; this is compressed so every kind of star can hold a
 *   world worth showing, while blue stars still scorch their inner planets and red dwarfs freeze their outer.
 * @property {number} radius drawn radius in system units (the home planet's radius is 1)
 * @property {number} brightness 0..1 how bright it reads as a point in the galaxy
 * @property {number} light where its light falls against our sun's: -1 dim and red .. 0 like ours .. 1 fierce
 *   and blue. What leaves evolve to be follows it (see `vigour` in plants.js).
 * @property {number} weight share of disc stars of this class
 * @property {number} planets mean number of planets
 */

/** @type {readonly StarClass[]} */
export const STAR_CLASSES = Object.freeze([
  { key: "O", label: "Blue giant", colour: [150, 175, 255], mass: 16, warmth: 3.2, radius: 11, brightness: 1, light: 1, weight: 0.004, planets: 2 },
  { key: "B", label: "Blue-white star", colour: [172, 194, 255], mass: 5, warmth: 2.3, radius: 9, brightness: 0.85, light: 0.85, weight: 0.03, planets: 3 },
  { key: "A", label: "White star", colour: [212, 222, 255], mass: 2, warmth: 1.6, radius: 7.5, brightness: 0.7, light: 0.5, weight: 0.05, planets: 4 },
  { key: "F", label: "Yellow-white star", colour: [250, 246, 238], mass: 1.3, warmth: 1.25, radius: 6.8, brightness: 0.6, light: 0.15, weight: 0.08, planets: 5 },
  { key: "G", label: "Yellow dwarf", colour: [255, 232, 180], mass: 1, warmth: 1, radius: 6, brightness: 0.5, light: 0, weight: 0.11, planets: 5.5 },
  { key: "K", label: "Orange dwarf", colour: [255, 190, 120], mass: 0.75, warmth: 0.8, radius: 5, brightness: 0.4, light: -0.4, weight: 0.2, planets: 4.5 },
  { key: "M", label: "Red dwarf", colour: [255, 132, 92], mass: 0.35, warmth: 0.55, radius: 3.8, brightness: 0.28, light: -1, weight: 0.47, planets: 3 },
  { key: "giant", label: "Red giant", colour: [255, 120, 70], mass: 1.4, warmth: 2.0, radius: 16, brightness: 0.9, light: -0.9, weight: 0.025, planets: 2 },
  { key: "dwarf", label: "White dwarf", colour: [205, 220, 255], mass: 0.6, warmth: 0.3, radius: 1.6, brightness: 0.25, light: 0.5, weight: 0.03, planets: 1 },
]);

/** Index of each class by key. */
export const STAR = /** @type {Readonly<Record<string, number>>} */ (Object.freeze(Object.fromEntries(STAR_CLASSES.map((c, i) => [c.key, i]))));

/**
 * Class weights for a place in the galaxy: arms are where stars are born, so young blue stars crowd them;
 * the bulge is old, so it holds red and orange stars and giants and no young blue ones.
 * @param {number} arm 0..1 how much the place is on a spiral arm
 * @param {number} bulge 0..1 how much it is in the central bulge
 * @param {Float64Array} out weights, one per class (cumulative on return)
 */
export function classWeightsInto(arm, bulge, out) {
  let sum = 0;
  for (let k = 0; k < STAR_CLASSES.length; k++) {
    const c = STAR_CLASSES[k];
    let w = c.weight;
    const young = c.key === "O" || c.key === "B" || c.key === "A";
    if (young) w *= (1 + 5 * arm) * (1 - 0.95 * bulge);
    const old = c.key === "K" || c.key === "M" || c.key === "giant";
    if (old) w *= 1 + 1.5 * bulge;
    if (c.key === "giant") w *= 1 + 2 * bulge;
    sum += w;
    out[k] = sum;
  }
  for (let k = 0; k < out.length; k++) out[k] /= sum;
  return out;
}
