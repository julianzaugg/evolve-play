// @ts-check
// What an animal says with its throat. Its call is a short tune that belongs to its line (which syllables,
// which way each bends, how the mouth moves), said a little differently every time; a yelp, a grunt, a roar
// and a youngster's cries are the same throat used other ways.

import { Rng } from "../../core/rng.js";
import { lay, rmsOf, peakOf } from "./dsp.js";
import { syllable } from "./throat.js";

/** @typedef {import("../creature-voice.js").Voice} Voice */
/** @typedef {import("./throat.js").Syllable} Syllable */
/** @typedef {import("./dsp.js").Course} Course */
/** @typedef {"call" | "whimper" | "hurt" | "grunt" | "display" | "hatch" | "follow"} CryKind */
/** @typedef {{ at: number, what: Syllable, gain: number }} Said one syllable and when it is said, seconds */

export const CRY_KINDS = /** @type {readonly CryKind[]} */ (["call", "whimper", "hurt", "grunt", "display", "hatch", "follow"]);

/** How the pitch of a syllable may bend, times its own pitch. */
const BENDS = /** @type {const} */ ([
  [[0, 0.86], [0.3, 1], [1, 1.38]],
  [[0, 1.32], [0.2, 1.22], [1, 0.76]],
  [[0, 0.88], [0.4, 1.32], [1, 0.86]],
  [[0, 1.16], [0.45, 0.84], [1, 1.22]],
  [[0, 0.98], [0.5, 1.07], [1, 0.98]],
]);
/** The bend that trills. */
const TRILL = 4;

/** How the mouth may move in a syllable: "wa", "ow", "yi", "oo", "aa". */
const MOUTHS = /** @type {const} */ ([
  { open: [[0, 0], [0.35, 1], [1, 0.35]], front: [[0, 0.05], [0.4, 0.5], [1, 0.5]] },
  { open: [[0, 0.9], [0.5, 0.75], [1, 0.02]], front: [[0, 0.55], [1, 0]] },
  { open: [[0, 0.25], [0.5, 0.6], [1, 0.35]], front: [[0, 1], [1, 0.65]] },
  { open: [[0, 0.05], [0.4, 0.45], [1, 0.1]], front: [[0, 0], [1, 0.1]] },
  { open: [[0, 0.35], [0.25, 1], [0.8, 0.85], [1, 0.15]], front: [[0, 0.45], [1, 0.4]] },
]);

/** Metres of throat and mouth for a body: from a mouse's to more than a bear's. @param {number} size 0..1 */
export const tractOf = (size) => 0.05 + 0.24 * size ** 1.6;

/** @param {Course} c @param {number} k @returns {Course} */
const times = (c, k) => c.map(([u, v]) => /** @type {[number, number]} */ ([u, v * k]));

/** @param {number} lift @param {number} fall @returns {Course} a swell that rises over `lift` of the length and dies over `fall` */
const swell = (lift, fall) => [[0, 0], [lift, 1], [1 - fall, 0.8], [1, 0]];

/**
 * A plain syllable of a body, to be bent from.
 * @param {Voice} v
 * @param {Partial<Syllable> & { length: number, pitch: Course }} parts
 * @returns {Syllable}
 */
function said(v, parts) {
  return {
    open: [[0, 0.5]],
    front: [[0, 0.45]],
    loud: swell(0.15, 0.4),
    tract: tractOf(v.size),
    breath: 0.12 + 0.55 * v.breath,
    press: 0.35 + 0.35 * v.rough,
    rough: v.rough,
    growl: v.rough * 0.22,
    shake: 30 + 22 * (1 - v.size),
    waver: 5 + 3 * (1 - v.size),
    depth: 0.012 + 0.02 * v.lilt,
    ...parts,
  };
}

/**
 * The tune of a line's call: the same for every one of the line, whatever the body does at the time.
 * @param {string} tune
 */
export function motifOf(tune) {
  const r = new Rng(`creature-tune/${tune}`);
  const count = r.chance(0.45) ? 3 : 2;
  return Array.from({ length: count }, (_, k) => ({
    bend: r.int(0, BENDS.length),
    mouth: r.int(0, MOUTHS.length),
    step: r.pick([0.84, 1, 1, 1.12, 1.25, 1.5]),
    long: k === count - 1 ? r.pick([1.1, 1.5, 1.9]) : r.pick([0.6, 0.85, 1.1]),
  }));
}

/**
 * The syllables of one cry.
 * @param {CryKind} kind
 * @param {Voice} v
 * @param {Rng} rng how this saying differs from the last
 * @returns {Said[]}
 */
export function phrase(kind, v, rng) {
  const tone = v.pitch * rng.range(0.955, 1.045);
  const pace = rng.range(0.92, 1.1);
  const tract = tractOf(v.size);
  if (kind === "call") {
    let at = 0;
    return motifOf(v.tune).map((n) => {
      const length = (0.13 + 0.27 * v.size) * n.long * pace;
      const bend = times(BENDS[n.bend], tone * n.step * (1 + (rng.next() - 0.5) * 0.05 * (1 + v.lilt)));
      const trill = n.bend === TRILL ? { waver: 13 + 9 * (1 - v.size), depth: 0.07 } : {};
      const what = said(v, { length, pitch: bend, open: MOUTHS[n.mouth].open, front: MOUTHS[n.mouth].front, ...trill });
      const one = { at, what, gain: 1 };
      at += length + 0.035 + 0.06 * v.size;
      return one;
    });
  }
  if (kind === "whimper") {
    return [[1, 0, 1], [1.09, 0.25, 0.85], [0.94, 0.5, 0.7]].map(([k, at, gain]) => ({
      at: at * pace,
      gain,
      what: said(v, {
        length: 0.19 * pace,
        pitch: times([[0, 1.15], [0.3, 1.55], [1, 1]], tone * k),
        open: [[0, 0.05], [0.4, 0.8], [1, 0.2]],
        front: [[0, 0.9], [1, 0.6]],
        tract: tract * 0.7,
        rough: v.rough * 0.3,
        growl: 0,
        breath: 0.3,
        waver: 11,
        depth: 0.04,
      }),
    }));
  }
  if (kind === "hurt") {
    const length = (0.19 + 0.14 * v.size) * pace;
    return [{ at: 0, gain: 1, what: said(v, { length, pitch: times([[0, 1.45], [0.18, 2.35], [0.45, 1.9], [1, 1.05]], tone), open: [[0, 0.6], [0.2, 1], [1, 0.3]], front: [[0, 0.75], [1, 0.45]], loud: swell(0.05, 0.45), press: 0.9, rough: Math.min(1, v.rough + 0.35), growl: 0.1 }) }];
  }
  if (kind === "grunt") {
    const length = (0.13 + 0.09 * v.size) * pace;
    return [{ at: 0, gain: 1, what: said(v, { length, pitch: times([[0, 0.9], [1, 0.62]], tone), open: [[0, 0.1], [0.45, 0.4], [1, 0]], front: [[0, 0.2]], loud: swell(0.12, 0.5), press: 0.9, growl: 0.6, breath: 0.45, tract: tract * 1.1 }) }];
  }
  if (kind === "display") {
    const length = (1.05 + 0.5 * v.size) * pace;
    return [{
      at: 0,
      gain: 1,
      what: said(v, {
        length,
        pitch: times([[0, 0.5], [0.3, 0.68], [0.75, 0.58], [1, 0.42]], tone),
        open: [[0, 0.05], [0.3, 0.85], [0.8, 0.65], [1, 0.1]],
        front: [[0, 0.15], [0.4, 0.35], [1, 0.15]],
        loud: [[0, 0], [0.22, 0.85], [0.55, 1], [0.85, 0.7], [1, 0]],
        tract: tract * 1.2,
        breath: 0.55,
        press: 0.75,
        rough: Math.min(1, 0.5 + v.rough * 0.5),
        growl: 1,
        shake: 19 + 17 * (1 - v.size),
        depth: 0.03,
      }),
    }];
  }
  if (kind === "hatch") {
    return [[0, 1], [0.2, 1.15]].map(([at, k]) => ({ at: at * pace, gain: 0.9, what: said(v, { length: 0.11 * pace, pitch: times([[0, 1.5], [0.45, 2.1], [1, 1.6]], tone * k), open: [[0, 0.1], [0.5, 0.75], [1, 0.15]], front: [[0, 0.95]], tract: tract * 0.6, rough: 0, growl: 0, breath: 0.25 }) }));
  }
  // follow: a small "mm-hm?" with the mouth all but shut.
  const short = 0.11 * pace;
  return [
    { at: 0, gain: 0.8, what: said(v, { length: short, pitch: times([[0, 0.92], [1, 0.9]], tone), open: [[0, 0.04]], front: [[0, 0.3]], growl: 0 }) },
    { at: short + 0.05, gain: 1, what: said(v, { length: short * 2.1, pitch: times([[0, 1], [0.5, 1.18], [1, 1.42]], tone), open: [[0, 0.04], [0.6, 0.35], [1, 0.1]], front: [[0, 0.3], [1, 0.55]], growl: 0 }) },
  ];
}

/** Loudness every cry is brought to, so that a gain means the same for all of them. */
export const CRY_LEVEL = 0.2;

/**
 * @param {CryKind} kind
 * @param {Voice} v
 * @param {number} rate
 * @param {Rng} rng
 * @returns {Float32Array}
 */
export function renderCry(kind, v, rate, rng) {
  const all = phrase(kind, v, rng);
  const out = new Float32Array(Math.ceil((Math.max(...all.map((s) => s.at + s.what.length)) + 0.02) * rate));
  let sounding = 0;
  for (const s of all) {
    lay(out, syllable(s.what, rate, rng), s.at, rate, s.gain);
    sounding += s.what.length * rate;
  }
  // By the loudness of the parts that sound, not of the gaps between them; never past full.
  const loudness = rmsOf(out) * Math.sqrt(out.length / Math.max(1, sounding));
  const scale = Math.min(CRY_LEVEL / Math.max(1e-6, loudness), 0.95 / Math.max(1e-6, peakOf(out)));
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  return out;
}
