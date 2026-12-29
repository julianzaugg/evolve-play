// @ts-check
// Seeded, splittable pseudo-random number generator.
// All simulation randomness must come from here so a seed reproduces a world and its history.

/**
 * Hash a string to four 32-bit words (cyrb128).
 * @param {string} str
 * @returns {[number, number, number, number]}
 */
export function hashString128(str) {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/**
 * sfc32 generator with a stable string key.
 * `fork(name)` derives an independent stream from the key, so sub-streams do not depend on how much
 * the parent has been consumed, and adding a new consumer never shifts existing streams.
 */
export class Rng {
  /** @param {string | number} seed */
  constructor(seed) {
    /** @readonly */
    this.key = String(seed);
    const [a, b, c, d] = hashString128(this.key);
    this.a = a;
    this.b = b;
    this.c = c;
    this.d = d;
    for (let i = 0; i < 12; i++) this.nextUint32();
  }

  /** @returns {number} uniform 32-bit unsigned integer */
  nextUint32() {
    let { a, b, c, d } = this;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    this.a = a;
    this.b = b;
    this.c = c;
    this.d = d;
    return t >>> 0;
  }

  /** @returns {number} uniform float in [0, 1) */
  next() {
    return this.nextUint32() / 4294967296;
  }

  /**
   * @param {number} min
   * @param {number} max
   * @returns {number} uniform float in [min, max)
   */
  range(min, max) {
    return min + (max - min) * this.next();
  }

  /**
   * @param {number} min inclusive
   * @param {number} max exclusive
   * @returns {number} uniform integer in [min, max)
   */
  int(min, max) {
    return min + Math.floor((max - min) * this.next());
  }

  /** @param {number} p @returns {boolean} true with probability p */
  chance(p) {
    return this.next() < p;
  }

  /** @returns {number} standard normal sample (Box-Muller) */
  normal() {
    let u = 0;
    while (u === 0) u = this.next();
    const v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /**
   * @template T
   * @param {readonly T[]} items
   * @returns {T}
   */
  pick(items) {
    if (items.length === 0) throw new Error("pick from empty array");
    return items[this.int(0, items.length)];
  }

  /**
   * Derive an independent named sub-stream.
   * @param {string | number} name
   * @returns {Rng}
   */
  fork(name) {
    return new Rng(`${this.key}/${name}`);
  }

  /** @returns {[number, number, number, number]} */
  getState() {
    return [this.a, this.b, this.c, this.d];
  }

  /** @param {readonly [number, number, number, number]} state */
  setState(state) {
    [this.a, this.b, this.c, this.d] = state;
  }
}
