// @ts-check
// The body rig: procedural locomotion for any anatomy, after Hecker et al. 2008 (Spore's animation paper)
// in spirit: motion is not authored per creature but derived from what the body is (its capability tags,
// its spine and limbs, its physiology) and from goals (move, turn, look, bite).
//
// Render-side state, dimension-agnostic, free of three and of randomness: it turns an `Anatomy` and a
// `Physiology` into a pose per bone each frame, in the creature's own space (metres; x forward at heading
// zero, y left, z up), so the 2D view, the 3D backend and tests all read the same thing.
//
// How a frame is made:
// 1. The creature drives like a car: throttle and steering give a speed and a turn rate, from the
//    physiology (walk or swim speed, turn rate), and move an anchor at the neck.
// 2. The body trails the head along its own path: each spine bone takes the heading the head had when it
//    was that far ahead (a history by arc length), so turns bend the body smoothly, a snake's way. Turning
//    on the spot still advances the history, so the body curls round.
// 3. A travelling wave rides on the spine: the swim wave of the physiology's swim mode in water (eel to
//    tuna, by the amplitude envelope), as much of it as the body's build calls for, a small sway when walking, a crawl
//    wave without legs.
// 4. Forward kinematics gives every bone's position and rotation, with extra turns for the jaw (the
//    `mouth.open` port), fins (rowing, flapping or steering, by the swim plan) and feelers (a lazy sway).
// 5. Feet (parts tagged `foot`) walk a gait: a phase clock per foot that advances with the foot's own speed
//    over the ground, so a planted foot never slides; stance feet are pinned in the world, swing feet
//    arc to land half a stance ahead of their home, and a chain solver reaches each leg to its foot with
//    the knee kept on the side it rests on. In water the limbs stroke instead (`swim.js`), from the posed hips; between
//    the two (`RigInput.depth`: wading, floating off) every limb goes over from its step to its stroke.
// 6. The free bones (a walker's tail, feelers, tentacles, a limb that does not walk) swing on Spore's secondary
//    motion (`swing.js`), thrown by how their pivots and parents move.
//
// The pose is rebuilt from the state each frame, so nothing accumulates but the state itself.

import { jawAngle } from "../../core/anatomy/mouth.js";
import { query } from "../../core/anatomy/tags.js";
import { Gait } from "./gait.js";
import { Stride } from "./stride.js";
import { Gaze } from "./gaze.js";
import { Hold } from "./hold.js";
import { SecondOrder, sizeTempo } from "./second-order.js";
import { Swing } from "./swing.js";
import { FIN_ROW_HZ, Swim, nlerp } from "./swim.js";
import { add, clamp, dist, lerp, lerp3, norm, qaxis, qconj, qfromTo, qmul, qpitch, qrot, qroll, qyaw, restQuat, sub, wrap } from "./math.js";
import { bendChainTurns, reposeChain } from "../anim/chain-ik.js";
import { stillFrame } from "../anim/player.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/physiology.js").Physiology} Physiology */
/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */

/**
 * What the rig is asked to do each frame.
 * @typedef {object} RigInput
 * @property {number} [throttle] -1 .. 1, forward is positive (backing up is slower)
 * @property {number} [steer] -1 .. 1, positive turns left
 * @property {{ dx: number, dy: number, turn: number }} [led] moved from outside: how far the body has gone since the last
 *   frame, in its own metres on the ground, and turned, radians. It goes just there, stepping to keep up, in place of
 *   throttle and steer
 * @property {number} [rise] -1 .. 1, swimming up or down (water only)
 * @property {number} [depth] how deep the water is over the ground the creature stands on, metres. Given to a body on land it
 *   wades, floats off its feet once it is out of its depth, and swims at the surface, and back again; left out, a body in
 *   the `water` medium swims in open water with no surface, and one on `land` is dry
 * @property {Vec3 | null} [look] a point in the world for the head to face, or null (the gaze then turns it)
 * @property {Vec3 | null} [interest] a point in the world worth looking at (the pointer, a dragged part, food), or null:
 *   the eyes go to it and, unless the body is held still, the head follows
 * @property {Vec3 | null} [viewer] where the viewer (the camera) is in the world, for a glance now and then, or null
 * @property {number} [open] 0 .. 1, the mouth's opening, on top of its own breathing
 * @property {boolean} [bite] snap the mouth open and shut (a bite, started once per press)
 * @property {number} [grip] 0 .. 1, how far hands close (they open and close a little by themselves at rest)
 * @property {import("../anim/player.js").AnimFrame | null} [anim] what the clip layers ask for this frame (head turns, a
 *   body drop, mouth and look goals, ports): met after locomotion by the body drop and the neck pass
 */

/** How far down on its haunches a body goes, of the height of its hips. */
const SITS = 0.66;
/** How far narrowed eyes are shut. */
const SQUINT = 0.55;
/** How quickly a body led from outside takes up its leader's pace, 1/s. */
const LED_RATE = 14;
/** How quickly a body goes over between its feet and the water, and rises to the surface, 1/s. */
const FLOAT_RATE = 3;
/** How much of its walking speed a body loses to the water by the time it floats. */
const WADE_SLOW = 0.5;
/** How quickly a swimmer picks up speed, and how slowly it loses it coasting, 1/s at the reference body length. */
const SWIM_PICK_UP = 3;
const SWIM_COAST = 0.9;
/** How much of the free bones' swing shows on a limb that strokes. */
const STROKE_SWING = 0.3;

/** A swimmer's pitch and roll: spring frequency (Hz, at the reference length) and damping (the lag before: 0.25 s). */
const SWIM_F = 0.75;
const SWIM_ZETA = 0.6;
/** A head turned to a look point: spring frequency (Hz) and damping (the lag before: about 0.17 s). */
const LOOK_F = 1.3;
const LOOK_ZETA = 0.6;

/** How much of the gaze's turn the head takes (the eyes turn the rest in their sockets). */
const GAZE_HEAD_SHARE = 0.65;

/** Spine bones that share a head turn, from the head back (the neck takes most of it). */
const LOOK_SHARE = [1, 0.8, 0.5, 0.25, 0.08];

/** Smoothstep on 0..1, clamped. @param {number} x */
const smooth01 = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** The furthest the head nods on its neck to bring its mouth to a thing, radians. */
const NOD_MOST = 0.9;

/** The fastest the head turns to look, rad/s. */
const HEAD_SLEW = 9;

/** The fastest a neck bone's bend from the clips may change, rad/s (a bite's lunge is about this quick). */
const NECK_SLEW = 9;

/**
 * Octopus arms in water (`octopusMotion`). A jet's pulse (one cycle of the swim clock): the power stroke, the arms
 * snapping from flared to trailing, takes this share of it; the recovery, opening them again, the rest.
 */
const JET_POWER_SHARE = 0.32;
/** How much the speed surges and sags over a jet's pulse, at full throttle (its thrust comes on the power stroke). */
const JET_SURGE = 0.6;
/** A drifting arm's slow waves: their rate (Hz, at the reference length), and the whole arm's bend (radians, summed over its bones). */
const ARM_WAVE_HZ = 0.32;
const ARM_WAVE_CURL = 0.9;
const ARM_WAVE_SIDE = 0.45;
/** How far a drifting arm's tip curls and uncurls towards its suckers (radians, summed over its outer bones). */
const ARM_TIP_CURL = 1.0;

/**
 * A share of a rotation (identity at 0, the rotation at 1).
 * @param {Quat} q
 * @param {number} t
 * @returns {Quat}
 */
function qpowId(q, t) {
  const w = q[3] < 0 ? -1 : 1;
  const x = q[0] * w, y = q[1] * w, z = q[2] * w;
  const s = Math.hypot(x, y, z);
  if (s < 1e-12) return [0, 0, 0, 1];
  const ang = 2 * Math.atan2(s, q[3] * w) * Math.max(0, Math.min(1, t));
  const k = Math.sin(ang / 2) / s;
  return [x * k, y * k, z * k, Math.cos(ang / 2)];
}

export class BodyRig {
  /**
   * @param {Anatomy} anatomy
   * @param {Physiology} physiology the body's own physiology in the medium it moves in
   * @param {{ medium?: "land" | "water", speedScale?: number, gait?: "stride" | "legacy", still?: boolean, seed?: string, swing?: boolean }} [options] `swing`: false
   *   turns the free bones' secondary motion off (to compare in the gait lab); `still`: a standing body
   *   does not breathe or shift its weight, and its head does not follow its eyes (the creature editor); `seed`: the
   *   creature's own stream for where it looks and when it blinks (by default, from the anatomy)
   *   speedScale
   *   multiplies the physiology's speeds (the test drive's feel); both are held between the limits below. `gait`
   *   picks the locomotion: the phase-driven stride (`stride.js`, the default) or the earlier reactive gait
   *   (`gait.js`), kept to compare against until the stride is judged
   */
  constructor(anatomy, physiology, options = {}) {
    this.anatomy = anatomy;
    this.physiology = physiology;
    this.medium = options.medium ?? "land";
    this.speedScale = options.speedScale ?? 1;
    const bones = anatomy.bones;
    const n = bones.length;
    this.n = n;
    this.parent = bones.map((b) => b.parent);
    this.restQ = bones.map(restQuat);
    this.restHead = bones.map((b) => /** @type {Vec3} */ (b.head));
    /** Each bone's rest rotation and head position in its parent's rest frame. */
    this.qloc = bones.map((_, i) => (this.parent[i] < 0 ? this.restQ[i] : qmul(qconj(this.restQ[this.parent[i]]), this.restQ[i])));
    this.ploc = bones.map((_, i) => (this.parent[i] < 0 ? /** @type {Vec3} */ ([0, 0, 0]) : qrot(qconj(this.restQ[this.parent[i]]), sub(this.restHead[i], this.restHead[this.parent[i]]))));
    const L = anatomy.length;
    this.L = L;
    const spine = anatomy.spine.bones;
    this.spineBones = spine;
    const j = anatomy.spine.joints;
    // Arc distance from the neck (joint 1) to the middle of each spine bone; the head's is zero.
    this.arc = spine.map((_, k) => (k === 0 ? 0 : this.arcTo(k) + this.segment(k) / 2));
    this.arcU = spine.map((_, k) => anatomy.spine.u[k] + (k + 1 < j.length ? (anatomy.spine.u[k + 1] - anatomy.spine.u[k]) / 2 : 0));
    this.jawBone = anatomy.mouth.bone;
    this.neckAnchor = this.restHead[1] ?? this.restHead[0];
    /** The legs and their gait (empty for a body without feet). */
    const rest = { restQ: this.restQ, restHead: this.restHead, qloc: this.qloc, ploc: this.ploc };
    /** The locomotion in use. */
    this.gaitKind = options.gait ?? "stride";
    this.legs = this.gaitKind === "legacy" ? new Gait(anatomy, rest) : new Stride(anatomy, rest, { still: !!options.still });
    /** The stride, when it is the locomotion (null for the legacy gait). */
    this.stride = this.legs instanceof Stride ? this.legs : null;
    this.feet = this.legs.feet;
    /** How it swims: which limbs stroke and in what rhythm, the fins, and how much of the wave the trunk plays. */
    this.swim = new Swim(anatomy, physiology, rest, this.feet);
    /** Which spine bone is which, so a foot can ask the heading of the bone it hangs from. */
    this.spineIndex = new Map(spine.map((b, k) => [b, k]));
    /** The heading of each spine bone this frame. @type {number[]} */
    this.psiK = spine.map(() => 0);
    /** Fins that move by themselves: appendages that are fins and not feet, with the mouth's, feelers'. */
    this.fins = query(anatomy, { tag: "fin", region: "app" }).filter((p) => !p.tags.includes("foot") && !p.tags.includes("caudal") && !p.tags.includes("wing"));
    this.feelers = query(anatomy, { region: "feeler" });
    /** Wings flap (the `wing.flap` port), on any medium. */
    this.wings = query(anatomy, { tag: "wing", region: "app" });
    /** Tentacles and tails without bones sway as a chain (`soft.sway`). */
    this.softs = query(anatomy, { tag: "tentacle", region: "app" });
    /** Limbs ending in digits that are not walking: hands close (`hand.close`). */
    this.hands = anatomy.parts.filter((p) => p.kind === "app" && p.genes.skeleton >= 0.55 && !p.tags.includes("tentacle") && !p.tags.includes("wing") && !p.tags.includes("fin") && !this.feet.some((f) => f.part === anatomy.parts.indexOf(p)) && p.rays.length >= 1);
    /**
     * This frame's grip (0 open, 1 shut) of each hand a rigblock draws, by its first fan bone: the mesh lays it on the
     * hand's `grip` port (`CreatureMesh.gripPorts`).
     * @type {Map<number, number>}
     */
    this.grips = new Map();
    /** Limbs that are feet by their form but cannot reach the ground beside the walking legs (an arm): they swing. */
    this.arms = query(anatomy, { tag: "foot", region: "app" }).filter((p) => !this.feet.some((f) => f.part === anatomy.parts.indexOf(p)));
    /**
     * The free bones, which swing on Spore's secondary motion (`swing.js`): a walker's tail, feelers, tentacles, and the
     * bones past the shoulder of an arm or a hand that does not walk. Laid on top of their own motion (the stride's tail
     * pose, a sway, an arm's swing).
     */
    // A walking leg's bones, and every bone it hangs from however far up, never swing: its feet are planted (a tentacle
    // may walk).
    const bearing = new Set();
    for (const f of this.feet) {
      for (const b of [...f.limb, ...f.fan, ...anatomy.parts[f.part].bones]) bearing.add(b);
      for (let b = f.limb[0]; b >= 0; b = this.parent[b]) bearing.add(b);
    }
    this.tailBones = (this.stride ? this.stride.tailK.map((k) => spine[k]) : []).filter((b) => !bearing.has(b));
    const freeParts = [...this.feelers, ...this.softs];
    const limbParts = [...this.arms, ...this.hands];
    // A rigblock end (the hand or foot a planned limb carries) is one rigid block, as Spore's are: it rides its forearm
    // and never swings at the wrist. Its thin fan bones would be thrown hardest of all and the hand would flop.
    const rigblockEnd = (/** @type {number} */ b) => !!anatomy.parts[bones[b].part]?.planned && bones[b].tags.includes("fan");
    const free = [...this.tailBones, ...freeParts.flatMap((p) => p.bones), ...limbParts.flatMap((p) => p.bones.slice(1))].filter((b) => !bearing.has(b) && !rigblockEnd(b));
    this.swing = new Swing({
      bones: options.swing === false ? [] : free,
      parent: this.parent,
      ploc: this.ploc,
      radius: bones.map((b) => b.radius),
      length: L,
      soft: this.softs.map((p) => p.bones),
    });
    /** The free bones that belong to a limb: in water the stroke moves them, and only a little of the swing shows. */
    this.strokeBones = new Set(limbParts.flatMap((p) => p.bones));
    /** The highest a body floats above where it stands: from here up its back is out of the water. */
    this.belly = this.lowest();
    this.floatLine = this.floatHeight();
    /** Output: three numbers and four a bone, for `CreatureMesh.setPose`. */
    // The neck chain the neck pass solves: spine bones from the head back to just before the front legs' bone (a quarter
    // of the spine without legs); the joint behind it is held where locomotion put it.
    {
      const S = spine.length;
      // At most about a third of the spine: a long chain solved whole would flip; a biped's only legs are its hips.
      let kf = Math.round(0.3 * S);
      if (this.stride && this.stride.groups.length) {
        let best = 0;
        this.stride.groups.forEach((g, gi) => {
          if (g.u < this.stride.groups[best].u) best = gi;
        });
        kf = Math.min(kf, this.stride.groupInfo[best].k);
      }
      // At least two bones bend, unless the second already carries legs: then only the head turns, on its joint.
      const bears = this.feet.some((f) => f.parent === spine[1]);
      kf = clamp(kf, bears ? 1 : 2, Math.max(2, S - 2));
      /** How far the body may drop for the mouth before the front legs fold too far (metres). */
      this.dropMax = this.stride && this.stride.groups.length ? 0.45 * Math.min(...this.stride.groupInfo.map((g) => g.hipH)) : 0.15 * L;
      /** Spine bones of the neck chain, head first. @type {number[]} */
      this.neckChain = spine.slice(0, kf);
      /** The trunk's spine bones, never moved by the neck pass. */
      this.trunkSet = new Set(spine.slice(kf));
      // A walking leg that hangs from the head or neck pins it: such a head cannot lunge or look, so the pass leaves it.
      const neckSet = new Set(this.neckChain);
      /** Whether a walking leg hangs from the neck chain (the neck pass then does nothing). */
      this.neckBearsLegs = this.feet.some((f) => neckSet.has(f.parent));
      // How far behind the neck the hind hips are, for the drop's pitch.
      let back = 0.6 * L;
      if (this.stride && this.stride.groups.length) back = Math.max(...this.stride.groupInfo.map((g) => Math.abs(this.neckAnchor[0] - g.hip[0])), 0.2 * L);
      this.dropArm = back;
      const tip = anatomy.mouth && anatomy.mouth.tip ? /** @type {Vec3} */ (anatomy.mouth.tip) : bones[0].head;
      /** The way the face looks (the body's forward at rest), in the head bone's frame: a head bone need not point that way. */
      this.faceLocal = qrot(qconj(this.restQ[0]), [1, 0, 0]);
      /** The mouth's tip in the head bone's frame. */
      this.mouthLocal = qrot(qconj(this.restQ[0]), sub(/** @type {Vec3} */ (tip), this.restHead[0]));
    }
    this.still = !!options.still;
    /** How far its tail is held up off the ground as it sits, radians. */
    this.tailUp = 0;
    this.hung = 0;
    /** How far it holds itself up to keep its feelers out of the ground, and how deep they were in it last frame, metres. */
    this.perch = 0;
    this.sunk = 0;
    /** The eyes (the rigid pieces that see), each on its bone at rest, for where the creature looks from. */
    this.eyes = anatomy.rigid.filter((r) => r.kind === "eye").map((r) => ({ bone: r.bone, base: /** @type {Vec3} */ (r.base) }));
    /** Where it looks and when it blinks (`gaze.js`). */
    this.gazer = new Gaze(options.seed ?? `${anatomy.bones.length}:${anatomy.parts.length}:${L.toFixed(5)}`, L);
    /** What the eyes do this frame, for the mesh: the point they look at (null before the first frame) and the lids' closure. */
    this.gaze = { point: /** @type {Vec3 | null} */ (null), blink: 0 };
    /** Each spine bone's pitch in water this frame. */
    this.swimPitch = new Float64Array(spine.length);
    /**
     * The frame a limb or fin on a spine bone strokes in: that bone's heading, with the whole body's climb and roll but
     * not the trunk's own tilt.
     * @type {(bone: number) => Quat}
     */
    this.strokeFrame = (bone) => {
      const k = this.spineIndex.get(bone);
      return qmul(qyaw(k === undefined ? this.psi : this.psiK[k]), qmul(qpitch(this.pitch), qroll(this.roll + (k === undefined ? 0 : this.swim.pose.roll[k]))));
    };
    /** The trunk's bones as rods, for what must keep out of it: each bone, its length in its own frame and its thickness. */
    this.trunkRods = spine.map((b, k) => ({ b, d: qrot(qconj(this.restQ[b]), sub(/** @type {Vec3} */ (bones[b].tail), this.restHead[b])), r: Math.min(anatomy.spine.radii[k] ?? 0, anatomy.spine.radii[k + 1] ?? anatomy.spine.radii[k] ?? 0) }));
    this.positions = new Float32Array(n * 3);
    this.rotations = new Float32Array(n * 4);
    /** @type {Vec3[]} */
    this.P = Array.from({ length: n }, () => [0, 0, 0]);
    /** @type {Quat[]} */
    this.Q = Array.from({ length: n }, () => [0, 0, 0, 1]);
    // Where it is and how it goes (`reset` sets them again).
    this.x = 0;
    this.y = 0;
    this.psi = 0;
    this.speed = 0;
    this.omega = 0;
    this.jaw = 0;
    this.bite = 0;
    this.afloat = 0;
    this.dt = 1 / 60;
    /** @type {Quat} */
    this.lookTurn = [0, 0, 0, 1];
    /** What it takes hold of things with, and what it is doing with them (`hold.js`). */
    this.hold = new Hold(this);
    this.reset();
  }

  /**
   * How far inside the trunk a point is, metres (negative outside it).
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {Vec3} p
   */
  trunkDepth({ P, Q }, p) {
    let deep = -Infinity;
    for (const { b, d, r } of this.trunkRods) {
      const v = qrot(Q[b], d);
      const w = sub(p, P[b]);
      const u = clamp((w[0] * v[0] + w[1] * v[1] + w[2] * v[2]) / Math.max(1e-12, v[0] ** 2 + v[1] ** 2 + v[2] ** 2), 0, 1);
      deep = Math.max(deep, r - Math.hypot(w[0] - v[0] * u, w[1] - v[1] * u, w[2] - v[2] * u));
    }
    return deep;
  }

  /** Distance along the spine from joint 1 to joint k. @param {number} k */
  arcTo(k) {
    const j = this.anatomy.spine.joints;
    let s = 0;
    for (let i = 1; i < k; i++) s += dist(j[i], j[i + 1]);
    return s;
  }

  /** Length of spine bone k. @param {number} k */
  segment(k) {
    const j = this.anatomy.spine.joints;
    return dist(j[k], j[k + 1]);
  }

  /**
   * Where the body itself is on the ground: the point its parts are measured from as it is built. `x` and `y` are that only while
   * it faces along x, for it turns about its neck: facing the other way it stands twice the neck's distance off them.
   * @returns {[number, number]}
   */
  get place() {
    const [nx, ny] = this.neckAnchor;
    const c = Math.cos(this.psi);
    const s = Math.sin(this.psi);
    return [this.x + nx - (c * nx - s * ny), this.y + ny - (s * nx + c * ny)];
  }

  /**
   * Put the creature at rest at a place and heading.
   * @param {number} [x]
   * @param {number} [y]
   * @param {number} [heading]
   */
  reset(x = 0, y = 0, heading = 0) {
    this.x = x;
    this.y = y;
    this.psi = heading;
    this.pitch = 0;
    this.roll = 0;
    // A swimmer's pitch and roll and a head turned to a look point ride on springs (`second-order.js`): they swing a
    // little past and settle rather than creep up; a big body answers more slowly.
    const tempo = sizeTempo(this.L);
    this.pitchSpring = new SecondOrder(SWIM_F * tempo, SWIM_ZETA, 0);
    this.rollSpring = new SecondOrder(SWIM_F * tempo, SWIM_ZETA, 0);
    this.lookSpring = new SecondOrder(LOOK_F * tempo, LOOK_ZETA, 0);
    this.zOffset = 0;
    /** How much of the body the water carries: 0 standing or wading on its feet, 1 swimming. */
    this.afloat = this.medium === "water" ? 1 : 0;
    /** How deep it wades, 0 dry .. 1 about to float. */
    this.wade = 0;
    this.swim.reset();
    this.swim.weight = this.afloat;
    this.speed = 0;
    this.accel = 0;
    this.omega = 0;
    this.turned = 0;
    this.lookYaw = 0;
    this.swing?.reset();
    this.hold.reset();
    this.time = 0;
    this.crawlClock = 0;
    this.swimPhase = 0;
    /** The wings' beat, in cycles: integrated, so a change of speed changes its rate, never jumps it. */
    this.wingPhase = 0;
    this.jaw = 0;
    this.bite = 0;
    /** Seconds into a bite, or null. @type {number | null} */
    this.biteClock = null;
    this.travelled = 0;
    /** The extra drop the body takes so the mouth reaches a goal the neck cannot (the body-drop pass), eased. */
    this.reachDrop = 0;
    /** The neck pass's bend last frame, per neck bone, in the heading's frame (its warm start), or null. @type {Quat[] | null} */
    this.neckTurns = null;
    /** How far the head is turned to look, in the heading's frame. @type {Quat} */
    this.lookTurn = [0, 0, 0, 1];
    // Heading history by arc length, ahead of any travel: the body starts straight.
    this.hist = [];
    for (let i = 0; i <= 80; i++) this.hist.push({ s: -2 * this.L + (2 * this.L * i) / 80, psi: heading });
    this.histStep = this.L / 80;
    this.legs.reset();
    /** The phase the arms swing at (in cycles): the legs' pace, held to a rate an arm can swing at. */
    this.armPhase = 0;
    /** Each arm's swing, -1 (back) .. 1 (forward), eased. @type {Map<number, number>} */
    this.armSwing = new Map();
    this.dt = 1 / 60;
    this.warm();
    // Settling the legs must not have spent the creature's first looks and blinks.
    this.gazer.reset();
    this.gaze = { point: null, blink: 0 };
  }

  /**
   * Settle the body on its legs: a few frames with no input, so the torso starts where its feet put it
   * (`reset` does it).
   */
  warm() {
    if (!this.feet.length || this.medium === "water") return;
    const t = this.time;
    for (let i = 0; i < 40; i++) this.update(1 / 60, {});
    this.time = t;
  }


  /** Where the creature's feet touch the ground (the bottom of its body when it has no walking legs). */
  get groundZ() {
    return this.medium === "land" && this.legs.groundZ !== null ? this.legs.groundZ : this.belly;
  }

  /** The lowest of a body that lies on the ground: its arms may hang lower, and do not hold it up. */
  lowest() {
    const an = this.anatomy;
    if (!an.parts.some((p) => p.role === "arm")) return an.bounds.min[2];
    let low = Infinity;
    for (const p of an.prims) {
      if (p.op === "sub" || an.parts[an.bones[p.bone].part]?.role === "arm") continue;
      low = Math.min(low, p.kind === "ellipsoid" ? p.a[2] - Math.max(...p.r) : p.kind === "tube" ? Math.min(p.a[2] - p.ea[1], p.b[2] - p.eb[1]) : Math.min(p.a[2] - p.ra, p.b[2] - p.rb));
    }
    return Number.isFinite(low) ? low : an.bounds.min[2];
  }

  /** The speed ceiling, m/s, where the body is now: walking (slower the deeper it wades), swimming, or going from one to the other. */
  get maxSpeed() {
    const ph = this.physiology;
    const top = (/** @type {number} */ v) => clamp(v, 0.3 * this.L, 3 * this.L);
    const walk = Math.min(top(ph.walkSpeed), this.legs.speedCap) * (1 - WADE_SLOW * this.wade);
    return lerp(this.afloat < 1 ? walk : 0, top(ph.swimSpeed), this.afloat) * this.speedScale;
  }

  /** How high above the ground it stands on the water has to be to carry the body: just over its shoulders, the head clear. */
  floatHeight() {
    const sp = this.anatomy.spine;
    const k = clamp(Math.round(0.3 * sp.bones.length), 1, sp.joints.length - 1);
    const depth = sp.depths ? sp.depths[Math.min(k, sp.depths.length - 1)] : 0;
    let line = sp.joints[k][2] + 0.4 * depth;
    // The eyes stay clear, on a body that carries them high.
    const eyes = this.anatomy.rigid.filter((r) => r.kind === "eye").map((r) => r.base[2]);
    if (eyes.length) line = Math.min(line, Math.max(Math.max(...eyes) - 0.04 * this.L, sp.joints[k][2] - 0.5 * depth));
    return line - this.groundZ;
  }

  /**
   * How the water carries the body this frame: wading, floating off, swimming at the surface (`RigInput.depth`), or in open
   * water, where it swims as deep as it likes.
   * @param {number} dt
   * @param {RigInput} input
   * @param {number} vz how fast it swims up, m/s
   */
  float(dt, input, vz) {
    if (input.depth === undefined) {
      this.afloat = this.medium === "water" ? 1 : 0;
      this.wade = 0;
      this.zOffset += vz * dt;
      return;
    }
    // How far the water would lift it off its standing height.
    const lift = input.depth - this.floatLine;
    const want = smooth01(1 + lift / Math.min(0.12 * this.L, 0.5 * this.floatLine));
    this.afloat += (want - this.afloat) * (1 - Math.exp(-FLOAT_RATE * dt));
    if (want === 0 && this.afloat < 0.002) this.afloat = 0;
    if (want === 1 && this.afloat > 0.998) this.afloat = 1;
    this.wade = clamp(input.depth / Math.max(this.floatLine, 1e-6), 0, 1) * (1 - this.afloat);
    // It rides at the surface, unless it dives; let be, it comes up again.
    const top = Math.max(0, lift);
    const up = vz < 0 ? vz : Math.max(vz, (top - this.zOffset) * 2 * FLOAT_RATE);
    this.zOffset = clamp(this.zOffset + up * dt, 0, Math.max(top, 0));
  }

  /**
   * Advance one frame and write the pose.
   * @param {number} dt seconds
   * @param {RigInput} [input]
   */
  update(dt, input = {}) {
    dt = Math.min(dt, 0.05);
    const L = this.L;
    const ph = this.physiology;
    this.time += dt;
    /** How much of the body swims, 0 .. 1, as last frame's float left it. */
    const afloat = this.afloat;
    const water = afloat > 0;
    const swim = this.swim;
    swim.weight = afloat;

    // 1. Drive.
    const vmax = this.maxSpeed;
    const throttle = clamp(input.throttle ?? 0, -1, 1);
    // A jet's thrust comes in pulses: the speed it is pushed to surges on each power stroke and sags on the recovery; so
    // does a limbed swimmer's, by how much its limbs push together (`Swim.surge`).
    const jetting = water && ph.swimMode === "jet";
    const pulse = jetting ? 1 + JET_SURGE * Math.cos(2 * Math.PI * (this.swimPhase - Math.floor(this.swimPhase) - JET_POWER_SHARE / 2)) : water ? lerp(1, swim.surge, afloat) : 1;
    const wanted = throttle * vmax * (throttle < 0 ? 0.45 : 1) * pulse;
    const before = this.speed;
    // Water carries a body on when it stops swimming: it glides, a big one longer.
    const coasting = Math.abs(throttle) < 0.02;
    // One that takes hold of something brakes for it.
    const brakes = coasting && this.hold.aim ? 3 : 1;
    const pick = lerp(4, (coasting ? SWIM_COAST * brakes : SWIM_PICK_UP) * sizeTempo(L), afloat);
    const led = input.led ?? this.hold.pulled(dt);
    if (led) {
      // The gait keeps time with the ground really covered, a little smoothed: what leads it may move by steps.
      const along = (led.dx * Math.cos(this.psi) + led.dy * Math.sin(this.psi)) / Math.max(dt, 1e-3);
      this.speed += (along - this.speed) * Math.min(1, LED_RATE * dt);
    } else this.speed += (wanted - this.speed) * Math.min(1, pick * dt);
    this.accel = (this.speed - before) / Math.max(dt, 1e-6);
    const speedFrac = clamp(Math.abs(this.speed) / vmax, 0, 1);
    // A walker turns no faster than its legs can step round (a big creature turns slowly).
    const turnMax = Math.min(clamp(ph.turnRate, 0.9, 2.6), afloat < 0.5 && this.stride && this.feet.length ? this.stride.turnCap : Infinity);
    // A swimmer cannot turn on the spot but slowly, by its limbs: its turn follows its speed.
    const steerGain = lerp(1, 0.3 + 0.25 * swim.plan.limbShare + (0.7 - 0.25 * swim.plan.limbShare) * speedFrac, afloat);
    const wantedTurn = clamp(input.steer ?? 0, -1, 1) * turnMax * steerGain;
    if (led) {
      this.omega += (led.turn / Math.max(dt, 1e-3) - this.omega) * Math.min(1, LED_RATE * dt);
      this.psi += led.turn;
      this.x += led.dx;
      this.y += led.dy;
    } else {
      this.omega += (wantedTurn - this.omega) * Math.min(1, 7 * dt);
      this.psi += this.omega * dt;
      this.x += Math.cos(this.psi) * this.speed * dt;
      this.y += Math.sin(this.psi) * this.speed * dt;
    }
    const hold = this.hold;
    // What a clip asks of the trunk, the tail and free hands: on land only, as strokes need all of them in water.
    const act = afloat < 0.5 ? (input.anim ?? null) : null;
    hold.gestures = act?.hands ?? [];
    hold.think(dt, speedFrac);
    const rise = water ? clamp(input.rise ?? 0, -1, 1) : 0;
    // It keeps its place by what it takes hold of.
    const [sx, sy, sz] = hold.station;
    if (water && !led && (sx || sy)) {
      this.x += (Math.cos(this.psi) * sx - Math.sin(this.psi) * sy) * dt;
      this.y += (Math.sin(this.psi) * sx + Math.cos(this.psi) * sy) * dt;
    }
    const vz = rise * vmax * 0.5;
    // Keeping its place it does not tip: its mouth or its arms would swing off what they are after.
    this.float(dt, input, vz + (water ? sz : 0));
    const targetPitch = water ? clamp(Math.atan2(-vz, Math.max(Math.abs(this.speed), 0.25 * vmax)), -0.7, 0.7) : 0;
    this.pitch = this.pitchSpring.update(dt, targetPitch);
    const targetRoll = water ? clamp(-this.omega * 0.18 * speedFrac, -0.35, 0.35) : 0;
    this.roll = this.rollSpring.update(dt, targetRoll);

    // 2. History: a heading each step of arc, and the body curls round even in a turn on the spot.
    const arcStep = Math.abs(this.speed) * dt + 0.3 * L * Math.abs(this.omega) * dt;
    this.travelled += arcStep;
    const last = this.hist[this.hist.length - 1];
    if (this.travelled - last.s >= this.histStep) this.hist.push({ s: this.travelled, psi: this.psi });
    else last.psi = this.psi;
    while (this.hist.length > 3 && this.hist[1].s < this.travelled - 2.5 * L) this.hist.shift();

    // Where to look: the head turns towards a target, within a limit, by the neck.
    let lookTarget = 0;
    if (input.look) {
      const dx = input.look[0] - (this.neckAnchor[0] + this.x);
      const dy = input.look[1] - (this.neckAnchor[1] + this.y);
      lookTarget = clamp(wrap(Math.atan2(dy, dx) - this.psi), -1, 1);
    }
    this.lookYaw = this.lookSpring.update(dt, lookTarget);

    // Crawl and swim clocks (a walker's clock is the gait's own).
    this.crawlClock += (Math.abs(this.speed) / (0.3 * L)) * dt;
    const wave = ph.wave;
    if (water) swim.advance(dt, { throttle, steer: clamp(input.steer ?? 0, -1, 1), speed: this.speed, vmax, finPhase: this.swimPhase });
    // A body its limbs drive sweeps its tail and fins in time with them; any other by its own wave.
    const beat = wave.frequency * (0.35 + 0.65 * speedFrac) + 0.25;
    const flapRate = swim.plan.fins === "row" ? Math.min(beat, FIN_ROW_HZ * swim.tempo) : beat;
    const limbed = swim.limbs.length ? smooth01((swim.plan.limbShare - 0.35) / 0.3) : 0;
    this.swimPhase += lerp(flapRate, swim.rate, water ? limbed : 0) * dt;

    // 3. Body trails the head; a wave rides the spine.
    const S = this.spineBones.length;
    // One foot hops (the stride holds it planted at rest and swings it between steps); none, the body crawls.
    const walking = afloat < 1 && this.feet.length >= 1;
    const stride = walking && this.stride ? this.stride : null;
    // Back in its depth, it puts its feet down afresh.
    if (stride && this.floated) stride.ready = false;
    this.floated = !walking && water;
    if (stride) stride.wade = this.wade;
    if (stride) stride.settles = !!act?.trunk && (act.trunk.up < 0 || act.trunk.bow > 0.05);
    if (stride) stride.stooping = hold.stoop > 0 || (act?.trunk?.bow ?? 0) > 0.05;
    if (stride) stride.advance(dt, { speed: this.speed, omega: this.omega, accel: this.accel, hold: (!!input.anim && input.anim.legs !== "locomote") || (hold.plants && Math.abs(throttle) < 0.02 && speedFrac < 0.08) });
    /** @type {number[]} */
    const psiK = new Array(S);
    psiK[0] = this.psi + this.lookYaw;
    for (let k = 1; k < S; k++) {
      const trail = this.headingAt(this.travelled - this.arc[k]);
      const share = k < LOOK_SHARE.length ? LOOK_SHARE[k] : 0;
      let theta = 0;
      const u = this.arcU[k];
      if (afloat < 1) {
        if (stride) {
          // The stride's twist: hips and shoulders turning with the legs ahead.
          theta = stride.pose.yaw[k];
        } else if (walking && this.legs instanceof Gait) {
          // The body between the leg groups twists as their feet pass each other.
          theta = this.legs.twistAt(u);
        } else {
          // A crawl: an anguilliform wave, driven by speed.
          const crawlPhase = this.crawlClock * 0.7 + this.time * 0.05;
          const env = 0.05 + 0.1 * u;
          theta = ((env * 2 * Math.PI) / 0.65) * Math.cos(2 * Math.PI * (crawlPhase - u / 0.65)) * Math.min(1, speedFrac * 4 + 0.05);
        }
      }
      // In water the swim mode's wave, as much of it as the body's build calls for, and the girdles turning with the limbs.
      if (water) theta = lerp(theta, swim.waveTurn(u, wave, this.swimPhase, speedFrac) + swim.pose.yaw[k], afloat);
      // A quiet ripple at rest keeps it alive (a walker breathes and shifts its weight instead).
      if (!stride) theta += 0.025 * Math.sin(this.time * 1.3 - u * 5) * (0.2 + u);
      // An upright trunk turns at the waist as it draws back an arm and strikes.
      if (hold.twist && k < hold.fore) theta += hold.twist * (1 - k / hold.fore);
      // A clip's turn at the waist, spread from the hips forward, and a tail it swings.
      if (act?.trunk?.twist && k < hold.pivot) theta += act.trunk.twist * (1 - k / hold.pivot);
      if (act?.tail?.wag) theta += act.tail.wag * this.tailShare(k);
      psiK[k] = trail + this.lookYaw * share + theta;
    }
    this.psiK = psiK;

    // 4. Forward kinematics, with the extra turns.
    const n = this.n;
    /** @type {(Quat | null)[]} */
    const worldRot = new Array(n).fill(null);
    /** @type {(Quat | null)[]} */
    const localRot = new Array(n).fill(null);
    for (let k = 1; k < S; k++) worldRot[this.spineBones[k]] = qyaw(psiK[k] - psiK[k - 1]);
    const m = this.anatomy.mouth;
    if (input.bite && this.biteClock === null) this.biteClock = 0;
    if (this.biteClock !== null) {
      // Open fast, shut a little slower.
      this.biteClock += dt;
      const c = this.biteClock;
      this.bite = c < 0.12 ? c / 0.12 : c < 0.42 ? 1 - (c - 0.12) / 0.3 : 0;
      if (c >= 0.42) this.biteClock = null;
    }
    const breath = 0.04 * (1 + Math.sin(this.time * 2.6));
    // A bite opens quickly and shuts hard.
    const anim = this.withHold(input.anim ?? null);
    const open = clamp(Math.max(input.open ?? 0, this.bite, anim?.ports.open ?? 0, hold.jaw) + breath, 0, 1);
    // Every mouth opens together.
    for (const mm of this.anatomy.mouths ?? [m]) if (mm.muzzle) localRot[mm.bone] = qpitch(jawAngle(mm, open));
    this.jaw = open;
    // The torso as the planted legs hold it (a walker's lift, tilt, roll, shift and twist), from last frame's feet.
    const legacy = this.legs instanceof Gait ? this.legs : null;
    const legged = walking && this.feet.length > 0 && legacy !== null;
    const tor = legacy ? legacy.torso : { pitch: 0, roll: 0, dz: 0, shift: 0 };
    if (legged && legacy) legacy.torsoStep(dt, this.P, this.psi, this.P[1] ?? this.P[0]);
    const tp = legged ? tor.pitch : 0;
    const tr = legged ? tor.roll : 0;
    // The whole body takes the tilt about the neck; the head takes a fraction of it, so it stays steady while the hips rock.
    const bodyRot = qmul(qroll(this.roll + tr), qpitch(this.pitch + tp));
    const headRot = qmul(qroll(this.roll + 0.2 * tr), qpitch(this.pitch + 0.2 * tp));
    const rootQ = qmul(qyaw(this.psi + this.lookYaw), bodyRot);
    // The creature's own place is an offset from its rest pose, so (0, 0) at heading zero is the rest pose.
    const lift = legged ? tor.dz : 0;
    const shift = legged ? tor.shift : 0;
    /** @type {Vec3} */
    let anchor = [this.neckAnchor[0] + this.x - Math.sin(this.psi) * shift, this.neckAnchor[1] + this.y + Math.cos(this.psi) * shift, this.neckAnchor[2] + this.zOffset + lift];
    if (water) {
      // The trunk as the strokes hold it: every spine bone's pitch, the body tipped about its middle
      // (at the surface about its neck, which keeps the head out of the water), riding up on each push.
      for (let k = 0; k < S; k++) this.swimPitch[k] = this.pitch + swim.pose.pitch[k];
      const [dx, dz] = swim.tipping(this.swimPitch);
      const c = Math.cos(this.psi);
      const s = Math.sin(this.psi);
      anchor = [this.neckAnchor[0] + this.x - c * dx, this.neckAnchor[1] + this.y - s * dx, this.neckAnchor[2] + this.zOffset - (input.depth === undefined ? dz : 0) + swim.pose.up];
    }
    if (stride) {
      // The stride moves the neck so the hips stand where it wants them: forward, sideways (the sway), up.
      const [ax, ay, az] = stride.pose.anchor;
      const c = Math.cos(this.psi);
      const s = Math.sin(this.psi);
      /** @type {Vec3} */
      const walked = [this.neckAnchor[0] + this.x + c * ax - s * ay, this.neckAnchor[1] + this.y + s * ax + c * ay, this.neckAnchor[2] + (water ? 0 : this.zOffset) + az];
      anchor = water ? lerp3(walked, anchor, afloat) : walked;
    }
    // The clips' body drop: the neck lowers and the trunk pitches about the hind hips by the same amount, so they stay.
    const drop = anim ? clamp(anim.drop + this.reachDrop, -0.25 * L, this.dropMax) : 0;
    const dropPitch = Math.asin(clamp(drop / Math.max(this.dropArm, 1e-6), -0.6, 0.6));
    anchor = [anchor[0], anchor[1], anchor[2] - drop];
    // Stooping to reach: the hips sink and the trunk bows over them, or over where its fore part rises, which stays put.
    const { bow, ahead: bowAhead, up: bowUp } = hold.stooped(water ? 0 : Math.max(hold.stoop, act?.trunk?.bow ?? 0), water ? 0 : (act?.trunk?.arch ?? 0) + hold.rears);
    if (act?.trunk && !water) {
      // Over its feet, no further than its legs let it.
      const most = 0.35 * Math.max(hold.hipH, 0.15 * L);
      const ahead = clamp(act.trunk.ahead, -most, most);
      const aside = clamp(act.trunk.side, -most, most);
      anchor = [anchor[0] + Math.cos(this.psi) * ahead - Math.sin(this.psi) * aside, anchor[1] + Math.sin(this.psi) * ahead + Math.cos(this.psi) * aside, anchor[2] + clamp(act.trunk.up, -SITS * hold.hipH, 0.12 * hold.hipH)];
    }
    if (hold.stoop > 0 || hold.leaned || hold.reared || act?.trunk) {
      const on = bowAhead + (water ? 0 : hold.leaned);
      anchor = [anchor[0] + Math.cos(this.psi) * on, anchor[1] + Math.sin(this.psi) * on, anchor[2] + bowUp];
    }
    this.armPhase += dt * Math.min(this.legs.rate ?? 0, 2.2);
    this.dt = dt;
    this.finMotion(worldRot, localRot, rootQ, speedFrac);
    this.feelerMotion(localRot);
    this.softMotion(localRot, speedFrac);
    if (water) this.octopusMotion(worldRot, localRot, rootQ, speedFrac, afloat);
    this.wingMotion(worldRot, rootQ, speedFrac);
    this.handMotion(localRot, input.grip ?? anim?.ports.grip);
    /** The port values the clips set this frame, for parts that read them (blink, snarl, chew). */
    this.ports = anim ? anim.ports : {};

    const { P, Q } = this;
    const walkedHead = stride ? qmul(qpitch(stride.pose.headPitch + dropPitch), qroll(stride.pose.headRoll)) : qmul(qpitch(dropPitch), headRot);
    const headQ = water ? nlerp(walkedHead, qmul(qpitch(this.pitch + swim.pose.headPitch + dropPitch), qroll(this.roll + swim.pose.headRoll)), afloat) : walkedHead;
    const q0 = qmul(qyaw(this.psi + this.lookYaw), qmul(qpitch(0.6 * bow[0]), qmul(headQ, this.restQ[0])));
    /** Spine bones' turns from the stride: absolute in the heading frame (pitch, then roll, under the yaw). */
    const spineK = stride || water ? this.spineIndex : null;
    // The anchor is the neck joint (bone 1's head), so the head turns about the neck.
    const toNeck = this.n > 1 ? this.ploc[1] : /** @type {Vec3} */ ([0, 0, 0]);
    const neckBone = S > 1 ? this.spineBones[1] : -1;
    for (let i = 0; i < n; i++) {
      const p = this.parent[i];
      /** @type {Quat} */
      let q;
      if (p < 0) {
        q = q0;
        const o = qrot(q0, toNeck);
        P[i] = [anchor[0] - o[0], anchor[1] - o[1], anchor[2] - o[2]];
      } else {
        const k = spineK ? spineK.get(i) : undefined;
        if (spineK && k !== undefined) {
          // Pitched and rolled as the stride and the strokes hold it, each by its share.
          const w = stride ? afloat : 1;
          const pitch = lerp(stride ? stride.pose.pitch[k] : 0, this.swimPitch[k], w);
          const roll = lerp(stride ? stride.pose.roll[k] + (act?.trunk ? act.trunk.roll * clamp(1.5 * (1 - k / hold.pivot), 0, 1) : 0) : 0, this.roll + swim.pose.roll[k], w);
          const raised = act?.tail?.lift || this.tailUp ? ((act?.tail?.lift ?? 0) + this.tailUp) * this.tailShare(k) : 0;
          q = qmul(qyaw(psiK[k]), qmul(qpitch(pitch + dropPitch + bow[k] + raised), qmul(qroll(roll), this.restQ[i])));
        }
        else q = i === neckBone ? qmul(qyaw(psiK[1]), qmul(qmul(qpitch(dropPitch + bow[1]), bodyRot), this.restQ[i])) : qmul(Q[p], this.qloc[i]);
        const o = qrot(Q[p], this.ploc[i]);
        P[i] = [P[p][0] + o[0], P[p][1] + o[1], P[p][2] + o[2]];
      }
      const w = i === neckBone || (spineK && spineK.has(i)) ? null : worldRot[i];
      if (w) q = qmul(w, q);
      const l = localRot[i];
      if (l) q = qmul(q, l);
      Q[i] = q;
    }

    // Sat down or bowed, it rests on the ground and does not go into it.
    if (act?.trunk && !water) {
      let low = Infinity;
      for (const { b, d, r } of this.trunkRods) {
        // The root of its tail rests on the ground with it; the rest is held up below.
        if (this.tailBones.indexOf(b) > 1) continue;
        low = Math.min(low, P[b][2] - r, P[b][2] + qrot(Q[b], d)[2] - r);
      }
      const up = Math.max(this.groundZ - low, this.perch);
      if (up > 0) for (const p of P) p[2] += up;
      // A tail that hung through the ground last frame, swinging and all, is held up along it.
      const more = this.hung > 0 ? (32 * this.hung) / L : -0.1;
      this.tailUp = clamp(this.tailUp + more * Math.min(1, 6 * dt), 0, 0.9);
      // Its feelers hang from the head, which goes down later in the frame: they lift it from the next one on.
      this.perch = Math.max(0, this.perch + (this.sunk > 0 ? 8 * this.sunk : -0.12 * L) * dt);
    } else {
      this.tailUp *= Math.exp(-3 * dt);
      this.perch = 0;
    }

    // 4b. The neck pass: head turns, look and the mouth's goal, met by the neck chain with the trunk held. The head follows
    // the eyes there (the gaze's head point, which lags them on a spring) unless a clip is looking, or the body is held
    // still, or a look point was given; turned about the neck with the trunk held, it never moves the feet.
    // A clip that looks takes the head over from the gaze as its own look's weight rises, never all at once.
    const gazeHead = !this.still && !input.look && this.gazer.head;
    if (gazeHead && this.gazer.head) {
      const gh = this.gazer.head;
      const clip = anim && anim.look.target ? anim.look : null;
      const wc = clip ? clamp(clip.weight, 0, 1) : 0;
      const ct = clip && clip.target ? clip.target : gh;
      const look = { target: /** @type {Vec3} */ ([lerp(gh[0], ct[0], wc), lerp(gh[1], ct[1], wc), lerp(gh[2], ct[2], wc)]), weight: lerp(GAZE_HEAD_SHARE, wc, wc) };
      this.neckPass({ ...(anim ?? stillFrame()), look });
    } else if (anim) this.neckPass(anim);

    // 5. Feet.
    if (walking) {
      const yawOf = (/** @type {number} */ bone) => {
        const k = this.spineIndex.get(bone);
        return k === undefined ? this.psi : psiK[k];
      };
      const trailAhead = (/** @type {number} */ bone, /** @type {number} */ tau) => this.trailAhead(bone, tau);
      const body = { speed: this.speed, omega: this.omega, psi: this.psi, anchor: P[1] ?? P[0], speedFrac, yawOf, trailAhead };
      if (this.legs instanceof Gait) this.legs.step(dt, { P, Q }, body);
      else this.legs.place(dt, { P, Q }, body);
    } else for (const f of this.feet) f.swinging = false;
    // In water the limbs stroke, from the hips as the trunk is posed.
    if (water) swim.place({ P, Q }, this.strokeFrame, afloat);

    // 6. Secondary motion: the free bones swing on top of their pose; a swimmer's tail is its wave's alone.
    const tailShow = 1 - afloat;
    for (const b of this.tailBones) {
      const k = this.swing.slot[b];
      if (k >= 0) this.swing.weight[k] += (tailShow - this.swing.weight[k]) * Math.min(1, 4 * dt);
    }
    for (const b of this.strokeBones) {
      const k = this.swing.slot[b];
      if (k >= 0) this.swing.weight[k] = lerp(1, STROKE_SWING, afloat);
    }
    this.swing.apply(dt, P, Q);

    // 7. The arms, brought to what they reach for or hold.
    hold.after(dt, { P, Q });

    this.look(dt, input, P, Q);
    this.hung = 0;
    if (act?.trunk) for (const { b, d, r } of this.trunkRods) if (this.tailBones.includes(b)) this.hung = Math.max(this.hung, this.groundZ + r + 0.025 * L - Math.min(P[b][2], P[b][2] + qrot(Q[b], d)[2]));
    this.sunk = 0;
    for (const f of this.feelers) for (const b of f.bones) this.sunk = Math.max(this.sunk, this.groundZ + 0.005 * L - P[b][2]);

    for (let i = 0; i < n; i++) {
      this.positions[i * 3] = P[i][0];
      this.positions[i * 3 + 1] = P[i][1];
      this.positions[i * 3 + 2] = P[i][2];
      this.rotations[i * 4] = Q[i][0];
      this.rotations[i * 4 + 1] = Q[i][1];
      this.rotations[i * 4 + 2] = Q[i][2];
      this.rotations[i * 4 + 3] = Q[i][3];
    }
  }

  /** How much of what a clip does with the tail a spine bone takes, growing from its root to its tip. @param {number} k */
  tailShare(k) {
    const t = this.stride?.tailK ?? [];
    const at = t.indexOf(k);
    return at < 0 ? 0 : (at + 1) / t.length;
  }

  /**
   * What the clips ask, with what the hold asks of the mouth and head on top.
   * @param {import("../anim/player.js").AnimFrame | null} anim
   * @returns {import("../anim/player.js").AnimFrame | null}
   */
  withHold(anim) {
    const mouth = this.hold.mouthGoal();
    const watched = this.hold.watched();
    if (!mouth && !watched) return anim;
    /** @type {import("../anim/player.js").AnimFrame} */
    const out = anim ? { ...anim } : stillFrame();
    if (mouth) out.mouth = { offset: [0, 0, 0], ground: 0, toward: 1, target: mouth.target, weight: mouth.weight, nod: true };
    if (watched && !out.look.target) out.look = { target: watched, weight: 0.7 };
    return out;
  }

  /**
   * Where the eyes look and when they blink, from the head as it is posed this frame (`this.gaze`).
   * @param {number} dt
   * @param {RigInput} input
   * @param {Vec3[]} P
   * @param {Quat[]} Q
   */
  look(dt, input, P, Q) {
    const head = this.spineBones[0];
    const turn = (/** @type {number} */ b) => qmul(Q[b], qconj(this.restQ[b]));
    /** @type {Vec3} */
    let eye = [0, 0, 0];
    if (this.eyes.length) {
      for (const e of this.eyes) {
        const p = qrot(turn(e.bone), sub(e.base, this.restHead[e.bone]));
        for (let i = 0; i < 3; i++) eye[i] += (P[e.bone][i] + p[i]) / this.eyes.length;
      }
    } else eye = [...P[head]];
    const forward = qrot(turn(head), [1, 0, 0]);
    const moving = Math.abs(this.speed) > 0.05 * this.L;
    this.gazer.update(dt, { eye, forward, interest: input.interest ?? null, viewer: input.viewer ?? null, moving });
    // A clip's blink (its `blink` port) closes the lids too.
    this.gaze = { point: this.gazer.point ? [...this.gazer.point] : null, blink: Math.max(this.gazer.blink, this.ports?.blink ?? 0, SQUINT * (this.ports?.squint ?? 0)) };
  }

  /**
   * Meet the clips' head goals (docs/design/animation-clips.md, "The runtime"), as Spore delegated a mouth's goal to the
   * spine: the head's turn (the clips' head turns and the look target, about the neck joint, aiming the face, which need
   * not lie along the head bone) is applied directly; the mouth's goal is then met by bending the neck alone (a
   * distributed bend from the trunk, which is held), so the head is carried to it rather than pointed at it. Every bone on
   * the head and neck is carried along, and what the neck cannot reach downwards the body drops next frame.
   * @param {import("../anim/player.js").AnimFrame} anim
   */
  neckPass(anim) {
    const { P, Q } = this;
    const chain = this.neckChain;
    const S = this.spineBones.length;
    if (chain.length >= S || this.neckBearsLegs) return;
    const J = chain.map((b) => /** @type {Vec3} */ ([...P[b]]));
    J.push(/** @type {Vec3} */ ([...P[this.spineBones[chain.length]]]));
    const j0 = J[0];
    const j1 = J[1];
    const left = /** @type {Vec3} */ ([-Math.sin(this.psi), Math.cos(this.psi), 0]);
    // 1. The head's turn about the neck joint: the clips' turns, then the look.
    const h = anim.head;
    /** @type {Quat} */
    let R = qmul(qaxis([0, 0, 1], h.yaw), qaxis(left, h.pitch));
    const lk = anim.look;
    /** The look's own turn. @type {Quat} */
    let turned = [0, 0, 0, 1];
    if (lk.target && lk.weight > 0) {
      const d = sub(lk.target, j1);
      const yawRel = wrap(Math.atan2(d[1], d[0]) - this.psi);
      const behind = clamp((Math.abs(yawRel) - 1.6) / 0.8, 0, 1);
      const yaw = this.psi + clamp(yawRel, -1.1, 1.1);
      const pitch = clamp(Math.atan2(d[2], Math.hypot(d[0], d[1])), -0.7, 0.6);
      /** @type {Vec3} */
      const want = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
      const face = qrot(qmul(R, Q[0]), this.faceLocal);
      const w = lk.weight * (1 - behind);
      const c = clamp(face[0] * want[0] + face[1] * want[1] + face[2] * want[2], -1, 1);
      const ang = Math.acos(c) * w;
      const ax = /** @type {Vec3} */ ([face[1] * want[2] - face[2] * want[1], face[2] * want[0] - face[0] * want[2], face[0] * want[1] - face[1] * want[0]]);
      const al = Math.hypot(ax[0], ax[1], ax[2]);
      if (al > 1e-9 && ang > 1e-9) turned = qaxis([ax[0] / al, ax[1] / al, ax[2] / al], ang);
    }
    if (anim.mouth.nod && anim.mouth.target && anim.mouth.weight > 0) {
      // Reaching for a thing, the head nods or turns to bring its mouth the way the thing lies, before the neck goes after it.
      const out = add(sub(j0, j1), qrot(Q[0], this.mouthLocal));
      const to = qfromTo(norm(out), norm(sub(anim.mouth.target, j1)));
      const a = 2 * Math.acos(Math.min(1, Math.abs(to[3])));
      turned = qmul(qpowId(to, Math.min(1, NOD_MOST / Math.max(a, 1e-6)) * clamp((Math.PI - a) / 0.6, 0, 1) * anim.mouth.weight), qpowId(turned, 1 - anim.mouth.weight));
    }
    {
      // A head turns no faster than a neck can: running past what it looks at, the way to it swings round in a few frames.
      const yq = qyaw(this.psi);
      const yi = qyaw(-this.psi);
      const was = qmul(yq, qmul(this.lookTurn, yi));
      const step = qmul(turned, qconj(was));
      const a = 2 * Math.acos(Math.min(1, Math.abs(step[3])));
      const most = HEAD_SLEW * this.dt;
      if (a > most) turned = qmul(qpowId(step, most / a), was);
      this.lookTurn = qmul(yi, qmul(turned, yq));
      R = qmul(turned, R);
    }
    if (h.roll) {
      const face = qrot(qmul(R, Q[0]), this.faceLocal);
      R = qmul(qaxis(face, h.roll), R);
    }
    // 2. The mouth's goal, met by the neck: the neck's tip (the head's joint) moves by what the mouth still needs.
    const headVec = qrot(R, sub(j0, j1));
    const mouthNow = /** @type {Vec3} */ ([0, 1, 2].map((i) => j1[i] + headVec[i] + qrot(qmul(R, Q[0]), this.mouthLocal)[i]));
    const m = anim.mouth;
    /** @type {Vec3[]} */
    let neck = J.slice(1);
    /** Each neck bone's turn (identity where the neck is not bent). @type {Quat[]} */
    let turns = neck.slice(1).map(() => /** @type {Quat} */ ([0, 0, 0, 1]));
    let residual = 0;
    if (m.weight > 0 && neck.length >= 2) {
      const c = Math.cos(this.psi);
      const s = Math.sin(this.psi);
      /** @type {Vec3} */
      let g = [mouthNow[0] + c * m.offset[0] - s * m.offset[1], mouthNow[1] + s * m.offset[0] + c * m.offset[1], mouthNow[2] + m.offset[2]];
      if (m.ground) g[2] = lerp(g[2], this.groundZ + 0.03 * this.L, m.ground);
      if (m.target && m.toward) g = [lerp(g[0], m.target[0], m.toward), lerp(g[1], m.target[1], m.toward), lerp(g[2], m.target[2], m.toward)];
      /** @type {Vec3} */
      let tip = [j1[0] + (g[0] - mouthNow[0]) * m.weight, j1[1] + (g[1] - mouthNow[1]) * m.weight, j1[2] + (g[2] - mouthNow[2]) * m.weight];
      const wantZ = tip[2];
      // A goal beyond the neck's reach is held at its edge, so the neck does not snap straight towards it.
      const base = neck[neck.length - 1];
      let reach = 0;
      for (let k = 0; k + 1 < neck.length; k++) reach += Math.hypot(neck[k][0] - neck[k + 1][0], neck[k][1] - neck[k + 1][1], neck[k][2] - neck[k + 1][2]);
      const d = sub(tip, base);
      const dl = Math.hypot(d[0], d[1], d[2]);
      if (dl > 0.97 * reach) tip = [base[0] + (d[0] * 0.97 * reach) / dl, base[1] + (d[1] * 0.97 * reach) / dl, base[2] + (d[2] * 0.97 * reach) / dl];
      const solved = bendChainTurns(neck, tip, { maxBend: 0.5, iterations: 4, axis: left });
      turns = solved.turns;
      residual = solved.joints[0][2] - wantZ;
    }
    // Slew the neck's bend from last frame's towards this frame's solution at a bounded rate (kept in the heading's
    // frame), so no neck bone can jump in a frame whatever the solve does, and a finished clip's bend unwinds smoothly.
    {
      const yq = qyaw(this.psi);
      const yi = qyaw(-this.psi);
      const prev = this.neckTurns;
      const maxStep = NECK_SLEW * this.dt;
      let still = true;
      if (prev && prev.length === turns.length) {
        turns = turns.map((t, j) => {
          const pw = qmul(yq, qmul(prev[j], yi));
          const delta = qmul(t, qconj(pw));
          const a = 2 * Math.acos(Math.min(1, Math.abs(delta[3])));
          return a > maxStep ? qmul(qpowId(delta, maxStep / a), pw) : t;
        });
      }
      for (const t of turns) if (Math.abs(t[3]) < 0.99999) still = false;
      this.neckTurns = still ? null : turns.map((t) => qmul(yi, qmul(t, yq)));
      // Rebuild the neck's joints from the base by the slewed bends.
      const fk = J.slice(1);
      neck = fk.map((q) => /** @type {Vec3} */ ([...q]));
      for (let j = neck.length - 2; j >= 0; j--) {
        const v = qrot(turns[j], sub(fk[j], fk[j + 1]));
        neck[j] = [neck[j + 1][0] + v[0], neck[j + 1][1] + v[1], neck[j + 1][2] + v[2]];
      }
    }
    const wantDrop = m.weight > 0.05 ? clamp(this.reachDrop + residual, 0, this.dropMax) : 0;
    this.reachDrop += (wantDrop - this.reachDrop) * Math.min(1, 5 * this.dt);
    // 3. Write it back: each neck bone turned by its own turns, the head by R and half the neck tip's turn (so it follows
    // the neck down a little, as a head does), carried to the neck's tip.
    const tipTurn = turns.length ? turns[0] : /** @type {Quat} */ ([0, 0, 0, 1]);
    // Half the neck tip's bend, less as the bend grows (half of nearly half a circle is ambiguous: it would flip).
    const tipAng = 2 * Math.acos(Math.min(1, Math.abs(tipTurn[3])));
    const half = qpowId(tipTurn, 0.5 * (1 - smooth01((tipAng - 1.6) / 0.9)));
    const HR = qmul(half, R);
    const hv = qrot(half, headVec);
    const nj1 = neck[0];
    /** @type {Vec3[]} */
    const newJ = [[nj1[0] + hv[0], nj1[1] + hv[1], nj1[2] + hv[2]], ...neck];
    /** @type {Map<number, Quat>} */
    const set = new Map([[chain[0], qmul(HR, Q[chain[0]])]]);
    turns.forEach((t, j) => set.set(chain[j + 1], qmul(t, Q[chain[j + 1]])));
    reposeChain({ P, Q }, this.parent, chain, J, newJ, this.trunkSet, set);
  }

  /**
   * The heading the head had at an arc distance of travel.
   * @param {number} s
   */
  headingAt(s) {
    const h = this.hist;
    if (s <= h[0].s) return h[0].psi;
    let lo = 0;
    let hi = h.length - 1;
    if (s >= h[hi].s) return h[hi].psi;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (h[mid].s <= s) lo = mid;
      else hi = mid;
    }
    const t = (s - h[lo].s) / (h[hi].s - h[lo].s || 1);
    return lerp(h[lo].psi, h[hi].psi, t);
  }

  /**
   * How a spine bone's head will move in a time, and how far its heading will turn, as the neck goes on at its speed and
   * turn and the body trails it along its path, as `update` poses the spine (without the gait's twist): the stride aims a
   * foot at where its hips will be. A turn reaches the hips of a long body late, along the path, so turning the whole
   * body about the neck aimed their feet far inside it, beyond the legs' reach.
   * @param {number} bone a spine bone (any other is taken as the neck)
   * @param {number} tau seconds ahead
   * @returns {[number, number, number]} the move in world x and y, m, and the turn, radians
   */
  trailAhead(bone, tau) {
    const k = this.spineIndex.get(bone) ?? 1;
    const j = this.anatomy.spine.joints;
    // How far along its path the body goes (as `update` counts it: a turn on the spot curls the body round), and the
    // heading at a place on the path, past the present on the neck's turn.
    const rate = Math.abs(this.speed) + 0.3 * this.L * Math.abs(this.omega);
    const ahead = rate * tau;
    const now = this.travelled;
    const heading = (/** @type {number} */ s) => (s <= now ? this.headingAt(s) : this.psi + (rate > 1e-9 ? (this.omega * (s - now)) / rate : 0));
    const mid = this.psi + (this.omega * tau) / 2;
    let x = Math.cos(mid) * this.speed * tau;
    let y = Math.sin(mid) * this.speed * tau;
    // The joint from the neck along the bones before it, each on its heading then less its heading now.
    for (let i = 1; i < k; i++) {
      const vx = j[i + 1][0] - j[i][0];
      const vy = j[i + 1][1] - j[i][1];
      const a = heading(now + ahead - this.arc[i]);
      const b = heading(now - this.arc[i]);
      x += vx * (Math.cos(a) - Math.cos(b)) - vy * (Math.sin(a) - Math.sin(b));
      y += vx * (Math.sin(a) - Math.sin(b)) + vy * (Math.cos(a) - Math.cos(b));
    }
    return [x, y, k === 0 ? this.omega * tau : heading(now + ahead - this.arc[k]) - heading(now - this.arc[k])];
  }

  /**
   * Arms swinging as the body walks, and the fins: rowing, flapping or steering in water (`Swim.fins`), stirring on land.
   * @param {(Quat | null)[]} worldRot
   * @param {(Quat | null)[]} localRot
   * @param {Quat} rootQ
   * @param {number} speedFrac
   */
  finMotion(worldRot, localRot, rootQ, speedFrac) {
    // Arms swing against the legs of their side as the body walks.
    if (this.afloat < 1 && this.feet.length) {
      const side = qrot(rootQ, [0, 1, 0]);
      for (const arm of this.arms) {
        // An arm swings against the leg of its side, so it is forward when the opposite foot is: locked to that foot's place about
        // its home, not to a clock of its own, so it can neither drift out of step nor alias.
        let ph = 0;
        let n = 0;
        for (const f of this.feet) {
          if (f.side === arm.side) continue;
          ph += clamp(f.slideX / Math.max(f.range, 1e-6), -1, 1);
          n++;
        }
        const gaitAmp = clamp(speedFrac * 3, 0, 1);
        const target = n ? (ph / n) * gaitAmp : 0;
        const key = arm.bones[0];
        const swung = (this.armSwing.get(key) ?? 0) + (target - (this.armSwing.get(key) ?? 0)) * Math.min(1, 18 * this.dt);
        this.armSwing.set(key, swung);
        worldRot[arm.bones[0]] = qaxis(side, -0.6 * swung);
        // The elbow bends more as the arm comes forward, and a little always: the forearm follows the upper arm and lags it.
        if (arm.bones.length > 3) localRot[arm.bones[1]] = qyaw(-(0.12 + 0.55 * Math.max(0, swung)) * gaitAmp);
      }
    }
    if (this.afloat > 0) this.swim.fins(worldRot, this.strokeFrame, { phase: this.swimPhase, speedFrac, wave: this.physiology.wave, amount: this.afloat });
    if (this.afloat === 1) return;
    // On land they only stir.
    const fwd = qrot(rootQ, [1, 0, 0]);
    const up = qrot(rootQ, [0, 0, 1]);
    const amp = 0.04 * (1 - this.afloat);
    for (const part of this.fins) {
      if (this.afloat > 0) break;
      const phase = this.swimPhase - (part.at - 0.3) * 0.5;
      const stir = (/** @type {number} */ lag, /** @type {number} */ a) => qaxis(part.side ? fwd : up, (part.side || 1) * a * amp * Math.sin(2 * Math.PI * (phase - lag)));
      const n = part.bones.length;
      worldRot[part.bones[0]] = stir(0, 1);
      if (n >= 2) {
        worldRot[part.bones[n - 2]] = stir(0.12, 0.6);
        worldRot[part.bones[n - 1]] = stir(0.25, 0.9);
      }
    }
  }

  /**
   * Tentacles and boneless tails: a wave along the chain, each bone lagging the one before and bending more
   * than it, faster for a tail and with speed.
   * @param {(Quat | null)[]} localRot
   * @param {number} speedFrac
   */
  softMotion(localRot, speedFrac) {
    for (const part of this.softs) {
      const tail = part.tags.includes("caudal");
      // In water an arm moves as an octopus's does (`octopusMotion`).
      if (this.afloat === 1 && !tail) continue;
      part.bones.forEach((b, k) => {
        const t = this.time * (tail ? 2 : 1.3) - k * 0.55 + part.side * 1.1 + part.slot * 0.7;
        const a = (0.05 + 0.025 * k) * (tail ? 1.5 : 1) * (0.6 + 0.8 * speedFrac);
        localRot[b] = qmul(qyaw(a * Math.sin(t)), qpitch(0.6 * a * Math.sin(t * 0.8 + 1)));
      });
    }
  }

  /**
   * Tentacles in water move as an octopus's arms (the user, 2026-12-14). Drifting, each arm carries slow waves that run
   * from its root to its tip, curling it towards its suckers and a little to the side, out of step with the other arms,
   * and its tip curls and uncurls. A jet (the `jet` swim mode) swims in pulses on the swim clock: on the power stroke
   * the arms snap from flared (out from the body and a little forward) to trailing behind it, straightening, and on the
   * recovery they open again; the body surges on each stroke (the drive). Any other swimmer's arms trail with speed.
   * The waves fade as it swims hard. Walking tentacles do this in water too; on land the stride places them.
   * @param {(Quat | null)[]} worldRot
   * @param {(Quat | null)[]} localRot
   * @param {Quat} rootQ
   * @param {number} speedFrac
   * @param {number} amount 0 .. 1, how much of it shows over its land sway (a body floating off its feet)
   */
  octopusMotion(worldRot, localRot, rootQ, speedFrac, amount) {
    const jet = this.physiology.swimMode === "jet";
    const p = this.swimPhase - Math.floor(this.swimPhase);
    // 0 flared .. 1 snapped together and trailing.
    const stroke = p < JET_POWER_SHARE ? smooth01(p / JET_POWER_SHARE) : 1 - smooth01((p - JET_POWER_SHARE) / (1 - JET_POWER_SHARE));
    const moving = smooth01((speedFrac - 0.05) / 0.35);
    const trail = jet ? moving * (0.3 + 0.7 * stroke) : 0.75 * moving;
    const flare = jet ? moving * (1 - stroke) : 0;
    const drift = 1 - 0.75 * moving;
    const hz = ARM_WAVE_HZ * sizeTempo(this.L);
    const t = this.time;
    const rootConj = qconj(rootQ);
    for (const part of this.softs) {
      if (part.tags.includes("caudal")) continue;
      const bones = part.bones;
      // The arm proper; the last two bones are its tip piece, which follows.
      const n = Math.max(1, bones.length - 2);
      const root = bones[0];
      // Its rest direction in the body's frame, and the way out from the body's axis it stands on.
      const d0 = qrot(this.restQ[root], [1, 0, 0]);
      const out = Math.hypot(d0[1], d0[2]) > 0.2 ? norm([0, d0[1], d0[2]]) : norm([0, part.side || 1, -0.5]);
      const back = norm([-1, 0.3 * out[1], 0.3 * out[2]]);
      const open = norm([0.35, out[1], out[2]]);
      const flared = norm(lerp3(d0, open, 0.8 * flare));
      // An arm that points forward swings back round the side, never through the body's axis.
      const aim = flared[0] * back[0] + flared[1] * back[1] + flared[2] * back[2] < 0 ? (trail < 0.5 ? norm(lerp3(flared, out, 2 * trail)) : norm(lerp3(out, back, 2 * trail - 1))) : norm(lerp3(flared, back, trail));
      if (trail > 1e-4 || flare > 1e-4) worldRot[root] = qpowId(qmul(qmul(rootQ, qfromTo(d0, aim)), rootConj), amount);
      // Trailing and flared, the arm straightens along its root's line (it is laid curled at rest).
      const straight = clamp(0.9 * trail + 0.5 * flare, 0, 1);
      const phase = part.slot * 1.7 + (part.side < 0 ? 2.1 : 0);
      let wSum = 0;
      let tipSum = 0;
      for (let k = 0; k < n; k++) {
        const u = n > 1 ? k / (n - 1) : 1;
        wSum += (0.3 + u) ** 2;
        tipSum += u ** 3;
      }
      const tipNow = 0.6 + 0.4 * Math.sin(2 * Math.PI * hz * 0.5 * t + phase);
      for (let k = 0; k < n; k++) {
        const b = bones[k];
        const u = n > 1 ? k / (n - 1) : 1;
        const w = (0.3 + u) ** 2 / wSum;
        // Curl: about the bone's own z (the limb's bending axis), positive towards the suckers; side: about its y.
        const curl = drift * (ARM_WAVE_CURL * w * Math.sin(2 * Math.PI * (hz * t - 0.8 * u) + phase) + (ARM_TIP_CURL * u ** 3 * tipNow) / Math.max(tipSum, 1e-9));
        const side = drift * ARM_WAVE_SIDE * w * Math.sin(2 * Math.PI * (0.7 * hz * t - 0.5 * u) + 1.3 * phase);
        const wave = qmul(qaxis([0, 0, 1], curl), qaxis([0, 1, 0], side));
        const unbend = k > 0 && straight > 0 ? qpowId(qfromTo([1, 0, 0], qrot(qconj(this.qloc[b]), [1, 0, 0])), straight) : null;
        const turn = unbend ? qmul(unbend, wave) : wave;
        const land = localRot[b];
        localRot[b] = amount < 1 ? nlerp(land ?? [0, 0, 0, 1], turn, amount) : turn;
      }
    }
  }

  /**
   * Wings beating: the arm rolls about the body's forward axis, mirrored, the outer bones lagging. In water they drive it,
   * faster with speed; on land nothing flies, so they only stir, a little more at a run.
   * @param {(Quat | null)[]} worldRot
   * @param {Quat} rootQ
   * @param {number} speedFrac
   */
  wingMotion(worldRot, rootQ, speedFrac) {
    if (!this.wings.length) return;
    const fwd = qrot(rootQ, [1, 0, 0]);
    this.wingPhase += this.dt * lerp(0.5 + 0.3 * speedFrac, 1.1 + 1.6 * speedFrac, this.afloat);
    const phase = this.wingPhase;
    const amp = lerp(0.05 + 0.07 * speedFrac, 0.1 + 0.45 * speedFrac, this.afloat);
    for (const part of this.wings) {
      // A wing that is also a walking leg (a bat's forelimb) walks on land; it does not flap as well.
      if (this.afloat < 1 && this.feet.some((f) => f.part === this.anatomy.parts.indexOf(part))) continue;
      const n = part.bones.length;
      // Each bone's swing is its own share on top of its parent's (a bone inherits its parent's turn), so the tip
      // swings as far as its own share says, not the sum of every bone's.
      let before = 0;
      part.bones.forEach((b, k) => {
        const lag = (k / Math.max(1, n - 1)) * 0.28;
        const swing = part.side * amp * (0.55 + 0.45 * (k / Math.max(1, n - 1))) * Math.sin(2 * Math.PI * (phase - lag));
        worldRot[b] = qaxis(fwd, swing - before);
        before = swing;
      });
    }
  }

  /**
   * Hands closing: the digits' two bones curl together (a slow open and close at rest, set by `grip`).
   * @param {(Quat | null)[]} localRot
   * @param {number} [grip]
   */
  handMotion(localRot, grip) {
    this.grips.clear();
    for (const part of this.hands) {
      const idle = 0.2 + 0.18 * Math.sin(this.time * 0.9 + part.slot + part.side);
      // A stroking hand is flat to push and loosely shut to come back.
      const stroke = this.afloat > 0 ? this.swim.limbs.find((l) => l.part === this.anatomy.parts.indexOf(part)) : undefined;
      const own = grip ?? (stroke ? lerp(idle, stroke.pose.close, this.afloat) : idle);
      const at = this.hold.graspers.find((h) => h.part >= 0 && this.anatomy.parts[h.part] === part);
      const g = at ? lerp(own, at.shut, smooth01(at.weight)) : own;
      // A hand drawn by a rigblock (a planned arm's) closes its own fingers by its `grip` port; its fan bones carry the
      // whole hand, so turning them would swing the hand, not close it.
      if (part.planned) {
        this.grips.set(part.bones[part.bones.length - 2], g);
        continue;
      }
      const n = part.bones.length;
      if (n < 2) continue;
      localRot[part.bones[n - 2]] = qpitch(0.5 * g);
      localRot[part.bones[n - 1]] = qpitch(0.8 * g);
    }
    // A hand that walks closes too, while it is lifted to hold something.
    for (const h of this.hold.graspers) {
      if (h.kind === "hand" && h.foot && h.planned && h.weight > 0) this.grips.set(this.anatomy.parts[h.part].bones[h.chain.length], h.shut * smooth01(h.weight));
    }
  }

  /**
   * Feelers trailing and searching: a slow sway, each bone lagging the last.
   * @param {(Quat | null)[]} localRot
   */
  feelerMotion(localRot) {
    for (const part of this.feelers) {
      part.bones.forEach((b, k) => {
        const t = this.time * 1.4 - k * 0.7 + part.side * 1.3 + part.slot;
        localRot[b] = qmul(qyaw(0.18 * Math.sin(t)), qpitch(0.12 * Math.sin(t * 0.8 + 1)));
      });
    }
  }
}
