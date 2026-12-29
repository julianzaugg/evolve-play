// @ts-check
// Soft round sprites (a shadow, a glow, a flake) worked out pixel by pixel. A canvas gradient is not used for them:
// Safari dithers it each colour on its own, and uploaded to WebGL its faint edge showed as specks of every colour
// (the rocks' shadows, 2026-12-29).

import * as THREE from "three";

/** @typedef {readonly [at: number, red: number, green: number, blue: number, alpha: number]} Stop colour 0..255, alpha 0..1 */

/**
 * A round gradient on a square, as `createRadialGradient` from `inner` to `outer` pixels about its middle would draw it.
 * @param {number} size pixels a side, a power of two
 * @param {readonly Stop[]} stops in order of `at`, 0..1
 * @param {{ inner?: number, outer?: number }} [radii]
 */
export function radialTexture(size, stops, { inner = 0, outer = size / 2 } = {}) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const d = Math.hypot(i + 0.5 - size / 2, j + 0.5 - size / 2);
      const t = Math.min(1, Math.max(0, (d - inner) / (outer - inner)));
      let k = 1;
      while (k < stops.length - 1 && t > stops[k][0]) k++;
      const a = stops[k - 1];
      const b = stops[k];
      const f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1)));
      const o = (j * size + i) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * f);
      data[o + 3] = Math.round(255 * (a[4] + (b[4] - a[4]) * f));
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
