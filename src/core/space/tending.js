// @ts-check
// How an empire makes a world of its own better: what climate it could be brought to, how far its machines get in
// a second with goods and without, and whether a living thing would hold on there. The world itself obeys the
// same rules as when the player works on it (terraform.js, biota.js): it slips back unless a food web holds it.
// What empires do with this in the stage is in src/core/stages/space-tending.js. Pure.

import { LINK, sketchOf, wouldFill } from "./biota.js";
import { DIAL, HOLDS_AIR, levelOf, temperatureOf } from "./terraform.js";
import { WORLD_TYPES } from "./system.js";

/** @typedef {import("./system.js").Planet} Planet */
/** @typedef {import("./terraform.js").Climate} Climate */
/** @typedef {import("./biota.js").Line} Line */
/** @typedef {import("./biota.js").Role} Role */
/** @typedef {import("./goods.js").GoodKey} GoodKey */

/**
 * The world an empire is working on.
 * @typedef {object} Work
 * @property {number} star
 * @property {number} world
 * @property {number} heat kelvin by hand it is to be brought to
 * @property {number} level how livable it would then be
 * @property {number} until space time at which they give it up, unless it has come on
 * @property {number} held most links of the food web that have held there
 * @property {Record<GoodKey, number>} fuel seconds the load of each good now in use still lasts
 * @property {GoodKey | ""} short the good without which it gets no further
 * @property {Role | ""} lacks the living thing it wants, and that none of their worlds has
 * @property {number} asked space time since when it has wanted what it wants now
 * @property {number} grow space time until which what was last brought is given to take hold
 * @property {{ star: number, world: number, id: string, by: number, at: number } | null} coming living things under way, whose they were, and when they arrive
 * @property {number} sent space time at which their own search among wild worlds begins to bring word, or 0
 * @property {{ role: Role | "", seen: number, best: import("../stages/space-tending.js").Found | null }} search what it is looking for among its own worlds, one of them at a time, and the best yet
 * @property {number} looked how many wild worlds it has looked over
 */

export const TENDING = Object.freeze({
  /** Kelvin, air and water a second, with a load of the good that drives it in use; without one, this share of it. */
  heat: 0.26,
  air: 0.0036,
  water: 0.002,
  bare: 0.42,
  /** Most kelvin they would add or take by hand: beyond it a world is left as it is. */
  most: 105,
  /** How near the ideal warmth they bring it, kelvin: no further than it takes, so worlds stay cold or hot of their kind, and not everything lives on them. */
  near: 38,
  /** Air and water they are after. */
  thick: 1,
  wet: 0.48,
  /** Seconds a load lasts. Antimatter drives the heat, heavy elements the machines for air and water. */
  lasts: 75,
  /** Loads they keep of what they make themselves, to swap and to send, and of what they do not. */
  spare: 7,
  keep: 1,
  /** Seconds a world is worked on with nothing coming of it, and more for each step it comes on. */
  patience: 1200,
  more: 600,
  /** Seconds before their own ships bring word of the wild worlds, and how far those look, light years. */
  search: 600,
  ranges: 60,
  /** Seconds between two worlds, and between two looks for one when there is none. */
  rest: 40,
  idle: 180,
});

/** Which good drives which part of a climate. */
export const DRIVES = Object.freeze({ antimatter: "heat", heavy: "air and water" });

/** The best climate a world could be brought to, or null for one that is not worth the work. @param {Planet} p @returns {{ heat: number, level: number } | null} */
export function aimOf(p) {
  if (!WORLD_TYPES[p.type].rocky || p.radius < HOLDS_AIR) return null;
  const c = { heat: 0, air: TENDING.thick, water: TENDING.wet, life: 0 };
  const off = DIAL.ideal - temperatureOf(p, c);
  const enough = Math.sign(off) * Math.max(0, Math.abs(off) - TENDING.near);
  c.heat = Math.max(-TENDING.most, Math.min(TENDING.most, enough));
  const level = levelOf(p, c);
  return level ? { heat: c.heat, level } : null;
}

/** @param {number} from @param {number} to @param {number} step */
const towards = (from, to, step) => (from < to ? Math.min(to, from + step) : Math.max(to, from - step));

/**
 * Work on a climate for a while.
 * @param {Climate} c changed in place
 * @param {Work} w its `fuel` burns down
 * @param {number} dt seconds
 */
export function push(c, w, dt) {
  const hot = w.fuel.antimatter > 0 ? 1 : TENDING.bare;
  const built = w.fuel.heavy > 0 ? 1 : TENDING.bare;
  c.heat = towards(c.heat, w.heat, TENDING.heat * hot * dt);
  c.air = towards(c.air, TENDING.thick, TENDING.air * built * dt);
  // Seas too deep for them are left as they are.
  if (c.water < TENDING.wet) c.water = towards(c.water, TENDING.wet, TENDING.water * built * dt);
  w.fuel.antimatter = Math.max(0, w.fuel.antimatter - dt);
  w.fuel.heavy = Math.max(0, w.fuel.heavy - dt);
}

/** The good that is still wanting for a climate to come as far as it should, or none. @param {Climate} c @param {Work} w @returns {GoodKey | ""} */
export function behind(c, w) {
  if (Math.abs(c.heat - w.heat) > 12) return "antimatter";
  return c.air < TENDING.thick - 0.2 || c.air > TENDING.thick + 0.3 || c.water < 0.3 ? "heavy" : "";
}

/** How surely a living thing would hold a place in the food web there, 1 and up when it would. @param {Pick<import("./biota.js").Species, "role" | "width" | "ideal">} s @param {readonly Line[]} lines @param {number} kelvin @param {Climate} c */
export const takes = (s, lines, kelvin, c) => wouldFill(s, lines, kelvin, c) / (LINK[s.role] * 1.15);

/**
 * The living thing of a world that would do best somewhere, or null if none would hold on.
 * @param {number} star where from
 * @param {Planet} p
 * @param {Role} role
 * @param {(s: import("./biota.js").Sketch) => number} fares from `takes`
 * @param {string} [not] a species never given away: a people's own kind
 */
export function bestOf(star, p, role, fares, not) {
  let best = null;
  let most = 1;
  for (const s of sketchOf(star, p)) {
    if (s.role !== role || s.id === not) continue;
    const f = fares(s);
    if (f >= most) [best, most] = [s, f];
  }
  return best && { ...best, fares: most };
}
