// @ts-check
// The Cell editor's dish: the design drawn in 3D, large, seen from straight above with its nose to the left,
// as in Spore's editor; and the geometry the editor picks parts with (where a part sits on screen, which angle
// round the membrane a pointer is at, how far outside the membrane it is). Render-only: it never touches
// the stage.
//
// Screen frame: the cell's nose points left and its right flank up the screen, so an angle `a` round the
// membrane (0 the nose, positive on the right flank) sits at (-cos a, -sin a) from the middle.

import * as THREE from "three";
import { CellModel } from "../../render/3d/cell-model.js";
import { lightPool } from "../../render/3d/cell-pool-view.js";
import { DIGEST, DRAW_IN } from "./dish-swim.js";
import { outlineRadius, shapeAt } from "../../render/cell-outline.js";
import { Instances } from "../../render/3d/instances.js";
import { SPINE_JOINTS, alongShape } from "../../core/cell-layout.js";

/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {import("./dish-swim.js").DishSwim} DishSwim */

/** Share of the dish's width the longest body spans, nose to tail, and of its height the widest, so that
 * flagella and spikes still have room. */
const FILL_ALONG = 0.44;
const FILL_ACROSS = 0.42;
/** The longest and widest a body can be shaped (see `ASPECT_RANGE` and `JOINT_WIDTH`), so shaping it never needs a reframe. */
const MOST_ASPECT = 1.9;
const MOST_WIDE = 1.35;
/** The headings that turn a cell's nose left (the dish), and up the screen (the palette's pictures). */
const NOSE_LEFT = Math.PI;
const NOSE_UP = -Math.PI / 2;

/** An alga to swim after. */
const SPECK_GREEN = /** @type {const} */ ([0.12, 0.55, 0.05]);

export class DishView {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    lightPool(this.scene, this.renderer);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    this.camera.position.set(0, 200, 0);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(0, 0, 0);
    /** @type {CellModel | null} */
    this.model = null;
    /** CSS pixels of the canvas, and its middle. */
    this.width = 1;
    this.height = 1;
    this.cx = 0.5;
    this.cy = 0.5;
    /** CSS pixels per world unit. */
    this.scale = 1;
    /** The body the camera is framed on: the design's radius and aspect, so the view holds still while parts change. */
    this.frameRadius = 0;
    /** What there is to eat while the design is tried out. @type {ReturnType<DishView["makeSpecks"]> | null} */
    this.specks = null;
  }

  /**
   * Show a design. The model is kept and given the new phenotype, so it changes in place.
   * @param {Phenotype} p
   * @param {number} seed
   */
  setCell(p, seed) {
    if (!this.model) {
      this.model = new CellModel(p, seed, { detail: "full" });
      this.scene.add(this.model.group);
    }
    this.model.p = p;
    this.model.seed = seed;
  }

  /**
   * Fit the canvas and the camera to the dish's size, framed on a body of this radius and aspect.
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} dpr
   * @param {number} radius
   * @param {number} aspect
   */
  resize(width, height, dpr, radius, aspect) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.cx = this.width / 2;
    this.cy = this.height / 2;
    this.frameRadius = radius;
    const along = 2 * radius * Math.max(MOST_ASPECT, aspect);
    const across = 2 * radius * MOST_WIDE;
    const room = Math.min(this.width, this.height * 1.25);
    const scale = Math.min((room * FILL_ALONG) / along, (this.height * FILL_ACROSS) / across);
    this.renderer.setPixelRatio(Math.min(2, dpr));
    this.renderer.setSize(this.width, this.height, false);
    this.scale = NaN;
    this.look(scale);
  }

  /**
   * Draw a frame.
   * @param {number} time seconds
   * @param {import("../../render/3d/cell-model.js").CellPose} [pose]
   */
  render(time, pose = {}) {
    if (!this.model) return;
    if (this.specks) this.specks.group.visible = false;
    this.model.group.position.set(0, 0, 0);
    this.model.update(time, { beat: time * 13, stroke: 0.6, ...pose, heading: NOSE_LEFT });
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Draw the design swimming in the dish, the whole dish in view.
   * @param {number} time seconds
   * @param {DishSwim} swim
   * @param {number} glass the dish's radius on screen, CSS pixels
   * @param {import("../../render/3d/cell-model.js").CellPose} pose
   */
  renderSwim(time, swim, glass, pose) {
    if (!this.model) return;
    this.look(glass / swim.room);
    const specks = this.specks ?? (this.specks = this.makeSpecks());
    specks.group.visible = true;
    const { radius } = this.model.p;
    specks.waiting.begin();
    specks.inside.begin();
    for (const s of swim.specks) {
      if (s.eaten === -Infinity) {
        // They bob where they lie.
        specks.waiting.add(s.x + Math.sin(time * 0.9 + s.r * 40) * s.r * 0.3, 0, s.y + Math.cos(time * 0.7 + s.r * 60) * s.r * 0.3, 0, s.r, s.r * 0.85, s.r, ...SPECK_GREEN);
        continue;
      }
      const t = swim.time - s.eaten;
      const way = s.way + swim.heading;
      if (t < DRAW_IN) {
        const u = (t / DRAW_IN) ** 2;
        const x = s.x + (swim.x + Math.cos(way) * radius * 0.85 - s.x) * u;
        const y = s.y + (swim.y + Math.sin(way) * radius * 0.85 - s.y) * u;
        specks.waiting.add(x, 0, y, 0, s.r * (1 - 0.4 * u), s.r * 0.8, s.r * (1 - 0.4 * u), ...SPECK_GREEN);
      } else if (t < DRAW_IN + DIGEST) {
        const u = (t - DRAW_IN) / DIGEST;
        const out = radius * (0.72 - 0.4 * (1 - (1 - u) ** 2));
        const r = s.r * 0.75 * Math.sqrt(1 - u);
        specks.inside.add(swim.x + Math.cos(way) * out, radius * 0.55, swim.y + Math.sin(way) * out, 0, r, r, r, 0.35, 0.42, 0.08);
      }
    }
    specks.waiting.end();
    specks.inside.end();
    this.model.group.position.set(swim.x, 0, swim.y);
    this.model.update(time, { ...pose, heading: swim.heading, vx: swim.vx, vz: swim.vy });
    this.renderer.render(this.scene, this.camera);
  }

  /** The specks to swim after. */
  makeSpecks() {
    const group = new THREE.Group();
    this.scene.add(group);
    const ball = new THREE.SphereGeometry(1, 20, 14);
    const waiting = new Instances(ball, new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3, envMapIntensity: 0.5 }), group, 32);
    const inside = new Instances(ball, new THREE.MeshPhysicalMaterial({ roughness: 0.6, transparent: true, opacity: 0.6, depthWrite: false, envMapIntensity: 0.2 }), group, 32, 2);
    return { group, waiting, inside };
  }

  /** Set the camera to a scale, CSS pixels per world unit. @param {number} scale */
  look(scale) {
    if (scale === this.scale) return;
    this.scale = scale;
    const hw = this.width / 2 / scale;
    const hh = this.height / 2 / scale;
    Object.assign(this.camera, { left: -hw, right: hw, top: hh, bottom: -hh });
    this.camera.updateProjectionMatrix();
  }

  /**
   * Where a point in the cell's own frame (forward, right) falls on screen, in CSS pixels.
   * @param {number} forward
   * @param {number} right
   * @returns {[number, number]}
   */
  toScreen(forward, right) {
    return [this.cx - forward * this.scale, this.cy - right * this.scale];
  }

  /**
   * A point on screen in the cell's own frame.
   * @param {number} sx
   * @param {number} sy
   * @returns {[number, number]} forward, right
   */
  toCell(sx, sy) {
    return [(this.cx - sx) / this.scale, (this.cy - sy) / this.scale];
  }

  /**
   * The membrane at an angle round it, `out` times as far from the middle, on screen.
   * @param {Phenotype} p
   * @param {number} a
   * @param {number} time
   * @param {number} seed
   * @param {number} [out]
   * @returns {[number, number]}
   */
  rimPoint(p, a, time, seed, out = 1) {
    const o = outlineRadius(p, a, time, seed) * out;
    const [wide, bend] = shapeAt(p, a);
    return this.toScreen(Math.cos(a) * p.radius * p.aspect * o, (Math.sin(a) * wide + bend) * p.radius * o);
  }

  /**
   * The way straight out of the membrane at an angle round it, on screen (radians, as `Math.atan2(y, x)`).
   * @param {number} a
   */
  outward(a) {
    return Math.atan2(-Math.sin(a), -Math.cos(a));
  }

  /**
   * Where a joint of the body's spine lies on screen: on the middle line, evenly along it.
   * @param {Phenotype} p
   * @param {number} j 0 at the nose
   * @returns {[number, number]}
   */
  jointPoint(p, j) {
    const u = j / (SPINE_JOINTS - 1);
    // The end joints a little inside the nose and the tail, where they can be got hold of.
    const along = (1 - 2 * u) * 0.84;
    const bend = p.shape ? alongShape(p.shape.bends, u) : 0;
    return this.toScreen(along * p.radius * p.aspect, bend * p.radius);
  }

  /**
   * The angle round the membrane a point on screen lies at, measured along the drawn-out outline.
   * @param {Phenotype} p
   * @param {number} sx
   * @param {number} sy
   */
  angleAt(p, sx, sy) {
    const [f, r] = this.toCell(sx, sy);
    // Undo the length, then the spine's width and bend at that place along the body.
    const c = f / (p.radius * p.aspect);
    const [wide, bend] = shapeAt(p, Math.acos(Math.max(-1, Math.min(1, c))));
    return Math.atan2((r / p.radius - bend) / wide, c);
  }

  /**
   * How far a point on screen lies outside the membrane, in CSS pixels (negative inside it).
   * @param {Phenotype} p
   * @param {number} sx
   * @param {number} sy
   * @param {number} time
   * @param {number} seed
   */
  rimGap(p, sx, sy, time, seed) {
    const a = this.angleAt(p, sx, sy);
    const [rx, ry] = this.rimPoint(p, a, time, seed);
    const out = (sx - this.cx) * (rx - this.cx) + (sy - this.cy) * (ry - this.cy) >= 0 ? Math.hypot(sx - this.cx, sy - this.cy) : -1;
    return out - Math.hypot(rx - this.cx, ry - this.cy);
  }

  dispose() {
    this.specks?.waiting.dispose();
    this.specks?.inside.dispose();
    this.model?.dispose();
    this.renderer.dispose();
  }
}

/** Room left round a part in its picture, over the part's own size. */
const PART_MARGIN = 1.14;

/**
 * Where in a square picture something is drawn: its middle, and half its greater side, as shares of half the picture.
 * @param {WebGLRenderingContext | WebGL2RenderingContext} gl
 * @param {number} px pixels a side
 */
function drawnBox(gl, px) {
  const data = new Uint8Array(px * px * 4);
  gl.readPixels(0, 0, px, px, gl.RGBA, gl.UNSIGNED_BYTE, data);
  let left = px;
  let right = -1;
  let low = px;
  let high = -1;
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      if (data[(y * px + x) * 4 + 3] < 24) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  }
  if (right < 0) return null;
  const mid = px / 2;
  return { across: (left + right + 1) / 2 / mid - 1, up: (low + high + 1) / 2 / mid - 1, half: Math.max(right - left + 1, high - low + 1) / 2 / mid };
}

/**
 * Pictures of parts for the palette, each a part by itself (or, for one that is the body's own, the body),
 * drawn once by a renderer of its own that is then let go.
 * @param {{ key: string, p: Phenotype, seed: number, centre: number, half: number, body?: boolean }[]} parts
 *   `centre` is how far forward of the middle to look for it and `half` how far each way, in radii, for one with its
 *   body how the picture is framed too; `body` whether the body is in it
 * @param {number} size CSS pixels a side
 * @returns {Map<string, string>} data URLs by key
 */
export function partPictures(parts, size) {
  const px = size * 2;
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = px;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setSize(px, px, false);
  const scene = new THREE.Scene();
  lightPool(scene, renderer);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  camera.position.set(0, 200, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const { key, p, seed, centre, half, body } of parts) {
    const model = new CellModel(p, seed, { detail: "full" });
    scene.add(model.group);
    const r = p.radius;
    model.update(1.3, { heading: NOSE_UP, beat: 2.1, stroke: 0.4 });
    if (!body) model.batch.hideBodies();
    // The nose faces up the screen: up is -z in the world, so the picture's middle sits `up` radii up.
    const draw = (/** @type {number} */ up, /** @type {number} */ across, /** @type {number} */ show) => {
      Object.assign(camera, { left: -show * r, right: show * r, top: show * r, bottom: -show * r });
      camera.position.set(across * r, 200, -up * r);
      camera.lookAt(across * r, 0, -up * r);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    draw(centre, 0, half);
    // A part by itself fills its picture, whatever its size and wherever it grew: drawn once to find it, then close.
    const box = body ? null : drawnBox(renderer.getContext(), px);
    if (box) draw(centre + box.up * half, box.across * half, half * box.half * PART_MARGIN);
    out.set(key, canvas.toDataURL("image/png"));
    scene.remove(model.group);
    model.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
