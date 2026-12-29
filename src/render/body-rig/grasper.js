// @ts-check
// Graspers: whatever a body can take hold with, each brought to a goal by its own means (docs/design/reach-and-hold.md).
// A hand on an arm of bone folds at the elbow and turns at the wrist to lay its palm on the thing; a tentacle bows to it and
// winds its end round it; a body with neither uses its mouth, which the neck carries (the rig's neck pass). To the caller all
// three are the same: a goal for the thing's middle and how it lies, a weight, and how far shut.
//
// A goal is met from the limb as the body holds it this frame, never from the last frame's answer, so nothing drifts; the one
// thing kept is how far the elbow is swung round to keep clear of the body, which eases.
//
// Render-side, pure: no three, no randomness.

import { PLANS } from "../../core/anatomy/limb-plans.js";
import { foldChain } from "./fold-ik.js";
import { add, addScaled, clamp, cross, dot, norm, qaxis, qconj, qfromBasis, qfromTo, qmul, qpitch, qrot, qyaw, sub } from "./math.js";
import { slerpQ } from "./gait.js";
import { sizeTempo } from "./second-order.js";
import { boneFrame, bowChain } from "./soft-limb.js";

/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */
/** @typedef {import("./rig.js").BodyRig} BodyRig */

/** The furthest a hand turns at the wrist from the line of its forearm, radians. */
const WRIST = 1.25;
/** The most of a tentacle that winds round what it holds, as a share of it. */
const WINDS = 0.42;
/** How far round a thing a tentacle goes, radians: right round if it is long enough, less where it must reach further. */
export const WINDINGS = Object.freeze([5, 3.6, 2.4]);
/** How far each turn of a tentacle lies beside the last, so it does not wind through itself. */
const BESIDE = 0.16;
/** The way an elbow stands out from the line to its hand: back, out to its side and down. */
const ELBOW = Object.freeze([-0.35, 0.55, -0.75]);
/** The fastest a hand turns, and a tentacle turns over the way it curls, rad/s on a body of the reference length. */
const HAND_RATE = 13;
const CURL_RATE = 9;
/** The fastest any joint of a limb that reaches turns, rad/s on a body of the reference length: as fast as a spear is thrust. */
const JOINT_RATE = 36;
/** And of one that only waves about. */
const FREE_RATE = 17;
/** Ways round an elbow may be swung to clear the body, radians, and how fast it goes there, 1/s. */
const SWINGS = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.5, -1.5];
const SWING_RATE = 7;

/**
 * What a grasper is asked for: where the middle of the thing should be, the way its length lies, the way the palm faces, and
 * how thick it is to close on.
 * @typedef {object} Reach
 * @property {Vec3} p
 * @property {Vec3 | null} [axis]
 * @property {Vec3 | null} [face]
 * @property {number} [round]
 * @property {boolean} [free] it holds and is after nothing: its joints need not hurry
 * @property {Vec3 | null} [out] for a tentacle on a thing too thick to go round: the way out of the thing where it is to lie on it
 */

/** Where a grasper would hold a thing: its middle, and a frame whose x a thing's length lies along. @typedef {{ p: Vec3, q: Quat }} Grip */

export class Grasper {
  /**
   * @param {BodyRig} rig
   * @param {"hand" | "coil" | "mouth"} kind
   * @param {number} part the limb's index in `anatomy.parts`, or -1 for the mouth
   */
  constructor(rig, kind, part) {
    this.rig = rig;
    this.kind = kind;
    this.part = part;
    this.tempo = sizeTempo(rig.L);
    this.planned = part >= 0 && !!rig.anatomy.parts[part].planned;
    const an = rig.anatomy;
    const S = an.scale;
    /** How much of the limb's pose is its goal's, and how far it is shut. */
    this.weight = 0;
    this.shut = 0;
    /** How far round the elbow is swung. */
    this.swing = 0;
    /** The foot it is when it is not reaching, on a limb that walks as well. @type {import("./legs.js").Foot | null} */
    this.foot = null;
    /** How the hand lay last frame, and the axis a tentacle curled about, in the heading's frame; null when it is at rest. @type {Quat | null} */
    this.lay = null;
    /** @type {Vec3 | null} */
    this.curl = null;
    /** How far its last bones are turned over from the way it bows to the way it winds, radians. */
    this.twist = 0;
    /** What it wound about, and the way it first went round it. @type {Vec3 | null} */
    this.wound = null;
    /** @type {Vec3 | null} */
    this.first = null;
    /** The way the elbow stood out, in the heading's frame. @type {Vec3 | null} */
    this.elbow = null;
    /** Which way round each joint goes between its own pose and its goal's, so it does not change its mind half way. @type {Quat[]} */
    this.ways = [];
    /** Each joint's turn last frame. @type {Quat[]} */
    this.were = [];
    /** The goal it was last given, in the heading's frame from its shoulder: what it leaves from as it is let go. @type {{ at: Vec3, axis: Vec3 | null, face: Vec3 | null } | null} */
    this.last = null;
    /** Where a clip has it now, in the heading's frame from its shoulder, metres, or null. @type {Vec3 | null} */
    this.sign = null;
    /** How far aside it holds what it swings, to keep it out of its head. */
    this.aside = 0;
    this.lower = 0;
    this.side = 0;
    /** The mouth's lips at rest, in the creature's space. @type {Vec3} */
    this.tip = [0, 0, 0];
    /** @type {number[]} */
    this.chain = [];
    /** @type {number[]} */
    this.lens = [];
    /** The hand's two bones. @type {number[]} */
    this.fan = [];
    /** The limb as the bone it hangs from holds it: its joints, and each bone's turn. @type {Vec3[]} */
    this.joints = [];
    /** @type {Quat[]} */
    this.turns = [];
    /** Where the palm is, in the hand's own frame: x along it, z out of its back. @type {Vec3} */
    this.grasp = [0, 0, 0];
    /** The first bone of a tentacle that winds, and how thick it is there. */
    this.from = 0;
    this.thick = 0;
    /** How far round it goes, radians, and half of the first bone's part of that as it is wound now. */
    this.winding = WINDINGS[0];
    this.half = 0;
    /** The thickest thing it closes round, metres of radius, and how far it reaches. */
    this.width = 0;
    this.reach = 0;
    if (kind === "mouth") {
      this.parent = rig.spineBones[0];
      /** Where it sits at rest, in the creature's space. @type {Vec3} */
      this.root = [...rig.restHead[rig.spineBones[Math.min(rig.neckChain.length, rig.spineBones.length - 1)]]];
      this.tip = add(rig.restHead[0], qrot(rig.restQ[0], rig.mouthLocal));
      this.reach = Math.hypot(this.tip[0] - this.root[0], this.tip[1] - this.root[1], this.tip[2] - this.root[2]);
      this.width = 0.35 * an.head.radii[1] + 0.02 * S;
      return;
    }
    const p = an.parts[part];
    this.side = p.side;
    this.foot = rig.feet.find((f) => f.part === part) ?? null;
    const own = kind === "coil" ? p.bones : p.bones.slice(0, -2);
    this.chain = own;
    this.fan = p.bones.slice(-2);
    this.parent = rig.parent[own[0]];
    this.root = rig.restHead[own[0]];
    this.lens = own.map((b) => Math.hypot(...sub(/** @type {Vec3} */ (an.bones[b].tail), rig.restHead[b])));
    const toParent = qconj(rig.restQ[this.parent]);
    this.joints = [...own.map((b) => rig.restHead[b]), /** @type {Vec3} */ (an.bones[own[own.length - 1]].tail)].map((q) => qrot(toParent, sub(q, rig.restHead[this.parent])));
    this.turns = own.map((b) => qmul(toParent, rig.restQ[b]));
    const total = this.lens.reduce((a, b) => a + b, 0);
    if (kind === "coil") {
      this.fit(0);
      this.width = (WINDS * total) / 4;
    } else {
      const end = p.planned ? /** @type {import("../../core/anatomy/limb-plans.js").EndPlan} */ (PLANS[p.planned.end]) : null;
      const s = p.planned?.endScale ?? 0;
      const hold = end?.contacts.find((c) => c.name === "grasp")?.at;
      const long = Math.hypot(...sub(/** @type {Vec3} */ (an.bones[this.fan[1]].tail), rig.restHead[this.fan[0]]));
      this.grasp = hold && end ? [Math.max(hold[0], 0.42 * end.tip[0]) * s, 0, hold[2] * s] : [0.55 * long, 0, 0];
      this.width = (end ? 0.26 * s : 0.3 * long) + 0.01 * S;
      this.reach = total;
    }
  }

  /** Get ready for a thing so thick: a tentacle winds no more of itself round it than that takes. @param {number} round */
  fit(round) {
    if (this.kind !== "coil") return;
    const n = this.chain.length;
    const total = this.lens.reduce((a, b) => a + b, 0);
    let from = n - 1;
    let wound = this.lens[n - 1];
    const thick = (/** @type {number} */ k) => this.rig.anatomy.bones[this.chain[k]].radius;
    while (from > 1 && wound < Math.min(WINDS * total, this.winding * (round + thick(from)))) wound += this.lens[--from];
    this.from = from;
    this.reach = total - wound;
    this.thick = thick(from);
  }

  /** Where the limb hangs from now. @param {{ P: Vec3[], Q: Quat[] }} pose @returns {Vec3} */
  shoulder({ P, Q }) {
    return this.kind === "mouth" ? P[this.rig.spineBones[Math.min(this.rig.neckChain.length, this.rig.spineBones.length - 1)]] : add(P[this.parent], qrot(Q[this.parent], this.joints[0]));
  }

  /**
   * Where a thing of some thickness would be held now, as the limb is posed.
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {number} round its radius
   * @returns {Grip}
   */
  grip({ P, Q }, round) {
    if (this.kind === "mouth") {
      const h = this.rig.spineBones[0];
      const face = norm(qrot(Q[h], this.rig.faceLocal));
      const left = norm(cross(/** @type {Vec3} */ ([0, 0, 1]), face));
      const tip = add(P[h], qrot(Q[h], this.rig.mouthLocal));
      // At the lips, a thick thing before them.
      return { p: addScaled(tip, face, 0.55 * round + 0.012 * this.rig.anatomy.scale), q: qfromBasis(left, cross(cross(face, left), left), cross(face, left)) };
    }
    if (this.kind === "coil") {
      // It lies against the first bone that winds, on the inside of the curl.
      const b = this.chain[this.from];
      const axis = qrot(Q[b], [0, 0, 1]);
      const d = qrot(qaxis(axis, -this.half), qrot(Q[b], [1, 0, 0]));
      const v = cross(axis, d);
      return { p: addScaled(P[b], v, round + this.thick), q: qfromBasis(axis, cross([-v[0], -v[1], -v[2]], axis), [-v[0], -v[1], -v[2]]) };
    }
    const f = this.fan[0];
    const y = qrot(Q[f], [0, 1, 0]);
    const z = qrot(Q[f], [0, 0, 1]);
    return { p: addScaled(add(P[f], qrot(Q[f], this.grasp)), z, -0.9 * round), q: qfromBasis(y, cross(z, y), z) };
  }

  /**
   * Bring the limb to a goal, by its weight.
   * @param {{ P: Vec3[], Q: Quat[] }} pose changed in place
   * @param {Reach} want
   * @param {number} dt
   */
  solve(pose, want, dt) {
    if (this.kind === "mouth") return;
    if (this.weight <= 0) {
      this.lay = this.curl = this.wound = this.first = this.elbow = null;
      this.ways = [];
      this.were = [];
      this.twist = 0;
      return;
    }
    const { P, Q } = pose;
    const bones = this.kind === "coil" ? this.chain : [...this.chain, ...this.fan];
    /** The limb as it is posed without a goal, each bone in its parent's frame. */
    const was = bones.map((b) => qmul(qconj(Q[this.rig.parent[b]]), Q[b]));
    if (this.kind === "coil") this.coil(pose, want, dt);
    else this.fold(pose, want, dt);
    // Part way, every joint goes its share of the way; the limb is laid out again from its root.
    const goal = bones.map((b) => qmul(qconj(Q[this.rig.parent[b]]), Q[b]));
    // Of the two ways round between them, the one it set out by: told by the turn between them going on from last frame's.
    goal.forEach((q, k) => {
      const turn = qmul(qconj(was[k]), q);
      const last = this.ways[k];
      const same = last && this.weight < 1 ? last[0] * turn[0] + last[1] * turn[1] + last[2] * turn[2] + last[3] * turn[3] : turn[3];
      this.ways[k] = same < 0 ? [-turn[0], -turn[1], -turn[2], -turn[3]] : turn;
    });
    const e = this.weight * this.weight * (3 - 2 * this.weight);
    const locals = this.weight >= 1 ? goal : bones.map((_, k) => qmul(was[k], part(this.ways[k], e)));
    // Whatever is asked of it, no joint goes faster than a joint can: where the goal passes close by the shoulder, the arm
    // would else be over on its other side in a frame.
    const most = (want.free ? FREE_RATE : JOINT_RATE) * this.tempo * dt;
    let held = this.weight < 1;
    if (this.were.length === locals.length) {
      locals.forEach((q, k) => {
        const p = this.were[k];
        const a = 2 * Math.acos(Math.min(1, Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3])));
        if (a <= most) return;
        locals[k] = slerpQ(p, q, most / a);
        held = true;
      });
    }
    this.were = locals;
    if (!held) return;
    bones.forEach((b, k) => {
      const p = this.rig.parent[b];
      Q[b] = qmul(Q[p], locals[k]);
      P[b] = add(P[p], qrot(Q[p], this.rig.ploc[b]));
    });
  }

  /** @param {{ P: Vec3[], Q: Quat[] }} pose @param {Reach} want @param {number} dt */
  fold(pose, want, dt) {
    const { P, Q } = pose;
    const { chain } = this;
    const [f0, f1] = this.fan;
    const Qp = Q[this.parent];
    const base = this.joints.map((j) => add(P[this.parent], qrot(Qp, j)));
    const root = base[0];
    const left = qrot(Qp, [0, 1, 0]);
    const round = want.round ?? 0;
    const grasp = this.grasp;
    const hold = /** @type {Vec3} */ ([grasp[0], grasp[1], grasp[2] - 0.9 * round]);
    const n = chain.length;
    const natural = this.rig.qloc[f0];
    const heading = qyaw(this.rig.psi);
    // The elbow stands out to the side, down and back, wherever the hand is.
    const pole = qrot(heading, [ELBOW[0], ELBOW[1] * (this.side || 1), ELBOW[2]]);
    const stood = this.elbow ? qrot(heading, this.elbow) : pole;
    /** Solve the arm for a wrist, its elbow swung round. @param {Vec3} wrist @param {number} swing */
    const arm = (wrist, swing) => {
      const sol = foldChain(base, wrist, left, this.reach);
      const axis = norm(sub(sol.points[n], root));
      /** A direction as it stands out from the line to the hand. @param {Vec3} v @returns {Vec3} */
      const off = (v) => addScaled(v, axis, -dot(v, axis));
      let bulge = /** @type {Vec3} */ ([0, 0, 0]);
      for (let k = 1; k < n; k++) {
        const o = off(sub(sol.points[k], root));
        if (Math.hypot(...o) > Math.hypot(...bulge)) bulge = o;
      }
      const told = Math.hypot(...off(pole));
      const to = told > 0.3 ? off(pole) : off(add(pole, /** @type {Vec3} */ (stood.map((v) => (v * (0.3 - told)) / 0.3))));
      const round = Math.hypot(...bulge) > 1e-6 ? Math.atan2(dot(cross(bulge, to), axis), dot(bulge, to)) : 0;
      const turn = qaxis(axis, round + swing);
      return {
        points: sol.points.map((q) => add(root, qrot(turn, sub(q, root)))),
        q: chain.map((_, k) => qmul(turn, qmul(sol.turns[k], qmul(Qp, this.turns[k])))),
      };
    };
    let R = /** @type {Quat | null} */ (null);
    let wrist = want.p;
    let best = arm(wrist, this.swing);
    // The wrist hangs on how the hand lies, and the hand on the forearm: a few rounds settle both.
    for (let it = 0; it < 4; it++) {
      const line = qmul(best.q[n - 1], natural);
      R = this.palm(line, want);
      wrist = sub(want.p, qrot(R, hold));
      best = arm(wrist, this.swing);
    }
    // It turns no faster than a wrist does, whatever is asked: told how to lie and then left to itself, or the other way.
    if (R) {
      if (this.lay) {
        const was = qmul(heading, this.lay);
        const a = 2 * Math.acos(Math.min(1, Math.abs(was[0] * R[0] + was[1] * R[1] + was[2] * R[2] + was[3] * R[3])));
        const most = HAND_RATE * this.tempo * dt;
        if (a > most) R = slerpQ(was, R, most / a);
        wrist = sub(want.p, qrot(R, hold));
        best = arm(wrist, this.swing);
      }
      this.lay = qmul(qconj(heading), R);
    }
    // The elbow keeps out of the body: the least swing that clears it.
    const clear = (/** @type {number} */ swing) => {
      const { points } = arm(wrist, swing);
      let deep = 0;
      for (let k = 1; k < points.length; k++) {
        deep = Math.max(deep, this.rig.trunkDepth(pose, points[k]), this.rig.trunkDepth(pose, /** @type {Vec3} */ ([0, 1, 2].map((i) => (points[k][i] + points[k - 1][i]) / 2))) - (k === 1 ? 0.03 * this.rig.L : 0));
      }
      return Math.max(0, deep) + 0.012 * this.rig.L * Math.abs(swing) + 0.006 * this.rig.L * Math.abs(swing - this.swing);
    };
    let to = 0;
    let least = Infinity;
    for (const s of SWINGS) {
      const c = clear(s);
      if (c < least) [least, to] = [c, s];
    }
    this.swing += (to - this.swing) * (1 - Math.exp(-SWING_RATE * dt));
    if (n > 1) this.elbow = qrot(qconj(heading), norm(sub(best.points[1], root)));
    chain.forEach((b, k) => {
      P[b] = best.points[k];
      Q[b] = best.q[k];
    });
    P[f0] = best.points[n];
    Q[f0] = R ?? qmul(Q[chain[n - 1]], natural);
    P[f1] = add(P[f0], qrot(Q[f0], this.rig.ploc[f1]));
    // Fingers the skin draws close by their own bone; an authored hand's by its `grip` port.
    Q[f1] = qmul(Q[f0], this.planned ? this.rig.qloc[f1] : qmul(this.rig.qloc[f1], qpitch(0.9 * this.shut)));
  }

  /**
   * How the hand lies: its palm to the thing and its fingers across the thing's length, as far as the wrist turns.
   * @param {Quat} line the hand straight on from its forearm
   * @param {Reach} want
   * @returns {Quat}
   */
  palm(line, want) {
    if (!want.axis && !want.face) return line;
    let z = want.face ? norm([-want.face[0], -want.face[1], -want.face[2]]) : qrot(line, [0, 0, 1]);
    const y = want.axis ? norm(want.axis) : qrot(line, [0, 1, 0]);
    // The length of the thing comes first: the palm faces it as nearly as that lets it.
    const k = dot(z, y);
    z = [z[0] - y[0] * k, z[1] - y[1] * k, z[2] - y[2] * k];
    if (Math.hypot(z[0], z[1], z[2]) < 0.05) {
      const o = qrot(line, [0, 0, 1]);
      const m = dot(o, y);
      z = [o[0] - y[0] * m, o[1] - y[1] * m, o[2] - y[2] * m];
    }
    z = norm(z);
    const R = qfromBasis(cross(y, z), y, z);
    const off = qmul(R, qconj(line));
    const a = 2 * Math.acos(Math.min(1, Math.abs(off[3])));
    // Asked for nearly a half turn, either way round would do, so it does neither: it would flick from one to the other.
    return a > WRIST ? slerpQ(line, R, (WRIST / a) * clamp((Math.PI - a) / 0.6, 0, 1)) : R;
  }

  /** @param {{ P: Vec3[], Q: Quat[] }} pose @param {Reach} want @param {number} dt */
  coil(pose, want, dt) {
    const { P, Q } = pose;
    const { chain, lens } = this;
    const from = this.from;
    const Qp = Q[this.parent];
    const root = add(P[this.parent], qrot(Qp, this.joints[0]));
    // What it curls about: as it is built to when it reaches ahead, and turning with the way it reaches, so that it curls back
    // to the side it hangs from wherever it goes; steadied where that is not well told, reaching straight out sideways.
    const side = this.side || 1;
    const yaw = this.rig.psi;
    const e0 = norm(sub(want.p, root));
    let about = cross(e0, [-Math.sin(yaw) * side, Math.cos(yaw) * side, 0]);
    const told = Math.hypot(about[0], about[1], about[2]);
    const was = this.curl ? qrot(qyaw(yaw), this.curl) : null;
    if (told < 0.08) about = was ?? [0, 0, side];
    about = norm(about);
    if (want.axis) {
      // Told how the thing lies, it bows as nearly in the plane it will wind in as the way there lets it.
      const n = norm(want.axis);
      const k = dot(n, e0);
      const flat = /** @type {Vec3} */ ([n[0] - e0[0] * k, n[1] - e0[1] * k, n[2] - e0[2] * k]);
      const l = Math.hypot(...flat);
      const w = clamp((l - 0.15) / 0.35, 0, 1);
      const mixed = /** @type {Vec3} */ ([0, 1, 2].map((i) => about[i] * (1 - w) + (flat[i] / Math.max(l, 1e-6)) * w));
      if (Math.hypot(...mixed) > 0.1) about = norm(mixed);
    }
    about = steady(was, about, CURL_RATE * this.tempo * dt * (want.axis ? 1 : Math.min(1, told * 3)));
    this.curl = qrot(qyaw(-yaw), about);
    const round = (want.round ?? 0) + this.thick;
    /** @param {number} swing @param {Vec3} goal */
    const lay = (swing, goal) => {
      const e = norm(sub(goal, root));
      const bend = cross(e, about);
      const out = qrot(qaxis(e, swing), Math.hypot(...bend) > 0.05 ? bend : [0, 0, 1]);
      return bowChain(lens.slice(0, from), root, goal, out);
    };
    // What it winds about: the length of the thing, if it has one, else on in the plane it bows in.
    const wound = this.wound ? qrot(qyaw(yaw), this.wound) : null;
    const n = steady(wound, want.axis ? norm(want.axis) : about, CURL_RATE * this.tempo * dt);
    this.wound = qrot(qyaw(-yaw), n);
    /** The way it first goes round it. @param {import("./soft-limb.js").Bow} b @returns {Vec3} */
    const winds = (b) => {
      const into = b.dirs[from - 1];
      // It comes at the thing across its length; where it comes along it, it turns up over it.
      const k = dot(into, n);
      const flat = /** @type {Vec3} */ ([into[0] - n[0] * k, into[1] - n[1] * k, into[2] - n[2] * k]);
      const told = Math.hypot(...flat);
      const over = /** @type {Vec3} */ ([-n[2] * n[0], -n[2] * n[1], 1 - n[2] * n[2]]);
      return norm(told > 0.35 ? flat : addScaled(flat, over, (0.35 - told) / 0.35));
    };
    // Where it lies against the thing goes on from last frame's, and the two are settled between them step by step.
    const lay0 = this.first ? qrot(qyaw(yaw), this.first) : null;
    // Told where to lie, it goes over the thing there.
    const over = want.out ? cross(n, want.out) : null;
    const first = (/** @type {import("./soft-limb.js").Bow} */ b) => {
      const to = steady(lay0, over && Math.hypot(...over) > 0.1 ? norm(over) : winds(b), CURL_RATE * this.tempo * dt);
      const k = dot(to, n);
      return norm([to[0] - n[0] * k, to[1] - n[1] * k, to[2] - n[2] * k]);
    };
    let goal = want.p;
    let bow = lay(this.swing, goal);
    for (let it = 0; it < 5; it++) {
      const next = addScaled(want.p, cross(n, first(bow)), -round);
      goal = it ? /** @type {Vec3} */ (goal.map((v, i) => (v + next[i]) / 2)) : next;
      bow = lay(this.swing, goal);
    }
    const clear = (/** @type {number} */ swing) => {
      const b = lay(swing, goal);
      let deep = 0;
      for (let k = 2; k < b.points.length; k++) deep = Math.max(deep, this.rig.trunkDepth(pose, b.points[k]));
      return Math.max(0, deep) + 0.012 * this.rig.L * Math.abs(swing) + 0.006 * this.rig.L * Math.abs(swing - this.swing);
    };
    let to = 0;
    let least = Infinity;
    for (const s of SWINGS) {
      const c = clear(s);
      if (c < least) [least, to] = [c, s];
    }
    this.swing += (to - this.swing) * (1 - Math.exp(-SWING_RATE * dt));
    // The end goes on from the bow, open as it comes and wound as it shuts, each turn beside the last.
    const d = first(bow);
    this.first = qrot(qyaw(-yaw), d);
    const { shut } = this;
    const start = shut >= 1 ? d : qrot(slerpQ([0, 0, 0, 1], qfromTo(bow.dirs[from - 1], d), shut), bow.dirs[from - 1]);
    let turned = 0;
    this.half = 0.5 * shut * clamp(lens[from] / Math.max(round, 1e-6), 0, 1.1);
    for (let k = from; k < chain.length; k++) {
      const step = shut * clamp(lens[k] / Math.max(round, 1e-6), 0, 1.1);
      const w = norm(addScaled(qrot(qaxis(n, turned + step / 2), start), n, k > from ? BESIDE * shut : 0));
      turned += step;
      bow.dirs.push(w);
      bow.points.push(addScaled(bow.points[k], w, lens[k]));
    }
    // Turned about its own length to face the way it curls from the shoulder on, as an arm is, and over its last bones to
    // the way it winds.
    const into = bow.dirs[from - 1];
    let twist = Math.atan2(dot(cross(bow.normal, n), into), dot(bow.normal, n));
    twist += 2 * Math.PI * Math.round((this.twist - twist) / (2 * Math.PI));
    this.twist = twist;
    chain.forEach((b, k) => {
      P[b] = [...bow.points[k]];
      Q[b] = boneFrame(bow.dirs[k], k < from ? qrot(qaxis(bow.dirs[k], twist * clamp((k - from + 5) / 5, 0, 1)), bow.normal) : n);
    });
  }

  /**
   * An arm at rest that would hang through the ground lies along it instead: swung up from the shoulder, all of a piece, just
   * as far as its lowest joint needs, outwards and ahead if it hangs straight down.
   * @param {{ P: Vec3[], Q: Quat[] }} pose changed in place
   * @param {number} ground
   */
  rest({ P, Q }, ground) {
    if (this.kind === "mouth" || this.foot) return;
    const { bones } = this.rig.anatomy.parts[this.part];
    const root = P[bones[0]];
    const out = qrot(qyaw(this.rig.psi), [0.6, 0.8 * (this.side || 1), 0]);
    /** @type {Quat | null} */
    let up = null;
    let most = 0;
    for (const b of bones.slice(1)) {
      const low = ground + this.rig.anatomy.bones[b].radius;
      if (P[b][2] >= low) continue;
      const v = sub(P[b], root);
      const l = Math.hypot(v[0], v[1], v[2]);
      const flat = Math.hypot(v[0], v[1]);
      const by = Math.asin(clamp((low - root[2]) / l, -1, 1)) - Math.atan2(v[2], flat);
      if (by <= most) continue;
      most = by;
      const way = norm([v[0] + 0.5 * l * out[0], v[1] + 0.5 * l * out[1], 0]);
      up = qaxis([way[1], -way[0], 0], by);
    }
    if (!up) return;
    for (const b of bones) {
      P[b] = add(root, qrot(up, sub(P[b], root)));
      Q[b] = qmul(up, Q[b]);
    }
  }

  /** How strongly it holds, as a share of the body's weight it can carry. */
  get strength() {
    return this.kind === "mouth" ? 0.3 : 0.28;
  }

  /** Forget what it was doing. */
  reset() {
    this.weight = this.shut = this.swing = 0;
    this.last = null;
    this.lay = this.curl = this.wound = this.first = this.elbow = null;
    this.ways = [];
    this.were = [];
    this.twist = 0;
  }
}

/**
 * All a body can take hold with: its arms, then the limbs it walks on that could hold as well, then its mouth.
 * @param {BodyRig} rig
 * @returns {Grasper[]}
 */
export function graspersOf(rig) {
  const an = rig.anatomy;
  /** @type {Grasper[]} */
  const arms = [];
  /** @type {Grasper[]} */
  const feet = [];
  an.parts.forEach((p, i) => {
    if (p.kind !== "app" || !p.role || p.tags.includes("wing") || p.bones.length < 4) return;
    const walks = rig.feet.some((f) => f.part === i);
    const soft = p.tags.includes("tentacle");
    if (walks && !soft && !p.tags.includes("grasper")) return;
    // A true foot that hangs in the air is no hand.
    if (!walks && p.role === "leg" && !soft && !p.tags.includes("grasper")) return;
    (walks ? feet : arms).push(new Grasper(rig, soft ? "coil" : "hand", i));
  });
  return [...arms, ...feet, ...(an.mouth.muzzle || an.mouth.tip ? [new Grasper(rig, "mouth", -1)] : [])];
}

/** A direction going on from what it was, turned by no more than so much. @param {Vec3 | null} was @param {Vec3} to @param {number} most radians @returns {Vec3} */
function steady(was, to, most) {
  if (!was) return to;
  const turn = qfromTo(was, to);
  const a = 2 * Math.acos(Math.min(1, Math.abs(turn[3])));
  return a > most ? qrot(slerpQ([0, 0, 0, 1], turn, most / a), was) : to;
}

/** A share of a turn, the way it is written: one of more than half round goes the long way. @param {Quat} q @param {number} t @returns {Quat} */
function part(q, t) {
  const s = Math.hypot(q[0], q[1], q[2]);
  if (s < 1e-9) return [0, 0, 0, 1];
  const half = Math.atan2(s, q[3]) * t;
  const k = Math.sin(half) / s;
  return [q[0] * k, q[1] * k, q[2] * k, Math.cos(half)];
}

/** Held within reach of a root: a goal further off is drawn in to it. @param {Vec3} root @param {Vec3} p @param {number} reach @returns {Vec3} */
export function within(root, p, reach) {
  const d = sub(p, root);
  const l = Math.hypot(d[0], d[1], d[2]);
  return l <= reach ? p : addScaled(root, d, clamp(reach / l, 0, 1));
}
