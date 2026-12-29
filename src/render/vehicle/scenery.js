// @ts-check
// Where vehicles are built and tried out: a yard on a road through open country, a jetty on a bay with the sea beyond it,
// for submersibles a reef that falls away into the deep, and for flyers the yard with cloud above. It has no edge: ground and water follow the vehicle, and trees, stones
// and buoys are strewn by squares round it. What is under a point (road, how high the sea stands) is asked of it, so
// what is seen is what the vehicle feels. Render-side only.
//
// Space: x along the road out of the yard, y up, z right; the yard is at the origin.

import * as THREE from "three";
import { PaintedKit, TRIM, finishMaterial } from "../build/finish.js";
import { block, post } from "../build/maker.js";
import { Strewn, lump } from "../build/strewn.js";
import { Undersea, bedAt } from "../build/undersea.js";

/** @typedef {import("../../core/vehicle/vehicle-parts.js").Realm} Realm */

/** Half as wide as the road is. */
const ROAD = 2.6;
/** How far the bay reaches before the open sea, and over how much it grows rough. */
const BAY = 70;
const OPENING = 110;

/** The middle of the road, at a place along it. @param {number} x */
const roadAt = (x) => 26 * (1 - Math.cos(x * 0.017));
/** The swells, as [way x, way z, waves a unit, height, pace]; the shader has the same. */
const SWELLS = [[0.9, 0.44, 0.21, 0.5, 1.1], [0.55, -0.83, 0.33, 0.3, 1.5], [0.98, -0.2, 0.62, 0.13, 2.2]];

const NOISE = /* glsl */ `
float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sNoise(vec2 x) { vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y); }
float sFbm(vec2 p) { return 0.5 * sNoise(p) + 0.28 * sNoise(p * 2.1 + 7.0) + 0.15 * sNoise(p * 4.3 + 3.0) + 0.07 * sNoise(p * 8.9); }`;

const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDir; uniform float uTime; uniform vec3 uFloor;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(vec3(0.72, 0.84, 0.9), vec3(0.16, 0.42, 0.74), smoothstep(0.0, 0.6, d.y));
  if (d.y > 0.02) {
    vec2 p = d.xz / (d.y + 0.16) * 1.4 + uTime * 0.006;
    float c = smoothstep(0.5, 0.78, sFbm(p)) * smoothstep(0.02, 0.22, d.y);
    col = mix(col, vec3(1.0, 0.99, 0.97) * (0.86 + 0.14 * sNoise(p * 3.0)), c * 0.9);
  }
  col += vec3(1.0, 0.9, 0.7) * 0.5 * pow(max(0.0, dot(d, normalize(vec3(0.5, 0.62, 0.36)))), 90.0);
  gl_FragColor = vec4(mix(uFloor, col, smoothstep(-0.04, 0.012, d.y)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const GROUND_COLOUR = /* glsl */ `
#include <color_fragment>
{
  vec2 p = vAt.xz; float a = sFbm(p * 0.13); float b = sFbm(p * 0.9 + 11.0); float fine = sNoise(p * 9.0);
  vec3 grass = mix(vec3(0.12, 0.25, 0.055), vec3(0.33, 0.42, 0.12), smoothstep(0.25, 0.7, a)) * (0.78 + 0.3 * b + 0.14 * fine);
  grass = mix(grass, vec3(0.44, 0.38, 0.2) * (0.8 + 0.3 * b), smoothstep(0.56, 0.74, sFbm(p * 0.05 + 40.0)) * 0.7);
  vec3 earth = mix(vec3(0.40, 0.29, 0.18), vec3(0.58, 0.46, 0.31), b) * (0.88 + 0.2 * fine);
  float z = p.y - 26.0 * (1.0 - cos(p.x * 0.017));
  float d = abs(z) - ${ROAD.toFixed(1)};
  // Two ruts in the road.
  earth *= 1.0 - 0.2 * smoothstep(0.34, 0.1, abs(abs(z) - 0.95)) * smoothstep(0.25, 0.6, b + 0.2);
  d = min(d, length(p) - 7.5);
  diffuseColor.rgb = mix(grass, earth, 1.0 - smoothstep(-0.25, 0.3, d + 0.8 * (b - 0.5)));
  // Flags laid in the yard.
  float yard = 1.0 - smoothstep(5.3, 5.5, length(p) + 0.3 * (b - 0.5));
  vec2 q = p * 0.9; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = abs(fract(q) - 0.5);
  float gap = smoothstep(0.44, 0.48, max(c.x, c.y));
  vec3 flags = mix(vec3(0.40, 0.385, 0.35), vec3(0.54, 0.52, 0.47), sHash(floor(q))) * (0.86 + 0.2 * fine);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(flags, vec3(0.2, 0.19, 0.12), gap), yard);
}`;

const SEA_HEAD = /* glsl */ `uniform float uTime; varying vec3 vAt; varying float vRough;`;
const SEA_VERTEX = /* glsl */ `
#include <begin_vertex>
{
  vec2 w = (modelMatrix * vec4(position, 1.0)).xz;
  vRough = smoothstep(${BAY.toFixed(1)}, ${(BAY + OPENING).toFixed(1)}, length(w));
  float amp = 0.09 + 0.91 * vRough;
  ${SWELLS.map(([x, z, k, h, s]) => `transformed.y += amp * ${h.toFixed(2)} * sin(dot(w, vec2(${x.toFixed(2)}, ${z.toFixed(2)})) * ${k.toFixed(2)} + uTime * ${s.toFixed(2)});`).join("\n  ")}
  vAt = vec3(w.x, transformed.y, w.y);
}`;
const SEA_COLOUR = /* glsl */ `
#include <color_fragment>
float sFoam = 0.0;
{
  vec2 p = vAt.xz; float a = sFbm(p * 0.045 + uTime * 0.01);
  diffuseColor.rgb = mix(mix(vec3(0.035, 0.23, 0.27), vec3(0.06, 0.34, 0.36), a), mix(vec3(0.015, 0.1, 0.17), vec3(0.03, 0.17, 0.24), a), vRough);
  // Torn along the wind, thickest on the crests.
  vec2 w = vec2(dot(p, vec2(0.9, 0.44)), dot(p, vec2(-0.44, 0.9)));
  float torn = sFbm(vec2(w.x * 2.6 - uTime * 0.5, w.y * 0.9) + 1.5 * sFbm(p * 0.5));
  sFoam = vRough * smoothstep(0.5, 0.95, vAt.y + 0.7 * (sFbm(p * 0.35 + uTime * 0.05) - 0.45)) * smoothstep(0.44, 0.7, torn) * 0.85;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.93, 0.93), sFoam);
}`;
const SEA_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  // Small waves over the swell, finer than the mesh, fading where they would shimmer.
  vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt))); if (n.y < 0.0) n = -n;
  vec2 p = vAt.xz; float near = 1.0 / (1.0 + length(vViewPosition) * 0.035); float e = 0.06;
  float t = uTime * 0.5;
  #define RIP(q) (sNoise((q) * 1.6 + t) * 0.5 + sNoise((q) * 3.7 - t * 1.4) * 0.26)
  float h = RIP(p); vec2 g = vec2(RIP(p + vec2(e, 0.0)) - h, RIP(p + vec2(0.0, e)) - h) / e;
  n = normalize(n + vec3(-g.x, 0.0, -g.y) * (0.16 + 0.2 * vRough) * near);
  normal = normalize((viewMatrix * vec4(n, 0.0)).xyz);
}`;

/** @param {THREE.MeshStandardMaterial} material @param {(s: { vertexShader: string, fragmentShader: string, uniforms: any }) => void} change */
function changed(material, change) {
  material.onBeforeCompile = change;
  return material;
}

export class Scenery {
  constructor() {
    this.group = new THREE.Group();
    this.time = { value: 0 };
    /** @type {Realm} */
    this.realm = "land";
    this.floor = { value: new THREE.Color() };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(700, 32, 20),
      new THREE.ShaderMaterial({ uniforms: { uTime: this.time, uFloor: this.floor }, vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false }),
    );
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    this.land = new THREE.Group();
    this.ground = new THREE.Mesh(
      new THREE.CircleGeometry(620, 72).rotateX(-Math.PI / 2),
      changed(new THREE.MeshStandardMaterial({ roughness: 1 }), (s) => {
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${NOISE}`).replace("#include <color_fragment>", GROUND_COLOUR);
      }),
    );
    this.ground.receiveShadow = true;
    const open = (/** @type {number} */ room) => (/** @type {number} */ x, /** @type {number} */ z) => Math.abs(z - roadAt(x)) > ROAD + room && Math.hypot(x, z) > 11 + room * 2;
    const leaf = finishMaterial();
    this.strewn = [
      new Strewn(tree(), leaf, { square: 26, reach: 6, each: 2, salt: 1, size: [0.8, 1.9], free: open(2.2) }),
      new Strewn(bush(), leaf, { square: 15, reach: 5, each: 2, salt: 5, size: [0.4, 1.1], free: open(0.7) }),
      new Strewn(stone(), leaf, { square: 21, reach: 5, each: 1, salt: 9, size: [0.35, 1.3], free: open(0.8), lie: 0.5 }),
      new Strewn(tuft(), leaf, { square: 7, reach: 5, each: 5, salt: 3, size: [0.5, 1.1], free: open(0.1) }),
    ];
    this.land.add(this.ground, ...this.strewn.map((s) => s.mesh));

    this.sea = new THREE.Group();
    this.water = new THREE.Mesh(
      seaSheet(),
      changed(new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0, stencilWrite: true, stencilRef: 2, stencilFunc: THREE.NotEqualStencilFunc }), (s) => {
        s.uniforms.uTime = this.time;
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${SEA_HEAD}`).replace("#include <begin_vertex>", SEA_VERTEX);
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", `#include <common>\n${SEA_HEAD}\n${NOISE}`)
          .replace("#include <color_fragment>", SEA_COLOUR)
          .replace("#include <normal_fragment_maps>", SEA_NORMAL)
          // The sky in it, more the flatter it is looked at.
          .replace("#include <opaque_fragment>", "float sF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);\noutgoingLight = mix(outgoingLight, vec3(0.55, 0.72, 0.84), (0.04 + 0.62 * sF) * (1.0 - sFoam));\n#include <opaque_fragment>");
      }),
    );
    this.water.receiveShadow = true;
    this.water.frustumCulled = false;
    // After the boat and the lid in it (works-view.js).
    this.water.renderOrder = 2;
    this.jetty = jetty();
    this.floating = new Strewn(stone(), leaf, { square: 70, reach: 3, each: 1, salt: 21, size: [2, 6], free: (x, z) => Math.hypot(x, z) > 45, lie: 0.2 });
    this.sea.add(this.water, this.jetty, this.floating.mesh);

    this.clouds = new Strewn(cloud(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x9fb2c4, emissiveIntensity: 0.5 }), { square: 90, reach: 4, each: 1, salt: 33, size: [3, 8], free: () => true });
    this.clouds.mesh.castShadow = false;
    this.clouds.mesh.position.y = 46;
    this.group.add(this.land, this.sea, this.clouds.mesh);
    /** The sea floor: made when somebody first goes there. @type {Undersea | null} */
    this.deep = null;
    this.setRealm("land");
    this.about(0, 0, 0);
  }

  /** @param {Realm} realm */
  setRealm(realm) {
    this.realm = realm;
    const deep = realm === "deep";
    if (deep && !this.deep) this.group.add((this.deep = new Undersea({ free: (x, z) => Math.hypot(x, z) > 7 })).group);
    if (this.deep) this.deep.group.visible = deep;
    this.sky.visible = !deep;
    this.land.visible = realm !== "sea" && !deep;
    this.sea.visible = realm === "sea";
    this.clouds.mesh.visible = false;
    // Over land it is the haze the far ground fades into (`WorksView`), or a band of green stands at the horizon from high up.
    this.floor.value.set(realm === "sea" ? 0x2d5f70 : 0xb9d0d8);
  }
  /** Clouds only where they can be flown among. @param {boolean} on */
  setTrying(on) {
    this.clouds.mesh.visible = on && this.realm === "air";
  }

  /** The ground, or the sea, about a place. @param {number} dt @param {number} x @param {number} z */
  about(dt, x, z) {
    this.time.value += dt;
    if (this.realm === "deep") return;
    this.ground.position.set(x, 0, z);
    // By whole steps of its finest squares, so the mesh never swims under the waves.
    this.water.position.set(Math.round(x), 0, Math.round(z));
    if (this.realm === "sea") this.floating.about(x, z);
    else for (const s of this.strewn) s.about(x, z);
    if (this.realm === "air") this.clouds.about(x, z);
  }

  /** How bad the going is, 0 a road or a calm bay, 1 open country or open sea. @param {number} x @param {number} z */
  rough(x, z) {
    if (this.realm === "deep") return 0;
    if (this.realm === "sea") {
      const u = Math.max(0, Math.min(1, (Math.hypot(x, z) - BAY) / OPENING));
      return u * u * (3 - 2 * u);
    }
    if (Math.hypot(x, z) < 7.5) return 0;
    return Math.max(0, Math.min(1, (Math.abs(z - roadAt(x)) - ROAD) / 1.2));
  }
  /** How high the sea floor is. @param {number} x @param {number} z */
  bed(x, z) {
    return bedAt(x, z);
  }
  /** How high the sea stands. @param {number} x @param {number} z */
  swell(x, z) {
    const amp = 0.09 + 0.91 * this.rough(x, z);
    return SWELLS.reduce((y, [wx, wz, k, h, s]) => y + amp * h * Math.sin((x * wx + z * wz) * k + this.time.value * s), 0);
  }
}

/** A sheet of water: squares of one unit near the middle, growing outward. */
function seaSheet() {
  const n = 150;
  const g = new THREE.PlaneGeometry(1, 1, n, n).rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  const far = (/** @type {number} */ v) => {
    const u = Math.round(v * n);
    const a = Math.abs(u);
    return Math.sign(u) * (a <= 40 ? a : 40 + (a - 40) * (1 + ((a - 40) / 35) ** 2 * 17));
  };
  for (let i = 0; i < p.count; i++) p.setXYZ(i, far(p.getX(i)), 0, far(p.getZ(i)));
  return g;
}

/** @param {number} c @param {number} [finish] */
const paint = (c, finish = 0) => ({ main: new THREE.Color(c), second: new THREE.Color(c), finish });

function tree() {
  const kit = new PaintedKit();
  kit.add(new THREE.CylinderGeometry(0.09, 0.17, 1.6, 9).translate(0, 0.8, 0), paint(0x5b452e, TRIM.rubber));
  for (const [x, y, z, r] of [[0, 2.35, 0, 0.95], [0.55, 1.95, 0.25, 0.62], [-0.45, 2.0, -0.4, 0.66], [0.05, 3.05, 0.1, 0.62], [-0.3, 2.1, 0.55, 0.55]]) kit.add(lump(r, x * 7 + z).translate(x, y, z), paint(0x47702a, TRIM.rubber));
  return kit.build();
}
function bush() {
  const kit = new PaintedKit();
  for (const [x, z, r] of [[0, 0, 0.5], [0.42, 0.12, 0.36], [-0.3, 0.32, 0.33]]) kit.add(lump(r, x + z).translate(x, r * 0.7, z), paint(0x5d8034, TRIM.rubber));
  return kit.build();
}
const stone = () => new PaintedKit().add(lump(0.6, 4, 0.34).scale(1.2, 0.8, 1).translate(0, 0.2, 0), paint(0x85837a, TRIM.rubber)).build();
function tuft() {
  const kit = new PaintedKit();
  for (let k = 0; k < 5; k++) kit.add(new THREE.ConeGeometry(0.03, 0.42, 3).translate(0, 0.19, 0).rotateX(0.35 * Math.sin(k * 2.2)).rotateZ(0.35 * Math.cos(k * 2.2)).translate(0.1 * Math.cos(k * 1.3), 0, 0.1 * Math.sin(k * 1.3)), paint(0x688f33, TRIM.rubber));
  return kit.build();
}
function cloud() {
  const kit = new PaintedKit();
  for (const [x, y, z, r] of [[0, 0, 0, 1], [0.95, -0.1, 0.15, 0.72], [-0.95, -0.12, -0.1, 0.76], [0.3, 0.42, -0.2, 0.7], [1.6, -0.25, 0, 0.42], [-1.6, -0.28, 0.1, 0.46]]) kit.add(new THREE.SphereGeometry(r, 18, 12).scale(1, 0.72, 0.9).translate(x, y, z), paint(0xffffff));
  const g = kit.build();
  g.deleteAttribute("color");
  return g;
}
/** Planks on piles along one side of the berth. */
function jetty() {
  const kit = new PaintedKit();
  const wood = paint(0x8a7356, 13);
  const pile = paint(0x5b4a38, TRIM.rubber);
  for (let k = 0; k < 26; k++) kit.add(block(0.4, 0.09, 1.9).translate((k - 12.5) * 0.43, 0.62 + 0.008 * Math.sin(k * 3.3), -4.1), { ...wood, main: new THREE.Color(k % 3 ? 0x8a7356 : 0x7a6449) });
  for (const x of [-5.2, -2.6, 0, 2.6, 5.2]) for (const z of [-3.2, -5]) kit.add(post(0.92, 14).scale(0.14, 2.7, 0.14).translate(x, -1.6, z), pile);
  const m = new THREE.Mesh(kit.build(), finishMaterial());
  m.castShadow = m.receiveShadow = true;
  return m;
}
