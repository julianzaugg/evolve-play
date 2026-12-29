// @ts-check
// Each place in the pool has a staple food of its own, and each staple is guarded: it takes one kind of part
// to eat it (docs/design/cell-ecology.md, "Locks and keys"). A cell without the part finds the place poor and
// its food shut; one that has evolved it finds a larder nobody else can open. So where a line can live follows
// from the parts it carries, and there is a reason to go where a new part can be had. The guards are the ones
// algae really have: a shell of silica (diatoms), a poison (red-tide dinoflagellates), a clump of sticky debris that has caught
// them as it sinks (marine snow, which amoebae pull apart), and
// water too hot for most to follow them into (vent bacteria). The same rules for every cell. Pure data and
// functions; no state.

import { HABITAT } from "./habitats.js";

/** What guards a piece of food, by index. */
export const GUARD = Object.freeze({ none: 0, shell: 1, poison: 2, clump: 3, hot: 4 });
export const GUARD_COUNT = 5;

/**
 * One staple.
 * @typedef {object} Staple
 * @property {string} name as the player reads it
 * @property {number} habitat the place it grows in
 * @property {number} share of the algae sprouting well inside that place that are this staple
 * @property {number} rich how many times a plain alga's energy a piece holds: the reward for the part
 * @property {number} most pieces the pool holds at once. What nobody can eat would otherwise pile up and
 *   crowd out the algae everyone eats; past it a plain alga sprouts instead
 */

/** The staples, by guard. @type {readonly (Staple | null)[]} */
export const STAPLES = Object.freeze([
  null,
  Object.freeze({ name: "Shelled algae", habitat: HABITAT.reef, share: 0.6, rich: 1.6, most: 55 }),
  Object.freeze({ name: "Poison algae", habitat: HABITAT.weed, share: 0.5, rich: 1.6, most: 55 }),
  Object.freeze({ name: "Sticky clumps", habitat: HABITAT.sand, share: 0.7, rich: 2, most: 55 }),
  Object.freeze({ name: "Vent bacteria", habitat: HABITAT.vents, share: 1, rich: 2, most: 45 }),
]);

/** Smallest alga a guard is worth: a speck is too fine to have a shell or be dug for. */
export const GUARDED_FROM = 2;

/**
 * The guard an alga sprouting at a point has, if any.
 * @param {import("./habitats.js").Habitats} habitats
 * @param {number} x
 * @param {number} y
 * @param {number} u a uniform random number
 * @param {ArrayLike<number>} held how many pieces of each guard the pool holds now
 * @returns {number} see `GUARD`
 */
export function guardOf(habitats, x, y, u, held) {
  for (let g = GUARD.shell; g <= GUARD.clump; g++) {
    const s = /** @type {Staple} */ (STAPLES[g]);
    const share = s.share * habitats.weight(s.habitat, x, y);
    if (u < share) return held[g] < s.most ? g : GUARD.none;
    u -= share;
  }
  return GUARD.none;
}
