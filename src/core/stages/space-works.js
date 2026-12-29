// @ts-check
// What a lineage's stores are spent on in the Space stage: yards that hurry while antimatter burns, heavy
// elements worked into the ship's hull and guns at a city, and a shield over a colony. Long jumps burn
// antimatter too, but those are an order to the ship (`SpaceStage.jump`). Every one has its price beside the
// loads: mass, or hands the yards go without (pillar 2). See docs/design/space-contact.md.

import { BURN, GOODS, HEAVY, loadsOf } from "../space/goods.js";
import { heavierStats, shipStats } from "../space/ship.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("./space.js").City} City */
/** @typedef {import("../space/goods.js").GoodKey} GoodKey */
/** @typedef {"hurry" | "plating" | "guns" | "shield"} WorkKey */

/**
 * @typedef {object} Work
 * @property {WorkKey} key
 * @property {GoodKey} good
 * @property {number} loads
 * @property {string} label
 * @property {string} hint what it does and what it costs
 * @property {string} why empty when it can be done now, else what is in the way
 * @property {number} steps how far it has been taken, of `most`; 0 of 0 where there are no steps
 * @property {number} most
 * @property {boolean} undo whether a step can be taken off again now
 */

/** How far heavy elements have been worked into a ship beyond its design. @typedef {{ plating: number, guns: number }} Worked */

/** What a ship can do with what has been worked into it. @param {import("../space/ship.js").ShipDesign} design @param {Worked} w */
export function workedStats(design, w) {
  if (!w.plating && !w.guns) return shipStats(design);
  return heavierStats(design, {
    mass: w.plating * HEAVY.plating.mass + w.guns * HEAVY.guns.mass,
    hull: w.plating * HEAVY.plating.more,
    guns: w.guns * HEAVY.guns.more,
  });
}

/** The city of the player's the ship is at that could take a shield, or null. @param {SpaceStage} stage */
function bareCity(stage) {
  const s = stage.worlds.get(`${stage.ship.star}:${stage.ship.world}`);
  return s?.cities.find((c) => c.owner === 0 && !c.fallen && !c.cover) ?? null;
}

/** All that stores can be spent on, and whether it can be done where the ship is now. @param {SpaceStage} stage @returns {Work[]} */
export function works(stage) {
  const { ship } = stage;
  const short = (/** @type {GoodKey} */ good, /** @type {number} */ loads) => (loadsOf(stage.store, good) < loads ? `Needs ${loads} ${GOODS[good].label.toLowerCase()}` : "");
  const yard = stage.trip ? "The ship is under way" : stage.atOwnCity ? "" : "Only at a city of yours";
  const home = ship.star === stage.home.star && ship.world === stage.home.world;
  const bare = stage.atOwnCity ? bareCity(stage) : null;
  const step = (/** @type {"plating" | "guns"} */ key) => ({
    key,
    good: /** @type {const} */ ("heavy"),
    loads: HEAVY.loads,
    why: ship.worked[key] >= HEAVY.steps ? "As far as it goes" : yard || short("heavy", HEAVY.loads),
    steps: ship.worked[key],
    most: HEAVY.steps,
    undo: ship.worked[key] > 0 && !yard,
  });
  const once = { steps: 0, most: 0, undo: false };
  return [
    {
      key: "hurry", good: "antimatter", loads: 1, label: "Hurry the yards", ...once,
      hint: `They work ${BURN.rush} times as fast for ${BURN.rushes} seconds`,
      why: stage.rush > 0 ? `Hurrying for ${Math.ceil(stage.rush)} s more` : stage.nextShip === 0 ? "The yards are full" : short("antimatter", 1),
    },
    { ...step("plating"), label: "Plate the hull", hint: `${Math.round(HEAVY.plating.more * 100)}% more hull. It weighs: slower, and more energy for each light year` },
    { ...step("guns"), label: "Heavier guns", hint: `${Math.round(HEAVY.guns.more * 100)}% more from every weapon it has. They weigh too` },
    {
      key: "shield", good: "heavy", loads: HEAVY.loads, label: bare && !home ? `Shield ${bare.name}` : "Shield a colony", ...once,
      hint: "It takes fire before the walls do, and mends. Half its people leave the yards to run it",
      why: yard ? "Only at a colony of yours" : home ? "Nobody raids your home world" : !bare ? "Shielded already" : short("heavy", HEAVY.loads),
    },
  ];
}

/** Spend stores on something. @param {SpaceStage} stage @param {WorkKey} key @returns {boolean} whether it was done */
export function work(stage, key) {
  const w = works(stage).find((k) => k.key === key);
  if (!w || w.why) return false;
  stage.store[w.good] -= w.loads;
  if (key === "hurry") stage.rush = BURN.rushes;
  else if (key === "shield") cover(/** @type {City} */ (bareCity(stage)));
  else {
    stage.ship.worked[key]++;
    stage.restat();
  }
  stage.events.push({ type: "work", key, name: w.label });
  return true;
}

/** Take a step off the ship again: most of the metal comes back. @param {SpaceStage} stage @param {"plating" | "guns"} key */
export function undoWork(stage, key) {
  if (!works(stage).find((k) => k.key === key)?.undo) return false;
  stage.ship.worked[key]--;
  stage.lay("heavy", HEAVY.back);
  stage.restat();
  return true;
}

/** Raise a shield over a city. @param {City} city */
export function cover(city) {
  city.cover = city.shield = HEAVY.cover;
}
