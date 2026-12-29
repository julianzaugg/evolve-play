// @ts-check
// GLSL for plants. Each is an instance of its species' body, stood on the ground along the planet's up,
// bent by the wind (see WIND), and lit as the ground it stands on is, so forests sit in the landscape.
// Levels of detail cross over by dithering: both draw through the change, each in the other's gaps.

import { SURFACE } from "./surface-shader.js";
import { COMMON, MORPH, SUN_SHADOW } from "../planet-shaders.js";

/**
 * The wind at a place on the ground: gusts that run downwind across the land with lulls between them, in
 * weather that freshens and dies away. Its waves are counted in whole turns round the globe (`uGusts`), so
 * they have no seam and none is stretched as time goes on.
 */
export const WIND = /* glsl */ `
// Seconds; how windy this world is (0 airless, 1 home); waves round the globe of fronts, of weather, of ripples.
uniform float uWindClock;
uniform float uWindy;
uniform vec3 uGusts;
// Which way it blows there (east, north), and how hard: 0 still .. 1 a full gust.
vec3 windAt(vec3 up) {
  // The same belts of wind as prevailingWind() in core/climate.js.
  float lat = asin(clamp(up.y, -1.0, 1.0));
  // (At the pole itself there is no longitude to ask for.)
  float lon = abs(up.x) + abs(up.z) > 1e-6 ? atan(up.z, up.x) : 0.0;
  vec2 way = vec2(-cos(lat * 3.0), -0.4 * sin(lat * 6.0));
  float belt = 0.6 + 0.4 * min(1.0, length(way));
  float side = way.x < 0.0 ? -1.0 : 1.0;
  float t = uWindClock;
  // Along the wind and across it, in radians of the fronts' own wave.
  float along = lon * side * uGusts.x;
  float across = lat * uGusts.x;
  // Fronts bend and break up across their width.
  float front = sin(along - t * 0.47 + 1.5 * sin(across * 0.41 + t * 0.05) + 0.8 * sin(across * 1.3 + 2.0));
  float swell = sin(lon * side * uGusts.y - t * 0.17 + 1.2 * sin(across * 0.23 + 1.0));
  float gust = smoothstep(-0.35, 1.25, front * 0.7 + swell * 0.65);
  // Within a gust the air comes in ripples a few strides long.
  float ripple = 0.5 + 0.5 * sin(lon * side * uGusts.z - t * 5.6 + 2.0 * sin(across * 3.1));
  // Weather: minutes of breeze, minutes of near calm.
  float weather = 0.62 + 0.38 * sin(t * 0.043 + lon * 3.0 + 1.1) * cos(t * 0.017 + lat * 5.0);
  float blow = clamp(uWindy * belt * weather * (0.1 + 1.05 * gust * (0.72 + 0.28 * ripple)), 0.0, 1.35);
  // It veers as fronts pass.
  float turn = 0.42 * sin(along * 0.5 - t * 0.21 + across * 0.7);
  way = normalize(way + vec2(1e-4, 0.0));
  float c = cos(turn);
  float s = sin(turn);
  return vec3(c * way.x - s * way.y, s * way.x + c * way.y, blow);
}
`;

/** Most places kept clear of small plants at once (`PlanetView.clear`). */
export const CLEARINGS = 48;

/** Where an instance stands, how much of it shows, and how the wind bends it. Shared by the plant and its shadow. */
const STAND = /* glsl */ `
${MORPH}
${WIND}
attribute vec2 iMorph;
attribute vec4 color;
attribute vec4 sway;
attribute vec4 iPlace;
attribute vec4 iForm;
uniform vec3 uCam;
uniform float uRelief;
uniform float uZoom;
// Distances over which this level of detail comes in, and over which it goes out.
uniform vec4 uBand;
// Distances over which the plant shrinks away for good.
uniform vec2 uGone;
// How far trees are drawn one by one just now (see treeReach), and whether this is a tree.
uniform float uReach;
uniform float uTree;
uniform float uNook;
// Ground kept clear of small plants: each a unit direction and a radius, world units.
uniform vec4 uCleared[${CLEARINGS}];
uniform int uClearings;
uniform sampler2D uWorn;
uniform float uWornOn;
uniform vec3 uWornAt;
uniform vec3 uWornEast;
uniform vec3 uWornNorth;
varying float vShow;
// How much of the plant to draw for the camera's being in it: 1 all.
varying float vClear;
// How hard the wind blows on it.
varying float vBlow;

// The plant's vertex in the world, and its normal.
vec3 stand(vec3 local, vec3 normalIn, out vec3 normalOut, out vec3 upOut) {
  vec3 up = normalize(iPlace.xyz);
  // The ground under it, eased as the chunk's own is.
  float rise = iMorph.x * eased(distance(iPlace.xyz, uCam), iMorph.y);
  vec3 foot = iPlace.xyz + up * (rise + (iPlace.w + rise) * (uRelief - 1.0));
  float dist = distance(foot, uCam);
  // Each plant changes over within a short stretch of its own somewhere in the band, so only a few are
  // changing at a time.
  float mine = fract(iForm.w * 13.0) * 0.8;
  float in0 = uBand.y > 0.0 ? clamp(((dist - uBand.x) / (uBand.y - uBand.x) - mine) * 5.0, 0.0, 1.0) : 1.0;
  float out0 = 1.0 - clamp(((dist - uBand.z) / (uBand.w - uBand.z) - mine) * 5.0, 0.0, 1.0);
  // Coming in is counted from 1 upward and going out from 1 downward, so the two cover each other's gaps.
  vShow = in0 < 1.0 ? -in0 : out0;
  // The camera passes through a crown, not into its hollow: as it nears the crown the whole plant thins away.
  float high = floor(iForm.z) * 0.125;
  float wide = fract(iForm.z) * 32.0;
  vec3 off = uCam - foot;
  float along0 = clamp(dot(off, up), high * 0.45, high);
  vClear = high > 1.2 ? smoothstep(wide * 0.85 + 0.4, wide * 1.35 + 1.6, distance(off, up * along0)) : 1.0;
  // But not when what is looked at hides in it: then its leaves are the point.
  vClear = max(vClear, uNook);
  // Each goes at a distance of its own, so no edge sweeps across the land.
  float far = dist * (0.86 + 0.28 * iForm.w) / mix(1.0, uReach, uTree);
  float grown = 1.0 - smoothstep(uGone.x, uGone.y, far);
  if (uTree < 0.5) {
    // Nothing grows where people live and work, nor leans far into it.
    float span = length(foot);
    for (int k = 0; k < ${CLEARINGS}; k++) {
      if (k >= uClearings) break;
      if (distance(up, uCleared[k].xyz) * span < uCleared[k].w + min(1.6, wide * 0.7)) grown = 0.0;
    }
    // Nor in a street.
    if (uWornOn > 0.5) {
      vec2 at = vec2(dot(up - uWornAt, uWornEast), dot(up - uWornAt, uWornNorth));
      if (max(abs(at.x), abs(at.y)) < 0.5 && texture2D(uWorn, at + 0.5).b > 0.44) grown = 0.0;
    }
  }
  if (in0 <= 0.0 || out0 <= 0.0 || grown <= 0.0) {
    normalOut = up;
    upOut = up;
    return vec3(0.0) / 0.0;
  }
  // From high up plants are drawn bigger than life, as the relief is.
  float size = iForm.x * grown * (1.0 + 0.7 * uZoom);
  float c = cos(iForm.y);
  float s = sin(iForm.y);
  vec3 p = vec3(c * local.x - s * local.z, local.y, s * local.x + c * local.z) * size;
  vec3 n = vec3(c * normalIn.x - s * normalIn.z, normalIn.y, s * normalIn.x + c * normalIn.z);
  // Felled: it goes over about its foot, whole. A width below nothing says so, how far over and which way (packLean).
  if (iMorph.y < 0.0) {
    float over0 = fract(-iMorph.y) * 1.6;
    float way = floor(-iMorph.y) * 0.09817477;
    vec2 to = vec2(cos(way), sin(way));
    vec2 lean = vec2(cos(over0), sin(over0));
    // Out along the way it falls, in the plant's own flat frame: x east and z south.
    float o = dot(p.xz, to);
    p = vec3(p.xz - to * o, 0.0).xzy + vec3(to.x, 0.0, to.y) * (o * lean.x + p.y * lean.y) + vec3(0.0, p.y * lean.x - o * lean.y, 0.0);
    float q = dot(n.xz, to);
    n = vec3(n.xz - to * q, 0.0).xzy + vec3(to.x, 0.0, to.y) * (q * lean.x + n.y * lean.y) + vec3(0.0, n.y * lean.x - q * lean.y, 0.0);
  }
  vec3 east = normalize(vec3(-up.z, 0.0, up.x) + vec3(1e-5, 0.0, 0.0));
  vec3 north = cross(up, east);
  vec3 wind = windAt(up);
  float blow = wind.z;
  vBlow = blow;
  float t = uWindClock;
  // Each plant swings at its own pace, a young one quicker; how far depends on the gust, so in a lull it
  // comes to rest.
  float own = iForm.w * 40.0;
  float pace = sway.w * (1.12 - 0.12 * iForm.x);
  float swing = 0.62 * sin(t * pace + own) + 0.38 * sin(t * pace * 0.61 + own * 1.7);
  // A blade's tip shakes; a bough of leaves stirs whole.
  float tip = sway.y < 0.3 ? sway.y * 3.57 : 0.0;
  float stir = sin(t * pace * (1.9 + 0.9 * tip) + own + sway.z);
  float bend = iMorph.y < 0.0 ? 0.0 : sway.x * size;
  float down = bend * blow * (0.8 * blow + 0.24 * swing + (0.1 + 0.14 * tip) * stir);
  float over = bend * blow * (0.14 * sin(t * pace * 0.83 + own * 2.1) + (0.08 + 0.12 * tip) * sin(t * pace * 1.57 + own + sway.z * 1.7));
  p.xz += wind.xy * down + vec2(-wind.y, wind.x) * over;
  // Bending keeps its length: what leans over comes down.
  float went = down * down + over * over;
  p.y -= went / (2.0 * max(abs(p.y), sqrt(went) + 1e-4));
  normalOut = normalize(east * n.x + up * n.y - north * n.z);
  upOut = up;
  return foot + east * p.x + up * p.y - north * p.z;
}
`;

/** A pattern of thresholds in screen space for fading by whole pixels. */
const DITHER = /* glsl */ `
varying float vShow;
varying float vClear;
void dither(float dist) {
  // And whatever is right against the lens.
  float clear = min(vClear, smoothstep(0.7, 1.9, dist));
  if (abs(vShow) >= 1.0 && clear >= 1.0) return;
  float t = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (t > clear) discard;
  if (vShow < 0.0 ? t > -vShow : 1.0 - t > vShow) discard;
}
`;

export const PLANT_VERTEX = /* glsl */ `
${STAND}
attribute vec4 skin;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColour;
varying vec3 vUp;
varying float vLeaf;
varying float vGlow;
varying vec3 vBody;
varying vec4 vSkin;
varying float vOwn;
void main() {
  vSkin = skin;
  vOwn = iForm.w;
  // Its own space, for the texture to keep still on it as it sways.
  vBody = position * iForm.x + iForm.w * 50.0;
  vec3 w = stand(position, normal, vNormal, vUp);
  vWorld = w;
  // No two quite alike: a little warmer or darker each.
  float warm = fract(iForm.w * 57.0) - 0.5;
  vColour = color.rgb * (0.92 + 0.16 * iForm.w) * vec3(1.0 + 0.14 * warm, 1.0, 1.0 - 0.1 * warm);
  // Leaves turn their pale sides up as a gust goes over: it can be seen crossing the land.
  vColour *= 1.0 + 0.2 * smoothstep(0.25, 1.0, vBlow) * min(1.0, sway.y * 3.0);
  vLeaf = sway.y;
  vGlow = color.a;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

/** Light on a plant or a grove, given its colour. */
const PLANT_LIGHT = /* glsl */ `
vec3 plantLight(vec3 albedo, vec3 n, vec3 up, vec3 at, float leaf, float gloss) {
  float sunUp = dot(up, uSun);
  float day = daylight(up);
  float ndl = dot(n, uSun);
  // Clay takes the light softly round its turn.
  float diffuse = clamp((ndl + 0.3) / 1.3, 0.0, 1.0);
  float seen = mix(1.0, sunVisible(at, n), 0.8);
  vec3 toSun = normalize(at + uSun * max(uRc - length(at), 0.0));
  float shade = 1.0 - cloudShadow(toSun) * 0.55;
  vec3 V = normalize(uCam - at);
  // Sun through the leaves, seen from the far side.
  float through = leaf * pow(max(dot(-V, uSun), 0.0), 3.0) * 0.55;
  vec3 sun = sunColour(sunUp) * day * shade * seen;
  vec3 sky = uAtmo * (0.03 + 0.26 * day) * (0.55 + 0.45 * dot(n, up));
  // Light thrown back up by the ground.
  vec3 ground = vec3(0.10, 0.085, 0.05) * day * (0.5 - 0.5 * dot(n, up));
  float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.10 * day;
  return albedo * (sun * (diffuse * 1.18 + through) + sky + ground + 0.012) + uAtmo * rim * albedo
    // A soft sheen on what is waxy or fleshy.
    + sun * gloss * pow(max(dot(n, normalize(uSun + V)), 0.0), 14.0) * step(0.0, ndl);
}
`;

export const PLANT_FRAGMENT = /* glsl */ `
${COMMON}
${SUN_SHADOW}
${PLANT_LIGHT}
${DITHER}
${SURFACE}
uniform float uSnowed;
uniform float uParched;
uniform float uMeadow;
varying vec3 vNormal;
varying vec3 vColour;
varying vec3 vUp;
varying float vLeaf;
varying float vGlow;
void main() {
  vec3 toFrag = vWorld - uCam;
  float dist = length(toFrag);
  dither(dist);
  vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 up = normalize(vUp);
  vec3 albedo = pow(vColour, vec3(2.2));
  float gloss = 0.0;
  surface(albedo, n, gloss, up, dist);
  float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  albedo = max(mix(vec3(luma), albedo, mix(1.0, 1.25, uZoom)), 0.0);
  if (uMeadow > 0.0) {
    float leafy = clamp((albedo.g - max(albedo.r * 0.95, albedo.b)) * 14.0, 0.0, 1.0);
    albedo = mix(albedo, albedo * vec3(1.6, 1.4, 1.1) + vec3(0.012, 0.018, 0.0), leafy * uMeadow);
  }
  // Leaves go to straw when the rains fail, some plants sooner than others.
  if (uParched > 0.0) {
    float leafy = clamp((albedo.g - max(albedo.r, albedo.b)) * 9.0, 0.0, 1.0);
    albedo = mix(albedo, dot(albedo, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.6, 1.16, 0.5), leafy * uParched * 0.62);
  }
  // Snow on whatever faces the sky.
  albedo = mix(albedo, vec3(0.38, 0.42, 0.49), uSnowed * smoothstep(0.25, 0.75, dot(n, up)) * 0.8);
  vec3 lit = plantLight(albedo, n, up, vWorld, vLeaf, gloss);
  // Living light, brightest where it faces the eye; by day the sun drowns it.
  lit += albedo * vGlow * (0.12 + 1.5 * (1.0 - daylight(up))) * (0.55 + 0.45 * abs(dot(n, toFrag / dist)));
  float haze = 1.0 - exp(-airPath(uCam, toFrag / dist, dist) * uHaze);
  gl_FragColor = vec4(mix(lit, hazeColour(up), haze), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The plant as the sun sees it, for its shadow. */
export const PLANT_DEPTH_VERTEX = /* glsl */ `
${STAND}
void main() {
  vec3 n;
  vec3 up;
  vec3 w = stand(position, normal, n, up);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;
export const PLANT_DEPTH_FRAGMENT = /* glsl */ `
varying float vShow;
void main() {
  // Through a change of detail the fuller of the two casts the shadow.
  if (abs(vShow) < 0.5) discard;
  gl_FragColor = vec4(1.0);
}
`;

export const CLUMP_VERTEX = /* glsl */ `
${MORPH}
attribute vec2 iMorph;
attribute vec3 color;
attribute vec4 iPlace;
attribute vec3 iForm;
attribute vec3 iColour;
uniform vec3 uCam;
uniform float uRelief;
uniform float uZoom;
uniform vec4 uBand;
uniform float uReach;
uniform float uNearGrove;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColour;
varying vec3 vUp;
void main() {
  vec3 up = normalize(iPlace.xyz);
  // The ground under it, eased as the chunk's own is.
  float rise = iMorph.x * eased(distance(iPlace.xyz, uCam), iMorph.y);
  vec3 foot = iPlace.xyz + up * (rise + (iPlace.w + rise) * (uRelief - 1.0));
  float dist = distance(foot, uCam) * (0.92 + 0.16 * iForm.z);
  // Groves swell out of the ground as the trees they stand for sink into it.
  float grown = smoothstep(uBand.x, uBand.y, dist / mix(1.0, uReach, uNearGrove)) * (uBand.w > 0.0 ? 1.0 - smoothstep(uBand.z, uBand.w, dist) : 1.0);
  vUp = up;
  vNormal = up;
  vColour = vec3(0.0);
  vWorld = foot;
  if (grown <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float a = iForm.z * 6.2831853;
  float c = cos(a);
  float s = sin(a);
  vec3 east = normalize(vec3(-up.z, 0.0, up.x) + vec3(1e-5, 0.0, 0.0));
  vec3 north = cross(up, east);
  float wide = iForm.x * mix(0.55, 1.0, grown);
  float tall = iForm.y * (1.0 + 1.5 * uZoom) * grown;
  vec3 p = vec3(c * position.x - s * position.z, position.y, s * position.x + c * position.z) * vec3(wide, tall, wide);
  vec3 n = normalize(vec3(c * normal.x - s * normal.z, normal.y, s * normal.x + c * normal.z) / vec3(wide, tall, wide));
  vWorld = foot + east * p.x + up * p.y - north * p.z;
  vNormal = normalize(east * n.x + up * n.y - north * n.z);
  vColour = iColour * color.r * (0.88 + 0.24 * fract(iForm.z * 7.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

export const CLUMP_FRAGMENT = /* glsl */ `
${COMMON}
${SUN_SHADOW}
${PLANT_LIGHT}
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColour;
varying vec3 vUp;
void main() {
  vec3 up = normalize(vUp);
  float luma = dot(vColour, vec3(0.2126, 0.7152, 0.0722));
  vec3 albedo = max(mix(vec3(luma), vColour, mix(1.0, 1.25, uZoom)), 0.0);
  vec3 lit = plantLight(albedo, normalize(vNormal), up, vWorld, 0.3, 0.0);
  vec3 toFrag = vWorld - uCam;
  float dist = length(toFrag);
  float haze = 1.0 - exp(-airPath(uCam, toFrag / dist, dist) * uHaze);
  gl_FragColor = vec4(mix(lit, hazeColour(up), haze), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
