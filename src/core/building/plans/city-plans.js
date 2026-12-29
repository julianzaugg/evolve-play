// @ts-check
// How a city lays out what it builds: plans for the ages of dressed stone, of steam and of engines. Pure.

/** @typedef {import("../site.js").Site} Site */
/** @typedef {(b: Site) => void} Plan */

/** A roof that things can stand on. @param {string} top */
const flat = (top) => ["deck", "plate"].includes(top);

/** Stuffs with a colour of their own, whatever the walls are painted. */
const CONCRETE = Object.freeze({ main: 0xc4bfb2, second: 0x8f8b82, finish: "concrete" });
const STEEL = Object.freeze({ main: 0xc3cacc, second: 0x7d868a, finish: "gloss" });
const SHEET = Object.freeze({ main: 0xdfe3e0, second: 0x8f999c, finish: "gloss" });
const GLASS = Object.freeze({ main: 0x3c5d6c, second: 0x3a4046, finish: "curtain" });
const CELLS = Object.freeze({ main: 0x1d3566, second: 0xb9c4cc, finish: "solar" });

/** Dressed stone, arches, domes, and wind. @type {Readonly<Record<string, Plan>>} */
export const SAIL = Object.freeze({
  hut(b) {
    const { rng } = b;
    const n = 3;
    const main = b.room(2.7, n * 1.3, 2.9, { x: -0.2 });
    const roof = b.cover(main, { tall: b.look.top === "greatdome" ? 1.3 : undefined });
    b.way(main);
    b.floors(main, n, { most: 2, size: 0.85 });
    b.face("balcony", main, "front", 0, { up: 1.42, size: 0.9 });
    if (!b.round && b.look.top === "gable") b.put("dormer", roof, { t: 0.55, angle: 38, size: 0.8 });
    if (b.look.top !== "greatdome") b.put("chimney", roof, { t: 0.22, angle: 64, size: 0.9, sym: 0 });
    else b.ground("washing", -0.4, 1.85, { size: 0.7 });
    b.wall("lantern", main, { angle: 24, up: 1.05, size: 0.8 });
    b.ground(rng.pick(["bush", "tree"]), 1.7, 1.5, { size: 0.75, dials: [-0.4, -0.4] });
  },
  hall(b) {
    const main = b.room(3.8, 4.4, 3.4, { x: -0.8 });
    const dome = b.cover(main, { kind: b.look.top === "gable" ? "mansard" : b.look.top, tall: 2.3 });
    b.put("finial", dome, { t: 1, size: 1.3 });
    const wing = b.square(2.9, 2.9, 1.9, { x: -0.95, z: 2.45, on: main });
    b.cover(wing, { kind: flat(b.look.top) || b.round ? "hip" : undefined, tall: 1.2, eaves: 0.3 });
    b.way(main, 1.35, "doubledoor");
    b.lights(main, "front", 3.2, { kind: "archwindow", most: 3, size: 1.25 });
    b.floors(wing, 2, { sides: ["front"], kind: "archwindow", door: false, most: 2, size: 0.9 });
    b.lights(wing, "side", 1.8, { kind: "archwindow", most: 3 });
    // A porch the whole width of the middle.
    const porch = b.raise("plinth", [1.5, 0.2, 3.4], { x: 1.75, foot: 2.05, on: main });
    for (const z of [0.55, 1.5]) b.ground("column", 2.25, z, { sym: 1, size: 1.12, dials: [0, 0] });
    b.atop("flags", porch, 0.3, 0, { size: 0.5, sym: 0 });
    b.ground("obelisk", 3.1, 2.5, { sym: 1, size: 0.9 });
    b.ground("banner", 2.7, 1.9, { sym: 1, size: 1 });
  },
  store(b) {
    const main = b.square(3.7, 4.2, 3, { x: -0.5 });
    b.cover(main, { kind: "gable", tall: 1.6, yaw: 0, eaves: 0.35 });
    b.way(main, 1.25, "doubledoor");
    b.floors(main, 3, { sides: ["side"], kind: "shutters", most: 2, size: 0.85 });
    for (const up of [2, 3.35]) b.face("archwindow", main, "front", 0.95, { up, size: 0.8 });
    b.face("doubledoor", main, "front", 0, { up: 2.4, size: 0.6 });
    b.face("hoist", main, "front", 0, { up: 3.95, size: 1.2 });
    b.ground("barrels", 2, 1.5, { size: 1.1 });
    b.ground("cart", 1.9, -1.6, { size: 0.95 });
  },
  workshop(b) {
    const main = b.square(3.2, 3, 3.4, { x: -1.2 });
    const roof = b.cover(main);
    b.way(main, 1.15, "doubledoor");
    b.floors(main, 2, { most: 2, size: 0.85 });
    b.face("cog", main, "front", 0, { up: 2.6, size: 1 });
    const wing = b.square(2.2, 1.6, 1.7, { x: 1.35, z: -1.75, sym: 0, on: main });
    b.over("leanto", wing, { tall: 0.8, eaves: 0.3 });
    b.wall("door", wing, { angle: 0, up: 0.3, size: 0.95, sym: 0 });
    if (b.look.top !== "greatdome") b.put("chimney", roof, { t: 0.22, angle: 62, size: 1.2, sym: 0 });
    b.ground("anvil", 1.4, 0.4, { size: 1 });
    b.ground("barrels", 1.2, 1.7, { size: 1 });
    b.ground("woodpile", 2.4, 1.5, { size: 0.8 });
  },
  watch(b) {
    const base = b.square(3.1, 2.4, 3.1);
    const deck = b.raise("plinth", [3.25, 0.2, 3.25], { foot: b.topOf(base) - 0.03, on: base });
    b.rim("battlements", deck, { size: 1.15, dials: [0.85, 0] });
    const keep = b.raise(b.round ? "turret" : "tower", [2, 3.6, 2], { foot: b.topOf(deck) - 0.05, on: deck });
    const cap = b.raise(b.round ? "drum" : "plinth", [2.2, 0.2, 2.2], { foot: b.topOf(keep) - 0.05, on: keep });
    b.over(b.round ? "cone" : "spire", cap, { tall: 2.5, eaves: -0.5 });
    b.rim("battlements", cap, { size: 0.8, dials: [0.7, 0] });
    b.way(base, 1.15, "archdoor");
    b.lights(base, "side", 1.4, { kind: "archwindow", most: 2, size: 0.8 });
    b.lights(keep, "front", 2.2, { kind: "archwindow", most: 1 });
    b.lights(keep, "side", 1.4, { kind: "slit", most: 1 });
    b.face("shield", base, "front", 0.95, { up: 1.65, size: 0.9 });
  },
  temple(b) {
    // A long nave, a tower at its head, and a dome where they meet.
    const nave = b.square(4.9, 3.1, 2.7, { x: -0.9 });
    b.cover(nave, { kind: "gable", tall: 1.7, yaw: 0, eaves: 0.3 });
    const arm = b.square(1.9, 2.7, 1.5, { x: -1.5, z: 1.95, on: nave });
    b.over("gable", arm, { tall: 1.2, eaves: 0.25, yaw: 90 });
    if (["greatdome", "pagoda", "tent"].includes(b.look.top)) {
      const drum = b.raise("round", [2.3, 1, 2.3], { x: -1.5, foot: 4.2, on: nave });
      const dome = b.over(b.look.top, drum, { tall: 1.9, eaves: 0.12 });
      b.put("sunsign", dome, { t: 1, size: 1 });
      b.lights(drum, "side", 0.5, { kind: "archwindow", most: 1, size: 0.6 });
    }
    const tower = b.raise("tower", [1.35, 5, 1.35], { x: 1.9, z: 1.45, on: nave });
    b.over("spire", tower, { tall: 3, eaves: 0.1 });
    b.lights(tower, "front", 4, { kind: "archwindow", most: 1, size: 1 });
    b.face("rose", nave, "front", 0, { up: 2.55, size: 1.05 });
    b.way(nave, 1.25, "doubledoor");
    b.lights(nave, "side", 1.7, { kind: "archwindow", most: 3, size: 1.15 });
    b.rise(1.62, 0.22, 0.8);
  },
  school(b) {
    const main = b.square(3, 2.9, 4.6, { x: -1.3 });
    b.cover(main, { eaves: 0.4, tall: b.look.top === "greatdome" ? 1.8 : 1.5 });
    b.way(main, 1.15);
    b.floors(main, 2, { most: 3, size: 0.9 });
    const tower = b.raise("tower", [1.25, 4.4, 1.25], { x: 0.3, z: 1.75, sym: 0, on: main });
    b.over(b.round ? "cone" : "pyramid", tower, { tall: 1.5, eaves: 0.35 });
    b.wall("clock", tower, { angle: 0, up: 3.7, size: 0.95, sym: 0 });
    b.face("booksign", main, "front", 0, { up: 1.62, size: 0.9 });
    b.ground("globe", 1.7, -1.3, { size: 1 });
    b.ground("tree", 2, 2.2, { size: 0.9, dials: [-0.3, -0.2] });
    b.ground("bush", 0.8, -1.9, { size: 0.8 });
  },
  mill(b) {
    const base = b.raise(b.round ? "round" : "batter", [3.1, 4.4, 3.1], { x: -0.6, form: b.round ? [-0.3, 0.05, 0] : [0, 0, 0] });
    const cap = b.over("cap", base, { tall: 1.35, eaves: b.round ? -0.55 : -0.7 });
    b.wall("millsails", base, { angle: 0, up: 4.1, size: 1.75 });
    b.put("finial", cap, { t: 1, size: 0.9 });
    b.way(base);
    b.lights(base, "side", 1.2, { most: 1 });
    b.lights(base, "side", 2.9, { most: 1, size: 0.85 });
    const shed = b.square(1.9, 1.4, 1.7, { x: -0.9, z: -1.9, sym: 0, on: base });
    b.over("leanto", shed, { tall: 0.7, eaves: 0.3 });
    b.ground("millstone", 2.1, 1.5, { size: 1 });
    b.ground("barrels", 1.8, -1.6, { size: 0.9 });
  },
  market(b) {
    // A roof on arches, open to the square, with stalls before it.
    const back = b.square(2.4, 2.3, 5.2, { x: -2 });
    const roof = b.raise("hip", [5.2, 1.7, 5.9], { x: -0.55, foot: 2.2 });
    b.ground("arcade", 1.75, 0, { size: 1.75, dials: [0.5, 0] });
    b.ground("column", 0.3, 2.45, { sym: 1, size: 1.22 });
    b.way(back, 1.15);
    b.face("scalesign", back, "front", 1.3, { up: 1.75, size: 0.9 });
    b.lights(back, "side", 1.3, { most: 1 });
    b.put("bell", roof, { t: 1, size: 0.6, sym: 0 });
    b.ground("stall", 2.5, 1.5, { sym: 1, size: 0.95 });
    b.ground("barrels", 0.6, 1.2, { size: 0.9 });
    b.ground("cart", 2.6, -0.1, { size: 0.85 });
  },
});

/** Brick, iron and glass; engines, lamps and wires. @type {Readonly<Record<string, Plan>>} */
export const STEAM = Object.freeze({
  hut(b) {
    const n = 4;
    const main = b.room(3, n * 1.3, 3.5, { x: -0.4 });
    const roof = b.cover(main, { tall: b.look.top === "greatdome" ? 1.4 : b.look.top === "tent" || b.look.top === "pagoda" ? 1.7 : undefined });
    b.way(main);
    b.floors(main, n, { wide: 0.78 });
    if (b.round) b.face("lightstrip", main, "front", 0, { up: 0.02, size: 0.4 });
    else b.face("bay", main, "front", 1.12, { up: 1.95, size: 0.95 });
    if (b.look.top === "mansard") b.put("dormer", roof, { t: 0.42, angle: 0, size: 0.7, sym: 0 });
    if (!["greatdome", "tent"].includes(b.look.top)) b.put("chimney", roof, { t: b.look.top === "mansard" ? 0.95 : 0.6, angle: 145, size: 0.95 });
    b.put("aerial", roof, { t: 1, size: 0.8, sym: 0 });
    b.ground("ironrail", 1.75, 1.35, { sym: 1, size: 0.72 });
    b.ground("gaslamp", 1.95, 0.72, { sym: 0, size: 1 });
  },
  hall(b) {
    const main = b.square(3.7, 3.9, 6.2, { x: -1.2 });
    b.cover(main, { kind: flat(b.look.top) ? "mansard" : b.look.top === "greatdome" || b.look.top === "tent" ? "mansard" : b.look.top, tall: 1.4, eaves: 0.25 });
    const tower = b.raise("tower", [2.1, 7.6, 2.1], { x: 0.5, on: main });
    const up = b.over(b.look.top === "greatdome" ? "greatdome" : b.look.top === "tent" ? "tent" : "spire", tower, { tall: b.look.top === "greatdome" ? 1.6 : 3, eaves: 0.15 });
    b.put("finial", up, { t: 1, size: 0.9 });
    b.wall("clock", tower, { angle: 0, up: 6.5, size: 1.25 });
    b.wall("clock", tower, { angle: 90, up: 6.5, size: 1.25 });
    b.way(tower, 1.4, "doubledoor");
    b.lights(tower, "front", 3.4, { kind: "archwindow", most: 1, size: 1.4 });
    b.lights(tower, "front", 4.9, { kind: "archwindow", most: 1, size: 1.1 });
    for (const y of [1, 2.75]) b.face("sash", main, "front", 2.1, { up: y, size: 1.05, dials: [-0.35, 0.25] });
    b.floors(main, 2, { sides: ["side"], kind: "sash" });
    b.rise(1.75, 0.3, 1);
    b.ground("flagpole", 3.1, 2.3, { sym: 1, size: 1.35 });
    b.ground("gaslamp", 2.9, 1.2, { sym: 1, size: 1.1 });
  },
  store(b) {
    // Two bays side by side.
    const bay = b.raise("room", [4.4, 2.4, 2.25], { x: -0.4, z: 1.14 });
    b.over("barrel", bay, { tall: 1.15, eaves: 0.16 });
    b.wall("rollerdoor", bay, { angle: 0, up: 0.3, size: 1.25 });
    b.wall("eyewindow", bay, { angle: 0, up: 2.05, size: 0.8 });
    for (const x of [-1.1, 1.1]) b.face("millwindow", bay, "side", x, { up: 1.35, size: 0.9 });
    b.wall("hoist", bay, { angle: 0, up: 2.35, size: 0.7 });
    b.ground("barrels", 2.2, 0.05, { size: 1.05 });
    b.ground("gaslamp", 2.3, 2.1, { size: 0.95 });
    b.ground("cart", 2, -2, { size: 0.8 });
  },
  workshop(b) {
    const main = b.raise("room", [3.9, 3.2, 4.1], { x: -0.8, z: 0 });
    // Teeth along the roof, glass to the light.
    for (const x of [-1.3, 0, 1.3]) b.raise("leanto", [1.32, 0.95, 4.15], { x: -0.8 + x, foot: 3.14, on: main });
    b.way(main, 1.25, "rollerdoor");
    b.lights(main, "front", 2.35, { kind: "millwindow", most: 3, size: 0.95 });
    b.lights(main, "side", 1.75, { kind: "millwindow", most: 3, size: 1.25 });
    b.ground("smokestack", 2, 2.15, { sym: 0, size: 1.85, dials: [0, 0.35] });
    b.ground("smokestack", 0.95, 2.4, { sym: 0, size: 1.5, dials: [0, 0.2] });
    b.ground("tank", 2.1, -2, { size: 1.25 });
    b.face("pipe", main, "back", 1.2, { up: 1.4, size: 1.3 });
    b.face("cog", main, "front", 1.55, { up: 1.05, size: 0.9 });
    b.ground("barrels", 2.3, 0.95, { size: 0.8 });
  },
  watch(b) {
    const base = b.square(2.9, 1.8, 2.9);
    b.cover(base, { kind: "hip", tall: 0.8, eaves: 0.3 });
    const shaft = b.raise(b.round ? "turret" : "tower", [1.7, 6.2, 1.7], { on: base });
    const deck = b.raise("drum", [2.5, 0.16, 2.5], { foot: b.topOf(shaft) - 0.03, on: shaft });
    b.rim("ironrail", deck, { size: 0.62, dials: [0.5, 0], out: 0.8 });
    const lamp = b.raise("round", [1.3, 1.1, 1.3], { foot: b.topOf(deck) - 0.02, on: deck, coat: GLASS });
    const top = b.over("greatdome", lamp, { tall: 0.8, eaves: 0.25 });
    b.put("aerial", top, { t: 1, size: 0.9 });
    b.atop("searchlight", deck, 0.86, 0.01, { size: 0.75, sym: 0 });
    b.way(base);
    b.lights(base, "side", 0.95, { most: 1 });
    for (const y of [2.9, 4.7]) b.lights(shaft, "front", y, { kind: "slit", most: 1 });
    b.ground("wirepole", -1.5, 1.6, { size: 1.15, sym: 0 });
    b.ground("gaslamp", 1.7, 1.2, { size: 1 });
  },
  temple(b) {
    const floor = b.raise("plinth", [6.9, 0.45, 6], { x: -0.1 });
    const house = b.room(4.6, 3.3, 4.7, { x: -0.8, foot: 0.42, on: floor });
    b.cover(house, { kind: "greatdome", tall: 2.7, eaves: -0.3 });
    b.put("sunsign", b.pieces.length - 1, { t: 1, size: 1.1 });
    const wing = b.square(2.6, 2.3, 1.1, { x: -0.8, z: 2.55, foot: 0.42, on: house });
    b.cover(wing, { kind: "deck" });
    b.lights(wing, "side", 1.3, { kind: "archwindow", most: 3, size: 0.95 });
    b.raise("plinth", [1.5, 0.3, 4.4], { x: 2.05, foot: 2.75, on: house });
    b.raise("gable", [1.5, 0.95, 4.4], { x: 2.05, foot: 3.02, on: house });
    for (const z of [0.6, 1.8]) b.atop("column", floor, 2.6, z, { size: 1.32, dials: [0, 0.02] });
    b.way(house, 1.35, "doubledoor");
    b.face("archwindow", house, "front", 1.25, { up: 1.3, size: 1.3 });
    b.rise(3.25, 0.42, 1);
    b.ground("gaslamp", 3.4, 2.7, { sym: 1, size: 1 });
  },
  school(b) {
    const main = b.square(2.9, 4, 5, { x: -1.3 });
    b.cover(main, { tall: 1.3, eaves: 0.2, kind: b.look.top === "tent" || b.look.top === "greatdome" ? "mansard" : undefined });
    const middle = b.square(1.7, 6, 1.9, { x: 0.35, on: main });
    const top = b.over(b.look.top === "greatdome" ? "greatdome" : "pyramid", middle, { tall: 1.7, eaves: 0.3 });
    b.put("finial", top, { t: 1, size: 0.9 });
    b.way(middle, 1.2, "archdoor");
    b.wall("clock", middle, { angle: 0, up: 5.2, size: 1.05 });
    b.lights(middle, "front", 3.2, { kind: "archwindow", most: 1, size: 1.3 });
    for (const y of [0.85, 2.15, 3.35]) b.face("sash", main, "front", 1.75, { up: y, size: 0.85, dials: [-0.4, 0] });
    b.floors(main, 3, { sides: ["side"], kind: "sash", size: 0.9 });
    b.ground("globe", 2.3, 1.3, { size: 1 });
    b.ground("tree", 2.2, -1.7, { size: 1, dials: [-0.3, -0.2] });
    b.ground("gaslamp", 2.6, 0.75, { size: 0.95 });
  },
  mill(b) {
    const hall = b.raise("room", [3.9, 3.5, 3.4], { x: -0.8, z: 0.9, sym: 0 });
    b.over("gable", hall, { tall: 1.3, eaves: 0.25 });
    for (const x of [-1.2, 0, 1.2]) b.wall("millwindow", hall, { angle: (Math.atan2(1.7, x) * 180) / Math.PI, up: 1.8, size: 1.35, dials: [-0.4, 0.3], sym: 0 });
    b.wall("millwindow", hall, { angle: 0, up: 2.4, size: 1.3, dials: [0.6, -0.3], sym: 0 });
    b.wall("rollerdoor", hall, { angle: 0, up: 0.3, size: 1.15, sym: 0 });
    const boiler = b.raise("room", [3.1, 1.9, 1.6], { x: -1, z: -1.65, sym: 0, on: hall });
    b.cover(boiler, { kind: "deck" });
    for (const x of [-1.9, -0.5]) b.atop("smokestack", boiler, x + 1, -0.1, { size: 1.9, dials: [0.1, 0.3], sym: 0 });
    b.ground("pylon", 2.2, -1.7, { size: 1.5 });
    b.wall("pipe", boiler, { angle: 0, up: 0.9, size: 1, sym: 0 });
    b.ground("wirepole", 2.3, 1.7, { size: 1.05 });
  },
  market(b) {
    // An arcade: two rows of shops under one long roof of glass.
    const hall = b.square(5.4, 3, 5.1, { x: -0.4 });
    b.over("barrel", hall, { tall: 2.2, eaves: 0.02, coat: GLASS });
    b.way(hall, 1.35, "doubledoor");
    b.face("shopfront", hall, "front", 1.72, { up: 0.3, size: 1.05 });
    b.face("sash", hall, "front", 1.65, { up: 2.15, size: 0.95, dials: [-0.2, 0] });
    for (const x of [-1.6, 0, 1.6]) b.face("shopfront", hall, "side", x, { up: 0.3, size: 0.95 });
    b.lights(hall, "side", 2.2, { kind: "sash", wide: 0.86, size: 0.95 });
    b.face("clock", hall, "front", 0, { up: 2.4, size: 0.95 });
    b.ground("gaslamp", 2.9, 0.95, { sym: 1, size: 1.1 });
    b.ground("stall", 2.9, 2.3, { sym: 0, size: 0.85 });
  },
});

/** Concrete, steel, glass and light. @type {Readonly<Record<string, Plan>>} */
export const ENGINE = Object.freeze({
  hut(b) {
    const { block } = b.look;
    const high = 9.5;
    const podium = b.square(3.9, 1.7, 3.9, { coat: CONCRETE });
    const tower = b.raise(block, [2.9, high, 3.1], { x: -0.1, foot: 1.65, on: podium });
    const glass = b.look.finish === "curtain";
    const roof = b.cover(tower, { kind: b.look.top === "tent" ? "saucer" : b.look.top, tall: b.look.top === "saucer" || b.look.top === "tent" ? 0.7 : undefined, eaves: b.look.top === "deck" ? 0.05 : 0.45 });
    b.way(podium, 1.1);
    b.face("canopy", podium, "front", 0, { up: 1.52, size: 0.9 });
    const floors = glass ? 0 : 6;
    for (let f = 0; f < floors; f++) {
      b.lights(tower, "front", ((f + 0.6) / floors) * high, { wide: 0.84 });
      b.lights(tower, "side", ((f + 0.6) / floors) * high, { wide: 0.84 });
    }
    if (glass) for (let f = 0; f < 6; f++) b.face("balcony", tower, f % 2 ? "front" : "side", f % 2 ? 0.75 : 0.5, { up: 1 + f * 1.45, size: 0.95 });
    b.atop("roofgarden", podium, 1.6, 1.5, { size: 0.6 });
    b.put("aerial", roof, { t: b.look.top === "plate" ? 0.4 : 1, angle: 90, size: 1, sym: 0 });
    b.ground("tree", 2, 1.75, { size: 0.7, dials: [-0.5, -0.4] });
  },
  hall(b) {
    const floor = b.raise(b.round ? "drum" : "plinth", [7.2, 0.35, 6.6], { coat: CONCRETE });
    const low = b.square(4.9, 2, 5.6, { x: -0.7, foot: 0.32, on: floor, coat: CONCRETE });
    const roof = b.cover(low, { kind: "plate", eaves: 0.9 });
    const dome = b.raise("dome", [3.7, 2.3, 3.7], { x: -0.3, foot: b.topOf(roof) - 0.05, on: roof, coat: GLASS });
    b.put("flagpole", dome, { t: 1, size: 1 });
    const office = b.raise(["wedge", "round"].includes(b.look.block) ? b.look.block : "slab", [1.7, 9.6, 3], { x: -2.55, foot: 0.32, on: low });
    b.cover(office, { kind: "deck" });
    b.way(low, 1.5);
    b.face("fins", low, "front", 1.75, { up: 0.95, size: 1.2 });
    b.lights(low, "side", 1.05, { kind: "ribbon" });
    if (b.look.finish !== "curtain") for (const y of [4.2, 5.8, 7.4, 8.8]) b.lights(office, "front", y, { kind: "ribbon" });
    b.face("lightstrip", low, "front", 0, { up: 1.85, size: 1.6, dials: [0.6, 0] });
    b.rise(3.5, 0.32, 1);
    b.ground("flagpole", 3.3, 2.4, { sym: 1, size: 1.35 });
  },
  store(b) {
    const main = b.raise("room", [4.2, 2.5, 4.2], { x: -0.5, coat: SHEET });
    const roof = b.cover(main, { kind: "deck" });
    b.face("rollerdoor", main, "front", 0, { up: 0.3, size: 1.2 });
    b.face("rollerdoor", main, "front", 1.42, { up: 0.3, size: 1.05 });
    b.face("lightstrip", main, "front", 0, { up: 2.1, size: 1.4, dials: [0.5, 0] });
    b.lights(main, "side", 1.9, { kind: "ribbon", size: 0.9 });
    b.atop("solar", roof, -0.9, 1, { size: 0.95, dials: [0.2, 0] });
    b.atop("aircon", roof, 1.1, 0.8, { size: 0.9 });
    const cold = b.raise("round", [1.3, 3.7, 1.3], { x: -1.95, z: 1.5, on: main, coat: STEEL });
    b.over("cap", cold, { tall: 0.5, eaves: 0.05, coat: STEEL });
    b.ground("containers", 2.1, 2, { sym: 0, size: 0.85 });
  },
  workshop(b) {
    const main = b.raise("room", [3.8, 2.9, 4.9], { x: -0.9, coat: SHEET });
    for (const x of [-1.25, 0, 1.25]) b.raise("leanto", [1.27, 0.85, 4.9], { x: -0.9 + x, foot: 2.85, on: main, coat: CELLS });
    b.way(main, 1.2);
    b.face("rollerdoor", main, "front", 1.6, { up: 0.3, size: 1.2 });
    b.lights(main, "front", 2.3, { kind: "ribbon", wide: 0.86 });
    b.lights(main, "side", 1.7, { kind: "ribbon", size: 1.2 });
    b.ground("tank", 2, 2, { sym: 0, size: 1.4 });
    const vat = b.raise("round", [1.35, 4.4, 1.35], { x: 1.9, z: -1.9, sym: 0, coat: STEEL });
    b.over("cap", vat, { tall: 0.55, eaves: 0.05, coat: STEEL });
    b.wall("pipe", vat, { angle: 0, up: 1.6, size: 1.4, sym: 0 });
    b.face("lightstrip", main, "front", 0, { up: 1.6, size: 0.9 });
    b.face("cog", main, "front", 0.98, { up: 1.05, size: 0.7 });
  },
  watch(b) {
    const base = b.square(3, 1.4, 3, { coat: CONCRETE });
    const deck = b.cover(base, { kind: "deck" });
    const shaft = b.raise("round", [1.05, 8.2, 1.05], { foot: 1.3, on: base, form: [-0.25, 0.1, 0], coat: CONCRETE });
    const eye = b.raise("saucer", [3.2, 1.35, 3.2], { foot: b.topOf(shaft) - 0.35, on: shaft, coat: GLASS });
    const top = b.raise("drum", [1.5, 0.4, 1.5], { foot: b.topOf(eye) - 0.12, on: eye });
    b.atop("aerial", top, 0, 0, { size: 1.9, sym: 0 });
    b.way(base, 1);
    b.lights(base, "side", 0.85, { kind: "ribbon" });
    b.atop("dish", deck, 0.95, 0.95, { size: 0.85, sym: 0 });
    b.ground("dish", 1.55, -1.55, { size: 0.9 });
  },
  temple(b) {
    const floor = b.raise("drum", [7.1, 0.3, 6.3], { coat: CONCRETE });
    // Shells, one behind another, each higher.
    const coat = { finish: b.look.finish === "curtain" ? "gloss" : b.look.finish };
    const front = b.raise("room", [2.2, 1.9, 4], { x: 1, foot: 0.26, on: floor, coat: GLASS });
    b.raise("cap", [3, 1.5, 5], { x: 0.9, foot: 2, on: front, coat });
    const middle = b.raise("pebble", [3, 4.4, 5], { x: -0.7, foot: 0.1, on: front, coat });
    b.raise("pebble", [2.3, 6.8, 4], { x: -2.1, foot: 0, on: middle, coat });
    b.way(front, 1.4);
    b.face("lightstrip", front, "front", 0, { up: 1.65, size: 1.3, dials: [0.3, 0] });
    b.put("sunsign", 2, { t: 0.96, angle: 0, size: 0.8, sym: 0 });
    b.atop("fountain", floor, 2.8, 2, { size: 0.85, sym: 1 });
    b.rise(3.4, 0.28, 0.8);
  },
  school(b) {
    const low = b.square(4.4, 2.2, 4.9, { x: -0.7, coat: CONCRETE });
    const roof = b.cover(low, { kind: "plate", eaves: 0.6 });
    const lab = b.raise(b.round ? "round" : "wedge", [2.3, 4.9, 2.6], { x: -1.4, z: 0.95, foot: b.topOf(roof) - 0.05, sym: 0, on: roof });
    b.cover(lab, { kind: "deck" });
    if (b.look.finish !== "curtain") for (const y of [1, 2.4, 3.8]) b.wall("ribbon", lab, { angle: 0, up: y, size: 0.9, dials: [-0.1, 0], sym: 0 });
    const sky = b.raise("dome", [1.8, 1.25, 1.8], { x: 0.2, z: -1.35, foot: b.topOf(roof) - 0.04, sym: 0, on: roof, coat: STEEL });
    b.wall("millwindow", sky, { angle: 0, up: 0.7, size: 0.5, sym: 0 });
    b.way(low, 1.25);
    b.face("fins", low, "front", 1.6, { up: 1.05, size: 1.15 });
    b.lights(low, "side", 1.25, { kind: "ribbon", size: 1.2 });
    b.atop("dish", roof, 1.6, 1.6, { size: 0.8, sym: 0 });
    b.ground("globe", 2.5, 1.7, { size: 1.05 });
    b.ground("tree", 2.6, -1.9, { size: 1, dials: [-0.3, -0.2] });
  },
  mill(b) {
    const hall = b.raise("room", [3.1, 1.8, 3], { x: -1.2, z: -0.9, sym: 0, coat: CONCRETE });
    const roof = b.over("barrel", hall, { tall: 0.9, eaves: 0.3, coat: CELLS });
    b.put("skylight", roof, { t: 0.5, angle: 90, size: 0.7, sym: 0 });
    b.wall("glassdoor", hall, { angle: 0, up: 0.3, size: 1.05, sym: 0 });
    b.wall("ribbon", hall, { angle: -90, up: 1.1, size: 1, dials: [-0.1, 0], sym: 0 });
    b.ground("turbine", -1.6, 1.8, { sym: 0, size: 2, dials: [0, 0.1] });
    b.ground("turbine", 1.4, 2, { sym: 0, size: 1.6, dials: [0, 0.1] });
    for (const x of [0.9, 2.1]) b.ground("solar", x, -2.3, { sym: 0, size: 0.95 });
    b.ground("solar", 2.1, 0.5, { sym: 0, size: 0.95 });
    b.ground("aircon", 0.75, 0.4, { sym: 0, size: 0.8 });
  },
  market(b) {
    const low = b.square(5.6, 2.1, 5.5, { x: -0.3, coat: GLASS });
    const lid = b.cover(low, { kind: "plate", eaves: 0.5, tall: 0.2 });
    const high = b.raise(b.look.block === "wedge" || b.look.block === "round" ? b.look.block : "room", [4.1, 4.4, 4.1], { x: -0.7, foot: b.topOf(lid) - 0.04, on: lid });
    const roof = b.cover(high, { kind: "deck" });
    b.way(low, 1.45);
    b.face("shopfront", low, "front", 1.75, { up: 0.3, size: 1.1 });
    b.face("shopfront", low, "side", 0.9, { up: 0.3, size: 1.1 });
    if (b.look.finish !== "curtain") for (const y of [1.1, 3.3]) for (const side of /** @type {const} */ (["front", "side"])) b.lights(high, side, y, { kind: "ribbon" });
    b.face("neon", high, "front", 0, { up: 2.25, size: 1.35 });
    b.atop("roofgarden", roof, 0.9, 0.9, { size: 1 });
    b.atop("aircon", roof, -1.2, 0.8, { size: 0.9 });
    b.ground("tree", 2.9, 2.6, { sym: 1, size: 0.7, dials: [-0.5, -0.4] });
  },
});
