// @ts-check
// What stands in the way on a body's ground: trunks, stout plants and boulders. Whatever walks there asks this
// where it may go, and slides round what it meets. Leafy bushes, ferns, grass and pebbles are not in it: they
// give way. The stems are the ones the plants are drawn with (plantStems in plant-form.js), so nothing is
// solid that is not seen, and nothing that looks solid lets anything through.
//
//   const solids = createSolids(flora, rocks);
//   solids.move(dir, next, radius); // `next`, a unit direction, is moved to where the body can stand
//
// Pure and deterministic: a function of the ground alone, remembered a patch at a time.

import { emptyPlant, sphereToCube } from "./flora.js";
import { plantStems } from "./plant-form.js";

/** Width of a patch of ground whose solids are worked out together, world units, about. */
const PATCH = 32;
/** Patches remembered: a few hundred walkers' surroundings. */
const PATCHES = 768;
/** Rocks lower than this are stepped over. */
const STEP_OVER = 0.45;
/** Share of a rock's half width that is stone all the way round: its corners are knocked off. */
const ROCK_GIRTH = 0.88;
/** Numbers a solid: x y z of where it stands (a unit direction), its radius and its height, world units, and the plant it is part of. */
const FLOATS = 6;
/** The plant a rock is part of. */
export const ROCK = -1;
/** Furthest a solid can reach out of the patch it is kept in: stems stand off their plant's own middle. */
const OVERHANG = 9;

/**
 * @typedef {object} Solid
 * @property {number} x unit direction from the body's centre
 * @property {number} y
 * @property {number} z
 * @property {number} radius world units
 * @property {number} height above its ground, world units
 * @property {number} plant the number of the plant it is part of, or ROCK
 */

/**
 * @param {import("./flora.js").Flora} flora
 * @param {import("./rocks.js").Rocks} rocks of the same ground
 */
export function createSolids(flora, rocks) {
  const R = flora.surface.params.radius;
  const level = Math.max(0, Math.min(flora.cellLevel[0], rocks.cellLevel, Math.round(Math.log2(((Math.PI / 2) * R) / PATCH))));
  const across = 2 ** level;
  const stems = flora.species.map((s) => plantStems(s.genome, s.lineage));
  /** @type {Map<number, Float64Array>} */
  const patches = new Map();
  const plant = emptyPlant();
  const cube = [0, 0, 0];
  /** Patches round the last place asked about. @type {Float64Array[]} */
  const around = [];
  /** Their keys. @type {number[]} */
  const keys = [];

  /** @param {number} face @param {number} i @param {number} j */
  function patchAt(face, i, j) {
    const key = (face * across + i) * across + j;
    const known = patches.get(key);
    if (known) return known;
    /** @type {number[]} */
    const found = [];
    for (const s of /** @type {const} */ ([0, 1])) {
      flora.inNode(s, face, level, i, j, (q) => {
        for (const stem of stems[q.species]) {
          // Turned with the plant, on the ground's own east and north, as the plant is drawn.
          const c = Math.cos(q.turn);
          const n = Math.sin(q.turn);
          const x = ((c * stem.x - n * stem.z) * q.size) / R;
          const z = ((n * stem.x + c * stem.z) * q.size) / R;
          const flat = Math.hypot(q.x, q.z) || 1;
          const [ex, ez] = [-q.z / flat, q.x / flat];
          // North: towards +y along the ground.
          const [nx, ny, nz] = [-q.y * ez, flat, q.y * ex];
          const px = q.x + ex * x + nx * z;
          const py = q.y + ny * z;
          const pz = q.z + ez * x + nz * z;
          const len = Math.hypot(px, py, pz);
          found.push(px / len, py / len, pz / len, stem.radius * q.size, stem.height * q.size, q.id);
        }
      }, plant);
    }
    rocks.inNode(face, level, i, j, (q) => {
      if (q.size >= STEP_OVER) found.push(q.x, q.y, q.z, q.size * ROCK_GIRTH, q.size, ROCK);
    });
    const made = Float64Array.from(found);
    if (patches.size >= PATCHES) patches.delete(patches.keys().next().value ?? 0);
    patches.set(key, made);
    return made;
  }

  /**
   * Gather the patches with anything within a distance of a place.
   * @param {ArrayLike<number>} dir
   * @param {number} reach world units
   */
  function gather(dir, reach) {
    around.length = keys.length = 0;
    const [x, y, z] = [dir[0], dir[1], dir[2]];
    const flat = Math.hypot(x, z);
    const [ex, ez] = flat > 1e-6 ? [-z / flat, x / flat] : [1, 0];
    const [nx, ny, nz] = [-y * ez, flat, y * ex];
    // Probed more closely than the narrowest patch, so none in reach is missed.
    const n = Math.max(1, Math.ceil(reach / (PATCH * 0.5)));
    for (let b = -n; b <= n; b++) {
      for (let a = -n; a <= n; a++) {
        const u = (a * reach) / (n * R);
        const v = (b * reach) / (n * R);
        const px = x + ex * u + nx * v;
        const py = y + ny * v;
        const pz = z + ez * u + nz * v;
        const len = Math.hypot(px, py, pz);
        sphereToCube(px / len, py / len, pz / len, cube);
        const i = Math.min(across - 1, Math.floor(((cube[1] + 1) / 2) * across));
        const j = Math.min(across - 1, Math.floor(((cube[2] + 1) / 2) * across));
        const key = (cube[0] * across + i) * across + j;
        if (keys.includes(key)) continue;
        keys.push(key);
        around.push(patchAt(cube[0], i, j));
      }
    }
  }

  /**
   * Push a body out of whatever it stands in, in place.
   * @param {number[]} at unit direction
   * @param {number} radius
   * @param {number} above
   * @returns {boolean} whether it touched anything
   */
  function clear(at, radius, above) {
    let touched = false;
    // A few rounds settle a body in a nook between two trunks.
    for (let round = 0; round < 6; round++) {
      let moved = false;
      for (const patch of around) {
        for (let k = 0; k < patch.length; k += FLOATS) {
          if (patch[k + 4] < above) continue;
          const room = radius + patch[k + 3];
          const dx = (at[0] - patch[k]) * R;
          const dy = (at[1] - patch[k + 1]) * R;
          const dz = (at[2] - patch[k + 2]) * R;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= room * room * 0.999999) continue;
          let d = Math.sqrt(d2);
          let [ux, uy, uz] = [dx, dy, dz];
          if (d < 1e-6) {
            // Dead in the middle: any way out will do.
            const flat = Math.hypot(at[0], at[2]) || 1;
            [ux, uy, uz, d] = [-at[2] / flat, 0, at[0] / flat, 1];
          }
          const push = (room - Math.sqrt(d2)) / (d * R);
          at[0] += ux * push;
          at[1] += uy * push;
          at[2] += uz * push;
          const len = Math.hypot(at[0], at[1], at[2]);
          at[0] /= len;
          at[1] /= len;
          at[2] /= len;
          moved = touched = true;
        }
      }
      if (!moved) break;
    }
    return touched;
  }

  /**
   * How far into the solids gathered a body stands, world units: 0 when clear of them all.
   * @param {ArrayLike<number>} at
   * @param {number} radius
   * @param {number} above
   */
  function depth(at, radius, above) {
    let most = 0;
    for (const patch of around) {
      for (let k = 0; k < patch.length; k += FLOATS) {
        if (patch[k + 4] < above) continue;
        const d = Math.hypot(at[0] - patch[k], at[1] - patch[k + 1], at[2] - patch[k + 2]) * R;
        most = Math.max(most, radius + patch[k + 3] - d);
      }
    }
    return most;
  }

  return {
    /**
     * Everything solid within a distance of a place, nearest first: distances are to its side, not its middle.
     * @param {ArrayLike<number>} dir unit direction from the body's centre
     * @param {number} radius world units; tens of units, not hundreds
     * @returns {(Solid & { distance: number })[]}
     */
    near(dir, radius) {
      gather(dir, radius + OVERHANG);
      /** @type {(Solid & { distance: number })[]} */
      const out = [];
      for (const patch of around) {
        for (let k = 0; k < patch.length; k += FLOATS) {
          const distance = Math.hypot(patch[k] - dir[0], patch[k + 1] - dir[1], patch[k + 2] - dir[2]) * R - patch[k + 3];
          if (distance <= radius) out.push({ x: patch[k], y: patch[k + 1], z: patch[k + 2], radius: patch[k + 3], height: patch[k + 4], plant: patch[k + 5], distance });
        }
      }
      return out.sort((a, b) => a.distance - b.distance);
    },
    /**
     * Walk from one place towards another, stopping at what is solid and sliding round it.
     * @param {ArrayLike<number>} from unit direction from the body's centre, where it stands now
     * @param {number[]} to where it would go; changed in place to where it gets to, a unit direction
     * @param {number} radius the body's own, world units
     * @param {number} [above] how high off the ground it is: solids no taller than this pass beneath it
     * @returns {boolean} whether anything was in its way
     */
    move(from, to, radius, above = 0) {
      const span = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * R;
      // In strides shorter than the body is wide, so a fast one never jumps a trunk; a leap past all reason
      // (a flight, a landing) is only cleared where it ends.
      const stride = Math.max(0.05, radius * 0.7);
      const steps = span > 400 ? 1 : Math.max(1, Math.ceil(span / stride));
      const step = span > 400 ? null : [(to[0] - from[0]) / steps, (to[1] - from[1]) / steps, (to[2] - from[2]) / steps];
      const at = step ? [from[0], from[1], from[2]] : [to[0], to[1], to[2]];
      let touched = false;
      for (let k = 0; k < steps; k++) {
        const [x, y, z] = at;
        if (step) {
          at[0] += step[0];
          at[1] += step[1];
          at[2] += step[2];
        }
        const len = Math.hypot(at[0], at[1], at[2]);
        at[0] /= len;
        at[1] /= len;
        at[2] /= len;
        gather(at, radius + OVERHANG);
        if (!clear(at, radius, above)) continue;
        touched = true;
        // A gap too narrow for it: it stays where it was, unless it stood deeper in something there.
        const stuck = depth(at, radius, above);
        if (stuck > 0.01 && step && depth([x, y, z], radius, above) < stuck) {
          at[0] = x;
          at[1] = y;
          at[2] = z;
          break;
        }
      }
      to[0] = at[0];
      to[1] = at[1];
      to[2] = at[2];
      return touched;
    },
  };
}

/** @typedef {ReturnType<typeof createSolids>} Solids */
