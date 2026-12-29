// @ts-check
// Pictures of the parts made in code for the palette's tiles: each alone in white clay from its best side, drawn once.

import * as THREE from "three";
import { ClayObject } from "./clay-material.js";
import { clayMesh, clayPart } from "./parts.js";
import { BEST_PITCH, bestYaw, framed, upright } from "./clay-show.js";

const SIZE = 150;

export class ClayTiles {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: document.createElement("canvas"), antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(SIZE, SIZE, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xf2f5f7, 0x6a5a4c, 1.6));
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.7);
    sun.position.set(4, 7, 6);
    const rim = new THREE.DirectionalLight(0xbcd6ee, 1.3);
    rim.position.set(-5, 3, -6);
    this.scene.add(sun, rim);
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
    this.camera.position.set(0, 0, 3.05);
    this.camera.updateMatrixWorld();
    /** @type {Map<string, Promise<string>>} */
    this.kept = new Map();
    this.last = Promise.resolve();
  }

  /** A part's picture, a data URL. One is drawn at a time, with a breath between, so the page stays live. @param {string} id */
  tile(id) {
    let p = this.kept.get(id);
    if (!p) {
      p = this.last.then(() => new Promise((done) => setTimeout(() => done(this.draw(id)), 0)));
      this.last = p.then(() => undefined, () => undefined);
      this.kept.set(id, p);
    }
    return p;
  }

  /** @param {string} id */
  draw(id) {
    const { seat } = clayPart(id);
    const part = new ClayObject(clayMesh(id, 0.5, 0.5, 1), { length: 3, scale: 3 });
    const stand = upright(seat, id === "ramHorn");
    stand.add(part.object);
    const { group } = framed(stand, part.object, 1, bestYaw(id), BEST_PITCH[id]);
    this.scene.add(group);
    part.setLight(new THREE.Vector3(5, -3, 6).normalize(), this.camera);
    this.renderer.render(this.scene, this.camera);
    group.removeFromParent();
    part.dispose();
    return this.renderer.domElement.toDataURL("image/png");
  }
}
