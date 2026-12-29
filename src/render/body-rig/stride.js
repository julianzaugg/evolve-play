// @ts-check
// The stride: how a body with legs walks, trots and runs. It replaces the reactive gait of `gait.js` with
// the structure Spore used (Hecker et al. 2008): authored gait styles (`gait-styles.js`), specialised onto
// whatever body the anatomy is, on one phase clock that everything is keyed to.
//
// Why phase-driven rather than solved: in the earlier gait the torso was solved each frame from where the
// feet stood and eased towards it, which damped the very motion that sells a walk (the hips' bob and sway
// came out flat), and feet stepped early whenever a clamp said so, which broke the rhythm and popped the
// knees. Here the clock is the single source of truth:
// 1. The clock runs at the cadence the speed and the legs give (dynamic similarity: stride from the Froude
//    number, Alexander's relative stride of 2.3 Fr^0.3), with gravity scaled so a creature moves like a
//    big Spore creature rather than a scurrying small animal (`GRAVITY`). Leg groups step at small whole
//    ratios of the longest legs' rate; each foot has its place in the cycle from the style's footfall order.
// 2. A foot is on the ground for the duty share of its cycle and pinned there; in its swing it follows
//    authored curves (lift, reach, sole roll) from where it left to where it will land: half a stance ahead
//    of where its hip will be, predicted from the body's speed and turn, re-aimed smoothly as input changes.
// 3. The body is posed from the same phase, before the legs: each group's hips rise and fall on the
//    support curve of its stance feet (a walk vaults, a run springs), roll towards the stance side, sway over
//    the stance foot and twist with the leg that is ahead; the spine between groups pitches to meet both,
//    the hips stay over their feet as the body leans (a tail swings on the rig's secondary motion, `swing.js`).
// 4. The legs reach their feet with the fold solver (`fold-ik.js`): every joint bends in proportion to its
//    rest bend, with soft IK near full stretch.
//
// Render-side, free of three and of randomness: the same inputs give the same pose.

import { findLegs, liftRange, softOut } from "./legs.js";
import { boneFrame, bowChain, layBow } from "./soft-limb.js";
import { smoothstep } from "./curves.js";
import { ballisticShare, blend, blendBallistic, GALLOP, GALLOP_LEAD, GALLOP_PAIR, HOP, STANCE_ROLL, STYLES, SWING_CURL, SWING_LIFT, SWING_REACH, SWING_ROLL, styleWeights, support, RUN, TROT, WALK } from "./gait-styles.js";
import { SWING_BEND, foldChain } from "./fold-ik.js";
import { addScaled, clamp, lerp, lerp3, qaxis, qmul, qrot } from "./math.js";
import { slerpQ } from "./gait.js";
import { SecondOrder, sizeTempo } from "./second-order.js";
import { PhaseDelay } from "./phase-delay.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("./legs.js").Foot} Foot */
/** @typedef {import("./legs.js").Group} Group */
/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */
/** @typedef {import("./gait-styles.js").GaitPlan} GaitPlan */
/** @typedef {import("./gait-styles.js").GaitPattern} GaitPattern */

/**
 * Gravity the gait is timed by, m/s^2: a quarter of Earth's, so a half-metre creature steps with the
 * cadence and stride of one about four times its size (Spore's creatures are metres long and walk with
 * slow, readable steps). Lower is slower, longer steps; 9.81 is a true small animal's scurry.
 */
export const GRAVITY = 9.81 / 4;

/** How fast a foot slides out from under one who sits down, in reaches of its leg a second. */
const SLIDES = 4;
/**
 * The body's lean into speed and bank into a turn ride on springs (`second-order.js`), not on lags: a body starting off
 * pitches forward a little past its lean and settles, and one stopping rocks back past upright and settles, which is
 * the follow-through that sells weight. Frequency in Hz at the reference body length (scaled by `sizeTempo`: a big
 * body rocks slowly), and damping (below 1 overshoots: lower rocks more; 0.5 let a mutated walker in the stride grid
 * stretch a planted leg past its reach and slide its foot). The previous lag had a time constant of 0.25 s.
 */
const LEAN_F = 1.1;
const LEAN_ZETA = 0.6;
const BANK_F = 1.0;
const BANK_ZETA = 0.6;

/** How steeply a walking tentacle's tip comes down to the ground it lies along. */
const SOFT_LIE = 0.35;
/** The nearest its end comes to its root, a share of its reach. */
const SOFT_NEAR = 0.5;

/** The shortest a standing leg is folded, hip to ankle, before its foot steps out to the side, a share of its reach; and how fast it goes, reaches a second. */
const SPREAD_AT = 0.5;
const SPREAD_RATE = 1.6;

/** The furthest a lean into speed lowers or raises a leg group's hips, a share of how high they stand. */
const LEAN_DROP = 0.1;

/** How far the head holds level against the body's pitch and roll (1 holds it still). */
const HEAD_HOLD = 0.7;
/** How much of the trunk's rocking a long neck keeps from the head end of it, and how many vertebrae make a neck long. */
const NECK_HOLD = 0.85;
const NECK_LONG = 4;

/**
 * How far a foot may sweep fore or aft of home, as a share of what the leg can reach there (0.97 of its
 * reach, from the standing hip, after its sideways splay). The legs' own measure (`legs.js`) lets the hips
 * sink only 14% and gives about 0.3 of the reach; the vaulting hips sink further at double support, so the
 * feet can sweep wider and short legs need not patter.
 */
const SWEEP = 0.85;

/**
 * Share of its reach a leg stands at, hip above foot. Lower than the legacy gait's 0.92: a leg needs room
 * to stretch as its foot sweeps fore and aft, and a slight crouch reads as alive and ready (Spore's
 * creatures stand with soft knees).
 */
const STAND_SHARE = 0.84;

/** Fastest a walk's steps come, in units of sqrt(g / hip height): past it the body breaks into a trot. */
const WALK_CADENCE = 0.42;
/** Fastest steps of any gait, in the same units; the test drive's top speed keeps the legs under it. */
const MAX_CADENCE = 0.62;

/**
 * How far a planted leg may reach, hip to ankle, as a share of its reach, before its heel lifts to help: just
 * inside where the fold solver's soft knees begin to fall short (`fold-ik.js`), so a planted foot is always reached.
 */
const HEEL_REACH = 0.93;
/**
 * How far the hip stands above the ankle for a leg: the leg as it was built (the editor's pose is the standing pose), else a
 * share of its reach.
 * @param {import("./legs.js").Foot} f
 */
function standUp(f) {
  return f.asBuilt ? f.stand : Math.sqrt(Math.max((STAND_SHARE * f.reach) ** 2 - f.lat * f.lat - f.dx * f.dx, (0.25 * f.reach) ** 2));
}

/** How far up from level (radians) the hips of two leg groups may stand before the body only walks and trots (see `steep`). */
const STEEP_SPINE = 0.6;

/** The refinement of the spine's pitch between leg groups: its passes, the most one pass turns a segment, and the most any spine bone may pitch (radians). */
const REFINE_ITERS = 8;
const REFINE_STEP = 0.3;
const PITCH_LIMIT = 1.3;

/** Where the heel starts to lift as a planted leg stretches, as a share of its reach. */
const HEEL_EASE = 0.84;
/** The most a heel lifts, radians (the foot near upright on its toes). */
const HEEL_MAX = 1.3;
/** The fastest a sole rolls, radians a second. */
const ROLL_RATE = 12;

/**
 * How far curled toes reach down below the ankle, as a share of the foot's length (ankle to its farthest toe pad) times
 * the sine of the curl: the toes are most of a foot's length, and an authored foot curls them at every joint. Measured on
 * the user's talon-footed body (2026-12-12): at 1 the pads dipped 12 mm into the ground in a run, at 2 the claws 17 mm;
 * at 3 the pads dip no further than with no curl at all and the claws about 12 mm at most.
 */
const CURL_REACH = 3;

/**
 * The most a planted foot's heading may differ from the body's, radians: the hips twist and the body turns over a planted
 * foot freely up to here (it keeps the heading it landed on), past it the foot is dragged round with them.
 */
const PLANT_TWIST = 0.6;

/**
 * The signed difference of two angles, a - b, in -pi .. pi.
 * @param {number} a
 * @param {number} b
 */
function angleDiff(a, b) {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * Where a point carried by the body will be once a pivot on the spine has moved and turned (`trailAhead`).
 * @param {Vec3} point
 * @param {Vec3} pivot
 * @param {[number, number, number]} move the pivot's move in x and y and its turn
 * @returns {Vec3}
 */
function predictPoint(point, pivot, move) {
  const c = Math.cos(move[2]);
  const s = Math.sin(move[2]);
  const rx = point[0] - pivot[0];
  const ry = point[1] - pivot[1];
  return [pivot[0] + move[0] + rx * c - ry * s, pivot[1] + move[1] + rx * s + ry * c, point[2]];
}

/** How much higher a foot is lifted wading deep, as a share of its step's height on land. */
const WADE_LIFT = 0.7;

/** How far out from the turn's centre the feet are taken to be when the body turns, in body lengths. */
const TURN_ARM = 0.3;
/** The least a foot lands to its own side of its partner, a share of how far apart the two stand. */
const BESIDE = 0.8;
/** How far a foot is let drift sideways in a turn before it steps, a share of how far apart a pair stands. */
const SHUFFLE = 0.7;
/** How far round the body may turn over a planted foot before it steps, radians. */
const SWUNG = 0.5;

/**
 * Share of the trot's top speed (what the legs can sweep at a trot's duty and the fastest cadence) at which the
 * plan's fastest gait (a run, a gallop) begins to take over, and the share at which it has: an animal changes into a
 * gait with shorter contact when the slower one runs out, which is also what lets it go faster.
 */
const FAST_FROM = 0.7;
const FAST_AT = 0.95;

/** A swinging foot's goal is left alone up to this share of its leg's reach, then eased in towards the hip. */
const SWING_EASE = 0.9;
/** The most a swinging foot asks of its leg, as a share of its reach (inside the fold solver's soft knees). */
const SWING_REACH_MAX = 0.97;

/**
 * How quickly the surge and nod follow their curve, per step: high enough to keep their shape, low enough to round off the
 * corner where one foot hands the body to the next.
 */
const SURGE_EASE = 9;

/** The most the difference between two leg groups' flights may pitch the body, radians. */
const FLY_PITCH = 0.3;

/** Where in a group's cycle, after its first foot lands, a gallop's spine is most gathered (arched). */
const GATHER_AT = 0.95;

/**
 * Which gaits a body has (Spore authored gait parameters per foot count): one foot hops; two leg groups of a left and
 * a right foot each, stepping at one cadence, gallop at speed; anything else runs.
 * @param {Foot[]} feet
 * @param {Group[]} groups
 * @returns {GaitPlan}
 */
export function gaitPlan(feet, groups) {
  if (feet.length === 1) return "lone";
  const pairs = groups.length === 2 && groups.every((g) => g.feet.length === 2 && g.feet[0].side * g.feet[1].side === -1);
  if (pairs && groups[0].ratio === groups[1].ratio) return "quad";
  return "any";
}

/**
 * @typedef {object} StrideMotion what the body is doing this frame
 * @property {number} speed m/s along the heading (negative backing up)
 * @property {number} omega turn rate, rad/s
 * @property {number} accel m/s^2 along the heading
 * @property {boolean} [hold] a clip keeps the feet planted (eating, a display): no new step starts, steps in the air land
 */

export class Stride {
  /**
   * @param {Anatomy} anatomy
   * @param {{ restQ: Quat[], restHead: Vec3[], qloc: Quat[], ploc: Vec3[] }} rest each bone's rest rotation and
   *   head, and both in its parent's frame
   * @param {{ still?: boolean }} [options] `still`: standing, the body does not breathe or shift its weight (the editor,
   *   where the body must not move as Spore's does not)
   */
  constructor(anatomy, rest, options = {}) {
    this.anatomy = anatomy;
    this.still = !!options.still;
    this.rest = rest;
    this.L = anatomy.length;
    /** The lean and the bank, sprung. */
    this.leanSpring = new SecondOrder(LEAN_F * sizeTempo(this.L), LEAN_ZETA, 0);
    this.bankSpring = new SecondOrder(BANK_F * sizeTempo(this.L), BANK_ZETA, 0);
    const found = findLegs(anatomy, rest.restQ, rest.restHead);
    /** @type {Foot[]} */
    this.feet = found.feet;
    /** @type {Group[]} */
    this.groups = found.groups;
    this.groundZ = found.groundZ;
    this.liftMin = found.liftMin;
    this.biped = this.feet.length === 2 && this.feet[0].side !== this.feet[1].side;
    /** Which gaits the body has: `lone` hops, `quad` gallops at speed, `any` runs. */
    this.plan = gaitPlan(this.feet, this.groups);
    const spine = anatomy.spine;
    /** Spine bone ids, head first. */
    this.spine = spine.bones;
    /** Spine index of each spine bone id. */
    this.spineIndex = new Map(spine.bones.map((b, k) => [b, k]));
    const S = spine.bones.length;
    /** Each spine bone's place along the body (0 nose .. 1 tail), at its middle. */
    this.u = spine.bones.map((_, k) => (spine.u[k] + (spine.u[k + 1] ?? spine.u[k])) / 2);
    /** Each spine bone's rest vector from its head to the next joint (x forward, z up). */
    this.boneVec = spine.bones.map((_, k) => {
      const a = spine.joints[k];
      const b = spine.joints[k + 1] ?? spine.joints[k];
      return /** @type {[number, number]} */ ([b[0] - a[0], b[2] - a[2]]);
    });

    // Per group: its hips' height above the ground standing, the lift that puts them there, its spine bone,
    // where its hips are, and a stance-weighted measure of its legs.
    this.groupInfo = this.groups.map((g) => {
      const hipH = g.feet.reduce((s, f) => s + f.stand + f.drop, 0) / g.feet.length;
      const lift = g.feet.reduce((s, f) => s + (f.restZ + standUp(f) - f.hipRest[2]), 0) / g.feet.length;
      const hip = /** @type {Vec3} */ ([0, 1, 2].map((i) => g.feet.reduce((s, f) => s + f.hipRest[i], 0) / g.feet.length));
      // The spine bone the group hangs from: the one most of its feet hang from (else the nearest).
      const k = this.spineIndex.get(g.feet[0].parent) ?? this.nearestSpine(g.u);
      for (const f of g.feet) {
        const up = standUp(f);
        const room = Math.sqrt(Math.max(0, (HEEL_REACH * f.step) ** 2 - up * up - f.lat * f.lat));
        f.range = Math.max(f.range, SWEEP * (room - f.dx));
      }
      // How far the hips must sit below standing for every foot to reach the ends of its sweep (fore and aft of home)
      // without stretching past where the heel must lift: a straight-legged body stands too tall to reach them. A walk's
      // vault puts the hips there anyway; a run, a hop or a gallop leaves and meets the ground at this height.
      let edge = 0;
      for (const f of g.feet) {
        const far = Math.abs(f.dx) + f.range;
        const low = Math.sqrt(Math.max(0, (HEEL_EASE * f.reach) ** 2 - far * far - f.lat * f.lat));
        edge = Math.max(edge, standUp(f) - low);
      }
      // The lowest the group's hips may be held: no leg's fold goes deeper than its solver allows, so lower than this
      // the ankles are left below the ground (a leg built nearly straight, beside others that stand the body low).
      const { floor } = liftRange(g.feet);
      return { hipH, lift, hip, k, floor, range: Math.min(...g.feet.map((f) => f.range)), edge: clamp(edge, 0, 0.25 * hipH) };
    });
    /**
     * Whether the spine between two leg groups stands steep (their hips more than `STEEP_SPINE` up from level): such a body
     * cannot follow a run's flights by pitching, because a steep spine hardly changes the groups' heights as it turns, so
     * it only walks and trots (a body stood upright on two leg pairs ran with all four feet in the air and its spine pitched
     * by more than a radian).
     */
    this.steep = (() => {
      const hips = this.groupInfo.map((i) => i.hip).sort((a, b) => b[0] - a[0]);
      for (let i = 0; i + 1 < hips.length; i++) if (Math.atan2(Math.abs(hips[i][2] - hips[i + 1][2]), Math.max(Math.abs(hips[i][0] - hips[i + 1][0]), 1e-9)) > STEEP_SPINE) return true;
      return false;
    })();
    // A steep spine cannot pitch the groups' standing heights apart (see `steep`), so such a body stands at one height: every
    // group at the same lift, the nearest to what its legs like that every group's legs allow (else that the deepest folds
    // need). `standRoom` keeps builds to where there is such a height.
    if (this.steep) {
      const gi = this.groupInfo;
      const range = gi.map((_, k) => liftRange(this.groups[k].feet));
      const exact = gi.map((_, k) => liftRange(this.groups[k].feet, true));
      let lo = Math.max(...range.map((r) => r.floor));
      let hi = Math.min(...range.map((r) => r.ceil));
      if (lo > hi) {
        lo = Math.max(...exact.map((r) => r.floor));
        hi = Math.min(...exact.map((r) => r.ceil));
      }
      const mean = gi.reduce((q, i) => q + i.lift, 0) / gi.length;
      const common = lo <= hi ? clamp(mean, lo, hi) : lo;
      for (const i of gi) i.lift = common;
    }
    /** The spine bones ahead of every limb are its neck: how much of the trunk's rocking each takes on, less and less to the head. */
    this.neckK = Math.min(S, ...anatomy.parts.filter((p) => p.role).map((p) => p.segment));
    this.neckGive = spine.bones.map((_, k) => 1 - NECK_HOLD * smoothstep(0, 1, clamp((this.neckK - k) / Math.max(NECK_LONG, this.neckK - 1), 0, 1)));
    /** The longest legs' group, which sets the clock. */
    this.lead = this.groups.length ? this.groups.reduce((best, g, i) => (g.reach > this.groups[best].reach ? i : best), 0) : 0;
    /** How long each foot's toes are (from the ankle to the toe joint), for the roll's lift and the toe's counter-turn. */
    this.toeLen = this.feet.map((f) => (f.soft ? 0 : Math.hypot(...rest.ploc[f.fan[1]])));
    /**
     * How long each foot is, ankle to its farthest contact (a toe pad), for how far its curled toes reach down; the toe
     * bone alone is a short stand-in on an authored foot, whose toes are several times longer.
     */
    this.footLen = this.feet.map((f, i) => Math.max(this.toeLen[i], ...anatomy.parts[f.part].rays.map((r) => r.length)));
    /** How far each foot rolls: a hoof or a stub hardly at all, a long foot fully. */
    this.rollShare = this.feet.map((f, i) => {
      const part = anatomy.parts[f.part];
      const hoof = anatomy.rigid.some((r) => r.part === f.part && r.kind === "hoof");
      const long = clamp(this.toeLen[i] / Math.max(0.12 * f.reach, 1e-9), 0, 1);
      return (hoof ? 0.3 : 1) * (0.35 + 0.65 * long) * (part.rays.length ? 1 : 0.6);
    });

    // The tail: spine bones behind the last group's hips, which the rig swings (`swing.js`).
    const lastU = this.groups.length ? Math.max(...this.groups.map((g) => g.u)) : 1;
    /** Spine indices of the tail bones, front to back. */
    this.tailK = [];
    for (let k = 1; k < S; k++) if (this.u[k] > lastU + 0.04) this.tailK.push(k);

    /** Output of `advance`, read by the rig before it poses the body. */
    this.pose = {
      /** Pitch (nose down positive), roll (left up positive) and yaw of each spine bone, in the heading's frame. */
      pitch: new Float64Array(S),
      roll: new Float64Array(S),
      yaw: new Float64Array(S),
      /** The neck anchor's offset from rest: forward, left, up (heading frame). */
      anchor: /** @type {Vec3} */ ([0, 0, 0]),
      /** The head's own pitch and roll after holding level. */
      headPitch: 0,
      headRoll: 0,
    };
    /** Steps taken by the longest legs. */
    this.clock = 0;
    this.reset();
  }

  /** @param {number} u */
  nearestSpine(u) {
    let best = 1;
    for (let k = 1; k < this.u.length; k++) if (Math.abs(this.u[k] - u) < Math.abs(this.u[best] - u)) best = k;
    return best;
  }

  /** Forget all motion: the feet are planted at home afresh on the next placing. */
  reset() {
    this.clock = 0;
    this.rate = 0;
    this.time = 0;
    this.ready = false;
    /** How deep it wades, 0 dry .. 1 about to float (the rig sets it). */
    this.wade = 0;
    /** Whether the trunk is stooping over the legs, which then fold as deep as they can (the rig sets it). */
    this.stooping = false;
    /** Whether it sits or bows: its feet then give way to its legs. */
    this.settles = false;
    /** How far each foot has slid out for that, metres. @type {Map<Foot, number>} */
    this.slid = new Map();
    this.dt = 1 / 60;
    /** A weight for each of `STYLES` (walk, trot, run, hop, gallop), eased. */
    this.weights = styleWeights(0, this.plan);
    /** How much of the gait's motion plays (0 standing .. 1 walking or faster), eased. */
    this.amp = 0;
    this.duty = WALK.duty;
    this.stride = 0;
    this.groupZ = this.groups.map(() => 0);
    this.groupRoll = this.groups.map(() => 0);
    this.groupYaw = this.groups.map(() => 0);
    /** How high each group's hips are flying above where they would stand (ballistic gaits), for the feet to tuck by. */
    this.groupAir = this.groups.map(() => 0);
    /** Each group's place in its own cycle since its first foot landed (0 .. 1), and the share of it that it has a foot down. */
    this.groupPhase = this.groups.map(() => 0);
    this.groupContact = this.groups.map(() => 1);
    /** A body on one group tips nose up rising and nose down falling (ballistic gaits), eased. */
    this.hopPitch = 0;
    /**
     * The body's motions before they are scaled, written against the clock so each can be read back trailing the feet by its
     * own share of a cycle (`GaitLag`): per group its support, roll and twist; for the body its sway and its surge.
     */
    this.delay = {
      bob: this.groups.map(() => new PhaseDelay()),
      roll: this.groups.map(() => new PhaseDelay()),
      twist: this.groups.map(() => new PhaseDelay()),
      sway: new PhaseDelay(),
      surge: new PhaseDelay(),
    };
    /** The body's run ahead of and fall back behind its path through a step, m, and a one-group body's nod, radians, eased. */
    this.surge = 0;
    this.nod = 0;
    this.sway = 0;
    this.lean = 0;
    this.bank = 0;
    this.leanSpring.reset(0);
    this.bankSpring.reset(0);
    for (const f of this.feet) {
      f.offset = f.want = this.patternOffset(f, this.patternOf(this.weights));
      f.crossed = 0;
      f.swinging = false;
      f.progress = 0;
      f.stanceT = 0.5;
      f.slideX = 0;
      f.roll = 0;
      f.prevRoll = 0;
      f.rollLift = 0;
      f.off = 0;
      f.out = 0;
    }
  }

  /**
   * The most the body's speed may be, from the legs: their fastest steps at the longest stride a run's
   * stance can sweep, so short legs make a slow creature (as in Spore) instead of a frantic one.
   */
  get speedCap() {
    if (this.steep) return this.trotCap;
    const fast = this.plan === "lone" ? HOP : this.plan === "quad" ? GALLOP : RUN;
    return this.capAt(fast);
  }

  /** The fastest the legs carry the body at a trot: past most of it, the plan's fastest gait takes over. */
  get trotCap() {
    return this.plan === "lone" ? this.capAt(HOP) : this.capAt(TROT);
  }

  /**
   * The fastest the legs can carry the body in a style: each group at the fastest cadence, each foot sweeping as far as
   * it can through the style's stance. The shorter the contact, the longer the stride the same sweep allows.
   * @param {import("./gait-styles.js").GaitStyle} style
   */
  capAt(style) {
    if (!this.feet.length) return Infinity;
    let cap = Infinity;
    for (let gi = 0; gi < this.groups.length; gi++) {
      const info = this.groupInfo[gi];
      const rate = MAX_CADENCE * Math.sqrt(GRAVITY / Math.max(info.hipH, 1e-6)) / this.groups[gi].ratio;
      cap = Math.min(cap, rate * this.groups[gi].ratio * ((1.9 * info.range) / (style.duty + (this.feet.length > 2 ? style.dutyMany : 0))));
    }
    return cap;
  }

  /**
   * The fastest the body may turn on these legs, rad/s: the feet sweep round with the turn about a third of
   * the body out, and may go no faster than they can at a trot on a straight. A big creature turns slowly.
   */
  get turnCap() {
    return this.trotCap / (TURN_ARM * this.L);
  }

  /**
   * The footfall order of the style with the most weight.
   * @param {ArrayLike<number>} w
   * @returns {GaitPattern}
   */
  patternOf(w) {
    let best = 0;
    for (let i = 1; i < STYLES.length; i++) if (w[i] > w[best]) best = i;
    return STYLES[best].pattern;
  }

  /**
   * A foot's place in the cycle for a footfall order: a lateral sequence runs from the back along each side,
   * the sides half a cycle apart; diagonal pairs put neighbours on a side, and opposite legs, half a cycle apart;
   * together, every foot of a group lands at once (groups half a cycle apart, back first); a gallop lands the hind
   * pair a beat apart and the fore pair `GALLOP_LEAD` later. A foot lands when its clock passes minus its offset.
   * @param {Foot} f
   * @param {GaitPattern} pattern
   */
  patternOffset(f, pattern) {
    const rank = f.rank ?? 0;
    const n = f.rankOf ?? 1;
    const wrap = (/** @type {number} */ v) => ((v % 1) + 1) % 1;
    if (pattern === "together") return wrap(-(rank / n) * 0.5);
    if (pattern === "gallop") return wrap(-((rank / Math.max(1, n - 1)) * GALLOP_LEAD + (f.side === 1 ? 0 : GALLOP_PAIR)));
    // A foot with a larger offset reaches its trigger sooner, so the ranks forward of the hind legs take smaller ones:
    // hind left, fore left, hind right, fore right (with + here it ran backwards, a diagonal-sequence walk).
    if (pattern === "lateral") return (((f.side === 1 ? 0 : 0.5) - (rank / n) * 0.5) % 1 + 1) % 1;
    return ((rank + (f.side === 1 ? 0 : 1)) % 2) * 0.5;
  }

  /**
   * Advance the clock and every foot's place in its cycle, and pose the body for this frame (`this.pose`).
   * Call before the body is posed; `place` after.
   * @param {number} dt
   * @param {StrideMotion} m
   */
  advance(dt, m) {
    this.time += dt;
    if (!this.feet.length) return;
    const lead = this.groupInfo[this.lead];
    const h = Math.max(lead.hipH, 1e-6);
    // The speed the feet must keep up with: the body's, or the turn's at the feet.
    const vEff = Math.max(Math.abs(m.speed), Math.abs(m.omega) * TURN_ARM * this.L);
    const froude = (vEff * vEff) / (GRAVITY * h);
    // A walk whose stride the legs cannot sweep at a walk's cadence breaks into a trot, whatever its Froude number.
    const many0 = this.feet.length > 2 ? 1 : 0;
    const walkDuty = WALK.duty + many0 * WALK.dutyMany;
    let walkRate = 0;
    for (let gi = 0; gi < this.groups.length; gi++) walkRate = Math.max(walkRate, vEff / ((1.9 * this.groupInfo[gi].range) / walkDuty));
    const pressed = walkRate / (WALK_CADENCE * Math.sqrt(GRAVITY / h));
    // And a trot the legs can hardly keep up breaks into the plan's fastest gait (a run, a gallop).
    const fastPressed = vEff / Math.max(this.trotCap, 1e-9);
    const fast = fastPressed > FAST_FROM ? 1.3 + 0.9 * clamp((fastPressed - FAST_FROM) / (FAST_AT - FAST_FROM), 0, 1) : 0;
    const want = styleWeights(Math.max(froude, 0.32 + 0.3 * clamp((pressed - 0.85) / 0.3, 0, 1), fast), this.plan);
    if (this.steep) {
      want[1] += want[2] + want[4];
      want[2] = want[4] = 0;
    }
    const ease = 1 - Math.exp(-3 * dt);
    for (let i = 0; i < STYLES.length; i++) this.weights[i] += (want[i] - this.weights[i]) * ease;
    const w = this.weights;
    // The gait's motion plays in full from a slow walk up.
    const vRef = Math.sqrt(0.12 * GRAVITY * h);
    this.amp += (clamp(vEff / vRef, 0, 1) - this.amp) * (1 - Math.exp(-5 * dt));
    const many = this.feet.length > 2 ? 1 : 0;
    const duty = clamp(blend(w, (s) => s.duty + many * s.dutyMany), 0.25, 0.85);
    this.duty = duty;

    // Footfall order: the leading style's (lateral for a walk, diagonal for a trot or run, a gallop's beats), eased round
    // the circle the short way. Easing a
    // foot back (a later place in the cycle) lengthens whatever it is doing, so a planted foot is only ever eased
    // forward: eased back, its stance outran its reach, the overstretch step jumped it forward again, and the two
    // fought every cycle (the hound's front feet stepped together).
    const pattern = this.patternOf(w);
    for (const f of this.feet) {
      f.want = this.patternOffset(f, pattern);
      let d = f.want - f.offset;
      d -= Math.round(d);
      f.offset += clamp(d, f.swinging ? -0.5 * dt : 0, 0.5 * dt);
    }

    // Cadence: the stride the speed asks for, no longer than each group's feet can sweep through a stance.
    const lambda = clamp(2.3 * Math.pow(Math.max(froude, 1e-6), 0.3), 0.45, 3);
    const strideLead = lambda * h;
    // Below a crawl the body is standing: the clock runs only to settle the feet.
    const moving = vEff > 0.01 * this.L;
    let rate = moving ? vEff / strideLead : 0;
    for (let gi = 0; gi < this.groups.length; gi++) {
      const sMax = (1.9 * this.groupInfo[gi].range) / duty;
      if (moving) rate = Math.max(rate, vEff / (this.groups[gi].ratio * sMax));
    }
    // In a turn the feet are swept sideways too, and there the room is only what lies between a pair: narrow, it takes
    // short quick steps round, as an animal shuffles about.
    if (moving && m.omega) {
      const aside = Math.abs(m.omega) * TURN_ARM * this.L;
      // And a pair left standing while the body swings round over it ends up one foot behind the other, then crossed.
      let quick = (Math.abs(m.omega) * duty) / SWUNG;
      for (let gi = 0; gi < this.groups.length; gi++) {
        const { feet, ratio } = this.groups[gi];
        const apart = feet.length > 1 ? Math.abs(feet[0].ankleLocal[1] - feet[1].ankleLocal[1]) : 0;
        if (apart > 1e-6) quick = Math.max(quick, (aside * duty) / (SHUFFLE * apart * ratio));
      }
      rate = Math.max(rate, Math.min(quick, MAX_CADENCE * Math.sqrt(GRAVITY / h)));
    }
    // Standing, the clock keeps going (at a slow walk's cadence) only until every foot is home and down.
    const settle = Math.sqrt((0.15 * GRAVITY) / h) / (2.3 * Math.pow(0.15, 0.3));
    const unsettled = this.feet.some((f) => f.swinging || (f.off ?? 0) > 0.05 * f.reach);
    if (rate < settle && unsettled && this.ready) rate = Math.max(rate, settle);
    this.rate = rate;
    this.stride = rate > 0 ? vEff / rate : 0;
    this.clock += rate * dt;

    // Each foot: lift when its clock passes its trigger, fly, and come down.
    for (const f of this.feet) {
      const g = this.groups[f.group];
      const gr = rate * g.ratio;
      let u = g.ratio * this.clock + f.offset;
      let frac = u - Math.floor(u);
      let crossed = Math.floor(u - duty);
      // A planted foot left far behind (a sudden turn or reversal) steps now, and its place in the cycle jumps
      // to its step trigger so the rest of its cycle stays in order; its offset eases back into the pattern.
      const stretched = !m.hold && !f.swinging && this.ready && gr > 0 && ((f.off ?? 0) > 1.6 * Math.max(f.range, 0.15 * f.reach) || (f.stretch ?? 0) > 0.985);
      if (stretched) {
        f.offset += duty - frac + 1e-6;
        u = g.ratio * this.clock + f.offset;
        frac = u - Math.floor(u);
        crossed = Math.floor(u - duty);
        // It lifts now, whether or not its trigger was already spent this cycle.
        f.crossed = crossed - 1;
      }
      // Standing, a foot already home lets its trigger pass: only feet out of place take settling steps.
      const settled = !moving && (f.off ?? 0) <= 0.05 * f.reach;
      if (!m.hold && !f.swinging && this.ready && crossed > f.crossed && gr > 0 && !settled) {
        f.swinging = true;
        f.progress = 0;
        f.lift = [...f.plant];
        f.liftYaw = f.yaw;
        f.fresh = true;
      }
      f.crossed = crossed;
      if (f.swinging) {
        const swingRate = gr / Math.max(1 - duty, 1e-3);
        // Keep pace with the clock: a foot behind its place catches up, one ahead never waits in the air.
        const phaseT = frac >= duty ? (frac - duty) / (1 - duty) : 1;
        let step = swingRate * dt;
        if (phaseT > f.progress + step) step = Math.min(phaseT - f.progress, 2 * step);
        f.progress = Math.min(1, f.progress + step);
        f.swingTime = 1 / Math.max(swingRate, 1e-3);
        f.stanceTime = duty / Math.max(gr, 1e-3);
        f.stanceT = 0;
      } else {
        // A foot down while its clock says it is in the air has just landed early (or its trigger was spent on an
        // early step): it is at the start of its stance, not the end.
        f.stanceT = frac < duty ? clamp(frac / Math.max(duty, 1e-6), 0, 1) : 0;
      }
    }

    this.bodyMotion(dt, m, w);
  }

  /**
   * The body's motion from the feet's places in their cycles: each group's height, roll and twist, the
   * sideways sway and forward lean, then the spine's pitch, roll and yaw bone by bone, the neck anchor,
   * the head held level.
   * @param {number} dt
   * @param {StrideMotion} m
   * @param {number[]} w
   */
  bodyMotion(dt, m, w) {
    const amp = this.amp;
    const G = this.groups.length;
    /** How much of the gait is ballistic (a hop, a gallop): the body flies between contacts. */
    const wBall = ballisticShare(w);
    const air = blendBallistic(w, (s) => s.air);
    const crouch = blendBallistic(w, (s) => s.crouch);
    let leadV = 0;
    let leadVz = 0;
    let swayAll = 0;
    // Each group's flight, from the clock; on several groups the flights are scaled together so that no two neighbours
    // differ by more than their spacing allows (`FLY_PITCH`): groups whose hips nearly stack (a curled or tiny body)
    // would otherwise pitch the spine between them right over.
    const flights = this.groups.map((_, gi) => this.ballistic(gi, air * this.groupInfo[gi].hipH, crouch * this.groupInfo[gi].hipH));
    let flyScale = 1;
    for (let i = 0; i + 1 < G; i++) {
      const a = this.groupInfo[i];
      const b = this.groupInfo[i + 1];
      const diff = Math.abs(flights[i].z - flights[i + 1].z);
      // A spine that stands steep (front and back legs of very different heights) raises one end by turning less and
      // less as it nears upright, so it must turn far more for the same rise: its spacing counts as foreshortened by how
      // steep it stood last frame.
      const span = Math.hypot(a.hip[0] - b.hip[0], a.hip[2] - b.hip[2]);
      const most = FLY_PITCH * span * Math.max(0.05, Math.cos(this.pose.pitch[b.k]));
      if (diff > most) flyScale = Math.min(flyScale, most / diff);
    }
    for (let gi = 0; gi < G; gi++) {
      const g = this.groups[gi];
      const info = this.groupInfo[gi];
      let cMax = 0;
      let roll = 0;
      let twist = 0;
      for (const f of g.feet) {
        const c = f.swinging ? 0 : support(f.stanceT);
        cMax = Math.max(cMax, c);
        roll += f.side * c;
        swayAll += f.side * c;
        twist += f.side * clamp((f.slideX ?? 0) / Math.max(f.range, 1e-6), -1.2, 1.2);
      }
      // Each motion trails the feet by its own share of the cycle (Spore's per-axis phase offsets).
      const dl = this.delay;
      dl.bob[gi].push(this.clock, cMax);
      dl.roll[gi].push(this.clock, clamp(roll, -1, 1));
      dl.twist[gi].push(this.clock, clamp(twist / g.feet.length, -1, 1));
      cMax = dl.bob[gi].read(blend(w, (s) => s.lag.bob));
      roll = dl.roll[gi].read(blend(w, (s) => s.lag.roll));
      twist = dl.twist[gi].read(blend(w, (s) => s.lag.twist)) * g.feet.length;
      // A walk vaults (high in mid-stance), a trot or run springs (low in mid-stance, high in flight).
      let bob = 0;
      for (let s = 0; s < STYLES.length; s++) if (w[s] && STYLES[s].bobKind !== "ballistic") bob += w[s] * STYLES[s].bob * 2 * (STYLES[s].bobKind === "vault" ? cMax - 0.62 : 0.42 - cMax);
      const fly = flights[gi];
      fly.z *= flyScale;
      if (gi === this.lead) {
        leadV = fly.v0;
        leadVz = fly.vz;
      }
      this.groupAir[gi] = amp * wBall * Math.max(0, fly.z);
      // Followed closely but not instantly: a foot that leaves early (a sudden turn) must not jolt the body. A body in
      // flight follows its arc more closely, or it would still be falling when its feet land.
      const k = this.ready ? 1 - Math.exp(-(22 + 50 * wBall) * dt) : 1;
      this.groupZ[gi] += (Math.max(info.floor, info.lift + amp * info.hipH * bob + amp * wBall * (fly.z - info.edge)) - this.groupZ[gi]) * k;
      this.groupRoll[gi] += (amp * blend(w, (s) => s.roll) * clamp(roll, -1, 1) - this.groupRoll[gi]) * k;
      this.groupYaw[gi] += (-amp * blend(w, (s) => s.twist) * clamp(twist / g.feet.length, -1, 1) - this.groupYaw[gi]) * k;
    }
    const hLead = this.groupInfo[this.lead].hipH;
    // Standing, the body breathes and shifts its weight from foot to foot, slowly.
    const idle = this.still ? 0 : 1 - amp;
    this.delay.sway.push(this.clock, clamp(swayAll / G, -1, 1));
    const swayWant = amp * hLead * blend(w, (s) => s.sway) * this.delay.sway.read(blend(w, (s) => s.lag.sway)) + idle * 0.03 * hLead * Math.sin(2 * Math.PI * 0.11 * this.time);
    this.sway += (swayWant - this.sway) * (this.ready ? 1 - Math.exp(-14 * dt) : 1);
    for (let gi = 0; gi < G; gi++) this.groupZ[gi] += idle * 0.012 * this.groupInfo[gi].hipH * Math.sin(2 * Math.PI * 0.32 * this.time);
    // A body on one group of legs tips up as it rises and down as it falls (on several, the groups' heights pitch it).
    const pitchWant = -amp * wBall * blendBallistic(w, (s) => s.pitch) * (leadV > 1e-9 ? clamp(leadVz / leadV, -1, 1) : 0);
    this.hopPitch += (pitchWant - this.hopPitch) * (this.ready ? 1 - Math.exp(-12 * dt) : 1);
    // Lean into speed and acceleration, and bank into a turn.
    const leanWant = amp * blend(w, (s) => s.lean) + clamp(0.05 * m.accel / GRAVITY, -0.12, 0.12);
    const bankWant = clamp(-0.12 * m.omega * Math.abs(m.speed) / Math.max(Math.sqrt(GRAVITY * hLead), 1e-6), -0.2, 0.2);
    if (this.ready) {
      this.lean = this.leanSpring.update(dt, leanWant);
      this.bank = this.bankSpring.update(dt, bankWant);
    } else {
      this.leanSpring.reset((this.lean = leanWant));
      this.bankSpring.reset((this.bank = bankWant));
    }
    // The surge (Spore's sagittal offset): through each stance the body runs ahead of its path as a foot lands and falls
    // back behind it as the foot pushes off, slowest over the stance leg; as the next foot lands it catches up. Each
    // stance foot's place in its stance, weighted by how much of the body it carries, so a foot fades in and out of it
    // smoothly and two feet down share it. A one-group body also nods with it: nose down as a foot takes its weight.
    {
      let sum = 0;
      let carry = 0;
      for (const f of this.groups[this.lead].feet) {
        if (f.swinging) continue;
        const c = support(f.stanceT);
        sum += c * Math.cos(Math.PI * f.stanceT);
        carry += c;
      }
      this.delay.surge.push(this.clock, sum / Math.max(carry, 0.3));
      const k = this.ready ? 1 - Math.exp(-SURGE_EASE * Math.max(this.rate, 0.5) * dt) : 1;
      const surgeWant = amp * hLead * blend(w, (s) => s.surge) * this.delay.surge.read(blend(w, (s) => s.lag.surge));
      const nodWant = G === 1 ? amp * blend(w, (s) => s.nod) * this.delay.surge.read(blend(w, (s) => s.lag.nod)) : 0;
      this.surge += (surgeWant - this.surge) * k;
      this.nod += (nodWant - this.nod) * k;
    }

    // The spine: pitch so each group's hips stand at their height, roll and yaw between the groups.
    const S = this.spine.length;
    const { pitch, roll, yaw } = this.pose;
    const order = this.groups.map((_, i) => i).sort((a, b) => this.groups[a].u - this.groups[b].u);
    const z = order.map((gi) => this.groupZ[gi]);
    const info = order.map((gi) => this.groupInfo[gi]);
    if (G > 1) {
      // A body on several groups leans by lowering its front and raising its back.
      const span = info[0].hip[0] - info[G - 1].hip[0];
      // No further than its legs have room for: a long body on short legs would push its front feet into the ground.
      for (let i = 0; i < G; i++) {
        const down = span > 0 ? Math.sin(this.lean) * (info[i].hip[0] - (info[0].hip[0] + info[G - 1].hip[0]) / 2) : 0;
        z[i] = Math.max(info[i].floor, z[i] - clamp(down, -LEAN_DROP * info[i].hipH, LEAN_DROP * info[i].hipH));
      }
    }
    /** Segment pitches between consecutive groups (nose down positive when the back is higher). */
    const seg = [];
    for (let i = 0; i + 1 < G; i++) seg.push(Math.atan2(z[i + 1] - z[i], Math.max(info[i].hip[0] - info[i + 1].hip[0], 1e-6)));
    const pitchOf = (/** @type {number} */ k) => {
      if (G === 1) return this.lean + this.hopPitch + this.nod;
      for (let i = 0; i + 1 < G; i++) if (k <= info[i + 1].k) return seg[i];
      return seg[G - 2];
    };
    for (let k = 0; k < S; k++) pitch[k] = pitchOf(k);
    // A gallop's spine gathers (arches, the hind feet reaching under the body) as the hind pair lands, and stretches
    // out (dips) half a cycle later as the fore pair reaches: each stretch of spine between two groups bends as one
    // arc, its front half rising towards the back and its back half falling. The groups' heights are met below.
    const flex = amp * blend(w, (s) => s.flex);
    if (G > 1 && flex > 1e-4) {
      const bend = flex * Math.cos(2 * Math.PI * (this.groupPhase[order[G - 1]] - GATHER_AT));
      for (let i = 0; i + 1 < G; i++) {
        const n = info[i + 1].k - info[i].k;
        if (n < 2) continue;
        // A stretch of spine that stands steep (legs of very different heights) does not arch as well.
        const level = Math.max(0, Math.cos(seg[i]));
        for (let j = 1; j <= n; j++) pitch[info[i].k + j] += level * level * bend * Math.cos((Math.PI * (j - 0.5)) / n);
      }
    }
    // A neck gives as the trunk rocks, so the head rides steady: the more of it there is, the steadier.
    for (let k = 1; k < this.neckK; k++) pitch[k] *= this.neckGive[k];
    // Refine: the chain's real heights at each group's hips, from the neck, and the segments turned to meet them.
    let anchorX = 0;
    let anchorZ = 0;
    for (let iter = 0; iter < REFINE_ITERS; iter++) {
      const d0 = this.hipDisplacement(info[0], pitch);
      anchorX = -d0[0];
      anchorZ = z[0] - d0[1];
      for (let i = 1; i < G; i++) {
        const di = this.hipDisplacement(info[i], pitch);
        const err = z[i] - (anchorZ + di[1]);
        const dx = Math.max(info[i - 1].hip[0] - info[i].hip[0], 1e-6);
        // A bounded step: on a spine that stands steep the height hardly changes with the turn, and a full step flung the
        // body round (a body stood upright on two leg pairs turned its spine by nearly 5 radians).
        const add = clamp(Math.atan2(err, dx), -REFINE_STEP, REFINE_STEP);
        for (let k = info[i - 1].k + 1; k < S; k++) if (k <= info[i].k || i === G - 1) pitch[k] = clamp(pitch[k] + add, -PITCH_LIMIT, PITCH_LIMIT);
      }
    }
    // Roll and twist: each group's at its place along the body, a biped's shoulders against its pelvis.
    for (let k = 0; k < S; k++) {
      const u = this.u[k];
      if (G === 1) {
        const gu = this.groups[0].u;
        const toShoulders = clamp((gu - u) / 0.3, 0, 1);
        roll[k] = this.groupRoll[0] * (u >= gu ? 1 : lerp(1, -0.5, toShoulders)) + this.bank;
        yaw[k] = this.groupYaw[0] * (u >= gu ? 1 : lerp(1, -0.9, toShoulders));
      } else {
        const us = order.map((gi) => this.groups[gi].u);
        const at = (/** @type {number[]} */ v) => {
          if (u <= us[0]) return v[0];
          for (let i = 0; i + 1 < G; i++) if (u <= us[i + 1]) return lerp(v[i], v[i + 1], (u - us[i]) / Math.max(us[i + 1] - us[i], 1e-6));
          return v[G - 1];
        };
        roll[k] = at(order.map((gi) => this.groupRoll[gi])) + this.bank;
        yaw[k] = at(order.map((gi) => this.groupYaw[gi]));
      }
    }

    for (let k = 1; k < this.neckK; k++) {
      roll[k] *= this.neckGive[k];
      yaw[k] *= this.neckGive[k];
    }

    // The twist turns the hips about themselves. The spine is posed from the neck, so a yaw on the bones before a group's
    // hips would swing them sideways by the twist times their distance from the neck (on a long body with short legs,
    // further than the legs reach, and the knees flipped); the neck moves instead, so the groups' hips stand where they
    // would untwisted (on several groups, on average; the spine between them bends).
    let twistSide = 0;
    for (let i = 0; i < G; i++) twistSide += this.hipSideways(info[i], pitch, yaw);
    this.pose.anchor = [anchorX + this.surge, this.sway - twistSide / G, anchorZ];
    // The head holds level against the neck's pitch and roll.
    this.pose.headPitch = (1 - HEAD_HOLD) * pitch[Math.min(1, S - 1)];
    this.pose.headRoll = (1 - HEAD_HOLD) * roll[Math.min(1, S - 1)];
  }

  /**
   * A group's hips on a ballistic gait, from the clock: while any of its feet is down they sink and rise on a crouch,
   * and while all are up they fly a parabola, both timed by where the group is in its cycle. A group may touch down more
   * than once a cycle (a running biped's two feet, half a cycle apart); each contact and each flight is its own arc.
   * Every arc leaves and meets the ground at the same speed `v0`, so the body never jolts: an arc of length T rises
   * `v0 T / 4`. The speed is what the gait's gravity gives the mean flight time, held so that neither the longest
   * flight nor the longest contact passes its bound. At touch-down and push-off the hips are at their standing height,
   * where a foot planted at the end of its sweep is still in reach (`range`).
   * @param {number} gi
   * @param {number} airMax highest flight above standing, m
   * @param {number} crouchMax deepest crouch, m
   * @returns {{ z: number, vz: number, v0: number }} height above standing, m; its rate, m/s; the push-off speed
   */
  ballistic(gi, airMax, crouchMax) {
    const g = this.groups[gi];
    const duty = this.duty;
    const wrap = (/** @type {number} */ v) => ((v % 1) + 1) % 1;
    // Each foot is down from where it lands (minus its offset) for the duty share; merged round the circle into contacts.
    const lands = g.feet.map((f) => wrap(-f.offset)).sort((a, b) => a - b);
    /** @type {[number, number][]} */
    const down = [];
    for (const t of lands) {
      const last = down[down.length - 1];
      if (last && t <= last[1]) last[1] = Math.max(last[1], t + duty);
      else down.push([t, t + duty]);
    }
    // The last contact may run past the cycle's end into the first.
    if (down.length > 1 && down[down.length - 1][1] - 1 >= down[0][0]) {
      const last = /** @type {[number, number]} */ (down.pop());
      down[0] = [last[0] - 1, Math.max(down[0][1], last[1] - 1)];
    }
    const x = g.ratio * this.clock;
    let contact = 0;
    let flight = 0;
    let longContact = 0;
    let longFlight = 0;
    /** Where the clock is: in contact `c` or in the flight after it, and how far through. */
    let inContact = true;
    let through = 0;
    let span = 1;
    for (let c = 0; c < down.length; c++) {
      const [a, b] = down[c];
      const next = c + 1 < down.length ? down[c + 1][0] : down[0][0] + 1;
      const len = Math.min(1, b - a);
      const gap = Math.max(0, next - b);
      contact += len;
      flight += gap;
      longContact = Math.max(longContact, len);
      longFlight = Math.max(longFlight, gap);
      const u = wrap(x - a);
      if (u < len) {
        inContact = true;
        through = u / len;
        span = len;
        this.groupPhase[gi] = u;
      } else if (u < len + gap) {
        inContact = false;
        through = (u - len) / gap;
        span = gap;
        this.groupPhase[gi] = u;
      }
    }
    this.groupContact[gi] = contact;
    const gr = this.rate * g.ratio;
    if (gr < 1e-6 || longFlight < 0.03 || airMax <= 0) return { z: 0, vz: 0, v0: 0 };
    const tF = flight / down.length / gr;
    const v0 = Math.min((GRAVITY * tF) / 2, (4 * airMax * gr) / longFlight, (4 * crouchMax * gr) / Math.max(longContact, 1e-6));
    const T = span / gr;
    const s = through;
    if (inContact) return { z: -v0 * T * s * (1 - s), vz: -v0 * (1 - 2 * s), v0 };
    return { z: v0 * T * s * (1 - s), vz: v0 * (1 - 2 * s), v0 };
  }

  /**
   * How far a group's hips move (forward, up) from rest when the spine bones take pitches, the neck held
   * still: the sum of each bone's rest vector turned, from the neck to the group's bone, plus the hip's
   * own offset from that bone's head.
   * @param {{ hip: Vec3, k: number }} g
   * @param {Float64Array} pitch
   * @returns {[number, number]}
   */
  hipDisplacement(g, pitch) {
    let dx = 0;
    let dz = 0;
    const turn = (/** @type {number} */ x, /** @type {number} */ zz, /** @type {number} */ a) => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      dx += x * c + zz * s - x;
      dz += -x * s + zz * c - zz;
    };
    for (let k = 1; k < g.k; k++) turn(this.boneVec[k][0], this.boneVec[k][1], pitch[k]);
    const head = this.anatomy.spine.joints[g.k];
    turn(g.hip[0] - head[0], g.hip[2] - head[2], pitch[g.k]);
    return [dx, dz];
  }

  /**
   * How far sideways (towards the body's left) a group's hips move from rest when the spine bones take yaws on top of
   * their pitches, the neck held still: each bone's forward reach after its pitch, turned by its yaw. The spine lies on
   * the midline, so only its forward reach swings out.
   * @param {{ hip: Vec3, k: number }} g
   * @param {Float64Array} pitch
   * @param {Float64Array} yaw
   * @returns {number}
   */
  hipSideways(g, pitch, yaw) {
    let dy = 0;
    const swing = (/** @type {number} */ x, /** @type {number} */ zz, /** @type {number} */ p, /** @type {number} */ a) => {
      dy += (x * Math.cos(p) + zz * Math.sin(p)) * Math.sin(a);
    };
    for (let k = 1; k < g.k; k++) swing(this.boneVec[k][0], this.boneVec[k][1], pitch[k], yaw[k]);
    const head = this.anatomy.spine.joints[g.k];
    swing(g.hip[0] - head[0], g.hip[2] - head[2], pitch[g.k], yaw[g.k]);
    return dy;
  }

  /** The other foot of a pair, or null. @param {{ side: number, group: number }} f */
  partner(f) {
    return f.side === 0 ? null : (this.feet.find((o) => o.group === f.group && o.side === -f.side) ?? null);
  }

  /**
   * Walk every foot after the body has been posed: homes under the posed body, planted feet held, feet in
   * flight on their curves towards where they will land, and every leg folded to reach its foot.
   * @param {number} dt
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {{ speed: number, omega: number, psi: number, anchor: Vec3, yawOf: (bone: number) => number, trailAhead: (bone: number, tau: number) => [number, number, number] }} body
   */
  place(dt, pose, body) {
    this.dt = dt;
    const { P, Q } = pose;
    const w = this.weights;
    // Wading, a foot is lifted higher, up through the water.
    const liftShare = blend(w, (s) => s.lift) * (0.4 + 0.6 * this.amp) * (1 + WADE_LIFT * this.wade);
    const heel = blend(w, (s) => s.heelStrike) * this.amp;
    const toe = blend(w, (s) => s.toeOff) * this.amp;
    const tuck = blendBallistic(w, (s) => s.tuck);
    const wBall = ballisticShare(w);
    const splay = blend(w, (s) => s.splay);
    const track = this.amp * blend(w, (s) => s.track);
    const curl = this.amp * blend(w, (s) => s.curl);
    this.feet.forEach((f, i) => {
      const home = /** @type {Vec3} */ (addScaled(P[f.parent], qrot(Q[f.parent], f.ankleLocal), 1));
      // The heading the leg's hips would have without the gait's twist: what a foot lands on and is held near.
      // The twist taken off is the one on the leg's own bone: a leg hung forward of its group's hips (a biped's walking
      // wing at the shoulders) is twisted against them.
      const kParent = this.spineIndex.get(f.parent);
      const base = body.yawOf(f.parent) - (kParent === undefined ? 0 : this.pose.yaw[kParent]);
      home[2] = f.restZ;
      f.home = home;
      if (!this.ready) {
        f.plant = [home[0], home[1], f.restZ];
        f.lift = [...f.plant];
        f.target = [...f.plant];
        f.yaw = f.liftYaw = base;
      }
      /** @type {Vec3} */
      let at;
      let rollWant = 0;
      if (f.swinging) {
        // Where it will land: half a stance ahead of where its home will be then, as its hips go on along the body's path.
        const tau = Math.min(1.2, (1 - f.progress) * (f.swingTime ?? 0.3) + 0.5 * (f.stanceTime ?? 0.3));
        const tauLand = Math.max(0, tau - 0.5 * (f.stanceTime ?? 0.3));
        const pivot = P[f.parent];
        const move = body.trailAhead(f.parent, tau);
        const moveLand = body.trailAhead(f.parent, tauLand);
        const want = predictPoint(home, pivot, move);
        // The faster the gait, the nearer the midline the feet land (Spore's track width reduction): in by a share of how
        // far the home stands out to the side of its hips, across the heading they will have then.
        if (track > 1e-4) {
          const side = -(home[0] - pivot[0]) * Math.sin(base) + (home[1] - pivot[1]) * Math.cos(base);
          const turn = base + move[2];
          want[0] += Math.sin(turn) * side * track;
          want[1] -= Math.cos(turn) * side * track;
        }
        // Beside its partner, never on it or across it: in a turn the one that stands is left behind as the body swings over
        // it, and a foot aimed at its own home alone would land in its way.
        const mate = this.partner(f);
        if (mate) {
          const h = base + moveLand[2];
          const [ox, oy] = [-Math.sin(h) * f.side, Math.cos(h) * f.side];
          const by = mate.swinging ? mate.target : mate.plant;
          const apart = (want[0] - by[0]) * ox + (want[1] - by[1]) * oy;
          const need = BESIDE * Math.abs((f.ankleLocal[1] - mate.ankleLocal[1]));
          if (apart < need) {
            want[0] += ox * (need - apart);
            want[1] += oy * (need - apart);
          }
        }
        // Never further from home at touch-down than the leg can sweep.
        const homeLand = predictPoint(home, pivot, moveLand);
        const ox = want[0] - homeLand[0];
        const oy = want[1] - homeLand[1];
        const od = Math.hypot(ox, oy);
        const maxOff = 0.98 * Math.max(f.range, 0.1 * f.reach);
        if (od > maxOff) {
          want[0] = homeLand[0] + (ox / od) * maxOff;
          want[1] = homeLand[1] + (oy / od) * maxOff;
        }
        // And within the leg's reach of where its hip will be when it lands.
        const hipLand = predictPoint(P[f.limb[0]], pivot, moveLand);
        // Its hip's height then: on a ballistic gait the hips are back at standing height when a foot lands, however
        // high they fly now (aimed from the height in flight, a foot could only land under its hip).
        const upNow = P[f.limb[0]][2] - f.restZ;
        const up = upNow - wBall * Math.max(0, upNow - standUp(f));
        const room = Math.sqrt(Math.max(0, (0.95 * f.reach) ** 2 - up * up));
        const hx = want[0] - hipLand[0];
        const hy = want[1] - hipLand[1];
        const hd = Math.hypot(hx, hy);
        if (hd > room && hd > 1e-9) {
          want[0] = hipLand[0] + (hx / hd) * room;
          want[1] = hipLand[1] + (hy / hd) * room;
        }
        if (f.fresh) {
          f.target = want;
          f.fresh = false;
        } else {
          const k = 1 - Math.exp(-14 * dt);
          f.target = [f.target[0] + (want[0] - f.target[0]) * k, f.target[1] + (want[1] - f.target[1]) * k, f.restZ];
        }
        const t = f.progress;
        const e = SWING_REACH(t);
        // A short step lifts less: the lift scales with how far the foot travels, up to the style's height.
        const travel = Math.hypot(f.target[0] - f.lift[0], f.target[1] - f.lift[1]);
        const height = liftShare * f.step * clamp(0.35 + travel / Math.max(0.6 * f.step, 1e-6), 0.35, 1);
        // On a ballistic gait the foot is carried up with its flying hips, so the leg hangs under the body and tucks.
        const rise = height * Math.max(0, SWING_LIFT(t));
        // The foot swings out from the body as it lifts and back in to land (Spore's swing arc), by a share of its height.
        const out = splay * rise * f.side;
        at = [lerp(f.lift[0], f.target[0], e) - Math.sin(base) * out, lerp(f.lift[1], f.target[1], e) + Math.cos(base) * out, f.restZ + rise + tuck * this.groupAir[f.group]];
        // The foot turns from the heading it lifted on to the one it will land on, keeping pace with its reach; the toes
        // curl as it peels off the ground and open out again before it lands.
        f.yaw = f.liftYaw + angleDiff(base + body.omega * (1 - t) * (f.swingTime ?? 0.3), f.liftYaw) * e;
        // Held to what the foot's height clears once the leg has reached it (`reach`).
        f.curl = curl * SWING_CURL(t);
        const r = SWING_ROLL(t);
        rollWant = this.rollShare[i] * (r >= 0 ? r * toe : r * heel);
        if (t >= 1) {
          f.swinging = false;
          f.plant = [f.target[0], f.target[1], f.restZ];
          at = [...f.plant];
          f.curl = 0;
        }
      } else {
        at = [f.plant[0], f.plant[1], f.restZ];
        this.spread(f, at, P[f.limb[0]], base, dt);
        // A planted foot keeps the heading it landed on while the hips twist and the body turns above it (Spore's stance
        // feet stay put in the world), up to `PLANT_TWIST` from the body's, past which it is dragged round.
        f.yaw = base + clamp(angleDiff(f.yaw ?? base, base), -PLANT_TWIST, PLANT_TWIST);
        f.curl = 0;
        const r = STANCE_ROLL(f.stanceT ?? 0.5);
        rollWant = this.rollShare[i] * (r >= 0 ? r * toe : r * heel);
      }
      // The roll follows its curve closely, but never jumps.
      f.roll += (rollWant - f.roll) * (this.ready ? 1 - Math.exp(-30 * dt) : 1);
      // A foot rolled heel-up pivots on its toes: the ankle swings up and forward about the toe joint. On the ground
      // that is also how a leg reaches a foot left behind late in its stance: the heel lifts as far as the leg needs
      // (an animal's toe-off lengthens its leg by its toes), so the planted toes never drag.
      const yaw = this.footYaw(f, body);
      const left = /** @type {Vec3} */ ([-Math.sin(yaw), Math.cos(yaw), 0]);
      const toeL = this.toeLen[i];
      // The toes as they lie with the sole flat (the same frame `reach` lays the foot in), and the ankle about them.
      const toeVec = qrot(qmul(qaxis([0, 0, 1], yaw), this.rest.restQ[f.fan[0]]), this.rest.ploc[f.fan[1]]);
      const toeAt = /** @type {Vec3} */ ([at[0] + toeVec[0], at[1] + toeVec[1], at[2] + toeVec[2]]);
      const pivot = (/** @type {number} */ r) => {
        const v = qrot(qaxis(left, r), toeVec);
        return /** @type {Vec3} */ ([toeAt[0] - v[0], toeAt[1] - v[1], toeAt[2] - v[2]]);
      };
      if (!f.swinging && toeL > 0) {
        const hip = P[f.limb[0]];
        const dist = (/** @type {number} */ r) => {
          const a = pivot(r);
          return Math.hypot(a[0] - hip[0], a[1] - hip[1], a[2] - hip[2]);
        };
        // The distance the leg is asked for eases towards its limit instead of reaching it, so the heel peels up
        // smoothly as the leg nears full stretch rather than snapping up when it gets there.
        const flat = dist(0);
        const limit = HEEL_REACH * f.reach;
        const knee = HEEL_EASE * f.reach;
        // Only a foot behind its hip is helped by lifting its heel (the ankle comes towards the hip); one ahead is not.
        const behind = (at[0] - hip[0]) * Math.cos(yaw) + (at[1] - hip[1]) * Math.sin(yaw) < 0;
        if (behind && flat > knee && dist(HEEL_MAX) < flat) {
          const want = knee + (limit - knee) * (1 - Math.exp(-(flat - knee) / (limit - knee)));
          // A heel peels up over the second half of a stance, never just after the foot lands; and only as far as
          // the ankle keeps coming towards the hip (it swings round the toes, so further on it moves away again).
          let most = HEEL_MAX * smoothstep(0.25, 0.85, f.stanceT ?? 0);
          let best = flat;
          for (let r = 0.1; r <= most + 1e-9; r += 0.1) {
            const d = dist(r);
            if (d >= best) {
              most = r - 0.1;
              break;
            }
            best = d;
          }
          let lo = 0;
          let hi = most;
          for (let k = 0; k < 16; k++) {
            const mid = (lo + hi) / 2;
            if (dist(mid) > want) lo = mid;
            else hi = mid;
          }
          f.roll = Math.max(f.roll, hi);
        }
      }
      // Whatever asks, a sole never turns faster than a foot can roll.
      if (this.ready) f.roll = clamp(f.roll, f.prevRoll - ROLL_RATE * dt, f.prevRoll + ROLL_RATE * dt);
      f.prevRoll = f.roll;
      const rolled = pivot(Math.max(0, f.roll));
      f.rollLift = rolled[2] - at[2];
      at = rolled;
      // A foot in the air never asks its leg for more than it has: reaching for its landing while the hips are still
      // coming down, or trailing as they rise, it is drawn in towards the hip and the leg reaches out straight, smoothly.
      if (f.swinging) at = this.inReach(P[f.limb[0]], at, f.reach);
      f.slideX = (at[0] - home[0]) * Math.cos(base) + (at[1] - home[1]) * Math.sin(base);
      f.off = Math.hypot(f.plant[0] - home[0], f.plant[1] - home[1]);
      this.reach(f, i, at, pose, body);
    });
    this.ready = true;
  }

  /**
   * A trunk brought low over its feet (stooping to the ground) leaves its legs no room to fold: each foot steps out to the
   * side as far as its leg then needs, and back under it as the trunk rises.
   * @param {Foot} f
   * @param {Vec3} at where it stands, moved in place
   * @param {Vec3} hip
   * @param {number} yaw the heading of the hips
   * @param {number} dt
   */
  spread(f, at, hip, yaw, dt) {
    const least = SPREAD_AT * f.reach;
    const up = hip[2] - at[2];
    const flat = Math.hypot(at[0] - hip[0], at[1] - hip[1]);
    const need = this.stooping && up < least ? Math.max(0, Math.sqrt(least * least - Math.max(0, up) ** 2) - flat) : 0;
    const was = f.out ?? 0;
    if (!need && !was) return;
    const left = need - was;
    f.out = was + clamp(left, -SPREAD_RATE * f.reach * dt, SPREAD_RATE * f.reach * dt);
    const [x, y] = [-Math.sin(yaw) * (f.side || 0), Math.cos(yaw) * (f.side || 0)];
    at[0] += (f.side ? x : Math.cos(yaw)) * f.out;
    at[1] += (f.side ? y : Math.sin(yaw)) * f.out;
    // It is lifted while it goes.
    at[2] += 0.05 * f.reach * smoothstep(0, 0.06 * f.reach, Math.abs(left));
  }

  /**
   * The heading a foot lies on: its own (`yaw`), held where it landed while it is planted and turned through the swing,
   * so the hips twist over a planted foot instead of turning it.
   * @param {Foot} f
   * @param {{ yawOf: (bone: number) => number }} body
   */
  footYaw(f, body) {
    return f.yaw ?? body.yawOf(f.parent);
  }

  /**
   * A goal drawn in towards a hip so it lies within the leg's reach: untouched up to `SWING_EASE` of the reach, then
   * eased so it never passes `SWING_REACH_MAX` of it.
   * @param {Vec3} hip
   * @param {Vec3} goal
   * @param {number} reach
   * @returns {Vec3}
   */
  inReach(hip, goal, reach) {
    const d = Math.hypot(goal[0] - hip[0], goal[1] - hip[1], goal[2] - hip[2]);
    const soft = SWING_EASE * reach;
    if (d <= soft) return goal;
    const room = (SWING_REACH_MAX - SWING_EASE) * reach;
    const k = (soft + room * (1 - Math.exp(-(d - soft) / room))) / d;
    return [hip[0] + (goal[0] - hip[0]) * k, hip[1] + (goal[1] - hip[1]) * k, hip[2] + (goal[2] - hip[2]) * k];
  }

  /**
   * Reach one leg to its ankle goal with the fold solver, then lay the foot: the sole level with the ground
   * (turned with the body), rolled by the step, and the toes turned back to stay flat when the heel is up.
   * @param {Foot} f
   * @param {number} i
   * @param {Vec3} goal
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {{ yawOf: (bone: number) => number }} body
   */
  reach(f, i, goal, pose, body) {
    if (f.soft) return this.softReach(f, goal, pose, body);
    const { P, Q } = pose;
    const segs = f.limb.length;
    const joints = f.limb.map((b) => /** @type {Vec3} */ ([...P[b]]));
    joints.push([...P[f.fan[0]]]);
    const bodyYaw = body.yawOf(f.parent);
    const fold = (/** @type {Vec3} */ to) => foldChain(joints, to, [-Math.sin(bodyYaw), Math.cos(bodyYaw), 0], f.reach, undefined, f.swinging || this.stooping ? SWING_BEND : undefined);
    let sol = fold(goal);
    // Sat down, a leg folds no shorter than it does: the foot goes out ahead of the hips, and not through the ground.
    const into = (/** @type {typeof sol} */ s) => goal[2] - s.points[segs][2] > 0.004 * f.reach;
    const slid = this.slid.get(f) ?? 0;
    if (slid > 0 || (this.settles && !f.swinging && into(sol))) {
      const out = (/** @type {number} */ d) => /** @type {Vec3} */ ([goal[0] + (Math.cos(bodyYaw) - 0.35 * f.side * Math.sin(bodyYaw)) * d, goal[1] + (Math.sin(bodyYaw) + 0.35 * f.side * Math.cos(bodyYaw)) * d, goal[2]]);
      let [near, far] = [0, 0];
      if (into(sol)) {
        far = f.reach;
        for (let k = 0; k < 7; k++) {
          const d = (near + far) / 2;
          if (into(fold(out(d)))) near = d;
          else far = d;
        }
      }
      // It slides there and back.
      const most = SLIDES * f.reach * this.dt;
      const now = f.swinging ? 0 : slid + clamp((this.settles ? far : 0) - slid, -most, most);
      this.slid.set(f, now);
      goal = out(now);
      sol = fold(goal);
    }
    // The foot lies on its own heading (planted where it landed, turning in the swing), the leg bends in the body's plane.
    const yaw = this.footYaw(f, body);
    const left = /** @type {Vec3} */ ([-Math.sin(yaw), Math.cos(yaw), 0]);
    /** For the overlays and tests: how folded the leg is and how far its goal is, against its reach. */
    f.fold = sol.fold;
    f.stretch = Math.hypot(goal[0] - joints[0][0], goal[1] - joints[0][1], goal[2] - joints[0][2]) / f.reach;
    for (let k = 0; k < segs; k++) {
      Q[f.limb[k]] = qmul(sol.turns[k], Q[f.limb[k]]);
      P[f.limb[k]] = sol.points[k];
    }
    const ankle = sol.points[segs];
    const aim = sol.turns[segs - 1];
    // Toes curl only as far as the ankle, where the leg actually put it, is up: curled toes reach about the foot's length
    // times the sine of the curl below it (a leg that cannot lift its foot as high as the swing asks, curling as if it
    // had, stabbed its toes and claws into the ground).
    if (f.curl) f.curl = Math.min(f.curl, Math.asin(clamp((ankle[2] - f.restZ) / Math.max(CURL_REACH * this.footLen[i], 1e-6), 0, 1)));
    const [f0, f1] = f.fan;
    P[f0] = [...ankle];
    const level = qmul(qaxis([0, 0, 1], yaw), this.rest.restQ[f0]);
    const rolled = qmul(qaxis(left, f.roll), level);
    // In the air the foot follows the leg a little; on the ground it lies as the step rolls it.
    const flight = f.swinging ? Math.sin(Math.PI * (f.progress ?? 0)) : 0;
    Q[f0] = slerpQ(rolled, qmul(aim, Q[f0]), 0.25 * flight);
    const off = qrot(Q[f0], this.rest.ploc[f1]);
    P[f1] = [P[f0][0] + off[0], P[f0][1] + off[1], P[f0][2] + off[2]];
    // Toes stay flat on the ground while the heel is up; in the air they hang with the foot.
    // In the swing they curl down (`curl`, toes down positive like the roll), unless the foot is an authored part that
    // curls its own toes joint by joint through its `toeCurl` port (`curlByPort`, set by whoever drives the ports).
    const toeBack = Math.max(0, f.roll) * (f.swinging ? lerp(1, 0.4, clamp((f.progress ?? 0) * 3, 0, 1)) : 1);
    const curl = f.curlByPort ? 0 : f.curl ?? 0;
    Q[f1] = qmul(qaxis(left, curl - toeBack), qmul(Q[f0], this.rest.qloc[f1]));
  }

  /**
   * A tentacle that walks: bowed out from the body to its place, its end lying out along the ground, and curling in under it
   * as it swings.
   * @param {Foot} f
   * @param {Vec3} goal
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {{ yawOf: (bone: number) => number }} body
   */
  softReach(f, goal, pose, body) {
    const { P, Q } = pose;
    const root = /** @type {Vec3} */ ([...P[f.limb[0]]]);
    const turn = qaxis([0, 0, 1], body.yawOf(f.parent));
    const out = qrot(turn, softOut(f.side, f.hipRest, /** @type {Vec3} */ (this.anatomy.parts[f.part].joints[f.limb.length])));
    // A foot swung close under its hip would ball the limb up: it goes round further out instead.
    const near = SOFT_NEAR * f.reach - Math.hypot(goal[0] - root[0], goal[1] - root[1], goal[2] - root[2]);
    if (near > 0) goal = [goal[0] + out[0] * near, goal[1] + out[1] * near, goal[2]];
    const bow = bowChain(f.segLen, root, goal, out);
    layBow(pose, f.limb, bow, f.bowed);
    f.fold = bow.bend;
    f.stretch = Math.hypot(goal[0] - root[0], goal[1] - root[1], goal[2] - root[2]) / f.reach;
    const [f0, f1] = f.fan;
    const last = bow.dirs[bow.dirs.length - 1];
    // Down along the ground, the way the limb leans out; in the air it hangs on from the limb and curls.
    const ahead = Math.sign(f.dx0 || 1);
    const flat = qrot(qaxis([0, 0, 1], this.footYaw(f, body)), f.side === 0 ? [1, 0, 0] : [0.35 * ahead, f.side, 0]);
    const down = -SOFT_LIE;
    const lie = Math.hypot(flat[0], flat[1]);
    const ground = /** @type {Vec3} */ ([(flat[0] / lie) * Math.sqrt(1 - down * down), (flat[1] / lie) * Math.sqrt(1 - down * down), down]);
    const air = f.swinging ? Math.sin(Math.PI * (f.progress ?? 0)) : 0;
    const d0 = lerp3(ground, last, 0.6 * air);
    const d1 = lerp3([ground[0], ground[1], ground[2] * 0.4], last, 0.35 * air);
    const up = qrot(Q[f.limb[f.limb.length - 1]], [0, 0, 1]);
    P[f0] = [...bow.points[f.limb.length]];
    Q[f0] = boneFrame(d0, up);
    const o = qrot(Q[f0], this.rest.ploc[f1]);
    P[f1] = [P[f0][0] + o[0], P[f0][1] + o[1], P[f0][2] + o[2]];
    Q[f1] = boneFrame(d1, up);
  }
}
