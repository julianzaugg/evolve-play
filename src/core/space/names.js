// @ts-check
// Names for stars and planets, made of syllables from a seeded stream, so every place has the same name
// for a seed without any name being stored.

import { Rng } from "../rng.js";

const ONSETS = ["", "", "b", "br", "c", "ch", "d", "dr", "f", "g", "gl", "h", "j", "k", "kr", "l", "m", "n", "p", "ph", "qu", "r", "s", "sh", "st", "t", "th", "tr", "v", "w", "x", "y", "z", "zh"];
const VOWELS = ["a", "a", "e", "e", "i", "o", "o", "u", "ae", "ai", "ia", "io", "ou", "y"];
const CODAS = ["", "", "", "", "n", "r", "s", "l", "x", "th", "nd", "rn", "ss"];
const ENDINGS = ["", "", "", "", "a", "is", "on", "us", "ia", "ar", "ex", "or", "ys"];

/**
 * A pronounceable name of two or three syllables.
 * @param {Rng} rng
 */
export function nameFrom(rng) {
  // Long names do not read on a tag: draw again (from the same stream, so still deterministic).
  for (let tries = 0; tries < 8; tries++) {
    const name = draw(rng);
    if (name.length <= 9) return name;
  }
  return draw(rng).slice(0, 8);
}

/** @param {Rng} rng */
function draw(rng) {
  const n = rng.chance(0.65) ? 2 : 3;
  let s = "";
  for (let k = 0; k < n; k++) {
    s += rng.pick(ONSETS) + rng.pick(VOWELS);
    if (k === n - 1 || rng.chance(0.3)) s += rng.pick(CODAS);
  }
  s += rng.pick(ENDINGS);
  // Never a run of three letters the same, and never too short to read as a name.
  s = s.replace(/(.)\1\1+/g, "$1$1");
  if (s.length < 4) s += rng.pick(["ra", "on", "ix", "ea"]);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * The name of a thing identified by a key under a seed.
 * @param {string} seed
 * @param {string} key
 */
export function nameOf(seed, key) {
  return nameFrom(new Rng(`${seed}/name/${key}`));
}
