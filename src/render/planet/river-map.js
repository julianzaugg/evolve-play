// @ts-check
// The rivers and lakes as a picture for the terrain shader: six square faces of a cube map holding, at each
// texel, how far the nearest water's edge is and how big that water is. Seen from high up a river is finer
// than the terrain's triangles, so the shader paints it from here, wider the further away it is seen; near
// the ground the real channel and its water take over. Pure, so workers build it a face at a time.

import { emptyWater, REACH } from "../../core/waters.js";

/** Texels along a face: about 4 world units each on the home planet. */
export const RIVER_MAP_SIZE = 1024;
/** The distances a texel can hold: `RIVER_NEAR` units inside the water to `RIVER_FAR` outside it. */
export const RIVER_NEAR = 24;
export const RIVER_FAR = 40;
/** Half width that counts as the biggest water. */
export const RIVER_BIG = 16;

/**
 * Direction of a texel, by the face layout every GPU uses: +X, -X, +Y, -Y, +Z, -Z.
 * @param {number} face
 * @param {number} s -1..1 along a row
 * @param {number} t -1..1 down the rows
 * @param {number[]} out
 */
export function cubeMapDirection(face, s, t, out) {
  if (face === 0) out[0] = 1, out[1] = -t, out[2] = -s;
  else if (face === 1) out[0] = -1, out[1] = -t, out[2] = s;
  else if (face === 2) out[0] = s, out[1] = 1, out[2] = t;
  else if (face === 3) out[0] = s, out[1] = -1, out[2] = -t;
  else if (face === 4) out[0] = s, out[1] = -t, out[2] = 1;
  else out[0] = -s, out[1] = -t, out[2] = -1;
  const inv = 1 / Math.hypot(out[0], out[1], out[2]);
  out[0] *= inv;
  out[1] *= inv;
  out[2] *= inv;
  return out;
}

/**
 * One face: two bytes a texel, the distance to the edge (0 deep in the water .. 255 none near) and the
 * water's size.
 * @param {import("../../core/planet.js").Surface} surface
 * @param {number} face
 * @param {number} [size]
 */
export function buildRiverFace(surface, face, size = RIVER_MAP_SIZE) {
  const data = new Uint8Array(size * size * 2);
  const water = emptyWater();
  const d = [0, 0, 0];
  for (let j = 0, k = 0; j < size; j++) {
    for (let i = 0; i < size; i++, k += 2) {
      cubeMapDirection(face, ((i + 0.5) / size) * 2 - 1, ((j + 0.5) / size) * 2 - 1, d);
      surface.waterNear(d[0], d[1], d[2], water);
      data[k] = 255;
      // A river's channel runs on under the sea; there it is sea that shows, but for the first of it, or the
      // painted river would stop short of the shore.
      if (water.edge >= REACH || surface.elevation(d[0], d[1], d[2], 8) < -0.004) continue;
      data[k] = Math.max(0, Math.min(255, Math.round(((water.edge + RIVER_NEAR) / (RIVER_NEAR + RIVER_FAR)) * 255)));
      data[k + 1] = Math.round(Math.min(1, water.half / RIVER_BIG) * 255);
    }
  }
  return data;
}
