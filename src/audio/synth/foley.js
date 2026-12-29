// @ts-check
// The sounds of bodies touching things, built from what makes them: a weight landing, hard things knocking
// and ringing for an instant, brittle things breaking in a shower of tiny cracks, soft things tearing under
// teeth, and air pushed aside. Every call is a little different from the last.

import { Filter, finish, lay, noise } from "./dsp.js";

/** @typedef {import("../../core/rng.js").Rng} Rng */

/** @param {number} seconds @param {number} rate */
const blank = (seconds, rate) => new Float32Array(Math.round(seconds * rate));

/**
 * A weight landing: a low note that drops and dies, and the soft slap of what it lands on.
 * @param {Float32Array} b @param {number} rate @param {Rng} rng
 * @param {{ at?: number, hz: number, decay: number, gain: number, soft?: number }} o `soft` Hz of the slap's ceiling
 */
function weight(b, rate, rng, { at = 0, hz, decay, gain, soft = 420 }) {
  const air = noise(rng);
  const f = new Filter().set(soft, 0.7, rate);
  const from = Math.round(at * rate);
  let phase = 0;
  for (let i = 0; from + i < b.length && i < decay * rate * 6; i++) {
    const t = i / rate;
    phase += (hz * (0.55 + 0.75 * Math.exp(-t / (decay * 0.6)))) / rate;
    f.run(air());
    const rise = Math.min(1, t / 0.003);
    b[from + i] += gain * rise * (Math.sin(2 * Math.PI * phase) * Math.exp(-t / decay) + 1.6 * f.low * Math.exp(-t / (decay * 0.55)));
  }
}

/**
 * A knock on something hard: a few notes that do not belong to one another, gone at once.
 * @param {Float32Array} b @param {number} rate @param {Rng} rng
 * @param {{ at: number, hz: number, decay: number, gain: number }} o
 */
function knock(b, rate, rng, { at, hz, decay, gain }) {
  const from = Math.round(at * rate);
  for (const [k, g] of [[1, 1], [1.59, 0.6], [2.41, 0.35], [3.77, 0.2]]) {
    const f = hz * k * rng.range(0.94, 1.06);
    if (f > rate * 0.45) continue;
    for (let i = 0; from + i < b.length && i < decay * rate * 6; i++) {
      b[from + i] += gain * g * Math.sin((2 * Math.PI * f * i) / rate) * Math.exp(-i / rate / (decay / Math.sqrt(k)));
    }
  }
}

/**
 * Something brittle or leafy giving way: many tiny cracks, scattered, each its own pitch.
 * @param {Float32Array} b @param {number} rate @param {Rng} rng
 * @param {{ at: number, over: number, count: number, low: number, high: number, gain: number, rise?: boolean, q?: number }} o
 */
function cracks(b, rate, rng, { at, over, count, low, high, gain, rise = false, q = 2.2 }) {
  const air = noise(rng);
  const f = new Filter();
  for (let n = 0; n < count; n++) {
    // Thick at the start and thinning, or thickening towards the end, as something tears.
    const u = rise ? Math.sqrt(rng.next()) : rng.next() ** 1.7;
    const from = Math.round((at + u * over) * rate);
    f.set(low * (high / low) ** rng.next(), q, rate);
    const tau = rng.range(0.0006, 0.0028);
    const g = gain * rng.next() ** 1.5 * (rise ? 0.35 + 0.65 * u : 1 - 0.6 * u);
    for (let i = 0; from + i < b.length && i < tau * rate * 6; i++) {
      f.run(air());
      b[from + i] += g * 3 * f.band * Math.exp(-i / rate / tau);
    }
  }
}

/**
 * Something soft and wet giving way under teeth: a dull rush that closes down as it goes, catching and slipping as
 * fibres part. No note anywhere in it: a note that moves is heard as a bubble (the first try had them, and sounded
 * of a pot on the boil).
 * @param {Float32Array} b @param {number} rate @param {Rng} rng
 * @param {{ at: number, over: number, from: number, to: number, gain: number }} o `from`, `to` Hz of its ceiling
 */
function flesh(b, rate, rng, { at, over, from, to, gain }) {
  const air = noise(rng);
  const ceiling = new Filter();
  const floor = new Filter().set(220, 0.7, rate);
  const start = Math.round(at * rate);
  const length = Math.round(over * rate);
  let aim = 0;
  let hold = 0;
  let next = 0;
  for (let i = 0; i < length && start + i < b.length; i++) {
    const u = i / length;
    if (i % 64 === 0) ceiling.set(from * (to / from) ** u, 0.7, rate);
    // Catches a few thousandths of a second long: quicker than any gurgle, slower than a hiss.
    if (i >= next) {
      aim = 0.25 + rng.next() ** 2;
      next = i + Math.round(rate * rng.range(0.0015, 0.005));
    }
    hold += (aim - hold) * 0.08;
    floor.run(ceiling.run(air()));
    b[start + i] += gain * 1.7 * floor.high * hold * Math.min(1, u / 0.05) * (1 - u) ** 2;
  }
}

/**
 * Air pushed aside, or a hide or bush brushed: a hiss that swells and passes.
 * @param {Float32Array} b @param {number} rate @param {Rng} rng
 * @param {{ at: number, over: number, from: number, to: number, gain: number }} o
 */
function swish(b, rate, rng, { at, over, from, to, gain }) {
  const air = noise(rng);
  const f = new Filter();
  const start = Math.round(at * rate);
  const length = Math.round(over * rate);
  for (let i = 0; i < length && start + i < b.length; i++) {
    const u = i / length;
    if (i % 64 === 0) f.set(from * (to / from) ** u, 1.4, rate);
    f.run(air());
    b[start + i] += gain * 2 * f.band * Math.sin(Math.PI * u) ** 2;
  }
}

/** Teeth meeting in something: the clack, the crunch of going in and the jolt. @param {number} rate @param {Rng} rng */
export function renderBite(rate, rng) {
  const b = blank(0.26, rate);
  weight(b, rate, rng, { hz: rng.range(105, 135), decay: 0.035, gain: 0.85, soft: 700 });
  knock(b, rate, rng, { at: 0.002, hz: rng.range(1500, 2100), decay: 0.005, gain: 0.35 });
  cracks(b, rate, rng, { at: 0.004, over: 0.07, count: 40, low: 900, high: 4200, gain: 0.6 });
  flesh(b, rate, rng, { at: 0.006, over: 0.15, from: 3600, to: 700, gain: 0.9 });
  return finish(b, rate, 0.9);
}

/** One mouthful of leaves: a stalk tearing, then the jaw closing on it twice. @param {number} rate @param {Rng} rng */
export function renderGraze(rate, rng) {
  const b = blank(0.5, rate);
  const k = rng.range(0.85, 1.15);
  cracks(b, rate, rng, { at: 0, over: 0.12, count: 55, low: 1400 * k, high: 6500, gain: 0.42, rise: true });
  swish(b, rate, rng, { at: 0.01, over: 0.13, from: 2400, to: 4200, gain: 0.08 });
  for (const [at, g] of [[0.19, 1], [0.35, 0.7]]) {
    weight(b, rate, rng, { at, hz: 130 * k, decay: 0.022, gain: 0.3 * g, soft: 600 });
    cracks(b, rate, rng, { at, over: 0.085, count: 34, low: 700, high: 3400, gain: 0.55 * g });
  }
  return finish(b, rate, 0.8);
}

/** One mouthful of meat: two dull, wet closings of the jaw, with the odd catch of gristle. @param {number} rate @param {Rng} rng */
export function renderChewMeat(rate, rng) {
  const b = blank(0.48, rate);
  for (const [at, g] of [[0.02, 1], [0.26, 0.75]]) {
    weight(b, rate, rng, { at, hz: rng.range(100, 130), decay: 0.025, gain: 0.55 * g, soft: 500 });
    flesh(b, rate, rng, { at, over: 0.13, from: rng.range(2400, 3000), to: 500, gain: 0.85 * g });
    cracks(b, rate, rng, { at: at + 0.008, over: 0.06, count: 14, low: 800, high: 2600, gain: 0.45 * g });
  }
  return finish(b, rate, 0.8);
}

/**
 * One footfall in grass: the weight, then the blades giving way.
 * @param {number} rate @param {number} heft 0 light .. 1 heavy @param {Rng} rng
 */
export function renderStep(rate, heft, rng) {
  const b = blank(0.1 + 0.14 * heft, rate);
  weight(b, rate, rng, { hz: (150 - 95 * heft) * rng.range(0.9, 1.1), decay: 0.012 + 0.035 * heft, gain: 0.35 + 0.65 * heft, soft: 650 - 350 * heft });
  cracks(b, rate, rng, { at: 0.004, over: 0.045 + 0.04 * heft, count: Math.round(16 + 14 * heft), low: 1600 - 600 * heft, high: 6000, gain: 0.3 - 0.1 * heft, q: 1.3 });
  return finish(b, rate, 0.7);
}

/**
 * A body going down: it lands, rolls onto itself and settles.
 * @param {number} rate @param {boolean} killed struck down, and not simply dropping @param {Rng} rng
 */
export function renderFall(rate, killed, rng) {
  const b = blank(0.85, rate);
  weight(b, rate, rng, { hz: 85, decay: 0.09, gain: killed ? 1 : 0.6, soft: 500 });
  weight(b, rate, rng, { at: rng.range(0.16, 0.22), hz: 70, decay: 0.07, gain: killed ? 0.6 : 0.4, soft: 350 });
  cracks(b, rate, rng, { at: 0.02, over: 0.45, count: 90, low: 900, high: 5000, gain: 0.2, q: 1.2 });
  swish(b, rate, rng, { at: 0.3, over: 0.45, from: 900, to: 350, gain: 0.1 });
  return finish(b, rate, 0.9);
}

/** An eggshell breaking open, piece by piece. @param {number} rate @param {Rng} rng */
export function renderHatch(rate, rng) {
  const b = blank(0.42, rate);
  let at = 0.004;
  for (let n = 0; n < 6; n++) {
    knock(b, rate, rng, { at, hz: rng.range(1900, 3600), decay: rng.range(0.003, 0.009), gain: rng.range(0.25, 0.7) });
    cracks(b, rate, rng, { at, over: 0.02, count: 7, low: 2500, high: 8000, gain: 0.45 });
    at += rng.range(0.025, 0.09);
  }
  return finish(b, rate, 0.8);
}

/**
 * A grab: the swish of it, and if it takes hold, the slap and the clutch.
 * @param {number} rate @param {boolean} held @param {Rng} rng
 */
export function renderGrab(rate, held, rng) {
  const b = blank(held ? 0.3 : 0.26, rate);
  swish(b, rate, rng, { at: 0, over: held ? 0.09 : 0.22, from: 600, to: held ? 1600 : 2600, gain: held ? 0.2 : 0.5 });
  if (held) {
    weight(b, rate, rng, { at: 0.075, hz: 150, decay: 0.028, gain: 0.8, soft: 1400 });
    cracks(b, rate, rng, { at: 0.08, over: 0.14, count: 24, low: 500, high: 2600, gain: 0.3, q: 1.4 });
  }
  return finish(b, rate, held ? 0.85 : 0.5);
}

/** A heart, twice. @param {number} rate @param {Rng} rng */
export function renderHeartbeat(rate, rng) {
  const b = blank(0.48, rate);
  weight(b, rate, rng, { hz: 68, decay: 0.05, gain: 1, soft: 160 });
  const second = blank(0.3, rate);
  weight(second, rate, rng, { hz: 84, decay: 0.038, gain: 0.7, soft: 190 });
  lay(b, second, 0.17, rate);
  return finish(b, rate, 0.9);
}
