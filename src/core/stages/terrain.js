// @ts-check
// The tide pool's ground: rocks coated in grazable biofilm, warm mineral vents, and light and shade.
// Each makes a niche that speed alone cannot win: a crawler grazing a rock's film, a cell that braves a
// vent's warm, rich water, a mixotroph basking in sunlit shallows. Everything comes from the seed.

import { createNoise2D, fbm } from "../noise.js";
import { wrapCoord, wrapDelta } from "../spatial.js";
import { CIRCLE_PROBE, Circles } from "./circles.js";
import { HABITAT, HABITAT_LIGHT, Habitats } from "./habitats.js";

/** @typedef {import("../rng.js").Rng} Rng */

/** Side of the grid the open sea is flooded on (`inOpenSea`), near enough: sized to divide the pool exactly. */
const SEA_CELL = 10;
/** Room a disc is given beyond its radius when the open sea is flooded: two grid points SEA_CELL apart that
 * both clear a rock can have a swept disc dip a fraction of a unit into it between them. */
const SEA_MARGIN = 1;
/** How many grid squares out from a point `inOpenSea` looks for open sea it can swim to in a straight line. */
const SEA_SEARCH = 2;
/** Overlap with a rock a disc may have and still count as free: pushing out leaves a body a fraction in. */
const SEA_TOUCH = 0.5;
/** Energy a full coat of biofilm holds per unit length of rock edge: a circle is a few meals, not a larder. */
export const BIOFILM_PER_LENGTH = 0.005;
/**
 * Share of the missing coat that regrows each second: bare stone greens fast, a nearly full coat slowly,
 * so a bare circle is mostly green again in a couple of minutes. Grazing pays by the film left (see
 * `graze`), so a cell sitting on a rock grazes it down to patches and earns less and less: a slow grazer
 * settles at about half the film and half the income, a crawler strips it bare and must move along. (A
 * fixed regrowth once outpaced any cell, and one grazer could live on one spot for ever.)
 */
export const BIOFILM_REGROW = 0.01;
/** Energy per second a cell grazes from a rock's film at full pseudopods and rest (see `grazeRate`). */
export const GRAZE_RATE = 0.09;
/** How far a vent's warmth reaches: it fades smoothly to nothing here, where its glow ends. */
export const VENT_REACH = 110;
/** Harmonics that roughen a vent's outline, each with an amplitude up to this share of its radius. */
const VENT_WOBBLE = [0.09, 0.07, 0.05];
/** A vent's scalding, toxic core. */
export const VENT_CORE = 28;
/** Metabolism a vent's full warmth adds, as a share of resting metabolism. */
export const VENT_HEAT = 0.5;
/** Energy per second the core drains from a cell with no wall or toxin resistance. */
export const VENT_TOXIC = 0.25;
/** Speed of a vent's rising plume at its strongest, in world units per second. */
export const PLUME = 9;
/** Algae a vent sprouts per second at full power: the mineral water feeds a bloom around it. */
export const VENT_SPROUT = 0.9;
/** Boulders in each reef, fewest and most. */
const REEF_BOULDERS = [7, 10];
/** How far from a reef's centre its boulders may stand, and how close two boulders' centres may be: close
 * enough that they leave crevices, from a squeeze for a small cell to a channel, between them. */
const REEF_REACH = 150;
const REEF_SPACING = 64;
/** Lone outcrops in the open water and on the flats, fewest and most. */
const LONE_OUTCROPS = [2, 4];
/** Vents in the vent field, fewest and most; how far from its centre they stand and how close together. */
const VENTS = [2, 3];
const VENT_FIELD_REACH = 150;
const VENT_SPACING = 120;
/** Side of the light field's grid cells, in world units, near enough: cells are sized to divide the pool
 * exactly, so the field wraps without a seam (2700 / 40 left a half cell, and a step in the light, at the edge). */
const LIGHT_CELL = 40;

export class Terrain {
  /**
   * @param {Rng} rng the stage's `terrain` stream
   * @param {number} width
   * @param {number} height
   * @param {{ rocks?: boolean | number, vents?: boolean | number, habitats?: boolean }} [options] turn parts off,
   *   for tests that isolate a mechanic, or set how many rock blobs and vents there are (the play-test jumps);
   *   `true` lets the seed decide; `habitats: false` makes the whole pool open water
   */
  constructor(rng, width, height, options = {}) {
    const { rocks = true, vents = true, habitats = true } = options;
    this.width = width;
    this.height = height;

    // The pool's places (see habitats.js): rocks gather into reefs and the vents into a vent field.
    this.habitats = new Habitats(rng.fork("habitats"), width, height, {
      enabled: habitats,
      reefs: rocks !== false && rocks !== 0,
      vents: vents !== false && vents !== 0,
    });
    const H = this.habitats;

    // Rocks: blobs, each a cluster of overlapping circles. A reef is packed with boulders, with crevices
    // between them a small cell fits through and a big one does not; a few lone outcrops stand elsewhere.
    /** @type {number[]} */
    const cx = [];
    /** @type {number[]} */
    const cy = [];
    /** @type {number[]} */
    const cr = [];
    /** @type {number[]} */
    const blob = [];
    /** Blob centres so far, to keep boulders from piling on one spot. */
    /** @type {number[]} */
    const bx = [];
    /** @type {number[]} */
    const by = [];
    /**
     * Add one blob: a main stone and smaller ones around it.
     * @param {number} x
     * @param {number} y
     * @param {[number, number]} main radius range of the main stone
     * @param {[number, number]} part radius range of the others
     * @param {[number, number]} spread how far the others sit from the main one
     * @param {[number, number]} count how many others
     */
    const addBlob = (x, y, main, part, spread, count) => {
      const b = bx.length;
      const parts = 1 + rng.int(count[0], count[1] + 1);
      for (let k = 0; k < parts; k++) {
        const a = rng.range(0, Math.PI * 2);
        const d = k === 0 ? 0 : rng.range(spread[0], spread[1]);
        cx.push(wrapCoord(x + Math.cos(a) * d, width));
        cy.push(wrapCoord(y + Math.sin(a) * d, height));
        cr.push(k === 0 ? rng.range(main[0], main[1]) : rng.range(part[0], part[1]));
        blob.push(b);
      }
      bx.push(x);
      by.push(y);
    };
    /** @param {number} x @param {number} y @param {number} spacing */
    const roomFor = (x, y, spacing) => {
      for (let b = 0; b < bx.length; b++) if (Math.hypot(wrapDelta(x - bx[b], width), wrapDelta(y - by[b], height)) < spacing) return false;
      return true;
    };
    const reefs = H.regionsOf(HABITAT.reef);
    const wanted = typeof rocks === "number" ? Math.max(0, Math.round(rocks)) : -1;
    if (rocks !== false && wanted !== 0) {
      if (reefs.length > 0) {
        // Boulders in every reef: a set number spread over them (the play-test jumps), or the seed's.
        const perReef = reefs.map((_, k) => (wanted >= 0 ? Math.floor(wanted / reefs.length) + (k < wanted % reefs.length ? 1 : 0) : REEF_BOULDERS[0] + rng.int(0, REEF_BOULDERS[1] - REEF_BOULDERS[0] + 1)));
        reefs.forEach((region, k) => {
          for (let placed = 0, tries = 0; placed < perReef[k] && tries < perReef[k] * 12; tries++) {
            const at = H.pointIn(rng, region, REEF_REACH, 0.9);
            if (!at || !roomFor(at[0], at[1], REEF_SPACING)) continue;
            addBlob(at[0], at[1], [20, 38], [12, 26], [10, 28], [1, 3]);
            placed++;
          }
        });
      }
      // Lone outcrops out in the open water and on the flats; all of them when the pool has no reef.
      const lone = wanted >= 0 ? (reefs.length > 0 ? 0 : wanted) : LONE_OUTCROPS[0] + rng.int(0, LONE_OUTCROPS[1] - LONE_OUTCROPS[0] + 1);
      for (let placed = 0, tries = 0; placed < lone && tries < lone * 20; tries++) {
        const x = rng.next() * width;
        const y = rng.next() * height;
        const kind = H.kindAt(x, y);
        if (kind !== HABITAT.open && kind !== HABITAT.sand) continue;
        if (!roomFor(x, y, 300)) continue;
        addBlob(x, y, [35, 55], [20, 42], [15, 45], [2, 4]);
        placed++;
      }
    }
    const blobs = bx.length;
    this.rockCount = cx.length;
    this.rockX = Float64Array.from(cx);
    this.rockY = Float64Array.from(cy);
    this.rockR = Float64Array.from(cr);
    /** Which blob each circle belongs to, so a renderer can draw a blob as one rock. */
    this.rockBlob = Int32Array.from(blob);
    this.blobCount = blobs;
    /** Where each blob's circles start in the rock arrays (they are stored blob by blob), and one past the last. */
    this.blobFirst = new Int32Array(blobs + 1);
    for (let k = 0, b = 0; b <= blobs; b++) {
      while (k < this.rockCount && this.rockBlob[k] < b) k++;
      this.blobFirst[b] = k;
    }
    /** Biofilm on each circle's edge, 0..1 of a full coat. */
    this.film = new Float32Array(this.rockCount).fill(1);
    /** Energy a full coat holds on each circle. */
    this.filmCap = Float64Array.from(cr, (r) => BIOFILM_PER_LENGTH * 2 * Math.PI * r);

    /** The rock circles as what stands in a body's way (`rockGap`, `pushOut`, `rayHit`). */
    this.circles = new Circles(width, height);
    /**
     * The open sea for each disc radius asked about so far (`inOpenSea`); cleared when the rocks change.
     * @type {Map<number, Uint8Array>}
     */
    this.seas = new Map();
    this.indexRocks();

    // Vents, gathered in the vent field (anywhere away from rocks when the pool has none).
    /** @type {number[]} */
    const vx = [];
    /** @type {number[]} */
    const vy = [];
    /** @type {number[]} */
    const vp = [];
    const ventTotal = typeof vents === "number" ? Math.max(0, Math.round(vents)) : vents ? VENTS[0] + rng.int(0, VENTS[1] - VENTS[0] + 1) : 0;
    const fields = H.regionsOf(HABITAT.vents);
    for (let v = 0; v < ventTotal; v++) {
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 30; tries++) {
        const at = fields.length > 0 ? H.pointIn(rng, fields[v % fields.length], VENT_FIELD_REACH, 0.6) : null;
        x = at ? at[0] : rng.next() * width;
        y = at ? at[1] : rng.next() * height;
        let crowded = false;
        for (let w = 0; w < vx.length; w++) if (Math.hypot(wrapDelta(x - vx[w], width), wrapDelta(y - vy[w], height)) < VENT_SPACING) crowded = true;
        if (!crowded && this.rockGap(x, y) > VENT_REACH) break;
      }
      vx.push(x);
      vy.push(y);
      vp.push(rng.range(0.6, 1));
    }
    this.ventCount = vx.length;
    this.ventX = Float64Array.from(vx);
    this.ventY = Float64Array.from(vy);
    this.ventPower = Float64Array.from(vp);
    // Each vent's mouth has its own shape, from a rough round crater to a long fissure: an elongation
    // along an axis, roughened by a few harmonics. Its own stream, so the shapes shift nothing else.
    const shapes = rng.fork("vent-shapes");
    this.ventAxis = new Float64Array(this.ventCount);
    this.ventStretch = new Float64Array(this.ventCount);
    /** Amplitude and phase of each harmonic (3rd, 4th, 5th) per vent, flattened. */
    this.ventWobble = new Float64Array(this.ventCount * VENT_WOBBLE.length * 2);
    for (let v = 0; v < this.ventCount; v++) {
      this.ventAxis[v] = shapes.range(0, Math.PI);
      // About a third are fissures, the rest rough craters.
      this.ventStretch[v] = shapes.chance(0.35) ? shapes.range(0.35, 0.55) : shapes.range(0, 0.15);
      VENT_WOBBLE.forEach((amp, h) => {
        this.ventWobble[(v * VENT_WOBBLE.length + h) * 2] = shapes.range(0.4, 1) * amp;
        this.ventWobble[(v * VENT_WOBBLE.length + h) * 2 + 1] = shapes.range(0, Math.PI * 2);
      });
    }

    // Light: broad patches of sunlit shallows and dimmer water, shaded close around the rocks.
    this.lightCols = Math.max(1, Math.round(width / LIGHT_CELL));
    this.lightRows = Math.max(1, Math.round(height / LIGHT_CELL));
    this.lightW = width / this.lightCols;
    this.lightH = height / this.lightRows;
    this.light = new Float32Array(this.lightCols * this.lightRows);
    const noise = createNoise2D(rng.fork("light"));
    const sample = (/** @type {number} */ x, /** @type {number} */ y) => fbm(noise, x / 640, y / 640, { octaves: 3 });
    for (let row = 0; row < this.lightRows; row++) {
      for (let col = 0; col < this.lightCols; col++) {
        const x = col * this.lightW;
        const y = row * this.lightH;
        // Tile seamlessly by blending offset copies, as the nutrient field does.
        const u = x / width;
        const v = y / height;
        const n =
          sample(x, y) * (1 - u) * (1 - v) + sample(x - width, y) * u * (1 - v) + sample(x, y - height) * (1 - u) * v + sample(x - width, y - height) * u * v;
        let light = Math.max(0, Math.min(1, 0.55 + n * 0.9 + H.blend(HABITAT_LIGHT, x, y)));
        for (let k = 0; k < this.rockCount; k++) {
          const dx = wrapDelta(x - this.rockX[k], width);
          const dy = wrapDelta(y - this.rockY[k], height);
          const d = Math.hypot(dx, dy) / (this.rockR[k] * 1.8);
          if (d < 2) light *= 1 - 0.55 * Math.exp(-d * d);
        }
        this.light[row * this.lightCols + col] = 0.1 + 0.9 * light;
      }
    }
  }

  /**
   * Replace the pool's rocks with these circles, each its own blob, bare of film: for tests and set
   * scenes that need rocks in known places. The light is left as the seed made it.
   * @param {ReadonlyArray<readonly [number, number, number]>} circles [x, y, radius]
   */
  setRocks(circles) {
    const n = circles.length;
    this.rockCount = n;
    this.rockX = Float64Array.from(circles, (c) => c[0]);
    this.rockY = Float64Array.from(circles, (c) => c[1]);
    this.rockR = Float64Array.from(circles, (c) => c[2]);
    this.rockBlob = Int32Array.from(circles, (_, k) => k);
    this.blobCount = n;
    this.blobFirst = Int32Array.from({ length: n + 1 }, (_, k) => k);
    this.film = new Float32Array(n);
    this.filmCap = Float64Array.from(this.rockR, (r) => BIOFILM_PER_LENGTH * 2 * Math.PI * r);
    this.indexRocks();
  }

  /** Index the rock circles, for what asks about those near it. Call again after changing the rock arrays. */
  indexRocks() {
    this.seas.clear();
    this.circles.set(this.rockX, this.rockY, this.rockR, this.rockCount);
  }

  /**
   * Distance from a point to the nearest rock's surface (negative inside a rock), Infinity when no rock
   * is near; with the outward normal and the circle in `out` ([gap, nx, ny, circle]).
   * @param {number} x
   * @param {number} y
   * @param {Float64Array} [out]
   */
  rockGap(x, y, out) {
    return this.circles.gap(x, y, out);
  }

  /**
   * Whether a disc of radius r at a point lies free in the open sea: clear of every rock, and able to swim
   * from there to the pool's largest stretch of water. A disc in a pocket of a reef, walled in by crevices
   * narrower than itself, is not: the player's first cell started in one and could not get out (the user,
   * 2026-12-16). It errs towards walled in: the pool is flooded on a grid SEA_CELL apart, so a crevice
   * with less than about that much room to spare beside the disc counts as closed. Not for the tick loop:
   * the first question about a radius floods the pool for it.
   * @param {number} x
   * @param {number} y
   * @param {number} r
   */
  inOpenSea(x, y, r) {
    // Beyond CIRCLE_PROBE a lookup no longer sees every rock that matters.
    const radius = Math.min(Math.ceil(r), CIRCLE_PROBE - SEA_MARGIN);
    if (this.rockGap(x, y) < Math.min(r, radius) - SEA_TOUCH) return false;
    if (this.rockCount === 0) return true;
    const cols = Math.max(1, Math.round(this.width / SEA_CELL));
    const rows = Math.max(1, Math.round(this.height / SEA_CELL));
    const w = this.width / cols;
    const h = this.height / rows;
    let sea = this.seas.get(radius);
    if (!sea) {
      sea = this.floodSea(cols, rows, w, h, radius + SEA_MARGIN);
      this.seas.set(radius, sea);
    }
    // A grid point of the sea close by that the disc can swim to in a straight line: one resting on a rock,
    // or in a nook, is free while the grid points next to it may be too near the rock to count.
    const wx = wrapCoord(x, this.width);
    const wy = wrapCoord(y, this.height);
    const col = Math.floor(wx / w);
    const row = Math.floor(wy / h);
    for (let dr = -SEA_SEARCH + 1; dr <= SEA_SEARCH; dr++) {
      for (let dc = -SEA_SEARCH + 1; dc <= SEA_SEARCH; dc++) {
        const c = (((col + dc) % cols) + cols) % cols;
        const rr = (((row + dr) % rows) + rows) % rows;
        if (sea[rr * cols + c] !== 1) continue;
        const dx = (col + dc) * w - wx;
        const dy = (row + dr) * h - wy;
        const length = Math.hypot(dx, dy);
        if (length < 1e-6 || this.rayHit(x, y, dx / length, dy / length, length, Math.min(r, radius) - SEA_TOUCH) >= length) return true;
      }
    }
    return false;
  }

  /**
   * The open sea for discs of radius r on a grid: 1 at the points of the largest stretch of water such a
   * disc can swim through (grid neighbours, wrapping round the pool), 0 elsewhere.
   * @param {number} cols
   * @param {number} rows
   * @param {number} w
   * @param {number} h
   * @param {number} r
   */
  floodSea(cols, rows, w, h, r) {
    const n = cols * rows;
    // 0 rock, then a label per stretch of water from 1.
    const label = new Int32Array(n);
    const free = new Uint8Array(n);
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) free[row * cols + col] = this.rockGap(col * w, row * h) >= r ? 1 : 0;
    const stack = new Int32Array(n);
    let biggest = 0;
    let biggestSize = 0;
    for (let start = 0, next = 1; start < n; start++) {
      if (!free[start] || label[start]) continue;
      let top = 0;
      let size = 0;
      stack[top++] = start;
      label[start] = next;
      while (top > 0) {
        const k = stack[--top];
        size++;
        const col = k % cols;
        const row = (k - col) / cols;
        const around = [row * cols + ((col + 1) % cols), row * cols + ((col + cols - 1) % cols), ((row + 1) % rows) * cols + col, ((row + rows - 1) % rows) * cols + col];
        for (const m of around) {
          if (free[m] && !label[m]) {
            label[m] = next;
            stack[top++] = m;
          }
        }
      }
      if (size > biggestSize) {
        biggestSize = size;
        biggest = next;
      }
      next++;
    }
    const sea = new Uint8Array(n);
    for (let k = 0; k < n; k++) sea[k] = label[k] === biggest && biggest > 0 ? 1 : 0;
    return sea;
  }

  /**
   * The smallest move that takes a disc out of every rock circle it overlaps, found by pushing it out of
   * each in turn a few times over. Pushing out of the nearest circle alone let a body squeeze through a
   * crevice narrower than itself: centred in the gap, the nearest rock's push is purely sideways, so it
   * swapped from one side to the other each tick while the body swam on through (the user, 2026-12-16).
   * Against two rocks at once the pushes' sideways parts cancel and their backward parts add, so a body
   * too wide for a gap is held at its mouth.
   * @param {number} x
   * @param {number} y
   * @param {number} r the disc's radius
   * @param {Float64Array} out [dx, dy, nx, ny]: the move, and the unit direction of the push (0, 0 when none)
   * @returns {boolean} whether the disc touched any rock
   */
  pushOut(x, y, r, out) {
    return this.circles.pushOut(x, y, r, out);
  }

  /**
   * How far a disc of radius r can travel from (x, y) along the unit direction (ux, uy) before it meets a
   * rock, up to `length`; with r 0 it is a line of sight. The circles are looked up at points along the
   * way close enough that every circle the disc would meet is listed at one of them: a circle is listed
   * within `CIRCLE_PROBE` of its edge, so the points are at most 2 (CIRCLE_PROBE - r) apart.
   * @param {number} x
   * @param {number} y
   * @param {number} ux
   * @param {number} uy
   * @param {number} length
   * @param {number} r
   * @param {Float64Array} [out] [circle] the circle met first, -1 when none
   * @returns {number} the distance to the first contact, Infinity when the way is clear
   */
  rayHit(x, y, ux, uy, length, r, out) {
    return this.circles.rayHit(x, y, ux, uy, length, r, out);
  }

  /**
   * How much faster a cell grazes a rock's film for its pseudopods and its speed: crawlers press their
   * whole membrane to the rock; a fast swimmer only brushes it.
   * @param {number} pseudopods 0..1
   * @param {number} speed world units per second
   */
  static grazeRate(pseudopods, speed) {
    return (GRAZE_RATE * (0.25 + pseudopods)) / (1 + speed / 15);
  }

  /**
   * Graze a circle's biofilm: a thick coat yields what a cell can take (`energy`), a thin one less, as the
   * cell scrapes bare stone between the tufts.
   * @param {number} k circle
   * @param {number} energy wanted from a full coat
   * @returns {number} energy taken
   */
  graze(k, energy) {
    const cap = this.filmCap[k];
    const taken = Math.min(energy * this.film[k], this.film[k] * cap);
    this.film[k] -= taken / cap;
    return taken;
  }

  /** @param {number} dt */
  update(dt) {
    const grow = 1 - Math.exp(-BIOFILM_REGROW * dt);
    for (let k = 0; k < this.rockCount; k++) this.film[k] += (1 - this.film[k]) * grow;
  }

  /**
   * How far a vent's outline lies from its centre in a direction, as a share of its nominal radius: its
   * crater or fissure is this shape at every scale, its warm water too.
   * @param {number} v
   * @param {number} angle radians
   */
  ventShape(v, angle) {
    let m = 1 + this.ventStretch[v] * Math.cos(2 * (angle - this.ventAxis[v]));
    for (let h = 0; h < VENT_WOBBLE.length; h++) {
      const k = (v * VENT_WOBBLE.length + h) * 2;
      m += this.ventWobble[k] * Math.cos((h + 3) * angle + this.ventWobble[k + 1]);
    }
    return m;
  }

  /**
   * How far a point lies from a vent, as a share of the vent's outline in that direction: 1 on the edge
   * of its core when measured against `VENT_CORE`.
   * @param {number} v
   * @param {number} dx offset from the vent's centre
   * @param {number} dy
   */
  ventDistance(v, dx, dy) {
    return Math.hypot(dx, dy) / this.ventShape(v, Math.atan2(dy, dx));
  }

  /**
   * A vent's warmth here, 0 (none) up to about 1 at a vent. It fades smoothly to nothing at `VENT_REACH`,
   * where its glow ends: past what the eye sees, the water is ordinary.
   * @param {number} x
   * @param {number} y
   */
  warmth(x, y) {
    let w = 0;
    for (let v = 0; v < this.ventCount; v++) {
      const dx = wrapDelta(x - this.ventX[v], this.width);
      const dy = wrapDelta(y - this.ventY[v], this.height);
      if (Math.abs(dx) > VENT_REACH * 1.7 || Math.abs(dy) > VENT_REACH * 1.7) continue;
      const t = this.ventDistance(v, dx, dy) / VENT_REACH;
      if (t >= 1) continue;
      const f = 1 - t * t;
      w += this.ventPower[v] * f * f;
    }
    return Math.min(1, w);
  }

  /**
   * How deep in a vent's scalding core a point lies, 0 (outside) to 1 (at its mouth). The core is the
   * vent's own shape: a round crater or a long fissure.
   * @param {number} x
   * @param {number} y
   */
  core(x, y) {
    let c = 0;
    for (let v = 0; v < this.ventCount; v++) {
      const dx = wrapDelta(x - this.ventX[v], this.width);
      const dy = wrapDelta(y - this.ventY[v], this.height);
      if (Math.abs(dx) > VENT_CORE * 2 || Math.abs(dy) > VENT_CORE * 2) continue;
      c = Math.max(c, (1 - this.ventDistance(v, dx, dy) / VENT_CORE) * this.ventPower[v]);
    }
    return c;
  }

  /**
   * Add the vents' rising plumes, which spread out from each vent, to a water velocity.
   * @param {number} x
   * @param {number} y
   * @param {Float64Array} out [vx, vy], added to
   */
  addPlume(x, y, out) {
    const reach = VENT_REACH * 0.7;
    for (let v = 0; v < this.ventCount; v++) {
      const dx = wrapDelta(x - this.ventX[v], this.width);
      const dy = wrapDelta(y - this.ventY[v], this.height);
      const d = Math.hypot(dx, dy);
      if (d < 1e-6 || d > reach * 4) continue;
      const speed = PLUME * this.ventPower[v] * (d / reach) * Math.exp(0.5 - (d * d) / (2 * reach * reach));
      out[0] += (dx / d) * speed;
      out[1] += (dy / d) * speed;
    }
  }

  /**
   * Light here, 0.1 (deep shade) to 1 (sunlit shallows).
   * @param {number} x
   * @param {number} y
   */
  lightAt(x, y) {
    const fx = wrapCoord(x, this.width) / this.lightW;
    const fy = wrapCoord(y, this.height) / this.lightH;
    const c0 = Math.floor(fx) % this.lightCols;
    const r0 = Math.floor(fy) % this.lightRows;
    const c1 = (c0 + 1) % this.lightCols;
    const r1 = (r0 + 1) % this.lightRows;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const L = this.light;
    const top = L[r0 * this.lightCols + c0] * (1 - tx) + L[r0 * this.lightCols + c1] * tx;
    const bottom = L[r1 * this.lightCols + c0] * (1 - tx) + L[r1 * this.lightCols + c1] * tx;
    return top * (1 - ty) + bottom * ty;
  }
}
