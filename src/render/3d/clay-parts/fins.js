// @ts-check
// Fins and flippers, drawn by code: paddles of flesh, fans of skin on rays, a whale's fluke, a sail. Those of the flank and
// back stand on the skin, x out of it and z ahead; those of the tail go on along x from its end, z up. The rayed fin is in plates.js.

import { bump, clamp, dial, egg, lerp, melted, moved, relief, slab, smooth, surface, sweep, through, web } from "./clay.js";
import { chain, nearest } from "./clay-chain.js";
import { graph, placed } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** How near a place across a fan is to one of its rays, 0..1. @param {number} u @param {number} rays @param {number} [sharp] */
const ray = (u, rays, sharp = 7) => Math.abs(Math.cos(u * (rays - 1) * Math.PI)) ** sharp;
/** Skin between, darker rays. @param {number} rays @returns {import("./clay.js").Coat} */
const FAN = (rays) => ({ a: "membrane", b: "ray", mix: (v, u) => 0.8 * smooth(0.12, 0.75, ray(u, rays)) * (1 - 0.5 * v) + 0.45 * smooth(0.22, 0, v) });

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const FINS = {
  // A turtle's: a long flat curved paddle, thick along the front and thin behind, big soft scales down its leading edge.
  flipper(m, a, b) {
    const long = dial(a, 0.85, 1.3, 1.85);
    const wide = dial(b, 0.15, 0.215, 0.3);
    const mid = through([[-0.12, 0, 0.02], [0.22 * long, 0, 0.05], [0.58 * long, 0.03, 0.0], [0.86 * long, 0.05, -0.17 * long], [long, 0.05, -0.34 * long]]);
    const width = graph([[0, 0.145], [0.14, 0.135], [0.36, wide], [0.6, wide * 0.94], [0.84, wide * 0.56], [1, wide * 0.12]]);
    const thick = graph([[0, 0.12], [0.16, 0.1], [0.45, 0.062], [1, 0.022]]);
    const bend = chain(m, mid, { port: "flap", turn: (u) => 0.75 + 0.35 * u, axis: [0, 0, 1], joints: 6 });
    const e = 0.01;
    const s = surface(m.n(34, 15), m.n(24, 11), (t, q) => {
      const p = mid(t);
      const d = [mid(Math.min(1, t + e))[0] - mid(Math.max(0, t - e))[0], mid(Math.min(1, t + e))[2] - mid(Math.max(0, t - e))[2]];
      const l = Math.hypot(d[0], d[1]) || 1;
      const g = q * 2 * Math.PI;
      const u = Math.cos(g);
      // An aerofoil: fullest near the front, drawn out behind.
      const h = Math.sin(g) * thick(t) * (u > 0 ? 1 : lerp(1, 0.32, Math.abs(u) * smooth(0.1, 0.4, t)));
      const w = width(t) * u;
      return [p[0] - (d[1] / l) * w, p[1] + h, p[2] + (d[0] / l) * w];
    }, { first: true, last: true });
    let i = 0;
    m.add(s, { a: "skin", b: "soft", mix: (t, q) => 0.55 * smooth(0.3, 1, t) * smooth(0.1, 0.5, Math.abs(q - 0.0)) }, () => bend(s.at[2 * i++]));
    // Scales, big and soft, in a row down the front and a few behind them.
    const n = 7;
    for (let k = 0; k < n; k++) {
      for (const [row, size] of /** @type {const} */ ([[0.74, 1], [0.12, 0.8]])) {
        if (row < 0.5 && k > 4) continue;
        const t = 0.2 + (0.72 * (k + (row < 0.5 ? 0.5 : 0))) / n;
        const p = mid(t);
        const q = mid(t + 0.02);
        const d = /** @type {V3} */ ([q[0] - p[0], 0, q[2] - p[2]]);
        const l = Math.hypot(d[0], d[2]);
        const w = width(t);
        const c = /** @type {V3} */ ([p[0] - (d[2] / l) * w * row, p[1], p[2] + (d[0] / l) * w * row]);
        for (const side of [1, -1]) {
          const top = thick(t) * Math.sqrt(1 - row * row) * side;
          m.add(moved(egg([0, 0, 0], [(0.36 * long) / n * size * 1.5, w * 0.27 * size, 0.019], m.n(6, 4), m.n(12, 7)), placed([c[0], c[1] + top * 0.92, c[2]], d, [0, side, 0])), { a: "skin", b: "crease", mix: () => 0.2 }, () => bend(t));
        }
      }
    }
  },

  // A coelacanth's: a thick scaly lobe like a short limb, and a fringe of rays round its end only.
  lobeFin(m, a, b) {
    const long = dial(a, 0.5, 0.72, 1.05);
    const fringe = dial(b, 0.14, 0.26, 0.42);
    const mid = through([[-0.12, 0, 0.02], [0.5 * long, 0, 0.0], [long, 0.02, -0.08]]);
    const bend = chain(m, mid, { port: "flap", turn: () => 0.9, axis: [0, 0, 1], joints: 4 });
    const along = nearest(mid);
    const lobe = melted([
      { from: [-0.06, 0, 0.01], r: [0.14, 0.12, 0.18] },
      { from: [0.32 * long, 0, 0.01], r: [0.36 * long, 0.1, 0.17], melt: 0.09 },
      { from: [0.72 * long, 0.01, -0.03], r: [0.34 * long, 0.072, 0.18], melt: 0.09 },
    ], m.n(44, 18));
    // Scales, row by row, each lapping the next.
    const scale = (/** @type {V3} */ p) => {
      const x = p[0] * 11;
      const y = p[2] * 11 + (Math.floor(x) % 2 ? 0.5 : 0);
      return (x - Math.floor(x)) * (1 - 1.6 * Math.abs(y - Math.floor(y) - 0.5));
    };
    m.add(relief(lobe, (p) => 0.014 * scale(p) * smooth(0.02, 0.12, p[0]) * smooth(1.05 * long, 0.9 * long, p[0])), { a: "skin", b: "crease", mix: (_s, _t, p) => 0.35 * smooth(0.45, 0.05, scale(p)) * smooth(0.02, 0.15, p[0]) }, (p) => bend(along(p)));
    const rays = 11;
    m.add(
      web(m.n(60, 24), m.n(9, 5), (u, v, h) => {
        // Round the lobe's end, from its front edge to its rear one.
        const g = lerp(1.75, -1.95, u);
        const [cx, cz] = [0.66 * long, -0.035];
        const inner = [cx + 0.3 * long * Math.max(-0.3, Math.cos(g)), cz + 0.135 * Math.sin(g)];
        const l = fringe * (0.62 + 0.38 * Math.cos(g - 0.1)) * (1 - 0.13 * (1 - ray(u, rays)) * smooth(0.4, 1, v));
        const x = inner[0] + v * l * Math.cos(g * 0.82);
        return [x, 0.012 + 0.03 * v + h * (lerp(0.026, 0.009, v) + ray(u, rays) * lerp(0.02, 0.009, v)), inner[1] + v * l * Math.sin(g * 0.82) - 0.05 * v];
      }),
      FAN(rays),
      () => bend(0.86),
    );
  },

  // A fish's: two equal lobes swept back, a notch between, the rays fanning from the root.
  tailFin(m, a, b) {
    const long = dial(a, 0.6, 0.92, 1.35);
    const fork = dial(b, 0.05, 0.42, 0.72);
    const root = through([[-0.14, 0, 0], [0.05, 0, 0], [0.2, 0, 0]]);
    m.add(relief(egg([-0.02, 0, 0], [0.24, 0.105, 0.155], m.n(14, 7), m.n(20, 10)), (p) => -0.012 * bump(Math.sin(p[0] * 40), 1, 0.5) * smooth(0, 0.1, p[0])), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.5 * smooth(0, 0.2, p[0]) });
    const spread = 1.02;
    const rays = 13;
    const mid = through([root(0.3), [0.4 * long, 0, 0], [long, 0, 0]]);
    const bend = chain(m, mid, { port: "swing", turn: () => 1.0, axis: [0, 0, 1], joints: 6 });
    m.add(
      web(m.n(76, 28), m.n(16, 7), (u, v, h) => {
        const k = 2 * u - 1;
        const g = k * spread;
        const l = long * (1 - fork * (1 - Math.abs(k) ** 1.25)) * (1 - 0.35 * smooth(0.9, 1, Math.abs(k))) * (1 - 0.06 * (1 - ray(u, rays)) * smooth(0.5, 1, v));
        const r = v * l;
        // The outer rays curve back as they go.
        return [0.03 + r * Math.cos(g * (1 - 0.18 * v)), h * (lerp(0.075, 0.011, smooth(0, 0.5, v)) + ray(u, rays) * lerp(0.03, 0.009, v) * (Math.abs(k) > 0.9 ? 1.7 : 1)), 0.1 * k + r * Math.sin(g * (1 - 0.18 * v))];
      }),
      FAN(rays),
      (p) => bend(clamp((p[0] + 0.05) / (long + 0.05))),
    );
  },

  // A whale's: two broad level lobes swept back to soft points, a notch between, thick in the middle.
  fluke(m, a, b) {
    const span = dial(a, 0.5, 0.78, 1.12);
    const sweepBack = dial(b, 0.05, 0.3, 0.55);
    const mid = through([[-0.14, 0, 0], [0.2, 0, 0], [0.62, 0, 0]]);
    const bend = chain(m, mid, { port: "flap", turn: () => 1.05, joints: 5 });
    m.add(sweep(through([[-0.14, 0, 0], [0.08, 0, 0], [0.26, 0, 0]]), (t) => lerp(0.15, 0.07, t), { steps: m.n(16, 8), round: m.n(18, 9), flat: () => 1.05, cap: 4 }), "skin", (p) => bend(clamp((p[0] + 0.14) / 0.76)));
    // Each lobe by its leading edge and its trailing one, tip to root.
    const s = web(m.n(52, 22), m.n(16, 8), (u, v, h) => {
      const k = 2 * u - 1;
      const q = Math.abs(k);
      const front = 0.06 + sweepBack * 1.25 * q ** 1.35 + 0.16 * q * q;
      const chord = lerp(0.42, 0.03, q ** 1.15) + 0.085 * Math.sin(Math.PI * q) - 0.12 * bump(q, 0, 0.09);
      const x = front + v * chord;
      const y = k * span * (1 - 0.05 * v);
      // Fattest a third of the way back.
      const thick = lerp(0.085, 0.022, q ** 0.7) * (0.35 + 1.05 * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.15)) ** 0.8) * lerp(1, 0.25, smooth(0.5, 1, v));
      return [x, y, h * thick + 0.05 * q * q];
    });
    m.add(s, { a: "skin", b: "soft", mix: (v, u) => 0.6 * smooth(0.55, 1, v) + 0.35 * smooth(0.6, 1, Math.abs(2 * u - 1)) }, (p) => bend(clamp((p[0] - 0.4 * p[1] * p[1] + 0.14) / 0.76)));
  },

  // A spinosaur's or a sailfish's: a long row of tall rays down the back in one skin, that lies down.
  sail(m, a, b) {
    const high = dial(a, 0.28, 0.52, 0.85);
    const rays = Math.round(dial(b, 6, 9, 14));
    const base = 0.62;
    /** @param {number} down 1 laid back along the spine */
    const make = (down) =>
      web(m.n(rays * 8, rays * 3), m.n(13, 6), (u, v, h) => {
        const z = lerp(base, -base, u);
        const tall = high * Math.sin(Math.PI * clamp(0.07 + 0.88 * u ** 0.85)) ** 0.75 * (1 - 0.1 * (1 - ray(u, rays)) * smooth(0.5, 1, v));
        const g = lerp(0.28 + 0.3 * u, 1.36, down) * smooth(0, 0.25, v);
        const r = v * tall;
        const thick = lerp(0.062, 0.011, smooth(0, 0.45, v)) + ray(u, rays) * lerp(0.03, 0.011, v);
        // It follows the back's own curve, its foot well inside.
        return [-0.1 - 0.16 * (z / base) ** 2 + r * Math.cos(g) + 0.1 * v * (1 - smooth(0, 0.6, down)), h * thick + 0.02 * Math.sin(u * 9) * v, z - r * Math.sin(g)];
      });
    m.morph("fold", make, { a: "membrane", b: "ray", mix: (v, u) => 0.85 * smooth(0.12, 0.7, ray(u, rays)) * (1 - 0.35 * v) + 0.4 * bump(v, 0.62, 0.1) + 0.4 * smooth(0.2, 0, v) });
  },

  // An eel's or a newt's: a low soft ridge of skin that ripples along its edge.
  skinFold(m, a, b) {
    const high = dial(a, 0.1, 0.19, 0.34);
    const waves = dial(b, 0.0, 0.05, 0.1);
    const base = 0.62;
    const make = (/** @type {number} */ k) =>
      web(m.n(60, 26), m.n(11, 6), (u, v, h) => {
        const z = lerp(base, -base, u);
        const tall = high * Math.sin(Math.PI * clamp(0.04 + 0.92 * u)) ** 0.55;
        const sway = (waves * Math.sin(u * 19) + k * 0.12 * Math.sin(u * 10 + 1)) * v ** 1.4;
        return [-0.14 - 0.16 * (z / base) ** 2 + v * (tall + 0.14), h * lerp(0.075, 0.03, smooth(0, 0.7, v)) + sway, z - 0.1 * v];
      });
    m.morph("flick", make, { a: "skin", b: "membrane", mix: (v) => 0.9 * smooth(0.25, 0.9, v) });
  },
};
