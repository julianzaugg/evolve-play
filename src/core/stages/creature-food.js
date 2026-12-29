// @ts-check
// What plant eaters live on, by squares: the edible mass of the plants really standing on the patch (`createFlora`), in two
// layers, the low one any mouth reaches and the high one (leaves off the ground) only a tall body's; the grass between them,
// which any mouth crops and which is drawn as short as it is eaten (`grassAt`); and fruit (creature-forage.js).
// Eaten squares regrow towards what stands there, faster on fertile, moist ground. A world with no plants falls back to
// its fertility and moisture alone. The stage only calls `find`, `take` and `regrow`, so what feeds it can change.
// Energies are in the stage's joules.

import { emptySample } from "../world.js";
import { createForage } from "./creature-forage.js";

/** Edge of a square, metres. */
export const FOOD_CELL = 6;
/** Energy of one unit of a plant's edible mass. */
export const PLANT_ENERGY = 520;
/** Leaves lower than this are within any body's reach, metres. */
const LOW = 0.4;
/** The most one square holds in a layer: plants past this shade each other out. */
const FULLEST = 9000;
/** Energy of the grass on a square of the best ground. */
const GRASS = 4200;
/** How much faster fruit goes down than leaves. */
export const FRUIT_PACE = 3;
/** Seconds a bare square on the best ground takes to regrow by about two thirds. */
const REGROW = 320;
/** Poor ground still regrows at this share of the best ground's pace. */
const POOR = 0.25;

/**
 * @param {import("./creature-ground.js").Ground} ground
 * @param {import("../flora.js").Flora} flora
 * @param {import("../rng.js").Rng | null} [rng] where the fruit stands is drawn from it; none without
 */
export function createFood(ground, flora, rng = null) {
  const { chart, size, surface } = ground;
  const cols = Math.ceil(size / FOOD_CELL);
  const n = cols * cols;
  const cap = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  /** How high the high layer hangs in each square (mass-weighted), metres. */
  const hang = new Float64Array(n);
  const pace = new Float64Array(n);
  const p = [0, 0];
  const d = [0, 0, 0];
  const at = (/** @type {number} */ x, /** @type {number} */ y) => Math.max(0, Math.min(cols - 1, Math.floor(y / FOOD_CELL))) * cols + Math.max(0, Math.min(cols - 1, Math.floor(x / FOOD_CELL)));
  for (const q of flora.near(ground.site.dir, ground.radius)) {
    chart.fromDir(q.x, q.y, q.z, p);
    if (!ground.isOpen(p[0], p[1])) continue;
    const c = at(p[0], p[1]);
    // A plant's poison spoils part of it.
    const worth = q.edible * PLANT_ENERGY * (1 - 0.6 * q.toxin);
    if (q.reach <= LOW) cap[0][c] += worth;
    else {
      cap[1][c] += worth;
      hang[c] += worth * q.reach;
    }
  }
  const sample = emptySample();
  for (let c = 0; c < n; c++) {
    if (cap[1][c] > 0) hang[c] /= cap[1][c];
    const x = ((c % cols) + 0.5) * FOOD_CELL;
    const y = (Math.floor(c / cols) + 0.5) * FOOD_CELL;
    chart.toDir(x, y, d);
    surface.climateInto(sample, d[0], d[1], d[2], surface.elevation(d[0], d[1], d[2], 7));
    const good = Math.min(1, sample.nutrients * 1.3) * Math.min(1, sample.moisture * 1.5);
    pace[c] = (POOR + (1 - POOR) * good) / REGROW;
    if (!flora.species.length && ground.isOpen(x, y)) cap[0][c] = good * 900;
    if (flora.species.length) {
      // As much of the square as is dry.
      let dry = 0;
      for (const [ox, oy] of [[0, 0], [2, 2], [-2, 2], [2, -2], [-2, -2]]) if (ground.isOpen(x + ox, y + oy)) dry += 0.2;
      cap[2][c] = GRASS * dry * (0.35 + 0.65 * good);
    }
    cap[0][c] = Math.min(FULLEST, cap[0][c]);
    cap[1][c] = Math.min(FULLEST, cap[1][c]);
  }
  const stock = cap.map((l) => Float64Array.from(l));
  /** The fruit. */
  const forage = rng ? createForage(ground, rng, at) : null;

  /** Energy of the leaves and grass a body could take from a square. @param {number} c @param {number} reach @param {number} digests */
  const leaves = (c, reach, digests) =>
    Math.max(0, stock[0][c] - cap[0][c] * (1 - digests)) + Math.max(0, stock[2][c] - cap[2][c] * (1 - digests)) + (hang[c] <= reach ? Math.max(0, stock[1][c] - cap[1][c] * (1 - digests)) : 0);
  /** Energy of the fruit it could pick there. @param {number} c @param {number} reach */
  const fruit = (c, reach) => {
    const k = forage ? forage.at(c) : -1;
    return k < 0 ? 0 : /** @type {import("./creature-forage.js").Forage} */ (forage).within(k, reach);
  };

  /** The last place `find` found. */
  const found = { cell: -1, x: 0, y: 0, value: 0 };
  return {
    cols,
    cap,
    stock,
    hang,
    found,
    forage,
    cellAt: at,
    /** How long the grass is, 0 cropped to the root .. 1, between the squares' own. @param {number} x @param {number} y */
    grassAt(x, y) {
      const u = x / FOOD_CELL - 0.5;
      const v = y / FOOD_CELL - 0.5;
      const i = Math.max(0, Math.min(cols - 2, Math.floor(u)));
      const j = Math.max(0, Math.min(cols - 2, Math.floor(v)));
      const a = Math.max(0, Math.min(1, u - i));
      const b = Math.max(0, Math.min(1, v - j));
      const g = (/** @type {number} */ c) => (cap[2][c] > 0 ? stock[2][c] / cap[2][c] : 1);
      const c = j * cols + i;
      return (g(c) * (1 - a) + g(c + 1) * a) * (1 - b) + (g(c + cols) * (1 - a) + g(c + cols + 1) * a) * b;
    },
    /** How far a place is from a square's edge, metres; 0 inside it. @param {number} c @param {number} x @param {number} y */
    awayFrom: (c, x, y) => Math.hypot(Math.max(0, Math.abs(((c % cols) + 0.5) * FOOD_CELL - x) - FOOD_CELL / 2), Math.max(0, Math.abs((Math.floor(c / cols) + 0.5) * FOOD_CELL - y) - FOOD_CELL / 2)),
    /**
     * Energy a body could take from a square: what is within its reach, down to what it cannot digest.
     * @param {number} c
     * @param {number} reach metres the mouth reaches up
     * @param {number} digests 0..1 the share of a plant it can live on: a small gut needs the tender parts, a big one
     *   takes the stalks too
     */
    stockAt: (c, reach, digests) => leaves(c, reach, digests) + fruit(c, reach),
    leavesAt: leaves,
    fruitAt: fruit,
    /**
     * The square within a distance that pays best for the time it takes, walk and meal together; the answer is in `found`,
     * its `value` the share of the body's eating pace it would come to.
     * @param {number} x
     * @param {number} y
     * @param {number} range metres
     * @param {number} reach
     * @param {number} digests
     * @param {number} enough energy that would do for now: more than that in one square is no better
     * @param {number} walk metres a second
     * @param {number} eats joules a second
     * @returns {boolean}
     */
    find(x, y, range, reach, digests, enough, walk, eats) {
      found.cell = -1;
      found.value = 0;
      const ci = Math.floor(x / FOOD_CELL);
      const cj = Math.floor(y / FOOD_CELL);
      const k = Math.ceil(range / FOOD_CELL);
      for (let j = Math.max(0, cj - k); j <= Math.min(cols - 1, cj + k); j++) {
        for (let i = Math.max(0, ci - k); i <= Math.min(cols - 1, ci + k); i++) {
          const c = j * cols + i;
          const s = leaves(c, reach, digests);
          const f = fruit(c, reach);
          if (s + f < 15) continue;
          const fx = (i + 0.5) * FOOD_CELL;
          const fy = (j + 0.5) * FOOD_CELL;
          const dist = Math.hypot(fx - x, fy - y);
          if (dist > range + FOOD_CELL) continue;
          const meal = Math.min(s, enough) / eats;
          const picks = Math.min(f, enough) / eats;
          // Fruit is had in a third of the time.
          const value = Math.max(meal / (meal + 1 + dist / walk), picks / (picks / FRUIT_PACE + 1 + dist / walk));
          if (value <= found.value) continue;
          found.cell = c;
          found.x = fx;
          found.y = fy;
          found.value = value;
        }
      }
      return found.cell >= 0;
    },
    /** Take up to `want` energy from a square's leaves and grass; herbs first, then grass, then what hangs. @param {number} c @param {number} reach @param {number} digests @param {number} want */
    take(c, reach, digests, want) {
      const a = Math.min(want, Math.max(0, stock[0][c] - cap[0][c] * (1 - digests)));
      stock[0][c] -= a;
      const g = Math.min(want - a, Math.max(0, stock[2][c] - cap[2][c] * (1 - digests)));
      stock[2][c] -= g;
      if (a + g >= want || hang[c] > reach) return a + g;
      const b = Math.min(want - a - g, Math.max(0, stock[1][c] - cap[1][c] * (1 - digests)));
      stock[1][c] -= b;
      return a + g + b;
    },
    /** @param {number} dt */
    regrow(dt) {
      forage?.tick(dt);
      for (let l = 0; l < 3; l++) {
        const s = stock[l];
        const full = cap[l];
        for (let c = 0; c < n; c++) if (s[c] < full[c]) s[c] = Math.min(full[c], s[c] + (full[c] - s[c]) * pace[c] * dt);
      }
    },
    /** Energy standing now, and when nothing has been eaten. */
    totals() {
      let now = 0;
      let full = 0;
      for (let l = 0; l < 3; l++) for (let c = 0; c < n; c++) (now += stock[l][c]), (full += cap[l][c]);
      return { now, full };
    },
  };
}

/** @typedef {ReturnType<typeof createFood>} CreatureFood */
