// @ts-check
// Solids described by their sections: a run from tail to nose with a rounded outline at every step. One
// description gives the mesh to draw (src/render/build/loft-mesh.js), whether a point is inside (so volume,
// front and skin can be measured) and where on the skin a thing sits when the solid is stretched, so what is
// drawn and what is measured can never disagree. Knows nothing of ships or buildings. Pure.
//
// Space: a solid's own, its middle at the origin. A run along x goes tail (-x) to nose (+x) and its sections
// lie in y (up) and z (right); a run along y goes foot to top and its sections lie in x and z.

/** @typedef {import("./turn.js").Vec3} Vec3 */

/**
 * One step of the run: how far along (0..1), then shares of the full size: half across, half up, half down;
 * then how square the outline is (2 an ellipse, 8 a box with soft corners) and how far its middle is lifted.
 * On a run along y "up" and "down" are both to the sides (z), and the middle moves along x.
 * @typedef {[number, number, number, number, number, number]} Step
 */

/**
 * An end: how much of the run it rounds over, and how much of the outline closes in (1 a dome, 0.1 a flat face
 * with a soft edge).
 * @typedef {[number, number]} End
 */

/**
 * A hollow along the top, as in an open boat; a tub, with a flat floor between walls (`depth` how far down it goes
 * towards the run's middle, `wall` how thick they are, both shares); or flutes round the outline, as in a spoked wheel.
 * @typedef {{ kind: "hollow", depth: number, width: number, from: number, to: number } | { kind: "tub", depth: number, wall: number, from: number, to: number } | { kind: "flutes", count: number, depth: number }} Carve
 */

/**
 * @typedef {object} Loft
 * @property {"x" | "y"} axis
 * @property {readonly Step[]} steps
 * @property {End} tail
 * @property {End} nose
 * @property {Carve} [carve]
 */

/**
 * How a solid is drawn out: its full size along x, y and z, and three morphs of -1..1.
 * @typedef {object} LoftForm
 * @property {ArrayLike<number>} size
 * @property {number} nose thinner or fatter towards the nose (or top)
 * @property {number} tail
 * @property {number} bend the middle bowed down (or up) against the ends
 */

/** @typedef {{ a: number, up: number, down: number, square: number, lift: number }} Section */

/** The least and most a morph does to an end. */
const PINCH = 0.94;
const SWELL = 0.9;

/** Slopes for a smooth curve through the steps that never overshoots them. @type {WeakMap<readonly Step[], number[][]>} */
const slopes = new WeakMap();
/** @param {readonly Step[]} steps */
function slopesOf(steps) {
  let m = slopes.get(steps);
  if (m) return m;
  m = steps.map(() => [0, 0, 0, 0, 0, 0]);
  for (let c = 1; c < 6; c++) {
    const d = [];
    for (let i = 0; i + 1 < steps.length; i++) d.push((steps[i + 1][c] - steps[i][c]) / Math.max(1e-6, steps[i + 1][0] - steps[i][0]));
    for (let i = 0; i < steps.length; i++) {
      const l = d[i - 1] ?? d[i];
      const r = d[i] ?? d[i - 1];
      m[i][c] = l * r <= 0 ? 0 : (2 * l * r) / (l + r);
    }
  }
  slopes.set(steps, m);
  return m;
}

/** How far an end has closed at t: 1 along the body. @param {number} from distance from the end, share of the run @param {End} end */
function closing(from, end) {
  if (from >= end[0]) return 1;
  const u = 1 - Math.max(0, from) / end[0];
  return 1 - end[1] * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
}

/**
 * The outline at a step of the run, in the solid's own units. Reused: copy what is kept.
 * @param {Loft} loft @param {LoftForm} form @param {number} t 0..1
 * @param {Section} [out]
 * @returns {Section}
 */
export function sectionAt(loft, form, t, out = { a: 0, up: 0, down: 0, square: 2, lift: 0 }) {
  const { steps } = loft;
  const m = slopesOf(steps);
  let i = 0;
  while (i + 2 < steps.length && t > steps[i + 1][0]) i++;
  const p = steps[i];
  const q = steps[i + 1] ?? p;
  const h = Math.max(1e-6, q[0] - p[0]);
  const u = Math.max(0, Math.min(1, (t - p[0]) / h));
  const u2 = u * u;
  const u3 = u2 * u;
  const at = (/** @type {number} */ c) => (2 * u3 - 3 * u2 + 1) * p[c] + (u3 - 2 * u2 + u) * h * m[i][c] + (3 * u2 - 2 * u3) * q[c] + (u3 - u2) * h * m[i + 1 < m.length ? i + 1 : i][c];
  // The morphs work on the outer half of the run each, softly.
  const n = Math.max(0, 2 * t - 1);
  const b = Math.max(0, 1 - 2 * t);
  const morph = (/** @type {number} */ k, /** @type {number} */ s) => 1 + (k < 0 ? k * PINCH : k * SWELL) * s * s * (3 - 2 * s);
  const fat = morph(form.nose, n) * morph(form.tail, b) * closing(t, loft.tail) * closing(1 - t, loft.nose);
  const [lx, ly, lz] = [form.size[0], form.size[1], form.size[2]];
  const flat = loft.axis === "x";
  const tall = flat ? ly : lz;
  out.a = at(1) * (flat ? lz : lx) * fat;
  out.up = at(2) * tall * fat;
  out.down = at(3) * tall * fat;
  out.square = at(4);
  const bow = 2 * t - 1;
  out.lift = at(5) * (flat ? ly : lx) + form.bend * 0.32 * (flat ? lx : ly) * (bow * bow - 0.33);
  return out;
}

/** The carving's share of the outline. @param {Loft} loft @param {number} t @param {number} angle from the side (z, or x) towards up */
function carved(loft, t, angle) {
  const c = loft.carve;
  if (!c || c.kind === "tub") return 1;
  if (c.kind === "flutes") return 1 - c.depth * (0.5 - 0.5 * Math.cos(c.count * angle));
  let off = Math.abs(angle - Math.PI / 2);
  if (off > Math.PI) off = 2 * Math.PI - off;
  const across = 1 - smooth((off / c.width - 0.5) / 0.5);
  const along = smooth((t - c.from) / 0.1) * smooth((c.to - t) / 0.1);
  return 1 - c.depth * across * along;
}

/** How high a tub's floor is over the run's middle; at its ends it rises to the rim. @param {{ depth: number, from: number, to: number }} tub @param {number} tall @param {number} t */
export const floorAt = (tub, tall, t) => tall * (1 - tub.depth * smooth((t - tub.from) / 0.03) * smooth((tub.to - t) / 0.03));

/** @param {number} x */
const smooth = (x) => {
  const u = Math.max(0, Math.min(1, x));
  return u * u * (3 - 2 * u);
};

/**
 * How far the skin is from the run's middle, at an angle from the side towards up.
 * @param {Loft} loft @param {Section} s @param {number} t @param {number} angle
 */
export function reachAt(loft, s, t, angle) {
  const c = Math.abs(Math.cos(angle));
  const k = Math.sin(angle);
  const tall = k >= 0 ? s.up : s.down;
  if (s.a < 1e-9 || tall < 1e-9) return 0;
  const n = s.square;
  const out = Math.pow(Math.pow(c / s.a, n) + Math.pow(Math.abs(k) / tall, n), -1 / n);
  const tub = loft.carve;
  if (tub?.kind !== "tub") return out * carved(loft, t, angle);
  // Whatever would leave through the open top is stopped by the floor; the walls are met from outside.
  return k > 0 && out * c < s.a * (1 - tub.wall) ? Math.min(out, floorAt(tub, tall, t) / k) : out;
}

/**
 * A point given by where it is along the run, round it and out from its middle (1 on the skin).
 * @param {Loft} loft @param {LoftForm} form @param {number} t @param {number} angle @param {number} out @param {number} [past] beyond an end of the run, units
 * @returns {Vec3}
 */
export function pointAt(loft, form, t, angle, out, past = 0) {
  const s = sectionAt(loft, form, t);
  const r = reachAt(loft, s, t, angle) * out;
  const side = Math.cos(angle) * r;
  const high = Math.sin(angle) * r + (loft.axis === "x" ? s.lift : 0);
  if (loft.axis === "x") return [(t - 0.5) * form.size[0] + past, high, side];
  return [side + s.lift, (t - 0.5) * form.size[1] + past, high];
}

/**
 * Where a point is by the solid's own measure; `out` below 1 is inside. The opposite of `pointAt`, but close to
 * the run's middle line, where round and out mean little.
 * @param {Loft} loft @param {LoftForm} form @param {ArrayLike<number>} p
 * @returns {{ t: number, angle: number, out: number, past: number }}
 */
export function placeOf(loft, form, p) {
  const flat = loft.axis === "x";
  const run = flat ? p[0] / form.size[0] + 0.5 : p[1] / form.size[1] + 0.5;
  // Just short of the very ends, where the outline has closed to nothing.
  const t = Math.max(0.02, Math.min(0.98, run));
  const s = sectionAt(loft, form, t);
  const side = flat ? p[2] : p[0] - s.lift;
  const high = flat ? p[1] - s.lift : p[2];
  const angle = Math.atan2(high, side);
  const r = reachAt(loft, s, t, angle);
  return { t, angle, out: Math.hypot(side, high) / Math.max(1e-6, r), past: (run - t) * (flat ? form.size[0] : form.size[1]) };
}

const held = { a: 0, up: 0, down: 0, square: 2, lift: 0 };
/** Whether a point is inside, `grow` a share larger. @param {Loft} loft @param {LoftForm} form @param {number} x @param {number} y @param {number} z @param {number} [grow] */
export function within(loft, form, x, y, z, grow = 0) {
  const flat = loft.axis === "x";
  const t = flat ? x / form.size[0] + 0.5 : y / form.size[1] + 0.5;
  if (t < -grow || t > 1 + grow) return false;
  const s = sectionAt(loft, form, Math.max(0.02, Math.min(0.98, t)), held);
  const side = flat ? z : x - s.lift;
  const high = flat ? y - s.lift : z;
  const tall = high >= 0 ? s.up : s.down;
  // Cheap ways out first: this is asked many thousands of times.
  const k = 1 + grow;
  if (Math.abs(side) > s.a * k || Math.abs(high) > tall * k) return false;
  if (!loft.carve && s.square >= 2 && Math.pow(Math.abs(side) / s.a, 2) + Math.pow(Math.abs(high) / tall, 2) < 1) return true;
  return Math.hypot(side, high) <= reachAt(loft, s, t, Math.atan2(high, side)) * k;
}
