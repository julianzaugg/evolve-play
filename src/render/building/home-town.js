// @ts-check
// What a people builds: the player's own designs for their towns, and for everybody else a style of their own, always
// the same for the same people (docs/design/building-editor.md, "One style for a people"). Render-side only: no rule of
// the game knows what a building looks like.

import { LAST_AGE } from "../../core/building/ages.js";
import { kindsIn } from "../../core/building/kinds.js";
import { STYLES, townDesign } from "../../core/building/building-maker.js";
import { Rng } from "../../core/rng.js";

/** @typedef {import("../../core/building/building.js").BuildingDesign} BuildingDesign */
/** @typedef {import("../../core/building/building-maker.js").TownBook} TownBook */

/** @type {TownBook} */
let own = {};
/** @type {Map<string, Record<string, BuildingDesign>>} */
const towns = new Map();

/** What the player's people build from now on. @param {TownBook} book */
export function setHomeTown(book) {
  own = book;
  for (const key of [...towns.keys()]) if (key.startsWith("0@")) towns.delete(key);
}

/**
 * One building of every kind a people has in an age.
 * @param {number} owner 0 the player's lineage, else an empire's id @param {number} hue its colour
 * @param {number} [age] one of AGES (src/core/building/ages.js): the last, for those who fly between the stars
 */
export function townOf(owner, hue, age = LAST_AGE) {
  const key = `${owner}@${age}`;
  let t = towns.get(key);
  if (t) return t;
  const seed = `town-${owner}`;
  const style = owner ? new Rng(seed).pick(STYLES) : "timber";
  t = Object.fromEntries(kindsIn(age).map(({ kind }) => [kind, townDesign(owner ? {} : own, kind, age, { style, hue, seed, rng: (name) => new Rng(name) }).design]));
  towns.set(key, t);
  return t;
}
