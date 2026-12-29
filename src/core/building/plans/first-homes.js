// @ts-check
// The hut and the hall of a people that builds in earth, wood and stone, in six ways. Whatever an age has no use of yet is
// changed for what it has (`inAge` in rebuild.js). Pure.

import { SEA_WAYS } from "./sea-homes.js";

/** @typedef {import("../../rng.js").Rng} Rng */
/** @typedef {import("../raiser.js").Raiser} Raiser */
/** The last four are a sea people's (sea-homes.js). @typedef {"turf" | "timber" | "round" | "stilts" | "mud" | "tent" | "reef" | "shell" | "weed" | "rock"} Style */

/** @typedef {(b: Raiser, rng: Rng, big: number) => void} Way */

/** The ways to build, by what there is and what the weather asks for: `big` is 1 for a hut and more for a hall. @type {Readonly<Record<Style, Way>>} */
export const WAYS = Object.freeze({
  ...SEA_WAYS,
  // Cold: low and thick, turf over stone, few and narrow windows.
  turf(b, rng, big) {
    const l = 2.6 * big;
    const w = 2.3 * big;
    const base = b.raise("softroom", [l, 0.85 + 0.12 * big, w], { form: [-0.12, 0, 0] });
    const roof = b.over(rng.pick(["gable", "gable", "hip"]), base, { tall: 1.05 * big + 0.35, eaves: 0.5, form: [0, 0, -0.12] });
    b.door(base, rng.pick(["door", "archdoor"]), big > 1 ? 1.15 : 1);
    b.wall("slit", base, { angle: 90, up: 0.6, sym: 1 });
    b.crown("chimney", roof, { size: 0.9, along: 0.28 });
    if (big > 1) {
      b.wall("beams", base, { angle: 0, up: 0.95, size: 1.2 });
      const porch = b.raise("softroom", [1.3, 0.9, 1.7], { x: l / 2 + 0.35, on: base });
      const hood = b.over("gable", porch, { tall: 0.9, eaves: 0.4 });
      b.door(porch, "doubledoor", 0.95);
      b.put("horns", hood, { t: 0.94, angle: 90, size: 1.1 });
    }
    b.ground("woodpile", -0.2 * l, w / 2 + 0.42, { size: 0.85 });
  },
  // Trees and weather: a frame, a jettied storey, a steep roof.
  timber(b, rng, big) {
    const l = 2.3 * big;
    const w = 2.2 * big;
    const base = b.raise("room", [l * 0.94, 1.15, w * 0.94], {});
    const upper = big > 1 || rng.chance(0.6) ? b.raise("jetty", [l * 1.05, 0.95, w * 1.05], { foot: 1.12, on: base }) : base;
    const roof = b.over("gable", upper, { tall: 1.15 * big + 0.35, eaves: 0.5 });
    b.door(base, big > 1 ? "doubledoor" : "door", big > 1 ? 0.95 : 1);
    b.wall("shutters", base, { angle: 90, up: 0.72, size: 0.85 });
    if (upper !== base) {
      b.wall(big > 1 ? "windowrow" : "window", upper, { angle: 0, up: 0.55 });
      b.wall("window", upper, { angle: 90, up: 0.55 });
      if (big > 1) b.wall("beams", upper, { angle: 90, up: 0.12, size: 1.5 });
    }
    b.put("chimney", roof, { t: 0.22, angle: 62, size: 1, sym: 0 });
    if (big > 1) {
      b.put("finial", roof, { t: 0.97, angle: 90, size: 1.1 });
      b.put("finial", roof, { t: 0.03, angle: 90, size: 1.1 });
      b.wall("lantern", base, { angle: 24, up: 0.95 });
    } else b.ground("bush", l / 2 + 0.3, w / 2 - 0.1, { size: 0.8 });
  },
  // Wet and mild: a round wall and a deep thatched cone.
  round(b, rng, big) {
    const r = 2.3 * big;
    const base = b.raise("round", [r, 1.05 + 0.15 * big, r]);
    b.over(rng.pick(["cone", "cone", "hat", "cap"]), base, { tall: 1.35 * big + 0.2, eaves: 0.75 });
    b.door(base, rng.pick(["archdoor", "rounddoor"]), big > 1 ? 1.2 : 1);
    b.wall("eyewindow", base, { angle: 62, up: 0.78, size: 0.9 });
    b.wall("eyewindow", base, { angle: 118, up: 0.78, size: 0.9 });
    b.put(big > 1 ? "smokehole" : rng.pick(["poles", "smokehole"]), 1, { t: 1, size: 0.9 * Math.min(1.4, big) });
    b.wall("band", base, { angle: 90, up: 1, size: 0.8 });
    if (big > 1) {
      const wing = b.raise("round", [r * 0.5, 1, r * 0.5], { x: -0.12 * r, z: 0.62 * r, on: base });
      b.over("cone", wing, { tall: 1.15, eaves: 0.5 });
      b.wall("eyewindow", wing, { angle: 60, up: 0.62, size: 0.8 });
    } else b.ground("pots", r / 2 + 0.2, 0.95, { size: 0.8 });
  },
  // Hot and wet: off the ground, open to the air, a high roof that sheds the rain.
  stilts(b, rng, big) {
    const high = 0.55;
    const l = 2.5 * big;
    const w = 2.3 * big;
    const floor = b.raise("plinth", [l + 0.55, 0.16, w + 0.3], { foot: high, x: 0.05 });
    const base = b.raise("room", [l * 0.8, 1.05, w * 0.86], { foot: high + 0.13, x: -0.1 * l, on: floor });
    const roof = b.over(rng.pick(["hip", "pagoda", "gable"]), base, { tall: 1.25 * big + 0.3, eaves: 0.95 });
    b.wall("flap", base, { up: 0.3, size: Math.min(1.3, b.people.door.tall), dials: [Math.max(-0.5, Math.min(1, b.people.door.wide - 0.7)), 0] });
    b.wall("window", base, { angle: 90, up: 0.62, dials: [0.6, 0.1] });
    for (const x of big > 1 ? [-0.44, 0, 0.44] : [-0.42, 0.42]) b.ground("stilt", x * l, w * 0.5, { sym: 1, size: high / 0.42 });
    b.wayUp((l + 0.55) / 2 + 0.05, high + 0.1);
    b.wall("lantern", base, { angle: 30, up: 0.85, size: 0.9 });
    if (big > 1) {
      const top = b.raise("room", [l * 0.34, 0.55, w * 0.34], { foot: b.topOf(roof) - 0.4, x: -0.1 * l, on: roof });
      b.over("pagoda", top, { tall: 0.95, eaves: 0.75 });
    } else b.put("finial", roof, { t: 1, size: 1 });
  },
  // Hot and dry: thick mud, a flat roof to sleep on, small windows, shade by the door.
  mud(b, rng, big) {
    const l = 2.5 * big;
    const w = 2.4 * big;
    const base = b.raise(rng.pick(["softroom", "batter"]), [l, 1.25 + 0.1 * big, w]);
    b.over("deck", base, { tall: 0.2, eaves: 0.04 });
    b.door(base, "archdoor", big > 1 ? 1.2 : 1);
    b.wall("window", base, { angle: 90, up: 0.8, size: 0.62 });
    if (big > 1 || rng.chance(0.65)) {
      const up = b.raise(rng.pick(["softroom", "dome", "softroom"]), [l * 0.5, big > 1 ? 1.35 : 0.95, w * 0.52], { foot: b.topOf(1), x: -0.18 * l, on: 1 });
      b.wall("archwindow", up, { angle: 0, up: 0.5, size: 0.75 });
      if (big > 1) b.over("bulb", up, { tall: 1.5, eaves: -0.5 });
    }
    b.wall("beams", base, { angle: 90, up: 1.12, size: 0.95 });
    if (big > 1) {
      b.raise("batter", [1.15, 2.6, 1.15], { x: l / 2 - 0.3, z: w / 2 - 0.1, on: base });
      b.wall("slit", b.pieces.length - 1, { angle: 0, up: 1.9 });
    } else {
      b.wall("awning", base, { angle: 90, up: 1.05, size: 0.85, sym: 0 });
      b.ground("pots", l / 2 + 0.25, -0.85, { size: 0.9 });
    }
  },
  // Little to build with, and somewhere else to be next year.
  tent(b, rng, big) {
    const r = 2.9 * big;
    const tent = b.raise("tent", [r, 2.35 * Math.min(1.35, big), r]);
    b.wall("flap", tent, { up: 0.3, size: Math.min(1.35, b.people.door.tall * 1.05), dials: [Math.max(-0.5, Math.min(1, b.people.door.wide - 0.6)), 0] });
    b.put("poles", tent, { t: 1, size: 1.05 * Math.min(1.3, big) });
    if (big > 1) {
      const side = b.raise("tent", [r * 0.52, 1.9, r * 0.52], { x: -0.05 * r, z: 0.6 * r, on: tent });
      b.put("poles", side, { t: 1, size: 0.8 });
    } else b.ground("rack", rng.range(0.2, 0.7), r / 2 + 0.25, { size: 0.85 });
    b.wall("band", tent, { angle: 90, up: 0.5, size: 0.9 });
  },
});
