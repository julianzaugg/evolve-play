// @ts-check
// The three ways of living in the Cell stage, as in Spore: herbivore, omnivore, carnivore (the user, 2026-12-28: a
// clearer path of evolution). A line's way is read from what its mouths digest, the diet gene, and never set by
// itself; what this adds is that the player is told it, chooses the way they begin, and is shown the few parts that
// serve each way, in order, with where a cell that has each lives. The path is a guide and not a rail: any part
// serves any way, every part still has to arise or be found (pillar 1), and a line changes its way by taking
// another's mouth. Pure data and functions of a genome.

import { G } from "../genome.js";
import { CARNIVORE_DIET, CELL_PARTS, OMNIVORE_DIET } from "./cell-parts.js";
import { PART_GENE } from "./designs.js";
import { expressCell } from "../phenotype.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {"herbivore" | "omnivore" | "carnivore"} WayKey */

/**
 * One step of a way: a part that serves it.
 * @typedef {object} WayStep
 * @property {keyof typeof PART_GENE} part see `CELL_PARTS`
 * @property {number} level the level it is wanted at
 * @property {string} [name] what to call it, where the part's own name would not say it
 * @property {string} why what it gives this way, as the player reads it
 * @property {string} where which cells have it, and where they live
 * @property {string} [how] how it is come by, where that is not simply taking up a gene met
 * @property {boolean} [tissue] whether only a body of many cells has the use of it
 */

/**
 * @typedef {object} Way
 * @property {WayKey} key
 * @property {string} name
 * @property {string} eats
 * @property {string} plan how it lives, in a line
 * @property {readonly WayStep[]} steps
 */

/** How a line without a jaw comes by one (`CellStage.takeBite`), as the player reads it. */
export const BITE_HOW = "Eat what is left of a hunter and you carry the gene of its jaw. Then call a mate (L), and drag the jaw on.";

/** @type {Readonly<Record<WayKey, Way>>} */
export const WAYS = Object.freeze({
  herbivore: {
    key: "herbivore",
    name: "Herbivore",
    eats: "algae",
    plan: "Graze where the water is rich, open food nobody else can, and be costly to bite.",
    steps: [
      { part: "cilia", level: 2, why: "sweep more food in, and turn faster", where: "Drifters in open water" },
      { part: "stylet", level: 1, why: "opens the reef's shelled algae", where: "Urchins on the reef" },
      { part: "toxin", level: 1, why: "lets you eat poison algae, and poisons hunters", where: "Bloomers in the weed beds" },
      { part: "spines", level: 1, why: "prick whatever tries to eat you", where: "Urchins on the reef" },
      { part: "specialised", level: 1, why: "cells for a gut, to live on the biggest algae", where: "Clingers, bodies of many cells" },
    ],
  },
  omnivore: {
    key: "omnivore",
    name: "Omnivore",
    eats: "algae and meat, neither as well as those that live on it",
    plan: "Eat whatever drifts by, pull apart what others cannot, and never go hungry.",
    steps: [
      { part: "mouth", level: 2, name: "Jaw", why: "a jaw, to bite cells smaller than you", where: "hunters, anywhere", how: BITE_HOW },
      { part: "pseudopods", level: 1, why: "pull sticky clumps of debris apart, and with a jaw swallow small prey whole", where: "Crawlers in slack water" },
      { part: "eyes", level: 2, why: "see food and danger from further off", where: "Stalkers, anywhere" },
      { part: "flagella", level: 2, why: "reach each meal first", where: "Darters in open water" },
      { part: "stylet", level: 1, why: "opens shells, and drains armoured cells", where: "Urchins on the reef" },
      { part: "nerve", level: 1, why: "a brain: senses further, ready sooner", where: "Graspers of the deep", tissue: true },
    ],
  },
  carnivore: {
    key: "carnivore",
    name: "Carnivore",
    eats: "other cells, and what is left of them",
    plan: "Run down cells a little smaller than you, and stay out of the reach of bigger ones.",
    steps: [
      { part: "flagella", level: 2, why: "run prey down", where: "Darters in open water" },
      { part: "eyes", level: 2, why: "see prey from further off", where: "Stalkers, anywhere" },
      { part: "darts", level: 1, why: "sting prey so it cannot flee", where: "Stalkers, anywhere" },
      { part: "pseudopods", level: 1, why: "swallow small prey whole", where: "Crawlers in slack water" },
      { part: "tentacles", level: 1, why: "seize prey, spikes and all", where: "Graspers of the deep", tissue: true },
    ],
  },
});
/** The ways, from plants to meat. */
export const WAY_KEYS = Object.freeze(/** @type {WayKey[]} */ (["herbivore", "omnivore", "carnivore"]));

/**
 * A line's way of living, from its diet gene.
 * @param {number} diet
 * @returns {WayKey}
 */
export function wayOf(diet) {
  return diet >= CARNIVORE_DIET ? "carnivore" : diet >= OMNIVORE_DIET ? "omnivore" : "herbivore";
}

/**
 * What a line begins with on each way: its mouth, and what it takes to feed by it from the first minute.
 * @type {Readonly<Record<WayKey, { readonly [gene: string]: number | undefined }>>}
 */
const START_GENES = Object.freeze({
  herbivore: { diet: 0.12 },
  // Algae and scraps by a grazer's mouth; the jaw is its first step. Begun with one, it got so little from algae that it
  // starved (deaths 6.5 in ten minutes, nearly all with empty stores).
  omnivore: { diet: OMNIVORE_DIET + 0.08, headSize: 0.55 },
  // Meat first, but algae will keep it alive; and a first few spikes, for it goes near what a grazer keeps clear of.
  carnivore: { diet: 0.57, headSize: 0.6, flagella: 0.39, cilia: 0.55, spines: 0.3 },
});

/**
 * Give the player's first cell a way of living.
 * @param {Genome} genome changed in place
 * @param {WayKey} way
 */
export function beginAs(genome, way) {
  for (const [key, v] of Object.entries(START_GENES[way])) if (v !== undefined) genome[G[key]] = v;
}

/**
 * What the player's first cell may be coloured: clear, strong colours that stand out from the water of the first layers,
 * and what is painted on it, by hue. Which it gets is the world's to say, so a new world begins with a new-looking cell.
 */
const START_PAINT = Object.freeze([
  { hue: 0.73, patternHue: 0.86 },
  { hue: 0.02, patternHue: 0.1 },
  { hue: 0.46, patternHue: 0.6 },
  { hue: 0.09, patternHue: 0.98 },
  { hue: 0.88, patternHue: 0.72 },
  { hue: 0.27, patternHue: 0.14 },
]);

/**
 * Paint the player's first cell.
 * @param {Genome} genome changed in place
 * @param {import("../rng.js").Rng} rng a stream of its own
 */
export function paintStart(genome, rng) {
  const paint = START_PAINT[Math.min(START_PAINT.length - 1, Math.floor(rng.next() * START_PAINT.length))];
  genome[G.hue] = paint.hue + (rng.next() - 0.5) * 0.04;
  genome[G.patternHue] = paint.patternHue;
  genome[G.saturation] = 0.66;
  genome[G.lightness] = 0.6;
  // Plain, banded or spotted.
  genome[G.pattern] = [0.12, 0.5, 0.85][Math.min(2, Math.floor(rng.next() * 3))];
  genome[G.patternScale] = 0.3 + 0.4 * rng.next();
}

/**
 * How far along its way a line is: each step, whether it has it, and the one to look for next.
 * @param {Genome} genome
 * @param {WayKey} [key] the way to read it against (default its own)
 * @returns {{ way: Way, steps: (WayStep & { level: number, now: number, done: boolean, label: string })[], next: number }}
 *   `next` indexes `steps`, or is -1 with every step done
 */
export function pathOf(genome, key = wayOf(genome[G.diet])) {
  const way = WAYS[key];
  const p = expressCell(genome);
  const steps = way.steps.map((s) => {
    const part = /** @type {(typeof CELL_PARTS)[number]} */ (CELL_PARTS.find((c) => c.key === s.part));
    const now = part.level(genome, p);
    return { ...s, now, done: now >= s.level, label: s.name ?? part.label };
  });
  const many = (p.cells ?? 1) > 1;
  return { way, steps, next: steps.findIndex((s) => !s.done && (many || !s.tissue)) };
}

/**
 * Whether a gene is one the line's own way still wants.
 * @param {Genome} genome
 * @param {number} gene
 */
export function wantedBy(genome, gene) {
  return pathOf(genome).steps.some((s) => !s.done && PART_GENE[s.part] === gene);
}
