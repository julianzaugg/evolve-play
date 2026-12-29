// @ts-check
// How far a people has come in arming its ships, and what its raiders can do for it. Each step is a set of real
// fittings on the ship it flies, and what a raider can do is worked out from that ship as the player's is
// (ship.js): so a better weapon weighs, and slows it. Steps are learnt with time, sooner by the clever, the
// many and those at war; the last two take scarce goods as well (pillar 2). Pure.

import { Rng } from "../rng.js";
import { loadsOf } from "./goods.js";
import { chanceShip } from "./ship-maker.js";
import { shipStats } from "./ship.js";

/** @typedef {import("./goods.js").GoodKey} GoodKey */
/** `level` the step it is on; `learnt` 0..1 how far it is to the next. @typedef {{ level: number, learnt: number }} Arms */

/**
 * @typedef {object} ArmsStep
 * @property {string} label what its ships are armed with, in words
 * @property {string} main the fitting that takes the place of the ship's gun
 * @property {number} size of it, 1 as the ship was drawn
 * @property {readonly string[]} more fittings besides
 * @property {number} raiders how many come at once
 * @property {{ good: GoodKey, loads: number } | null} takes what coming to this step uses up
 */

/** @type {readonly ArmsStep[]} */
export const ARMS = Object.freeze([
  { label: "light guns", main: "repeater", size: 0.9, more: [], raiders: 3, takes: null },
  { label: "cannon", main: "cannon", size: 1, more: [], raiders: 3, takes: null },
  { label: "cannon and missiles", main: "cannon", size: 1.2, more: ["rack"], raiders: 4, takes: null },
  { label: "lasers and missiles", main: "lance", size: 1.3, more: ["rack", "plating"], raiders: 4, takes: { good: "antimatter", loads: 2 } },
  { label: "heavy lasers, missiles and armour", main: "lance", size: 1.6, more: ["rack", "plating", "scales"], raiders: 5, takes: { good: "heavy", loads: 2 } },
]);
export const ARMS_MOST = ARMS.length - 1;

const LEARNS = Object.freeze({
  /** Seconds a middling people takes to a step. */
  every: 1500,
  /** How much faster at war. */
  war: 1.5,
  /** The step nobody starts beyond. */
  first: 2,
});

/** What a people knows when one first hears of it. @param {number} wits 0..1 @param {number} worlds it holds @returns {Arms} */
export function firstArms(wits, worlds) {
  const v = Math.min(LEARNS.first + 0.5, 1.2 * wits + 0.25 * (worlds - 1));
  return { level: Math.floor(v), learnt: v - Math.floor(v) };
}

/** What a people waits for before it can take the next step, though it knows how. Null when nothing is in the way. @param {{ arms: Arms, store: import("./goods.js").Store }} e */
export function wanting(e) {
  const takes = ARMS[e.arms.level + 1]?.takes;
  return e.arms.learnt >= 1 && takes && loadsOf(e.store, takes.good) < takes.loads ? takes : null;
}

/**
 * A people works on its arms for a while.
 * @param {{ arms: Arms, manner: { memory: number }, worlds: readonly unknown[], store: import("./goods.js").Store }} e changed in place
 * @param {boolean} war whether it is at war with anybody
 * @param {number} dt seconds
 * @returns {boolean} whether it has come a step further
 */
export function learnArms(e, war, dt) {
  const { arms } = e;
  if (arms.level >= ARMS_MOST) return false;
  const pace = (0.5 + e.manner.memory) * (0.6 + 0.1 * e.worlds.length) * (war ? LEARNS.war : 1);
  arms.learnt = Math.min(1, arms.learnt + (pace * dt) / LEARNS.every);
  if (arms.learnt < 1 || wanting(e)) return false;
  arms.level++;
  arms.learnt = 0;
  const { takes } = ARMS[arms.level];
  if (takes) e.store[takes.good] -= takes.loads;
  return true;
}

/** What raiders so armed are worth where nobody watches them fight, 1 for a middling people's. @param {number} level */
export const mightOf = (level) => 0.8 + 0.16 * level;

/** @type {Map<string, import("./ship.js").ShipDesign>} */
const fleets = new Map();

/** The ship a people's raiders fly: of one make for each people, and better armed the further it has come. @param {number} id @param {number} hue @param {number} level */
export function fleetShip(id, hue, level) {
  const make = `fleet-${id}-${Math.round(hue)}`;
  const key = `${make}-${level}`;
  let d = fleets.get(key);
  if (!d) fleets.set(key, (d = chanceShip(new Rng(make), { hue, armed: true, arms: ARMS[level] })));
  return d;
}

/** A ship of the player's kind against a raider: they are small craft, flown many at a time. */
const RAIDER = Object.freeze({ hull: 46 / 135, fire: 0.17, speed: 0.95 });
const within = (/** @type {number} */ v, /** @type {number} */ low, /** @type {number} */ high) => Math.max(low, Math.min(high, v));

/**
 * What a raider of a design can do. Fire is damage in one shot (`guns`, `laser`) or one salvo (`missiles`), 0
 * without a fitting for it.
 * @typedef {{ hull: number, pace: number, guns: number, laser: number, missiles: number }} RaiderStats
 */
/** @param {import("./ship.js").ShipDesign} d @returns {RaiderStats} */
export function raiderStats(d) {
  const s = shipStats(d);
  return {
    hull: within(s.hull * RAIDER.hull, 34, 120),
    pace: within(Math.sqrt(s.speed / RAIDER.speed), 0.75, 1.2),
    guns: s.guns * RAIDER.fire,
    laser: s.laser * RAIDER.fire * 0.8,
    missiles: s.missiles * RAIDER.fire * 2,
  };
}
