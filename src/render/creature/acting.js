// @ts-check
// What the creatures of the Creature stage act out for whoever looks on, over what they do of themselves (docs/design/
// animation-together.md): kin that keep company (`mingle`, creature-company.js) groom, nuzzle and wrestle, young pounce on
// whoever is by, one that comes along is sniffed at, mates put their heads together, a parent greets what has hatched, the hungry young beg and are fed, a suitor
// makes up to the one it waits for, and those of its own mourn one that dies. All of it has its cause in the simulation;
// nothing goes back into it. The cast plays it (`CreatureCast.partOf`, `CreatureCast.meet`).
//
// Free of three and of the DOM. Its chances are its own (seeded from the stage), never the simulation's.

import { Rng } from "../../core/rng.js";
import { DEATH, DO } from "../../core/stages/creature-agents.js";
import { KIN2 } from "../../core/stages/creature-mind.js";
import { YOUNG } from "../../core/stages/creature-nests.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */
/** @typedef {import("../../core/stages/creature.js").CreatureEvent} CreatureEvent */
/** @typedef {import("../3d/creature-cast.js").Part} Part */

/** Slower than this one stands, metres a second. */
const STILL = 0.12;
/** What one may be about with nothing pressing. */
const EASY = new Set([DO.rest, DO.herd, DO.follow, DO.home, DO.wander, DO.mingle]);
/** Seconds what the simulation has two do stays wanted, while they draw up to each other or their bodies are made. */
const WANTED = 3;
/** Seconds one mourns, how near it must have been, and how sociable it must be. */
const GRIEF = 9;
const SAW = 8;
const CARES = 0.35;
/** With less of its health than this one limps. */
const HURT = 0.4;

export class CreatureActing {
  /**
   * @param {CreatureStage} stage
   * @param {(a: number, b: number, what: string) => number} meet has two, by id, do something together: the seconds it takes, or 0 (`CreatureCast.meet`)
   */
  constructor(stage, meet) {
    this.stage = stage;
    this.meet = meet;
    this.rng = new Rng(`${stage.seed ?? "creatures"}/acting`);
    const n = stage.agents.capacity;
    this.ids = new Int32Array(n);
    /** Seconds one still mourns. */
    this.mourns = new Float64Array(n);
    /** What each has yet to act, once. @type {string[]} */
    this.next = new Array(n).fill("");
    /** What it was about last time, to see what is new. */
    this.was = new Uint8Array(n);
    /** What two are to do as soon as both stand still. @type {{ a: number, b: number, what: string, left: number }[]} */
    this.wants = [];
    /** Whose nose is down at a person's asking, by id, 0 nobody's. */
    this.smells = 0;
    /** The part handed to the cast: one, filled in anew for each. @type {Part} */
    this.part = { does: "", once: "", eats: true, looks: null, beat: 0, at: 0 };
  }

  /** What two do who like each other. @param {string[]} of */
  pick(...of) {
    return this.rng.pick(of);
  }

  /** @param {number} a an id @param {number} b @param {string} what @param {number} left seconds it stays wanted */
  want(a, b, what, left) {
    if (this.wants.length < 24) this.wants.push({ a, b, what, left });
  }

  /** What has happened, and who minds. @param {readonly CreatureEvent[]} events */
  hear(events) {
    const { agents: A } = this.stage;
    for (const e of events) {
      if (e.type === "mingle") {
        const [i, j] = [this.stage.slotOf(e.id), this.stage.slotOf(e.mate)];
        if (i >= 0 && j >= 0) this.want(e.id, e.mate, this.what(i, j), WANTED);
      } else if (e.type === "birth") {
        // Whoever of its nest is nearest greets it.
        const i = this.stage.slotOf(e.id);
        if (i < 0) continue;
        const j = this.near(i, 5, (k) => A.growth[k] >= YOUNG && A.homeId[k] === A.homeId[i]);
        if (j >= 0) this.want(A.id[j], e.id, "nuzzle", 10);
      } else if (e.type === "death") {
        const dead = A.id.indexOf(e.id);
        for (let k = 0; k < A.highWater; k++) {
          if (!A.alive[k] || Math.hypot(A.x[k] - e.x, A.y[k] - e.y) > SAW) continue;
          if (A.lineage[k] === e.lineage) {
            if (A.social[k] >= CARES && A.id[k] !== this.stage.playerId) this.mourns[k] = GRIEF * this.rng.range(0.7, 1.3);
          } else if (dead >= 0 && e.cause === DEATH.killed && A.biterId[dead] === A.id[k]) this.next[k] = "proud";
        }
      }
    }
  }

  /** The nearest creature of whom something is so, or -1. @param {number} i @param {number} r metres between their skins @param {(k: number) => boolean} is */
  near(i, r, is) {
    const { agents: A } = this.stage;
    let best = -1;
    for (let k = 0; k < A.highWater; k++) {
      if (k === i || !A.alive[k]) continue;
      const d = Math.hypot(A.x[k] - A.x[i], A.y[k] - A.y[i]) - A.radius[i] - A.radius[k];
      if (d < r && is(k)) [r, best] = [d, k];
    }
    return best;
  }

  /** What one would do with another of its kind: by who is young and who is grown. @param {number} i @param {number} j */
  what(i, j) {
    const { agents: A } = this.stage;
    // Mates: the eggs are on their way.
    if (A.carrying[i] || A.carrying[j]) return this.pick("nuzzle", "nuzzle", "hug");
    // One that has just been asked along.
    if (A.leader[i] === A.id[j] && A.follows[i] > 0 && this.rng.chance(0.5)) return this.pick("sniff", "slap");
    const [a, b] = [A.growth[i] < YOUNG, A.growth[j] < YOUNG];
    if (a) return b ? this.pick("pounce", "wrestle", "pounce", "sniff") : this.pick("pounce", "nuzzle", "pounce");
    if (b) return this.pick("groom", "nuzzle", "groom");
    return this.pick("groom", "groom", "nuzzle", "sniff", "wrestle", "groom");
  }

  /** Time goes on, as it is shown. @param {number} dt seconds */
  step(dt) {
    if (dt <= 0) return;
    const { stage } = this;
    const { agents: A } = stage;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      if (this.ids[i] !== A.id[i]) {
        this.ids[i] = A.id[i];
        this.mourns[i] = 0;
        this.next[i] = "";
        this.was[i] = A.doing[i];
      }
      this.mourns[i] -= dt;
      if (A.doing[i] !== this.was[i]) {
        // It starts at what it runs from.
        if (A.doing[i] === DO.flee && EASY.has(this.was[i])) this.next[i] = "startle";
        this.was[i] = A.doing[i];
      }
    }
    for (const w of this.wants) {
      w.left -= dt;
      const [i, j] = [stage.slotOf(w.a), stage.slotOf(w.b)];
      if (i < 0 || j < 0) w.left = 0;
      else if (A.speed[i] < STILL && A.speed[j] < STILL && this.meet(w.a, w.b, w.what)) w.left = 0;
    }
    this.wants = this.wants.filter((w) => w.left > 0);
  }

  /** Whether one is being fed, or waits for it before one who could. @param {number} i */
  begs(i) {
    const { agents: A } = this.stage;
    if (A.growth[i] >= YOUNG || A.speed[i] >= STILL) return false;
    if (A.energy[i] > A.store[i] * 0.85) return false;
    return this.near(i, 1.2, (k) => A.doing[k] === DO.feed && A.goalId[k] === A.id[i]) >= 0;
  }

  /** What one goes on with now, "" for what it does of itself. @param {number} i */
  doesOf(i) {
    const { agents: A } = this.stage;
    const still = A.speed[i] < STILL;
    const does = A.doing[i];
    if (this.begs(i)) return "beg";
    // One with hands gives from them (`Meal`).
    if (still && does === DO.feed && !A.handy[i] && A.goal[i] >= 0 && A.eating[A.goal[i]] > 0) return "feeds";
    if (still && does === DO.court && A.goal[i] >= 0) return "woo";
    if (this.smells === A.id[i]) return "smell";
    // On a scent, with nothing in sight yet, it goes nose down; gathered to spring, it bristles.
    if (does === DO.stalk && !A.goalId[i]) return "smell";
    if (does === DO.chase && A.gathers[i] > 0) return "ready";
    if (does === DO.stalk) return "stalk";
    if (still && this.mourns[i] > 0 && EASY.has(does)) return "grieve";
    if (!still && A.health[i] < A.toughness[i] * HURT && does !== DO.flee && does !== DO.chase) return "limp";
    return "";
  }

  /** What one acts this frame. @param {number} i @returns {Part} */
  partOf(i) {
    const { part } = this;
    part.does = this.doesOf(i);
    // What the simulation calls eating is being fed.
    part.eats = part.does !== "beg";
    part.once = this.next[i];
    this.next[i] = "";
    return part;
  }
}
