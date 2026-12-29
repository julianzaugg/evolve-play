// @ts-check
// The yard's catalogue: every piece a ship can be built of. Solids (hulls, blocks, discs) give room and take
// the shape they are pulled into; fittings do one thing each. Nothing is free: every piece has mass, and what
// it gives and what it weighs grow together, so a big one is as good a bargain as many small ones and no kind
// is simply better than another of its tab. A weapon or a beam is what lets the ship use its tools (`POWERS`):
// without one the ship cannot. How each is drawn is in src/render/space/ship-part-meshes.js. Pure.

/** @typedef {import("../build/pieces.js").PieceKind} PieceKind */
/** @typedef {import("../build/loft.js").Loft} Loft */
/** @typedef {import("../build/loft.js").Step} Step */

/**
 * What a fitting gives at size 1. Shares of a middling ship's needs, but for `thirst`, which is how much energy a
 * light year takes with this engine against the usual.
 * @typedef {object} Gives
 * @property {number} [seat] somewhere to fly it from
 * @property {number} [thrust]
 * @property {number} [thirst]
 * @property {number} [turn]
 * @property {number} [guns]
 * @property {number} [laser]
 * @property {number} [missiles]
 * @property {number} [bombs]
 * @property {number} [lift]
 * @property {number} [climate]
 * @property {number} [land]
 * @property {number} [tank]
 * @property {number} [hold]
 * @property {number} [armour]
 */

/**
 * A morph of a fitting: `form[i]` of the piece, -1..1.
 * @typedef {object} Dial
 * @property {string} name
 */

/**
 * @typedef {object} ShipPartExtra
 * @property {string} tab
 * @property {string} name
 * @property {string} note a few words: what it is good for
 * @property {number} mass at size 1; a solid's follows from its shape
 * @property {Gives} gives
 * @property {readonly Dial[]} dials
 */
/** @typedef {PieceKind & ShipPartExtra} ShipPart */

/** The palette's tabs, in order. */
export const SHIP_TABS = Object.freeze([
  { key: "hulls", label: "Hulls" },
  { key: "blocks", label: "Blocks" },
  { key: "discs", label: "Discs and domes" },
  { key: "cockpits", label: "Cockpits" },
  { key: "wings", label: "Wings and fins" },
  { key: "engines", label: "Engines" },
  { key: "guns", label: "Weapons" },
  { key: "works", label: "Beams, stores and armour" },
  { key: "details", label: "Details" },
]);

/** @typedef {"guns" | "laser" | "missiles" | "bombs" | "lift" | "climate" | "land"} Power */

/**
 * What a ship can do only with a fitting for it, and what that is called. The tools that need each are in
 * src/core/stages/space-tools.js.
 * @type {Readonly<Record<Power, string>>}
 */
export const POWERS = Object.freeze({ guns: "guns", laser: "laser", missiles: "missiles", bombs: "bombs", lift: "lifting beam", climate: "climate beam", land: "ground beam" });
export const POWER_KEYS = /** @type {readonly Power[]} */ (Object.freeze(Object.keys(POWERS)));

/** How a fitting's mass and gifts grow with its size. */
export const BULK = 2.4;

/**
 * @param {string} tab @param {string} kind @param {string} name @param {string} note
 * @param {[number, number, number]} usual @param {"x" | "y"} axis @param {Step[]} steps
 * @param {[number, number]} tail @param {[number, number]} nose @param {import("../build/loft.js").Carve} [carve]
 * @returns {ShipPart}
 */
function solid(tab, kind, name, note, usual, axis, steps, tail, nose, carve) {
  /** @type {Loft} */
  const loft = { axis, steps, tail, nose, ...(carve ? { carve } : {}) };
  return { tab, kind, name, note, usual, loft, seat: "solid", mass: 0, gives: {}, dials: [] };
}

/**
 * @param {string} tab @param {string} kind @param {string} name @param {string} note
 * @param {{ size?: number, box: [number, number, number], mass: number, gives?: Gives, seat?: PieceKind["seat"], ahead?: boolean, sink?: number, dials?: string[] }} o
 * @returns {ShipPart}
 */
function fitting(tab, kind, name, note, { size = 1, box, mass, gives = {}, seat = "on", ahead = false, sink = 0, dials = [] }) {
  return { tab, kind, name, note, usual: [size, size, size], box, mass, gives, seat, ahead, sink, dials: dials.map((d) => ({ name: d })) };
}

const ROOM = "Room for energy and cargo";
/** @type {[number, number]} */
const DOME = [0.5, 1];
/** @type {[number, number]} */
const SOFT = [0.12, 0.55];
/** @type {[number, number]} */
const FLAT = [0.035, 0.14];

/** @type {readonly ShipPart[]} */
export const SHIP_PARTS = Object.freeze([
  // Hulls: long solids with a front and a back. A step is [along, across, up, down, squareness, lift].
  solid("hulls", "minnow", "Minnow", ROOM, [2.6, 0.8, 0.95], "x", [[0, 0.3, 0.3, 0.3, 2, 0.05], [0.35, 0.46, 0.48, 0.42, 2.2, 0], [0.62, 0.5, 0.5, 0.46, 2.3, 0], [1, 0.2, 0.18, 0.2, 2, -0.06]], [0.22, 0.75], [0.4, 1]),
  solid("hulls", "runner", "Runner", ROOM, [2.7, 0.62, 1.15], "x", [[0, 0.44, 0.34, 0.4, 4, 0.02], [0.3, 0.5, 0.5, 0.46, 4, 0], [0.55, 0.5, 0.48, 0.46, 4, 0], [0.78, 0.46, 0.24, 0.44, 4, -0.02], [1, 0.36, 0.12, 0.3, 3.4, -0.06]], [0.07, 0.4], [0.12, 0.6]),
  solid("hulls", "barge", "Barge", ROOM, [2.7, 0.85, 1.1], "x", [[0, 0.46, 0.46, 0.42, 6, 0], [0.6, 0.5, 0.48, 0.46, 6, 0], [0.8, 0.49, 0.44, 0.3, 6, 0.02], [1, 0.42, 0.38, 0.02, 5, 0.08]], FLAT, [0.05, 0.3]),
  solid("hulls", "beetle", "Beetle", ROOM, [2.3, 0.95, 1.25], "x", [[0, 0.32, 0.3, 0.14, 2.4, -0.06], [0.3, 0.49, 0.62, 0.22, 2.5, -0.12], [0.6, 0.5, 0.64, 0.24, 2.5, -0.12], [1, 0.26, 0.16, 0.12, 2.3, -0.12]], [0.3, 0.9], [0.34, 1]),
  solid("hulls", "skiff", "Skiff", "Open along the top", [2.7, 0.62, 1.05], "x", [[0, 0.42, 0.42, 0.4, 2.8, 0.06], [0.35, 0.5, 0.42, 0.5, 2.7, 0], [0.7, 0.44, 0.44, 0.44, 2.5, 0.02], [1, 0.08, 0.36, 0.12, 2.1, 0.16]], [0.07, 0.35], [0.2, 0.9], { kind: "hollow", depth: 0.8, width: 1.15, from: 0.05, to: 0.88 }),
  solid("hulls", "keel", "Keel", ROOM, [2.8, 0.95, 0.9], "x", [[0, 0.42, 0.3, 0.42, 2, 0.02], [0.4, 0.5, 0.32, 0.6, 1.7, 0.08], [0.7, 0.42, 0.32, 0.52, 1.6, 0.1], [1, 0.06, 0.24, 0.1, 1.6, 0.2]], [0.08, 0.4], [0.16, 0.9]),
  solid("hulls", "sole", "Sole", "Thin, so it slips through air", [2.8, 0.32, 1.35], "x", [[0, 0.32, 0.4, 0.36, 2.2, 0.04], [0.36, 0.46, 0.5, 0.46, 2.4, 0], [0.66, 0.5, 0.5, 0.46, 2.4, 0], [1, 0.22, 0.24, 0.24, 2.1, 0]], [0.24, 0.9], [0.34, 1]),
  solid("hulls", "liner", "Liner", ROOM, [3, 0.72, 0.78], "x", [[0, 0.44, 0.44, 0.44, 2.6, 0], [0.2, 0.5, 0.5, 0.5, 2.8, 0], [0.84, 0.5, 0.5, 0.5, 2.8, 0], [1, 0.4, 0.4, 0.42, 2.4, -0.02]], [0.08, 0.5], [0.16, 0.95]),
  solid("hulls", "plate", "Arrowhead", "Thin, so it slips through air", [2.5, 0.34, 1.8], "x", [[0, 0.5, 0.4, 0.38, 2.6, 0], [0.18, 0.48, 0.5, 0.46, 2.4, 0], [0.6, 0.26, 0.48, 0.42, 2.2, 0], [1, 0.03, 0.12, 0.1, 2, -0.04]], [0.07, 0.6], [0.05, 0.9]),
  solid("hulls", "needle", "Needle", "Thin, so it slips through air", [3.3, 0.46, 0.46], "x", [[0, 0.3, 0.3, 0.3, 2, 0], [0.25, 0.5, 0.5, 0.5, 2, 0], [0.55, 0.36, 0.38, 0.36, 2, 0], [1, 0.03, 0.03, 0.03, 2, 0]], [0.12, 0.7], [0.03, 0.9]),
  solid("hulls", "spade", "Spade", ROOM, [2.2, 0.62, 1.5], "x", [[0, 0.24, 0.42, 0.36, 3, 0.02], [0.3, 0.26, 0.5, 0.42, 3, 0], [0.62, 0.46, 0.42, 0.4, 2.6, 0], [0.8, 0.5, 0.34, 0.36, 2.5, 0], [1, 0.36, 0.14, 0.2, 2.4, -0.04]], [0.06, 0.4], [0.2, 0.95]),
  solid("hulls", "whale", "Whale", "Deep and roomy, and slow to turn", [2.9, 1.25, 1.2], "x", [[0, 0.12, 0.12, 0.1, 2, 0.22], [0.25, 0.32, 0.36, 0.34, 2.1, 0.1], [0.62, 0.5, 0.5, 0.5, 2.3, 0], [0.86, 0.48, 0.46, 0.48, 2.4, 0], [1, 0.3, 0.28, 0.34, 2.3, -0.02]], [0.1, 0.9], [0.2, 0.9]),
  solid("hulls", "cowl", "Cowl", ROOM, [1.7, 0.7, 0.72], "x", [[0, 0.24, 0.24, 0.24, 2, 0], [0.45, 0.42, 0.42, 0.42, 2.1, 0], [0.82, 0.5, 0.5, 0.5, 2.1, 0], [1, 0.46, 0.46, 0.46, 2.1, 0]], [0.12, 0.8], [0.06, 0.4]),
  solid("hulls", "shuttle", "Shuttle", ROOM, [2.6, 0.85, 0.95], "x", [[0, 0.48, 0.5, 0.34, 3.6, 0], [0.55, 0.5, 0.52, 0.36, 3.6, -0.02], [0.78, 0.46, 0.38, 0.35, 3, -0.02], [1, 0.24, 0.05, 0.24, 2.4, -0.08]], [0.05, 0.25], [0.12, 0.9]),
  solid("hulls", "hammer", "Hammerhead", ROOM, [2.5, 0.6, 1.5], "x", [[0, 0.24, 0.4, 0.4, 2.6, 0], [0.55, 0.22, 0.46, 0.44, 2.6, 0], [0.78, 0.4, 0.46, 0.42, 3, 0], [0.92, 0.5, 0.38, 0.36, 3, 0], [1, 0.46, 0.24, 0.26, 3, 0]], [0.12, 0.7], [0.05, 0.6]),
  solid("hulls", "twinkeel", "Ridgeback", ROOM, [2.6, 0.95, 1], "x", [[0, 0.4, 0.3, 0.3, 1.5, 0.04], [0.3, 0.5, 0.56, 0.36, 1.45, 0], [0.65, 0.48, 0.5, 0.36, 1.5, 0], [1, 0.12, 0.08, 0.12, 1.7, -0.06]], [0.1, 0.6], [0.08, 0.8]),

  // Blocks: plain solids to build anything of.
  solid("blocks", "ball", "Ball", ROOM, [1, 1, 1], "x", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], DOME, DOME),
  solid("blocks", "egg", "Egg", ROOM, [1.4, 1, 1], "x", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [0.36, 1], [0.64, 1]),
  solid("blocks", "pill", "Pill", ROOM, [1.8, 0.7, 0.7], "x", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [0.2, 1], [0.2, 1]),
  solid("blocks", "tear", "Teardrop", ROOM, [1.7, 0.8, 0.8], "x", [[0, 0.05, 0.05, 0.05, 2, 0], [0.35, 0.28, 0.28, 0.28, 2, 0], [0.72, 0.5, 0.5, 0.5, 2, 0], [1, 0.46, 0.46, 0.46, 2, 0]], [0.06, 0.9], [0.32, 1]),
  solid("blocks", "box", "Box", ROOM, [1, 1, 1], "x", [[0, 0.5, 0.5, 0.5, 14, 0], [1, 0.5, 0.5, 0.5, 14, 0]], FLAT, FLAT),
  solid("blocks", "softbox", "Soft box", ROOM, [1.4, 0.8, 1], "x", [[0, 0.5, 0.5, 0.5, 4.5, 0], [1, 0.5, 0.5, 0.5, 4.5, 0]], SOFT, SOFT),
  solid("blocks", "drum", "Drum", ROOM, [1.2, 0.8, 0.8], "x", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], FLAT, FLAT),
  solid("blocks", "cone", "Cone", ROOM, [1.4, 0.9, 0.9], "x", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.03, 0.03, 0.03, 2, 0]], FLAT, [0.03, 0.9]),
  solid("blocks", "wedge", "Wedge", ROOM, [1.4, 0.8, 1], "x", [[0, 0.5, 0.5, 0.5, 10, 0], [1, 0.5, 0.03, 0.5, 8, 0]], FLAT, [0.03, 0.2]),
  solid("blocks", "half", "Half ball", "Flat underneath", [1.4, 0.7, 1.2], "x", [[0, 0.5, 0.92, 0.08, 2, -0.42], [1, 0.5, 0.92, 0.08, 2, -0.42]], DOME, DOME),
  solid("blocks", "gem", "Gem", ROOM, [1.5, 0.9, 0.9], "x", [[0, 0.03, 0.03, 0.03, 1.15, 0], [0.4, 0.5, 0.5, 0.5, 1.15, 0], [1, 0.03, 0.03, 0.03, 1.15, 0]], [0.02, 0.9], [0.02, 0.9]),
  solid("blocks", "tile", "Tile", "Thin, so it slips through air", [1.6, 0.18, 1.2], "x", [[0, 0.5, 0.5, 0.5, 9, 0], [1, 0.5, 0.5, 0.5, 9, 0]], FLAT, FLAT),

  // Discs and domes: round solids that stand upright. A step is [up, half along, half across (both sides), roundness, shift].
  solid("discs", "saucer", "Saucer", ROOM, [2.6, 0.62, 2.6], "y", [[0, 0.14, 0.14, 0.14, 2, 0], [0.26, 0.34, 0.34, 0.34, 2, 0], [0.42, 0.5, 0.5, 0.5, 2, 0], [0.52, 0.5, 0.5, 0.5, 2, 0], [0.6, 0.42, 0.42, 0.42, 2, 0], [0.76, 0.27, 0.27, 0.27, 2, 0], [1, 0.13, 0.13, 0.13, 2, 0]], [0.06, 0.4], [0.08, 0.5]),
  solid("discs", "disc", "Disc", "Thin, so it slips through air", [2, 0.28, 2], "y", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [0.5, 0.14], [0.5, 0.14]),
  solid("discs", "lens", "Lens", "Thin, so it slips through air", [2.2, 0.45, 2.2], "y", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], DOME, DOME),
  solid("discs", "wheel", "Cogwheel", ROOM, [1.9, 0.3, 1.9], "y", [[0, 0.46, 0.46, 0.46, 2, 0], [0.5, 0.5, 0.5, 0.5, 2, 0], [1, 0.46, 0.46, 0.46, 2, 0]], [0.3, 0.12], [0.3, 0.12], { kind: "flutes", count: 10, depth: 0.16 }),
  solid("discs", "dome", "Dome", ROOM, [1.3, 0.7, 1.3], "y", [[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [0.06, 0.1], [0.92, 1]),
  solid("discs", "bell", "Bell", ROOM, [1.1, 0.9, 1.1], "y", [[0, 0.5, 0.5, 0.5, 2, 0], [0.16, 0.42, 0.42, 0.42, 2, 0], [0.5, 0.28, 0.28, 0.28, 2, 0], [1, 0.22, 0.22, 0.22, 2, 0]], [0.05, 0.1], [0.16, 0.8]),
  solid("discs", "column", "Column", ROOM, [0.7, 1.2, 0.7], "y", [[0, 0.5, 0.5, 0.5, 2, 0], [0.12, 0.4, 0.4, 0.4, 2, 0], [0.88, 0.4, 0.4, 0.4, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [0.04, 0.12], [0.04, 0.12]),
  solid("discs", "urn", "Spinning top", ROOM, [1.4, 1.3, 1.4], "y", [[0, 0.03, 0.03, 0.03, 2, 0], [0.55, 0.42, 0.42, 0.42, 2, 0], [0.7, 0.5, 0.5, 0.5, 2, 0], [0.8, 0.44, 0.44, 0.44, 2, 0], [1, 0.1, 0.1, 0.1, 2, 0]], [0.03, 0.9], [0.06, 0.7]),

  fitting("cockpits", "bubble", "Bubble", "Somewhere to fly it from", { size: 0.6, box: [0.55, 0.35, 0.5], mass: 0.3, gives: { seat: 1 }, ahead: true, dials: ["Long", "Tall"] }),
  fitting("cockpits", "canopy", "Canopy", "Somewhere to fly it from", { size: 0.6, box: [0.9, 0.3, 0.38], mass: 0.3, gives: { seat: 1 }, ahead: true, dials: ["Long", "Tall"] }),
  fitting("cockpits", "bridge", "Bridge", "Somewhere to fly it from", { size: 0.6, box: [0.5, 0.45, 0.6], mass: 0.3, gives: { seat: 1 }, ahead: true, dials: ["Wide", "Tall"] }),
  fitting("cockpits", "visor", "Visor", "Somewhere to fly it from", { size: 0.6, box: [0.45, 0.25, 0.7], mass: 0.3, gives: { seat: 1 }, ahead: true, dials: ["Wide", "Tall"] }),
  fitting("cockpits", "facets", "Compound eye", "Somewhere to fly it from", { size: 0.6, box: [0.5, 0.45, 0.5], mass: 0.3, gives: { seat: 1 }, ahead: true, dials: ["Long", "Tall"] }),
  fitting("cockpits", "tower", "Lookout", "Somewhere to fly it from", { size: 0.6, box: [0.4, 0.75, 0.4], mass: 0.3, gives: { seat: 1 }, ahead: true, dials: ["Stalk", "Head"] }),

  fitting("wings", "swept", "Swept wing", "Turns quickly", { size: 1, box: [0.45, 0.07, 0.6], mass: 0.16, gives: { turn: 0.24 }, seat: "wing", sink: -0.08, dials: ["Span", "Sweep"] }),
  fitting("wings", "delta", "Delta wing", "Turns quickly", { size: 1, box: [0.6, 0.07, 0.5], mass: 0.18, gives: { turn: 0.27 }, seat: "wing", sink: -0.08, dials: ["Span", "Sweep"] }),
  fitting("wings", "plank", "Straight wing", "Turns quickly", { size: 1, box: [0.3, 0.07, 0.75], mass: 0.15, gives: { turn: 0.22 }, seat: "wing", sink: -0.08, dials: ["Span", "Sweep"] }),
  fitting("wings", "gull", "Bent wing", "Turns quickly", { size: 1, box: [0.4, 0.2, 0.65], mass: 0.17, gives: { turn: 0.25 }, seat: "wing", sink: -0.08, dials: ["Span", "Sweep"] }),
  fitting("wings", "ray", "Fin rays", "Turns quickly", { size: 0.9, box: [0.5, 0.06, 0.6], mass: 0.14, gives: { turn: 0.21 }, seat: "wing", sink: -0.06, dials: ["Span", "Sweep"] }),
  fitting("wings", "fin", "Tail fin", "Turns quickly", { size: 0.7, box: [0.4, 0.06, 0.45], mass: 0.14, gives: { turn: 0.21 }, seat: "wing", sink: -0.06, dials: ["Span", "Sweep"] }),
  fitting("wings", "sunwing", "Sun wing", "Stores energy; turns a little", { size: 1, box: [0.35, 0.06, 0.8], mass: 0.18, gives: { turn: 0.06, tank: 0.3 }, seat: "wing", sink: -0.04, dials: ["Span", "Sweep"] }),
  fitting("wings", "ringwing", "Ring wing", "Turns quickly", { size: 0.8, box: [0.25, 0.5, 0.55], mass: 0.17, gives: { turn: 0.25 }, seat: "wing", sink: 0, dials: ["Span", "Sweep"] }),

  fitting("engines", "rocket", "Rocket", "Pushes hard, thirsty between stars", { size: 0.7, box: [0.5, 0.3, 0.3], mass: 0.3, gives: { thrust: 1.15, thirst: 1.22 }, seat: "tail", sink: 0.2, dials: ["Long", "Bell"] }),
  fitting("engines", "greatbell", "Great bell", "Pushes hardest, thirstiest between stars", { size: 0.8, box: [0.45, 0.42, 0.42], mass: 0.42, gives: { thrust: 1.7, thirst: 1.32 }, seat: "tail", sink: 0.25, dials: ["Long", "Bell"] }),
  fitting("engines", "ion", "Ion lamp", "Sips energy between stars, pushes gently", { size: 0.7, box: [0.4, 0.28, 0.28], mass: 0.24, gives: { thrust: 0.62, thirst: 0.74 }, seat: "tail", sink: 0.2, dials: ["Long", "Bell"] }),
  fitting("engines", "nacelle", "Nacelle", "Thrifty between stars, heavy", { size: 0.8, box: [1, 0.24, 0.24], mass: 0.4, gives: { thrust: 1.02, thirst: 0.82 }, seat: "tail", sink: 0.2, dials: ["Long", "Bell"] }),
  fitting("engines", "jet", "Jet", "A little of everything", { size: 0.7, box: [0.65, 0.3, 0.3], mass: 0.3, gives: { thrust: 0.95, thirst: 1 }, seat: "tail", sink: 0.2, dials: ["Long", "Bell"] }),
  fitting("engines", "slot", "Slot drive", "A little of everything, flat", { size: 0.8, box: [0.35, 0.2, 0.55], mass: 0.3, gives: { thrust: 0.95, thirst: 1 }, seat: "tail", sink: 0.12, dials: ["Long", "Wide"] }),
  fitting("engines", "hover", "Hover ring", "Turns on the spot, pushes gently", { size: 0.8, box: [0.2, 0.45, 0.45], mass: 0.28, gives: { thrust: 0.66, thirst: 0.95, turn: 0.2 }, seat: "tail", sink: 0.08, dials: ["Long", "Bell"] }),
  fitting("engines", "cluster", "Cluster", "Pushes hard, thirsty between stars", { size: 0.8, box: [0.45, 0.38, 0.38], mass: 0.38, gives: { thrust: 1.45, thirst: 1.22 }, seat: "tail", sink: 0.2, dials: ["Long", "Bell"] }),

  fitting("guns", "repeater", "Repeater", "Fires guns: quick shots, best against raiders", { size: 0.6, box: [0.6, 0.16, 0.16], mass: 0.24, gives: { guns: 0.66 }, ahead: true, sink: 0.05, dials: ["Long", "Thick"] }),
  fitting("guns", "cannon", "Cannon", "Fires guns: quick shots, best against raiders", { size: 0.6, box: [0.7, 0.2, 0.2], mass: 0.32, gives: { guns: 0.88 }, ahead: true, sink: 0.08, dials: ["Long", "Thick"] }),
  fitting("guns", "turret", "Turret", "Fires guns: quick shots, best against raiders", { size: 0.6, box: [0.5, 0.35, 0.35], mass: 0.32, gives: { guns: 0.88 }, ahead: true, dials: ["Long", "Thick"] }),
  fitting("guns", "lance", "Lance", "Fires the laser: burns raiders and walls alike", { size: 0.7, box: [1.1, 0.14, 0.14], mass: 0.36, gives: { laser: 0.95 }, ahead: true, sink: 0.05, dials: ["Long", "Thick"] }),
  fitting("guns", "rack", "Missile rack", "Fires missiles that seek raiders", { size: 0.6, box: [0.45, 0.25, 0.4], mass: 0.32, gives: { missiles: 0.85 }, ahead: true, sink: 0.05, dials: ["Long", "Thick"] }),
  fitting("guns", "bay", "Bomb bay", "Drops bombs, and the Planet Buster: for cities, no use against raiders", { size: 0.7, box: [0.5, 0.22, 0.35], mass: 0.3, gives: { bombs: 0.92 }, ahead: true, dials: ["Long", "Thick"] }),
  fitting("guns", "stinger", "Stinger", "Fires the laser: burns raiders and walls alike", { size: 0.7, box: [0.6, 0.3, 0.2], mass: 0.32, gives: { laser: 0.84 }, ahead: true, dials: ["Long", "Thick"] }),

  fitting("works", "eye", "Beam eye", "Lifting beam: takes animals and seeds aboard", { size: 0.6, box: [0.3, 0.3, 0.3], mass: 0.28, gives: { lift: 0.62 }, dials: ["Stalk", "Lens"] }),
  fitting("works", "dish", "Beam dish", "Climate beam: heat, air and water", { size: 0.7, box: [0.45, 0.4, 0.45], mass: 0.32, gives: { climate: 0.7 }, dials: ["Stalk", "Lens"] }),
  fitting("works", "coil", "Beam coil", "Ground beam: shapes land, wakes volcanoes, calls asteroids", { size: 0.6, box: [0.3, 0.5, 0.3], mass: 0.3, gives: { land: 0.66 }, dials: ["Stalk", "Lens"] }),
  fitting("works", "tank", "Fuel ball", "Stores energy", { size: 0.7, box: [0.4, 0.4, 0.4], mass: 0.26, gives: { tank: 0.55 }, sink: 0.2, ahead: true, dials: ["Long", "Bands"] }),
  fitting("works", "drums", "Fuel drums", "Stores energy", { size: 0.7, box: [0.6, 0.25, 0.4], mass: 0.32, gives: { tank: 0.68 }, sink: 0.12, ahead: true, dials: ["Long", "Bands"] }),
  fitting("works", "crate", "Cargo pod", "Holds living things", { size: 0.7, box: [0.6, 0.35, 0.4], mass: 0.28, gives: { hold: 0.55 }, sink: 0.12, ahead: true, dials: ["Long", "Tall"] }),
  fitting("works", "garden", "Glass garden", "Holds living things", { size: 0.7, box: [0.45, 0.4, 0.45], mass: 0.28, gives: { hold: 0.55 }, ahead: true, dials: ["Long", "Tall"] }),
  fitting("works", "plating", "Armour plate", "Takes a beating", { size: 0.8, box: [0.5, 0.12, 0.45], mass: 0.3, gives: { armour: 0.4 }, ahead: true, dials: ["Long", "Wide"] }),
  fitting("works", "scales", "Armour scales", "Takes a beating", { size: 0.8, box: [0.6, 0.15, 0.4], mass: 0.32, gives: { armour: 0.43 }, ahead: true, dials: ["Long", "Wide"] }),
  fitting("works", "ram", "Ram", "Takes a beating", { size: 0.7, box: [0.5, 0.3, 0.45], mass: 0.32, gives: { armour: 0.43 }, ahead: true, dials: ["Long", "Wide"] }),

  // Details do nothing and weigh next to nothing.
  fitting("details", "lamp", "Lamp", "Only for looks", { size: 0.35, box: [0.25, 0.3, 0.25], mass: 0.02, dials: ["Stalk", "Lens"] }),
  fitting("details", "beacon", "Running light", "Only for looks", { size: 0.35, box: [0.3, 0.15, 0.18], mass: 0.02, ahead: true, dials: ["Long", "Tall"] }),
  fitting("details", "searchlight", "Headlight", "Only for looks", { size: 0.4, box: [0.3, 0.22, 0.22], mass: 0.02, ahead: true, dials: ["Long", "Lens"] }),
  fitting("details", "aerial", "Aerial", "Only for looks", { size: 0.7, box: [0.08, 0.5, 0.08], mass: 0.01, dials: ["Tall", "Lean"] }),
  fitting("details", "radar", "Radar", "Only for looks", { size: 0.5, box: [0.35, 0.45, 0.35], mass: 0.03, ahead: true, dials: ["Stalk", "Dish"] }),
  fitting("details", "porthole", "Porthole", "Only for looks", { size: 0.35, box: [0.3, 0.08, 0.3], mass: 0.02, dials: ["Rim", "Tall"] }),
  fitting("details", "windows", "Row of windows", "Only for looks", { size: 0.7, box: [0.6, 0.06, 0.12], mass: 0.02, ahead: true, dials: ["Long", "Tall"] }),
  fitting("details", "vent", "Vent", "Only for looks", { size: 0.45, box: [0.4, 0.1, 0.3], mass: 0.02, ahead: true, dials: ["Long", "Wide"] }),
  fitting("details", "intake", "Intake", "Only for looks", { size: 0.5, box: [0.4, 0.25, 0.3], mass: 0.03, ahead: true, dials: ["Long", "Tall"] }),
  fitting("details", "pipe", "Pipe", "Only for looks", { size: 0.7, box: [0.6, 0.15, 0.1], mass: 0.02, ahead: true, dials: ["Long", "Tall"] }),
  fitting("details", "collar", "Collar", "Only for looks", { size: 0.6, box: [0.5, 0.1, 0.5], mass: 0.03, dials: ["Rim", "Tall"] }),
  fitting("details", "leg", "Claw leg", "Only for looks", { size: 0.8, box: [0.3, 0.6, 0.2], mass: 0.05, dials: ["Reach", "Curl"] }),
  fitting("details", "skid", "Landing skid", "Only for looks", { size: 0.8, box: [0.6, 0.3, 0.12], mass: 0.04, ahead: true, dials: ["Long", "Tall"] }),
  fitting("details", "horn", "Horn", "Only for looks", { size: 0.6, box: [0.2, 0.45, 0.2], mass: 0.03, dials: ["Tall", "Curl"] }),
  fitting("details", "crest", "Crest", "Only for looks", { size: 0.6, box: [0.5, 0.35, 0.06], mass: 0.03, ahead: true, dials: ["Long", "Tall"] }),
  fitting("details", "hatch", "Hatch", "Only for looks", { size: 0.45, box: [0.35, 0.06, 0.35], mass: 0.02, ahead: true, dials: ["Long", "Wide"] }),
]);

const byKind = new Map(SHIP_PARTS.map((p) => [p.kind, p]));

/** @param {string} kind @returns {ShipPart} */
export function shipPart(kind) {
  const p = byKind.get(kind);
  if (!p) throw new Error(`no ship part ${kind}`);
  return p;
}
/** The names of the fittings that give a power, for telling the player. @param {Power} power */
export const partsFor = (power) => SHIP_PARTS.filter((p) => p.gives[power]).map((p) => p.name);
/** @param {string} kind */
export const isShipPart = (kind) => byKind.has(kind);
if (byKind.size !== SHIP_PARTS.length) throw new Error("two ship parts of one name");
