// @ts-check
// What another people asks the player for. It is always something it really wants (space-tending.js): a living
// thing for the world it works on, a good without which it gets no further, or a word to somebody who has it. The
// numbers of it, and what is offered. How it goes in the stage is in src/core/stages/space-asks.js. Pure.

/** @typedef {import("./biota.js").Role} Role */
/** @typedef {import("./goods.js").GoodKey} GoodKey */

/**
 * @typedef {object} Ask
 * @property {"life" | "good" | "word"} what
 * @property {Role | ""} role of the living thing
 * @property {number} kelvin how warm it is where it is to live
 * @property {GoodKey | ""} good that is wanted, or that whoever they want a word with has
 * @property {number} loads
 * @property {number} to the people they want a word with
 * @property {number} star the world it is for
 * @property {number} world
 * @property {number} since space time
 * @property {number} until space time to which it can wait
 * @property {boolean} promised whether the player has said it would see to it
 * @property {{ good: GoodKey, loads: number } | null} offer what they give for it, beside their thanks
 * @property {{ star: number, world: number, id: string } | null} such a living thing that would do, and where it lives, if anybody knows
 */

export const ASKS = Object.freeze({
  /** Seconds each can wait. */
  waits: { life: 900, good: 540, word: 900 },
  /** Loads they ask for. */
  loads: 2,
  /** What each is remembered as (`helped`), and how much more if they had nothing to give for it. */
  thanks: { life: 1.3, good: 0.8, word: 0.8 },
  bare: 1.4,
  /** The relation from which they call the player about it; seconds between two calls of one people's, and of anybody's. */
  friends: 10,
  calls: 600,
  apart: 240,
  /** Wild worlds looked over for something that would do, the nearest first. */
  looks: 8,
  /** The most loads they give for it. */
  gives: 3,
});
