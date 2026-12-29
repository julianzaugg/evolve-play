// @ts-check
// What the galaxy map shows between stars in the Space stage: the player's trade routes, and of the peoples it has
// met those they keep among themselves and the wars they are in; and how a people stands with the others. Reads the stage only. Pure.

import { relationOf } from "../people/deeds.js";
import { tieOf, viewOf, withYou } from "../space/ties.js";
import { nearestEnds } from "./space-routes.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/pacts.js").Route} Route */

/** A trade route between two, `low` being the player where it is 0. @typedef {{ low: number, high: number, route: Route }} Lane */

/** The routes the player knows of. @param {SpaceStage} stage @returns {Lane[]} */
export function lanes(stage) {
  /** @type {Lane[]} */
  const out = [];
  for (const e of stage.empires) {
    e.ties.forEach((tie, low) => {
      if (!tie.route || (low && (!stage.empireOf(low) || !(withYou(e).met || withYou(/** @type {import("../space/empires.js").Empire} */ (stage.empireOf(low))).met)))) return;
      out.push({ low, high: e.id, route: tie.route });
    });
  }
  return out;
}

/** The wars the player knows of between others, each drawn between their nearest stars. @param {SpaceStage} stage @returns {{ from: number, to: number }[]} */
export function fronts(stage) {
  /** @type {{ from: number, to: number }[]} */
  const out = [];
  stage.empires.forEach((e, k) => {
    for (const o of stage.empires.slice(0, k)) {
      if (!tieOf(e, o).war || !(withYou(e).met || withYou(o).met)) continue;
      const ends = nearestEnds(stage, o, e);
      if (ends) out.push({ from: ends.mine.star, to: ends.theirs.star });
    }
  });
  return out;
}

/** The relation from which two are spoken of as friends, and seconds a broken word is spoken of. */
const FRIENDS = 25;
const SPOKEN_OF = 3600;

/**
 * What is known of a people the player has met and the others: who they fight, whom they trade with, whose friends
 * they are, to whom they broke their word, and what they are about.
 * @param {SpaceStage} stage
 * @param {import("../space/empires.js").Empire} e
 * @returns {{ text: string, against: boolean }[]}
 */
export function standsWith(stage, e) {
  if (!withYou(e).met) return [];
  /** @type {{ text: string, against: boolean }[]} */
  const out = [];
  for (const o of stage.empires) {
    if (o === e) continue;
    const tie = tieOf(e, o);
    const { deeds, faithless } = viewOf(e, o);
    if (tie.war) out.push({ text: `At war with the ${o.name}`, against: true });
    else if (tie.route) out.push({ text: `Trade with the ${o.name}`, against: false });
    else if (tie.met && relationOf(deeds) >= FRIENDS) out.push({ text: `Friends of the ${o.name}`, against: false });
    if (faithless && stage.time - faithless < SPOKEN_OF) out.push({ text: `Broke their word to the ${o.name}`, against: true });
  }
  const w = e.work;
  if (w) out.push({ text: `At work on ${stage.planetOf(w.star, w.world)?.name}`, against: false });
  return out;
}
