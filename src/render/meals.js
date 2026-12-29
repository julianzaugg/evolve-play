// @ts-check
// Food being eaten, as the player sees it. The simulation takes a piece the moment a mouth touches it; drawn so,
// food blinked out of the water (the user, 2026-12-24). Here a piece just taken goes on being drawn: it is drawn
// into the mouth that took it, squeezed small, sheds a few crumbs, and is then seen inside the clear body for a
// moment as a food vacuole, sinking inwards and dissolving, as it does in a ciliate. A piece eaten a mouthful at a
// time sheds bits towards the mouth for as long as it is chewed, and prey swallowed whole goes the same way.
// Render-side state only: it notices what is missing since the last frame, and the stage never knows of it. No DOM
// and no three.js; `FoodView` draws what this lays out.

import { wrapDelta } from "../core/spatial.js";
import { foodBody } from "../core/stages/food.js";
import { FX } from "../core/stages/effects.js";
import { hash01 } from "./procedural.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */

/**
 * What drawing a piece of food needs to know of it, kept after the piece itself is gone.
 * @typedef {object} Piece
 * @property {number} seed
 * @property {number} kind 0 an alga, 1 meat
 * @property {number} r
 * @property {number} guard
 * @property {number} swims
 * @property {number} heading
 * @property {number} tint
 * @property {number} energy
 * @property {number} full
 * @property {number} x
 * @property {number} y
 * @property {number} frame the last frame it was seen in the water
 * @property {number} bitAt when a bit last came off it
 * @property {number} [from] the way the first mouth at it lay, radians: it is eaten from that side
 * @property {number} [side] the same, against the way the piece itself was turned then (`FoodView` works it out)
 */

/**
 * One thing on its way into a cell: a whole piece, or a bit of one (`bit`, its radius).
 * @typedef {object} Meal
 * @property {Piece} piece
 * @property {number} bit 0 for the whole piece
 * @property {number} slot the eater's slot, -1 for a piece that went to nobody
 * @property {number} id and its id, since slots are reused
 * @property {number} at stage time it was taken
 * @property {number} dx where it lay from the eater's middle, world units
 * @property {number} dy
 * @property {number} into the way in, in the eater's own frame
 */

/** Seconds a piece takes to be drawn into the mouth, then to dissolve inside. */
export const DRAWN_IN = 0.3;
export const DISSOLVE = 1.5;
/** Seconds a piece nobody took (a scrap wasted away) takes to go. */
const FADE = 0.35;
/** Of that, how long it takes to be pulled to the lips, and when it goes in: between, the whiskers hold it. */
const TO_LIPS = 0.09;
const GOES_IN = 0.2;
/** Seconds between the bits a piece sheds as it is chewed: about a bit a mouthful, a little off its beat. */
const BIT_EVERY = 0.21;
/** Shards torn off as the body tugs: when they fly after a piece is taken and for how long (seconds), and how many. */
const SHARDS_AT = 0.1;
const SHARD_LIFE = 0.42;
const SHARDS = 6;
const SHARDS_A_BIT = 4;
/** Seconds crumbs fly for, and how many a mouthful sheds. */
const CRUMB_LIFE = 0.5;
const CRUMBS = 7;
/** And how many fly with each bit of a piece that is chewed. */
const CRUMBS_A_BIT = 3;
/** A cell that ate within this long (seconds) and lies this close to a piece's edge (world units) is who took it. */
const JUST_ATE = 0.3;
const NEAR = 6;
/** Most meals shown at once: the oldest gives way. */
const MOST = 80;
/** A vacuole's radius over its cell's, at most, and where in the body it settles, as a share of its radius. */
const VACUOLE = 0.2;
const SETTLES = 0.34;

/** What to draw: the piece itself, a lump of its colour in the body, a crumb, or a long shard. @typedef {"piece" | "vacuole" | "crumb" | "shard"} Part */

export class Meals {
  constructor() {
    /** Every piece in the water near the view, by its seed. @type {Map<number, Piece>} */
    this.seen = new Map();
    /** @type {Meal[]} */
    this.meals = [];
    /** @type {CellStage | null} */
    this.stage = null;
    this.frame = 0;
    this.time = -Infinity;
    /** The effect log is read from here on (`FX.engulf`). */
    this.seq = 0;
    /** The player's cell, as last seen, by id. */
    this.player = 0;
  }

  /** Forget everything: another pool, or a jump in time. @param {CellStage} stage */
  attach(stage) {
    this.stage = stage;
    this.seen.clear();
    this.meals.length = 0;
    this.seq = stage.effects.seq;
  }

  /**
   * Start a frame, before the pieces in view are noted.
   * @param {CellStage} stage
   */
  begin(stage) {
    if (stage !== this.stage || stage.time < this.time || stage.time > this.time + 2) this.attach(stage);
    this.time = stage.time;
    this.frame++;
  }

  /**
   * Note a piece that lies in the water, and the bits it sheds if somebody is chewing on it.
   * @param {number} k its place in the stage's food
   */
  note(k) {
    const stage = /** @type {CellStage} */ (this.stage);
    const f = stage.food;
    let p = this.seen.get(f.seed[k]);
    const energy = f.energy[k];
    if (!p) {
      p = { seed: f.seed[k], kind: f.kind[k], r: f.r[k], guard: f.guard[k], swims: f.swims[k], heading: 0, tint: f.tint[k], energy, full: f.full[k], x: 0, y: 0, frame: 0, bitAt: -Infinity };
      this.seen.set(p.seed, p);
    } else if (p.energy - energy > 0.004 && this.time - p.bitAt > BIT_EVERY) {
      p.bitAt = this.time;
      this.take(p, true);
    }
    p.energy = energy;
    p.heading = f.heading[k];
    p.x = f.x[k];
    p.y = f.y[k];
    p.frame = this.frame;
  }

  /** End a frame: whatever was there and is not, somebody ate. */
  end() {
    const stage = /** @type {CellStage} */ (this.stage);
    for (const p of this.seen.values()) {
      if (p.frame === this.frame) continue;
      this.seen.delete(p.seed);
      if (!this.adrift(p.seed)) this.take(p, false);
    }
    // Prey taken in whole: a lump of its own colour.
    const E = stage.effects;
    for (let q = Math.max(this.seq, E.oldest); q < E.seq; q++) {
      const k = E.index(q);
      if (E.kind[k] !== FX.engulf) continue;
      const size = E.size[k];
      const slot = this.slotOf(E.who[k]);
      if (slot < 0) continue;
      this.add({ seed: q, kind: 1, r: 0, guard: 0, swims: 0, heading: 0, tint: E.hue[k], energy: Math.max(0, (size - 2.4) / 4.5) ** 2, full: 1, x: E.x[k], y: E.y[k], frame: 0, bitAt: 0 }, 0, slot);
    }
    this.seq = E.seq;
    // A mother that divided is two daughters: what the player's cell had in its mouth goes with the one it is now.
    const mine = stage.playerSlot;
    if (mine >= 0 && stage.agents.id[mine] !== this.player) {
      for (const m of this.meals) if (m.id === this.player) [m.slot, m.id] = [mine, stage.agents.id[mine]];
    }
    this.player = mine >= 0 ? stage.agents.id[mine] : 0;
    const time = this.time;
    this.meals = this.meals.filter((m) => time - m.at < (m.slot < 0 ? FADE : DRAWN_IN + DISSOLVE) && (m.slot < 0 || (stage.agents.alive[m.slot] === 1 && stage.agents.id[m.slot] === m.id)));
  }

  /** Whether a piece is still in the water: it only went out of view. @param {number} seed */
  adrift(seed) {
    const f = /** @type {CellStage} */ (this.stage).food;
    for (let k = 0; k < f.count; k++) if (f.seed[k] === seed) return f.energy[k] > 0;
    return false;
  }

  /** @param {number} id */
  slotOf(id) {
    const A = /** @type {CellStage} */ (this.stage).agents;
    for (let i = 0; i < A.highWater; i++) if (A.alive[i] && A.id[i] === id) return i;
    return -1;
  }

  /**
   * A piece, or a bit of it, goes to the nearest cell that has just eaten.
   * @param {Piece} p
   * @param {boolean} bit
   */
  take(p, bit) {
    const stage = /** @type {CellStage} */ (this.stage);
    const A = stage.agents;
    const edge = foodBody(p.kind, p.r, p.energy);
    let best = -1;
    let least = NEAR;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || stage.time - stage.lastMeal[i] > JUST_ATE) continue;
      const gap = Math.hypot(wrapDelta(p.x - A.x[i], stage.width), wrapDelta(p.y - A.y[i], stage.height)) - A.radius[i] - edge;
      if (gap < least) {
        least = gap;
        best = i;
      }
    }
    if (best < 0 && bit) return;
    if (best >= 0) p.from ??= Math.atan2(wrapDelta(A.y[best] - p.y, stage.height), wrapDelta(A.x[best] - p.x, stage.width));
    this.add(bit ? { ...p } : p, bit ? Math.max(0.35, Math.min(edge * 0.3, A.radius[best] * 0.13)) : 0, best);
  }

  /**
   * @param {Piece} piece
   * @param {number} bit
   * @param {number} slot
   */
  add(piece, bit, slot) {
    const stage = /** @type {CellStage} */ (this.stage);
    const A = stage.agents;
    /** @type {Meal} */
    const m = { piece, bit, slot, id: slot < 0 ? 0 : A.id[slot], at: stage.time, dx: 0, dy: 0, into: 0 };
    if (slot >= 0) {
      m.dx = wrapDelta(piece.x - A.x[slot], stage.width);
      m.dy = wrapDelta(piece.y - A.y[slot], stage.height);
      m.into = Math.atan2(m.dy, m.dx) - A.heading[slot];
      if (bit > 0) {
        // It comes off the edge that is being chewed.
        const d = Math.hypot(m.dx, m.dy) || 1;
        const near = Math.max(0, 1 - foodBody(piece.kind, piece.r, piece.energy) / d);
        m.dx *= near;
        m.dy *= near;
      }
    }
    this.meals.push(m);
    if (this.meals.length > MOST) this.meals.shift();
  }

  /**
   * Everything on its way in, laid out for this frame.
   * @param {(slot: number) => number[]} body where a cell is drawn, which way it faces, and its radius; then, if it is
   *   drawn with a mouth, which way that lies (radians, as it faces) and how far out its lips are, world units
   * @param {(x: number, y: number) => [number, number]} place a point of the pool as the camera sees it
   * @param {(part: Part, piece: Piece, x: number, y: number, size: number, inside: number, r: number) => void} draw `size` is a share of
   *   the piece's own for a piece, else a radius; `inside` is a vacuole's way in, 0 at the mouth to 1 where it settles, or the way a shard points, radians; `r` the radius of the cell it is in
   */
  each(body, place, draw) {
    for (const m of this.meals) {
      const t = this.time - m.at;
      const p = m.piece;
      if (m.slot < 0) {
        const [x, y] = place(p.x, p.y);
        draw("piece", p, x, y, 1 - t / FADE, 0, 0);
        continue;
      }
      const [bx, by, facing, r, mouth, lips = r * 0.86] = body(m.slot);
      // In at the mouth, wherever it touched.
      const way = mouth === undefined ? m.into + facing : mouth;
      const own = foodBody(p.kind, p.r, p.energy);
      // No bigger than the mouth by the time it is there.
      const squeezed = Math.min(1, (r * 0.3) / Math.max(0.1, own));
      // Torn off: long shards that fly from the lips the way the food lay, turning a little, and are gone.
      const torn = (t - SHARDS_AT) / SHARD_LIFE;
      if (torn > 0 && torn < 1) {
        const lot = p.seed + Math.round(m.at * 60);
        const n = m.bit > 0 ? SHARDS_A_BIT : SHARDS;
        const far = 1 - (1 - torn) ** 3;
        for (let k = 0; k < n; k++) {
          const a = way + ((k + 0.5) / n - 0.5) * 2 + (hash01(lot, 90 + k) - 0.5) * 0.4;
          const d = r * (0.12 + (0.4 + 0.5 * hash01(lot, 100 + k)) * far);
          draw("shard", p, bx + Math.cos(way) * lips * 1.08 + Math.cos(a) * d, by + Math.sin(way) * lips * 1.08 + Math.sin(a) * d, Math.max(0.5, Math.min(r * 0.15, 0.4 + own * 0.6)) * (0.7 + 0.6 * hash01(lot, 110 + k)) * (1 - torn * torn), a, r);
        }
      }
      if (t < DRAWN_IN) {
        // Pulled to the lips, held there by the whiskers as the body tugs, then in.
        const near = Math.min(1, t / TO_LIPS);
        const u = Math.max(0, (t - GOES_IN) / (DRAWN_IN - GOES_IN)) ** 2;
        const hold = lips + Math.min(r * 0.3, own) * (1 - u) - r * 0.3 * u;
        const x = bx + m.dx * (1 - near) + Math.cos(way) * hold * near;
        const y = by + m.dy * (1 - near) + Math.sin(way) * hold * near;
        if (m.bit > 0) draw("crumb", p, x, y, m.bit, 0, r);
        else draw("piece", p, x, y, 1 + (squeezed - 1) * (0.45 * near + 0.55 * u), 0, r);
        continue;
      }
      const since = t - DRAWN_IN;
      const lump = m.bit > 0 ? m.bit * 0.9 : Math.min(r * VACUOLE, Math.max(own * 0.55, r * 0.07));
      // It drifts inwards and round, as the body's own flow carries it, dissolving as it goes.
      const u = since / DISSOLVE;
      const deep = 1 - (1 - u) ** 2;
      const out = lips * 0.86 + (r * SETTLES - lips * 0.86) * deep;
      const round = way + (hash01(p.seed, 61) - 0.5) * 1.6 * deep;
      draw("vacuole", p, bx + Math.cos(round) * out, by + Math.sin(round) * out, lump * Math.sqrt(1 - u), deep, r);
      if (since > CRUMB_LIFE) continue;
      // What the mouth lets slip.
      const c = since / CRUMB_LIFE;
      const crumbs = m.bit > 0 ? CRUMBS_A_BIT : CRUMBS;
      const lot = p.seed + Math.round(m.at * 60);
      for (let n = 0; n < crumbs; n++) {
        const a = way + (hash01(lot, 62 + n) - 0.5) * 2.2;
        const d = lips + r * (0.25 + 0.65 * hash01(lot, 70 + n)) * (1 - (1 - c) ** 2);
        draw("crumb", p, bx + Math.cos(a) * d, by + Math.sin(a) * d, Math.max(0.25, Math.min(own * 0.2, r * 0.085)) * (0.6 + 0.8 * hash01(lot, 80 + n)) * (1 - c * c), 0, r);
      }
    }
  }
}
