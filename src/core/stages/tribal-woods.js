// @ts-check
// The trees of a tribe's valley (docs/design/tribal-stage.md, "Wood"): the planet's own, every one of which can be felled.
// The world still says what would grow there; this keeps what people have done to it. A tree is cut through, falls and lies
// there until its wood is carried off, and leaves a stump and open ground. In a year or so a shoot comes up from it, unless
// something has been built there. Pure and deterministic.

import { plantStems } from "../plant-form.js";
import { FELLABLE, REGROWS, SPROUTS } from "./tribal-measures.js";

/** @typedef {import("../rng.js").Rng} Rng */

/**
 * @typedef {object} Tree
 * @property {number} k its place in the list
 * @property {number} id the plant's own number; one that the world does not know has one below -1
 * @property {boolean} own whether the world grew it
 * @property {number} x chart
 * @property {number} y
 * @property {[number, number, number]} dir unit direction from the planet's middle
 * @property {number} species
 * @property {number} size
 * @property {number} height metres, full grown
 * @property {number} spread
 * @property {number} turn
 * @property {number} girth radius of its trunk at the foot, metres
 * @property {number} full loads of wood in it, full grown
 * @property {number} stock loads it has now, standing or lying
 * @property {number} cut how far through it is, 0..1
 * @property {boolean} down whether it has been felled and has not come back
 * @property {number} since when it fell, seconds
 * @property {number} lies which way it fell, radians
 * @property {number} hands how many are at it
 * @property {number} grown how far it has come back, 0..1; 1 while it stands
 */

/** Edge of the squares wood is counted by, metres. */
const CELL = 8;
/** Loads within reach of a camp at least, or young trees are found for it. */
const HANDY_WOOD = 130;
const HANDY_FAR = 34;

/** Loads of wood in a tree so tall and so wide, metres. @param {number} height @param {number} spread */
export const woodIn = (height, spread) => Math.round(5 + 0.32 * height * spread);
/** Whether an axe has something to do on it. @param {Tree} t */
export const stands = (t) => t.grown >= FELLABLE;
/** Whether its wood lies on the ground. @param {Tree} t */
export const lying = (t) => t.down && t.stock > 0 && t.grown <= 0;

/**
 * @param {import("../flora.js").Flora} flora
 * @param {import("./creature-ground.js").Ground} ground
 * @param {number} reach metres from the middle of the valley
 */
export function createWoods(flora, ground, reach) {
  const { chart, size } = ground;
  const cols = Math.ceil(size / CELL);
  /** Loads of wood in each square, standing and lying. */
  const cells = new Float32Array(cols * cols);
  const cellAt = (/** @type {number} */ x, /** @type {number} */ y) => Math.max(0, Math.min(cols - 1, Math.floor(y / CELL))) * cols + Math.max(0, Math.min(cols - 1, Math.floor(x / CELL)));
  /** @type {Tree[]} */
  const trees = [];
  /** @type {Map<number, Tree>} */
  const byPlant = new Map();
  /** Those that are not as the world has them. @type {Set<Tree>} */
  const changed = new Set();
  /** Goes up whenever a tree falls, goes or grows: for whoever draws them. */
  let edition = 0;

  /** @param {number} species @param {number} size */
  const girthOf = (species, size) => {
    const s = flora.species[species];
    // The tallest of its stems: some have young ones about their foot.
    return Math.max(0.12, plantStems(s.genome, s.lineage)[0]?.radius ?? 0) * size;
  };

  /** What a square holds is changed by what a tree has now. @param {Tree} t @param {number} stock */
  function hold(t, stock) {
    cells[cellAt(t.x, t.y)] += stock - t.stock;
    t.stock = stock;
  }

  /** @param {{ id: number, own: boolean, x: number, y: number, dir: [number, number, number], species: number, size: number, height: number, spread: number, turn: number }} q */
  function add(q) {
    /** @type {Tree} */
    const t = { k: trees.length, ...q, girth: girthOf(q.species, q.size), full: woodIn(q.height, q.spread), stock: 0, cut: 0, down: false, since: 0, lies: 0, hands: 0, grown: 1 };
    trees.push(t);
    byPlant.set(t.id, t);
    hold(t, t.full);
    return t;
  }

  const p = [0, 0];
  for (const q of flora.near(ground.site.dir, reach, { strata: [0] })) {
    chart.fromDir(q.x, q.y, q.z, p);
    if (!ground.isOpen(p[0], p[1])) continue;
    add({ id: q.id, own: true, x: p[0], y: p[1], dir: [q.x, q.y, q.z], species: q.species, size: q.size, height: q.height, spread: q.spread, turn: q.turn });
  }

  /** Loads of wood within so many metres, about: by whole squares. @param {number} x @param {number} y @param {number} r */
  function woodBy(x, y, r) {
    let sum = 0;
    const [i0, i1] = [Math.max(0, Math.floor((x - r) / CELL)), Math.min(cols - 1, Math.floor((x + r) / CELL))];
    const [j0, j1] = [Math.max(0, Math.floor((y - r) / CELL)), Math.min(cols - 1, Math.floor((y + r) / CELL))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - y) <= r) sum += cells[j * cols + i];
    return sum;
  }

  return {
    trees,
    changed,
    cells,
    cols,
    CELL,
    woodBy,
    get edition() {
      return edition;
    },
    /** @param {number} plant a plant's own number */
    of: (plant) => byPlant.get(plant),

    /** Trees that stand within so many metres, trunk and all. @param {number} x @param {number} y @param {number} r */
    within: (x, y, r) => trees.filter((t) => stands(t) && Math.hypot(t.x - x, t.y - y) < r + t.girth),

    /**
     * Nobody is stuck at the start: where few trees stand near a camp there are some young ones, of the kinds that grow
     * round about.
     * @param {{ x: number, y: number }} home @param {Rng} r @param {(x: number, y: number) => boolean} fits
     */
    plant(home, r, fits) {
      const dir = chart.toDir(home.x, home.y, [0, 0, 0]);
      let kinds = flora.near(/** @type {[number, number, number]} */ (dir), 110, { strata: [0] }).slice(0, 14).map((q) => q.species);
      if (!kinds.length) kinds = flora.species.map((s, k) => (s.traits.stratum === 0 ? k : -1)).filter((k) => k >= 0);
      if (!kinds.length) return;
      // One stand of them, on one side of the camp.
      const way = r.next() * Math.PI * 2;
      for (let k = 0; k < 160 && woodBy(home.x, home.y, HANDY_FAR) < HANDY_WOOD; k++) {
        const a = way + r.range(-0.7, 0.7) + k * 0.02;
        const d = r.range(14, 27);
        const [x, y] = [home.x + Math.cos(a) * d, home.y + Math.sin(a) * d];
        if (!fits(x, y) || trees.some((t) => Math.hypot(t.x - x, t.y - y) < 2.4)) continue;
        const species = r.pick(kinds);
        const { traits } = flora.species[species];
        const s = Math.min(1, r.range(3.6, 5.4) / traits.height);
        const t = add({ id: -1000 - trees.length, own: false, x, y, dir: /** @type {[number, number, number]} */ (chart.toDir(x, y, [0, 0, 0])), species, size: s, height: traits.height * s, spread: traits.spread * s, turn: r.next() * 6.283 });
        ground.block(t.id, x, y, t.girth);
      }
    },

    /** It falls. @param {Tree} t @param {number} way radians @param {number} time */
    fell(t, way, time) {
      hold(t, t.full * t.grown);
      Object.assign(t, { cut: 0, down: true, since: time, lies: way, grown: 0 });
      changed.add(t);
      ground.unblock(t.id);
      edition++;
    },

    /** Some of the wood that lies there is taken; how much there was. @param {Tree} t @param {number} n */
    take(t, n) {
      const got = Math.min(n, t.stock);
      hold(t, t.stock - got < 1e-6 ? 0 : t.stock - got);
      if (!t.stock) edition++;
      return got;
    },

    /** By the second: shoots come up from stumps and grow. @param {number} time @param {number} dt @param {(t: Tree) => boolean} kept whether something has been built there */
    grow(time, dt, kept) {
      for (const t of changed) {
        if (time - t.since < SPROUTS || kept(t)) continue;
        // What nobody has fetched by now is rotten.
        if (t.grown <= 0 && t.stock) hold(t, 0);
        const [was, now] = [t.grown, Math.min(1, t.grown + dt / REGROWS)];
        t.grown = now;
        if (now >= FELLABLE) {
          if (was < FELLABLE) ground.block(t.id, t.x, t.y, t.girth);
          hold(t, t.full * now);
        }
        // It is drawn in steps.
        if (Math.floor(now * 12) !== Math.floor(was * 12)) edition++;
        if (now < 1) continue;
        t.down = false;
        changed.delete(t);
        edition++;
      }
    },
  };
}

/** @typedef {ReturnType<typeof createWoods>} Woods */
