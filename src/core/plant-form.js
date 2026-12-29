// @ts-check
// What kind of body a plant builds, and which of it stands in the way. A lineage is the way of being a plant
// that a world's first plant hit upon (leaves on a stem, caps, gas-filled bladders, branching coral, ...):
// it is inherited unchanged, as animal phyla keep their body plans, so every plant of a world is a variation
// on one or two of them. Which of a lineage's bodies a plant has follows from what it does (its genes).
// The renderer builds the bodies (src/render/planet/flora/); what is solid is decided here, so whatever walks
// among them meets the same stems that are drawn. Pure and deterministic.

import { PG, plantTraits } from "./plants.js";
import { Rng } from "./rng.js";

/** The lineages, home's own first. */
export const LINEAGES = /** @type {const} */ (["leaf", "cap", "bladder", "coral", "coil", "plate", "sail"]);
/** @typedef {typeof LINEAGES[number]} Lineage */

/**
 * The bodies of each lineage but home's: trees, shrubs and low plants, each a pair. The first is for easy
 * country: spread to a high sun, or broad and soft. The second is for hard country: narrow against a low sun,
 * or stout against drought and cold.
 * @type {Readonly<Record<string, readonly [readonly [string, string], readonly [string, string], readonly [string, string]]>>}
 */
export const ALIEN_FORMS = Object.freeze({
  cap: [["cap", "shelves"], ["trumpets", "puffs"], ["cups", "buttons"]],
  bladder: [["floats", "gourd"], ["balloons", "bubbles"], ["beads", "pearls"]],
  coral: [["antlers", "seafan"], ["staghorn", "brain"], ["lace", "fingers"]],
  coil: [["tentacles", "crozier"], ["coils", "anemone"], ["curls", "worms"]],
  plate: [["parasol", "pagoda"], ["discs", "artichoke"], ["dish", "stones"]],
  sail: [["sails", "ribbons"], ["fans", "flags"], ["streamers", "fanlets"]],
});

/** Leaves bigger than this gene value are drawn as blades, one by one, not massed into clumps. */
const BLADES = 0.5;

/**
 * The kind of body a genome builds. What a plant does decides first (it stores water, its leaves are broad, it
 * is armed); in home's lineage its look genes then choose among bodies that would serve it as well. The
 * strangest need two genes to agree, so even a world of curling plants is mostly ordinary ones.
 * @param {ArrayLike<number>} g genome
 * @param {string} [lineage] one of LINEAGES
 * @returns {string}
 */
export function plantForm(g, lineage = "leaf") {
  const { stratum } = plantTraits(g);
  const alien = ALIEN_FORMS[lineage];
  if (alien) {
    const hard = stratum === 0 ? g[PG.crown] < 0.5 : stratum === 1 ? g[PG.storage] > 0.2 || g[PG.roots] > 0.45 : g[PG.storage] > 0.15 || g[PG.warmth] < 0.42;
    return alien[stratum][hard ? 1 : 0];
  }
  const strange = g[PG.curl] * (1 - g[PG.branching]);
  const broad = g[PG.leafSize] > BLADES;
  if (stratum === 0) {
    if (g[PG.storage] > 0.55 && g[PG.branching] < 0.62) return "column";
    if (g[PG.crown] < 0.42) return "spire";
    if (strange > 0.55) return "cap";
    if (broad) return "blades";
    if (g[PG.bark] > 0.74 && g[PG.crown] > 0.6) return "palm";
    return g[PG.droop] > 0.55 ? "weeping" : "crown";
  }
  if (stratum === 1) {
    if (g[PG.storage] > 0.22) return g[PG.branching] > 0.55 ? "paddles" : "barrels";
    if (strange > 0.5) return "coils";
    if (broad) return g[PG.droop] > 0.28 ? "fern" : "blades";
    return g[PG.thorns] > 0.7 ? "thornbush" : "bush";
  }
  if (g[PG.storage] > 0.15) return "agave";
  if (strange > 0.5) return "pods";
  if (broad) return g[PG.droop] > 0.35 ? "fern" : "rosette";
  // Cushions hug the ground against the cold; warm country grows grass.
  return g[PG.branching] > 0.6 && g[PG.warmth] < 0.42 ? "cushion" : "grass";
}

/** Half the thickness of a tree's stem above its foot, full grown: thick for its height, thicker where it stores
 * water. @param {ArrayLike<number>} g */
export function trunkOf(g) {
  const { height } = plantTraits(g);
  return height * (0.034 + 0.03 * g[PG.wood] + 0.075 * g[PG.storage]);
}

/**
 * A stem or stout body standing on the ground.
 * @typedef {object} Stem
 * @property {number} x where it stands, in the plant's own frame at full growth, world units
 * @property {number} z
 * @property {number} radius how thick it is near the ground
 * @property {number} height how high it stands
 */

/** Shrubs too stout to push through, and how wide each is for its height. @type {Readonly<Record<string, number>>} */
const STOUT = Object.freeze({ paddles: 0.2, puffs: 0.36, bubbles: 0.5, brain: 0.62, anemone: 0.24, artichoke: 0.42 });

/** A stream of its own for a genome's stems. @param {ArrayLike<number>} g */
const stemRolls = (g) => new Rng(`stems-${Array.from(g, (v) => Math.round(v * 999)).join(".")}`);

/**
 * The parts of a plant nothing walks through: every tree's trunk, and the stoutest shrubs. Leafy bushes, ferns
 * and low plants have none; they give way.
 * @param {ArrayLike<number>} g genome
 * @param {string} [lineage]
 * @returns {Stem[]} tallest first; empty for a plant that gives way
 */
export function plantStems(g, lineage = "leaf") {
  const t = plantTraits(g);
  if (t.stratum === 2) return [];
  const form = plantForm(g, lineage);
  const H = t.height;
  if (form === "barrels") {
    // A family of them, the eldest in the middle.
    const rng = stemRolls(g);
    const stems = [];
    for (let k = 0; k < 2 + Math.round(2 * g[PG.curl]); k++) {
      const f = k === 0 ? 1 : rng.range(0.35, 0.65);
      const a = k * 2.4 + rng.next();
      const radius = H * f * (0.3 + 0.25 * g[PG.storage]);
      const out = k === 0 ? 0 : (H * 0.42 + radius) * 0.8;
      stems.push({ x: Math.cos(a) * out, z: Math.sin(a) * out, radius, height: H * f });
    }
    return stems;
  }
  if (t.stratum === 1) return STOUT[form] ? [{ x: 0, z: 0, radius: H * STOUT[form], height: H }] : [];
  if (form === "column") return [{ x: 0, z: 0, radius: H * (0.055 + 0.055 * g[PG.storage]), height: H }];
  if (form === "cap") {
    // Younger ones stand about the eldest's foot.
    const rng = stemRolls(g);
    const thick = (/** @type {number} */ h) => (h * (0.04 + 0.03 * g[PG.wood]) + 0.02) * 1.5;
    const stems = [{ x: 0, z: 0, radius: thick(H), height: H }];
    const turn = rng.next() * Math.PI * 2;
    for (let k = 0; k < 1 + Math.round(3 * g[PG.branching] + g[PG.curl]); k++) {
      const a = turn + k * 2.4;
      const h = H * rng.range(0.34, 0.66);
      stems.push({ x: Math.cos(a) * t.spread * 0.55, z: Math.sin(a) * t.spread * 0.55, radius: thick(h), height: h });
    }
    return stems;
  }
  // A trunk flares at its foot.
  return [{ x: 0, z: 0, radius: trunkOf(g) * 1.35, height: H }];
}

/**
 * The lineages of a world's plants: home's own for home and for any world not told otherwise.
 * @param {string} seed the world's
 * @param {string} type a key of WORLD_TYPES or PLANET_KINDS
 * @returns {Lineage[]} commonest first
 */
export function lineagesOf(seed, type) {
  if (type === "home") return ["leaf"];
  const rng = new Rng(seed).fork("plant-lineages");
  const alien = /** @type {Lineage[]} */ (LINEAGES.slice(1));
  const first = alien.splice(rng.int(0, alien.length), 1)[0];
  const second = alien[rng.int(0, alien.length)];
  // A world like ours grew leaves as ours did, with something else beside them.
  return type === "earthlike" ? ["leaf", first] : [first, second];
}
