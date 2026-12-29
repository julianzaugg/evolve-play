// @ts-check
// The music of the title screen and the introduction, as plain notes over time (no Web Audio here, so it can
// be tested). Both grow from one motif: a fifth, and a fifth again, D A E, wide open. In the introduction it
// is played as the first cells part, exactly the same twice, and then with one note wrong, which turns the harmony
// to the major: the mistake everything comes from. It comes back at the thaw, at the first fire, and at the launch.

/**
 * A note of the score.
 * @typedef {object} Note
 * @property {number} at seconds from the start
 * @property {"strings" | "choir" | "piano" | "drop" | "bass" | "boom"} voice
 * @property {number} note MIDI number
 * @property {number} length seconds it is held (struck voices ring out by themselves)
 * @property {number} level before the voice's own gain: about 0.5 in quiet places, over 1 at the height
 * @property {number} [bright] 0..1 how open its tone is
 */

/** @type {(at: number, length: number, notes: readonly number[], level: number, bright?: number) => Note[]} */
const strings = (at, length, notes, level, bright = 0.3) => notes.map((note, k) => ({ at: at + k * 0.12, voice: "strings", note, length, level, bright }));
/** @type {(at: number, length: number, notes: readonly number[], level: number) => Note[]} */
const choir = (at, length, notes, level) => notes.map((note) => ({ at, voice: "choir", note, length, level }));
/** @type {(notes: readonly (readonly [number, number, number?])[], level: number, voice?: "piano" | "drop") => Note[]} */
const played = (notes, level, voice = "piano") => notes.map(([at, note, l = 1]) => ({ at, voice, note, length: 4, level: level * l }));
/** @type {(at: number, length: number, note: number, level: number) => Note} */
const bass = (at, length, note, level) => ({ at, voice: "bass", note, length, level });
/** @type {(at: number, level: number) => Note} */
const boom = (at, level) => ({ at, voice: "boom", note: 26, length: 4, level });

/**
 * Broken chords running from one time to another, growing or fading as they go.
 * @param {number} from @param {number} to @param {number} step
 * @param {readonly number[]} notes @param {number} first level at the start @param {number} last at the end
 * @returns {Note[]}
 */
function running(from, to, step, notes, first, last) {
  /** @type {Note[]} */
  const out = [];
  for (let k = 0; from + k * step < to - 1e-6; k++) {
    const at = from + k * step;
    out.push({ at, voice: "drop", note: notes[k % notes.length], length: 1.5, level: first + ((last - first) * (at - from)) / (to - from) });
  }
  return out;
}

/** The motif, a fifth and a fifth, and the same with its last note wrong. */
export const MOTIF = Object.freeze([62, 69, 76]);
export const MISTAKE = Object.freeze([62, 69, 78]);

/** When the first cells part, seconds into the film, and which parting goes wrong (`first-life.js`). */
const COPIED = 72.9;
const AGAIN = 74.5;
const WRONG = 76.1;
/** The light that falls on the shore, and the one launch (`ages.js`). */
const STRIKE = 104.6;
const LIFT = 142.7;

/**
 * The introduction's music, in step with the film (`src/render/film/voyage.js`, `ages.js`). It is one long breath:
 * out of nothing, up a first rise at the galaxy, down to a single piano at the first cell, then up through the sea and
 * the shore's ages, twice struck down, by the light that falls and by war, and each time up again from less to more, to
 * the launch; and away to one note.
 */
export const INTRO_SCORE = Object.freeze(
  [
    // Nothing, for a long time; at the end of it something so low that it is hardly a note.
    bass(5, 3.2, 26, 0.22),
    // Light.
    boom(8.5, 2.2),
    bass(8.5, 7, 26, 1.1),
    ...choir(8.55, 3.6, [50, 57, 62, 69], 1.5),
    ...strings(8.55, 5, [38, 45, 50, 57, 62, 69, 74], 1.3, 0.9),
    boom(10.1, 0.8),
    // Afterwards, wonder.
    ...strings(13, 8.4, [62, 69, 76], 0.42, 0.15),
    ...played([[15.5, 74], [17.1, 81], [18.7, 88]], 0.5),
    ...strings(20.4, 7, [59, 66, 73], 0.46, 0.2),
    bass(20.4, 6.6, 35, 0.45),
    ...played([[21.6, 78], [23.2, 85], [24.8, 83], [26, 81]], 0.5),
    // The first rise: our galaxy gathers, and we go into it.
    ...strings(27, 4.6, [43, 50, 59, 66], 0.7, 0.32),
    bass(27, 4.2, 31, 0.6),
    ...running(27.5, 31.5, 0.25, [55, 62, 66, 71, 74, 71, 66, 62], 0.06, 0.24),
    ...strings(31.5, 4, [42, 50, 57, 62, 69], 0.92, 0.55),
    ...choir(31.5, 3.6, [57, 62, 66], 0.55),
    bass(31.5, 3.8, 30, 0.75),
    ...running(31.5, 35.5, 0.25, [54, 57, 62, 66, 69, 66, 62, 57], 0.24, 0.34),
    ...strings(35.5, 4.4, [40, 47, 55, 62, 66, 71], 0.95, 0.55),
    ...choir(35.5, 2.6, [59, 62, 66], 0.5),
    bass(35.5, 4.2, 28, 0.75),
    ...running(35.5, 40, 0.25, [52, 55, 59, 62, 67, 62, 59, 55], 0.34, 0.05),
    // A dark cloud, and a light in it.
    ...strings(40.4, 5.6, [45, 52, 57], 0.42, 0.14),
    bass(40.4, 5, 33, 0.5),
    ...strings(45.5, 5, [45, 50, 52, 57, 62], 0.55, 0.25),
    bass(45.5, 4.4, 33, 0.6),
    ...running(45.5, 50, 0.25, [45, 50, 52, 57, 62, 57, 52, 50], 0.06, 0.38),
    boom(50, 1.2),
    ...strings(50, 5, [38, 50, 57, 62, 66, 69], 1.0, 0.65),
    ...choir(50.1, 3.6, [62, 66, 69], 0.8),
    bass(50, 5, 26, 0.8),
    ...played([[51.6, 74], [52.6, 81], [53.6, 78]], 0.55),
    // A world made: a slow heart under one low chord.
    ...[55, 57.6, 60.2, 62.8].map((at, k) => boom(at, 0.5 + 0.08 * Math.min(k, 3))),
    ...strings(55, 5, [38, 45, 50, 53], 0.55, 0.18),
    bass(55, 5, 26, 0.75),
    ...strings(60, 4.6, [38, 46, 50, 53], 0.68, 0.28),
    ...choir(60.2, 3.6, [50, 53], 0.4),
    bass(60, 4.6, 26, 0.75),
    // Cloud, and rain.
    ...strings(64.4, 3.6, [41, 48, 57, 64], 0.5, 0.25),
    bass(64.4, 3.4, 29, 0.5),
    ...played([[64.8, 81], [65.3, 77], [65.7, 84], [66.3, 79], [66.7, 88], [67.3, 81], [67.7, 77], [68.3, 84], [68.8, 79], [69.3, 76], [70, 83], [70.7, 79]], 0.45, "drop"),
    ...strings(68, 3.4, [43, 50, 59, 62], 0.42, 0.24),
    bass(68, 3, 31, 0.42),
    // A cell. It parts, and again just the same.
    ...strings(71.4, 5.4, [62, 69], 0.22, 0.1),
    ...played([[COPIED, MOTIF[0]], [COPIED + 0.5, MOTIF[1]], [COPIED + 1, MOTIF[2]]], 0.7),
    ...played([[AGAIN, MOTIF[0]], [AGAIN + 0.5, MOTIF[1]], [AGAIN + 1, MOTIF[2]]], 0.7),
    // And once more, with one note wrong.
    ...played([[WRONG, MISTAKE[0]], [WRONG + 0.5, MISTAKE[1]], [WRONG + 1, MISTAKE[2], 1.2]], 0.8),
    // The sea fills.
    ...strings(77.2, 4.4, [50, 57, 62, 66], 0.42, 0.26),
    bass(77.2, 4.2, 38, 0.42),
    ...running(78, 82, 0.25, [62, 66, 69, 74, 78, 74, 69, 66], 0.08, 0.20),
    // Something hunts in it.
    ...strings(81.8, 4.4, [47, 54, 59, 62], 0.52, 0.28),
    bass(81.8, 4.2, 35, 0.55),
    ...running(82, 85.6, 0.25, [59, 62, 66, 71, 74, 71, 66, 62], 0.20, 0.26),
    boom(84.2, 0.45),
    ...strings(85.8, 3.8, [45, 52, 57, 62, 64], 0.62, 0.38),
    bass(85.8, 3.6, 33, 0.6),
    ...running(85.8, 89.4, 0.25, [57, 62, 64, 69, 74, 69, 64, 62], 0.26, 0.34),
    // Out of the water.
    ...strings(89.4, 4.6, [38, 50, 57, 62, 66], 0.66, 0.4),
    bass(89.4, 4.4, 26, 0.6),
    ...played([[90.2, 74], [91, 81], [91.8, 78]], 0.5),
    ...strings(93.8, 4.2, [43, 50, 59, 62, 66], 0.66, 0.42),
    bass(93.8, 4, 31, 0.6),
    ...running(94, 98, 0.25, [55, 59, 62, 66, 71, 66, 62, 59], 0.20, 0.30),
    // Great shapes go by.
    ...strings(98, 3.4, [42, 50, 57, 62, 66], 0.80, 0.48),
    ...choir(98, 3, [57, 62, 66], 0.35),
    bass(98, 3.2, 30, 0.7),
    ...strings(98, 1.7, [78], 0.55, 0.5), ...strings(99.7, 1.8, [81], 0.58, 0.5),
    ...running(98, 101.4, 0.25, [54, 57, 62, 66, 69, 66, 62, 57], 0.30, 0.34),
    ...strings(101.4, 3, [43, 50, 59, 62, 67], 0.86, 0.5),
    bass(101.4, 3, 31, 0.75),
    ...strings(101.4, 2.8, [83], 0.6, 0.5),
    ...running(101.4, STRIKE - 0.6, 0.25, [55, 59, 62, 67, 71, 67, 62, 59], 0.34, 0.36),
    // The light falls, and nearly all of it stops.
    boom(STRIKE, 2),
    bass(STRIKE, 5, 25, 0.95),
    ...strings(STRIKE + 0.1, 3.6, [37, 44, 49, 50], 0.62, 0.2),
    boom(STRIKE + 1.9, 0.5),
    // Ash, then ice: a high thread, and nothing under it.
    ...strings(108.6, 4.2, [81, 88], 0.16, 0.08),
    ...played([[109.6, 74], [111.2, 81]], 0.34),
    // A thaw. The motif as it was, then as it came to be.
    ...strings(112.8, 4.4, [50, 57, 62], 0.34, 0.18),
    bass(112.8, 4.2, 38, 0.32),
    ...played([[113.4, MOTIF[0]], [114, MOTIF[1]], [114.6, MOTIF[2]]], 0.55),
    ...played([[115.4, MISTAKE[0]], [116, MISTAKE[1]], [116.6, MISTAKE[2], 1.1]], 0.6),
    // The first fire.
    ...choir(117.4, 3.6, [50, 57, 62, 66], 0.34),
    ...strings(117.4, 3.8, [43, 50, 59, 62], 0.40, 0.22),
    bass(117.4, 3.6, 31, 0.4),
    ...played([[118.2, 78], [119, 74], [119.8, 81]], 0.45, "drop"),
    // Huts, and then a town.
    ...strings(121.2, 3.8, [47, 54, 59, 62, 66], 0.56, 0.36),
    bass(121.2, 3.6, 35, 0.52),
    ...running(121.2, 125, 0.25, [59, 62, 66, 71, 74, 71, 66, 62], 0.14, 0.26),
    ...strings(125, 3.8, [43, 50, 59, 62, 67], 0.76, 0.48),
    ...choir(125, 3.2, [59, 62, 67], 0.35),
    bass(125, 3.6, 31, 0.66),
    ...strings(125, 1.8, [79], 0.5, 0.48), ...strings(126.8, 1.8, [83], 0.52, 0.48),
    ...running(125, 129, 0.25, [55, 59, 62, 67, 71, 67, 62, 59], 0.26, 0.32),
    // War: the same heart as the molten world's, but twice as quick.
    ...[129.2, 130.1, 131, 131.9, 132.8, 133.7].map((at, k) => boom(at, 0.55 + 0.05 * k)),
    ...strings(129.2, 2.9, [38, 45, 50, 53, 57], 0.82, 0.42),
    ...strings(131.9, 2.8, [38, 46, 50, 53, 58], 0.92, 0.5),
    ...choir(131.9, 2.4, [50, 53, 58], 0.55),
    bass(129.2, 2.7, 26, 0.85),
    bass(131.9, 2.7, 34, 0.85),
    ...running(129.2, 134.4, 0.225, [50, 53, 57, 62, 57, 53], 0.24, 0.36),
    // What is left; and it is built again.
    ...strings(134.8, 3, [45, 52, 57, 60], 0.40, 0.2),
    bass(134.8, 2.8, 33, 0.42),
    ...played([[135.2, 76], [136, 72]], 0.4),
    ...strings(137.6, 2.8, [41, 48, 57, 60, 65], 0.66, 0.42),
    bass(137.6, 2.6, 29, 0.62),
    ...running(136.4, 140.2, 0.25, [53, 57, 60, 65, 69, 65, 60, 57], 0.18, 0.34),
    // Lights before the dawn: one long held breath.
    ...strings(140.2, 2.7, [45, 52, 57, 62, 64], 0.92, 0.5),
    ...choir(140.2, 2.4, [57, 62, 64], 0.4),
    bass(140.2, 2.4, 33, 0.8),
    ...running(140.2, LIFT, 0.25, [57, 62, 64, 69, 73, 69, 64, 62], 0.36, 0.46),
    // It leaves.
    boom(LIFT, 1.6),
    ...strings(LIFT, 3, [38, 50, 57, 62, 66, 69], 1.25, 0.72),
    ...choir(LIFT, 2.6, [57, 62, 66], 0.8),
    bass(LIFT, 2.8, 26, 1),
    ...strings(LIFT, 1.1, [74], 1, 0.8), ...strings(LIFT + 1, 1.1, [81], 1.05, 0.8), ...strings(LIFT + 2, 1.1, [78], 1.05, 0.8),
    ...running(LIFT, 145.7, 0.25, [50, 57, 62, 66, 69, 74, 69, 66], 0.50, 0.56),
    boom(145.7, 1.2),
    ...strings(145.7, 2.7, [35, 47, 54, 62, 66, 71], 1.4, 0.8),
    ...choir(145.7, 2.4, [59, 62, 66, 71], 1),
    bass(145.7, 2.5, 35, 1.05),
    ...strings(145.7, 1.3, [83], 1.1, 0.85), ...strings(146.9, 1.4, [81], 1.1, 0.85),
    ...running(145.7, 148.3, 0.25, [47, 54, 59, 62, 66, 71, 66, 62], 0.56, 0.62),
    boom(148.3, 1.35),
    ...strings(148.3, 2.6, [33, 45, 57, 61, 64, 69, 76], 1.6, 0.9),
    ...choir(148.3, 2.3, [61, 64, 69, 73], 1.35),
    bass(148.3, 2.4, 33, 1.2),
    ...strings(148.3, 1.2, [85], 1.3, 0.92), ...strings(149.5, 1.2, [88], 1.35, 0.92),
    ...running(148.3, 150.8, 0.25, [57, 61, 64, 69, 73, 76, 73, 69], 0.64, 0.70),
    // The height of it: out of the air, and the world comes into view.
    boom(150.8, 2),
    ...strings(150.8, 5, [38, 50, 57, 62, 66, 69, 74, 78, 86, 90], 1.9, 1),
    ...choir(150.8, 4.8, [62, 66, 69, 74, 78], 2.1),
    bass(150.8, 5, 26, 1.35),
    // And away.
    ...strings(156, 5, [43, 50, 59, 66], 0.62, 0.32),
    ...choir(156, 4, [62, 66], 0.35),
    bass(156, 4.8, 31, 0.55),
    ...played([[157.4, 74], [159, 81], [160.8, 90, 0.8]], 0.5),
    ...strings(161.2, 5.4, [50, 57, 62, 66], 0.34, 0.14),
    bass(161.2, 5.2, 38, 0.38),
    ...played([[164, 74, 0.7], [165.6, 81, 0.7]], 0.4),
    ...played([[168.4, 86, 0.8]], 0.42),
  ].sort((a, b) => a.at - b.at),
);

/** The title's harmony, a chord every `TITLE_CHORD` seconds: its bass, its strings, and notes to play over it. */
export const TITLE_CHORD = 9;
export const TITLE_CHORDS = Object.freeze([
  { bass: 38, strings: [50, 57, 64, 66], over: [69, 74, 76, 78, 81] },
  { bass: 35, strings: [47, 54, 61, 62], over: [66, 69, 73, 74, 78] },
  { bass: 31, strings: [43, 50, 59, 66], over: [66, 71, 74, 78, 81] },
  { bass: 33, strings: [45, 52, 59, 62], over: [64, 69, 71, 76, 78] },
  { bass: 38, strings: [50, 57, 61, 66], over: [69, 73, 76, 78, 81] },
  { bass: 40, strings: [40, 55, 59, 66], over: [67, 71, 74, 76, 79] },
  { bass: 31, strings: [43, 50, 57, 59], over: [66, 69, 71, 74, 78] },
  { bass: 33, strings: [45, 50, 52, 57], over: [64, 69, 74, 76, 81] },
]);

/**
 * One chord of the title's music, which never ends and never quite repeats: the motif opens every round, and
 * what is played over the rest is chosen as it goes.
 * @param {number} k which chord, from the start
 * @param {import("../core/rng.js").Rng} rng render-side randomness
 * @returns {Note[]} times from the chord's own start
 */
export function titleBar(k, rng) {
  const chord = TITLE_CHORDS[k % TITLE_CHORDS.length];
  const out = [...strings(0, TITLE_CHORD + 1, chord.strings, 0.5, 0.2), bass(0, TITLE_CHORD, chord.bass, 0.5)];
  // The first round is chords and the motif alone; the choir comes in quietly on every second round.
  if (k % 16 >= 8) out.push(...choir(0.5, TITLE_CHORD - 1, [chord.strings[2], chord.strings[3]], 0.22));
  if (k % 8 === 0) return [...out, ...played([[1.5, MOTIF[0]], [2.7, MOTIF[1]], [3.9, MOTIF[2]]], 0.65)];
  if (k % 8 === 4) return [...out, ...played([[1.5, MISTAKE[0]], [2.7, MISTAKE[1]], [3.9, MISTAKE[2]]], 0.6)];
  if (k % 8 === 7) return out;
  let at = rng.range(1, 2.4);
  let step = rng.int(0, chord.over.length);
  while (at < TITLE_CHORD - 1.5) {
    out.push(...played([[at, chord.over[step], rng.range(0.7, 1)]], 0.5));
    // By steps, more often than leaps.
    step = Math.max(0, Math.min(chord.over.length - 1, step + rng.pick([-1, -1, 1, 1, 2, -2])));
    at += rng.pick([1.2, 1.2, 1.8, 2.4]);
  }
  return out;
}
