// @ts-check
// Procedural textures for space, drawn once on canvases: a soft glow, cloudy puffs for nebulae and the
// galaxy's haze, and small spiral galaxies for the far background. Seeded, so they look the same each run.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { createNoise2D } from "../../core/noise.js";

/** @type {Map<string, THREE.Texture>} */
const made = new Map();

/**
 * @param {string} key
 * @param {() => HTMLCanvasElement} draw
 */
function cached(key, draw) {
  let t = made.get(key);
  if (!t) {
    t = new THREE.CanvasTexture(draw());
    t.colorSpace = THREE.SRGBColorSpace;
    made.set(key, t);
  }
  return t;
}

/** @param {number} size */
function canvasOf(size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return c;
}

/** A round glow, bright in the middle and falling off smoothly to nothing at the edge. */
export function glowTexture() {
  return cached("glow", () => {
    const size = 128;
    const c = canvasOf(size);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
    const img = g.createImageData(size, size);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const dx = (i + 0.5) / size - 0.5;
        const dy = (j + 0.5) / size - 0.5;
        const d = Math.sqrt(dx * dx + dy * dy) * 2;
        const v = d >= 1 ? 0 : Math.exp(-d * d * 4.5) * (1 - d * d);
        const k = (j * size + i) * 4;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
        img.data[k + 3] = Math.round(255 * v);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  });
}

/**
 * A cloudy puff: fractal noise inside a soft round mask, so overlapping puffs build up nebulae with wisps
 * and dark rifts rather than smooth blobs.
 * @param {number} variant 0..3
 */
export function cloudTexture(variant = 0) {
  return cached(`cloud-${variant}`, () => {
    const size = 128;
    const c = canvasOf(size);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
    const img = g.createImageData(size, size);
    const noise = createNoise2D(new Rng(`space-cloud-${variant}`));
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const x = (i + 0.5) / size - 0.5;
        const y = (j + 0.5) / size - 0.5;
        const d = Math.sqrt(x * x + y * y) * 2;
        let n = 0;
        let amp = 0.5;
        let f = 3;
        for (let o = 0; o < 5; o++) {
          n += amp * noise(x * f + variant * 7.1, y * f - variant * 3.3);
          amp *= 0.5;
          f *= 2.1;
        }
        const mask = d >= 1 ? 0 : Math.pow(1 - d * d, 1.6);
        const v = Math.max(0, Math.min(1, (0.55 + n) * mask));
        const k = (j * size + i) * 4;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
        img.data[k + 3] = Math.round(255 * v * v);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  });
}

/**
 * A small spiral galaxy seen from afar, for the background beyond our own.
 * @param {number} variant
 */
export function farGalaxyTexture(variant = 0) {
  return cached(`far-galaxy-${variant}`, () => {
    const size = 128;
    const c = canvasOf(size);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
    const rng = new Rng(`far-galaxy-${variant}`);
    const arms = rng.pick([2, 2, 3]);
    const hue = rng.pick([[150, 130, 255], [190, 140, 255], [255, 170, 220], [140, 180, 255]]);
    g.globalCompositeOperation = "lighter";
    const core = g.createRadialGradient(64, 64, 0, 64, 64, 20);
    core.addColorStop(0, "rgba(255,245,230,0.9)");
    core.addColorStop(1, "rgba(255,240,220,0)");
    g.fillStyle = core;
    g.fillRect(0, 0, size, size);
    for (let k = 0; k < 900; k++) {
      const arm = k % arms;
      const t = rng.next();
      const r = 4 + t * 52;
      const angle = (arm * Math.PI * 2) / arms + Math.log(r / 4) * 2.1 + rng.normal() * 0.25;
      const x = 64 + Math.cos(angle) * r;
      const y = 64 + Math.sin(angle) * r;
      const a = 0.12 * (1 - t);
      g.fillStyle = `rgba(${hue[0]},${hue[1]},${hue[2]},${a})`;
      g.beginPath();
      g.arc(x, y, 2 + rng.next() * 3, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  });
}
