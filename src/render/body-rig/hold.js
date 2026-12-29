// @ts-check
// Reach and hold: how a body takes things up, carries them, uses them and sets them down (docs/design/reach-and-hold.md).
// One system for every body and no clip for any: each verb is a few beats, and a beat says where the thing should go, as
// shares of the reach of whatever holds it, or as a place in the world; the graspers (`grasper.js`) meet that with a hand, a
// tentacle or a mouth, and the trunk bows, crouches and twists only as far as they need it to. What is thin goes in one hand,
// what is thick in two, what is too heavy to lift is dragged.
//
// In water nothing is bent down for: the body swims to the thing and keeps its place by it, what it holds weighs little, and
// what is too heavy is towed. A living thing (`Thing.alive`) that is too heavy to lift is clung to: it goes where it likes,
// and whoever holds it goes along or loses it.
//
// The caller owns the things: plain records, moved here while they are held. Say what to do (`take`, `carry` is what follows,
// `thrust`, `throwAt`, `eat`, `putDown`, `letGo`), and read `events` each frame for what has just happened. Render-side: no
// three, no randomness, nothing of the simulation's.

import { GRAVITY } from "./stride.js";
import { add, addScaled, clamp, cross, dot, lerp, norm, qconj, qfromBasis, qfromTo, qmul, qrot, sub } from "./math.js";
import { slerpQ } from "./gait.js";
import { sizeTempo } from "./second-order.js";
import { WINDINGS, graspersOf, within } from "./grasper.js";

/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */
/** @typedef {import("./rig.js").BodyRig} BodyRig */
/** @typedef {import("./grasper.js").Grasper} Grasper */

/**
 * A thing to hold: a rod with round ends, as long and as thick as it is, its length along its own x. In the rig's space,
 * metres.
 * @typedef {object} Thing
 * @property {Vec3} p its middle
 * @property {Quat} q
 * @property {number} half half its length, 0 for a ball
 * @property {number} r how thick it is, a radius
 * @property {number} weight as a share of the body's own
 * @property {number} [at] where along it one hand takes it, -1 .. 1 (0 its middle); a live one is taken where it is nearest
 * @property {Vec3} [v] its speed once thrown (`fly`)
 * @property {boolean} [alive] a creature: held by its flank; its caller moves it until it is lifted, and all the while it is
 *   clung to (`living.js`)
 * @property {boolean} [sure] its caller has settled that it is held (as the Creature stage's simulation does): it is not missed
 *   nor slips, and what the grasper lacks of the way to it, it comes
 * @property {Vec3} [tug] how it pulls at what holds it now, metres
 */
/** How a thing is held: carried; dragged over the ground or towed; or clung to where it is. @typedef {"lift" | "drag" | "cling"} How */
/** @typedef {"took" | "slipped" | "missed" | "lifted" | "bit" | "ate" | "struck" | "threw" | "put" | "gave" | "dropped"} HoldEvent */

/**
 * Where a beat brings the thing: a place in the world, or in the body's own terms: ahead, out to the grasper's side and up
 * from its shoulder, as shares of its reach.
 * @typedef {{ world: () => Vec3 } | { ahead: number, out: number, up: number }} Place
 */
/**
 * One movement of a verb.
 * @typedef {object} Beat
 * @property {string} name
 * @property {number} time seconds, on a body of the reference length
 * @property {Place} to
 * @property {() => (Vec3 | null)} [axis] the way the thing's length should lie, in the world
 * @property {() => (Vec3 | null)} [face] the way the palm looks
 * @property {number} [shut] how far the grasper is shut by the end, 0 .. 1
 * @property {boolean} [stoop] the trunk may bow and crouch for it
 * @property {boolean} [waits] it goes on a little until the grasper has really got there
 * @property {number} [twist] the shoulders' turn towards the grasper's side (negative draws it back), radians
 * @property {number} [arc] how far out and up the way there bows, a share of the reach
 * @property {(u: number) => number} [jaw] the mouth's opening through it
 * @property {number} [quick] 0 eased at both ends .. 1 thrown: fastest as it arrives
 * @property {() => void} [end] what happens as it ends
 */

/** How far a trunk that stands up bends down, radians, and how deep the hips sink, a share of their height: on one pair of legs, and on more. */
const BOW = 1.3;
const CROUCH = 0.44;
const CROUCH_MANY = 0.24;
/** How far a body on several leg groups lowers its front hips besides, a share of their height. */
const FRONT_DROP = 0.5;
/** A grasper's reach is comfortable up to this share of it; past it the body comes too. */
const EASY = 0.88;
/** How far off a thing may be and still be snatched up, in body scales: it comes the last of the way to the hand. */
const SNATCH = 0.14;
/** How fast the trunk stoops and rises, a second. */
const STOOP_RATE = 2.4;
/** A trunk whose fore part rises more steeply than this bows from there, radians. */
const RISES = 0.55;
/** How many feet a body keeps on the ground when it lifts one to hold with. */
const FEET_KEPT = 3;
/** What a thing weighs in water, of its weight on land; a live one swims against it. */
const FLOATS = 0.25;
/** Where in its reach a swimmer keeps what it takes: ahead of the shoulder, and below it. */
const STATION = Object.freeze({ ahead: 0.72, down: 0.12 });
/** How hard a swimmer goes to its place by a thing, a second, and how fast at most, a share of its top speed. */
const STATION_RATE = 3.2;
const STATION_SPEED = 0.6;
/** How far up the near side of a back a tentacle goes over it: 0 at its flank, more nearer the top. */
const OVER = 0.9;
/** How far from what it clings to a grasper may be before it slips, in body scales. */
const SLIPS = 0.3;
/** How fast one that clings on goes after what it holds, a share of its top speed, and turns to it, radians a second. */
const PULLED = 0.9;
const PULLED_TURN = 2;
/** The most it stoops meanwhile. */
const PULLED_STOOP = 0.45;
/** How fast hands follow what moves by itself, in reaches a second. */
const FOLLOWS = 4;
/** How fast a shaft turns in the hand as it is swung, radians a second. */
const LAYS = 16;
/** How far what is swung keeps from the head, in body scales. */
const CLEAR = 0.035;
/** How fast a hand goes where a clip has it go, in reaches a second. */
const FLINGS = 9;
/** How soon water stops what is thrown through it, 1/s. */
const WATER_DRAG = 1.9;

/** Where things are carried. */
const CARRY = Object.freeze({
  shaft: { ahead: 0.3, out: 0.16, up: -0.45 },
  small: { ahead: 0.52, out: -0.04, up: -0.22 },
  both: { ahead: 0.5, out: 0, up: -0.42 },
  coil: { ahead: 0.62, out: 0.1, up: 0.12 },
  mouth: { ahead: 0.96, out: 0, up: 0.02 },
});

const smooth = (/** @type {number} */ t) => t * t * (3 - 2 * t);
const UP = /** @type {Vec3} */ ([0, 0, 1]);

export class Hold {
  /** @param {BodyRig} rig */
  constructor(rig) {
    this.rig = rig;
    this.graspers = graspersOf(rig);
    this.tempo = sizeTempo(rig.L);
    /** What is held. @type {{ thing: Thing, by: Grasper[], how: How, t: number, from: { p: Vec3, q: Quat }[] } | null} */
    this.held = null;
    /** What is being reached for, before it is held. @type {{ thing: Thing, by: Grasper[], how: How } | null} */
    this.aim = null;
    /** @type {Beat[]} */
    this.beats = [];
    this.clock = 0;
    this.waited = 0;
    /** Where each busy grasper's goal is, in the heading's frame from its shoulder, metres. @type {Map<Grasper, { at: Vec3, axis: Vec3 | null, face: Vec3 | null, from: Vec3, axis0: Vec3 | null, face0: Vec3 | null, shut0: number }>} */
    this.goals = new Map();
    /** Where a clip has its free hands go this frame, and what they hold with them. @type {NonNullable<import("../anim/player.js").AnimFrame["hands"]>} */
    this.gestures = [];
    /**
     * A body that walks on all it could hold with lifts its foremost pair for them, if that leaves it two feet to stand on,
     * and rears up for it. @type {Grasper[]}
     */
    this.raises = [];
    if (!this.armed) {
      const by = this.graspers.filter((g) => g.kind !== "mouth").sort((a, b) => b.root[0] - a.root[0]);
      const pair = by.filter((g) => rig.anatomy.parts[g.part].slot === rig.anatomy.parts[by[0].part].slot);
      if (rig.feet.length - pair.length >= 2) this.raises = pair;
    }
    /** The way a shaft that is swung lies, in the heading's frame, or null, and how much of the way there it is. @type {Vec3 | null} */
    this.lay = null;
    this.laid = 0;
    /** How far those are lifted, 0..1: only as it stands. */
    this.reared = 0;
    /** What happened this frame. @type {HoldEvent[]} */
    this.events = [];
    /** How far the trunk stoops, 0 .. 1, its shoulders' twist, and how far the mouth is open. */
    this.stoop = 0;
    this.twist = 0;
    this.jaw = 0;
    /** How far its weight has gone forward over its feet, metres, and how far it would go. */
    this.leaned = 0;
    this.wantLean = 0;
    /** How a swimmer moves to keep its place by what it takes, or any body is pulled along by what it clings to, m/s, in the heading's frame. @type {Vec3} */
    this.station = [0, 0, 0];
    /** Which way along a live thing its left hand is: kept, for it turns about in the hands. */
    this.wayAlong = 0;
    /** What to do once this is done. @type {(() => void)[]} */
    this.then = [];
    /** The beat that ends this frame. @type {Beat | null} */
    this.due = null;
    /** Where the lips are taken to be, in the heading's frame from the body's place, and when that was. @type {Vec3 | null} */
    this.lipAt = null;
    this.lipTime = 0;
    /** How far off the last thing was as it closed on it, metres. */
    this.missed = 0;
    // How the trunk stoops (`shape`): the lowest hips' height; whether its fore part stands up and bends down, and from which
    // spine bone; the bone it tips about, whether all of it does, and how far; how far its hips sink, its weight goes forward
    // and its neck bends down.
    this.hipH = 0;
    this.bends = false;
    this.fore = 1;
    this.pivot = 1;
    this.whole = true;
    this.tips = 0;
    this.sink = 0;
    this.leans = 0;
    this.nods = 0;
    /** How far out from the middle its trunk and its feet come, metres: what it drags goes beside them. */
    this.flank = Math.max(0.05 * rig.L, ...rig.anatomy.spine.radii, ...rig.feet.map((f) => Math.abs(f.ankleLocal[1]) + 0.04 * rig.anatomy.scale));
    const J = rig.anatomy.spine.joints;
    const tip = add(rig.restHead[0], qrot(rig.restQ[0], rig.mouthLocal));
    /** How far its face stands out before its neck, metres. */
    this.face = 0.8 * Math.max(0, tip[0] - J[1][0]);
    this.shape();
  }

  /** How this trunk stoops: where it bends, where it tips, and how far. */
  shape() {
    const { rig } = this;
    const J = rig.anatomy.spine.joints;
    const S = rig.spineBones.length;
    const groups = rig.stride ? rig.stride.groupInfo : [];
    this.hipH = groups.length ? Math.min(...groups.map((g) => g.hipH)) : 0;
    // The fore part rises from the front legs, or on a body without legs from where it lies lowest.
    let fore = groups.length ? Math.min(...groups.map((g) => g.k)) : 1;
    if (!groups.length) for (let k = 2; k < S; k++) if (J[k][2] < J[fore][2] - 1e-6) fore = k;
    const rise = Math.atan2(J[1][2] - J[fore][2], Math.max(1e-6, J[1][0] - J[fore][0]));
    this.bends = fore > 1 && rise > RISES;
    this.fore = fore;
    // The next legs back that are far enough off to tip over: a long body with many legs lets down only its front.
    const back = groups.map((g) => g.k).filter((k) => k === fore || Math.hypot(J[k][0] - J[fore][0], J[k][2] - J[fore][2]) > 0.22 * rig.anatomy.scale).sort((a, b) => a - b);
    const hind = groups.length ? Math.max(...groups.map((g) => g.k)) : 0;
    this.pivot = groups.length ? (back[1] ?? hind) : this.bends ? fore : Math.min(S - 1, Math.round(S * 0.5));
    this.whole = !groups.length || this.pivot === hind;
    const arm = Math.max(0.15 * rig.L, Math.hypot(J[fore][0] - J[this.pivot][0], J[fore][2] - J[this.pivot][2]));
    this.tips = groups.length > 1 ? Math.asin(clamp((FRONT_DROP * this.hipH) / arm, 0, 0.75)) : this.bends ? 0 : groups.length ? 0.85 : 0.3;
    this.sink = (groups.length === 1 ? CROUCH : CROUCH_MANY) * this.hipH;
    this.leans = groups.length ? Math.min(0.3 * this.hipH, ...groups.map((g) => 0.8 * g.range)) : 0.12 * rig.L;
    this.nods = Math.min(1.05, 0.27 * (rig.neckChain.length - 1));
  }

  /**
   * The trunk stooped: how far each spine bone is bowed, radians, and how far the neck goes, ahead and up. What stands up
   * bends down first; then the hips sink, and the whole trunk tips over the hind ones, its front legs spreading.
   * @param {number} stoop 0 .. 1
   * @param {number} [arch] how far it is thrown back instead, radians: what stands up leans back, what does not rears
   * @returns {{ bow: number[], ahead: number, up: number }}
   */
  stooped(stoop, arch = 0) {
    const J = this.rig.anatomy.spine.joints;
    const bend = this.bends ? BOW * smooth(clamp(stoop / 0.7, 0, 1)) : 0;
    const late = this.bends ? smooth(clamp((stoop - 0.4) / 0.6, 0, 1)) : smooth(clamp(stoop, 0, 1));
    let ahead = 0;
    let up = 0;
    const tip = (/** @type {number} */ k) => (this.whole ? 1 : smooth(clamp((this.pivot - k) / Math.max(2, 0.5 * (this.pivot - this.fore)), 0, 1)));
    const back = this.bends ? 0 : 0.7 * arch;
    const bow = this.rig.spineBones.map((_, k) => (this.tips * late - back) * tip(k) + (k < this.fore ? (bend - (this.bends ? arch : 0)) * smooth(Math.min(1, (this.fore - k) / Math.max(1, 0.6 * this.fore))) : 0));
    for (let k = 1; k < this.pivot; k++) {
      const vx = J[k + 1][0] - J[k][0];
      const vz = J[k + 1][2] - J[k][2];
      ahead += vx - (vx * Math.cos(bow[k]) + vz * Math.sin(bow[k]));
      up += vz - (vz * Math.cos(bow[k]) - vx * Math.sin(bow[k]));
    }
    return { bow, ahead, up: up - this.sink * late };
  }

  /** Where a grasper's shoulder is with the trunk stooped, ahead of the neck's resting place and over the ground. @param {Grasper} g @param {number} stoop @returns {[number, number]} */
  rootAt(g, stoop) {
    const { rig } = this;
    const J = rig.anatomy.spine.joints;
    const { bow, ahead, up } = this.stooped(stoop);
    const k = Math.max(1, rig.spineIndex.get(g.kind === "mouth" ? rig.spineBones[Math.min(rig.neckChain.length, rig.spineBones.length - 1)] : g.parent) ?? 1);
    let x = J[1][0] + ahead;
    let z = J[1][2] + up;
    const on = (/** @type {number} */ vx, /** @type {number} */ vz, /** @type {number} */ a) => {
      x += vx * Math.cos(a) + vz * Math.sin(a);
      z += vz * Math.cos(a) - vx * Math.sin(a);
    };
    for (let i = 1; i < k; i++) on(J[i + 1][0] - J[i][0], J[i + 1][2] - J[i][2], bow[i]);
    on(g.root[0] - J[k][0], g.root[2] - J[k][2], bow[k]);
    const lift = rig.stride?.groupInfo.length ? rig.stride.groupInfo[0].lift : 0;
    return [x - rig.neckAnchor[0], z + lift - rig.groundZ];
  }

  /** Forget everything; what was held is left where it is. */
  reset() {
    for (const g of this.graspers) g.reset();
    this.held = this.aim = null;
    this.beats = [];
    this.goals.clear();
    this.events = [];
    this.then = [];
    this.stoop = this.twist = this.jaw = this.leaned = this.wantLean = 0;
    this.station = [0, 0, 0];
  }

  /** Whether the body swims. */
  get wet() {
    return this.rig.afloat > 0.5;
  }

  /** What a thing weighs where the body is. @param {Thing} thing */
  heft(thing) {
    return thing.weight * lerp(1, thing.alive ? 1 : FLOATS, this.rig.afloat);
  }

  /** The lowest anything held may be: the ground, or in open water nothing. */
  get floor() {
    return this.rig.medium === "water" ? -Infinity : this.rig.groundZ;
  }

  /** Whether it is in the middle of something (carrying is not). */
  get busy() {
    return this.beats.length > 0;
  }

  /** Whether it has anything but its mouth to take things with, that it need not stand on. */
  get armed() {
    return this.graspers.some((g) => g.kind !== "mouth" && !g.foot);
  }

  /** How far the trunk is thrown back to have the feet it holds with off the ground, radians. */
  get rears() {
    return this.reared * (this.rig.feet.length - this.raises.length > 2 ? 0.3 : 0.75);
  }

  /** Whether the feet should stay where they are. */
  get plants() {
    return this.stoop > 0.03 && (this.busy || !this.held);
  }

  // ---- What takes hold --------------------------------------------------------------------------------------------------

  /**
   * How this body would take a thing: with what, and whether it can lift it or must drag it.
   * @param {Thing} thing
   * @returns {{ by: Grasper[], how: How }}
   */
  plan(thing) {
    const best = this.choose(thing);
    const mouth = this.graspers.find((g) => g.kind === "mouth");
    if (!best.by.length || best.by[0].kind === "mouth" || !mouth) return best;
    // Arms too short for the ground, however it stoops, leave it to the mouth, if that gets nearer.
    /** @type {{ by: Grasper[], how: How }} */
    const byMouth = { by: [mouth], how: this.heavy(thing, mouth.strength) };
    const short = this.spot(thing, best.by)[2];
    return short > 0.1 * this.rig.anatomy.scale && this.spot(thing, byMouth.by)[2] < short ? byMouth : best;
  }

  /** What is done with a thing by holders of some strength. @param {Thing} thing @param {number} strength @returns {How} */
  heavy(thing, strength) {
    return this.heft(thing) <= strength ? "lift" : thing.alive ? "cling" : "drag";
  }

  /** The graspers for a thing, by what it weighs and how thick it is. @param {Thing} thing @returns {{ by: Grasper[], how: How }} */
  choose(thing) {
    const { rig } = this;
    const arms = this.graspers.filter((g) => g.kind !== "mouth" && !g.foot);
    const feet = this.graspers.filter((g) => g.foot);
    const mouth = this.graspers.find((g) => g.kind === "mouth");
    // A swimmer stands on none of its feet.
    const spare = this.wet ? feet.length : Math.max(0, rig.feet.length - FEET_KEPT);
    const [, aside] = this.seen(thing.p);
    // The foremost, and of a pair the one on its side.
    const worth = (/** @type {Grasper} */ g) => g.root[0] + (g.side * aside >= 0 ? 0.03 * rig.L : 0);
    const near = (/** @type {Grasper[]} */ list) => [...list].sort((a, b) => worth(b) - worth(a));
    let hands = arms.length ? near(arms) : near(feet).slice(0, spare);
    // Of several pairs, the foremost that gets down to it.
    if (hands.length > 2) {
      const short = new Map(hands.map((h) => [h, Math.round(this.spot(thing, [h])[2] / (0.03 * rig.L))]));
      hands = [...hands].sort((a, b) => /** @type {number} */ (short.get(a)) - /** @type {number} */ (short.get(b)));
    }
    if (!hands.length) return { by: mouth ? [mouth] : [], how: mouth ? this.heavy(thing, mouth.strength) : "lift" };
    const first = hands[0];
    const two = thing.r > first.width * 1.25 || this.heft(thing) > first.strength;
    if (!two) return { by: [first], how: "lift" };
    // Both of a pair, and then the next pair, until it can be lifted.
    /** @type {Grasper[]} */
    const by = [];
    let strength = 0;
    for (const h of hands) {
      if (by.includes(h)) continue;
      const twin = hands.find((o) => o !== h && !by.includes(o) && rig.anatomy.parts[o.part].slot === rig.anatomy.parts[h.part].slot);
      for (const g of twin ? [h, twin] : [h]) {
        by.push(g);
        strength += g.strength;
      }
      if (strength >= this.heft(thing) || (thing.alive && by.length > 1)) break;
    }
    const how = this.heavy(thing, strength);
    return { by: how === "drag" ? [first] : by, how };
  }

  /** A point as the body sees it: ahead of its neck and to its left, metres. @param {Vec3} p @returns {[number, number]} */
  seen(p) {
    const { rig } = this;
    const dx = p[0] - (rig.neckAnchor[0] + rig.x);
    const dy = p[1] - (rig.neckAnchor[1] + rig.y);
    return [Math.cos(rig.psi) * dx + Math.sin(rig.psi) * dy, -Math.sin(rig.psi) * dx + Math.cos(rig.psi) * dy];
  }

  /**
   * Where a thing should lie before the body for it to be taken with the least stooping: ahead of the neck and to the left,
   * metres; and how far off it would still be with the trunk right down, 0 if it can be reached. A swimmer goes up or down
   * to it as well: `toward` says how far.
   * @param {Thing} thing
   * @param {Grasper[]} [by]
   * @returns {[ahead: number, left: number, short: number]}
   */
  spot(thing, by = this.plan(thing).by) {
    if (!by.length) return [0.3 * this.rig.L, 0, Infinity];
    const g = by[0];
    if (this.wet) return this.afloatSpot(thing, by);
    if (g.kind === "coil") {
      // It winds right round the thing if it can, and no further than it must where that would leave it short.
      /** @type {[number, number, number]} */
      let best = [0, 0, Infinity];
      // Over the back of a live one is enough, and leaves more of it to reach with.
      for (const winding of thing.alive ? WINDINGS.slice(-1) : WINDINGS) {
        for (const b of by) {
          b.winding = winding;
          b.fit(this.roundOf(thing, by));
        }
        best = this.within(g, thing, by.length > 1);
        if (best[2] <= 0) break;
      }
      return best;
    }
    if (g.kind === "mouth") {
      // The neck bends down from the trunk and the head nods on it: the least stoop at which the mouth comes to the thing.
      const J = this.rig.anatomy.spine.joints;
      const [nx, nz] = [J[1][0] - g.root[0], J[1][2] - g.root[2]];
      const [hx, hz] = [g.tip[0] - J[1][0], g.tip[2] - J[1][2]];
      let best = /** @type {[number, number, number]} */ ([0, 0, Infinity]);
      for (let e = 0; e <= 1.001 && best[2] > 0; e += 0.1) {
        const [x, z] = this.rootAt(g, e);
        const lean = this.stooped(e).bow[1];
        for (let t = 0; t <= 1.001; t += 0.05) {
          const a = lean + t * this.nods;
          const b = lean + t * (0.5 * this.nods + 0.85);
          const over = z + nz * Math.cos(a) - nx * Math.sin(a) + hz * Math.cos(b) - hx * Math.sin(b) - this.height(thing);
          if (Math.max(0, over) < best[2]) best = [x + nx * Math.cos(a) + nz * Math.sin(a) + hx * Math.cos(b) + hz * Math.sin(b), 0, Math.max(0, over)];
          if (over <= 0) break;
        }
      }
      return best;
    }
    return this.within(g, thing, by.length > 1);
  }

  /** Where a swimmer wants a thing: before its shoulders, or its lips, as they are now. @param {Thing} thing @param {Grasper[]} by @returns {[number, number, number]} */
  afloatSpot(thing, by) {
    for (const g of by) {
      if (g.kind === "coil") {
        g.winding = WINDINGS[thing.alive ? WINDINGS.length - 1 : 0];
        g.fit(this.roundOf(thing, by));
      }
    }
    const at = this.stationAt(thing, by);
    const [ahead, left] = this.seen(at);
    return [ahead, left, 0];
  }

  /** Where on a thing it is to be taken: a live one by whatever part of it is nearest. @param {Thing} thing @returns {Vec3} */
  handle(thing) {
    if (!thing.alive) return thing.p;
    const x = qrot(thing.q, [1, 0, 0]);
    if (this.held?.thing !== thing || this.held.how === "cling") {
      const from = sub([this.rig.neckAnchor[0] + this.rig.x, this.rig.neckAnchor[1] + this.rig.y, thing.p[2]], thing.p);
      thing.at = clamp(dot(from, x) / Math.max(thing.half, 1e-6), -0.75, 0.75);
    }
    return addScaled(thing.p, x, (thing.at ?? 0) * thing.half);
  }

  /** How far a thing is from where this body would take it: ahead, to the left and up, metres. The body goes that way. @param {Thing} thing @returns {Vec3} */
  toward(thing) {
    const busy = this.aim?.thing === thing ? this.aim : this.held?.thing === thing ? this.held : null;
    const by = (busy ?? this.plan(thing)).by;
    const p = this.handle(thing);
    const [ahead, left] = this.seen(p);
    const [f, l] = this.spot(thing, by);
    return [ahead - f, left - l, this.wet && by.length ? p[2] - this.stationAt(thing, by)[2] : 0];
  }

  /** That place in the world. @param {Thing} thing @param {Grasper[]} by @returns {Vec3} */
  stationAt(thing, by) {
    const g = by[0];
    const fleshy = this.flesh(thing, g);
    if (g.kind === "mouth") {
      // Before the lips as the neck carries them at rest, not as it stretches after the thing: the body comes, not the neck alone.
      const { rig } = this;
      const b = rig.spineBones[Math.min(rig.neckChain.length, rig.spineBones.length - 1)];
      const lips = add(rig.P[b], qrot(qmul(rig.Q[b], qconj(rig.restQ[b])), sub(g.tip, g.root)));
      return addScaled(lips, this.ahead(), 0.55 * this.roundOf(thing, by) + 0.012 * rig.anatomy.scale + fleshy);
    }
    const mid = /** @type {Vec3} */ ([0, 1, 2].map((i) => by.reduce((s, b) => s + this.shoulder(b)[i], 0) / by.length));
    // A live one before its face, as far as the arms let it.
    const out = thing.alive ? clamp(this.face + thing.r - this.seen(mid)[0], STATION.ahead * g.reach + fleshy, (g.kind === "coil" ? 0.8 : 0.92) * g.reach + fleshy) : STATION.ahead * g.reach;
    return addScaled(addScaled(mid, this.ahead(), out), UP, -STATION.down * g.reach);
  }

  /** How far within a live thing its middle is from where a hand or a mouth has it by the skin. @param {Thing} thing @param {Grasper} g */
  flesh(thing, g) {
    return thing.alive && g.kind !== "coil" ? 0.6 * thing.r : 0;
  }

  /** How high over the ground a thing is to be taken: a live one stands. @param {Thing} thing */
  height(thing) {
    return thing.alive ? Math.max(thing.r, thing.p[2] - this.rig.groundZ) : thing.r;
  }

  /** `spot` for an arm. @param {Grasper} g @param {Thing} thing @param {boolean} both whether its twin takes it too @returns {[number, number, number]} */
  within(g, thing, both) {
    const reach = EASY * g.reach;
    const left = both ? 0 : g.root[1] * 0.9;
    let [ahead, short] = [0, Infinity];
    for (let e = 0; e <= 1.001; e += 0.1) {
      const [x, z] = this.rootAt(g, e);
      const down = Math.abs(z - this.height(thing));
      const room = Math.sqrt(Math.max(0, reach * reach - down * down));
      ahead = x + Math.max(0.12 * reach, 0.8 * room);
      short = Math.max(0, Math.hypot(ahead - x, down) - reach);
      if (room > 0.34 * reach) break;
    }
    if (thing.alive) {
      // A live one stands before the body and its face, not in it, as far as the arms let it.
      const [x, z] = this.rootAt(g, 0);
      const down = Math.abs(z - this.height(thing));
      const room = Math.sqrt(Math.max(0, ((g.kind === "coil" ? 0.8 : 0.97) * g.reach) ** 2 - Math.min(down, 0.8 * g.reach) ** 2));
      const from = this.flesh(thing, g);
      ahead = Math.max(ahead + from, Math.min(this.face + thing.r, x + room + from), thing.r + 0.05 * this.rig.L);
    }
    return [ahead, left, short];
  }

  // ---- Verbs --------------------------------------------------------------------------------------------------------------

  /**
   * Take a thing up where it lies: reach for it, close on it, lift it and carry it (or drag it, if it is too heavy).
   * @param {Thing} thing
   * @returns {boolean} whether this body has anything to take it with
   */
  take(thing) {
    if (this.held) this.letGo();
    this.wayAlong = 0;
    const { by, how } = this.plan(thing);
    if (!by.length) return false;
    this.spot(thing, by);
    this.aim = { thing, by, how };
    this.rouse(by);
    const mouth = by[0].kind === "mouth";
    const axis = () => (thing.alive ? this.across(thing) : this.lying(thing, by.length));
    // From above, and a little towards where it stands.
    const face = () => norm(addScaled(/** @type {Vec3} */ ([0, 0, -1]), this.ahead(), 0.35));
    // A mouth in water comes at it straight.
    const above = () => (mouth && this.wet ? addScaled(thing.p, this.ahead(), -0.06 * this.rig.L) : addScaled(thing.p, UP, thing.r + 0.1 * by[0].reach));
    this.play([
      { name: "reach", time: 0.42, to: { world: above }, axis, face, shut: 0, stoop: true, arc: 0.18, jaw: mouth ? (u) => 0.9 * smooth(u) : undefined },
      { name: "down", time: 0.22, to: { world: () => thing.p }, axis, face, shut: 0, stoop: true, waits: true, jaw: mouth ? () => 0.9 : undefined },
      { name: "close", time: 0.2, to: { world: () => thing.p }, axis, face, shut: this.closed(by[0], thing), stoop: true, jaw: mouth ? (u) => lerp(0.9, this.closed(by[0], thing), u) : undefined, end: () => this.grab() },
      { name: "lift", time: how === "cling" ? 0.1 : 0.55, ...this.carriage(thing, by, how), shut: this.closed(by[0], thing), jaw: mouth ? () => 1 - this.closed(by[0], thing) : undefined, end: () => this.events.push("lifted") },
    ]);
    return true;
  }

  /**
   * Bring what is held to the mouth and eat it, a bite at a time.
   * @param {{ bites?: number }} [o]
   */
  eat({ bites = 3 } = {}) {
    const h = this.held;
    if (!h) return false;
    const by = h.by;
    this.lipAt = null;
    const self = by[0].kind === "mouth";
    const shut = this.closed(by[0], h.thing);
    /** @type {Place} */
    const to = self ? CARRY.mouth : { world: () => this.lips(0.75 * h.thing.r) };
    /** @type {Beat[]} */
    const beats = [{ name: "raise", time: self ? 0.15 : 0.45, to, shut, arc: 0.1, jaw: (u) => (self ? 1 - shut : 0.7 * smooth(u)) }];
    for (let k = 0; k < bites; k++) {
      beats.push({ name: "bite", time: 0.36, to, shut, jaw: (u) => 0.75 * (0.5 + 0.5 * Math.cos(2 * Math.PI * u)) ** 1.5, end: () => this.events.push(k + 1 < bites ? "bit" : "ate") });
    }
    beats.push({ name: "done", time: 0.05, to, shut: 0, end: () => this.release() });
    this.play(beats);
    return true;
  }

  /** Drive what is held at a point, and draw it back. @param {Vec3} point */
  thrust(point) {
    const h = this.held;
    if (!h) return false;
    const shut = this.closed(h.by[0], h.thing);
    const way = () => this.way(h.by[0], point);
    const far = { world: () => addScaled(this.shoulder(h.by[0]), way(), 0.93 * h.by[0].reach) };
    const mouth = h.by[0].kind === "mouth";
    this.play([
      { name: "draw", time: 0.34, to: mouth ? { ahead: 0.72, out: 0, up: 0.05 } : { ahead: -0.22, out: 0.5, up: -0.12 }, axis: way, shut, twist: -0.5, arc: 0.1 },
      { name: "strike", time: 0.18, to: far, axis: way, shut, twist: 0.45, quick: 1, end: () => this.events.push("struck") },
      { name: "hold", time: 0.12, to: far, axis: way, shut, twist: 0.4 },
      { name: "back", time: 0.45, ...this.carriage(h.thing, h.by, h.how), shut },
    ]);
    return true;
  }

  /**
   * Use a weapon that is not thrust: `level` a gun or a crossbow at the shoulder and take its kick, `draw` a bow, `hurl` as if
   * throwing, with the next one at once in the hand, `swing` down from overhead.
   * @param {Vec3} point @param {"level" | "draw" | "hurl" | "swing"} how
   */
  wieldAt(point, how) {
    const h = this.held;
    if (!h) return false;
    const g = h.by[0];
    if (g.kind === "mouth") return this.thrust(point);
    const shut = this.closed(g, h.thing);
    const way = () => this.way(g, point);
    const high = () => norm(addScaled(this.way(g, point), UP, 1.6));
    const low = () => norm(addScaled(this.way(g, point), UP, -0.5));
    const struck = () => this.events.push("struck");
    const back = { name: "back", time: 0.5, ...this.carriage(h.thing, h.by, h.how), shut };
    if (how === "level") {
      this.play([
        { name: "level", time: 0.3, to: { ahead: 0.52, out: 0.1, up: 0.1 }, axis: way, shut },
        { name: "aim", time: 0.2, to: { ahead: 0.52, out: 0.1, up: 0.1 }, axis: way, shut, end: struck },
        { name: "kick", time: 0.07, to: { ahead: 0.32, out: 0.12, up: 0.16 }, axis: way, shut, twist: -0.12, quick: 1 },
        { name: "settle", time: 0.24, to: { ahead: 0.52, out: 0.1, up: 0.1 }, axis: way, shut },
        back,
      ]);
    } else if (how === "draw") {
      this.play([
        { name: "raise", time: 0.26, to: { ahead: 0.82, out: 0.05, up: 0.12 }, axis: way, shut, twist: -0.3 },
        { name: "pull", time: 0.32, to: { ahead: 0.86, out: 0.05, up: 0.14 }, axis: way, shut, twist: -0.5, end: struck },
        { name: "loosed", time: 0.12, to: { ahead: 0.9, out: 0.05, up: 0.06 }, axis: way, shut, twist: -0.35, quick: 1 },
        back,
      ]);
    } else if (how === "hurl") {
      this.play([
        { name: "draw", time: 0.36, to: { ahead: -0.3, out: 0.42, up: 0.42 }, axis: way, shut, twist: -0.75, arc: 0.12 },
        { name: "fling", time: 0.2, to: { ahead: 0.8, out: 0.05, up: 0.4 }, axis: way, shut, twist: 0.55, quick: 1, end: struck },
        { name: "follow", time: 0.2, to: { ahead: 0.55, out: -0.15, up: -0.25 }, axis: low, shut, twist: 0.35 },
        back,
      ]);
    } else {
      this.play([
        { name: "raise", time: 0.32, to: { ahead: 0.05, out: 0.4, up: 0.62 }, axis: high, shut, twist: -0.5, arc: 0.1 },
        { name: "fall", time: 0.15, to: { ahead: 0.85, out: 0, up: -0.05 }, axis: low, shut, twist: 0.5, quick: 1, end: struck },
        { name: "bite", time: 0.1, to: { ahead: 0.8, out: -0.05, up: -0.2 }, axis: low, shut, twist: 0.45 },
        back,
      ]);
    }
    return true;
  }

  /** Throw what is held at a point. @param {Vec3} point */
  throwAt(point) {
    const h = this.held;
    if (!h) return false;
    const g = h.by[0];
    const mouth = g.kind === "mouth";
    const shut = this.closed(g, h.thing);
    const way = () => norm(addScaled(this.way(g, point), UP, 0.14));
    this.play([
      { name: "draw", time: 0.46, to: mouth ? { ahead: 0.7, out: 0.35, up: -0.1 } : { ahead: -0.3, out: 0.42, up: 0.42 }, axis: way, shut, twist: -0.75, arc: 0.12 },
      { name: "fling", time: 0.25, to: mouth ? { ahead: 0.9, out: -0.1, up: 0.3 } : { ahead: 0.72, out: 0.12, up: 0.5 }, axis: way, shut, twist: 0.55, quick: 1, end: () => this.loose(point) },
      { name: "follow", time: 0.3, to: mouth ? CARRY.mouth : { ahead: 0.5, out: -0.25, up: -0.45 }, shut: 0.2, twist: 0.35 },
    ]);
    return true;
  }

  /** Hold out what is held to another, at its mouth say, and let it be taken. @param {Vec3} point */
  offer(point) {
    const h = this.held;
    if (!h) return false;
    const shut = this.closed(h.by[0], h.thing);
    const to = { world: () => point };
    this.play([
      { name: "offer", time: 0.6, to, shut, stoop: true, arc: 0.08 },
      { name: "wait", time: 0.7, to, shut, stoop: true, end: () => this.release("gave") },
    ]);
    return true;
  }

  /** Set what is held down, before the body or at a place on the ground. @param {Vec3} [at] */
  putDown(at) {
    const h = this.held;
    if (!h) return false;
    const { thing } = h;
    if (h.how !== "lift") return this.letGo();
    if (this.wet) {
      // Left before it to float.
      const open = this.closed(h.by[0], thing);
      const out = h.by[0].kind === "mouth" ? CARRY.mouth : { ahead: 0.8, out: 0, up: -0.1 };
      this.play([
        { name: "lower", time: 0.4, to: out, shut: open },
        { name: "open", time: 0.18, to: out, shut: 0, jaw: (u) => lerp(1 - open, 0.8, u), end: () => this.release("put") },
      ]);
      return true;
    }
    const [f, l] = this.spot(thing);
    const spot = at ?? this.before(f, l, 0);
    const z = this.rig.groundZ + thing.r;
    const face = () => norm(addScaled(/** @type {Vec3} */ ([0, 0, -1]), this.ahead(), 0.35));
    const axis = () => {
      const a = this.lying(thing, h.by.length);
      return a && norm([a[0], a[1], 0.02 * a[2]]);
    };
    const shut = this.closed(h.by[0], thing);
    const down = { world: () => /** @type {Vec3} */ ([spot[0], spot[1], z]) };
    this.play([
      { name: "lower", time: 0.6, to: down, axis, face, shut, stoop: true, jaw: () => 1 - shut },
      { name: "open", time: 0.16, to: down, axis, face, shut: 0, stoop: true, jaw: (u) => lerp(1 - shut, 0.8, u), end: () => this.release("put") },
      { name: "clear", time: 0.25, to: { world: () => addScaled(/** @type {Vec3} */ ([spot[0], spot[1], z]), UP, thing.r + 0.12 * h.by[0].reach) }, face, shut: 0, stoop: true },
    ]);
    return true;
  }

  /** Let go at once, wherever it is. */
  letGo() {
    this.beats = [];
    if (this.held) this.release("dropped");
    this.aim = null;
    this.goals.clear();
    return true;
  }

  // ---- The parts of a verb --------------------------------------------------------------------------------------------------

  /** Begin some beats. @param {Beat[]} beats */
  play(beats) {
    this.beats = beats;
    this.begin();
  }

  /** The next beat starts from where the goals are now. */
  begin() {
    this.clock = 0;
    this.waited = 0;
    for (const [g, s] of this.goals) {
      s.from = s.at;
      s.axis0 = s.axis;
      s.face0 = s.face;
      s.shut0 = g.shut;
    }
  }

  /** Graspers set to work, each from where it is. @param {Grasper[]} by */
  rouse(by) {
    const pose = this.rig;
    for (const g of [...this.goals.keys()]) if (!by.includes(g)) this.goals.delete(g);
    for (const g of by) {
      if (this.goals.has(g)) continue;
      const grip = g.grip(pose, 0);
      const at = this.inward(sub(grip.p, g.shoulder(pose)));
      this.goals.set(g, { at, axis: this.inward(qrot(grip.q, [1, 0, 0])), face: this.inward(qrot(grip.q, [0, 0, -1])), from: at, axis0: null, face0: null, shut0: g.shut });
    }
  }

  /** Taken: if every grasper got to it, it is held from now on. */
  grab() {
    const a = this.aim;
    if (!a) return;
    const { thing, by, how } = a;
    this.aim = null;
    const off = Math.max(...by.map((g) => Math.hypot(...sub(g.grip(this.rig, this.roundOf(thing, by)).p, this.part(thing, by, g)))));
    this.missed = off;
    if (!thing.sure && off > 0.6 * thing.r + SNATCH * this.rig.anatomy.scale) {
      this.events.push("missed");
      this.beats = [];
      this.goals.clear();
      return;
    }
    // Which way each holds it, to carry over to how it is carried without a jump.
    this.held = { thing, by, how, t: 0, from: by.map((g) => this.relative(g, thing, by)) };
    this.events.push("took");
  }

  /** How far the furthest grasper is from its goal, metres. */
  off() {
    let off = 0;
    for (const [g, s] of this.goals) {
      const a = this.aim;
      const at = g.grip(this.rig, a ? this.roundOf(a.thing, a.by) : 0).p;
      off = Math.max(off, Math.hypot(...sub(at, add(this.shoulder(g), this.outward(s.at)))));
    }
    return off;
  }

  /** @param {Grasper} g @param {Thing} thing @param {Grasper[]} by */
  relative(g, thing, by) {
    const grip = g.grip(this.rig, this.roundOf(thing, by));
    return { p: qrot(qconj(grip.q), sub(thing.p, grip.p)), q: qmul(qconj(grip.q), thing.q) };
  }

  /** Put out of the hands. @param {HoldEvent} [why] */
  release(why) {
    if (!this.held) return;
    this.held = null;
    if (why) this.events.push(why);
  }

  /** Thrown: sent so that it comes down at the point. @param {Vec3} point */
  loose(point) {
    const h = this.held;
    if (!h) return;
    const d = sub(point, h.thing.p);
    const far = Math.hypot(d[0], d[1]);
    // As fast as an arm that long flings, and no slower than carries it there.
    if (this.wet) {
      // Water stops it soon: as hard as gets it there and a little beyond, or as hard as it can.
      const all = Math.hypot(d[0], d[1], d[2]) || 1e-9;
      const hard = Math.min(1.35 * WATER_DRAG * all, 9 * Math.sqrt(GRAVITY * h.by[0].reach));
      h.thing.v = [(d[0] / all) * hard, (d[1] / all) * hard, (d[2] / all) * hard];
      this.release("threw");
      return;
    }
    const speed = Math.max(3.2 * Math.sqrt(GRAVITY * h.by[0].reach), 0.9 * Math.sqrt(GRAVITY * far));
    const t = Math.max(0.12, far / speed);
    h.thing.v = [d[0] / t, d[1] / t, d[2] / t + 0.5 * GRAVITY * t];
    this.release("threw");
  }

  /** Whether a thing is a shaft, which has a point (its own +x) to be kept ahead. @param {Thing} thing */
  pointed(thing) {
    return thing.half > 3 * thing.r;
  }

  /**
   * Which way along a hand's own cross line a shaft's point lies: so that carried point ahead it is the least turn of the
   * wrist, mirrored from one hand to the other. A shaft picked up the other way is turned over in the hand.
   * @param {Grasper} g
   */
  pointWay(g) {
    return g.kind === "hand" ? -(g.side || -1) : 1;
  }

  /** How a thing is carried. @param {Thing} thing @param {Grasper[]} by @param {How} how @returns {Pick<Beat, "to" | "axis" | "face" | "stoop">} */
  carriage(thing, by, how) {
    const g = by[0];
    if (how === "cling") return { to: { world: () => thing.p }, axis: () => this.across(thing), face: g.kind === "hand" ? () => norm(sub(thing.p, this.shoulder(g))) : undefined, stoop: true };
    if (how === "drag") return { to: g.kind === "mouth" ? { ahead: 0.82, out: 0.4, up: -0.3 } : { ahead: 0.05, out: 0.45, up: -0.75 } };
    if (g.kind === "mouth") return { to: CARRY.mouth };
    if (by.length > 1) return { to: CARRY.both, axis: () => this.left(), face: () => norm(addScaled(/** @type {Vec3} */ ([0, 0, -1]), this.ahead(), 0.5)) };
    const shaft = this.pointed(thing);
    if (g.kind === "coil") return { to: CARRY.coil, axis: shaft ? () => norm(addScaled(this.ahead(), UP, 0.3)) : undefined };
    if (!shaft) return { to: CARRY.small };
    return { to: CARRY.shaft, axis: () => norm(addScaled(this.ahead(), UP, 0.35)), face: () => /** @type {Vec3} */ (this.left().map((v) => -v * (g.side || 1))) };
  }

  /** How far shut a grasper is round a thing. @param {Grasper} g @param {Thing} thing */
  closed(g, thing) {
    const by = this.held?.by.length ?? this.aim?.by.length ?? 1;
    const r = by > 1 || thing.alive ? 0.45 * thing.r : thing.r;
    if (g.kind === "coil") return 1;
    return clamp(1 - (0.75 * r) / g.width, g.kind === "mouth" ? 0.3 : 0.25, 0.95);
  }

  /** How thick what each one closes on is, when several hold it. @param {Thing} thing @param {Grasper[]} by */
  roundOf(thing, by) {
    // A tentacle goes round the whole of it.
    if (by[0].kind === "coil") return thing.r;
    return by.length > 1 || thing.alive ? 0.45 * thing.r : thing.r;
  }

  /** The way a thing's length lies, if it has one. @param {Thing} thing @param {number} hands @returns {Vec3 | null} */
  lying(thing, hands) {
    if (thing.half > 0.5 * thing.r) return qrot(thing.q, [1, 0, 0]);
    return hands > 1 ? this.left() : null;
  }

  /**
   * The way a live thing's length lies, from the body's right to its left, so that tentacles go over its back and not under
   * it. It does not change from one frame to the next as the thing swings round past lying straight ahead.
   * @param {Thing} thing @returns {Vec3}
   */
  across(thing) {
    const x = qrot(thing.q, [1, 0, 0]);
    const side = dot(x, this.left());
    if (!this.wayAlong || side * this.wayAlong < -0.35) this.wayAlong = side < 0 ? -1 : 1;
    return this.wayAlong < 0 ? [-x[0], -x[1], -x[2]] : x;
  }

  /** Where on a thing one of its graspers holds it. @param {Thing} thing @param {Grasper[]} by @param {Grasper} g @param {Vec3} [middle] @param {Vec3 | null} [axis] @returns {Vec3} */
  part(thing, by, g, middle = thing.p, axis = this.lying(thing, by.length)) {
    if (!axis) return middle;
    if (thing.alive && by.length > 1) middle = addScaled(middle, axis, (thing.at ?? 0) * thing.half);
    if (thing.alive && g.kind !== "coil") {
      // By its near side.
      const to = sub(this.shoulder(g), middle);
      const off = addScaled(to, axis, -dot(to, axis));
      if (Math.hypot(...off) > 1e-6) middle = addScaled(middle, norm(off), 0.6 * thing.r);
    }
    if (by.length === 1) return addScaled(middle, axis, (thing.at ?? 0) * thing.half);
    // Each to its own side, the pairs one inside the other.
    const a = thing.alive ? this.across(thing) : dot(axis, this.left()) < 0 ? /** @type {Vec3} */ ([-axis[0], -axis[1], -axis[2]]) : axis;
    const pair = Math.floor(by.indexOf(g) / 2);
    // No further apart on a long one than they are at the shoulders.
    const apart = Math.max(0.55 * thing.r, 0.55 * thing.half * (1 - 0.45 * pair));
    return addScaled(middle, a, (g.side || 1) * (thing.alive ? Math.min(apart, 0.45 * g.reach) : apart));
  }

  /** @returns {Vec3} */
  ahead() {
    return [Math.cos(this.rig.psi), Math.sin(this.rig.psi), 0];
  }
  /** @returns {Vec3} */
  left() {
    return [-Math.sin(this.rig.psi), Math.cos(this.rig.psi), 0];
  }
  /** A direction or offset in the world, in the heading's frame. @param {Vec3} v @returns {Vec3} */
  inward(v) {
    const c = Math.cos(this.rig.psi);
    const s = Math.sin(this.rig.psi);
    return [c * v[0] + s * v[1], -s * v[0] + c * v[1], v[2]];
  }
  /** And back. @param {Vec3} v @returns {Vec3} */
  outward(v) {
    const c = Math.cos(this.rig.psi);
    const s = Math.sin(this.rig.psi);
    return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
  }
  /** A place before the body. @param {number} ahead @param {number} left @param {number} up over the ground @returns {Vec3} */
  before(ahead, left, up) {
    const { rig } = this;
    const o = this.outward([ahead, left, 0]);
    return [rig.neckAnchor[0] + rig.x + o[0], rig.neckAnchor[1] + rig.y + o[1], rig.groundZ + up];
  }
  /** @param {Grasper} g */
  shoulder(g) {
    return g.shoulder(this.rig);
  }
  /** The way from a shoulder to a point. @param {Grasper} g @param {Vec3} point */
  way(g, point) {
    return norm(sub(point, this.shoulder(g)));
  }
  /**
   * Just before the lips. Followed a little behind: the head comes to meet what the hand brings, and each chasing the other
   * from frame to frame would tremble.
   * @param {number} off @returns {Vec3}
   */
  lips(off) {
    const { rig } = this;
    const h = rig.spineBones[0];
    const now = this.inward(sub(addScaled(add(rig.P[h], qrot(rig.Q[h], rig.mouthLocal)), qrot(rig.Q[h], rig.faceLocal), off), [rig.x, rig.y, 0]));
    if (this.lipAt && this.lipTime !== rig.time) this.lipAt = /** @type {Vec3} */ (this.lipAt.map((v, i) => lerp(v, now[i], 1 - Math.exp(-7 * this.tempo * rig.dt))));
    this.lipAt ??= now;
    this.lipTime = rig.time;
    return add(this.outward(this.lipAt), [rig.x, rig.y, 0]);
  }

  // ---- A frame ---------------------------------------------------------------------------------------------------------------

  /**
   * Before the body is posed: the clock, the goals, and how far the trunk goes along with them. Reads last frame's pose.
   * @param {number} dt
   * @param {number} pace how fast the body goes, a share of its top speed: a moving body stands up
   */
  think(dt, pace) {
    this.events.length = 0;
    const beat = this.beats[0];
    const by = this.held?.by ?? this.aim?.by ?? [...this.goals.keys()];
    const at = this.held?.thing ?? this.aim?.thing;
    if (at?.alive) this.handle(at);
    let far = 0;
    let clings = false;
    if (beat) {
      this.clock += dt * this.tempo;
      const t = clamp(this.clock / beat.time, 0, 1);
      far = this.goalsAt(beat, t, by);
      this.jaw = beat.jaw ? beat.jaw(t) : this.jaw * Math.exp(-10 * dt);
      const twist = (beat.twist ?? 0) * (this.bends ? 1 : 0) * (by[0]?.side || 1);
      this.twist += (twist - this.twist) * (1 - Math.exp(-(beat.quick ? 30 : 9) * dt));
      // What it cannot reach yet, it waits for while the body comes down to it.
      const short = beat.waits && this.aim && this.waited < 1.4 && this.off() > 0.03 * this.rig.anatomy.scale + 0.3 * this.aim.thing.r;
      if (t >= 1 && short) this.waited += dt * this.tempo;
      else if (t >= 1) this.due = beat;
    } else if (this.held) {
      clings = this.held.how === "cling";
      far = this.goalsAt({ name: "carry", time: 1, ...this.carriage(this.held.thing, by, this.held.how) }, 1, by);
      this.jaw = by[0].kind === "mouth" ? 1 - this.closed(by[0], this.held.thing) : this.jaw * Math.exp(-10 * dt);
      this.twist *= Math.exp(-6 * dt);
    } else {
      this.goals.clear();
      this.jaw *= Math.exp(-10 * dt);
      this.twist *= Math.exp(-6 * dt);
    }
    // The trunk follows the reach that is short, by as much as it is short, and rises again when nothing needs it.
    // For a mouth the neck goes first, and the trunk only makes up the rest.
    const mouth = by[0]?.kind === "mouth";
    const bows = (beat?.stoop || clings) && !this.wet;
    const wants = bows ? clamp((far - EASY) / (mouth ? 0.3 : 0.08), mouth ? -0.7 : -0.35, 1) : -1;
    // One that is pulled along keeps room to step in.
    const up = pace > 0.08 || (clings && this.stoop > PULLED_STOOP) ? -1 : wants;
    this.stoop = clamp(this.stoop + up * STOOP_RATE * this.tempo * dt * (up < 0 ? 0.8 : 1), 0, 1);
    // Its weight goes forward or back over its feet for the last of it.
    const most = this.leans;
    if (up < 0 && !bows) this.wantLean = 0;
    this.leaned = bows && !clings && pace <= 0.08 ? clamp(this.leaned + clamp(this.wantLean * 5, -0.5 * this.rig.L, 0.5 * this.rig.L) * this.tempo * dt, -most, most) : this.leaned * Math.exp(-5 * this.tempo * dt);
    this.keepStation(dt);
    if (this.raises.length) {
      const up = pace < 0.06 && !this.wet && this.gestures.some((h) => h.weight > 0.3) ? 1 : -1;
      this.reared = clamp(this.reared + up * 4 * this.tempo * dt, 0, 1);
    }
    for (const g of this.graspers) {
      const on = this.goals.has(g);
      const sign = on ? null : this.gestureOf(g);
      if (sign) {
        // A clip eases its hands in and out itself.
        g.weight = Math.max(sign.weight, g.weight - dt * this.tempo * 2.6);
        g.shut = lerp(g.shut, sign.shut ?? 0.3, 1 - Math.exp(-10 * dt));
        g.last = { at: this.gestureAt(g, sign.at, dt, sign.onto), axis: null, face: sign.onto && sign.onto.share > 0.2 ? [0.3, 0, -0.95] : null };
        continue;
      }
      if (!on) g.sign = null;
      g.weight = clamp(g.weight + (on ? 1 : -1) * dt * this.tempo * (on ? 5 : 2.6), 0, 1);
      if (!on) g.shut *= Math.exp(-6 * dt);
    }
  }

  /**
   * A swimmer goes to its place by what it takes or clings to, and stays there: nothing holds it, so it would drift past.
   * @param {number} dt
   */
  keepStation(dt) {
    const at = this.aim ?? (this.held?.how === "cling" ? this.held : null);
    /** @type {Vec3} */
    let want = [0, 0, 0];
    const clings = this.held?.how === "cling";
    if (at && (this.wet || clings)) {
      const off = this.toward(at.thing);
      const l = Math.hypot(...off) || 1e-9;
      // Only so far: it does not set off across the sea by itself.
      const most = (clings ? PULLED : STATION_SPEED) * this.rig.maxSpeed * clamp(2 - l / (0.8 * this.rig.L), 0, 1);
      const k = Math.min(STATION_RATE * this.tempo * l, most) / l;
      want = [off[0] * k, off[1] * k, off[2] * k];
    }
    const e = 1 - Math.exp(-6 * this.tempo * dt);
    this.station = /** @type {Vec3} */ (this.station.map((v, i) => lerp(v, want[i], e)));
  }

  /**
   * How a body that clings to something is pulled along this frame, stepping or swimming to keep up, or null.
   * @param {number} dt
   * @returns {{ dx: number, dy: number, turn: number } | null}
   */
  pulled(dt) {
    if (this.held?.how !== "cling") return null;
    const [ahead, left] = this.seen(this.handle(this.held.thing));
    const o = this.outward([this.station[0], this.station[1], 0]);
    // No faster than its feet step round.
    const most = Math.min(PULLED_TURN, this.wet ? Infinity : (this.rig.stride?.turnCap ?? Infinity));
    return { dx: o[0] * dt, dy: o[1] * dt, turn: clamp(1.5 * Math.atan2(left, Math.max(ahead, 0.1 * this.rig.L)), -most, most) * dt };
  }

  /**
   * Where every busy grasper's goal is now; how far the furthest is, as a share of its reach.
   * @param {Beat} beat @param {number} t @param {Grasper[]} by
   */
  goalsAt(beat, t, by) {
    const thing = this.held?.thing ?? this.aim?.thing ?? null;
    // A shaft in the hand is asked for by its point; anything else may lie either way about.
    const points = !!this.held && this.held.how === "lift" && by.length === 1 && this.pointed(this.held.thing);
    const e = beat.quick ? lerp(smooth(t), t * t, beat.quick) : smooth(t);
    const axis = beat.axis?.() ?? null;
    const face = beat.face?.() ?? null;
    const [axisIn, faceIn] = [axis && this.inward(axis), face && this.inward(face)];
    // Where the shoulders that hold it are, together.
    const roots = by.map((g) => this.shoulder(g));
    const mid = /** @type {Vec3} */ ([0, 1, 2].map((i) => roots.reduce((s, p) => s + p[i], 0) / Math.max(1, roots.length)));
    let far = 0;
    let lean = 0;
    by.forEach((g, i) => {
      const s = this.goals.get(g);
      if (!s) return;
      const side = g.side || 1;
      /** @type {Vec3} */
      let p;
      if ("world" in beat.to) p = beat.to.world();
      else {
        const base = by.length > 1 ? mid : roots[i];
        p = add(base, this.outward([beat.to.ahead * g.reach, by.length > 1 ? 0 : side * beat.to.out * g.reach, beat.to.up * g.reach]));
        // Clear of the ground, whatever hangs from it.
        p[2] = Math.max(p[2], this.floor + (thing?.r ?? 0) + 0.04 * this.rig.L);
      }
      if (thing?.tug && this.held) p = add(p, thing.tug);
      if (thing && this.held?.how !== "drag") p = this.part(thing, by, g, p, axis ?? this.lying(thing, by.length));
      const want = this.inward(sub(p, roots[i]));
      if (g.kind === "mouth") {
        // A mouth wants the trunk lower while it is over the thing, and higher once it would go into the ground.
        const off = this.inward(sub(g.grip(this.rig, 0).p, p));
        far = Math.max(far, t > 0.4 ? EASY + off[2] / this.rig.L : 0);
        lean = -off[0];
      } else {
        const d = Math.hypot(want[0], want[1], want[2]) / g.reach;
        if (d > far) lean = clamp(d - EASY, 0, 1) * want[0];
        far = Math.max(far, d);
      }
      const goal = this.inward(sub(within(roots[i], p, 0.985 * g.reach), roots[i]));
      const was = s.at;
      s.at = swing(s.from, goal, e, side, (beat.arc ?? 0) * g.reach);
      if (thing?.alive && this.held) {
        const step = sub(s.at, was);
        const most = FOLLOWS * g.reach * this.tempo * this.rig.dt;
        const l = Math.hypot(...step);
        if (l > most) s.at = addScaled(was, step, most / l);
      }
      const w = points ? this.pointWay(g) : 1;
      s.axis = turn(s.axis0, axisIn && (w < 0 ? [-axisIn[0], -axisIn[1], -axisIn[2]] : axisIn), e, !points && !thing?.alive);
      s.face = turn(s.face0, faceIn, e, false);
      g.shut = lerp(s.shut0, beat.shut ?? g.shut, e);
    });
    this.wantLean = beat.stoop && t > 0.4 ? lean : 0;
    return far;
  }

  /**
   * What is swung is kept out of the head and the trunk, and out of the ground: the hand goes further out to its side, and the
   * shaft leans away, by the least that clears them.
   * @param {Grasper} g @param {Thing} thing @param {Vec3} at from the shoulder, in the heading's frame: changed @param {Vec3} way the way its point lies: changed @param {number} dt
   */
  keepClear(g, thing, at, way, dt) {
    const { rig } = this;
    const root = this.shoulder(g);
    const side = g.side || 1;
    const b = rig.spineBones[0];
    const neck = rig.P[b];
    const nose = qrot(rig.Q[b], rig.mouthLocal);
    const long = dot(nose, nose) || 1e-9;
    const [, wide, tall] = rig.anatomy.head.radii;
    const round = Math.max(wide, tall) + CLEAR * rig.anatomy.scale;
    const moved = (/** @type {number} */ k, /** @type {number} */ low) => ({ to: /** @type {Vec3} */ ([at[0] + 0.05 * k * g.reach, at[1] + side * 0.16 * k * g.reach, at[2] - 0.25 * low * g.reach]), axis: norm(/** @type {Vec3} */ ([way[0], way[1] + side * 0.3 * k, way[2] * (1 - 0.12 * low)])) });
    const held = (thing.at ?? 0) * thing.half;
    const deep = (/** @type {number} */ k, /** @type {number} */ low) => {
      const { to, axis } = moved(k, low);
      const mid = add(root, this.outward(within([0, 0, 0], to, 0.985 * g.reach)));
      const along = this.outward(axis);
      let most = 0;
      for (let u = -1; u <= 1.001; u += 0.2) {
        const p = addScaled(mid, along, u * thing.half - held);
        const w = sub(p, neck);
        const e = clamp(dot(w, nose) / long, 0, 1);
        most = Math.max(most, round - Math.hypot(...addScaled(w, nose, -e)), Math.abs(u * thing.half - held) > 0.3 * thing.half ? rig.trunkDepth(rig, p) : 0);
      }
      return most;
    };
    // Out to its side, or if that will not do, lower as well.
    let [best, down, least] = [0, 0, Infinity];
    search: for (const low of [0, 1, 2, 3]) {
      for (let k = low ? 1 : 0; k <= 7; k++) {
        const d = deep(k, low);
        if (d < least - 1e-6) [least, best, down] = [d, k, low];
        if (d <= 0) break search;
      }
    }
    // Out of the way at once, and back at leisure.
    const ease = (/** @type {number} */ was, /** @type {number} */ to) => was + (to - was) * (1 - Math.exp(-(to > was ? 22 : 4) * dt));
    g.aside = ease(g.aside, best);
    g.lower = ease(g.lower, down);
    const { to, axis } = moved(g.aside, g.lower);
    const low = root[2] + to[2] - axis[2] * held - Math.abs(axis[2]) * thing.half - this.floor;
    if (low < 0) to[2] -= low;
    for (let i = 0; i < 3; i++) [at[i], way[i]] = [to[i], axis[i]];
  }

  /** What a clip asks of a grasper now, or null: arms, tentacles and claws it does not stand on. @param {Grasper} g */
  gestureOf(g) {
    if (g.kind === "mouth" || (g.foot && !(this.reared > 0 && this.raises.includes(g)))) return null;
    /** @type {{ at: Vec3, weight: number, shut: number | null, point: Vec3 | null, onto?: { p: Vec3, share: number } | null } | null} */
    let out = null;
    for (const h of this.gestures) {
      if (h.weight <= 0 || (h.side && h.side !== (g.side || 1))) continue;
      if (!out) out = { at: h.at, weight: h.weight, shut: h.shut, point: h.point, onto: h.onto };
      else out = { at: /** @type {Vec3} */ (out.at.map((v, i) => lerp(v, h.at[i], h.weight))), weight: Math.max(out.weight, h.weight), shut: h.shut ?? out.shut, point: h.point ?? out.point, onto: h.onto ?? out.onto };
    }
    if (out && g.foot) out.weight *= this.reared * this.reared * (3 - 2 * this.reared);
    return out;
  }

  /**
   * A clip's place for a hand on its way there, in the heading's frame from its shoulder, metres, no further than it reaches:
   * it goes from wherever the hand is, round the shoulder, and no faster than an arm is flung.
   * @param {Grasper} g @param {Vec3} at @param {number} dt
   * @param {{ p: Vec3, share: number } | null} [onto] a place in the world it goes to instead, and how much of the way @returns {Vec3}
   */
  gestureAt(g, at, dt, onto = null) {
    const l = Math.max(1, Math.hypot(at[0], at[1], at[2]) / 0.97);
    const root = this.shoulder(g);
    /** @type {Vec3} */
    let to = [(at[0] * g.reach) / l, ((g.side || 1) * at[1] * g.reach) / l, (at[2] * g.reach) / l];
    if (onto) {
      const there = this.inward(sub(within(root, onto.p, 0.985 * g.reach), root));
      to = /** @type {Vec3} */ (to.map((v, i) => lerp(v, there[i], onto.share)));
    }
    // Not into the ground.
    to[2] = Math.max(to[2], this.floor + (g.kind === "coil" && !onto ? 0.2 : 0.03) * this.rig.L - root[2]);
    const from = g.sign ?? this.inward(sub(g.grip(this.rig, 0).p, this.shoulder(g)));
    const far = Math.hypot(...sub(to, from));
    const most = FLINGS * g.reach * this.tempo * dt;
    g.sign = far <= most ? to : swing(from, to, most / far, g.side || 1, 0);
    return g.sign;
  }

  /** What the mouth is asked, for the neck pass: its goal and its weight, or null. @returns {{ target: Vec3, weight: number } | null} */
  mouthGoal() {
    const beat = this.beats[0];
    for (const [g, s] of this.goals) if (g.kind === "mouth") return { target: add(this.shoulder(g), this.outward(s.at)), weight: smooth(g.weight) };
    // Eating from the hand, the head comes to meet it.
    if (this.held && (beat?.name === "bite" || beat?.name === "raise")) return { target: this.held.thing.p, weight: 0.5 * (beat.name === "raise" ? smooth(clamp(this.clock / beat.time, 0, 1)) : 1) };
    return null;
  }

  /** What it watches while it works, or null. @returns {Vec3 | null} */
  watched() {
    return this.beats[0] && !["raise", "bite"].includes(this.beats[0].name) ? (this.aim?.thing.p ?? null) : null;
  }

  /**
   * Once the body is posed: the limbs brought to their goals, and what they hold carried along.
   * @param {number} dt
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   */
  after(dt, pose) {
    const thing = this.held?.thing ?? this.aim?.thing;
    const by = this.held?.by ?? this.aim?.by ?? [];
    this.laid = 0;
    for (const g of this.graspers) {
      if (g.weight <= 0 && this.rig.afloat === 0) g.rest(pose, this.rig.groundZ);
      if (g.weight <= 0 || g.kind === "mouth") continue;
      const s = this.goals.get(g);
      if (s) g.last = { at: s.at, axis: s.axis, face: s.face };
      const sign = s && this.held?.how === "lift" && !this.beats.length ? this.gestureOf(g) : null;
      if (s && sign && g.last) {
        // What it holds goes with the hand, pointing the way the arm does.
        const to = this.gestureAt(g, sign.at, dt);
        g.last.at = /** @type {Vec3} */ (s.at.map((v, i) => lerp(v, to[i], sign.weight)));
        const way = s.axis && norm(sign.point ? [sign.point[0], (g.side || 1) * sign.point[1], sign.point[2]] : addScaled(to, UP, 0.35 * g.reach));
        const k = this.pointed(/** @type {NonNullable<Hold["held"]>} */ (this.held).thing) ? this.pointWay(g) : 1;
        if (s.axis && way) this.keepClear(g, /** @type {NonNullable<Hold["held"]>} */ (this.held).thing, g.last.at, way, dt);
        if (way && this.pointed(/** @type {NonNullable<Hold["held"]>} */ (this.held).thing)) {
          const from = this.lay ?? this.inward(qrot(/** @type {NonNullable<Hold["held"]>} */ (this.held).thing.q, [1, 0, 0]));
          const a = Math.acos(clamp(dot(from, way), -1, 1));
          this.lay = turn(from, way, Math.min(1, (LAYS * this.tempo * dt) / Math.max(a, 1e-6)), false);
          this.laid = sign.weight;
        }
        if (s.axis && way) g.last.axis = turn(s.axis, k < 0 ? [-way[0], -way[1], -way[2]] : way, sign.weight, false);
      }
      const l = g.last;
      if (!l) continue;
      const root = g.shoulder(pose);
      const clings = g.kind === "coil" && !!thing && by.includes(g) && (this.held ?? this.aim)?.how === "cling";
      g.solve(pose, { out: clings ? this.shoulderOf(thing, root) : null, p: add(root, this.outward(l.at)), axis: l.axis && this.outward(l.axis), face: l.face && this.outward(l.face), round: thing && by.includes(g) ? this.roundOf(thing, by) : 0, free: !s }, dt);
    }
    if (this.held?.how === "cling") this.clingOn(pose);
    else if (this.held) this.carryAlong(dt, pose);
    // What a beat does as it ends happens on the pose it ends with.
    if (this.due && this.due === this.beats[0]) {
      const { end } = this.due;
      this.beats.shift();
      end?.();
      this.begin();
      if (!this.beats.length) {
        if (!this.held) this.goals.clear();
        this.then.shift()?.();
      }
    }
    this.due = null;
  }

  /** The way out of a live thing at the near side of its back, seen from a shoulder: where a tentacle goes over it. @param {Thing} thing @param {Vec3} root @returns {Vec3} */
  shoulderOf(thing, root) {
    const n = this.across(thing);
    const to = sub(root, this.handle(thing));
    const near = norm(addScaled(to, n, -dot(to, n)));
    const up = norm(addScaled(UP, n, -n[2]));
    return norm(addScaled(near, up, OVER));
  }

  /** What is clung to goes its own way: lost, once every grasper has been pulled off it. @param {{ P: Vec3[], Q: Quat[] }} pose */
  clingOn(pose) {
    const { thing, by } = /** @type {NonNullable<Hold["held"]>} */ (this.held);
    if (thing.sure) return;
    const off = Math.min(...by.map((g) => Math.hypot(...sub(g.grip(pose, this.roundOf(thing, by)).p, this.part(thing, by, g)))));
    if (off < SLIPS * this.rig.anatomy.scale) return;
    this.beats = [];
    this.goals.clear();
    this.release("slipped");
  }

  /** The held thing, where its holders have it. @param {number} dt @param {{ P: Vec3[], Q: Quat[] }} pose */
  carryAlong(dt, pose) {
    const h = /** @type {NonNullable<Hold["held"]>} */ (this.held);
    const { thing, by } = h;
    h.t += dt * this.tempo;
    const settle = smooth(clamp(h.t / 0.3, 0, 1));
    const grips = by.map((g) => g.grip(pose, this.roundOf(thing, by)));
    if (h.how === "drag") {
      // One end is in the grip; the rest trails over the ground behind it.
      const end = grips[0].p;
      let d = sub(end, thing.p);
      const flat = Math.hypot(d[0], d[1]) || 1e-6;
      const back = Math.max(thing.half, thing.r) * 0.9;
      if (this.floor === -Infinity || this.wet) {
        // Towed: straight after the grip, as near as the flank lets it.
        const l = Math.hypot(d[0], d[1], d[2]) || 1e-6;
        const to = addScaled(end, d, -back / l);
        const [, aside] = this.seen(to);
        const room = this.flank + thing.r;
        const side = by[0].side || 1;
        const push = Math.max(0, room - aside * side) * side * (1 - Math.exp(-3 * dt));
        thing.p = addScaled(/** @type {Vec3} */ (thing.p.map((v, i) => lerp(v, to[i], 0.25 + 0.75 * settle * settle))), this.left(), push);
        if (thing.half > 0) {
          const x = qrot(thing.q, [1, 0, 0]);
          const want = norm(sub(end, thing.p));
          thing.q = slerpQ(thing.q, qmul(qfromTo(x, dot(x, want) < 0 ? [-want[0], -want[1], -want[2]] : want), thing.q), settle * 0.35);
        }
        return;
      }
      const z = this.rig.groundZ + thing.r;
      const lift = clamp(end[2] - z, 0, 0.6 * back);
      const run = Math.sqrt(Math.max(1e-9, back * back - lift * lift));
      const to = /** @type {Vec3} */ ([end[0] - (d[0] / flat) * run, end[1] - (d[1] / flat) * run, z + 0.5 * lift]);
      // Beside the body, never under it: out past its flank and its feet.
      const [, aside] = this.seen(to);
      const room = this.flank + thing.r;
      const side = by[0].side || 1;
      if (aside * side < room) {
        const l = this.left();
        const push = (room - aside * side) * side * settle;
        to[0] += l[0] * push;
        to[1] += l[1] * push;
      }
      thing.p = /** @type {Vec3} */ (thing.p.map((v, i) => lerp(v, to[i], 0.25 + 0.75 * settle * settle)));
      d = sub(end, thing.p);
      const x = qrot(thing.q, [1, 0, 0]);
      const want = norm(d);
      const along = dot(x, want) < 0 ? /** @type {Vec3} */ ([-want[0], -want[1], -want[2]]) : want;
      if (thing.half > 0) thing.q = slerpQ(thing.q, qmul(qfromTo(x, along), thing.q), settle * 0.35);
      return;
    }
    if (by.length > 1) {
      const p = /** @type {Vec3} */ ([0, 1, 2].map((i) => grips.reduce((s, g) => s + g.p[i], 0) / grips.length));
      const across = sub(grips[0].p, grips[1].p);
      const x = qrot(thing.q, [1, 0, 0]);
      if (thing.alive) {
        // Taken by an end, it is shifted along till it hangs by its middle, and clear of the hands' own thickness.
        thing.at = (thing.at ?? 0) * Math.exp(-3 * this.tempo * dt);
        const on = addScaled(p, x, -thing.at * thing.half);
        for (let i = 0; i < 3; i++) p[i] = on[i];
      }
      thing.p = /** @type {Vec3} */ (thing.p.map((v, i) => lerp(v, p[i], Math.max(settle, 0.2))));
      if (thing.half > 0.5 * thing.r && Math.hypot(...across) > 1e-6) {
        const a = norm(across);
        thing.q = qmul(qfromTo(x, dot(x, a) < 0 ? [-a[0], -a[1], -a[2]] : a), thing.q);
      }
      return;
    }
    // In one hand it comes to lie as the hand holds it, from however it was when it was taken.
    const g = grips[0];
    const from = h.from[0];
    const round = thing.half <= 0.5 * thing.r;
    const x = qrot(from.q, [1, 0, 0]);
    const way = this.pointed(thing) ? this.pointWay(by[0]) : x[0] < 0 ? -1 : 1;
    const lies = round ? from.q : qmul(way * x[0] < -0.98 ? /** @type {Quat} */ ([0, 0, 1, 0]) : qfromTo(x, [way, 0, 0]), from.q);
    const at = /** @type {Vec3} */ ([-(thing.at ?? 0) * thing.half * (round ? 0 : way), 0, 0]);
    thing.q = qmul(g.q, slerpQ(from.q, lies, settle));
    thing.p = add(g.p, qrot(g.q, /** @type {Vec3} */ (from.p.map((v, i) => lerp(v, at[i], settle)))));
    if (this.lay && this.laid > 0) {
      // Swung, a shaft lies as the work wants it: what the wrist cannot turn, it turns in the grip.
      const now = qrot(thing.q, [1, 0, 0]);
      const to = this.outward(this.lay);
      thing.q = qmul(slerpQ([0, 0, 0, 1], qfromTo(now, to), this.laid), thing.q);
      const grip = (thing.at ?? 0) * thing.half * settle;
      const was = addScaled(thing.p, now, grip);
      thing.p = addScaled(was, qrot(thing.q, [1, 0, 0]), -grip);
    } else this.lay = null;
  }
}

/**
 * A goal on its way: turned about the shoulder and let in or out, never through it, bowing outwards and up.
 * @param {Vec3} from @param {Vec3} to @param {number} e @param {number} side @param {number} arc metres
 * @returns {Vec3}
 */
function swing(from, to, e, side, arc) {
  const a = Math.hypot(from[0], from[1], from[2]) || 1e-9;
  const b = Math.hypot(to[0], to[1], to[2]) || 1e-9;
  const bump = 4 * e * (1 - e);
  // Nearly opposite ways meet round the outside, ahead of the body.
  const against = Math.max(0, -dot(from, to) / (a * b));
  const d = [0, 1, 2].map((i) => lerp(from[i] / a, to[i] / b, e) + bump * against * [0.7, 0.5 * side, 0][i]);
  const l = Math.hypot(d[0], d[1], d[2]) || 1e-9;
  const r = lerp(a, b, e);
  return [(d[0] / l) * r + arc * 0.4 * bump, (d[1] / l) * r + arc * 0.5 * side * bump, (d[2] / l) * r + arc * 0.7 * bump];
}

/** A direction on its way to another; one that is let go stays as it is. @param {Vec3 | null} from @param {Vec3 | null} to @param {number} e @param {boolean} either whether its two ends are alike */
function turn(from, to, e, either) {
  if (!to) return null;
  if (!from) return to;
  const aim = either && dot(from, to) < 0 ? /** @type {Vec3} */ ([-to[0], -to[1], -to[2]]) : to;
  return qrot(slerpQ([0, 0, 0, 1], qfromTo(from, aim), e), from);
}

/**
 * A thrown thing on its way, until it comes down: it falls as the bodies do and, if it has a length, flies point first.
 * @param {Thing} thing
 * @param {number} dt
 * @param {number} groundZ
 * @param {boolean} [wet] through water: it is soon stopped, and hardly sinks
 * @returns {boolean} whether it is still flying
 */
export function fly(thing, dt, groundZ, wet = false) {
  if (!thing.v) return false;
  const { v } = thing;
  thing.p = addScaled(thing.p, v, dt);
  if (wet) {
    const slow = Math.exp(-WATER_DRAG * dt);
    for (let i = 0; i < 3; i++) v[i] *= slow;
    if (Math.hypot(v[0], v[1], v[2]) < 0.25 * Math.max(thing.half, 3 * thing.r)) thing.v = undefined;
    if (!thing.v) return false;
  } else v[2] -= GRAVITY * dt;
  if (thing.half > 0) {
    const x = qrot(thing.q, [1, 0, 0]);
    thing.q = slerpQ(thing.q, qmul(qfromTo(x, norm(v)), thing.q), 1 - Math.exp(-20 * dt));
  }
  const low = thing.p[2] - Math.abs(qrot(thing.q, [1, 0, 0])[2]) * thing.half;
  if (low > groundZ + 0.3 * thing.r || v[2] > 0) return true;
  thing.v = undefined;
  return false;
}

/** A thing's own turn from the way its length lies. @param {Vec3} along @returns {Quat} */
export function lyingAlong(along) {
  const x = norm(along);
  const y = Math.abs(x[2]) > 0.95 ? /** @type {Vec3} */ ([0, 1, 0]) : norm(cross(UP, x));
  return qfromBasis(x, y, cross(x, y));
}
