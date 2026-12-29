// @ts-check
// Beaks and bills, drawn by code: two hollow shells of horn, each along the line of its cutting edge, with a tongue and a
// throat between them. They face along x with z up, hinged at the origin, as the beak rigblocks do, and carry no collar:
// the skin of the face rises to meet them. The plain beak is in mouths.js.

import { bump, cross, dial, egg, moved, lerp, relief, scatter, smooth, sub, surface, sweep, through, unit } from "./clay.js";
import { graph, placed, spike } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * @typedef {object} Shell one half of a bill
 * @property {[number, number][]} edge the line of its cutting edge from behind the hinge to its tip, `[x, z]`
 * @property {[number, number][]} high how high it stands off that line, by share of its length
 * @property {[number, number][]} wide its half width, the same
 * @property {number} [square] how boxy it is across: 0.5 boxy, 1 round, over 1 keeled
 * @property {(s: number, g: number, p: V3) => number} [dent] raises or presses its outside; `g` 0 along the ridge, 1 at the edge
 */

/** How much of the way round a section is its outside. */
const OUT = 0.64;

/**
 * Draw one shell. @param {Clay} m @param {Shell} o @param {number} way 1 upper, -1 lower @param {import("./clay.js").Coat} coat @param {number} bone @param {[number, number]} [size] rows and columns
 * @returns {{ rim: (t: number, side: number) => { at: V3, out: V3 }, spot: (s: number, g: number) => { at: V3, out: V3, on: V3 } }} its cutting edge, and a place on its left outside: `g` 0 the ridge, 1 the edge
 */
function shell(m, o, way, coat, bone, size = [32, 30]) {
  const line = through(o.edge.map(([x, z]) => /** @type {V3} */ ([x, 0, z])));
  const [high, wide] = [graph(o.high), graph(o.wide)];
  const square = o.square ?? 0.8;
  // The upper's sections lean with its curve; the lower's stand upright, for it is deep and hardly curved.
  const up = (/** @type {number} */ t) => {
    if (way < 0) return /** @type {V3} */ ([0, 0, -1]);
    const d = unit(sub(line(Math.min(1, t + 0.01)), line(Math.max(0, t - 0.01))));
    return /** @type {V3} */ ([-d[2], 0, d[0]]);
  };
  const q = (/** @type {number} */ x) => Math.sign(x) * Math.abs(x) ** square;
  /** The outside: `g` round it from the left edge (0) over the ridge to the right (pi). @param {number} s @param {number} g @returns {V3} */
  const skin = (s, g) => {
    // Rounded shut at the tip.
    const end = Math.sqrt(Math.max(0, 1 - smooth(0.86, 1, s) ** 3));
    const [p, u] = [line(s), up(s)];
    const z = high(s) * end * q(Math.sin(g));
    return [p[0] + u[0] * z, wide(s) * end * q(Math.cos(g)), p[2] + u[2] * z];
  };
  const [rows, cols] = [m.n(size[0], 12), m.n(size[1], 14)];
  // A column lies on each cutting edge, so the edges are sharp and meet the other jaw's.
  const outer = Math.round(cols * OUT);
  const round = (/** @type {number} */ t) => {
    const j = t * cols;
    return j <= outer ? (j / outer) * OUT : OUT + ((j - outer) / (cols - outer)) * (1 - OUT);
  };
  const shape = surface(rows, cols, (row, col) => {
    // The first row shuts it behind, inside the face.
    const s = Math.max(0, (row * rows - 1) / (rows - 1));
    const p = line(s);
    if (row === 0) return [p[0], 0, p[2] + way * high(0) * 0.3];
    const t = round(col);
    if (t <= OUT) return skin(s, (t / OUT) * Math.PI);
    // Back across the inside: a hollow roof under a rim.
    const u = up(s);
    const end = Math.sqrt(Math.max(0, 1 - smooth(0.86, 1, s) ** 3));
    const g = ((t - OUT) / (1 - OUT)) * Math.PI;
    const thin = 0.86 - 0.3 * smooth(0.6, 1, s);
    const z = high(s) * end * 0.62 * smooth(1, 0.7, s) * Math.sin(g) ** 0.8 - 0.012 * end * Math.sin(g) ** 0.2;
    return [p[0] + u[0] * z, -wide(s) * end * thin * Math.cos(g), p[2] + u[2] * z];
  }, { first: true, last: true });
  for (let v = 1; v < shape.at.length; v += 2) shape.at[v] = round(shape.at[v]);
  const dent = o.dent;
  m.add(
    dent ? relief(shape, (p, s, t) => (t < OUT ? dent(s, Math.abs(1 - (2 * t) / OUT), p) : 0)) : shape,
    { ...coat, mix: (s, t, p) => (t > OUT + 0.02 && t < 0.98 ? -1 : (coat.mix?.(s, t / OUT, p) ?? 0)) },
    bone,
  );
  const spot = (/** @type {number} */ s, /** @type {number} */ g) => {
    const a = (Math.PI / 2) * (1 - g);
    const on = unit(sub(skin(s + 0.02, a), skin(s - 0.02, a)));
    const round = sub(skin(s, a + 0.03), skin(s, a - 0.03));
    const n = unit(cross(on, round));
    const out = /** @type {V3} */ (n[1] < 0 ? [-n[0], -n[1], -n[2]] : n);
    return { at: skin(s, a), out, on };
  };
  return { spot, rim: (t, side) => ({ at: /** @type {V3} */ ([line(t)[0], side * wide(t) * 0.93, line(t)[2]]), out: [0, side, 0] }) };
}

/** The lower jaw's cutting edge: the upper's own line as far as `to`, a hair higher so the two lap, then down to its tip. @param {[number, number][]} edge @param {number} to @param {number} [dip] @returns {[number, number][]} */
function along(edge, to, dip = 0.03) {
  const line = through(edge.map(([x, z]) => /** @type {V3} */ ([x, 0, z])));
  /** @type {[number, number][]} */
  const out = [];
  for (let k = 0; k <= 200 && line(k / 200)[0] < to; k += 12) out.push([line(k / 200)[0], line(k / 200)[2] + 0.012]);
  return [...out.filter(([x]) => x < to - 0.05), [to, out[out.length - 1][1] - 0.012 - dip]];
}

/** Horn, darkening to the tip. @param {number} [from] @param {number} [base] @returns {import("./clay.js").Coat} */
const horn = (from = 0.55, base = 0.1) => ({ a: "horn", b: "hornDark", mix: (s) => base + 0.85 * smooth(from, 1, s) });

/** What is between them: palate, throat, tongue. @param {Clay} m @param {number} jaw @param {{ long: number, wide: number, high?: number, z?: number, drop?: number, tip?: number }} o */
function inside(m, jaw, { long, wide, high = 0.05, z = 0, drop = 0, tip = 0.3 }) {
  m.add(egg([-0.02, 0, z], [0.2, wide * 1.3, 0.13], m.n(8, 5), m.n(16, 8)), "throat");
  m.add(sweep(through([[-0.05, 0, z - 0.045], [0.45 * long, 0, z - 0.035 - 0.2 * drop], [long, 0, z - 0.05 - drop]]), (t) => high * (1 - (1 - tip) * t ** 2), { steps: m.n(14, 6), round: m.n(12, 7), flat: () => wide / high, cap: 3 }), "tongue", jaw);
}

/** A nostril each side: a slot of dark sunk in the horn. @param {Clay} m @param {{ at: V3, out: V3, on: V3 }} spot @param {number} long @param {number} wide */
function slots(m, { at, out, on }, long, wide) {
  m.pair(moved(egg([0, 0, 0], [long, wide, wide * 0.55], m.n(8, 5), m.n(12, 6)), placed(at, on, out)), "throat");
}

const lower = (/** @type {Clay} */ m, angle = 0.55) => m.bone({ name: "jaw", pivot: [0, 0, 0], axis: [0, 1, 0], angle, port: "open" });

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const BILLS = {
  // An eagle's or a parrot's: deep, bent hard over a short scoop of a lower jaw, a swollen cere at the nostrils.
  hookBeak(m, a, b) {
    const hook = dial(a, 0.12, 0.3, 0.52);
    const deep = dial(b, 0.32, 0.42, 0.56);
    const jaw = lower(m, 0.6);
    /** @type {[number, number][]} */
    const edge = [[-0.16, 0.0], [0.12, 0.015], [0.34, 0.045], [0.5, 0.0], [0.6, -0.13], [0.585, -0.13 - hook]];
    const top = shell(m, {
      edge,
      high: [[0, deep], [0.2, deep * 1.02], [0.45, deep * 0.86], [0.66, deep * 0.62], [0.85, 0.16], [1, 0.05]],
      wide: [[0, 0.43], [0.25, 0.37], [0.5, 0.235], [0.72, 0.13], [0.9, 0.06], [1, 0.03]],
      square: 0.86,
      // The cere, puffed over the base and ending in a step; and the notch behind the hook.
      dent: (s, g, p) => 0.035 * smooth(0.34, 0.27, p[0] + 0.25 * (p[2] - 0.2)) * smooth(-0.14, 0.0, p[0]) * smooth(1, 0.7, g) + 0.02 * bump(g, 0, 0.12) * smooth(0.2, 0.5, s),
    }, 1, { a: "horn", b: "hornDark", mix: (s, _t, p) => 0.06 + 0.9 * smooth(0.5, 0.95, s) + 0.55 * bump(p[0] + 0.25 * (p[2] - 0.2), 0.32, 0.02) }, 0, [40, 32]);
    shell(m, {
      edge: along(edge, 0.47, 0.05),
      high: [[0, 0.3], [0.4, 0.29], [0.75, 0.19], [1, 0.05]],
      wide: [[0, 0.41], [0.35, 0.36], [0.7, 0.24], [1, 0.08]],
      square: 0.75,
    }, -1, horn(0.7, 0.15), jaw, [22, 26]);
    slots(m, top.spot(0.27, 0.42), 0.045, 0.026);
    inside(m, jaw, { long: 0.36, wide: 0.19, high: 0.065 });
  },

  // A curlew's or a kiwi's: a long thin probe that curves down, with a soft swollen tip that feels for worms.
  probeBill(m, a, b) {
    const long = dial(a, 1.15, 1.75, 2.5);
    const curve = dial(b, 0.03, 0.3, 0.62);
    const jaw = lower(m, 0.3);
    const x = (/** @type {number} */ u) => u * long;
    const z = (/** @type {number} */ u) => -curve * long * 0.55 * u ** 2.1;
    const run = (/** @type {number} */ end, /** @type {number} */ dz) => /** @type {[number, number][]} */ ([-0.1, 0.05, 0.22, 0.42, 0.64, 0.84, 1].map((u) => [x(u * end), z(Math.max(0, u * end)) + dz]));
    const tip = 0.052;
    const top = shell(m, {
      edge: run(1, 0),
      high: [[0, 0.36], [0.12, 0.3], [0.28, 0.165], [0.5, 0.105], [0.85, 0.068], [0.94, 0.08], [1, 0.06]],
      wide: [[0, 0.4], [0.12, 0.31], [0.28, 0.16], [0.5, 0.098], [0.85, tip], [0.94, tip * 1.35], [1, tip]],
      square: 0.95,
      // A groove down each side from the nostril, as probing birds have.
      dent: (s, g) => -0.022 * bump(g, 0.5, 0.13) * smooth(0.1, 0.2, s) * smooth(0.85, 0.6, s),
    }, 1, horn(0.72, 0.08), 0, [48, 24]);
    shell(m, {
      edge: run(0.965, 0.008),
      high: [[0, 0.27], [0.12, 0.21], [0.3, 0.095], [0.55, 0.06], [1, 0.04]],
      wide: [[0, 0.38], [0.12, 0.3], [0.28, 0.152], [0.5, 0.092], [0.94, 0.05], [1, 0.04]],
      square: 0.9,
    }, -1, horn(0.72, 0.14), jaw, [36, 20]);
    slots(m, top.spot(0.21, 0.42), 0.08, 0.018);
    inside(m, jaw, { long: long * 0.5, wide: 0.07, high: 0.03, drop: 0.08 * curve * long, tip: 0.2 });
  },

  // A spoonbill's: long and flat, pinched in the middle and spread into a round spoon, with a fringe that strains the water.
  spoonBill(m, a, b) {
    const long = dial(a, 1.05, 1.5, 2.1);
    const spoon = dial(b, 0.17, 0.33, 0.5);
    const jaw = lower(m, 0.4);
    const edge = (/** @type {number} */ dz) => /** @type {[number, number][]} */ ([[-0.1, dz], [0.15, dz * 1.2], [0.4 * long, -0.02 + dz], [0.7 * long, -0.075 + dz], [0.9 * long, -0.085 + dz], [long, -0.065 + dz]]);
    /** @type {[number, number][]} */
    const wide = [[0, 0.41], [0.12, 0.33], [0.32, 0.17], [0.52, 0.145], [0.7, spoon * 0.68], [0.85, spoon], [0.95, spoon * 0.86], [1, spoon * 0.6]];
    const top = shell(m, {
      edge: edge(0),
      high: [[0, 0.36], [0.12, 0.29], [0.32, 0.13], [0.55, 0.075], [0.85, 0.06], [1, 0.04]],
      wide,
      square: 0.85,
      dent: (s, g) => 0.018 * bump(g, 0, 0.2) * smooth(0.25, 0.4, s) * smooth(0.95, 0.75, s) - 0.012 * bump(g, 0.62, 0.12) * smooth(0.5, 0.75, s) * smooth(0.98, 0.9, s),
    }, 1, horn(0.62, 0.06), 0, [44, 30]);
    const low = shell(m, {
      edge: edge(0.006),
      high: [[0, 0.27], [0.12, 0.2], [0.32, 0.085], [0.55, 0.05], [0.85, 0.05], [1, 0.03]],
      wide: wide.map(([u, w]) => [u, w * 0.965]),
      square: 0.8,
    }, -1, horn(0.62, 0.12), jaw, [38, 26]);
    // The fringe inside the lower rim.
    const n = m.n(16, 7);
    for (let i = 0; i < n; i++) {
      for (const side of [1, -1]) {
        const { at } = low.rim(lerp(0.54, 0.9, i / (n - 1)), side);
        m.add(spike(m, [at[0], at[1] * 0.84, at[2] - 0.03], [0, 0, 1], [0, -side, 0], { long: 0.05, thick: 0.013, curl: 0.3, blunt: 0.1, steps: 3, round: 5 }), "horn", jaw);
      }
    }
    slots(m, top.spot(0.24, 0.42), 0.065, 0.02);
    inside(m, jaw, { long: long * 0.62, wide: 0.1, high: 0.035, drop: 0.06 });
  },

  // A hawfinch's or a big parrot's: as deep as it is long, both jaws thick, in plates that lap at the cheek.
  crusherBeak(m, a, b) {
    const long = dial(a, 0.42, 0.56, 0.76);
    const deep = dial(b, 0.36, 0.46, 0.6);
    const jaw = lower(m, 0.5);
    /** The lapped edge of the cheek's plate. @param {V3} p */
    const step = (p) => p[0] + 0.28 * Math.abs(p[2]) - 0.24 * long;
    /** @type {[number, number][]} */
    const edge = [[-0.18, 0.02], [0.02, 0.03], [0.28 * long, 0.075], [0.62 * long, 0.045], [0.88 * long, -0.03], [long, -0.13]];
    const top = shell(m, {
      edge,
      high: [[0, deep], [0.25, deep], [0.5, deep * 0.84], [0.75, deep * 0.52], [0.9, deep * 0.28], [1, 0.05]],
      wide: [[0, 0.48], [0.3, 0.46], [0.55, 0.34], [0.8, 0.17], [1, 0.045]],
      square: 0.8,
      dent: (_s, g, p) => 0.032 * smooth(0.06, -0.035, step(p)) * smooth(1, 0.55, g) + 0.022 * bump(g, 0, 0.14),
    }, 1, { a: "horn", b: "hornDark", mix: (s, _t, p) => 0.05 + 0.8 * smooth(0.62, 1, s) + 0.6 * bump(step(p), 0.015, 0.022) }, 0, [36, 34]);
    shell(m, {
      edge: along(edge, 0.84 * long, 0.04),
      high: [[0, 0.36], [0.35, 0.36], [0.65, 0.28], [0.88, 0.14], [1, 0.05]],
      wide: [[0, 0.465], [0.35, 0.44], [0.65, 0.3], [1, 0.08]],
      square: 0.76,
      dent: (_s, g, p) => 0.035 * smooth(0.04, -0.03, p[0] - 0.2 * long) * smooth(1, 0.8, g),
    }, -1, { a: "horn", b: "hornDark", mix: (s, _t, p) => 0.1 + 0.7 * smooth(0.7, 1, s) + 0.6 * bump(p[0], 0.2 * long + 0.01, 0.022) }, jaw, [28, 30]);
    slots(m, top.spot(0.42, 0.34), 0.04, 0.026);
    inside(m, jaw, { long: long * 0.66, wide: 0.2, high: 0.07 });
  },

  // A merganser's: long, narrow and straight, a nail hooked over the tip, and backward points down both edges to hold a fish.
  sawBill(m, a, b) {
    const long = dial(a, 0.85, 1.2, 1.7);
    const saw = dial(b, 0.035, 0.07, 0.12);
    const jaw = lower(m, 0.45);
    const up = shell(m, {
      edge: [[-0.12, 0.01], [0.15, 0.02], [0.45 * long, 0.0], [0.8 * long, 0.02], [0.96 * long, -0.005], [long, -0.1]],
      high: [[0, 0.36], [0.15, 0.31], [0.35, 0.19], [0.65, 0.115], [0.88, 0.11], [1, 0.05]],
      wide: [[0, 0.4], [0.15, 0.32], [0.38, 0.185], [0.7, 0.12], [0.9, 0.09], [1, 0.045]],
      square: 0.82,
      dent: (s, g) => 0.02 * bump(g, 0, 0.3) * smooth(0.84, 0.9, s),
    }, 1, horn(0.78, 0.08), 0, [42, 24]);
    const low = shell(m, {
      edge: [[-0.12, 0.016], [0.15, 0.026], [0.45 * long, 0.006], [0.8 * long, 0.024], [0.93 * long, 0.005]],
      high: [[0, 0.27], [0.15, 0.21], [0.4, 0.1], [0.8, 0.065], [1, 0.035]],
      wide: [[0, 0.385], [0.15, 0.305], [0.38, 0.172], [0.7, 0.108], [1, 0.05]],
      square: 0.8,
    }, -1, horn(0.8, 0.14), jaw, [32, 20]);
    const n = Math.round(11 * long ** 0.5);
    for (const [half, way, bone] of /** @type {const} */ ([[up, 1, 0], [low, -1, jaw]])) {
      for (let i = 0; i < n; i++) {
        for (const side of [1, -1]) {
          const u = lerp(0.27, 0.88, (i + (way < 0 ? 0.5 : 0)) / n);
          const { at } = half.rim(u, side);
          // Leaning back, so what goes in does not come out; outside the other jaw's edge.
          m.add(spike(m, [at[0] + 0.02, at[1] * (way > 0 ? 1 : 0.9), at[2] + way * 0.02], [-0.55, side * 0.16, -way], [-1, 0, 0], { long: saw * (0.9 + 0.25 * scatter(i)) + 0.025, thick: 0.021, curl: 0.25, blunt: 0.1, steps: 4, round: 6 }), { a: "tooth", b: "horn", mix: (s) => 0.6 * smooth(0.4, 0, s) }, bone);
        }
      }
    }
    slots(m, up.spot(0.3, 0.45), 0.075, 0.02);
    inside(m, jaw, { long: long * 0.68, wide: 0.08, high: 0.035 });
  },
};
