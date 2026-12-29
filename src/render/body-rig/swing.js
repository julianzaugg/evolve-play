// @ts-check
// Swing: the secondary motion of the bones no goal moves (a tail, the head, feelers, tentacles, a limb that does not
// walk). It replaces the per-feature jiggle springs, which each had their own
// hand-set frequencies, gains and drives, with one rule every free bone follows.
//
// Each free bone carries a swing: a rotation in its own frame, laid on top of the pose the rig gave it (by the stride,
// a clip, a sway). The swing is a damped angular spring back to that pose, thrown by how the bone's pivot moves:
// - the pivot's acceleration, and its velocity across the bone (a drag), each crossed with the bone's direction, so
//   the bone trails what moves its root and swings back past it when that stops;
// - the parent's own turn, which the bone resists, so it lags a turn and catches up;
// - a thin bone is thrown harder than a thick one.
// Children are re-posed from their swung parents, so a chain whips: each bone's pivot is moved by the swing above it.
//
// The drive's scale, the frame-rate independent drag and the reference thickness are set by eye.
// Render-side, pure, deterministic.

import { clamp, cross, qconj, qmul, qnorm, qrot } from "./math.js";

/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */

/** The restoring spring, rad/s^2 per radian of swing: about 1.7 Hz. */
export const SWING_STIFFNESS = 120;
/** The spring stiffens as it swings: torque `-k θ (1 + SWING_STIFFEN θ)`. */
export const SWING_STIFFEN = 1.6;
/** Damping of the swing's spin, 1/s: a damping ratio of about 0.5, so it overshoots once. */
export const SWING_DAMPING = 11.5;
/** The most a bone swings from its pose, radians (45 degrees). */
export const SWING_LIMIT = Math.PI / 4;
/** The fastest a swing spins, rad/s. */
export const SWING_SPIN_MAX = 30;
/** How hard the pivot's velocity across the bone throws it, 1/s, the same at any frame rate. */
export const SWING_DRAG = 0.11 * 30;
/** How hard a bone resists its parent's turn, as a share of the parent's spin. */
export const SWING_TURN = 3;
/**
 * The overall drive: acceleration in body lengths per second squared to angular acceleration. Higher throws every free
 * bone further: at 1 a walking tail hardly moves (a few degrees a bone), at 6 a thin tail's tip reaches the 45 degree
 * limit in a run; 3 swings a tail about 10 degrees a bone (2026-12-12, by eye in the gait lab, `lanes=swing`).
 */
export const SWING_GAIN = 3;
/**
 * The bone thickness, as a share of the body's length, that is thrown with gain 1. The per-bone gain is held to
 * [1/3, 3], so a thin bone (a tail's tip) swings up to three times as far as a thick one.
 */
export const SWING_REF_RADIUS = 0.05;
/**
 * Soft flesh (a tentacle) answers the same drive slowly: its spring and its drive are this share of a bone's, so under a
 * steady pull it trails about as far, but it does not ring with the walk's steps, which come at a bone's own rate. The
 * drive is shared out along the limb as well, for each bone rides on the swing of all those above it (2026-12-25: with
 * neither, every joint of an arm of ten whipped to and fro three times a second as its body walked).
 */
export const SOFT_EASE = 0.2;
/** Damping of a soft bone's spin, 1/s: just past critical for its spring, so it settles without swinging back. */
export const SOFT_DAMPING = 11;
/** The longest integration step, seconds: the spring is stiff, so a long frame is cut into steps. */
const STEP = 1 / 120;
/**
 * The most acceleration a pivot may report, body lengths per second squared. A walk's bob, a stop or a turn stays well
 * under it (about 6); a clip snapping the head into a bite does not (at 60 the feelers on the head whipped 0.6 to 0.9
 * rad in a frame, popping in the clip grid), nor does a teleport.
 */
const ACCEL_MAX = 15;

/**
 * Secondary motion for a set of free bones on a skeleton.
 */
export class Swing {
  /**
   * @param {object} spec
   * @param {number[]} spec.bones the free bones (any order)
   * @param {number[]} spec.parent each bone's parent, -1 for the root; a parent's index is below its children's
   * @param {Vec3[]} spec.ploc each bone's head in its parent's frame
   * @param {number[]} spec.radius each bone's flesh radius, metres
   * @param {number} spec.length the body's length, metres
   * @param {(bone: number) => number} [spec.share] a further gain per bone (1 by default)
   * @param {readonly (readonly number[])[]} [spec.soft] the limbs of soft flesh, each its bones: they trail and never ring (`SOFT_EASE`)
   */
  constructor({ bones, parent, ploc, radius, length, share, soft = [] }) {
    this.parent = parent;
    this.ploc = ploc;
    this.L = Math.max(length, 1e-6);
    const n = parent.length;
    /** Free bones, ascending, so a parent swings before its children. */
    this.bones = [...new Set(bones)].filter((b) => b >= 0 && b < n && parent[b] >= 0).sort((a, b) => a - b);
    /** Index into the swing state of each bone, or -1. */
    this.slot = new Int32Array(n).fill(-1);
    this.bones.forEach((b, k) => (this.slot[b] = k));
    /** Whether a bone is moved: free, or below a free bone. */
    this.moved = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.moved[i] = this.slot[i] >= 0 || (parent[i] >= 0 && this.moved[parent[i]]) ? 1 : 0;
    const m = this.bones.length;
    /** Each free bone's gain: thinner is thrown harder, times its share. */
    this.gain = new Float64Array(m);
    this.bones.forEach((b, k) => {
      const rel = Math.max(radius[b] / this.L, 1e-6);
      this.gain[k] = clamp(SWING_REF_RADIUS / rel, 1 / 3, 3) * (share ? share(b) : 1);
    });
    /** How much of the spring and of the parent's turn each bone feels, and its damping: less of both and more of it for soft flesh. */
    this.ease = new Float64Array(m).fill(1);
    this.damping = new Float64Array(m).fill(SWING_DAMPING);
    for (const limb of soft) {
      for (const b of limb) {
        const k = this.slot[b] ?? -1;
        if (k < 0) continue;
        this.ease[k] = SOFT_EASE;
        this.damping[k] = SOFT_DAMPING;
        this.gain[k] *= SOFT_EASE / Math.sqrt(limb.length);
      }
    }
    /** Each free bone's swing (a rotation in its own frame) and spin (rad/s, same frame). */
    this.q = Array.from({ length: m }, () => /** @type {Quat} */ ([0, 0, 0, 1]));
    /** @type {Vec3[]} */
    this.spin = Array.from({ length: m }, () => [0, 0, 0]);
    /** The overall drive (`SWING_GAIN`), to tune by eye in the labs. */
    this.drive = SWING_GAIN;
    /** How much of the swing shows, 0 .. 1 (a swimmer's tail is the wave's; the rig sets it per frame). */
    this.weight = new Float64Array(m).fill(1);
    /** Each free bone's pivot and its velocity, and its parent's rotation, last frame. @type {{ p: Vec3, v: Vec3, qp: Quat }[] | null} */
    this.prev = null;
    /** Scratch: each moved bone's rotation in its parent's frame as posed. @type {(Quat | null)[]} */
    this.local = new Array(n).fill(null);
  }

  /** Forget all motion: every bone back on its pose, at rest. */
  reset() {
    for (let k = 0; k < this.q.length; k++) {
      this.q[k] = [0, 0, 0, 1];
      this.spin[k] = [0, 0, 0];
    }
    this.prev = null;
  }

  /** How far each free bone is swung from its pose, radians (for tests and the debug overlay). */
  angles() {
    return this.q.map((q) => 2 * Math.acos(clamp(Math.abs(q[3]), 0, 1)));
  }

  /**
   * Step the swings and lay them on the pose: every free bone is turned by its swing, and every bone below one is
   * re-posed from its parent, keeping its own turn in its parent's frame.
   * @param {number} dt seconds
   * @param {Vec3[]} P world head of each bone, rewritten for the moved bones
   * @param {Quat[]} Q world rotation of each bone, rewritten for the moved bones
   */
  apply(dt, P, Q) {
    if (!this.bones.length) return;
    const { parent, ploc, moved, local, slot } = this;
    const n = parent.length;
    for (let i = 0; i < n; i++) local[i] = moved[i] ? qmul(qconj(Q[parent[i]]), Q[i]) : null;
    const first = this.prev === null || dt <= 0;
    if (first) this.prev = this.bones.map(() => ({ p: /** @type {Vec3} */ ([0, 0, 0]), v: /** @type {Vec3} */ ([0, 0, 0]), qp: /** @type {Quat} */ ([0, 0, 0, 1]) }));
    const prev = /** @type {{ p: Vec3, v: Vec3, qp: Quat }[]} */ (this.prev);
    for (let i = 0; i < n; i++) {
      if (!moved[i]) continue;
      const p = parent[i];
      const o = qrot(Q[p], ploc[i]);
      /** @type {Vec3} */
      const pivot = [P[p][0] + o[0], P[p][1] + o[1], P[p][2] + o[2]];
      P[i] = pivot;
      /** The bone as posed, before its swing. */
      const posed = qmul(Q[p], /** @type {Quat} */ (local[i]));
      const k = slot[i];
      if (k < 0) {
        Q[i] = posed;
        continue;
      }
      const last = prev[k];
      if (first) {
        last.p = pivot;
        last.v = [0, 0, 0];
        last.qp = Q[p];
      } else this.step(k, dt, pivot, Q[p], posed, last);
      const w = this.weight[k];
      const sq = w >= 1 ? this.q[k] : qslerpId(this.q[k], w);
      Q[i] = qmul(posed, sq);
    }
  }

  /**
   * One free bone's swing over a frame.
   * @param {number} k
   * @param {number} dt
   * @param {Vec3} pivot where the bone turns about, this frame
   * @param {Quat} qp its parent's rotation this frame
   * @param {Quat} posed the bone's rotation as posed, before its swing
   * @param {{ p: Vec3, v: Vec3, qp: Quat }} last
   */
  step(k, dt, pivot, qp, posed, last) {
    const inv = 1 / dt;
    /** @type {Vec3} */
    const v = [(pivot[0] - last.p[0]) * inv, (pivot[1] - last.p[1]) * inv, (pivot[2] - last.p[2]) * inv];
    /** @type {Vec3} */
    let a = [(v[0] - last.v[0]) * inv, (v[1] - last.v[1]) * inv, (v[2] - last.v[2]) * inv];
    const L = this.L;
    const am = Math.hypot(a[0], a[1], a[2]) / L;
    if (am > ACCEL_MAX) a = /** @type {Vec3} */ (a.map((x) => (x * ACCEL_MAX) / am));
    // The parent's spin this frame, in the world: the bone resists it.
    let dq = qmul(qp, qconj(last.qp));
    if (dq[3] < 0) dq = [-dq[0], -dq[1], -dq[2], -dq[3]];
    const s = Math.hypot(dq[0], dq[1], dq[2]);
    const turn = s > 1e-9 ? (2 * Math.atan2(s, dq[3])) / (s * dt) : 0;
    last.p = pivot;
    last.v = v;
    last.qp = qp;
    // The drive, in the world: the bone's mass is thrown against its pivot's acceleration and its velocity across the
    // bone, about the pivot (r x -a for r along the bone: a pivot pulled forward leaves the bone trailing), and turned
    // against its parent's spin.
    const swung = qmul(posed, this.q[k]);
    const r = qrot(swung, [1, 0, 0]);
    const g = (this.drive * this.gain[k]) / L;
    /** @type {Vec3} */
    const push = [-(a[0] + SWING_DRAG * v[0]) * g, -(a[1] + SWING_DRAG * v[1]) * g, -(a[2] + SWING_DRAG * v[2]) * g];
    const t = cross(r, push);
    const against = SWING_TURN * this.ease[k] * turn;
    /** @type {Vec3} */
    const world = [t[0] - dq[0] * against, t[1] - dq[1] * against, t[2] - dq[2] * against];
    // In the bone's own posed frame, where its swing and spin are kept.
    const drive = qrot(qconj(posed), world);
    const steps = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / steps;
    let q = this.q[k];
    const w = this.spin[k];
    const stiff = SWING_STIFFNESS * this.ease[k];
    const damping = this.damping[k];
    for (let j = 0; j < steps; j++) {
      // Restoring torque, stiffening with the angle, and damping.
      const sn = Math.hypot(q[0], q[1], q[2]);
      const angle = 2 * Math.atan2(sn, q[3]);
      const back = sn > 1e-9 ? (-stiff * angle * (1 + SWING_STIFFEN * angle)) / sn : 0;
      for (let c = 0; c < 3; c++) w[c] += (drive[c] + back * q[c] - damping * w[c]) * h;
      const spin = Math.hypot(w[0], w[1], w[2]);
      if (spin > SWING_SPIN_MAX) for (let c = 0; c < 3; c++) w[c] *= SWING_SPIN_MAX / spin;
      // q += ½ (ω, 0) q h, the spin in the posed frame.
      const hx = 0.5 * h * w[0];
      const hy = 0.5 * h * w[1];
      const hz = 0.5 * h * w[2];
      q = qnorm([
        q[0] + q[3] * hx + hy * q[2] - hz * q[1],
        q[1] + q[3] * hy + hz * q[0] - hx * q[2],
        q[2] + q[3] * hz + hx * q[1] - hy * q[0],
        q[3] - (hx * q[0] + hy * q[1] + hz * q[2]),
      ]);
      if (q[3] < 0) q = [-q[0], -q[1], -q[2], -q[3]];
      q = limit(q, w);
    }
    this.q[k] = q;
  }
}

/**
 * Hold a swing to `SWING_LIMIT`, and stop its spin from carrying it further out.
 * @param {Quat} q
 * @param {Vec3} w the spin, changed in place
 * @returns {Quat}
 */
function limit(q, w) {
  const sn = Math.hypot(q[0], q[1], q[2]);
  const half = Math.atan2(sn, q[3]);
  if (half <= SWING_LIMIT / 2 || sn < 1e-9) return q;
  const ax = [q[0] / sn, q[1] / sn, q[2] / sn];
  const out = w[0] * ax[0] + w[1] * ax[1] + w[2] * ax[2];
  if (out > 0) for (let c = 0; c < 3; c++) w[c] -= out * ax[c];
  const sh = Math.sin(SWING_LIMIT / 2);
  return [ax[0] * sh, ax[1] * sh, ax[2] * sh, Math.cos(SWING_LIMIT / 2)];
}

/**
 * A share of a rotation: from identity towards `q` by `t` (0 .. 1).
 * @param {Quat} q
 * @param {number} t
 * @returns {Quat}
 */
function qslerpId(q, t) {
  const sn = Math.hypot(q[0], q[1], q[2]);
  if (sn < 1e-9 || t <= 0) return [0, 0, 0, 1];
  const half = Math.atan2(sn, q[3]) * t;
  const f = Math.sin(half) / sn;
  return [q[0] * f, q[1] * f, q[2] * f, Math.cos(half)];
}
