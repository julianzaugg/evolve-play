// @ts-check
// A cell's parts as the player sees them: a handful of parts, each with a level, read from its genes (see
// docs/design/cell-parts-and-choices.md). Within a level a gene drifts freely; a daughter that changes a
// part's level is an event the player chooses on. Pure: plain functions of a genome.

import { G, GENES } from "../genome.js";
import { JAW_DIET, PART, kindLevel } from "../cell-kit.js";
import { WEAPON_THRESHOLD, expressCell } from "../phenotype.js";
import { ORGAN_DIFF, TISSUE_ADHESION, TISSUE_DIFF } from "../tissue.js";
import { sizeTiers, tierOf } from "./growth.js";

/** @typedef {import("../genome.js").Genome} Genome */

/** Diet above this can bite other cells: a hunter's snout (the jaw's threshold, see `cell-kit.js`). */
export const PREDATOR_DIET = JAW_DIET;
/**
 * What a line lives on, by its diet: a herbivore below the first mark, an omnivore between, a carnivore from the
 * second (see `ways.js`). An omnivore's jaw comes part of the way, at `PREDATOR_DIET`.
 */
export const OMNIVORE_DIET = 0.25;
export const CARNIVORE_DIET = 0.55;
/** Wall thickness from which the wall is a ridged pellicle, and from which it is a theca of plates (as drawn). */
export const WALL_KINDS = Object.freeze([0.35, 0.62]);
/** Pigment genes work from here (see `PIGMENT_THRESHOLD` in phenotype.js). */
const PIGMENT_WORKS = 0.1;
/** Size tiers of a cell's adult body. */
export const SIZE_TIERS = sizeTiers();

/** Names of a part's levels, by kind of part. */
const ROMAN = ["none", "I", "II", "III"];
const DIETS = ["herbivore", "omnivore", "omnivore with a bite", "carnivore"];
const WALLS = ["soft pellicle", "ridged pellicle", "theca"];
const STICKY = ["none", "tacky", "sticky", "holds tissue"];
/**
 * Stickiness from which the coat is tacky, sticky, and holds a body together as tissue (`TISSUE_ADHESION`).
 * Levels below tissue make a slip in stickiness a step the player can decline: with only the top level,
 * stickiness drifted freely below 0.40 and a line climbing to it took far longer (simulated 2026-12-15, 30
 * lines: median 48 divisions against 30).
 */
const STICKY_FROM = [0.2, 0.3, TISSUE_ADHESION];

/**
 * One part as the player sees it.
 * @typedef {object} PartDef
 * @property {string} key
 * @property {string} label
 * @property {(g: Genome, p: import("../phenotype.js").Phenotype) => number} level
 * @property {readonly string[]} names one per level
 * @property {"count" | "steps" | "kinds"} style how a change reads: a count (Flagella 2 to 3), steps (Jet
 *   gained, Jet II to III, Jet lost) or kinds (Diet: herbivore to omnivore)
 */

/**
 * The level of a gene that works from `works`: 0 below it, then I to III over equal thirds of the rest.
 * @param {number} v
 * @param {number} works
 */
export function stepOf(v, works) {
  if (v < works) return 0;
  return 1 + Math.min(2, Math.floor(((v - works) / (1 - works)) * 3));
}

/** @param {string} key */
const worksOf = (key) => /** @type {number} */ (GENES[G[key]].works);

/**
 * An organ's level: none in a lone cell, whatever its genes say.
 * @param {number} kind
 * @returns {PartDef["level"]}
 */
function organ(kind) {
  return (g, p) => ((p.cells ?? 1) > 1 ? kindLevel(kind, g) : 0);
}

/** @type {readonly PartDef[]} */
export const CELL_PARTS = Object.freeze([
  {
    key: "mouth",
    label: "Diet",
    level: (g) => (g[G.diet] >= CARNIVORE_DIET ? 3 : g[G.diet] > PREDATOR_DIET ? 2 : g[G.diet] >= OMNIVORE_DIET ? 1 : 0),
    names: DIETS,
    style: "kinds",
  },
  { key: "size", label: "Size", level: (_, p) => tierOf(SIZE_TIERS, p.radius), names: SIZE_TIERS.map((t) => t.name), style: "kinds" },
  // How many flagella and eyes a cell carries is its body plan's; its genes set how good each one is.
  { key: "flagella", label: "Flagella", level: (g) => stepOf(g[G.flagella], worksOf("flagella")), names: ROMAN, style: "steps" },
  { key: "cilia", label: "Cilia", level: (g) => stepOf(g[G.cilia], worksOf("cilia")), names: ROMAN, style: "steps" },
  { key: "pseudopods", label: "Pseudopods", level: (g) => stepOf(g[G.pseudopods], worksOf("pseudopods")), names: ROMAN, style: "steps" },
  { key: "jet", label: "Jet", level: (g) => stepOf(g[G.jet], WEAPON_THRESHOLD), names: ROMAN, style: "steps" },
  { key: "spines", label: "Spines", level: (g) => stepOf(g[G.spines], worksOf("spines")), names: ROMAN, style: "steps" },
  { key: "darts", label: "Darts", level: (g) => stepOf(g[G.extrusomes], worksOf("extrusomes")), names: ROMAN, style: "steps" },
  { key: "toxin", label: "Toxin", level: (g) => stepOf(g[G.toxin], worksOf("toxin")), names: ROMAN, style: "steps" },
  { key: "eyes", label: "Eyes", level: (g) => kindLevel(PART.eye, g), names: ROMAN, style: "steps" },
  { key: "stylet", label: "Stylet", level: (g) => kindLevel(PART.stylet, g), names: ROMAN, style: "steps" },
  // Organs are made of many cells: to a lone cell their genes are silent, as any gene it does not express is.
  { key: "muscle", label: "Muscle", level: organ(PART.muscle), names: ROMAN, style: "steps" },
  { key: "tentacles", label: "Tentacles", level: organ(PART.tentacle), names: ROMAN, style: "steps" },
  { key: "nerve", label: "Brain", level: organ(PART.nerve), names: ROMAN, style: "steps" },
  {
    key: "wall",
    label: "Wall",
    level: (g) => (g[G.membrane] >= WALL_KINDS[1] ? 2 : g[G.membrane] >= WALL_KINDS[0] ? 1 : 0),
    names: WALLS,
    style: "kinds",
  },
  { key: "chloroplasts", label: "Chloroplasts", level: (g) => stepOf(g[G.chlorophyll], PIGMENT_WORKS), names: ROMAN, style: "steps" },
  { key: "shield", label: "Sun shield", level: (g) => stepOf(g[G.carotenoid], PIGMENT_WORKS), names: ROMAN, style: "steps" },
  {
    key: "sticky",
    label: "Sticky coat",
    level: (g) => STICKY_FROM.reduce((n, v) => n + (g[G.adhesion] >= v ? 1 : 0), 0),
    names: STICKY,
    style: "kinds",
  },
  {
    // What growing past the single-cell limit needs, with a sticky coat (`canTissue`), then what a Body needs
    // to become a creature: offered to the lone cell too, since its line grows into tissue.
    key: "specialised",
    label: "Specialisation",
    level: (g) => (g[G.differentiation] >= TISSUE_DIFF ? 1 : 0) + (g[G.differentiation] >= ORGAN_DIFF ? 1 : 0),
    names: ["none", "tissue", "organs"],
    style: "kinds",
  },
]);

/**
 * Each part's level for a genome, in `CELL_PARTS` order.
 * @param {Genome} genome
 * @returns {number[]}
 */
export function partLevels(genome) {
  const p = expressCell(genome);
  return CELL_PARTS.map((d) => d.level(genome, p));
}

/**
 * A part whose level differs between a parent and a daughter.
 * @typedef {object} PartChange
 * @property {string} key
 * @property {number} from level
 * @property {number} to level
 * @property {string} text as the player reads it: "Jet gained", "Flagella 2 to 3", "Size: Small to Medium"
 * @property {boolean} gain a new part, or a step up
 */

/**
 * How a part's change reads.
 * @param {PartDef} d
 * @param {number} from
 * @param {number} to
 */
function changeText(d, from, to) {
  if (d.style === "count") return `${d.label} ${d.names[from]} → ${d.names[to]}`;
  if (d.style === "kinds") return `${d.label}: ${d.names[from]} → ${d.names[to]}`;
  if (from === 0) return `${d.label} gained`;
  if (to === 0) return `${d.label} lost`;
  return `${d.label} ${d.names[from]} → ${d.names[to]}`;
}

/**
 * The parts a daughter changes against her parent, as the player sees them.
 * @param {Genome} parent
 * @param {Genome} child
 * @returns {PartChange[]}
 */
export function partChanges(parent, child) {
  const pp = expressCell(parent);
  const pc = expressCell(child);
  /** @type {PartChange[]} */
  const out = [];
  for (const d of CELL_PARTS) {
    const from = d.level(parent, pp);
    const to = d.level(child, pc);
    if (from !== to) out.push({ key: d.key, from, to, text: changeText(d, from, to), gain: to > from });
  }
  return out;
}
