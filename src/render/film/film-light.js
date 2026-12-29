// @ts-check
// The one light of the introduction's scenes on a world, and the haze it is seen by: on the shore and under the sea.
// Each scene has one set of uniforms. What is painted is in `film-coat.js`.

import * as THREE from "three";
import { NOISE } from "./film-noise.js";

/** The most fires that light the ground at once. */
export const FIRES = 8;

/** Four layers of noise, not six: these surfaces fill the screen, and haze hides the finest. */
const COARSE = NOISE.replace("i < 6", "i < 4");

export const LIGHT = /* glsl */ `
  uniform vec3 uSun;
  uniform float uSunUp;
  uniform float uAsh;
  uniform float uSea;
  uniform float uSwell;
  uniform vec3 uGlow;
  uniform vec4 uFires[${FIRES}];
  uniform float uTime;
  uniform float uHaze;
  uniform float uMirror;
  uniform vec3 uEye;
  ${COARSE}
  vec3 sunHue() { return mix(vec3(1.0, 0.40, 0.11), vec3(1.0, 0.76, 0.50), smoothstep(0.05, 0.45, uSun.y)); }
  // Under the sea there is only light from above, and it goes quickly.
  vec3 seaAt(vec3 ray) {
    float s = max(dot(ray, uSun), 0.0);
    float up = ray.y * 0.5 + 0.5;
    vec3 c = mix(vec3(0.0012, 0.0055, 0.012), vec3(0.018, 0.060, 0.085), pow(up, 2.2));
    c += vec3(0.10, 0.17, 0.17) * pow(s, 3.0) * 0.55 + vec3(1.0, 0.62, 0.30) * (pow(s, 9.0) * 0.42 + pow(s, 60.0) * 0.9);
    return c * uSunUp;
  }
  // The sky without its stars or its sun's own face.
  vec3 skyAt(vec3 ray) {
    if (uSea > 0.5) return seaAt(ray);
    float h = max(ray.y, 0.0);
    float s = max(dot(ray, uSun), 0.0);
    float low01 = 1.0 - smoothstep(0.12, 0.6, uSun.y);
    vec3 high = mix(vec3(0.0022, 0.0048, 0.014), mix(vec3(0.030, 0.075, 0.16), vec3(0.012, 0.032, 0.085), low01), uSunUp);
    vec3 low = mix(vec3(0.007, 0.014, 0.036), mix(vec3(0.16, 0.19, 0.24), vec3(0.075, 0.090, 0.140), low01), uSunUp);
    vec3 c = mix(low, high, pow(clamp(h * 2.4, 0.0, 1.0), 0.55));
    c += sunHue() * uSunUp * (1.0 - 0.80 * uAsh) * (0.62 * pow(s, 5.0) * exp(-h * 5.0) + 0.50 * pow(s, 40.0) + 0.6 * pow(s, 260.0));
    // Ash takes the blue and most of the light, and what burns shows on its underside.
    c = mix(c, vec3(0.012, 0.007, 0.007) + dot(c, vec3(0.25)) * vec3(0.50, 0.26, 0.18), uAsh);
    c += uGlow * exp(-h * 6.0) * exp(-abs(ray.x + 0.16) * 2.4);
    return c;
  }
  // Where a point really is: the sea's picture is made with the world the other way up.
  vec3 upright(vec3 at) { return uMirror > 0.5 ? vec3(at.x, -at.y, at.z) : at; }
  // Haze lies low and is lit from behind. (at as it really is)
  vec3 hazed(vec3 colour, vec3 at) {
    vec3 way = at - uEye;
    float d = length(way);
    vec3 ray = way / d;
    if (uSea > 0.5) return mix(colour * exp(-d * uHaze * vec3(1.3, 0.35, 0.2)), seaAt(ray), 1.0 - exp(-d * uHaze));
    float low = exp(-max(at.y, 0.0) / 95.0);
    float f = 1.0 - exp(-d * uHaze * (0.35 + 0.65 * low));
    vec3 flatRay = normalize(vec3(ray.x, max(ray.y, 0.0) * 0.5 + 0.012, ray.z));
    return mix(colour, skyAt(flatRay), f);
  }
  vec3 fires(vec3 at, vec3 n) {
    vec3 c = vec3(0.0);
    for (int i = 0; i < ${FIRES}; i++) {
      if (uFires[i].w <= 0.0) continue;
      vec3 way = uFires[i].xyz - at;
      float d2 = dot(way, way);
      c += vec3(1.0, 0.40, 0.10) * uFires[i].w * (0.25 + 0.75 * max(0.0, dot(n, way / sqrt(d2)))) / (1.0 + d2);
    }
    return c;
  }
  // Light that dances on the floor of a sea.
  float dancing(vec3 at) {
    vec2 p = at.xz * 0.55 + at.y * 0.25;
    float a = noise(vec3(p, uTime * 0.35));
    float b = noise(vec3(p * 1.7 + 7.0, uTime * 0.5 + 4.0));
    return pow(1.0 - abs(a + b - 1.0), 9.0);
  }
  // What is not there yet, or going, is let through in crumbs.
  bool gone(vec3 at, float shown) { return shown < 0.999 && hash(floor(at * 18.0) + 0.5) >= shown; }
`;

export const lightUniforms = () => ({
  uSun: { value: new THREE.Vector3(0, 0.1, -1) }, uSunUp: { value: 1 }, uAsh: { value: 0 }, uSea: { value: 0 }, uSwell: { value: 0 }, uGlow: { value: new THREE.Vector3() },
  uFires: { value: Array.from({ length: FIRES }, () => new THREE.Vector4()) }, uTime: { value: 0 }, uHaze: { value: 0.00085 }, uMirror: { value: 0 }, uEye: { value: new THREE.Vector3() }, uPixel: { value: 1000 },
});
/** @typedef {ReturnType<typeof lightUniforms>} LightUniforms */
/** How much of a thing there is, 0..1. @typedef {{ value: number }} Shown */
export const WHOLE = Object.freeze({ value: 1 });

const SOLID_VERTEX = /* glsl */ `
  attribute vec3 color;
  uniform float uSwell;
  uniform float uSway;
  uniform float uRise;
  uniform float uTime;
  varying vec3 vAt;
  varying vec3 vN;
  varying vec3 vC;
  void main() {
    vec4 at = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      // It comes up out of the ground as it grows.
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
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

/** The shadow a solid throws on level ground: its own shape again, laid down along the light. `foot` is how high the ground is under it. */
const SHADOW_VERTEX = /* glsl */ `
  attribute float foot;
  uniform vec3 uSun;
  varying vec3 vAt;
  varying float vLong;
  void main() {
    float up = max(0.0, position.y - foot);
    vec3 at = position - uSun * (up / max(uSun.y, 0.26));
    at.y = foot + 0.04;
    vAt = at;
    vLong = foot < -90.0 ? 1e4 : length(at.xz - position.xz);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    // The ground is not quite level: it shows through a little of it.
    gl_Position.z -= 0.0012 * gl_Position.w;
  }
`;
const SHADOW_FRAGMENT = /* glsl */ `
  ${LIGHT}
  varying vec3 vAt;
  varying float vLong;
  void main() {
    if (uMirror > 0.5 || vLong > 60.0) discard;
    float much = smoothstep(0.01, 0.10, uSun.y) * uSunUp * (1.0 - uAsh);
    if (much < 0.01) discard;
    vec3 dark = hazed(vec3(0.15, 0.115, 0.112) * skyAt(vec3(0.0, 0.5, 0.86)) * 1.5, vAt);
    // The darker of this and what is there is kept, so shadows that cross are no darker for it. One that comes begins
    // too light to show, and sinks.
    gl_FragColor = vec4(dark * exp2(4.0 * (1.0 - smoothstep(0.0, 0.95, much))), 1.0);
  }
`;
export const shadowMaterial = (/** @type {LightUniforms} */ light) => new THREE.ShaderMaterial({
  uniforms: light, vertexShader: SHADOW_VERTEX, fragmentShader: SHADOW_FRAGMENT, side: THREE.DoubleSide, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
});

const SOLID_FRAGMENT = /* glsl */ `
  ${LIGHT}
  uniform vec3 uTint;
  uniform float uShown;
  uniform float uShine;
  varying vec3 vAt;
  varying vec3 vN;
  varying vec3 vC;
  void main() {
    vec3 at = upright(vAt);
    if (uMirror > 0.5 && at.y < -0.05) discard;
    if (gone(at, uShown)) discard;
    vec3 way = normalize(at - uEye);
    vec3 n = normalize(upright(vN) + vec3(0.0, 1e-4, 0.0));
    if (dot(n, way) > 0.0) n = -n;
    // A colour past white is a lamp: it has light of its own, as much as uShine says, and is dark when that is out.
    vec3 paint = pow(max(vC, vec3(0.0)), vec3(2.2));
    vec3 own = (vC.r > 1.0 ? vec3(0.03) : paint) * uTint;
    float sun = max(0.0, dot(n, uSun) * 0.8 + 0.2) * uSunUp;
    vec3 c = own * (skyAt(vec3(0.0, 0.5, 0.86)) * (1.5 + 0.9 * n.y) + sunHue() * sun * 0.95 * (1.0 - uAsh) + fires(at, n) * 1.4);
    if (uSea > 0.5) c = own * (seaAt(vec3(0.0, 1.0, 0.0)) * (3.0 + 2.0 * n.y) + vec3(1.0, 0.78, 0.5) * dancing(at) * max(0.0, n.y) * 0.5 * uSunUp);
    // Light comes through what is thin, and catches the edge.
    float through = pow(max(0.0, dot(way, uSun)), 4.0) * uSunUp * (1.0 - 0.8 * uAsh);
    float rim = pow(max(0.0, 1.0 - abs(dot(n, way))), 3.0);
    c += sunHue() * (own * 1.6 + 0.10 * uTint) * through * (0.25 + 1.3 * rim * (0.25 + 0.75 * clamp(n.y + 2.0 * dot(n, uSun), 0.0, 1.0)));
    if (vC.r > 1.0) c += paint * uShine;
    gl_FragColor = vec4(hazed(c, at), 1.0);
  }
`;

/**
 * A plain solid of vertex colours.
 * @param {LightUniforms} light
 * @param {{ tint?: [number, number, number], shown?: Shown, sway?: number, rise?: { value: number }, shine?: number }} [o]
 */
export function solidMaterial(light, { tint = [1, 1, 1], shown = WHOLE, sway = 0, rise = WHOLE, shine = 0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...light, uTint: { value: new THREE.Vector3(...tint) }, uShown: shown, uSway: { value: sway }, uRise: rise, uShine: { value: shine } },
    vertexShader: SOLID_VERTEX, fragmentShader: SOLID_FRAGMENT, side: THREE.DoubleSide,
  });
}
