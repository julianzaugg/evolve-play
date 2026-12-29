// @ts-check
// A people talking: each word of its tongue is a few short syllables in its body's own voice, the same word
// always the same sounds, falling at the end of a sentence and rising in a question. Render-side.

import { utter } from "./creature-voice.js";

/** @typedef {import("./creature-voice.js").Voice} Voice */
/** @typedef {import("../core/space/speech.js").Word} Word */
/** @typedef {{ at: number, length: number, open: number, pitch: number, word: number }} Syllable seconds from the start; `open` how wide the mouth goes; `word` which word it is of */

/** Most syllables spoken of a line: the rest is read, not sat through. */
const MOST = 34;

/** A steady number 0..1 from a syllable. @param {string} s */
function toneOf(s) {
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
  return ((h >>> 8) & 0xffff) / 0xffff;
}

/** How wide each vowel opens the mouth. */
const OPEN = /** @type {Readonly<Record<string, number>>} */ (Object.freeze({ a: 1, e: 0.6, i: 0.35, o: 0.75, u: 0.4 }));

/**
 * When each syllable of a line is spoken, whether or not it can be heard.
 * @param {readonly Word[]} words
 * @param {Voice} v
 * @returns {Syllable[]}
 */
export function syllables(words, v) {
  /** @type {Syllable[]} */
  const out = [];
  // Big bodies speak slowly.
  const beat = 0.105 + 0.085 * v.size;
  let t = 0.12;
  /** Where the sentence being spoken began. */
  let from = 0;
  words.forEach((w, word) => {
    for (const s of w.sound.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$)?/g) ?? []) {
      if (out.length >= MOST) return;
      const vowel = /[aeiou]/.exec(s)?.[0] ?? "i";
      const length = beat * (0.8 + 0.12 * Math.min(5, s.length));
      out.push({ at: t, length, open: OPEN[vowel], pitch: 1 + (toneOf(s) - 0.5) * (0.22 + 0.5 * v.lilt), word });
      t += length * 0.92;
    }
    t += beat * 0.35;
    const end = /[.!?,]/.exec(w.after)?.[0];
    if (!end) return;
    t += beat * (end === "," ? 0.8 : 2.2);
    if (end === ",") return;
    // The tune of a sentence lies over its words.
    const n = out.length - from;
    for (let k = from; k < out.length; k++) {
      const u = n > 1 ? (k - from) / (n - 1) : 1;
      out[k].pitch *= end === "?" ? 0.95 + 0.4 * u ** 3 : (end === "!" ? 1.22 : 1.06) - 0.2 * u;
    }
    from = out.length;
  });
  return out;
}

/**
 * Speak.
 * @param {import("./engine.js").AudioEngine} e
 * @param {Voice} v
 * @param {readonly Syllable[]} line
 * @param {number} [growl] 0..1 how angrily
 */
export function speak(e, v, line, growl = 0) {
  if (!e.running) return;
  for (const s of line) {
    utter(e, v, { time: s.at, length: s.length, gain: 0.42, pitch: [[0, s.pitch * 0.94], [0.35, s.pitch * 1.05], [1, s.pitch * 0.9]], open: [[0, 0.15], [0.4, s.open], [1, 0.2]], growl }, 0, 0);
  }
}

/**
 * A sound that goes with a gesture, before any word.
 * @param {import("./engine.js").AudioEngine} e
 * @param {Voice} v
 * @param {import("../core/space/contact-lines.js").Gesture} gesture
 * @returns {number} seconds until it is over
 */
export function voiceGesture(e, v, gesture) {
  const up = 1 + 0.5 * v.lilt;
  if (gesture === "call") {
    const long = 0.3 + 0.4 * v.size;
    if (e.running) utter(e, v, { time: 0, length: long, gain: 0.5, pitch: [[0, 0.9], [0.35, up], [1, 0.95]], open: [[0, 0.1], [0.3, 0.9], [1, 0.2]] }, 0, 0);
    return long + 0.1;
  }
  if (gesture === "display") {
    if (e.running) utter(e, v, { time: 0, length: 0.8, gain: 0.55, pitch: [[0, 0.5], [0.3, 0.62], [1, 0.46]], open: [[0, 0], [0.35, 0.7], [1, 0.15]], growl: 1 }, 0, 0);
    return 0.75;
  }
  if (gesture === "flinch") {
    if (e.running) utter(e, v, { time: 0, length: 0.2, gain: 0.4, pitch: [[0, 1.4], [0.25, 1.8], [1, 1.1]], open: [[0, 0.5], [0.3, 0.9], [1, 0.3]] }, 0, 0);
    return 0.35;
  }
  return 0;
}
