// @ts-check
// The one ship of the introduction: a tall seed on three curved legs, by a tower with arms, and the fire and smoke it
// goes up on. The same hull is seen on its ground, as it lifts, and from off the world.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { SMOKE_FRAGMENT, joined, limb } from "./film-bits.js";
import { Flesh, unit } from "./film-flesh.js";
import { coatMaterial } from "./film-coat.js";
import { solidMaterial } from "./film-light.js";
import { ease } from "./voyage.js";

/** @typedef {import("./film-light.js").LightUniforms} LightUniforms */
/** @typedef {import("./film-bits.js").Flames} Flames */

/** How tall it stands, metres. */
export const TALL = 96;
const HULL = [0.86, 0.84, 0.79];
const SEAM = [0.42, 0.41, 0.41];
const DARK = [0.20, 0.22, 0.27];
const TRIM = [0.84, 0.44, 0.24];
const GLASS = [0.22, 0.46, 0.54];
/** How wide the hull is at a height. @type {[number, number][]} */
const SHAPE = [[14, 3.6], [19, 5.6], [28, 7.4], [40, 8.2], [54, 7.8], [68, 6.4], [80, 4.4], [90, 2.3], [97, 0.8]];
const wideAt = (/** @type {number} */ y) => {
  const k = Math.max(1, SHAPE.findIndex(([h]) => h >= y));
  const [[a, ra], [b, rb]] = [SHAPE[k - 1], SHAPE[k]];
  const t = (y - a) / (b - a);
  return ra + (rb - ra) * t * t * (3 - 2 * t) * 0.35 + (rb - ra) * t * 0.65;
};

/** The hull, once: metres, standing on y 0. Slim, off-white and plated, with orange trim and a ribbed glass, as the ships of the game's own yard are. @param {LightUniforms} light */
export function hull(light) {
  const f = new Flesh(light, 40000);
  const plates = (/** @type {number} */ round) => /** @type {import("./film-flesh.js").Coat} */ ({ kind: "plates", mark: SEAM, grain: 0.34, round });
  const round = (/** @type {[number, number][]} */ at, /** @type {number[]} */ colour, /** @type {import("./film-flesh.js").Coat | undefined} */ coat = undefined, steps = 3) => f.tube(at.map(([y]) => [0, y, 0]), at.map(([, r]) => r), colour, { sides: 36, steps, side: [1, 0, 0], open: true, coat });
  round(SHAPE, HULL, plates(16), 5);
  const band = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number[]} */ colour, out = 0.18) => {
    const n = Math.max(2, Math.ceil((b - a) / 4));
    round(Array.from({ length: n + 1 }, (_, i) => /** @type {[number, number]} */ ([a + ((b - a) * i) / n, wideAt(a + ((b - a) * i) / n) + out])), colour, undefined, 2);
  };
  band(84, 96.6, TRIM);
  band(30, 33.4, TRIM);
  band(82.6, 83.4, DARK, 0.3);
  band(28.6, 29.4, DARK, 0.3);
  band(34, 34.6, DARK, 0.3);
  f.tube([[0, 96, 0], [0, 106, 0]], [0.45, 0.1], HULL, { sides: 7 });
  // A long glass at the front, bowed out of the hull, with ribs over it, where they sit who fly it.
  const face = 1.25;
  const on = (/** @type {number} */ y, /** @type {number} */ out, turn = 0) => {
    const r = wideAt(y) + out;
    return [Math.cos(face + turn) * r, y, Math.sin(face + turn) * r];
  };
  const across = [Math.sin(face), 0, -Math.cos(face)];
  f.tube([on(60, -2), on(64, -1.7), on(70, -1.6), on(76, -1.8), on(79.5, -2)], [1.1, 2.9, 3.0, 2.3, 0.8], GLASS, { sides: 20, steps: 5, side: across, coat: { kind: "eye" } });
  for (const y of [63.6, 67, 70.4, 73.8]) f.tube([on(y, 0.1, -0.42), on(y, 1.2, -0.22), on(y, 1.65), on(y, 1.2, 0.22), on(y, 0.1, 0.42)], [0.24, 0.24, 0.24, 0.24, 0.24], TRIM, { sides: 6, steps: 3 });
  // Rows of small lit windows. (A colour past white is light of its own.)
  for (const y of [42, 45.4, 48.8]) for (let k = 0; k < 20; k++) {
    if ((k * 7 + y) % 5 < 1) continue;
    const a = (k / 20) * Math.PI * 2 + 0.13;
    const at = (/** @type {number} */ out, /** @type {number} */ up) => [Math.cos(a) * (wideAt(y) + out), y + up, Math.sin(a) * (wideAt(y) + out)];
    f.tube([at(0.0, -0.55), at(0.0, 0.55)], [0.42, 0.42], DARK, { sides: 7 });
    f.tube([at(0.16, -0.45), at(0.16, 0.45)], [0.30, 0.30], [2.4, 1.8, 1.05], { sides: 6 });
  }
  // Three swept fins that it stands on, dipped in orange, and a slim engine between each two.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.55;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (/** @type {number} */ r, /** @type {number} */ y) => [c * r, y, s * r];
    const flat = { sides: 12, wide: 0.24, side: [-s, 0, c] };
    f.tube([at(6.2, 48), at(9.6, 37), at(14.6, 24), at(18.6, 12)], [1.3, 3.5, 3.5, 2.5], HULL, { ...flat, steps: 5, coat: plates(7) });
    f.tube([at(18.4, 12.8), at(20.2, 6.5), at(20.6, 2)], [2.6, 1.9, 1.2], TRIM, { ...flat, steps: 4 });
    f.tube([at(20.6, 1.8), at(20.6, 0.5)], [1.2, 2.4], DARK, { sides: 12, side: [1, 0, 0] });
    const b = a + Math.PI / 3;
    const pod = (/** @type {number} */ r, /** @type {number} */ y) => [Math.cos(b) * r, y, Math.sin(b) * r];
    f.tube([pod(8, 38), pod(9, 31), pod(9, 20), pod(8.4, 14)], [0.5, 1.7, 1.8, 1.4], HULL, { sides: 12, steps: 4, coat: plates(5) });
    f.tube([pod(8.4, 14.4), pod(8.4, 10.6)], [1, 1.8], DARK, { sides: 12, open: true });
  }
  f.tube([[0, 16, 0], [0, 12.5, 0], [0, 9, 0]], [1.9, 2.6, 3.6], DARK, { sides: 18, steps: 3, open: true, side: [1, 0, 0] });
  const mesh = new THREE.Mesh(f.still(), coatMaterial(light, { shine: 0.12, fill: 0.10, rough: 0.9 }));
  mesh.frustumCulled = false;
  f.geometry.dispose();
  return mesh;
}

/** The tower beside it, and the arms that hold it till it goes. @param {LightUniforms} light */
export function gantry(light) {
  const colour = /** @type {[number, number, number]} */ ([0.66, 0.30, 0.18]);
  /** @type {THREE.BufferGeometry[]} */ const parts = [];
  const [high, half] = [98, 4.4];
  const steps = 14;
  for (let k = 0; k < steps; k++) {
    const [y0, y1] = [(k / steps) * high, ((k + 1) / steps) * high];
    const [r0, r1] = [y0, y1].map((y) => half * (1.35 - 0.55 * (y / high)));
    const at = (/** @type {number} */ i, /** @type {number} */ r, /** @type {number} */ y) => [((i & 1) ^ (i >> 1 & 1) ? r : -r), y, i & 2 ? r : -r];
    for (let i = 0; i < 4; i++) {
      parts.push(limb(at(i, r0, y0), at(i, r1, y1), 0.42, 0.42, 5));
      parts.push(limb(at(i, r0, y0), at((i + 1) % 4, r1, y1), 0.2, 0.2, 4));
      parts.push(limb(at(i, r1, y1), at((i + 1) % 4, r1, y1), 0.26, 0.26, 4));
    }
  }
  parts.push(limb([0, high, 0], [0, high + 13, 0], 0.4, 0.1, 5));
  const tower = new THREE.Mesh(joined(parts, [colour]), solidMaterial(light));
  /** @type {THREE.Mesh[]} */
  const arms = [30, 52, 74].map((y) => {
    const long = 27 - wideAt(y);
    /** @type {THREE.BufferGeometry[]} */ const a = [];
    for (const d of [-1.3, 1.3]) for (const h of [0, 2.6]) a.push(limb([0, y + h, d], [long, y + h * 0.7, d * 0.8], 0.28, 0.24, 4));
    for (let k = 0; k < 7; k++) a.push(limb([(k / 7) * long, y, k % 2 ? -1.2 : 1.2], [((k + 1) / 7) * long, y + 2.1, k % 2 ? 1.2 : -1.2], 0.16, 0.16, 4));
    const mesh = new THREE.Mesh(joined(a, [colour]), tower.material);
    mesh.frustumCulled = false;
    return mesh;
  });
  tower.frustumCulled = false;
  const group = new THREE.Group();
  group.add(tower, ...arms);
  return { group, arms, high };
}

const PLUME_VERTEX = /* glsl */ `
  attribute vec4 aSelf;
  uniform float uPixel;
  varying float vAge;
  varying float vA;
  varying vec3 vAt;
  varying float vSeed;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vAt = world.xyz;
    vec4 view = viewMatrix * world;
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp(uPixel * aSelf.y / max(-view.z, 0.1), 1.0, 900.0);
    vAge = aSelf.w;
    vSeed = aSelf.x;
    vA = aSelf.z;
  }
`;

/** How high the ship is, metres, seconds since it left the ground: slow to begin, for it is heavy. @param {number} t */
export const heightAt = (t) => 2.1 * Math.max(0, t) ** 2.65;
/** And when it was at a height. @param {number} h */
const whenAt = (h) => (h / 2.1) ** (1 / 2.65);
/** How long the fire burns before it moves. */
export const LIT = 1.9;

export class Launch {
  /** @param {LightUniforms} light @param {{ x: number, y: number, z: number }} pad */
  constructor(light, pad) {
    this.light = light;
    this.pad = pad;
    this.group = new THREE.Group();
    this.hull = hull(light);
    this.tower = gantry(light);
    this.tower.group.position.set(pad.x - 27, pad.y, pad.z - 2);
    this.group.add(this.hull, this.tower.group);
    // A round floor under it, that the fire is let out of on both sides.
    const floor = new THREE.Mesh(joined([new THREE.CylinderGeometry(44, 47, 5, 40).translate(0, -2, 0)], [[0.30, 0.27, 0.27]]), solidMaterial(light));
    floor.position.set(pad.x - 6, pad.y, pad.z);
    this.group.add(floor);
    const rng = new Rng("evolve-film-launch");
    /** Every puff there will be: when it comes, where, the way it goes. */
    this.puffs = [
      ...Array.from({ length: 190 }, () => {
        const a = rng.range(0, 6.28);
        return { born: -LIT + 5.4 * rng.next() ** 1.25, high: 0, x: Math.cos(a), z: Math.sin(a) * 0.8, far: rng.range(30, 120), up: rng.range(1, 24) * rng.next(), size: rng.range(22, 46), seed: rng.next(), takes: rng.range(6, 10), much: 0.6 };
      }),
      ...Array.from({ length: 170 }, (_, k) => {
        const high = 4 + k * 4.6 + rng.range(-2, 2);
        return { born: whenAt(high) + 0.12, high, x: rng.normal() * 0.5, z: rng.normal() * 0.5, far: rng.range(8, 20), up: -6, size: rng.range(15, 24), seed: rng.next(), takes: rng.range(5, 8), much: 0.42 };
      }),
    ].sort((a, b) => a.born - b.born);
    const g = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(this.puffs.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.self = new THREE.BufferAttribute(new Float32Array(this.puffs.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.at);
    g.setAttribute("aSelf", this.self);
    this.plume = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...light, uTint: { value: new THREE.Vector3(0.50, 0.46, 0.44) }, uHot: { value: 3.2 } }, vertexShader: PLUME_VERTEX, fragmentShader: SMOKE_FRAGMENT, transparent: true, depthWrite: false }));
    this.plume.frustumCulled = false;
    this.plume.renderOrder = 5;
    this.group.add(this.plume);
  }

  /**
   * @param {number} since seconds since it left the ground
   * @param {number} time @param {Flames} flames @param {(k: number, x: number, y: number, z: number, much: number) => void} lit
   * @returns {number} how high it is
   */
  set(since, time, flames, lit) {
    const { x, y, z } = this.pad;
    const h = heightAt(since);
    const shake = ease(-LIT, -LIT + 0.6, since) * (1 - ease(1, 4, since)) * 0.12;
    this.hull.position.set(x + shake * Math.sin(time * 47), y + 0.4 + h, z);
    this.hull.rotation.set(0, 0.35 + 0.05 * Math.max(0, since), 0);
    // The arms swing away before it goes.
    this.tower.arms.forEach((arm, k) => (arm.rotation.y = 1.45 * ease(-LIT - 1.6 + k * 0.2, -0.5 + k * 0.1, since)));
    const { group, high } = this.tower;
    const night = 1 - ease(0.35, 0.95, this.light.uSunUp.value);
    for (let k = 0; k < 7; k++) for (const d of [-1, 1]) flames.add(group.position.x + d * 4, y + 8 + (k / 6.2) * (high - 8), z + 6, 2.4, 0.35 + 0.35 * night, 0.05);
    flames.add(group.position.x, y + high + 13, z, 4.5, 0.5 + 0.5 * Math.sin(time * 2.5), 0);
    // Lamps on the ground, turned on it while it waits.
    const waits = 1 - ease(-0.4, 1, since);
    for (const [k, [dx, dz]] of [[38, 34], [-30, 44], [16, 50]].entries()) {
      flames.add(x + dx, y + 3, z + dz, 4, 0.8 * waits);
      lit(4 + k, x + dx * 0.8, y + 16, z + dz * 0.8, 700 * waits);
    }

    // The fire: a white root under the hull, and a long tongue that flickers.
    const burn = ease(-LIT, -LIT + 0.7, since);
    const foot = y + h + 9;
    if (burn > 0) {
      const long = 26 + 34 * ease(0, 3, since);
      for (let k = 0; k < 34; k++) {
        const f = k / 34;
        const down = foot - f * long;
        if (down < y - 1) break;
        const beat = 1 + 0.18 * Math.sin(time * 37 + k * 2.1);
        flames.add(x + 0.8 * Math.sin(time * 29 + k * 1.7) * f, down, z, (9 + 10 * Math.sin(Math.min(1, f * 1.6) * Math.PI * 0.6)) * beat, 0.95 * burn * (1 - f) ** 1.3, -1);
      }
      for (let k = 0; k < 7; k++) flames.add(x, Math.max(y + 1, foot - k * 2.4), z, 8 - k * 0.7, 2.6 * burn * (1 - k / 8), -1);
      // Where it meets the floor it spreads.
      const near = burn * (1 - ease(10, 70, h));
      for (let k = 0; k < 14; k++) {
        const a = k * 0.45 + Math.sin(time * 9 + k) * 0.1;
        const r = 8 + 20 * ((time * 1.9 + k * 0.37) % 1);
        flames.add(x + Math.cos(a) * r, y + 2.5, z + Math.sin(a) * r, 15, 0.42 * near * (1 - r / 32), -1);
      }
      lit(1, x, Math.max(y + 6, foot - 14), z + 16, 3200 * burn * Math.exp(-Math.max(0, since) * 0.18));
      lit(2, x + 30, y + 10, z + 10, 1500 * near);
      lit(3, x - 34, y + 10, z + 10, 1500 * near);
    }

    this.puffs.forEach((p, k) => {
      const age = (since - p.born) / p.takes;
      if (age <= 0 || age >= 1) return this.self.setXYZW(k, 0, 0, 0, 1);
      const out = 1 - Math.exp(-age * 3.4);
      this.at.setXYZ(k, x + p.x * (p.high ? 2 : 9) + p.x * p.far * out + 7 * age * age, y + p.high + p.up * out + (p.high ? 0 : p.size * 0.22), z + p.z * (p.high ? 2 : 9) + p.z * p.far * out);
      this.self.setXYZW(k, p.seed, p.size * (0.45 + 1.5 * out), p.much * ease(0, 0.05, age) * (1 - ease(0.4, 1, age)), age * (p.high ? 1.2 : 0.75));
    });
    this.at.needsUpdate = this.self.needsUpdate = true;
    return h;
  }
}

/** Which way is up for a hull that flies: the way it goes, against straight up. @param {THREE.Object3D} hull @param {THREE.Vector3} way */
export const aimed = (hull, way) => hull.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...unit([way.x, way.y, way.z])));
