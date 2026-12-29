// @ts-check
// The kinds of building a people has, from its first camp to its last city (docs/design/building-editor.md, "Kinds and
// ages"). A kind keeps its plot for good, so a town is rebuilt where it stands; what it is called and how high it may go
// change with the age. Pure.

/**
 * @typedef {object} BuildingKind
 * @property {string} kind
 * @property {number} from the first age that has it (ages.js)
 * @property {readonly string[]} names what it is called, age by age
 * @property {string} says what it is for
 * @property {number} long the plot, along x
 * @property {number} wide
 * @property {readonly number[]} tall the most it may rise, age by age
 * @property {readonly string[]} signs the pieces that tell it from other kinds
 * @property {readonly string[]} stands which of them can be stood by a design that has none, oldest first
 * @property {{ names?: readonly string[], signs: readonly string[], stands: readonly string[] }} sea the same kind under the sea
 */

/** @param {Omit<BuildingKind, "from"> & { from?: number }} k @returns {BuildingKind} */
const kind = (k) => Object.freeze({ from: 0, ...k });

/** In the order the editor lists them. @type {Readonly<Record<string, BuildingKind>>} */
export const BUILDINGS = Object.freeze({
  hut: kind({
    kind: "hut", names: ["Shelter", "Hut", "House", "Town house", "Terrace", "Apartments"], says: "Where people live",
    long: 4.4, wide: 4.4, tall: [4.6, 4.6, 5, 7, 8.4, 13],
    signs: ["firebowl", "chimney", "smokehole", "rack", "washing", "aerial"], stands: ["firebowl", "washing"],
    sea: { signs: ["vent", "netline"], stands: ["vent"] },
  }),
  hall: kind({
    kind: "hall", names: ["Meeting tent", "Hall", "Great hall", "Palace", "Town hall", "Assembly"], says: "Where a people comes together",
    long: 7.6, wide: 7, tall: [7.4, 7.4, 7.4, 10, 12, 14],
    signs: ["banner", "totem", "bell", "gong", "flagpole", "obelisk"], stands: ["totem", "banner", "flagpole"],
    sea: { names: ["Meeting cave", "Hall", "Great hall", "Palace", "Town hall", "Assembly"], signs: ["conch", "totem", "bell", "gong", "obelisk", "banner", "flagpole"], stands: ["conch"] },
  }),
  store: kind({
    kind: "store", names: ["Cache", "Granary", "Barn", "Warehouse", "Depot", "Cold store"], says: "Keeps what is laid by",
    long: 5.4, wide: 4.8, tall: [4, 5, 5.6, 7, 6.4, 6.4],
    signs: ["baskets", "hoist", "barrels", "containers"], stands: ["baskets", "barrels", "containers"],
    sea: { names: ["Cache", "Larder", "Storehouse", "Warehouse", "Depot", "Cold store"], signs: ["baskets", "hoist", "barrels", "containers"], stands: ["baskets", "barrels", "containers"] },
  }),
  workshop: kind({
    kind: "workshop", names: ["Workplace", "Workshop", "Smithy", "Guild works", "Factory", "Plant"], says: "Makes things",
    long: 6, wide: 5.6, tall: [4, 5, 5.6, 7, 9, 9],
    signs: ["bench", "anvil", "cog", "smokestack", "tank"], stands: ["bench", "anvil", "tank"],
    sea: { names: ["Workplace", "Workshop", "Vent forge", "Guild works", "Factory", "Plant"], signs: ["bench", "anvil", "cog", "tank"], stands: ["bench", "anvil", "tank"] },
  }),
  watch: kind({
    kind: "watch", names: ["Watch post", "Watchtower", "Tower", "Keep", "Signal tower", "Listening post"], says: "Sees trouble coming",
    long: 4, wide: 4, tall: [5.4, 6.6, 7.6, 9.6, 11, 14],
    signs: ["beacon", "battlements", "searchlight", "dish"], stands: ["beacon", "searchlight", "dish"],
    sea: { signs: ["glowstalk", "battlements", "searchlight", "sonar"], stands: ["glowstalk", "searchlight", "sonar"] },
  }),
  temple: kind({
    kind: "temple", names: ["Singing place", "Shrine", "Temple", "Great temple", "Opera house", "Arts centre"], says: "Lifts the heart",
    long: 7.4, wide: 6.6, tall: [5, 5.6, 7, 11, 9, 9],
    signs: ["stones", "altar", "sunsign", "rose"], stands: ["stones", "altar", "sunsign"],
    sea: { signs: ["pearl", "stones", "sunsign", "rose"], stands: ["pearl"] },
  }),
  school: kind({
    kind: "school", from: 2, names: ["School", "School", "Scribes' house", "School", "College", "Institute"], says: "Teaches the young",
    long: 6.4, wide: 5.8, tall: [5.6, 5.6, 5.6, 7.6, 9.6, 10],
    signs: ["booksign", "lectern", "clock", "globe"], stands: ["lectern", "globe"],
    sea: { signs: ["booksign", "lectern", "clock", "globe"], stands: ["lectern", "globe"] },
  }),
  mill: kind({
    kind: "mill", from: 2, names: ["Mill", "Mill", "Water mill", "Windmill", "Power station", "Clean power"], says: "Turns wind, water and fire into work",
    long: 6, wide: 5.6, tall: [5.6, 5.6, 5.6, 8, 10, 11],
    signs: ["millstone", "waterwheel", "millsails", "pylon", "turbine", "solar"], stands: ["millstone", "pylon", "turbine"],
    sea: { names: ["Mill", "Mill", "Current mill", "Tide mill", "Power station", "Clean power"], signs: ["millstone", "currentwheel", "tidemill", "pylon"], stands: ["millstone", "tidemill"] },
  }),
  market: kind({
    kind: "market", from: 3, names: ["Market", "Market", "Market", "Market hall", "Arcade", "Great store"], says: "Where goods change hands",
    long: 6.8, wide: 6.4, tall: [6, 6, 6, 6.4, 7.4, 9],
    signs: ["stall", "scalesign", "shopfront", "neon"], stands: ["stall"],
    sea: { signs: ["stall", "scalesign", "shopfront", "neon"], stands: ["stall"] },
  }),
});

/** @param {string} kind */
export const buildingKind = (kind) => (Object.hasOwn(BUILDINGS, kind) ? BUILDINGS[kind] : BUILDINGS.hut);
/** @param {string} kind @param {number} age @param {boolean} [sea] */
export const nameOf = (kind, age, sea = false) => ((sea && buildingKind(kind).sea.names) || buildingKind(kind).names)[age];
/** The pieces that tell a kind from others where it stands. @param {string} kind @param {boolean} [sea] */
export const signsOf = (kind, sea = false) => (sea ? buildingKind(kind).sea : buildingKind(kind));
/** The kinds there are in an age. @param {number} age */
export const kindsIn = (age) => Object.values(BUILDINGS).filter((k) => k.from <= age);
