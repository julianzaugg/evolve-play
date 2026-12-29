// @ts-check
// GLSL for the spherical planet: terrain, water, sky shell and cloud puffs. They share one set of uniforms
// (sun, camera, radii, the clouds' shadow texture).

import { GRAIN, GROUND, LINEAE } from "./ground-shaders.js";
import { PAVING_GLSL } from "../place/paving.js";
import { RIVER_BIG, RIVER_FAR, RIVER_NEAR } from "./river-map.js";

/** 3D simplex noise (Ian McEwan and Stefan Gustavson, "webgl-noise", MIT licence). */
const NOISE = /* glsl */ `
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
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

/** Most places on the ground that can glow at once. */
export const HOT_SPOTS = 14;

/** Rivers and lakes further off than this, in world units, are only painted on the ground. */
export const REAL_WATER = 170;

/**
 * Water as the camera sees it, shared by the water's surface and by the terrain where it paints rivers seen
 * from too far to have a surface of their own, so one turns into the other unseen.
 */
const WATER_LIGHT = /* glsl */ `
vec3 waterColour(vec3 n, vec3 up, vec3 V, float deep, float near, out float fresnel) {
  float sunUp = dot(up, uSun);
  float day = daylight(up);
  vec3 base = mix(uShallow, uDeep, deep);
  vec3 col = base * (sunColour(sunUp) * max(dot(n, uSun), 0.0) * day * 0.9 + uAtmo * 0.15 * day + 0.01);
  fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  col = mix(col, uAtmo * (0.05 + 0.55 * day), fresnel * 0.8);
  vec3 H = normalize(uSun + V);
  col += sunColour(sunUp) * pow(max(dot(n, H), 0.0), mix(60.0, 400.0, near)) * mix(0.6, 2.2, near) * day;
  return col;
}

// How far a river or lake at this distance has turned from a painted line (0) to real water (1).
float waterIsReal(float dist) { return 1.0 - smoothstep(70.0, REAL_WATER, dist); }
`.replace("REAL_WATER", REAL_WATER.toFixed(1));

/** Uniforms every planet shader reads, the sky's light, and the cloud field. */
export const COMMON = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uCam;
uniform vec3 uAtmo;
uniform float uR;
uniform float uRa;
uniform float uRc;
uniform float uHaze;
uniform float uTime;
uniform float uCloudCover;
uniform vec3 uCloudColour;
// Where the cloud clumps' shadows fall, by longitude and latitude (see cloud-puffs.js).
uniform sampler2D uCloudShadow;
// 0 at the ground .. 1 from orbit: how far the look has turned from grounded to toy globe.
uniform float uZoom;
// How much of the toy globe's look there is from orbit (PlanetView.toy); without it nights are dark.
uniform float uToy;
float nightGlow() { return mix(0.18, 1.0, uToy); }
// How many times taller relief is drawn now.
uniform float uRelief;
uniform vec3 uShallow;
uniform vec3 uDeep;
// 1 for a stage lived on the ground: a full bright sky by day, pale and warm low down, with no star in it.
uniform float uDaySky;
${NOISE}
const float PI = 3.14159265359;

// 1 on a body with air, 0 on an airless one.
float airy() { return step(uR + 1.0, uRa); }

// Daylight at a point on the ground: soft across the terminator where air carries light round it, sharp
// where there is none.
float daylight(vec3 up) {
  float s = dot(up, uSun);
  return mix(smoothstep(-0.01, 0.04, s), smoothstep(-0.12, 0.2, s), airy());
}

// The sun's colour: through air, warm and dim near the horizon and white overhead; without air, white.
vec3 sunColour(float sunUp) {
  vec3 warm = mix(vec3(1.0, 0.5, 0.25), vec3(1.0, 0.96, 0.9), smoothstep(0.0, 0.4, sunUp));
  return mix(vec3(1.0, 0.97, 0.94), warm, airy());
}

// Length of the segment [0, len] of a ray that lies inside the sky shell.
float airPath(vec3 ro, vec3 rd, float len) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - uRa * uRa;
  float disc = b * b - c;
  if (disc < 0.0) return 0.0;
  float s = sqrt(disc);
  return max(min(-b + s, len) - max(-b - s, 0.0), 0.0);
}

// The clouds' shadow on the ground at a direction.
float cloudShadow(vec3 dir) {
  float lon = atan(dir.z, dir.x);
  float lat = asin(clamp(dir.y, -1.0, 1.0));
  return texture2D(uCloudShadow, vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5)).r;
}

// The sky low down on a clear day, and overhead.
vec3 skyLow() { return mix(uAtmo, vec3(dot(uAtmo, vec3(0.3, 0.5, 0.2))) * vec3(1.2, 1.08, 0.92), 0.42) * 0.62; }
vec3 skyHigh() { return uAtmo * uAtmo * vec3(0.27, 0.46, 0.5); }

// Aerial perspective: the colour of the air between the camera and a point.
vec3 hazeColour(vec3 up) {
  float sunUp = dot(up, uSun);
  if (uDaySky > 0.5) return skyLow() * smoothstep(-0.2, 0.35, sunUp) * 0.9;
  return uAtmo * (0.03 * nightGlow() + 0.6 * smoothstep(-0.2, 0.35, sunUp)) + vec3(0.25, 0.12, 0.05) * smoothstep(0.25, 0.0, abs(sunUp)) * 0.4;
}
`;

const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/** Whether the sun reaches a point, from its depth map of the land and what grows on it. */
export const SUN_SHADOW = /* glsl */ `
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowOn;
uniform float uShadowTexel;
// One shadow-map texel in world units, and world units to the map's depth.
uniform float uShadowWorld;
uniform float uShadowDepth;

// 1 where the sun reaches the point, 0 in the shadow of the terrain; softened over a few texels. The
// lookup starts a texel off the surface along the facet's own normal, and its bias grows with the facet's
// slope to the sun: the samples spread over the map reach across ground that falls away under a low sun,
// and a fixed bias let each facet shadow itself, as stripes and a lattice of dark triangles.
float sunVisible(vec3 p, vec3 facet) {
  if (uShadowOn < 0.5) return 1.0;
  float ndl = clamp(dot(facet, uSun), 0.08, 1.0);
  float slope = sqrt(1.0 - ndl * ndl) / ndl;
  vec4 s = uShadowMatrix * vec4(p + facet * uShadowWorld * 1.5, 1.0);
  vec3 c = s.xyz * 0.5 + 0.5;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0) return 1.0;
  float bias = (uShadowWorld * (1.0 + 2.2 * slope) + 0.3) * uShadowDepth;
  // The map compares and blends its four nearest texels itself, so a few taps make a smooth edge.
  float z = c.z - bias;
  float s1 = uShadowTexel * 1.1;
  float lit = texture(uShadowMap, vec3(c.xy, z)) * 2.0;
  lit += texture(uShadowMap, vec3(c.xy + vec2(s1, s1 * 0.4), z)) + texture(uShadowMap, vec3(c.xy + vec2(-s1 * 0.4, s1), z));
  lit += texture(uShadowMap, vec3(c.xy + vec2(-s1, -s1 * 0.4), z)) + texture(uShadowMap, vec3(c.xy + vec2(s1 * 0.4, -s1), z));
  return lit / 6.0;
}
`;

/**
 * How far ground has eased to the shape of the next coarser chunk at a distance: all the way where that chunk
 * would take over, not at all by the time a finer one does. Set by lod.js: a node splits within SPLIT (4) of
 * its widths past three quarters of one, measured from its middle. A view that splits sooner or later says so
 * (`easeOf` there).
 */
export const MORPH = /* glsl */ `
uniform vec2 uEase;
float eased(float dist, float parentWidth) { return smoothstep(uEase.x, uEase.y, dist / parentWidth); }
`;

export const TERRAIN_VERTEX = /* glsl */ `
${MORPH}
attribute vec2 morph;
attribute vec4 farShade;
uniform vec3 uCam;
attribute vec3 color;
attribute float height;
attribute float cavity;
attribute vec4 matter;
attribute vec4 matter2;
uniform float uRelief;
varying vec3 vWorld;
// Where this would be with its relief drawn at true height: what every pattern on the ground is looked up by.
// The drawn height changes with zoom, and patterns fixed to it would slide and boil as it did.
varying vec3 vTrue;
varying vec3 vNormal;
varying vec3 vColour;
varying float vCavity;
varying vec4 vGround;
varying vec4 vGround2;
varying float vHeight;
void main() {
  // Relief drawn uRelief times taller: lift each vertex along its up, and steepen its normal to match
  // (a height field's normal is up minus the height's gradient, so the gradient's part scales).
  vec3 centre = modelMatrix[3].xyz;
  vec3 up = normalize(position + centre);
  float ease = eased(distance(position + centre, uCam), morph.y);
  float rise = morph.x * ease;
  vec3 slope = normalize(mix(normal, farShade.xyz, ease));
  // Hollows deepen as the relief is drawn taller.
  vCavity = mix(cavity, farShade.w, ease) * uRelief;
  vec3 p = position + up * (rise + (height + rise) * (uRelief - 1.0));
  float nu = dot(slope, up);
  vNormal = normalize(up * nu + (slope - up * nu) * uRelief);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vTrue = position + up * rise + centre;
  vColour = color;
  vGround = matter;
  vGround2 = matter2;
  vHeight = height + rise;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `
${COMMON}
${WATER_LIGHT}
// Rivers and lakes by direction: distance to the water's edge and the water's size (see river-map.js).
uniform samplerCube uRivers;
uniform float uRiversOn;
// World units a pixel covers at one unit away.
uniform float uPixel;
uniform float uLevelTint;
uniform float uLevel;
// Snow that lies for a season, 0..1.
uniform float uSnowed;
// How dried out it is for a season, 0..1.
uniform float uParched;
// How sunny what is green looks, 0..1.
uniform float uMeadow;
// Ground trodden bare: a map laid about a place (a unit direction), and which way and how far its sides run.
uniform sampler2D uWorn;
uniform float uWornOn;
uniform vec3 uWornAt;
uniform vec3 uWornEast;
uniform vec3 uWornNorth;
uniform vec4 uWornLies;
${PAVING_GLSL}
// Grassland about a creature (turf-view.js): a map laid over its patch as the worn ground's is (how thick, how long, how
// rank, what is kept clear), and the grass's own colours.
uniform sampler2D uTurf;
uniform float uTurfOn;
uniform vec3 uTurfAt;
uniform vec3 uTurfEast;
uniform vec3 uTurfNorth;
uniform vec3 uTurfColour;
uniform vec3 uTurfDry;
// How far from its middle it runs out, a share of the map.
uniform float uTurfRim;
uniform vec4 uHot[${HOT_SPOTS}];
uniform float uHeat[${HOT_SPOTS}];
// A broken world: the middle of its breach and its radius, how deep it is, and how far the breaking has got, 0..1.
uniform vec4 uBreach;
uniform float uBreachDeep;
uniform float uBroken;
${SUN_SHADOW}
varying vec3 vWorld;
varying vec3 vTrue;
varying vec3 vNormal;
varying vec3 vColour;
varying float vCavity;
${GROUND}
void main() {
  vec3 n = normalize(vNormal);
  vec3 up = normalize(vWorld);
  vec3 albedo = pow(vColour, vec3(2.2));
  // The map's palette is muted for a flat map; lit in 3D it needs more colour to read.
  // From orbit, bolder still: a painted globe.
  float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  // Airless rock is left nearer its own greys: boosted as much, its faint minerals turn gaudy.
  float bold = airy() > 0.5 ? mix(1.3, 1.7, uZoom) : mix(1.1, 1.25, uZoom);
  albedo = max(mix(vec3(luma), albedo, bold), 0.0);
  albedo = max(albedo * mix(1.0, 1.12, uZoom) - 0.02 * uZoom, 0.0);
  vec3 toFrag = vWorld - uCam;
  float dist = length(toFrag);
  // Steep slopes show rock.
  float steep = smoothstep(0.8, 0.56, dot(n, up)) * (1.0 - uZoom);
  albedo = mix(albedo, albedo * 0.45 + vec3(0.06, 0.052, 0.045), steep * 0.6 * step(uR + 0.5, length(vWorld)));
  float slope = 0.0;
  vec3 glow;
  // Level towards the sun: the one way a bump's slope changes how brightly it is lit.
  vec3 toSun = normalize(uSun - n * dot(uSun, n) + uWind * 0.02);
  texture_ground(albedo, slope, glow, up, toSun, dist, steep);
  if (uTurfOn > 0.5 && dist < 600.0) {
    vec3 from = up - uTurfAt;
    vec2 at = vec2(dot(from, uTurfEast), dot(from, uTurfNorth));
    if (max(abs(at.x), abs(at.y)) < 0.5) {
      vec4 turf = texture2D(uTurf, at + 0.5);
      vec3 dx = dFdx(vTrue);
      vec3 dy = dFdy(vTrue);
      // Two sizes of grain, fine enough to stay crisp under a creature's nose.
      vec4 g0 = grain(TURN_B, vTrue, 3.1, dx, dy);
      vec4 g1 = grain(TURN_A, vTrue, 0.62, dx, dy);
      float near = 1.0 - smoothstep(9.0, 34.0, dist);
      float grass = smoothstep(0.22, 0.5, turf.r * turf.a + (g0.r - 0.5) * 0.5) * (1.0 - 0.8 * steep);
      // Eaten short, the earth shows between the roots.
      float bare = clamp((1.0 - turf.g) * 1.1 - 0.15 + (g0.g - 0.5) * 0.5, 0.0, 1.0);
      vec3 blades = mix(uTurfColour, uTurfDry, clamp(turf.b * 0.55 - 0.12 + (g0.b - 0.4) * 0.35 + (1.0 - turf.g) * 0.4, 0.0, 0.8));
      blades *= (0.8 + 0.42 * g0.g) * mix(1.0, 0.62 + 0.76 * g1.r, near);
      vec3 earth = vec3(0.175, 0.112, 0.06) * (0.72 + 0.4 * g0.r) * mix(1.0, 0.7 + 0.6 * g1.g, near);
      float crumbs = smoothstep(0.17, 0.1, g1.b) * near;
      earth = mix(earth, vec3(0.3, 0.25, 0.19) * (0.6 + 0.8 * g1.r), crumbs * 0.55);
      vec3 floor_ = mix(earth, blades, grass * (1.0 - bare * 0.8));
      // At its edges it runs out into whatever ground there is.
      float laid = (1.0 - smoothstep(uTurfRim * 0.9, uTurfRim, length(at))) * (1.0 - 0.85 * steep);
      albedo = mix(albedo, floor_, laid * 0.92);
      slope *= 1.0 - 0.75 * laid;
    }
  }
  if (uMeadow > 0.0) {
    // The darkest is lifted most, so that a meadow is one bright green with its mottling left in it.
    float leafy = clamp((albedo.g - max(albedo.r * 0.92, albedo.b)) * 22.0, 0.0, 1.0);
    float light = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
    albedo = mix(albedo, mix(albedo * vec3(1.9, 1.55, 1.2), vec3(0.150, 0.215, 0.036) * (0.62 + 3.6 * min(light, 0.13)), 0.65), leafy * uMeadow);
  }
  if (uParched > 0.0) {
    // What is green turns to straw, in patches at first; rock and sand stay as they are.
    float leafy = clamp((albedo.g - max(albedo.r * 0.92, albedo.b)) * 14.0, 0.0, 1.0);
    float light = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
    float gone = smoothstep(0.0, 0.5, uParched * 1.5 - 0.5 + 0.25 * snoise(vTrue * 0.06) + 0.12 * snoise(vTrue * 0.7));
    albedo = mix(albedo, light * vec3(1.66, 1.14, 0.4), leafy * gone * 0.8);
  }
  // Streets are kept clear of snow, but for their edges.
  float swept = 0.0;
  if (uWornOn > 0.5 && dist < 420.0) {
    vec3 from = up - uWornAt;
    vec2 at = vec2(dot(from, uWornEast), dot(from, uWornNorth));
    vec2 worn = max(abs(at.x), abs(at.y)) < 0.5 ? texture2D(uWorn, at + 0.5).rg : vec2(0.0);
    vec2 laid = max(abs(at.x), abs(at.y)) < 0.5 ? texture2D(uWorn, at + 0.5).ba : vec2(0.0);
    if (max(worn.r, worn.g) > 0.01) {
      // Feet do not keep to a line: the edge wanders, and tufts are left standing in it.
      float strays = snoise(vTrue * 0.9) * 0.13 + snoise(vTrue * 2.9 + 4.0) * 0.08;
      float trodden = smoothstep(0.27, 0.52, worn.r - strays);
      float soil = smoothstep(0.27, 0.52, worn.g - strays);
      float bare = max(trodden, soil);
      float fine = snoise(vTrue * 7.0) * 0.5 + snoise(vTrue * 19.0) * 0.5 * (1.0 - smoothstep(20.0, 60.0, dist));
      vec3 earth = mix(vec3(0.165, 0.103, 0.056), vec3(0.050, 0.028, 0.015), soil) * (1.0 + 0.13 * fine + 0.12 * snoise(vTrue * 0.5 + 9.0));
      albedo = mix(albedo, earth, bare * 0.93);
      slope *= 1.0 - 0.7 * bare;
    }
    if (laid.x > 0.02) {
      vec4 street = paving((at * uWornLies.z + uWornLies.xy) / uWornLies.w, laid, dist * uPixel / uWornLies.w, snoise(vTrue * 1.7));
      // Paint is given as it looks by day; the planet's own colours are far darker.
      albedo = mix(albedo, street.rgb * street.rgb * 0.62, street.a);
      slope *= 1.0 - 0.9 * street.a;
      swept = street.a * smoothstep(0.52, 0.62, laid.x);
    }
  }
  if (uSnowed > 0.0) {
    // It lies on the level first, and the darkest of what it covers shows through longest.
    float tone = clamp(dot(albedo, vec3(0.2126, 0.7152, 0.0722)) * 5.0, 0.0, 1.0);
    float lies = smoothstep(0.0, 0.4, uSnowed * 1.4 - 0.4 * (1.0 - tone)) * smoothstep(0.55, 0.85, dot(n, up)) * (1.0 - 0.86 * swept);
    albedo = mix(albedo, vec3(0.36, 0.4, 0.47), lies * 0.86);
    slope *= 1.0 - 0.55 * lies;
  }
  vec3 smooth_ = n;
  n = normalize(n - toSun * clamp(slope, -1.6, 1.6));
  float sunUp = dot(up, uSun);
  float day = daylight(up);
  // The facet as drawn, not its smoothed normal: the shadow map holds the facets.
  vec3 facet = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  facet *= sign(dot(facet, up));
  float diffuse = max(dot(n, uSun), 0.0) * mix(1.0, sunVisible(vWorld, facet), 0.85);
  vec3 shadowDir = normalize(vWorld + uSun * max(uRc - length(vWorld), 0.0));
  float shade = 1.0 - cloudShadow(shadowDir) * 0.55;
  vec3 sky = uAtmo * (0.03 * nightGlow() + 0.22 * day);
  sky = mix(sky, vec3(dot(sky, vec3(0.3333))) * vec3(1.75, 1.75, 1.6), 0.7 * uMeadow);
  // Crevices and hollows hold less light, sky and sun alike: Spore's sculpted clay.
  float occlusion = 1.0 - clamp(vCavity * 2.2, 0.0, 0.6) + clamp(-vCavity * 0.8, 0.0, 0.12);
  // Bumps turned from the sky hold less of its light, so they still read in shadow.
  float open = 1.0 - clamp((1.0 - dot(n, smooth_)) * 2.5, 0.0, 0.45);
  vec3 lit = albedo * (sunColour(sunUp) * diffuse * day * shade * 1.15 * mix(1.0, occlusion, 0.6) + (sky + 0.012 * nightGlow()) * occlusion * open);
  lit += glow;
  if (uLevelTint > 0.5) {
    vec3 tint = 0.5 + 0.5 * cos(6.2831 * (uLevel / 10.0 + vec3(0.0, 0.33, 0.67)));
    lit = mix(lit, tint * (0.3 + 0.7 * diffuse), 0.55);
  }
  // Ground heated by a beam, a blast or lava: a crust with fire showing through its cracks, wider the hotter it is.
  float heat = 0.0;
  float grain = 1.0;
  for (int k = 0; k < ${HOT_SPOTS}; k++) {
    if (uHeat[k] <= 0.0) continue;
    float off = distance(up, uHot[k].xyz) * uR / uHot[k].w;
    if (off >= 1.0) continue;
    float h = uHeat[k] * (1.0 - off * off);
    if (h > heat) { heat = h; grain = uHot[k].w; }
  }
  if (heat > 0.0) {
    float f = 7.0 / clamp(grain, 6.0, 120.0);
    vec3 q = vTrue * f + vec3(0.0, uTime * 0.03, 0.0);
    float veins = 1.0 - abs(snoise(q + snoise(q * 0.6) * 0.5));
    float fine = 1.0 - abs(snoise(q * 2.7 + 5.0));
    float open = smoothstep(1.0 - heat * 0.75, 1.12 - heat * 0.45, veins * 0.75 + fine * 0.25);
    float g = open * heat + heat * heat * heat * 0.6;
    lit *= 1.0 - 0.75 * smoothstep(0.0, 0.35, heat);
    lit += (vec3(1.0, 0.16, 0.02) * min(g, 1.0) * 1.5 + vec3(1.0, 0.62, 0.16) * smoothstep(0.5, 1.2, g) * 1.4) * (0.92 + 0.08 * sin(uTime * 3.0 + veins * 6.0));
  }
  if (uBroken > 0.0) {
    float off = distance(up, uBreach.xyz) * uR / uBreach.w;
    vec3 q = up * 4.2 + uBreach.xyz * 3.0;
    vec3 bent = q + 0.35 * vec3(snoise(q * 1.7), snoise(q * 1.7 + 9.0), snoise(q * 1.7 + 21.0));
    // Cracks run out over the whole globe, thinner the further they get.
    float front = 1.0 - smoothstep(uBroken * 4.4 - 0.5, uBroken * 4.4, off);
    float thin = 0.012 + 0.05 * exp(-off * 0.9);
    float crack = 1.0 - smoothstep(thin * 0.35, thin, abs(snoise(bent)));
    float fine = (1.0 - smoothstep(thin * 0.3, thin * 0.9, abs(snoise(bent * 2.6 + 4.0)))) * (1.0 - smoothstep(0.8, 2.6, off));
    // In the breach, molten rock under a broken crust, whiter the deeper.
    float deep = clamp((uR - length(vWorld)) / max(1.0, uBreachDeep * uRelief), 0.0, 1.0) * step(1.0, uBreachDeep) * (1.0 - smoothstep(0.9, 1.1, off));
    float melt = smoothstep(0.55, 0.92, deep);
    float crust = smoothstep(0.1, 0.6, snoise(bent * 6.0 + vec3(0.0, uTime * 0.006, 0.0)) * 0.6 + snoise(bent * 17.0) * 0.4 + 0.25);
    // From high up it is one churning lake; near by, plates of dark crust with fire between them.
    float by = 1.0 - smoothstep(350.0, 2200.0, dist);
    if (melt > 0.0 && by > 0.0) {
      vec3 w = vTrue * 0.011;
      w += 0.5 * vec3(snoise(w * 0.7), snoise(w * 0.7 + 7.0), snoise(w * 0.7 + 13.0));
      float seam = 1.0 - smoothstep(0.02, 0.2, abs(snoise(w)));
      float small = 1.0 - smoothstep(0.01, 0.12, abs(snoise(w * 2.7 + 3.0)));
      float pool = smoothstep(0.35, 0.8, snoise(w * 0.45 + vec3(0.0, uTime * 0.01, 0.0)));
      float plates = clamp(1.0 - max(max(seam, small * 0.55), pool) + 0.25 * snoise(vTrue * 0.09) * (1.0 - smoothstep(200.0, 900.0, dist)), 0.0, 1.0);
      crust = mix(crust, plates, by);
    }
    float g = max(max(crack, fine * 0.8) * front * (1.0 - melt), melt * (mix(0.35, 0.1, by) + 0.85 * (1.0 - crust)));
    lit *= 1.0 - 0.8 * melt;
    lit += (vec3(1.0, 0.15, 0.02) * min(g, 1.0) * 1.5 + vec3(1.0, 0.6, 0.15) * smoothstep(0.55, 1.15, g) * 1.3) * (0.93 + 0.07 * sin(uTime * 1.3 + off * 9.0));
    // The walls are lit from below.
    lit += vec3(0.9, 0.2, 0.05) * smoothstep(0.08, 0.6, deep) * (1.0 - melt) * 0.13;
  }
  // Rivers and lakes too far away for a surface of their own are painted, never thinner than a pixel or two.
  float painted = uRiversOn * (1.0 - waterIsReal(dist));
  if (painted > 0.0) {
    vec2 river = textureCube(uRivers, up).rg;
    float edge = river.r * RIVER_SPAN - RIVER_IN;
    float size = river.g * RIVER_SIZE;
    float pixel = uPixel * dist;
    // The map rounds a thin river's middle off, so every river is drawn a little wide.
    float grow = 0.9 + pixel * 0.8;
    float soft = max(pixel * 0.7, 0.6);
    // A stream much thinner than a pixel fades rather than spreading into a mesh of lines.
    float seen = smoothstep(0.18, 0.75, size / pixel);
    float wet = (1.0 - smoothstep(grow - soft, grow + soft, edge)) * seen * painted;
    if (wet > 0.0) {
      float fresnel;
      vec3 V = -toFrag / dist;
      vec3 water = waterColour(up, up, V, smoothstep(2.0, -20.0, edge) * 0.75, 0.0, fresnel);
      lit = mix(lit, water * shade, wet * 0.92);
    }
  }
  float haze = 1.0 - exp(-airPath(uCam, toFrag / dist, dist) * uHaze);
  gl_FragColor = vec4(mix(lit, hazeColour(up), haze), 1.0);
  ${OUTPUT}
}
`
  .replace("RIVER_SPAN", (RIVER_NEAR + RIVER_FAR).toFixed(1))
  .replace("RIVER_IN", RIVER_NEAR.toFixed(1))
  .replace("RIVER_SIZE", RIVER_BIG.toFixed(1));

export const WATER_VERTEX = /* glsl */ `
attribute float depth;
attribute float level;
attribute vec4 run;
attribute vec2 edge;
uniform float uRelief;
// How far rivers and lakes have fallen for want of rain, world units: the sea has not.
uniform float uEbb;
varying vec2 vEdge;
varying vec4 vRun;
varying vec3 vWorld;
// At true height, for the patterns on the water (see the terrain's).
varying vec3 vTrue;
varying float vDepth;
void main() {
  // Rivers and lakes rise with the ground as the relief is drawn taller.
  vec3 up = normalize(position + modelMatrix[3].xyz);
  float low = uEbb * clamp(run.w, 0.0, 1.0);
  vec4 w = modelMatrix * vec4(position + up * (level * (uRelief - 1.0) - low), 1.0);
  vWorld = w.xyz;
  vTrue = (modelMatrix * vec4(position - up * low, 1.0)).xyz;
  vRun = run;
  vEdge = edge;
  vDepth = depth - low;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const WATER_FRAGMENT = /* glsl */ `
${COMMON}
${WATER_LIGHT}
${SUN_SHADOW}
varying vec4 vRun;
varying vec3 vWorld;
varying vec3 vTrue;
varying float vDepth;
// How far past a river's edge, and how steeply its surface falls (at sea, how steep the bed is).
varying vec2 vEdge;
${GRAIN}
${LINEAE}
// 1 where the liquid is molten rock, or frozen over.
uniform float uMolten;
uniform float uFrozen;
uniform float uPixel;

// A sea of molten rock: plates of dark crust drifting apart, fire in the seams and open pools.
vec3 moltenColour(vec3 up, float dist, float deep) {
  vec3 p = vTrue;
  vec3 px = dFdx(p);
  vec3 py = dFdy(p);
  float pix = uPixel * dist;
  vec4 broad = grain(TURN_A, p + vec3(uTime * 0.35), 190.0, px, py);
  vec4 mid = grain(TURN_B, p + vec3(broad.r - 0.5, broad.g - 0.5, broad.r - 0.5) * 26.0, 43.0, px, py);
  vec4 fine = grain(TURN_C, p - vec3(uTime * 0.2), 9.0, px, py);
  float seen = 1.0 - smoothstep(0.5, 2.0, pix);
  float seam = max(mid.a * seen, fine.a * 0.55 * (1.0 - smoothstep(0.4, 1.6, pix)));
  // From high up the block of grain would show as repeats: the whole sea's own swirls take over.
  float high = smoothstep(350.0, 1800.0, dist);
  vec3 warp = vec3(snoise(up * 4.0), snoise(up * 4.0 + 9.0), snoise(up * 4.0 + 21.0));
  float swirl = snoise(up * 3.0 + 0.3 * warp) * 0.6 + snoise(up * 9.0 + 0.4 * warp + vec3(uTime * 0.004)) * 0.3 + snoise(up * 23.0) * 0.15;
  float rivers = (1.0 - smoothstep(0.01, 0.1, abs(snoise(up * 6.0 + 0.25 * warp + 5.0)))) * smoothstep(0.0, 0.4, snoise(up * 2.0 + 11.0)) * high;
  float pool = mix(smoothstep(0.5, 0.68, broad.g * 0.6 + mid.r * 0.4), max(smoothstep(-0.05, 0.4, swirl), rivers), high);
  float crust = clamp(1.0 - smoothstep(0.1, 0.75, seam) - pool - (1.0 - seen) * 0.15, 0.0, 1.0);
  vec3 fire = mix(uDeep, uShallow, clamp(0.35 + seam * 0.8 + mix(mid.g - 0.5, 0.2 * swirl, high) * 1.6, 0.0, 1.0)) * 1.25;
  fire += vec3(0.5, 0.3, 0.05) * smoothstep(0.6, 1.0, seam + pool * 0.4);
  vec3 rock = vec3(0.028, 0.016, 0.013) * (0.6 + fine.r * 0.8) * (0.4 + max(dot(up, uSun), 0.0));
  rock += uDeep * 0.12 * smoothstep(0.0, 0.5, seam);
  // Near by, the crust itself is crazed with fine glowing cracks.
  float crazed = grain(TURN_A, p, 4.0, px, py).a * (1.0 - smoothstep(0.15, 0.6, pix));
  rock += uDeep * smoothstep(0.3, 0.95, crazed) * 0.75;
  return mix(fire * (0.92 + 0.08 * sin(uTime * 1.4 + mix(broad.r * 30.0, swirl * 8.0, high))), rock, crust * 0.92);
}

// A frozen sea: pale plates, old cracks dark blue, snow blown across it.
vec3 frozenColour(vec3 up, vec3 V, float dist, float deep, float sun) {
  vec3 p = vTrue;
  vec3 px = dFdx(p);
  vec3 py = dFdy(p);
  float pix = uPixel * dist;
  vec4 broad = grain(TURN_A, p, 260.0, px, py);
  vec4 mid = grain(TURN_B, p, 57.0, px, py);
  vec4 fine = grain(TURN_C, p, 11.0, px, py);
  float high = smoothstep(350.0, 1800.0, dist);
  vec3 bent = up * 6.0 + 0.7 * vec3(snoise(up * 5.0), snoise(up * 5.0 + 9.0), snoise(up * 5.0 + 21.0));
  float floes = snoise(bent) * 0.7 + snoise(up * 21.0) * 0.3;
  vec3 ice = mix(uShallow, uDeep, clamp(deep * 0.5 + mix(broad.g - 0.5, floes * 0.22, high) * 2.0, 0.0, 1.0));
  ice *= 1.0 + mix((mid.g - 0.5) * 0.3 + (fine.r - 0.5) * 0.2, 0.0, high);
  float line = max(mid.a * (1.0 - smoothstep(0.7, 2.6, pix)), fine.a * 0.6 * (1.0 - smoothstep(0.4, 1.8, pix)) * smoothstep(0.4, 0.6, broad.r));
  // Great leads of open-and-refrozen water, seen from space.
  line = max(line, lineae(up, vec3(0.37, 0.71, 0.13), pix / uR) * 0.8);
  ice = mix(ice, uDeep * 0.35, line * 0.65);
  float snow = mix(smoothstep(0.5, 0.66, broad.r * 0.5 + mid.r * 0.35 + fine.g * 0.15), smoothstep(0.2, 0.9, snoise(up * 4.0 + 12.0) + 0.4 * snoise(up * 15.0)) * 0.6, high);
  ice = mix(ice, vec3(0.82, 0.86, 0.9), snow * 0.9);
  float sunUp = dot(up, uSun);
  float day = daylight(up);
  vec3 col = ice * (sunColour(sunUp) * max(sunUp, 0.0) * day * sun * 0.95 + uAtmo * 0.2 * day + 0.012);
  vec3 H = normalize(uSun + V);
  col += sunColour(sunUp) * pow(max(dot(up, H), 0.0), 120.0) * 0.6 * (1.0 - snow) * day;
  return col;
}
void main() {
  vec3 up = normalize(vWorld);
  vec3 toCam = uCam - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  // Dry ground beside the water: the sheet runs on level under the bank, and nothing of it should show, nor
  // past the river's own edge, where lower ground may lie beyond the bank.
  if (vDepth < -0.4 || vEdge.x > 0.4) discard;
  float fresh = clamp(vRun.w, 0.0, 1.0);
  // Rivers give way to painted ones far off, but only on land: nothing is painted on the sea.
  float real = mix(1.0, waterIsReal(dist), smoothstep(0.95, 1.0, fresh));
  if (real <= 0.0) discard;
  float near = 1.0 - smoothstep(15.0, 260.0, dist);
  float close = 1.0 - smoothstep(8.0, 70.0, dist);
  float pace = length(vRun.xyz);
  // How steeply the surface itself falls: rapids.
  float falls = smoothstep(0.08, 0.5, vEdge.y) * fresh;
  vec3 n = up;
  vec2 r = vec2(0.0);
  float swell = 0.0;
  float churn = 0.0;
  if (near > 0.0) {
    // Ripples, as a tilt along two level directions.
    vec3 east = normalize(vec3(-up.z, 0.0, up.x) + vec3(1e-5, 0.0, 0.0));
    vec3 north = cross(up, east);
    // Still water's and a current's, only one of them worked out but where the one turns into the other.
    float flows = smoothstep(0.05, 0.8, pace) * fresh;
    if (flows < 0.98) {
      vec3 q = vTrue * 0.2 + vec3(uTime * 0.05, uTime * 0.09, 0.0);
      r = vec2(snoise(q), snoise(q + 17.1));
      swell = r.x;
      if (close > 0.0) {
        vec3 f = vTrue * 0.95 - vec3(uTime * 0.12, 0.0, uTime * 0.1);
        r += vec2(snoise(f), snoise(f + 5.3)) * 0.55 * close;
      }
    }
    if (flows > 0.02) {
      // A current: ripples carried downstream. Two sets take turns, each starting over while the other
      // shows, so they never stretch however the river bends.
      vec3 run = vRun.xyz / pace;
      float beat = uTime * 0.2;
      float a = fract(beat);
      float b = fract(beat + 0.5);
      vec3 qa = (vTrue - run * a * 5.0) * 0.7;
      vec3 qb = (vTrue - run * b * 5.0) * 0.7 + 7.7;
      vec2 carried = mix(vec2(snoise(qa), snoise(qa + 17.1)), vec2(snoise(qb), snoise(qb + 17.1)), abs(a * 2.0 - 1.0));
      swell = mix(swell, carried.x, flows);
      if (falls > 0.0) churn = mix(snoise(qa * 3.1), snoise(qb * 3.1), abs(a * 2.0 - 1.0));
      r = mix(r, carried * 1.3, flows);
    }
    n = normalize(n + (east * r.x + north * r.y) * 0.085 * near * (1.0 + falls));
  }
  float day = daylight(up);
  // Trees and hills throw their shadows on it, softer than on the ground: some light comes from within.
  float sun = mix(1.0, sunVisible(vWorld, up), 0.7) * (1.0 - cloudShadow(normalize(vWorld + uSun * max(uRc - length(vWorld), 0.0))) * 0.4);
  // A river shows its colour in far less depth than the sea.
  float deep = smoothstep(0.0, mix(20.0, 6.0, fresh), vDepth);
  if (uMolten > 0.5 || uFrozen > 0.5) {
    vec3 solid = uMolten > 0.5 ? moltenColour(up, dist, deep) : frozenColour(up, V, dist, deep, sun);
    float cover = real * smoothstep(-0.3, 0.3, vDepth) * (1.0 - smoothstep(0.0, 0.4, vEdge.x) * fresh);
    float haze = 1.0 - exp(-airPath(uCam, -V, dist) * uHaze);
    gl_FragColor = vec4(mix(solid, hazeColour(up), haze), cover);
    ${OUTPUT}
    return;
  }
  float fresnel;
  vec3 col = waterColour(n, up, V, deep, near, fresnel);
  // A swell's back is lighter than its hollow, so still water is never a flat sheet of one colour.
  col *= (0.62 + 0.38 * sun) * (1.0 + 0.1 * swell * near);
  // Sunlight drawn into a net on the bed of clear shallows.
  if (close > 0.0 && vDepth < 2.2) {
    float web = 1.0 - abs(snoise(vTrue * 1.25 + vec3(r * 0.4, uTime * 0.14)));
    col += sunColour(dot(up, uSun)) * uShallow * pow(web, 6.0) * 0.55 * (1.0 - smoothstep(0.2, 2.2, vDepth)) * smoothstep(0.0, 0.2, vDepth) * close * day * sun * max(dot(up, uSun), 0.0);
  }
  float alpha = clamp(mix(mix(0.4, 0.5, fresh), 0.96, deep) + fresnel * 0.35, 0.0, 1.0);

  // Foam: a thin broken line where water laps the shore, slow bands coming in from the sea, and white water
  // where a river drops.
  // How far out from the shore, by the depth and the slope of the bed: beaches are nearly flat, and foam by depth
  // alone would lie over all of their shallows.
  float out0 = max(vDepth, 0.0) / clamp(vEdge.y, 0.03, 0.6);
  bool shore = near > 0.0 && (vDepth < 0.3 || (fresh < 1.0 && out0 < 12.0));
  float lace = shore ? snoise(vTrue * 1.5 + vec3(r * 0.4, uTime * 0.12)) : 0.0;
  float lap = mix(1.0 - smoothstep(0.1, 0.9, out0 + lace * 0.35), 1.0 - smoothstep(0.0, 0.16, vDepth + lace * 0.05), fresh);
  float bands = sin(out0 * 1.5 + uTime * 0.55 + swell * 1.6) * 0.5 + 0.5;
  float rollers = smoothstep(0.88, 1.0, bands) * smoothstep(0.6, 1.6, out0) * (1.0 - smoothstep(3.0, 11.0, out0)) * (1.0 - fresh) * (0.55 + 0.45 * lace);
  float white = falls * smoothstep(-0.2, 0.75, churn * 0.75 + swell * 0.45 + falls * 0.25);
  float foam = clamp(lap * mix(0.75, 0.5, fresh) + rollers * 0.4 + white * 0.8, 0.0, 1.0) * near;
  col = mix(col, vec3(0.8, 0.84, 0.86) * (0.08 + 0.92 * day * (0.55 + 0.45 * sun)), foam * 0.8);
  alpha = max(alpha, foam * 0.85);

  // Thin to nothing at the very edge, so banks meet the water without a hard line.
  alpha *= real * mix(1.0, smoothstep(-0.04, 0.1, vDepth) * (1.0 - smoothstep(0.0, 0.4, vEdge.x)), fresh);
  float haze = 1.0 - exp(-airPath(uCam, -V, dist) * uHaze);
  gl_FragColor = vec4(mix(col, hazeColour(up), haze), alpha);
  ${OUTPUT}
}
`;

export const SHELL_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** The sky: light scattered by air thinning with height, marched along the view ray. */
export const SKY_FRAGMENT = /* glsl */ `
${COMMON}
uniform float uSkyDensity;
uniform float uScale;
varying vec3 vWorld;
void main() {
  vec3 rd = normalize(vWorld - uCam);
  float b = dot(uCam, rd);
  float c = dot(uCam, uCam) - uRa * uRa;
  float disc = b * b - c;
  if (disc < 0.0) discard;
  float s = sqrt(disc);
  float t0 = max(-b - s, 0.0);
  float t1 = -b + s;
  float cp = dot(uCam, uCam) - uR * uR;
  float dp = b * b - cp;
  bool ground = false;
  if (dp > 0.0) {
    float tp = -b - sqrt(dp);
    if (tp > 0.0 && tp < t1) { t1 = tp; ground = true; }
  }
  if (t1 <= t0) discard;
  const int STEPS = 10;
  float dt = (t1 - t0) / float(STEPS);
  float optical = 0.0;
  vec3 light = vec3(0.0);
  for (int k = 0; k < STEPS; k++) {
    vec3 p = uCam + rd * (t0 + (float(k) + 0.5) * dt);
    float r = length(p);
    float dens = exp(-max(r - uR, 0.0) / uScale);
    optical += dens * dt;
    vec3 up = p / r;
    float sunUp = dot(up, uSun);
    float lit = smoothstep(-0.25, 0.3, sunUp);
    // Low sun reddens the light that has crossed more air.
    vec3 tint = mix(vec3(1.0, 0.42, 0.18), vec3(1.0), smoothstep(-0.05, 0.4, sunUp));
    light += dens * dt * lit * tint * exp(-optical * uSkyDensity * 0.6);
  }
  float alpha = 1.0 - exp(-optical * uSkyDensity);
  vec3 col = uAtmo * light / max(optical, 1e-4) * 1.15;
  float cosS = max(dot(rd, uSun), 0.0);
  float glow = pow(cosS, 10.0) * 0.4 + (ground ? 0.0 : smoothstep(0.99985, 0.9999, cosS) * 12.0);
  col += sunColour(dot(normalize(uCam), uSun)) * glow * (light.r / max(optical, 1e-4));
  if (uDaySky > 0.5) {
    vec3 up = normalize(uCam);
    float day = smoothstep(-0.12, 0.3, dot(up, uSun));
    float high = clamp(dot(rd, up), 0.0, 1.0);
    vec3 clear_ = mix(skyLow(), skyHigh(), 1.0 - pow(1.0 - high, 2.6));
    float by = max(cosS, 0.0);
    clear_ += vec3(1.0, 0.86, 0.62) * (pow(by, 6.0) * 0.12 + pow(by, 90.0) * 0.3 + smoothstep(0.9993, 0.9996, by) * 3.0);
    col = mix(col, clear_, day);
    alpha = mix(alpha, 1.0, day);
  }
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  ${OUTPUT}
}
`;

/** A cloud puff: a camera-facing quad on its clump, carried by the wind band of the clump's latitude. */
export const PUFF_VERTEX = /* glsl */ `
attribute vec3 aCentre;
attribute vec3 aOffset;
attribute float aSize;
attribute float aRank;
attribute float aSeed;
attribute vec3 aStyle;
uniform float uCloudTime;
uniform float uRc;
uniform float uZoom;
uniform float uToy;
uniform float uCloudCover;
uniform vec3 uCam;
varying vec2 vUv;
varying vec3 vUp;
varying vec3 vWorld;
varying float vSeed;
varying float vAlpha;
varying float vWisp;
void main() {
  // The same wind rule as windRate() in cloud-puffs.js.
  float lat = asin(clamp(aCentre.y, -1.0, 1.0));
  float a = uCloudTime * -cos(lat * 3.0) * 0.006;
  float ca = cos(a);
  float sa = sin(a);
  vec3 c = vec3(ca * aCentre.x - sa * aCentre.z, aCentre.y, sa * aCentre.x + ca * aCentre.z);
  vec3 east = normalize(vec3(-c.z, 0.0, c.x) + vec3(1e-5, 0.0, 0.0));
  vec3 north = cross(c, east);
  // From orbit the puffs swell, as Spore's oversized cotton-ball clouds do.
  float grow = mix(0.6, 1.0 + 0.55 * uZoom, uToy);
  vec3 world = c * (uRc + aOffset.z * grow) + (east * aOffset.x + north * aOffset.y) * grow;
  float size = aSize * grow;
  vec4 view = viewMatrix * vec4(world, 1.0);
  // Stretched along the wind as it lies on screen, so wisps streak the way the air moves.
  vec2 along = (mat3(viewMatrix) * east).xy;
  float lenAlong = length(along);
  along = lenAlong > 1e-4 ? along / lenAlong : vec2(1.0, 0.0);
  float stretch = mix(1.0, aStyle.x, clamp(lenAlong, 0.0, 1.0));
  view.xy += along * position.x * size * stretch + vec2(-along.y, along.x) * position.y * size;
  gl_Position = projectionMatrix * view;
  vUv = position.xy;
  vUp = c;
  vWorld = world;
  vSeed = aSeed;
  // The cover shows clumps in rank order; a puff the camera is inside fades away.
  vAlpha = aStyle.y * smoothstep(aRank, aRank + 0.08, uCloudCover * 1.25) * smoothstep(size * 1.2, size * 3.0, length(world - uCam));
  vWisp = aStyle.z;
}
`;

/** A puff shaded as a soft ball: lit towards the sun, blue-grey away from it, with a wobbling edge. */
export const PUFF_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uSunView;
varying vec2 vUv;
varying vec3 vUp;
varying vec3 vWorld;
varying float vSeed;
varying float vAlpha;
varying float vWisp;
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0 || vAlpha < 0.004) discard;
  vec3 q = vec3(vUv * 2.1, vSeed * 17.0);
  float wobble = snoise(q) * 0.16 + snoise(q * 2.3 + 4.0) * 0.08;
  float edge = 1.0 - smoothstep(0.1, 1.0, r2 + wobble * (1.0 + vWisp));
  // Wisps are torn: fine noise eats holes and tendrils into their body.
  float torn = snoise(q * 1.8 + 9.0) * 0.55 + snoise(q * 4.1 - 2.0) * 0.3 + snoise(q * 9.0 + 5.0) * 0.15;
  edge *= mix(1.0, smoothstep(-0.35, 0.35, torn + 0.1), vWisp);
  if (edge < 0.01) discard;
  vec3 n = normalize(vec3(vUv * 0.9, sqrt(max(0.0, 1.0 - r2))) + vec3(wobble * 0.6, -wobble * 0.4, 0.0));
  float lit = pow(clamp(dot(n, uSunView) * 0.5 + 0.5, 0.0, 1.0), 1.3);
  float sunUp = dot(vUp, uSun);
  float day = daylight(vUp);
  vec3 sunset = mix(vec3(1.0, 0.72, 0.6), vec3(1.0), smoothstep(0.05, 0.35, sunUp));
  vec3 col = mix(vec3(0.5, 0.56, 0.7) + uAtmo * 0.12, vec3(1.08), lit) * sunset * uCloudColour;
  col = mix((vec3(0.03, 0.035, 0.05) + uAtmo * 0.04) * nightGlow(), col, day);
  vec3 toFrag = vWorld - uCam;
  float dist = length(toFrag);
  float haze = 1.0 - exp(-airPath(uCam, toFrag / dist, dist) * uHaze * 0.5);
  gl_FragColor = vec4(mix(col, hazeColour(vUp), haze), edge * vAlpha);
  ${OUTPUT}
}
`;
