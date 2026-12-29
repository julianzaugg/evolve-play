// @ts-check
// Sticks and stones (the user, 2026-12-29: creatures come by degrees to hold and use tools, as the Tribal stage needs). They
// lie about the patch, sticks under trees and stones in the open. A body that grasps (`canGrasp`; jaws never count), with
// wits enough, takes one up in its hands and does with it what it could not do alone:
//
// - a stick knocks down fruit that hangs out of reach, and makes a blow land harder;
// - a stone cracks bones for their marrow, which no jaw here opens, and can be thrown at what comes too near.
//
// A stick breaks after so many uses, a stone thrown lies where it fell. The same rule for every line, though only a person's
// creature seeks them out as yet.

import { TISSUE } from "./creature-agents.js";
import { FALLS, FRUIT } from "./creature-forage.js";
import { remember } from "./creature-company.js";
import { KIN2 } from "./creature-mind.js";
import { THRESHOLDS } from "./creature-steps.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */

/** What a thing is, and what a creature has in its hands. */
export const TOOL = Object.freeze({ none: 0, stick: 1, stone: 2 });
/** What the drawing calls each. */
export const TOOL_NAMES = Object.freeze(["", "stick", "stone"]);
/** How many of each lie about. */
const STICKS = 30;
const STONES = 30;
/** Uses before a stick breaks. */
const LASTS = 14;
/** How near one must be to take a thing up, to knock at a tree and to get at bones, metres past its own radius. */
const REACHES = 1.1;
const KNOCKS = 1.9;
const CRACKS = 1.2;
/** Fruits a knock brings down, seconds between uses, and the breath one takes. */
const FALL = 3;
const USE_WAIT = 0.9;
const USE_BREATH = 0.04;
/** Share of a dead body's worth that is marrow. */
const MARROW = 0.16;
/** How far a stone is thrown, metres, how far aside of its face, radians, and what it does to one of the thrower's own weight, a share of its health. */
const THROWN = 11;
const ASIDE = 0.9;
const HURTS = 0.16;
/** Breath it knocks out of what it hits: a hunter so hit is the sooner spent. */
const WINDS = 0.3;
/** How much harder a blow is with a stick, and with a stone. */
export const HARDER = Object.freeze([1, 1.35, 1.2]);
/** Seconds until another stick or stone turns up for one that is gone. */
const TURNS_UP = 45;

/** Whether a creature is able to use a tool: hands, and wits. @param {CreatureStage} s @param {number} i */
export const canUse = (s, i) => s.agents.handy[i] === 1 && s.agents.wits[i] >= THRESHOLDS[3] && s.agents.growth[i] > 0.5;

/** @param {import("./creature-ground.js").Ground} ground @param {import("../rng.js").Rng} rng its own stream */
export function createThings(ground, rng) {
  const n = STICKS + STONES;
  const half = ground.size / 2;
  const T = {
    count: n,
    /** `TOOL`, 0 while it is in somebody's hands or not there. */
    kind: new Uint8Array(n),
    x: new Float64Array(n),
    y: new Float64Array(n),
    turn: new Float64Array(n),
    /** Seconds until one takes the place of what is gone. */
    gone: new Float64Array(n),
    /** What slot a thing of a kind comes back to. */
    was: Uint8Array.from({ length: n }, (_, k) => (k < STICKS ? TOOL.stick : TOOL.stone)),
  };
  /** @param {number} k */
  const lay = (k) => {
    const { solids } = ground;
    for (let t = 0; t < 40; t++) {
      let [x, y] = [0, 0];
      const by = rng.int(0, Math.max(1, solids.count));
      if (T.was[k] === TOOL.stick && solids.count && t < 30 && solids.plant[by] !== -1) {
        // Fallen from what stands there.
        const a = rng.next() * Math.PI * 2;
        const d = Math.max(0, solids.radius[by]) + rng.range(0.6, 2.6);
        [x, y] = [solids.x[by] + Math.cos(a) * d, solids.y[by] + Math.sin(a) * d];
      } else {
        const a = rng.next() * Math.PI * 2;
        const d = Math.sqrt(rng.next()) * (ground.radius - 6);
        [x, y] = [half + Math.cos(a) * d, half + Math.sin(a) * d];
      }
      if (Math.hypot(x - half, y - half) > ground.radius - 4 || !ground.isOpen(x, y)) continue;
      T.x[k] = x;
      T.y[k] = y;
      T.turn[k] = rng.next() * Math.PI * 2;
      T.kind[k] = T.was[k];
      return;
    }
  };
  for (let k = 0; k < n; k++) lay(k);
  return {
    ...T,
    /** The nearest thing lying within a distance, or -1. @param {number} x @param {number} y @param {number} within @param {number} [kind] only of this kind */
    near(x, y, within, kind = 0) {
      let best = -1;
      let least = within;
      for (let k = 0; k < n; k++) {
        if (!T.kind[k] || (kind && T.kind[k] !== kind)) continue;
        const d = Math.hypot(T.x[k] - x, T.y[k] - y);
        if (d < least) [least, best] = [d, k];
      }
      return best;
    },
    /** Set one down. @param {number} kind @param {number} x @param {number} y @param {number} turn */
    drop(kind, x, y, turn) {
      for (let k = 0; k < n; k++) {
        if (T.kind[k] || T.was[k] !== kind) continue;
        T.kind[k] = kind;
        T.x[k] = x;
        T.y[k] = y;
        T.turn[k] = turn;
        T.gone[k] = 0;
        return;
      }
    },
    /** One that broke comes back elsewhere, in time. @param {number} kind */
    lose(kind) {
      for (let k = 0; k < n; k++) if (!T.kind[k] && T.was[k] === kind && !T.gone[k]) return void (T.gone[k] = TURNS_UP);
    },
    /** @param {number} dt */
    tick(dt) {
      for (let k = 0; k < n; k++) if (T.gone[k] > 0 && (T.gone[k] -= dt) <= 0) (T.gone[k] = 0), lay(k);
    },
  };
}
/** @typedef {ReturnType<typeof createThings>} Things */

/** The thing a creature could take up where it stands, or -1. @param {CreatureStage} s @param {number} i */
export const thingInReach = (s, i) => (s.agents.tool[i] || s.agents.holds[i] || !canUse(s, i) ? -1 : s.things.near(s.agents.x[i], s.agents.y[i], REACHES + s.agents.radius[i]));

/** Take up what lies there. @param {CreatureStage} s @param {number} i @returns {boolean} */
export function takeUp(s, i) {
  const A = s.agents;
  const k = thingInReach(s, i);
  if (k < 0) return false;
  A.tool[i] = s.things.kind[k];
  A.uses[i] = 0;
  s.things.kind[k] = 0;
  s.tell({ type: "take", id: A.id[i], tool: A.tool[i], x: A.x[i], y: A.y[i] });
  return true;
}

/** Set down what it has in its hands. @param {CreatureStage} s @param {number} i */
export function putDown(s, i) {
  const A = s.agents;
  if (!A.tool[i]) return;
  s.things.drop(A.tool[i], A.x[i] + Math.cos(A.heading[i]) * A.radius[i], A.y[i] + Math.sin(A.heading[i]) * A.radius[i], A.heading[i] + 1.2);
  A.tool[i] = 0;
}

/** Bones a stone would open, within reach, or -1. @param {CreatureStage} s @param {number} i */
export function bonesInReach(s, i) {
  const { agents: A, carcasses: C } = s;
  let best = -1;
  let least = CRACKS + A.radius[i];
  for (let c = 0; c < C.capacity; c++) {
    if (!C.id[c] || C.energy[c] > 0 || C.cracked[c]) continue;
    const d = Math.hypot(C.x[c] - A.x[i], C.y[c] - A.y[i]) - C.length[c] * 0.5;
    if (d < least) [least, best] = [d, c];
  }
  return best;
}

/** Whom a stone would be thrown at: the nearest of another kind before its face, or -1. @param {CreatureStage} s @param {number} i */
export function targetOf(s, i) {
  const A = s.agents;
  let best = -1;
  let least = THROWN;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i || A.unlike(i, j) < KIN2) continue;
    const [dx, dy] = [A.x[j] - A.x[i], A.y[j] - A.y[i]];
    const d = Math.hypot(dx, dy);
    const off = Math.atan2(dy, dx) - A.heading[i];
    if (d < least && Math.abs(off - Math.PI * 2 * Math.round(off / (Math.PI * 2))) < ASIDE) [least, best] = [d, j];
  }
  return best;
}

/** The tree a stick would reach, with fruit on it, or -1. @param {CreatureStage} s @param {number} i */
export function treeInReach(s, i) {
  const { agents: A, food: { forage: F } } = s;
  if (!F) return -1;
  let best = -1;
  let least = KNOCKS + A.radius[i];
  for (let k = 0; k < F.count; k++) {
    if (!F.tall[k] || F.on[k] < FRUIT) continue;
    const d = Math.hypot(F.x[k] - A.x[i], F.y[k] - A.y[i]);
    if (d < least) [least, best] = [d, k];
  }
  return best;
}

/**
 * What a creature would do with what it has in its hands, where it stands.
 * @param {CreatureStage} s @param {number} i
 * @returns {{ does: "" | "knock" | "crack" | "throw", at: number }}
 */
export function useOf(s, i) {
  const A = s.agents;
  if (A.tool[i] === TOOL.stick) {
    const k = treeInReach(s, i);
    if (k >= 0) return { does: "knock", at: k };
  } else if (A.tool[i] === TOOL.stone) {
    const c = bonesInReach(s, i);
    if (c >= 0) return { does: "crack", at: c };
    const j = targetOf(s, i);
    if (j >= 0) return { does: "throw", at: j };
  }
  return { does: "", at: -1 };
}

/** Use what it has in its hands. @param {CreatureStage} s @param {number} i @returns {string} what it did, or "" */
export function use(s, i) {
  const { agents: A, carcasses: C } = s;
  if (!A.tool[i] || A.biteWait[i] > 0 || A.aloft[i]) return "";
  const { does, at } = useOf(s, i);
  if (!does) return "";
  A.biteWait[i] = USE_WAIT;
  A.bites[i]++;
  A.breath[i] = Math.max(0, A.breath[i] - USE_BREATH);
  let [x, y] = [A.x[i], A.y[i]];
  if (does === "knock") {
    const F = /** @type {import("./creature-forage.js").Forage} */ (s.food.forage);
    F.knock(at, FALL);
    [x, y] = [F.x[at], F.y[at]];
    if (++A.uses[i] >= LASTS) {
      A.tool[i] = 0;
      s.things.lose(TOOL.stick);
      s.tell({ type: "broke", id: A.id[i], x: A.x[i], y: A.y[i] });
    }
  } else if (does === "crack") {
    C.cracked[at] = 1;
    [x, y] = [C.x[at], C.y[at]];
    // Marrow feeds any body: it is fat, and soft.
    A.energy[i] = Math.min(A.store[i], A.energy[i] + C.mass[at] * TISSUE * MARROW);
    A.eating[i] = 1;
  } else {
    A.tool[i] = 0;
    [x, y] = [A.x[at], A.y[at]];
    const hurt = A.toughness[at] * HURTS * Math.min(2, A.mass[i] / A.mass[at]) * (1 - 0.6 * A.defence[at]);
    A.health[at] -= hurt;
    A.breath[at] = Math.max(0, A.breath[at] - WINDS);
    A.wounds[at]++;
    A.biterId[at] = A.id[i];
    A.sinceBitten[at] = 0;
    A.nextThought[at] = 0;
    remember(s, at, i);
    s.things.drop(TOOL.stone, x + 0.4, y + 0.3, 0);
  }
  s.tell({ type: "use", id: A.id[i], does, x, y });
  if (does === "throw" && A.health[at] <= 0) s.die(at, 1);
  return does;
}
export { FALLS };
