// @ts-check
// Company (the user, 2026-12-22): a creature may greet a grown one of its own kind, which then comes along for a while to
// hunt or guard; it may puff itself up to drive others off, which works for the strong and the many; and creatures remember
// the looks of what has harmed them or theirs, and mind the rest less. The same for every line.

import { DO, LOOKS } from "./creature-agents.js";
import { YOUNG } from "./creature-nests.js";
import { KIN2, strength } from "./creature-mind.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */
/** @typedef {import("./creature-agents.js").CreatureStore} CreatureStore */

/** How near one must be to greet, metres, and the wait between greetings, seconds. */
export const GREET_WITHIN = 4;
const GREET_WAIT = 2;
/** Seconds one comes along: the shortest, and how much longer the most sociable stay. */
const STAYS = 40;
const STAYS_MORE = 120;
/** Seconds a display lasts, the wait before another, what of a full store it takes, and how far it is seen, metres. */
export const SHOWS = 1.5;
const SHOW_WAIT = 7;
const SHOW_COST = 0.006;
export const SHOW_RANGE = 14;
/** Seconds two keep company once they are together, and give each other to come so; and until the most sociable, and the least, seek it again. */
export const MINGLES = 8.5;
const COMES = 6;
const APART = Object.freeze([22, 75]);
/** How near one's kin must be for it, metres, how hungry one still does it, and how long after a bite nobody does, seconds. */
export const MINGLE_WITHIN = 5;
export const MINGLE_HUNGER = 0.5;
const SHAKEN = 12;
/** What one leaves to keep company. */
const AT_EASE = new Set([DO.wander, DO.graze, DO.rest, DO.herd, DO.home, DO.follow]);
/** How far kin see one of theirs bitten, metres, and the seconds a grudge lasts. */
const WITNESS = 20;
export const GRUDGE = 300;

/** How many will follow a creature: one, and up to four more by its wits and sociality. @param {CreatureStore} A @param {number} i */
export const mostFollowers = (A, i) => 1 + Math.floor(2.5 * A.wits[i] + 1.99 * A.social[i]);

/** Those following a creature now. @param {CreatureStore} A @param {number} i */
export function followers(A, i) {
  let n = 0;
  for (let j = 0; j < A.highWater; j++) if (A.alive[j] && A.leader[j] === A.id[i]) n++;
  return n;
}

/**
 * Greet the nearest grown one of its kind that follows nobody.
 * @param {CreatureStage} s
 * @param {number} i
 * @returns {number} who comes along, or -1
 */
export function greet(s, i) {
  const A = s.agents;
  if (A.greetWait[i] > 0 || A.leader[i] || A.growth[i] < YOUNG) return -1;
  A.greetWait[i] = GREET_WAIT;
  if (followers(A, i) >= mostFollowers(A, i)) return -1;
  let best = -1;
  let near = GREET_WITHIN;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i || j === s.person || A.leader[j] || A.growth[j] < 0.9 || A.carrying[j]) continue;
    const d = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) - A.radius[i] - A.radius[j];
    if (d >= near || A.unlike(i, j) >= KIN2 || followers(A, j)) continue;
    near = d;
    best = j;
  }
  if (best < 0) return -1;
  A.leader[best] = A.id[i];
  A.follows[best] = STAYS + STAYS_MORE * A.social[best];
  A.nextThought[best] = 0;
  // It comes up to have a look at whom it is to follow.
  if (i === s.person) mingle(s, best, i);
  s.tell({ type: "follow", id: A.id[best], leader: A.id[i], x: A.x[best], y: A.y[best] });
  return best;
}

/** Whether one would stop for its kin now, if it liked. @param {CreatureStore} A @param {number} i */
export const atEase = (A, i) => AT_EASE.has(A.doing[i]) && !A.carrying[i] && !A.holds[i] && !A.heldBy[i] && A.sinceBitten[i] > SHAKEN && A.energy[i] > A.store[i] * (1 - MINGLE_HUNGER);

/**
 * Two of a kind stop what they are about and keep company for a while: groom, play, put their heads together. They rest
 * meanwhile, and eat nothing.
 * @param {CreatureStage} s @param {number} i @param {number} j
 */
export function mingle(s, i, j) {
  const A = s.agents;
  for (const [a, b] of [[i, j], [j, i]]) {
    A.mingler[a] = A.id[b];
    A.mingles[a] = COMES;
    A.met[a] = 0;
    A.mingleWait[a] = COMES + MINGLES + APART[1] + (APART[0] - APART[1]) * Math.min(1, A.social[a]);
    A.nextThought[a] = 0;
  }
}

/** They have come together. @param {CreatureStage} s @param {number} i @param {number} j */
export function meets(s, i, j) {
  const A = s.agents;
  A.met[i] = A.met[j] = 1;
  A.mingles[i] = A.mingles[j] = MINGLES;
  s.tell({ type: "mingle", id: A.id[i], mate: A.id[j], x: A.x[i], y: A.y[i] });
}

/** Seek the company of the nearest of one's kind who is at ease: a person's creature asks, and they come. @param {CreatureStage} s @param {number} i @returns {number} who, or -1 */
export function keepCompany(s, i) {
  const A = s.agents;
  if (A.mingles[i] > 0) return -1;
  const j = companion(A, i);
  if (j >= 0) mingle(s, i, j);
  return j;
}

/** The nearest of its kind at ease and near enough to keep company with, or -1. @param {CreatureStore} A @param {number} i */
export function companion(A, i) {
  let best = -1;
  let near = MINGLE_WITHIN;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i || A.mingles[j] > 0 || !atEase(A, j) || A.unlike(i, j) >= KIN2) continue;
    const d = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) - A.radius[i] - A.radius[j];
    if (d < near) [near, best] = [d, j];
  }
  return best;
}

/** Puff up at whoever is near. @param {CreatureStage} s @param {number} i */
export function display(s, i) {
  const A = s.agents;
  if (A.showWait[i] > 0) return false;
  A.showWait[i] = SHOW_WAIT;
  A.shows[i] = SHOWS;
  A.energy[i] -= A.store[i] * SHOW_COST;
  s.tell({ type: "show", id: A.id[i], x: A.x[i], y: A.y[i] });
  // Those near look up at once.
  for (let j = 0; j < A.highWater; j++) if (A.alive[j] && j !== i && Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) < SHOW_RANGE) A.nextThought[j] = 0;
  return true;
}

/**
 * How cowed a creature is by another's display, 0..1: by who would win, those who stand with it counted.
 * @param {CreatureStore} A
 * @param {number} i who sees it
 * @param {number} j who shows
 * @param {number} beside how many of j's kind stand by it
 */
export function cowed(A, i, j, beside) {
  const wins = (1 - strength(A, i, j)) * (1 + 0.3 * Math.min(4, beside));
  return Math.max(0, Math.min(1, (wins - 0.35) * 1.8));
}

/** One is bitten: it, and its kin who see, remember what did it. @param {CreatureStage} s @param {number} bitten @param {number} by */
export function remember(s, bitten, by) {
  const A = s.agents;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === by) continue;
    if (j !== bitten && (Math.hypot(A.x[j] - A.x[bitten], A.y[j] - A.y[bitten]) > WITNESS || A.unlike(j, bitten) >= KIN2)) continue;
    A.grudge[j] = GRUDGE;
    for (let q = 0; q < LOOKS; q++) A.enemy[j * LOOKS + q] = A.looks[by * LOOKS + q];
  }
}

/** Whether a creature bears another's kind a grudge. @param {CreatureStore} A @param {number} i @param {number} j */
export function bears(A, i, j) {
  if (A.grudge[i] <= 0) return false;
  let sum = 0;
  for (let q = 0; q < LOOKS; q++) sum += (A.enemy[i * LOOKS + q] - A.looks[j * LOOKS + q]) ** 2;
  return sum < KIN2;
}
