// @ts-check
// How a species deals with others, read from its genes. There are no characters to be one of: each gene leans
// on a few weights, so every people is a mixture of its own and its manner can be guessed from its body. Pure.

import { G } from "../genome.js";

/** @typedef {import("../people/deeds.js").DeedKey} DeedKey */

/**
 * Each 0..1.
 * @typedef {object} Manner
 * @property {number} fierce from diet: respects strength, and cares little what is burnt or taken
 * @property {number} social from sociality: warms quickly; at nothing it wants to be left alone
 * @property {number} watchful from senses: how much it notices
 * @property {number} memory from intellect: how long it remembers
 */

/** An empire is always the cleverest species of its world, so intellect only runs over this much. */
const WITS = Object.freeze([0.2, 0.5]);

/** @param {number} v */
const unit = (v) => Math.max(0, Math.min(1, v));

/** @param {import("../genome.js").Genome} genome @returns {Manner} */
export function mannerOf(genome) {
  return {
    fierce: unit(genome[G.diet]),
    social: unit(genome[G.sociality]),
    watchful: unit(genome[G.senses]),
    memory: unit((genome[G.intellect] - WITS[0]) / (WITS[1] - WITS[0])),
  };
}

/**
 * How much a people minds a kind of deed: 1 as much as anybody, below nothing the other way round.
 * @param {Manner} m
 * @param {DeedKey} kind
 */
export function minds(m, kind) {
  switch (kind) {
    case "met":
    case "gift":
    case "dealt":
    case "brought":
    case "improved":
    case "helped":
    case "route":
      // Kindness: company makes it count for more, and those who live on plants care most for living things.
      return (0.7 + 0.6 * m.social) * (kind === "brought" ? 1.5 - m.fierce : 1);
    case "spoiled":
    case "animals":
    case "scorched":
      return 2 - 1.5 * m.fierce;
    case "close":
      return 2 - 1.5 * m.social;
    case "pact":
      // To be left in peace is most to those who keep to themselves.
      return 1.2 - 0.4 * m.social;
    case "burntOther":
      // Horror to plant eaters; past the middle of the scale, a strength to be respected.
      return 1.8 - 2.6 * m.fierce;
    default:
      return 1;
  }
}

/**
 * How quickly two peoples come to understand each other, 1 for a middling pair: by the company each is used to
 * keep and by the wits of both.
 * @param {Manner} a
 * @param {Manner} b
 */
export const quickness = (a, b) => 0.6 + 0.4 * ((a.social + b.social) / 2 + (a.memory + b.memory) / 2);

/** The chance that somebody sees an animal taken. @param {Manner} m */
export const notices = (m) => 0.1 + 0.85 * m.watchful;

/** How long it remembers, 1 a middling species. @param {Manner} m */
export const memoryOf = (m) => 0.6 + 0.8 * m.memory;

/**
 * What can be told of a people from its body, the most telling first.
 * @param {Manner} m
 * @returns {string[]}
 */
export function describe(m) {
  /** @type {[number, string][]} how far from the middle, and what it means */
  const all = [
    [Math.abs(m.fierce - 0.5), m.fierce > 0.5 ? "Meat eaters: they respect strength" : "Plant eaters: they hate to see life burnt or taken"],
    [Math.abs(m.social - 0.5), m.social > 0.5 ? "Live in herds: they warm quickly to kindness" : "Keep to themselves: do not settle near them"],
    [Math.abs(m.watchful - 0.5), m.watchful > 0.5 ? "Keen senses: they see what you take" : "Dull senses: much escapes them"],
    [Math.abs(m.memory - 0.5) * 0.8, m.memory > 0.5 ? "Long memories, for good and ill" : "Quick to forget"],
  ];
  return all
    .filter(([far]) => far > 0.12)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 3)
    .map(([, text]) => text);
}
