// @ts-check
// Ears, drawn by code: each a cupped shell on a round root, and one a fan of skin on spines. They stand with x out of the
// skin and z ahead, open to the front and turned a little outwards; `flick` lays them back, or shuts the fan.

import { add, bump, cross, dial, lerp, smooth, sub, surface, sweep, through, unit, web } from "./clay.js";
import { chain } from "./clay-chain.js";
import { graph } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * @typedef {object} Shell
 * @property {(t: number) => V3} spine the middle of its back, root to tip
 * @property {(v: number) => number} wide half its width along the way
 * @property {(v: number) => number} cup how deep it is folded, of its half width
 * @property {number} thick
 * @property {V3} [face] the way it opens
 * @property {(v: number, u: number) => number} [ruffle] pushes its edge about
 */

/**
 * A cupped shell: its back of skin, its hollow soft and pale, its edge a thick roll. @param {Clay} m @param {Shell} o
 * @param {(v: number) => [number, number]} bend its bone and share, along the way
 */
function shell(m, { spine, wide, cup, thick, face = [0, 0.32, 1], ruffle = () => 0 }, bend) {
  const s = surface(m.n(30, 14), m.n(34, 16), (v, t) => {
    const e = 0.01;
    const d = unit(sub(spine(Math.min(1, v + e)), spine(Math.max(0, v - e))));
    const n = unit(add(face, d, -(face[0] * d[0] + face[1] * d[1] + face[2] * d[2])));
    const side = cross(d, n);
    // Once round: across the back one way, and back across the hollow.
    const back = t < 0.5;
    const u = back ? -Math.cos(t * 2 * Math.PI) : -Math.cos((1 - t) * 2 * Math.PI);
    const end = Math.sqrt(Math.max(0, 1 - smooth(0.93, 1, v) ** 2.5));
    const w = wide(v) * end;
    const roll = thick * end * (1 + 1.1 * bump(Math.abs(u), 0.9, 0.16)) * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 5)) * lerp(1.9, 1, smooth(0, 0.2, v));
    const hollow = cup(v) * w * (1 - Math.abs(u) ** 1.7);
    // A soft fold down the hollow near the root.
    const fold = back ? 0 : 0.5 * thick * bump(u, 0.3, 0.12) * smooth(0.75, 0.3, v) * smooth(0.05, 0.2, v);
    const p = spine(v);
    return add(add(p, side, u * w + ruffle(v, u) * w), n, hollow * -1 + cup(v) * w * 0.55 + (back ? -roll : roll * 0.55 + fold));
  }, { first: true, last: true });
  let i = 0;
  m.add(s, { a: "skin", b: "soft", mix: (v, t) => (t < 0.5 ? 0.25 * smooth(0.6, 1, v) : 0.95 * smooth(0.03, 0.12, v)) }, () => bend(s.at[2 * i++]));
}

/** The one bone an upright ear is laid back by. @param {Clay} m @param {number} angle @returns {(v: number) => [number, number]} */
function laidBack(m, angle) {
  const bone = m.bone({ name: "base", pivot: [0.02, 0, 0], axis: unit([0, 1, 0.25]), angle, port: "flick" });
  return (v) => [bone, smooth(0, 0.3, v)];
}

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const EARS = {
  // A fox's: tall, pointed, twice as high as it is wide.
  pointedEar(m, a, b) {
    const l = dial(a, 0.6, 0.95, 1.4);
    const w = dial(b, 0.2, 0.3, 0.42);
    const wide = graph([[0, 0.12], [0.1, 0.15], [0.22, w * 0.82], [0.38, w], [0.58, w * 0.84], [0.8, w * 0.46], [0.93, w * 0.17], [1, 0.03]]);
    shell(m, { spine: through([[-0.06, 0, 0], [0.3 * l, 0.03, -0.05], [0.7 * l, 0.07, -0.04], [l, 0.07, 0.04]]), wide, cup: graph([[0, 0.5], [0.25, 0.95], [0.7, 0.6], [1, 0.3]]), thick: 0.064 }, laidBack(m, -1.0));
  },

  // A mouse's: a broad thin dish, as wide as it is high, on a narrow root.
  roundEar(m, a, b) {
    const r = dial(a, 0.34, 0.47, 0.64);
    const cup = dial(b, 0.15, 0.42, 0.8);
    // All but a circle, drawn in to its root.
    const wide = (/** @type {number} */ v) => Math.max(0.105 * (1 - v ** 3), r * Math.sqrt(Math.max(0, 1 - ((v - 0.57) / 0.44) ** 2)));
    shell(m, { spine: through([[-0.06, 0, 0], [0.5 * r, 0.03, -0.04], [1.25 * r, 0.06, -0.06], [1.95 * r, 0.06, 0.02]]), wide, cup: (v) => cup * lerp(1.4, 0.9, v), thick: 0.056 }, laidBack(m, -0.95));
  },

  // A lop rabbit's: four times as long as it is wide, over at the root and hanging down past the cheek.
  floppyEar(m, a, b) {
    const l = dial(a, 0.7, 1.15, 1.7);
    const w = dial(b, 0.15, 0.22, 0.31);
    const spine = through([[-0.06, 0, 0], [0.17, 0.07, -0.02], [0.2, 0.25, -0.01], [0.02, 0.36, 0.02], [-0.42 * l, 0.4, 0.05], [-0.95 * l, 0.36, 0.07]]);
    const wide = graph([[0, 0.12], [0.12, 0.13], [0.3, w * 0.8], [0.7, w * 1.12], [0.86, w * 0.98], [0.95, w * 0.62], [1, w * 0.2]]);
    // It lifts from the root, and the end trails.
    const bend = chain(m, spine, { port: "flick", turn: (u) => (u < 0.45 ? 1.9 : -0.9), axis: [0, 0, 1], joints: 6, from: 0.1 });
    shell(m, { spine, wide, cup: graph([[0, 0.5], [0.3, 0.7], [1, 0.3]]), thick: 0.062, face: [-0.35, 0.5, 0.75] }, bend);
  },

  // A fan of thin skin on four slender spines, scalloped between their tips; it shuts like a fan.
  finnedEar(m, a, b) {
    const l = dial(a, 0.55, 0.85, 1.25);
    const spread = dial(b, 0.8, 1.45, 2.1);
    const n = 4;
    const root = /** @type {V3} */ ([0.0, 0, 0]);
    /** Where the fan reaches at a share across (0 the front spine) and out. @param {number} u @param {number} v @returns {V3} */
    const at = (u, v) => {
      const g = lerp(0.42, 0.42 - spread, u);
      const r = l * v * (1 - 0.14 * Math.abs(2 * u - 0.7));
      return [root[0] + r * Math.cos(g), 0.05 + 0.2 * r * r, root[2] + r * Math.sin(g)];
    };
    // One bone turns each part of the fan by how far across it is, so it folds together towards the back.
    const fold = m.bone({ name: "fan", pivot: [root[0], 0.05, root[2]], axis: [0, 1, 0], angle: spread * 0.82, port: "flick" });
    const share = (/** @type {number} */ u) => 1 - u;
    const scallop = (/** @type {number} */ u) => 1 - 0.13 * Math.sin(Math.PI * ((u * (n - 1)) % 1)) ** 0.8;
    const skin = web(m.n(27, 13), m.n(12, 6), (u, v, h) => {
      const p = at(u, 0.06 + 0.9 * v * scallop(Math.min(0.9999, u)));
      return [p[0], p[1] + h * 0.012, p[2]];
    });
    let i = 0;
    m.add(skin, { a: "membrane", b: "soft", mix: (v) => 0.45 * smooth(0.6, 1, v) }, () => [fold, share(skin.at[2 * i++ + 1])]);
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      m.add(sweep((t) => at(u, t), (t) => lerp(0.05, 0.014, t), { steps: m.n(12, 6), round: m.n(10, 6), side: [0, 1, 0], cap: 3 }), { a: "skin", b: "soft", mix: (s) => 0.8 * smooth(0.3, 1, s) }, fold, () => share(u));
    }
    // The root they spread from.
    m.add(surface(m.n(10, 6), m.n(18, 9), (s, t) => {
      const [g, q] = [s * Math.PI, t * 2 * Math.PI];
      return [0.02 + 0.11 * Math.cos(g), 0.04 + 0.1 * Math.sin(g) * Math.cos(q), -0.03 + 0.15 * Math.sin(g) * Math.sin(q)];
    }, { first: true, last: true }), "skin");
  },
};
