// @ts-check
// Food comes in sizes, so each size of cell lives differently: tiny cells live on specks they can take
// whole, bigger mouths can swallow large algae that small cells cannot, and big cells get little from
// specks, which slip through a mouth built for bigger meals. Food is gape-limited as prey is.

/**
 * How many times the energy of the pool's first algae each sprout carries, and how many times fewer
 * sprout: the same food in fewer, richer pieces. At 1 the pool held about 1300 algae, 22 to 28 of them
 * in view, which read as a carpet of food rather than Spore's scattered pieces (the user, 2026-12-15).
 * Every sprouting rate and the pool's algae capacity are divided by it, so the supply is unchanged.
 */
export const ALGAE_RICHNESS = 2;

/** Radius of a colonial alga, the biggest food there is. */
export const COLONIAL_R = 10;

/**
 * Kinds of algae by size: radius in world units, energy, their share of new sprouts, and whether they swim.
 * The expected energy per sprout is 0.22 times `ALGAE_RICHNESS`.
 * A swimmer is a motile alga, as Chlamydomonas is: a speck's worth of food that swims in bursts on its two
 * flagella and darts from an approaching mouth (`SWIMMER_SPEED`), so the smallest cells have something
 * alive to chase and the play plane moves even where no other cell is in view (2026-12-15; they took a
 * fifth of the sprouts from the specks, carrying a speck's energy, so the food supply is unchanged).
 */
export const FOOD_CLASSES = Object.freeze(
  [
    { name: "speck", r: 1.2, energy: 0.08, share: 0.3, swims: false },
    { name: "alga", r: 2.4, energy: 0.22, share: 0.4, swims: false },
    { name: "large alga", r: 5.5, energy: 0.92, share: 0.1, swims: false },
    { name: "swimmer", r: 1.6, energy: 0.08, share: 0.2, swims: true },
    // A colonial alga, as Volvox is: a hollow ball of hundreds of little cells, far too wide for any mouth
    // below the Large tier (it needs a gape of about 17), and as rich for its size as a large alga. It rests
    // near the floor and sprouts only with depth layers on (`LAYERED_SHARES`): the staple of the biggest
    // cells and tissue bodies, whose mouths let most of a smaller alga slip (2026-12-22).
    { name: "colonial alga", r: COLONIAL_R, energy: 3, share: 0, swims: false },
  ].map((c) => Object.freeze({ ...c, energy: c.energy * ALGAE_RICHNESS })),
);
/** A swimming alga's cruising speed in world units a second, in bursts; it darts at `SWIMMER_DART` times this. */
export const SWIMMER_SPEED = 5;
export const SWIMMER_DART = 3;
/** How far beyond a cell's edge a swimming alga notices it and darts away (world units). */
export const SWIMMER_WARY = 10;
/**
 * The widest food a mouth can take, as a share of its gape (which is measured for prey bodies): large
 * algae need a mouth of about 9, which cells reach at the Small size tier.
 */
export const FOOD_GAPE = 0.6;
/**
 * A mouth gets all of a food item whose radius is at least 1/FINE_RATIO of the cell's, and less of finer
 * food: big mouths lose the finest specks, which keeps specks a living for small cells.
 */
const FINE_RATIO = 4;
/**
 * Food bodies reach this far beyond their radius: a large alga is a clump of cells held in jelly, and the
 * jelly is what other cells bump into and what the renderer draws as its edge. Eating still measures
 * the clump's cells (its radius) against the mouth.
 */
export const FOOD_BODY = 1.5;
/** Mass per unit of radius squared, about a cell's (a large alga weighs about half a small cell). */
export const FOOD_DENSITY = 0.012;
/** Meat richer than this (energy) is eaten a mouthful at a time rather than at once. */
export const MOUTHFUL_FROM = 0.3;
/** A body bigger than this (radius) takes bigger mouthfuls, in proportion to its radius (`mouthfulRate`). */
const MOUTHFUL_BODY = 14;

/**
 * How many times faster than an ordinary cell a body eats what it eats in mouthfuls: a big mouth bites off more.
 * @param {number} cellR the eater's radius
 */
export function mouthfulRate(cellR) {
  return Math.max(1, cellR / MOUTHFUL_BODY);
}

/** Algae richer than this are eaten a mouthful at a time: large algae, never specks or plain algae. */
const ALGA_MOUTHFUL_FROM = MOUTHFUL_FROM * ALGAE_RICHNESS;

/**
 * Whether a piece of food is eaten a mouthful at a time rather than at once.
 * @param {number} kind 0 for algae, 1 for meat
 * @param {number} energy what is left of it
 */
export function inMouthfuls(kind, energy) {
  return energy > (kind ? MOUTHFUL_FROM : ALGA_MOUTHFUL_FROM);
}
/** The widest solid body any food has: a colonial alga's ball, or a big scrap of meat. */
export const MAX_FOOD_BODY = 15.5;

/**
 * Radius of a scrap of meat as drawn, and of its solid body: it shrinks as the scrap is eaten.
 * @param {number} energy
 */
export function meatRadius(energy) {
  return 2.4 + Math.sqrt(energy) * 4.5;
}

/**
 * Radius of a food piece's body: a large alga's jelly, a scrap of meat, or a plain alga.
 * @param {number} kind 0 for algae, 1 for meat
 * @param {number} r the food's radius (algae)
 * @param {number} energy what is left of it
 */
export function foodBody(kind, r, energy) {
  return kind ? meatRadius(energy) : r * FOOD_BODY;
}

/**
 * Whether a piece of food is solid to a cell: anything eaten a mouthful at a time is, until it is gone,
 * so a cell eats it from its edge rather than swimming over it; so is an alga too big for the mouth.
 * @param {number} kind
 * @param {number} energy
 * @param {number} yieldShare what the cell would get from it (`foodYield`)
 */
export function foodIsSolid(kind, energy, yieldShare) {
  return inMouthfuls(kind, energy) || (kind === 0 && yieldShare <= 0);
}

/** The largest food class's radius. */
export const MAX_FOOD_R = Math.max(...FOOD_CLASSES.map((c) => c.r));

/**
 * Shares of new sprouts by class (as `FOOD_CLASSES`) with depth layers on: more large algae, so the deeper
 * layers, where only big bodies reach, pay for growing as the shallow film pays the small
 * (docs/log/2026-12-18-depth-phase1.md), and a few colonial algae near the floor for the biggest
 * (2026-12-22). Same order as `FOOD_CLASSES`; sums to 1.
 */
export const LAYERED_SHARES = Object.freeze([0.25, 0.37, 0.17, 0.2, 0.01]);

/**
 * Pick a food class for a new sprout from a uniform random number.
 * @param {number} u in [0, 1)
 * @param {ReadonlyArray<number> | null} [shares] in place of each class's own share
 */
export function foodClass(u, shares = null) {
  let acc = 0;
  let last = 0;
  for (let k = 0; k < FOOD_CLASSES.length; k++) {
    const share = shares ? shares[k] : FOOD_CLASSES[k].share;
    acc += share;
    if (share > 0) last = k;
    if (u < acc) return k;
  }
  // The shares can sum to just under 1: the last class that sprouts at all.
  return last;
}

/**
 * Share of a food item's energy a cell gets from eating it: none when it is too big for the mouth, all of
 * it when it suits the mouth, and less when it is so fine that much of it slips through. Food without a
 * size (meat) always suits.
 * @param {number} cellR the eater's radius
 * @param {number} gape the eater's mouth
 * @param {number} foodR the food's radius (0 for no size limit)
 */
export function foodYield(cellR, gape, foodR) {
  if (foodR <= 0) return 1;
  if (foodR > FOOD_GAPE * gape) return 0;
  return Math.min(1, (FINE_RATIO * foodR) / cellR);
}
