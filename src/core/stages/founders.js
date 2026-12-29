// @ts-check
// The Cell stage's founding species: the primordial pool is seeded from a handful of distinct kinds of
// cell, each made for a niche, rather than from one even scatter of genomes. A scatter gave hundreds of
// look-alike generalists; Spore's cell stage has a few kinds of cell the player learns to read. Only the
// starting condition is designed: every founder mutates, competes and speciates under the same rules as
// the player's line (pillars 3 and 6), and any of them may die out or take over.

import { G, randomGenome } from "../genome.js";
import { HABITAT } from "./habitats.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("../rng.js").Rng} Rng */

/**
 * A primordial single-celled genome: no limbs, aquatic, simple. The base every founder is made from, and
 * the even scatter the pool was seeded with before the founders.
 * @param {Rng} rng
 * @returns {Genome}
 */
export function primordialGenome(rng) {
  // Varied bodies; diets mostly grazing, so hunters begin as a small minority (about one in ten).
  const g = randomGenome(rng, 0.5);
  g[G.diet] = 0.2 + (rng.next() - 0.2) * 0.36;
  g[G.limbs] = 0;
  g[G.landAdapt] = Math.min(g[G.landAdapt], 0.05);
  g[G.sessility] = Math.min(g[G.sessility], 0.1);
  g[G.intellect] = Math.min(g[G.intellect], 0.1);
  // No needle, tentacles or muscle to start with (the founders that have them say so).
  g[G.horns] = Math.min(g[G.horns], 0.15);
  g[G.grasp] = Math.min(g[G.grasp], 0.15);
  g[G.limbGirth] = Math.min(g[G.limbGirth], 0.45);
  // Primordial cells are barely sticky (0.1 to 0.45, from the scatter's 0.125 to 0.625): only about one in
  // twenty-five is as sticky as tissue needs from the start, so tissue is something a lineage has to evolve.
  g[G.adhesion] = 0.1 + (g[G.adhesion] - 0.125) * 0.7;
  // Most primordial cells are unarmed and cannot jump; a few already make darts or toxin or have a jet,
  // so these abilities exist to evolve from.
  for (const ability of [G.extrusomes, G.toxin]) g[ability] = rng.chance(0.15) ? rng.range(0.2, 0.5) : rng.range(0, 0.15);
  g[G.jet] = rng.chance(0.08) ? rng.range(0.2, 0.45) : rng.range(0, 0.15);
  // A few cells already carry some chloroplasts or a carotenoid shield, so light has something to select.
  g[G.chlorophyll] = rng.chance(0.25) ? rng.range(0.2, 0.5) : rng.range(0, 0.08);
  g[G.carotenoid] = rng.chance(0.15) ? rng.range(0.2, 0.5) : rng.range(0, 0.08);
  return g;
}

/**
 * A founding species: the genes that make its niche, each drawn within a narrow spread of the value given,
 * laid over a primordial genome (which keeps the rest of the genome varied).
 * @typedef {object} Founder
 * @property {string} key
 * @property {string} name what the player might call it
 * @property {string} niche one line on how it lives
 * @property {number} share of the founding pool (the player and the giants aside)
 * @property {{ readonly [key: string]: number | undefined }} genes gene key to its typical value
 * @property {number} [home] the kind of place it starts in and drifts in to (`HABITAT`), whose staple its parts
 *   open (`staples.js`): where the player goes to find those parts; without one, anywhere rich
 * @property {{ readonly [key: string]: number | undefined }} [look] its paint, by gene: what tells the species at sight
 * @property {number} [spread] how far its genes scatter (default `FOUNDER_SPREAD`)
 * @property {number} [floor] fewest of it the open sea keeps in the pool (default the stage's)
 */

/** How far a founder's defining genes scatter about their typical values. */
export const FOUNDER_SPREAD = 0.06;

/** @type {readonly Founder[]} */
export const FOUNDERS = Object.freeze([
  {
    key: "drifter",
    name: "Drifter",
    niche: "strains blooms with dense cilia, drifting slowly where the water is rich",
    share: 0.15,
    home: HABITAT.open,
    genes: { size: 0.34, cilia: 0.78, flagella: 0.08, pseudopods: 0.05, diet: 0.04, senses: 0.25, membrane: 0.15, spines: 0.05, adhesion: 0.15, hue: 0.14, lightness: 0.62 },
    look: { eyes: 0.1, eyeSpread: 0.2, saturation: 0.72, pattern: 0.85, patternScale: 0.35, patternHue: 0.2 },
  },
  {
    key: "crawler",
    name: "Crawler",
    niche: "an amoeba of slack water that pulls apart the clumps of debris that gather there, and grazes the film on rocks",
    share: 0.13,
    home: HABITAT.sand,
    genes: { size: 0.46, pseudopods: 0.8, flagella: 0.1, cilia: 0.15, membrane: 0.55, elongation: 0.55, diet: 0.12, senses: 0.35, adhesion: 0.2, hue: 0.07, lightness: 0.45 },
    look: { eyes: 0.35, eyeSpread: 0.95, saturation: 0.62, pattern: 0.15, patternHue: 0.72 },
  },
  {
    key: "darter",
    name: "Darter",
    niche: "a tiny, quick flagellate that lives on specks too fine for bigger mouths",
    share: 0.14,
    home: HABITAT.open,
    genes: { size: 0.15, flagella: 0.6, cilia: 0.3, headSize: 0.3, diet: 0.06, jet: 0.3, membrane: 0.05, spines: 0.03, senses: 0.4, adhesion: 0.12, hue: 0.52, lightness: 0.6 },
    look: { eyes: 0.35, eyeSpread: 0.75, saturation: 0.85, pattern: 0.5, patternScale: 0.3, patternHue: 0.95 },
  },
  {
    key: "bloomer",
    name: "Bloomer",
    niche: "a green, light-fed swimmer of the weed beds, poisonous to whatever bites it and proof against poison",
    share: 0.12,
    home: HABITAT.weed,
    genes: { size: 0.4, chlorophyll: 0.7, carotenoid: 0.45, toxin: 0.45, flagella: 0.35, cilia: 0.2, diet: 0.0, membrane: 0.25, adhesion: 0.18, hue: 0.3, lightness: 0.5 },
    look: { eyes: 0.6, eyeSpread: 0.35, saturation: 0.8, pattern: 0.85, patternScale: 0.7, patternHue: 0.3 },
  },
  {
    key: "urchin",
    name: "Urchin",
    niche: "a slow grazer of the reef bristling with spines, that drills shelled algae with its stylet",
    share: 0.1,
    home: HABITAT.reef,
    genes: { size: 0.5, horns: 0.5, spines: 0.72, spineSpread: 0.85, membrane: 0.55, flagella: 0.3, cilia: 0.25, diet: 0.15, adhesion: 0.15, hue: 0.11, lightness: 0.7 },
    look: { eyes: 0.9, eyeSpread: 0.9, saturation: 0.6, pattern: 0.12, patternHue: 0.1 },
  },
  {
    key: "stalker",
    name: "Stalker",
    niche: "a hunter with keen senses and stinging darts that leaps on cells it can bite",
    share: 0.13,
    floor: 8,
    // At home anywhere: started at the reef with the rest, it left the open water without a hunter (2026-12-22).
    genes: { size: 0.55, diet: 0.8, headSize: 0.75, extrusomes: 0.35, senses: 0.65, eyes: 0.3, flagella: 0.55, jet: 0.25, membrane: 0.2, adhesion: 0.12, hue: 0.96, lightness: 0.45 },
    look: { saturation: 0.82, pattern: 0.5, patternScale: 0.55, patternHue: 0.62 },
  },
  {
    key: "clinger",
    name: "Clinger",
    // The pool's multicellular life from the start, as giants are its big lone cells: a body already past
    // the single-cell limit (radius about 29, the Tissue tier), grown by the same tissue rule as every line.
    niche: "a body of many cells, sticky and specialised, grazing the deeper water",
    share: 0.09,
    home: HABITAT.open,
    genes: { size: 0.89, adhesion: 0.6, cilia: 0.5, flagella: 0.35, diet: 0.1, membrane: 0.25, differentiation: 0.3, limbGirth: 0.6, hue: 0.62, lightness: 0.55 },
    look: { saturation: 0.72, pattern: 0.85, patternScale: 0.6, patternHue: 0.7 },
  },
  {
    key: "ember",
    name: "Ember",
    niche: "a thick-walled cell of the vent field that grazes bacteria in water that would scald any other",
    share: 0.07,
    home: HABITAT.vents,
    floor: 5,
    genes: { size: 0.36, membrane: 0.72, jet: 0.5, flagella: 0.45, cilia: 0.3, diet: 0.1, senses: 0.35, adhesion: 0.15, spines: 0.05, hue: 0.04, lightness: 0.5 },
    look: { eyes: 0.1, eyeSpread: 0.2, saturation: 0.9, pattern: 0.12, patternHue: 0.68 },
  },
  {
    key: "grasper",
    name: "Grasper",
    // The deep's hunter, and what a Body has to fear: bigger than any lone cell can be, and few.
    niche: "a hunting body of many cells that seizes prey in its tentacles, spikes and all",
    share: 0.03,
    home: HABITAT.open,
    spread: 0.015,
    floor: 3,
    genes: { size: 0.975, adhesion: 0.6, differentiation: 0.4, grasp: 0.6, limbGirth: 0.62, diet: 0.85, headSize: 0.6, senses: 0.5, eyes: 0.5, flagella: 0.6, cilia: 0.3, membrane: 0.15, spines: 0.05, toxin: 0.05, hue: 0.8, lightness: 0.42 },
    look: { saturation: 0.75, pattern: 0.5, patternScale: 0.4, patternHue: 0.25 },
  },
  {
    key: "reaver",
    name: "Reaver",
    // What a Medium or Large cell has to fear, which had only the few giants (the user, 2026-12-22: too easy); and,
    // too small to swallow a body of many cells, it tears at one instead, so a body meets them as a pack.
    niche: "a big, quick, thick-jawed cell that runs down cells near its own size and tears at bodies",
    share: 0.05,
    spread: 0.03,
    floor: 5,
    genes: { size: 0.86, diet: 0.85, headSize: 0.8, flagella: 0.65, senses: 0.55, eyes: 0.4, cilia: 0.35, membrane: 0.3, spines: 0.1, extrusomes: 0.05, toxin: 0.05, adhesion: 0.12, hue: 0.03, lightness: 0.36 },
    look: { saturation: 0.9, pattern: 0.5, patternScale: 0.75, patternHue: 0.58 },
  },
]);

/** The lineage label of the open sea's giants, after the founders' (see `AgentStore.lineage`). */
export const GIANT_LINEAGE = FOUNDERS.length + 1;

/**
 * The lineage label of a founder (see `AgentStore.lineage`).
 * @param {Founder} founder
 */
export function lineageOf(founder) {
  return FOUNDERS.indexOf(founder) + 1;
}

/**
 * A cell of a founding species.
 * @param {Rng} rng
 * @param {Founder} founder
 * @returns {Genome}
 */
export function founderGenome(rng, founder) {
  const g = primordialGenome(rng);
  for (const [key, value] of Object.entries(founder.genes)) {
    if (value !== undefined) g[G[key]] = Math.min(1, Math.max(0, value + rng.normal() * (founder.spread ?? FOUNDER_SPREAD)));
  }
  // Its paint varies a little about its own, by the scatter the genome already has, so no other number is drawn.
  for (const [key, value] of Object.entries(founder.look ?? {})) {
    if (value !== undefined) g[G[key]] = Math.min(1, Math.max(0, value + (g[G[key]] - 0.5) * LOOK_SPREAD));
  }
  return g;
}

/** How far a founder's paint varies, as a share of the even scatter's. */
const LOOK_SPREAD = 0.18;

/**
 * The founding species, in turn by their shares, for a pool of `count` cells: whole counts by largest
 * remainder, so a small pool still has every kind.
 * @param {number} count
 * @returns {Founder[]}
 */
export function founderRoster(count) {
  if (count < FOUNDERS.length) return FOUNDERS.slice(0, Math.max(0, count));
  const exact = FOUNDERS.map((f) => f.share * count);
  const whole = exact.map((x) => Math.max(1, Math.floor(x)));
  let left = count - whole.reduce((a, b) => a + b, 0);
  const order = exact.map((x, k) => [x - Math.floor(x), k]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) whole[order[k][1]]++;
  /** @type {Founder[]} */
  const out = [];
  FOUNDERS.forEach((f, k) => {
    for (let n = 0; n < whole[k]; n++) out.push(f);
  });
  return out;
}

/**
 * A founding species drawn by chance, by their shares: what drifts in from the open sea.
 * @param {Rng} rng
 * @returns {Founder}
 */
export function randomFounder(rng) {
  let u = rng.next() * FOUNDERS.reduce((a, f) => a + f.share, 0);
  for (const f of FOUNDERS) {
    u -= f.share;
    if (u < 0) return f;
  }
  return FOUNDERS[FOUNDERS.length - 1];
}

/**
 * The founder by key.
 * @param {string} key
 * @returns {Founder}
 */
export function founderOf(key) {
  const f = FOUNDERS.find((x) => x.key === key);
  if (!f) throw new Error(`no founder ${key}`);
  return f;
}
