// @ts-check
// What the people of a tribe act out for whoever looks on: what each is about, by the stance and the tool of the work, and
// what it feels, from what happens round it and from how it fares (docs/design/tribal-stage.md, "Acting"). Every feeling has
// a cause in the simulation; nothing here goes back into it, and nobody says a word. The cast plays it (`CreatureCast.partOf`)
// with clips that bind to any body (src/render/anim/clips/).
//
// Free of three and of the DOM. Its chances are its own (seeded from the stage), never the simulation's.

import { Rng } from "../../core/rng.js";
import { GROWN, TASK } from "../../core/stages/tribal-folk.js";
import { WILD } from "../../core/stages/tribal-measures.js";
import { lying, stands } from "../../core/stages/tribal-woods.js";

/** @typedef {import("../../core/stages/tribal.js").TribalStage} TribalStage */
/** @typedef {import("../../core/stages/tribal.js").TribalEvent} TribalEvent */
/** @typedef {import("../3d/creature-cast.js").Part} Part */

/** The tool of each kind of work, a key of `weaponModel`. @type {Readonly<Record<string, string>>} */
export const TOOL_FOR = Object.freeze({ chop: "hatchet", pound: "pick", hammer: "mallet", hoe: "hoe", fish: "fishspear", craft: "chisel", stalk: "spear", guard: "spear", ready: "spear" });
/** How the people of each works go about it. @type {Readonly<Record<string, string>>} */
const WORK = Object.freeze({ gatherers: "gather", fishers: "fish", canoes: "fish", pen: "gather", workshop: "craft", watch: "peer", pickers: "pound", coppermine: "pound", ironmine: "pound", coalmine: "pound", oilwell: "craft", hunters: "stalk" });
/** Where in the loop the blow falls, and every how many seconds the simulation has one (`knock` in tribal-folk.js). @type {Readonly<Record<string, { beat: number, at: number }>>} */
const BLOWS = Object.freeze({ chop: { beat: 1.2, at: 0.6 }, pound: { beat: 1.5, at: 0.6 } });

/** Slower than this one stands, metres a second. */
const STILL = 0.12;
/** Colder and hungrier than this, and with less of its health than this, one shows it. */
const COLD = 0.09;
const HUNGRY = 0.14;
const HURT = 0.4;
/** How near one must be to take part in what happens, metres. */
const NEAR = 9;
/** Seconds one grieves, and a tribe is merry after a feast. */
const GRIEF = 13;
const FEAST = 34;
/** Seconds between two dances of a tribe that knows songs, and how long one lasts. */
const SINGS = Object.freeze([70, 150]);
const DANCE = 18;
/** What two do by the fire with nothing to do, the commonest most often. */
const COMPANY = Object.freeze(["joke", "joke", "joke", "groom", "groom", "slap", "hug", "wrestle", "gift"]);
/** And what two who work side by side stop for. */
const BREAK = Object.freeze(["joke", "joke", "slap", "slap", "groom", "gift"]);
/** Seconds two go on being wanted for something till both stand still. */
const WANTED = 7;

export class Acting {
  /** @param {TribalStage} stage */
  constructor(stage) {
    this.stage = stage;
    const n = stage.agents.capacity;
    this.rng = new Rng(`${stage.seed}/acting`);
    /** Who is in each slot, by id: another's feelings are not passed on. */
    this.ids = new Int32Array(n);
    /** What each has yet to act, once, and in how many seconds. @type {string[]} */
    this.next = new Array(n).fill("");
    this.soon = new Float64Array(n);
    /** What it goes on feeling, and for how much longer. @type {string[]} */
    this.mood = new Array(n).fill("");
    this.lasts = new Float64Array(n);
    /** What it does by the fire, for how much longer, and with whom (an id). @type {string[]} */
    this.idle = new Array(n).fill("");
    this.idles = new Float64Array(n);
    this.with = new Int32Array(n);
    /** Seconds a one-off still takes: nothing else is begun meanwhile. */
    this.busy = new Float64Array(n);
    /** What that is. @type {string[]} */
    this.last = new Array(n).fill("");
    /** Seconds each tribe is still merry, and until it sings again; and who drums (an id). */
    this.merry = stage.tribes.map(() => 0);
    this.sings = stage.tribes.map(() => this.rng.range(20, 60));
    this.drums = stage.tribes.map(() => 0);
    /** Whether blows can be kept in step: not when time runs faster than it is shown. */
    this.even = true;
    /** The part handed to the cast: one, filled in anew for each. @type {Part} */
    this.part = { does: "", once: "", eats: false, looks: null, beat: 0, at: 0 };
    this.at = { x: 0, y: 0, up: 0 };
    /**
     * Has two, by id, do something together (`CreatureCast.meet`): about how many seconds it takes them, or 0 if they cannot.
     * The page's to say. @type {(a: number, b: number, what: string) => number}
     */
    this.meet = () => 0;
    /** What two are to do as soon as both stand. @type {{ a: number, b: number, what: string, left: number }[]} */
    this.wants = [];
    /** Who struck each last (an id). */
    this.struck = new Int32Array(n);
  }

  /** Two do something with each other, if they can. @param {number} i @param {number} j @param {string} what @returns {boolean} */
  together(i, j, what) {
    const { agents: A } = this.stage;
    const takes = this.meet(A.id[i], A.id[j], what);
    if (!takes) return false;
    for (const k of [i, j]) {
      this.busy[k] = takes;
      this.idles[k] = takes + this.rng.range(0.6, 3);
      this.next[k] = this.idle[k] = "";
      this.with[k] = 0;
    }
    return true;
  }

  /**
   * Pairs of people near a place are to do something with each other, those nearest to each other first.
   * @param {number | undefined} a a tribe @param {number | undefined} b the same or another @param {{ x?: number, y?: number }} e @param {number} r metres
   * @param {number} most pairs @param {() => string} what @param {(i: number) => boolean} [is] who of the first tribe
   */
  pairs(a, b, e, r, most, what, is = () => true) {
    const { agents: A } = this.stage;
    /** @type {number[]} */
    const [first, second] = [[], []];
    this.about(a, e, r, (i) => A.growth[i] >= GROWN && is(i) && first.push(i));
    if (b === a) second.push(...first);
    else this.about(b, e, r, (i) => A.growth[i] >= GROWN && second.push(i));
    const taken = new Set(this.wants.flatMap((w) => [w.a, w.b]));
    for (const i of first) {
      if (most <= 0) return;
      if (taken.has(A.id[i])) continue;
      const far = (/** @type {number} */ k) => Math.hypot(A.x[k] - A.x[i], A.y[k] - A.y[i]);
      const j = second.filter((k) => k !== i && !taken.has(A.id[k])).sort((p, q) => far(p) - far(q))[0];
      if (j === undefined || far(j) > 5) continue;
      taken.add(A.id[i]).add(A.id[j]);
      this.wants.push({ a: A.id[i], b: A.id[j], what: what(), left: WANTED });
      most--;
    }
  }

  /** @param {number} i whether it is one of a tribe's people */
  person(i) {
    const A = this.stage.agents;
    return A.alive[i] === 1 && A.lineage[i] < WILD;
  }

  /** Whether it is with others at home with nothing to do. @param {number} i */
  free(i) {
    const { agents: A, folk: F } = this.stage;
    return A.speed[i] < STILL && !F.foe[i] && F.fleeing[i] <= 0 && !A.eating[i] && (F.task[i] === TASK.idle || F.task[i] === TASK.child);
  }

  /** Have one act something once, a little after. @param {number} i @param {string} what @param {number} [late] seconds at most */
  once(i, what, late = 0.7) {
    this.next[i] = what;
    this.soon[i] = this.rng.next() * late;
  }

  /** Have one go on feeling something. @param {number} i @param {string} what @param {number} seconds */
  feel(i, what, seconds) {
    this.mood[i] = what;
    this.lasts[i] = seconds * this.rng.range(0.7, 1.2);
  }

  /**
   * Everybody of a tribe near a place.
   * @param {number | undefined} tribe @param {{ x?: number, y?: number }} e @param {number} r metres @param {(i: number, d: number) => void} each
   */
  about(tribe, e, r, each) {
    const A = this.stage.agents;
    if (tribe === undefined || e.x === undefined || e.y === undefined) return;
    for (let i = 0; i < A.highWater; i++) {
      if (!this.person(i) || A.lineage[i] !== tribe) continue;
      const d = Math.hypot(A.x[i] - e.x, A.y[i] - e.y);
      if (d <= r) each(i, d);
    }
  }

  /** @param {number | undefined} tribe @param {number} seconds */
  cheerUp(tribe, seconds) {
    if (tribe !== undefined && tribe < WILD) this.merry[tribe] = Math.max(this.merry[tribe] ?? 0, seconds);
  }

  /** The chosen are told something, and show that they heard. @param {Iterable<number>} ids */
  heed(ids) {
    let n = 0;
    for (const id of ids) {
      const i = this.stage.slotOf(id);
      if (i >= 0 && n++ < 12) this.once(i, "heed", 0.25);
    }
  }

  /** What has happened, and who minds. @param {readonly TribalEvent[]} events */
  hear(events) {
    const { agents: A, folk: F, tribes } = this.stage;
    const { rng } = this;
    const grown = (/** @type {number} */ i) => A.growth[i] >= GROWN;
    for (const e of events) {
      const own = e.id ? this.stage.slotOf(e.id) : -1;
      switch (e.type) {
        case "built":
        case "mended":
          this.about(e.tribe, e, NEAR, (i, d) => (d < 4 || F.task[i] === TASK.build || rng.chance(0.4)) && this.once(i, rng.chance(0.7) ? "cheer" : "proud"));
          if (e.type === "built") this.cheerUp(e.tribe, 10);
          this.pairs(e.tribe, e.tribe, e, 6, 2, () => rng.pick(["slap", "slap", "hug"]), (i) => F.task[i] === TASK.build || this.free(i));
          break;
        case "born":
          this.about(e.tribe, e, NEAR, (i, d) => i !== own && this.once(i, d < 3 ? "hug" : rng.pick(["cheer", "wonder", "greet"]), 1.6));
          this.pairs(e.tribe, e.tribe, e, 6, 1, () => "hug", (i) => this.free(i));
          break;
        case "died":
          if (e.tribe === undefined || e.tribe >= WILD) break;
          this.about(e.tribe, e, 14, (i) => {
            this.idle[i] = "";
            if (F.foe[i] || F.arm[i]) return this.once(i, "rage");
            if (e.what !== "age") this.once(i, "startle", 0.3);
            this.feel(i, "grieve", GRIEF);
          });
          this.merry[e.tribe] = 0;
          // Those who fought them have won.
          if (e.what === "wounds" || e.what === "killed") for (const t of tribes) if (t.id !== e.tribe) this.about(t.id, e, 6, (i) => F.arm[i] && this.once(i, "cheer"));
          break;
        case "learned":
        case "heard":
          this.about(e.tribe, tribes[e.tribe ?? 0], 16, (i) => this.once(i, "wonder", 1.8));
          break;
        case "felled":
          this.about(e.tribe, e, 6, (i, d) => this.once(i, d < 2.5 ? (rng.chance(0.6) ? "cheer" : "proud") : "wonder", 1.2));
          break;
        case "alarm":
          this.about(e.tribe, tribes[e.tribe ?? 0], 40, (i) => (F.arm[i] ? this.once(i, "rage") : (this.once(i, "startle", 0.5), this.feel(i, "cower", 9))));
          this.merry[e.tribe ?? 0] = 0;
          break;
        case "beatenoff":
        case "drivenoff":
          this.about(e.tribe, tribes[e.tribe ?? 0], 45, (i) => ((this.mood[i] = ""), this.once(i, "cheer", 1.4)));
          this.about(e.other, e, 20, (i) => this.once(i, "rage"));
          this.cheerUp(e.tribe, 18);
          break;
        case "looted":
        case "robbed":
        case "captured":
        case "breached":
        case "razed":
          // Whoever got away with it is glad, and those who lost it are not. Of robbers the tribe is the one that was robbed.
          this.about(e.tribe, e, 24, (i) => grown(i) && this.once(i, rng.chance(0.7) ? "rage" : "startle"));
          this.about(e.other, e, 24, (i) => this.once(i, "cheer"));
          break;
        case "given":
          this.about(e.tribe, e, 12, (i) => F.party[i] && this.once(i, "bow", 0.5));
          this.about(e.other, e, 10, (i) => grown(i) && this.once(i, rng.chance(0.5) ? "cheer" : "bow", 1.5));
          this.pairs(e.tribe, e.other, e, 10, 1, () => "gift", (i) => F.party[i] > 0);
          break;
        case "dealt":
        case "routed":
          for (const t of [e.tribe, e.other]) this.about(t, e, 7, (i) => grown(i) && (F.party[i] || this.free(i)) && this.once(i, rng.chance(0.5) ? "bow" : "greet", 1));
          this.pairs(e.tribe, e.other, e, 9, 1, () => rng.pick(["slap", "gift"]));
          break;
        case "refused":
        case "dull":
          this.about(e.tribe, e, 12, (i) => F.party[i] && this.once(i, "shrug", 0.8));
          break;
        case "asks":
          this.about(e.other, e, 14, (i) => F.party[i] && this.once(i, "greet"));
          this.about(e.tribe, e, 12, (i) => this.free(i) && this.once(i, "greet", 1.5));
          break;
        case "feasted":
          for (const t of [e.tribe, e.other]) {
            this.about(t, e, 16, (i) => this.once(i, "cheer", 1.5));
            this.cheerUp(t, FEAST);
          }
          this.pairs(e.tribe, e.other, e, 14, 3, () => rng.pick(["hug", "twirl", "slap", "gift"]));
          break;
        case "joined":
          this.about(e.tribe, e, 30, (i) => this.once(i, "hug", 2));
          this.pairs(e.tribe, e.tribe, e, 30, 5, () => rng.pick(["hug", "hug", "slap"]));
          this.cheerUp(e.tribe, 20);
          break;
        case "split":
          this.about(e.tribe, tribes[e.tribe ?? 0], 16, (i) => this.feel(i, "grieve", 6));
          break;
        case "quarrels":
          this.about(e.tribe, tribes[e.tribe ?? 0], 10, (i) => this.free(i) && this.once(i, "rage", 4));
          this.pairs(e.tribe, e.tribe, tribes[e.tribe ?? 0], 10, 1, () => rng.pick(["standoff", "standoff", "wrestle"]), (i) => this.free(i));
          break;
        case "home":
          this.about(e.tribe, e, 10, (i) => F.party[i] || F.arm[i] ? this.once(i, e.n ? "cheer" : "shrug") : this.free(i) && this.once(i, "greet"));
          this.pairs(e.tribe, e.tribe, e, 10, 2, () => rng.pick(["hug", "slap"]), (i) => F.party[i] > 0 || this.free(i));
          break;
        case "scouted":
        case "spent":
        case "unmended":
          this.about(e.tribe, e, 6, (i) => grown(i) && this.once(i, "shrug"));
          break;
        case "armed":
          if (own >= 0) this.once(own, "proud");
          break;
        case "flees":
          if (own >= 0) this.once(own, "startle", 0.05);
          break;
        case "blow":
        case "throw": {
          const j = e.other ? this.stage.slotOf(e.other) : -1;
          if (j >= 0) this.struck[j] = e.id ?? 0;
          break;
        }
      }
    }
  }

  /** Time goes on, as it is shown. @param {number} dt seconds */
  step(dt) {
    if (dt <= 0) return;
    const { agents: A, tribes } = this.stage;
    // Bands that split off come after the first.
    while (this.merry.length < tribes.length) {
      this.merry.push(0);
      this.sings.push(this.rng.range(30, 90));
      this.drums.push(0);
    }
    for (const t of tribes) {
      this.merry[t.id] = Math.max(0, this.merry[t.id] - dt);
      if (!t.lore.has("song") || t.alarm > 0) continue;
      if ((this.sings[t.id] -= dt) > 0) continue;
      this.sings[t.id] = this.rng.range(SINGS[0], SINGS[1]);
      // Nobody sings with an empty stomach.
      if (t.goods.food > t.people * 0.5) this.cheerUp(t.id, DANCE);
    }
    for (const w of this.wants) {
      w.left -= dt;
      const [i, j] = [this.stage.slotOf(w.a), this.stage.slotOf(w.b)];
      if (i < 0 || j < 0) w.left = 0;
      else if (A.speed[i] < STILL && A.speed[j] < STILL && this.together(i, j, w.what)) w.left = 0;
    }
    this.wants = this.wants.filter((w) => w.left > 0);
    for (let i = 0; i < A.highWater; i++) {
      if (!this.person(i)) continue;
      if (this.ids[i] !== A.id[i]) {
        this.ids[i] = A.id[i];
        this.next[i] = this.mood[i] = this.idle[i] = "";
        this.busy[i] = this.lasts[i] = this.with[i] = this.struck[i] = 0;
        this.idles[i] = this.rng.next() * 3;
      }
      this.soon[i] -= dt;
      this.busy[i] -= dt;
      if ((this.lasts[i] -= dt) <= 0) this.mood[i] = "";
      this.idles[i] -= dt;
      const { folk: F } = this.stage;
      // Whoever is by goes to one that mourns, and it is the better for it.
      if (this.mood[i] === "grieve" && this.busy[i] <= 0 && this.lasts[i] > 3 && this.rng.chance(0.25 * dt) && this.free(i)) {
        const j = this.near(i, 4, (k) => this.free(k));
        if (j >= 0 && this.together(j, i, "comfort")) this.lasts[i] = Math.min(this.lasts[i], this.busy[i] * 0.8);
      }
      if (F.task[i] === TASK.work && A.speed[i] < STILL && !this.mood[i]) {
        // At work it straightens up now and then, and has a word with whoever works beside it.
        this.idle[i] = "";
        if (this.idles[i] <= 0) this.rests(i);
      } else if (!this.free(i)) {
        this.idle[i] = "";
        this.with[i] = 0;
        this.idles[i] = Math.min(this.idles[i], 0.4 + this.rng.next());
      } else if (this.idles[i] <= 0) this.pass(i);
    }
  }

  /** A moment off from work. @param {number} i */
  rests(i) {
    const { agents: A, folk: F } = this.stage;
    const { rng } = this;
    this.with[i] = 0;
    this.idles[i] = rng.range(11, 26);
    if (this.next[i] || this.busy[i] > 0 || F.cold[i] > COLD || F.fed[i] < HUNGRY) return;
    const j = this.near(i, 3.5, (k) => F.task[k] === TASK.work && A.speed[k] < STILL);
    if (j < 0) return this.once(i, rng.pick(["yawn", "proud", "yawn", "wonder"]), 0.1);
    if (rng.chance(0.55) && this.together(i, j, rng.pick(BREAK))) {
      for (const k of [i, j]) this.idles[k] = this.busy[k] + rng.range(12, 26);
      return;
    }
    this.with[i] = A.id[j];
    this.with[j] = A.id[i];
    this.once(i, rng.pick(["talk", "laugh", "greet"]), 0.1);
    this.next[j] = rng.pick(["laugh", "listen", "shrug", "greet"]);
    this.soon[j] = 1.4;
    this.idles[j] = rng.range(11, 26);
  }

  /** The nearest grown one (or `any`) of its own people of whom something is so, and who is not in the middle of anything, or -1. @param {number} i @param {number} r metres @param {(k: number) => boolean} is @param {boolean} [any] */
  near(i, r, is, any = false) {
    const { agents: A } = this.stage;
    let best = -1;
    for (let k = 0; k < A.highWater; k++) {
      if (k === i || !this.person(k) || A.lineage[k] !== A.lineage[i] || (!any && A.growth[k] < GROWN) || this.busy[k] > 0 || this.next[k] || !is(k)) continue;
      const d = Math.hypot(A.x[k] - A.x[i], A.y[k] - A.y[i]);
      if (d < r) [r, best] = [d, k];
    }
    return best;
  }

  /** Something to do by the fire: sit, talk to whoever is near, dance when all are merry; children play. @param {number} i */
  pass(i) {
    const { agents: A, folk: F } = this.stage;
    const { rng } = this;
    const t = A.lineage[i];
    this.idle[i] = "";
    this.with[i] = 0;
    if (this.mood[i] || this.next[i] || this.busy[i] > 0 || F.cold[i] > COLD || F.fed[i] < HUNGRY) {
      this.idles[i] = 1;
      return;
    }
    if (this.merry[t] > 2) {
      const d = this.stage.slotOf(this.drums[t]);
      const drummed = d >= 0 && this.free(d) && this.idle[d] === "drum";
      const child = A.growth[i] < GROWN;
      const by = drummed && rng.chance(0.35) ? this.near(i, 3.2, (k) => this.free(k) && this.idle[k] !== "drum") : -1;
      if (by >= 0 && this.together(i, by, rng.pick(["twirl", "twirl", "slap", "hug"]))) return;
      this.idle[i] = !drummed && !child ? "drum" : rng.chance(0.72) ? "dance" : "clap";
      if (this.idle[i] === "drum") this.drums[t] = A.id[i];
      this.idles[i] = Math.min(this.merry[t], rng.range(6, 14));
      return;
    }
    if (A.growth[i] < GROWN) {
      const by = rng.chance(0.55) ? this.near(i, 3.2, (k) => this.free(k), true) : -1;
      if (by >= 0 && this.together(i, by, A.growth[by] < GROWN ? rng.pick(["pounce", "wrestle", "pounce", "twirl"]) : rng.pick(["pounce", "hug", "joke"]))) return;
      if (rng.chance(0.6)) this.once(i, "play", 0.1);
      else if (rng.chance(0.5)) this.idle[i] = "sit";
      this.idles[i] = rng.range(3.5, 7);
      return;
    }
    const roll = rng.next();
    const j = roll < 0.62 ? this.near(i, 3.2, (k) => this.free(k)) : -1;
    if (j >= 0 && rng.chance(0.62) && this.together(i, j, rng.pick(COMPANY))) return;
    if (j >= 0) {
      // One tells, the other listens, and has something to say to it.
      this.with[i] = A.id[j];
      this.with[j] = A.id[i];
      this.once(i, "talk", 0.05);
      this.next[j] = "listen";
      this.soon[j] = 0.3;
      this.idles[i] = rng.range(4, 5.5);
      this.idles[j] = 3.6;
      this.idle[j] = "reply";
    } else if (roll < 0.82) {
      this.idle[i] = "sit";
      this.idles[i] = rng.range(8, 22);
    } else {
      this.once(i, rng.pick(["yawn", "yawn", "shrug", "proud", "greet"]), 0.1);
      this.idles[i] = rng.range(4, 8);
    }
  }

  /** The slots of those who drum now. @returns {number[]} */
  drummers() {
    return this.drums.map((id) => (id ? this.stage.slotOf(id) : -1)).filter((i) => i >= 0 && this.idle[i] === "drum" && this.doesOf(i) === "drum");
  }

  /** What one has in hand to work with, "" for nothing: only at the work itself. @param {number} i */
  toolOf(i) {
    const { folk: F } = this.stage;
    if (!this.person(i)) return "";
    const does = this.doesOf(i);
    // Hunters have their spears with them all the way.
    if (F.task[i] === TASK.hunt && F.amount[i] < 0.4 && !this.stage.agents.eating[i]) return this.stage.tribes[this.stage.agents.lineage[i]].lore.has("spears") ? "spear" : "club";
    return does === "guard" || does === "ready" ? "" : (TOOL_FOR[does] ?? "");
  }

  /** What one goes on with now, "" for nothing in particular. @param {number} i @returns {string} */
  doesOf(i) {
    const { agents: A, folk: F, woods, byId } = this.stage;
    const still = A.speed[i] < STILL;
    const child = A.growth[i] < GROWN;
    if (F.fleeing[i] > 0) return still ? "cower" : "flee";
    if (F.foe[i] || F.storm[i]) return still || A.goalId[i] ? "ready" : "";
    const mood = this.mood[i];
    if (mood === "cower") return still ? "cower" : "flee";
    const task = F.task[i];
    if (!still) {
      if (F.amount[i] >= 0.4) return "haul";
      if (A.health[i] < A.toughness[i] * HURT) return "limp";
      if (task === TASK.hunt && A.goalId[i]) return "stalk";
      if (child && A.id[i] % 3) return "skip";
      return "";
    }
    if (mood) return mood;
    if (task === TASK.build || task === TASK.work) {
      const tree = F.tree[i] ? woods.trees[F.tree[i] - 1] : null;
      if (tree && (F.chops[i] || task === TASK.build || byId.get(F.job[i])?.kind === "woodcutters") && (stands(tree) || lying(tree))) return stands(tree) ? "chop" : "pound";
      if (task === TASK.build) return "hammer";
      const b = byId.get(F.job[i]);
      if (!b || A.eating[i] === 0 && b.kind === "woodcutters") return "";
      if (b.kind === "field") return this.stage.season.k === 0 ? (A.id[i] % 2 ? "sow" : "hoe") : this.stage.season.k === 1 ? "hoe" : "gather";
      return WORK[b.kind] ?? "gather";
    }
    if (task === TASK.hunt) return A.eating[i] ? "gather" : A.goalId[i] ? "stalk" : "";
    if (task === TASK.eat) return "";
    if (F.cold[i] > COLD) return "shiver";
    if (F.fed[i] < HUNGRY) return "hunger";
    if (A.health[i] < A.toughness[i] * HURT) return "limp";
    if (task === TASK.guard || (task === TASK.stand && F.arm[i])) return "guard";
    if (task === TASK.scout) return "peer";
    const idle = this.idle[i];
    return idle === "reply" ? "" : idle;
  }

  /** How high one leaps now, a share of its length: for those who are drawn plain (`CreatureCrowd.leapOf`), who have no other way to show anything. @param {number} i @param {number} time seconds */
  leapOf(i, time) {
    if (!this.person(i)) return 0;
    if (this.next[i] && this.soon[i] <= 0) {
      [this.last[i], this.next[i], this.busy[i]] = [this.next[i], "", 2.2];
    }
    const joy = this.busy[i] > 0.4 && (this.last[i] === "cheer" || this.last[i] === "wonder" || this.last[i] === "rage");
    const dances = this.idle[i] === "dance" && this.free(i);
    return joy ? 0.4 * Math.abs(Math.sin(time * 5 + i)) : dances ? 0.14 * Math.abs(Math.sin(time * 2 * Math.PI)) : 0;
  }

  /** What one acts this frame. @param {number} i @returns {Part | null} */
  partOf(i) {
    if (!this.person(i)) return null;
    const { agents: A, folk: F } = this.stage;
    const { part } = this;
    part.does = this.doesOf(i);
    part.eats = F.task[i] === TASK.eat || (part.does === "" && A.eating[i] > 0);
    part.once = "";
    part.looks = null;
    if (this.next[i] && this.soon[i] <= 0) {
      part.once = this.next[i];
      this.busy[i] = 2.2;
      this.last[i] = part.once;
      this.next[i] = "";
      // The one who listened laughs, or does not know what to say.
      if (part.once === "listen" && this.idle[i] === "reply") {
        this.next[i] = this.rng.pick(["laugh", "laugh", "shrug", "talk", "wonder", "hug"]);
        this.soon[i] = 2.4;
      }
    }
    const j = this.with[i] ? this.stage.slotOf(this.with[i]) : -1;
    if (j >= 0) {
      this.at.x = A.x[j];
      this.at.y = A.y[j];
      this.at.up = 0.6 * A.tall[j] * A.size[j];
      part.looks = this.at;
    }
    const blow = this.even ? BLOWS[part.does] : undefined;
    part.beat = blow?.beat ?? 0;
    // `swing` counts down to the next blow.
    if (blow) part.at = blow.at - Math.max(0, F.swing[i]) / blow.beat;
    return part;
  }
}
