// @ts-check
// Tissue: how a body grows past the size one cell can be (phase 5 of docs/log/2026-12-18-one-climb-plan.md).
// A single cell is limited in size by diffusion: food and oxygen must cross its membrane and reach its
// middle, so past a radius a lone cell pays steeply to stay alive. A body grows past that limit as tissue:
// many cells held together and sharing work, which a line can do only if its cells can stick
// (`TISSUE_ADHESION`) and specialise (`TISSUE_DIFF`). The rule is the same for every line (pillars 5 and 6):
// the player's body becomes many cells the way a wild one would, by its genes, never by a progress bar.
// A tissue body is still one agent: its cell count is derived from its size. Pure functions; no state.

import { G } from "./genome.js";

/** The largest radius a lone cell keeps without paying for diffusion; past it a body is tissue or a giant. */
export const SINGLE_CELL_RADIUS = 25;
/** Stickiness a line's cells need to hold together as tissue. */
export const TISSUE_ADHESION = 0.4;
/** Specialisation a line's cells need to share the work of one body as tissue. */
export const TISSUE_DIFF = 0.15;
/**
 * Specialisation at which a body's cells have become organs rather than germ cells: a Body with this much,
 * held a while, is ready to become a creature (`CREATURE_DIFF` in the Cell stage).
 */
export const ORGAN_DIFF = 0.35;
/**
 * A tissue body's cells, for counting them: bundles of `BUNDLE_CELLS`, a body of radius R holding about
 * (R / `BUNDLE_RADIUS`)^2 bundles. So the first tissue is about 190 cells, a Body from 390 and the biggest about
 * 1080, as rotifers and gastrotrichs are: the smallest real animals with muscle, a gut and nerves, which these
 * bodies grow (the user, 2026-12-22; they were counted at 6 to 36, too few for any organ). What cells share
 * (a bite, the work of living) they share by bundles, so the count is what a body is, not a rule of play.
 */
export const BUNDLE_RADIUS = 10;
export const BUNDLE_CELLS = 30;
/**
 * A lone cell past the limit pays this power of how far past it is, on its whole upkeep: a giant of radius
 * 30 pays 1.44 times, of 40 2.56 times, so lone giants stay rare, costly predators.
 */
export const DIFFUSION_POWER = 2;
/**
 * What tissue costs and saves, per unit of a cell's upkeep: holding a body together burns more
 * (`TISSUE_UPKEEP`, as fusing did), and division of labour saves up to `TISSUE_SHARING` once a body has
 * eight bundles of cells or more (`sharesOf`).
 */
export const TISSUE_UPKEEP = 1.1;
export const TISSUE_SHARING = 0.3;
/**
 * How much faster a tissue body swims at full specialisation: its somatic cells only swim, as a colony's
 * swimmers do; what they cost is the specialisation that keeps them from dividing.
 */
export const TISSUE_SWIM = 0.3;

// How a body of many cells lives, against a cell (the user, 2026-12-22: the two must differ in play, not only in
// looks). A cell is its own germ line: it divides in two, and is gone in its daughters. A body has cells given
// over to staying alive, so it stays: it bears young and lives on, it is eaten away cell by cell rather than
// killed at a bite, and it heals. The same rules for every line (pillar 6).

/** Share of a body's stores its young is given, and the share that making it burns. */
export const YOUNG_STORES = 0.35;
export const YOUNG_COST = 0.15;
/** How grown the young is, as a share of its adult mass: small, and it must feed. */
export const YOUNG_GROWN = 0.4;
/**
 * Share of a whole body a full bite tears away, for a mouth as wide as the body; less as the mouth is narrower,
 * by the square of its width over the body's (`tornBy`). So one hunter of a body's own size takes about twenty
 * good bites to bring it down, and a pack of smaller ones can.
 */
export const TEAR = 0.075;
/** A body torn down to this share of its adult mass has lost too many cells to hold together: it dies. */
export const BODY_LAST = 0.25;
/** A body heals out of its stores while they are above this share of what having young needs. */
export const HEAL_ABOVE = 0.25;
/** Fastest a body heals, in shares of its adult mass a second. */
export const HEAL_RATE = 0.02;

/**
 * Share of a body's whole mass one bite tears away, before its wall and its spikes: by the mouth's width against
 * the body's.
 * @param {number} gape the widest thing the mouth takes
 * @param {number} radius the body's
 */
export function tornBy(gape, radius) {
  const share = Math.min(1, gape / Math.max(1e-6, radius));
  return TEAR * share * share;
}

/**
 * The cells a body has now: its whole count, less what has been torn from it or not yet grown.
 * @param {number} cells its count when whole (`cellsOf`)
 * @param {number} growth share of its adult mass it has
 */
export function cellsLeft(cells, growth) {
  return cells > 1 ? Math.max(1, Math.round(cells * Math.min(1, growth))) : 1;
}

/**
 * Whether a line's cells can grow past the single-cell limit as tissue: sticky and specialised enough.
 * @param {ArrayLike<number>} genome
 */
export function canTissue(genome) {
  return genome[G.adhesion] >= TISSUE_ADHESION && genome[G.differentiation] >= TISSUE_DIFF;
}

/**
 * How many cells a body of this adult radius is made of: 1 up to the single-cell limit, then about its
 * area in bundles of tissue cells.
 * @param {number} radius
 * @param {boolean} tissue whether the line can grow as tissue (`canTissue`); a lone giant is one cell
 */
export function cellsOf(radius, tissue) {
  if (!tissue || radius <= SINGLE_CELL_RADIUS) return 1;
  return Math.max(2 * BUNDLE_CELLS, Math.round(BUNDLE_CELLS * (radius / BUNDLE_RADIUS) ** 2));
}

/**
 * How many ways a body of this many cells shares what befalls it: its bundles, or 1 for a lone cell.
 * @param {number} cells
 */
export function sharesOf(cells) {
  return cells > 1 ? Math.max(2, Math.round(cells / BUNDLE_CELLS)) : 1;
}

/**
 * The upkeep multiplier of a body of this adult radius: 1 for a cell within the limit; tissue's cost and
 * shared work for a tissue body; diffusion's steep cost for a lone cell past the limit.
 * @param {number} radius
 * @param {boolean} tissue
 */
export function bodyUpkeep(radius, tissue) {
  if (radius <= SINGLE_CELL_RADIUS) return 1;
  if (!tissue) return (radius / SINGLE_CELL_RADIUS) ** DIFFUSION_POWER;
  const shares = sharesOf(cellsOf(radius, true));
  return TISSUE_UPKEEP * (1 - TISSUE_SHARING * Math.min(1, (shares - 1) / 7));
}
