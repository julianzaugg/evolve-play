// @ts-check
// Another species' tongue, and how much of it is understood. A line is written in plain words; the words not
// yet learned come out in their own tongue instead. The same word is always the same word of theirs, and each
// word is learned at its own moment, so a line clears up a word at a time and what was learned stays learned.
// Every species draws its words from a few sounds of its own, so two tongues never sound alike. Pure.

import { Rng } from "../rng.js";

/** Understanding from which they speak in sentences one can follow, and from which nothing is lost. */
export const PLAIN = 0.3;
export const FULL = 0.7;

const ONSETS = ["b", "br", "ch", "d", "dr", "f", "g", "gl", "h", "k", "kr", "l", "m", "n", "ng", "p", "ph", "r", "s", "sh", "sk", "t", "th", "tr", "v", "w", "x", "y", "z", "zh"];
const VOWELS = ["a", "e", "i", "o", "u", "aa", "ee", "oo", "ai", "au", "ia", "uo"];
const CODAS = ["n", "r", "s", "l", "k", "x", "th", "m", "sh", "rn", "tch", "ng"];

/**
 * @typedef {object} Tongue
 * @property {string} key names it: words are drawn from streams of this name
 * @property {readonly string[]} onsets
 * @property {readonly string[]} vowels
 * @property {readonly string[]} codas
 * @property {number} closed 0..1 how often a syllable ends shut
 */

/** @typedef {{ text: string, clear: boolean, after: string, sound: string }} Word `after` what follows it: a space, a comma; `sound` the word as it is spoken, in their tongue whether it is understood or not */

/** @type {Map<string, Tongue>} */
const tongues = new Map();

/** @param {readonly string[]} from @param {number} n @param {Rng} rng */
function some(from, n, rng) {
  const left = [...from];
  const out = [];
  for (let k = 0; k < n; k++) out.push(...left.splice(rng.int(0, left.length), 1));
  return out;
}

/** The tongue of a people. @param {string} key the seed and the people @returns {Tongue} */
export function tongueOf(key) {
  const hit = tongues.get(key);
  if (hit) return hit;
  const rng = new Rng(`${key}/tongue`);
  const t = { key: `${key}/tongue`, onsets: some(ONSETS, 8, rng), vowels: some(VOWELS, 4, rng), codas: some(CODAS, 4, rng), closed: rng.range(0.15, 0.75) };
  tongues.set(key, t);
  return t;
}

/** @param {Tongue} t @param {string} word plain, lower case */
function lookUp(t, word) {
  const rng = new Rng(`${t.key}/${word}`);
  // Short words are short in every tongue, and are picked up first.
  const n = word.length <= 3 ? 1 : word.length <= 6 ? rng.int(1, 3) : rng.int(2, 4);
  let theirs = "";
  for (let k = 0; k < n; k++) theirs += rng.pick(t.onsets) + rng.pick(t.vowels) + (rng.chance(t.closed) ? rng.pick(t.codas) : "");
  return { theirs, from: (0.04 + (FULL - 0.06) * rng.next()) * (word.length <= 3 ? 0.65 : 1) };
}

/** Their word for a plain one. @param {Tongue} t @param {string} word */
export const wordOf = (t, word) => lookUp(t, word.toLowerCase()).theirs;

/**
 * A line as it is heard.
 * @param {string} line plain words; a word that begins with @ is a name, which anybody can make out
 * @param {Tongue} t
 * @param {number} known 0..1
 * @returns {Word[]}
 */
export function heard(line, t, known) {
  /** @type {Word[]} */
  const out = [];
  for (const chunk of line.split(" ")) {
    const m = /^(@?)([\p{L}\p{N}']*)(.*)$/u.exec(chunk);
    if (!m) continue;
    const [, name, word, after] = m;
    if (name || !word) {
      out.push({ text: word, clear: true, after: `${after} `, sound: word.toLowerCase() });
      continue;
    }
    const { theirs, from } = lookUp(t, word.toLowerCase());
    const clear = known >= from || known >= FULL || /^\d/.test(word);
    const text = clear ? word : /^\p{Lu}/u.test(word) ? theirs[0].toUpperCase() + theirs.slice(1) : theirs;
    out.push({ text, clear, after: `${after} `, sound: theirs });
  }
  return out;
}
