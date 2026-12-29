// @ts-check
// Nests and the eggs in them (the user, 2026-12-22: every line has a home where young hatch, are fed and are guarded).
// A nest is only a place some creatures call home: a mother lays in hers, or makes one where she is when home is far or
// she has none, so lines spread by making homes. Eggs are what their parents gave, no more: a hungry mouth can eat them.
//
// Nothing here knows a line or a species; a nest is one's own because one was hatched there, or made it.

import { GENE_COUNT } from "../genome.js";
import { ANATOMY_LENGTH } from "../anatomy/genes.js";
import { BORN, LOOKS, STORE, TISSUE } from "./creature-agents.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */

const NESTS = 96;
const EGGS = 128;
/** Fullness a young creature hatches with, from an egg that can pay for its body. */
export const BORN_FED = 0.6;
/** Seconds an egg takes to hatch once laid. */
export const HATCH = 22;
/** A home further off than this is too far to carry eggs to, metres. */
export const HOME_REACH = 45;
/** How near its nest a mother lays, metres. */
export const LAY_WITHIN = 2;
/** Seconds between counts of who lives where. */
const COUNT_EVERY = 1;
/** Seconds an empty nest nobody calls home stands. */
const FALLS = 40;

export class Nests {
  constructor() {
    this.capacity = NESTS;
    this.id = new Int32Array(NESTS);
    this.x = new Float64Array(NESTS);
    this.y = new Float64Array(NESTS);
    /** How far across half of it is, metres: as wide as its maker needs to sit in. */
    this.radius = new Float64Array(NESTS);
    /** Who calls it home, and the eggs and young there to guard. */
    this.members = new Uint16Array(NESTS);
    this.brood = new Uint16Array(NESTS);
    /** Seconds it has stood empty. */
    this.empty = new Float64Array(NESTS);
    this.nextId = 1;

    const f = () => new Float64Array(EGGS);
    this.eggs = {
      capacity: EGGS,
      count: 0,
      /** 0 for a free slot. */
      id: new Int32Array(EGGS),
      nextId: 1,
      x: f(),
      y: f(),
      energy: f(),
      full: f(),
      age: f(),
      /** Half its length, metres: about what a newborn of its weight would fill. */
      size: f(),
      /** The id of the mother still carrying it, or 0 once laid. */
      carrier: new Int32Array(EGGS),
      nest: new Int32Array(EGGS),
      parentId: new Int32Array(EGGS),
      lineage: new Uint16Array(EGGS),
      generation: new Int32Array(EGGS),
      genomes: new Float32Array(EGGS * GENE_COUNT),
      anatomies: new Float32Array(EGGS * ANATOMY_LENGTH),
      style: new Int32Array(EGGS),
      /** The mother's looks: her kind know her eggs from others. */
      looks: new Float32Array(EGGS * LOOKS),
    };
    this.wait = 0;
  }

  /** Make a nest; its slot, or -1 when there is no room. @param {number} x @param {number} y @param {number} [length] of its maker, metres */
  build(x, y, length = 0.8) {
    for (let k = 0; k < NESTS; k++) {
      if (this.id[k]) continue;
      this.id[k] = this.nextId++;
      this.x[k] = x;
      this.y[k] = y;
      this.radius[k] = nestRadius(length);
      this.members[k] = this.brood[k] = 0;
      this.empty[k] = 0;
      return k;
    }
    return -1;
  }

  /** The nest a creature calls home, or -1. @param {CreatureStage} s @param {number} i */
  homeOf(s, i) {
    const k = s.agents.home[i];
    return k >= 0 && this.id[k] === s.agents.homeId[i] ? k : -1;
  }

  /** @param {CreatureStage} s @param {number} i @param {number} k */
  settle(s, i, k) {
    s.agents.home[i] = k;
    s.agents.homeId[i] = k >= 0 ? this.id[k] : 0;
  }

  /**
   * An egg in its mother.
   * @param {CreatureStage} s
   * @param {number} mother
   * @param {{ genome: Float32Array, anatomy: Float32Array, style?: number }} young
   * @param {number} energy
   * @param {number} generation
   * @param {number} [line] the species it is of: its mother's, unless it begins one
   */
  conceive(s, mother, young, energy, generation, line = s.agents.lineage[mother]) {
    const E = this.eggs;
    const A = s.agents;
    let e = 0;
    while (e < EGGS && E.id[e]) e++;
    if (e >= EGGS) return false;
    E.count++;
    E.id[e] = E.nextId++;
    E.energy[e] = E.full[e] = energy;
    E.age[e] = 0;
    E.size[e] = 0.075 * Math.cbrt(A.adultMass[mother] * BORN);
    E.carrier[e] = A.id[mother];
    E.nest[e] = -1;
    E.parentId[e] = A.id[mother];
    E.lineage[e] = line;
    E.generation[e] = generation;
    E.genomes.set(young.genome, e * GENE_COUNT);
    E.anatomies.set(young.anatomy, e * ANATOMY_LENGTH);
    E.style[e] = young.style ?? 0;
    for (let q = 0; q < LOOKS; q++) E.looks[e * LOOKS + q] = A.looks[mother * LOOKS + q];
    A.carrying[mother]++;
    return true;
  }

  /** Lay what a mother carries, at a nest. @param {CreatureStage} s @param {number} i @param {number} k */
  lay(s, i, k) {
    const E = this.eggs;
    const A = s.agents;
    for (let e = 0, n = 0; e < EGGS; e++) {
      if (!E.id[e] || E.carrier[e] !== A.id[i]) continue;
      const a = n++ * 2.4;
      E.carrier[e] = 0;
      E.nest[e] = k;
      // Round the middle of the nest, clear of its rim.
      const out = Math.min(this.radius[k] * 0.6, E.size[e] * 1.2 * Math.sqrt(n));
      E.x[e] = this.x[k] + Math.cos(a) * out;
      E.y[e] = this.y[k] + Math.sin(a) * out;
      this.brood[k]++;
    }
    A.carrying[i] = 0;
    s.tell({ type: "lay", id: A.id[i], x: this.x[k], y: this.y[k] });
  }

  /** An egg is gone: eaten, or lost with its mother. @param {number} e */
  lose(e) {
    this.eggs.id[e] = 0;
    this.eggs.count--;
  }

  /** What a dead mother carried dies with her. @param {number} id */
  loseCarried(id) {
    const E = this.eggs;
    for (let e = 0; e < EGGS; e++) if (E.id[e] && E.carrier[e] === id) this.lose(e);
  }

  /** How unlike a creature's looks and an egg's are, squared. @param {import("./creature-agents.js").CreatureStore} A @param {number} i @param {number} e */
  unlike(A, i, e) {
    let sum = 0;
    for (let q = 0; q < LOOKS; q++) sum += (A.looks[i * LOOKS + q] - this.eggs.looks[e * LOOKS + q]) ** 2;
    return sum;
  }

  /** @param {CreatureStage} s @param {number} dt */
  tick(s, dt) {
    const E = this.eggs;
    const A = s.agents;
    for (let e = 0; e < EGGS; e++) {
      if (!E.id[e] || E.carrier[e]) continue;
      E.age[e] += dt;
      if (E.age[e] < HATCH || A.count >= A.capacity) continue;
      // It climbs out over the rim on its egg's side, clear of the eggs still there.
      const n = E.nest[e];
      let [hx, hy] = [E.x[e], E.y[e]];
      if (this.id[n]) {
        const a = Math.atan2(hy - this.y[n], hx - this.x[n]);
        const [ox, oy] = [this.x[n] + Math.cos(a) * this.radius[n] * 1.35, this.y[n] + Math.sin(a) * this.radius[n] * 1.35];
        if (s.ground.isOpen(ox, oy)) [hx, hy] = [ox, oy];
      }
      const slot = A.spawn({
        genome: E.genomes.subarray(e * GENE_COUNT, (e + 1) * GENE_COUNT),
        anatomy: E.anatomies.subarray(e * ANATOMY_LENGTH, (e + 1) * ANATOMY_LENGTH),
        x: hx, y: hy, heading: s.births.next() * Math.PI * 2, lineage: E.lineage[e], generation: E.generation[e], parentId: E.parentId[e], style: E.style[e],
      });
      const id = E.id[e];
      const nest = E.nest[e];
      // The young is what its egg can build: one of a bigger make than its parents hatches smaller for its kind.
      const pays = E.energy[e] / (A.adultMass[slot] * (TISSUE + STORE * BORN_FED));
      if (pays < BORN) {
        A.growth[slot] = pays;
        A.rescale(slot);
        A.health[slot] = A.toughness[slot];
      }
      A.energy[slot] = Math.min(A.store[slot], E.energy[e] - A.mass[slot] * TISSUE);
      this.lose(e);
      // A mother's enemies are her young's.
      const mother = s.slotOf(E.parentId[e]);
      if (mother >= 0 && A.grudge[mother] > 0) {
        A.grudge[slot] = A.grudge[mother];
        for (let q = 0; q < LOOKS; q++) A.enemy[slot * LOOKS + q] = A.enemy[mother * LOOKS + q];
      }
      if (nest >= 0 && this.id[nest]) this.settle(s, slot, nest);
      s.born++;
      s.tell({ type: "birth", id: A.id[slot], parentId: A.parentId[slot], lineage: A.lineage[slot] });
      s.kin.hatched(s, id, slot);
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = COUNT_EVERY;
    this.members.fill(0);
    this.brood.fill(0);
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      const k = this.homeOf(s, i);
      if (k < 0) continue;
      this.members[k]++;
      if (A.growth[i] < YOUNG) this.brood[k]++;
    }
    for (let e = 0; e < EGGS; e++) if (E.id[e] && !E.carrier[e]) this.brood[E.nest[e]]++;
    for (let k = 0; k < NESTS; k++) {
      if (!this.id[k]) continue;
      this.empty[k] = this.members[k] || this.brood[k] ? 0 : this.empty[k] + COUNT_EVERY;
      if (this.empty[k] > FALLS) this.id[k] = 0;
    }
  }
}

/** Below this share of its growth a creature is young: it keeps near its nest, and is fed there. */
export const YOUNG = 0.5;
/** How far a nest's mound of trodden earth reaches, times the nest's own radius. */
export const MOUND = 3.4;
/** How wide a nest is for the length of its maker, metres. @param {number} length */
export const nestRadius = (length) => Math.max(0.22, Math.min(1.2, length * 0.6));
