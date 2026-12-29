// @ts-check
// The goods worth carrying between stars: only what is scarce (docs/design/space-contact.md, "What there is
// to trade"). Where each comes from, how fast a colony makes it, how much a lineage can store, and what a load
// of it does. The same rules hold for the player and for the other empires (pillar 6). Pure.

import { nativeClimate, levelOf, ROOM } from "./terraform.js";
import { STAR_CLASSES } from "./stars.js";
import { WORLD_TYPES, systemOf, worldOf } from "./system.js";

/** @typedef {import("./galaxy.js").Galaxy} Galaxy */
/** @typedef {"antimatter" | "heavy"} GoodKey */
/** @typedef {Record<GoodKey, number>} Store loads of each; a part of a load is still being made */

/** @type {Readonly<Record<GoodKey, { label: string, source: string, hint: string }>>} */
export const GOODS = Object.freeze({
  antimatter: { label: "Antimatter", source: "a colony at a blue or blue-white star", hint: "Made with a fierce star's light, and burnt up in use" },
  heavy: { label: "Heavy elements", source: "a colony on a molten world", hint: "Metals that sank out of reach everywhere else. They weigh" },
});
export const GOOD_KEYS = /** @type {readonly GoodKey[]} */ (Object.freeze(Object.keys(GOODS)));

/** Loads of each good a lineage can keep: enough to use, too few to hoard. */
export const STORE_MOST = 12;
/** Loads a second a source gives when its world is full of people. */
const MADE = 0.04;
/** Loads somebody who starts with a source has of it. */
const STARTS_WITH = 5;

/** What a load of antimatter does. */
export const BURN = Object.freeze({
  /** Light years it carries a ship beyond its own range, and the most loads one jump can burn. */
  leap: 20,
  most: 3,
  /** Or how many times faster the yards work, and for how long, seconds. */
  rush: 3,
  rushes: 30,
});

/** What heavy elements do, and the loads each step takes. */
export const HEAVY = Object.freeze({
  loads: 3,
  /** Loads that come back when a step is taken off the ship again. */
  back: 2,
  /** Steps each part of the ship can be taken beyond its design. */
  steps: 2,
  /** What one step adds: a share more of what it does, and its mass. */
  plating: { more: 0.4, mass: 0.35 },
  guns: { more: 0.4, mass: 0.25 },
  /** Damage a shield over a city takes, on top of its walls, and how fast it comes back, a second. */
  cover: 120,
  mends: 5,
  /** Share of its people that still work for the yards under one. */
  lends: 0.5,
});

/** @returns {Store} */
export const emptyStore = () => ({ antimatter: 0, heavy: 0 });

/** Whole loads there are to use. @param {Store} store @param {GoodKey} good */
export const loadsOf = (store, good) => Math.floor(store[good] + 1e-9);

/** @typedef {{ goods: readonly GoodKey[], room: number }} Source what a colony there makes, and the share of the world its people fill as it is by nature */

/** @type {WeakMap<Galaxy, Map<string, Source>>} */
const known = new WeakMap();

/** What a colony on a world would make. @param {Galaxy} g @param {number} star @param {number} world @returns {Source} */
export function sourceAt(g, star, world) {
  let of = known.get(g);
  if (!of) known.set(g, (of = new Map()));
  const key = `${star}:${world}`;
  const hit = of.get(key);
  if (hit) return hit;
  const p = worldOf(systemOf(g, star), world);
  /** @type {GoodKey[]} */
  const goods = [];
  if (p && WORLD_TYPES[p.type].rocky) {
    const cls = STAR_CLASSES[g.cls[star]].key;
    // One or the other: under a fierce star everybody works on its light, or its molten inner worlds would give both.
    if (cls === "O" || cls === "B") goods.push("antimatter");
    else if (p.type === "lava") goods.push("heavy");
  }
  const source = { goods, room: p ? ROOM[levelOf(p, nativeClimate(p))] : 0 };
  of.set(key, source);
  return source;
}

/**
 * A source works for a while. The first hands do most of it: a few people under domes already give a third.
 * @param {Store} store changed in place
 * @param {readonly GoodKey[]} goods
 * @param {number} people 0..1 how full of them the world is
 * @param {number} dt seconds
 */
export function make(store, goods, people, dt) {
  for (const good of goods) store[good] = Math.max(store[good], Math.min(STORE_MOST, store[good] + MADE * Math.sqrt(Math.max(0, people)) * dt));
}

/** Whether any of these worlds gives a good. @param {Galaxy} g @param {readonly { star: number, world: number }[]} worlds @param {GoodKey} good */
export const makes = (g, worlds, good) => worlds.some((w) => sourceAt(g, w.star, w.world).goods.includes(good));

/** What a lineage has laid by when one first hears of it. @param {Galaxy} g @param {readonly { star: number, world: number }[]} worlds */
export function firstStore(g, worlds) {
  const store = emptyStore();
  for (const good of GOOD_KEYS) if (makes(g, worlds, good)) store[good] = STARTS_WITH;
  return store;
}

/** Loads of antimatter a jump burns on top of what the ship can do alone: 0 within its range. @param {number} distance @param {number} range */
export const burnFor = (distance, range) => (distance <= range ? 0 : Math.ceil((distance - range) / BURN.leap));
