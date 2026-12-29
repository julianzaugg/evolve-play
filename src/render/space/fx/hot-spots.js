// @ts-check
// Ground that glows: where a beam plays, where something burst, lava. A few places at a time, each cooling at
// its own pace, handed to the terrain's shader. Render-side only.

import { HOT_SPOTS } from "../../planet/planet-shaders.js";
import { angleBetween } from "../../../core/space/sphere-walk.js";

/** @typedef {{ dir: number[], radius: number, heat: number, cools: number }} HotSpot `cools` heat lost in a second */

export class HotSpots {
  constructor() {
    /** @type {HotSpot[]} */
    this.spots = [];
  }

  /**
   * Heat a place: a glow already there is stoked, else another is lit in place of the coolest.
   * @param {ArrayLike<number>} dir @param {number} radius world units @param {number} seconds to go cold @param {number} world the planet's radius
   * @param {number} [heat]
   */
  heat(dir, radius, seconds, world, heat = 1) {
    const at = [dir[0], dir[1], dir[2]];
    const near = this.spots.find((s) => Math.abs(s.radius - radius) < radius * 0.4 && angleBetween(s.dir, at) * world < radius * 0.45);
    if (near) {
      near.heat = Math.max(near.heat, heat);
      near.cools = heat / seconds;
      return;
    }
    if (this.spots.length >= HOT_SPOTS) {
      const coolest = this.spots.reduce((a, b) => (b.heat * b.radius < a.heat * a.radius ? b : a));
      this.spots.splice(this.spots.indexOf(coolest), 1);
    }
    this.spots.push({ dir: at, radius, heat, cools: heat / seconds });
  }

  /** @param {number} dt */
  cool(dt) {
    for (const s of this.spots) s.heat -= s.cools * dt;
    if (this.spots.some((s) => s.heat <= 0)) this.spots = this.spots.filter((s) => s.heat > 0);
  }

  /** @param {{ uHot: { value: import("three").Vector4[] }, uHeat: { value: Float32Array } }} u the planet view's */
  show(u) {
    for (let k = 0; k < HOT_SPOTS; k++) {
      const s = this.spots[k];
      u.uHeat.value[k] = s ? Math.min(1, s.heat) : 0;
      if (s) u.uHot.value[k].set(s.dir[0], s.dir[1], s.dir[2], s.radius);
    }
  }
}
