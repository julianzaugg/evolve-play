// @ts-check
// Every piece a building can be made of (docs/design/building-editor.md). Blocks and roofs are solids that take the
// shape they are pulled into; doors, windows, signs of the trade and details are fittings, drawn by code in
// src/render/building/building-part-meshes.js. None of them does anything: a building's kind says what it is for, and
// its pieces are how it looks. One unit is how tall the people who live there stand. Pure.

/** @typedef {import("../build/pieces.js").PieceKind} PieceKind */
/** @typedef {import("../build/loft.js").Loft} Loft */
/** @typedef {import("../build/loft.js").Step} Step */

/**
 * @typedef {object} BuildingPartExtra
 * @property {string} tab
 * @property {string} name
 * @property {string} note
 * @property {"block" | "roof" | "wall" | "stand"} way how it goes on: a block stands, a roof takes the size of what it covers, a wall fitting is set upright into a wall, the rest stand on the skin
 * @property {boolean} [foot] a wall fitting that reaches down to the floor: a door
 * @property {readonly { name: string }[]} dials
 * @property {"land" | "sea"} [where] where there is any: for what makes no sense, or cannot be, on land or under the sea
 * @property {string} [needs] the discovery it comes with (ages.js); without one, anybody can make it
 */
/** @typedef {PieceKind & BuildingPartExtra} BuildingPart */

/** What each of the first pieces comes with; the rest anybody can make. @type {Readonly<Record<string, readonly string[]>>} */
const NEEDS = {
  masonry: ["room", "softroom", "batter", "ribbed", "gourd", "plinth", "screen", "gable", "hip", "pagoda", "cap", "leanto", "deck", "door", "archdoor", "rounddoor", "window", "eyewindow", "slit", "chimney", "steps", "pillar", "beams", "buttress"],
  metal: ["banner", "flags", "jetty", "tower", "turret", "pyramid", "barrel", "doubledoor", "shutters", "windowrow", "bell", "awning", "balcony", "lantern", "shield", "finial"],
  arches: ["bulb", "archwindow", "bay", "dormer"],
};

/** The palette's tabs, in order. */
export const BUILDING_TABS = Object.freeze([
  { key: "walls", label: "Walls" },
  { key: "roofs", label: "Roofs" },
  { key: "openings", label: "Doors and windows" },
  { key: "signs", label: "Signs of the trade" },
  { key: "trims", label: "Details" },
]);

/** Pieces that come with a discovery. @param {string} needs @param {BuildingPart[]} parts */
function with_(needs, parts) {
  for (const p of parts) p.needs = needs;
  return parts;
}

/** @type {[number, number]} */
const FLAT = [0.03, 0.1];
/** @type {[number, number]} */
const SOFT = [0.14, 0.4];
/** An outline the same all round: half as wide, at a step of the run. @param {number} t @param {number} r @param {number} [square] @returns {Step} */
const even = (t, r, square = 2) => [t, r, r, r, square, 0];

/**
 * @param {"walls" | "roofs"} tab @param {string} kind @param {string} name @param {string} note @param {[number, number, number]} usual
 * @param {"x" | "y"} axis @param {Step[]} steps @param {[number, number]} tail @param {[number, number]} nose @param {import("../build/loft.js").Carve} [carve]
 * @returns {BuildingPart}
 */
const solid = (tab, kind, name, note, usual, axis, steps, tail, nose, carve) => ({ tab, kind, name, note, usual, loft: { axis, steps, tail, nose, ...(carve ? { carve } : {}) }, seat: "solid", way: tab === "roofs" ? "roof" : "block", dials: [] });

/**
 * @param {string} tab @param {string} kind @param {string} name @param {string} note
 * @param {{ size?: number, box: [number, number, number], way?: "wall" | "stand", foot?: boolean, ahead?: boolean, sink?: number, dials?: [string, string] }} o
 * @returns {BuildingPart}
 */
const fitting = (tab, kind, name, note, { size = 1, box, way = "stand", foot = false, ahead = false, sink = 0, dials = ["Wide", "Tall"] }) => ({ tab, kind, name, note, usual: [size, size, size], box, seat: "on", way, foot, ahead, sink, dials: dials.map((d) => ({ name: d })) });

/** @type {BuildingPart[]} */
const FIRST = [
  // Walls stand upright, their run from foot to top. A step is [up, half along, half across (both sides), squareness, shift].
  solid("walls", "room", "Square room", "Four straight walls", [2.2, 1.4, 2.2], "y", [even(0, 0.5, 16), even(1, 0.5, 16)], FLAT, FLAT),
  solid("walls", "softroom", "Moulded room", "Rounded at the corners, as if by hand", [2.2, 1.3, 2.2], "y", [even(0, 0.5, 4.6), even(0.6, 0.485, 4.4), even(1, 0.45, 4)], FLAT, SOFT),
  solid("walls", "round", "Round room", "One wall, all the way about", [2.2, 1.3, 2.2], "y", [even(0, 0.5), even(1, 0.5)], FLAT, FLAT),
  solid("walls", "hive", "Beehive", "Walls that close into a roof", [2.2, 2.3, 2.2], "y", [even(0, 0.48), even(0.3, 0.5), even(0.7, 0.34), even(1, 0.1)], FLAT, [0.2, 0.95]),
  solid("walls", "dome", "Dome", "Walls and roof in one", [2.4, 1.3, 2.4], "y", [even(0, 0.5), even(1, 0.5)], FLAT, [0.92, 1]),
  solid("walls", "mound", "Mound", "Heaped up, to dig into", [3, 1.1, 2.8], "y", [even(0, 0.5, 2.3), even(0.35, 0.44, 2.3), even(1, 0.26, 2.2)], [0.03, 0.06], [0.45, 0.9]),
  solid("walls", "batter", "Sloping room", "Walls that lean in", [2.4, 1.6, 2.4], "y", [even(0, 0.5, 14), even(1, 0.36, 14)], FLAT, FLAT),
  solid("walls", "jetty", "Overhanging room", "Wider at the top than the foot", [2.4, 1.2, 2.4], "y", [even(0, 0.41, 14), even(0.24, 0.42, 14), even(0.36, 0.5, 14), even(1, 0.5, 14)], FLAT, FLAT),
  solid("walls", "ribbed", "Ribbed room", "Fluted like a gourd", [2.2, 1.4, 2.2], "y", [even(0, 0.46), even(0.45, 0.5), even(1, 0.4)], SOFT, SOFT, { kind: "flutes", count: 12, depth: 0.1 }),
  solid("walls", "gourd", "Gourd", "Two bulbs, one on the other", [1.9, 2.8, 1.9], "y", [even(0, 0.34), even(0.28, 0.5), even(0.58, 0.24), even(0.76, 0.32), even(1, 0.1)], [0.08, 0.5], [0.12, 0.95]),
  solid("walls", "tower", "Square tower", "Tall and narrow", [1.1, 3, 1.1], "y", [even(0, 0.5, 14), even(0.1, 0.45, 14), even(1, 0.42, 14)], FLAT, FLAT),
  solid("walls", "turret", "Round tower", "Tall and narrow", [1.1, 3, 1.1], "y", [even(0, 0.5), even(0.12, 0.44), even(0.86, 0.4), even(0.93, 0.5), even(1, 0.5)], FLAT, FLAT),
  solid("walls", "plinth", "Platform", "To stand things on", [3, 0.3, 3], "y", [even(0, 0.5, 14), even(1, 0.48, 14)], [0.1, 0.05], [0.2, 0.05]),
  solid("walls", "drum", "Round platform", "To stand things on", [3, 0.3, 3], "y", [even(0, 0.5), even(1, 0.48)], [0.1, 0.05], [0.2, 0.05]),
  solid("walls", "screen", "Wall", "One wall by itself", [2.2, 0.9, 0.18], "y", [even(0, 0.5, 12), even(1, 0.5, 12)], FLAT, [0.12, 0.2]),
  solid("walls", "pebble", "Pebble", "Smooth all over", [1.8, 1.3, 1.8], "y", [even(0, 0.5, 2.3), even(1, 0.5, 2.3)], [0.42, 0.75], [0.5, 1]),

  // Roofs. Those with a ridge run along x, their section in y (up) and z; the rest from eaves to top.
  solid("roofs", "gable", "Pitched roof", "Two slopes and a ridge", [2.7, 1.2, 2.7], "x", [[0, 0.5, 0.94, 0.05, 1.06, -0.44], [1, 0.5, 0.94, 0.05, 1.06, -0.44]], [0.012, 0.03], [0.012, 0.03]),
  solid("roofs", "hip", "Hipped roof", "Four slopes and a short ridge", [2.7, 1.1, 2.7], "y", [even(0, 0.5, 14), [1, 0.24, 0.025, 0.025, 8, 0]], [0.03, 0.05], [0.02, 0.4]),
  solid("roofs", "pyramid", "Pointed roof", "Four slopes to a point", [2.7, 1.5, 2.7], "y", [even(0, 0.5, 14), even(1, 0.025, 6)], [0.02, 0.05], [0.02, 0.6]),
  solid("roofs", "cone", "Cone", "Round, to a point", [2.8, 1.5, 2.8], "y", [even(0, 0.5), even(1, 0.03)], [0.02, 0.05], [0.03, 0.8]),
  solid("roofs", "hat", "Tall hat", "Swept up to a point", [2.8, 2.3, 2.8], "y", [even(0, 0.5), even(0.16, 0.37), even(0.45, 0.18), even(1, 0.02)], [0.02, 0.1], [0.03, 0.8]),
  solid("roofs", "tent", "Tent", "Hung from its poles", [2.8, 2.4, 2.8], "y", [even(0, 0.5, 2.6), even(0.4, 0.26, 2.3), even(1, 0.06)], [0.01, 0.03], [0.02, 0.4]),
  solid("roofs", "pagoda", "Swept roof", "Eaves that turn up", [3, 1.3, 3], "y", [even(0, 0.47, 9), even(0.1, 0.5, 9), even(0.28, 0.34, 10), even(1, 0.06, 6)], [0.03, 0.1], [0.05, 0.5]),
  solid("roofs", "cap", "Cap", "Round as a mushroom", [2.9, 1.1, 2.9], "y", [even(0, 0.46), even(0.12, 0.5), even(1, 0.5)], [0.1, 0.35], [0.86, 1]),
  solid("roofs", "bulb", "Onion", "A bulb drawn to a point", [1.6, 1.8, 1.6], "y", [even(0, 0.34), even(0.24, 0.5), even(0.5, 0.36), even(0.72, 0.12), even(1, 0.015)], [0.04, 0.2], [0.03, 0.6]),
  solid("roofs", "barrel", "Barrel roof", "Half a drum on its side", [2.6, 1, 2.6], "x", [[0, 0.5, 0.94, 0.05, 2, -0.44], [1, 0.5, 0.94, 0.05, 2, -0.44]], [0.015, 0.03], [0.015, 0.03]),
  solid("roofs", "leanto", "Lean-to", "One slope, down to the front", [2.4, 0.8, 2.4], "x", [[0, 0.5, 0.96, 0.03, 16, -0.46], [1, 0.5, 0.18, 0.03, 16, -0.46]], [0.012, 0.03], [0.012, 0.03]),
  solid("roofs", "deck", "Flat roof", "Somewhere to sit in the evening", [2.5, 0.22, 2.5], "y", [even(0, 0.48, 14), even(0.4, 0.5, 14), even(1, 0.5, 14)], [0.1, 0.04], [0.2, 0.05]),
  solid("roofs", "leaf", "Leaf roof", "Pointed before and behind", [3.2, 0.9, 2.6], "x", [[0, 0.04, 0.3, 0.04, 1.3, -0.3], [0.5, 0.5, 0.9, 0.05, 1.35, -0.4], [1, 0.04, 0.3, 0.04, 1.3, -0.3]], [0.05, 0.7], [0.05, 0.7]),

  // Set upright into a wall, x out of it, y up and z along it. Doors stand on the floor.
  fitting("openings", "door", "Plank door", "A way in", { box: [0.2, 0.6, 0.4], way: "wall", foot: true }),
  fitting("openings", "archdoor", "Arched door", "A way in", { box: [0.2, 0.65, 0.45], way: "wall", foot: true }),
  fitting("openings", "rounddoor", "Round door", "A way in", { box: [0.2, 0.6, 0.6], way: "wall", foot: true }),
  fitting("openings", "flap", "Door flap", "A way in", { box: [0.2, 0.6, 0.45], way: "wall", foot: true }),
  fitting("openings", "doubledoor", "Great door", "A way in for many", { size: 1.3, box: [0.25, 0.65, 0.65], way: "wall", foot: true }),
  fitting("openings", "burrow", "Burrow", "A low way in, with no step", { box: [0.4, 0.35, 0.5], way: "wall", foot: true }),
  fitting("openings", "window", "Window", "Light", { size: 0.8, box: [0.1, 0.3, 0.3], way: "wall" }),
  fitting("openings", "shutters", "Shuttered window", "Light", { size: 0.8, box: [0.12, 0.3, 0.5], way: "wall" }),
  fitting("openings", "archwindow", "Arched window", "Light", { size: 0.8, box: [0.1, 0.4, 0.25], way: "wall" }),
  fitting("openings", "eyewindow", "Round window", "Light", { size: 0.8, box: [0.1, 0.3, 0.3], way: "wall" }),
  fitting("openings", "slit", "Slit", "A little light", { size: 0.8, box: [0.1, 0.35, 0.1], way: "wall" }),
  fitting("openings", "windowrow", "Row of windows", "Light", { size: 0.9, box: [0.1, 0.3, 0.8], way: "wall", dials: ["Wide", "Tall"] }),
  fitting("openings", "bay", "Bay window", "Light, and a seat in it", { size: 0.9, box: [0.4, 0.5, 0.5], way: "wall" }),
  fitting("openings", "dormer", "Dormer", "A window in the roof", { size: 0.8, box: [0.5, 0.45, 0.4], way: "wall" }),

  // What tells one trade from another at a glance.
  fitting("signs", "firebowl", "Cooking fire", "A home", { size: 0.8, box: [0.45, 0.35, 0.45] }),
  fitting("signs", "chimney", "Chimney", "A home with a hearth", { size: 0.9, box: [0.22, 0.6, 0.22] }),
  fitting("signs", "smokehole", "Smoke hole", "A home with a hearth", { size: 0.9, box: [0.35, 0.3, 0.35] }),
  fitting("signs", "rack", "Drying rack", "A home that fishes and hunts", { size: 0.9, box: [0.25, 0.55, 0.6] }),
  fitting("signs", "banner", "Banner", "A hall", { box: [0.1, 1.2, 0.35], ahead: true }),
  fitting("signs", "totem", "Carved post", "A hall", { box: [0.25, 1, 0.3], ahead: true }),
  fitting("signs", "bell", "Bell", "A hall that calls people in", { box: [0.35, 0.7, 0.45], ahead: true }),
  fitting("signs", "gong", "Drum", "A hall that calls people in", { box: [0.3, 0.6, 0.5], ahead: true }),

  fitting("trims", "steps", "Steps", "Up to a door", { size: 0.9, box: [0.5, 0.2, 0.5], ahead: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "ramp", "Ramp", "Up to a door, for those who cannot climb", { size: 0.9, box: [0.7, 0.2, 0.45], ahead: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "ladder", "Ladder", "Up to a roof", { box: [0.2, 0.8, 0.2], ahead: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "pillar", "Pillar", "Holds something up", { box: [0.14, 0.6, 0.14], dials: ["Wide", "Tall"] }),
  fitting("trims", "stilt", "Stilt", "Holds a floor off the ground", { box: [0.1, 0.4, 0.1], dials: ["Wide", "Tall"] }),
  fitting("trims", "fence", "Fence", "Keeps things in", { box: [0.06, 0.3, 0.7], ahead: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "awning", "Awning", "Shade by the wall", { box: [0.5, 0.5, 0.6], way: "wall", dials: ["Wide", "Long"] }),
  fitting("trims", "balcony", "Balcony", "Somewhere to look out from", { size: 0.9, box: [0.4, 0.3, 0.6], way: "wall", dials: ["Wide", "Long"] }),
  fitting("trims", "lantern", "Lantern", "A light by the wall", { size: 0.7, box: [0.3, 0.3, 0.15], way: "wall", dials: ["Wide", "Long"] }),
  fitting("trims", "beams", "Beam ends", "What holds the roof, showing", { size: 0.9, box: [0.15, 0.08, 0.9], way: "wall", dials: ["Wide", "Long"] }),
  fitting("trims", "band", "Painted band", "A line of pattern", { size: 0.9, box: [0.05, 0.12, 0.8], way: "wall", dials: ["Wide", "Tall"] }),
  fitting("trims", "shield", "Shield", "Hung up to be seen", { size: 0.7, box: [0.12, 0.35, 0.3], way: "wall", dials: ["Wide", "Tall"] }),
  fitting("trims", "buttress", "Buttress", "Leans on the wall", { box: [0.35, 0.7, 0.16], way: "wall", foot: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "poles", "Crossed poles", "Where the roof is tied", { size: 0.9, box: [0.3, 0.45, 0.3], dials: ["Wide", "Tall"] }),
  fitting("trims", "finial", "Finial", "The very top", { size: 0.7, box: [0.15, 0.45, 0.15], dials: ["Wide", "Tall"] }),
  fitting("trims", "horns", "Horns", "To be seen from far off", { size: 0.8, box: [0.15, 0.4, 0.5], ahead: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "pots", "Pots", "By the door", { size: 0.7, box: [0.35, 0.3, 0.4], dials: ["Wide", "Tall"] }),
  fitting("trims", "woodpile", "Woodpile", "For the winter", { size: 0.8, box: [0.25, 0.25, 0.5], ahead: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "bush", "Planting", "Something green", { size: 0.7, box: [0.35, 0.4, 0.35], dials: ["Wide", "Tall"] }),
  fitting("trims", "flags", "Pennants", "Strung up to flutter", { box: [0.1, 0.5, 0.8], ahead: true, dials: ["Wide", "Tall"] }),
];
for (const [needs, kinds] of Object.entries(NEEDS)) for (const p of FIRST) if (kinds.includes(p.kind)) p.needs = needs;

/** What came later: each with the discovery that brought it. @type {BuildingPart[]} */
const LATER = [
  ...with_("masonry", [
    fitting("signs", "altar", "Fire altar", "A holy place", { box: [0.3, 0.6, 0.3] }),
    fitting("trims", "well", "Well", "Water close by", { box: [0.45, 0.7, 0.45], dials: ["Wide", "Tall"] }),
    fitting("trims", "battlements", "Battlements", "To stand behind", { box: [0.15, 0.3, 0.8], ahead: true, dials: ["Long", "Tall"] }),
  ]),
  ...with_("metal", [
    solid("walls", "stepped", "Stepped tower", "Each stage smaller than the last", [2.4, 3.2, 2.4], "y", [even(0, 0.5, 14), even(0.38, 0.49, 14), even(0.41, 0.37, 14), even(0.7, 0.36, 14), even(0.73, 0.24, 14), even(1, 0.23, 14)], FLAT, FLAT),
    fitting("signs", "anvil", "Anvil", "A smithy", { size: 0.9, box: [0.35, 0.35, 0.3], ahead: true }),
    fitting("signs", "sunsign", "Sun disc", "A holy place", { size: 0.9, box: [0.1, 0.55, 0.4], ahead: true }),
  ]),
  ...with_("wheel", [
    fitting("signs", "millstone", "Millstones", "A mill", { size: 0.9, box: [0.45, 0.4, 0.45] }),
    fitting("signs", "hoist", "Hoist", "A store with an upper floor", { box: [0.5, 0.6, 0.15], way: "wall", dials: ["Long", "Drop"] }),
    fitting("signs", "barrels", "Barrels and crates", "A store", { size: 0.9, box: [0.4, 0.4, 0.5], dials: ["Many", "Tall"] }),
    fitting("signs", "waterwheel", "Water wheel", "A mill by a river", { size: 1.2, box: [0.25, 0.95, 0.95], way: "wall", dials: ["Large", "Broad"] }),
    fitting("signs", "cog", "Cogwheel", "Makers of things", { size: 0.9, box: [0.12, 0.4, 0.4], way: "wall", dials: ["Large", "Teeth"] }),
    fitting("trims", "cart", "Cart", "Something to haul with", { size: 0.9, box: [0.7, 0.4, 0.4], ahead: true, dials: ["Long", "Tall"] }),
  ]),
  ...with_("writing", [
    fitting("signs", "lectern", "Reading stand", "A place of learning", { box: [0.3, 0.55, 0.4], ahead: true }),
    fitting("signs", "booksign", "Sign of the book", "A place of learning", { size: 0.9, box: [0.5, 0.35, 0.12], way: "wall", dials: ["Wide", "Long"] }),
    fitting("signs", "flagpole", "Flagpole", "A hall", { box: [0.12, 1.3, 0.5], ahead: true }),
  ]),
  ...with_("arches", [
    solid("roofs", "spire", "Spire", "Drawn up as far as it will go", [1.6, 3.2, 1.6], "y", [even(0, 0.5, 10), even(0.12, 0.36, 10), even(1, 0.012, 5)], [0.02, 0.05], [0.02, 0.6]),
    solid("roofs", "greatdome", "Great dome", "Round, and high enough to echo", [2.8, 1.7, 2.8], "y", [even(0, 0.47), even(0.1, 0.47), even(0.13, 0.5), even(0.5, 0.45), even(1, 0.34)], [0.02, 0.05], [0.42, 0.96], { kind: "flutes", count: 16, depth: 0.035 }),
    solid("roofs", "mansard", "Mansard roof", "Steep, then nearly flat: a storey more", [2.7, 1.2, 2.7], "y", [even(0, 0.5, 14), even(0.08, 0.48, 14), even(0.72, 0.38, 14), even(0.78, 0.36, 14), even(1, 0.2, 12)], [0.02, 0.04], [0.04, 0.3]),
    fitting("openings", "fandoor", "Panelled door", "A way in, with a light over it", { box: [0.25, 0.75, 0.45], way: "wall", foot: true }),
    fitting("openings", "rose", "Rose window", "Coloured light", { size: 1, box: [0.12, 0.5, 0.5], way: "wall", dials: ["Large", "Petals"] }),
    fitting("signs", "obelisk", "Obelisk", "A hall with something to remember", { box: [0.35, 1.1, 0.35] }),
    fitting("trims", "column", "Column", "Holds up a porch", { box: [0.2, 0.9, 0.2], dials: ["Wide", "Tall"] }),
    fitting("trims", "arcade", "Arcade", "A row of arches", { box: [0.25, 0.75, 0.95], ahead: true, dials: ["Arches", "Tall"] }),
  ]),
  ...with_("markets", [
    fitting("openings", "shopfront", "Shop window", "What is for sale", { box: [0.25, 0.65, 0.8], way: "wall", foot: true }),
    fitting("signs", "stall", "Stall", "A market", { box: [0.45, 0.65, 0.6], ahead: true }),
    fitting("signs", "scalesign", "Sign of the scales", "A market", { size: 0.9, box: [0.5, 0.4, 0.3], way: "wall", dials: ["Wide", "Long"] }),
  ]),
  ...with_("sails", [fitting("signs", "millsails", "Mill sails", "A mill in the wind", { size: 1.4, box: [0.3, 1.4, 1.4], way: "wall", dials: ["Large", "Broad"] })]),
  ...with_("schools", [
    fitting("signs", "clock", "Clock", "For those who must be on time", { size: 0.8, box: [0.12, 0.45, 0.45], way: "wall", dials: ["Large", "Hands"] }),
    fitting("signs", "globe", "Globe", "A place of learning", { size: 0.9, box: [0.35, 0.6, 0.35] }),
  ]),
  ...with_("water", [fitting("trims", "fountain", "Fountain", "Water for show", { box: [0.7, 0.5, 0.7], dials: ["Wide", "Tall"] })]),
  ...with_("steam", [
    solid("walls", "cooling", "Cooling tower", "Drawn in at the waist", [2.4, 3.2, 2.4], "y", [even(0, 0.5), even(0.35, 0.38), even(0.7, 0.31), even(1, 0.36)], FLAT, FLAT),
    fitting("signs", "smokestack", "Smokestack", "Works with an engine", { box: [0.3, 1.6, 0.3], dials: ["Wide", "Tall"] }),
    fitting("trims", "gaslamp", "Street lamp", "Light to walk home by", { box: [0.15, 0.95, 0.15], dials: ["Wide", "Tall"] }),
    fitting("trims", "pipe", "Pipes", "From one place to another", { box: [0.2, 0.6, 0.3], way: "wall", dials: ["Many", "Tall"] }),
  ]),
  ...with_("steel", [
    fitting("openings", "sash", "Tall windows", "Light, a pane at a time", { size: 0.9, box: [0.12, 0.45, 0.6], way: "wall", dials: ["Many", "Tall"] }),
    fitting("openings", "millwindow", "Works window", "Light to work by", { box: [0.12, 0.6, 0.5], way: "wall" }),
    fitting("openings", "rollerdoor", "Roller door", "Wide enough for a load", { size: 1.1, box: [0.2, 0.65, 0.7], way: "wall", foot: true }),
    fitting("openings", "skylight", "Skylight", "Light from above", { size: 0.9, box: [0.4, 0.2, 0.4], ahead: true }),
    fitting("signs", "tank", "Water tank", "Works that drink", { box: [0.4, 0.9, 0.4], dials: ["Wide", "Tall"] }),
    fitting("trims", "ironrail", "Railings", "Keeps people out, politely", { box: [0.06, 0.4, 0.8], ahead: true, dials: ["Wide", "Tall"] }),
  ]),
  ...with_("electricity", [
    fitting("signs", "searchlight", "Searchlight", "Someone is watching", { size: 0.9, box: [0.35, 0.5, 0.35], ahead: true, dials: ["Large", "Tall"] }),
    fitting("signs", "neon", "Lit sign", "Something for sale", { box: [0.12, 0.35, 0.8], way: "wall" }),
    fitting("signs", "pylon", "Pylon", "Where the current leaves", { box: [0.4, 1.3, 0.5], ahead: true, dials: ["Wide", "Tall"] }),
    fitting("signs", "aerial", "Aerial", "A home that listens", { size: 0.8, box: [0.3, 0.6, 0.4], ahead: true }),
    fitting("trims", "aircon", "Cooling box", "Hums", { size: 0.8, box: [0.35, 0.3, 0.4], ahead: true, dials: ["Wide", "Tall"] }),
    fitting("trims", "lightstrip", "Strip of light", "To be seen from far off at night", { box: [0.08, 0.08, 0.9], way: "wall", dials: ["Long", "Tall"] }),
  ]),
  ...with_("telegraph", [fitting("trims", "wirepole", "Wire pole", "Talks to the next town", { box: [0.15, 1.1, 0.45], ahead: true, dials: ["Wide", "Tall"] })]),
  ...with_("engines", [
    solid("walls", "slab", "Tower block", "Crisp, and as tall as you like", [2.2, 5, 2.2], "y", [even(0, 0.5, 26), even(1, 0.5, 26)], [0.004, 0.02], [0.004, 0.02]),
    solid("walls", "wedge", "Sloped block", "One side leans back", [2.4, 3.4, 2.4], "y", [[0, 0.5, 0.5, 0.5, 20, 0], [1, 0.26, 0.5, 0.5, 20, -0.24]], [0.006, 0.02], [0.006, 0.02]),
    solid("walls", "pod", "Capsule", "Round at both ends", [3, 1.6, 1.6], "x", [[0, 0.5, 0.5, 0.5, 2.4, 0], [1, 0.5, 0.5, 0.5, 2.4, 0]], [0.28, 1], [0.28, 1]),
    solid("roofs", "saucer", "Saucer", "A disc with a thin edge", [3.2, 0.9, 3.2], "y", [even(0, 0.2), even(0.42, 0.49), even(0.5, 0.5), even(0.58, 0.49), even(1, 0.16)], [0.05, 0.3], [0.1, 0.5]),
    solid("roofs", "plate", "Floating roof", "Thin, and reaching out", [3, 0.14, 2.8], "x", [[0, 0.5, 0.5, 0.5, 12, 0], [1, 0.5, 0.5, 0.5, 12, 0]], [0.01, 0.3], [0.01, 0.3]),
    fitting("openings", "glassdoor", "Glass doors", "They open by themselves", { size: 1.1, box: [0.2, 0.65, 0.6], way: "wall", foot: true }),
    fitting("openings", "ribbon", "Ribbon window", "Light, from end to end", { box: [0.1, 0.3, 1.1], way: "wall", dials: ["Long", "Tall"] }),
    fitting("signs", "containers", "Containers", "A store that moves", { box: [0.5, 0.5, 0.6], ahead: true, dials: ["Many", "Long"] }),
    fitting("trims", "canopy", "Canopy", "Dry while you wait", { box: [0.5, 0.15, 0.7], way: "wall", dials: ["Wide", "Long"] }),
    fitting("trims", "fins", "Sun fins", "Shade that costs nothing", { box: [0.15, 0.7, 0.7], way: "wall", dials: ["Many", "Tall"] }),
  ]),
  ...with_("computing", [fitting("signs", "dish", "Dish", "Listens to the sky", { box: [0.5, 0.65, 0.5], ahead: true, dials: ["Large", "Tilt"] })]),
  ...with_("clean", [
    fitting("signs", "turbine", "Wind turbine", "Power that burns nothing", { size: 1.2, box: [0.3, 1.8, 1], ahead: true, dials: ["Large", "Tall"] }),
    fitting("signs", "solar", "Solar panels", "Power that burns nothing", { box: [0.45, 0.3, 0.7], ahead: true, dials: ["Many", "Tilt"] }),
    fitting("trims", "roofgarden", "Roof garden", "Green, up where the view is", { box: [0.6, 0.35, 0.6], dials: ["Wide", "Tall"] }),
  ]),
];

/** What burns, blows, keeps off the rain or has to be climbed: none of it is any use under the sea. */
const DRY = Object.freeze(["flap", "door", "archdoor", "rounddoor", "doubledoor", "fandoor", "window", "shutters", "hidewindow", "sash", "dormer", "firebowl", "chimney", "smokehole", "smokestack", "rack", "washing", "altar", "beacon", "waterwheel", "millsails", "turbine", "solar", "aerial", "dish", "steps", "ramp", "ladder", "awning", "canopy", "lantern", "gaslamp", "woodpile", "bush", "tree", "well", "fountain", "wirepole", "aircon", "fins", "roofgarden", "cart", "poles"]);

/** What a people of the sea builds with besides: grown, or found on the floor of it. @type {BuildingPart[]} */
const SEA = [
  solid("walls", "barnacle", "Barnacle", "Ribbed, and drawn in to an open top", [2.4, 1.9, 2.4], "y", [even(0, 0.5), even(0.18, 0.46), even(0.8, 0.29), even(1, 0.27)], FLAT, [0.06, 0.3], { kind: "flutes", count: 11, depth: 0.12 }),
  solid("walls", "sponge", "Sponge", "A vase, wider at the lip", [1.9, 2, 1.9], "y", [even(0, 0.33), even(0.3, 0.36), even(0.8, 0.48), even(1, 0.5)], SOFT, [0.05, 0.16]),
  solid("roofs", "scallop", "Shell", "One half of a great shell", [2.9, 1.1, 2.9], "y", [even(0, 0.48), even(0.1, 0.5), even(0.55, 0.38), even(1, 0.14)], [0.04, 0.12], [0.3, 0.95], { kind: "flutes", count: 20, depth: 0.07 }),
  solid("roofs", "whorl", "Whorl", "Wound up to a point, as a sea snail is", [2.5, 2.3, 2.5], "y", [even(0, 0.45), even(0.1, 0.5), even(0.3, 0.42), even(0.34, 0.35), even(0.42, 0.37), even(0.56, 0.29), even(0.6, 0.23), even(0.67, 0.25), even(0.78, 0.18), even(0.82, 0.12), even(0.87, 0.13), even(1, 0.02)], [0.03, 0.12], [0.04, 0.8]),
  solid("roofs", "jelly", "Jellyfish", "A bell with its hem turned under", [3, 1.4, 3], "y", [even(0, 0.4), even(0.12, 0.5), even(0.4, 0.47), even(1, 0.38)], [0.06, 0.2], [0.55, 1]),
  fitting("openings", "weeddoor", "Weed curtain", "A way in, for whoever parts it", { box: [0.2, 0.6, 0.45], way: "wall", foot: true }),
  fitting("openings", "peephole", "Hole in the wall", "Light", { size: 0.8, box: [0.1, 0.3, 0.3], way: "wall" }),
  fitting("signs", "vent", "Warm vent", "A home: hot water from under the ground", { size: 0.8, box: [0.4, 0.5, 0.4] }),
  fitting("signs", "netline", "Net line", "A home that fishes", { size: 0.9, box: [0.15, 0.6, 0.8], ahead: true }),
  fitting("signs", "conch", "Great conch", "A hall that calls people in", { box: [0.6, 0.5, 0.4], ahead: true }),
  fitting("signs", "pearl", "Great pearl", "A holy place", { box: [0.4, 0.45, 0.4], ahead: true }),
  fitting("signs", "glowstalk", "Glow stalk", "Someone is watching", { box: [0.25, 1, 0.25], dials: ["Large", "Tall"] }),
  fitting("trims", "kelp", "Weed", "Tall, and never still", { box: [0.4, 1.3, 0.4], dials: ["Thick", "Tall"] }),
  fitting("trims", "coralbush", "Coral", "Grown to please", { size: 0.8, box: [0.4, 0.4, 0.4], dials: ["Wide", "Tall"] }),
  fitting("trims", "seafan", "Sea fan", "Spread across the current", { size: 0.9, box: [0.1, 0.55, 0.5], ahead: true, dials: ["Wide", "Tall"] }),
  fitting("trims", "anemone", "Anemones", "By the door", { size: 0.7, box: [0.35, 0.25, 0.4], dials: ["Wide", "Tall"] }),
  fitting("trims", "glowpod", "Glow pod", "A cold light by the wall", { size: 0.7, box: [0.25, 0.35, 0.2], way: "wall", dials: ["Wide", "Long"] }),
  fitting("trims", "glowlamp", "Glow lamp", "Light to swim home by", { box: [0.2, 0.8, 0.2], dials: ["Wide", "Tall"] }),
  fitting("trims", "bubbler", "Bubble pipe", "Lets go what is used up", { size: 0.9, box: [0.2, 0.55, 0.2], dials: ["Wide", "Tall"] }),
  fitting("trims", "floats", "Floats", "Strung up to show the way", { size: 0.9, box: [0.3, 0.7, 0.3], dials: ["Many", "Tall"] }),
  ...with_("masonry", [
    fitting("openings", "shelldoor", "Shell door", "Two halves of a shell", { box: [0.2, 0.6, 0.55], way: "wall", foot: true }),
    fitting("openings", "skyhatch", "Way in from above", "Who swims needs no stairs", { size: 0.9, box: [0.4, 0.15, 0.4] }),
  ]),
  ...with_("metal", [fitting("openings", "porthole", "Porthole", "Light, behind thick glass", { size: 0.8, box: [0.12, 0.3, 0.3], way: "wall", dials: ["Large", "Bolts"] })]),
  ...with_("wheel", [fitting("signs", "currentwheel", "Current wheel", "A mill in the stream of the tide", { size: 1.2, box: [0.35, 0.95, 0.95], way: "wall", dials: ["Large", "Broad"] })]),
  ...with_("steam", [fitting("signs", "tidemill", "Tide mill", "Power from the moon", { size: 1.2, box: [0.45, 1.2, 0.8], ahead: true, dials: ["Large", "Tall"] })]),
  ...with_("steel", [
    solid("walls", "bubble", "Glass bubble", "Nearly a ball: it bears the water from every side", [2.4, 2.1, 2.4], "y", [even(0, 0.5), even(1, 0.5)], [0.34, 0.62], [0.58, 1]),
    fitting("openings", "hatchdoor", "Pressure door", "A way in that keeps the sea out", { box: [0.25, 0.6, 0.5], way: "wall", foot: true }),
    fitting("openings", "bubblewindow", "Bubble window", "Lean out and look round", { size: 0.9, box: [0.3, 0.35, 0.35], way: "wall", dials: ["Large", "Bars"] }),
  ]),
  ...with_("computing", [fitting("signs", "sonar", "Listening ear", "Hears a whale turn over", { box: [0.45, 0.75, 0.45], ahead: true, dials: ["Large", "Tilt"] })]),
];
for (const p of SEA) p.where = "sea";

/** Every piece there is, in the order they were found out. @type {readonly BuildingPart[]} */
export const BUILDING_PARTS = Object.freeze([
  ...FIRST,
  // Anybody can make these.
  solid("walls", "hooped", "Hooped shelter", "Bent poles, covered over", [2.8, 1.3, 2], "x", [[0, 0.5, 0.94, 0.05, 2, -0.44], [1, 0.5, 0.94, 0.05, 2, -0.44]], [0.015, 0.03], [0.015, 0.03]),
  fitting("openings", "hidewindow", "Lifted hide", "A little light", { size: 0.8, box: [0.2, 0.3, 0.3], way: "wall" }),
  fitting("signs", "baskets", "Baskets", "A store", { size: 0.9, box: [0.35, 0.35, 0.45], dials: ["Wide", "Tall"] }),
  fitting("signs", "bench", "Knapping block", "Makers of things", { size: 0.9, box: [0.4, 0.3, 0.45], ahead: true }),
  fitting("signs", "beacon", "Beacon", "Someone is watching", { box: [0.25, 0.8, 0.25] }),
  fitting("signs", "stones", "Standing stone", "A holy place", { box: [0.2, 0.8, 0.3], ahead: true }),
  fitting("signs", "washing", "Washing line", "A home", { size: 0.9, box: [0.15, 0.6, 0.8], ahead: true }),
  fitting("trims", "tree", "Tree", "Left standing, or put there", { box: [0.5, 1, 0.5], dials: ["Wide", "Tall"] }),
  ...LATER,
  ...SEA,
]);
for (const p of BUILDING_PARTS) if (DRY.includes(p.kind)) p.where = "land";

const byKind = new Map(BUILDING_PARTS.map((p) => [p.kind, p]));
if (byKind.size !== BUILDING_PARTS.length) throw new Error("two building parts of one name");

/** @param {string} kind @returns {BuildingPart} */
export function buildingPart(kind) {
  const p = byKind.get(kind);
  if (!p) throw new Error(`no building part ${kind}`);
  return p;
}
/** Whether there is any of it, on land or under the sea. @param {{ where?: "land" | "sea" }} p @param {boolean} [sea] */
export const thereIs = (p, sea = false) => !p.where || p.where === (sea ? "sea" : "land");
/** @param {string} kind */
export const isBuildingPart = (kind) => byKind.has(kind);
