// @ts-check
// What it takes to make a world livable, and what a changed world becomes. A world's climate is four numbers:
// heat added by hand, air, water and living cover. Its temperature follows from its orbit, the air's
// greenhouse and that heat, so the dials pull on each other: thickening thin air also warms, and boiled seas
// leave. The planet drawn is worked out from the same numbers (`terraformedBody`): its climate bands, coasts,
// sky, clouds and plants move because the fields they are read from do. Pure.

import { planetOfKind } from "../planet.js";
import { SYSTEM, bodyOf } from "./system.js";
import { dressWorld } from "./world-look.js";

/** @typedef {import("./system.js").Planet} Planet */
/** @typedef {import("../planet.js").PlanetParams} PlanetParams */
/** @typedef {[number, number, number]} RGB */

/**
 * @typedef {object} Climate
 * @property {number} heat kelvin added by hand (mirrors, soot, shade), fading unless life holds it
 * @property {number} air surface pressure, 1 at home
 * @property {number} water 0 bone dry .. 0.6 home .. 1 no land left
 * @property {number} life 0..1 how much of the ground that could be green is
 */

/** Air, water and living cover each kind of world has before anyone touches it. */
const NATIVE = /** @type {Readonly<Record<string, [number, number, number]>>} */ (
  Object.freeze({
    home: [1, 0.6, 1],
    earthlike: [1, 0.6, 1],
    alien: [1.05, 0.55, 1],
    ocean: [1.1, 0.92, 0.9],
    arid: [0.55, 0.14, 0.25],
    cold: [0.7, 0.42, 0.25],
    ice: [0.25, 0.5, 0],
    lava: [0.4, 0, 0],
    hot: [2.4, 0.02, 0],
    barren: [0, 0.04, 0],
  })
);

/** Warmth of the greenhouse at the thickest air, kelvin. */
const GREENHOUSE = 90;
/** The share of it that an amount of air gives: steep at first, then ever less. @param {number} a */
const trapped = (a) => a / (a + 0.7);

/** Most air a world can be given, and the least that makes a sky. */
export const AIR_MAX = 3;
export const SKY_FROM = 0.05;
/** Water boils away above this and lies frozen below, kelvin. */
export const BOILS = 373;
export const FREEZES = 250;
/** Rock runs above this. */
const MELTS = 650;
/** Worlds smaller than this cannot hold their air for good, in home radii. */
export const HOLDS_AIR = 0.55;

/** One ring of the climate dial: kelvin, and air. Three rings out nothing lives. */
export const DIAL = Object.freeze({ kelvin: 42, thin: 0.42, thick: 0.6, ideal: SYSTEM.homeTemperature });

/** @param {number} v @param {number} [a] @param {number} [b] */
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
/** @param {number} a @param {number} b @param {number} v */
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** @param {readonly number[]} a @param {readonly number[]} b @param {number} t @returns {RGB} */
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * A world's climate before anyone touches it.
 * @param {Planet} p
 * @returns {Climate}
 */
export function nativeClimate(p) {
  const n = NATIVE[p.type] ?? NATIVE.barren;
  return { heat: 0, air: p.moon ? 0 : n[0], water: n[1], life: p.moon ? 0 : n[2] };
}

/**
 * Surface temperature, kelvin.
 * @param {Planet} p
 * @param {Climate} c
 */
export function temperatureOf(p, c) {
  return Math.max(3, p.temperature + GREENHOUSE * (trapped(c.air) - trapped(nativeClimate(p).air)) + c.heat);
}

/**
 * Where a climate lies on the dial: x cold to hot, y thin to thick air, each 1 to a ring, and the rings out.
 * @param {number} kelvin
 * @param {number} air
 */
export function dialAt(kelvin, air) {
  const x = (kelvin - DIAL.ideal) / DIAL.kelvin;
  const y = (air - 1) / (air < 1 ? DIAL.thin : DIAL.thick);
  return { x, y, r: Math.hypot(x, y) };
}

/** Share of a world a city's people can fill at each level of livability: domes, then open ground. */
export const ROOM = Object.freeze([0.12, 0.35, 0.65, 1]);

/**
 * How livable a climate is, 0 (nothing lives unhelped) to 3 (Spore's T score).
 * @param {Planet} p
 * @param {Climate} c
 */
export function levelOf(p, c) {
  const { r } = dialAt(temperatureOf(p, c), c.air);
  const dial = r <= 1 ? 3 : r <= 2 ? 2 : r <= 3 ? 1 : 0;
  const wet = c.water < 0.05 ? 0 : c.water < 0.15 ? 1 : c.water < 0.3 || c.water > 0.88 ? 2 : 3;
  return Math.min(dial, wet);
}

/** What stands between a climate and the next level, in words; empty at the best. @param {Planet} p @param {Climate} c */
export function wants(p, c) {
  const t = temperatureOf(p, c);
  const { x, y } = dialAt(t, c.air);
  /** @type {[number, string][]} */
  const out = [];
  if (Math.abs(x) > 0.7) out.push([Math.abs(x), x > 0 ? "too hot" : "too cold"]);
  if (Math.abs(y) > 0.7) out.push([Math.abs(y), y > 0 ? "air too thick" : c.air < SKY_FROM ? "no air" : "air too thin"]);
  if (c.water < 0.3) out.push([c.water < 0.05 ? 3 : c.water < 0.15 ? 2 : 1, "too dry"]);
  else if (c.water > 0.88) out.push([1, "no dry land"]);
  return out.sort((a, b) => b[0] - a[0]).map((v) => v[1]);
}

/** @param {number} w */
const seaFor = (w) => 0.42 - 0.7 * w;
/** @param {Climate} c @param {number} t */
const cloudFor = (c, t) => Math.min(1, c.water * 1.4) * Math.min(1, c.air) * smooth(215, 285, t) * 0.6 + (t > BOILS ? Math.min(0.5, c.water) * smooth(BOILS, BOILS + 60, t) : 0);

/**
 * The body of a world as its climate makes it. Untouched, it is exactly the world's own (`bodyOf`); every
 * change is worked out as a departure from that, so nothing jumps when a beam first touches it.
 * @param {Planet} p
 * @param {Climate} c
 * @param {Planet | null} [plants] the world its transplanted plants came from: they keep their own look
 * @param {import("../planet.js").Breach | null} [breach] where it has been broken open: then nothing else of it matters
 * @returns {PlanetParams | null} null for a world without ground
 */
export function terraformedBody(p, c, plants = null, breach = null) {
  const base = bodyOf(p);
  if (!base) return null;
  if (breach) return brokenBody(base, breach);
  const n = nativeClimate(p);
  if (!plants && c.heat === 0 && c.air === n.air && c.water === n.water && c.life === n.life) return base;
  const t0 = p.temperature;
  const t = temperatureOf(p, c);
  // What a green world grown here would look like: its transplants' own colours, or its own kind.
  const living = dressWorld(planetOfKind(plants?.type === "alien" ? "alien" : "earthlike"), plants?.seed ?? p.seed, plants?.type === "alien" ? "alien" : "earthlike");
  const bare = n.life < 0.5;
  const had = smooth(0.05, 0.8, n.life);
  const green = bare ? clamp((smooth(0.05, 0.8, c.life) - had) / (1 - had)) : 0;

  const molten = t > MELTS && p.type === "lava";
  const sky = c.air > SKY_FROM;
  // Seas a world already has at its own heat stay until it is made hotter still.
  const wet = c.water > 0.06 && c.air > 0.1 && t < Math.max(BOILS + 20, base.ocean ? t0 + 15 : 0);
  const own = p.type === "ice" && c.water >= 0.06;
  const ocean = molten || wet || (own && base.ocean);
  // Frozen seas are pale; thawed, they take a living world's blues.
  const frost = smooth(FREEZES + 12, FREEZES - 14, t);
  const ice = planetOfKind("ice").look;
  const seas = molten || (!bare && Math.abs(t - t0) < 1) ? base.look : bare || !base.ocean ? living.look : base.look;

  const height = sky || base.atmosphereHeight > 0 ? base.atmosphereHeight + 260 * (Math.min(1.25, Math.sqrt(c.air)) - Math.min(1.25, Math.sqrt(n.air))) : 0;
  const air = sky ? Math.max(90, height) : 0;
  // Air turns towards the living world's colour as it nears the sort that can be breathed.
  const fresh = clamp(1 - Math.abs(dialAt(t, c.air).r) / 3) * (bare ? 1 : 0);
  const changed = clamp(Math.abs(c.air - n.air) / 0.6 + Math.abs(t - t0) / 90);
  const thin = p.moon || n.air === 0;
  return {
    ...base,
    ocean,
    rivers: ocean && !molten && frost < 0.6 ? 1 : 0,
    seaShift: clamp(base.seaShift + seaFor(c.water) - seaFor(n.water), -0.45, 0.45),
    craters: base.craters * (1 - 0.6 * clamp(c.water + c.life * 0.5)),
    atmosphereHeight: air,
    atmosphereColour: thin ? living.atmosphereColour : mix(base.atmosphereColour, living.atmosphereColour, fresh * changed),
    skyDensity: sky ? Math.max(1 / 900, base.skyDensity + (Math.min(1.5, c.air) - Math.min(1.5, n.air)) / 110) : 0,
    hazeDensity: sky ? Math.max(1 / 12000, base.hazeDensity + (c.air - n.air) / 3200) : 0,
    cloudCover: sky ? clamp(base.cloudCover + cloudFor(c, t) - cloudFor(n, t0), 0, 0.95) : 0,
    cloudColour: mix(base.cloudColour ?? [1, 1, 1], [1, 1, 1], changed),
    warmth: clamp((t - SYSTEM.homeTemperature) / 84, -1, 1),
    wetness: base.wetness + 0.7 * (Math.min(0.6, c.water) - Math.min(0.6, n.water)),
    wind: sky ? Math.max(0.3, base.wind + 0.8 * (Math.min(1, c.air) - Math.min(1, n.air))) : 0,
    look: {
      ...(base.look.vegetation > 0 && !plants ? base.look : { ...living.look, light: base.look.light }),
      vegetation: clamp(base.look.vegetation + c.life - n.life),
      ground: mix(base.look.ground, living.look.ground, green),
      rock: mix(base.look.rock, living.look.rock, green * 0.7),
      ice: ice.ice,
      shallow: molten ? base.look.shallow : mix(seas.shallow, ice.shallow, frost),
      deep: molten ? base.look.deep : mix(seas.deep, ice.deep, frost),
    },
  };
}

/** What is left of a body once it has been broken: cinders without sea, air or life round a molten hole. @param {PlanetParams} base @param {import("../planet.js").Breach} breach @returns {PlanetParams} */
const brokenBody = (base, breach) => ({
  ...base,
  kind: "broken",
  breach,
  ocean: false,
  rivers: 0,
  atmosphereHeight: 0,
  skyDensity: 0,
  hazeDensity: 0,
  cloudCover: 0,
  wind: 0,
  warmth: 1,
  // The hole is deep enough as it is: drawn taller from orbit it would reach the middle of the world.
  zoomRelief: Math.min(base.zoomRelief, 1.6),
  look: { ...base.look, vegetation: 0, ground: [92, 78, 72], rock: [58, 51, 51], ice: [120, 112, 108] },
});

/** What of a body its terrain is built from, each measured in steps too small to be worth building it again for. @param {PlanetParams} b */
const groundOf = (b) => [
  b.seaShift / 0.03, b.warmth / 0.08, b.wetness / 0.08, b.look.vegetation / 0.12, b.craters / 0.25,
  (b.look.ground[0] + b.look.ground[1] + b.look.ground[2]) / 36, b.look.plantHue, (b.ocean ? 9 : 0) + (b.rivers > 0 ? 90 : 0) + (b.atmosphereHeight > 0 ? 900 : 0), b.breach ? 9 : 0,
];

/**
 * Whether a body has moved far enough from the one its ground was built for that the ground should be built
 * again. Measured from what was built, not in fixed bands, so a climate resting near a band's edge does not
 * flip back and forth across it.
 * @param {PlanetParams} built
 * @param {PlanetParams} now
 */
export function groundMoved(built, now) {
  const a = groundOf(built);
  const b = groundOf(now);
  return a.some((v, k) => Math.abs(v - b[k]) > 1);
}

/** Coarse steps of the same, as a key: for pictures from afar, which need only follow roughly. @param {PlanetParams} b */
export const groundKey = (b) => groundOf(b).map((v) => Math.round(v / 1.5)).join("/");

/**
 * Whether a body's plants, evolved for one climate, should give way to others evolved for this one. Between,
 * the same species shift where they stand.
 * @param {PlanetParams} evolvedFor
 * @param {PlanetParams} now
 */
export function plantsOutgrown(evolvedFor, now) {
  return Math.abs(evolvedFor.warmth - now.warmth) > 0.3 || Math.abs(evolvedFor.wetness - now.wetness) > 0.2 || evolvedFor.look.lineages?.join() !== now.look.lineages?.join() || evolvedFor.look.vegetation === 0;
}

/**
 * Let a climate settle for a while: heat put in fades and air returns to what the world would have, as far
 * as life does not hold them; a small world loses its air whatever lives there; boiling seas are lost.
 * @param {Planet} p
 * @param {Climate} c changed in place
 * @param {number} held 0..1 how much of the climate its living things keep steady
 * @param {number} dt seconds
 */
export function settle(p, c, held, dt) {
  const n = nativeClimate(p);
  const loose = (1 - held) * dt * SETTLE;
  c.heat -= c.heat * loose;
  c.air += (n.air - c.air) * loose;
  if (p.radius < HOLDS_AIR && c.air > n.air) c.air = Math.max(n.air, c.air - LEAK * (HOLDS_AIR - p.radius) * dt);
  if (temperatureOf(p, c) > BOILS && c.water > n.water) c.water = Math.max(n.water, c.water - 0.002 * dt);
}
/** Share of a climate's departure lost in a second with nothing living to hold it: half in six minutes. */
const SETTLE = 1 / 520;
/** Air a second a world without weight to hold it loses, per home radius it falls short. */
const LEAK = 0.004;
