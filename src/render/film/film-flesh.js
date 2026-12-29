// @ts-check
// Bodies made for the introduction alone: smooth tapering tubes, all in one mesh that is laid out afresh each frame, so
// that every pose is the film's own. With what a pose needs: limbs that bend at a joint, and feet that stay where they
// are put down.

import * as THREE from "three";
import { groundAt } from "./film-land.js";
import { COATS, coatMaterial } from "./film-coat.js";
import { shadowMaterial } from "./film-light.js";

/** A place or a way: x, y, z. @typedef {number[]} V3 */
/**
 * How a surface is painted, over its own colour.
 * @typedef {object} Coat
 * @property {import("./film-coat.js").CoatName} kind
 * @property {number[]} [mark] the pattern's colour, or the seams'
 * @property {number[]} [belly] the colour of what faces down, on a skin
 * @property {number} [grain] how fine: of a skin, patches to a metre; of what is built, courses to a metre
 * @property {number} [round] of what is built, how many pieces go round
 */
/** Where one is, by how far it has gone: a place on the ground and the way it faces there (about y, from +x). @typedef {(gone: number) => { x: number, z: number, way: number }} Path */

export const add = (/** @type {V3} */ a, /** @type {V3} */ b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const between = (/** @type {V3} */ a, /** @type {V3} */ b, /** @type {number} */ t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const away = (/** @type {V3} */ a, /** @type {V3} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (/** @type {V3} */ a, /** @type {V3} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (/** @type {V3} */ a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Where the joint of a limb is, given both its ends.
 * @param {V3} a @param {V3} b @param {number} la @param {number} lb how long its two bones are @param {V3} to the way the joint points
 */
export function joint(a, b, la, lb, to) {
  const d = Math.min(away(a, b), (la + lb) * 0.999);
  const way = unit(add(b, a, -1));
  const on = (la * la - lb * lb + d * d) / (2 * d || 1);
  const off = Math.sqrt(Math.max(0, la * la - on * on));
  return add(add(a, way, on), unit(add(to, way, -dot(to, way))), off);
}
/** As far towards a place as a limb can reach. @param {V3} from @param {V3} to @param {number} long */
export const reached = (from, to, long) => {
  const d = away(from, to);
  return d <= long ? to : between(from, to, long / d);
};

/**
 * Where a foot is. It is put down at a place on the path and stays there till it is lifted.
 * @param {Path} path @param {number} gone metres
 * @param {{ stride: number, off: number, ahead: number, side: number, high: number, down?: number }} o a whole stride in metres; `off` when in it this foot falls, 0..1; where the foot belongs by the body; how high it is lifted; how much of a stride it is down
 * @returns {{ at: V3, lift: number }}
 */
export function footing(path, gone, { stride, off, ahead, side, high, down = 0.62 }) {
  const u = gone / stride + off;
  const n = Math.floor(u);
  const f = u - n;
  const put = (/** @type {number} */ k) => {
    const p = path((k - off + down / 2) * stride);
    const [c, s] = [Math.cos(p.way), Math.sin(p.way)];
    const [x, z] = [p.x + c * ahead + s * side, p.z - s * ahead + c * side];
    return [x, groundAt(x, z), z];
  };
  if (f < down) return { at: put(n), lift: 0 };
  const t = (f - down) / (1 - down);
  const at = between(put(n), put(n + 1), t * t * (3 - 2 * t));
  const lift = Math.sin(t * Math.PI);
  at[1] += lift * high;
  return { at, lift };
}

/** What each vertex has, and how many numbers it is. */
const PARTS = Object.freeze({ position: 3, normal: 3, color: 3, mark: 3, belly: 3, coat: 4 });
const BARE = Object.freeze({ kind: /** @type {const} */ ("plain") });

export class Flesh {
  /**
   * @param {import("./film-light.js").LightUniforms} light
   * @param {number} most vertices
   * @param {Parameters<typeof coatMaterial>[1]} [o]
   */
  constructor(light, most, o) {
    const g = (this.geometry = new THREE.BufferGeometry());
    /** @type {THREE.BufferAttribute[]} */
    this.all = Object.entries(PARTS).map(([name, size]) => {
      const a = new THREE.BufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    });
    const [position, normal, color, mark, belly, coat] = this.all;
    this.position = position;
    this.normal = normal;
    this.color = color;
    this.mark = mark;
    this.belly = belly;
    this.coat = coat;
    this.index = new THREE.BufferAttribute(new Uint32Array(most * 6), 1).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(this.index);
    this.mesh = new THREE.Mesh(g, coatMaterial(light, o));
    this.mesh.frustumCulled = false;
    /** How high the ground is under what is being laid; none, and it throws no shadow. @type {number | null} */
    this.ground = null;
    this.foot = new THREE.BufferAttribute(new Float32Array(most), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("foot", this.foot);
    this.shadow = new THREE.Mesh(g, shadowMaterial(light));
    this.shadow.frustumCulled = false;
    this.shadow.renderOrder = -1;
    this.most = most;
    this.verts = 0;
    this.faces = 0;
  }

  begin() {
    this.verts = 0;
    this.faces = 0;
  }

  /**
   * A tube through places, smooth between them, and round at its ends.
   * @param {V3[]} at @param {number[]} thick its radius at each @param {number[]} colour sRGB 0..1
   * @param {{ sides?: number, steps?: number, wide?: number, side?: V3, open?: boolean, coat?: Coat }} [o] `wide` how much broader it is along `side`; `open` not closed at its ends
   */
  tube(at, thick, colour, { sides = 7, steps = 2, wide = 1, side = [0.31, 0.2, 0.93], open = false, coat = BARE } = {}) {
    /** @type {V3[]} */ const line = [];
    /** @type {number[]} */ const rad = [];
    const n = at.length;
    for (let k = 0; k < n - 1; k++) {
      const [a, b, c, d] = [at[Math.max(0, k - 1)], at[k], at[k + 1], at[Math.min(n - 1, k + 2)]];
      const some = n === 2 ? 1 : steps;
      for (let j = 0; j < some; j++) {
        const t = j / some;
        const [t2, t3] = [t * t, t * t * t];
        line.push([0, 1, 2].map((i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t2 + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t3)));
        rad.push(thick[k] + (thick[k + 1] - thick[k]) * (steps > 1 && n > 2 ? t * t * (3 - 2 * t) * 0.5 + t * 0.5 : t));
      }
    }
    line.push(at[n - 1]);
    rad.push(thick[n - 1]);
    if (!open) {
      const [first, last] = [unit(add(line[0], line[1], -1)), unit(add(line[line.length - 1], line[line.length - 2], -1))];
      const [ra, rb] = [rad[0], rad[rad.length - 1]];
      const [a, b] = [line[0], line[line.length - 1]];
      line.unshift(add(a, first, ra), add(a, first, ra * 0.7));
      rad.unshift(0, ra * 0.71);
      line.push(add(b, last, rb * 0.7), add(b, last, rb));
      rad.push(rb * 0.71, 0);
    }
    const rings = line.length;
    if (this.verts + rings * (sides + 1) > this.most) return;
    const [p, m, c, ix] = [this.position.array, this.normal.array, this.color.array, this.index.array];
    const [mk, bl, ct] = [this.mark.array, this.belly.array, this.coat.array];
    const { kind, mark = colour, belly, grain = 1, round = 0 } = coat;
    const code = COATS[kind];
    const built = code >= 4 && code <= 8;
    const under = built ? [round, 0, 0] : (belly ?? [-1, -1, -1]);
    const girth = Math.max(...thick) * grain;
    let gone = 0;
    const from = this.verts;
    this.foot.array.fill(this.ground ?? -99, from, from + rings * (sides + 1));
    for (let k = 0; k < rings; k++) {
      const [a, b] = [line[Math.max(0, k - 1)], line[Math.min(rings - 1, k + 1)]];
      const t = unit(add(b, a, -1));
      const s = unit(add(side, t, -dot(side, t)));
      const u = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
      if (k) gone += away(line[k], line[k - 1]) * grain;
      const slope = (rad[Math.min(rings - 1, k + 1)] - rad[Math.max(0, k - 1)]) / (away(a, b) || 1);
      for (let j = 0; j <= sides; j++) {
        const w = (j / sides) * Math.PI * 2;
        const [cs, sn] = [Math.cos(w), Math.sin(w)];
        const o = (from + k * (sides + 1) + j) * 3;
        for (let i = 0; i < 3; i++) {
          p[o + i] = line[k][i] + (s[i] * cs * wide + u[i] * sn) * rad[k];
          m[o + i] = (s[i] * cs) / wide + u[i] * sn - t[i] * slope;
          c[o + i] = colour[i];
          mk[o + i] = mark[i];
          bl[o + i] = under[i];
        }
        const w4 = (from + k * (sides + 1) + j) * 4;
        ct[w4] = gone;
        ct[w4 + 1] = j / sides;
        ct[w4 + 2] = code;
        ct[w4 + 3] = girth;
      }
    }
    this.verts += rings * (sides + 1);
    for (let k = 0; k < rings - 1; k++) for (let j = 0; j < sides; j++) {
      const o = from + k * (sides + 1) + j;
      const w = sides + 1;
      ix[this.faces] = o;
      ix[this.faces + 1] = o + w;
      ix[this.faces + 2] = o + 1;
      ix[this.faces + 3] = o + 1;
      ix[this.faces + 4] = o + w;
      ix[this.faces + 5] = o + w + 1;
      this.faces += 6;
    }
  }

  /** A round thing. @param {V3} at @param {number} r @param {number[]} colour @param {number} [sides] @param {Coat} [coat] */
  ball(at, r, colour, sides = 9, coat = BARE) {
    const half = Math.max(2, sides >> 2);
    /** @type {V3[]} */ const line = [];
    /** @type {number[]} */ const rad = [];
    for (let k = 0; k <= half * 2; k++) {
      const a = (k / (half * 2)) * Math.PI;
      line.push([at[0], at[1] - Math.cos(a) * r * 1.0001, at[2]]);
      rad.push(Math.sin(a) * r);
    }
    this.tube(line, rad, colour, { sides, steps: 1, open: true, side: [1, 0, 0], coat });
  }

  /** A flat piece with four corners, in turn. @param {V3} a @param {V3} b @param {V3} c @param {V3} d @param {number[]} colour */
  patch(a, b, c, d, colour) {
    if (this.verts + 4 > this.most) return;
    const [u, v] = [add(b, a, -1), add(d, a, -1)];
    const n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    const from = this.verts;
    [a, b, c, d].forEach((at, k) => {
      const i = from + k;
      this.position.setXYZ(i, at[0], at[1], at[2]);
      this.normal.setXYZ(i, n[0], n[1], n[2]);
      this.color.setXYZ(i, colour[0], colour[1], colour[2]);
      this.mark.setXYZ(i, colour[0], colour[1], colour[2]);
      this.belly.setXYZ(i, -1, -1, -1);
      this.coat.setXYZW(i, 0, 0, 0, 0);
      this.foot.setX(i, this.ground ?? -99);
    });
    for (const o of [0, 1, 2, 0, 2, 3]) /** @type {Uint32Array} */ (this.index.array)[this.faces++] = from + o;
    this.verts += 4;
  }

  end() {
    this.geometry.setDrawRange(0, this.faces);
    this.mesh.visible = this.faces > 0;
    this.shadow.visible = this.mesh.visible;
    // Only what was laid is sent.
    for (const a of [...this.all, this.foot, this.index]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, (a === this.index ? this.faces : this.verts * a.itemSize));
      a.needsUpdate = true;
    }
  }

  /** What has been laid, for good: a thing that is made once this way and does not move. */
  still() {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of Object.entries(PARTS)) g.setAttribute(name, new THREE.BufferAttribute(/** @type {Float32Array} */ (this.geometry.getAttribute(name).array).slice(0, this.verts * size), size));
    g.setIndex(new THREE.BufferAttribute(/** @type {Uint32Array} */ (this.index.array).slice(0, this.faces), 1));
    return g;
  }
}

/**
 * The frame a body is drawn in: a place, the way it faces, and how big it is.
 * @param {V3} o @param {number} way @param {number} size @param {number} [tilt] radians it has gone over backwards @param {number} [roll] and to its right
 */
export function frame(o, way, size, tilt = 0, roll = 0) {
  const [c, s] = [Math.cos(way), Math.sin(way)];
  const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
  const f = [c * ct, st, -s * ct];
  const u0 = [-c * st, ct, s * st];
  const r0 = [s, 0, c];
  const [cr, sr] = [Math.cos(roll), Math.sin(roll)];
  const u = add([u0[0] * cr, u0[1] * cr, u0[2] * cr], r0, sr);
  const r = add([r0[0] * cr, r0[1] * cr, r0[2] * cr], u0, -sr);
  return {
    f, u, r, o, size,
    /** A place on the body, in its own size: ahead, up, to the right. @param {number} a @param {number} b @param {number} [d] @returns {V3} */
    at: (a, b, d = 0) => [0, 1, 2].map((i) => o[i] + (f[i] * a + u[i] * b + r[i] * d) * size),
  };
}
