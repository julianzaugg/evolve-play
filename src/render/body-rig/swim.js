// @ts-check
// Swimming: the limbs, fins, tail and trunk of a body in water, all on one stroke clock, as the stride is for walking.
//
// `swim-plan.js` says what drives this body and in what rhythm; `swim-styles.js` holds the strokes as data. Each frame:
// 1. `advance` runs the clock and works out how much the body drives, coasts or treads water; every limb's pose is a
//    blend of its driving stroke, its tread and its coasting pose in the strokes' own six numbers (so a blend is always a
//    pose the limb can take, and nothing can pop or go out of reach), and the body's surge, pitch, roll, twist and bob
//    come from the same strokes.
// 2. The rig poses the trunk with `pose`.
// 3. `place` lays each limb from its posed hip: the end to its goal by the fold solver, the foot or hand as the stroke
//    turns it.
// `fins` turns the fins by the plan: rowing, flapping, or steering.
//
// The rate follows from the speed, as a walk's does: the blade has to sweep back faster than the body goes forward, by
// more for a small foot, which slips, than for a broad or webbed one.
//
// Render-side, free of three and of randomness.

import { query } from "../../core/anatomy/tags.js";
import { add, clamp, cross, dot, lerp, norm, qaxis, qconj, qfromBasis, qfromTo, qmul, qrot, scale, smooth, sub } from "./math.js";
import { smoothstep } from "./curves.js";
import { foldChain } from "./fold-ik.js";
import { SecondOrder, sizeTempo } from "./second-order.js";
import { swimPlan } from "./swim-plan.js";
import { FIN_ROW, GLIDE, KICK, PADDLE, POSE_KEYS, PULL, ROW, TREAD_ARM, TREAD_LEG, TUCK } from "./swim-styles.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/physiology.js").Physiology} Physiology */
/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */
/** @typedef {import("./swim-styles.js").Stroke} Stroke */
/** @typedef {import("./swim-plan.js").SwimLimb} SwimLimb */

/** @typedef {{ swing: number, reach: number, spread: number, flex: number, feather: number, close: number }} LimbPose */

/** The mean of a fin row's thrust over its cycle. */
const FIN_ROW_MEAN = 0.2;
/** The fastest fins row, Hz at the reference body length: faster, the eye loses the stroke. */
export const FIN_ROW_HZ = 1.35;

/** The slowest and fastest a driving stroke comes, Hz at the reference body length. */
const DRIVE_HZ = /** @type {const} */ ([0.8, 1.25]);
/** The same for a breaststroke, which holds a glide in every cycle. */
const BREAST_HZ = /** @type {const} */ ([0.62, 1.05]);
/** Treading water, Hz at the reference body length. */
const TREAD_HZ = 0.62;
/** The clock while coasting, as a share of the treading rate: the limbs hold still, but never freeze. */
const GLIDE_RATE = 0.25;
/** How quickly the body goes over between driving, coasting and treading, 1/s. */
const MOOD_RATE = 4.5;

/** How much less the inner limbs sweep, and how much more the outer ones, in a full turn. */
const TURN_UNEVEN = 0.55;
/** The furthest a limb's end is from its hip, as a share of its length (inside the fold solver's soft knees). */
const REACH_MAX = 0.96;
/** The most a foot or hand is turned at the ankle from the way the limb carries it, radians: further, its skin wrings. */
const ANKLE_MAX = 1.35;

/** How steeply the trunk lies, nose up, radians: driving and treading water, by rhythm. */
const TRIM = {
  paddle: [0.13, 0.3],
  alternate: [0.08, 0.34],
  breast: [0.05, 0.95],
  wave: [0.04, 0.12],
  single: [0.05, 0.3],
  none: [0, 0],
};

/** How far the shoulders and hips turn with their limbs, how far the trunk rolls, pitches and rides up on a push. */
const GIRDLE_YAW = 0.13;
const STROKE_ROLL = 0.15;
const STROKE_PITCH = 0.13;
const STROKE_BOB = 0.034;
/** How far a still body floats up and down about its place, body lengths. */
const HOVER = 0.012;
/** How hard a treading stroke works the trunk, against a driving one. */
const TREAD_PUSH = 0.75;
/** How much the speed surges and sags with the thrust when every limb pushes at once. */
const SURGE = 0.55;

/** @typedef {SwimLimb & {
 *   bones: number[], fan: number[], parent: number, r0: Vec3, sprawl: number,
 *   joints: Vec3[], base: Quat[], foot: Quat, footLocal: Quat, weight: number,
 *   p: number, power: number, work: number, pose: LimbPose, foot0: import("./legs.js").Foot | null,
 *   drive: Stroke[], mix: number, treadStroke: Stroke, held: import("./swim-styles.js").Held }} Limb */

/** @returns {LimbPose} */
const zeroPose = () => ({ swing: 0, reach: 0, spread: 0, flex: 0, feather: 0, close: 0 });

export class Swim {
  /**
   * @param {Anatomy} anatomy
   * @param {Physiology} physiology
   * @param {{ restQ: Quat[], restHead: Vec3[], qloc: Quat[], ploc: Vec3[] }} rest
   * @param {import("./legs.js").Foot[]} feet the walking feet, which a limb shares its toes' curl with
   */
  constructor(anatomy, physiology, rest, feet) {
    this.anatomy = anatomy;
    this.rest = rest;
    this.L = anatomy.length;
    this.tempo = sizeTempo(this.L);
    this.plan = swimPlan(anatomy, physiology);
    const spine = anatomy.spine;
    this.spine = spine.bones;
    this.spineIndex = new Map(spine.bones.map((b, k) => [b, k]));
    const S = spine.bones.length;
    /** Each spine bone's place along the body, at its middle. */
    this.u = spine.bones.map((_, k) => (spine.u[k] + (spine.u[k + 1] ?? spine.u[k])) / 2);
    /** Each spine bone's rest vector, forward and up. */
    this.boneVec = spine.bones.map((_, k) => {
      const a = spine.joints[k];
      const b = spine.joints[k + 1] ?? a;
      return /** @type {[number, number]} */ ([b[0] - a[0], b[2] - a[2]]);
    });

    /** @type {Limb[]} */
    this.limbs = this.plan.limbs.map((l) => this.bindLimb(l, feet));
    const total = this.limbs.reduce((s, l) => s + l.reach + 4 * l.blade * this.L, 0) || 1;
    for (const l of this.limbs) l.weight = (l.reach + 4 * l.blade * this.L) / total;

    // The trunk's own slope at rest, neck to the last limbs' hips: a body that stands upright lies down to swim.
    const lastK = this.limbs.length ? Math.max(...this.limbs.map((l) => this.spineIndex.get(l.parent) ?? 1)) : S - 1;
    const far = spine.joints[clamp(lastK, 2, spine.joints.length - 1)];
    const neck = spine.joints[1];
    this.slope = Math.atan2(neck[2] - far[2], Math.max(neck[0] - far[0], 1e-6));
    /** The spine joint the body pitches about: near its middle, so it tips in place. */
    this.pivotK = clamp(Math.round(0.5 * S), 1, S - 1);

    // How fast the blades must sweep: a small foot slips, a broad one holds the water.
    const blade = this.limbs.reduce((s, l) => s + l.blade, 0) / Math.max(1, this.limbs.length);
    this.slip = lerp(1.45, 0.7, smoothstep(0.002, 0.02, blade));
    /** How far a stroke carries the blade back, metres. */
    this.arc = this.limbs.length ? this.limbs.reduce((s, l) => s + l.reach * l.weight, 0) * 1.35 * this.plan.sweep : 1;

    /** The fins that are not feet, wings or the tail's. */
    this.finParts = query(anatomy, { tag: "fin", region: "app" }).filter((p) => !p.tags.includes("foot") && !p.tags.includes("caudal") && !p.tags.includes("wing"));
    /** The tail's fins, whose bones carry the spine's wave on. */
    this.caudals = query(anatomy, { tag: "caudal", region: "app" }).filter((p) => p.tags.includes("fin") && !p.tags.includes("tentacle"));

    const f = 1.5 * this.tempo;
    this.springs = {
      trim: new SecondOrder(0.7 * this.tempo, 0.85, 0),
      pitch: new SecondOrder(f, 0.55, 0),
      bob: new SecondOrder(f, 0.6, 0),
    };
    /** Each pair's girdle: where it is along the body, and its roll, sprung. */
    this.girdles = Array.from({ length: this.plan.pairs }, (_, i) => {
      const mine = this.limbs.filter((l) => l.pair === i);
      return {
        u: this.u[this.spineIndex.get(mine[0].parent) ?? 1],
        left: mine.find((l) => l.side > 0) ?? null,
        right: mine.find((l) => l.side < 0) ?? null,
        spring: new SecondOrder(f, 0.6, 0),
        yaw: 0,
        roll: 0,
      };
    });
    /** What the rig poses the trunk with, in the heading's frame (as the stride's pose). */
    this.pose = { pitch: new Float64Array(S), roll: new Float64Array(S), yaw: new Float64Array(S), up: 0, headPitch: 0, headRoll: 0 };
    this.reset();
  }

  /**
   * What a limb needs to be stroked, worked out once: the way it points at rest, its rest shape turned to point straight
   * out that way, and its foot's blade.
   * @param {SwimLimb} l
   * @param {import("./legs.js").Foot[]} feet
   * @returns {Limb}
   */
  bindLimb(l, feet) {
    const part = this.anatomy.parts[l.part];
    const segs = part.bones.length - 2;
    const bones = part.bones.slice(0, segs);
    const fan = part.bones.slice(segs);
    const hip = this.rest.restHead[bones[0]];
    const rel = [...bones.slice(1), fan[0]].map((b) => sub(this.rest.restHead[b], hip));
    const chord = norm(rel[rel.length - 1]);
    // Out from the body as far as it hangs at rest: under it for a dog's leg, level for a lizard's.
    const sprawl = l.side === 0 ? 0 : clamp(Math.atan2(Math.max(0, l.side * chord[1]), Math.max(0.05, -chord[2])), 0.04, 1.2);
    const r0 = /** @type {Vec3} */ ([0, l.side * Math.sin(sprawl), -Math.cos(sprawl)]);
    const turn = qfromTo(chord, r0);
    const foot0 = feet.find((f) => f.part === l.part) ?? null;
    // The blade at rest: along its toes, its back (the side away from the sole or palm) up for a foot, and the bone's own
    // up for a hand, whose rigblock keeps the hand's back there.
    const q0 = this.rest.restQ[fan[0]];
    const x = qrot(q0, [1, 0, 0]);
    let back = /** @type {Vec3} */ ([0, 0, 1]);
    if (l.role === "arm" && !foot0) {
      const z = qrot(q0, [0, 0, 1]);
      back = l.side * z[1] < 0 ? scale(z, -1) : z;
    }
    back = sub(back, scale(x, dot(back, x)));
    back = Math.hypot(...back) < 0.1 ? qrot(q0, [0, 0, 1]) : norm(back);
    // A foot whose toes hang down or back has its back to the front, as the leg above it does: its upper side would be its
    // sole, half a turn from where every stroke wants it.
    const front = qrot(qconj(turn), cross(cross(r0, [1, 0, 0]), qrot(turn, x)));
    if ((l.role !== "arm" || foot0) && Math.hypot(...front) > 0.2 && dot(back, front) < 0) back = norm(front);
    const rest = qfromBasis(x, cross(back, x), back);
    // The strokes it plays: a sprawled leg rows, one under the body paddles, and those between do some of each.
    const breast = this.plan.stroke === "breast";
    const drive = breast ? (l.role === "arm" ? [PULL, PULL] : [KICK, KICK]) : [PADDLE, ROW];
    const mix = breast ? 0 : smoothstep(0.35, 0.95, sprawl + (this.plan.stroke === "wave" ? 0.25 : 0));
    return {
      ...l,
      bones,
      fan,
      parent: this.anatomy.bones[bones[0]].parent,
      r0,
      sprawl,
      joints: [/** @type {Vec3} */ ([0, 0, 0]), ...rel.map((v) => qrot(turn, v))],
      base: bones.map((b) => qmul(turn, this.rest.restQ[b])),
      foot: qmul(turn, q0),
      footLocal: qmul(qconj(rest), q0),
      weight: 1,
      p: 0,
      power: 0,
      work: 0,
      pose: zeroPose(),
      foot0,
      drive,
      mix,
      treadStroke: l.role === "arm" ? TREAD_ARM : TREAD_LEG,
      held: GLIDE[l.role],
    };
  }

  reset() {
    /** The stroke clock, in cycles. */
    this.clock = 0.1;
    /** The stroke's rate now, Hz. */
    this.rate = 0;
    /** How much the body drives, coasts and treads water: they sum to 1. */
    this.drive = 0;
    this.glide = 0;
    this.tread = 1;
    /** How much of the body the water carries, 0 .. 1 (the rig sets it). */
    this.weight = 0;
    /** The thrust now against its mean over a cycle (1 is the mean). */
    this.push = 1;
    /** Which way each side's limbs drive, eased: 1 forward, -1 back. @type {[number, number]} */
    this.way = [1, 1];
    /** The turn asked for, eased, -1 .. 1. */
    this.turn = 0;
    this.effort = 0;
    for (const s of Object.values(this.springs ?? {})) s.reset(0);
    this.springs?.trim.reset(this.trimAt(0, 1));
    for (const g of this.girdles ?? []) g.spring.reset(0);
    this.pose?.pitch.fill(0);
    this.pose?.roll.fill(0);
    this.pose?.yaw.fill(0);
  }

  /** How far the trunk tips from its rest, nose down positive, for a mix of driving and treading. @param {number} drive @param {number} tread */
  trimAt(drive, tread) {
    const [run, stand] = TRIM[this.plan.stroke];
    // A body that stands upright treads as upright as it stands, no more.
    const still = this.plan.stroke === "breast" ? clamp(Math.max(this.slope, 0.45), 0.45, stand) : stand;
    // One that stands upright lies down most of the way, not flat: laid flat under a level head, its neck folds.
    const lying = Math.max(run, 0.3 * this.slope);
    const want = (lying * drive + still * tread) / Math.max(drive + tread, 1e-6);
    return (this.slope - want) * smoothstep(0.25, 0.6, this.plan.limbShare);
  }

  /**
   * How much the thrust pushes the body along now, as a factor on the speed it is driven to.
   */
  get surge() {
    const own = Math.max(smoothstep(0.3, 0.7, this.plan.limbShare), this.plan.fins === "row" ? 0.8 : 0);
    return 1 + SURGE * this.drive * own * clamp(this.push - 1, -1, 1.6);
  }

  /**
   * A step of the clock, every limb's pose, and the trunk's.
   * @param {number} dt
   * @param {{ throttle: number, steer: number, speed: number, vmax: number, finPhase: number }} m `finPhase`: the fins' clock
   */
  advance(dt, m) {
    const speedFrac = clamp(Math.abs(m.speed) / Math.max(m.vmax, 1e-6), 0, 1);
    const asked = Math.max(Math.abs(m.throttle), 0.6 * Math.abs(m.steer));
    const ease = 1 - Math.exp(-MOOD_RATE * dt);
    const wantDrive = smoothstep(0.02, 0.2, asked);
    const wantGlide = (1 - wantDrive) * smoothstep(0.12, 0.4, speedFrac);
    this.drive += (wantDrive - this.drive) * ease;
    this.glide += (wantGlide - this.glide) * ease;
    this.tread = Math.max(0, 1 - this.drive - this.glide);
    this.effort += (asked - this.effort) * ease;
    this.turn += (clamp(m.steer, -1, 1) - this.turn) * ease;

    const plan = this.plan;
    const breast = plan.stroke === "breast";
    const [slow, fast] = breast ? BREAST_HZ : DRIVE_HZ;
    const share = breast ? 0.3 : 0.42;
    // The rate at which the blades sweep back faster than the body goes forward, by what they slip.
    const kin = (Math.abs(m.speed) * (1 + this.slip) * share) / this.arc;
    const driving = clamp(kin, slow * this.tempo * (0.7 + 0.3 * this.effort), fast * this.tempo);
    const treading = TREAD_HZ * this.tempo;
    const rate = this.drive * driving + this.tread * treading + this.glide * GLIDE_RATE * treading;
    this.rate += (rate - this.rate) * (this.rate ? ease : 1);
    this.clock += this.rate * dt;

    // Backing up, or turning on the spot, a side's limbs push the other way: folded on the way back, long on the way forward.
    const onSpot = 1 - smoothstep(0.1, 0.45, Math.abs(m.throttle) + speedFrac);
    for (const i of [0, 1]) {
      const side = i ? -1 : 1;
      const ahead = m.throttle < -0.02 ? -1 : 1;
      const spin = side * this.turn > 0 ? lerp(1, -1, clamp(1.5 * onSpot * Math.abs(this.turn), 0, 1)) : 1;
      this.way[i] += (ahead * spin - this.way[i]) * ease;
    }

    // At speed a body its tail drives lays its limbs back; slow, it still uses them.
    const limbWork = lerp(1, smoothstep(0.3, 0.55, plan.limbShare), smoothstep(0.25, 0.7, speedFrac));
    let thrust = 0;
    let nose = 0;
    let lift = 0;
    for (const l of this.limbs) {
      l.p = this.clock + l.offset;
      l.p -= Math.floor(l.p);
      const way = l.side === 0 ? (this.way[0] + this.way[1]) / 2 : this.way[l.side > 0 ? 0 : 1];
      // The outer side sweeps further round a turn, the inner less.
      const uneven = 1 - l.side * this.turn * TURN_UNEVEN * this.drive;
      // Treading, legs pedal side against side; those of a `wave` keep their pairs together, as they swim.
      const treadAt = this.clock + (l.role === "arm" ? 0 : plan.stroke === "wave" ? l.offset : (l.side < 0 ? 0.5 : 0) + 0.25 * l.pair);
      let power = 0;
      for (const key of POSE_KEYS) {
        const a = this.stroke(l.drive[0], key, l.p, way);
        const b = l.mix > 0 ? this.stroke(l.drive[1], key, l.p, way) : a;
        let v = lerp(a, b, l.mix);
        if (key === "swing") v *= this.plan.sweep * clamp(0.72 + 0.28 * this.effort, 0, 1) * clamp(uneven, 0.4, 1.25);
        v = lerp(TUCK[key], v, limbWork);
        const t = l.treadStroke[key](treadAt);
        const held = limbWork < 1 ? lerp(TUCK[key], l.held[key], limbWork) : l.held[key];
        l.pose[key] = this.drive * v + this.tread * t + this.glide * held;
      }
      // Hind legs work a little further back than fore legs, a lone pair further still (a duck's).
      if (l.role === "hind" && !breast) l.pose.swing -= (plan.stroke === "alternate" ? 0.42 : plan.pairs > 1 ? 0.1 : 0) * (this.drive + 0.5 * this.tread);
      l.pose.swing = clamp(l.pose.swing, -1.5, 1.4);
      l.pose.reach = clamp(l.pose.reach, 0.3, REACH_MAX);
      power = lerp(l.drive[0].push(l.p), l.drive[1].push(l.p), l.mix) * limbWork * this.drive * clamp(uneven, 0.4, 1.25);
      l.power = power;
      const w = l.weight * power * way;
      thrust += w;
      // Treading, the strokes hold the body up rather than push it along: it still rides on them.
      const held = l.weight * TREAD_PUSH * this.tread * l.treadStroke.push(treadAt);
      l.work = power + TREAD_PUSH * this.tread * l.treadStroke.push(treadAt);
      // Limbs under the body push its nose up as they pull back; a breaststroke's kick puts it down again.
      nose += (w + held) * (breast ? (l.role === "arm" ? 1 : -0.7) : plan.pairs > 1 && l.pair === plan.pairs - 1 ? -0.5 : 1);
      lift += w * (breast && l.role !== "arm" ? 0.4 : 1) + held;
    }
    const mean = 0.5 * share * Math.max(this.drive * limbWork, 1e-3);
    this.push = this.limbs.length ? thrust / mean : 1;
    // Fins that row push the body along in the same way.
    if (plan.fins === "row" && plan.limbShare < 0.5) this.push = FIN_ROW.push(m.finPhase) / FIN_ROW_MEAN;
    const steady = 0.25 * TREAD_PUSH * this.tread;
    this.body(dt, { nose: nose - mean, lift: lift - mean - steady });
  }

  /**
   * A stroke's number at a phase, driving forward (`way` 1), backward (-1) or between: backward, the limb keeps its swing
   * but is long and broadside on the way forward and folded on the way back.
   * @param {Stroke} s
   * @param {keyof LimbPose} key
   * @param {number} p
   * @param {number} way
   */
  stroke(s, key, p, way) {
    const v = s[key](p);
    if (key === "swing" || way > 0.999) return v;
    return lerp(s[key](p + 0.5), v, (1 + way) / 2);
  }

  /**
   * The trunk with its strokes: trimmed to lie along its way, pitched and lifted by each push, rolled and twisted by the
   * side that pushes.
   * @param {number} dt
   * @param {{ nose: number, lift: number }} f
   */
  body(dt, f) {
    const { pose, plan, springs, u } = this;
    const S = this.spine.length;
    const own = smoothstep(0.25, 0.6, plan.limbShare);
    const trim = springs.trim.update(dt, this.trimAt(this.drive + this.glide, this.tread));
    const pitch = springs.pitch.update(dt, -STROKE_PITCH * own * f.nose * (plan.stroke === "breast" ? 1.6 : 0.8));
    // A still body, limbs or none, floats a little up and down, a breath to every other stroke.
    pose.up = springs.bob.update(dt, STROKE_BOB * this.L * own * f.lift * 2 + HOVER * this.L * this.tread * Math.sin(Math.PI * this.clock));
    // The girdles: each pair's stretch of spine turns with its limbs, the side that has swept back drawn back with it, and
    // rolls up on the side that pushes; so the shoulders and hips of a body paddling by diagonals twist against each other.
    const { girdles } = this;
    for (const g of girdles) {
      const both = g.left && g.right;
      g.yaw = g.left && g.right ? -0.5 * GIRDLE_YAW * own * (g.left.pose.swing - g.right.pose.swing) : 0;
      g.roll = g.spring.update(dt, both ? STROKE_ROLL * own * (/** @type {Limb} */ (g.left).work - /** @type {Limb} */ (g.right).work) : 0);
    }
    // A breaststroke rides a slow roll of the whole back: arched on the pull, stretched out in the glide.
    const arch = plan.stroke === "breast" ? 0.16 * own * this.drive : 0;
    for (let k = 0; k < S; k++) {
      // The neck takes up the trunk's tilt along its length, so the head can stay level.
      const neck = smooth(u[k] / 0.32);
      pose.pitch[k] = (trim + pitch) * lerp(0.35, 1, neck) + arch * neck * Math.sin(2 * Math.PI * (this.clock - 0.7 * u[k]));
      pose.yaw[k] = girdles.length && k > 0 ? along(girdles, u[k], "yaw") : 0;
      pose.roll[k] = girdles.length ? along(girdles, u[k], "roll") : 0;
    }
    pose.headPitch = 0.22 * (trim + pitch);
    pose.headRoll = 0.25 * pose.roll[Math.min(1, S - 1)];
  }

  /**
   * How far the body's middle moves from rest when the spine takes these pitches, the neck held: the rig moves the neck by
   * as much the other way, so a body tips about its middle and does not swing from its neck.
   * @param {ArrayLike<number>} pitch
   * @returns {[number, number]} forward and up, metres
   */
  tipping(pitch) {
    let x = 0;
    let z = 0;
    for (let k = 1; k < this.pivotK; k++) {
      const [vx, vz] = this.boneVec[k];
      const c = Math.cos(pitch[k]);
      const s = Math.sin(pitch[k]);
      x += vx * c + vz * s - vx;
      z += -vx * s + vz * c - vz;
    }
    return [x, z];
  }

  /**
   * How far a spine bone at `at` along the body turns with the swim wave now.
   * @param {number} at 0 nose .. 1 tail (a little past it for the tail's fin)
   * @param {{ power: number, wavelength: number, head: number, tail: number }} wave the physiology's
   * @param {number} phase the wave's clock, cycles
   * @param {number} speedFrac
   */
  waveTurn(at, wave, phase, speedFrac) {
    const plan = this.plan;
    const env = wave.head + (wave.tail - wave.head) * Math.pow(clamp(at, 0, 1), wave.power);
    let share = plan.waveShare;
    if (plan.tailFrom < 1 && at > plan.tailFrom) {
      // The tail behind the last limbs sweeps freely, whatever the trunk does.
      const back = smooth((at - plan.tailFrom) / Math.max(0.12, 1 - plan.tailFrom));
      share = Math.max(share, lerp(share, 0.75 * plan.tail, back));
    }
    return share * ((env * 2 * Math.PI) / wave.wavelength) * (0.18 + 0.82 * speedFrac) * Math.cos(2 * Math.PI * (phase - at / wave.wavelength));
  }

  /**
   * Lay every stroking limb from its posed hip.
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {(bone: number) => Quat} frameOf the frame a limb strokes in, by the spine bone it hangs from: the way that
   *   part of the body goes, without the trunk's own tilt
   * @param {number} weight 0 .. 1, how far to go from the pose the limb has (a walk's) to the stroke's
   */
  place(pose, frameOf, weight) {
    if (weight <= 1e-4) return;
    const { P, Q } = pose;
    for (const l of this.limbs) {
      const F = frameOf(l.parent);
      const v = l.pose;
      const out = l.side === 0 ? 0 : clamp(l.sprawl + v.spread, -0.12, 1.75);
      // The limb's own way out, the way it goes, and the hinge it swings on, in the stroke's frame.
      const r = /** @type {Vec3} */ ([0, l.side * Math.sin(out), -Math.cos(out)]);
      const hinge = cross(r, [1, 0, 0]);
      const dir = /** @type {Vec3} */ ([Math.sin(v.swing), r[1] * Math.cos(v.swing), r[2] * Math.cos(v.swing)]);
      // Solved in the stroke's own frame, from the rest shape pointed straight out: the bend plane is then carried through
      // less than a right angle or so whatever the limb's rest or the trunk's tilt, and a knee can never flip.
      const sol = foldChain(l.joints, scale(dir, v.reach * l.reach), hinge, REACH_MAX * l.reach);
      const n = l.bones.length;
      // The foot: along the shin, bent by `flex` about the hinge, its back ahead (broadside) or turned up (feathered).
      const shin = norm(sub(sol.points[n], sol.points[n - 1]));
      const toes = qrot(qaxis(hinge, v.flex), shin);
      let ahead = cross(hinge, toes);
      ahead = Math.hypot(...ahead) < 0.05 ? [1, 0, 0] : norm(ahead);
      // Feathered, its back turns to the side of the hinge that faces up (outwards, for a limb straight under the body).
      const edge = scale(hinge, l.side < 0 ? 1 : -1);
      const a = v.feather * 0.5 * Math.PI;
      let back = add(scale(ahead, Math.cos(a)), scale(edge, Math.sin(a)));
      back = norm(sub(back, scale(toes, dot(back, toes))));
      const wantFoot = qmul(qfromBasis(toes, cross(back, toes), back), l.footLocal);
      const carried = qmul(sol.turns[n - 1], l.foot);
      const footQ = turnWithin(carried, wantFoot, ANKLE_MAX);

      l.bones.forEach((b, k) => {
        const q = qmul(F, qmul(sol.turns[k], l.base[k]));
        Q[b] = weight >= 1 ? q : nlerp(Q[b], q, weight);
      });
      for (let k = 1; k < n; k++) P[l.bones[k]] = add(P[l.bones[k - 1]], qrot(Q[l.bones[k - 1]], this.rest.ploc[l.bones[k]]));
      const [f0, f1] = l.fan;
      const tip = l.bones[n - 1];
      P[f0] = add(P[tip], qrot(Q[tip], this.rest.ploc[f0]));
      const fq = qmul(F, footQ);
      Q[f0] = weight >= 1 ? fq : nlerp(Q[f0], fq, weight);
      P[f1] = add(P[f0], qrot(Q[f0], this.rest.ploc[f1]));
      // Toes curl towards the sole about the blade's own cross axis. An authored foot curls its own by its port.
      const byPort = l.foot0?.curlByPort || this.anatomy.parts[l.part].planned;
      const curl = byPort ? 0 : 0.8 * v.close;
      const cross0 = qrot(qmul(F, footQ), qrot(qconj(l.footLocal), [0, 1, 0]));
      const q1 = qmul(qaxis(cross0, curl), qmul(fq, this.rest.qloc[f1]));
      Q[f1] = weight >= 1 ? q1 : nlerp(Q[f1], q1, weight);
      if (l.foot0) l.foot0.curl = lerp(l.foot0.curl ?? 0, v.close * 0.9, weight);
    }
  }

  /**
   * The fins' turns, in the world, by the plan: `row` sweeps the paired fins back broadside and forward edge on, `flap`
   * beats them with their blades tilted into the way they go, `steer` holds them out as planes, sculls gently when still,
   * spreads them to brake and drops the one inside a turn. Fins on the midline sway behind the wave.
   * @param {(Quat | null)[]} worldRot
   * @param {(bone: number) => Quat} frameOf
   * @param {{ phase: number, speedFrac: number, wave: { power: number, wavelength: number, head: number, tail: number }, amount: number }} m
   *   `phase`: the wave's clock; `amount`: 0 .. 1, how much of the water's motion shows
   */
  fins(worldRot, frameOf, m) {
    const { phase, speedFrac, amount } = m;
    const plan = this.plan;
    for (const part of this.finParts) {
      const root = part.bones[0];
      const n = part.bones.length;
      const F = frameOf(this.anatomy.bones[root].parent);
      const fwd = qrot(F, [1, 0, 0]);
      const up = qrot(F, [0, 0, 1]);
      // Fins further back beat a little later.
      const p = phase - (part.at - 0.3) * 0.5;
      if (part.side === 0) {
        const sway = (/** @type {number} */ lag, /** @type {number} */ a) => qaxis(up, amount * a * (0.1 + 0.12 * speedFrac) * Math.sin(2 * Math.PI * (p - lag)));
        worldRot[root] = sway(0.2, 0.6);
        if (n >= 2) {
          worldRot[part.bones[n - 2]] = sway(0.3, 1);
          worldRot[part.bones[n - 1]] = sway(0.42, 1.5);
        }
        continue;
      }
      const side = part.side;
      const f1 = part.bones[n - 1];
      const d = norm(sub(this.anatomy.bones[f1].tail, part.joints[0]));
      // How far back it lies at rest from straight out, and how level its blade is (a level blade turns broadside, an
      // upright one is broadside to a sideways stroke already).
      const lies = Math.atan2(-d[0], Math.max(1e-3, Math.hypot(d[1], d[2])));
      const level = Math.abs(part.frame.plane[2]);
      const long = scale(qrot(F, d), side);
      const turnOf = (/** @type {number} */ back, /** @type {number} */ raise, /** @type {number} */ twist) => qmul(qaxis(fwd, side * raise * amount), qmul(qaxis(up, side * back * amount), qaxis(long, twist * amount)));
      const late = (/** @type {number} */ b, /** @type {number} */ r) => qmul(qaxis(fwd, side * r * amount), qaxis(up, side * b * amount));
      if (plan.fins === "flap") {
        const a = 0.3 + 0.24 * speedFrac;
        const beat = (/** @type {number} */ lag) => Math.sin(2 * Math.PI * (p - lag));
        // The leading edge dips on the way down and lifts on the way up, which is what throws the water back.
        worldRot[root] = turnOf(0, a * beat(0), -0.3 * (0.4 + 0.6 * speedFrac) * Math.cos(2 * Math.PI * p));
        if (n >= 2) {
          worldRot[part.bones[n - 2]] = late(0, 0.65 * a * beat(0.13));
          worldRot[f1] = late(0, 0.95 * a * beat(0.27));
        }
        continue;
      }
      // Rowing: the whole of a labriform's drive, and the gentle scull any still fish holds its place with.
      const row = plan.fins === "row" ? 0.45 + 0.55 * speedFrac : 0.4 * (1 - smoothstep(0.15, 0.6, speedFrac));
      const back = (/** @type {number} */ q) => row * FIN_ROW.back(q);
      // Steering: folded back along the body at speed, spread and turned to the flow to brake or on the inside of a turn.
      const brake = plan.fins === "row" ? 0 : clamp(this.glide * smoothstep(0.1, 0.5, speedFrac) + 0.8 * Math.max(0, side * this.turn) * speedFrac, 0, 1);
      const steer = plan.fins === "row" ? 0 : lerp(0.3 * speedFrac, -0.45, brake);
      const flutter = 0.07 * Math.sin(2 * Math.PI * p);
      const rest = lerp(0, -0.55 * lies, plan.fins === "row" ? 1 : row);
      worldRot[root] = turnOf(rest + back(p) + steer, row * FIN_ROW.raise(p) + flutter + 0.25 * brake, level * (1.15 * row * FIN_ROW.catch(p) + 0.8 * brake));
      if (n >= 2) {
        // The outer fin follows late, so it bows as it is dragged through the water.
        const lag = 0.6 * (back(p - 0.1) - back(p));
        worldRot[part.bones[n - 2]] = late(0.7 * lag, 0.05 * Math.sin(2 * Math.PI * (p - 0.12)));
        worldRot[f1] = late(lag, 0.08 * Math.sin(2 * Math.PI * (p - 0.25)));
      }
    }
    for (const part of this.caudals) {
      const up = qrot(frameOf(this.anatomy.bones[part.bones[0]].parent), [0, 0, 1]);
      const n = part.bones.length;
      part.bones.forEach((b, j) => {
        // The tail's fin carries the wave on past the last vertebra, bending behind the sweep.
        const at = 1 + (0.1 * j) / n;
        const turn = (/** @type {number} */ q) => this.waveTurn(1, m.wave, phase - (q - 1) / m.wave.wavelength, speedFrac);
        worldRot[b] = qaxis(up, amount * (0.45 * (turn(at + 0.1) - turn(at))));
      });
    }
  }
}

/**
 * The girdles' turn at a place along the body: easing in from the head, between one girdle and the next, and held past the last.
 * @param {{ u: number, yaw: number, roll: number }[]} at front to back
 * @param {number} u
 * @param {"yaw" | "roll"} key
 */
function along(at, u, key) {
  if (u <= at[0].u) return at[0][key] * smooth(u / Math.max(at[0].u, 1e-6));
  for (let i = 0; i + 1 < at.length; i++) if (u <= at[i + 1].u) return lerp(at[i][key], at[i + 1][key], smooth((u - at[i].u) / Math.max(at[i + 1].u - at[i].u, 1e-6)));
  return at[at.length - 1][key];
}

/**
 * One rotation taken towards another by no more than an angle, easing into the limit.
 * @param {Quat} from
 * @param {Quat} to
 * @param {number} most radians
 * @returns {Quat}
 */
function turnWithin(from, to, most) {
  let d = qmul(to, qconj(from));
  if (d[3] < 0) d = [-d[0], -d[1], -d[2], -d[3]];
  const s = Math.hypot(d[0], d[1], d[2]);
  const angle = 2 * Math.atan2(s, d[3]);
  if (angle <= 0.6 * most || s < 1e-9) return to;
  const soft = 0.6 * most;
  const room = most - soft;
  const kept = soft + room * (1 - Math.exp(-(angle - soft) / room));
  return qmul(qaxis([d[0] / s, d[1] / s, d[2] / s], kept), from);
}

/** @param {Quat} a @param {Quat} b @param {number} t @returns {Quat} */
export function nlerp(a, b, t) {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = [0, 1, 2, 3].map((i) => lerp(a[i], s * b[i], t));
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
