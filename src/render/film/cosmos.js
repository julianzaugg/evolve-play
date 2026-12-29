// @ts-check
// The beginning: light, the fire that comes of it, and matter falling together into threads and knots as space
// opens. The thickest knot, straight ahead from the start, is where the player's own galaxy gathers: its gas falls in,
// turns and winds up its arms, and its stars take light, each on its way to where the game has it. The threads are not painted: each grain moves off its place on a grid by the pull of
// a field of ripples, as Zel'dovich worked out for the real thing, and where paths cross, matter piles up.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { NOISE, SoftPass, TO_SCREEN, screenPass } from "./film-noise.js";
import { BANG, SCENES, ease } from "./voyage.js";

const GRAINS = 320_000;
const RIPPLES = 42;
/** Half the width of the piece of space that is drawn; the camera flies from beyond its edge to its middle. */
const REACH = 1.9;
const GALAXIES = 320;
/** Light years to one of this scene's own units. */
const UNIT = 18_000;

const GRAIN_VERTEX = /* glsl */ `
  attribute vec3 aPull;
  attribute float aThin;
  uniform float uScale;
  uniform float uFallen;
  uniform float uHeat;
  uniform float uPixel;
  uniform float uShow;
  uniform float uHaze;
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    vec3 at = (position + aPull * uFallen) * uScale;
    vec4 view = viewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * view;
    float d = -view.z;
    // How far it is squeezed together here: thin where paths part, dense where they meet.
    float dense = clamp(1.0 / max(0.14, 1.0 + aThin * uFallen), 0.0, 5.0) / 5.0;
    float knot = pow(dense, 1.4);
    gl_PointSize = clamp(uPixel * (0.0011 + 0.0022 * knot + 0.004 * uHeat) / max(d, 0.02), 1.0, 5.0);
    // The same grains again, a few of them, as the glow of all the gas between.
    if (uHaze > 0.5) gl_PointSize = min(uPixel * (0.12 + 0.12 * knot) / max(d, 0.2), 420.0);
    vec3 hot = mix(vec3(1.0, 0.32, 0.08), vec3(1.0, 0.86, 0.66), uHeat);
    vec3 cold = mix(vec3(0.03, 0.05, 0.40), mix(vec3(0.22, 0.13, 0.95), vec3(1.0, 0.56, 0.22), smoothstep(0.25, 0.85, knot)), smoothstep(0.02, 0.30, knot));
    vColour = mix(cold, hot, smoothstep(0.0, 0.5, uHeat));
    vAlpha = uShow * mix(0.05 + 0.75 * knot, 0.35, uHeat) * smoothstep(0.12, 0.6, d) * (1.0 - smoothstep(2.4, 4.4, d));
    if (uHaze > 0.5) vAlpha *= 0.020 * (0.35 + knot) * (1.0 - uHeat) * smoothstep(0.25, 1.2, d);
  }
`;

const GRAIN_FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = exp(-r * r * 3.5) - 0.03;
    if (a <= 0.0) discard;
    gl_FragColor = vec4(vColour, a * vAlpha);
    #include <colorspace_fragment>
  }
`;

const GALAXY_VERTEX = /* glsl */ `
  attribute vec3 aLook;
  attribute float aSize;
  uniform float uScale;
  uniform float uPixel;
  uniform float uBorn;
  varying vec3 vLook;
  varying float vAlpha;
  varying float vBorn;
  void main() {
    vec4 view = viewMatrix * vec4(position * uScale, 1.0);
    gl_Position = projectionMatrix * view;
    float d = -view.z;
    float born = smoothstep(aLook.z * 0.5, aLook.z * 0.5 + 0.5, uBorn);
    vBorn = born;
    gl_PointSize = clamp(uPixel * aSize * (0.35 + 0.65 * born) / max(d, 0.02), 1.0, 420.0);
    vLook = aLook;
    vAlpha = born * smoothstep(0.03, 0.2, d) * (1.0 - smoothstep(2.4, 4.2, d));
  }
`;

const GALAXY_FRAGMENT = /* glsl */ `
  varying vec3 vLook;
  varying float vAlpha;
  varying float vBorn;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float c = cos(vLook.x * 6.2831);
    float s = sin(vLook.x * 6.2831);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    p.y /= 0.22 + 0.75 * vLook.y;
    float r = length(p);
    if (r > 1.0) discard;
    float arms = 0.5 + 0.5 * cos(2.0 * atan(p.y, p.x) - (2.0 + 5.0 * vBorn) * log(r + 0.06) + vLook.z * 6.0);
    arms = mix(0.5, arms, smoothstep(0.3, 0.9, vBorn));
    float disc = exp(-r * 3.4) * (0.35 + 0.65 * arms * smoothstep(0.08, 0.3, r)) * (1.0 - smoothstep(0.7, 1.0, r));
    float core = exp(-r * r * 60.0) * smoothstep(0.2, 0.8, vBorn);
    vec3 colour = mix(vec3(0.42, 0.45, 1.0), vec3(1.0, 0.76, 0.5), exp(-r * 5.0));
    gl_FragColor = vec4(colour, (disc * 0.9 + core) * vAlpha);
    #include <colorspace_fragment>
  }
`;

const FIRE = /* glsl */ `
  varying vec2 vUv;
  uniform float uSince;
  uniform float uAspect;
  ${NOISE}
  ${TO_SCREEN}
  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
    float r = length(p);
    float t = uSince;
    // The fire's edge goes past the screen's in the first moments; what is seen after is from inside it. All that is in
    // it opens with it: its billows grow and draw away, three depths of them at three paces.
    float edge = 0.02 + 2.8 * (1.0 - exp(-t * 2.6));
    float front = 1.0 - smoothstep(edge * 0.7, edge, r);
    float heat = exp(-t * 0.36);
    float glow = 0.0;
    float lace = 0.0;
    for (int k = 0; k < 3; k++) {
      float f = float(k);
      float open = 0.10 + (0.42 + 0.30 * f) * pow(t, 0.62);
      vec3 q = vec3(p / open * 0.62, 3.0 + f * 17.0 + t * 0.05);
      vec3 warp = vec3(fbm(q + 5.0), fbm(q + 11.0), fbm(q + 23.0)) - 0.5;
      float gas = fbm(q * 1.5 + warp * 2.6);
      glow += smoothstep(0.40, 0.78, gas) * (0.75 - 0.15 * f);
      lace += pow(1.0 - abs(2.0 * fbm(q * 1.9 + warp * 3.0 + 40.0) - 1.0), 12.0) * (0.8 - 0.2 * f);
    }
    glow = clamp(glow, 0.0, 1.5);
    vec3 ember = vec3(0.30, 0.012, 0.006) * glow + vec3(0.85, 0.10, 0.012) * glow * glow + vec3(1.0, 0.36, 0.06) * lace * 0.7;
    vec3 blaze = vec3(0.75, 0.16, 0.02) + vec3(1.0, 0.52, 0.16) * glow + vec3(1.0, 0.85, 0.6) * lace;
    vec3 colour = mix(ember, blaze, smoothstep(0.18, 0.85, heat));
    // The middle stays brightest, and the first instant is only light.
    colour += vec3(1.0, 0.72, 0.42) * exp(-r * r * (2.0 + t * 2.2)) * heat * 1.1;
    // Rolled off, so the brightest goes to pale gold and never to green.
    colour = 1.0 - exp(-colour * vec3(1.5, 1.25, 1.1));
    colour = mix(colour, vec3(1.0, 0.98, 0.95), clamp(exp(-t * 1.25) * 1.35, 0.0, 1.0));
    float thick = mix(clamp(glow * 0.9 + lace, 0.0, 1.0), 1.0, clamp(heat * 1.5 - 0.35, 0.0, 1.0));
    float alpha = front * thick * (1.0 - smoothstep(4.5, 10.5, t));
    alpha = max(alpha, exp(-t * 3.2) * exp(-r * 1.5));
    gl_FragColor = vec4(toScreen(colour), clamp(alpha, 0.0, 1.0));
  }
`;

/** A star of the player's galaxy, from gas far out to its own place. Distances in the galaxy's radii. */
const GATHER_VERTEX = /* glsl */ `
  attribute vec4 aSelf;
  uniform float uFormed;
  uniform float uPixel;
  uniform float uHaze;
  uniform float uShow;
  varying vec3 vC;
  ${NOISE}
  void main() {
    vec3 end = position;
    float r = length(end.xz) + 1e-3;
    float a = atan(end.z, end.x);
    // The middle falls in first and turns fastest, so the arms are wound up out of a slow swirl.
    float own = clamp(uFormed * 1.5 - 0.5 * min(r, 1.0), 0.0, 1.0);
    own = own * own * (3.0 - 2.0 * own);
    float left = 1.0 - own;
    a -= left * 2.3 / (0.25 + r);
    vec3 lumps = vec3(noise(end * 2.1 + 3.0), noise(end * 2.1 + 13.0), noise(end * 2.1 + 23.0)) - 0.5;
    float far = r * (1.0 + 1.5 * left) + 0.25 * left;
    vec3 at = vec3(cos(a) * far, end.y + aSelf.y * left * 0.42, sin(a) * far) + lumps * left * vec3(2.6, 1.4, 2.6);
    vec4 view = viewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * view;
    float d = max(1e-3, -view.z);
    // Gas first; a star takes light in it late, those in the middle soonest.
    float star = smoothstep(0.0, 0.25, own - 0.45 - 0.4 * aSelf.z);
    vec3 gas = mix(vec3(0.10, 0.17, 0.42), vec3(0.95, 0.42, 0.14), exp(-far * 2.4));
    vec3 lit = mix(vec3(0.42, 0.62, 1.0), vec3(1.0, 0.62, 0.30), exp(-r * 2.2));
    if (uHaze > 0.5) {
      float want = uPixel * (0.13 + 0.10 * left) / d;
      gl_PointSize = clamp(want, 1.0, 260.0);
      vC = mix(gas, lit, star * 0.5) * (0.0060 + 0.010 * own * exp(-r * 1.6) + 0.007 * left * exp(-far * 0.8)) * min(1.0, want * want) * uShow;
    } else {
      float want = uPixel * (0.0032 + 0.006 * star * pow(aSelf.x, 5.0)) / d;
      gl_PointSize = clamp(want, 1.0, 9.0);
      vC = mix(gas * 0.13, lit * (0.18 + 1.9 * pow(aSelf.x, 6.0)), star) * min(1.0, 0.25 + want) * uShow;
    }
  }
`;
const GATHER_FRAGMENT = "varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * max(0.0, exp(-r * r * 4.0) - 0.018), 1.0); }";

export class Cosmos {
  /** @param {import("../../core/space/galaxy.js").Galaxy} galaxy the player's own */
  constructor(galaxy) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 20);
    this.gather(galaxy);
    const rng = new Rng("evolve-first-light");
    const waves = Array.from({ length: RIPPLES }, (_, i) => {
      const k = 2.4 + 9.5 * (i / RIPPLES) ** 1.3;
      const y = rng.range(-1, 1);
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - y * y);
      return { x: Math.cos(a) * r * k, y: y * k, z: Math.sin(a) * r * k, k2: k * k, at: rng.range(0, Math.PI * 2), high: 0.30 * (2.6 / k) ** 0.3 };
    });
    // Where paths meet the most: that knot is put in the middle.
    let mid = [0, 0, 0];
    let ends = [0, 0, 0];
    let least = 0;
    for (let k = 0; k < 4000; k++) {
      const at = [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)];
      const go = [0, 0, 0];
      let spread = 0;
      for (const w of waves) {
        const turn = w.x * at[0] + w.y * at[1] + w.z * at[2] + w.at;
        const push = (w.high * Math.sin(turn)) / w.k2;
        go[0] += w.x * push;
        go[1] += w.y * push;
        go[2] += w.z * push;
        spread += w.high * Math.cos(turn);
      }
      if (spread >= least) continue;
      least = spread;
      mid = at;
      ends = at.map((v, i) => v + go[i] * 1.12);
    }
    const place = new Float32Array(GRAINS * 3);
    const pull = new Float32Array(GRAINS * 3);
    const thin = new Float32Array(GRAINS);
    for (let i = 0; i < GRAINS; i++) {
      const [x, y, z] = [mid[0] + rng.range(-REACH, REACH), mid[1] + rng.range(-REACH, REACH), mid[2] + rng.range(-REACH, REACH)];
      let [px, py, pz, spread] = [0, 0, 0, 0];
      for (const w of waves) {
        const turn = w.x * x + w.y * y + w.z * z + w.at;
        const push = (w.high * Math.sin(turn)) / w.k2;
        px += w.x * push;
        py += w.y * push;
        pz += w.z * push;
        spread += w.high * Math.cos(turn);
      }
      place.set([x - ends[0], y - ends[1], z - ends[2]], i * 3);
      pull.set([px, py, pz], i * 3);
      thin[i] = spread;
    }
    this.uniforms = { uScale: { value: 0 }, uFallen: { value: 0 }, uHeat: { value: 1 }, uPixel: { value: 1000 }, uShow: { value: 1 }, uBorn: { value: 0 }, uHaze: { value: 0 } };
    const additive = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };
    const grains = new THREE.BufferGeometry();
    grains.setAttribute("position", new THREE.BufferAttribute(place, 3));
    grains.setAttribute("aPull", new THREE.BufferAttribute(pull, 3));
    grains.setAttribute("aThin", new THREE.BufferAttribute(thin, 1));
    this.grains = new THREE.Points(grains, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: GRAIN_VERTEX, fragmentShader: GRAIN_FRAGMENT, ...additive }));
    this.grains.frustumCulled = false;
    const few = new THREE.BufferGeometry();
    for (const [name, all, n] of /** @type {const} */ ([["position", place, 3], ["aPull", pull, 3], ["aThin", thin, 1]])) few.setAttribute(name, new THREE.BufferAttribute(all.slice(0, Math.floor(GRAINS / 14) * n), n));
    this.haze = new THREE.Points(few, new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uHaze: { value: 1 } }, vertexShader: GRAIN_VERTEX, fragmentShader: GRAIN_FRAGMENT, ...additive }));
    this.haze.frustumCulled = false;

    // Other galaxies light where the most has fallen together, no two close by.
    const order = Array.from(thin.keys()).sort((a, b) => thin[a] - thin[b]);
    /** @type {number[]} */
    const spots = [];
    /** @type {number[]} */
    const looks = [];
    /** @type {number[]} */
    const sizes = [];
    for (const i of order) {
      if (sizes.length >= GALAXIES) break;
      const at = [0, 1, 2].map((k) => place[i * 3 + k] + pull[i * 3 + k]);
      // The middle is kept for our own.
      if (Math.hypot(at[0], at[1], at[2]) < 0.22) continue;
      let near = false;
      for (let k = 0; k < spots.length && !near; k += 3) near = Math.hypot(spots[k] - at[0], spots[k + 1] - at[1], spots[k + 2] - at[2]) < 0.10;
      if (near) continue;
      spots.push(...at);
      looks.push(rng.next(), rng.next(), rng.next());
      sizes.push(rng.range(0.035, 0.11));
    }
    const galaxies = new THREE.BufferGeometry();
    galaxies.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
    galaxies.setAttribute("aLook", new THREE.Float32BufferAttribute(looks, 3));
    galaxies.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
    this.galaxies = new THREE.Points(galaxies, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: GALAXY_VERTEX, fragmentShader: GALAXY_FRAGMENT, ...additive }));
    this.galaxies.frustumCulled = false;
    this.scene.add(this.haze, this.grains, this.galaxies);

    const fire = screenPass(FIRE, { uSince: { value: -1 }, uAspect: { value: 1 } }, { blending: THREE.NoBlending });
    this.soft = new SoftPass(2.5, THREE.NormalBlending);
    this.fire = fire.material;
    this.fireScene = new THREE.Scene();
    this.fireScene.add(fire.mesh);
  }

  /** The player's galaxy, on its way to being one. @param {import("../../core/space/galaxy.js").Galaxy} g */
  gather(g) {
    const rng = new Rng(g.seed).fork("film-gather");
    // In any order, so that the first few of them stand for all.
    const order = Uint32Array.from({ length: g.count }, (_, k) => k);
    for (let k = g.count - 1; k > 0; k--) {
      const n = rng.int(0, k + 1);
      [order[k], order[n]] = [order[n], order[k]];
    }
    const at = new Float32Array(g.count * 3);
    const self = new Float32Array(g.count * 4);
    order.forEach((from, k) => {
      at.set([g.x[from] / g.radius, g.y[from] / g.radius, g.z[from] / g.radius], k * 3);
      self.set([rng.next(), rng.normal(), rng.next(), 0], k * 4);
    });
    this.span = g.radius;
    this.gatherUniforms = { uFormed: { value: 0 }, uPixel: { value: 1000 }, uShow: { value: 1 }, uTurn: { value: 0 } };
    this.gathering = new THREE.Scene();
    for (const [n, haze] of [[Math.min(9000, g.count), 1], [g.count, 0]]) {
      const b = new THREE.BufferGeometry();
      b.setAttribute("position", new THREE.BufferAttribute(at.subarray(0, n * 3), 3));
      b.setAttribute("aSelf", new THREE.BufferAttribute(self.subarray(0, n * 4), 4));
      const p = new THREE.Points(b, new THREE.ShaderMaterial({ uniforms: { ...this.gatherUniforms, uHaze: { value: haze } }, vertexShader: GATHER_VERTEX, fragmentShader: GATHER_FRAGMENT, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      p.frustumCulled = false;
      this.gathering.add(p);
    }
    this.near = new THREE.PerspectiveCamera(45, 1, 0.001, 200);
  }

  /** The fire, on the screen. @param {THREE.WebGLRenderer} renderer @param {number} t seconds into the film @param {number} aspect */
  renderFire(renderer, t, aspect) {
    const since = t - BANG;
    if (since < 0 || since > 10.5) return;
    this.fire.uniforms.uSince.value = since;
    this.fire.uniforms.uAspect.value = aspect;
    this.soft.render(renderer, this.fireScene, this.camera);
  }

  /**
   * The threads and galaxies, over the picture.
   * @param {THREE.WebGLRenderer} renderer @param {THREE.WebGLRenderTarget} to
   * @param {number} t seconds into the film
   * @param {THREE.PerspectiveCamera} view the galaxy frame's camera: all of it is seen by the one that goes on to the world
   * @param {{ formed: number, given: number }} f
   */
  render(renderer, to, t, view, { formed, given }) {
    const since = t - BANG;
    if (since <= 0) return;
    const u = this.uniforms;
    // Space opens fast at first, and never stops.
    u.uScale.value = (1 - Math.exp(-since * 0.75)) * (0.82 + 0.010 * since);
    u.uFallen.value = 1.12 * ease(1.5, 17, since);
    u.uHeat.value = Math.exp(-since * 0.4);
    u.uShow.value = ease(0.4, 3.5, since) * (1 - ease(30, SCENES.cosmos[1] - 1, t));
    u.uBorn.value = ease(BANG + 8, BANG + 22, t) * (1 - ease(33, SCENES.cosmos[1], t));
    u.uPixel.value = to.height;
    const set = (/** @type {THREE.PerspectiveCamera} */ cam, /** @type {number} */ unit) => {
      cam.aspect = to.width / to.height;
      cam.fov = view.fov;
      cam.position.copy(view.position).divideScalar(unit);
      cam.quaternion.copy(view.quaternion);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    };
    set(this.camera, UNIT);
    set(this.near, this.span);
    const g = this.gatherUniforms;
    g.uFormed.value = formed;
    g.uPixel.value = to.height;
    g.uShow.value = ease(4.5, 9, since) * (1 - given);
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
    if (given < 1) renderer.render(this.gathering, this.near);
  }

  dispose() {
    for (const p of this.gathering?.children ?? []) if (p instanceof THREE.Points) {
      p.geometry.dispose();
      p.material.dispose();
    }
    this.grains.geometry.dispose();
    this.galaxies.geometry.dispose();
    this.haze.geometry.dispose();
    /** @type {THREE.Material} */ (this.haze.material).dispose();
    /** @type {THREE.Material} */ (this.grains.material).dispose();
    /** @type {THREE.Material} */ (this.galaxies.material).dispose();
    this.fire.dispose();
    this.soft.dispose();
  }
}
