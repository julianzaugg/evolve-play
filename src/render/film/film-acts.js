// @ts-check
// What those who live on the introduction's shore do in each of its ages. Everyone goes along the shore or inland,
// never into the sea, and nobody stops being there while they are in view.

import { add, away, between, unit } from "./film-flesh.js";
import { FOLK, comer, grazer, person, shaft, spearman, strider } from "./film-folk.js";
import { edgeAt, groundAt } from "./film-land.js";
import { curve, ease } from "./voyage.js";

/** @typedef {import("./film-flesh.js").Flesh} Flesh */
/** @typedef {import("./film-flesh.js").V3} V3 */
/** @typedef {import("./film-flesh.js").Path} Path */
/** @typedef {import("./film-bits.js").Flames} Flames */
/** What an act has to work with. @typedef {{ flesh: Flesh, flames: Flames, lit: (k: number, x: number, y: number, z: number, much: number) => void }} Stage */

const WOOD = [0.40, 0.31, 0.23];
const HIDE = [0.46, 0.35, 0.26];
const ROPE = [0.55, 0.47, 0.34];

/** Along the shore. @param {number} from how far ahead it starts @param {number} back from the water's edge @param {number} toward 1 away from the camera, -1 towards it @returns {Path} */
export const beach = (from, back, toward) => (gone) => {
  const d = from + toward * gone * 0.985;
  const slope = (edgeAt(d + 3) - edgeAt(d - 3)) / 6;
  return { x: edgeAt(d) - back, z: -d, way: Math.atan2(toward, slope * toward) };
};
/** Straight on. @param {number} x @param {number} z @param {number} way @returns {Path} */
export const straight = (x, z, way) => (gone) => ({ x: x + Math.cos(way) * gone, z: z - Math.sin(way) * gone, way });
/** The way from one place to another. @param {V3} a @param {V3} b */
const toward = (a, b) => Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
const on = (/** @type {number} */ x, /** @type {number} */ z, up = 0) => [x, groundAt(x, z) + up, z];

/** Something comes up out of the sea. @param {Stage} stage @param {number} s @returns {{ x: number, z: number, wake: number }} where the water is stirred, and how much */
export function ashore({ flesh }, s) {
  const size = 8;
  // From right under the water, 34 m out; it breaks the surface, and then it is all weight.
  const gone = curve([[3.2, 0], [4.2, 15], [5, 23.5], [5.7, 28.8], [6.5, 33.6], [7.3, 38.2], [8.2, 42.8], [8.8, 45.6]]);
  const d = 72;
  const path = straight(edgeAt(d) + 34, -d, Math.PI - 0.16);
  const heave = 0.5 + 0.5 * Math.sin((gone(s) / (0.46 * size)) * Math.PI * 2);
  comer(flesh, { path, gone: gone(s), size, float: -4, heave, time: s });
  const p = path(gone(s) + 2);
  const depth = -groundAt(p.x, p.z);
  return { x: p.x, z: p.z, wake: ease(0, 0.9, depth) * (1 - 0.5 * ease(2.6, 3.6, depth)) };
}

/** Great beasts, and a herd about their feet. @param {Stage} stage @param {number} s */
export function tall({ flesh }, s) {
  const t = s - 7.5;
  [[250, 17, 40, 5], [430, 118, 54, 5.6], [262, 92, 30, 4.4]].forEach(([from, back, size, pace], k) => strider(flesh, { path: beach(from, back, -1), gone: t * pace + k * 13, size, k, time: s }));
  for (let k = 0; k < 9; k++) {
    const pace = 3 + 0.12 * Math.sin(k * 3);
    grazer(flesh, { path: beach(80 + k * 8.5, 9 + ((k * 11) % 24), -1), gone: t * pace, size: 4.6 + (k % 4) * 0.7 - (k % 5 === 4 ? 2.2 : 0), k, time: s });
  }
}

/** A few who go on through the ice, bent into the wind, and one who falls behind. @param {Stage} stage @param {number} s */
export function trek({ flesh }, s) {
  const t = s - 18.8;
  [[0, 0, 3.6], [4.4, 1.2, 3.3], [7, -0.7, 2.1], [9.6, 0.5, 3.4], [18, 0.2, 3.2]].forEach(([behind, side, size], k) => {
    person(flesh, { path: beach(84, 10 + side, -1), gone: t * (k === 4 ? 1.25 : 1.7) + 14 - behind, size, k, time: s, stride: 0.52, lean: 0.26 + 0.05 * Math.sin(s * 0.9 + k), nod: 0.34, crouch: 0.22, reach: (at) => [at(0.15, 0.20, -0.05), at(0.15, 0.17, 0.05)] });
  });
}

/** A band with spears, going along the shore. @param {Stage} stage @param {number} s */
export function together({ flesh }, s) {
  const t = s - 23.2;
  [[0, 0, 3.8, 1], [4.2, 1.9, 3.5, 1], [7.6, -0.6, 3.7, 1], [9.6, 1.9, 2.1, 0], [12.4, 0.2, 3.4, 1], [16.2, 1.9, 3.6, 1], [18.2, 0, 1.9, 0]].forEach(([behind, side, size, armed], k) => {
    const o = { path: beach(79, 7.5 + side, -1), gone: t * 2.7 - behind + 7, size, k, time: s, turn: k === 2 ? 0.5 * Math.sin(s) : 0 };
    if (armed) spearman(flesh, o);
    else person(flesh, { ...o, stride: 0.74, open: 0.4 + 0.4 * Math.sin(s * 2 + k) });
  });
}

/** The first fire, and those round it. @param {Stage} stage @param {number} s @param {number} shown */
export function hearth({ flesh, flames, lit }, s, shown) {
  const [x, z] = [edgeAt(66) - 13, -66];
  const y = groundAt(x, z);
  const high = (0.85 + 0.15 * Math.sin(s * 9) * Math.sin(s * 5.3)) * shown;
  // Logs, laid to a point.
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05;
    flesh.tube([[x + Math.cos(a) * 1.1, y + 0.08, z + Math.sin(a) * 1.1], [x + Math.cos(a) * 0.12, y + 0.75, z + Math.sin(a) * 0.12]], [0.11, 0.08], WOOD, { sides: 6 });
  }
  for (let k = 0; k < 12; k++) {
    const f = (s * 0.8 + k / 12) % 1;
    flames.add(x + 0.55 * Math.sin(k * 5 + s * 3) * (1 - f), y + 0.5 + f * 2.6, z, 2.6 * (1 - f * 0.65), 0.40 * (1 - f) * high, -1);
    flames.add(x + 0.4 * Math.sin(k * 7 + s * 4) * (1 - f), y + 0.4 + f * 1.6, z, 1.4 * (1 - f * 0.6), 0.8 * (1 - f) * high, -1);
  }
  for (let k = 0; k < 14; k++) {
    const f = (s * 0.23 + k * 0.071) % 1;
    flames.add(x + Math.sin(k * 9 + f * 6) * (0.4 + 2 * f), y + 1 + f * 9, z, 0.2, 0.9 * (1 - f) * shown, 0.5);
  }
  lit(0, x, y + 2, z, 46 * high);
  // Most sit. One stands and tells it, with both arms.
  [[3.05, 1, 3.0], [3.65, 1, 3.1], [2.45, 1, 1.9], [0.1, 0, 3.2], [-0.55, 1, 3.0], [1.2, 1, 2.9], [0.75, 1, 1.8], [4.3, 1, 3.0]].forEach(([a, sit, size], k) => {
    const r = 4.7 + 0.5 * Math.sin(k * 5);
    const [px, pz] = [x + Math.cos(a) * r, z - Math.sin(a) * r];
    const told = Math.sin(s * 1.5);
    person(flesh, {
      path: straight(px, pz, a + Math.PI), moving: false, sit, size, k: k + 1, time: s, nod: sit ? -0.16 : 0.05, open: sit ? 0.15 : 0.6 + 0.4 * Math.sin(s * 5), lean: sit ? 0.12 : 0.08, brace: 0.09,
      reach: sit ? (at) => [at(0.27, 0.06, -0.12), at(0.27, 0.06, 0.12)] : (at) => [at(0.22 + 0.05 * told, 0.36 + 0.12 * told, -0.30), at(0.20 - 0.04 * told, 0.44 - 0.10 * told, 0.32)],
    });
  });
}

/** A rib of a hut: both its feet, and how high it stands. @param {V3} foot @param {V3} across @param {V3} up @param {number} wide @param {number} high */
const rib = (foot, across, up, wide, high) => (/** @type {number} */ t) => {
  const a = Math.PI * t;
  return add(add(foot, across, (Math.cos(a) * wide) / 2), up, Math.sin(a) ** 0.8 * high);
};

/** They raise a hut: ribs already up, and one more being hauled up by ropes and pushed from behind. @param {Stage} stage @param {number} s */
export function raising({ flesh }, s) {
  const t = s - 32;
  const [d, back] = [58, 13.5];
  const base = on(edgeAt(d) - back, -d);
  // The line of the hut: across the view, and inland.
  const along = unit([-1, 0, 0.22]);
  const across = [-along[2], 0, along[0]];
  const way = Math.atan2(-along[2], along[0]);
  const [wide, high] = [5.6, 5.4];
  const angle = 0.42 + 1.12 * ease(0.2, 4.1, t);
  flesh.ground = base[1];
  const draw = (/** @type {(t: number) => V3} */ r, thick = 0.13) => flesh.tube(Array.from({ length: 11 }, (_, k) => r(k / 10)), Array(11).fill(thick), WOOD, { sides: 7, steps: 2 });
  // Those that stand, lashed to a ridge, the first of them already under hides.
  const foot = (/** @type {number} */ k) => add(base, along, k * 1.75);
  for (let k = 1; k < 5; k++) draw(rib(foot(k), across, [0, 1, 0], wide, high * (k === 4 ? 0.9 : 1)));
  for (const f of [0.28, 0.5, 0.72]) flesh.tube([1, 2, 3, 4].map((k) => rib(foot(k), across, [0, 1, 0], wide, high * (k === 4 ? 0.9 : 1))(f)), [0.08, 0.08, 0.08, 0.08], WOOD, { sides: 6 });
  // (Each hide is a broad flat strip from rib to rib, lapped over the one below.)
  for (const [from, to] of [[3, 0.98], [2, 0.42]]) for (let j = 0; j < 14 * to; j++) {
    const at = (/** @type {number} */ k, /** @type {number} */ v) => rib(foot(k), across, [0, 1, 0], wide * 1.05, high * (k === 4 ? 0.93 : 1.03))(1 - v);
    const f = (j + 0.5) / 14;
    const lap = unit(add(at(from, f + 0.03), at(from, f - 0.03), -1));
    flesh.tube([at(from, f), at(from + 1, f)], [0.07, 0.07], j % 3 ? HIDE : [0.54, 0.43, 0.32], { sides: 6, wide: 7.5, side: lap });
  }
  // The one going up. It turns about its feet.
  const lie = add([0, Math.sin(angle), 0], along, -Math.cos(angle));
  const moving = rib(foot(0), across, lie, wide, high);
  draw(moving, 0.14);
  const top = moving(0.5);
  // Those who haul stand beyond, and walk back as it comes. The rope stays as long as it is.
  const rope = 15.5;
  [[0.62, 0, -1.6], [0.5, 1.7, 0.2], [0.38, 0.4, 1.9]].forEach(([f, more, side], k) => {
    const from = moving(f);
    const size = 3.5 + 0.14 * Math.sin(k * 4);
    const reachAt = (/** @type {number} */ x) => away(from, add(add(base, along, x), [across[0] * side, 1.75, across[2] * side]));
    let x = 10;
    for (let n = 0; n < 24; n++) x += (rope + more - reachAt(x)) * 0.7;
    const start = add(base, across, side);
    const heave = 0.5 + 0.5 * Math.sin(s * 3.4 - k * 0.25);
    // They go backwards, with their faces to the work.
    const one = person(flesh, {
      path: (gone) => ({ x: start[0] - along[0] * gone, z: start[2] - along[2] * gone, way: way + Math.PI }), gone: -x, size, k, time: s, stride: 0.5, crouch: 0.55 + 0.25 * heave, lean: -0.62 - 0.12 * heave,
      reach: (at) => [at(0.33 - 0.05 * heave, 0.24, -0.03), at(0.23 - 0.05 * heave, 0.19, 0.03)],
    });
    flesh.tube([from, between(from, one.hands[0], 0.5).map((v, i) => v - (i === 1 ? 0.12 : 0)), one.hands[0], one.hands[1], add(one.hands[1], [-one.f[0] * 0.8, -1.35, -one.f[2] * 0.8])], [0.04, 0.04, 0.04, 0.04, 0.03], ROPE, { sides: 5, steps: 3 });
  });
  // Those who push are under it, and go in with it, hands on the wood.
  [0.24, 0.76].forEach((f, k) => {
    const size = 3.5;
    const hold = moving(f);
    const held = Math.min(1, 2.75 / Math.max(0.1, hold[1] - base[1]));
    const at = add(between(foot(0), hold, held), across, (k ? 1 : -1) * 0.0);
    const stand = add(at, along, -0.75);
    const place = add([stand[0], 0, stand[2]], along, 0);
    const start = add(place, along, -20);
    person(flesh, {
      path: straight(start[0], start[2], way), gone: 20, moving: false, open: 0.5, brace: 0.15, size, k: k + 4, time: s, crouch: 0.15, lean: 0.34, nod: -0.4,
      hands: [add(at, across, -0.22), add(at, across, 0.22)],
    });
  });
  // One directs it, and two bring another rib on their shoulders.
  const seer = on(base[0] + 5.5, base[2] + 5);
  person(flesh, { path: straight(seer[0], seer[2], toward(seer, top) + 0.1), moving: false, size: 3.6, k: 1, open: 0.8, time: s, reach: (at) => [null, at(0.20, 0.42 + 0.05 * Math.sin(s * 3.4), 0.14)] });
  const carry = beach(84, 21, -1);
  const gone = t * 2.1 + 2;
  const pair = [0, 6].map((behind, k) => person(flesh, { path: carry, gone: gone + 6 - behind, size: 3.5, k: k + 2, time: s, reach: (at) => [null, at(0.12, 0.34, 0.24)] }));
  const [a, b] = pair.map((one) => add(one.hands[1], [0, 0.06, 0]));
  const line = unit(add(a, b, -1));
  flesh.tube([add(b, line, -1.6), b, add(between(a, b, 0.5), [0, -0.14, 0]), a, add(a, line, 1.6)], [0.11, 0.13, 0.14, 0.13, 0.10], WOOD, { sides: 7, steps: 2 });
}

/** What burns: a line of fire on the ground behind them, that they are seen against, and the homes nearest. @param {Stage} stage @param {number} s @param {number} shown @param {number} t */
function blaze({ flames, lit }, s, shown, t) {
  /** @type {[number, number, number, number][]} how far, how far back, how big, when */
  const at = [[98, 12, 1, 0.2], [101, 25, 0.8, 0.9], [96, 38, 0.9, -0.5], [150, 34, 2.6, -1], [178, 62, 3, 0.6], [215, 30, 3, 1.5]];
  at.forEach(([d, back, size, from], k) => {
    const much = shown * ease(from, from + 1.2, t);
    const [x, y, z] = on(edgeAt(d) - back, -d);
    const beat = 1 + 0.2 * Math.sin(s * 8 + k * 3) * Math.sin(s * 4.3 + k);
    const tongues = Math.round(5 + 3 * size);
    for (let n = 0; n < tongues * 8; n++) {
      const i = n % tongues;
      const g = (s * 0.9 + Math.floor(n / tongues) / 8 + Math.sin(i * 7 + k) * 0.5 + 0.5) % 1;
      const across = ((i + 0.5) / tongues - 0.5) * 6.4 * size;
      const up = (1.8 + 2.4 * Math.abs(Math.sin(i * 2.3 + k + s * 1.7))) * (0.6 + 0.6 * size);
      flames.add(x + across * (1 - 0.3 * g) + 0.5 * Math.sin(s * 4 + i * 2 + g * 5) * g, y + 0.5 + g * up, z, 3.4 * (0.6 + 0.5 * size) * beat * (1 - 0.72 * g), 0.30 * (1 - g) * much, -1);
    }
    lit(k, x, y + 9 + size, z + 4, (k < 3 ? 620 : 300) * much * beat);
  });
}

/** A round painted shield on the left arm. @param {Flesh} flesh @param {V3} hand @param {V3} f @param {number} size @param {number} k */
function shield(flesh, hand, f, size, k) {
  const at = (/** @type {number} */ d) => add(hand, f, d * size);
  const face = [[0.52, 0.41, 0.26], [0.56, 0.50, 0.42], [0.46, 0.28, 0.22]][k % 3];
  flesh.tube([at(0.045), at(0.062), at(0.085)], [0.205, 0.215, 0.15].map((v) => v * size), WOOD, { sides: 16, steps: 1 });
  flesh.tube([at(0.066), at(0.098)], [0.178 * size, 0.12 * size], face, { sides: 16 });
  flesh.tube([at(0.09), at(0.13)], [0.075 * size, 0.04 * size], [0.20, 0.36, 0.50], { sides: 10 });
}

/**
 * Two lines, that close and break. One comes from inland, bare, with long spears; the other stands before its town with shields.
 * @param {Stage} stage @param {number} s @param {number} shown
 */
export function battle({ flesh, flames, lit }, s, shown) {
  const t = s - 40.35;
  blaze({ flesh, flames, lit }, s, shown, t);
  const met = 2.1;
  const [files, ranks] = [7, 3];
  for (const ours of [true, false]) for (let i = 0; i < files; i++) for (let j = 0; j < ranks; j++) {
    const k = i * 3 + j * 7 + (ours ? 100 : 0);
    const odd = Math.sin(k * 12.9) * 0.5 + 0.5;
    const d = 55 + i * 5.2 + 1.5 * Math.sin(k * 2.3);
    // Where the two meet, in from the water.
    const line = edgeAt(d) - 21 + 1.6 * Math.sin(i * 1.3);
    const stand = 2.0 + j * 3.6 + 0.8 * odd;
    const size = 3.4 + 0.25 * Math.sin(k * 5);
    const falls = j < 2 && odd > (ours ? 0.72 : 0.5) ? met + 0.5 + 2.2 * ((odd * 7) % 1) : 99;
    const down = ease(falls, falls + 0.75, t);
    // The bare ones run in, and at the end those who are left give way.
    const came = curve([[0, 27 + 3 * odd], [met - 0.1, 0], [3.3, -0.7], [4.4, 0.4], [5, 3.2], [6.2, 11]]);
    const push = curve([[0, 0], [met, 0], [3.3, 0.7], [4.4, -0.4], [5, -1.6], [6.2, -5]]);
    const when = Math.min(t, falls);
    const off = ours ? push(when) : came(when);
    const speed = (ours ? push(when + 0.05) - push(when - 0.05) : came(when + 0.05) - came(when - 0.05)) / 0.1;
    const x = ours ? line + stand + off : line - stand - off;
    const z = -d;
    // The way each goes is along x; how far it has gone is where it is.
    const flee = !ours && t > 4.7 && falls > 90;
    const way = (ours !== flee ? Math.PI : 0) + 0.12 * Math.sin(k);
    const sign = Math.cos(way) > 0 ? 1 : -1;
    const path = (/** @type {number} */ gone) => ({ x: sign * gone, z, way });
    const walks = Math.abs(speed) > 0.6 && falls > t;
    const thrust = t > met - 0.2 && falls > t && !flee && j < 2 ? Math.max(0, Math.sin(s * (4.2 + odd) + k * 1.9)) ** 3 : 0;
    const guard = flee ? 0 : ease(met - 1.2, met - 0.3, t);
    const one = person(flesh, {
      path, gone: x * sign, size, k: ours ? k % 2 + 1 : (k % 2) * 3, time: s, moving: walks, stride: walks && Math.abs(speed) > 5 ? 1.0 : 0.6, band: ours ? 0 : 1, open: guard * 0.9, brace: 0.13 + 0.05 * thrust,
      crouch: 0.10 * guard * (1 - down) + 0.10 * thrust, nod: -0.12 * guard, lean: 0.06 + 0.07 * guard + 0.16 * thrust + (flee ? 0.2 : 0), tilt: down * 1.42, coarse: i > 2 || j > 0,
      reach: (at) => [ours ? at(0.26, 0.15, -0.16) : at(0.24 + 0.16 * thrust, 0.14, 0.02), at(0.04 + 0.28 * thrust - 0.05 * guard, 0.13 + 0.10 * guard, 0.22)],
    });
    // Levelled at whoever is before them; upright while they come, and in the rear.
    const level = guard * (j < 2 ? 1 : 0.25);
    const aim = add(add(one.f, one.u, 1.6 * (1 - level) + 0.10 - 0.10 * thrust), one.r, -0.12 * level);
    if (falls > t - 0.1 || down < 1) shaft(flesh, one.hands[1], aim, 1.5 * size, 0.010 * size, { held: 0.40, point: 0.12, trim: FOLK[ours ? 0 : 1].trim });
    else {
      const lie = on(x + sign * 1.2, z + 0.8, 0.06);
      shaft(flesh, lie, [Math.sin(k), 0.01, Math.cos(k)], 1.5 * size, 0.010 * size, { held: 0.4, point: 0.12 });
    }
    if (ours) shield(flesh, one.hands[0], one.f, size, k);
    // Torches in the rear ranks.
    if (j === 2 && i % 2 === 0) {
      const lamp = one.at(0.05, 1.18, -0.13);
      shaft(flesh, one.hands[0], add(lamp, one.hands[0], -1), away(lamp, one.hands[0]) * 1.2, 0.014 * size, { held: 0.15, point: 0 });
      flames.add(lamp[0], lamp[1] + 0.15, lamp[2], 2.2 + 0.3 * Math.sin(s * 9 + k), 0.7 * shown, 0.3);
    }
  }
}
