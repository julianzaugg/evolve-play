// @ts-check
// The Creature stage: land creatures living, hunting, breeding and dying on a patch of the planet
// (docs/design/creature-stage.md). The simulation only: it knows nothing of how it is drawn, and all it needs is a planet's
// surface and plants. Deterministic from its seed and a fixed tick; the tick allocates nothing (a birth builds a body).

import { Rng } from "../rng.js";
import { Neighbours, SpatialGrid } from "../spatial.js";
import { ARRIVE_EVERY, Arrivals } from "./creature-arrivals.js";
import { display, greet, keepCompany, meets, mingle, remember } from "./creature-company.js";
import { Kin } from "./creature-kin.js";
import { BRANCHES, Known, daughterOf } from "./creature-species.js";
import { court, rememberPair } from "./creature-courting.js";
import { BORN_FED, HOME_REACH, LAY_WITHIN, MOUND, Nests, YOUNG, nestRadius } from "./creature-nests.js";
import { ANATOMY_LENGTH } from "../anatomy/genes.js";
import { BORN, CreatureStore, DEATH, DO, STORE, TISSUE, develop } from "./creature-agents.js";
import { conceive } from "./creature-breeding.js";
import { createCarcasses } from "./creature-carcass.js";
import { createCover } from "./creature-cover.js";
import { FRUIT_PACE, createFood } from "./creature-food.js";
import { FRUIT, PICKS } from "./creature-forage.js";
import { gladeFlora, gladeSolids } from "./creature-glade.js";
import { designTry } from "./creature-designs.js";
import { CHART_SIZE, MAX_QUERY, PATCH_RADIUS, chooseSite, createGround, paceIn } from "./creature-ground.js";
import { HOLDS, carcassInReach, creatureInReach, grab, hangs, holdOn, letGo, mouthFull, passOn, seize, takeCarcass, worthHolding } from "./creature-grips.js";
import { Person } from "./creature-person.js";
import { Lived } from "./creature-steps.js";
import { HARDER, createThings, putDown, takeUp, thingInReach, use } from "./creature-tools.js";
import { KEEPS, KIN2, strength, think } from "./creature-mind.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("../anatomy/genes.js").AnatomyGenes} AnatomyGenes */

/** The fixed step, seconds. */
export const CREATURE_TICK = 0.1;
/** Most creatures alive at once. */
export const CAPACITY = 320;
/** Most alive for young to be born: the rest of the room is for newcomers, or a full patch would shut them out. */
export const CROWDED = 300;
/** Eggs a person's pair may lay however full the patch is, out of the newcomers' room: a mating is how their kind changes, and must not come to nothing. */
const SPARED = 2;
/** Ticks between one creature's decisions. */
const THINK_EVERY = 4;
/** Joules a kilogram^0.7 spends on a metre walked, and how many times that a metre of burst costs. */
const STRIDE = 0.9;
const BURST_COST = 2;
/** Seconds a full breath lasts at a burst, and takes to come back at rest. */
const BREATH = 7;
const RECOVER = 14;
/**
 * How much faster a creature gets through water here than its body's lasting pace (`physiologyOf`'s `swimSpeed`, about one body
 * length a second), and how much faster still in a burst, on its breath. At the bare pace a hatchling took half a minute over
 * eight metres (the user, 2026-12-24).
 */
const SWIM_PACE = 2.2;
const SWIM_BURST = 1.7;
/** How much further apart than touching two stand who keep company, metres: what they do then, they draw up for. */
const ROOM = 0.3;
/** Seconds of steady walking that tire a creature out, and of rest that mend it. */
const TIRE = 260;
const MEND = 35;
/** Share of resting upkeep a sleeping body saves. */
const REST_SAVES = 0.35;
/** Seconds of keeping still before leaves close over a creature. */
const SETTLES = 1;
/** Seconds between bites. */
const BITE_WAIT = 0.9;
/**
 * A hunt is a chase, not an execution (the user, 2026-12-29: "no opportunity to escape or survive"): the usual kill had been
 * two bites a second apart. No one bite takes more than so much of a body's whole health; it frightens the bitten one into a
 * spurt, its wounds unfelt, and checks the biter, who has to come up with it again. The same for every line.
 */
const WORST_BITE = 0.24;
const FRIGHT = 2.6;
const SPURT = 1.1;
const SECOND_WIND = 0.1;
const CHECKED = 0.4;
const BITE_BREATH = 0.03;
/** How much sooner than others one that chases is out of breath. */
const HUNT_TIRES = 1.0;
/** How much faster meat goes down than leaves. */
const MEAT_PACE = 3;
/** Share of a body's flesh that feeds what eats it. */
const YIELD = 0.8;
/** Seconds a carcass stays whole, then rots away to its bones, and the bones lie. */
const FRESH = 55;
const ROT = 110;
export const BONES = 45;
/** Fullness at which a grown creature is ready to breed, what of its store each parent gives, and how long it waits after. */
const READY = 0.7;
const GIVES = 0.22;
const BREED_WAIT = 28;
const MOST_YOUNG = 5;
/** Joules a second a grown creature gives a young one, for each square of its size, and what of it arrives. */
const FEEDS = 110;
const FED = 0.9;
/** Share of a full store that making a nest takes. */
const NEST_COST = 0.04;
/** How far a call carries, metres, and the wait between calls, seconds. */
const CALL_RANGE = MAX_QUERY;
const CALL_WAIT = 9;
const CARCASSES = 96;

/** @param {number} a */
const wrapAngle = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * What a person may ask of their creature, each step.
 * @typedef {object} CreatureInput
 * @property {number} throttle 0..1 of its walk
 * @property {number} steer -1..1, right to left
 * @property {boolean} sprint
 * @property {boolean} eat
 * @property {number} [from] the square of plants it eats from, if one beside it rather than its own; -1 for its own
 * @property {boolean} bite
 * @property {boolean} call
 * @property {number} [court] the id of one of its own kind close by to mate with, 0 for nobody
 * @property {boolean} [nest] make a home where it stands, and lay there
 * @property {boolean} [give] feed the young beside it
 * @property {boolean} [greet] ask one of its kind to come along
 * @property {boolean} [show] puff up to drive others off
 * @property {number} [toward] the way it is to go on the chart, radians: hanging on to another it faces that one and goes any way
 * @property {boolean} [use] use the tool in its hands
 * @property {boolean} [hold] take hold of what is nearest, or let go of what it holds
 */

/**
 * @typedef {{ type: "birth", id: number, parentId: number, lineage: number }
 *   | { type: "death", id: number, lineage: number, cause: number, age: number, by: number, x: number, y: number }
 *   | { type: "bite", id: number, target: number, x: number, y: number }
 *   | { type: "arrive", id: number, lineage: number, x: number, y: number }
 *   | { type: "lay", id: number, x: number, y: number }
 *   | { type: "follow", id: number, leader: number, x: number, y: number }
 *   | { type: "mated", id: number, mate: number, x: number, y: number }
 *   | { type: "mingle", id: number, mate: number, x: number, y: number }
 *   | { type: "show", id: number, x: number, y: number }
 *   | { type: "hold", id: number, target: number, x: number, y: number }
 *   | { type: "missed", id: number, target: number, x: number, y: number }
 *   | { type: "loose", id: number, target: number, lost: boolean, x: number, y: number }
 *   | { type: "take", id: number, tool: number, x: number, y: number }
 *   | { type: "use", id: number, does: string, x: number, y: number }
 *   | { type: "broke", id: number, x: number, y: number }
 *   | { type: "escaped", id: number, x: number, y: number }
 *   | { type: "fed", id: number, target: number, x: number, y: number }
 *   | { type: "heir", id: number, x: number, y: number }
 *   | { type: "over", x: number, y: number }
 *   | { type: "learn", id: number, parts: string[], lineage: number, x: number, y: number }
 *   | { type: "redesign", id: number, lineage: number }
 *   | { type: "daughter", lineage: number, of: number, x: number, y: number }
 *   | { type: "call", id: number, x: number, y: number }} CreatureEvent
 */

export class CreatureStage {
  /**
   * @param {{ seed: string, flora: import("../flora.js").Flora, solids?: import("../solids.js").Solids | null,
   *   site?: import("./creature-ground.js").Site, lineages?: number, perLineage?: number,
   *   founders?: import("./creature-founders.js").Founder[], own?: import("./creature-founders.js").Founder | null, near?: readonly number[] | null,
   *   player?: boolean, arriveEvery?: number }} options
   *   `own` is a line come ashore from the player's pool (landfall.js), the first of the patch's lines, and `near` the
   *   unit direction of that pool, for a place on its own coast;
   *   `arriveEvery` is the mean seconds between bands of newcomers, 0 for none (as when `founders` are given);
   *   `founders` in place of the random ones; `player` gives the first creature of the first line to a person
   */
  constructor(options) {
    const { seed, flora, solids = null, lineages = 6, perLineage = 16 } = options;
    const rng = new Rng(`${seed}/creature`);
    this.seed = seed;
    /** The planet's plants, which its food is made of. */
    this.flora = flora;
    this.time = 0;
    this.ticks = 0;
    const site = options.site ?? chooseSite(flora, rng.fork("site"), undefined, options.near);
    // The patch is open country: what of the planet's plants stands on it (creature-glade.js).
    const glade = gladeFlora(flora, site.dir);
    this.flora = glade;
    this.ground = createGround(glade, solids && gladeSolids(solids, site.dir, flora.surface.params.radius), site);
    this.food = createFood(this.ground, glade, rng.fork("forage"));
    this.cover = createCover(this.ground, glade, this.food.forage);
    this.agents = new CreatureStore(CAPACITY);
    this.grid = new SpatialGrid(CHART_SIZE, CHART_SIZE, 10, CAPACITY);
    this.near = new Neighbours(CAPACITY);
    this.living = new Int32Array(CAPACITY);
    /** The dead: a body lies as it was until it is eaten or rots, then its bones, then nothing. */
    this.carcasses = createCarcasses(CARCASSES);
    this.nests = new Nests();
    /** Sticks and stones that lie about (creature-tools.js). */
    this.things = createThings(this.ground, rng.fork("things"));
    /** What a person's line has lived by, and what their creature goes through. */
    this.lived = new Lived();
    this.self = new Person();
    this.kin = new Kin();
    this.minds = rng.fork("minds");
    this.fates = rng.fork("fates");
    this.births = rng.fork("births");
    /** Scratch for `wayOut` and moves. */
    this.out = new Float64Array(2);
    /** What has happened since the reader last emptied it; the oldest are dropped if nobody does. @type {CreatureEvent[]} */
    this.events = [];
    /** Deaths by cause (`DEATH`), and births, since the start. */
    this.deaths = [0, 0, 0];
    this.born = 0;
    /** Eggs eaten. */
    this.raided = 0;
    /** Young conceived, borne or not: each has a stream of its own, so a pair whose young costs too much tries another. */
    this.conceived = 0;
    /** A person's creature: its id (0 for none), its slot this tick (-1), and what they ask of it. */
    this.person = -1;
    this.playerId = 0;
    /** The last pair a person's creature made, and its eggs (creature-courting.js). @type {import("./creature-courting.js").Pair | null} */
    this.pair = null;
    /** The body a person has shaped for their line, which it takes when they next wake. @type {{ line: number, from: Float32Array, to: Float32Array } | null} */
    this.design = null;
    /** The parts a person's line knows. */
    this.known = new Known();
    /** Daughter lines begun since the start. */
    this.branched = 0;
    /** @type {CreatureInput} */
    this.input = { throttle: 0, steer: 0, sprint: false, eat: false, bite: false, call: false };

    const founders = options.founders ?? this.radiate(rng.fork("founders"), lineages, options.own);
    /** The first of every line, those that came later after those the patch opened with. */
    this.founders = [...founders];
    this.arrivals = new Arrivals(rng.fork("arrivals"), options.arriveEvery ?? (options.founders ? 0 : ARRIVE_EVERY));
    this.settle(founders, perLineage, rng.fork("settle"));
    if (options.player && this.agents.count) this.playerId = this.agents.id[0];
  }

  /**
   * Random founder lines that do not pass for one another.
   * @param {Rng} rng
   * @param {number} count
   * @param {import("./creature-founders.js").Founder | null} [own] a line there already, which the rest are to be unlike
   */
  radiate(rng, count, own = null) {
    const scratch = new CreatureStore(count + 1);
    /** @type {import("./creature-founders.js").Founder[]} */
    const out = [];
    const most = Math.floor(count / 3);
    let hunters = 0;
    if (own) {
      const i = scratch.spawn({ ...own, x: 0, y: 0, heading: 0, lineage: 0, growth: 1 });
      out.push(own);
      if (scratch.meat[i] > scratch.plant[i]) hunters++;
    }
    for (let k = 0; out.length < count && k < count * 40; k++) {
      const f = designTry(rng.fork(`line${k}`));
      if (!f) continue;
      const i = scratch.spawn({ ...f, x: 0, y: 0, heading: 0, lineage: 0, growth: 1 });
      const hunter = scratch.meat[i] > scratch.plant[i];
      let alone = true;
      let prey = 0;
      for (let j = 0; j < i; j++) {
        if (scratch.unlike(i, j) < KIN2 * 1.6) alone = false;
        if (scratch.meat[j] <= scratch.plant[j] && strength(scratch, i, j) > 0.55 && scratch.sprint[i] > scratch.sprint[j] * 1.05) prey++;
      }
      // Whoever comes finds a living or does not stay: a place holds few kinds of hunter for its kinds of grazer, and a
      // hunter needs two of them it can catch and beat.
      const room = hunter ? hunters < most && prey >= 2 : out.length - hunters < count - most;
      if (alone && room) {
        out.push(f);
        if (hunter) hunters++;
      } else scratch.kill(i);
    }
    return out;
  }

  /**
   * Set each line down round a place of its own, grown and half grown.
   * @param {readonly import("./creature-founders.js").Founder[]} founders
   * @param {number} each
   * @param {Rng} rng
   */
  settle(founders, each, rng) {
    const half = CHART_SIZE / 2;
    founders.forEach((f, line) => {
      const r = rng.fork(`line${line}`);
      const turn = ((line + r.next() * 0.6) / founders.length) * Math.PI * 2;
      const [hx, hy] = [half + Math.cos(turn) * PATCH_RADIUS * 0.55, half + Math.sin(turn) * PATCH_RADIUS * 0.55];
      // A line starts in the numbers its food can carry: hunters few, grazers many.
      const { physiology: p } = develop(f.anatomy);
      let home = -1;
      const settlers = p.diet.meat > p.diet.plant ? Math.ceil(each * 0.5) : each;
      for (let k = 0; k < settlers; k++) {
        let x = half;
        let y = half;
        for (let t = 0; t < 60; t++) {
          const a = r.next() * Math.PI * 2;
          const d = Math.sqrt(r.next()) * (18 + t * 1.5);
          x = hx + Math.cos(a) * d;
          y = hy + Math.sin(a) * d;
          if (this.ground.isOpen(x, y)) break;
        }
        const young = conceive(f, f, r.fork(`k${k}`));
        const i = this.agents.spawn({ ...(k === 0 ? f : young), x, y, heading: r.next() * Math.PI * 2, lineage: line, growth: k % 3 ? 1 : 0.5, fed: r.range(0.45, 0.8) });
        if (i >= 0 && home < 0) {
          const [nx, ny] = this.nestSpot(x, y, this.agents.length[i], 14);
          home = this.nests.build(nx, ny, this.agents.length[i]);
          this.cover.clear(nx, ny, this.nests.radius[home] * MOUND);
        }
        if (i >= 0) this.nests.settle(this, i, home);
        if (i >= 0) this.agents.age[i] = this.agents.life[i] * r.range(0.05, 0.4);
      }
    });
  }

  /**
   * Where a nest may lie at or near a place: dry, and clear of trunks, rocks and bushes; the place itself if there is nowhere.
   * @param {number} x @param {number} y @param {number} length of its maker, metres @param {number} [within] metres
   * @returns {[number, number]}
   */
  nestSpot(x, y, length, within = 6) {
    const { ground, food: { forage: F }, nests: N } = this;
    const r = nestRadius(length) * MOUND;
    const p = this.out;
    const fits = (/** @type {number} */ px, /** @type {number} */ py) => {
      if (Math.hypot(px - CHART_SIZE / 2, py - CHART_SIZE / 2) > PATCH_RADIUS - r - 3) return false;
      for (let k = 0; k < 8; k++) if (!ground.isOpen(px + Math.cos(k * 0.785) * r, py + Math.sin(k * 0.785) * r)) return false;
      if (F) for (let k = 0; k < F.count; k++) if (Math.hypot(F.x[k] - px, F.y[k] - py) < r + 1.4 * F.scale[k]) return false;
      for (let k = 0; k < N.capacity; k++) if (N.id[k] && Math.hypot(N.x[k] - px, N.y[k] - py) < r + N.radius[k] * MOUND) return false;
      p[0] = px;
      p[1] = py;
      return !ground.clear(p, r * 0.8);
    };
    for (let k = 0; k < 60; k++) {
      const d = within * Math.sqrt(k / 59);
      const [px, py] = [x + Math.cos(k * 2.39996) * d, y + Math.sin(k * 2.39996) * d];
      if (fits(px, py)) return [px, py];
    }
    return [x, y];
  }

  /** The slot a living creature is in, or -1. @param {number} id */
  slotOf(id) {
    if (!id) return -1;
    const A = this.agents;
    for (let i = 0; i < A.highWater; i++) if (A.alive[i] && A.id[i] === id) return i;
    return -1;
  }

  /** The fruit plant a grazer stands at and can pick from, or -1: the one in the square it is about. @param {number} i */
  fruitBy(i) {
    const { agents: A, food: { forage } } = this;
    if (!forage || A.goal[i] < 0) return -1;
    const k = forage.at(A.goal[i]);
    if (k < 0 || forage.within(k, A.reach[i] * A.size[i]) <= 0) return -1;
    return Math.hypot(forage.x[k] - A.x[i], forage.y[k] - A.y[i]) < forage.reachOf(k) + A.radius[i] ? k : -1;
  }

  /** Whether a creature could breed now. @param {number} i */
  isReady(i) {
    const A = this.agents;
    return A.growth[i] > 0.999 && !A.carrying[i] && A.breedWait[i] <= 0 && A.energy[i] >= A.store[i] * READY;
  }

  /**
   * A place to make for along a direction, turned aside where water or the rim is in the way if it can be; written to `out`.
   * @param {number} i
   * @param {number} dx unit
   * @param {number} dy
   */
  wayOut(i, dx, dy) {
    const A = this.agents;
    // Dry ground if there is any that way, or else across the water.
    for (let n = 0; n < 18; n++) {
      const k = n % 9;
      const clear = n < 9 ? this.ground.isOpen : this.ground.canCross;
      // Straight on, then ever further to either side.
      const a = Math.ceil(k / 2) * 0.42 * (k % 2 ? 1 : -1);
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const ux = dx * c - dy * sn;
      const uy = dx * sn + dy * c;
      if (!clear(A.x[i] + ux * 5, A.y[i] + uy * 5) || !clear(A.x[i] + ux * 12, A.y[i] + uy * 12)) continue;
      this.out[0] = A.x[i] + ux * 16;
      this.out[1] = A.y[i] + uy * 16;
      return;
    }
    this.out[0] = CHART_SIZE / 2;
    this.out[1] = CHART_SIZE / 2;
  }

  /** @param {CreatureEvent} e */
  tell(e) {
    if (this.events.length >= 512) this.events.splice(0, 256);
    this.self.hear(this, e);
    this.events.push(e);
  }

  /** Call out: one's own kind come to it, and so does whatever eats them. A young one's call is a cry for food, to its nest. @param {number} i */
  call(i) {
    const A = this.agents;
    if (A.callWait[i] > 0) return;
    A.callWait[i] = CALL_WAIT;
    A.calls[i]++;
    this.tell({ type: "call", id: A.id[i], x: A.x[i], y: A.y[i] });
    // Its own buffer: a mind may be reading `near`.
    const r2 = CALL_RANGE * CALL_RANGE;
    for (let j = 0; j < A.highWater; j++) {
      if (!A.alive[j] || j === i) continue;
      const dx = A.x[j] - A.x[i];
      const dy = A.y[j] - A.y[i];
      if (dx * dx + dy * dy > r2) continue;
      const own = A.unlike(i, j) < KIN2;
      if (own && A.growth[i] < YOUNG) {
        if (A.growth[j] >= YOUNG && A.homeId[j] === A.homeId[i] && A.homeId[i]) {
          A.cried[j] = A.id[i];
          A.sinceHeard[j] = 0;
          A.nextThought[j] = 0;
        }
        continue;
      }
      // The ready answer their own kind; to the rest it is news only if they would eat the caller.
      if (own ? !this.isReady(j) : A.meat[j] * A.taste[j] < 0.3 || A.mass[j] < A.mass[i] * 0.5) continue;
      A.cried[j] = 0;
      A.heardX[j] = A.x[i];
      A.heardY[j] = A.y[i];
      A.sinceHeard[j] = 0;
    }
  }

  /**
   * One bite at another.
   * @param {number} i
   * @param {number} j
   */
  strike(i, j) {
    const A = this.agents;
    A.biteWait[i] = BITE_WAIT;
    A.bites[i]++;
    A.breath[i] = Math.max(0, A.breath[i] - 0.05);
    const hurt = Math.min(WORST_BITE * A.toughness[j], A.bite[i] * HARDER[A.tool[i]] * (1 - 0.75 * A.defence[j])) * this.fates.range(0.7, 1.3);
    if (A.doing[i] === DO.chase) {
      A.breath[i] = Math.max(0, A.breath[i] - BITE_BREATH);
      A.speed[i] *= CHECKED;
      if (!A.aloft[j]) {
        A.fright[j] = FRIGHT;
        A.breath[j] = Math.min(1, A.breath[j] + SECOND_WIND);
      }
    }
    A.health[j] -= hurt;
    // A good bite makes it drop what it holds.
    if (A.holds[j] && this.fates.chance(Math.min(0.6, (1.2 * hurt) / A.toughness[j]))) letGo(this, j, true);
    A.biterId[j] = A.id[i];
    remember(this, j, i);
    A.sinceBitten[j] = 0;
    A.wounds[j]++;
    // A bitten creature thinks again at once.
    A.nextThought[j] = 0;
    this.tell({ type: "bite", id: A.id[i], target: A.id[j], x: A.x[j], y: A.y[j] });
    if (A.health[j] <= 0) this.die(j, DEATH.killed);
  }

  /** @param {number} i @param {number} cause */
  die(i, cause) {
    const A = this.agents;
    this.deaths[cause]++;
    const person = A.id[i] === this.playerId;
    if (person) this.kin.remember(this, i);
    putDown(this, i);
    if (A.carrying[i]) this.nests.loseCarried(A.id[i]);
    this.tell({ type: "death", id: A.id[i], lineage: A.lineage[i], cause, age: A.age[i], by: cause === DEATH.killed ? A.biterId[i] : 0, x: A.x[i], y: A.y[i] });
    const C = this.carcasses;
    // An empty place, or the least there is left of any.
    let c = 0;
    for (let k = 1; k < C.capacity && C.id[c]; k++) if (!C.id[k] || C.energy[k] - C.bare[k] < C.energy[c] - C.bare[c]) c = k;
    if (C.holder[c]) letGo(this, this.slotOf(C.holder[c]), true);
    C.id[c] = A.id[i];
    C.x[c] = C.prevX[c] = A.x[i];
    C.y[c] = C.prevY[c] = A.y[i];
    C.heading[c] = C.prevHeading[c] = A.heading[i];
    C.energy[c] = C.full[c] = A.mass[i] * TISSUE * YIELD + Math.max(0, A.energy[i]);
    C.age[c] = C.bare[c] = C.holder[c] = C.cracked[c] = 0;
    C.length[c] = A.length[i] * A.size[i];
    C.radius[c] = A.radius[i];
    C.mass[c] = A.mass[i];
    C.size[c] = A.size[i];
    C.lineage[c] = A.lineage[i];
    C.style[c] = A.style[i];
    C.anatomies.set(A.anatomyOf(i), c * ANATOMY_LENGTH);
    passOn(this, i, c);
    A.kill(i);
    if (person) this.kin.inherit(this);
  }

  /**
   * Two ready creatures have met: each gives a share of its store, which is what the eggs are made of. The first carries them.
   * @param {number} i
   * @param {number} j
   */
  breed(i, j) {
    const A = this.agents;
    const wait = (/** @type {number} */ k) => BREED_WAIT * (A.adultMass[k] / 9) ** 0.25;
    A.breedWait[i] = wait(i);
    A.breedWait[j] = wait(j);
    const mother = { genome: A.genomeOf(i), anatomy: A.anatomyOf(i), style: A.style[i] };
    const father = { genome: A.genomeOf(j), anatomy: A.anatomyOf(j), style: A.style[j] };
    if (!A.sameKind(i, j)) return;
    let purse = 0;
    const gives = [A.store[i] * GIVES, A.store[j] * GIVES];
    for (const [q, k] of [i, j].entries()) {
      A.energy[k] -= gives[q];
      purse += gives[q];
    }
    // An egg is as big as the young of such parents, and they lay as many as they can pay for.
    const each = ((A.adultMass[i] + A.adultMass[j]) / 2) * BORN * (TISSUE + STORE * BORN_FED);
    const generation = Math.max(A.generation[i], A.generation[j]) + 1;
    const line = A.lineage[i];
    const me = this.slotOf(this.playerId);
    // Now and then the whole brood is the first of a line of its own; a person's line changes only by their hand.
    const branch = this.births.fork(`branch${this.conceived}`);
    const first = !(me >= 0 && A.lineage[me] === line) && branch.chance(BRANCHES) ? daughterOf(mother, branch) : null;
    let laid = 0;
    for (let k = 0; k < MOST_YOUNG && purse >= each && A.count + this.nests.eggs.count < (i === this.person && laid < SPARED ? CAPACITY : CROWDED); k++) {
      const r = this.births.fork(`${this.conceived++}`);
      if (!this.nests.conceive(this, i, first ? conceive(first, first, r) : conceive(mother, father, r), each, generation, first ? this.founders.length : line)) break;
      laid++;
      purse -= each;
    }
    if (first && laid) {
      this.branched++;
      this.tell({ type: "daughter", lineage: this.founders.length, of: line, x: A.x[i], y: A.y[i] });
      this.founders.push(first);
    }
    if (i === this.person) this.pair = rememberPair(this, i, j);
    mingle(this, i, j);
    this.tell({ type: "mated", id: A.id[i], mate: A.id[j], x: A.x[i], y: A.y[i] });
    // What is left over they keep.
    A.energy[i] = Math.min(A.store[i], A.energy[i] + purse / 2);
    A.energy[j] = Math.min(A.store[j], A.energy[j] + purse / 2);
  }

  /** Make a home where it stands, and lay there what it carries. @param {number} i */
  makeHome(i) {
    const A = this.agents;
    if (!this.ground.isOpen(A.x[i], A.y[i])) return;
    const near = this.nests.homeOf(this, i);
    if (near >= 0 && Math.hypot(this.nests.x[near] - A.x[i], this.nests.y[near] - A.y[i]) < 8) return;
    const [x, y] = this.nestSpot(A.x[i], A.y[i], A.length[i]);
    const k = this.nests.build(x, y, A.length[i]);
    if (k < 0) return;
    this.cover.clear(x, y, this.nests.radius[k] * MOUND);
    A.energy[i] -= A.store[i] * NEST_COST;
    this.nests.settle(this, i, k);
  }

  /** The hungriest young of its own nest within reach, or -1. @param {number} i @param {number} reach metres */
  hungryYoung(i, reach) {
    const A = this.agents;
    if (this.nests.homeOf(this, i) < 0 || A.growth[i] < YOUNG) return -1;
    let best = -1;
    let least = 0.9;
    const n = this.grid.gather(A.x[i], A.y[i], reach, A.x, A.y, this.near);
    for (let k = 0; k < n; k++) {
      const j = this.near.index[k];
      if (j === i || !A.alive[j] || A.homeId[j] !== A.homeId[i] || A.growth[j] >= YOUNG) continue;
      const full = A.energy[j] / A.store[j];
      if (full < least) [least, best] = [full, j];
    }
    return best;
  }

  /** A person's creature does what they ask, through the same verbs. @param {number} i */
  obey(i) {
    const A = this.agents;
    const { throttle, steer, sprint, eat, from = -1, bite, call, court: whom = 0, nest, give, greet: greets, show, hold, toward, use: uses } = this.input;
    const a = toward !== undefined && hangs(A, i) ? toward : A.heading[i] + Math.max(-1, Math.min(1, steer)) * 1.2;
    A.goalX[i] = A.x[i] + Math.cos(a) * 10;
    A.goalY[i] = A.y[i] + Math.sin(a) * 10;
    A.pace[i] = throttle > 0 ? (sprint ? 9 : throttle) : 0;
    A.goal[i] = -1;
    A.goalId[i] = 0;
    A.doing[i] = throttle > 0 || steer !== 0 ? DO.wander : DO.rest;
    if (call) this.call(i);
    if (nest) this.makeHome(i);
    if (greets && greet(this, i) < 0) keepCompany(this, i);
    if (show) display(this, i);
    if (uses) use(this, i);
    // One thing in its hands at a time: what lies at its feet, what it has, or what it can catch.
    if (hold && A.holds[i]) letGo(this, i);
    else if (hold && A.tool[i]) putDown(this, i);
    else if (hold && thingInReach(this, i) >= 0 && carcassInReach(this, i) < 0) takeUp(this, i);
    else if (hold) grab(this, i);
    if (give) {
      const y = this.hungryYoung(i, 2.5);
      if (y >= 0) {
        A.doing[i] = DO.feed;
        A.goal[i] = y;
        A.goalId[i] = A.id[y];
        A.pace[i] = 0;
      }
    }
    // What it holds in its jaws it may eat, but nothing else.
    const full = mouthFull(A, i);
    if (eat && !(full && A.holds[i] === HOLDS.creature)) {
      const c = carcassInReach(this, i);
      if (c >= 0 || !full) {
        A.doing[i] = c >= 0 ? DO.scavenge : DO.graze;
        A.goal[i] = c >= 0 ? c : from >= 0 && this.food.awayFrom(from, A.x[i], A.y[i]) < 3 ? from : this.food.cellAt(A.x[i], A.y[i]);
        A.goalX[i] = A.x[i];
        A.goalY[i] = A.y[i];
        A.pace[i] = 0;
      }
    }
    if (whom && court(this, i, whom)) return;
    if (!bite || A.biteWait[i] > 0) return;
    if (A.holds[i] === HOLDS.creature && full) return this.strike(i, A.held[i]);
    const j = A.holds[i] === HOLDS.creature ? A.held[i] : creatureInReach(this, i);
    if (j < 0) return;
    if (full) letGo(this, i);
    this.strike(i, j);
  }

  /** @param {number} [dt] */
  tick(dt = CREATURE_TICK) {
    const A = this.agents;
    const { food, carcasses: C, living } = this;
    let n = 0;
    for (let i = 0; i < A.highWater; i++) if (A.alive[i]) living[n++] = i;
    this.grid.build(living, n, A.x, A.y);
    for (let c = 0; c < C.capacity; c++) {
      C.prevX[c] = C.x[c];
      C.prevY[c] = C.y[c];
      C.prevHeading[c] = C.heading[c];
    }
    const player = (this.person = this.playerId ? this.slotOf(this.playerId) : -1);

    for (let k = 0; k < n; k++) {
      const i = living[k];
      if (!A.alive[i]) continue;
      if (i === player) this.obey(i);
      else if (A.nextThought[i] <= 0) {
        A.nextThought[i] = THINK_EVERY;
        think(this, i);
      }
      // Thoughts are spread over the ticks by where each creature sits in the store.
      A.nextThought[i] -= A.nextThought[i] === THINK_EVERY && this.ticks < THINK_EVERY ? 1 + (i % THINK_EVERY) : 1;
    }
    for (let k = 0; k < n; k++) if (A.alive[living[k]]) this.act(living[k], dt);
    holdOn(this, dt);
    for (let c = 0; c < C.capacity; c++) {
      if (!C.id[c]) continue;
      C.age[c] += dt;
      if (C.energy[c] > 0) {
        if (C.age[c] > FRESH) C.energy[c] = Math.max(0, C.energy[c] - (C.full[c] * dt) / ROT);
      } else if ((C.bare[c] += dt) > BONES) C.id[c] = 0;
    }
    food.regrow(dt);
    this.arrivals.tick(this, dt);
    this.nests.tick(this, dt);
    this.kin.tick(this);
    this.things.tick(dt);
    if (this.playerId) {
      this.known.tick(this, dt);
      this.self.tick(this, dt);
    }
    this.time += dt;
    this.ticks++;
  }

  /**
   * One creature's step: move, eat, bite, breed, spend and age.
   * @param {number} i
   * @param {number} dt
   */
  act(i, dt) {
    const A = this.agents;
    const doing = A.doing[i];
    A.prevX[i] = A.x[i];
    A.prevY[i] = A.y[i];
    A.prevHeading[i] = A.heading[i];
    A.eating[i] = 0;
    A.biteWait[i] -= dt;
    A.breedWait[i] -= dt;
    A.callWait[i] -= dt;
    A.greetWait[i] -= dt;
    A.showWait[i] -= dt;
    A.mingleWait[i] -= dt;
    if (A.mingles[i] > 0 && (A.mingles[i] -= dt) <= 0) {
      A.mingler[i] = A.met[i] = 0;
      A.nextThought[i] = 0;
    }
    A.grabWait[i] -= dt;
    A.shows[i] = Math.max(0, A.shows[i] - dt);
    A.grudge[i] -= dt;
    if (A.leader[i] && ((A.follows[i] -= dt) <= 0 || this.slotOf(A.leader[i]) < 0)) A.leader[i] = 0;
    A.sinceBitten[i] += dt;
    A.sinceHeard[i] += dt;

    // A goal that moves is followed between thoughts.
    let target = -1;
    let touch = 0;
    if (A.goalId[i]) {
      target = A.goal[i];
      if (target < 0 || !A.alive[target] || A.id[target] !== A.goalId[i]) {
        A.nextThought[i] = 0;
        target = -1;
      } else {
        A.goalX[i] = A.x[target];
        A.goalY[i] = A.y[target];
        touch = A.radius[i] + A.radius[target] + 0.15;
      }
    }
    if (doing === DO.scavenge && A.goal[i] >= 0 && i !== this.person) {
      // A carcass may be dragged away from under its nose.
      A.goalX[i] = this.carcasses.x[A.goal[i]];
      A.goalY[i] = this.carcasses.y[A.goal[i]];
    }
    const gx = A.goalX[i] - A.x[i];
    const gy = A.goalY[i] - A.y[i];
    /** Off its feet in another's grip, it can only fight. */
    const aloft = A.aloft[i] === 1;
    const away = aloft ? Infinity : Math.hypot(gx, gy);

    // Legs grow with the body: a young one is slower, by the root of its size.
    // Wounds lame it: a hurt creature loses up to half its pace.
    A.fright[i] = Math.max(0, A.fright[i] - dt);
    const legs = Math.sqrt(A.size[i]) * (A.fright[i] > 0 ? 1 : 0.5 + 0.5 * Math.max(0, A.health[i] / A.toughness[i])) * A.ease[i];
    const walk = A.walk[i] * legs;
    // Nobody bursts along with a carcass at its heels.
    const bursting = A.pace[i] > 1.5 && A.breath[i] > 0.02 && (A.lifts[i] === 1 || A.holds[i] !== HOLDS.carcass);
    let speed = A.pace[i] > 1.5 ? (bursting ? walk + (A.sprint[i] * legs - walk) * Math.min(1, A.breath[i] * 4) : walk) : walk * A.pace[i];
    if (A.fright[i] > 0 && bursting) speed *= SPURT;
    if (A.gathers[i] > 0) {
      A.gathers[i] -= dt;
      speed = 0;
    }
    // It stops where it means to.
    const stop = doing === DO.mingle ? touch + ROOM : target >= 0 ? touch * 0.8 : doing === DO.graze ? (this.fruitBy(i) >= 0 ? 0.25 : 1.4) : doing === DO.scavenge || doing === DO.raid ? A.radius[i] + 0.4 : doing === DO.haul ? (A.holds[i] ? 1.5 : A.radius[i] + 0.3) : doing === DO.hide ? 0.06 : 0.3;
    // One that puffs itself up stands its ground.
    if (away < stop || A.shows[i] > 0 || aloft) speed = 0;
    if (hangs(A, i)) {
      // Its face stays on what it hangs on to, and it steps back or aside to pull.
      const t = A.held[i];
      const off = wrapAngle(Math.atan2(A.y[t] - A.y[i], A.x[t] - A.x[i]) - A.heading[i]);
      const most = A.turn[i] * dt;
      A.heading[i] = wrapAngle(A.heading[i] + Math.max(-most, Math.min(most, off)));
    } else if (away > 1e-6 && speed > 0) {
      const off = wrapAngle(Math.atan2(gy, gx) - A.heading[i]);
      const most = A.turn[i] * dt * (0.4 + 0.6 * A.ease[i]);
      A.heading[i] = wrapAngle(A.heading[i] + Math.max(-most, Math.min(most, off)));
      // Turning hard, it slows, so a goal beside it is not circled for ever.
      speed *= Math.max(0.15, Math.cos(Math.min(Math.PI / 2, Math.abs(off))));
    }
    // Water slows what it means to do, never the pace it already has: that would slow it again every tick.
    const deep = this.ground.depthAt(A.x[i], A.y[i]);
    let steady = walk;
    if (deep > 0) {
      const tall = A.tall[i] * A.size[i];
      const swims = A.swim[i] * legs * SWIM_PACE;
      steady = paceIn(walk, deep, tall, swims);
      speed = paceIn(speed, deep, tall, bursting ? swims * (1 + (SWIM_BURST - 1) * Math.min(1, A.breath[i] * 4)) : swims);
    }
    A.speed[i] += Math.max(-6 * dt, Math.min(5 * dt, speed - A.speed[i]));
    if (!aloft) this.move(i, dt, hangs(A, i) && away > 1e-6 ? Math.atan2(gy, gx) : A.heading[i]);
    // Leaves hide what keeps still in them; walking stirs them, and running gives it all away.
    const stirs = A.speed[i] / Math.max(0.1, walk);
    const hidden = stirs > 0.9 ? 0 : this.cover.at(A.x[i], A.y[i], A.reach[i] * A.size[i], A.length[i] * A.size[i]) * (stirs < 0.15 ? 1 : 0.4);
    A.hidden[i] += (hidden - A.hidden[i]) * Math.min(1, dt / (hidden > A.hidden[i] ? SETTLES : 0.3));

    const went = Math.hypot(A.x[i] - A.prevX[i], A.y[i] - A.prevY[i]);
    const burst = bursting && A.speed[i] > steady * 1.05;
    A.breath[i] = Math.max(0, Math.min(1, A.breath[i] + (burst ? (-dt * (doing === DO.chase ? HUNT_TIRES : 1)) / BREATH : A.heldBy[i] || A.holds[i] === HOLDS.creature ? 0 : dt / RECOVER)));
    const effort = walk > 0 ? A.speed[i] / walk : 0;
    A.fatigue[i] = Math.max(0, Math.min(1, A.fatigue[i] + (doing === DO.rest || (doing === DO.mingle && A.met[i]) ? -dt / MEND : (dt * (0.25 + effort) * (1 + A.load[i])) / TIRE)));

    // ---- Eat, bite, mate ----
    if (doing === DO.graze && away < 1.8 && A.goal[i] >= 0) {
      const eats = A.intake[i] * A.plant[i] * A.size[i] * A.size[i];
      const room = Math.max(0, A.store[i] - A.energy[i]);
      const k = this.fruitBy(i);
      const { forage } = this.food;
      // Fruit first, where there is some by it, and it goes down fast.
      const picked = k >= 0 && forage ? forage.pick(k, A.reach[i] * A.size[i], Math.min(eats * FRUIT_PACE * dt, PICKS * FRUIT * dt, room)) : 0;
      if (picked > 0 && this.ticks % 4 === 0 && forage) forage.shaken[k]++;
      const got = picked || this.food.take(A.goal[i], A.reach[i] * A.size[i], A.digests[i], Math.min(eats * dt, room));
      A.energy[i] += got;
      A.fare[i] = picked > 0 ? 2 : 1;
      if (got > 0) A.eating[i] = 1;
      if (got < eats * dt * 0.5) A.nextThought[i] = 0;
    } else if (doing === DO.scavenge && A.goal[i] >= 0) {
      const C = this.carcasses;
      const c = A.goal[i];
      // A carcass is as long as the body was, and a crowd eats round it.
      if (away < A.radius[i] + 0.9 + C.length[c] * 0.5) {
        const got = Math.min(A.intake[i] * MEAT_PACE * A.meat[i] * A.size[i] * A.size[i] * dt, C.energy[c], Math.max(0, A.store[i] - A.energy[i]));
        C.energy[c] -= got;
        A.energy[i] += got;
        if (got > 0) A.eating[i] = 1;
      }
      if (C.energy[c] <= 0) A.nextThought[i] = 0;
    } else if (doing === DO.mingle) {
      if (target >= 0 && A.mingles[i] > 0 && A.mingles[target] > 0 && !A.met[i] && away < touch + ROOM + 0.1 && A.speed[target] < 0.3) meets(this, i, target);
    } else if (target >= 0 && away < touch + 0.25) {
      if (doing === DO.court) {
        // One who courts a person waits to be chosen.
        if (target !== this.person && this.isReady(i) && this.isReady(target)) this.breed(i, target);
        A.nextThought[i] = 0;
      } else if (doing === DO.feed) {
        const got = Math.min(FEEDS * A.size[i] * A.size[i] * dt, A.store[target] - A.energy[target], Math.max(0, A.energy[i] - A.store[i] * KEEPS));
        A.energy[i] -= got;
        A.energy[target] += got * FED;
        if (i === this.person && got > 0 && A.energy[target] >= A.store[target] * 0.9) this.tell({ type: "fed", id: A.id[i], target: A.id[target], x: A.x[target], y: A.y[target] });
        if (got > 0) A.eating[target] = 1;
      } else if ((doing === DO.chase || doing === DO.defend) && A.biteWait[i] <= 0) {
        this.strike(i, target);
        // A hunter hangs on to what it has bitten.
        if (doing === DO.chase && A.alive[target] && A.id[target] === A.goalId[i] && !A.holds[i] && worthHolding(A, i, target)) seize(this, i, target);
      }
    }
    if (doing === DO.haul && !A.holds[i] && A.goal[i] >= 0 && away < A.radius[i] + 0.6 + this.carcasses.length[A.goal[i]] * 0.5) {
      if (takeCarcass(this, i, A.goal[i])) A.nextThought[i] = 0;
    }
    if (doing === DO.raid && A.goal[i] >= 0) {
      const E = this.nests.eggs;
      const e = A.goal[i];
      if (E.id[e] && !E.carrier[e] && away < A.radius[i] + 0.9) {
        const got = Math.min(A.intake[i] * MEAT_PACE * A.meat[i] * A.size[i] * A.size[i] * dt, E.energy[e]);
        E.energy[e] -= got;
        A.energy[i] = Math.min(A.store[i], A.energy[i] + got);
        A.eating[i] = 1;
        // A broken egg does not hatch.
        if (E.energy[e] < E.full[e] * 0.7) {
          this.nests.lose(e);
          this.raided++;
        }
      }
      if (!E.id[e]) A.nextThought[i] = 0;
    }
    if (A.carrying[i]) {
      const home = this.nests.homeOf(this, i);
      if (home >= 0 && Math.hypot(this.nests.x[home] - A.x[i], this.nests.y[home] - A.y[i]) < LAY_WITHIN) this.nests.lay(this, i, home);
      else if (i !== this.person && (home < 0 || Math.hypot(this.nests.x[home] - A.x[i], this.nests.y[home] - A.y[i]) > HOME_REACH)) this.makeHome(i);
    }
    // The bitten bite back at what holds them.
    if (A.sinceBitten[i] < 1.5 && A.biteWait[i] <= 0) {
      const b = this.slotOf(A.biterId[i]);
      // What it has hold of itself it bites when it means to.
      if (b >= 0 && !(A.holds[i] === HOLDS.creature && A.held[i] === b) && Math.hypot(A.x[b] - A.x[i], A.y[b] - A.y[i]) < A.radius[i] + A.radius[b] + 0.4) this.strike(i, b);
    }

    // ---- Spend, heal, grow, age ----
    const size75 = A.growth[i] ** 0.75;
    let spends = A.upkeep[i] * size75 * (doing === DO.rest ? 1 - REST_SAVES : 1) * dt + STRIDE * (A.mass[i] * (1 + 1.5 * A.load[i])) ** 0.7 * went * (burst ? BURST_COST : 1);
    if (A.health[i] < A.toughness[i] && A.sinceBitten[i] > 5) {
      const heals = Math.min(A.toughness[i] - A.health[i], (A.toughness[i] * dt) / 60);
      A.health[i] += heals;
      spends += heals * 2;
    }
    if (A.growth[i] < 1 && A.energy[i] > A.store[i] * 0.45) {
      const grows = Math.min(1 - A.growth[i], dt / A.growTime[i], (A.energy[i] - A.store[i] * 0.4) / (A.adultMass[i] * TISSUE));
      const whole = A.health[i] / A.toughness[i];
      A.growth[i] += grows;
      spends += grows * A.adultMass[i] * TISSUE;
      A.rescale(i);
      A.health[i] = A.toughness[i] * whole;
    }
    A.energy[i] -= spends;
    A.age[i] += dt;
    if (A.energy[i] <= 0) this.die(i, DEATH.starved);
    // Past its span a creature fails sooner the longer it goes on.
    else if (A.age[i] > A.life[i] && this.fates.chance((dt / 40) * (A.age[i] / A.life[i]))) this.die(i, DEATH.aged);
  }

  /** Set a creature somewhere it was pulled to, if it can be there. @param {number} i @param {number} x @param {number} y */
  put(i, x, y) {
    const { out: p, agents: A } = this;
    p[0] = x;
    p[1] = y;
    this.ground.clear(p, A.radius[i] * 0.7);
    if (!this.ground.canCross(p[0], p[1])) return;
    A.x[i] = p[0];
    A.y[i] = p[1];
  }

  /** Walk on, round what is solid and out of each other's way. @param {number} i @param {number} dt @param {number} way */
  move(i, dt, way) {
    const A = this.agents;
    const p = this.out;
    let x = A.x[i] + Math.cos(way) * A.speed[i] * dt;
    let y = A.y[i] + Math.sin(way) * A.speed[i] * dt;
    const n = this.grid.gather(x, y, 2.4, A.x, A.y, this.near);
    for (let k = 0; k < n; k++) {
      const j = this.near.index[k];
      if (j === i || !A.alive[j] || A.aloft[j]) continue;
      const room = A.radius[i] + A.radius[j];
      const dx = x - A.x[j];
      const dy = y - A.y[j];
      const d = Math.hypot(dx, dy);
      if (d >= room) continue;
      // The lighter of the two gives way more.
      const gives = ((room - d) * A.mass[j]) / (A.mass[i] + A.mass[j]);
      const a = d > 1e-6 ? 0 : A.id[i];
      x += (d > 1e-6 ? dx / d : Math.cos(a)) * gives * 0.5;
      y += (d > 1e-6 ? dy / d : Math.sin(a)) * gives * 0.5;
    }
    p[0] = x;
    p[1] = y;
    this.ground.clear(p, A.radius[i] * 0.7);
    if (this.ground.canCross(p[0], p[1])) {
      A.x[i] = p[0];
      A.y[i] = p[1];
    } else if (this.ground.canCross(p[0], A.y[i])) A.x[i] = p[0];
    else if (this.ground.canCross(A.x[i], p[1])) A.y[i] = p[1];
    else A.speed[i] = 0;
    if (A.x[i] !== p[0] || A.y[i] !== p[1]) {
      // At the deep sea or the rim, it looks for another way.
      A.nextThought[i] = Math.min(A.nextThought[i], 1);
      if (A.doing[i] === DO.wander) A.goalX[i] = A.x[i], (A.goalY[i] = A.y[i]);
    }
  }
}

