// @ts-check
// Every piece a vehicle can be built of (docs/design/vehicle-editor.md). Bodies and blocks are solids, and looks only;
// the fittings do the work, and each weighs what it gives. A fitting names what must be known to make it, and what it
// becomes as more is learned (`next`): a cannon a turret, a steam engine an oil motor. A newer one is never simply
// better: it asks for more metal, more fuel or more work. One unit is how tall the people stand. How each is drawn is
// in src/render/vehicle/vehicle-part-meshes.js. Pure.

import { SHIP_PARTS } from "../space/ship-parts.js";
import { KNOW_HOW } from "./know-how.js";

/** @typedef {import("../build/pieces.js").PieceKind} PieceKind */
/** @typedef {import("../build/loft.js").Step} Step */
/** "deep" is under the sea. @typedef {"land" | "sea" | "deep" | "air"} Realm */

/**
 * What a fitting gives at its usual size.
 * @typedef {object} VehicleGives
 * @property {number} [hands] places for crew
 * @property {number} [uses] crew it takes to work
 * @property {number} [power] what an engine makes
 * @property {number} [thirst] fuel it burns for each unit of power
 * @property {number} [drive] how much power it can put to use, so that the vehicle goes
 * @property {number} [push] moves the vehicle by itself, with no engine
 * @property {number} [roll] how hard it is to keep moving, against a cart wheel's 1
 * @property {number} [rough] share of its speed it keeps where the going is bad
 * @property {number} [steady] keeps a boat upright in a rough sea
 * @property {number} [slip] lifts a boat out of the water that drags on it
 * @property {number} [lift] weight it holds up in the air
 * @property {number} [drag] what the air takes back
 * @property {number} [dive] weight it can take down and bring up again
 * @property {number} [brace] how much deeper the hull bears the water, a share
 * @property {number} [air] hours of breath for one
 * @property {number} [turn]
 * @property {number} [harm] against groups in the open
 * @property {number} [breach] against walls and buildings
 * @property {number} [load] goods or passengers
 * @property {number} [tank]
 * @property {number} [armour]
 */

/**
 * How a fitting goes on: "side" stands upright beside the body, "stand" always straight up, "hang" straight down,
 * "tail" points ahead or back wherever it is set, "wing" reaches out, "skin" stands on whatever is under it.
 * @typedef {"solid" | "side" | "stand" | "hang" | "tail" | "wing" | "skin"} Way
 */

/**
 * @typedef {object} VehiclePartExtra
 * @property {string} tab
 * @property {string} name
 * @property {string} note
 * @property {Way} way
 * @property {boolean} [foot] what the vehicle stands on: all of these reach the same ground
 * @property {boolean} [rests] a detail that the vehicle comes to stand on, as a plane does on its wheels
 * @property {readonly Realm[]} realms where it is of use; a body's are those it is offered first in
 * @property {string} needs what must be known (KNOW_HOW), "" for nothing
 * @property {string} [next] what it becomes as more is learned
 * @property {string} [as] the ship's fitting it is drawn as
 * @property {number} mass at its usual size
 * @property {{ wood: number, metal: number }} price at its usual size
 * @property {VehicleGives} gives
 * @property {readonly { name: string }[]} dials
 */
/** @typedef {PieceKind & VehiclePartExtra} VehiclePart */

export const VEHICLE_TABS = Object.freeze([
  { key: "bodies", label: "Bodies" },
  { key: "blocks", label: "Blocks" },
  { key: "movers", label: "Wheels, tracks and legs" },
  { key: "power", label: "Engines" },
  { key: "seats", label: "Seats and cabins" },
  { key: "arms", label: "Weapons" },
  { key: "stores", label: "Holds, tanks and armour" },
  { key: "details", label: "Details" },
]);
/** What the third tab holds, by where the vehicle goes. @type {Readonly<Record<Realm, string>>} */
export const MOVERS = Object.freeze({ land: "Wheels, tracks and legs", sea: "Oars, sails and screws", deep: "Ballast, fins and screws", air: "Balloons, wings and rotors" });

/** @type {readonly Realm[]} */
const ALL = Object.freeze(["land", "sea", "air"]);
/** What works under water as well: nothing that burns, and nothing the wind or a dry seat is needed for. @type {readonly Realm[]} */
const EVERY = Object.freeze([...ALL, "deep"]);
/** @type {[number, number]} */
const FLAT = [0.035, 0.14];
const FREE = Object.freeze({ wood: 0, metal: 0 });

/**
 * @param {Realm} realm @param {string} kind @param {string} name @param {string} note @param {[number, number, number]} usual @param {Step[]} steps
 * @param {[number, number]} tail @param {[number, number]} nose @param {import("../build/loft.js").Carve} [carve]
 * @returns {VehiclePart}
 */
const body = (realm, kind, name, note, usual, steps, tail, nose, carve) => ({ tab: "bodies", kind, name, note, usual, loft: { axis: "x", steps, tail, nose, ...(carve ? { carve } : {}) }, seat: "solid", way: "solid", realms: [realm], needs: "", mass: 0, price: FREE, gives: {}, dials: [] });
/** Open along the top, with a flat floor. @param {number} depth @param {number} wall @param {number} [ends] how much of the run its ends take @returns {import("../build/loft.js").Carve} */
const open = (depth, wall, ends = 0.02) => ({ kind: "tub", depth, wall, from: ends, to: 1 - ends });

/** @type {Readonly<Record<Way, PieceKind["seat"]>>} */
const SEATS = Object.freeze({ solid: "solid", side: "on", stand: "on", hang: "on", tail: "tail", wing: "wing", skin: "on" });

/**
 * @param {string} tab @param {string} kind @param {string} name @param {string} note
 * @param {{ size?: number, box: [number, number, number], way?: Way, foot?: boolean, rests?: boolean, realms?: readonly Realm[], needs?: string, next?: string, as?: string, mass: number, price?: [number, number], gives?: VehicleGives, ahead?: boolean, sink?: number, dials?: [string, string] }} o `price` in wood and metal
 * @returns {VehiclePart}
 */
const fitting = (tab, kind, name, note, { size = 1, box, way = "skin", foot = false, rests = false, realms = ALL, needs = "", next, as, mass, price = [0, 0], gives = {}, ahead = true, sink = 0, dials = ["Long", "Tall"] }) => ({
  tab, kind, name, note, usual: [size, size, size], box, way, seat: SEATS[way], foot, ...(rests ? { rests } : {}), realms, needs, ...(next ? { next } : {}), ...(as ? { as } : {}), mass, price: { wood: price[0], metal: price[1] }, gives, ahead, sink, dials: dials.map((d) => ({ name: d })),
});

/** @type {readonly Realm[]} */
const LAND = ["land"];
/** @type {readonly Realm[]} */
const SEA = ["sea"];
/** @type {readonly Realm[]} */
const AIR = ["air"];
/** @type {readonly Realm[]} */
const DEEP = ["deep"];
/** @type {readonly Realm[]} */
const WET = ["sea", "deep"];
const LOOKS = "Only for looks";

/** The ship's plain solids serve any body, and its little things any vehicle that knows how. */
const BLOCKS = SHIP_PARTS.filter((p) => p.tab === "blocks" || (p.tab === "discs" && p.kind !== "saucer" && p.kind !== "lens")).map((p) => /** @type {VehiclePart} */ ({ ...p, tab: "blocks", note: "Build any shape of these", way: "solid", realms: EVERY, needs: "", price: FREE, gives: {} }));
/** @param {string} kind @param {string} needs @param {boolean} [rests] @returns {VehiclePart} */
const detail = (kind, needs, rests = false) => {
  const p = SHIP_PARTS.find((s) => s.kind === kind && s.tab === "details");
  if (!p) throw new Error(`no detail ${kind}`);
  return { ...p, tab: "details", note: LOOKS, way: "skin", realms: kind === "aerial" || kind === "radar" || kind === "skid" ? ALL : EVERY, needs, as: kind, ...(rests ? { rests } : {}), mass: 0, price: FREE, gives: {} };
};

/** @type {readonly VehiclePart[]} */
export const VEHICLE_PARTS = Object.freeze([
  // Bodies. A step is [along, across, up, down, squareness, lift].
  body("land", "cartbed", "Cart bed", "Open, with low sides", [2.5, 0.5, 1.3], [[0, 0.5, 0.72, 0.28, 12, -0.2], [1, 0.5, 0.72, 0.28, 12, -0.2]], FLAT, FLAT, open(0.88, 0.1)),
  body("land", "wagon", "Wagon", "Deep, with sides that lean out", [3.2, 0.85, 1.4], [[0, 0.5, 0.74, 0.18, 5, -0.18], [0.5, 0.47, 0.7, 0.28, 5, -0.2], [1, 0.5, 0.74, 0.18, 5, -0.18]], FLAT, FLAT, open(0.88, 0.1)),
  body("land", "coach", "Coach", "Closed and rounded", [2.2, 1.35, 1.3], [[0, 0.44, 0.5, 0.3, 4, 0], [0.3, 0.5, 0.5, 0.48, 4, 0], [0.7, 0.5, 0.5, 0.48, 4, 0], [1, 0.44, 0.5, 0.3, 4, 0]], [0.08, 0.3], [0.08, 0.3]),
  body("land", "roadster", "Roadster", "Long and low, with a bonnet", [3.1, 0.72, 1.35], [[0, 0.4, 0.3, 0.36, 3.6, 0], [0.2, 0.5, 0.46, 0.42, 4, 0], [0.45, 0.5, 0.42, 0.42, 4, 0], [0.6, 0.46, 0.5, 0.42, 4, 0], [1, 0.32, 0.34, 0.4, 3.4, 0]], [0.12, 0.6], [0.05, 0.3]),
  body("land", "saloon", "Saloon", "A cabin with a bonnet before it", [3, 1.2, 1.4], [[0, 0.44, 0.02, 0.42, 5, 0], [0.14, 0.5, 0.38, 0.48, 5, 0], [0.28, 0.48, 0.5, 0.48, 5, 0], [0.55, 0.48, 0.5, 0.48, 5, 0], [0.72, 0.5, 0.06, 0.48, 5, 0], [1, 0.42, 0.01, 0.42, 5, 0]], [0.05, 0.3], [0.08, 0.5]),
  body("land", "omnibus", "Omnibus", "Tall and square", [3.9, 1.5, 1.4], [[0, 0.47, 0.5, 0.48, 7, 0], [0.9, 0.5, 0.5, 0.5, 7, 0], [1, 0.46, 0.44, 0.48, 6, 0]], [0.05, 0.25], [0.07, 0.35]),
  body("land", "ironside", "Ironside", "Plates that slope to turn a blow", [3.4, 0.85, 1.7], [[0, 0.44, 0.24, 0.1, 9, 0], [0.12, 0.5, 0.46, 0.4, 9, 0], [0.72, 0.5, 0.5, 0.5, 9, 0], [1, 0.46, 0.02, 0.08, 8, 0]], [0.03, 0.1], [0.03, 0.2]),
  body("sea", "raft", "Raft", "Flat, and never sinks", [3.2, 0.3, 2.2], [[0, 0.46, 0.5, 0.5, 7, 0], [0.5, 0.5, 0.5, 0.5, 7, 0], [1, 0.46, 0.5, 0.5, 7, 0]], [0.03, 0.2], [0.03, 0.2]),
  body("sea", "canoe", "Canoe", "Narrow, pointed at both ends", [4.4, 0.62, 0.95], [[0, 0.04, 0.34, 0.1, 2, 0.3], [0.2, 0.36, 0.46, 0.42, 2.2, 0.06], [0.5, 0.5, 0.46, 0.5, 2.3, 0], [0.8, 0.36, 0.46, 0.42, 2.2, 0.06], [1, 0.04, 0.34, 0.1, 2, 0.3]], [0.03, 0.6], [0.03, 0.6], open(0.86, 0.16, 0.1)),
  body("sea", "longboat", "Longboat", "Open, with ends that rise", [6.2, 1, 1.6], [[0, 0.03, 0.34, 0.12, 2, 0.75], [0.14, 0.28, 0.42, 0.34, 2.2, 0.2], [0.36, 0.48, 0.42, 0.48, 2.4, 0.02], [0.62, 0.48, 0.42, 0.48, 2.4, 0.02], [0.86, 0.28, 0.42, 0.34, 2.2, 0.2], [1, 0.03, 0.34, 0.12, 2, 0.75]], [0.02, 0.6], [0.02, 0.6], open(0.86, 0.16, 0.1)),
  body("sea", "roundship", "Round ship", "Deep, with a deck", [5.4, 1.5, 2.1], [[0, 0.32, 0.12, 0.62, 3, 0.5], [0.25, 0.48, 0.1, 0.8, 2.7, 0.36], [0.6, 0.5, 0.1, 0.84, 2.6, 0.34], [0.86, 0.32, 0.11, 0.74, 2.2, 0.42], [1, 0.04, 0.12, 0.4, 2, 0.56]], [0.04, 0.25], [0.04, 0.6]),
  body("sea", "lighter", "Lighter", "Broad and square, with a flat deck", [5, 0.8, 2.1], [[0, 0.48, 0.16, 0.3, 8, 0.32], [0.12, 0.5, 0.16, 0.76, 8, 0.32], [0.86, 0.5, 0.16, 0.76, 8, 0.32], [1, 0.46, 0.16, 0.16, 7, 0.36]], FLAT, FLAT),
  body("sea", "steamer", "Steamer hull", "Long, with a straight stem", [7.4, 1.25, 1.6], [[0, 0.3, 0.1, 0.5, 2.8, 0.44], [0.16, 0.46, 0.1, 0.84, 3.4, 0.38], [0.72, 0.48, 0.1, 0.86, 3.6, 0.38], [0.9, 0.24, 0.1, 0.86, 2.6, 0.42], [1, 0.03, 0.1, 0.84, 2.2, 0.5]], [0.04, 0.5], [0.015, 0.6]),
  body("sea", "cutter", "Cutter", "Sharp ahead, flat behind", [4.4, 0.95, 1.5], [[0, 0.46, 0.12, 0.7, 4, 0.3], [0.45, 0.5, 0.14, 0.74, 3, 0.3], [0.78, 0.34, 0.16, 0.6, 2.2, 0.38], [1, 0.03, 0.12, 0.16, 2, 0.56]], [0.03, 0.2], [0.03, 0.8]),
  body("sea", "float", "Float", "Two of them make a boat of anything", [3.6, 0.42, 0.42], [[0, 0.2, 0.2, 0.2, 2, 0.1], [0.3, 0.5, 0.5, 0.5, 2.2, 0], [0.75, 0.48, 0.48, 0.48, 2.2, 0], [1, 0.06, 0.06, 0.06, 2, 0.34]], [0.08, 0.7], [0.05, 0.9]),
  body("deep", "cask", "Cask", "Staves and hoops, sealed with pitch", [2.8, 1.4, 1.4], [[0, 0.34, 0.34, 0.34, 2, 0], [0.5, 0.5, 0.5, 0.5, 2, 0], [1, 0.34, 0.34, 0.34, 2, 0]], [0.05, 0.25], [0.05, 0.25]),
  body("deep", "clam", "Clam", "Broad and round, two shells closed on each other", [3, 1.25, 2.7], [[0, 0.2, 0.2, 0.18, 2, 0.02], [0.3, 0.47, 0.44, 0.4, 2, 0], [0.62, 0.5, 0.5, 0.46, 2, 0], [1, 0.3, 0.22, 0.2, 2, -0.02]], [0.12, 1], [0.24, 1]),
  body("deep", "orb", "Orb", "Round, to bear the water from every side", [2, 2, 2], [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [0.5, 1], [0.5, 1]),
  body("deep", "cigar", "Long hull", "A tube with round ends", [6.8, 1.35, 1.35], [[0, 0.08, 0.08, 0.08, 2, 0], [0.24, 0.42, 0.42, 0.42, 2, 0], [0.45, 0.5, 0.5, 0.5, 2, 0], [0.86, 0.5, 0.5, 0.5, 2, 0], [1, 0.36, 0.36, 0.36, 2, 0]], [0.02, 0.6], [0.12, 1]),
  body("deep", "whale", "Whale", "Blunt ahead, drawn out to a tail", [5.6, 1.65, 1.7], [[0, 0.05, 0.07, 0.05, 2, 0.1], [0.25, 0.2, 0.22, 0.2, 2, 0.06], [0.6, 0.48, 0.48, 0.46, 2.1, 0], [0.88, 0.5, 0.5, 0.5, 2.2, 0], [1, 0.42, 0.42, 0.44, 2.2, 0]], [0.02, 0.6], [0.14, 1]),
  body("deep", "manta", "Manta", "Flat, and wider than it is long", [4, 0.95, 4.2], [[0, 0.05, 0.12, 0.08, 2, 0.02], [0.22, 0.13, 0.26, 0.24, 1.8, 0.02], [0.5, 0.46, 0.44, 0.4, 1.35, 0], [0.64, 0.5, 0.5, 0.46, 1.4, 0], [0.88, 0.26, 0.4, 0.4, 1.8, 0], [1, 0.14, 0.24, 0.26, 2, 0]], [0.02, 0.6], [0.06, 0.9]),
  body("air", "basket", "Basket", "Open, to stand in", [1.3, 0.8, 1.2], [[0, 0.5, 0.8, 0.2, 6, -0.3], [1, 0.5, 0.8, 0.2, 6, -0.3]], [0.06, 0.2], [0.06, 0.2], open(0.9, 0.14, 0.05)),
  body("air", "gondola", "Gondola", "Long, to hang under a balloon", [3.2, 0.8, 0.95], [[0, 0.24, 0.46, 0.24, 3, 0], [0.25, 0.48, 0.46, 0.48, 3.4, 0], [0.75, 0.5, 0.46, 0.48, 3.4, 0], [1, 0.26, 0.4, 0.2, 2.8, 0.06]], [0.1, 0.6], [0.14, 0.8]),
  body("air", "fuselage", "Fuselage", "Blunt ahead, drawn out behind", [4.4, 0.95, 0.85], [[0, 0.08, 0.16, 0.12, 2.4, 0.12], [0.4, 0.4, 0.4, 0.4, 2.8, 0.02], [0.7, 0.5, 0.5, 0.5, 2.8, 0], [1, 0.44, 0.44, 0.44, 2.2, 0]], [0.02, 0.6], [0.05, 0.35]),
  body("air", "pod", "Pod", "Round ahead, thin behind", [2.8, 1.25, 1.25], [[0, 0.06, 0.08, 0.06, 2, 0.24], [0.35, 0.2, 0.2, 0.2, 2, 0.16], [0.62, 0.46, 0.46, 0.46, 2.1, 0], [1, 0.46, 0.44, 0.48, 2.1, -0.03]], [0.03, 0.6], [0.3, 1]),
  body("air", "liner", "Liner", "A long tube", [5.8, 0.95, 0.95], [[0, 0.08, 0.1, 0.06, 2, 0.3], [0.28, 0.48, 0.48, 0.48, 2.1, 0], [0.85, 0.5, 0.5, 0.5, 2.1, 0], [1, 0.42, 0.36, 0.44, 2.1, -0.04]], [0.03, 0.7], [0.16, 1]),
  body("air", "dart", "Dart", "Thin, with a sharp nose", [5, 0.7, 0.8], [[0, 0.44, 0.42, 0.4, 2.8, 0], [0.4, 0.5, 0.5, 0.46, 2.8, 0], [0.7, 0.34, 0.4, 0.36, 2.2, -0.02], [1, 0.03, 0.03, 0.03, 2, -0.1]], [0.04, 0.3], [0.03, 0.9]),
  ...BLOCKS,

  // On land. Each stands on the ground: `box[1]` is how far that is below its middle.
  fitting("movers", "sledge", "Sledge runner", "Slides where there are no wheels; hard to pull", { size: 0.9, box: [0.9, 0.36, 0.25], way: "side", foot: true, realms: LAND, mass: 0.08, price: [1, 0], gives: { drive: 0.3, roll: 2.2, rough: 0.45 }, sink: 0.04 }),
  fitting("movers", "cartwheel", "Cart wheel", "Light and easily made", { size: 0.9, box: [0.5, 0.5, 0.3], way: "side", foot: true, realms: LAND, needs: "wheel", next: "tyre", mass: 0.09, price: [1, 0], gives: { drive: 0.35, roll: 1, rough: 0.32 }, sink: 0.14, dials: ["Spokes", "Thick"] }),
  fitting("movers", "ironwheel", "Traction wheel", "Takes a steam engine's pull; heavy", { size: 1.1, box: [0.5, 0.5, 0.32], way: "side", foot: true, realms: LAND, needs: "steam", mass: 0.3, price: [0, 2], gives: { drive: 0.8, roll: 1.3, rough: 0.55 }, sink: 0.2, dials: ["Cleats", "Thick"] }),
  fitting("movers", "tyre", "Tyred wheel", "Fast on a road, poor off it", { size: 0.8, box: [0.5, 0.5, 0.32], way: "side", foot: true, realms: LAND, needs: "engines", mass: 0.12, price: [0, 1], gives: { drive: 0.75, roll: 0.5, rough: 0.34 }, sink: 0.12, dials: ["Hub", "Thick"] }),
  fitting("movers", "track", "Track", "Goes anywhere, slowly; heavy", { size: 1, box: [1.35, 0.42, 0.34], way: "side", foot: true, realms: LAND, needs: "engines", mass: 0.55, price: [0, 4], gives: { drive: 1.6, roll: 1.7, rough: 0.86, armour: 0.05 }, sink: 0.2, dials: ["Long", "Thick"] }),
  fitting("movers", "leg", "Walking leg", "Steps over anything; dear, and takes much power", { size: 1, box: [0.45, 0.95, 0.35], way: "side", foot: true, realms: LAND, needs: "computing", mass: 0.34, price: [0, 3], gives: { drive: 0.7, roll: 1.5, rough: 0.96, turn: 0.12 }, sink: 0.12, dials: ["Reach", "Thick"] }),

  // At sea.
  fitting("movers", "oars", "Bank of oars", "Needs no wind, but a rower for each", { size: 1, box: [0.8, 0.3, 0.7], way: "side", realms: SEA, needs: "rafts", mass: 0.1, price: [1, 0], gives: { push: 0.17, uses: 1, turn: 0.12 }, dials: ["Oars", "Span"] }),
  fitting("movers", "paddlewheel", "Paddle wheel", "Turns well; the first to use steam", { size: 1.2, box: [0.62, 0.62, 0.25], way: "side", realms: SEA, needs: "steam", mass: 0.34, price: [2, 1], gives: { drive: 0.85, turn: 0.22 }, sink: 0.24, dials: ["Blades", "Thick"] }),
  fitting("movers", "screw", "Screw", "Strong, and safe under the water", { size: 0.8, box: [0.35, 0.4, 0.4], way: "tail", realms: WET, needs: "steel", next: "waterjet", mass: 0.3, price: [0, 2], gives: { drive: 2, turn: 0.05 }, sink: 0.25, dials: ["Blades", "Bell"] }),
  fitting("movers", "waterjet", "Water jet", "For a great deal of power; heavy", { size: 0.8, box: [0.5, 0.3, 0.3], way: "tail", realms: WET, needs: "computing", mass: 0.55, price: [0, 4], gives: { drive: 3.6, turn: 0.35 }, sink: 0.22, dials: ["Long", "Bell"] }),
  fitting("movers", "outrigger", "Outrigger", "Steadies a narrow boat; drags a little", { size: 1, box: [1.2, 0.3, 0.75], way: "side", realms: SEA, needs: "rafts", mass: 0.14, price: [1, 0], gives: { steady: 0.17, slip: -0.05 }, dials: ["Long", "Span"] }),
  fitting("movers", "keel", "Fin keel", "Steady in a rough sea; weighs", { size: 1, box: [0.6, 0.5, 0.1], way: "hang", realms: SEA, needs: "sails", mass: 0.36, price: [1, 1], gives: { steady: 0.34, turn: 0.08 } }),
  fitting("movers", "foil", "Hydrofoil", "Lifts the hull clear at speed; poor in a rough sea", { size: 1, box: [0.4, 0.65, 0.7], way: "hang", realms: SEA, needs: "flight", mass: 0.26, price: [0, 3], gives: { slip: 0.3, steady: -0.06 }, dials: ["Span", "Tall"] }),
  fitting("movers", "rudder", "Rudder", "Turns the boat", { size: 0.8, box: [0.3, 0.5, 0.08], way: "tail", realms: WET, needs: "rafts", mass: 0.08, price: [1, 0], gives: { turn: 0.45 }, dials: ["Long", "Tall"] }),

  // Under the sea. Ballast is what makes it a submersible: it must be able to take all the weight down, and bring it up.
  fitting("movers", "stones", "Ballast stones", "Take it down; let go, one by one, to come up", { size: 1, box: [0.5, 0.45, 0.4], way: "hang", realms: DEEP, next: "ballasttank", mass: 0.34, price: [1, 0], gives: { dive: 2.7, turn: -0.05 }, dials: ["Long", "Deep"] }),
  fitting("movers", "ballasttank", "Ballast tank", "Lets water in to sink, and pumps it out to rise", { size: 1, box: [0.85, 0.45, 0.3], way: "hang", realms: DEEP, needs: "iron", mass: 0.42, price: [0, 2], gives: { dive: 4.6 }, dials: ["Long", "Thick"] }),
  fitting("movers", "planes", "Diving planes", "Tilt it up or down, and steer; need little", { size: 0.9, box: [0.35, 0.06, 0.55], way: "wing", realms: DEEP, needs: "metal", mass: 0.09, price: [0, 1], gives: { dive: 0.4, turn: 0.2 }, sink: -0.06, dials: ["Span", "Sweep"] }),
  fitting("movers", "flippers", "Bank of flippers", "Worked from inside; an oarsman for each", { size: 1, box: [0.75, 0.25, 0.7], way: "side", realms: DEEP, needs: "rafts", mass: 0.1, price: [1, 0], gives: { push: 0.13, uses: 1, turn: 0.16 }, dials: ["Flippers", "Span"] }),
  fitting("movers", "fishtail", "Fish tail", "Beats from side to side; nimble and gentle", { size: 1.1, box: [0.75, 0.6, 0.3], way: "tail", realms: DEEP, needs: "rafts", next: "screw", mass: 0.16, price: [2, 0], gives: { drive: 0.65, turn: 0.32 }, sink: 0.16, dials: ["Long", "Fluke"] }),
  fitting("movers", "thruster", "Thruster", "Holds it still, or turns it on the spot", { size: 0.8, box: [0.45, 0.4, 0.56], way: "side", realms: DEEP, needs: "computing", mass: 0.24, price: [0, 3], gives: { drive: 0.8, turn: 0.4, dive: 0.5 }, sink: 0.42, dials: ["Long", "Bell"] }),
  // Sails: on land and at sea.
  fitting("movers", "squaresail", "Square sail", "Strong before the wind; clumsy", { size: 1.5, box: [0.35, 1.5, 0.95], way: "stand", realms: ["land", "sea"], needs: "sails", mass: 0.24, price: [2, 0], gives: { push: 0.6, turn: -0.06 }, dials: ["Wide", "Tall"] }),
  fitting("movers", "lateen", "Slanting sail", "Turns readily; gentler", { size: 1.5, box: [0.95, 1.4, 0.2], way: "stand", realms: ["land", "sea"], needs: "sails", mass: 0.2, price: [2, 0], gives: { push: 0.44, turn: 0.16 } }),
  fitting("movers", "ribsail", "Ribbed sail", "Holds its shape in any wind; heavy", { size: 1.5, box: [0.75, 1.45, 0.2], way: "stand", realms: ["land", "sea"], needs: "iron", mass: 0.36, price: [2, 1], gives: { push: 0.62, turn: 0.1 } }),

  // In the air.
  fitting("movers", "balloon", "Balloon", "Goes up, and then where the wind goes", { size: 1.5, box: [0.95, 1.5, 0.95], way: "stand", realms: AIR, needs: "balloons", mass: 0.3, price: [2, 0], gives: { lift: 2.6, drag: 1.3 }, dials: ["Stalk", "Wide"] }),
  fitting("movers", "gasbag", "Airship bag", "Lifts a great deal; a wall to the wind", { size: 1.5, box: [2, 1.2, 0.75], way: "stand", realms: AIR, needs: "steam", mass: 0.75, price: [1, 3], gives: { lift: 5.6, drag: 1.2 }, dials: ["Long", "Wide"] }),
  fitting("movers", "clothwing", "Cloth wing", "Light; needs speed to hold you up", { size: 1.5, box: [0.45, 0.1, 1.1], way: "wing", realms: AIR, needs: "flight", next: "metalwing", mass: 0.16, price: [2, 0], gives: { lift: 1.15, drag: 0.12, turn: 0.14 }, sink: -0.06, dials: ["Span", "Sweep"] }),
  fitting("movers", "twinwing", "Double wing", "Lifts more, and turns well; more drag", { size: 1.4, box: [0.45, 0.5, 1.1], way: "wing", realms: AIR, needs: "flight", mass: 0.26, price: [3, 0], gives: { lift: 1.9, drag: 0.34, turn: 0.22 }, sink: -0.06, dials: ["Span", "Tall"] }),
  fitting("movers", "metalwing", "Metal wing", "Slips through the air; heavy", { size: 1.5, box: [0.45, 0.08, 0.7], way: "wing", as: "swept", realms: AIR, needs: "rockets", mass: 0.42, price: [0, 4], gives: { lift: 1.95, drag: 0.08, turn: 0.12 }, sink: -0.08, dials: ["Span", "Sweep"] }),
  fitting("movers", "rotor", "Rotor", "Rises straight up; takes much power", { size: 1.5, box: [1.5, 0.45, 1.5], way: "stand", realms: AIR, needs: "flight", mass: 0.42, price: [0, 3], gives: { lift: 3.6, drive: 0.55, drag: 0.5, turn: 0.3 }, dials: ["Blades", "Stalk"] }),
  fitting("movers", "airscrew", "Airscrew", "Pulls through the air", { size: 0.9, box: [0.35, 0.75, 0.75], way: "tail", realms: ["air", "sea", "land"], needs: "balloons", mass: 0.14, price: [1, 0], gives: { drive: 1.15 }, sink: 0.2, dials: ["Blades", "Bell"] }),
  fitting("movers", "ductfan", "Ducted fan", "Quiet, and turns well; heavy", { size: 0.9, box: [0.3, 0.55, 0.55], way: "tail", realms: ["air", "land"], needs: "clean", mass: 0.34, price: [0, 3], gives: { drive: 1.7, turn: 0.25 }, sink: 0.45, dials: ["Long", "Bell"] }),
  fitting("movers", "tailplane", "Tail fin", "Steers a flyer", { size: 0.9, box: [0.4, 0.08, 0.5], way: "wing", as: "fin", realms: AIR, needs: "balloons", mass: 0.07, price: [1, 0], gives: { turn: 0.24, drag: 0.02 }, sink: -0.06, dials: ["Span", "Sweep"] }),

  // Power. What the movers cannot put down is wasted.
  fitting("power", "treadwheel", "Treadwheel", "One of your own runs in it; no fuel", { size: 1.1, box: [0.5, 0.95, 0.3], way: "stand", needs: "wheel", next: "boiler", mass: 0.22, price: [2, 0], gives: { power: 0.3, uses: 1 }, dials: ["Spokes", "Thick"] }),
  fitting("power", "boiler", "Steam engine", "Strong, heavy and thirsty", { size: 1, box: [0.75, 0.8, 0.4], way: "stand", needs: "steam", next: "motor", mass: 0.95, price: [0, 4], gives: { power: 1.6, thirst: 1.5 }, dials: ["Long", "Tall"] }),
  fitting("power", "crank", "Hand crank", "Two hands turn it; no fuel, and no air wasted on a fire", { size: 0.9, box: [0.4, 0.55, 0.4], way: "stand", realms: DEEP, needs: "wheel", next: "dynamo", mass: 0.16, price: [1, 0], gives: { power: 0.26, uses: 1 }, dials: ["Long", "Tall"] }),
  fitting("power", "dynamo", "Electric motor", "Sips; gentle for its weight", { size: 0.8, box: [0.5, 0.55, 0.4], way: "stand", realms: EVERY, needs: "electricity", mass: 0.55, price: [0, 3], gives: { power: 0.9, thirst: 0.45 }, dials: ["Long", "Bands"] }),
  fitting("power", "motor", "Oil motor", "Strong for its weight; burns oil", { size: 0.9, box: [0.6, 0.6, 0.4], way: "stand", needs: "engines", next: "cleanmotor", mass: 0.55, price: [0, 5], gives: { power: 2, thirst: 1 }, dials: ["Long", "Pipes"] }),
  fitting("power", "starmotor", "Star motor", "Light, for flying; thirsty", { size: 0.9, box: [0.3, 0.45, 0.45], way: "tail", needs: "flight", mass: 0.34, price: [0, 5], gives: { power: 1.7, thirst: 1.25 }, sink: 0.12, dials: ["Pistons", "Bell"] }),
  fitting("power", "jet", "Jet", "Pushes by itself, very hard; very thirsty", { size: 1.1, box: [0.65, 0.3, 0.3], way: "tail", as: "jet", needs: "rockets", mass: 0.55, price: [0, 7], gives: { push: 2.3, thirst: 2.1 }, sink: 0.2, dials: ["Long", "Bell"] }),
  fitting("power", "cleanmotor", "Clean motor", "Hardly any fuel; much metal to make", { size: 0.9, box: [0.5, 0.65, 0.45], way: "stand", realms: EVERY, needs: "clean", mass: 0.75, price: [0, 9], gives: { power: 2, thirst: 0.12 }, dials: ["Long", "Tall"] }),

  // Crew.
  fitting("seats", "bench", "Bench", "Two sit here, in the open", { size: 0.8, box: [0.3, 0.45, 0.6], way: "stand", mass: 0.08, price: [1, 0], gives: { hands: 2 }, dials: ["Wide", "Tall"] }),
  fitting("seats", "wheelseat", "Driver's seat", "One sits here, and steers well", { size: 0.8, box: [0.55, 0.6, 0.35], way: "stand", needs: "wheel", mass: 0.1, price: [1, 0], gives: { hands: 1, turn: 0.2 }, dials: ["Long", "Tall"] }),
  fitting("seats", "cab", "Covered cab", "Two, out of the rain and a little safer", { size: 1, box: [0.55, 0.65, 0.6], way: "stand", next: "glasscab", mass: 0.24, price: [2, 0], gives: { hands: 2, armour: 0.08 }, dials: ["Wide", "Tall"] }),
  fitting("seats", "wheelhouse", "Wheelhouse", "Three, with a view all round; heavy", { size: 1.1, box: [0.5, 0.5, 0.6], way: "stand", as: "bridge", needs: "steam", mass: 0.42, price: [1, 2], gives: { hands: 3, armour: 0.1, turn: 0.1 }, dials: ["Wide", "Tall"] }),
  fitting("seats", "glasscab", "Glass cab", "Two, under glass", { size: 0.9, box: [0.9, 0.3, 0.38], as: "canopy", realms: EVERY, needs: "steel", mass: 0.2, price: [0, 2], gives: { hands: 2, turn: 0.05 }, dials: ["Long", "Tall"] }),
  fitting("seats", "saddle", "Rider's saddle", "One rides outside, in the water, and sees all round", { size: 0.8, box: [0.45, 0.4, 0.35], way: "stand", realms: DEEP, mass: 0.05, price: [1, 0], gives: { hands: 1, turn: 0.15 }, dials: ["Long", "Tall"] }),
  fitting("seats", "divebell", "Diving bell", "Two sit under it in the air it takes down", { size: 1, box: [0.5, 0.6, 0.5], way: "hang", realms: DEEP, needs: "metal", mass: 0.42, price: [1, 1], gives: { hands: 2, air: 3 }, dials: ["Wide", "Tall"] }),
  fitting("seats", "hatchtower", "Conning tower", "Three, shut in, with a hatch to climb out by", { size: 1, box: [0.6, 0.55, 0.35], way: "stand", realms: DEEP, needs: "iron", mass: 0.36, price: [0, 2], gives: { hands: 3, armour: 0.08, air: 1 }, dials: ["Long", "Tall"] }),
  fitting("seats", "glassnose", "Glass nose", "Two, with the sea before them", { size: 1, box: [0.4, 0.5, 0.5], way: "tail", realms: DEEP, needs: "steel", mass: 0.28, price: [0, 3], gives: { hands: 2, turn: 0.18, air: 1 }, sink: 0.05, dials: ["Long", "Bars"] }),
  fitting("seats", "sphere", "Pressure sphere", "Two, in a ball of steel, for the deepest places", { size: 1, box: [0.6, 0.6, 0.6], way: "hang", realms: DEEP, needs: "steel", mass: 0.7, price: [0, 6], gives: { hands: 2, brace: 0.4, air: 6, armour: 0.1 }, sink: 0.4, dials: ["Windows", "Collar"] }),
  fitting("seats", "cupola", "Cupola", "One, well armoured", { size: 0.7, box: [0.4, 0.8, 0.4], way: "stand", as: "tower", realms: EVERY, needs: "iron", mass: 0.3, price: [0, 2], gives: { hands: 1, armour: 0.18 }, dials: ["Stalk", "Head"] }),

  // Weapons. Each takes somebody to work it.
  fitting("arms", "ballista", "Great bow", "For groups in the open", { size: 0.9, box: [0.6, 0.4, 0.6], way: "stand", needs: "siege", next: "repeater", mass: 0.24, price: [2, 0], gives: { harm: 0.4, breach: 0.1, uses: 1 }, dials: ["Long", "Wide"] }),
  fitting("arms", "catapult", "Stone thrower", "For walls; slow against groups", { size: 1, box: [0.75, 0.6, 0.4], way: "stand", needs: "siege", next: "cannon", mass: 0.42, price: [3, 0], gives: { harm: 0.12, breach: 0.55, uses: 1 }, dials: ["Long", "Tall"] }),
  fitting("arms", "ram", "Ram", "For gates, and safer behind it", { size: 1, box: [0.5, 0.3, 0.45], way: "tail", as: "ram", realms: EVERY, needs: "siege", mass: 0.32, price: [1, 1], gives: { breach: 0.4, armour: 0.15 }, sink: 0.05, dials: ["Long", "Wide"] }),
  fitting("arms", "cannon", "Cannon", "For walls, and groups close by", { size: 1, box: [0.8, 0.4, 0.35], way: "stand", needs: "powder", next: "turret", mass: 0.6, price: [1, 3], gives: { harm: 0.35, breach: 0.8, uses: 1 }, dials: ["Long", "Thick"] }),
  fitting("arms", "repeater", "Repeater", "For groups; no use against walls", { size: 0.8, box: [0.6, 0.16, 0.16], as: "repeater", needs: "steel", mass: 0.3, price: [0, 3], gives: { harm: 0.95, breach: 0.06, uses: 1 }, sink: 0.05, dials: ["Long", "Thick"] }),
  fitting("arms", "turret", "Turret", "For both; very heavy", { size: 1.1, box: [0.5, 0.35, 0.35], way: "stand", as: "turret", needs: "steel", mass: 1, price: [0, 6], gives: { harm: 0.8, breach: 1, armour: 0.12, uses: 1 }, dials: ["Long", "Thick"] }),
  fitting("arms", "bombbay", "Bomb bay", "For walls, from above", { size: 0.9, box: [0.5, 0.22, 0.35], as: "bay", realms: AIR, needs: "flight", mass: 0.42, price: [0, 3], gives: { breach: 1.3, uses: 1 }, dials: ["Long", "Thick"] }),
  fitting("arms", "harpoon", "Harpoon gun", "For groups, and anything that swims", { size: 0.9, box: [0.65, 0.4, 0.2], way: "stand", realms: DEEP, needs: "siege", mass: 0.2, price: [1, 1], gives: { harm: 0.45, breach: 0.06, uses: 1 }, dials: ["Long", "Tall"] }),
  fitting("arms", "minelayer", "Mine rail", "Lets go mines that sink and burst; slow, and for walls", { size: 0.9, box: [0.6, 0.3, 0.3], way: "tail", realms: DEEP, needs: "powder", mass: 0.44, price: [1, 2], gives: { harm: 0.3, breach: 0.75, uses: 1 }, sink: 0.3, dials: ["Long", "Thick"] }),
  fitting("arms", "torpedo", "Torpedo tube", "For walls and hulls from afar; much metal", { size: 1, box: [0.85, 0.22, 0.22], way: "side", realms: DEEP, needs: "engines", mass: 0.55, price: [0, 6], gives: { harm: 0.25, breach: 1.6, uses: 1 }, sink: 0.1, dials: ["Long", "Thick"] }),
  fitting("arms", "rack", "Rocket rack", "For walls from afar; much metal", { size: 0.9, box: [0.45, 0.25, 0.4], as: "rack", needs: "rockets", mass: 0.5, price: [0, 8], gives: { harm: 0.6, breach: 1.7, uses: 1 }, sink: 0.05, dials: ["Long", "Thick"] }),

  // Stores and armour.
  fitting("stores", "barrels", "Barrels", "Goods, wherever there is room", { size: 0.8, box: [0.5, 0.35, 0.35], way: "stand", realms: EVERY, mass: 0.16, price: [1, 0], gives: { load: 0.55 }, dials: ["Long", "Tall"] }),
  fitting("stores", "crate", "Cargo crate", "More goods; heavy", { size: 1, box: [0.6, 0.35, 0.4], as: "crate", realms: EVERY, needs: "iron", mass: 0.4, price: [1, 1], gives: { load: 1.35 }, dials: ["Long", "Tall"] }),
  fitting("stores", "tanks", "Fuel drums", "Fuel, to go further", { size: 0.8, box: [0.6, 0.25, 0.4], as: "drums", realms: EVERY, needs: "steam", mass: 0.36, price: [0, 1], gives: { tank: 1 }, sink: 0.12, dials: ["Long", "Bands"] }),
  fitting("stores", "hides", "Hides", "Stops an arrow; weighs little", { size: 0.9, box: [0.5, 0.1, 0.42], next: "plating", mass: 0.09, price: [1, 0], gives: { armour: 0.12 }, dials: ["Long", "Wide"] }),
  fitting("stores", "shields", "Row of shields", "Stops an arrow, and shows who you are", { size: 1, box: [0.95, 0.3, 0.1], way: "side", mass: 0.17, price: [2, 0], gives: { armour: 0.22 }, dials: ["Long", "Tall"] }),
  fitting("stores", "plating", "Armour plate", "Takes a beating; weighs a great deal", { size: 0.9, box: [0.5, 0.12, 0.45], as: "plating", realms: EVERY, needs: "iron", mass: 0.5, price: [0, 3], gives: { armour: 0.5 }, dials: ["Long", "Wide"] }),

  fitting("stores", "aircask", "Air cask", "A little breath, sealed in wood", { size: 0.8, box: [0.5, 0.3, 0.3], way: "side", realms: DEEP, next: "airtanks", mass: 0.12, price: [1, 0], gives: { air: 8 }, sink: 0.18, dials: ["Long", "Thick"] }),
  fitting("stores", "airtanks", "Air bottles", "Breath for a day, pressed into iron", { size: 0.8, box: [0.55, 0.25, 0.4], realms: DEEP, needs: "iron", mass: 0.3, price: [0, 1], gives: { air: 36 }, sink: 0.08, dials: ["Long", "Many"] }),
  fitting("stores", "airmaker", "Air from water", "Splits the sea for its breath, for a week or more", { size: 0.9, box: [0.4, 0.5, 0.35], way: "stand", realms: DEEP, needs: "electricity", mass: 0.6, price: [0, 5], gives: { air: 400 }, dials: ["Wide", "Tall"] }),
  fitting("stores", "ribs", "Hull ribs", "Hold the hull against the water: deeper", { size: 1, box: [0.6, 0.6, 0.2], way: "side", realms: DEEP, needs: "iron", mass: 0.26, price: [0, 2], gives: { brace: 0.14, armour: 0.06 }, sink: 0.02, dials: ["Many", "Tall"] }),

  // Details do nothing and weigh nothing.
  fitting("details", "lantern", "Lantern", LOOKS, { size: 0.6, box: [0.15, 0.4, 0.15], way: "stand", mass: 0, dials: ["Tall", "Lens"] }),
  fitting("details", "pennant", "Pennant", LOOKS, { size: 0.9, box: [0.4, 0.7, 0.06], way: "stand", mass: 0, dials: ["Long", "Tall"] }),
  fitting("details", "figurehead", "Figurehead", LOOKS, { size: 0.9, box: [0.45, 0.5, 0.15], way: "tail", realms: EVERY, mass: 0, dials: ["Curl", "Tall"] }),
  fitting("details", "anchor", "Anchor", LOOKS, { size: 0.6, box: [0.3, 0.4, 0.1], way: "side", realms: EVERY, needs: "metal", mass: 0, dials: ["Wide", "Tall"] }),
  fitting("details", "funnel", "Funnel", LOOKS, { size: 0.9, box: [0.2, 0.7, 0.2], way: "stand", needs: "steam", mass: 0, dials: ["Tall", "Wide"] }),
  fitting("details", "gear", "Landing wheels", "What a flyer stands and rolls on; only for looks", { size: 1, box: [0.2, 0.61, 0.15], way: "hang", rests: true, realms: AIR, needs: "metal", mass: 0, dials: ["Tall", "Wide"] }),
  fitting("details", "mudguard", "Mudguard", LOOKS, { size: 0.9, box: [0.6, 0.35, 0.2], way: "side", needs: "metal", mass: 0, dials: ["Long", "Thick"] }),
  fitting("details", "bumper", "Bumper", LOOKS, { size: 0.9, box: [0.1, 0.15, 0.65], way: "tail", needs: "steel", mass: 0, dials: ["Long", "Wide"] }),
  fitting("details", "awning", "Awning", LOOKS, { size: 1, box: [0.7, 0.9, 0.55], way: "stand", mass: 0, dials: ["Long", "Tall"] }),
  fitting("details", "lure", "Lure lamp", "A light on a stalk, as fish of the deep have; only for looks", { size: 0.9, box: [0.4, 0.5, 0.12], realms: DEEP, ahead: true, mass: 0, dials: ["Long", "Lamp"] }),
  fitting("details", "dorsal", "Back fin", LOOKS, { size: 1, box: [0.55, 0.4, 0.06], way: "stand", realms: DEEP, mass: 0, dials: ["Long", "Tall"] }),
  fitting("details", "periscope", "Periscope", LOOKS, { size: 0.9, box: [0.15, 0.75, 0.15], way: "stand", realms: DEEP, needs: "steel", mass: 0, dials: ["Tall", "Head"] }),
  fitting("details", "claw", "Working claw", LOOKS, { size: 0.9, box: [0.6, 0.35, 0.2], way: "side", realms: DEEP, needs: "steel", mass: 0, dials: ["Reach", "Grip"] }),
  detail("horn", ""), detail("crest", ""), detail("porthole", "steam"), detail("windows", "steam"), detail("hatch", "iron"), detail("pipe", "steam"), detail("vent", "steam"), detail("skid", "metal", true),
  detail("searchlight", "electricity"), detail("beacon", "electricity"), detail("aerial", "electricity"), detail("intake", "engines"), detail("radar", "computing"),
]);

const byKind = new Map(VEHICLE_PARTS.map((p) => [p.kind, p]));
if (byKind.size !== VEHICLE_PARTS.length) throw new Error("two vehicle parts of one name");
for (const p of VEHICLE_PARTS) if (p.needs && !KNOW_HOW[p.needs]) throw new Error(`${p.kind} needs ${p.needs}`);

/** @param {string} kind @returns {VehiclePart} */
export function vehiclePart(kind) {
  const p = byKind.get(kind);
  if (!p) throw new Error(`no vehicle part ${kind}`);
  return p;
}
/** @param {string} kind */
export const isVehiclePart = (kind) => byKind.has(kind);

/** What a tab holds for a vehicle of a realm: its own bodies first. @param {string} tab @param {Realm} realm */
export function partsFor(tab, realm) {
  const all = VEHICLE_PARTS.filter((p) => p.tab === tab);
  if (tab === "bodies") return [...all.filter((p) => p.realms[0] === realm), ...all.filter((p) => p.realms[0] !== realm)];
  return all.filter((p) => p.realms.includes(realm));
}
