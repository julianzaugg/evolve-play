// @ts-check
// How a tribe lays out what it builds, and the first cities after it: plans for the ages of hide and branches, of earth and
// stone, and of the forge. Huts and halls of the second and third are in first-homes.js. Pure.

/** @typedef {import("../site.js").Site} Site */
/** @typedef {(b: Site) => void} Plan */

/** A floor on posts. @param {Site} b @param {number} l @param {number} w @param {number} high @param {number} [x] */
export function onPosts(b, l, w, high, x = 0) {
  const floor = b.raise("drum", [l, 0.16, w], { foot: high, x });
  for (const s of [-1, 1]) b.ground("stilt", x + s * l * 0.33, w * 0.33, { sym: 1, size: Math.min(2.4, high / 0.42), dials: [0, Math.max(0, (high / 2.4 - 0.42) / 0.48)] });
  return floor;
}

/** The first of everything: what can be done with branches, reeds, hide and turf. @type {Readonly<Record<string, Plan>>} */
export const FIRES = Object.freeze({
  hut(b) {
    const { rng } = b;
    const home = b.room(2.7, b.look.block === "round" ? 1.15 : b.look.block === "mound" ? 1.35 : 1.9, 2.6);
    const top = b.cover(home, { eaves: 0.7 });
    b.way(home);
    if (b.look.block !== "mound") b.put(top === home && b.look.block !== "tent" ? "smokehole" : "poles", top, { t: 1, size: 0.9 });
    b.ground("firebowl", 1.75, -1.35, { size: 0.75 });
    b.ground(rng.pick(["rack", "washing"]), -0.2, 1.75, { size: 0.8 });
    if (rng.chance(0.6)) b.ground("pots", 1.6, 1.3, { size: 0.75 });
  },
  hall(b) {
    const main = b.room(4.3, b.look.block === "round" ? 1.6 : b.look.block === "mound" ? 2.1 : 3, 4.3, { x: -0.5 });
    const top = b.cover(main, { eaves: 0.9 });
    if (b.look.block !== "mound") b.put("poles", top, { t: 1, size: 1.3 });
    const side = b.room(2.1, b.look.block === "round" ? 1.1 : 1.6, 2.1, { x: -0.9, z: 2.3, on: main });
    b.cover(side, { eaves: 0.5 });
    b.way(main, 1.25);
    b.ground("totem", 2.7, 1.6, { sym: 1, size: 1.1 });
    b.ground("firebowl", 2.9, 0, { size: 1.1 });
  },
  store(b) {
    if (["stilts", "round", "timber"].includes(b.style)) {
      const high = 0.62;
      const floor = onPosts(b, 2.7, 2.7, high);
      const bin = b.raise(b.look.block === "hive" ? "hive" : "round", [2, 1.15, 2], { foot: high + 0.12, on: floor });
      const top = b.cover(bin, { kind: "cone", eaves: 0.7 });
      b.way(bin, 0.85);
      b.put("poles", top, { t: 1, size: 0.7 });
      b.ground("ladder", 1.55, 0, { size: 0.6, dials: [0.2, -0.3] });
    } else {
      const pit = b.raise(b.look.block, [2.8, b.look.block === "mound" ? 1.2 : 1.6, 2.6]);
      b.cover(pit);
      b.way(pit, 0.9);
    }
    b.ground("baskets", 1.9, 1.3, { size: 1 });
    b.ground("baskets", -1.7, -1.5, { size: 0.8, dials: [0.4, 0.3] });
    b.ground("fence", 0.2, 2, { sym: 1, size: 0.9 });
  },
  workshop(b) {
    // Open to the front, to see by, with a sleeping place behind.
    const back = b.room(2.2, b.look.block === "round" ? 1.1 : 1.6, 2.4, { x: -1.3 });
    b.cover(back);
    b.way(back, 0.9);
    const roof = b.raise("leaf", [2.7, 0.6, 3.6], { x: 1, foot: 1.12 });
    for (const x of [0.35, 1.65]) b.ground("stilt", x, 1.1, { sym: 1, size: 2, dials: [-0.3, 0.32] });
    b.put("horns", roof, { t: 0.5, angle: 90, size: 0.8 });
    b.ground("bench", 1.3, 0.55, { size: 1.1 });
    b.ground("woodpile", 1, -1.9, { size: 0.9 });
    b.ground("rack", -0.9, 2.1, { size: 0.8 });
  },
  watch(b) {
    const high = 2.05;
    const floor = onPosts(b, 2.4, 2.4, high);
    for (const s of [-1, 1]) b.atop("stilt", floor, s * 0.75, 0.75, { size: 1.9, dials: [-0.4, 0.3], sym: 1 });
    b.raise(["leaf", "cone"].includes(b.look.top) ? b.look.top : "cone", [2.7, 1, 2.7], { foot: high + 1.2 });
    const nest = b.room(1.3, b.look.block === "round" ? 0.8 : 1.1, 1.3, { x: -0.1, z: 1.2, sym: 0 });
    b.cover(nest);
    b.way(nest, 0.7);
    b.ground("ladder", 1.4, 0, { size: 1.05, dials: [0, 0.35] });
    b.ground("beacon", -1.5, -1.3, { size: 1.05 });
  },
  temple(b) {
    for (let k = 0; k < 4; k++) {
      const a = 0.62 + k * 0.66;
      b.ground("stones", Math.cos(a) * 2.9, Math.sin(a) * 2.75, { sym: 1, size: 1.05 + 0.18 * k, dials: [b.rng.range(-0.4, 0.4), b.rng.range(-0.3, 0.4)] });
    }
    const house = b.room(2.5, b.look.block === "round" ? 1.2 : 1.9, 2.5, { x: -1.4 });
    const top = b.cover(house);
    b.way(house, 1.05);
    b.put("horns", top, { t: 0.96, size: 0.9 });
    b.ground("firebowl", 1.2, 0, { size: 1.3 });
    b.ground("gong", 0.4, 1.7, { size: 0.9 });
  },
});

/** Earth and stone, wood in the round. @type {Readonly<Record<string, Plan>>} */
export const EARTH = Object.freeze({
  store(b) {
    const high = 0.45;
    const floor = b.raise("drum", [3.3, 0.18, 3.2], { foot: high });
    for (const x of [-1.05, 1.05]) b.ground("stilt", x, 1.05, { sym: 1, size: 1.1 });
    const bin = b.room(2.5, 1.5, 2.4, { foot: high + 0.15, on: floor });
    const top = b.cover(bin, { eaves: 0.8 });
    b.way(bin, 0.9);
    b.lights(bin, "side", 1.05, { kind: "slit", most: 2, size: 0.8 });
    b.rise(1.65, high + 0.14);
    if (top !== bin) b.wall("beams", bin, { angle: 0, up: 1.38, size: 0.8 });
    b.ground("baskets", 2.1, 1.6, { size: 1 });
    b.ground("pots", 1.9, -1.6, { size: 1 });
  },
  workshop(b) {
    const main = b.room(2.7, 1.45, 3.1, { x: -1 });
    b.cover(main);
    b.way(main);
    b.lights(main, "side", 0.8, { most: 1 });
    const shade = b.raise("leanto", [2.1, 0.6, 3.1], { x: 1.35, foot: 1.08 });
    b.ground("pillar", 2.2, 1.3, { sym: 1, size: 0.92 });
    b.put("beams", shade, { t: 0.98, angle: 90, size: 0.6, sym: 0 });
    // The kiln.
    const kiln = b.raise("hive", [1.35, 1.5, 1.35], { x: -0.5, z: -2.05, sym: 0 });
    b.put("chimney", kiln, { t: 1, size: 0.6, sym: 0 });
    b.ground("bench", 1.5, 0.4, { size: 1.1 });
    b.ground("woodpile", 0.5, -2.2, { size: 0.8 });
    b.ground("pots", 0.6, 2.1, { size: 1.1 });
  },
  watch(b) {
    const base = b.raise(b.round ? "round" : "batter", [2.6, 2.9, 2.6], { form: b.round ? [-0.25, 0, 0] : [0, 0, 0] });
    const deck = b.raise("drum", [2.5, 0.18, 2.5], { foot: b.topOf(base) - 0.05, on: base });
    b.rim("battlements", deck, { size: 0.9, dials: [b.round ? -0.4 : 0.3, 0], out: 0.86 });
    for (const s of [-1, 1]) b.atop("stilt", deck, s * 0.7, 0.7, { size: 1.7, dials: [0, 0.2], sym: 1 });
    b.raise(["cone", "hip", "gable", "tent"].includes(b.look.top) ? b.look.top : "cone", [2.7, 1.25, 2.7], { foot: b.topOf(deck) + 1.02, on: deck });
    b.way(base);
    b.lights(base, "front", 2.1, { kind: "slit", most: 1 });
    b.lights(base, "side", 1.8, { kind: "slit", most: 1 });
    b.ground("beacon", 1.55, 1.45, { size: 0.95 });
  },
  temple(b) {
    const low = b.raise(b.round ? "drum" : "plinth", [6.2, 0.3, 5.8], { x: -0.3 });
    const high = b.raise(b.round ? "drum" : "plinth", [4.7, 0.32, 4.4], { x: -0.7, foot: 0.28, on: low });
    const house = b.room(2.9, 1.6, 2.9, { x: -1, foot: 0.56, on: high });
    const top = b.cover(house, { eaves: 0.8 });
    b.way(house, 1.15);
    b.lights(house, "side", 1, { most: 1 });
    b.put("horns", top, { t: 0.95, angle: 90, size: 1 });
    b.rise(2.75, 0.32, 0.5);
    b.atop("altar", low, 2.35, 2, { size: 1, sym: 1 });
    b.ground("stones", 3.2, 2.7, { sym: 1, size: 1 });
  },
});

/** Sawn wood, brick, metal and the wheel. @type {Readonly<Record<string, Plan>>} */
export const FORGE = Object.freeze({
  store(b) {
    // A barn: wide doors, a loft, and a beam to haul up to it.
    const main = b.square(4, 1.9, 3.1, { x: -0.3 });
    const roof = b.cover(main, { kind: b.look.top === "deck" ? "barrel" : b.look.top === "hat" || b.look.top === "tent" ? "gable" : b.look.top, tall: 1.8 });
    b.way(main, 1.35, "doubledoor");
    b.lights(main, "side", 1.15, { kind: "slit", most: 3 });
    b.wall("hoist", main, { angle: 0, up: 1.75, size: 0.95 });
    b.ground("barrels", 2.15, 1.55, { size: 1 });
    b.ground("cart", 1.9, -1.75, { size: 0.9 });
  },
  workshop(b) {
    const main = b.square(3.1, 1.7, 3.3, { x: -1.1 });
    const roof = b.cover(main);
    b.way(main, 1.1, "doubledoor");
    b.lights(main, "side", 0.95, { most: 2 });
    b.put("chimney", roof, { t: 0.25, angle: 62, size: 1.35, sym: 0, dials: [0.5, 0.3] });
    b.raise("leanto", [2.1, 0.6, 3.3], { x: 1.4, foot: 1.18 });
    b.ground("pillar", 2.3, 1.45, { sym: 1, size: 1 });
    b.ground("anvil", 1.4, 0.7, { size: 1.1 });
    b.ground("firebowl", 1.2, -0.75, { size: 0.9 });
    b.ground("woodpile", -0.9, 2.2, { size: 0.9 });
    b.ground("barrels", 2.4, 2.2, { size: 0.8 });
  },
  watch(b) {
    const shaft = b.raise(b.round ? "turret" : "tower", [2.1, 4.2, 2.1]);
    const top = b.raise(b.round ? "round" : "jetty", [2.3, 1.25, 2.3], { foot: b.topOf(shaft) - 0.05, on: shaft });
    b.cover(top, { kind: b.round ? "cone" : "pyramid", tall: 1.6 });
    b.lights(top, "front", 0.72, { kind: "window", most: 1 });
    b.lights(top, "side", 0.72, { kind: "window", most: 1 });
    b.way(shaft);
    b.lights(shaft, "front", 2.7, { kind: "slit", most: 1 });
    b.lights(shaft, "side", 1.9, { kind: "slit", most: 1 });
    b.wall("shield", shaft, { angle: 0, up: 3.5, size: 0.9 });
    b.ground("beacon", 1.5, 1.45, { size: 1 });
  },
  temple(b) {
    const floor = b.raise("plinth", [6.6, 0.42, 5], { x: -0.1 });
    const house = b.room(3.7, 2.1, 3.3, { x: -1, foot: 0.4, on: floor });
    let roof;
    if (b.round) {
      roof = b.cover(house, { eaves: 1.2 });
      for (const [x, z] of [[1.55, 0.75], [1.05, 1.95]]) b.atop("pillar", floor, x, z, { size: 1.6, dials: [0, 0.1] });
    } else {
      roof = b.raise("gable", [5.9, 1.5, 4.5], { x: -0.1, foot: 2.42, on: house });
      for (const z of [0.62, 1.75]) b.atop("pillar", floor, 2.45, z, { size: 1.75, dials: [-0.2, -0.02] });
    }
    b.way(house, 1.2, "doubledoor");
    b.lights(house, "side", 1.2, { most: 2 });
    b.put("sunsign", roof, b.round ? { t: 1, size: 1 } : { t: 0.97, angle: 90, size: 1 });
    b.rise(3.05, 0.4, 0.8);
    b.ground("altar", 3.3, 2.5, { sym: 1, size: 0.9 });
  },
  school(b) {
    const main = b.room(3.1, 1.7, 3.4, { x: -1.2 });
    const roof = b.cover(main);
    b.way(main);
    b.lights(main, "side", 0.95, { most: 2 });
    b.lights(main, "front", 0.95, { skip: true });
    b.wall("booksign", main, { angle: 0, up: 1.52, size: 0.85 });
    b.crest("bell", roof, 0.5);
    // A court to sit and learn in.
    b.raise("screen", [2.7, 0.55, 0.16], { x: 1.55, z: 2.2 });
    b.ground("lectern", 1.7, 1.1, { size: 1 });
    b.ground("bush", 2.6, -1.5, { size: 0.9 });
    b.ground("tree", 0.9, -1.7, { size: 1, dials: [-0.2, 0] });
  },
  mill(b) {
    const main = b.square(3.5, 2.1, 2.9, { x: -0.6 });
    const roof = b.cover(main, { kind: b.round ? "gable" : undefined });
    b.way(main, 1.1);
    b.lights(main, "front", 1.6, { most: 2, size: 0.8, skip: true });
    b.wall("waterwheel", main, { angle: 90, up: 0.92, size: 1.35, sym: 0 });
    b.lights(main, "back", 1.1, { most: 1 });
    b.put("chimney", roof, { t: 0.2, angle: 118, size: 0.9, sym: 0 });
    b.ground("millstone", 2, -1.2, { size: 1 });
    b.ground("barrels", 1.9, 1.5, { size: 0.8 });
  },
});
