// @ts-check
// The pool's places, as the player is told about them: a name, a line for the toast when the player's cell
// first swims well into one, and what living there means, for the "Places in the pool" help page. Numbers
// come from the habitat map's own constants (src/core/stages/habitats.js), so the words never drift from
// the rules.

import { GUARD, STAPLES } from "../core/stages/staples.js";
import { HABITAT, HABITAT_KEYS, HABITAT_LIGHT, HABITAT_NUTRIENTS, SAND_CALM, WEED_DRAG, WEED_SLIP, WEED_TANGLE } from "../core/stages/habitats.js";

/**
 * What each guarded staple takes to eat, by guard (`GUARD`): the part, and what a cell that touches it without
 * one is told.
 * @type {readonly { part: string, shut: string }[]}
 */
export const STAPLE_KEYS = Object.freeze([
  { part: "", shut: "" },
  { part: "a stylet", shut: "Shelled: it takes a stylet to drill it" },
  { part: "a toxin gland", shut: "Poisonous: only a cell with a toxin gland can stomach it" },
  { part: "pseudopods", shut: "Stuck fast in slime: it takes pseudopods to pull it apart" },
  { part: "a thick wall", shut: "" },
]);

/**
 * The staple a kind of place grows, or null for a place with none of its own.
 * @param {number} habitat see `HABITAT`
 * @returns {{ name: string, guard: number, part: string } | null}
 */
export function stapleOf(habitat) {
  const guard = STAPLES.findIndex((s) => s !== null && s.habitat === habitat);
  return guard < 0 ? null : { name: /** @type {import("../core/stages/staples.js").Staple} */ (STAPLES[guard]).name, guard, part: STAPLE_KEYS[guard].part };
}

/**
 * Whether the player's cell has what a staple takes: the part that opens it, or a wall fit for the vents.
 * @param {import("../core/stages/cell.js").CellStage} stage
 * @param {number} slot
 * @param {number} guard
 */
export function canLiveOn(stage, slot, guard) {
  return guard === GUARD.hot ? stage.scaldShare(slot) < 0.4 : stage.opens(slot, guard);
}

/**
 * @typedef {object} Place
 * @property {string} name
 * @property {string} blurb one line, for the toast
 * @property {string[]} effects what the place does, one short sentence each
 * @property {string} tip how a cell might use it
 */

/** A share as a signed percentage: 0.22 is "+22%". */
const signed = (/** @type {number} */ v) => `${v >= 0 ? "+" : "-"}${Math.round(Math.abs(v) * 100)}%`;
/** Light in a place, as words and the change against open water. */
const light = (/** @type {number} */ kind) => {
  const v = HABITAT_LIGHT[kind];
  return v === 0 ? "Light: the pool's usual." : `Light: ${v > 0 ? "brighter" : "dimmer"} than open water (${signed(v)}).`;
};
/** Nutrients in a place, as words and the multiple of the pool's. */
const food = (/** @type {number} */ kind) => {
  const v = HABITAT_NUTRIENTS[kind];
  return v === 1 ? "Nutrients: the pool's usual." : `Nutrients: ${v > 1 ? "richer" : "poorer"} than the pool's usual (×${v.toFixed(2)}).`;
};
/** Speed left to a body fully tangled in weed. */
const tangled = Math.round(100 / (1 + WEED_DRAG));

/** @type {Readonly<Record<string, Place>>} */
export const PLACES = Object.freeze({
  open: {
    name: "Open water",
    blurb: "The floor falls away into the deep. Blooms of algae well up and drift here, with nothing to hide behind.",
    effects: [light(HABITAT.open), food(HABITAT.open), "Blooms of algae well up here and drift with the current.", "No rocks or strands to hide behind, and nothing slows a hunter."],
    tip: "Rich hunting and grazing, with nowhere to hide.",
  },
  reef: {
    name: "The reef",
    blurb: "Boulders packed close, with crevices big cells cannot follow you into. Shelled algae grow here.",
    effects: [light(HABITAT.reef), food(HABITAT.reef), "Boulders grow a film of biofilm: touch one and stay slow to graze it.", "The gaps between boulders let small cells through and stop big ones.",
      "Shelled algae grow here, rich and shut tight: a stylet drills them. Urchins carry one."],
    tip: "Safe ground for a small grazer: slip into a crevice when a hunter comes.",
  },
  weed: {
    name: "A weed bed",
    blurb: "Sunlit and rich. Big bodies tangle in the strands; small cells slip through. Much of what grows here is poisonous.",
    effects: [
      light(HABITAT.weed),
      food(HABITAT.weed),
      `Bodies wider than ${WEED_SLIP} (a giant, or a tissue body) start to tangle in the strands; from ${WEED_TANGLE} they swim at about ${tangled}% of their speed.`,
      "Smaller cells slip between the strands untouched.",
      "Poison algae grow here: only a cell that makes toxin can stomach them. Bloomers do.",
    ],
    tip: "A refuge from giants, and good light for chloroplasts. A big body is slow here.",
  },
  vents: {
    name: "The vent field",
    blurb: "Warm water feeds algae and speeds every cell's metabolism. Rich bacteria grow in the vents' scalding mouths.",
    effects: [light(HABITAT.vents), "Algae sprout around each vent.", "The warm water near a vent makes every cell burn its stores faster.", "A vent's mouth scalds whatever swims into it.", "Mats of rich bacteria grow in the scald: a cell with a thick wall can graze there in peace. Embers do."],
    tip: "A dash into the scald for a mouthful is a gamble; with a thick wall it is a larder nobody shares.",
  },
  sand: {
    name: "Slack water",
    blurb: "Calm, poor water: the currents drop what they carry here, gene fragments too. Debris gathers in sticky clumps, with food caught inside.",
    effects: [light(HABITAT.sand), food(HABITAT.sand), `The currents slow by ${Math.round(SAND_CALM * 100)}% here, so food, gene fragments and toxin drift in and settle.`,
      "Sticky clumps of debris hold rich food: pseudopods pull them apart. Crawlers live on them.", "Its floor is sand, which comes into sight once your body is big enough to reach that deep."],
    tip: "A place to find gene fragments, and calm water to steer in.",
  },
});

/** The places in the habitat map's order. */
export const PLACE_LIST = Object.freeze(HABITAT_KEYS.map((key) => /** @type {Place} */ (PLACES[key])));
