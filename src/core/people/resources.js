// @ts-check
// What the planet has for a people to live on, and where (docs/design/peoples.md, "Sites"): a function of place alone, as
// its plants and rocks are, so nothing is stored and every stage finds the same ones. Groves lie where trees really stand,
// berries where there is most to eat, fishing banks on real shores; metals and fuel lie by a slow noise of their own, metal
// in high ground and fuel under old low wet land. All of them are there from the beginning: what a people knows decides
// which it can use, so the same valley opens up again and again (the user, 2026-12-23, after Empire Earth). Pure.

import { cellRandom, cellsNear } from "../flora.js";
import { createNoise3D } from "../noise.js";
import { cubeToSphere } from "../planet.js";
import { hashString128, Rng } from "../rng.js";
import { emptyWater } from "../waters.js";
import { emptySample } from "../world.js";

/** @typedef {"food" | "wood" | "stone" | "metal" | "fuel"} Good */

/** Every good a people deals in; the last two wait for the city and the World. @type {Readonly<Record<Good, { label: string, age: 0 | 1 | 2 }>>} */
export const GOODS = Object.freeze({
  food: Object.freeze({ label: "Food", age: 0 }),
  wood: Object.freeze({ label: "Wood", age: 0 }),
  stone: Object.freeze({ label: "Stone", age: 0 }),
  metal: Object.freeze({ label: "Metal", age: 1 }),
  fuel: Object.freeze({ label: "Fuel", age: 2 }),
});
/** Those a tribe has. @type {readonly ("food" | "wood" | "stone")[]} */
export const TRIBE_GOODS = Object.freeze(/** @type {const} */ (["food", "wood", "stone"]));

/**
 * @typedef {object} SiteKind
 * @property {string} label
 * @property {string} unknown what it is called by those who have no use for it yet
 * @property {Good} good
 * @property {string} needs the discovery that opens it, "" for none
 * @property {number} holds loads it has when full, at a richness of 1
 * @property {number} regrows seconds in which an empty one comes back by about two thirds: years, so that a people that stays must farm or look further; 0 never
 * @property {boolean} [breeds] comes back only as fast as what is left can breed: emptied, it hardly does
 */

/** @type {Readonly<Record<string, SiteKind>>} */
export const SITES = Object.freeze({
  berries: Object.freeze({ label: "Berry ground", unknown: "Berry ground", good: "food", needs: "", holds: 165, regrows: 2400 }),
  // Where trees stand thick, and where the earth is good. A tribe fells any tree and farms where it likes, so these are not
  // places it builds on: they say what lies there (`stands` in tribal-ground.js).
  grove: Object.freeze({ label: "Grove", unknown: "Grove", good: "wood", needs: "", holds: 130, regrows: 4000 }),
  outcrop: Object.freeze({ label: "Outcrop", unknown: "Outcrop", good: "stone", needs: "", holds: 200, regrows: 0 }),
  fishing: Object.freeze({ label: "Fishing bank", unknown: "Fish, out of reach", good: "food", needs: "hooks", holds: 130, regrows: 1100, breeds: true }),
  game: Object.freeze({ label: "Hunting ground", unknown: "Animals, too quick for bare hands", good: "food", needs: "spears", holds: 0, regrows: 0 }),
  soil: Object.freeze({ label: "Fertile ground", unknown: "Dark, soft earth", good: "food", needs: "planting", holds: 0, regrows: 0 }),
  // Ores outlast what a tribe digs, and fuel outlasts ores.
  copper: Object.freeze({ label: "Copper ore", unknown: "Strange green stone", good: "metal", needs: "metal", holds: 700, regrows: 0 }),
  iron: Object.freeze({ label: "Iron ore", unknown: "Heavy red stone", good: "metal", needs: "iron", holds: 1000, regrows: 0 }),
  coal: Object.freeze({ label: "Coal", unknown: "Black stone that marks the hands", good: "fuel", needs: "steam", holds: 2000, regrows: 0 }),
  oil: Object.freeze({ label: "Oil", unknown: "A black pool that stinks", good: "fuel", needs: "engines", holds: 3000, regrows: 0 }),
});

/** How well a site still gives, 0..1: what grows gets hard to find once two thirds are gone; rock is there until it is not. @param {{ kind: string, stock: number, holds: number }} q */
export const fullness = (q) => (!q.holds ? 1 : q.stock < 1 ? 0 : SITES[q.kind].regrows ? Math.min(1, q.stock / (q.holds * 0.35)) : 1);

/** @typedef {keyof typeof SITES & string} SiteKey */
/** @typedef {{ kind: string, dir: [number, number, number], rich: number }} Found a site: what, where (unit direction), and how good, 0.6 to 1.5 */

/** Width of the squares that each hold one everyday site at most, and one deposit, metres, about. */
const EVERYDAY = 36;
const DEPOSIT = 130;
/** Share of squares left bare even where something could be. */
const BARE = 0.3;

const clamp01 = (/** @type {number} */ v) => Math.max(0, Math.min(1, v));

/** @param {import("../flora.js").Flora} flora */
export function createResources(flora) {
  const { surface } = flora;
  const { params: p, world } = surface;
  const R = p.radius;
  const rng = new Rng(world.seed).fork("resources");
  const salt = hashString128(rng.key)[0] | 0;
  const veins = createNoise3D(rng.fork("veins"));
  const levelOf = (/** @type {number} */ size) => Math.max(0, Math.min(13, Math.round(Math.log2(((Math.PI / 2) * R) / size))));
  const everyday = levelOf(EVERYDAY);
  const deposits = levelOf(DEPOSIT);
  const roll = new Float64Array(8);
  const sample = emptySample();
  const water = emptyWater();
  /** @type {[number, number, number]} */
  const d = [0, 0, 0];

  /** Height over the sea as the world has it, or -1 under water. @param {ArrayLike<number>} at */
  const dryAt = (at) => {
    const e = surface.elevation(at[0], at[1], at[2], 10);
    return (p.ocean && e < 0.004) || surface.waterNear(at[0], at[1], at[2], water).edge < 0.8 ? -1 : e;
  };

  /** A place so many metres off, by a bearing. @param {ArrayLike<number>} at @param {number} turn @param {number} far @returns {[number, number, number]} */
  function beside(at, turn, far) {
    const flat = Math.hypot(at[0], at[2]) || 1;
    const [ex, ez] = [-at[2] / flat, at[0] / flat];
    const [nx, ny, nz] = [-at[1] * ez, flat, at[1] * ex];
    const [u, v] = [(Math.cos(turn) * far) / R, (Math.sin(turn) * far) / R];
    const q = [at[0] + ex * u + nx * v, at[1] + ny * v, at[2] + ez * u + nz * v];
    const l = Math.hypot(q[0], q[1], q[2]);
    return [q[0] / l, q[1] / l, q[2] / l];
  }

  /** The dry edge of open water within reach of a place, or null. @param {ArrayLike<number>} at @param {number} reach */
  function shoreBy(at, reach) {
    for (let far = 4; far <= reach; far += 5) {
      for (let k = 0; k < 10; k++) {
        const turn = (k / 10) * Math.PI * 2 + far;
        const q = beside(at, turn, far);
        if (dryAt(q) >= 0) continue;
        // Back towards where it is dry.
        for (let back = far - 1; back > 0; back--) {
          const s = beside(at, turn, back);
          if (dryAt(s) >= 0) return s;
        }
      }
    }
    return null;
  }

  /** The everyday site of a square, if it has one. @param {number} face @param {number} i @param {number} j @returns {Found | null} */
  function everydayIn(face, i, j) {
    cellRandom(face, i, j, salt, roll);
    if (roll[0] < BARE) return null;
    const n = 2 ** everyday;
    cubeToSphere(face, ((i + 0.2 + 0.6 * roll[1]) / n) * 2 - 1, ((j + 0.2 + 0.6 * roll[2]) / n) * 2 - 1, d);
    const e = dryAt(d);
    if (e < 0) return null;
    const rich = 0.7 + 0.7 * roll[3];
    /** @type {Found} */
    const found = { kind: "", dir: [d[0], d[1], d[2]], rich };
    if (roll[4] < 0.5) {
      const shore = shoreBy(found.dir, 20);
      if (shore) return { kind: "fishing", dir: shore, rich };
    }
    surface.climateInto(sample, d[0], d[1], d[2], e);
    const plants = flora.near(d, 9);
    let trees = 0;
    let food = 0;
    for (const q of plants) {
      if (q.stratum === 0) trees++;
      else food += q.edible * (1 - 0.6 * q.toxin);
    }
    const good = clamp01(sample.nutrients * 1.3) * clamp01(sample.moisture * 1.5);
    /** How well each kind would lie here, with some luck. @type {[string, number][]} */
    const could = [
      ["grove", trees >= 3 ? 0.5 + 0.12 * trees : 0],
      ["berries", (0.2 + 0.42 * good + Math.min(0.3, food * 0.02)) * (0.4 + 0.75 * roll[5])],
      ["outcrop", 0.62 * roll[6] + clamp01(e * 1.4) * 0.7],
      ["game", (0.85 * (1 - Math.min(1, trees / 5))) * (0.35 + 0.75 * roll[7]) * (good > 0.12 ? 1 : 0.4)],
      ["soil", good > 0.3 && trees < 4 ? 1.15 * good * (0.35 + 0.75 * ((roll[5] * 7.7) % 1)) : 0],
    ];
    could.sort((a, b) => b[1] - a[1]);
    if (could[0][1] < 0.25) return null;
    found.kind = could[0][0];
    return found;
  }

  /** What lies under a wide square, if anything. @param {number} face @param {number} i @param {number} j @returns {Found | null} */
  function depositIn(face, i, j) {
    cellRandom(face, i, j, salt + 7919, roll);
    if (roll[0] < 0.3) return null;
    const n = 2 ** deposits;
    cubeToSphere(face, ((i + 0.15 + 0.7 * roll[1]) / n) * 2 - 1, ((j + 0.15 + 0.7 * roll[2]) / n) * 2 - 1, d);
    const e = dryAt(d);
    if (e < 0) return null;
    surface.climateInto(sample, d[0], d[1], d[2], e);
    const f = R / 420;
    // One slow field for metals and one for what old shallow seas left behind.
    const metal = veins(d[0] * f, d[1] * f, d[2] * f) + clamp01(e * 2) * 0.55;
    const burns = veins(d[0] * f + 31, d[1] * f - 17, d[2] * f + 5) + (1 - clamp01(e * 6)) * 0.3 + sample.moisture * 0.2;
    if (Math.max(metal, burns) < 0.3) return null;
    const kind = metal >= burns ? (roll[3] < 0.55 ? "copper" : "iron") : roll[3] < 0.62 ? "coal" : "oil";
    return { kind, dir: [d[0], d[1], d[2]], rich: 0.7 + 0.7 * roll[4] };
  }

  return {
    flora,
    /**
     * Every site within a distance of a place.
     * @param {ArrayLike<number>} dir unit direction
     * @param {number} radius metres
     * @returns {Found[]}
     */
    near(dir, radius) {
      /** @type {Found[]} */
      const out = [];
      const take = (/** @type {Found | null} */ s) => {
        if (s && Math.hypot(s.dir[0] - dir[0], s.dir[1] - dir[1], s.dir[2] - dir[2]) * R <= radius) out.push(s);
      };
      cellsNear(R, everyday, dir, radius + EVERYDAY, (f, i, j) => take(everydayIn(f, i, j)));
      cellsNear(R, deposits, dir, radius + DEPOSIT, (f, i, j) => take(depositIn(f, i, j)));
      return out;
    },
    beside,
  };
}

/** @typedef {ReturnType<typeof createResources>} Resources */
