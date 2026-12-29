// @ts-check
// What a hydrothermal vent gives off, seen from above: bubbles and puffs of dark mineral water welling
// up at its mouth and spreading away from its edges on the plume the cells feel. Render-only: it reads the
// stage's water and terrain, keeps its own particles, and moves on simulation time, so it rests while
// the game is paused.

import { wrapDelta } from "../core/spatial.js";
import { VENT_CORE } from "../core/stages/terrain.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */

const TAU = Math.PI * 2;
/** Particles kept per vent: bubbles, and puffs of the mineral smoke. */
const BUBBLES = 48;
const PUFFS = 10;
/** New bubbles and puffs a second from a vent at full power. */
const BUBBLE_RATE = 16;
const PUFF_RATE = 2.2;

/** A small seeded generator, so each pool's vents bubble the same way every time. */
class Lcg {
  /** @param {string} seed */
  constructor(seed) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    this.s = h >>> 0 || 1;
  }

  next() {
    this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
}

/**
 * One kind of particle for every vent, in flat arrays: its place relative to its vent, age and life.
 */
class Particles {
  /** @param {number} capacity */
  constructor(capacity) {
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.age = new Float64Array(capacity);
    this.life = new Float64Array(capacity);
    this.size = new Float64Array(capacity);
    /** Seconds until this vent's next particle. */
    this.due = 0;
  }
}

export class VentBubbles {
  /** @param {string} seed */
  constructor(seed) {
    this.rng = new Lcg(`${seed}/vent-bubbles`);
    /** @type {{ bubbles: Particles, puffs: Particles }[]} */
    this.vents = [];
    this.scratch = new Float64Array(2);
  }

  /**
   * Carry every particle on the water and let new ones well up.
   * @param {CellStage} stage
   * @param {number} dt simulated seconds since the last frame (0 while paused)
   */
  update(stage, dt) {
    const T = stage.terrain;
    while (this.vents.length < T.ventCount) this.vents.push({ bubbles: new Particles(BUBBLES), puffs: new Particles(PUFFS) });
    if (dt <= 0) return;
    for (let v = 0; v < T.ventCount; v++) {
      const { bubbles, puffs } = this.vents[v];
      this.step(stage, v, bubbles, dt, BUBBLE_RATE, 1.4, 2.8, 1);
      this.step(stage, v, puffs, dt, PUFF_RATE, 2.5, 4.5, 0.55);
    }
  }

  /**
   * @param {CellStage} stage
   * @param {number} v
   * @param {Particles} p
   * @param {number} dt
   * @param {number} rate new particles a second at full power
   * @param {number} minLife
   * @param {number} maxLife
   * @param {number} carry how much of the plume's speed it takes (puffs are heavier and spread slower)
   */
  step(stage, v, p, dt, rate, minLife, maxLife, carry) {
    const T = stage.terrain;
    const out = this.scratch;
    const vx = T.ventX[v];
    const vy = T.ventY[v];
    for (let k = 0; k < p.age.length; k++) {
      if (p.life[k] <= 0) continue;
      p.age[k] += dt;
      if (p.age[k] >= p.life[k]) {
        p.life[k] = 0;
        continue;
      }
      out[0] = 0;
      out[1] = 0;
      stage.water.sample(vx + p.x[k], vy + p.y[k], out);
      // A little wobble of its own as it rises, so the bubbles do not march out in lines.
      const wob = (this.rng.next() - 0.5) * 6;
      p.x[k] += (out[0] * carry + wob) * dt;
      p.y[k] += (out[1] * carry + (this.rng.next() - 0.5) * 6) * dt;
    }
    p.due -= dt * rate * T.ventPower[v];
    while (p.due <= 0) {
      p.due += 1;
      let k = 0;
      while (k < p.life.length && p.life[k] > 0) k++;
      if (k === p.life.length) break;
      // Bubbles well up all over the mouth, most near its rim, where the hot water meets the cold.
      const a = this.rng.next() * TAU;
      const d = VENT_CORE * T.ventShape(v, a) * (0.25 + 0.65 * Math.sqrt(this.rng.next()));
      p.x[k] = Math.cos(a) * d;
      p.y[k] = Math.sin(a) * d;
      p.age[k] = 0;
      p.life[k] = minLife + (maxLife - minLife) * this.rng.next();
      p.size[k] = 0.45 + 0.7 * this.rng.next();
    }
  }

  /**
   * Draw the particles in world units (the context carries the camera transform).
   * @param {CanvasRenderingContext2D} ctx
   * @param {CellStage} stage
   * @param {{ x: number, y: number }} camera
   * @param {number} halfW half the view's width, in world units
   * @param {number} halfH
   */
  draw(ctx, stage, camera, halfW, halfH) {
    const T = stage.terrain;
    for (let v = 0; v < Math.min(T.ventCount, this.vents.length); v++) {
      const cx = camera.x + wrapDelta(T.ventX[v] - camera.x, stage.width);
      const cy = camera.y + wrapDelta(T.ventY[v] - camera.y, stage.height);
      if (Math.abs(cx - camera.x) > halfW + 160 || Math.abs(cy - camera.y) > halfH + 160) continue;
      const { bubbles, puffs } = this.vents[v];
      // Puffs: dark mineral water billowing out of the mouth, spreading and thinning as it goes.
      for (let k = 0; k < puffs.age.length; k++) {
        if (puffs.life[k] <= 0) continue;
        const t = puffs.age[k] / puffs.life[k];
        const r = (3 + 13 * t) * puffs.size[k];
        ctx.fillStyle = `rgba(22, 20, 18, ${(0.16 * (1 - t) * Math.min(1, t * 5)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx + puffs.x[k], cy + puffs.y[k], r, 0, TAU);
        ctx.fill();
      }
      // Bubbles: clear spheres with a bright rim and a glint, swelling a little as they rise and spread.
      ctx.lineWidth = 0.35;
      for (let k = 0; k < bubbles.age.length; k++) {
        if (bubbles.life[k] <= 0) continue;
        const t = bubbles.age[k] / bubbles.life[k];
        const r = bubbles.size[k] * (0.7 + 0.8 * t);
        const a = 0.75 * Math.min(1, t * 8) * (1 - t * t);
        const x = cx + bubbles.x[k];
        const y = cy + bubbles.y[k];
        ctx.fillStyle = `rgba(200, 225, 230, ${(0.12 * a).toFixed(3)})`;
        ctx.strokeStyle = `rgba(220, 240, 245, ${(0.7 * a).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.8 * a).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.28, 0, TAU);
        ctx.fill();
      }
    }
  }
}
