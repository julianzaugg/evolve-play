// @ts-check
// Where a person comes in: the world lives on until a good hatchling breaks its egg - a sound body of the diet asked for,
// with grown kin at its nest and no hunter near - and that one is theirs. Nothing is made for them: it would have hatched
// anyway, and what comes after is up to it and its kin.

import { KIN2, strength } from "./creature-mind.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */

/** How near kin must be, and how far off the hunters, metres: a hunter's kin range further, and others hunt the same ground. */
const KIN_WITHIN = Object.freeze({ plant: 14, meat: 30 });
const CLEAR = Object.freeze({ plant: 45, meat: 22 });
/** Grown, it covers this many of its own lengths a second at a walk, and metres: slower bodies live well but play dully. */
const BRISK = 2;
const LEAST = 1.1;
/** A meat eater has at least this many creatures it could beat once grown within this distance, metres, of its nest. */
const GAME = 4;
/** One whose egg could not pay for a whole hatchling of its kind has too far to grow. */
const SOUND = 0.075;
const RANGE = 55;
/** Food about its nest it could eat, times what it can hold, and how full the best fed of its kin there is. */
const PLENTY = 3;
const WELL_FED = 0.5;

/** How many creatures about a young one it would beat when it is grown. @param {CreatureStage} s @param {number} i */
export function gameNear(s, i) {
  const A = s.agents;
  const hide = A.toughness[i] / A.growth[i] ** 0.75;
  let n = 0;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i || Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) > RANGE || A.unlike(i, j) < KIN2) continue;
    if ((A.damage[i] * (1 - 0.75 * A.defence[j])) / A.toughness[j] > (A.bite[j] * (1 - 0.75 * A.defence[i])) / hide) n++;
  }
  return n;
}

/** @param {CreatureStage} s @param {number} i @param {boolean} meat */
export function isGoodStart(s, i, meat) {
  const A = s.agents;
  if (A.growth[i] > 0.2 || A.growth[i] < SOUND || A.adultMass[i] < 2.5 || A.adultMass[i] > 30 || A.walk[i] < Math.max(LEAST, BRISK * A.length[i]) || A.sight[i] < 9) return false;
  if (meat ? A.meat[i] < 0.4 || A.taste[i] < 0.4 : A.plant[i] < 0.4) return false;
  if (!A.homeId[i]) return false;
  let grown = 0;
  let fed = 0;
  // A nest whose ground is eaten bare is no place to begin.
  if (!meat) {
    let about = 0;
    for (const ox of [-6, 0, 6]) for (const oy of [-6, 0, 6]) about += s.food.stockAt(s.food.cellAt(A.x[i] + ox, A.y[i] + oy), A.reach[i] * A.size[i], A.digests[i]);
    if (about < A.store[i] * PLENTY) return false;
  }
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i) continue;
    const d = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]);
    if (A.growth[j] > 0.9 && A.homeId[j] === A.homeId[i] && d < KIN_WITHIN[meat ? "meat" : "plant"]) {
      grown++;
      if (A.energy[j] > A.store[j] * WELL_FED) fed++;
    }
    if (d < CLEAR[meat ? "meat" : "plant"] && A.unlike(i, j) >= KIN2 && A.meat[j] * A.taste[j] > 0.25 && strength(A, j, i) > 0.5) return false;
  }
  return grown >= 1 && fed >= 1 && (!meat || gameNear(s, i) >= GAME);
}

/**
 * Let the world live until such a one hatches.
 * @param {CreatureStage} s
 * @param {{ meat?: boolean, seconds?: number }} [options] the diet asked for, and how long to wait at most
 * @returns {number} its id, or 0
 */
export function awaitHatching(s, { meat = false, seconds = 600 } = {}) {
  const until = s.time + seconds;
  while (s.time < until) {
    s.tick();
    let found = 0;
    for (const e of s.events) {
      if (e.type !== "birth" || found) continue;
      const i = s.slotOf(e.id);
      if (i >= 0 && isGoodStart(s, i, meat)) found = e.id;
    }
    s.events.length = 0;
    if (found) return found;
  }
  return 0;
}

/**
 * Let the world live until one of a line hatches that has grown kin at its nest: how a person comes in with the line they
 * brought ashore (landfall.js), whatever body they gave it.
 * @param {CreatureStage} s
 * @param {number} line
 * @param {number} [seconds] how long to wait at most
 * @returns {number} its id, or 0
 */
export function awaitKin(s, line, seconds = 240) {
  const until = s.time + seconds;
  while (s.time < until) {
    s.tick();
    let found = 0;
    for (const e of s.events) {
      if (e.type !== "birth" || found || e.lineage !== line) continue;
      const i = s.slotOf(e.id);
      const A = s.agents;
      if (i < 0 || !A.homeId[i]) continue;
      for (let j = 0; j < A.highWater && !found; j++) if (A.alive[j] && A.growth[j] > 0.9 && A.homeId[j] === A.homeId[i]) found = e.id;
    }
    s.events.length = 0;
    if (found) return found;
  }
  return 0;
}

/** The youngest of a line, for one that has not bred: its id, or 0. @param {CreatureStage} s @param {number} line */
export function youngestOf(s, line) {
  const A = s.agents;
  let best = -1;
  for (let i = 0; i < A.highWater; i++) if (A.alive[i] && A.lineage[i] === line && (best < 0 || A.growth[i] < A.growth[best])) best = i;
  return best < 0 ? 0 : A.id[best];
}
