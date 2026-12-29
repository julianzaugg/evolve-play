// @ts-check
// Who lives on the introduction's shore, made for it alone, in the game's playful look: plump bodies, clear colours and
// bold patterns, pale bellies, big eyes, big hands and feet. There are the people, the great beasts and the grazers from
// before them, and the one that first came out of the sea. None is one of the game's own designs, and none is like one of
// ours. What a hand holds is drawn through that hand, so it can never come away from it.

import { add, between, footing, frame, joint, reached, unit } from "./film-flesh.js";
import { groundAt } from "./film-land.js";

/** @typedef {import("./film-flesh.js").Flesh} Flesh */
/** @typedef {import("./film-flesh.js").V3} V3 */
/** @typedef {import("./film-flesh.js").Path} Path */
/** @typedef {import("./film-flesh.js").Coat} Coat */
/** @typedef {ReturnType<typeof frame>} Frame */
/** What one is painted in. @typedef {{ skin: number[], mark: number[], belly: number[], trim: number[], iris: number[], beak: number[], kind: import("./film-coat.js").CoatName }} Paint */

const UP = [0, 1, 0];
const WOOD = [0.40, 0.31, 0.23];
const BONE = [0.84, 0.77, 0.63];
const HIDE = [0.40, 0.28, 0.20];
const CLOTH = [[0.46, 0.28, 0.21], [0.40, 0.36, 0.33], [0.50, 0.40, 0.28], [0.34, 0.28, 0.32]];
const BLACK = [0.03, 0.03, 0.04];

/** Two bands of one people: the same bodies, each band painted its own way. @type {Paint[]} */
export const FOLK = [
  { skin: [0.28, 0.58, 0.62], mark: [0.38, 0.32, 0.60], belly: [0.72, 0.76, 0.70], trim: [0.86, 0.42, 0.28], iris: [0.93, 0.64, 0.16], beak: [0.82, 0.74, 0.60], kind: "spots" },
  { skin: [0.76, 0.33, 0.40], mark: [0.80, 0.52, 0.30], belly: [0.84, 0.68, 0.60], trim: [0.88, 0.68, 0.30], iris: [0.40, 0.72, 0.36], beak: [0.80, 0.70, 0.56], kind: "spots" },
];

/** A little apart from the rest of its kind. @param {number[]} c @param {number} k @param {number} [much] */
const own = (c, k, much = 0.07) => c.map((v, i) => Math.max(0, Math.min(1, v * (1 + much * Math.sin(k * 7.3 + i * 0.4)) + much * 0.35 * Math.sin(k * 3.1 + i * 2.1))));

/**
 * An eye as the game's creatures have them: cream, with a clear iris, in a dark rim, under a lid. It shuts now and then.
 * @param {Flesh} flesh @param {V3} at @param {number} r @param {V3} look @param {V3} up @param {number[]} iris @param {number[]} lid @param {number} shut 0..1 @param {number} [sides]
 */
function eye(flesh, at, r, look, up, iris, lid, shut, sides = 12) {
  const l = unit(look);
  const gloss = /** @type {Coat} */ ({ kind: "eye" });
  flesh.ball(at, r, [0.80, 0.76, 0.66], sides, gloss);
  flesh.ball(add(at, l, r * 0.50), r * 0.63, iris, sides - 2, gloss);
  flesh.ball(add(at, l, r * 0.82), r * 0.36, BLACK, sides - 3, gloss);
  // Lids, above and below, and the socket it sits in.
  flesh.ball(add(add(at, l, -r * (0.32 - 0.36 * shut)), up, r * (0.36 - 0.32 * shut)), r * 1.10, lid, sides);
  flesh.ball(add(add(at, l, -r * 0.30), up, -r * 0.42), r * 1.04, lid.map((v) => v * 0.7), sides);
}
/** Whether one blinks now. @param {number} time @param {number} k */
const blink = (time, k) => Math.max(0, 1 - Math.abs(((time * 0.37 + k * 0.618) % 1) * 2.7 - 0.12) / 0.12);

/** A foot with toes that spread. @param {Flesh} flesh @param {V3} ankle @param {V3} at @param {V3} f @param {V3} r @param {number} size how long a toe is @param {number[]} skin @param {Coat} coat @param {number} toes @param {boolean} coarse */
function foot(flesh, ankle, at, f, r, size, skin, coat, toes, coarse) {
  flesh.tube([ankle, add(at, UP, size * 0.42)], [size * 0.42, size * 0.52], skin, { sides: coarse ? 5 : 8, coat });
  const n = coarse ? 1 : toes;
  for (let i = 0; i < n; i++) {
    const a = n > 1 ? (i / (n - 1) - 0.5) * 1.35 : 0;
    const way = unit(add(add([0, 0, 0], f, Math.cos(a)), r, Math.sin(a)));
    const tip = add(add(at, way, size * 1.02), UP, size * 0.22);
    flesh.tube([add(at, UP, size * 0.42), add(add(at, way, size * 0.6), UP, size * 0.36), tip], [size * 0.40, size * 0.33, size * 0.24].map((v) => v * (coarse ? 1.7 : 1)), skin, { sides: coarse ? 5 : 7, steps: coarse ? 1 : 2, coat });
    if (!coarse) flesh.tube([add(tip, way, size * 0.08), add(add(tip, way, size * 0.48), UP, -size * 0.14)], [size * 0.15, size * 0.02], BONE, { sides: 5 });
  }
}

/** A hand: a palm, and fingers that close on what it holds. @param {Flesh} flesh @param {V3} at @param {V3} along the way of the arm @param {V3} over the way its fingers lie across @param {number} size @param {number[]} skin @param {Coat} coat @param {number} shut 0..1 @param {boolean} coarse */
function hand(flesh, at, along, over, size, skin, coat, shut, coarse) {
  flesh.ball(at, size * 0.62, skin, coarse ? 5 : 8, coat);
  if (coarse) return;
  const back = unit([along[1] * over[2] - along[2] * over[1], along[2] * over[0] - along[0] * over[2], along[0] * over[1] - along[1] * over[0]]);
  for (let i = 0; i < 4; i++) {
    const thumb = i === 3;
    const root = add(add(at, over, (thumb ? 0.55 : (i - 1) * 0.42) * size), along, thumb ? 0 : size * 0.3);
    const way = unit(add(add(along, over, thumb ? 0.9 : (i - 1) * 0.35), back, thumb ? -0.4 : 0));
    const mid = add(add(root, way, size * 0.55), back, -size * 0.35 * shut);
    const tip = add(add(mid, way, size * 0.55 * (1 - 1.25 * shut)), back, -size * 0.62 * shut);
    flesh.tube([root, mid, tip], [size * 0.27, size * 0.24, size * 0.19], skin, { sides: 6, steps: 2, coat });
  }
}

/**
 * A long tool through a hand.
 * @param {Flesh} flesh @param {V3} at the hand @param {V3} way @param {number} long @param {number} thick @param {{ held?: number, point?: number, trim?: number[] }} [o] how far up it is held, 0..1; how long its point is; a tuft under it
 */
export function shaft(flesh, at, way, long, thick, { held = 0.42, point = 0.1, trim } = {}) {
  const w = unit(way);
  const [a, b] = [add(at, w, -long * held), add(at, w, long * (1 - held))];
  flesh.tube([a, b], [thick, thick * 0.85], WOOD, { sides: 6 });
  if (point > 0) flesh.tube([add(b, w, -long * point * 0.2), add(b, w, long * point * 0.35), add(b, w, long * point)], [thick * 1.2, thick * 3.2, thick * 0.2], BONE, { sides: 6, steps: 2 });
  if (trim) flesh.tube([add(b, w, -long * 0.055), add(b, w, -long * 0.015)], [thick * 2.6, thick * 1.7], trim, { sides: 6 });
}

/**
 * One of the people: short thick legs, a pear of a body, long arms with big hands, a beak, two eyes on stalks, long
 * soft ears, a crest of fronds and a stub of a tail.
 * @param {Flesh} flesh
 * @param {{
 *   path: Path, gone?: number, size?: number, k?: number, moving?: boolean, stride?: number, crouch?: number, lean?: number, tilt?: number, nod?: number, turn?: number,
 *   sit?: number, hands?: (V3 | null)[], reach?: ((at: (a: number, b: number, d?: number) => V3) => (V3 | null)[]) | null, coarse?: boolean, brace?: number, time?: number, band?: number, open?: number, dress?: boolean
 * }} o `k` which of them, for their looks; `band` 0 or 1; `brace` how far apart the feet of one who stands are; `hands` where they are to be, in the world; `reach` the same from the body's own frame; `turn` of the head; `open` of the mouth; `dress` with a belt and an apron
 * @returns {{ hands: V3[], at: (a: number, b: number, d?: number) => V3, f: V3, r: V3, u: V3, head: V3 }} so that things can be put in their hands
 */
export function person(flesh, { path, gone = 0, size = 3, k = 0, moving = true, stride = 0.66, crouch = 0, lean = 0.05, tilt = 0, nod = 0, turn = 0, sit = 0, hands, reach, coarse = false, brace = 0.09, time = 0, band = 0, open = 0, dress = true }) {
  const paint = FOLK[band];
  const [skin, trim] = [own(paint.skin, k), own(paint.trim, k + 3)];
  const p = path(gone);
  const step = stride * size;
  const phase = (gone / step) * Math.PI * 2;
  const run = moving ? Math.max(0, Math.min(1, (stride - 0.6) / 0.4)) : 0;
  const feet = [-1, 1].map((side) => (moving
    ? footing(path, gone, { stride: step, off: side < 0 ? 0 : 0.5, ahead: 0, side: side * 0.085 * size, high: (0.08 + 0.08 * run) * size, down: 0.62 - 0.18 * run })
    : { at: /** @type {V3} */ ([]), lift: 0 }));
  const lift = (0.08 + 0.08 * run) * size;
  const base = [p.x, moving ? (feet[0].at[1] - feet[0].lift * lift + feet[1].at[1] - feet[1].lift * lift) / 2 : groundAt(p.x, p.z), p.z];
  const down = frame(base, p.way, size, tilt);
  flesh.ground = base[1];
  if (!moving) feet.forEach((f, i) => {
    const side = i ? 1 : -1;
    f.at = down.at(sit ? 0.27 : side * brace, 0, side * (0.095 + 0.05 * sit));
    if (tilt < 0.05) f.at[1] = groundAt(f.at[0], f.at[2]);
  });
  const hip = 0.45 - 0.10 * crouch - 0.27 * sit + (moving ? 0.018 * Math.cos(phase * 2 + 2.6) - 0.02 * run : 0.005 * Math.sin(time * 2.1 + k) - 0.02);
  const bend = lean + 0.30 * crouch + 0.16 * run - 0.04 * sit;
  // They waddle.
  const sway = moving ? 0.030 * Math.sin(phase) : 0.008 * Math.sin(time * 0.9 + k * 2);
  const breath = 1 + 0.018 * Math.sin(time * 2.1 + k);
  /** The upper body leans from the hip. */
  const body = (/** @type {number} */ a, /** @type {number} */ b, d = 0) => {
    const [c, s] = [Math.cos(bend), Math.sin(bend)];
    return down.at(a * c + b * s - 0.01, hip + b * c - a * s, d + sway * (0.4 + b * 2));
  };
  const [sides, steps] = coarse ? [6, 1] : [14, 3];
  const coat = /** @type {Coat} */ ({ kind: paint.kind, mark: own(paint.mark, k), belly: paint.belly, grain: 17 / size });
  const limbs = /** @type {Coat} */ ({ kind: paint.kind, mark: own(paint.mark, k), grain: 17 / size });

  // Legs: short and thick, with a knee before and a heel off the ground.
  feet.forEach((f, i) => {
    const side = i ? 1 : -1;
    const top = down.at(0.0, hip + 0.01, side * 0.085);
    const ankle = reached(top, add(add(f.at, down.u, (0.085 + 0.03 * f.lift) * size), down.f, -0.03 * size), 0.468 * size);
    const knee = joint(top, ankle, 0.235 * size, 0.24 * size, add(down.f, down.r, side * (0.35 + 0.5 * sit)));
    flesh.tube([top, between(top, knee, 0.42), knee, between(knee, ankle, 0.38), ankle], [0.074, 0.076, 0.043, 0.050, 0.026].map((v) => v * size), skin, { sides: coarse ? 5 : 9, steps, coat: limbs });
    foot(flesh, ankle, f.at, unit(add(down.f, down.r, side * 0.22)), down.r, 0.070 * size, skin, limbs, 3, coarse);
  });

  // The body: a pear, with a stub of a tail.
  flesh.tube([body(-0.03, -0.05), body(0.005, 0.02), body(0.03, 0.11), body(0.02, 0.21), body(0.02, 0.30), body(0.045, 0.37)], [0.070, 0.105, 0.112 * breath, 0.112 * breath, 0.098, 0.066].map((r) => r * size), skin, { sides, steps, wide: 1.10, side: down.r, coat });
  const wag = 0.05 * Math.sin(moving ? phase + 1 : time * 1.6 + k);
  flesh.tube([body(-0.07, 0.02), body(-0.22, -0.07, wag * 0.4), body(-0.40, -0.10, wag), body(-0.60, -0.03, wag * 1.8)], [0.076, 0.048, 0.026, 0.006].map((r) => r * size), skin, { sides: coarse ? 5 : 9, steps, coat: limbs });
  if (dress) {
    flesh.tube([body(0.005, 0.015), body(0.012, 0.065)], [0.122 * size, 0.124 * size], HIDE, { sides, wide: 1.09, side: down.r, open: true });
    if (!coarse) for (const side of [0.115, -0.115]) flesh.tube([body(side, 0.03), body(side * 1.14, -0.06), body(side * 1.05 + (moving ? 0.02 * Math.sin(phase * 2) : 0), -0.16)], [0.012, 0.012, 0.010].map((r) => r * size), own(HIDE, k + 1), { sides: 6, steps: 2, wide: 6.5, side: down.r });
  }

  // A cloak of hide from the shoulders, that trails and swings.
  if (dress) {
    const blow = 0.06 * run + (moving ? 0.020 * Math.sin(phase * 2 + 1) : 0.008 * Math.sin(time * 1.3 + k * 3));
    const drop = sit ? 0.16 : 0.24;
    flesh.tube([body(0.02, 0.375), body(-0.005, 0.30), body(-0.055, 0.17), down.at(-0.085 - blow, hip - drop * 0.2), down.at(-0.115 - blow * 2, hip - drop)], [0.075, 0.122, 0.118, 0.128, 0.142].map((r) => r * size), own(CLOTH[(k * 5 + band) % CLOTH.length], k, 0.15), { sides: sides + 2, steps, wide: 1.16, side: down.r, open: true, coat: { kind: "thatch", mark: [0.16, 0.12, 0.11], grain: 5 / size, round: 13 } });
  }

  // Head: long from front to back, with a horny beak, two eyes on stalks, and a crest. It can turn and nod by itself.
  const base2 = body(0.065, 0.425);
  const [ct, st] = [Math.cos(turn), Math.sin(turn)];
  const [cn, sn] = [Math.cos(nod), Math.sin(nod)];
  const way = (/** @type {number} */ a, /** @type {number} */ b, d = 0) => {
    const [x, y] = [a * cn + b * sn, b * cn - a * sn];
    return add(add(add([0, 0, 0], down.f, x * ct - d * st), down.r, x * st + d * ct), down.u, y);
  };
  const head = (/** @type {number} */ a, /** @type {number} */ b, d = 0) => add(base2, way(a, b, d), size * 0.82);
  const side = way(0, 0, 1);
  flesh.tube([head(-0.165, 0.150), head(-0.10, 0.095), head(-0.01, 0.055), head(0.075, 0.030), head(0.120, 0.020)], [0.040, 0.082, 0.104, 0.092, 0.074].map((r) => r * size * 0.80), skin, { sides, steps, wide: 1.02, side, coat });
  // The beak: an upper part that hooks down over a lower one, which opens.
  flesh.tube([head(0.085, 0.030), head(0.170, 0.026), head(0.270, 0.002), head(0.345, -0.040)], [0.074, 0.050, 0.028, 0.008].map((r) => r * size * 0.80), paint.beak, { sides: coarse ? 6 : 12, steps, wide: 1.12, side });
  flesh.tube([head(0.055, -0.026), head(0.160, -0.028 - 0.040 * open), head(0.290, -0.040 - 0.095 * open)], [0.060, 0.036, 0.010].map((r) => r * size * 0.80), paint.beak.map((v) => v * 0.88), { sides: coarse ? 5 : 10, steps, wide: 1.15, side });
  const shut = blink(time, k);
  const look = 0.04 * Math.sin(time * 1.1 + k * 2);
  for (const d of [-1, 1]) {
    const at = head(0.055, 0.075, d * 0.083);
    eye(flesh, at, 0.037 * size, way(0.8, 0.05 + look, d), way(0, 1), paint.iris, own(skin, k + 5, 0.12), shut, coarse ? 6 : 10);
  }
  // A crest that carries on the line of the head, and a long soft ear at each side.
  const stir = 0.02 * Math.sin(time * 2.3 + k) + (moving ? 0.02 * Math.sin(phase * 2) : 0);
  for (let i = 0; i < (coarse ? 2 : 4); i++) {
    const a = -0.055 - i * 0.036;
    const b0 = 0.145 + i * 0.016;
    flesh.tube([head(a, b0), head(a - 0.06, b0 + 0.085 - i * 0.010 + stir), head(a - 0.155, b0 + 0.120 - i * 0.016 + stir * 2)], [0.020, 0.031, 0.006].map((r) => r * size * 0.80), trim, { sides: 6, steps: coarse ? 1 : 3, wide: 0.45, side });
  }
  if (!coarse) for (const d of [-1, 1]) flesh.tube([head(-0.075, 0.075, d * 0.075), head(-0.13, 0.045 + stir, d * 0.165), head(-0.20, -0.045 + stir * 2, d * 0.20), head(-0.225, -0.125 + stir * 3, d * 0.185)], [0.020, 0.040, 0.034, 0.006].map((r) => r * size * 0.80), trim, { sides: 8, steps: 3, wide: 0.35, side: way(0.5, 0, d * 0.6) });

  // Arms, to where the hands are wanted, or swinging against the legs.
  const wanted = reach ? reach((a, b, d = 0) => body(a, b, d)) : (hands ?? []);
  const made = [-1, 1].map((sign, i) => {
    const top = body(0.03, 0.295, sign * 0.110);
    const swing = moving ? 0.15 * Math.sin(phase + (sign < 0 ? 0 : Math.PI)) * (0.7 + run) : 0.02 * Math.sin(time + k + i);
    const at = reached(top, wanted[i] ?? body(sit ? 0.22 : 0.07 + swing, sit ? 0.08 : 0.02 + Math.abs(swing) * 0.25, sign * 0.20), 0.42 * size);
    const elbow = joint(top, at, 0.215 * size, 0.22 * size, add(add(add([0, 0, 0], down.f, -0.6), down.r, sign * 0.8), UP, -0.5));
    flesh.tube([top, between(top, elbow, 0.45), elbow, between(elbow, at, 0.35), at], [0.050, 0.041, 0.027, 0.034, 0.020].map((r) => r * size), skin, { sides: coarse ? 5 : 9, steps, coat: limbs });
    const along = unit(add(at, elbow, -1));
    hand(flesh, at, along, unit(add(UP, along, -along[1])), 0.058 * size, skin, limbs, wanted[i] ? 0.9 : 0.35, coarse);
    return at;
  });
  return { hands: made, at: down.at, f: down.f, r: down.r, u: down.u, head: head(0, 0.03) };
}

/**
 * One who walks with a spear upright in the hand.
 * @param {Flesh} flesh @param {Parameters<typeof person>[1]} o
 */
export function spearman(flesh, o) {
  const { gone = 0, size = 3, stride = 0.66, k = 0, band = 0 } = o;
  const phase = (gone / (stride * size)) * Math.PI * 2;
  const one = person(flesh, { ...o, reach: (at) => [null, at(0.22 + 0.03 * Math.sin(phase + k), 0.17 + 0.015 * Math.sin(phase * 2), 0.21)] });
  shaft(flesh, one.hands[1], add(add(UP, one.f, 0.10 + 0.07 * Math.sin(phase + k)), one.r, 0.08), 1.35 * size, 0.011 * size, { held: 0.40, trim: FOLK[band].trim });
  return one;
}

/** @type {Paint} */
const GREAT = { skin: [0.68, 0.34, 0.46], mark: [0.44, 0.30, 0.56], belly: [0.84, 0.66, 0.60], trim: [0.86, 0.50, 0.34], iris: [0.98, 0.72, 0.14], beak: BONE, kind: "stripes" };
/**
 * A great beast: a bell of a body hung from six stilts that bend far above it, with fronds under it, a low head
 * with a long beak, and two feelers.
 * @param {Flesh} flesh @param {{ path: Path, gone: number, size: number, k?: number, time: number }} o `size` how high its knees are, metres
 */
export function strider(flesh, { path, gone, size, k = 0, time }) {
  const p = path(gone);
  const hide = own(GREAT.skin, k, 0.12);
  const pale = GREAT.belly;
  const coat = /** @type {Coat} */ ({ kind: "spots", mark: GREAT.mark, belly: GREAT.belly, grain: 15 / size });
  flesh.ground = null;
  const y = groundAt(p.x, p.z);
  const stride = 0.52 * size;
  const phase = (gone / stride) * Math.PI * 2;
  const b = frame([p.x, y, p.z], p.way, size, 0.02 * Math.sin(phase * 2), 0.025 * Math.sin(phase));
  const bob = 0.010 * Math.sin(phase * 2 + 1);
  const at = (/** @type {number} */ a, /** @type {number} */ h, d = 0) => b.at(a, h + bob, d);
  // Body: long, deep, hung from a ridge.
  flesh.tube([at(-0.30, 0.60), at(-0.20, 0.60), at(-0.04, 0.585), at(0.12, 0.585), at(0.24, 0.61), at(0.31, 0.64)], [0.022, 0.092, 0.155, 0.142, 0.082, 0.024].map((r) => r * size), hide, { sides: 24, steps: 5, wide: 0.86, side: b.r, coat });
  flesh.tube([at(-0.14, 0.48), at(0.0, 0.455), at(0.13, 0.485)], [0.06, 0.10, 0.06].map((r) => r * size), pale, { sides: 10, steps: 2, wide: 0.85, side: b.r });
  // Plates along the ridge.
  for (let i = 0; i < 6; i++) {
    const a = -0.20 + i * 0.075;
    const h = 0.085 * Math.sin(((i + 1) / 7) * Math.PI) + 0.02;
    flesh.tube([at(a, 0.69), at(a - 0.02, 0.72 + h * 0.6), at(a - 0.055, 0.73 + h)], [0.03 * size, 0.018 * size, 0.003 * size], GREAT.trim, { sides: 7, steps: 3, wide: 0.3, side: b.r });
  }
  // Six stilts, three down at a time.
  [[0.24, 1, 0], [0.24, -1, 0.5], [0.0, 1, 0.56], [0.0, -1, 0.06], [-0.24, 1, 0.12], [-0.24, -1, 0.62]].forEach(([a, side, off]) => {
    const f = footing(path, gone, { stride, off, ahead: a * 1.25 * size, side: side * 0.30 * size, high: 0.10 * size, down: 0.66 });
    const top = at(a * 0.55, 0.64, side * 0.06);
    // Up and out from the ridge, over the knee, and down in one long bow.
    const by = (/** @type {number} */ t, /** @type {number} */ h) => {
      const v = between(top, f.at, t);
      return [v[0], y + (h + 0.05 * f.lift * (h > 0.4 ? 1 : 0.5)) * size, v[2]];
    };
    flesh.tube([top, by(0.24, 0.84), by(0.56, 0.955), by(0.88, 0.80), by(1.07, 0.42), add(f.at, UP, 0.05 * size), f.at], [0.034, 0.027, 0.022, 0.016, 0.0095, 0.008, 0.019].map((r) => r * size), hide, { sides: 10, steps: 6, coat });
  });
  // What hangs under it, and what it feels its way with.
  for (let i = 0; i < 11; i++) {
    const a = -0.17 + 0.034 * i;
    const d = 0.05 * Math.sin(i * 2.4);
    const long = 0.13 + 0.11 * Math.abs(Math.sin(i * 1.9 + k));
    const sway = 0.03 * Math.sin(time * 0.9 + i * 0.7 + phase) - 0.015;
    flesh.tube([at(a, 0.44, d), at(a + sway * 0.4, 0.44 - long * 0.5, d), at(a + sway, 0.44 - long, d * 1.2)], [0.010 * size, 0.007 * size, 0.0025 * size], pale, { sides: 5, steps: 2 });
  }
  // A head at the front of it, held low: a great eye at each side and a long bone beak.
  const nod = 0.015 * Math.sin(phase + 0.8);
  flesh.tube([at(0.22, 0.60), at(0.33, 0.575 + nod), at(0.41, 0.545 + nod)], [0.072, 0.066, 0.046].map((r) => r * size), hide, { sides: 14, steps: 3, side: b.r, coat });
  flesh.tube([at(0.40, 0.548 + nod), at(0.50, 0.515 + nod), at(0.61, 0.455 + nod), at(0.67, 0.40 + nod)], [0.043, 0.030, 0.017, 0.004].map((r) => r * size), BONE, { sides: 10, steps: 4 });
  for (const d of [-1, 1]) eye(flesh, at(0.355, 0.595 + nod, d * 0.055), 0.024 * size, add(b.f, b.r, d * 1.6), b.u, GREAT.iris, own(hide, k + 4, 0.14), blink(time * 0.6, k + 2), 12);
  for (const d of [-1, 1]) {
    const s = 0.05 * Math.sin(time * 0.6 + d + k);
    flesh.tube([at(0.33, 0.63, d * 0.03), at(0.40, 0.73 + s * 0.4, d * 0.07), at(0.51, 0.76 + s, d * 0.12), at(0.61, 0.70 + s, d * 0.15), at(0.66, 0.62 + s * 1.4, d * 0.15)], [0.018, 0.013, 0.010, 0.007, 0.004].map((r) => r * size), hide, { sides: 6, steps: 3 });
  }
}

/** Herds of two colours. @type {Paint[]} */
const HERD = [
  { skin: [0.80, 0.52, 0.30], mark: [0.62, 0.30, 0.32], belly: [0.86, 0.74, 0.56], trim: [0.40, 0.62, 0.60], iris: [0.25, 0.60, 0.85], beak: BONE, kind: "spots" },
  { skin: [0.72, 0.42, 0.30], mark: [0.50, 0.26, 0.34], belly: [0.84, 0.70, 0.54], trim: [0.42, 0.62, 0.54], iris: [0.30, 0.66, 0.60], beak: BONE, kind: "spots" },
];
/** A grazer: a barrel on four short legs, with eyes on stalks, a soft snout that sweeps the ground, and bulbs along its back. @param {Flesh} flesh @param {{ path: Path, gone: number, size: number, k?: number, time: number }} o */
export function grazer(flesh, { path, gone, size, k = 0, time }) {
  const p = path(gone);
  const paint = HERD[k % 2];
  const skin = own(paint.skin, k);
  const stride = 0.50 * size;
  const phase = (gone / stride) * Math.PI * 2;
  flesh.ground = groundAt(p.x, p.z);
  const b = frame([p.x, flesh.ground, p.z], p.way, size, 0.03 * Math.sin(phase * 2), 0.05 * Math.sin(phase));
  const coat = /** @type {Coat} */ ({ kind: paint.kind, mark: paint.mark, belly: paint.belly, grain: 12 / size });
  const limbs = /** @type {Coat} */ ({ kind: paint.kind, mark: paint.mark, grain: 12 / size });
  flesh.tube([b.at(-0.42, 0.40), b.at(-0.24, 0.45), b.at(0.0, 0.48), b.at(0.22, 0.46), b.at(0.38, 0.45)], [0.12, 0.215, 0.245, 0.205, 0.14].map((r) => r * size), skin, { sides: 16, steps: 3, wide: 1.06, side: b.r, coat });
  const graze = 0.5 + 0.5 * Math.sin(time * 0.8 + k * 2.4);
  const dip = -0.10 * graze;
  flesh.tube([b.at(0.34, 0.46), b.at(0.50, 0.43 + dip * 0.6), b.at(0.62, 0.34 + dip), b.at(0.68, 0.20 + dip), b.at(0.72, 0.12 + dip * 0.6)], [0.145, 0.135, 0.095, 0.062, 0.070].map((r) => r * size), skin, { sides: 13, steps: 3, wide: 1.1, side: b.r, coat });
  for (const d of [-1, 1]) {
    const eyeAt = b.at(0.50, 0.70 + dip * 0.6 + 0.01 * Math.sin(time * 3 + k + d), d * 0.115);
    flesh.tube([b.at(0.46, 0.52 + dip * 0.6, d * 0.07), eyeAt], [0.036 * size, 0.030 * size], skin, { sides: 7 });
    eye(flesh, eyeAt, 0.042 * size, add(b.f, b.r, d * 0.8), b.u, paint.iris, own(skin, k + 2, 0.12), blink(time, k), 10);
  }
  for (let i = 0; i < 4; i++) {
    const a = 0.20 - i * 0.16;
    const top = 0.66 + 0.055 * Math.sin((i + 0.7) * 0.75);
    const tip = b.at(a - 0.05, top + 0.12 + 0.01 * Math.sin(phase * 2 + i), 0);
    flesh.tube([b.at(a, top - 0.02), tip], [0.022 * size, 0.013 * size], skin, { sides: 6 });
    flesh.ball(tip, 0.020 * size, paint.trim, 7);
  }
  flesh.tube([b.at(-0.44, 0.42), b.at(-0.58, 0.50, 0.03 * Math.sin(phase)), b.at(-0.66, 0.62, 0.06 * Math.sin(phase))], [0.045, 0.024, 0.016].map((r) => r * size), skin, { sides: 7, steps: 2, coat: limbs });
  flesh.ball(b.at(-0.67, 0.65, 0.06 * Math.sin(phase)), 0.026 * size, paint.trim, 7);
  [[0.22, 1, 0], [0.22, -1, 0.5], [-0.24, 1, 0.55], [-0.24, -1, 0.05]].forEach(([a, side, off]) => {
    const f = footing(path, gone, { stride, off, ahead: a * size, side: side * 0.17 * size, high: 0.09 * size });
    const top = b.at(a, 0.38, side * 0.14);
    const ankle = add(f.at, UP, 0.075 * size);
    const knee = joint(top, ankle, 0.17 * size, 0.17 * size, add(b.f, b.r, side * 0.6).map((v) => v * (a > 0 ? 1 : -1)));
    flesh.tube([top, knee, ankle], [0.092, 0.066, 0.050].map((r) => r * size), skin, { sides: 9, steps: 3, coat: limbs });
    foot(flesh, ankle, f.at, b.f, b.r, 0.075 * size, skin, limbs, 2, false);
  });
}

/** @type {Paint} */
const FIRST = { skin: [0.62, 0.44, 0.62], mark: [0.32, 0.34, 0.60], belly: [0.84, 0.72, 0.66], trim: [0.34, 0.62, 0.64], iris: [0.98, 0.74, 0.16], beak: BONE, kind: "spots" };
/**
 * The one that comes out of the sea: plump and low, with three eyes on stalks and a beard of feelers, a bright sail down
 * its back and a fan of a tail, hauling itself on broad fins.
 * @param {Flesh} flesh
 * @param {{ path: Path, gone: number, size: number, float: number, heave: number, time: number }} o `float` how high it swims, above the sea; it rests on the ground where that is higher; `heave` 0..1 how far into a pull it is
 */
export function comer(flesh, { path, gone, size, float, heave, time }) {
  const p = path(gone);
  const [c, s] = [Math.cos(p.way), Math.sin(p.way)];
  const under = (/** @type {number} */ a) => Math.max(float, groundAt(p.x + c * a * size, p.z - s * a * size));
  const [back, front] = [under(-0.35), under(0.3)];
  const deep = groundAt(p.x, p.z) < -1.4;
  // Its shadow falls up the beach, towards us.
  flesh.ground = groundAt(p.x, p.z) > 0 ? Math.max(groundAt(p.x, p.z), groundAt(p.x - 1, p.z + 5)) : null;
  const tilt = Math.atan2(front - back, 0.65 * size) + (deep ? 0 : 0.12 * heave);
  const b = frame([p.x, back + (front - back) * 0.54, p.z], p.way, size, tilt, deep ? 0 : 0.06 * Math.sin(time * 2.4));
  const { skin, mark, belly, trim, iris } = FIRST;
  const coat = /** @type {Coat} */ ({ kind: "spots", mark, belly, grain: 12 / size });
  const limbs = /** @type {Coat} */ ({ kind: "spots", mark, grain: 12 / size });
  const tail = 0.10 * Math.sin(time * 3.2);
  flesh.tube([b.at(-0.70, 0.10, tail * 1.3), b.at(-0.50, 0.12, tail * 0.7), b.at(-0.24, 0.17, tail * 0.1), b.at(0.02, 0.20), b.at(0.24, 0.21), b.at(0.42, 0.21), b.at(0.54, 0.19)], [0.030, 0.075, 0.150, 0.190, 0.182, 0.150, 0.095].map((r) => r * size), skin, { sides: 18, steps: 4, wide: 1.24, side: b.r, coat });
  // No jaw: a round mouth with a beard of feelers that taste the sand.
  flesh.tube([b.at(0.50, 0.185), b.at(0.62, 0.165), b.at(0.70, 0.140)], [0.105, 0.080, 0.062].map((r) => r * size), belly, { sides: 13, steps: 3, wide: 1.2, side: b.r });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const curl = Math.sin(time * 2.4 + i * 1.7);
    const [d, h] = [Math.cos(a), Math.sin(a)];
    flesh.tube([b.at(0.69, 0.14 + h * 0.040, d * 0.055), b.at(0.76, 0.12 + h * 0.080, d * 0.105), b.at(0.82 + 0.02 * curl, 0.06 + h * 0.080, d * 0.130), b.at(0.80, 0.012 + 0.04 * Math.max(0, h) + 0.02 * curl, d * 0.150)], [0.023, 0.020, 0.014, 0.010].map((r) => r * size), i % 2 ? trim : skin, { sides: 7, steps: 3 });
  }
  for (const [a, d, r, h] of [[0.36, 1, 0.042, 0.42], [0.36, -1, 0.042, 0.42], [0.47, 0, 0.034, 0.38]]) {
    const top = b.at(a + 0.03, h + 0.012 * Math.sin(time * 2 + d), d * 0.125);
    flesh.tube([b.at(a - 0.04, 0.30, d * 0.075), b.at(a - 0.03, 0.39, d * 0.115), top], [0.040, 0.027, 0.030].map((v) => v * size), skin, { sides: 8, steps: 3, coat: limbs });
    eye(flesh, top, r * size, add(b.f, b.r, d * 0.45), b.u, iris, own(skin, 3, 0.14), blink(time * 1.3, 1 + d), 13);
  }
  for (const d of [-1, 1]) flesh.tube([b.at(0.12, 0.20, d * 0.22), b.at(0.02, 0.25, d * 0.33), b.at(-0.10, 0.24 + 0.02 * Math.sin(time * 4), d * 0.38)], [0.030, 0.050, 0.008].map((r) => r * size), trim, { sides: 7, steps: 3, wide: 0.35, side: b.u });
  // The sail: rays with a skin between them, the first of it to be seen.
  /** @type {V3[][]} */ const rays = [];
  for (let i = 0; i < 9; i++) {
    const a = 0.20 - i * 0.092;
    const h = 0.06 + 0.23 * Math.sin(((i + 0.9) / 9.4) * Math.PI);
    const foot_ = 0.36 - 0.021 * i - 0.0014 * i * i;
    const ray = [b.at(a, foot_), b.at(a - 0.04, foot_ + h * 0.6, tail * 0.05 * i), b.at(a - 0.10, foot_ + h, tail * 0.10 * i)];
    rays.push(ray);
    flesh.tube(ray, [0.017 * size, 0.012 * size, 0.004 * size], mark, { sides: 6, steps: 3 });
  }
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) flesh.patch(rays[i][j], rays[i + 1][j], j ? between(rays[i + 1][1], rays[i + 1][2], 0.82) : rays[i + 1][1], j ? between(rays[i][1], rays[i][2], 0.82) : rays[i][1], j ? [0.54, 0.58, 0.54] : trim);
  // The tail's fan.
  for (let i = 0; i < 5; i++) {
    const a = (i / 4 - 0.5) * 1.9;
    flesh.tube([b.at(-0.68, 0.10, tail * 1.3), b.at(-0.80, 0.11 + 0.12 * Math.sin(a), tail * 1.8), b.at(-0.92 + 0.05 * Math.abs(a), 0.12 + 0.24 * Math.sin(a), tail * 2.4)], [0.018, 0.046, 0.010].map((r) => r * size), i % 2 ? trim : [0.54, 0.58, 0.54], { sides: 7, steps: 3, wide: 0.25, side: b.r });
  }
  // Fins: the front pair pull nearly at once, then the hind pair push. Each is put down, and the body drawn past it.
  [[0.20, 1, 0, 1], [0.20, -1, 0.06, 1], [-0.28, 1, 0.5, 0.72], [-0.28, -1, 0.56, 0.72]].forEach(([a, side, off, long]) => {
    const top = b.at(a, 0.15, side * 0.19);
    const tip = deep
      ? b.at(a - 0.20 * long, 0.08 + 0.10 * Math.sin(time * 3 + a * 9), side * (0.19 + 0.26 * long))
      : footing(path, gone, { stride: 0.46 * size, off, ahead: (a + 0.05) * size, side: side * (0.19 + 0.20 * long) * size, high: 0.10 * size, down: 0.66 }).at;
    const elbow = add(between(top, tip, 0.55), UP, 0.085 * size * long);
    flesh.tube([top, elbow, add(tip, UP, 0.03 * size)], [0.082, 0.062, 0.050].map((r) => r * size * long), skin, { sides: 10, steps: 3, coat: limbs });
    for (let i = 0; i < 4; i++) {
      const t = (i / 3 - 0.62) * 1.5;
      const way = unit(add(add([0, 0, 0], b.r, side * Math.cos(t)), b.f, Math.sin(t)));
      flesh.tube([add(tip, UP, 0.03 * size), add(add(tip, way, 0.10 * size * long), UP, 0.028 * size), add(add(tip, way, 0.21 * size * long), UP, 0.008 * size)], [0.034, 0.040, 0.010].map((r) => r * size * long), i % 2 ? skin : trim, { sides: 7, steps: 2, wide: 0.45, side: UP });
    }
  });
  return b;
}
