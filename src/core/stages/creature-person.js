// @ts-check
// What a person's creature goes through that no wild one keeps count of: which hunters have noticed it and when it has got
// away from them, the food it has come across, and the deeds its life is remembered for (creature-steps.js). It reads the
// stage and changes nothing in it.

import { DO } from "./creature-agents.js";
import { FRUIT } from "./creature-forage.js";
import { KIN2, notices, sightOf, strength } from "./creature-mind.js";
import { SHOW_RANGE } from "./creature-company.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */
/** @typedef {import("./creature.js").CreatureEvent} CreatureEvent */

/** How a hunter stands towards one: it has not noticed, it has, it is creeping up, it is coming. */
export const AWARE = Object.freeze({ unaware: 0, noticed: 1, stalks: 2, chases: 3 });
/** How far off a creature that could kill one is told of, metres. */
const TOLD = 38;
/** How surely it would have to win to be a danger, and how much of its food must be meat. */
const BEATS = 0.5;
const EATS = 0.25;
/** Seconds hunted before getting away counts, and seconds without a hunter after which one has. */
const HUNTED = 1;
const CLEAR = 3.5;
/** How near a fruit plant is seen, metres. */
const SEES_FRUIT = 14;
/** Seconds between looks. */
const EVERY = 0.4;

/** Whether one creature is a danger to another: it eats meat and would win. @param {CreatureStage} s @param {number} j @param {number} i */
export function isDanger(s, j, i) {
  const A = s.agents;
  return A.meat[j] * A.taste[j] > EATS && A.growth[j] > 0.4 && A.unlike(i, j) >= KIN2 && strength(A, j, i) > BEATS;
}

/** How one creature stands towards another (`AWARE`), by the senses it lives by. @param {CreatureStage} s @param {number} j whose @param {number} i towards whom */
export function awareOf(s, j, i) {
  const A = s.agents;
  if (A.goalId[j] === A.id[i]) {
    if (A.doing[j] === DO.chase || A.doing[j] === DO.defend) return AWARE.chases;
    if (A.doing[j] === DO.stalk) return AWARE.stalks;
  }
  const [dx, dy] = [A.x[i] - A.x[j], A.y[i] - A.y[j]];
  return notices(A, j, i, dx, dy, Math.hypot(dx, dy) + 1e-6, sightOf(A, j)) ? AWARE.noticed : AWARE.unaware;
}

/**
 * The creatures about one that could kill it, the most pressing first.
 * @param {CreatureStage} s @param {number} i
 * @returns {{ at: number, far: number, aware: number }[]}
 */
export function dangersTo(s, i) {
  const A = s.agents;
  const out = [];
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i) continue;
    const far = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]);
    const after = A.goalId[j] === A.id[i] && (A.doing[j] === DO.chase || A.doing[j] === DO.stalk);
    if (far > TOLD || !(after || isDanger(s, j, i))) continue;
    out.push({ at: j, far, aware: awareOf(s, j, i) });
  }
  return out.sort((a, b) => b.aware - a.aware || a.far - b.far);
}

export class Person {
  constructor() {
    /** Who it is now, to begin afresh with another. */
    this.id = 0;
    this.wait = 0;
    /** Seconds it has been hunted, and since it last was. */
    this.hunted = 0;
    this.clear = 0;
    /** Fruit plants its line has come across: kept from one life to the next. @type {Set<number>} */
    this.found = new Set();
    /** Those it has eaten of in this life. @type {Set<number>} */
    this.eaten = new Set();
    /** Seconds to when it is seen whether a display worked, 0 for none. */
    this.showed = 0;
  }

  /** @param {CreatureStage} s @param {CreatureEvent} e */
  hear(s, e) {
    const me = s.playerId;
    if (!me) return;
    const { lived } = s;
    if (e.type === "hold" && e.id === me) lived.add("held");
    else if (e.type === "use" && e.id === me) lived.add("used");
    else if (e.type === "learn") lived.add("met");
    else if (e.type === "mingle" && (e.id === me || e.mate === me)) lived.add("company");
    else if (e.type === "follow" && e.leader === me) lived.add("led");
    else if (e.type === "show" && e.id === me) this.showed = 0.8;
    else if (e.type === "death" && e.by === me) lived.add("hunted");
    else if (e.type === "fed" && e.id === me) lived.add("fed");
  }

  /** @param {CreatureStage} s @param {number} dt */
  tick(s, dt) {
    const i = s.person;
    if (i < 0 || !s.agents.alive[i]) return;
    const { agents: A, food: { forage: F }, lived } = s;
    if (this.id !== A.id[i]) {
      this.id = A.id[i];
      this.hunted = this.clear = this.showed = 0;
      this.eaten.clear();
    }
    let chased = false;
    for (let j = 0; j < A.highWater && !chased; j++) chased = !!A.alive[j] && A.goalId[j] === A.id[i] && A.doing[j] === DO.chase;
    if (chased) [this.hunted, this.clear] = [this.hunted + dt, 0];
    else if (this.hunted > 0 && (this.clear += dt) > CLEAR) {
      if (this.hunted > HUNTED) {
        lived.add("escaped");
        s.tell({ type: "escaped", id: A.id[i], x: A.x[i], y: A.y[i] });
      }
      this.hunted = this.clear = 0;
    }
    if (this.showed > 0 && (this.showed -= dt) <= 0) {
      for (let j = 0; j < A.highWater; j++) if (A.alive[j] && A.doing[j] === DO.flee && Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) < SHOW_RANGE && A.unlike(i, j) >= KIN2) {
        lived.add("drove");
        break;
      }
    }
    if (!F) return;
    if (A.eating[i] && A.fare[i] === 2) {
      const k = s.fruitBy(i);
      if (k >= 0 && !this.eaten.has(k)) this.eaten.add(k), lived.add("fruit");
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    for (let k = 0; k < F.count; k++) if (F.on[k] + F.down[k] >= FRUIT && Math.hypot(F.x[k] - A.x[i], F.y[k] - A.y[i]) < SEES_FRUIT) this.found.add(k);
  }
}
