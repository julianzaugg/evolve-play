// @ts-check
// Plants made for the introduction alone, in the same plump and patterned look as its creatures: stalks that bow under
// glowing fruit, wide crowns that hang like cloth, and fans. Each is one shape, made once.

import { Rng } from "../../core/rng.js";
import { Flesh } from "./film-flesh.js";

/** @typedef {import("./film-light.js").LightUniforms} LightUniforms */
/** @typedef {import("./film-flesh.js").V3} V3 */

const STEM = [0.33, 0.32, 0.36];
const FROND = [0.50, 0.31, 0.34];
const PALE = [0.62, 0.48, 0.42];
const TEAL = [0.28, 0.36, 0.40];
const PLUM = [0.38, 0.29, 0.40];
/** @type {import("./film-flesh.js").Coat} */ const BARK = { kind: "bands", mark: [0.27, 0.27, 0.32], grain: 34 };
/** @type {import("./film-flesh.js").Coat} */ const SPOTTED = { kind: "spots", mark: [0.62, 0.42, 0.40], grain: 30 };

/** @param {LightUniforms} light @param {(f: Flesh) => void} make */
export function shape(light, make) {
  const f = new Flesh(light, 60000);
  make(f);
  const g = f.still();
  f.geometry.dispose();
  f.mesh.material.dispose();
  f.shadow.material.dispose();
  return g;
}

/** A tongue of a leaf that goes up, out and over. @param {Flesh} f @param {V3} from @param {number} a which way @param {number} out @param {number} up @param {number} droop @param {number} thick @param {number[]} colour */
function tongue(f, from, a, out, up, droop, thick, colour) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (/** @type {number} */ r, /** @type {number} */ y) => [from[0] + c * r, from[1] + y, from[2] + s * r];
  f.tube([at(0, 0), at(out * 0.35, up * 0.8), at(out * 0.75, up), at(out, up - droop)], [thick * 0.5, thick, thick * 0.8, thick * 0.1], colour, { sides: 6, steps: 3, wide: 0.3, side: [c * 0.1, 1, s * 0.1] });
}

/** Tall plants, one unit high. @param {LightUniforms} light @param {string} seed */
export function trees(light, seed) {
  const rng = new Rng(seed);
  /** Stalks that bow over and hang seed. */
  const lantern = () => shape(light, (f) => {
    const n = rng.int(2, 3);
    for (let k = 0; k < n; k++) {
      const a = rng.range(0, 6.28);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const tall = k ? rng.range(0.55, 0.8) : 1;
      const out = rng.range(0.24, 0.36) * tall;
      const line = [[0, -0.02], [0.02, 0.35], [out * 0.35, 0.78], [out * 0.9, 0.96], [out * 1.5, 0.90], [out * 1.85, 0.74]].map(([r, y]) => [c * r, y * tall, s * r]);
      f.tube(line, [0.052, 0.036, 0.027, 0.020, 0.014, 0.007].map((r) => r * (0.5 + tall * 0.5)), STEM, { sides: 9, steps: 4, coat: BARK });
      for (let j = 0; j < 5; j++) {
        const t = 0.62 + j * 0.27;
        const r = out * t;
        const y = tall * (0.955 - Math.max(0, t - 0.95) ** 2 * 0.28 - Math.max(0, 0.95 - t) * 0.35);
        const long = rng.range(0.08, 0.24) * tall;
        const fat = rng.range(0.036, 0.056);
        f.tube([[c * r, y, s * r], [c * r, y - long, s * r]], [0.0035, 0.003], STEM, { sides: 4, open: true });
        f.tube([[c * r, y - long + fat, s * r], [c * r, y - long - fat * 0.4, s * r], [c * r, y - long - fat * 1.8, s * r]], [fat * 0.4, fat, fat * 0.3], PALE, { sides: 10, steps: 3, coat: { kind: "saddle", mark: FROND, grain: 14 } });
      }
    }
    for (let k = 0; k < 6; k++) tongue(f, [0, 0, 0], k * 1.05 + rng.range(-0.3, 0.3), rng.range(0.10, 0.17), rng.range(0.10, 0.2), 0.05, 0.045, k % 2 ? FROND : PLUM);
  });
  /** One or two wide crowns that hang down at their edge like cloth, on a leaning stem that forks. */
  const canopy = () => shape(light, (f) => {
    const crowns = [[rng.range(0.04, 0.12), 0.9, rng.range(0.27, 0.34)], [-rng.range(0.16, 0.24), rng.range(0.52, 0.66), rng.range(0.15, 0.2)]];
    crowns.forEach(([x, y, r], k) => {
      const z = k ? rng.range(-0.1, 0.1) : 0;
      f.tube([[0, k ? 0.2 : -0.02, 0], [x * 0.15, y * 0.55, z * 0.3], [x * 0.8, y * 0.86, z], [x, y, z]], [k ? 0.034 : 0.068, 0.042, 0.030, 0.026], STEM, { sides: 10, steps: 4, coat: BARK });
      const tip = rng.range(-0.18, 0.18);
      const n = 11;
      // Folds, each a rib from the middle to the edge and down.
      f.tube([[x, y + 0.075 * r * 3, z], [x, y + 0.055 * r * 3, z], [x + tip * 0.02, y, z], [x + tip * 0.05, y - r * 0.24, z], [x + tip * 0.07, y - r * 0.46, z]], [0.01, r * 0.42, r * 0.80, r * 0.98, r * 0.90], k ? PLUM : FROND, { sides: 24, steps: 3, side: [1, tip, 0], open: true, coat: SPOTTED });
      for (let j = 0; j < n; j++) {
        const a = (j / n) * 6.283;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const long = rng.range(0.10, 0.26);
        f.tube([[x + c * r * 0.4, y + r * 0.175, z + s * r * 0.4], [x + c * r * 0.82, y, z + s * r * 0.82], [x + c * r, y - r * 0.26, z + s * r], [x + c * r * 0.92, y - r * 0.5, z + s * r * 0.92], [x + c * r * 0.9, y - r * 0.5 - long, z + s * r * 0.9]], [0.005, 0.008, 0.009, 0.008, 0.003], PALE, { sides: 5, steps: 2 });
      }
    });
  });
  /** A great fan of ribs, each with a pod at its end. */
  const fan = () => shape(light, (f) => {
    f.tube([[0, -0.02, 0], [0.01, 0.2, 0], [0, 0.4, 0]], [0.072, 0.05, 0.056], STEM, { sides: 10, steps: 3, coat: BARK });
    const n = 9;
    for (let k = 0; k < n; k++) {
      const a = (k / (n - 1) - 0.5) * 2.3;
      const long = 0.58 * (1 - 0.22 * Math.abs(a)) * rng.range(0.9, 1.05);
      const at = (/** @type {number} */ r, /** @type {number} */ bow) => [Math.sin(a + bow) * r, 0.40 + Math.cos(a + bow) * r, 0.05 * Math.sin(r * 6 + k)];
      f.tube([at(0, 0), at(long * 0.4, -a * 0.12), at(long * 0.8, a * 0.04), at(long, a * 0.12)], [0.022, 0.046, 0.040, 0.010], k % 2 ? TEAL : PLUM, { sides: 7, steps: 3, wide: 0.35, side: [0, 0, 1] });
      f.tube([at(long * 0.99, a * 0.12), at(long * 1.05, a * 0.13)], [0.020, 0.030], PALE, { sides: 9 });
    }
  });
  return [lantern(), canopy(), fan(), lantern(), canopy()];
}

/** Low growth, one unit high. @param {LightUniforms} light @param {string} seed */
export function tufts(light, seed) {
  const rng = new Rng(seed);
  const reeds = () => shape(light, (f) => {
    for (let k = 0; k < 11; k++) tongue(f, [rng.range(-0.1, 0.1), 0, rng.range(-0.1, 0.1)], rng.range(0, 6.28), rng.range(0.12, 0.5), rng.range(0.5, 1), rng.range(0.05, 0.3), 0.06, k % 3 ? TEAL : FROND);
  });
  const bells = () => shape(light, (f) => {
    for (let k = 0; k < 7; k++) {
      const [a, r, h] = [rng.range(0, 6.28), rng.range(0.05, 0.35), rng.range(0.45, 0.95)];
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      f.tube([[x * 0.4, 0, z * 0.4], [x * 0.7, h * 0.6, z * 0.7], [x, h, z]], [0.022, 0.014, 0.010], STEM, { sides: 5, steps: 2 });
      f.tube([[x, h + 0.05, z], [x, h, z], [x * 1.05, h - 0.07, z * 1.05], [x * 1.1, h - 0.13, z * 1.1]], [0.02, 0.08, 0.10, 0.13], k % 2 ? FROND : PALE, { sides: 10, steps: 2, open: true });
    }
  });
  const cushions = () => shape(light, (f) => {
    for (let k = 0; k < 6; k++) {
      const [a, r, s] = [rng.range(0, 6.28), rng.range(0, 0.6), rng.range(0.16, 0.34)];
      f.tube([[Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a) * r, s * 0.9, Math.sin(a) * r]], [s, s * 0.8], k % 2 ? PLUM : TEAL, { sides: 11, coat: SPOTTED });
      for (let j = 0; j < 3; j++) f.tube([[Math.cos(a) * r + (j - 1) * s * 0.5, s, Math.sin(a) * r], [Math.cos(a) * r + (j - 1) * s * 0.8, s * 2.4, Math.sin(a) * r]], [0.016, 0.040], PALE, { sides: 7 });
    }
  });
  return [reeds(), bells(), cushions(), reeds()];
}

/** What is rooted in the sea, one unit high: a branching hand with bright tips, a pile of tubes, and a net on a stalk. @param {LightUniforms} light @param {string} seed */
export function corals(light, seed) {
  const rng = new Rng(seed);
  const hand = () => shape(light, (f) => {
    const grow = (/** @type {V3} */ from, /** @type {number} */ a, /** @type {number} */ lean, /** @type {number} */ long, /** @type {number} */ thick, /** @type {number} */ left) => {
      const to = [from[0] + Math.cos(a) * lean * long, from[1] + long * Math.sqrt(1 - lean * lean * 0.8), from[2] + Math.sin(a) * lean * long];
      f.tube([from, [(from[0] + to[0]) / 2 + rng.range(-0.02, 0.02), (from[1] + to[1]) / 2, (from[2] + to[2]) / 2 + rng.range(-0.02, 0.02)], to], [thick, thick * 0.85, thick * 0.75], PLUM, { sides: 8, steps: 2, coat: SPOTTED });
      if (!left) return f.ball(to, thick * 1.15, PALE, 8);
      const n = rng.int(2, 3);
      for (let k = 0; k < n; k++) grow(to, a + (k - (n - 1) / 2) * 1.5 + rng.range(-0.4, 0.4), Math.min(0.85, lean + rng.range(0.05, 0.3)), long * rng.range(0.6, 0.85), thick * 0.72, left - 1);
    };
    for (let k = 0; k < 3; k++) grow([0, 0, 0], k * 2.1 + rng.range(0, 1), rng.range(0.1, 0.4), 0.36, 0.055, 2);
  });
  const pipes = () => shape(light, (f) => {
    for (let k = 0; k < 9; k++) {
      const [a, r, h] = [rng.range(0, 6.28), rng.range(0, 0.22), rng.range(0.35, 1)];
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      f.tube([[x, -0.02, z], [x * 1.2, h * 0.5, z * 1.2], [x * 1.6, h, z * 1.6]], [0.05, 0.06, 0.082], k % 2 ? FROND : TEAL, { sides: 11, steps: 3, open: true, coat: BARK });
    }
  });
  const net = () => shape(light, (f) => {
    f.tube([[0, -0.02, 0], [0.02, 0.16, 0], [0, 0.3, 0]], [0.04, 0.026, 0.024], STEM, { sides: 8, steps: 2 });
    for (let k = 0; k < 11; k++) {
      const a = (k / 10 - 0.5) * 2.5;
      const at = (/** @type {number} */ r) => [Math.sin(a) * r, 0.28 + Math.cos(a) * r, 0.04 * Math.sin(r * 9 + k)];
      f.tube([at(0), at(0.35), at(0.68 - 0.1 * Math.abs(a))], [0.014, 0.012, 0.005], FROND, { sides: 5, steps: 3 });
      if (k < 10) for (const r of [0.2, 0.34, 0.48]) {
        const b = ((k + 1) / 10 - 0.5) * 2.5;
        f.tube([at(r), [Math.sin(b) * r, 0.28 + Math.cos(b) * r, 0.04 * Math.sin(r * 9 + k + 1)]], [0.006, 0.006], FROND, { sides: 4, open: true });
      }
    }
  });
  return [hand(), pipes(), net()];
}
