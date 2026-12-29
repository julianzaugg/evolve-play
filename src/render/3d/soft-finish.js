// @ts-check
// The soft finish: a creature's skin with its joins filled out, its folds shaded and its belly pale, as a sculptor would
// leave it (docs/design/creature-finish.md). On trial: only a body whose paint says `soft` has it, so nothing in the game
// does yet. It is made from the body the genes built, whatever that is, so no choice of parts or shape is lost by it; and it
// is drawing alone: the simulation never sees the flesh added here. Pure (no three), for the mesh worker.

import { REGION } from "../../core/anatomy/build.js";
import { compileField, evalField, primDistance, PRIM_OFFSETS, PRIM_STRIDE } from "../../core/anatomy/field.js";
import { toBodyFrame } from "../../core/anatomy/pose.js";
import { bodyCoords } from "./skin-weights.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Prim} Prim */
/** @typedef {[number, number, number]} V3 */

/** Whether a body is to have it. @param {Pick<Anatomy, "paint">} anatomy */
export const isSoft = (anatomy) => (anatomy.paint?.soft ?? 0) > 0.5;

/** How much flesh is laid where, in the thickness of what it is laid on. */
const FLESH = Object.freeze({
  /** The neck: how thick at the head's end, of the head, and at the body's, of the body there; and how softly it joins. */
  neck: { head: 0.8, body: 0.93, soft: 0.9 },
  /** A shoulder or a haunch, the leg's own flesh (were it the trunk's, the leg's root would be buried and lie as a second skin under it): along the body, out of it and up it, of the leg's root; and how softly it joins. */
  haunch: { along: 1.3, out: 0.85, up: 1.25, soft: 0.9 },
  /** How much more softly a leg runs into the body than it was built to. */
  join: 1.3,
  /** The brow and cheek an eye is set in, in the eye's own size: how far in, how big, and how softly it joins. */
  socket: { deep: 0.95, size: 1.45, soft: 1.6 },
  /** The face behind a mouth: how thick where the mouth leaves it, of the mouth's half width; and how softly it joins. */
  muzzle: { wide: 1.12, soft: 0.8 },
});

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;
const add = (/** @type {readonly number[]} */ a, /** @type {readonly number[]} */ b, k = 1) => /** @type {V3} */ ([a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]);
const smoothstep = (/** @type {number} */ e0, /** @type {number} */ e1, /** @type {number} */ x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** A piece of the trunk's own flesh. @param {Partial<Prim> & Pick<Prim, "kind" | "a" | "blend" | "bone">} p @returns {Prim} */
const flesh = (p) => ({ op: "add", b: p.a, ra: 0, rb: 0, ea: [0, 0], eb: [0, 0], up: [0, 0, 1], r: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], region: REGION.trunk, u: [0, 0], volume: 0, group: 0, ...p });

/** Bodies already filled out. @type {WeakMap<Anatomy, Anatomy>} */
const filled = new WeakMap();

/** The body with its joins filled out: what its skin is meshed from and its parts stand on. @param {Anatomy} anatomy @returns {Anatomy} */
export function softened(anatomy) {
  let got = filled.get(anatomy);
  if (!got) filled.set(anatomy, (got = fill(anatomy)));
  return got;
}

/** @param {Anatomy} anatomy @returns {Anatomy} */
function fill(anatomy) {
  const { spine, head } = anatomy;
  /** @type {Prim[]} */
  const more = [];
  // The neck, from inside the head to where the body has its own thickness.
  const n = Math.min(3, spine.joints.length - 1);
  const headR = Math.min(head.radii[1], head.radii[2]);
  const bodyR = Math.min(spine.radii[n], spine.depths[n]);
  const back = /** @type {V3} */ ([...spine.joints[n]]);
  // A long neck keeps its own line: only its first stretch is filled.
  const long = Math.hypot(...add(back, head.centre, -1));
  const k = Math.min(1, (3.2 * headR) / Math.max(1e-6, long));
  const mid = Math.max(1, Math.round(n * k));
  const to = /** @type {V3} */ ([...spine.joints[mid]]);
  const midR = lerp(headR * FLESH.neck.head, Math.min(spine.radii[mid], spine.depths[mid]) * FLESH.neck.body, 1);
  more.push(flesh({ kind: "cone", a: /** @type {V3} */ ([...head.centre]), b: to, ra: headR * FLESH.neck.head, rb: Math.min(midR, bodyR * 1.05), blend: headR * FLESH.neck.soft, bone: spine.bones[0], region: REGION.head, u: [spine.u[0], spine.u[mid]] }));

  // The face runs out to meet its mouth.
  for (const m of anatomy.mouths ?? [anatomy.mouth]) {
    if (m.frame || !m.joint) continue;
    const r = m.width * FLESH.muzzle.wide;
    more.push(flesh({ kind: "cone", a: /** @type {V3} */ ([...head.centre]), b: add(m.joint, [1, 0, 0], -0.75 * r), ra: headR * 0.85, rb: r, blend: headR * FLESH.muzzle.soft, bone: spine.bones[0], region: REGION.head, u: [spine.u[0], 0] }));
  }

  /** @type {Map<number, number>} */
  const joins = new Map();
  anatomy.parts.forEach((p, i) => {
    if (p.kind === "app" && p.tags.includes("foot") && !p.tags.includes("tentacle") && p.joints.length > 1) {
      const own = anatomy.prims.filter((q) => p.bones.includes(q.bone));
      if (!own.length) return;
      const near = own.filter((q) => q.bone === p.bones[0]);
      const r = Math.max(...near.map((q) => (q.kind === "tube" ? 0.5 * (q.ea[0] + q.ea[1]) : q.kind === "cone" ? q.ra : 0)));
      if (!(r > 0)) return;
      const h = FLESH.haunch;
      const down = add(p.joints[1], p.joints[0], -1);
      const l = Math.hypot(...down) || 1;
      more.push(flesh({ kind: "ellipsoid", a: add(add(p.joints[0], p.frame.normal, -0.3 * r), down, (0.25 * r) / l), r: [r * h.along, r * h.out, r * h.up], blend: r * h.soft, bone: near[0].bone, region: near[0].region, group: near[0].group, u: [near[0].u[0], near[0].u[0]] }));
      joins.set(i + 1, FLESH.join);
    }
    if (p.kind === "eye" && p.joints.length && p.size > 0) {
      const { deep, size, soft } = FLESH.socket;
      const r = p.size * size;
      more.push(flesh({ kind: "ellipsoid", a: add(p.joints[p.joints.length - 1], p.frame.normal, -deep * p.size), r: [r, r, r], blend: soft * p.size, bone: spine.bones[0], region: REGION.head, u: [p.at, p.at] }));
    }
  });
  const min = /** @type {V3} */ ([...anatomy.bounds.min]);
  const max = /** @type {V3} */ ([...anatomy.bounds.max]);
  for (const p of more) {
    const r = Math.max(p.ra, p.rb, ...p.r) + 0.25 * p.blend;
    for (const q of [p.a, p.b]) for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], q[c] - r);
      max[c] = Math.max(max[c], q[c] + r);
    }
  }
  /** Only a part's first piece says how it joins the body. */
  const seen = new Set();
  const prims = anatomy.prims.map((p) => {
    const wider = p.group ? joins.get(p.group) : undefined;
    if (!wider || seen.has(p.group)) return p;
    seen.add(p.group);
    return { ...p, blend: p.blend * wider };
  });
  return { ...anatomy, prims: [...prims, ...more], bounds: { min, max } };
}

/** How far out of the skin other flesh is looked for, of the body's scale, in how many steps; and how dark a fold gets. */
const FOLDS = Object.freeze({ reach: 0.2, steps: 5, dark: 1.7 });

/**
 * The shade in the folds and the pale belly, a vertex: how shut in it is by the body's own flesh (0 open .. 1), how much it
 * is belly, and how much it is a limb's.
 * @param {Anatomy} anatomy @param {Float32Array} positions @param {Float32Array} normals @param {number} cell the mesher's @param {number} minRadius
 * @returns {Float32Array} three a vertex
 */
export function softShade(anatomy, positions, normals, cell, minRadius) {
  const { spine } = anatomy;
  const reach = FOLDS.reach * anatomy.scale;
  const field = compileField(anatomy, { minRadius, margin: reach });
  const { data } = field;
  const pitch = anatomy.pose?.pitch ?? 0;
  const o = pitch ? toBodyFrame(anatomy, [0, 0, 0]) : [0, 0, 0];
  /** @type {number[]} */
  const trunk = [];
  /** @type {number[]} */
  const limbs = [];
  for (let i = 0; i < field.count; i++) if (data[i * PRIM_STRIDE + PRIM_OFFSETS.OP] !== 1) (data[i * PRIM_STRIDE + PRIM_OFFSETS.GROUP] ? limbs : trunk).push(i);
  const out = new Float32Array(positions.length);
  const coords = [0, 0, 0];
  for (let v = 0; v < positions.length; v += 3) {
    const [x, y, z] = [positions[v], positions[v + 1], positions[v + 2]];
    const [nx, ny, nz] = [normals[v], normals[v + 1], normals[v + 2]];
    let shut = 0;
    let all = 0;
    for (let k = 1; k <= FOLDS.steps; k++) {
      const h = reach * (k / FOLDS.steps) ** 1.5;
      const w = 1 / k;
      shut += w * Math.max(0, Math.min(1, 1 - evalField(field, x + nx * h, y + ny * h, z + nz * h) / h));
      all += w;
    }
    let off = Infinity;
    for (const i of trunk) off = Math.min(off, primDistance(data, i, x, y, z));
    bodyCoords(anatomy, x, y, z, coords);
    // A limb's where its own flesh is nearer than the trunk's: joins filled out stand off the trunk too.
    let near = Infinity;
    for (const i of limbs) near = Math.min(near, primDistance(data, i, x, y, z));
    const limb = smoothstep(0.02, 0.09, (off - Math.max(0, near)) / anatomy.scale);
    out[v] = Math.min(1, (shut / all) * FOLDS.dark);
    // What faces out is flank or shoulder, however low it is: the pale begins where the skin turns under.
    const under = pitch ? toBodyFrame(anatomy, [nx, ny, nz])[2] - o[2] : nz;
    // On the head it comes half way up, as far as the eye, and its edge is firmer.
    const face = smoothstep(1.7, 1.1, coords[0] / spine.u[1]);
    const body = smoothstep(0.5, 0.76, coords[1]) * smoothstep(0.22, -0.32, under);
    out[v + 1] = lerp(body, smoothstep(0.45, 0.55, coords[1]), face) * (1 - limb);
    out[v + 2] = limb;
  }
  return evened(out, positions, normals, cell);
}

/** How far round a vertex its values are evened out, in the mesher's cells, and how many times. */
const EVEN = Object.freeze({ reach: 2.6, times: 2 });

/**
 * Even the values out over the skin nearby that faces the same way. By place, not along the triangles: where two roots
 * run into each other the trunk's skin lies under the leg's (limb-nets.js), and the two must be one colour or they show as shards.
 * @param {Float32Array} values three a vertex @param {Float32Array} positions @param {Float32Array} normals @param {number} cell
 */
function evened(values, positions, normals, cell) {
  const reach = EVEN.reach * cell;
  const n = positions.length / 3;
  const key = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512;
  const at = (/** @type {number} */ x) => Math.floor(x / reach);
  /** The vertices by the box they are in. @type {Map<number, number[]>} */
  const boxes = new Map();
  for (let v = 0; v < n; v++) {
    const k = key(at(positions[v * 3]), at(positions[v * 3 + 1]), at(positions[v * 3 + 2]));
    const box = boxes.get(k);
    if (box) box.push(v);
    else boxes.set(k, [v]);
  }
  const sum = new Float32Array(values.length);
  const all = new Float32Array(n);
  for (let time = 0; time < EVEN.times; time++) {
    sum.fill(0);
    all.fill(0);
    for (let v = 0; v < n; v++) {
      const [x, y, z] = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]];
      const [i, j, k] = [at(x), at(y), at(z)];
      for (let c = 0; c < 27; c++) {
        const box = boxes.get(key(i + (c % 3) - 1, j + (Math.floor(c / 3) % 3) - 1, k + Math.floor(c / 9) - 1));
        if (!box) continue;
        for (const o of box) {
          if (o > v) continue;
          const d2 = ((positions[o * 3] - x) ** 2 + (positions[o * 3 + 1] - y) ** 2 + (positions[o * 3 + 2] - z) ** 2) / (reach * reach);
          if (d2 >= 1) continue;
          const facing = normals[o * 3] * normals[v * 3] + normals[o * 3 + 1] * normals[v * 3 + 1] + normals[o * 3 + 2] * normals[v * 3 + 2];
          if (facing <= 0) continue;
          const w = (1 - d2) ** 2 * facing;
          all[v] += w;
          for (let q = 0; q < 3; q++) sum[v * 3 + q] += w * values[o * 3 + q];
          if (o === v) continue;
          all[o] += w;
          for (let q = 0; q < 3; q++) sum[o * 3 + q] += w * values[v * 3 + q];
        }
      }
    }
    for (let v = 0; v < n; v++) for (let q = 0; q < 3; q++) values[v * 3 + q] = sum[v * 3 + q] / all[v];
  }
  return values;
}
