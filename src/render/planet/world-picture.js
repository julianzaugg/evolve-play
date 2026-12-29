// @ts-check
// A world's surface as a picture (longitude across, latitude down) in its body's colours: for its small globe
// seen from across its system, and for maps. Hollows and crater bowls are shaded darker as the globe's own
// clay shading does, so the picture and the planet it stands for look alike. Pure, so a worker can make it.

import { directionOf, emptySample } from "../../core/world.js";
import { paintFor } from "./ground-paint.js";
import { mapWater, planetColour } from "./planet-colour.js";

/**
 * @param {import("../../core/world.js").World} w
 * @param {import("../../core/planet.js").PlanetParams} params
 * @param {import("../../core/planet.js").Surface} surface the body's ground, for its heights
 * @param {number} tw width in texels (height is half)
 * @returns {Uint8ClampedArray} RGBA, a row at a time from the north
 */
export function worldPicture(w, params, surface, tw) {
  const th = tw / 2;
  const data = new Uint8ClampedArray(tw * th * 4);
  const s = emptySample();
  const rgb = [0, 0, 0];
  const height = new Float32Array(tw * th);
  const texel = (Math.PI * 2 * params.radius) / tw;
  const paint = paintFor(surface);
  const made = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let j = 0; j < th; j++) {
    for (let i = 0; i < tw; i++) {
      const d = directionOf(90 - ((j + 0.5) / th) * 180, ((i + 0.5) / tw) * 360 - 180);
      w.sampleInto(s, d[0], d[1], d[2], 7);
      let e = s.elevation + params.seaShift;
      if (surface.marks.length) {
        e = surface.elevation(d[0], d[1], d[2], 7);
        surface.climateInto(s, d[0], d[1], d[2], e);
      }
      planetColour(s, e, params, rgb);
      paint.paint(rgb, d, s, e, texel, made);
      const burn = surface.burnAt(d[0], d[1], d[2]);
      for (let c = 0; c < 3; c++) rgb[c] *= 1 - 0.7 * burn;
      if (e >= 0) mapWater(rgb, surface.waterNear(d[0], d[1], d[2]), texel, params);
      height[j * tw + i] = params.ocean && e < 0 ? 0 : surface.height(d[0], d[1], d[2], e, texel);
      const { breach } = params;
      if (breach) {
        const off = (Math.hypot(d[0] - breach.dir[0], d[1] - breach.dir[1], d[2] - breach.dir[2]) * params.radius) / breach.radius;
        const melt = Math.max(0, Math.min(1, (0.8 - off) * 5));
        for (let c = 0; c < 3; c++) rgb[c] += ([255, 118, 34][c] - rgb[c]) * melt;
      }
      const k = (j * tw + i) * 4;
      data[k] = rgb[0];
      data[k + 1] = rgb[1];
      data[k + 2] = rgb[2];
      data[k + 3] = 255;
    }
  }
  // Shade by how far each texel lies below its neighbours (east and west wrap; rows narrow to the poles).
  const shaded = new Uint8ClampedArray(data);
  for (let j = 1; j < th - 1; j++) {
    const across = Math.max(0.05, Math.cos(((j + 0.5) / th - 0.5) * Math.PI));
    for (let i = 0; i < tw; i++) {
      const k = j * tw + i;
      const east = height[j * tw + ((i + 1) % tw)];
      const west = height[j * tw + ((i - 1 + tw) % tw)];
      const hollow = ((east + west) / 2 - height[k]) / across + ((height[k - tw] + height[k + tw]) / 2 - height[k]);
      const shade = 1 - Math.max(-0.12, Math.min(0.35, (hollow / texel) * 1.6));
      for (let m = 0; m < 3; m++) shaded[k * 4 + m] = data[k * 4 + m] * shade;
    }
  }
  return shaded;
}
