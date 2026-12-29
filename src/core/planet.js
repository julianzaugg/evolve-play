// @ts-check
// A planetary body: the parameters that turn a world's fields into a sphere (radius, relief, sea, sky, the
// colours of its ground, plants and water), and the cube-sphere mapping its terrain is built on. Pure data
// and maths, so any planet or moon, Earth-like or not, is one of these and the same renderer draws it. The
// fields themselves come from the world (`createWorld(...).elevation`, `climateInto`).

import { B, createWorld, PLANET_RADIUS } from "./world.js";
import { Rng, hashString128 } from "./rng.js";
import { markReader } from "./ground-marks.js";
import { createNoise3D } from "./noise.js";
import { createWaterReader, emptyWater, REACH, shapeWaters } from "./waters.js";

/** @typedef {[number, number, number]} RGB */

/**
 * How a body's surface is coloured. Nothing assumes blue seas or green plants.
 * @typedef {object} PlanetLook
 * @property {number} vegetation 0 barren .. 1 plants wherever the climate allows
 * @property {number} plantHue degrees the plants' hue turns from Earth's greens (0 Earth, 280 purple)
 * @property {number} light its star's light: -1 a red dwarf's .. 0 our sun's .. 1 a blue giant's. Under a dim
 *   red star leaves are dark, to take in all they can; under a fierce blue one pale and warm, to shed it
 * @property {readonly string[]} [lineages] the ways of being a plant found there, commonest first (see
 *   plant-form.js); home's own if not given
 * @property {number} [accentHue] degrees: the hue of stems and fruit in lineages other than home's
 * @property {number} [vivid] 0 earthy .. 1 bold colours, in lineages other than home's
 * @property {number} [glow] 0..1 how brightly their fruit and tips shine by night
 * @property {RGB} ground sRGB 0..255 bare ground (regolith, soil, sand)
 * @property {RGB} rock sRGB high bare rock
 * @property {RGB} ice sRGB snow and ice
 * @property {RGB} shallow sRGB shallow liquid
 * @property {RGB} deep sRGB deep liquid
 */

/**
 * @typedef {object} PlanetParams
 * @property {string} kind label of the preset it came from
 * @property {number} radius sea-level radius in world units
 * @property {number} relief height in world units of elevation 1 on land, at the ground
 * @property {number} zoomRelief how many times taller relief is drawn from orbit (Spore's toy-globe look)
 * @property {number} landExponent >1 keeps lowlands flat and lets mountains rise steeply
 * @property {number} oceanDepth depth in world units of elevation -1 (basins on a body without seas)
 * @property {boolean} ocean whether the low ground holds liquid
 * @property {number} rivers how much of the rain on its land runs off in rivers and gathers in lakes: 1 at
 *   home, 0 for a frozen world; a body without an ocean has none
 * @property {number} seaShift added to the world's elevation: positive raises the land (fewer, smaller seas)
 * @property {number} landShift the same for the world's own sea level, so that its biomes and pools move with
 *   the coast: how a home world of another kind is wetter or drier (see `homeBody`)
 * @property {number} hills height in world units of the rolling hills laid over land (beaches stay flat)
 * @property {number} hillWavelength their broadest wavelength in world units
 * @property {number} lumps height in world units of the broad, rounded clay lumps on land that read from
 *   orbit (Spore's sculpted look). A stylisation of coarse views only: they fade out as the detail asked
 *   for nears the ground, so the ground a creature walks keeps its gentle slopes.
 * @property {number} lumpWavelength their wavelength in world units
 * @property {number} craters 0 none .. 1 a cratered surface
 * @property {number} atmosphereHeight top of the sky shell above sea level, in world units; 0 for no air
 * @property {RGB} atmosphereColour linear RGB of scattered skylight
 * @property {number} hazeDensity aerial-perspective extinction per world unit of air the view crosses
 * @property {number} skyDensity sky-shell opacity per world unit of air (denser than the haze, so the sky
 *   reads coloured from the ground while terrain stays clear)
 * @property {number} cloudHeight cloud layer above sea level, in world units
 * @property {number} cloudCover 0..1, how much of the moisture field turns to cloud
 * @property {RGB} cloudColour linear RGB the clouds' white is multiplied by: water cloud white, a
 *   hothouse's sulphur deck yellow, a desert's dusty
 * @property {number} axialTilt radians, tilts the sun's path
 * @property {number} warmth added to the world's temperature field (0..1 spans 42 degrees): a world warmer
 *   or colder than home has its climate bands shifted, so a cold world's ice reaches its tropics
 * @property {number} wetness added to the world's moisture field: dry or wet air
 * @property {number} wind how windy it is: 1 at home, 0 without air; bends its plants
 * @property {PlanetLook} look
 * @property {Breach} [breach] where a Planet Buster has torn it open, if one has
 */

/** A bite out of a world: its middle, its radius to the brink and its depth, world units. @typedef {{ dir: number[], radius: number, depth: number }} Breach */

/** @type {Readonly<PlanetParams>} */
export const DEFAULT_PLANET = Object.freeze({
  kind: "earthlike",
  radius: PLANET_RADIUS,
  relief: 110,
  zoomRelief: 3.2,
  landExponent: 1.15,
  oceanDepth: 40,
  ocean: true,
  rivers: 1,
  seaShift: 0,
  landShift: 0,
  hills: 4,
  hillWavelength: 90,
  lumps: 7,
  lumpWavelength: 320,
  craters: 0,
  atmosphereHeight: 260,
  // A little violet, as Spore's skies glow.
  atmosphereColour: /** @type {RGB} */ ([0.4, 0.52, 1.0]),
  hazeDensity: 1 / 3200,
  skyDensity: 1 / 110,
  cloudHeight: 150,
  cloudCover: 0.5,
  cloudColour: /** @type {RGB} */ ([1, 1, 1]),
  axialTilt: 0.41,
  warmth: 0,
  wetness: 0,
  wind: 1,
  look: Object.freeze({
    vegetation: 1,
    plantHue: 0,
    light: 0,
    ground: /** @type {RGB} */ ([196, 176, 130]),
    rock: /** @type {RGB} */ ([126, 118, 108]),
    ice: /** @type {RGB} */ ([236, 241, 246]),
    shallow: /** @type {RGB} */ ([46, 150, 160]),
    deep: /** @type {RGB} */ ([8, 34, 86]),
  }),
});

/**
 * Kinds of body. Each is a full set of overrides; a world's seed (or a Space stage system) picks one and may
 * vary it.
 * @type {Readonly<Record<string, Partial<PlanetParams>>>}
 */
export const PLANET_KINDS = Object.freeze({
  earthlike: {},
  alien: {
    kind: "alien",
    atmosphereColour: [0.85, 0.42, 0.75],
    look: {
      light: 0,
      vegetation: 1,
      plantHue: 265,
      ground: [204, 160, 150],
      rock: [110, 96, 120],
      ice: [232, 236, 250],
      shallow: [70, 190, 140],
      deep: [10, 60, 70],
    },
  },
  arid: {
    kind: "arid",
    wind: 1.35,
    seaShift: 0.22,
    atmosphereColour: [1.0, 0.62, 0.36],
    hazeDensity: 1 / 2200,
    // Dry air: a few dusty wisps.
    cloudCover: 0.1,
    cloudColour: [1.0, 0.9, 0.78],
    look: {
      light: 0,
      vegetation: 0.35,
      plantHue: -55,
      ground: [206, 140, 82],
      rock: [140, 84, 60],
      ice: [240, 230, 220],
      shallow: [120, 160, 120],
      deep: [40, 70, 70],
    },
  },
  // The Space stage's worlds (src/core/space/system.js, WORLD_TYPES): the same fields, other looks.
  lava: {
    kind: "lava",
    wind: 0.7,
    seaShift: 0.05,
    atmosphereColour: [1.0, 0.42, 0.18],
    hazeDensity: 1 / 1800,
    skyDensity: 1 / 150,
    // Too hot for water to condense: no clouds, as its picture from afar has none.
    cloudCover: 0,
    look: {
      light: 0,
      vegetation: 0,
      plantHue: 0,
      ground: [62, 46, 44],
      rock: [36, 30, 32],
      ice: [120, 110, 100],
      shallow: [255, 150, 50],
      deep: [215, 60, 20],
    },
  },
  hot: {
    kind: "hot",
    wind: 0.5,
    ocean: false,
    seaShift: 0.2,
    atmosphereColour: [1.0, 0.8, 0.45],
    hazeDensity: 1 / 1000,
    skyDensity: 1 / 70,
    // A thick deck of sulphuric cloud, yellow as its banded picture from afar.
    cloudCover: 0.92,
    cloudColour: [1.0, 0.8, 0.48],
    look: {
      light: 0,
      vegetation: 0,
      plantHue: 0,
      ground: [200, 162, 104],
      rock: [150, 112, 74],
      ice: [232, 222, 200],
      shallow: [0, 0, 0],
      deep: [0, 0, 0],
    },
  },
  ocean: {
    kind: "ocean",
    wind: 1.2,
    seaShift: -0.32,
    cloudCover: 0.65,
    look: {
      light: 0,
      vegetation: 1,
      plantHue: 0,
      ground: [196, 176, 130],
      rock: [126, 118, 108],
      ice: [236, 241, 246],
      shallow: [40, 165, 195],
      deep: [6, 30, 92],
    },
  },
  cold: {
    kind: "cold",
    wind: 1.3,
    seaShift: 0.04,
    atmosphereColour: [0.5, 0.62, 1.0],
    cloudCover: 0.4,
    look: {
      light: 0,
      vegetation: 0.35,
      plantHue: 25,
      ground: [150, 140, 124],
      rock: [110, 110, 114],
      ice: [236, 242, 250],
      shallow: [70, 120, 140],
      deep: [18, 40, 70],
    },
  },
  ice: {
    kind: "ice",
    wind: 1.3,
    rivers: 0,
    atmosphereColour: [0.6, 0.75, 1.0],
    cloudCover: 0.2,
    hazeDensity: 1 / 4200,
    look: {
      light: 0,
      vegetation: 0,
      plantHue: 0,
      ground: [214, 224, 236],
      rock: [150, 160, 176],
      ice: [246, 248, 252],
      shallow: [205, 228, 242],
      deep: [150, 190, 226],
    },
  },
  moon: {
    kind: "moon",
    wind: 0,
    radius: PLANET_RADIUS * 0.45,
    relief: 70,
    zoomRelief: 1.7,
    ocean: false,
    hills: 2,
    craters: 1,
    atmosphereHeight: 0,
    atmosphereColour: [0, 0, 0],
    hazeDensity: 0,
    skyDensity: 0,
    cloudCover: 0,
    look: {
      light: 0,
      vegetation: 0,
      plantHue: 0,
      ground: [150, 146, 140],
      rock: [104, 100, 98],
      ice: [210, 212, 216],
      shallow: [0, 0, 0],
      deep: [0, 0, 0],
    },
  },
});

/**
 * @param {Partial<PlanetParams>} [overrides]
 * @returns {PlanetParams}
 */
export function planetParams(overrides = {}) {
  return { ...DEFAULT_PLANET, ...overrides, look: { ...DEFAULT_PLANET.look, ...(overrides.look ?? {}) } };
}

/**
 * Params for a kind of body, with overrides on top.
 * @param {string} kind a key of PLANET_KINDS
 * @param {Partial<PlanetParams>} [overrides]
 */
export function planetOfKind(kind, overrides = {}) {
  const base = PLANET_KINDS[kind] ?? {};
  return planetParams({ ...base, ...overrides, look: { ...DEFAULT_PLANET.look, ...(base.look ?? {}), ...(overrides.look ?? {}) } });
}

/**
 * The world of a body: its fields from a seed, with the body's own climate, coasts and rivers. Use this
 * rather than `createWorld` wherever there is a body, so its rivers run to its own seas.
 * @param {string | number} seed
 * @param {PlanetParams} p
 * @param {{ points?: number, grid?: boolean, waterCycle?: import("./world.js").WaterCycle, seaBias?: number }} [options]
 */
export function worldOfBody(seed, p, options = {}) {
  return createWorld(seed, { ...options, warmth: p.warmth, wetness: p.wetness, seaShift: p.seaShift, landShift: p.landShift, ocean: p.ocean, rivers: p.rivers });
}

/**
 * Height above sea level in world units for an elevation in [-1, 1].
 * @param {PlanetParams} p
 * @param {number} e
 */
export function heightOf(p, e) {
  return e >= 0 ? p.relief * Math.pow(e, p.landExponent) : p.oceanDepth * e;
}

/**
 * The elevation that stands at a height: `heightOf` turned round.
 * @param {PlanetParams} p
 * @param {number} h world units above sea level
 */
export function elevationOf(p, h) {
  return h >= 0 ? Math.pow(h / p.relief, 1 / p.landExponent) : h / p.oceanDepth;
}

/** Rivers and lakes shape ground sampled at least this finely, in world units. */
const SHAPED = 14;

/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A 32-bit hash of three integer cell coordinates and a salt.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} salt
 */
function hash3(x, y, z, salt) {
  let h = Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(z | 0, 0xcb1ab31f) ^ salt;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Crater sizes: cell size in world units and the chance a cell holds one. */
const CRATER_SCALES = [
  { cell: 260, chance: 0.55 },
  { cell: 70, chance: 0.5 },
  { cell: 22, chance: 0.45 },
];

/**
 * The planet's solid surface: the world's elevation turned into height, with rolling hills laid over the
 * land at scales the world's continent noise is too smooth to carry, and craters on bodies that have them.
 * Rivers and lakes shape it too: beds under them, banks and valleys beside them (waters.js).
 * Deterministic from the world's seed; the terrain chunks, the camera and creatures walking the sphere all
 * read heights from here.
 * @param {import("./world.js").World} world the body's own world (`worldOfBody`)
 * @param {PlanetParams} p
 * @param {{ waters?: import("./waters.js").WaterShapes }} [options] `waters` already shaped for the same
 *   world and body (a worker's)
 */
export function createSurface(world, p, options = {}) {
  const hillNoise = createNoise3D(new Rng(world.seed).fork("planet-hills"));
  const lumpNoise = createNoise3D(new Rng(world.seed).fork("planet-lumps"));
  const scale = p.radius / p.hillWavelength;
  const lumpScale = p.radius / p.lumpWavelength;

  /**
   * Billowy lumps (folded noise: rounded tops, creased hollows), 0 on average.
   * @param {number} dx
   * @param {number} dy
   * @param {number} dz
   */
  function lumpsAt(dx, dy, dz) {
    let sum = 0;
    let amp = 1;
    let f = lumpScale;
    for (let o = 0; o < 3; o++) {
      const n = lumpNoise(dx * f, dy * f, dz * f);
      // A softened fold, so the creases between lumps are rounded rather than knife-edged.
      sum += amp * (1 - 2 * Math.sqrt(n * n + 0.01) - 0.2);
      amp *= 0.45;
      f *= 2.1;
    }
    return sum;
  }
  const salt = hashString128(`${world.seed}/craters`)[0] | 0;

  /**
   * Height of every crater near a point: a bowl with a raised rim.
   * @param {number} px point on the sphere, world units
   * @param {number} py
   * @param {number} pz
   * @param {number} detail
   */
  function craters(px, py, pz, detail) {
    let sum = 0;
    for (let s = 0; s < CRATER_SCALES.length; s++) {
      const { cell, chance } = CRATER_SCALES[s];
      // A crater narrower than a few samples would alias into spikes.
      if (cell < detail * 12) break;
      const cx = Math.floor(px / cell);
      const cy = Math.floor(py / cell);
      const cz = Math.floor(pz / cell);
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (let k = -1; k <= 1; k++) {
            const h = hash3(cx + i, cy + j, cz + k, salt + s * 7919);
            if ((h & 0xffff) / 65536 > chance) continue;
            const r1 = ((h >>> 16) & 0xff) / 256;
            const r2 = ((h >>> 24) & 0xff) / 256;
            const h2 = hash3(cx + i, cy + j, cz + k, salt ^ 0x5bd1e995);
            // A centre inside the cell. Only cells the surface passes through hold craters: projecting a far
            // cell's centre onto the sphere would let it pop in and out as the neighbourhood shifts.
            let ox = (cx + i + r1) * cell;
            let oy = (cy + j + r2) * cell;
            let oz = (cz + k + (h2 & 0xff) / 256) * cell;
            const len = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
            if (Math.abs(len - p.radius) > cell * 0.5) continue;
            ox = (ox / len) * p.radius;
            oy = (oy / len) * p.radius;
            oz = (oz / len) * p.radius;
            const radius = cell * (0.18 + 0.32 * (((h2 >>> 8) & 0xff) / 256));
            const dx = px - ox;
            const dy = py - oy;
            const dz = pz - oz;
            const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / radius;
            if (t > 1.8) continue;
            const depth = radius * 0.12;
            // Bowl inside, a rounded rim at the edge, fading ejecta beyond.
            const bowl = t < 1 ? (t * t - 1) * depth : 0;
            const rim = Math.exp(-(((t - 1) / 0.3) ** 2)) * depth * 0.3;
            sum += bowl + rim;
          }
        }
      }
    }
    return sum;
  }

  /**
   * Height of the ground before any river or lake shapes it.
   * @param {number} dx
   * @param {number} dy
   * @param {number} dz
   * @param {number} e
   * @param {number} detail
   */
  function bareHeight(dx, dy, dz, e, detail) {
    let h = heightOf(p, e);
    if (p.craters > 0) h += p.craters * craters(dx * p.radius, dy * p.radius, dz * p.radius, detail);
    // Broad lumps over the land, rising with the ground: the sculpted look from orbit.
    if (p.lumps > 0 && detail > 1) {
      const lumpLand = (p.ocean ? smoothstep(0.015, 0.12, e) : 1) * smoothstep(1, 10, detail);
      if (lumpLand > 0) h += lumpLand * p.lumps * (0.6 + Math.max(0, e) * 1.6) * lumpsAt(dx, dy, dz);
    }
    // Hills on land; a body without seas has land everywhere. Beaches stay flat.
    // Hills are ground-scale detail: a coarse view (from orbit) leaves them out, so the big shapes read.
    const land = (p.ocean ? smoothstep(0.01, 0.1, e) : 1) * (1 - smoothstep(3, 12, detail));
    if (land <= 0) return h;
    const octaves = Math.max(1, Math.min(5, Math.ceil(Math.log2(p.hillWavelength / (2 * detail)))));
    let sum = 0;
    let amp = 1;
    let freq = 1;
    for (let o = 0; o < octaves; o++) {
      sum += amp * hillNoise(dx * scale * freq, dy * scale * freq, dz * scale * freq);
      amp *= 0.4;
      freq *= 2.03;
    }
    // Higher ground is a little rougher; kept gentle so most ground stays walkable (slopes under about
    // 20 degrees across a creature's length).
    return h + land * p.hills * (1 + Math.max(0, e) * 1.2) * sum;
  }

  const wet = p.ocean && p.rivers > 0;
  /** @type {ReturnType<typeof createWaterReader> | null} shaped when first needed */
  let reader = options.waters ? createWaterReader(options.waters, world.seed, p.radius) : null;
  function waters() {
    if (reader) return reader;
    const { dir, base } = world.lattice;
    const shapes = shapeWaters(
      world.seed,
      p,
      world.waterCycle.drainage,
      dir,
      (x, y, z) => bareHeight(x, y, z, world.elevation(x, y, z, 9) + p.seaShift, 1.5),
      (e) => heightOf(p, e),
      (i) => base[i] + p.seaShift < 0,
    );
    reader = createWaterReader(shapes, world.seed, p.radius);
    return reader;
  }
  /** The water near the last place asked about. */
  const near = emptyWater();

  /** What has been done to the ground since the seed made it. @type {readonly import("./ground-marks.js").Mark[]} */
  let marks = [];
  let marked = markReader(marks, p.radius, lumpNoise);
  /**
   * Elevation as the seed gives it, on the body's own sea level.
   * @param {number} dx @param {number} dy @param {number} dz @param {number} octaves
   */
  const native = (dx, dy, dz, octaves) => world.elevation(dx, dy, dz, octaves) + p.seaShift;
  /** An elevation with the marks laid over it. @param {number} dx @param {number} dy @param {number} dz @param {number} e */
  function overlaid(dx, dy, dz, e) {
    const h = heightOf(p, e);
    const now = marked.height(dx, dy, dz, h);
    if (now === h) return e;
    // Never past what the body's own ground can reach, which the views count on.
    return elevationOf(p, Math.max(Math.min(h, p.oceanDepth * -0.97), Math.min(Math.max(h, p.relief * 0.97), now)));
  }
  /**
   * How far the ground has been made over at a place, 0 as it was .. 1 so far that no river runs there now.
   * @param {number} dx @param {number} dy @param {number} dz
   */
  function madeOver(dx, dy, dz) {
    if (!marks.length) return 0;
    const h = heightOf(p, native(dx, dy, dz, 7));
    return smoothstep(0.6, 3, Math.abs(marked.height(dx, dy, dz, h) - h));
  }

  /**
   * How far the ground is down in the breach of a broken world: walls that fell away in shelves, a rough floor.
   * @param {number} dx @param {number} dy @param {number} dz
   */
  function breached(dx, dy, dz) {
    const { dir, radius, depth } = /** @type {Breach} */ (p.breach);
    const off = (Math.hypot(dx - dir[0], dy - dir[1], dz - dir[2]) * p.radius) / radius;
    if (off > 1.6) return 0;
    const rough = lumpNoise(dx * 5, dy * 5, dz * 5) * 0.6 + lumpNoise(dx * 13, dy * 13, dz * 13) * 0.3 + lumpNoise(dx * 31, dy * 31, dz * 31) * 0.14;
    const t = off * (1 + 0.16 * rough);
    const down = (1 - smoothstep(0.5, 1, t)) * 4;
    const step = Math.min(3, Math.floor(down));
    const shelf = 0.35 * (down / 4) + 0.65 * ((step + smoothstep(0.25, 0.8, down - step)) / 4);
    const brink = 0.07 * Math.exp(-(((t - 1.02) / 0.13) ** 2));
    return depth * (shelf - brink - 0.05 * shelf * lumpNoise(dx * 24, dy * 24, dz * 24));
  }

  return {
    world,
    params: p,
    /** The marks laid over the ground. The list is kept, not copied: what is added to it later counts at once. */
    get marks() {
      return marks;
    },
    set marks(list) {
      marks = list;
      marked = markReader(marks, p.radius, lumpNoise);
    },
    /** How scorched the ground is, 0..1: wholly, down in the breach of a broken world. @param {number} dx @param {number} dy @param {number} dz */
    burnAt: (dx, dy, dz) => (p.breach && breached(dx, dy, dz) > p.breach.depth * 0.1 ? 1 : marks.length ? marked.burn(dx, dy, dz) : 0),
    /**
     * The body's rivers and lakes as plain data, or null on a body without any.
     * @returns {import("./waters.js").WaterShapes | null}
     */
    get waters() {
      return wet ? waters().shapes : null;
    },
    /**
     * The nearest river or lake to a unit direction (not the sea). `edge` is the distance to its edge,
     * negative over the water, and `REACH` or more when there is none near.
     * @param {number} dx
     * @param {number} dy
     * @param {number} dz
     * @param {import("./waters.js").WaterNear} [out]
     */
    waterNear(dx, dy, dz, out = emptyWater()) {
      if (!wet) {
        out.edge = REACH;
        return out;
      }
      waters().near(out, dx, dy, dz);
      if (out.edge < REACH) out.edge += (REACH - out.edge) * madeOver(dx, dy, dz);
      return out;
    },
    /**
     * The body's elevation for a unit direction: the world's, shifted by the body's sea level.
     * @param {number} dx
     * @param {number} dy
     * @param {number} dz
     * @param {number} [octaves]
     */
    elevation(dx, dy, dz, octaves = 8) {
      const e = native(dx, dy, dz, octaves);
      return marks.length ? overlaid(dx, dy, dz, e) : e;
    },
    /**
     * Climate and biome at a place, as the world gives them, with its rivers and lakes named.
     * @param {import("./world.js").Sample} out
     * @param {number} dx
     * @param {number} dy
     * @param {number} dz
     * @param {number} e the body's elevation there (`elevation`)
     * @param {number} [edge] distance to the nearest river's or lake's edge there, if already known
     */
    climateInto(out, dx, dy, dz, e, edge) {
      world.climateInto(out, dx, dy, dz, e);
      if (e < 0 || !wet) return out;
      if (edge === undefined) this.waterNear(dx, dy, dz, near);
      if ((edge ?? near.edge) < 0) out.biome = near.lake ? B.lake : B.river;
      return out;
    },
    /**
     * Height above sea level of the ground (the bed under water) for a unit direction.
     * @param {number} dx
     * @param {number} dy
     * @param {number} dz
     * @param {number} e the body's elevation there (`elevation`)
     * @param {number} [detail] world units of the finest feature worth adding
     * @param {import("./waters.js").WaterNear} [water] filled with the river or lake near there
     */
    height(dx, dy, dz, e, detail = 1, water = near) {
      const h = bareHeight(dx, dy, dz, e, detail) - (p.breach ? breached(dx, dy, dz) : 0);
      // Seen from too far to draw a channel, the ground is left whole and the water is painted on it.
      if (!wet || detail > SHAPED) {
        water.edge = REACH;
        return h;
      }
      waters().near(water, dx, dy, dz);
      if (water.edge >= REACH) return h;
      // Banks fade out over the shore, so a river's mouth is open to the sea.
      const held = water.least - 9 * (1 - smoothstep(0, 0.02, e));
      // A channel finer than the samples would be a row of pits: keep its valley and leave out its bed.
      const most = water.edge < 0 && !water.lake && water.half < detail ? Math.max(water.most, water.level - 0.2) : water.most;
      const shaped = Math.min(most, Math.max(held, h));
      const over = madeOver(dx, dy, dz);
      if (!over) return shaped;
      water.edge += (REACH - water.edge) * over;
      return shaped + (h - shaped) * over;
    },
    /**
     * The radius a walker stands at: the ground, or the liquid's surface where that is higher.
     * @param {number} dx
     * @param {number} dy
     * @param {number} dz
     * @param {number} [detail]
     */
    standRadius(dx, dy, dz, detail = 0.5) {
      const h = this.height(dx, dy, dz, this.elevation(dx, dy, dz, 10), detail);
      if (!p.ocean) return p.radius + h;
      return p.radius + Math.max(0, h, near.edge < 0 ? near.level : 0);
    },
  };
}

/** @typedef {ReturnType<typeof createSurface>} Surface */

/**
 * Highest radius any terrain can reach, with relief drawn `scale` times taller.
 * @param {PlanetParams} p
 * @param {number} [scale]
 */
export const maxRadius = (p, scale = 1) => p.radius + (p.relief + p.hills * 10 + p.lumps * 4 + p.craters * 15) * scale;
/** Lowest radius any terrain can reach. @param {PlanetParams} p */
export const minRadius = (p) => p.radius - p.oceanDepth - p.craters * 40;

/**
 * Cube faces: normal N and tangents U, V with U x V = N, so a grid laid out along +U, +V winds
 * counter-clockwise seen from outside. Stored as [Nx, Ny, Nz, Ux, Uy, Uz, Vx, Vy, Vz].
 * @type {readonly (readonly number[])[]}
 */
export const FACES = Object.freeze([
  [1, 0, 0, 0, 0, -1, 0, 1, 0],
  [-1, 0, 0, 0, 0, 1, 0, 1, 0],
  [0, 1, 0, 1, 0, 0, 0, 0, -1],
  [0, -1, 0, 1, 0, 0, 0, 0, 1],
  [0, 0, 1, 1, 0, 0, 0, 1, 0],
  [0, 0, -1, -1, 0, 0, 0, 1, 0],
]);

/** Number of cube faces. */
export const FACE_COUNT = 6;

/**
 * Unit direction for a point on a cube face. Uses the "spherified cube" mapping, which spreads quads far
 * more evenly than normalising the cube point and is continuous across face edges.
 * @param {number} face 0..5
 * @param {number} u -1..1 along the face's U tangent
 * @param {number} v -1..1 along the face's V tangent
 * @param {number[] | Float64Array} out
 * @param {number} [o] offset into out
 */
export function cubeToSphere(face, u, v, out, o = 0) {
  const F = FACES[face];
  const x = F[0] + u * F[3] + v * F[6];
  const y = F[1] + u * F[4] + v * F[7];
  const z = F[2] + u * F[5] + v * F[8];
  const x2 = x * x;
  const y2 = y * y;
  const z2 = z * z;
  out[o] = x * Math.sqrt(Math.max(0, 1 - y2 / 2 - z2 / 2 + (y2 * z2) / 3));
  out[o + 1] = y * Math.sqrt(Math.max(0, 1 - z2 / 2 - x2 / 2 + (z2 * x2) / 3));
  out[o + 2] = z * Math.sqrt(Math.max(0, 1 - x2 / 2 - y2 / 2 + (x2 * y2) / 3));
  return out;
}

/**
 * Arc length in world units of one quadtree node's edge at a level (level 0 is a whole cube face).
 * @param {PlanetParams} p
 * @param {number} level
 */
export function nodeArc(p, level) {
  return ((Math.PI / 2) * p.radius) / 2 ** level;
}

/**
 * Where a quadtree node sits on its face: its u, v range.
 * @param {number} level
 * @param {number} i column 0..2^level-1
 * @param {number} j row 0..2^level-1
 */
export function nodeRange(level, i, j) {
  const size = 2 / 2 ** level;
  return { u0: -1 + i * size, v0: -1 + j * size, size };
}
