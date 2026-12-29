// @ts-check
// Where a body's plants stand. Every plant is a function of its place alone: the ground is divided into a
// grid for each layer (trees, shrubs, low plants), and a cell's plant, if it has one, follows from the
// climate there, the species that do best in it (plants.js), the nearness of water and a hash of the cell.
// So any patch can be asked for without making the rest, twice over gives the same plants, and nothing is
// stored. The grids nest in the cube-sphere's quadtree, so a terrain chunk holds exactly its own.
//
// For a creature stage, `near` is the way in: the plants round a point, with the food each holds, how high it
// starts, how it defends itself, and how well it hides what stands in it. What has been eaten is the
// caller's to remember, by the plant's `id`, which never changes.
//
//   const flora = createFlora(surface);
//   for (const plant of flora.near([x, y, z], 30)) { plant.edible, plant.reach, plant.thorns, ... }

import { cubeToSphere, FACES } from "./planet.js";
import { createNoise3D } from "./noise.js";
import { communityOf, plantTraits, radiate, STRATA } from "./plants.js";
import { hashString128, Rng } from "./rng.js";
import { emptyWater, REACH } from "./waters.js";
import { emptySample } from "./world.js";

/** @typedef {import("./plants.js").PlantSpecies} PlantSpecies */
/** @typedef {import("./plants.js").Community} Community */

/** Width of one layer's grid cell in world units, about: at most one plant each. */
export const CELL_SIZE = Object.freeze([8, 4, 2]);
/** Width of the squares a mix of species is worked out for. */
const MIX_SIZE = 40;
/** Mixes remembered; a view at ground level needs a few hundred. */
const MIX_CACHE = 4096;
/** Climates a world's plants are fitted to: spread over all those its land has. */
const CLIMATES = 14;
/** How far from water the ground stays damp, world units, and how damp at its edge. */
const BANK = 26;
const BANK_DAMP = 0.3;

/** Scale of the groves, world units: a stand is about this wide, and so is the open ground between two. */
const GROVE_SIZE = 60;
/**
 * Most of the ground that groves take, where trees do best. Even the wettest country is stands of trees with
 * open ground between: a world is walked, fought over and settled in its clearings, and nobody goes into a
 * thicket, which only costs frames.
 */
export const WOODED = 0.42;
/** How soft a grove's edge is, as a share of the ground. */
const GROVE_EDGE = 0.07;
/** Spread of the grove noise: with it, `groveAt` covers the share of ground it is asked to. */
const GROVE_SPREAD = 0.36;
/**
 * How full each layer (trees, shrubs, low plants) stands where its climate would let it close over: out in the
 * open, and in a grove. A lone tree here and there, bushes mostly among the trees, tufts everywhere.
 */
export const STANDING = Object.freeze([
  Object.freeze({ open: 0.025, grove: 0.8 }),
  Object.freeze({ open: 0.1, grove: 0.42 }),
  Object.freeze({ open: 0.45, grove: 0.45 }),
]);
/** How much shrubs and low plants gather into patches of their own: 0 evenly spread. */
const PATCHY = 1.3;

/**
 * A plant that stands somewhere.
 * @typedef {object} Plant
 * @property {number} id the same plant always has the same number, and no other has it
 * @property {number} species index into `flora.species`
 * @property {0 | 1 | 2} stratum index into STRATA: 0 a tree, 1 a shrub, 2 a low plant
 * @property {number} x unit direction from the body's centre
 * @property {number} y
 * @property {number} z
 * @property {number} height world units, at its age
 * @property {number} spread radius of its crown, world units
 * @property {number} size its share of full growth, 0.5 (young) .. 1.15 (old)
 * @property {number} turn radians it is turned about its stem
 * @property {number} edible food it holds now; scales with its size (see `PlantTraits`)
 * @property {number} reach height above the ground its food starts at
 * @property {number} thorns 0..1 how much it hurts to bite
 * @property {number} toxin 0..1 how poisonous its leaves are
 * @property {number} cover 0..1 how well it hides something standing in it
 * @property {number} water 0..1 water it stores
 */

/** @typedef {Plant & { ground: number, distance: number }} PlantNear `ground` is the height of the ground it
 *   stands on above sea level, `distance` how far away it is, both in world units */

/** @returns {Plant} */
export const emptyPlant = () => ({
  id: 0, species: 0, stratum: 2, x: 0, y: 0, z: 0, height: 0, spread: 0, size: 1, turn: 0, edible: 0, reach: 0, thorns: 0, toxin: 0, cover: 0, water: 0,
});

/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Four numbers in [0, 1) for a grid cell, always the same.
 * @param {number} face
 * @param {number} i
 * @param {number} j
 * @param {number} salt
 * @param {Float64Array} out
 */
export function cellRandom(face, i, j, salt, out) {
  let h = Math.imul(i, 0x8da6b343) ^ Math.imul(j, 0xd8163841) ^ Math.imul(face + 1, 0xcb1ab31f) ^ salt;
  for (let k = 0; k < out.length; k++) {
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    h = (h ^ (h >>> 16)) + 0x9e3779b9;
    out[k] = (h >>> 0) / 4294967296;
  }
  return out;
}

/**
 * Where a unit direction falls on the spherified cube (the inverse of `cubeToSphere`), as [face, u, v].
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number[]} out
 */
export function sphereToCube(x, y, z, out) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  const face = ax >= ay && ax >= az ? (x > 0 ? 0 : 1) : ay >= az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5;
  const F = FACES[face];
  // Along the face's two tangents.
  const a = x * F[3] + y * F[4] + z * F[5];
  const b = x * F[6] + y * F[7] + z * F[8];
  // The mapping solved for the cube point: a quadratic in u squared.
  const p = 2 * a * a;
  const q = 2 * b * b;
  const s = -p + q - 3;
  const root = Math.sqrt(Math.max(0, s * s - 12 * p));
  const u = Math.sign(a) * Math.sqrt(Math.max(0, (p - q + 3 - root) / 2));
  const v = Math.sign(b) * Math.sqrt(Math.max(0, (q - p + 3 - root) / 2));
  out[0] = face;
  out[1] = Math.max(-1, Math.min(1, u));
  out[2] = Math.max(-1, Math.min(1, v));
  return out;
}

/**
 * Every cell of a grid on the cube-sphere that comes within a distance of a point, each once.
 * @param {number} R the body's radius
 * @param {number} level the grid's quadtree level
 * @param {ArrayLike<number>} dir unit direction
 * @param {number} radius world units
 * @param {(face: number, i: number, j: number) => void} visit
 */
export function cellsNear(R, level, dir, radius, visit) {
  const [x, y, z] = [dir[0], dir[1], dir[2]];
  const flat = Math.hypot(x, z) || 1;
  const tx = Math.abs(y) < 0.99 ? [-z / flat, 0, x / flat] : [1, 0, 0];
  const ty = [y * tx[2] - z * tx[1], z * tx[0] - x * tx[2], x * tx[1] - y * tx[0]];
  const n = 2 ** level;
  // Probe closer than the narrowest cell, so none in reach is missed.
  const step = (((Math.PI / 2) * R) / n) * 0.55;
  const reach = Math.ceil((radius + step) / step);
  const seen = new Set();
  const cube = [0, 0, 0];
  for (let b = -reach; b <= reach; b++) {
    for (let a = -reach; a <= reach; a++) {
      const du = (a * step) / R;
      const dv = (b * step) / R;
      const px = x + tx[0] * du + ty[0] * dv;
      const py = y + tx[1] * du + ty[1] * dv;
      const pz = z + tx[2] * du + ty[2] * dv;
      const inv = 1 / Math.hypot(px, py, pz);
      sphereToCube(px * inv, py * inv, pz * inv, cube);
      const i = Math.min(n - 1, Math.floor(((cube[1] + 1) / 2) * n));
      const j = Math.min(n - 1, Math.floor(((cube[2] + 1) / 2) * n));
      const key = (cube[0] * 8192 + i) * 8192 + j;
      if (seen.has(key)) continue;
      seen.add(key);
      visit(cube[0], i, j);
    }
  }
}

/**
 * The climates of a world's land, as unlike each other as it has: what its plants had to live with.
 * @param {import("./planet.js").Surface} surface
 */
export function landClimates(surface) {
  const { dir } = surface.world.lattice;
  const count = dir.length / 3;
  const s = emptySample();
  /** @type {{ temperature: number, moisture: number }[]} */
  const all = [];
  for (let k = 0; k < count; k += 23) {
    const e = surface.elevation(dir[k * 3], dir[k * 3 + 1], dir[k * 3 + 2], 7);
    if ((surface.params.ocean && e < 0) || e > 0.5) continue;
    surface.world.climateInto(s, dir[k * 3], dir[k * 3 + 1], dir[k * 3 + 2], e);
    if (s.temperature > 0.1) all.push({ temperature: s.temperature, moisture: s.moisture });
  }
  if (!all.length) return [];
  // Start from the middle, then always the climate furthest from any taken.
  const mid = all.reduce((a, c) => ({ temperature: a.temperature + c.temperature / all.length, moisture: a.moisture + c.moisture / all.length }), { temperature: 0, moisture: 0 });
  const away = all.map(() => Infinity);
  /** @type {{ temperature: number, moisture: number }[]} */
  const taken = [];
  let next = mid;
  while (taken.length < CLIMATES) {
    taken.push(next);
    let far = 0;
    let at = -1;
    for (let k = 0; k < all.length; k++) {
      away[k] = Math.min(away[k], Math.hypot(all[k].temperature - next.temperature, all[k].moisture - next.moisture));
      if (away[k] > far) {
        far = away[k];
        at = k;
      }
    }
    if (at < 0 || far < 0.04) break;
    next = all[at];
  }
  return taken;
}

/**
 * A body's plants.
 * @param {import("./planet.js").Surface} surface
 * @param {{ species?: PlantSpecies[] }} [options] `species` already evolved for the same world (a worker's)
 */
export function createFlora(surface, options = {}) {
  const { params: p, world } = surface;
  // Plants need air as well as the body's own leave to grow.
  const lush = p.atmosphereHeight > 0 ? Math.max(0, Math.min(1, p.look.vegetation)) : 0;
  const light = p.look.light ?? 0;
  const species = lush > 0 ? (options.species ?? radiate(world.seed, landClimates(surface), light, p.look.lineages)) : [];
  const salt = hashString128(`${world.seed}/flora`)[0] | 0;
  const patchNoise = createNoise3D(new Rng(world.seed).fork("flora-patches"));
  const groveNoise = createNoise3D(new Rng(world.seed).fork("flora-groves"));
  const faceArc = (Math.PI / 2) * p.radius;
  /** Quadtree level whose nodes are each layer's cells, on this body. */
  const cellLevel = CELL_SIZE.map((size) => Math.max(0, Math.min(13, Math.round(Math.log2(faceArc / size)))));
  const mixLevel = Math.max(0, Math.round(Math.log2(faceArc / MIX_SIZE)));
  /** @type {Map<number, { dry: Community, damp: Community, soil: number }>} */
  const mixes = new Map();
  const sample = emptySample();
  const water = emptyWater();
  const d = [0, 0, 0];
  const cube = [0, 0, 0];
  const roll = new Float64Array(7);

  /**
   * The mix of species in one square of ground: as its climate has it, and beside water.
   * @param {number} face
   * @param {number} i
   * @param {number} j
   */
  function mixAt(face, i, j) {
    const key = ((face << 13) + i) * 8192 + j;
    const known = mixes.get(key);
    if (known) return known;
    const n = 2 ** mixLevel;
    cubeToSphere(face, ((i + 0.5) / n) * 2 - 1, ((j + 0.5) / n) * 2 - 1, d);
    const e = surface.elevation(d[0], d[1], d[2], 7);
    world.climateInto(sample, d[0], d[1], d[2], e);
    const { temperature, moisture } = sample;
    // Bare rock, ice and beach sand hold few plants whatever the weather.
    const rock = smoothstep(0.42, 0.62, e);
    const ice = 1 - smoothstep(0.1, 0.17, temperature);
    const sand = p.ocean ? (1 - smoothstep(0.004, 0.028, e)) * smoothstep(0.3, 0.7, sample.shore) : 0;
    const soil = lush * (1 - rock) * (1 - ice) * (1 - 0.93 * sand);
    const made = {
      dry: communityOf(species, { temperature, moisture, light }),
      damp: communityOf(species, { temperature, moisture: Math.min(1, moisture + BANK_DAMP), light }),
      soil,
    };
    if (mixes.size >= MIX_CACHE) mixes.delete(mixes.keys().next().value ?? 0);
    mixes.set(key, made);
    return made;
  }

  /**
   * Whether a place lies in a grove: 0 in the open .. 1 among the trees. Groves take a share of the ground that
   * grows with how well trees do there, up to `WOODED`.
   * @param {number} x unit direction from the body's centre
   * @param {number} y
   * @param {number} z
   * @param {number} cover 0..1 how much of the ground the climate would let trees cover
   */
  function groveAt(x, y, z, cover) {
    if (cover <= 0) return 0;
    const f = p.radius / GROVE_SIZE;
    const v = groveNoise(x * f, y * f, z * f) * 0.8 + groveNoise(x * f * 2.7, y * f * 2.7, z * f * 2.7) * 0.2;
    // The noise as a rank, evenly spread over 0..1, so that a share of the ground can be asked for.
    const rank = 1 / (1 + Math.exp((-1.7 * v) / GROVE_SPREAD));
    const edge = 1 - WOODED * cover;
    return smoothstep(edge - GROVE_EDGE, edge + GROVE_EDGE, rank);
  }

  /**
   * The plant in one cell of a layer's grid, if it has one.
   * @param {Plant} out
   * @param {0 | 1 | 2} stratum
   * @param {number} face
   * @param {number} i
   * @param {number} j
   * @returns {boolean} whether there is one
   */
  function plantIn(out, stratum, face, i, j) {
    cellRandom(face, i, j, salt + stratum * 7919, roll);
    const n = 2 ** cellLevel[stratum];
    // Anywhere in its cell but the rim, so neighbours are rarely right against each other.
    const u = ((i + 0.12 + 0.76 * roll[0]) / n) * 2 - 1;
    const v = ((j + 0.12 + 0.76 * roll[1]) / n) * 2 - 1;
    // The square whose mix it is drawn from is looked up a little to one side, so mixes blend at their edges.
    const m = 2 ** mixLevel;
    const mi = Math.max(0, Math.min(m - 1, Math.floor(((u + 1) / 2) * m + (roll[2] - 0.5) * 0.9)));
    const mj = Math.max(0, Math.min(m - 1, Math.floor(((v + 1) / 2) * m + (roll[3] - 0.5) * 0.9)));
    const mix = mixAt(face, mi, mj);
    const most = Math.max(mix.dry.cover[stratum], mix.damp.cover[stratum]) * mix.soil;
    if (roll[4] >= most * STANDING[stratum].grove * (stratum > 0 ? 1 + PATCHY : 1)) return false;
    cubeToSphere(face, u, v, d);
    const x = d[0];
    const y = d[1];
    const z = d[2];
    surface.waterNear(x, y, z, water);
    if (water.edge < 0.6) return false;
    // Beside water the ground is damp, and more of the plants there are those of a wetter country.
    const bank = water.edge < REACH ? 1 - smoothstep(0, BANK, water.edge) : 0;
    const from = roll[5] < bank ? mix.damp : mix.dry;
    // Groves and open ground, the same for every layer, then patches within the lower two.
    const { open, grove } = STANDING[stratum];
    let full = from.cover[stratum] * mix.soil * (open + (grove - open) * groveAt(x, y, z, from.cover[0] * mix.soil));
    if (stratum > 0) {
      const f = p.radius / 22;
      full *= 1 + PATCHY * patchNoise(x * f, y * f, z * f);
    }
    if (roll[4] >= full) return false;
    if (p.ocean && surface.elevation(x, y, z, 9) < 0.003) return false;
    // Which species: each stand leans towards some of the mix and away from others.
    const list = from.mix[stratum];
    if (!list.length) return false;
    let total = 0;
    const lean = p.radius / 55;
    for (const s of list) total += s.share * leaning(s.species, x * lean, y * lean, z * lean);
    let pick = roll[6] * total;
    let chosen = list[0].species;
    for (const s of list) {
      pick -= s.share * leaning(s.species, x * lean, y * lean, z * lean);
      chosen = s.species;
      if (pick <= 0) break;
    }
    const t = species[chosen].traits;
    // Most are near full growth; a few are young. The cell's own numbers, used again in another mix.
    const age = (roll[0] * 7.13 + roll[5] * 3.7) % 1;
    const size = 0.5 + 0.65 * Math.sqrt(age);
    out.id = ((face * 4 + stratum) * 8192 + i) * 8192 + j;
    out.species = chosen;
    out.stratum = stratum;
    out.x = x;
    out.y = y;
    out.z = z;
    out.height = t.height * size;
    out.spread = t.spread * size;
    out.size = size;
    out.turn = ((roll[1] * 5.31 + roll[6] * 2.9) % 1) * Math.PI * 2;
    out.edible = t.edible * size * size;
    out.reach = t.reach * size;
    out.thorns = t.thorns;
    out.toxin = t.toxin;
    out.cover = t.cover;
    out.water = t.water;
    return true;
  }

  /** @param {number} id @param {number} x @param {number} y @param {number} z */
  const leaning = (id, x, y, z) => {
    const v = 1 + 0.95 * patchNoise(x + id * 13.7, y - id * 7.3, z + id * 3.1);
    return v * v;
  };

  return {
    surface,
    /** Every species of this world; a plant's `species` is an index here. */
    species,
    strata: STRATA,
    /** Quadtree level of each layer's grid: a node at that level holds at most one plant of the layer. */
    cellLevel,
    plantIn,
    /**
     * Every plant of a layer standing in a node of the cube-sphere's quadtree, one after another in the same
     * object: copy what is to be kept.
     * @param {0 | 1 | 2} stratum
     * @param {number} face
     * @param {number} level the node's, no deeper than the layer's own grid (`cellLevel`)
     * @param {number} i
     * @param {number} j
     * @param {(plant: Plant) => void} visit
     * @param {Plant} [out]
     */
    inNode(stratum, face, level, i, j, visit, out = emptyPlant()) {
      const deeper = cellLevel[stratum] - level;
      if (deeper < 0 || !species.length) return;
      const n = 2 ** deeper;
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) if (plantIn(out, stratum, face, i * n + a, j * n + b)) visit(out);
    },
    /**
     * Whether a place lies in a grove, 0 in the open .. 1 among the trees.
     * @param {ArrayLike<number>} dir unit direction from the body's centre
     * @param {number} cover the trees' cover there, as `communityAt` gives it
     */
    groveAt: (dir, cover) => groveAt(dir[0], dir[1], dir[2], cover),
    /**
     * The mix of species at a place, and how much of the ground each layer could cover in its climate, whether
     * or not any plant stands just there.
     * @param {ArrayLike<number>} dir unit direction from the body's centre
     */
    communityAt(dir) {
      sphereToCube(dir[0], dir[1], dir[2], cube);
      const m = 2 ** mixLevel;
      const at = (/** @type {number} */ v) => Math.max(0, Math.min(m - 1, Math.floor(((v + 1) / 2) * m)));
      const { dry, soil } = mixAt(cube[0], at(cube[1]), at(cube[2]));
      return { cover: dry.cover.map((c) => c * soil), mix: dry.mix };
    },
    /**
     * How closed the trees' canopy is over a place, 0..1: smooth from one square of mixes to the next, and open
     * between groves.
     * @param {ArrayLike<number>} dir unit direction from the body's centre
     */
    canopyAt(dir) {
      if (!species.length) return 0;
      sphereToCube(dir[0], dir[1], dir[2], cube);
      const [face, u, v] = cube;
      const m = 2 ** mixLevel;
      const fu = Math.max(0, Math.min(m - 1, ((u + 1) / 2) * m - 0.5));
      const fv = Math.max(0, Math.min(m - 1, ((v + 1) / 2) * m - 0.5));
      const i = Math.min(m - 2, Math.floor(fu));
      const j = Math.min(m - 2, Math.floor(fv));
      const at = (/** @type {number} */ a, /** @type {number} */ b) => {
        const q = mixAt(face, a, b);
        return q.dry.cover[0] * q.soil;
      };
      const a = fu - i;
      const b = fv - j;
      const cover = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
      return cover * groveAt(dir[0], dir[1], dir[2], cover);
    },
    /**
     * The plants standing within a distance of a point on the ground, nearest first.
     * @param {ArrayLike<number>} dir unit direction from the body's centre
     * @param {number} radius world units; tens of units, not hundreds
     * @param {{ strata?: readonly (0 | 1 | 2)[] }} [options] `strata` only these layers
     * @returns {PlantNear[]}
     */
    near(dir, radius, { strata = [0, 1, 2] } = {}) {
      /** @type {PlantNear[]} */
      const found = [];
      if (!species.length) return found;
      const plant = emptyPlant();
      for (const s of strata) {
        cellsNear(p.radius, cellLevel[s], dir, radius, (face, i, j) => {
          if (!plantIn(plant, s, face, i, j)) return;
          const distance = Math.hypot(plant.x - dir[0], plant.y - dir[1], plant.z - dir[2]) * p.radius;
          if (distance > radius) return;
          const e = surface.elevation(plant.x, plant.y, plant.z, 10);
          found.push({ ...plant, distance, ground: surface.height(plant.x, plant.y, plant.z, e, 0.5) });
        });
      }
      return found.sort((a, b) => a.distance - b.distance || a.id - b.id);
    },
    traitsOf: plantTraits,
  };
}

/** @typedef {ReturnType<typeof createFlora>} Flora */
