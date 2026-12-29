// @ts-check
// A plant's colours from its genes and its world: no plant is assumed green. The leaf's hue comes from the
// species' genes within the band the body's plants keep to (`look.plantHue` turns the whole band) and from the
// light of its star (`starLeaf`), greyer where a plant lives by saving water. Pure, so it runs in workers and tests.

import { PG } from "../../../core/plants.js";
import { rotateHue, starLeaf } from "../planet-colour.js";

/** @typedef {[number, number, number]} RGB sRGB 0..255 */

/**
 * @param {number} h degrees
 * @param {number} s 0..1
 * @param {number} v 0..1
 * @returns {RGB}
 */
export function hsv(h, s, v) {
  const f = (/** @type {number} */ n) => {
    const k = (n + (((h % 360) + 360) % 360) / 60) % 6;
    return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [f(5), f(3), f(1)];
}

/**
 * @typedef {object} PlantPalette
 * @property {RGB} leaf lit leaves
 * @property {RGB} deep leaves in the plant's own shade
 * @property {RGB} young fresh growth at the tips
 * @property {RGB} bark
 * @property {RGB} bloom flowers and fruit
 * @property {RGB} thorn
 * @property {RGB} pollen the heart of a flower
 * @property {RGB} straw ripe seed heads
 * @property {number} glow 0..1 how brightly its fruit and tips shine by night
 */

/**
 * @param {ArrayLike<number>} g genome
 * @param {import("../../../core/planet.js").PlanetLook} look
 * @param {string} [lineage] see plant-form.js
 * @returns {PlantPalette}
 */
export function plantPalette(g, look, lineage = "leaf") {
  if (lineage !== "leaf") return alienPalette(g, look);
  const dry = Math.max(g[PG.storage], g[PG.roots] * 0.55);
  const cold = 1 - Math.min(1, g[PG.warmth] / 0.5);
  // Leaves run from olive to deep green; the cold's are bluer, the drought's paler and greyer. Kept earthy:
  // painted clay, not neon.
  const hue = 68 + 50 * g[PG.hue] + 34 * cold;
  const sat = 0.6 - 0.28 * dry - 0.08 * cold;
  const val = 0.36 + 0.2 * g[PG.shade] + 0.14 * dry - 0.05 * cold;
  const turn = (/** @type {RGB} */ c) => /** @type {RGB} */ (starLeaf(rotateHue(c, look.plantHue), look.light ?? 0, g[PG.hue]).map((v) => Math.max(0, Math.min(255, v))));
  const leaf = turn(hsv(hue, sat, val));
  const deep = turn(hsv(hue + 16, Math.min(1, sat + 0.06), val * 0.55));
  const young = turn(hsv(hue - 16, sat * 0.95, Math.min(1, val * 1.42)));
  // Bark takes after the ground it grows from.
  const warm = hsv(22 + 16 * g[PG.bark], 0.42 - 0.22 * g[PG.bark], 0.36 + 0.26 * g[PG.bark]);
  const bark = /** @type {RGB} */ (warm.map((v, k) => v * 0.78 + look.rock[k] * 0.22));
  // Flowers stand out from leaves: a hue that would match them is pushed on round the wheel.
  const near = ((((g[PG.bloomHue] * 360 - hue - look.plantHue) % 360) + 540) % 360) - 180;
  const bloom = hsv(g[PG.bloomHue] * 360 + (Math.abs(near) < 60 ? (near < 0 ? -60 - near : 60 - near) : 0), 0.7, 0.95);
  const thorn = /** @type {RGB} */ (bark.map((v) => Math.min(255, v * 1.35 + 24)));
  const pollen = hsv(g[PG.bloomHue] * 360 + 150, 0.55, 0.9);
  const straw = turn(hsv(hue - 34, 0.42, Math.min(1, val + 0.3)));
  return { leaf, deep, young, bark, bloom, thorn, pollen, straw, glow: 0 };
}

/**
 * The colours of a lineage other than home's: skin in two hues instead of leaves in one, stems and fruit in the
 * world's accent, as bold as that world is.
 * @param {ArrayLike<number>} g
 * @param {import("../../../core/planet.js").PlanetLook} look
 * @returns {PlantPalette}
 */
function alienPalette(g, look) {
  const vivid = look.vivid ?? 0.5;
  const accent = look.accentHue ?? 300;
  const dry = Math.max(g[PG.storage], g[PG.roots] * 0.55);
  const cold = 1 - Math.min(1, g[PG.warmth] / 0.5);
  const hue = 78 + 70 * (g[PG.hue] - 0.5) + 24 * cold;
  const sat = 0.44 + 0.3 * vivid - 0.2 * dry;
  const val = 0.42 + 0.22 * g[PG.shade] + 0.12 * dry + 0.06 * vivid;
  const turn = (/** @type {RGB} */ c) => /** @type {RGB} */ (starLeaf(rotateHue(c, look.plantHue), look.light ?? 0, g[PG.hue]).map((v) => Math.max(0, Math.min(255, v))));
  // New growth runs off to a hue of its own, one way or the other round the wheel as the species has it.
  const off = (g[PG.bark] < 0.5 ? -1 : 1) * (24 + 34 * vivid);
  const leaf = turn(hsv(hue, sat, val));
  const deep = turn(hsv(hue - off * 0.35, Math.min(1, sat + 0.1), val * 0.5));
  const young = turn(hsv(hue + off, sat * 0.9, Math.min(1, val * 1.5)));
  const stem = hsv(accent + 30 * (g[PG.bark] - 0.5), 0.16 + 0.34 * vivid, 0.42 + 0.3 * g[PG.bark]);
  const bark = /** @type {RGB} */ (stem.map((v, k) => v * 0.8 + look.rock[k] * 0.2));
  const bloom = hsv(accent + 60 * (g[PG.bloomHue] - 0.5), 0.55 + 0.3 * vivid, 0.96);
  return {
    leaf, deep, young, bark, bloom,
    thorn: /** @type {RGB} */ (bark.map((v) => Math.min(255, v * 1.3 + 30))),
    pollen: hsv(accent + 40 + 60 * (g[PG.bloomHue] - 0.5), 0.35, 1),
    straw: turn(hsv(hue + off * 1.3, 0.3, Math.min(1, val + 0.35))),
    glow: look.glow ?? 0,
  };
}
