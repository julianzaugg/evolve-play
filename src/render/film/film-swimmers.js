// @ts-check
// What swims in the introduction's sea, made for it alone: a shoal of small things that turn as one, broad gliders that
// beat like wings, and something great with a ring of arms that hunts them. Laid out afresh each frame, as the bodies of
// the shore are (`film-folk.js`), and as easily given better ones.

import { add, between, frame, unit } from "./film-flesh.js";

/** @typedef {import("./film-flesh.js").Flesh} Flesh */
/** @typedef {import("./film-flesh.js").V3} V3 */
/** @typedef {import("./film-flesh.js").Coat} Coat */

const EYE = /** @type {Coat} */ ({ kind: "eye" });

/** An eye that looks out to the side. @param {Flesh} f @param {V3} at @param {number} r @param {V3} out @param {number[]} iris */
function eye(f, at, r, out, iris) {
  const l = unit(out);
  f.ball(at, r, [0.80, 0.76, 0.66], 9, EYE);
  f.ball(add(at, l, r * 0.5), r * 0.64, iris, 8, EYE);
  f.ball(add(at, l, r * 0.84), r * 0.36, [0.03, 0.03, 0.04], 7, EYE);
}

/** One of a shoal: a leaf of a body with a forked tail. @param {Flesh} f @param {V3} at @param {number} way @param {number} size @param {number} beat @param {number} roll @param {number} k */
export function minnow(f, at, way, size, beat, roll, k) {
  const b = frame(at, way, size, 0, roll);
  const sway = 0.10 * Math.sin(beat);
  const skin = k % 3 ? [0.86, 0.60, 0.40] : [0.78, 0.44, 0.46];
  f.tube([b.at(0.5, 0), b.at(0.2, 0.02), b.at(-0.15, 0, sway * 0.4), b.at(-0.42, 0, sway)], [0.03, 0.16, 0.11, 0.025], skin, { sides: 6, steps: 1, wide: 0.45, side: b.r });
  for (const d of [-1, 1]) f.tube([b.at(-0.40, 0, sway), b.at(-0.68, d * 0.20, sway * 1.9)], [0.05, 0.015], [0.90, 0.72, 0.50], { sides: 4, open: true });
}

/** @type {Coat} */
const GLIDER = { kind: "spots", mark: [0.36, 0.30, 0.60], belly: [0.84, 0.80, 0.70], grain: 3.4 };
/** A glider: broad fins that run down both sides and beat in a wave from its head to its tail. @param {Flesh} f @param {V3} at @param {number} way @param {number} size @param {number} time @param {number} k */
export function glider(f, at, way, size, time, k) {
  const b = frame(at, way, size, 0.05 * Math.sin(time * 1.6 + k), 0.12 * Math.sin(time * 0.7 + k));
  const skin = [0.26, 0.54, 0.60];
  const coat = { ...GLIDER, grain: 11 / size };
  const bob = (/** @type {number} */ a) => 0.02 * Math.sin(time * 3.4 + a * 5 + k);
  f.tube([b.at(0.50, 0), b.at(0.34, 0.01), b.at(0.05, bob(0)), b.at(-0.25, bob(-0.3)), b.at(-0.55, bob(-0.6)), b.at(-0.95, bob(-1) * 2)], [0.045, 0.095, 0.115, 0.075, 0.03, 0.006].map((r) => r * size), skin, { sides: 14, steps: 3, wide: 1.25, side: b.r, coat });
  // The fins, ray by ray, with skin between.
  for (const d of [-1, 1]) {
    /** @type {V3[][]} */ const rays = [];
    for (let i = 0; i <= 10; i++) {
      const a = 0.32 - i * 0.078;
      const long = 0.40 * Math.sin(((i + 0.6) / 11.2) * Math.PI) ** 0.7;
      const beat = Math.sin(time * 3.4 - i * 0.55 + k);
      const ray = [b.at(a, bob(a), d * 0.09), b.at(a - 0.05, 0.10 * beat * long * 2 + 0.02, d * (0.09 + long * 0.55)), b.at(a - 0.13, 0.26 * beat * long * 2, d * (0.09 + long))];
      rays.push(ray);
      f.tube(ray, [0.012 * size, 0.008 * size, 0.003 * size], [0.34, 0.32, 0.58], { sides: 4, steps: 2, open: true });
    }
    for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) f.patch(rays[i][j], rays[i + 1][j], rays[i + 1][j + 1], rays[i][j + 1], j ? [0.86, 0.58, 0.42] : skin);
    eye(f, b.at(0.40, 0.045, d * 0.085), 0.034 * size, add(b.r.map((v) => v * d), b.f, 0.4), [0.93, 0.64, 0.16]);
    f.tube([b.at(0.50, 0.01, d * 0.03), b.at(0.62, 0.04, d * 0.07), b.at(0.70, 0.02 + 0.02 * Math.sin(time * 2 + d), d * 0.10)], [0.012, 0.008, 0.004].map((r) => r * size), [0.86, 0.58, 0.42], { sides: 5, steps: 2 });
  }
}

/** What hunts them: a long plated body rowed by many paddles, with a great eye at each side and a ring of arms about its mouth that open. @param {Flesh} f @param {V3} at @param {number} way @param {number} size @param {number} time @param {number} open 0..1 */
export function hunter(f, at, way, size, time, open) {
  const b = frame(at, way, size, 0.03 * Math.sin(time * 0.8), 0.05 * Math.sin(time * 0.6));
  const skin = [0.50, 0.32, 0.46];
  const coat = /** @type {Coat} */ ({ kind: "stripes", mark: [0.28, 0.20, 0.40], belly: [0.80, 0.68, 0.60], grain: 14 / size });
  const wave = (/** @type {number} */ a) => 0.05 * Math.sin(time * 1.9 + a * 5) * Math.max(0, 0.4 - a);
  const mid = (/** @type {number} */ a, h = 0, d = 0) => b.at(a, h, d + wave(a));
  f.tube([mid(0.36), mid(0.24), mid(0.05), mid(-0.18), mid(-0.42), mid(-0.62)], [0.065, 0.105, 0.120, 0.095, 0.055, 0.018].map((r) => r * size), skin, { sides: 20, steps: 4, wide: 1.1, side: b.r, coat });
  for (let i = 0; i < 9; i++) {
    const a = 0.24 - i * 0.095;
    const r = 0.12 * Math.sin((0.35 + (i / 9) * 0.62) * Math.PI) + 0.012;
    for (const d of [-1, 1]) {
      const row = Math.sin(time * 3.2 - i * 0.62);
      f.tube([mid(a, -0.02, d * r * 0.9), mid(a - 0.05 + 0.06 * row, -0.04 - 0.03 * row, d * (r + 0.09)), mid(a - 0.12 + 0.10 * row, -0.06 - 0.05 * row, d * (r + 0.17))], [0.016, 0.030, 0.006].map((v) => v * size), i % 2 ? [0.84, 0.50, 0.40] : skin, { sides: 7, steps: 2, wide: 0.3, side: b.u });
    }
    // Plates down its back.
    f.tube([mid(a + 0.035, r * 0.82), mid(a - 0.02, r + 0.035), mid(a - 0.07, r + 0.055)], [0.026, 0.026, 0.004].map((v) => v * size), [0.36, 0.24, 0.40], { sides: 7, steps: 2, wide: 1.5, side: b.r });
  }
  for (const d of [-1, 1]) f.tube([mid(-0.58), mid(-0.74, d * 0.07), mid(-0.86, d * 0.17)], [0.02, 0.042, 0.008].map((v) => v * size), [0.84, 0.50, 0.40], { sides: 8, steps: 3, wide: 0.25, side: b.r });
  for (const d of [-1, 1]) eye(f, mid(0.31, 0.045, d * 0.085), 0.030 * size, add(b.r.map((v) => v * d), b.f, 0.5), [0.90, 0.72, 0.26]);
  // Its arms: together as it comes, and flung wide as it takes one.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const wide = 0.05 + 0.17 * open + 0.02 * Math.sin(time * 2.4 + i * 1.3);
    const tip = between(mid(0.62, s * wide * 1.4, c * wide * 1.4), mid(0.70, s * 0.03, c * 0.03), 0.65 * (1 - open));
    f.tube([mid(0.36, s * 0.04, c * 0.045), mid(0.47, s * wide, c * wide), mid(0.57, s * wide * 1.5, c * wide * 1.5), tip], [0.026, 0.019, 0.013, 0.005].map((v) => v * size), i % 2 ? skin : [0.84, 0.50, 0.40], { sides: 8, steps: 3 });
  }
}
