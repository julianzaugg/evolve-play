// @ts-check
// The open air, as two loops that never quite line up: wind that swells and eases, and leaves that stir
// hardest when it gusts. Each is made a little long and its end folded into its start, so it goes round
// without a seam, and each ear has its own, so it lies all about.

import { Filter, finish, noise } from "./dsp.js";

/** @typedef {import("../../core/rng.js").Rng} Rng */

/** Seconds of overlap folding a loop's end into its start. */
const FOLD = 1.5;

/** How hard it blows at `u` of a loop, 0..1: whole turns only, so it closes on itself. @param {number} u @param {number} phase */
const gust = (u, phase) => 0.5 + 0.27 * Math.sin(2 * Math.PI * (u + phase)) + 0.23 * Math.sin(2 * Math.PI * (3 * u + phase * 2.3));

/**
 * Fold what runs past `length` back over the start, keeping the loudness even.
 * @param {Float32Array} b @param {number} length samples
 */
function folded(b, length) {
  const out = b.slice(0, length);
  const over = b.length - length;
  for (let i = 0; i < over; i++) {
    const a = (i / over) * (Math.PI / 2);
    out[i] = b[i] * Math.sin(a) + b[length + i] * Math.cos(a);
  }
  return out;
}

/**
 * @param {number} rate @param {number} seconds @param {Rng} rng
 * @returns {[Float32Array, Float32Array]} left and right
 */
export function renderWind(rate, seconds, rng) {
  const length = Math.round(seconds * rate);
  return /** @type {[Float32Array, Float32Array]} */ ([0, 1].map((side) => {
    const air = noise(rng);
    const body = new Filter();
    const sing = new Filter();
    const b = new Float32Array(length + Math.round(FOLD * rate));
    let brown = 0;
    let g = 0;
    for (let i = 0; i < b.length; i++) {
      if (i % 128 === 0) {
        g = gust((i % length) / length, side * 0.07);
        body.set(180 + 520 * g * g, 0.6, rate);
        sing.set(520 + 380 * g, 5, rate);
      }
      const white = air();
      brown = brown * 0.985 + white * 0.17;
      body.run(brown);
      sing.run(white);
      b[i] = body.low * (0.35 + 0.65 * g) + sing.band * 0.05 * g * g;
    }
    // Tidied before the fold: its fades fall where the fold gives them no weight, so none is left in the loop.
    return folded(finish(b, rate, 0.8), length);
  }));
}

/**
 * @param {number} rate @param {number} seconds @param {Rng} rng
 * @returns {[Float32Array, Float32Array]}
 */
export function renderLeaves(rate, seconds, rng) {
  const length = Math.round(seconds * rate);
  return /** @type {[Float32Array, Float32Array]} */ ([0, 1].map((side) => {
    const air = noise(rng);
    const f = new Filter();
    const b = new Float32Array(length + Math.round(FOLD * rate));
    const count = Math.round(seconds * 210);
    for (let n = 0; n < count; n++) {
      const from = rng.int(0, b.length);
      const g = gust((from % length) / length, side * 0.07);
      // Few leaves stir in a lull.
      if (rng.next() > g * g) continue;
      f.set(rng.range(2600, 7200), rng.range(1, 2.4), rate);
      const tau = rng.range(0.002, 0.012);
      const loud = rng.next() ** 2.5 * g;
      for (let i = 0; from + i < b.length && i < tau * rate * 5; i++) {
        const t = i / rate;
        f.run(air());
        b[from + i] += loud * f.band * Math.exp(-t / tau) * Math.min(1, t / 0.0015);
      }
    }
    return folded(finish(b, rate, 0.7), length);
  }));
}
