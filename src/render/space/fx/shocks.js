// @ts-check
// What a blow does besides burn: rings that race out over the ground, following its rise and fall, domes of
// pressed air, and rocks thrown up that tumble down again. Render-side only. Space: the planet frame.

import * as THREE from "three";
import { Rng } from "../../../core/rng.js";
import { beside, tangentAt } from "../../../core/space/sphere-walk.js";

/** Ground as drawn, from the planet's centre. @typedef {(x: number, y: number, z: number) => number} GroundRadius */

const RINGS = 7;
const AROUND = 72;
const ROCKS = 220;

const RING_VERTEX = /* glsl */ `
attribute float across; varying float vAcross;
void main() { vAcross = across; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RING_FRAGMENT = /* glsl */ `
uniform vec3 uColour; uniform float uFade; varying float vAcross;
void main() {
  float a = (pow(vAcross, 3.0) * 0.55 + exp(-pow((vAcross - 0.86) / 0.07, 2.0))) * smoothstep(1.0, 0.93, vAcross) * uFade;
  gl_FragColor = vec4(mix(uColour, vec3(1.0), pow(vAcross, 8.0) * 0.4) * a, 1.0);
}`;
const DOME_VERTEX = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-at.xyz); gl_Position = projectionMatrix * at; }`;
const DOME_FRAGMENT = /* glsl */ `
uniform vec3 uColour; uniform float uFade; varying vec3 vN; varying vec3 vV;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
  gl_FragColor = vec4(uColour * (rim + 0.04) * uFade, 1.0);
}`;

const m1 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const v1 = new THREE.Vector3();
const s1 = new THREE.Vector3();

export class Shocks {
  constructor() {
    this.group = new THREE.Group();
    this.rng = new Rng("ship-fx").fork("shocks");
    const index = [];
    for (let k = 0; k < AROUND; k++) for (const row of [0, 1]) {
      const a = k * 3 + row;
      const b = ((k + 1) % AROUND) * 3 + row;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    this.rings = Array.from({ length: RINGS }, () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(AROUND * 9), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("across", new THREE.BufferAttribute(new Float32Array(Array.from({ length: AROUND * 3 }, (_, i) => (i % 3) / 2)), 1));
      g.setIndex(index);
      const uniforms = { uColour: { value: new THREE.Color() }, uFade: { value: 0 } };
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -1200, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      const domeUniforms = { uColour: uniforms.uColour, uFade: { value: 0 } };
      const dome = new THREE.Mesh(DOME, new THREE.ShaderMaterial({ uniforms: domeUniforms, vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      dome.renderOrder = 6;
      mesh.visible = dome.visible = false;
      this.group.add(mesh, dome);
      return { mesh, dome, uniforms, domeUniforms, dir: [0, 1, 0], t: 1, seconds: 1, reach: 1, lift: 1, domed: false };
    });
    this.nextRing = 0;
    this.rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), ROCKS);
    this.rocks.frustumCulled = false;
    this.rocks.count = 0;
    this.group.add(this.rocks);
    /** @type {{ at: THREE.Vector3, v: THREE.Vector3, axis: THREE.Vector3, turn: number, spin: number, size: number, t: number, floor: number, fall: number, colour: THREE.Color }[]} */
    this.flying = [];
  }

  /**
   * A ring over the ground.
   * @param {ArrayLike<number>} dir @param {number} reach how far it runs, world units @param {number} seconds
   * @param {number} colour @param {boolean} [domed] with a dome of pressed air over it
   */
  ring(dir, reach, seconds, colour, domed = false) {
    const r = this.rings[this.nextRing++ % RINGS];
    Object.assign(r, { dir: [dir[0], dir[1], dir[2]], t: 0, seconds, reach, domed });
    r.uniforms.uColour.value.setHex(colour, THREE.LinearSRGBColorSpace);
  }

  /** @param {THREE.Vector3} at @param {number} n @param {number} speed @param {number} size @param {number} colour @param {number} fall @param {number} [rise] */
  throwRocks(at, n, speed, size, colour, fall, rise = 0.75) {
    const { rng } = this;
    const up = at.clone().normalize();
    for (let k = 0; k < n; k++) {
      if (this.flying.length >= ROCKS) this.flying.shift();
      const v = new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      v.addScaledVector(up, -v.dot(up)).normalize().multiplyScalar(rng.range(0.15, 0.8)).addScaledVector(up, rise * rng.range(0.6, 1.3)).multiplyScalar(speed * rng.range(0.5, 1.1));
      const shade = rng.range(0.7, 1.15);
      this.flying.push({ at: at.clone(), v, axis: new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), turn: 0, spin: rng.range(-9, 9), size: size * rng.range(0.35, 1.2), t: 0, floor: at.length(), fall, colour: new THREE.Color(colour).multiplyScalar(shade) });
    }
  }

  /** @param {number} dt @param {GroundRadius} groundRadius @param {number} radius the planet's, world units */
  update(dt, groundRadius, radius) {
    for (const r of this.rings) {
      const was = r.t;
      r.t = Math.min(1, r.t + dt / r.seconds);
      r.mesh.visible = r.t < 1;
      r.dome.visible = r.domed && r.t < 0.7;
      if (was >= 1 || r.t >= 1) continue;
      const out = (1 - (1 - r.t) ** 2.2) * r.reach;
      const inner = Math.max(0, out - r.reach * 0.3);
      const t = tangentAt([0.3, 0.9, 0.2], r.dir);
      const at = /** @type {Float32Array} */ (r.mesh.geometry.attributes.position.array);
      for (let k = 0; k < AROUND; k++) {
        const a = (k / AROUND) * Math.PI * 2;
        for (let j = 0; j < 3; j++) {
          const s = (inner + ((out - inner) * j) / 2) / radius;
          const q = beside(r.dir, t, Math.cos(a) * s, Math.sin(a) * s);
          const h = groundRadius(q[0], q[1], q[2]) + 1.5 + r.reach * 0.02;
          const o = (k * 3 + j) * 3;
          at[o] = q[0] * h;
          at[o + 1] = q[1] * h;
          at[o + 2] = q[2] * h;
        }
      }
      r.mesh.geometry.attributes.position.needsUpdate = true;
      r.uniforms.uFade.value = (1 - r.t) ** 1.3 * 0.9;
      if (r.dome.visible) {
        v1.set(r.dir[0], r.dir[1], r.dir[2]);
        r.dome.position.copy(v1).multiplyScalar(groundRadius(v1.x, v1.y, v1.z));
        r.dome.scale.setScalar(Math.max(0.01, out * 0.8));
        r.domeUniforms.uFade.value = (1 - r.t / 0.7) ** 1.5 * 0.8;
      }
    }
    let n = 0;
    for (const f of this.flying) {
      f.t += dt;
      f.v.addScaledVector(v1.copy(f.at).normalize(), -f.fall * dt);
      f.at.addScaledVector(f.v, dt);
      f.turn += f.spin * dt;
      if (f.t > 6 || (f.t > 0.3 && f.at.length() < f.floor - 2)) {
        f.t = Infinity;
        continue;
      }
      m1.compose(f.at, q1.setFromAxisAngle(f.axis, f.turn), s1.setScalar(f.size));
      this.rocks.setMatrixAt(n, m1);
      this.rocks.setColorAt(n++, f.colour);
    }
    this.flying = this.flying.filter((f) => f.t < Infinity);
    this.rocks.count = n;
    this.rocks.visible = n > 0;
    if (!n) return;
    this.rocks.instanceMatrix.needsUpdate = true;
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
  }

  clear() {
    this.flying = [];
    for (const r of this.rings) r.t = 1;
  }
}
const DOME = new THREE.SphereGeometry(1, 40, 20);
