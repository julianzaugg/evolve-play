// @ts-check
// Star systems, derived on demand from the galaxy's seed and a star's index: nothing about a system is
// stored. Its planets, their orbits, kinds, moons, rings and names all come from a seeded stream of its own,
// so asking twice gives the same system, and adding a new consumer of randomness elsewhere never moves one.
//
// Units: one system unit is the home planet's radius (the planet frame's `PLANET_RADIUS` world units). Orbits
// are stylised as in Spore, planets big against their orbits so a system reads at a glance: the home world
// orbits at 60 and outer worlds out to several hundred. Time is seconds of space time.

import { Rng } from "../rng.js";
import { STAR_CLASSES } from "./stars.js";
import { nameOf } from "./names.js";
import { homeBody } from "../home.js";
import { planetOfKind } from "../planet.js";
import { dressWorld } from "./world-look.js";
import { PLANET_RADIUS } from "../world.js";

/** @typedef {import("./galaxy.js").Galaxy} Galaxy */

export const SYSTEM = Object.freeze({
  /** Orbit radius of a world as warm as home, around a sun like ours, in system units. */
  homeOrbit: 60,
  /** Its year, in seconds of space time: slow enough to read, quick enough to see the worlds move. */
  homeYear: 240,
  /** Light years per system unit: a system's whole view (about 1,500 units) is a fraction of a light year. */
  lyPerUnit: 2.6e-4,
  /** Surface temperature of a world at the home orbit round a sun like ours, kelvin. */
  homeTemperature: 288,
  /**
   * How many times larger the renderer draws a world seen from across its system (Spore's toy look).
   * Worlds and their moons are sized so that even drawn this large, neighbours never touch.
   */
  drawScale: 2.6,
});

/**
 * Kinds of world. `land` is the `PLANET_KINDS` preset a body of this kind is drawn with up close, where the
 * planet renderer can draw it already; `rocky` worlds can be colonised.
 * @typedef {object} WorldType
 * @property {string} key
 * @property {string} label
 * @property {boolean} rocky
 * @property {string | null} land
 */

/** @type {Readonly<Record<string, WorldType>>} */
export const WORLD_TYPES = Object.freeze({
  home: { key: "home", label: "Home world", rocky: true, land: "earthlike" },
  lava: { key: "lava", label: "Molten world", rocky: true, land: "lava" },
  hot: { key: "hot", label: "Hothouse world", rocky: true, land: "hot" },
  arid: { key: "arid", label: "Desert world", rocky: true, land: "arid" },
  earthlike: { key: "earthlike", label: "Living world", rocky: true, land: "earthlike" },
  alien: { key: "alien", label: "Alien jungle", rocky: true, land: "alien" },
  ocean: { key: "ocean", label: "Ocean world", rocky: true, land: "ocean" },
  cold: { key: "cold", label: "Tundra world", rocky: true, land: "cold" },
  ice: { key: "ice", label: "Ice world", rocky: true, land: "ice" },
  barren: { key: "barren", label: "Barren rock", rocky: true, land: "moon" },
  gas: { key: "gas", label: "Gas giant", rocky: false, land: null },
  icegiant: { key: "icegiant", label: "Ice giant", rocky: false, land: null },
});

/**
 * @typedef {object} Moon
 * @property {string} name
 * @property {string} seed its own seed, for its ground up close
 * @property {string} type a key of WORLD_TYPES (barren or ice)
 * @property {number} radius system units
 * @property {number} distance from its planet's centre, system units
 * @property {number} period seconds
 * @property {number} phase radians
 */

/**
 * @typedef {object} Planet
 * @property {number} index order from the star
 * @property {string} name
 * @property {string} type a key of WORLD_TYPES
 * @property {number} radius system units
 * @property {number} a semi-major axis, system units
 * @property {number} e eccentricity
 * @property {number} inclination radians
 * @property {number} node longitude of the ascending node, radians
 * @property {number} periapsis argument of periapsis, radians
 * @property {number} phase mean anomaly at time 0, radians
 * @property {number} period seconds of space time
 * @property {number} temperature kelvin
 * @property {number} habitability 0 (hostile) .. 3 (could hold life like ours)
 * @property {boolean} life whether the world has life of its own
 * @property {number} hue 0..1 variation of its colours, for the renderer
 * @property {number} tilt axial tilt, radians
 * @property {Moon[]} moons
 * @property {{ inner: number, outer: number } | null} rings radii in system units
 * @property {string} seed the world's own seed, for its terrain up close
 * @property {string} [land] on a home world that is not Earth-like, its kind (see `HOME_KINDS`)
 * @property {number} light its star's light (see `StarClass`)
 * @property {boolean} [moon] a moon (see `worldOf`): airless whatever its kind
 */

/**
 * @typedef {object} StarSystem
 * @property {number} id the star's index in the galaxy
 * @property {string} name
 * @property {number} cls index into STAR_CLASSES
 * @property {import("./stars.js").StarClass} star
 * @property {Planet[]} planets
 * @property {number} extent radius taking in every orbit and moon, system units
 * @property {number} home index of the home planet, or -1 if this is not the home system
 * @property {{ inner: number, outer: number, count: number } | null} belt an asteroid belt, radii in system units
 * @property {Comet[]} comets
 */

/**
 * A comet: a small body on a long, tilted orbit (the orbit fields as a planet's).
 * @typedef {{ a: number, e: number, inclination: number, node: number, periapsis: number, phase: number, period: number }} Comet
 */

/**
 * The body a world is drawn as up close (null for a giant, which has no ground): its kind's preset, at its
 * size. The home world is the default planet.
 * @param {Planet} p
 */
export function bodyOf(p) {
  if (p.land) return homeBody(p.seed, p.land);
  const land = WORLD_TYPES[p.type].land;
  if (!land) return null;
  const base = planetOfKind(land);
  // Small bodies keep gentler relief, so a moon is not all mountain.
  const small = Math.min(1, Math.sqrt(p.radius));
  /** @type {Partial<import("../planet.js").PlanetParams>} */
  const size = { radius: PLANET_RADIUS * p.radius, relief: base.relief * small, zoomRelief: 1 + (base.zoomRelief - 1) * small };
  // A moon holds no air, so no sky, haze or clouds, and no open water.
  const airless = p.moon ? { atmosphereHeight: 0, skyDensity: 0, hazeDensity: 0, cloudCover: 0, ocean: false, wind: 0 } : {};
  // Its own climate: the home world's bands shifted by how much warmer or colder it is, and drier or wetter
  // by its kind. Stylised at 84 kelvin to the unit of the temperature field (half its true span), so the
  // temperate band runs from glaciated to steaming rather than snowball to desert.
  const climate = {
    warmth: Math.max(-1, Math.min(1, (p.temperature - SYSTEM.homeTemperature) / 84)),
    wetness: WETNESS[p.type] ?? 0,
  };
  // Its own colours and lines of plants, whose leaves suit its own star's light.
  const own = p.moon ? base : dressWorld(base, p.seed, p.type);
  return { ...own, ...size, ...airless, ...climate, look: { ...own.look, light: p.light ?? 0 } };
}

/**
 * Temperature of a world at an orbit round a star.
 * @param {number} warmth the star's (see StarClass)
 * @param {number} a orbit, system units
 */
export function temperatureAt(warmth, a) {
  return SYSTEM.homeTemperature * warmth * Math.sqrt(SYSTEM.homeOrbit / Math.max(1, a));
}

/** A few recently asked-for systems, so a frame that asks many times builds each once. */
const cache = new Map();
const CACHE_SIZE = 48;

/**
 * The system of a star. Deterministic from the galaxy's seed and the star's index.
 * @param {Galaxy} g
 * @param {number} id
 * @returns {StarSystem}
 */
export function systemOf(g, id) {
  const key = `${g.seed}#${id}${id === g.home ? `#${g.homeKind}` : ""}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const system = buildSystem(g.seed, id, g.cls[id], id === g.home, g.homeKind);
  cache.set(key, system);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  return system;
}

/**
 * @param {string} seed the galaxy's seed
 * @param {number} id
 * @param {number} cls
 * @param {boolean} isHome
 * @param {string} [homeKind]
 * @returns {StarSystem}
 */
export function buildSystem(seed, id, cls, isHome, homeKind = "earthlike") {
  const star = STAR_CLASSES[cls];
  const root = new Rng(seed).fork("galaxy").fork(`system-${id}`);
  const rng = root.fork("orbits");
  let n = Math.round(star.planets + rng.normal() * 1.6);
  n = Math.max(isHome ? 3 : 0, Math.min(9, n));
  // Orbits first, spaced by a ratio as real systems roughly are.
  /** @type {number[]} */
  const orbits = [];
  // Dim stars hold their worlds close, bright ones far out, so every kind of star has worlds of every
  // temperature to offer (red dwarfs' inner worlds are hot; blue giants roast all but their outermost).
  let a = Math.max(star.radius * 3, rng.range(14, 24) * Math.pow(star.warmth, 0.9));
  for (let k = 0; k < n; k++) {
    orbits.push(a);
    a = a * rng.range(1.45, 1.85) + 6;
  }
  // The home system is scaled so one orbit is exactly as warm as home.
  let home = -1;
  if (isHome) {
    const want = SYSTEM.homeOrbit / (star.warmth * star.warmth);
    home = 0;
    for (let k = 1; k < n; k++) if (Math.abs(Math.log(orbits[k] / want)) < Math.abs(Math.log(orbits[home] / want))) home = k;
    const s = want / orbits[home];
    for (let k = 0; k < n; k++) orbits[k] *= s;
  }
  /** @type {Planet[]} */
  const planets = [];
  for (let k = 0; k < n; k++) {
    const p = root.fork(`planet-${k}`);
    const a = orbits[k];
    const gap = Math.min(k > 0 ? a - orbits[k - 1] : a * 0.6, k < n - 1 ? orbits[k + 1] - a : a);
    const temperature = temperatureAt(star.warmth, a);
    const kind = k === home ? { type: "home", radius: 1 } : worldTypeFor(p, temperature);
    const type = kind.type;
    const giant = type === "gas" || type === "icegiant";
    let radius = kind.radius;
    // A world and its moons keep within a share of the gap to the next orbit, drawn large or not.
    const room = (gap * 0.45) / SYSTEM.drawScale;
    radius = Math.min(radius, room * 0.6);
    const e = type === "home" ? 0.01 : p.range(0, 0.08);
    const inclination = type === "home" ? 0 : p.normal() * 0.03;
    const habitability = habitabilityOf(type, temperature);
    const life = type === "home" || type === "earthlike" || type === "alien" || (type === "ocean" && p.chance(0.4));
    const moonCount = giant ? p.int(0, 5) : radius > 0.7 ? (p.chance(type === "home" ? 0.8 : 0.35) ? 1 : 0) : 0;
    /** @type {Moon[]} */
    const moons = [];
    let d = radius * p.range(2.2, 3);
    for (let m = 0; m < moonCount; m++) {
      const mr = giant ? p.range(0.16, 0.5) : p.range(0.2, 0.32) * radius;
      if (d + mr > room) break;
      moons.push({
        name: nameOf(seed, `moon-${id}-${k}-${m}`),
        seed: `${seed}/system-${id}/planet-${k}/moon-${m}`,
        type: temperature < 200 && p.chance(0.6) ? "ice" : "barren",
        radius: mr,
        distance: d,
        period: 10 + d * p.range(1.6, 2.6),
        phase: p.range(0, Math.PI * 2),
      });
      d += Math.max(mr * 3, radius * p.range(0.8, 1.6));
    }
    const rings = (type === "gas" && p.chance(0.4)) || (type === "icegiant" && p.chance(0.25)) ? { inner: radius * p.range(1.25, 1.45), outer: radius * p.range(1.8, 2.4) } : null;
    planets.push({
      index: k,
      name: nameOf(seed, `planet-${id}-${k}`),
      type,
      radius,
      a,
      e,
      inclination,
      node: p.range(0, Math.PI * 2),
      periapsis: p.range(0, Math.PI * 2),
      phase: p.range(0, Math.PI * 2),
      period: (SYSTEM.homeYear * Math.pow(a / SYSTEM.homeOrbit, 1.5)) / Math.sqrt(star.mass),
      temperature,
      light: star.light,
      habitability,
      life,
      hue: p.next(),
      tilt: p.range(0, 0.5),
      moons,
      rings,
      seed: isHome && k === home ? seed : `${seed}/system-${id}/planet-${k}`,
      // A home world of another kind than Earth's is drawn and lived on as `homeBody` makes it.
      ...(isHome && k === home && homeKind !== "earthlike" ? { land: homeKind } : {}),
    });
  }
  let extent = star.radius * 3;
  for (const p of planets) extent = Math.max(extent, p.a * (1 + p.e) + p.radius + (p.moons.length ? p.moons[p.moons.length - 1].distance : 0));
  // A belt of rubble in the widest gap, often where rocky worlds give way to giants, and a few comets.
  // Their own streams, so they never move the worlds.
  const b = root.fork("belt");
  /** @type {StarSystem["belt"]} */
  let belt = null;
  if (planets.length >= 2 && b.chance(0.5)) {
    let best = 0;
    for (let k = 1; k < planets.length - 1; k++) if (planets[k + 1].a - planets[k].a > planets[best + 1].a - planets[best].a) best = k;
    const lo = planets[best].a * (1 + planets[best].e);
    const hi = planets[best + 1].a * (1 - planets[best + 1].e);
    const mid = Math.sqrt(lo * hi);
    const half = (hi - lo) * 0.12;
    if (half > 2) belt = { inner: mid - half, outer: mid + half, count: b.int(600, 1600) };
  }
  const c = root.fork("comets");
  /** @type {Comet[]} */
  const comets = [];
  const nComets = c.int(0, 3);
  for (let k = 0; k < nComets; k++) {
    const q = c.range(12, 40) * (0.7 + 0.3 * star.warmth);
    const Q = Math.max(q * 4, extent * c.range(0.7, 1.05));
    const a = (q + Q) / 2;
    comets.push({ a, e: (Q - q) / (Q + q), inclination: c.range(-0.5, 0.5), node: c.range(0, Math.PI * 2), periapsis: c.range(0, Math.PI * 2), phase: c.range(0, Math.PI * 2), period: (SYSTEM.homeYear * Math.pow(a / SYSTEM.homeOrbit, 1.5)) / Math.sqrt(star.mass) });
  }
  return { id, name: nameOf(seed, `star-${id}`), cls, star, planets, extent, home, belt, comets };
}

/**
 * A world's kind and size from its warmth: giants mostly beyond the frost line (a few hot ones close in);
 * rocky worlds by temperature (molten close in, hothouses, deserts, living, alien and ocean worlds in the
 * temperate band, tundra, then ice), except that a small world cannot hold air: it is bare rock, or an
 * ice ball far out.
 * @param {Rng} p
 * @param {number} t kelvin
 * @returns {{ type: string, radius: number }}
 */
function worldTypeFor(p, t) {
  const gas = t < 170 ? 0.55 : t < 260 ? 0.2 : 0.06;
  if (p.chance(gas)) {
    if (t < 95 && p.chance(0.45)) return { type: "icegiant", radius: p.range(1.7, 2.6) };
    return { type: "gas", radius: p.range(2.4, 5.2) };
  }
  // Small worlds are commoner than large ones.
  const radius = 0.3 + 1.2 * Math.pow(p.next(), 1.3);
  const small = radius < 0.5;
  let type;
  if (t > 700) type = "lava";
  else if (small) type = t < 150 ? "ice" : "barren";
  else if (t > 500) type = "hot";
  else if (t > 330) type = p.chance(radius > 1.1 ? 0.45 : 0.15) ? "hot" : "arid";
  else if (t > 255) type = p.pick(["earthlike", "alien", "alien", "ocean", "arid"]);
  else if (t > 190) type = "cold";
  else type = "ice";
  return { type, radius };
}

/** How much drier or wetter than home each kind of world's air is, for its climate up close. */
const WETNESS = /** @type {Readonly<Record<string, number>>} */ (Object.freeze({ lava: -0.5, hot: -0.4, arid: -0.3, cold: -0.1, ocean: 0.12 }));

/**
 * How close a world is to one that life like ours could live on, 0 to 3 (Spore's "T" score).
 * @param {string} type
 * @param {number} t kelvin
 */
function habitabilityOf(type, t) {
  if (type === "home" || type === "earthlike") return 3;
  if (type === "alien") return 3;
  if (type === "ocean") return 2;
  if (type === "cold" || type === "arid") return t > 200 && t < 380 ? 2 : 1;
  if (type === "ice") return 1;
  return 0;
}

/**
 * Where a planet is at a time, in the system frame (the star at the origin, y up).
 * @param {Planet | Comet} p
 * @param {number} t seconds of space time
 * @param {{ x: number, y: number, z: number }} out
 */
export function planetPosition(p, t, out) {
  return orbitPoint(p, meanAnomaly(p, t), out);
}

/**
 * @param {Planet | Comet} p
 * @param {number} t
 */
export function meanAnomaly(p, t) {
  return p.phase + (Math.PI * 2 * t) / p.period;
}

/**
 * The point of a planet's orbit at a mean anomaly.
 * @param {Planet | Comet} p
 * @param {number} M radians
 * @param {{ x: number, y: number, z: number }} out
 */
export function orbitPoint(p, M, out) {
  // Kepler's equation by Newton's method: the eccentricities are small, so a few steps converge.
  let E = M;
  for (let k = 0; k < 5; k++) E -= (E - p.e * Math.sin(E) - M) / (1 - p.e * Math.cos(E));
  const xp = p.a * (Math.cos(E) - p.e);
  const zp = p.a * Math.sqrt(1 - p.e * p.e) * Math.sin(E);
  // Turn to the periapsis, tilt by the inclination, then turn to the node.
  const cw = Math.cos(p.periapsis);
  const sw = Math.sin(p.periapsis);
  const x1 = xp * cw - zp * sw;
  const z1 = xp * sw + zp * cw;
  const ci = Math.cos(p.inclination);
  const si = Math.sin(p.inclination);
  const y2 = z1 * si;
  const z2 = z1 * ci;
  const cn = Math.cos(p.node);
  const sn = Math.sin(p.node);
  out.x = x1 * cn - z2 * sn;
  out.y = y2;
  out.z = x1 * sn + z2 * cn;
  return out;
}

/**
 * Worlds of a system are named by a key: a planet by its index, a moon by `moonKey`, so the camera, the
 * selection and the colonies treat a moon as one more world.
 */
export const MOON_KEY = 100;

/**
 * @param {number} planet
 * @param {number} moon
 */
export const moonKey = (planet, moon) => MOON_KEY + planet * 10 + moon;

/**
 * The planet and moon (-1 for the planet itself) of a world's key.
 * @param {number} key
 */
export function splitKey(key) {
  if (key < MOON_KEY) return { planet: key, moon: -1 };
  const k = key - MOON_KEY;
  return { planet: Math.floor(k / 10), moon: k % 10 };
}

/**
 * A world of a system by its key: a planet as it is, a moon as a small world of its own (its planet's
 * warmth, its own seed and name), or null.
 * @param {StarSystem} system
 * @param {number} key
 * @returns {Planet | null}
 */
export function worldOf(system, key) {
  if (key < 0) return null;
  const { planet, moon } = splitKey(key);
  const p = system.planets[planet];
  if (!p || moon < 0) return p ?? null;
  const m = p.moons[moon];
  if (!m) return null;
  return {
    ...p,
    index: key,
    name: m.name,
    type: m.type,
    radius: m.radius,
    a: m.distance,
    e: 0,
    period: m.period,
    habitability: habitabilityOf(m.type, p.temperature),
    life: false,
    moons: [],
    rings: null,
    seed: m.seed,
    moon: true,
    tilt: 0,
    hue: (p.hue * 7 + moon * 0.37) % 1,
  };
}

/**
 * Where a world (a planet or a moon, by key) is at a time, in the system frame.
 * @param {StarSystem} system
 * @param {number} key
 * @param {number} t
 * @param {{ x: number, y: number, z: number }} out
 */
export function worldPosition(system, key, t, out) {
  const { planet, moon } = splitKey(key);
  const p = system.planets[planet];
  if (!p) {
    out.x = out.y = out.z = 0;
    return out;
  }
  planetPosition(p, t, out);
  if (moon >= 0 && p.moons[moon]) {
    const x = out.x;
    const y = out.y;
    const z = out.z;
    moonOffset(p.moons[moon], t, out);
    out.x += x;
    out.y += y;
    out.z += z;
  }
  return out;
}

/**
 * Where a moon is relative to its planet's centre.
 * @param {Moon} m
 * @param {number} t
 * @param {{ x: number, y: number, z: number }} out
 */
export function moonOffset(m, t, out) {
  const angle = m.phase + (Math.PI * 2 * t) / m.period;
  out.x = Math.cos(angle) * m.distance;
  out.y = Math.sin(angle) * m.distance * 0.08;
  out.z = Math.sin(angle) * m.distance;
  return out;
}
