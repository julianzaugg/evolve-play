// @ts-check
// Taking hold (docs/design/creature-stage.md, "Taking hold"): a creature may hold one thing, a carcass or another creature,
// with its hands if it has any, which leaves its mouth free, or else in its jaws. What is light enough for its grip it carries;
// a heavier carcass it drags; a heavier creature it hangs on to, and each pulls the other by its weight. What is alive
// struggles, both tire, and the grip slips sooner the more the one held has left to fight with. The same for every line.
//
// Allocates nothing.

import { DO, TISSUE } from "./creature-agents.js";
import { remember } from "./creature-company.js";
import { KIN2 } from "./creature-mind.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */
/** @typedef {import("./creature-agents.js").CreatureStore} CreatureStore */

/** What a creature holds. */
export const HOLDS = Object.freeze({ nothing: 0, carcass: 1, creature: 2 });

/** Share of a dead body that is bone, and stays when it is eaten. */
const BONY = 0.25;
/** How many times its own weight a creature can just about drag. */
const PULL = 2.4;
/** What of its pace a creature keeps while it hangs on to one too big to lift. */
const HANGING = 0.7;
/** How hard a body fights a grip, a share of its weight, out of breath and fresh. */
const STRUGGLE = 0.36;
const SPENT = 0.25;
/** The same taken unawares, and one that does not try. */
const UNAWARE = 0.45;
const LIMP = 0.35;
/** How often a grip slips against an even struggle would be half of this, a second. */
const SLIPS = 0.6;
/** Breath a second that a grip takes of both, by how much the other gives them to do. */
const HOLDER_TIRES = 0.16;
const HELD_TIRES = 0.22;
/** Seconds between tries, and the breath a missed one takes. */
const GRAB_WAIT = 1.2;
const MISS_COST = 0.05;
/** How near a creature must be, skin to skin, and a carcass, metres. */
const TOUCH = 0.5;
const STOOP = 0.6;

/** How strongly a creature holds, kilograms. @param {CreatureStore} A @param {number} i */
export const gripOf = (A, i) => A.grip[i] * A.mass[i] * (0.4 + 0.6 * A.breath[i]);

/** What a carcass weighs now, kilograms. @param {CreatureStage["carcasses"]} C @param {number} c */
export const weightOf = (C, c) => C.mass[c] * (BONY + (1 - BONY) * (C.full[c] > 0 ? C.energy[c] / C.full[c] : 0));

/** Whether a creature can lift a carcass, drag it, or not move it at all. @param {CreatureStage} s @param {number} i @param {number} c @returns {"lift" | "drag" | "heavy"} */
export function canMove(s, i, c) {
  const { agents: A, carcasses: C } = s;
  const w = weightOf(C, c);
  return w <= A.grip[i] * A.mass[i] ? "lift" : w < PULL * 0.9 * A.mass[i] ? "drag" : "heavy";
}

/** Whether its mouth is taken up by what it holds. @param {CreatureStore} A @param {number} i */
export const mouthFull = (A, i) => A.holds[i] !== HOLDS.nothing && !A.handy[i];

/** Whether it hangs on to a creature too big for it to lift. @param {CreatureStore} A @param {number} i */
export const hangs = (A, i) => A.holds[i] === HOLDS.creature && !A.lifts[i];

/** The carcass a creature holds, or else the nearest it can reach, or -1. @param {CreatureStage} s @param {number} i */
export function carcassInReach(s, i) {
  const { agents: A, carcasses: C } = s;
  if (A.holds[i] === HOLDS.carcass) return A.held[i];
  let best = -1;
  let near = Infinity;
  for (let c = 0; c < C.capacity; c++) {
    if (C.energy[c] <= 0) continue;
    const d = Math.hypot(C.x[c] - A.x[i], C.y[c] - A.y[i]) - C.length[c] * 0.5 - A.radius[i];
    if (d < STOOP && d < near) [near, best] = [d, c];
  }
  return best;
}

/** The nearest creature of another kind that one could take hold of, those before its face first, or -1. @param {CreatureStage} s @param {number} i */
export function creatureInReach(s, i) {
  const A = s.agents;
  let best = -1;
  let near = Infinity;
  const [hx, hy] = [Math.cos(A.heading[i]), Math.sin(A.heading[i])];
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i || A.aloft[j]) continue;
    const dx = A.x[j] - A.x[i];
    const dy = A.y[j] - A.y[i];
    const far = Math.hypot(dx, dy);
    const d = far - A.radius[i] - A.radius[j];
    if (d > TOUCH || A.unlike(i, j) < KIN2) continue;
    const aside = d + 0.4 * (1 - (dx * hx + dy * hy) / (far + 1e-6));
    if (aside < near) [near, best] = [aside, j];
  }
  return best;
}

/** How hard one held fights, kilograms. @param {CreatureStage} s @param {number} j */
function struggle(s, j) {
  const A = s.agents;
  const tries = j === s.person && !(s.input.throttle > 0 || s.input.bite) ? LIMP : 1;
  return STRUGGLE * A.mass[j] * (SPENT + (1 - SPENT) * A.breath[j]) * (0.4 + (0.6 * Math.max(0, A.health[j])) / A.toughness[j]) * tries;
}

/** Take a carcass up, from whoever has it if one is the stronger. @param {CreatureStage} s @param {number} i @param {number} c */
export function takeCarcass(s, i, c) {
  const { agents: A, carcasses: C } = s;
  if (A.holds[i] || A.aloft[i] || A.grabWait[i] > 0 || C.energy[c] <= 0) return false;
  A.grabWait[i] = GRAB_WAIT;
  const h = C.holder[c] ? s.slotOf(C.holder[c]) : -1;
  if (h >= 0) {
    if (!s.fates.chance(gripOf(A, i) / (gripOf(A, i) + gripOf(A, h)))) {
      A.breath[i] = Math.max(0, A.breath[i] - MISS_COST);
      s.tell({ type: "missed", id: A.id[i], target: C.id[c], x: C.x[c], y: C.y[c] });
      return false;
    }
    letGo(s, h, true);
  }
  A.holds[i] = HOLDS.carcass;
  A.held[i] = c;
  A.heldId[i] = C.id[c];
  A.lifts[i] = canMove(s, i, c) === "lift" ? 1 : 0;
  C.holder[c] = A.id[i];
  s.tell({ type: "hold", id: A.id[i], target: C.id[c], x: C.x[c], y: C.y[c] });
  return true;
}

/** Try to take hold of another creature. @param {CreatureStage} s @param {number} i @param {number} j */
export function seize(s, i, j) {
  const A = s.agents;
  if (A.holds[i] || A.aloft[i] || A.aloft[j] || A.grabWait[i] > 0) return false;
  A.grabWait[i] = GRAB_WAIT;
  const grip = gripOf(A, i);
  const caught = A.eating[j] || A.doing[j] === DO.rest ? UNAWARE : 1;
  // To be laid hold of is harm: it is fought off and remembered.
  remember(s, j, i);
  A.biterId[j] = A.id[i];
  A.sinceBitten[j] = 0;
  A.nextThought[j] = 0;
  if (!s.fates.chance(grip / (grip + 0.5 * caught * struggle(s, j)))) {
    A.breath[i] = Math.max(0, A.breath[i] - MISS_COST);
    s.tell({ type: "missed", id: A.id[i], target: A.id[j], x: A.x[j], y: A.y[j] });
    return false;
  }
  A.holds[i] = HOLDS.creature;
  A.held[i] = j;
  A.heldId[i] = A.id[j];
  A.lifts[i] = A.heldBy[j] === 0 && A.mass[j] <= A.grip[i] * A.mass[i] ? 1 : 0;
  A.heldBy[j] = A.id[i];
  if (A.lifts[i]) {
    if (A.holds[j]) letGo(s, j, true);
    A.aloft[j] = 1;
  }
  s.tell({ type: "hold", id: A.id[i], target: A.id[j], x: A.x[j], y: A.y[j] });
  return true;
}

/** Take hold of the nearest thing there is to hold. @param {CreatureStage} s @param {number} i */
export function grab(s, i) {
  const { agents: A, carcasses: C } = s;
  const j = creatureInReach(s, i);
  const c = carcassInReach(s, i);
  if (j < 0 && c < 0) return false;
  const near = j < 0 ? Infinity : Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) - A.radius[j];
  return c >= 0 && Math.hypot(C.x[c] - A.x[i], C.y[c] - A.y[i]) - C.length[c] * 0.5 < near ? takeCarcass(s, i, c) : seize(s, i, j);
}

/** Let go. @param {CreatureStage} s @param {number} i @param {boolean} [lost] against its will */
export function letGo(s, i, lost = false) {
  const { agents: A, carcasses: C } = s;
  const kind = A.holds[i];
  if (!kind) return;
  const t = A.held[i];
  A.holds[i] = HOLDS.nothing;
  A.held[i] = -1;
  A.lifts[i] = 0;
  if (lost) A.grabWait[i] = GRAB_WAIT;
  if (kind === HOLDS.carcass) {
    if (C.holder[t] === A.id[i]) C.holder[t] = 0;
  } else if (A.alive[t] && A.id[t] === A.heldId[i]) {
    A.aloft[t] = 0;
    if (A.heldBy[t] === A.id[i]) A.heldBy[t] = 0;
    // Another may have hold of it still.
    for (let k = 0; k < A.highWater; k++) if (A.alive[k] && A.holds[k] === HOLDS.creature && A.held[k] === t) A.heldBy[t] = A.id[k];
    A.nextThought[t] = 0;
  }
  s.tell({ type: "loose", id: A.id[i], target: A.heldId[i], lost, x: A.x[i], y: A.y[i] });
  A.heldId[i] = 0;
}

/** One is dying: what it held falls, and the first of those that held it has its body. @param {CreatureStage} s @param {number} i @param {number} c the carcass it leaves */
export function passOn(s, i, c) {
  const { agents: A, carcasses: C } = s;
  letGo(s, i, true);
  for (let k = 0; k < A.highWater; k++) {
    if (!A.alive[k] || k === i || A.holds[k] !== HOLDS.creature || A.held[k] !== i) continue;
    if (C.holder[c]) {
      letGo(s, k, true);
      continue;
    }
    A.holds[k] = HOLDS.carcass;
    A.held[k] = c;
    A.lifts[k] = canMove(s, k, c) === "lift" ? 1 : 0;
    C.holder[c] = A.id[k];
    A.nextThought[k] = 0;
  }
}

/** Whether a wild one still means to hold what it holds. @param {CreatureStore} A @param {number} i */
function means(A, i) {
  // It is about to think again: what it had may just have died in its grip.
  if (A.nextThought[i] <= 0) return true;
  const d = A.doing[i];
  return A.holds[i] === HOLDS.carcass ? d === DO.haul || (d === DO.scavenge && A.goal[i] === A.held[i]) : (d === DO.chase || d === DO.defend) && A.goalId[i] === A.heldId[i];
}

/** Every grip's step, once all have moved: who slips, and who is pulled where. @param {CreatureStage} s @param {number} dt */
export function holdOn(s, dt) {
  const { agents: A, carcasses: C } = s;
  const n = A.highWater;
  for (let i = 0; i < n; i++) A.burden[i] = 0;
  for (let i = 0; i < n; i++) {
    if (!A.alive[i] || !A.holds[i]) continue;
    const t = A.held[i];
    const dead = A.holds[i] === HOLDS.carcass;
    if (dead ? C.id[t] !== A.heldId[i] || C.energy[t] <= 0 : !A.alive[t] || A.id[t] !== A.heldId[i]) letGo(s, i, true);
    else if (i !== s.person && !means(A, i)) letGo(s, i);
    else if (dead) dragOn(s, i, t, dt);
    else wrestle(s, i, t, dt);
  }
  // What it holds, and what hangs on to it, slow a creature until the next step.
  for (let i = 0; i < n; i++) {
    if (!A.alive[i]) continue;
    const t = A.held[i];
    const load = !A.holds[i] ? 0 : (A.holds[i] === HOLDS.carcass ? weightOf(C, t) : A.lifts[i] ? A.mass[t] * 1.2 : 0) / A.mass[i];
    A.load[i] = load;
    const own = !A.holds[i] ? 1 : A.lifts[i] ? 1 - 0.8 * Math.min(1, load) : A.holds[i] === HOLDS.creature ? HANGING : Math.max(0.03, 0.9 * (1 - load / PULL));
    A.ease[i] = own * (A.mass[i] / (A.mass[i] + 1.2 * A.burden[i]));
  }
}

/** @param {CreatureStage} s @param {number} i @param {number} j @param {number} dt */
function wrestle(s, i, j, dt) {
  const A = s.agents;
  const grip = gripOf(A, i);
  const fights = struggle(s, j);
  const share = fights / (fights + grip + 1e-9);
  A.breath[i] = Math.max(0, A.breath[i] - HOLDER_TIRES * share * dt);
  A.breath[j] = Math.max(0, A.breath[j] - HELD_TIRES * (1 - share) * dt);
  A.sinceBitten[j] = 0;
  A.biterId[j] = A.id[i];
  if (s.fates.chance(SLIPS * share * dt)) return letGo(s, i, true);
  const dx = A.x[j] - A.x[i];
  const dy = A.y[j] - A.y[i];
  if (A.lifts[i]) {
    // Before its chest, going where it goes.
    const out = A.radius[i] + 0.4 * A.radius[j];
    s.put(j, A.x[i] + Math.cos(A.heading[i]) * out, A.y[i] + Math.sin(A.heading[i]) * out);
    A.heading[j] += A.heading[i] - A.prevHeading[i];
    A.speed[j] = 0;
    return;
  }
  A.burden[j] += A.mass[i];
  // The two are as if tied: the lighter goes further towards the heavier.
  const d = Math.hypot(dx, dy) + 1e-6;
  const most = (A.radius[i] + A.radius[j]) * 1.05 + 0.1;
  if (d <= most) return;
  const goes = (d - most) * (A.mass[j] / (A.mass[i] + A.mass[j]));
  s.put(i, A.x[i] + (dx / d) * goes, A.y[i] + (dy / d) * goes);
  s.put(j, A.x[j] - (dx / d) * (d - most - goes), A.y[j] - (dy / d) * (d - most - goes));
  // Something solid came between them.
  if (Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) > most + 0.8) letGo(s, i, true);
}

/** @param {CreatureStage} s @param {number} i @param {number} c @param {number} dt */
function dragOn(s, i, c, dt) {
  const { agents: A, carcasses: C, out: p } = s;
  // Eaten down, what was dragged may be carried.
  if (!A.lifts[i] && canMove(s, i, c) === "lift") A.lifts[i] = 1;
  const [hx, hy] = [Math.cos(A.heading[i]), Math.sin(A.heading[i])];
  const ahead = 0.45 * A.length[i] * A.size[i];
  let x = C.x[c];
  let y = C.y[c];
  if (A.lifts[i]) {
    const far = Math.max(ahead, A.radius[i]) + 0.3 * C.radius[c];
    x = A.x[i] + hx * far;
    y = A.y[i] + hy * far;
  } else {
    // One end is in its grip and the rest trails after, beside its legs and never under them.
    const gx = A.x[i] + hx * ahead;
    const gy = A.y[i] + hy * ahead;
    const back = 0.42 * C.length[c] + 0.05;
    const d = Math.hypot(x - gx, y - gy) + 1e-6;
    if (d > back) {
      x = gx + ((x - gx) / d) * back;
      y = gy + ((y - gy) / d) * back;
    }
    const room = A.radius[i] + 0.8 * C.radius[c];
    const o = Math.hypot(x - A.x[i], y - A.y[i]) + 1e-6;
    if (o < room) {
      const side = (x - A.x[i]) * -hy + (y - A.y[i]) * hx < 0 ? -1 : 1;
      x += -hy * side * (room - o);
      y += hx * side * (room - o);
    }
    const lies = Math.atan2(gy - y, gx - x);
    const turn = lies - C.heading[c];
    // By whichever end is nearer.
    const by = turn - Math.PI * Math.round(turn / Math.PI);
    C.heading[c] += by * Math.min(1, 4 * dt);
  }
  // It is hauled in, not snatched.
  const [mx, my] = [x - C.x[c], y - C.y[c]];
  const m = Math.hypot(mx, my) + 1e-9;
  const most = (2.5 + 1.5 * A.speed[i]) * dt;
  const k = Math.min(1, most / m);
  p[0] = C.x[c] + mx * k;
  p[1] = C.y[c] + my * k;
  if (s.ground.canCross(p[0], p[1])) {
    C.x[c] = p[0];
    C.y[c] = p[1];
  }
  if (Math.hypot(C.x[c] - A.x[i], C.y[c] - A.y[i]) > ahead + C.length[c] + A.radius[i] + 1.6) letGo(s, i, true);
}

/** Whether a hunter does well to hang on to what it bites: it is worth eating, and not so big that it is only dragged about. @param {CreatureStore} A @param {number} i @param {number} j */
export const worthHolding = (A, i, j) => A.mass[j] < 2.5 * A.mass[i] && A.mass[j] * TISSUE > A.store[i] * 0.02;
