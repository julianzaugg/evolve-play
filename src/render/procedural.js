// @ts-check
// Small helpers shared by the procedural renderers: colour strings and stable per-organism randomness.

/**
 * @param {number} h degrees
 * @param {number} s 0..1
 * @param {number} l 0..1
 * @param {number} [a] 0..1
 */
export function hsl(h, s, l, a = 1) {
  const L = Math.max(0, Math.min(1, l));
  const S = Math.max(0, Math.min(1, s));
  return `hsl(${h.toFixed(1)} ${(S * 100).toFixed(1)}% ${(L * 100).toFixed(1)}% / ${a.toFixed(3)})`;
}

/**
 * Cheap deterministic hash to [0, 1) for per-organism decoration.
 * @param {number} seed
 * @param {number} i
 */
export function hash01(seed, i) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
