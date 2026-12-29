// @ts-check
// Depth in the pool (phase 1 of docs/log/2026-12-18-one-climb-plan.md): the water column is a real
// coordinate, so the size tiers share the pool but not the plane. Depth runs from 0 (the bright surface
// film) to 1 (the floor). A body rests at a depth set by its adult size (bigger bodies settle lower, as
// settling speed grows with size) and by its light needs (chloroplast lines hold shallower), and two
// bodies, or a body and food, interact only when their depths are close (`meets`). There are no
// crossings (the user, 2026-12-18): a body never dives or rises after prey; the only way into another
// layer is to grow into it. Depth is on a log scale of radius, so "close in depth" means "close in size
// by a ratio": a hunter still meets prey its mouth can take (gape is about its own radius), but a body
// never meets life a few tiers smaller. Pure functions; no state.

/** Adult radius that rests at the top of the column (depth 0); smaller bodies rest there too. */
export const SHALLOW_RADIUS = 4;
/** Adult radius that rests on the floor (depth 1); bigger bodies rest there too. */
export const FLOOR_RADIUS = 40;
const SPAN = Math.log(FLOOR_RADIUS / SHALLOW_RADIUS);

/**
 * Largest ratio of adult radii at which two bodies resting at their own depths still meet. 2 keeps a
 * hunter with prey up to half its size, and keeps one 1.5x tier above and below in reach but not two.
 */
export const MEET_RATIO = 2;
/** Depth difference within which two things meet: `MEET_RATIO` on the depth scale. */
export const MEET_DEPTH = Math.log(MEET_RATIO) / SPAN;

/** How much shallower a body with full chlorophyll rests, towards the light: a trade-off, as the shallow
 * water is the small bodies' layer. */
export const LIGHT_LIFT = 0.15;
/** How fast light fades with depth: light at depth z is exp(-LIGHT_FALL z), about 0.3 on the floor. */
export const LIGHT_FALL = 1.2;
/** Seconds a body takes to settle most of the way (63%) to a new resting depth, after it grows. */
export const SETTLE_TIME = 1.4;

/**
 * Food rests where the eaters it suits live: at the depth of a body this many times its radius. A speck
 * (1.2) sits with Tiny cells, an alga (2.4) with Medium ones, a large alga (5.5) low, with big bodies.
 */
export const FOOD_EATER = 4;
/** Spread of food depths around their class's depth, in shares of `MEET_DEPTH`, so neighbours reach some. */
export const FOOD_SPREAD = 0.8;

/**
 * The depth an adult radius rests at, before light needs.
 * @param {number} radius
 */
export function depthOfRadius(radius) {
  const z = Math.log(Math.max(1e-6, radius) / SHALLOW_RADIUS) / SPAN;
  return z < 0 ? 0 : z > 1 ? 1 : z;
}

/**
 * The depth a body rests at.
 * @param {number} adultRadius
 * @param {number} chlorophyll the chlorophyll gene, 0..1
 */
export function restingDepth(adultRadius, chlorophyll) {
  const z = depthOfRadius(adultRadius) - LIGHT_LIFT * chlorophyll;
  return z < 0 ? 0 : z;
}

/**
 * Whether two things at these depths meet: bodies that can touch, bite, see or eat one another.
 * @param {number} zi
 * @param {number} zj
 */
export function meets(zi, zj) {
  const d = zi - zj;
  return d <= MEET_DEPTH && d >= -MEET_DEPTH;
}

/**
 * Light at a depth, as a share of the light at the surface.
 * @param {number} z
 */
export function lightAtDepth(z) {
  return Math.exp(-LIGHT_FALL * z);
}

/**
 * The depth a food item rests at.
 * @param {number} foodRadius its class's radius
 * @param {number} u a uniform random number for its place in the spread
 */
export function foodDepth(foodRadius, u) {
  const z = depthOfRadius(foodRadius * FOOD_EATER) + (u - 0.5) * FOOD_SPREAD * MEET_DEPTH;
  return z < 0 ? 0 : z > 1 ? 1 : z;
}

/**
 * How far apart the currents of the surface and the floor are, in pools' lengths: the water at each depth runs as the
 * surface's does somewhere else, so currents slide over one another, while those of one layer run nearly together.
 */
export const SHEAR = Object.freeze([0.37, 0.61]);
/** How much slower the floor's currents are than the surface's. */
export const DEEP_CALM = 0.35;

/**
 * One step of a body settling towards its resting depth.
 * @param {number} z
 * @param {number} rest
 * @param {number} dt seconds
 */
export function settle(z, rest, dt) {
  return rest + (z - rest) * Math.exp(-dt / SETTLE_TIME);
}
