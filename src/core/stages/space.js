// @ts-check
// The Space stage: one ship, and a lineage spreading from star to star. The ship jumps between stars and
// flies over worlds; there it can change a world's climate, carry living things from one world to another,
// found colonies and fight. The galaxy and its systems are derived from the seed (src/core/space/), so the
// stage keeps only what has changed: the ship, the worlds touched, the colonies, and the other empires.
//
// The UI sets `input` and calls the few one-off orders (`jump`, `approach`, `leave`, `takeCity`...); all
// rules run in `tick`. The ground under the ship is handed in by whoever built it (`setGround`), because it
// is costly to make and the renderer has it already; it follows from the seed and the climate, so the run
// stays deterministic. See docs/design/space-stage.md.

import { createGalaxy, forEachStarNear, starDistance } from "../space/galaxy.js";
import { WORLD_TYPES, systemOf, worldOf } from "../space/system.js";
import { coverOf, links, live, nativeLines, speciesOf, tookHold } from "../space/biota.js";
import { createEmpires, FIRST_PEOPLE, mindOf } from "../space/empires.js";
import { BURN, burnFor, emptyStore, HEAVY, loadsOf, make, sourceAt, STORE_MOST } from "../space/goods.js";
import { mannerOf } from "../space/manner.js";
import { nameOf } from "../space/names.js";
import { partsFor, POWERS } from "../space/ship-parts.js";
import { shipDesign, shipStats, survey, yardTime } from "../space/ship.js";
import { beside, stepAlong, tangentAt } from "../space/sphere-walk.js";
import { AIR_MAX, BOILS, levelOf, nativeClimate, ROOM, settle, temperatureOf, terraformedBody } from "../space/terraform.js";
import { Rng } from "../rng.js";
import { PLANET_RADIUS } from "../world.js";
import { called, withYou } from "../space/ties.js";
import { burnt, judge, lifted, neighboured, provoke, tickEmpires, touched } from "./space-empires.js";
import { holds, holdsBack, holdsFire } from "./space-pacts.js";
import { tickAmong, prelude } from "./space-among.js";
import { news } from "./space-news.js";
import { arrival, SpaceSurface } from "./space-surface.js";
import { BLOWS, BOOST, CLIMATE_RATES, GUNS, HITS_CRAFT, LOW, toolOf, topSpeed } from "./space-tools.js";
import { tickUpheavals } from "./space-upheavals.js";
import { cover, workedStats } from "./space-works.js";

/** @typedef {import("../space/galaxy.js").Galaxy} Galaxy */
/** @typedef {import("../space/terraform.js").Climate} Climate */
/** @typedef {import("../space/biota.js").Line} Line */
/** @typedef {import("../space/biota.js").Species} Species */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/ship.js").ShipDesign} ShipDesign */

export const SPACE = Object.freeze({
  /** How far a colony ship can jump from a held system, light years. */
  range: 40,
  /** Seconds of space time to build a colony ship. */
  shipTime: 45,
  /** Ships waiting at most. */
  maxShips: 3,
});

/** Seconds between two steps of the slow life of worlds and empires. */
const SLOW = 0.25;

/**
 * @typedef {object} ColonySite
 * @property {number} star
 * @property {number} planet
 * @property {number} founded space time it was founded
 */

/**
 * @typedef {object} City
 * @property {string} name
 * @property {number} owner 0 the player's lineage, else an empire's id
 * @property {number[] | null} dir where it stands, once the ground is known
 * @property {number} pop 0..1
 * @property {number} hp
 * @property {number} fallen 0 stands, 1 has given in, 2 ruins
 * @property {number} quiet seconds since it was last hit
 * @property {number} cool seconds until its guns fire again
 * @property {number} sortie seconds until its defenders can go up again
 * @property {number} cover damage its shield can take when whole, 0 without one
 * @property {number} shield what is left of it
 */

/**
 * A world that differs from what the seed gives, or that the ship is at.
 * @typedef {object} WorldState
 * @property {number} star
 * @property {number} world its key in the system
 * @property {Climate} climate
 * @property {Line[]} lines
 * @property {City[]} cities
 * @property {{ star: number, world: number } | null} flora the world its transplanted plants came from
 * @property {import("../ground-marks.js").Mark[]} marks what has been done to its ground
 * @property {import("./space-upheavals.js").Upheaval[]} upheavals volcanoes burning there and canyons tearing open
 * @property {import("../planet.js").Breach | null} broken where a Planet Buster has torn it open
 * @property {boolean} touched whether it must be kept and lives on while the ship is away
 * @property {number} level best level reached, to tell of each only once
 * @property {number} links links of its food web last seen
 */

/** @typedef {{ species: Species, count: number, fair?: boolean }} Cargo living things in the hold; `fair` when those they belong to gave them */

/**
 * @typedef {object} Ship
 * @property {number} star
 * @property {number} world key of the world it is at, or -1 in open space
 * @property {number[]} dir
 * @property {number[]} heading
 * @property {number} height world units above the ground
 * @property {number} speed world units a second
 * @property {number} hull
 * @property {number} energy
 * @property {Cargo[]} cargo
 * @property {ShipDesign} design
 * @property {import("./space-works.js").Worked} worked heavy elements worked into it beyond the design
 */

/** @typedef {{ kind: "jump" | "approach", fromStar: number, fromWorld: number, star: number, world: number, t: number, seconds: number }} Trip */

/** @typedef {{ star: number, world: number, empire: number, until: number, plated: boolean, route: number }} Raid `route` the people whose freighters they are after, or 0 for the colony */

/** @typedef {{ type: string } & Record<string, any>} SpaceEvent */

export class SpaceStage {
  /**
   * @param {{ seed: string, galaxy?: Galaxy, design?: string | ShipDesign }} options `galaxy` the seed's galaxy, if already made; `design` a ship, or the key of a ready one
   */
  constructor({ seed, galaxy, design = "wayfarer" }) {
    this.seed = seed;
    this.galaxy = galaxy ?? createGalaxy(seed);
    this.rng = new Rng(seed).fork("space-stage");
    /** What the other empires happen to notice: a stream of its own, so it never moves the rest. */
    this.heed = this.rng.fork("contact");
    /** What they do among themselves: another. */
    this.among = this.rng.fork("among");
    this.time = 0;
    /** Ships ready to found a colony. */
    this.ships = 1;
    /** Seconds of building towards the next ship. */
    this.building = 0;
    /** Scarce goods laid by, in loads. */
    this.store = emptyStore();
    /** Seconds the yards still hurry. */
    this.rush = 0;
    /** @type {ColonySite[]} */
    this.colonies = [];
    /** Held systems, by star index: how many colonies each holds. */
    /** @type {Map<number, number>} */
    this.held = new Map();
    /** @type {Map<string, WorldState>} */
    this.worlds = new Map();
    this.empires = createEmpires(this.galaxy);
    /** An empire that calls from afar, and until when. @type {{ empire: number, until: number } | null} */
    this.hail = null;
    /** Space time until which nobody calls to ask for something (space-asks.js). */
    this.quiet = 0;
    /** @type {Raid[]} */
    this.raids = [];
    /** What happened since the UI last looked. @type {SpaceEvent[]} */
    this.events = [];
    const homeWorld = Math.max(0, systemOf(this.galaxy, this.galaxy.home).home);
    this.home = { star: this.galaxy.home, world: homeWorld };
    /** The player's own species: the cleverest animal of the home world, as with every empire, until the stages are joined. */
    this.kind = mindOf(this.home.star, /** @type {import("../space/system.js").Planet} */ (this.planetOf(this.home.star, homeWorld)));
    this.own = mannerOf(/** @type {import("../genome.js").Genome} */ (this.kind.genome));
    const stage = this;
    /** The player's lineage as the others deal with it: number 0, under the same rules. @type {import("../space/ties.js").Party} */
    this.you = {
      id: 0,
      name: "",
      manner: this.own,
      get store() {
        return stage.store;
      },
      get worlds() {
        return stage.colonies.map((c) => ({ star: c.star, world: c.planet }));
      },
    };
    const first = typeof design === "string" ? shipDesign(design) : design;
    this.stats = shipStats(first);
    /** @type {Ship} */
    this.ship = { star: this.home.star, world: homeWorld, ...arrival([0.7, 0.25, 0.67]), height: 200, speed: 0, hull: this.stats.hull, energy: this.stats.energy, cargo: [], design: first, worked: { plating: 0, guns: 0 } };
    /** @type {Trip | null} */
    this.trip = null;
    /** The ground under the ship, once handed in. @type {SpaceSurface | null} */
    this.scene = null;
    /** Animal in the beam, or -1. */
    this.lifting = -1;
    /** Seconds since the ship was last hit. */
    this.calm = 99;
    /** Whether the next world is come into before a city, whoever holds it (a play-test scene). */
    this.meetCity = false;
    /** Seconds the beam has been over growth, for seeds. */
    this.gathering = 0;
    /** Why the tool in hand does nothing just now; empty when it works. */
    this.blocked = "";
    /** Whether the tool in hand worked this tick, for the beam. */
    this.working = false;
    this.pressed = false;
    /** Seconds until the guns let off the next bolt. */
    this.reload = 0;
    /** Whether its engines are wide open. */
    this.boosting = false;
    /** A promise the player is about to break, waiting for an answer (space-pacts.js). @type {import("./space-pacts.js").Question | null} */
    this.asking = null;
    /** Whether it has been answered since the trigger was last pulled. */
    this.thought = false;
    this.slow = 0;
    /** Set by the UI: where to fly (right, ahead, -1..1), whether with engines wide open, the view's own ahead, how high, the tool in hand, where it points, and the craft pointed at (its id, 0 for none). */
    this.input = { x: 0, y: 0, boost: false, forward: [0, 1, 0], height: 200, tool: "", active: false, aim: /** @type {number[] | null} */ (null), target: 0, chosen: "" };
    prelude(this);
    this.found(this.home.star, homeWorld);
    const own = this.worldAt(this.home.star, homeWorld);
    own.touched = true;
    own.level = 3;
    own.links = 3;
    for (let k = 1; k < 3; k++) own.cities.push(this.makeCity(own, 0, 0.6));
    for (const c of own.cities) {
      c.pop = 0.8;
      c.hp = this.cityHull(c);
    }
  }

  // --- Worlds ------------------------------------------------------------------------------------------

  /** @param {number} star @param {number} world */
  planetOf(star, world) {
    return worldOf(systemOf(this.galaxy, star), world);
  }

  /**
   * A world's state, made from the seed when first asked for.
   * @param {number} star
   * @param {number} world
   * @returns {WorldState}
   */
  worldAt(star, world) {
    const key = `${star}:${world}`;
    const hit = this.worlds.get(key);
    if (hit) return hit;
    const p = this.planetOf(star, world);
    if (!p) throw new Error(`no world ${key}`);
    /** @type {WorldState} */
    const s = { star, world, climate: nativeClimate(p), lines: nativeLines(star, p), cities: [], flora: null, marks: [], upheavals: [], broken: null, touched: false, level: 0, links: 0 };
    s.level = levelOf(p, s.climate);
    s.links = links(s.lines);
    const owner = this.ownerOf(star, world);
    if (owner > 0) {
      const cradle = this.empireOf(owner)?.home;
      const home = cradle?.star === star && cradle.world === world;
      for (let k = 0; k < (home ? FIRST_PEOPLE.cities : 1); k++) s.cities.push(this.makeCity(s, owner, home ? FIRST_PEOPLE.home : FIRST_PEOPLE.away));
      if (this.empireOf(owner)?.shields.includes(key)) s.cities.forEach(cover);
    }
    this.worlds.set(key, s);
    // Worlds only looked at are derived again when next wanted.
    if (this.worlds.size > 60) for (const [k, w] of this.worlds) if (!w.touched && w !== s && w !== this.scene?.state) this.worlds.delete(k);
    return s;
  }

  /** @param {WorldState} s @param {number} owner @param {number} pop @returns {City} */
  makeCity(s, owner, pop) {
    /** @type {City} */
    const c = { name: nameOf(this.seed, `city-${s.star}-${s.world}-${s.cities.length}-${owner}`), owner, dir: null, pop, hp: 0, fallen: 0, quiet: 99, cool: 0, sortie: 0, cover: 0, shield: 0 };
    c.hp = this.cityHull(c);
    return c;
  }

  /** Damage a whole city can take. @param {City} c */
  cityHull(c) {
    return 70 + 170 * c.pop;
  }

  /**
   * The body of a world as it is now, for whoever draws it.
   * @param {number} star
   * @param {number} world
   */
  bodyOf(star, world) {
    const p = this.planetOf(star, world);
    if (!p) return null;
    const s = this.worlds.get(`${star}:${world}`);
    const from = s?.flora ? this.planetOf(s.flora.star, s.flora.world) : null;
    return terraformedBody(p, s?.climate ?? nativeClimate(p), from, s?.broken);
  }

  /** Surface temperature of a world now, kelvin. @param {number} star @param {number} world */
  kelvinAt(star, world) {
    const p = this.planetOf(star, world);
    return p ? temperatureOf(p, this.worlds.get(`${star}:${world}`)?.climate ?? nativeClimate(p)) : 0;
  }

  /** What sort of world it is now: its own kind, unless it has been made over. @param {number} star @param {number} world */
  kindOf(star, world) {
    const p = this.planetOf(star, world);
    if (!p) return "";
    const own = WORLD_TYPES[p.type].label;
    const s = this.worlds.get(`${star}:${world}`);
    if (s?.broken) return "Broken world";
    if (!s?.touched || nativeClimate(p).life > 0.5) return own;
    const level = levelOf(p, s.climate);
    return level === 3 && s.climate.life > 0.3 ? "Living world" : level >= 2 ? "World in the making" : own;
  }

  /** How livable a world is now, 0..3. @param {number} star @param {number} world */
  levelAt(star, world) {
    const p = this.planetOf(star, world);
    if (!p || !WORLD_TYPES[p.type].rocky) return 0;
    return levelOf(p, this.worlds.get(`${star}:${world}`)?.climate ?? nativeClimate(p));
  }

  /** Whether a world has been broken: nobody can live there again. @param {number} star @param {number} world */
  isBroken(star, world) {
    return !!this.worlds.get(`${star}:${world}`)?.broken;
  }

  // --- Whose is what -----------------------------------------------------------------------------------

  /** @param {number} id */
  empireOf(id) {
    return this.empires.find((e) => e.id === id) ?? null;
  }

  /** The empire holding a star (0 none; the player's own stars are in `held`). @param {number} star */
  rivalAt(star) {
    for (const e of this.empires) if (e.worlds.some((w) => w.star === star)) return e.id;
    return 0;
  }

  /** The empire holding a world, or 0. @param {number} star @param {number} world */
  ownerOf(star, world) {
    for (const e of this.empires) if (e.worlds.some((w) => w.star === star && w.world === world)) return e.id;
    return 0;
  }

  /** Seconds until the next ship is ready, or 0 when the yard is full. */
  get nextShip() {
    return this.ships >= SPACE.maxShips ? 0 : (SPACE.shipTime - this.building) / this.yard;
  }

  /** How fast the yards work: home alone is 1, every peopled colony lends a hand, and burning antimatter hurries them all. */
  get yard() {
    let more = 0;
    for (const c of this.colonies) {
      if (c.star === this.home.star && c.planet === this.home.world) continue;
      for (const city of this.worlds.get(`${c.star}:${c.planet}`)?.cities ?? []) if (city.owner === 0) more += city.pop * (city.cover ? HEAVY.lends : 1);
    }
    return (1 + 0.5 * more) * (this.rush > 0 ? BURN.rush : 1);
  }

  /**
   * Whether a star is within a ship's jump of a held system.
   * @param {number} star
   */
  reachable(star) {
    if (this.held.has(star)) return true;
    const g = this.galaxy;
    let near = false;
    forEachStarNear(g, g.x[star], g.z[star], SPACE.range, (k) => {
      if (!near && this.held.has(k) && starDistance(g, k, star) <= SPACE.range) near = true;
    });
    return near;
  }

  /**
   * @param {number} star
   * @param {number} planet
   */
  isColony(star, planet) {
    return this.colonies.some((c) => c.star === star && c.planet === planet);
  }

  /**
   * Whether a world can be colonised now, and if not, why.
   * @param {number} star
   * @param {number} planet
   * @returns {{ ok: boolean, reason: string }}
   */
  canColonise(star, planet) {
    const p = this.planetOf(star, planet);
    if (!p) return { ok: false, reason: "No such world" };
    if (this.isColony(star, planet)) return { ok: false, reason: "Already a colony" };
    if (!WORLD_TYPES[p.type].rocky) return { ok: false, reason: "No ground to settle on a giant" };
    if (this.isBroken(star, planet)) return { ok: false, reason: "The world is broken: there is nothing to settle" };
    const rival = this.empireOf(this.rivalAt(star));
    if (rival) return { ok: false, reason: `The ${rival.name} hold this star` };
    if (!this.reachable(star)) return { ok: false, reason: `Beyond a ship's jump (${SPACE.range} light years from a held system)` };
    if (this.ships < 1) return { ok: false, reason: `Next ship in ${Math.ceil(this.nextShip)} s` };
    return { ok: true, reason: "" };
  }

  /**
   * Found a colony, spending a ship.
   * @param {number} star
   * @param {number} planet
   * @param {number[] | null} [dir] where on the world; chosen on the first visit if not given
   * @returns {boolean} whether it was founded
   */
  colonise(star, planet, dir = null) {
    if (!this.canColonise(star, planet).ok || holdsBack(this, star, planet, dir)) return false;
    this.ships--;
    this.found(star, planet, dir);
    this.events.push({ type: "colony", name: this.planetOf(star, planet)?.name ?? "", goods: sourceAt(this.galaxy, star, planet).goods });
    return true;
  }

  /**
   * @param {number} star
   * @param {number} planet
   * @param {number[] | null} [dir]
   */
  found(star, planet, dir = null) {
    this.colonies.push({ star, planet, founded: this.time });
    if (!this.held.has(star)) neighboured(this, star);
    this.held.set(star, (this.held.get(star) ?? 0) + 1);
    const s = this.worldAt(star, planet);
    s.touched = true;
    const c = this.makeCity(s, 0, 0.08);
    c.dir = dir ? [...dir] : null;
    s.cities.push(c);
  }

  // --- The ship ----------------------------------------------------------------------------------------

  /**
   * Whether the ship can jump to a star now, and if not, why. Past its own range it burns antimatter, `burn` loads.
   * @param {number} star
   */
  canJump(star) {
    const distance = starDistance(this.galaxy, this.ship.star, star);
    const { range, perLy } = this.stats;
    const burn = burnFor(distance, range);
    const cost = Math.min(distance, range) * perLy;
    let reason = "";
    if (this.trip) reason = "Under way";
    else if (star === this.ship.star) reason = "The ship is here";
    else if (burn > BURN.most) reason = `${distance.toFixed(0)} light years: the ship jumps ${range.toFixed(0)}`;
    else if (burn > loadsOf(this.store, "antimatter")) reason = `${distance.toFixed(0)} light years: the ship jumps ${range.toFixed(0)}, or this far on ${burn} antimatter`;
    else if (cost > this.ship.energy) reason = `Needs ${Math.ceil(cost)} energy`;
    return { ok: reason === "", reason, distance, cost, burn };
  }

  /** Jump to another star. @param {number} star */
  jump(star) {
    const check = this.canJump(star);
    if (!check.ok) return false;
    this.ship.energy -= check.cost;
    this.store.antimatter -= check.burn;
    this.trip = { kind: "jump", fromStar: this.ship.star, fromWorld: this.ship.world, star, world: -1, t: 0, seconds: 1.4 + check.distance / 22 };
    this.leave();
    this.events.push({ type: "jump" });
    return true;
  }

  /** Fly to a world of the system the ship is in. @param {number} world */
  approach(world) {
    const s = this.ship;
    if (this.trip || s.world === world || !this.planetOf(s.star, world)) return false;
    const from = s.world;
    this.leave();
    this.trip = { kind: "approach", fromStar: s.star, fromWorld: from, star: s.star, world, t: 0, seconds: 2.2 };
    return true;
  }

  /** Climb to orbit: still at the world, but off its ground. */
  orbit() {
    this.ship.speed = 0;
    // What it has let fall comes down all the same.
    this.scene?.letFall();
    this.scene = null;
    this.lifting = -1;
  }

  /** Climb out to open space. */
  leave() {
    this.orbit();
    this.ship.world = -1;
  }

  /**
   * The ground of the world the ship is at, or that ground again after its seas or warmth moved.
   * @param {number} star
   * @param {number} world
   * @param {import("./space-surface.js").Ground} ground
   * @param {number[]} [over] where the ship comes in, on arrival: over a city of the player's if there is one,
   *   else over the nearest land
   */
  setGround(star, world, ground, over) {
    if (this.ship.star !== star || this.ship.world !== world) return;
    ground.marks = this.worldAt(star, world).marks;
    if (this.scene && this.scene.state.star === star && this.scene.state.world === world) {
      this.scene.setGround(ground);
      return;
    }
    const p = /** @type {import("../space/system.js").Planet} */ (this.planetOf(star, world));
    const state = this.worldAt(star, world);
    this.scene = new SpaceSurface(this, state, p, ground);
    if (over) {
      const city = state.cities.find((c) => (c.owner === 0 || this.meetCity) && c.dir && c.fallen < 2)?.dir;
      this.meetCity = false;
      // Just short of the city, so it lies ahead.
      Object.assign(this.ship, arrival(city ? beside(city, tangentAt([0, 1, 0], [...city]), -230 / this.scene.radius, 0) : this.scene.landfall(over)));
      this.scene.layHerds();
    }
    const raid = this.raids.find((r) => r.star === star && r.world === world);
    if (raid && this.scene.beset(raid)) this.raids = this.raids.filter((r) => r !== raid);
  }

  /**
   * Take another design, at a city of one's own. The yards that build colony ships build this one too, so the next
   * of those waits as long as this ship is heavy (`yardTime`).
   * @param {string | ShipDesign} design
   */
  refit(design) {
    if (!this.atOwnCity || this.trip) return false;
    const next = typeof design === "string" ? shipDesign(design) : design;
    if (next === this.ship.design || !survey(next).complete) return false;
    this.fit(next);
    this.building -= yardTime(next);
    return true;
  }

  /** Work out again what the ship can do, after something was worked into it or taken off. */
  restat() {
    const { ship } = this;
    const whole = ship.hull / this.stats.hull;
    this.stats = workedStats(ship.design, ship.worked);
    ship.hull = whole * this.stats.hull;
    ship.energy = Math.min(ship.energy, this.stats.energy);
  }

  /** Lay loads of a good by, as far as there is room. @param {import("../space/goods.js").GoodKey} good @param {number} loads */
  lay(good, loads) {
    this.store[good] = Math.max(this.store[good], Math.min(STORE_MOST, this.store[good] + loads));
  }

  /** Fly another design from now on; what was worked into the old ship is worked into it. @param {string | ShipDesign} design a ship, or the key of a ready one */
  fit(design) {
    const next = typeof design === "string" ? shipDesign(design) : design;
    const share = this.ship.energy / this.stats.energy;
    this.ship.design = next;
    this.stats = workedStats(next, this.ship.worked);
    this.ship.hull = this.stats.hull;
    this.ship.energy = this.stats.energy * share;
    // A smaller hold leaves the last kinds taken behind.
    this.ship.cargo.length = Math.min(this.ship.cargo.length, this.stats.hold);
  }

  /** Whether the ship is at a world with a city of the player's. */
  get atOwnCity() {
    const s = this.ship;
    return s.world >= 0 && (this.worlds.get(`${s.star}:${s.world}`)?.cities.some((c) => c.owner === 0 && c.fallen === 0) ?? false);
  }

  /** Whether the ship is at a city that takes it in: one of the player's, or of a people whose harbours are open to it. */
  get inHarbour() {
    const s = this.ship;
    if (s.world < 0) return false;
    if (this.atOwnCity) return true;
    const e = this.empireOf(this.ownerOf(s.star, s.world));
    return holds(e, "harbours") && this.worldAt(s.star, s.world).cities.some((c) => c.owner === e?.id && c.fallen === 0);
  }

  /** @param {number} damage */
  hurtShip(damage) {
    this.ship.hull -= damage;
    this.calm = 0;
    this.events.push({ type: "hit" });
    if (this.ship.hull > 0) return;
    // Lost: another is built at home, without its cargo or what was worked into it.
    this.events.push({ type: "ship-lost" });
    this.trip = null;
    this.leave();
    this.ship.worked = { plating: 0, guns: 0 };
    this.stats = shipStats(this.ship.design);
    Object.assign(this.ship, { star: this.home.star, world: this.home.world, hull: this.stats.hull, energy: this.stats.energy * 0.6, cargo: [] });
  }

  /** @param {number} dt */
  fly(dt) {
    const { ship, input, stats } = this;
    this.calm += dt;
    if (this.trip) {
      const trip = this.trip;
      trip.t += dt / trip.seconds;
      if (trip.t >= 1) {
        ship.star = trip.star;
        ship.world = trip.world;
        this.trip = null;
        this.events.push({ type: "arrive", kind: trip.kind, star: ship.star, world: ship.world });
        const rival = this.empireOf(this.rivalAt(ship.star));
        if (rival && trip.kind === "jump") this.events.push({ type: "rival-space", empire: rival.id, name: rival.name, war: withYou(rival).war, met: withYou(rival).met });
      }
      return;
    }
    // Energy comes from the star's light, faster from a city of one's own or a giant's hydrogen.
    const system = systemOf(this.galaxy, ship.star);
    const p = ship.world >= 0 ? this.planetOf(ship.star, ship.world) : null;
    let gain = 0.5 * Math.min(2.2, system.star.warmth);
    if (p && !WORLD_TYPES[p.type].rocky) gain += 7;
    if (this.inHarbour) {
      gain += 5;
      // Nobody mends a ship under fire.
      if (this.calm > 5) ship.hull = Math.min(stats.hull, ship.hull + 5 * dt);
    }
    ship.energy = Math.min(stats.energy, ship.energy + gain * dt);
    if (!this.scene) return;
    ship.height += (Math.max(12, input.height) - ship.height) * Math.min(1, dt * 5);
    const push = Math.min(1, Math.hypot(input.x, input.y));
    this.boosting = input.boost && push > 0.5 && ship.energy > 1;
    if (this.boosting) ship.energy -= BOOST.energy * dt;
    const top = topSpeed(stats, ship.height) * (this.boosting ? BOOST.speed : 1);
    if (push > 0.02) {
      const f = tangentAt([input.forward[0], input.forward[1], input.forward[2]], ship.dir);
      const d = ship.dir;
      const rx = f[1] * d[2] - f[2] * d[1];
      const ry = f[2] * d[0] - f[0] * d[2];
      const rz = f[0] * d[1] - f[1] * d[0];
      const k = Math.min(1, dt * 5.5 * stats.turn);
      ship.heading[0] += ((f[0] * input.y + rx * input.x) / push - ship.heading[0]) * k;
      ship.heading[1] += ((f[1] * input.y + ry * input.x) / push - ship.heading[1]) * k;
      ship.heading[2] += ((f[2] * input.y + rz * input.x) / push - ship.heading[2]) * k;
      tangentAt(ship.heading, d);
    }
    ship.speed += (top * push - ship.speed) * Math.min(1, dt * (push > 0.02 ? 3 : 4.5));
    if (ship.speed > 0.01) stepAlong(ship.dir, ship.heading, (ship.speed * dt) / this.scene.radius);
  }

  // --- Tools -------------------------------------------------------------------------------------------

  /** How many kinds the hold still has room for. */
  get room() {
    return this.stats.hold - this.ship.cargo.length;
  }

  /** @param {Species} species @param {number} [n] */
  load(species, n = 1) {
    const has = this.ship.cargo.find((c) => c.species.id === species.id);
    if (has) {
      has.count += n;
      has.fair = false;
    }
    else this.ship.cargo.push({ species, count: n });
    this.events.push({ type: "aboard", name: species.name, role: species.role });
  }

  /** Why this ship cannot use a tool at all, whatever it is over: nothing on it does that. Empty when it can. @param {string} key */
  lacks(key) {
    const needs = toolOf(key)?.needs;
    if (!needs || this.stats[needs] > 0) return "";
    const names = partsFor(needs);
    return `No ${POWERS[needs]} on this ship: fit a ${names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0]} in the yard`;
  }

  /**
   * Use the tool in hand.
   * @param {number} dt
   */
  work(dt) {
    const { input, ship } = this;
    const tool = toolOf(input.tool);
    const press = input.active && !this.pressed;
    this.pressed = input.active;
    this.working = false;
    this.blocked = "";
    this.reload = Math.max(0, this.reload - dt);
    const scene = this.scene;
    if (!tool || !scene || this.trip) {
      this.lifting = -1;
      return;
    }
    const planet = scene.planet;
    this.blocked = this.lacks(tool.key);
    if (this.blocked) {
      // Nothing else about it matters.
    } else if (tool.low && ship.height > LOW) this.blocked = "Come down lower";
    else if (ship.energy < (tool.held ? tool.energy * 0.2 : tool.energy)) this.blocked = "Out of energy: rest by a star, a giant or a city of yours";
    else if (scene.state.broken && tool.group !== "weapon" && tool.group !== "land") this.blocked = "Nothing can be done for a broken world";
    else if (tool.key === "buster" && scene.state.broken) this.blocked = "It is broken already";
    else if (tool.key === "buster" && loadsOf(this.store, "antimatter") < BLOWS.buster.antimatter) this.blocked = `Needs ${BLOWS.buster.antimatter} loads of antimatter`;
    else if (tool.key === "settle") this.blocked = this.canColonise(ship.star, ship.world).reason;
    else if (tool.key === "set" && !ship.cargo.length) this.blocked = "The hold is empty";
    else if (tool.key === "flood" && temperatureOf(planet, scene.state.climate) > BOILS) this.blocked = "Too hot: it would boil away";
    else if (tool.key === "flood" && scene.state.climate.air < 0.1) this.blocked = "No air to hold water: thicken it first";
    if (!input.active) this.thought = false;
    const foe = HITS_CRAFT.includes(tool.key) ? scene.targeted() : null;
    const aim = foe ? [...foe.dir] : input.aim;
    if (!this.blocked && aim) this.blocked = scene.works.spares(tool.key, aim);
    const blow = tool.key === "volcano" || (tool.key === "canyon" && scene.state.cities.some((c) => c.owner > 0)) || (tool.group === "weapon" && tool.key !== "laser" && tool.key !== "guns");
    // A shot at a raider breaks nobody's peace.
    if (!this.blocked && input.active && aim && !foe && (blow || ((tool.key === "laser" || tool.key === "guns" || tool.group === "land") && scene.aimsAtCity(aim)))) this.blocked = holdsFire(this, ship.star, ship.world);
    if (!input.active || tool.group !== "land") scene.works.endStroke();
    if (this.blocked || !input.active || !aim || !(tool.held || press)) {
      this.lifting = -1;
      this.gathering = 0;
      return;
    }
    if (tool.key === "volcano") scene.works.erupt(aim);
    else if (tool.key === "canyon") scene.works.tear(aim);
    else if (tool.key === "buster") {
      this.store.antimatter -= BLOWS.buster.antimatter;
      scene.dropBuster(aim);
    }
    else if (tool.group === "land") scene.works.shape(/** @type {"raise" | "lower" | "level"} */ (tool.key), aim, dt);
    else if (tool.group === "climate") this.changeClimate(/** @type {keyof typeof CLIMATE_RATES} */ (tool.key), dt);
    else if (tool.key === "take") this.take(aim, dt);
    else if (tool.key === "set") {
      if (!this.setDown(aim)) return;
    } else if (tool.key === "settle") {
      if (!scene.footing(aim).dry) {
        this.events.push({ type: "note", text: "A colony needs dry ground all round it" });
        return;
      }
      this.colonise(ship.star, ship.world, aim);
    } else if (tool.key === "laser") scene.burn(aim, foe, dt);
    else if (tool.key === "guns") {
      if (this.reload <= 0) {
        scene.shoot(aim, foe);
        this.reload += GUNS.every;
      }
    }
    else if (tool.key === "bomb") {
      scene.shots.push({ kind: "bomb", from: [...ship.dir], fromHeight: ship.height, to: [...aim], toHeight: 0, t: 0, seconds: 0.9 + ship.height / 700, damage: 2.2 * this.stats.bombs, own: true });
      this.events.push({ type: "bomb-away" });
    } else if (tool.key === "missiles") scene.salvo(aim, foe);
    else if (tool.key === "asteroid") {
      scene.callAsteroid(aim);
      this.events.push({ type: "asteroid", dir: [...aim], seconds: BLOWS.asteroid.seconds });
    }
    this.working = true;
    ship.energy = Math.max(0, ship.energy - (tool.held ? tool.energy * dt : tool.energy));
  }

  /** @param {keyof typeof CLIMATE_RATES} key @param {number} dt */
  changeClimate(key, dt) {
    const scene = /** @type {SpaceSurface} */ (this.scene);
    const s = scene.state;
    // A bigger world takes longer: its air and ground go with its area.
    const k = (this.stats.climate * dt) / Math.max(0.3, scene.planet.radius ** 1.5);
    const r = /** @type {Partial<Climate>} */ (CLIMATE_RATES[key]);
    const c = s.climate;
    const t = temperatureOf(scene.planet, c);
    const was = levelOf(scene.planet, c);
    if ((r.heat ?? 0) > 0 && t > 900) return;
    if ((r.heat ?? 0) < 0 && t < 90) return;
    // The hotter it is above home, the faster heat is shed, so molten worlds are not an hour's work.
    c.heat += (r.heat ?? 0) * k * (1 + Math.max(0, Math.abs(t - 288) - 100) / 90);
    c.air = Math.max(0, Math.min(AIR_MAX, c.air + (r.air ?? 0) * k));
    c.water = Math.max(0, Math.min(1, c.water + (r.water ?? 0) * k));
    const level = levelOf(scene.planet, c);
    if (level !== was) touched(this, s.star, s.world, level > was ? "improved" : "spoiled");
    s.touched = true;
  }

  /** Lift an animal, or gather seeds where nothing walks. @param {number[]} aim @param {number} dt */
  take(aim, dt) {
    const scene = /** @type {SpaceSurface} */ (this.scene);
    const got = scene.liftAt(aim, dt, (species) => this.room > 0 || this.ship.cargo.some((c) => c.species.id === species.id));
    if (got) {
      this.load(got.species);
      // One that was only just set down is not taken from anybody.
      if (got.brought) return;
      const line = scene.state.lines.find((l) => l.species.id === got.species.id);
      if (line) {
        line.pop = Math.max(0, line.pop - 0.004);
        scene.state.touched = true;
      }
      lifted(this, scene.state.star, scene.state.world);
      return;
    }
    if (this.lifting >= 0) {
      this.gathering = 0;
      return;
    }
    // Seeds come by the handful, a different plant each time round.
    this.gathering += dt;
    if (this.gathering < 0.9) return;
    this.gathering = 0;
    const plants = scene.state.lines.filter((l) => l.species.role === "plant" && l.pop > 0.08);
    if (!plants.length || !scene.isLand(aim)) {
      this.events.push({ type: "note", text: scene.isLand(aim) ? "Nothing grows here" : "Only water here" });
      return;
    }
    const held = (/** @type {Line} */ l) => this.ship.cargo.find((c) => c.species.id === l.species.id)?.count ?? 0;
    const pick = plants.reduce((a, b) => (held(b) < held(a) ? b : a));
    if (this.room < 1 && !held(pick)) this.events.push({ type: "note", text: "The hold is full" });
    else this.load(pick.species, 2);
  }

  /** Set one of the chosen kind down. An animal counts as living here once it is down and alive (`Tossed`). @param {number[]} aim */
  setDown(aim) {
    const scene = /** @type {SpaceSurface} */ (this.scene);
    const cargo = this.ship.cargo;
    const slot = cargo.find((c) => c.species.id === this.input.chosen) ?? cargo[0];
    const { species } = slot;
    if (!species.genome) {
      if (!scene.isLand(aim)) {
        this.events.push({ type: "note", text: "It cannot take root in water" });
        return false;
      }
      this.establish(species);
    } else if (scene.addAnimal(species, aim, 0, 1) < 0) {
      this.events.push({ type: "note", text: "Too many animals about here already" });
      return false;
    }
    if (--slot.count <= 0) cargo.splice(cargo.indexOf(slot), 1);
    this.events.push({ type: "set-down", name: species.name, role: species.role, dir: [...aim] });
    return true;
  }

  /** One more of a kind lives on the world the ship is at. @param {Species} species */
  establish(species) {
    const scene = /** @type {SpaceSurface} */ (this.scene);
    const s = scene.state;
    s.touched = true;
    let line = s.lines.find((l) => l.species.id === species.id);
    if (!line) {
      line = { species, pop: 0, ideal: species.ideal, founders: 0 };
      s.lines.push(line);
      if (species.role === "plant" && nativeClimate(scene.planet).life < 0.5 && !s.flora && species.star >= 0) s.flora = { star: species.star, world: species.world };
    }
    // Putting a native back is not bringing it: its line keeps all the variety it has.
    if (line.founders || line.pop === 0) line.founders += 1;
    line.pop = Math.min(1, line.pop + (species.role === "plant" ? 0.09 : 0.045));
  }

  // --- Other empires -----------------------------------------------------------------------------------

  /** An attack: they take it ill, and past a point go to war. @param {number} id @param {string} [city] */
  provoke(id, city) {
    provoke(this, id, city);
  }

  /** A bomb of the player's kills living things. @param {WorldState} s */
  scorched(s) {
    touched(this, s.star, s.world, "scorched");
  }

  /** Take a city that has given in. @param {City} city */
  takeCity(city) {
    const s = this.scene?.state;
    if (!s || city.fallen !== 1 || city.owner === 0 || !s.cities.includes(city)) return false;
    const from = city.owner;
    city.owner = 0;
    city.fallen = 0;
    city.pop *= 0.6;
    city.hp = this.cityHull(city) * 0.4;
    city.quiet = 0;
    city.cover = city.shield = 0;
    s.touched = true;
    this.events.push({ type: "city-taken", name: city.name });
    const loser = this.empireOf(from);
    if (loser) judge(this, loser, "took", `You took ${city.name}`);
    if (!this.isColony(s.star, s.world)) {
      this.colonies.push({ star: s.star, planet: s.world, founded: this.time });
      this.held.set(s.star, (this.held.get(s.star) ?? 0) + 1);
    }
    this.checkHold(s, from);
    return true;
  }

  /** A city is burnt to the ground. @param {WorldState} s @param {City} city @param {import("../space/ties.js").Party} [doer] whoever did it, the player if left out */
  ruin(s, city, doer = this.you) {
    const from = city.owner;
    city.fallen = 2;
    city.pop = 0;
    city.cover = city.shield = 0;
    s.touched = true;
    // Smoke and fire over the land: living things thin out, and every other empire hears of it.
    for (const l of s.lines) l.pop *= 0.85;
    const whose = this.empireOf(from);
    if (whose) burnt(this, from, city.name, doer);
    if (whose && doer.id) news(this, doer, whose, 3, `${called(doer, true)} have burnt ${city.name}, a city of ${called(whose)}`);
    else this.events.push({ type: "city-ruined", name: city.name, owner: from });
    this.checkHold(s, from);
  }

  /** After a city changes hands: a side with none left standing on a world no longer holds it. @param {WorldState} s @param {number} owner */
  checkHold(s, owner) {
    if (s.cities.some((c) => c.owner === owner && c.fallen < 2)) return;
    if (owner === 0) {
      this.colonies = this.colonies.filter((c) => c.star !== s.star || c.planet !== s.world);
      const n = (this.held.get(s.star) ?? 1) - 1;
      if (n > 0) this.held.set(s.star, n);
      else this.held.delete(s.star);
      return;
    }
    const e = this.empireOf(owner);
    if (!e) return;
    e.worlds = e.worlds.filter((w) => w.star !== s.star || w.world !== s.world);
    e.shields = e.shields.filter((k) => k !== `${s.star}:${s.world}`);
    if (!e.worlds.length) {
      this.empires = this.empires.filter((o) => o !== e);
      if (withYou(e).met) this.events.push({ type: "empire-gone", name: e.name });
    }
  }

  // --- Time --------------------------------------------------------------------------------------------

  /** The slow life of every world that has been touched. @param {number} dt */
  tickWorlds(dt) {
    for (const s of this.worlds.values()) {
      // On a broken world nothing goes on.
      if (!s.touched || s.broken) continue;
      // (Where the ship is, the ground under it does this at every tick.)
      if (this.scene?.state !== s) tickUpheavals(this, s, dt);
      const p = /** @type {import("../space/system.js").Planet} */ (this.planetOf(s.star, s.world));
      const c = s.climate;
      const name = p.name;
      const t = temperatureOf(p, c);
      // What becomes of a world of somebody else's is news only to a ship that is there.
      const tell = (/** @type {SpaceEvent} */ v) => {
        if (this.ship.star === s.star || !this.ownerOf(s.star, s.world)) this.events.push(v);
      };
      for (const l of live(s.lines, t, c, dt)) tell({ type: "died-out", name: l.species.name, world: name, star: s.star });
      const native = nativeClimate(p);
      c.life = s.lines.some((l) => l.species.role === "plant") || native.life > 0 ? coverOf(s.lines) : 0;
      for (const l of s.lines) {
        if (l.thanked || !tookHold(l)) continue;
        l.thanked = true;
        touched(this, s.star, s.world, "brought", l.species.name, l.by);
      }
      const n = links(s.lines);
      const level = levelOf(p, c);
      // Each link of the food web holds one level's worth of climate steady.
      settle(p, c, level === 0 ? n / 6 : Math.min(1, n / level), dt);
      if (n > s.links) tell({ type: "web", world: name, links: n });
      s.links = n;
      if (level > s.level) tell({ type: "level", world: name, level });
      s.level = level;
      const drowned = this.scene?.state === s ? (/** @type {City} */ city) => !!city.dir && !(/** @type {SpaceSurface} */ (this.scene).isLand(city.dir)) : () => false;
      for (const city of s.cities) {
        if (city.fallen) continue;
        const room = drowned(city) ? 0 : ROOM[level];
        const was = this.cityHull(city);
        city.pop += (room > city.pop ? 0.016 * city.pop * (1 - city.pop / room) + 0.0004 : -0.01 * (city.pop - room)) * dt;
        city.pop = Math.max(0.02, Math.min(1, city.pop));
        city.hp += this.cityHull(city) - was;
        if (city.owner === 0) make(this.store, sourceAt(this.galaxy, s.star, s.world).goods, city.pop, dt);
      }
    }
  }

  /** @param {number} dt seconds */
  tick(dt) {
    this.time += dt;
    // A ship owed to the yards is worked off even while every colony ship waits ready.
    if (this.ships >= SPACE.maxShips) this.building = Math.min(0, this.building + dt * this.yard);
    else {
      this.building += dt * this.yard;
      while (this.building >= SPACE.shipTime && this.ships < SPACE.maxShips) {
        this.building -= SPACE.shipTime;
        this.ships++;
      }
    }
    this.rush = Math.max(0, this.rush - dt);
    this.fly(dt);
    this.work(dt);
    this.scene?.tick(dt);
    this.slow += dt;
    while (this.slow >= SLOW) {
      this.slow -= SLOW;
      this.tickWorlds(SLOW);
      tickEmpires(this, SLOW);
      tickAmong(this, SLOW);
    }
    return true;
  }

  // --- Saving ------------------------------------------------------------------------------------------

  /** The stage as plain data. Species are named by the world they come from and derived again. */
  snapshot() {
    const ref = (/** @type {Species} */ s) => ({ star: s.star, world: s.world, id: s.id });
    const { cargo, ...ship } = this.ship;
    return structuredClone({
      seed: this.seed,
      time: this.time,
      ships: this.ships,
      building: this.building,
      store: this.store,
      rush: this.rush,
      slow: this.slow,
      calm: this.calm,
      rng: this.rng.getState(),
      heed: this.heed.getState(),
      among: this.among.getState(),
      colonies: this.colonies,
      ship: { ...ship, cargo: cargo.map((c) => ({ ...c, species: ref(c.species) })) },
      trip: this.trip,
      raids: this.raids,
      empires: this.empires,
      hail: this.hail,
      quiet: this.quiet,
      worlds: [...this.worlds.values()].filter((w) => w.touched).map((w) => ({ ...w, lines: w.lines.map((l) => ({ ...l, species: ref(l.species) })) })),
    });
  }

  /**
   * @param {ReturnType<SpaceStage["snapshot"]>} saved
   * @param {Galaxy} [galaxy]
   */
  static restore(saved, galaxy) {
    const data = structuredClone(saved);
    const s = new SpaceStage({ seed: data.seed, galaxy, design: data.ship.design });
    /** @param {{ star: number, world: number, id: string }} r */
    const find = (r) => {
      const p = s.planetOf(r.star, r.world);
      const hit = p && speciesOf(r.star, p).find((k) => k.id === r.id);
      if (!hit) throw new Error(`no species ${r.id}`);
      return hit;
    };
    s.time = data.time;
    s.ships = data.ships;
    s.building = data.building;
    s.store = data.store;
    s.rush = data.rush;
    s.slow = data.slow;
    s.calm = data.calm;
    s.rng.setState(data.rng);
    s.heed.setState(data.heed);
    s.among.setState(data.among);
    s.colonies = data.colonies;
    s.held.clear();
    for (const c of s.colonies) s.held.set(c.star, (s.held.get(c.star) ?? 0) + 1);
    s.ship = { ...data.ship, cargo: data.ship.cargo.map((c) => ({ ...c, species: find(c.species) })) };
    s.stats = workedStats(s.ship.design, s.ship.worked);
    s.trip = data.trip;
    s.raids = data.raids;
    s.empires = data.empires;
    s.hail = data.hail;
    s.quiet = data.quiet;
    s.worlds.clear();
    for (const w of data.worlds) s.worlds.set(`${w.star}:${w.world}`, { ...w, lines: w.lines.map((l) => ({ ...l, species: find(l.species) })) });
    return s;
  }
}
