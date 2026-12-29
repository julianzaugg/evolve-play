// @ts-check
// What shape one cell is seen to be, by how it lives: the silhouettes that tell the pool's cells apart at a glance, as
// Spore's do (a flask with a neck, a jaw on shoulders, a ball that pulls a snout along, a bell, a spindle, a slug, a
// barrel). Nothing is picked from a list: a genome stands somewhere among these ways of living, and its form is a blend
// of the nearest, so a line's body changes as its life does, a little with each step.
//
// It is a look and where parts sit, never a strength: what a body's shape does to its swimming is read from its plan
// alone (`shapeEffects` in phenotype.js). Shapes that worked on speed and gape were tried and made the pool deadlier
// (docs/log/2026-12-28-cell-like-the-video.md).

import { G } from "./genome.js";

/**
 * @typedef {object} CellForm
 * @property {number[]} widths how wide it is at each joint of its spine, nose first, against a plain oval
 * @property {number} aspect how much longer it is drawn than its plan's length alone makes it
 */

/**
 * One way of living, and the body that goes with it.
 * @typedef {CellForm & { name: string, at: { readonly [gene: string]: number | undefined } }} FormKind `at`: the genes
 *   that make it, by their typical values; a gene left out does not matter to it
 */

/** @type {readonly FormKind[]} */
export const FORMS = Object.freeze([
  // The plain grazer, and the player's first cell: a neck to browse with, its flesh behind.
  { name: "flask", at: { flagella: 0.3, cilia: 0.3, diet: 0.12, pseudopods: 0.05, membrane: 0.25, chlorophyll: 0.05, spines: 0.1 }, widths: [0.95, 0.6, 0.86, 1.26, 1.3], aspect: 1.14 },
  // All cilia and hardly a tail: a bell, broadest where it feeds.
  { name: "bell", at: { flagella: 0.08, cilia: 0.78, diet: 0.05, pseudopods: 0.05, membrane: 0.15, chlorophyll: 0.05, spines: 0.05 }, widths: [1.75, 1.24, 1.02, 0.78, 0.8], aspect: 0.92 },
  // All tail: a ball that draws a snout along in front.
  { name: "tadpole", at: { flagella: 0.62, cilia: 0.28, diet: 0.08, pseudopods: 0.05, membrane: 0.05, chlorophyll: 0.05, spines: 0.05 }, widths: [0.95, 0.46, 0.66, 1.4, 1.55], aspect: 1.16 },
  // It flows over the ground: long, and as broad at one end as the other.
  { name: "slug", at: { flagella: 0.1, cilia: 0.15, diet: 0.12, pseudopods: 0.8, membrane: 0.5, chlorophyll: 0.05, spines: 0.1 }, widths: [1.15, 0.88, 1.04, 0.98, 1.4], aspect: 1.2 },
  // Light-fed: a spindle, wide to the sun and fine at both ends.
  { name: "spindle", at: { flagella: 0.35, cilia: 0.2, diet: 0, pseudopods: 0.05, membrane: 0.25, chlorophyll: 0.7, spines: 0.1 }, widths: [0.62, 1.04, 1.24, 0.94, 0.42], aspect: 1.2 },
  // Spines all round: a ball, for a ball has no soft side.
  { name: "urchin", at: { flagella: 0.3, cilia: 0.25, diet: 0.15, pseudopods: 0.05, membrane: 0.55, chlorophyll: 0.05, spines: 0.72 }, widths: [1, 1, 1, 1, 1], aspect: 0.8 },
  // A thick wall and nothing to run for: a barrel, waisted between its hoops.
  { name: "barrel", at: { flagella: 0.45, cilia: 0.3, diet: 0.1, pseudopods: 0.05, membrane: 0.75, chlorophyll: 0.05, spines: 0.05 }, widths: [1.7, 0.94, 1.06, 0.92, 1.7], aspect: 0.96 },
  // It hunts: all jaw and shoulder, drawn away to a tail.
  { name: "hunter", at: { flagella: 0.58, cilia: 0.35, diet: 0.8, pseudopods: 0.05, membrane: 0.2, chlorophyll: 0.02, spines: 0.1 }, widths: [1.75, 1.24, 0.94, 0.7, 0.6], aspect: 1.2 },
]);

/** How sharply the nearest way of living outweighs the rest: at 0 every cell is the same average. */
const NEARNESS = 9;

/**
 * The form of a genome's one cell.
 * @param {ArrayLike<number>} g
 * @returns {CellForm}
 */
export function cellForm(g) {
  const widths = [0, 0, 0, 0, 0];
  let aspect = 0;
  let sum = 0;
  for (const kind of FORMS) {
    let far = 0;
    for (const [key, v] of Object.entries(kind.at)) if (v !== undefined) far += (g[G[key]] - v) ** 2;
    const weight = Math.exp(-NEARNESS * far) + 1e-9;
    kind.widths.forEach((w, j) => (widths[j] += w * weight));
    aspect += kind.aspect * weight;
    sum += weight;
  }
  return { widths: widths.map((w) => w / sum), aspect: aspect / sum };
}
