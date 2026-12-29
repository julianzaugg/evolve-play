// @ts-check
// Small things the introduction's scenes are made of: joined solids, bare burnt trunks, flames and lamps
// drawn as points of light, and smoke.

import * as THREE from "three";
import { LIGHT, WHOLE } from "./film-light.js";

/** @typedef {import("./film-light.js").LightUniforms} LightUniforms */
/** @typedef {import("./film-light.js").Shown} Shown */
/** @typedef {import("../../core/rng.js").Rng} Rng */

/** One shape out of many, in one colour or each its own. @param {THREE.BufferGeometry[]} parts @param {[number, number, number][]} [colours] sRGB 0..1 */
export function joined(parts, colours = []) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = flat.reduce((s, g) => s + g.getAttribute("position").count, 0);
  const out = new THREE.BufferGeometry();
  const colour = new Float32Array(count * 3);
  for (const name of ["position", "normal"]) {
    const all = new Float32Array(count * 3);
    let at = 0;
    flat.forEach((g, k) => {
      const a = /** @type {Float32Array} */ (g.getAttribute(name).array);
      all.set(a, at);
      const c = colours[k] ?? colours[0] ?? [0.3, 0.27, 0.25];
      for (let i = at; i < at + a.length; i += 3) colour.set(c, i);
      at += a.length;
    });
    out.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  out.setAttribute("color", new THREE.BufferAttribute(colour, 3));
  return out;
}

const Y = new THREE.Vector3(0, 1, 0);
/** A limb from one place to another. @param {number[]} a @param {number[]} b @param {number} ra @param {number} rb */
export function limb(a, b, ra, rb, sides = 7) {
  const [p, q] = [new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(b[0], b[1], b[2])];
  const way = q.clone().sub(p);
  const g = new THREE.CylinderGeometry(rb, ra, way.length(), sides, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, way.clone().normalize()));
  const mid = p.add(q).multiplyScalar(0.5);
  return g.translate(mid.x, mid.y, mid.z);
}

/** What is left of a tall coiling plant after a fire: a bent, broken stem. One unit tall. @param {Rng} rng */
export function burnt(rng) {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const a = rng.range(0, 6.28);
  let at = [0, -0.05, 0];
  let lean = 0.05;
  const steps = rng.int(3, 7);
  for (let k = 0; k < steps; k++) {
    lean += rng.range(0.02, 0.22);
    const to = [at[0] + Math.cos(a) * lean * 0.16, at[1] + 0.17, at[2] + Math.sin(a) * lean * 0.16];
    parts.push(limb(at, to, 0.045 * (1 - k * 0.12), 0.045 * (0.88 - k * 0.12)));
    if (k > 1 && rng.chance(0.6)) {
      const b = rng.range(0, 6.28);
      parts.push(limb(to, [to[0] + Math.cos(b) * 0.13, to[1] + rng.range(-0.03, 0.09), to[2] + Math.sin(b) * 0.13], 0.014, 0.003, 5));
    }
    at = to;
  }
  return joined(parts, [[0.12, 0.10, 0.10]]);
}

const FLAME_VERTEX = /* glsl */ `
  attribute vec4 aSelf;
  uniform float uPixel;
  uniform float uTime;
  varying float vA;
  varying float vSoft;
  void main() {
    vSoft = step(aSelf.w, -0.5);
    vec4 view = viewMatrix * modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    float want = uPixel * aSelf.x / max(-view.z, 0.01);
    gl_PointSize = clamp(want, 1.5, 700.0);
    // One smaller than a pixel is dimmer, not gone.
    vA = aSelf.y * min(1.0, want / 1.5) * (1.0 - max(0.0, aSelf.w) * (0.5 + 0.5 * sin(uTime * 11.0 + aSelf.z * 9.0) * sin(uTime * 7.3 + aSelf.z * 5.0)));
  }
`;
const FLAME_FRAGMENT = /* glsl */ `
  varying float vA;
  varying float vSoft;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = vSoft > 0.5 ? exp(-r * r * 5.0) - 0.007 : exp(-r * r * 60.0) * 5.0 + exp(-r * 5.0) * 0.5 * (1.0 - smoothstep(0.7, 1.0, r));
    if (a <= 0.0) discard;
    gl_FragColor = vec4(vec3(1.0, 0.50, 0.17) * a * vA, 1.0);
  }
`;

/** Points of light, laid out afresh each frame. */
export class Flames {
  /** @param {LightUniforms} light @param {number} most */
  constructor(light, most) {
    this.at = new THREE.BufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.self = new THREE.BufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.at);
    g.setAttribute("aSelf", this.self);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: light, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.most = most;
    this.count = 0;
  }

  begin() {
    this.count = 0;
  }

  /** @param {number} x @param {number} y @param {number} z @param {number} size metres @param {number} bright @param {number} [flicker] 0..1, or -1 for a soft blur of light with no heart to it */
  add(x, y, z, size, bright, flicker = 0) {
    if (this.count >= this.most || bright <= 0.001) return;
    this.at.setXYZ(this.count, x, y, z);
    this.self.setXYZW(this.count, size, bright, this.count * 0.37, flicker);
    this.count++;
  }

  end() {
    this.points.geometry.setDrawRange(0, this.count);
    this.points.visible = this.count > 0;
    this.at.needsUpdate = this.self.needsUpdate = true;
  }
}

const SMOKE_VERTEX = /* glsl */ `
  attribute vec4 aSelf;
  attribute vec4 aWay;
  uniform float uPixel;
  uniform float uTime;
  uniform float uShown;
  varying float vAge;
  varying float vA;
  varying vec3 vAt;
  varying float vSeed;
  void main() {
    // Each puff goes up from its place again and again.
    float age = fract(uTime / aWay.w + aSelf.x);
    vec3 at = position;
    at.y += aWay.y * pow(age, 0.8);
    at.x += aWay.x * age * age + sin(age * 5.0 + aSelf.x * 20.0) * aSelf.y * 0.25;
    at.z += aWay.z * age;
    vec4 world = modelMatrix * vec4(at, 1.0);
    vAt = world.xyz;
    vec4 view = viewMatrix * world;
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp(uPixel * aSelf.y * (0.35 + 1.5 * age) / max(-view.z, 0.1), 1.0, 620.0);
    vAge = age;
    vSeed = aSelf.x;
    vA = aSelf.z * uShown * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.45, 1.0, age));
  }
`;
export const SMOKE_FRAGMENT = /* glsl */ `
  ${LIGHT}
  uniform vec3 uTint;
  uniform float uHot;
  varying float vAge;
  varying float vA;
  varying vec3 vAt;
  varying float vSeed;
  void main() {
    vec3 at = upright(vAt);
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    float lump = noise(vec3(p * 2.2, vSeed * 40.0 + vAge * 1.5)) * 0.6 + noise(vec3(p * 5.0, vSeed * 70.0)) * 0.4;
    float a = (1.0 - smoothstep(0.25, 0.95, r + 0.55 * (lump - 0.5))) * vA;
    if (a < 0.003) discard;
    vec3 way = normalize(at - uEye);
    vec3 c = uTint * (skyAt(vec3(0.0, 0.5, 0.86)) * 2.2 + sunHue() * uSunUp * (0.25 + 1.1 * pow(max(0.0, dot(way, uSun)), 6.0)) * (0.4 + 0.6 * lump));
    c += vec3(1.0, 0.34, 0.07) * uHot * exp(-vAge * 7.0) * (0.5 + lump);
    gl_FragColor = vec4(hazed(c, at), a);
  }
`;

/**
 * Smoke that goes up from places.
 * @param {LightUniforms} light @param {Rng} rng
 * @param {{ x: number, y: number, z: number, wide: number, tall: number, much?: number, drift?: number, puffs?: number, takes?: number }[]} from
 * @param {{ tint?: [number, number, number], hot?: number, shown?: Shown }} [o] `hot` how brightly what burns lights its foot
 */
export function smoke(light, rng, from, { tint = [0.35, 0.33, 0.33], hot = 0, shown = WHOLE } = {}) {
  /** @type {number[]} */ const at = [];
  /** @type {number[]} */ const self = [];
  /** @type {number[]} */ const way = [];
  for (const f of from) {
    const n = f.puffs ?? 22;
    for (let k = 0; k < n; k++) {
      at.push(f.x + rng.normal() * f.wide * 0.22, f.y, f.z + rng.normal() * f.wide * 0.22);
      self.push((k + rng.next() * 0.7) / n, f.wide * rng.range(0.8, 1.3), f.much ?? 0.5, 0);
      way.push((f.drift ?? 0.4) * f.tall * rng.range(0.8, 1.2), f.tall * rng.range(0.85, 1.15), rng.normal() * f.wide * 0.4, f.takes ?? 9);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("aSelf", new THREE.Float32BufferAttribute(self, 4));
  g.setAttribute("aWay", new THREE.Float32BufferAttribute(way, 4));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...light, uTint: { value: new THREE.Vector3(...tint) }, uHot: { value: hot }, uShown: shown }, vertexShader: SMOKE_VERTEX, fragmentShader: SMOKE_FRAGMENT, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.renderOrder = 5;
  return points;
}
