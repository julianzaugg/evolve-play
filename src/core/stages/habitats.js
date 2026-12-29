// @ts-check
// The tide pool's habitats: a map of large regions, each a different place with its own pressures, so the
// pool is somewhere rather than one stretch of water. Open water, where blooms well up and the floor falls
// away; a reef of packed boulders whose crevices shelter small cells; a sunlit weed bed whose strands
// tangle big bodies while small cells slip through; a field of hot vents; and calm sand flats where what
// the currents carry settles out. The map only sets the physics of each place (light, nutrients, drag,
// calm water, where rocks and vents stand); which species live where is left to selection.
// Everything comes from the seed. See docs/design/cell-ecology.md, "Habitats".

import { createNoise2D, fbm } from "../noise.js";
import { wrapCoord, wrapDelta } from "../spatial.js";

/** @typedef {import("../rng.js").Rng} Rng */

/** The kinds of place, as indices into every per-kind table below. */
export const HABITAT = Object.freeze({ open: 0, reef: 1, weed: 2, vents: 3, sand: 4 });
/** Habitat keys by index, for renderers and the HUD. */
export const HABITAT_KEYS = Object.freeze(["open", "reef", "weed", "vents", "sand"]);
export const HABITAT_KINDS = HABITAT_KEYS.length;

/** Roughly how wide a region is, in world units: about half a minute's swim for a small cell, and three
 * to four screens across at the Large tier, so a place is crossed rather than glimpsed. */
const REGION_SIZE = 336;
/** How many regions of each kind a pool of 15 has, before open water takes the rest. Scaled to the pool. */
const REGION_SHARE = Object.freeze({ reef: 3, weed: 3, sand: 3, vents: 1 });
/** Open water's regions reach this much further than the others' (an additively weighted map), so it stays
 * the pool's common ground and the other places stand out in it. */
const OPEN_REACH = 60;
/** How far region borders wander from straight lines, in world units, and over what distance they wind. */
const BORDER_WARP = 90;
const BORDER_SCALE = 1 / 280;
/** Width of the blend across a border, in world units: places shade into each other over about twice this. */
const BORDER_BLEND = 24;
/** Side of the grid cells the map is kept on, in world units, near enough: sized to divide the pool. */
const HABITAT_CELL = 30;

/**
 * Light added in each kind of place (0 open, reef, weed, vents, sand), before rocks shade it: the weed bed
 * and the sand flats are sunlit shallows, the reef and the vents' mineral murk dimmer.
 */
export const HABITAT_LIGHT = Object.freeze([0, -0.08, 0.22, -0.12, 0.12]);
/**
 * Multiple of the pool's nutrients in each kind of place: the weed bed is rich, the sand flats are washed
 * clean and poor (their food is what the water brings and drops).
 */
export const HABITAT_NUTRIENTS = Object.freeze([1, 1, 1.2, 1, 0.55]);
/**
 * Extra drag a body feels deep in a weed bed when it is big enough to tangle in the strands: a big colony or
 * a giant swims at about 1 / (1 + 0.8) of its speed there. Ordinary cells and small rosettes, up to
 * `WEED_SLIP`, slip between the strands untouched; drag reaches its full value at `WEED_TANGLE`. With the
 * strands catching bodies from radius 8 (Medium cells up), wild colonies fell from about 250 to 200 cells
 * over 32 pools, since cells big enough to bond were slowed where they grow; from 16 they held at about 260
 * (docs/log/2026-12-15-cell-habitats.md).
 */
export const WEED_DRAG = 0.8;
/** Radius up to which a body slips between a weed bed's strands: a lone cell short of a giant, or a pair. */
export const WEED_SLIP = 16;
/** Radius from which a body tangles in a weed bed's strands at full drag: a giant, or a colony of several. */
export const WEED_TANGLE = 34;
/**
 * Share of the currents a sand flat stills: the water slows over the flats, so what it carries (algae,
 * meat, gene fragments, toxin) drifts in and settles there, as fine matter settles out of slack water.
 */
export const SAND_CALM = 0.75;

export class Habitats {
  /**
   * @param {Rng} rng the terrain's `habitats` stream
   * @param {number} width
   * @param {number} height
   * @param {{ enabled?: boolean, reefs?: boolean, vents?: boolean }} [options] `enabled: false` makes the
   *   whole pool open water (tests that isolate a mechanic); `reefs`/`vents` false drop those places
   */
  constructor(rng, width, height, options = {}) {
    const { enabled = true, reefs = true, vents = true } = options;
    this.width = width;
    this.height = height;

    // Region centres on a jittered grid, so places are spread over the pool but not in rows.
    const cols = Math.max(2, Math.round(width / REGION_SIZE));
    const rows = Math.max(2, Math.round(height / REGION_SIZE));
    const cw = width / cols;
    const ch = height / rows;
    /** @type {number[]} */
    const sx = [];
    /** @type {number[]} */
    const sy = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        sx.push(wrapCoord((c + 0.5 + rng.range(-0.35, 0.35)) * cw, width));
        sy.push(wrapCoord((r + 0.5 + rng.range(-0.35, 0.35)) * ch, height));
      }
    }
    const n = sx.length;
    // Each region's kind, dealt from a shuffled deck scaled to the number of regions.
    const scale = n / 15;
    /** @type {number[]} */
    const deck = [];
    const deal = (/** @type {number} */ kind, /** @type {number} */ count) => {
      for (let k = 0; k < Math.max(1, Math.round(count * scale)); k++) deck.push(kind);
    };
    if (enabled) {
      if (reefs) deal(HABITAT.reef, REGION_SHARE.reef);
      deal(HABITAT.weed, REGION_SHARE.weed);
      deal(HABITAT.sand, REGION_SHARE.sand);
      if (vents) deck.push(HABITAT.vents);
    }
    while (deck.length < n) deck.push(HABITAT.open);
    deck.length = n;
    for (let k = n - 1; k > 0; k--) {
      const j = rng.int(0, k + 1);
      [deck[k], deck[j]] = [deck[j], deck[k]];
    }
    this.regionCount = n;
    this.regionX = Float64Array.from(sx);
    this.regionY = Float64Array.from(sy);
    /** Each region's kind (see `HABITAT`). */
    this.regionKind = Uint8Array.from(deck);

    // The map: per grid cell, how much of each kind of place it is (summing to 1), its main kind and region.
    this.cols = Math.max(1, Math.round(width / HABITAT_CELL));
    this.rows = Math.max(1, Math.round(height / HABITAT_CELL));
    this.cellW = width / this.cols;
    this.cellH = height / this.rows;
    const cells = this.cols * this.rows;
    /** Weight of each kind per cell, kind-major: `weights[kind * cells + cell]`. */
    this.weights = new Float32Array(HABITAT_KINDS * cells);
    this.kind = new Uint8Array(cells);
    this.region = new Uint16Array(cells);
    const noiseX = createNoise2D(rng.fork("warp-x"));
    const noiseY = createNoise2D(rng.fork("warp-y"));
    /** Tileable border warp: blend offset copies, as the light and nutrient fields do. */
    const warp = (/** @type {ReturnType<typeof createNoise2D>} */ noise, /** @type {number} */ x, /** @type {number} */ y) => {
      const u = x / width;
      const v = y / height;
      /** @param {number} px @param {number} py */
      const s = (px, py) => fbm(noise, px * BORDER_SCALE, py * BORDER_SCALE, { octaves: 3 });
      return s(x, y) * (1 - u) * (1 - v) + s(x - width, y) * u * (1 - v) + s(x, y - height) * (1 - u) * v + s(x - width, y - height) * u * v;
    };
    const nearest = new Float64Array(HABITAT_KINDS);
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const cell = row * this.cols + col;
        const x0 = (col + 0.5) * this.cellW;
        const y0 = (row + 0.5) * this.cellH;
        const x = x0 + BORDER_WARP * warp(noiseX, x0, y0);
        const y = y0 + BORDER_WARP * warp(noiseY, x0, y0);
        nearest.fill(Infinity);
        let best = Infinity;
        let bestRegion = 0;
        for (let g = 0; g < n; g++) {
          const d = Math.hypot(wrapDelta(x - sx[g], width), wrapDelta(y - sy[g], height)) - (deck[g] === HABITAT.open ? OPEN_REACH : 0);
          if (d < nearest[deck[g]]) nearest[deck[g]] = d;
          if (d < best) {
            best = d;
            bestRegion = g;
          }
        }
        let sum = 0;
        for (let k = 0; k < HABITAT_KINDS; k++) {
          const w = nearest[k] === Infinity ? 0 : Math.exp(-(nearest[k] - best) / BORDER_BLEND);
          this.weights[k * cells + cell] = w;
          sum += w;
        }
        for (let k = 0; k < HABITAT_KINDS; k++) this.weights[k * cells + cell] /= sum;
        this.kind[cell] = deck[bestRegion];
        this.region[cell] = bestRegion;
      }
    }
  }

  /**
   * The grid cell a point falls in.
   * @param {number} x
   * @param {number} y
   */
  cellAt(x, y) {
    const col = Math.floor(wrapCoord(x, this.width) / this.cellW) % this.cols;
    const row = Math.floor(wrapCoord(y, this.height) / this.cellH) % this.rows;
    return row * this.cols + col;
  }

  /**
   * The kind of place a point is in (see `HABITAT`): the region it belongs to.
   * @param {number} x
   * @param {number} y
   */
  kindAt(x, y) {
    return this.kind[this.cellAt(x, y)];
  }

  /**
   * The region a point belongs to.
   * @param {number} x
   * @param {number} y
   */
  regionAt(x, y) {
    return this.region[this.cellAt(x, y)];
  }

  /**
   * How much a point is a kind of place, 0 to 1, smooth across borders (bilinear on the map's grid).
   * @param {number} kind
   * @param {number} x
   * @param {number} y
   */
  weight(kind, x, y) {
    const fx = wrapCoord(x, this.width) / this.cellW - 0.5;
    const fy = wrapCoord(y, this.height) / this.cellH - 0.5;
    const c0 = Math.floor(fx);
    const r0 = Math.floor(fy);
    const tx = fx - c0;
    const ty = fy - r0;
    const C = this.cols;
    const R = this.rows;
    const ca = ((c0 % C) + C) % C;
    const cb = (ca + 1) % C;
    const ra = ((r0 % R) + R) % R;
    const rb = (ra + 1) % R;
    const base = kind * C * R;
    const W = this.weights;
    const top = W[base + ra * C + ca] * (1 - tx) + W[base + ra * C + cb] * tx;
    const bottom = W[base + rb * C + ca] * (1 - tx) + W[base + rb * C + cb] * tx;
    return top * (1 - ty) + bottom * ty;
  }

  /**
   * A table of per-kind values blended by how much a point is each kind of place.
   * @param {ReadonlyArray<number>} table one value per kind
   * @param {number} x
   * @param {number} y
   */
  blend(table, x, y) {
    let v = 0;
    for (let k = 0; k < HABITAT_KINDS; k++) if (table[k] !== 0) v += table[k] * this.weight(k, x, y);
    return v;
  }

  /**
   * Extra drag on a body of this radius at a point, from a weed bed's strands: none for a body small enough
   * to slip between them, rising to `WEED_DRAG` for one that tangles.
   * @param {number} x
   * @param {number} y
   * @param {number} radius the body's effective radius
   */
  weedDrag(x, y, radius) {
    if (radius <= WEED_SLIP) return 0;
    const weed = this.weight(HABITAT.weed, x, y);
    if (weed <= 0.01) return 0;
    return WEED_DRAG * weed * Math.min(1, (radius - WEED_SLIP) / (WEED_TANGLE - WEED_SLIP));
  }

  /**
   * Share of the currents that still flows at a point: 1 in open water, down to 1 - `SAND_CALM` over the
   * sand flats.
   * @param {number} x
   * @param {number} y
   */
  flowShare(x, y) {
    return 1 - SAND_CALM * this.weight(HABITAT.sand, x, y);
  }

  /**
   * A point well inside one region, or null if a few tries find none.
   * @param {Rng} rng
   * @param {number} region
   * @param {number} reach farthest from the region's centre, in world units
   * @param {number} [depth] how much of its kind the point must be, 0..1
   * @returns {[number, number] | null}
   */
  pointIn(rng, region, reach, depth = 0.85) {
    const kind = this.regionKind[region];
    for (let tries = 0; tries < 40; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * reach;
      const x = wrapCoord(this.regionX[region] + Math.cos(a) * d, this.width);
      const y = wrapCoord(this.regionY[region] + Math.sin(a) * d, this.height);
      if (this.regionAt(x, y) === region && this.weight(kind, x, y) >= depth) return [x, y];
    }
    return null;
  }

  /**
   * The regions of one kind.
   * @param {number} kind
   */
  regionsOf(kind) {
    /** @type {number[]} */
    const out = [];
    for (let g = 0; g < this.regionCount; g++) if (this.regionKind[g] === kind) out.push(g);
    return out;
  }
}
