// @ts-check
// How each cell in view is posed this frame, worked out once and read by every backend: the Canvas 2D cell
// (draw-cell.js) and the 3D cells (3d/). Struct-of-arrays by agent slot, allocated once, so posing a pool
// allocates nothing. Render-only: worked out from the simulation's state, never written back to it.

/** @typedef {import("./draw-cell.js").CellDrawOptions} CellDrawOptions */
/** @typedef {import("./draw-cell.js").CellDetail} CellDetail */

/** Levels of detail, by code. @type {readonly CellDetail[]} */
export const DETAILS = Object.freeze(["full", "mid", "low"]);
/** Moods, by code, and a blink. @type {readonly ("" | "happy" | "hurt" | "alarm" | "blink")[]} */
export const MOODS = Object.freeze(["", "happy", "hurt", "alarm", "blink"]);

export class CellPoses {
  /**
   * @param {number} capacity agent slots
   * @param {number} maxContacts most bodies a membrane is drawn pressed against
   */
  constructor(capacity, maxContacts) {
    this.maxContacts = maxContacts;
    /** Slots posed this frame, in drawing order; `count` of them are valid. */
    this.slots = new Int32Array(capacity);
    this.count = 0;
    /** Where the body is drawn, camera-relative world units, a hunter's lunge included. */
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    /** Which way it faces, radians: its heading. */
    this.facing = new Float64Array(capacity);
    /** Level of detail, an index into `DETAILS`. */
    this.detail = new Uint8Array(capacity);
    /** Whether it is the player's. */
    this.mine = new Uint8Array(capacity);
    this.vx = new Float64Array(capacity);
    this.vy = new Float64Array(capacity);
    this.fed = new Float64Array(capacity);
    this.jetPulse = new Float64Array(capacity);
    this.beat = new Float64Array(capacity);
    this.stroke = new Float64Array(capacity);
    this.bite = new Float64Array(capacity);
    this.scale = new Float64Array(capacity);
    this.dent = new Float64Array(capacity);
    this.dentAt = new Float64Array(capacity);
    this.gaze = new Float64Array(capacity);
    /** An index into `MOODS`. */
    this.mood = new Uint8Array(capacity);
    this.reachAt = new Float64Array(capacity);
    this.reach = new Float64Array(capacity);
    this.dartReady = new Float64Array(capacity);
    this.toxinReady = new Float64Array(capacity);
    /** 0..1 how hard its tentacles hold something, and its muscles bunch in a lunge; how far its flanks ripple. */
    this.grab = new Float64Array(capacity);
    /** Where what they hold lies, in the body's own frame at its adult size, and its radius there. */
    this.holdX = new Float64Array(capacity);
    this.holdY = new Float64Array(capacity);
    this.holdR = new Float64Array(capacity);
    this.flex = new Float64Array(capacity);
    this.ripple = new Float64Array(capacity);
    /** Its surge with each beat, its stretch towards food and its mouthful going down (see `CellMotion`). */
    this.surge = new Float64Array(capacity);
    this.yearn = new Float64Array(capacity);
    this.gulp = new Float64Array(capacity);
    /** How its whiskers are held: 1 closed round food, 0 at rest, -1 spread wide before it. */
    this.grip = new Float64Array(capacity);
    /** How far a body is bent round its turn, radians from its middle to either end. */
    this.bend = new Float64Array(capacity);
    /** 0..1 how far a body just become many cells is still a round ball of a few (1 at the first division). */
    this.ball = new Float64Array(capacity);
    /** Bodies its membrane is pressed against: `contactCount` pairs of (angle, plane) per slot. */
    this.contactCount = new Uint8Array(capacity);
    this.contacts = new Float64Array(capacity * maxContacts * 2);
    /** One slot's contacts as a view, for the 2D renderer, which takes them as an array. */
    this.contactViews = Array.from({ length: capacity }, (_, i) => this.contacts.subarray(i * maxContacts * 2, (i + 1) * maxContacts * 2));
  }

  /** Start a new frame. */
  clear() {
    this.count = 0;
  }

  /**
   * Add a slot to this frame's poses, in drawing order.
   * @param {number} i
   */
  add(i) {
    this.slots[this.count++] = i;
  }

  /**
   * Fill the 2D renderer's draw options from a posed slot.
   * @param {number} i
   * @param {CellDrawOptions} look reused
   */
  lookOf(i, look) {
    look.face = true;
    look.flagella = "genes";
    look.round = false;
    look.vx = this.vx[i];
    look.vy = this.vy[i];
    look.fed = this.fed[i];
    look.jetPulse = this.jetPulse[i];
    look.beat = this.beat[i];
    look.stroke = this.stroke[i];
    look.contacts = this.contactViews[i];
    look.contactCount = this.contactCount[i];
    look.bite = this.bite[i];
    look.scale = this.scale[i];
    look.dent = this.dent[i];
    look.dentAt = this.dentAt[i];
    look.gaze = this.gaze[i];
    look.mood = MOODS[this.mood[i]];
    look.reachAt = this.reachAt[i];
    look.reach = this.reach[i];
    look.dartReady = this.dartReady[i];
    look.toxinReady = this.toxinReady[i];
    look.grab = this.grab[i];
    look.holdX = this.holdX[i];
    look.holdY = this.holdY[i];
    look.holdR = this.holdR[i];
    look.flex = this.flex[i];
    look.ripple = this.ripple[i];
    look.bend = this.bend[i];
    look.surge = this.surge[i];
    look.yearn = this.yearn[i];
    look.gulp = this.gulp[i];
    look.grip = this.grip[i];
    look.ball = this.ball[i];
    return look;
  }
}
