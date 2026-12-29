// @ts-check
// Bodies of the lineages other than home's: caps, gas bladders, coral, coils, plates and sails (see
// src/core/plant-form.js, which says which of them a genome builds). Six ways of being a plant that share no
// outline with ours, each with trees, shrubs and low plants for easy country and for hard. Built from the same
// pieces, at the same three levels of detail. Pure, for workers and tests.

import { trunkOf } from "../../../core/plant-form.js";
import { PG } from "../../../core/plants.js";
import { bead, bendAt, blade, cross, fan, lathe, lump, mix3, shrubLimp, SKIN, TAU, treeLimp, tube, unit } from "./plant-parts.js";

/** @typedef {import("./plant-parts.js").V3} V3 */
/** @typedef {import("./plant-colour.js").RGB} RGB */

/**
 * What every body is built from.
 * @typedef {object} Making
 * @property {import("./plant-parts.js").Builder} b
 * @property {ArrayLike<number>} g genome
 * @property {import("../../../core/plants.js").PlantTraits} t
 * @property {import("./plant-colour.js").PlantPalette} palette
 * @property {import("../../../core/rng.js").Rng} rng
 * @property {number} lod
 * @property {number} H its height
 * @property {number} S its crown's radius
 * @property {import("../../../core/plant-form.js").Stem[]} stems what of it is solid
 */

const GOLDEN = 2.39996;
/** @param {RGB} c @param {number} f @returns {V3} */
const dim = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
/** @param {number} angle @param {number} out @param {number} y @returns {V3} */
const round = (angle, out, y) => [Math.cos(angle) * out, y, Math.sin(angle) * out];

/** What `make` builds shines by night, if this world's plants do. @param {Making} m @param {() => void} make */
function shining(m, make) {
  const was = m.b.glow;
  m.b.glow = m.palette.glow;
  make();
  m.b.glow = was;
}

/**
 * A tree's stem, flared at its foot, leaning in a slow S.
 * @param {Making} m
 * @param {number} top how high it goes
 * @param {{ taper?: number, colour?: (t: number) => ArrayLike<number>, swell?: (t: number) => number, lean?: number, rows?: number }} [o]
 * @returns {{ at: (f: number) => V3, bend: (y: number) => number, thick: number }} the stem at a share of its height
 */
function trunk(m, top, { taper = 0.6, colour, swell, lean = 0.05, rows = 9 } = {}) {
  const { b, g, H, lod, palette, rng } = m;
  const thick = trunkOf(g);
  const turn = rng.next() * TAU;
  const off = H * lean * (0.4 + g[PG.curl]);
  const at = (/** @type {number} */ f) => round(turn, off * (Math.sin(f * Math.PI * 1.5) * 0.5 + f * 0.6), f * top);
  const bend = (/** @type {number} */ y) => bendAt(Math.min(y, H), H, treeLimp(g[PG.wood]));
  const n = [rows, Math.ceil(rows / 2), 2][lod];
  const path = Array.from({ length: n }, (_, k) => {
    const p = at(Math.pow(k / (n - 1), 1.25));
    if (k === 0) p[1] = -H * 0.1;
    return p;
  });
  const girth = path.map((_, k) => {
    const f = Math.pow(k / (n - 1), 1.25);
    return thick * (1 - taper * f) * (1 + 0.8 * Math.exp(-f * 11)) * (swell ? swell(f) : 1);
  });
  b.part = 0;
  // Ringed or furrowed, as the species has it; the arms it bears keep the skin of the rest.
  const was = b.hide;
  b.hide = g[PG.bark] < 0.45 ? SKIN.rings : SKIN.bark;
  tube(b, path, girth, [10, 6, 3][lod], colour ?? ((f) => mix3(dim(palette.bark, 0.6), palette.bark, Math.min(1, 0.2 + f * 1.4))), (f) => bend(Math.pow(f, 1.25) * top));
  b.hide = was;
  return { at, bend, thick };
}

/** A dome's outline from its rim up to its crown, with a lip turned in beneath. @param {number} r @param {number} deep @returns {[number, number][]} */
const domeOf = (r, deep) => [[r * 0.15, deep * 0.22], [r * 0.6, deep * 0.12], [r * 0.92, 0], [r, deep * 0.12], [r * 0.9, deep * 0.45], [r * 0.62, deep * 0.8], [r * 0.3, deep * 0.96], [r * 0.01, deep]];

/** A tapering, bending arm from a root along a heading, curling as it goes. @param {V3} from @param {number} heading @param {number} rise radians it leaves at @param {number} length @param {number} curl radians it turns over its length, tightening @param {number} n @returns {V3[]} */
function arm(from, heading, rise, length, curl, n) {
  const path = [from];
  let [x, y] = [0, 0];
  for (let k = 1; k < n; k++) {
    const f = (k - 0.5) / (n - 1);
    const a = rise + curl * f * f;
    // Steps shorten towards the tip, so a tight curl stays round.
    const step = (length / (n - 1)) * (1.35 - 0.7 * f);
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    path.push([from[0] + Math.cos(heading) * x, from[1] + y, from[2] + Math.sin(heading) * x]);
  }
  return path;
}

/** Radii from one thickness to another, closed at the end. @param {number} n @param {number} from @param {number} to */
const tapering = (n, from, to) => Array.from({ length: n }, (_, k) => (k === n - 1 ? to * 0.3 : from + (to - from) * (k / (n - 1))));

/** Low plants' sway at a height. @param {number} H @param {number} limp */
const lowBend = (H, limp) => (/** @type {number} */ y) => bendAt(Math.max(0, y), H, limp);

/** @type {Readonly<Record<string, (m: Making) => void>>} */
export const ALIEN_BODIES = Object.freeze({
  // ---- Caps: they hold up lids and shelves. (The capped tree itself also grows on home, in plant-mesh.js.)
  shelves(m) {
    // A stout post with half-round shelves climbing it in a spiral, and a small cap.
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.94, { taper: 0.45 });
    const n = [9, 7, 3][lod];
    const turn = rng.next() * TAU;
    for (let k = 0; k <= n; k++) {
      const f = 0.24 + (0.7 * k) / n;
      const last = k === n;
      const r = last ? S * 0.6 : S * (1.05 - 0.55 * f) * rng.range(0.85, 1.1);
      const p = at(last ? 1 : f);
      const a = turn + k * GOLDEN;
      b.startPart();
      lathe(b, {
        at: last ? [p[0], p[1] - r * 0.2, p[2]] : [p[0] + Math.cos(a) * r * 0.62, p[1], p[2] + Math.sin(a) * r * 0.62],
        axis: last ? [0, 1, 0] : [Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18],
        profile: lod === 2 ? [[r * 0.1, r * 0.08], [r, 0], [r * 0.7, r * 0.28], [0.01, r * 0.34]] : domeOf(r, r * 0.36),
        sides: [16, 9, 5][lod],
        colour: (q, s) => (q < (lod === 2 ? 1 : 2) ? mix3(palette.deep, palette.bloom, s & 1 ? 0.15 : 0.35) : q < 4 ? palette.young : mix3(palette.leaf, palette.deep, (q - 4) * 0.16)),
        bend: bend(p[1]),
        leafy: 0.7,
        wave: (w) => 1 + 0.06 * Math.sin(w * 3 + k),
      });
    }
    if (g[PG.bloom] > 0.3 && lod < 2) shining(m, () => {
      for (let k = 0; k < (lod ? 5 : 12); k++) {
        const p = at(0.12 + 0.7 * ((k * 0.618) % 1));
        const a = k * GOLDEN + 1;
        bead(b, [p[0] + Math.cos(a) * thick * 0.95, p[1], p[2] + Math.sin(a) * thick * 0.95], thick * 0.26, palette.bloom, bend(p[1]), 1);
      }
    });
  },
  trumpets(m) {
    // Tall cups on narrow stalks, open to the sky.
    const { b, g, palette, rng, lod, H, S } = m;
    const n = [6, 5, 3][lod];
    for (let k = 0; k < n; k++) {
      b.startPart();
      const a = k * GOLDEN + rng.range(-0.3, 0.3);
      const h = H * (k ? rng.range(0.45, 0.85) : 1);
      const out = k ? S * 0.55 : 0;
      const r = h * (0.17 + 0.1 * g[PG.leafSize]);
      const outline = /** @type {[number, number][]} */ ([[0.13, -0.04], [0.1, 0.35], [0.18, 0.62], [0.52, 0.84], [1, 1], [0.94, 1.015], [0.44, 0.84], [0.12, 0.62], [0.01, 0.56]]);
      const rows = lod === 2 ? [0, 2, 4, 6, 8] : outline.map((_, q) => q);
      lathe(b, {
        at: round(a, out * 0.6, 0),
        axis: [Math.cos(a) * 0.22 * (k ? 1 : 0.2), 1, Math.sin(a) * 0.22 * (k ? 1 : 0.2)],
        profile: rows.map((q) => [outline[q][0] * r, outline[q][1] * h]),
        sides: [14, 11, 5][lod],
        colour: (q, s) => (rows[q] >= 6 ? mix3(palette.bloom, palette.deep, (rows[q] - 6) * 0.35) : rows[q] >= 4 ? palette.young : mix3(palette.bark, palette.leaf, rows[q] / 3 - (s & 1 ? 0.2 : 0))),
        bend: h * shrubLimp(g[PG.wood]) * 0.35,
        wave: (w, q) => (rows[q] >= 3 && rows[q] <= 6 ? 1 + 0.07 * Math.sin(w * 4) : 1),
      });
      if (lod === 0) shining(m, () => bead(b, [Math.cos(a) * (out * 0.6 + (k ? h * 0.13 : h * 0.026)), h * 0.62, Math.sin(a) * (out * 0.6 + (k ? h * 0.13 : h * 0.026))], r * 0.2, palette.pollen, h * shrubLimp(g[PG.wood]) * 0.35, 1));
    }
  },
  puffs(m) {
    // Fat balls on short feet, pored at the top.
    const { b, palette, rng, lod, H, stems } = m;
    const n = [5, 4, 1][lod];
    for (let k = 0; k < n; k++) {
      const f = k ? rng.range(0.32, 0.6) : 1;
      const r = k ? H * f * 0.42 : stems[0]?.radius ?? H * 0.36;
      const p = round(k * GOLDEN, k ? H * 0.36 + r * 0.8 : 0, 0);
      const h = H * f;
      lathe(b, {
        at: [p[0], -0.05 * H, p[2]],
        profile: [[r * 0.5, 0], [r * 0.46, h * 0.16], [r * 0.86, h * 0.34], [r, h * 0.58], [r * 0.84, h * 0.83], [r * 0.42, h * 0.99], [r * 0.24, h * 1.05], [r * 0.12, h * 0.94]].slice(0, lod === 2 ? 7 : 8).map(([a, y]) => /** @type {[number, number]} */ ([a, y])),
        sides: [16, 9, 6][lod],
        colour: (q, s) => (q === 7 ? palette.deep : q === 6 ? palette.bloom : q < 2 ? palette.bark : mix3(mix3(palette.deep, palette.leaf, q / 4), palette.young, (s + q) % 4 === 0 ? 0.75 : 0.12)),
        bend: 0,
        leafy: 0.2,
      });
    }
  },
  cups(m) {
    const { b, g, palette, rng, lod, H, S } = m;
    const bend = lowBend(H, 0.1);
    for (let k = 0; k < [8, 5, 3][lod]; k++) {
      b.startPart();
      const h = H * (k ? rng.range(0.4, 0.9) : 1);
      const r = h * 0.34;
      const p = round(k * GOLDEN, S * 0.75 * Math.sqrt(k / 8), 0);
      lathe(b, {
        at: p,
        profile: lod === 2 ? [[r * 0.2, 0], [r, h], [r * 0.86, h * 0.97], [0.01, h * 0.55]] : [[r * 0.22, -0.02 * H], [r * 0.18, h * 0.45], [r * 0.72, h * 0.68], [r, h], [r * 0.8, h * 0.96], [r * 0.45, h * 0.72], [0.01, h * 0.64]],
        sides: [10, 6, 4][lod],
        colour: (q) => (q >= (lod === 2 ? 2 : 4) ? palette.bloom : q === (lod === 2 ? 1 : 3) ? palette.young : mix3(palette.bark, palette.leaf, q / 3)),
        bend: bend(h) * 0.6,
      });
    }
    if (g[PG.bloom] > 0.6 && lod === 0) shining(m, () => bead(b, [0, H * 0.72, 0], H * 0.07, palette.pollen, bend(H) * 0.6, 1));
  },
  buttons(m) {
    // Little domes crowding the ground.
    const { b, palette, rng, lod, H, S } = m;
    for (let k = 0; k < [9, 6, 3][lod]; k++) {
      const h = H * (k ? rng.range(0.35, 0.8) : 0.95);
      const r = h * 0.62;
      const p = round(k * GOLDEN, S * 0.95 * Math.sqrt(k / 9), 0);
      if (lod < 2) tube(b, [[p[0], -0.03 * H, p[2]], [p[0], h * 0.6, p[2]]], [r * 0.34, r * 0.26], lod ? 4 : 6, () => palette.bark, () => 0);
      const spots = k % 3 !== 2;
      lathe(b, { at: [p[0], h * (lod === 2 ? 0.2 : 0.5), p[2]], profile: lod ? [[r * 0.4, 0], [r, h * 0.04], [r * 0.66, h * 0.4], [0.01, h * 0.5]] : domeOf(r, h * 0.5), sides: [12, 7, 5][lod], colour: (q) => (q < 2 && !lod ? palette.deep : mix3(palette.leaf, palette.young, q / 7)), bend: 0 });
      if (spots && lod === 0) shining(m, () => {
        for (let q = 0; q < 5; q++) {
          const w = 0.2 + 0.14 * q;
          bead(b, [p[0] + Math.cos(q * GOLDEN) * r * w, h * (0.5 + 0.5 * Math.sqrt(1 - w * w) * 0.98), p[2] + Math.sin(q * GOLDEN) * r * w], r * 0.11, palette.bloom, 0);
        }
      });
    }
  },

  // ---- Bladders: gas and water held in skins.
  floats(m) {
    // Bladders of light gas straining upward on long tethers from one stem. The wind has its way with them.
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.46, { taper: 0.5 });
    const head = at(1);
    const n = lod === 2 ? 4 : 5 + Math.round(4 * g[PG.branching]);
    for (let k = 0; k < n; k++) {
      b.startPart();
      const a = k * GOLDEN + rng.range(-0.2, 0.2);
      const f = Math.sqrt(k / n);
      const r = S * (0.44 - 0.16 * f) * rng.range(0.85, 1.12);
      const top = round(a, S * 0.95 * f, H - r * 1.2 - H * 0.26 * f * rng.range(0.6, 1.1));
      const p = /** @type {V3} */ ([head[0] + top[0], top[1], head[2] + top[2]]);
      const loose = H * 0.075;
      const knee = mix3(head, p, 0.45);
      knee[1] -= H * 0.03;
      const hang = bend(head[1]);
      tube(b, lod === 2 ? [head, [p[0], p[1] - r * 1.15, p[2]]] : [head, knee, [p[0], p[1] - r * 1.15, p[2]]], lod === 2 ? [thick * 0.34, thick * 0.17] : [thick * 0.34, thick * 0.17, thick * 0.13], [5, 3, 3][lod], (q) => mix3(palette.bark, palette.deep, q), (q) => hang + loose * q * q);
      const seams = 8;
      lathe(b, {
        at: [p[0], p[1] - r * 1.25, p[2]],
        profile: (lod === 2 ? [[0.06, 0], [1, 1.35], [0.01, 2.48]] : [[0.06, 0], [0.34, 0.26], [0.78, 0.8], [1, 1.45], [0.86, 2.0], [0.48, 2.36], [0.01, 2.48]]).map(([w, y]) => /** @type {[number, number]} */ ([w * r, y * r])),
        sides: [16, 12, 5][lod],
        colour: (q, s) => mix3(mix3(palette.bloom, palette.young, Math.min(1, lod === 2 ? q / 2 : q / 3)), palette.leaf, q < 1 ? 1 : (lod ? 0.25 : s % 2 === 0 ? 0.62 : 0.05)),
        bend: hang + loose,
        leafy: 0.29,
        wave: (w) => 1 + (lod ? 0 : 0.045 * Math.abs(Math.sin((w * seams) / 2))),
      });
      if (lod === 0) shining(m, () => bead(b, [p[0], p[1] - r * 1.22, p[2]], r * 0.17, palette.pollen, hang + loose, 1));
    }
  },
  gourd(m) {
    // One water-fat bulb standing on another, each smaller, with a tuft on the last.
    const { b, g, palette, lod, H } = m;
    const n = 3 + Math.round(2 * g[PG.branching]);
    const thick = trunkOf(g);
    const fat = Math.max(thick * 1.35, H * 0.085);
    const bend = (/** @type {number} */ y) => bendAt(Math.min(y, H), H, 0.014);
    let y = -0.04 * H;
    const share = 0.8;
    const sum = (1 - share ** n) / (1 - share);
    for (let k = 0; k < n; k++) {
      const h = ((H * 0.98) / sum) * share ** k;
      const r = fat * 1.5 * share ** k;
      lathe(b, {
        at: [0, y, 0],
        profile: (lod === 2 ? [[0.6, 0], [1, 0.4], [0.42, 1]] : [[0.55, 0], [0.92, 0.2], [1, 0.42], [0.84, 0.68], [0.5, 0.9], [0.42, 1]]).map(([w, v]) => /** @type {[number, number]} */ ([w * r, v * h * 1.03])),
        sides: [16, 9, 5][lod],
        colour: (q, s) => mix3(mix3(palette.deep, palette.leaf, 0.25 + q * 0.16), palette.young, q === 5 ? 0.9 : (s % 4 === 0 ? 0.5 : 0) + 0.1 * k),
        bend: bend(y + h * 0.5),
      });
      y += h;
      if (lod === 0 && k < n - 1) shining(m, () => {
        for (let q = 0; q < 7; q++) bead(b, round(q * (TAU / 7) + k, r * 0.52, y), r * 0.1, palette.bloom, bend(y));
      });
    }
    for (let k = 0; k < [9, 6, 4][lod]; k++) blade(b, { from: [0, y - H * 0.02, 0], heading: k * GOLDEN, rise: 0.5 + 0.8 * ((k * 0.37) % 1), length: H * 0.22, width: H * 0.035, arch: 1.4, segments: lod ? 2 : 4, widest: 0.4, base: palette.young, tip: palette.bloom, bend: bend(H), limp: 0.24, blunt: lod ? 0.4 : 0.05 });
  },
  balloons(m) {
    const { b, g, palette, rng, lod, H, S } = m;
    for (let k = 0; k < [7, 5, 3][lod]; k++) {
      b.startPart();
      const h = H * (k ? rng.range(0.45, 0.9) : 1);
      const r = h * 0.19;
      const a = k * GOLDEN;
      const p = round(a, S * (k ? 0.7 : 0.05), h - r * 2);
      const limp = H * 0.13;
      tube(b, [round(a, S * 0.08, -0.02 * H), round(a, S * (k ? 0.32 : 0.02), h * 0.45), p], [H * 0.026, H * 0.018, H * 0.013], [5, 3, 3][lod], (f) => mix3(palette.bark, palette.leaf, f), (f) => limp * f * f);
      const put = () => lathe(b, { at: p, profile: (lod === 2 ? [[0.1, 0], [1, 1.02], [0.01, 2]] : [[0.1, 0], [0.62, 0.36], [1, 1.02], [0.8, 1.62], [0.34, 1.94], [0.01, 2]]).map(([w, y]) => /** @type {[number, number]} */ ([w * r, y * r])), sides: [12, 10, 5][lod], colour: (q, s) => mix3(palette.bloom, q > 3 ? palette.young : palette.leaf, s % 3 === 0 ? 0.55 : 0.12), bend: limp });
      if (g[PG.bloom] > 0.45) shining(m, put);
      else put();
    }
  },
  bubbles(m) {
    // A heap of taut skins, the big ones below.
    const { b, palette, rng, lod, H, stems } = m;
    const wide = stems[0]?.radius ?? H * 0.6;
    const n = [17, 10, 4][lod];
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const r = H * (0.34 - 0.2 * f) * (k ? rng.range(0.8, 1.1) : 1.15);
      const y = H * 0.26 + (H - r - H * 0.26) * f * 0.94;
      const out = (wide * 1.05 - r * 0.6) * Math.sqrt(Math.max(0, 1 - f * f * 0.9)) * (k ? 1 : 0);
      const p = round(k * GOLDEN, Math.max(0, out), y);
      lump(b, p, [r, r, r], 0, 0, mix3(palette.deep, palette.leaf, 0.3 + f * 0.6), k % 4 === 1 ? palette.bloom : palette.young, 2 - lod, 0);
    }
  },
  beads(m) {
    // Strings of beads that arch out and lie along the ground.
    const { b, g, palette, rng, lod, H, S } = m;
    const bend = lowBend(H, 0.14);
    const strings = [7, 5, 2][lod];
    for (let k = 0; k < strings; k++) {
      b.startPart();
      const n = [7, 5, 3][lod];
      const path = arm([0, 0, 0], k * GOLDEN + rng.range(-0.3, 0.3), 1.35 - 0.2 * (k % 3), Math.max(S, H) * 1.5, -2.1 - 0.7 * g[PG.droop], n + 1);
      if (lod < 2) tube(b, path, path.map(() => H * 0.022), 3, () => palette.bark, (f) => bend(path[Math.round(f * n)][1]));
      const put = () => path.slice(1).forEach((p, q) => bead(b, p, H * (0.15 - 0.09 * (q / n)), q % 3 === 2 ? palette.bloom : mix3(palette.leaf, palette.young, q / n), bend(p[1]), lod ? 0 : 1));
      if (g[PG.bloom] > 0.5) shining(m, put);
      else put();
    }
  },
  pearls(m) {
    // Water stored in a carpet of beads, tight to the ground.
    const { b, palette, rng, lod, H, S } = m;
    const n = [22, 12, 4][lod];
    for (let k = 0; k < n; k++) {
      const f = Math.sqrt(k / n);
      const r = H * (0.34 - 0.17 * f) * rng.range(0.8, 1.15) * (lod === 2 ? 1.4 : 1);
      const p = round(k * GOLDEN, Math.max(S, H) * 1.05 * f, r * 0.75);
      lump(b, p, [r, r * 0.94, r], 0, 0, palette.deep, k % 5 === 2 ? palette.bloom : mix3(palette.leaf, palette.young, 0.3 + 0.7 * ((k * 0.37) % 1)), lod ? 0 : 1, 0);
    }
  },

  // ---- Coral: stone-stiff branches, hardly stirred by any wind.
  antlers(m) {
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.38, { taper: 0.25 });
    const depthTo = [4, 3, 1][lod];
    let tips = 0;
    /** @param {V3} from @param {V3} dir @param {number} length @param {number} r @param {number} depth */
    const grow = (from, dir, length, r, depth) => {
      const end = /** @type {V3} */ ([from[0] + dir[0] * length, from[1] + dir[1] * length, from[2] + dir[2] * length]);
      const mid = mix3(from, end, 0.55);
      mid[1] -= length * 0.06;
      tube(b, lod === 2 ? [from, end] : [from, mid, end], lod === 2 ? [r, r * 0.74] : [r, r * 0.86, r * 0.74], [8, 5, 3][lod], (f) => mix3(palette.bark, palette.leaf, Math.min(1, (depth + f) / 3)), (f) => bend(from[1] + (end[1] - from[1]) * f) * 0.5);
      if (depth >= depthTo) {
        const put = () => bead(b, end, r * (lod === 2 ? 3 : 1.5), ++tips % 3 ? palette.young : palette.bloom, bend(end[1]) * 0.5, lod ? 0 : 1);
        return shining(m, put);
      }
      const forks = depth === 0 ? 3 + Math.round(g[PG.branching]) : 2;
      const turn = rng.next() * TAU;
      for (let k = 0; k < forks; k++) {
        const a = turn + (k / forks) * TAU + rng.range(-0.35, 0.35);
        const spread = depth === 0 ? 0.95 : 0.72;
        grow(end, unit([dir[0] * 0.8 + Math.cos(a) * spread, dir[1] * 0.8 + 0.34, dir[2] * 0.8 + Math.sin(a) * spread]), length * rng.range(0.74, 0.9) * (lod === 2 ? 1.9 : 1), r * 0.68, depth + 1);
      }
    };
    // Its reach is the crown's: how long the first arms are follows from how often they fork.
    grow(at(1), [0, 1, 0], Math.min(H * 0.21, S * 0.75), Math.max(thick * 0.8, H * 0.032), 0);
  },
  seafan(m) {
    // Branches that fork in one plane, meeting the low sun face on, webbed between.
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.3, { taper: 0.3, lean: 0 });
    const foot = at(1);
    const heading = rng.next() * TAU;
    const right = [Math.cos(heading), Math.sin(heading)];
    const ribs = [9, 7, 5][lod];
    const R = H * 0.7;
    const wide = Math.min(1.15, 0.45 + (S / H) * 1.5);
    const limp = treeLimp(g[PG.wood]) * 0.5;
    fan(b, { at: foot, heading, lean: 0, radius: R * 0.93, from: -wide, to: wide, rays: (ribs - 1) * (lod === 2 ? 1 : 2), rings: [5, 3, 2][lod], pleat: 0.012, colour: (o, _a, ray) => mix3(palette.deep, ray & 1 ? palette.leaf : palette.young, 0.25 + 0.65 * o), bend: bend(foot[1]), limp, edge: (x) => 0.9 + 0.1 * Math.cos(x * TAU * (ribs - 1)) });
    b.part = 0;
    for (let k = 0; k < ribs; k++) {
      const a = -wide + (2 * wide * k) / (ribs - 1);
      const rows = [6, 4, 3][lod];
      const path = Array.from({ length: rows }, (_, q) => {
        const f = q / (rows - 1);
        const w = a * (0.72 + 0.28 * f);
        return /** @type {V3} */ ([foot[0] + right[0] * Math.sin(w) * R * f, foot[1] + Math.cos(w) * R * f, foot[2] + right[1] * Math.sin(w) * R * f]);
      });
      tube(b, path, tapering(rows, thick * 0.5, thick * 0.2), [6, 4, 3][lod], (f) => mix3(palette.bark, palette.leaf, f * 0.8), (f) => bend(foot[1]) + f * f * R * limp);
      if (lod < 2) shining(m, () => bead(b, path[rows - 1], thick * 0.36, k & 1 ? palette.bloom : palette.young, bend(foot[1]) + R * limp, lod ? 0 : 1));
    }
  },
  staghorn(m) {
    const { b, g, palette, rng, lod, H, S } = m;
    const n = [7, 5, 4][lod];
    const bend = lowBend(H, 0.02);
    for (let k = 0; k < n; k++) {
      const a = k * GOLDEN + rng.range(-0.2, 0.2);
      const h = H * (k ? rng.range(0.6, 0.95) : 1);
      const out = k ? S * rng.range(0.55, 1) : 0;
      const end = round(a, out, h);
      const knee = round(a, out * 0.75, h * 0.5);
      const r = H * 0.05;
      tube(b, [[0, -0.04 * H, 0], knee, end], [r * 1.3, r, r * 0.6], [7, 5, 3][lod], (f) => mix3(palette.bark, palette.leaf, f), (f) => bend(h * f));
      shining(m, () => bead(b, end, r * (lod === 2 ? 1.5 : 0.95), palette.bloom, bend(h), lod ? 0 : 1));
      if (lod === 2) continue;
      for (let q = 0; q < 2 + Math.round(g[PG.branching]); q++) {
        const from = mix3(knee, end, 0.15 + 0.32 * q);
        const c = a + (q & 1 ? 1.1 : -1.1);
        const tip = /** @type {V3} */ ([from[0] + Math.cos(c) * H * 0.17, from[1] + H * 0.2, from[2] + Math.sin(c) * H * 0.17]);
        tube(b, [from, tip], [r * 0.7, r * 0.5], lod ? 3 : 6, () => palette.leaf, () => bend(from[1]));
        bead(b, tip, r * 0.72, palette.young, bend(from[1]), lod ? 0 : 1);
      }
    }
  },
  brain(m) {
    // A great dome folded like a brain.
    const { b, palette, lod, H, stems } = m;
    const r = stems[0]?.radius ?? H * 0.6;
    const rows = [12, 7, 4][lod];
    const profile = Array.from({ length: rows }, (_, q) => {
      const a = (q / (rows - 1)) * (Math.PI / 2 + 0.25) - 0.25;
      return /** @type {[number, number]} */ ([Math.max(0.001, Math.cos(a)) * r, H * (0.12 + 0.86 * Math.sin(a))]);
    });
    const ridge = (/** @type {number} */ a, /** @type {number} */ q) => Math.sin(a * 7 + 2.4 * Math.sin(q * 0.9) + 1.3 * Math.sin(a * 3));
    const sides = [44, 18, 8][lod];
    lathe(b, { at: [0, 0, 0], profile, sides, colour: (q, s) => mix3(palette.deep, mix3(palette.leaf, palette.young, q / rows), lod === 2 ? 0.75 : 0.5 + 0.5 * ridge((s / sides) * TAU, q)), bend: 0, wave: (a, q) => (lod === 2 ? 1 : 1 + 0.05 * ridge(a, q) * (1 - q / rows)) });
  },
  lace(m) {
    const { b, palette, rng, lod, H } = m;
    for (let k = 0; k < [6, 4, 2][lod]; k++) {
      const r = H * (k ? rng.range(0.5, 0.9) : 1);
      fan(b, { at: round(k * GOLDEN, k ? H * 0.25 : 0, 0), heading: k * GOLDEN + rng.range(-0.4, 0.4), lean: k ? 0.35 : 0.08, radius: r, from: -0.95, to: 0.95, rays: [14, 7, 4][lod], rings: [4, 2, 1][lod], pleat: 0.018, colour: (o, _a, ray) => mix3(palette.deep, ray & 1 ? palette.young : palette.leaf, 0.15 + 0.85 * o), bend: 0, limp: 0.05, edge: (x) => 0.86 + 0.14 * Math.cos(x * TAU * 5) });
    }
  },
  fingers(m) {
    const { b, palette, rng, lod, H, S } = m;
    for (let k = 0; k < [11, 7, 4][lod]; k++) {
      const h = H * (k ? rng.range(0.4, 0.9) : 1);
      const a = k * GOLDEN;
      const out = Math.max(S, H * 0.6) * 0.8 * Math.sqrt(k / 11);
      const r = H * 0.085 * (lod === 2 ? 1.5 : 1);
      const end = round(a, out * 1.25, h - r);
      tube(b, [round(a, out, -0.04 * H), round(a, out * 1.04, h * 0.5), end], [r * 0.85, r * 1.05, r * 0.95], [7, 5, 3][lod], (f) => mix3(palette.deep, palette.leaf, 0.3 + 0.7 * f), () => 0);
      shining(m, () => bead(b, end, r * 1.08, k % 3 === 1 ? palette.bloom : palette.young, 0, lod ? 0 : 1));
    }
  },

  // ---- Coils: limbs that reach, wind and sweep.
  tentacles(m) {
    // A stout stem that ends in long arms, sweeping up and out and curling at their tips.
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.52, { taper: 0.3 });
    const head = at(1);
    const n = lod === 2 ? 5 : 6 + Math.round(3 * g[PG.branching]);
    for (let k = 0; k < n; k++) {
      b.startPart();
      const rows = [15, 8, 4][lod];
      const inner = k % 3 === 0;
      const path = arm(head, (k / n) * TAU + rng.range(-0.2, 0.2), inner ? 1.35 : 0.95, (inner ? H * 0.52 : H * 0.4 + S * 0.55) * rng.range(0.9, 1.1), (inner ? 3.6 : -3.4) - (inner ? -1.6 : 1.8) * g[PG.curl], rows);
      const r = Math.max(thick * 0.6, H * 0.034);
      const limp = H * 0.05;
      const sway = (/** @type {number} */ f) => bend(head[1]) + limp * f * f;
      tube(b, path, tapering(rows, r, r * 0.2), [7, 5, 3][lod], (f) => mix3(mix3(palette.bark, palette.leaf, Math.min(1, f * 2.2)), palette.young, Math.max(0, f * 1.6 - 0.6)), sway, 1.6);
      if (lod === 2) continue;
      // Suckers down the inside.
      if (lod === 0) shining(m, () => {
        for (let q = 3; q < rows - 1; q++) {
          const p = path[q];
          const along = unit([path[q + 1][0] - p[0], path[q + 1][1] - p[1], path[q + 1][2] - p[2]]);
          const side = cross(along, unit([-(p[2] - head[2]), 0, p[0] - head[0]]));
          const w = r * (1 - 0.8 * (q / (rows - 1)));
          const s = inner ? 0.75 : -0.75;
          bead(b, [p[0] + side[0] * w * s, p[1] + side[1] * w * s, p[2] + side[2] * w * s], w * 0.45, palette.bloom, sway(q / (rows - 1)));
        }
      });
    }
    b.part = 0;
    lump(b, [head[0], head[1] + thick * 0.1, head[2]], [thick * 0.95, thick * 0.7, thick * 0.95], 0, 0, palette.bark, palette.bloom, 2 - lod, bend(head[1]));
  },
  crozier(m) {
    // One great stem wound up at its top, with combs of leaflets down its back.
    const { b, g, palette, rng, lod, H } = m;
    const heading = rng.next() * TAU;
    const [dx, dz] = [Math.cos(heading), Math.sin(heading)];
    const thick = trunkOf(g);
    const bend = (/** @type {number} */ y) => bendAt(Math.min(y, H), H, treeLimp(g[PG.wood]) * 1.2);
    const coil = H * (0.17 + 0.05 * g[PG.curl]);
    const stalk = H - coil * 2;
    const rows = [30, 16, 9][lod];
    const path = Array.from({ length: rows }, (_, k) => {
      const f = k / (rows - 1);
      if (f < 0.42) {
        const u = f / 0.42;
        const x = -Math.sin(u * Math.PI) * H * 0.05;
        return /** @type {V3} */ ([dx * x, k === 0 ? -0.08 * H : (stalk + coil) * u, dz * x]);
      }
      const u = (f - 0.42) / 0.58;
      const a = Math.PI - u * TAU * 1.6;
      const r = coil * (1 - 0.82 * u);
      // Wound out of its own plane a little, so the turns do not run into each other.
      const x = coil + Math.cos(a) * r;
      return /** @type {V3} */ ([dx * x - dz * thick * u * 0.6, stalk + coil + Math.sin(a) * r, dz * x + dx * thick * u * 0.6]);
    });
    const girth = (/** @type {number} */ f) => thick * (1 - 0.72 * f) * (1 + 0.7 * Math.exp(-f * 14));
    tube(b, path, path.map((_, k) => girth(k / (rows - 1))), [9, 6, 4][lod], (f) => mix3(mix3(dim(palette.bark, 0.7), palette.bark, f * 4), mix3(palette.leaf, palette.young, f), Math.min(1, f * 2)), (f) => bend(Math.min(H, path[Math.round(f * (rows - 1))][1])));
    const end = path[rows - 1];
    shining(m, () => bead(b, end, thick * 0.62, palette.bloom, bend(end[1]), lod ? 0 : 1));
    // The comb.
    for (let k = Math.ceil(rows * 0.2); k < rows * 0.86; k += lod === 2 ? 2 : 1) {
      const f = k / (rows - 1);
      const p = path[k];
      const c = [dx * coil, stalk + coil, dz * coil];
      const out = f < 0.42 ? /** @type {V3} */ ([-dx, 0.35, -dz]) : unit([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
      const level = Math.hypot(out[0], out[2]);
      for (const q of lod === 0 ? [-0.5, 0.5] : [0]) blade(b, { from: p, heading: Math.atan2(out[2], out[0]) + q, rise: Math.atan2(out[1], level), length: H * 0.13 * (1.1 - 0.7 * f), width: H * (lod ? 0.05 : 0.026), arch: 0.5, segments: lod ? 1 : 3, widest: 0.4, base: palette.leaf, tip: palette.young, bend: bend(p[1]), limp: 0.2, fold: 0, blunt: 0.15 });
    }
  },
  anemone(m) {
    // A thick foot and a crown of soft arms, always feeling about.
    const { b, g, palette, rng, lod, H, stems } = m;
    const r = stems[0]?.radius ?? H * 0.25;
    const top = H * 0.5;
    const limp = H * 0.02;
    lathe(b, { at: [0, -0.04 * H, 0], profile: [[r * 1.15, 0], [r * 0.9, top * 0.3], [r * 0.86, top * 0.75], [r * 1.12, top], [r * 0.7, top * 1.06], [0.01, top * 0.94]], sides: [16, 9, 6][lod], colour: (q, s) => (q >= 4 ? palette.bloom : mix3(palette.bark, palette.leaf, (s & 1 ? 0.15 : 0.55) + q * 0.1)), bend: 0 });
    const n = [18, 11, 6][lod];
    for (let k = 0; k < n; k++) {
      b.startPart();
      const a = k * GOLDEN;
      const out = 0.45 + 0.55 * ((k * 0.618) % 1);
      const rows = [9, 5, 3][lod];
      const path = arm(round(a, r * out, top), a, 1.35 - 0.5 * out, H * 0.62 * rng.range(0.8, 1.05), -0.9 - 1.3 * g[PG.curl], rows);
      const w = H * (lod === 2 ? 0.055 : 0.034);
      tube(b, path, tapering(rows, w, w * 0.6), [5, 4, 3][lod], (f) => mix3(palette.leaf, palette.young, f), (f) => limp + H * 0.13 * f * f, 1.3);
      if (lod < 2) shining(m, () => bead(b, path[rows - 1], w * 1.1, palette.bloom, limp + H * 0.13, lod ? 0 : 1));
    }
  },
  curls(m) {
    // Watch springs on stalks.
    const { b, g, palette, rng, lod, H, S } = m;
    const bend = lowBend(H, 0.2);
    for (let k = 0; k < [7, 5, 3][lod]; k++) {
      b.startPart();
      const h = H * (k ? rng.range(0.5, 0.9) : 1);
      const rows = [14, 8, 5][lod];
      const path = arm(round(k * GOLDEN, S * 0.35 * Math.sqrt(k / 7), -0.02 * H), k * GOLDEN, 1.5, h * 1.75, -5.4 - 2 * g[PG.curl], rows);
      tube(b, path, tapering(rows, H * (lod === 2 ? 0.05 : 0.036), H * 0.022), [5, 4, 3][lod], (f) => mix3(palette.deep, palette.young, f), (f) => bend(path[Math.round(f * (rows - 1))][1]), 0.8);
      if (lod < 2) shining(m, () => bead(b, path[rows - 1], H * 0.05, palette.bloom, bend(path[rows - 1][1]), lod ? 0 : 1));
    }
  },
  worms(m) {
    // Soft fingers standing in a wave.
    const { b, palette, rng, lod, H, S } = m;
    const bend = lowBend(H, 0.12);
    for (let k = 0; k < [10, 6, 4][lod]; k++) {
      b.startPart();
      const h = H * (k ? rng.range(0.55, 1) : 1);
      const a = k * GOLDEN;
      const out = S * 0.8 * Math.sqrt(k / 10);
      const rows = [9, 5, 3][lod];
      const path = Array.from({ length: rows }, (_, q) => {
        const f = q / (rows - 1);
        const w = Math.sin(f * 5 + k) * H * 0.07 * f;
        const p = round(a, out, f * h - 0.02 * H);
        return /** @type {V3} */ ([p[0] + Math.cos(a + 1.5) * w, p[1], p[2] + Math.sin(a + 1.5) * w]);
      });
      const r = H * (lod === 2 ? 0.075 : 0.05);
      tube(b, path, tapering(rows, r, r * 0.8), [6, 4, 3][lod], (f) => mix3(palette.bark, Math.round(f * (rows - 1)) % 2 ? palette.leaf : palette.young, 0.3 + 0.7 * f), (f) => bend(f * h), 1.2);
      if (lod < 2) bead(b, path[rows - 1], r * 0.95, palette.bloom, bend(h), lod ? 0 : 1);
    }
  },

  // ---- Plates: flat and stacked, built like masonry.
  parasol(m) {
    // Round plates held level at the ends of a few arms, each in the others' gaps.
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.7, { taper: 0.45 });
    const n = lod === 2 ? 4 : 5 + Math.round(3 * g[PG.branching]);
    const turn = rng.next() * TAU;
    for (let k = 0; k < n; k++) {
      b.startPart();
      const a = turn + k * GOLDEN;
      const f = k / (n - 1);
      const r = S * (0.62 - 0.22 * f) * rng.range(0.9, 1.1);
      const y = H * (0.98 - 0.4 * f);
      const out = k === 0 ? 0 : S * (0.45 + 0.35 * f);
      const c = at(1);
      const p = /** @type {V3} */ ([c[0] + Math.cos(a) * out, y, c[2] + Math.sin(a) * out]);
      const fork = at(k === 0 ? 1 : 0.95 - 0.42 * f);
      const knee = mix3(fork, p, 0.6);
      knee[1] -= H * 0.025;
      tube(b, lod === 2 ? [fork, p] : [fork, knee, p], lod === 2 ? [thick * 0.5, thick * 0.3] : [thick * 0.5, thick * 0.32, thick * 0.26], [6, 4, 3][lod], () => palette.bark, (q) => bend(fork[1] + (y - fork[1]) * q));
      const h = r * 0.11;
      lathe(b, {
        at: [p[0], y - h * 0.5, p[2]],
        axis: [Math.cos(a) * 0.12, 1, Math.sin(a) * 0.12],
        profile: lod === 2 ? [[0.02, 0], [r, h * 0.6], [0.01, h]] : [[r * 0.1, -h * 0.5], [r * 0.6, 0], [r, h * 0.35], [r, h * 0.9], [r * 0.9, h * 1.15], [r * 0.52, h * 0.75], [r * 0.48, h * 0.9], [0.01, h * 0.8]],
        sides: [20, 10, 6][lod],
        colour: (q, s) => (lod === 2 ? (q < 1 ? palette.deep : q === 1 ? palette.young : palette.leaf) : q < 2 ? mix3(palette.deep, palette.bark, s & 1 ? 0.5 : 0.1) : q < 5 ? palette.young : q === 7 ? palette.bloom : palette.leaf),
        bend: bend(y),
        leafy: 0.29,
      });
    }
  },
  pagoda(m) {
    // Dished discs threaded on one stem, smaller and closer towards the top.
    const { b, palette, lod, H, S, rng } = m;
    const { at, bend, thick } = trunk(m, H * 0.96, { taper: 0.55, lean: 0.015 });
    const n = [9, 7, 4][lod];
    const twist = rng.next() * TAU;
    for (let k = 0; k < n; k++) {
      b.startPart();
      const f = 0.2 + 0.78 * Math.pow(k / (n - 1), 0.88);
      const p = at(f);
      const r = Math.max(thick * 1.4, S * 1.2 * (1.02 - 0.82 * f));
      const h = r * 0.3;
      lathe(b, {
        at: [p[0], p[1] - h * 0.5, p[2]],
        profile: lod === 2 ? [[thick * 0.4, 0], [r, h * 0.7], [thick * 0.4, h * 0.45]] : [[thick * 0.5, 0], [r * 0.6, h * 0.22], [r * 0.97, h * 0.85], [r, h], [r * 0.9, h * 0.98], [r * 0.5, h * 0.42], [thick * 0.4, h * 0.36]],
        sides: [18, 10, 5][lod],
        colour: (q) => (lod === 2 ? (q === 1 ? palette.young : q ? palette.leaf : palette.deep) : q < 2 ? palette.deep : q === 3 ? palette.bloom : k & 1 ? palette.leaf : mix3(palette.leaf, palette.young, 0.6)),
        bend: bend(p[1]),
        leafy: 0.29,
        wave: (a) => 1 + 0.05 * Math.cos(6 * (a + twist)),
      });
    }
    const tip = at(1);
    shining(m, () => bead(b, [tip[0], tip[1] + thick * 0.4, tip[2]], thick * 0.7, palette.bloom, bend(H), lod ? 0 : 1));
  },
  discs(m) {
    // Coins on edge, standing one from another.
    const { b, g, palette, rng, lod, H } = m;
    const limp = shrubLimp(g[PG.wood]);
    /** @param {V3} at @param {number} r @param {number} heading @param {number} lean @param {number} depth */
    const coin = (at, r, heading, lean, depth) => {
      const up = /** @type {V3} */ ([Math.cos(heading) * Math.sin(lean), Math.cos(lean), Math.sin(heading) * Math.sin(lean)]);
      const c = /** @type {V3} */ ([at[0] + up[0] * r, at[1] + up[1] * r, at[2] + up[2] * r]);
      const face = unit(cross(up, [Math.cos(heading), 0, Math.sin(heading)]));
      const h = r * 0.17;
      lathe(b, { at: [c[0] - face[0] * h * 0.5, c[1] - face[1] * h * 0.5, c[2] - face[2] * h * 0.5], axis: face, profile: [[0.01, 0], [r * 0.5, -h * 0.12], [r, h * 0.2], [r, h * 0.8], [r * 0.5, h * 1.12], [0.01, h]], sides: [18, 10, 6][lod], colour: (q) => (q === 0 || q === 5 ? palette.bloom : q === 1 || q === 4 ? palette.leaf : palette.young), bend: bendAt(c[1], H, limp * 0.5) });
      if (depth >= (lod === 2 ? 0 : 2)) return;
      for (let k = 0; k < (depth === 0 ? 3 : 2); k++) {
        const tilt = (k - (depth === 0 ? 1 : 0.5)) * 0.95;
        const e = lean + tilt;
        const rim = /** @type {V3} */ ([c[0] + Math.cos(heading) * Math.sin(e) * r * 0.94, c[1] + Math.cos(e) * r * 0.94, c[2] + Math.sin(heading) * Math.sin(e) * r * 0.94]);
        coin(rim, r * rng.range(0.52, 0.66), heading + rng.range(-0.5, 0.5), e, depth + 1);
      }
    };
    coin([0, -0.05 * H, 0], H * 0.27, rng.next() * TAU, 0, 0);
    coin([H * 0.12, -0.05 * H, H * 0.1], H * 0.18, rng.next() * TAU, 0.3, 1);
  },
  artichoke(m) {
    // Thick scales closed over each other, opening at the top.
    const { b, palette, lod, H, stems } = m;
    const r = stems[0]?.radius ?? H * 0.4;
    const n = [34, 20, 6][lod];
    lump(b, [0, H * 0.36, 0], [r * 0.82, H * 0.5, r * 0.82], 0, 0, palette.deep, palette.leaf, 2 - lod, 0);
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const y = H * (0.02 + 0.62 * f);
      const w = r * Math.sqrt(Math.max(0.08, 1 - (f * 0.92) ** 2)) * 0.82;
      const a = k * GOLDEN;
      blade(b, { from: round(a, w, y), heading: a, rise: 0.95 + 0.4 * f, length: H * (0.42 - 0.08 * f), width: r * (lod === 2 ? 1.1 : 0.72) * (1 - 0.35 * f), arch: -0.75, segments: [4, 3, 2][lod], widest: 0.5, base: palette.leaf, tip: k % 2 ? palette.young : mix3(palette.young, palette.bloom, 0.5), bend: 0, limp: 0, late: 0, fold: 0.28, blunt: 0.25 });
    }
    shining(m, () => bead(b, [0, H * 0.9, 0], r * 0.3, palette.bloom, 0, lod ? 0 : 2));
  },
  dish(m) {
    // Round plates laid flat, facing the sky.
    const { b, palette, rng, lod, H, S } = m;
    const n = [9, 6, 4][lod];
    for (let k = 0; k < n; k++) {
      b.startPart();
      const f = k / n;
      const a = k * GOLDEN;
      const r = Math.max(S, H * 0.7) * (0.52 - 0.22 * f) * rng.range(0.9, 1.1);
      const out = Math.max(S, H * 0.7) * (k ? 0.8 - 0.2 * f : 0);
      const p = round(a, out, H * (0.3 + 0.65 * (k ? f : 1)));
      const sway = H * 0.05;
      if (lod < 2) tube(b, [[0, -0.02 * H, 0], [p[0] * 0.6, p[1] * 0.5, p[2] * 0.6], p], [H * 0.03, H * 0.022, H * 0.02], lod ? 3 : 5, () => palette.bark, (q) => sway * q);
      lathe(b, { at: p, axis: [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], profile: lod === 2 ? [[0.02, -r * 0.05], [r, r * 0.12], [r * 0.9, r * 0.13], [0.01, 0]] : [[r * 0.1, -r * 0.08], [r, r * 0.12], [r * 0.95, r * 0.17], [r * 0.4, r * 0.05], [0.01, r * 0.03]], sides: [14, 8, 5][lod], colour: (q) => (q === 0 ? palette.deep : q < 3 && lod < 2 ? palette.young : q === 4 ? palette.bloom : palette.leaf), bend: sway });
    }
  },
  stones(m) {
    // Pairs of fat leaves like split pebbles, a flower's light in the cleft.
    const { b, g, palette, rng, lod, H, S } = m;
    const n = [6, 5, 2][lod];
    for (let k = 0; k < n; k++) {
      const r = H * (k ? rng.range(0.3, 0.45) : 0.52);
      const p = round(k * GOLDEN, k ? Math.max(S, H) * 0.75 * Math.sqrt(k / n) + r * 0.5 : 0, r * 0.6);
      const a = rng.next() * TAU;
      for (const q of [-1, 1]) lump(b, [p[0] + Math.cos(a) * r * 0.5 * q, p[1], p[2] + Math.sin(a) * r * 0.5 * q], [r * 0.5, r * 0.88, r * 0.78], a, q * 0.12, palette.deep, k & 1 ? palette.leaf : palette.young, 2 - lod, 0);
      if (g[PG.bloom] > 0.35 && lod < 2) shining(m, () => bead(b, [p[0], p[1] + r * 0.72, p[2]], r * 0.27, palette.bloom, 0, lod ? 0 : 1));
    }
  },

  // ---- Sails: thin sheets spread to the light, and to the wind.
  sails(m) {
    // A mast with great curved sails, one above another, turned about it.
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.97, { taper: 0.7, lean: 0.03 });
    const n = 4 + Math.round(3 * g[PG.branching]);
    const turn = rng.next() * TAU;
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const r = S * (1.25 - 0.6 * f);
      const p = at(0.34 + 0.6 * f);
      fan(b, { at: p, heading: turn + k * GOLDEN, lean: 0.16, radius: r, from: 0.12, to: 1.75, rays: [10, 6, 3][lod], rings: [6, 3, 2][lod], pleat: lod ? 0 : 0.018, colour: (o, x, ray) => mix3(mix3(palette.deep, palette.leaf, 0.3 + o * 0.7), ray % 2 ? palette.young : palette.bloom, o > 0.8 ? 0.7 : 0.12 + 0.2 * x), bend: bend(p[1]), limp: 0.2, edge: (x) => 0.78 + 0.34 * Math.sin(x * Math.PI) });
      if (lod === 0) {
        // The spar that holds its foot.
        const a = turn + k * GOLDEN;
        b.part = 0;
        tube(b, [p, [p[0] + Math.cos(a) * r * 0.8, p[1] - r * 0.12, p[2] + Math.sin(a) * r * 0.8]], [thick * 0.26, thick * 0.1], 5, () => palette.bark, (q) => bend(p[1]) + q * q * r * 0.12);
      }
    }
    const tip = at(1);
    b.part = 0;
    shining(m, () => bead(b, [tip[0], tip[1], tip[2]], thick * 0.55, palette.bloom, bend(H), lod ? 0 : 1));
  },
  ribbons(m) {
    // A pole hung with long ribbons that stream when the wind gets up and hang still when it drops.
    const { b, g, palette, rng, lod, H, S } = m;
    const { at, bend, thick } = trunk(m, H * 0.97, { taper: 0.6, lean: 0.03 });
    const n = [15, 10, 7][lod];
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const p = at(0.99 - 0.34 * f);
      const a = k * GOLDEN + rng.range(-0.2, 0.2);
      blade(b, { from: [p[0] + Math.cos(a) * thick * 0.3, p[1], p[2] + Math.sin(a) * thick * 0.3], heading: a, rise: 0.75, length: (H * 0.55 + S * 0.4) * rng.range(0.8, 1.15), width: H * (0.062 + 0.03 * g[PG.leafSize]) * [1, 1.4, 1.9][lod], arch: 2.25, segments: [11, 6, 3][lod], widest: 0.5, base: palette.leaf, tip: k % 3 ? palette.young : palette.bloom, bend: bend(p[1]), fold: 0, blunt: 0.5, limp: 0.34, late: 2.6 });
    }
    const tip = at(1);
    b.part = 0;
    shining(m, () => bead(b, tip, thick * 0.75, palette.bloom, bend(H), lod ? 0 : 1));
  },
  fans(m) {
    const { b, palette, rng, lod, H, S } = m;
    const n = [6, 5, 3][lod];
    for (let k = 0; k < n; k++) {
      const f = k ? rng.range(0.5, 0.85) : 1;
      const stalk = H * f * 0.36;
      const a = k * GOLDEN;
      const p = round(a, k ? S * 0.45 : 0, stalk);
      const limp = H * 0.045;
      if (lod < 2) tube(b, [[0, -0.02 * H, 0], [p[0] * 0.7, stalk * 0.5, p[2] * 0.7], p], [H * 0.028, H * 0.022, H * 0.018], lod ? 3 : 5, () => palette.bark, (q) => limp * q * q);
      fan(b, { at: lod < 2 ? p : [p[0], stalk * 0.4, p[2]], heading: a + 1.2, lean: k ? 0.3 : 0.05, radius: H * f * (lod < 2 ? 0.63 : 0.8), from: -1.15, to: 1.15, rays: [16, 9, 4][lod], rings: [4, 2, 1][lod], pleat: lod === 2 ? 0 : 0.03, colour: (o, _x, ray) => (o > 0.9 ? palette.bloom : mix3(palette.deep, ray & 1 ? palette.young : palette.leaf, 0.3 + 0.7 * o)), bend: limp, limp: 0.14 });
    }
  },
  flags(m) {
    // Small stiff sails up a few stalks.
    const { b, palette, rng, lod, H, S } = m;
    for (let k = 0; k < [4, 3, 2][lod]; k++) {
      const h = H * (k ? rng.range(0.6, 0.85) : 1);
      const a = k * GOLDEN;
      const top = round(a, k ? S * 0.6 : 0, h);
      const sway = (/** @type {number} */ q) => H * 0.05 * q * q;
      b.startPart();
      tube(b, [round(a, S * 0.06, -0.03 * H), mix3([0, 0, 0], top, 0.5), top], [H * 0.034, H * 0.024, H * 0.012], [6, 4, 3][lod], (f) => mix3(palette.bark, palette.thorn, f), sway);
      const n = [5, 4, 3][lod];
      for (let q = 0; q < n; q++) {
        const f = 0.3 + (0.62 * q) / (n - 1);
        fan(b, { at: mix3([0, 0, 0], top, f), heading: a + q * 2.1, lean: 0, radius: H * 0.3 * (1.15 - 0.6 * f), from: 0.35, to: 1.6, rays: [5, 3, 2][lod], rings: [3, 2, 1][lod], pleat: 0, colour: (o, x) => mix3(palette.leaf, q & 1 ? palette.bloom : palette.young, 0.2 + 0.7 * o * (1 - 0.5 * x)), bend: sway(f), limp: 0.16 });
      }
    }
  },
  streamers(m) {
    // Tall soft ribbons standing like a bed of kelp.
    const { b, palette, rng, lod, H, S } = m;
    for (let k = 0; k < [13, 8, 5][lod]; k++) {
      blade(b, { from: round(k * GOLDEN, S * 0.7 * Math.sqrt(k / 13), -0.02 * H), heading: k * GOLDEN, rise: 1.5, length: H * rng.range(0.7, 1.2), width: H * 0.085 * [1, 1.5, 2.2][lod], arch: 0.75, segments: [7, 4, 2][lod], widest: 0.55, base: palette.deep, tip: k % 4 === 1 ? palette.bloom : palette.young, bend: 0, fold: 0, blunt: 0.45, limp: 0.42, late: 2 });
    }
  },
  fanlets(m) {
    const { b, palette, rng, lod, H } = m;
    for (let k = 0; k < [7, 5, 3][lod]; k++) {
      fan(b, { at: round(k * GOLDEN, k ? H * 0.3 : 0, -0.02 * H), heading: k * GOLDEN + rng.range(-0.3, 0.3), lean: k ? 0.5 : 0.1, radius: H * (k ? rng.range(0.5, 0.8) : 1), from: -1.3, to: 1.3, rays: [10, 6, 3][lod], rings: [3, 2, 1][lod], pleat: lod ? 0 : 0.04, colour: (o, _x, ray) => (o > 0.9 ? palette.young : mix3(palette.deep, ray & 1 ? palette.leaf : palette.bloom, 0.25 + 0.6 * o)), bend: 0, limp: 0.12 });
    }
  },
});
