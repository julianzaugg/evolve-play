// @ts-check
// What the introduction's people build, made for it alone, in the game's toy-like look: thick round walls, bold roofs
// and small warm windows. From hide on ribs, to white plaster under ribbed domes, to halls of stone and copper
// with brick stacks, to rounded towers of glass; and what they sail and fly. Each is one shape, made once.

import { add } from "./film-flesh.js";
import { shape } from "./film-growth.js";

/** @typedef {import("./film-flesh.js").Flesh} Flesh */
/** @typedef {import("./film-flesh.js").V3} V3 */
/** @typedef {import("./film-flesh.js").Coat} Coat */
/** @typedef {import("./film-light.js").LightUniforms} LightUniforms */
/** @typedef {import("../../core/rng.js").Rng} Rng */
/** Heights, and how wide it is at each. @typedef {[number, number][]} Shape */

const TIMBER = [0.34, 0.26, 0.20];
const STONE = [0.66, 0.62, 0.56];
const CREAM = [0.84, 0.80, 0.71];
const GOLD = [0.78, 0.60, 0.32];
const DARK = [0.14, 0.18, 0.26];
const ROOFS = [[0.24, 0.45, 0.68], [0.24, 0.45, 0.68], [0.76, 0.42, 0.28]];
const WALLS = [[0.78, 0.75, 0.68], [0.76, 0.69, 0.59], [0.80, 0.77, 0.72]];
const BRICK = [0.60, 0.30, 0.24];
const SLATE = [0.17, 0.42, 0.40];
/** Past white: light of its own, by a material's `shine`. */
const LAMP = [3.4, 2.4, 1.15];
const GLASS = [0.20, 0.42, 0.46];
const UP = [0, 1, 0];

/** @param {Flesh} f @param {number} x @param {number} z @param {Shape} at @param {number[]} colour @param {Coat} [coat] */
const turned = (f, x, z, at, colour, coat, sides = 20, steps = 3) => f.tube(at.map(([y]) => [x, y, z]), at.map(([, r]) => r), colour, { sides, steps, side: [1, 0, 0], open: true, coat });
/** Tiles, their rows and how many go round. @param {number[]} c @param {number} rows to a metre @param {number} round @returns {Coat} */
const tiles = (c, rows, round) => ({ kind: "tiles", mark: c.map((v) => v * 0.45), grain: rows, round });

/** A piece laid flat on a round wall: how far round, how high, how wide and tall. @param {Flesh} f @param {number} x @param {number} z @param {number} r @param {number} a @param {number} y @param {number} w @param {number} h @param {number[]} colour */
function plaque(f, x, z, r, a, y, w, h, colour) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (/** @type {number} */ d, /** @type {number} */ v) => [x + c * r + s * d, y + v, z + s * r - c * d];
  f.patch(at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2), colour);
}
/** A round window in a thick rim. @param {Flesh} f @param {number} x @param {number} z @param {number} r @param {number} a @param {number} y @param {number} w @param {number} h @param {boolean} lit @param {number[]} [rim] */
function pane(f, x, z, r, a, y, w, h, lit, rim = GOLD) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (/** @type {number} */ out) => [x + c * (r + out), y, z + s * (r + out)];
  const o = { sides: 12, side: UP, wide: h / w };
  f.tube([at(-0.25), at(0.16)], [w * 0.74, w * 0.70], rim, o);
  f.tube([at(0.0), at(0.24)], [w * 0.50, w * 0.48], lit ? LAMP : DARK, o);
}
/** A door with a round head, and a lintel. @param {Flesh} f @param {number} x @param {number} z @param {number} r @param {number} a @param {number} w @param {number} h @param {number[]} colour */
function door(f, x, z, r, a, w, h, colour) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (/** @type {number} */ out, /** @type {number} */ y) => [x + c * (r + out), y, z + s * (r + out)];
  const flat = { sides: 10, steps: 2, side: [s, 0, -c] };
  f.tube([at(-0.05, 0.1), at(-0.02, h * 0.95)], [0.24, 0.24], STONE, { ...flat, wide: (w * 0.72) / 0.24 });
  f.tube([at(0.12, 0.1), at(0.12, h * 0.85)], [0.18, 0.18], colour, { ...flat, wide: (w * 0.5) / 0.18 });
  f.ball(at(0.34, h * 0.45), 0.1, GOLD, 6);
}
/** A ribbed dome on a low drum, with a spike. @param {Flesh} f @param {number} x @param {number} z @param {number} y @param {number} r @param {number[]} colour @param {number} [high] */
function dome(f, x, z, y, r, colour, high = 1) {
  turned(f, x, z, [[y - 0.05 * r, r * 1.10], [y + 0.10 * r, r * 1.10]], CREAM, undefined, 26, 1);
  turned(f, x, z, [[y + 0.05 * r, r * 1.0], [y + 0.35 * r * high, r * 0.99], [y + 0.68 * r * high, r * 0.78], [y + 0.92 * r * high, r * 0.42], [y + 1.02 * r * high, 0.02]], colour, { kind: "planks", mark: colour.map((v) => v * 0.55), grain: 0.2, round: 22 }, 26, 4);
  f.tube([[x, y + 0.98 * r * high, z], [x, y + 1.10 * r * high, z], [x, y + 1.42 * r * high, z]], [r * 0.10, r * 0.05, 0.03], GOLD, { sides: 7, steps: 2 });
}

/** @type {Record<string, (light: LightUniforms, rng: Rng) => import("three").BufferGeometry>} */
export const HOMES = {
  /** Hide and thatch on ribs that cross above it. */
  hut: (light, rng) => shape(light, (f) => {
    const [r, h] = [rng.range(3.3, 4.1), rng.range(4.4, 5.6)];
    const hide = [[0.52, 0.40, 0.29], [0.46, 0.34, 0.26], [0.56, 0.45, 0.32]][rng.int(0, 2)];
    turned(f, 0, 0, [[-0.3, r], [h * 0.32, r * 0.95], [h * 0.45, r * 0.88]], hide, { kind: "planks", mark: hide.map((v) => v * 0.6), grain: 0.8, round: 14 });
    turned(f, 0, 0, [[h * 0.38, r * 1.16], [h * 0.44, r * 1.12], [h * 0.72, r * 0.70], [h, r * 0.18]], [0.54, 0.45, 0.30], { kind: "thatch", mark: [0.34, 0.26, 0.17], grain: 1.1, round: 26 });
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * 6.283;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      f.tube([[c * r * 0.42, h * 0.86, s * r * 0.42], [-c * r * 0.26, h * 1.34, -s * r * 0.26]], [0.16, 0.08], TIMBER, { sides: 6 });
    }
    door(f, 0, 0, r * 0.94, 1.1, 2.1, 2.5, [0.16, 0.11, 0.09]);
    // Two tusks at the door, and a painted band.
    for (const d of [-0.42, 0.42]) f.tube([[Math.cos(1.1 + d) * r * 1.12, -0.1, Math.sin(1.1 + d) * r * 1.12], [Math.cos(1.1 + d) * r * 1.3, 1.7, Math.sin(1.1 + d) * r * 1.3], [Math.cos(1.1 + d * 0.5) * r * 1.22, 3.1, Math.sin(1.1 + d * 0.5) * r * 1.22]], [0.24, 0.19, 0.04], [0.68, 0.62, 0.52], { sides: 7, steps: 3 });
    for (let k = 0; k < 14; k++) plaque(f, 0, 0, r * 0.975 + 0.05, (k / 14) * 6.283 + 0.2, h * 0.2, 0.55, 0.55, k % 2 ? [0.42, 0.24, 0.18] : [0.58, 0.50, 0.38]);
  }),
  /** Thick white walls, rounded at every corner, under a ribbed dome or a flat roof with a rim; and a smaller one grown on to it. */
  cottage: (light, rng) => shape(light, (f) => {
    const wall = WALLS[rng.int(0, 2)];
    const parts = [[0, 0, rng.range(3.5, 4.4), rng.range(4.2, 9.5)], [rng.range(4.6, 5.6) * (rng.chance(0.5) ? 1 : -1), rng.range(-1, 1.5), rng.range(2.5, 3.1), rng.range(2.8, 4.4)]];
    parts.forEach(([x, z, r, h], n) => {
      turned(f, x, z, [[-0.6, r * 1.10], [h * 0.25, r * 1.03], [h * 0.8, r * 0.95], [h, r * 0.93]], wall);
      const levels = Math.max(1, Math.floor(h / 3));
      for (let level = 0; level < levels; level++) for (let k = 0; k < 7; k++) if (rng.chance(0.6) && (level || k !== 1)) pane(f, x, z, r * (1.02 - 0.07 * (level / levels)) - 0.05, (k / 7) * 6.283 + 0.2, 1.7 + level * 2.9, 0.62, 1.0, rng.chance(0.3), STONE);
      if (rng.chance(n ? 0.45 : 0.62)) dome(f, x, z, h, r * 0.93, ROOFS[rng.int(0, 2)]);
      else {
        // Flat, with a rim, and beams that stick out under it.
        turned(f, x, z, [[h - 0.2, r * 0.94], [h + 0.7, r * 0.99], [h + 0.75, r * 0.86], [h + 0.15, r * 0.84], [h + 0.15, 0.02]], wall, undefined, 24, 1);
        for (let k = 0; k < 9; k++) f.tube([[x + Math.cos(k * 0.7) * r * 0.9, h - 0.55, z + Math.sin(k * 0.7) * r * 0.9], [x + Math.cos(k * 0.7) * r * 1.13, h - 0.55, z + Math.sin(k * 0.7) * r * 1.13]], [0.13, 0.13], TIMBER, { sides: 5 });
      }
    });
    door(f, 0, 0, parts[0][2] * 1.05, 1.18, 1.3, 2.1, [0.22, 0.38, 0.52]);
  }),
  /** A round tower to look out from. */
  watch: (light, rng) => shape(light, (f) => {
    const [h, r, top] = [rng.range(15, 22), 2.9, ROOFS[rng.int(0, 1)]];
    turned(f, 0, 0, [[-0.6, r * 1.25], [h * 0.3, r], [h * 0.78, r * 0.86]], WALLS[2]);
    turned(f, 0, 0, [[h * 0.70, r * 0.86], [h * 0.78, r * 1.34], [h, r * 1.34]], WALLS[0]);
    turned(f, 0, 0, [[h * 0.775, r * 1.42], [h * 0.80, r * 1.42]], TIMBER, undefined, 20, 1);
    for (let k = 0; k < 8; k++) pane(f, 0, 0, r * 1.34, (k / 8) * 6.283, h * 0.90, 0.6, 1.1, k % 2 === 0, STONE);
    for (let k = 0; k < 5; k++) pane(f, 0, 0, r * 0.98, k * 1.9, h * (0.2 + 0.1 * k), 0.45, 1.0, rng.chance(0.4), STONE);
    dome(f, 0, 0, h, r * 1.2, top, 1.25);
    // A long flag.
    f.tube([[0, h + r * 2.4, 0], [0, h + r * 3.6, 0]], [0.09, 0.05], TIMBER, { sides: 5 });
    f.tube([[0.1, h + r * 3.35, 0], [1.6, h + r * 3.45, 0.3], [3.4, h + r * 3.2, 0]], [0.62, 0.48, 0.10], [0.98, 0.76, 0.28], { sides: 7, steps: 3, wide: 0.12, side: [0, 0, 1] });
  }),
  /** A great hall under a dome. */
  dome: (light, rng) => shape(light, (f) => {
    const r = rng.range(6.4, 7.6);
    const h = r * 0.85;
    turned(f, 0, 0, [[-0.8, r * 1.32], [0.5, r * 1.32], [0.9, r * 1.26]], STONE, undefined, 26, 1);
    turned(f, 0, 0, [[0.7, r], [h, r]], CREAM, undefined, 26);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 6.283 + 0.13;
      const at = (/** @type {number} */ y) => [Math.cos(a) * r * 1.18, y, Math.sin(a) * r * 1.18];
      f.tube([at(0.8), at(h * 0.5), at(h)], [0.46, 0.38, 0.44], CREAM, { sides: 9, steps: 2 });
      if (k % 2) pane(f, 0, 0, r, a + 0.26, h * 0.55, 1.1, 2.5, k % 4 === 1, GOLD);
    }
    turned(f, 0, 0, [[h, r * 1.28], [h * 1.13, r * 1.30], [h * 1.17, r * 0.98]], GOLD, undefined, 26, 1);
    const top = ROOFS[1];
    turned(f, 0, 0, [[h * 1.15, r * 0.96], [h * 1.5, r * 0.99], [h * 1.95, r * 0.78], [h * 2.25, r * 0.42], [h * 2.4, r * 0.1]], top, tiles(top, 1.8, 60), 26, 4);
    f.tube([[0, h * 2.36, 0], [0, h * 2.6, 0], [0, h * 2.95, 0]], [r * 0.12, r * 0.09, 0.06], GOLD, { sides: 9, steps: 3 });
    door(f, 0, 0, r * 1.0, 1.44, 2.6, 4.2, [0.24, 0.18, 0.16]);
  }),
  /** A mill, without its sails: those turn (see `sails`). */
  mill: (light) => shape(light, (f) => {
    turned(f, 0, 0, [[-0.6, 4.6], [1, 4.4]], STONE, { kind: "bricks", mark: STONE.map((v) => v * 0.6), grain: 1.4, round: 18 });
    turned(f, 0, 0, [[0.8, 4.1], [3.5, 4.5], [8, 3.5], [13, 2.6]], WALLS[1]);
    for (let k = 0; k < 9; k++) pane(f, 0, 0, [4.35, 3.75, 2.95][k % 3], 0.5 + k * 1.37, 3 + (k % 3) * 3.8, 0.9, 1.2, k % 2 === 0);
    dome(f, 0, 0, 13, 2.75, ROOFS[0]);
    f.tube([[0, 12.6, 0], [0, 12.6, 4.2]], [0.5, 0.4], TIMBER, { sides: 8 });
  }),
  /** A hall of brick under a round roof of slates, with its stacks. */
  works: (light, rng) => shape(light, (f) => {
    const long = rng.range(8, 11);
    const slates = /** @type {Coat} */ ({ kind: "tiles", mark: SLATE.map((v) => v * 0.45), grain: 0.9, round: 34 });
    for (const z of [-3.6, 3.6]) {
      f.tube([[-long, 1.2, z], [long, 1.2, z]], [4.3, 4.3], SLATE, { sides: 24, side: [0, 1, 0], open: true, coat: slates });
      // Its ends, of brick, with one great window each.
      for (const d of [-1, 1]) {
        f.tube([[d * long, 1.2, z], [d * (long + 0.1), 1.2, z]], [4.55, 4.55], CREAM, { sides: 24, side: [0, 1, 0], open: true });
        f.tube([[d * long, 1.2, z], [d * (long + 0.12), 1.2, z]], [4.2, 0.01], BRICK, { sides: 24, side: [0, 1, 0], open: true });
        plaque(f, d * long - d * 4, z, 4.3, d > 0 ? 0 : Math.PI, 2.4, 3.4, 3.6, CREAM);
        plaque(f, d * long - d * 4, z, 4.4, d > 0 ? 0 : Math.PI, 2.4, 2.9, 3.1, LAMP);
        for (const b of [-0.6, 0.6]) plaque(f, d * long - d * 4, z + b, 4.45, d > 0 ? 0 : Math.PI, 2.4, 0.16, 3.1, TIMBER);
      }
      for (let k = -3; k <= 3; k++) {
        const x = (k / 3.6) * long;
        f.patch([x - 0.8, 3.1, z + 3.95], [x + 0.8, 3.1, z + 3.95], [x + 0.8, 4.5, z + 3.0], [x - 0.8, 4.5, z + 3.0], k % 2 ? LAMP : GLASS);
      }
    }
    for (const [x, h, r] of [[-long * 0.55, rng.range(22, 30), 1.9], [long * 0.35, rng.range(27, 38), 2.1]]) {
      turned(f, x, -8.6, [[-0.5, r * 1.35], [h * 0.15, r * 1.1], [h * 0.6, r * 0.9], [h * 0.93, r * 0.8]], BRICK, { kind: "bricks", mark: [0.90, 0.72, 0.58], grain: 1.7, round: 28 }, 16);
      for (const t of [0.5, 0.74]) turned(f, x, -8.6, [[h * t, r * 1.0], [h * (t + 0.035), r * 1.0]], CREAM, undefined, 16, 1);
      turned(f, x, -8.6, [[h * 0.92, r * 0.82], [h * 0.96, r * 1.15], [h, r * 1.10], [h * 0.98, r * 0.8]], [0.52, 0.36, 0.28], undefined, 16, 2);
    }
    // A fat tank with a painted band.
    const x = long + 7;
    turned(f, x, -2, [[-0.5, 4.2], [4.6, 4.2], [6.6, 3.4], [7.6, 1.4], [7.8, 0.05]], [0.64, 0.61, 0.55], { kind: "plates", mark: [0.5, 0.48, 0.46], grain: 0.5, round: 9 }, 22);
    turned(f, x, -2, [[2.2, 4.3], [3.5, 4.3]], [0.52, 0.36, 0.28], undefined, 22, 1);
    f.tube([[long - 1, 5, -2], [long + 2, 6.8, -2], [x - 1, 7.2, -2]], [0.42, 0.42, 0.42], [0.52, 0.36, 0.28], { sides: 8, steps: 4 });
  }),
  /** A block of dwellings, six or seven floors of brick, rounded at its ends, under a copper roof with chimneys. */
  block: (light, rng) => shape(light, (f) => {
    const floors = rng.int(5, 8);
    const [h, r, wide] = [floors * 3.5 + 2, rng.range(6, 7.4), rng.range(1.7, 2.5)];
    const oval = (/** @type {Shape} */ at, /** @type {number[]} */ colour, /** @type {Coat | undefined} */ coat, steps = 1) => f.tube(at.map(([y]) => [0, y, 0]), at.map(([, v]) => v), colour, { sides: 28, steps, side: [1, 0, 0], wide, open: true, coat });
    const wall = [[0.47, 0.25, 0.21], [0.52, 0.31, 0.24], [0.42, 0.29, 0.26]][rng.int(0, 2)];
    oval([[-1, r * 1.03], [3.2, r * 1.03], [3.4, r]], STONE, undefined);
    oval([[3.2, r], [h, r]], wall, { kind: "bricks", mark: wall.map((v) => v * 0.7), grain: 3, round: 150 });
    for (let k = 1; k < floors; k += 2) oval([[k * 3.5 + 0.3, r + 0.14], [k * 3.5 + 0.65, r + 0.14]], STONE, undefined);
    oval([[h - 0.2, r * 1.06], [h + 0.5, r * 1.07], [h + 2.6, r * 0.9], [h + 4, r * 0.55], [h + 4.3, 0.02]], SLATE, { kind: "planks", mark: SLATE.map((v) => v * 0.6), grain: 0.3, round: 40 }, 3);
    // Windows, many and small: along both long sides and round the end that is seen.
    for (let k = 0; k < floors; k++) for (let j = 0; j < 40; j++) {
      const a = (j / 40) * Math.PI * 2 + 0.08;
      const [x, z] = [Math.cos(a) * r * wide, Math.sin(a) * r];
      const n = [Math.cos(a) / wide, Math.sin(a)];
      const l = Math.hypot(n[0], n[1]);
      const [nx, nz] = [n[0] / l, n[1] / l];
      const y = k * 3.5 + 2.6;
      const at = (/** @type {number} */ d, /** @type {number} */ v) => [x + nx * 0.16 - nz * d, y + v, z + nz * 0.16 + nx * d];
      f.patch(at(-0.62, -0.98), at(0.62, -0.98), at(0.62, 0.98), at(-0.62, 0.98), STONE);
      const glass = (/** @type {number} */ d, /** @type {number} */ v) => add(at(d, v), [nx, 0, nz], 0.07);
      f.patch(glass(-0.46, -0.82), glass(0.46, -0.82), glass(0.46, 0.82), glass(-0.46, 0.82), rng.chance(0.34) ? LAMP : DARK);
    }
    for (let k = 0; k < 4; k++) {
      const x = (k / 3 - 0.5) * r * wide * 1.3;
      f.tube([[x, h + 2, r * 0.3], [x, h + 7.4, r * 0.3]], [0.8, 0.72], BRICK, { sides: 7, coat: { kind: "bricks", mark: CREAM, grain: 1.6, round: 12 } });
    }
  }),
  /** Where they melt ore: two fat furnaces bound with iron, their pipes, and a mouth of fire. */
  furnace: (light, rng) => shape(light, (f) => {
    const iron = [0.27, 0.25, 0.27];
    for (const [x, big] of [[-9, 1], [10, rng.range(0.75, 0.95)]]) {
      const h = 38 * big;
      turned(f, x, 0, [[-1, 7.4 * big], [h * 0.12, 7.4 * big], [h * 0.34, 8.4 * big], [h * 0.7, 5.2 * big], [h * 0.84, 4 * big], [h, 4.6 * big]], iron, { kind: "plates", mark: [0.13, 0.12, 0.13], grain: 0.5, round: 20 }, 22, 4);
      for (const t of [0.1, 0.24, 0.42, 0.6, 0.78]) turned(f, x, 0, [[h * t, (t < 0.34 ? 7.6 + t * 3 : 10.6 - t * 7.4) * big], [h * t + 0.8, (t < 0.34 ? 7.6 + t * 3 : 10.6 - t * 7.4) * big]], [0.46, 0.30, 0.22], undefined, 22, 1);
      turned(f, x, 0, [[h - 0.4, 3.9 * big], [h - 0.3, 0.02]], [3.4, 1.5, 0.45], undefined, 16, 1);
      for (let k = 0; k < 3; k++) plaque(f, x, 0, 7.6 * big, 0.6 + k * 0.9, 2.6, 2, 2.4, [3.4, 1.7, 0.5]);
      // A pipe up over the top, and down to the next.
      f.tube([[x + 3 * big, h * 0.8, 0], [x + 5.4 * big, h * 0.98, -3], [x + 8.6 * big, h * 0.86, -5], [x + 10 * big, h * 0.3, -6], [x + 10 * big, 0, -6]], [0.7, 0.75, 0.75, 0.8, 0.8], iron, { sides: 9, steps: 4 });
    }
    const h = rng.range(48, 60);
    turned(f, 0, -11, [[-1, 3.4], [h * 0.5, 2.5], [h * 0.95, 2.1], [h, 2.6]], BRICK, { kind: "bricks", mark: CREAM.map((v) => v * 0.8), grain: 1.2, round: 26 }, 16);
  }),
  /** A holder of gas: a great drum that rides up and down in a ring of iron columns. */
  gas: (light, rng) => shape(light, (f) => {
    const [r, h] = [13, 26];
    const full = rng.range(0.45, 0.9) * h;
    turned(f, 0, 0, [[-1, r], [full, r], [full + 2, r * 0.7], [full + 2.8, 0.02]], [0.42, 0.44, 0.44], { kind: "plates", mark: [0.24, 0.25, 0.26], grain: 0.4, round: 26 }, 30, 2);
    for (let k = 0; k < 14; k++) {
      const at = (/** @type {number} */ y, i = k) => [Math.cos((i / 14) * 6.2832) * (r + 1.1), y, Math.sin((i / 14) * 6.2832) * (r + 1.1)];
      f.tube([at(-1), at(h)], [0.36, 0.3], [0.46, 0.30, 0.22], { sides: 5 });
      for (const y of [h * 0.5, h]) f.tube([at(y), at(y, k + 1)], [0.24, 0.24], [0.46, 0.30, 0.22], { sides: 4 });
    }
  }),
  /** One arch of a railway, sixteen metres along x. */
  arch: (light) => shape(light, (f) => {
    const brick = /** @type {Coat} */ ({ kind: "bricks", mark: CREAM.map((v) => v * 0.7), grain: 1.2, round: 14 });
    for (const x of [-8, 8]) f.tube([[x, -8, 0], [x, 9, 0]], [1.9, 1.5], BRICK, { sides: 12, side: [0, 0, 1], wide: 1.7, coat: brick });
    f.tube([[-8, 6, 0], [-5.6, 9.6, 0], [0, 11.6, 0], [5.6, 9.6, 0], [8, 6, 0]], [1.3, 1.3, 1.2, 1.3, 1.3], BRICK, { sides: 10, steps: 4, side: [0, 0, 1], wide: 2.6, coat: brick });
    f.tube([[-8, 13, 0], [8, 13, 0]], [0.9, 0.9], STONE, { sides: 8, side: [0, 0, 1], wide: 3.8, open: true });
    for (const z of [-3.3, 3.3]) f.tube([[-8, 14.2, z], [8, 14.2, z]], [0.5, 0.5], STONE, { sides: 6, open: true });
  }),
  /** Fat rounded towers of cream and glass with bright caps, joined high up. */
  tower: (light, rng) => shape(light, (f) => {
    const n = rng.int(1, 3);
    const cap = [[0.84, 0.82, 0.77], [0.17, 0.42, 0.44], [0.76, 0.45, 0.30]][rng.int(0, 2)];
    /** @type {number[][]} */ const stood = [];
    for (let k = 0; k < n; k++) {
      const [x, z] = k ? [(k % 2 ? 1 : -1) * rng.range(15, 18), rng.range(-4, 4)] : [0, 0];
      const h = rng.range(44, 78) * (k ? rng.range(0.45, 0.72) : 1);
      const r = rng.range(6.2, 8.2) * (k ? 0.82 : 1);
      stood.push([x, z, h, r]);
      const wide = (/** @type {number} */ t) => r * (0.94 + 0.16 * Math.sin(t * Math.PI) - 0.12 * t);
      const glass = rng.chance(0.6);
      turned(f, x, z, [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => /** @type {[number, number]} */ ([t * h - (t ? 0 : 2), wide(t)])), glass ? GLASS : CREAM, { kind: "plates", mark: glass ? [0.90, 0.92, 0.88] : [0.62, 0.56, 0.50], grain: 0.49, round: 20 }, 24, 4);
      turned(f, x, z, [[-2, r * 1.2], [3.2, r * 1.2], [4.2, r * 1.02]], [0.64, 0.61, 0.56], undefined, 24, 1);
      for (let y = 5; y < h * 0.95; y += 2.05) for (let j = 0; j < 20; j++) {
        // Only what faces the shore: the rest is never seen.
        const a = ((j + 0.5) / 20) * 3.9 - 0.4;
        if (rng.chance(0.86)) plaque(f, x, z, wide(y / h) + 0.12, a, y, 0.95, 0.85, rng.chance(0.13) ? LAMP.map((v) => v * 0.8) : DARK);
      }
      for (const t of [0.34, 0.67]) turned(f, x, z, [[h * t - 0.6, wide(t) + 0.1], [h * t - 0.1, wide(t) + 1.1], [h * t + 0.5, wide(t) + 1.15], [h * t + 0.6, wide(t) + 0.1]], cap, undefined, 24, 1);
      // A cap, a lamp on it, and a mast.
      const top = wide(1);
      turned(f, x, z, [[h - 0.3, top * 1.16], [h + 0.8, top * 1.18], [h + top * 0.62, top * 0.86], [h + top * 0.98, top * 0.42], [h + top * 1.08, 0.3]], cap, { kind: "plates", mark: cap.map((v) => v * 0.6), grain: 0.4, round: 12 }, 24, 4);
      f.tube([[x, h + top, z], [x, h + top + rng.range(8, 14), z]], [0.42, 0.12], [0.64, 0.61, 0.56], { sides: 6 });
      if (!k || rng.chance(0.4)) {
        // A round room out to one side, all window.
        const a = rng.range(0.2, 2.9);
        const y = h * rng.range(0.70, 0.82);
        const at = [x + Math.cos(a) * (wide(0.76) + 2.2), y, z + Math.sin(a) * (wide(0.76) + 2.2)];
        f.ball(at, 3.5, GLASS, 16, { kind: "plates", mark: CREAM, grain: 0.6, round: 10 });
        f.tube([add(at, [0, -0.5, 0]), add(at, [0, 0.5, 0])], [3.62, 3.62], cap, { sides: 18, open: true, side: [1, 0, 0] });
      }
    }
    for (let k = 1; k < stood.length; k++) {
      const y = Math.min(stood[0][2], stood[k][2]) * 0.62;
      f.tube([[stood[0][0], y, stood[0][1]], [(stood[0][0] + stood[k][0]) / 2, y + 0.9, stood[k][1] / 2], [stood[k][0], y, stood[k][1]]], [1.5, 1.4, 1.5], CREAM, { sides: 12, steps: 4, coat: { kind: "bands", mark: GLASS, grain: 0.5 } });
    }
  }),
};

/** A mill's sails, turning: five great leaves on ribs. @param {Flesh} f @param {V3} hub @param {number} way which way the mill looks @param {number} size @param {number} turn */
export function sails(f, hub, way, size, turn) {
  const right = [Math.cos(way), 0, -Math.sin(way)];
  f.ball(hub, 0.95 * size, GOLD, 10);
  for (let k = 0; k < 5; k++) {
    const a = turn + (k * Math.PI * 2) / 5;
    const out = add([0, Math.sin(a), 0], right, Math.cos(a));
    const over = add([0, Math.cos(a), 0], right, -Math.sin(a));
    const at = (/** @type {number} */ r, /** @type {number} */ d) => add(add(hub, out, r * size), over, d * size);
    f.tube([at(0, 0), at(5, 0.5), at(9.4, 1.7)], [0.26, 0.20, 0.10].map((v) => v * size), TIMBER, { sides: 6, steps: 3 });
    f.tube([at(1.6, 0.2), at(4, 0.8), at(7, 1.3), at(9.6, 1.9)], [0.4, 1.7, 1.75, 0.25].map((v) => v * size), k % 2 ? CREAM : [0.56, 0.38, 0.28], { sides: 10, steps: 3, wide: 0.07, side: [Math.sin(way), 0, Math.cos(way)], coat: { kind: "bands", mark: k % 2 ? [0.56, 0.38, 0.28] : CREAM, grain: 0.42 / size } });
  }
}

/** A train on its way: an engine and what it draws, half as large again as it would be, to be seen from the shore. @param {Flesh} f @param {(gone: number) => { at: V3 }} line where the rails are @param {number} gone */
export function train(f, line, gone) {
  for (let k = 0; k < 8; k++) {
    const [a, b] = [line(gone - k * 19.5).at, line(gone - k * 19.5 - 17.4).at];
    const up = (/** @type {number} */ t, /** @type {number} */ h) => [a[0] + (b[0] - a[0]) * t, a[1] + h, a[2] + (b[2] - a[2]) * t];
    if (!k) {
      f.tube([up(0, 3.4), up(0.72, 3.4)], [2, 2], [0.18, 0.30, 0.32], { sides: 12 });
      f.tube([up(0.84, 3.9), up(0.99, 3.9)], [2.6, 2.6], [0.18, 0.30, 0.32], { sides: 8 });
      f.tube([up(0.14, 5), up(0.14, 8.2)], [0.7, 1.1], DARK, { sides: 9 });
      f.tube([up(0.46, 5), up(0.46, 6.4)], [0.8, 0.6], GOLD, { sides: 9 });
      f.ball(up(-0.03, 3.8), 0.8, LAMP, 8);
      continue;
    }
    f.tube([up(0, 3.6), up(1, 3.6)], [2.5, 2.5], k % 2 ? [0.50, 0.24, 0.19] : [0.60, 0.52, 0.40], { sides: 10 });
    for (let j = 0; j < 7; j++) f.ball(up(0.1 + j * 0.133, 4.3), 2.42, LAMP, 6);
  }
}

/** Their boats, metres, with the bow along +x: a fat painted hull under a striped sail, and later one with a stack and a wheel. @param {LightUniforms} light @param {boolean} steams */
export const boat = (light, steams) => shape(light, (f) => {
  const hull = steams ? [0.24, 0.24, 0.27] : [0.42, 0.30, 0.23];
  f.tube([[-9.4, 2.4, 0], [-7.6, 1.3, 0], [-2.5, 0.7, 0], [3, 0.8, 0], [7.6, 1.9, 0], [9.8, 4.4, 0]], [0.7, 1.9, 2.4, 2.3, 1.4, 0.35], hull, { sides: 16, steps: 4, side: [0, 0, 1], wide: 1.25, coat: { kind: "planks", mark: hull.map((v) => v * 0.55), grain: 0.8, round: 18 } });
  f.tube([[-9.2, 3.2, 0], [-2.5, 2.7, 0], [3, 2.8, 0], [8.6, 4.2, 0]], [0.9, 2.1, 2.0, 0.6], TIMBER, { sides: 12, steps: 4, side: [0, 0, 1], wide: 1.3 });
  if (steams) {
    f.tube([[-5, 4.6, 0], [3.8, 4.6, 0]], [1.7, 1.5], CREAM, { sides: 12, wide: 1.15, side: [0, 0, 1] });
    f.tube([[-0.6, 6, 0], [-0.9, 11, 0]], [1.15, 0.95], [0.52, 0.36, 0.28], { sides: 12, coat: { kind: "bands", mark: CREAM, grain: 0.42 } });
    f.tube([[-0.9, 11, 0], [-0.92, 11.9, 0]], [1.3, 1.25], DARK, { sides: 12 });
    for (const z of [-3.1, 3.1]) {
      f.tube([[-1.4, 2.4, z - 0.7], [-1.4, 2.4, z + 0.7]], [2.3, 2.3], [0.44, 0.29, 0.23], { sides: 18, side: [1, 0, 0], open: true });
      f.tube([[-1.4, 2.4, z + Math.sign(z) * 0.7], [-1.4, 2.4, z + Math.sign(z) * 0.95]], [2.3, 1.7], [0.52, 0.37, 0.28], { sides: 18, side: [1, 0, 0] });
    }
    for (const x of [-4.4, -2.9, 1.6, 3.1]) f.patch([x - 0.45, 4.4, 1.95], [x + 0.45, 4.4, 1.95], [x + 0.45, 5.3, 1.85], [x - 0.45, 5.3, 1.85], LAMP);
  } else {
    f.tube([[-0.6, 2, 0], [-0.6, 15.5, 0]], [0.34, 0.18], TIMBER, { sides: 7 });
    f.ball([-0.6, 15.9, 0], 0.42, GOLD, 8);
    // The sail, filled by the wind.
    f.tube([[0, 4.2, 0.4], [1.0, 7, 0.9], [1.3, 10.4, 0.9], [0.1, 14.2, 0.3]], [2.6, 3.7, 3.4, 1.4], CREAM, { sides: 16, steps: 4, side: [0.45, 0, 0.9], wide: 0.16, coat: { kind: "bands", mark: [0.50, 0.30, 0.25], grain: 0.42 } });
  }
});

/** What they fly, metres, its nose along +x: a fat striped bag of gas, a cabin, fins and a fan. @param {LightUniforms} light */
export const flyer = (light) => shape(light, (f) => {
  f.tube([[-15, 0, 0], [-9, 0.2, 0], [0, 0.3, 0], [8, 0.1, 0], [14, -0.2, 0]], [1.2, 4.6, 6, 5, 1.6], [0.70, 0.62, 0.52], { sides: 24, steps: 5, coat: { kind: "bands", mark: [0.52, 0.32, 0.25], grain: 0.17 } });
  f.tube([[-4.4, -6.7, 0], [4.6, -6.7, 0]], [1.7, 1.5], [0.30, 0.34, 0.37], { sides: 12, wide: 1.1, side: [0, 0, 1] });
  for (const x of [-3.6, -1.6, 0.4, 2.4, 4.2]) for (const z of [-1, 1]) f.patch([x - 0.6, -6.9, z * 1.86], [x + 0.6, -6.9, z * 1.86], [x + 0.6, -5.8, z * 1.72], [x - 0.6, -5.8, z * 1.72], LAMP);
  for (const x of [-3.4, 3.4]) for (const z of [-1, 1]) f.tube([[x, -5.4, z], [x * 1.3, -3.4, z * 3]], [0.16, 0.16], TIMBER, { sides: 5 });
  for (const [y, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.tube([[-9.4, y * 4, z * 4], [-13, y * 7, z * 7], [-16.4, y * 6.6, z * 6.6]], [1.8, 2.5, 1.1], [0.52, 0.32, 0.25], { sides: 9, steps: 3, wide: 0.16, side: [0, z, y] });
  f.tube([[-4.4, -6.7, 0], [-6.4, -6.7, 0]], [0.6, 0.3], DARK, { sides: 8 });
  for (let k = 0; k < 3; k++) f.tube([[-6.3, -6.7, 0], [-6.5, -6.7 + 1.9 * Math.cos(k * 2.09), 1.9 * Math.sin(k * 2.09)]], [0.2, 0.42], GOLD, { sides: 6, wide: 0.4, side: [1, 0, 0] });
});
