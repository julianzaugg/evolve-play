// @ts-check
// Life grows in the sea before any of it leaves, for the introduction: soft drifting things over a floor of coiling
// growth, then swimmers in shoals, then something great that hunts them, and at last the slope up to the light, where
// the shore begins. The swimmers are in `film-swimmers.js`.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { coatMaterial } from "./film-coat.js";
import { Flesh } from "./film-flesh.js";
import { corals, trees, tufts } from "./film-growth.js";
import { LIGHT, lightUniforms } from "./film-light.js";
import { rough } from "./film-land.js";
import { glider, hunter, minnow } from "./film-swimmers.js";
import { curve, ease } from "./voyage.js";

export const DEEP_SECONDS = 12;
const SHOAL = 130;
const JELLIES = 26;

/** How high the sea floor is: it climbs ahead, to a shore. @param {number} x @param {number} z */
export function floorAt(x, z) {
  const d = -z;
  return -17 + 0.0032 * Math.max(0, d) ** 1.75 + (rough(x * 0.06 + 3, z * 0.06, 4) - 0.45) * 5 + 0.02 * Math.abs(x);
}

const FLOOR_FRAGMENT = /* glsl */ `
  ${LIGHT}
  varying vec3 vAt;
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN);
    float a = fbm(vAt * 0.7);
    vec3 own = mix(vec3(0.05, 0.05, 0.055), vec3(0.20, 0.155, 0.12), a) * (0.7 + 0.5 * noise(vAt * 6.0));
    own = mix(own, vec3(0.07, 0.035, 0.05), smoothstep(0.45, 0.65, fbm(vAt * 0.16 + 5.0)) * 0.8);
    vec3 c = own * (seaAt(vec3(0.0, 1.0, 0.0)) * (3.0 + 2.0 * n.y) + vec3(1.0, 0.80, 0.52) * dancing(vAt) * max(0.0, n.y) * 0.9 * uSunUp);
    gl_FragColor = vec4(hazed(c, vAt), 1.0);
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  ${LIGHT}
  varying vec3 vAt;
  void main() {
    vec3 ray = normalize(vAt - cameraPosition);
    vec3 c = seaAt(ray);
    // The skin of the sea from below: bright straight up, a mirror of the dark further off, and never still.
    if (ray.y > 0.02) {
      vec2 p = ray.xz / ray.y;
      float near = smoothstep(0.05, 0.6, ray.y);
      float folds = pow(1.0 - abs(noise(vec3(p * 2.6 + uTime * 0.12, uTime * 0.3)) + noise(vec3(p * 5.1 - uTime * 0.1, uTime * 0.4)) - 1.0), 5.0);
      c += (vec3(0.10, 0.17, 0.17) + vec3(0.9, 0.6, 0.3) * pow(max(0.0, dot(ray, uSun)), 7.0)) * folds * near * uSunUp;
    }
    // Shafts, that lean and wander.
    vec3 side = normalize(cross(uSun, vec3(0.0, 0.0, 1.0)));
    vec3 other = cross(uSun, side);
    vec2 at = vec2(atan(dot(ray, side), dot(ray, uSun)), atan(dot(ray, other), dot(ray, uSun)));
    float turn = atan(at.y, at.x);
    float shaft = noise(vec3(turn * 9.0, uTime * 0.10, 1.0)) * 0.6 + noise(vec3(turn * 23.0, uTime * 0.16, 5.0)) * 0.4;
    c += vec3(0.34, 0.30, 0.20) * pow(shaft, 4.0) * exp(-length(at) * 1.25) * uSunUp * 1.5;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const JELLY_VERTEX = /* glsl */ `
  attribute vec4 aSelf;
  uniform float uTime;
  varying vec3 vAt;
  varying vec3 vN;
  varying float vDown;
  varying float vSeed;
  void main() {
    // A bell that draws in and opens, with threads that trail after.
    float beat = sin(uTime * (1.5 + aSelf.x) + aSelf.x * 40.0);
    vec3 p = position;
    float down = max(0.0, -p.y);
    float open = 1.0 + 0.16 * beat * smoothstep(-0.9, 0.2, p.y);
    p.xz *= open;
    p.y *= 1.0 - 0.12 * beat * step(-0.4, p.y);
    p.x += 0.20 * down * sin(uTime * 1.1 + down * 1.9 + aSelf.x * 30.0);
    p.z += 0.20 * down * cos(uTime * 0.9 + down * 1.6 + aSelf.x * 17.0);
    p = p * aSelf.y;
    p.y += 0.35 * aSelf.y * sin(uTime * (1.5 + aSelf.x) + aSelf.x * 40.0 - 0.9) + uTime * 0.10;
    vec4 at = instanceMatrix * vec4(p, 1.0);
    vAt = at.xyz;
    vN = mat3(instanceMatrix) * normal;
    vDown = down;
    vSeed = aSelf.x;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;
const JELLY_FRAGMENT = /* glsl */ `
  ${LIGHT}
  uniform float uShown;
  varying vec3 vAt;
  varying vec3 vN;
  varying float vDown;
  varying float vSeed;
  void main() {
    vec3 way = normalize(vAt - cameraPosition);
    float d = distance(vAt, cameraPosition);
    float edge = pow(max(0.0, 1.0 - abs(dot(normalize(vN + 1e-4), way))), 1.7);
    vec3 cool = mix(vec3(0.16, 0.36, 0.44), vec3(0.44, 0.24, 0.34), step(0.55, vSeed));
    vec3 c = cool * (0.10 + 0.9 * edge) * 0.8 + vec3(1.0, 0.62, 0.30) * edge * pow(max(0.0, dot(way, uSun) * 0.5 + 0.5), 3.0) * 1.2;
    float ribs = 0.72 + 0.28 * sin(vAt.y * 22.0);
    c *= mix(ribs, 0.55, step(0.45, vDown)) * exp(-vDown * 0.55) * uSunUp * uShown;
    gl_FragColor = vec4(c * exp(-d * uHaze * 1.4) * smoothstep(1.0, 5.0, d), 1.0);
  }
`;

const MOTE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  uniform vec3 uEye;
  varying float vA;
  void main() {
    // A box of specks that goes along with the eye.
    vec3 at = position * 26.0 + vec3(sin(uTime * 0.2 + position.y * 9.0), uTime * 0.12, cos(uTime * 0.17 + position.x * 9.0));
    at = mod(at - uEye + 13.0, 26.0) - 13.0 + uEye;
    vec4 view = viewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * view;
    float d = -view.z;
    gl_PointSize = clamp(uPixel * (0.012 + 0.03 * fract(position.x * 71.0)) / max(d, 0.4), 1.0, 26.0);
    vA = smoothstep(0.4, 2.0, d) * (1.0 - smoothstep(7.0, 13.0, d)) * min(1.0, 7.0 / gl_PointSize);
  }
`;
const MOTE_FRAGMENT = "uniform float uSunUp; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.42, 0.40, 0.32) * (1.0 - smoothstep(0.3, 1.0, r)) * vA * 0.30 * uSunUp, 1.0); }";

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s3 = new THREE.Vector3();
const e = new THREE.Euler();

/** The eye: along over the floor, then up the slope to the light. */
const PATH = Object.freeze({
  z: curve([[0, 10], [6, -9], [9, -24], [12, -52]]),
  y: curve([[0, -9.5], [5, -10.2], [8.4, -8.6], [12, -0.6]]),
  up: curve([[0, 0.10], [5, 0.04], [8.6, 0.16], [12, 0.62]]),
});

export class Deep {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
    this.light = lightUniforms();
    this.light.uSea.value = 1;
    this.light.uHaze.value = 0.021;
    this.light.uSun.value.set(0.22, 0.72, -0.66).normalize();
    const rng = new Rng("evolve-film-deep");
    const own = (/** @type {string} */ fragmentShader) => new THREE.ShaderMaterial({
      uniforms: this.light, fragmentShader, side: THREE.DoubleSide,
      vertexShader: "varying vec3 vAt; varying vec3 vN; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * at; }",
    });
    const g = new THREE.PlaneGeometry(190, 190, 190, 190).rotateX(-Math.PI / 2).translate(0, 0, -60);
    const at = g.getAttribute("position");
    for (let k = 0; k < at.count; k++) at.setY(k, floorAt(at.getX(k), at.getZ(k)));
    g.computeVertexNormals();
    const water = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), own(WATER_FRAGMENT));
    /** @type {THREE.ShaderMaterial} */ (water.material).depthWrite = false;
    water.renderOrder = -2;
    this.water = water;
    this.scene.add(water, new THREE.Mesh(g, own(FLOOR_FRAGMENT)));

    // What grows there.
    this.rise = { value: 1 };
    const [high, low] = [[...corals(this.light, "evolve-film-corals"), ...trees(this.light, "evolve-film-deep").slice(0, 3)], [...corals(this.light, "evolve-film-corals-2"), ...tufts(this.light, "evolve-film-deep-2")]];
    [...high, ...low].forEach((g, i) => {
      // (Those that are tall come first.)
      const n = i < high.length ? 0 : 9;
      const many = n < 5 ? 22 : 62;
      const mesh = new THREE.InstancedMesh(g, coatMaterial(this.light, { sway: 2.4, rise: this.rise, rough: 5 }), many);
      for (let k = 0; k < many; k++) {
        const z = 6 - 88 * rng.next();
        const side = rng.chance(0.5) ? 1 : -1;
        // The way down the middle is kept clear of what is tall.
        const x = side * ((n < 5 ? 5 : 1.5) + 26 * rng.next() ** 1.4);
        const size = (n < 5 ? rng.range(4, 9) : rng.range(0.7, 2.4)) * (1 - 0.5 * ease(-50, -80, z));
        mesh.setMatrixAt(k, m.compose(p.set(x, floorAt(x, z) - 0.1, z), q.setFromEuler(e.set(0, rng.range(0, 6.28), 0)), s3.setScalar(size)));
      }
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    });

    // Soft things, adrift.
    /** @type {THREE.Vector2[]} */
    const line = [];
    for (let k = 0; k <= 18; k++) line.push(new THREE.Vector2(0.001 + 0.46 * Math.sin((k / 18) * 2.75) ** 0.8 * (1 + 0.55 * Math.cos((k / 18) * 8.5)), 1.05 - (k / 18) * 1.75));
    const bell = new THREE.LatheGeometry(line, 36);
    // Three-sided, and turned a little on itself.
    const bp = bell.getAttribute("position");
    for (let k = 0; k < bp.count; k++) {
      const [x, y, z] = [bp.getX(k), bp.getY(k), bp.getZ(k)];
      const a = Math.atan2(z, x) + 0.7 * y;
      const r = Math.hypot(x, z) * (1 + 0.34 * Math.cos(3 * a));
      bp.setXYZ(k, Math.cos(a) * r, y, Math.sin(a) * r);
    }
    bell.computeVertexNormals();
    /** @type {THREE.BufferGeometry[]} */
    const pieces = [bell];
    for (let k = 0; k < 3; k++) {
      // A broad frill from each side.
      const a = (k / 3) * Math.PI * 2 - 0.4;
      const long = 1.5 + k * 0.35;
      const frill = new THREE.PlaneGeometry(0.34, long, 6, 18);
      const fp = frill.getAttribute("position");
      for (let i = 0; i < fp.count; i++) {
        const down = 0.5 - fp.getY(i) / long;
        fp.setX(i, fp.getX(i) * (0.35 + 1.5 * Math.sin(down * 2.8)));
        fp.setZ(i, 0.09 * Math.sin(fp.getX(i) * 16 + down * 11));
      }
      frill.computeVertexNormals();
      pieces.push(frill.rotateY(a).translate(Math.cos(a) * 0.3, -0.55 - long / 2, Math.sin(a) * 0.3));
    }
    const flat = pieces.map((one) => one.toNonIndexed());
    const jelly = new THREE.InstancedBufferGeometry();
    for (const name of ["position", "normal"]) {
      const all = flat.map((one) => /** @type {Float32Array} */ (one.getAttribute(name).array));
      const whole = new Float32Array(all.reduce((s, a) => s + a.length, 0));
      let o = 0;
      for (const a of all) {
        whole.set(a, o);
        o += a.length;
      }
      jelly.setAttribute(name, new THREE.BufferAttribute(whole, 3));
    }
    const self = new Float32Array(JELLIES * 4);
    this.soft = { value: 1 };
    const jellies = new THREE.InstancedMesh(jelly, new THREE.ShaderMaterial({ uniforms: { ...this.light, uShown: this.soft }, vertexShader: JELLY_VERTEX, fragmentShader: JELLY_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), JELLIES);
    for (let k = 0; k < JELLIES; k++) {
      self.set([rng.next(), rng.range(0.35, 1.5), 0, 0], k * 4);
      const z = 1 - 46 * rng.next();
      jellies.setMatrixAt(k, m.compose(p.set(rng.range(-13, 13), rng.range(-12.5, -4), z), q.setFromEuler(e.set(rng.range(-0.4, 0.4), 0, rng.range(-0.4, 0.4))), s3.setScalar(1)));
    }
    jelly.setAttribute("aSelf", new THREE.InstancedBufferAttribute(self, 4));
    jellies.frustumCulled = false;
    jellies.renderOrder = 3;
    this.scene.add(jellies);

    const specks = new Float32Array(2600 * 3);
    for (let k = 0; k < specks.length; k++) specks[k] = rng.next();
    const dust = new THREE.BufferGeometry();
    dust.setAttribute("position", new THREE.BufferAttribute(specks, 3));
    const motes = new THREE.Points(dust, new THREE.ShaderMaterial({ uniforms: this.light, vertexShader: MOTE_VERTEX, fragmentShader: MOTE_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    motes.frustumCulled = false;
    motes.renderOrder = 4;
    this.scene.add(motes);

    this.flesh = new Flesh(this.light, 60000, { rough: 4 });
    this.scene.add(this.flesh.mesh);
    this.last = 0;
  }

  /** @param {number} s seconds from the scene's start */
  set(s) {
    this.last = s;
    const u = this.light;
    u.uTime.value = s + 20;
    // Out of the dark of the cells, and into the light at the end.
    u.uSunUp.value = 0.25 + 0.75 * ease(0, 2.6, s) + 1.5 * ease(9.6, 12, s);
    this.soft.value = 1 - 0.5 * ease(5, 8, s);
    const { flesh } = this;
    flesh.begin();
    for (let lane = 0; lane < 3; lane++) {
      const t = s - 1.6 - lane * 0.7;
      const x = -19 + t * (3.6 + lane * 0.2);
      const z = -25 - lane * 5 + 2 * Math.sin(t * 0.5 + lane);
      glider(flesh, [x, -10.6 + lane * 1.5 + 0.5 * Math.sin(t * 0.8 + lane), z], -0.22 * Math.cos(t * 0.5 + lane), 4.4 - lane * 0.6, s, lane);
    }
    // The shoal turns as one, and breaks round what comes for it.
    const hunt = { x: 27 - 6.4 * (s - 5.2), y: -8.2 + 0.5 * (s - 5.2), z: -41 - 1.6 * (s - 5.2) };
    hunter(flesh, [hunt.x, hunt.y, hunt.z], Math.PI - 0.13, 15, s, ease(5.4, 6.6, s) * (1 - ease(7.2, 8, s)));
    for (let k = 0; k < SHOAL; k++) {
      const [a, b, c] = [Math.sin(k * 12.9898) * 43758.5, Math.sin(k * 78.233) * 12543.1, Math.sin(k * 39.425) * 9123.7].map((v) => v - Math.floor(v));
      const t = s - a * 0.35;
      const cx = 17 - 3.0 * t + 3 * Math.sin(t * 0.7);
      const cy = -8.2 + 1.6 * Math.sin(t * 0.9 + 1);
      const cz = -37 + 4 * Math.sin(t * 0.55);
      const turn = t * 0.8 + a * 6.28;
      const r = 1 + 4.6 * b;
      let [x, y, z] = [cx + Math.cos(turn) * r * 1.25, cy + (c - 0.5) * 4.6, cz + Math.sin(turn) * r];
      const away = [x - hunt.x + 5, y - hunt.y, z - hunt.z];
      const far = Math.hypot(...away) || 1;
      const push = 7 * Math.exp(-((far / 5.5) ** 2));
      x += (away[0] / far) * push;
      y += (away[1] / far) * push * 0.7;
      z += (away[2] / far) * push;
      const way = Math.atan2(-(Math.cos(turn) * r * 0.8), -Math.sin(turn) * r * 1.0 - 2.6);
      minnow(flesh, [x, y, z], way, 0.8 + 0.5 * c, s * 13 + k, 0.15 * Math.sin(t + k), k);
    }
    flesh.end();
  }

  /** @param {THREE.WebGLRenderer} renderer @param {THREE.WebGLRenderTarget} to */
  render(renderer, to) {
    const cam = this.camera;
    const s = this.last;
    cam.aspect = to.width / to.height;
    cam.fov = cam.aspect < 1.2 ? 60 : 46;
    cam.position.set(1.2 * Math.sin(s * 0.22), PATH.y(s), PATH.z(s));
    cam.rotation.set(PATH.up(s), 0.05 * Math.sin(s * 0.3), 0.02 * Math.sin(s * 0.5));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.water.position.copy(cam.position);
    this.light.uEye.value.copy(cam.position);
    this.light.uPixel.value = to.height * 1.2;
    renderer.setRenderTarget(to);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(this.scene, cam);
  }

  dispose() {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      for (const one of Array.isArray(o.material) ? o.material : [o.material]) one.dispose();
    });
  }
}
