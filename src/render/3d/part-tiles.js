// @ts-check
// Thumbnails of palette variants for the Creature editor's tiles: each variant on the plain torso, drawn once
// from a camera on the part, on a transparent ground, and kept as an image. One small renderer serves them all
// and they are made one at a time, so a tab's tiles fill in as they are ready.

import * as THREE from "three";
import { anatomyOf } from "../../core/anatomy/build.js";
import { endAlone, partAlone, partBox, torsoWith } from "../../core/anatomy/showcase.js";
import { CreatureMesh } from "./creature-mesh.js";
import { MeshClient } from "./mesh-client.js";

/** @typedef {import("../../core/anatomy/presets.js").Preset} Preset */
/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */

/** The side each tab's tiles are seen from, as a direction in the scene (the creature faces +x, its right side +z). */
const VIEW = /** @type {Record<string, [number, number, number]>} */ ({
  mouths: [0.85, 0.2, 0.5],
  eyes: [0.8, 0.25, 0.55],
  legs: [0.35, 0.2, 0.9],
  arms: [0.45, 0.25, 0.85],
  tentacles: [0.4, 0.3, 0.85],
  wings: [0.3, 0.75, 0.6],
  fins: [0.3, 0.2, 0.9],
  defence: [0.55, 0.45, 0.7],
  ends: [0.45, 0.35, 0.82],
});

export class PartTiles {
  /**
   * @param {{ size?: number, client?: MeshClient }} [options]
   */
  constructor(options = {}) {
    this.size = options.size ?? 160;
    this.client = options.client ?? new MeshClient();
    this.canvas = document.createElement("canvas");
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(this.size, this.size, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xfff0dc, 0x5a4634, 1.35));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
    key.position.set(2.5, 5, 3.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfd8ff, 1.2);
    rim.position.set(-3, 2, -4);
    this.scene.add(rim);
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.01, 40);
    /** @type {Map<string, Promise<string>>} */
    this.cache = new Map();
    this.chain = Promise.resolve();
  }

  /**
   * The image (a data URL) of a variant. Made once, in turn after the ones asked for before it.
   * @param {Preset} preset
   * @param {{ end?: boolean, build?: (anat: import("../../core/anatomy/genes.js").AnatomyGenes) => Anatomy, paint?: Readonly<Record<string, number>> }} [options]
   *   `end`: only the limb's end (a foot or a hand, as the Feet and hands tab shows it, the way Spore's palette shows its
   *   feet: a small piece alone); `build`: how the body is built (the editor's, so a part whose genes pick an authored
   *   rigblock shows that rigblock, not the procedural part it replaces); `paint`: the clay the part is shown in
   * @returns {Promise<string>}
   */
  tile(preset, options = {}) {
    const id = `${options.end ? "end" : "part"}:${preset.key}`;
    let p = this.cache.get(id);
    if (!p) {
      p = new Promise((resolve) => {
        this.chain = this.chain.then(() => this.draw(preset, options).then(resolve, () => resolve("")));
      });
      this.cache.set(id, p);
    }
    return p;
  }

  /**
   * @param {Preset} preset
   * @param {{ end?: boolean, build?: (anat: import("../../core/anatomy/genes.js").AnatomyGenes) => Anatomy, paint?: Readonly<Record<string, number>> }} options
   */
  async draw(preset, options) {
    const { anat, slot } = torsoWith(preset, { paint: options.paint });
    const whole = (options.build ?? anatomyOf)(anat);
    // The part by itself, as Spore's palette shows its parts: a limb with its foot, a foot, a mouth, an eye.
    const alone = options.end ? endAlone(whole, preset, slot) : partAlone(whole, preset, slot);
    const an = alone ? alone.anatomy : whole;
    // A part alone carries no mouth (the torso's own is drawn by the mouth kit, not by its parts).
    const creature = new CreatureMesh(an, alone ? { look: { noMouth: preset.block !== "mouth" } } : {});
    const holder = new THREE.Group();
    holder.rotation.x = -Math.PI / 2;
    const s = 1 / an.length;
    holder.scale.setScalar(s);
    holder.add(creature.group);
    this.scene.add(holder);
    // A mouth has no flesh of its own to mesh.
    if (an.prims.length) creature.setSkin(await this.client.mesh(an, "refine"));
    if (!creature.body.geometry.getAttribute("position")) creature.body.removeFromParent();
    holder.updateMatrixWorld(true);
    const dir = new THREE.Vector3(...((options.end ? VIEW.ends : VIEW[preset.category]) ?? VIEW.legs)).normalize();
    let centre;
    let dist;
    if (alone) {
      // A part alone is framed on what is drawn (a rigblock's own size is not the anatomy's), with nothing round it.
      const drawn = new THREE.Box3().setFromObject(creature.group, true);
      centre = drawn.getCenter(new THREE.Vector3());
      dist = Math.max(0.05, drawn.getSize(new THREE.Vector3()).length() * 1.75);
      // Eyes are one shape in several sizes: the tiles show which is which.
      if (preset.block === "eye") dist *= Math.max(1, 1.87 / (an.parts.find((p) => p.kind === "eye")?.sizeShare ?? 1) - 0.25);
    } else {
      const box = partBox(an, preset, slot);
      centre = creature.group.localToWorld(new THREE.Vector3(...box.centre));
      dist = Math.max(0.25, box.size * s * 2.3);
    }
    this.camera.position.copy(centre).addScaledVector(dir, dist);
    this.camera.lookAt(centre);
    this.camera.updateProjectionMatrix();
    creature.setLight(new THREE.Vector3(3, -2, 4).normalize(), this.camera);
    this.renderer.render(this.scene, this.camera);
    const url = this.canvas.toDataURL("image/png");
    this.scene.remove(holder);
    creature.dispose();
    return url;
  }

  /** Forget every tile (an authored part arrived, so some show something else now). */
  clear() {
    this.cache.clear();
  }

  dispose() {
    this.renderer.dispose();
  }
}
