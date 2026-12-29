// @ts-check
// Grass about the eye on a patch of the planet: tufts of blades in two rings, thick near by and thin further off, and
// flowers among them, growing out of a ground coloured to match (`uTurf*` in planet-shaders.js). One map over the patch
// (`TurfField`) says where it grows and how long it is, so what is grazed is seen to be short and the earth to show through.
//
// Nothing is stored for a blade: each tuft follows from the square of the chart it stands in, worked out on the graphics
// card, so the rings can slide along with the eye without a tuft moving. It is lit and shaded as the plants are, it bends to
// gusts that cross the meadow, and it is pushed aside by the bodies that go through it. Render-side only.

import * as THREE from "three";
import { COMMON, SUN_SHADOW } from "./planet-shaders.js";

/** Squares a side of the map of a patch, and of the heights kept about the eye, with the width of one of those, metres. */
const FIELD = 384;
const HEIGHTS = 128;
export const HEIGHT_STEP = 0.5;
/** Bodies that can push grass aside at once. */
export const PUSHERS = 14;
/** Heights measured afresh each frame, for ground whose drawing has become finer since. */
const AFRESH = 96;

/** How long the grass is where it is at its best, metres. */
const LONG = 0.15;

/** @param {number} blades @param {number} bends joints up a blade @param {number} spread how far its blades stand from its middle */
function tuft(blades, bends, spread) {
  /** x: across, y: up 0..1, z: which blade 0..1, w: off its middle */
  const at = [];
  const index = [];
  for (let b = 0; b < blades; b++) {
    const first = at.length / 4;
    const own = (b + 0.5) / blades;
    for (let k = 0; k < bends; k++) for (const side of [-1, 1]) at.push(side * (1 - 0.35 * (k / bends) ** 2), k / bends, own, spread);
    at.push(0, 1, own, spread);
    for (let k = 0; k < bends; k++) {
      const q = first + k * 2;
      if (k < bends - 1) index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      else index.push(q, q + 1, q + 2);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at.filter((_, i) => i % 4 < 3), 3));
  g.setAttribute("blade", new THREE.Float32BufferAttribute(at, 4));
  g.setIndex(index);
  return g;
}

/** A flower: a stalk and a head of petals, five round or six pointed. */
function flower() {
  const at = [];
  const index = [];
  // The stalk is a thin blade; `w` past 1 says petal, 2 the eye.
  at.push(-0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0.5, 0);
  index.push(0, 1, 2);
  for (let p = 0; p < 6; p++) {
    const a = (p / 6) * Math.PI * 2;
    const first = at.length / 4;
    at.push(0, 1, a, 1, Math.cos(a - 0.42), 1, Math.sin(a - 0.42), 1.72, Math.cos(a), 1.16, Math.sin(a), 2, Math.cos(a + 0.42), 1, Math.sin(a + 0.42), 1.72);
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at.filter((_, i) => i % 4 < 3), 3));
  g.setAttribute("blade", new THREE.Float32BufferAttribute(at, 4));
  g.setIndex(index);
  return g;
}

const PLACE = /* glsl */ `
attribute vec4 blade;
uniform mat4 uFrame;
uniform vec2 uCentre;
uniform vec2 uEye;
uniform float uSide;
uniform float uCell;
uniform vec2 uRing;
uniform float uSize;
uniform sampler2D uField;
uniform highp sampler2D uHeights;
uniform vec4 uPush[${PUSHERS}];
uniform float uSway;
uniform vec2 uBlow;
uniform float uWindy;
varying vec3 vColour;
varying float vLit;
varying float vUp;
varying float vThrough;

vec3 roll(vec2 c) {
  uvec2 q = uvec2(ivec2(c) + 65536);
  uint h = q.x * 0x8da6b343u ^ q.y * 0xd8163841u;
  h = (h ^ (h >> 16)) * 0x7feb352du;
  uint a = h ^ (h >> 15);
  uint b = a * 0x846ca68bu;
  b = b ^ (b >> 16);
  uint d = b * 0x9e3779b9u;
  d = d ^ (d >> 14);
  return vec3(a & 0xffffu, b & 0xffffu, d & 0xffffu) / 65535.0;
}
float heightAt(vec2 p) {
  vec2 g = p / ${HEIGHT_STEP.toFixed(2)};
  ivec2 i = ivec2(floor(g));
  vec2 f = g - vec2(i);
  int m = ${HEIGHTS - 1};
  float a = texelFetch(uHeights, i & m, 0).r;
  float b = texelFetch(uHeights, (i + ivec2(1, 0)) & m, 0).r;
  float c = texelFetch(uHeights, (i + ivec2(0, 1)) & m, 0).r;
  float d = texelFetch(uHeights, (i + ivec2(1, 1)) & m, 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// A place on the chart, so high over its ground, on the planet.
vec3 onPlanet(vec2 p, float up) {
  vec2 off = p - uEye;
  return (uFrame * vec4(p.x - uSize * 0.5, up - dot(off, off) / (2.0 * uR), uSize * 0.5 - p.y, 1.0)).xyz;
}
// How the wind bends what stands there: broad gusts that cross the meadow, with ripples in them.
vec2 windOn(vec2 p, float own) {
  float along = dot(p, uBlow);
  float across = dot(p, vec2(-uBlow.y, uBlow.x));
  float gust = 0.5 + 0.5 * sin(along * 0.34 - uSway * 1.15 + 1.3 * sin(across * 0.11 + uSway * 0.13));
  float ripple = sin(along * 1.9 - uSway * 4.1 + own * 2.0);
  float lean = uWindy * (0.12 + 0.42 * gust * gust + 0.1 * ripple * gust);
  return uBlow * lean + vec2(-uBlow.y, uBlow.x) * 0.06 * sin(uSway * 2.3 + own * 6.28);
}
vec2 pushed(vec2 p, inout float up) {
  vec2 by = vec2(0.0);
  for (int k = 0; k < ${PUSHERS}; k++) {
    if (uPush[k].z <= 0.0) break;
    vec2 off = p - uPush[k].xy;
    float d = length(off);
    float near = 1.0 - smoothstep(uPush[k].z * 0.55, uPush[k].z * 1.5, d);
    by += off / max(d, 1e-3) * near * 0.9;
    up *= 1.0 - 0.62 * near;
  }
  return by;
}
`;

const GRASS_VERTEX = /* glsl */ `
${COMMON}
${SUN_SHADOW}
${PLACE}
uniform vec3 uRoot;
uniform vec3 uTip;
uniform vec3 uDry;
uniform float uWide;
uniform float uPushed;
void main() {
  vColour = vec3(0.0);
  vLit = vUp = vThrough = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec2 cell = uCentre + vec2(float(gl_InstanceID % int(uSide)), float(gl_InstanceID / int(uSide))) - floor(uSide * 0.5);
  vec3 r = roll(cell);
  vec2 p = (cell + r.xy) * uCell;
  float away = distance(p, uEye);
  // Each ring gives way to the next over a stretch, tuft by tuft.
  if (away > uRing.y * (0.8 + 0.2 * r.z) || away < uRing.x * (0.8 + 0.2 * r.x)) return;
  vec4 field = texture2D(uField, p / uSize);
  float grows = field.r * field.a;
  if (grows < 0.12 + r.z * 0.6) return;
  // Its blades, each its own way round and its own lean.
  float own = fract(r.x * 7.0 + blade.z * 3.7);
  float turn = (blade.z + r.y) * 6.2831853 + own * 1.6;
  vec2 out_ = vec2(cos(turn), sin(turn));
  float tall = ${LONG.toFixed(2)} * (0.55 + 0.75 * own) * mix(0.62, 1.3, field.b) * mix(0.2, 1.0, field.g) * smoothstep(0.1, 0.75, grows);
  tall *= smoothstep(uRing.y, uRing.y * 0.8, away);
  vec2 root = p + out_ * blade.w * (0.35 + own);
  float up = tall;
  vec2 lean = out_ * (0.2 + 0.35 * own) + windOn(p, r.z) * (0.6 + 0.6 * own);
  if (uPushed > 0.5) lean += pushed(root, up);
  float t = blade.y;
  vec2 side = vec2(-out_.y, out_.x) * blade.x * uWide * (0.7 + 0.6 * r.z);
  // It bends more the higher, and comes down as it does.
  float bend = t * t;
  float low = length(lean) * bend;
  vec2 at = root + side * (1.0 - 0.8 * t) + lean * bend * up;
  float h = up * t * (1.0 - 0.32 * min(1.0, low));
  vec3 foot = onPlanet(root, heightAt(root));
  vec3 w = onPlanet(at, heightAt(root) + h - 0.004);
  // Not through the lens.
  if (distance(w, uCam) < 0.32) return;
  vec3 upward = normalize(foot);
  vLit = sunVisible(foot + upward * 0.06, upward);
  float straw = clamp((1.0 - field.g) * 0.75 + smoothstep(0.55, 0.95, field.b) * 0.35 + (own - 0.72) * 0.9, 0.0, 1.0);
  vec3 tip = mix(uTip, uDry, straw * 0.7) * (0.86 + 0.3 * r.z);
  vColour = mix(uRoot, tip, 0.12 + 0.88 * smoothstep(0.0, 0.85, t));
  // A gust turns the blades' pale sides up.
  vColour *= 1.0 + 0.28 * t * clamp(length(windOn(p, 0.0)) * 1.8 - 0.35, 0.0, 1.0);
  vUp = t;
  vThrough = t * 0.8;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const FLOWER_VERTEX = /* glsl */ `
${COMMON}
${SUN_SHADOW}
${PLACE}
uniform vec3 uRoot;
uniform vec3 uHeads[3];
void main() {
  vColour = vec3(0.0);
  vLit = vUp = vThrough = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec2 cell = uCentre + vec2(float(gl_InstanceID % int(uSide)), float(gl_InstanceID / int(uSide))) - floor(uSide * 0.5);
  vec3 r = roll(cell + 7919.0);
  vec2 p = (cell + r.xy) * uCell;
  float away = distance(p, uEye);
  if (away > uRing.y * (0.7 + 0.3 * r.z)) return;
  vec4 field = texture2D(uField, p / uSize);
  // In beds, one kind to a bed for the most part.
  float bed = snoise(vec3(p * 0.075, 3.0)) + 0.35 * snoise(vec3(p * 0.4, 9.0));
  if (field.r * field.a * field.g < 0.45 || bed < 0.32 + 0.4 * r.z) return;
  int kind = int(floor(fract(floor(snoise(vec3(p * 0.03, 21.0)) * 3.0 + 9.0 + step(0.86, r.x)) / 3.0) * 3.0 + 0.5));
  float tall = ${LONG.toFixed(2)} * (0.85 + 0.65 * r.y) * mix(0.8, 1.35, field.b);
  float up = tall;
  vec2 lean = windOn(p, r.z) * 0.8 + pushed(p, up);
  float shrink = smoothstep(uRing.y, uRing.y * 0.7, away);
  float h = heightAt(p);
  vec3 foot = onPlanet(p, h);
  vec3 upward = normalize(foot);
  bool petal = blade.w > 0.5;
  float size = 0.026 * (0.8 + 0.5 * r.x) * shrink;
  vec2 at = p + lean * up;
  float high = up * (1.0 - 0.3 * min(1.0, length(lean)));
  if (petal) {
    float c = cos(r.z * 6.28);
    float s = sin(r.z * 6.28);
    float reach = blade.w - 1.0;
    vec2 to = blade.w > 1.0 ? vec2(c * blade.x - s * blade.z, s * blade.x + c * blade.z) : vec2(0.0);
    at += to * size;
    high += size * (reach > 0.0 ? 0.28 : -0.05);
    vColour = blade.w > 1.0 ? uHeads[kind] * (0.9 + 0.25 * r.y) : vec3(0.78, 0.5, 0.05);
    vThrough = 0.6;
  } else {
    float t = blade.y;
    at = p + lean * up * t * t + vec2(blade.x * 0.006, 0.0) * (1.0 - t);
    high *= t;
    vColour = uRoot * 1.3;
  }
  vec3 w = onPlanet(at, h + high * shrink);
  if (distance(w, uCam) < 0.32) return;
  vLit = sunVisible(foot + upward * 0.08, upward);
  vUp = 0.8;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
${COMMON}
varying vec3 vColour;
varying float vLit;
varying float vUp;
varying float vThrough;
uniform vec3 uAtUp;
void main() {
  float sunUp = dot(uAtUp, uSun);
  float day = daylight(uAtUp);
  // Lit as a field is, from above, not blade by blade: it lies calm to the eye, and darkens towards its roots.
  float within = mix(0.5, 1.0, vUp);
  vec3 sun = sunColour(sunUp) * day * mix(0.2, 1.0, vLit) * max(sunUp, 0.0);
  vec3 sky = uAtmo * (0.03 + 0.26 * day);
  vec3 lit = vColour * (sun * (1.15 + 0.35 * vThrough) + sky + 0.012) * within;
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Where grass grows on a patch, how long it stands, how rank it is, and what is kept clear of it: a byte for each. */
export class TurfField {
  /**
   * @param {number} size metres the chart is across
   * @param {(x: number, y: number) => [number, number]} grows how thick it grows at a place, 0..1, and how rank, 0..1
   */
  constructor(size, grows) {
    this.size = size;
    this.data = new Uint8Array(FIELD * FIELD * 4);
    for (let j = 0, k = 0; j < FIELD; j++) for (let i = 0; i < FIELD; i++, k += 4) {
      const [much, rank] = grows(((i + 0.5) / FIELD) * size, ((j + 0.5) / FIELD) * size);
      this.data[k] = Math.round(255 * much);
      this.data[k + 1] = 255;
      this.data[k + 2] = Math.round(255 * rank);
      this.data[k + 3] = 255;
    }
    this.map = new THREE.DataTexture(this.data, FIELD, FIELD, THREE.RGBAFormat);
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
  }

  /**
   * Bring what may have changed up to date, about a place.
   * @param {number} x @param {number} y @param {number} within metres
   * @param {(x: number, y: number) => number} long 0 eaten to the root .. 1
   * @param {readonly { x: number, y: number, radius: number }[]} clear round places where none grows
   */
  update(x, y, within, long, clear) {
    const m = this.size / FIELD;
    const lo = (/** @type {number} */ v) => Math.max(0, Math.floor((v - within) / m));
    const hi = (/** @type {number} */ v) => Math.min(FIELD - 1, Math.ceil((v + within) / m));
    const near = clear.filter((c) => Math.abs(c.x - x) < within + c.radius * 1.5 && Math.abs(c.y - y) < within + c.radius * 1.5);
    let changed = false;
    for (let j = lo(y); j <= hi(y); j++) for (let i = lo(x); i <= hi(x); i++) {
      const k = (j * FIELD + i) * 4;
      const [px, py] = [(i + 0.5) * m, (j + 0.5) * m];
      const g = Math.round(255 * long(px, py));
      let a = 1;
      for (const c of near) a = Math.min(a, (Math.hypot(px - c.x, py - c.y) / c.radius - 0.75) / 0.5);
      const b = Math.round(255 * Math.max(0, a));
      if (Math.abs(this.data[k + 1] - g) < 2 && this.data[k + 3] === b) continue;
      this.data[k + 1] = g;
      this.data[k + 3] = b;
      changed = true;
    }
    if (changed) this.map.needsUpdate = true;
  }
}

/** @typedef {{ root: THREE.Vector3, tip: THREE.Vector3, dry: THREE.Vector3, heads: THREE.Vector3[] }} TurfColours linear */

/** How thick grass is drawn, from the least a machine can do to the most: squares a side of each ring. */
export const THICKNESS = Object.freeze([
  Object.freeze({ near: 84, far: 84, flowers: 34 }),
  Object.freeze({ near: 118, far: 112, flowers: 44 }),
  Object.freeze({ near: 168, far: 140, flowers: 52 }),
]);

export class TurfView {
  /**
   * @param {import("./planet-view.js").PlanetView} view
   * @param {{ toDir: (x: number, y: number, out: number[]) => number[] }} chart
   * @param {TurfField} field
   * @param {TurfColours} colours
   * @param {number} rim how far from the map's middle the ground runs out into the planet's own, metres
   * @param {(x: number, y: number) => number} groundAt height of the ground as drawn, metres over the sea
   */
  constructor(view, chart, field, colours, rim, groundAt) {
    this.view = view;
    this.field = field;
    this.groundAt = groundAt;
    this.heights = new Float32Array(HEIGHTS * HEIGHTS);
    this.heightMap = new THREE.DataTexture(this.heights, HEIGHTS, HEIGHTS, THREE.RedFormat, THREE.FloatType);
    this.heightMap.magFilter = this.heightMap.minFilter = THREE.NearestFilter;
    /** The corner of the heights kept, in steps, and the next to be measured afresh. */
    this.corner = { i: NaN, j: NaN };
    this.next = 0;
    const size = field.size;
    const shared = {
      ...view.uniforms,
      uFrame: { value: new THREE.Matrix4() },
      uEye: { value: new THREE.Vector2() },
      uSize: { value: size },
      uField: { value: field.map },
      uHeights: { value: this.heightMap },
      uPush: { value: Array.from({ length: PUSHERS }, () => new THREE.Vector4()) },
      uSway: { value: 0 },
      uBlow: { value: new THREE.Vector2(0.86, 0.5) },
      uAtUp: { value: new THREE.Vector3(0, 1, 0) },
      uRoot: { value: colours.root },
      uTip: { value: colours.tip },
      uDry: { value: colours.dry },
      uHeads: { value: colours.heads },
    };
    this.shared = shared;
    this.group = new THREE.Group();
    // Before the ground and after the plants: what it hides is not shaded twice.
    this.group.renderOrder = -1;
    const ring = (/** @type {THREE.InstancedBufferGeometry} */ g, /** @type {string} */ vertex, /** @type {number} */ cell, /** @type {number} */ wide, /** @type {boolean} */ pushed) => {
      const own = { uCentre: { value: new THREE.Vector2() }, uSide: { value: 1 }, uCell: { value: cell }, uRing: { value: new THREE.Vector2() }, uWide: { value: wide }, uPushed: { value: pushed ? 1 : 0 } };
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...shared, ...own }, vertexShader: vertex, fragmentShader: FRAGMENT, side: THREE.DoubleSide }));
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, own, cell };
    };
    this.near = ring(tuft(6, 3, 0.045), GRASS_VERTEX, 0.115, 0.0068, true);
    this.far = ring(tuft(5, 1, 0.13), GRASS_VERTEX, 0.36, 0.02, false);
    this.flowers = ring(flower(), FLOWER_VERTEX, 0.44, 0, true);
    this.thickness = -1;
    this.setThickness(THICKNESS.length - 1);
    view.guests.add(this.group);

    // The ground takes its colour from the same map.
    const u = view.uniforms;
    const half = size / 2;
    const d = new THREE.Vector3(...chart.toDir(half, half, [0, 0, 0]));
    const axis = (/** @type {number} */ x, /** @type {number} */ y) => new THREE.Vector3(...chart.toDir(half + x, half + y, [0, 0, 0])).sub(d).normalize().multiplyScalar(view.params.radius / size);
    u.uTurf.value = field.map;
    u.uTurfOn.value = 1;
    u.uTurfAt.value.copy(d);
    u.uTurfEast.value.copy(axis(1, 0));
    u.uTurfNorth.value.copy(axis(0, 1));
    u.uTurfColour.value.copy(colours.root).lerp(colours.tip, 0.5);
    u.uTurfDry.value.copy(colours.dry);
    u.uTurfRim.value = rim / size;
  }

  /** @param {number} k which of THICKNESS */
  setThickness(k) {
    const to = Math.max(0, Math.min(THICKNESS.length - 1, k));
    if (to === this.thickness) return;
    this.thickness = to;
    const t = THICKNESS[to];
    // The rings lie mostly ahead of the eye, so they reach further than half their side.
    const reach = (/** @type {number} */ side, /** @type {number} */ cell) => side * cell * 0.62;
    const near = reach(t.near, this.near.cell);
    const far = reach(t.far, this.far.cell);
    for (const [r, side, from, end] of /** @type {const} */ ([[this.near, t.near, 0, near], [this.far, t.far, near * 0.86, far], [this.flowers, t.flowers, 0, reach(t.flowers, this.flowers.cell)]])) {
      r.own.uSide.value = side;
      r.own.uRing.value.set(from, end);
      /** @type {THREE.InstancedBufferGeometry} */ (r.mesh.geometry).instanceCount = side * side;
    }
  }

  /**
   * @param {{ x: number, y: number }} eye what is looked at, on the chart
   * @param {{ x: number, y: number }} ahead the way the view looks over the ground, one long
   * @param {THREE.Matrix4} frame the flat scene's on the planet
   * @param {readonly { x: number, y: number, radius: number }[]} bodies the nearest first
   * @param {number} dt seconds
   */
  update(eye, ahead, frame, bodies, dt) {
    const s = this.shared;
    s.uFrame.value.copy(frame);
    s.uEye.value.set(eye.x, eye.y);
    s.uSway.value += dt;
    s.uAtUp.value.setFromMatrixPosition(frame).normalize();
    bodies.slice(0, PUSHERS).forEach((b, k) => s.uPush.value[k].set(b.x, b.y, b.radius, 0));
    if (bodies.length < PUSHERS) s.uPush.value[bodies.length].set(0, 0, 0, 0);
    for (const r of [this.near, this.far, this.flowers]) {
      const lead = r.own.uSide.value * r.cell * 0.3;
      r.own.uCentre.value.set(Math.floor((eye.x + ahead.x * lead) / r.cell), Math.floor((eye.y + ahead.y * lead) / r.cell));
    }
    this.measure(eye);
  }

  /** Keep the heights about the eye: what has newly come within reach, and a few afresh. @param {{ x: number, y: number }} eye */
  measure(eye) {
    const i0 = Math.floor(eye.x / HEIGHT_STEP) - HEIGHTS / 2;
    const j0 = Math.floor(eye.y / HEIGHT_STEP) - HEIGHTS / 2;
    const { corner } = this;
    const put = (/** @type {number} */ i, /** @type {number} */ j) => {
      this.heights[(j & (HEIGHTS - 1)) * HEIGHTS + (i & (HEIGHTS - 1))] = this.groundAt(i * HEIGHT_STEP, j * HEIGHT_STEP);
    };
    const [di, dj] = [i0 - corner.i, j0 - corner.j];
    if (!(Math.abs(di) < HEIGHTS && Math.abs(dj) < HEIGHTS)) {
      for (let j = 0; j < HEIGHTS; j++) for (let i = 0; i < HEIGHTS; i++) put(i0 + i, j0 + j);
    } else if (di || dj) {
      for (let k = 0; k < Math.abs(di); k++) for (let j = 0; j < HEIGHTS; j++) put(di > 0 ? i0 + HEIGHTS - 1 - k : i0 + k, j0 + j);
      for (let k = 0; k < Math.abs(dj); k++) for (let i = 0; i < HEIGHTS; i++) put(i0 + i, dj > 0 ? j0 + HEIGHTS - 1 - k : j0 + k);
    }
    corner.i = i0;
    corner.j = j0;
    for (let k = 0; k < AFRESH; k++) {
      // Spread about, so that no edge of it crosses the ground.
      this.next = (this.next + 6151) % (HEIGHTS * HEIGHTS);
      put(i0 + (this.next % HEIGHTS), j0 + Math.floor(this.next / HEIGHTS));
    }
    this.heightMap.needsUpdate = true;
  }

  dispose() {
    this.view.uniforms.uTurfOn.value = 0;
    this.group.removeFromParent();
    for (const r of [this.near, this.far, this.flowers]) {
      r.mesh.geometry.dispose();
      /** @type {THREE.Material} */ (r.mesh.material).dispose();
    }
    this.heightMap.dispose();
    this.field.map.dispose();
  }
}
