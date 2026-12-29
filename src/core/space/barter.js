// @ts-check
// What things are worth to another species, and how it answers an offer. There are no prices: a thing is worth
// what it would do for them now, so what they lack is dear, what they have plenty of is worth nothing, and the
// same swap may be a bargain to both. What counts is only how much they would gain and lose, so swapping
// things to and fro can never earn anything. Pure.

import { STORE_MOST } from "./goods.js";

/** @typedef {import("./empires.js").Empire} Empire */
/** @typedef {import("./goods.js").GoodKey} GoodKey */
/** @typedef {"sour" | "gift" | "nothing" | "insult" | "short" | "near" | "fair" | "more"} View */

/** How much dearer a good is to those who can get no further without it. */
const STUCK = 4;
/** Less than this and a thing is worth nothing to them. */
const NOTHING = 0.5;

/**
 * How dear the first load of a good is to an empire that has none: antimatter to those still spreading, heavy
 * elements to those who fight or who want walls about them, and either to those whose work on a world runs on it.
 * Whoever makes a good misses it less.
 * @param {Empire} e
 * @param {GoodKey} good
 * @param {boolean} spreads whether it still settles new worlds
 * @param {boolean} makes whether it has a source of the good
 */
export function wants(e, good, spreads, makes) {
  const heats = !!e.work && Math.abs(e.work.heat) > 3;
  const base = good === "antimatter" ? (spreads ? 9 : heats ? 7 : 3) : 4 + 6 * Math.max(e.manner.fierce, 1 - e.manner.social);
  const want = base + (e.work?.short === good ? STUCK : 0);
  return want * (makes ? 0.7 : 1);
}

/** What having so many loads is worth to them: each one more a little less than the last. @param {number} want @param {number} loads */
const having = (want, loads) => want * (loads - (loads * loads) / (2 * STORE_MOST));

/** What `loads` more (or, below nothing, fewer) would change for them. @param {number} want @param {number} have @param {number} loads */
export const moved = (want, have, loads) => having(want, Math.min(STORE_MOST, have + loads)) - having(want, have);

/** What a colony ship is worth: the time their own yards would still need for one. @param {number} left 0..1 of that time @param {boolean} spreads */
export const shipWorth = (left, spreads) => (spreads ? 14 * Math.min(1, left) : 0);

/** What an introduction costs them: their name stands for you. */
export const WORD_WORTH = 6;

/**
 * How much they must be given for each worth of theirs: never less than its due, more from those they do not
 * care for, and a little more to those who keep to themselves.
 * @param {number} relation -100..100
 * @param {import("./manner.js").Manner} m
 */
export const asks = (relation, m) => Math.max(1, 1.3 - (0.3 * relation) / 100 - 0.1 * (m.social - 0.5));

/**
 * How they take an offer.
 * @param {number} gain what they would be given is worth to them
 * @param {number} loss what they would give up is worth to them
 * @param {number} share from `asks`
 * @returns {{ lean: number, takes: boolean, over: number, view: View }} `lean` -1..1 how the table tilts, their
 *   way above nothing; `over` what they would be given beyond their due
 */
export function answer(gain, loss, share) {
  const due = loss * share;
  const lean = (gain - due) / Math.max(4, gain + due);
  if (gain < NOTHING) return { lean: Math.min(lean, -0.02), takes: false, over: 0, view: loss > 0 ? "nothing" : "short" };
  const takes = gain >= due;
  /** @type {View} */
  const view = loss <= 0 ? "gift" : takes ? (gain > due * 1.6 + 2 ? "more" : "fair") : gain > due * 0.8 ? "near" : gain > due * 0.4 ? "short" : "insult";
  return { lean, takes, over: takes ? gain - due : 0, view };
}
