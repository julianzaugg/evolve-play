// @ts-check
// The shield over a city: a bubble seen best at its rim, that flares where fire has just been taken and thins
// as it is worn down. Render-side only. Space: the city's own, its ground at the origin and up along Y.

import * as THREE from "three";

const VERTEX = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  vP = position;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-at.xyz);
  gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = /* glsl */ `
uniform vec3 uColour; uniform float uTime; uniform float uLeft; uniform float uHit;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
  // Slow bands climb it, so that it reads as held up and not as glass.
  float bands = 0.5 + 0.5 * sin(vP.y * 26.0 - uTime * 1.6);
  float a = (0.05 + 0.6 * rim + 0.05 * bands) * (0.35 + 0.65 * uLeft) + uHit * (0.22 + 0.4 * rim);
  a *= smoothstep(0.0, 0.05, uLeft + uHit);
  gl_FragColor = vec4(mix(uColour, vec3(1.0), uHit * 0.5) * a, a);
}`;

/** Unit dome, open below. @type {THREE.BufferGeometry | null} */
let dome = null;

export class CityShield {
  /** @param {number} radius of the ground it covers, world units */
  constructor(radius) {
    dome ??= new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
    this.uniforms = { uColour: { value: new THREE.Color(0x7fd4ff) }, uTime: { value: 0 }, uLeft: { value: 0 }, uHit: { value: 0 } };
    this.mesh = new THREE.Mesh(dome, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.mesh.scale.set(radius, radius * 0.92, radius);
    this.mesh.renderOrder = 5;
    this.left = -1;
  }

  /** @param {number} left 0..1 of its strength @param {number} dt */
  update(left, dt) {
    const u = this.uniforms;
    if (this.left >= 0 && left < this.left) u.uHit.value = 1;
    this.left = left;
    u.uHit.value = Math.max(0, u.uHit.value - dt * 2.2);
    u.uLeft.value = left;
    u.uTime.value += dt;
    this.mesh.visible = left > 0 || u.uHit.value > 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    /** @type {THREE.Material} */ (this.mesh.material).dispose();
  }
}
