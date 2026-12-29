// @ts-check
// The ages a people builds through, and the discoveries that bring each piece and stuff of a building
// (docs/design/building-editor.md, "Ages"). No age is bought: a people is in the age of what it has working
// (docs/design/peoples.md). What is learned and how is for the stages to say (src/core/people/); here is only what a
// building may be made with once something is known. Pure.

/**
 * @typedef {object} Age
 * @property {string} key
 * @property {string} name
 * @property {"tribe" | "city" | "world"} act
 * @property {string} built what it builds with, in a few words
 * @property {{ name?: string, built: string }} sea the same age under the sea, where nothing burns and no tree grows
 * @property {readonly string[]} marks the discoveries that make it this age and no earlier one
 */

/** The first ages are a tribe's, the last is the World act. @type {readonly Age[]} */
export const AGES = Object.freeze([
  { key: "fires", name: "First fires", act: "tribe", built: "Hides, reeds, branches and turf", sea: { name: "First shelters", built: "Coral, weed and shells" }, marks: [] },
  { key: "earth", name: "Earth and stone", act: "tribe", built: "Mud, logs and rough stone", sea: { name: "Shell and stone", built: "Rough stone, crust and mother-of-pearl" }, marks: ["masonry"] },
  { key: "forge", name: "Field and forge", act: "city", built: "Sawn boards, frames, brick and tiles", sea: { built: "Glazed brick, scales and brass" }, marks: ["metal", "wheel"] },
  { key: "sail", name: "Stone and sail", act: "city", built: "Dressed stone, arches, domes and slate", sea: { name: "Stone and tide", built: "Dressed stone, arches, domes and pearl" }, marks: ["arches"] },
  { key: "steam", name: "Steam and wire", act: "city", built: "Factory brick, iron and sheets of glass", sea: { built: "Riveted iron and thick glass" }, marks: ["steam", "steel"] },
  { key: "engine", name: "Engines and light", act: "world", built: "Concrete, steel and glass walls", sea: { built: "Concrete, steel and domes of glass" }, marks: ["engines"] },
]);
export const LAST_AGE = AGES.length - 1;

/**
 * @typedef {object} Discovery
 * @property {string} key
 * @property {string} name
 * @property {number} age the first age that has it
 * @property {readonly string[]} from what has to be known before it
 */

/** @param {string} key @param {string} name @param {number} age @param {string[]} [from] @returns {Discovery} */
const find = (key, name, age, from = []) => Object.freeze({ key, name, age, from: Object.freeze(from) });

/** @type {readonly Discovery[]} */
export const DISCOVERIES = Object.freeze([
  find("fire", "Fire", 0),
  find("edges", "Stone edges", 0),
  find("hides", "Hides", 0, ["edges"]),
  find("baskets", "Baskets and pots", 0),
  find("song", "Song", 0),
  find("masonry", "Building in earth and stone", 1, ["edges"]),
  find("planting", "Planting", 1),
  find("counting", "Counting", 1, ["baskets"]),
  find("writing", "Writing", 2, ["counting"]),
  find("metal", "Metal", 2, ["fire", "masonry"]),
  find("wheel", "Wheel and roads", 2, ["edges"]),
  find("arches", "Arches", 3, ["masonry", "metal"]),
  find("markets", "Markets", 3, ["counting", "wheel"]),
  find("sails", "Sails", 3, ["wheel"]),
  find("water", "Clean water", 3, ["arches"]),
  find("schools", "Schools", 3, ["writing"]),
  find("steam", "Steam", 4, ["metal", "schools"]),
  find("steel", "Steel", 4, ["metal", "steam"]),
  find("electricity", "Electricity", 4, ["steam", "schools"]),
  find("telegraph", "Telegraph", 4, ["electricity"]),
  find("engines", "Engines", 5, ["steel", "electricity"]),
  find("computing", "Computing", 5, ["electricity", "telegraph"]),
  find("clean", "Clean power", 5, ["electricity", "engines"]),
]);

const byKey = new Map(DISCOVERIES.map((d) => [d.key, d]));

/** @param {string} key @returns {Discovery} */
export function discovery(key) {
  const d = byKey.get(key);
  if (!d) throw new Error(`no discovery ${key}`);
  return d;
}

/** Everything a people of an age may know. @type {readonly ReadonlySet<string>[]} */
const BY_AGE = AGES.map((_, i) => new Set(DISCOVERIES.filter((d) => d.age <= i).map((d) => d.key)));

/** @param {number} age @returns {ReadonlySet<string>} */
export const knownBy = (age) => BY_AGE[Math.max(0, Math.min(LAST_AGE, Math.round(age)))];

/** The age of a people that knows these: the last whose marks, and those of all before it, are known. @param {ReadonlySet<string>} known */
export function ageOf(known) {
  let age = 0;
  while (age < LAST_AGE && AGES[age + 1].marks.every((k) => known.has(k))) age++;
  return age;
}

/** What an age is called and builds with, on land or under the sea. @param {number} age @param {boolean} [sea] */
export const ageWords = (age, sea = false) => ({ name: AGES[age].name, built: AGES[age].built, ...(sea ? AGES[age].sea : {}) });

/** The place of an age in the list, by its key; -1 for none. @param {unknown} key */
export const ageIndex = (key) => AGES.findIndex((a) => a.key === key);
