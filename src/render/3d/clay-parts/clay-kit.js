// @ts-check
// Pieces many parts are made of, over the toolkit (clay.js): a value drawn through marks, a surface sewn shut along its
// seams, a pointed tooth or claw. Pure, as the toolkit is.

import { add, bump, cross, dot, lerp, sweep, unit } from "./clay.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").Shape} Shape */
/** @typedef {import("./clay.js").V3} V3 */

/** A smooth value through marks `[where, value]`, level beyond them, and never past a mark between two. @param {[number, number][]} marks in order @returns {(x: number) => number} */
export function graph(marks) {
  const n = marks.length;
  const slope = marks.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const a = (marks[i][1] - marks[i - 1][1]) / (marks[i][0] - marks[i - 1][0]);
    const b = (marks[i + 1][1] - marks[i][1]) / (marks[i + 1][0] - marks[i][0]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    if (x <= marks[0][0]) return marks[0][1];
    if (x >= marks[n - 1][0]) return marks[n - 1][1];
    let i = 0;
    while (marks[i + 1][0] < x) i++;
    const [[x0, y0], [x1, y1]] = [marks[i], marks[i + 1]];
    const w = x1 - x0;
    const t = (x - x0) / w;
    const [t2, t3] = [t * t, t * t * t];
    return y0 * (2 * t3 - 3 * t2 + 1) + y1 * (3 * t2 - 2 * t3) + w * (slope[i] * (t3 - 2 * t2 + t) + slope[i + 1] * (t3 - t2));
  };
}

/** The same surface with the points that lie on one another made one, and what that leaves flat dropped. @param {Shape} s @returns {Shape} */
export function sewn(s) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Shape} */
  const out = { position: [], index: [], at: [] };
  const to = [];
  for (let v = 0; v < s.position.length / 3; v++) {
    const p = s.position.slice(v * 3, v * 3 + 3);
    const key = p.map((x) => Math.round(x * 1e5) + 0).join();
    let i = seen.get(key);
    if (i === undefined) {
      i = seen.size;
      seen.set(key, i);
      out.position.push(...p);
      out.at.push(s.at[v * 2], s.at[v * 2 + 1]);
    }
    to.push(i);
  }
  for (let i = 0; i < s.index.length; i += 3) {
    const [a, b, c] = [to[s.index[i]], to[s.index[i + 1]], to[s.index[i + 2]]];
    if (a !== b && b !== c && c !== a) out.index.push(a, b, c);
  }
  return out;
}

/**
 * A pointed cone that bends as it goes: a tooth, a fang, a claw.
 * @param {Clay} m
 * @param {V3} root @param {V3} dir the way it sets out @param {V3} bend the way its point leans, square to `dir` or nearly
 * @param {{ long: number, thick: number, curl?: number, flat?: number, blunt?: number, steps?: number, round?: number }} o `curl` how far the point is carried over, of its length;
 *   `flat` its thickness across the bend against along it; `blunt` 0 a needle, 1 a peg
 * @returns {Shape}
 */
export function spike(m, root, dir, bend, { long, thick, curl = 0.2, flat = 1, blunt = 0.3, steps = 7, round = 10 }) {
  const d = unit(dir);
  const b = unit(add(bend, d, -dot(bend, d)));
  const at = (/** @type {number} */ t) => add(add(root, d, long * t * (1 - 0.25 * curl * t)), b, long * curl * t * t);
  const tip = lerp(0.08, 0.45, blunt);
  // Plump near the root and drawn in to the point; a blunt one stays full almost to its end.
  return sweep(at, (t) => thick * ((1 - tip) * lerp((1 - t) ** 0.8, 1 - t ** 2.8, blunt) + tip) * (1 + 0.1 * bump(t, 0.12, 0.14)), { steps: m.n(steps, 3), round: m.n(round, 5), side: b, flat: () => flat, cap: m.fine > 0.6 ? 3 : 2 });
}

/** Moves points laid about the origin (long in x, up in z) to a place: x along `dir`, z as near `up` as may be. @param {V3} at @param {V3} dir @param {V3} up @param {number} [size] */
export function placed(at, dir, up, size = 1) {
  const x = unit(dir);
  const z = unit(add(up, x, -dot(up, x)));
  const y = cross(z, x);
  return (/** @type {V3} */ p) => add(add(add(at, x, p[0] * size), y, p[1] * size), z, p[2] * size);
}
