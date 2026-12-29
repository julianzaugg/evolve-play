// @ts-check
// What was thrown out of a broken world and never fell back: pieces of its crust hanging over the breach,
// turning slowly, their undersides lit by the molten rock below. Render-side only, placed by the world's seed.
//
// Space: the planet frame (world units, the planet's centre at the origin).

import * as THREE from "three";
import { Rng } from "../../core/rng.js";

const PIECES = 110;

const VERTEX = /* glsl */ `
attribute vec4 iPlace;
attribute vec4 iTurn;
uniform vec3 uFrom;
uniform float uOut;
uniform float uClock;
varying vec3 vN;
varying vec3 vWorld;
varying float vShade;
mat3 about(vec3 a, float t) {
  float c = cos(t); float s = sin(t); vec3 q = a * (1.0 - c);
  return mat3(q.x * a.x + c, q.x * a.y + s * a.z, q.x * a.z - s * a.y, q.y * a.x - s * a.z, q.y * a.y + c, q.y * a.z + s * a.x, q.z * a.x + s * a.y, q.z * a.y - s * a.x, q.z * a.z + c);
}
void main() {
  mat3 m = about(iTurn.xyz, iTurn.w * uClock + iTurn.w * 40.0);
  // They come up out of the breach, and then hang there.
  vec3 at = mix(uFrom, iPlace.xyz, uOut) + m * position * iPlace.w;
  vN = m * normal;
  vWorld = at;
  vShade = 0.75 + 0.5 * fract(iTurn.w * 97.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;
const FRAGMENT = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uFrom;
uniform float uHeat;
varying vec3 vN;
varying vec3 vWorld;
varying float vShade;
void main() {
  vec3 n = normalize(vN);
  vec3 lit = vec3(0.105, 0.08, 0.07) * vShade * (max(dot(n, uSun), 0.0) * 1.5 + 0.06);
  vec3 down = normalize(uFrom - vWorld);
  lit += vec3(1.0, 0.24, 0.05) * pow(max(dot(n, down), 0.0), 1.6) * (0.22 + uHeat);
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Rubble {
  /** @param {{ value: THREE.Vector3 }} sun the planet view's */
  constructor(sun) {
    this.uniforms = { uSun: sun, uFrom: { value: new THREE.Vector3() }, uOut: { value: 1 }, uClock: { value: 0 }, uHeat: { value: 0 } };
    /** @type {THREE.Mesh | null} */
    this.mesh = null;
    this.key = "";
    /** Seconds since they were thrown out. */
    this.age = Infinity;
  }

  /**
   * Hang the pieces over a world's breach, or clear them away where there is none.
   * @param {THREE.Object3D} scene @param {string} seed @param {import("../../core/planet.js").PlanetParams} p
   */
  set(scene, seed, p) {
    const b = p.breach;
    const key = b ? `${seed}:${b.dir.join()}` : "";
    if (key === this.key) return;
    this.key = key;
    this.dispose();
    if (!b) return;
    const rng = new Rng(seed).fork("rubble");
    const up = new THREE.Vector3(b.dir[0], b.dir[1], b.dir[2]).normalize();
    const side = new THREE.Vector3(up.y, -up.x, 0.3).cross(up).normalize();
    const other = new THREE.Vector3().crossVectors(up, side);
    const place = new Float32Array(PIECES * 4);
    const turn = new Float32Array(PIECES * 4);
    const at = new THREE.Vector3();
    for (let k = 0; k < PIECES; k++) {
      const a = rng.range(0, Math.PI * 2);
      const out = b.radius * 1.15 * Math.sqrt(rng.next());
      // Few big ones, many small; the big ones hang lowest.
      const size = b.radius * (0.012 + 0.13 * rng.next() ** 5);
      const high = b.radius * (0.16 + 0.75 * rng.next() ** 1.7) + size;
      at.copy(up).multiplyScalar(p.radius).addScaledVector(side, Math.cos(a) * out).addScaledVector(other, Math.sin(a) * out);
      at.setLength(p.radius + high);
      place.set([at.x, at.y, at.z, size], k * 4);
      const axis = new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      turn.set([axis.x, axis.y, axis.z, rng.range(0.015, 0.12) * (rng.chance(0.5) ? 1 : -1)], k * 4);
    }
    const lump = new THREE.SphereGeometry(1, 22, 15);
    const p3 = lump.attributes.position;
    for (let i = 0; i < p3.count; i++) {
      at.fromBufferAttribute(p3, i);
      // A slab with bitten sides, not a ball.
      const n = Math.sin(at.x * 5 + 1) * Math.sin(at.y * 6 + 2) * Math.sin(at.z * 5.5) + 0.5 * Math.sin(at.x * 11 + at.z * 9 + at.y * 7);
      at.multiplyScalar(1 + 0.24 * n);
      p3.setXYZ(i, at.x, at.y * 0.62, at.z * 0.85);
    }
    lump.computeVertexNormals();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", p3);
    g.setAttribute("normal", lump.attributes.normal);
    g.setIndex(lump.index);
    g.setAttribute("iPlace", new THREE.InstancedBufferAttribute(place, 4));
    g.setAttribute("iTurn", new THREE.InstancedBufferAttribute(turn, 4));
    g.instanceCount = PIECES;
    this.uniforms.uFrom.value.copy(up).multiplyScalar(p.radius - b.depth);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /** @param {number} dt seconds */
  update(dt) {
    if (!this.mesh) return;
    this.age += dt;
    const u = this.uniforms;
    u.uClock.value += dt * (1 + 9 * Math.exp(-this.age * 0.35));
    u.uOut.value = 1 - Math.exp(-this.age * 0.75);
    u.uHeat.value = 0.9 * Math.exp(-this.age * 0.12);
  }

  dispose() {
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    /** @type {THREE.Material} */ (this.mesh.material).dispose();
    this.mesh = null;
  }
}
