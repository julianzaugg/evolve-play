// @ts-check
// Wings, drawn by code. Each is the left one, spread: x out from the shoulder, z ahead along its leading edge, y the flat
// of it. `fold` shuts it as a fan shuts, each finger or feather by how far across it is, and swings it back along the body;
// `flap` beats it from the shoulder.

import { add, bump, clamp, dial, egg, lerp, smooth, sub, sweep, through, web } from "./clay.js";
import { feather } from "./feathers.js";
import { graph, spike } from "./clay-kit.js";
import { cuff } from "./horns.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/** The shoulder's two bones: the beat, then the swing back, each spread over the root. @param {Clay} m @param {number} back how far it swings back as it folds */
function shoulder(m, back) {
  const beat = m.bone({ name: "limb.flap", pivot: [0.02, 0, 0], axis: [0, 0, 1], angle: -1.15, port: "flap" });
  const swing = m.bone({ name: "limb.0", pivot: [0.04, 0, 0], axis: [0, 1, 0], angle: back, port: "fold", parent: beat });
  /** @type {(p: V3) => [number, number]} */
  const root = (p) => (p[0] < 0.03 ? [beat, smooth(-0.08, 0.03, p[0])] : [swing, smooth(0.0, 0.16, p[0])]);
  return { beat, swing, root };
}

/** The bones' flesh: an upper arm, an elbow, a forearm, a wrist. @param {Clay} m @param {V3[]} at shoulder, elbow, wrist @param {number} thick @param {(p: V3) => [number, number]} bend */
function arm(m, at, thick, bend) {
  const c = through([add(at[0], [-0.1, 0, 0]), at[0], at[1], at[2]]);
  m.add(sweep(c, (t) => thick * (lerp(1.3, 0.72, smooth(0, 0.9, t)) + 0.28 * bump(t, 0.62, 0.05) + 0.3 * bump(t, 1, 0.05) + 0.25 * bump(t, 0.25, 0.12)), { steps: m.n(34, 14), round: m.n(13, 7), side: [0, 1, 0], cap: 3 }), { a: "skin", b: "soft", mix: (s) => 0.35 * smooth(0.3, 1, s) }, bend);
}

/**
 * A bat's wing: arm, four long fingers, and one skin over them to the flank.
 * @param {Clay} m @param {number} long @param {number} deep
 */
function batWing(m, long, deep) {
  const { swing, root } = shoulder(m, 1.0);
  const [S, E, W] = /** @type {V3[]} */ ([[0, 0, 0], [0.27 * long, 0.02, -0.07], [0.52 * long, 0, 0.13]]);
  const fan = m.bone({ name: "finger", pivot: W, axis: [0, 1, 0], angle: 1.35, port: "fold", parent: swing });
  cuff(m, 0.085, 0.1, 0.07);
  arm(m, [S, E, W], 0.062, root);
  // The fingers: from straight out along the front to down beside the flank.
  const turn = graph([[0, 0.24], [0.34, -0.42], [0.67, -0.98], [1, -1.52]]);
  const reach = graph([[0, 0.72 * long], [0.34, 0.8 * long], [0.67, 0.68 * lerp(long, deep, 0.5)], [1, 0.62 * deep]]);
  /** A place in the hand's fan. @param {number} u across, 0 the front finger @param {number} r out, of the finger's length @returns {V3} */
  const at = (u, r) => {
    const g = turn(u);
    const l = reach(u) * r;
    // Each finger bows, so the skin bellies.
    return [W[0] + l * Math.cos(g) + 0.05 * l * Math.sin(Math.PI * r) * Math.sin(g), W[1] - 0.16 * l * l, W[2] + l * Math.sin(g) + 0.1 * l * Math.sin(Math.PI * r)];
  };
  const fingers = [0, 0.34, 0.67, 1];
  /** 0 at a finger, 1 half way to the next. @param {number} u */
  const between = (u) => {
    const i = fingers.findIndex((f, k) => u <= (fingers[k + 1] ?? 2));
    const k = Math.min(2, Math.max(0, i));
    return Math.sin(Math.PI * clamp((u - fingers[k]) / (fingers[k + 1] - fingers[k])));
  };
  const skin = /** @type {import("./clay.js").Coat} */ ({ a: "membrane", b: "ray", mix: (v) => 0.25 * smooth(0.3, 0, v) + 0.2 * smooth(0.92, 1, v) });
  const hand = web(m.n(45, 20), m.n(14, 7), (u, v, h) => {
    const p = at(u, 0.015 + 0.95 * v * (1 - 0.24 * between(u) * v));
    return [p[0], p[1] + h * 0.011 - 0.045 * between(u) * v, p[2]];
  });
  let i = 0;
  m.add(hand, skin, () => [fan, 1 - hand.at[2 * i++ + 1]]);
  // The skin from the arm and the last finger to the flank.
  const inner = through([W, E, S, [0, 0, -0.02]]);
  const flank = /** @type {V3} */ ([-0.02, 0, -0.62 * deep]);
  const last = at(1, 0.94);
  const arch = web(m.n(20, 10), m.n(15, 8), (u, v, h) => {
    const a = inner(u);
    const e = /** @type {V3} */ ([lerp(last[0], flank[0], u), lerp(last[1], 0, u), lerp(last[2], flank[2], u) + 0.2 * deep * Math.sin(Math.PI * u)]);
    // Along the last finger it follows the finger.
    const f = at(1, v * 0.94);
    const p = /** @type {V3} */ (a.map((x, k) => lerp(x, e[k], v) + (f[k] - lerp(W[k], last[k], v)) * (1 - u) ** 2));
    return [p[0], p[1] - 0.09 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v * 0.8) + h * 0.011, p[2]];
  });
  let j = 0;
  m.add(arch, skin, () => {
    const [v, u] = [arch.at[2 * j], arch.at[2 * j++ + 1]];
    return [swing, 1 - 0.85 * smooth(0, 1, u) * smooth(0, 0.5, v)];
  });
  // Bones over the skin, knuckled, with a claw at each tip.
  fingers.forEach((u, k) => {
    m.add(sweep((t) => add(at(u, t * 0.98), [0, 0.006, 0]), (t) => lerp(0.042, 0.015, t ** 0.8) + 0.014 * (bump(t, 0.36, 0.035) + bump(t, 0.7, 0.03)), { steps: m.n(26, 11), round: m.n(9, 6), side: [0, 1, 0], cap: 2 }), { a: "skin", b: "soft", mix: (s) => 0.7 * smooth(0.2, 1, s) }, fan, () => 1 - u);
    const [p, q] = [at(u, 0.93), at(u, 0.99)];
    m.add(spike(m, p, sub(q, p), [0.1 - 0.4 * (k / 3), -0.3, -1], { long: 0.095, thick: 0.02, curl: 0.5, blunt: 0.1, steps: 5, round: 7 }), { a: "hornDark", b: "horn", mix: (s) => 0.5 * smooth(0.2, 1, s) }, fan, () => 1 - u);
  });
  // The thumb: a hook at the wrist, for climbing.
  m.add(egg(W, [0.052, 0.045, 0.052], m.n(8, 5), m.n(12, 7)), { a: "skin", b: "soft", mix: () => 0.4 }, swing);
  m.add(sweep(through([W, add(W, [0.03, 0.01, 0.08]), add(W, [0.0, 0.02, 0.15])]), (t) => lerp(0.032, 0.022, t), { steps: m.n(8, 4), round: m.n(9, 6), cap: 2 }), { a: "skin", b: "soft", mix: () => 0.5 }, swing);
  m.add(spike(m, add(W, [0.0, 0.02, 0.14]), [-0.2, 0, 1], [1, 0, -0.2], { long: 0.12, thick: 0.026, curl: 0.7, blunt: 0.06, steps: 7, round: 9 }), { a: "hornDark", b: "horn", mix: (s) => 0.4 * smooth(0.3, 1, s) }, swing);
}

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const WINGS = {
  skinWing(m, a, b) {
    batWing(m, dial(a, 0.78, 1.1, 1.5), dial(b, 0.6, 0.95, 1.3));
  },

  // The same wing as a bat or a pterosaur walks with it: shut, the fingers laid back along the arm.
  foldedWing(m, a, b) {
    batWing(m, dial(a, 0.78, 1.1, 1.5), dial(b, 0.6, 0.95, 1.3));
    m.pose("fold", 0.94, "spread");
  },

  // A bird's: eight long feathers fanned from the hand, six along the forearm, two rows of small ones over their roots.
  featherWing(m, a, b) {
    const long = dial(a, 0.75, 1.05, 1.45);
    const broad = dial(b, 0.75, 1, 1.32);
    const { swing, root } = shoulder(m, 1.05);
    const [S, E, W] = /** @type {V3[]} */ ([[0, 0, 0], [0.24 * long, 0.02, -0.1], [0.5 * long, 0, 0.06]]);
    const fan = m.bone({ name: "hand", pivot: W, axis: [0, 1, 0], angle: 1.3, port: "fold", parent: swing });
    cuff(m, 0.095, 0.115, 0.075);
    arm(m, [S, E, W], 0.078, root);
    // The hand: a thick rounded leading edge.
    m.add(sweep(through([W, add(W, [0.13 * long, 0, 0.02]), add(W, [0.25 * long, 0, -0.03])]), (t) => lerp(0.066, 0.034, t), { steps: m.n(12, 6), round: m.n(12, 7), side: [0, 1, 0], cap: 4 }), { a: "skin", b: "soft", mix: () => 0.3 }, fan);
    const up = /** @type {V3} */ ([0, 1, 0]);
    // The long ones, each over the next one in.
    const n = 8;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const g = lerp(0.1, -1.42, u ** 0.92);
      const from = add(W, [lerp(0.22, 0, u) * long, 0.012 - 0.016 * u, lerp(-0.02, -0.02, u)]);
      feather(m, from, [Math.cos(g), 0, Math.sin(g)], up, { long: long * lerp(0.62, 0.52, u) * (1 - 0.15 * (1 - u) ** 6) * lerp(1, broad, u), wide: 0.075 * lerp(1, 1.1, u) * broad ** 0.5, bow: 0.12, thick: 0.017, tip: lerp(0.35, 0.8, u), coat: { a: "skin", b: "plateDark", mix: (s) => 0.75 * smooth(0.55, 0.95, s) } }, fan, () => 1 - u);
    }
    // The shorter ones, in a row back from the forearm.
    const lower = through([W, E, S]);
    for (let i = 0; i < 6; i++) {
      const u = (i + 0.6) / 6;
      const p = lower(u * 0.94);
      feather(m, add(p, [0, -0.012, -0.01]), [0.08 - 0.22 * u, 0, -1], up, { long: 0.46 * broad * (1 - 0.18 * u), wide: 0.082 * long ** 0.5, bow: 0.1, thick: 0.017, tip: 0.85, coat: { a: "skin", b: "plateDark", mix: (s) => 0.6 * smooth(0.6, 0.95, s) } }, swing, (t) => smooth(0, 0.1, p[0]) * (1 - 0.3 * u * t));
    }
    // Two rows of small round ones over the roots, on both faces.
    for (const [row, size] of /** @type {const} */ ([[0, 0.24], [1, 0.155]])) {
      for (let i = 0; i < 9; i++) {
        const u = (i + (row ? 0.5 : 0)) / 9;
        const onHand = u < 0.36;
        const p = onHand ? add(W, [lerp(0.22, 0, u / 0.36) * long, 0, 0]) : lower((u - 0.36) / 0.68);
        const g = onHand ? lerp(-0.1, -1.1, u / 0.36) : lerp(-1.25, -1.7, (u - 0.36) / 0.64);
        for (const side of [1, -1]) feather(m, add(p, [0, side * (0.034 + 0.016 * row), 0.035 * row]), [Math.cos(g), side * 0.1, Math.sin(g)], [0, side, 0], { long: size * broad ** 0.6, wide: 0.062, bow: 0.2, thick: 0.015, tip: 0.9, quill: false, coat: { a: "skin", b: "soft", mix: (s) => 0.25 + 0.6 * smooth(0.3, 0.9, s) } }, onHand ? fan : swing, () => (onHand ? 1 - u : smooth(0, 0.1, p[0])));
      }
    }
  },

  // A penguin's or a kiwi's: a short thick paddle in overlapping scales of feather.
  stubWing(m, a, b) {
    const long = dial(a, 0.42, 0.62, 0.92);
    const wide = dial(b, 0.12, 0.165, 0.23);
    const mid = through([[-0.1, 0, 0.02], [0.3 * long, 0.01, 0.03], [0.7 * long, 0.02, -0.02], [long, 0.02, -0.14 * long]]);
    const width = graph([[0, 0.11], [0.2, 0.125], [0.5, wide], [0.8, wide * 0.8], [1, wide * 0.36]]);
    const thick = graph([[0, 0.1], [0.3, 0.075], [1, 0.03]]);
    const beat = m.bone({ name: "limb.0", pivot: [0.02, 0, 0], axis: [0, 0, 1], angle: -1.1, port: "flap" });
    const share = (/** @type {number} */ x) => smooth(-0.05, 0.14, x);
    m.add(sweep(mid, (t, g) => width(t) * (1 + 0.12 * Math.cos(g)), { steps: m.n(22, 10), round: m.n(20, 10), flat: (t) => thick(t) / width(t), cap: 4 }), "skin", beat, (_s, _t, p) => share(p[0]));
    const rows = m.fine > 0.4 ? 8 : 5;
    for (let k = rows - 1; k >= 0; k--) {
      const t = lerp(0.24, 0.98, k / (rows - 1));
      const p = mid(t);
      const n = Math.max(3, Math.round((width(t) / wide) * 5));
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n) * 2 - 1;
        for (const side of [1, -1]) {
          const y = thick(t) * Math.sqrt(1 - 0.8 * u * u) * side;
          feather(m, [p[0] - 0.05, p[1] + y * 0.99, p[2] + u * width(t) * 0.92], [1, side * 0.1, -0.12], [0, side, 0.15 * u], { long: 0.135 * long ** 0.4, wide: (width(t) / n) * 1.25, bow: 0.12, thick: 0.013, tip: 0.9, quill: false, coat: { a: "skin", b: side > 0 ? "plateDark" : "soft", mix: (s) => (side > 0 ? 0.35 : 0.75) * smooth(0.4, 0.95, s) } }, beat, () => share(p[0]));
        }
      }
    }
  },

  // A dragonfly's: one long clear blade, a thick vein in front, a net of raised ones behind it, a dark spot by the tip.
  thinWing(m, a, b) {
    const long = dial(a, 0.85, 1.35, 1.95);
    const wide = dial(b, 0.1, 0.15, 0.215);
    const beat = m.bone({ name: "limb.0", pivot: [0.03, 0, 0], axis: [0, 0, 1], angle: -1.2, port: "flap" });
    const share = (/** @type {number} */ x) => smooth(-0.02, 0.09, x);
    cuff(m, 0.055, 0.065, 0.06);
    // Narrow at the root, broad past the middle, round at the end.
    const half = graph([[0, 0.028], [0.1, 0.045], [0.4, wide * 0.92], [0.7, wide], [1, wide * 0.9]]);
    const round = (/** @type {number} */ u) => Math.sqrt(Math.max(0, 1 - clamp((u - 0.86) / 0.14) ** 2.2));
    const front = (/** @type {number} */ u) => half(u) * (round(u) - 0.55 * smooth(0, 0.4, u));
    const depth = (/** @type {number} */ u) => Math.max(0.006, 2 * half(u) * round(u));
    /** A place in the blade: `u` along, `v` back from the front edge. @param {number} u @param {number} v @returns {V3} */
    const at = (u, v) => [-0.05 + u * (long + 0.05), 0.03 * Math.sin(Math.PI * u) - 0.05 * u * u + 0.012 * Math.sin(v * 9), front(u) - v * depth(u)];
    m.add(web(m.n(40, 18), m.n(11, 6), (u, v, h) => add(at(u, v), [0, 1, 0], h * 0.0075)), { a: "membrane", b: "plateDark", mix: (v, u) => 0.9 * Math.exp(-(((u - 0.84) / 0.045) ** 2) - ((v - 0.16) / 0.11) ** 2) + 0.12 }, beat, (_s, _t, p) => share(p[0]));
    /** A vein between two places. @param {(t: number) => [number, number]} c @param {number} r @param {number} steps */
    const vein = (c, r, steps) => m.add(sweep((t) => at(...c(t)), (t) => r * (1 - 0.45 * t), { steps: m.n(steps, 3), round: m.n(7, 5), side: [0, 1, 0], cap: 1 }), "ray", beat, (_s, _t, p) => share(p[0]));
    vein((t) => [t * 0.985, 0.0], 0.026, 22);
    // Down the wing, fanning from the root.
    const runs = [[0.09, 0.22], [0.2, 0.46], [0.36, 0.72], [0.6, 0.93]];
    const run = (/** @type {number[]} */ r, /** @type {number} */ u) => lerp(r[0], r[1], smooth(0, 0.75, u));
    for (const [k, r] of runs.entries()) vein((t) => [lerp(0.04, 0.95 - 0.05 * k, t), run(r, lerp(0.04, 0.95 - 0.05 * k, t))], 0.016, 18);
    vein((t) => [lerp(0.06, 0.99, t), 0.99], 0.013, 20);
    // And across, stepped like brickwork.
    const lines = [() => 0, ...runs.map((r) => (/** @type {number} */ u) => run(r, u)), () => 0.99];
    if (m.fine > 0.4) {
      for (let k = 0; k < 5; k++) {
        const n = 4 + (k % 2);
        for (let i = 0; i < n; i++) {
          const u = 0.24 + (0.64 * (i + (k % 2 ? 0 : 0.5))) / (n - 0.5);
          vein((t) => [u + 0.03 * t, lerp(lines[k](u), lines[k + 1](u), t)], 0.0125, 3);
        }
      }
    }
  },
};
