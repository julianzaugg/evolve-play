// @ts-check
// How built things look: one material for every painted surface, so a whole ship or a whole street is one mesh.
// Each vertex says its two colours, which finish it has (src/core/build/finishes.js), and where it is on its own
// piece and which way that faces; the shader does the rest, so panels, rivets and stripes are sharp at any distance and need no images.
// Metal reflects a made-up studio rather than the scene, which works in every view and costs nothing.

import * as THREE from "three";
import { SEA_LIGHT } from "./caustics.js";

/** Surfaces that are not the painter's to choose, numbered after the finishes. */
export const TRIM = Object.freeze({ steel: 20, dark: 21, glow: 22, rubber: 23 });

const VERTEX_HEAD = /* glsl */ `
attribute vec3 second; attribute float finish; attribute vec3 own; attribute vec3 bent;
varying vec3 vSecond; varying float vFinish; varying vec3 vOwn; varying vec3 vBent; varying vec3 vPlace; varying float vUp;`;

const VERTEX_PLACE = /* glsl */ `
{
  vec4 here = vec4(transformed, 1.0); vec3 up = normal;
  #ifdef USE_INSTANCING
  here = instanceMatrix * here; up = mat3(instanceMatrix) * up;
  #endif
  vPlace = (modelMatrix * here).xyz; vUp = normalize(mat3(modelMatrix) * up).y;
}`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vSecond; varying float vFinish; varying vec3 vOwn; varying vec3 vBent; varying vec3 vPlace; varying float vUp;
uniform float uStudio; uniform float uDull; uniform float uClay; uniform vec2 uSea;
${SEA_LIGHT}
float bHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bHash(i), bHash(i + vec3(1, 0, 0)), f.x), mix(bHash(i + vec3(0, 1, 0)), bHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(bHash(i + vec3(0, 0, 1)), bHash(i + vec3(1, 0, 1)), f.x), mix(bHash(i + vec3(0, 1, 1)), bHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// The two ways across the face this point lies on.
vec2 bFace(vec3 p, vec3 n) { vec3 a = abs(n); return a.y > a.x && a.y > a.z ? p.xz : a.z > a.x ? p.xy : p.zy; }
// How near a line of a grid, 1 on it; as thin as a pixel allows.
float bLine(float x, float wide) { float d = abs(fract(x + 0.5) - 0.5); float w = max(fwidth(x), 1e-5); return (1.0 - smoothstep(wide, wide + w * 1.2, d)) * clamp(0.5 / (w * 6.0), 0.0, 1.0); }
// Along and up a wall or a slope, however it bends: courses keep level and boards run the way water does.
vec2 bWall(vec3 p, vec3 n) {
  float f = length(n.xz);
  if (f < 0.12) return p.xz;
  vec2 h = n.xz / f;
  return vec2(dot(p.xz, vec2(-h.y, h.x)) + dot(p.xz, h) * atan(h.y, h.x), p.y / max(0.25, f));
}
float bEdge(float x) { float w = max(fwidth(x), 1e-5); return smoothstep(-w, w, x); }
vec3 bStudio(vec3 r, float rough) {
  // A dark room with a pale ceiling light, a bright band at the horizon and a warm floor.
  float s = 0.06 + rough * 0.55;
  float up = smoothstep(-s, s, r.y);
  vec3 c = mix(vec3(0.16, 0.14, 0.13), vec3(0.34, 0.42, 0.52), up);
  c += vec3(0.85, 0.92, 1.0) * smoothstep(0.55 - s, 0.8 + s, r.y) * 0.9;
  c += vec3(1.0, 0.97, 0.9) * (1.0 - smoothstep(0.0, 0.1 + s, abs(r.y - 0.12))) * 0.42;
  c -= vec3(0.10) * (1.0 - smoothstep(0.0, 0.12 + s, abs(r.y + 0.16)));
  c += vec3(1.0, 0.95, 0.85) * smoothstep(0.86 - s * 0.4, 0.98, dot(r, normalize(vec3(0.6, 0.55, 0.58)))) * (1.6 - rough);
  return max(c, 0.0);
}`;

const FRAGMENT_PAINT = /* glsl */ `
#include <color_fragment>
float bRough = 0.55; float bMetal = 0.0; float bGlow = 0.0;
{
  vec3 p = vOwn;
  vec3 n = normalize(cross(dFdx(vOwn), dFdy(vOwn)));
  vec3 main = diffuseColor.rgb;
  int f = int(vFinish + 0.5);
  float cut = 0.0;
  // Which way the wall faces as it curves, not facet by facet: what is laid in courses follows it.
  vec3 w = normalize(vBent);
  // Twice as long on a solid with flat faces: there it is the face itself, turned to the nearer of its two ways.
  if (dot(vBent, vBent) > 2.0) w = abs(n.x) > abs(n.z) ? normalize(vec3(n.x, n.y, 0.0)) : normalize(vec3(0.0, n.y, n.z));
  if (f == 1) { bRough = 0.16; bMetal = 0.06; }
  else if (f == 2) { float g = bNoise(vec3(p.x * 6.0, p.yz * 90.0)); bRough = 0.24 + 0.14 * g; bMetal = 0.95; main *= 0.92 + 0.12 * g; }
  else if (f == 3) {
    vec2 q = bFace(p, n) * vec2(3.0, 4.4); q.x += 0.5 * floor(q.y + 0.5);
    float tone = bHash(vec3(floor(q + 0.5), 3.0));
    cut = max(bLine(q.x + 0.5, 0.012), bLine(q.y + 0.5, 0.016)); main *= 0.93 + 0.13 * tone; bRough = 0.36 + 0.14 * tone; bMetal = 0.25;
  } else if (f == 4) {
    vec2 q = bFace(p, n) * vec2(2.4, 3.2); q.y += 0.5 * floor(q.x + 0.5);
    float tone = bHash(vec3(floor(q + 0.5), 7.0));
    cut = max(bLine(q.x + 0.5, 0.02), bLine(q.y + 0.5, 0.026));
    vec2 cell = abs(fract(q + 0.5) - 0.5); vec2 rv = (cell - vec2(0.4, 0.38)) / vec2(2.4, 3.2);
    float wide = fwidth(q.x) / 2.4; cut = max(cut, (1.0 - smoothstep(0.012, 0.012 + wide * 1.4, length(rv))) * 0.75 * clamp(0.012 / max(wide, 1e-5), 0.0, 1.0));
    main *= 0.86 + 0.2 * tone; bRough = 0.4 + 0.15 * tone; bMetal = 0.55;
  } else if (f == 5) {
    float a = bNoise(p * 5.0) * 0.6 + bNoise(p * 17.0) * 0.4; float bare = smoothstep(0.56, 0.6, a + 0.05 * bNoise(p * 60.0));
    main = mix(main * (0.86 + 0.22 * bNoise(p * 9.0)), vec3(0.36, 0.37, 0.39), bare); bMetal = 0.85 * bare; bRough = mix(0.62, 0.34, bare);
  } else if (f == 6) { main = mix(vSecond, main, bEdge(p.y + 0.02)); bRough = 0.3; bMetal = 0.08; }
  else if (f == 7) {
    float s = max(bEdge(0.055 - abs(p.z)), bEdge(0.018 - abs(abs(p.z) - 0.1))); main = mix(main, vSecond, s); bRough = 0.24; bMetal = 0.06;
  } else if (f == 8) { float s = abs(fract(p.x * 1.6 + 0.25) - 0.5) - 0.32; main = mix(main, vSecond, bEdge(s / 1.6)); bRough = 0.32; bMetal = 0.06; }
  else if (f == 9) {
    float a = bNoise(p * 3.6) * 0.65 + bNoise(p * 8.0 + 9.0) * 0.35; float b = bNoise(p * 3.2 + 31.0) * 0.65 + bNoise(p * 7.0 + 5.0) * 0.35;
    main = mix(main, vSecond, bEdge(a - 0.53)); main = mix(main, main * 0.55, bEdge(b - 0.6)); bRough = 0.75;
  } else if (f == 10) {
    vec2 q = bFace(p, n) * vec2(8.0, 8.0); vec2 c = vec2(q.x, q.y); float row = floor(c.y); c.x += 0.5 * mod(row, 2.0); vec2 k = fract(c) - 0.5;
    float d = length(vec2(k.x, k.y - 0.5)); float a = smoothstep(0.35, 0.72, d);
    main = mix(main, vSecond, a * 0.8 * clamp(0.25 / fwidth(q.x), 0.0, 1.0)); bRough = 0.28 + 0.2 * a; bMetal = 0.2;
  } else if (f == 11) { vec2 q = bFace(p, n); float s = abs(fract((q.x + q.y) * 2.6) - 0.5) - 0.25; main = mix(main, vSecond, bEdge(s / 2.6)); bRough = 0.45; }
  else if (f == 12) {
    // Thatch: straws down the slope in courses, each course's lower edge in shade.
    vec2 q = bWall(p, w); float row = q.y * 2.1 + 0.16 * bNoise(vec3(q.x * 3.0, 1.0, q.y)); float c = fract(row);
    float straw = bNoise(vec3(q.x * 34.0, floor(row) * 7.0, q.y * 3.0)); float tuft = bNoise(vec3(q.x * 7.0, floor(row) * 3.0, 2.0));
    main *= (0.66 + 0.34 * straw) * (0.86 + 0.22 * tuft) * mix(0.62, 1.08, smoothstep(0.0, 0.32, c)); bRough = 0.96;
  } else if (f == 13) {
    vec2 q = bWall(p, w) * vec2(4.6, 1.0); float k = floor(q.x); float tone = bHash(vec3(k, 5.0, 1.0));
    float grain = bNoise(vec3(q.x * 9.0, q.y * 1.6 + tone * 9.0, tone * 20.0));
    main *= (0.8 + 0.26 * tone) * (0.86 + 0.2 * grain); cut = max(bLine(q.x, 0.035), 0.6 * bLine(q.y * 0.42 + tone, 0.006)); bRough = 0.82;
  } else if (f == 14) {
    vec2 q = bWall(p, w) * vec2(1.0, 4.4); float k = floor(q.y); float r = sin(fract(q.y) * 3.14159); float tone = bHash(vec3(k, 2.0, 8.0));
    main *= (0.5 + 0.56 * sqrt(max(r, 0.0))) * (0.86 + 0.2 * tone) * (0.9 + 0.16 * bNoise(vec3(q.x * 2.2 + tone * 7.0, q.y * 9.0, 3.0))); cut = 0.7 * bLine(q.y, 0.05); bRough = 0.88;
  } else if (f == 15) {
    vec2 q = bWall(p, w) * vec2(2.3, 3.6); q += 0.13 * vec2(bNoise(vec3(q * 1.7, 4.0)), bNoise(vec3(q * 1.7, 9.0))) - 0.065;
    float row = floor(q.y); q.x = q.x * (0.8 + 0.4 * bHash(vec3(row, 1.0, 6.0))) + 5.0 * bHash(vec3(row, 3.0, 2.0));
    float tone = bHash(vec3(floor(q.x), row, 4.0)); vec2 e = abs(fract(q) - 0.5); float edge = max(e.x, e.y);
    main *= (0.76 + 0.34 * tone) * (0.92 + 0.12 * bNoise(p * 14.0)); cut = smoothstep(0.42, 0.48, edge) * clamp(0.3 / fwidth(q.y), 0.0, 1.0); bRough = 0.9;
  } else if (f == 16) {
    vec2 q = bWall(p, w) * vec2(3.4, 7.6); q.x += 0.5 * mod(floor(q.y), 2.0); float tone = bHash(vec3(floor(q), 2.0));
    vec2 e = abs(fract(q) - 0.5); float gap = max(smoothstep(0.45, 0.48, e.x), smoothstep(0.4, 0.46, e.y)) * clamp(0.3 / fwidth(q.y), 0.0, 1.0);
    main = mix(main * (0.8 + 0.3 * tone), mix(main, vec3(0.62, 0.58, 0.52), 0.6), gap); bRough = 0.85;
  } else if (f == 17) {
    // Tiles: round-ended, each course half a tile along.
    vec2 q = bWall(p, w) * vec2(4.4, 4.0); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = fract(q); float tone = bHash(vec3(floor(q), 5.0));
    float lip = 0.26 * (1.0 - sqrt(max(0.0, 1.0 - 4.0 * (c.x - 0.5) * (c.x - 0.5)))); float far = clamp(0.22 / fwidth(q.y), 0.0, 1.0);
    float shade = smoothstep(lip, lip + 0.16, c.y); main *= mix(1.0, (0.8 + 0.3 * tone) * mix(0.5, 1.06, shade), far); bRough = 0.6;
  } else if (f == 18) {
    vec2 q = bWall(p, w); float seam = q.x * 0.72 + 0.1 * bNoise(vec3(q.y * 1.4, 2.0, floor(q.x * 0.72))); float tone = bHash(vec3(floor(seam), 1.0, 1.0));
    float stitch = bLine(seam, 0.02) * step(0.45, fract(q.y * 7.0)); main *= (0.84 + 0.2 * tone) * (0.86 + 0.2 * bNoise(vec3(q * 2.2, tone * 9.0)) + 0.08 * bNoise(vec3(q * 12.0, 3.0)));
    cut = max(0.55 * stitch, 0.28 * bLine(seam, 0.008)); bRough = 0.78;
  } else if (f == 19) {
    float a = bNoise(p * 2.4) * 0.6 + bNoise(p * 7.0) * 0.4; vec2 q = bWall(p, w);
    main *= (0.84 + 0.24 * a) * (0.95 + 0.1 * bNoise(vec3(q.x * 5.0, q.y * 26.0, 1.0))); bRough = 0.96;
  }
  else if (f == 24) {
    // Turf: blades, tufts and a flower here and there.
    vec2 q = bWall(p, w); float blade = bNoise(vec3(q.x * 30.0, q.y * 9.0, p.z * 9.0)); float tuft = bNoise(p * 5.0) * 0.6 + bNoise(p * 13.0) * 0.4;
    main = mix(main * 0.62, mix(main, vSecond, 0.35) * 1.18, clamp(0.55 * tuft + 0.5 * blade, 0.0, 1.0)); bRough = 0.98;
  } else if (f == 25) {
    // Woven sticks: over one upright and under the next, turn about.
    vec2 q = bWall(p, w) * vec2(3.2, 13.0); float row = floor(q.y); float over = cos((q.x + mod(row, 2.0)) * 3.14159); float r = sqrt(max(sin(fract(q.y) * 3.14159), 0.0)); float far = clamp(0.4 / fwidth(q.y), 0.0, 1.0);
    main *= mix(0.86, (0.5 + 0.5 * r) * (0.82 + 0.26 * over) * (0.86 + 0.26 * bHash(vec3(row, floor(q.x * 0.5), 2.0))), far); bRough = 0.92;
  } else if (f == 26) {
    // Plaster between dark beams, with a brace in every other bay.
    vec2 q = bWall(p, w); vec2 g = q * vec2(1.35, 1.0) + vec2(0.5, 0.0); vec2 c = fract(g); vec2 cell = floor(g); float beam = max(bEdge(0.055 - min(c.x, 1.0 - c.x)), bEdge(0.05 - min(c.y, 1.0 - c.y)));
    float way = mod(cell.x + cell.y, 2.0) < 0.5 ? c.x : 1.0 - c.x; if (mod(cell.x, 3.0) > 0.5) beam = max(beam, bEdge(0.05 - abs(way - c.y) * 0.72));
    if (abs(n.y) > 0.7) beam = 0.0;
    main = mix(main * (0.92 + 0.12 * bNoise(p * 4.0)), vec3(0.2, 0.115, 0.06) * (0.8 + 0.4 * bNoise(vec3(q * vec2(9.0, 9.0), 2.0))), beam); bRough = 0.86;
  } else if (f == 27) {
    vec2 q = bWall(p, w) * vec2(1.5, 2.9); q.x += 0.5 * mod(floor(q.y), 2.0); float tone = bHash(vec3(floor(q), 6.0)); float far = clamp(0.4 / fwidth(q.y), 0.0, 1.0);
    main *= (0.9 + 0.14 * tone * far) * (0.95 + 0.08 * bNoise(p * 16.0)); cut = 0.62 * max(bLine(q.x, 0.012), bLine(q.y, 0.022)); bRough = 0.72;
  } else if (f == 28) {
    vec2 q = bWall(p, w) * vec2(4.4, 5.6); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = fract(q); float tone = bHash(vec3(floor(q), 4.0)); float far = clamp(0.3 / fwidth(q.y), 0.0, 1.0);
    main *= mix(1.0, (0.76 + 0.42 * tone) * mix(0.55, 1.05, smoothstep(0.0, 0.16, c.y)), far); cut = 0.7 * bLine(q.x, 0.02) * far; bRough = 0.42;
  } else if (f == 29) {
    vec2 q = bWall(p, w); float r = sin(q.x * 34.0); float far = clamp(0.06 / fwidth(q.x), 0.0, 1.0); float rust = smoothstep(0.56, 0.72, bNoise(p * vec3(2.2, 1.3, 2.2) + 4.0) * 0.7 + bNoise(p * 9.0) * 0.3);
    main = mix(main, vec3(0.36, 0.17, 0.08), 0.65 * rust) * (1.0 + 0.2 * r * far); cut = 0.6 * bLine(q.y * 0.7, 0.008); bRough = mix(0.42, 0.8, rust); bMetal = 0.35 * (1.0 - rust);
  } else if (f == 30) {
    vec2 q = bWall(p, w); vec2 g = q * vec2(0.62, 1.0); float grain = bNoise(vec3(q * vec2(2.0, 5.0), 3.0)); vec2 hole = (abs(fract(g) - 0.5) - vec2(0.27, 0.24)) / vec2(0.62, 1.0);
    main *= (0.91 + 0.1 * grain) * (0.96 + 0.07 * bNoise(p * 22.0)); cut = max(0.42 * max(bLine(g.x, 0.005), bLine(g.y, 0.008)), 0.5 * (1.0 - smoothstep(0.018, 0.032, length(hole))) * clamp(0.02 / fwidth(q.x), 0.0, 1.0)); bRough = 0.8;
  } else if (f == 31) {
    // A wall of glass: sky in some panes and a lit room behind others.
    vec2 q = bWall(p, w) * vec2(2.5, 1.55); vec2 id = floor(q); float tone = bHash(vec3(id, 7.0)); float room = bHash(vec3(id.x * 0.7, id.y, 11.0)); float far = clamp(0.35 / fwidth(q.x), 0.0, 1.0);
    float bar = max(bEdge(0.035 - min(fract(q.x), 1.0 - fract(q.x))), bEdge(0.075 - min(fract(q.y), 1.0 - fract(q.y)))); if (abs(n.y) > 0.9) bar = 0.5 * bar;
    main *= mix(1.0, 0.74 + 0.5 * tone, far); bRough = 0.12; bMetal = 0.55; float lit = step(0.84, room) * (1.0 - bar) * far; main = mix(main, vec3(0.86, 0.5, 0.16), lit); bGlow = 0.42 * lit;
    main = mix(main, vSecond * 0.75, bar * mix(0.35, 1.0, far)); bRough = mix(bRough, 0.5, max(bar, lit)); bMetal *= 1.0 - max(bar, lit);
  } else if (f == 32) {
    vec2 q = bWall(p, w) * vec2(1.5, 1.5); vec2 c = q * 4.0; float far = clamp(0.3 / fwidth(c.x), 0.0, 1.0); float bar = max(bEdge(0.025 - min(fract(q.x), 1.0 - fract(q.x))), bEdge(0.025 - min(fract(q.y), 1.0 - fract(q.y))));
    main = vec3(0.03, 0.075, 0.2) * (0.85 + 0.35 * bHash(vec3(floor(c), 3.0)) * far); main = mix(main, vec3(0.45, 0.55, 0.68), 0.5 * far * max(bLine(c.x, 0.02), bLine(c.y, 0.02))); main = mix(main, vec3(0.75, 0.78, 0.8), bar); bRough = 0.14; bMetal = 0.4 * (1.0 - bar);
  }
  else if (f == 33) {
    // Sheets the height of a storey, a hair apart.
    vec2 q = bWall(p, w) * vec2(0.8, 1.1); float tone = bHash(vec3(floor(q), 8.0));
    main *= 0.95 + 0.07 * tone; cut = 0.55 * max(bLine(q.x, 0.006), bLine(q.y, 0.008)); bRough = 0.4 + 0.08 * tone; bMetal = 0.08;
  }
  else if (f == 34) {
    // Coral: rounded polyps packed close, each with its mouth, over slow folds.
    vec2 q = bWall(p, w) * 5.2; vec2 id = floor(q); float d = 9.0; float tone = 0.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 c = id + vec2(float(i), float(j)); vec2 at = c + 0.5 + 0.36 * (vec2(bHash(vec3(c, 1.0)), bHash(vec3(c, 5.0))) * 2.0 - 1.0); float e = length(q - at); if (e < d) { d = e; tone = bHash(vec3(c, 9.0)); } }
    float far = clamp(0.3 / fwidth(q.x), 0.0, 1.0); float fold = bNoise(p * 1.7);
    main = mix(main, vSecond, 0.3 * smoothstep(0.45, 0.8, fold)) * (0.82 + 0.26 * fold);
    main *= mix(1.0, (0.86 + 0.24 * tone) * mix(1.12, 0.62, smoothstep(0.22, 0.62, d)) * mix(0.55, 1.0, smoothstep(0.07, 0.15, d)), far); bRough = 0.85;
  } else if (f == 35) {
    // Mother-of-pearl: growth lines, and a colour that turns with the eye.
    float a = bNoise(p * 1.3) * 0.7 + bNoise(p * 3.1) * 0.3; float grow = abs(fract(a * 7.0) - 0.5) * 2.0;
    float turn = dot(normalize(vViewPosition), normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))));
    vec3 sheen = 0.5 + 0.5 * cos(6.28318 * (abs(turn) * 1.1 + a * 1.4 + vec3(0.0, 0.33, 0.67)));
    main = mix(main, main * 0.62 + 0.5 * sheen * (0.35 + 0.65 * main), 0.4) * (0.93 + 0.09 * grow); bRough = 0.2; bMetal = 0.12;
  } else if (f == 36) {
    // Blades of weed woven over and under each other, each with a pale rib.
    vec2 q = bWall(p, w) * vec2(3.4, 3.4); q = vec2(q.x + q.y, q.x - q.y) * 0.72; vec2 id = floor(q); vec2 c = fract(q) - 0.5; bool over = mod(id.x + id.y, 2.0) < 0.5; float across = over ? c.x : c.y; float along = over ? c.y : c.x;
    float far = clamp(0.35 / fwidth(q.x), 0.0, 1.0); float tone = bHash(vec3(over ? id.x : id.y, over ? 1.0 : 2.0, 3.0));
    float blade = (1.0 - 0.55 * smoothstep(0.34, 0.5, abs(across))) * (0.7 + 0.42 * cos(along * 3.14159)); float rib = 1.0 - smoothstep(0.02, 0.07, abs(across));
    main = mix(main, vSecond, 0.25 * tone); main *= mix(0.84, blade * (0.8 + 0.34 * tone) + 0.16 * rib, far); bRough = 0.6;
  } else if (f == 37) {
    // Rock with a crust of living things: lichen-like patches, and barnacles here and there.
    float a = bNoise(p * 1.5) * 0.6 + bNoise(p * 4.3) * 0.4; float b = bNoise(p * 2.3 + 17.0) * 0.6 + bNoise(p * 7.0 + 3.0) * 0.4;
    main *= (0.7 + 0.5 * a) * (0.92 + 0.14 * bNoise(p * 21.0)); main = mix(main, mix(vSecond, vec3(0.75, 0.42, 0.4), 0.3) * (0.8 + 0.4 * bNoise(p * 12.0)), 0.85 * smoothstep(0.54, 0.6, b));
    vec2 q = bWall(p, w) * 6.5; vec2 id = floor(q); vec2 at = 0.5 + 0.24 * (vec2(bHash(vec3(id, 2.0)), bHash(vec3(id, 6.0))) * 2.0 - 1.0); float d = length(fract(q) - at); float there = step(0.72, bHash(vec3(id, 11.0))) * clamp(0.3 / fwidth(q.x), 0.0, 1.0);
    main = mix(main, vec3(0.78, 0.74, 0.66) * mix(0.35, 1.0, smoothstep(0.05, 0.09, d)), there * (1.0 - smoothstep(0.17, 0.21, d))); bRough = 0.95;
  }
  else if (f == 20) { bRough = 0.3; bMetal = 0.9; }
  else if (f == 21) { bRough = 0.42; bMetal = 0.7; }
  else if (f == 22) { bGlow = 1.0; bRough = 0.4; }
  else if (f == 23) { bRough = 0.85; }
  if (f < 20 || f > 23) { main = mix(main, vec3(0.93, 0.92, 0.9), uClay); bMetal *= 1.0 - uClay; bRough = mix(bRough, 0.6, uClay); bGlow *= 1.0 - uClay; cut *= 1.0 - 0.7 * uClay; }
  main *= 1.0 - 0.62 * cut; bRough += 0.3 * cut;
  // Seen from above and on the move, a flat roof must not turn from its colour to a mirror from one step to the next.
  bRough = mix(bRough, max(bRough, 0.62), uDull); bMetal *= 1.0 - 0.72 * uDull;
  diffuseColor.rgb = main;
}`;

const FRAGMENT_SHINE = /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 bView = normalize(vViewPosition);
  vec3 bBack = reflect(-bView, normal);
  float bRim = pow(1.0 - clamp(dot(normal, bView), 0.0, 1.0), 5.0);
  vec3 bF = mix(vec3(0.04), diffuseColor.rgb, bMetal) + (1.0 - bRough) * bRim * 0.35;
  totalEmissiveRadiance += bStudio(bBack, bRough) * bF * (1.0 - 0.75 * bRough) * mix(1.0, 1.5, bMetal) * uStudio * (1.0 - 0.7 * uDull);
  totalEmissiveRadiance += diffuseColor.rgb * bGlow * 1.15;
  // Under water the light comes through the ripples above.
  if (uSea.x > 0.0) totalEmissiveRadiance += diffuseColor.rgb * vec3(0.7, 1.0, 0.95) * seaLight(vPlace.xz + vPlace.y * vec2(0.5, 0.33), uSea.y) * uSea.x * smoothstep(-0.1, 0.8, vUp);
}`;

/**
 * The painted surface. `clay` is for the palette's pictures: everything a painter could colour is white.
 * @param {{ clay?: boolean, transparent?: boolean }} [o]
 */
export function finishMaterial({ clay = false, transparent = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, transparent, side: THREE.DoubleSide });
  // Throats and shells are seen from inside too, but nothing needs drawing twice for it.
  m.forceSinglePass = true;
  /** `uDull`: how much of the shine is taken off, for things seen small and in the open, 0..1. `uSea`: how strongly the sea's light plays on it, and the time; none on dry land. */
  const uniforms = { uStudio: { value: 1 }, uDull: { value: 0 }, uClay: { value: clay ? 1 : 0 }, uSea: { value: new THREE.Vector2(0, 0) } };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`).replace("#include <begin_vertex>", "#include <begin_vertex>\nvSecond = second; vFinish = finish; vOwn = own; vBent = bent;").replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX_PLACE}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", FRAGMENT_PAINT)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = bRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = bMetal;")
      .replace("#include <emissivemap_fragment>", FRAGMENT_SHINE);
  };
  m.customProgramCacheKey = () => "finish";
  return m;
}

/** @typedef {{ main: THREE.Color, second: THREE.Color, finish: number }} Coat */

/** The same triangles wound the other way, as a mirror needs. @param {ArrayLike<number> | null} index @param {number} points */
function overTurned(index, points) {
  const n = index ? index.length : points;
  const out = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const from = i % 3 === 0 ? i : i - (i % 3) + 3 - (i % 3);
    out[i] = index ? index[from] : from;
  }
  return out;
}

/** Gathers solids of any kind into one mesh for `finishMaterial`. */
export class PaintedKit {
  constructor() {
    /** @type {{ position: Float32Array, normal: Float32Array, own: Float32Array, bent: Float32Array, index: ArrayLike<number> | null, coat: Coat }[]} */
    this.parts = [];
  }

  /**
   * Add a solid. The geometry is used up. It may already say how it is painted (`second`, `finish`, `own`).
   * @param {THREE.BufferGeometry} geometry
   * @param {Coat} coat
   * @param {THREE.Matrix4} [place] applied last; where a point is on its own piece is taken before it
   */
  add(geometry, coat, place) {
    const own = new Float32Array(/** @type {Float32Array} */ (geometry.getAttribute("position").array));
    const bent = new Float32Array(/** @type {Float32Array} */ (geometry.getAttribute("normal").array));
    if (geometry.userData.square) for (let i = 0; i < bent.length; i++) bent[i] *= 2;
    if (place) geometry.applyMatrix4(place);
    const index = geometry.index ? geometry.index.array : null;
    const position = /** @type {Float32Array} */ (geometry.getAttribute("position").array);
    this.parts.push({ position, normal: /** @type {Float32Array} */ (geometry.getAttribute("normal").array), own, bent, index: place && place.determinant() < 0 ? overTurned(index, position.length / 3) : index, coat });
    geometry.dispose();
    return this;
  }

  /** Add everything another kit holds, somewhere else. @param {PaintedKit} kit @param {THREE.Matrix4} place @param {(coat: Coat) => Coat} [paint] */
  addKit(kit, place, paint = (c) => c) {
    const back = place.determinant() < 0;
    const n3 = new THREE.Matrix3().getNormalMatrix(place);
    const v = new THREE.Vector3();
    for (const p of kit.parts) {
      const position = new Float32Array(p.position.length);
      const normal = new Float32Array(p.normal.length);
      for (let i = 0; i < position.length; i += 3) {
        v.fromArray(p.position, i).applyMatrix4(place).toArray(position, i);
        v.fromArray(p.normal, i).applyMatrix3(n3).normalize().toArray(normal, i);
      }
      this.parts.push({ position, normal, own: p.own, bent: p.bent, index: back ? overTurned(p.index, position.length / 3) : p.index, coat: paint(p.coat) });
    }
    return this;
  }

  build() {
    let points = 0;
    let corners = 0;
    for (const p of this.parts) {
      points += p.position.length / 3;
      corners += p.index ? p.index.length : p.position.length / 3;
    }
    const position = new Float32Array(points * 3);
    const normal = new Float32Array(points * 3);
    const own = new Float32Array(points * 3);
    const bent = new Float32Array(points * 3);
    const colour = new Float32Array(points * 3);
    const second = new Float32Array(points * 3);
    const finish = new Float32Array(points);
    const index = new Uint32Array(corners);
    let v = 0;
    let i = 0;
    for (const p of this.parts) {
      const n = p.position.length / 3;
      position.set(p.position, v * 3);
      normal.set(p.normal, v * 3);
      own.set(p.own, v * 3);
      bent.set(p.bent, v * 3);
      for (let k = 0; k < n; k++) {
        p.coat.main.toArray(colour, (v + k) * 3);
        p.coat.second.toArray(second, (v + k) * 3);
      }
      finish.fill(p.coat.finish, v, v + n);
      if (p.index) for (let k = 0; k < p.index.length; k++) index[i++] = v + p.index[k];
      else for (let k = 0; k < n; k++) index[i++] = v + k;
      v += n;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(position, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    g.setAttribute("own", new THREE.BufferAttribute(own, 3));
    g.setAttribute("bent", new THREE.BufferAttribute(bent, 3));
    g.setAttribute("color", new THREE.BufferAttribute(colour, 3));
    g.setAttribute("second", new THREE.BufferAttribute(second, 3));
    g.setAttribute("finish", new THREE.BufferAttribute(finish, 1));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    return g;
  }
}
