// @ts-check
// The Cell stage's cells in 3D (docs/log/2026-12-17-cell-3d-plan.md, phase 2): every body the
// 2D pass posed this frame, drawn by one `CellBatch` on the three.js canvas, which sits
// between the 2D world under the cells and the 2D overlays over them. It reads the poses the 2D renderer
// worked out (`CellStageRenderer.poses`), so both backends pose a cell the same way, and it never touches
// simulation state. Render-only.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CellBatch } from "./cell-batch.js";
import { FoodView } from "./food-view.js";
import { RockView } from "./rock-view.js";
import { WeedView } from "./weed-view.js";
import { WaterView } from "./water-view.js";
import { DriftView } from "./drift-view.js";
import { fitPoolCamera } from "./pool-camera.js";
import { DETAILS } from "../cell-poses.js";
import { DEEP_RESOLUTION, DeepBodies, compositeMaterial } from "./deep-bodies.js";

/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {import("./cell-batch.js").CellBatchPose} CellBatchPose */
/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */

/** The water's folds are drawn at this share of the screen's resolution: they are soft, and dear to work out. */
const FOLD_RESOLUTION = 0.3;

/** Image-based light, one per renderer, so glossy surfaces have something soft to reflect. */
const environments = new WeakMap();

/**
 * Light a scene seen from above: image-based light, a soft sky, and a key light from the upper left of the
 * screen, as the 2D cells' highlights fall.
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 */
export function lightPool(scene, renderer) {
  let environment = environments.get(renderer);
  if (!environment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    environments.set(renderer, environment);
  }
  scene.environment = environment;
  scene.add(new THREE.HemisphereLight(0xdff7ff, 0x1d3a40, 0.75));
  const key = new THREE.DirectionalLight(0xfff6e8, 2.8);
  key.position.set(-0.7, 1.4, -0.9);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fe8ff, 0.6);
  rim.position.set(0.8, 0.5, 0.9);
  scene.add(rim);
}

/**
 * A posed slot as the batch takes it: a cell as the 2D pass would draw it.
 * @param {CellStageRenderer} view the 2D renderer, after its `draw` posed this frame
 * @param {number} i agent slot
 * @param {number} zoom pixels per world unit, for the level of detail
 * @param {CellBatchPose} pose reused
 * @returns {CellBatchPose}
 */
export function batchPoseOf(view, i, zoom, pose) {
  const A = view.stage.agents;
  const poses = view.poses;
  const p = /** @type {Phenotype} */ (A.phenotype[i]);
  pose.detail = DETAILS[poses.detail[i]];
  pose.pixels = A.radius[i] * zoom;
  pose.depth = 0;
  // The 2D draw options and the batch's pose share their names.
  poses.lookOf(i, /** @type {any} */ (pose));
  pose.x = poses.x[i];
  pose.y = poses.y[i];
  pose.heading = poses.facing[i];
  return pose;
}

/** The pool's cells on the three.js canvas. Build once per renderer; `render` each frame after the 2D pass. */
export class CellPoolView {
  /**
   * @param {THREE.WebGLRenderer} renderer
   */
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    lightPool(this.scene, renderer);
    this.camera = new THREE.PerspectiveCamera();
    this.batch = new CellBatch({ capacity: 256 });
    this.scene.add(this.batch.group);
    /** The bodies below, laid down first, over the floor the canvases under this one drew. */
    this.deep = new DeepBodies(renderer, DEEP_RESOLUTION);
    /** The food, drawn when the 2D pass leaves it out (`foodElsewhere`). */
    this.food = new FoodView();
    this.scene.add(this.food.group);
    /** The rocks, drawn when the 2D pass leaves them out (`rocksElsewhere`). */
    this.rocks = new RockView();
    this.scene.add(this.rocks.group);
    /** The weed bed's fronds, drawn when the 2D pass leaves them out (`weedElsewhere`). */
    this.weed = new WeedView();
    this.scene.add(this.weed.group);
    /** The water itself: rippling light, rings from swimming cells, bubbles (3D only; the 2D has none). */
    this.water = new WaterView();
    this.scene.add(this.water.group);
    /** What hangs in the water: other plankton's shells, and big bubbles. */
    this.drift = new DriftView();
    this.scene.add(this.drift.group);
    /**
     * What lies under the bodies below, drawn before them: the water's rippling light, which falls on the
     * floor far down, never over the bodies swimming above it.
     */
    this.under = new THREE.Scene();
    this.under.add(this.water.ripples);
    this.foldPicture = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const lay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compositeMaterial(this.foldPicture.texture, false));
    lay.frustumCulled = false;
    this.foldLay = lay;
    this.foldScene = new THREE.Scene();
    this.foldScene.add(lay);
    this.foldCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.size = new THREE.Vector2();
    /** @type {CellBatchPose} */
    this.pose = { x: 0, y: 0, heading: 0 };
  }

  /**
   * Draw the cells the 2D pass posed this frame, over a transparent clear.
   * @param {CellStageRenderer} view
   * @param {Camera} camera the 2D camera the pass drew with
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} time seconds, the 2D pass's clock
   */
  render(view, camera, width, height, time) {
    fitPoolCamera(this.camera, camera, width, height);
    const A = view.stage.agents;
    const poses = view.poses;
    this.deep.render(view, camera, width, height, time);
    const batch = this.batch;
    batch.begin(time);
    for (let q = 0; q < poses.count; q++) {
      const i = poses.slots[q];
      batch.add(A.id[i], /** @type {Phenotype} */ (A.phenotype[i]), A.id[i], batchPoseOf(view, i, camera.zoom, this.pose));
    }
    batch.end();
    this.food.group.visible = view.foodElsewhere;
    if (view.foodElsewhere) this.food.update(view, camera, width, height, time);
    this.rocks.group.visible = view.rocksElsewhere;
    if (view.rocksElsewhere) this.rocks.update(view, camera, width, height, time);
    this.weed.group.visible = view.weedElsewhere;
    if (view.weedElsewhere) this.weed.update(view, camera, width, height, time);
    this.water.update(view, camera, width, height);
    for (const mesh of [this.foldLay, this.deep.show]) {
      const u = /** @type {THREE.ShaderMaterial} */ (mesh.material).uniforms;
      u.uRings.value = this.water.bends;
      u.uAspect.value = width / Math.max(1, height);
    }
    this.drift.update(view, camera, width, height, this.camera.position.y);
    this.redraw();
  }

  /** Draw the last frame's cells again, as a save's thumbnail needs (a WebGL canvas is cleared once shown). */
  redraw() {
    const renderer = this.renderer;
    renderer.setClearColor(0x000000, 0);
    renderer.getDrawingBufferSize(this.size);
    this.foldPicture.setSize(Math.max(1, Math.round(this.size.x * FOLD_RESOLUTION)), Math.max(1, Math.round(this.size.y * FOLD_RESOLUTION)));
    renderer.setRenderTarget(this.foldPicture);
    renderer.clear();
    renderer.render(this.under, this.camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.autoClear = false;
    renderer.render(this.foldScene, this.foldCamera);
    this.deep.composite();
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }

  dispose() {
    this.batch.dispose();
    this.deep.dispose();
    this.food.dispose();
    this.rocks.dispose();
    this.weed.dispose();
    this.water.dispose();
    this.drift.dispose();
    this.foldPicture.dispose();
  }
}
