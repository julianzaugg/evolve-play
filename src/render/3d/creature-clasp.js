// @ts-check
// One drawn creature holding another, or a dead one. That it holds, and whether it lifts, drags or hangs on, is the
// simulation's (`creature-grips.js`); this has the holder's rig do it (`src/render/body-rig/hold.js`): it reaches, closes and
// carries, and what is in its hands or jaws is drawn where they have it. Render-side only.

import * as THREE from "three";
import { Living } from "../body-rig/living.js";

/** @typedef {import("./creature-cast.js").Actor} Actor */
/** @typedef {import("../body-rig/hold.js").Thing} Thing */

/** Seconds between tries to close on it, while the simulation already has it held. */
const AGAIN = 0.35;
/** What a thing weighs to the rig that is to lift it at most, and one it is not to lift: a share of the holder. */
const LIGHT = 0.24;
const HEAVY = 9;

const ONE = new THREE.Vector3(1, 1, 1);

export class Clasp {
  /** @param {Actor} holder */
  constructor(holder) {
    this.holder = holder;
    /** @type {Actor | null} */
    this.other = null;
    this.rig = holder.rig;
    /** @type {Thing | null} */
    this.thing = null;
    /** A live one, moved by its own rig. @type {Living | null} */
    this.living = null;
    this.lifts = false;
    this.wait = 0;
    /** From the held body's space to the thing's own. */
    this.toThing = new THREE.Matrix4();
    this.scale = 1;
    this.m = new THREE.Matrix4();
    this.m2 = new THREE.Matrix4();
    this.p = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
  }

  /** Whether it really has it now, in its rig's hands or jaws. */
  get has() {
    return !!this.thing && this.holder.rig.hold.held?.thing === this.thing;
  }

  /** Whether the held one is drawn where the holder has it. */
  get carries() {
    return this.has && this.holder.rig.hold.held?.how !== "cling";
  }

  /**
   * Before the holder's rig moves: what it is to hold, if anything.
   * @param {Actor | null} other @param {boolean} alive @param {boolean} lifts @param {number} dt
   */
  reach(other, alive, lifts, dt) {
    const { holder } = this;
    const { hold } = holder.rig;
    if (this.other && (other !== this.other || this.rig !== holder.rig || !!this.living !== alive || (this.living && this.living.rig !== other?.rig))) this.drop();
    // Eaten down, what was dragged is carried: it is taken afresh.
    if (this.other && lifts !== this.lifts) this.drop();
    // One that has just died in its grip is still posed as it kicked: it is taken anew once it has been laid out.
    if (!other || !other.ready || !other.posed || !holder.posed || (!alive && other.away)) return;
    if (!this.other) this.begin(other, alive, lifts);
    if (this.has) return;
    this.see();
    this.wait -= dt;
    if (hold.busy || this.wait > 0) return;
    this.wait = AGAIN;
    const thing = /** @type {Thing} */ (this.thing);
    if (!alive) {
      // By the nearer end if it is to be dragged, by the middle if carried.
      const x = this.p.set(1, 0, 0).applyQuaternion(this.q.set(...thing.q));
      const [ahead, left] = hold.seen(thing.p);
      const psi = holder.rig.psi;
      const along = -(ahead * (Math.cos(psi) * x.x + Math.sin(psi) * x.y) + left * (-Math.sin(psi) * x.x + Math.cos(psi) * x.y));
      thing.at = lifts ? 0 : 0.8 * Math.sign(along || 1);
    }
    hold.take(thing);
  }

  /** @param {Actor} other @param {boolean} alive @param {boolean} lifts */
  begin(other, alive, lifts) {
    this.other = other;
    this.rig = this.holder.rig;
    this.lifts = lifts;
    this.scale = other.at.size / this.holder.at.size;
    this.wait = 0;
    const heavy = (other.at.size / this.holder.at.size) ** 3;
    const weight = lifts ? Math.min(LIGHT, heavy) : HEAVY;
    const living = new Living(other.rig, { weight, scale: this.scale });
    const t = living.trunk();
    this.toThing.compose(this.p.set(...t.p), this.q.set(...t.q), ONE).invert();
    this.living = alive ? living : null;
    this.thing = alive ? living.thing : { ...living.thing, alive: false, at: 0 };
    this.thing.sure = true;
  }

  /** The thing where the other body is drawn. */
  see() {
    const thing = /** @type {Thing} */ (this.thing);
    const other = /** @type {Actor} */ (this.other);
    this.m.copy(this.holder.mesh.group.matrix).invert().multiply(other.mesh.group.matrix);
    if (this.living) {
      this.m.decompose(this.p, this.q, this.s);
      this.living.place = { p: [this.p.x, this.p.y, this.p.z], q: [this.q.x, this.q.y, this.q.z, this.q.w] };
      this.living.follow();
      return;
    }
    this.m.multiply(this.m2.copy(this.toThing).invert()).decompose(this.p, this.q, this.s);
    thing.p = [this.p.x, this.p.y, this.p.z];
    thing.q = [this.q.x, this.q.y, this.q.z, this.q.w];
  }

  /** A live one in its grip kicks: its rig's step for this frame. @param {number} dt */
  kick(dt) {
    this.living?.step(dt, {}, this.holder.rig.hold);
  }

  /** Where the held body is, in the scene. @param {THREE.Matrix4} out */
  place(out) {
    out.copy(this.holder.mesh.group.matrix);
    if (this.living) {
      const { p, q } = this.living.place;
      return out.multiply(this.m.compose(this.p.set(...p), this.q.set(...q), this.s.setScalar(this.scale)));
    }
    const { p, q } = /** @type {Thing} */ (this.thing);
    return out.multiply(this.m.compose(this.p.set(...p), this.q.set(...q), this.s.setScalar(this.scale))).multiply(this.toThing);
  }

  drop() {
    if (this.thing && (this.has || this.rig.hold.aim?.thing === this.thing)) this.rig.hold.letGo();
    this.other = null;
    this.thing = null;
    this.living = null;
  }
}
