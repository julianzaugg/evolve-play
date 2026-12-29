// @ts-check
// Render-side currents: fine threads of suspended matter carried by the simulation's currents alone, each
// drawn as a short fading trail of where it has been. Threads gather where the water runs fast, and a
// trail's length and brightness follow the current's speed, so the streams winding through the pool can be
// seen and ridden while calm water barely shows. Purely visual: nothing here is read by the simulation.

import { Rng } from "../core/rng.js";
import { wrapDelta } from "../core/spatial.js";

/** @typedef {import("./camera.js").Camera} Camera */
/** @typedef {{ width: number, height: number, sample: (x: number, y: number, out: Float64Array) => void }} FlowField the water to follow (a stage's `water`) */

const THREADS = 170;
/** Points kept per trail. */
const POINTS = 14;
/** Seconds of simulated time between trail points: a trail shows about the last two seconds of drift. */
const POINT_EVERY = 0.13;
/** Current speed (world units per second) at which a trail is at its brightest: a stream's core. */
const BRIGHT_AT = 10;
/** Slowest current a thread is willing to start in, as a share of `BRIGHT_AT` (the rest start in streams). */
const CALM_SHARE = 0.12;
/** Seconds a thread lives, at least and at most, before it fades and starts again elsewhere. */
const LIFE_MIN = 4;
const LIFE_MAX = 9;

export class CurrentTrails {
  /** @param {string} seed */
  constructor(seed) {
    this.rng = new Rng(`${seed}/current-trails`);
    /** Trail points per thread, newest at `head`, in the camera's unwrapped frame. */
    this.px = new Float64Array(THREADS * POINTS);
    this.py = new Float64Array(THREADS * POINTS);
    /** Index of each thread's newest point, how many points it has, and its current position. */
    this.head = new Int32Array(THREADS);
    this.filled = new Int32Array(THREADS);
    this.x = new Float64Array(THREADS);
    this.y = new Float64Array(THREADS);
    /** Seconds lived and seconds to live; seconds since the last point was laid. */
    this.age = new Float64Array(THREADS);
    this.life = new Float64Array(THREADS);
    this.since = new Float64Array(THREADS);
    /** Current speed at the thread, smoothed, for its brightness. */
    this.speed = new Float64Array(THREADS);
    /** How near the lens a thread drifts (0.4 far .. 1 near), and the phase of its gentle snaking. */
    this.depth = new Float64Array(THREADS);
    this.phase = new Float64Array(THREADS);
    /** Seconds of simulated time, for the snaking. */
    this.time = 0;
    this.scratch = new Float64Array(2);
    this.seeded = false;
    this.width = 0;
    this.height = 0;
  }

  /**
   * Carry the threads along with the currents, restarting any that faded or left the view.
   * @param {FlowField} flow
   * @param {Camera} camera
   * @param {number} viewW visible width in world units
   * @param {number} viewH
   * @param {number} dt simulated seconds since the last frame (0 while paused)
   */
  update(flow, camera, viewW, viewH, dt) {
    this.width = flow.width;
    this.height = flow.height;
    const halfW = viewW / 2 + 30;
    const halfH = viewH / 2 + 30;
    if (!this.seeded) {
      // Start with threads part-way through their lives, so the view does not fade in all at once.
      for (let k = 0; k < THREADS; k++) {
        this.spawn(k, flow, camera, halfW, halfH);
        this.age[k] = this.rng.next() * this.life[k];
      }
      this.seeded = true;
    }
    if (dt <= 0) return;
    this.time += dt;
    const out = this.scratch;
    for (let k = 0; k < THREADS; k++) {
      // Keep each thread (and its trail) in the camera's unwrapped frame.
      const shiftX = wrapDelta(this.x[k] - camera.x, this.width) + camera.x - this.x[k];
      const shiftY = wrapDelta(this.y[k] - camera.y, this.height) + camera.y - this.y[k];
      if (shiftX !== 0 || shiftY !== 0) this.shift(k, shiftX, shiftY);
      this.age[k] += dt;
      const outside = Math.abs(this.x[k] - camera.x) > halfW || Math.abs(this.y[k] - camera.y) > halfH;
      if (this.age[k] >= this.life[k] || outside) {
        this.spawn(k, flow, camera, halfW, halfH);
        continue;
      }
      flow.sample(this.x[k], this.y[k], out);
      const speed = Math.hypot(out[0], out[1]);
      // Threads snake gently across the flow as they are carried, as loose filaments do, so trails read
      // as water rather than rain.
      const snake = Math.sin(this.time * 1.7 + this.phase[k]) * 0.3;
      this.x[k] += (out[0] - out[1] * snake) * dt;
      this.y[k] += (out[1] + out[0] * snake) * dt;
      this.speed[k] += (speed - this.speed[k]) * Math.min(1, dt * 3);
      this.since[k] += dt;
      if (this.since[k] >= POINT_EVERY) {
        this.since[k] = 0;
        this.lay(k);
      }
    }
  }

  /**
   * Start a thread somewhere in view, most likely in a stream.
   * @param {number} k
   * @param {FlowField} flow
   * @param {Camera} camera
   * @param {number} halfW
   * @param {number} halfH
   */
  spawn(k, flow, camera, halfW, halfH) {
    const out = this.scratch;
    let x = 0;
    let y = 0;
    let speed = 0;
    for (let tries = 0; tries < 6; tries++) {
      x = camera.x + (this.rng.next() * 2 - 1) * halfW;
      y = camera.y + (this.rng.next() * 2 - 1) * halfH;
      flow.sample(x, y, out);
      speed = Math.hypot(out[0], out[1]);
      if (this.rng.next() < Math.max(CALM_SHARE, speed / BRIGHT_AT)) break;
    }
    this.x[k] = x;
    this.y[k] = y;
    this.speed[k] = speed;
    this.age[k] = 0;
    this.life[k] = this.rng.range(LIFE_MIN, LIFE_MAX);
    this.depth[k] = this.rng.range(0.4, 1);
    this.phase[k] = this.rng.range(0, Math.PI * 2);
    this.since[k] = 0;
    this.filled[k] = 0;
    this.head[k] = 0;
    this.lay(k);
  }

  /**
   * Lay a trail point at the thread's position.
   * @param {number} k
   */
  lay(k) {
    const head = (this.head[k] + 1) % POINTS;
    this.head[k] = head;
    this.px[k * POINTS + head] = this.x[k];
    this.py[k * POINTS + head] = this.y[k];
    this.filled[k] = Math.min(POINTS, this.filled[k] + 1);
  }

  /**
   * Move a thread and its trail by a whole wrap of the arena, as the camera crosses an edge.
   * @param {number} k
   * @param {number} dx
   * @param {number} dy
   */
  shift(k, dx, dy) {
    this.x[k] += dx;
    this.y[k] += dy;
    for (let p = k * POINTS; p < (k + 1) * POINTS; p++) {
      this.px[p] += dx;
      this.py[p] += dy;
    }
  }

  /**
   * Draw each trail from its tail, faint, to its head, brighter, in a few steps.
   * @param {CanvasRenderingContext2D} ctx in world units, camera applied
   * @param {Camera} camera
   */
  draw(ctx, camera) {
    const z = camera.zoom;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let k = 0; k < THREADS; k++) {
      const n = this.filled[k];
      if (n < 2) continue;
      // Fade in and out over a second at each end of a thread's life.
      const fade = Math.min(1, this.age[k], this.life[k] - this.age[k]);
      const strength = Math.min(1, this.speed[k] / BRIGHT_AT);
      const d = this.depth[k];
      const alpha = 0.3 * d * fade * strength * strength;
      if (alpha < 0.01) continue;
      ctx.lineWidth = (0.6 + 1.1 * d) / z;
      const base = k * POINTS;
      const head = this.head[k];
      // Oldest point first; the live position closes the trail so it moves smoothly between points.
      const steps = 3;
      for (let step = 0; step < steps; step++) {
        const from = Math.floor((n * step) / steps);
        const to = Math.floor((n * (step + 1)) / steps);
        ctx.strokeStyle = `rgba(200, 245, 235, ${(alpha * ((step + 1) / steps)).toFixed(3)})`;
        ctx.beginPath();
        for (let q = from; q <= to; q++) {
          if (q >= n) {
            ctx.lineTo(this.x[k], this.y[k]);
            break;
          }
          const p = base + ((head - n + 1 + q + POINTS) % POINTS);
          if (q === from) ctx.moveTo(this.px[p], this.py[p]);
          else ctx.lineTo(this.px[p], this.py[p]);
        }
        ctx.stroke();
      }
    }
  }
}
