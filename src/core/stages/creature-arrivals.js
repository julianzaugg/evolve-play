// @ts-check
// Newcomers: the patch is a piece of a wider country, and now and then a small band of strangers walks in over the rim
// (the user, 2026-12-22). They come at a steady rate whatever is happening here, so nothing props up a line that is
// failing or holds back one that is winning; whether they last is up to their bodies. A band stays only where it finds a
// living, by the same rule as the lines a patch opens with.

import { conceive } from "./creature-breeding.js";
import { designTry } from "./creature-designs.js";
import { CHART_SIZE, PATCH_RADIUS } from "./creature-ground.js";
import { KIN2, strength } from "./creature-mind.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */
/** @typedef {import("../rng.js").Rng} Rng */

/** Mean seconds between bands. */
export const ARRIVE_EVERY = 120;
/** How many come, plant eaters and hunters. */
export const BAND = 10;
const HUNTING_BAND = 6;
/** Seconds between one of a band and the next, so they walk in in file and no tick builds more than one body. */
const FILE = 1;
/** Creatures here a hunter must be able to catch and beat, or its band goes by. */
const PREY = 24;

export class Arrivals {
  /**
   * @param {Rng} rng its own stream
   * @param {number} every mean seconds between bands; 0 for a patch nobody comes to
   */
  constructor(rng, every) {
    this.rng = rng;
    this.every = every;
    /** Bodies looked at, and creatures come, since the start: each has a stream of its own. */
    this.looked = 0;
    this.come = 0;
    /** The band walking in: how many are still to come, its line, and where it comes in. */
    this.left = 0;
    this.line = 0;
    this.x = 0;
    this.y = 0;
    this.heading = 0;
    /** Seconds until the next thing happens. */
    this.wait = this.gap();
  }

  /** The wait for the next band: any moment is as likely as another. */
  gap() {
    return this.every > 0 ? -Math.log(1 - this.rng.next()) * this.every : Infinity;
  }

  /** @param {CreatureStage} s @param {number} dt */
  tick(s, dt) {
    this.wait -= dt;
    if (this.wait > 0 || s.agents.count >= s.agents.capacity) return;
    if (this.left > 0) this.follow(s);
    else this.lead(s);
  }

  /** Look at one body a tick until one comes that would stay, and let it in. @param {CreatureStage} s */
  lead(s) {
    const A = s.agents;
    const f = designTry(this.rng.fork(`look${this.looked++}`));
    if (!f || !this.enter(s)) return;
    const line = s.founders.length;
    const i = A.spawn({ ...f, x: this.x, y: this.y, heading: this.heading, lineage: line, growth: 1, fed: 0.7 });
    const hunter = A.meat[i] > A.plant[i];
    let alone = true;
    let prey = 0;
    for (let j = 0; j < A.highWater && alone; j++) {
      if (!A.alive[j] || j === i) continue;
      if (A.unlike(i, j) < KIN2) alone = false;
      if (hunter && strength(A, i, j) > 0.55 && A.sprint[i] > A.sprint[j] * 1.05) prey++;
    }
    if (!alone || (hunter && prey < PREY)) {
      A.kill(i);
      return;
    }
    s.founders.push(f);
    this.line = line;
    this.settleIn(s, i);
    this.left = (hunter ? HUNTING_BAND : BAND) - 1;
    this.wait = FILE;
    s.tell({ type: "arrive", id: A.id[i], lineage: line, x: this.x, y: this.y });
  }

  /** The next of the band. @param {CreatureStage} s */
  follow(s) {
    const f = s.founders[this.line];
    const young = conceive(f, f, this.rng.fork(`come${this.come}`));
    const i = s.agents.spawn({ ...young, x: this.x, y: this.y, heading: this.heading, lineage: this.line, growth: this.left % 3 ? 1 : 0.5, fed: this.rng.range(0.5, 0.8) });
    this.settleIn(s, i);
    this.wait = --this.left > 0 ? FILE : this.gap();
  }

  /** Give a newcomer some of its span, and somewhere inland to make for. @param {CreatureStage} s @param {number} i */
  settleIn(s, i) {
    const A = s.agents;
    this.come++;
    A.age[i] = A.life[i] * this.rng.range(0.05, 0.4);
    A.goalX[i] = A.x[i] + Math.cos(this.heading) * 16;
    A.goalY[i] = A.y[i] + Math.sin(this.heading) * 16;
  }

  /** Find dry ground just inside the rim; false when this side has none. @param {CreatureStage} s */
  enter(s) {
    const half = CHART_SIZE / 2;
    const a = this.rng.next() * Math.PI * 2;
    const [ux, uy] = [Math.cos(a), Math.sin(a)];
    const open = (/** @type {number} */ r) => s.ground.isOpen(half + ux * r, half + uy * r);
    // Three open places in a row: a way in, not a spit of land.
    const r = PATCH_RADIUS - 4;
    if (!open(r) || !open(r - 8) || !open(r - 16)) return false;
    this.x = half + ux * r;
    this.y = half + uy * r;
    this.heading = Math.atan2(-uy, -ux);
    return true;
  }
}
