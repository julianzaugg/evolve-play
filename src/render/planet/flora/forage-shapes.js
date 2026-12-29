// @ts-check
// The Creature stage's own plants, of the same parts and skins as every plant of the planet (plant-parts.js): berry bushes
// of three builds, a fruit tree, the fruit itself, and the bramble that closes the country in at the rim of the patch. Pure.

import { Rng } from "../../../core/rng.js";
import { Builder, SKIN, blade, clump, mix3, skinOf, tube, unit } from "./plant-parts.js";

/** @typedef {[number, number, number]} V3 */
/** @typedef {import("./plant-colour.js").PlantPalette} Palette */

/** Fruits a plant has places for. */
export const SPOTS = 12;
/** How high a fruit tree's fruit hangs as it is built, metres: it is drawn bigger or smaller to hang as high as the simulation says. */
export const HANGS = 2.2;

/** Rounds of leaves of each build of bush: where, how wide, how flat. @type {readonly (readonly [number, number, number, number, number][])[]} */
const BUSHES = Object.freeze([
  [[0, 0.44, 0, 0.46, 0.98], [0.36, 0.22, 0.14, 0.4, 0.9], [-0.28, 0.24, 0.28, 0.4, 0.9], [-0.06, 0.21, -0.36, 0.4, 0.9]],
  [[0, 0.62, 0, 0.36, 1.1], [0.26, 0.26, 0.2, 0.4, 1], [-0.28, 0.28, 0.06, 0.4, 1], [0.06, 0.24, -0.3, 0.39, 1]],
  [[0.04, 0.24, 0.02, 0.48, 0.8], [0.46, 0.15, 0.04, 0.38, 0.78], [-0.38, 0.17, 0.26, 0.39, 0.78], [-0.12, 0.15, -0.44, 0.39, 0.78]],
]);

/** A place on a round of leaves just laid, where its skin is furthest that way. @param {Builder} b @param {number} from its first point @param {number} to @param {V3} at @param {V3} way */
function onSkin(b, from, to, at, way) {
  let best = from;
  let most = -2;
  for (let k = from; k < to; k++) {
    const d = unit([b.position[k * 3] - at[0], b.position[k * 3 + 1] - at[1], b.position[k * 3 + 2] - at[2]]);
    const v = d[0] * way[0] + d[1] * way[1] + d[2] * way[2];
    if (v > most) [most, best] = [v, k];
  }
  return /** @type {V3} */ ([0, 1, 2].map((c) => b.position[best * 3 + c]));
}

/** @param {number} kind which build @param {Palette} palette @param {number} lod 0 near .. 2 far @returns {{ shape: import("./plant-mesh.js").PlantGeometry, spots: V3[] }} */
export function berryBush(kind, palette, lod) {
  const rng = new Rng(`berry-bush-${kind}`);
  const b = new Builder(1);
  b.foliage = [0, 0, 0, skinOf(SKIN.foliage, 0.26)];
  b.hide = SKIN.bark;
  const bend = (/** @type {number} */ y) => 0.03 * y;
  const wood = () => mix3(palette.bark, palette.deep, 0.2);
  /** @type {V3[]} */
  const spots = [];
  const rounds = BUSHES[kind % BUSHES.length];
  if (lod < 2) for (const [x, y, z, r] of rounds) tube(b, [[x * 0.12, -0.08, z * 0.12], [x * 0.6, y * 0.45, z * 0.6], [x, y, z]], [0.045, 0.034, 0.02], lod ? 4 : 6, wood, () => bend(y * 0.5 + r * 0));
  rounds.forEach(([x, y, z, r, flat], k) => {
    b.startPart();
    const from = b.position.length / 3;
    const at = /** @type {V3} */ ([x, y, z]);
    clump(b, { at, radius: r, flat, detail: [3, 2, 1][lod], lumps: 0.3, rng: rng.fork(`round-${k}`), palette, bend: bend(y), high: 0.35 + y * 0.5, sprigs: [190, 70, 0][lod], leaf: 0.115 });
    if (lod) return;
    const to = b.position.length / 3 - 190 * 4;
    for (let q = 0; q < SPOTS / rounds.length; q++) {
      // Outward, where it is seen, and at the top.
      const a = (k === 0 ? q * 2.1 : Math.atan2(z, x) + (q - 1) * 0.95) + rng.range(-0.15, 0.15);
      const up = rng.range(0.1, 0.72);
      spots.push(onSkin(b, from, Math.max(from + 1, to), at, unit([Math.cos(a), up, Math.sin(a)])));
    }
  });
  // Taken in turn from each round, so a bush half eaten is bare all over and not on one side.
  const n = rounds.length;
  const each = SPOTS / n;
  return { shape: b.build(), spots: lod ? [] : Array.from({ length: SPOTS }, (_, k) => spots[(k % n) * each + Math.floor(k / n)]) };
}

/** @param {Palette} palette @param {number} lod @returns {{ shape: import("./plant-mesh.js").PlantGeometry, spots: V3[] }} */
export function fruitTree(palette, lod) {
  const rng = new Rng("fruit-tree");
  const b = new Builder(4);
  b.hide = SKIN.bark;
  const H = HANGS;
  const bend = (/** @type {number} */ y) => 0.02 * Math.max(0, y - 0.6);
  const bark = (/** @type {number} */ f) => mix3(mix3(palette.bark, [0, 0, 0], 0.32), palette.bark, Math.min(1, 0.2 + f * 1.4));
  // A trunk with a sway to it, wide at the foot, that forks into boughs.
  const rows = [9, 5, 3][lod];
  const at = (/** @type {number} */ f) => /** @type {V3} */ ([0.16 * Math.sin(f * 4.2) * f, -0.25 + f * (H * 0.78 + 0.25), 0.12 * Math.sin(f * 3.1 + 1) * f]);
  tube(b, Array.from({ length: rows }, (_, k) => at(k / (rows - 1))), Array.from({ length: rows }, (_, k) => 0.115 * (1 - 0.42 * (k / (rows - 1))) * (1 + 1.1 * Math.exp((-k / (rows - 1)) * 8))), [11, 6, 4][lod], bark, (f) => bend(f * H));
  const fork = at(1);
  /** @type {V3[]} */
  const spots = [];
  const boughs = 5;
  for (let k = 0; k < boughs; k++) {
    b.startPart();
    const a = k * 1.2566 + rng.range(-0.2, 0.2);
    const out = rng.range(0.72, 0.95);
    const end = /** @type {V3} */ ([fork[0] + Math.cos(a) * out, H * 1.28 + rng.range(-0.08, 0.14), fork[2] + Math.sin(a) * out]);
    const knee = /** @type {V3} */ ([fork[0] + Math.cos(a) * out * 0.42, H * 0.99, fork[2] + Math.sin(a) * out * 0.42]);
    if (lod < 2) tube(b, [fork, knee, end], [0.06, 0.042, 0.02], lod ? 4 : 7, bark, (f) => bend(H * (0.8 + 0.4 * f)));
    clump(b, { at: end, radius: 0.72, flat: 0.68, detail: [3, 2, 1][lod], lumps: 0.32, rng: rng.fork(`crown-${k}`), palette, bend: bend(end[1]), high: 0.6, sprigs: [170, 60, 0][lod], leaf: 0.2 });
    // Twigs that hang from beneath it, each to hold fruit at its end.
    if (lod === 0) for (let q = 0; q < 2; q++) {
      const w = a + (q ? 0.42 : -0.42);
      const d = out * (q ? 0.62 : 0.98);
      const tip = /** @type {V3} */ ([fork[0] + Math.cos(w) * d, H * rng.range(0.94, 1.04), fork[2] + Math.sin(w) * d]);
      tube(b, [[tip[0] * 0.94, H * 1.2, tip[2] * 0.94], tip], [0.014, 0.008], 4, bark, () => bend(H));
      spots.push([tip[0], tip[1] - 0.05, tip[2]]);
    }
  }
  clump(b, { at: [fork[0], H * 1.56, fork[2]], radius: 0.78, flat: 0.72, detail: [3, 2, 1][lod], lumps: 0.32, rng: rng.fork("crown-top"), palette, bend: bend(H * 1.5), high: 1, sprigs: [170, 60, 0][lod], leaf: 0.2 });
  while (lod === 0 && spots.length < SPOTS) {
    const p = spots[spots.length - 10];
    spots.push([p[0] * 0.9 + 0.09, p[1] - 0.09, p[2] * 0.9 - 0.06]);
  }
  return { shape: b.build(), spots };
}

/**
 * A fruit, one across its middle, hanging from its stalk: a round berry, or a longer one.
 * @param {readonly [number, number, number]} colour sRGB 0..255 @param {Palette} palette @param {boolean} long
 */
export function fruitShape(colour, palette, long) {
  const b = new Builder(0.2);
  const rows = 9;
  const sides = 12;
  const dark = mix3([colour[0], colour[1], colour[2]], [20, 6, 10], 0.34);
  const pale = mix3([colour[0], colour[1], colour[2]], [255, 236, 170], 0.3);
  const first = 0;
  for (let k = 0; k <= rows; k++) {
    const f = k / rows;
    const a = f * Math.PI;
    // Dimpled where its stalk goes in, a little fuller below.
    const r = 0.5 * Math.sin(a) * (long ? 0.86 + 0.16 * f : 1);
    const y = (long ? 0.62 : 0.47) * Math.cos(a) - 0.1 * Math.exp(-f * 16);
    for (let s = 0; s <= sides; s++) {
      const t = (s / sides) * Math.PI * 2;
      const n = unit([Math.sin(a) * Math.cos(t), Math.cos(a), Math.sin(a) * Math.sin(t)]);
      // Riper on one side, darker beneath.
      const ripe = 0.5 + 0.5 * Math.cos(t);
      b.vertex([r * Math.cos(t), y, r * Math.sin(t)], n, mix3(mix3(dark, [colour[0], colour[1], colour[2]], 0.35 + 0.65 * (1 - f)), pale, 0.5 * ripe * (1 - f) * (long ? 1 : 0.6)), 0, 0.12);
    }
  }
  for (let k = 0; k < rows; k++) for (let s = 0; s < sides; s++) {
    const a = first + k * (sides + 1) + s;
    b.index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
  }
  const stalk = () => mix3(palette.deep, palette.bark, 0.4);
  tube(b, [[0, 0.32, 0], [0.03, 0.62, 0.02]], [0.05, 0.035], 5, stalk, () => 0);
  for (let k = 0; k < 4; k++) blade(b, { from: [0, 0.37, 0], heading: k * 1.571 + 0.3, rise: 0.25, length: 0.34, width: 0.17, arch: 0.8, segments: 2, widest: 0.4, base: palette.deep, tip: palette.leaf, bend: 0, limp: 0 });
  return b.build();
}

/** Thorny stems that arch and cross, leaves massed on them: taller than what lives here, and nothing goes through. @param {Palette} palette @param {number} lod */
export function bramble(palette, lod) {
  const rng = new Rng("bramble");
  const b = new Builder(2.4);
  const bend = (/** @type {number} */ y) => 0.02 * y;
  b.hide = SKIN.bark;
  const stem = (/** @type {number} */ f) => mix3(palette.bark, palette.thorn, f * 0.6);
  if (lod < 2) for (let k = 0; k < (lod ? 6 : 13); k++) {
    b.startPart();
    const a = k * 2.39996;
    const [x, z] = [Math.cos(a) * 0.55, Math.sin(a) * 0.4];
    const over = a + 2.2 + rng.range(-0.6, 0.6);
    const high = rng.range(1.3, 2.5);
    /** @type {V3[]} */
    const path = [[x, -0.2, z], [x * 1.1, high * 0.6, z * 1.1], [x + Math.cos(over) * 0.5, high, z + Math.sin(over) * 0.45], [x + Math.cos(over) * 1.25, high * 0.72, z + Math.sin(over) * 0.95]];
    tube(b, path, [0.06, 0.05, 0.035, 0.012], lod ? 4 : 6, stem, (f) => bend(high * f));
    if (lod === 0) for (let q = 0; q < 9; q++) {
      const f = 0.15 + (q / 9) * 0.8;
      const at = f * 3;
      const s = Math.min(2, Math.floor(at));
      const p = mix3(path[s], path[s + 1], at - s);
      const d = unit([Math.cos(q * 2.4 + k), 0.35, Math.sin(q * 2.4 + k)]);
      tube(b, [p, [p[0] + d[0] * 0.13, p[1] + d[1] * 0.13, p[2] + d[2] * 0.13]], [0.02, 0.002], 3, () => palette.thorn, () => bend(p[1]));
    }
  }
  for (const [k, [x, y, z, r]] of /** @type {[number, number, number, number][]} */ ([[0, 0.28, 0.05, 0.86], [0.78, 0.2, 0.2, 0.74], [-0.76, 0.22, -0.15, 0.76], [0.34, 0.95, -0.1, 0.66], [-0.38, 1.05, 0.12, 0.64], [0.05, 1.6, 0, 0.46]]).entries()) {
    b.startPart();
    clump(b, { at: [x, y, z], radius: r, flat: 0.86, detail: [2, 2, 1][lod], lumps: 0.4, rng: rng.fork(`leaf-${k}`), palette, bend: bend(y), high: y / 2.2, sprigs: [110, 36, 0][lod], leaf: 0.2 });
  }
  return b.build();
}
