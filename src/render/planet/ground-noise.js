// @ts-check
// The grain the ground's textures are cut from: one small block of noise that repeats without a seam in every
// direction, computed once and looked up by the terrain shader at several scales. Mipmaps average it, so each
// scale melts into its mean as it shrinks below a pixel and nothing sparkles. Pure data, the same every run.

import { Rng } from "../../core/rng.js";

/** Texels along each side of the block. */
export const GRAIN_SIZE = 64;

/** Cells of the pebble pattern (B) and of the crack pattern (A) along each side. */
export const PEBBLE_CELLS = 8;
export const CRACK_CELLS = 5;

/**
 * Value noise that repeats every `period` lattice steps, smoothly interpolated.
 * @param {Rng} rng
 * @param {number} period
 * @returns {(x: number, y: number, z: number) => number} 0..1, with x, y, z in lattice steps
 */
function valueNoise(rng, period) {
  const lattice = new Float32Array(period ** 3);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next();
  const at = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    lattice[(((z % period) + period) % period) * period * period + (((y % period) + period) % period) * period + (((x % period) + period) % period)];
  return (x, y, z) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const k = Math.floor(z);
    const fx = x - i;
    const fy = y - j;
    const fz = z - k;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const w = fz * fz * (3 - 2 * fz);
    const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;
    return lerp(
      lerp(lerp(at(i, j, k), at(i + 1, j, k), u), lerp(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
      lerp(lerp(at(i, j, k + 1), at(i + 1, j, k + 1), u), lerp(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v),
      w,
    );
  };
}

/**
 * One point in each cell of a repeating grid, and the distances from a place to the nearest two.
 * @param {Rng} rng
 * @param {number} cells
 * @returns {(x: number, y: number, z: number, out: number[]) => number[]} x, y, z in cells; out = [F1, F2]
 */
function cellNoise(rng, cells) {
  const points = new Float32Array(cells ** 3 * 3);
  for (let i = 0; i < points.length; i++) points[i] = 0.1 + rng.next() * 0.8;
  const wrap = (/** @type {number} */ a) => (a < 0 ? a + cells : a >= cells ? a - cells : a);
  return (x, y, z, out) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const k = Math.floor(z);
    let first = 9;
    let second = 9;
    for (let c = -1; c <= 1; c++) {
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const o = ((wrap((k + c) % cells) * cells + wrap((j + b) % cells)) * cells + wrap((i + a) % cells)) * 3;
          const d = (i + a + points[o] - x) ** 2 + (j + b + points[o + 1] - y) ** 2 + (k + c + points[o + 2] - z) ** 2;
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      }
    }
    out[0] = Math.sqrt(first);
    out[1] = Math.sqrt(second);
    return out;
  };
}

/**
 * The block, RGBA: R and G two unrelated mottlings (mean about a half), B the distance to the nearest of
 * scattered points (pebbles, tufts, little craters), A thin lines between uneven cells (cracks).
 * @param {number} [size]
 * @returns {Uint8Array}
 */
export function grainData(size = GRAIN_SIZE) {
  const rng = new Rng("evolve-ground-grain");
  /** @param {string} name */
  const mottle = (name) => {
    const stream = rng.fork(name);
    const octaves = [4, 8, 16].map((period) => ({ period, noise: valueNoise(stream, period) }));
    return (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ w) => {
      let sum = 0;
      let amp = 1;
      for (const o of octaves) {
        sum += amp * (o.noise(u * o.period, v * o.period, w * o.period) - 0.5);
        amp *= 0.55;
      }
      return 0.5 + sum * 1.4;
    };
  };
  const red = mottle("red");
  const green = mottle("green");
  const pebbles = cellNoise(rng.fork("pebbles"), PEBBLE_CELLS);
  const cracks = cellNoise(rng.fork("cracks"), CRACK_CELLS);
  const warp = valueNoise(rng.fork("warp"), 10);
  const out = new Uint8Array(size ** 3 * 4);
  const d = [0, 0];
  const byte = (/** @type {number} */ v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  let o = 0;
  for (let k = 0; k < size; k++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const u = (i + 0.5) / size;
        const v = (j + 0.5) / size;
        const w = (k + 0.5) / size;
        out[o++] = byte(red(u, v, w));
        out[o++] = byte(green(u, v, w));
        out[o++] = byte(pebbles(u * PEBBLE_CELLS, v * PEBBLE_CELLS, w * PEBBLE_CELLS, d)[0]);
        // Bent a little, so the cracks wander and do not run as straight edges.
        const bx = (warp(u * 10, v * 10, w * 10) - 0.5) * 0.45;
        const by = (warp(u * 10 + 3.3, v * 10 + 7.1, w * 10 + 1.9) - 0.5) * 0.45;
        const bz = (warp(u * 10 + 8.2, v * 10 + 2.4, w * 10 + 5.5) - 0.5) * 0.45;
        const [f1, f2] = cracks(u * CRACK_CELLS + bx, v * CRACK_CELLS + by, w * CRACK_CELLS + bz, d);
        out[o++] = byte(1 - (f2 - f1) / 0.16);
      }
    }
  }
  return out;
}
