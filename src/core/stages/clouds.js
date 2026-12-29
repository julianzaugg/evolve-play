// @ts-check
// Toxin clouds: a toxic cell under attack, like many dinoflagellates, releases a cloud of toxin that
// spreads and fades over a few seconds, hurting and repelling every other cell inside it except its maker's
// own kind, which carries the same immunity. A cloud hangs at its maker's depth and touches nothing in another layer
// (depth.js; the user, 2026-12-28). Struct-of-arrays and fixed capacity, so the tick loop stays
// allocation-free.

import { GENE_COUNT } from "../genome.js";

/** Most clouds in the water at once. */
export const MAX_CLOUDS = 48;
/** Seconds a cloud lasts. */
export const CLOUD_LIFETIME = 4;

export class CloudPool {
  constructor() {
    this.x = new Float64Array(MAX_CLOUDS);
    this.y = new Float64Array(MAX_CLOUDS);
    /** The depth it hangs at, its maker's. */
    this.z = new Float64Array(MAX_CLOUDS);
    /** Radius when released; a cloud spreads to three times this as it fades. */
    this.radius = new Float64Array(MAX_CLOUDS);
    /** 0..1, from the releasing cell's toxin gene. */
    this.strength = new Float64Array(MAX_CLOUDS);
    this.age = new Float64Array(MAX_CLOUDS);
    /** Id of the cell that released it, which its own toxin cannot hurt. */
    this.owner = new Int32Array(MAX_CLOUDS);
    /** The maker's genome, so its kin (who share its immunity) are spared even after the maker dies. */
    this.genomes = new Float32Array(MAX_CLOUDS * GENE_COUNT);
    this.count = 0;
  }

  /**
   * Release a cloud; when the water is full the oldest makes room.
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {number} strength
   * @param {number} owner agent id
   * @param {ArrayLike<number>} genome the owner's genome
   * @param {number} [z] the depth it is released at
   */
  add(x, y, radius, strength, owner, genome, z = 0) {
    let k = this.count;
    if (k >= MAX_CLOUDS) {
      k = 0;
      for (let i = 1; i < this.count; i++) if (this.age[i] > this.age[k]) k = i;
    } else {
      this.count++;
    }
    this.x[k] = x;
    this.y[k] = y;
    this.z[k] = z;
    this.radius[k] = radius;
    this.strength[k] = strength;
    this.age[k] = 0;
    this.owner[k] = owner;
    for (let g = 0; g < GENE_COUNT; g++) this.genomes[k * GENE_COUNT + g] = genome[g];
  }

  /**
   * Current radius of a cloud.
   * @param {number} k
   */
  reach(k) {
    return this.radius[k] * (1 + 1.2 * (this.age[k] / CLOUD_LIFETIME));
  }

  /**
   * Current potency of a cloud: full at first, fading to nothing.
   * @param {number} k
   */
  potency(k) {
    return this.strength[k] * (1 - this.age[k] / CLOUD_LIFETIME);
  }

  /**
   * Age clouds and drop spent ones, keeping the arrays packed.
   * @param {number} dt
   */
  update(dt) {
    let w = 0;
    for (let k = 0; k < this.count; k++) {
      const age = this.age[k] + dt;
      if (age >= CLOUD_LIFETIME) continue;
      this.x[w] = this.x[k];
      this.y[w] = this.y[k];
      this.z[w] = this.z[k];
      this.radius[w] = this.radius[k];
      this.strength[w] = this.strength[k];
      this.owner[w] = this.owner[k];
      if (w !== k) this.genomes.copyWithin(w * GENE_COUNT, k * GENE_COUNT, (k + 1) * GENE_COUNT);
      this.age[w] = age;
      w++;
    }
    this.count = w;
  }
}
