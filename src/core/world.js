// @ts-check
// The procedural planet, a sphere: continuous fields (elevation, temperature, moisture, nutrients) and
// Whittaker biomes for any direction from its centre. Every field is a continuous function of direction,
// so any zoom can be drawn with as much detail as it needs; a coarse grid of evenly spread points caches
// them for whole-planet queries (where life can begin). The sphere is the one world: every stage is a
// view of it (see docs/design/world.md).

import { Rng } from "./rng.js";
import { createNoise3D, fbm3 } from "./noise.js";
import { rainShadow } from "./climate.js";
import { drain } from "./hydrology.js";
import { fieldsFromLattice, latticeNeighbours, MAX_NEIGHBOURS, readField } from "./lattice.js";

/**
 * Radius of the planet's sea level in world units. Creatures are roughly 10 to 60 units long.
 * (Its equator is the 16,384 units round of the cylinder map this world replaced.)
 */
export const PLANET_RADIUS = 16384 / (2 * Math.PI);
/**
 * Offset of the noise's y axis. Fixed so a seed's geography never moves (it is the cylinder map's half
 * height, from when the sphere was sampled to share that map's equator).
 */
const NOISE_Y = 4096;

/** Wavelength of continents in world units. */
const CONTINENT_SCALE = 5200;
/** Points of the lattice that wind and water move over (about 50 units apart), the same for every world. */
const WATER_POINTS = 32768;
/** Elevation octaves they are worked out from: the detail the lattice can resolve. */
const WATER_OCTAVES = 7;
/** Cells along a cube face's edge of the field that carries the winds' and rivers' moisture everywhere. */
const DAMP_CELLS = 96;
/** Water passing a lattice point for it to count as a river that greens its banks (see `Hydrology.flow`). */
const GREENING_FLOW = 7;
/** Elevation just above any beach. */
const INLAND = 0.026;
/** Only the broadest elevation octaves are domain-warped. */
const WARPED_OCTAVES = 3;

/**
 * @typedef {object} BiomeDef
 * @property {string} key
 * @property {string} label
 * @property {[number, number, number]} colour sRGB 0..255
 * @property {number} fertility plant food productivity 0..1
 * @property {boolean} water
 */

/** @type {readonly BiomeDef[]} */
export const BIOMES = Object.freeze([
  { key: "deepOcean", label: "Deep ocean", colour: [20, 48, 88], fertility: 0.1, water: true },
  { key: "ocean", label: "Ocean", colour: [30, 78, 124], fertility: 0.3, water: true },
  { key: "shallows", label: "Shallows", colour: [48, 124, 146], fertility: 0.8, water: true },
  { key: "seaIce", label: "Sea ice", colour: [214, 228, 236], fertility: 0.02, water: true },
  { key: "beach", label: "Beach", colour: [212, 198, 148], fertility: 0.15, water: false },
  { key: "ice", label: "Ice sheet", colour: [234, 240, 245], fertility: 0.01, water: false },
  { key: "tundra", label: "Tundra", colour: [148, 156, 132], fertility: 0.2, water: false },
  { key: "taiga", label: "Boreal forest", colour: [70, 102, 80], fertility: 0.45, water: false },
  { key: "grassland", label: "Temperate grassland", colour: [148, 166, 90], fertility: 0.6, water: false },
  { key: "forest", label: "Temperate forest", colour: [76, 124, 64], fertility: 0.7, water: false },
  { key: "temperateRainforest", label: "Temperate rainforest", colour: [50, 106, 70], fertility: 0.8, water: false },
  { key: "desert", label: "Desert", colour: [212, 186, 122], fertility: 0.06, water: false },
  { key: "savanna", label: "Savanna", colour: [176, 166, 86], fertility: 0.5, water: false },
  { key: "seasonalForest", label: "Tropical seasonal forest", colour: [108, 138, 56], fertility: 0.75, water: false },
  { key: "rainforest", label: "Tropical rainforest", colour: [36, 100, 46], fertility: 0.95, water: false },
  { key: "mountain", label: "Mountain", colour: [126, 118, 108], fertility: 0.12, water: false },
  { key: "snow", label: "Snow peak", colour: [240, 242, 246], fertility: 0.01, water: false },
  // Named by a body's surface (`createSurface(...).climateInto`), never by `classifyBiome`.
  { key: "river", label: "River", colour: [52, 128, 150], fertility: 0.6, water: true },
  { key: "lake", label: "Lake", colour: [44, 112, 146], fertility: 0.5, water: true },
]);

/** Biome index by key, e.g. `B.desert`. */
export const B = /** @type {Readonly<Record<string, number>>} */ (
  Object.freeze(Object.fromEntries(BIOMES.map((b, i) => [b.key, i])))
);

/** @param {number} v */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Whittaker-style biome classification.
 * @param {number} e elevation, sea level 0, roughly [-1, 1]
 * @param {number} t temperature 0 (polar) .. 1 (tropical)
 * @param {number} m moisture 0 (arid) .. 1 (saturated)
 * @returns {number} biome index
 */
export function classifyBiome(e, t, m) {
  if (e < 0) {
    if (t < 0.1) return B.seaIce;
    if (e < -0.35) return B.deepOcean;
    if (e < -0.07) return B.ocean;
    return B.shallows;
  }
  if (e > 0.7) return t < 0.45 ? B.snow : B.mountain;
  if (e > 0.5) return t < 0.22 ? B.snow : B.mountain;
  if (t < 0.12) return B.ice;
  if (e < 0.025 && t > 0.25) return B.beach;
  if (t < 0.28) return B.tundra;
  if (t < 0.45) return m < 0.18 ? B.tundra : B.taiga;
  if (t < 0.7) {
    if (m < 0.16) return B.desert;
    if (m < 0.42) return B.grassland;
    if (m < 0.7) return B.forest;
    return B.temperateRainforest;
  }
  if (m < 0.2) return B.desert;
  if (m < 0.42) return B.savanna;
  if (m < 0.68) return B.seasonalForest;
  return B.rainforest;
}

/**
 * @typedef {object} Sample
 * @property {number} elevation sea level 0, roughly [-1, 1]
 * @property {number} temperature 0..1
 * @property {number} moisture 0..1
 * @property {number} nutrients 0..1 food available to the Cell stage (water) or plant productivity (land)
 * @property {number} biome index into BIOMES
 * @property {number} shore 1 beside the sea .. 0 well inland: low ground is a beach only where the sea is near
 */

/** @returns {Sample} */
export const emptySample = () => ({ elevation: 0, temperature: 0, moisture: 0, nutrients: 0, biome: 0, shore: 0 });

/**
 * Elevation octaves that are worth computing when one sample covers `texel` world units.
 * @param {number} texel
 */
export function octavesFor(texel) {
  return Math.max(4, Math.min(12, Math.ceil(Math.log2(CONTINENT_SCALE / (2 * texel)))));
}

/**
 * The coarse grid: evenly spread points (a Fibonacci lattice) and the fields there.
 * @typedef {object} WorldGrid
 * @property {number} count
 * @property {Float32Array} dir unit directions, x y z per point
 * @property {number} spacing typical distance between neighbouring points, world units
 * @property {Float32Array} elevation
 * @property {Float32Array} temperature
 * @property {Float32Array} moisture
 * @property {Float32Array} nutrients
 * @property {Uint8Array} biome
 */

/**
 * @typedef {ReturnType<typeof createWorld>} World
 */

/** Golden angle, for Fibonacci lattices. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * Point k of n evenly spread over the unit sphere, written into out.
 * @param {number} k
 * @param {number} n
 * @param {number[] | Float32Array} out
 * @param {number} [o]
 */
export function fibonacciPoint(k, n, out, o = 0) {
  const y = 1 - (2 * (k + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  out[o] = Math.cos(GOLDEN * k) * r;
  out[o + 1] = y;
  out[o + 2] = Math.sin(GOLDEN * k) * r;
  return out;
}

/**
 * Latitude and longitude in degrees of a direction (north is +y).
 * @param {number} dx
 * @param {number} dy
 * @param {number} dz
 */
export function latLonOf(dx, dy, dz) {
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  return {
    lat: (Math.asin(Math.max(-1, Math.min(1, dy / len))) * 180) / Math.PI,
    lon: (Math.atan2(dz, dx) * 180) / Math.PI,
  };
}

/**
 * Unit direction for a latitude and longitude in degrees.
 * @param {number} lat
 * @param {number} lon
 * @returns {[number, number, number]}
 */
export function directionOf(lat, lon) {
  const a = (lat * Math.PI) / 180;
  const b = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)];
}

/**
 * What wind and water make of a world: how much wetter or drier each place is for its winds, mountains,
 * rivers and lakes, and where the rain drains. Plain data, so it is worked out once and handed to workers.
 * @typedef {object} WaterCycle
 * @property {import("./lattice.js").SphereField} damp added to the moisture field
 * @property {import("./lattice.js").SphereField} shore 1 beside the sea .. 0 well inland
 * @property {import("./hydrology.js").Hydrology} drainage
 */

/**
 * Create a planet from a seed.
 * @param {string | number} seed
 * @param {{ points?: number, grid?: boolean, warmth?: number, wetness?: number, seaShift?: number,
 *   landShift?: number, ocean?: boolean, rivers?: number, waterCycle?: WaterCycle, seaBias?: number }} [options] grid=false
 *   skips the cached grid; `warmth` and `wetness` shift the temperature and moisture fields, for a world
 *   warmer, colder, drier or wetter than home; `seaShift`, `ocean` and `rivers` are the body's, for where
 *   its coasts lie and whether rain runs off them (see `PlanetParams`; `worldOfBody` passes them all);
 *   `waterCycle` is one already worked out for the same seed and options (a worker's); `seaBias` the sea
 *   level's calibration, already worked out for the same seed (`World.seaBias`)
 */
export function createWorld(seed, options = {}) {
  const { points = 32768, grid: buildGrid = true, warmth = 0, wetness = 0, seaShift = 0, landShift = 0, ocean = true, rivers = 1 } = options;
  const root = new Rng(seed).fork("world");
  const elevationNoise = createNoise3D(root.fork("elevation"));
  const ridgeNoise = createNoise3D(root.fork("ridges"));
  const warpNoise = createNoise3D(root.fork("warp"));
  const moistureNoise = createNoise3D(root.fork("moisture"));
  const temperatureNoise = createNoise3D(root.fork("temperature"));
  const nutrientNoise = createNoise3D(root.fork("nutrients"));
  // Sea level is calibrated below so each planet gets a target land fraction (Earth is about 0.29).
  const landTarget = root.fork("sea").range(0.36, 0.46);
  let seaBias = options.seaBias ?? 0;
  const R = PLANET_RADIUS;

  /** The noise-space point for the current sample, reused to avoid allocation. */
  let cx = 0;
  let cy = 0;
  let cz = 0;
  /**
   * Set the noise-space point for a direction (need not be normalised) and return its normalised y.
   * @param {number} dx
   * @param {number} dy
   * @param {number} dz
   */
  function toNoise(dx, dy, dz) {
    const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    const ny = dy * inv;
    cx = dx * inv * R;
    cz = dz * inv * R;
    cy = NOISE_Y - ny * R;
    return ny;
  }

  /**
   * Elevation at the current noise-space point (set by `toNoise`).
   * @param {number} octaves
   * @param {number} bias sea-level offset
   */
  function elevationHere(octaves, bias) {
    const f = 1 / CONTINENT_SCALE;
    // A gentle domain warp bends continent outlines. It is kept small (peak shear about 0.5) and applied
    // only to the broad octaves: warping fine detail smears it into streaks.
    const fw = f * 0.6;
    const wx = fbm3(warpNoise, cx * fw, cy * fw, cz * fw, 2);
    const wy = fbm3(warpNoise, cx * fw + 31.7, cy * fw - 11.3, cz * fw + 5.1, 2);
    const wz = fbm3(warpNoise, cx * fw - 17.9, cy * fw + 23.4, cz * fw - 8.6, 2);
    const warp = 0.17;
    const ux = cx * f;
    const uy = cy * f;
    const uz = cz * f;
    const px = ux + wx * warp;
    const py = uy + wy * warp;
    const pz = uz + wz * warp;
    // Gain below 0.5 calms the finest octaves so close-up terrain is not uniformly rough.
    let sum = 0;
    let norm = 0;
    let amp = 1;
    let freq = 1;
    for (let o = 0; o < octaves; o++) {
      const warped = o < WARPED_OCTAVES;
      sum += amp * elevationNoise((warped ? px : ux) * freq, (warped ? py : uy) * freq, (warped ? pz : uz) * freq);
      norm += amp;
      amp *= 0.46;
      freq *= 2;
    }
    let e = (sum / norm) * 1.5 + bias;
    // Ridged mountain ranges rise only on land, following the continents but not their warp shear.
    if (e > -0.05) {
      const fr = 1.9;
      const rx = (ux + px) / 2;
      const ry = (uy + py) / 2;
      const rz = (uz + pz) / 2;
      let ridge = 0;
      let ramp = 1;
      let rnorm = 0;
      for (let o = 0; o < 3; o++) {
        const k = fr * (1 << o);
        const r = 1 - Math.abs(ridgeNoise(rx * k, ry * k, rz * k));
        ridge += r * r * ramp;
        rnorm += ramp;
        ramp *= 0.5;
      }
      e += (ridge / rnorm) * 0.3 * smoothstep(0.05, 0.45, e);
    }
    return Math.max(-1, Math.min(1, e));
  }

  /**
   * Latitude 0 at the equator, 1 at the poles, for a direction's normalised y.
   * @param {number} ny
   */
  function latitude(ny) {
    return Math.min(1, Math.abs(Math.asin(ny < -1 ? -1 : ny > 1 ? 1 : ny)) / (Math.PI / 2));
  }

  /**
   * @param {number} lat latitude, 0 at the equator and 1 at the poles
   * @param {number} e
   */
  function temperatureHere(lat, e) {
    const f = 1 / 3000;
    const wobble = temperatureNoise(cx * f, cy * f, cz * f) * 0.08;
    // Colder towards the poles and with altitude (lapse rate).
    return clamp01(1.08 - Math.pow(lat, 1.25) * 1.1 + wobble - Math.max(0, e) * 0.6 + warmth);
  }

  /**
   * Moisture before winds and rivers have their say (see `WaterCycle`).
   * @param {number} lat latitude, 0 at the equator and 1 at the poles
   * @param {number} e
   */
  function baseMoistureHere(lat, e) {
    const f = 1 / 2600;
    let m = 0.5 + fbm3(moistureNoise, cx * f, cy * f, cz * f, 4) * 0.6;
    // Lowlands near the sea are wetter; mountains wring out moisture.
    m += (1 - smoothstep(0, 0.3, e)) * 0.14 - Math.max(0, e - 0.35) * 0.4;
    // Atmospheric circulation: a wet equator and dry subtropical belts.
    m += 0.14 * Math.exp(-((lat / 0.14) ** 2)) - 0.2 * Math.exp(-(((lat - 0.36) / 0.1) ** 2));
    return m + wetness;
  }

  /**
   * @param {number} e
   * @param {number} t
   * @param {number} m
   * @param {number} biome
   */
  function nutrientsHere(e, t, m, biome) {
    if (e < 0) {
      // Warm, sunlit shallows are the primordial soup; the deep ocean is poor.
      const f = 1 / 900;
      const patch = 0.6 + 0.4 * nutrientNoise(cx * f, cy * f, cz * f);
      return clamp01(smoothstep(-0.45, -0.02, e) * patch * (0.35 + 0.65 * t));
    }
    return BIOMES[biome].fertility * (0.7 + 0.3 * m);
  }

  // Calibrate sea level: the elevation at the target land quantile becomes 0. Ridges rise only near land,
  // so the unbiased quantile misses the target on some seeds; a bisection on the land fraction the bias
  // actually gives refines it.
  if (options.seaBias === undefined) {
    const n = 8192;
    const raw = new Float32Array(n);
    const d = [0, 0, 0];
    for (let k = 0; k < n; k++) {
      fibonacciPoint(k, n, d);
      toNoise(d[0], d[1], d[2]);
      raw[k] = elevationHere(5, 0);
    }
    raw.sort();
    seaBias = -raw[Math.floor((1 - landTarget) * n)];
    const m = 2048;
    /** @param {number} bias */
    const landAt = (bias) => {
      let land = 0;
      for (let k = 0; k < m; k++) {
        fibonacciPoint(k, m, d);
        toNoise(d[0], d[1], d[2]);
        if (elevationHere(5, bias) > 0) land++;
      }
      return land / m;
    };
    let lo = seaBias - 0.5;
    let hi = seaBias + 0.2;
    for (let it = 0; it < 14; it++) {
      const mid = (lo + hi) / 2;
      if (landAt(mid) > landTarget) hi = mid;
      else lo = mid;
    }
    seaBias = (lo + hi) / 2;
    // A home world with more or less land than usual: the sea level itself moves, so its coasts, biomes and
    // pools agree. (A given `seaBias` already holds this.)
    seaBias += landShift;
  }

  /**
   * Elevation for a direction from the planet's centre, sea level 0, roughly [-1, 1].
   * @param {number} dx
   * @param {number} dy
   * @param {number} dz
   * @param {number} [octaves] more octaves resolve finer detail (see `octavesFor`)
   */
  function elevation(dx, dy, dz, octaves = 8) {
    toNoise(dx, dy, dz);
    return elevationHere(octaves, seaBias);
  }

  /** @type {Float32Array | null} the water lattice's directions and elevations (without `seaShift`) */
  let latticeDir = null;
  /** @type {Float64Array | null} in full precision, so the grid's fields come out exactly as sampled */
  let latticeElevation = null;
  function lattice() {
    if (!latticeDir || !latticeElevation) {
      latticeDir = new Float32Array(WATER_POINTS * 3);
      latticeElevation = new Float64Array(WATER_POINTS);
      const d = [0, 0, 0];
      for (let k = 0; k < WATER_POINTS; k++) {
        fibonacciPoint(k, WATER_POINTS, d);
        latticeDir.set(d, k * 3);
        latticeElevation[k] = elevation(d[0], d[1], d[2], WATER_OCTAVES);
      }
    }
    return { dir: latticeDir, base: latticeElevation };
  }

  /** @type {WaterCycle | null} worked out when first needed: elevation alone never needs it */
  let cycle = options.waterCycle ?? null;
  /** @returns {WaterCycle} */
  function waterCycle() {
    if (cycle) return cycle;
    const { dir, base } = lattice();
    const count = WATER_POINTS;
    const neighbours = latticeNeighbours(dir, count);
    const e = Float32Array.from(base, (v) => v + seaShift);
    const damp = rainShadow({ dir, count, neighbours }, e, ocean);
    const temperature = new Float32Array(count);
    const moisture = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      if (e[k] < 0) continue;
      const lat = latitude(toNoise(dir[k * 3], dir[k * 3 + 1], dir[k * 3 + 2]));
      temperature[k] = temperatureHere(lat, e[k]);
      moisture[k] = clamp01(baseMoistureHere(lat, e[k]) + damp[k]);
    }
    const drainage = drain({ count, neighbours, elevation: e, temperature, moisture }, ocean ? rivers : 0);
    // Rivers and lakes water the ground they pass, most of all where it is dry.
    for (let k = 0; k < count; k++) {
      const wet = drainage.lakeOf[k] >= 0 ? 1 : smoothstep(GREENING_FLOW * 0.5, GREENING_FLOW * 6, drainage.flow[k]);
      if (e[k] >= 0 && wet > 0) damp[k] += wet * 0.3 * (1 - moisture[k]);
    }
    // How near the sea is: full for two points in from it, gone by the fourth.
    const shore = new Float32Array(count);
    for (let k = 0; k < count; k++) if (e[k] < 0) shore[k] = 1.6;
    for (let pass = 0; pass < 3; pass++) {
      const from = shore.slice();
      for (let k = 0; k < count; k++) {
        if (e[k] < 0) continue;
        for (let n = 0; n < MAX_NEIGHBOURS; n++) {
          const j = neighbours[k * MAX_NEIGHBOURS + n];
          if (j < 0) break;
          shore[k] = Math.max(shore[k], from[j] - 0.55);
        }
      }
    }
    const [dampField, shoreField] = fieldsFromLattice(dir, count, [damp, shore], DAMP_CELLS);
    cycle = { damp: dampField, shore: shoreField, drainage };
    return cycle;
  }

  /**
   * Climate, biome and nutrients for a direction whose elevation is already known (a planetary body may
   * shift it: see `seaShift` in planet.js).
   * @param {Sample} out
   * @param {number} dx
   * @param {number} dy
   * @param {number} dz
   * @param {number} e
   * @returns {Sample}
   */
  function climateInto(out, dx, dy, dz, e) {
    // First: making the cycle moves the shared noise-space point.
    const { damp, shore: shores } = cycle ?? waterCycle();
    const lat = latitude(toNoise(dx, dy, dz));
    const t = temperatureHere(lat, e);
    const m = clamp01(baseMoistureHere(lat, e) + readField(damp, dx, dy, dz));
    const shore = clamp01(readField(shores, dx, dy, dz));
    // Low ground along a river far from the sea is a plain like any other, not a beach.
    const biome = classifyBiome(e >= 0 && e < INLAND && shore < 0.5 ? INLAND : e, t, m);
    out.elevation = e;
    out.temperature = t;
    out.moisture = m;
    out.biome = biome;
    out.shore = shore;
    out.nutrients = nutrientsHere(e, t, m, biome);
    return out;
  }

  /**
   * Every field for a direction from the planet's centre.
   * @param {Sample} out
   * @param {number} dx
   * @param {number} dy
   * @param {number} dz
   * @param {number} [octaves]
   * @returns {Sample}
   */
  function sampleInto(out, dx, dy, dz, octaves = 8) {
    return climateInto(out, dx, dy, dz, elevation(dx, dy, dz, octaves));
  }

  /** @type {WorldGrid | null} */
  let grid = null;
  if (buildGrid) {
    const n = points;
    grid = {
      count: n,
      dir: new Float32Array(n * 3),
      spacing: Math.sqrt((4 * Math.PI * R * R) / n),
      elevation: new Float32Array(n),
      temperature: new Float32Array(n),
      moisture: new Float32Array(n),
      nutrients: new Float32Array(n),
      biome: new Uint8Array(n),
    };
    const s = emptySample();
    const d = [0, 0, 0];
    // The default grid is the water lattice, whose elevations are already known.
    const shared = n === WATER_POINTS ? lattice().base : null;
    for (let k = 0; k < n; k++) {
      fibonacciPoint(k, n, d);
      grid.dir[k * 3] = d[0];
      grid.dir[k * 3 + 1] = d[1];
      grid.dir[k * 3 + 2] = d[2];
      if (shared) climateInto(s, d[0], d[1], d[2], shared[k]);
      else sampleInto(s, d[0], d[1], d[2], WATER_OCTAVES);
      grid.elevation[k] = s.elevation;
      grid.temperature[k] = s.temperature;
      grid.moisture[k] = s.moisture;
      grid.nutrients[k] = s.nutrients;
      grid.biome[k] = s.biome;
    }
  }

  return {
    seed: String(seed),
    radius: R,
    grid,
    latitude,
    elevation,
    climateInto,
    sampleInto,
    /** The winds' and rivers' work, made on first use (see `WaterCycle`). */
    seaBias,
    get waterCycle() {
      return waterCycle();
    },
    /** Directions of the lattice `waterCycle.drainage` is told on, and the world's elevation at each. */
    get lattice() {
      return lattice();
    },
    /**
     * @param {number} dx
     * @param {number} dy
     * @param {number} dz
     * @param {number} [octaves]
     */
    sample(dx, dy, dz, octaves) {
      return sampleInto(emptySample(), dx, dy, dz, octaves);
    },
  };
}

/**
 * @typedef {object} Site
 * @property {[number, number, number]} dir unit direction from the planet's centre
 * @property {number} lat degrees, north positive
 * @property {number} lon degrees
 * @property {Sample} sample the fields there at full resolution
 */

/**
 * @param {World} world
 * @param {number} k grid point
 * @returns {Site}
 */
function siteAt(world, k) {
  const g = /** @type {WorldGrid} */ (world.grid);
  /** @type {[number, number, number]} */
  const dir = [g.dir[k * 3], g.dir[k * 3 + 1], g.dir[k * 3 + 2]];
  return { dir, ...latLonOf(dir[0], dir[1], dir[2]), sample: world.sample(dir[0], dir[1], dir[2]) };
}

/**
 * Where life begins: the warm, nutrient-rich shallows with the best primordial soup.
 * @param {World} world must have a grid
 * @returns {Site}
 */
export function findPrimordialSite(world) {
  const g = world.grid;
  if (!g) throw new Error("findPrimordialSite needs a world grid");
  let best = -1;
  let bestScore = -Infinity;
  for (let k = 0; k < g.count; k++) {
    if (g.biome[k] !== B.shallows) continue;
    const score = g.nutrients[k] * (0.4 + g.temperature[k]);
    if (score <= bestScore) continue;
    // The coarse grid can call a point shallows where the full-resolution coast is already land.
    if (!BIOMES[world.sample(g.dir[k * 3], g.dir[k * 3 + 1], g.dir[k * 3 + 2]).biome].water) continue;
    bestScore = score;
    best = k;
  }
  // A planet without shallows still has an ocean edge somewhere; fall back to the warmest water.
  if (best < 0) {
    for (let k = 0; k < g.count; k++) {
      if (!BIOMES[g.biome[k]].water) continue;
      const score = g.temperature[k] - Math.abs(g.elevation[k]);
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
  }
  return siteAt(world, best);
}

/**
 * Temperature in degrees Celsius for a normalised temperature in [0, 1].
 * @param {number} t
 */
export function celsius(t) {
  return -12 + t * 42;
}

/**
 * Viscosity of water relative to 20 °C. Cold water is markedly thicker (about 1.6 times at 0 °C), which
 * matters enormously to something the size of a cell.
 * @param {number} t normalised temperature
 */
export function waterViscosity(t) {
  return Math.exp(0.024 * (20 - celsius(t)));
}

/** Temperature bands a tide pool can be in, warmest first, with what each means for early life. */
export const SITE_BANDS = Object.freeze([
  { key: "warm", label: "Warm soup", minCelsius: 22, hint: "Warm, rich water: easy swimming, crowded and fast-paced." },
  { key: "temperate", label: "Temperate shallows", minCelsius: 10, hint: "Mild water: a balanced start." },
  {
    key: "cold",
    label: "Cold shallows",
    minCelsius: -Infinity,
    hint: "Cold, viscous water: small cells struggle to swim, so big bodies have the edge.",
  },
]);

/**
 * Places life could begin: the richest shallows in each temperature band (warm, temperate, cold), so
 * the player can choose the pressures their lineage starts under. The warm site is the primordial soup.
 * @param {World} world must have a grid
 * @returns {(Site & { band: (typeof SITE_BANDS)[number] })[]}
 */
export function findCandidateSites(world) {
  const g = world.grid;
  if (!g) throw new Error("findCandidateSites needs a world grid");
  const best = SITE_BANDS.map(() => ({ k: -1, score: -Infinity }));
  for (let k = 0; k < g.count; k++) {
    if (g.biome[k] !== B.shallows) continue;
    const c = celsius(g.temperature[k]);
    const band = SITE_BANDS.findIndex((b) => c >= b.minCelsius);
    const score = g.nutrients[k];
    if (score <= best[band].score) continue;
    // The coarse grid can call a point shallows where the full-resolution coast is already land.
    if (!BIOMES[world.sample(g.dir[k * 3], g.dir[k * 3 + 1], g.dir[k * 3 + 2]).biome].water) continue;
    best[band] = { k, score };
  }
  const warm = findPrimordialSite(world);
  const warmBand = SITE_BANDS[SITE_BANDS.findIndex((b) => celsius(warm.sample.temperature) >= b.minCelsius)];
  /** @type {ReturnType<typeof findCandidateSites>} */
  const sites = [{ ...warm, band: warmBand }];
  for (let b = 0; b < SITE_BANDS.length; b++) {
    const { k } = best[b];
    if (k < 0 || SITE_BANDS[b] === warmBand) continue;
    sites.push({ ...siteAt(world, k), band: SITE_BANDS[b] });
  }
  return sites;
}
