// @ts-check
// An animal's voice, made the way a throat makes one: a buzzing source with breath in it, shaped by the resonances of a
// mouth that opens and shuts, its pitch wavering a little, and roughened for a growl. Dry, as a sound out of doors is.

import { G } from "../core/genome.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */

/** How loud all of it is, against the other stages'. */
const LEVEL = 1.9;

/**
 * What a creature sounds like, from its body.
 * @typedef {object} Voice
 * @property {number} pitch Hz of its resting call
 * @property {number} size 0 a mouse's mouth .. 1 a bear's: how low its resonances lie
 * @property {number} breath 0..1 how much air is in it
 * @property {number} rough 0..1 how much it rasps
 * @property {number} lilt 0..1 how far its calls rise and fall
 * @property {string} tune which call it sings: shared by a line, changed only by a big change in its looks
 */

/**
 * The voice of a body: low and dark in a big one, rough in one that lives on meat, lilting in one that keeps company.
 * @param {import("../core/genome.js").Genome} g
 * @param {number} mass kg
 * @param {number} meat 0..1 how much its mouth and gut are made for meat
 * @returns {Voice}
 */
export function voiceOf(g, mass, meat) {
  const m = Math.max(0.04, mass);
  return {
    pitch: Math.max(62, Math.min(900, 300 / m ** 0.33)) * (0.85 + 0.3 * g[G.senses]),
    size: Math.max(0, Math.min(1, 0.32 + 0.14 * Math.log2(m) * 0.75)),
    breath: 0.15 + 0.5 * g[G.intellect],
    rough: Math.max(0, Math.min(1, meat * 0.9 + g[G.diet] * 0.3 - 0.2)),
    lilt: g[G.sociality],
    tune: [g[G.hue] * 5, g[G.headSize] * 3, g[G.tail] * 3].map(Math.floor).join("-"),
  };
}

/**
 * One cry.
 * @typedef {object} Cry
 * @property {number} time seconds from now
 * @property {number} length seconds
 * @property {number} gain
 * @property {[number, number][]} pitch the pitch's course: [share of the length, times the voice's own pitch]
 * @property {[number, number][]} open the mouth's: [share of the length, 0 shut .. 1 wide]
 * @property {number} [growl] 0..1 added roughness
 */

/**
 * @param {AudioEngine} e
 * @param {Voice} v
 * @param {Cry} cry
 * @param {number} pan -1..1
 * @param {number} far 0 near .. 1 at the edge of hearing: the air takes the high sounds first
 */
export function utter(e, v, cry, pan, far) {
  const ctx = /** @type {BaseAudioContext} */ (e.ctx);
  const out = e.output(cry.gain * LEVEL, pan, 0.02 + 0.05 * far);
  if (!ctx || !out || !e.noise) return;
  const t = e.now + cry.time + 0.01;
  const end = t + cry.length;

  // The source: two reeds a hair apart, and breath.
  const mix = ctx.createGain();
  const course = (/** @type {AudioParam} */ p, /** @type {number} */ k) => {
    cry.pitch.forEach(([u, f], n) => {
      const at = t + u * cry.length;
      if (n === 0) p.setValueAtTime(v.pitch * f * k, at);
      else p.exponentialRampToValueAtTime(Math.max(20, v.pitch * f * k), at);
    });
  };
  const waver = ctx.createOscillator();
  waver.frequency.value = 5.2 + 3 * (1 - v.size);
  const wide = ctx.createGain();
  wide.gain.value = v.pitch * 0.018;
  waver.connect(wide);
  waver.start(t);
  waver.stop(end + 0.1);
  for (const [k, g] of [[1, 0.5], [1.006, 0.34], [0.5, 0.22 * v.rough]]) {
    if (g < 0.01) continue;
    const reed = ctx.createOscillator();
    reed.type = "sawtooth";
    course(reed.frequency, k);
    wide.connect(reed.frequency);
    const level = ctx.createGain();
    level.gain.value = g;
    reed.connect(level).connect(mix);
    reed.start(t);
    reed.stop(end + 0.1);
  }
  const air = ctx.createBufferSource();
  air.buffer = e.noise;
  const airLevel = ctx.createGain();
  airLevel.gain.value = 0.08 + 0.4 * v.breath;
  air.connect(airLevel).connect(mix);
  air.start(t, (t * 0.37) % 1.2);
  air.stop(end + 0.1);

  // A growl shakes the whole of it.
  const shaken = ctx.createGain();
  const growl = Math.min(1, (cry.growl ?? 0) + v.rough * 0.25);
  shaken.gain.value = 1 - 0.45 * growl;
  if (growl > 0.02) {
    const shake = ctx.createOscillator();
    shake.type = "triangle";
    shake.frequency.value = 24 + 16 * (1 - v.size);
    const depth = ctx.createGain();
    depth.gain.value = 0.45 * growl;
    shake.connect(depth).connect(shaken.gain);
    shake.start(t);
    shake.stop(end + 0.1);
  }
  mix.connect(shaken);

  // The mouth: three resonances, the first two rising as it opens.
  const env = ctx.createGain();
  const lift = Math.min(0.06, cry.length * 0.2);
  const fall = Math.min(0.18, cry.length * 0.45);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(1, t + lift);
  env.gain.setValueAtTime(1, end - fall);
  env.gain.linearRampToValueAtTime(0, end);
  const long = 1.9 - 1.25 * v.size;
  /** @type {[number, number, number, number][]} shut Hz, open Hz, narrowness, level */
  const throat = [[340, 820, 4, 1], [900, 1500, 6, 0.55], [2500, 2800, 7, 0.16]];
  for (const [shut, wideOpen, q, g] of throat) {
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    cry.open.forEach(([u, o], n) => {
      const hz = (shut + (wideOpen - shut) * o) * long;
      if (n === 0) f.frequency.setValueAtTime(hz, t + u * cry.length);
      else f.frequency.linearRampToValueAtTime(hz, t + u * cry.length);
    });
    const level = ctx.createGain();
    level.gain.value = g * 2.5;
    shaken.connect(f).connect(level).connect(env);
  }
  const airy = ctx.createBiquadFilter();
  airy.type = "lowpass";
  airy.frequency.value = 5200 - 3900 * far;
  env.connect(airy).connect(out);
}

/**
 * A soft thud: a foot, a fall, a body bumped.
 * @param {AudioEngine} e @param {number} gain @param {number} pan @param {number} heft 0 light .. 1 heavy @param {number} [delay]
 */
export function thud(e, gain, pan, heft, delay = 0) {
  const ctx = /** @type {BaseAudioContext} */ (e.ctx);
  const out = e.output(gain * LEVEL, pan, 0);
  if (!ctx || !out) return;
  const t = e.now + delay + 0.005;
  const long = 0.05 + 0.09 * heft;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(190 - 110 * heft, t);
  o.frequency.exponentialRampToValueAtTime(75 - 35 * heft, t + long);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(1, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.001, t + long);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + long + 0.02);
}

/**
 * Noise through a band, with a soft start: leaves brushed, stalks torn, a jaw closing.
 * @param {AudioEngine} e @param {number} gain @param {number} pan @param {number} hz @param {number} q @param {number} length @param {number} [delay]
 */
export function brush(e, gain, pan, hz, q, length, delay = 0) {
  const ctx = /** @type {BaseAudioContext} */ (e.ctx);
  const out = e.output(gain * LEVEL, pan, 0);
  if (!ctx || !out || !e.noise) return;
  const t = e.now + delay + 0.005;
  const s = ctx.createBufferSource();
  s.buffer = e.noise;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = hz;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  // A band lets only a slice of the noise by: made up for, so `gain` means the same as for a thud.
  g.gain.linearRampToValueAtTime(Math.min(7, Math.sqrt((9000 * q) / hz)), t + length * 0.25);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  s.connect(f).connect(g).connect(out);
  s.start(t, (t * 0.731) % 1.5);
  s.stop(t + length + 0.02);
}
