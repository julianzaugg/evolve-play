// @ts-check
// Puts simple solids together into one mesh with a colour to each, for the things people build (ships,
// cities): soft, rounded and matt, in keeping with the clay creatures.

import * as THREE from "three";

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();

/** @param {number} hue degrees @param {number} s @param {number} l */
export const clay = (hue, s, l) => new THREE.Color().setHSL((((hue % 360) + 360) % 360) / 360, s, l, THREE.SRGBColorSpace);

export class ClayKit {
  constructor() {
    /** @type {number[]} */
    this.position = [];
    /** @type {number[]} */
    this.normal = [];
    /** @type {number[]} */
    this.colour = [];
  }

  /**
   * Add a solid. The geometry is used up. One with colours of its own at its corners keeps them, times the one given.
   * @param {THREE.BufferGeometry} geometry
   * @param {THREE.Color} colour
   * @param {{ at?: [number, number, number], turn?: [number, number, number], size?: [number, number, number] | number }} [place]
   */
  add(geometry, colour, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 } = {}) {
    const s = typeof size === "number" ? [size, size, size] : size;
    m.compose(new THREE.Vector3(...at), q.setFromEuler(e.set(...turn)), new THREE.Vector3(s[0], s[1], s[2]));
    geometry.applyMatrix4(m);
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = flat.getAttribute("position");
    const n = flat.getAttribute("normal");
    const c = flat.getAttribute("color");
    // A mirrored solid winds the other way round.
    const flip = s[0] * s[1] * s[2] < 0;
    for (let k = 0; k < p.count; k++) {
      const i = flip ? k - (k % 3) + 2 - (k % 3) : k;
      this.position.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      if (c) this.colour.push(colour.r * c.getX(i), colour.g * c.getY(i), colour.b * c.getZ(i));
      else this.colour.push(colour.r, colour.g, colour.b);
    }
    geometry.dispose();
    if (flat !== geometry) flat.dispose();
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colour, 3));
    g.computeBoundingSphere();
    return g;
  }
}

export const ball = (w = 20, h = 14) => new THREE.SphereGeometry(1, w, h);
/** A rod along x from -0.5 to 0.5 with round ends. @param {number} r radius for a length of 1 */
export const rod = (r = 0.2) => new THREE.CapsuleGeometry(r, Math.max(0.01, 1 - 2 * r), 6, 14).rotateZ(Math.PI / 2);
/** A post up y from 0 to 1. @param {number} top @param {number} foot @param {number} [sides] */
export const post = (top, foot, sides = 16) => new THREE.CylinderGeometry(top, foot, 1, sides).translate(0, 0.5, 0);
/** A ring round the y axis. @param {number} r tube radius for a ring of radius 1 */
export const hoop = (r = 0.08) => new THREE.TorusGeometry(1, r, 8, 36).rotateX(Math.PI / 2);
