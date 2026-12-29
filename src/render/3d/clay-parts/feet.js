// @ts-check
// Feet, drawn by code: soft feet with toes that curl, hooves, and hard insect feet. Each stands on z = 0, reaching along x,
// its ankle's socket above the origin at the height the foot of its kind has in the body's plans (limb-plans.js: 0.22 for
// a paw, 0.5 for a talon, 0.46 for a hoof), and carries nothing above it. The padded paw is in limbs.js.

import { add, bump, clamp, dial, egg, lerp, melted, moved, peg, relief, smooth, sub, surface, sweep, through, unit, web } from "./clay.js";
import { chain, limberTube } from "./clay-chain.js";
import { graph, placed, sewn, spike } from "./clay-kit.js";
import { flesh, limber } from "./limbs.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */
/** @typedef {import("./clay.js").Lump} Lump */
/** @typedef {Parameters<typeof limber>[1][number]} Digit */
/** @typedef {(p: V3) => [number, number]} Of */

const DEG = Math.PI / 180;

/**
 * A toe set out from a place: `lens` its bones' lengths over the ground, `up` each joint's height, `turn` which way it points, degrees from ahead to the left.
 * @param {{ at: [number, number], turn: number, lens: number[], up: number[], thick: number[], bend?: number[], swing?: number }} o `swing` how much further it turns out by its tip
 * @returns {Digit}
 */
export function toe({ at, turn, lens, up, thick, bend, swing = 0 }) {
  const joints = [/** @type {V3} */ ([at[0], at[1], up[0]])];
  lens.forEach((l, i) => {
    const a = (turn + (swing * i) / Math.max(1, lens.length - 1)) * DEG;
    const p = joints[i];
    joints.push([p[0] + l * Math.cos(a), p[1] + l * Math.sin(a), up[i + 1]]);
  });
  return { joints, thick, bend: bend ?? lens.map((_, i) => [0.42, 0.55, 0.6][i] ?? 0.5), port: "toeCurl" };
}

/** The way a toe's end points along the ground. @param {Digit} d */
const ahead = (d) => {
  const n = d.joints.length;
  const v = sub(d.joints[n - 1], d.joints[n - 2]);
  return unit([v[0], v[1], 0]);
};

/** The collar the leg's cuff sinks into. @param {number} h the socket's height @param {number} [r] @returns {Lump} */
const collar = (h, r = 0.185) => ({ from: [0, 0, h - 0.005], r: [r, r, 0.07] });

/**
 * The flesh of a foot, toes and all, flat where it stands. @param {Clay} m @param {Digit[]} digits @param {Lump[]} lumps
 * @param {{ cells: number, melt?: number, from?: (d: Digit, i: number) => V3, pale?: [number, number], fold?: (p: V3) => number, floor?: number }} o
 * @returns {Of}
 */
export function soft(m, digits, lumps, { cells, melt = 0.05, from, pale = [0.14, 0.42], fold, floor = 0.012 }) {
  const { of } = limber(m, digits);
  const all = [...lumps];
  digits.forEach((d, i) => all.push(...flesh(d, i + 1, from ? from(d, i) : [d.joints[0][0] * 0.35, d.joints[0][1] * 0.6, d.joints[0][2]], melt)));
  const flat = (/** @type {V3} */ p) => /** @type {V3} */ ([p[0], p[1], p[2] < 0.03 ? floor + 0.018 * Math.exp((p[2] - 0.03) / 0.018) : p[2]]);
  let shape = melted(all, m.n(cells, 18));
  if (fold) shape = relief(shape, (p) => fold(p));
  m.add(moved(shape, flat), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.6 * smooth(pale[0], pale[1], Math.hypot(p[0], p[1])) }, of);
  return of;
}

/** A pad pressed flat under a foot. @param {Clay} m @param {V3} at @param {V3} r @param {V3} dir @param {Of} of */
export function pad(m, at, r, dir, of) {
  const y = /** @type {V3} */ ([-dir[1], dir[0], 0]);
  m.add(moved(egg([0, 0, 0], r, m.n(8, 5), m.n(16, 8)), (p) => [at[0] + dir[0] * p[0] + y[0] * p[1], at[1] + dir[1] * p[0] + y[1] * p[1], Math.max(0, at[2] + p[2])]), { a: "crease", b: "soft", mix: () => 0.25 }, of);
}

/** A claw out of a toe's end. @param {Clay} m @param {Digit} d @param {{ long: number, thick: number, droop?: number, rise?: number, curl?: number, flat?: number, back?: number, blunt?: number }} o @param {Of | number} of */
export function claw(m, d, { long, thick, droop = 0.35, rise = 0.02, curl = 0.42, flat = 0.8, back = 0.5, blunt = 0.12 }, of) {
  const n = d.joints.length;
  const dir = ahead(d);
  const root = add(add(d.joints[n - 1], dir, -d.thick[n - 1] * (1 + back)), [0, 0, 1], rise);
  m.add(spike(m, root, [dir[0], dir[1], 0.35 - droop], [0, 0, -1], { long: long + d.thick[n - 1], thick, curl, flat, blunt, steps: 9, round: 11 }), { a: "hornDark", b: "horn", mix: (s) => 0.04 + 0.28 * smooth(0.3, 1, s) }, of);
}

/** Broad scales lapping down the top of a toe, as a bird's. @param {Clay} m @param {Digit} d @param {number} each how many to a bone @param {Of} of */
function scutes(m, d, each, of) {
  for (let k = 0; k + 1 < d.joints.length; k++) {
    const [a, b] = [d.joints[k], d.joints[k + 1]];
    const dir = unit(sub(b, a));
    for (let i = 0; i < each; i++) {
      const u = (i + 0.55) / each;
      const r = lerp(d.thick[k], d.thick[k + 1], u);
      const at = add(/** @type {V3} */ ([lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)]), [0, 0, 1], r * 0.82);
      const l = Math.hypot(...sub(b, a)) / each;
      m.add(moved(egg([0, 0, 0], [l * 0.62, r * 0.78, r * 0.36], m.n(6, 4), m.n(11, 6)), placed(at, add(dir, [0, 0, 1], -0.12), [0, 0, 1])), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.35 + 0.4 * smooth(-0.3, 0.6, dirOf(sub(p, at), dir) / l) }, of);
    }
  }
}
const dirOf = (/** @type {V3} */ v, /** @type {V3} */ d) => v[0] * d[0] + v[1] * d[1] + v[2] * d[2];

/** A web of skin between two toes, its edge curving in between their tips; it bends with them. @param {Clay} m @param {Digit} p @param {Digit} q @param {number} far how far along the toes it reaches @param {number} dip how deep its edge curves in */
function webbing(m, p, q, far, dip) {
  const [a, b] = [p, q].map((d) => through(d.joints));
  const mid = (/** @type {number} */ k) => /** @type {V3} */ (p.joints[k].map((x, i) => (x + q.joints[k][i]) / 2));
  let parent = 0;
  const bones = p.bend.map((angle, k) => {
    const v = sub(mid(k + 1), mid(k));
    parent = m.bone({ name: `web.${k}`, pivot: mid(k), axis: unit([-v[1], v[0], 0]), angle, port: "toeCurl", parent });
    return parent;
  });
  const at = [0];
  for (let k = 1; k < p.joints.length; k++) at.push(at[k - 1] + Math.hypot(...sub(mid(k), mid(k - 1))));
  const whole = at[at.length - 1];
  const place = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ h) => {
    const reach = far * (1 - dip * Math.sin(Math.PI * u));
    const [x, y] = [a(v * reach), b(v * reach)];
    const c = /** @type {V3} */ ([lerp(x[0], y[0], u), lerp(x[1], y[1], u), lerp(x[2], y[2], u)]);
    // It sags a little between the toes and lies low.
    return /** @type {V3} */ ([c[0], c[1], Math.max(0.012, c[2] * lerp(0.75, 0.5, v) - 0.02 * Math.sin(Math.PI * u)) + h * 0.011]);
  };
  const s = web(m.n(9, 5), m.n(11, 6), place);
  let i = 0;
  m.add(s, { a: "membrane", b: "ray", mix: (v) => 0.35 * smooth(0.7, 1, v) }, () => {
    const s0 = s.at[2 * i++] * far * whole;
    /** @type {[number, number]} */
    let out = [0, 0];
    bones.forEach((bone, k) => {
      const w = p.thick[k] * 1.15;
      if (s0 > at[k] - w) out = [bone, smooth(at[k] - w, at[k] + w, s0)];
    });
    return out;
  });
}

/** The flesh under a bird's ankle, where the toes come together. @param {number} [wide] @returns {Lump[]} */
const birdAnkle = (wide = 1) => [
  collar(0.5, 0.175),
  { from: [0.0, 0, 0.41], to: [0.09, 0, 0.27], r: 0.158, end: 0.15 * wide, melt: 0.06 },
  { from: [0.13, 0, 0.17], r: [0.16, 0.16 * wide, 0.13], melt: 0.08 },
];

/** One hoof: a wall that spreads to the ground, a soft roll above it, and its sole. @param {Clay} m @param {{ at: [number, number], wide: number, long: number, high: number, lean: number, turn?: number, inner?: number, bone: number, bell?: number, ground?: number }} o `lean` how far back its top is; `inner` a flat side towards the middle (1 left, -1 right) */
function hoof(m, { at, wide, long, high, lean, turn = 0, inner = 0, bone, bell = 0.78, ground = 0 }) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  /** The outline: longer ahead, flat behind; `k` its size. @param {number} g @param {number} k @param {number} z @returns {V3} */
  const ring = (g, k, z) => {
    const [cx, sy] = [Math.cos(g), Math.sin(g)];
    const x = (cx > 0 ? long * cx : long * 0.72 * Math.sign(cx) * Math.abs(cx) ** 0.75) * k;
    const side = inner && sy * inner < 0 ? 0.5 : 1;
    const y = wide * Math.sign(sy) * Math.abs(sy) ** 0.85 * k * side;
    const back = lean * (z / high);
    return [at[0] + (x - back) * c - y * s, at[1] + (x - back) * s + y * c, ground + z];
  };
  // From the middle of the sole, out, round the toe, and up the wall.
  const line = graph([[0, 0], [0.18, 0.72], [0.26, 0.96], [0.32, 1.0], [0.42, 0.985], [0.85, bell], [1, bell * 0.94]]);
  const rise = graph([[0, 0.016], [0.18, 0.012], [0.26, 0.0], [0.32, 0.02], [0.42, 0.16 * high], [0.85, 0.96 * high], [1, high]]);
  m.add(surface(m.n(22, 11), m.n(26, 11), (q, t) => ring(t * 2 * Math.PI, line(q), rise(q)), { first: true }), { a: "hornDark", b: "horn", mix: (q, t, p) => 0.03 + 0.2 * smooth(0.45, 0.3, q) + 0.07 * Math.max(0, Math.sin((p[2] - ground) * 95)) * smooth(0.45, 0.55, q) }, bone);
  // The coronet: a soft roll where the horn starts.
  m.add(
    sewn(surface(m.n(26, 12), m.n(10, 6), (u, v) => {
      const [g, q] = [u * 2 * Math.PI, v * 2 * Math.PI];
      const p = ring(g, bell * 0.95 + 0.105 * Math.cos(q), high);
      return [p[0], p[1], p[2] + 0.04 * Math.sin(q)];
    })),
    { a: "soft", b: "crease", mix: () => 0.18 },
    bone,
  );
}

/** Two small hard dew claws behind. @param {Clay} m @param {V3} at the left one's @param {number} r */
function dewClaws(m, at, r) {
  m.pair(moved(egg([0, 0, 0], [r * 1.3, r * 0.85, r * 0.8], m.n(8, 5), m.n(12, 6)), placed(at, [-0.75, 0.2, -0.7], [0, 0, 1])), { a: "hornDark", b: "horn", mix: () => 0.12 });
}

/** A hard round cap where a leg of horn meets a foot of horn. @param {Clay} m @param {number} h @param {number} [r] */
const cap = (m, h, r = 0.165) => m.add(egg([0, 0, h - 0.065], [r, r, 0.078], m.n(10, 6), m.n(20, 10)), { a: "hornDark", b: "horn", mix: () => 0.5 });

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const FEET = {
  // An eagle's or an owl's: three long toes ahead and one behind, scaled on top, padded below, great dark talons.
  talonFoot(m, a, b) {
    const k = dial(a, 0.78, 1, 1.35);
    const tal = dial(b, 0.09, 0.2, 0.34);
    const digits = [-33, 0, 33].map((turn, i) => {
      const mid = i === 1 ? 1.12 : 0.95;
      return toe({ at: [0.17, turn * 0.0032], turn, lens: [0.18 * k * mid, 0.17 * k * mid, 0.15 * k * mid], up: [0.17, 0.14, 0.105, 0.085], thick: [0.095, 0.088, 0.082, 0.072] });
    });
    digits.push(toe({ at: [0.0, 0], turn: 180, lens: [0.17 * k ** 0.5, 0.15 * k ** 0.5], up: [0.17, 0.14, 0.09], thick: [0.088, 0.08, 0.07], bend: [0.45, 0.6] }));
    const of = soft(m, digits, birdAnkle(), { cells: 60, melt: 0.04, from: (d, i) => (i === 3 ? [0.1, 0, 0.17] : [0.08, d.joints[0][1] * 0.6, 0.17]) });
    for (const d of digits) {
      scutes(m, d, 2, of);
      claw(m, d, { long: tal, thick: 0.045 + 0.09 * tal, droop: 0.1, rise: 0.012, curl: 0.62 }, of);
      const n = d.joints.length;
      for (let j = 1; j < n; j++) pad(m, [d.joints[j][0], d.joints[j][1], 0.026], [0.066, 0.056, 0.032], ahead(d), of);
    }
    pad(m, [0.12, 0, 0.03], [0.1, 0.1, 0.036], [1, 0, 0], of);
  },

  // A raptor dinosaur's: no back toe, two toes flat, and the inner one held up with a sickle on it.
  sickleFoot(m, a, b) {
    const sickle = dial(a, 0.2, 0.4, 0.66);
    const k = dial(b, 0.8, 1, 1.3);
    const digits = [6, 34].map((turn, i) => toe({ at: [0.17, 0.02 + i * 0.09], turn, lens: [0.2 * k, 0.17 * k, 0.15 * k].map((l) => l * (i ? 0.92 : 1.06)), up: [0.16, 0.13, 0.1, 0.085], thick: [0.1, 0.092, 0.086, 0.076] }));
    // The killing toe: cocked up off the ground. The port strikes with it.
    const up = toe({ at: [0.2, -0.13], turn: -16, lens: [0.12, 0.085], up: [0.2, 0.27, 0.36], thick: [0.082, 0.08, 0.078], bend: [0.75, 0.9] });
    up.only = 0.06;
    digits.unshift(up);
    const of = soft(m, digits, birdAnkle(1.05), { cells: 58, melt: 0.04, from: (d, i) => (i === 0 ? [0.1, -0.05, 0.18] : [0.06, d.joints[0][1] * 0.6, 0.17]) });
    digits.forEach((d, i) => {
      scutes(m, d, 2, of);
      if (!i) return;
      claw(m, d, { long: 0.13, thick: 0.05, droop: 0.2, curl: 0.4 }, of);
      for (let j = 1; j < 4; j++) pad(m, [d.joints[j][0], d.joints[j][1], 0.026], [0.07, 0.06, 0.032], ahead(d), of);
    });
    const dir = ahead(up);
    const root = add(up.joints[2], dir, -0.04);
    m.add(spike(m, root, [dir[0], dir[1], 1.1], [dir[0] * 1, dir[1] * 1, -1.0], { long: sickle + 0.08, thick: 0.062 + 0.045 * sickle, curl: 0.85, flat: 0.6, blunt: 0.06, steps: 14, round: 13 }), { a: "hornDark", b: "horn", mix: (s) => 0.04 + 0.28 * smooth(0.3, 1, s) }, () => of(up.joints[2]));
    pad(m, [0.12, 0.02, 0.03], [0.11, 0.11, 0.036], [1, 0, 0], of);
  },

  // An ostrich's: two thick toes, both ahead, the inner much the bigger with one broad blunt nail.
  runningFoot(m, a, b) {
    const k = dial(a, 0.8, 1, 1.3);
    const fat = dial(b, 0.8, 1, 1.25);
    const digits = [
      toe({ at: [0.16, -0.045], turn: -4, lens: [0.2 * k, 0.17 * k, 0.15 * k], up: [0.17, 0.15, 0.13, 0.11], thick: [0.13, 0.128, 0.12, 0.104].map((t) => t * fat), bend: [0.4, 0.5, 0.4] }),
      toe({ at: [0.12, 0.11], turn: 30, lens: [0.16 * k, 0.12 * k], up: [0.15, 0.12, 0.09], thick: [0.095, 0.09, 0.08].map((t) => t * fat), bend: [0.4, 0.5] }),
    ];
    const of = soft(m, digits, birdAnkle(1.1), { cells: 52, melt: 0.05, from: (d) => [0.06, d.joints[0][1] * 0.6, 0.17] });
    const [big, small] = digits;
    scutes(m, big, 2, of);
    scutes(m, small, 2, of);
    // The nail: broad, flat and blunt over the end of the toe.
    const [n, dir] = [3, ahead(big)];
    m.add(moved(peg([0, 0, 0], [0.105, 0.088 * fat, 0.06], 0.72, m.n(10, 6), m.n(16, 8)), placed(add(add(big.joints[n], dir, 0.045), [0, 0, 1], 0.012), [dir[0], dir[1], -0.32], [0, 0, 1])), { a: "hornDark", b: "horn", mix: (_s, _t, p) => 0.03 + 0.25 * smooth(big.joints[n][0], big.joints[n][0] + 0.15, p[0]) }, of);
    for (let j = 1; j < 4; j++) pad(m, [big.joints[j][0], big.joints[j][1], 0.03], [0.09, 0.09 * fat, 0.036], dir, of);
    for (let j = 1; j < 3; j++) pad(m, [small.joints[j][0], small.joints[j][1], 0.026], [0.066, 0.062 * fat, 0.032], ahead(small), of);
  },

  // A deer's or a cow's: two hooves side by side under a soft roll, a cleft between, dew claws behind.
  clovenHoof(m, a, b) {
    const split = dial(a, 0.012, 0.04, 0.11);
    const k = dial(b, 0.8, 1, 1.25);
    const bones = [1, -1].map((side) => m.bone({ name: `claw.${side > 0 ? 1 : 0}`, pivot: [-0.02, side * 0.07, 0.34], axis: unit([side * 0.35, -1, 0]), angle: 0.42, port: "toeCurl" }));
    // The flesh goes down into each hoof and bends with it.
    m.add(
      melted([
        collar(0.46, 0.17),
        { from: [-0.015, 0, 0.4], r: [0.165, 0.165, 0.1], melt: 0.05 },
        ...[1, -1].map((side) => /** @type {Lump} */ ({ from: [-0.01, side * 0.07, 0.36], to: [0.02, side * (0.06 + split), 0.262], r: 0.1, end: 0.088 * k, melt: 0.05, apart: side > 0 ? 1 : 2 })),
      ], m.n(40, 18)),
      { a: "skin", b: "soft", mix: (_s, _t, p) => 0.4 * smooth(0.4, 0.28, p[2]) },
      (p) => [p[1] > 0 ? bones[0] : bones[1], smooth(0.42, 0.29, p[2]) * smooth(0, 0.035, Math.abs(p[1]))],
    );
    [1, -1].forEach((side, i) => hoof(m, { at: [0.1, side * (0.05 + split)], wide: 0.135 * k, long: 0.25 * k, high: 0.235, lean: 0.1, turn: side * split * 0.9, inner: side, bone: bones[i], bell: 0.68 }));
    dewClaws(m, [-0.155, 0.085, 0.36], 0.045);
  },

  // A horse's: one round hoof, wider at the ground, with the soft wedge of the frog in its sole.
  singleHoof(m, a, b) {
    const flare = dial(a, 0.86, 1, 1.3);
    const high = dial(b, 0.17, 0.235, 0.32);
    const bone = m.bone({ name: "hoof", pivot: [-0.03, 0, high + 0.11], axis: [0, 1, 0], angle: 0.4, port: "toeCurl" });
    const bell = 0.7 / flare ** 0.55;
    m.add(
      melted([collar(0.46, 0.165), { from: [-0.02, 0, 0.39], to: [-0.02, 0, high + 0.09], r: 0.155, end: 0.155, melt: 0.05 }, { from: [-0.01, 0, high], r: [0.29 * flare * bell, 0.24 * flare * bell, 0.09], melt: 0.09 }], m.n(36, 16)),
      { a: "skin", b: "soft", mix: (_s, _t, p) => 0.4 * smooth(0.42, 0.28, p[2]) },
      bone, (_s, _t, p) => smooth(high + 0.19, high + 0.05, p[2]),
    );
    hoof(m, { at: [0.07, 0], wide: 0.225 * flare, long: 0.29 * flare, high, lean: 0.09, bone, bell });
    // The frog: a V pointing ahead.
    m.add(moved(egg([0, 0, 0], [0.15, 0.085, 0.022], m.n(8, 5), m.n(16, 8)), (p) => [0.0 + p[0], p[1] * smooth(0.17, -0.12, p[0]) * 1.2, Math.max(0.002, 0.016 + p[2] - 0.02 * bump(p[1], 0, 0.02) * smooth(0.05, -0.05, p[0]))]), { a: "crease", b: "soft", mix: () => 0.3 }, bone);
  },

  // A rhino's or a tapir's: three round toes, the middle one largest, each with a broad nail like a hoof, one big pad behind.
  threeHoof(m, a, b) {
    const fan = dial(a, 24, 40, 56);
    const nail = dial(b, 0.75, 1, 1.3);
    const digits = [-1, 0, 1].map((side) => toe({ at: [side ? 0.07 : 0.12, side * 0.1], turn: side * fan, lens: [side ? 0.14 : 0.16], up: [0.115, 0.088], thick: side ? [0.09, 0.082] : [0.106, 0.098], bend: [0.6] }));
    const of = soft(m, digits, [collar(0.22, 0.185), { from: [-0.03, 0, 0.12], r: [0.18, 0.19, 0.12], melt: 0.07 }], { cells: 46, melt: 0.045, pale: [0.2, 0.36] });
    digits.forEach((d, i) => {
      // A nail wrapped round the front of each toe, wider at the ground.
      const dir = ahead(d);
      const [w, h] = [(i === 1 ? 0.102 : 0.086) * lerp(1, nail, 0.6), 0.066 * nail];
      const at = add(d.joints[1], dir, i === 1 ? -0.012 : -0.01);
      m.add(moved(egg([0, 0, 0], [1, 1, 1], m.n(13, 7), m.n(20, 10)), ([x, y, z]) => placed([at[0], at[1], h * 0.96 + 0.002], dir, [0, 0, 1])([x * (0.122 - 0.022 * z), y * w * (1.08 - 0.12 * z), Math.sign(z) * Math.abs(z) ** 0.7 * h])), { a: "hornDark", b: "horn", mix: (_s, _t, p) => 0.05 + 0.3 * smooth(0.05, 0, p[2]) }, of);
    });
    pad(m, [-0.02, 0, 0.028], [0.15, 0.17, 0.034], [1, 0, 0], of);
  },

  // A bear's hind foot, flat to the heel: a long broad sole, a high instep, five short toes with blunt claws.
  flatFoot(m, a, b) {
    const long = dial(a, 0.8, 1, 1.35);
    const cl = dial(b, 0.02, 0.075, 0.17);
    const front = 0.27 * long;
    const digits = [-2, -1, 0, 1, 2].map((i) => {
      const r = i === -2 ? 0.062 : 0.05 - 0.002 * i;
      return toe({ at: [front - 0.035 * (i + 0.6) ** 2 * 0.5, i * 0.094 - (i === -2 ? 0.008 : 0)], turn: i * 9, lens: [0.085, 0.07], up: [0.085, 0.085, 0.058], thick: [r, r * 1.04, r], bend: [0.5, 0.6] });
    });
    const of = soft(m, digits, [
      collar(0.22, 0.18),
      { from: [-0.13, 0, 0.1], r: [0.13, 0.135, 0.115], melt: 0.06 },
      { from: [-0.02, 0, 0.14], to: [front * 0.62, 0, 0.11], r: 0.15, end: 0.125, melt: 0.08 },
      { from: [front * 0.8, 0, 0.085], r: [0.12, 0.22, 0.085], melt: 0.08 },
      // An arch, off the ground on the inner side.
      { from: [0.04, -0.2, -0.015], r: [0.11, 0.09, 0.045], melt: 0.05, cut: true },
    ], { cells: 64, melt: 0.035, from: (d) => [front * 0.55, d.joints[0][1] * 0.85, 0.08], pale: [front, front + 0.18] });
    for (const d of digits) {
      claw(m, d, { long: cl, thick: 0.034 + 0.06 * cl, droop: 0.42, rise: 0.012, curl: 0.3, blunt: 0.35 }, of);
      pad(m, [d.joints[2][0] - 0.02, d.joints[2][1], 0.02], [0.042, 0.038, 0.024], ahead(d), of);
    }
    pad(m, [front * 0.82, 0, 0.024], [0.085, 0.185, 0.03], [1, 0, 0], of);
    pad(m, [-0.14, 0, 0.024], [0.085, 0.09, 0.03], [1, 0, 0], of);
  },

  // A duck's or a frog's: three long toes ahead and one behind, a web between them scooped at its edge.
  webbedFoot(m, a, b) {
    const k = dial(a, 0.8, 1, 1.3);
    const fan = dial(b, 20, 32, 44);
    const digits = [-1, 0, 1].map((i) => toe({ at: [0.12, i * 0.06], turn: i * fan, lens: [0.2 * k, 0.19 * k, 0.15 * k].map((l) => l * (i ? 0.98 : 1.06)), up: [0.115, 0.08, 0.062, 0.054], thick: [0.066, 0.056, 0.05, 0.048], bend: [0.35, 0.4, 0.4] }));
    digits.push(toe({ at: [-0.06, 0], turn: 180, lens: [0.11], up: [0.1, 0.055], thick: [0.055, 0.046], bend: [0.4] }));
    const of = soft(m, digits, [collar(0.22, 0.15), { from: [0.0, 0, 0.18], to: [0.08, 0, 0.115], r: 0.135, end: 0.105, melt: 0.05 }], { cells: 64, melt: 0.04, from: (_d, i) => (i === 3 ? [0.03, 0, 0.11] : [0.05, 0, 0.11]), pale: [0.3, 0.7] });
    webbing(m, digits[0], digits[1], 0.985, 0.2);
    webbing(m, digits[1], digits[2], 0.985, 0.2);
    for (const d of digits.slice(0, 3)) claw(m, d, { long: 0.03, thick: 0.03, droop: 0.4, rise: 0.012, curl: 0.2, blunt: 0.4 }, of);
  },

  // A coot's: no web, but round flaps down both sides of each toe.
  lobedFoot(m, a, b) {
    const k = dial(a, 0.8, 1, 1.3);
    const flap = dial(b, 0.55, 1, 1.5);
    const digits = [-1, 0, 1].map((i) => toe({ at: [0.12, i * 0.055], turn: i * 36, lens: [0.18 * k, 0.17 * k, 0.15 * k].map((l) => l * (i ? 0.97 : 1.06)), up: [0.115, 0.08, 0.064, 0.056], thick: [0.066, 0.056, 0.05, 0.046], bend: [0.4, 0.5, 0.5] }));
    digits.push(toe({ at: [-0.06, 0], turn: 180, lens: [0.12], up: [0.1, 0.055], thick: [0.055, 0.044], bend: [0.4] }));
    const of = soft(m, digits, [collar(0.22, 0.15), { from: [0.0, 0, 0.18], to: [0.08, 0, 0.115], r: 0.135, end: 0.1, melt: 0.05 }], { cells: 62, melt: 0.04, from: (_d, i) => (i === 3 ? [0.03, 0, 0.11] : [0.05, 0, 0.11]), pale: [0.3, 0.7] });
    digits.forEach((d, i) => {
      claw(m, d, { long: 0.055, thick: 0.03, droop: 0.35, rise: 0.012, curl: 0.3, blunt: 0.2 }, of);
      for (let j = 0; j + 1 < d.joints.length; j++) {
        const [p, q] = [d.joints[j], d.joints[j + 1]];
        const dir = unit([q[0] - p[0], q[1] - p[1], 0]);
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (const side of [1, -1]) {
          const w = (i === 3 ? 0.055 : 0.075) * flap;
          const c = /** @type {V3} */ ([lerp(p[0], q[0], 0.58) - side * dir[1] * w * 0.72, lerp(p[1], q[1], 0.58) + side * dir[0] * w * 0.72, lerp(p[2], q[2], 0.5) * 0.8]);
          m.add(moved(egg([0, 0, 0], [l * 0.52, w, 0.018], m.n(8, 5), m.n(16, 8)), placed(c, dir, [0, 0, 1])), { a: "membrane", b: "ray", mix: (_s, _t, v) => 0.35 * smooth(0.7, 1, Math.hypot(v[0] - c[0], v[1] - c[1]) / w) }, of);
        }
      }
    });
  },

  // A gecko's: five toes like a star, each spread at its end into a broad pad ridged underneath.
  grippingFoot(m, a, b) {
    const k = dial(a, 0.75, 1, 1.3);
    const size = dial(b, 0.72, 1, 1.35);
    const digits = [-104, -52, 0, 52, 104].map((turn, i) => toe({ at: [0.05 + 0.1 * Math.cos(turn * DEG), 0.12 * Math.sin(turn * DEG)], turn, lens: [0.15 * k, 0.14 * k].map((l) => l * [0.85, 1, 1.08, 1, 0.85][i]), up: [0.1, 0.085, 0.052], thick: [0.068, 0.058, 0.05], bend: [-0.25, -0.75] }));
    const of = soft(m, digits, [collar(0.22, 0.15), { from: [0.02, 0, 0.15], r: [0.16, 0.16, 0.1], melt: 0.06 }], { cells: 56, melt: 0.045, from: () => [0.05, 0, 0.1], pale: [0.2, 0.42] });
    for (const d of digits) {
      const dir = ahead(d);
      const tip = d.joints[2];
      const r = 0.098 * size;
      const c = /** @type {V3} */ ([tip[0] - dir[0] * 0.01, tip[1] - dir[1] * 0.01, 0.036]);
      const to = placed(c, dir, [0, 0, 1]);
      m.add(moved(egg([0, 0, 0], [r * 1.12, r, 0.042], m.n(9, 5), m.n(20, 10)), to), { a: "skin", b: "soft", mix: () => 0.75 }, of);
      // The ridges that hold: bars across the underside.
      for (let j = 0; j < 4; j++) {
        const x = lerp(-0.62, 0.66, j / 3) * r * 1.1;
        const w = r * 0.86 * Math.sqrt(Math.max(0.05, 1 - (x / (r * 1.12)) ** 2));
        m.add(moved(egg([x, 0, -0.032], [r * 0.12, w, 0.013], m.n(5, 4), m.n(10, 6)), to), { a: "crease", b: "soft", mix: () => 0.35 }, of);
      }
    }
  },

  // A tree frog's: four long thin toes, a big round disc on each, a little web at their roots.
  suckerFoot(m, a, b) {
    const k = dial(a, 0.78, 1, 1.32);
    const size = dial(b, 0.7, 1, 1.4);
    const digits = [-48, -14, 17, 50].map((turn, i) => toe({ at: [0.1, turn * 0.0016], turn, lens: [0.19 * k, 0.17 * k, 0.14 * k].map((l) => l * [0.86, 1.03, 1.1, 0.92][i]), up: [0.1, 0.088, 0.075, 0.05], thick: [0.054, 0.044, 0.041, 0.04], bend: [0.35, 0.45, 0.35] }));
    const of = soft(m, digits, [collar(0.22, 0.14), { from: [0.0, 0, 0.17], to: [0.07, 0, 0.1], r: 0.125, end: 0.09, melt: 0.05 }], { cells: 66, melt: 0.035, from: () => [0.03, 0, 0.1], pale: [0.25, 0.6] });
    for (const d of digits) {
      const dir = ahead(d);
      const r = 0.082 * size;
      const c = add(d.joints[3], dir, 0.012);
      m.add(moved(relief(egg([0, 0, 0], [r, r * 1.05, 0.032], m.n(12, 6), m.n(22, 10)), (p) => (p[2] > 0 ? -0.008 * bump(Math.hypot(p[0], p[1]) / r, 0.68, 0.12) : 0)), placed([c[0], c[1], 0.036], dir, [0, 0, 1])), { a: "skin", b: "soft", mix: () => 0.8 }, of);
    }
    for (let i = 0; i < 3; i++) webbing(m, digits[i], digits[i + 1], 0.42, 0.34);
  },

  // An elephant's: a round block, wider at the ground, five broad nails, and rolls of skin above them.
  pillarFoot(m, a, b) {
    const wide = dial(a, 0.25, 0.3, 0.37);
    const nails = Math.round(dial(b, 3, 5, 7));
    // Ground up: the sole, the bulge over it, in to the ankle.
    const line = graph([[0, 0], [0.2, 0.9], [0.28, 1.0], [0.42, 1.03], [0.7, 0.86], [0.88, 0.72], [1, 0.62]]);
    const rise = graph([[0, 0.004], [0.2, 0.0], [0.28, 0.025], [0.42, 0.085], [0.7, 0.17], [0.88, 0.225], [1, 0.262]]);
    const bone = m.bone({ name: "sole", pivot: [-0.05, 0, 0.16], axis: [0, 1, 0], angle: 0.3, port: "toeCurl" });
    m.add(
      relief(surface(m.n(34, 14), m.n(40, 16), (s, t) => {
        const g = t * 2 * Math.PI;
        const r = s === 1 ? 0 : wide * line(s) * (s > 0.85 ? lerp(1, 0.3 / wide, smooth(0.85, 1, s)) : 1);
        return [0.03 * smooth(0.9, 0.3, s) + r * Math.cos(g) * 1.06, r * Math.sin(g), rise(s)];
      }, { first: true, last: true }), (p, s) => -0.012 * (bump(Math.sin(p[2] * 105 + 1.1 * Math.sin(Math.atan2(p[1], p[0]) * 3)), 1, 0.4) * smooth(0.5, 0.62, s))),
      { a: "skin", b: "soft", mix: (s, _t, p) => (s < 0.22 ? 0.5 : 0.35 * smooth(0.14, 0.03, p[2])) },
      bone, (s) => smooth(0.95, 0.6, s),
    );
    for (let i = 0; i < nails; i++) {
      const g = (nails > 1 ? lerp(-1, 1, i / (nails - 1)) : 0) * (0.62 + 0.09 * nails);
      const w = (0.33 / nails + 0.028) * (wide / 0.3) * lerp(1, 0.8, Math.abs(g) / 1.4);
      const r = wide * 1.01;
      const at = /** @type {V3} */ ([0.03 + r * 1.06 * Math.cos(g), r * Math.sin(g), 0.058]);
      m.add(moved(peg([0, 0, 0], [0.03, w, 0.054], 0.78, m.n(9, 6), m.n(16, 8)), (p) => placed(at, [Math.cos(g), Math.sin(g), 0.1], [0, 0, 1])([p[0] - 1.5 * p[1] * p[1], p[1], p[2]])), { a: "hornDark", b: "horn", mix: () => 0.62 }, bone);
    }
  },

  // An insect's: three hard beads in a line, each smaller, two hooks spread at the end and a soft pad between.
  insectFoot(m, a, b) {
    const k = dial(a, 0.75, 1, 1.35);
    const hook = dial(b, 0.09, 0.16, 0.27);
    cap(m, 0.25);
    const curve = through([[0, 0, 0.22], [0.01, 0, 0.16], [0.12 * k, 0, 0.09], [0.32 * k, 0, 0.062], [0.52 * k, 0, 0.055]]);
    const bend = chain(m, curve, { port: "toeCurl", turn: () => 0.9, joints: 5, from: 0.3 });
    const beads = 3;
    const seg = (/** @type {number} */ t) => clamp((t - 0.3) / 0.7) * beads;
    // Each segment swells to its end, and the next starts narrow in it.
    limberTube(m, curve, (t) => {
      if (t < 0.3) return lerp(0.115, 0.085, smooth(0, 0.3, t));
      const s = seg(t);
      const q = s - Math.floor(Math.min(s, beads - 1e-6));
      return lerp(0.1, 0.056, (t - 0.3) / 0.7) * (0.6 + 0.5 * smooth(0, 0.75, q)) * (1 - 0.32 * smooth(0.86, 1, q));
    }, { steps: m.n(66, 26), round: m.n(16, 8), side: [1, 0, 0], cap: 3 }, { a: "hornDark", b: "horn", mix: (s) => 0.5 - 0.45 * bump(seg(s) % 1, 0, 0.12) + 0.25 * smooth(0.3, 1, s) }, bend);
    const end = curve(1);
    for (const side of [1, -1]) {
      m.add(spike(m, [end[0] - 0.02, side * 0.02, end[2] + 0.01], [1, side * 0.62, 0.4], [0.1, 0, -1], { long: hook + 0.04, thick: 0.034 + 0.05 * hook, curl: 0.62, blunt: 0.06, steps: 9, round: 9 }), { a: "hornDark", b: "horn", mix: (s) => 0.6 * smooth(0.3, 1, s) }, () => bend(1));
      // Stiff spurs at each joint.
      for (let j = 1; j <= 2; j++) {
        const p = curve(0.3 + (0.7 * j) / beads - 0.03);
        m.add(spike(m, [p[0], side * 0.05, p[2]], [0.7, side, -0.15], [1, 0, 0], { long: 0.085, thick: 0.017, curl: 0.2, blunt: 0.05, steps: 4, round: 6 }), "hornDark", () => bend(0.3 + (0.7 * j) / beads - 0.03));
      }
    }
    m.add(moved(egg([0, 0, 0], [0.055, 0.045, 0.03], m.n(8, 5), m.n(14, 7)), (p) => [end[0] + 0.06 + p[0], p[1], Math.max(0.003, 0.03 + p[2])]), "soft", () => bend(1));
  },

  // A crab's: one hard spike, a little bowed, with a ridge down it.
  pointFoot(m, a, b) {
    const thick = dial(a, 0.75, 1, 1.3);
    const bow = dial(b, 0.0, 0.09, 0.22);
    cap(m, 0.48, 0.17);
    const curve = through([[0, 0, 0.44], [0, 0, 0.38], [0.02 + bow * 0.6, 0, 0.29], [0.05 + bow, 0, 0.18], [0.05 + bow * 0.3, 0, 0.0]]);
    const bend = chain(m, curve, { port: "toeCurl", turn: () => 0.5, joints: 3, from: 0.15 });
    limberTube(m, curve, (t, g) => (lerp(0.145, 0.125 * thick, smooth(0, 0.16, t)) * (1 - smooth(0.1, 1, t) ** 1.2) + 0.02) * (1 + 0.12 * bump(Math.abs(Math.cos(g)), 1, 0.2) * smooth(0.1, 0.3, t) ), { steps: m.n(34, 14), round: m.n(18, 8), side: [0, 1, 0], cap: 2 }, { a: "hornDark", b: "horn", mix: (s) => 0.1 + 0.75 * smooth(0.05, 0.5, s) * smooth(1.05, 0.8, s) }, bend);
    // Bristles down its back edge.
    for (let j = 0; j < 4; j++) {
      const t = 0.3 + 0.13 * j;
      const p = curve(t);
      for (const side of [1, -1]) m.add(spike(m, [p[0] - 0.05, side * 0.03, p[2]], [-1, side * 0.8, -0.4], [0, 0, -1], { long: 0.085 - 0.01 * j, thick: 0.014, curl: 0.3, blunt: 0.05, steps: 3, round: 5 }), "hornDark", () => bend(t));
    }
  },
};
