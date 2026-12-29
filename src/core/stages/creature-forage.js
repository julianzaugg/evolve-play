// @ts-check
// Fruit (the user, 2026-12-29: food that can be seen, and seen to go). Berry bushes stand about the patch in thickets of one
// kind, and here and there a tall fruit tree whose fruit hangs out of most mouths' reach: it drops one now and then, a tall
// body picks it, and one with a stick knocks it down (creature-tools.js). Every fruit is there to be counted: the drawing
// shows as many as there are, whoever ate the rest. Fruit is a quick rich meal; leaves and grass are slow.
//
// Sites follow from the seed and the ground alone. No more than one stands in a square of food (creature-food.js), which is
// how wild creatures find them by the same looking they do for any plant.

/** @typedef {import("./creature-ground.js").Ground} Ground */
/** @typedef {import("../rng.js").Rng} Rng */

/** Thickets of bushes, how many bushes in each, and fruit trees, for a whole patch of dry land. */
const THICKETS = 22;
const BUSHES = Object.freeze([2, 5]);
const TREES = 16;
/** Kinds of berry a world has, and one more on its trees. */
export const BERRIES = 3;
/** Energy in one fruit, joules, and how many a full plant bears. */
export const FRUIT = 240;
const BEARS = Object.freeze([7, 12]);
/** The most fruits any mouth takes in a second: they are picked one by one. */
export const PICKS = 1.8;
/** Seconds for a bush to set one fruit again, and a tree. */
const SETS = 26;
const TREE_SETS = 20;
/** Seconds between fruits a laden tree drops by itself, and for one on the ground to rot away. */
const DROPS = 26;
const ROTS = 110;
/** How near a plant a mouth must be to pick from it, metres from its middle, besides the body's own radius. */
export const PICK = 1.25;
/** How far round the foot of a tree its fruit falls, metres. */
export const FALLS = 1.1;
/** How much of a bush is wood that a body cannot walk through, metres. */
const WOODY = 0.32;
/** Numbers the ground knows them by, apart from every plant and rock. */
const GROUND_ID = -1000;

/**
 * @param {Ground} ground
 * @param {Rng} rng its own stream
 * @param {(x: number, y: number) => number} cellAt the square of food a place is in
 */
export function createForage(ground, rng, cellAt) {
  const { size, radius } = ground;
  const half = size / 2;
  /** @type {{ x: number, y: number, tall: number, kind: number, bears: number, hangs: number, scale: number, turn: number }[]} */
  const sites = [];
  const taken = new Set();
  const spot = new Float64Array(2);
  /** Room for one there, and the ground's word that it is dry and clear. @param {number} x @param {number} y @param {number} room */
  const fits = (x, y, room) => {
    if (Math.hypot(x - half, y - half) > radius - 6 || taken.has(cellAt(x, y))) return false;
    for (const [ox, oy] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) if (!ground.isOpen(x + ox, y + oy)) return false;
    spot[0] = x;
    spot[1] = y;
    return !ground.clear(spot, room);
  };
  const place = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ tall, /** @type {number} */ kind, /** @type {Rng} */ r) => {
    taken.add(cellAt(x, y));
    sites.push({ x, y, tall, kind, bears: r.int(BEARS[0], BEARS[1] + 1), hangs: tall ? r.range(1.9, 2.6) : 0, scale: r.range(0.8, 1.2), turn: r.next() * Math.PI * 2 });
  };
  for (let k = 0; k < THICKETS; k++) {
    const r = rng.fork(`thicket${k}`);
    const kind = r.int(0, BERRIES);
    for (let t = 0; t < 30; t++) {
      const a = r.next() * Math.PI * 2;
      const d = Math.sqrt(r.next()) * radius;
      const [x, y] = [half + Math.cos(a) * d, half + Math.sin(a) * d];
      if (!fits(x, y, 1.1)) continue;
      const n = r.int(BUSHES[0], BUSHES[1] + 1);
      place(x, y, 0, kind, r);
      for (let q = 1, tries = 0; q < n && tries < 24; tries++) {
        const b = r.next() * Math.PI * 2;
        const e = r.range(4, 10);
        if (!fits(x + Math.cos(b) * e, y + Math.sin(b) * e, 1.1)) continue;
        place(x + Math.cos(b) * e, y + Math.sin(b) * e, 0, kind, r);
        q++;
      }
      break;
    }
  }
  for (let k = 0; k < TREES; k++) {
    const r = rng.fork(`tree${k}`);
    for (let t = 0; t < 30; t++) {
      const a = r.next() * Math.PI * 2;
      const d = Math.sqrt(r.next()) * radius;
      const [x, y] = [half + Math.cos(a) * d, half + Math.sin(a) * d];
      if (!fits(x, y, 2.2)) continue;
      place(x, y, 1, BERRIES, r);
      break;
    }
  }

  const n = sites.length;
  const f = (/** @type {(q: typeof sites[number]) => number} */ of) => Float64Array.from(sites, of);
  /** The plant in each square of food, or -1. */
  const inCell = new Map(sites.map((q, k) => [cellAt(q.x, q.y), k]));
  const F = {
    count: n,
    x: f((q) => q.x),
    y: f((q) => q.y),
    /** 1 for a tree, whose fruit hangs `hangs` metres up. */
    tall: Uint8Array.from(sites, (q) => q.tall),
    kind: Uint8Array.from(sites, (q) => q.kind),
    hangs: f((q) => q.hangs),
    scale: f((q) => q.scale),
    turn: f((q) => q.turn),
    bears: f((q) => q.bears),
    /** Energy in the fruit on the plant now, and in what lies under a tree. */
    on: f((q) => q.bears * FRUIT),
    down: new Float64Array(n),
    /** Seconds to a tree's next windfall. */
    next: f((q) => 5 + q.scale * 10),
    /** Goes up each time it is eaten from or knocked, so that the drawing shakes it. */
    shaken: new Uint16Array(n),
    /** The plant in a square of food, or -1. @param {number} c */
    at: (c) => inCell.get(c) ?? -1,
    /** Energy a mouth that reaches so high could pick. @param {number} k @param {number} reach metres */
    within: (k, reach) => F.down[k] + (F.hangs[k] <= reach ? F.on[k] : 0),
    /** Pick up to so much: what lies on the ground first. @param {number} k @param {number} reach @param {number} want @returns {number} */
    pick(k, reach, want) {
      const a = Math.min(want, F.down[k]);
      F.down[k] -= a;
      let got = a;
      if (got < want && F.hangs[k] <= reach) {
        const b = Math.min(want - got, F.on[k]);
        F.on[k] -= b;
        got += b;
      }
      return got;
    },
    /** Bring fruit down off a tree. @param {number} k @param {number} fruits how many at most @returns {number} how many fell */
    knock(k, fruits) {
      const fell = Math.min(fruits, Math.floor(F.on[k] / FRUIT));
      F.on[k] -= fell * FRUIT;
      F.down[k] += fell * FRUIT;
      F.shaken[k]++;
      return fell;
    },
    /** How near a plant's middle a body must be to pick from it, metres past its own radius: fruit that has fallen lies about its foot. @param {number} k */
    reachOf: (k) => (F.down[k] >= FRUIT * 0.05 ? PICK + FALLS * 0.7 : PICK),
    /** The nearest plant a body could pick from where it stands, with something on it for that mouth, or -1. @param {number} x @param {number} y @param {number} body its radius @param {number} reach */
    near(x, y, body, reach) {
      let best = -1;
      let least = Infinity;
      for (let k = 0; k < n; k++) {
        const d = Math.hypot(F.x[k] - x, F.y[k] - y);
        if (d < least && d < F.reachOf(k) + body && F.within(k, reach) >= FRUIT * 0.05) [least, best] = [d, k];
      }
      return best;
    },
    /** @param {number} dt */
    tick(dt) {
      for (let k = 0; k < n; k++) {
        const full = F.bears[k] * FRUIT;
        if (F.on[k] < full) F.on[k] = Math.min(full, F.on[k] + (FRUIT * dt) / (F.tall[k] ? TREE_SETS : SETS));
        if (!F.tall[k]) continue;
        if (F.down[k] > 0) F.down[k] = Math.max(0, F.down[k] - (FRUIT * dt) / ROTS);
        if ((F.next[k] -= dt) > 0) continue;
        F.next[k] = DROPS;
        if (F.on[k] > full * 0.6 && F.down[k] < FRUIT * 3) F.knock(k, 1);
      }
    },
  };
  for (let k = 0; k < n; k++) ground.block(GROUND_ID - k, F.x[k], F.y[k], F.tall[k] ? 0.24 : WOODY * F.scale[k]);
  return F;
}

/** @typedef {ReturnType<typeof createForage>} Forage */
