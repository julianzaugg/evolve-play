// @ts-check
// The colour of a planet's ground for a body's look: plants (whatever hue the body's plants are), bare
// ground, rock, ice and the bed under its liquid. The Earth-like palette is a continuous Whittaker table
// (temperature by moisture) with beaches, rock and snow; other looks keep its structure (where plants
// grow, where sand and snow lie) and change its colours. Pure, so it runs in the chunk workers.

import { B, BIOMES } from "../../core/world.js";

/** @typedef {import("../../core/planet.js").PlanetParams} PlanetParams */
/** @typedef {import("../../core/world.js").Sample} Sample */

/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Turn a colour's hue about the grey axis, in place.
 * @param {number[]} c sRGB 0..255
 * @param {number} degrees
 */
export function rotateHue(c, degrees) {
  if (!degrees) return c;
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const k = (1 - cos) / 3;
  const s3 = sin / Math.sqrt(3);
  const r = c[0];
  const g = c[1];
  const b = c[2];
  c[0] = r * (cos + k) + g * (k - s3) + b * (k + s3);
  c[1] = r * (k + s3) + g * (cos + k) + b * (k - s3);
  c[2] = r * (k - s3) + g * (k + s3) + b * (cos + k);
  return c;
}

/**
 * What a leaf's colour becomes under its world's star, in place: near-black purples and deep reds under a dim
 * red one, pale yellows, oranges and reds under a fierce blue one, unchanged under one like our sun.
 * @param {number[]} c sRGB 0..255
 * @param {number} light the star's light, -1 red .. 0 .. 1 blue (see `PlanetLook`)
 * @param {number} [vary] 0..1 where in the range this plant falls
 */
export function starLeaf(c, light, vary = 0.5) {
  if (!light) return c;
  const luma = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const t = Math.min(0.88, Math.pow(Math.abs(light), 0.8) * 0.88);
  // From purple to wine, or from straw to rust.
  const to = light < 0
    ? [luma * (0.62 + 0.42 * vary), luma * (0.36 + 0.04 * vary), luma * (0.86 - 0.42 * vary)]
    : [luma * (1.5 + 0.12 * vary) + 16, luma * (1.3 - 0.62 * vary) + 10, luma * (0.5 - 0.12 * vary)];
  for (let k = 0; k < 3; k++) c[k] += (Math.min(255, to[k]) - c[k]) * t;
  return c;
}

/** @param {number} a @param {number} b @param {number} t */
const mix = (a, b, t) => a + (b - a) * (t < 0 ? 0 : t > 1 ? 1 : t);

// Continuous Whittaker colour table: rows by temperature, columns by moisture (0, .25, .5, .75, 1).
// Map colours blend smoothly across biome borders; the discrete biome is still used for gameplay.
const LUT_T = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 1];
const LUT = [
  [[232, 238, 243], [232, 238, 243], [232, 238, 243], [232, 238, 243], [232, 238, 243]],
  [[172, 170, 150], [152, 156, 132], [140, 150, 128], [130, 146, 124], [120, 140, 120]],
  [[164, 156, 118], [122, 132, 96], [84, 110, 82], [70, 102, 80], [60, 96, 76]],
  [[192, 176, 120], [152, 160, 92], [104, 138, 70], [78, 124, 64], [56, 110, 70]],
  [[206, 184, 124], [162, 164, 88], [114, 142, 64], [80, 126, 60], [50, 106, 66]],
  [[214, 188, 122], [188, 170, 92], [132, 148, 62], [96, 132, 52], [46, 108, 50]],
  [[216, 190, 124], [182, 166, 84], [122, 144, 56], [70, 124, 48], [34, 98, 44]],
];
const SAND = [212, 198, 148];
const ROCK = [126, 118, 108];
const SNOW = [240, 242, 246];

/**
 * Bilinear lookup in the colour table, written into `out`.
 * @param {number} t temperature
 * @param {number} m moisture
 * @param {number[]} out
 */
function landColour(t, m, out) {
  let r = 0;
  while (r < LUT_T.length - 2 && t > LUT_T[r + 1]) r++;
  const ft = Math.max(0, Math.min(1, (t - LUT_T[r]) / (LUT_T[r + 1] - LUT_T[r])));
  const mc = Math.max(0, Math.min(0.9999, m)) * 4;
  const c = Math.floor(mc);
  const fm = mc - c;
  for (let k = 0; k < 3; k++) {
    const top = LUT[r][c][k] + (LUT[r][c + 1][k] - LUT[r][c][k]) * fm;
    const bottom = LUT[r + 1][c][k] + (LUT[r + 1][c + 1][k] - LUT[r + 1][c][k]) * fm;
    out[k] = top + (bottom - top) * ft;
  }
}
const land = [0, 0, 0];

/** `surfaceColour` kinds. */
const SEA_ICE = 0;
const WATER = 1;
const LAND = 2;

/**
 * The Earth-like palette for a sample: the depth ramp under water, the Whittaker table on land with
 * beaches, rock and snow, pulled slightly towards grey.
 * @param {Sample} s climate for the point
 * @param {number} e elevation
 * @param {number[]} out sRGB 0..255
 * @returns {number} SEA_ICE, WATER or LAND
 */
export function surfaceColour(s, e, out) {
  if (s.biome === B.seaIce) {
    const ice = BIOMES[B.seaIce].colour;
    out[0] = ice[0];
    out[1] = ice[1];
    out[2] = ice[2];
    return SEA_ICE;
  }
  if (e < 0) {
    // Continuous depth ramp instead of hard ocean bands, with a pale rim at the shoreline.
    const d = -e;
    out[0] = mix(mix(70, 30, d / 0.12), 16, (d - 0.12) / 0.5);
    out[1] = mix(mix(146, 82, d / 0.12), 42, (d - 0.12) / 0.5);
    out[2] = mix(mix(158, 128, d / 0.12), 82, (d - 0.12) / 0.5);
    return WATER;
  }
  landColour(s.temperature, s.moisture, land);
  // Beaches at the shoreline, bare rock on high ground, snow where it is high and cold.
  const beach = s.temperature > 0.2 ? (1 - Math.max(0, Math.min(1, e / 0.03))) * smoothstep(0.25, 0.7, s.shore) : 0;
  const rock = Math.max(0, Math.min(1, (e - 0.47) / 0.16));
  const snow = Math.max(0, Math.min(1, (e - 0.55) / 0.15)) * (1 - Math.max(0, Math.min(1, (s.temperature - 0.2) / 0.3)));
  const r = mix(mix(mix(land[0], SAND[0], beach), ROCK[0], rock), SNOW[0], snow);
  const g = mix(mix(mix(land[1], SAND[1], beach), ROCK[1], rock), SNOW[1], snow);
  const b = mix(mix(mix(land[2], SAND[2], beach), ROCK[2], rock), SNOW[2], snow);
  // Pull colours slightly towards grey so vegetation reads natural rather than fluorescent.
  const grey = 0.3 * r + 0.59 * g + 0.11 * b;
  out[0] = mix(r, grey, 0.2);
  out[1] = mix(g, grey, 0.2);
  out[2] = mix(b, grey, 0.2);
  return LAND;
}

const earth = [0, 0, 0];

/**
 * Colour of the ground at a point, written into `out` (sRGB 0..255, unclamped).
 * @param {Sample} s climate there (from the world, with the body's elevation)
 * @param {number} e the body's elevation
 * @param {PlanetParams} p
 * @param {number[]} out
 */
export function planetColour(s, e, p, out) {
  const L = p.look;
  if (p.ocean && e < 0) {
    if (s.biome === B.seaIce) {
      out[0] = L.ice[0];
      out[1] = L.ice[1];
      out[2] = L.ice[2];
      return out;
    }
    // The bed under the liquid: its own colour deepening offshore, bare ground near the shore.
    const d = smoothstep(0, 0.45, -e);
    const shore = 1 - smoothstep(0, 0.05, -e);
    for (let k = 0; k < 3; k++) out[k] = mix(mix(L.shallow[k] * 1.15, L.deep[k] * 0.8, d), L.ground[k], shore * 0.6);
    return out;
  }
  // Barren ground: soil or regolith, rock with height, dark lowland basins on a body without seas.
  const high = smoothstep(0.32, 0.62, e);
  const basin = p.ocean ? 1 : mix(0.72, 1, smoothstep(-0.5, 0.05, e));
  for (let k = 0; k < 3; k++) out[k] = mix(L.ground[k], L.rock[k], high) * basin;
  // Snow where it is high and cold, ice sheets where it is coldest.
  const snow = Math.max(smoothstep(0.55, 0.7, e) * (1 - smoothstep(0.2, 0.5, s.temperature)), s.biome === B.ice || s.biome === B.snow ? 1 : 0);
  if (L.vegetation > 0) {
    // Plants follow the map's palette, which already holds where deserts, forests and beaches lie.
    const kind = surfaceColour(s, Math.max(e, 0), earth);
    if (kind === LAND || kind === SEA_ICE) {
      // Turn only what is green, so sand and rock keep their colour on a world of purple plants.
      const greenness = smoothstep(0, 40, earth[1] - Math.max(earth[0], earth[2]) + 18);
      const plant = starLeaf(rotateHue([earth[0], earth[1], earth[2]], L.plantHue), L.light, L.light < 0 ? 0.8 : 0.45);
      const fertile = smoothstep(0.02, 0.3, BIOMES[s.biome].fertility);
      for (let k = 0; k < 3; k++) {
        const living = mix(earth[k], plant[k], greenness);
        // At full vegetation the map's colour stands as it is; less, and bare ground shows through.
        out[k] = mix(out[k], living, L.vegetation >= 1 ? 1 : L.vegetation * fertile);
      }
    }
  }
  if (snow > 0) for (let k = 0; k < 3; k++) out[k] = mix(out[k], L.ice[k], snow);
  return out;
}

/**
 * The bed of a river or lake and the damp ground on its banks, over a ground colour, in place.
 * @param {number[]} c sRGB 0..255
 * @param {number} edge distance to the water's edge in world units, negative over the water
 * @param {PlanetParams} p
 */
export function washColour(c, edge, p) {
  if (edge > 5) return c;
  const L = p.look;
  // Damp earth beside the water, then a silty bed that takes the liquid's colour as it deepens.
  const damp = (1 - smoothstep(0, 5, edge)) * 0.5;
  const bed = 1 - smoothstep(-1.2, 0.3, edge);
  const deep = 1 - smoothstep(-9, -1, edge);
  for (let k = 0; k < 3; k++) {
    const silt = mix(L.ground[k] * 0.55, L.shallow[k] * 0.8, 0.25 + 0.5 * deep);
    c[k] = mix(mix(c[k], c[k] * 0.62 + L.ground[k] * 0.16, damp), silt, bed);
  }
  return c;
}

/**
 * The ground under trees, over a ground colour, in place: darker, and browner with fallen leaves.
 * @param {number[]} c sRGB 0..255
 * @param {number} canopy 0 open sky .. 1 closed over
 * @param {PlanetParams} p
 */
export function litterColour(c, canopy, p) {
  const t = smoothstep(0.35, 1, canopy);
  if (t <= 0) return c;
  for (let k = 0; k < 3; k++) c[k] = mix(c[k], c[k] * 0.55 + p.look.ground[k] * 0.17, t * 0.8);
  return c;
}

/**
 * Rivers and lakes on a small picture of the whole planet, over a ground colour, in place. A river thinner
 * than a texel is drawn a texel wide, the big ones plainly and the small ones faintly.
 * @param {number[]} c sRGB 0..255
 * @param {import("../../core/waters.js").WaterNear} water nearest the texel's middle
 * @param {number} texel its width in world units
 * @param {PlanetParams} p
 */
export function mapWater(c, water, texel, p) {
  if (water.edge > texel * 0.5) return c;
  const t = water.lake ? 1 : Math.min(1, water.half / (texel * 0.3));
  for (let k = 0; k < 3; k++) c[k] = mix(c[k], mix(p.look.shallow[k], p.look.deep[k], water.lake ? 0.45 : 0.3), t * (water.edge < 0 ? 0.95 : 0.8));
  return c;
}
