// @ts-check
// The shapes of legs and arms, drawn by code: not parts hung on a body but flesh grown in its own skin over the bones it has.

import { PLANS, limbSkinRings } from "../../../core/anatomy/limb-plans.js";
import { add, bump, clamp, dial, lerp, smooth, surface, unit } from "./clay.js";
import { graph } from "./clay-kit.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * A limb's shape, as a limb style is (docs/design/rigblocks.md, "Limb styles"): the body's own skin over the same bones, so
 * it meets the body and its foot or hand without a seam. The last stretch always runs into the cuff its end takes.
 * @typedef {object} LimbShape
 * @property {"quadLeg" | "apeArm"} on which of the body's limbs it reshapes: its legs, or its arms
 * @property {number} [flex] how bent it is shown alone, 1 as the plan hangs (the page's bodies bend theirs by their genes)
 * @property {number} [heavy] how thick the limb under it is, when shown alone
 * @property {(s: number, a: number, b: number) => Flesh} at down the limb, 0 the hip or shoulder, 1 the ankle or wrist
 */
/**
 * How much wider, deeper and further forward the flesh is than the plain limb's; or, `set`, its half width and half depth
 * themselves, in the limb's lengths. @typedef {{ wide: number, deep: number, ahead: number, set?: boolean }} Flesh
 */

/** The knee and the ankle of a leg, and an arm's elbow, down it. */
const [KNEE, HOCK, ELBOW] = [0.4, 0.76, 0.46];

/** A shape given as two lines down the limb: half its width, half its depth; and how far its middle stands forward. @param {[number, number][]} wide @param {[number, number][]} deep @param {[number, number][]} [ahead] @returns {(s: number) => Flesh} */
const lines = (wide, deep, ahead = [[0, 0], [1, 0]]) => {
  const [w, d, f] = [graph(wide), graph(deep), graph(ahead)];
  return (s) => ({ wide: w(s), deep: d(s), ahead: f(s), set: true });
};
const scaled = (/** @type {[number, number][]} */ line, /** @type {(s: number) => number} */ by) => /** @type {[number, number][]} */ (line.map(([s, v]) => [s, v * by(s)]));

/** @type {Record<string, LimbShape>} */
export const LEGS = {
  // The body's own, for comparing: a dog's or a cat's.
  mammalLeg: {
    on: "quadLeg",
    at(s, a, b) {
      const k = lerp(dial(a, 0.72, 1, 1.3), dial(b, 0.75, 1, 1.35), smooth(0.3, 0.52, s));
      return { wide: k, deep: k, ahead: 0 };
    },
  },
  // A bird's: a great round drumstick, then a thin hard shank with a knob at the ankle.
  drumstick: {
    on: "quadLeg",
    at(s, a, b) {
      const thigh = dial(a, 0.95, 1.32, 1.75);
      const shank = dial(b, 0.42, 0.64, 0.9);
      const hip = smooth(0.46, 0.3, s);
      const knob = Math.exp(-(((s - HOCK) / 0.045) ** 2));
      const k = lerp(shank, thigh, hip) + knob * 0.55 * shank;
      return { wide: k * lerp(1, 1.12, hip), deep: k, ahead: 0.03 * hip };
    },
  },
  // A tyrannosaur's: a huge deep thigh, a slimmer shin with a calf high on it, the ankle well off the ground.
  hunterLeg: {
    on: "quadLeg", heavy: 0.5,
    at(s, a, b) {
      const [thigh, calf] = [dial(a, 0.78, 1, 1.25), dial(b, 0.72, 1, 1.4)];
      return lines(
        scaled([[0, 0.12], [0.16, 0.15], [0.32, 0.115], [0.42, 0.082], [0.52, 0.082], [0.68, 0.05], [HOCK, 0.052], [0.9, 0.05], [1, 0.07]], (q) => (q < 0.4 ? thigh : 1)),
        scaled([[0, 0.17], [0.15, 0.225], [0.31, 0.165], [0.42, 0.1], [0.53, 0.115 * calf], [0.68, 0.058], [HOCK, 0.064], [0.9, 0.052], [1, 0.07]], (q) => (q < 0.4 ? thigh : 1)),
        [[0, 0], [0.17, 0.012], [0.36, 0.022], [0.53, -0.03 * calf], [HOCK, -0.012], [1, 0]],
      )(s);
    },
  },
  // A bear's: thick all the way down and hardly bent, a heavy calf, the ankle just above the ground.
  flatLeg: {
    on: "quadLeg", flex: 0.45, heavy: 0.6,
    at(s, a, b) {
      const [k, calf] = [dial(a, 0.8, 1, 1.25), dial(b, 0.8, 1, 1.3)];
      return lines(
        [[0, 0.125 * k], [0.18, 0.14 * k], [0.36, 0.11 * k], [0.44, 0.105 * k], [0.6, 0.112 * k * calf], [0.8, 0.088 * k], [0.92, 0.078 * k], [1, 0.079]],
        [[0, 0.15 * k], [0.18, 0.165 * k], [0.36, 0.125 * k], [0.44, 0.118 * k], [0.6, 0.142 * k * calf], [0.8, 0.095 * k], [0.92, 0.08 * k], [1, 0.079]],
        [[0, 0], [0.4, 0.012], [0.6, -0.02 * calf], [0.85, 0], [1, 0]],
      )(s);
    },
  },
  // A deer's: all its muscle in the thigh, then long, thin and bony, a sharp high ankle and a small knob above the foot.
  runnerLeg: {
    on: "quadLeg", flex: 1.1,
    at(s, a, b) {
      const [thigh, bone] = [dial(a, 0.8, 1, 1.25), dial(b, 0.72, 1, 1.45)];
      return lines(
        [[0, 0.1 * thigh], [0.13, 0.112 * thigh], [0.28, 0.08 * thigh], [KNEE, 0.052], [0.55, 0.036 * bone], [0.7, 0.028 * bone], [HOCK, 0.038 * bone], [0.84, 0.028 * bone], [0.92, 0.03 * bone], [0.96, 0.05 * bone], [1, 0.07]],
        [[0, 0.15 * thigh], [0.13, 0.175 * thigh], [0.28, 0.115 * thigh], [KNEE, 0.066], [0.55, 0.046 * bone], [0.7, 0.032 * bone], [HOCK, 0.055 * bone], [0.84, 0.031 * bone], [0.92, 0.033 * bone], [0.96, 0.054 * bone], [1, 0.07]],
        [[0, 0], [0.13, 0.014], [KNEE, 0.012], [0.6, -0.004], [HOCK, -0.02], [0.86, 0], [1, 0]],
      )(s);
    },
  },
  // An elephant's: a column nearly as thick at the foot as at the knee, in loose folds.
  pillar: {
    on: "quadLeg",
    at(s, a, b) {
      const thick = dial(a, 1.15, 1.5, 1.95);
      const folds = dial(b, 0, 0.09, 0.2);
      const down = smooth(0.35, 0.8, s);
      const fold = folds * Math.sin(s * 44) * smooth(0.3, 0.42, s);
      return { wide: lerp(thick * 0.86, thick * 1.42, down) + fold, deep: lerp(thick * 0.74, thick * 1.32, down) + fold, ahead: 0.004 * down };
    },
  },
  // A frog's, half folded: a fat round thigh, a shin as long against it, and a third long thin stretch before the foot.
  frogLeg: {
    on: "quadLeg", flex: 2.1,
    at(s, a, b) {
      const [thigh, calf] = [dial(a, 0.78, 1, 1.28), dial(b, 0.7, 1, 1.35)];
      return lines(
        [[0, 0.085], [0.18, 0.125 * thigh], [0.33, 0.095 * thigh], [0.41, 0.06], [0.54, 0.085 * calf], [0.7, 0.05], [HOCK, 0.046], [0.86, 0.034], [0.95, 0.04], [1, 0.06]],
        [[0, 0.09], [0.18, 0.14 * thigh], [0.33, 0.105 * thigh], [0.41, 0.062], [0.54, 0.096 * calf], [0.7, 0.052], [HOCK, 0.05], [0.86, 0.036], [0.95, 0.042], [1, 0.06]],
        [[0, 0], [0.2, -0.01], [0.41, 0.01], [0.55, -0.014 * calf], [1, 0]],
      )(s);
    },
  },
  // A beetle's: hard stretches that swell and are pinched to nothing at each joint.
  insectLeg: {
    on: "quadLeg", flex: 1.7, heavy: 0,
    at(s, a, b) {
      const [thick, pinch] = [dial(a, 0.68, 1, 1.45), dial(b, 0.75, 0.45, 0.24)];
      // Each stretch fattens towards its far end, then the next starts narrow in it.
      const edges = [0, KNEE, HOCK, 1];
      const k = s < KNEE ? 0 : s < HOCK ? 1 : 2;
      const q = clamp((s - edges[k]) / (edges[k + 1] - edges[k]));
      const swell = [0.078, 0.052, 0.036][k] * thick * (lerp(pinch, 1, smooth(0, 0.16, q)) * lerp(0.78, 1.1, smooth(0.1, 0.86, q)) * lerp(1, pinch, smooth(0.9, 1, q)));
      const collar = 0.014 * thick * bump(q, 0.88, 0.05);
      return { wide: swell + collar, deep: swell * 1.18 + collar, ahead: 0, set: true };
    },
  },

  // The body's own arm, for comparing: a big round shoulder, a massive forearm.
  apeArm: {
    on: "apeArm",
    at(s, a, b) {
      const k = lerp(dial(a, 0.75, 1, 1.3), dial(b, 0.72, 1, 1.3), smooth(0.36, 0.54, s));
      return { wide: k, deep: k, ahead: 0 };
    },
  },
  // A cartoon creature's: a round shoulder, a soft tube, a clear elbow, a forearm a little thicker.
  simpleArm: {
    on: "apeArm",
    at(s, a, b) {
      const [k, fore] = [dial(a, 0.72, 1, 1.4), dial(b, 0.78, 1, 1.4)];
      return lines(
        [[0, 0.098 * k], [0.08, 0.1 * k], [0.24, 0.064 * k], [0.4, 0.058 * k], [ELBOW, 0.061 * k], [0.66, 0.07 * k * fore], [0.86, 0.064 * k * fore], [1, 0.048]],
        [[0, 0.1 * k], [0.08, 0.104 * k], [0.24, 0.066 * k], [0.4, 0.06 * k], [ELBOW, 0.07 * k], [0.66, 0.072 * k * fore], [0.86, 0.066 * k * fore], [1, 0.066]],
        [[0, 0], [0.4, 0], [ELBOW, -0.012], [0.56, 0], [1, 0]],
      )(s);
    },
  },
  // A small dinosaur's: short of flesh and wiry, the elbow sharp behind, the forearm hardly thicker than the wrist.
  raptorArm: {
    on: "apeArm", flex: 2.4,
    at(s, a, b) {
      const [k, elbow] = [dial(a, 0.7, 1, 1.4), dial(b, 0.5, 1, 1.7)];
      return lines(
        [[0, 0.078 * k], [0.12, 0.074 * k], [0.32, 0.042 * k], [ELBOW, 0.04 * k], [0.62, 0.043 * k], [0.85, 0.032 * k], [1, 0.037]],
        [[0, 0.088 * k], [0.12, 0.088 * k], [0.32, 0.048 * k], [ELBOW, 0.046 + 0.018 * elbow], [0.62, 0.05 * k], [0.85, 0.036 * k], [1, 0.06]],
        [[0, 0], [0.32, 0], [ELBOW, -0.026 * elbow], [0.58, 0], [1, 0]],
      )(s);
    },
  },
  // A mantis's: a long thin straight upper stretch, a sharp elbow, then a forearm that swells in the middle.
  mantisArm: {
    on: "apeArm", flex: 2.6,
    at(s, a, b) {
      const [thin, fore] = [dial(a, 0.7, 1, 1.5), dial(b, 0.72, 1, 1.4)];
      return lines(
        [[0, 0.055 * thin], [0.08, 0.05 * thin], [0.3, 0.032 * thin], [0.42, 0.04 * thin], [ELBOW, 0.026], [0.52, 0.045 * fore], [0.72, 0.072 * fore], [0.92, 0.045 * fore], [1, 0.037]],
        [[0, 0.06 * thin], [0.08, 0.054 * thin], [0.3, 0.036 * thin], [0.42, 0.045 * thin], [ELBOW, 0.028], [0.52, 0.056 * fore], [0.72, 0.1 * fore], [0.92, 0.06 * fore], [1, 0.062]],
        [[0, 0], [ELBOW, 0], [0.72, 0.018 * fore], [1, 0]],
      )(s);
    },
  },
  // A crab's: a stubby rounded block to each joint, with a soft neck between.
  crabArm: {
    on: "apeArm", flex: 1.5,
    at(s, a, b) {
      const [k, neck] = [dial(a, 0.72, 1, 1.3), dial(b, 0.7, 0.42, 0.24)];
      const edges = [-0.02, 0.27, 0.56, 1.0];
      const i = s < edges[1] ? 0 : s < edges[2] ? 1 : 2;
      const q = clamp((s - edges[i]) / (edges[i + 1] - edges[i]));
      const block = Math.sin(Math.PI * clamp(q * 0.94 + 0.03)) ** 0.42;
      const r = [0.105, 0.092, 0.118][i] * k * lerp(neck, 1, block) * lerp(0.92, 1.08, q);
      return { wide: r, deep: r * 1.08, ahead: 0, set: true };
    },
  },
  // An elephant's trunk for an arm, or a monkey's tail: one smooth rope with no elbow, ringed inside its bend.
  bonelessArm: {
    on: "apeArm", flex: 0.2,
    at(s, a, b) {
      const [k, rings] = [dial(a, 0.72, 1, 1.4), dial(b, 0, 0.05, 0.11)];
      const r = lerp(0.105, 0.05, smooth(-0.05, 1, s) ** 0.8) * k * (1 - rings * bump(Math.sin(s * 62), -1, 0.7) * smooth(0.05, 0.15, s));
      return { wide: r, deep: r * 1.03, ahead: 0, set: true };
    },
  },
};

/** How much of a limb's own shape there is: its last stretch runs into the cuff its end takes. @param {number} s */
const own = (s) => smooth(0.99, 0.86, s);

/** A limb's rings, the body's own reshaped. @param {string} id @param {number} a @param {number} b @param {Record<string, number>} [keys] */
function ringsOf(id, a, b, keys = {}) {
  const shape = LEGS[id];
  const plan = /** @type {import("../../../core/anatomy/limb-plans.js").LimbPlan} */ (PLANS[shape.on]);
  return limbSkinRings(plan, keys).map((r) => {
    const k = shape.at(r.s, a, b);
    const o = own(r.s);
    const ahead = k.ahead * o;
    const [wide, deep] = k.set ? [k.wide / r.hw, k.deep / r.hd] : [k.wide, k.deep];
    return { ...r, before: r, ahead, wide: lerp(1, wide, o), deep: lerp(1, deep, o), c: /** @type {V3} */ ([r.c[0] + r.fwd[0] * ahead, 0, r.c[2] + r.fwd[2] * ahead]) };
  });
}

/** A limb alone, to look at: its rings drawn as one skin, cut flat at both ends. @param {string} id @returns {(m: Clay, a: number, b: number) => void} */
export const drawnLeg = (id) => (m, a, b) => {
  const { heavy = 0.3, flex = 1 } = LEGS[id];
  const rings = ringsOf(id, a, b, { heavy, flex }).filter((r) => r.s >= -0.02);
  const n = rings.length - 1;
  // Each ring faces as its neighbours do on the whole, so they do not cross inside a bend.
  const faces = rings.map((_, i) => unit(rings.slice(Math.max(0, i - 6), i + 7).reduce((sum, r) => add(sum, r.fwd), /** @type {V3} */ ([0, 0, 0]))));
  m.add(
    surface(n + 2, m.n(26, 12), (s, t) => {
      const i = Math.round(s * (n + 2)) - 1;
      const r = rings[clamp(i, 0, n)];
      if (i < 0 || i > n) return r.c;
      const g = t * 2 * Math.PI;
      const f = faces[i];
      return [r.c[0] + f[0] * r.hd * r.deep * Math.cos(g), r.hw * r.wide * Math.sin(g), r.c[2] + f[2] * r.hd * r.deep * Math.cos(g)];
    }, { first: true, last: true }),
    "skin",
  );
};

/**
 * A body with its planned legs, or its arms, in another shape: the same bones, their flesh reshaped ring for ring. For the skin's mesher only.
 * @param {import("../../../core/anatomy/build.js").Anatomy} anatomy @param {string} id @param {number} a @param {number} b @param {number} [slot] only the limb of this slot
 * @returns {import("../../../core/anatomy/build.js").Anatomy}
 */
export function withLegs(anatomy, id, a, b, slot) {
  /** @type {Map<import("../../../core/anatomy/build.js").Prim, import("../../../core/anatomy/build.js").Prim>} */
  const next = new Map();
  for (const part of anatomy.parts) {
    const planned = part.planned;
    if (planned?.limb !== LEGS[id].on || (slot !== undefined && part.slot !== slot)) continue;
    const rings = ringsOf(id, a, b, planned.limbKeys);
    const tubes = anatomy.prims.filter((p) => p.kind === "tube" && !p.flat && part.bones.includes(p.bone));
    if (tubes.length !== rings.length - 1) continue;
    tubes.forEach((p, i) => {
      const [r, q] = [rings[i], rings[i + 1]];
      next.set(p, {
        ...p,
        a: add(p.a, p.up, r.ahead * planned.limbScale), b: add(p.b, p.up, q.ahead * planned.limbScale),
        ea: [p.ea[0] * r.wide, p.ea[1] * r.deep], eb: [p.eb[0] * q.wide, p.eb[1] * q.deep],
      });
    });
  }
  return { ...anatomy, prims: anatomy.prims.map((p) => next.get(p) ?? p) };
}
