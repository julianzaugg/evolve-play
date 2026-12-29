// @ts-check
// The ground under the ship: the herds that wander there, the cities that stand there, and any fight. It
// exists only while the ship is at a world; what lasts (how much of each species lives, the cities, the
// climate) is the world's state in space.js, and herds are laid out afresh from it at each visit. Runs at the
// stage's fixed tick; the UI and the renderer only read it.
//
// Places are unit directions from the world's centre; distances are world units along the ground.

import { Rng } from "../rng.js";
import { emptyWater } from "../waters.js";
import { ARMS, fleetShip, raiderStats } from "../space/arms.js";
import { HEAVY } from "../space/goods.js";
import { batter, PEACE } from "../space/pacts.js";
import { ofYou, withYou } from "../space/ties.js";
import { PLANET_RADIUS } from "../world.js";
import { angleBetween, beside, dot, stepAlong, tangentAt, towards, unit } from "../space/sphere-walk.js";
import { rescued, robbed } from "./space-routes.js";
import { GroundWorks } from "./space-ground.js";
import { BLOWS, GUNS } from "./space-tools.js";
import { PLIGHT, Tossed } from "./space-tossed.js";
import { tickUpheavals } from "./space-upheavals.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("./space.js").WorldState} WorldState */
/** @typedef {import("./space.js").City} City */
/** @typedef {import("../space/biota.js").Species} Species */
/** @typedef {import("../space/system.js").Planet} Planet */
/** @typedef {Pick<import("../planet.js").Surface, "elevation"> & Partial<Pick<import("../planet.js").Surface, "waterNear" | "marks" | "params" | "standRadius">>} Ground */

/** Most animals about at once, and in a herd. */
export const ANIMALS_MOST = 360;
const HERD = 6;
/** How far a herd spreads from its middle. */
const SPREAD = 42;
/** Herds of a species that fills its world. */
const HERDS_FULL = 26;
/** Ground a city covers, radius. */
export const CITY_RADIUS = 58;
/** How near a city's middle animals come: clear of its wall by about the length they are drawn at from a ship. */
export const HERDS_OFF = CITY_RADIUS + 22;
/** Over how much ground before that they turn aside, so they curve round it. */
const BERTH = 26;
/** Animals further than this from the ship stand still, unseen. */
const STIRS_WITHIN = 1100;
/** Seconds a middling beam takes to lift an animal aboard. */
const LIFTS_IN = 0.68;
/** How far up the beam an animal comes however it is swung, and there hangs until the beam is held still. */
const HANGS = 0.55;
/** Swung harder than this (`Tossed.swing`) it comes no nearer the ship. */
const STEADY = 0.1;
/** How far a city's guns reach, and how often they fire. */
const GUN_REACH = 460;
const GUN_EVERY = 2;
/** How fast middling raiders and defenders fly after a ship, and at anything else, world units a second. */
const CRAFT_PACE = Object.freeze({ chase: 210, raid: 95 });
/** How much more of it one with heavy elements in its hull takes. */
const PLATED = 1.5;
/** How raiders fight: seconds between shots and between salvos, how much harder both hit a city or a freighter, how many missiles are in a salvo and for how much of their way they follow, and how fast each kind of shot flies. */
const FIRES = Object.freeze({ every: 1.9, salvo: 7, walls: 1.5, missiles: 3, follows: 0.7, bolt: 330, laser: 1500, missile: 240 });
/** Most defenders a side has up at once. */
const CRAFT_MOST = 3;
/** How near its mark a shot must burst to hurt the ship. */
const BURST = 34;
/** Damage a freighter can take, how high it flies, how fast, and how far from the city it waits to be let in. */
const FREIGHT_HULL = 210;
const FREIGHT = Object.freeze({ height: 62, speed: 26, off: CITY_RADIUS * 3 });
/** Seconds one that was saved takes to climb out of sight. */
const CLIMBS = 5;

/** A freighter beset by raiders: `route` the people whose route it flies. @typedef {{ route: number, raiders: number, dir: number[], heading: number[], height: number, hp: number, hull: number, saved: number }} Freight `saved` seconds since the raiders were driven off, 0 before */

/**
 * @typedef {object} Craft
 * @property {number} id
 * @property {number} owner
 * @property {number[]} dir
 * @property {number[]} heading
 * @property {number} height
 * @property {number} hp
 * @property {number} hull its hp when whole
 * @property {number} cool seconds until it shoots again
 * @property {number} load seconds until its missiles are ready again
 * @property {import("../space/ship.js").ShipDesign} design what it flies
 * @property {import("../space/arms.js").RaiderStats} can what that ship can do
 */

/**
 * A shot in the air, from one place to another.
 * @typedef {object} Shot
 * @property {"bolt" | "bomb" | "missile" | "asteroid" | "buster"} kind
 * @property {number[]} from
 * @property {number} fromHeight
 * @property {number[]} to
 * @property {number} toHeight
 * @property {number} t 0..1 of the way; below 0 it has yet to leave
 * @property {number} seconds
 * @property {number} damage
 * @property {boolean} own fired by the player's side
 * @property {boolean} [freight] aimed at the freighter
 * @property {number} [prey] id of the craft a missile, or a bolt of the ship's own guns, follows
 * @property {boolean} [ray] a flash of a raider's laser
 * @property {boolean} [hunts] a raider's missile after the ship
 * @property {boolean} [gun] from the guns of the player's ship
 * @property {number} [bend] -1..1 which way a missile swings out
 */

/** How fast an animal runs from something, world units a second. @param {Species} sp */
const runs = (sp) => 5 + Math.min(3, sp.length) * 1.5;

export class SpaceSurface {
  /**
   * @param {SpaceStage} stage
   * @param {WorldState} state
   * @param {Planet} planet
   * @param {Ground} ground
   */
  constructor(stage, state, planet, ground) {
    this.stage = stage;
    this.state = state;
    this.planet = planet;
    this.ground = ground;
    this.radius = PLANET_RADIUS * planet.radius;
    this.rng = new Rng(planet.seed).fork("surface").fork(Math.floor(stage.time * 30));
    const f = () => new Float64Array(ANIMALS_MOST);
    /** Animals, struct of arrays. */
    this.alive = new Uint8Array(ANIMALS_MOST);
    this.dir = new Float64Array(ANIMALS_MOST * 3);
    this.way = new Float64Array(ANIMALS_MOST * 3);
    this.speed = f();
    this.wait = f();
    /** 0 on the ground .. 1 at the ship's hatch. */
    this.lift = f();
    /** 1 while being set down rather than taken. */
    this.falling = new Uint8Array(ANIMALS_MOST);
    /** The herd it belongs to; 0 for one from the hold that has not joined any yet. */
    this.herd = new Int32Array(ANIMALS_MOST);
    this.walked = f();
    this.id = new Int32Array(ANIMALS_MOST);
    /** @type {(Species | null)[]} */
    this.species = new Array(ANIMALS_MOST).fill(null);
    this.highWater = 0;
    this.nextId = 1;
    /** @type {{ id: number, species: Species, centre: number[] }[]} */
    this.herds = [];
    /** @type {Craft[]} */
    this.craft = [];
    /** Sides whose raiders the ship has hurt: they are after it now. @type {Set<number>} */
    this.roused = new Set();
    /** @type {Shot[]} */
    this.shots = [];
    /** The freighter the raiders are after, if that is what they came for. @type {Freight | null} */
    this.freight = null;
    /** Animals flung, dropped, drowning or bursting. */
    this.tossed = new Tossed(this);
    /** What the ship does to the ground itself. */
    this.works = new GroundWorks(this);
    /** Which side the last bolt of the ship's guns left from. */
    this.side = 1;
    this.sync = 0;
    this.at = [0, 0, 0];
    this.t = [0, 0, 0];
    this.out = [0, 0, 0];
    this.water = emptyWater();
    this.wet = this.hasSeas();
    this.site();
    this.layHerds();
  }

  /** Distance along the ground between two directions. @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
  far(a, b) {
    return angleBetween(/** @type {any} */ (a), /** @type {any} */ (b)) * this.radius;
  }

  /** Whether the world has open water at all now. */
  hasSeas() {
    return this.stage.bodyOf(this.state.star, this.state.world)?.ocean ?? false;
  }

  /** @param {ArrayLike<number>} d */
  isLand(d) {
    if (!this.wet) return true;
    if (this.ground.elevation(d[0], d[1], d[2], 7) <= 0.012) return false;
    // Nor in a river or a lake.
    return !this.ground.waterNear || this.ground.waterNear(d[0], d[1], d[2], this.water).edge > 1;
  }

  /** The nearest land to a place, looking ever further out, or the place itself on a world without any. @param {number[]} d */
  landfall(d) {
    if (this.isLand(d)) return [...d];
    const t = tangentAt([0.3, 0.9, 0.2], d);
    for (let ring = 1; ring <= 24; ring++) {
      const r = Math.tan(Math.min(1.45, ring * 0.06));
      for (let k = 0; k < 10; k++) {
        const a = ((k + ring * 0.4) / 10) * Math.PI * 2;
        const q = beside(d, t, Math.cos(a) * r, Math.sin(a) * r);
        if (this.isLand(q)) return q;
      }
    }
    return [...d];
  }

  /** How rough the ground is over a city's footprint, and whether it is all dry. @param {number[]} d */
  footing(d) {
    const t = tangentAt([0.3, 0.9, 0.2], d);
    const e0 = this.ground.elevation(d[0], d[1], d[2], 8);
    let rough = 0;
    let dry = this.isLand(d);
    for (let k = 0; k < 6 && dry; k++) {
      const a = (k / 6) * Math.PI * 2;
      const q = beside(d, t, (Math.cos(a) * CITY_RADIUS) / this.radius, (Math.sin(a) * CITY_RADIUS) / this.radius);
      dry = this.isLand(q);
      rough = Math.max(rough, Math.abs(this.ground.elevation(q[0], q[1], q[2], 8) - e0));
    }
    return { dry, rough, height: e0 };
  }

  /** Give a place to every city that has none yet: dry, level ground near the warm belt, well apart. */
  site() {
    const rng = new Rng(this.planet.seed).fork("city-sites");
    for (const c of this.state.cities) {
      if (c.dir) continue;
      /** @type {number[] | null} */
      let best = null;
      let score = -Infinity;
      for (let k = 0; k < 160; k++) {
        const y = rng.range(-0.62, 0.62);
        const a = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(1 - y * y);
        const d = [Math.cos(a) * r, y, Math.sin(a) * r];
        const f = this.footing(d);
        const near = this.state.cities.some((o) => o.dir && this.far(o.dir, d) < CITY_RADIUS * 6);
        const s = -f.rough * 9 - Math.abs(f.height - 0.12) - Math.abs(y) * 0.3 - (near ? 4 : 0) - (f.dry ? 0 : 50);
        if (s > score) [score, best] = [s, d];
      }
      c.dir = best ?? [1, 0, 0];
    }
  }

  // --- Herds -------------------------------------------------------------------------------------------

  /** Herds a share of the world's room holds. @param {number} pop */
  static herdsFor(pop) {
    return Math.max(1, Math.round(HERDS_FULL * pop));
  }

  /** Lay out every animal line's herds over the land, a few of them where the ship comes in. */
  layHerds() {
    this.alive.fill(0);
    this.highWater = 0;
    this.herds = [];
    if (this.tossed.airless) return;
    const wild = this.state.lines.filter((l) => l.species.genome);
    let room = Math.floor(ANIMALS_MOST / HERD) - 4;
    const want = wild.map((l) => SpaceSurface.herdsFor(l.pop));
    const most = Math.max(1, ...want);
    // In turn, so each line has its first herds before any has its last.
    for (let k = 0; k < most && room > 0; k++) {
      for (let w = 0; w < wild.length && room > 0; w++) {
        if (k >= want[w]) continue;
        this.addHerd(wild[w].species, k === 0 ? this.stage.ship.dir : null, 300 + w * 90);
        room--;
      }
    }
  }

  /** @param {Species} species @param {number[] | null} near @param {number} [within] @returns {boolean} */
  addHerd(species, near, within = 0) {
    const rng = this.rng;
    for (let k = 0; k < 60; k++) {
      let d;
      if (near && k < 40) {
        const a = rng.range(0, Math.PI * 2);
        const r = (rng.range(0.35, 1) * (within + k * 25)) / this.radius;
        d = beside(near, tangentAt([0.2, 0.7, 0.4], near), Math.cos(a) * r, Math.sin(a) * r);
      } else {
        const y = rng.range(-0.88, 0.88);
        const a = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(1 - y * y);
        d = [Math.cos(a) * r, y, Math.sin(a) * r];
      }
      if (!this.isLand(d) || this.state.cities.some((c) => c.dir && this.far(c.dir, d) < CITY_RADIUS * 1.6)) continue;
      this.clearOfCities(d);
      const herd = { id: this.nextId++, species, centre: d };
      this.herds.push(herd);
      for (let m = 0; m < HERD; m++) this.addAnimal(species, d, herd.id, 0);
      return true;
    }
    return false;
  }

  /**
   * @param {Species} species
   * @param {number[]} near
   * @param {number} herd
   * @param {number} lift 1 to let it down from the ship
   */
  addAnimal(species, near, herd, lift) {
    let i = 0;
    while (i < ANIMALS_MOST && this.alive[i]) i++;
    if (i === ANIMALS_MOST) return -1;
    const rng = this.rng;
    const a = rng.range(0, Math.PI * 2);
    const r = (lift ? 0 : rng.range(6, SPREAD)) / this.radius;
    const t = tangentAt([rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)], near);
    const d = beside(near, t, Math.cos(a) * r, Math.sin(a) * r);
    tangentAt(t, d);
    this.dir.set(d, i * 3);
    this.way.set(t, i * 3);
    this.alive[i] = 1;
    this.id[i] = this.nextId++;
    this.species[i] = species;
    this.herd[i] = herd;
    this.speed[i] = 0;
    this.wait[i] = rng.range(0, 4);
    this.lift[i] = lift;
    this.falling[i] = lift > 0 ? 1 : 0;
    this.walked[i] = 0;
    this.tossed.forget(i);
    this.highWater = Math.max(this.highWater, i + 1);
    return i;
  }

  /** How far from where the beam points it takes hold of an animal: about as far as they are drawn long from up there, so that pointing at any part of one will do. */
  get reach() {
    return Math.max(18, this.stage.ship.height * 0.26);
  }

  /** The animal nearest a place, within a distance, or -1. @param {number[]} aim @param {number} within */
  nearest(aim, within) {
    let best = -1;
    let from = within;
    for (let i = 0; i < this.highWater; i++) {
      if (!this.alive[i] || this.falling[i] || this.tossed.plight[i] === PLIGHT.air || this.tossed.plight[i] === PLIGHT.swelling) continue;
      const o = i * 3;
      const d = Math.hypot(this.dir[o] - aim[0], this.dir[o + 1] - aim[1], this.dir[o + 2] - aim[2]) * this.radius;
      if (d < from) [from, best] = [d, i];
    }
    return best;
  }

  /** Herds keep up with how much of each line lives. */
  keepHerds() {
    for (const l of this.state.lines) {
      if (!l.species.genome) continue;
      const have = this.herds.filter((h) => h.species.id === l.species.id);
      const want = SpaceSurface.herdsFor(l.pop);
      if (have.length < want && !this.tossed.airless && this.count + HERD <= ANIMALS_MOST) {
        const from = have.length ? have[this.rng.int(0, have.length)].centre : null;
        this.addHerd(l.species, from, 260);
      } else if (have.length > want) this.dropHerd(have[have.length - 1]);
    }
    for (const h of [...this.herds]) if (!this.state.lines.some((l) => l.species.id === h.species.id)) this.dropHerd(h);
  }

  /** The herd of a kind whose ground a place is on, or a new one there. @param {Species} species @param {number[]} at @returns {number} its id */
  herdNear(species, at) {
    const has = this.herds.find((h) => h.species.id === species.id && this.far(h.centre, at) < 200);
    if (has) return has.id;
    const herd = { id: this.nextId++, species, centre: [...at] };
    this.herds.push(herd);
    return herd.id;
  }

  /** @param {{ id: number }} herd */
  dropHerd(herd) {
    // Never the ones being lifted, or on their way down from it: they are the ship's now.
    for (let i = 0; i < this.highWater; i++) if (this.alive[i] && this.herd[i] === herd.id && this.lift[i] === 0 && !this.tossed.plight[i]) this.alive[i] = 0;
    this.herds = this.herds.filter((h) => h.id !== herd.id);
  }

  get count() {
    let n = 0;
    for (let i = 0; i < this.highWater; i++) n += this.alive[i];
    return n;
  }

  /** Move the middle of a herd's ground, in place, to where the whole herd has room beside any city. @param {number[]} d */
  clearOfCities(d) {
    const need = HERDS_OFF + SPREAD;
    for (const c of this.state.cities) {
      if (!c.dir || this.far(c.dir, d) >= need) continue;
      const t = towards([0, 0, 0], c.dir, d);
      const r = (need * 1.01) / this.radius;
      // Straight out from the city, or as near to that as there is land.
      for (let k = 0; k < 8; k++) {
        const a = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (Math.PI / 4);
        const q = beside(c.dir, t, Math.cos(a) * r, Math.sin(a) * r);
        if (!this.isLand(q)) continue;
        for (let j = 0; j < 3; j++) d[j] = q[j];
        break;
      }
    }
  }

  /**
   * Turn an animal's heading aside so that it goes round a city and never in; one that is in already (the city
   * was founded about it, or it was let down there) makes for open ground.
   * @param {number} i
   * @param {number[]} at where it is
   * @param {number[]} t its heading, changed in place
   */
  roundCities(i, at, t) {
    const { out } = this;
    for (const c of this.state.cities) {
      if (!c.dir) continue;
      const off = this.far(c.dir, at);
      const room = off - HERDS_OFF;
      if (room >= BERTH || (room >= 0 && !this.speed[i])) continue;
      towards(out, at, c.dir);
      for (let k = 0; k < 3; k++) out[k] = -out[k];
      if (room < 0 && (off < CITY_RADIUS || this.isLand(beside(at, out, 10 / this.radius, 0)))) {
        for (let k = 0; k < 3; k++) t[k] = out[k];
        const inside = off < CITY_RADIUS;
        this.speed[i] = Math.max(this.speed[i], inside ? runs(/** @type {Species} */ (this.species[i])) : 2);
        continue;
      }
      // The nearer it is, the less it may head inward: none at all at the last.
      const most = Math.max(0, room / BERTH);
      const inward = -dot(t, out);
      if (inward <= most) continue;
      for (let k = 0; k < 3; k++) t[k] += out[k] * inward;
      if (Math.hypot(t[0], t[1], t[2]) < 1e-6) {
        // Head on: either way round will do.
        t[0] = at[1] * out[2] - at[2] * out[1];
        t[1] = at[2] * out[0] - at[0] * out[2];
        t[2] = at[0] * out[1] - at[1] * out[0];
      }
      unit(t);
      const along = Math.sqrt(1 - most * most);
      for (let k = 0; k < 3; k++) t[k] = t[k] * along - out[k] * most;
      if (!this.speed[i] || this.isLand(beside(at, t, 10 / this.radius, 0))) continue;
      // Water that way: back the way it came, and if that is no better it waits.
      for (let k = 0; k < 3; k++) t[k] = -t[k];
      if (!this.isLand(beside(at, t, 10 / this.radius, 0))) this.speed[i] = 0;
    }
  }

  /** @param {number} dt */
  wander(dt) {
    const ship = this.stage.ship;
    const { at, t } = this;
    for (let i = 0; i < this.highWater; i++) {
      if (!this.alive[i]) continue;
      const sp = /** @type {Species} */ (this.species[i]);
      const held = this.stage.lifting === i;
      if (this.falling[i]) {
        this.lift[i] -= dt / 1.4;
        if (this.lift[i] > 0) continue;
        this.falling[i] = 0;
        this.tossed.arrive(i);
        continue;
      }
      if (this.lift[i] > 0 && !held) this.tossed.loose(i);
      if (this.lift[i] > 0 || this.tossed.plight[i]) continue;
      const o = i * 3;
      for (let k = 0; k < 3; k++) {
        at[k] = this.dir[o + k];
        t[k] = this.way[o + k];
      }
      const off = Math.hypot(at[0] - ship.dir[0], at[1] - ship.dir[1], at[2] - ship.dir[2]) * this.radius;
      if (off > STIRS_WITHIN) continue;
      // A ship close overhead scares them off.
      const scared = off < 34 && ship.height < 70;
      this.wait[i] -= dt;
      if (this.wait[i] <= 0) {
        this.wait[i] = this.rng.range(1.5, 6);
        const home = this.herds.find((h) => h.id === this.herd[i]);
        // A city may have been founded on its ground since.
        if (home) this.clearOfCities(home.centre);
        const strays = home ? this.far(home.centre, at) > SPREAD * 1.2 : false;
        if (strays && home) towards(t, at, home.centre);
        else tangentAt(((t[0] += this.rng.normal() * 0.8), (t[1] += this.rng.normal() * 0.8), (t[2] += this.rng.normal() * 0.8), t), at);
        this.speed[i] = strays || this.rng.chance(0.55) ? 1.4 + Math.min(2, sp.length) * 0.7 : 0;
        // Look a few lengths ahead: never into the sea.
        const ahead = beside(at, t, 24 / this.radius, 0);
        if (!this.isLand(ahead)) for (let k = 0; k < 3; k++) t[k] = -t[k];
      }
      if (scared) {
        towards(t, at, ship.dir);
        for (let k = 0; k < 3; k++) t[k] = -t[k];
        this.speed[i] = runs(sp);
        this.wait[i] = 1;
      }
      this.roundCities(i, at, t);
      if (this.speed[i] > 0) {
        stepAlong(at, t, (this.speed[i] * dt) / this.radius);
        this.walked[i] += this.speed[i] * dt;
      }
      for (let k = 0; k < 3; k++) {
        this.dir[o + k] = at[k];
        this.way[o + k] = t[k];
      }
    }
  }

  /**
   * Lift whatever is under the beam. It comes along as the beam moves, and let go of in a swing it is flung.
   * @param {number[]} aim
   * @param {number} dt
   * @param {(species: Species) => boolean} room whether the hold can take one of a kind
   * @returns {{ species: Species, brought: boolean } | null} what came aboard, and whether it was only ever set down here; null while still at it
   */
  liftAt(aim, dt, room) {
    const stage = this.stage;
    let i = stage.lifting;
    if (i < 0 || !this.alive[i] || this.lift[i] === 0) i = this.nearest(aim, this.reach);
    stage.lifting = i;
    if (i < 0) return null;
    const species = /** @type {Species} */ (this.species[i]);
    const swing = this.tossed.carry(i, aim, dt);
    const was = this.lift[i];
    const climb = (dt * stage.stats.lift) / LIFTS_IN;
    if (was < HANGS) this.lift[i] = Math.min(HANGS, was + climb);
    else if (room(species)) this.lift[i] = was + climb * Math.max(0, 1 - swing / STEADY);
    if (was < HANGS && this.lift[i] === HANGS && !room(species)) stage.events.push({ type: "note", text: "The hold is full: swing it and let go to fling it" });
    if (this.lift[i] < 1) return null;
    this.alive[i] = 0;
    stage.lifting = -1;
    return { species, brought: this.herd[i] === 0 };
  }

  // --- Fighting ----------------------------------------------------------------------------------------

  /** Whether a side's guns are out for the ship. @param {number} owner */
  hostile(owner) {
    const e = owner > 0 && this.stage.empireOf(owner);
    return !!e && withYou(e).war;
  }

  /** The standing city whose ground a place falls in, or null. @param {number[]} aim @param {number} [slack] */
  cityAt(aim, slack = 0) {
    for (const c of this.state.cities) if (c.dir && c.fallen < 2 && this.far(c.dir, aim) < CITY_RADIUS + slack) return c;
    return null;
  }

  /** Send up raiders or defenders. @param {number} owner @param {number} n @param {number[]} from @param {boolean} [plated] */
  launch(owner, n, from, plated = false) {
    const e = this.stage.empireOf(owner);
    if (!e) return;
    const design = fleetShip(owner, e.hue, e.arms.level);
    const can = raiderStats(design);
    const hull = can.hull * (plated ? PLATED : 1);
    for (let k = 0; k < n && this.craft.length < 10; k++) {
      const t = tangentAt([this.rng.range(-1, 1), this.rng.range(-1, 1), this.rng.range(-1, 1)], from);
      this.craft.push({ id: this.nextId++, owner, dir: beside(from, t, (30 + k * 22) / this.radius, 0), heading: t, height: 40 + k * 14, hp: hull, hull, cool: this.rng.range(1, 2.4), load: this.rng.range(2, 5), design, can });
    }
  }

  /**
   * Raiders come in on the player's city, or on the freighter that is waiting off it.
   * @param {import("./space.js").Raid} raid
   * @returns {boolean} whether there was anything here for them
   */
  beset(raid) {
    const under = this.state.cities.find((c) => c.owner === 0 && c.dir)?.dir;
    if (!under) return false;
    let mark = under;
    if (raid.route) {
      const t = tangentAt([0.12, 0.1, 0.3], [...under]);
      const dir = beside(under, t, FREIGHT.off / this.radius, 0);
      mark = dir;
      this.freight = { route: raid.route, raiders: raid.empire, dir, heading: tangentAt([t[1], t[2], t[0]], [...dir]), height: FREIGHT.height, hp: FREIGHT_HULL, hull: FREIGHT_HULL, saved: 0 };
    }
    this.launch(raid.empire, ARMS[this.stage.empireOf(raid.empire)?.arms.level ?? 0].raiders, arrival([mark[0] + 0.12, mark[1] + 0.1, mark[2]]).dir, raid.plated);
    return true;
  }

  /** The freighter flies on, whatever became of the fight. */
  release() {
    this.freight = null;
  }

  /** A side stops fighting: its craft go home, and no shot of either's lands. @param {number} owner */
  truce(owner) {
    this.roused.delete(owner);
    this.craft = this.craft.filter((c) => c.owner !== owner);
    this.shots = [];
  }

  /** Raiders and the freighter they are after: it circles the city until it is lost or they are. @param {number} dt */
  convoy(dt) {
    const f = this.freight;
    if (!f) return;
    if (f.saved) {
      f.saved += dt;
      f.height += 70 * f.saved * dt;
      stepAlong(f.dir, f.heading, ((FREIGHT.speed + 45 * f.saved) * dt) / this.radius);
      if (f.saved > CLIMBS) this.freight = null;
      return;
    }
    const under = this.state.cities.find((c) => c.owner === 0 && c.dir)?.dir;
    if (under) {
      // Round and round at the same distance.
      towards(this.t, f.dir, under);
      const off = this.far(f.dir, under);
      const side = [f.dir[1] * this.t[2] - f.dir[2] * this.t[1], f.dir[2] * this.t[0] - f.dir[0] * this.t[2], f.dir[0] * this.t[1] - f.dir[1] * this.t[0]];
      const pull = Math.max(-1, Math.min(1, (off - FREIGHT.off) / 40));
      for (let k = 0; k < 3; k++) f.heading[k] += (side[k] + this.t[k] * pull - f.heading[k]) * Math.min(1, dt);
    }
    tangentAt(f.heading, f.dir);
    stepAlong(f.dir, f.heading, (FREIGHT.speed * dt) / this.radius);
    if (f.hp <= 0) {
      this.freight = null;
      this.stage.events.push({ type: "burst", dir: [...f.dir], height: f.height, big: true });
      // They have what they came for.
      this.craft = this.craft.filter((c) => c.owner !== f.raiders);
      const e = this.stage.empireOf(f.raiders);
      if (e) batter(withYou(e), ofYou(e), -PEACE.spoils);
      robbed(this.stage, f.route);
    } else if (!this.craft.some((c) => c.owner === f.raiders)) {
      f.saved = dt;
      rescued(this.stage, f.route);
    }
  }

  /** Whether a place is on a city that is not the player's. @param {number[]} aim */
  aimsAtCity(aim) {
    const city = this.cityAt(aim, 10);
    return !!city && city.owner !== 0;
  }

  /** The craft of another side's that is pointed at (`input.target`), or null. It is named and not found from the
   * place on the ground, which lies far behind a craft in the air. @returns {Craft | null} */
  targeted() {
    const { target } = this.stage.input;
    return this.craft.find((c) => c.id === target && c.owner !== 0 && c.hp > 0) ?? null;
  }

  /**
   * The player's laser for a while.
   * @param {number[]} aim
   * @param {Craft | null} foe
   * @param {number} dt
   */
  burn(aim, foe, dt) {
    const s = this.stage;
    if (foe) {
      this.hurtCraft(foe, s.stats.laser * dt);
      return;
    }
    const city = this.cityAt(aim, 10);
    if (city && city.owner !== 0) this.hurtCity(city, s.stats.laser * dt, true);
  }

  /** The ship hits a craft. @param {Craft} c @param {number} damage */
  hurtCraft(c, damage) {
    c.hp -= damage;
    this.roused.add(c.owner);
  }

  /** A bolt from the ship's guns, from one side and then the other. @param {number[]} aim @param {Craft | null} foe */
  shoot(aim, foe) {
    const { ship, stats } = this.stage;
    this.side = -this.side;
    const from = beside(ship.dir, ship.heading, 0, (this.side * (1.5 + ship.height * 0.045)) / this.radius);
    const toHeight = foe ? foe.height : 0;
    const d = Math.hypot(this.far(ship.dir, aim), toHeight - ship.height);
    this.shots.push({ kind: "bolt", gun: true, from, fromHeight: ship.height, to: [...aim], toHeight, t: 0, seconds: Math.max(0.12, d / GUNS.pace), damage: stats.guns * GUNS.every, own: true, prey: foe?.id });
    this.stage.events.push({ type: "gun" });
  }

  /** @param {City} city @param {number} damage @param {boolean} byPlayer */
  hurtCity(city, damage, byPlayer) {
    if (city.fallen === 2) return;
    if (byPlayer && city.owner > 0) this.stage.provoke(city.owner, city.name);
    city.quiet = 0;
    if (city.shield > 0) {
      const left = damage - city.shield;
      city.shield = Math.max(0, -left);
      if (left <= 0) return;
      damage = left;
      this.stage.events.push({ type: "shield-down", city: city.name, owner: city.owner });
    }
    city.hp -= damage;
    if (city.hp <= 0 && city.fallen === 0) {
      city.fallen = 1;
      this.stage.events.push({ type: "city-falls", city: city.name, owner: city.owner });
    }
    if (city.hp < -90) this.stage.ruin(this.state, city);
  }

  /** Whether a city stands on ground a change would reach. @param {number[]} dir @param {number} reach */
  builtOn(dir, reach) {
    return this.state.cities.find((c) => c.dir && c.fallen < 2 && this.far(c.dir, dir) < CITY_RADIUS + reach) ?? null;
  }

  /** @param {number} id */
  herdLives(id) {
    for (let i = 0; i < this.highWater; i++) if (this.alive[i] && this.herd[i] === id) return true;
    return false;
  }

  /** An animal dies, and its line is the poorer for it. @param {number} i */
  kill(i) {
    this.alive[i] = 0;
    const line = this.state.lines.find((l) => l.species.id === this.species[i]?.id);
    if (line) line.pop = Math.max(0, line.pop - 0.006);
    this.state.touched = true;
  }

  /** Kill what lives within a distance of a blow. @param {number[]} at @param {number} within */
  blast(at, within) {
    let killed = 0;
    for (let i = 0; i < this.highWater; i++) {
      if (!this.alive[i] || this.lift[i] > 0 || this.tossed.plight[i] === PLIGHT.air) continue;
      const o = i * 3;
      if (this.far([this.dir[o], this.dir[o + 1], this.dir[o + 2]], at) > within) continue;
      this.kill(i);
      killed++;
    }
    if (killed) this.stage.scorched(this.state);
  }

  /** An asteroid out of the sky. @param {number[]} aim */
  callAsteroid(aim) {
    const t = tangentAt([this.rng.range(-1, 1), this.rng.range(-1, 1), this.rng.range(-1, 1)], aim);
    this.shots.push({ kind: "asteroid", from: beside(aim, t, 900 / this.radius, 0), fromHeight: 1500, to: [...aim], toHeight: 0, t: 0, seconds: BLOWS.asteroid.seconds, damage: 0, own: true });
  }

  /** The Planet Buster, let go. @param {number[]} aim */
  dropBuster(aim) {
    this.shots.push({ kind: "buster", from: [...this.stage.ship.dir], fromHeight: this.stage.ship.height, to: [...aim], toHeight: 0, t: 0, seconds: BLOWS.buster.seconds, damage: 0, own: true });
    this.stage.events.push({ type: "buster-away", seconds: BLOWS.buster.seconds });
  }

  /** Missiles, one after another: after the craft pointed at and any near it, or scattered round the mark. @param {number[]} aim @param {Craft | null} foe */
  salvo(aim, foe) {
    const { ship, stats } = this.stage;
    const { count, every, damage } = BLOWS.missile;
    const foes = this.craft.filter((c) => c.owner !== 0 && this.far(c.dir, aim) < 90 + ship.height * 0.3);
    // The one pointed at gets the first.
    foes.sort((a, b) => Number(b === foe) - Number(a === foe));
    const spread = 10 + ship.height * 0.06;
    for (let k = 0; k < count; k++) {
      const prey = foes.length ? foes[k % foes.length] : null;
      const a = (k / count) * Math.PI * 2 + this.rng.range(-0.4, 0.4);
      const r = k ? spread * this.rng.range(0.5, 1) : 0;
      const to = prey ? [...prey.dir] : beside(aim, tangentAt([0.3, 0.9, 0.2], [...aim]), (Math.cos(a) * r) / this.radius, (Math.sin(a) * r) / this.radius);
      const far = Math.hypot(this.far(ship.dir, to), ship.height);
      const seconds = Math.max(0.55, Math.min(1.5, far / 420));
      this.shots.push({ kind: "missile", from: [...ship.dir], fromHeight: ship.height, to, toHeight: prey ? prey.height : 0, t: (-k * every) / seconds, seconds, damage: damage * stats.missiles, own: true, prey: prey?.id, bend: k % 2 ? 1 : -1 });
    }
    this.stage.events.push({ type: "missiles" });
  }

  /** @param {Shot} s */
  burst(s) {
    const ship = this.stage.ship;
    this.stage.events.push({ type: "burst", dir: [...s.to], height: s.toHeight, kind: s.kind, big: s.kind !== "bolt" && s.kind !== "missile" });
    if (s.kind === "missile" && s.own) {
      const foe = this.craft.find((c) => c.owner !== 0 && this.far(c.dir, s.to) < BURST);
      if (foe) {
        this.hurtCraft(foe, s.damage);
        return;
      }
      if (s.toHeight > 1) return;
      const under = this.cityAt(s.to, 10);
      if (under && under.owner !== 0) this.hurtCity(under, s.damage, true);
      this.blast(s.to, BLOWS.missile.kills);
      return;
    }
    if (s.gun) {
      const foe = this.craft.find((c) => c.id === s.prey);
      if (foe) this.hurtCraft(foe, s.damage);
      else if (s.prey === undefined) {
        const under = this.cityAt(s.to, 10);
        if (under && under.owner !== 0) this.hurtCity(under, s.damage * GUNS.walls, true);
      }
      return;
    }
    if (s.kind === "bolt" || s.kind === "missile") {
      if (s.own) {
        const foe = this.craft.find((c) => c.owner !== 0 && this.far(c.dir, s.to) < BURST);
        if (foe) foe.hp -= s.damage;
        return;
      }
      if (s.freight) {
        if (this.freight && this.far(this.freight.dir, s.to) < BURST * 1.5) this.freight.hp -= s.damage;
        return;
      }
      // Low shots are for the city, high ones for the ship.
      const city = s.toHeight < 12 ? this.cityAt(s.to) : null;
      if (city && city.owner === 0) this.hurtCity(city, s.damage, false);
      else if (this.far(ship.dir, s.to) < BURST + ship.height * 0.12) this.stage.hurtShip(s.damage);
      return;
    }
    if (s.kind === "buster") this.works.breakWorld(s.to);
    else this.works.strike(s);
  }

  /** The ship leaves: animals, bombs and all else it dropped or called down land now, for there is nobody to watch them fall. */
  letFall() {
    const falling = this.shots.filter((s) => s.own && s.kind !== "bolt");
    // Emptied in place: this may come in the middle of a tick that goes through them, when the ship is lost.
    this.shots.length = 0;
    for (const s of falling) this.burst(s);
    this.tossed.letFall();
  }

  /** Fire from a place at the ship, at the freighter, or at a place on the ground. @param {number[]} from @param {number} height @param {number[]} to @param {number} toHeight @param {number} damage @param {boolean} own @param {boolean} [freight] */
  fire(from, height, to, toHeight, damage, own, freight = false) {
    const d = Math.hypot(this.far(from, to), toHeight - height);
    this.shots.push({ kind: "bolt", from: [...from], fromHeight: height, to: [...to], toHeight, t: 0, seconds: Math.max(0.25, d / 330), damage, own, freight });
  }

  /** A raider shoots with whatever its ship carries. @param {Craft} c @param {number[]} mark @param {number} after its height @param {number} dt */
  assail(c, mark, after, dt) {
    const { can } = c;
    const atShip = mark === this.stage.ship.dir;
    const freight = mark === this.freight?.dir;
    const k = atShip ? 1 : FIRES.walls;
    const near = this.far(c.dir, mark) < 240;
    c.cool -= dt;
    c.load -= dt;
    if (!near) return;
    const d = Math.hypot(this.far(c.dir, mark), after - c.height);
    const shot = { from: [...c.dir], fromHeight: c.height, to: [...mark], toHeight: after, own: false, freight };
    if (c.cool <= 0) {
      c.cool = FIRES.every;
      if (can.guns) this.shots.push({ ...shot, kind: "bolt", t: 0, seconds: Math.max(0.25, d / FIRES.bolt), damage: can.guns * k });
      // Too quick to fly out from under.
      if (can.laser) this.shots.push({ ...shot, kind: "bolt", ray: true, t: 0, seconds: Math.max(0.1, d / FIRES.laser), damage: can.laser * k });
    }
    if (!can.missiles || c.load > 0) return;
    c.load = FIRES.salvo;
    const seconds = Math.max(0.9, d / FIRES.missile);
    for (let n = 0; n < FIRES.missiles; n++) this.shots.push({ ...shot, to: [...mark], kind: "missile", hunts: atShip, t: (-n * 0.14) / seconds, seconds, damage: (can.missiles * k) / FIRES.missiles, bend: n - 1 });
  }

  /** @param {number} dt */
  fight(dt) {
    const s = this.stage;
    const ship = s.ship;
    for (const c of this.state.cities) {
      if (c.fallen === 1 && c.owner === 0) {
        // Beaten, but left alone long enough its people come back to the walls.
        c.quiet += dt;
        if (c.quiet > 15) {
          c.fallen = 0;
          c.pop *= 0.6;
          c.hp = s.cityHull(c) * 0.3;
        }
        continue;
      }
      if (!c.dir || c.fallen) continue;
      c.quiet += dt;
      const full = s.cityHull(c);
      if (c.quiet > 8 && c.hp < full) c.hp = Math.min(full, c.hp + 4 * dt);
      if (c.quiet > 8) c.shield = Math.min(c.cover, c.shield + HEAVY.mends * dt);
      c.cool -= dt;
      if (c.cool > 0) continue;
      if (this.hostile(c.owner)) {
        // Its own defenders go up once, when the ship first comes near.
        if (this.far(c.dir, ship.dir) < GUN_REACH * 1.5 && c.sortie <= 0 && this.craft.filter((f) => f.owner === c.owner).length < CRAFT_MOST - 1) {
          c.sortie = 70;
          this.launch(c.owner, c.pop > 0.5 ? 2 : 1, c.dir);
        }
        if (this.far(c.dir, ship.dir) < GUN_REACH) {
          this.fire(c.dir, 26, ship.dir, ship.height, 3 + 3 * c.pop, false);
          c.cool = GUN_EVERY;
        }
      } else if (c.owner === 0) {
        const foe = this.craft.find((f) => f.owner !== 0 && this.far(f.dir, /** @type {number[]} */ (c.dir)) < GUN_REACH * 0.7);
        if (foe) {
          this.fire(c.dir, 26, foe.dir, foe.height, 7, true);
          c.cool = GUN_EVERY;
        }
      }
    }
    for (const c of this.state.cities) c.sortie = Math.max(0, c.sortie - dt);
    for (const c of this.craft) {
      // Raiders go for the player's city until the ship hurts one of them, and then all turn on it; defenders go for the ship.
      const prey = this.state.cities.find((o) => o.owner === 0 && o.dir && o.fallen < 2);
      const shipOff = this.far(c.dir, ship.dir);
      const { freight } = this;
      const calm = !this.roused.has(c.owner) || shipOff > 420;
      const mark = calm && freight?.raiders === c.owner && !freight.saved ? freight.dir : calm && prey?.dir ? prey.dir : ship.dir;
      const after = mark === ship.dir ? ship.height : mark === freight?.dir ? freight.height : 8;
      const off = this.far(c.dir, mark);
      towards(this.t, c.dir, mark);
      // Circle at gun range rather than sit on top of the mark.
      const side = c.id % 2 ? 1 : -1;
      const close = off < 130 ? 1 : 0;
      const steer = beside(c.dir, this.t, close ? 0.2 : 1, close * side);
      towards(this.t, c.dir, steer);
      const turn = Math.min(1, dt * 1.7);
      for (let k = 0; k < 3; k++) c.heading[k] += (this.t[k] - c.heading[k]) * turn;
      tangentAt(c.heading, c.dir);
      stepAlong(c.dir, c.heading, ((mark === ship.dir ? CRAFT_PACE.chase : CRAFT_PACE.raid) * c.can.pace * dt) / this.radius);
      const wantH = mark === ship.dir ? Math.max(25, ship.height * 0.8) : mark === freight?.dir ? freight.height + 8 : 45;
      c.height += (wantH - c.height) * Math.min(1, dt * 0.8);
      this.assail(c, mark, after, dt);
      if (c.hp > 0) continue;
      s.events.push({ type: "burst", dir: [...c.dir], height: c.height, big: true });
      const e = s.empireOf(c.owner);
      if (e) batter(withYou(e), ofYou(e), PEACE.raider);
    }
    if (this.craft.some((c) => c.hp <= 0)) this.craft = this.craft.filter((c) => c.hp > 0);
    if (this.shots.length) {
      for (const b of this.shots) {
        b.t += dt / b.seconds;
        if (b.hunts && b.t < FIRES.follows) {
          // It loses the ship at the last: a quick turn shakes it off.
          for (let k = 0; k < 3; k++) b.to[k] = ship.dir[k];
          b.toHeight = ship.height;
        }
        if (b.own && (b.kind === "missile" || b.gun)) {
          // It leaves from wherever the ship is by then, and follows what it is after.
          if (b.t < 0) for (let k = 0; k < 3; k++) b.from[k] = ship.dir[k];
          const prey = b.prey === undefined ? null : this.craft.find((c) => c.id === b.prey);
          if (prey) {
            for (let k = 0; k < 3; k++) b.to[k] = prey.dir[k];
            b.toHeight = prey.height;
          }
        }
        if (b.t >= 1) this.burst(b);
      }
      this.shots = this.shots.filter((b) => b.t < 1);
    }
  }

  /** @param {number} dt */
  tick(dt) {
    this.wander(dt);
    this.tossed.tick(dt);
    this.fight(dt);
    this.convoy(dt);
    tickUpheavals(this.stage, this.state, dt);
    this.sync += dt;
    if (this.sync > 2) {
      this.sync = 0;
      this.keepHerds();
    }
  }

  /** A changed ground (the seas moved): move herds off drowned land. @param {Ground} ground */
  setGround(ground) {
    this.ground = ground;
    ground.marks = this.state.marks;
    this.wet = this.hasSeas();
    for (const h of [...this.herds]) if (!this.isLand(h.centre)) this.dropHerd(h);
  }
}

/** A unit direction and a tangent there, for a ship arriving over a place. @param {number[]} dir */
export function arrival(dir) {
  const d = unit([...dir]);
  return { dir: d, heading: tangentAt([0, 1, 0], d) };
}
