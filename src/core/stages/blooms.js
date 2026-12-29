// @ts-check
// Blooms: upwellings of nutrients that come and go in the Cell stage's water. Each wells up somewhere,
// pours out algae and enriches the water for a minute or so, rides the currents, and fades. The richest
// food is in them and they move, so finding food is about going somewhere, not out-racing neighbours
// for the same patch. Pure and deterministic (its own stream); fixed-size typed arrays, so a snapshot
// restores it in place.

import { wrapCoord, wrapDelta } from "../spatial.js";
import { ALGAE_RICHNESS } from "./food.js";

/** @typedef {import("../rng.js").Rng} Rng */

/** Most blooms alive at once. */
export const MAX_BLOOMS = 4;
/** Seconds between blooms welling up, drawn evenly from this range. */
export const BLOOM_EVERY = Object.freeze([25, 55]);
/** A bloom's lifetime in seconds, drawn evenly from this range. */
export const BLOOM_LIFE = Object.freeze([60, 95]);
/** Seconds a bloom takes to swell to full strength, and to fade at the end of its life. */
export const BLOOM_RAMP = 10;
/** A bloom's radius (world units), drawn evenly from this range: about half a screen across. */
export const BLOOM_RADIUS = Object.freeze([110, 170]);
/** Algae sprouting per second in a bloom at full strength: 3.5 pieces of the first algae's richness. */
export const BLOOM_SPROUT = 3.5 / ALGAE_RICHNESS;
/** Nutrients a bloom adds to the water at its centre at full strength (the pool's richest water is about 0.9). */
export const BLOOM_NUTRIENT = 0.6;
/** How far a bloom wanders on its own, as a random walk on top of the currents (world units per second). */
export const BLOOM_WANDER = 3;

export class Blooms {
  constructor() {
    /** 1 while a slot holds a bloom. */
    this.live = new Uint8Array(MAX_BLOOMS);
    this.x = new Float64Array(MAX_BLOOMS);
    this.y = new Float64Array(MAX_BLOOMS);
    this.radius = new Float64Array(MAX_BLOOMS);
    this.age = new Float64Array(MAX_BLOOMS);
    this.life = new Float64Array(MAX_BLOOMS);
    /** Sprouts owed but not yet placed, so fractional rates add up. */
    this.owed = new Float64Array(MAX_BLOOMS);
    /** Each bloom's own drift heading, turning slowly. */
    this.heading = new Float64Array(MAX_BLOOMS);
    /** Seconds until the next bloom wells up. */
    this.wait = 8;
    /** How many blooms have welled up, for the HUD and tests. */
    this.made = 0;
  }

  /**
   * A bloom's strength now, 0..1: swelling, full, then fading.
   * @param {number} k
   */
  strength(k) {
    if (!this.live[k]) return 0;
    const a = this.age[k];
    const left = this.life[k] - a;
    return Math.max(0, Math.min(1, a / BLOOM_RAMP, left / BLOOM_RAMP));
  }

  /**
   * Nutrients the blooms add to the water at a point.
   * @param {number} x
   * @param {number} y
   * @param {number} width wrap-around arena
   * @param {number} height
   */
  nutrientAt(x, y, width, height) {
    let n = 0;
    for (let k = 0; k < MAX_BLOOMS; k++) {
      if (!this.live[k]) continue;
      const dx = wrapDelta(x - this.x[k], width);
      const dy = wrapDelta(y - this.y[k], height);
      const r = this.radius[k];
      const d2 = (dx * dx + dy * dy) / (r * r);
      if (d2 < 4) n += BLOOM_NUTRIENT * this.strength(k) * Math.exp(-2 * d2);
    }
    return n;
  }

  /**
   * Age and move the blooms, start new ones, and sprout their algae.
   * @param {number} dt
   * @param {Rng} rng
   * @param {{ width: number, height: number, flowAt: (x: number, y: number) => [number, number], sproutAt: (x: number, y: number) => void, startAt: (rng: Rng) => [number, number] }} world
   */
  update(dt, rng, world) {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = rng.range(BLOOM_EVERY[0], BLOOM_EVERY[1]);
      const k = this.live.indexOf(0);
      if (k >= 0) {
        const [x, y] = world.startAt(rng);
        this.live[k] = 1;
        this.x[k] = x;
        this.y[k] = y;
        this.radius[k] = rng.range(BLOOM_RADIUS[0], BLOOM_RADIUS[1]);
        this.age[k] = 0;
        this.life[k] = rng.range(BLOOM_LIFE[0], BLOOM_LIFE[1]);
        this.owed[k] = 0;
        this.heading[k] = rng.range(-Math.PI, Math.PI);
        this.made++;
      }
    }
    for (let k = 0; k < MAX_BLOOMS; k++) {
      if (!this.live[k]) continue;
      this.age[k] += dt;
      if (this.age[k] >= this.life[k]) {
        this.live[k] = 0;
        continue;
      }
      // Carried by the water, wandering a little on its own.
      const [fx, fy] = world.flowAt(this.x[k], this.y[k]);
      this.heading[k] += rng.normal() * 0.4 * Math.sqrt(dt);
      this.x[k] = wrapCoord(this.x[k] + (fx + Math.cos(this.heading[k]) * BLOOM_WANDER) * dt, world.width);
      this.y[k] = wrapCoord(this.y[k] + (fy + Math.sin(this.heading[k]) * BLOOM_WANDER) * dt, world.height);
      this.owed[k] += BLOOM_SPROUT * this.strength(k) * dt;
      while (this.owed[k] >= 1) {
        this.owed[k] -= 1;
        // Thickest at the centre, thinning out to the rim.
        const a = rng.range(-Math.PI, Math.PI);
        const d = Math.abs(rng.normal()) * this.radius[k] * 0.55;
        world.sproutAt(this.x[k] + Math.cos(a) * d, this.y[k] + Math.sin(a) * d);
      }
    }
  }
}
