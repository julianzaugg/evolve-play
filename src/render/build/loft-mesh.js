// @ts-check
// The mesh of a solid described by its sections (src/core/build/loft.js), in the solid's own space.

import * as THREE from "three";
import { floorAt, reachAt, sectionAt } from "../../core/build/loft.js";

/** @typedef {import("../../core/build/loft.js").Loft} Loft */
/** @typedef {import("../../core/build/loft.js").LoftForm} LoftForm */

/** Where along the run the rings go: close together where an end rounds over. @param {Loft} loft @param {number} fine */
function ringsOf(loft, fine) {
  const cap = Math.max(4, Math.round(7 * fine));
  const body = Math.max(3, Math.round(14 * fine));
  const [a] = loft.tail;
  const b = 1 - loft.nose[0];
  /** @type {number[]} */
  const out = [];
  for (let i = 0; i < cap; i++) out.push(a * (1 - Math.cos((i / cap) * (Math.PI / 2))));
  if (b > a) for (let i = 0; i <= body; i++) out.push(a + ((b - a) * i) / body);
  else out.push(a);
  for (let i = cap - 1; i >= 0; i--) out.push(1 - loft.nose[0] * (1 - Math.cos((i / cap) * (Math.PI / 2))));
  // A tub's end walls stand between rings of their own.
  if (loft.carve?.kind === "tub") {
    const { from, to } = loft.carve;
    for (const t of [from, from + 0.01, from + 0.02, from + 0.03, to - 0.03, to - 0.02, to - 0.01, to]) out.push(t);
    out.sort((p, q) => p - q);
  }
  return out;
}

/** Shares of the way down a tub's wall, and across its floor from the right: close together at the corners. */
const WALL = [0, 0.12, 0.88];
const FLOOR = [1, 0.97, 0.6, 0.2, -0.2, -0.6, -0.97, -1];
const INSIDE = 2 * WALL.length + FLOOR.length;

/**
 * The outline of a tub at a step of the run, as [side, high] pairs: round the outside from the left rim under it to the
 * right, down the wall, over the floor and up again.
 * @param {import("../../core/build/loft.js").Carve & { kind: "tub" }} tub @param {import("../../core/build/loft.js").Section} s @param {number} t @param {number} round
 * @returns {[number, number][]}
 */
function tubOutline(tub, s, t, round) {
  const n = s.square;
  const rim = Math.acos(Math.pow(1 - tub.wall, n / 2));
  const outside = round - INSIDE;
  /** @type {[number, number][]} */
  const out = [];
  for (let j = 0; j < outside; j++) {
    const u = Math.PI - rim + ((Math.PI + 2 * rim) * j) / (outside - 1);
    const [c, k] = [Math.cos(u), Math.sin(u)];
    out.push([Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * s.a, Math.sign(k) * Math.pow(Math.abs(k), 2 / n) * (k >= 0 ? s.up : s.down)]);
  }
  const inner = s.a * (1 - tub.wall);
  const over = (/** @type {number} */ x) => s.up * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / Math.max(1e-9, s.a), n)), 1 / n);
  const floor = (/** @type {number} */ x) => Math.min(over(x), floorAt(tub, s.up, t));
  const down = (/** @type {number} */ w) => over(inner) + (floor(inner) - over(inner)) * w;
  // Never quite under the rim, so no two corners fall together.
  for (const w of WALL) out.push([inner * (0.995 - 0.01 * w), down(w)]);
  for (const x of FLOOR) out.push([inner * 0.985 * x, floor(inner * 0.985 * x)]);
  for (const w of [...WALL].reverse()) out.push([-inner * (0.995 - 0.01 * w), down(w)]);
  return out;
}

/**
 * @param {Loft} loft
 * @param {LoftForm} form
 * @param {number} [fine] 1 for the yard, less for a ship seen from afar
 */
export function loftGeometry(loft, form, fine = 1) {
  const rings = ringsOf(loft, fine);
  const flutes = loft.carve?.kind === "flutes" ? loft.carve.count * 6 : 0;
  const tub = loft.carve?.kind === "tub" ? loft.carve : null;
  const round = Math.max(16, Math.round(40 * fine), flutes) + (tub ? INSIDE : 0);
  const n = rings.length;
  const position = new Float32Array((n * round + 2) * 3);
  const flat = loft.axis === "x";
  const section = { a: 0, up: 0, down: 0, square: 2, lift: 0 };
  const put = (/** @type {number} */ v, /** @type {number} */ along, /** @type {number} */ side, /** @type {number} */ high) => {
    position[v * 3] = flat ? along : side;
    position[v * 3 + 1] = flat ? high : along;
    position[v * 3 + 2] = flat ? side : high;
  };
  const run = flat ? form.size[0] : form.size[1];
  for (let i = 0; i < n; i++) {
    const t = rings[i];
    const s = sectionAt(loft, form, t, section);
    if (tub) {
      tubOutline(tub, s, t, round).forEach(([side, high], j) => put(i * round + j, (t - 0.5) * run, flat ? side : side + s.lift, flat ? high + s.lift : high));
      continue;
    }
    for (let j = 0; j < round; j++) {
      // Spaced by the outline's own measure, so a square one gets its corners.
      const u = (j / round) * Math.PI * 2;
      const c = Math.cos(u);
      const k = Math.sin(u);
      const e = flutes ? 1 : 2 / Math.max(1, s.square);
      const tall = k >= 0 ? s.up : s.down;
      const angle = Math.atan2(Math.sign(k) * Math.pow(Math.abs(k), e) * Math.max(1e-6, tall), Math.sign(c) * Math.pow(Math.abs(c), e) * Math.max(1e-6, s.a));
      const r = reachAt(loft, s, t, angle);
      const side = Math.cos(angle) * r;
      const high = Math.sin(angle) * r;
      put(i * round + j, (t - 0.5) * run, flat ? side : side + s.lift, flat ? high + s.lift : high);
    }
  }
  const first = n * round;
  for (const [v, t] of [[first, 0], [first + 1, 1]]) {
    const s = sectionAt(loft, form, t, section);
    put(v, (t - 0.5) * run, flat ? 0 : s.lift, flat ? s.lift : 0);
  }
  /** @type {number[]} */
  const index = [];
  // Wound to look outward: a shadow's bias goes by the normals, and the wrong way round it hatches the skin.
  const tri = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => index.push(a, b, c);
  for (let j = 0; j < round; j++) {
    const k = (j + 1) % round;
    tri(first, j, k);
    tri(first + 1, (n - 1) * round + k, (n - 1) * round + j);
    for (let i = 0; i + 1 < n; i++) {
      tri(i * round + j, (i + 1) * round + j, (i + 1) * round + k);
      tri(i * round + j, (i + 1) * round + k, i * round + k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setIndex(index);
  // Weighed by area: wide faces stay flat and only the edges between them round over.
  g.computeVertexNormals();
  // Flat faces and tight corners: a pattern on it lies along each face, and does not bend round (see finish.js).
  g.userData.square = loft.steps.every((s) => s[4] >= 6);
  return g;
}
