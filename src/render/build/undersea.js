// @ts-check
// Under the sea, for whatever is built or tried out there: a sandy floor with reefs and weed standing in the current, light
// coming down through the ripples and dying away below, and specks adrift in it. A reef stands round the middle and
// falls away into the deep, unless it is asked to be level. Render-side only.
//
// Space: y up, the middle of the works or the plot at the origin.

import * as THREE from "three";
import { SEA_LIGHT } from "./caustics.js";
import { PaintedKit, TRIM, finishMaterial } from "./finish.js";
import { ball, latheY, loft, taper } from "./maker.js";
import { Strewn, lump } from "./strewn.js";

/** @typedef {import("./maker.js").V3} V3 */

/** How high the surface is over the middle, units: about ten metres. */
export const SURFACE = 22;
/** Where the reef begins to fall away, over how far, and how far down it goes: to where the planet's seas are deepest. */
const EDGE = 34;
const SLOPE = 230;
const DOWN = 74;

const smooth = (/** @type {number} */ u) => {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
};
/** How high the sea floor is at a place; the shader has the same. @param {number} x @param {number} z */
export function bedAt(x, z) {
  const r = Math.hypot(x, z);
  const rolls = 1.1 * Math.sin(x * 0.11 + 0.6) * Math.sin(z * 0.13) + 2.1 * Math.sin(x * 0.037 + 1) * Math.cos(z * 0.043);
  return -DOWN * smooth((r - EDGE) / SLOPE) + smooth((r - 9) / 26) * rolls;
}
const BED = /* glsl */ `
float bedAt(vec2 p) {
  float r = length(p); float u = clamp((r - ${EDGE.toFixed(1)}) / ${SLOPE.toFixed(1)}, 0.0, 1.0); float v = clamp((r - 9.0) / 26.0, 0.0, 1.0);
  float rolls = 1.1 * sin(p.x * 0.11 + 0.6) * sin(p.y * 0.13) + 2.1 * sin(p.x * 0.037 + 1.0) * cos(p.y * 0.043);
  return -${DOWN.toFixed(1)} * u * u * (3.0 - 2.0 * u) + v * v * (3.0 - 2.0 * v) * rolls;
}`;
const NOISE = /* glsl */ `
float uHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float uNoise(vec2 x) { vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(uHash(i), uHash(i + vec2(1, 0)), f.x), mix(uHash(i + vec2(0, 1)), uHash(i + vec2(1, 1)), f.x), f.y); }`;

/** Sand in ripples across the current, darker and stonier in patches; laid flags where people work. */
const SAND = /* glsl */ `
#include <color_fragment>
float uShine = 0.0;
{
  vec2 p = vAt.xz; float a = uNoise(p * 0.16) * 0.6 + uNoise(p * 0.7 + 9.0) * 0.4; float fine = uNoise(p * 14.0);
  float near = 1.0 / (1.0 + length(vViewPosition) * 0.03);
  float bent = p.x * 0.9 + 0.44 * p.y + 1.6 * uNoise(p * 0.35); float ripple = 0.5 + 0.5 * sin(bent * 5.5 + 1.3 * uNoise(p * 1.3));
  vec3 sand = mix(vec3(0.40, 0.32, 0.20), vec3(0.56, 0.47, 0.31), a) * (0.86 + 0.14 * fine) * mix(1.0, 0.8 + 0.3 * ripple, near);
  vec3 reef = mix(vec3(0.16, 0.20, 0.17), vec3(0.36, 0.31, 0.27), uNoise(p * 2.3)) * (0.8 + 0.4 * fine);
  float rough = smoothstep(0.55, 0.72, uNoise(p * 0.09 + 21.0) * 0.7 + 0.3 * uNoise(p * 0.8)) * smoothstep(uBare, uBare + 6.0, length(p));
  diffuseColor.rgb = mix(sand, reef, rough);
  float worn = 1.0 - smoothstep(-0.15, 0.25, uWorn(p) + 0.5 * (a - 0.5));
  vec2 q = p * 0.95; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 e = abs(fract(q) - 0.5); float gap = smoothstep(0.4, 0.48, max(e.x, e.y));
  vec3 flags = mix(vec3(0.42, 0.45, 0.43), vec3(0.56, 0.57, 0.52), uHash(floor(q))) * (0.86 + 0.2 * fine);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(flags, sand * 0.7, gap), worn * uPaved);
  diffuseColor.rgb = mix(diffuseColor.rgb, sand * 0.86, worn * (1.0 - uPaved) * 0.7);
  uShine = seaLight(p + vAt.y * vec2(0.5, 0.33), uTime) * uLight;
}`;

const SKY = /* glsl */ `
varying vec3 vDir; uniform float uTime; uniform vec3 uFog; uniform float uLight;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  // The surface from beneath: a round window of day, broken by the ripples, and the water's own colour everywhere else.
  vec2 p = d.xz / max(0.12, d.y) * 2.2; float w = uNoise(p * 2.0 + uTime * 0.5) * 0.6 + uNoise(p * 4.6 - uTime * 0.7) * 0.4;
  float up = smoothstep(0.1, 1.0, d.y + 0.16 * (w - 0.5));
  vec3 col = mix(uFog, mix(uFog * 1.5, vec3(0.62, 0.93, 0.95), up), smoothstep(0.05, 0.75, d.y) * uLight);
  col += vec3(0.55, 0.62, 0.55) * uLight * pow(max(0.0, dot(d, normalize(vec3(0.34, 0.9, 0.26)))), 26.0) * (0.6 + 0.8 * w);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Fog is laid on after the tones are mapped: level with the eye the water must be that very colour, or far hills stand out.
  gl_FragColor.rgb = mix(linearToOutputTexel(vec4(uFog, 1.0)).rgb, gl_FragColor.rgb, smoothstep(0.1, 0.6, d.y));
}`;

const MOTES = 420;
/** The size of the box of water the specks fill, which goes along with the eye. */
const BOX = 34;

/**
 * Weed and fans that lean to and fro in the current, more the higher up they are.
 * @param {{ value: number }} time
 */
export function swayingMaterial(time) {
  const m = finishMaterial();
  const made = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    made.call(m, s, r);
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("vBent = bent;", `vBent = bent;
    {
      vec2 at = vec2(0.0);
      #ifdef USE_INSTANCING
      at = instanceMatrix[3].xz;
      #endif
      float q = uTime * 0.8 + dot(at, vec2(0.21, 0.17)) - position.y * 0.55; float much = 0.034 * position.y * position.y / (1.0 + 0.22 * position.y);
      transformed.x += (sin(q) + 0.5) * much; transformed.z += cos(q * 0.73) * much * 0.7;
      // Never a leaf across the whole view: what stands right by the eye draws in.
      #ifdef USE_INSTANCING
      transformed *= smoothstep(2.5, 6.5, distance(at, cameraPosition.xz) + 0.4 * max(0.0, cameraPosition.y - 9.0));
      #endif
    }`);
  };
  m.customProgramCacheKey = () => "finish-sway";
  return m;
}

export class Undersea {
  /** @param {{ level?: boolean, bare?: number, free: (x: number, z: number) => boolean, worn?: string, uniforms?: Record<string, { value: any }> }} o `level` for a floor that stays flat near by, `free` where things may stand, `worn` a shader's distance to trodden or paved ground (negative on it), `bare` how far out only sand lies */
  constructor({ level = false, bare = 6, free, worn = "return length(p) - 6.0;", uniforms = {} }) {
    this.level = level;
    this.group = new THREE.Group();
    this.time = { value: 0 };
    /** How much daylight there is, and the colour everything far off fades into. */
    this.light = { value: 1 };
    this.fog = { value: new THREE.Color() };
    this.paved = { value: 0 };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(150, 32, 20),
      new THREE.ShaderMaterial({ uniforms: { uTime: this.time, uFog: this.fog, uLight: this.light }, vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: SKY, side: THREE.BackSide, depthWrite: false, fog: false }),
    );
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;

    const sand = new THREE.MeshStandardMaterial({ roughness: 1 });
    sand.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms, { uTime: this.time, uLight: this.light, uPaved: this.paved, uBare: { value: bare } });
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${level ? "" : BED}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\nvec2 vW = (modelMatrix * vec4(position, 1.0)).xz; ${level ? "" : "transformed.y += bedAt(vW);"} vAt = vec3(vW.x, transformed.y, vW.y);`);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vAt; uniform float uTime; uniform float uLight; uniform float uPaved; uniform float uBare;\n${Object.entries(uniforms).map(([k, u]) => `uniform ${typeof u.value === "number" ? "float" : "vec2"} ${k};`).join(" ")}\n${NOISE}\n${SEA_LIGHT}\nfloat uWorn(vec2 p) { ${worn} }`)
        .replace("#include <color_fragment>", SAND)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n{ vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt))); if (n.y < 0.0) n = -n; normal = normalize((viewMatrix * vec4(n, 0.0)).xyz); }")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.75, 1.0, 0.95) * uShine * 1.5;");
    };
    this.bed = new THREE.Mesh(bedSheet(), sand);
    this.bed.receiveShadow = true;
    this.bed.frustumCulled = false;

    this.stuff = finishMaterial();
    this.weed = swayingMaterial(this.time);
    const ground = level ? () => 0 : bedAt;
    const far = (/** @type {number} */ room) => (/** @type {number} */ x, /** @type {number} */ z) => free(x, z) && Math.hypot(x, z) > bare + room;
    // Coral wants light: none grows far down.
    const lit = (/** @type {number} */ room) => (/** @type {number} */ x, /** @type {number} */ z) => far(room)(x, z) && ground(x, z) > -26;
    this.strewn = [
      new Strewn(kelpPlant(), this.weed, { square: 13, reach: 5, each: 2, salt: 2, size: [0.55, 1.35], free: (x, z) => lit(5)(x, z) && grove(x, z), ground }),
      new Strewn(seaGrass(), this.weed, { square: 5, reach: 7, each: 3, salt: 3, size: [0.5, 1.2], free: lit(0.5), ground }),
      new Strewn(branchCoral(), this.stuff, { square: 11, reach: 5, each: 1, salt: 7, size: [0.5, 1.4], free: lit(1.5), ground }),
      new Strewn(tableCoral(), this.stuff, { square: 17, reach: 4, each: 1, salt: 11, size: [0.6, 1.6], free: lit(2.5), ground }),
      new Strewn(roundCoral(), this.stuff, { square: 12, reach: 5, each: 1, salt: 13, size: [0.4, 1.3], free: lit(1.2), ground }),
      new Strewn(tubeSponge(), this.stuff, { square: 19, reach: 4, each: 1, salt: 17, size: [0.6, 1.4], free: far(2), ground }),
      new Strewn(fan(), this.weed, { square: 14, reach: 4, each: 1, salt: 19, size: [0.6, 1.4], free: far(1.5), ground }),
      new Strewn(boulder(), this.stuff, { square: 16, reach: 5, each: 1, salt: 23, size: [0.5, 1.7], free: far(3.5), lie: 0.5, ground }),
    ];

    this.motes = motes(this.time, this.light);
    this.shafts = shafts(this.time, this.light);
    this.group.add(this.sky, this.bed, ...this.strewn.map((s) => s.mesh), this.motes, this.shafts);
    this.sink(0);
  }

  /** Where things may stand has changed. */
  again() {
    for (const s of this.strewn) s.again();
  }

  /**
   * How dark it is so far below the middle, and what that does to everything lit there.
   * @param {number} down units below the origin @returns {number} the share of daylight left
   */
  sink(down) {
    const lit = Math.exp(-Math.max(0, down) / 26);
    this.light.value = lit;
    this.fog.value.set(0x011019).lerp(DAY, lit);
    for (const m of [this.stuff, this.weed]) {
      m.userData.uniforms.uSea.value.set(0.55 * lit, this.time.value);
      m.userData.uniforms.uStudio.value = 0.05 + 0.2 * lit;
    }
    return lit;
  }

  /** @param {number} dt @param {number} x what is looked at @param {number} z @param {THREE.Camera} camera */
  about(dt, x, z, camera) {
    this.time.value += dt;
    this.bed.position.set(Math.round(x), 0, Math.round(z));
    for (const s of this.strewn) s.about(x, z);
    this.sky.position.copy(camera.position);
    this.motes.material.uniforms.uEye.value.copy(camera.position);
    this.shafts.position.set(x, this.level ? 0 : Math.min(0, bedAt(x, z)), z);
  }
}
const DAY = new THREE.Color(0x1f7f92);
/** Where weed grows thick, and where it leaves the sand open. @param {number} x @param {number} z */
const grove = (x, z) => Math.sin(x * 0.075 + 1.3) + Math.sin(z * 0.068 + 0.4) + 0.5 * Math.sin((x + z) * 0.19) > 0.1;

/** A sheet of sea floor: squares of one unit near the middle, growing outward. */
function bedSheet() {
  const n = 130;
  const g = new THREE.PlaneGeometry(1, 1, n, n).rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  const far = (/** @type {number} */ v) => {
    const u = Math.round(v * n);
    const a = Math.abs(u);
    return Math.sign(u) * (a <= 40 ? a : 40 + (a - 40) * (1 + ((a - 40) / 25) ** 2 * 4));
  };
  for (let i = 0; i < p.count; i++) p.setXYZ(i, far(p.getX(i)), 0, far(p.getZ(i)));
  return g;
}

/** Specks adrift, for the eye to measure the water by. @param {{ value: number }} uTime @param {{ value: number }} uLight */
function motes(uTime, uLight) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: MOTES * 3 }, (_, k) => (Math.sin(k * 127.1 + 3) * 43758.5453) % 1).map((v) => Math.abs(v)), 3));
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uTime, uLight, uEye: { value: new THREE.Vector3() } },
      vertexShader: `uniform float uTime; uniform vec3 uEye; varying float vA;
        void main() { vec3 p = position * ${BOX.toFixed(1)} + uTime * vec3(0.22, -0.07, 0.1) + 0.2 * sin(uTime * 0.6 + position.zxy * 40.0); p = mod(p - uEye, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + uEye;
        vec4 mv = viewMatrix * vec4(p, 1.0); vA = smoothstep(0.6, 3.0, -mv.z) * (1.0 - smoothstep(9.0, ${(BOX / 2).toFixed(1)}, -mv.z)); gl_PointSize = (1.4 + 1.8 * fract(position.x * 37.0)) * 13.0 / max(4.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: "uniform float uLight; varying float vA; void main() { float a = vA * (1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5))) * 0.5; gl_FragColor = vec4(vec3(0.75, 0.93, 0.9) * (0.3 + 0.7 * uLight), a); }",
      transparent: true,
      depthWrite: false,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 5;
  return m;
}

/** Light let down through the ripples in long slanting shafts. @param {{ value: number }} uTime @param {{ value: number }} uLight */
function shafts(uTime, uLight) {
  const n = 9;
  /** @type {number[]} */
  const position = [];
  /** @type {number[]} */
  const uv = [];
  /** @type {number[]} */
  const index = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + 0.7;
    const r = 8 + 2.6 * k;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const w = 1 + 0.7 * ((k * 7) % 3);
    for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
      // Turned to be seen from the front quarter, and leaning with the sun.
      position.push(x + u * w * 0.75 + v * 12, v * 30 - 1, z - u * w * 0.66 + v * 8);
      uv.push(u, v + k);
    }
    const i = k * 4;
    index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uTime, uLight },
      vertexShader: "varying vec2 vUv; varying float vFar; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vFar = -mv.z; gl_Position = projectionMatrix * mv; }",
      fragmentShader: "uniform float uTime; uniform float uLight; varying vec2 vUv; varying float vFar; void main() { float k = floor(vUv.y); float v = fract(vUv.y); float a = pow(1.0 - vUv.x * vUv.x, 2.0) * smoothstep(0.0, 0.3, v) * (1.0 - 0.4 * v); a *= 0.55 + 0.45 * sin(uTime * 0.35 + k * 2.1); a *= smoothstep(3.0, 11.0, vFar) * exp(-vFar * 0.02); gl_FragColor = vec4(vec3(0.5, 0.95, 0.92) * a * 0.17 * uLight, 1.0); }",
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 4;
  return m;
}

// ---- What grows there -----------------------------------------------------------------------------------

/** @param {number} c @param {number} [finish] */
const paint = (c, finish = TRIM.rubber) => ({ main: new THREE.Color(c), second: new THREE.Color(c).multiplyScalar(0.6), finish });

/** A stalk as tall as a tree, with long blades up it and a float at the foot of each. @param {number} [tall] @param {number} [colour] */
export function kelpPlant(tall = 8, colour = 0x6d7a24) {
  const kit = new PaintedKit();
  const [stem, blade, float] = [paint(0x5a5a1c), paint(colour), paint(0x9a9a3a)];
  for (const [x, z, h, a] of [[0, 0, 1, 0], [0.35, 0.2, 0.72, 2], [-0.25, 0.3, 0.55, 4]]) {
    const top = tall * h;
    const at = (/** @type {number} */ u) => /** @type {V3} */ ([x + 0.22 * Math.sin(u * 5 + a), top * u, z + 0.22 * Math.cos(u * 4 + a)]);
    kit.add(taper([at(0), at(0.25), at(0.5), at(0.75), at(1)], 0.05, 0.02, 16), stem);
    const n = Math.round(top * 1.9);
    for (let k = 1; k <= n; k++) {
      const p = at(k / n);
      const t = k * 2.4 + a;
      const l = 1.15 * (1 - 0.35 * (k / n));
      const g = loft([[0, 0.1, 0.5, 0.5, 2, 0], [0.3, 0.5, 0.5, 0.5, 2, 0.3], [0.75, 0.4, 0.4, 0.4, 2, -0.6], [1, 0.05, 0.3, 0.3, 2, 0.4]], [l, 0.03, 0.2], [0.05, 0.6], [0.05, 0.8]).translate(l / 2 + 0.08, 0, 0).rotateZ(0.55 + 0.25 * Math.sin(k)).rotateY(t);
      kit.add(g.translate(...p), blade);
      kit.add(new THREE.SphereGeometry(0.05, 7, 5).translate(p[0] + Math.cos(t) * 0.07, p[1] + 0.03, p[2] - Math.sin(t) * 0.07), float);
    }
  }
  return kit.build();
}
function seaGrass() {
  const kit = new PaintedKit();
  for (let k = 0; k < 9; k++) {
    const h = 0.55 + 0.4 * ((k * 5) % 4) / 3;
    kit.add(new THREE.ConeGeometry(0.035, h, 3, 3).scale(1, 1, 0.35).translate(0, h / 2, 0).rotateZ(0.25 * Math.cos(k * 2.2)).rotateX(0.25 * Math.sin(k * 2.2)).translate(0.24 * Math.cos(k * 2.4), 0, 0.24 * Math.sin(k * 2.4)), paint(k % 3 ? 0x4c8a3a : 0x7fa045));
  }
  return kit.build();
}
/** Coral like antlers. @param {number} [colour] */
export function branchCoral(colour = 0xe0705c) {
  const kit = new PaintedKit();
  const tip = paint(new THREE.Color(colour).lerp(new THREE.Color(0xffffff), 0.55).getHex());
  const grow = (/** @type {V3} */ from, /** @type {number} */ turn, /** @type {number} */ lean, /** @type {number} */ l, /** @type {number} */ r, /** @type {number} */ left) => {
    const to = /** @type {V3} */ ([from[0] + Math.cos(turn) * Math.sin(lean) * l, from[1] + Math.cos(lean) * l, from[2] + Math.sin(turn) * Math.sin(lean) * l]);
    const mid = /** @type {V3} */ ([(from[0] + to[0]) / 2 + 0.05 * Math.cos(turn), (from[1] + to[1]) / 2 - 0.03, (from[2] + to[2]) / 2 + 0.05 * Math.sin(turn)]);
    kit.add(taper([from, mid, to], r, r * 0.72, 4), paint(colour));
    if (!left) return void kit.add(new THREE.SphereGeometry(r * 0.9, 7, 5).translate(...to), tip);
    for (const s of [-1, 1]) grow(to, turn + s * 0.9, lean + 0.12 * s + 0.05, l * 0.76, r * 0.74, left - 1);
  };
  for (let k = 0; k < 5; k++) grow([0.1 * Math.cos(k * 1.26), 0, 0.1 * Math.sin(k * 1.26)], k * 1.26, 0.55, 0.42, 0.085, 2);
  return kit.build();
}
function tableCoral() {
  const kit = new PaintedKit();
  for (const [x, z, y, r] of [[0, 0, 0.75, 1], [0.6, 0.35, 0.42, 0.62], [-0.55, 0.4, 0.26, 0.5]]) {
    kit.add(latheY([[0.16 * r, 0], [0.1 * r, y * 0.6], [0.3 * r, y * 0.88], [r * 0.95, y * 0.97], [r, y * 1.03], [r * 0.9, y * 1.07], [0.001, y * 1.02]], 22).translate(x, 0, z), paint(0xb57a4a, 19));
  }
  return kit.build();
}
const roundCoral = () => new PaintedKit().add(lump(0.62, 3, 0.1).scale(1.1, 0.8, 1).translate(0, 0.28, 0), { main: new THREE.Color(0x9b9a45), second: new THREE.Color(0x5c5f2a), finish: 10 }).add(lump(0.36, 8, 0.1).scale(1, 0.85, 1).translate(0.7, 0.18, 0.3), { main: new THREE.Color(0xa86a86), second: new THREE.Color(0x6e3f58), finish: 10 }).build();
/** Pipes of sponge, open at the top. @param {number} [colour] */
export function tubeSponge(colour = 0x8f5fc0) {
  const kit = new PaintedKit();
  for (const [x, z, h, r] of [[0, 0, 1.3, 0.17], [0.28, 0.1, 0.95, 0.15], [-0.18, 0.24, 0.8, 0.14], [0.08, -0.28, 0.62, 0.13], [-0.26, -0.12, 0.45, 0.12]]) {
    kit.add(latheY([[r * 0.7, 0], [r * 0.85, h * 0.4], [r * 1.08, h * 0.94], [r, h], [r * 0.72, h * 0.97], [r * 0.6, h * 0.7], [0.001, h * 0.68]], 14).rotateX(z * 0.5).rotateZ(-x * 0.5).translate(x, 0, z), paint(colour, 19));
  }
  return kit.build();
}
/** A fan of fine twigs, all in one plane across the current. @param {number} [colour] */
export function fan(colour = 0xc2467a) {
  const kit = new PaintedKit();
  const c = paint(colour);
  const grow = (/** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ lean, /** @type {number} */ l, /** @type {number} */ r, /** @type {number} */ left) => {
    const [y2, z2] = [y + Math.cos(lean) * l, z + Math.sin(lean) * l];
    kit.add(taper([[0, y, z], [0.015, (y + y2) / 2, (z + z2) / 2 + 0.02], [0, y2, z2]], r, r * 0.7, 3), c);
    if (left) for (const s of left === 4 ? [-1.3, -0.5, 0.4, 1.2] : [-0.9, 0.8]) grow(y2, z2, lean * 0.86 + s * 0.42, l * 0.76, r * 0.7, left - 1);
  };
  grow(0, 0, 0, 0.32, 0.045, 4);
  return kit.build();
}
function boulder() {
  const kit = new PaintedKit().add(lump(0.7, 4, 0.34).scale(1.25, 0.85, 1).translate(0, 0.25, 0), paint(0x5f665f, 19));
  kit.add(ball(10, 7).scale(0.24, 0.12, 0.2).translate(0.3, 0.86, 0.12), paint(0xc96f58));
  kit.add(ball(10, 7).scale(0.16, 0.1, 0.16).translate(-0.28, 0.82, -0.18), paint(0x9d8a3a));
  return kit.build();
}
