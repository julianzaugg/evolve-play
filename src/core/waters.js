// @ts-check
// The shapes of a body's rivers and lakes on its ground. The drainage (hydrology.js) says which way water
// runs across a coarse lattice; here each river becomes a smooth, bending channel whose water never rises on
// its way down, each lake a rounded shore about its points, and both say how the ground lies round them: a
// bed under the water, banks beside it, a valley where a river cuts through higher ground. Everything that
// draws or walks the ground reads these through `createSurface`. Pure and deterministic.

import { createNoise3D } from "./noise.js";
import { toCubeCell } from "./lattice.js";
import { Rng } from "./rng.js";

/** Water passing a lattice point for a river to run there (1 is the rain on one fully wet point). */
export const MIN_FLOW = 3;
/** Pieces each lattice step of a river is drawn in. */
const PIECES = 10;
/** How far from the water's edge it shapes the ground, world units. */
export const REACH = 42;
/** A river's half width for the water it carries, world units. @param {number} flow */
export const halfWidthOf = (flow) => 0.8 + 0.62 * Math.sqrt(flow);

/**
 * Plain data, so it is worked out once and handed to workers.
 * @typedef {object} WaterShapes
 * @property {Float32Array} point river points, unit directions, x y z each
 * @property {Float32Array} level the water's height above sea level at each point, world units
 * @property {Float32Array} half the channel's half width there
 * @property {Float32Array} flow the water it carries there (see `Hydrology.flow`)
 * @property {Int32Array} next the point downstream, or -1 where the river ends (in the sea or a lake)
 * @property {Int32Array} endsIn for a point with no next: the lake it ends in, or -1 for the sea
 * @property {Float32Array} disc round pieces of lakes: x y z of the centre and the radius in world units
 * @property {Int32Array} discLake the lake each piece belongs to
 * @property {Float32Array} lakeLevel each lake's surface, height above sea level in world units
 * @property {Float32Array} lakeDepth its deepest water
 * @property {Uint8Array} lakeOpen 1 where a river leaves it
 * @property {number} cells grid cells along a cube face's edge that the pieces are sorted into
 * @property {Int32Array} start first entry of each cell in `item`, with one more at the end
 * @property {Int32Array} item river pieces (a point's index: the piece from it to its next) and lake discs
 *   (-1 - disc) that reach each cell
 */

/**
 * The water near a place, and how it shapes the ground.
 * @typedef {object} WaterNear
 * @property {number} edge distance to the nearest water's edge in world units, negative over water; `REACH`
 *   or more when there is none near
 * @property {number} level the water's height above sea level there, blended where waters of different heights meet
 * @property {number} half half the width of that river, or a lake's reach
 * @property {boolean} lake whether it is a lake
 * @property {number} fx which way the water runs there (a tangent; 0 for a lake)
 * @property {number} fy
 * @property {number} fz
 * @property {number} least the ground lies at least this high here (banks hold their water in)
 * @property {number} most and at most this high (valleys and beds)
 */

/** @returns {WaterNear} */
export const emptyWater = () => ({ edge: REACH, level: 0, half: 0, lake: false, fx: 0, fy: 0, fz: 0, least: -Infinity, most: Infinity });

/** The body has no rivers or lakes. */
const NONE = Object.freeze({
  point: new Float32Array(0),
  level: new Float32Array(0),
  half: new Float32Array(0),
  flow: new Float32Array(0),
  next: new Int32Array(0),
  endsIn: new Int32Array(0),
  disc: new Float32Array(0),
  discLake: new Int32Array(0),
  lakeLevel: new Float32Array(0),
  lakeDepth: new Float32Array(0),
  lakeOpen: new Uint8Array(0),
  cells: 0,
  start: new Int32Array(0),
  item: new Int32Array(0),
});

/**
 * Shape a body's rivers and lakes.
 * @param {string} seed
 * @param {import("./planet.js").PlanetParams} p
 * @param {import("./hydrology.js").Hydrology} net
 * @param {Float32Array} dir the lattice's directions
 * @param {(x: number, y: number, z: number) => number} groundAt the bare ground's height, before any water
 * @param {(e: number) => number} heightAt height of the smooth ground for an elevation
 * @param {(i: number) => boolean} isSea whether a lattice point lies under the sea
 * @returns {WaterShapes}
 */
export function shapeWaters(seed, p, net, dir, groundAt, heightAt, isSea) {
  const { count, down, flow, lakeOf, lakes } = net;
  if (!lakes.length && !flow.some((q) => q >= MIN_FLOW)) return NONE;
  const R = p.radius;
  const spacing = Math.sqrt((4 * Math.PI) / count);
  const lakeLevel = Float32Array.from(lakes, (l) => heightAt(l.level));
  const lakeDepth = Float32Array.from(lakes, (l) => Math.min(8, 1.4 + 0.7 * Math.sqrt(l.points.length)));

  // The rivers' lattice points: every point that carries enough water, and the outlets of lakes.
  /** @type {number[]} */
  const nodes = [];
  const isOutlet = (/** @type {number} */ i) => lakeOf[i] >= 0 && lakes[lakeOf[i]].outlet === i;
  const runs = (/** @type {number} */ i) => flow[i] >= MIN_FLOW && down[i] >= 0 && (lakeOf[i] < 0 || isOutlet(i));
  const slot = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++) {
    if (!runs(i)) continue;
    slot[i] = nodes.length;
    nodes.push(i);
  }
  // The biggest river into each: what the channel's bend at the point follows.
  const main = new Int32Array(nodes.length).fill(-1);
  const incoming = new Int32Array(nodes.length);
  for (let n = 0; n < nodes.length; n++) {
    const d = slot[down[nodes[n]]];
    if (d < 0 || isOutlet(nodes[d])) continue;
    incoming[d]++;
    if (main[d] < 0 || flow[nodes[n]] > flow[nodes[main[d]]]) main[d] = n;
  }
  // Round the lattice's corners off.
  let pos = new Float64Array(nodes.length * 3);
  for (let n = 0; n < nodes.length; n++) for (let c = 0; c < 3; c++) pos[n * 3 + c] = dir[nodes[n] * 3 + c];
  const after = (/** @type {number} */ n, /** @type {number} */ c, /** @type {Float64Array} */ from) => {
    const d = down[nodes[n]];
    return slot[d] >= 0 ? from[slot[d] * 3 + c] : dir[d * 3 + c];
  };
  for (let pass = 0; pass < 2; pass++) {
    const to = pos.slice();
    for (let n = 0; n < nodes.length; n++) {
      if (main[n] < 0 || isOutlet(nodes[n])) continue;
      for (let c = 0; c < 3; c++) to[n * 3 + c] = pos[n * 3 + c] * 0.5 + (pos[main[n] * 3 + c] + after(n, c, pos)) * 0.25;
    }
    pos = to;
  }

  // Bends: the same gentle shift for every point near a place, so rivers that meet still meet.
  const bend = createNoise3D(new Rng(seed).fork("river-bends"));
  /** @param {number[]} q unit direction, shifted in place */
  function meander(q) {
    const [x, y, z] = q;
    let ox = 0;
    let oy = 0;
    let oz = 0;
    for (const [wave, reach] of [[120, 17], [44, 7]]) {
      const f = R / wave;
      ox += bend(x * f, y * f, z * f) * reach;
      oy += bend(x * f + 41.3, y * f - 7.7, z * f + 12.9) * reach;
      oz += bend(x * f - 23.1, y * f + 31.7, z * f - 5.3) * reach;
    }
    q[0] = x + ox / R;
    q[1] = y + oy / R;
    q[2] = z + oz / R;
    const inv = 1 / Math.hypot(q[0], q[1], q[2]);
    q[0] *= inv;
    q[1] *= inv;
    q[2] *= inv;
    return q;
  }

  // Each step of a river is a run of points along a curve; the steps' own points come first in each run, and
  // a river that ends has one more, out in the sea or lake.
  /** @type {number[]} */
  const point = [];
  /** @type {number[]} */
  const next = [];
  /** @type {number[]} */
  const endsIn = [];
  /** @type {number[]} */
  const half = [];
  /** @type {number[]} */
  const carries = [];
  const first = new Int32Array(nodes.length);
  let made = 0;
  for (let n = 0; n < nodes.length; n++) {
    first[n] = made;
    made += PIECES;
  }
  const ends = [];
  const q = [0, 0, 0];
  for (let n = 0; n < nodes.length; n++) {
    const i = nodes[n];
    const d = slot[down[i]];
    const w0 = halfWidthOf(flow[i]);
    // A tributary keeps its own width to the join; a river widens towards its mouth.
    const w1 = d >= 0 ? (main[d] === n ? halfWidthOf(flow[down[i]]) : w0) : lakeOf[down[i]] >= 0 ? w0 * 1.15 : w0 * 1.7;
    for (let k = 0; k < PIECES; k++) {
      const t = k / PIECES;
      const t2 = t * t;
      const t3 = t2 * t;
      for (let c = 0; c < 3; c++) {
        const a = pos[n * 3 + c];
        const b = after(n, c, pos);
        // Tangents along the main stream at both ends, so tributaries sweep into it.
        const before = main[n] >= 0 ? pos[main[n] * 3 + c] : a;
        const beyond = d >= 0 ? after(d, c, pos) : b;
        const m0 = (b - before) * (main[n] >= 0 ? 0.5 : 0.9);
        const m1 = (beyond - (d >= 0 && main[d] >= 0 ? pos[main[d] * 3 + c] : a)) * 0.5;
        q[c] = (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b + (t3 - t2) * m1;
      }
      const inv = 1 / Math.hypot(q[0], q[1], q[2]);
      q[0] *= inv;
      q[1] *= inv;
      q[2] *= inv;
      point.push(...meander(q));
      // A spring starts as a trickle.
      half.push((w0 + (w1 - w0) * t) * (main[n] < 0 && !isOutlet(i) ? 0.25 + 0.75 * Math.min(1, t * 1.4) : 1));
      carries.push(flow[i]);
      next.push(first[n] + k + 1);
      endsIn.push(-1);
    }
    const last = first[n] + PIECES - 1;
    if (d >= 0) next[last] = first[d];
    else {
      next[last] = made + ends.length;
      ends.push({ at: down[i], half: w1, flow: flow[i] });
    }
  }
  for (const e of ends) {
    q[0] = dir[e.at * 3];
    q[1] = dir[e.at * 3 + 1];
    q[2] = dir[e.at * 3 + 2];
    point.push(...meander(q));
    half.push(e.half);
    carries.push(e.flow);
    next.push(-1);
    endsIn.push(isSea(e.at) ? -1 : lakeOf[e.at]);
  }

  // Heights. No river runs lower than the water it ends in, so first find that for each, against the stream.
  const total = next.length;
  /** Nodes in the order water passes them. @type {number[]} */
  const order = [];
  {
    const wait = incoming.slice();
    /** @type {number[]} */
    const ready = [];
    for (let n = 0; n < nodes.length; n++) if (!wait[n]) ready.push(n);
    // A lake's outlet waits for nothing: its water stands at the lake's level.
    for (let h = 0; h < ready.length; h++) {
      /** @type {number} */
      const n = ready[h];
      order.push(n);
      /** @type {number} */
      const d = slot[down[nodes[n]]];
      if (d >= 0 && !isOutlet(nodes[d]) && --wait[d] === 0) ready.push(d);
    }
  }
  const floor = new Float32Array(nodes.length);
  for (let k = order.length - 1; k >= 0; k--) {
    const n = order[k];
    const d = down[nodes[n]];
    floor[n] = isSea(d) ? 0 : lakeOf[d] >= 0 ? lakeLevel[lakeOf[d]] : floor[slot[d]];
  }
  const level = new Float32Array(total).fill(Infinity);
  for (const n of order) {
    const i = nodes[n];
    let run = level[first[n]];
    if (isOutlet(i)) run = lakeLevel[lakeOf[i]];
    let ground = 0;
    for (let k = 0; k < PIECES; k++) {
      const a = first[n] + k;
      // Every other point is close enough to follow the ground.
      if (!(k & 1)) ground = groundAt(point[a * 3], point[a * 3 + 1], point[a * 3 + 2]);
      run = Math.max(floor[n], Math.min(run, ground - 0.35 - 0.06 * half[a]));
      level[a] = run;
    }
    const to = next[first[n] + PIECES - 1];
    level[to] = Math.min(level[to], run);
    if (next[to] < 0) level[to] = floor[n];
  }

  // Lakes: a disc about each point under water, wider where the lake is broad.
  /** @type {number[]} */
  const disc = [];
  /** @type {number[]} */
  const discLake = [];
  for (const [l, lake] of lakes.entries()) {
    for (const i of lake.points) {
      disc.push(dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2], spacing * R * (lake.points.length > 1 ? 0.6 : 0.45));
      discLake.push(l);
    }
  }
  const shapes = {
    point: Float32Array.from(point),
    level,
    half: Float32Array.from(half),
    flow: Float32Array.from(carries),
    next: Int32Array.from(next),
    endsIn: Int32Array.from(endsIn),
    disc: Float32Array.from(disc),
    discLake: Int32Array.from(discLake),
    lakeLevel,
    lakeDepth,
    lakeOpen: Uint8Array.from(lakes, (l) => (l.outlet >= 0 ? 1 : 0)),
  };
  return { ...shapes, ...sortIntoCells(shapes, R) };
}

/**
 * Sort river pieces and lake discs into cells by where their shaping reaches, so a place looks only at its own.
 * @param {Pick<WaterShapes, "point" | "half" | "next" | "disc">} s
 * @param {number} R
 */
function sortIntoCells(s, R) {
  const cells = Math.max(8, Math.ceil(((Math.PI / 2) * R) / 50));
  const total = 6 * cells * cells;
  /** @type {number[][]} */
  const lists = new Array(total);
  const c = [0, 0, 0];
  /**
   * @param {number} id
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number} reach world units
   */
  function put(id, x, y, z, reach) {
    // Two tangents, then a grid of probes no further apart than the narrowest cell.
    const flat = Math.abs(y) < 0.9;
    let ax = flat ? z : 0;
    let ay = flat ? 0 : -z;
    let az = flat ? -x : y;
    const inv = 1 / Math.hypot(ax, ay, az);
    ax *= inv;
    ay *= inv;
    az *= inv;
    const bx = y * az - z * ay;
    const by = z * ax - x * az;
    const bz = x * ay - y * ax;
    const n = Math.ceil(reach / 30);
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const u = ((i / n) * reach) / R;
        const v = ((j / n) * reach) / R;
        toCubeCell(x + ax * u + bx * v, y + ay * u + by * v, z + az * u + bz * v, c);
        const a = Math.min(cells - 1, Math.floor(((c[1] + 1) / 2) * cells));
        const b = Math.min(cells - 1, Math.floor(((c[2] + 1) / 2) * cells));
        const k = (c[0] * cells + b) * cells + a;
        const list = (lists[k] ??= []);
        if (list[list.length - 1] !== id && !list.includes(id)) list.push(id);
      }
    }
  }
  for (let a = 0; a < s.next.length; a++) {
    const b = s.next[a];
    if (b < 0) continue;
    const mx = (s.point[a * 3] + s.point[b * 3]) / 2;
    const my = (s.point[a * 3 + 1] + s.point[b * 3 + 1]) / 2;
    const mz = (s.point[a * 3 + 2] + s.point[b * 3 + 2]) / 2;
    const len = Math.hypot(s.point[a * 3] - s.point[b * 3], s.point[a * 3 + 1] - s.point[b * 3 + 1], s.point[a * 3 + 2] - s.point[b * 3 + 2]) * R;
    put(a, mx, my, mz, REACH + Math.max(s.half[a], s.half[b]) + len / 2);
  }
  for (let d = 0; d < s.disc.length / 4; d++) put(-1 - d, s.disc[d * 4], s.disc[d * 4 + 1], s.disc[d * 4 + 2], s.disc[d * 4 + 3] + REACH);
  const start = new Int32Array(total + 1);
  for (let k = 0; k < total; k++) start[k + 1] = start[k] + (lists[k]?.length ?? 0);
  const item = new Int32Array(start[total]);
  for (let k = 0; k < total; k++) if (lists[k]) item.set(lists[k], start[k]);
  return { cells, start, item };
}

/** How sharply a lake's discs run together, world units. */
const MELT = 16;

/**
 * Reads the water near any place.
 * @param {WaterShapes} s
 * @param {string} seed
 * @param {number} R the body's radius
 */
export function createWaterReader(s, seed, R) {
  const shore = createNoise3D(new Rng(seed).fork("lake-shores"));
  const c = [0, 0, 0];
  // The lakes met in one cell: few, so a short list is searched.
  const lakeId = new Int32Array(16);
  const lakeSum = new Float64Array(16);
  const { cells, start, item, point, level, half, next, disc, discLake, lakeLevel, lakeDepth } = s;
  // Which way the water runs at each point: between the pieces before and after it, so it turns smoothly.
  const runs = new Float32Array(point.length);
  for (let a = 0; a < next.length; a++) {
    const b = next[a];
    if (b < 0) continue;
    const dx = point[b * 3] - point[a * 3];
    const dy = point[b * 3 + 1] - point[a * 3 + 1];
    const dz = point[b * 3 + 2] - point[a * 3 + 2];
    // The bigger stream has the more say where two meet.
    const w = (half[a] * half[a]) / (Math.hypot(dx, dy, dz) || 1);
    for (const p of [a, b]) {
      runs[p * 3] += dx * w;
      runs[p * 3 + 1] += dy * w;
      runs[p * 3 + 2] += dz * w;
    }
  }
  for (let a = 0; a < next.length; a++) {
    const inv = 1 / (Math.hypot(runs[a * 3], runs[a * 3 + 1], runs[a * 3 + 2]) || 1);
    for (let c = 0; c < 3; c++) runs[a * 3 + c] *= inv;
  }

  // Every water met near a place: its edge, level, the depth it would dig there, and which way it runs.
  let room = 64;
  let edges = new Float64Array(room);
  let ats = new Float64Array(room);
  let flows = new Float64Array(room * 3);
  let count = 0;
  /** How deep the bed is there. */
  let dug = 0;
  /**
   * @param {WaterNear} out keeps the nearest
   * @param {number} edge
   * @param {number} at
   * @param {number} half
   * @param {boolean} lake
   * @param {number} deep depth of its bed away from the edge
   * @param {number} steep how fast the bed falls to that
   */
  function meet(out, edge, at, half, lake, deep, steep) {
    if (count === room) {
      room *= 2;
      const grow = (/** @type {Float64Array} */ from) => {
        const to = new Float64Array(from.length * 2);
        to.set(from);
        return to;
      };
      edges = grow(edges);
      ats = grow(ats);
      flows = grow(flows);
    }
    edges[count] = edge;
    ats[count] = at;
    flows[count * 3] = flows[count * 3 + 1] = flows[count * 3 + 2] = 0;
    count++;
    if (edge < 0) dug = Math.max(dug, (deep + 0.15) * (1 - Math.exp(edge * steep)));
    if (edge >= out.edge) return;
    out.edge = edge;
    out.half = half;
    out.lake = lake;
  }

  /**
   * One water level for the place, and the ground it asks for. Where waters of different heights lie close, as
   * down a steep river or beside a lake, each shaping the ground by its own height had the lower cut away the
   * bank of the higher, whose water then stood in the air. So their heights are blended first, the nearest
   * having by far the most say, and the bed, the banks and the water's surface all go by the one that comes out.
   * @param {WaterNear} out
   */
  function settle(out) {
    if (!count) return;
    // The further from any, the more gently one gives way to the next.
    const soft = 1.2 + 0.3 * Math.max(0, out.edge);
    let sum = 0;
    let at = 0;
    for (let n = 0; n < count; n++) {
      // None comes into reach with a jump.
      const w = Math.exp((out.edge - edges[n]) / soft) * Math.min(1, (REACH - edges[n]) / 12);
      sum += w;
      at += w * ats[n];
      out.fx += w * flows[n * 3];
      out.fy += w * flows[n * 3 + 1];
      out.fz += w * flows[n * 3 + 2];
    }
    at /= sum;
    out.level = at;
    out.fx /= sum;
    out.fy /= sum;
    out.fz /= sum;
    const edge = out.edge;
    if (edge < 0) {
      out.most = at + 0.15 - dug;
      return;
    }
    // A valley's sides steepen towards the end of its reach, so even a deep cut meets the ground there.
    const far = Math.max(0, edge - 24);
    out.most = at + 0.15 + edge * 0.16 + edge * edge * 0.0125 + far * far * 0.2;
    out.least = at + 0.15 - Math.max(0, edge - 2.5) * 0.3;
  }

  return {
    shapes: s,
    /**
     * @param {WaterNear} out
     * @param {number} x unit direction
     * @param {number} y
     * @param {number} z
     */
    near(out, x, y, z) {
      out.edge = REACH;
      out.level = 0;
      out.half = 0;
      out.lake = false;
      out.fx = out.fy = out.fz = 0;
      out.least = -Infinity;
      out.most = Infinity;
      if (!cells) return out;
      count = 0;
      dug = 0;
      toCubeCell(x, y, z, c);
      const a = Math.min(cells - 1, Math.floor(((c[1] + 1) / 2) * cells));
      const b = Math.min(cells - 1, Math.floor(((c[2] + 1) / 2) * cells));
      const k = (c[0] * cells + b) * cells + a;
      const end = start[k + 1];
      let met = 0;
      for (let n = start[k]; n < end; n++) {
        const id = item[n];
        if (id < 0) {
          const d = (-1 - id) * 4;
          const dx = (x - disc[d]) * R;
          const dy = (y - disc[d + 1]) * R;
          const dz = (z - disc[d + 2]) * R;
          const e = Math.sqrt(dx * dx + dy * dy + dz * dz) - disc[d + 3];
          const l = discLake[d >> 2];
          let m = 0;
          while (m < met && lakeId[m] !== l) m++;
          if (m === met) {
            if (met === lakeId.length) continue;
            lakeId[met] = l;
            lakeSum[met++] = 0;
          }
          lakeSum[m] += Math.exp(-e / MELT);
          continue;
        }
        const to = next[id];
        const ax = point[id * 3];
        const ay = point[id * 3 + 1];
        const az = point[id * 3 + 2];
        const bx = point[to * 3] - ax;
        const by = point[to * 3 + 1] - ay;
        const bz = point[to * 3 + 2] - az;
        const len2 = bx * bx + by * by + bz * bz;
        let t = len2 > 0 ? ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = (x - ax - bx * t) * R;
        const dy = (y - ay - by * t) * R;
        const dz = (z - az - bz * t) * R;
        const w = half[id] + (half[to] - half[id]) * t;
        const edge = Math.sqrt(dx * dx + dy * dy + dz * dz) - w;
        if (edge >= REACH) continue;
        meet(out, edge, level[id] + (level[to] - level[id]) * t, w, false, 0.45 + 0.2 * w, 2.2 / w);
        for (let q = 0; q < 3; q++) flows[count * 3 - 3 + q] = runs[id * 3 + q] + (runs[to * 3 + q] - runs[id * 3 + q]) * t;
      }
      for (let m = 0; m < met; m++) {
        const l = lakeId[m];
        // Shores wander in and out of the smooth outline.
        const f = R / 60;
        const g = R / 17;
        const edge = -MELT * Math.log(lakeSum[m]) + shore(x * f, y * f, z * f) * 8 + shore(x * g, y * g, z * g) * 1.8;
        if (edge >= REACH) continue;
        meet(out, edge, lakeLevel[l], 40, true, lakeDepth[l], 0.055);
      }
      settle(out);
      return out;
    },
  };
}

