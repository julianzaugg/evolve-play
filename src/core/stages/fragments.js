// @ts-check
// Gene fragments: horizontal gene transfer, as real microbes do it. When a cell is killed, its burst
// membrane can release a piece of DNA carrying one of its alleles; any cell that touches the fragment
// takes it up (transformation) and carries it as a plasmid until it divides, when the allele may be
// spliced into its daughters. Fragments are real variation from organisms that lived, never designed,
// and every cell follows the same rules: chance decides for wild cells, the player chooses for theirs.

import { G } from "../genome.js";

/** Most loose fragments in the water at once. */
export const MAX_FRAGMENTS = 64;
/** Fragments a cell can carry at once. */
export const HELD_SLOTS = 3;
/** Seconds a loose fragment lasts before it degrades. */
export const FRAGMENT_LIFETIME = 40;

/**
 * Genes a fragment can carry: those that change how a cell lives. Not specialisation, one of the two gates to
 * tissue: a line is to come by it itself, not take it from the first many-celled body it scavenges.
 */
export const CELL_GENES = Object.freeze([
  G.size,
  G.headSize,
  G.pseudopods,
  G.extrusomes,
  G.toxin,
  G.flagella,
  G.cilia,
  G.membrane,
  G.spines,
  G.diet,
  G.senses,
  G.eyes,
  G.adhesion,
  G.jet,
  G.chlorophyll,
  G.carotenoid,
  G.horns,
  G.limbGirth,
  G.grasp,
  G.intellect,
]);

/** Where a fragment came from, for the player. */
export const SOURCE = Object.freeze({ grazer: 0, hunter: 1, body: 2 });
/** @typedef {0 | 1 | 2} Source */

/**
 * @typedef {object} Fragment
 * @property {number} gene index into the genome
 * @property {number} value the allele, in [0, 1]
 * @property {Source} from
 */

/** Loose fragments in the water, as struct-of-arrays. */
export class FragmentPool {
  constructor() {
    this.x = new Float64Array(MAX_FRAGMENTS);
    this.y = new Float64Array(MAX_FRAGMENTS);
    this.gene = new Int8Array(MAX_FRAGMENTS);
    this.value = new Float32Array(MAX_FRAGMENTS);
    this.from = new Uint8Array(MAX_FRAGMENTS);
    this.age = new Float64Array(MAX_FRAGMENTS);
    /** Whether a fragment is still loose (it is taken up or degrades otherwise). */
    this.loose = new Uint8Array(MAX_FRAGMENTS);
    this.count = 0;
  }

  /**
   * Release a fragment; when the water is full the oldest one degrades to make room.
   * @param {number} x
   * @param {number} y
   * @param {number} gene
   * @param {number} value
   * @param {Source} from
   */
  add(x, y, gene, value, from) {
    let k = this.count;
    if (k >= MAX_FRAGMENTS) {
      k = 0;
      for (let i = 1; i < this.count; i++) if (this.age[i] > this.age[k]) k = i;
    } else {
      this.count++;
    }
    this.x[k] = x;
    this.y[k] = y;
    this.gene[k] = gene;
    this.value[k] = value;
    this.from[k] = from;
    this.age[k] = 0;
    this.loose[k] = 1;
  }

  /**
   * Age fragments and drop the degraded or taken-up ones, keeping the arrays packed.
   * @param {number} dt
   */
  update(dt) {
    let w = 0;
    for (let k = 0; k < this.count; k++) {
      const age = this.age[k] + dt;
      if (!this.loose[k] || age >= FRAGMENT_LIFETIME) continue;
      this.x[w] = this.x[k];
      this.y[w] = this.y[k];
      this.gene[w] = this.gene[k];
      this.value[w] = this.value[k];
      this.from[w] = this.from[k];
      this.age[w] = age;
      this.loose[w] = 1;
      w++;
    }
    this.count = w;
  }
}

/**
 * Fragments carried by each cell, keyed by agent slot. A slot's fragments must be cleared when its
 * cell dies or divides, because slots are reused.
 */
export class HeldFragments {
  /** @param {number} capacity agent capacity */
  constructor(capacity) {
    this.gene = new Int8Array(capacity * HELD_SLOTS).fill(-1);
    this.value = new Float32Array(capacity * HELD_SLOTS);
    this.from = new Uint8Array(capacity * HELD_SLOTS);
  }

  /** @param {number} slot */
  count(slot) {
    let n = 0;
    for (let k = 0; k < HELD_SLOTS; k++) if (this.gene[slot * HELD_SLOTS + k] >= 0) n++;
    return n;
  }

  /**
   * Take up a fragment. A cell already carrying this gene swaps it for the newer allele.
   * @param {number} slot
   * @param {number} gene
   * @param {number} value
   * @param {Source} from
   * @returns {boolean} false when every slot is full
   */
  take(slot, gene, value, from) {
    let free = -1;
    for (let k = 0; k < HELD_SLOTS; k++) {
      const i = slot * HELD_SLOTS + k;
      if (this.gene[i] === gene) {
        free = i;
        break;
      }
      if (free < 0 && this.gene[i] < 0) free = i;
    }
    if (free < 0) return false;
    this.gene[free] = gene;
    this.value[free] = value;
    this.from[free] = from;
    return true;
  }

  /** @param {number} slot */
  clear(slot) {
    this.gene.fill(-1, slot * HELD_SLOTS, (slot + 1) * HELD_SLOTS);
  }

  /**
   * The fragments a cell carries, as plain objects (for the player's choice; not for the tick loop).
   * @param {number} slot
   * @returns {Fragment[]}
   */
  list(slot) {
    /** @type {Fragment[]} */
    const out = [];
    for (let k = 0; k < HELD_SLOTS; k++) {
      const i = slot * HELD_SLOTS + k;
      if (this.gene[i] >= 0) out.push({ gene: this.gene[i], value: this.value[i], from: /** @type {Source} */ (this.from[i]) });
    }
    return out;
  }
}
