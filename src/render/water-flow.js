// @ts-check
// Render-side water: a small velocity grid that follows the camera, stirred by every swimmer in view and
// carried along by the simulation's currents. It moves motes, debris and food sway so wakes and eddies
// can be seen. It is purely visual: nothing here is read by the simulation.

import { Rng } from "../core/rng.js";
import { wrapDelta } from "../core/spatial.js";
import { meets } from "../core/stages/depth.js";
import { seenDepth } from "./cell-descent.js";

/** @typedef {import("./camera.js").Camera} Camera */
/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */

const COLS = 56;
const ROWS = 40;
/** Seconds for a stirred patch of water to settle. */
const SETTLE = 0.9;
/** How strongly a swimmer drags the water around its body along with it, per second. */
const DRAG_ALONG = 7;
/** How strongly flagella throw water back behind a swimmer, per second. */
const WAKE = 9;
/** Share of a node's velocity that spreads to its neighbours per second. */
const SPREAD = 4;
const MOTES = 200;
/** Water slower than this (world units per second) leaves motes as round specks. */
const STREAK_FROM = 6;

export class WaterFlow {
  /** @param {string} seed */
  constructor(seed) {
    const n = COLS * ROWS;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.tu = new Float32Array(n);
    this.tv = new Float32Array(n);
    /** World units per grid cell; follows the zoom in powers of two. */
    this.cell = 0;
    /** World position of grid node (0, 0), a multiple of `cell`. */
    this.ox = 0;
    this.oy = 0;
    /** Arena size, for wrapping. */
    this.width = 0;
    this.height = 0;
    this.scratch = new Float64Array(2);
    const rng = new Rng(`${seed}/motes`);
    this.rng = rng;
    /** Motes: world position, depth (0.3 far .. 1 near), velocity last frame (for streaks), phase. */
    this.mx = new Float64Array(MOTES);
    this.my = new Float64Array(MOTES);
    this.mvx = new Float64Array(MOTES);
    this.mvy = new Float64Array(MOTES);
    this.depth = new Float64Array(MOTES);
    this.phase = new Float64Array(MOTES);
    for (let k = 0; k < MOTES; k++) {
      this.depth[k] = rng.range(0.3, 1);
      this.phase[k] = rng.range(0, Math.PI * 2);
    }
    this.seeded = false;
  }

  /**
   * Move the grid with the camera, stir it with the swimmers in view and let it flow.
   * @param {CellStage} stage
   * @param {Camera} camera
   * @param {number} viewW visible width in world units
   * @param {number} viewH
   * @param {Float64Array} sx per slot, the on-screen (camera-relative, unwrapped) position
   * @param {Float64Array} sy
   * @param {number} dt seconds since the last frame (0 while paused)
   * @param {number} time seconds, for motes' gentle wobble
   */
  update(stage, camera, viewW, viewH, sx, sy, dt, time) {
    this.width = stage.width;
    this.height = stage.height;
    const cell = Math.pow(2, Math.ceil(Math.log2(Math.max(viewW / (COLS - 6), viewH / (ROWS - 6)))));
    const ox = Math.floor((camera.x - (COLS * cell) / 2) / cell) * cell;
    const oy = Math.floor((camera.y - (ROWS * cell) / 2) / cell) * cell;
    if (cell !== this.cell) {
      this.regrid(cell, ox, oy);
    } else {
      this.shift(Math.round(wrapDelta(ox - this.ox, stage.width) / cell), Math.round(wrapDelta(oy - this.oy, stage.height) / cell));
    }
    this.ox = ox;
    this.oy = oy;
    if (!this.seeded) this.seedMotes(camera, viewW, viewH);
    if (dt <= 0) return;

    // Settle, then stir: each swimmer drags the water around it along and throws a wake behind it.
    const settle = Math.exp(-dt / SETTLE);
    for (let k = 0; k < this.u.length; k++) {
      this.u[k] *= settle;
      this.v[k] *= settle;
    }
    const A = stage.agents;
    const halfW = viewW / 2 + 60;
    const halfH = viewH / 2 + 60;
    // With depth layers, only swimmers in the player's layer stir its water.
    const seen = seenDepth(stage);
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      if (seen >= 0 && !meets(seen, A.z[i])) continue;
      const x = sx[i];
      const y = sy[i];
      if (Math.abs(x - camera.x) > halfW || Math.abs(y - camera.y) > halfH) continue;
      const vx = A.vx[i];
      const vy = A.vy[i];
      const speed = Math.hypot(vx, vy);
      if (speed < 0.5) continue;
      const r = A.radius[i];
      const strength = Math.min(1.5, r / 10);
      this.splat(x, y, vx * DRAG_ALONG * strength * dt, vy * DRAG_ALONG * strength * dt);
      // Flagella beat behind the body (rim cells of a colony beat outwards, but its body still leaves a wake).
      const hx = vx / speed;
      const hy = vy / speed;
      const effort = Math.min(1.5, A.effort[i]);
      const back = r * 1.8;
      this.splat(x - hx * back, y - hy * back, -hx * speed * WAKE * effort * strength * dt, -hy * speed * WAKE * effort * strength * dt);
    }
    this.advect(dt);
    this.diffuse(Math.min(0.4, SPREAD * dt));
    this.moveMotes(stage, camera, viewW, viewH, dt, time);
  }

  /**
   * A burst of water, for momentary effects such as a jet.
   * @param {number} x
   * @param {number} y
   * @param {number} vx
   * @param {number} vy
   */
  burst(x, y, vx, vy) {
    this.splat(x, y, vx, vy);
  }

  /**
   * Local stirring at a point (not including the simulation's currents), in world units per second.
   * @param {number} x camera-relative world position
   * @param {number} y
   * @param {Float64Array | number[]} out
   */
  sample(x, y, out) {
    const fx = (x - this.ox) / this.cell;
    const fy = (y - this.oy) / this.cell;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    if (this.cell === 0 || i0 < 0 || j0 < 0 || i0 >= COLS - 1 || j0 >= ROWS - 1) {
      out[0] = 0;
      out[1] = 0;
      return;
    }
    const tx = fx - i0;
    const ty = fy - j0;
    const a = j0 * COLS + i0;
    const b = a + 1;
    const c = a + COLS;
    const d = c + 1;
    const w00 = (1 - tx) * (1 - ty);
    const w10 = tx * (1 - ty);
    const w01 = (1 - tx) * ty;
    const w11 = tx * ty;
    out[0] = this.u[a] * w00 + this.u[b] * w10 + this.u[c] * w01 + this.u[d] * w11;
    out[1] = this.v[a] * w00 + this.v[b] * w10 + this.v[c] * w01 + this.v[d] * w11;
  }

  /**
   * Add velocity at a point, shared bilinearly between the four nearest nodes.
   * @param {number} x
   * @param {number} y
   * @param {number} du
   * @param {number} dv
   */
  splat(x, y, du, dv) {
    const fx = (x - this.ox) / this.cell;
    const fy = (y - this.oy) / this.cell;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    if (i0 < 0 || j0 < 0 || i0 >= COLS - 1 || j0 >= ROWS - 1) return;
    const tx = fx - i0;
    const ty = fy - j0;
    const a = j0 * COLS + i0;
    const { u, v } = this;
    u[a] += du * (1 - tx) * (1 - ty);
    v[a] += dv * (1 - tx) * (1 - ty);
    u[a + 1] += du * tx * (1 - ty);
    v[a + 1] += dv * tx * (1 - ty);
    u[a + COLS] += du * (1 - tx) * ty;
    v[a + COLS] += dv * (1 - tx) * ty;
    u[a + COLS + 1] += du * tx * ty;
    v[a + COLS + 1] += dv * tx * ty;
  }

  /**
   * Lay the stirred water out again on a coarser or finer grid, so it goes on flowing as the view zooms.
   * @param {number} cell the new grid's cell, world units
   * @param {number} ox where its node (0, 0) lies
   * @param {number} oy
   */
  regrid(cell, ox, oy) {
    const { tu, tv, scratch } = this;
    // The old grid beside the new one, across the pool's wrap.
    const nearX = this.ox + wrapDelta(ox - this.ox, this.width);
    const nearY = this.oy + wrapDelta(oy - this.oy, this.height);
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < COLS; i++) {
        this.sample(nearX + i * cell, nearY + j * cell, scratch);
        tu[j * COLS + i] = scratch[0];
        tv[j * COLS + i] = scratch[1];
      }
    }
    this.u.set(tu);
    this.v.set(tv);
    this.cell = cell;
  }

  /**
   * Scroll the grid by whole cells as the camera moves; new cells start still.
   * @param {number} di
   * @param {number} dj
   */
  shift(di, dj) {
    if (di === 0 && dj === 0) return;
    const { u, v, tu, tv } = this;
    tu.fill(0);
    tv.fill(0);
    for (let j = 0; j < ROWS; j++) {
      const sj = j + dj;
      if (sj < 0 || sj >= ROWS) continue;
      for (let i = 0; i < COLS; i++) {
        const si = i + di;
        if (si < 0 || si >= COLS) continue;
        tu[j * COLS + i] = u[sj * COLS + si];
        tv[j * COLS + i] = v[sj * COLS + si];
      }
    }
    u.set(tu);
    v.set(tv);
  }

  /**
   * Semi-Lagrangian advection: each node takes the velocity found where its water came from.
   * @param {number} dt
   */
  advect(dt) {
    const { u, v, tu, tv } = this;
    const k = dt / this.cell;
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < COLS; i++) {
        const n = j * COLS + i;
        const fx = Math.max(0, Math.min(COLS - 1.001, i - u[n] * k));
        const fy = Math.max(0, Math.min(ROWS - 1.001, j - v[n] * k));
        const i0 = Math.floor(fx);
        const j0 = Math.floor(fy);
        const tx = fx - i0;
        const ty = fy - j0;
        const a = j0 * COLS + i0;
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;
        tu[n] = u[a] * w00 + u[a + 1] * w10 + u[a + COLS] * w01 + u[a + COLS + 1] * w11;
        tv[n] = v[a] * w00 + v[a + 1] * w10 + v[a + COLS] * w01 + v[a + COLS + 1] * w11;
      }
    }
    u.set(tu);
    v.set(tv);
  }

  /**
   * One gentle smoothing pass, so stirred water spreads into soft swirls rather than streaks.
   * @param {number} share of each node's velocity that spreads to its four neighbours
   */
  diffuse(share) {
    const keep = 1 - share;
    const each = share / 4;
    const { u, v, tu, tv } = this;
    for (let j = 1; j < ROWS - 1; j++) {
      for (let i = 1; i < COLS - 1; i++) {
        const n = j * COLS + i;
        tu[n] = u[n] * keep + (u[n - 1] + u[n + 1] + u[n - COLS] + u[n + COLS]) * each;
        tv[n] = v[n] * keep + (v[n - 1] + v[n + 1] + v[n - COLS] + v[n + COLS]) * each;
      }
    }
    for (let j = 1; j < ROWS - 1; j++) {
      for (let i = 1; i < COLS - 1; i++) {
        const n = j * COLS + i;
        u[n] = tu[n];
        v[n] = tv[n];
      }
    }
  }

  /**
   * Scatter motes over the view the first time it is known.
   * @param {Camera} camera
   * @param {number} viewW
   * @param {number} viewH
   */
  seedMotes(camera, viewW, viewH) {
    for (let k = 0; k < MOTES; k++) {
      this.mx[k] = camera.x + (this.rng.next() - 0.5) * (viewW + 80);
      this.my[k] = camera.y + (this.rng.next() - 0.5) * (viewH + 80);
    }
    this.seeded = true;
  }

  /**
   * Carry motes with the currents and the stirred water; motes that leave the view return at its edge.
   * @param {CellStage} stage
   * @param {Camera} camera
   * @param {number} viewW
   * @param {number} viewH
   * @param {number} dt
   * @param {number} time
   */
  moveMotes(stage, camera, viewW, viewH, dt, time) {
    const out = this.scratch;
    const halfW = viewW / 2 + 40;
    const halfH = viewH / 2 + 40;
    for (let k = 0; k < MOTES; k++) {
      // Keep each mote in the camera's unwrapped frame.
      let x = camera.x + wrapDelta(this.mx[k] - camera.x, stage.width);
      let y = camera.y + wrapDelta(this.my[k] - camera.y, stage.height);
      if (Math.abs(x - camera.x) > halfW || Math.abs(y - camera.y) > halfH) {
        // Re-enter from a random point on the view's edge.
        const t = this.rng.next();
        const side = this.rng.int(0, 4);
        x = side < 2 ? camera.x + (t - 0.5) * 2 * halfW : camera.x + (side === 2 ? -halfW : halfW) * 0.98;
        y = side < 2 ? camera.y + (side === 0 ? -halfH : halfH) * 0.98 : camera.y + (t - 0.5) * 2 * halfH;
        this.mvx[k] = 0;
        this.mvy[k] = 0;
      }
      stage.water.sample(x, y, out);
      let vx = out[0];
      let vy = out[1];
      this.sample(x, y, out);
      // Near motes swing more with local stirring; all of them wobble a little as they drift, never so much
      // that it hides which way the current carries them.
      const d = this.depth[k];
      vx += out[0] * d + Math.sin(time * 0.6 + this.phase[k]) * 0.6;
      vy += out[1] * d + Math.cos(time * 0.5 + this.phase[k] * 1.3) * 0.6;
      this.mvx[k] = vx;
      this.mvy[k] = vy;
      this.mx[k] = x + vx * dt;
      this.my[k] = y + vy * dt;
    }
  }

  /**
   * Draw motes as soft specks that streak only when stirred water carries them fast.
   * @param {CanvasRenderingContext2D} ctx in world units, camera applied
   * @param {Camera} camera
   */
  drawMotes(ctx, camera) {
    const z = camera.zoom;
    ctx.lineCap = "round";
    for (let k = 0; k < MOTES; k++) {
      const x = camera.x + wrapDelta(this.mx[k] - camera.x, this.width);
      const y = camera.y + wrapDelta(this.my[k] - camera.y, this.height);
      const d = this.depth[k];
      const vx = this.mvx[k];
      const vy = this.mvy[k];
      const speed = Math.hypot(vx, vy);
      // The gentle current leaves a speck round; a passing swimmer's wake draws it into a streak.
      const len = Math.min(16, Math.max(0, speed - STREAK_FROM) * 0.3);
      ctx.strokeStyle = `rgba(220, 255, 240, ${(0.12 + 0.12 * d + Math.min(0.12, len * 0.012)).toFixed(3)})`;
      ctx.lineWidth = ((0.7 + d) * 2.4) / z;
      ctx.beginPath();
      ctx.moveTo(x - (vx / (speed || 1)) * len, y - (vy / (speed || 1)) * len);
      ctx.lineTo(x + 0.01 / z, y);
      ctx.stroke();
    }
  }
}
