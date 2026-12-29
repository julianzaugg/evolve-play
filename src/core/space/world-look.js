// @ts-check
// What sets one living world apart from another of its kind: the lines its plants descend from, their colours,
// and on alien worlds the air, ground and seas too. All of it follows from the world's own seed, so the globe
// seen from space and the ground walked on agree. Home is never dressed: it stays as it is. Pure.

import { lineagesOf } from "../plant-form.js";
import { Rng } from "../rng.js";

/** @typedef {import("../planet.js").PlanetParams} PlanetParams */
/** @typedef {[number, number, number]} RGB */

/**
 * Palettes an alien world may have. `hue` is how far its plants are turned from green, degrees; `air` linear,
 * the rest sRGB.
 * @type {readonly { hue: number, air: RGB, ground: RGB, rock: RGB, shallow: RGB, deep: RGB }[]}
 */
const ALIEN = Object.freeze([
  // Wine and rose under a pink sky.
  { hue: 265, air: [0.85, 0.42, 0.75], ground: [204, 160, 150], rock: [110, 96, 120], shallow: [70, 190, 140], deep: [10, 60, 70] },
  // Violet growth on pale ash under teal air.
  { hue: 185, air: [0.3, 0.8, 0.78], ground: [186, 184, 170], rock: [92, 104, 116], shallow: [120, 110, 200], deep: [40, 24, 92] },
  // Blue-green on ochre under amber air.
  { hue: 85, air: [1.0, 0.66, 0.34], ground: [206, 158, 96], rock: [128, 84, 66], shallow: [40, 150, 170], deep: [14, 44, 84] },
  // Gold and rust on dark ground under lilac air.
  { hue: -62, air: [0.62, 0.46, 1.0], ground: [112, 96, 112], rock: [70, 62, 84], shallow: [200, 120, 150], deep: [84, 30, 72] },
  // Deep blue on white sand under a green sky.
  { hue: 130, air: [0.5, 0.9, 0.5], ground: [222, 210, 190], rock: [140, 126, 120], shallow: [230, 170, 110], deep: [120, 58, 40] },
]);

/** Hues stems and fruit may have, degrees: every part of the wheel but green. */
const ACCENTS = Object.freeze([8, 28, 48, 190, 215, 265, 300, 335]);

/**
 * A kind of world as one world of that kind: its preset with its own plants and, if alien, its own colours.
 * @param {PlanetParams} base
 * @param {string} seed the world's own
 * @param {string} type a key of WORLD_TYPES; "home" is left alone
 * @returns {PlanetParams}
 */
export function dressWorld(base, seed, type) {
  if (type === "home" || base.look.vegetation <= 0) return base;
  const rng = new Rng(seed).fork("world-look");
  const at = type === "alien" ? ALIEN[rng.int(0, ALIEN.length)] : null;
  const plantHue = (at ? at.hue : base.look.plantHue) + rng.range(-18, 18);
  // Stems and fruit stand well apart from the leaves (green turned by the plants' hue), and are never home's green.
  const leaves = (((100 + plantHue) % 360) + 360) % 360;
  const apart = ACCENTS.filter((h) => Math.abs(((h - leaves + 540) % 360) - 180) > 70);
  const accentHue = rng.pick(apart) + rng.range(-8, 8);
  const look = {
    ...base.look,
    ...(at ? { ground: at.ground, rock: at.rock, shallow: at.shallow, deep: at.deep } : {}),
    plantHue,
    lineages: lineagesOf(seed, type),
    accentHue,
    vivid: type === "alien" ? rng.range(0.45, 1) : rng.range(0, 0.45),
    glow: rng.chance(type === "alien" ? 0.6 : 0.25) ? rng.range(0.45, 1) : 0,
  };
  return { ...base, ...(at ? { atmosphereColour: at.air } : {}), wind: base.wind * rng.range(0.8, 1.25), look };
}
