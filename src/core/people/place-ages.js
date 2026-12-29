// @ts-check
// How a place grows from a camp to a city of engines and light, on the same ground (docs/design/town-and-city.md): which
// age its people are in, by what they know, and what each age and each of a town's discoveries does for them and costs
// them. Nothing here is bought (pillar 5) and none of it is free (pillar 2). Plain data, pure.
//
// The looks of an age are src/core/building/ages.js, which no rule of the game reads; a test holds the two lists of marks
// together.

/** What a people must know to be in each age, besides all before it. */
export const AGE_MARKS = Object.freeze([[], ["masonry"], ["metal", "wheel"], ["arches"], ["steam", "steel"], ["engines"]]);
export const PLACE_AGES = AGE_MARKS.length;

/** The age of a people that knows these. @param {ReadonlySet<string>} known */
export function placeAge(known) {
  let age = 0;
  while (age < PLACE_AGES - 1 && AGE_MARKS[age + 1].every((k) => known.has(k))) age++;
  return age;
}

/** What is still to be learned for the next age, or null in the last. @param {ReadonlySet<string>} known */
export function towardsNext(known) {
  const age = placeAge(known);
  return age >= PLACE_AGES - 1 ? null : { age: age + 1, marks: AGE_MARKS[age + 1].map((k) => ({ key: k, done: known.has(k) })) };
}

/** Beds in a home, age by age: a plot stays as it is, and what stands on it rises. */
export const HOME_BEDS = Object.freeze([5, 8, 10, 13, 18, 26]);
/** And the stone it takes to build one. */
export const HOME_STONE = Object.freeze([0, 5, 7, 10, 13, 16]);
/** How many more can live together than round a hearth: streets, wells and lamps make strangers bearable. */
export const MORE_TOGETHER = Object.freeze([0, 0, 8, 18, 30, 46]);

/** How much faster those who fell, dig, pick and fish go. @param {ReadonlySet<string>} known */
export const workPace = (known) => (known.has("metal") ? 1.2 : 1) * (known.has("iron") ? 1.16 : 1) * (known.has("steam") ? 1.25 : 1) * (known.has("electricity") ? 1.16 : 1);
/** How much more one brings home at once. @param {ReadonlySet<string>} known */
export const loadOf = (known) => (known.has("wheel") ? 1.4 : 1) * (known.has("engines") ? 1.33 : 1);

/** Wood the fires of a town burn besides the hearth's, loads a second. @type {Readonly<Record<string, number>>} */
const BURNS = Object.freeze({ metal: 0.01, iron: 0.012, steam: 0.03, electricity: 0.022, engines: 0.035 });
/** @param {ReadonlySet<string>} known */
export function townBurns(known) {
  let n = 0;
  for (const k in BURNS) if (known.has(k)) n += BURNS[k];
  return n;
}
/** Food that goes to those and the beasts who bring in none, and stone that goes into the streets, loads a second for each person. */
export const SCRIBES = 0.00035;
export const FODDER = 0.0005;
export const PAVING = 0.00012;
