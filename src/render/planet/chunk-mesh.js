// @ts-check
// Builds one terrain chunk of the spherical planet: a grid of CHUNK_QUADS x CHUNK_QUADS quads over one
// quadtree node of a cube face, displaced by the world's elevation, with normals from a one-sample border
// (so neighbouring chunks shade alike), map colours, skirts that hide cracks between levels of detail, and
// a water sheet where the chunk holds sea, river or lake, each part at its own water's level. Each vertex also carries
// its height, so the shader can draw relief taller from orbit without rebuilding the chunk. Pure (no DOM, no three.js), so it runs in
// workers and in tests. Positions are relative to the chunk's centre to keep float32 precise up close.

import { emptySample, octavesFor } from "../../core/world.js";
import { cubeToSphere, nodeArc, nodeRange } from "../../core/planet.js";
import { emptyWater, REACH } from "../../core/waters.js";
import { chunkFlora, floraTransferables } from "./flora/chunk-flora.js";
import { paintFor } from "./ground-paint.js";
import { litterColour, planetColour, washColour } from "./planet-colour.js";

/** @typedef {import("../../core/planet.js").PlanetParams} PlanetParams */

/** Quads along a chunk's edge. */
export const CHUNK_QUADS = 32;

/**
 * @typedef {object} ChunkData
 * @property {number} face
 * @property {number} level
 * @property {number} i
 * @property {number} j
 * @property {[number, number, number]} centre world position the local positions are relative to
 * @property {number} bound radius of a sphere about the centre holding every vertex
 * @property {number} reach radius of a sphere about the centre holding every vertex of the ground and the water
 * @property {number} swell furthest the ground eases up or down towards the coarser chunk's shape
 * @property {number} tall furthest any of its ground or water is above or below sea level
 * @property {number} minHeight lowest terrain height in the chunk, world units above sea level
 * @property {number} maxHeight highest terrain height in the chunk
 * @property {Float32Array} position terrain vertices, grid then skirt, local to the centre
 * @property {Float32Array} normal
 * @property {Float32Array} height each terrain vertex's height above sea level, for zoomed relief
 * @property {Float32Array} morph two a terrain vertex: how much higher the ground stands there in the chunk one
 *   level coarser, and that chunk's width. The shader eases from the one shape to the other with distance, so
 *   ground and plants never jump as chunks are swapped
 * @property {Float32Array} farShade four a terrain vertex: that coarser chunk's normal there, and its cavity
 * @property {Float32Array} cavity how far each vertex lies below its neighbours, over the spacing (positive
 *   in hollows and creases), for the shader's crevice darkening
 * @property {Uint8Array} colour sRGB 0..255
 * @property {Uint8Array} matter eight a terrain vertex, what its ground is made of, 0..255 (see `Material`)
 * @property {Float32Array | null} waterPosition grid of the water's surface (no skirt), local to the centre,
 *   under the ground where there is none; null if the chunk is dry
 * @property {Float32Array | null} waterDepth depth of water over the terrain at each water vertex
 * @property {Float32Array | null} waterLevel height of the surface above sea level there
 * @property {Float32Array | null} waterEdge two a water vertex: distance to a river's or lake's edge there, negative
 *   over it, and far below 0 over the sea (the sheet runs on level past the edge, for the shader to end it there);
 *   and how steeply a river's surface falls there, or the sea's bed: rise over run
 * @property {Float32Array | null} waterRun which way a river runs there, and in the fourth number 1 for
 *   river or lake, 0 for sea; null in a chunk of sea alone
 * @property {Uint16Array | null} waterIndex triangles of the parts of the sheet that hold water
 * @property {boolean} sea whether any of it is sea; a sheet of river or lake alone shows only from near by
 * @property {import("./flora/chunk-flora.js").ChunkFlora | null} flora the plants that stand on it
 */

/** Burnt ground, sRGB. */
const CINDER = [52, 44, 41];

/** Rivers and lakes get a water sheet of their own in chunks with quads this fine, in world units. */
const INLAND_QUAD = 4.5;

/**
 * Vertex count of a chunk's terrain: the grid plus one skirt vertex per edge vertex.
 * @param {number} n quads along an edge
 */
export const chunkVertexCount = (n) => (n + 1) * (n + 1) + 4 * n;

/**
 * Grid vertex indices round the edge, in order.
 * @param {number} n
 */
function perimeter(n) {
  const W = n + 1;
  /** @type {number[]} */
  const out = [];
  for (let a = 0; a < n; a++) out.push(a);
  for (let b = 0; b < n; b++) out.push(b * W + n);
  for (let a = n; a > 0; a--) out.push(n * W + a);
  for (let b = n; b > 0; b--) out.push(b * W);
  return out;
}

/**
 * Triangle indices shared by every chunk. The grid winds counter-clockwise seen from outside; skirts are
 * emitted with both windings so they hide cracks whichever side they are seen from.
 * @param {number} n
 * @param {boolean} skirts
 */
export function chunkIndices(n, skirts) {
  const W = n + 1;
  /** @type {number[]} */
  const idx = [];
  for (let b = 0; b < n; b++) {
    for (let a = 0; a < n; a++) {
      const k = b * W + a;
      // Alternate the diagonal so the grid has no directional grain.
      if ((a + b) & 1) idx.push(k, k + 1, k + W + 1, k, k + W + 1, k + W);
      else idx.push(k, k + 1, k + W, k + 1, k + W + 1, k + W);
    }
  }
  if (skirts) {
    const ring = perimeter(n);
    const base = W * W;
    for (let p = 0; p < ring.length; p++) {
      const q = (p + 1) % ring.length;
      const e0 = ring[p];
      const e1 = ring[q];
      const s0 = base + p;
      const s1 = base + q;
      idx.push(e0, s0, e1, e1, s0, s1, e0, e1, s0, e1, s1, s0);
    }
  }
  return new Uint16Array(idx);
}

/**
 * Height of a grid's triangles at a place across it, 0..1 each way.
 * @param {Float32Array} h
 * @param {number} stride samples a row
 * @param {number} first where the grid's own first sample is (past any border)
 * @param {number} n quads along an edge
 * @param {number} u
 * @param {number} v
 */
export function heightAcross(h, stride, first, n, u, v) {
  const x = Math.max(0, Math.min(n - 1e-6, u * n));
  const y = Math.max(0, Math.min(n - 1e-6, v * n));
  const a = Math.floor(x);
  const b = Math.floor(y);
  const fx = x - a;
  const fy = y - b;
  const k = first + b * stride + a;
  const h00 = h[k];
  const h10 = h[k + 1];
  const h01 = h[k + stride];
  const h11 = h[k + stride + 1];
  // The quads' diagonals alternate, as in `chunkIndices`.
  if ((a + b) & 1) return fx > fy ? h00 + (h10 - h00) * fx + (h11 - h10) * fy : h00 + (h11 - h01) * fx + (h01 - h00) * fy;
  return fx + fy < 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fy : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fy);
}

/**
 * The normal of a height field at one of its samples, from the samples either side.
 * @param {Float64Array} at world positions, x y z per sample
 * @param {number} k the sample
 * @param {number} row samples a row
 * @param {Float32Array} out
 * @param {number} o
 */
function slopeAt(at, k, row, out, o) {
  const [l, r, d, u] = [(k - 1) * 3, (k + 1) * 3, (k - row) * 3, (k + row) * 3];
  const ux = at[r] - at[l];
  const uy = at[r + 1] - at[l + 1];
  const uz = at[r + 2] - at[l + 2];
  const vx = at[u] - at[d];
  const vy = at[u + 1] - at[d + 1];
  const vz = at[u + 2] - at[d + 2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const inv = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
  out[o] = nx * inv;
  out[o + 1] = ny * inv;
  out[o + 2] = nz * inv;
}

/**
 * Build a chunk.
 * @param {import("../../core/planet.js").Surface} surface
 * @param {number} face
 * @param {number} level
 * @param {number} i
 * @param {number} j
 * @param {number} [n]
 * @param {{ flora: import("../../core/flora.js").Flora, rocks: import("../../core/rocks.js").Rocks } | null} [grown]
 *   the body's plants and rocks, to stand on the chunk
 * @returns {ChunkData}
 */
export function buildChunk(surface, face, level, i, j, n = CHUNK_QUADS, grown = null) {
  const { params: p } = surface;
  const { u0, v0, size } = nodeRange(level, i, j);
  const step = size / n;
  const S = n + 3; // grid plus a one-sample border
  const quad = nodeArc(p, level) / n;
  const octaves = octavesFor(quad);
  const dirs = new Float64Array(S * S * 3);
  const elev = new Float32Array(S * S);
  const heights = new Float32Array(S * S);
  const world3 = new Float64Array(S * S * 3);
  // The nearest river or lake to each sample: distance to its edge, its level and which way it runs.
  const edges = new Float32Array(S * S);
  const levels = new Float32Array(S * S);
  const runs = new Float32Array(S * S * 3);
  const near = emptyWater();
  const inland = quad <= INLAND_QUAD;
  let anySea = false;
  let anyInland = false;
  let minH = Infinity;
  let maxH = -Infinity;
  for (let b = 0; b < S; b++) {
    for (let a = 0; a < S; a++) {
      const k = b * S + a;
      cubeToSphere(face, u0 + (a - 1) * step, v0 + (b - 1) * step, dirs, k * 3);
      const dx = dirs[k * 3];
      const dy = dirs[k * 3 + 1];
      const dz = dirs[k * 3 + 2];
      const e = surface.elevation(dx, dy, dz, octaves);
      elev[k] = e;
      const h = surface.height(dx, dy, dz, e, quad, near);
      edges[k] = near.edge;
      levels[k] = near.level;
      runs[k * 3] = near.fx;
      runs[k * 3 + 1] = near.fy;
      runs[k * 3 + 2] = near.fz;
      heights[k] = h;
      const r = p.radius + h;
      world3[k * 3] = dx * r;
      world3[k * 3 + 1] = dy * r;
      world3[k * 3 + 2] = dz * r;
      const inner = a > 0 && b > 0 && a < S - 1 && b < S - 1;
      if (inner) {
        if (p.ocean && h < 0 && (e < 0 || near.edge < 0)) anySea = true;
        if (inland && near.edge < quad) anyInland = true;
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }
  }

  const mid = (n / 2 + 1) * S + (n / 2 + 1);
  /** @type {[number, number, number]} */
  const centre = [dirs[mid * 3] * p.radius, dirs[mid * 3 + 1] * p.radius, dirs[mid * 3 + 2] * p.radius];

  const W = n + 1;
  // The same ground as the next coarser chunk draws it, whose samples are every other one of these (and one
  // more all round, for its normals): its height, and its shading as [normal x y z, cavity].
  const half = n / 2;
  const C = half + 3;
  const coarse = new Float32Array(C * C);
  const coarseShade = new Float32Array((half + 1) * (half + 1) * 4);
  if (level > 0) {
    const far = emptyWater();
    const spot = new Float64Array(C * C * 3);
    const d = [0, 0, 0];
    for (let b = 0; b < C; b++) {
      for (let a = 0; a < C; a++) {
        const k = b * C + a;
        cubeToSphere(face, u0 + (a - 1) * step * 2, v0 + (b - 1) * step * 2, d);
        const h = surface.height(d[0], d[1], d[2], surface.elevation(d[0], d[1], d[2], octavesFor(quad * 2)), quad * 2, far);
        coarse[k] = h;
        for (let c = 0; c < 3; c++) spot[k * 3 + c] = d[c] * (p.radius + h);
      }
    }
    for (let b = 0; b <= half; b++) {
      for (let a = 0; a <= half; a++) {
        const k = (b + 1) * C + a + 1;
        const o = (b * (half + 1) + a) * 4;
        slopeAt(spot, k, C, coarseShade, o);
        coarseShade[o + 3] = ((coarse[k - 1] + coarse[k + 1] + coarse[k - C] + coarse[k + C]) / 4 - coarse[k]) / (quad * 2);
      }
    }
  }
  /** How much higher than this chunk's ground the coarser chunk's stands, at a place across it. */
  const riseAt = (/** @type {number} */ u, /** @type {number} */ v) => (level > 0 ? heightAcross(coarse, C, C + 1, half, u, v) - heightAcross(heights, S, S + 1, n, u, v) : 0);

  const vCount = chunkVertexCount(n);
  const position = new Float32Array(vCount * 3);
  const normal = new Float32Array(vCount * 3);
  const colour = new Uint8Array(vCount * 3);
  const matter = new Uint8Array(vCount * 8);
  const paint = paintFor(surface);
  const made = [0, 0, 0, 0, 0, 0, 0, 0];
  const height = new Float32Array(vCount);
  const cavity = new Float32Array(vCount);
  const morph = new Float32Array(vCount * 2);
  const farShade = new Float32Array(vCount * 4);
  const parent = nodeArc(p, level) * 2;
  const s = emptySample();
  const rgb = [0, 0, 0];
  const dir = [0, 0, 0];
  let bound = 0;
  for (let b = 0; b < W; b++) {
    for (let a = 0; a < W; a++) {
      const v = b * W + a;
      const k = (b + 1) * S + (a + 1);
      const px = world3[k * 3] - centre[0];
      const py = world3[k * 3 + 1] - centre[1];
      const pz = world3[k * 3 + 2] - centre[2];
      position[v * 3] = px;
      position[v * 3 + 1] = py;
      position[v * 3 + 2] = pz;
      height[v] = heights[k];
      morph[v * 2] = riseAt(a / n, b / n);
      morph[v * 2 + 1] = parent;
      cavity[v] = ((heights[k - 1] + heights[k + 1] + heights[k - S] + heights[k + S]) / 4 - heights[k]) / quad;
      bound = Math.max(bound, px * px + py * py + pz * pz);
      // Central differences across the border give normals that match the neighbouring chunk's.
      slopeAt(world3, k, S, normal, v * 3);
      // The coarser chunk's shading here, between its own samples.
      for (let c = 0; c < 4; c++) {
        const a0 = a >> 1;
        const b0 = b >> 1;
        const at = (/** @type {number} */ q, /** @type {number} */ w) => coarseShade[(Math.min(half, w) * (half + 1) + Math.min(half, q)) * 4 + c];
        const shade = (at(a0, b0) + at(a0 + (a & 1), b0) + at(a0, b0 + (b & 1)) + at(a0 + (a & 1), b0 + (b & 1))) / 4;
        farShade[v * 4 + c] = level > 0 ? shade : c < 3 ? normal[v * 3 + c] : cavity[v];
      }
      const e = elev[k];
      surface.climateInto(s, dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2], e, edges[k]);
      planetColour(s, e, p, rgb);
      dir[0] = dirs[k * 3];
      dir[1] = dirs[k * 3 + 1];
      dir[2] = dirs[k * 3 + 2];
      paint.paint(rgb, dir, s, e, quad, made);
      // Under closed trees the ground is leaf litter in shade.
      if (grown && e > 0) {
        const canopy = grown.flora.canopyAt(dir);
        litterColour(rgb, canopy, p);
        made[5] = Math.max(0, Math.min(1, (canopy - 0.35) / 0.5));
        made[0] *= 1 - made[5] * 0.6;
      }
      if (e >= 0 && edges[k] < 2.5) made[6] = Math.max(made[6], 1 - Math.max(0, edges[k]) / 2.5);
      // Washed ground goes on a little way out under the sea from a river's mouth, fading.
      const washed = e >= 0 ? 1 : 1 + e / 0.02;
      if (washed > 0) {
        const [r, g, bl] = rgb;
        washColour(rgb, edges[k], p);
        if (washed < 1) {
          rgb[0] = r + (rgb[0] - r) * washed;
          rgb[1] = g + (rgb[1] - g) * washed;
          rgb[2] = bl + (rgb[2] - bl) * washed;
        }
      }
      // Scorched ground is black and bare, its edge broken.
      const burn = surface.burnAt(dirs[k * 3], dirs[k * 3 + 1], dirs[k * 3 + 2]);
      if (burn > 0) {
        for (let c = 0; c < 3; c++) rgb[c] += (CINDER[c] - rgb[c]) * burn * (e < 0 ? 0.5 : 0.9);
        made[0] *= 1 - burn;
        made[5] *= 1 - burn;
      }
      for (let c = 0; c < 8; c++) matter[v * 8 + c] = Math.round(Math.max(0, Math.min(1, made[c])) * 255);
      // Wetter ground a little darker, higher ground a little paler. Slope shading is left to the lighting.
      const f = e >= 0 && p.look.vegetation > 0 ? 0.98 - s.moisture * 0.08 + e * 0.1 : 1;
      colour[v * 3] = Math.max(0, Math.min(255, rgb[0] * f));
      colour[v * 3 + 1] = Math.max(0, Math.min(255, rgb[1] * f));
      colour[v * 3 + 2] = Math.max(0, Math.min(255, rgb[2] * f));
    }
  }

  // Skirts hang straight down from the edge, deep enough to cover the largest crack a neighbour one or
  // two levels coarser can leave, with that crack drawn as much taller as the relief is from orbit.
  const drop = (nodeArc(p, level) * (0.03 + 0.03 * p.craters) + 0.5) * p.zoomRelief;
  const ring = perimeter(n);
  for (let q = 0; q < ring.length; q++) {
    const v = ring[q];
    const sv = W * W + q;
    const a = v % W;
    const b = (v - a) / W;
    const k = (b + 1) * S + (a + 1);
    const dx = dirs[k * 3];
    const dy = dirs[k * 3 + 1];
    const dz = dirs[k * 3 + 2];
    position[sv * 3] = position[v * 3] - dx * drop;
    position[sv * 3 + 1] = position[v * 3 + 1] - dy * drop;
    position[sv * 3 + 2] = position[v * 3 + 2] - dz * drop;
    height[sv] = height[v];
    morph[sv * 2] = morph[v * 2];
    morph[sv * 2 + 1] = parent;
    for (let c = 0; c < 4; c++) farShade[sv * 4 + c] = farShade[v * 4 + c];
    cavity[sv] = cavity[v];
    matter.copyWithin(sv * 8, v * 8, v * 8 + 8);
    for (let c = 0; c < 3; c++) {
      normal[sv * 3 + c] = normal[v * 3 + c];
      colour[sv * 3 + c] = colour[v * 3 + c];
    }
    const px = position[sv * 3];
    const py = position[sv * 3 + 1];
    const pz = position[sv * 3 + 2];
    bound = Math.max(bound, px * px + py * py + pz * pz);
  }

  let swell = 0;
  for (let v = 0; v < vCount; v++) swell = Math.max(swell, Math.abs(morph[v * 2]));
  let tall = Math.max(Math.abs(minH), Math.abs(maxH));
  let sheet = 0;

  /** @type {Float32Array | null} */
  let waterPosition = null;
  /** @type {Float32Array | null} */
  let waterDepth = null;
  /** @type {Float32Array | null} */
  let waterLevel = null;
  /** @type {Float32Array | null} */
  let waterRun = null;
  /** @type {Float32Array | null} */
  let waterEdge = null;
  /** @type {Uint16Array | null} */
  let waterIndex = null;
  if (anySea || anyInland) {
    waterPosition = new Float32Array(W * W * 3);
    waterDepth = new Float32Array(W * W);
    waterLevel = new Float32Array(W * W);
    if (anyInland) waterRun = new Float32Array(W * W * 4);
    waterEdge = new Float32Array(W * W * 2);
    for (let b = 0; b < W; b++) {
      for (let a = 0; a < W; a++) {
        const v = b * W + a;
        const k = (b + 1) * S + (a + 1);
        // Beside a river or lake its surface carries on level, under the banks that rise above it; over the
        // sea's own bed the sea stays at 0 however near a lake is.
        // Only as far as a quad with river in it can reach: carried further, a level above the sea's lifted the
        // sea's own edge up over any shore near a river, in the grid's teeth.
        const river = inland && edges[k] < (elev[k] < 0 ? 0 : Math.min(REACH, 2 * quad + 0.5));
        // (In a chunk with no river its beach is the sea's to lap over, so only the depth ends it.)
        waterEdge[v * 2] = river ? edges[k] : elev[k] < 0 || !anyInland ? -99 : REACH;
        const of = river && elev[k] >= 0 ? levels : heights;
        const fall = Math.hypot(of[k + 1] - of[k - 1], of[k + S] - of[k - S]) / (2 * quad);
        // The steep sides of a river's channel under the sea are no shore for it to break on.
        waterEdge[v * 2 + 1] = elev[k] < 0 && edges[k] < 5 ? Math.min(fall, 0.04) : fall;
        const at = river ? levels[k] : 0;
        const r = p.radius + at;
        waterPosition[v * 3] = dirs[k * 3] * r - centre[0];
        waterPosition[v * 3 + 1] = dirs[k * 3 + 1] * r - centre[1];
        waterPosition[v * 3 + 2] = dirs[k * 3 + 2] * r - centre[2];
        waterLevel[v] = at;
        tall = Math.max(tall, Math.abs(at));
        sheet = Math.max(sheet, waterPosition[v * 3] ** 2 + waterPosition[v * 3 + 1] ** 2 + waterPosition[v * 3 + 2] ** 2);
        waterDepth[v] = at - heights[k];
        if (waterRun && river) {
          waterRun[v * 4] = runs[k * 3];
          waterRun[v * 4 + 1] = runs[k * 3 + 1];
          waterRun[v * 4 + 2] = runs[k * 3 + 2];
          // Fresh water turns to sea beyond a mouth, a little way out along the river's drowned channel.
          waterRun[v * 4 + 3] = elev[k] < 0 ? 0.95 * Math.max(0, 1 + elev[k] / 0.02) : 1;
        }
      }
    }
    // Leave out the quads with no water at any corner: under dry ground the sheet is never seen.
    /** @type {number[]} */
    const wet = [];
    const every = chunkIndices(n, false);
    for (let q = 0; q < every.length; q += 6) {
      // Lower ground than a river's water may lie beyond its bank, and holds none of it.
      let deepest = -Infinity;
      for (let c = 0; c < 6; c++) if (waterEdge[every[q + c] * 2] < 0) deepest = Math.max(deepest, waterDepth[every[q + c]]);
      // A river can cross between corners that are all just dry.
      let close = Infinity;
      if (inland) for (let c = 0; c < 6; c++) {
        const v = every[q + c];
        close = Math.min(close, edges[(((v / W) | 0) + 1) * S + (v % W) + 1]);
      }
      if (deepest > 0 || close < quad) for (let c = 0; c < 6; c++) wet.push(every[q + c]);
    }
    waterIndex = Uint16Array.from(wet);
  }

  const groundAt = (/** @type {number} */ u, /** @type {number} */ v) => heightAcross(heights, S, S + 1, n, u, v);

  return {
    flora: grown ? chunkFlora(grown.flora, grown.rocks, face, level, i, j, groundAt, riseAt) : null,
    face,
    level,
    i,
    j,
    centre,
    bound: Math.sqrt(bound),
    reach: Math.sqrt(Math.max(bound, sheet)),
    swell,
    tall,
    minHeight: minH,
    maxHeight: maxH,
    position,
    normal,
    colour,
    matter,
    height,
    cavity,
    morph,
    farShade,
    waterPosition,
    waterDepth,
    waterLevel,
    waterRun,
    waterEdge,
    waterIndex,
    sea: anySea,
  };
}

/**
 * Buffers to transfer (not copy) when posting a chunk from a worker.
 * @param {ChunkData} c
 * @returns {ArrayBuffer[]}
 */
export function chunkTransferables(c) {
  /** @type {ArrayBuffer[]} */
  const out = [c.position.buffer, c.normal.buffer, c.colour.buffer, c.matter.buffer, c.height.buffer, c.cavity.buffer, c.morph.buffer, c.farShade.buffer];
  if (c.waterPosition) out.push(c.waterPosition.buffer);
  if (c.waterDepth) out.push(c.waterDepth.buffer);
  if (c.waterLevel) out.push(c.waterLevel.buffer);
  if (c.waterRun) out.push(c.waterRun.buffer);
  if (c.waterEdge) out.push(c.waterEdge.buffer);
  if (c.waterIndex) out.push(c.waterIndex.buffer);
  return /** @type {ArrayBuffer[]} */ ([...out, ...floraTransferables(c.flora)]);
}
