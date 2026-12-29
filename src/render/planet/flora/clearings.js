// @ts-check
// Ground kept clear of plants and rocks because something is built on it. The world still says what would grow
// there: a clearing only leaves it out of the drawing, so it can come and go without the ground being made again.
// Pure: numbers in, numbers out.

/**
 * @typedef {object} Clearing
 * @property {ArrayLike<number>} dir where its middle is, a unit direction from the planet's centre
 * @property {number} radius world units; nothing drawn reaches further in than this
 * @property {boolean} [foot] only what has its foot in it goes: one tree felled among others
 */

/** Whether two lists clear the same ground. @param {readonly Clearing[]} a @param {readonly Clearing[]} b */
export const sameClearings = (a, b) =>
  a.length === b.length && a.every((c, k) => c.radius === b[k].radius && c.foot === b[k].foot && c.dir[0] === b[k].dir[0] && c.dir[1] === b[k].dir[1] && c.dir[2] === b[k].dir[2]);

/**
 * How far a place lies from a clearing's middle, measured across the flat ground of the clearing.
 * @param {Clearing} c
 * @param {number} x from the planet's centre, world units
 * @param {number} y
 * @param {number} z
 */
function across(c, x, y, z) {
  const up = x * c.dir[0] + y * c.dir[1] + z * c.dir[2];
  // The far side of the world is not under it.
  if (up <= 0) return Infinity;
  return Math.sqrt(Math.max(0, x * x + y * y + z * z - up * up));
}

/**
 * The clearings that reach into a ball of ground.
 * @param {readonly Clearing[]} clearings
 * @param {ArrayLike<number>} centre world units from the planet's centre
 * @param {number} bound its radius
 * @param {number} reach the widest thing that stands in it
 * @returns {readonly Clearing[]}
 */
export const clearingsNear = (clearings, centre, bound, reach) =>
  clearings.length ? clearings.filter((c) => across(c, centre[0], centre[1], centre[2]) < c.radius + bound + reach) : clearings;

/**
 * Copy the instances that stand clear of every clearing, crowns and all.
 * @param {Float32Array} from instances, each starting with the x y z of its foot
 * @param {number} first
 * @param {number} count
 * @param {number} floats numbers per instance
 * @param {(at: number) => number} spreadAt how far the instance whose numbers start there reaches from its foot
 * @param {readonly Clearing[]} clearings
 * @param {Float32Array} to
 * @param {number} into the first number to write
 * @returns {number} how many were copied
 */
export function copyClear(from, first, count, floats, spreadAt, clearings, to, into) {
  let kept = 0;
  for (let i = first; i < first + count; i++) {
    const o = i * floats;
    const spread = spreadAt(o);
    let clear = true;
    for (const c of clearings) if (across(c, from[o], from[o + 1], from[o + 2]) < c.radius + (c.foot ? 0 : spread)) clear = false;
    if (!clear) continue;
    for (let k = 0; k < floats; k++) to[into + kept * floats + k] = from[o + k];
    kept++;
  }
  return kept;
}
