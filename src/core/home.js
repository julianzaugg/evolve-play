// @ts-check
// The kinds of world a lineage can begin on, chosen at a new game. A world is the same for the same name and
// kind. Each kind has water, plants and land, which life needs from the pool to the tribe; the Space stage's
// molten, frozen and airless kinds are left out. Pure.

import { PLANET_KINDS, planetOfKind, planetParams } from "./planet.js";
import { dressWorld } from "./space/world-look.js";

/**
 * @typedef {object} HomeKind
 * @property {string} key a key of PLANET_KINDS
 * @property {string} label
 * @property {string} about what it asks of a lineage, one short line
 * @property {number} warmth added to the temperature field (0..1 spans 42 degrees)
 * @property {number} wetness added to the moisture field
 */

/** @type {readonly HomeKind[]} */
export const HOME_KINDS = Object.freeze([
  { key: "earthlike", label: "Earth-like", about: "Blue seas, green land, every climate.", warmth: 0, wetness: 0 },
  { key: "ocean", label: "Ocean", about: "Mostly sea, with scattered wet land.", warmth: 0, wetness: 0.12 },
  { key: "arid", label: "Dry", about: "Small seas, wide deserts, sparse plants.", warmth: 0.06, wetness: -0.3 },
  { key: "cold", label: "Cold", about: "Ice far from the poles, thin growth.", warmth: -0.2, wetness: -0.1 },
  { key: "alien", label: "Alien", about: "Earth's climates under strange skies and plants.", warmth: 0, wetness: 0 },
]);

/** A kind's key as asked for, or Earth-like when there is no such kind. @param {string | null | undefined} key */
export const homeKindOf = (key) => (HOME_KINDS.some((k) => k.key === key) ? /** @type {string} */ (key) : "earthlike");

/**
 * The body of the home world. Earth-like is the default planet, untouched.
 * @param {string} seed
 * @param {string} [kind] a key of HOME_KINDS
 */
export function homeBody(seed, kind = "earthlike") {
  const k = HOME_KINDS.find((h) => h.key === kind) ?? HOME_KINDS[0];
  if (k.key === "earthlike") return planetParams();
  const landShift = PLANET_KINDS[k.key].seaShift ?? 0;
  return dressWorld(planetOfKind(k.key, { warmth: k.warmth, wetness: k.wetness, seaShift: 0, landShift }), seed, k.key);
}
