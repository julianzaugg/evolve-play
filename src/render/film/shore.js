// @ts-check
// One shore seen from one spot through the ages, for the introduction: rock and sea, growth, great shapes, the times it
// was nearly all undone, a fire, huts, a town and the war that comes to it, and the launch. Real ground, water and
// shapes in haze that one low light shows. When each thing is there is in `ages.js`, what it is in `shore-dress.js`.

import * as THREE from "three";
import { PATH, shoreAt } from "./ages.js";
import { Dressing } from "./shore-dress.js";
import { FIRES, LIGHT, lightUniforms } from "./film-light.js";
import { archMesh, groundAt, landMesh } from "./film-land.js";
import { Flames } from "./film-bits.js";
import { ease } from "./voyage.js";

const LAND_FRAGMENT = /* glsl */ `
  ${LIGHT}
  uniform float uGrown;
  uniform float uIce;
  uniform float uTilled;
  varying vec3 vAt;
  varying vec3 vN;
  void main() {
    vec3 at = upright(vAt);
    if (uMirror > 0.5 && at.y < 0.0) discard;
    vec3 way = at - uEye;
    float d = length(way);
    way /= d;
    float fine = exp(-d / 70.0);
    vec3 n = normalize(upright(vN));
    float a = fbm(at * vec3(0.55, 1.6, 0.55));
    float broad = fbm(at * vec3(0.045, 0.1, 0.045) + 3.0);
    float b = noise(at * 7.0);
    vec3 e = vec3(0.16, 0.0, 0.0);
    float bump = fbm(at * 1.7);
    n = normalize(n + (vec3(fbm(at * 1.7 + e.xyy), bump, fbm(at * 1.7 + e.yyx)) - bump) * vec3(-3.0, 0.0, -3.0) * (0.12 + fine));
    vec3 rock = mix(vec3(0.050, 0.040, 0.046), vec3(0.20, 0.150, 0.140), smoothstep(0.25, 0.75, a)) * (0.75 + 0.5 * b * fine) * (0.7 + 0.6 * broad);
    // Growth takes the low and level ground first, from the water's edge up. It is not green here.
    float level = smoothstep(0.55, 0.9, n.y);
    float reach = uGrown * 1.45 - smoothstep(0.0, 160.0, at.y) * 0.5 - (1.0 - level) * 0.45;
    float grown = smoothstep(0.0, 0.22, reach - 0.35 * fbm(at * 0.21 + 9.0) - 0.35 * broad) * smoothstep(0.1, 0.7, at.y);
    vec3 growth = mix(vec3(0.038, 0.046, 0.056), vec3(0.080, 0.050, 0.056), smoothstep(0.35, 0.65, broad + 0.25 * (a - 0.5)));
    vec3 ground = mix(rock, growth * (0.6 + 0.9 * a), grown);
    // Worked fields, in strips.
    float strip = 0.5 + 0.5 * sin(dot(at.xz, vec2(0.8, 0.6)) * 0.9);
    float field = uTilled * smoothstep(0.45, 0.6, noise(vec3(floor(at.xz / 34.0) * 7.0, 1.0))) * smoothstep(1.4, 2.2, at.y) * (1.0 - smoothstep(9.0, 16.0, at.y)) * smoothstep(95.0, 125.0, d);
    ground = mix(ground, mix(vec3(0.07, 0.048, 0.035), vec3(0.17, 0.12, 0.055), strip), field * 0.8);
    ground = mix(ground, vec3(0.012, 0.010, 0.010) * (0.6 + a), clamp(uAsh, 0.0, 1.0) * 0.85);
    ground = mix(ground, vec3(0.50, 0.58, 0.68) * (0.55 + 0.5 * a), uIce * smoothstep(0.25, 0.6, level + 0.35 * a));
    // Wet at the edge of the sea.
    float wet = 1.0 - smoothstep(0.1, 0.9, at.y + 0.25 * a);
    ground *= 1.0 - 0.55 * wet * (1.0 - uIce);
    float sun = max(0.0, dot(n, uSun)) * uSunUp;
    vec3 c = ground * (skyAt(vec3(0.0, 0.5, 0.86)) * (0.7 + 0.6 * n.y) * 1.5 + sunHue() * sun * 2.6 * (1.0 - uAsh) + fires(at, n) * 2.2 + uGlow * 0.10);
    float shine = pow(max(0.0, dot(reflect(way, n), uSun)), 22.0);
    c += sunHue() * shine * uSunUp * (0.05 + 0.9 * wet + 0.4 * uIce * level) * (1.0 - uAsh);
    // Embers in what is burnt.
    c += vec3(1.0, 0.23, 0.03) * smoothstep(0.4, 1.0, uAsh) * pow(noise(at * 1.3 + 3.0), 7.0) * noise(at * 9.0 + vec3(0.0, uTime * 0.6, 0.0)) * 4.0 * exp(-d / 160.0);
    gl_FragColor = vec4(hazed(c, at), 1.0);
  }
`;

const SEA_FRAGMENT = /* glsl */ `
  ${LIGHT}
  uniform sampler2D uSeen;
  uniform vec2 uScreen;
  uniform float uIce;
  uniform vec4 uLaunch;
  uniform vec4 uWake;
  varying vec3 vAt;
  // Rings that go out from where something moves just under the water, and the arrow of them it leaves behind.
  vec2 wake(vec2 p, out float white) {
    vec2 r = p - uWake.xy;
    float d = length(r) + 0.01;
    float behind = r.x * sign(uWake.w);
    float arrow = exp(-pow((abs(r.y) - 0.34 * behind) * 0.6, 2.0)) * step(0.0, behind) * exp(-behind / 26.0);
    float near = exp(-d / 7.0);
    float ring = sin(d * 1.9 - uTime * 7.0) * near + sin((abs(r.y) + behind * 0.4) * 2.6 - uTime * 4.0) * arrow * 1.2;
    white = (near * near * 0.8 + arrow * 0.35) * smoothstep(0.42, 0.75, noise(vec3(p * 1.4, uTime * 1.3)));
    return r / d * ring;
  }
  vec2 wave(vec2 p, float t) {
    vec2 g = vec2(0.0);
    float a = 1.0;
    for (int i = 0; i < 4; i++) {
      float s = noise(vec3(p, t));
      g += a * vec2(noise(vec3(p + vec2(0.35, 0.0), t)) - s, noise(vec3(p + vec2(0.0, 0.35), t)) - s);
      p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.1 + 5.0;
      a *= 0.55;
    }
    return g;
  }
  void main() {
    vec3 way = vAt - uEye;
    float d = length(way);
    way /= d;
    vec2 g = wave(vAt.xz * vec2(0.14, 0.34), uTime * 0.6) * (1.0 - 0.93 * uIce);
    float white = 0.0;
    if (uWake.z > 0.0) g += wake(vAt.xz, white) * uWake.z * 0.5;
    float calm = 1.0 / (1.0 + d * 0.004);
    vec3 n = normalize(vec3(-g.x * 0.55 * calm, 1.0, -g.y * 0.9 * calm));
    vec2 uv = gl_FragCoord.xy / uScreen + n.xz * vec2(0.10, 0.16);
    vec3 seen = min(texture2D(uSeen, clamp(uv, 0.002, 0.998)).rgb, vec3(6.0));
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(-way, n)), 4.0);
    vec3 deep = vec3(0.004, 0.014, 0.024) * (0.3 + uSunUp);
    vec3 c = mix(deep, mix(seen, min(seen, vec3(0.5)), uIce), clamp(fresnel, 0.0, 0.94));
    // The path of light to the sun.
    vec3 h = reflect(way, normalize(vec3(-g.x * 1.5, 1.0, -g.y * 1.6)));
    c += sunHue() * (pow(max(0.0, dot(h, uSun)), 130.0) * 3.2 + pow(max(0.0, dot(h, uSun)), 18.0) * 0.16) * uSunUp * (1.0 - uAsh) * (1.0 - 0.8 * uIce);
    if (uLaunch.w > 0.0) c += vec3(1.0, 0.55, 0.22) * pow(max(0.0, dot(h, normalize(uLaunch.xyz - vAt))), 90.0) * uLaunch.w;
    c = mix(c, (skyAt(vec3(0.0, 0.5, 0.86)) * 1.6 + sunHue() * uSunUp * 0.5), min(1.0, white * uWake.z));
    float crack = pow(1.0 - abs(2.0 * fbm(vec3(vAt.xz * vec2(0.035, 0.06), 2.0)) - 1.0), 26.0);
    vec3 floe = vec3(0.36, 0.45, 0.56) * (0.6 + 0.5 * fbm(vec3(vAt.xz * 0.3, 7.0))) * (skyAt(vec3(0.0, 0.5, 0.86)) * 1.6 + sunHue() * uSunUp * max(0.0, uSun.y) * 1.5) + min(seen, vec3(0.8)) * 0.10;
    c = mix(c, mix(floe, vec3(0.004, 0.014, 0.024), crack), uIce * 0.94);
    gl_FragColor = vec4(hazed(c, vAt), 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  ${LIGHT}
  uniform float uCloud;
  uniform float uTurn;
  uniform vec4 uMoons[2];
  uniform float uFlash;
  varying vec3 vAt;
  void main() {
    vec3 ray = normalize(upright(vAt - cameraPosition));
    vec3 c = skyAt(ray);
    // Stars, wheeling round a pole up on the left.
    vec3 pole = normalize(vec3(-0.35, 0.55, -0.76));
    float cs = cos(uTurn), sn = sin(uTurn);
    vec3 r = ray * cs + cross(pole, ray) * sn + pole * dot(pole, ray) * (1.0 - cs);
    vec3 q = r * 150.0;
    vec3 cell = floor(q);
    vec3 at = cell + 0.5 + 0.3 * (vec3(hash(cell + 7.0), hash(cell + 17.0), hash(cell + 29.0)) - 0.5);
    float star = step(0.965, hash(cell)) * (1.0 - smoothstep(0.05, 0.25, length(q - at))) * (0.15 + 1.6 * pow(hash(cell + 41.0), 6.0));
    float band = exp(-pow(dot(r, normalize(vec3(0.62, 0.35, 0.70))) * 4.2, 2.0));
    vec3 night = vec3(0.85, 0.92, 1.0) * star + vec3(0.020, 0.026, 0.046) * band * smoothstep(0.35, 0.75, fbm(r * 5.0));
    float dark = 1.0 - smoothstep(0.0, 0.55, uSunUp);
    c += night * max(dark, 0.6 * smoothstep(0.35, 0.8, ray.y)) * (1.0 - uAsh) * smoothstep(0.0, 0.18, ray.y);
    // Two moons, and neither is the size of ours. They show what side of them is lit.
    for (int i = 0; i < 2; i++) {
      vec3 m = uMoons[i].xyz;
      float size = uMoons[i].w;
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), m));
      vec3 up = cross(m, side);
      vec2 p = vec2(dot(ray, side), dot(ray, up)) / size;
      float rr = dot(p, p);
      if (rr < 1.05 && dot(ray, m) > 0.0) {
        vec3 mn = p.x * side + p.y * up - sqrt(max(0.0, 1.0 - rr)) * m;
        float lit = smoothstep(-0.05, 0.5, dot(mn, normalize(uSun + vec3(0.25, 0.1, 0.5))));
        float face = 0.55 + 0.6 * fbm(mn * 3.0 + float(i) * 9.0);
        vec3 body = (i == 0 ? vec3(0.62, 0.50, 0.42) : vec3(0.50, 0.56, 0.66)) * face * lit;
        float cover = 1.0 - smoothstep(0.94, 1.04, sqrt(rr));
        // By day it is only a paler place in the sky.
        c = mix(c, c * mix(0.25, 1.0, uSunUp) + body * (0.55 + 0.25 * uSunUp), cover * (1.0 - 0.9 * uAsh));
      }
    }
    float s = dot(ray, uSun);
    c += sunHue() * smoothstep(0.99955, 0.99970, s) * 14.0 * smoothstep(0.02, 0.4, uSunUp) * (1.0 - 0.985 * uAsh);
    // Bars of cloud, dark with a lit edge.
    vec2 p = ray.xz / max(0.045, ray.y + 0.03);
    float bank = fbm(vec3(p * vec2(0.22, 0.65) + vec2(uTurn * 0.35 + uTime * 0.004, 0.0), 3.0));
    float cloud = smoothstep(0.60 - 0.32 * uCloud, 0.86 - 0.22 * uCloud, bank) * smoothstep(0.01, 0.10, ray.y) * (1.0 - smoothstep(0.55, 0.95, ray.y));
    float thin = smoothstep(0.0, 0.5, cloud) * (1.0 - smoothstep(0.35, 1.0, cloud));
    vec3 body = c * 0.42 + sunHue() * uSunUp * thin * (0.10 + 1.1 * pow(max(s, 0.0), 14.0)) * (1.0 - uAsh) + uGlow * 0.5 * thin;
    c = mix(c, body, cloud * 0.88);
    gl_FragColor = vec4(c, 1.0);
  }
`;

const D = Math.PI / 180;
/** The way to a place in the sky, degrees round to the right and up. @param {number} round @param {number} up */
const skyward = (round, up) => new THREE.Vector3(Math.sin(round * D) * Math.cos(up * D), Math.sin(up * D), -Math.cos(round * D) * Math.cos(up * D));
const [EAST, HIGH] = [skyward(PATH.east, 0), skyward(PATH.high[0], PATH.high[1])];

export class Shore {
  constructor() {
    this.scene = new THREE.Scene();
    /** Everything there is, so that it can be turned upside down for the water to show. */
    this.world = new THREE.Group();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.3, 13000);
    this.eye = groundAt(0, 0) + 5.5;
    this.light = lightUniforms();
    this.uniforms = {
      ...this.light, uGrown: { value: 0 }, uIce: { value: 0 }, uTilled: { value: 0 }, uCloud: { value: 0 }, uTurn: { value: 0 }, uFlash: { value: 0 },
      uMoons: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uLaunch: { value: new THREE.Vector4() }, uWake: { value: new THREE.Vector4() },
      uSeen: { value: /** @type {THREE.Texture | null} */ (null) }, uScreen: { value: new THREE.Vector2(1, 1) },
    };
    this.seen = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.uniforms.uSeen.value = this.seen.texture;
    const own = (/** @type {string} */ fragmentShader, /** @type {THREE.ShaderMaterialParameters} */ more = {}) => new THREE.ShaderMaterial({
      uniforms: this.uniforms, fragmentShader, side: THREE.DoubleSide, ...more,
      vertexShader: "varying vec3 vAt; varying vec3 vN; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * at; }",
    });
    this.land = new THREE.Mesh(landMesh(), own(LAND_FRAGMENT));
    this.arch = new THREE.Mesh(archMesh(), this.land.material);
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), own(SEA_FRAGMENT));
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(11000, 48, 24), own(SKY_FRAGMENT, { depthWrite: false }));
    // After all that hides it.
    this.sky.renderOrder = 1;
    this.flames = new Flames(this.light, 1400);
    this.world.add(this.sky, this.land, this.arch, this.flames.points);
    this.scene.add(this.world, this.sea);
    for (const o of [this.land, this.arch, this.sea, this.sky]) o.frustumCulled = false;
    // Shadows lie on the land and under all else.
    this.land.renderOrder = -2;
    this.dressing = new Dressing(this.world, this.light);
    this.state = shoreAt(0);
    /** How far the view has gone up after the ship, 0..1, and where the ship is. */
    this.up = 0;
    this.ship = new THREE.Vector3(0, 0, -640);
    this.last = 0;
  }

  /**
   * Make it as it is at a moment.
   * @param {number} s seconds from the scene's start
   */
  set(s) {
    const a = (this.state = shoreAt(s));
    const u = this.uniforms;
    this.last = s;
    u.uTime.value = s;
    const round = a.sun * D;
    u.uSun.value.copy(EAST).multiplyScalar(Math.cos(round)).addScaledVector(HIGH, Math.sin(round)).normalize();
    u.uSunUp.value = a.light;
    u.uAsh.value = a.ash;
    u.uIce.value = a.ice;
    u.uGrown.value = a.grown;
    u.uTilled.value = Math.max(a.shown.huts, a.shown.town * (1 - a.shown.war), 0.7 * a.shown.works);
    u.uCloud.value = Math.min(1, a.cloud);
    u.uGlow.value.set(1.4, 0.34, 0.05).multiplyScalar(a.glow);
    // The stars go round with the sun, and stand nearly still when it does.
    u.uTurn.value = round * 0.25;
    // The haze stands thicker while the air is full of ash.
    u.uHaze.value = 0.00075 + 0.0009 * a.ash;
    const moon = (/** @type {number} */ k, /** @type {THREE.Vector3} */ at, /** @type {number} */ size) => u.uMoons.value[k].set(at.x, at.y, at.z, size);
    moon(0, skyward(-10 + 0.05 * s, 14.5 + 1.2 * Math.sin(s * 0.09)), 0.047);
    moon(1, skyward(-1.5 + 0.12 * s, 19.5 - 0.04 * s), 0.013);
    for (const f of u.uFires.value) f.set(0, 0, 0, 0);
    u.uLaunch.value.set(0, 0, 0, 0);
    this.flames.begin();
    this.dressing.set(s, a, this);
    if (a.falling > 0) this.strike(a.falling);
    this.flames.end();
    this.up = a.to;
  }

  /** The light that falls. @param {number} f 0..1 of its way */
  strike(f) {
    const [x0, y0, z0] = [900, 1900, -2600];
    const [x1, y1, z1] = [-520, 60, -2900];
    for (let k = 0; k < 46; k++) {
      const g = f - k * 0.008;
      if (g < 0) break;
      this.flames.add(x0 + (x1 - x0) * g, y0 + (y1 - y0) * g ** 1.25, z0 + (z1 - z0) * g, k ? 150 * (1 - k / 46) : 420, k ? 0.32 * (1 - k / 46) ** 2 : 5);
    }
  }

  /** Light the ground from a place. @param {number} k which of them @param {number} x @param {number} y @param {number} z @param {number} much */
  lit(k, x, y, z, much) {
    if (k < FIRES) this.light.uFires.value[k].set(x, y, z, much);
  }

  /** @param {THREE.WebGLRenderer} renderer @param {THREE.WebGLRenderTarget} to */
  render(renderer, to) {
    const { camera: cam, uniforms: u } = this;
    cam.aspect = to.width / to.height;
    // A narrower screen sees as far to the sides as a wide one, up to a point, so that nobody is cut off.
    const { lens } = this.state;
    cam.fov = (2 * Math.atan(Math.tan(19 * D) * Math.max(1, Math.min(1.7, 1.75 / cam.aspect)))) / D * lens;
    // Forward a little all the while.
    cam.position.set(1.5 * this.state.near, this.eye - 0.9 * this.state.near, -9 * this.state.near);
    // It never quite holds still when the ship goes up.
    const shake = ease(0.1, 0.8, this.state.since) * (1 - ease(2, 6, this.state.since)) * 0.0016;
    const to_ = this.ship.clone().sub(cam.position);
    const [rise, round] = [Math.atan2(to_.y, Math.hypot(to_.x, to_.z)), Math.atan2(-to_.x, -to_.z)];
    // Drawn in, it turns a little down to the near shore, where whatever goes on there goes on.
    const near = 1 - lens;
    const [pitch, yaw] = [-0.012 - (0.24 - 0.06 * this.state.town) * near, (-0.24 + 0.42 * this.state.town) * near];
    cam.rotation.set(pitch + (rise - pitch) * this.up + shake * Math.sin(this.last * 41), yaw + (round - yaw) * this.up + shake * Math.sin(this.last * 53 + 1), 0, "YXZ");
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    u.uEye.value.copy(cam.position);
    const [w, h] = [Math.ceil(to.width / 3), Math.ceil(to.height / 3)];
    if (this.seen.width !== w || this.seen.height !== h) this.seen.setSize(w, h);
    renderer.setClearColor(0x000000, 1);
    // The world the other way up, for the water to show.
    if (this.up < 0.8) {
      this.sea.visible = false;
      this.world.scale.y = -1;
      u.uMirror.value = 1;
      u.uPixel.value = (h * 0.5) / Math.tan((cam.fov * D) / 2);
      renderer.setRenderTarget(this.seen);
      renderer.clear();
      renderer.render(this.scene, cam);
    }
    this.sea.visible = true;
    this.world.scale.y = 1;
    u.uMirror.value = 0;
    u.uPixel.value = (to.height * 0.5) / Math.tan((cam.fov * D) / 2);
    u.uScreen.value.set(to.width, to.height);
    renderer.setRenderTarget(to);
    renderer.clear();
    renderer.render(this.scene, cam);
  }

  dispose() {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    });
    this.seen.dispose();
  }
}
