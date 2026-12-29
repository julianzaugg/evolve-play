// @ts-check
// What a people's goods are in each age (docs/design/town-and-city.md, "Goods"). There are three to count from the first
// fire to the last city: what is eaten, what is burned and framed with, and what is built of. What fills the second and
// the third changes, and so does where it comes from: ore and coal lay in the ground all along. The keys stay those of
// the tribe, for the rules know only the three. Plain data, pure.

/** @typedef {"food" | "wood" | "stone"} TribeGood */

/** Which of the three each good is laid by as. @type {Readonly<Record<string, TribeGood>>} */
const LAID_BY = Object.freeze({ food: "food", wood: "wood", stone: "stone", metal: "stone", fuel: "wood" });
/** @param {import("./resources.js").Good} good */
export const laidByAs = (good) => LAID_BY[good];

/** What each is called, age by age (place-ages.js). @type {Readonly<Record<string, readonly string[]>>} */
const WORDS = Object.freeze({
  food: ["food", "food", "food", "food", "food", "food"],
  wood: ["wood", "wood", "timber", "timber", "fuel", "fuel"],
  stone: ["stone", "stone", "stone and metal", "stone and metal", "steel", "steel"],
});
/** How each looks, in a heap and on a button. @type {Readonly<Record<string, readonly string[]>>} */
const LOOKS = Object.freeze({
  food: ["food", "food", "bread", "bread", "tins", "tins"],
  wood: ["wood", "wood", "timber", "timber", "coal", "oilcan"],
  stone: ["stone", "stone", "bronze", "ironstone", "steel", "steel"],
});
/** @param {string} good @param {number} age */
export const goodWord = (good, age) => WORDS[good]?.[age] ?? good;
/** @param {string} good @param {number} age */
export const goodLook = (good, age) => LOOKS[good]?.[age] ?? good;

/** Where it comes from now, in a few words. @type {Readonly<Record<string, readonly string[]>>} */
const FROM = Object.freeze({
  food: ["Berries, fish, game and fields", "Berries, fish, game and fields", "Fields, herds and fish", "Fields, herds and fish", "Fields, herds and fish, kept in tins", "Fields, herds and fish, kept in tins"],
  wood: ["Any tree", "Any tree", "Trees, sawn at a sawmill", "Trees, sawn at a sawmill", "Charcoal from trees, and coal where it is mined", "Charcoal, coal, and oil where there is a well"],
  stone: ["Outcrops", "Outcrops", "Quarries, and copper where it is mined", "Quarries, and copper and iron where they are mined", "Ore from under the old quarries, and from mines", "Ore from under the old quarries, and from mines"],
});
/** @param {string} good @param {number} age */
export const goodFrom = (good, age) => FROM[good]?.[age] ?? "";
