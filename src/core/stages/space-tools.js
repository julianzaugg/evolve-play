// @ts-check
// What the ship can do to a world, as data: the tools, what they cost and how strong they are. The rules that
// use them are in space.js (climate, life, colonies) and space-surface.js (lifting and fighting).

/**
 * @typedef {object} Tool
 * @property {string} key
 * @property {"climate" | "land" | "life" | "colony" | "weapon"} group
 * @property {string} label
 * @property {string} hint
 * @property {boolean} held works for as long as it is held down; otherwise once a press
 * @property {number} energy a second when held, or for each use
 * @property {boolean} low only from low over the ground
 * @property {import("../space/ship-parts.js").Power | ""} needs what the ship must be fitted with to use it
 */

/** @type {readonly Tool[]} */
export const TOOLS = Object.freeze([
  { key: "warm", group: "climate", label: "Heat ray", hint: "Warms the whole world. Life fixes the heat in place; without it the world drifts back", held: true, energy: 2.6, low: false, needs: "climate" },
  { key: "cool", group: "climate", label: "Sunshade", hint: "Cools the whole world", held: true, energy: 2.6, low: false, needs: "climate" },
  { key: "thicken", group: "climate", label: "Air maker", hint: "Bakes air out of the rock. Thicker air also holds more warmth", held: true, energy: 2.6, low: false, needs: "climate" },
  { key: "thin", group: "climate", label: "Air scoop", hint: "Strips air away, and some of its warmth with it", held: true, energy: 2.6, low: false, needs: "climate" },
  { key: "flood", group: "climate", label: "Ice comets", hint: "Brings water: the seas rise and low ground drowns", held: true, energy: 3, low: false, needs: "climate" },
  { key: "drain", group: "climate", label: "Vapour lift", hint: "Carries water off: the seas fall and new land shows", held: true, energy: 3, low: false, needs: "climate" },
  { key: "raise", group: "land", label: "Raise ground", hint: "Pulls the land up under the beam: broad from high up, narrow from low down. New land rises from the sea", held: true, energy: 2.2, low: false, needs: "land" },
  { key: "lower", group: "land", label: "Lower ground", hint: "Presses the land down. Below the level of the sea, water comes in", held: true, energy: 2.2, low: false, needs: "land" },
  { key: "level", group: "land", label: "Level ground", hint: "Brings the land round about to the height where you begin: good for a city, or a causeway", held: true, energy: 2.2, low: false, needs: "land" },
  { key: "canyon", group: "land", label: "Canyon", hint: "Tears the land open the way you are facing: a winding gorge with stepped walls. What stands across its path falls in", held: false, energy: 28, low: false, needs: "land" },
  { key: "volcano", group: "land", label: "Volcano", hint: "Raises a burning mountain and destroys what stands there. Its gases thicken and warm the air", held: false, energy: 36, low: false, needs: "land" },
  { key: "take", group: "life", label: "Lifting beam", hint: "Hold over an animal to take it aboard, or over growth for seeds. Swing it and let go to fling the animal", held: true, energy: 1.2, low: true, needs: "lift" },
  { key: "set", group: "life", label: "Set down", hint: "Set down what is chosen in the hold. More founders make a healthier line. Animals drown in water, and burst where there is no air", held: false, energy: 1, low: true, needs: "" },
  { key: "settle", group: "colony", label: "Found a colony", hint: "Sets a colony ship down on dry land", held: false, energy: 5, low: true, needs: "" },
  { key: "guns", group: "weapon", label: "Guns", hint: "Quick shots that follow the raider you point at. Walls take half", held: true, energy: 1.1, low: false, needs: "guns" },
  { key: "laser", group: "weapon", label: "Laser", hint: "Burns the raider you point at or a city's walls, and scorches the ground", held: true, energy: 2.4, low: false, needs: "laser" },
  { key: "missiles", group: "weapon", label: "Missiles", hint: "Six at once. They seek the raider you point at and any near it, or fall round the mark", held: false, energy: 9, low: false, needs: "missiles" },
  { key: "bomb", group: "weapon", label: "Bomb", hint: "Heavy, slow to fall, and hard on everything living nearby. Leaves a crater", held: false, energy: 12, low: false, needs: "bombs" },
  { key: "asteroid", group: "weapon", label: "Call an asteroid", hint: "One blow brings a city down and leaves a great crater. Its dust chills the world and thins all life on it", held: false, energy: 40, low: false, needs: "land" },
  { key: "buster", group: "weapon", label: "Planet Buster", hint: "Breaks the whole world, for good: no sea, air, life or city is left on it, and nobody can ever settle it. Burns 3 loads of antimatter", held: false, energy: 45, low: false, needs: "bombs" },
]);

/** @param {string} key */
export const toolOf = (key) => TOOLS.find((t) => t.key === key) ?? null;

/** The weapons that can hit a craft in the air, the handiest first. */
export const HITS_CRAFT = Object.freeze(["guns", "laser", "missiles"]);

/** Guns: seconds between bolts, world units a second they fly, and how much of it a wall takes. */
export const GUNS = Object.freeze({ every: 0.13, pace: 620, walls: 0.5 });

/** How much each climate tool changes in a second, by a middling beam on a world the size of home. */
export const CLIMATE_RATES = Object.freeze({
  warm: { heat: 4.2 },
  cool: { heat: -4.2 },
  thicken: { air: 0.045 },
  thin: { air: -0.045 },
  flood: { water: 0.022 },
  drain: { water: -0.022 },
});

/** Highest the ship may be, world units above the ground, to lift, set down or settle. */
export const LOW = 230;

/** How fast the ship flies over the ground, world units a second for a middling ship: faster the higher it is, so that the ground passes at about the same pace on the screen. */
const PACE = Object.freeze({ low: 45, high: 4.1, most: 1500 });
/** With its engines wide open: how much faster, and the energy that takes in a second. */
export const BOOST = Object.freeze({ speed: 1.9, energy: 2 });

/** A ship's top speed at a height. @param {{ speed: number }} stats @param {number} height world units above the ground */
export const topSpeed = (stats, height) => stats.speed * Math.min(PACE.most, PACE.low + PACE.high * height);

/** The beams that shape the ground. `rise` world units a second for each of the beam's width; `most` how high or deep one place goes, in widths. */
export const SHAPING = Object.freeze({
  /** How wide the beam is on the ground (radius) for the ship's height, and its limits. */
  wide: 0.55,
  least: 22,
  widest: 190,
  rise: 0.42,
  quickest: 30,
  most: 0.62,
  /** Share of the way to its height that level ground goes in a second. */
  levels: 1.5,
  /** Damage a second to a city whose ground is moved. */
  shakes: 16,
});

/** The great blows. Sizes in world units. */
export const BLOWS = Object.freeze({
  bomb: { radius: 24, depth: 8, kills: 60 },
  asteroid: { radius: 105, depth: 30, kills: 230, seconds: 3.4, chill: 7, thins: 0.93 },
  volcano: { radius: 120, height: 74, kills: 150, grows: 5, seconds: 24, warms: 9, thickens: 0.05 },
  canyon: { radius: 34, depth: 46, long: 640, grows: 2.6, kills: 42 },
  /** `radius` and `depth` of the hole as shares of the world's radius; `heat` kelvin it is left at. */
  buster: { radius: 0.52, depth: 0.17, seconds: 3.8, antimatter: 3, heat: 900 },
  missile: { count: 6, damage: 0.26, every: 0.09, kills: 9 },
});

/** How wide a shaping beam is on the ground, radius. @param {number} height the ship's */
export const beamWidth = (height) => Math.max(SHAPING.least, Math.min(SHAPING.widest, height * SHAPING.wide));
