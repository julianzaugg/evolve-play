// @ts-check
// Tentacles, drawn by code: a boneless arm of flesh on a chain of bones, with rows of suckers, a club, a coil, a whip or a
// soft round tip. Each stands with x out of the skin and z ahead, its underside behind; `curl` rolls it up towards that side.
// Drawn `straight`, it lies along x with no bones of its own and no foot, to be laid along a limb's (clay-limb.js).

import { bump, clamp, dial, egg, evenly, lerp, moved, relief, smooth, sub, surface, sweep, through } from "./clay.js";
import { chain, frameAt, limberTube } from "./clay-chain.js";
import { graph, placed } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** @type {V3} */
const SIDE = [0, 1, 0];
/** The way its underside faces at a place: square to the curve, on the inside of its curl all the way to the tip. @param {(t: number) => V3} curve @param {number} t */
const under = (curve, t) => {
  const f = frameAt(curve, t, SIDE);
  return { p: f.p, d: f.d, left: f.u, down: /** @type {V3} */ ([-f.w[0], -f.w[1], -f.w[2]]) };
};

/**
 * What it is drawn along, and how its flesh follows its bones: as it stands by itself; or straight and as long, with none,
 * each point then saying how far along it goes with (a sucker or a round tip goes with one place, whole).
 * @param {Clay} m @param {boolean} straight @param {(t: number) => V3} curve @param {Parameters<typeof chain>[2]} bones
 * @returns {{ curve: (t: number) => V3, bend: (t: number) => [number, number] }}
 */
function laid(m, straight, curve, bones) {
  if (!straight) return { curve, bend: chain(m, curve, bones) };
  let long = 0;
  for (let i = 0; i < 160; i++) long += Math.hypot(...sub(curve((i + 1) / 160), curve(i / 160)));
  return { curve: (t) => [t * long, 0, 0], bend: (t) => [0, t * long] };
}

/** How many rows of a limb's rounded root. */
const ROOT = 6;
/**
 * The flesh of one: `limberTube`; or, straight, with its root rounded off behind its first joint, so that it turns in the
 * shoulder as a ball does.
 * @param {Clay} m @param {boolean} straight @param {(t: number) => V3} curve @param {(t: number) => number} radius
 * @param {NonNullable<Parameters<typeof sweep>[2]>} shape @param {import("./clay.js").Coat} coat @param {(t: number) => [number, number]} bend
 */
function flesh(m, straight, curve, radius, shape, coat, bend) {
  if (!straight) return limberTube(m, curve, radius, shape, coat, bend);
  const long = curve(1)[0];
  const r = radius(0);
  const all = long + r;
  const q = r / all;
  const on = (/** @type {number} */ s) => clamp((s - q) / (1 - q));
  const steps = (shape.steps ?? 24) + ROOT;
  const k = ROOT / steps;
  const { mix = () => 0 } = coat;
  limberTube(m, (s) => [s * all - r, 0, 0], (s) => (s < q ? r * Math.sqrt(Math.max(0, 1 - (1 - s / q) ** 2)) : radius(on(s))), {
    ...shape, steps, flat: (s) => (shape.flat ? shape.flat(on(s)) : 1), spread: (u) => (u < k ? q * (1 - Math.cos(((u / k) * Math.PI) / 2)) : lerp(q, 1, (u - k) / (1 - k))),
  }, { ...coat, mix: (s, t, p) => mix(on(s), t, p) }, (s) => bend(on(s)));
}

/** One sucker: a fat rim round a dark cup, on a short foot. @param {Clay} m @param {V3} at @param {V3} out @param {V3} d @param {number} r @param {(p: V3) => [number, number]} bend */
function sucker(m, at, out, d, r, bend) {
  const line = through([[-0.5, 0, 0.62], [0.0, 0, 0.74], [0.32, 0, 1.0], [0.62, 0, 0.92], [0.6, 0, 0.62], [0.3, 0, 0.42], [0.16, 0, 0.0]]);
  m.add(
    moved(surface(m.n(9, 6), m.n(13, 7), (s, t) => {
      const [x, , w] = line(s);
      const g = t * 2 * Math.PI;
      return s === 1 ? [x, 0, 0] : s === 0 ? [x, 0, 0] : [x, w * Math.cos(g), w * Math.sin(g)];
    }, { first: true, last: true }), placed(at, out, d, r)),
    { a: "soft", b: "gum", mix: (s) => 0.3 + 0.65 * smooth(0.68, 0.85, s) },
    bend,
  );
}

/** The flesh, thick at the root, with a spread foot where it stands by itself. @param {boolean} straight @param {number} root @param {number} tip @param {number} [power] */
const taper = (straight, root, tip, power = 0.85) => (/** @type {number} */ t) => lerp(root, tip, t ** power) + (straight ? 0 : 0.4 * root * (1 - smooth(0, 0.12, t)));

/** @type {Record<string, (m: Clay, a: number, b: number, straight?: boolean) => void>} */
export const TENTACLES = {
  // An octopus's: thick, bowed, its end curling, two rows of suckers down the underside.
  suckerTentacle(m, a, b, straight = false) {
    const long = dial(a, 0.9, 1.35, 1.95);
    const size = dial(b, 0.7, 1, 1.35);
    const own = through([[-0.08, 0, 0], [0.28 * long, 0, 0.07], [0.6 * long, 0, 0.03], [0.84 * long, 0, -0.13], [0.93 * long, 0, -0.32], [0.84 * long, 0, -0.42], [0.76 * long, 0, -0.35]]);
    const { curve, bend } = laid(m, straight, own, { port: "curl", turn: (u) => 0.5 + 3.6 * u, joints: 14 });
    const r = taper(straight, 0.15, 0.022);
    flesh(m, straight, curve, r, { steps: m.n(50, 22), round: m.n(16, 8), side: SIDE, cap: 4 }, { a: "skin", b: "gum", mix: (s, t) => 0.55 * bump(t, SUCK, 0.13) * smooth(0.03, 0.14, s) }, bend);
    const n = m.fine > 0.4 ? 13 : 7;
    for (let k = 0; k < n; k++) {
      const t = 0.1 + 0.84 * (k / (n - 1)) ** 0.9;
      const f = under(curve, t);
      for (const side of [1, -1]) {
        const c = r(t);
        const s = c * 0.44 * size;
        const out = /** @type {V3} */ (f.down.map((x, i) => x * 0.86 + f.left[i] * side * 0.52));
        sucker(m, /** @type {V3} */ (f.p.map((x, i) => x + out[i] * c * 0.92)), out, f.d, s, () => bend(t));
      }
    }
  },

  // A squid's feeding arm: a long smooth stalk, and a leaf of a club crowded with suckers.
  clubTentacle(m, a, b, straight = false) {
    const long = dial(a, 1.0, 1.55, 2.2);
    const club = dial(b, 0.11, 0.165, 0.24);
    const own = through([[-0.08, 0, 0], [0.3 * long, 0, 0.09], [0.62 * long, 0, 0.05], [0.82 * long, 0, -0.08], [long, 0, -0.24]]);
    const from = 0.7;
    const { curve, bend } = laid(m, straight, own, { port: "curl", turn: (u) => 0.4 + 2.6 * u, joints: 12 });
    const wide = graph([[0, 0.085], [from - 0.06, 0.04], [from, 0.048], [from + 0.13, club], [0.93, club * 0.62], [1, 0.02]]);
    const r = (/** @type {number} */ t) => wide(t) + (straight ? 0 : 0.06 * (1 - smooth(0, 0.1, t)));
    const flat = (/** @type {number} */ t) => lerp(1, 0.36, smooth(from - 0.02, from + 0.1, t));
    flesh(m, straight, curve, r, { steps: m.n(56, 24), round: m.n(18, 9), side: SIDE, flat, cap: 4 }, { a: "skin", b: "gum", mix: (s, t) => 0.6 * smooth(from, from + 0.08, s) * bump(t, SUCK, 0.2) }, bend);
    const rows = m.fine > 0.4 ? 7 : 4;
    for (let k = 0; k < rows; k++) {
      const t = lerp(from + 0.05, 0.965, k / (rows - 1));
      const f = under(curve, t);
      const w = r(t);
      for (const u of [-0.72, -0.25, 0.25, 0.72]) {
        const h = w * flat(t) * Math.sqrt(1 - u * u);
        const s = w * lerp(0.23, 0.17, Math.abs(u));
        sucker(m, /** @type {V3} */ (f.p.map((x, i) => x + f.left[i] * u * w + f.down[i] * h * 0.9)), f.down, f.d, s, () => bend(t));
      }
    }
  },

  // Nothing but a long thin lash.
  whipTentacle(m, a, b, straight = false) {
    const long = dial(a, 1.1, 1.8, 2.7);
    const thick = dial(b, 0.055, 0.08, 0.115);
    const own = through([[-0.08, 0, 0], [0.25 * long, 0, 0.1 * long], [0.5 * long, 0, 0.08 * long], [0.76 * long, 0, -0.05 * long], [long, 0, -0.02 * long]]);
    const { curve, bend } = laid(m, straight, own, { port: "curl", turn: (u) => 0.4 + 5.2 * u * u, joints: 14 });
    const n = 22;
    flesh(m, straight, curve, (t) => taper(straight, thick, 0.009, 0.7)(t) * (1 - 0.08 * bump(Math.abs(Math.sin(Math.PI * t * n)), 0, 0.3)), { steps: m.n(76, 28), round: m.n(12, 7), side: SIDE, cap: 2 }, { a: "skin", b: "soft", mix: (s) => 0.85 * smooth(0.15, 0.9, s) }, bend);
  },

  // The octopus's flesh with no suckers and its end wound tight, as a chameleon's tail or a sea horse's; it unwinds to reach.
  coilTentacle(m, a, b, straight = false) {
    const turns = dial(a, 0.9, 1.7, 2.5);
    const thick = dial(b, 0.1, 0.135, 0.175);
    const [stalk, R] = [0.5, 0.17 + 0.095 * turns];
    const wound = turns * 2 * Math.PI;
    const own = evenly((u) => {
      if (u < 0.3) return [lerp(-0.08, stalk, u / 0.3), 0, 0.07 * Math.sin((Math.PI * u) / 0.3)];
      const q = (u - 0.3) / 0.7;
      const g = q * wound;
      const r = R * (1 - 0.86 * q ** 0.9);
      // Over the top and back, winding in.
      return [stalk + r * Math.sin(g), 0, -R + r * Math.cos(g)];
    }, 320);
    const joints = 24;
    const turn = (/** @type {number} */ u) => {
      const [p, q] = [frameAt(own, clamp(u - 0.025, 0.005, 0.995), SIDE).d, frameAt(own, clamp(u + 0.025, 0.005, 0.995), SIDE).d];
      return -0.8 * Math.sign(q[0] * p[2] - q[2] * p[0]) * Math.acos(clamp(p[0] * q[0] + p[2] * q[2], -1, 1)) / 0.05;
    };
    const { curve, bend } = laid(m, straight, own, { port: "uncoil", turn, joints, from: 0.02 });
    const n = 26;
    flesh(m, straight, curve, (t) => taper(straight, thick, 0.024, 0.8)(t) * (1 - 0.09 * bump(Math.abs(Math.sin(Math.PI * t * n)), 0, 0.3)), { steps: m.n(110, 42), round: m.n(14, 7), side: SIDE, cap: 4 }, { a: "skin", b: "soft", mix: (s, t) => 0.75 * bump(t, SUCK, 0.16) + 0.3 * smooth(0.5, 1, s) }, bend);
  },

  // A snail's or an anemone's: a soft short stalk with a round wet tip that feels.
  feelerTentacle(m, a, b, straight = false) {
    const long = dial(a, 0.4, 0.72, 1.15);
    const tip = dial(b, 0.075, 0.115, 0.17);
    const own = through([[-0.08, 0, 0], [0.35 * long, 0, -0.02], [0.72 * long, 0, 0.04], [long, 0, 0.15]]);
    const { curve, bend } = laid(m, straight, own, { port: "curl", turn: () => 2.1, joints: 7 });
    flesh(m, straight, curve, (t) => taper(straight, 0.1, 0.052)(t) * (1 - 0.07 * bump(Math.abs(Math.sin(Math.PI * t * 7)), 0, 0.35) * smooth(0.95, 0.8, t)), { steps: m.n(38, 16), round: m.n(15, 8), side: SIDE, cap: 2 }, { a: "skin", b: "soft", mix: (s) => 0.7 * smooth(0.3, 1, s) }, bend);
    const f = frameAt(curve, 0.999, SIDE);
    m.add(moved(relief(egg([0, 0, 0], [tip * 1.08, tip, tip], m.n(14, 7), m.n(20, 10)), (p) => -0.1 * tip * bump(p[0] / tip, 0.86, 0.14)), placed([f.p[0] + f.d[0] * tip * 0.6, 0, f.p[2] + f.d[2] * tip * 0.6], f.d, f.u)), { a: "gum", b: "soft", mix: () => 0.4 }, () => bend(1));
  },
};

/** Where round a tentacle its underside is (a share of the way from its left side). */
const SUCK = 0.75;
