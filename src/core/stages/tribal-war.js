// @ts-check
// Parties on the road, and fighting (docs/design/peoples.md, "Fighting"). A handful go together; three ways to fight stand
// in a ring, reach over a charge, a charge over throwers, throwers over reach; and courage breaks before bodies do, so
// most fights end in flight.

import { KITS, KIT_KEYS } from "../people/arms.js";
import { TRIBE_GOODS } from "../people/resources.js";
import { WORKS, isOut } from "../people/works.js";
import { arrive, record } from "./tribal-dealings.js";
import { lurk, roadPace, spoils } from "./tribal-routes.js";
import { GROWN, LOADS, TASK, face, trot, walk } from "./tribal-folk.js";
import { OUTPOST_REACH, TAKES, WILD } from "./tribal-measures.js";

/** @typedef {import("./tribal.js").TribalStage} TribalStage */
/** @typedef {import("./tribal.js").Tribe} Tribe */
/** @typedef {import("./tribal.js").Building} Building */
/** @typedef {import("./tribal.js").TribeGood} TribeGood */
/** @typedef {{ good: TribeGood, n: number }} Lot some of a good */

/** The ways to fight, and which each beats. What fighters of each carry is in people/arms.js. @type {Readonly<Record<string, { beats: string }>>} */
export const WAYS = Object.freeze({
  charge: Object.freeze({ beats: "throw" }),
  reach: Object.freeze({ beats: "charge" }),
  throw: Object.freeze({ beats: "reach" }),
});
/** How well one fights without arms. */
const BARE = 0.7;
const EDGE = 1.45;
const OUTDONE = 0.75;
/** Seconds between blows, and blows a middling person takes from another. */
const BLOW = 1.15;
const BLOWS = 9;
/** How near raiders come before a camp is up in arms, metres, without a watch and with one, and how far off people come to help. */
const SEEN = 22;
const WATCHED = 60;
const MUSTER = 45;
/** And how far from their hearth they go after them. */
const CHASE = 34;
/** How near a foe raiders turn to fight, metres. */
const MEET = 6;
/** Seconds at the store to load up. */
const LOOTS = 3.5;

/**
 * @typedef {object} Party
 * @property {number} id
 * @property {number} tribe
 * @property {number} to the tribe it goes to
 * @property {string} kind see `ERRANDS` in tribal-dealings.js
 * @property {number[]} members ids
 * @property {number} began how many set out
 * @property {"out" | "there" | "back"} phase
 * @property {number} t seconds in this phase
 * @property {Lot | null} give what it brings
 * @property {Lot | null} want what it is after
 * @property {Lot[]} has what it has with it now
 * @property {number} target the building it is after, 0 for their store
 * @property {boolean} seen whether those it comes for know
 * @property {boolean} struck whether it has done any harm
 * @property {number} looted loads taken
 * @property {number} by the tribe that last struck one of them, -1 for none
 * @property {boolean} home whether it came home, once it is no more
 * @property {number} route the trade route it walks, or lies in wait by, 0 for none
 * @property {{ x: number, y: number }} [spot] where it lies in wait
 * @property {number} prey the party it has fallen on, 0 for none
 * @property {number} x where it is, about
 * @property {number} y
 */

/** @param {TribalStage} s @param {number} i */
const able = (s, i) => {
  const { agents: A, folk: F } = s;
  return A.alive[i] === 1 && A.growth[i] >= GROWN && A.health[i] > 0.35 * A.toughness[i] && F.fleeing[i] <= 0;
};

/** What one fights with: a weapon, or null. The crew of a ship have none on land. @param {TribalStage} s @param {number} i */
export function weaponIn(s, i) {
  const kit = KIT_KEYS[s.folk.arm[i] - 1];
  if (!kit || (KITS[kit].on === "sea" && !s.valley.isWater(s.agents.x[i], s.agents.y[i]))) return null;
  return s.weaponFor(s.tribes[s.agents.lineage[i]], kit, s.folk.ride[i] === 1, s.folk.mark[i]);
}
/** The machine one goes in now, or null. @param {TribalStage} s @param {number} i */
export function machineOf(s, i) {
  if (!s.folk.ride[i]) return null;
  const v = weaponIn(s, i);
  return v?.ride ? v : null;
}
/** Whether one is in the air. @param {TribalStage} s @param {number} i */
export const airborne = (s, i) => s.folk.ride[i] === 1 && s.folk.kitOf(i)?.on === "air";
/** How much faster or slower one goes for what it goes in. @param {TribalStage} s @param {number} i */
export const paceOf = (s, i) => (s.folk.ride[i] ? (machineOf(s, i)?.pace ?? 1) : 1);
/** Whether one could do another any harm: what flies is out of reach of all but those who shoot up at it. @param {TribalStage} s @param {number} i @param {number} j */
const canReach = (s, i, j) => !airborne(s, j) || airborne(s, i) || (s.folk.kitOf(i)?.way === "throw" && !s.folk.kitOf(i)?.level);

/** How well one fights, a middling grown body with a club being about 1. @param {TribalStage} s @param {number} i */
function might(s, i) {
  const A = s.agents;
  const t = s.tribes[A.lineage[i]];
  return Math.sqrt(Math.max(0.05, A.bite[i] / s.norm.bite)) * Math.sqrt(A.mass[i] / s.norm.mass) * (weaponIn(s, i)?.might ?? BARE) * (1 + 0.3 * t.tools);
}

/** @param {TribalStage} s @param {Tribe} t */
export function powerOf(s, t) {
  const A = s.agents;
  let sum = 0;
  for (let i = 0; i < A.highWater; i++) if (A.alive[i] && A.lineage[i] === t.id && A.growth[i] >= GROWN) sum += might(s, i) * (A.health[i] / A.toughness[i]);
  return sum;
}

/** The way somebody fights: as they are armed; with bare hands they can only run at a foe. @param {TribalStage} s @param {number} i */
export const wayOf = (s, i) => s.folk.kitOf(i)?.way ?? "charge";

/** The palisade one stands within and that is theirs, or null. @param {TribalStage} s @param {number} j */
const shelterOf = (s, j) => s.buildings.find((b) => b.kind === "palisade" && b.built >= 1 && b.tribe === s.agents.lineage[j] && Math.hypot(b.x - s.agents.x[j], b.y - s.agents.y[j]) < b.round) ?? null;

/** What a body's shield and hide armour, and a palisade, keep off it. @param {TribalStage} s @param {number} j @param {string} way how it is struck */
function kept(s, j, way) {
  const { lore } = s.tribes[s.agents.lineage[j]];
  const kit = s.folk.kitOf(j);
  let k = 1;
  if (kit && kit.way !== "throw" && lore.has("shields")) k *= way === "throw" ? 0.66 : 0.9;
  if (kit && lore.has("armour")) k *= 0.8;
  if (shelterOf(s, j)) k *= 0.6;
  return k;
}

/** One blow or throw. @param {TribalStage} s @param {number} i @param {number} j */
function hit(s, i, j) {
  const A = s.agents;
  const F = s.folk;
  const [a, b] = [wayOf(s, i), wayOf(s, j)];
  const ring = WAYS[a].beats === b ? EDGE : WAYS[b].beats === a ? OUTDONE : 1;
  const hurt = (A.toughness[j] / BLOWS) * (might(s, i) / Math.max(0.3, Math.sqrt(A.mass[j] / s.norm.mass))) * ring * (1 - 0.4 * A.defence[j]) * kept(s, j, a) * s.fates.range(0.6, 1.4) / (machineOf(s, j)?.tough ?? 1);
  A.health[j] -= hurt;
  A.wounds[j]++;
  A.bites[i]++;
  if (F.party[j]) {
    const p = s.parties.find((q) => q.id === F.party[j]);
    if (p) p.by = A.lineage[i];
  }
  F.nerve[j] -= (F.ride[j] ? 0.4 : 1) * ((0.8 * hurt) / A.toughness[j] + 0.02) * (s.tribes[A.lineage[j]].lore.has("drums") ? 0.65 : 1) * (F.arm[j] ? 0.8 : 1);
  const [mine, theirs] = [s.tribes[A.lineage[i]], s.tribes[A.lineage[j]]];
  mine.did.fight = (mine.did.fight ?? 0) + BLOW;
  theirs.did.fight = (theirs.did.fight ?? 0) + BLOW * 0.5;
  s.tell({ type: a === "throw" ? "throw" : "blow", what: weaponIn(s, i)?.key, id: A.id[i], other: A.id[j], x: A.x[a === "throw" ? i : j], y: A.y[a === "throw" ? i : j] });
  if (!F.foe[j] && F.fleeing[j] <= 0 && A.growth[j] >= GROWN) F.foe[j] = A.id[i];
  // What bursts harms those of theirs who stand by.
  const blast = weaponIn(s, i)?.blast ?? 0;
  if (blast) for (let k = 0; k < A.highWater; k++) {
    if (k === j || !A.alive[k] || A.lineage[k] !== A.lineage[j] || airborne(s, k) !== airborne(s, j) || Math.hypot(A.x[k] - A.x[j], A.y[k] - A.y[j]) > blast) continue;
    A.health[k] -= (hurt * 0.4) / (machineOf(s, k)?.tough ?? 1);
    A.wounds[k]++;
    if (A.health[k] <= 0) s.die(k, "wounds");
  }
  if (A.health[j] > 0) return;
  // Those who see one of theirs fall lose heart.
  for (let k = 0; k < A.highWater; k++) if (A.alive[k] && k !== j && A.lineage[k] === A.lineage[j] && Math.hypot(A.x[k] - A.x[j], A.y[k] - A.y[j]) < 14) F.nerve[k] -= 0.16;
  record(s, theirs, mine, "slain", 1, `One of the ${theirs.name} was killed`);
  s.die(j, "wounds");
}

/** How far those sent at one foe look for the next, and how near those told to stand somewhere let a fight come, metres. */
const NEXT = 14;
const GUARDS = 9;
/** And how far those look round them who were sent to fight whatever they meet, metres. */
const SWEEPS = 13;

/** One who has done what they were sent to do stays there, until sent elsewhere. @param {TribalStage} s @param {number} i */
function hold(s, i) {
  const F = s.folk;
  F.foe[i] = F.ordered[i] = F.storm[i] = 0;
  F.posted[i] = 1;
  F.postX[i] = s.agents.x[i];
  F.postY[i] = s.agents.y[i];
}

/** Somebody with a foe goes for them. @param {TribalStage} s @param {number} i @param {number} dt */
export function fightOn(s, i, dt) {
  const A = s.agents;
  const F = s.folk;
  const j = s.slotOf(F.foe[i]);
  if (j < 0 || A.lineage[j] === A.lineage[i] || A.lineage[j] >= WILD || F.fleeing[j] > 0 || !canReach(s, i, j)) {
    F.foe[i] = 0;
    // Sent at one of a tribe, they are sent at whoever of it stands by them, and then hold the ground they have won.
    const on = F.ordered[i] - 1;
    if (on >= 0 && on !== A.lineage[i]) {
      const next = nearestFoe(s, i, (q) => A.lineage[q] === on && able(s, q), NEXT);
      if (next < 0) hold(s, i);
      else F.foe[i] = A.id[next];
      A.goalId[i] = 0;
      return;
    }
    F.ordered[i] = 0;
    A.goalId[i] = 0;
    return;
  }
  // Those who meet raiders see them off, and do not follow them home.
  if (!F.ordered[i] && !F.party[i] && !F.storm[i] && !F.posted[i] && campDistance(s, s.tribes[A.lineage[i]], A.x[i], A.y[i]) > CHASE * (F.arm[i] ? 1.5 : 1)) {
    F.foe[i] = 0;
    return;
  }
  F.task[i] = TASK.fight;
  A.goal[i] = j;
  A.goalId[i] = A.id[j];
  // Hurt or disheartened, one runs.
  if (F.nerve[i] < 0.25 || A.health[i] < 0.28 * A.toughness[i]) {
    F.fleeing[i] = 14;
    F.foe[i] = F.ordered[i] = 0;
    s.tell({ type: "flees", id: A.id[i], tribe: A.lineage[i], x: A.x[i], y: A.y[i] });
    return;
  }
  const way = wayOf(s, i);
  const touch = A.radius[i] + A.radius[j];
  const reach = way === "throw" ? (weaponIn(s, i)?.reach ?? 5) : touch + (weaponIn(s, i)?.reach ?? 0.3);
  const pace = way === "charge" ? A.sprint[i] * 0.95 * paceOf(s, i) : trot(s, i) * 1.1;
  const got = walk(s, i, A.x[j], A.y[j], pace, reach, dt);
  if (got < 0) {
    if (F.ordered[i]) hold(s, i);
    F.foe[i] = 0;
  }
  F.swing[i] -= dt;
  if (got !== 1) return;
  face(s, i, A.x[j], A.y[j], dt * 2);
  if (F.swing[i] > 0) return;
  F.swing[i] = BLOW * s.fates.range(0.85, 1.15);
  // A blow ordered in peace is a raid like any other.
  if (F.ordered[i]) raided(s, s.tribes[A.lineage[i]], s.tribes[A.lineage[j]]);
  hit(s, i, j);
}

/** What a raid leaves behind it in everybody's memory. @param {TribalStage} s @param {Tribe} by @param {Tribe} on */
function raided(s, by, on) {
  if (!record(s, on, by, "raided", 1, `The ${by.name} raided the ${on.name}`)) return;
  for (const o of s.tribes) if (o.alive && o !== by && o !== on) record(s, o, by, "raidedOther", 1, `The ${by.name} raided the ${on.name}`);
  s.tell({ type: "raid", tribe: by.id, other: on.id, x: on.x, y: on.y });
}

/** The nearest able foe of a tribe within a distance, or -1. @param {TribalStage} s @param {number} i @param {(j: number) => boolean} is @param {number} within */
function nearestFoe(s, i, is, within) {
  const A = s.agents;
  let best = -1;
  let least = within;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || A.lineage[j] >= WILD || !is(j) || s.folk.fleeing[j] > 0 || !canReach(s, i, j)) continue;
    const d = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]);
    if (d < least) [least, best] = [d, j];
  }
  return best;
}

/** How far a place is from the nearest hearth or outpost of a tribe. @param {TribalStage} s @param {Tribe} t @param {number} x @param {number} y */
const campDistance = (s, t, x, y) => Math.min(s.homeDistance(t, x, y), s.outpostDistance(t, x, y));

/** Whom somebody means harm to, or -1: a raider's victim, the holder of what is stormed, or a foe's people. @param {TribalStage} s @param {number} i */
function victimOf(s, i) {
  const F = s.folk;
  if (F.party[i]) {
    const p = s.parties.find((q) => q.id === F.party[i]);
    if (p?.kind === "ambush") return p.struck && p.phase !== "back" ? p.to : -1;
    return p && p.kind === "raid" && !(p.phase === "back" && p.t > 14) ? p.to : -1;
  }
  if (F.storm[i]) return s.byId.get(F.storm[i])?.tribe ?? -1;
  const j = F.ordered[i] ? s.slotOf(F.foe[i]) : -1;
  return j >= 0 && s.agents.lineage[j] < WILD ? s.agents.lineage[j] : -1;
}

/** Those at home meet whoever comes to rob or take, and watch posts throw at them. @param {TribalStage} s @param {number} dt */
export function battle(s, dt) {
  void dt;
  if (s.ticks % 5) return;
  const A = s.agents;
  const F = s.folk;
  // Those told to stand somewhere, and the guards of carriers, take on whoever fights their own people beside them.
  const convoys = new Set(s.parties.filter((p) => p.kind === "route").map((p) => p.id));
  for (let i = 0; i < A.highWater; i++) {
    if (!(F.posted[i] || F.ride[i] || convoys.has(F.party[i])) || !F.arm[i] || F.foe[i] || !able(s, i)) continue;
    // On the attack, or on their rounds, they do not wait to be told whom to fight.
    if (F.sweep[i]) {
      const q = nearestFoe(s, i, (k) => A.lineage[k] !== A.lineage[i] && F.arm[k] > 0 && able(s, k), Math.max(SWEEPS, (weaponIn(s, i)?.reach ?? 0) + 3));
      if (q >= 0) {
        F.foe[i] = A.id[q];
        raided(s, s.tribes[A.lineage[i]], s.tribes[A.lineage[q]]);
        continue;
      }
    }
    const j = nearestFoe(s, i, (q) => {
      const k = F.foe[q] && A.lineage[q] !== A.lineage[i] ? s.slotOf(F.foe[q]) : -1;
      return k >= 0 && A.lineage[k] === A.lineage[i];
    }, GUARDS);
    if (j >= 0) F.foe[i] = A.id[j];
  }
  /** @type {Map<number, number[]>} */
  const threats = new Map();
  for (let i = 0; i < A.highWater; i++) {
    if (!A.alive[i] || A.lineage[i] >= WILD || F.fleeing[i] > 0) continue;
    const v = victimOf(s, i);
    if (v < 0 || v === A.lineage[i]) continue;
    const list = threats.get(v);
    if (list) list.push(i);
    else threats.set(v, [i]);
  }
  for (const [v, all] of threats) {
    const on = s.tribes[v];
    const posts = s.buildings.filter((b) => b.tribe === v && b.kind === "watch" && b.built >= 1 && b.here > 0);
    // Drums are heard from afar.
    const loud = (/** @type {number} */ i) => (s.tribes[A.lineage[i]].lore.has("drums") ? 1.4 : 1);
    const near = all.filter((i) => campDistance(s, on, A.x[i], A.y[i]) < (posts.length ? WATCHED : SEEN) * loud(i));
    if (!near.length) continue;
    const first = near[0];
    if (on.alarm <= 0) s.tell({ type: "alarm", tribe: v, other: A.lineage[first], x: A.x[first], y: A.y[first], n: near.length });
    on.alarm = 20;
    for (const i of near) {
      const p = F.party[i] ? s.parties.find((q) => q.id === F.party[i]) : null;
      if (p) p.seen = true;
    }
    const isNear = new Set(near);
    for (let i = 0; i < A.highWater; i++) {
      if (A.lineage[i] !== v || !able(s, i) || F.foe[i] || F.party[i] || F.storm[i]) continue;
      const armed = F.arm[i] > 0;
      const home = campDistance(s, on, A.x[i], A.y[i]);
      if (!armed && home > (posts.length ? MUSTER * 1.6 : MUSTER)) continue;
      const j = nearestFoe(s, i, (q) => isNear.has(q), armed ? 80 : 45);
      if (j < 0) continue;
      // Those with nothing to fight with only meet what comes right into the camp.
      if (campDistance(s, on, A.x[j], A.y[j]) > (armed ? CHASE * 1.3 : CHASE * 0.6)) continue;
      F.foe[i] = A.id[j];
    }
    // From a post, those who can throw do.
    if (on.lore.has("throwing") && s.ticks % 15 === 0) for (const b of posts) {
      const j = near.find((q) => A.alive[q] && Math.hypot(A.x[q] - b.x, A.y[q] - b.y) < 13);
      if (j === undefined) continue;
      s.tell({ type: "throw", what: on.lore.has("bows") ? "bow" : "javelin", id: 0, other: A.id[j], x: b.x, y: b.y });
      A.health[j] -= A.toughness[j] * 0.07 * kept(s, j, "throw");
      A.wounds[j]++;
      F.nerve[j] -= 0.05;
      if (A.health[j] <= 0) s.die(j, "wounds");
    }
  }
}

/** The palisade that stands before a building of a tribe, or null. @param {TribalStage} s @param {{ x: number, y: number }} b @param {Tribe} on */
const fenceAt = (s, b, on) => s.buildings.find((q) => q.kind === "palisade" && q.built >= 1 && q.tribe === on.id && Math.hypot(q.x - b.x, q.y - b.y) < q.round) ?? null;

/** How many times as long as stakes a wall of each age stands: dressed stone, brick, concrete. */
const HARD = Object.freeze([1, 1, 1, 3.5, 4.5, 7]);
/** Those before a palisade hack at it. @param {TribalStage} s @param {Building} fence @param {readonly number[]} by @param {number} dt */
function breach(s, fence, by, dt) {
  const F = s.folk;
  const on = s.tribes[fence.tribe];
  for (const i of by) {
    fence.health -= (0.011 / (on.town ? HARD[on.age] : 1)) * might(s, i) * (weaponIn(s, i)?.walls ?? 1) * dt;
    F.swing[i] -= dt;
    if (F.swing[i] > 0) continue;
    F.swing[i] = BLOW;
    s.agents.bites[i]++;
    knocks(s, i, fence);
  }
  if (fence.health > 0) return;
  s.tell({ type: "breached", tribe: fence.tribe, other: by.length ? s.agents.lineage[by[0]] : undefined, x: fence.x, y: fence.y });
  s.raze(fence);
}

/** A blow at what is built: by hand, or a shot from where one stands. @param {TribalStage} s @param {number} i @param {Building} b */
function knocks(s, i, b) {
  const { agents: A } = s;
  if ((weaponIn(s, i)?.walls ?? 1) > 1) s.tell({ type: "shell", what: weaponIn(s, i)?.key, id: A.id[i], other: b.id, x: A.x[i], y: A.y[i] });
  else s.tell({ type: "hack", id: A.id[i], x: A.x[i], y: A.y[i] });
}

/** One sent against a building of others': to it, through its palisade, and then it holds its ground there. @param {TribalStage} s @param {number} i @param {number} dt */
export function storm(s, i, dt) {
  const A = s.agents;
  const F = s.folk;
  const b = s.byId.get(F.storm[i]);
  // Pulled down, or theirs by now.
  if (!b || b.tribe === A.lineage[i]) return hold(s, i);
  const on = s.tribes[b.tribe];
  F.task[i] = TASK.fight;
  // What throws at walls does it from where it can, and does not run after people.
  const gun = weaponIn(s, i);
  const far = gun && (gun.walls ?? 1) > 1 && wayOf(s, i) === "throw" ? gun.reach * 0.8 : 0;
  const j = nearestFoe(s, i, (q) => A.lineage[q] === on.id && able(s, q), MEET + 2);
  if (j >= 0) {
    F.foe[i] = A.id[j];
    F.ordered[i] = 0;
    raided(s, s.tribes[A.lineage[i]], on);
    return;
  }
  const fence = airborne(s, i) ? null : fenceAt(s, b, on);
  const a = A.id[i] * 2.4;
  const r = fence ? fence.round + 0.5 : WORKS[b.kind].room + 0.8;
  const c = fence ?? b;
  const got = walk(s, i, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, trot(s, i), Math.max(1, far), dt);
  if (got < 0) F.storm[i] = 0;
  if (got !== 1) return;
  face(s, i, c.x, c.y, dt);
  if (!raidedLately(s, on, A.lineage[i])) raided(s, s.tribes[A.lineage[i]], on);
  if (fence) breach(s, fence, [i], dt);
  // What is no outpost is pulled down.
  else if (b.kind !== "outpost" && b.kind !== "hearth") {
    b.health -= 0.012 * might(s, i) * (gun?.walls ?? 1) * dt;
    F.swing[i] -= dt;
    if (F.swing[i] <= 0) {
      F.swing[i] = BLOW;
      A.bites[i]++;
      knocks(s, i, b);
    }
    if (b.health <= 0) {
      s.tell({ type: "razed", tribe: b.tribe, other: A.lineage[i], what: b.kind, x: b.x, y: b.y });
      s.raze(b);
    }
  }
}
/** @param {TribalStage} s @param {Tribe} on @param {number} by */
const raidedLately = (s, on, by) => s.mindOf(on, s.tribes[by]).some((d) => /** @type {string} */ (d.kind) === "raided" && s.time - d.at < 60);

/** Outposts change hands when fighters stand at one and nobody who could stop them does. @param {TribalStage} s @param {number} dt */
export function holdings(s, dt) {
  const A = s.agents;
  for (const b of [...s.buildings]) {
    if (b.kind !== "outpost" || b.built < 1) continue;
    /** @type {Record<number, number>} */
    const by = {};
    let kept = 0;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || A.lineage[i] >= WILD || !able(s, i)) continue;
      const d = Math.hypot(A.x[i] - b.x, A.y[i] - b.y);
      if (A.lineage[i] === b.tribe) {
        if (s.folk.arm[i] ? d < 14 : d < 5) kept++;
      } else if (d < 7 && s.folk.arm[i] && victimOf(s, i) === b.tribe) by[A.lineage[i]] = (by[A.lineage[i]] ?? 0) + 1;
    }
    const [who, n] = Object.entries(by).sort((p, q) => q[1] - p[1])[0] ?? [null, 0];
    if (who === null || kept || fenceAt(s, b, s.tribes[b.tribe])) {
      b.taken = Math.max(0, b.taken - dt / TAKES);
      continue;
    }
    b.taken += (dt / TAKES) * Math.min(2, 0.5 + n / 4);
    if (b.taken >= 1) capture(s, b, s.tribes[Number(who)]);
  }
}

/** An outpost is somebody else's now, and with it the works round it that its old people can no longer reach. @param {TribalStage} s @param {Building} b @param {Tribe} by */
export function capture(s, b, by) {
  const from = s.tribes[b.tribe];
  b.tribe = by.id;
  b.taken = 0;
  for (const w of [...s.buildings]) {
    if (w.tribe !== from.id || !isOut(w) || Math.hypot(w.x - b.x, w.y - b.y) > OUTPOST_REACH || s.inReach(from, w.x, w.y)) continue;
    w.tribe = by.id;
    for (let i = 0; i < s.agents.highWater; i++) if (s.folk.job[i] === w.id) s.folk.job[i] = 0;
    w.here = 0;
  }
  record(s, from, by, "tookLand", 1, `The ${by.name} took land from the ${from.name}`);
  for (let i = 0; i < s.agents.highWater; i++) if (s.folk.storm[i] === b.id) hold(s, i);
  s.take(from);
  s.take(by);
  s.tell({ type: "captured", tribe: from.id, other: by.id, id: b.id, x: b.x, y: b.y });
}

/** Every party's step. @param {TribalStage} s @param {number} dt */
export function parties(s, dt) {
  for (const p of [...s.parties]) step(s, p, dt);
}

/** @param {TribalStage} s @param {Party} p @param {number} dt */
function step(s, p, dt) {
  const A = s.agents;
  const F = s.folk;
  const mine = s.tribes[p.tribe];
  const on = s.tribes[p.to];
  p.t += dt;
  /** @type {number[]} */
  const here = [];
  const peaceful = p.kind !== "raid" && p.kind !== "ambush";
  let gone = 0;
  p.members = p.members.filter((id) => {
    const i = s.slotOf(id);
    // Whoever carries only wants to get away.
    if (i >= 0 && peaceful && !F.arm[i] && p.by >= 0 && F.fleeing[i] <= 0 && (F.nerve[i] < 0.55 || A.health[i] < 0.5 * A.toughness[i])) {
      F.fleeing[i] = 14;
      F.foe[i] = 0;
    }
    if (i < 0 || F.fleeing[i] > 0) {
      // Whoever has run is on the way home by themself, without a load.
      if (i >= 0) F.party[i] = F.load[i] = F.amount[i] = 0;
      if (i < 0 || !F.arm[i]) gone++;
      return false;
    }
    here.push(i);
    return true;
  });
  if (gone && peaceful && p.has.length && p.by >= 0) {
    spoils(s, p, gone / (gone + here.filter((i) => !F.arm[i]).length), p.x, p.y);
    shareOut(s, p);
  }
  if (!here.length || !mine.alive) return dissolve(s, p);
  p.x = p.y = 0;
  for (const i of here) {
    p.x += A.x[i] / here.length;
    p.y += A.y[i] / here.length;
  }
  if (!on.alive && p.phase !== "back") back(p);

  if (p.kind === "ambush" && p.phase !== "back") return lurk(s, p, here, dt);
  const raid = p.kind === "raid";
  const road = p.kind === "route" ? roadPace(s, p) : 1;
  const seize = p.target ? s.byId.get(p.target) : null;
  // What they came for is theirs by now, or gone.
  if (p.target && p.phase !== "back" && (!seize || seize.tribe !== p.to)) back(p);
  if (raid && p.phase !== "back") {
    let nerve = 0;
    for (const i of here) nerve += F.nerve[i] / here.length;
    if (nerve < 0.42 || here.length < p.began * 0.4) {
      back(p);
      s.tell({ type: "beatenoff", tribe: p.to, other: p.tribe, x: p.x, y: p.y });
    }
  }

  const goal = p.phase === "back" ? s.nearestHome(mine, p.x, p.y) : (seize ?? s.nearestHome(on, p.x, p.y));
  if (!goal) return p.phase === "back" ? dissolve(s, p) : back(p);
  const fenced = raid ? fenceAt(s, goal, on) : null;
  let arrived = 0;
  // They keep together: whoever is ahead waits.
  let lag = 0;
  for (const i of here) lag = Math.max(lag, Math.hypot(A.x[i] - goal.x, A.y[i] - goal.y));
  here.forEach((i, k) => {
    if (raid && p.phase !== "back") {
      if (F.foe[i]) return;
      const j = nearestFoe(s, i, (q) => A.lineage[q] === p.to && able(s, q) && (F.foe[q] !== 0 || p.phase === "there"), MEET);
      if (j >= 0) {
        F.foe[i] = A.id[j];
        if (!p.struck) {
          p.struck = true;
          raided(s, mine, on);
        }
        return;
      }
    } else if (F.foe[i]) {
      // Guards see robbers off; the rest walk on.
      if (p.kind === "route" && F.arm[i] && Math.hypot(A.x[i] - p.x, A.y[i] - p.y) < 16) return;
      F.foe[i] = 0;
    }
    F.task[i] = TASK.party;
    const a = (k / here.length) * Math.PI * 2;
    const r = raid && p.phase !== "back" && fenced ? fenced.round + 0.5 : WORKS[goal.kind].room + (p.phase === "back" || raid ? 0.7 : 2.4);
    const d = Math.hypot(A.x[i] - goal.x, A.y[i] - goal.y);
    const wait = d < lag - 5 ? 0.5 : 1;
    const got = walk(s, i, goal.x + Math.cos(a) * r, goal.y + Math.sin(a) * r, trot(s, i) * wait * road * (raid && p.phase === "back" ? 1.15 : 1), 0.7, dt);
    if (got < 0) p.t += 5 * dt;
    if (got === 1) {
      arrived++;
      face(s, i, goal.x, goal.y, dt);
    }
  });
  // No party is out for ever.
  if (p.t > 420) return p.phase === "back" ? dissolve(s, p, true) : back(p);

  if (p.phase === "out" && arrived >= Math.ceil(here.length * 0.6)) {
    p.phase = "there";
    p.t = 0;
    if (!raid) {
      arrive(s, p);
      shareOut(s, p);
    }
  } else if (p.phase === "there" && raid) {
    const fence = fenceAt(s, goal, on);
    if (fence) breach(s, fence, here.filter((i) => !F.foe[i]), dt);
    else if (seize) {
      // `holdings` counts them; they stay until it is theirs.
      if (p.t > 70) back(p);
    } else if (arrived && p.t > LOOTS && !here.some((i) => F.foe[i])) loot(s, p, here, mine, on);
    else if (p.t > 60) back(p);
  } else if (p.phase === "back" && arrived >= Math.ceil(here.length * 0.6)) dissolve(s, p, true);
}

/** They take what they can carry. @param {TribalStage} s @param {Party} p @param {number[]} here @param {Tribe} mine @param {Tribe} on */
function loot(s, p, here, mine, on) {
  const F = s.folk;
  if (!p.struck) {
    p.struck = true;
    raided(s, mine, on);
  }
  let room = 0;
  for (const i of here) room += F.carry[i] * 1.7;
  // What they came for first, then whatever there is.
  const first = p.want?.good ?? "food";
  for (const g of [first, ...TRIBE_GOODS.filter((q) => q !== first)]) {
    const n = Math.min(room, on.goods[g] * 0.6);
    if (n < 0.5) continue;
    on.goods[g] -= n;
    room -= n;
    p.has.push({ good: g, n });
    p.looted += n;
  }
  s.tell({ type: "looted", tribe: p.to, other: p.tribe, n: Math.round(p.looted), x: p.x, y: p.y });
  back(p);
  // A tribe with hardly anybody left to stand up for it throws in its lot with the winner.
  const A = s.agents;
  let left = 0;
  for (let i = 0; i < A.highWater; i++) if (A.lineage[i] === on.id && able(s, i)) left++;
  if (left <= 3 && here.length >= left + 2 && on.id !== s.me) s.merge(on, mine, false);
}

/** @param {Party} p */
export function back(p) {
  p.phase = "back";
  p.t = 0;
}

/** They are home, or none of them is left. @param {TribalStage} s @param {Party} p @param {boolean} [home] */
function dissolve(s, p, home = false) {
  const F = s.folk;
  const t = s.tribes[p.tribe];
  for (const id of p.members) {
    const i = s.slotOf(id);
    if (i < 0) continue;
    F.party[i] = F.foe[i] = F.amount[i] = F.load[i] = 0;
  }
  if (home && t.alive) {
    let n = 0;
    for (const l of p.has) {
      const had = t.goods[l.good];
      t.goods[l.good] = Math.min(t.room, had + l.n);
      t.came[l.good] += Math.max(0, t.goods[l.good] - had);
      n += l.n;
    }
    s.tell({ type: "home", tribe: p.tribe, other: p.to, what: p.kind, n: Math.round(n), x: t.x, y: t.y });
  }
  p.home = home;
  s.parties = s.parties.filter((q) => q !== p);
  s.asks = s.asks.filter((a) => a.party !== p.id);
}

/** What each of a party is seen to carry. @param {TribalStage} s @param {Party} p */
export function shareOut(s, p) {
  const F = s.folk;
  const all = p.members.map((id) => s.slotOf(id)).filter((i) => i >= 0);
  // Fighters keep their hands free while there is somebody else to carry.
  const bare = all.filter((i) => !F.arm[i]);
  const carry = bare.length ? bare : all;
  for (const i of all) F.load[i] = F.amount[i] = 0;
  carry.forEach((i, k) => {
    const lot = p.has.length ? p.has[k % p.has.length] : null;
    F.load[i] = lot ? LOADS[lot.good] : 0;
    F.fare[i] = 0;
    F.amount[i] = lot ? Math.max(1, lot.n / carry.length) : 0;
  });
}
