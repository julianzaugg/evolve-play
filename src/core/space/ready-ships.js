// @ts-check
// Ships that are ready to fly, and to take apart in the yard. Each is written as it would be built by hand, so
// it is made of nothing a player cannot use. Pure.

import { Builder } from "../build/builder.js";
import { shipPart } from "./ship-parts.js";

/** @typedef {import("./ship.js").ShipDesign} ShipDesign */
/** @typedef {import("./ship.js").ShipPaint} ShipPaint */

/** @param {string} key @param {string} name @param {string} note @param {ShipPaint} paint @param {(b: Builder) => void} build @returns {ShipDesign} */
function ship(key, name, note, paint, build) {
  const b = new Builder(shipPart);
  build(b);
  return Object.freeze({ key, name, note, pieces: Object.freeze(b.pieces), paint });
}

const STEEL = 0x8d97a3;
const DARK = 0x39424d;

/** @type {readonly ShipDesign[]} */
export const READY_SHIPS = Object.freeze([
  ship("wayfarer", "Wayfarer", "Lifts, tends a climate and fights a little", { main: 0xd9dcd6, second: 0xd0672c, glow: 0x57d6ff, finish: "panels" }, (b) => {
    const hull = b.solid("runner", { size: [2.7, 0.6, 1.0] });
    const spine = b.solid("shuttle", { at: [-0.42, 0.3, 0], size: [1.7, 0.5, 0.62], coat: { main: 0xd0672c } });
    b.put("canopy", hull, { t: 0.73, size: 1.05 });
    b.put("swept", hull, { t: 0.42, angle: -6, size: 1.0, dials: [0.1, 0.2], coat: { finish: "twotone" } });
    b.put("fin", spine, { t: 0.16, angle: 62, size: 0.9, dials: [0.1, 0.3] });
    b.put("jet", hull, { t: 0, angle: 0, out: 0.52, size: 1.18 });
    b.put("cannon", hull, { t: 0.8, angle: -32, size: 0.95, coat: { main: DARK } });
    b.put("eye", hull, { t: 0.76, angle: -90, size: 0.9 });
    b.put("dish", hull, { t: 0.55, angle: -90, size: 0.95 });
    b.put("tank", hull, { t: 0.3, angle: -90, size: 0.95, dials: [0.5, 0], coat: { main: STEEL } });
    b.put("crate", hull, { t: 0.3, angle: -40, size: 0.75, coat: { main: STEEL } });
    b.put("windows", hull, { t: 0.6, angle: 14, size: 0.9 });
    b.put("aerial", spine, { t: 0.42, angle: 90, size: 0.8, dials: [-0.2, 0.4] });
    b.put("vent", spine, { t: 0.62, angle: 90, size: 0.8 });
  }),
  ship("gardener", "Gardener", "Every beam and a deep hold; slow, and unarmed", { main: 0xe6dfc6, second: 0x5f9a48, glow: 0xb8ff7a, finish: "twotone" }, (b) => {
    const hull = b.solid("whale", { size: [2.7, 1.05, 1.15] });
    b.put("bridge", hull, { t: 0.8, angle: 90, size: 0.95 });
    b.put("garden", hull, { t: 0.57, angle: 90, size: 1.3 });
    b.put("garden", hull, { t: 0.34, angle: 90, size: 0.95 });
    b.put("ray", hull, { t: 0.5, angle: 0, size: 0.95, dials: [0, 0.2], coat: { main: 0x5f9a48 } });
    b.put("ion", hull, { t: 0.24, angle: 22, size: 1.2 });
    b.put("lamp", hull, { t: 0.45, angle: 32, size: 0.6 });
    b.put("dish", hull, { t: 0.66, angle: -90, size: 1.5 });
    b.put("eye", hull, { t: 0.42, angle: -90, size: 1 });
    b.put("coil", hull, { t: 0.86, angle: -90, size: 0.95 });
    b.put("tank", hull, { t: 0.68, angle: -14, size: 1.05, coat: { main: STEEL } });
    b.put("porthole", hull, { t: 0.83, angle: 14, size: 0.9 });
    b.put("fin", hull, { t: 0.1, angle: 90, size: 1.0, dials: [0.1, 0.3], coat: { main: 0x5f9a48 } });
    b.put("lamp", hull, { t: 0.97, angle: 90, size: 0.7 });
  }),
  ship("warden", "Warden", "Every weapon, and plating; short legs and a small hold", { main: 0x59616b, second: 0xb3262c, glow: 0xff7a3c, finish: "plates" }, (b) => {
    const hull = b.solid("plate", { size: [2.7, 0.46, 1.8] });
    const spine = b.solid("runner", { at: [-0.2, 0.18, 0], size: [2.1, 0.5, 0.62], coat: { main: 0x4a515a } });
    b.put("visor", spine, { t: 0.74, angle: 90, size: 0.85 });
    b.put("plating", hull, { t: 0.42, angle: 30, size: 0.95, coat: { main: 0xb3262c } });
    b.put("scales", hull, { t: 0.66, angle: 32, size: 0.8 });
    b.put("delta", hull, { t: 0.16, angle: 0, size: 0.85, dials: [0, 0.3] });
    b.put("fin", hull, { t: 0.1, angle: 30, size: 1, dials: [0.2, 0.4] });
    b.put("rocket", hull, { t: 0, angle: 0, out: 0.32, size: 1.05 });
    b.put("rocket", hull, { t: 0, angle: 0, out: 0.72, size: 0.85 });
    b.put("lance", hull, { t: 0.5, angle: -20, size: 1.0 });
    b.put("turret", spine, { t: 0.4, angle: 90, size: 1.05 });
    b.put("bay", hull, { t: 0.4, angle: -90, size: 1.0 });
    b.put("rack", hull, { t: 0.28, angle: -28, size: 0.8 });
    b.put("eye", hull, { t: 0.7, angle: -90, size: 0.85 });
    b.put("beacon", hull, { t: 0.86, angle: 40, size: 0.7 });
  }),
  ship("visitor", "Visitor", "Turns on the spot and lifts with ease; slow over distance", { main: 0xaeb6c2, second: 0x4a5568, glow: 0x7dff6a, finish: "metal" }, (b) => {
    const disc = b.solid("saucer", { size: [2.7, 0.66, 2.7] });
    const dome = b.solid("dome", { at: [0, 0.32, 0], size: [1.15, 0.42, 1.15], coat: { main: 0xc6cdd6 } });
    b.put("facets", dome, { t: 1, size: 1.15 });
    const neck = b.solid("bell", { at: [0, -0.42, 0], size: [0.95, 0.5, 0.95], coat: { main: 0x6b7482 } });
    b.put("hover", neck, { t: 0, size: 1.7 });
    b.put("leg", disc, { t: 0.36, angle: 36, size: 1.05, sym: 5, coat: { main: DARK } });
    b.put("lamp", disc, { t: 0.62, angle: 0, size: 0.85, sym: 5, dials: [-0.6, 0.3] });
    b.put("porthole", disc, { t: 0.62, angle: 36, size: 0.8, sym: 5 });
    b.put("eye", disc, { t: 0.36, angle: 0, size: 0.72, sym: 5 });
    b.put("hatch", dome, { t: 0.6, angle: 36, size: 0.6, sym: 5 });
  }),
  ship("courier", "Courier", "Far and fast on little; it carries and fights next to nothing", { main: 0xf2efe6, second: 0x2f6fb3, glow: 0x9d8bff, finish: "stripes" }, (b) => {
    const hull = b.solid("needle", { size: [3.3, 0.46, 0.5] });
    b.put("bubble", hull, { t: 0.62, size: 0.85, dials: [0.6, -0.2] });
    b.put("plank", hull, { t: 0.3, angle: 0, size: 0.85, dials: [0, 0.6] });
    b.put("nacelle", hull, { t: 0.24, angle: -28, size: 0.95, dials: [0.3, 0] });
    b.put("tank", hull, { t: 0.42, angle: -90, size: 0.9, dials: [0.8, 0.4], coat: { main: 0x2f6fb3 } });
    b.put("tank", hull, { t: 0.42, angle: 40, size: 0.6, dials: [0.8, 0], coat: { main: 0x2f6fb3 } });
    b.put("fin", hull, { t: 0.1, angle: 90, size: 0.95, dials: [0, 0.5] });
    b.put("eye", hull, { t: 0.6, angle: -90, size: 0.7 });
    b.put("repeater", hull, { t: 0.72, angle: 0, size: 0.6 });
    b.put("aerial", hull, { t: 0.97, angle: 90, size: 0.6 });
  }),
]);
