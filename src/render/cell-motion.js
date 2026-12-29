// @ts-check
// How a cell moves as something alive (the user, 2026-12-28, against the Spore playthrough): its whole body swings
// with its stroke and follows round its turns, its tail coming after and swinging past; it surges and gathers with
// each beat; as food comes near its mouth it stretches out to it and gapes, snaps shut on it, and the mouthful is
// seen going down as a bulge; and its eyes blink. Big bodies do all of it slower, which is much of what says they
// are big. Render-side state by agent slot, on the simulation's clock; it reads the stage and never writes it.
// Plain numbers, no DOM and no three.js.

import { Neighbours } from "../core/spatial.js";
import { PREDATOR_DIET } from "../core/stages/cell-parts.js";
import { cellSoftness } from "./cell-outline.js";
import { hash01 } from "./procedural.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */
/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

/** The radius a cell's own tempo is set at; a body ten times as big beats a third as fast. */
const TEMPO_RADIUS = 9;
const TEMPO_POWER = 0.5;
/** How far a lone cell bends for each radian a second it turns, and the most it bends (radians, middle to end). */
const CELL_BEND_TURN = 0.3;
const CELL_BEND_MOST = 0.62;
/** The same for a body of many cells, longer and more limber. */
const BODY_BEND_TURN = 0.62;
const BODY_BEND_MOST = 0.95;
/** The spring a body follows its turn by: its pace (radians a second) and damping, under 1 so it swings past once. */
const BEND_PACE = 9;
const BEND_DAMP = 0.5;
/** How far a lone cell's swimming wave throws its tail, in radii, gliding and at full effort. */
const CELL_WAVE = Object.freeze([0.05, 0.2]);
/** A mouth opens for food this many body radii beyond it, within this angle of where the mouth faces. */
const YEARN_REACH = 1.5;
const YEARN_ANGLE = 0.95;
/**
 * Seconds one mouthful takes, from the lips closing on it to the mouth ready for the next, as timed in the video: a cell
 * at its food goes through it over and over. And when in it the swallow begins and how long that takes to go down.
 */
export const MOUTHFUL = 0.64;
const GULP_AT = 0.24;
export const GULP_SECONDS = 0.5;
/** Seconds between a cell's blinks, about, and how long one lasts. */
const BLINK_EVERY = 4.6;
const BLINK = 0.13;

/**
 * How fast a body of this size beats and sways, against an ordinary cell.
 * @param {number} radius
 */
export function tempoOf(radius) {
  return Math.max(0.3, Math.min(1.35, (TEMPO_RADIUS / Math.max(1, radius)) ** TEMPO_POWER));
}

/** @param {number} a @param {number} b @param {number} x */
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * One mouthful as the whole body does it, the one action every part of the drawing keeps time by (the user, 2026-12-28:
 * eating still needed work; frames at 9:20 to 9:30 of the video): the lips lunge at the food, the whiskers snap shut
 * round it, the eyes squeeze closed as the body tugs back and tears it off, then all of it eases open again. A jaw snaps
 * shut in a frame, holds through the tug, and chews once.
 * @typedef {object} Mouthful
 * @property {number} grip 0..1 how far the whiskers are closed round it
 * @property {number} shut 0..1 how far the eyes are squeezed closed
 * @property {number} tug the body along its heading: forward up to about 0.5, pulled back to -1
 * @property {number} jaw 0..1 how far a jaw is open
 */

/**
 * @param {number} t seconds since the lips met it; past `MOUTHFUL`, or before 0, at rest
 * @param {Mouthful} out filled and returned
 * @returns {Mouthful}
 */
export function mouthful(t, out) {
  const on = t >= 0 && t < MOUTHFUL;
  out.grip = on ? smooth(0, 0.09, t) * (1 - smooth(0.4, 0.6, t)) : 0;
  out.shut = on ? smooth(0.05, 0.11, t) * (1 - smooth(0.36, 0.46, t)) : 0;
  // A quick lunge, a hard pull, and an easy glide back.
  out.tug = on ? 0.5 * smooth(0, 0.05, t) * (1 - smooth(0.06, 0.13, t)) - smooth(0.07, 0.19, t) * (1 - smooth(0.24, MOUTHFUL, t)) : 0;
  out.jaw = on ? 0.5 * smooth(0.27, 0.36, t) * (1 - smooth(0.36, 0.41, t)) + 0.35 * smooth(0.46, 0.54, t) * (1 - smooth(0.54, 0.6, t)) : 0;
  return out;
}

/**
 * Whether a cell is blinking.
 * @param {number} time seconds
 * @param {number} seed
 */
export function blinking(time, seed) {
  const every = BLINK_EVERY * (0.7 + 0.6 * hash01(seed, 201));
  const t = (time + every * hash01(seed, 202)) % every;
  // Now and then twice.
  return t < BLINK || (hash01(seed, 203 + (Math.floor(time / every) % 7)) > 0.7 && t > BLINK * 2 && t < BLINK * 3);
}

/**
 * How far a lone cell's swimming wave throws its tail, in radii: a stiff wall lets it swing little.
 * @param {Phenotype} p
 * @param {number} effort how hard it swims, 0 to about 1.5
 */
export function cellWave(p, effort) {
  return (0.35 + 0.65 * cellSoftness(p)) * (CELL_WAVE[0] + (CELL_WAVE[1] - CELL_WAVE[0]) * Math.min(1.25, effort));
}

export class CellMotion {
  /** @param {number} capacity agent slots */
  constructor(capacity) {
    /** Whose slot it was, when it was last posed, and which way it faced. */
    this.id = new Int32Array(capacity);
    this.at = new Float64Array(capacity).fill(-Infinity);
    this.faced = new Float64Array(capacity);
    /** How far it is bent, and how fast it is bending. */
    this.bend = new Float64Array(capacity);
    this.bending = new Float64Array(capacity);
    /** How far it stretches out for food, 0..1. */
    this.yearn = new Float64Array(capacity);
    /** When its last gulp began, and the last meal seen. */
    this.gulpAt = new Float64Array(capacity).fill(-Infinity);
    /** When its mouth last closed on a mouthful. */
    this.biteAt = new Float64Array(capacity).fill(-Infinity);
    this.meal = new Float64Array(capacity).fill(-Infinity);
    this.near = new Neighbours(64);
  }

  /**
   * Move a slot's body on to now.
   * @param {CellStage} s
   * @param {number} i
   */
  update(s, i) {
    const A = s.agents;
    const now = s.time;
    const facing = A.heading[i];
    // Another's body now, or one out of view a while: it starts straight, with nothing in its mouth.
    if (this.id[i] !== A.id[i] || now - this.at[i] > 0.5 || now < this.at[i]) {
      this.id[i] = A.id[i];
      this.bend[i] = this.bending[i] = this.yearn[i] = 0;
      this.gulpAt[i] = this.biteAt[i] = -Infinity;
      this.meal[i] = s.lastMeal[i];
    } else if (now > this.at[i]) {
      const dt = now - this.at[i];
      const many = A.cells[i] > 1;
      const turn = Math.atan2(Math.sin(facing - this.faced[i]), Math.cos(facing - this.faced[i])) / dt;
      const most = many ? BODY_BEND_MOST : CELL_BEND_MOST * (0.3 + 0.7 * cellSoftness(/** @type {Phenotype} */ (A.phenotype[i])));
      const want = Math.max(-most, Math.min(most, turn * (many ? BODY_BEND_TURN : CELL_BEND_TURN)));
      const pace = BEND_PACE * tempoOf(A.adultRadius[i]);
      // Small steps, so the spring is the same at any frame rate and speed-up.
      const steps = Math.min(12, Math.ceil(dt / 0.012));
      const h = Math.min(0.012, dt / steps);
      for (let k = 0; k < steps; k++) {
        this.bending[i] += ((want - this.bend[i]) * pace * pace - 2 * BEND_DAMP * pace * this.bending[i]) * h;
        this.bend[i] += this.bending[i] * h;
      }
      this.bend[i] = Math.max(-1.1, Math.min(1.1, this.bend[i]));
      const reach = this.wants(s, i, facing);
      this.yearn[i] += (reach - this.yearn[i]) * (1 - Math.exp(-dt / (reach > this.yearn[i] ? 0.12 : 0.05)));
      if (s.lastMeal[i] !== this.meal[i]) {
        this.meal[i] = s.lastMeal[i];
        // At a big piece it eats without a pause, a mouthful after another.
        if (now - this.biteAt[i] >= MOUTHFUL) {
          this.biteAt[i] = now;
          this.gulpAt[i] = now + GULP_AT;
        }
      }
    }
    this.faced[i] = facing;
    this.at[i] = now;
  }

  /**
   * A slot's jaws have snapped shut on prey: a mouthful from then, whether or not any of it is swallowed yet.
   * @param {number} i
   * @param {number} at stage time it snapped
   */
  bit(i, at) {
    // Not one already under way, but for the last of it: bites come quicker than mouthfuls go down.
    if (at - this.biteAt[i] < 0.3) return;
    this.biteAt[i] = at;
    this.gulpAt[i] = at + GULP_AT;
  }

  /** How far a slot's mouthful has gone down, 0 at the lips to 1; -1 for none. @param {number} i @param {number} now */
  gulpOf(i, now) {
    const t = (now - this.gulpAt[i]) / GULP_SECONDS;
    return t >= 0 && t < 1 ? t : -1;
  }

  /**
   * How much a cell wants what lies just before its mouth: 0, or towards 1 as something it eats comes near.
   * @param {CellStage} s
   * @param {number} i
   * @param {number} facing
   */
  wants(s, i, facing) {
    const A = s.agents;
    const r = A.radius[i];
    const reach = r * (1 + YEARN_REACH);
    const food = s.food;
    const n = s.foodGrid.gather(A.x[i], A.y[i], reach, food.x, food.y, this.near);
    let best = 0;
    for (let q = 0; q < n; q++) {
      const k = this.near.index[q];
      const want = this.before(q, facing, r);
      // The grid is a tick old at most: a piece eaten since is no longer there.
      if (want > best && k < food.count && s.foodValue(i, k) > 0) best = want;
    }
    // A hunter gapes at prey as it closes on it.
    if (A.diet[i] <= PREDATOR_DIET) return best;
    const m = s.agentGrid.gather(A.x[i], A.y[i], reach + r, A.x, A.y, this.near);
    for (let q = 0; q < m; q++) {
      const j = this.near.index[q];
      if (j === i || !A.alive[j] || !s.sameLayer(A.z[i], A.z[j])) continue;
      const want = this.before(q, facing, r + A.radius[j]);
      if (want > best && s.canEat(i, j)) best = want;
    }
    return best;
  }

  /**
   * How near a gathered neighbour lies before the mouth: 0 out of reach or off to the side, to 1 at the lips.
   * @param {number} q its place in `near`
   * @param {number} facing
   * @param {number} touch how far apart their middles are when it touches
   */
  before(q, facing, touch) {
    const off = Math.atan2(this.near.dy[q], this.near.dx[q]) - facing;
    if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > YEARN_ANGLE) return 0;
    return Math.max(0, Math.min(1, 1 - (Math.sqrt(this.near.d2[q]) - touch) / (touch * YEARN_REACH)));
  }
}
