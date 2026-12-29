// @ts-check
// The end of the introduction: the launch from the shore, seen from off the world. One light climbs away from the dark
// side, over the few lights it leaves behind, and goes out alone towards the heart of the galaxy. There is only the one.
//
// All of it is laid out about the world's middle, in its radii, on three axes: ahead (to the galaxy's heart), up and right.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { worldPosition } from "../../core/space/system.js";
import { Flames } from "./film-bits.js";
import { hull } from "./film-ship.js";
import { lightUniforms } from "./film-light.js";
import { curve, ease } from "./voyage.js";

const D = Math.PI / 180;
/** How far to the side of the way ahead the star stands: out of the view, so that the world's far edge is lit. */
const STAR_OFF = 52 * D;
/** Where the shore is, up and ahead of the world's middle. */
const [SITE_UP, SITE_AHEAD] = [0.93, -0.37];
const TOWNS = 16;
const LAMPS = 230;

/** The camera: how far up and ahead it is, how far to the right, and how far above the way ahead it looks. */
const CAM = Object.freeze({
  up: curve([[0, 1.03], [5, 1.3], [12, 1.75], [22, 2.05]]),
  ahead: curve([[0, -0.76], [4, -1.7], [10, -4.2], [22, -8.6]]),
  right: curve([[0, 0], [5, 0.12], [12, 0.75], [22, 1.35]]),
  look: curve([[0, 54.8 * D], [5.2, -3 * D], [12, 1 * D], [22, 0]]),
});
/** The ship, likewise. */
const SHIP = Object.freeze({
  up: curve([[-3, 1.12], [0, 1.44], [2, 1.62], [4, 1.8], [6.5, 2.05], [9, 2.45], [15, 4.6], [22, 9]]),
  ahead: curve([[-3, -0.50], [0, -0.45], [2, -0.36], [4, -0.12], [6.5, 0.75], [9, 3], [15, 20], [22, 74]]),
  right: curve([[-3, -0.02], [0, 0.0], [2, 0.02], [4, 0.07], [6.5, 0.22], [9, 0.5], [15, 2.6], [22, 7]]),
});

const UP = new THREE.Vector3(0, 1, 0);
const way = new THREE.Vector3();
const p = new THREE.Vector3();
const q = new THREE.Vector3();
const basis = new THREE.Matrix4();

export class Leaving {
  /**
   * @param {string} seed @param {import("../../core/world.js").World} world the home world's fields
   * @param {import("../../core/space/system.js").StarSystem} system @param {number} home which of its worlds
   * @param {THREE.Vector3} heart where the galaxy's middle is from the star
   */
  constructor(seed, world, system, home, heart) {
    const rng = new Rng(seed).fork("film-leaving");
    this.ahead = new THREE.Vector3(heart.x, 0, heart.z).normalize();
    const side = new THREE.Vector3().crossVectors(this.ahead, new THREE.Vector3(0, 1, 0)).normalize();
    // The time of the world's year that has its star just out of sight to the right, beyond it.
    const want = this.ahead.clone().multiplyScalar(Math.cos(STAR_OFF)).addScaledVector(side, Math.sin(STAR_OFF));
    this.season = 0;
    let best = -2;
    const at = { x: 0, y: 0, z: 0 };
    for (let k = 0; k < 720; k++) {
      worldPosition(system, home, k * 1.7, at);
      const l = Math.hypot(at.x, at.z);
      const d = (-at.x * want.x - at.z * want.z) / l;
      if (d <= best) continue;
      best = d;
      this.season = k * 1.7;
    }
    worldPosition(system, home, this.season, at);
    const star = Math.atan2(-at.z, -at.x);

    // The land with the most land round it, a little way from a pole, is where the shore was.
    const dry = (/** @type {number[]} */ v) => {
      const e = world.elevation(v[0], v[1], v[2], 6);
      return e > 0.004 && e < 0.5;
    };
    const near = (/** @type {number[]} */ v, /** @type {number} */ far) => {
      const w = v.map((x) => x + rng.normal() * far);
      const l = Math.hypot(w[0], w[1], w[2]);
      return w.map((x) => x / l);
    };
    let site = [0, 1, 0];
    let tilt = 25 * D;
    let most = -1;
    for (let k = 0; k < 420; k++) {
      const lean = rng.range(14, 44) * D;
      const lon = rng.range(-Math.PI, Math.PI);
      const lat = Math.asin(SITE_UP * Math.cos(lean));
      const v = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
      if (!dry(v)) continue;
      let count = 0;
      for (let i = 0; i < 14; i++) count += dry(near(v, 0.11)) ? 1 : 0;
      // A coast is best: land about, but not all.
      const worth = 1 - Math.abs(count / 14 - 0.65);
      if (worth <= most) continue;
      most = worth;
      site = v;
      tilt = lean;
    }
    this.up = new THREE.Vector3(0, 1, 0).multiplyScalar(Math.cos(tilt)).addScaledVector(side, -Math.sin(tilt)).normalize();
    this.right = new THREE.Vector3().crossVectors(this.ahead, this.up).normalize();
    // Turn the world so that the shore is there: its sun, in its own frame.
    const there = this.up.clone().multiplyScalar(SITE_UP).addScaledVector(this.ahead, SITE_AHEAD);
    const lon = star + Math.atan2(site[2], site[0]) - Math.atan2(there.z, there.x);
    this.sun = new THREE.Vector3(Math.cos(lon), 0, Math.sin(lon));

    // A few towns about it, and their few lamps.
    /** @type {{ x: number, y: number, z: number, size: number, bright: number }[]} */
    this.lamps = [];
    const towns = [site];
    for (let tries = 0; towns.length < TOWNS && tries < 900; tries++) {
      const v = near(site, 0.05 + 0.10 * (towns.length / TOWNS));
      if (dry(v)) towns.push(v);
    }
    for (let k = 0; k < LAMPS; k++) {
      const n = Math.floor(towns.length * rng.next() ** 1.7);
      const v = near(towns[n], 0.0045 + 0.010 * rng.next() * (n ? 0.6 : 1));
      if (dry(v)) this.lamps.push({ x: v[0], y: v[1], z: v[2], size: rng.range(0.004, 0.010), bright: rng.range(0.12, 0.5) * (n ? 0.7 : 1.3) });
    }

    this.light = lightUniforms();
    this.flames = new Flames(this.light, 900);
    this.scene = new THREE.Scene();
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.999, 96, 48), new THREE.MeshBasicMaterial({ colorWrite: false }));
    globe.renderOrder = -1;
    this.globe = globe;
    this.scene.add(globe, this.flames.points);
    this.camera = new THREE.PerspectiveCamera();
    this.hull = hull(this.light);
    this.scene.add(this.hull);
    this.light.uSun.value.copy(want);
    this.light.uSunUp.value = 1;
  }

  /** A place from its three parts. @param {number} up @param {number} ahead @param {number} right @param {THREE.Vector3} out */
  at(up, ahead, right, out) {
    return out.copy(this.up).multiplyScalar(up).addScaledVector(this.ahead, ahead).addScaledVector(this.right, right);
  }

  /**
   * Where the camera is, about the world's middle in its radii, and how it is turned.
   * @param {number} s seconds from the scene's start @param {THREE.Vector3} position set @param {THREE.Quaternion} turn set
   */
  place(s, position, turn) {
    this.at(CAM.up(s), CAM.ahead(s), CAM.right(s), position);
    const look = CAM.look(s);
    const ahead = this.at(Math.sin(look), Math.cos(look), 0, p);
    const over = this.at(Math.cos(look), -Math.sin(look), 0, q);
    basis.makeBasis(this.right, over, ahead.clone().negate());
    turn.setFromRotationMatrix(basis);
  }

  /**
   * @param {THREE.WebGLRenderer} renderer @param {THREE.WebGLRenderTarget} to drawn over what is there
   * @param {THREE.PerspectiveCamera} view the system camera
   * @param {THREE.Vector3} world where the world is in the system's frame @param {number} radius the world's
   * @param {THREE.Quaternion} planetTurn the world's turn
   * @param {number} s seconds from the scene's start
   */
  render(renderer, to, view, world, radius, planetTurn, s) {
    const { flames, light, camera: cam } = this;
    light.uTime.value = s;
    light.uPixel.value = to.height * 1.21;
    cam.copy(view, false);
    cam.position.copy(view.position).sub(world).multiplyScalar(1 / radius);
    cam.near = 0.004;
    cam.far = 400;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    flames.begin();
    for (const l of this.lamps) {
      p.set(l.x, l.y, l.z).applyQuaternion(planetTurn);
      // Only those that face us, and no brighter for being many.
      const faces = q.copy(cam.position).sub(p).normalize().dot(p);
      flames.add(p.x * 1.002, p.y * 1.002, p.z * 1.002, l.size, l.bright * ease(0.02, 0.2, faces) * ease(0.5, 3, s), 0.1);
    }
    // The ship: a light, and the way it has come, that fades.
    const pace = ease(3, 10, s);
    for (let k = 300; k >= 0; k--) {
      const v = s - k * 0.0135 * (1 + 0.8 * pace);
      if (v < -3) continue;
      this.at(SHIP.up(v), SHIP.ahead(v), SHIP.right(v), p);
      const f = 1 - k / 300;
      if (k) flames.add(p.x, p.y, p.z, 0.012 + 0.016 * (1 - f), 0.13 * f * f * (1 - 0.7 * ease(8, 16, s)), -1);
      else {
        const far = p.distanceTo(cam.position);
        // It goes nose first, far larger than it is, till it is too far to have a shape.
        const size = 0.17;
        const [before, after] = [v - 0.6, v + 0.8];
        this.at(SHIP.up(after), SHIP.ahead(after), SHIP.right(after), q).sub(this.at(SHIP.up(before), SHIP.ahead(before), SHIP.right(before), way)).normalize();
        // Turned more side on than it would be, so that its shape is seen and not its tail.
        way.copy(p).sub(cam.position).normalize();
        q.addScaledVector(way, -0.6 * q.dot(way)).normalize();
        this.hull.quaternion.setFromUnitVectors(UP, q);
        this.hull.scale.setScalar(size / 96);
        this.hull.position.copy(p).addScaledVector(q, size * 0.02);
        for (let n = 0; n < 12; n++) flames.add(p.x - q.x * n * 0.005, p.y - q.y * n * 0.005, p.z - q.z * n * 0.005, 0.026 * (1 - n * 0.05), 0.9 * (1 - n / 13), -1);
        // It never quite shrinks to nothing: a star among the others, and then not even that.
        flames.add(p.x, p.y, p.z, far * 0.016, 2.2 * ease(6, 12, s) * (1 - 0.6 * ease(12, 20, s)));
      }
    }
    flames.end();
    renderer.setRenderTarget(to);
    renderer.clearDepth();
    renderer.render(this.scene, cam);
  }

  dispose() {
    this.globe.geometry.dispose();
    this.hull.geometry.dispose();
    this.hull.material.dispose();
    this.globe.material.dispose();
    this.flames.points.geometry.dispose();
    /** @type {THREE.Material} */ (this.flames.points.material).dispose();
  }
}
