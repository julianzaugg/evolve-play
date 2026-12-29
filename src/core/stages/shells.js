// @ts-check
// The shells hanging in the pool (the user, 2026-12-28: "Shells yes solid"): the glass skeletons that radiolarians,
// diatoms and their like leave behind, as Spore's cell stage has them. Each stands at the depth of one of the line's
// size tiers, in the way of the bodies that live there: a cell presses against its rim and slides round, hides behind it,
// and grows until what towered over it is a trinket. Nothing feeds on them. They hang in the water rather than stand in it
// (the user, 2026-12-28, second): the currents of their depth carry them, a swimmer's wake turns them, and a body that
// shoves one sets it going, a small one easily and a big one hardly. Laid out from the seed, on a stream of their own; where
// they have got to since is saved.

import { SIZE_TIERS } from "./cell-parts.js";
import { Circles } from "./circles.js";
import { TIER_STEP } from "./growth.js";
import { MEET_DEPTH, depthOfRadius } from "./depth.js";
import { wrapCoord, wrapDelta } from "../spatial.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("./terrain.js").Terrain} Terrain */

/** The kinds of shell: a radiolarian's lattice, a spoked wheel, a centric diatom's glass box. */
export const SHELL = Object.freeze({ lattice: 0, wheel: 1, frustule: 2 });

/** What stands in each tier's water, each kind named as often as it is common there. */
const MIXES = Object.freeze([
  [SHELL.wheel, SHELL.lattice],
  [SHELL.lattice, SHELL.lattice, SHELL.wheel],
  [SHELL.frustule, SHELL.frustule, SHELL.lattice],
  [SHELL.wheel, SHELL.lattice, SHELL.frustule],
  [SHELL.frustule, SHELL.wheel],
  [SHELL.frustule],
]);
/** Their radii, over that of the smallest body of their tier: most are small, a few tower over it. */
const SIZES = Object.freeze([0.55, 3.4]);
/** How many there are, by the room each has: this many of the tier's smallest radii across, squared. */
const ROOM = 30;
/** Water left clear between a shell and the next one or a rock, in the same radii: room for a body of the tier to pass. */
const CLEAR = 3.2;
/** How much of the depth two bodies meet across a shell stands in: its own tier, and little of its neighbours. */
export const SHELL_REACH = 0.55 * MEET_DEPTH;

/** Mass per unit of radius squared, a little under a cell's (`FOOD_DENSITY`): hollow glass, full of water. */
const SHELL_DENSITY = 0.0095;
/** Seconds one of radius 10 glides on after a shove; a bigger one longer, by the square root of its size. */
const GLIDE = 1.3;
/** The fastest a shove sends one, world units a second. */
const FASTEST = 70;

export class Shells extends Circles {
  /**
   * @param {Rng} rng a stream of its own
   * @param {Terrain} terrain whose rocks they keep clear of
   * @param {number} width
   * @param {number} height
   */
  constructor(rng, terrain, width, height) {
    super(width, height);
    /** @type {{ x: number, y: number, r: number, z: number, kind: number, tier: number }[]} */
    const made = [];
    SIZE_TIERS.forEach((tier, t) => {
      // The first tier has no smallest body: a step below the next one's.
      const body = tier.from > 0 ? tier.from : SIZE_TIERS[1].from / TIER_STEP;
      const mix = MIXES[t];
      const count = Math.round((width * height) / (ROOM * body) ** 2);
      const first = made.length;
      for (let n = 0; n < count; n++) {
        const r = body * (SIZES[0] + (SIZES[1] - SIZES[0]) * rng.next() ** 2.4);
        const kind = mix[rng.int(0, mix.length)];
        // Somewhere with room round it, or nowhere.
        for (let tries = 0; tries < 6; tries++) {
          const x = rng.next() * width;
          const y = rng.next() * height;
          if (terrain.rockGap(x, y) < r + CLEAR * body) continue;
          let near = false;
          for (let k = first; k < made.length && !near; k++) {
            near = Math.hypot(wrapDelta(x - made[k].x, width), wrapDelta(y - made[k].y, height)) < r + made[k].r + CLEAR * body;
          }
          if (near) continue;
          made.push({ x, y, r, z: depthOfRadius(body * 1.2), kind, tier: t });
          break;
        }
      }
    });
    /** The depth each stands at, what kind it is, and which tier's water it is in. */
    this.z = Float64Array.from(made, (m) => m.z);
    this.kind = Uint8Array.from(made, (m) => m.kind);
    this.tier = Uint8Array.from(made, (m) => m.tier);
    /** Whether depth separates them: without layers, all stand in everybody's way. */
    this.layered = true;
    /** How each moves through the water, on top of the current that carries it. */
    this.vx = new Float64Array(made.length);
    this.vy = new Float64Array(made.length);
    this.move = new Float64Array(4);
    this.set(Float64Array.from(made, (m) => m.x), Float64Array.from(made, (m) => m.y), Float64Array.from(made, (m) => m.r), made.length);
  }

  /**
   * Whether shell k is in the way of a body at a depth.
   * @override
   * @param {number} k
   * @param {number} z
   */
  counts(k, z) {
    return !this.layered || Math.abs(this.z[k] - z) <= SHELL_REACH;
  }

  /** What shell k weighs. @param {number} k */
  mass(k) {
    return SHELL_DENSITY * this.r[k] * this.r[k];
  }

  /**
   * Set shell k going faster, by a velocity.
   * @param {number} k
   * @param {number} dvx
   * @param {number} dvy
   */
  kick(k, dvx, dvy) {
    this.vx[k] += dvx;
    this.vy[k] += dvy;
    const speed = Math.hypot(this.vx[k], this.vy[k]);
    if (speed <= FASTEST) return;
    this.vx[k] *= FASTEST / speed;
    this.vy[k] *= FASTEST / speed;
  }

  /** Move shell k by an offset. @param {number} k @param {number} dx @param {number} dy */
  shift(k, dx, dy) {
    this.x[k] = wrapCoord(this.x[k] + dx, this.width);
    this.y[k] = wrapCoord(this.y[k] + dy, this.height);
  }

  /**
   * One tick of drifting: carried by the water, gliding on from the last shove, held out of the rocks and one another.
   * @param {number} dt seconds
   * @param {(x: number, y: number, out: Float64Array, z: number) => void} waterAt the water's velocity somewhere, at a depth
   * @param {Terrain} terrain
   */
  tick(dt, waterAt, terrain) {
    const out = this.move;
    for (let k = 0; k < this.count; k++) {
      waterAt(this.x[k], this.y[k], out, this.z[k]);
      this.shift(k, (out[0] + this.vx[k]) * dt, (out[1] + this.vy[k]) * dt);
      const slow = Math.exp(-dt / (GLIDE * Math.sqrt(this.r[k] / 10)));
      this.vx[k] *= slow;
      this.vy[k] *= slow;
    }
    this.part();
    for (let k = 0; k < this.count; k++) {
      if (!terrain.pushOut(this.x[k], this.y[k], this.r[k], out)) continue;
      this.shift(k, out[0], out[1]);
      const into = this.vx[k] * out[2] + this.vy[k] * out[3];
      if (into < 0) this.kick(k, -into * out[2], -into * out[3]);
    }
    this.index();
  }

  /** Shells of one tier's water that touch push apart, the lighter moving further. They are listed tier by tier. */
  part() {
    for (let a = 0; a < this.count; a++) {
      for (let b = a + 1; b < this.count && this.tier[b] === this.tier[a]; b++) {
        const min = this.r[a] + this.r[b];
        const dx = wrapDelta(this.x[b] - this.x[a], this.width);
        if (dx >= min || dx <= -min) continue;
        const dy = wrapDelta(this.y[b] - this.y[a], this.height);
        const d = Math.hypot(dx, dy);
        if (d >= min || d < 1e-6) continue;
        const nx = dx / d;
        const ny = dy / d;
        const share = this.mass(a) / (this.mass(a) + this.mass(b));
        const over = min - d;
        this.shift(a, -nx * over * (1 - share), -ny * over * (1 - share));
        this.shift(b, nx * over * share, ny * over * share);
        const closing = (this.vx[b] - this.vx[a]) * nx + (this.vy[b] - this.vy[a]) * ny;
        if (closing >= 0) continue;
        this.kick(a, nx * closing * (1 - share), ny * closing * (1 - share));
        this.kick(b, -nx * closing * share, -ny * closing * share);
      }
    }
  }
}
