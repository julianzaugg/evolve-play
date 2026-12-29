// @ts-check
// Shaders for the system view: worlds drawn whole from noise (continents and seas, cloud decks, banded
// giants), a churning star, orbit lines with Spore's tapering trails, and rings. Linear colour throughout,
// converted on output as the planet's shaders are.

const NOISE = /* glsl */ `
// 3D simplex noise (Ashima Arts, MIT).
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int k = 0; k < 5; k++) {
    s += a * snoise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}
`;

export const BODY_VERTEX = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vObj = normalize(position);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/**
 * A world drawn whole. `uStyle` 0 rocky (seas, land, ice caps, clouds), 1 banded (giants and hothouse decks),
 * 2 a picture of the surface (the home world, from its own fields).
 */
export const BODY_FRAGMENT = /* glsl */ `
uniform int uStyle;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uLand;
uniform vec3 uHigh;
uniform vec3 uAtmo;
uniform float uAtmoStrength;
uniform float uSea;
uniform float uIce;
uniform float uClouds;
uniform float uGlow;
uniform float uBands;
uniform vec3 uSeed;
uniform vec3 uStar;
uniform vec3 uStarColour;
uniform float uTime;
uniform sampler2D uMap;
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vWorld;
${NOISE}
const float PI = 3.14159265;
void main() {
  vec3 n = normalize(vObj);
  vec3 albedo;
  float emissive = 0.0;
  float clouds = 0.0;
  if (uStyle == 2) {
    float lon = atan(n.z, n.x);
    float lat = asin(clamp(n.y, -1.0, 1.0));
    albedo = texture2D(uMap, vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5)).rgb;
    clouds = smoothstep(0.15, 0.55, fbm(n * 3.0 + uSeed + vec3(uTime * 0.01, 0.0, 0.0))) * uClouds;
  } else if (uStyle == 1) {
    float warp = fbm(n * vec3(2.0, 7.0, 2.0) + uSeed) * 1.6;
    float band = sin(n.y * uBands + warp * 2.0 + uSeed.x);
    float fine = sin(n.y * uBands * 2.7 + warp * 3.0);
    albedo = mix(uLand, uHigh, smoothstep(-0.6, 0.7, band));
    albedo = mix(albedo, uShallow, smoothstep(0.3, 0.95, fine) * 0.45);
    // A great storm, sometimes.
    vec3 spot = vec3(cos(uSeed.y), -0.35, sin(uSeed.y));
    float storm = smoothstep(0.22, 0.1, length(n - normalize(spot)) + 0.05 * snoise(n * 9.0));
    albedo = mix(albedo, uDeep, storm * step(0.0, uSeed.z));
  } else {
    float h = fbm(n * 1.7 + uSeed);
    float detail = fbm(n * 7.0 + uSeed.zxy) * 0.25;
    h += detail;
    if (h < uSea) {
      albedo = mix(uDeep, uShallow, smoothstep(uSea - 0.3, uSea, h));
      emissive = uGlow;
    } else {
      albedo = mix(uLand, uHigh, smoothstep(uSea + 0.05, uSea + 0.55, h));
      albedo *= 0.85 + 0.3 * smoothstep(-0.2, 0.3, detail);
    }
    float cap = smoothstep(1.0 - uIce * 0.55, 1.0 - uIce * 0.45, abs(n.y) + 0.08 * snoise(n * 6.0 + uSeed));
    albedo = mix(albedo, vec3(0.92, 0.95, 1.0), cap * step(0.001, uIce));
    clouds = smoothstep(0.1, 0.5, fbm(n * vec3(2.5, 5.0, 2.5) + uSeed.yzx + vec3(uTime * 0.01, 0.0, 0.0))) * uClouds;
  }
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uStar - vWorld);
  vec3 V = normalize(cameraPosition - vWorld);
  float ndl = dot(N, L);
  float diffuse = smoothstep(-0.12, 0.7, ndl);
  vec3 col = mix(albedo, vec3(1.0), clouds * 0.85) * uStarColour * diffuse * 1.15 + albedo * 0.012;
  // Molten seas and lava glow on the dark side too.
  col += albedo * emissive * (0.6 + 0.6 * (1.0 - diffuse));
  // The air: a rim of scattered light, brightest towards the star.
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);
  col += uAtmo * rim * uAtmoStrength * smoothstep(-0.35, 0.5, ndl) * 1.4;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const STAR_FRAGMENT = /* glsl */ `
uniform vec3 uColour;
uniform float uTime;
uniform vec3 uSeed;
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 n = normalize(vObj);
  float cells = fbm(n * 6.0 + uSeed + vec3(0.0, uTime * 0.02, 0.0));
  // A few soft sunspots, never crater-dark.
  float spots = smoothstep(0.62, 0.85, snoise(n * 1.6 + uSeed.zyx + uTime * 0.005));
  vec3 V = normalize(cameraPosition - vWorld);
  float mu = max(dot(normalize(vNormal), V), 0.0);
  // Brighter and whiter in the middle, deeper coloured at the limb.
  vec3 hot = mix(uColour, vec3(1.0), 0.65);
  vec3 col = mix(uColour * 0.8, hot, pow(mu, 0.5));
  col *= 0.85 + 0.3 * cells;
  col *= 1.0 - spots * 0.18;
  gl_FragColor = vec4(col * 1.6, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** An orbit, faint all round and bright in a tapering trail behind its world. */
export const TRAIL_VERTEX = /* glsl */ `
attribute float side;
attribute float m;
uniform float uHead;
uniform float uLength;
uniform float uWidth;
varying float vAlpha;
varying float vSide;
void main() {
  float behind = fract(uHead - m);
  float t = clamp(1.0 - behind / uLength, 0.0, 1.0);
  vec3 out_ = normalize(vec3(position.x, 0.0, position.z));
  vec3 p = position + out_ * side * uWidth * (0.15 + 0.85 * t);
  vAlpha = t * t;
  vSide = side;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const TRAIL_FRAGMENT = /* glsl */ `
uniform vec3 uColour;
uniform float uOpacity;
varying float vAlpha;
varying float vSide;
void main() {
  float edge = 1.0 - abs(vSide);
  float a = vAlpha * uOpacity * (0.35 + 0.65 * edge);
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColour, a);
}`;

export const RING_VERTEX = /* glsl */ `
varying vec3 vLocal;
varying vec3 vWorld;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const RING_FRAGMENT = /* glsl */ `
uniform float uInner;
uniform float uOuter;
uniform vec3 uColour;
uniform vec3 uStar;
uniform vec3 uCentre;
uniform float uRadius;
uniform vec3 uSeed;
varying vec3 vLocal;
varying vec3 vWorld;
void main() {
  float r = length(vLocal.xy);
  float t = (r - uInner) / (uOuter - uInner);
  if (t < 0.0 || t > 1.0) discard;
  float bands = 0.55 + 0.45 * sin(t * 38.0 + uSeed.x) * sin(t * 11.0 + uSeed.y);
  float a = bands * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t) * 0.55;
  // The planet's shadow across the rings.
  vec3 L = normalize(uStar - uCentre);
  vec3 rel = vWorld - uCentre;
  float along = dot(rel, -L);
  float off = length(rel + L * along);
  float shadow = along > 0.0 ? smoothstep(uRadius * 0.92, uRadius * 1.05, off) : 1.0;
  vec3 col = uColour * (0.25 + 0.85 * shadow);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;
