// @ts-check
// The ship's beams: each tool's own light between the ship and the ground, as flames that writhe, threads that
// wind or rings that climb. A sheath of turbulent light round a bright core, drawn on two tubes that bend.
// Render-side only. Space: the planet frame.

import * as THREE from "three";

/**
 * @typedef {object} BeamStyle
 * @property {number} colour
 * @property {number} core the colour of its middle
 * @property {number} wide radius as a share of the view's distance
 * @property {number} foot how much wider it is at the ground than at the ship
 * @property {number} writhe 0 straight .. 1 a whipping flame
 * @property {number} rough 0 smooth light .. 1 torn like fire
 * @property {number} rings 0..1 how much of it is rings
 * @property {number} flow which way it runs and how fast: above 0 to the ground
 */

/** @type {Readonly<Record<string, BeamStyle>>} */
export const BEAMS = Object.freeze({
  warm: { colour: 0xff5a12, core: 0xffe9a0, wide: 0.017, foot: 1.9, writhe: 1, rough: 1, rings: 0, flow: 2.6 },
  cool: { colour: 0x3fa9ff, core: 0xe8fbff, wide: 0.015, foot: 2.2, writhe: 0.45, rough: 0.7, rings: 0.15, flow: 1.7 },
  thicken: { colour: 0x9fd8ff, core: 0xffffff, wide: 0.02, foot: 1.6, writhe: 0.6, rough: 0.8, rings: 0.35, flow: -1.5 },
  thin: { colour: 0xa678ff, core: 0xf0e2ff, wide: 0.018, foot: 3, writhe: 0.7, rough: 0.6, rings: 0.4, flow: -2.4 },
  flood: { colour: 0x58c8ff, core: 0xf2fdff, wide: 0.008, foot: 1.5, writhe: 0.2, rough: 0.2, rings: 0.8, flow: 1.2 },
  drain: { colour: 0x2fe0c8, core: 0xe6fffa, wide: 0.018, foot: 2.6, writhe: 0.8, rough: 0.5, rings: 0.5, flow: -2 },
  take: { colour: 0xf0e23a, core: 0xffffd8, wide: 0.02, foot: 2.4, writhe: 0.05, rough: 0.1, rings: 0.75, flow: -1.3 },
  raise: { colour: 0x86e84a, core: 0xf6ffd2, wide: 0.014, foot: 3.2, writhe: 0.12, rough: 0.35, rings: 0.8, flow: -1.6 },
  lower: { colour: 0xffa02e, core: 0xfff1c8, wide: 0.014, foot: 3.2, writhe: 0.12, rough: 0.35, rings: 0.8, flow: 1.6 },
  level: { colour: 0x4fd9e8, core: 0xecffff, wide: 0.014, foot: 4.4, writhe: 0.02, rough: 0.25, rings: 0.55, flow: 0.7 },
  laser: { colour: 0xff1638, core: 0xffd9dc, wide: 0.0065, foot: 0.8, writhe: 0.05, rough: 0.25, rings: 0.12, flow: 7 },
});

const VERTEX = /* glsl */ `
uniform float uTime; uniform float uFoot; uniform float uWrithe; uniform float uLong; uniform float uFlow;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main() {
  // y runs from the ground (0) to the ship (1); the tube is held at both ends and whips between.
  float y = position.y;
  float r = mix(uFoot, 0.55, smoothstep(0.0, 1.0, y)) * (0.35 + 0.65 * smoothstep(0.0, 0.06, 1.0 - y));
  float hold = sin(3.14159 * clamp(y, 0.0, 1.0));
  float s = uTime * 9.0 * sign(uFlow);
  vec2 bend = vec2(sin(y * 7.0 + s) + 0.6 * sin(y * 15.0 + s * 1.7), cos(y * 8.3 + s * 1.1) + 0.6 * sin(y * 13.0 + s * 1.5 + 2.0)) * uWrithe * 1.5 * hold;
  vec4 at = modelViewMatrix * vec4(position.x * r + bend.x, y, position.z * r + bend.y, 1.0);
  vN = normalize((modelViewMatrix * vec4(normalize(vec3(position.x, 0.0, position.z)), 0.0)).xyz);
  vV = normalize(-at.xyz);
  vUv = vec2(uv.x, y);
  gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = /* glsl */ `
uniform vec3 uColour; uniform vec3 uCore; uniform float uTime; uniform float uFade; uniform float uRough; uniform float uRings; uniform float uFlow; uniform float uLong; uniform float uSharp;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p, float wrap) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, wrap); float b = mod(i.x + 1.0, wrap);
  return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
}
void main() {
  // Brightest where the tube is looked straight through, nothing at its edge.
  float through = pow(abs(dot(normalize(vN), normalize(vV))), uSharp);
  float run = vUv.y * uLong + uTime * uFlow * 3.2;
  float n = noise(vec2(vUv.x * 5.0 + vUv.y * 2.0, run), 5.0) * 0.6 + noise(vec2(vUv.x * 11.0, run * 2.1), 11.0) * 0.4;
  float torn = mix(1.0, smoothstep(0.22, 0.78, n) * 1.5, uRough);
  float ring = pow(0.5 + 0.5 * sin(run * 2.2), 6.0);
  float a = through * torn * mix(1.0, 0.25 + 1.6 * ring, uRings) * uFade;
  a *= smoothstep(0.0, 0.025, vUv.y);
  vec3 c = mix(uColour, uCore, clamp(through * through * (0.25 + 0.75 * n) * 1.15, 0.0, 1.0));
  gl_FragColor = vec4(c * a, 1.0);
}`;

const Y = new THREE.Vector3(0, 1, 0);
const way = new THREE.Vector3();

export class Beam {
  constructor() {
    this.group = new THREE.Group();
    this.time = { value: 0 };
    this.fade = 0;
    this.style = BEAMS.warm;
    const tube = new THREE.CylinderGeometry(1, 1, 1, 18, 36, true).translate(0, 0.5, 0);
    this.layers = [[1, 1.5, 0.75], [0.34, 1, 1]].map(([wide, sharp, bright]) => {
      const uniforms = {
        uTime: this.time,
        uColour: { value: new THREE.Color() },
        uCore: { value: new THREE.Color() },
        uFade: { value: 0 },
        uFoot: { value: 1 },
        uWrithe: { value: 0 },
        uRough: { value: 0 },
        uRings: { value: 0 },
        uFlow: { value: 1 },
        uLong: { value: 6 },
        uSharp: { value: sharp },
      };
      const mesh = new THREE.Mesh(tube, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      mesh.renderOrder = 7;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, uniforms, wide, bright };
    });
  }

  /**
   * @param {string} tool the tool at work, or "" to let the last one fade
   * @param {THREE.Vector3} ground @param {THREE.Vector3} ship
   * @param {number} dist of the view from the ground
   * @param {number} dt
   */
  update(tool, ground, ship, dist, dt) {
    const on = !!BEAMS[tool];
    if (on) this.style = BEAMS[tool];
    this.time.value += dt;
    this.fade += ((on ? 1 : 0) - this.fade) * Math.min(1, dt * (on ? 16 : 9));
    this.group.visible = this.fade > 0.02;
    if (!this.group.visible) return;
    const s = this.style;
    way.copy(ship).sub(ground);
    const long = Math.max(1e-3, way.length());
    way.divideScalar(long);
    const flick = 1 + 0.12 * Math.sin(this.time.value * 31) * Math.sin(this.time.value * 17);
    for (const { mesh, uniforms: u, wide, bright } of this.layers) {
      const r = s.wide * dist * wide * flick * (0.5 + 0.5 * this.fade);
      mesh.position.copy(ground);
      mesh.quaternion.setFromUnitVectors(Y, way);
      mesh.scale.set(r, long, r);
      // The core bends with the sheath, though it is thinner.
      u.uWrithe.value = s.writhe / wide;
      u.uColour.value.setHex(s.colour, THREE.LinearSRGBColorSpace);
      u.uCore.value.setHex(s.core, THREE.LinearSRGBColorSpace);
      u.uFade.value = this.fade * bright;
      u.uFoot.value = s.foot;
      u.uRough.value = s.rough;
      u.uRings.value = s.rings;
      u.uFlow.value = s.flow;
      u.uLong.value = Math.min(14, (long / (s.wide * dist)) * 0.3);
    }
  }
}
