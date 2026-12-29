// @ts-check
// Gaze: where a creature looks, and when it blinks. Spore's creatures are never statues: their eyes dart about, settle
// on things, catch the player's eye, and blink; the head follows the eyes a beat later. This is that layer, in the
// order animals use (and the assessment of 2026-11-25 lays out): the eyes move first, in a quick saccade, and hold for
// a fraction of a second; the head follows on a second-order spring (so it lags, overshoots a little and settles); as
// the head catches up the eyes stay on their point, so they turn back in their sockets by themselves.
//
// What it looks at: something of interest when there is one (the pointer in the editor, a part being dragged, food),
// else a point it picks: ahead on the ground when moving, about it when standing, and now and then the viewer.
// Blinks come every few seconds, sometimes twice, and with big shifts of gaze.
//
// Render-side, free of three; deterministic from its seed (its own `Rng`), so the same creature always looks about
// the same way. Its outputs are points in the creature's space (the rig's world) and a lid closure.

import { Rng } from "../../core/rng.js";
import { SecondOrder3 } from "./second-order.js";

/** @typedef {import("./math.js").Vec3} Vec3 */

/** How fast a saccade closes on its point, per second (about a tenth of a second for the whole jump). */
const SACCADE_RATE = 38;
/** How fast the eyes follow a moving point of interest (smooth pursuit), per second. */
const PURSUIT_RATE = 14;
/** The head's spring: frequency (Hz), damping and initial response. Under-damped, so it overshoots a little and settles. */
const HEAD_F = 1.3;
const HEAD_ZETA = 0.62;
const HEAD_R = 0;
/** A blink: closing, shut and opening, seconds (closing is quicker than opening, as in animals). */
const BLINK_CLOSE = 0.07;
const BLINK_SHUT = 0.04;
const BLINK_OPEN = 0.13;
/** Seconds between blinks: the least, and how much more at most. */
const BLINK_GAP = 2;
const BLINK_SPREAD = 4;
/** A gaze shift wider than this (radians) may bring a blink with it, at `SHIFT_BLINK` odds. */
const SHIFT_WIDE = 0.55;
const SHIFT_BLINK = 0.45;

/**
 * @typedef {object} GazeContext what the creature is and sees this frame (all in the creature's space)
 * @property {Vec3} eye the middle of its eyes (or of its head, without eyes)
 * @property {Vec3} forward the way its head faces, unit
 * @property {Vec3 | null} [interest] something to look at now (the pointer, a dragged part, food), or null
 * @property {Vec3 | null} [viewer] where the viewer is (the camera), for a glance now and then, or null
 * @property {boolean} [moving] it is walking or swimming: it looks ahead
 */

export class Gaze {
  /**
   * @param {string} seed the creature's own stream (the same creature looks about the same way)
   * @param {number} length the body's length, m: how far off the points it picks lie
   */
  constructor(seed, length) {
    this.seed = seed;
    this.L = length;
    this.reset();
  }

  reset() {
    this.rng = new Rng(`gaze:${this.seed}`);
    this.time = 0;
    /** Where the eyes look now. @type {Vec3 | null} */
    this.point = null;
    /** Where they are going (the end of the current saccade). @type {Vec3 | null} */
    this.target = null;
    /** Where the head would face: the target, through the head's spring. @type {Vec3 | null} */
    this.head = null;
    /** @type {SecondOrder3 | null} */
    this.headSpring = null;
    /** Seconds until the next idle saccade. */
    this.hold = 0;
    /** How closed the lids are, 0 open .. 1 shut. */
    this.blink = 0;
    /** Seconds into a blink, or null. @type {number | null} */
    this.blinkClock = null;
    /** Seconds until the next blink. */
    this.nextBlink = BLINK_GAP * 0.5 + this.rng.next() * BLINK_SPREAD;
    /** A second blink queued right after this one. */
    this.twice = false;
    /** Whether the last frame had a point of interest (a new one is met with a saccade, not a slide). */
    this.wasInterest = false;
  }

  /**
   * Look and blink for a step.
   * @param {number} dt seconds
   * @param {GazeContext} ctx
   */
  update(dt, ctx) {
    this.time += dt;
    const { eye, forward } = ctx;
    if (!this.point || !this.target || !this.head || !this.headSpring) {
      const ahead = /** @type {Vec3} */ ([eye[0] + forward[0] * 2 * this.L, eye[1] + forward[1] * 2 * this.L, eye[2] + forward[2] * 2 * this.L]);
      this.point = [...ahead];
      this.target = [...ahead];
      this.head = [...ahead];
      this.headSpring = new SecondOrder3(HEAD_F, HEAD_ZETA, HEAD_R, ahead);
    }
    const interest = ctx.interest ?? null;
    if (interest) {
      // A new point of interest is met with a saccade; one that moves is followed smoothly.
      if (!this.wasInterest) this.shift(eye, interest);
      this.target = [interest[0], interest[1], interest[2]];
      this.hold = 0.4 + 0.6 * this.rng.next();
    } else {
      this.hold -= dt;
      if (this.hold <= 0) this.pick(ctx);
    }
    this.wasInterest = !!interest;
    // The eyes: a saccade closes on its point fast; pursuit follows a moving one.
    const rate = interest ? PURSUIT_RATE : SACCADE_RATE;
    const k = 1 - Math.exp(-rate * dt);
    for (let i = 0; i < 3; i++) this.point[i] += (this.target[i] - this.point[i]) * k;
    // The head: the same point, on its spring (lagging, overshooting a little, settling).
    this.head = [...this.headSpring.update(dt, this.target)];
    this.blinking(dt);
  }

  /**
   * Choose the next point to look at, and how long to hold it.
   * @param {GazeContext} ctx
   */
  pick(ctx) {
    const { eye, forward } = ctx;
    const r = this.rng;
    const moving = !!ctx.moving;
    /** @type {Vec3} */
    let next;
    if (ctx.viewer && !moving && r.next() < 0.22) {
      // A glance at the viewer, as Spore's creatures peer at the camera.
      next = [ctx.viewer[0], ctx.viewer[1], ctx.viewer[2]];
    } else {
      const yaw0 = Math.atan2(forward[1], forward[0]);
      const pitch0 = Math.asin(Math.max(-1, Math.min(1, forward[2])));
      // Walking, it looks where it goes (ahead and a little down, darting either side); standing, it looks about.
      const yaw = yaw0 + (moving ? (r.next() - 0.5) * 0.7 : (r.next() - 0.5) * 2.2);
      const pitch = moving ? -0.22 - 0.2 * r.next() : pitch0 + (r.next() - 0.6) * 0.7;
      const dist = this.L * (moving ? 2.5 + 2 * r.next() : 1.5 + 2.5 * r.next());
      next = [eye[0] + Math.cos(pitch) * Math.cos(yaw) * dist, eye[1] + Math.cos(pitch) * Math.sin(yaw) * dist, eye[2] + Math.sin(pitch) * dist];
    }
    this.shift(eye, next);
    this.target = next;
    this.hold = moving ? 0.45 + 0.9 * r.next() : 0.6 + 1.7 * r.next();
  }

  /**
   * A shift of gaze to a new point: a wide one may bring a blink.
   * @param {Vec3} eye
   * @param {Vec3} to
   */
  shift(eye, to) {
    const from = this.target;
    if (!from) return;
    const a = [from[0] - eye[0], from[1] - eye[1], from[2] - eye[2]];
    const b = [to[0] - eye[0], to[1] - eye[1], to[2] - eye[2]];
    const la = Math.hypot(a[0], a[1], a[2]);
    const lb = Math.hypot(b[0], b[1], b[2]);
    if (la < 1e-9 || lb < 1e-9) return;
    const angle = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb))));
    if (angle > SHIFT_WIDE && this.blinkClock === null && this.rng.next() < SHIFT_BLINK) this.startBlink();
  }

  startBlink() {
    this.blinkClock = 0;
    this.twice = this.rng.next() < 0.15;
  }

  /** @param {number} dt */
  blinking(dt) {
    if (this.blinkClock === null) {
      this.nextBlink -= dt;
      if (this.nextBlink <= 0) this.startBlink();
    }
    if (this.blinkClock === null) {
      this.blink = 0;
      return;
    }
    this.blinkClock += dt;
    const t = this.blinkClock;
    const ease = (/** @type {number} */ x) => x * x * (3 - 2 * x);
    if (t < BLINK_CLOSE) this.blink = ease(t / BLINK_CLOSE);
    else if (t < BLINK_CLOSE + BLINK_SHUT) this.blink = 1;
    else if (t < BLINK_CLOSE + BLINK_SHUT + BLINK_OPEN) this.blink = 1 - ease((t - BLINK_CLOSE - BLINK_SHUT) / BLINK_OPEN);
    else {
      this.blink = 0;
      this.blinkClock = this.twice ? -0.06 : null;
      this.twice = false;
      if (this.blinkClock === null) this.nextBlink = BLINK_GAP + this.rng.next() * BLINK_SPREAD;
    }
    if (this.blinkClock !== null && this.blinkClock < 0) this.blink = 0;
  }
}
