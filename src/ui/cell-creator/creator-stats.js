// @ts-check
// The Cell editor's stat bars, as Spore's: a handful of bars that move as the player drags parts on and off,
// each a plain reading of what the design does in the pool. Pure functions of a phenotype and the stage's
// card stats, kept apart from the DOM so they can be tested.

import { JAW_DIET, arcCover } from "../../core/cell-kit.js";

/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {import("../../core/stages/cell.js").CardStats} CardStats */

/**
 * One bar: its share of the bar's full length, and what it means in the game's units.
 * @typedef {object} StatBar
 * @property {string} key
 * @property {string} label
 * @property {number} value 0..1
 * @property {string} detail as the player reads it: "41 units/s"
 * @property {string} tip what it does
 */

/**
 * Values a bar is about seven tenths full at: the best of an ordinary pool's cells, roughly. A bar nears its end
 * but never reaches it, so a Body, far past any cell, still sees each organ it adds move something.
 */
export const FULL = Object.freeze({
  speed: 60,
  turn: 280,
  sense: 140,
  bite: 1.2,
  defence: 1.3,
  lasts: 220,
});

/** A share of `FULL` as a bar's length, 0..1. @param {number} x */
const fill = (x) => (x <= 0 ? 0 : Number.isFinite(x) ? x / Math.hypot(1, x) : 1);

/**
 * How hard a design hits: its jaws' bite (diet and size), its darts and its spikes over the nose.
 * @param {Phenotype} p
 */
export function attackOf(p) {
  const jaw = (p.jawArc ?? 0) !== 0 ? p.diet * (p.radius / 10) : 0;
  const ram = p.spines * arcCover((p.spikeArc ?? 0) & (p.mouthArc ?? 0)) * 2;
  // A stylet adds to a hunter's bite; tentacles and a lunge make it land.
  const needle = p.diet > JAW_DIET ? (p.stylet ?? 0) * 0.3 : 0;
  return (jaw + needle) * (1 + 0.4 * (p.tentacles ?? 0) + 0.4 * (p.muscle ?? 0)) + 0.6 * p.darts + ram;
}

/**
 * How well a design is guarded: spikes over the body, its wall, its toxin and how fast it can jump clear.
 * @param {Phenotype} p
 */
export function defenceOf(p) {
  return p.spines * p.spineCover * 1.6 + p.armour * 0.7 + p.toxin * 0.5 + (p.jet > 0 ? 0.25 : 0);
}

/**
 * The bars for a design.
 * @param {Phenotype} p
 * @param {CardStats} stats what it does in this pool (see `CellStage.statsOf`)
 * @returns {StatBar[]}
 */
export function statBars(p, stats) {
  const attack = attackOf(p);
  const defence = defenceOf(p);
  return [
    { key: "speed", label: "Speed", value: fill(stats.speed / FULL.speed), detail: `${stats.speed.toFixed(0)} units/s`, tip: "Top speed: flagella at the rear push hardest; every part adds drag" },
    { key: "turn", label: "Turning", value: fill(stats.turn / FULL.turn), detail: `${stats.turn.toFixed(0)}°/s`, tip: "How fast it turns: cilia and flagella at the front turn it; a long body turns slower" },
    { key: "sense", label: "Senses", value: fill(stats.sense / FULL.sense), detail: `${stats.sense.toFixed(0)} units, ${Math.round((p.fieldOfView * 360) / Math.PI)}° seen`, tip: "How far it notices food and danger; eyes forward see further, eyes round the body see round it" },
    { key: "attack", label: "Attack", value: fill(attack / FULL.bite), detail: attack > 0 ? attack.toFixed(2) : "none", tip: "A jaw bites cells it meets; dart sacs sting what is in front of them; spikes over the mouth ram" },
    { key: "defence", label: "Defence", value: fill(defence / FULL.defence), detail: defence > 0 ? defence.toFixed(2) : "none", tip: "Spikes prick whatever meets them; a wall blunts bites; toxin and a jet keep hunters off" },
    { key: "lasts", label: "Stamina", value: fill(stats.lasts / FULL.lasts), detail: Number.isFinite(stats.lasts) ? `full stores last ${Math.round(stats.lasts)} s` : "never hungry", tip: "How long full stores last at rest: every part costs upkeep" },
  ];
}
