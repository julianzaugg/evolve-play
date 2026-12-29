// @ts-check
// More eyes, drawn by code: the round eye's kin (a goat's bar, a stern brow, a heavy lid, a black bead) and the simple
// ones that are hardly eyes yet (a spot, a cup, a spider's cluster). The first look along x with z up, their ball 1 across, as
// the round eye rigblock does; the simple ones stand on the skin, x out of it and z ahead.

import { bump, clamp, dial, egg, lerp, relief, slab, smooth, surface, sweep, through, unit } from "./clay.js";
import { placed, sewn } from "./clay-kit.js";
import { LID, lens, lid, lidded } from "./eyes.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** A place over the ball: `a` round from the front corner (0) to the back one (pi), `e` up from straight ahead, `r` out. @param {number} a @param {number} e @param {number} r @returns {V3} */
const over = (a, e, r) => [r * Math.cos(e) * Math.sin(a), r * Math.cos(a), r * Math.sin(e) * Math.sin(a)];

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const ODD_EYES = {
  // A goat's: the pupil a wide level bar, thick lids folded back all round it.
  barEye(m, a, b) {
    const bar = dial(a, 0.07, 0.15, 0.3);
    const wide = dial(b, 0.42, 0.72, 0.98);
    lidded(m, {
      iris: 0.8, pupil: [0.56, bar], sharp: 0.35, upper: wide, lower: wide * 0.9, fat: 0.085,
      extra: (_s, q) => 0.05 * bump(q, 0.24, 0.07) + 0.035 * bump(q, 0.42, 0.06),
    });
  },

  // A mouse's or a bird's: a small black bead with a light in it, in a thin rim.
  beadEye(m, a, b) {
    const r = dial(a, 0.25, 0.34, 0.45);
    const rim = dial(b, 0.03, 0.05, 0.095);
    m.add(egg([-0.24, 0, 0], [0.36, 0.54, 0.54], m.n(12, 6), m.n(24, 11)), "skin");
    m.add(egg([0.06, 0, 0], [r * 0.95, r, r], m.n(16, 8), m.n(24, 11)), "pupil");
    m.add(lens(m, (t) => [0.1 * Math.cos(t * 2 * Math.PI) + 0.34, 0.1 * Math.sin(t * 2 * Math.PI) + 0.42], 0.001, 0), "sclera");
    // The lids: thin, tucked away until it blinks.
    const top = m.bone({ name: "lid.upper", pivot: [0.03, 0, 0], axis: [0, 1, 0], angle: 1.12, port: "blink" });
    const under = m.bone({ name: "lid.lower", pivot: [0.03, 0, 0], axis: [0, 1, 0], angle: -0.9, port: "blink" });
    for (const [up, bone] of /** @type {const} */ ([[1, top], [-1, under]])) {
      const s = lid(m, up * 1.02, rim * 1.3);
      for (let i = 0; i < s.position.length; i += 3) {
        s.position[i] = 0.05 + s.position[i] * r * 2.04;
        s.position[i + 1] *= r * 2.04;
        s.position[i + 2] *= r * 2.04;
      }
      m.add(s, LID, bone);
    }
    m.add(
      sewn(surface(m.n(28, 13), m.n(10, 6), (s, t) => {
        const [g, q] = [s * 2 * Math.PI, t * 2 * Math.PI];
        const w = r * 1.06 + rim * (0.5 + Math.cos(q));
        return [0.0 + rim * 1.1 * Math.sin(q), w * Math.cos(g), w * Math.sin(g)];
      })),
      { a: "skin", b: "soft", mix: () => 0.6 },
    );
  },

  // An eagle's: a heavy ridge of bone sloping down to the beak, so it always looks stern; the frown draws it lower still.
  browedEye(m, a, b) {
    const heavy = dial(a, 0.1, 0.17, 0.25);
    const slope = dial(b, 0.05, 0.42, 0.75);
    lidded(m, { iris: 0.6, pupil: [0.28, 0.28], upper: 0.6, lower: 0.5, fat: 0.095 });
    const brow = (/** @type {number} */ k) => {
      const drop = slope + 0.3 * k;
      // From low at the front corner to high behind; thickest over the front.
      const curve = through([0.1, 0.55, 1.1, 1.7, 2.3, 2.85].map((g, i) => over(g, 0.8 - 0.16 * k - drop * 0.55 * (1 - i / 2.5), 0.57 + 0.05 * Math.sin(g))));
      return sweep(curve, (t, g) => heavy * (0.32 + 0.95 * Math.sin(Math.PI * clamp(0.1 + 0.82 * t)) ** 0.7 * lerp(1.1, 0.7, t)) * (1 + 0.16 * bump(Math.cos(g), 1, 0.5)), { steps: m.n(30, 12), round: m.n(16, 8), side: [1, 0, 0], flat: () => 0.82, cap: 4 });
    };
    m.morph("frown", brow, { a: "skin", b: "soft", mix: (_s, t) => 0.35 * bump(t, 0, 0.12) });
  },

  // A tortoise's: a thick smooth lid over the top half of the eye, and a soft bag under it.
  sleepyEye(m, a, b) {
    const open = dial(a, -0.12, 0.08, 0.34);
    const bag = dial(b, 0.03, 0.085, 0.15);
    lidded(m, { iris: 0.6, pupil: [0.3, 0.3], upper: open, lower: 0.42, fat: 0.135 });
    // Two rolls under the eye, one inside the other.
    for (const [e, r, k] of [[-0.98, 0.575, 1], [-1.34, 0.56, 0.72]]) {
      const curve = through([0.32, 0.8, 1.3, 1.85, 2.35, 2.82].map((g) => over(g, e, r)));
      m.add(sweep(curve, (t) => bag * k * (0.25 + 0.85 * Math.sin(Math.PI * clamp(0.06 + 0.88 * t)) ** 0.8), { steps: m.n(24, 10), round: m.n(13, 7), side: [1, 0, 0], cap: 4 }), { a: "skin", b: "soft", mix: () => 0.5 });
    }
  },

  // The first eye of all: a dark patch lying flush in the skin, with a raised rim.
  eyespot(m, a, b) {
    const r = dial(a, 0.26, 0.38, 0.52);
    const rim = dial(b, 0.03, 0.06, 0.11);
    // Not quite round, as a patch of pigment is not.
    const at = (/** @type {number} */ k, /** @type {number} */ g, /** @type {number} */ x) => {
      const w = r * k * (1 + 0.035 * Math.sin(3 * g + 0.6));
      return /** @type {V3} */ ([x, w * Math.cos(g), w * 1.12 * Math.sin(g)]);
    };
    m.add(slab(m.n(7, 4), m.n(30, 14), (q, t, h) => at(q * 1.03, t * 2 * Math.PI, 0.09 + 0.04 * h * Math.sqrt(Math.max(0, 1 - 0.7 * q * q))), 1), { a: "pupil", b: "facet", mix: (q, t) => 0.55 * smooth(1, 0.2, q) * (0.55 + 0.45 * Math.cos(t * 2 * Math.PI * 9)) });
    const line = through([[0.9, 0, 0.06], [0.96, 0, 0.11], [1.08, 0, 0.11 + rim], [1.24, 0, 0.09 + rim * 0.55], [1.5, 0, -0.06]]);
    m.add(
      surface(m.n(14, 7), m.n(34, 15), (s, t) => at(line(s)[0], t * 2 * Math.PI, line(s)[2])),
      { a: "soft", b: "skin", mix: (s) => smooth(0.45, 0.9, s) },
    );
  },

  // A limpet's cup, or drawn in to a nautilus's pinhole: a pit in a mound, dark at the bottom.
  cupEye(m, a, b) {
    const open = dial(a, 0.06, 0.25, 0.4);
    const high = dial(b, 0.2, 0.32, 0.5);
    const R = 0.46;
    /** Up the mound, over the lip, down the wall and across the floor: `[out, up]`. */
    const line = through([[R * 1.1, 0, -0.08], [R * 0.97, 0, high * 0.35], [lerp(open, R, 0.52), 0, high * 0.88], [open + 0.055, 0, high * 1.02], [open + 0.004, 0, high * 0.9], [Math.max(open * 1.03, 0.14), 0, high * 0.68], [Math.max(open * 0.95, 0.16), 0, high * 0.42], [0.0, 0, high * 0.36]]);
    m.add(
      surface(m.n(36, 16), m.n(34, 15), (s, t) => {
        const [w, , x] = line(s);
        const g = t * 2 * Math.PI;
        return [x, w * Math.cos(g), w * 1.08 * Math.sin(g)];
      }, { last: true }),
      { a: "skin", b: "soft", mix: (s) => 0.85 * bump(s, 0.42, 0.14), lined: { from: 0.5, coat: { a: "gum", b: "pupil", mix: (s) => smooth(0.5, 0.68, s) } } },
    );
  },

  // A jumping spider's: two great beads side by side and small ones round them on a furry-browed bump.
  eyeCluster(m, a, b) {
    const big = dial(a, 0.16, 0.225, 0.29);
    const small = Math.round(dial(b, 1, 3, 5));
    const bump0 = /** @type {V3} */ ([0.3, 0.52, 0.42]);
    m.add(relief(egg([0, 0, 0], bump0, m.n(18, 9), m.n(32, 13)), (p) => -0.045 * bump(p[1], 0, 0.05) * smooth(0, 0.2, p[2])), { a: "skin", b: "crease", mix: (_s, _t, p) => 0.35 * smooth(0.05, 0.3, p[2]) });
    /** A bead in its rim, set in the bump facing one way. @param {V3} dir @param {number} r */
    const bead = (dir, r) => {
      const d = unit(dir);
      // Where that way comes out of the bump.
      const k = 1 / Math.hypot(d[0] / bump0[0], d[1] / bump0[1], d[2] / bump0[2]);
      const at = /** @type {V3} */ (d.map((x) => x * (k - 0.28 * r)));
      const to = placed(at, d, [1, 0, 0]);
      const ball = egg([0, 0, 0], [r, r, r], m.n(13, 7), m.n(20, 10));
      const ring = sewn(surface(m.n(22, 11), m.n(8, 5), (s, t) => {
        const [g, q] = [s * 2 * Math.PI, t * 2 * Math.PI];
        const w = r * (1.0 + 0.15 * Math.cos(q));
        return to([r * (0.24 + 0.16 * Math.sin(q)), w * Math.cos(g), w * Math.sin(g)]);
      }));
      for (let i = 0; i < ball.position.length; i += 3) ball.position.splice(i, 3, ...to([ball.position[i], ball.position[i + 1], ball.position[i + 2]]));
      m.pair(ball, { a: "pupil", b: "iris", mix: (_s, _t, p) => 0.5 * smooth(0.55, 0.95, ((p[0] - at[0]) * d[0] + (Math.abs(p[1]) - Math.abs(at[1])) * Math.abs(d[1]) + (p[2] - at[2]) * d[2]) / r) * smooth(1.02, 0.97, ((p[0] - at[0]) * d[0] + (Math.abs(p[1]) - Math.abs(at[1])) * Math.abs(d[1]) + (p[2] - at[2]) * d[2]) / r) });
      m.pair(ring, { a: "skin", b: "soft", mix: () => 0.7 });
    };
    bead([0.42, big * 1.18 / 0.42, 0.9], big);
    const round = /** @type {[number, number, number][]} */ ([[0.75, 0.95, 0.42], [1, 0.42, 0.42], [0.35, 1, 0.12], [1, 0.2, -0.1], [0.7, 0.8, -0.35]]);
    for (const [x, y, z] of round.slice(0, small)) bead([x, y, z], big * lerp(0.5, 0.36, small / 5));
  },
};
