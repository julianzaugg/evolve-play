// @ts-check
// The small parts that sounds computed sample by sample are built from: noise, filters, courses of a value
// over a sound, and the tidying of a finished buffer. Pure: no Web Audio, so it runs and is tested anywhere.

/** @typedef {import("../../core/rng.js").Rng} Rng */
/** @typedef {readonly (readonly [number, number])[]} Course a value's way over a sound: [share of the length, value] */

/**
 * A fast stream of white noise in [-1, 1), seeded from `rng`.
 * @param {Rng} rng
 */
export function noise(rng) {
  let s = rng.nextUint32() || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 2147483648 - 1;
  };
}

/**
 * The value of a course at `u`, straight between its points and held beyond them.
 * @param {Course} points
 * @param {number} u 0..1
 */
export function course(points, u) {
  if (u <= points[0][0]) return points[0][1];
  for (let k = 1; k < points.length; k++) {
    const [b, y] = points[k];
    if (u > b) continue;
    const [a, x] = points[k - 1];
    return x + ((y - x) * (u - a)) / Math.max(1e-6, b - a);
  }
  return points[points.length - 1][1];
}

/** A state-variable filter that stays stable while it is swept: `low`, `band` (unity at its peak) and `high`. */
export class Filter {
  constructor() {
    this.k = 1;
    this.a1 = 0;
    this.a2 = 0;
    this.a3 = 0;
    this.s1 = 0;
    this.s2 = 0;
    this.low = 0;
    this.band = 0;
    this.high = 0;
  }

  /** @param {number} hz @param {number} q @param {number} rate */
  set(hz, q, rate) {
    const g = Math.tan((Math.PI * Math.max(10, Math.min(hz, rate * 0.45))) / rate);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    return this;
  }

  /** @param {number} x */
  run(x) {
    const v3 = x - this.s2;
    const v1 = this.a1 * this.s1 + this.a2 * v3;
    const v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    this.low = v2;
    this.band = v1 * this.k;
    this.high = x - this.k * v1 - v2;
    return v2;
  }
}

/** One resonance of a throat (Klatt's): unity at 0 Hz, so a row of them in series makes a vowel. */
export class Resonator {
  constructor() {
    this.a = 1;
    this.b = 0;
    this.c = 0;
    this.y1 = 0;
    this.y2 = 0;
  }

  /** @param {number} hz @param {number} width Hz @param {number} rate */
  set(hz, width, rate) {
    const r = Math.exp((-Math.PI * width) / rate);
    this.c = -r * r;
    this.b = 2 * r * Math.cos((2 * Math.PI * hz) / rate);
    this.a = 1 - this.b - this.c;
  }

  /** @param {number} x */
  run(x) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** @param {Float32Array} b */
export function peakOf(b) {
  let p = 0;
  for (let i = 0; i < b.length; i++) p = Math.max(p, Math.abs(b[i]));
  return p;
}

/** @param {Float32Array} b */
export function rmsOf(b) {
  let s = 0;
  for (let i = 0; i < b.length; i++) s += b[i] * b[i];
  return Math.sqrt(s / Math.max(1, b.length));
}

/**
 * Take the standing offset out, bring the sound to a level and ease both ends, so it never clicks.
 * @param {Float32Array} b changed in place
 * @param {number} rate
 * @param {number} peak the loudest sample of the result
 */
export function finish(b, rate, peak) {
  const keep = 1 - (2 * Math.PI * 25) / rate;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < b.length; i++) {
    const x = b[i];
    y1 = x - x1 + keep * y1;
    x1 = x;
    b[i] = y1;
  }
  const scale = peak / Math.max(1e-6, peakOf(b));
  const head = Math.max(2, Math.round(rate * 0.001));
  const tail = Math.max(2, Math.round(rate * 0.008));
  for (let i = 0; i < b.length; i++) b[i] *= scale * Math.min(1, i / head, (b.length - 1 - i) / tail);
  return b;
}

/**
 * Lay one sound over another, `at` seconds in; what runs past the end is left out.
 * @param {Float32Array} into
 * @param {Float32Array} what
 * @param {number} at
 * @param {number} rate
 * @param {number} [gain]
 */
export function lay(into, what, at, rate, gain = 1) {
  const from = Math.max(0, Math.round(at * rate));
  for (let i = 0; i < what.length && from + i < into.length; i++) into[from + i] += what[i] * gain;
}
