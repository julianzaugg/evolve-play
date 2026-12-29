// @ts-check
// Where loose rocks lie: a function of place alone, as plants are (flora.js). Most lie where the ground is
// high, bare or cratered, some along rivers, a few anywhere; most are small and a rare one is a boulder.
// They need no air, so moons have them too. Pure and deterministic.

import { cellRandom, cellsNear } from "./flora.js";
import { createNoise3D } from "./noise.js";
import { cubeToSphere } from "./planet.js";
import { hashString128, Rng } from "./rng.js";
import { emptyWater } from "./waters.js";
import { emptySample } from "./world.js";

/** Width of a grid cell in world units, about: at most one rock each. */
const CELL = 4;
/** Shapes a rock can have; the renderer builds one body each. */
export const ROCK_SHAPES = 3;

/**
 * @typedef {object} Rock
 * @property {number} id always the same for the same rock; rocks and plants number their own
 * @property {number} x unit direction from the body's centre
 * @property {number} y
 * @property {number} z
 * @property {number} size half its width, world units
 * @property {number} turn radians
 * @property {number} shape 0..ROCK_SHAPES - 1
 * @property {boolean} mossy whether it is damp enough for plants to have grown over it
 */

/** @returns {Rock} */
export const emptyRock = () => ({ id: 0, x: 0, y: 0, z: 0, size: 0, turn: 0, shape: 0, mossy: false });

/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** @param {import("./planet.js").Surface} surface */
export function createRocks(surface) {
  const { params: p, world } = surface;
  const salt = hashString128(`${world.seed}/rocks`)[0] | 0;
  const fields = createNoise3D(new Rng(world.seed).fork("rock-fields"));
  const cellLevel = Math.max(0, Math.min(13, Math.round(Math.log2(((Math.PI / 2) * p.radius) / CELL))));
  const lives = p.atmosphereHeight > 0 && p.look.vegetation > 0.2;
  const roll = new Float64Array(6);
  const d = [0, 0, 0];
  const water = emptyWater();
  const sample = emptySample();

  /**
   * The rock in one grid cell, if there is one.
   * @param {Rock} out
   * @param {number} face
   * @param {number} i
   * @param {number} j
   */
  function rockIn(out, face, i, j) {
    cellRandom(face, i, j, salt, roll);
    // The most any place holds, asked first: most cells need nothing more.
    if (roll[0] > 0.34) return false;
    const n = 2 ** cellLevel;
    cubeToSphere(face, ((i + 0.1 + 0.8 * roll[1]) / n) * 2 - 1, ((j + 0.1 + 0.8 * roll[2]) / n) * 2 - 1, d);
    const [x, y, z] = d;
    const f = p.radius / 85;
    // They lie in fields, with open ground between.
    const field = smoothstep(0.1, 0.75, fields(x * f, y * f, z * f));
    const e = surface.elevation(x, y, z, 8);
    if (p.ocean && e < 0.002) return false;
    surface.waterNear(x, y, z, water);
    const bank = 1 - smoothstep(0, 7, Math.abs(water.edge));
    const high = smoothstep(0.3, 0.55, e);
    let many = 0.012 + field * (0.05 + 0.2 * high) + 0.06 * high + 0.12 * bank + (p.craters > 0 ? 0.03 + 0.16 * field : 0);
    if (!lives) many += 0.03 * field;
    if (roll[0] > many) return false;
    // Small ones many, big ones few.
    const big = roll[3] ** 7;
    const size = 0.16 + 0.5 * roll[4] ** 2 + 2.6 * big * (0.4 + 0.6 * Math.max(high, field));
    // Only a stone that stands clear of it lies in the water.
    if (water.edge < 0 && size < 0.5 + Math.min(3, -water.edge) * 0.4) return false;
    world.climateInto(sample, x, y, z, e);
    out.id = (face * 8192 + i) * 8192 + j;
    out.x = x;
    out.y = y;
    out.z = z;
    out.size = size;
    out.turn = roll[5] * Math.PI * 2;
    out.shape = Math.min(ROCK_SHAPES - 1, Math.floor(((roll[5] * 7.3) % 1) * ROCK_SHAPES));
    out.mossy = lives && sample.temperature > 0.2 && sample.moisture + bank * 0.3 > 0.5 + 0.2 * roll[4] && e < 0.5;
    return true;
  }

  return {
    cellLevel,
    rockIn,
    /**
     * Every rock in a quadtree node, one after another in the same object.
     * @param {number} face
     * @param {number} level no deeper than `cellLevel`
     * @param {number} i
     * @param {number} j
     * @param {(rock: Rock) => void} visit
     */
    inNode(face, level, i, j, visit) {
      if (level > cellLevel) return;
      const n = 2 ** (cellLevel - level);
      const rock = emptyRock();
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) if (rockIn(rock, face, i * n + a, j * n + b)) visit(rock);
    },
    /**
     * Rocks within a distance of a point on the ground, nearest first: cover to hide behind.
     * @param {ArrayLike<number>} dir unit direction from the body's centre
     * @param {number} radius world units
     * @returns {(Rock & { distance: number })[]}
     */
    near(dir, radius) {
      /** @type {(Rock & { distance: number })[]} */
      const found = [];
      const rock = emptyRock();
      cellsNear(p.radius, cellLevel, dir, radius, (face, i, j) => {
        if (!rockIn(rock, face, i, j)) return;
        const distance = Math.hypot(rock.x - dir[0], rock.y - dir[1], rock.z - dir[2]) * p.radius;
        if (distance <= radius) found.push({ ...rock, distance });
      });
      return found.sort((a, b) => a.distance - b.distance || a.id - b.id);
    },
  };
}

/** @typedef {ReturnType<typeof createRocks>} Rocks */
