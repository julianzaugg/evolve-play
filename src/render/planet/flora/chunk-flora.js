// @ts-check
// The plants a terrain chunk carries: every one that stands in its square of ground, set on the ground as
// the chunk draws it, so none floats or sinks however coarse the chunk is. Near chunks carry every layer,
// further ones trees alone, and the furthest carry clumps, each standing for a grove. Pure, so it runs in
// the chunk workers.

import { cellRandom, emptyPlant, sphereToCube } from "../../../core/flora.js";
import { ROCK_SHAPES } from "../../../core/rocks.js";
import { cubeToSphere, nodeArc } from "../../../core/planet.js";
import { REACH, emptyWater } from "../../../core/waters.js";
import { plantPalette } from "./plant-colour.js";

/** @typedef {import("../../../core/flora.js").Flora} Flora */

/**
 * Numbers per plant or rock: x y z of its foot, the ground's height there, size, turn, its height and spread in
 * one number (see `packReach`), a random number, and the ground's rise in the next coarser chunk and that
 * chunk's width (see `ChunkData.morph`).
 */
export const PLANT_FLOATS = 10;
/** Numbers per clump: x y z, the ground's height, radius, height, a random number, red green blue, then
 * the rise and width as a plant's. */
export const CLUMP_FLOATS = 12;

/** Widest chunk, in world units along its edge, that carries each layer (trees, shrubs, low plants). */
const CARRIES = [300, 80, 40];
/** Widest chunk that carries rocks, and that carries only the big ones, and how big those are. */
const ROCKS_IN = 40;
const BOULDERS_IN = 170;
const BOULDER = 0.9;
/** Rocks are drawn as kinds after the last species: each shape bare, then each mossy. */
export const ROCK_KINDS = ROCK_SHAPES * 2;

/**
 * Height and spread packed into one number: eighths of a unit of height, and spread as the fraction of 32.
 * @param {number} height
 * @param {number} spread
 */
export const packReach = (height, spread) => Math.round(height * 8) + Math.min(0.99, spread / 32);
/**
 * That a plant is falling, in place of its chunk's width: how far over, 0 upright to 1 flat, and which way.
 * @param {number} over @param {number} way radians, from east towards south
 */
export const packLean = (over, way) => -(Math.round((((way / (Math.PI * 2)) % 1) + 1) * 64) % 64) - Math.max(0.001, Math.min(0.98, over * 0.98));
/** How far a plant or rock reaches from its foot. @param {Float32Array} plants @param {number} at where its numbers start */
export const plantSpread = (plants, at) => (plants[at + 6] % 1) * 32;
/** The same of a clump. @param {Float32Array} clumps @param {number} at */
export const clumpSpread = (clumps, at) => clumps[at + 4];

/** Clumps' widths, in world units, and the chunks that carry each: from one edge length up to another. */
export const CLUMPS = Object.freeze([
  { size: 32, from: 100, to: 600 },
  { size: 64, from: 450, to: Infinity },
]);

/**
 * @typedef {object} ChunkFlora
 * @property {Float32Array} plants PLANT_FLOATS each, sorted by species
 * @property {Uint16Array} runs three a kind: the species' index (or past the last, a rock's kind), its first plant and how many
 * @property {Float32Array[]} clumps CLUMP_FLOATS each, a list per size in CLUMPS
 */

/** @type {WeakMap<Flora, Float32Array>} each species' leaf colour, linear */
const leafColours = new WeakMap();
/** Nothing stands on ground burnt more than this. */
const BURNT = 0.3;

/** @param {Flora} flora */
function coloursOf(flora) {
  const known = leafColours.get(flora);
  if (known) return known;
  const made = new Float32Array(flora.species.length * 3);
  for (const s of flora.species) {
    const { leaf, deep } = plantPalette(s.genome, flora.surface.params.look, s.lineage);
    for (let k = 0; k < 3; k++) made[s.id * 3 + k] = Math.pow((leaf[k] * 0.8 + deep[k] * 0.2) / 255, 2.2);
  }
  leafColours.set(flora, made);
  return made;
}

/**
 * @param {Flora} flora
 * @param {import("../../../core/rocks.js").Rocks} rocks
 * @param {number} face
 * @param {number} level
 * @param {number} i
 * @param {number} j
 * @param {(u: number, v: number) => number} groundAt the chunk's own drawn ground, height above sea level at
 *   a place across it (0..1 each way)
 * @param {(u: number, v: number) => number} riseAt how much higher the next coarser chunk's ground is there
 * @returns {ChunkFlora | null} null where nothing grows
 */
export function chunkFlora(flora, rocks, face, level, i, j, groundAt, riseAt) {
  const p = flora.surface.params;
  const arc = nodeArc(p, level);
  const n = 2 ** level;
  const cube = [0, 0, 0];
  /** @type {number[]} */
  const found = [];
  const plant = emptyPlant();
  const { surface } = flora;
  const visit = (/** @type {import("../../../core/flora.js").Plant} */ q) => {
    if (surface.burnAt(q.x, q.y, q.z) > BURNT) return;
    sphereToCube(q.x, q.y, q.z, cube);
    const u = ((cube[1] + 1) / 2) * n - i;
    const v = ((cube[2] + 1) / 2) * n - j;
    const h = groundAt(u, v);
    const r = p.radius + h;
    const hash = ((q.id * 0.6180339887) % 1 + 1) % 1;
    found.push(q.species, q.x * r, q.y * r, q.z * r, h, q.size, q.turn, packReach(q.height, q.spread), hash, riseAt(u, v), arc * 2);
  };
  const kinds = flora.species.length + ROCK_KINDS;
  for (const s of /** @type {const} */ ([0, 1, 2])) if (arc <= CARRIES[s]) flora.inNode(s, face, level, i, j, visit, plant);

  if (arc <= BOULDERS_IN) {
    rocks.inNode(face, level, i, j, (q) => {
      if ((arc > ROCKS_IN && q.size < BOULDER) || surface.burnAt(q.x, q.y, q.z) > BURNT) return;
      sphereToCube(q.x, q.y, q.z, cube);
      const u = ((cube[1] + 1) / 2) * n - i;
      const v = ((cube[2] + 1) / 2) * n - j;
      const h = groundAt(u, v);
      const r = p.radius + h;
      found.push(flora.species.length + q.shape + (q.mossy ? ROCK_SHAPES : 0), q.x * r, q.y * r, q.z * r, h, q.size, q.turn, packReach(q.size, q.size), ((q.id * 0.6180339887) % 1 + 1) % 1, riseAt(u, v), arc * 2);
    });
  }

  const S = PLANT_FLOATS + 1;
  const total = found.length / S;
  const counts = new Uint32Array(kinds + 1);
  for (let k = 0; k < total; k++) counts[found[k * S] + 1]++;
  for (let k = 0; k < kinds; k++) counts[k + 1] += counts[k];
  /** @type {number[]} */
  const runs = [];
  for (let k = 0; k < kinds; k++) if (counts[k + 1] > counts[k]) runs.push(k, counts[k], counts[k + 1] - counts[k]);
  const plants = new Float32Array(total * PLANT_FLOATS);
  const at = counts.slice();
  for (let k = 0; k < total; k++) {
    const o = at[found[k * S]]++ * PLANT_FLOATS;
    for (let c = 0; c < PLANT_FLOATS; c++) plants[o + c] = found[k * S + 1 + c];
  }
  const clumps = CLUMPS.map((c) => (flora.species.length && arc >= c.from && arc <= c.to ? clumpsIn(flora, face, level, i, j, c.size, groundAt, riseAt) : new Float32Array(0)));
  if (!total && clumps.every((c) => !c.length)) return null;
  return { plants, runs: Uint16Array.from(runs), clumps };
}

const roll = new Float64Array(5);
const water = emptyWater();

/**
 * Groves seen from high up, one to a square of ground that trees cover.
 * @param {Flora} flora
 * @param {number} face
 * @param {number} level
 * @param {number} i
 * @param {number} j
 * @param {number} size
 * @param {(u: number, v: number) => number} groundAt
 * @param {(u: number, v: number) => number} riseAt
 */
function clumpsIn(flora, face, level, i, j, size, groundAt, riseAt) {
  const { surface, species } = flora;
  const p = surface.params;
  const colours = coloursOf(flora);
  const cells = Math.max(level, Math.round(Math.log2(((Math.PI / 2) * p.radius) / size)));
  const n = 2 ** (cells - level);
  const all = 2 ** cells;
  const d = [0, 0, 0];
  /** @type {number[]} */
  const out = [];
  for (let b = 0; b < n; b++) {
    for (let a = 0; a < n; a++) {
      const ci = i * n + a;
      const cj = j * n + b;
      cellRandom(face, ci, cj, size * 977, roll);
      const fu = ci + 0.06 + 0.88 * roll[0];
      const fv = cj + 0.06 + 0.88 * roll[1];
      cubeToSphere(face, (fu / all) * 2 - 1, (fv / all) * 2 - 1, d);
      const { cover, mix } = flora.communityAt(d);
      // Where the trees themselves stand in groves, so the ground between is as open from high up as on foot.
      if (flora.groveAt(d, cover[0]) < 0.3 + 0.4 * roll[2]) continue;
      if (p.ocean && surface.elevation(d[0], d[1], d[2], 7) < 0.012) continue;
      if (surface.burnAt(d[0], d[1], d[2]) > BURNT * 0.5) continue;
      surface.waterNear(d[0], d[1], d[2], water);
      const radius = size * (0.38 + 0.24 * cover[0]) * (0.7 + 0.6 * roll[3]);
      if (water.edge < Math.min(REACH - 1, radius * 0.7)) continue;
      let tall = 0;
      let r = 0;
      let g = 0;
      let bl = 0;
      for (const s of mix[0]) {
        tall += s.share * species[s.species].traits.height;
        r += s.share * colours[s.species * 3];
        g += s.share * colours[s.species * 3 + 1];
        bl += s.share * colours[s.species * 3 + 2];
      }
      const h = groundAt(fu / n - i, fv / n - j);
      const at = p.radius + h;
      out.push(d[0] * at, d[1] * at, d[2] * at, h, radius, tall, roll[4], r, g, bl, riseAt(fu / n - i, fv / n - j), nodeArc(p, level) * 2);
    }
  }
  return Float32Array.from(out);
}

/** Buffers to transfer. @param {ChunkFlora | null} f @returns {ArrayBuffer[]} */
export const floraTransferables = (f) => /** @type {ArrayBuffer[]} */ (f ? [f.plants.buffer, f.runs.buffer, ...f.clumps.map((c) => c.buffer)] : []);
