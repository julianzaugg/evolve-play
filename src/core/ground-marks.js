// @ts-check
// What has been done to a world's ground: craters, mounds, pits, levelled places and volcanoes, as a short
// list of plain data laid over the ground the seed gives. The ground itself is never stored: a place's height
// is worked out from the seed and then from each mark that reaches it, in the order they were made, so the
// same list gives the same ground in the game, in the terrain workers and after loading. Pure.

/**
 * @typedef {object} Mark
 * @property {"mound" | "pit" | "level" | "crater" | "cone" | "canyon"} kind
 * @property {number[]} dir where its middle is, a unit direction from the planet's centre
 * @property {number} radius world units: a crater's to its rim, a canyon's from its middle line to its brink, any other's to where it ends
 * @property {number} amount world units: how high or deep; for level ground, the height it is brought to
 * @property {number} share 0..1 how far level ground has been brought to its height, or a canyon has torn open; 1 for the rest
 * @property {number[]} [way] which way a canyon runs, a unit tangent at `dir`
 * @property {number} [long] a canyon's whole length, world units
 * @property {number} burn 0..1 how scorched it is left: bare and black
 */

/** Most marks kept on a world. Past it the oldest is forgotten, and the ground there is as the seed has it. */
export const MARKS_MOST = 420;
/** How far past its radius a kind of mark reaches, in radii: a crater throws its rim and rays outside it. */
const REACHES = Object.freeze({ mound: 1, pit: 1, level: 1, crater: 1.8, cone: 1.05, canyon: 2.6 });
/** A volcano's mouth, as a share of its radius. */
export const MOUTH = 0.17;

/** How far from its middle a mark changes anything, world units. The edges wander, so with some to spare. @param {Mark} m */
export const reachOf = (m) => m.radius * REACHES[m.kind] * 1.16 + (m.long ?? 0) * 0.62;

/** @param {number} a @param {number} b @param {number} v */
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** @param {number} v */
const square = (v) => v * v;

/**
 * Height of the ground under one mark.
 * @param {Mark} m
 * @param {number} t distance from its middle, in its radii
 * @param {number} h height without it
 */
function shaped(m, t, h) {
  const a = m.amount;
  if (m.kind === "level") return h + (a - h) * m.share * (1 - smooth(0.55, 1, t));
  if (m.kind === "crater") {
    // A flat floor, a wall, a raised rim, and what was thrown out fading beyond; big ones rebound in the middle.
    const bowl = t < 1 ? smooth(0.35, 1, t) - 1 : 0;
    const rim = Math.exp(-square((t - 1.02) / 0.24)) * 0.36 * (1 - smooth(1.5, 1.8, t));
    const peak = m.radius > 70 ? Math.exp(-square(t / 0.17)) * 0.42 : 0;
    return h + a * (bowl + rim + peak);
  }
  if (m.kind === "cone") {
    if (t >= 1) return h;
    const flank = Math.pow(1 - Math.max(t, MOUTH), 1.45);
    return h + a * (flank - (t < MOUTH ? 0.26 * (1 - square(t / MOUTH)) : 0));
  }
  if (t >= 1) return h;
  const dome = square(1 - t * t);
  return h + (m.kind === "pit" ? -a : a) * dome;
}

/** Where a place lies in a canyon, written afresh each time it is asked. */
const canyon = { off: 0, full: 0 };
/** How low a canyon is cut at most, world units above the sea: it stays dry. */
const DRY = 1.4;

/**
 * Height of the ground in a canyon: swollen brinks, walls in three steps, a flat floor.
 * @param {Mark} m @param {number} off from its middle line, in half widths @param {number} full 0..1 of its depth here @param {number} h height without it
 */
function carved(m, off, full, h) {
  const brink = h + m.amount * 0.32 * full * (1 - smooth(1, 2.3, off));
  if (off >= 1) return brink;
  const down = (1 - smooth(0.32, 1, off)) * 3;
  const step = Math.min(2, Math.floor(down));
  const cut = 0.3 * (down / 3) + 0.7 * ((step + smooth(0.3, 0.75, down - step)) / 3);
  return Math.max(Math.min(h, DRY), brink - m.amount * 1.32 * full * cut);
}

/** How burnt one mark leaves the ground. @param {Mark} m @param {number} t */
const burnt = (m, t) => m.burn * (m.kind === "crater" ? 1 - smooth(0.85, 1.6, t) : 1 - smooth(0.75, 1, t));

/**
 * The marks on a world, asked about place by place.
 * @param {readonly Mark[]} marks read afresh each time, so marks can be added or grow
 * @param {number} radius the body's, world units
 * @param {(x: number, y: number, z: number) => number} noise -1..1, so that no edge is a perfect circle
 */
export function markReader(marks, radius, noise) {
  /** Distance in the mark's radii, or -1 out of its reach. @param {Mark} m @param {number} x @param {number} y @param {number} z */
  const across = (m, x, y, z) => {
    const [a, b, c] = m.dir;
    const d2 = (square(x - a) + square(y - b) + square(z - c)) * radius * radius;
    const most = reachOf(m);
    if (d2 > most * most) return -1;
    const f = (radius / m.radius) * 1.7;
    const ragged = m.kind === "cone" ? 0.09 : m.kind === "crater" ? 0.075 : 0.05;
    return (Math.sqrt(d2) / m.radius) * (1 + ragged * noise(x * f, y * f, z * f) + ragged * 0.45 * noise(x * f * 3.1, y * f * 3.1, z * f * 3.1));
  };
  /**
   * Where a place lies in a canyon: how far from its winding middle line, in its half widths, and how much of its
   * depth it has there, less towards the ends.
   * @param {Mark} m @param {number} x @param {number} y @param {number} z
   */
  const inCanyon = (m, x, y, z) => {
    const [a, b, c] = m.dir;
    const [i, j, k] = /** @type {number[]} */ (m.way);
    const long = m.long ?? 1;
    const reach = reachOf(m);
    canyon.full = 0;
    if ((square(x - a) + square(y - b) + square(z - c)) * radius * radius > reach * reach) return canyon;
    const u = (x * i + y * j + z * k) * radius;
    const v = (x * (b * k - c * j) + y * (c * i - a * k) + z * (a * j - b * i)) * radius;
    const open = (long / 2) * m.share;
    const end = Math.abs(u) / Math.max(1, open);
    if (end >= 1) return canyon;
    // The line winds, through its middle; the brinks come and go.
    const f = 2.6 / long;
    const winds = (/** @type {number} */ s) => noise(a * 31 + s * f * 2, b * 31, c * 31) + 0.35 * noise(a * 57 + s * f * 5.3, b * 57, c * 57);
    const line = (winds(u) - winds(0)) * long * 0.13;
    const g = radius / (m.radius * 1.1);
    const wide = m.radius * (1 + 0.28 * noise(x * g, y * g, z * g) + 0.12 * noise(x * g * 2.9, y * g * 2.9, z * g * 2.9));
    canyon.off = Math.abs(v - line) / wide;
    canyon.full = 1 - smooth(0.66, 1, end);
    return canyon;
  };
  return {
    /** Height of a place with every mark laid over it. @param {number} x @param {number} y @param {number} z @param {number} h */
    height(x, y, z, h) {
      for (const m of marks) {
        if (m.kind === "canyon") {
          const { off, full } = inCanyon(m, x, y, z);
          if (full > 0) h = carved(m, off, full, h);
          continue;
        }
        const t = across(m, x, y, z);
        if (t >= 0) h = shaped(m, t, h);
      }
      return h;
    },
    /** How burnt it is, 0..1. @param {number} x @param {number} y @param {number} z */
    burn(x, y, z) {
      let most = 0;
      for (const m of marks) {
        if (m.burn <= most) continue;
        if (m.kind === "canyon") {
          const { off, full } = inCanyon(m, x, y, z);
          most = Math.max(most, m.burn * Math.min(1, full * 3) * (1 - smooth(0.95, 1.2, off)));
          continue;
        }
        const t = across(m, x, y, z);
        if (t >= 0) most = Math.max(most, burnt(m, t));
      }
      return most;
    },
  };
}
