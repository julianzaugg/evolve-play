// @ts-check
// A ship by chance: hull, seat, engines, wings and the rest put together the way the ready ones are, so each
// comes out whole and able to fly. For "Surprise me" in the yard, and for the other peoples, each of whom
// builds in a style of its own. Pure, from the seed.

import { Builder } from "../build/builder.js";
import { FINISHES, hueColour } from "../build/finishes.js";
import { scale } from "../build/turn.js";
import { BULK, shipPart } from "./ship-parts.js";
import { survey } from "./ship.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("./ship.js").ShipDesign} ShipDesign */
/** `hue` its main colour must have, `armed` whether it must have guns, `arms` which ones, in place of those chance gives it. @typedef {{ hue?: number, armed?: boolean, arms?: import("./arms.js").ArmsStep }} ChanceOptions */

const FIRST = ["Star", "Long", "Far", "Quiet", "Bright", "Red", "Iron", "Moon", "Deep", "Wild", "Lucky", "Little", "Old", "Swift"];
const LAST = ["heron", "lantern", "beetle", "runner", "whale", "thistle", "anvil", "comet", "marrow", "kettle", "wasp", "otter", "sail", "drifter"];

/** @param {Rng} rng @param {ChanceOptions} o */
function paintOf(rng, { hue = rng.range(0, 360), armed }) {
  const pale = rng.chance(0.5);
  return {
    main: hueColour(hue, armed ? rng.range(0.45, 0.7) : rng.range(0.12, 0.6), pale ? rng.range(0.62, 0.86) : rng.range(0.28, 0.5)),
    second: hueColour(hue + rng.pick([150, 180, 210, 35, -35]), rng.range(0.45, 0.85), rng.range(0.3, 0.55)),
    glow: hueColour(rng.range(0, 360), 0.95, 0.68),
    finish: rng.pick(FINISHES.filter((f) => f.key !== "hazard")).key,
  };
}

/** One long hull and what hangs on it. @param {Builder} b @param {Rng} rng @param {boolean} armed */
function long(b, rng, armed) {
  const kind = rng.pick(["minnow", "runner", "barge", "beetle", "keel", "liner", "spade", "whale", "shuttle", "hammer", "twinkeel", "cowl"]);
  const k = shipPart(kind);
  const size = /** @type {[number, number, number]} */ ([k.usual[0] * rng.range(0.85, 1.12), k.usual[1] * rng.range(0.75, 1.1), k.usual[2] * rng.range(0.75, 1.15)]);
  const hull = b.solid(kind, { size, form: [rng.range(-0.3, 0.3), rng.range(-0.3, 0.3), rng.chance(0.4) ? rng.range(-0.3, 0.3) : 0] });
  if (rng.chance(0.45)) b.solid(rng.pick(["pill", "tear", "shuttle", "half"]), { at: [-0.12 * size[0], 0.36 * size[1], 0], size: [size[0] * 0.55, size[1] * 0.55, size[2] * 0.5], coat: { main: b.trim } });
  let pods = -1;
  if (rng.chance(0.4)) pods = b.solid(rng.pick(["pill", "minnow", "drum", "tear"]), { at: [-0.1 * size[0], -0.05, size[2] * 0.62], size: [size[0] * 0.5, 0.34, 0.36] });
  b.put(rng.pick(["bubble", "canopy", "bridge", "visor", "facets", "tower"]), hull, { t: rng.range(0.66, 0.78), size: rng.range(0.8, 1.05), dials: [rng.range(-0.4, 0.5), rng.range(-0.4, 0.4)] });
  const engine = rng.pick(["rocket", "ion", "jet", "cluster", "greatbell", "nacelle"]);
  if (pods >= 0) b.put(engine, pods, { t: 0, size: rng.range(0.7, 0.85) });
  if (pods < 0 || rng.chance(0.4)) {
    if (rng.chance(0.5)) b.put(engine, hull, { t: 0, size: rng.range(1, 1.25) });
    else b.put(engine, hull, { t: 0, angle: 0, out: 0.55, size: rng.range(0.85, 1.05) });
  }
  const wing = rng.pick(["swept", "delta", "plank", "gull", "ray", "sunwing", "ringwing"]);
  b.put(wing, pods >= 0 && rng.chance(0.4) ? pods : hull, { t: rng.range(0.32, 0.5), angle: rng.range(-15, 20), size: rng.range(0.8, 1.1), dials: [rng.range(-0.4, 0.5), rng.range(-0.3, 0.8)] });
  if (rng.chance(0.75)) b.put(rng.chance(0.7) ? "fin" : "ray", hull, { t: rng.range(0.1, 0.2), angle: rng.chance(0.5) ? 90 : rng.range(50, 70), size: rng.range(0.8, 1.2), dials: [rng.range(-0.3, 0.5), rng.range(0, 0.8)] });
  if (rng.chance(0.75) || armed) b.put(rng.pick(["repeater", "cannon", "lance", "stinger", "rack"]), hull, { t: rng.range(0.6, 0.75), angle: rng.range(-40, -15), size: rng.range(0.75, 1) });
  b.put("eye", hull, { t: rng.range(0.45, 0.62), angle: -90, size: rng.range(0.8, 1.15) });
  if (rng.chance(0.6)) b.put(rng.pick(["dish", "coil"]), hull, { t: rng.range(0.74, 0.8), angle: -90, size: rng.range(0.7, 0.95) });
  if (rng.chance(0.6)) b.put(rng.pick(["crate", "garden", "tank", "drums"]), hull, { t: rng.range(0.25, 0.4), angle: rng.chance(0.5) ? -90 : 90, size: rng.range(0.7, 0.95) });
  if (rng.chance(0.4)) b.put(rng.pick(["plating", "scales"]), hull, { t: rng.range(0.4, 0.6), angle: rng.range(15, 40), size: rng.range(0.7, 0.95) });
  b.put(rng.pick(["windows", "porthole", "beacon", "pipe"]), hull, { t: rng.range(0.4, 0.55), angle: rng.range(5, 25), size: rng.range(0.7, 0.95) });
  if (rng.chance(0.7)) b.put(rng.pick(["aerial", "radar", "vent", "crest", "horn"]), hull, { t: rng.range(0.2, 0.35), angle: 90, size: rng.range(0.7, 1) });
}

/** A round one, everything in rings. @param {Builder} b @param {Rng} rng @param {boolean} armed */
function round(b, rng, armed) {
  const n = rng.pick([3, 4, 5, 6]);
  const kind = rng.pick(["saucer", "lens", "disc", "wheel"]);
  const wide = rng.range(2.1, 2.7);
  const tall = rng.range(0.38, 0.62);
  const disc = b.solid(kind, { size: [wide, tall, wide] });
  const top = b.solid(rng.pick(["dome", "ball", "bell"]), { at: [0, tall * 0.5, 0], size: [1, 0.55, 1], coat: { main: b.trim } });
  b.put(rng.pick(["bubble", "facets", "tower"]), top, { t: 1, size: 0.9 });
  const foot = b.solid(rng.pick(["bell", "urn", "column"]), { at: [0, -tall * 0.6, 0], size: [0.9, 0.55, 0.9] });
  b.put(rng.pick(["hover", "greatbell", "cluster"]), foot, { t: 0, size: rng.range(1.15, 1.5) });
  const half = 180 / n;
  b.put(rng.pick(["leg", "coil", "eye"]), disc, { t: 0.3, angle: half, size: 0.9, sym: n });
  b.put(rng.pick(["lamp", "porthole", "beacon", "horn"]), disc, { t: 0.68, angle: 0, size: 0.8, sym: n });
  if (rng.chance(0.6)) b.put(rng.pick(["ion", "jet", "ray", "ringwing"]), disc, { t: 0.5, angle: half, size: 0.7, sym: n });
  if (rng.chance(0.5) || armed) b.put(rng.pick(["turret", "repeater", "stinger"]), disc, { t: 0.7, angle: half, size: 0.65, sym: n });
}

/**
 * Arm a whole ship: its gun gives way to another in the same place, and more is put on where it holds. The rest
 * of it stays as it is, so a people's ships are known by their shape however they are armed.
 * @param {Builder} b @param {import("./arms.js").ArmsStep} arms
 */
function arm(b, arms) {
  const at = b.pieces.findIndex((p) => shipPart(p.kind).tab === "guns");
  const gun = b.pieces[at];
  const k = shipPart(arms.main);
  // Many in a ring are each smaller, so that they weigh and give about as much as a pair.
  const share = arms.size * Math.pow(2 / Math.max(2, gun.sym), 1 / BULK);
  b.pieces[at] = { ...gun, kind: arms.main, size: scale(k.usual, share) };
  const ring = gun.sym > 1;
  for (const kind of arms.more) {
    const places = ring ? [[0.7, 90 / gun.sym], [0.66, 45 / gun.sym], [0.4, 0]] : [[0.5, 35], [0.4, 55], [0.35, 20], [0.55, 70], [0.6, -10]];
    for (const [t, angle] of places) {
      b.put(kind, gun.on, { t, angle, size: 0.95 * share, sym: ring ? gun.sym : 1 });
      const { loose } = survey({ key: "own", name: "", note: "", pieces: [...b.pieces], paint: { main: 0, second: 0, glow: 0, finish: "" } });
      if (!loose.size) break;
      b.pieces.pop();
    }
  }
}

/**
 * @param {Rng} rng
 * @param {ChanceOptions} [o]
 * @returns {ShipDesign}
 */
export function chanceShip(rng, o = {}) {
  const paint = paintOf(rng, o);
  const name = `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
  for (let k = 0; ; k++) {
    const b = new Builder(shipPart);
    b.trim = paint.second;
    (rng.chance(0.25) ? round : long)(b, rng, !!o.armed);
    /** @type {ShipDesign} */
    const d = { key: "own", name, note: "", pieces: b.pieces, paint };
    const { complete, loose } = survey(d);
    if ((!complete || loose.size) && k <= 12) continue;
    if (!o.arms) return d;
    arm(b, o.arms);
    return { ...d, pieces: b.pieces };
  }
}
