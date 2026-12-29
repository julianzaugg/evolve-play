// @ts-check
// A drawn body as balls, to tell whether two are in each other and how far they would have to part: the head, the neck and the
// trunk with all that sits on them (snout, horns, ears, eyes), taken from the meshes themselves, for the rig knows only a
// skeleton. Limbs are left out: they are to touch. Render-side only.

import * as THREE from "three";
import { qconj, qrot } from "../body-rig/math.js";

/** @typedef {import("./creature-cast.js").Actor} Actor */

/** How large a piece of the hide one ball stands for, a share of the body's length. */
const CELL = 0.07;
/** Balls may go this far into each other before it counts: soft cheeks, and no gap between them. */
const SOFT = 0.93;

/** Kinds of body whose balls are kept. */
const KINDS = 60;
/** @type {Map<string, Solid>} */
const MADE = new Map();

const [V, N, C] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

export class Solid {
  /** @param {Actor} a one whose skin has come */
  constructor(a) {
    const { mesh, rig } = a;
    /** @type {number[]} which bone each hangs from, by place in the skeleton */
    this.bone = [];
    /** Where, in that bone's own frame, and its radius. @type {number[]} */
    this.at = [];
    /** @type {number[]} */
    this.r = [];
    /** In the scene, as the body is drawn: x, y, z and radius of each. */
    this.now = new Float32Array(0);
    this.long = rig.L;
    // Kin are as thick as each other for their length.
    const known = MADE.get(a.make);
    if (known) {
      const k = rig.L / known.long;
      this.bone = known.bone;
      this.at = known.at.map((v) => v * k);
      this.r = known.r.map((v) => v * k);
      this.now = new Float32Array(this.r.length * 4);
      return;
    }
    const trunk = new Set(rig.spineBones);
    const cell = CELL * rig.L;
    /** @type {Map<string, { b: number, n: number, p: number[], w: number[], far: number }>} */
    const cells = new Map();
    const add = (/** @type {number} */ b, /** @type {string} */ of, /** @type {THREE.Vector3} */ p, /** @type {THREE.Vector3} */ n) => {
      const key = `${of} ${b} ${Math.round(p.x / cell)} ${Math.round(p.y / cell)} ${Math.round(p.z / cell)}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { b, n: 0, p: [0, 0, 0], w: [0, 0, 0], far: 0 }));
      c.n++;
      p.toArray().forEach((v, k) => (c.p[k] += v));
      n.toArray().forEach((v, k) => (c.w[k] += v));
    };
    const g = mesh.body.geometry.attributes;
    for (let i = 0; i < (g.position?.count ?? 0); i++) {
      let [b, most] = [0, -1];
      for (let k = 0; k < 4; k++) if (g.skinWeight.getComponent(i, k) > most) [most, b] = [g.skinWeight.getComponent(i, k), g.skinIndex.getComponent(i, k)];
      if (!trunk.has(b)) continue;
      const back = qconj(rig.restQ[b]);
      const p = qrot(back, /** @type {[number, number, number]} */ ([0, 1, 2].map((k) => g.position.getComponent(i, k) - rig.restHead[b][k])));
      const n = qrot(back, [g.normal.getX(i), g.normal.getY(i), g.normal.getZ(i)]);
      add(b, "skin", V.fromArray(p), N.fromArray(n));
    }
    for (const { part } of mesh.wear.parts) {
      const b = mesh.bones.indexOf(/** @type {THREE.Bone} */ (part.object.parent));
      if (!trunk.has(b)) continue;
      const { position, normal } = part.object.geometry.attributes;
      for (let i = 0; i < position.count; i++) add(b, "worn", V.fromBufferAttribute(position, i).applyMatrix4(part.object.matrix), N.fromBufferAttribute(normal, i).transformDirection(part.object.matrix));
    }
    for (const c of cells.values()) {
      // Under the hide by its own radius; what is thin has no inside, and its ball is as small as it is.
      const l = Math.hypot(...c.w) / c.n;
      const r = 0.62 * cell * (0.45 + 0.55 * Math.min(1, l));
      const k = l > 0.3 ? r / (l * c.n) : 0;
      this.push(c.b, [0, 1, 2].map((q) => c.p[q] / c.n - c.w[q] * k), r);
    }
    this.fill(a, trunk);
    this.now = new Float32Array(this.r.length * 4);
    if (MADE.size >= KINDS) MADE.clear();
    if (a.make) MADE.set(a.make, this);
  }

  /**
   * What is inside the hide, or a small head could sit in a large belly unnoticed: balls all through it at rest, each hung from
   * the bone of the trunk it is nearest to. Not in the limbs.
   * @param {Actor} a @param {Set<number>} trunk
   */
  fill(a, trunk) {
    const { rig } = a;
    const g = a.mesh.body.geometry;
    const at = g.attributes.position;
    if (!at?.count) return;
    const cell = 0.8 * CELL * rig.L;
    const n = g.index ? g.index.count : at.count;
    /** Where the hide is gone through going up from each square of the ground. @type {Map<string, number[]>} */
    const holes = new Map();
    for (let t = 0; t < n; t += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => {
        const i = g.index ? g.index.getX(t + k) : t + k;
        return [at.getX(i), at.getY(i), at.getZ(i)];
      });
      const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
      if (Math.abs(area) < 1e-12) continue;
      // Off the middle line by a hair, where two halves of a mesh meet.
      for (let cx = Math.ceil(Math.min(p[0], q[0], r[0]) / cell - 0.013); (cx + 0.013) * cell <= Math.max(p[0], q[0], r[0]); cx++) for (let cy = Math.ceil(Math.min(p[1], q[1], r[1]) / cell - 0.017); (cy + 0.017) * cell <= Math.max(p[1], q[1], r[1]); cy++) {
        const [x, y] = [(cx + 0.013) * cell, (cy + 0.017) * cell];
        const u = ((q[0] - x) * (r[1] - y) - (r[0] - x) * (q[1] - y)) / area;
        const v = ((r[0] - x) * (p[1] - y) - (p[0] - x) * (r[1] - y)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const key = `${cx} ${cy}`;
        const list = holes.get(key) ?? [];
        list.push(u * p[2] + v * q[2] + (1 - u - v) * r[2]);
        holes.set(key, list);
      }
    }
    const rods = rig.trunkRods.filter(({ b }) => trunk.has(b)).map(({ b, d }, k) => ({ b, from: rig.restHead[b], way: qrot(rig.restQ[b], d), thick: Math.max(rig.anatomy.spine.radii[k] ?? 0, rig.anatomy.spine.depths[k] ?? 0) }));
    for (const [key, list] of holes) {
      const [x, y] = key.split(" ").map(Number).map((c, k) => (c + (k ? 0.017 : 0.013)) * cell);
      list.sort((o, q) => o - q);
      for (let k = 0; k + 1 < list.length; k += 2) for (let z = list[k] + 0.6 * cell; z < list[k + 1] - 0.4 * cell; z += cell) {
        let [near, best] = [Infinity, rods[0]];
        for (const o of rods) {
          const w = [x - o.from[0], y - o.from[1], z - o.from[2]];
          const l = o.way[0] ** 2 + o.way[1] ** 2 + o.way[2] ** 2;
          const u = Math.max(0, Math.min(1, (w[0] * o.way[0] + w[1] * o.way[1] + w[2] * o.way[2]) / Math.max(l, 1e-12)));
          const d = Math.hypot(w[0] - u * o.way[0], w[1] - u * o.way[1], w[2] - u * o.way[2]);
          if (d < near) [near, best] = [d, o];
        }
        if (near > 1.5 * best.thick + 0.02 * rig.L) continue;
        this.push(best.b, qrot(qconj(rig.restQ[best.b]), [x - best.from[0], y - best.from[1], z - best.from[2]]), 0.6 * cell);
      }
    }
  }

  /** @param {number} b @param {number[]} at @param {number} r */
  push(b, at, r) {
    this.bone.push(b);
    this.at.push(...at);
    this.r.push(r);
  }

  /**
   * Where they would be if it stood at rest in a place of a frame whose ground is level (x and y as `z` and `-x` are the scene's).
   * @param {import("../body-rig/rig.js").BodyRig} rig @param {{ x: number, y: number, heading: number }} at @param {number} size
   */
  stand(rig, at, size) {
    const [c, s] = [Math.cos(at.heading), Math.sin(at.heading)];
    for (let i = 0; i < this.bone.length; i++) {
      const p = this.rest(rig, i);
      this.now[i * 4] = at.x + (c * p[0] - s * p[1]) * size;
      this.now[i * 4 + 1] = p[2] * size;
      this.now[i * 4 + 2] = -(at.y + (s * p[0] + c * p[1]) * size);
      this.now[i * 4 + 3] = this.r[i] * size;
    }
  }

  /** One at rest: ahead, to the left and over the ground. @param {import("../body-rig/rig.js").BodyRig} rig @param {number} i @returns {[number, number, number]} */
  rest(rig, i) {
    const b = this.bone[i];
    const p = qrot(rig.restQ[b], [this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]]);
    return [p[0] + rig.restHead[b][0], p[1] + rig.restHead[b][1], p[2] + rig.restHead[b][2] - rig.groundZ];
  }

  /** How far its snout goes on past the lips the rig knows, and half its width there. @param {import("../body-rig/rig.js").BodyRig} rig @param {import("../anim/exchanges.js").Measure} m */
  snout(rig, m) {
    let [tip, wide] = [0, 0.03 * m.L];
    for (let i = 0; i < this.bone.length; i++) {
      if (this.bone[i] !== rig.spineBones[0]) continue;
      const [x, y, z] = this.rest(rig, i);
      const r = this.r[i];
      // As high as the mouth: not the horns.
      if (Math.abs(z - m.mouth[2]) > 0.09 * m.L) continue;
      tip = Math.max(tip, x + r - m.mouth[0]);
      if (x > m.mouth[0] - 0.7 * m.long) wide = Math.max(wide, Math.abs(y) + r);
    }
    return { tip, wide };
  }

  /** Where they all are, as the body was last drawn. @param {Actor} a */
  follow(a) {
    const { rig, at } = a;
    const m = a.mesh.group.matrix;
    const { now } = this;
    for (let i = 0; i < this.bone.length; i++) {
      const b = this.bone[i];
      const p = qrot(rig.Q[b], [this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]]);
      C.set(p[0] + rig.P[b][0], p[1] + rig.P[b][1], p[2] + rig.P[b][2]).applyMatrix4(m);
      now[i * 4] = C.x;
      now[i * 4 + 1] = C.y;
      now[i * 4 + 2] = C.z;
      now[i * 4 + 3] = this.r[i] * at.size;
    }
  }
}

/** The balls of one that come near the other at all. @param {Solid} a @param {Solid} b @param {number} by how much nearer they may be taken to be */
function reaching(a, b, by) {
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < b.now.length; i += 4) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], b.now[i + k] - b.now[i + 3] - by);
    max[k] = Math.max(max[k], b.now[i + k] + b.now[i + 3] + by);
  }
  /** @type {number[]} */
  const out = [];
  for (let i = 0; i < a.now.length; i += 4) {
    const [x, y, z, r] = [a.now[i], a.now[i + 1], a.now[i + 2], a.now[i + 3]];
    if (x + r > min[0] && x - r < max[0] && y + r > min[1] && y - r < max[1] && z + r > min[2] && z - r < max[2]) out.push(x, y, z, r);
  }
  return out;
}

/**
 * How far two would have to part along a way for nothing of the one to be in the other, metres: 0 if they are clear.
 * Both must have been brought up to date (`Solid.follow`).
 * @param {Solid} a @param {Solid} b @param {number} dx the way b goes from a, in the scene, level and of length 1 @param {number} dz
 * @param {number} [nearer] as if b were so much nearer already, metres
 */
export function parting(a, b, dx, dz, nearer = 0) {
  let most = 0;
  const p = reaching(a, b, nearer);
  const q = reaching(b, a, nearer);
  for (let i = 0; i < p.length; i += 4) for (let j = 0; j < q.length; j += 4) {
    const r = (p[i + 3] + q[j + 3]) * SOFT;
    const x = q[j] - p[i] - dx * nearer;
    if (x > r || x < -r) continue;
    const y = q[j + 1] - p[i + 1];
    const z = q[j + 2] - p[i + 2] - dz * nearer;
    const far = x * x + y * y + z * z;
    if (far >= r * r) continue;
    const along = x * dx + z * dz;
    const t = -along + Math.sqrt(along * along - far + r * r);
    if (t > most) most = t;
  }
  return most;
}
