// @ts-check
// Water currents: a slow, swirling flow over a wrap-around arena, with faster streams winding through it.
// The velocity is the curl of a stream function, so the water neither piles up nor drains anywhere;
// drifting things circulate in eddies instead of collecting at sinks. Streams come from reshaping the
// stream function with smooth steps at a few of its levels: the water runs fast along those contour lines
// (rivers winding between the eddies and around them) and stays calm elsewhere, and since the result is
// still a curl, the streams cannot pile anything up either. Two fixed layers are mixed by the cosine and
// sine of a slow phase, so the eddies and streams wax, wane and shift over a few minutes while each sample
// costs only a bilinear lookup.

import { createNoise2D, fbm } from "./noise.js";
import { wrapCoord } from "./spatial.js";

/** @typedef {import("./rng.js").Rng} Rng */

/** Grid spacing of the stream function, in world units. */
const FLOW_CELL = 20;
/** Size of the largest eddies, in world units. */
const EDDY_SCALE = 520;
/** Size of the bends in the streams, in world units: larger makes longer, straighter streams. */
const STREAM_SCALE = 1300;
/** Width of a stream, in standard deviations of the field it follows: wider makes broader streams. */
const STREAM_WIDTH = 0.3;
/** Fastest a stream may run, as a multiple of its nominal core speed. */
const STREAM_CAP = 1.2;

export class FlowField {
  /**
   * @param {Rng} rng
   * @param {number} width arena width (wraps)
   * @param {number} height arena height (wraps)
   * @param {{ speed?: number, period?: number, streams?: number }} [options] `speed` is the root-mean-square
   *   speed of the water between streams, in world units per second; `period` is how many seconds the eddies
   *   take to cycle; `streams` is how many times faster than that the core of a stream runs, beyond the
   *   water around it (0 for plain eddies)
   */
  constructor(rng, width, height, options = {}) {
    const { speed = 3, period = 240, streams = 0 } = options;
    this.width = width;
    this.height = height;
    this.speed = speed;
    this.period = period;
    this.streams = streams;
    this.cols = Math.max(4, Math.round(width / FLOW_CELL));
    this.rows = Math.max(4, Math.round(height / FLOW_CELL));
    this.cellW = width / this.cols;
    this.cellH = height / this.rows;
    const n = this.cols * this.rows;
    // Velocity components of the two layers, at grid nodes.
    this.ua = new Float32Array(n);
    this.va = new Float32Array(n);
    this.ub = new Float32Array(n);
    this.vb = new Float32Array(n);
    this.buildLayer(rng.fork("a"), this.ua, this.va);
    this.buildLayer(rng.fork("b"), this.ub, this.vb);
    /** Layer weights for the current time, set by `setTime`. */
    this.wa = 1;
    this.wb = 0;
  }

  /**
   * Fill one layer: swirling eddies plus winding streams, each the curl of its own tileable stream
   * function. The eddies are scaled to unit root-mean-square speed, and a stream's core runs `streams`
   * times that on top.
   * @param {Rng} rng
   * @param {Float32Array} u
   * @param {Float32Array} v
   */
  buildLayer(rng, u, v) {
    const psi = this.tileable(rng, EDDY_SCALE, 2);
    this.curl(psi, u, v);
    normalise(u, v);
    if (this.streams <= 0) return;
    // A smooth step across the zero line of a broad, gently varying field: its curl runs along that line,
    // fastest at the line itself and fading within a stream's width on either side.
    const phi = this.tileable(rng.fork("streams"), STREAM_SCALE, 1);
    const su = new Float32Array(u.length);
    const sv = new Float32Array(v.length);
    // Measure the broad field's own slope first, so `streams` is the core's speed whatever its scale.
    this.curl(phi, su, sv);
    const slope = normalise(su, sv);
    for (let k = 0; k < phi.length; k++) phi[k] = STREAM_WIDTH * Math.tanh(phi[k] / STREAM_WIDTH);
    this.curl(phi, su, sv);
    for (let k = 0; k < u.length; k++) {
      u[k] += su[k] * slope * this.streams;
      v[k] += sv[k] * slope * this.streams;
      // Where the broad field happens to be steep a stream narrows and races; ease those spots down to the
      // others' pace. Along a stream the speed changes slowly, so this adds next to no divergence.
      const speed = Math.hypot(u[k], v[k]);
      const cap = this.streams * STREAM_CAP;
      if (speed > 0) {
        const f = (cap * Math.tanh(speed / cap)) / speed;
        u[k] *= f;
        v[k] *= f;
      }
    }
  }

  /**
   * A tileable fractal noise field on the grid, standardised to zero mean and unit deviation.
   * @param {Rng} rng
   * @param {number} scale size of its largest features, in world units
   * @param {number} octaves
   */
  tileable(rng, scale, octaves) {
    const { cols, rows, width: W, height: H } = this;
    const noise = createNoise2D(rng);
    const f = 1 / scale;
    /** @param {number} x @param {number} y */
    const raw = (x, y) => fbm(noise, x * f, y * f, { octaves });
    const field = new Float64Array(cols * rows);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = i * this.cellW;
        const y = j * this.cellH;
        const s = x / W;
        const t = y / H;
        // Blend four offset copies so the field tiles seamlessly, as the nutrient field does.
        field[j * cols + i] =
          raw(x, y) * (1 - s) * (1 - t) + raw(x - W, y) * s * (1 - t) + raw(x, y - H) * (1 - s) * t + raw(x - W, y - H) * s * t;
      }
    }
    let mean = 0;
    for (let k = 0; k < field.length; k++) mean += field[k];
    mean /= field.length;
    let variance = 0;
    for (let k = 0; k < field.length; k++) variance += (field[k] - mean) ** 2;
    const std = Math.sqrt(variance / field.length) || 1;
    for (let k = 0; k < field.length; k++) field[k] = (field[k] - mean) / std;
    return field;
  }

  /**
   * Velocity at grid nodes as the curl of a stream function: u = dpsi/dy, v = -dpsi/dx, which has no
   * divergence.
   * @param {Float64Array} psi
   * @param {Float32Array} u
   * @param {Float32Array} v
   */
  curl(psi, u, v) {
    const { cols, rows } = this;
    for (let j = 0; j < rows; j++) {
      const jn = (j + 1) % rows;
      const js = (j - 1 + rows) % rows;
      for (let i = 0; i < cols; i++) {
        const ie = (i + 1) % cols;
        const iw = (i - 1 + cols) % cols;
        const k = j * cols + i;
        u[k] = (psi[jn * cols + i] - psi[js * cols + i]) / (2 * this.cellH);
        v[k] = -(psi[j * cols + ie] - psi[j * cols + iw]) / (2 * this.cellW);
      }
    }
  }

  /**
   * Move the eddies on to a point in time. Call once per tick before sampling.
   * @param {number} time seconds
   */
  setTime(time) {
    const phase = (time / this.period) * Math.PI * 2;
    this.wa = Math.cos(phase) * this.speed;
    this.wb = Math.sin(phase) * this.speed;
  }

  /**
   * Current velocity at a point, written into `out` as [vx, vy] (world units per second).
   * @param {number} x
   * @param {number} y
   * @param {Float64Array | number[]} out
   */
  sample(x, y, out) {
    const { cols, rows } = this;
    const fx = wrapCoord(x, this.width) / this.cellW;
    const fy = wrapCoord(y, this.height) / this.cellH;
    const i0 = Math.floor(fx) % cols;
    const j0 = Math.floor(fy) % rows;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const i1 = (i0 + 1) % cols;
    const j1 = (j0 + 1) % rows;
    const a = j0 * cols + i0;
    const b = j0 * cols + i1;
    const c = j1 * cols + i0;
    const d = j1 * cols + i1;
    const wa = this.wa;
    const wb = this.wb;
    const w00 = (1 - tx) * (1 - ty);
    const w10 = tx * (1 - ty);
    const w01 = (1 - tx) * ty;
    const w11 = tx * ty;
    const ua = this.ua;
    const va = this.va;
    const ub = this.ub;
    const vb = this.vb;
    out[0] = wa * (ua[a] * w00 + ua[b] * w10 + ua[c] * w01 + ua[d] * w11) + wb * (ub[a] * w00 + ub[b] * w10 + ub[c] * w01 + ub[d] * w11);
    out[1] = wa * (va[a] * w00 + va[b] * w10 + va[c] * w01 + va[d] * w11) + wb * (vb[a] * w00 + vb[b] * w10 + vb[c] * w01 + vb[d] * w11);
  }

  /**
   * Carry points along with the water, wrapping them around the arena.
   * @param {Float64Array} xs
   * @param {Float64Array} ys
   * @param {number} count
   * @param {number} dt
   * @param {Float64Array} scratch at least two elements
   */
  drift(xs, ys, count, dt, scratch) {
    for (let k = 0; k < count; k++) {
      this.sample(xs[k], ys[k], scratch);
      xs[k] = wrapCoord(xs[k] + scratch[0] * dt, this.width);
      ys[k] = wrapCoord(ys[k] + scratch[1] * dt, this.height);
    }
  }
}

/**
 * Scale a velocity field to unit root-mean-square speed.
 * @param {Float32Array} u
 * @param {Float32Array} v
 * @returns {number} the factor it was scaled by
 */
function normalise(u, v) {
  let sum = 0;
  for (let k = 0; k < u.length; k++) sum += u[k] * u[k] + v[k] * v[k];
  const scale = 1 / Math.sqrt(sum / u.length || 1);
  for (let k = 0; k < u.length; k++) {
    u[k] *= scale;
    v[k] *= scale;
  }
  return scale;
}
