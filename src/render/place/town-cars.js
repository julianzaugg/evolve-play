// @ts-check
// What goes along a city's streets: vehicles of its people's own make, put together from the parts of the vehicle editor as
// everything they build is, in their colours and unarmed. Every people has a few of its own. Render-side only.

import { Rng } from "../../core/rng.js";
import { knownBy } from "../../core/vehicle/know-how.js";
import { chanceVehicle } from "../../core/vehicle/vehicle-maker.js";
import { vehiclePart } from "../../core/vehicle/vehicle-parts.js";
import { drivenModel } from "../vehicle/driven.js";

/** @typedef {import("../../core/vehicle/vehicle.js").VehicleDesign} VehicleDesign */

/** How many kinds of vehicle a people has about its streets. */
export const KINDS = 3;
/** Finishes that suit a street. */
const PAINTS = Object.freeze(["gloss", "twotone", "stripes", "clay", "panels"]);

/** One of a people's vehicles. @param {number} hue whose @param {number} age 4 of steam, 5 of engines @param {number} k which of them @returns {VehicleDesign} */
export function townCar(hue, age, k) {
  const r = new Rng(`traffic/${hue}/${age}/${k}`);
  const known = knownBy(age < 5 ? "steam" : "engines");
  const armed = (/** @type {VehicleDesign} */ d) => d.pieces.some((p) => vehiclePart(p.kind).tab === "arms" || p.kind === "plating" || p.kind === "leg" || p.kind === "track");
  // Driven by what its age drives everything with, and not by feet or the wind.
  const engines = age < 5 ? ["boiler"] : ["motor", "dynamo", "starmotor"];
  const old = (/** @type {VehicleDesign} */ d) => !d.pieces.some((p) => engines.includes(p.kind)) || d.pieces.some((p) => p.kind === "treadwheel" || p.kind.endsWith("sail") || p.kind === "lateen");
  let d = chanceVehicle(r, "land", known, { hue });
  for (let n = 0; n < 90 && (armed(d) || old(d)); n++) d = chanceVehicle(r, "land", known, { hue });
  return { ...d, pieces: d.pieces.filter((p) => vehiclePart(p.kind).tab !== "arms"), paint: { ...d.paint, finish: r.pick(PAINTS) } };
}

/** @type {Map<string, import("../vehicle/driven.js").DrivenModel>} */
const made = new Map();
/** Its model, made once. @param {number} hue @param {number} age @param {number} k */
export function townCarModel(hue, age, k) {
  const key = `${hue}|${age}|${k % KINDS}`;
  let m = made.get(key);
  if (!m) made.set(key, (m = drivenModel(townCar(hue, age, k % KINDS), 0.35)));
  return m;
}
