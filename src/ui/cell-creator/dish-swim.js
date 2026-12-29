// @ts-check
// Trying a design out in the dish, as the vehicle and ship editors let theirs be driven and flown: the cell swims
// after the pointer at the speed and turning the design has in this pool, and takes the specks its mouths meet. Kept
// apart from the DOM and from drawing, so it can be tested; it is play, and never touches the stage.
//
// Frame: world units of the pool, x along the screen and y down it, the dish's middle at (0, 0).

import { KINDS, PART } from "../../core/cell-kit.js";
import { angleAt, kindAt, partCount } from "../../core/cell-layout.js";

/** Specks in the dish, and seconds until one eaten is back somewhere else. */
const SPECKS = 16;
const AGAIN = 2.5;
/** How soon the cell takes up a new speed, per second, swimming and gliding (it drifts to a stop, as in the pool). */
const TAKE_UP = 2.6;
const GLIDE = 1.1;
/** Nearer the pointer than this, over its radius, it stops trying to get there. */
const THERE = 0.35;
/** How far off a mouth's own direction it still takes a speck in, radians. */
const MOUTH_REACH = 0.85;
/** Seconds a speck takes to be drawn in, and to dissolve inside. */
export const DRAW_IN = 0.24;
export const DIGEST = 1.2;
/** Seconds a ring on the water lasts, and between two. */
export const RING_SECONDS = 1.5;
const RING_EVERY = 0.45;
/** The jet's dash: how much faster than swimming, how long it is felt, how long until the next. */
const DASH = 2.6;
const DASH_REST = 2;

/**
 * One speck: where it lies, how big, and when it was eaten (-Infinity while it waits), and from which way.
 * @typedef {{ x: number, y: number, r: number, eaten: number, way: number }} Speck
 */

export class DishSwim {
  /** @param {() => number} random 0..1, for where the specks lie */
  constructor(random) {
    this.random = random;
    this.x = this.y = this.vx = this.vy = 0;
    this.heading = Math.PI;
    /** Radians a second it is turning, for a long body's bend. */
    this.turning = 0;
    /** How hard it swims, 0..1. */
    this.effort = 0;
    this.time = 0;
    this.ateAt = -Infinity;
    this.dashedAt = -Infinity;
    /** @type {Speck[]} */
    this.specks = [];
    /** @type {{ x: number, y: number, at: number }[]} */
    this.rings = [];
    /** The dish's radius, world units. */
    this.room = 100;
  }

  /**
   * Start afresh in the middle, nose left, as it lies while it is built.
   * @param {number} radius the body's
   * @param {number} speed its top speed, world units a second
   */
  reset(radius, speed) {
    this.x = this.y = this.vx = this.vy = this.turning = this.effort = this.time = 0;
    this.heading = Math.PI;
    this.ateAt = this.dashedAt = -Infinity;
    this.rings = [];
    // Room for a few seconds' swim across, however big or quick it is.
    this.room = Math.max(radius * 6.5, speed * 2.2);
    this.specks = Array.from({ length: SPECKS }, () => this.speck(radius));
  }

  /** @param {number} radius @returns {Speck} */
  speck(radius) {
    const a = this.random() * Math.PI * 2;
    const d = this.room * (0.25 + 0.62 * Math.sqrt(this.random()));
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: radius * (0.13 + 0.09 * this.random()), eaten: -Infinity, way: 0 };
  }

  /**
   * A moment of swimming.
   * @param {number} dt seconds
   * @param {{ x: number, y: number } | null} aim where the pointer is, or null for drifting
   * @param {{ radius: number, aspect: number }} body
   * @param {{ speed: number, turn: number }} stats its top speed, and how fast it turns in degrees a second
   * @param {Float32Array} layout where its mouths are
   */
  step(dt, aim, body, stats, layout) {
    this.time += dt;
    const { radius } = body;
    const dx = aim ? aim.x - this.x : 0;
    const dy = aim ? aim.y - this.y : 0;
    const far = Math.hypot(dx, dy);
    const going = aim !== null && far > radius * THERE;
    let turn = 0;
    if (going) {
      const off = Math.atan2(dy, dx) - this.heading;
      const most = ((stats.turn * Math.PI) / 180) * dt;
      turn = Math.max(-most, Math.min(most, Math.atan2(Math.sin(off), Math.cos(off))));
      this.heading += turn;
    }
    if (dt > 0) this.turning += (turn / dt - this.turning) * Math.min(1, dt * 6);
    // It slows as it comes near, so it does not circle the pointer.
    const throttle = going ? Math.min(1, far / (radius * 2.2)) : 0;
    this.effort += (throttle - this.effort) * Math.min(1, dt * 5);
    const k = Math.min(1, dt * (going ? TAKE_UP : GLIDE));
    this.vx += (Math.cos(this.heading) * stats.speed * throttle - this.vx) * k;
    this.vy += (Math.sin(this.heading) * stats.speed * throttle - this.vy) * k;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // The glass.
    const out = Math.hypot(this.x, this.y);
    const wall = this.room - radius * Math.max(1, body.aspect);
    if (out > wall && out > 0) {
      const nx = this.x / out;
      const ny = this.y / out;
      this.x = nx * wall;
      this.y = ny * wall;
      const into = Math.max(0, this.vx * nx + this.vy * ny);
      this.vx -= nx * into;
      this.vy -= ny * into;
    }
    if (this.speed > radius * 0.6 && this.time - (this.rings.at(-1)?.at ?? -Infinity) > RING_EVERY) this.rings.push({ x: this.x, y: this.y, at: this.time });
    this.rings = this.rings.filter((r) => this.time - r.at < RING_SECONDS);
    this.eat(radius, body.aspect, layout);
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  /**
   * Dash, if it can by now.
   * @param {number} speed its top speed
   * @returns {boolean}
   */
  dash(speed) {
    if (this.time - this.dashedAt < DASH_REST) return false;
    this.dashedAt = this.time;
    this.vx += Math.cos(this.heading) * speed * DASH;
    this.vy += Math.sin(this.heading) * speed * DASH;
    return true;
  }

  /**
   * Take the specks a mouth touches; bring back those long gone.
   * @param {number} radius
   * @param {number} aspect
   * @param {Float32Array} layout
   */
  eat(radius, aspect, layout) {
    this.specks.forEach((s, k) => {
      if (s.eaten > -Infinity) {
        if (this.time - s.eaten > AGAIN) this.specks[k] = this.speck(radius);
        return;
      }
      const dx = s.x - this.x;
      const dy = s.y - this.y;
      const way = Math.atan2(dy, dx) - this.heading;
      // The body is drawn out along its heading.
      const c = Math.cos(way);
      const edge = radius / Math.hypot(c / aspect, Math.sin(way));
      if (Math.hypot(dx, dy) > edge + s.r + radius * 0.12) return;
      for (let j = 0; j < partCount(layout); j++) {
        const kind = kindAt(layout, j);
        if (kind !== PART.filter && kind !== PART.jaw) continue;
        const off = way - angleAt(layout, j);
        if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > MOUTH_REACH) continue;
        s.eaten = this.ateAt = this.time;
        s.way = way;
        return;
      }
    });
  }
}

/** Where a click puts each kind of part, best place first: where that part works, by how far round from the nose. */
const PLACES = /** @type {Record<string, readonly number[]>} */ ({
  filter: [0, 0.5, 1],
  jaw: [0, 0.5, 1],
  pod: [0.7, 1.3, 2, 2.6],
  flagellum: [Math.PI, 2.7, 2.2, 1.6],
  cilia: [1.6, 1, 2.2, 2.7, 0.5],
  jet: [Math.PI, 2.6, 2],
  spike: [1.2, 1.9, 2.5, 0.6, Math.PI],
  dart: [0, 0.6, 1.2, 1.9],
  toxin: [Math.PI, 2.3, 1.7, 1],
  eye: [0.7, 0, 1.4, 2.2],
  stylet: [0, 0.4, 0.9],
  muscle: [1.6, 2.4, 0.9],
  tentacle: [0.5, 0.9, 1.4],
  gut: [0, Math.PI, 1.6],
  nerve: [0],
});
/** Parts this near each other (radians) crowd each other. */
const CROWDS = 0.3;

/**
 * Where a part goes when it is only clicked, or added by the keyboard: the best place for its kind that has room.
 * @param {Float32Array} layout
 * @param {number} kind
 * @returns {number} the angle round the membrane
 */
export function placeFor(layout, kind) {
  const spots = PLACES[KINDS[kind].key] ?? [1.6];
  let best = spots[0];
  let most = -1;
  for (const a of spots) {
    let room = Math.PI;
    for (let j = 0; j < partCount(layout); j++) {
      // An organ lies inside, so it crowds only other organs, and nothing on the skin.
      if (!!(/** @type {{ organ?: boolean }} */ (KINDS[kindAt(layout, j)]).organ) !== !!(/** @type {{ organ?: boolean }} */ (KINDS[kind]).organ)) continue;
      room = Math.min(room, Math.abs(Math.abs(angleAt(layout, j)) - a));
    }
    if (room > CROWDS) return a;
    if (room > most) {
      most = room;
      best = a;
    }
  }
  return best;
}
