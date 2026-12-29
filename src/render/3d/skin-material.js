// @ts-check
// Materials for a creature, all procedural from its paint genes: no image assets.
// The look is playful modelling clay, as Spore's creatures were, to sit with the whimsical Cell stage:
// a satin surface rather than a wet one, soft warm light through thin flesh, friendly colours and bold
// painted patterns.
// - Skin: MeshPhysicalMaterial (satin: a faint clearcoat from wetness, a soft sheen) extended in
//   onBeforeCompile with colour patterns on the skin's own coordinates (aRegion: along the body and round
//   it), countershading, the chosen hide's texture and the scales and bony plates the body evolved
//   (skin-textures.js), clay smudges, and a cheap subsurface glow where the flesh is thin, lit from behind.
//   Regions switch to keratin, plate or mouth colours.
// - Fins: translucent, double-sided membranes with darker rays and paler, clearer edges.
// - Eyes: sclera, an iris with fibres and a pupil, under a glossy cornea; dimmer grades are darker cups.
// - Keratin: teeth, claws and spikes.

import * as THREE from "three";
import { FINISHES, HARDS, HIDES, MARKINGS, lookIndex } from "../../core/anatomy/looks.js";
import { anatomyPalette } from "../palette.js";
import { HARD_GLSL, HIDE_GLSL, MARKING_GLSL, NOISE_3D } from "./skin-textures.js";

/** @typedef {import("../palette.js").HSL} HSL */

/**
 * A linear-space colour from the palette's HSL.
 * @param {HSL} c
 */
export function colourOf(c) {
  return new THREE.Color().setHSL(c[0] / 360, c[1], c[2], THREE.SRGBColorSpace);
}

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;

const NOISE = /* glsl */ `
float skHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 skHash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float skNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(skHash(i), skHash(i + vec2(1.0, 0.0)), u.x), mix(skHash(i + vec2(0.0, 1.0)), skHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float skFbm(vec2 p) { return 0.5 * skNoise(p) + 0.25 * skNoise(p * 2.03) + 0.125 * skNoise(p * 4.01); }
// Voronoi: x = nearest distance, y = second nearest, z = cell id.
vec3 skVoronoi(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = skHash2(i + g);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = skHash(i + g); } else if (d < d2) { d2 = d; }
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}
`;

const SKIN_PARS = /* glsl */ `
uniform vec3 uBase, uCoat, uDetail, uBelly, uKeratin, uPlate, uMouth;
uniform vec4 uCoatP;   // pattern (0 mottle, 1 stripes, 2 spots, 3 net), frequency, amount, warp
uniform vec4 uDetailP; // the same for the detail layer
uniform vec4 uSkin;    // countershade, scale frequency, scale relief, wetness
uniform vec2 uLook;    // the hide's grain size and depth
uniform vec2 uArmour;  // plating, a pearly finish
uniform vec4 uKinds;   // which hide, pattern and hard surface (looks.js), and whether evolved scales show
#if SK_FULL == 1
#define SK_HIDE int(uKinds.x + 0.5)
#define SK_MARK int(uKinds.y + 0.5)
#define SK_HARD int(uKinds.z + 0.5)
#else
#define SK_HIDE 0
#define SK_MARK 0
#define SK_HARD 0
#endif
#ifdef SK_SOFT
// The soft finish has no thumb marks.
#define SK_CLAY 0.0
#else
#define SK_CLAY skFbm(q * 14.0) * 0.0015
#endif
uniform float uShine;
uniform float uLength;
uniform float uAlong;
uniform vec3 uLightView;

uniform vec3 uGlow;
uniform float uSelect;
uniform float uDebug;
uniform float uSeeThrough;
// The grain found at a point (skin-textures.js), declared here for parts drawn by code to read too.
float skH = 0.0, skTone = 1.0, skRough = 0.0, skGloss = 0.0, skFuzz = 0.0;
varying vec4 vRegion;
varying vec3 vRest, vRestN, vFlow;
// What a part drawn by code changes: how much of a point is skin, and whether it takes any texture at all.
float skOnSkin = 1.0, skBumpScale = 1.0;
${NOISE}
${NOISE_3D}
${HIDE_GLSL}
${MARKING_GLSL}
${HARD_GLSL}
#ifdef SK_SOFT
uniform vec3 uBounce, uRim;
uniform float uGround;
#ifndef SK_PART
varying vec3 vSoft;
#endif
// The coat of the soft finish, laid in the rest body's own space: a spot is a ball that the skin cuts, so it is round
// wherever it falls and runs on from trunk to leg to foot. Stripes go along the body and down its limbs (\`q\`).
float skRim = 0.0;
// How far inside the nearest spot's edge a point is (x), and how soft that edge should be drawn (y). Every spot in reach is
// looked at, not only the nearest middle: a large one beside a small one was cut off in a straight line. No spot reaches past
// these eight cells: \`size\` is at most a half.
vec2 skSpots(vec3 p, vec2 size, float salt) {
  vec3 i = floor(p - 0.5);
  float within = -1.0;
  for (int k = 0; k < 8; k++) {
    vec3 g = i + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 h = skHash3(g + salt * 57.0);
    float r = mix(size.x, size.y, fract(h.x * 7.31 + h.y));
    if (r > 0.04) within = max(within, r - length(g + 0.5 + (h - 0.5) * 0.7 - p));
  }
  return vec2(within, max(0.012, fwidth(within)));
}
float skSoftLayer(vec4 p, vec3 at, vec2 q, float seed) {
  float kind = floor(p.x + 0.5);
  vec3 w = at + p.w * 0.12 * (vec3(skNoise3(at * 5.0 + seed), skNoise3(at * 5.0 + 17.0 + seed), skNoise3(at * 5.0 + 31.0 + seed)) - 0.5);
  if (kind < 0.5) return smoothstep(0.5, 0.64, 0.65 * skNoise3(w * p.y * 0.6 + seed) + 0.35 * skNoise3(w * p.y * 1.3 + seed));
  if (kind < 1.5) {
    float s = sin(6.2832 * (q.x * p.y * 0.5 + 0.5 * skNoise3(at * 3.0 + seed)));
    float soft = max(0.12, fwidth(s));
    return 1.0 - smoothstep(-soft, soft, s);
  }
  if (kind < 2.5) {
    // A few large, more small, and little ones between; a darker rim round each (\`skRim\`).
    vec2 big = skSpots(w * p.y * 0.72 + seed, vec2(0.12, 0.47), 0.0);
    vec2 small = skSpots(w * p.y * 1.7 + seed + 9.0, vec2(-0.16, 0.3), 1.0);
    float whole = smoothstep(-big.y, big.y, big.x);
    float dot = smoothstep(-small.y, small.y, small.x);
    skRim = max(whole * (1.0 - smoothstep(0.07 - big.y, 0.09 + big.y, big.x)), 0.45 * dot * (1.0 - whole));
    return max(whole, dot);
  }
  SkCell c = skCells(w * p.y * 0.72 + seed);
  return 1.0 - smoothstep(0.05, 0.12, c.f2 - c.f1);
}
#endif
// The pattern coordinates in units of the body's scale: along the body (u times the trunk's length over the scale,
// so a longer trunk carries more pattern, not a stretched one), and round it as arc length.
// Mix colours as paint mixes, not as light does (in a roughly perceptual space).
vec3 skMix(vec3 a, vec3 b, float t) { return pow(mix(sqrt(a), sqrt(b), clamp(t, 0.0, 1.0)), vec3(2.0)); }
vec2 skCoord() { return vec2(vRegion.x * uAlong, vRegion.y * 3.14159 * vRegion.w / max(uLength, 1e-4)); }
float skLayer(vec4 p, vec2 q, float seed) {
  float kind = floor(p.x + 0.5);
  vec2 w = q + p.w * 0.25 * vec2(skFbm(q * 3.0 + seed), skFbm(q * 3.0 + 7.0 + seed)) ;
  if (kind < 0.5) return smoothstep(0.52, 0.62, skFbm(w * p.y * 0.6 + seed));
  if (kind < 1.5) return 1.0 - smoothstep(-0.15, 0.15, sin(6.2832 * (w.x * p.y * 0.5 + 0.35 * skFbm(w * 2.0 + seed))));
  vec3 v = skVoronoi(w * p.y + seed);
  if (kind < 2.5) return (1.0 - smoothstep(0.3, 0.42, v.x)) * step(0.25, v.z);
  return 1.0 - smoothstep(0.03, 0.1, v.y - v.x);
}
// Heights and positions in the same units (metres), so a bump is as steep seen from near or far.
vec3 skinBump(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDirection) {
  vec3 sx = dFdx(surfPos), sy = dFdy(surfPos);
  // No steeper than a little under 45 degrees: where one scale's height breaks off into the next's, it would sparkle.
  dHdxy = clamp(dHdxy, vec2(-0.9 * length(sx), -0.9 * length(sy)), vec2(0.9 * length(sx), 0.9 * length(sy)));
  vec3 r1 = cross(sy, surfNorm), r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDirection;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;

/** How each chosen finish takes the light. @type {Readonly<Record<string, { roughness: number, clearcoat: number, clearcoatRoughness: number, sheen: number }>>} */
const FINISH_LIGHT = Object.freeze({
  matte: { roughness: 1, clearcoat: 0.02, clearcoatRoughness: 1, sheen: 0 },
  satin: { roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4, sheen: 0.9 },
  gloss: { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0 },
  pearly: { roughness: 0.36, clearcoat: 0.8, clearcoatRoughness: 0.14, sheen: 0.5 },
});
/** How much each finish mirrors the sky round its edges and along its tops, which the two lamps alone cannot show. */
const FINISH_SHINE = Object.freeze(/** @type {Record<string, number>} */ ({ satin: 0.3, gloss: 1, pearly: 0.7 }));

/**
 * Uniforms and material parameters from paint genes.
 * @param {Readonly<Record<string, number>>} paint
 * @param {number} length the trunk's length, metres (`Anatomy.length`, what the pattern's `u` spans)
 * @param {number} [scale] the body's scale, metres (`Anatomy.scale`): the pattern's unit; the trunk's length if omitted
 */
export function skinParams(paint, length, scale = length) {
  const pal = anatomyPalette(paint);
  const finish = FINISHES[lookIndex(paint.finish, FINISHES)];
  const kind = (/** @type {number} */ g) => Math.min(3, Math.floor(g * 4));
  const scaled = paint.scaleSize < 0.04 ? 0 : lerp(60, 14, paint.scaleSize);
  const hide = lookIndex(paint.hide, HIDES);
  const marking = lookIndex(paint.marking, MARKINGS);
  const hard = lookIndex(paint.hard, HARDS);
  // Scales the body evolved: all of them on a plain hide, only thick ones under a chosen one.
  const armour = scaled > 0.5 && hide !== 3 && (hide === 0 ? paint.scaleRelief > 0.05 : paint.scaleRelief > 0.47);
  return {
    pal,
    // There are two shaders: a plain one, and one with every hide, pattern, horn and plate, which costs the GPU more even
    // where it draws none of them. Only two, so no new look stalls the game while a shader compiles for it.
    defines: /** @type {Record<string, number>} */ ({ SK_FULL: hide || marking || hard || armour || paint.plating > 0.08 ? 1 : 0, ...(paint.soft > 0.5 ? { SK_SOFT: 1 } : {}) }),
    uniforms: {
      uBase: colourOf(pal.base),
      uCoat: colourOf(pal.coat),
      uDetail: colourOf(pal.detail),
      uBelly: colourOf(pal.belly),
      uKeratin: colourOf(pal.keratin),
      uPlate: colourOf(pal.plate),
      uMouth: colourOf(pal.mouth),
      uCoatP: new THREE.Vector4(kind(paint.coatPattern), lerp(4, 22, 1 - paint.coatScale), paint.coatAmount, paint.coatWarp),
      uDetailP: new THREE.Vector4(kind(paint.detailPattern), lerp(10, 45, 1 - paint.detailScale), paint.detailAmount, 0.3),
      uSkin: new THREE.Vector4(paint.countershade, scaled, paint.scaleRelief, paint.wetness),
      uLook: new THREE.Vector2(paint.hideSize ?? 0.5, 0.12 + 1.5 * (paint.hideDepth ?? 0.5) ** 2),
      uArmour: new THREE.Vector2(paint.plating, finish === "pearly" ? 1 : 0),
      uKinds: new THREE.Vector4(hide, marking, hard, armour ? 1 : 0),
      uShine: FINISH_SHINE[finish] ?? 0,
      uLength: scale,
      uAlong: length / scale,
    },
    // The finish is how the skin takes the light; left natural, the body's wetness and sheen say.
    ...(FINISH_LIGHT[finish] ?? {
      roughness: lerp(0.74, 0.52, paint.wetness),
      clearcoat: Math.max(0.02, 0.3 * paint.wetness),
      clearcoatRoughness: 0.35,
      // A sheen lays grey over a deep colour: the soft finish has hardly any.
      sheen: paint.soft > 0.5 ? 0.12 * paint.sheen : 0.3 + 0.35 * paint.sheen,
    }),
  };
}

/**
 * The skin material. `setPaint` re-colours it in place; `setLight` aims the back light.
 * @param {Readonly<Record<string, number>>} paint
 * @param {number} length the trunk's length, metres
 * @param {number} [scale] the body's scale, metres
 */
export function makeSkinMaterial(paint, length, scale = length) {
  const p = skinParams(paint, length, scale);
  const material = new THREE.MeshPhysicalMaterial({
    roughness: p.roughness,
    clearcoat: p.clearcoat,
    clearcoatRoughness: p.clearcoatRoughness,
    sheen: p.sheen,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xfff0e0),
  });
  material.defines = { ...material.defines, ...p.defines };
  const uniforms = {
    ...Object.fromEntries(Object.entries(p.uniforms).map(([k, v]) => [k, { value: v }])),
    uLightView: { value: new THREE.Vector3(0, 1, 0) },
    uGlow: { value: new THREE.Color(1.0, 0.45, 0.3) },
    uSelect: { value: 0 },
    uDebug: { value: 0 },
    // How opaque the trunk and head are (1 solid): the editor fades them so the spine inside shows, limbs staying solid.
    uSeeThrough: { value: 1 },
    // The soft finish: the light the ground throws back, the sky's along the edges, and the height of the soles.
    uBounce: { value: new THREE.Color(0x9a9a4a) },
    uRim: { value: new THREE.Color(0xcfe2ff) },
    uGround: { value: paint.ground ?? -10 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      // The hide's texture is laid in the rest pose's own space, so it keeps to the skin as the body moves. Parts drawn by
      // code say where that is for them in place of these lines (clay-material.js).
      .replace("#include <common>", "#include <common>\nattribute vec4 aRegion;\nvarying vec4 vRegion;\nattribute vec3 aFlow;\nuniform float uLength;\nvarying vec3 vRest, vRestN, vFlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRegion = aRegion;\nvRest = position / uLength;\nvRestN = normal;\nvFlow = aFlow;")
      .replace("void main() {", "#if defined(SK_SOFT) && !defined(SK_PART)\nattribute vec3 aSoft;\nvarying vec3 vSoft;\n#endif\nvoid main() {\n#if defined(SK_SOFT) && !defined(SK_PART)\nvSoft = aSoft;\n#endif");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + SKIN_PARS)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        vec2 q = skCoord();
        float region = floor(vRegion.z + 0.5);
        vec3 col = uBase;
        // Back darker, belly lighter: countershading by how far round the body.
        // Limbs wear the body's colour, a shade darker, not its belly; the region eases from trunk (0)
        // to limb (2) over a limb's root, so this blends in without a seam.
        float limb = vRegion.z < 2.5 ? clamp(vRegion.z * 0.5, 0.0, 1.0) * step(region, 2.5) : 0.0;
        #ifdef SK_SOFT
        #ifdef SK_PART
        vec3 soft = vec3(0.0, smoothstep(0.47, 0.62, vRegion.y) * (1.0 - limb), limb);
        #else
        vec3 soft = vSoft;
        #endif
        // Deeper along the back, paler under, and the legs fading towards the feet; the edge of the belly wanders a little.
        float under = smoothstep(0.15, 0.85, soft.y + 0.35 * (skNoise3(vRest * 7.0) - 0.5) * step(0.02, soft.y)) * uSkin.x;
        col *= mix(1.0, 0.8, uSkin.x * (1.0 - soft.z) * smoothstep(0.2, 0.95, vRestN.z));
        col = skMix(col, uBelly, under);
        float sole = soft.z * (1.0 - smoothstep(0.0, 0.42, vRest.z - uGround));
        col = skMix(col, uBelly, 0.6 * sole * uSkin.x);
        float coat = (SK_MARK == 0 ? skSoftLayer(uCoatP, vRest, q, 3.0) : skMarking(SK_MARK, uCoatP.y, q, vRegion.x, vRegion.y, limb, vRest)) * uCoatP.z;
        coat *= (1.0 - 0.9 * under) * (1.0 - 0.8 * sole);
        // A marking is not one flat colour: a little of the coat shows through its middle.
        col = skMix(col, skMix(uCoat, uCoat * vec3(0.55, 0.44, 0.36), 0.62 * skRim), coat * (0.9 + 0.1 * skNoise3(vRest * 16.0)));
        skRim = 0.0;
        // Fine pores and freckles, gone before they are finer than the pixels.
        float near = skSharp(vRest, 110.0);
        if (near > 0.0) {
          float pore = skNoise3(vRest * 110.0);
          col *= 1.0 + near * 0.1 * (pore - 0.5);
          skH += near * 0.0004 * pore;
        }
        col = skMix(col, uDetail, skSoftLayer(uDetailP, vRest, q, 13.0) * uDetailP.z * (1.0 - coat) * (1.0 - under));
        #else
        float shade = uSkin.x * (1.0 - limb);
        col *= mix(1.0, 0.85, shade * (1.0 - smoothstep(0.0, 0.45, vRegion.y)));
        col = skMix(col, uBelly, shade * smoothstep(0.45, 0.75, vRegion.y));
        col *= 1.0 - 0.12 * limb;
        float coat = (SK_MARK == 0 ? skLayer(uCoatP, q, 0.0) : skMarking(SK_MARK, uCoatP.y, q, vRegion.x, vRegion.y, limb, vRest)) * uCoatP.z;
        col = skMix(col, uCoat, coat * mix(1.0, 0.4, smoothstep(0.55, 0.9, vRegion.y)));
        float det = skLayer(uDetailP, q, 13.0) * uDetailP.z;
        col = skMix(col, uDetail, det);
        #endif
        // Clay smudges: broad and soft, so no skin is flat.
        #ifdef SK_SOFT
        col *= 0.97 + 0.06 * skNoise3(vRest * 9.0 + 3.0);
        #else
        col *= 0.94 + 0.12 * skFbm(q * 9.0 + 3.0);
        #endif
        vec3 flow = dot(vFlow, vFlow) > 0.01 ? normalize(vFlow) : vec3(-1.0, 0.0, 0.0);
        vec3 restN = normalize(vRestN);
        bool fleshy = region < 3.5 || region > 7.5;
        float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        if (fleshy) {
          #if SK_FULL == 1
          // Bony plates over the back, as thick and as far down the flanks as the body's plating.
          float armoured = smoothstep(0.08, 0.3, uArmour.x) * (1.0 - limb);
          if (armoured > 0.0) {
            float sharp = skSharp(vRest, 8.0);
            vec3 axis = skAxis(flow, vRest);
            SkCell c = skCells(vRest * 8.0 - axis * dot(vRest, axis) * 2.6);
            float cover = 1.0 - smoothstep(0.16 + 0.55 * uArmour.x, 0.26 + 0.55 * uArmour.x, vRegion.y + 0.12 * (c.id - 0.5));
            float plate = smoothstep(0.02, 0.16, c.f2 - c.f1) * armoured * cover * sharp;
            float dome = max(0.0, 1.0 - c.f1 * c.f1 * 1.6);
            vec3 keel = c.r - axis * dot(c.r, axis);
            float ridge = 1.0 - smoothstep(0.04, 0.2, length(keel - restN * dot(keel, restN)));
            col = skMix(col, uPlate * (0.85 + 0.3 * c.id + 0.25 * ridge), 0.8 * plate);
            col *= 1.0 - 0.4 * armoured * cover * sharp * (1.0 - smoothstep(0.02, 0.16, c.f2 - c.f1));
            skH += plate * (0.16 + 0.2 * dome + 0.1 * ridge) / 8.0;
            skRough -= 0.14 * plate;
            skGloss = max(skGloss, 0.3 * plate);
          }
          #endif
          // The scales the body evolved show as they are on a plain hide, and lie under a chosen one once they are thick.
          #if SK_FULL == 1
          if (uKinds.w > 0.5) skScales(vRest, flow, uSkin.y * 0.5, SK_HIDE == 0 ? uSkin.z * 1.25 : max(0.0, uSkin.z - 0.45));
          if (SK_HIDE > 0) skHide(SK_HIDE, uLook.x, uLook.y, vRest, flow, restN);
          #endif
          col *= skTone;
          // Shine along the grain's crests, and the soft pale rim of fur.
          col += vec3(0.22) * skFuzz * pow(1.0 - facing, 2.5);
        }
        if (region > 3.5 && region < 5.5) {
          col = skHard(SK_HARD, region < 4.5 ? uKeratin : uPlate, vRest, fract(vRegion.x * 3.0), facing);
          skH = skHardH;
          skRough = skHardRough;
          skGloss = skHardGloss;
        }
        if (uArmour.y > 0.5 && region < 3.5) {
          vec3 nacre = 0.5 + 0.5 * cos(6.2832 * ((1.0 - facing) * 1.5 + skNoise3(vRest * 5.0) * 1.4 + vec3(0.0, 0.33, 0.67)));
          col = mix(col, col * (0.45 + 1.1 * nacre) + 0.06 * nacre, 0.65);
        }
        if (region > 5.5 && region < 6.5) col = uMouth;
        if (region > 7.5) col = uBase * 0.32;
        // Debug views: 1 u (bands every tenth of the body), 2 v round the body, 3 region, 4 thickness, 5 a checker.
        if (uDebug > 0.5) {
          if (uDebug < 1.5) col = vec3(fract(vRegion.x * 10.0), 0.2, 0.2);
          else if (uDebug < 2.5) col = vec3(0.2, vRegion.y, 1.0 - vRegion.y);
          else if (uDebug < 3.5) col = 0.5 + 0.5 * cos(6.2832 * (region / 8.0 + vec3(0.0, 0.33, 0.67)));
          else if (uDebug < 4.5) col = vec3(vRegion.w / (uLength * 0.1));
          else col = vec3(0.25 + 0.6 * mod(floor(q.x * 20.0) + floor(q.y * 20.0), 2.0));
        }
        diffuseColor.rgb = col;
        // The trunk and head (regions 0 and 1) fade when the spine is shown; limbs and the rest stay solid.
        diffuseColor.a *= mix(1.0, uSeeThrough, 1.0 - smoothstep(1.2, 1.9, vRegion.z));`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          // The hide's or the horn's relief, and the faint unevenness of hand-shaped clay.
          float sh = mix(skHardH, skH + SK_CLAY, skOnSkin) * skBumpScale * uLength;
          normal = skinBump(-vViewPosition, normal, vec2(dFdx(sh), dFdy(sh)), faceDirection);
        }`,
      )
      // Grain changes how rough and how glossy each point is, and the clearcoat follows the grain's relief.
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + mix(skHardRough, skRough, skOnSkin) * skBumpScale, 0.08, 1.0);")
      .replace("#include <clearcoat_normal_fragment_maps>", "#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.75));\n#endif")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = max(material.clearcoat, mix(skHardGloss, skGloss, skOnSkin) * skBumpScale * 0.8);\n// Fur does not shine, however wet the skin under it.\nmaterial.clearcoat *= 1.0 - 0.9 * skFuzz * skOnSkin;\n#endif")
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `{
          // Thin flesh glows where light comes through from behind: a cheap subsurface term.
          float thin = 1.0 - smoothstep(0.0, uLength * 0.08, vRegion.w);
          vec3 v = normalize(vViewPosition);
          float back = pow(clamp(dot(v, normalize(uLightView)) * 0.5 + 0.5, 0.0, 1.0), 2.0);
          // Clay scatters light a little everywhere: a warm fill on the shadowed side, more through thin parts.
          float wrap = clamp(1.0 - dot(normal, normalize(-uLightView)), 0.0, 1.0);
          outgoingLight += uGlow * diffuseColor.rgb * (0.5 * thin * back + 0.08 * wrap);
          // A polished hide picks up the sky: a pale edge all round, and a soft band along whatever faces up.
          float edge = pow(1.0 - clamp(dot(normal, v), 0.0, 1.0), 3.0);
          float above = smoothstep(0.55, 0.8, normal.y) * (1.0 - smoothstep(0.86, 0.98, normal.y));
          outgoingLight += vec3(0.75, 0.85, 1.0) * uShine * (0.4 * edge + 0.22 * above) * step(region, 3.5);
          #ifdef SK_SOFT
          {
            vec3 nw = inverseTransformDirection(normal, viewMatrix);
            #ifndef SK_PART
            // Folds go deeper in the skin's own colour, not to grey: light that comes out of one has met the skin twice.
            float open = 1.0 - vSoft.x;
            vec3 al = diffuseColor.rgb;
            outgoingLight *= max(vec3(open), ((open * (2.0404 * al - 0.3324) + (0.6417 - 4.7951 * al)) * open + (2.7552 * al + 0.6903)) * open);
            #else
            // A part is about as shut in as the skin it leaves.
            float open = 0.86;
            outgoingLight *= open;
            #endif
            outgoingLight += diffuseColor.rgb * uBounce * (0.55 * open * smoothstep(0.1, -0.9, nw.y));
            // Where light turns to shade the skin warms, as flesh does.
            float nl = dot(normal, -normalize(uLightView));
            outgoingLight += diffuseColor.rgb * diffuseColor.rgb * (0.45 * open * smoothstep(-0.45, 0.0, nl) * smoothstep(0.45, 0.0, nl));
            outgoingLight += uRim * (0.13 * open * pow(1.0 - clamp(dot(normal, v), 0.0, 1.0), 3.0) * smoothstep(-0.2, 0.7, nw.y));
          }
          #endif
          outgoingLight += vec3(0.25, 0.55, 0.45) * uSelect;
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "evolve-skin";
  return Object.assign(material, {
    skinUniforms: uniforms,
    /** @param {Readonly<Record<string, number>>} next @param {number} len */
    setPaint(next, len, scale = len) {
      const q = skinParams(next, len, scale);
      for (const [k, v] of Object.entries(q.uniforms)) /** @type {any} */ (uniforms)[k].value = v;
      const defines = /** @type {Record<string, number | string>} */ (material.defines);
      for (const [k, v] of Object.entries(q.defines)) {
        if (defines[k] === v) continue;
        defines[k] = v;
        material.needsUpdate = true;
      }
      material.roughness = q.roughness;
      material.clearcoat = q.clearcoat;
      material.clearcoatRoughness = q.clearcoatRoughness;
      material.sheen = q.sheen;
    },
    /** @param {THREE.Vector3} worldDir direction the light travels from, in world space @param {THREE.Camera} camera */
    setLight(worldDir, camera) {
      uniforms.uLightView.value.copy(worldDir).transformDirection(camera.matrixWorldInverse);
    },
  });
}

/**
 * Fin membranes: translucent, rayed, paler and clearer towards the edge.
 * @param {Readonly<Record<string, number>>} paint
 */
export function makeFinMaterial(paint) {
  const pal = anatomyPalette(paint);
  const material = new THREE.MeshPhysicalMaterial({
    color: colourOf(pal.fin),
    roughness: 0.6,
    clearcoat: paint.wetness * 0.2,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    sheen: 0.3,
  });
  const uniforms = { uRay: { value: colourOf([pal.fin[0], pal.fin[1] * 0.9, pal.fin[2] * 0.62]) }, uCoat: { value: colourOf(pal.coat) }, uCoatAmount: { value: paint.coatAmount * 0.6 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aFin;\nvarying vec4 vFin;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFin = aFin;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRay; uniform vec3 uCoat; uniform float uCoatAmount;\nvarying vec4 vFin;\n" + NOISE)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        // vFin: along the ray (0 root .. 1 tip), across the rays (in rays), the membrane's reach, rays.
        float across = vFin.y;
        // Thin rays, fading towards the tip; few rays (a fin fold) barely show.
        float ray = (1.0 - smoothstep(0.0, 0.06 + 0.05 * vFin.x, abs(fract(across + 0.5) - 0.5))) * smoothstep(2.5, 6.0, vFin.w) * (1.0 - 0.6 * vFin.x);
        float band = smoothstep(0.55, 0.62, skFbm(vec2(vFin.x * 6.0, across * 0.7))) * uCoatAmount;
        vec3 col = mix(diffuseColor.rgb, uCoat, band);
        col = mix(col, uRay, ray * 0.45);
        float edge = smoothstep(0.55, 1.0, vFin.x);
        // A paler rim, like a thinned clay edge.
        col = mix(col, col * 1.25 + 0.04, edge * 0.6);
        diffuseColor.rgb = col;
        diffuseColor.a = mix(0.96, 0.72, edge);`,
      );
  };
  material.customProgramCacheKey = () => "evolve-fin";
  return Object.assign(material, {
    /** @param {Readonly<Record<string, number>>} next */
    setPaint(next) {
      const q = anatomyPalette(next);
      material.color.copy(colourOf(q.fin));
      uniforms.uRay.value = colourOf([q.fin[0], q.fin[1] * 0.9, q.fin[2] * 0.62]);
      uniforms.uCoat.value = colourOf(q.coat);
      uniforms.uCoatAmount.value = next.coatAmount * 0.6;
    },
  });
}

/**
 * An eye: the mesh's +z is where it looks. Grade 0 is a pigment spot, 1 a dark cup, 2 a pinhole, 3 a lens
 * eye with an iris and a glossy cornea.
 * @param {Readonly<Record<string, number>>} paint
 * @param {number} grade
 */
export function makeEyeMaterial(paint, grade) {
  const pal = anatomyPalette(paint);
  // Big, glossy, readable eyes, as in Spore; a dimmer grade is a darker, simpler bead.
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  const uniforms = {
    uSclera: { value: colourOf(grade >= 2 ? pal.sclera : grade === 1 ? [pal.iris[0], 0.35, 0.3] : [350, 0.55, 0.32]) },
    uIris: { value: colourOf(grade >= 2 ? pal.iris : [pal.iris[0], 0.3, 0.18]) },
    uPupilCos: { value: Math.cos(grade >= 3 ? 0.4 : grade === 2 ? 0.28 : 0.6) },
    uIrisCos: { value: Math.cos(grade >= 3 ? 0.78 : grade === 2 ? 0.6 : 1.3) },
    // The lids: painted over the ball in the skin's colour, sweeping down (the upper) and up (the lower) as it blinks.
    // `uLidUp` is the head's up in the ball's own frame, so the lids stay with the head while the ball turns.
    uLid: { value: 0 },
    uLidUp: { value: new THREE.Vector3(0, 1, 0) },
    uLidColour: { value: colourOf([pal.base[0], pal.base[1], pal.base[2] * 0.85]) },
  };
  material.userData.lid = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vEye;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvEye = normalize(position);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uSclera, uIris, uLidUp, uLidColour; uniform float uPupilCos, uIrisCos, uLid;\nvarying vec3 vEye;\n" + NOISE)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        float t = vEye.z;
        float ang = atan(vEye.y, vEye.x);
        float fibres = 0.75 + 0.25 * skNoise(vec2(ang * 9.0, t * 30.0));
        vec3 col = uSclera;
        col = mix(col, uIris * fibres, smoothstep(uIrisCos - 0.03, uIrisCos + 0.03, t));
        col *= mix(1.0, 0.55, (1.0 - smoothstep(uIrisCos, uIrisCos + 0.12, t)) * step(uIrisCos, t));
        col = mix(col, vec3(0.012), smoothstep(uPupilCos - 0.015, uPupilCos + 0.015, t));
        // Lids: open, a sliver at the top and bottom of the ball; shut, they meet a little below its middle.
        float lidY = dot(vEye, uLidUp);
        float upperEdge = mix(0.93, -0.12, uLid);
        float lowerEdge = mix(-0.96, -0.12, uLid);
        float upper = smoothstep(upperEdge - 0.025, upperEdge + 0.025, lidY);
        float lower = 1.0 - smoothstep(lowerEdge - 0.025, lowerEdge + 0.025, lidY);
        float lidCover = max(upper, lower);
        // A darker rim along each lid's edge, as a lid's lashes and crease read from afar.
        float rim = max(1.0 - smoothstep(0.0, 0.07, abs(lidY - upperEdge)), 1.0 - smoothstep(0.0, 0.07, abs(lidY - lowerEdge))) * step(0.02, uLid);
        col = mix(col, uLidColour * (1.0 - 0.35 * rim), lidCover);
        diffuseColor.rgb = col;`,
      );
  };
  material.customProgramCacheKey = () => `evolve-eye-${grade}`;
  return material;
}

/**
 * Keratin pieces: teeth, claws and spikes.
 * @param {Readonly<Record<string, number>>} paint
 */
export function makeKeratinMaterial(paint) {
  const pal = anatomyPalette(paint);
  return new THREE.MeshPhysicalMaterial({ color: colourOf(pal.keratin), roughness: 0.5, sheen: 0.4, sheenColor: new THREE.Color(0xffffff) });
}

/**
 * Pressed lines in the skin (gill slits): a darker shade of the ground colour.
 * @param {Readonly<Record<string, number>>} paint
 */
export function makeSlitMaterial(paint) {
  const pal = anatomyPalette(paint);
  return new THREE.MeshStandardMaterial({ color: colourOf([pal.base[0], pal.base[1], pal.base[2] * 0.45]), roughness: 0.8 });
}

/**
 * A tongue: a warm pink, lighter and livelier than the mouth's dark vault.
 * @param {Readonly<Record<string, number>>} paint
 */
export function makeTongueMaterial(paint) {
  const pal = anatomyPalette(paint);
  return new THREE.MeshPhysicalMaterial({ color: colourOf([pal.mouth[0], Math.min(0.75, pal.mouth[1] + 0.3), Math.min(0.62, pal.mouth[2] + 0.28)]), roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 });
}

/**
 * Suckers on a tentacle: a pale, glossy pink, seen from both sides (the cup's inside faces away from its rim).
 * @param {Readonly<Record<string, number>>} paint
 */
export function makeSuckerMaterial(paint) {
  const pal = anatomyPalette(paint);
  return new THREE.MeshPhysicalMaterial({
    color: colourOf([pal.base[0], Math.min(0.7, pal.base[1] * 0.75 + 0.05), Math.min(0.88, pal.base[2] + 0.2)]),
    roughness: 0.35,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
    side: THREE.DoubleSide,
  });
}

/**
 * The wall of the mouth's cavity (the roof and floor of the muzzle): the dark lining colour, a little wet,
 * shaded by the vertex greys from a pale front to a dark back. Seen from both sides.
 * @param {Readonly<Record<string, number>>} paint
 */
export function makeLiningMaterial(paint) {
  const pal = anatomyPalette(paint);
  return new THREE.MeshStandardMaterial({
    color: colourOf([pal.mouth[0], Math.min(0.7, pal.mouth[1] + 0.3), Math.min(0.5, pal.mouth[2] + 0.2)]),
    roughness: 0.45,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
}
