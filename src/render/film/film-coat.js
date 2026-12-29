// @ts-check
// How the introduction's own creatures, houses and craft are painted: the game's playful look (plump forms, clear
// colours, bold patterns, pale bellies, tiles and plates) in the film's one light. A pattern is worked out from where a
// point is along and round the tube it lies on, so nothing here is an image.

import * as THREE from "three";
import { LIGHT, WHOLE } from "./film-light.js";

/** What a surface is. @typedef {keyof typeof COATS} CoatName */
export const COATS = Object.freeze({
  plain: 0, spots: 1, stripes: 2, saddle: 3, tiles: 4, bricks: 5, plates: 6, thatch: 7, planks: 8, eye: 9, bands: 10,
});

const VERTEX = /* glsl */ `
  attribute vec3 color;
  attribute vec3 mark;
  attribute vec3 belly;
  attribute vec4 coat;
  uniform float uSway;
  uniform float uRise;
  uniform float uTime;
  varying vec3 vAt;
  varying vec3 vN;
  varying vec3 vC;
  varying vec3 vMark;
  varying vec3 vBelly;
  varying vec4 vCoat;
  void main() {
    vec4 at = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      at.xyz *= uRise;
      at = instanceMatrix * at;
      n = mat3(instanceMatrix) * n;
      vec3 foot = instanceMatrix[3].xyz;
      float tall = max(0.0, at.y - foot.y);
      at.x += uSway * tall * (0.045 * sin(uTime * 0.9 + foot.x * 0.3 + foot.z * 0.2 + tall * 0.35) + 0.02 * sin(uTime * 2.1 + foot.x));
    #endif
    at = modelMatrix * at;
    vAt = at.xyz;
    vN = mat3(modelMatrix) * n;
    vN = dot(vN, vN) > 1e-12 ? normalize(vN) : vec3(0.0, 1.0, 0.0);
    vC = color;
    vMark = mark;
    vBelly = belly;
    vCoat = coat;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

const FRAGMENT = /* glsl */ `
  ${LIGHT}
  uniform vec3 uTint;
  uniform float uShown;
  uniform float uShine;
  uniform float uFill;
  uniform float uGrain;
  varying vec3 vAt;
  varying vec3 vN;
  varying vec3 vC;
  varying vec3 vMark;
  varying vec3 vBelly;
  varying vec4 vCoat;
  vec3 ink(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
  void main() {
    vec3 at = upright(vAt);
    if (uMirror > 0.5 && at.y < -0.05) discard;
    if (gone(at, uShown)) discard;
    vec3 way = normalize(at - uEye);
    vec3 n = normalize(upright(vN) + vec3(0.0, 1e-4, 0.0));
    if (dot(n, way) > 0.0) n = -n;
    vec3 own = ink(vC);
    float lamp = step(1.001, vC.r);
    int kind = int(vCoat.z + 0.5);
    float turn = vCoat.y * 6.2831853;
    float satin = 0.09;
    if (lamp < 0.5) {
      if (kind <= 3 || kind == 10) {
        // Skin: a pattern that runs on round the body, a pale belly, and a fine mottle.
        vec3 q = vec3(cos(turn) * vCoat.w, sin(turn) * vCoat.w, vCoat.x);
        float mottle = noise(q * 5.0 + 3.0);
        float m = 0.0;
        if (kind == 1) m = smoothstep(0.50, 0.64, noise(q * 1.15 + 11.0)) + 0.5 * smoothstep(0.66, 0.74, noise(q * 3.1 + 5.0));
        if (kind == 2) m = smoothstep(0.15, 0.4, sin(vCoat.x * 3.6 + 1.6 * noise(q * 0.9)) + 0.35 * n.y);
        if (kind == 3) m = smoothstep(0.25, 0.5, n.y + 0.5 * (noise(q * 1.8) - 0.5));
        if (kind == 10) m = step(0.5, fract(vCoat.x));
        own = mix(own, ink(vMark), 0.72 * clamp(m, 0.0, 1.0));
        if (vBelly.r >= 0.0) own = mix(own, ink(vBelly), 0.75 * smoothstep(-0.05, 0.75, -n.y + 0.35 * (mottle - 0.5)));
        own *= 0.86 + 0.28 * mottle;
      } else if (kind == 9) {
        satin = 1.0;
      } else {
        // What is built: x is counted in courses, y in pieces round (their number is in the belly's place).
        float round_ = vCoat.y * vBelly.r;
        float row = floor(vCoat.x);
        if (kind == 8) { row = floor(round_); round_ = vCoat.x * 0.22 + hash(vec3(row, 3.0, 1.0)); }
        else round_ += 0.5 * mod(row, 2.0) + (kind == 6 ? hash(vec3(row, 1.0, 9.0)) : 0.0);
        vec2 f = kind == 8 ? vec2(fract(round_), fract(vCoat.y * vBelly.r)) : vec2(fract(round_), fract(vCoat.x));
        float one = hash(vec3(floor(round_), row, 7.0));
        float far = 1.0 - smoothstep(0.35, 1.1, max(fwidth(vCoat.x), fwidth(vCoat.y * vBelly.r)) * 2.0);
        vec2 e = min(f, 1.0 - f);
        if (kind == 7) {
          float straw = noise(vec3(vCoat.y * vBelly.r * 4.0, vCoat.x * 0.6, 2.0));
          own = mix(own, ink(vMark), 0.65 * smoothstep(0.35, 0.75, straw)) * (0.82 + 0.3 * smoothstep(0.0, 0.5, f.y));
        } else {
          float seam = kind == 6 ? 0.025 : kind == 4 ? 0.07 : 0.06;
          float gap = 1.0 - smoothstep(seam * 0.5, seam, min(e.x * (kind == 6 ? 1.6 : 1.0), e.y));
          own *= 1.0 + (kind == 6 ? 0.16 : 0.42) * (one - 0.5) * far;
          if (kind == 4) own *= mix(1.0, 0.72 + 0.42 * f.y, far);
          own = mix(own, ink(vMark), gap * far * (kind == 6 ? 0.75 : 0.8));
        }
        satin = kind == 6 ? 0.35 : 0.06;
      }
      // Weathered: nothing here is the colour of paint.
      own = mix(vec3(dot(own, vec3(0.2126, 0.7152, 0.0722))), own, 0.88) * vec3(0.97, 0.92, 0.88) * mix(vec3(1.0), vec3((0.62 + 0.62 * fbm(at * uGrain * 0.35)) * (0.80 + 0.40 * noise(at * uGrain * 2.3))), kind == 6 ? 0.30 : kind <= 3 ? 0.35 : 0.55);
      float bump = noise(at * uGrain * 1.6);
      vec3 e = vec3(0.35, 0.0, 0.0) / uGrain;
      n = normalize(n - (kind == 6 ? 0.05 : kind <= 3 ? 0.10 : 0.18) * (vec3(noise((at + e.xyy) * uGrain * 1.6), noise((at + e.yxy) * uGrain * 1.6), noise((at + e.yyx) * uGrain * 1.6)) - bump));
    } else own = vec3(0.02);
    own *= uTint;
    float sun = max(0.0, dot(n, uSun) * 0.7 + 0.3) * uSunUp;
    vec3 sky = skyAt(vec3(0.0, 0.5, 0.86));
    if (uSea > 0.5) {
      vec3 dim = own * (seaAt(vec3(0.0, 1.0, 0.0)) * (3.2 + 2.2 * n.y) + vec3(1.0, 0.78, 0.5) * dancing(at) * max(0.0, n.y) * 0.6 * uSunUp);
      dim += vec3(0.14, 0.22, 0.24) * pow(max(0.0, 1.0 - abs(dot(n, way))), 3.0) * max(0.0, n.y + 0.4) * 0.35 * uSunUp;
      gl_FragColor = vec4(hazed(dim, at), 1.0);
      return;
    }
    vec3 c = own * (sky * (1.7 + 1.0 * n.y) + sunHue() * sun * 0.95 * (1.0 - uAsh) + fires(at, n) * 1.6);
    // Light thrown back from the sand and the haze on to the side that is seen, so that colours are not lost against the sun.
    float faces = max(0.0, dot(n, -way));
    vec3 back = mix(vec3(0.85, 0.80, 0.78), sunHue(), 0.30) * uSunUp * (1.0 - 0.8 * uAsh) + vec3(0.030, 0.045, 0.075);
    c += own * back * uFill * (0.30 + 0.55 * faces + 0.25 * max(0.0, n.y));
    float through = pow(max(0.0, dot(way, uSun)), 4.0) * uSunUp * (1.0 - 0.8 * uAsh);
    float rim = pow(max(0.0, 1.0 - faces), 3.0);
    float lit = clamp(n.y + 2.0 * dot(n, uSun), 0.0, 1.0);
    c += sunHue() * (own * 0.9 + 0.055) * through * (0.10 + 1.6 * rim * lit);
    // A soft shine from high on the left.
    float gloss = pow(max(0.0, dot(reflect(way, n), normalize(vec3(-0.45, 0.80, 0.40)))), kind == 9 ? 90.0 : 14.0);
    c += (0.35 * back * uFill + sky) * gloss * satin * (kind == 9 ? 2.0 : 1.0);
    if (lamp > 0.5) c += ink(vC) * uShine;
    gl_FragColor = vec4(hazed(c, at), 1.0);
  }
`;

/**
 * @param {import("./film-light.js").LightUniforms} light
 * @param {{ tint?: [number, number, number], shown?: import("./film-light.js").Shown, sway?: number, rise?: { value: number }, shine?: number | { value: number }, fill?: number, rough?: number }} [o] `rough` how fine its wear is, to a metre; `fill` how much light is thrown back on the side that is seen
 */
export const coatMaterial = (light, { tint = [1, 1, 1], shown = WHOLE, sway = 0, rise = WHOLE, shine = 0, rough = 3, fill = 0.16 } = {}) => new THREE.ShaderMaterial({
  uniforms: { ...light, uTint: { value: new THREE.Vector3(...tint) }, uShown: shown, uSway: { value: sway }, uRise: rise, uShine: typeof shine === "number" ? { value: shine } : shine, uFill: { value: fill }, uGrain: { value: rough } },
  vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
});
