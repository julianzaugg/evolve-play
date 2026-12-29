// @ts-check
// The ship seen from space: beside a world, crossing a system, or jumping between stars. A scene of its own,
// drawn last over the system or galaxy with that view's camera, at a size that holds on the screen (as in
// Spore, where the ship is always there to be found).

import * as THREE from "three";
import { ShipMesh, clayLights } from "./ship-mesh.js";

const ahead = new THREE.Vector3();
const up = new THREE.Vector3();
const side = new THREE.Vector3();
const m = new THREE.Matrix4();

export class ShipFar {
  /** @param {import("../../core/space/ship.js").ShipDesign} design */
  constructor(design) {
    this.scene = new THREE.Scene();
    this.lights = clayLights();
    this.lights.sky.intensity = 1.6;
    this.scene.add(this.lights.sun, this.lights.sky);
    this.mesh = new ShipMesh(design);
    this.scene.add(this.mesh.group);
    this.facing = new THREE.Vector3(1, 0, 0);
    this.camera = new THREE.PerspectiveCamera();
  }

  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} view the camera of the frame it is in
   * @param {object} at
   * @param {THREE.Vector3} at.position in that frame
   * @param {THREE.Vector3} at.towards which way it points
   * @param {THREE.Vector3} at.light where its light comes from
   * @param {number} at.size share of the view's height
   * @param {number} at.push 0..1
   * @param {import("../../core/space/ship.js").ShipDesign} at.design
   * @param {number} at.dt
   */
  render(renderer, view, at) {
    if (this.mesh.design !== at.design) this.mesh.setDesign(at.design);
    const dist = view.position.distanceTo(at.position);
    // Drawn about the ship itself, a fixed way off, so neither light years nor system units cost precision.
    const cam = this.camera;
    cam.copy(view, false);
    cam.position.copy(view.position).sub(at.position).multiplyScalar(10 / Math.max(1e-12, dist));
    cam.near = 0.5;
    cam.far = 40;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (at.towards.lengthSq() > 0) this.facing.lerp(ahead.copy(at.towards).normalize(), Math.min(1, at.dt * 6)).normalize();
    up.set(0, 1, 0).addScaledVector(this.facing, -this.facing.y);
    if (up.lengthSq() < 1e-6) up.set(1, 0, 0);
    up.normalize();
    side.crossVectors(this.facing, up);
    this.mesh.group.quaternion.setFromRotationMatrix(m.makeBasis(this.facing, up, side));
    this.mesh.group.scale.setScalar(20 * Math.tan(THREE.MathUtils.degToRad(view.fov) / 2) * at.size);
    this.lights.sun.position.copy(at.light).sub(at.position).normalize().multiplyScalar(20);
    if (this.lights.sun.position.lengthSq() < 1) this.lights.sun.position.set(5, 12, 8);
    this.mesh.update(at.dt, at.push, 0);
    renderer.clearDepth();
    renderer.render(this.scene, cam);
  }
}
