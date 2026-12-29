// @ts-check
// The Creature stage's tune as plain data, kept apart from Web Audio so it can be tested: each world has a short tune of its
// own, which goes round in a form with rests in it, and what a creature is living through says how much of it plays. A
// hatchling hears a music box; grown, with its kind about it, it walks to a band of wood and plucked reeds; hunted, the
// tune stops and the drums begin.

import { Rng } from "../core/rng.js";
import { themeFor } from "./mix.js";

/** Eighths in a bar. */
export const STEPS = 8;
/** Bars in one round of the form: the tune, its answer, the tune again, and then as long without it. */
export const ROUND = 24;
/** Bars of a round that carry the tune: from the first of each, for as many as the second says. */
const TUNE = Object.freeze([[2, 8], [14, 4]]);

/** @typedef {"reed" | "box" | "wood" | "bass" | "pad" | "pipe" | "tick" | "shake" | "drum"} Voice */
/** @typedef {{ voice: Voice, step: number, midi: number, level: number, long: number }} Note `long` in steps */
/** @typedef {{ step: number, long: number, degree: number }} TuneNote `degree` in the five-note scale, 0 the root */
/** @typedef {{ root: number, chords: readonly (readonly number[])[], tense: readonly (readonly number[])[], tune: TuneNote[], answer: TuneNote[], weave: readonly number[] }} Score */
/** @typedef {{ mode: "calm" | "hunted", growth: number, kin: number }} Mood `growth` 0..1, `kin` 0..1 how much company it has */

const FIVE = Object.freeze([0, 2, 4, 7, 9]);
/** Triads in semitones over the root, two bars each; the five-note tune sits over any of them. */
const ONE = Object.freeze([0, 4, 7]);
const TWO = Object.freeze([2, 5, 9]);
const FOUR = Object.freeze([-7, -3, 0]);
const FIFTH = Object.freeze([-5, -1, 2]);
const SIX = Object.freeze([-3, 0, 4]);
const ROUNDS = Object.freeze([
  [ONE, SIX, FOUR, FIFTH],
  [ONE, FOUR, SIX, FOUR],
  [ONE, TWO, FOUR, ONE],
  [SIX, FOUR, ONE, FIFTH],
]);
const TENSE = Object.freeze([Object.freeze([0, 3, 7]), Object.freeze([0, 3, 7]), Object.freeze([-4, 0, 3]), Object.freeze([-2, 2, 5])]);
/** Two bars of a tune: where its notes fall. The gaps make it a tune and not a scale. */
const RHYTHMS = Object.freeze([
  [0, 3, 4, 6, 8, 11],
  [0, 2, 3, 6, 8, 10],
  [0, 1, 4, 6, 9, 12],
  [2, 3, 4, 7, 8, 12],
]);
/** Which notes of a chord the plucked reed goes through, by step; -1 rests. */
const WEAVES = Object.freeze([
  [0, -1, 2, 1, -1, 2, 3, -1],
  [0, 2, -1, 3, 1, -1, 2, -1],
  [0, -1, 1, 2, 3, -1, 2, 1],
]);

/** A world's tune. @param {string} seed @returns {Score} */
export function scoreFor(seed) {
  const r = new Rng(`${seed}/creature-score`);
  const { root } = themeFor(seed);
  const rhythm = r.pick(RHYTHMS);
  let at = r.int(2, 5);
  /** @type {TuneNote[]} */
  const tune = rhythm.map((step, k) => {
    // Mostly by step, with one leap or so; back towards the middle when it strays.
    if (k) at += at > 6 ? -r.int(1, 3) : at < 1 ? r.int(1, 3) : r.pick([-2, -1, -1, 1, 1, 3]);
    at = Math.max(0, Math.min(8, at));
    return { step, long: (rhythm[k + 1] ?? 16) - step, degree: at };
  });
  // The answer begins as the tune does and comes home.
  const answer = tune.map((n, k) => (k < tune.length - 2 ? { ...n } : { ...n, degree: k === tune.length - 1 ? 0 : r.pick([1, 2]) }));
  return { root, chords: r.pick(ROUNDS), tense: TENSE, tune, answer, weave: r.pick(WEAVES) };
}

/** @param {number} degree semitones over the root */
export const semitones = (degree) => FIVE[degree % 5] + 12 * Math.floor(degree / 5);

/**
 * The mood of a moment. Once hunted it stays so until the danger is well past, so the music does not flicker.
 * @param {{ danger: number, growth: number, followers: number }} now `danger` 0..1
 * @param {Mood["mode"]} was
 * @returns {Mood}
 */
export function moodOf({ danger, growth, followers }, was) {
  return { mode: danger > (was === "hunted" ? 0.2 : 0.4) ? "hunted" : "calm", growth: Math.max(0, Math.min(1, growth)), kin: Math.min(1, followers / 3) };
}

/** Seconds an eighth lasts. @param {Mood} mood */
export const stepOf = (mood) => (mood.mode === "hunted" ? 0.2 : 0.31 - 0.04 * mood.growth);

/**
 * One bar of the music.
 * @param {Score} s @param {number} bar since the music began @param {Mood} mood
 * @returns {Note[]}
 */
export function barOf(s, bar, mood) {
  /** @type {Note[]} */
  const out = [];
  const add = (/** @type {Voice} */ voice, /** @type {number} */ step, /** @type {number} */ midi, /** @type {number} */ level, /** @type {number} */ long) => out.push({ voice, step, midi, level, long });
  const { root } = s;
  if (mood.mode === "hunted") {
    const chord = s.tense[(bar >> 1) % s.tense.length];
    if (bar % 2 === 0) for (const n of chord) add("pad", 0, root + n, 0.8, 17);
    [1, 0, 0.55, 0.8, 0, 0.6, 0.85, bar % 2 ? 0.7 : 0].forEach((v, step) => v && add("drum", step, 0, v, 1));
    for (const step of [0, 3, 6]) add("bass", step, root + chord[0] - 12, step ? 0.65 : 1, 2);
    // A dry figure that leans on the note over the root, like something pacing.
    [0, 3, 0, 2, 0, 3, 5, 3].forEach((n, step) => step % 2 && add("wood", step, root + 12 + n, 0.5, 1));
    return out;
  }
  const { growth, kin } = mood;
  const young = growth < 0.35;
  const at = bar % ROUND;
  const chord = s.chords[(bar >> 1) % s.chords.length];
  if (bar % 2 === 0) for (const n of chord) add("pad", 0, root + n, young ? 0.6 : 0.75, 18);
  // The last bars of a round are nearly bare: room for the wind and the calls.
  const bare = at >= ROUND - 4;
  if (!bare) {
    const rungs = [...chord, chord[0] + 12];
    s.weave.forEach((k, step) => {
      if (k < 0 || (young && step % 2)) return;
      add(young ? "box" : "reed", step, root + (young ? 24 : 12) + rungs[k], step ? 0.5 : 0.75, 3);
    });
  }
  const span = TUNE.find(([from, bars]) => at >= from && at < from + bars);
  if (span) {
    const into = at - span[0];
    const phrase = (into >> 1) % 2 ? s.answer : s.tune;
    const half = into % 2;
    for (const n of phrase) {
      if (n.step >> 3 !== half) continue;
      const midi = root + 12 + semitones(n.degree);
      add(young ? "box" : "pipe", n.step % STEPS, midi + (young ? 12 : 0), 1, n.long);
      // One's own kind join in a third or so below.
      if (kin > 0.3 && !young) add("reed", n.step % STEPS, root + 12 + semitones(Math.max(0, n.degree - 2)), 0.6 * kin, 2);
    }
  }
  if (young || bare) return out;
  // Grown, it has weight, and a walk.
  add("bass", 0, root + chord[0] - 12, 0.9, 3);
  add("bass", 5, root + chord[2] - 12, 0.5, 2);
  if (growth > 0.6 || kin > 0) {
    for (const [step, v] of [[2, 0.6], [5, 0.35], [6, 0.7]]) add("tick", step, bar % 2 ? 76 : 72, v, 1);
    if (kin > 0) for (let step = 0; step < STEPS; step += 2) add("shake", step, 0, (step % 4 ? 0.8 : 0.5) * (0.4 + 0.6 * kin), 1);
  }
  return out;
}
