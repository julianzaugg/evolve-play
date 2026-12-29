// @ts-check
// Vehicles that are ready to build, for every age and wherever one may go, so nobody has to design one. Each is put
// together as it would be by hand. Pure.

import { VehicleBuilder } from "./vehicle-builder.js";
import { vehiclePart } from "./vehicle-parts.js";

/** @typedef {import("./vehicle.js").VehicleDesign} VehicleDesign */
/** @typedef {import("./vehicle-parts.js").Realm} Realm */

const WOOD = 0x8a5f3a;
const DARKWOOD = 0x5a3a24;
const CANVAS = 0xe9dfc4;
const STEEL = 0x8d97a3;
const DARK = 0x3a4048;

/**
 * @param {Realm} kind @param {string} key @param {string} name @param {string} note @param {import("./vehicle.js").FrameKey} frame
 * @param {[number, number, number, string]} paint main, second, lights and finish @param {(b: VehicleBuilder) => void} build
 * @returns {VehicleDesign}
 */
function vehicle(kind, key, name, note, frame, [main, second, glow, finish], build) {
  const b = new VehicleBuilder();
  build(b);
  return Object.freeze({ key, kind, name, note, frame, pieces: Object.freeze(b.pieces), paint: Object.freeze({ main, second, glow, finish }) });
}

/** Landing wheels just long enough to reach a level under a flyer. @param {VehicleBuilder} b @param {number} on @param {number} ground @param {Parameters<VehicleBuilder["put"]>[2]} o */
function stand(b, on, ground, o) {
  const id = b.put("gear", on, o);
  const p = b.pieces[id];
  // Its first dial makes it longer by up to a third.
  const s = (p.at[1] - ground) / ((vehiclePart("gear").box?.[1] ?? 1) + 0.18 * Math.max(0, p.form[0]));
  b.pieces[id] = { ...p, size: [s, s, s] };
}

/** @type {readonly VehicleDesign[]} */
export const READY_VEHICLES = Object.freeze([
  // On land.
  vehicle("land", "handcart", "Treadle cart", "Goods and no fuel; slow", "timber", [WOOD, 0xb5482f, 0xffc35a, "planks"], (b) => {
    const bed = b.solid("cartbed", { size: [2.7, 0.55, 1.35] });
    b.put("cartwheel", bed, { t: 0.2, angle: 0 });
    b.put("cartwheel", bed, { t: 0.82, angle: 0 });
    b.put("treadwheel", bed, { t: 0.36, angle: 90, size: 0.95 });
    b.put("bench", bed, { t: 0.76, angle: 90, size: 0.95 });
    b.put("barrels", bed, { t: 0.1, angle: 90, size: 0.85, sym: 0 });
    b.put("lantern", bed, { t: 0.96, angle: 40, size: 0.9 });
  }),
  vehicle("land", "landyacht", "Land yacht", "Fast before the wind, and empty", "timber", [0x3f8f8a, CANVAS, 0xffd98a, "planks"], (b) => {
    const hull = b.solid("canoe", { size: [4, 0.6, 1] });
    b.put("cartwheel", hull, { t: 0.24, angle: 0, size: 0.95 });
    b.put("cartwheel", hull, { t: 0.78, angle: 0, size: 0.95 });
    b.put("lateen", hull, { t: 0.62, angle: 90, coat: { main: CANVAS, second: 0xb5482f } });
    b.put("wheelseat", hull, { t: 0.3, angle: 90 });
    b.put("pennant", hull, { t: 0.08, angle: 90, size: 0.8, coat: { main: 0xb5482f } });
  }),
  vehicle("land", "stormcart", "Storm cart", "Breaks walls; slow, and helpless in the open", "timber", [DARKWOOD, 0x8f2f28, 0xffb347, "planks"], (b) => {
    const bed = b.solid("wagon", { size: [3.4, 0.7, 1.5] });
    b.put("cartwheel", bed, { t: 0.18, angle: 0, size: 1.05 });
    b.put("cartwheel", bed, { t: 0.82, angle: 0, size: 1.05 });
    b.put("catapult", bed, { t: 0.36, angle: 90, size: 1.05 });
    b.put("treadwheel", bed, { t: 0.68, angle: 90, size: 0.85 });
    b.put("bench", bed, { t: 0.92, angle: 90, size: 0.9 });
    b.put("hides", bed, { t: 0.5, angle: 0, size: 1.1, coat: { main: 0xa8794a } });
    b.put("ram", bed, { t: 1, size: 0.8 });
  }),
  vehicle("land", "tractor", "Steam hauler", "Heavy loads on bad ground; thirsty", "iron", [0x2f5d3a, 0xc9a13b, 0xffa04a, "plates"], (b) => {
    const boiler = b.solid("drum", { at: [0.75, 0.25, 0], size: [1.9, 0.85, 0.85] });
    const bed = b.solid("softbox", { at: [-0.5, 0, 0], size: [3, 0.45, 1.2], coat: { main: 0x24282c } });
    b.put("ironwheel", bed, { t: 0.28, angle: 0, size: 1.3 });
    b.put("ironwheel", bed, { t: 0.92, angle: 0, size: 0.75 });
    b.put("funnel", boiler, { t: 0.82, angle: 90, size: 1.05, coat: { main: 0x24282c, second: 0xc9a13b } });
    b.put("boiler", bed, { t: 0.62, angle: 90, size: 0.95 });
    b.put("cab", bed, { t: 0.3, angle: 90, size: 1.05 });
    b.put("crate", bed, { t: 0.06, angle: 90, size: 0.85, sym: 0 });
    b.put("tanks", bed, { t: 0.55, angle: -90, size: 0.8 });
    b.put("lantern", boiler, { t: 0.99, angle: 90, size: 0.8 });
  }),
  vehicle("land", "runabout", "Runabout", "Fast on a road, and little else", "steel", [0xc23b2c, 0xf2ead8, 0xfff0b8, "gloss"], (b) => {
    const car = b.solid("roadster", { size: [3.3, 0.72, 1.4] });
    for (const t of [0.17, 0.83]) b.put("tyre", car, { t, angle: 0, size: 1.05 });
    b.put("motor", car, { t: 0.8, angle: 90, size: 0.72 });
    b.put("glasscab", car, { t: 0.42, angle: 90, size: 0.95, dials: [-0.4, 0.7] });
    b.put("searchlight", car, { t: 0.95, angle: 45, size: 0.9 });
    b.put("bumper", car, { t: 1 });
    b.put("bumper", car, { t: 0 });
    for (const t of [0.17, 0.83]) b.put("mudguard", car, { t, angle: 0, size: 1.05, lift: 0.1 });
    b.put("tanks", car, { t: 0.1, angle: 90, size: 0.6 });
  }),
  vehicle("land", "crawler", "Ironclad crawler", "Guns and plate over any ground; slow and dear", "steel", [0x6a7350, 0x3d4433, 0xffd27a, "camo"], (b) => {
    const hull = b.solid("ironside", { size: [3.6, 0.8, 1.6] });
    b.put("track", hull, { t: 0.5, angle: 0, size: 1.15 });
    b.put("turret", hull, { t: 0.62, angle: 90, size: 1.15 });
    b.put("motor", hull, { t: 0.16, angle: 90, size: 0.85 });
    b.put("cupola", hull, { t: 0.36, angle: 62, size: 0.85 });
    b.put("plating", hull, { t: 0.88, angle: 90, size: 0.95 });
    b.put("aerial", hull, { t: 0.14, angle: 60, size: 0.9, sym: 0 });
  }),
  vehicle("land", "strider", "Strider", "Walks where nothing rolls; much metal", "alloy", [0xe8e4d8, 0xd9782d, 0x7fe0ff, "panels"], (b) => {
    const pod = b.solid("pod", { size: [2.7, 1.05, 1.35], form: [0, 0.75, 0] });
    b.put("leg", pod, { t: 0.24, angle: 0, size: 1.2 });
    b.put("leg", pod, { t: 0.76, angle: 0, size: 1.2 });
    b.put("glasscab", pod, { t: 0.74, angle: 90, size: 0.9, lift: -0.13 });
    b.put("cleanmotor", pod, { t: 0.26, angle: 90, size: 0.85 });
    b.put("searchlight", pod, { t: 0.93, angle: -20, size: 0.7 });
    b.put("aerial", pod, { t: 0.06, angle: 60, size: 0.8, sym: 0 });
  }),
  vehicle("land", "chariot", "Chariot", "Quick, and little else than quick", "timber", [WOOD, 0xb5482f, 0xffc35a, "planks"], (b) => {
    const bed = b.solid("cartbed", { size: [1.9, 0.75, 1.25] });
    b.put("cartwheel", bed, { t: 0.3, angle: 0, size: 1.15 });
    b.put("treadwheel", bed, { t: 0.3, angle: 90, size: 0.8 });
    b.put("bench", bed, { t: 0.72, angle: 90, size: 0.85 });
    b.put("ram", bed, { t: 1, size: 0.7 });
    b.put("shields", bed, { t: 0.62, angle: 0, size: 0.8 });
    b.put("pennant", bed, { t: 0.06, angle: 90, size: 0.9 });
  }),
  vehicle("land", "steamcar", "Armoured car", "Plate on wheels, behind a boiler", "iron", [0x55606a, 0xc9a13b, 0xffc27a, "plates"], (b) => {
    const hull = b.solid("ironside", { size: [3, 0.9, 1.4] });
    b.put("ironwheel", hull, { t: 0.2, angle: 0, size: 1 });
    b.put("ironwheel", hull, { t: 0.8, angle: 0, size: 1 });
    b.put("boiler", hull, { t: 0.2, angle: 90, size: 0.85 });
    b.put("cupola", hull, { t: 0.5, angle: 90, size: 0.95 });
    b.put("cannon", hull, { t: 0.8, angle: 90, size: 0.75 });
    b.put("plating", hull, { t: 0.55, angle: 20, size: 0.8 });
    b.put("lantern", hull, { t: 0.97, angle: 60, size: 0.8 });
  }),
  vehicle("land", "fieldgun", "Field gun", "A great gun on its own wheels; slow to move", "iron", [0x3f5a44, 0xc9a13b, 0xffc27a, "plates"], (b) => {
    const bed = b.solid("cartbed", { size: [2.9, 0.42, 0.95] });
    b.put("ironwheel", bed, { t: 0.7, angle: 0, size: 1.05 });
    b.put("ironwheel", bed, { t: 0.16, angle: 0, size: 1.05 });
    b.put("cannon", bed, { t: 0.7, angle: 90, size: 1.45 });
    b.put("boiler", bed, { t: 0.14, angle: 90, size: 0.62 });
    b.put("bench", bed, { t: 0.38, angle: 90, size: 0.8 });
  }),
  vehicle("land", "howitzer", "Heavy artillery", "Reaches further than it can see; slow and dear", "steel", [0x66705a, 0x3a4048, 0xffd27a, "camo"], (b) => {
    const hull = b.solid("ironside", { size: [3.9, 0.7, 1.6] });
    b.put("track", hull, { t: 0.5, angle: 0, size: 1.1 });
    b.put("cannon", hull, { t: 0.56, angle: 90, size: 2 });
    b.put("cupola", hull, { t: 0.2, angle: 90, size: 0.85 });
    b.put("motor", hull, { t: 0.05, angle: 90, size: 0.7 });
    b.put("crate", hull, { t: 0.34, angle: 55, size: 0.6, sym: 0 });
  }),

  // At sea.
  vehicle("sea", "outrigger", "Outrigger", "Two at the oars, and steady", "timber", [WOOD, 0xd8a23b, 0xffc35a, "planks"], (b) => {
    const hull = b.solid("canoe", { size: [4.8, 0.62, 0.95] });
    b.put("bench", hull, { t: 0.36, angle: 90, size: 0.85 });
    b.put("bench", hull, { t: 0.58, angle: 90, size: 0.85 });
    b.put("oars", hull, { t: 0.42, angle: 0, lift: 0.2, size: 0.95 });
    b.put("outrigger", hull, { t: 0.55, angle: 0, lift: 0.24, size: 1.1, sym: 0 });
    b.put("barrels", hull, { t: 0.74, angle: 90, size: 0.7 });
    b.put("figurehead", hull, { t: 1, size: 0.8 });
  }),
  vehicle("sea", "longship", "Longship", "Oars and a sail; carries warriors", "timber", [DARKWOOD, 0xb0302a, 0xffb347, "planks"], (b) => {
    const hull = b.solid("longboat", { size: [7.4, 1.05, 1.7] });
    b.put("squaresail", hull, { t: 0.52, angle: 90, size: 1.1, coat: { main: CANVAS, second: 0xb0302a, finish: "stripes" } });
    b.put("oars", hull, { t: 0.36, angle: 0, lift: 0.28, size: 1.1 });
    b.put("oars", hull, { t: 0.66, angle: 0, lift: 0.28, size: 1.1 });
    for (const t of [0.28, 0.42, 0.63]) b.put("bench", hull, { t, angle: 90, size: 1 });
    b.put("shields", hull, { t: 0.5, angle: 0, lift: 0.42, size: 1.35 });
    b.put("figurehead", hull, { t: 1, size: 1.3 });
    b.put("rudder", hull, { t: 0.05, angle: 180, size: 1, sym: 0 });
    b.put("ballista", hull, { t: 0.78, angle: 90, size: 0.85 });
  }),
  vehicle("sea", "merchant", "Merchantman", "A deep hold under sail; slow to turn, and needs no fuel", "timber", [0x9a6b3f, 0x2f5f8a, 0xffd98a, "planks"], (b) => {
    const hull = b.solid("roundship", { size: [6.2, 1.6, 2.2] });
    const castle = b.solid("box", { at: [-2.25, 0.98, 0], size: [1.4, 0.8, 1.55], coat: { main: 0x2f5f8a } });
    b.put("squaresail", hull, { t: 0.56, angle: 90, size: 1.35, coat: { main: CANVAS, second: DARKWOOD } });
    b.put("lateen", castle, { t: 0.3, angle: 90, size: 0.85, coat: { main: CANVAS, second: DARKWOOD } });
    b.put("wheelseat", castle, { t: 0.75, angle: 90, size: 0.95 });
    b.put("barrels", hull, { t: 0.36, angle: 90, size: 1.1 });
    b.put("barrels", hull, { t: 0.74, angle: 90, size: 1.1 });
    b.put("bench", hull, { t: 0.85, angle: 90, size: 0.9 });
    b.put("keel", hull, { t: 0.5, angle: -90, size: 1.3 });
    b.put("rudder", hull, { t: 0, size: 1.3 });
    b.put("lantern", castle, { t: 0.02, angle: 60, size: 1 });
    b.put("anchor", hull, { t: 0.86, angle: 4, size: 1 });
  }),
  vehicle("sea", "paddler", "Paddle steamer", "Goods and people against any wind; thirsty", "iron", [0xf0ebdc, 0x9b2f2a, 0xffd27a, "clay"], (b) => {
    const hull = b.solid("steamer", { size: [7.8, 1.2, 1.7], coat: { main: 0x2b3038, second: 0x9b2f2a } });
    const deck = b.solid("softbox", { at: [-0.5, 1, 0], size: [4.4, 0.7, 1.25] });
    b.put("paddlewheel", hull, { t: 0.48, angle: 12, size: 1.25, coat: { main: 0x9b2f2a, second: 0xf0ebdc } });
    b.put("wheelhouse", deck, { t: 0.9, angle: 90, size: 0.95 });
    b.put("boiler", deck, { t: 0.42, angle: 90, size: 0.95 });
    b.put("funnel", deck, { t: 0.66, angle: 90, size: 1.25, coat: { main: 0x24282c, second: 0x9b2f2a } });
    b.put("crate", hull, { t: 0.85, angle: 90, size: 1 });
    b.put("tanks", hull, { t: 0.1, angle: 90, size: 1 });
    b.put("windows", deck, { t: 0.5, angle: 0, size: 1.6 });
    b.put("rudder", hull, { t: 0, size: 1 });
    b.put("anchor", hull, { t: 0.9, angle: 4, size: 0.9 });
  }),
  vehicle("sea", "gunboat", "Gunboat", "Harm and plate; a small hold", "steel", [0x7d8a94, 0x46525c, 0xffe08a, "plates"], (b) => {
    const hull = b.solid("steamer", { size: [7.2, 1.2, 1.7] });
    const tower = b.solid("softbox", { at: [-0.5, 1.05, 0], size: [1.9, 0.8, 1.1] });
    b.put("screw", hull, { t: 0, angle: -90, out: 0.62, size: 1 });
    b.put("rudder", hull, { t: 0, size: 0.9 });
    b.put("wheelhouse", tower, { t: 0.7, angle: 90, size: 0.85 });
    b.put("motor", hull, { t: 0.22, angle: 90, size: 1 });
    b.put("turret", hull, { t: 0.76, angle: 90, size: 1.05 });
    b.put("funnel", tower, { t: 0.2, angle: 90, size: 0.9, coat: { main: 0x46525c } });
    b.put("plating", hull, { t: 0.5, angle: 0, size: 1.05 });
    b.put("tanks", hull, { t: 0.1, angle: 90, size: 0.85 });
    b.put("aerial", tower, { t: 0.45, angle: 90, size: 1.1 });
    b.put("porthole", hull, { t: 0.7, angle: 0, size: 0.8 });
  }),
  vehicle("sea", "skimmer", "Skimmer", "Very fast on a calm sea, and only there", "alloy", [0xf4f1e8, 0x1f8fb0, 0x8ff0ff, "stripes"], (b) => {
    const hull = b.solid("cutter", { size: [5, 0.95, 1.6] });
    b.put("glasscab", hull, { t: 0.6, angle: 90, size: 1.2 });
    b.put("foil", hull, { t: 0.24, angle: -90, size: 1.05 });
    b.put("foil", hull, { t: 0.72, angle: -90, size: 1.05 });
    b.put("waterjet", hull, { t: 0, angle: -90, out: 0.5, size: 1 });
    b.put("cleanmotor", hull, { t: 0.22, angle: 90, size: 1 });
    b.put("beacon", hull, { t: 0.86, angle: 90, size: 0.8 });
  }),

  // Under the sea.
  vehicle("deep", "divecask", "Diving cask", "Down among the reefs by flipper, on what breath a cask holds", "timber", [WOOD, 0xd8a23b, 0xffd98a, "planks"], (b) => {
    const cask = b.solid("cask", { size: [3.1, 1.45, 1.45] });
    b.put("flippers", cask, { t: 0.62, angle: 0 });
    b.put("divebell", cask, { t: 0.52, angle: -90, sym: 0 });
    b.put("stones", cask, { t: 0.16, angle: -90, sym: 0, size: 0.9 });
    b.put("stones", cask, { t: 0.86, angle: -90, sym: 0, size: 0.9 });
    b.put("aircask", cask, { t: 0.42, angle: 48, size: 1 });
    b.put("rudder", cask, { t: 0, size: 1.1 });
    b.put("lure", cask, { t: 0.92, angle: 90, sym: 0 });
  }),
  vehicle("deep", "crankfish", "Crank fish", "One turns the tail, another holds the harpoon", "timber", [0x3f7d78, 0xe0a24a, 0xffd98a, "scales"], (b) => {
    const fish = b.solid("whale", { size: [4.6, 1.5, 1.45] });
    b.put("fishtail", fish, { t: 0, size: 1.1 });
    b.put("planes", fish, { t: 0.66, angle: -8 });
    b.put("dorsal", fish, { t: 0.4, angle: 90, sym: 0 });
    b.put("crank", fish, { t: 0.56, angle: 90, sym: 0, lift: -0.12 });
    b.put("saddle", fish, { t: 0.72, angle: 90, sym: 0 });
    b.put("saddle", fish, { t: 0.42, angle: 40, size: 0.9 });
    b.put("harpoon", fish, { t: 0.92, angle: 90, sym: 0, size: 0.9 });
    b.put("stones", fish, { t: 0.56, angle: -90, sym: 0, size: 1.1 });
    b.put("aircask", fish, { t: 0.76, angle: -24, size: 0.9 });
    b.put("porthole", fish, { t: 0.92, angle: 16, size: 0.9, coat: { main: 0xffffff } });
  }),
  vehicle("deep", "nautilus", "Iron nautilus", "A long way under, with a ram for whatever is in it", "steel", [0x77603f, 0xc9a13b, 0xffd27a, "plates"], (b) => {
    const hull = b.solid("cigar", { size: [7.2, 1.45, 1.45] });
    b.put("screw", hull, { t: 0, size: 1.15 });
    b.put("planes", hull, { t: 0.12, angle: 0, size: 1 });
    b.put("planes", hull, { t: 0.82, angle: 0, size: 1 });
    b.put("rudder", hull, { t: 0.08, angle: 90, size: 0.9 });
    b.put("hatchtower", hull, { t: 0.62, angle: 90, sym: 0, size: 1.05 });
    b.put("dynamo", hull, { t: 0.3, angle: 90, sym: 0, size: 0.9, lift: -0.12 });
    b.put("ballasttank", hull, { t: 0.36, angle: -90, sym: 0, size: 1 });
    b.put("ballasttank", hull, { t: 0.66, angle: -90, sym: 0, size: 1 });
    b.put("ribs", hull, { t: 0.5, angle: 0, size: 1.15 });
    b.put("ram", hull, { t: 1, size: 0.9 });
    b.put("airtanks", hull, { t: 0.46, angle: 90, sym: 0, size: 0.8 });
    b.put("tanks", hull, { t: 0.2, angle: -90, sym: 0, size: 0.8 });
    b.put("searchlight", hull, { t: 0.88, angle: 90, sym: 0, size: 0.8 });
    b.put("porthole", hull, { t: 0.76, angle: 18, size: 0.9 });
  }),
  vehicle("deep", "hunter", "Night hunter", "Two torpedoes, and nobody hears it come; dear", "steel", [0x33464f, 0x8c2f2a, 0xff8a5a, "panels"], (b) => {
    const hull = b.solid("cigar", { size: [7.8, 1.4, 1.5], form: [0.15, 0, 0] });
    b.put("screw", hull, { t: 0, size: 1.2, dials: [1, 0.2] });
    for (const angle of [0, 90]) b.put("planes", hull, { t: 0.1, angle, size: 1.05 });
    b.put("rudder", hull, { t: 0.08, angle: -90, sym: 0, size: 0.8 });
    b.put("hatchtower", hull, { t: 0.62, angle: 90, sym: 0, size: 1.2, dials: [0.5, 0.3] });
    b.put("periscope", hull, { t: 0.52, angle: 90, sym: 0, size: 1.2, dials: [0.6, 0] });
    b.put("torpedo", hull, { t: 0.78, angle: 2, size: 1 });
    b.put("dynamo", hull, { t: 0.22, angle: 90, sym: 0, size: 1.05, lift: -0.12 });
    b.put("ballasttank", hull, { t: 0.32, angle: -90, sym: 0, size: 1.1 });
    b.put("ballasttank", hull, { t: 0.68, angle: -90, sym: 0, size: 1.1 });
    b.put("airmaker", hull, { t: 0.4, angle: 90, sym: 0, size: 0.75, lift: -0.1 });
    b.put("tanks", hull, { t: 0.5, angle: -90, sym: 0, size: 0.8 });
  }),
  vehicle("deep", "ray", "Ray", "The swiftest under the sea, and it turns like a fish", "alloy", [0x2c6f9b, 0xe9eef0, 0x7ff0ff, "twotone"], (b) => {
    const ray = b.solid("manta", { size: [4.6, 1.05, 4.3] });
    b.put("glassnose", ray, { t: 1, size: 0.62 });
    b.put("waterjet", ray, { t: 0.24, angle: 0, size: 0.9 });
    b.put("cleanmotor", ray, { t: 0.42, angle: 90, sym: 0, size: 0.95, lift: -0.2 });
    b.put("ballasttank", ray, { t: 0.6, angle: -90, sym: 0, size: 1 });
    b.put("planes", ray, { t: 0.08, angle: 60, size: 0.9 });
    b.put("airtanks", ray, { t: 0.62, angle: 90, sym: 0, size: 0.8 });
    b.put("searchlight", ray, { t: 0.84, angle: -30, size: 0.7 });
  }),
  vehicle("deep", "plumb", "Plumb line", "To the bottom of the deepest sea, and slowly", "steel", [0xe6b32e, 0xf2f2ea, 0xaef4ff, "gloss"], (b) => {
    const top = b.solid("cask", { size: [3.4, 1.3, 1.7], form: [-0.2, -0.2, 0] });
    b.put("sphere", top, { t: 0.74, angle: -90, sym: 0, size: 1.15 });
    b.put("thruster", top, { t: 0.18, angle: 6, size: 0.95 });
    b.put("cleanmotor", top, { t: 0.4, angle: 90, sym: 0, size: 0.8, lift: -0.15 });
    b.put("ribs", top, { t: 0.5, angle: 0, size: 1.1 });
    b.put("ballasttank", top, { t: 0.22, angle: -90, sym: 0, size: 1.05 });
    b.put("airtanks", top, { t: 0.74, angle: 90, sym: 0, size: 0.8 });
    b.put("claw", top, { t: 0.86, angle: -30, size: 1 });
    b.put("searchlight", top, { t: 0.94, angle: 45, size: 0.9 });
    b.put("dorsal", top, { t: 0.08, angle: 90, sym: 0, size: 0.8 });
  }),

  // In the air.
  vehicle("air", "drifter", "Drifter", "Up, and then where the wind goes", "timber", [0xb98a4e, 0xd2452f, 0xffa64a, "planks"], (b) => {
    const basket = b.solid("basket", { size: [1.5, 0.85, 1.35] });
    b.put("balloon", basket, { t: 0.5, angle: 90, size: 1.25, coat: { main: 0xd2452f, second: 0xf0c24a, finish: "clay" } });
    b.put("bench", basket, { t: 0.3, angle: 90, size: 0.8 });
    b.put("barrels", basket, { t: 0.8, angle: 90, size: 0.55, sym: 0 });
    b.put("pennant", basket, { t: 0.04, angle: 60, size: 0.7 });
  }),
  vehicle("air", "treadle", "Treadle balloon", "Goes where you pedal it, gently", "timber", [0x7d5a38, 0x3f7f9c, 0xffc35a, "planks"], (b) => {
    const boat = b.solid("gondola", { size: [3.2, 0.7, 1] });
    b.put("balloon", boat, { t: 0.6, angle: 90, size: 1.3, coat: { main: 0x3f7f9c, second: 0xf0e4c0, finish: "twotone" } });
    b.put("treadwheel", boat, { t: 0.32, angle: 90, size: 0.72 });
    b.put("bench", boat, { t: 0.82, angle: 90, size: 0.8 });
    b.put("airscrew", boat, { t: 0, size: 0.9 });
    b.put("tailplane", boat, { t: 0.1, angle: 0, size: 0.9 });
  }),
  vehicle("air", "airship", "Airship", "Carries much, slowly; a wall to the wind", "iron", [0xb9b2a0, 0x2f3b4a, 0xffd27a, "panels"], (b) => {
    const boat = b.solid("gondola", { size: [4, 0.9, 1.15], coat: { main: 0x6b4a33, second: 0xc9a13b } });
    b.put("gasbag", boat, { t: 0.5, angle: 90, size: 1.35, coat: { main: 0xd8cdb0, second: 0x9b2f2a } });
    b.put("dynamo", boat, { t: 0.3, angle: 90, size: 0.85 });
    b.put("wheelhouse", boat, { t: 0.82, angle: 90, size: 0.7 });
    b.put("airscrew", boat, { t: 0.36, angle: 0, size: 0.85 });
    b.put("crate", boat, { t: 0.5, angle: -90, size: 0.9 });
    b.put("tailplane", boat, { t: 0.06, angle: 0, size: 1.1 });
    b.put("windows", boat, { t: 0.55, angle: 0, size: 1.1 });
  }),
  vehicle("air", "doubledecker", "Double-decker", "Nimble and light; carries next to nothing", "timber", [0xd9b13b, 0xb0302a, 0xfff0b8, "twotone"], (b) => {
    const body = b.solid("fuselage", { size: [4.4, 0.95, 0.85] });
    b.put("starmotor", body, { t: 1, size: 1 });
    b.put("airscrew", body, { t: 1, size: 1.05, lift: 0 });
    b.put("twinwing", body, { t: 0.68, angle: 0, size: 1.15 });
    b.put("wheelseat", body, { t: 0.46, angle: 90, size: 0.75, lift: -0.2 });
    b.put("tailplane", body, { t: 0.08, angle: 0, size: 0.9 });
    b.put("tailplane", body, { t: 0.08, angle: 90, size: 0.9 });
    b.put("repeater", body, { t: 0.8, angle: 90, size: 0.7 });
    stand(b, body, -1.05, { t: 0.76, angle: -50 });
    stand(b, body, -1.05, { t: 0.12, angle: -90, sym: 0, dials: [1, -0.6] });
  }),
  vehicle("air", "hoverer", "Whirler", "Rises straight up and stands still; thirsty", "alloy", [0x2f7a5a, 0xf0ead8, 0xfff0b8, "gloss"], (b) => {
    const body = b.solid("pod", { size: [3, 1.3, 1.3] });
    const boom = b.solid("tear", { at: [-1.9, 0.32, 0], size: [2.6, 0.34, 0.34] });
    b.put("rotor", body, { t: 0.6, angle: 90, size: 1.2 });
    b.put("starmotor", body, { t: 0.36, angle: 0, size: 0.8 });
    b.put("glasscab", body, { t: 0.84, angle: 70, size: 0.95, sym: 0 });
    b.put("tailplane", boom, { t: 0.05, angle: 90, size: 0.8 });
    b.put("airscrew", boom, { t: 0, size: 0.55 });
    b.put("skid", body, { t: 0.56, angle: -48, size: 1.7 });
  }),
  vehicle("air", "arrow", "Arrow", "The fastest there is; drinks fuel", "alloy", [0xdfe3e8, 0xc23b2c, 0xff9a4a, "metal"], (b) => {
    const body = b.solid("dart", { size: [5.6, 0.8, 0.9] });
    b.put("jet", body, { t: 0, size: 1.1 });
    b.put("metalwing", body, { t: 0.42, angle: 0, size: 1.05 });
    b.put("tailplane", body, { t: 0.1, angle: 60, size: 1 });
    b.put("tailplane", body, { t: 0.1, angle: 0, size: 0.8 });
    b.put("glasscab", body, { t: 0.7, angle: 90, size: 0.85 });
    b.put("tanks", body, { t: 0.45, angle: -90, size: 0.8 });
    b.put("repeater", body, { t: 0.78, angle: -40, size: 0.75 });
    stand(b, body, -1.05, { t: 0.4, angle: -45 });
    stand(b, body, -1.05, { t: 0.8, angle: -90, sym: 0 });
  }),
]);

/** @param {string} key */
export const readyVehicle = (key) => READY_VEHICLES.find((d) => d.key === key) ?? READY_VEHICLES[0];
/** Those of a realm, oldest first. @param {Realm} kind */
export const readyFor = (kind) => READY_VEHICLES.filter((d) => d.kind === kind);
