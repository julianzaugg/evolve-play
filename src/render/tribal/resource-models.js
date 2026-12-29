// @ts-check
// What a tribe gathers, close enough to look at: logs in their bark with rings at the ends, stone that splits along faces and
// has moss on it, woven baskets of fruit, and bushes of leaves with berries hanging in them. In code, in the clay creatures'
// keeping, with the detail in the shape and in colours by the corner; the grain of the clay itself is the material's
// (`clayMaterial`). Render-side only. Space: y up.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { ball, clay, hoop } from "../space/clay-kit.js";

/** @typedef {[number, number, number]} V3 */
/** @typedef {import("../space/clay-kit.js").ClayKit} ClayKit */

const WHITE = new THREE.Color(1, 1, 1);
const C = new THREE.Color();
const V = new THREE.Vector3();
const N = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion();
const E = new THREE.Euler();

/**
 * Give a solid a colour at every corner, by where it is and which way it faces.
 * @param {THREE.BufferGeometry} g @param {(at: THREE.Vector3, n: THREE.Vector3, k: number) => THREE.Color} of
 */
export function paint(g, of) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const out = new Float32Array(p.count * 3);
  for (let k = 0; k < p.count; k++) of(V.fromBufferAttribute(p, k), N.fromBufferAttribute(n, k), k).toArray(out, k * 3);
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
}

/** A number of its own for each whole number, 0..1. @param {number} a @param {number} [b] */
export const dice = (a, b = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** The sawn end of a log, facing up x: bark, then rings, a little uneven. @param {number} seed @param {number} sides */
function sawn(seed, sides) {
  const rings = [0, 0.16, 0.34, 0.5, 0.68, 0.84, 0.93, 1];
  const g = new THREE.LatheGeometry(rings.map((r, k) => new THREE.Vector2(r, k === rings.length - 1 ? -0.1 : 0.02 * (1 - r))).reverse(), sides).rotateZ(-Math.PI / 2);
  const [light, dark, bark] = [clay(37, 0.52, 0.66), clay(31, 0.5, 0.5), clay(26, 0.4, 0.24)];
  return paint(g, (at) => {
    const r = Math.hypot(at.y, at.z);
    if (r > 0.88) return C.copy(bark);
    const ring = rings.findIndex((q) => q >= r - 0.02);
    return C.copy(ring % 2 ? light : dark).offsetHSL(0, 0, (dice(seed, ring) - 0.5) * 0.05 - (r < 0.1 ? 0.12 : 0));
  });
}

/**
 * A log lying along a bearing: furrowed bark, sawn ends, now and then a stub or some moss.
 * @param {ClayKit} k @param {V3} at @param {number} long @param {number} thick @param {number} [turn]
 */
export function log(k, at, long, thick, turn = 0) {
  const seed = Math.round((at[0] * 7.3 + at[1] * 5.7 + at[2] * 3.1) * 40) + Math.round(long * 90);
  const [sides, steps] = [14, 6];
  const g = new THREE.CylinderGeometry(1, 1, 1, sides, steps, true).rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  const [bends, leans] = [dice(seed, 1) * 0.35 - 0.17, dice(seed, 2) * 0.35 - 0.17];
  /** How far out each corner of the bark stands. @param {number} side @param {number} step */
  const ridge = (side, step) => (side % 2 ? 0.86 : 1.03) + (dice(seed + (side % sides) * 3, step) - 0.5) * 0.13;
  for (let j = 0; j <= steps; j++) {
    for (let i = 0; i <= sides; i++) {
      const n = j * (sides + 1) + i;
      const out = ridge(i % sides, j);
      const u = (j / steps) * 2 - 1;
      p.setXYZ(n, p.getX(n), p.getY(n) * out + bends * (1 - u * u), p.getZ(n) * out + leans * (1 - u * u));
    }
  }
  g.computeVertexNormals();
  const hue = 24 + dice(seed, 5) * 9;
  const [high, low, moss] = [clay(hue, 0.36, 0.38 + dice(seed, 6) * 0.08), clay(hue - 3, 0.42, 0.19), clay(86, 0.42, 0.34)];
  const mossy = dice(seed, 7) < 0.25;
  paint(g, (q, n, i) => {
    const [side, step] = [i % (sides + 1) % sides, Math.floor(i / (sides + 1))];
    C.copy(side % 2 ? low : high).offsetHSL(0, 0, (dice(seed + side, step + 9) - 0.5) * 0.07);
    return mossy && n.y > 0.45 && dice(seed + side * 5, step + 3) < 0.55 ? C.lerp(moss, 0.55) : C;
  });
  k.add(g, WHITE, { at, turn: [0, turn, 0], size: [long, thick, thick] });
  for (const s of [-1, 1]) k.add(sawn(seed + s, sides), WHITE, { at: [at[0] + Math.cos(turn) * s * long * 0.5, at[1], at[2] - Math.sin(turn) * s * long * 0.5], turn: [0, turn + (s < 0 ? Math.PI : 0), 0], size: [thick * 0.6, thick * 0.99, thick * 0.99] });
  if (dice(seed, 8) < 0.5) {
    // Where a branch was.
    const u = dice(seed, 11) * 0.6 - 0.3;
    k.add(new THREE.CylinderGeometry(0.75, 1, 1, 7), low, { at: [at[0] + Math.cos(turn) * u * long, at[1] + thick * 1.05, at[2] - Math.sin(turn) * u * long], turn: [0, turn, 0], size: [thick * 0.26, thick * 0.6, thick * 0.26] });
  }
}

/** What is left of a tree: bark that spreads at the foot, and the sawn top. @param {ClayKit} k @param {V3} at @param {number} wide @param {number} tall */
export function stump(k, at, wide, tall) {
  const sides = 16;
  const g = new THREE.CylinderGeometry(0.84, 1, 1, sides, 4, true).translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const side = i % (sides + 1) % sides;
    // Roots run out from every fourth furrow.
    const out = (side % 2 ? 0.92 : 1.05) + (side % 4 === 0 ? 0.45 * Math.max(0, 0.65 - p.getY(i)) : 0);
    p.setXYZ(i, p.getX(i) * out, p.getY(i), p.getZ(i) * out);
  }
  g.computeVertexNormals();
  k.add(paint(g, (at, _, i) => C.copy(clay(27, 0.38, i % (sides + 1) % 2 ? 0.2 : 0.36)).offsetHSL(0, 0, (dice(i, 3) - 0.5) * 0.06 - (1 - at.y) * 0.05)), WHITE, { at, size: [wide, tall, wide] });
  k.add(sawn(5, sides).rotateZ(Math.PI / 2), WHITE, { at: [at[0], at[1] + tall, at[2]], size: [wide * 0.86, wide * 0.4, wide * 0.86] });
}

/**
 * A piece of rock about 1 in every way: knocked about, then split along a few faces.
 * @param {number} seed @param {THREE.Color} colour @param {{ moss?: number, fine?: number }} [how] `moss` on what faces up, 0..1; `fine` 1 for a lump, 2 for a boulder
 */
export function rock(seed, colour, { moss = 0, fine = 1 } = {}) {
  const g = new THREE.IcosahedronGeometry(1, fine);
  const r = new Rng(`rock${seed}`);
  const cuts = Array.from({ length: 5 + fine * 2 }, () => ({ n: new THREE.Vector3(r.range(-1, 1), r.range(-0.5, 1), r.range(-1, 1)).normalize(), d: r.range(0.5, 0.82) }));
  const p = g.attributes.position;
  /** @type {Map<string, number>} */
  const pushed = new Map();
  for (let k = 0; k < p.count; k++) {
    V.fromBufferAttribute(p, k);
    const key = `${V.x.toFixed(2)},${V.y.toFixed(2)},${V.z.toFixed(2)}`;
    if (!pushed.has(key)) pushed.set(key, r.range(0.93, 1.1));
    V.multiplyScalar(/** @type {number} */ (pushed.get(key)));
    for (const { n, d } of cuts) {
      const over = V.dot(n) - d;
      if (over > 0) V.addScaledVector(n, -over);
    }
    p.setXYZ(k, V.x, V.y, V.z);
  }
  g.computeVertexNormals();
  const green = clay(84 + r.range(-8, 10), 0.4, 0.36);
  const tilt = r.range(-0.4, 0.4);
  return paint(g, (at, n, k) => {
    // Each face is one shade; beds run through it, and it is darker where it goes into the ground.
    const face = Math.floor(k / 3);
    const bed = Math.sin((at.y + at.x * tilt) * 9 + seed);
    C.copy(colour).offsetHSL((dice(seed, face) - 0.5) * 0.02, 0, (dice(face, seed) - 0.5) * 0.07 + bed * 0.018 + n.y * 0.05 + Math.min(0, at.y) * 0.1);
    return moss && n.y > 0.35 && dice(seed + 3, Math.floor(face / 2)) < moss ? C.lerp(green, 0.55 + 0.4 * n.y) : C;
  });
}

/** One fruit with its stalk, lighter above. @param {ClayKit} k @param {V3} at @param {number} size @param {number} hue @param {number} light @param {number} seed */
function fruit(k, at, size, hue, light, seed) {
  const top = clay(hue + 9, 0.72, light + 0.07);
  const under = clay(hue - 7, 0.74, light - 0.13);
  const g = ball(10, 8);
  const p = g.attributes.position;
  // A dimple about the stalk.
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.85) p.setY(i, p.getY(i) * 0.86);
  g.computeVertexNormals();
  const turn = /** @type {V3} */ ([dice(seed, 1) * 0.9 - 0.45, dice(seed, 2) * 6, dice(seed, 3) * 0.9 - 0.45]);
  k.add(paint(g, (q) => C.copy(under).lerp(top, Math.max(0, Math.min(1, q.y * 0.6 + 0.45 + 0.12 * Math.sin(q.x * 9))))), WHITE, { at, turn, size: [size, size * 0.94, size] });
  V.set(0, size * 0.98, 0).applyEuler(E.set(...turn));
  k.add(new THREE.CylinderGeometry(0.5, 1, 1, 5), clay(32, 0.4, 0.22), { at: [at[0] + V.x, at[1] + V.y, at[2] + V.z], turn, size: [size * 0.09, size * 0.42, size * 0.09] });
}

/** A leaf from its stalk at the middle, along z, folded along its rib and facing up y: 1 long. */
function leaf() {
  const g = new THREE.BufferGeometry();
  const [a, l, r, m, t] = [[0, 0, 0], [-0.24, 0.09, 0.42], [0.24, 0.09, 0.42], [0, 0, 0.46], [0, -0.1, 1]];
  g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...l, ...m, ...a, ...m, ...r, ...l, ...t, ...m, ...m, ...t, ...r], 3));
  g.computeVertexNormals();
  return g;
}
/** Which corners of a leaf are at its rib and its tip, for its colours: 0 stalk, 1 edge, 2 rib, 3 tip. */
const OF_LEAF = [0, 1, 2, 0, 2, 1, 1, 3, 2, 2, 3, 1];

/** One leaf. @param {ClayKit} k @param {V3} at @param {THREE.Vector3} along which way it points @param {THREE.Vector3} face which way its face looks, about @param {number} roll @param {number} size @param {THREE.Color} colour */
function sprig(k, at, along, face, roll, size, colour) {
  const g = leaf();
  paint(g, (_, __, i) => C.copy(colour).offsetHSL(OF_LEAF[i] === 3 ? -0.03 : 0, 0, [-0.1, 0.02, -0.045, 0.07][OF_LEAF[i]]));
  g.applyQuaternion(Q.setFromEuler(E.set(0, 0, roll)));
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(along, new THREE.Vector3(), face)));
  k.add(g, WHITE, { at, turn: [e.x, e.y, e.z], size });
}

/** A woven basket, 1 across and half as tall, heaped with fruit or berries. @param {ClayKit} k @param {V3} at @param {number} size @param {"fruit" | "berries" | ""} of "" for an empty one @param {number} seed */
export function basket(k, at, size, of, seed) {
  const [ribs, rows] = [26, 9];
  const g = new THREE.CylinderGeometry(1, 1, 1, ribs, rows, true);
  const p = g.attributes.position;
  /** Over one stake and under the next, the other way round in the next row. @param {number} i @param {number} j */
  const over = (i, j) => (i + j) % 2 === 0;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= ribs; i++) {
      const n = j * (ribs + 1) + i;
      const up = 1 - j / rows;
      const out = (0.33 + 0.17 * Math.sin(up * 1.75)) * (over(i % ribs, j) ? 1.035 : 0.955);
      const a = (i / ribs) * Math.PI * 2;
      p.setXYZ(n, Math.sin(a) * out, up * 0.5, Math.cos(a) * out);
    }
  }
  g.computeVertexNormals();
  const [straw, shade] = [clay(39, 0.56, 0.6), clay(29, 0.55, 0.32)];
  paint(g, (_, __, n) => {
    const [i, j] = [(n % (ribs + 1)) % ribs, Math.floor(n / (ribs + 1))];
    return C.copy(over(i, j) ? straw : shade).offsetHSL(0, 0, (dice(seed + i, j) - 0.5) * 0.08 - (j === 3 || j === 6 ? 0.09 : 0));
  });
  k.add(g, WHITE, { at, size });
  // A plaited rim, and what is inside in shadow.
  const rim = hoop(0.1);
  k.add(paint(rim, (q) => C.copy(Math.sin(Math.atan2(q.z, q.x) * 16 + Math.atan2(q.y, Math.hypot(q.x, q.z) - 1)) > 0 ? straw : shade)), WHITE, { at: [at[0], at[1] + 0.5 * size, at[2]], size: [0.5 * size, 0.55 * size, 0.5 * size] });
  k.add(new THREE.CylinderGeometry(0.46, 0.4, 0.06, 16), clay(26, 0.4, 0.16), { at: [at[0], at[1] + 0.42 * size, at[2]], size });
  const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => /** @type {V3} */ ([at[0] + x * size, at[1] + y * size, at[2] + z * size]);
  if (of === "berries") {
    for (let q = 0; q < 34; q++) {
      const a = q * 2.4;
      const d = 0.4 * Math.sqrt(q / 34);
      k.add(ball(6, 5), clay(342 + dice(seed, q) * 16, 0.72, 0.34 + dice(q, seed) * 0.16), { at: put(Math.cos(a) * d, 0.6 - d * d * 0.9, Math.sin(a) * d), size: 0.085 * size });
    }
  } else if (of) {
    for (let q = 0; q < 8; q++) {
      const a = q * 0.9 + seed;
      const kind = Math.floor(dice(seed, q) * 3);
      fruit(k, put(q ? Math.cos(a) * 0.28 : 0, q ? 0.52 + dice(q, 4) * 0.05 : 0.66, q ? Math.sin(a) * 0.28 : 0), size * (0.15 + dice(q, seed) * 0.035), [354, 28, 78][kind], [0.4, 0.46, 0.4][kind], seed + q);
    }
    for (let q = 0; q < 3; q++) sprig(k, put(Math.cos(q * 2.1 + 1) * 0.3, 0.55, Math.sin(q * 2.1 + 1) * 0.3), new THREE.Vector3(Math.cos(q * 2.1 + 1), 0.25, Math.sin(q * 2.1 + 1)), UP, 0.2, size * 0.34, clay(100, 0.45, 0.36));
  }
}

/**
 * A bush: a few heads of leaves about a dark middle, with berries hanging in bunches while there are any.
 * @param {ClayKit} k @param {V3} at its foot @param {number} size how far it reaches @param {Rng} r @param {number} left share of its berries still there, 0..1
 */
export function berryBush(k, at, size, r, left) {
  const hue = r.range(88, 122);
  const light = r.range(0.29, 0.37);
  const heads = Array.from({ length: 4 }, (_, q) => {
    const a = q * 2.2 + r.next();
    const d = q ? size * r.range(0.38, 0.52) : 0;
    return { x: at[0] + Math.cos(a) * d, y: at[1] + size * (q ? r.range(0.42, 0.6) : 0.78), z: at[2] + Math.sin(a) * d, s: size * (q ? r.range(0.46, 0.6) : 0.64) };
  });
  for (const h of heads) k.add(ball(9, 7), clay(hue + 8, 0.42, light * 0.68), { at: [h.x, h.y, h.z], size: [h.s * 0.84, h.s * 0.8, h.s * 0.84] });
  for (let q = 0; q < 3; q++) k.add(new THREE.CylinderGeometry(0.05, 0.06, 1, 5).rotateZ(Math.PI / 2), clay(26, 0.35, 0.25), { at: [at[0] + r.range(-0.2, 0.2) * size, at[1] + size * 0.22, at[2] + r.range(-0.2, 0.2) * size], turn: [0, r.next() * 6, Math.PI / 2 + r.range(-0.4, 0.4)], size: size * 0.7 });
  const way = new THREE.Vector3();
  const inside = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {object} */ but) => heads.some((o) => o !== but && Math.hypot(x - o.x, y - o.y, z - o.z) < o.s * 0.8);
  for (const h of heads) {
    const n = 62;
    for (let q = 0; q < n; q++) {
      // Evenly over the head, but for its underside.
      const up = 1 - 1.55 * ((q + 0.5) / n);
      const a = q * 2.39996 + r.range(-0.25, 0.25);
      const flat = Math.sqrt(1 - up * up);
      way.set(Math.cos(a) * flat, up, Math.sin(a) * flat);
      const [x, y, z] = [h.x + way.x * h.s * 0.74, h.y + way.y * h.s * 0.72, h.z + way.z * h.s * 0.74];
      if (y < at[1] + 0.02 || inside(x, y, z, h)) continue;
      const shade = light + up * 0.075 + r.range(-0.035, 0.035);
      // It lies along the head like a shingle, its face outwards and its tip lifted and hanging a little.
      const lies = new THREE.Vector3(r.range(-1, 1), r.range(-1.3, 0.35), r.range(-1, 1));
      lies.addScaledVector(way, 0.42 - lies.dot(way)).normalize();
      sprig(k, [x, y, z], lies, way.clone(), r.range(-0.3, 0.3), h.s * r.range(0.58, 0.84), clay(hue + r.range(-9, 9), 0.46, shade));
    }
  }
  for (let b = 0; b < 9; b++) {
    const h = heads[b % heads.length];
    const [a, up] = [b * 2.4 + r.next(), r.range(-0.1, 0.8)];
    const flat = Math.sqrt(1 - up * up);
    const [x, y, z] = [h.x + Math.cos(a) * flat * h.s * 1.08, h.y + up * h.s * 1.04, h.z + Math.sin(a) * flat * h.s * 1.08];
    const many = 3 + Math.floor(r.next() * 3);
    if (b >= 9 * left || y < at[1] + 0.05 || inside(x, y, z, h)) continue;
    for (let q = 0; q < many; q++) {
      const ripe = dice(b * 7 + q, Math.round(hue));
      const s = size * (0.095 + ripe * 0.03);
      const g = ball(6, 5);
      const [skin, shine] = [clay(346 + ripe * 12, 0.76, 0.36 + ripe * 0.1), clay(4, 0.75, 0.68)];
      k.add(paint(g, (v) => C.copy(skin).lerp(shine, Math.max(0, v.y * 0.8 + v.x * 0.3 - 0.45))), WHITE, { at: [x + Math.cos(q * 2.1) * s * 0.95, y - q * s * 0.55, z + Math.sin(q * 2.1) * s * 0.95], size: s });
    }
  }
}

/** The clay the tribe's things are made of: colours by the corner, mottled and thumbed a little, which shows from near by. */
export function clayMaterialOf() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vClay;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvClay = position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
varying vec3 vClay;
float clayDice(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float clayGrain(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(clayDice(i), clayDice(i + vec3(1, 0, 0)), f.x), mix(clayDice(i + vec3(0, 1, 0)), clayDice(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(clayDice(i + vec3(0, 0, 1)), clayDice(i + vec3(1, 0, 1)), f.x), mix(clayDice(i + vec3(0, 1, 1)), clayDice(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
  // It goes before it is finer than the picture.
  float clayNear = 1.0 - smoothstep(0.02, 0.09, length(fwidth(vClay)));
  float clayLump = clayGrain(vClay * 7.0) * 0.6 + clayGrain(vClay * 23.0) * 0.4;
  diffuseColor.rgb *= 1.0 + (clayLump - 0.5) * 0.42 * clayNear;`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
  {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal), r2 = cross(normal, px);
    float det = dot(px, r1);
    float high = clayLump * 0.022 * clayNear;
    vec3 grad = sign(det) * (dFdx(high) * r1 + dFdy(high) * r2);
    normal = normalize(abs(det) * normal - grad);
  }`);
  };
  return m;
}
