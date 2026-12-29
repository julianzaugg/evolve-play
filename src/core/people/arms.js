// @ts-check
// What fighters carry (docs/design/tribal-stage.md, "Fighters"): three kinds that beat one another in a ring, and three crews
// that go with an engine, on land, in the air and on the water. Each has what its people know how to make: a kind stays what
// it is through every age and only its weapon changes, so that a player who knows the ring in a tribe knows it in a city.
// From chariots on some of those weapons are machines: whole vehicles of the vehicle editor's, with a fighter in each.
// Plain data, pure.

/** @typedef {import("./resources.js").Good} Good */

/**
 * @typedef {object} Weapon
 * @property {string} key what is drawn in their hands
 * @property {string} label the fighters who carry it
 * @property {string} needs a discovery, "" for none
 * @property {number} might how hard it strikes, a bare body being 0.7
 * @property {number} reach metres beyond the touch of two bodies
 * @property {string} [ride] the vehicle they go in (a key of READY_VEHICLES): it is built at a workshop, and paid for
 * @property {Partial<Record<Good, number>>} [price] what it costs, where that is not what its kind does
 * @property {number} [tough] how many times as much it bears as a body
 * @property {number} [pace] how fast it goes, times a trot
 * @property {number} [walls] how many times as fast it breaks walls and buildings
 * @property {number} [blast] how far round its mark it does harm, metres
 * @property {number} [long] metres from end to end, as it is drawn
 */
/**
 * @typedef {object} Kit
 * @property {"charge" | "reach" | "throw"} way how they fight: see WAYS in tribal-war.js
 * @property {"land" | "sea" | "air"} on where they go
 * @property {boolean} [level] whether it can do nothing against what flies
 * @property {string} mark the shape of the ring under them
 * @property {string} says
 * @property {Partial<Record<Good, number>>} costs
 * @property {readonly Weapon[]} weapons worst first: they carry the last that is known
 */

/** @param {string} key @param {string} label @param {string} needs @param {number} might @param {number} reach @param {Partial<Weapon>} [more] @returns {Weapon} */
const w = (key, label, needs, might, reach, more = {}) => Object.freeze({ key, label, needs, might, reach, ...more });
/** @param {number} food @param {number} wood @param {number} stone */
const price = (food, wood, stone) => Object.freeze({ food, wood, stone });

/** @type {Readonly<Record<string, Kit>>} */
export const KITS = Object.freeze({
  striker: Object.freeze({
    way: "charge", on: "land", mark: "triangle", says: "Run at them. Catch those who throw or shoot, and break on those who stand their ground", costs: Object.freeze({ food: 5, wood: 5 }),
    weapons: Object.freeze([
      w("club", "Clubs", "", 1.05, 0.3), w("axe", "Axes", "axes", 1.35, 0.34), w("sword", "Bronze swords", "metal", 1.75, 0.4),
      w("chariot", "Chariots", "wheel", 2, 0.7, { ride: "chariot", price: price(10, 22, 8), tough: 1.7, pace: 1.6, long: 1.9 }),
      w("steamcar", "Armoured cars", "steel", 2.5, 3.5, { ride: "steamcar", price: price(6, 26, 30), tough: 2.8, pace: 1.7, walls: 1.5, long: 2.1 }),
      w("tank", "Tanks", "engines", 3.4, 6, { ride: "crawler", price: price(6, 34, 48), tough: 4.6, pace: 1.35, walls: 3, blast: 0.8, long: 2.5 }),
    ]),
  }),
  spear: Object.freeze({
    way: "reach", on: "land", mark: "square", says: "Stand their ground. Stop a charge, and are helpless against what harms them from afar", costs: Object.freeze({ food: 5, wood: 5, stone: 2 }),
    weapons: Object.freeze([
      w("spear", "Spears", "spears", 1.2, 0.8), w("bronzespear", "Bronze spears", "metal", 1.6, 0.9), w("pike", "Pikes", "iron", 2, 1.3),
      w("rifle", "Riflemen", "steam", 2.3, 4, { price: price(6, 5, 8) }), w("autorifle", "Infantry", "engines", 2.9, 5.5, { price: price(6, 6, 12) }),
    ]),
  }),
  thrower: Object.freeze({
    way: "throw", on: "land", mark: "broken", says: "Harm from afar. Wear down those who stand, and are caught by a charge. Need hands", costs: Object.freeze({ food: 5, wood: 6, stone: 2 }),
    weapons: Object.freeze([
      w("javelin", "Javelins", "throwing", 0.85, 5), w("bow", "Bows", "bows", 1, 9), w("crossbow", "Crossbows", "iron", 1.4, 11),
      w("longgun", "Marksmen", "steam", 2, 14, { price: price(6, 5, 9) }), w("rocket", "Rocketeers", "engines", 2.6, 15, { price: price(6, 10, 14), blast: 0.7, walls: 1.6 }),
    ]),
  }),
  siege: Object.freeze({
    way: "throw", on: "land", level: true, mark: "cross", says: "Break walls and buildings from afar. Slow, and helpless when caught", costs: price(6, 30, 12),
    weapons: Object.freeze([
      w("catapult", "Catapults", "arches", 1.6, 13, { ride: "stormcart", price: price(6, 34, 14), tough: 1.8, pace: 0.62, walls: 5, blast: 1, long: 2.2 }),
      w("fieldgun", "Field guns", "steam", 2.4, 17, { ride: "fieldgun", price: price(6, 20, 34), tough: 1.7, pace: 0.72, walls: 6, blast: 1.1, long: 2 }),
      w("howitzer", "Artillery", "engines", 3.2, 23, { ride: "howitzer", price: price(6, 32, 52), tough: 2.2, pace: 0.95, walls: 9, blast: 1.6, long: 2.6 }),
    ]),
  }),
  flyer: Object.freeze({
    way: "throw", on: "air", mark: "wing", says: "Go over everything. Only what throws or shoots can reach them", costs: price(6, 36, 10),
    weapons: Object.freeze([
      w("airship", "Airships", "steel", 1.7, 5, { ride: "airship", price: price(8, 52, 26), tough: 2.6, pace: 1.15, walls: 4, blast: 1.2, long: 3.4 }),
      w("aircraft", "Aircraft", "engines", 2.8, 9, { ride: "doubledecker", price: price(6, 44, 40), tough: 1.9, pace: 2.9, walls: 3, blast: 0.9, long: 2.6 }),
    ]),
  }),
  ship: Object.freeze({
    way: "throw", on: "sea", level: true, mark: "wave", says: "Go only on water, and harm what stands near the shore", costs: price(8, 24, 4),
    weapons: Object.freeze([
      w("outrigger", "War canoes", "canoes", 1, 7, { ride: "outrigger", price: price(8, 24, 2), tough: 1.6, pace: 1.3, long: 2.5 }),
      w("longship", "Longships", "metal", 1.5, 11, { ride: "longship", price: price(8, 40, 10), tough: 2.6, pace: 1.45, walls: 2, long: 3.4 }),
      w("gunboat", "Gunboats", "steel", 2.7, 18, { ride: "gunboat", price: price(8, 40, 50), tough: 4, pace: 1.6, walls: 5, blast: 1.2, long: 3.8 }),
    ]),
  }),
});
export const KIT_KEYS = Object.freeze(Object.keys(KITS));

/** What comes with a discovery for those who build vehicles: the tree has no step of its own for it while a people keeps to one valley. @type {Readonly<Record<string, readonly string[]>>} */
const BRINGS = Object.freeze({ metal: ["sails"], arches: ["siege"], steam: ["powder"], steel: ["balloons"], engines: ["flight"] });
/** What a people knows, as the vehicle editor's parts ask for it. @param {ReadonlySet<string>} known @returns {Set<string>} */
export const vehicleLore = (known) => new Set([...known, ...Object.keys(BRINGS).filter((k) => known.has(k)).flatMap((k) => BRINGS[k])]);

/** Where machines of each kind are built; whoever goes on foot is armed at the lodge. @type {Readonly<Record<string, string>>} */
const YARDS = Object.freeze({ striker: "vehicleworks", siege: "vehicleworks", ship: "shipyard", flyer: "airfield" });
/** The kinds whose machine a person may design, and where each goes. @type {Readonly<Record<string, "land" | "sea" | "air">>} */
export const DESIGNED_FOR = Object.freeze({ striker: "land", ship: "sea", flyer: "air" });
/** The buildings that arm people or build machines for them. */
export const MAKERS = Object.freeze(["lodge", "vehicleworks", "shipyard", "airfield"]);
/** The building a kind comes from, as its weapon is now. @param {string} kit @param {ReadonlySet<string>} known */
export const makerOf = (kit, known) => (weaponOf(kit, known)?.ride || !weaponOf(kit, known) ? (YARDS[kit] ?? "lodge") : "lodge");

/**
 * What fighters of a kind carry now, or null when nobody knows how to make any of it.
 * @param {string} kit @param {ReadonlySet<string>} known @param {boolean} [rides] false for those who were armed on foot and have no machine
 * @returns {Weapon | null}
 */
export function weaponOf(kit, known, rides = true) {
  let best = null;
  for (const v of KITS[kit]?.weapons ?? []) if ((!v.needs || known.has(v.needs)) && (rides || !v.ride)) best = v;
  return best;
}
/** What they will carry next, or null. @param {string} kit @param {ReadonlySet<string>} known */
export const nextWeapon = (kit, known) => KITS[kit].weapons.find((v) => v.needs && !known.has(v.needs)) ?? null;
