// @ts-check
// Where a world's rain runs: every point of the coarse lattice drains to a lower neighbour, rain gathers as
// it runs down, and hollows fill into lakes. A lake that gets more water than its surface loses to the air
// overflows its lowest rim and its river carries on to the sea; a lake in a dry land shrinks until the two
// balance and its rivers end there. Elevation is never changed. Pure and deterministic; the shapes drawn and
// walked on (channels, banks, shores) come from waters.js.

import { MAX_NEIGHBOURS } from "./lattice.js";

/** A hollow shallower than this (elevation units) and smaller than `MIN_LAKE` points is drained, not a lake. */
const MIN_DEPTH = 0.007;
const MIN_LAKE = 2;
/** Moisture below which no rain is left to run off. */
const DRY = 0.2;

/**
 * @typedef {object} Lake
 * @property {number} level elevation of its surface
 * @property {number[]} points lattice points under water
 * @property {number} outlet lattice point its water leaves by, or -1 for a lake with no outflow
 * @property {number} inflow water reaching it
 */

/**
 * The drainage of a world. Plain data, so it can be handed to a worker.
 * @typedef {object} Hydrology
 * @property {number} count lattice points
 * @property {Int32Array} down the point each land point drains to, or -1: the sea, a lake without outflow,
 *   or a body without rivers
 * @property {Float32Array} flow water passing each point: the runoff of everything upstream, 1 being the
 *   rain on one point of fully wet land
 * @property {Int32Array} lakeOf index into `lakes`, or -1
 * @property {Lake[]} lakes
 */

/** A binary heap of lattice points, lowest first; equal heights leave in the order they came. */
class LowestFirst {
  /** @param {number} size */
  constructor(size) {
    this.item = new Int32Array(size + 1);
    this.key = new Float64Array(size + 1);
    this.n = 0;
  }

  /** @param {number} item @param {number} key */
  push(item, key) {
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.key[p] <= key) break;
      this.item[i] = this.item[p];
      this.key[i] = this.key[p];
      i = p;
    }
    this.item[i] = item;
    this.key[i] = key;
  }

  pop() {
    const top = this.item[0];
    const n = --this.n;
    const item = this.item[n];
    const key = this.key[n];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && this.key[c + 1] < this.key[c]) c++;
      if (this.key[c] >= key) break;
      this.item[i] = this.item[c];
      this.key[i] = this.key[c];
      i = c;
    }
    this.item[i] = item;
    this.key[i] = key;
    return top;
  }
}

/**
 * @param {object} fields
 * @param {number} fields.count
 * @param {Int32Array} fields.neighbours
 * @param {Float32Array} fields.elevation the body's elevation, sea level 0
 * @param {Float32Array} fields.temperature 0..1
 * @param {Float32Array} fields.moisture 0..1
 * @param {number} rivers how much of the rain runs off: 0 for a body without rivers, 1 at home
 * @returns {Hydrology}
 */
export function drain({ count, neighbours, elevation, temperature, moisture }, rivers) {
  const K = MAX_NEIGHBOURS;
  const down = new Int32Array(count).fill(-1);
  const flow = new Float32Array(count);
  const lakeOf = new Int32Array(count).fill(-1);
  /** @type {Lake[]} */
  const lakes = [];
  if (rivers <= 0) return { count, down, flow, lakeOf, lakes };

  // Flood inland from the sea, always over the lowest rim reached so far: each land point drains to the point
  // the flood reached it from, and a point lower than the rim it was reached over lies in a hollow.
  const heap = new LowestFirst(count);
  const seen = new Uint8Array(count);
  const filled = new Float32Array(count);
  const order = new Int32Array(count);
  let ordered = 0;
  for (let i = 0; i < count; i++) {
    if (elevation[i] >= 0) continue;
    seen[i] = 1;
    for (let k = 0; k < K; k++) {
      const j = neighbours[i * K + k];
      if (j < 0) break;
      if (elevation[j] >= 0) {
        heap.push(i, elevation[i]);
        break;
      }
    }
  }
  while (heap.n) {
    const i = heap.pop();
    if (elevation[i] >= 0) order[ordered++] = i;
    const rim = elevation[i] >= 0 ? filled[i] : 0;
    // The steepest way in comes first: of two neighbours at one height the flood takes either, so the lower
    // is queued as it is found and the heap keeps the rest.
    for (let k = 0; k < K; k++) {
      const j = neighbours[i * K + k];
      if (j < 0) break;
      if (seen[j]) continue;
      seen[j] = 1;
      down[j] = i;
      filled[j] = Math.max(elevation[j], rim);
      heap.push(j, filled[j]);
    }
  }
  // On open slopes water takes the steepest way down, not the way the flood happened to arrive.
  for (let n = 0; n < ordered; n++) {
    const i = order[n];
    if (filled[i] > elevation[i]) continue;
    let best = down[i];
    let drop = elevation[i] - Math.max(0, elevation[best] >= 0 ? filled[best] : 0);
    for (let k = 0; k < K; k++) {
      const j = neighbours[i * K + k];
      if (j < 0) break;
      const d = elevation[i] - (elevation[j] >= 0 ? filled[j] : 0);
      // Strictly lower ground only, so no two points can drain to each other.
      if (d > drop + 1e-7 && d > 0) {
        best = j;
        drop = d;
      }
    }
    down[i] = best;
  }

  // Hollows: runs of joined points filled to one level.
  const stack = [];
  for (let n = 0; n < ordered; n++) {
    const s = order[n];
    if (lakeOf[s] !== -1 || filled[s] <= elevation[s]) continue;
    const level = filled[s];
    const points = [s];
    lakeOf[s] = -2;
    stack.push(s);
    let deepest = 0;
    while (stack.length) {
      const i = /** @type {number} */ (stack.pop());
      deepest = Math.max(deepest, level - elevation[i]);
      for (let k = 0; k < K; k++) {
        const j = neighbours[i * K + k];
        if (j < 0) break;
        if (lakeOf[j] !== -1 || elevation[j] < 0 || filled[j] <= elevation[j] || filled[j] !== level) continue;
        lakeOf[j] = -2;
        // The whole hollow drains to its first point, the one beside its lowest rim.
        down[j] = i;
        points.push(j);
        stack.push(j);
      }
    }
    if (deepest < MIN_DEPTH || points.length < MIN_LAKE) continue;
    for (const i of points) lakeOf[i] = lakes.length;
    lakes.push({ level, points, outlet: s, inflow: 0 });
  }
  for (let i = 0; i < count; i++) if (lakeOf[i] === -2) lakeOf[i] = -1;

  // The order water runs in: every point after all that drain into it.
  const waiting = new Int32Array(count);
  for (let n = 0; n < ordered; n++) if (elevation[down[order[n]]] >= 0) waiting[down[order[n]]]++;
  const run = new Int32Array(ordered);
  let head = 0;
  let tail = 0;
  for (let n = 0; n < ordered; n++) if (waiting[order[n]] === 0) run[tail++] = order[n];
  // Loss to the air from a point of open water, against the rain on a point of land.
  const loss = (/** @type {number} */ i) => Math.max(0.15, 0.5 + 2.6 * temperature[i] - 2.2 * moisture[i]);
  // A lake's points still to pass before all its water is in.
  const left = lakes.map((l) => l.points.length);
  while (head < tail) {
    const i = run[head++];
    const wet = Math.max(0, moisture[i] - DRY) / (1 - DRY);
    flow[i] += rivers * wet * Math.sqrt(wet);
    const l = lakeOf[i];
    let passes = flow[i];
    if (l >= 0) {
      const lake = lakes[l];
      // A lake keeps its water until the last of its points, its outlet, has it all.
      if (--left[l] === 0) passes = settle(lake, flow[i]);
    }
    const d = down[i];
    if (d >= 0 && elevation[d] >= 0) {
      flow[d] += passes;
      if (--waiting[d] === 0) run[tail++] = d;
    }
    flow[i] = passes;
  }

  /**
   * Balance a lake: what it gets against what its surface loses. Returns what runs out of it.
   * @param {Lake} lake
   * @param {number} inflow
   */
  function settle(lake, inflow) {
    lake.inflow = inflow;
    let lost = 0;
    for (const i of lake.points) lost += loss(i);
    if (inflow > lost) return inflow - lost;
    lake.outlet = -1;
    return 0;
  }

  // A lake too dry to fill shrinks to its deepest ground: from the lowest point it spreads to the lowest
  // ground beside it for as long as the inflow makes good what the surface loses. The bed left dry, and the
  // rivers that crossed it, drain to what remains.
  const basin = new Int32Array(count).fill(-1);
  for (const [l, lake] of lakes.entries()) {
    if (lake.outlet >= 0) continue;
    const all = lake.points;
    let deepest = all[0];
    for (const i of all) {
      basin[i] = l;
      lakeOf[i] = -1;
      if (elevation[i] < elevation[deepest]) deepest = i;
    }
    // Water arriving at each point of the bed from outside it, or falling on it.
    const gets = new Map(all.map((i) => [i, 0]));
    for (const i of all) {
      const wet = Math.max(0, moisture[i] - DRY) / (1 - DRY);
      gets.set(i, /** @type {number} */ (gets.get(i)) + rivers * wet * Math.sqrt(wet));
      for (let k = 0; k < K; k++) {
        const j = neighbours[i * K + k];
        if (j < 0) break;
        if (down[j] === i && basin[j] !== l) gets.set(i, /** @type {number} */ (gets.get(i)) + flow[j]);
      }
    }
    const spread = new LowestFirst(all.length);
    /** @type {number[]} */
    const reached = [];
    const queued = new Set([deepest]);
    spread.push(deepest, elevation[deepest]);
    down[deepest] = -1;
    let used = 0;
    let top = -Infinity;
    let wetPoints = 0;
    let next = lake.level;
    while (spread.n) {
      const i = spread.pop();
      reached.push(i);
      if (next === lake.level && (wetPoints === 0 || used + loss(i) <= lake.inflow)) {
        used += loss(i);
        top = Math.max(top, elevation[i]);
        lakeOf[i] = l;
        down[i] = -1;
        wetPoints++;
      } else if (next === lake.level) next = Math.max(top, elevation[i]);
      for (let k = 0; k < K; k++) {
        const j = neighbours[i * K + k];
        if (j < 0) break;
        if (basin[j] !== l || queued.has(j)) continue;
        queued.add(j);
        down[j] = i;
        spread.push(j, elevation[j]);
      }
    }
    lake.level = Math.min(lake.level, Math.max((top + next) / 2, top + 0.003));
    lake.points = reached.slice(0, wetPoints);
    for (const i of all) flow[i] = /** @type {number} */ (gets.get(i));
    // Furthest first, each point's water passes to the one it was reached from.
    for (let n = reached.length - 1; n >= wetPoints; n--) flow[down[reached[n]]] += flow[reached[n]];
  }
  return { count, down, flow, lakeOf, lakes };
}
