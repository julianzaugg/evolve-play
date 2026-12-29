// @ts-check
// Wakes: the faint trail of stirred water a swimming body leaves behind it, widening and fading as it
// settles. Render-only: each body's recent path is kept here (by agent id, since slots are reused),
// sampled on simulation time so wakes rest while the game is paused.
//
// A wake is drawn smooth: it starts at the body where it is drawn this frame, its points widen and fade by
// their age rather than their place in the list, its tail is cut at exactly `LIFE` seconds (so it shrinks
// continuously instead of losing a point at a time), and its edges are curves through the points' midpoints.

import { wrapDelta } from "../core/spatial.js";
import { meets } from "../core/stages/depth.js";
import { seenDepth } from "./cell-descent.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */

/** Seconds a stretch of wake lasts, and simulated seconds between the points that record it. */
const LIFE = 1.1;
const EVERY = 1 / 30;
/** Points kept per body: enough to cover its life. */
const POINTS = Math.ceil(LIFE / EVERY) + 2;
/** Slower than this (world units per second) and a body leaves no wake. */
const STILL = 4;
/** Speed at which a wake is as strong as it gets. */
const STRONG = 40;

export class Wakes {
  /** @param {number} capacity agent slots */
  constructor(capacity) {
    this.x = new Float64Array(capacity * POINTS);
    this.y = new Float64Array(capacity * POINTS);
    /** Stage time each point was laid, and how fast the body went there. */
    this.t = new Float64Array(capacity * POINTS);
    this.v = new Float32Array(capacity * POINTS);
    /** Per slot: the newest point's index, how many points are kept, and whose path it is. */
    this.head = new Int32Array(capacity);
    this.count = new Int32Array(capacity);
    this.owner = new Int32Array(capacity);
    this.since = 0;
    /** Scratch for drawing one wake: its points (live head first), their ages and sideways directions. */
    const n = POINTS + 2;
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.age = new Float64Array(n);
    this.nx = new Float64Array(n);
    this.ny = new Float64Array(n);
    this.ex = new Float64Array(n);
    this.ey = new Float64Array(n);
  }

  /**
   * Lay a point on every swimming body's path, now and then.
   * @param {CellStage} s
   * @param {Float64Array} sx drawn positions (camera-relative world units, see the stage renderer)
   * @param {Float64Array} sy
   * @param {number} dt simulated seconds since the last frame
   */
  update(s, sx, sy, dt) {
    if (dt <= 0) return;
    this.since += dt;
    if (this.since < EVERY) return;
    this.since = 0;
    const A = s.agents;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || A.id[i] !== this.owner[i]) {
        this.owner[i] = A.alive[i] ? A.id[i] : 0;
        this.count[i] = 0;
      }
      if (!A.alive[i]) continue;
      const h = (this.head[i] + 1) % POINTS;
      const k = i * POINTS + h;
      this.x[k] = sx[i];
      this.y[k] = sy[i];
      this.t[k] = s.time;
      this.v[k] = A.speed[i];
      this.head[i] = h;
      this.count[i] = Math.min(POINTS, this.count[i] + 1);
    }
  }

  /**
   * Draw every wake in view (the context carries the camera transform).
   * @param {CanvasRenderingContext2D} ctx
   * @param {CellStage} s
   * @param {Float64Array} sx
   * @param {Float64Array} sy
   * @param {(x: number, y: number, r: number) => boolean} inView
   */
  draw(ctx, s, sx, sy, inView) {
    const A = s.agents;
    const P = this.px;
    const Q = this.py;
    const G = this.age;
    // With depth layers, only wakes in the player's layer.
    const seen = seenDepth(s);
    for (let i = 0; i < A.highWater; i++) {
      const n = this.count[i];
      if (n < 2 || !A.alive[i]) continue;
      if (seen >= 0 && !meets(seen, A.z[i])) continue;
      const r = A.radius[i];
      if (!inView(sx[i], sy[i], r * 8)) continue;
      const base = i * POINTS;
      // The live head, then the points laid, newest first, while they are younger than LIFE; the last is
      // cut where the wake is exactly LIFE old. Points are placed beside the head across the wrap.
      const ax = sx[i];
      const ay = sy[i];
      P[0] = ax;
      Q[0] = ay;
      G[0] = 0;
      let m = 1;
      let speed = 0;
      let weight = 0;
      for (let step = 0; step < n; step++) {
        const k = base + ((this.head[i] - step + POINTS) % POINTS);
        const age = s.time - this.t[k];
        const x = ax + wrapDelta(this.x[k] - ax, s.width);
        const y = ay + wrapDelta(this.y[k] - ay, s.height);
        if (age >= LIFE) {
          // Cut the last stretch where it turns LIFE old.
          const f = Math.max(0, Math.min(1, (LIFE - G[m - 1]) / Math.max(1e-6, age - G[m - 1])));
          P[m] = P[m - 1] + (x - P[m - 1]) * f;
          Q[m] = Q[m - 1] + (y - Q[m - 1]) * f;
          G[m] = LIFE;
          m++;
          break;
        }
        P[m] = x;
        Q[m] = y;
        G[m] = Math.max(G[m - 1], age);
        speed += this.v[k] * (1 - age / LIFE);
        weight += 1 - age / LIFE;
        m++;
      }
      if (m < 3 || weight <= 0) continue;
      // As strong as the body swam lately, so a wake settles away when it stops rather than vanishing.
      const strength = Math.min(1, Math.max(0, (speed / weight - STILL) / (STRONG - STILL)));
      if (strength <= 0) continue;
      const gx = P[m - 1] - P[0];
      const gy = Q[m - 1] - Q[0];
      if (gx * gx + gy * gy < r * r * 0.5) continue;
      // Each point's sideways direction, along the path smoothed over its neighbours either side.
      for (let j = 0; j < m; j++) {
        const a = Math.max(0, j - 2);
        const b = Math.min(m - 1, j + 2);
        const dx = P[b] - P[a];
        const dy = Q[b] - Q[a];
        const len = Math.hypot(dx, dy) || 1;
        this.nx[j] = -dy / len;
        this.ny[j] = dx / len;
      }
      const fade = (/** @type {number} */ alpha) => {
        const g = ctx.createLinearGradient(P[0], Q[0], P[m - 1], Q[m - 1]);
        g.addColorStop(0, `rgba(210, 236, 240, ${(alpha * strength).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(210, 236, 240, ${(alpha * strength * 0.45).toFixed(3)})`);
        g.addColorStop(1, "rgba(210, 236, 240, 0)");
        return g;
      };
      // Spreading as it ages, the way stirred water does: fast at first, then slower.
      const spread = (/** @type {number} */ j, /** @type {number} */ side) => side * r * (0.3 + 1.6 * Math.sqrt(G[j] / LIFE));
      // Stirred water: a pale band behind the body, widening and fading as it spreads ...
      ctx.fillStyle = fade(0.05);
      ctx.beginPath();
      this.edge(m, 1, spread);
      this.curve(ctx, m, false, true);
      this.edge(m, -1, spread);
      this.curve(ctx, m, true, false);
      ctx.closePath();
      ctx.fill();
      // ... between the two arms of a V of ripples, opening as they spread.
      ctx.strokeStyle = fade(0.035);
      ctx.lineWidth = Math.max(0.3, r * 0.07);
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const side of [1.2, -1.2]) {
        this.edge(m, side, spread);
        this.curve(ctx, m, false, true);
      }
      ctx.stroke();
    }
  }

  /**
   * One edge of a wake into `ex`, `ey`: each point pushed sideways by `spread`.
   * @param {number} m
   * @param {number} side
   * @param {(j: number, side: number) => number} spread
   */
  edge(m, side, spread) {
    for (let j = 0; j < m; j++) {
      const w = spread(j, side);
      this.ex[j] = this.px[j] + this.nx[j] * w;
      this.ey[j] = this.py[j] + this.ny[j] * w;
    }
  }

  /**
   * Trace the edge in `ex`, `ey` as a smooth curve through its points' midpoints (quadratic pieces with the
   * points as controls), from the head or, `reverse`d, from the tail.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} m
   * @param {boolean} reverse
   * @param {boolean} start begin a new subpath (else carry on from where the path is)
   */
  curve(ctx, m, reverse, start) {
    const X = this.ex;
    const Y = this.ey;
    const at = (/** @type {number} */ j) => (reverse ? m - 1 - j : j);
    if (start) ctx.moveTo(X[at(0)], Y[at(0)]);
    else ctx.lineTo(X[at(0)], Y[at(0)]);
    for (let j = 1; j < m - 1; j++) {
      const a = at(j);
      const b = at(j + 1);
      ctx.quadraticCurveTo(X[a], Y[a], (X[a] + X[b]) / 2, (Y[a] + Y[b]) / 2);
    }
    ctx.lineTo(X[at(m - 1)], Y[at(m - 1)]);
  }
}
