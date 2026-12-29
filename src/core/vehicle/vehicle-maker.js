// @ts-check
// A vehicle by chance, out of what its makers know: for "Surprise me", and for the other peoples, whose carts and ships
// are made by the same rules as the player's. It comes out whole, able to go, and not too heavy for its frame. Pure,
// from the seed.

import { FINISHES, hueColour } from "../build/finishes.js";
import { knows } from "./know-how.js";
import { VehicleBuilder } from "./vehicle-builder.js";
import { FRAMES, breathless, modernise, survey } from "./vehicle.js";
import { vehiclePart } from "./vehicle-parts.js";
import { readyFor } from "./ready-vehicles.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("./vehicle.js").VehicleDesign} VehicleDesign */
/** @typedef {import("./vehicle.js").FrameKey} FrameKey */
/** @typedef {import("./vehicle-parts.js").Realm} Realm */

const FIRST = ["Old", "Long", "Brave", "Red", "Iron", "Lucky", "Little", "Swift", "Grey", "Loud", "Patient", "Muddy"];
/** @type {Readonly<Record<Realm, readonly string[]>>} */
const LAST = Object.freeze({
  land: ["mule", "beetle", "anvil", "rambler", "turtle", "kettle", "badger", "hauler"],
  sea: ["heron", "otter", "dumpling", "gull", "porpoise", "tide", "marrow", "pelican"],
  deep: ["squid", "limpet", "plunge", "lamprey", "whelk", "sturgeon", "bubble", "nautilus"],
  air: ["thistle", "wasp", "kite", "feather", "swift", "moth", "cloud", "gander"],
});

/** The kinds of these its makers can build. @param {ReadonlySet<string>} known @param {string[]} kinds */
const can = (known, kinds) => kinds.filter((k) => knows(vehiclePart(k).needs, known));

/** @param {VehicleBuilder} b @param {Rng} rng @param {ReadonlySet<string>} known */
function cart(b, rng, known) {
  const late = known.has("engines");
  const kind = rng.pick(late ? ["roadster", "saloon", "omnibus", "ironside", "coach"] : ["cartbed", "wagon", "coach"]);
  const k = vehiclePart(kind);
  const car = b.solid(kind, { size: [k.usual[0] * rng.range(0.9, 1.25), k.usual[1] * rng.range(0.85, 1.1), k.usual[2] * rng.range(0.85, 1.15)], form: [rng.range(-0.15, 0.15), rng.range(-0.15, 0.15), 0] });
  const mover = rng.pick(can(known, late ? ["tyre", "tyre", "track", "ironwheel", "leg"] : ["cartwheel", "cartwheel", "ironwheel", "sledge"]));
  const n = mover === "track" || mover === "sledge" ? 1 : kind === "omnibus" && rng.chance(0.6) ? 3 : 2;
  const size = rng.range(0.9, 1.15);
  const dials = /** @type {[number, number]} */ ([rng.range(-0.7, 0.7), rng.range(-0.5, 0.6)]);
  for (let i = 0; i < n; i++) b.put(mover, car, { t: n === 1 ? 0.5 : 0.18 + (0.64 * i) / (n - 1), angle: 0, size, dials });
  const power = rng.pick(can(known, late ? ["motor", "motor", "cleanmotor", "dynamo", "jet"] : ["treadwheel", "treadwheel", "boiler", "lateen", "ribsail"]));
  const behind = rng.chance(0.5);
  if (power === "jet") b.put(power, car, { t: 0, size: 0.9 });
  else b.put(power, car, { t: behind ? 0.2 : 0.74, angle: 90, size: rng.range(0.8, 0.95) });
  b.put(rng.pick(can(known, ["bench", "wheelseat", "cab", "glasscab"])), car, { t: behind ? 0.68 : 0.3, angle: 90, size: rng.range(0.85, 1) });
  extras(b, rng, known, car, ["ballista", "catapult", "cannon", "turret", "repeater", "rack"], 0.46);
}

/** @param {VehicleBuilder} b @param {Rng} rng @param {ReadonlySet<string>} known */
function boat(b, rng, known) {
  const kind = rng.pick(known.has("steam") ? ["steamer", "cutter", "lighter", "roundship"] : ["canoe", "longboat", "roundship", "lighter"]);
  const k = vehiclePart(kind);
  const hull = b.solid(kind, { size: [k.usual[0] * rng.range(0.9, 1.15), k.usual[1] * rng.range(0.9, 1.1), k.usual[2] * rng.range(0.9, 1.1)] });
  const hullTall = b.pieces[hull].size[1];
  const how = rng.pick([...can(known, ["squaresail", "lateen", "ribsail", "screw", "paddlewheel", "waterjet"]), "oars"]);
  if (vehiclePart(how).way === "stand") b.put(how, hull, { t: rng.range(0.5, 0.62), angle: 90, size: rng.range(0.95, 1.2), dials: [rng.range(-0.3, 0.6), rng.range(-0.3, 0.4)] });
  else {
    if (how === "oars") for (const t of [0.4, 0.62]) b.put("oars", hull, { t, angle: 0, lift: 0.15 * hullTall });
    else if (how === "paddlewheel") b.put(how, hull, { t: rng.range(0.35, 0.55), angle: 12, size: rng.range(1, 1.25), dials: [rng.range(-0.6, 0.6), rng.range(-0.3, 0.5)] });
    else b.put(how, hull, { t: 0, angle: -90, out: 0.5, size: 1 });
    if (how !== "oars") b.put(rng.pick(can(known, ["boiler", "boiler", "motor", "cleanmotor", "dynamo"])), hull, { t: 0.24, angle: 90, size: 0.95 });
  }
  b.put("rudder", hull, { t: 0, size: rng.range(0.9, 1.2) });
  for (const t of [0.34, 0.74]) b.put("bench", hull, { t, angle: 90, size: 0.85 });
  if (rng.chance(0.4) && known.has("sails")) b.put("keel", hull, { t: 0.5, angle: -90 });
  if (rng.chance(0.4)) b.put("figurehead", hull, { t: 1, size: rng.range(0.8, 1.2), dials: [rng.range(-1, 1), rng.range(-0.4, 0.5)] });
  extras(b, rng, known, hull, ["ballista", "catapult", "cannon", "turret", "rack"], 0.86);
}

/** @param {VehicleBuilder} b @param {Rng} rng @param {ReadonlySet<string>} known */
function diver(b, rng, known) {
  const iron = known.has("iron");
  const kind = rng.pick(known.has("steam") ? ["cigar", "cigar", "whale", "manta", "clam"] : ["cask", "cask", "whale", "clam"]);
  const k = vehiclePart(kind);
  const hull = b.solid(kind, { size: [k.usual[0] * rng.range(0.9, 1.12), k.usual[1] * rng.range(0.9, 1.1), k.usual[2] * rng.range(0.9, 1.02)] });
  const dials = /** @type {[number, number]} */ ([rng.range(-0.4, 0.6), rng.range(-0.3, 0.5)]);
  const how = rng.pick(can(known, ["fishtail", "fishtail", "screw", "screw", "waterjet", "thruster"]).concat(known.has("steam") ? [] : ["flippers"]));
  if (how === "flippers") for (const t of [0.4, 0.7]) b.put(how, hull, { t, angle: 0, size: 0.85, dials });
  else {
    if (how === "thruster") b.put(how, hull, { t: 0.24, angle: 0, size: rng.range(0.9, 1.1), dials });
    else b.put(how, hull, { t: 0, size: rng.range(0.95, 1.2), dials });
    b.put(rng.pick(can(known, known.has("electricity") ? ["dynamo", "dynamo", "cleanmotor"] : ["crank"])), hull, { t: 0.3, angle: 90, sym: 0, size: rng.range(0.8, 0.95), lift: -0.1 });
  }
  for (const t of kind === "clam" ? [0.5] : [0.3, 0.66]) b.put(iron ? "ballasttank" : "stones", hull, { t, angle: -90, sym: 0, size: rng.range(0.95, 1.15) });
  const seat = rng.pick(can(known, ["divebell", "hatchtower", "hatchtower", "glasscab", "saddle"]));
  if (seat === "divebell") b.put(seat, hull, { t: 0.48, angle: -90, sym: 0, size: 0.95 });
  else b.put(seat, hull, { t: 0.58, angle: 90, sym: 0, size: rng.range(0.9, 1.05) });
  if (!known.has("steam") || rng.chance(0.4)) b.put("saddle", hull, { t: 0.42, angle: 48, size: 0.85 });
  b.put(rng.pick(can(known, iron ? ["airtanks", "airtanks", "airmaker"] : ["aircask"])), hull, iron ? { t: 0.46, angle: 90, sym: 0, size: 0.7 } : { t: 0.74, angle: 40, size: 0.9 });
  if (how === "fishtail" || rng.chance(0.5)) b.put("dorsal", hull, { t: 0.16, angle: 90, sym: 0, size: 0.8, dials });
  else b.put("rudder", hull, { t: 0.05, angle: 90, sym: 0, size: 0.8 });
  if (rng.chance(0.7)) b.put("planes", hull, { t: rng.pick([0.14, 0.8]), angle: 0, size: rng.range(0.85, 1.1), dials });
  if (iron && rng.chance(0.35)) b.put("ribs", hull, { t: 0.5, angle: 0, size: 1.05 });
  extras(b, rng, known, hull, ["harpoon"], 0.82);
}

/** @param {VehicleBuilder} b @param {Rng} rng @param {ReadonlySet<string>} known */
function flyer(b, rng, known) {
  const how = rng.pick(can(known, ["balloon", "gasbag", "clothwing", "twinwing", "metalwing", "rotor"]));
  const light = how === "balloon" || how === "gasbag";
  const kind = rng.pick(how === "balloon" ? ["basket", "gondola"] : light ? ["gondola", "liner"] : how === "rotor" ? ["pod"] : ["fuselage", "dart", "pod"]);
  const k = vehiclePart(kind);
  const body = b.solid(kind, { size: [k.usual[0] * rng.range(0.85, 1.1), k.usual[1] * rng.range(0.9, 1.1), k.usual[2] * rng.range(0.9, 1.1)] });
  const dials = /** @type {[number, number]} */ ([rng.range(-0.1, 0.6), rng.range(-0.3, 0.5)]);
  if (light) b.put(how, body, { t: 0.52, angle: 90, size: rng.range(1.1, 1.35), dials });
  else if (how === "rotor") b.put(how, body, { t: 0.56, angle: 90, size: rng.range(1.1, 1.3), dials });
  else b.put(how, body, { t: rng.range(0.5, 0.64), angle: 0, size: rng.range(1.05, 1.25), dials });
  b.put("bench", body, { t: how === "rotor" ? 0.84 : 0.74, angle: 90, size: 0.6 });
  if (kind !== "basket") {
    b.put("tailplane", body, { t: 0.1, angle: 90, size: 0.9 });
    b.put("tailplane", body, { t: 0.1, angle: 0, size: 0.8 });
    if (how === "metalwing" || (known.has("rockets") && !light && how !== "rotor" && rng.chance(0.3))) b.put("jet", body, { t: 0, size: 1.05 });
    else {
      const power = rng.pick(can(known, light ? ["treadwheel", "dynamo", "motor", "cleanmotor"] : ["starmotor", "motor", "cleanmotor"]));
      if (power === "starmotor" && how !== "rotor") b.put(power, body, { t: 1 });
      else if (power === "starmotor") b.put(power, body, { t: 0.36, angle: 0, size: 0.95 });
      else b.put(power, body, { t: 0.28, angle: 90, size: 0.72 });
      b.put(rng.pick(can(known, ["airscrew", "airscrew", "ductfan"])), body, light ? { t: 0.34, angle: 0, size: 0.8 } : how === "rotor" ? { t: 0, size: 0.7 } : { t: 1, size: 1.05 });
    }
  }
  // What has wings wants wheels to come down on; a rotor, skids.
  if (how === "rotor") b.put("skid", body, { t: 0.56, angle: -48, size: 1.5 });
  else if (!light) for (const [t, angle, sym] of [[0.7, -50, 1], [0.16, -90, 0]]) b.put("gear", body, { t, angle, sym, size: 1.15 });
  extras(b, rng, known, body, how === "balloon" ? [] : ["bombbay", "repeater", "ballista"], 0.4);
}

/** Something to carry, to fight with and to look at. @param {VehicleBuilder} b @param {Rng} rng @param {ReadonlySet<string>} known @param {number} on @param {string[]} arms @param {number} t where a weapon goes */
function extras(b, rng, known, on, arms, t) {
  const bear = can(known, arms);
  if (bear.length && rng.chance(0.4)) {
    const arm = rng.pick(bear);
    b.put(arm, on, { t, angle: arm === "bombbay" ? -90 : 90, size: rng.range(0.7, 0.95) });
  } else if (rng.chance(0.6)) b.put(rng.pick(can(known, ["barrels", "crate"])), on, { t: 0.06, angle: 90, size: rng.range(0.6, 0.8), sym: 0 });
  const deep = arms.includes("harpoon");
  if (rng.chance(0.4) && (!deep || known.has("iron"))) b.put(rng.pick(can(known, deep ? ["plating"] : ["hides", "plating"])), on, { t: 0.5, angle: 20, size: 0.7 });
  if (rng.chance(0.8)) b.put(rng.pick(can(known, deep ? ["lure", "searchlight", "beacon", "porthole"] : ["lantern", "pennant", "searchlight", "beacon", "aerial"])), on, { t: rng.pick([0.05, 0.95]), angle: 60, size: rng.range(0.7, 0.95), sym: rng.pick([0, 1]) });
}

/**
 * @param {Rng} rng @param {Realm} kind @param {ReadonlySet<string>} known @param {{ hue?: number }} [o] `hue` its main colour must have
 * @returns {VehicleDesign}
 */
export function chanceVehicle(rng, kind, known, { hue = rng.range(0, 360) } = {}) {
  const wooden = !known.has("steam");
  const paint = {
    main: wooden ? hueColour(rng.range(18, 38), rng.range(0.25, 0.5), rng.range(0.28, 0.5)) : hueColour(hue, rng.range(0.25, 0.7), rng.range(0.3, 0.72)),
    second: hueColour(wooden ? hue : hue + rng.pick([150, 180, 210, 35]), rng.range(0.45, 0.8), rng.range(0.32, 0.6)),
    glow: hueColour(rng.range(20, 55), 0.95, 0.68),
    finish: wooden ? "planks" : rng.pick(FINISHES.filter((f) => f.key !== "hazard")).key,
  };
  const name = `${rng.pick(FIRST)} ${rng.pick(LAST[kind])}`;
  const frames = /** @type {FrameKey[]} */ (Object.keys(FRAMES)).filter((f) => knows(FRAMES[f].needs, known));
  for (let k = 0; k < 40; k++) {
    // Nobody flies before they know how.
    if (kind === "air" && !known.has("balloons")) break;
    const b = new VehicleBuilder();
    (kind === "land" ? cart : kind === "sea" ? boat : kind === "deep" ? diver : flyer)(b, rng, known);
    for (const frame of rng.chance(0.5) ? frames : [...frames].reverse()) {
      /** @type {VehicleDesign} */
      const d = { key: "own", kind, name, note: "", frame, pieces: b.pieces, paint };
      const s = survey(d);
      if (s.complete && !breathless(d) && !s.loose.size && s.stats.uses <= s.stats.hands + 1) return d;
    }
  }
  return { ...modernise(readyFor(kind)[0], known), key: "own", name, note: "", paint };
}
