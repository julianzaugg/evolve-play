// @ts-check
// The hut and the hall of a people of the sea, in four ways, once it builds in stone and shell. They swim, so a way in may
// be anywhere and nothing needs steps; what they keep warm by comes out of the ground. The other kinds of building are laid
// out as on land, and made of what there is under the sea (`atSea` in undersea.js). Pure.

/** @typedef {import("./first-homes.js").Way} Way */

/** @type {Readonly<Record<"reef" | "shell" | "weed" | "rock", Way>>} */
export const SEA_WAYS = Object.freeze({
  // Rooms budded off one another, as coral grows.
  reef(b, rng, big) {
    const r = 2.3 * big;
    const main = b.raise("softroom", [r, 1.25 + 0.25 * big, r * 0.96], { form: [-0.1, 0.1, 0] });
    b.over("scallop", main, { tall: 0.8 * big + 0.25, eaves: 0.35 });
    b.door(main, "shelldoor", big > 1 ? 1.25 : 1);
    b.wall("peephole", main, { angle: 64, up: 0.95, size: 0.9 });
    b.wall("peephole", main, { angle: 112, up: 0.7, size: 0.7 });
    const bud = b.raise("barnacle", [r * 0.52, 1.15 + 0.3 * big, r * 0.52], { x: -0.28 * r, z: 0.58 * r, sym: big > 1 ? 1 : 0, on: main });
    b.wall("peephole", bud, { angle: 70, up: 0.6, size: 0.7, sym: big > 1 ? 1 : 0 });
    if (big > 1) {
      const top = b.raise("barnacle", [r * 0.4, 1.5, r * 0.4], { foot: b.topOf(1) - 0.25, x: -0.1 * r, on: 1 });
      b.put("floats", top, { t: 1, size: 1, sym: 0 });
    }
    b.ground("coralbush", r / 2 + 0.25, -0.95 * Math.min(1.5, big), { size: 0.9 });
    b.ground("seafan", rng.range(-0.6, 0), -r / 2 - 0.35, { size: 0.9 });
  },
  // A pale round wall under a whorl.
  shell(b, rng, big) {
    const r = 2.25 * big;
    const main = b.raise("round", [r, 1.1 + 0.2 * big, r], { form: [-0.12, 0, 0] });
    b.over("whorl", main, { tall: 1.75 * big + 0.1, eaves: 0.3 });
    b.door(main, "shelldoor", big > 1 ? 1.25 : 1);
    b.wall("peephole", main, { angle: 58, up: 0.8, size: 0.85 });
    b.wall("peephole", main, { angle: 120, up: 0.8, size: 0.85 });
    b.wall("glowpod", main, { angle: 28, up: 1.02, size: 0.9 });
    if (big > 1) {
      const side = b.raise("dome", [r * 0.5, 1.35, r * 0.5], { x: -0.1 * r, z: 0.6 * r, on: main });
      b.wall("peephole", side, { angle: 70, up: 0.6, size: 0.8 });
    } else if (rng.chance(0.6)) b.ground("anemone", r / 2 + 0.2, 0.95, { size: 0.9 });
  },
  // Woven, and hung from floats that hold it up in the current.
  weed(b, rng, big) {
    const r = 1.95 * big;
    const main = b.raise("sponge", [r, 1.75 * Math.min(1.35, big), r]);
    const roof = b.over("jelly", main, { tall: 0.95 * big, eaves: 0.55 });
    b.door(main, "weeddoor", big > 1 ? 1.25 : 1);
    b.wall("peephole", main, { angle: 66, up: 1.15, size: 0.8 });
    b.put("floats", roof, { t: 1, size: 0.9 * Math.min(1.4, big), sym: 0 });
    const nest = b.raise("sponge", [r * 0.55, 1.05 * Math.min(1.4, big), r * 0.55], { x: -0.35 * r, z: 0.62 * r, sym: big > 1 ? 1 : 0, on: main });
    b.over("jelly", nest, { tall: 0.5 * big, eaves: 0.3 });
    b.ground("kelp", -0.2 * r, -r / 2 - 0.5, { size: 0.95, dials: [0, rng.range(-0.3, 0.3)] });
    b.ground("kelp", r / 2 + 0.3, 1.1 * Math.min(1.6, big), { size: 0.75 });
  },
  // Blocks piled thick, with the way in at the top as well as at the foot.
  rock(b, rng, big) {
    const l = 2.6 * big;
    const main = b.raise("batter", [l, 1.35 + 0.15 * big, l * 0.92]);
    const lid = b.over("deck", main, { tall: 0.2, eaves: -0.35 });
    b.door(main, "shelldoor", big > 1 ? 1.2 : 1);
    b.wall("peephole", main, { angle: 90, up: 0.8, size: 0.75 });
    if (big > 1 || rng.chance(0.5)) {
      const up = b.raise("batter", [l * 0.5, 0.95 * Math.min(1.4, big), l * 0.48], { foot: b.topOf(lid) - 0.05, x: -0.12 * l, on: lid });
      b.over("cap", up, { tall: 0.5 * big, eaves: 0.05 });
      b.wall("peephole", up, { angle: 0, up: 0.5, size: 0.8 });
    } else b.put("skyhatch", lid, { t: 1, out: 0, size: 0.95, sym: 0 });
    if (big > 1) b.wall("buttress", main, { angle: 62, up: 0.3, size: 1.15 });
    b.ground("coralbush", -0.2 * l, l * 0.46 + 0.3, { size: 0.75 });
    b.ground("anemone", l / 2 + 0.25, -0.9, { size: 0.9 });
  },
});
