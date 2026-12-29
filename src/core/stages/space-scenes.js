// @ts-check
// Ready-made places to start the Space stage from, for play-testing: each sets up a stage as if the player had
// got that far, using only what the stage itself allows. The jump panel and the Space test page list them from
// this data, so a new scene needs no UI work.

import { starDistance } from "../space/galaxy.js";
import { GOOD_KEYS, makes, sourceAt } from "../space/goods.js";
import { PACTS } from "../space/pacts.js";
import { ofYou, tieOf, viewOf, withYou } from "../space/ties.js";
import { WORLD_TYPES, moonKey, systemOf, worldOf } from "../space/system.js";
import { nativeClimate, temperatureOf } from "../space/terraform.js";
import { needOf } from "./space-asks.js";
import { goToWar, judge, raid } from "./space-empires.js";
import { sign } from "./space-pacts.js";
import { nearestEnds } from "./space-routes.js";
import { lifeOf } from "./space-tending.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/system.js").Planet} Planet */
/** @typedef {{ star: number, world: number }} Place */

/**
 * @typedef {object} SpaceScene
 * @property {string} key
 * @property {string} label
 * @property {string} hint what to try there
 * @property {((stage: SpaceStage) => Place) | null} prepare sets the stage up and gives the world to start over; null
 *   leaves everything as a new game has it
 */

/** How far from home to look for a world a scene needs, light years. */
const LOOKS = 90;

/**
 * The world nearest home that suits, looking at every planet and moon.
 * @param {SpaceStage} stage
 * @param {(p: Planet, star: number) => boolean} suits
 * @returns {Place | null}
 */
function nearest(stage, suits) {
  const g = stage.galaxy;
  /** @type {[number, number][]} */
  const stars = [];
  for (let k = 0; k < g.count; k++) {
    const d = starDistance(g, k, g.home);
    if (d < LOOKS && !stage.rivalAt(k)) stars.push([d, k]);
  }
  stars.sort((a, b) => a[0] - b[0]);
  for (const [, star] of stars) {
    const system = systemOf(g, star);
    for (const p of system.planets) {
      for (const key of [p.index, ...p.moons.map((_, m) => moonKey(p.index, m))]) {
        const w = worldOf(system, key);
        if (w && WORLD_TYPES[w.type].rocky && w.type !== "home" && suits(w, star)) return { star, world: key };
      }
    }
  }
  return null;
}

/** A dead world worth making over: big enough to hold its air, and not so hot or cold that it takes all day. @param {SpaceStage} stage */
const barren = (stage) => nearest(stage, (p) => p.radius >= 0.6 && !p.life && p.temperature > 190 && p.temperature < 440 && nativeClimate(p).air > 0.2 && nativeClimate(p).air < 1.5);

/** Put the ship at a world, in orbit. @param {SpaceStage} stage @param {Place} at */
function park(stage, at) {
  stage.leave();
  stage.ship.star = at.star;
  stage.ship.world = at.world;
}

/** Bring some of every kind from home aboard. @param {SpaceStage} stage @param {number} each @param {(role: string) => boolean} [wanted] */
function stock(stage, each, wanted = () => true) {
  for (const l of stage.worldAt(stage.home.star, stage.home.world).lines) if (wanted(l.species.role)) stage.load(l.species, each);
}

/**
 * Give a world a climate life from home would thrive in.
 * @param {SpaceStage} stage
 * @param {Place} at
 * @param {{ off?: number, air?: number, water?: number }} [how] `off` kelvin from home's warmth
 */
function soften(stage, at, { off = 0, air = 1, water = 0.55 } = {}) {
  const s = stage.worldAt(at.star, at.world);
  const p = /** @type {Planet} */ (stage.planetOf(at.star, at.world));
  Object.assign(s.climate, { heat: 0, air, water });
  s.climate.heat = 288 + off - temperatureOf(p, s.climate);
  s.touched = true;
  return s;
}

/** Settle some of home's lines on a world. @param {SpaceStage} stage @param {Place} at @param {Record<string, number>} pops by role */
function people(stage, at, pops) {
  const s = stage.worldAt(at.star, at.world);
  for (const l of stage.worldAt(stage.home.star, stage.home.world).lines) {
    const pop = pops[l.species.role];
    if (pop) s.lines.push({ species: l.species, pop, ideal: l.species.ideal, founders: 8 });
  }
  if (nativeClimate(/** @type {Planet} */ (stage.planetOf(at.star, at.world))).life < 0.5) s.flora = { ...stage.home };
}

/** What a people has a source of. @param {SpaceStage} stage @param {import("../space/empires.js").Empire} e */
const sold = (stage, e) => GOOD_KEYS.filter((good) => makes(stage.galaxy, e.worlds, good));
/** The nearest people with one good to sell that lacks the other, or failing that any with something. @param {SpaceStage} stage */
const seller = (stage) => stage.empires.find((o) => sold(stage, o).length === 1) ?? stage.empires.find((o) => sold(stage, o).length) ?? stage.empires[0] ?? null;

/**
 * Friends of old, with a colony that makes what they lack and a colony ship to spare.
 * @param {SpaceStage} stage
 * @param {import("../space/empires.js").Empire} e
 * @returns {{ source: Place | null, sends: import("../space/goods.js").GoodKey }}
 */
function befriend(stage, e) {
  const sends = GOOD_KEYS.find((good) => !makes(stage.galaxy, e.worlds, good)) ?? GOOD_KEYS[0];
  const source = nearest(stage, (p, star) => sourceAt(stage.galaxy, star, p.index).goods.includes(sends));
  if (source) {
    stage.found(source.star, source.world);
    const city = stage.worldAt(source.star, source.world).cities[0];
    city.pop = 0.4;
    city.hp = stage.cityHull(city);
  }
  stage.ships = 2;
  for (const good of GOOD_KEYS) stage.lay(good, 5);
  withYou(e).met = true;
  withYou(e).known = 0.9;
  withYou(e).talk.visits = 5;
  ofYou(e).deeds.length = 0;
  judge(stage, e, "met", "You greeted them well");
  judge(stage, e, "brought", "The herds you brought live among them");
  return { source, sends };
}

/** Let the galaxy go on without the player until something is so, or for so long at most. @template T @param {SpaceStage} stage @param {number} most seconds @param {() => T | null | undefined} found @returns {T | null} */
function until(stage, most, found) {
  for (let t = 0; t <= most; t += 0.25) {
    const hit = found();
    if (hit) return hit;
    stage.tick(0.25);
  }
  return null;
}

/** Every two of the other peoples. @param {SpaceStage} stage */
const couples = (stage) => stage.empires.flatMap((e, k) => stage.empires.slice(0, k).map((o) => /** @type {const} */ ([e, o])));

/** @type {readonly SpaceScene[]} */
export const SPACE_SCENES = Object.freeze([
  { key: "free", label: "A new game", hint: "Over your home world with an empty hold, as a player starts", prepare: null },
  {
    key: "terraform",
    label: "Terraform a dead world",
    hint: "Over a lifeless world, with plants and animals from home aboard. Bring the dial's dot to the middle, then set down plants, plant eaters and hunters in that order",
    prepare(stage) {
      const at = barren(stage) ?? stage.home;
      stage.fit("gardener");
      stock(stage, 6);
      park(stage, at);
      return at;
    },
  },
  {
    key: "shape",
    label: "Shape the ground",
    hint: "Over a wild world with nobody to mind. Raise, lower and level the land (I, K, L), call a volcano (O) or an asteroid (P), or tear a canyon (9). Climb first for a broader beam",
    prepare(stage) {
      const at = nearest(stage, (p) => p.life && p.radius >= 0.6) ?? barren(stage) ?? stage.home;
      stage.fit("gardener");
      park(stage, at);
      return at;
    },
  },
  {
    key: "break",
    label: "Break a world",
    hint: "In a warship over a living world, with antimatter for four Planet Busters. Press 0, click the ground, and watch from high up. Nothing brings the world back",
    prepare(stage) {
      const at = nearest(stage, (p) => p.life && p.radius >= 0.7) ?? barren(stage) ?? stage.home;
      stage.fit("warden");
      stage.lay("antimatter", 12);
      park(stage, at);
      return at;
    },
  },
  {
    key: "fling",
    label: "Fling animals about",
    hint: "Low over a living world with seas. Press F for the lifting beam, hold it on an animal, sweep the pointer and let go in mid-sweep: the harder the sweep, the higher it goes. Set animals from the hold down in water to see them drown",
    prepare(stage) {
      const at = nearest(stage, (p) => p.type === "earthlike" && p.radius >= 0.6) ?? stage.home;
      stage.fit("gardener");
      stock(stage, 8, (role) => role !== "plant");
      park(stage, at);
      return at;
    },
  },
  {
    key: "airless",
    label: "Animals without air",
    hint: "Over a world with no air, animals aboard. Set one down and it swells and bursts. Give the world air first (the air maker) and it lives, if not for long",
    prepare(stage) {
      const at = nearest(stage, (p) => WORLD_TYPES[p.type].rocky && p.type !== "lava" && p.radius > 0.25 && nativeClimate(p).air === 0) ?? stage.home;
      stage.fit("gardener");
      stock(stage, 8, (role) => role !== "plant");
      park(stage, at);
      return at;
    },
  },
  {
    key: "nearly",
    label: "Finish a food web",
    hint: "A world made green, with plant eaters spreading and only hunters missing. They are in the hold: set them down and watch the last ring hold",
    prepare(stage) {
      const at = barren(stage) ?? stage.home;
      stage.fit("gardener");
      soften(stage, at, { off: 6 });
      people(stage, at, { plant: 0.28, grazer: 0.1 });
      stock(stage, 8, (role) => role === "hunter");
      park(stage, at);
      return at;
    },
  },
  {
    key: "neighbour",
    label: "Meet a neighbour",
    hint: "Over the home of another people, who are calling you: press H to answer. Greet them as their stance suggests, and give them something from the hold. What you do to their world counts too, for and against you",
    prepare(stage) {
      const e = stage.empires[0];
      if (!e) return stage.home;
      stage.fit("gardener");
      stock(stage, 8, (role) => role !== "hunter");
      park(stage, e.home);
      stage.meetCity = true;
      return { ...e.home };
    },
  },
  {
    key: "trader",
    label: "Trade with a neighbour",
    hint: "Among people you have met before, with goods laid by and living things in the hold. Press H, then Trade with them. Spend what you get from Stores on the ship's panel, or on a jump longer than the ship can make alone",
    prepare(stage) {
      // They lack what the player has.
      const e = seller(stage);
      if (!e) return stage.home;
      stage.fit("gardener");
      stock(stage, 8, (role) => role !== "hunter");
      const [theirs] = sold(stage, e);
      for (const good of GOOD_KEYS) stage.lay(good, good === theirs ? 1 : 7);
      withYou(e).met = true;
      withYou(e).known = 0.6;
      withYou(e).talk.visits = 2;
      judge(stage, e, "met", "You greeted them well");
      park(stage, e.home);
      stage.meetCity = true;
      return { ...e.home };
    },
  },
  {
    key: "pacts",
    label: "Make a pact with friends",
    hint: "Among friends whose every word you know. Press H, then Agreements: they gladly agree to some things and want something for others. With open harbours a trade route can be set up; watch its freighters in the galaxy view (3). Then fire on one of their cities and see what it asks",
    prepare(stage) {
      const e = seller(stage);
      if (!e) return stage.home;
      befriend(stage, e);
      park(stage, e.home);
      stage.meetCity = true;
      return { ...e.home };
    },
  },
  {
    key: "need",
    label: "Help friends in need",
    hint: "Friends are making a world of theirs livable, and nothing they have will live on it. Press H, then What do you need? Something in your hold may do: give it, or promise to bring it and watch the time on the left. The help you give shows on that world later. News of the others comes in down the left side",
    prepare(stage) {
      const helped = (/** @type {import("../space/empires.js").Empire} */ e) => {
        const need = needOf(stage, e);
        return need?.role ? lifeOf(stage, stage.you, need, need.role) : null;
      };
      const e = until(stage, 2400, () => stage.empires.find(helped)) ?? stage.empires.find((o) => needOf(stage, o)) ?? stage.empires[0];
      if (!e) return stage.home;
      const life = helped(e);
      befriend(stage, e);
      // With something to give for it.
      for (const good of sold(stage, e)) e.store[good] = Math.max(e.store[good], 6);
      for (const o of stage.empires) withYou(o).met = true;
      stage.fit("gardener");
      stock(stage, 8, (role) => role !== "hunter");
      const kind = life && stage.worldAt(stage.home.star, stage.home.world).lines.find((l) => l.species.id === life.id)?.species;
      if (kind && !stage.ship.cargo.some((c) => c.species.id === kind.id)) {
        stage.ship.cargo.length = Math.min(stage.ship.cargo.length, stage.stats.hold - 1);
        stage.load(kind, 8);
      }
      park(stage, e.home);
      stage.meetCity = true;
      return { ...e.home };
    },
  },
  {
    key: "feud",
    label: "Between two neighbours at war",
    hint: "Two peoples you know are at war, and you are friends with one: the red line on the galaxy map (3). Open your harbours to your friends and set up a route, and their enemies will mind, and lie in wait for its freighters. Every people's card says who fights whom",
    prepare(stage) {
      const all = couples(stage)
        .map(([e, o]) => ({ e, o, near: (nearestEnds(stage, e, o)?.distance ?? Infinity) < 130, temper: Math.min(e.aggression, o.aggression) }))
        // Neighbours, and those whose temper keeps a war going.
        .sort((a, b) => Number(b.near) - Number(a.near) || b.temper - a.temper);
      if (!all.length) return stage.home;
      const { e, o } = all[0];
      // The friend is whoever has something to sell.
      const [friend, foe] = sold(stage, e).length >= sold(stage, o).length ? [e, o] : [o, e];
      befriend(stage, friend);
      Object.assign(withYou(foe), { met: true, known: 0.8 });
      judge(stage, foe, "met", "You greeted them well");
      if (!tieOf(friend, foe).war) {
        tieOf(friend, foe).pacts = [];
        goToWar(stage, foe, friend);
      }
      // With enough between them that it goes on for a while.
      judge(stage, friend, "burnt", "{S} burnt a city of theirs", 1, foe);
      judge(stage, foe, "attacked", "{S} attacked a city of theirs", 1, friend);
      for (const v of [viewOf(friend, foe), viewOf(foe, friend)]) Object.assign(v, { weary: 0, raid: Math.min(v.raid, 90) });
      park(stage, friend.home);
      stage.meetCity = true;
      return { ...friend.home };
    },
  },
  {
    key: "peace",
    label: "Make peace",
    hint: "Over the home of a people you have wronged, long at war with you. Press H and ask for peace: they will not have it for nothing, so talk about terms and lay something on the table. Stay out of reach of their guns",
    prepare(stage) {
      const e = stage.empires[0];
      if (!e) return stage.home;
      stock(stage, 8, (role) => role !== "hunter");
      for (const good of GOOD_KEYS) stage.lay(good, 7);
      withYou(e).known = 0.6;
      withYou(e).met = true;
      stage.provoke(e.id);
      judge(stage, e, "burnt", "You burnt a city of theirs");
      ofYou(e).weary = 0.5;
      ofYou(e).raid = 200;
      park(stage, e.home);
      return { ...e.home };
    },
  },
  {
    key: "freight",
    label: "Save a freighter",
    hint: "Raiders have stopped a freighter off a colony of yours. Shoot them down before they have it, or lose the load",
    prepare(stage) {
      const e = seller(stage);
      if (!e) return stage.home;
      const { source, sends } = befriend(stage, e);
      stage.fit("warden");
      // However hard they are to win.
      for (const d of ofYou(e).deeds) d.worth = Math.max(d.worth, PACTS.harbours.needs);
      for (const key of ["pact:harbours", `route:${sends}`]) sign(stage, e, key);
      // It flies from this colony, wherever another lies nearer.
      const foe = stage.empires.find((o) => o !== e);
      const { route } = withYou(e);
      if (!route || !source || !foe) return source ?? stage.home;
      Object.assign(route, { mine: source, sailing: true, t: 0.5 });
      stage.provoke(foe.id);
      raid(stage, foe, source.star, source.world, false, e);
      stage.raids[0].until = stage.time + 600;
      park(stage, source);
      return source;
    },
  },
  {
    key: "war",
    label: "Attack a rival city",
    hint: "In a warship before an enemy city, already at war. Burn its walls until it gives in, then take it or raze it",
    prepare(stage) {
      stage.fit("warden");
      const e = stage.empires[0];
      if (!e) return stage.home;
      const at = { ...e.worlds[e.worlds.length - 1] };
      stage.provoke(e.id);
      park(stage, at);
      stage.meetCity = true;
      return at;
    },
  },
  {
    key: "raid",
    label: "Defend a colony",
    hint: "Raiders are falling on a young colony of yours. Point at one and hold the mouse, or hold Space for the nearest: guns (4), laser (R), missiles (J). Shoot them down before its walls give",
    prepare(stage) {
      const at = barren(stage) ?? stage.home;
      stage.fit("warden");
      if (at !== stage.home) {
        soften(stage, at, { off: 8 });
        people(stage, at, { plant: 0.28, grazer: 0.12, hunter: 0.08 });
        stage.found(at.star, at.world);
        const city = stage.worldAt(at.star, at.world).cities[0];
        city.pop = 0.55;
        city.hp = stage.cityHull(city);
      }
      const e = stage.empires[0];
      if (e) {
        stage.provoke(e.id);
        stage.raids.push({ star: at.star, world: at.world, empire: e.id, until: stage.time + 600, plated: false, route: 0 });
      }
      park(stage, at);
      return at;
    },
  },
  {
    key: "leak",
    label: "A world too small to hold its air",
    hint: "A small world given air and water. Watch the dot sink towards thin air whatever lives there",
    prepare(stage) {
      const at = nearest(stage, (p) => p.radius > 0.2 && p.radius < 0.45 && p.temperature > 170 && p.temperature < 420) ?? stage.home;
      stage.fit("gardener");
      if (at !== stage.home) {
        soften(stage, at);
        people(stage, at, { plant: 0.25, grazer: 0.1 });
      }
      park(stage, at);
      return at;
    },
  },
]);

/**
 * Set a new stage up as a scene.
 * @param {SpaceStage} stage a stage just made
 * @param {string} key
 * @returns {Place | null} the world to start over, or null for a new game
 */
export function prepareScene(stage, key) {
  const scene = SPACE_SCENES.find((s) => s.key === key);
  const at = scene?.prepare?.(stage) ?? null;
  // What it took to get here is not news.
  if (at) stage.events.length = 0;
  return at;
}
