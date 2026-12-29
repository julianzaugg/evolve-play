// @ts-check
// The other lineages that reached the stars. Each is a species of a living world that spreads from star to
// star by the same rule the player does (pillar 6), and its temper is read from its genes: meat eaters that
// keep to their own are quick to fight, plant eaters that live in herds slow. Seeded; pure.

import { G } from "../genome.js";
import { Rng } from "../rng.js";
import { forEachStarNear, starDistance } from "./galaxy.js";
import { firstArms } from "./arms.js";
import { emptyStore, firstStore, GOOD_KEYS, makes, sourceAt } from "./goods.js";
import { mannerOf } from "./manner.js";
import { nameOf } from "./names.js";
import { speciesOf } from "./biota.js";
import { newTie } from "./ties.js";
import { WORLD_TYPES, systemOf } from "./system.js";

/** @typedef {import("./galaxy.js").Galaxy} Galaxy */

/**
 * @typedef {object} Empire
 * @property {number} id 1 and up; 0 is the player's lineage
 * @property {string} name
 * @property {number} hue degrees, its colour on the map
 * @property {{ star: number, world: number }} home
 * @property {number} aggression 0..1
 * @property {string} species id of the species it is, one of its home world's (`speciesOf`)
 * @property {import("./manner.js").Manner} manner what its genes make it value
 * @property {import("./ties.js").Tie[]} ties what is between it and everybody with a lower number, by that number: the player first
 * @property {import("./goods.js").Store} store the scarce goods it has laid by
 * @property {import("./arms.js").Arms} arms how far it has come in arming its ships
 * @property {string[]} shields worlds of its under a shield, as "star:world"
 * @property {{ star: number, world: number }[]} worlds held, home first
 * @property {number} next seconds until it settles another
 * @property {import("./tending.js").Work | null} work the world it is making better now (space-tending.js)
 * @property {number} rest seconds until it takes one in hand
 * @property {number} musters space time from which it could go to war for a source again
 * @property {string[]} left worlds it has given up on, as "star:world"
 */

export const EMPIRES = Object.freeze({
  count: 6,
  /** Nearest and farthest their home stars are from the player's, light years. */
  near: 62,
  far: 210,
  /** How far apart their homes are, and how close to the player's home they settle. */
  apart: 48,
  keepOff: 44,
  /** How far they settle from a world they hold: a colony ship's jump, as the player's. */
  reach: 40,
  /** Worlds each starts with at most, and stops at. */
  start: 5,
  most: 14,
  /** How many light years nearer a star seems for a good they have no source of. */
  lured: 10,
  /** Seconds between two settlings. */
  every: 260,
});

/** How full of people a city of an empire's is before anybody has touched its world: at home, where there are three, and elsewhere. */
export const FIRST_PEOPLE = Object.freeze({ home: 0.9, cities: 3, away: 0.4 });

/** The player's own colour, degrees, and the others', well apart from it. */
export const OWN_HUE = 205;
const HUES = [2, 285, 48, 160, 325, 90, 25];

/** The cleverest species of a living world: the one that would build a ship. @param {number} star @param {import("./system.js").Planet} p */
export function mindOf(star, p) {
  const animals = speciesOf(star, p).filter((s) => s.genome);
  return animals.reduce((a, b) => ((a.genome?.[G.intellect] ?? 0) >= (b.genome?.[G.intellect] ?? 0) ? a : b));
}

/** @typedef {readonly import("./goods.js").GoodKey[]} Goods */

/** How many goods a world would give that they have no source of. @param {Galaxy} g @param {number} star @param {number} world @param {Goods} lacking */
const gives = (g, star, world, lacking) => sourceAt(g, star, world).goods.filter((k) => lacking.includes(k)).length;

/** The best world of a star to settle: one that gives what they lack before one that is kind to live on. -1 for none. @param {Galaxy} g @param {number} star @param {(star: number) => boolean} taken @param {Goods} lacking @param {(star: number, world: number) => boolean} broken */
function settleable(g, star, taken, lacking, broken) {
  if (taken(star)) return -1;
  let best = -1;
  let score = -1;
  for (const p of systemOf(g, star).planets) {
    if (!WORLD_TYPES[p.type].rocky || broken(star, p.index)) continue;
    const s = p.habitability + p.radius * 0.1 + 4 * gives(g, star, p.index, lacking);
    if (s > score) [score, best] = [s, p.index];
  }
  return best;
}

/**
 * Where an empire settles next: the nearest free star with ground in reach of a world it holds, going a little
 * out of its way for a good it has no source of.
 * @param {Galaxy} g
 * @param {Empire} e
 * @param {(star: number) => boolean} taken
 * @param {(star: number, world: number) => boolean} [broken] whether nothing is left of a world to settle
 */
export function nextWorld(g, e, taken, broken = () => false) {
  const lacking = GOOD_KEYS.filter((k) => !makes(g, e.worlds, k));
  let best = -1;
  let at = -1;
  let from = Infinity;
  for (const h of e.worlds) {
    forEachStarNear(g, g.x[h.star], g.z[h.star], EMPIRES.reach, (k) => {
      const d = starDistance(g, k, e.home.star);
      if (d - EMPIRES.lured * lacking.length >= from || starDistance(g, k, h.star) > EMPIRES.reach || starDistance(g, k, g.home) < EMPIRES.keepOff) return;
      const world = settleable(g, k, taken, lacking, broken);
      if (world < 0) return;
      const seems = d - EMPIRES.lured * gives(g, k, world, lacking);
      if (seems >= from) return;
      [best, at, from] = [k, world, seems];
    });
  }
  return best < 0 ? null : { star: best, world: at };
}

/**
 * The empires of a galaxy near the player's home, nearest first.
 * @param {Galaxy} g
 * @returns {Empire[]}
 */
export function createEmpires(g) {
  const rng = new Rng(g.seed).fork("empires");
  /** @type {{ star: number, world: number, d: number }[]} */
  const cradles = [];
  forEachStarNear(g, g.x[g.home], g.z[g.home], EMPIRES.far, (k) => {
    const d = starDistance(g, k, g.home);
    if (d < EMPIRES.near || d > EMPIRES.far) return;
    const p = systemOf(g, k).planets.find((w) => w.type === "earthlike" || w.type === "alien");
    if (p) cradles.push({ star: k, world: p.index, d });
  });
  cradles.sort((a, b) => a.d - b.d || a.star - b.star);
  /** @type {Empire[]} */
  const out = [];
  /** @type {Set<number>} */
  const held = new Set([g.home]);
  const taken = (/** @type {number} */ s) => held.has(s);
  // The nearest cradle always bears one, so there is somebody to meet; the rest come up by chance.
  for (const c of cradles) {
    if (out.length >= EMPIRES.count) break;
    if (out.length && !rng.chance(0.12)) continue;
    if (out.some((e) => starDistance(g, e.home.star, c.star) < EMPIRES.apart)) continue;
    const id = out.length + 1;
    const minds = mindOf(c.star, systemOf(g, c.star).planets[c.world]);
    const gene = /** @type {import("../genome.js").Genome} */ (minds.genome);
    out.push({
      id,
      name: nameOf(g.seed, `empire-${c.star}`),
      hue: HUES[(id - 1) % HUES.length],
      home: { star: c.star, world: c.world },
      aggression: Math.max(0, Math.min(1, 0.6 * gene[G.diet] + 0.4 * (1 - gene[G.sociality]))),
      species: minds.id,
      manner: mannerOf(gene),
      ties: Array.from({ length: id }, newTie),
      store: emptyStore(),
      arms: firstArms(0, 1),
      shields: [],
      worlds: [{ star: c.star, world: c.world }],
      next: EMPIRES.every * rng.range(0.4, 1.2),
      work: null,
      rest: 15 * id,
      musters: 0,
      left: [],
    });
    held.add(c.star);
  }
  for (const e of out) {
    for (let k = rng.int(1, EMPIRES.start); k > 0; k--) {
      const w = nextWorld(g, e, taken);
      if (!w) break;
      e.worlds.push(w);
      held.add(w.star);
    }
    e.store = firstStore(g, e.worlds);
    e.arms = firstArms(e.manner.memory, e.worlds.length);
  }
  return out;
}
