// @ts-check
// Hands, drawn by code: soft hands whose fingers close, and hard ones for hooking, digging and seizing. Each reaches along
// x from its wrist at the origin, palm down, thumb on the inner side (-y), at the scale of the body's planned hand (about 1
// from wrist to fingertip), and carries nothing of the arm. The five-fingered hand is in limbs.js, the pincer in mouths.js.

import { add, bump, clamp, cross, dial, egg, lerp, melted, moved, relief, smooth, sub, sweep, through, unit, web } from "./clay.js";
import { graph, placed, spike } from "./clay-kit.js";
import { along, flesh, limber } from "./limbs.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */
/** @typedef {import("./clay.js").Lump} Lump */
/** @typedef {Parameters<typeof limber>[1][number]} Digit */
/** @typedef {(p: V3) => [number, number]} Of */

const DEG = Math.PI / 180;
const PALE = /** @type {import("./clay.js").Coat} */ ({ a: "soft", b: "crease", mix: () => 0.32 });
const CLAW = /** @type {import("./clay.js").Coat} */ ({ a: "hornDark", b: "horn", mix: (s) => 0.04 + 0.28 * smooth(0.3, 1, s) });

/**
 * A finger set out from its knuckle. @param {{ at: V3, turn: number, lens: number[], dip?: number[], thick: number[], bend: number[], axis?: V3[], ease?: number }} o `turn` degrees to the left of ahead; `dip` how steeply each bone points down, degrees
 * @returns {Digit}
 */
function finger({ at, turn, lens, dip = [8, 18, 28], thick, bend, axis, ease }) {
  const joints = [at];
  lens.forEach((l, i) => {
    const [a, d] = [turn * DEG, (dip[i] ?? 0) * DEG];
    joints.push(add(joints[i], [Math.cos(a) * Math.cos(d), Math.sin(a) * Math.cos(d), -Math.sin(d)], l));
  });
  return { joints, thick, bend, port: "grip", ...(axis ? { axis } : {}), ...(ease ? { ease } : {}) };
}

/** The way a finger's end points, and the way its underside faces. @param {Digit} d @param {V3} [inward] for a thumb, the way it closes */
function tipOf(d, inward) {
  const n = d.joints.length;
  const dir = unit(sub(d.joints[n - 1], d.joints[n - 2]));
  const to = inward ?? /** @type {V3} */ ([0, 0, -1]);
  const down = unit(add(to, dir, -(to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2])));
  return { at: d.joints[n - 1], dir, down, r: d.thick[n - 1] };
}

/** Flesh over a palm and its fingers. @param {Clay} m @param {Digit[]} digits @param {Lump[]} lumps @param {{ cells: number, melt?: number, back?: number, pale?: [number, number], roots?: (V3 | null)[] }} o @returns {Of} */
function gloved(m, digits, lumps, { cells, melt = 0.055, back = 0.18, pale = [0.3, 0.95], roots = [] }) {
  const { of } = limber(m, digits);
  const all = [...lumps];
  digits.forEach((d, i) => all.push(...flesh(d, i + 1, roots[i] ?? [d.joints[0][0] - back, d.joints[0][1] * 0.75, d.joints[0][2] * 0.5], melt)));
  m.add(melted(all, m.n(cells, 20)), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.55 * smooth(pale[0], pale[1], Math.hypot(p[0], p[1])) }, of);
  return of;
}

/** The wrist, flattened as the arm's cuff is, and a palm out to the knuckles. @param {number} long @param {number} wide @param {number} [thick] @returns {Lump[]} */
const palm = (long, wide, thick = 0.105) => [
  { from: [0.02, 0, 0], r: [0.09, 0.165, 0.1] },
  { from: [long * 0.52, 0, 0], r: [long * 0.56, wide * 0.92, thick], melt: 0.08 },
  { from: [long * 0.84, 0, 0], r: [long * 0.36, wide, thick * 0.94], melt: 0.08 },
];

/** A claw or a nail on a finger's end. @param {Clay} m @param {Digit} d @param {{ long: number, thick: number, curl?: number, flat?: number, blunt?: number, lift?: number }} o @param {Of} of @param {V3} [inward] */
function claw(m, d, { long, thick, curl = 0.45, flat = 0.8, blunt = 0.12, lift = 0.3 }, of, inward) {
  const { at, dir, down, r } = tipOf(d, inward);
  const root = add(add(at, dir, -1.3 * r), down, -lift * r);
  m.add(spike(m, root, dir, down, { long: long + r, thick, curl, flat, blunt, steps: 10, round: 12 }), CLAW, () => of(at));
}

/** A round pad under a finger's end, or under a joint. @param {Clay} m @param {Digit} d @param {number} size in thicknesses @param {Of} of @param {{ joint?: number, inward?: V3, sink?: number }} [o] */
function pad(m, d, size, of, { joint, inward, sink = 0.68 } = {}) {
  const t = tipOf(d, inward);
  const k = joint ?? d.joints.length - 1;
  const r = d.thick[k];
  const at = add(add(d.joints[k], t.down, r * sink), t.dir, joint === undefined ? -r * 0.9 : 0);
  m.add(moved(egg([0, 0, 0], [r * 1.15 * size, r * 0.82 * size, r * 0.42], m.n(8, 5), m.n(14, 7)), along(at, t.dir, t.down)), PALE, of);
}

/** A web between two fingers, its edge scooped; it closes with them. @param {Clay} m @param {Digit} p @param {Digit} q @param {number} far @param {number} dip */
function webbing(m, p, q, far, dip) {
  const [a, b] = [p, q].map((d) => through(d.joints));
  const mid = p.joints.map((x, k) => /** @type {V3} */ (x.map((v, i) => (v + q.joints[k][i]) / 2)));
  let parent = 0;
  const bones = p.bend.map((angle, k) => {
    parent = m.bone({ name: `web.${k}`, pivot: mid[k], axis: unit(cross([0, 0, 1], sub(mid[k + 1], mid[k]))), angle: (angle + q.bend[k]) / 2, port: "grip", parent });
    return parent;
  });
  const at = [0];
  for (let k = 1; k < mid.length; k++) at.push(at[k - 1] + Math.hypot(...sub(mid[k], mid[k - 1])));
  const s = web(m.n(8, 5), m.n(14, 7), (u, v, h) => {
    const reach = far * (1 - dip * Math.sin(Math.PI * u));
    const [x, y] = [a(v * reach), b(v * reach)];
    return [lerp(x[0], y[0], u), lerp(x[1], y[1], u), lerp(x[2], y[2], u) - 0.02 * Math.sin(Math.PI * u) + h * 0.012];
  });
  let i = 0;
  m.add(s, { a: "membrane", b: "ray", mix: (v) => 0.35 * smooth(0.75, 1, v) }, () => {
    const d = s.at[2 * i++] * far * at[at.length - 1];
    /** @type {[number, number]} */
    let out = [0, 0];
    bones.forEach((bone, k) => {
      const w = p.thick[k] * 1.15;
      if (d > at[k] - w) out = [bone, smooth(at[k] - w, at[k] + w, d)];
    });
    return out;
  });
}

/** The thumb's way of closing: across the palm. @type {V3} */
const OVER = [0.2, 0.75, -0.6];

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const HANDS = {
  // An aye-aye's or a tarsier's: a small narrow palm, fingers twice as long as it, knobbly joints, round tips.
  longHand(m, a, b) {
    const k = dial(a, 0.72, 1, 1.35);
    const knob = dial(b, 1.0, 1.3, 1.65);
    const digits = [-1.5, -0.5, 0.5, 1.5].map((i, n) => finger({ at: [0.33 - 0.022 * i * i, i * 0.082, 0.02], turn: i * 8.5, lens: [0.27, 0.23, 0.18].map((l) => l * k * [0.92, 1.06, 1, 0.84][n]), dip: [-6, 14, 26], thick: [0.05, 0.042, 0.038, 0.036], bend: [0.7, 0.95, 0.75] }));
    const thumb = finger({ at: [0.15, -0.115, -0.02], turn: -52, lens: [0.17 * k ** 0.6, 0.15 * k ** 0.6], dip: [8, 10], thick: [0.058, 0.044, 0.038], bend: [0.5, 0.7], axis: [unit([0.35, 0.45, 0.8]), unit([0.3, 0.75, 0.55])], ease: 1.6 });
    const all = [...digits, thumb];
    const lumps = palm(0.33, 0.145, 0.085);
    // Knuckles and joints like beads.
    all.forEach((d, i) => d.joints.slice(1, -1).forEach((p, j) => lumps.push({ from: p, r: d.thick[j + 1] * knob, melt: 0.022, apart: i + 1 })));
    all.forEach((d, i) => lumps.push({ from: add(d.joints[d.joints.length - 1], tipOf(d).dir, -0.03), r: d.thick[d.joints.length - 1] * 1.22, melt: 0.02, apart: i + 1 }));
    const of = gloved(m, all, lumps, { cells: 84, melt: 0.045, roots: [null, null, null, null, [0.1, -0.05, -0.01]] });
    for (const d of digits) {
      pad(m, d, 1.1, of);
      claw(m, d, { long: 0.012, thick: 0.026, curl: 0.2, blunt: 0.5, lift: 0.55 }, of);
    }
    pad(m, thumb, 1.1, of, { inward: OVER });
    m.add(egg([0.2, 0.0, -0.085], [0.11, 0.09, 0.024], m.n(8, 5), m.n(16, 8)), PALE, of);
  },

  // A swimmer's: five fingers spread, a web between them to the last joint, scooped at its edge.
  webbedHand(m, a, b) {
    const k = dial(a, 0.78, 1, 1.28);
    const far = dial(b, 0.42, 0.78, 1.0);
    const digits = [-1.5, -0.5, 0.5, 1.5].map((i, n) => finger({ at: [0.4 - 0.026 * i * i, i * 0.108, 0.02], turn: i * 17, lens: [0.2, 0.16, 0.14].map((l) => l * k * [0.95, 1.06, 1, 0.86][n]), dip: [4, 12, 18], thick: [0.062, 0.054, 0.049, 0.044], bend: [0.55, 0.65, 0.5] }));
    const thumb = finger({ at: [0.18, -0.15, -0.02], turn: -58, lens: [0.17, 0.15], dip: [6, 10], thick: [0.075, 0.062, 0.052], bend: [0.45, 0.6], axis: [unit([0.35, 0.45, 0.8]), unit([0.3, 0.75, 0.55])], ease: 1.6 });
    const all = [...digits, thumb];
    const of = gloved(m, all, palm(0.42, 0.2), { cells: 74, roots: [null, null, null, null, [0.12, -0.08, -0.02]] });
    for (let i = 0; i < 3; i++) webbing(m, digits[i], digits[i + 1], far, 0.24);
    for (const d of all) claw(m, d, { long: 0.02, thick: 0.03, curl: 0.2, blunt: 0.45, lift: 0.5 }, of, d === thumb ? OVER : undefined);
    m.add(egg([0.24, 0, -0.105], [0.14, 0.12, 0.026], m.n(8, 5), m.n(16, 8)), PALE, of);
  },

  // A cartoon creature's: two fat fingers and a thumb set against them, half closed on something round.
  threeFinger(m, a, b) {
    const k = dial(a, 0.76, 1, 1.32);
    const fat = dial(b, 0.8, 1, 1.24);
    const digits = [-1, 1].map((i) => finger({ at: [0.42, i * 0.115 + 0.02, 0.02], turn: i * 11, lens: [0.23, 0.2].map((l) => l * k), dip: [-2, 34], thick: [0.108, 0.103, 0.092].map((t) => t * fat), bend: [0.6, 0.95] }));
    const thumb = finger({ at: [0.2, -0.17, -0.06], turn: -44, lens: [0.18 * k ** 0.7, 0.17 * k ** 0.7], dip: [22, 26], thick: [0.112, 0.1, 0.09].map((t) => t * fat), bend: [0.4, 0.75], axis: [unit([0.35, 0.45, 0.8]), unit([0.3, 0.75, 0.55])], ease: 1.7 });
    const all = [...digits, thumb];
    const of = gloved(m, all, palm(0.42, 0.215 * lerp(1, fat, 0.5), 0.135), { cells: 56, melt: 0.06, roots: [null, null, [0.12, -0.08, -0.03]] });
    for (const d of all) {
      const inward = d === thumb ? OVER : undefined;
      pad(m, d, 1.0, of, { inward });
      claw(m, d, { long: 0.055, thick: 0.05 * fat, curl: 0.3, blunt: 0.4, lift: 0.35 }, of, inward);
    }
    m.add(egg([0.25, 0.01, -0.135], [0.15, 0.135, 0.03], m.n(8, 5), m.n(18, 8)), PALE, of);
  },

  // A chameleon's: two thick mitts, one against the other, each with a broad flat pad inside.
  twoFinger(m, a, b) {
    const k = dial(a, 0.76, 1, 1.35);
    const gap = dial(b, 0.06, 0.13, 0.22);
    // One opposes the other sideways, so the hand shuts round a branch.
    const digits = [-1, 1].map((i) => finger({ at: [0.3, i * (0.075 + gap * 0.4), 0], turn: i * (18 + gap * 90), lens: [0.25 * k, 0.22 * k], dip: [4, 10], thick: [0.115, 0.118, 0.1], bend: [0.2 + gap * 1.5, 0.7], axis: [[0, 0, -i], [0, 0, -i]] }));
    // Each bends in towards the other at rest.
    for (const [n, i] of [[0, -1], [1, 1]]) {
      const [, p, q] = digits[n].joints;
      digits[n].joints[2] = add(p, unit([1, -i * 0.28, -0.12]), Math.hypot(...sub(q, p)));
    }
    const of = gloved(m, digits, palm(0.3, 0.19, 0.125), { cells: 50, melt: 0.06 });
    digits.forEach((d, n) => {
      const i = n ? 1 : -1;
      const p = d.joints;
      const mid = /** @type {V3} */ (p[1].map((x, j) => (x + p[2][j]) / 2));
      const dir = unit(sub(p[2], p[1]));
      const inward = /** @type {V3} */ ([0, -i, 0]);
      m.add(moved(egg([0, 0, 0], [0.13 * k, 0.085, 0.045], m.n(9, 5), m.n(18, 9)), along(add(mid, inward, 0.086), dir, unit(add(inward, dir, -(inward[1] * dir[1]))))), PALE, () => of(add(mid, dir, 0.03)));
      claw(m, d, { long: 0.075, thick: 0.045, curl: 0.45, blunt: 0.2, lift: 0.1 }, of, inward);
      // A second claw beside the first: each mitt is two or three fingers grown together.
      const t = tipOf(d, inward);
      for (const z of [0.05, -0.05]) m.add(spike(m, add(add(add(t.at, t.dir, -0.12), [0, 0, 1], z), inward, -0.01), t.dir, inward, { long: 0.13, thick: 0.034, curl: 0.4, blunt: 0.2, steps: 6, round: 9 }), CLAW, () => of(t.at));
    });
  },

  // A tree frog's: four slim fingers, each with a big round disc that sticks; no claws.
  climbingHand(m, a, b) {
    const k = dial(a, 0.76, 1, 1.3);
    const size = dial(b, 0.72, 1, 1.42);
    const digits = [-1.5, -0.5, 0.5, 1.5].map((i, n) => finger({ at: [0.3 - 0.03 * i * i, i * 0.086, 0.01], turn: i * 24, lens: [0.18, 0.15, 0.12].map((l) => l * k * [0.86, 1, 1.12, 0.94][n]), dip: [2, 16, 26], thick: [0.056, 0.046, 0.043, 0.042], bend: [0.6, 0.75, 0.55] }));
    const of = gloved(m, digits, palm(0.3, 0.165, 0.09), { cells: 72, melt: 0.045 });
    for (const d of digits) {
      const { at, dir, down } = tipOf(d);
      const r = 0.092 * size;
      m.add(moved(relief(egg([0, 0, 0], [r, r * 1.06, 0.036], m.n(12, 6), m.n(22, 10)), (p) => 0.009 * bump(Math.hypot(p[0], p[1]) / r, 0.74, 0.12) * (p[2] < 0 ? 1 : 0.4)), along(add(add(at, dir, 0.0), down, 0.018), dir, down)), { a: "skin", b: "soft", mix: () => 0.8 }, () => of(at));
    }
    for (let i = 0; i < 3; i++) webbing(m, digits[i], digits[i + 1], 0.34, 0.3);
    m.add(egg([0.18, 0, -0.088], [0.1, 0.1, 0.024], m.n(8, 5), m.n(16, 8)), PALE, of);
  },

  // A raptor dinosaur's: a narrow palm, three slim fingers of three lengths, a great hooked claw on each, the inner one largest.
  clawHand(m, a, b) {
    const k = dial(a, 0.76, 1, 1.32);
    const hook = dial(b, 0.12, 0.23, 0.38);
    const digits = [
      finger({ at: [0.27, -0.105, 0.0], turn: -30, lens: [0.19 * k, 0.12 * k], dip: [6, 16], thick: [0.07, 0.06, 0.054], bend: [0.6, 0.85] }),
      finger({ at: [0.33, 0.0, 0.015], turn: -2, lens: [0.2 * k, 0.17 * k, 0.13 * k], dip: [0, 16, 28], thick: [0.066, 0.056, 0.052, 0.048], bend: [0.6, 0.8, 0.6] }),
      finger({ at: [0.29, 0.095, 0.0], turn: 18, lens: [0.14 * k, 0.12 * k, 0.1 * k], dip: [4, 16, 26], thick: [0.058, 0.05, 0.046, 0.043], bend: [0.6, 0.8, 0.6] }),
    ];
    const of = gloved(m, digits, palm(0.31, 0.15, 0.095), { cells: 66, melt: 0.045 });
    digits.forEach((d, i) => {
      claw(m, d, { long: hook * [1.35, 1.05, 0.8][i], thick: (0.036 + 0.07 * hook) * [1.2, 1, 0.9][i], curl: 0.8, flat: 0.62, blunt: 0.05, lift: 0.25 }, of);
      for (let j = 1; j < d.joints.length; j++) pad(m, d, 1.0, of, j < d.joints.length - 1 ? { joint: j } : {});
    });
  },

  // A sloth's: hardly a hand, three equal hooks side by side as long as the palm and more.
  slothHooks(m, a, b) {
    const hook = dial(a, 0.32, 0.55, 0.85);
    const curl = dial(b, 0.35, 0.72, 1.05);
    const digits = [-1, 0, 1].map((i) => finger({ at: [0.31, i * 0.098, -0.005], turn: i * 2, lens: [0.095], dip: [8], thick: [0.075, 0.068], bend: [1.05] }));
    const of = gloved(m, digits, palm(0.33, 0.165, 0.115), { cells: 42, melt: 0.045, pale: [0.25, 0.42] });
    for (const d of digits) claw(m, d, { long: hook, thick: 0.058, curl, flat: 0.72, blunt: 0.07, lift: 0.0 }, of);
    m.add(egg([0.2, 0, -0.112], [0.13, 0.125, 0.026], m.n(8, 5), m.n(16, 8)), PALE, of);
  },

  // A mole's: a broad short palm turned out like a shovel, five short thick fingers, a long flat nail as wide as each.
  diggingHand(m, a, b) {
    const nail = dial(a, 0.15, 0.26, 0.42);
    const wide = dial(b, 0.82, 1, 1.25);
    const digits = [-2, -1, 0, 1, 2].map((i) => finger({ at: [0.33 - 0.024 * i * i, i * 0.108 * wide, 0.0], turn: i * 11, lens: [0.075], dip: [8], thick: [0.068, 0.064].map((t) => t * wide ** 0.6), bend: [0.65] }));
    const of = gloved(m, digits, [
      { from: [0.02, 0, 0], r: [0.09, 0.165, 0.1] },
      { from: [0.2, 0, 0], r: [0.2, 0.25 * wide, 0.11], melt: 0.09 },
      // The spare bone that makes a mole's palm so broad.
      { from: [0.17, -0.2 * wide, -0.01], r: [0.12, 0.09, 0.08], melt: 0.07 },
    ], { cells: 50, melt: 0.045, pale: [0.24, 0.42] });
    digits.forEach((d, n) => {
      const { at, dir, down, r } = tipOf(d);
      const long = nail * [0.8, 0.96, 1.06, 0.98, 0.82][n];
      // Flat above, a shallow trough below, a blunt round end.
      const w = graph([[0, r * 0.92], [0.55, r * 0.86], [0.88, r * 0.55], [1, r * 0.24]]);
      const curve = through([add(at, dir, -1.1 * r), add(add(at, dir, long * 0.45), down, 0.0), add(add(at, dir, long), down, long * 0.1)]);
      m.add(sweep(curve, (t) => w(t), { steps: m.n(13, 6), round: m.n(14, 8), side: cross(down, dir), flat: () => 0.46, cap: 3 }), { a: "horn", b: "hornDark", mix: (s) => 0.4 * smooth(0.5, 0, s) + 0.15 }, () => of(at));
    });
    m.add(egg([0.21, 0.01, -0.108], [0.14, 0.17 * wide, 0.026], m.n(8, 5), m.n(18, 8)), PALE, of);
  },

  // A mantis's: a thick spined pad, and a long toothed blade hinged at its end that shuts down on it.
  scytheHand(m, a, b) {
    const long = dial(a, 0.62, 0.86, 1.15);
    const teeth = Math.round(dial(b, 4, 8, 12));
    const body = 0.46;
    m.add(
      melted([
        { from: [0.03, 0, 0], r: [0.1, 0.15, 0.13] },
        { from: [0.24, 0, -0.01], r: [0.25, 0.115, 0.15], melt: 0.08 },
        { from: [body, 0, 0.02], r: [0.095, 0.1, 0.105], melt: 0.06 },
      ], m.n(36, 18)),
      { a: "skin", b: "soft", mix: (_s, _t, p) => 0.6 * smooth(0.1, 0.45, p[0]) },
    );
    // Two rows of spines under the pad, for the blade to shut between.
    for (let i = 0; i < 5; i++) {
      for (const side of [1, -1]) m.add(spike(m, [0.13 + 0.075 * i, side * 0.062, -0.1], [0.12, side * 0.35, -1], [1, 0, 0], { long: 0.075 + 0.022 * (i % 2), thick: 0.021, curl: 0.2, blunt: 0.08, steps: 4, round: 7 }), CLAW);
    }
    // Half folded at rest: the blade comes back under the pad as it closes.
    const hinge = /** @type {V3} */ ([body + 0.02, 0, 0.03]);
    const bone = m.bone({ name: "digit.0.0", pivot: hinge, axis: [0, 1, 0], angle: 1.75, port: "grip" });
    const curve = through([add(hinge, [-0.02, 0, 0.0]), add(hinge, [0.2 * long, 0, 0.1]), add(hinge, [0.6 * long, 0, 0.02]), add(hinge, [0.9 * long, 0, -0.2 * long]), add(hinge, [0.98 * long, 0, -0.38 * long])]);
    m.add(
      sweep(curve, (t, g) => {
        // Angle 0 faces up the back of the blade; its teeth are on the inner edge.
        const inner = smooth(-0.55, -1, Math.cos(g));
        const tooth = Math.abs(Math.sin(Math.PI * clamp((t - 0.2) / 0.62) * teeth)) ** 0.9 * smooth(0.18, 0.24, t) * smooth(0.86, 0.8, t);
        return (0.088 * (1 - t) ** 0.55 + 0.012) * (1 + inner * 0.75 * tooth + 0.14 * bump(t, 0.02, 0.05));
      }, { steps: m.n(64, 24), round: m.n(16, 8), side: [0, 0, 1], flat: (t) => lerp(0.85, 0.42, smooth(0, 0.3, t)), cap: 3 }),
      { a: "horn", b: "hornDark", mix: (s, t) => 0.15 + 0.75 * smooth(0.55, 1, s) + 0.3 * bump(t, 0.5, 0.1) },
      bone,
    );
    m.add(egg(hinge, [0.082, 0.1, 0.082], m.n(10, 6), m.n(16, 8)), "horn", bone);
  },

  // A scorpion's or a prawn's: smooth and slim, two thin fingers twice as long as the hand.
  slenderPincer(m, a, b) {
    const long = dial(a, 0.42, 0.66, 0.95);
    const bow = dial(b, 0.03, 0.085, 0.16);
    m.add(
      melted([
        { from: [0.03, 0, 0], r: [0.1, 0.135, 0.135] },
        { from: [0.22, 0, 0], r: [0.22, 0.115, 0.15], melt: 0.09 },
        { from: [0.37, 0, -0.045], r: [0.1, 0.075, 0.075], melt: 0.05 },
        { from: [0.37, 0, 0.055], r: [0.085, 0.075, 0.07], melt: 0.04 },
      ], m.n(36, 18)),
      { a: "skin", b: "soft", mix: (_s, _t, p) => 0.7 * smooth(0.1, 0.4, p[0]) },
    );
    const coat = /** @type {import("./clay.js").Coat} */ ({ a: "horn", b: "hornDark", mix: (s) => 0.12 + 0.75 * smooth(0.4, 0.95, s) });
    const n = 12;
    /** @param {number} way 1 the upper finger @param {number} x @returns {import("./clay.js").Shape} */
    const prong = (way, x) =>
      sweep(through([[x, 0, way * 0.05], [x + 0.35 * long, 0, way * (0.055 + bow)], [x + 0.75 * long, 0, way * (0.035 + bow * 0.72)], [x + long, 0, way * 0.012]]), (t, g) => {
        const edge = smooth(0.5, 1, -way * Math.cos(g));
        return (0.062 * (1 - t) ** 0.6 + 0.013) * (1 + 0.16 * edge * Math.abs(Math.sin(Math.PI * t * n)));
      }, { steps: m.n(44, 16), round: m.n(14, 7), flat: () => 0.85, cap: 3 });
    m.add(prong(-1, 0.38), coat);
    const bone = m.bone({ name: "digit.0.0", pivot: [0.38, 0, 0.055], axis: [0, 1, 0], angle: -0.45, port: "open" });
    m.add(prong(1, 0.375), coat, bone);
    m.add(egg([0.38, 0, 0.055], [0.062, 0.082, 0.062], m.n(9, 5), m.n(14, 7)), "horn", bone);
  },
};
