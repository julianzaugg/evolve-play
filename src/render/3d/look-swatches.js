// @ts-check
// The paint panel's little pictures, drawn with the creature's own materials, so a swatch is what the creature will
// wear: a plump blob of skin for a hide or a pattern, and a horn for what horns and bone are like. One small renderer
// and one of each material serve them all, repainted between swatches.

import * as THREE from "three";
import { ClayObject } from "./clay-parts/clay-material.js";
import { clayMesh } from "./clay-parts/parts.js";
import { makeSkinMaterial } from "./skin-material.js";

/** @typedef {Readonly<Record<string, number>>} Paint */

const SIZE = 132;
/** The blob's half height, in body scales: how much of a grain a swatch shows. */
const BLOB = 0.2;
/** A horn's size on the blob's scale, so its grain is as fine as on a body. */
const HORN = 0.34;

/** A rounded lump of skin with the coordinates a body's skin has: along it, round it from back to belly. */
function blob() {
  const g = new THREE.SphereGeometry(BLOB, 56, 40);
  g.scale(1.12, 1, 1);
  const p = g.getAttribute("position");
  const region = new Float32Array(p.count * 4);
  for (let v = 0; v < p.count; v++) {
    const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
    region[v * 4] = 0.5 - x / (2.24 * BLOB);
    region[v * 4 + 1] = Math.acos(Math.max(-1, Math.min(1, y / (Math.hypot(y, z) || 1)))) / Math.PI;
    region[v * 4 + 3] = BLOB;
  }
  g.setAttribute("aRegion", new THREE.BufferAttribute(region, 4));
  return g;
}

export class LookSwatches {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: document.createElement("canvas"), antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(SIZE, SIZE, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const light = () => {
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xeef2f8, 0x6a5a4c, 1.4));
      const sun = new THREE.DirectionalLight(0xfff0dc, 2.8);
      sun.position.set(-3, 4, 5);
      const rim = new THREE.DirectionalLight(0xbcd6ee, 1.3);
      rim.position.set(5, 1, -4);
      scene.add(sun, rim);
      return scene;
    };
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.05, 20);
    this.sun = new THREE.Vector3(-3, 4, 5).normalize();
    this.skinScene = light();
    this.hornScene = light();
    this.geometry = blob();
    /** @type {ReturnType<typeof makeSkinMaterial> | null} */
    this.skin = null;
    /** @type {ClayObject | null} */
    this.horn = null;
  }

  /** Draw a blob wearing `paint` onto a canvas. @param {HTMLCanvasElement} canvas @param {Paint} paint */
  drawSkin(canvas, paint) {
    if (!this.skin) {
      this.skin = makeSkinMaterial(paint, 1, 1);
      this.skinScene.add(new THREE.Mesh(this.geometry, this.skin));
    } else this.skin.setPaint(paint, 1, 1);
    this.shoot(canvas, this.skinScene, this.skin, BLOB * 1.16);
  }

  /** Draw a horn made of what `paint` says. @param {HTMLCanvasElement} canvas @param {Paint} paint */
  drawHorn(canvas, paint) {
    const rest = new THREE.Matrix4().makeScale(HORN, HORN, HORN);
    const root = /** @type {import("./clay-parts/clay-material.js").Rooted} */ ({ along: [0, 0, 0, 0.3], round: [0, 0, 0, 0.2], thick: 0.1 });
    if (!this.horn) {
      const mesh = clayMesh("curvedHorn", 0.6, 0.6, 0);
      this.horn = new ClayObject(mesh, { paint, root, rest });
      // Stood up and turned so its curve shows, in the middle of the frame.
      const g = this.horn.object.geometry;
      g.computeBoundingBox();
      const box = /** @type {THREE.Box3} */ (g.boundingBox);
      const size = box.getSize(new THREE.Vector3());
      this.horn.object.position.copy(box.getCenter(new THREE.Vector3())).negate();
      const turned = new THREE.Group();
      turned.rotation.set(-Math.PI / 2, 0, -0.35);
      turned.scale.setScalar((BLOB * 2) / Math.max(size.x, size.y, size.z));
      turned.add(this.horn.object);
      this.hornScene.add(turned);
    } else this.horn.fit({ paint, length: 1, scale: 1, root, rest });
    this.shoot(canvas, this.hornScene, this.horn.skin, BLOB * 1.12);
  }

  /**
   * @param {HTMLCanvasElement} canvas @param {THREE.Scene} scene
   * @param {{ setLight(direction: THREE.Vector3, camera: THREE.Camera): void }} material @param {number} half what the frame holds, up and down from the middle
   */
  shoot(canvas, scene, material, half) {
    this.camera.position.set(0, 0, half / Math.tan((this.camera.fov * Math.PI) / 360));
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    material.setLight(this.sun, this.camera);
    this.renderer.render(scene, this.camera);
    canvas.width = canvas.height = SIZE;
    canvas.getContext("2d")?.drawImage(this.renderer.domElement, 0, 0);
  }

  dispose() {
    this.geometry.dispose();
    this.skin?.dispose();
    this.horn?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
