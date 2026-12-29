// @ts-check
// Mouths that suck, drawn by code: round discs of rasping teeth, and tubes that reach (a feeding tube, a tapir's nose, a
// butterfly's coil). They face along x with z up, as the mouth rigblocks do.

import { add, bump, clamp, cross, dial, egg, evenly, lerp, melted, moved, relief, smooth, surface, sweep, through, unit } from "./clay.js";
import { chain, frameAt, limberTube } from "./clay-chain.js";
import { graph, placed, sewn, spike } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** How far a disc stands out, so its funnel stays clear of the face behind it. */
const STAND = 0.2;

/**
 * A round fleshy disc with a funnel in it. `open` 0 is at rest, 1 spread to take hold.
 * @param {{ r: number, deep: number, lip?: number }} o @returns {{ rim: (g: number, k: number, open: number) => V3, funnel: (q: number, g: number, open: number) => { at: V3, out: V3 } }}
 */
function disc({ r, deep }) {
  const R = (/** @type {number} */ open) => r * lerp(1, 1.17, open);
  const D = (/** @type {number} */ open) => deep * lerp(1, 0.62, open);
  /** A place in the funnel: `q` 0 at the lip, 1 at the throat. @param {number} q @param {number} g @param {number} open */
  const place = (q, g, open) => {
    const k = 1 - 0.86 * q ** 0.85;
    return /** @type {V3} */ ([STAND + 0.2 - D(open) * (1 - k ** 1.7), R(open) * 0.86 * k * Math.cos(g), R(open) * 0.86 * k * 1.06 * Math.sin(g)]);
  };
  return {
    // `k` from the back of the disc (0) round over the lip (1).
    rim: (g, k, open) => {
      const line = through([[-0.3, 0, 0.74], [-0.1, 0, 0.84], [0.08, 0, 1.0], [0.19, 0, 1.06], [0.245, 0, 0.97], [0.2, 0, 0.86]]);
      const [x, , w] = line(k);
      return [STAND + x, R(open) * w * Math.cos(g), R(open) * w * 1.06 * Math.sin(g)];
    },
    funnel: (q, g, open) => {
      const e = 0.01;
      const at = place(q, g, open);
      const a = add(place(q + e, g, open), at, -1);
      const b = add(place(q, g + e, open), at, -1);
      const n = unit(cross(a, b));
      return { at, out: n[0] < 0 ? [-n[0], -n[1], -n[2]] : n };
    },
  };
}

/** The disc's skin and funnel as one surface. @param {Clay} m @param {ReturnType<typeof disc>} d @param {number} open @param {number} frill how deep the lip is scalloped @param {number} folds */
function bowl(m, d, open, frill, folds) {
  const split = 0.42;
  return surface(m.n(30, 14), m.n(56, 22), (s, t) => {
    const g = t * 2 * Math.PI;
    if (s <= split) {
      const p = d.rim(g, s / split, open);
      const f = 1 + frill * Math.cos(g * folds) * smooth(0.35, 0.85, s / split);
      return [p[0] + 0.3 * frill * Math.cos(g * folds) * smooth(0.5, 1, s / split), p[1] * f, p[2] * f];
    }
    const { at } = d.funnel((s - split) / (1 - split), g, open);
    return s === 1 ? [at[0], 0, 0] : at;
  }, { last: true });
}

/** @type {import("./clay.js").Coat} */
const BOWL = { a: "skin", b: "soft", mix: (s) => 0.9 * smooth(0.12, 0.34, s), lined: { from: 0.44, coat: { a: "gum", b: "throat", mix: (s) => smooth(0.62, 0.95, s) } } };

/** The flesh a tube or a disc grows from: a rounded boss of the face. @param {Clay} m @param {V3} r @param {number} [x] */
const boss = (m, r, x = -0.06) => m.add(egg([x, 0, 0], r, m.n(14, 7), m.n(26, 11)), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.4 * smooth(0, r[0], p[0]) });

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const SUCKERS = {
  // A lamprey's: a round lip, and rings of small horn teeth down a funnel to the throat.
  raspingSucker(m, a, b) {
    const wide = dial(a, 0.38, 0.48, 0.6);
    const tooth = dial(b, 0.035, 0.065, 0.11);
    const d = disc({ r: wide, deep: 0.3 });
    m.morph("open", (open) => bowl(m, d, open, 0.028, 22), BOWL);
    // Rings of teeth, each ring between the last one's gaps, the inmost the biggest.
    const rings = m.fine > 0.4 ? 5 : 3;
    for (let k = 0; k < rings; k++) {
      const q = lerp(0.1, 0.66, k / (rings - 1));
      const n = Math.round(lerp(26, 9, k / (rings - 1)) * (m.fine > 0.9 ? 1 : 0.62));
      const size = tooth * lerp(0.72, 1.35, k / (rings - 1));
      for (let i = 0; i < n; i++) {
        const g = ((i + (k % 2) / 2) / n) * 2 * Math.PI;
        const make = (/** @type {number} */ open) => {
          const f = d.funnel(q, g, open);
          const mid = /** @type {V3} */ ([0, -Math.cos(g), -Math.sin(g)]);
          return spike(m, add(f.at, f.out, -0.015), add(f.out, mid, lerp(0.55, 0.1, open)), mid, { long: size + 0.02, thick: size * 0.36, curl: 0.3, blunt: 0.12, steps: 3, round: 6 });
        };
        m.morph("open", make, { a: "horn", b: "hornDark", mix: (s) => 0.5 * smooth(0.6, 0, s) });
      }
    }
    // The tongue that rasps, just showing in the throat.
    m.add(relief(egg([STAND - 0.05, 0, 0], [0.09, 0.05, 0.06], m.n(10, 6), m.n(16, 8)), (p) => -0.012 * bump(p[1], 0, 0.012)), "tongue");
    boss(m, [0.12, wide * 0.8, wide * 0.84], -0.12);
  },

  // A leech's: a soft round lip, and inside it three saw-edged jaws that meet in a Y.
  threeJawSucker(m, a, b) {
    const wide = dial(a, 0.36, 0.45, 0.56);
    const size = dial(b, 0.7, 1, 1.3);
    const d = disc({ r: wide, deep: 0.24 });
    m.morph("open", (open) => bowl(m, d, open, 0.012, 9), BOWL);
    const teeth = 8;
    for (let k = 0; k < 3; k++) {
      const g = Math.PI / 2 + (k / 3) * 2 * Math.PI;
      const c = /** @type {V3} */ ([0, Math.cos(g), Math.sin(g)]);
      const across = /** @type {V3} */ ([0, -Math.sin(g), Math.cos(g)]);
      const reach = wide * 0.68;
      const hinge = /** @type {V3} */ ([STAND + 0.02, c[1] * reach, c[2] * reach]);
      const bone = m.bone({ name: `jaw.${k}`, pivot: hinge, axis: across, angle: -0.85, port: "open" });
      // A half round blade: its saw edge runs from the lip over to the throat, on the side towards the middle.
      const [half, high] = [reach * 0.98, 0.2 * size];
      const blade = sweep((t) => {
        const w = t * Math.PI * 0.94 + 0.05;
        return [STAND + 0.04 + high * Math.sin(w) * 0.9, c[1] * (reach - half * 0.5 * (1 - Math.cos(w))), c[2] * (reach - half * 0.5 * (1 - Math.cos(w)))];
      }, (t, q) => {
        const edge = smooth(0.2, 0.95, Math.cos(q));
        const tooth = Math.abs(Math.sin(Math.PI * clamp((t - 0.1) / 0.85) * teeth)) ** 0.9 * smooth(0.06, 0.16, t) * smooth(1, 0.94, t);
        return 0.062 * size * (0.8 + 0.35 * Math.sin(Math.PI * t)) * (1 + edge * 0.6 * tooth);
      }, { steps: m.n(46, 18), round: m.n(14, 7), side: [1, -0.3 * c[1], -0.3 * c[2]], flat: () => 0.62, cap: 2 });
      m.add(blade, { a: "gum", b: "tooth", mix: (_s, t) => smooth(0.25, 0.08, Math.min(t, 1 - t)) }, bone);
      // The muscle behind it, which fills the hollow of the blade.
      m.add(moved(egg([0, 0, 0], [half * 0.44, 0.075 * size, high * 0.72], m.n(10, 6), m.n(16, 8)), placed([STAND + 0.04, c[1] * (reach - half * 0.46), c[2] * (reach - half * 0.46)], c, [1, 0, 0])), "gum", bone);
    }
    boss(m, [0.12, wide * 0.8, wide * 0.84], -0.12);
  },

  // A feeding tube: four times as long as its base is wide, soft rings all along it, a thin lipped mouth at the tip.
  proboscis(m, a, b) {
    const long = dial(a, 0.95, 1.5, 2.2);
    const thick = dial(b, 0.11, 0.155, 0.22);
    boss(m, [0.27, 0.42, 0.42]);
    const curve = through([[-0.02, 0, 0.0], [0.3 * long, 0, 0.02], [0.62 * long, 0, -0.14 * long], [0.84 * long, 0, -0.38 * long], [0.93 * long, 0, -0.6 * long]]);
    const n = Math.round(long * 13);
    const bend = chain(m, curve, { port: "curl", turn: (u) => -lerp(1.2, 4.6, u), joints: 9, from: 0.12 });
    const r = (/** @type {number} */ t) => lerp(thick * 1.25, thick * 0.55, smooth(0, 0.85, t)) + 0.5 * thick * (1 - smooth(0, 0.14, t));
    const ring = (/** @type {number} */ t) => Math.abs(Math.sin(Math.PI * t * n)) ** 0.6;
    limberTube(m, curve, (t) => r(t) * (0.9 + 0.13 * ring(t)) * (1 + 0.3 * smooth(0.95, 1, t)), { steps: m.n(n * 6, 30), round: m.n(18, 8), cap: 2 }, { a: "skin", b: "soft", mix: (s) => 0.25 + 0.6 * smooth(0.5, 1, s) - 0.5 * bump(ring(s), 0, 0.3) }, bend);
    // The mouth: a dark round hole in a soft lip.
    const f = frameAt(curve, 0.999, [0, 0, 1]);
    const lip = r(1) * 1.25;
    const seat = placed(add(f.p, f.d, lip * 0.55), f.d, f.u);
    m.add(moved(sewn(surface(m.n(18, 9), m.n(10, 6), (s, t) => {
      const [g, q] = [s * 2 * Math.PI, t * 2 * Math.PI];
      const rr = lip * (0.72 + 0.32 * Math.cos(q));
      return [lip * 0.42 * Math.sin(q), rr * Math.cos(g), rr * Math.sin(g)];
    })), seat), "soft", () => bend(1));
    m.add(moved(egg([0, 0, 0], [lip * 0.12, lip * 0.62, lip * 0.62], m.n(6, 4), m.n(14, 7)), seat), "throat", () => bend(1));
  },

  // A tapir's: as long as its base is wide, thick and drooping over a small mouth, two nostrils at its blunt end.
  shortTrunk(m, a, b) {
    const long = dial(a, 0.42, 0.62, 0.95);
    const droop = dial(b, 0.12, 0.42, 0.75);
    // The face behind, with a little lower lip.
    m.add(
      melted([
        { from: [-0.1, 0, 0.02], r: [0.26, 0.44, 0.44] },
        { from: [0.14, 0, -0.08], r: [0.24, 0.28, 0.2], melt: 0.14 },
        { from: [0.27, 0, -0.27], r: [0.19, 0.165, 0.075], melt: 0.07 },
      ], m.n(44, 20)),
      { a: "skin", b: "soft", mix: (_s, _t, p) => 0.8 * smooth(-0.16, -0.24, p[2]) * smooth(0.15, 0.3, p[0]) + 0.3 * smooth(0, 0.3, p[0]) },
    );
    m.add(egg([0.24, 0, -0.2], [0.19, 0.15, 0.035], m.n(8, 5), m.n(16, 8)), "throat");
    const curve = through([[0.0, 0, 0.12], [0.24 + 0.3 * long, 0, 0.17], [0.26 + 0.7 * long, 0, 0.12 - 0.25 * droop], [0.27 + 0.88 * long, 0, 0.0 - 0.62 * droop]]);
    const bend = chain(m, curve, { port: "curl", turn: () => -(1.5 + droop), joints: 6, from: 0.3 });
    const n = 9;
    const folds = (/** @type {number} */ t) => bump(Math.abs(Math.sin(Math.PI * t * n)), 0, 0.32) * smooth(0.25, 0.4, t) * smooth(0.95, 0.85, t);
    limberTube(m, curve, (t, g) => (lerp(0.3, 0.155, smooth(0.05, 0.9, t)) + 0.012 * smooth(0.8, 1, t)) * (1 - 0.05 * folds(t) * smooth(-0.5, 0.4, Math.cos(g))), { steps: m.n(54, 22), round: m.n(24, 11), flat: (t) => lerp(1.06, 1.12, t), cap: 5 }, { a: "skin", b: "soft", mix: (s) => 0.75 * smooth(0.6, 1, s) - 0.35 * folds(s) }, bend);
    const f = frameAt(curve, 0.999, [0, 0, 1]);
    for (const side of [1, -1]) m.add(moved(egg([0, 0, 0], [0.022, 0.034, 0.058], m.n(8, 5), m.n(12, 6)), placed(add(add(add(f.p, f.d, 0.138), f.u, 0.0), [0, side, 0], 0.062), f.d, f.u)), "throat", () => bend(1));
  },

  // A butterfly's: a thin smooth tube wound flat, two and a half turns, that unrolls to feed; a soft pad each side.
  coiledTube(m, a, b) {
    const turns = dial(a, 1.4, 2.5, 3.4);
    const thick = dial(b, 0.035, 0.05, 0.075);
    boss(m, [0.24, 0.36, 0.38]);
    for (const side of [1, -1]) {
      // The palps: a furry-looking upturned pad.
      const c = through([[0.05, side * 0.16, -0.1], [0.24, side * 0.2, -0.06], [0.33, side * 0.19, 0.14], [0.3, side * 0.17, 0.3]]);
      m.add(sweep(c, (t) => 0.075 * (0.75 + 0.6 * Math.sin(Math.PI * clamp(t * 0.8 + 0.12))) * (1 - 0.35 * t), { steps: m.n(16, 8), round: m.n(14, 7), flat: () => 0.75, cap: 4 }), { a: "skin", b: "soft", mix: (s) => 0.8 * smooth(0.2, 0.9, s) });
    }
    // From the face forward and down, then round and round inwards.
    const [R, pitch] = [0.12 + 0.105 * turns, 0.105];
    const angle = turns * 2 * Math.PI;
    const curve = evenly((u) => {
      const g = Math.PI / 2 - u * angle;
      const r = R - ((u * angle) / (2 * Math.PI)) * pitch * 0.86;
      return [0.2 + r * Math.cos(g), 0, -0.04 - R + r * Math.sin(g)];
    }, 400);
    const joints = 28;
    // Laid out straight, a little bowed: each stretch turns back what the coil turned.
    const local = graph(Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const [p, q] = [frameAt(curve, Math.max(0.005, t - 0.02), [0, 1, 0]).d, frameAt(curve, Math.min(0.995, t + 0.02), [0, 1, 0]).d];
      const w = Math.min(0.995, t + 0.02) - Math.max(0.005, t - 0.02);
      return /** @type {[number, number]} */ ([t, Math.acos(clamp(p[0] * q[0] + p[2] * q[2], -1, 1)) / w]);
    }));
    const bend = chain(m, curve, { port: "uncoil", turn: (u) => -0.93 * local(u), joints, from: 0.02 });
    limberTube(m, curve, (t) => thick * lerp(1.15, 0.62, t) * (1 + 0.5 * bump(t, 0, 0.03)), { steps: m.n(130, 44), round: m.n(12, 6), side: [0, 1, 0], flat: () => 1.15, cap: 3 }, { a: "horn", b: "hornDark", mix: (s) => 0.25 + 0.6 * smooth(0.3, 1, s) }, bend);
  },
};
