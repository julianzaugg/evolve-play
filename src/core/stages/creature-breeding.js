// @ts-check
// How a young creature comes by its genes: a mix of its parents' and a few changes, each on its own named stream, by the
// same rules for every line. Its body is its species' (creature-species.js).

import { crossover, mutate, THEMES } from "../genome.js";
import { bornOf } from "./creature-species.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("../anatomy/genes.js").AnatomyGenes} AnatomyGenes */

/**
 * The genes of one young.
 * @param {{ genome: Genome, anatomy: AnatomyGenes, style?: number }} mother
 * @param {{ genome: Genome, anatomy: AnatomyGenes, style?: number }} father of the same species
 * @param {Rng} rng the birth's own stream
 * @returns {{ genome: Genome, anatomy: AnatomyGenes, style: number }}
 */
export function conceive(mother, father, rng) {
  const theme = rng.fork("theme").int(0, THEMES.length);
  const genome = mutate(crossover(mother.genome, father.genome, rng.fork("mix")), rng.fork("genome"), { theme, rate: 0.2 });
  return { genome, anatomy: bornOf(mother.anatomy, father.anatomy, rng.fork("body")), style: mother.style ?? 0 };
}
