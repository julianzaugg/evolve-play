// @ts-check
// The player's own vehicles, kept in the browser: every one they put on the shelf, and the one of each kind their works
// build now.

import { VEHICLES, packVehicle, unpackVehicle } from "../../core/vehicle/vehicle.js";
import { Kept } from "../build-editor/shelf.js";

/** @typedef {import("../../core/vehicle/vehicle.js").VehicleDesign} VehicleDesign */
/** @typedef {Partial<Record<import("../../core/vehicle/vehicle-parts.js").Realm, VehicleDesign>>} Fleet */

export const VEHICLES_KEPT = new Kept("evolve.vehicles", packVehicle, unpackVehicle);

const KEY = "evolve.fleet";

/** What the works build now; nothing for a kind never designed. @returns {Fleet} */
export function fleetNow() {
  /** @type {Fleet} */
  const out = {};
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const kind of /** @type {(keyof Fleet)[]} */ (Object.keys(VEHICLES))) {
      try {
        if (typeof all?.[kind] === "string") out[kind] = unpackVehicle(all[kind]);
      } catch {
        // One that cannot be read is built the ready way.
      }
    }
  } catch {
    // Nothing kept, or no store.
  }
  return out;
}

/** @param {Fleet} fleet */
export function setFleetNow(fleet) {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(fleet).map(([kind, d]) => [kind, packVehicle(d)]))));
    return true;
  } catch {
    return false;
  }
}
