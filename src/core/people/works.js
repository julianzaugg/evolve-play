// @ts-check
// What a tribe builds: homes round the hearth, and works on the land's sites (docs/design/tribal-stage.md, "Home"). What a
// building does comes from its kind and what its people know, never from its looks. Plain data, pure.

import { laidByAs } from "./goods.js";
import { SITES } from "./resources.js";

/** @typedef {import("./resources.js").Good} Good */
/** @typedef {import("./discoveries.js").Practice} Practice */

/**
 * @typedef {object} WorkKind
 * @property {string} label
 * @property {string} says what it does, in one line
 * @property {Partial<Record<Good, number>>} costs
 * @property {number} takes seconds of one person's work to put up
 * @property {string} needs a discovery, "" for none
 * @property {boolean} [town] whether only a town has it
 * @property {string} on the kind of site it must stand on, "" for open ground near the hearth
 * @property {boolean} [open] whether it goes anywhere on the land within reach, and not only near the hearth
 * @property {Good} [good] what it brings in, when it stands on no site
 * @property {number} staff the most who can work there
 * @property {number} room metres kept clear round its middle
 * @property {Practice | ""} work what those who work there practise
 * @property {number} [gives] loads a second one worker gathers, of an untouched site in a good season
 */

/** @param {WorkKind} k */
const w = (k) => Object.freeze(k);

/** @type {Readonly<Record<string, WorkKind>>} */
export const WORKS = Object.freeze({
  hearth: w({ label: "Hearth", says: "The middle of the camp: people eat, rest and meet here", costs: {}, takes: 1, needs: "", on: "", staff: 0, room: 1.7, work: "" }),
  hut: w({ label: "Hut", says: "Beds for five. Without a bed cold and drought bite harder, and no young are born", costs: { wood: 12 }, takes: 45, needs: "", on: "", staff: 0, room: 1.7, work: "" }),
  store: w({ label: "Store", says: "Room for 60 more of everything, and somewhere near to put it down", costs: { wood: 14, stone: 4 }, takes: 60, needs: "", on: "", staff: 0, room: 1.4, work: "" }),
  workshop: w({ label: "Workshop", says: "Makes tools from stone and wood: all work is quicker, all blows are harder", costs: { wood: 16, stone: 10 }, takes: 80, needs: "edges", on: "", staff: 2, room: 1.5, work: "make" }),
  watch: w({ label: "Watch post", says: "Sees raiders from afar, and calls everyone home to meet them", costs: { wood: 14, stone: 6 }, takes: 60, needs: "", on: "", staff: 1, room: 1, work: "" }),
  hall: w({ label: "Hall", says: "Many more can live together, and feasts win more trust", costs: { wood: 34, stone: 40 }, takes: 220, needs: "masonry", on: "", staff: 0, room: 2.8, work: "" }),
  outpost: w({ label: "Outpost", says: "A store far from home: sites round it can be worked, and nobody else may work them. Each further one costs more", costs: { wood: 16, stone: 4 }, takes: 60, needs: "", on: "", staff: 0, room: 1.4, work: "" }),
  lodge: w({ label: "War lodge", says: "Arms fighters, ten to a lodge. Fighters guard and fight, eat, and do no other work", costs: { wood: 18, stone: 6 }, takes: 70, needs: "", on: "", staff: 0, room: 1.7, work: "" }),
  // Machines are put together where there is room for them, each kind at a place of its own (the user, 2026-12-29).
  vehicleworks: w({ label: "Vehicle works", says: "Puts together what goes on land: vehicles, and engines that break walls. Eight to a works, each with a fighter for its crew", costs: { wood: 34, stone: 20 }, takes: 130, needs: "wheel", town: true, on: "", staff: 0, room: 2.7, work: "" }),
  shipyard: w({ label: "Shipyard", says: "Stands at the edge of deep water, and launches ships from its slip. Eight to a yard, each with a fighter for its crew", costs: { wood: 34, stone: 8 }, takes: 110, needs: "canoes", on: "", open: true, staff: 0, room: 2.2, work: "" }),
  airfield: w({ label: "Airfield", says: "Builds what flies, and gives it somewhere to come down. Eight to a field, each with a fighter for its crew", costs: { wood: 30, stone: 40 }, takes: 160, needs: "steel", town: true, on: "", staff: 0, room: 3, work: "" }),
  palisade: w({ label: "Palisade", says: "Stakes round a hearth or an outpost. Must be broken before it can be robbed or taken, and shelters whoever fights inside", costs: { wood: 34 }, takes: 110, needs: "palisades", on: "", staff: 0, room: 0.5, work: "" }),
  temple: w({ label: "Shrine", says: "A place to sing and to remember. It lifts the heart: eight more can live together", costs: { wood: 20, stone: 26 }, takes: 130, needs: "song", on: "", staff: 0, room: 2.7, work: "" }),
  market: w({ label: "Market", says: "Stalls where goods change hands: while somebody keeps them, others take your offers for a tenth less, and trade teaches more", costs: { wood: 26, stone: 18 }, takes: 120, needs: "markets", town: true, on: "", staff: 2, room: 2.5, work: "" }),
  school: w({ label: "School", says: "Teaches the young: while somebody teaches, everything is learned a quarter faster", costs: { wood: 24, stone: 30 }, takes: 140, needs: "writing", town: true, on: "", staff: 2, room: 2.4, work: "talk" }),
  mill: w({ label: "Mill", says: "Turns water, wind and fire into work: while somebody minds it, fields give a fifth more", costs: { wood: 30, stone: 20 }, takes: 130, needs: "wheel", town: true, on: "", staff: 1, room: 2.2, work: "" }),
  gatherers: w({ label: "Gatherers' camp", says: "Berries, roots and leaves: little in the lean season, and picked bare they take years to come back", costs: { wood: 3 }, takes: 14, needs: "", on: "berries", staff: 4, room: 1, work: "gather", gives: 0.12 }),
  woodcutters: w({ label: "Woodcutters' camp", says: "Put it among trees: its people fell those round it, and lay the wood down here. What is felled leaves open ground, and takes years to come back", costs: { wood: 2 }, takes: 14, needs: "", on: "", open: true, good: "wood", staff: 4, room: 1, work: "wood", gives: 0.1 }),
  pickers: w({ label: "Stone pickers", says: "Stone, which does not grow back", costs: { wood: 4 }, takes: 18, needs: "", on: "outcrop", staff: 4, room: 1, work: "stone", gives: 0.07 }),
  // What lay in the ground all along, for those who have come to know a use for it.
  coppermine: w({ label: "Copper mine", says: "Ore for bronze, far more than an outcrop holds, and none of it comes back", costs: { wood: 24, stone: 8 }, takes: 80, needs: "metal", town: true, on: "copper", staff: 4, room: 1.3, work: "stone", gives: 0.08 }),
  ironmine: w({ label: "Iron mine", says: "Ore for iron and steel, enough for many years, and none of it comes back", costs: { wood: 28, stone: 12 }, takes: 90, needs: "iron", town: true, on: "iron", staff: 4, room: 1.3, work: "stone", gives: 0.09 }),
  coalmine: w({ label: "Coal mine", says: "Burns longer than any wood, and spares the trees. None of it comes back", costs: { wood: 22, stone: 18 }, takes: 90, needs: "steam", town: true, on: "coal", staff: 4, room: 1.3, work: "stone", gives: 0.13 }),
  oilwell: w({ label: "Oil well", says: "Few hands bring up more fuel than a whole mine. None of it comes back", costs: { wood: 14, stone: 30 }, takes: 100, needs: "engines", town: true, on: "oil", staff: 2, room: 1.3, work: "stone", gives: 0.26 }),
  fishers: w({ label: "Fish racks", says: "Fish from the shore all year, fewer in ice or drought: leave some, and they come back", costs: { wood: 10 }, takes: 30, needs: "hooks", on: "fishing", staff: 4, room: 1, work: "fish", gives: 0.115 }),
  canoes: w({ label: "Canoe landing", says: "Paddles out to the deep water, where there is far more fish than by the shore", costs: { wood: 26 }, takes: 60, needs: "canoes", on: "fishing", staff: 4, room: 1, work: "fish", gives: 0.17 }),
  hunters: w({ label: "Hunters' camp", says: "Meat, all year, as long as there are animals left", costs: { wood: 6, stone: 2 }, takes: 24, needs: "spears", on: "game", staff: 4, room: 1, work: "hunt" }),
  field: w({ label: "Farm", says: "Goes on any level ground: the better the earth, the more it gives. Sown, tended and reaped once a year, and never used up. One on good earth feeds about nine", costs: { wood: 10 }, takes: 60, needs: "planting", on: "", open: true, good: "food", staff: 5, room: 2.4, work: "farm" }),
  pen: w({ label: "Pen", says: "A tame herd: food all year for few hands", costs: { wood: 20 }, takes: 70, needs: "taming", on: "game", staff: 3, room: 2.4, work: "herd", gives: 0.16 }),
});

/** @typedef {keyof typeof WORKS & string} WorkKey */

/** Those that bring in food. */
export const FEEDS = Object.freeze(["gatherers", "fishers", "canoes", "hunters", "field", "pen"]);
/** Those that take the place of simpler works on the same site. @type {readonly string[]} */
export const BETTER = Object.freeze(["pen", "canoes"]);
/** What can be built on each kind of site, best last. @type {Readonly<Record<string, readonly string[]>>} */
export const ON_SITE = Object.freeze(Object.keys(WORKS).reduce((/** @type {Record<string, string[]>} */ m, k) => (WORKS[k].on && (m[WORKS[k].on] ??= []).push(k), m), {}));

/** What works bring in, as it is laid by (goods.js), or null for what brings in nothing. @param {string} kind @returns {import("./goods.js").TribeGood | null} */
export const goodOf = (kind) => {
  const good = WORKS[kind].good ?? (WORKS[kind].on ? SITES[WORKS[kind].on].good : null);
  return good && laidByAs(good);
};
/** Those that dig, each on a deposit of its own. */
export const MINES = Object.freeze(["coppermine", "ironmine", "coalmine", "oilwell"]);

/** What works on the land are called in each age, where that changes. @type {Readonly<Record<string, readonly string[]>>} */
const NAMES = Object.freeze({
  gatherers: ["Gatherers' camp", "Gatherers' camp", "Fruit garden", "Fruit garden", "Glasshouse", "Glasshouse"],
  woodcutters: ["Woodcutters' camp", "Woodcutters' camp", "Sawmill", "Sawmill", "Charcoal works", "Charcoal works"],
  pickers: ["Stone pickers", "Stone pickers", "Quarry", "Quarry", "Open mine", "Open mine"],
  fishers: ["Fish racks", "Fish racks", "Fishery", "Fishery", "Cannery", "Cannery"],
  canoes: ["Canoe landing", "Canoe landing", "Boat landing", "Boat landing", "Harbour", "Harbour"],
  hunters: ["Hunters' camp", "Hunters' camp", "Hunting lodge", "Hunting lodge", "Game station", "Game station"],
  pen: ["Pen", "Pen", "Stockyard", "Stockyard", "Dairy", "Dairy"],
  outpost: ["Outpost", "Outpost", "Trading post", "Trading post", "Depot", "Depot"],
  vehicleworks: ["Cart works", "Cart works", "Cart works", "Siege works", "Vehicle works", "Vehicle works"],
  shipyard: ["Boatyard", "Boatyard", "Boatyard", "Shipyard", "Shipyard", "Naval yard"],
  airfield: ["Airfield", "Airfield", "Airfield", "Airfield", "Airship shed", "Airfield"],
  lodge: ["War lodge", "War lodge", "Barracks", "Barracks", "Barracks", "Barracks"],
});
/** The sites that are only ground until a people learns what to look for: ores and fuel. @type {ReadonlySet<string>} */
export const DEPOSITS = new Set(MINES.map((k) => WORKS[k].on));

/** @param {string} kind @param {number} age */
export const workName = (kind, age) => NAMES[kind]?.[age] ?? WORKS[kind].label;

/** What a kind does, where the words of the first ages no longer fit, and the age from which they do not. @type {Readonly<Record<string, readonly [number, string]>>} */
const SAYS = Object.freeze({
  woodcutters: [4, "Put it among trees: its people fell those round it and burn them to charcoal. What is felled leaves open ground, and takes years to come back"],
  pickers: [4, "Ore for steel, from under the old rock. None of it comes back"],
  workshop: [4, "Makes tools from steel, with fire: all work is quicker, all blows are harder"],
  palisade: [3, "A wall round a town or an outpost. Must be broken before it can be robbed or taken, and shelters whoever fights inside"],
});
/** @param {string} kind @param {number} age */
export const workSays = (kind, age) => (age >= (SAYS[kind]?.[0] ?? Infinity) ? SAYS[kind][1] : WORKS[kind].says);
/** Whether a building stands out on the land, at what it works, and not in the camp. @param {{ kind: string, site: number }} b */
export const isOut = (b) => b.site >= 0 || !!WORKS[b.kind].open;
