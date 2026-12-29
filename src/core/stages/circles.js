// @ts-check
// Solid round things standing in the pool (the rocks' circles, the shells other plankton left), indexed by grid cell so
// that a body asks only of those near it: how far the nearest is, the move that takes a disc out of all it overlaps, and
// what a disc or a line of sight meets on its way. Pure and allocation-free to ask.

import { wrapCoord, wrapDelta } from "../spatial.js";

/**
 * Side of the grid cells, in world units, near enough: cells are sized to divide the pool exactly, so that a circle
 * across the wrap-around seam is listed in the cells it reaches. With 140 cells that did not divide 2700 by 1800, a rock
 * on the seam was solid from one side and could be swum into from the other (the user, 2026-12-15).
 */
const CELL = 140;
/** Farthest from a circle's edge a lookup must still find it: the biggest body plus a margin. */
export const CIRCLE_PROBE = 60;
/** Times a disc is pushed out of each circle in turn. */
const PUSH_PASSES = 6;
/** The two passes that list the circles by cell. */
const COUNT = 0;
const FILL = 1;
/** The least step between lookups along a ray. */
const RAY_STEP_MIN = 20;

export class Circles {
  /**
   * @param {number} width the pool's, which wraps
   * @param {number} height
   */
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.cols = Math.max(1, Math.round(width / CELL));
    this.rows = Math.max(1, Math.round(height / CELL));
    this.cellW = width / this.cols;
    this.cellH = height / this.rows;
    this.count = 0;
    /** @type {Float64Array} */
    this.x = new Float64Array(0);
    /** @type {Float64Array} */
    this.y = new Float64Array(0);
    /** @type {Float64Array} */
    this.r = new Float64Array(0);
    /** The circles that could matter in each cell: those of cell c are `items[first[c]]` up to `items[first[c + 1]]`. */
    this.first = new Int32Array(this.cols * this.rows + 1);
    this.items = new Int32Array(0);
  }

  /**
   * Take these circles, and index them, each listed in every cell it could matter to.
   * @param {Float64Array} x
   * @param {Float64Array} y
   * @param {Float64Array} r
   * @param {number} count
   */
  set(x, y, r, count) {
    this.x = x;
    this.y = y;
    this.r = r;
    this.count = count;
    this.index();
  }

  /** List each circle again in every cell it could matter to, after any have moved. Allocates only to grow. */
  index() {
    const { first, cols, rows } = this;
    first.fill(0);
    // Counted, then summed, then filled from the back of each cell's share.
    for (let k = 0; k < this.count; k++) this.reach(k, COUNT);
    let sum = 0;
    for (let c = 0; c < cols * rows; c++) first[c] = sum += first[c];
    first[cols * rows] = sum;
    if (this.items.length < sum) this.items = new Int32Array(Math.ceil(sum * 1.3));
    for (let k = this.count - 1; k >= 0; k--) this.reach(k, FILL);
  }

  /**
   * The grid cell a point is in: the circles whose edge lies within `CIRCLE_PROBE` of it are `items[first[c]]` up to
   * `items[first[c + 1]]`, and some a little further.
   * @param {number} x
   * @param {number} y
   */
  cellAt(x, y) {
    const col = Math.floor(wrapCoord(x, this.width) / this.cellW) % this.cols;
    return (Math.floor(wrapCoord(y, this.height) / this.cellH) % this.rows) * this.cols + col;
  }

  /**
   * Visit each cell circle k could matter to, once.
   * @param {number} k
   * @param {0 | 1} step count it there, or list it
   */
  reach(k, step) {
    const { first, items, cols, rows } = this;
    const reach = this.r[k] + CIRCLE_PROBE;
    const c0 = Math.floor((this.x[k] - reach) / this.cellW);
    const r0 = Math.floor((this.y[k] - reach) / this.cellH);
    // A circle wider than the pool would come round to the same cells again.
    const c1 = Math.min(c0 + cols - 1, Math.floor((this.x[k] + reach) / this.cellW));
    const r1 = Math.min(r0 + rows - 1, Math.floor((this.y[k] + reach) / this.cellH));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const c = (((row % rows) + rows) % rows) * cols + (((col % cols) + cols) % cols);
        if (step === COUNT) first[c]++;
        else items[--first[c]] = k;
      }
    }
  }

  /**
   * Whether circle k counts for something at a depth: every circle does, but where they stand in layers.
   * @param {number} _k
   * @param {number} _z
   */
  counts(_k, _z) {
    return true;
  }

  /**
   * Distance from a point to the nearest circle's edge (negative inside one), Infinity when none
   * is near; with the outward normal and the circle in `out` ([gap, nx, ny, circle]).
   * @param {number} x
   * @param {number} y
   * @param {Float64Array} [out]
   * @param {number} [z] the depth asked at (see `counts`)
   */
  gap(x, y, out, z = 0) {
    const col = Math.floor(wrapCoord(x, this.width) / this.cellW) % this.cols;
    const row = Math.floor(wrapCoord(y, this.height) / this.cellH) % this.rows;
    const cell = row * this.cols + col;
    const { first, items } = this;
    let best = Infinity;
    for (let q = first[cell]; q < first[cell + 1]; q++) {
      const k = items[q];
      if (!this.counts(k, z)) continue;
      const dx = wrapDelta(x - this.x[k], this.width);
      const dy = wrapDelta(y - this.y[k], this.height);
      const d = Math.hypot(dx, dy);
      const gap = d - this.r[k];
      if (gap < best) {
        best = gap;
        if (out) {
          out[0] = gap;
          out[1] = d > 1e-6 ? dx / d : 1;
          out[2] = d > 1e-6 ? dy / d : 0;
          out[3] = k;
        }
      }
    }
    if (out && best === Infinity) out[0] = Infinity;
    return best;
  }

  /**
   * The smallest move that takes a disc out of every circle it overlaps, found by pushing it out of
   * each in turn a few times over. Pushing out of the nearest circle alone let a body squeeze through a
   * crevice narrower than itself: centred in the gap, the nearest circle's push is purely sideways, so it
   * swapped from one side to the other each tick while the body swam on through (the user, 2026-12-16).
   * Against two circles at once the pushes' sideways parts cancel and their backward parts add, so a body
   * too wide for a gap is held at its mouth.
   * @param {number} x
   * @param {number} y
   * @param {number} r the disc's radius
   * @param {Float64Array} out [dx, dy, nx, ny]: the move, and the unit direction of the push (0, 0 when none)
   * @param {number} [z]
   * @returns {boolean} whether the disc touched any
   */
  pushOut(x, y, r, out, z = 0) {
    const col = Math.floor(wrapCoord(x, this.width) / this.cellW) % this.cols;
    const row = Math.floor(wrapCoord(y, this.height) / this.cellH) % this.rows;
    const cell = row * this.cols + col;
    const { first, items } = this;
    let px = 0;
    let py = 0;
    let touched = false;
    for (let pass = 0; pass < PUSH_PASSES; pass++) {
      let moved = false;
      for (let q = first[cell]; q < first[cell + 1]; q++) {
        const k = items[q];
        if (!this.counts(k, z)) continue;
        const dx = wrapDelta(x + px - this.x[k], this.width);
        const dy = wrapDelta(y + py - this.y[k], this.height);
        const d = Math.hypot(dx, dy);
        const overlap = this.r[k] + r - d;
        if (overlap <= 1e-9) continue;
        touched = true;
        moved = true;
        const nx = d > 1e-6 ? dx / d : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        px += nx * overlap;
        py += ny * overlap;
      }
      if (!moved) break;
    }
    const len = Math.hypot(px, py);
    out[0] = px;
    out[1] = py;
    out[2] = len > 1e-9 ? px / len : 0;
    out[3] = len > 1e-9 ? py / len : 0;
    return touched;
  }

  /**
   * How far a disc of radius r can travel from (x, y) along the unit direction (ux, uy) before it meets a
   * circle, up to `length`; with r 0 it is a line of sight. The circles are looked up at points along the
   * way close enough that every circle the disc would meet is listed at one of them: a circle is listed
   * within `CIRCLE_PROBE` of its edge, so the points are at most 2 (CIRCLE_PROBE - r) apart.
   * @param {number} x
   * @param {number} y
   * @param {number} ux
   * @param {number} uy
   * @param {number} length
   * @param {number} r
   * @param {Float64Array} [out] [circle] the circle met first, -1 when none
   * @param {number} [z]
   * @returns {number} the distance to the first contact, Infinity when the way is clear
   */
  rayHit(x, y, ux, uy, length, r, out, z = 0) {
    let best = Infinity;
    let hit = -1;
    const step = Math.max(RAY_STEP_MIN, 2 * (CIRCLE_PROBE - r));
    const steps = Math.ceil(length / step);
    for (let s = 0; s <= steps; s++) {
      const f = Math.min(length, s * step);
      const col = Math.floor(wrapCoord(x + ux * f, this.width) / this.cellW) % this.cols;
      const row = Math.floor(wrapCoord(y + uy * f, this.height) / this.cellH) % this.rows;
      const cell = row * this.cols + col;
      const { first, items } = this;
      for (let q = first[cell]; q < first[cell + 1]; q++) {
        const k = items[q];
        if (!this.counts(k, z)) continue;
        // Solve |p + t u - c| = R + r for the nearer root.
        const cx = wrapDelta(this.x[k] - x, this.width);
        const cy = wrapDelta(this.y[k] - y, this.height);
        const along = cx * ux + cy * uy;
        const R = this.r[k] + r;
        const off2 = cx * cx + cy * cy - along * along;
        if (off2 >= R * R) continue;
        const t = along - Math.sqrt(R * R - off2);
        // Already touching (t below 0, the circle not behind): contact now.
        const at = t < 0 ? (cx * cx + cy * cy < R * R ? 0 : Infinity) : t;
        if (at <= length && at < best) {
          best = at;
          hit = k;
        }
      }
    }
    if (out) out[0] = hit;
    return best;
  }
}
