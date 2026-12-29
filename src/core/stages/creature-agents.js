// @ts-check
// Creatures as struct-of-arrays: state, genes, and the traits read from each body once, at birth. A trait the tick reads is
// always one of these arrays, never a body or a physiology.

import { G, GENE_COUNT } from "../genome.js";
import { ANATOMY_LENGTH } from "../anatomy/genes.js";
import { authoredOnly } from "../anatomy/authored.js";
import { anatomyOf } from "../anatomy/build.js";
import { physiologyOf } from "../anatomy/physiology.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("../anatomy/genes.js").AnatomyGenes} AnatomyGenes */

/** What a creature is doing. */
export const DO = Object.freeze({ wander: 0, graze: 1, scavenge: 2, stalk: 3, chase: 4, flee: 5, rest: 6, herd: 7, court: 8, defend: 9, nest: 10, home: 11, feed: 12, raid: 13, follow: 14, show: 15, hide: 16, haul: 17, mingle: 18 });
/** @type {readonly string[]} */
export const DOING = Object.freeze(Object.keys(DO));
/** What killed a creature. */
export const DEATH = Object.freeze({ starved: 0, killed: 1, aged: 2 });

/** Energy a body stores, per kilogram. */
export const STORE = 520;
/** Energy a kilogram of body takes to build, and gives to what eats it. */
export const TISSUE = 330;
/** Share of adult mass a creature is born with. */
export const BORN = 0.1;
/** Hit points of a 1 kg body; they go with mass to the three quarters. */
const TOUGH = 15;
/** Eating pace of a head this many square metres across, joules a second, for food its mouth is made for. */
const BITE_AREA = 0.0026;
const BITE_PACE = 220;
/** Seconds a 9 kg creature takes to grow up at best, and lives. Both go with mass to the quarter. */
const GROW = 150;
const LIFE = 620;
const REFERENCE = 9;
/** Extra upkeep of a full set of keen senses and of a full brain, as a share of the body's own. */
const SENSE_COST = 0.22;
const BRAIN_COST = 0.3;
/** How much of its own weight a creature holds up: by its limbs' grip, by its bite for its weight (each doubling adds as much), and at most. */
const HAND_GRIP = 0.2;
const JAW_GRIP = 0.13;
const MOST_GRIP = 0.6;
/** The fastest any body turns, radians a second: quicker than this its feet cannot step round without crossing. */
const TURN_MOST = 3;
/** How many numbers a creature is recognised by. */
export const LOOKS = 8;

/**
 * The body that grows from an anatomy, and what it can do on land. A part with no mesh, made in Blender or in code, does not
 * develop: its genes stay and drift, and what is built, costed and drawn is the same body (docs/design/creature-stage.md, "Bodies").
 * @param {AnatomyGenes} anat
 */
export function develop(anat) {
  const developed = authoredOnly(anat, { coded: true }).anat;
  const anatomy = anatomyOf(developed, null, { rigblocks: "genes" });
  return { developed, anatomy, physiology: physiologyOf(anatomy, "land") };
}

/**
 * How fast a body takes in food, joules a second: by the breadth of its head, a little more than in proportion, so feeding
 * keeps up with upkeep (mass to the three quarters) as bodies grow.
 * @param {import("../anatomy/build.js").Anatomy} anatomy
 */
export function eatingPace(anatomy) {
  const [, w, h] = anatomy.head.radii;
  return BITE_PACE * ((w * h) / BITE_AREA) ** 1.125;
}

/**
 * Whether a body has something to hold and use a tool with: a hand, a tentacle or a claw, walked on or not. Jaws do not
 * count. A line must have this before it can lead a tribe (the user, 2026-12-24).
 * @param {{ grip: number }} physiology
 */
export const canGrasp = (physiology) => HAND_GRIP * physiology.grip >= 0.1;

export class CreatureStore {
  /** @param {number} capacity */
  constructor(capacity) {
    const f = () => new Float64Array(capacity);
    this.capacity = capacity;
    this.count = 0;
    /** One past the highest slot used. */
    this.highWater = 0;
    this.nextId = 1;
    this.alive = new Uint8Array(capacity);
    this.id = new Int32Array(capacity);
    this.parentId = new Int32Array(capacity);
    this.generation = new Int32Array(capacity);
    /** The founding line (its index), for counting and showing. No rule reads it. */
    this.lineage = new Uint16Array(capacity);

    this.x = f();
    this.y = f();
    /** Position and heading at the start of the tick, for interpolation. */
    this.prevX = f();
    this.prevY = f();
    this.prevHeading = f();
    this.heading = f();
    this.speed = f();
    this.energy = f();
    this.health = f();
    /** Breath for a burst, 0..1, and tiredness that only rest takes away, 0..1. */
    this.breath = f();
    this.fatigue = f();
    this.age = f();
    /** Share of adult mass grown. */
    this.growth = f();
    /** Seconds until it may bite, breed and call again. */
    this.biteWait = f();
    this.breedWait = f();
    this.callWait = f();

    this.doing = new Uint8Array(capacity);
    /** How much it wanted what it is doing, so it holds to it. */
    this.want = f();
    this.nextThought = f();
    /** Where it is going, and the creature, square or carcass it is about (-1 none). */
    this.goalX = f();
    this.goalY = f();
    this.goal = new Int32Array(capacity);
    /** That creature's id, since a slot is reused. */
    this.goalId = new Int32Array(capacity);
    /** Highest pace it wants: a share of its walk, or above 1 a burst. */
    this.pace = f();
    /** Who last bit it (an id), and how long ago. */
    this.biterId = new Int32Array(capacity);
    this.sinceBitten = f();
    /** A call it heard: where, and how long ago. */
    this.heardX = f();
    this.heardY = f();
    this.sinceHeard = f();
    /** The young one of its nest that last cried to it for food (an id). */
    this.cried = new Int32Array(capacity);
    /** What it last did that the drawing plays once: counts of bites, calls, wounds and mouthfuls. */
    this.bites = new Uint16Array(capacity);
    this.calls = new Uint16Array(capacity);
    this.wounds = new Uint16Array(capacity);
    /** Seconds left of the fright that carries a bitten creature off faster than it could run in cold blood, and of a hunter gathering itself before it breaks cover. */
    this.fright = f();
    this.gathers = f();
    this.eating = new Uint8Array(capacity);
    /** What plants it last ate of: 1 leaves and grass, 2 fruit. */
    this.fare = new Uint8Array(capacity);
    /** How well it is hidden by the plants it is in, 0..1 (creature-cover.js). */
    this.hidden = f();
    /** The nest it calls home, by slot and id (-1 none; see `creature-nests.js`), and the eggs it carries. */
    this.home = new Int32Array(capacity);
    this.homeId = new Int32Array(capacity);
    this.carrying = new Uint8Array(capacity);
    /** Whom it follows (an id, 0 nobody) and for how much longer (see `creature-company.js`). */
    this.leader = new Int32Array(capacity);
    this.follows = f();
    this.greetWait = f();
    /** Seconds of a display still to go, and until it may make another. */
    this.shows = f();
    this.showWait = f();
    /** Whom it keeps company with (an id, 0 nobody), for how much longer, whether they have come together, and until it seeks any again (`mingle`). */
    this.mingler = new Int32Array(capacity);
    this.mingles = f();
    this.met = new Uint8Array(capacity);
    this.mingleWait = f();
    /** The looks of what last harmed it or its kin, and how much longer it minds, seconds. */
    this.grudge = f();
    this.enemy = new Float32Array(capacity * LOOKS);

    /** What it holds (`HOLDS`, creature-grips.js): the slot of the carcass or creature, its id, and whether off the ground. */
    this.holds = new Uint8Array(capacity);
    this.held = new Int32Array(capacity);
    this.heldId = new Int32Array(capacity);
    this.lifts = new Uint8Array(capacity);
    this.grabWait = f();
    /** What tool it has in its hands (`TOOL`, creature-tools.js), and how often it has been used. */
    this.tool = new Uint8Array(capacity);
    this.uses = new Uint8Array(capacity);
    /** Who has hold of it (an id, the last of several), whether it is off its feet, and the weight of those that hang on to it. */
    this.heldBy = new Int32Array(capacity);
    this.aloft = new Uint8Array(capacity);
    this.burden = f();
    /** What it carries or drags as a share of its own weight, and what of its pace all that leaves it. */
    this.load = f();
    this.ease = f();

    this.genomes = new Float32Array(capacity * GENE_COUNT);
    this.anatomies = new Float32Array(capacity * ANATOMY_LENGTH);
    this.looks = new Float32Array(capacity * LOOKS);
    /** Which looks it has, for the drawing (creature-designs.js): inherited with its parts, and read by no rule. */
    this.style = new Int32Array(capacity);
    /** Goes up each time a living creature's body is changed (creature-species.js), so that the drawing makes it anew. */
    this.shape = new Int32Array(capacity);

    // Traits of the grown body.
    this.adultMass = f();
    this.walk = f();
    this.sprint = f();
    /** How fast it swims, m/s, and how tall it stands, metres: what it can wade. */
    this.swim = f();
    this.tall = f();
    this.turn = f();
    this.upkeep = f();
    this.damage = f();
    this.intake = f();
    this.plant = f();
    this.meat = f();
    /** Share of a plant it can live on (see `creature-food.js`). */
    this.digests = f();
    this.sight = f();
    /** Cosine of half its field of view. */
    this.view = f();
    this.defence = f();
    /** How heavy a thing it holds up, a share of its own weight, and whether in its hands: its mouth is then free. */
    this.grip = f();
    this.handy = new Uint8Array(capacity);
    this.reach = f();
    this.length = f();
    this.girth = f();
    this.growTime = f();
    this.life = f();
    /** How much of its food it looks for as meat, how close it keeps to its own, how soon it notices. */
    this.taste = f();
    this.social = f();
    this.wits = f();

    // The same, as big as it is now (`rescale`).
    this.mass = f();
    this.store = f();
    this.toughness = f();
    this.radius = f();
    this.bite = f();
    /** 0..1 of its adult length. */
    this.size = f();
  }

  /** @param {number} i */
  genomeOf(i) {
    return this.genomes.subarray(i * GENE_COUNT, (i + 1) * GENE_COUNT);
  }

  /** @param {number} i */
  anatomyOf(i) {
    return this.anatomies.subarray(i * ANATOMY_LENGTH, (i + 1) * ANATOMY_LENGTH);
  }

  /**
   * Add a creature; -1 when there is no room.
   * @param {{ genome: Genome, anatomy: AnatomyGenes, x: number, y: number, heading: number, lineage: number, generation?: number, parentId?: number, growth?: number, fed?: number, style?: number }} o
   *   `fed` is how full it is, 0..1
   */
  spawn(o) {
    let i = 0;
    while (i < this.highWater && this.alive[i]) i++;
    if (i >= this.capacity) return -1;
    this.highWater = Math.max(this.highWater, i + 1);
    this.count++;
    this.alive[i] = 1;
    this.id[i] = this.nextId++;
    this.parentId[i] = o.parentId ?? 0;
    this.generation[i] = o.generation ?? 0;
    this.lineage[i] = o.lineage;
    this.style[i] = o.style ?? 0;
    this.shape[i] = 0;
    this.x[i] = this.prevX[i] = o.x;
    this.y[i] = this.prevY[i] = o.y;
    this.heading[i] = this.prevHeading[i] = o.heading;
    for (const a of [this.speed, this.fatigue, this.age, this.biteWait, this.callWait, this.want, this.nextThought]) a[i] = 0;
    for (const a of [this.bites, this.calls, this.wounds, this.fright, this.gathers, this.eating, this.fare, this.doing, this.biterId, this.homeId, this.carrying, this.cried, this.leader, this.follows, this.greetWait, this.shows, this.showWait, this.mingler, this.mingles, this.met, this.mingleWait, this.grudge, this.hidden, this.holds, this.tool, this.uses, this.heldId, this.lifts, this.grabWait, this.heldBy, this.aloft, this.burden, this.load]) a[i] = 0;
    this.ease[i] = 1;
    this.goal[i] = this.home[i] = this.held[i] = -1;
    this.goalId[i] = 0;
    this.pace[i] = 0;
    this.goalX[i] = o.x;
    this.goalY[i] = o.y;
    this.sinceBitten[i] = this.sinceHeard[i] = 1e6;
    this.breath[i] = 1;
    this.growth[i] = o.growth ?? BORN;
    this.genomes.set(o.genome, i * GENE_COUNT);
    this.anatomies.set(o.anatomy, i * ANATOMY_LENGTH);
    this.cache(i);
    this.breedWait[i] = 0;
    this.rescale(i);
    this.health[i] = this.toughness[i];
    this.energy[i] = this.store[i] * (o.fed ?? 0.5);
    return i;
  }

  /** Read the body's traits. @param {number} i */
  cache(i) {
    const { anatomy, physiology: p } = develop(this.anatomyOf(i));
    const g = this.genomeOf(i);
    const m = p.mass;
    const quarter = (m / REFERENCE) ** 0.25;
    this.adultMass[i] = m;
    this.walk[i] = p.walkSpeed;
    this.sprint[i] = p.sprintSpeed;
    this.swim[i] = p.swimSpeed;
    this.tall[i] = anatomy.bounds.max[2] - anatomy.bounds.min[2];
    this.turn[i] = Math.min(TURN_MOST, p.turnRate * 1.4);
    this.upkeep[i] = p.upkeep * (1 + SENSE_COST * g[G.senses] + BRAIN_COST * g[G.intellect]);
    // Force, quickness, and an edge: a mouth made for meat cuts, one made for leaves only pinches.
    this.damage[i] = Math.sqrt(p.biteForce) * Math.max(0.4, Math.min(2, p.biteSpeed)) * (0.7 + 0.9 * p.diet.meat ** 2);
    this.intake[i] = eatingPace(anatomy);
    // A gut good at one food is poor at another: what a mouth is only fair at feeds it far less than what it is made for.
    this.plant[i] = p.diet.plant ** 2;
    this.meat[i] = p.diet.meat ** 2;
    // Small bodies burn fast and have short guts, so they pick the tender parts; big ones can live on coarse stuff.
    this.digests[i] = Math.max(0.15, Math.min(0.95, 0.4 + 0.1 * Math.log2(m)));
    this.sight[i] = Math.min(55, Math.max(3, p.sightLand * (0.55 + 0.9 * g[G.senses])));
    this.view[i] = Math.cos(Math.min(Math.PI, (p.fieldOfView * Math.PI) / 360));
    this.defence[i] = p.defence;
    // Arms and tentacles hold by their build, jaws by how hard they close for the body's weight.
    const hands = HAND_GRIP * p.grip;
    this.handy[i] = canGrasp(p) && anatomy.parts.some((q) => q.role === "arm") ? 1 : 0;
    this.grip[i] = Math.min(MOST_GRIP, this.handy[i] ? hands : JAW_GRIP * Math.log2(1 + p.biteForce / (9.8 * m)));
    this.length[i] = p.length;
    this.girth[i] = Math.max(0.05, Math.min(1.2, Math.max(anatomy.radius * 1.3, p.length * 0.25)));
    this.reach[i] = (anatomy.bounds.max[2] - anatomy.bounds.min[2]) * 1.15;
    this.growTime[i] = GROW * quarter;
    this.life[i] = LIFE * quarter;
    this.taste[i] = g[G.diet];
    this.social[i] = g[G.sociality];
    this.wits[i] = g[G.intellect];
    const L = this.looks;
    const o = i * LOOKS;
    const paint = anatomy.paint;
    // What another creature can see: its size, legs, mouth, colours and what guards it.
    L[o] = Math.log(Math.max(0.05, m)) * 0.16;
    L[o + 1] = Math.min(4, p.legPairs) * 0.14;
    L[o + 2] = (p.diet.meat - p.diet.plant) * 0.35;
    L[o + 3] = Math.cos(paint.baseHue * Math.PI * 2) * paint.baseSat * 0.3;
    L[o + 4] = Math.sin(paint.baseHue * Math.PI * 2) * paint.baseSat * 0.3;
    L[o + 5] = paint.baseLight * 0.3;
    L[o + 6] = Math.log(p.length / Math.max(0.01, anatomy.radius)) * 0.2;
    L[o + 7] = p.defence * 0.25;
  }

  /** Bring the traits that go with size up to its growth. @param {number} i */
  rescale(i) {
    const k = this.growth[i];
    this.mass[i] = this.adultMass[i] * k;
    this.size[i] = Math.cbrt(k);
    this.store[i] = this.mass[i] * STORE;
    this.toughness[i] = TOUGH * this.mass[i] ** 0.75;
    this.radius[i] = this.girth[i] * this.size[i];
    this.bite[i] = this.damage[i] * this.size[i] * this.size[i];
  }

  /** @param {number} i */
  kill(i) {
    this.alive[i] = 0;
    this.count--;
    while (this.highWater > 0 && !this.alive[this.highWater - 1]) this.highWater--;
  }

  /** Whether two are of one species, and so may have young together. @param {number} i @param {number} j */
  sameKind(i, j) {
    return this.lineage[i] === this.lineage[j];
  }

  /** How unlike two creatures look, squared. @param {number} i @param {number} j */
  unlike(i, j) {
    const L = this.looks;
    let sum = 0;
    for (let k = 0, a = i * LOOKS, b = j * LOOKS; k < LOOKS; k++, a++, b++) {
      const d = L[a] - L[b];
      sum += d * d;
    }
    return sum;
  }
}

