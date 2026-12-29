// @ts-check
// How well a body moves, in numbers: what its feet do on the ground, how fast its joints turn, whether a limb goes through
// the body, whether it keeps its balance and holds still. For the tests, the tool (tools/rig-crowd.js) and the page of random
// creatures. Lengths are shares of the body's scale, angles radians, all at 60 frames a second.

import { physiologyOf } from "../../src/core/anatomy/physiology.js";
import { BodyRig } from "../../src/render/body-rig/rig.js";
import { qconj, qmul, qrot } from "../../src/render/body-rig/math.js";

/** @typedef {import("../../src/core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../src/render/body-rig/math.js").Vec3} Vec3 */

/**
 * @typedef {object} Measures
 * @property {number} slide the furthest a planted foot's toes moved over the ground in a frame
 * @property {number} sink how far a foot's pads went under the ground
 * @property {number} hover how far above the ground a planted foot stood
 * @property {number} snap the furthest a bone turned in a frame (its parent's turn left out)
 * @property {string} snapAt which bone
 * @property {number} through how much deeper in the body a limb went than it is built
 * @property {string} throughAt
 * @property {number} tip how far the trunk leaned from how it stands
 * @property {number} shake how jerkily the head goes: its change of speed from frame to frame, the 99th percentile
 * @property {number} went how far it got, in body lengths
 */

/** What a body is put through. @type {{ name: string, seconds: number, input: import("../../src/render/body-rig/rig.js").RigInput }[]} */
export const COURSE = [
  { name: "stand", seconds: 0.8, input: {} },
  { name: "stroll", seconds: 1.6, input: { throttle: 0.4 } },
  { name: "turn", seconds: 1.4, input: { throttle: 0.6, steer: 1 } },
  { name: "run", seconds: 1.8, input: { throttle: 1 } },
  { name: "stop", seconds: 0.8, input: {} },
];

/** Watches a rig frame by frame. */
export class Watch {
  /** @param {BodyRig} rig */
  constructor(rig) {
    this.rig = rig;
    const an = rig.anatomy;
    const S = (this.S = an.scale);
    /** Each foot's pads in the frames of its fan bones. */
    this.feet = rig.feet.map((f) => {
      const p = an.parts[f.part];
      const b = f.fan[1];
      const inv = qconj(rig.restQ[b]);
      const pads = [p.fanOrigin, ...p.rays.map((r) => /** @type {Vec3} */ ([p.fanOrigin[0] + r.dir[0] * r.length, p.fanOrigin[1] + r.dir[1] * r.length, p.fanOrigin[2] + r.dir[2] * r.length]))];
      return { f, b, pads: pads.map((q) => qrot(inv, [q[0] - rig.restHead[b][0], q[1] - rig.restHead[b][1], q[2] - rig.restHead[b][2]])), was: /** @type {Vec3 | null} */ (null) };
    });
    /** The limbs past their first stretch, and how deep in the trunk each is as built. */
    this.limbs = an.parts.flatMap((p) => (p.kind === "app" && p.role ? p.bones.slice(1).map((b) => ({ b, r: an.bones[b].radius, rest: 0 })) : []));
    this.trunk = rig.spineBones.map((b, k) => ({ b, r: Math.min(an.spine.radii[k] ?? 0, an.spine.radii[k + 1] ?? an.spine.radii[k] ?? 0) }));
    for (const l of this.limbs) l.rest = this.depth(l, (b) => rig.restHead[b], (b, v) => v, true);
    /** @type {import("../../src/render/body-rig/math.js").Quat[] | null} */
    this.was = null;
    /** @type {Vec3[]} */
    this.heads = [];
    /** @type {number[]} */
    this.jerks = [];
    this.lean0 = this.lean();
    /** @type {Measures} */
    this.m = { slide: 0, sink: 0, hover: 0, snap: 0, snapAt: "", through: 0, throughAt: "", tip: 0, shake: 0, went: 0 };
    void S;
  }

  /** The trunk's upright-ness: the way its middle points, up. */
  lean() {
    const { rig } = this;
    const k = rig.spineBones[Math.floor(rig.spineBones.length / 2)];
    return qrot(qmul(rig.Q[k], qconj(rig.restQ[k])), [0, 0, 1])[2];
  }

  /**
   * How far a limb bone's far end is inside the trunk (negative outside).
   * @param {{ b: number, r: number }} l @param {(b: number) => Vec3} head @param {(b: number, v: Vec3) => Vec3} turn @param {boolean} rest
   */
  depth(l, head, turn, rest) {
    const an = this.rig.anatomy;
    const p0 = head(l.b);
    let deep = -Infinity;
    for (const t of this.trunk) {
      const a = head(t.b);
      const bone = an.bones[t.b];
      const v = /** @type {Vec3} */ ([bone.tail[0] - bone.head[0], bone.tail[1] - bone.head[1], bone.tail[2] - bone.head[2]]);
      const d = rest ? v : turn(t.b, v);
      const w = [p0[0] - a[0], p0[1] - a[1], p0[2] - a[2]];
      const u = Math.max(0, Math.min(1, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / Math.max(1e-12, d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
      deep = Math.max(deep, t.r - Math.hypot(w[0] - d[0] * u, w[1] - d[1] * u, w[2] - d[2] * u));
    }
    return deep / this.S;
  }

  /** Look at the rig as it is posed now. */
  see() {
    const { rig, m, S } = this;
    const { P, Q } = rig;
    for (const w of this.feet) {
      let low = Infinity;
      for (const q of w.pads) low = Math.min(low, P[w.b][2] + qrot(Q[w.b], q)[2]);
      const up = (low - (w.f.soft ? rig.anatomy.bones[w.b].radius : 0) - rig.groundZ) / S;
      m.sink = Math.max(m.sink, -up);
      if (!w.f.swinging) {
        if (w.was) {
          m.slide = Math.max(m.slide, Math.hypot(P[w.b][0] - w.was[0], P[w.b][1] - w.was[1]) / S);
          if (this.settled) m.hover = Math.max(m.hover, up);
        }
        w.was = [...P[w.b]];
      } else w.was = null;
    }
    const local = Q.map((q, i) => (rig.parent[i] < 0 ? q : qmul(qconj(Q[rig.parent[i]]), q)));
    if (this.was) {
      for (let i = 0; i < local.length; i++) {
        const [a, b] = [this.was[i], local[i]];
        const t = 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
        if (t > m.snap) [m.snap, m.snapAt] = [t, rig.anatomy.bones[i].name];
      }
    }
    this.was = local;
    for (const l of this.limbs) {
      const d = this.depth(l, (b) => P[b], (b, v) => qrot(qmul(Q[b], qconj(rig.restQ[b])), v), false) - Math.max(l.rest, -l.r / S);
      if (d > m.through) [m.through, m.throughAt] = [d, rig.anatomy.bones[l.b].name];
    }
    m.tip = Math.max(m.tip, Math.acos(Math.max(-1, Math.min(1, this.lean()))) - Math.acos(Math.max(-1, Math.min(1, this.lean0))));
    const h = this.heads;
    h.push([...P[rig.spineBones[0]]]);
    const n = h.length;
    if (n > 3) this.jerks.push(Math.hypot(...[0, 1, 2].map((i) => h[n - 1][i] - 2 * h[n - 2][i] + h[n - 3][i])) / S);
    this.settled = true;
  }

  /** @returns {Measures} */
  done() {
    this.jerks.sort((a, b) => a - b);
    this.m.shake = this.jerks[Math.floor(this.jerks.length * 0.99)] ?? 0;
    const [a, b] = [this.heads[0], this.heads[this.heads.length - 1]];
    if (a && b) this.m.went = Math.hypot(a[0] - b[0], a[1] - b[1]) / this.rig.L;
    return this.m;
  }
}

/** @param {Anatomy} an */
export const rigFor = (an) => new BodyRig(an, physiologyOf(an, "land"), { medium: "land", seed: "measured" });

/** A body put through the course. @param {Anatomy} an @param {BodyRig} [rig] @returns {Measures} */
export function measureMotion(an, rig = rigFor(an)) {
  const w = new Watch(rig);
  for (const leg of COURSE) for (let i = 0; i < leg.seconds * 60; i++) {
    rig.update(1 / 60, leg.input);
    w.see();
  }
  return w.done();
}
