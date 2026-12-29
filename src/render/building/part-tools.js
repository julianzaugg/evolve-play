// @ts-check
// What the fittings of buildings are drawn with: stuffs that keep their own colour, blocks with cut edges, poles, plates
// and frames in the plane of a wall, and panes lit from inside. Kept light, for there will be whole towns of them.

import * as THREE from "three";
import { finishIndex } from "../../core/build/finishes.js";
import { MAIN, SECOND } from "../build/maker.js";

/** @typedef {import("../build/maker.js").Maker} Maker */
/** @typedef {import("../build/finish.js").Coat} Coat */

/** Painted, but always matt: what a fitting is made of is not the walls' affair. */
export const MATT = 23;
export const stuff = (/** @type {number} */ colour, /** @type {number} */ finish) => /** @type {Coat} */ ({ main: new THREE.Color(colour), second: new THREE.Color(colour).multiplyScalar(0.6), finish });
/** @type {Coat} */
export const paint = { main: MAIN, second: SECOND, finish: MATT };
/** @type {Coat} */
export const trim = { main: SECOND, second: MAIN, finish: MATT };
/** @type {Coat} */
export const boards = { main: MAIN, second: SECOND, finish: finishIndex("planks") };
/** @type {Coat} */
export const cloth = { main: MAIN, second: SECOND, finish: finishIndex("bands") };
export const wood = stuff(0x7a5230, MATT);
export const pale = stuff(0xb08a57, MATT);
export const night = stuff(0x17120f, MATT);
export const rock = stuff(0x9a938a, MATT);
export const bone = stuff(0xe9dfc8, MATT);
export const pot = stuff(0xb5633a, MATT);
export const leaf = stuff(0x4f8a3a, MATT);
export const bloom = stuff(0xe88aa8, MATT);

/** A block with its edges cut off, `r` deep: the corners catch the light as clay does. @param {number} x @param {number} y @param {number} z @param {number} [r] */
export function brick(x, y, z, r = 0.025) {
  const h = [x / 2, y / 2, z / 2];
  const c = Math.min(r, ...h.map((v) => v * 0.8));
  /** @type {number[]} */
  const position = [];
  /** @type {number[]} */
  const normal = [];
  /** @type {number[]} */
  const index = [];
  // Each corner is three points, one for each face it belongs to.
  const at = (/** @type {number} */ corner, /** @type {number} */ axis) => corner * 3 + axis;
  for (let k = 0; k < 8; k++) {
    const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
    for (let a = 0; a < 3; a++) {
      for (let i = 0; i < 3; i++) {
        position.push(s[i] * (h[i] - (i === a ? 0 : c)));
        normal.push(i === a ? s[i] : 0);
      }
    }
  }
  const tri = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ d) => {
    // Wound so that it faces away from the middle.
    const p = [a, b, d].map((v) => new THREE.Vector3().fromArray(position, v * 3));
    const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]));
    if (n.dot(p[0].clone().add(p[1]).add(p[2])) < 0) index.push(a, d, b);
    else index.push(a, b, d);
  };
  for (let a = 0; a < 3; a++) {
    const [u, v] = [(a + 1) % 3, (a + 2) % 3];
    for (const s of [0, 1]) {
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => at((s << a) | (i << u) | (j << v), a));
      tri(q[0], q[1], q[2]);
      tri(q[0], q[2], q[3]);
    }
    // The four edges that run this way.
    for (const i of [0, 1]) for (const j of [0, 1]) {
      const near = (i << u) | (j << v);
      const far = near | (1 << a);
      tri(at(near, u), at(near, v), at(far, v));
      tri(at(near, u), at(far, v), at(far, u));
    }
  }
  for (let k = 0; k < 8; k++) tri(at(k, 0), at(k, 1), at(k, 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** A log or a pole between two places. @param {import("../build/maker.js").V3} a @param {import("../build/maker.js").V3} b @param {number} r @param {number} [end] */
export function pole(a, b, r, end = r) {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  const g = new THREE.CylinderGeometry(end, r, way.length(), 9).translate(0, way.length() / 2, 0);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate(...a);
}

/** A flat shape in the wall's plane, z across and y up, pushed out along x. @param {[number, number][]} line @param {number} deep @param {number} [soft] */
export function plate(line, deep, soft = 0.015) {
  const s = new THREE.Shape(line.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, deep - 2 * soft), bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, soft).rotateY(Math.PI / 2);
}
/** An opening's outline: straight sides and a round head. @param {number} w @param {number} h @param {number} [foot] @returns {[number, number][]} */
export function arched(w, h, foot = 0) {
  /** @type {[number, number][]} */
  const out = [[w / 2, foot]];
  const rise = Math.min(w / 2, h - foot);
  for (let k = 0; k <= 8; k++) out.push([Math.cos((k * Math.PI) / 8) * (w / 2), h - rise + Math.sin((k * Math.PI) / 8) * rise]);
  out.push([-w / 2, foot]);
  return out;
}
/** A round outline. @param {number} r @param {number} y @returns {[number, number][]} */
export const disc = (r, y, n = 18) => Array.from({ length: n }, (_, k) => [Math.cos((k * 2 * Math.PI) / n) * r, y + Math.sin((k * 2 * Math.PI) / n) * r]);
/** A frame round an outline. @param {Maker} m @param {Coat} c @param {[number, number][]} line @param {number} thick @param {number} x */
export const frame = (m, c, line, thick, x, closed = false) => m.add(c, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line.map(([z, y]) => new THREE.Vector3(x, y, z)), closed, "catmullrom", 0.12), closed ? line.length : line.length * 2, thick, closed ? 5 : 6, closed));

/** A pane with a bar each way, lit from inside. @param {Maker} m @param {number} w @param {number} h @param {number} y the middle */
export function pane(m, w, h, y, z = 0) {
  m.add(night, brick(0.1, h, w, 0.01), { at: [-0.03, y, z] });
  m.add("glow", brick(0.02, h * 0.92, w * 0.92, 0.005), { at: [0.021, y, z] });
  m.add(wood, brick(0.05, h, 0.03, 0.008), { at: [0.03, y, z] });
  m.add(wood, brick(0.05, 0.03, w, 0.008), { at: [0.03, y, z] });
}
/** Four timbers round a window. @param {Maker} m @param {number} w @param {number} h */
export function surround(m, w, h, y = 0, z = 0) {
  for (const s of [-1, 1]) m.add(wood, brick(0.16, h + 0.06, 0.07), { at: [0, y, z + s * (w / 2 + 0.03)] });
  m.add(wood, brick(0.18, 0.08, w + 0.22), { at: [0, y + h / 2 + 0.04, z] });
  m.add(wood, brick(0.24, 0.07, w + 0.26), { at: [0.03, y - h / 2 - 0.035, z] });
}

export const iron = stuff(0x33373c, MATT);
export const cement = stuff(0xb9b6ae, MATT);
export const white = stuff(0xe9ebe8, MATT);
export const brass = stuff(0xd3a23a, MATT);
export const water = stuff(0x5fb4cf, 1);
export const grass = stuff(0x5d9440, MATT);
/** Glass with the room behind it, some panes lit: for whatever is mostly window. @type {Coat} */
export const curtain = { main: new THREE.Color(0x35505e), second: new THREE.Color(0x2a2e33), finish: finishIndex("curtain") };
/** @type {Coat} */
export const cells = { main: new THREE.Color(0x1d3566), second: new THREE.Color(0xb9c4cc), finish: finishIndex("solar") };
