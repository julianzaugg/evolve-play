// @ts-check
// A tentacle drawn by code as a limb of the body: drawn straight (tentacles.js), then laid along the bones of a soft limb
// the body has and skinned to them, so it walks, reaches, winds round a thing and swings as that limb does
// (docs/design/reach-and-hold.md, "Tentacles made in code"). The limb's own flesh goes, and the trunk rises in a mound at its
// root. Its underside, where the suckers are, lies to the side the rig winds it to. Pure: no three.

import { REGION } from "../../../core/anatomy/build.js";
import { PRESET } from "../../../core/anatomy/presets.js";
import { softOut } from "../../body-rig/legs.js";
import { bowChain, bowSign } from "../../body-rig/soft-limb.js";
import { add, clamp, cross, dot, lerp, smooth, sub, unit } from "./clay.js";
import { canBeLimb, clayMesh } from "./parts.js";

/** @typedef {import("../../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../../core/anatomy/build.js").Part} Part */
/** @typedef {import("./clay.js").ClayMesh} ClayMesh */
/** @typedef {import("./clay.js").V3} V3 */
/** @typedef {import("./clay-wear.js").Worn} Worn */

/**
 * A tentacle laid on a limb: its mesh in the creature's space at rest, and the bones each point goes with.
 * @typedef {object} LaidLimb
 * @property {ClayMesh} mesh
 * @property {Float32Array} region four a vertex, as the skin's own (skin-weights.js): where the pattern is there
 * @property {Uint16Array} skinIndex four a vertex
 * @property {Float32Array} skinWeight
 */

/** How far a limb's girth gene goes from its kind's own before it is as thin or as thick as it gets, and how thin and thick that is. */
const GIRTH = Object.freeze({ by: 1.1, least: 0.6, most: 1.5 });
/** The thickest a limb is at its root, a share of its length: a stubby one drawn as long as an arm would be a barrel. */
const STOUT = 0.095;
/** The least bones a limb winds with: with fewer it goes round a thing in straight pieces. */
const BONES = 14;
/** The body's own flesh under the root, a mound the limb turns in: how thick beside the limb, how far in it goes, how softly it rises and how far short of the root it ends, in the limb's thicknesses. */
const MOUND = Object.freeze({ wide: 0.86, deep: 0.9, soft: 0.9, short: 0.3 });

/** The soft limbs of a body that a worn tentacle is to be, by their part's index. @param {Anatomy} anatomy @param {readonly Worn[]} worn @returns {Map<number, Worn>} */
export function limbsWorn(anatomy, worn) {
  /** @type {Map<number, Worn>} */
  const out = new Map();
  anatomy.parts.forEach((p, i) => {
    if (p.kind !== "app" || !p.tags.includes("tentacle") || !p.role) return;
    const w = worn.find((w) => w.limb && canBeLimb(w.id) && (w.limb === "any" || w.limb === p.role) && (w.slot === undefined || w.slot === p.slot));
    if (w) out.set(i, w);
  });
  return out;
}

/** A limb's middle line at rest, by bone and share of it, and how big a tentacle is on it. @param {Anatomy} anatomy @param {Part} part @param {Worn} w @param {ClayMesh} mesh */
function limbLine(anatomy, part, w, mesh) {
  const bones = part.bones.map((b) => anatomy.bones[b]);
  const n = bones.length;
  const joints = /** @type {V3[]} */ ([...bones.map((b) => b.head), bones[n - 1].tail]);
  const ends = [0];
  for (let k = 0; k < n; k++) ends.push(ends[k] + Math.hypot(...sub(joints[k + 1], joints[k])));
  let long = 0;
  let thick = 0;
  for (let i = 0; i < mesh.position.length; i += 3) {
    long = Math.max(long, mesh.bend[(i / 3) * 2 + 1]);
    if (mesh.bend[(i / 3) * 2 + 1] === 0) thick = Math.max(thick, Math.abs(mesh.position[i + 1]));
  }
  const along = ends[n] / long;
  const girth = clamp(1 + GIRTH.by * (part.genes.girth - (PRESET[w.id].genes?.girth ?? part.genes.girth)), GIRTH.least, GIRTH.most);
  /** The bone at a place along, metres from the root, with the share of the way down it added. @param {number} x */
  const boneAt = (x) => {
    let k = 0;
    while (k < n - 1 && ends[k + 1] < x) k++;
    return k + clamp((x - ends[k]) / Math.max(1e-9, ends[k + 1] - ends[k]));
  };
  /** A smooth curve through the joints. @param {number} u from `boneAt` @returns {{ p: V3, x: V3, y: V3, z: V3 }} `y` the underside, `z` the axis it curls about */
  const at = (u) => {
    const k = Math.min(n - 1, Math.floor(u));
    const f = u - k;
    const p = through(joints, u);
    const x = unit(sub(through(joints, Math.min(n, u + 0.01)), through(joints, Math.max(0, u - 0.01))));
    // Its curl's axis eased from bone to bone.
    const [g, h, t] = f < 0.5 ? [Math.max(0, k - 1), k, f + 0.5] : [k, Math.min(n - 1, k + 1), f - 0.5];
    const up = /** @type {V3} */ ([0, 1, 2].map((i) => lerp(bones[g].up[i], bones[h].up[i], t)));
    const z = unit(add(up, x, -dot(up, x)));
    return { p, x, y: cross(z, x), z };
  };
  return { n, ends, along, across: along * Math.min(girth, (STOUT * long) / thick), thick, boneAt, at };
}

/**
 * Lay a tentacle along a limb of a body.
 * @param {Anatomy} anatomy @param {number} index the limb's, in `anatomy.parts` @param {Worn} w @param {number} [form]
 * @returns {LaidLimb}
 */
export function layLimb(anatomy, index, w, form = 0) {
  const part = anatomy.parts[index];
  const mesh = clayMesh(w.id, w.a, w.b, form, true);
  const { n, ends, along, across, boneAt, at } = limbLine(anatomy, part, w, mesh);
  const count = mesh.position.length / 3;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const region = new Float32Array(count * 4);
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const uRoot = 0.5 - part.frame.origin[0] / anatomy.length;
  /** A tube's rows share their place. @type {Map<number, { u: number, on: ReturnType<typeof at> }>} */
  const places = new Map();
  for (let v = 0; v < count; v++) {
    // The place it goes with, and how far it stands from there: drawn along x, its left y and its top z.
    const own = mesh.bend[v * 2 + 1];
    const x = own * along;
    let place = places.get(own);
    if (!place) {
      const u = boneAt(x);
      places.set(own, (place = { u, on: at(u) }));
    }
    const { u, on } = place;
    const [ahead, side, down] = [(mesh.position[v * 3] - own) * across, mesh.position[v * 3 + 1] * across, -mesh.position[v * 3 + 2] * across];
    const N = [mesh.normal[v * 3], mesh.normal[v * 3 + 1], -mesh.normal[v * 3 + 2]];
    for (let i = 0; i < 3; i++) {
      position[v * 3 + i] = on.p[i] + on.x[i] * ahead + on.z[i] * side + on.y[i] * down;
      normal[v * 3 + i] = on.x[i] * N[0] + on.z[i] * N[1] + on.y[i] * N[2];
    }
    // A quadratic spline over three bones, so a wound limb is a round coil and not a chain of straight pieces.
    const c = Math.floor(u);
    const f = u - c;
    const near = [0.5 * (1 - f) ** 2, 0.75 - (f - 0.5) ** 2, 0.5 * f ** 2];
    for (let k = 0; k < 3; k++) {
      skinIndex[v * 4 + k] = part.bones[clamp(c + k - 1, 0, n - 1)];
      skinWeight[v * 4 + k] = near[k];
    }
    const r = Math.hypot(side, down);
    const limb = smooth(0.02, 0.16, x / ends[n]);
    region[v * 4] = uRoot + x / anatomy.length;
    region[v * 4 + 1] = lerp(0.4, r > 1e-9 ? Math.acos(clamp(-down / r, -1, 1)) / Math.PI : 0.4, limb);
    region[v * 4 + 2] = lerp(REGION.trunk, REGION.limb, limb);
    region[v * 4 + 3] = Math.max(r, 0.03 * across);
  }
  return { mesh: { ...mesh, position, normal }, region, skinIndex, skinWeight };
}

/** A smooth way through points, by point and share of the way to the next. @param {readonly V3[]} P @param {number} u @returns {V3} */
function through(P, u) {
  const k = Math.min(P.length - 2, Math.floor(u));
  const f = u - k;
  const [b, c] = [P[k], P[k + 1]];
  const a = P[k - 1] ?? add(b, sub(b, c));
  const d = P[k + 2] ?? add(c, sub(c, b));
  return /** @type {V3} */ ([0, 1, 2].map((i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * f + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * f * f + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * f ** 3)));
}

/**
 * A limb with each of its bones in a few, if it has not enough to wind with. The new ones go after all the others, so that no
 * other bone changes its number; the old ones stay behind, holding nothing.
 * @param {Anatomy["bones"]} bones changed in place @param {Part} part @returns {Part}
 */
function finer(bones, part) {
  const own = part.bones.slice(0, -2);
  const pieces = Math.ceil(BONES / own.length);
  if (pieces < 2) return part;
  const line = /** @type {V3[]} */ ([...own.map((b) => bones[b].head), bones[own[own.length - 1]].tail]);
  /** @type {number[]} */
  const next = [];
  const put = (/** @type {Anatomy["bones"][number]} */ bone) => next.push(bones.push({ ...bone, parent: next.length ? next[next.length - 1] : bone.parent }) - 1);
  own.forEach((b, k) => {
    for (let i = 0; i < pieces; i++) put({ ...bones[b], name: `${bones[b].name}.${i}`, head: through(line, k + i / pieces), tail: through(line, k + (i + 1) / pieces) });
  });
  for (const b of part.bones.slice(-2)) put({ ...bones[b], name: `${bones[b].name}.0` });
  for (const b of part.bones) bones[b] = { ...bones[b], tags: [], part: -1 };
  return { ...part, bones: next, joints: [...next.slice(0, -2).map((b) => bones[b].head), part.fanOrigin] };
}

/** Whether a limb that walks bows over its back as it is built: rolled half round, its underside is to the ground and the body. @param {Anatomy} anatomy @param {Part} part */
function backward(anatomy, part) {
  if (part.role !== "leg") return false;
  const bones = part.bones.slice(0, -2).map((b) => anatomy.bones[b]);
  const hip = bones[0].head;
  return bowSign(bones[0].up, bowChain(bones.map((b) => Math.hypot(...sub(b.tail, b.head))), hip, part.fanOrigin, softOut(part.side, hip, part.fanOrigin)).normal) < 0;
}

/** How far a tentacle's underside, suckers and all, stands from its middle line at each of its limb's bones, metres. @param {Anatomy} anatomy @param {number} index @param {Worn} w @returns {number[]} */
export function undersideOf(anatomy, index, w) {
  const part = anatomy.parts[index];
  const mesh = clayMesh(w.id, w.a, w.b, 0, true);
  const { n, along, across, boneAt } = limbLine(anatomy, part, w, mesh);
  const out = /** @type {number[]} */ (new Array(n).fill(0));
  for (let v = 0; v < mesh.position.length; v += 3) {
    const u = boneAt(mesh.bend[(v / 3) * 2 + 1] * along);
    const k = Math.min(n - 1, Math.floor(u));
    if (Math.abs(u - k - 0.5) < 0.4) out[k] = Math.max(out[k], -mesh.position[v + 2] * across);
  }
  // A bone too short to have a row of its own takes its neighbour's.
  for (let k = 0; k < n; k++) if (!out[k]) out[k] = out[k - 1] ?? anatomy.bones[part.bones[k]].radius;
  return out;
}

/**
 * A body with the tentacles it wears for its soft limbs, for everything that draws or moves it: those limbs without their own
 * flesh, suckers and rigblock, their bones as thick as what is drawn on them and rolled to bow over its underside, and a
 * mound of the trunk at each root.
 * @param {Anatomy} anatomy @param {readonly Worn[]} worn @returns {Anatomy}
 */
export function withLimbs(anatomy, worn) {
  const limbs = limbsWorn(anatomy, worn);
  if (!limbs.size) return anatomy;
  const bones = [...anatomy.bones];
  const parts = [...anatomy.parts];
  const gone = new Set([...limbs.keys()].flatMap((i) => anatomy.parts[i].bones));
  for (const i of limbs.keys()) parts[i] = { ...finer(bones, parts[i]), chain: undefined };
  const body = { ...anatomy, bones, parts };
  const prims = anatomy.prims.filter((p) => !gone.has(p.bone));
  const min = /** @type {V3} */ ([...anatomy.bounds.min]);
  const max = /** @type {V3} */ ([...anatomy.bounds.max]);
  for (const [i, w] of limbs) {
    const part = parts[i];
    const under = undersideOf(body, i, w);
    const turn = backward(body, part) ? -1 : 1;
    part.bones.forEach((b, k) => (bones[b] = { ...bones[b], radius: under[k], up: /** @type {V3} */ (bones[b].up.map((x) => x * turn)) }));
    const root = anatomy.prims.find((p) => p.bone === anatomy.parts[i].bones[0]);
    if (!root) continue;
    const line = limbLine(body, part, w, clayMesh(w.id, w.a, w.b, 0, true));
    const { at } = line;
    const thick = line.thick * line.across;
    // It is the trunk's and stays with it, so it neither turns nor tears as the limb swings about.
    const b = add(at(0).p, part.frame.normal, -MOUND.short * thick);
    const a = add(b, part.frame.normal, -MOUND.deep * thick);
    const u = root.u[0];
    prims.push({ ...root, kind: "cone", bone: part.segment, region: REGION.trunk, group: 0, u: [u, u], a, b, ra: thick, rb: MOUND.wide * thick, blend: MOUND.soft * thick, volume: 0 });
    for (const p of [a, b]) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k] - 1.4 * thick);
      max[k] = Math.max(max[k], p[k] + 1.4 * thick);
    }
  }
  return { ...body, prims, rigid: anatomy.rigid.filter((r) => !limbs.has(r.part)), bounds: { min, max } };
}
