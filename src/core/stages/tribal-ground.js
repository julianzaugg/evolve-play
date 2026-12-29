// @ts-check
// The valley a Tribal stage is played in: the Creature stage's flat chart, wider, with the land's sites on it
// (`resources.js`), places for the camps, and ways round water. A way is a field of steps to one place, worked out when
// first asked for and remembered, so walking only looks up which way is nearer. Pure and deterministic.

import { laidByAs } from "../people/goods.js";
import { createResources, SITES } from "../people/resources.js";
import { createNoise3D } from "../noise.js";
import { ROCK } from "../solids.js";
import { emptySample } from "../world.js";
import { chooseSite, createGround } from "./creature-ground.js";
import { createWoods } from "./tribal-woods.js";

/** @typedef {import("../rng.js").Rng} Rng */

/** How far the valley reaches from its middle, metres. */
export const VALLEY = 230;
/** Edge of the squares ways are found by, metres. */
export const STEP = 4;
/** Ways remembered. */
const WAYS = 72;
/** How many times slower water is to cross on a raft, by wading and by swimming, and how much a square full of trunks holds one up. */
const AFLOAT = 1.7;
const WADED = 1.5;
const SWUM = 3.6;
/** Water this deep is swum by most, and floats a raft, metres. */
export const DEEP = 0.28;
const THICKET = 0.22;
/** Valleys looked at. */
const TRIES = 5;
/** Belts of the planet a valley may be looked for in, how far from the equator, 0 to 1 at a pole. @type {Readonly<Record<string, readonly [number, number]>>} */
export const BELTS = Object.freeze({ hot: [0, 0.3], mild: [0.38, 0.56], cold: [0.57, 0.69] });
/** Camps in a valley at the beginning, and how far apart they stand at least, metres. */
export const CAMPS = 4;
const APART = 105;
/** A camp has berries and stone this near, metres, or they are found for it. */
const HANDY = 34;

/** How much more a site holds where its good lies thickest, and how much less across from there: berries never fail anybody. @type {Readonly<Record<string, readonly [number, number]>>} */
const SIDES = Object.freeze({ outcrop: [1.3, 0.75], soil: [0.45, 0.3], berries: [0.4, 0.1] });
/** Edge of the squares the earth is judged by, metres. */
const PLOT = 6;
/** Trees felled before the ways are worked out anew: till then they are only a little longer than they need be. */
const FELLED = 12;
/** How far from the middle of the valley it tells in full, metres. */
const FULLY = 105;

/**
 * @typedef {object} Site
 * @property {number} id its place in the list
 * @property {string} kind one of SITES
 * @property {number} x chart
 * @property {number} y
 * @property {number} rich
 * @property {number} stock loads it has now
 * @property {number} holds and when full
 * @property {{ kind: string, x: number, y: number, stock: number, holds: number } | null} deep the open water before a fishing bank, for canoes
 */

/** @param {import("../flora.js").Flora} flora @param {import("../solids.js").Solids | null} solids @param {Rng} rng @param {import("./creature-ground.js").Site} [given] @param {readonly [number, number]} [belt] how far from the equator to look, 0 to 1 at a pole @param {readonly number[] | null} [near] a unit direction to stay by: where the people come from */
export function createValley(flora, solids, rng, given, belt, near = null) {
  const resources = createResources(flora);
  const { site, found } = given ? { site: given, found: resources.near(given.dir, VALLEY - 6) } : chooseValley(flora, resources, rng.fork("valley"), belt, near);
  const ground = createGround(flora, solids, site, VALLEY);
  const { size, chart } = ground;
  const half = size / 2;
  const cols = Math.ceil(size / STEP);
  /** What a square costs to cross on foot and afloat; Infinity where it cannot be crossed. */
  const foot = new Float32Array(cols * cols).fill(Infinity);
  const raft = new Float32Array(cols * cols).fill(Infinity);
  const dir = [0, 0, 0];
  for (let j = 0; j < cols; j++) {
    for (let i = 0; i < cols; i++) {
      const [x, y] = [(i + 0.5) * STEP, (j + 0.5) * STEP];
      if (Math.hypot(x - half, y - half) > VALLEY - 3) continue;
      const c = j * cols + i;
      if (ground.isOpen(x, y)) foot[c] = raft[c] = 1;
      else {
        if (ground.canCross(x, y)) foot[c] = ground.depthAt(x, y) < DEEP ? WADED : SWUM;
        raft[c] = foot[c];
        chart.toDir(x, y, dir);
        // The open sea stays shut.
        if (flora.surface.elevation(dir[0], dir[1], dir[2], 8) > -0.012) raft[c] = Math.min(raft[c], AFLOAT);
      }
    }
  }
  const { solids: T } = ground;
  /** What each square costs with nothing standing in it. */
  const bare = Float32Array.from(foot);
  for (let k = 0; k < T.count; k++) {
    const c = Math.floor(T.y[k] / STEP) * cols + Math.floor(T.x[k] / STEP);
    if (foot[c] < 4) foot[c] = raft[c] = foot[c] + THICKET + T.radius[k] * 0.5;
  }
  let felled = 0;
  /** A square is easier to cross once a tree in it is gone. @param {number} x @param {number} y */
  function easier(x, y) {
    const c = cellAt(x, y);
    if (bare[c] !== 1) return;
    let cost = 1;
    for (let k = 0; k < T.count; k++) if (T.radius[k] > 0 && cellAt(T.x[k], T.y[k]) === c && cost < 4) cost += THICKET + T.radius[k] * 0.5;
    foot[c] = raft[c] = cost;
    if (++felled % FELLED === 0) ways.clear();
  }

  /** Whether one can go all along a line, with room to either side. @param {number} x @param {number} y @param {number} tx @param {number} ty */
  function openAlong(x, y, tx, ty) {
    const d = Math.hypot(tx - x, ty - y) || 1;
    const [ox, oy] = [(-(ty - y) / d) * 0.45, ((tx - x) / d) * 0.45];
    const n = Math.ceil(d / 0.7);
    for (let k = 0; k <= n; k++) {
      const [px, py] = [x + ((tx - x) * k) / n, y + ((ty - y) * k) / n];
      if (!ground.canCross(px + ox, py + oy) || !ground.canCross(px - ox, py - oy)) return false;
    }
    return true;
  }
  /** The eight squares round one. */
  const ROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  /** Which of them can be walked to from each square, a bit for each: only where one can really go between. */
  const steps = new Uint8Array(cols * cols);
  for (let j = 1; j < cols - 1; j++) {
    for (let i = 1; i < cols - 1; i++) {
      const c = j * cols + i;
      if (foot[c] === Infinity) continue;
      ROUND.forEach(([a, b], k) => {
        if (foot[c + b * cols + a] < Infinity && openAlong((i + 0.5) * STEP, (j + 0.5) * STEP, (i + a + 0.5) * STEP, (j + b + 0.5) * STEP)) steps[c] |= 1 << k;
      });
    }
  }
  /** Whether one can go from a square to the k-th round it. @param {number} c @param {number} k @param {boolean} afloat */
  const leads = (c, k, afloat) => (afloat ? raft[c + ROUND[k][1] * cols + ROUND[k][0]] < Infinity : (steps[c] & (1 << k)) !== 0);

  const cellAt = (/** @type {number} */ x, /** @type {number} */ y) => Math.max(0, Math.min(cols - 1, Math.floor(y / STEP))) * cols + Math.max(0, Math.min(cols - 1, Math.floor(x / STEP)));

  /** @type {Map<number, Float32Array>} */
  const ways = new Map();
  const heap = new Heap(cols * cols * 4);

  /** How far every square is from a place, in squares of open ground. @param {number} to a square @param {boolean} afloat */
  function wayTo(to, afloat) {
    const key = to * 2 + (afloat ? 1 : 0);
    const known = ways.get(key);
    if (known) {
      // Kept longest that was asked for last.
      ways.delete(key);
      ways.set(key, known);
      return known;
    }
    const cost = afloat ? raft : foot;
    const far = new Float32Array(cols * cols).fill(Infinity);
    heap.clear();
    far[to] = 0;
    if (cost[to] < Infinity) heap.push(to, 0);
    // A place on the very edge of the water is come to from the squares round it.
    else for (const [a, b] of ROUND) {
      const q = to + b * cols + a;
      if (!(cost[q] < Infinity)) continue;
      far[q] = Math.hypot(a, b);
      heap.push(q, far[q]);
    }
    while (heap.size) {
      const c = heap.pop();
      const at = far[c];
      if (heap.popped > at + 1e-4) continue;
      for (let k = 0; k < 8; k++) {
        if (!leads(c, k, afloat)) continue;
        const q = c + ROUND[k][1] * cols + ROUND[k][0];
        const next = at + cost[q] * (ROUND[k][0] && ROUND[k][1] ? Math.SQRT2 : 1);
        if (next >= far[q] - 1e-4) continue;
        far[q] = next;
        heap.push(q, next);
      }
    }
    if (ways.size >= WAYS) ways.delete(/** @type {number} */ (ways.keys().next().value));
    ways.set(key, far);
    return far;
  }

  /** Whether one can walk straight there. @param {number} x @param {number} y @param {number} tx @param {number} ty @param {boolean} afloat */
  function straight(x, y, tx, ty, afloat) {
    const d = Math.hypot(tx - x, ty - y);
    const n = Math.ceil(d / 0.7);
    for (let k = 1; k < n; k++) {
      const [px, py] = [x + ((tx - x) * k) / n, y + ((ty - y) * k) / n];
      if (!ground.canCross(px, py) && !(afloat && raft[cellAt(px, py)] < Infinity)) return false;
    }
    return true;
  }

  /**
   * Where to walk next on the way to a place; written to `out`. False when there is no way.
   * @param {number} x @param {number} y @param {number} tx @param {number} ty @param {boolean} afloat @param {Float64Array} out
   */
  function towards(x, y, tx, ty, afloat, out) {
    out[0] = tx;
    out[1] = ty;
    const d2 = (tx - x) ** 2 + (ty - y) ** 2;
    if (d2 < 100 && straight(x, y, tx, ty, afloat)) return true;
    const cost = afloat ? raft : foot;
    const far = wayTo(cellAt(tx, ty), afloat);
    const from = cellAt(x, y);
    let c = from;
    // Up to three squares ahead, as far as one can go straight, so the path is not walked square by square.
    let went = 0;
    for (let k = 0; k < 3; k++) {
      let best = c;
      // Pushed onto a square that cannot be crossed, any way off it will do.
      let least = far[c];
      for (let q = 0; q < 8; q++) {
        const to = c + ROUND[q][1] * cols + ROUND[q][0];
        if (to < 0 || to >= far.length || (least < Infinity && c !== from && !leads(c, q, afloat))) continue;
        if (c === from && cost[c] < Infinity && !leads(c, q, afloat)) continue;
        if (far[to] < least) [least, best] = [far[to], to];
      }
      if (best === c) break;
      const [bx, by] = [((best % cols) + 0.5) * STEP, (Math.floor(best / cols) + 0.5) * STEP];
      if (went && !straight(x, y, bx, by, afloat)) break;
      c = best;
      went++;
    }
    if (!went) return far[from] === 0;
    const [cx, cy] = [((c % cols) + 0.5) * STEP, (Math.floor(c / cols) + 0.5) * STEP];
    if (went === 1 && !straight(x, y, cx, cy, afloat)) {
      // Round the corner by the middle of the square one stands on.
      const [mx, my] = [((from % cols) + 0.5) * STEP, (Math.floor(from / cols) + 0.5) * STEP];
      if (Math.hypot(mx - x, my - y) > 0.5) {
        out[0] = mx;
        out[1] = my;
        return true;
      }
    }
    if (far[c] > 0) {
      out[0] = cx;
      out[1] = cy;
    }
    return true;
  }

  /** Steps from one place to another, metres of open ground; Infinity when there is no way. @param {number} x @param {number} y @param {number} tx @param {number} ty @param {boolean} [afloat] */
  const pathLength = (x, y, tx, ty, afloat = false) => wayTo(cellAt(tx, ty), afloat)[cellAt(x, y)] * STEP;
  /** Whether that is water too deep to stand in, but not the open sea. @param {number} x @param {number} y */
  const isWater = (x, y) => !ground.isOpen(x, y) && ground.depthAt(x, y) >= DEEP && raft[cellAt(x, y)] < Infinity;

  /** Whether there is water to drink: a river's or a lake's, which lies above the sea. @param {number} x @param {number} y */
  const isFresh = (x, y) => ground.depthAt(x, y) > 0.05 && ground.heightAt(x, y) + ground.depthAt(x, y) > 0.05;
  /** The dry bank of the nearest water to drink within so many metres, or null. @param {number} x @param {number} y @param {number} reach @returns {{ x: number, y: number } | null} */
  function bankBy(x, y, reach) {
    for (let d = 2; d <= reach; d += 2) {
      const n = Math.max(8, Math.round(d * 1.6));
      for (let k = 0; k < n; k++) {
        const [c, s] = [Math.cos((k / n) * Math.PI * 2), Math.sin((k / n) * Math.PI * 2)];
        if (!isFresh(x + c * d, y + s * d)) continue;
        for (let back = d - 2; back >= 0; back -= 1) if (ground.isOpen(x + c * back, y + s * back)) return { x: x + c * back, y: y + s * back };
      }
    }
    return null;
  }
  /** Metres to the nearest water to drink, 200 for any further off. @param {number} x @param {number} y */
  function toWater(x, y) {
    const b = bankBy(x, y, 200);
    return b ? Math.hypot(b.x - x, b.y - y) : 200;
  }

  /** How steep the ground is across so many metres. @param {number} x @param {number} y @param {number} r */
  function steep(x, y, r) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < 8; k++) {
      const h = ground.heightAt(x + Math.cos(k * 0.785) * r, y + Math.sin(k * 0.785) * r);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return (hi - lo) / (2 * r);
  }

  /** Whether something so wide can stand there: dry, level enough and nothing in it. @param {number} x @param {number} y @param {number} r @param {boolean} [felling] whether plants would be cleared away first: then only rock is in the way */
  function clearFor(x, y, r, felling = false) {
    if (Math.hypot(x - half, y - half) > VALLEY - 8) return false;
    for (let k = 0; k < 8; k++) if (!ground.isOpen(x + Math.cos(k * 0.785) * r, y + Math.sin(k * 0.785) * r)) return false;
    if (!ground.isOpen(x, y) || foot[cellAt(x, y)] === Infinity || steep(x, y, r) > 0.36) return false;
    for (let k = 0; k < T.count; k++) if ((!felling || T.plant[k] === ROCK) && Math.hypot(T.x[k] - x, T.y[k] - y) < r + T.radius[k]) return false;
    return true;
  }

  /** Open water within a short paddle of a shore, or null where there is only a stream. @param {number} x @param {number} y */
  function deepBy(x, y) {
    let best = null;
    let most = 0;
    for (let k = 0; k < 16; k++) {
      const a = k * 0.3927;
      for (let d = 8; d <= 26; d += 3) {
        const [px, py] = [x + Math.cos(a) * d, y + Math.sin(a) * d];
        let wet = 0;
        for (const [q, r] of [...ROUND, [0, 0]]) if (isWater(px + q * STEP, py + r * STEP)) wet++;
        const worth = wet - Math.abs(d - 15) * 0.06;
        if (wet >= 8 && worth > most) [most, best] = [worth, { x: px, y: py }];
      }
    }
    return best && pathLength(best.x, best.y, x, y, true) < 60 ? best : null;
  }

  // The land has sides: stone lies thickest one way, wood another and good earth a third, and each is thin across from
  // there. So camps need what others have, and it pays to know where things lie.
  const lie = rng.fork("lie");
  const first = lie.next() * Math.PI * 2;
  const ways3 = lie.next() < 0.5 ? 1 : -1;
  /** Which way each good lies thickest, radians. @type {Record<string, number>} */
  const grain = { stone: first, wood: first + (ways3 * Math.PI * 2) / 3, food: first - (ways3 * Math.PI * 2) / 3 };
  /** How rich the land is in what a site gives, against the middle of the valley. @param {string} kind @param {number} x @param {number} y */
  function lies(kind, x, y) {
    const much = SIDES[kind];
    if (!much) return 1;
    const c = Math.cos(Math.atan2(y - half, x - half) - grain[laidByAs(SITES[kind].good)]) * Math.min(1, Math.hypot(x - half, y - half) / FULLY);
    return 1 + c * (c > 0 ? much[0] : much[1]);
  }

  /** @type {Site[]} */
  const sites = [];
  /** @param {string} kind @param {number} x @param {number} y @param {number} rich */
  function addSite(kind, x, y, rich) {
    rich *= lies(kind, x, y);
    const holds = SITES[kind].holds * rich;
    const deep = kind === "fishing" ? deepBy(x, y) : null;
    const far = 330 * rich;
    /** @type {Site} */
    const s = { id: sites.length, kind, x, y, rich, stock: holds, holds, deep: deep && { kind, ...deep, stock: far, holds: far } };
    sites.push(s);
    return s;
  }
  /** Where trees stand thick and where the earth is good: nothing is built on them as such. @type {{ kind: string, x: number, y: number, rich: number }[]} */
  const stands = [];
  const p = [0, 0];
  for (const f of found) {
    chart.fromDir(f.dir[0], f.dir[1], f.dir[2], p);
    if (!ground.isOpen(p[0], p[1])) continue;
    if (f.kind === "grove" || f.kind === "soil") stands.push({ kind: f.kind, x: p[0], y: p[1], rich: f.rich * lies(f.kind, p[0], p[1]) });
    else addSite(f.kind, p[0], p[1], f.rich);
  }

  const homes = chooseHomes();
  /** Places for the camps: level, open, with much about them, all in reach of the first on foot. */
  function chooseHomes() {
    const r = rng.fork("homes");
    /** @type {{ x: number, y: number, worth: number }[]} */
    const spots = [];
    for (let k = 0; k < 900; k++) {
      const a = r.next() * Math.PI * 2;
      const d = Math.sqrt(r.next()) * (VALLEY - 45);
      const [x, y] = [half + Math.cos(a) * d, half + Math.sin(a) * d];
      if (!clearFor(x, y, 5) || steep(x, y, 8) > 0.2) continue;
      let worth = r.next() * 0.6;
      /** @type {Record<string, number>} */
      const has = {};
      for (const s of [...sites, ...stands]) {
        const far = Math.hypot(s.x - x, s.y - y);
        if (SITES[s.kind].needs in { metal: 1, iron: 1, steam: 1, engines: 1 } || far > 90 || far < 9) continue;
        has[s.kind] = (has[s.kind] ?? 0) + (1 - far / 100) * s.rich;
      }
      for (const v of Object.values(has)) worth += Math.min(1.2, v);
      // Room to build round it.
      let room = 0;
      for (let q = 0; q < 12; q++) if (clearFor(x + Math.cos(q * 0.524) * 7, y + Math.sin(q * 0.524) * 7, 1.6)) room++;
      spots.push({ x, y, worth: worth + room * 0.12 });
    }
    spots.sort((a, b) => b.worth - a.worth);
    /** @type {{ x: number, y: number }[]} */
    let best = [];
    // A good place cut off by water has no neighbours: the first is one of the best from which others can be walked to.
    for (const first of spots.slice(0, 40)) {
      const out = [{ x: first.x, y: first.y }];
      for (let apart = APART; out.length < CAMPS && apart > 60; apart -= 15) {
        for (const s of spots) {
          if (out.length >= CAMPS) break;
          if (out.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < apart) || pathLength(s.x, s.y, first.x, first.y) > 3 * VALLEY) continue;
          out.push({ x: s.x, y: s.y });
        }
      }
      if (out.length > best.length) best = out;
      if (best.length >= CAMPS) break;
    }
    return best.length ? best : [{ x: half, y: half }];
  }

  // Nobody is stuck at the start: what a camp needs and has not near, it finds close by.
  const find = rng.fork("handy");
  for (const h of homes) {
    for (const [kind, near] of /** @type {const} */ ([["berries", 15], ["outcrop", 22], ["berries", 26], ["game", 36]])) {
      const reach = Math.max(HANDY, near * 1.7);
      const have = sites.filter((s) => s.kind === kind && Math.hypot(s.x - h.x, s.y - h.y) < reach && pathLength(h.x, h.y, s.x, s.y) < reach * 1.8).length;
      if (have >= (near === 26 ? 2 : 1)) continue;
      for (let k = 0; k < 80; k++) {
        const a = find.next() * Math.PI * 2;
        const d = near + find.next() * 0.3 * k;
        const [x, y] = [h.x + Math.cos(a) * d, h.y + Math.sin(a) * d];
        if (!clearFor(x, y, 1.6) || sites.some((s) => Math.hypot(s.x - x, s.y - y) < 9) || pathLength(h.x, h.y, x, y) > d * 2) continue;
        addSite(kind, x, y, 0.9);
        break;
      }
    }
  }

  const woods = createWoods(flora, ground, VALLEY - 6);
  homes.forEach((h, k) => woods.plant(h, find.fork(`young${k}`), (x, y) => clearFor(x, y, 0.8) && !sites.some((s) => Math.hypot(s.x - x, s.y - y) < 6)));

  // How good the earth is, by the square: from what the planet says of it, how near fresh water lies, and a grain of its
  // own, so that two places a little way apart are not alike.
  const plots = Math.ceil(size / PLOT);
  const soil = new Float32Array(plots * plots);
  {
    const sample = emptySample();
    const lumps = createNoise3D(rng.fork("soil"));
    /** @type {number[]} */
    const wet = [];
    for (let c = 0; c < soil.length; c++) if (isFresh(((c % plots) + 0.5) * PLOT, (Math.floor(c / plots) + 0.5) * PLOT)) wet.push(c);
    for (let c = 0; c < soil.length; c++) {
      const [x, y] = [((c % plots) + 0.5) * PLOT, (Math.floor(c / plots) + 0.5) * PLOT];
      if (Math.hypot(x - half, y - half) > VALLEY || !ground.isOpen(x, y)) continue;
      chart.toDir(x, y, dir);
      flora.surface.climateInto(sample, dir[0], dir[1], dir[2], Math.max(0, flora.surface.elevation(dir[0], dir[1], dir[2], 8)));
      const good = Math.max(0, Math.min(1, sample.nutrients * 1.3)) * Math.max(0, Math.min(1, sample.moisture * 1.5));
      let far = 45;
      for (const w of wet) far = Math.min(far, Math.hypot((w % plots) - (c % plots), Math.floor(w / plots) - Math.floor(c / plots)) * PLOT);
      soil[c] = Math.min(1.5, (0.2 + 0.6 * good + 0.32 * (1 - far / 45) + 0.34 * lumps(x / 34, y / 34, 0)) * lies("soil", x, y));
    }
  }
  /** How good the earth is at a place: 1 is good, 1.5 the best there is, 0 where nothing grows. @param {number} x @param {number} y */
  function soilAt(x, y) {
    const [u, v] = [Math.max(0, Math.min(plots - 1.001, x / PLOT - 0.5)), Math.max(0, Math.min(plots - 1.001, y / PLOT - 0.5))];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b, c] = [u - i, v - j, j * plots + i];
    return Math.max(0, (soil[c] * (1 - a) + soil[c + 1] * a) * (1 - b) + (soil[c + plots] * (1 - a) + soil[c + plots + 1] * a) * b);
  }

  return { ground, sites, stands, woods, soilAt, easier, homes, grain, resources, half, towards, pathLength, isWater, bankBy, toWater, steep, clearFor, cellAt };
}

/** @typedef {ReturnType<typeof createValley>} Valley */

/** The best of a few green places, by how much of everything a tribe lives on lies there. @param {import("../flora.js").Flora} flora @param {import("../people/resources.js").Resources} resources @param {Rng} rng @param {readonly [number, number]} [belt] @param {readonly number[] | null} [near] */
function chooseValley(flora, resources, rng, belt, near = null) {
  let best = null;
  let most = -1;
  for (let k = 0; k < TRIES; k++) {
    const site = chooseSite(flora, rng.fork(`try${k}`), belt, near);
    const found = resources.near(site.dir, VALLEY - 6);
    /** @type {Record<string, number>} */
    const has = {};
    for (const s of found) has[s.kind] = (has[s.kind] ?? 0) + 1;
    let worth = 0;
    // Some of everything beats much of one; what later ages will want counts a little.
    for (const kind of Object.keys(SITES)) worth += Math.min(6, has[kind] ?? 0) ** 0.6 * (SITES[kind].good === "metal" || SITES[kind].good === "fuel" ? 0.6 : 1);
    if (worth > most) [most, best] = [worth, { site, found }];
  }
  return /** @type {{ site: import("./creature-ground.js").Site, found: import("../people/resources.js").Found[] }} */ (best);
}

/** A heap of squares by how far they are. */
class Heap {
  /** @param {number} room */
  constructor(room) {
    this.item = new Int32Array(room);
    this.at = new Float32Array(room);
    this.size = 0;
    /** How far the last one taken was. */
    this.popped = 0;
  }

  clear() {
    this.size = 0;
  }

  /** @param {number} item @param {number} at */
  push(item, at) {
    let k = this.size++;
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (this.at[up] <= at) break;
      this.item[k] = this.item[up];
      this.at[k] = this.at[up];
      k = up;
    }
    this.item[k] = item;
    this.at[k] = at;
  }

  pop() {
    const out = this.item[0];
    this.popped = this.at[0];
    const n = --this.size;
    const item = this.item[n];
    const at = this.at[n];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= n) break;
      if (c + 1 < n && this.at[c + 1] < this.at[c]) c++;
      if (this.at[c] >= at) break;
      this.item[k] = this.item[c];
      this.at[k] = this.at[c];
      k = c;
    }
    this.item[k] = item;
    this.at[k] = at;
    return out;
  }
}
