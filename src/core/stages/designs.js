// @ts-check
// The Cell editor's moments, as in Spore. The two are apart (the user, 2026-12-22): eating fills a growth bar, and
// when it is full the line grows a size tier there in the pool; and the player, when they want new parts, calls a
// mate and meets it (courtship.js), which opens the editor. The variation the line's broods throw up, what the
// mate has that it has not, and the gene fragments it carries are what the editor offers: every one a real allele
// that arose or lived in the pool (pillar 1). Growing at the bar cannot be declined, as in Spore, and is paid for
// as any big cell pays. Pure functions of genomes.

import { G, GENE_COUNT } from "../genome.js";
import { MAX_RADIUS, radiusOf } from "../phenotype.js";
import { CARNIVORE_DIET, CELL_PARTS, PREDATOR_DIET, SIZE_TIERS, partChanges } from "./cell-parts.js";
import { divisionEnergy } from "../agents.js";
import { TIER_STEP, TISSUE_TIER, tierOf } from "./growth.js";
import { canTissue } from "../tissue.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("./fragments.js").Fragment} Fragment */

/** The gene each part the player sees is read from (see `CELL_PARTS`), for taking an offer of it. */
export const PART_GENE = Object.freeze({
  mouth: G.diet,
  size: G.size,
  flagella: G.flagella,
  cilia: G.cilia,
  pseudopods: G.pseudopods,
  jet: G.jet,
  spines: G.spines,
  darts: G.extrusomes,
  toxin: G.toxin,
  eyes: G.senses,
  stylet: G.horns,
  muscle: G.limbGirth,
  tentacles: G.grasp,
  nerve: G.intellect,
  wall: G.membrane,
  chloroplasts: G.chlorophyll,
  shield: G.carotenoid,
  sticky: G.adhesion,
  specialised: G.differentiation,
});

/**
 * A change the player may take in the editor: one gene set to an allele that arose in the line or came
 * from a fragment, as the change it makes to one part.
 * @typedef {object} Offer
 * @property {string} key the part it changes (see `CELL_PARTS`)
 * @property {number} gene
 * @property {number} value
 * @property {string} text as the player reads it: "Jet gained", "Flagella I → II", "Wall: soft pellicle → theca"
 * @property {boolean} gain a new part, or a step up
 * @property {"mutation" | "fragment" | "mate"} from
 * @property {number} [fragment] for a fragment, its index among those the cell carries
 */

/**
 * The part a single gene change makes, against a parent: its change, or null if it changes no part the
 * player sees (or only the size, which the growth bar sets).
 * @param {Genome} parent
 * @param {number} gene
 * @param {number} value
 */
function changeOf(parent, gene, value) {
  const child = new Float32Array(parent);
  child[gene] = value;
  const change = partChanges(parent, child).find((c) => c.key !== "size");
  return change ?? null;
}

/**
 * The offers a brood leaves: each part a daughter changes, as the single gene behind it set to her allele.
 * @param {Genome} parent
 * @param {Genome[]} brood
 * @returns {Offer[]}
 */
export function offersFromBrood(parent, brood) {
  /** @type {Offer[]} */
  const out = [];
  for (const child of brood) {
    for (const c of partChanges(parent, child)) {
      const gene = /** @type {Record<string, number>} */ (PART_GENE)[c.key];
      if (gene === undefined || c.key === "size") continue;
      // The part's change from this gene alone, so taking it changes only that part.
      const own = changeOf(parent, gene, child[gene]);
      if (!own || own.key !== c.key) continue;
      out.push({ key: c.key, gene, value: child[gene], text: own.text, gain: own.gain, from: "mutation" });
    }
  }
  return out;
}

/**
 * The offers the fragments a cell carries make, each as the part it would change.
 * @param {Genome} parent
 * @param {Fragment[]} fragments
 * @returns {Offer[]}
 */
export function offersFromFragments(parent, fragments) {
  /** @type {Offer[]} */
  const out = [];
  fragments.forEach((f, k) => {
    const c = changeOf(parent, f.gene, f.value);
    if (c) out.push({ key: c.key, gene: f.gene, value: f.value, text: c.text, gain: c.gain, from: "fragment", fragment: k });
  });
  return out;
}

/**
 * The offers a mate makes: each part it has a better allele of than the player's line. Two of one line that have
 * lived apart have each kept what served them, so what comes over has been tested by living.
 * @param {Genome} parent
 * @param {Genome} mate
 * @returns {Offer[]}
 */
export function offersFromMate(parent, mate) {
  return offersFromBrood(parent, [mate])
    .filter((o) => o.gain)
    .map((o) => ({ ...o, from: "mate" }));
}

/** The diet of an omnivore with a bite: a jaw that works, in a line that still lives on algae too. */
export const BITE_DIET = (PREDATOR_DIET + CARNIVORE_DIET) / 2;

/**
 * Offers with a gentler one before any mouth that would make a line with no jaw a carnivore outright: the same allele
 * taken in part, as a crossover within the gene leaves a daughter between her parent and the donor. A hunter's mouth
 * was all or nothing, and a grazer that took it starved on the algae round it (2026-12-28).
 * @param {Genome} parent
 * @param {Offer[]} offers
 * @returns {Offer[]}
 */
export function withBite(parent, offers) {
  if (parent[G.diet] > PREDATOR_DIET) return offers;
  const k = offers.findIndex((o) => o.gene === G.diet && o.value >= CARNIVORE_DIET);
  const c = k < 0 ? null : changeOf(parent, G.diet, BITE_DIET);
  if (!c) return offers;
  return [...offers.slice(0, k), { ...offers[k], value: BITE_DIET, text: c.text }, ...offers.slice(k)];
}

/** Most offers kept between visits to the editor: one per part and direction. */
export const MAX_OFFERS = 2 * CELL_PARTS.length;

/**
 * Merge new offers from the line's broods into those kept: one gain and one loss per part, each the one
 * that changes the part furthest (the best gain, the deepest loss), the newer winning a tie. Offers that no
 * longer change a part of the parent are dropped.
 * @param {Offer[]} kept
 * @param {Offer[]} fresh
 * @param {Genome} parent the line as it is now
 * @returns {Offer[]}
 */
export function mergeOffers(kept, fresh, parent) {
  /** @type {Map<string, { offer: Offer, step: number }>} */
  const best = new Map();
  for (const o of [...kept, ...fresh]) {
    const c = changeOf(parent, o.gene, o.value);
    if (!c || c.key !== o.key || c.gain !== o.gain) continue;
    const id = `${o.key}/${o.gain ? "gain" : "loss"}`;
    const step = Math.abs(c.to - c.from);
    if (step >= (best.get(id)?.step ?? -1)) best.set(id, { offer: { ...o, text: c.text }, step });
  }
  return [...best.values()].map((b) => b.offer).slice(0, MAX_OFFERS);
}

/**
 * The size gene that grows a line into its next size tier: `TIER_STEP` times its adult radius, which lands
 * in the next tier as the tiers are that far apart (a cell smaller than a step below Small grows just into
 * it). Past Large a line grows only as tissue (`canTissue`): null when it cannot, or when it is already in
 * the last tier, the Body.
 * @param {Genome} genome
 * @returns {number | null}
 */
export function grownSize(genome) {
  const tiers = SIZE_TIERS;
  const radius = radiusOf(genome[G.size]);
  const next = tierOf(tiers, radius) + 1;
  if (next >= tiers.length || (next >= TISSUE_TIER && !canTissue(genome))) return null;
  const top = next + 1 < tiers.length ? tiers[next + 1].from : MAX_RADIUS;
  const want = Math.min(top * 0.98, Math.max(tiers[next].from * 1.02, radius * TIER_STEP));
  // radiusOf rises with the gene: find the gene for that radius.
  let lo = genome[G.size];
  let hi = 1;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (radiusOf(mid) < want) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Divisions' worth of meals that fill the growth bar, at the line's adult size. */
export const BAR_DIVISIONS = 3;

/**
 * Energy in meals that fills the growth bar for a body of this adult mass.
 * @param {number} adultMass
 */
export function barNeed(adultMass) {
  return BAR_DIVISIONS * divisionEnergy(adultMass);
}

/**
 * The genome a design produces: the daughter's own genes, grown a tier if she grows, with the offers taken.
 * @param {Genome} base
 * @param {number | null} size the grown size gene, or null to keep hers
 * @param {Offer[]} taken
 * @returns {Genome}
 */
export function designedGenome(base, size, taken) {
  const out = new Float32Array(GENE_COUNT);
  out.set(base);
  if (size !== null) out[G.size] = Math.max(out[G.size], size);
  for (const o of taken) out[o.gene] = o.value;
  return out;
}
