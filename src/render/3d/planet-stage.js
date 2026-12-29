// @ts-check
// The Creature stage's patch on the real planet: its ground, plants, rocks, rivers and sky, drawn by `PlanetView`, with the
// stage's own scene (creatures, nests) laid over it in the same depth. The stage's scene is flat (x east, y up, z south,
// metres), so it is hung on the planet by a frame at the eye: true where one looks, and the ground's own curve is taken off
// the heights further out. Render-side only.

import * as THREE from "three";
import { PLANET_PACE, PlanetView } from "../planet/planet-view.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */

/** Edge of the squares near ground is measured by, metres, and how far round the eye it is. */
const STEP = 0.5;
const NEAR = 34;
/** Squares a side of the patch that catches the creatures' shadows, unless a stage asks for more. */
const CATCH = 72;
/** Rows of it measured again every frame: the ground under it is drawn finer and coarser as the eye comes and goes. */
const AFRESH = 3;
/** Ground drawn further than this from where one should stand is a bed under water, metres. */
const WATER = 0.2;
/** Most heights kept. */
const KEPT = 60000;

export class PlanetStage {
  /**
   * @param {CreatureStage} stage
   * @param {string} seed
   * @param {THREE.Scene} scene the stage's own, flat
   * @param {{ sunUp?: number, sunFrom?: number, squares?: number }} [options] the sun's height and bearing at the patch, radians, and
   *   how many half metres a side of the ground about the eye catches shadows
   */
  constructor(stage, seed, scene, { sunUp = 1.05, sunFrom = 2.3, squares = CATCH } = {}) {
    this.stage = stage;
    this.scene = scene;
    const { ground } = stage;
    this.half = ground.size / 2;
    this.surface = ground.surface;
    this.R = this.surface.params.radius;
    this.view = new PlanetView({ seed, params: this.surface.params, surface: this.surface });
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = false;
    this.time = 100;
    /** Measured heights by square, near the eye. @type {Map<number, number>} */
    this.heights = new Map();
    this.eye = { x: this.half, y: this.half };
    /** The flat scene's frame on the planet. */
    this.frame = new THREE.Matrix4();
    this.scale = 1;
    this.d = [0, 0, 0];
    const c = ground.chart;
    const up = new THREE.Vector3(...ground.site.dir);
    const east = new THREE.Vector3(...c.east);
    const north = new THREE.Vector3(...c.north);
    /** Towards the sun, on the planet and in the flat scene. */
    this.sun = up.clone().multiplyScalar(Math.sin(sunUp)).addScaledVector(east, Math.cos(sunUp) * Math.cos(sunFrom)).addScaledVector(north, Math.cos(sunUp) * Math.sin(sunFrom)).normalize();
    this.flatSun = new THREE.Vector3(Math.cos(sunUp) * Math.cos(sunFrom), Math.sin(sunUp), -Math.cos(sunUp) * Math.sin(sunFrom));
    /** How far streams and lakes have fallen for want of rain, metres. */
    this.ebb = 0;
    this.standAt = this.standAt.bind(this);
    this.depthAt = this.depthAt.bind(this);
    this.groundAt = this.groundAt.bind(this);

    // Shadows of the creatures alone, on a skin of the ground round the eye: the planet's own shadow map is too coarse for them.
    this.squares = squares;
    const g = new THREE.PlaneGeometry(1, 1, squares, squares);
    const up3 = g.attributes.normal;
    for (let k = 0; k < up3.count; k++) up3.setXYZ(k, 0, 1, 0);
    /** Its heights as measured, the planet's curve not taken off, NaN where they are not. */
    this.skin = new Float32Array((squares + 1) ** 2).fill(NaN);
    /** The row measured next. */
    this.row = 0;
    this.catcher = new THREE.Mesh(g, new THREE.ShadowMaterial({ opacity: 0.42, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.catcher.receiveShadow = true;
    this.catcher.frustumCulled = false;
    this.catcher.renderOrder = -1;
    scene.add(this.catcher);
    this.caught = { x: NaN, y: NaN };
  }

  /** Height of the ground at a corner of the near grid, metres above the sea. @param {number} i @param {number} j */
  corner(i, j) {
    const key = j * 4096 + i;
    let h = this.heights.get(key);
    if (h === undefined) {
      const { d } = this;
      this.stage.ground.chart.toDir(i * STEP, j * STEP, d);
      h = this.surface.standRadius(d[0], d[1], d[2]) - this.R;
      if (this.heights.size > KEPT) this.heights.clear();
      this.heights.set(key, h);
    }
    return h;
  }

  /** Where a foot stands in the flat scene: as the planet's ground is near the eye, to the nearest squares further off. @param {number} x @param {number} y */
  standAt(x, y) {
    const away = (x - this.eye.x) ** 2 + (y - this.eye.y) ** 2;
    // The ground falls away with the planet's curve.
    const drop = away / (2 * this.R);
    if (away > NEAR * NEAR) {
      const { ground } = this.stage;
      const u = x / 2 - 0.5;
      const v = y / 2 - 0.5;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const [a, b] = [u - i, v - j];
      const h = (/** @type {number} */ p, /** @type {number} */ q) => ground.heightAt((p + 0.5) * 2, (q + 0.5) * 2) + ground.depthAt((p + 0.5) * 2, (q + 0.5) * 2);
      return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b - drop;
    }
    const i = Math.floor(x / STEP);
    const j = Math.floor(y / STEP);
    const a = x / STEP - i;
    const b = y / STEP - j;
    const h = (this.corner(i, j) * (1 - a) + this.corner(i + 1, j) * a) * (1 - b) + (this.corner(i, j + 1) * (1 - a) + this.corner(i + 1, j + 1) * a) * b;
    // On the very ground that is drawn, once it is built; on the water's face where that lies deeper.
    this.stage.ground.chart.toDir(x, y, this.d);
    const drawn = this.view.drawnHeight(this.d[0], this.d[1], this.d[2]);
    if (Math.abs(drawn - h) < WATER) return drawn - drop;
    // The water's face, lower when streams run low; the sea keeps its own.
    return (this.ebb && h > 0.05 ? Math.max(Number.isNaN(drawn) ? -Infinity : drawn, h - this.ebb) : h) - drop;
  }

  /** The same over the sea, the curve of the planet not taken off: what does not change as the eye moves. @param {number} x @param {number} y */
  groundAt(x, y) {
    return this.standAt(x, y) + ((x - this.eye.x) ** 2 + (y - this.eye.y) ** 2) / (2 * this.R);
  }

  /** How far the bed lies under where one would stand on the water's face, metres: 0 on dry ground. Taken from the bed that is drawn, near the eye. @param {number} x @param {number} y */
  depthAt(x, y) {
    const { ground } = this.stage;
    // Asked of the squares about it too: a bank runs through the middle of one.
    if (!(ground.depthAt(x, y) > 0 || ground.depthAt(x + 1.5, y) > 0 || ground.depthAt(x - 1.5, y) > 0 || ground.depthAt(x, y + 1.5) > 0 || ground.depthAt(x, y - 1.5) > 0)) return 0;
    const away = (x - this.eye.x) ** 2 + (y - this.eye.y) ** 2;
    if (away > NEAR * NEAR) return ground.depthAt(x, y);
    ground.chart.toDir(x, y, this.d);
    const drawn = this.view.drawnHeight(this.d[0], this.d[1], this.d[2]);
    if (Number.isNaN(drawn)) return ground.depthAt(x, y);
    const deep = this.standAt(x, y) + away / (2 * this.R) - drawn;
    return deep > 0.02 ? deep : 0;
  }

  /** Look from a place: the flat scene is hung on the planet there. @param {number} x chart @param {number} y */
  look(x, y) {
    this.eye.x = x;
    this.eye.y = y;
    const { chart } = this.stage.ground;
    const at = new THREE.Vector3(...chart.toDir(x, y, [0, 0, 0]));
    const on = new THREE.Vector3(...chart.toDir(x + 1, y, [0, 0, 0]));
    const east = on.sub(at).addScaledVector(at, -on.dot(at)).normalize();
    const south = new THREE.Vector3().crossVectors(east, at);
    // The chart is measured at sea level, and up here a step of it covers a little more ground: the flat scene is that much
    // bigger, or what stands on the ground would creep over it as the eye moves.
    const h = this.standAt(x, y);
    const k = 1 + h / this.R;
    this.scale = k;
    this.frame.makeBasis(east.multiplyScalar(k), at.clone().multiplyScalar(k), south.multiplyScalar(k)).setPosition(at.clone().multiplyScalar(this.R + h));
    this.frame.multiply(new THREE.Matrix4().makeTranslation(-(x - this.half), -h, -(this.half - y)));

    this.lay(Math.round(x / 2) * 2, Math.round(y / 2) * 2);
  }

  /**
   * The skin that catches shadows follows the eye by whole squares. What it still lies over it keeps, only what comes in is
   * measured, and a few rows are measured again every frame.
   * @param {number} cx its middle on the chart @param {number} cy
   */
  lay(cx, cy) {
    const { skin, squares, caught, eye } = this;
    const n = squares + 1;
    const moved = cx !== caught.x || cy !== caught.y;
    if (moved) {
      const [di, dj] = [(cx - caught.x) / STEP, (caught.y - cy) / STEP];
      const old = Math.abs(di) < n && Math.abs(dj) < n ? skin.slice() : null;
      skin.fill(NaN);
      for (let q = 0; old && q < n; q++) {
        const r = q + dj;
        if (r < 0 || r >= n) continue;
        const from = Math.max(0, di);
        const to = Math.min(n, n + di);
        for (let i = from; i < to; i++) skin[q * n + i - di] = old[r * n + i];
      }
      caught.x = cx;
      caught.y = cy;
    }
    const p = this.catcher.geometry.attributes.position;
    for (let q = 0, k = 0; q < n; q++) {
      const afresh = (q - this.row + n) % n < AFRESH;
      if (!moved && !afresh) {
        k += n;
        continue;
      }
      const py = cy + (squares / 2 - q) * STEP;
      for (let i = 0; i < n; i++, k++) {
        const px = cx + (i - squares / 2) * STEP;
        const drop = ((px - eye.x) ** 2 + (py - eye.y) ** 2) / (2 * this.R);
        if (afresh || Number.isNaN(skin[k])) skin[k] = this.standAt(px, py) + drop;
        p.setXYZ(k, px - this.half, skin[k] - drop + 0.015, this.half - py);
      }
    }
    this.row = (this.row + AFRESH) % n;
    p.needsUpdate = true;
  }

  /**
   * Draw the planet from a camera of the flat scene, then the flat scene over it.
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} flat
   * @param {number} dt seconds
   */
  render(renderer, flat, dt) {
    const c = this.camera;
    this.time += dt * PLANET_PACE;
    c.fov = flat.fov;
    c.aspect = flat.aspect;
    c.matrix.multiplyMatrices(this.frame, flat.matrixWorld);
    c.matrix.decompose(c.position, c.quaternion, c.scale);
    // A camera without a scale of its own: the planet is seen in its own measure.
    c.scale.set(1, 1, 1);
    c.updateMatrix();
    c.updateMatrixWorld(true);
    const altitude = Math.max(0.2, c.position.length() - this.R - Math.max(0, this.standAt(this.eye.x, this.eye.y)));
    this.view.fitClipPlanes(c, altitude);
    this.view.update(c, this.sun, this.time, altitude);
    this.view.render(renderer, c);
    // One depth for both: the same planes, in the flat scene's own measure.
    flat.near = c.near / this.scale;
    flat.far = c.far / this.scale;
    flat.updateProjectionMatrix();
    renderer.render(this.scene, flat);
  }

  /** How much of the ground in view stands as finely as it should, 0..1; the nearest comes first. */
  get built() {
    const { drawn, wantedLeaves, deepest } = this.view.stats();
    return wantedLeaves && deepest >= 9 ? Math.min(1, drawn / wantedLeaves) : 0;
  }

  dispose() {
    this.view.dispose();
  }
}
