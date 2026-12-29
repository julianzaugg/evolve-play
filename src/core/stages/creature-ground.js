// @ts-check
// The patch of the planet a Creature stage is played on: a flat chart (metres round a centre, azimuthal equidistant) that
// feeds the flat `SpatialGrid`, and maps to a direction on the sphere for heights and climate. Where a body may stand
// dry, how deep the water is and where it can be waded or swum (rivers, lakes and the shallows of the sea, not the deep
// sea nor past the rim) and what is solid are worked out once, so a tick only looks them up. Pure and deterministic from the world's seed.
//
// Chart coordinates run from 0 to `size` on both axes with the centre in the middle. The margin past the rim is wider than
// any query, so the grid's wrap-around never brings the far side near.

import { SpatialGrid, Neighbours } from "../spatial.js";
import { emptySample, fibonacciPoint } from "../world.js";
import { emptyWater } from "../waters.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("../flora.js").Flora} Flora */

/** Radius of the patch creatures live on, metres (world units). */
export const PATCH_RADIUS = 120;
/** The furthest any query looks, metres. */
export const MAX_QUERY = 60;
const MARGIN = 45;
/** Chart size, metres. */
export const CHART_SIZE = 2 * (PATCH_RADIUS + MARGIN);
/** Edge of the squares ground is looked up by, metres. */
const TILE = 2;
/** The deepest sea anybody swims out into, metres: rivers and lakes are crossed however deep. */
const SEA = 2.2;
/** Places looked at when choosing a site, and how many of the best are looked at closely. */
const PLACES = 1500;
const CLOSE = 14;
/** How far from a place asked for (`near`), radians, before a place is worth a third as much. */
const BESIDE = 0.12;

/**
 * @typedef {object} Site
 * @property {[number, number, number]} dir unit direction of the patch's centre
 */

/**
 * Choose a patch of green, mostly dry land.
 * @param {Flora} flora
 * @param {Rng} rng its own stream
 * @param {readonly [number, number]} [belt] how far from the equator to look, 0 to 1 at a pole; anywhere without
 * @param {readonly number[] | null} [near] a unit direction to stay by: the nearer to it the better
 * @returns {Site}
 */
export function chooseSite(flora, rng, belt, near = null) {
  const { surface } = flora;
  const sample = emptySample();
  /** @type {{ d: [number, number, number], score: number }[]} */
  const found = [];
  for (let k = 0; k < PLACES; k++) {
    /** @type {[number, number, number]} */
    const d = [0, 0, 0];
    fibonacciPoint(k, PLACES, d);
    const lat = Math.abs(Math.asin(d[1])) / (Math.PI / 2);
    if (belt && (lat < belt[0] || lat > belt[1])) continue;
    const e = surface.elevation(d[0], d[1], d[2], 7);
    if (e < 0.03 || e > 0.32) continue;
    surface.climateInto(sample, d[0], d[1], d[2], e);
    const green = Math.min(1, sample.moisture * 1.6) * Math.min(1, sample.temperature * 2) * (0.3 + sample.nutrients);
    const by = near ? Math.exp(-(Math.acos(Math.max(-1, Math.min(1, d[0] * near[0] + d[1] * near[1] + d[2] * near[2]))) / BESIDE)) : 1;
    found.push({ d, score: green * rng.range(0.7, 1.3) * by });
  }
  // No land there: wherever there is some.
  if (!found.length && belt) return chooseSite(flora, rng);
  if (!found.length) return { dir: [0, 1, 0] };
  found.sort((a, b) => b.score - a.score);
  let best = found[0].d;
  let most = -1;
  for (const { d, score } of found.slice(0, CLOSE)) {
    const chart = chartAt(d, surface.params.radius);
    let dry = 0;
    let n = 0;
    const p = [0, 0, 0];
    for (let y = -PATCH_RADIUS; y <= PATCH_RADIUS; y += 20) {
      for (let x = -PATCH_RADIUS; x <= PATCH_RADIUS; x += 20) {
        if (x * x + y * y > PATCH_RADIUS * PATCH_RADIUS) continue;
        chart.toDir(x + CHART_SIZE / 2, y + CHART_SIZE / 2, p);
        n++;
        if (surface.elevation(p[0], p[1], p[2], 8) > 0.004 && surface.waterNear(p[0], p[1], p[2]).edge > 0) dry++;
      }
    }
    // A river or a shore makes a place; a patch that is mostly water leaves nowhere to live.
    const share = dry / n;
    const value = share < 0.75 ? share * 0.1 : score;
    if (value > most) {
      most = value;
      best = d;
    }
  }
  return { dir: best };
}

/**
 * The flat chart round a place.
 * @param {readonly number[]} c unit direction
 * @param {number} R the body's radius
 * @param {number} [size] how wide the chart is, metres
 */
export function chartAt(c, R, size = CHART_SIZE) {
  const flat = Math.hypot(c[0], c[2]);
  // East is the pole's cross with up, and north is up's with east: seen from above, x runs right and y runs ahead. (Until
  // 2026-12-22 east pointed west, a mirror image of the ground, which showed once the real ground was drawn.)
  const [ex, ez] = flat > 1e-6 ? [c[2] / flat, -c[0] / flat] : [1, 0];
  const [nx, ny, nz] = [c[1] * ez, c[2] * ex - c[0] * ez, -c[1] * ex];
  const half = size / 2;
  return {
    /** East and north at the centre: the chart's x and y axes. */
    east: [ex, 0, ez],
    north: [nx, ny, nz],
    /**
     * The direction on the sphere of a point of the chart.
     * @param {number} x
     * @param {number} y
     * @param {number[]} out
     */
    toDir(x, y, out) {
      const u = x - half;
      const v = y - half;
      const d = Math.hypot(u, v);
      const s = d > 1e-9 ? Math.sin(d / R) / d : 1 / R;
      const k = Math.cos(d / R);
      out[0] = c[0] * k + (ex * u + nx * v) * s;
      out[1] = c[1] * k + ny * v * s;
      out[2] = c[2] * k + (ez * u + nz * v) * s;
      return out;
    },
    /**
     * The chart point of a direction near the centre.
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {number[]} out
     */
    fromDir(x, y, z, out) {
      const e = x * ex + z * ez;
      const n = x * nx + y * ny + z * nz;
      const up = x * c[0] + y * c[1] + z * c[2];
      const s = Math.hypot(e, n);
      const k = s > 1e-12 ? (Math.atan2(s, up) * R) / s : R;
      out[0] = half + e * k;
      out[1] = half + n * k;
      return out;
    },
  };
}

/** Room for what is planted later. */
const SPARE = 200;
/** The width of what has been felled: nothing is ever that near. */
export const GONE = -Infinity;

/**
 * The ground of a patch, looked up by chart position.
 * @param {Flora} flora
 * @param {import("../solids.js").Solids | null} solids
 * @param {Site} site
 * @param {number} [reach] how far out from its middle it may be walked, metres: a tribe's valley is wider than a patch
 */
export function createGround(flora, solids, site, reach = PATCH_RADIUS) {
  const { surface } = flora;
  const R = surface.params.radius;
  const size = 2 * (reach + MARGIN);
  const TILES = Math.ceil(size / TILE);
  const chart = chartAt(site.dir, R, size);
  const half = size / 2;
  const open = new Uint8Array(TILES * TILES);
  const heights = new Float32Array(TILES * TILES);
  /** Metres of water over the ground, and where one can get across. */
  const depths = new Float32Array(TILES * TILES);
  const cross = new Uint8Array(TILES * TILES);
  const water = emptyWater();
  const d = [0, 0, 0];
  let dry = 0;
  for (let j = 0; j < TILES; j++) {
    for (let i = 0; i < TILES; i++) {
      const x = (i + 0.5) * TILE;
      const y = (j + 0.5) * TILE;
      const r = Math.hypot(x - half, y - half);
      if (r > reach + 24) continue;
      chart.toDir(x, y, d);
      const e = surface.elevation(d[0], d[1], d[2], 10);
      const h = (heights[j * TILES + i] = surface.height(d[0], d[1], d[2], e, 0.5, water));
      const deep = (depths[j * TILES + i] = Math.max(0, (water.edge < 0 ? Math.max(0, water.level) : 0) - h));
      if (r <= reach && (water.edge < 0 || deep <= SEA)) cross[j * TILES + i] = 1;
      if (r > reach || e < 0.003 || water.edge < 0) continue;
      open[j * TILES + i] = 1;
      dry++;
    }
  }

  // What is solid, on the chart, with a grid of its own.
  const list = solids ? solids.near(site.dir, reach) : [];
  const room = list.length + SPARE;
  const sx = new Float64Array(room);
  const sy = new Float64Array(room);
  const sr = new Float64Array(room);
  const plants = new Float64Array(room);
  /** Those that stand, for the grid; what has been felled keeps its place and has no width (see `unblock`). */
  const ids = new Int32Array(room);
  const T = { x: sx, y: sy, radius: sr, plant: plants, count: list.length };
  let widest = 0;
  const p = [0, 0];
  list.forEach((s, i) => {
    chart.fromDir(s.x, s.y, s.z, p);
    sx[i] = p[0];
    sy[i] = p[1];
    sr[i] = s.radius;
    plants[i] = s.plant;
    widest = Math.max(widest, s.radius);
  });
  const grid = new SpatialGrid(size, size, 8, Math.max(1, room));
  let n = 0;
  function regrid() {
    n = 0;
    for (let i = 0; i < T.count; i++) if (sr[i] > 0) ids[n++] = i;
    grid.build(ids, n, sx, sy);
  }
  regrid();
  const near = new Neighbours(32);

  /** @param {number} x @param {number} y */
  const tileOf = (x, y) => Math.max(0, Math.min(TILES - 1, Math.floor(y / TILE))) * TILES + Math.max(0, Math.min(TILES - 1, Math.floor(x / TILE)));

  return {
    chart,
    site,
    surface,
    radius: reach,
    size,
    /** Share of the patch that is dry land. */
    dry: (dry * TILE * TILE) / (Math.PI * reach * reach),
    /** What stands in the way: where, how wide (GONE once it has been felled), and which plant it is part of, or ROCK. */
    solids: T,
    /** Nothing of a plant is in the way any more. @param {number} plant */
    unblock(plant) {
      let any = false;
      for (let i = 0; i < T.count; i++) if (plants[i] === plant && sr[i] > 0) (sr[i] = GONE), (any = true);
      if (any) regrid();
    },
    /** A plant stands in the way at a place. @param {number} plant @param {number} x @param {number} y @param {number} radius */
    block(plant, x, y, radius) {
      let i = 0;
      while (i < T.count && plants[i] !== plant) i++;
      if (i >= room) return;
      if (i === T.count) T.count++;
      sx[i] = x;
      sy[i] = y;
      sr[i] = radius;
      plants[i] = plant;
      widest = Math.max(widest, radius);
      regrid();
    },
    /** Whether the ground is dry there: where things are built, laid and grown. @param {number} x @param {number} y */
    isOpen: (x, y) => open[tileOf(x, y)] === 1,
    /** Whether a body can be there at all, on its feet or swimming. @param {number} x @param {number} y */
    canCross: (x, y) => cross[tileOf(x, y)] === 1,
    /** Metres of water over the ground, to the nearest tile. @param {number} x @param {number} y */
    depthAt: (x, y) => depths[tileOf(x, y)],
    /** Height above the sea, metres, to the nearest tile, of the bed where there is water. @param {number} x @param {number} y */
    heightAt: (x, y) => heights[tileOf(x, y)],
    /**
     * Push a point out of the solids it is in; `out` is changed in place.
     * @param {Float64Array} out chart x and y
     * @param {number} radius
     * @returns {boolean} whether it touched anything
     */
    clear(out, radius) {
      if (!n) return false;
      const found = grid.gather(out[0], out[1], radius + widest, sx, sy, near);
      let touched = false;
      for (let k = 0; k < found; k++) {
        const i = near.index[k];
        const dx = out[0] - sx[i];
        const dy = out[1] - sy[i];
        const room = radius + sr[i];
        const d2 = dx * dx + dy * dy;
        if (d2 >= room * room) continue;
        const dist = Math.sqrt(d2);
        out[0] = sx[i] + (dist > 1e-6 ? dx / dist : 1) * room;
        out[1] = sy[i] + (dist > 1e-6 ? dy / dist : 0) * room;
        touched = true;
      }
      return touched;
    },
  };
}

/**
 * How fast a body goes through water of a depth, m/s: on its feet while they hold it, then as fast as it swims. A tall one
 * strides through a stream that a small one has to swim.
 * @param {number} pace on dry land @param {number} depth metres @param {number} tall metres @param {number} swims m/s
 */
export function paceIn(pace, depth, tall, swims) {
  if (depth <= 0) return pace;
  const t = Math.max(0, Math.min(1, (depth / Math.max(0.05, tall) - 0.15) / 0.55));
  return pace + (Math.min(pace, swims) - pace) * t;
}

/** @typedef {ReturnType<typeof createGround>} Ground */
