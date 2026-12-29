// @ts-check
// Your species' name: a Latin-style binomial made once from the world's seed and your first cell's genes,
// as a naturalist would name a new protist, so you have something of your own to care about. The genus
// says what kind of microbe it is; the epithet names what stood out about it. You can rename it, and
// the name is remembered for that world in this browser.

import { Rng } from "../core/rng.js";
import { G } from "../core/genome.js";

/** @typedef {import("../core/genome.js").Genome} Genome */

const ROOTS = ["Chloro", "Pyro", "Glauco", "Thalasso", "Myxo", "Cyclo", "Lepto", "Micro", "Proto", "Eu", "Helio", "Strombo", "Platy", "Xantho", "Rhodo", "Tricho"];
const LINKS = ["", "", "ni", "la", "ro", "sti", "ca"];

/**
 * The genus ending for the kind of microbe a genome builds: a flagellate swims with whips (-monas), a
 * ciliate with a coat of cilia (-cilium), a hunter eats (-phagus), a sticky one lives in clusters
 * (-cystis), a round drifter is a berry (-coccus).
 * @param {ArrayLike<number>} g
 */
function ending(g) {
  if (g[G.diet] > 0.45) return "phagus";
  if (g[G.adhesion] >= 0.4) return "cystis";
  if (g[G.flagella] >= 0.2 && g[G.flagella] >= g[G.cilia]) return "monas";
  if (g[G.cilia] >= 0.3) return "cilium";
  return "coccus";
}

/**
 * The epithet: what stood out about the first cell, compared with an ordinary one.
 * @param {ArrayLike<number>} g
 * @param {Rng} rng
 */
function epithet(g, rng) {
  /** @type {[number, string][]} */
  const traits = [
    [g[G.spines] - 0.2, "spinosa"],
    [g[G.flagella] - 0.35, "velox"],
    [g[G.cilia] - 0.35, "ciliata"],
    [g[G.membrane] - 0.3, "loricata"],
    [g[G.senses] - 0.35, "oculata"],
    [0.3 - g[G.size], "minuta"],
    [g[G.size] - 0.45, "magna"],
    [g[G.headSize] - 0.45, "macrostoma"],
    [g[G.elongation] - 0.4, "elongata"],
    [g[G.pseudopods] - 0.2, "amoeboides"],
  ];
  traits.sort((a, b) => b[0] - a[0]);
  // The most striking trait, or by chance the second when they are close.
  const pick = traits[1][0] > traits[0][0] - 0.03 && rng.chance(0.5) ? traits[1] : traits[0];
  return pick[0] > 0 ? pick[1] : rng.pick(["vulgaris", "communis", "litoralis", "primigenia"]);
}

/**
 * A binomial for the player's species, the same every time for the same world and first cell.
 * @param {string} seed the world's seed
 * @param {ArrayLike<number>} genome the player's first cell
 */
export function speciesName(seed, genome) {
  const rng = new Rng(`${seed}/species`);
  const genus = rng.pick(ROOTS) + rng.pick(LINKS) + ending(genome);
  return `${genus} ${epithet(genome, rng)}`;
}

const STORAGE = "evolve.species.";

/**
 * The name the player gave their species in this world, if any.
 * @param {string} seed
 * @returns {string | null}
 */
export function loadSpeciesName(seed) {
  try {
    return localStorage.getItem(STORAGE + seed);
  } catch {
    return null;
  }
}

/**
 * @param {string} seed
 * @param {string} name
 */
export function saveSpeciesName(seed, name) {
  try {
    localStorage.setItem(STORAGE + seed, name);
  } catch {
    // Storage may be unavailable (a private window); the name lasts for this visit.
  }
}
