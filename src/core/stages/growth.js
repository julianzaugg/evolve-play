// @ts-check
// Somatic growth: a cell is born small and grows as it feeds, then divides into two small daughters.
// Binary fission halves the body, so a newborn has half its adult mass; the energy a cell has stored on
// the way to dividing is its growth, so the body and the energy bar rise together and there is no second
// economy to balance. Across generations the size gene sets how big "grown" is.

import { SINGLE_CELL_RADIUS } from "../tissue.js";

/** Share of adult mass a daughter is born with: fission halves the body. */
export const NEWBORN = 0.5;
/** Fastest a body grows, in shares of adult mass per second, so a sudden meal swells it smoothly. */
export const GROWTH_RATE = 0.25;

/**
 * How grown a body with this much stored energy should be, as a share of adult mass: newborn size until
 * its stores pass that share of what dividing needs, then growing with them, full grown when ready.
 * @param {number} energy
 * @param {number} reproduceAt energy dividing needs
 */
export function growthTarget(energy, reproduceAt) {
  return Math.max(NEWBORN, Math.min(1, energy / reproduceAt));
}

/**
 * Energy a body yields per unit of adult mass it gives up when its stores run dry: a starving cell lives
 * off its own body, shrinking and slowing, rather than dying the moment its stores are empty. A full-grown
 * cell lasts about as long again as a full store, so hunger is a long, visible push to eat, and the deaths
 * that come quickly are the ones other cells cause.
 */
export const BODY_ENERGY = 2.5;
/** A starving body this small (share of adult mass) has nothing left to give: the cell dies. */
export const STARVE_FLOOR = 0.25;

/**
 * Pay an energy deficit from the body.
 * @param {number} growth share of adult mass now
 * @param {number} deficit energy owed (positive)
 * @param {number} adultMass
 * @returns {number} the share of adult mass left; below `STARVE_FLOOR` the cell has starved
 */
export function starveGrowth(growth, deficit, adultMass) {
  return growth - deficit / (Math.max(1e-6, adultMass) * BODY_ENERGY);
}

/**
 * Cells this big (adult radius) are past the single-cell limit: tissue bodies if their line can grow as
 * tissue, else giants, the pool's large lone predators, paying for diffusion (`src/core/tissue.js`).
 */
export const GIANT_RADIUS = SINGLE_CELL_RADIUS;

/**
 * How much bigger, in radius, each size tier starts than the one before it, and how much bigger a line
 * grows each time it grows a tier (`grownSize`): enough that a line two growths on no longer meets the
 * cells it grew up among (`MEET_RATIO` 2 in depth.js), and that each growth moves the cell among new
 * neighbours, as each of Spore's does (the user, 2026-12-19; the tiers were 1.15 to 1.25 apart, so a growth
 * changed nothing the player could see).
 */
export const TIER_STEP = 1.44;

/** The tier from which a body is tissue, past the single-cell limit, and the last, the Body. */
export const TISSUE_TIER = 4;
export const BODY_TIER = 5;

/**
 * Size tiers of a body's adult radius, smallest first, each from its radius up to the next (the last up to
 * `MAX_RADIUS`). Information for the player (the HUD names the tier and announces each new one, the camera
 * frames by it, and the Cell editor grows a line one tier at a time); no rule of the pool reads them. The
 * cell tiers are `TIER_STEP` apart, counted down from the single-cell limit, so the player's first cell (an
 * adult radius of about 7.9) is Tiny; past the limit come the tissue tiers, Tissue and Body, which only a
 * line that can grow as tissue reaches (`canTissue`).
 */
export function sizeTiers() {
  const step = (/** @type {number} */ k) => SINGLE_CELL_RADIUS * Math.pow(TIER_STEP, k);
  return Object.freeze([
    Object.freeze({ name: "Tiny", from: 0 }),
    Object.freeze({ name: "Small", from: step(-3) }),
    Object.freeze({ name: "Medium", from: step(-2) }),
    Object.freeze({ name: "Large", from: step(-1) }),
    Object.freeze({ name: "Tissue", from: step(0) }),
    Object.freeze({ name: "Body", from: step(1) }),
  ]);
}

/**
 * Index of the size tier for an adult radius.
 * @param {ReadonlyArray<{ from: number }>} tiers
 * @param {number} radius
 */
export function tierOf(tiers, radius) {
  let t = 0;
  while (t + 1 < tiers.length && radius >= tiers[t + 1].from) t++;
  return t;
}
