// @ts-check
// A creature as a thing another one takes hold of (docs/design/reach-and-hold.md, "Another creature"). Whoever draws them both
// steps it here instead of stepping its rig: while it is free its rig moves it and the thing to hold follows its trunk; once
// it is lifted that turns about, its trunk goes where the thing is held and its limbs kick; clung to, it drags its holder
// along; let go, it comes to its feet where it is. Render-side: no three. What a grip does to either is for the simulation.

import { addScaled, clamp, cross, lerp, norm, qconj, qfromBasis, qmul, qrot, sub } from "./math.js";
import { slerpQ } from "./gait.js";

/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */
/** @typedef {import("./rig.js").BodyRig} BodyRig */
/** @typedef {import("./hold.js").Hold} Hold */
/** @typedef {import("./hold.js").Thing} Thing */

/** Deep enough that a body off its feet kicks as a swimmer treading water does, body lengths. */
const DEEP = 20;
/** How long one let go takes to come to its feet, seconds. */
const LANDS = 0.45;
/** How hard one held pulls at its holder, a share of its own thickness; how often; and how much it slows with a holder on it. */
const TUG = 0.5;
const TUG_HZ = 1.7;
const BURDEN = 0.55;

export class Living {
  /**
   * @param {BodyRig} rig its own rig, in its own space
   * @param {{ weight: number, scale?: number }} o its weight as a share of its holder's; how many of the holder's metres one of its own is
   */
  constructor(rig, { weight, scale = 1 }) {
    this.rig = rig;
    this.scale = scale;
    const sp = rig.anatomy.spine;
    // Its trunk, from the shoulders to the hips: neither a long neck nor a tail is what it is held by.
    const n = rig.spineBones.length;
    this.from = Math.min(rig.neckChain.length, n - 2);
    this.to = Math.max(this.from + 1, Math.min(n - 1, rig.stride ? Math.max(...rig.stride.groupInfo.map((g) => g.k), this.from + 1) : Math.round(0.75 * n)));
    const [a, b] = [sp.joints[this.from], sp.joints[Math.min(this.to + 1, sp.joints.length - 1)]];
    const thick = sp.radii.slice(this.from, this.to + 1);
    /** @type {Thing} */
    this.thing = { p: [0, 0, 0], q: [0, 0, 0, 1], half: 0.5 * scale * Math.hypot(...sub(a, b)), r: (scale * thick.reduce((s, r) => s + r, 0)) / thick.length, weight, alive: true, at: 0 };
    /** How far its own space lies over its holder's, so that they stand on one ground. */
    this.base = 0;
    /** Its own space in its holder's: where that is, how it is turned. @type {{ p: Vec3, q: Quat }} */
    this.place = { p: [0, 0, 0], q: [0, 0, 0, 1] };
    /** Lifted, and since when it is down again. */
    this.up = false;
    this.landing = 0;
    /** Where it was let go. @type {{ p: Vec3, q: Quat }} */
    this.left = this.place;
    this.time = 0;
    this.follow();
  }

  /**
   * Set it down somewhere in its holder's space.
   * @param {number} x @param {number} y @param {number} psi its heading
   * @param {number} z the ground it stands on; or, for a swimmer, the height its trunk is at
   */
  put(x, y, psi, z) {
    const { rig, scale } = this;
    const swims = rig.medium === "water";
    rig.reset(x / scale, y / scale, psi);
    this.base = z - (swims ? 0 : scale * rig.groundZ);
    this.place = { p: [0, 0, this.base], q: [0, 0, 0, 1] };
    this.up = false;
    this.landing = 0;
    rig.update(1e-3, {});
    if (swims) {
      this.base -= scale * this.trunk().p[2];
      this.place.p[2] = this.base;
    }
    this.follow();
  }

  /** Its trunk in its own space: its middle, and a frame with x ahead and z out of its back. @returns {{ p: Vec3, q: Quat }} */
  trunk() {
    const { rig } = this;
    const [f, b] = [rig.spineBones[this.from], rig.spineBones[this.to]];
    const a = rig.P[f];
    const c = rig.P[b];
    const x = norm(sub(a, c));
    const up = qrot(qmul(rig.Q[b], qconj(rig.restQ[b])), [0, 0, 1]);
    const y = norm(cross(up, x));
    return { p: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], q: qfromBasis(x, y, cross(x, y)) };
  }

  /** A point of its own space in its holder's. @param {Vec3} p @returns {Vec3} */
  out(p) {
    return addScaled(this.place.p, qrot(this.place.q, p), this.scale);
  }

  /** The thing goes with its trunk. */
  follow() {
    const t = this.trunk();
    this.thing.p = this.out(t.p);
    this.thing.q = qmul(this.place.q, t.q);
  }

  /** Its trunk goes with the thing. */
  hang() {
    const t = this.trunk();
    const q = qmul(this.thing.q, qconj(t.q));
    this.place = { p: addScaled(this.thing.p, qrot(q, t.p), -this.scale), q };
  }

  /**
   * One frame, after its holder's.
   * @param {number} dt
   * @param {import("./rig.js").RigInput} input what it does while it is free to
   * @param {Hold} by whoever may hold it
   */
  step(dt, input, by) {
    this.time += dt;
    const { rig, thing } = this;
    const how = by.held?.thing === thing ? by.held.how : null;
    const kick = Math.sin(2 * Math.PI * TUG_HZ * this.time) * (0.6 + 0.4 * Math.sin(1.9 * this.time));
    if (how === "lift" || how === "drag") {
      this.up = true;
      const swims = rig.medium === "water";
      rig.update(dt, { throttle: 0.25 + 0.2 * kick, steer: 0.8 * Math.sin(5.3 * this.time), ...(swims ? {} : { depth: DEEP * rig.L }) });
      this.hang();
      // The stronger it is beside its holder, the more it shakes the arms.
      const pull = TUG * thing.r * clamp(by.heft(thing) * 2, 0.15, 1);
      thing.tug = [0.4 * pull * Math.sin(8.1 * this.time), pull * kick, 0.6 * pull * Math.sin(6.7 * this.time + 1)];
      return;
    }
    thing.tug = undefined;
    if (this.up) this.down();
    if (this.landing > 0) {
      this.landing = Math.max(0, this.landing - dt);
      const e = 1 - this.landing / LANDS;
      const s = e * e * (3 - 2 * e);
      // It falls, and turns over to its feet as it does.
      this.place = { p: /** @type {Vec3} */ ([this.left.p[0] * (1 - s), this.left.p[1] * (1 - s), lerp(this.left.p[2], this.base, s)]), q: slerpQ(this.left.q, [0, 0, 0, 1], s) };
    }
    rig.update(dt, how === "cling" ? { ...input, throttle: (input.throttle ?? 0) * BURDEN } : input);
    this.follow();
  }

  /** Let go: its rig is set where it is, and what is left of how it hung goes as it lands. */
  down() {
    const { rig, thing } = this;
    this.up = false;
    const x = qrot(thing.q, [1, 0, 0]);
    const psi = Math.atan2(x[1], x[0]);
    const swims = rig.medium === "water";
    const was = { p: [...thing.p], q: thing.q };
    rig.reset(0, 0, psi);
    rig.update(1e-3, {});
    const t = this.trunk();
    rig.reset(was.p[0] / this.scale - t.p[0], was.p[1] / this.scale - t.p[1], psi);
    if (swims) rig.zOffset = (was.p[2] - this.base) / this.scale - t.p[2];
    rig.update(1e-3, {});
    this.hang();
    this.left = this.place;
    this.landing = LANDS;
  }
}
