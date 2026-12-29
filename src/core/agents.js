// @ts-check
// Struct-of-arrays store for organisms. Slots are reused through a free list; phenotype traits used
// by the simulation are cached in typed arrays at spawn so the hot loop never re-expresses genomes.

import { restingDepth } from "./stages/depth.js";
import { GENE_COUNT } from "./genome.js";
import { express as expressAny } from "./phenotype.js";

/** @typedef {import("./genome.js").Genome} Genome */
/** @typedef {import("./phenotype.js").Phenotype} Phenotype */

/**
 * Energy a cell of this mass needs in store to divide.
 * @param {number} mass
 */
export function divisionEnergy(mass) {
  return 0.5 + 0.7 * mass;
}

/** An arc mask covering the whole membrane. */
const ALL_ROUND = 0xffffffff;

export class AgentStore {
  /**
   * @param {number} capacity
   * @param {(genome: Genome, layout?: Float32Array | null) => Phenotype} [express] how this stage reads a
   *   genome (a cell, a creature), with its layout if the stage keeps one
   * @param {{ layoutSize?: number, layoutOf?: (genome: Genome) => Float32Array }} [options] a layout per
   *   agent (a cell's, see `cell-layout.js`): player data kept beside its genome and read with it; a new
   *   agent with none given takes `layoutOf` its genome
   */
  constructor(capacity, express = expressAny, options = {}) {
    this.capacity = capacity;
    this.express = express;
    this.layoutSize = options.layoutSize ?? 0;
    this.layoutOf = options.layoutOf ?? null;
    /** Each agent's layout, `layoutSize` numbers a slot (empty for a stage that keeps none). */
    this.layouts = new Float32Array(capacity * this.layoutSize);
    /** Number of living agents. */
    this.count = 0;
    /** One past the highest slot ever used; loops run over [0, highWater). */
    this.highWater = 0;
    this.nextId = 1;

    this.alive = new Uint8Array(capacity);
    this.id = new Int32Array(capacity);
    this.parentId = new Int32Array(capacity);
    this.generation = new Int32Array(capacity);
    /**
     * The founding species of the cell's line, inherited at division (see `founders.js`): 0 for none (the
     * player's own line), else the founder's index plus one. A label for counting and showing species; no
     * rule reads it.
     */
    this.lineage = new Uint8Array(capacity);

    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    /** Position at the start of the tick, for render interpolation. */
    this.prevX = new Float64Array(capacity);
    this.prevY = new Float64Array(capacity);
    this.heading = new Float64Array(capacity);
    /** Swimming velocity relative to the water; currents carry the body on top of it. */
    this.vx = new Float64Array(capacity);
    this.vy = new Float64Array(capacity);
    /** Magnitude of the swimming velocity. */
    this.speed = new Float64Array(capacity);
    /** How hard the body is swimming, as a share of its top speed (above 1 when sprinting). */
    this.effort = new Float64Array(capacity);
    this.energy = new Float64Array(capacity);
    this.age = new Float64Array(capacity);
    /** Wander state for idle steering. */
    this.wander = new Float64Array(capacity);

    this.genomes = new Float32Array(capacity * GENE_COUNT);
    /** @type {(Phenotype | null)[]} */
    this.phenotype = new Array(capacity).fill(null);

    // Cached traits. Radius, mass, gape and engulfing reach are the body's current values, which grow
    // with it (see `setGrowth`); the `adult` arrays hold what the genome builds at full size.
    this.radius = new Float64Array(capacity);
    this.mass = new Float64Array(capacity);
    this.adultRadius = new Float64Array(capacity);
    /** Depth in the water column, 0 (surface film) to 1 (floor), and the depth the body rests at (see
     * `src/core/stages/depth.js`); set at spawn and whenever traits are cached, eased by the stage. */
    this.z = new Float64Array(capacity);
    this.restZ = new Float64Array(capacity);
    this.adultMass = new Float64Array(capacity);
    this.adultGape = new Float64Array(capacity);
    this.adultEngulf = new Float64Array(capacity);
    /** Body grown so far, as a share of adult mass (0..1]; radius goes with its square root. */
    this.growth = new Float64Array(capacity);
    this.maxSpeed = new Float64Array(capacity);
    this.turnRate = new Float64Array(capacity);
    /** Body length over width: long bodies resist sliding sideways. */
    this.aspect = new Float64Array(capacity);
    /** Cells in the body: 1, or a tissue body's count past the single-cell limit (`src/core/tissue.js`). */
    this.cells = new Uint16Array(capacity);
    this.metabolism = new Float64Array(capacity);
    this.senseRadius = new Float64Array(capacity);
    this.fieldOfView = new Float64Array(capacity);
    this.diet = new Float64Array(capacity);
    this.armour = new Float64Array(capacity);
    this.spines = new Float64Array(capacity);
    /** Share of the membrane the spikes cover. */
    this.spineCover = new Float64Array(capacity);
    /**
     * Where round the membrane a cell's parts act, as arc masks (see `cell-kit.js`; bit s covers the s-th
     * of 32 sectors from the tail round by the right flank): its mouths take food in, its jaws bite, its
     * pseudopods engulf, its spikes prick and its dart sacs fire. A body that places no parts (a creature)
     * acts all round.
     */
    this.mouthArc = new Uint32Array(capacity);
    this.jawArc = new Uint32Array(capacity);
    this.podArc = new Uint32Array(capacity);
    this.spikeArc = new Uint32Array(capacity);
    this.dartArc = new Uint32Array(capacity);
    /** Where its stylets drill and its tentacles seize, and how strong each is (0 for none; see `expressCell`). */
    this.styletArc = new Uint32Array(capacity);
    this.stylet = new Float64Array(capacity);
    this.tentacleArc = new Uint32Array(capacity);
    this.tentacles = new Float64Array(capacity);
    /** A tissue body's muscle, gut and brain, 0..1 each (0 for none). */
    this.muscle = new Float64Array(capacity);
    this.gut = new Float64Array(capacity);
    this.nerve = new Float64Array(capacity);
    /** Dart sacs a cell carries: each shortens its reload. */
    this.dartSacs = new Uint8Array(capacity);
    /** Share of food the mouth takes in. */
    this.mouth = new Float64Array(capacity);
    /** Jet strength and the speed a jump adds. */
    this.jet = new Float64Array(capacity);
    this.jetBurst = new Float64Array(capacity);
    this.gape = new Float64Array(capacity);
    this.engulf = new Float64Array(capacity);
    this.darts = new Float64Array(capacity);
    this.dartRange = new Float64Array(capacity);
    this.dartParalysis = new Float64Array(capacity);
    this.toxin = new Float64Array(capacity);
    this.reproduceAt = new Float64Array(capacity);
    this.lifespan = new Float64Array(capacity);

    this.free = new Int32Array(capacity);
    this.freeTop = 0;
    /** Slot of the last id found by `slotOf`. */
    this.lastSlot = 0;
  }

  /**
   * Genome of a slot as a live view into the store (copy it before mutating).
   * @param {number} slot
   * @returns {Genome}
   */
  genome(slot) {
    return this.genomes.subarray(slot * GENE_COUNT, (slot + 1) * GENE_COUNT);
  }

  /**
   * Layout of a slot as a live view into the store (copy it before changing it), or null for a stage that
   * keeps none.
   * @param {number} slot
   * @returns {Float32Array | null}
   */
  layout(slot) {
    return this.layoutSize ? this.layouts.subarray(slot * this.layoutSize, (slot + 1) * this.layoutSize) : null;
  }

  /**
   * Store a slot's layout: the one given, else its genome's (`layoutOf`). Returns the stored view.
   * @param {number} slot
   * @param {Genome} genome
   * @param {Float32Array | null | undefined} layout
   */
  storeLayout(slot, genome, layout) {
    const view = this.layout(slot);
    if (view) view.set(layout ?? /** @type {(g: Genome) => Float32Array} */ (this.layoutOf)(genome));
    return view;
  }

  /**
   * Express a slot's genome with its layout, as the store does at spawn.
   * @param {number} slot
   */
  expressSlot(slot) {
    return this.express(this.genome(slot), this.layout(slot));
  }

  /**
   * Add an organism. Returns its slot, or -1 when the store is full.
   * @param {Genome} genome copied into the store
   * @param {{ x: number, y: number, heading: number, energy: number, vx?: number, vy?: number, parentId?: number, generation?: number, growth?: number, lineage?: number, layout?: Float32Array | null }} init
   *   `growth` is how grown the body starts, as a share of adult mass (default 1, full grown); `layout` is
   *   copied in (default: its genome's, for a stage that keeps layouts)
   * @returns {number}
   */
  spawn(genome, init) {
    let slot;
    if (this.freeTop > 0) slot = this.free[--this.freeTop];
    else if (this.highWater < this.capacity) slot = this.highWater++;
    else return -1;

    this.genomes.set(genome, slot * GENE_COUNT);
    const p = this.express(genome, this.storeLayout(slot, genome, init.layout));
    this.phenotype[slot] = p;
    this.alive[slot] = 1;
    this.id[slot] = this.nextId++;
    this.parentId[slot] = init.parentId ?? 0;
    this.generation[slot] = init.generation ?? 0;
    this.lineage[slot] = init.lineage ?? 0;
    this.x[slot] = this.prevX[slot] = init.x;
    this.y[slot] = this.prevY[slot] = init.y;
    this.heading[slot] = init.heading;
    this.vx[slot] = init.vx ?? 0;
    this.vy[slot] = init.vy ?? 0;
    this.speed[slot] = Math.hypot(this.vx[slot], this.vy[slot]);
    this.effort[slot] = 0;
    this.energy[slot] = init.energy;
    this.age[slot] = 0;
    this.wander[slot] = 0;

    this.cacheTraits(slot, p, init.growth ?? 1);
    this.z[slot] = this.restZ[slot];
    this.count++;
    return slot;
  }

  /**
   * Replace a living cell's genome in place (an organism re-forming at fusion), re-expressing every trait
   * the simulation caches, as grown as it was. A layout given replaces its own; else it keeps its own.
   * @param {number} slot
   * @param {Genome} genome
   * @param {Float32Array | null} [layout]
   */
  setGenome(slot, genome, layout = null) {
    this.genomes.set(genome, slot * GENE_COUNT);
    const view = this.layout(slot);
    if (view && layout && layout !== view) view.set(layout);
    const p = this.express(genome, view);
    this.phenotype[slot] = p;
    this.cacheTraits(slot, p, this.growth[slot]);
  }

  /**
   * Cache the traits the simulation reads from a phenotype, so a tick never expresses a genome.
   * @param {number} slot
   * @param {Phenotype} p
   * @param {number} growth
   */
  cacheTraits(slot, p, growth) {
    this.adultRadius[slot] = p.radius;
    this.restZ[slot] = restingDepth(p.radius, p.photo);
    this.adultMass[slot] = p.mass;
    this.adultGape[slot] = p.gape;
    this.adultEngulf[slot] = p.engulf;
    this.maxSpeed[slot] = p.maxSwimSpeed;
    this.turnRate[slot] = p.turnRate;
    this.aspect[slot] = p.slip ?? p.aspect;
    this.cells[slot] = p.cells ?? 1;
    this.metabolism[slot] = p.metabolism;
    this.senseRadius[slot] = p.senseRadius;
    // Eyes widen the field of view; without eyes only touch and chemical sensing remain.
    this.fieldOfView[slot] = p.fieldOfView;
    this.diet[slot] = p.diet;
    this.armour[slot] = p.armour;
    this.spines[slot] = p.spines;
    this.spineCover[slot] = p.spineCover;
    this.mouthArc[slot] = p.mouthArc ?? ALL_ROUND;
    this.jawArc[slot] = p.jawArc ?? ALL_ROUND;
    this.podArc[slot] = p.podArc ?? ALL_ROUND;
    this.spikeArc[slot] = p.spikeArc ?? ALL_ROUND;
    this.dartArc[slot] = p.dartArc ?? ALL_ROUND;
    this.dartSacs[slot] = p.dartSacs ?? (p.darts > 0 ? 1 : 0);
    this.styletArc[slot] = p.styletArc ?? 0;
    this.stylet[slot] = p.stylet ?? 0;
    this.tentacleArc[slot] = p.tentacleArc ?? 0;
    this.tentacles[slot] = p.tentacles ?? 0;
    this.muscle[slot] = p.muscle ?? 0;
    this.gut[slot] = p.gut ?? 0;
    this.nerve[slot] = p.nerve ?? 0;
    this.mouth[slot] = p.mouth;
    this.jet[slot] = p.jet;
    this.jetBurst[slot] = p.jetBurst;
    this.setGrowth(slot, growth);
    this.darts[slot] = p.darts;
    this.dartRange[slot] = p.dartRange;
    this.dartParalysis[slot] = p.dartParalysis;
    this.toxin[slot] = p.toxin;
    this.reproduceAt[slot] = divisionEnergy(p.mass);
    // Long enough that old age is rare beside starving and being eaten: a lone cell may take several
    // minutes to divide, and a cell that dies of age before it can is no fun to play.
    this.lifespan[slot] = 175 + 125 * Math.sqrt(p.mass);
  }

  /**
   * Set how grown a body is, as a share of its adult mass: radius, mouth and engulfing reach scale with
   * the square root, mass in proportion. Speed, senses and the energy needed to divide are the adult's
   * from birth; resting upkeep follows the body grown (see `CellStage.burnRate`).
   * @param {number} slot
   * @param {number} growth (0, 1]
   */
  setGrowth(slot, growth) {
    const scale = Math.sqrt(growth);
    this.growth[slot] = growth;
    this.radius[slot] = this.adultRadius[slot] * scale;
    this.mass[slot] = this.adultMass[slot] * growth;
    this.gape[slot] = this.adultGape[slot] * scale;
    this.engulf[slot] = this.adultEngulf[slot] * scale;
  }

  /** @param {number} slot */
  kill(slot) {
    if (!this.alive[slot]) return;
    this.alive[slot] = 0;
    this.phenotype[slot] = null;
    this.free[this.freeTop++] = slot;
    this.count--;
  }

  /** How many more agents the store can hold. */
  get room() {
    return this.capacity - this.count;
  }

  /**
   * Find the slot of a living agent by id, or -1.
   * @param {number} id
   */
  slotOf(id) {
    // The same few ids (the player's above all) are looked up many times a frame.
    const hit = this.lastSlot;
    if (hit < this.highWater && this.alive[hit] && this.id[hit] === id) return hit;
    for (let i = 0; i < this.highWater; i++) {
      if (this.alive[i] && this.id[i] === id) {
        this.lastSlot = i;
        return i;
      }
    }
    return -1;
  }
}
