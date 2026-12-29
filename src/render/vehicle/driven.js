// @ts-check
// A vehicle that goes about in a scene of its own size: its body as one painted mesh, and its wheels, screws, oars and
// throwing arms as bits of their own that turn with the way it covers. For a stage that shows vehicles small and many; the
// works draws a vehicle a piece at a time (works-view.js). Render-side only.

import * as THREE from "three";
import { copiesOf } from "../../core/build/pieces.js";
import { vehiclePart } from "../../core/vehicle/vehicle-parts.js";
import { PaintedKit } from "../build/finish.js";
import { coatWith, glassMaterial, standing } from "../build/piece-mesh.js";
import { mountOf } from "./mounts.js";
import { vehicleMaterial, vehiclePieceMesh, wearing } from "./vehicle-mesh.js";

/** @typedef {import("../../core/vehicle/vehicle.js").VehicleDesign} VehicleDesign */
/** @typedef {{ geometry: THREE.BufferGeometry, place: THREE.Matrix4, axis: THREE.Vector3, how: string, rate: number, size: number }} Bit */
/** @typedef {{ body: THREE.BufferGeometry, panes: THREE.BufferGeometry[], bits: Bit[], long: number, foot: number, tall: number, middle: number }} DrivenModel */

/** What moves by itself here; the rest stays as it lies. */
const MOVES = Object.freeze(["roll", "spin", "row", "throw", "beat"]);
const glass = glassMaterial();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(1, 0, 0);

/** @param {VehicleDesign} d @param {number} [fine] @returns {DrivenModel} */
export function drivenModel(d, fine = 0.45) {
  const kit = new PaintedKit();
  /** @type {THREE.BufferGeometry[]} */
  const panes = [];
  /** @type {Bit[]} */
  const bits = [];
  for (const p of d.pieces) {
    const k = vehiclePart(p.kind);
    const mesh = vehiclePieceMesh(p, fine);
    const paint = coatWith(wearing(d.paint, p));
    const mount = mountOf(p, d.pieces);
    for (const c of copiesOf(p, k)) {
      const place = standing(p, c, k);
      kit.addKit(mesh.kit, place, paint);
      if (mount) kit.addKit(mount, place, paint);
      for (const m of mesh.moves ?? []) {
        const at = place.clone().multiply(new THREE.Matrix4().makeTranslation(...m.at));
        if (!MOVES.includes(m.how)) {
          kit.addKit(m.kit, at, paint);
          continue;
        }
        const own = new PaintedKit().addKit(m.kit, new THREE.Matrix4(), paint).build();
        bits.push({ geometry: own, place: at, axis: new THREE.Vector3(...m.axis).normalize(), how: m.how, rate: m.rate, size: p.size[0] });
      }
      for (const pane of mesh.glass) panes.push(pane.clone().applyMatrix4(place));
    }
  }
  const body = kit.build();
  const box = new THREE.Box3().setFromBufferAttribute(/** @type {THREE.BufferAttribute} */ (body.getAttribute("position")));
  const hull = box.clone();
  const own = new THREE.Box3();
  for (const b of bits) {
    b.geometry.computeBoundingBox();
    box.union(own.copy(/** @type {THREE.Box3} */ (b.geometry.boundingBox)).applyMatrix4(b.place));
  }
  return { body, panes, bits, long: hull.max.x - hull.min.x, foot: box.min.y, tall: box.max.y - box.min.y, middle: (hull.max.x + hull.min.x) / 2 };
}

/** One such vehicle in a scene. It faces along x, stands on y = 0 and is a metre long, until it is scaled. */
export class Driven {
  /** @param {THREE.Object3D} scene @param {DrivenModel} model */
  constructor(scene, model) {
    this.model = model;
    this.group = new THREE.Group();
    this.hull = new THREE.Group();
    this.group.add(this.hull);
    const s = 1 / model.long;
    this.hull.scale.setScalar(s);
    this.hull.position.set(-model.middle * s, -model.foot * s, 0);
    const body = new THREE.Mesh(model.body, vehicleMaterial);
    body.castShadow = body.receiveShadow = true;
    this.hull.add(body, ...model.panes.map((g) => new THREE.Mesh(g, glass)));
    this.bits = model.bits.map((b) => {
      const at = new THREE.Group();
      at.matrixAutoUpdate = false;
      at.matrix.copy(b.place);
      const o = new THREE.Mesh(b.geometry, vehicleMaterial);
      o.castShadow = o.receiveShadow = true;
      at.add(o);
      this.hull.add(at);
      return { o, b };
    });
    /** How far it has come, metres of the scene, and how long its engine has run, seconds. */
    this.rolled = 0;
    this.ran = 0;
    /** Seconds since it last let fly. */
    this.shot = 9;
    scene.add(this.group);
  }

  /** @param {number} dt seconds @param {number} way metres gone @param {number} scale metres long it is drawn @param {boolean} runs whether its screws turn */
  step(dt, way, scale, runs) {
    this.rolled += (way / scale) * this.model.long;
    this.ran += runs ? dt : 0;
    this.shot += dt;
    const flung = this.shot < 0.16 ? this.shot / 0.16 : Math.max(0, 1 - (this.shot - 0.16) / 1.4);
    for (const { o, b } of this.bits) {
      if (b.how === "roll") o.quaternion.setFromAxisAngle(b.axis, (-this.rolled / (0.5 * b.size)) * b.rate);
      else if (b.how === "spin") o.quaternion.setFromAxisAngle(b.axis, -this.ran * b.rate * 9);
      else if (b.how === "beat") o.quaternion.setFromAxisAngle(b.axis, 0.4 * b.rate * Math.sin(this.ran * 5));
      else if (b.how === "throw") o.quaternion.setFromAxisAngle(b.axis, -1.15 * flung);
      else {
        const row = this.rolled * 1.4;
        o.quaternion.copy(Q1.setFromAxisAngle(UP, 0.5 * Math.sin(row))).multiply(Q2.setFromAxisAngle(AHEAD, -0.22 * Math.max(0, -Math.cos(row)) - 0.04));
      }
    }
    // It kicks back from its own shot.
    this.hull.position.x = -this.model.middle / this.model.long - 0.07 * Math.max(0, 1 - this.shot / 0.35);
  }

  dispose() {
    this.group.removeFromParent();
  }
}
