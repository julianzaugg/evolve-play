// @ts-check
// A log of moments worth seeing or hearing: bites, engulfings, spine stabs and pricks, darts, toxin clouds,
// cells burst open by a violent death, jet
// jumps, lunges, bodies seized by tentacles, cells torn from a body of many, and the player eating or grazing. The simulation appends to a fixed ring; renderers and audio read it by sequence number
// and never write.
// Nothing in the simulation reads it back, so it can never change an outcome.

/** Kinds of effect. */
export const FX = Object.freeze({ bite: 0, engulf: 1, spine: 2, dart: 3, cloud: 4, eat: 5, meat: 6, jet: 7, prick: 8, burst: 9, graze: 10, lunge: 11, grab: 12, torn: 13 });
/** @typedef {0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13} FxKind */

const CAPACITY = 512;

export class EffectLog {
  /** @param {(id: number) => number} [depthOf] the depth an agent is at, -1 if it is gone */
  constructor(depthOf = () => -1) {
    this.depthOf = depthOf;
    /** The depth it happened at, by whom it concerns; -1 when nobody knows. */
    this.z = new Float64Array(CAPACITY);
    this.kind = new Uint8Array(CAPACITY);
    this.x = new Float64Array(CAPACITY);
    this.y = new Float64Array(CAPACITY);
    /** Second point, e.g. where a dart came from, or which way a jet jumped. */
    this.x2 = new Float64Array(CAPACITY);
    this.y2 = new Float64Array(CAPACITY);
    this.time = new Float64Array(CAPACITY);
    this.size = new Float64Array(CAPACITY);
    /** Agent id involved (the one hit, or the one acting), for "is this near the player" checks. */
    this.who = new Int32Array(CAPACITY);
    /** Agent id of the other party, when there is one: the biter, the rammer, the shooter, the spines' owner. */
    this.by = new Int32Array(CAPACITY);
    /** Hue of the cell involved, where it matters to the look (a burst cell's debris). */
    this.hue = new Float32Array(CAPACITY);
    /** Sequence number of the next entry; entry `s` lives at `s % CAPACITY` while `s >= seq - CAPACITY`. */
    this.seq = 0;
  }

  /**
   * @param {FxKind} kind
   * @param {number} x
   * @param {number} y
   * @param {number} time stage time
   * @param {number} size world units
   * @param {number} who agent id
   * @param {number} [x2]
   * @param {number} [y2]
   * @param {number} [by] the other party's agent id (0 for none)
   * @param {number} [hue] the involved cell's hue, degrees
   */
  push(kind, x, y, time, size, who, x2 = x, y2 = y, by = 0, hue = 0) {
    const k = this.seq % CAPACITY;
    this.kind[k] = kind;
    this.x[k] = x;
    this.y[k] = y;
    this.x2[k] = x2;
    this.y2[k] = y2;
    this.time[k] = time;
    this.size[k] = size;
    this.who[k] = who;
    this.by[k] = by;
    this.hue[k] = hue;
    const z = this.depthOf(who);
    this.z[k] = z < 0 && by ? this.depthOf(by) : z;
    this.seq++;
  }

  /** Oldest sequence number still held. */
  get oldest() {
    return Math.max(0, this.seq - CAPACITY);
  }

  /**
   * Ring index of a sequence number.
   * @param {number} s
   */
  index(s) {
    return s % CAPACITY;
  }
}
