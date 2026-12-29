// @ts-check
// Building under the sea (docs/design/building-editor.md, "Under the sea"): what takes the place of whatever burns, blows,
// keeps off the rain or has to be climbed, age by age, so that everything laid out for the land can stand on the sea floor.
// Pure.

import { ROOF_FINISHES, WALL_FINISHES } from "../build/finishes.js";
import { buildingPart, thereIs } from "./building-parts.js";

const DOORS = ["weeddoor", "shelldoor", "shelldoor", "shelldoor", "hatchdoor", "hatchdoor"];
const PANES = ["peephole", "peephole", "porthole", "porthole", "bubblewindow", "bubblewindow"];
/** @param {string} kind */
const always = (kind) => Array(6).fill(kind);

/** What stands there instead, age by age; "" for nothing. Each goes on the way the one it replaces does. @type {Readonly<Record<string, readonly string[]>>} */
const INSTEAD = Object.freeze({
  flap: DOORS, door: DOORS, archdoor: DOORS, rounddoor: DOORS, doubledoor: DOORS, fandoor: DOORS,
  window: PANES, shutters: PANES, hidewindow: PANES, sash: PANES, dormer: PANES,
  firebowl: always("vent"), rack: always("netline"), washing: always("netline"),
  chimney: always("bubbler"), smokehole: always("bubbler"), smokestack: always("bubbler"),
  beacon: always("glowstalk"), altar: always("pearl"),
  waterwheel: always("currentwheel"), millsails: always("currentwheel"), turbine: always("tidemill"), solar: always(""),
  aerial: always("floats"), dish: ["", "", "", "", "", "sonar"],
  steps: always(""), ramp: always(""), ladder: always(""), awning: always(""), canopy: always(""), fins: always(""), aircon: always(""), wirepole: always("glowlamp"),
  lantern: always("glowpod"), gaslamp: always("glowlamp"), poles: always("floats"),
  woodpile: always("pots"), cart: always("pots"), bush: always("coralbush"), tree: always("kelp"), roofgarden: always("coralbush"), well: always("bubbler"), fountain: always("anemone"),
});
/** What the land's stuffs are made of instead. @type {Readonly<Record<string, string>>} */
const STUFFS = Object.freeze({ hide: "weed", wattle: "weed", thatch: "weed", turf: "crust", mud: "crust", logs: "coral", planks: "scales", frame: "gloss", tiles: "scales", slate: "nacre", solar: "curtain" });

/** The same kind of piece under the sea in an age; "" when there is nothing like it. @param {string} kind @param {number} age */
export const atSea = (kind, age) => (thereIs(buildingPart(kind), true) ? kind : INSTEAD[kind]?.[age] ?? "");
/** @param {string} finish */
export const stuffAtSea = (finish) => STUFFS[finish] ?? finish;

/** The stuffs there are. @param {boolean} [sea] */
export const wallsOf = (sea) => WALL_FINISHES.filter((f) => thereIs(f, sea));
/** @param {boolean} [sea] */
export const roofsOf = (sea) => ROOF_FINISHES.filter((f) => thereIs(f, sea));
/** Every kind that is changed, for a test to hold this to. */
export const REPLACED = Object.freeze(Object.keys(INSTEAD));
