// @ts-check
// What one person of a tribe does from step to step: walk, gather, carry home, build, eat, keep warm, grow up and grow old;
// and what the animals of a hunting ground do. A body's own build decides how well: how fast it walks, how much it
// carries, whether it has hands, how it bears the cold. Nothing here makes anything new in memory.

import { SITES, TRIBE_GOODS, fullness } from "../people/resources.js";
import { yieldOf } from "../people/almanac.js";
import { loadOf, workPace } from "../people/place-ages.js";
import { laidByAs } from "../people/goods.js";
import { WORKS, goodOf, isOut } from "../people/works.js";
import { DO, canGrasp, develop } from "./creature-agents.js";
import { MAKERS, KITS, KIT_KEYS } from "../people/arms.js";
import { paceIn } from "./creature-ground.js";
import { CROP, CUTTING, EATS, MENDS, NEXT_TREE, REAPS, SOWN, SOWS, SOW_WOOD, TENDS, WATER_FAR, WATER_NEAR, WILD, WOODS_REACH, YEAR } from "./tribal-measures.js";
import { nextUnseen } from "./tribal-sight.js";
import { lying, stands } from "./tribal-woods.js";
import { airborne, paceOf, fightOn, storm } from "./tribal-war.js";

/** @typedef {import("./tribal.js").TribalStage} TribalStage */
/** @typedef {import("./tribal.js").Tribe} Tribe */
/** @typedef {import("./tribal.js").Building} Building */

/** Share of its adult mass at which one is grown, for work and for war. */
export const GROWN = 0.6;
/** Seconds a child takes to grow up, and a person lives. */
const GROWS = 300;
const LIFE = 3300;
/** Loads of food in a full stomach. */
const FULL = 3.2;
/** How full one is when it eats if food is near, and when it goes home for it. */
const EATS_AT = 0.55;
const GOES_AT = 0.3;
/** Share of what one eats that one with no work finds for itself where everything grows, and the least of it that is there when nothing does. */
const FINDS = 0.6;
const FINDS_ANYWAY = 0.17;
/** How much nearer animals that have come to drink let one get, at the driest. */
const THIRSTY = 0.45;
/** Loads one middling person carries. */
const CARRIES = 4;
/** What each good is in `Folk.load`. */
export const LOADS = Object.freeze({ food: 1, wood: 2, stone: 3 });
export const LOADED = Object.freeze(/** @type {const} */ (["", "food", "wood", "stone"]));
/** What food it is that one carries. All of it is one good in the store: this is for those who look. The first is also a bit of everything. */
export const FARE = Object.freeze(/** @type {const} */ (["fruit", "fish", "meat", "grain"]));
/** What each kind of works brings in, by its place in `FARE`. @type {Readonly<Record<string, number>>} */
export const FARE_OF = Object.freeze({ gatherers: 0, fishers: 1, canoes: 1, hunters: 2, pen: 2, field: 3 });
/** What somebody is about, for the drawing and the cards. */
export const TASK = Object.freeze({ idle: 0, walk: 1, work: 2, haul: 3, build: 4, eat: 5, stand: 6, party: 7, fight: 8, flee: 9, child: 10, hunt: 11, scout: 12, guard: 13 });
/** How far an animal lets a hunter come, metres, how long it runs, seconds, and how far from its ground it strays. */
const SHY = 6;
const RUNS = 5;
const RANGE = 24;

/** What people have beyond their bodies, by slot. */
export class Folk {
  /** @param {number} n */
  constructor(n) {
    const f = () => new Float64Array(n);
    const i = () => new Int32Array(n);
    /** The works one has a place at, and the building one is putting up (ids, 0 none). */
    this.job = i();
    this.builds = i();
    /** The tree it works on (its place in the list and one more, 0 none), and whether it was told to fell trees. */
    this.tree = i();
    this.chops = new Uint8Array(n);
    this.task = new Uint8Array(n);
    /** What it carries (`LOADS`) and how much. */
    this.load = new Uint8Array(n);
    /** Which food, when it is food (`FARE`). */
    this.fare = new Uint8Array(n);
    this.amount = f();
    /** How full its stomach is, 0..1. */
    this.fed = f();
    /** How cold it is, 0..1. */
    this.cold = f();
    this.thirst = f();
    /** Courage, 0..1. */
    this.nerve = f();
    /** The party it goes with (an id, 0 none). */
    this.party = i();
    /** Where it was told to stand. */
    this.posted = new Uint8Array(n);
    this.postX = f();
    this.postY = f();
    /** What it is armed with: 0 nothing, or 1 and on for the kinds in arms.js. */
    this.arm = new Uint8Array(n);
    /** Whether it has a machine of its kind (`ride` in arms.js), and not only what is carried. */
    this.ride = new Uint8Array(n);
    /** Which of its tribe's designs that was built to, 0 for the ready one. */
    this.mark = new Uint8Array(n);
    /** Told to fight whatever armed strangers it meets on the way, and to go to and fro between here and there. */
    this.sweep = new Uint8Array(n);
    this.patrol = new Uint8Array(n);
    this.backX = f();
    this.backY = f();
    /** Whether it is out looking at the land, and the building of others' it was sent against (an id). */
    this.scout = new Uint8Array(n);
    this.storm = i();
    /** Whom it fights (an id), and whether it was told to. */
    this.foe = i();
    this.ordered = new Uint8Array(n);
    /** Seconds until it can strike again. */
    this.swing = f();
    /** Seconds of flight still to go. */
    this.fleeing = f();
    /** Where an idle one strolls to, and for how long it stays. */
    this.strollX = f();
    this.strollY = f();
    this.stroll = f();
    this.life = f();
    /** Seconds it has wanted to walk and got nowhere, and of a step aside still to go (its sign says which side). */
    this.stuck = f();
    this.aside = f();
    /** Seconds since the body was last brought up to its growth. */
    this.stale = f();
    /** Loads this one can carry, how good its hands are, and how it bears the cold. */
    this.carry = f();
    this.hands = f();
    this.hardy = f();
    this.n = n;
  }

  /** @param {number} i */
  clear(i) {
    for (const a of [this.job, this.builds, this.tree, this.chops, this.task, this.load, this.fare, this.amount, this.cold, this.thirst, this.party, this.posted, this.arm, this.ride, this.mark, this.sweep, this.patrol, this.scout, this.storm, this.foe, this.ordered, this.swing, this.fleeing, this.stroll, this.stuck, this.aside]) a[i] = 0;
    this.nerve[i] = 1;
  }

  /** One comes into the world. @param {number} i @param {import("./creature-agents.js").CreatureStore} A @param {import("../rng.js").Rng} r */
  begin(i, A, r) {
    this.clear(i);
    // A people uses its hands for work even if it also walks on them.
    if (canGrasp(develop(A.anatomyOf(i)).physiology)) A.handy[i] = 1;
    this.fed[i] = 0.75;
    this.life[i] = LIFE * r.range(0.8, 1.2);
    this.stale[i] = 0;
    this.strollX[i] = A.x[i];
    this.strollY[i] = A.y[i];
  }

  /** The kind of fighter one is, or null. @param {number} i */
  kitOf(i) {
    return this.arm[i] ? KITS[KIT_KEYS[this.arm[i] - 1]] : null;
  }

  /** What a body is good for, against the first of its people. @param {TribalStage} s @param {number} i */
  measure(s, i) {
    const A = s.agents;
    const big = A.mass[i] / s.norm.mass;
    // Hands hold a load and a tool; a mouth holds one thing.
    this.carry[i] = Math.max(1.5, Math.min(11, CARRIES * Math.sqrt(big) * (A.handy[i] ? 1 : 0.75)));
    this.hands[i] = (A.handy[i] ? 1.08 : 0.85) * (0.9 + 0.2 * A.wits[i]);
    // Big bodies lose heat slowly.
    this.hardy[i] = 0.1 + 0.07 * Math.log2(Math.max(0.1, A.mass[i] / 6));
  }
}

/** @param {number} a */
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * Take a step towards a place, round trunks and by the easiest way over water.
 * @param {TribalStage} s @param {number} i @param {number} tx @param {number} ty
 * @param {number} pace metres a second @param {number} near how near will do, metres @param {number} dt
 * @returns {number} 1 there, 0 on the way, -1 when there is no way
 */
export function walk(s, i, tx, ty, pace, near, dt) {
  const A = s.agents;
  const { out, valley, ground } = s;
  const d = Math.hypot(tx - A.x[i], ty - A.y[i]);
  if (d <= near) return 1;
  if (airborne(s, i)) return fly(s, i, tx, ty, pace, near, dt);
  const t = A.lineage[i] < WILD ? s.tribes[A.lineage[i]] : null;
  const afloat = !!t && t.lore.has("rafts");
  if (!valley.towards(A.x[i], A.y[i], tx, ty, afloat, out)) return -1;
  const F = s.folk;
  const [fromX, fromY] = [A.x[i], A.y[i]];
  // Held up by a trunk or a bank, one steps aside for a moment, to one side and then the other.
  if (F.aside[i] !== 0) F.aside[i] = Math.abs(F.aside[i]) <= dt ? 0 : F.aside[i] - Math.sign(F.aside[i]) * dt;
  const want = Math.atan2(out[1] - A.y[i], out[0] - A.x[i]) + (F.aside[i] ? Math.sign(F.aside[i]) * 1.25 : 0);
  const turn = wrap(want - A.heading[i]);
  A.heading[i] = wrap(A.heading[i] + Math.max(-A.turn[i] * dt * 2, Math.min(A.turn[i] * dt * 2, turn)));
  // Facing away, it turns before it goes.
  // On a raft where it is deep, if they have them; or on foot, and swimming where the feet no longer reach.
  // Streams run low when the rains fail; the sea does not.
  let deep = ground.depthAt(A.x[i], A.y[i]);
  if (deep > 0 && s.bites.ebb > 0 && ground.heightAt(A.x[i], A.y[i]) + deep > 0.05) deep = Math.max(0, deep - s.bites.ebb);
  const swum = paceIn(pace, deep, A.tall[i] * A.size[i], A.swim[i]);
  const goes = afloat && valley.isWater(A.x[i], A.y[i]) ? Math.max(swum, pace * (t?.lore.has("canoes") ? 0.95 : 0.55)) : swum;
  const go = Math.min(d - near * 0.6, goes * Math.max(0.12, Math.cos(wrap(want - A.heading[i]))) * dt);
  let x = A.x[i] + Math.cos(want) * go;
  let y = A.y[i] + Math.sin(want) * go;
  // Held up for long, by a bank and by one another, one wades round the corner of it: what is ahead is open ground.
  const wades = F.stuck[i] > 4;
  // Room for one another.
  const n = wades ? 0 : s.grid.gather(x, y, F.ride[i] ? 2 * HULL : 0.8, A.x, A.y, s.near);
  for (let k = 0; k < n; k++) {
    const j = s.near.index[k];
    if (j === i || !A.alive[j]) continue;
    const room = ((F.ride[i] ? HULL : A.radius[i]) + (F.ride[j] ? HULL : A.radius[j])) * 0.8;
    const far = Math.sqrt(s.near.d2[k]);
    if (far >= room || far < 1e-6) continue;
    x -= (s.near.dx[k] / far) * (room - far) * 0.35;
    y -= (s.near.dy[k] / far) * (room - far) * 0.35;
  }
  out[0] = x;
  out[1] = y;
  ground.clear(out, Math.min(0.3, A.radius[i]));
  if (ground.canCross(out[0], out[1]) || (afloat && valley.isWater(out[0], out[1])) || !ground.canCross(A.x[i], A.y[i]) || wades) {
    A.speed[i] = Math.hypot(out[0] - A.x[i], out[1] - A.y[i]) / dt;
    A.x[i] = out[0];
    A.y[i] = out[1];
  } else {
    // Against a bank: along it, by the middle of the square it stands on.
    const q = valley.towards(A.x[i], A.y[i], tx, ty, afloat, out);
    if (q) {
      const l = Math.hypot(out[0] - A.x[i], out[1] - A.y[i]) || 1;
      const nx = A.x[i] + ((out[0] - A.x[i]) / l) * go;
      const ny = A.y[i] + ((out[1] - A.y[i]) / l) * go;
      if (ground.canCross(nx, ny)) {
        A.speed[i] = go / dt;
        A.x[i] = nx;
        A.y[i] = ny;
      }
    }
  }
  A.doing[i] = DO.wander;
  // Turning on the spot is not being stuck.
  if (Math.hypot(A.x[i] - fromX, A.y[i] - fromY) < go * 0.3 && Math.abs(turn) < 0.6) F.stuck[i] += dt;
  else F.stuck[i] = Math.max(0, F.stuck[i] - dt * 0.5);
  if (F.stuck[i] > 1 && !F.aside[i]) F.aside[i] = (Math.floor(F.stuck[i]) + A.id[i]) % 2 ? 0.9 : -0.9;
  return 0;
}

/** How fast one goes about its work: a trot, slower laden, slower in hides. @param {TribalStage} s @param {number} i */
export function trot(s, i) {
  const A = s.agents;
  const t = s.tribes[A.lineage[i]];
  const load = s.folk.amount[i] / Math.max(1, s.folk.carry[i] * 1.5);
  return paceOf(s, i) * (A.walk[i] * 0.6 + A.sprint[i] * 0.4) * (0.55 + 0.45 * Math.min(1, A.growth[i])) * (1 - 0.22 * Math.min(1, load)) * (t.lore.has("hides") ? 0.96 : 1) * (s.folk.arm[i] && t.lore.has("armour") ? 0.94 : 1);
}

/** Turn to a place while standing. @param {TribalStage} s @param {number} i @param {number} x @param {number} y @param {number} dt */
export function face(s, i, x, y, dt) {
  const A = s.agents;
  const turn = wrap(Math.atan2(y - A.y[i], x - A.x[i]) - A.heading[i]);
  A.heading[i] = wrap(A.heading[i] + Math.max(-A.turn[i] * dt * 1.5, Math.min(A.turn[i] * dt * 1.5, turn)));
}

/** @param {Tribe} t @param {string} what @param {number} seconds */
const did = (t, what, seconds) => (t.did[what] = (t.did[what] ?? 0) + seconds);

/** Half the room a machine takes on the ground, metres. */
const HULL = 1.05;

/** Over everything, straight there. @param {TribalStage} s @param {number} i @param {number} tx @param {number} ty @param {number} pace @param {number} near @param {number} dt */
function fly(s, i, tx, ty, pace, near, dt) {
  const A = s.agents;
  const d = Math.hypot(tx - A.x[i], ty - A.y[i]);
  const want = Math.atan2(ty - A.y[i], tx - A.x[i]);
  const turn = wrap(want - A.heading[i]);
  A.heading[i] = wrap(A.heading[i] + Math.max(-2.4 * dt, Math.min(2.4 * dt, turn)));
  const go = Math.min(d - near * 0.6, pace * Math.max(0.25, Math.cos(turn)) * dt);
  const [x, y] = [A.x[i] + Math.cos(want) * go, A.y[i] + Math.sin(want) * go];
  A.speed[i] = go / dt;
  A.x[i] = x;
  A.y[i] = y;
  A.doing[i] = DO.wander;
  s.folk.stuck[i] = 0;
  return 0;
}

/** To where it was sent, and back again. @param {TribalStage} s @param {number} i @param {number} dt */
function beat(s, i, dt) {
  const F = s.folk;
  F.task[i] = TASK.guard;
  const got = walk(s, i, F.postX[i], F.postY[i], trot(s, i) * 0.8, 0.8, dt);
  if (got < 0) F.patrol[i] = 0;
  if (got !== 1) return;
  [F.postX[i], F.backX[i]] = [F.backX[i], F.postX[i]];
  [F.postY[i], F.backY[i]] = [F.backY[i], F.postY[i]];
}

/** How fast a machine is mended beside a workshop, a share of it a second, and the metal the whole of it takes. */
const FIXES = 0.012;
const MENDED = 14;
/** Food a crew is brought in a second, as a share of what fills one. */
const BROUGHT = 0.02;
/** One with a machine and nobody to fight: it stays by it, is brought its food, and has it mended at a workshop. @param {TribalStage} s @param {number} i @param {Tribe} t @param {number} dt */
function crew(s, i, t, dt) {
  const A = s.agents;
  const F = s.folk;
  if (F.fed[i] < 0.6 && t.goods.food > 1) {
    t.goods.food -= BROUGHT * dt * FULL;
    F.fed[i] += BROUGHT * dt;
  }
  F.task[i] = TASK.guard;
  if (A.health[i] < A.toughness[i] && t.goods.stone > 1 && s.ticks % 5 === 0) {
    const at = s.buildings.some((b) => b.tribe === t.id && (b.kind === "workshop" || MAKERS.includes(b.kind)) && b.built >= 1 && Math.hypot(b.x - A.x[i], b.y - A.y[i]) < 16);
    if (at) {
      A.health[i] = Math.min(A.toughness[i], A.health[i] + A.toughness[i] * FIXES * dt * 5);
      t.goods.stone -= FIXES * dt * 5 * MENDED;
    }
  }
  if (F.patrol[i]) return beat(s, i, dt);
  if (F.posted[i] && walk(s, i, F.postX[i], F.postY[i], trot(s, i), 0.4, dt) < 0) F.posted[i] = 0;
}

/** One person's step. @param {TribalStage} s @param {number} i @param {number} dt */
export function act(s, i, dt) {
  const A = s.agents;
  const F = s.folk;
  const t = s.tribes[A.lineage[i]];
  if (!live(s, i, t, dt)) return;
  const wits = 0.75 + 0.5 * A.wits[i];

  if (F.fleeing[i] > 0) {
    F.fleeing[i] -= dt;
    F.task[i] = TASK.flee;
    const h = s.nearestStore(t, A.x[i], A.y[i]);
    if (h) walk(s, i, h.x, h.y, A.sprint[i] * 0.85, 3, dt);
    return;
  }
  if (F.foe[i]) return fightOn(s, i, dt);
  if (F.storm[i]) return storm(s, i, dt);
  if (F.ride[i] && !F.party[i]) return crew(s, i, t, dt);
  // A party goes where its errand takes it (tribal-war.js).
  if (F.party[i]) return;

  // A meal once begun is finished; those out at work come home for one only when they must.
  const child = A.growth[i] < GROWN;
  const hungry = F.task[i] === TASK.eat ? 0.95 : child ? EATS_AT : GOES_AT;
  if (F.fed[i] < hungry && F.amount[i] === 0 && eat(s, i, t, dt)) return;
  if (child) {
    F.task[i] = TASK.child;
    return potter(s, i, t, 6, dt);
  }

  if (F.posted[i]) {
    if (F.patrol[i]) return beat(s, i, dt);
    F.task[i] = TASK.stand;
    if (walk(s, i, F.postX[i], F.postY[i], trot(s, i), 0.3, dt) < 0) F.posted[i] = 0;
    return;
  }

  if (F.scout[i] && !F.amount[i]) {
    F.task[i] = TASK.scout;
    if (F.scout[i] === 2) {
      const got = walk(s, i, F.postX[i], F.postY[i], trot(s, i) * 1.1, 2.5, dt);
      if (got === 0 && F.stuck[i] < 6) return;
      F.scout[i] = 1;
    }
    if (nextUnseen(s, t, i)) F.scout[i] = 2;
    else {
      F.scout[i] = 0;
      t.rests = s.time + 150;
      s.tell({ type: "scouted", tribe: t.id, id: A.id[i], x: A.x[i], y: A.y[i] });
    }
    return;
  }

  if (F.arm[i] && !F.amount[i]) {
    // On guard about the camp, keeping their hand in.
    F.task[i] = TASK.guard;
    did(t, "fight", dt * 0.1);
    return potter(s, i, t, 9, dt);
  }

  const b = F.job[i] ? s.byId.get(F.job[i]) : undefined;
  const full = F.carry[i] * (t.lore.has("baskets") ? 1.5 : 1) * (t.lore.has("cordage") ? 1.1 : 1) * loadOf(t.lore.known) * (b && (b.kind === "field" || b.kind === "pen") ? 1.7 : 1);
  /** What it is out for. */
  const good = F.chops[i] ? "wood" : b ? goodOf(b.kind) : null;
  if (F.amount[i] > 0 && (F.amount[i] >= full || F.fed[i] < GOES_AT || !good || F.builds[i] || LOADS[/** @type {"food"} */ (good)] !== F.load[i] || F.task[i] === TASK.haul)) return haul(s, i, t, dt);


  const up = F.builds[i] ? s.byId.get(F.builds[i]) : undefined;
  if (up && (up.built < 1 || up.mend)) {
    F.task[i] = TASK.build;
    const w = WORKS[up.kind];
    // First whatever trees stand where it is to go.
    const tree = up.built < 1 ? up.clears.map((k) => s.woods.trees[k]).find(stands) : undefined;
    if (tree) return chop(s, i, t, tree, full, wits, dt);
    const got = stand(s, i, up, up.kind === "palisade" ? up.round + 0.6 : w.room + 0.25, dt);
    if (got < 0) F.builds[i] = 0;
    if (got !== 1) return;
    knock(s, i, dt, 1.1);
    did(t, "build", dt * wits);
    const done = (dt * F.hands[i] * (1 + 0.5 * t.tools)) / w.takes;
    if (up.built >= 1) return repair(s, i, t, up, done * 1.5);
    up.built += done;
    if (up.built >= 1) {
      up.built = 1;
      s.take(t);
      s.tell({ type: "built", tribe: t.id, what: up.kind, id: up.id, x: up.x, y: up.y });
    }
    return;
  }
  F.builds[i] = 0;

  if (F.chops[i]) {
    if (fells(s, i, t, F.postX[i], F.postY[i], NEXT_TREE, full, wits, dt)) return;
    // None left about there.
    F.chops[i] = 0;
  }
  if (b && b.built >= 1) return labour(s, i, t, b, full, wits, dt);

  // Nothing to do: they sit about the hearth and talk, and pick at what grows there.
  forage(s, i, dt);
  if (F.fed[i] < EATS_AT && F.task[i] !== TASK.idle && eat(s, i, t, dt)) return;
  F.task[i] = TASK.idle;
  did(t, "talk", dt * 0.5 * wits);
  potter(s, i, t, 5, dt);
}

/** Some of a damaged building made good, for its share of the goods. @param {TribalStage} s @param {number} i @param {Tribe} t @param {Building} b @param {number} done of the whole */
function repair(s, i, t, b, done) {
  const part = Math.min(done, 1 - b.health);
  const c = s.costOf(t, b.kind);
  const lacks = TRIBE_GOODS.find((g) => t.goods[g] < (c[g] ?? 0) * MENDS * part);
  if (!lacks) {
    for (const g of TRIBE_GOODS) t.goods[g] -= (c[g] ?? 0) * MENDS * part;
    b.health += part;
    if (b.health < 1 - 1e-9) return;
    b.health = 1;
  }
  b.mend = false;
  s.folk.builds[i] = 0;
  s.tell({ type: lacks ? "unmended" : "mended", tribe: t.id, what: b.kind, n: lacks ? TRIBE_GOODS.indexOf(lacks) : 0, id: b.id, x: b.x, y: b.y });
}

/** Go to a place beside a building and face it. @param {TribalStage} s @param {number} i @param {{ x: number, y: number }} b @param {number} r metres from its middle @param {number} dt @returns {number} as `walk` */
function stand(s, i, b, r, dt) {
  const A = s.agents;
  // Everybody has a side of their own, or the next one round that can be stood on.
  let a = A.id[i] * 2.4;
  let k = 0;
  while (k < 6 && !s.ground.isOpen(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r)) a += (Math.PI * 2 * ++k) / 7;
  const [x, y] = [b.x + Math.cos(a) * r, b.y + Math.sin(a) * r];
  // Near enough is near enough, when something stands on the very spot.
  const near = s.folk.stuck[i] > 1 && Math.hypot(A.x[i] - b.x, A.y[i] - b.y) < r + 1.6;
  const got = near ? 1 : walk(s, i, x, y, trot(s, i), 0.45, dt);
  if (got === 1) face(s, i, b.x, b.y, dt);
  return got;
}

/** Strike at the work now and then, for all to see. @param {TribalStage} s @param {number} i @param {number} dt @param {number} every */
function knock(s, i, dt, every) {
  const F = s.folk;
  F.swing[i] -= dt;
  if (F.swing[i] > 0) return;
  F.swing[i] = every;
  s.agents.bites[i]++;
}

/** A spell at the works one belongs to. @param {TribalStage} s @param {number} i @param {Tribe} t @param {Building} b @param {number} full @param {number} wits @param {number} dt */
function labour(s, i, t, b, full, wits, dt) {
  const A = s.agents;
  const F = s.folk;
  const w = WORKS[b.kind];
  if (b.kind === "hunters") return hunt(s, i, t, b, full, wits, dt);
  if (b.kind === "woodcutters") {
    if (fells(s, i, t, b.x, b.y, WOODS_REACH, full, wits, dt)) return;
    // Every tree has its people: they wait at the camp, or bring in what they have.
    if (F.amount[i] > 0) return haul(s, i, t, dt);
    F.task[i] = TASK.work;
    stand(s, i, b, w.room + 0.6, dt);
    if (F.fed[i] < EATS_AT) eat(s, i, t, dt);
    return;
  }
  F.task[i] = TASK.walk;
  // A landing's people paddle out, each to a place of its own.
  const deep = b.kind === "canoes" ? s.sites[b.site].deep : null;
  const a = A.id[i] * 2.4;
  const got = deep ? walk(s, i, deep.x + Math.cos(a) * 2.6, deep.y + Math.sin(a) * 2.6, trot(s, i), 0.8, dt) : stand(s, i, b, (b.kind === "field" ? 0.6 + (A.id[i] % 3) * 0.7 : w.room) + 0.5, dt);
  if (got < 0) {
    // Cut off from it: they come home, and somebody is told.
    F.job[i] = 0;
    s.tell({ type: "cutoff", tribe: t.id, what: b.kind, id: b.id, x: b.x, y: b.y });
    return;
  }
  if (got === 0) return;
  F.task[i] = TASK.work;
  if (F.fed[i] < EATS_AT && !isOut(b) && eat(s, i, t, dt)) return;
  if (b.kind === "watch" || b.kind === "mill") return;
  if (b.kind === "school" || b.kind === "market") {
    did(t, b.kind === "school" ? "talk" : "trade", dt * wits * (b.kind === "school" ? 1 : 0.06));
    return;
  }
  if (b.kind === "workshop") {
    const uses = 0.011 * dt;
    if (t.tools >= 0.995 || t.goods.stone < uses || t.goods.wood < uses) {
      did(t, "make", dt * wits * 0.3);
      return;
    }
    t.goods.stone -= uses;
    t.goods.wood -= uses * 0.5;
    t.tools = Math.min(1, t.tools + 0.0042 * F.hands[i] * dt);
    did(t, "make", dt * wits);
    knock(s, i, dt, 0.9);
    return;
  }
  if (b.kind === "field") return till(s, i, t, b, full, wits, dt);
  const site = s.sites[b.site];
  const good = laidByAs(SITES[site.kind].good);
  const season = yieldOf(s.almanac, b.kind, s.season.k);
  const left = b.kind === "pen" ? Math.min(1, s.animals(site.id) / 3) : fullness(s.bedOf(b));
  let pace = (w.gives ?? 0.1) * workPace(t.lore.known) * F.hands[i] * season * left * (1 + 0.4 * t.tools) * (0.85 + 0.15 * site.rich);
  // Props for the galleries, sledges and wedges.
  const digs = w.work === "stone" && t.lore.has("quarrying");
  if (digs) {
    pace *= 1.5;
    t.goods.wood = Math.max(0, t.goods.wood - 0.002 * dt);
  }
  if (b.kind === "gatherers" && t.lore.has("herbs")) pace *= 0.95;
  if (w.work === "fish") {
    if (t.lore.has("nets")) pace *= 1.5;
    t.goods.wood = Math.max(0, t.goods.wood - 0.002 * dt);
  }
  const take = Math.min(pace * dt, full - F.amount[i]);
  F.load[i] = LOADS[good];
  F.fare[i] = FARE_OF[b.kind] ?? 0;
  F.amount[i] += take;
  if (b.kind !== "pen") {
    const bed = s.bedOf(b);
    bed.stock = Math.max(0, bed.stock - take * (digs ? 0.67 : 1));
  }
  did(t, w.work, dt * wits);
  if (good === "food") {
    // Bent to the ground, picking.
    A.eating[i] = 1;
    A.doing[i] = DO.graze;
  } else knock(s, i, dt, w.work === "stone" ? 1.5 : 1.2);
}

/** How much more than a tribe's a harvest is, on the same earth. @param {TribalStage} s @param {Tribe} t */
export const harvest = (s, t) => (t.lore.has("manure") ? 1.25 : 1) * (t.lore.has("plough") ? 1.2 : 1) * (s.kept(t, "mill") ? 1.2 : 1);

/** A spell in the fields: sowing, then care, then the harvest, each in its quarter of the year. @param {TribalStage} s @param {number} i @param {Tribe} t @param {Building} b @param {number} full @param {number} wits @param {number} dt */
function till(s, i, t, b, full, wits, dt) {
  const A = s.agents;
  const F = s.folk;
  const { k } = s.season;
  const pace = F.hands[i] * (1 + 0.4 * t.tools) * (k !== 2 && t.lore.has("hoes") ? 1.8 : 1) * (k !== 2 && t.lore.has("plough") ? 2 : 1) * dt;
  if (k === 2) {
    const whole = CROP * s.almanac.crops * b.rich * harvest(s, t);
    const take = Math.min(REAPS * pace, full - F.amount[i], b.crop * whole);
    if (take <= 0) return F.amount[i] > 0 ? haul(s, i, t, dt) : undefined;
    F.load[i] = LOADS.food;
    F.fare[i] = FARE_OF[b.kind];
    F.amount[i] += take;
    b.crop = Math.max(0, b.crop - take / whole);
  } else if (k === 0) {
    if (b.crop >= SOWN) return;
    // Without wood for sticks and fences it goes slowly.
    const more = Math.min(SOWN - b.crop, (SOWN * pace * (t.goods.wood > 0.1 ? 1 : 0.5)) / SOWS);
    t.goods.wood = Math.max(0, t.goods.wood - (SOW_WOOD * (t.lore.has("hoes") ? 1.3 : 1) * more) / SOWN);
    b.crop = b.sown = b.crop + more;
  } else if (k === 1) {
    // Dug too late for sowing, it still gives a little.
    const most = b.sown + 1 - SOWN;
    if (b.crop >= most) return;
    b.crop = Math.min(most, b.crop + ((1 - SOWN) * pace) / (TENDS * (t.lore.has("manure") ? 1.2 : 1)));
  } else return;
  did(t, "farm", dt * wits);
  A.eating[i] = 1;
  A.doing[i] = DO.graze;
}

/**
 * A spell at felling trees about a place: the one it has begun, or the next. False when there is none for it.
 * @param {TribalStage} s @param {number} i @param {Tribe} t @param {number} x @param {number} y @param {number} reach @param {number} full @param {number} wits @param {number} dt
 */
function fells(s, i, t, x, y, reach, full, wits, dt) {
  const A = s.agents;
  const F = s.folk;
  let tree = F.tree[i] ? s.woods.trees[F.tree[i] - 1] : null;
  if (!tree || (!stands(tree) && !lying(tree))) {
    // Nobody looks round more than now and then.
    F.tree[i] = 0;
    if ((s.ticks + i) % 5) return true;
    tree = s.treeFor(t, A.x[i], A.y[i], x, y, reach);
    if (!tree) return false;
    F.tree[i] = tree.k + 1;
    tree.hands++;
  }
  chop(s, i, t, tree, full, wits, dt);
  return true;
}

/** At a tree: cut it through, and once it is down carry it off. @param {TribalStage} s @param {number} i @param {Tribe} t @param {import("./tribal-woods.js").Tree} tree @param {number} full @param {number} wits @param {number} dt */
function chop(s, i, t, tree, full, wits, dt) {
  const A = s.agents;
  const F = s.folk;
  if (F.task[i] !== TASK.build) F.task[i] = TASK.walk;
  const down = lying(tree);
  // A trunk on the ground is worked along its length.
  const along = down ? 0.8 + ((A.id[i] * 0.37) % 1) * Math.min(3, tree.height * 0.35) : 0;
  const [x, y] = [tree.x + Math.cos(tree.lies) * along, tree.y + Math.sin(tree.lies) * along];
  const got = stand(s, i, { x, y }, (down ? 0.25 : tree.girth) + A.radius[i] + 0.2, dt);
  if (got < 0) F.tree[i] = F.chops[i] = 0;
  if (got !== 1) return;
  if (F.task[i] !== TASK.build) F.task[i] = TASK.work;
  let pace = (WORKS.woodcutters.gives ?? 0.1) * workPace(t.lore.known) * F.hands[i] * yieldOf(s.almanac, "woodcutters", s.season.k) * (1 + 0.4 * t.tools) * dt;
  if (t.lore.has("edges")) pace *= t.lore.has("axes") ? 2 : 1.5;
  did(t, "wood", dt * wits);
  knock(s, i, dt, 1.2);
  if (!down) {
    tree.cut += pace / (CUTTING * tree.full * tree.grown);
    if (tree.cut >= 1) s.fell(t, tree, A.x[i], A.y[i]);
    return;
  }
  F.load[i] = LOADS.wood;
  F.fare[i] = 0;
  F.amount[i] += s.woods.take(tree, Math.min(pace / (1 - CUTTING), full - F.amount[i]));
}

/** Hunters: to what lies dead first, then after the nearest animal of their ground. @param {TribalStage} s @param {number} i @param {Tribe} t @param {Building} b @param {number} full @param {number} wits @param {number} dt */
function hunt(s, i, t, b, full, wits, dt) {
  const A = s.agents;
  const F = s.folk;
  const C = s.carcasses;
  F.task[i] = TASK.hunt;
  const site = s.sites[b.site];
  let best = -1;
  let least = 45;
  for (let c = 0; c < C.capacity; c++) {
    if (!C.id[c] || C.lineage[c] !== WILD + site.id || C.energy[c] < 0.05) continue;
    const d = Math.hypot(C.x[c] - A.x[i], C.y[c] - A.y[i]);
    if (d < least) [least, best] = [d, c];
  }
  if (best >= 0) {
    const got = walk(s, i, C.x[best], C.y[best], trot(s, i), A.length[i] * 0.6 + C.radius[best], dt);
    if (got < 1) return;
    const take = Math.min(0.9 * F.hands[i] * dt, C.energy[best], full - F.amount[i]);
    F.load[i] = LOADS.food;
    F.fare[i] = FARE_OF[b.kind];
    F.amount[i] += take;
    C.energy[best] -= take;
    A.eating[i] = 1;
    A.doing[i] = DO.scavenge;
    did(t, "hunt", dt * wits);
    return;
  }
  let prey = -1;
  least = Infinity;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || A.lineage[j] !== WILD + site.id || A.growth[j] < 0.7) continue;
    // Each looks at them from its own side, so they do not all run after one.
    const d = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) + ((A.id[i] * 7 + A.id[j] * 3) % 5);
    if (d < least) [least, prey] = [d, j];
  }
  if (prey < 0) {
    // None left: they wait at their camp, or take home what they have.
    if (F.amount[i] > 0.5) return haul(s, i, t, dt);
    stand(s, i, b, 1.6, dt);
    if (F.fed[i] < EATS_AT) eat(s, i, t, dt);
    return;
  }
  const d = Math.hypot(A.x[prey] - A.x[i], A.y[prey] - A.y[i]) - A.radius[prey];
  const reach = t.lore.has("throwing") && A.handy[i] ? 4.5 : 1.1 + A.length[i] * 0.5;
  A.goal[i] = prey;
  A.goalId[i] = A.id[prey];
  // Up to it softly, then a rush.
  const got = walk(s, i, A.x[prey], A.y[prey], d < SHY + 1.5 ? A.sprint[i] * 0.95 : trot(s, i), reach + A.radius[prey], dt);
  if (got < 0) F.job[i] = 0;
  did(t, "hunt", dt * wits);
  F.swing[i] -= dt;
  if (got !== 1 || F.swing[i] > 0) return;
  face(s, i, A.x[prey], A.y[prey], 1);
  F.swing[i] = 1.2;
  A.bites[i]++;
  A.wounds[prey]++;
  if (reach > 4) s.tell({ type: "throw", id: A.id[i], other: A.id[prey], x: A.x[i], y: A.y[i] });
  A.health[prey] -= A.toughness[prey] * 0.24 * (A.bite[i] / s.norm.bite) ** 0.5 * (1 + 0.4 * t.tools) * s.fates.range(0.7, 1.3);
  if (s.fates.chance(0.05)) {
    A.health[i] -= A.toughness[i] * 0.16;
    A.wounds[i]++;
  }
  if (A.health[prey] <= 0) s.die(prey, "hunted", Math.max(8, Math.min(30, 9 * Math.sqrt(A.mass[prey] / 5))));
}

/** Home with what one has. @param {TribalStage} s @param {number} i @param {Tribe} t @param {number} dt */
function haul(s, i, t, dt) {
  const A = s.agents;
  const F = s.folk;
  F.task[i] = TASK.haul;
  const h = s.nearestStore(t, A.x[i], A.y[i], true, LOADED[F.load[i]] === "wood");
  if (!h) {
    F.amount[i] = F.load[i] = 0;
    return;
  }
  const got = walk(s, i, h.x, h.y, trot(s, i), WORKS[h.kind].room + 0.6, dt);
  if (got === 0) return;
  const good = /** @type {"food" | "wood" | "stone"} */ (LOADED[F.load[i]]);
  if (good && got > 0) {
    const had = t.goods[good];
    // What there is no room for is left to lie.
    t.goods[good] = Math.min(t.room, had + F.amount[i]);
    t.came[good] += t.goods[good] - had;
    s.tell({ type: "brought", tribe: t.id, what: good, n: F.amount[i], id: A.id[i], x: A.x[i], y: A.y[i] });
  }
  F.amount[i] = F.load[i] = 0;
  F.task[i] = TASK.walk;
  // Home anyway: they eat before they go out again.
  if (F.fed[i] < EATS_AT + 0.2 && h.kind !== "woodcutters") eat(s, i, t, dt);
}

/** Eat from the store, or go to it; true while one is about it. @param {TribalStage} s @param {number} i @param {Tribe} t @param {number} dt */
function eat(s, i, t, dt) {
  const A = s.agents;
  const F = s.folk;
  // Nobody queues at an empty store.
  if (t.goods.food <= (F.task[i] === TASK.eat ? 0.05 : 0.6)) return false;
  const h = s.nearestStore(t, A.x[i], A.y[i]);
  if (!h) return false;
  const got = walk(s, i, h.x, h.y, trot(s, i), WORKS[h.kind].room + 1.2, dt);
  if (got < 0) return false;
  F.task[i] = TASK.eat;
  if (got === 0) return true;
  face(s, i, h.x, h.y, dt);
  A.eating[i] = 1;
  A.doing[i] = DO.scavenge;
  const child = A.growth[i] < GROWN ? 0.55 : 1;
  const worth = t.lore.has("cooking") && t.lit ? 1.25 : 1;
  const want = Math.min(1 - F.fed[i], 0.22 * dt);
  const uses = Math.min(t.goods.food, (want * FULL * child) / worth);
  t.goods.food -= uses;
  F.fed[i] += (uses * worth) / (FULL * child);
  return F.fed[i] < 0.97;
}

/** What one with no work finds to eat about the hearth: most of a meal while things grow, next to nothing when they do not. @param {TribalStage} s @param {number} i @param {number} dt */
function forage(s, i, dt) {
  const F = s.folk;
  if (F.fed[i] < 0.9) F.fed[i] += (EATS / YEAR / FULL) * dt * FINDS * (FINDS_ANYWAY + (1 - FINDS_ANYWAY) * s.almanac.green[s.season.k]);
}

/** Stroll about the hearth, and sit. @param {TribalStage} s @param {number} i @param {Tribe} t @param {number} r @param {number} dt */
function potter(s, i, t, r, dt) {
  const A = s.agents;
  const F = s.folk;
  F.stroll[i] -= dt;
  const h = s.nearestHome(t, A.x[i], A.y[i]);
  const [hx, hy] = h ? [h.x, h.y] : [t.x, t.y];
  if (F.stroll[i] <= 0 || Math.hypot(F.strollX[i] - hx, F.strollY[i] - hy) > r + 8) {
    F.stroll[i] = s.fates.range(5, 18);
    const a = s.fates.next() * Math.PI * 2;
    const d = s.fates.range(1.7, r);
    F.strollX[i] = hx + Math.cos(a) * d;
    F.strollY[i] = hy + Math.sin(a) * d;
    if (!s.ground.isOpen(F.strollX[i], F.strollY[i])) [F.strollX[i], F.strollY[i]] = [hx + 1.6, hy];
  }
  if (walk(s, i, F.strollX[i], F.strollY[i], A.walk[i] * 0.7 * A.size[i], 0.4, dt) !== 0) face(s, i, hx, hy, dt * 0.5);
}

/** Hunger, cold, wounds, growing and growing old. False when it dies of it. @param {TribalStage} s @param {number} i @param {Tribe} t @param {number} dt */
function live(s, i, t, dt) {
  const A = s.agents;
  const F = s.folk;
  A.age[i] += dt;
  if ((F.stale[i] -= dt) <= 0) {
    F.stale[i] = 1.5;
    if (A.growth[i] < 1) {
      const was = A.toughness[i];
      // A hungry child does not grow.
      A.growth[i] = Math.min(1, A.growth[i] + (F.fed[i] > 0.15 ? 1.5 / GROWS : 0));
      A.rescale(i);
      A.health[i] *= A.toughness[i] / was;
    }
    F.measure(s, i);
  }
  // On the road one eats what was packed (`send` in tribal-dealings.js).
  F.fed[i] = Math.max(0, F.fed[i] - (EATS / YEAR / FULL) * dt * (F.party[i] ? 0.2 : F.scout[i] || (F.builds[i] && s.byId.get(F.builds[i])?.kind === "outpost") || F.storm[i] || (F.arm[i] && F.posted[i]) ? 0.4 : 1));
  A.energy[i] = F.fed[i] * A.store[i];
  let cold = 0;
  let thirst = 0;
  if (s.bites.chill > 0.01 || s.bites.dry > 0.01) {
    const stone = t.lore.has("masonry");
    const roof = Math.min(1, t.beds / Math.max(1, t.people)) * (stone ? 0.4 : 0.3);
    // Water has to be fetched while the rains fail: the further it is the harder, and jars and shade help.
    thirst = s.bites.dry * Math.max(0, Math.min(1, (t.water - WATER_NEAR) / WATER_FAR) - roof - (t.lore.has("pottery") ? 0.35 : 0));
    cold = s.bites.chill * Math.max(0, 1 - (t.lit ? 0.42 : 0) - roof - (t.lore.has("hides") ? 0.2 : 0)) * (A.growth[i] < GROWN ? 1.2 : 1);
    // Thin skins feel the cold more, but only where there is some.
    cold = s.bites.chill > 0.01 ? Math.max(0, cold - F.hardy[i]) : 0;
  }
  F.cold[i] = cold;
  F.thirst[i] = thirst;
  F.nerve[i] = Math.min(1, F.nerve[i] + 0.03 * dt);
  const whole = A.toughness[i];
  let change = 0;
  if (F.fed[i] <= 0) change -= 0.0075;
  change -= cold * 0.0085 + thirst * 0.0055;
  if (F.fed[i] > 0.2 && cold < 0.08 && thirst < 0.12) change += 0.0035 * (t.lore.has("herbs") ? 3 : 1);
  if (A.health[i] < whole * 0.9 && change > 0) did(t, "heal", dt * 0.4);
  A.health[i] = Math.min(whole, A.health[i] + change * whole * dt);
  if (A.health[i] <= 0) {
    s.die(i, F.fed[i] <= 0 ? "hunger" : cold > 0.02 ? "cold" : thirst > 0.02 ? "thirst" : "wounds");
    return false;
  }
  if (A.age[i] > F.life[i]) {
    s.die(i, "age");
    return false;
  }
  return true;
}

/** How many a works has a use for now: a field that is sown, tended or reaped lets its people go until it wants them again. @param {TribalStage} s @param {Building} b */
export function wants(s, b) {
  if (b.kind !== "field") return b.staff;
  const { k } = s.season;
  const busy = k === 0 ? b.crop < SOWN : k === 1 ? b.crop < b.sown + 1 - SOWN : k === 2 && b.crop > 0;
  return busy ? b.staff : 0;
}

/** Who works where: places are filled from those with nothing to do, nearest first, and those too many are let go. @param {TribalStage} s @param {Tribe} t */
export function assign(s, t) {
  const A = s.agents;
  const F = s.folk;
  /** @param {number} i */
  const free = (i) => A.alive[i] && A.lineage[i] === t.id && A.growth[i] >= GROWN && !F.party[i] && !F.posted[i] && !F.arm[i] && !F.scout[i] && !F.chops[i];
  /** The nearest who could come. @param {Building} b @param {boolean} busy whether those with a place elsewhere count */
  const nearest = (b, busy) => {
    let best = -1;
    let least = Infinity;
    for (let i = 0; i < A.highWater; i++) {
      if (!free(i) || F.builds[i] || (!busy && F.job[i])) continue;
      const d = Math.hypot(A.x[i] - b.x, A.y[i] - b.y) + (F.amount[i] > 0 ? 15 : 0);
      if (d < least) [least, best] = [d, i];
    }
    return best;
  };
  for (const b of s.buildings) {
    if (b.tribe !== t.id) continue;
    if (b.built < 1 || b.mend) {
      let n = 0;
      for (let i = 0; i < A.highWater; i++) if (A.alive[i] && F.builds[i] === b.id) n++;
      // One comes away from other work if nobody is free.
      for (; n < (b.mend ? 2 : 3); n++) {
        const i = nearest(b, n === 0);
        if (i < 0) break;
        F.builds[i] = b.id;
      }
      if (b.built < 1) continue;
    }
    if (!WORKS[b.kind].staff) continue;
    for (let i = A.highWater - 1; i >= 0 && b.here > wants(s, b); i--) {
      if (!A.alive[i] || F.job[i] !== b.id) continue;
      F.job[i] = 0;
      b.here--;
    }
  }
  // Places are filled in turn, one to each, so that no works stands empty while another is full.
  for (let round = 0; round < 6; round++) {
    let any = false;
    for (const b of s.buildings) {
      if (b.tribe !== t.id || b.built < 1 || b.here >= wants(s, b) || b.here > round) continue;
      const i = nearest(b, false);
      if (i < 0) return;
      F.job[i] = b.id;
      b.here++;
      any = true;
    }
    if (!any && round > 4) break;
  }
  // Whoever is left with nothing to do lends a hand where fields are sown, tended or reaped, and is let go above as soon as
  // another works wants them.
  for (const b of s.buildings) {
    if (b.tribe !== t.id || b.built < 1 || b.kind !== "field" || !wants(s, b)) continue;
    while (b.here < WORKS.field.staff) {
      const i = nearest(b, false);
      if (i < 0) return;
      F.job[i] = b.id;
      b.here++;
    }
  }
}

/** An animal's step: it grazes about its ground, and runs from people unless it is penned. @param {TribalStage} s @param {number} i @param {number} dt */
export function wild(s, i, dt) {
  const A = s.agents;
  const F = s.folk;
  const site = s.sites[A.lineage[i] - WILD];
  F.stale[i] -= dt;
  if (F.stale[i] <= 0) {
    F.stale[i] = 1.5;
    if (A.growth[i] < 1) {
      const was = A.toughness[i];
      A.growth[i] = Math.min(1, A.growth[i] + 1.5 / 200);
      A.rescale(i);
      A.health[i] *= A.toughness[i] / was;
    }
    A.health[i] = Math.min(A.toughness[i], A.health[i] + A.toughness[i] * 0.004);
  }
  const works = s.worksOn(site.id);
  const tame = !!works && works.kind === "pen" && works.built >= 1;
  F.fleeing[i] -= dt;
  // While the rains fail they stay by the water, if there is any near, and think twice before they leave it.
  const dry = tame ? 0 : s.bites.dry;
  const shy = SHY * (1 - THIRSTY * dry);
  const at = dry > 0.25 ? s.drinks(site) : site;
  if (!tame && F.fleeing[i] < -4) {
    // Hunters are feared, and those who only pass by a little.
    const n = s.grid.gather(A.x[i], A.y[i], shy, A.x, A.y, s.near);
    let from = -1;
    let near = shy;
    for (let k = 0; k < n; k++) {
      const j = s.near.index[k];
      if (A.lineage[j] >= WILD || !A.alive[j]) continue;
      const d = Math.sqrt(s.near.d2[k]) + (F.task[j] === TASK.hunt ? 0 : 3.5);
      if (d < near) [near, from] = [d, j];
    }
    if (from >= 0) {
      F.fleeing[i] = RUNS;
      const away = Math.atan2(A.y[i] - A.y[from], A.x[i] - A.x[from]);
      F.strollX[i] = A.x[i] + Math.cos(away) * 14;
      F.strollY[i] = A.y[i] + Math.sin(away) * 14;
      if (Math.hypot(F.strollX[i] - at.x, F.strollY[i] - at.y) > RANGE || !s.ground.isOpen(F.strollX[i], F.strollY[i])) {
        F.strollX[i] = at.x;
        F.strollY[i] = at.y;
      }
    }
  }
  if (F.fleeing[i] > 0) {
    if (walk(s, i, F.strollX[i], F.strollY[i], A.sprint[i] * 0.72 * A.size[i], 1, dt) !== 0) F.fleeing[i] = 0;
    return;
  }
  F.stroll[i] -= dt;
  if (F.stroll[i] <= 0) {
    F.stroll[i] = s.fates.range(6, 20);
    const a = s.fates.next() * Math.PI * 2;
    const d = s.fates.range(tame ? 1.2 : 1, tame ? 2 : at === site ? 9 : 5);
    const x = at.x + Math.cos(a) * d;
    const y = at.y + Math.sin(a) * d;
    if (s.ground.isOpen(x, y)) [F.strollX[i], F.strollY[i]] = [x, y];
  }
  if (walk(s, i, F.strollX[i], F.strollY[i], A.walk[i] * 0.6 * A.size[i], 0.6, dt) !== 0) {
    A.eating[i] = 1;
    A.doing[i] = DO.graze;
  }
}
