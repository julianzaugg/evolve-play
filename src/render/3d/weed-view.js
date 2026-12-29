// @ts-check
// The weed bed in 3D (docs/log/2026-12-17-cell-3d-plan.md, phase 4): each frond a ribbon rising from its
// holdfast on the bed to the play plane, streaming in the water, so the cells swim among its upper reaches
// as the 2D draws them among the strands. The fronds are the 2D's (`WeedArt.weeds`, `frondShape`): the same
// tufts, headings, lengths, curls and sway. One dynamic mesh for every frond in view, with a paler midrib;
// the holdfasts are dark beads. Render-only.

import * as THREE from "three";
import { FROND_SEGMENTS, frondShape } from "../draw-weed.js";
import { Instances } from "./instances.js";
import { hash01 } from "../procedural.js";

/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */

const SEG = FROND_SEGMENTS;
/** Vertices across a ribbon: its two edges and its midrib. */
const ACROSS = 3;
const PER_FROND = (SEG + 1) * ACROSS;
/** How deep the holdfasts lie below the play plane, world units: the fronds rise from there to the plane. */
const ROOTED = 14;

/** Every frond in view, in 3D. Build once; `update` each frame. */
export class WeedView {
  constructor() {
    /** Everything the view draws; add it to the play plane's scene. */
    this.group = new THREE.Group();
    this.material = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.5,
      clearcoat: 0.3,
      clearcoatRoughness: 0.4,
      sheen: 0.4,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0.55, 0.8, 0.45),
      transparent: true,
      opacity: 0.9,
      envMapIntensity: 0.35,
    });
    this.capacity = 0;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.grow(64);
    this.count = 0;
    this.holdfasts = new Instances(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshPhysicalMaterial({ roughness: 0.7, envMapIntensity: 0.3 }), this.group, 64);
    this.pts = new Float64Array(2 * (SEG + 1));
    this.sides = new Float64Array(4 * (SEG + 1));
    this.scratch = new Float64Array(2);
    this.colour = new THREE.Color();
    this.mid = new THREE.Color();
    this.water = new THREE.Color();
    /** @type {number} */
    this.time = 0;
    this.frond = this.frond.bind(this);
    this.holdfast = this.holdfast.bind(this);
  }

  /**
   * Make room for at least this many fronds.
   * @param {number} fronds
   */
  grow(fronds) {
    if (fronds <= this.capacity) return;
    const capacity = Math.max(fronds, this.capacity * 2);
    const g = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(capacity * PER_FROND * 3), 3);
    const color = new THREE.BufferAttribute(new Float32Array(capacity * PER_FROND * 3), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    color.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", position);
    g.setAttribute("color", color);
    const index = new Uint32Array(capacity * SEG * (ACROSS - 1) * 6);
    let n = 0;
    for (let f = 0; f < capacity; f++) {
      const base = f * PER_FROND;
      for (let k = 0; k < SEG; k++) {
        for (let c = 0; c < ACROSS - 1; c++) {
          const a = base + k * ACROSS + c;
          const b = a + ACROSS;
          index.set([a, b, a + 1, a + 1, b, b + 1], n);
          n += 6;
        }
      }
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    if (this.capacity > 0) {
      /** @type {Float32Array} */ (position.array).set(/** @type {Float32Array} */ (this.mesh.geometry.getAttribute("position").array));
      /** @type {Float32Array} */ (color.array).set(/** @type {Float32Array} */ (this.mesh.geometry.getAttribute("color").array));
    }
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.capacity = capacity;
  }

  /**
   * Lay out every frond in view.
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} time seconds, for the sway
   */
  update(view, camera, width, height, time) {
    const s = view.stage;
    this.time = time;
    // Seen through the water, as the rocks are.
    const haze = view.descent.water.haze;
    this.water.setRGB(haze[0] / 255, haze[1] / 255, haze[2] / 255, THREE.SRGBColorSpace);
    this.count = 0;
    this.holdfasts.begin();
    view.weed.weeds(s.terrain, s.water, camera, width / camera.zoom / 2, height / camera.zoom / 2, this.scratch, this.frond, this.holdfast);
    this.holdfasts.end();
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.count * SEG * (ACROSS - 1) * 6);
    g.getAttribute("position").needsUpdate = true;
    g.getAttribute("color").needsUpdate = true;
    if (this.count > 0) g.computeVertexNormals();
    this.mesh.visible = this.count > 0;
  }

  /**
   * One frond, as `WeedArt.weeds` finds it: a ribbon from its holdfast deep on the bed up to the play plane.
   * @param {number} x @param {number} y @param {number} heading @param {number} len @param {number} phase
   * @param {number} hue @param {number} width @param {number} curl @param {number} _seed
   */
  frond(x, y, heading, len, phase, hue, width, curl, _seed) {
    this.grow(this.count + 1);
    frondShape(x, y, heading, len, phase, width, curl, this.time, this.pts, this.sides);
    const p = /** @type {Float32Array} */ (this.mesh.geometry.getAttribute("position").array);
    const col = /** @type {Float32Array} */ (this.mesh.geometry.getAttribute("color").array);
    const edge = this.colour.setHSL(hue / 360, 0.34, 0.27, THREE.SRGBColorSpace).lerp(this.water, 0.5);
    const mid = this.mid.setHSL((hue - 6) / 360, 0.4, 0.42, THREE.SRGBColorSpace).lerp(this.water, 0.42);
    const pts = this.pts;
    const sides = this.sides;
    let o = this.count * PER_FROND * 3;
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG;
      // Rising from the bed to the play plane, the tip lying on it.
      const y0 = -ROOTED * Math.pow(1 - u, 1.6);
      const half = Math.hypot(sides[k * 4] - pts[k * 2], sides[k * 4 + 1] - pts[k * 2 + 1]);
      // Left edge, midrib (a little proud, so the ribbon is lit as a curved blade), right edge.
      p[o] = sides[k * 4];
      p[o + 1] = y0;
      p[o + 2] = sides[k * 4 + 1];
      p[o + 3] = pts[k * 2];
      p[o + 4] = y0 + half * 0.35;
      p[o + 5] = pts[k * 2 + 1];
      p[o + 6] = sides[k * 4 + 2];
      p[o + 7] = y0;
      p[o + 8] = sides[k * 4 + 3];
      col[o] = col[o + 6] = edge.r;
      col[o + 1] = col[o + 7] = edge.g;
      col[o + 2] = col[o + 8] = edge.b;
      col[o + 3] = mid.r;
      col[o + 4] = mid.g;
      col[o + 5] = mid.b;
      o += 9;
    }
    this.count++;
  }

  /**
   * A holdfast in view: a dark knot on the bed where a tuft is rooted.
   * @param {number} x @param {number} y @param {number} hue @param {number} size @param {number} seed
   */
  holdfast(x, y, hue, size, seed) {
    // Four small knots, placed as the 2D places them.
    const c = this.colour.setHSL((hue + 10) / 360, 0.28, 0.19, THREE.SRGBColorSpace).lerp(this.water, 0.8);
    for (let k = 0; k < 4; k++) {
      const a = hash01(seed, 320 + k) * Math.PI * 2;
      const d = size * 0.45 * hash01(seed, 330 + k);
      const r = size * (0.22 + 0.2 * hash01(seed, 340 + k));
      this.holdfasts.add(x + Math.cos(a) * d, -ROOTED, y + Math.sin(a) * d, 0, r, r * 0.7, r, c.r, c.g, c.b);
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.holdfasts.dispose();
  }
}
