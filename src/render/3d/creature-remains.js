// @ts-check
// A dead body as it is eaten and rots: its flesh goes in bites, from the belly outwards, raw at their edges, and its bones
// come to show and are all that is left. The flesh is the body's own skin and parts, cut away in their shaders; the bones are
// made from the anatomy's own. Render-side only: how much is left is the simulation's (`CreatureStage.carcasses`).

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** @typedef {import("./clay-parts/clay-view.js").WornCreature} WornCreature */
/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */

/** Of the flesh, what goes before eyes, teeth and claws do. */
const HARD = 0.82;
const IVORY = 0xece0c4;

const FIELD = /* glsl */ `
varying vec3 vGnaw;
uniform float uGnaw;
uniform vec4 uGnawAt; // the middle of the body, and how far it reaches from there
float gnHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gnNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gnHash(i), gnHash(i + vec3(1, 0, 0)), f.x), mix(gnHash(i + vec3(0, 1, 0)), gnHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(gnHash(i + vec3(0, 0, 1)), gnHash(i + vec3(1, 0, 1)), f.x), mix(gnHash(i + vec3(0, 1, 1)), gnHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// How long flesh lasts, 0 .. 1: the belly first and the ends last, in lumps.
float gnLasts() {
  vec3 q = (vGnaw - uGnawAt.xyz) / uGnawAt.w;
  float lumps = 0.68 * gnNoise(q * 6.5) + 0.32 * gnNoise(q * 14.0 + 5.0);
  return 0.55 * lumps + 0.45 * clamp(length(q) * 1.15, 0.0, 1.0);
}
`;

/**
 * Let a material be eaten away. Its program changes, so it is done once and kept.
 * @param {THREE.Material} material @param {Record<string, { value: any }>} uniforms
 */
function gnawed(material, uniforms) {
  if (material.userData.gnawed) return;
  material.userData.gnawed = true;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGnaw;")
      .replace("#include <project_vertex>", "vGnaw = transformed;\n#include <project_vertex>");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FIELD}`)
      .replace("#include <clipping_planes_fragment>", /* glsl */ `#include <clipping_planes_fragment>
        float gnLeft = uGnaw > 0.0 ? gnLasts() - mix(0.13, 1.02, uGnaw) : 1.0;
        if (gnLeft < 0.0) discard;`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `
        if (uGnaw > 0.0) {
          // Raw at the edge of a bite, and all through on the inside.
          float raw = gl_FrontFacing ? 1.0 - smoothstep(0.018, 0.05, gnLeft) : 1.0;
          vec3 meat = mix(vec3(0.42, 0.055, 0.045), vec3(0.62, 0.16, 0.11), gnNoise(vGnaw / uGnawAt.w * 26.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, meat, raw);
          diffuseColor.a = mix(diffuseColor.a, 1.0, raw);
        }
        #include <roughnessmap_fragment>`);
  };
  material.customProgramCacheKey = () => `${key}-gnawed`;
  material.side = THREE.DoubleSide;
  material.needsUpdate = true;
}

/** A long bone from the origin along +y: two knobs and a shaft. @param {number} length @param {number} r its knobs' radius */
function longBone(length, r) {
  const k = Math.min(r, length * 0.3);
  const points = [[0, -0.6 * k], [0.75 * k, -0.35 * k], [k, 0.15 * k], [0.7 * k, 0.8 * k], [0.46 * k, 1.6 * k], [0.42 * k, length / 2], [0.46 * k, length - 1.6 * k], [0.7 * k, length - 0.8 * k], [k, length - 0.15 * k], [0.75 * k, length + 0.35 * k], [0, length + 0.6 * k]];
  return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 8);
}

/**
 * The bones of a body as one skinned mesh in its creature space, each riding on the bone it was made from.
 * @param {Anatomy} an @param {THREE.Skeleton} skeleton @param {THREE.Material} material
 */
export function skeletonMesh(an, skeleton, material) {
  /** @type {THREE.BufferGeometry[]} */
  const list = [];
  const Y = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  /** @param {THREE.BufferGeometry} g @param {number} bone @param {number} [shade] */
  const add = (g, bone, shade = 1) => {
    const n = g.attributes.position.count;
    g.deleteAttribute("uv");
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(n * 4).map((_, k) => (k % 4 ? 0 : bone)), 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, k) => (k % 4 ? 0 : 1)), 4));
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(shade), 3));
    list.push(g.index ? g.toNonIndexed() : g);
  };
  const { spine, head } = an;
  const place = new Map(spine.bones.map((b, k) => [b, k]));
  const thickest = Math.max(...spine.radii);
  an.bones.forEach((b, i) => {
    const from = new THREE.Vector3(...b.head);
    const along = new THREE.Vector3(...b.tail).sub(from);
    const length = along.length();
    if (length < 1e-4) return;
    along.divideScalar(length);
    q.setFromUnitVectors(Y, along);
    const k = place.get(i);
    if (k === undefined) {
      const part = an.parts[b.part];
      if (part?.kind !== "app" || !(b.radius > 0)) return;
      add(longBone(length, Math.max(0.3 * b.radius, 0.004 * an.scale)).applyMatrix4(new THREE.Matrix4().compose(from, q, one)), i);
      return;
    }
    if (k === 0) return;
    // The backbone, nearer the back than the belly, a knuckle to each joint; ribs where the trunk is deep.
    const up = new THREE.Vector3(...b.up).normalize();
    const r = (spine.radii[k] + (spine.radii[k + 1] ?? spine.radii[k])) / 2;
    const deep = (spine.depths[k] + (spine.depths[k + 1] ?? spine.depths[k])) / 2;
    const base = from.clone().addScaledVector(up, 0.4 * deep);
    const knuckles = Math.max(1, Math.round(length / (0.55 * r)));
    for (let v = 0; v < knuckles; v++) {
      const at = base.clone().addScaledVector(along, ((v + 0.5) / knuckles) * length);
      add(new THREE.SphereGeometry(1, 8, 6).applyMatrix4(new THREE.Matrix4().compose(at, q, new THREE.Vector3(0.21 * r, (0.42 * length) / knuckles, 0.21 * r))), i);
      add(new THREE.ConeGeometry(0.1 * r, 0.42 * deep, 6).applyMatrix4(new THREE.Matrix4().compose(at.addScaledVector(up, 0.26 * deep), new THREE.Quaternion().setFromUnitVectors(Y, up), one)), i);
    }
    if (r < 0.62 * thickest || k + 1 >= spine.bones.length) return;
    const left = new THREE.Vector3().crossVectors(up, along).normalize();
    const ribs = Math.max(1, Math.round(length / (0.6 * r)));
    for (let v = 0; v < ribs; v++) {
      const mid = from.clone().addScaledVector(along, ((v + 0.5) / ribs) * length);
      // Open under the belly.
      const arc = Math.PI * 1.62;
      const g = new THREE.TorusGeometry(1, 0.075, 6, 22, arc).rotateZ(Math.PI / 2 - arc / 2);
      add(g.applyMatrix4(new THREE.Matrix4().makeBasis(left.clone().multiplyScalar(0.76 * r), up.clone().multiplyScalar(0.72 * deep), along.clone().multiplyScalar(r)).setPosition(mid)), i);
    }
  });
  // The skull, with its hollows.
  const c = new THREE.Vector3(...head.centre);
  const [hx, hy, hz] = head.radii;
  const S = spine.bones[head.bone] ?? 0;
  const nose = new THREE.Vector3(...spine.joints[0]).sub(new THREE.Vector3(...spine.joints[1])).normalize();
  const crown = new THREE.Vector3(0, 0, 1).addScaledVector(nose, -nose.z).normalize();
  const side = new THREE.Vector3().crossVectors(crown, nose);
  const skull = new THREE.Matrix4().makeBasis(nose, side, crown).setPosition(c);
  add(new THREE.SphereGeometry(1, 16, 12).scale(0.62 * hx, 0.72 * hy, 0.66 * hz).translate(-0.12 * hx, 0, 0.08 * hz).applyMatrix4(skull), S);
  add(new THREE.SphereGeometry(1, 12, 8).scale(0.55 * hx, 0.42 * hy, 0.3 * hz).translate(0.36 * hx, 0, -0.14 * hz).applyMatrix4(skull), S);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(1, 10, 8).scale(0.17 * hx, 0.17 * hy, 0.2 * hz).translate(0.28 * hx, s * 0.5 * hy, 0.26 * hz).applyMatrix4(skull), S, 0.12);
  const g = /** @type {THREE.BufferGeometry} */ (mergeGeometries(list));
  for (const p of list) p.dispose();
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.bind(skeleton, new THREE.Matrix4());
  return mesh;
}

export class Remains {
  /** @param {WornCreature} mesh */
  constructor(mesh) {
    this.mesh = mesh;
    this.uniforms = { uGnaw: { value: 0 }, uGnawAt: { value: new THREE.Vector4(0, 0, 0, 1) } };
    /** @type {THREE.SkinnedMesh | null} */
    this.bones = null;
    this.eaten = 0;
    /** Drawn, though whole, as one that can be eaten: its shaders are then made before a body is first bitten into. */
    this.primed = false;
  }

  /** The body's middle and its reach, as its bones lie. */
  measure() {
    const { anatomy, bones } = this.mesh;
    const at = this.uniforms.uGnawAt.value.set(0, 0, 0, 0);
    const mid = anatomy.spine.bones;
    const b = bones[mid[Math.floor(mid.length * 0.55)]].position;
    let far = 0;
    for (const o of bones) far = Math.max(far, o.position.distanceTo(b));
    at.set(b.x, b.y, b.z, Math.max(0.01, far * 0.95));
  }

  /** Show it with so much of its flesh gone, once it is posed. @param {number} eaten 0 .. 1 */
  show(eaten) {
    const { mesh } = this;
    if (eaten <= 0.004 && !this.primed) return;
    if (!this.bones) {
      this.bones = skeletonMesh(mesh.anatomy, mesh.skeleton, new THREE.MeshStandardMaterial({ color: IVORY, roughness: 0.75, vertexColors: true }));
      mesh.group.add(this.bones);
      this.measure();
    }
    // Parts drawn joined are joined when they are first seen from so far off.
    mesh.group.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh && o !== this.bones) gnawed(/** @type {THREE.Material} */ (o.material), this.uniforms);
    });
    this.eaten = eaten;
    this.uniforms.uGnaw.value = eaten;
    for (const o of [...mesh.attached, ...mesh.kitObjects]) o.visible = eaten < HARD;
    mesh.body.castShadow = eaten < HARD;
    // What stood on the skin comes away with it, sooner or later.
    mesh.wear.parts.forEach((p, i) => {
      if (p.limb === undefined) p.part.object.visible = eaten < 0.42 + 0.45 * ((i * 0.618) % 1);
    });
  }

  /** The mesh is to be another creature's. */
  clear() {
    if (this.bones) {
      this.bones.removeFromParent();
      this.bones.geometry.dispose();
      /** @type {THREE.Material} */ (this.bones.material).dispose();
      this.bones = null;
    }
    this.primed = false;
    this.eaten = this.uniforms.uGnaw.value = 0;
    this.mesh.body.castShadow = true;
    for (const p of this.mesh.wear.parts) p.part.object.visible = true;
  }
}
