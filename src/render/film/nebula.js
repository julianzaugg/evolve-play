// @ts-check
// The home star's birth, in the system's own frame: a cloud that falls flat into a turning disc, the gaps its
// worlds sweep in it, the star that takes light in the middle and clears it, and the ring that the world is made of.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { NOISE, SoftPass, TO_SCREEN } from "./film-noise.js";

const LAYERS = 22;
const GRIT = 9000;
const ROCKS = 420;
const INNER = 7;

const DISC_VERTEX = /* glsl */ `
  varying vec3 vAt;
  void main() {
    vec4 at = modelMatrix * vec4(position, 1.0);
    vAt = at.xyz;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

const DISC_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOuter;
  uniform float uCloud;
  uniform float uFlat;
  uniform float uCleared;
  uniform float uLight;
  uniform float uFlare;
  uniform float uLevel;
  uniform vec2 uGaps[8];
  varying vec3 vAt;
  ${NOISE}
  ${TO_SCREEN}
  void main() {
    float r = length(vAt.xz);
    float a = atan(vAt.z, vAt.x);
    float in01 = clamp((r - ${INNER.toFixed(1)}) / (uOuter - ${INNER.toFixed(1)}), 0.0, 1.0);
    // The inside goes round faster, and winds what is in it into long streaks. Two copies, each let wind for a while and
    // faded for the other, so the winding never becomes a groove.
    float turn = 26.0 / pow(max(r, 6.0), 1.05);
    float gas = 0.0;
    for (int k = 0; k < 2; k++) {
      float age = fract(uTime / 16.0 + float(k) * 0.5);
      float w = 1.0 - abs(age * 2.0 - 1.0);
      float b = a + turn * (age - 0.5) * 16.0 * 0.32 - 2.6 * log(r);
      vec3 q = vec3(cos(b) * 2.4, sin(b) * 2.4, log(r) * mix(2.4, 6.5, uFlat)) + float(k) * 31.0;
      // Each sheet its own part of the cloud, alike enough to its neighbours to join them.
      q += vec3(0.0, uLevel, uLevel * 0.6) * mix(4.2, 0.5, uFlat);
      gas += w * fbm(q + 0.9 * fbm(q * 1.9));
    }
    float dust = smoothstep(mix(0.36, 0.27, uFlat), 0.78, gas);
    // Fine rings, once it lies flat.
    dust *= 1.0 - 0.45 * uFlat * smoothstep(0.35, 0.75, noise(vec3(r * 0.55, 0.0, 3.0)));
    for (int k = 0; k < 8; k++) {
      if (uGaps[k].x <= 0.0) continue;
      float off = abs(r - uGaps[k].x) / uGaps[k].y;
      dust *= 1.0 - smoothstep(0.35, 0.85, uFlat) * 0.94 * exp(-off * off);
    }
    // The young star's wind blows it away from the middle out.
    dust *= smoothstep(uCleared * 1.25 - 0.22, uCleared * 1.25 + 0.05, in01 + 0.12 * gas);
    dust *= smoothstep(0.0, mix(0.30, 0.03, uFlat), in01 + 0.10 * (gas - 0.5) * (1.0 - uFlat)) * pow(1.0 - in01, 0.7);
    // A cloud is a ball before it is a disc: the sheets above and below reach less far.
    dust *= 1.0 - (1.0 - uFlat) * smoothstep(0.25, 1.0, in01 + abs(uLevel) * 0.55);
    float near = exp(-in01 * 7.0);
    vec3 colour = mix(vec3(0.13, 0.10, 0.34), vec3(0.72, 0.20, 0.07), exp(-in01 * 3.0));
    colour = mix(colour, vec3(1.0, 0.55, 0.20), near);
    colour += vec3(0.30, 0.05, 0.16) * smoothstep(0.55, 0.8, gas) * (1.0 - near);
    float lit = 0.75 * (1.0 - uFlat) + 0.16 + uLight * (0.30 + 1.6 * near) + uFlare * (0.5 + 2.6 * near);
    // Seen edge on it is thick; a layer seen flat is a veil.
    vec3 way = normalize(vAt - cameraPosition);
    float veil = mix(0.34, 0.15, abs(way.y));
    float close = smoothstep(0.0, 26.0, distance(vAt, cameraPosition));
    colour = 1.0 - exp(-colour * lit * (0.6 + gas) * vec3(1.35, 1.2, 1.1));
    float much = dust * uCloud * veil * close * exp(-uLevel * uLevel * 2.2);
    gl_FragColor = vec4(toScreen(colour) * much, 0.0);
  }
`;

const GRIT_VERTEX = /* glsl */ `
  attribute vec4 aOrbit;
  uniform float uTime;
  uniform float uPixel;
  uniform float uShow;
  uniform float uCleared;
  uniform float uOuter;
  uniform float uLight;
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    float r = aOrbit.x;
    float a = aOrbit.y - uTime * 9.0 / pow(r, 1.1);
    vec3 at = vec3(cos(a) * r, aOrbit.z * r * 0.018, sin(a) * r);
    vec4 view = viewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * view;
    float d = max(-view.z, 0.1);
    gl_PointSize = clamp(uPixel * 0.10 * aOrbit.w / d, 1.0, 7.0);
    float in01 = (r - ${INNER.toFixed(1)}) / (uOuter - ${INNER.toFixed(1)});
    vColour = mix(vec3(1.0, 0.72, 0.45), vec3(0.62, 0.62, 0.8), smoothstep(0.0, 0.5, in01)) * (0.25 + uLight);
    vAlpha = uShow * (1.0 - 0.75 * uCleared) * smoothstep(1.0, 8.0, d) * (1.0 - smoothstep(180.0, 420.0, d)) * 0.7;
  }
`;

const GRIT_FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vColour, (1.0 - smoothstep(0.3, 1.0, r)) * vAlpha);
    #include <colorspace_fragment>
  }
`;

const ROCK_VERTEX = /* glsl */ `
  attribute float aHot;
  varying vec3 vNormal2;
  varying float vHot;
  varying vec3 vPlace;
  void main() {
    vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vNormal2 = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    vPlace = position;
    vHot = aHot;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

const ROCK_FRAGMENT = /* glsl */ `
  uniform vec3 uSun;
  uniform float uShow;
  varying vec3 vNormal2;
  varying vec3 vPlace;
  varying float vHot;
  ${NOISE}
  void main() {
    float lit = max(0.0, dot(normalize(vNormal2), uSun));
    vec3 stone = mix(vec3(0.11, 0.09, 0.08), vec3(0.30, 0.25, 0.21), fbm(vPlace * 3.0));
    vec3 colour = stone * (0.05 + 1.5 * lit) + vec3(1.0, 0.34, 0.06) * vHot * vHot * (0.5 + 0.9 * fbm(vPlace * 4.0 + 9.0));
    gl_FragColor = vec4(colour, uShow);
    #include <colorspace_fragment>
  }
`;

/** The fine stuff of the ring round the world being made. */
const DUST_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uMuch;
  uniform float uSwept;
  uniform vec3 uSun;
  uniform vec3 uWorld;
  uniform float uRadius;
  varying vec3 vOwn;
  varying vec3 vAt;
  ${NOISE}
  void main() {
    float r = length(vOwn.xz);
    float a = atan(vOwn.z, vOwn.x);
    // Streaks drawn out along the way round, wound by the inside's haste: two of them, each fading for the other.
    float grain = 0.0;
    for (int k = 0; k < 2; k++) {
      float age = fract(uTime / 9.0 + float(k) * 0.5);
      float b = a - (age - 0.5) * 9.0 * 1.15 / pow(r, 1.5);
      grain += (1.0 - abs(age * 2.0 - 1.0)) * (0.65 * fbm(vec3(cos(b) * 2.2, sin(b) * 2.2, r * 5.0) + float(k) * 17.0) + 0.45 * noise(vec3(cos(b) * 9.0, sin(b) * 9.0, r * 24.0) + float(k) * 5.0));
    }
    float dust = smoothstep(0.38, 0.86, grain) * smoothstep(uSwept, uSwept + 0.35, r) * (1.0 - smoothstep(3.0, 4.75, r));
    // The world's shadow lies across it.
    vec3 off = vAt - uWorld;
    float behind = -dot(off, uSun);
    float shade = behind > 0.0 ? smoothstep(0.92, 1.08, length(off + uSun * behind) / uRadius) : 1.0;
    vec3 way = normalize(vAt - cameraPosition);
    float through = pow(max(0.0, dot(way, uSun)), 3.0);
    vec3 c = vec3(1.0, 0.52, 0.22) * (0.22 + 1.1 * through) * shade + vec3(1.0, 0.30, 0.06) * 0.35 * exp(-(r - 1.0) * 3.0);
    gl_FragColor = vec4(c, dust * min(1.0, uMuch * 1.6) * 0.75);
    #include <colorspace_fragment>
  }
`;

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const at = new THREE.Vector3();
const size = new THREE.Vector3();

export class Nebula {
  /**
   * @param {string} seed
   * @param {import("../../core/space/system.js").StarSystem} system
   */
  constructor(seed, system) {
    const rng = new Rng(seed).fork("film-nebula");
    this.outer = Math.max(190, Math.min(420, (system.planets[system.home]?.a ?? 60) * 4.2));
    const home = system.planets[system.home];
    const gaps = system.planets.filter((p) => p.a < this.outer * 0.92).slice(0, 8).map((p) => new THREE.Vector2(p.a, p === home ? p.a * 0.11 : p.a * 0.06 + p.radius));
    while (gaps.length < 8) gaps.push(new THREE.Vector2(0, 1));
    this.scene = new THREE.Scene();
    this.shared = { uTime: { value: 0 }, uOuter: { value: this.outer }, uCloud: { value: 0 }, uFlat: { value: 0 }, uCleared: { value: 0 }, uLight: { value: 0 }, uFlare: { value: 0 }, uGaps: { value: gaps }, uPixel: { value: 1000 }, uShow: { value: 0 } };
    const sheet = new THREE.RingGeometry(INNER, this.outer, 160, 1).rotateX(-Math.PI / 2);
    /** @type {{ mesh: THREE.Mesh, level: number }[]} */
    this.layers = [];
    for (let k = 0; k < LAYERS; k++) {
      const level = (k / (LAYERS - 1)) * 2 - 1;
      const material = new THREE.ShaderMaterial({
        uniforms: { ...this.shared, uLevel: { value: level } },
        vertexShader: DISC_VERTEX,
        fragmentShader: DISC_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      });
      const mesh = new THREE.Mesh(sheet, material);
      this.layers.push({ mesh, level });
      this.scene.add(mesh);
    }
    const orbit = new Float32Array(GRIT * 4);
    for (let k = 0; k < GRIT; k++) orbit.set([INNER + (this.outer - INNER) * rng.next() ** 1.5, rng.range(0, Math.PI * 2), rng.normal(), rng.range(0.5, 2.2)], k * 4);
    const grit = new THREE.BufferGeometry();
    grit.setAttribute("position", new THREE.BufferAttribute(new Float32Array(GRIT * 3), 3));
    grit.setAttribute("aOrbit", new THREE.BufferAttribute(orbit, 4));
    this.grit = new THREE.Points(grit, new THREE.ShaderMaterial({ uniforms: this.shared, vertexShader: GRIT_VERTEX, fragmentShader: GRIT_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.grit.frustumCulled = false;
    this.gritScene = new THREE.Scene();
    this.gritScene.add(this.grit);
    this.soft = new SoftPass(3, THREE.CustomBlending);
    Object.assign(this.soft.material, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

    // What stands in the cloud hides what is behind it.
    const solid = new THREE.MeshBasicMaterial({ colorWrite: false });
    const ball = new THREE.SphereGeometry(1, 48, 24);
    this.starBall = new THREE.Mesh(ball, solid);
    this.worldBall = new THREE.Mesh(ball, solid);
    this.starBall.renderOrder = this.worldBall.renderOrder = -1;
    this.starBall.scale.setScalar(system.star.radius);
    this.scene.add(this.starBall, this.worldBall);

    // Rocks: a lumpy ball, turned and stretched differently each time.
    const lump = new THREE.IcosahedronGeometry(1, 2);
    const p = /** @type {THREE.BufferAttribute} */ (lump.getAttribute("position"));
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      const s = 1 + 0.26 * Math.sin(x * 3.1 + 1) * Math.sin(y * 2.7 + 2) + 0.16 * Math.sin(z * 5.3 + x * 2);
      p.setXYZ(k, x * s, y * s, z * s);
    }
    lump.computeVertexNormals();
    this.hot = new THREE.InstancedBufferAttribute(new Float32Array(ROCKS), 1);
    lump.setAttribute("aHot", this.hot);
    this.rockUniforms = { uSun: { value: new THREE.Vector3(1, 0, 0) }, uShow: { value: 0 } };
    this.rocks = new THREE.InstancedMesh(lump, new THREE.ShaderMaterial({ uniforms: this.rockUniforms, vertexShader: ROCK_VERTEX, fragmentShader: ROCK_FRAGMENT, transparent: true }), ROCKS);
    this.rocks.frustumCulled = false;
    this.rockScene = new THREE.Scene();
    const cover = new THREE.Mesh(ball, solid);
    cover.renderOrder = -1;
    this.rockCover = cover;
    this.rockScene.add(cover, this.rocks);
    /** Each rock's place in the ring: how far out, where round, how far off its plane, and when it is swept up. */
    this.ring = Array.from({ length: ROCKS }, () => {
      const far = 1.45 + 2.9 * rng.next() ** 0.8;
      return { far, round: rng.range(0, Math.PI * 2), off: rng.normal() * 0.010, last: 0.08 + 0.30 * (far - 1.45) / 2.9 + rng.range(0, 0.12), size: 0.005 + 0.030 * rng.next() ** 4, spin: new THREE.Vector3(rng.normal(), rng.normal(), rng.normal()).normalize(), rate: rng.range(0.2, 0.9), stretch: rng.range(0.6, 1) };
    });
    this.tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.10, 0, -0.07));
    this.dustUniforms = { uTime: { value: 0 }, uMuch: { value: 0 }, uSwept: { value: 1 }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uWorld: { value: new THREE.Vector3() }, uRadius: { value: 1 } };
    this.dust = new THREE.Mesh(new THREE.RingGeometry(1.02, 4.8, 160, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.dustUniforms, vertexShader: "varying vec3 vOwn; varying vec3 vAt; void main() { vOwn = position; vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }", fragmentShader: DUST_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false;
    this.rockScene.add(this.dust);
  }

  /**
   * The cloud and its grit.
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera the system's
   * @param {number} t seconds into the film
   * @param {ReturnType<typeof import("./voyage.js").fallAt>} f
   * @param {THREE.Vector3} world where the world is
   * @param {number} radius how large it is now
   */
  renderCloud(renderer, camera, t, f, world, radius) {
    if (f.cloud <= 0) return;
    const u = this.shared;
    u.uTime.value = t;
    u.uCloud.value = f.cloud;
    u.uFlat.value = f.flat;
    u.uCleared.value = f.cleared;
    u.uLight.value = f.starlight;
    u.uFlare.value = f.flare;
    u.uShow.value = f.cloud * f.flat;
    u.uPixel.value = renderer.domElement.height;
    const thick = this.outer * (0.34 * (1 - f.flat) + 0.012);
    for (const { mesh, level } of this.layers) {
      mesh.position.y = level * thick;
      // The far layers first, whichever side it is seen from.
      mesh.renderOrder = Math.round((camera.position.y > 0 ? level : -level) * 100);
    }
    this.starBall.visible = f.starlight > 0.5;
    this.worldBall.position.copy(world);
    this.worldBall.scale.setScalar(Math.max(1e-3, radius * 0.96));
    this.soft.render(renderer, this.scene, camera);
    renderer.clearDepth();
    renderer.render(this.gritScene, camera);
  }

  /**
   * What the world is made of: one flat ring, all going one way, the inside sooner round than the outside. It is swept
   * up from within, and thins till there is none.
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera the system's
   * @param {number} t
   * @param {number} much 0..1 how much of it there is
   * @param {THREE.Vector3} world
   * @param {number} radius
   */
  renderRing(renderer, camera, t, much, world, radius) {
    if (much <= 0) return;
    this.ring.forEach((r, k) => {
      // Each goes round at the pace of its distance, and at its time comes gently in to the world.
      const in01 = Math.min(1, Math.max(0, (1 - much) * 1.5 - r.last));
      const d = (r.far + (1.0 - r.far) * in01 ** 1.6) * (0.35 + 0.65 * radius);
      const a = r.round + (t * 1.15) / r.far ** 1.5 + in01 * 1.4;
      at.set(Math.cos(a) * d, r.off * d * (1 - in01), Math.sin(a) * d).applyQuaternion(this.tilt).add(world);
      const shown = in01 >= 1 ? 0 : Math.min(1, much * 3);
      size.set(r.size, r.size * r.stretch, r.size * (0.6 + 0.4 * r.stretch)).multiplyScalar(shown);
      m.compose(at, q.setFromAxisAngle(r.spin, t * r.rate + k), size);
      this.rocks.setMatrixAt(k, m);
      this.hot.setX(k, in01 > 0 ? 0.35 + 0.65 * in01 : 0);
    });
    this.rocks.instanceMatrix.needsUpdate = true;
    this.hot.needsUpdate = true;
    this.rockUniforms.uSun.value.copy(world).negate().normalize();
    this.rockUniforms.uShow.value = 1;
    this.rockCover.position.copy(world);
    this.rockCover.scale.setScalar(radius * 0.99);
    const u = this.dustUniforms;
    u.uTime.value = t;
    u.uMuch.value = much;
    u.uSwept.value = 1.15 + 3.2 * (1 - much);
    u.uSun.value.copy(this.rockUniforms.uSun.value);
    u.uWorld.value.copy(world);
    u.uRadius.value = radius;
    this.dust.position.copy(world);
    this.dust.quaternion.copy(this.tilt);
    this.dust.scale.setScalar(0.35 + 0.65 * radius);
    renderer.clearDepth();
    renderer.render(this.rockScene, camera);
  }

  dispose() {
    this.soft.dispose();
    for (const s of [this.scene, this.gritScene, this.rockScene]) {
      s.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
        o.geometry.dispose();
        /** @type {THREE.Material} */ (o.material).dispose();
      });
    }
    this.rocks.dispose();
  }
}
