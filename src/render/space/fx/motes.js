// @ts-check
// Fire, smoke, sparks, dust and steam over a world: one pool of soft puffs, moved here and drawn in one call.
// Each is a square facing the camera; a fast one is drawn out along its way. Fire adds its light to what is
// behind it and smoke covers it, both in the same draw (premultiplied alpha). Render-side: chance here is not
// the simulation's, so it comes from a stream of its own.
//
// Space: the planet frame (world units, the planet's centre at the origin), so "up" is away from the origin.

import * as THREE from "three";
import { Rng } from "../../../core/rng.js";

const MOST = 3200;
const FLOATS = 12;

/**
 * @typedef {object} Mote
 * @property {THREE.Vector3} at
 * @property {THREE.Vector3} [v] world units a second
 * @property {number} life seconds
 * @property {number} from size at first, across
 * @property {number} to and at the end
 * @property {number} colour
 * @property {number} [turns] the colour it turns to
 * @property {number} [alpha]
 * @property {number} [glow] 1 adds light, 0 covers
 * @property {number} [drag] share of its speed lost in a second
 * @property {number} [fall] world units a second a second downwards; below 0 it rises
 * @property {number} [drawn] how far it is drawn out along its way, seconds of travel
 */

const VERTEX = /* glsl */ `
attribute vec4 iPlace;
attribute vec4 iTint;
attribute vec4 iWay;
varying vec2 vUv;
varying vec4 vTint;
varying float vGlow;
varying float vSeed;
varying float vLong;
void main() {
  vec4 view = viewMatrix * vec4(iPlace.xyz, 1.0);
  float size = iPlace.w * 0.5;
  vec2 way = (mat3(viewMatrix) * iWay.xyz).xy;
  float far = length(way);
  vec2 along = far > 1e-4 ? way / far : vec2(1.0, 0.0);
  view.xy += along * position.x * (size + far) + vec2(-along.y, along.x) * position.y * size;
  gl_Position = projectionMatrix * view;
  vUv = position.xy;
  vTint = iTint;
  vGlow = floor(iWay.w) / 100.0;
  vSeed = fract(iWay.w) * 40.0;
  vLong = far / max(size, 1e-4);
}`;
const FRAGMENT = /* glsl */ `
uniform vec3 uSunView;
uniform float uDay;
varying vec2 vUv;
varying vec4 vTint;
varying float vGlow;
varying float vSeed;
varying float vLong;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  float a;
  vec3 c = vTint.rgb;
  if (vLong > 0.6) {
    // A streak, brightest in its middle.
    a = (1.0 - r2) * (1.0 - r2);
    c = mix(c, vec3(1.0), a * a * vGlow * 0.8);
  } else {
    float n = noise(vUv * 1.9 + vSeed) * 0.65 + noise(vUv * 4.3 - vSeed) * 0.35;
    a = 1.0 - smoothstep(0.12, 1.0, r2 + (n - 0.5) * 0.95);
    // Smoke is a lit ball; fire is hottest in the middle.
    vec3 q = normalize(vec3(vUv + (n - 0.5) * 0.7, sqrt(max(0.05, 1.0 - r2))));
    float lit = 0.5 + 0.62 * clamp(dot(q, uSunView) * 0.6 + 0.4, 0.0, 1.0);
    c = mix(c * lit * (0.22 + 0.78 * uDay), c + vec3(0.35, 0.28, 0.12) * a * n, vGlow);
  }
  a *= vTint.a;
  gl_FragColor = vec4(c * a, a * (1.0 - vGlow));
}`;

const c1 = new THREE.Color();
const c2 = new THREE.Color();
const v1 = new THREE.Vector3();

export class Motes {
  constructor() {
    this.rng = new Rng("ship-fx").fork("motes");
    const f = (n = 1) => new Float32Array(MOST * n);
    this.at = f(3);
    this.v = f(3);
    this.age = f().fill(1);
    this.life = f().fill(1);
    this.sizes = f(2);
    this.colours = f(6);
    /** alpha, glow, drag, fall, drawn, seed */
    this.ways = f(6);
    this.next = 0;
    this.high = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(MOST * FLOATS), FLOATS, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iPlace", new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    g.setAttribute("iTint", new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    g.setAttribute("iWay", new THREE.InterleavedBufferAttribute(this.buffer, 4, 8));
    g.instanceCount = 0;
    this.uniforms = { uSunView: { value: new THREE.Vector3(0, 1, 0) }, uDay: { value: 1 } };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  /** A number between two. @param {number} a @param {number} b */
  range(a, b) {
    return a + (b - a) * this.rng.next();
  }

  /** @param {Mote} m */
  add(m) {
    const i = this.next;
    this.next = (this.next + 1) % MOST;
    this.high = Math.max(this.high, i + 1);
    this.at.set([m.at.x, m.at.y, m.at.z], i * 3);
    this.v.set(m.v ? [m.v.x, m.v.y, m.v.z] : [0, 0, 0], i * 3);
    this.age[i] = 0;
    this.life[i] = m.life;
    this.sizes.set([m.from, m.to], i * 2);
    // (Drawn as written: these colours are the screen's.)
    c1.setHex(m.colour, THREE.LinearSRGBColorSpace);
    c2.setHex(m.turns ?? m.colour, THREE.LinearSRGBColorSpace);
    this.colours.set([c1.r, c1.g, c1.b, c2.r, c2.g, c2.b], i * 6);
    this.ways.set([m.alpha ?? 1, m.glow ?? 0, m.drag ?? 0, m.fall ?? 0, m.drawn ?? 0, this.rng.next()], i * 6);
  }

  /**
   * A way out from the ground: mostly up, or mostly along it.
   * @param {THREE.Vector3} up unit @param {number} speed @param {number} rise 0 along the ground .. 1 straight up
   */
  outward(up, speed, rise) {
    const v = new THREE.Vector3(this.range(-1, 1), this.range(-1, 1), this.range(-1, 1)).normalize();
    v.addScaledVector(up, -v.dot(up)).normalize();
    return v.multiplyScalar(Math.sqrt(Math.max(0, 1 - rise * rise))).addScaledVector(up, rise).multiplyScalar(speed);
  }

  /** @param {number} dt @param {THREE.Camera} camera @param {THREE.Vector3} sun @param {number} day 0..1 */
  update(dt, camera, sun, day) {
    this.uniforms.uSunView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
    this.uniforms.uDay.value = day;
    const out = /** @type {Float32Array} */ (this.buffer.array);
    let n = 0;
    let high = 0;
    for (let i = 0; i < this.high; i++) {
      if (this.age[i] >= this.life[i]) continue;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) continue;
      high = i + 1;
      const o = i * 3;
      const w = i * 6;
      const [alpha, glow, drag, fall, drawn, seed] = this.ways.subarray(w, w + 6);
      const keep = Math.exp(-drag * dt);
      v1.set(this.at[o], this.at[o + 1], this.at[o + 2]).normalize().multiplyScalar(fall * dt);
      this.v[o] = this.v[o] * keep - v1.x;
      this.v[o + 1] = this.v[o + 1] * keep - v1.y;
      this.v[o + 2] = this.v[o + 2] * keep - v1.z;
      for (let k = 0; k < 3; k++) this.at[o + k] += this.v[o + k] * dt;
      const p = n++ * FLOATS;
      const grown = 1 - (1 - t) * (1 - t);
      out[p] = this.at[o];
      out[p + 1] = this.at[o + 1];
      out[p + 2] = this.at[o + 2];
      out[p + 3] = this.sizes[i * 2] + (this.sizes[i * 2 + 1] - this.sizes[i * 2]) * grown;
      for (let k = 0; k < 3; k++) out[p + 4 + k] = this.colours[w + k] + (this.colours[w + 3 + k] - this.colours[w + k]) * Math.min(1, t * 1.5);
      // In quickly, out slowly.
      out[p + 7] = alpha * Math.min(1, t * 14) * (1 - t) ** (glow > 0.5 ? 0.8 : 1.2);
      out[p + 8] = this.v[o] * drawn;
      out[p + 9] = this.v[o + 1] * drawn;
      out[p + 10] = this.v[o + 2] * drawn;
      out[p + 11] = Math.round(glow * 100) + Math.min(0.99, seed);
    }
    this.high = high;
    /** @type {THREE.InstancedBufferGeometry} */ (this.mesh.geometry).instanceCount = n;
    this.mesh.visible = n > 0;
    this.count = n;
    if (!n) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, n * FLOATS);
    this.buffer.needsUpdate = true;
  }

  clear() {
    this.age.fill(1);
    this.life.fill(1);
    this.high = 0;
    this.mesh.visible = false;
  }
}
