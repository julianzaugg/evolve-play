// @ts-check
// Soft hands and feet with jointed fingers and toes, drawn by code (clay.js); the shapes of legs are in leg-shapes.js. A hand reaches
// along x from its wrist, palm down, thumb on the inner side (-y); a foot stands on z = 0 with its ankle's socket above
// the origin. Both keep to the joints of the hand and paw the body is planned round (src/core/anatomy/limb-plans.js), so
// they stand and grip where the body expects, and carry nothing above their socket.

import { partRig } from "../../../core/anatomy/handles.js";
import { add, clamp, cross, dial, dot, egg, lerp, melted, moved, relief, smooth, sub, sweep, through, unit } from "./clay.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */
/** @typedef {import("./clay.js").Lump} Lump */

/** @typedef {{ joints: V3[], thick: number[], bend: number[], axis?: V3[], port: string, ease?: number, only?: number }} Digit `joints` from the knuckle to the tip; `thick` its radius at each; `bend` how far each joint turns at the port's full value; `ease` how far the first joint's bend spreads, in thicknesses; `only` how far off its own flesh a point may be and still turn with it */

const length = (/** @type {V3} */ a) => Math.hypot(a[0], a[1], a[2]);

/**
 * Bones for some digits, and for any point the bone it belongs to and its share of that bone's turn: the flesh within
 * about a finger's thickness of a joint is spread over the bend.
 * @param {Clay} m @param {Digit[]} digits
 * @returns {{ of: (p: V3) => [number, number], last: number[] }} `last`: each digit's end bone
 */
export function limber(m, digits) {
  const all = digits.map((d, i) => {
    let parent = 0;
    const bones = d.bend.map((angle, k) => {
      const along = unit(sub(d.joints[k + 1], d.joints[k]));
      // Fingers close towards the palm (down): about the axis square to the finger and to up.
      const axis = d.axis?.[k] ?? unit(cross([0, 0, 1], along));
      parent = m.bone({ name: `digit.${i}.${k}`, pivot: d.joints[k], axis, angle, port: d.port, parent });
      return parent;
    });
    const at = [0];
    for (let k = 1; k < d.joints.length; k++) at.push(at[k - 1] + length(sub(d.joints[k], d.joints[k - 1])));
    return { ...d, bones, at };
  });
  /** @param {V3} p @returns {[number, number]} */
  const of = (p) => {
    let best = Infinity;
    /** @type {[number, number]} */
    let out = [0, 0];
    // How near the next digit's flesh is: in the web of the thumb the two pull different ways, so there it yields.
    let mine = all[0];
    let next = Infinity;
    for (const d of all) {
      let near = Infinity;
      for (let k = 0; k + 1 < d.joints.length; k++) {
        const a = d.joints[k];
        const ab = sub(d.joints[k + 1], a);
        const l = length(ab);
        // The first segment runs on back into the palm, the last on past the tip.
        const raw = dot(sub(p, a), ab) / (l * l);
        const t = clamp(raw, k === 0 ? -1 : 0, k + 2 === d.joints.length ? 2 : 1);
        const far = length(sub(p, add(a, ab, t))) - lerp(d.thick[k], d.thick[k + 1], clamp(t));
        near = Math.min(near, far);
        if (far >= best) continue;
        if (mine !== d) next = best;
        best = far;
        mine = d;
        const s = d.at[k] + t * l;
        out = [0, 0];
        for (let j = 0; j < d.bones.length; j++) {
          const w = d.thick[j] * (j ? 1.15 : (d.ease ?? 1.15));
          if (s > d.at[j] - w) out = [d.bones[j], smooth(d.at[j] - w, d.at[j] + w, s)];
        }
      }
      if (mine !== d) next = Math.min(next, near);
    }
    if (mine.only && best > mine.only * 0.5) {
      if (best > mine.only) return [0, 0];
      out[1] *= smooth(mine.only, mine.only * 0.5, best);
    }
    if (mine.ease && out[0] === mine.bones[0]) out[1] *= smooth(0, 0.05, next - best);
    return out;
  };
  return { of, last: all.map((d) => d.bones[d.bones.length - 1]) };
}

/** The flesh of a digit: plump between its joints, a little waisted at each. @param {Digit} d @param {number} apart @param {V3} from where it starts inside the palm @param {number} melt @returns {Lump[]} */
export function flesh(d, apart, from, melt) {
  /** @type {Lump[]} */
  const out = [{ from, to: d.joints[0], r: d.thick[0] * 1.02, end: d.thick[0] * 1.06, melt, apart }];
  for (let k = 0; k + 1 < d.joints.length; k++) {
    const [a, b] = [d.joints[k], d.joints[k + 1]];
    const mid = /** @type {V3} */ ([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 - 0.05 * d.thick[k]]);
    const r = (d.thick[k] + d.thick[k + 1]) / 2;
    const end = k + 2 === d.joints.length;
    out.push({ from: a, to: mid, r: d.thick[k] * 0.98, end: r * 1.09, melt: 0.02, apart });
    out.push({ from: mid, to: end ? add(b, unit(sub(b, a)), -d.thick[k + 1]) : b, r: r * 1.09, end: d.thick[k + 1] * (end ? 1 : 0.98), melt: 0, apart });
  }
  return out;
}

/** The joints of a rigblock's digit, from its rig. @param {string} id @param {string} name @returns {V3[]} */
function jointsOf(id, name) {
  const bones = /** @type {NonNullable<ReturnType<typeof partRig>>} */ (partRig(id)).bones;
  const own = Object.keys(bones).filter((n) => n.startsWith(`${name}.`)).sort();
  return /** @type {V3[]} */ ([...own.map((n) => bones[n].head), bones[own[own.length - 1]].tail].map((p) => [...p]));
}
/** Drawn out from its first joint. @param {V3[]} joints @param {number} k */
const longer = (joints, k) => joints.map((p) => add(joints[0], sub(p, joints[0]), k));

/** Spread across: the first joint a little, the tip more, so neighbours part and each can bend alone. @param {V3[]} joints @param {number} first @param {number} last */
const fanned = (joints, first, last) => joints.map((p, k) => /** @type {V3} */ ([p[0], p[1] * lerp(first, last, k / (joints.length - 1)), p[2]]));

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const ENDS = {
  hand(m, a, b) {
    const long = dial(a, 0.72, 1, 1.4);
    const fat = dial(b, 0.8, 1.06, 1.35);
    /** @type {Digit[]} */
    const digits = [0, 1, 2, 3].map((i) => {
      const r = [0.061, 0.064, 0.061, 0.053][i] * fat;
      return { joints: fanned(longer(jointsOf("hand", `digit.${i}`), long), 1.1, 1.3), thick: [r * 1.08, r, r * 0.94, r * 0.84], bend: [0.75, 0.95, 0.65], port: "grip" };
    });
    const thumb = longer(jointsOf("hand", "thumb"), lerp(1, long, 0.5));
    // The thumb folds across the palm.
    digits.push({ joints: thumb, thick: [0.098 * fat, 0.082 * fat, 0.066 * fat], bend: [0.55, 0.75], axis: [unit([0.35, 0.45, 0.8]), unit([0.3, 0.75, 0.55])], port: "grip", ease: 1.9 });
    const { of } = limber(m, digits);
    /** @type {Lump[]} */
    const lumps = [
      // The wrist, flattened as the arm's cuff is, then a palm that broadens to the knuckles.
      { from: [0.02, 0, 0], r: [0.09, 0.175, 0.1] },
      { from: [0.2, 0.0, 0.0], r: [0.24, 0.2, 0.108], melt: 0.08 },
      { from: [0.4, 0.01, 0.005], r: [0.19, 0.235, 0.1], melt: 0.08 },
      { from: [0.2, -0.13, -0.045], r: [0.17, 0.1, 0.09], melt: 0.07 },
      { from: [0.22, 0.12, -0.05], r: [0.18, 0.09, 0.075], melt: 0.07 },
    ];
    digits.forEach((d, i) => {
      const inner = i === 4 ? /** @type {V3} */ ([0.13, -0.1, -0.02]) : /** @type {V3} */ ([d.joints[0][0] - 0.2, d.joints[0][1] * 0.8, 0]);
      lumps.push(...flesh(d, i + 1, inner, 0.07));
      // A knuckle on the back.
      if (i < 4) lumps.push({ from: add(d.joints[0], [0.0, 0, 0.045]), r: 0.05 * fat, melt: 0.04, apart: i + 1 });
    });
    // Two folds of skin over each finger joint, on the back.
    const folds = (/** @type {V3} */ p) => {
      let dip = 0;
      for (const d of digits) {
        for (let k = 1; k + 1 < d.joints.length; k++) {
          const dir = unit(sub(d.joints[k + 1], d.joints[k - 1]));
          const off = sub(p, d.joints[k]);
          const x = dot(off, dir);
          const side = length(add(off, dir, -x));
          if (side < d.thick[k] * 1.35 && p[2] > d.joints[k][2] - 0.01) dip += Math.exp(-(((x - 0.017) / 0.0085) ** 2)) + Math.exp(-(((x + 0.017) / 0.0085) ** 2));
        }
      }
      return dip;
    };
    const skin = relief(melted(lumps, m.n(104, 26)), (p) => -0.0075 * folds(p));
    m.add(skin, { a: "skin", b: "soft", mix: (_s, _t, p) => 0.55 * smooth(0.3, 0.9, p[0] - 0.4 * Math.min(0, p[1] + 0.2)) - 0.3 * folds(p) }, of);
    // Pads under the tips and the middles, two across the palm; a nail on each.
    digits.forEach((d, i) => {
      const n = d.joints.length;
      const r = d.thick[n - 1];
      const dir = unit(sub(d.joints[n - 1], d.joints[n - 2]));
      const down = unit(add(add([0, 0, -1], dir, dir[2]), i === 4 ? [0.25, 0.45, 0] : [0, 0, 0]));
      const tip = add(d.joints[n - 1], dir, -r);
      m.add(moved(egg([0, 0, 0], [r * 1.25, r * 0.78, r * 0.42], m.n(8, 5), m.n(14, 7)), along(add(add(tip, down, r * 0.68), dir, -r * 0.15), dir, down)), { a: "soft", b: "crease", mix: () => 0.35 }, of);
      const back = add(add(tip, down, -r * 0.42), dir, r * 0.15);
      m.add(sweep(through([back, add(add(back, dir, r * 0.75), down, r * 0.02), add(add(back, dir, r * 1.45), down, r * 0.4)]), (t) => r * (0.62 - 0.36 * t), { steps: m.n(10, 5), round: m.n(12, 7), side: unit(cross(dir, down)), flat: () => 0.62, cap: 3 }), { a: "hornDark", b: "horn", mix: (s) => 0.35 + 0.6 * s }, of);
    });
    m.add(egg([0.19, -0.075, -0.122], [0.135, 0.085, 0.03], m.n(9, 5), m.n(18, 8)), { a: "soft", b: "crease", mix: () => 0.3 }, of);
    m.add(egg([0.24, 0.1, -0.113], [0.12, 0.065, 0.028], m.n(9, 5), m.n(18, 8)), { a: "soft", b: "crease", mix: () => 0.3 }, of);
    m.add(egg([0.44, 0.015, -0.09], [0.055, 0.19, 0.026], m.n(9, 5), m.n(22, 9)), { a: "soft", b: "crease", mix: () => 0.3 }, of);
  },

  paw(m, a, b) {
    const long = dial(a, 0.75, 1.08, 1.6);
    const claw = dial(b, 0.02, 0.078, 0.2);
    /** @type {Digit[]} */
    const digits = [0, 1, 2, 3].map((i) => {
      const r = i === 0 || i === 3 ? 0.078 : 0.083;
      const j = fanned(longer(jointsOf("paw", `digit.${i}`), long), 1.08, 1.24);
      // Toes arch up over the first joint and come down on their pads.
      j[1] = add(j[1], [0, 0, 0.014]);
      j[2] = add(j[2], [0.035, 0, -0.012]);
      return { joints: j, thick: [r, r * 1.02, r * 0.93], bend: [0.5, 0.7], port: "toeCurl" };
    });
    const { of } = limber(m, digits);
    /** @type {Lump[]} */
    const lumps = [
      { from: [0, 0, 0.215], r: [0.185, 0.185, 0.07] },
      { from: [0.02, 0, 0.13], r: [0.185, 0.19, 0.14], melt: 0.08 },
      { from: [0.12, 0, 0.105], r: [0.16, 0.225, 0.11], melt: 0.08 },
    ];
    digits.forEach((d, i) => lumps.push(...flesh(d, i + 1, [0.05, d.joints[0][1] * 0.75, 0.12], 0.05)));
    // Flat where it stands.
    const flat = (/** @type {V3} */ p) => /** @type {V3} */ ([p[0], p[1], p[2] < 0.03 ? 0.012 + 0.018 * Math.exp((p[2] - 0.03) / 0.018) : p[2]]);
    m.add(moved(melted(lumps, m.n(59, 18)), flat), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.55 * smooth(0.14, 0.42, p[0]) }, of);
    const pad = /** @type {import("./clay.js").Coat} */ ({ a: "crease", b: "soft", mix: () => 0.25 });
    m.add(moved(egg([0.075, 0, 0.028], [0.1, 0.13, 0.034], m.n(9, 5), m.n(20, 9)), (p) => [p[0] - 0.9 * p[1] * p[1], p[1], Math.max(0.0, p[2])]), pad, of);
    digits.forEach((d) => {
      const tip = d.joints[2];
      const dir = unit(sub(tip, d.joints[1]));
      const flatDir = unit([dir[0], dir[1], 0]);
      m.add(moved(egg([0, 0, 0], [0.06, 0.05, 0.022], m.n(8, 5), m.n(14, 7)), (p) => [tip[0] - 0.088 * flatDir[0] + p[0] * flatDir[0] - p[1] * flatDir[1], tip[1] - 0.088 * flatDir[1] + p[0] * flatDir[1] + p[1] * flatDir[0], Math.max(0, 0.02 + p[2])]), pad, of);
      // Claws seated in the toe's end, clear of the ground.
      const root = add(add(tip, flatDir, -0.075), [0, 0, 0.022]);
      m.add(sweep(through([root, add(add(root, flatDir, 0.06 + claw * 0.55), [0, 0, 0.012]), add(add(root, flatDir, 0.075 + claw * 1.15), [0, 0, -0.042])]), (t) => (0.034 + 0.07 * claw) * (1 - t) ** 0.6 + 0.008, { steps: m.n(12, 5), round: m.n(12, 6), flat: () => 0.8, cap: 3 }), { a: "hornDark", b: "horn", mix: (s) => 0.4 + 0.6 * s }, of);
    });
  },
};

/** Lays a shape made about the origin (long in x, thin in z) at a place, its x along `dir` and its -z along `down`. @param {V3} at @param {V3} dir @param {V3} down */
export function along(at, dir, down) {
  const z = /** @type {V3} */ ([-down[0], -down[1], -down[2]]);
  const y = cross(z, dir);
  return (/** @type {V3} */ p) => add(add(add(at, dir, p[0]), y, p[1]), z, p[2]);
}
