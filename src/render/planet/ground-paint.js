// @ts-check
// What makes one world's ground unlike another's, past its base colours: what it is textured with (ripples,
// cracks, craters, ice veins), its broad markings seen from high up (mineral provinces, a moon's dark plains
// and bright ray craters, salt pans), and what each spot of ground is made of. All of it follows from the
// body's kind, how warm its place round its star leaves it, and its own seed. Pure, so chunk workers and
// tests run it.

import { createNoise3D } from "../../core/noise.js";
import { Rng } from "../../core/rng.js";
import { B } from "../../core/world.js";

/** @typedef {import("../../core/planet.js").PlanetParams} PlanetParams */
/** @typedef {import("../../core/world.js").Sample} Sample */
/** @typedef {[number, number, number]} Tint multipliers of a colour, or a colour */

/**
 * How much of each texture a kind of ground carries, 0..1.
 * @typedef {object} Textures
 * @property {number} cracks polygonal cracks in dry ground
 * @property {number} ripples wind ripples and small dunes in sand and snow
 * @property {number} pebbles loose stones
 * @property {number} strata bands of rock showing in slopes and high ground
 * @property {number} craters small craters
 * @property {number} veins long fractures running over the whole world
 * @property {number} plates a cooled crust in slabs, glowing where it is hot
 * @property {number} flecks flowers, or lichen
 */

/** @type {Readonly<Record<string, Textures>>} */
const TEXTURES = Object.freeze({
  earthlike: { cracks: 0.6, ripples: 0.9, pebbles: 0.6, strata: 0.55, craters: 0, veins: 0, plates: 0, flecks: 1 },
  alien: { cracks: 0.6, ripples: 0.9, pebbles: 0.6, strata: 0.7, craters: 0, veins: 0, plates: 0, flecks: 1 },
  ocean: { cracks: 0.4, ripples: 1, pebbles: 0.6, strata: 0.55, craters: 0, veins: 0, plates: 0, flecks: 0.8 },
  arid: { cracks: 1, ripples: 1, pebbles: 0.8, strata: 1, craters: 0, veins: 0, plates: 0, flecks: 0.25 },
  hot: { cracks: 1, ripples: 0.45, pebbles: 0.45, strata: 0.85, craters: 0, veins: 0.45, plates: 0, flecks: 0 },
  lava: { cracks: 0.4, ripples: 0.15, pebbles: 0.8, strata: 0.5, craters: 0, veins: 0.8, plates: 1, flecks: 0 },
  cold: { cracks: 0.7, ripples: 0.4, pebbles: 1, strata: 0.7, craters: 0, veins: 0, plates: 0, flecks: 0.8 },
  ice: { cracks: 0.45, ripples: 0.75, pebbles: 0.35, strata: 0.45, craters: 0, veins: 1, plates: 0, flecks: 0 },
  moon: { cracks: 0.25, ripples: 0, pebbles: 0.9, strata: 0.3, craters: 1, veins: 0, plates: 0, flecks: 0 },
  broken: { cracks: 1, ripples: 0, pebbles: 0.9, strata: 0.6, craters: 0.4, veins: 0.6, plates: 0.6, flecks: 0 },
});

/**
 * The two shades a kind of ground is patched with, as multipliers of its own colour. A world takes one pair
 * of its kind's.
 * @type {Readonly<Record<string, readonly (readonly [Tint, Tint])[]>>}
 */
const TINTS = Object.freeze({
  earthlike: [[[1.14, 0.98, 0.8], [0.84, 0.93, 1.02]]],
  alien: [[[1.2, 0.9, 1.05], [0.78, 0.98, 1.1]], [[1.16, 1.02, 0.75], [0.85, 0.85, 1.15]]],
  ocean: [[[1.12, 1, 0.82], [0.86, 0.96, 1.04]]],
  arid: [[[1.16, 0.84, 0.7], [0.72, 0.62, 0.66]], [[1.1, 1.04, 0.8], [0.82, 0.6, 0.55]], [[0.95, 0.72, 0.68], [1.14, 1.08, 0.96]]],
  hot: [[[1.12, 1.08, 0.55], [0.66, 0.46, 0.42]], [[1.1, 0.78, 0.55], [0.6, 0.56, 0.62]]],
  lava: [[[1.7, 0.86, 0.66], [1.35, 1.3, 1.3]], [[1.6, 1.15, 0.6], [0.7, 0.72, 0.95]]],
  cold: [[[1.1, 1.08, 0.74], [0.8, 0.86, 1.02]], [[1.18, 0.9, 0.76], [0.84, 1, 0.92]]],
  ice: [[[0.8, 0.92, 1.06], [0.96, 0.9, 0.82]], [[0.78, 0.98, 1.02], [0.9, 0.86, 1.02]]],
  // Moons and bare rocks: each its own minerals, faint ones.
  moon: [
    [[1.08, 1, 0.91], [0.89, 0.93, 1.03]],
    [[1.17, 1.02, 0.86], [0.88, 0.84, 0.83]],
    [[1.16, 0.92, 0.82], [0.95, 0.94, 0.99]],
    [[0.89, 0.95, 1.1], [1.07, 1.02, 0.96]],
    [[1.02, 1.07, 0.9], [0.87, 0.85, 0.92]],
  ],
  broken: [[[1.2, 0.85, 0.75], [0.8, 0.8, 0.85]]],
});

/**
 * @typedef {object} Ray a young crater: bright ejecta round it and rays thrown far
 * @property {[number, number, number]} dir its middle
 * @property {[number, number, number]} east a level direction there
 * @property {[number, number, number]} north the other
 * @property {number} radius world units
 * @property {number} phase turns its rays
 */

/**
 * @typedef {Textures & {
 *   kind: string,
 *   tintA: Tint,
 *   tintB: Tint,
 *   fleck: Tint,
 *   vein: Tint,
 *   wind: [number, number, number],
 *   molten: boolean,
 *   frozen: boolean,
 *   arcs: boolean,
 *   maria: number,
 *   rays: Ray[],
 * }} GroundStyle
 */

/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** @param {Rng} rng @returns {[number, number, number]} */
function randomDir(rng) {
  const y = rng.range(-1, 1);
  const a = rng.range(0, Math.PI * 2);
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}

/** What a world's own seed settles, whatever its climate does later. */
const own = new Map();

/** @param {string} seed @param {string} kind */
function ownOf(seed, kind) {
  const key = `${seed}|${kind}`;
  let made = own.get(key);
  if (made) return made;
  const rng = new Rng(seed).fork("ground-style");
  const pairs = TINTS[kind] ?? TINTS.earthlike;
  const [tintA, tintB] = pairs[rng.int(0, pairs.length)];
  const flecks = /** @type {Tint[]} */ ([[236, 232, 214], [240, 205, 70], [214, 96, 110], [160, 130, 224], [244, 150, 60], [120, 190, 232]]);
  const fleck = kind === "earthlike" || kind === "ocean" || kind === "alien" ? flecks[rng.int(0, flecks.length)] : kind === "cold" ? /** @type {Tint} */ ([190, 186, 92]) : /** @type {Tint} */ ([204, 150, 84]);
  const wind = randomDir(rng);
  const maria = rng.range(0.55, 1);
  /** @type {{ dir: [number, number, number], east: [number, number, number], north: [number, number, number], size: number, phase: number }[]} */
  const rays = [];
  if (kind === "moon") {
    const n = 4 + rng.int(0, 4);
    for (let k = 0; k < n; k++) {
      const dir = randomDir(rng);
      const l = Math.hypot(dir[2], dir[0]) || 1;
      const east = /** @type {[number, number, number]} */ ([-dir[2] / l, 0, dir[0] / l]);
      const north = /** @type {[number, number, number]} */ ([dir[1] * east[2] - dir[2] * east[1], dir[2] * east[0] - dir[0] * east[2], dir[0] * east[1] - dir[1] * east[0]]);
      rays.push({ dir, east, north, size: rng.range(0.012, 0.038), phase: rng.range(0, 100) });
    }
  }
  made = { tintA, tintB, fleck, wind, maria, rays };
  if (own.size > 64) own.clear();
  own.set(key, made);
  return made;
}

/**
 * The ground of a body.
 * @param {string} seed the body's own
 * @param {PlanetParams} p
 * @returns {GroundStyle}
 */
export function groundStyle(seed, p) {
  const kind = TEXTURES[p.kind] ? p.kind : "earthlike";
  const o = ownOf(seed, kind);
  const look = p.look;
  const molten = p.ocean && look.shallow[0] > 200 && look.shallow[2] < 100;
  const frozen = p.ocean && kind === "ice" && look.shallow[0] > 150 && look.shallow[2] > 200;
  const textures = { ...TEXTURES[kind] };
  // Far from its star a bare body is as much ice as rock, and cracks like it; close in it is baked and split.
  if (kind === "moon") {
    textures.veins = smoothstep(-0.55, -0.95, p.warmth);
    textures.cracks += 0.6 * smoothstep(0.3, 0.9, p.warmth);
  }
  if (textures.plates > 0 && kind === "lava" && !molten) textures.plates = 0.35;
  const vein = /** @type {Tint} */ (
    kind === "lava" || kind === "broken" ? [255, 84, 16] : kind === "hot" ? [92, 50, 32] : kind === "moon" ? [132, 82, 58] : [86, 150, 204]
  );
  return {
    kind,
    ...textures,
    tintA: o.tintA,
    tintB: o.tintB,
    fleck: o.fleck,
    vein,
    wind: o.wind,
    molten,
    frozen,
    // Ice splits along long arcs; cooling rock in a net.
    arcs: kind === "ice" || kind === "moon",
    maria: kind === "moon" ? o.maria : 0,
    rays: o.rays.map((/** @type {any} */ r) => ({ dir: r.dir, east: r.east, north: r.north, radius: r.size * p.radius, phase: r.phase })),
  };
}

/**
 * What a spot of ground is made of, 0..1 each, in the order the shader takes them: plants, loose sand, snow
 * or ice, bare rock; then dry enough to crack, fallen leaves (set by the caller), wet shore, hot.
 * @typedef {number[]} Material
 */

/**
 * @param {string} seed the body's own
 * @param {PlanetParams} p
 */
export function createGroundPaint(seed, p) {
  const style = groundStyle(seed, p);
  const noise = createNoise3D(new Rng(seed).fork("ground-paint"));
  const R = p.radius;
  const living = p.look.vegetation > 0;
  // Bare rock in airless light shows any hue strongly, so a moon's minerals are kept faint.
  const mineral = style.kind === "moon" ? 0.55 : 0.85;

  /**
   * Noise over the sphere of a wavelength in world units, faded out where samples `spacing` apart could not
   * carry it, so coarse views average it away instead of speckling.
   * @param {number[] | Float64Array} d
   * @param {number} wavelength
   * @param {number} spacing
   * @param {number} shift which of the unrelated fields
   */
  function field(d, wavelength, spacing, shift) {
    const seen = smoothstep(2, 4, wavelength / Math.max(1e-3, spacing));
    if (seen <= 0) return 0;
    const f = R / wavelength;
    const x = d[0] * f + shift * 17.31;
    const y = d[1] * f - shift * 9.73;
    const z = d[2] * f + shift * 5.19;
    return (noise(x, y, z) + 0.5 * noise(x * 2.13 + 4.1, y * 2.13, z * 2.13)) * 0.8 * seen;
  }

  /** @param {number[]} c @param {Tint} tint @param {number} t */
  const tinted = (c, tint, t) => {
    if (t <= 0) return;
    for (let k = 0; k < 3; k++) c[k] *= 1 + (tint[k] - 1) * t;
  };
  /** @param {number[]} c @param {number[]} to @param {number} t */
  const towards = (c, to, t) => {
    if (t <= 0) return;
    for (let k = 0; k < 3; k++) c[k] += (to[k] - c[k]) * t;
  };

  return {
    style,
    /**
     * The broad markings, over a ground colour, in place.
     * @param {number[]} c sRGB 0..255
     * @param {number[] | Float64Array} d unit direction
     * @param {Sample} s climate there
     * @param {number} e the body's elevation there
     * @param {number} spacing world units between samples
     * @param {Material} m filled with what the spot is made of
     */
    paint(c, d, s, e, spacing, m) {
      const under = p.ocean && e < 0;
      const icy = s.biome === B.ice || s.biome === B.snow || s.biome === B.seaIce;
      // By the climate itself, not the biome's name, which steps from one value to the next.
      const green = living && !under && !icy ? p.look.vegetation * smoothstep(0.08, 0.5, s.moisture) * smoothstep(0.08, 0.3, s.temperature) * (1 - smoothstep(0.4, 0.55, e)) : 0;
      // Dune seas and beaches; on worlds without plants, wherever the lowland gathers what the wind carries.
      const beach = p.ocean ? (1 - smoothstep(0.004, 0.035, Math.abs(e))) * (under ? 1 : smoothstep(0.2, 0.6, s.shore)) : 0;
      const desert = living ? smoothstep(0.42, 0.55, s.temperature) * (1 - smoothstep(0.2, 0.36, s.moisture)) : 0;
      const drift = style.kind === "moon" || style.kind === "broken" ? 0 : (1 - smoothstep(0.1, 0.3, e)) * smoothstep(-0.25, 0.25, field(d, 260, spacing, 4)) * style.ripples * (living ? 0.3 : 1);
      let sand = Math.max(beach, desert, drift, under ? 1 - smoothstep(0.05, 0.25, -e) : 0);
      let ice = icy || style.kind === "ice" ? 1 : 0;
      ice = Math.max(ice, smoothstep(0.55, 0.7, e) * (1 - smoothstep(0.2, 0.5, s.temperature)));
      let rock = under ? 0 : smoothstep(0.3, 0.55, e);
      let dry = under ? 0 : (1 - smoothstep(0.2, 0.5, s.moisture)) * (living ? 1 - green * 0.8 : 1) * (1 - ice);
      let hot = 0;

      const broad = field(d, 640, spacing, 1);
      const mid = field(d, 230, spacing, 2);
      const patch = field(d, 80, spacing, 3);
      const bare = 1 - green * 0.75;
      tinted(c, style.tintA, smoothstep(0.02, 0.42, broad + patch * 0.3) * mineral * bare);
      tinted(c, style.tintB, smoothstep(0.06, 0.45, mid - broad * 0.3 + patch * 0.35) * mineral * bare);
      if (green > 0) {
        // A mosaic of lusher and drier country.
        tinted(c, [1.12, 1.02, 0.82], smoothstep(0.05, 0.4, patch - mid * 0.4) * green * 0.7);
        tinted(c, [0.74, 0.9, 0.84], smoothstep(0.05, 0.4, -patch + broad * 0.3) * green * 0.7);
      }
      if (under && living) tinted(c, [0.62, 0.8, 0.66], smoothstep(0.1, 0.4, field(d, 45, spacing, 5)) * smoothstep(0.01, 0.05, -e));

      if (style.kind === "arid" || style.kind === "hot") {
        // Salt and soda pans in the lowest ground.
        const pan = (1 - smoothstep(0.02, 0.1, e)) * smoothstep(0.18, 0.34, field(d, 190, spacing, 6)) * (under ? 0 : 1);
        if (pan > 0) {
          towards(c, style.kind === "hot" ? [222, 202, 128] : [228, 214, 190], pan * 0.85);
          dry = Math.max(dry, pan);
          sand *= 1 - pan;
        }
        // Dark flows of old rock.
        tinted(c, [0.6, 0.52, 0.55], smoothstep(0.24, 0.4, field(d, 340, spacing, 7)) * (under ? 0 : 0.85));
      }
      if (style.kind === "ice") {
        // Old dirty ice and clear blue ice among the fresh snow.
        tinted(c, [0.8, 0.9, 0.99], smoothstep(0.08, 0.36, field(d, 180, spacing, 8)) * 0.7);
        tinted(c, [0.87, 0.82, 0.76], smoothstep(0.14, 0.42, field(d, 120, spacing, 9)) * 0.75);
      }
      if (style.kind === "cold" && !under) {
        // Lingering snow in drifts, the more the colder.
        const lie = smoothstep(0.2, 0.34, patch + field(d, 34, spacing, 10) * 0.6 - s.temperature * 0.5 + 0.12);
        towards(c, p.look.ice, lie * 0.85);
        ice = Math.max(ice, lie);
      }
      if (style.kind === "lava") {
        hot = under ? 0 : Math.max(1 - smoothstep(0, 0.14, e), smoothstep(0.22, 0.45, field(d, 300, spacing, 11)));
        if (!style.molten) hot = 0;
        // Fresh black flows and pale ash falls.
        tinted(c, [0.6, 0.6, 0.64], smoothstep(0.05, 0.3, field(d, 130, spacing, 12)));
        towards(c, [128, 112, 104], smoothstep(0.2, 0.45, field(d, 420, spacing, 13)) * 0.7);
      }
      if (style.kind === "moon") {
        // The maria: old seas of dark basalt filling the low ground.
        const sea = smoothstep(0.0, 0.14, field(d, R * 0.9, spacing, 14) - e * 0.5 + patch * 0.08) * style.maria;
        tinted(c, [0.56, 0.56, 0.62], sea);
        rock *= 0.8;
        sand = 0;
        // Brighter uplands, mottled.
        tinted(c, [1.16, 1.15, 1.12], (1 - sea) * smoothstep(-0.05, 0.3, mid + patch * 0.5));
        for (const ray of style.rays) {
          const off = (Math.hypot(d[0] - ray.dir[0], d[1] - ray.dir[1], d[2] - ray.dir[2]) * R) / ray.radius;
          if (off > 9) continue;
          const x = d[0] * ray.east[0] + d[1] * ray.east[1] + d[2] * ray.east[2];
          const y = d[0] * ray.north[0] + d[1] * ray.north[1] + d[2] * ray.north[2];
          const a = Math.atan2(y, x);
          // Streaks by bearing alone, a few long and many faint.
          const streak = smoothstep(0.0, 0.5, noise(Math.cos(a) * 5 + ray.phase, Math.sin(a) * 5, off * 0.12));
          const spread = streak * (1 - smoothstep(3, 9, off)) * smoothstep(0.9, 1.6, off) * smoothstep(1.5, 3.5, ray.radius / Math.max(1e-3, spacing) + off * 0.3);
          const blanket = (1 - smoothstep(1.1, 2.4, off + patch * 0.7)) * smoothstep(0.75, 1.05, off);
          towards(c, [236, 232, 224], Math.min(0.75, spread * 0.6 + blanket * 0.65));
          tinted(c, [0.7, 0.7, 0.74], 1 - smoothstep(0.5, 0.95, off));
        }
        // The coldest ground of a far moon is frosted.
        const frost = smoothstep(0.34, 0.1, s.temperature + patch * 0.12) * smoothstep(-0.4, -0.8, p.warmth);
        towards(c, p.look.ice, frost * 0.7);
        ice = frost;
      }

      m[0] = green * (1 - sand * 0.85) * (1 - ice);
      m[1] = sand * (1 - ice * 0.5) * (1 - rock);
      m[2] = ice;
      m[3] = rock;
      m[4] = dry;
      m[5] = 0;
      // Darkened where the sea or a river laps (the caller adds the rivers).
      m[6] = p.ocean && !under && !style.frozen ? 1 - smoothstep(0.002, 0.009, e) : 0;
      m[7] = hot;
      return c;
    },
  };
}

/** @typedef {ReturnType<typeof createGroundPaint>} GroundPaint */

const paints = new WeakMap();

/**
 * The paint of a body's ground, made once per surface.
 * @param {import("../../core/planet.js").Surface} surface
 * @returns {GroundPaint}
 */
export function paintFor(surface) {
  let made = paints.get(surface);
  if (!made) paints.set(surface, (made = createGroundPaint(surface.world.seed, surface.params)));
  return made;
}
