// @ts-check
// A mouth with lips, drawn by code (clay-kit.js): two jaws of skin that meet in a pair of lips and are one at the
// corners, gums, teeth, a tongue and a throat. A fanged jaw, a crocodile's snout, a frog's gape and a camel's lips are all
// this with other numbers (carnivores.js, grazers.js). It faces along x with z up, hinged at the origin, about 1 across,
// as the mouth rigblocks are. Its ports: `open` turns the lower jaw; `snarl` draws the lips back, or `fill` a pouch.

import { bump, clamp, egg, lerp, moved, normalsOf, relief, slab, smooth, surface, sweep, through } from "./clay.js";
import { placed, sewn, spike } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").Shape} Shape */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * @typedef {object} Lip one jaw's, all along the way `h` from the front (0) to the back (1)
 * @property {number} thick
 * @property {(h: number) => number} [hang] how far it hangs past the line where the lips meet
 * @property {(h: number) => number} [inset] how far inside the mouth's outline it runs
 * @property {(h: number, y: number) => number} [full] how much the flesh over it swells
 */
/**
 * @typedef {object} Mouth
 * @property {[number, number][]} plan the outline from above, from the middle of the front (y 0) back to the hinge, left side
 * @property {number} corner how far along that the mouth's corner is, 0..1
 * @property {number} [web] over how much of the way before it the lips run together, 0.16 unless said
 * @property {(x: number) => number} ridge how high the muzzle is along its middle
 * @property {(x: number) => number} keel how deep the chin and throat are (negative)
 * @property {(h: number) => number} [line] how high the lips meet, along the way
 * @property {number} [front] how far behind the front the ridge begins to round down
 * @property {[number, number]} [square] how boxy the muzzle and the chin are across: 0.5 boxy, 1 round
 * @property {Lip} upper @property {Lip} lower
 * @property {number} [gape] how far it opens, radians
 * @property {(p: V3, h: number) => number} [dent] raises or presses the skin of the upper jaw (nostrils, folds)
 * @property {(p: V3, h: number) => number} [dentLow] and of the lower
 * @property {{ up: (h: number) => number, down?: (h: number) => number, wrinkle?: number, reach?: number }} [snarl] how far each lip draws back
 * @property {{ deep: number, wide: number }} [fill] instead of a snarl, how far the lower jaw's pouch swells down and out as it fills
 * @property {number} [palate] how high the roof of the mouth is
 * @property {number} [soft] how pale the skin goes towards the lips
 */

/** How the rows of a jaw are shared out: skin, then lip, then the lining to the roof. */
const SKIN = 0.56;
const LIP = 0.8;
/** The middle of the gum under each lip, inside the lip, in lips' thicknesses. */
const BEHIND = 1.75;

/**
 * Lay out a mouth: its outline, and where its gums run. Nothing is drawn yet.
 * @param {Mouth} o
 */
export function layout(o) {
  const half = o.plan;
  const whole = through([...half.slice(1).reverse().map(([x, y]) => /** @type {V3} */ ([x, -y, 0])), ...half.map(([x, y]) => /** @type {V3} */ ([x, y, 0]))]);
  /** The outline and its way out, `t` from the right hinge round the front to the left. @param {number} t */
  const rim = (t) => {
    if (t < 0.5) {
      const { p, n, h } = left(1 - t);
      return { p: /** @type {V3} */ ([p[0], -p[1], 0]), n: /** @type {[number, number]} */ ([n[0], -n[1]]), h };
    }
    return left(t);
  };
  const left = (/** @type {number} */ t) => {
    const e = 0.006;
    const [a, b, p] = [whole(Math.max(0, t - e)), whole(Math.min(1, t + e)), whole(t)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // The walk goes from right to left round the front, so out is to its right.
    return { p, n: /** @type {[number, number]} */ ([(b[1] - a[1]) / l, -(b[0] - a[0]) / l]), h: Math.abs(2 * t - 1) };
  };
  const line = o.line ?? (() => 0);
  /** How far the lips have run together into the cheek. @param {number} h */
  const cheek = (h) => smooth(o.corner - (o.web ?? 0.16), o.corner + 0.02, h);
  /** Where a tooth of one jaw stands: `t` round, on the gum. @param {number} way 1 upper, -1 lower @param {number} t @param {number} [deep] how much further in */
  const gum = (way, t, deep = 0) => {
    const { p, n, h } = rim(t);
    const lip = way > 0 ? o.upper : o.lower;
    const d = (lip.inset?.(h) ?? 0) + BEHIND * lip.thick + deep;
    return { at: /** @type {V3} */ ([p[0] - n[0] * d, p[1] - n[1] * d, line(h) + way * 0.45 * lip.thick]), out: /** @type {V3} */ ([n[0], n[1], 0]), h };
  };
  return { rim, line, cheek, gum };
}

/**
 * One jaw's skin, lip and lining as a single surface.
 * @param {Clay} m @param {Mouth} o @param {ReturnType<typeof layout>} l @param {number} way 1 upper, -1 lower @param {number} drawn the snarl, 0..1
 */
function shell(m, o, l, way, drawn) {
  const lip = way > 0 ? o.upper : o.lower;
  const top = way > 0 ? o.ridge : (/** @type {number} */ x) => -o.keel(x);
  const front = Math.max(...o.plan.map((p) => p[0]));
  const crown = front - (o.front ?? 0.25);
  const square = o.square?.[way > 0 ? 0 : 1] ?? 0.75;
  const back = o.plan[o.plan.length - 1][0];
  /** The middle line's point a place is reached from: beside it, but never further on than the crown. @param {number} x */
  const under = (x) => {
    const w = 0.12;
    const d = x - crown;
    return Math.max(back, d < -w ? x : crown - ((w - Math.min(w, d)) ** 2) / (4 * w));
  };
  const raise = way > 0 ? o.snarl?.up : o.snarl?.down;
  const shape = surface(m.n(34, 15), m.n(48, 20), (s, t) => {
    const { p, n, h } = l.rim(t);
    const c = l.cheek(h);
    const r = lip.thick * lerp(1, 0.1, c);
    const inset = (lip.inset?.(h) ?? 0) * (1 - c);
    // Heights are measured from where the lips meet, up for the upper jaw and down for the lower.
    // Past the corner the lower jaw's edge tucks in behind the upper's: one cheek, and no line across it.
    let line = way * l.line(h) - (lip.hang?.(h) ?? 0) * (1 - c) - (way > 0 ? 0.002 : 0.012) * c;
    let out = -inset - (way > 0 ? 0 : 0.0015 * smooth(0.8, 1, s / SKIN) * c);
    if (raise && drawn) {
      const k = raise(h) * drawn * (1 - c) * smooth(1 - (o.snarl?.reach ?? 0.8), 1, s / SKIN) * smooth(1, LIP, s);
      line += k;
      out += 0.28 * k;
    }
    const swell = lip.full?.(h, p[1]) ?? 0;
    const place = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ d, /** @type {number} */ z) => /** @type {V3} */ ([x + n[0] * d, y + n[1] * d, way * z]);
    if (s <= SKIN) {
      const a = (s / SKIN) * (Math.PI / 2);
      const across = Math.sin(a) ** square;
      const from = under(p[0]);
      const start = line + r * 1.45;
      const ridge = top(lerp(from, p[0], across));
      const z = start + (ridge - start) * Math.cos(a) ** square;
      const pouch = way < 0 && o.fill ? drawn * (1 - c) * Math.sin(2 * a) : 0;
      return place(lerp(from, p[0], across), p[1] * across, (out + 0.12 * r + swell * bump(s / SKIN, 0.82, 0.3) + pouch * (o.fill?.wide ?? 0)) * across, z + (way < 0 && o.fill ? drawn * o.fill.deep * Math.cos(a) ** 1.7 * smooth(back, back + 0.3, p[0]) : 0));
    }
    if (s <= LIP) {
      // Over the lip: from the crease above it, round and in.
      const a = lerp(1.05, -Math.PI - 0.25, (s - SKIN) / (LIP - SKIN));
      return place(p[0], p[1], out - 0.4 * r + r * Math.cos(a) + swell * 0.5 * smooth(LIP, SKIN, s), line + r * (0.6 + 0.62 * Math.sin(a)));
    }
    // The lining: up behind the gum and over to the middle of the roof.
    const a = ((s - LIP) / (1 - LIP)) * (Math.PI / 2);
    const across = Math.cos(a) ** 0.8;
    const from = under(p[0]);
    const roof = Math.min(way > 0 ? (o.palate ?? 0.16) : 0.15, top(lerp(from, p[0], across)) - 0.06);
    return place(lerp(from, p[0], across), p[1] * across, (out - 1.38 * r) * across, line + r * 0.72 + (roof - line - r * 0.72) * Math.sin(a) ** 0.7);
  }, { wrap: false });
  const dent = way > 0 ? o.dent : o.dentLow;
  const one = relief(sewn(shape), (p, s, t) => {
    if (s > SKIN) return 0;
    const h = Math.abs(2 * t - 1);
    const fold = o.snarl?.wrinkle ? drawn * o.snarl.wrinkle * Math.max(-0.4, Math.sin(p[0] * 58 + Math.abs(p[1]) * 16)) * smooth(0.02, 0.2, s) * smooth(0.5, 0.3, s) * smooth(0.75, 0.45, h) * (way > 0 ? 1 : 0) : 0;
    return (dent?.(p, h) ?? 0) + fold;
  });
  // Where the jaws are one cheek both face the same way along the line they share, so no line shows.
  const N = Array.from(normalsOf(one));
  for (let v = 0; v < one.at.length / 2; v++) {
    const [s, t] = [one.at[v * 2], one.at[v * 2 + 1]];
    const { n, h } = l.rim(t);
    const k = smooth(0.35, 0.95, l.cheek(h)) * smooth(SKIN * 0.72, SKIN * 0.98, s) * smooth(0.95, LIP, s);
    if (!k) continue;
    const q = [lerp(N[v * 3], n[0], k), lerp(N[v * 3 + 1], n[1], k), lerp(N[v * 3 + 2], 0, k)];
    const long = Math.hypot(q[0], q[1], q[2]) || 1;
    for (let i = 0; i < 3; i++) N[v * 3 + i] = q[i] / long;
  }
  one.normal = N;
  return one;
}

/**
 * Draw both jaws. @param {Clay} m @param {Mouth} o @returns {ReturnType<typeof layout> & { jaw: number }} where teeth go, and the lower jaw's bone
 */
export function muzzle(m, o) {
  const l = layout(o);
  const jaw = m.bone({ name: "jaw", pivot: [-0.02, 0, 0], axis: [0, 1, 0], angle: o.gape ?? 0.5, port: "open" });
  const soft = o.soft ?? 0.85;
  /** Skin going pale towards the lips; gum inside, dark towards the throat. @type {import("./clay.js").Coat} */
  const coat = {
    a: "skin", b: "soft", mix: (s, t, p) => soft * smooth(SKIN * 0.72, SKIN, s) * (1 - l.cheek(Math.abs(2 * t - 1))) + 0.3 * smooth(0.1, 0.6, p[0]),
    lined: { from: LIP - 0.035, coat: { a: "gum", b: "throat", mix: (s, _t, p) => smooth(0.5, 0.05, p[0]) * smooth(LIP, 0.93, s) } },
  };
  // At the corners each lip goes half way with the other, so they stay one and the cheek stretches between the jaws.
  const shared = (/** @type {number} */ s, /** @type {number} */ t) => 0.5 * l.cheek(Math.abs(2 * t - 1)) * smooth(0.12, SKIN, s) * smooth(1.02, LIP, s);
  m.add(shell(m, o, l, 1, 0), coat, jaw, shared);
  if (o.snarl) m.key("snarl", shell(m, o, l, 1, 1));
  m.add(shell(m, o, l, -1, 0), coat, jaw, (s, t) => 1 - shared(s, t));
  if (o.snarl || o.fill) m.key(o.snarl ? "snarl" : "fill", shell(m, o, l, -1, 1));
  const [bx, by] = o.plan[o.plan.length - 1];
  const [hi, lo] = [o.ridge(bx) * 0.8, o.keel(bx) * 0.8];
  m.add(slab(m.n(4, 2), m.n(18, 8), (r, t, h) => [bx + 0.06 + h * 0.02, by * 0.93 * r * Math.cos(t * 2 * Math.PI), (hi + lo) / 2 + ((hi - lo) / 2) * r * Math.sin(t * 2 * Math.PI)], 1), "throat");
  return { ...l, jaw };
}

/**
 * The gums: a plump ridge round each jaw.
 * @param {Clay} m @param {ReturnType<typeof muzzle>} l @param {{ way: number, to: number, r?: number }} g `to` how far round towards the corner
 */
export function gumRidge(m, l, { way, to, r = 0.05 }) {
  const at = (/** @type {number} */ q) => {
    const g = l.gum(way, 0.5 + (q - 0.5) * to);
    return /** @type {V3} */ ([g.at[0], g.at[1], g.at[2] + way * r * 0.55]);
  };
  m.add(sweep(at, () => r, { steps: m.n(36, 14), round: m.n(10, 5), side: [0, 0, 1], flat: () => 0.85, cap: 2 }), "gum", way > 0 ? 0 : l.jaw);
}

/** @typedef {{ at: number, long: number, thick: number, deep?: number, lean?: number, curl?: number, flat?: number, blunt?: number, pair?: boolean, out?: number }} Tooth
 * `at` how far round from the front (0) to the back (1); `deep` further in from the lip; `lean` outwards; `out` where it bends to: 1 outwards, -1 inwards (backwards) */
/**
 * Teeth on one jaw, each with its twin on the other side.
 * @param {Clay} m @param {ReturnType<typeof muzzle>} l @param {number} way @param {Tooth[]} teeth
 */
export function toothRow(m, l, way, teeth) {
  // Far away, half of a long row will do.
  for (const o of m.fine < 0.4 && teeth.length > 8 ? teeth.filter((_, i) => i % 2 === 0) : teeth) {
    for (const side of o.at === 0 || o.pair === false ? [1] : [1, -1]) {
      const g = l.gum(way, 0.5 + (side * o.at) / 2, o.deep ?? 0);
      const lean = o.lean ?? 0.12;
      const bend = o.out ?? -1;
      const root = /** @type {V3} */ ([g.at[0], g.at[1], g.at[2] + way * 0.02]);
      m.add(
        spike(m, root, [g.out[0] * lean, g.out[1] * lean, -way], [g.out[0] * bend, g.out[1] * bend, 0], { long: o.long + 0.04, thick: o.thick, curl: o.curl ?? 0.15, flat: o.flat ?? 0.85, blunt: o.blunt ?? 0.3, steps: teeth.length > 8 ? 5 : o.long > 0.16 ? 10 : 6, round: teeth.length > 8 ? 8 : o.long > 0.16 ? 12 : 10 }),
        { a: "tooth", b: "gum", mix: (s) => 0.4 * smooth(0.2, 0, s) },
        way > 0 ? 0 : l.jaw,
      );
    }
  }
}

/** A tongue lying in the lower jaw. @param {Clay} m @param {number} jaw @param {{ long: number, wide: number, thick?: number, z: number, lift?: number }} o */
export function tongue(m, jaw, { long, wide, thick = 0.06, z, lift = 0.02 }) {
  m.add(
    relief(sweep(through([[-0.04, 0, z - 0.02], [0.4 * long, 0, z + lift], [0.8 * long, 0, z + lift * 0.6], [long, 0, z - 0.01]]), (t) => thick * (0.85 + 0.4 * Math.sin(Math.PI * clamp(t * 0.95 + 0.05))) * (1 - 0.3 * t ** 4), { steps: m.n(14, 6), round: m.n(16, 8), flat: () => wide / thick, cap: 3 }), (p) => (p[2] > z ? -0.3 * thick * bump(p[1], 0, wide * 0.2) : 0)),
    "tongue",
    jaw,
  );
}

/**
 * A pair of nostrils: each a low mound of skin with a dark pit in it.
 * @param {Clay} m @param {V3} at the left one's place @param {V3} dir the way it faces @param {number} r @param {{ long?: number, tilt?: V3, coat?: import("./clay.js").Slot, mound?: number }} [o] `long` drawn out along `tilt`: a slit
 */
export function nostrils(m, at, dir, r, { long = 1, tilt = [0, 0, 1], coat = "skin", mound = 0.55 } = {}) {
  for (const side of [1, -1]) {
    const to = placed([at[0], at[1] * side, at[2]], [dir[0], dir[1] * side, dir[2]], [tilt[0], tilt[1] * side, tilt[2]], r);
    const pit = (/** @type {V3} */ p) => (p[0] > 0 ? Math.exp(-((p[1] / 0.3) ** 2) - (p[2] / (0.42 * long)) ** 2) : 0);
    const shape = relief(egg([0, 0, 0], [mound, 1, long], m.n(12, 7), m.n(18, 9)), (p) => -0.75 * mound * pit(p) ** 1.5);
    const dark = shape.position.filter((_, i) => i % 3 === 0).map((_, v) => pit([shape.position[v * 3] + 0.5, shape.position[v * 3 + 1], shape.position[v * 3 + 2]]));
    let v = 0;
    m.add(moved(shape, to), { a: coat, b: "throat", mix: () => smooth(0.45, 0.8, dark[v++]) });
  }
}
