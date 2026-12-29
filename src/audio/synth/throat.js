// @ts-check
// A throat, computed sample by sample: two folds that snap shut once a cycle (never quite evenly), breath
// through the gap, and a mouth and pipe whose resonances move as it opens, shuts and spreads. The length of
// the pipe comes from the body, so a big animal sounds big at any pitch.

import { Filter, Resonator, course, finish, noise } from "./dsp.js";

/** @typedef {import("../../core/rng.js").Rng} Rng */
/** @typedef {import("./dsp.js").Course} Course */

/**
 * One syllable.
 * @typedef {object} Syllable
 * @property {number} length seconds
 * @property {Course} pitch Hz
 * @property {Course} open the mouth: 0 shut (a hum) .. 1 wide
 * @property {Course} front the tongue: 0 rounded ("oo") .. 1 spread ("ee")
 * @property {Course} loud 0..1
 * @property {number} tract metres from the folds to the lips
 * @property {number} breath 0..1 how much air leaks past
 * @property {number} press 0..1 how hard the folds shut: brighter, more strained
 * @property {number} rough 0..1 how uneven the folds are
 * @property {number} growl 0..1 how much the whole throat shakes
 * @property {number} shake Hz of that shaking
 * @property {number} waver Hz of the pitch's waver
 * @property {number} depth how far the pitch wavers, as a share
 */

/** Speed of sound in warm wet air, m/s. */
const SOUND = 350;
/** Samples between retunings of the resonances. */
const STEP = 32;

/**
 * @param {Syllable} s
 * @param {number} rate
 * @param {Rng} rng
 * @returns {Float32Array} peaking at 1
 */
export function syllable(s, rate, rng) {
  const out = new Float32Array(Math.max(16, Math.round(s.length * rate)));
  const air = noise(rng);
  const wobble = noise(rng);
  // The folds are worked out at twice the rate: their snapping shut is sharper than the output can hold.
  const fine = rate * 2;
  const throat = [new Resonator(), new Resonator(), new Resonator(), new Resonator(), new Resonator()];
  const lips = new Filter();
  const hiss = new Filter().set(2600, 0.6, rate);
  // A row of resonances falls away too fast above a couple of kilohertz and sounds shut in a box: lifted back.
  const lift = new Filter().set(1900, 0.7, rate);
  const base = SOUND / (4 * s.tract);
  const openFrom = 0.68 - 0.24 * s.press;
  const speed = openFrom * 0.66;
  const shut = openFrom - speed;
  const tilt = 1 - Math.exp((-2 * Math.PI * (1400 + 5200 * s.press)) / fine);
  let phase = 0;
  let odd = false;
  let period = 1;
  let strength = 1;
  let smooth = 0;
  let drift = 0;
  let shaking = 0;
  let gape = 0;
  let loud = 0;

  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    const t = i / rate;
    if (i % STEP === 0) {
      const open = course(s.open, u);
      const front = course(s.front, u);
      gape = open;
      loud = course(s.loud, u);
      drift = drift * 0.96 + wobble() * 0.004;
      const hz = [
        base * (0.55 + 0.7 * open) * (1 - 0.24 * front),
        base * 3 * (0.6 + 0.76 * front) * (0.9 + 0.15 * open),
        base * 5 * (0.96 + 0.08 * front),
        base * 7,
        base * 9,
      ];
      const slack = 1 + 0.8 * s.breath + 0.7 * s.growl;
      for (let k = 0; k < throat.length; k++) throat[k].set(Math.min(rate * 0.42, hz[k]), (55 + hz[k] * 0.055) * slack, rate);
      lips.set(500 + 9500 * open ** 1.4, 0.7, rate);
    }
    const f0 = course(s.pitch, u) * (1 + drift + s.depth * Math.sin(2 * Math.PI * s.waver * t));

    let pulse = 0;
    let gap = 0;
    for (let half = 0; half < 2; half++) {
      phase += (f0 * period) / fine;
      if (phase >= 1) {
        phase -= 1;
        odd = !odd;
        // No two cycles alike: that unevenness is most of what tells a living voice from a tone.
        const j = wobble();
        period = 1 + j * (0.012 + 0.07 * s.rough) + (odd ? 0.07 : -0.07) * s.growl;
        strength = 1 + wobble() * (0.06 + 0.35 * s.rough) - (odd ? 0.55 * s.growl : 0);
      }
      let d = 0;
      if (phase < speed) d = (Math.sin((Math.PI * phase) / speed) * shut) / speed;
      else if (phase < openFrom) d = -Math.sin((Math.PI / 2) * ((phase - speed) / shut));
      gap = phase < openFrom ? 1 : 0.35;
      smooth += tilt * (d * strength - smooth);
      pulse += smooth * 0.5;
    }

    hiss.run(air());
    let x = pulse + hiss.band * (0.035 + 0.5 * s.breath * s.breath) * (0.4 + 0.6 * gap);
    for (const r of throat) x = r.run(x);
    lift.run(x);
    lips.run(x + 2.4 * lift.high);
    let y = lips.low * (0.55 + 0.45 * gape);

    if (s.growl > 0.02) {
      shaking += (s.shake * (1 + 0.35 * wobble())) / rate;
      y *= 1 - 0.6 * s.growl * (0.5 - 0.5 * Math.cos(2 * Math.PI * shaking));
    }
    out[i] = y * loud;
  }

  finish(out, rate, 1);
  // A straining throat runs into its own limits.
  const drive = 0.6 + 2.6 * s.growl + 1.2 * s.rough * s.press;
  const top = Math.tanh(drive);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * drive) / top;
  return out;
}
