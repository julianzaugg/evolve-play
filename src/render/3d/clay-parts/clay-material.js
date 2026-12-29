// @ts-check
// What a part drawn by code is made of on screen: the creature's own skin material (its pattern carried on across the
// part from where it is rooted), with the part's other slots (horn, plate, gum, iris) from a palette, its creases
// shaded, and its few bones turned in the vertex shader. Geometry is shared by every creature; all that differs is here.

import * as THREE from "three";
import { LOOK_GENES, lookDefault } from "../../../core/anatomy/genes.js";
import { anatomyPalette } from "../../palette.js";
import { colourOf, makeSkinMaterial } from "../skin-material.js";
import { SLOTS } from "./clay.js";

/** @typedef {import("./clay.js").ClayMesh} ClayMesh */
/** @typedef {import("./clay.js").Slot} Slot */
/** @typedef {import("./clay-limb.js").LaidLimb} LaidLimb */

/** The most bones a part has: a hand's fourteen, and room; and for the few long coils, twice that. */
const BONES = [16, 32];

/** How wet or polished each slot is, 0..1. @type {Partial<Record<Slot, number>>} */
const GLOSS = { horn: 0.3, hornDark: 0.35, bone: 0.12, plate: 0.22, plateDark: 0.12, gum: 0.75, tooth: 0.8, tongue: 0.7, sclera: 0.95, iris: 1, pupil: 1, facet: 0.9, throat: 0.3, nose: 0.6 };

/** @param {number} hex */
const hex = (hex) => new THREE.Color(hex);
/** White clay, warm in the folds as Spore's palettes show their blocks. @type {Record<Slot, THREE.Color>} */
const CLAY = {
  skin: hex(0xe9d9c8), soft: hex(0xf6efe3), crease: hex(0xc9a68c), horn: hex(0xf5efe3), hornDark: hex(0xc9b095), bone: hex(0xf4ecdc), plate: hex(0xe6d8c6), plateDark: hex(0xb39a80),
  membrane: hex(0xeadfce), ray: hex(0xc4a98d), gum: hex(0xd9a392), tooth: hex(0xfaf6ea), tongue: hex(0xd99a8c), sclera: hex(0xf7f3ea), iris: hex(0xa9a294), pupil: hex(0x2c2926), facet: hex(0x8d8a86), throat: hex(0x7a4a40), nose: hex(0x8a7468),
};

/** The slots in a creature's own colours. @param {Readonly<Record<string, number>>} paint @returns {Record<Slot, THREE.Color>} */
function coloursOf(paint) {
  const pal = anatomyPalette(paint);
  const [h, s, l] = pal.base;
  const base = colourOf(pal.base);
  const cream = hex(0xf0dfc2);
  return {
    skin: base,
    // What the skin fades towards.
    soft: cream.clone().lerp(base, 0.22),
    crease: base.clone().multiplyScalar(0.45),
    horn: hex(0xf1e4c8).lerp(base, 0.06),
    hornDark: colourOf([(h + 12) % 360, Math.min(0.5, s * 0.75), 0.2 + 0.12 * l]),
    bone: hex(0xefe0c4),
    plate: colourOf(pal.coat).lerp(colourOf([(h + 14) % 360, s * 0.7, Math.min(0.5, l * 0.75)]), 0.4),
    plateDark: colourOf([h, s * 0.6, 0.16]),
    // With the soft finish fins and blades have the detail colour, so they can stand out from the body.
    membrane: colourOf(paint.soft > 0.5 ? pal.detail : pal.fin),
    ray: colourOf([pal.fin[0], pal.fin[1] * 0.9, pal.fin[2] * 0.5]),
    gum: hex(0xb8574f),
    tooth: hex(0xf6ecd2),
    tongue: hex(0xc9605c),
    sclera: hex(0xf4ecd6),
    iris: colourOf(pal.iris),
    pupil: hex(0x0d0b0a),
    facet: colourOf([(pal.iris[0] + 10) % 360, 0.55, 0.32]),
    throat: hex(0x3a1412),
    nose: colourOf([h, s * 0.35, 0.11]),
    ...(pal.hard ? Object.fromEntries(Object.entries(pal.hard).map(([slot, hsl]) => [slot, colourOf(hsl)])) : {}),
  };
}

/** Each bone's parent's matrix, then its own turn: a point takes its share of the angle about the bone's own pivot. */
const bendPars = (/** @type {number} */ room) => /* glsl */ `
uniform mat4 uBones[${room}];
uniform vec4 uPivots[${room}];
uniform vec3 uAxes[${room}];
vec3 cpTurn(vec3 v, vec3 k, float g) { return v * cos(g) + cross(k, v) * sin(g) + k * dot(k, v) * (1.0 - cos(g)); }`;

const vertexHead = (/** @type {number} */ room) => /* glsl */ `
attribute vec3 aPaint;
attribute float aShade;
attribute vec2 aBend;
attribute vec3 aKey;
attribute vec3 aKeyLean;
uniform float uKey;
${bendPars(room)}
uniform vec4 uAlongAt, uRoundAt;
uniform float uThick, uRegion;
#ifdef LAID
attribute vec4 aLaid;
#endif
attribute float aGrow;
uniform mat4 uRestAt;
uniform vec3 uFlowAt;
uniform float uLength;
varying vec3 vRest, vRestN, vFlow;
varying float vGrow;
flat varying vec2 vSlots;
varying vec2 vMixShade;
varying vec4 vRegion;`;
const BEND_NORMAL = /* glsl */ `
objectNormal += uKey * aKeyLean;
if (aBend.x > 0.5) {
  int b = int(aBend.x - 0.5);
  objectNormal = mat3(uBones[b]) * cpTurn(objectNormal, uAxes[b], uPivots[b].w * aBend.y);
}`;
const BEND = /* glsl */ `
transformed += uKey * aKey;
if (aBend.x > 0.5) {
  int b = int(aBend.x - 0.5);
  transformed = (uBones[b] * vec4(uPivots[b].xyz + cpTurn(transformed - uPivots[b].xyz, uAxes[b], uPivots[b].w * aBend.y), 1.0)).xyz;
}`;

/** A part's geometry, shared by all that wear it. @type {WeakMap<ClayMesh, THREE.BufferGeometry>} */
const geometries = new WeakMap();
/** @param {ClayMesh} mesh */
export function clayGeometry(mesh) {
  let g = geometries.get(mesh);
  if (!g) {
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(mesh.position, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(mesh.normal, 3));
    g.setAttribute("aPaint", new THREE.BufferAttribute(mesh.paint, 3));
    g.setAttribute("aShade", new THREE.BufferAttribute(mesh.shade, 1));
    g.setAttribute("aGrow", new THREE.BufferAttribute(mesh.grow, 1));
    g.setAttribute("aBend", new THREE.BufferAttribute(mesh.bend, 2));
    if (mesh.key) {
      g.setAttribute("aKey", new THREE.BufferAttribute(mesh.key.move, 3));
      g.setAttribute("aKeyLean", new THREE.BufferAttribute(mesh.key.lean, 3));
    }
    g.setIndex(new THREE.BufferAttribute(mesh.index, 1));
    g.computeBoundingSphere();
    geometries.set(mesh, g);
  }
  return g;
}

/**
 * Where a part is rooted on its body, for the skin's pattern: how `u` along the body and `v` round it change over the part
 * (each a direction in the part's units, and its value at the root), and how thick the flesh is;
 * `limb` for a part on a limb's end, which wears the limb's colour and not the belly's.
 * @typedef {{ along: [number, number, number, number], round: [number, number, number, number], thick: number, limb?: boolean }} Rooted
 */

/** A tentacle's geometry on the limb it is laid along: one creature's own. @param {LaidLimb} laid */
function laidGeometry({ mesh, region, skinIndex, skinWeight }) {
  const g = clayGeometry(mesh);
  g.setAttribute("aLaid", new THREE.BufferAttribute(region, 4));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
  return g;
}

/** A part drawn by code, as an object to put in a scene: its mesh, painted, with a port to open or shut. */
export class ClayObject {
  /**
   * @param {ClayMesh} mesh
   * @param {{ paint?: Readonly<Record<string, number>> | null, length?: number, scale?: number, root?: Rooted, rest?: THREE.Matrix4, flow?: readonly number[], laid?: LaidLimb, skeleton?: THREE.Skeleton }} [o] without `paint`, white clay;
   *   `rest`: where the part stands on the body at rest, `flow`: which way the body's grain runs there;
   *   `laid`, with the creature's `skeleton`: the part is one of its limbs, `mesh` the one laid along it, and it moves with the bones
   */
  constructor(mesh, { paint = null, length = 1, scale = length, root, rest, flow, laid, skeleton } = {}) {
    const plain = { baseHue: 0, baseSat: 0, baseLight: 0.5, coatHue: 0, coatSat: 0, coatLight: 0, coatPattern: 0, coatScale: 0.5, coatAmount: 0, coatWarp: 0, detailHue: 0, detailSat: 0, detailLight: 0, detailPattern: 0, detailScale: 0.5, detailAmount: 0, countershade: 0, bellyLight: 0, finTint: 0, sheen: 0.2, scaleSize: 0, scaleRelief: 0, wetness: 0.1, plating: 0, ...Object.fromEntries(LOOK_GENES.map((k) => [k, lookDefault(k)])) };
    this.mesh = mesh;
    /** Each port's value. @type {Map<string, number>} */
    this.ports = new Map();
    const skin = makeSkinMaterial(paint ?? plain, length, scale);
    this.skin = skin;
    if (skin.defines?.SK_SOFT) skin.defines.SK_PART = 1;
    const colours = paint ? coloursOf(paint) : CLAY;
    const room = mesh.bones.length > BONES[0] ? BONES[1] : BONES[0];
    this.uniforms = {
      uSlots: { value: SLOTS.map((s) => colours[s]) },
      uGloss: { value: SLOTS.map((s) => (paint ? 1 : 0.45) * (GLOSS[s] ?? 0)) },
      uClay: { value: paint ? 0 : 1 },
      uKey: { value: 0 },
      uBones: { value: Array.from({ length: room }, () => new THREE.Matrix4()) },
      uPivots: { value: Array.from({ length: room }, () => new THREE.Vector4()) },
      uAxes: { value: Array.from({ length: room }, () => new THREE.Vector3(1, 0, 0)) },
      uAlongAt: { value: new THREE.Vector4(...(root?.along ?? [0, 0, 0, 0.3])) },
      uRoundAt: { value: new THREE.Vector4(...(root?.round ?? [0, 0, 0, 0.2])) },
      uRegion: { value: root?.limb ? 2 : 0 },
      uThick: { value: root?.thick ?? 0.1 * scale },
      // Where the part's rest is in the body's own space, and which way the body's grain runs there: the hide's texture
      // and the horn's are laid by these, so they run on from the skin across the part.
      uRestAt: { value: new THREE.Matrix4() },
      uFlowAt: { value: new THREE.Vector3(-1, 0, 0) },
    };
    this.lie(rest, flow);
    const before = skin.onBeforeCompile;
    skin.onBeforeCompile = (shader, renderer) => {
      before.call(skin, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("attribute vec4 aRegion;\nvarying vec4 vRegion;\nattribute vec3 aFlow;\nuniform float uLength;\nvarying vec3 vRest, vRestN, vFlow;", vertexHead(room))
        .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>${BEND_NORMAL}`)
        .replace("vRegion = aRegion;\nvRest = position / uLength;\nvRestN = normal;\nvFlow = aFlow;", /* glsl */ `${BEND}
          vRest = (uRestAt * vec4(position, 1.0)).xyz / uLength;
          vRestN = normalize(mat3(uRestAt) * normal);
          vFlow = uFlowAt;
          vGrow = aGrow;
          vSlots = aPaint.xy;
          vMixShade = vec2(aPaint.z, aShade);
          vRegion = vec4(dot(uAlongAt.xyz, position) + uAlongAt.w, clamp(dot(uRoundAt.xyz, position) + uRoundAt.w, 0.0, 1.0), uRegion, uThick);
          #ifdef LAID
          vRegion = aLaid;
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace("varying vec4 vRegion;", /* glsl */ `varying vec4 vRegion;
          flat varying vec2 vSlots;
          varying vec2 vMixShade;
          uniform vec3 uSlots[${SLOTS.length}];
          uniform float uGloss[${SLOTS.length}];
          uniform float uClay;
          varying float vGrow;
          float cpGloss;
          // Horn, hornDark, bone, plate, plateDark and tooth (\`SLOTS\`) take the hard surface's texture.
          float cpHard(int i) { return (i >= 3 && i <= 7) || i == 11 ? 1.0 : 0.0; }
          vec3 cpSlot(int i, vec3 skin) {
            if (i == 0) return skin;
            #ifdef SK_SOFT
            // A lid or a cuff is a fold of the same skin, only a little paler.
            if (i == 1) return mix(skin, uSlots[1] * skTone, 0.2);
            #else
            if (i == 1) return mix(skin, uSlots[1] * skTone, 0.72);
            #endif
            if (i == 2) return skin * 0.42;
            return uSlots[i];
          }`)
        .replace("#include <roughnessmap_fragment>", /* glsl */ `
          {
            vec3 skin = uClay > 0.5 ? uSlots[0] : diffuseColor.rgb;
            int a = int(vSlots.x + 0.5), b = int(vSlots.y + 0.5);
            float m = clamp(vMixShade.x, 0.0, 1.0);
            diffuseColor.rgb = skMix(cpSlot(a, skin), cpSlot(b, skin), m);
            #ifdef SK_SOFT
            // Horn grows out of the skin: its root takes the skin's colour, and it is dull, not polished.
            cpGloss *= 1.0 - 0.65 * mix(cpHard(a), cpHard(b), m) * (1.0 - step(10.5, vSlots.x));
            diffuseColor.rgb = skMix(diffuseColor.rgb, skin, 0.85 * mix(cpHard(a), cpHard(b), m) * (1.0 - step(10.5, vSlots.x)) * (1.0 - smoothstep(0.04, 0.34, vGrow)));
            #endif
            cpGloss = mix(uGloss[a], uGloss[b], m);
            // The hide's relief is the skin's; horn and teeth have their own, and eyes and gums are smooth.
            skOnSkin = mix(float(a < 3), float(b < 3), m);
            skBumpScale = 1.0 - uClay;
            float hard = mix(cpHard(a), cpHard(b), m);
            skHardH = 0.0;
            skHardRough = 0.0;
            skHardGloss = 0.0;
            if (hard > 0.0 && uClay < 0.5) {
              int kind = SK_HARD;
              // A tooth stays a tooth: of the styles, only those a tooth could be.
              if ((a == 11 || b == 11) && !(kind == 3 || kind == 4 || kind == 6)) kind = 0;
              vec3 done = skHard(kind, diffuseColor.rgb, vRest, clamp(vGrow, 0.0, 1.0), abs(dot(normalize(vNormal), normalize(vViewPosition))));
              diffuseColor.rgb = mix(diffuseColor.rgb, done, hard);
              skHardH *= hard;
              skHardRough *= hard;
              skHardGloss *= hard;
              cpGloss *= 1.0 - 0.8 * hard * step(0.0, skHardRough);
            }
            // Creases go warm and dark, as pressed clay does, and brighter colours keep more of their hue.
            float open = clamp(vMixShade.y, 0.0, 1.0);
            diffuseColor.rgb *= mix(mix(vec3(0.30, 0.20, 0.17), vec3(0.50, 0.32, 0.24), uClay), vec3(1.0), mix(smoothstep(0.12, 0.92, open), 1.0, 0.5 * cpGloss));
          }
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.16, cpGloss * cpGloss);`)
        // A matte finish has no sheen, and so no field for it in the material.
        .replace("#include <lights_physical_fragment>", /* glsl */ `#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
          material.clearcoat = max(material.clearcoat, cpGloss * cpGloss);
          material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.06, cpGloss);
          #endif
          #ifdef USE_SHEEN
          material.sheenColor *= 1.0 - cpGloss;
          #endif`);
    };
    skin.clearcoat = Math.max(skin.clearcoat, 0.02);
    skin.customProgramCacheKey = () => `evolve-clay-part-${room}`;
    if (laid && skeleton) {
      skin.defines = { ...skin.defines, LAID: 1 };
      const object = new THREE.SkinnedMesh(laidGeometry(laid), skin);
      object.bind(skeleton, new THREE.Matrix4());
      // It goes where its limb does, not where it is at rest.
      object.frustumCulled = false;
      this.object = object;
    } else this.object = new THREE.Mesh(clayGeometry(mesh), skin);
    this.own = !!laid;
    this.object.castShadow = true;
    this.object.receiveShadow = true;
    this.pose();
    if (mesh.bones.length || mesh.key) {
      // Its shadow opens with it.
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      depth.onBeforeCompile = (shader) => {
        for (const u of /** @type {const} */ (["uKey", "uBones", "uPivots", "uAxes"])) shader.uniforms[u] = this.uniforms[u];
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\nattribute vec2 aBend;\nattribute vec3 aKey;\nuniform float uKey;${bendPars(room)}`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>${BEND}`);
      };
      depth.customProgramCacheKey = () => `evolve-clay-part-depth-${room}`;
      this.object.customDepthMaterial = depth;
    }
  }

  /** Move every bone of a port: 0 at rest, 1 all the way. @param {string} port @param {number} value */
  setPort(port, value) {
    if (this.ports.get(port) === value || (this.mesh.key?.port !== port && !this.mesh.bones.some((b) => b.port === port))) return;
    this.ports.set(port, value);
    if (this.mesh.key?.port === port) this.uniforms.uKey.value = value;
    this.pose();
  }

  /** Lay the bones for the ports as they are: a parent always comes before what it carries. */
  pose() {
    const { uBones, uPivots, uAxes } = this.uniforms;
    /** @type {THREE.Matrix4[]} */
    const whole = [];
    this.mesh.bones.forEach((b, i) => {
      const angle = b.angle * (this.ports.get(b.port) ?? 0);
      const carried = uBones.value[i];
      if (b.parent) carried.copy(whole[b.parent - 1]);
      else carried.identity();
      uPivots.value[i].set(b.pivot[0], b.pivot[1], b.pivot[2], angle);
      uAxes.value[i].set(b.axis[0], b.axis[1], b.axis[2]);
      whole.push(new THREE.Matrix4()
        .makeTranslation(b.pivot[0], b.pivot[1], b.pivot[2])
        .multiply(new THREE.Matrix4().makeRotationAxis(uAxes.value[i], angle))
        .multiply(new THREE.Matrix4().makeTranslation(-b.pivot[0], -b.pivot[1], -b.pivot[2]))
        .premultiply(carried));
    });
  }

  /** @param {THREE.Matrix4} [rest] @param {readonly number[]} [flow] */
  lie(rest, flow) {
    if (rest) this.uniforms.uRestAt.value.copy(rest);
    if (flow) this.uniforms.uFlowAt.value.set(flow[0], flow[1], flow[2]).normalize();
  }

  /** Wear it on a body that has changed: its colours, its size and where the part is rooted. @param {{ paint: Readonly<Record<string, number>>, length: number, scale: number, root: Rooted, rest?: THREE.Matrix4, flow?: readonly number[] }} o */
  fit({ paint, length, scale, root, rest, flow }) {
    this.lie(rest, flow);
    this.skin.setPaint(paint, length, scale);
    this.skin.clearcoat = Math.max(this.skin.clearcoat, 0.02);
    const colours = coloursOf(paint);
    this.uniforms.uSlots.value = SLOTS.map((s) => colours[s]);
    this.uniforms.uAlongAt.value.set(...root.along);
    this.uniforms.uRoundAt.value.set(...root.round);
    this.uniforms.uRegion.value = root.limb ? 2 : 0;
    this.uniforms.uThick.value = root.thick;
  }

  /** Whether another mesh can be drawn by it: one with no more bones than it was made with room for. @param {ClayMesh} mesh */
  holds(mesh) {
    const has = (/** @type {ClayMesh} */ m) => !!(m.bones.length || m.key);
    return this.uniforms.uBones.value.length === (mesh.bones.length > BONES[0] ? BONES[1] : BONES[0]) && has(mesh) === has(this.mesh);
  }

  /** Draw another shape of the same part (a dial moved, or a lighter form). @param {ClayMesh} mesh */
  setMesh(mesh) {
    this.mesh = mesh;
    this.object.geometry = clayGeometry(mesh);
    this.pose();
  }

  /** The same for a limb. @param {LaidLimb} laid */
  setLaid(laid) {
    this.object.geometry.dispose();
    this.mesh = laid.mesh;
    this.object.geometry = laidGeometry(laid);
  }

  /** @param {THREE.Vector3} direction the light travels, in the world @param {THREE.Camera} camera */
  setLight(direction, camera) {
    this.skin.setLight(direction, camera);
  }

  dispose() {
    this.object.removeFromParent();
    if (this.own) this.object.geometry.dispose();
    this.skin.dispose();
    this.object.customDepthMaterial?.dispose();
  }
}
