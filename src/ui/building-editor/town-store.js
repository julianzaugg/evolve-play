// @ts-check
// The player's own buildings, kept in the browser: every one they put on the shelf, and the ones they designed for their
// people, by kind and age.

import { AGES } from "../../core/building/ages.js";
import { packBuilding, unpackBuilding } from "../../core/building/building.js";
import { Kept } from "../build-editor/shelf.js";

/** @typedef {import("../../core/building/building.js").BuildingDesign} BuildingDesign */
/** @typedef {import("../../core/building/building-maker.js").TownBook} TownBook */

export const BUILDINGS_KEPT = new Kept("evolve.buildings", packBuilding, unpackBuilding);

const KEY = "evolve.town";
/** What stands on the sea floor is kept by itself, so that no town on land is ever built of it. */
const SEA_KEY = "evolve.seatown";

/** What the player designed for their people. @param {boolean} [sea] for the sea floor @returns {TownBook} */
export function townNow(sea = false) {
  /** @type {Record<string, Record<number, BuildingDesign>>} */
  const out = {};
  try {
    const all = JSON.parse(localStorage.getItem(sea ? SEA_KEY : KEY) ?? "{}");
    for (const text of Object.values(all ?? {})) {
      try {
        // Each text says its own kind and age, whatever it was kept under.
        const d = unpackBuilding(String(text));
        if (!!d.sea === sea) (out[d.kind] ??= {})[d.age] = d;
      } catch {
        // One that cannot be read is built the ready way.
      }
    }
  } catch {
    // Nothing kept, or no store.
  }
  return out;
}

/** @param {TownBook} book @param {boolean} [sea] */
export function setTownNow(book, sea = false) {
  const texts = Object.values(book).flatMap((ages) => Object.values(ages).map((d) => [`${d.kind}@${AGES[d.age].key}`, packBuilding(d)]));
  try {
    localStorage.setItem(sea ? SEA_KEY : KEY, JSON.stringify(Object.fromEntries(texts)));
    return true;
  } catch {
    return false;
  }
}
