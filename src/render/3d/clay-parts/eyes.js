// @ts-check
// Eyes, drawn by code (clay.js). An eye looks along x with z up, its ball 1 across and centred on the origin, as the
// round eye rigblock is; the stalked eye stands on the skin instead, x out of it and looking ahead (z).

import { Clay, add, bump, clamp, cross, dial, egg, lerp, slab, smooth, surface, sweep, through, unit } from "./clay.js";
import { cuff } from "./horns.js";

/** @typedef {import("./clay.js").V3} V3 */

/** A thin lens lying on a ball. @param {Clay} m @param {(t: number) => [number, number]} edge its outline round, as angles left and up of straight ahead @param {number} r @param {number} thick */
export const lens = (m, edge, r, thick) =>
  slab(m.n(6, 3), m.n(36, 14), (q, t, side) => {
    const [y, z] = edge(t);
    const v = unit([Math.cos(Math.hypot(y, z) * q), Math.sin(y * q), Math.sin(z * q)]);
    const k = r + side * thick * Math.sqrt(1 - 0.4 * q * q);
    return [v[0] * k, v[1] * k, v[2] * k];
  }, 2);

/**
 * The ball with its iris and pupil.
 * @param {Clay} m @param {number} iris the iris's half angle @param {[number, number]} pupil the pupil's half angles, across and up @param {number} [sharp] over 1 a pupil pointed at its ends
 * @param {number} [bone]
 */
export function ball(m, iris, pupil, sharp = 1, bone = 0) {
  m.add(egg([0, 0, 0], [0.5, 0.5, 0.5], m.n(16, 8), m.n(26, 12)), "sclera", bone);
  m.add(lens(m, (t) => [iris * Math.cos(t * 2 * Math.PI), iris * Math.sin(t * 2 * Math.PI)], 0.497, 0.012), { a: "iris", b: "pupil", mix: (r, t) => 0.75 * smooth(0.78, 1, r) + 0.22 * smooth(0.95, 0.3, r) * (0.5 + 0.5 * Math.cos(t * 2 * Math.PI * 17)) }, bone);
  const across = (/** @type {number} */ t) => Math.sign(Math.cos(t * 2 * Math.PI)) * Math.abs(Math.cos(t * 2 * Math.PI)) ** sharp;
  m.add(lens(m, (t) => [pupil[0] * across(t), pupil[1] * Math.sin(t * 2 * Math.PI)], 0.502, 0.016), "pupil", bone);
}

/**
 * A lid: a thick shell of skin over the ball that turns about the eye's corners, its edge rolled.
 * @param {Clay} m @param {number} edge how far up its edge is, straight ahead, radians (below 0 for a lower lid) @param {number} fat @param {(s: number, q: number) => number} [extra] more thickness, by the way from corner to corner and back from the edge
 */
export function lid(m, edge, fat, extra = () => 0) {
  const up = Math.sign(edge);
  const from = Math.abs(edge);
  // Far enough back that a wide eye's lid still covers the ball when it comes down.
  const to = 2.25 + 0.75 * from;
  const inner = 0.507;
  return surface(m.n(26, 10), m.n(22, 10), (s, t) => {
    const g = t * 2 * Math.PI;
    // Round the lid's section: forward along its outside, over its rolled edge, back along the ball.
    const q = 0.5 - 0.5 * Math.sign(Math.cos(g)) * Math.abs(Math.cos(g)) ** 0.55;
    const h = 0.5 + 0.5 * Math.sign(Math.sin(g)) * Math.abs(Math.sin(g)) ** 0.6;
    const corner = Math.sin(Math.PI * clamp(s, 0.0, 1));
    const thick = fat * (0.8 + 0.75 * bump(q, 0.05, 0.09)) * (0.55 + 0.45 * corner ** 0.5) + extra(s, q) * corner;
    const r = inner + (s === 0 || s === 1 ? 0.5 : h) * thick;
    const e = up * lerp(from, to, q ** 1.15);
    const a = lerp(0.1, Math.PI - 0.1, s);
    return [r * Math.cos(e) * Math.sin(a), r * Math.cos(a), r * Math.sin(e) * Math.sin(a)];
  }, { first: true, last: true });
}
/** Skin, paler along the rolled edge. @type {import("./clay.js").Coat} */
export const LID = { a: "skin", b: "soft", mix: (_s, t) => 0.85 * smooth(0.13, 0.02, Math.min(t, 1 - t)) };

/** A ball, its two lids and the flesh behind them. @param {Clay} m @param {{ iris: number, pupil: [number, number], sharp?: number, upper: number, lower: number, fat: number, extra?: (s: number, q: number) => number }} o */
export function lidded(m, { iris, pupil, sharp, upper, lower, fat, extra }) {
  const top = m.bone({ name: "lid.upper", pivot: [0, 0, 0], axis: [0, 1, 0], angle: upper + 0.12, port: "blink" });
  const under = m.bone({ name: "lid.lower", pivot: [0, 0, 0], axis: [0, 1, 0], angle: -(lower - 0.14), port: "blink" });
  ball(m, iris, pupil, sharp);
  m.add(egg([-0.17, 0, 0], [0.42, 0.56, 0.55], m.n(12, 6), m.n(22, 10)), "skin");
  m.add(lid(m, upper, fat, extra), LID, top);
  m.add(lid(m, -lower, fat * 0.85), LID, under);
}

/**
 * A ball of six-sided cells: each a corner of a ball of triangles, drawn as a raised pane.
 * @param {number} f how many cells along each side of the ball's twenty faces
 * @returns {{ middle: V3, corners: V3[] }[]}
 */
function cells(f) {
  const g = (1 + Math.sqrt(5)) / 2;
  const v = /** @type {V3[]} */ ([[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]]);
  const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  /** @type {Map<string, { middle: V3, corners: V3[] }>} */
  const out = new Map();
  const at = (/** @type {V3} */ p) => {
    const u = unit(p);
    const k = u.map((x) => (Math.round(x * 1e4) + 0).toString()).join();
    let c = out.get(k);
    if (!c) out.set(k, (c = { middle: u, corners: [] }));
    return c;
  };
  for (const [a, b, c] of faces) {
    const p = (/** @type {number} */ i, /** @type {number} */ j) => /** @type {V3} */ ([0, 1, 2].map((k) => (v[a][k] * (f - i - j) + v[b][k] * i + v[c][k] * j) / f));
    for (let i = 0; i < f; i++) {
      for (let j = 0; i + j < f; j++) {
        const tris = [[p(i, j), p(i + 1, j), p(i, j + 1)]];
        if (i + j < f - 1) tris.push([p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]);
        for (const t of tris) {
          const u = t.map(unit);
          const mid = unit(add(add(u[0], u[1]), u[2]));
          for (const q of t) at(q).corners.push(mid);
        }
      }
    }
  }
  for (const c of out.values()) {
    const x = unit(cross(Math.abs(c.middle[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], c.middle));
    const y = cross(c.middle, x);
    const turn = (/** @type {V3} */ q) => Math.atan2(q[0] * y[0] + q[1] * y[1] + q[2] * y[2], q[0] * x[0] + q[1] * x[1] + q[2] * x[2]);
    c.corners.sort((p, q) => turn(p) - turn(q));
  }
  return [...out.values()];
}

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const EYES = {
  roundEye(m, a, b) {
    const wide = dial(a, 0.32, 0.72, 1.02);
    const iris = dial(b, 0.42, 0.62, 0.82);
    lidded(m, { iris, pupil: [iris * 0.5, iris * 0.5], upper: wide, lower: wide * 0.86, fat: 0.085 });
  },
  slitEye(m, a, b) {
    const slit = dial(a, 0.035, 0.1, 0.3);
    const brow = dial(b, 0, 0.09, 0.2);
    lidded(m, {
      iris: 0.86, pupil: [slit, 0.62], sharp: 1.5, upper: 0.52, lower: 0.62, fat: 0.075,
      // A hard ridge over the eye, higher towards the front corner, and folds behind the edge.
      extra: (s, q) => brow * bump(q, 0.2, 0.1) * (1.25 - 0.7 * s) + 0.03 * Math.max(0, Math.sin(q * 26)) * smooth(0.3, 0.42, q) * smooth(0.75, 0.6, q),
    });
    // Beads of horn along the brow, riding on the lid.
    for (let k = 0; k < 5; k++) {
      const a2 = lerp(0.62, 2.2, k / 4);
      const e = 0.98;
      const r = 0.56 + brow * 0.95 * (1.25 - (0.7 * a2) / Math.PI);
      const size = (1.15 - 0.1 * k) * (0.7 + 2.6 * brow);
      m.add(egg([r * Math.cos(e) * Math.sin(a2), r * Math.cos(a2), r * Math.sin(e) * Math.sin(a2)], [0.055 * size, 0.078 * size, 0.055 * size], m.n(8, 5), m.n(12, 6)), { a: "hornDark", b: "horn", mix: () => 0.6 }, 1);
    }
  },
  compoundEye(m, a, b) {
    const deep = dial(a, 0.62, 0.95, 1.45);
    const f = Math.max(3, Math.round(dial(b, 4, 6, 9) * m.fine ** 0.6));
    /** @type {import("./clay.js").Shape} */
    const shape = { position: [], index: [], at: [] };
    /** @type {Map<string, number>} */
    const seam = new Map();
    const lay = (/** @type {V3} */ u, /** @type {number} */ r, /** @type {number} */ s) => {
      shape.position.push(u[0] * r * (u[0] > 0 ? deep : 0.8), u[1] * r, u[2] * r * 1.12);
      shape.at.push(s, 0);
      return shape.position.length / 3 - 1;
    };
    for (const c of cells(f)) {
      if (c.middle[0] < -0.3) continue;
      const n = c.corners.length;
      const top = lay(c.middle, 0.51, 1);
      const inner = c.corners.map((q) => lay(unit(add(/** @type {V3} */ (c.middle.map((x) => x * 0.34)), q, 0.66)), 0.506, 0.9));
      const outer = c.corners.map((q) => {
        const k = q.map((x) => Math.round(x * 1e4)).join();
        let i = seam.get(k);
        if (i === undefined) seam.set(k, (i = lay(q, 0.482, 0)));
        return i;
      });
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        shape.index.push(top, inner[i], inner[j], inner[i], outer[i], outer[j], inner[i], outer[j], inner[j]);
      }
    }
    m.add(shape, { a: "pupil", b: "facet", mix: (s) => s });
    // The skin's rim round it.
    m.add(
      surface(m.n(34, 14), m.n(14, 7), (s, t) => {
        const g = s * 2 * Math.PI;
        const q = t * 2 * Math.PI;
        const r = 0.5 + 0.085 * Math.cos(q);
        return [-0.05 + 0.1 * Math.sin(q) - 0.02 * Math.cos(2 * g), r * Math.cos(g), r * 1.12 * Math.sin(g)];
      }),
      { a: "skin", b: "soft", mix: (_s, t) => 0.8 * bump(t, 0.25, 0.2) },
    );
    m.add(egg([-0.25, 0, 0], [0.24, 0.55, 0.61], m.n(10, 6), m.n(20, 10)), "skin");
  },
  stalkedEye(m, a, b) {
    const l = dial(a, 0.35, 0.85, 1.5);
    const size = dial(b, 0.36, 0.5, 0.72);
    cuff(m, 0.165, 0.165, 0.09);
    const curve = through([[-0.08, 0, 0], [0.32 * l, 0, -0.1 * l], [0.68 * l, 0, -0.08 * l], [l, 0, 0.02]]);
    const n = Math.max(4, Math.round(l * 9));
    // Rolls of loose skin that thin towards the eye.
    m.add(sweep(curve, (t) => lerp(0.17, 0.105, smooth(0, 0.9, t)) * (0.86 + 0.24 * Math.abs(Math.sin(Math.PI * t * n)) ** 0.7), { steps: m.n(n * 7), round: m.n(18, 8), cap: 2 }), { a: "skin", b: "crease", mix: (s) => 0.6 * bump(Math.abs(Math.sin(Math.PI * s * n)), 0, 0.35) });
    const eye = new Clay(m.fine);
    lidded(eye, { iris: 0.62, pupil: [0.3, 0.3], upper: 0.6, lower: 0.62, fat: 0.085 });
    // It looks ahead: its x goes along z and its up out of the skin.
    m.join(eye, [l + size * 0.4, 0, 0.04 + size * 0.08], [[0, 0, 1], [0, -1, 0], [1, 0, 0]], size);
  },
};
