// @ts-check
// Rigblocks on a creature (docs/design/rigblocks.md): the authored parts a body was built from (`anatomy.rigblocks`), each
// a glb made to the part standard, fitted with one uniform scale and a turn (never stretched: the anatomy laid its bones
// along the same plans), and posed bone by bone from the anatomy bone each one follows. A part's bone i following
// anatomy bone a is placed where the rig's turn of a since rest carries it:
//   D = rigQ[a] * conj(restQ[a]);  P = rigP[a] + D (restHead_i - restHead[a]);  Q = D * R * glbRestQ_i
// with restHead_i = o + s R (glbHead_i - anchor) the part's rest placement (origin o, anchor, scale s, turn R).
// A left part is mirrored on load for the right side. Skin zones take the creature's paint. Render-side only.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { A } from "../../core/anatomy/genes.js";
import { PLANS } from "../../core/anatomy/limb-plans.js";
import { qconj, qfromBasis, qfromTo, qmul, qrot, restQuat } from "../body-rig/math.js";
import { FAMILY_HANDLES, handleValues, partRig } from "../../core/anatomy/handles.js";
import { AuthoredPart, PartMould } from "./authored-part.js";
import { PartFrame } from "./part-frame.js";
import { PART_FRAMES } from "./part-frames.js";
import { mergeParts } from "./merged-parts.js";
import { MERGE_FROM, detailFor, unpackLods } from "./part-detail.js";
import { MOUTH_PARTS, mouthSeats, shapedBones } from "./part-seats.js";
import { RIGBLOCK_FILES, eyeTakesRigblock, markRigblockReady, rigblockCover } from "./rigblock-select.js";

export { shapedBones };
export { limbSkinned, mouthCovered, mouthRigblock, rigblockCover, rigblockIds, rigblockReady, setLimbGlbs } from "./rigblock-select.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../body-rig/math.js").Quat} Quat */
/** @typedef {import("../body-rig/math.js").Vec3} Vec3 */

/** Parsed glbs by id, with what their parts share, left and right. @type {Map<string, { gltf: import("three/addons/loaders/GLTFLoader.js").GLTF, bytes: number, moulds: [PartMould, PartMould] }>} */
const parsed = new Map();
/** @type {Map<string, Promise<void>>} */
const loading = new Map();

/**
 * Fetch and parse rigblocks once (every known one when no ids are given).
 * @param {string[]} [ids]
 * @returns {Promise<void>}
 */
export function loadRigblocks(ids = Object.keys(RIGBLOCK_FILES)) {
  const loader = new GLTFLoader();
  return Promise.all(
    ids.map((id) => {
      const file = /** @type {Record<string, string>} */ (RIGBLOCK_FILES)[id];
      if (!file) return Promise.reject(new Error(`no rigblock ${id}`));
      let p = loading.get(id);
      if (!p) {
        p = (async () => {
          const [res, light] = await Promise.all([
            fetch(new URL(`../../../archive/parts/${file}`, import.meta.url)),
            fetch(new URL(`../../../archive/parts/lods/${id}.bin`, import.meta.url)),
          ]);
          if (!res.ok) throw new Error(`${file}: ${res.status}`);
          const buf = await res.arrayBuffer();
          const gltf = await loader.parseAsync(buf, "");
          const lods = light.ok ? unpackLods(await light.arrayBuffer()) : null;
          let vertices = 0;
          gltf.scene.traverse((o) => {
            if (o instanceof THREE.SkinnedMesh) vertices = o.geometry.attributes.position.count;
          });
          // Made for another build of the glb they would draw nonsense: the part is then always drawn whole.
          const fits = lods?.vertices === vertices;
          if (!fits) console.warn(`${id}: no lighter forms for this glb, run tools/part-lods.js`);
          const levels = fits && lods ? lods.levels : [];
          parsed.set(id, { gltf, bytes: buf.byteLength, moulds: [new PartMould(levels), new PartMould(levels)] });
          markRigblockReady(id);
        })();
        loading.set(id, p);
      }
      return p;
    }),
  ).then(() => undefined);
}

/**
 * Fit rigblocks without their meshes, from their skeletons alone (part-frames.js): what the game does, whose mouths, eyes,
 * hands and feet are made in code and hung where these fit (clay-wear.js). Nothing of theirs is drawn or loaded. A part
 * whose glb `loadRigblocks` has loaded is drawn as before.
 */
export function useRigblockFrames() {
  for (const id of Object.keys(PART_FRAMES)) markRigblockReady(id);
}

const sub3 = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => /** @type {Vec3} */ ([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
const add3 = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => /** @type {Vec3} */ ([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const scale3 = (/** @type {Vec3} */ a, /** @type {number} */ k) => /** @type {Vec3} */ ([a[0] * k, a[1] * k, a[2] * k]);
const cross3 = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => /** @type {Vec3} */ ([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
const norm3 = (/** @type {Vec3} */ a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return /** @type {Vec3} */ ([a[0] / l, a[1] / l, a[2] / l]);
};

/**
 * A part's ports as turns of its bones: for each port, each bone it moves, the axis in the bone's own rest frame and the
 * angle at the port's full value. A mirrored part (a left foot drawn from a right one) reflects its bones, so each axis
 * is carried to the part's model space, reflected as a turn is (an axial vector across the y plane keeps its y and
 * flips its x and z), and brought back into the mirrored bone's frame: a left foot curls its toes the way a right one does.
 * @param {PartFrame} ap
 * @returns {Record<string, { bone: number, axis: Vec3, angle: number }[]>}
 */
function portTurns(ap) {
  /** @type {Record<string, { bone: number, axis: Vec3, angle: number }[]>} */
  const out = {};
  const ports = /** @type {Record<string, { bones?: Record<string, [number[], number]> }>} */ (ap.manifest?.ports ?? {});
  for (const [name, port] of Object.entries(ports)) {
    const turns = [];
    for (const [bone, [axis, angle]] of Object.entries(port.bones ?? {})) {
      const i = ap.index.get(bone);
      if (i === undefined) continue;
      let a = norm3(/** @type {Vec3} */ ([axis[0], axis[1], axis[2]]));
      if (ap.mirrored) {
        const flip = (/** @type {Vec3} */ v) => /** @type {Vec3} */ ([v[0], -v[1], v[2]]);
        const qU = restQuat({ head: flip(ap.head[i]), tail: flip(ap.tail[i]), up: /** @type {Vec3} */ (ap.rig.bones[bone].up) });
        const m = qrot(qU, a);
        a = qrot(qconj(ap.restQ[i]), [-m[0], m[1], -m[2]]);
      }
      turns.push({ bone: i, axis: a, angle });
    }
    if (turns.length) out[name] = turns;
  }
  return out;
}

/** A skeleton's bones, parents before children. @param {number[]} parent @returns {number[]} */
function depthOrder(parent) {
  const depth = (/** @type {number} */ i) => {
    let d = 0;
    for (let p = parent[i]; p >= 0; p = parent[p]) d++;
    return d;
  };
  return parent.map((_, i) => i).sort((a, b) => depth(a) - depth(b));
}

/** Each bone's descendants. @param {number[]} parent @returns {number[][]} */
function descendants(parent) {
  return parent.map((_, i) =>
    parent
      .map((_, j) => j)
      .filter((j) => {
        for (let p = parent[j]; p >= 0; p = parent[p]) if (p === i) return true;
        return false;
      }),
  );
}

/** One rigblock fitted to an anatomy. */
class Fitted {
  /**
   * @param {Anatomy} anatomy
   * @param {string} id
   * @param {{ chain?: boolean, mirror?: boolean, keys?: Record<string, number>, handles?: Record<string, number> | null, owner?: { kind: "app" | "eye" | "mouth", slot: number, side: number }, follow: Record<string, number>, origin: Vec3, anchor?: Vec3 | string, scale: number, turn?: Quat | string, pivots?: Record<number, { at: Vec3, parent: number }> }} fit
   *   `anchor`: a part point, or a bone name (its head), placed on `origin`; `turn`: a quaternion, or a bone name whose
   *   rest direction is turned onto its followed anatomy bone's; `pivots`: for a followed anatomy bone, the point its
   *   turn is applied about (carried by `parent`) instead of the bone's own head (a jaw turning about the part's hinge)
   * @param {PartFrame} ap the part's skeleton, with its mesh where its glb is loaded; new or used before for the same glb and side (`Rigblocks.take`)
   */
  constructor(anatomy, id, fit, ap) {
    this.id = id;
    this.anatomy = anatomy;
    this.ap = ap;
    /** The part's shape handles' values by name (docs/design/part-handles.md), as fitted. @type {Record<string, number>} */
    this.handles = fit.handles ?? {};
    const shaped = shapedBones(id, fit.keys ?? {}, this.handles, !!fit.mirror);
    // Every key is set: a part used before may hold another's.
    this.ap.setShape({ ...Object.fromEntries(this.ap.keys.map((k) => [k, 0])), ...(shaped?.keys ?? fit.keys ?? {}) });
    this.s = fit.scale;
    this.follow = this.ap.names.map((n) => fit.follow[n] ?? fit.follow["*"] ?? 0);
    const bones = anatomy.bones;
    this.restQ = bones.map(restQuat);
    const anchor = typeof fit.anchor === "string" ? this.ap.head[/** @type {number} */ (this.ap.index.get(fit.anchor))] : (fit.anchor ?? [0, 0, 0]);
    /** @type {Quat} */
    let R = [0, 0, 0, 1];
    if (typeof fit.turn === "string") {
      // `palm#side`: a foot's palm bone laid on its fan bone, the part's side (its y) on the fan bone's `up`.
      // A bone name: its rest direction turned onto its followed bone's; with `#frame` (`palm#frame`), its whole rest
      // frame onto the followed bone's (direction and roll: a hand's back faces where its fan bones' up says).
      const [name, how] = fit.turn.split("#");
      const i = /** @type {number} */ (this.ap.index.get(name));
      const a = bones[this.follow[i]];
      if (how === "side") {
        const from = norm3(sub3(this.ap.tail[i], this.ap.head[i]));
        const to = norm3(sub3(a.tail, a.head));
        const y1 = norm3(sub3(/** @type {Vec3} */ (a.up), scale3(to, a.up[0] * to[0] + a.up[1] * to[1] + a.up[2] * to[2])));
        R = qmul(qfromBasis(to, y1, cross3(to, y1)), qconj(qfromBasis(from, [0, 1, 0], cross3(from, [0, 1, 0]))));
      } else R = how === "frame" ? qmul(this.restQ[this.follow[i]], qconj(this.ap.restQ[i])) : qfromTo(norm3(sub3(this.ap.tail[i], this.ap.head[i])), norm3(sub3(a.tail, a.head)));
    } else if (fit.turn) R = fit.turn;
    this.R = R;
    this.origin = fit.origin;
    this.anchor = anchor;
    this.mirror = !!fit.mirror;
    /** The anatomy part this rigblock draws (its kind, slot and side), for the editor's handles. */
    this.owner = fit.owner ?? null;
    this.pivots = fit.pivots ?? {};
    /** The pose last set, before any gaze (an eye's gaze is laid on it). @type {{ P: Vec3[], Q: Quat[] } | null} */
    this.base = null;
    /**
     * Each part bone's rest head and rotation in the creature's space: the glb's bind, posed by the part's shape handles
     * (the bind is kept for skinning, so the handles' moves, turns and scales deform the mesh), and its own scale.
     */
    const heads = this.ap.names.map((n, i) => shaped?.bones[n]?.head ?? this.ap.head[i]);
    const rots = this.ap.names.map((n, i) => shaped?.bones[n]?.q ?? this.ap.restQ[i]);
    this.restHead = heads.map((h) => add3(fit.origin, qrot(R, sub3(h, anchor).map((x) => x * this.s))));
    this.restRot = rots.map((q) => qmul(R, q));
    /** @type {(Vec3 | null)[]} */
    this.scales = this.ap.names.map((n) => {
      const k = shaped?.bones[n]?.scale;
      return k && (k[0] !== 1 || k[1] !== 1 || k[2] !== 1) ? k : null;
    });
    this.chain = !!fit.chain;
    if (this.chain) {
      // A chain lies on the anatomy's own bones (same lengths in proportion): each part bone is placed on its bone.
      this.restHead = this.follow.map((a) => bones[a].head);
      this.restRot = this.follow.map((a) => this.restQ[a]);
    }
    /** The part's family from its manifest (`foot`, `hand`, `mouth`, `eye`, `tentacle`, ...), or null. @type {string | null} */
    this.family = this.ap.manifest?.family ?? null;
    /**
     * Which part of the creature this is, the same for the same part from one build to the next (the part and where it is
     * fitted): how the editor tells a part just dropped from one that was there.
     */
    this.key = `${id}@${fit.origin.map((x) => x.toFixed(3)).join(",")}`;
    this.ports = portTurns(this.ap);
    /** The part's bones, parents before children, and each bone's descendants (a curled toe carries its tip). */
    this.order = depthOrder(this.ap.parent);
    this.below = descendants(this.ap.parent);
    /** The pose last set, before any ports are laid on it (`repose`). @type {{ P: Vec3[], Q: Quat[] } | null} */
    this.base = null;
    this.restPose();
  }

  /**
   * A point of the part's own frame (a left part's, at unit size) where the part is fitted, in the creature's space.
   * @param {Vec3} q
   * @returns {Vec3}
   */
  toCreature(q) {
    const m = /** @type {Vec3} */ ([q[0], this.mirror ? -q[1] : q[1], q[2]]);
    return add3(this.origin, qrot(this.R, scale3(sub3(m, this.anchor), this.s)));
  }

  /**
   * The part's shape handles as the editor shows them (docs/design/part-handles.md): each one's name, label, its index in
   * the family's order, its value and default, and its cone's track from 0 to 1 and where it is now, in the creature's space.
   */
  shapeHandles() {
    const rig = partRig(this.id);
    if (!rig?.handles.length) return [];
    const order = /** @type {Record<string, readonly string[]>} */ (FAMILY_HANDLES)[rig.family] ?? [];
    return rig.handles.map((h) => {
      const v = this.handles[h.name] ?? h.default;
      const at = (/** @type {number} */ t) => this.toCreature(/** @type {Vec3} */ ([0, 1, 2].map((c) => h.start[c] + (h.end[c] - h.start[c]) * t)));
      return { name: h.name, label: h.label, index: order.indexOf(h.name), value: v, default: h.default, from: at(0), to: at(1), at: at(v) };
    });
  }

  /** The names of the ports this part declares (`grip`, `toeCurl`, `open`, `blink`, ...). */
  get portNames() {
    return Object.keys(this.ports);
  }

  restPose() {
    this.base = { P: this.restHead.map((p) => /** @type {Vec3} */ ([...p])), Q: this.restRot.map((q) => /** @type {Quat} */ ([...q])) };
    this.ap.setWorld(this.restHead, this.restRot, this.s, this.scales);
  }

  /**
   * Lay the gaze and port values on the pose last set (the body holds still while its parts move: the editor).
   * @param {{ point: number[] | null, blink: number } | null} gaze for an eye: where it looks and how shut its lids are
   * @param {Record<string, number> | null} ports this part's port values
   */
  repose(gaze, ports) {
    if (!this.base) return;
    const P = this.base.P.map((p) => /** @type {Vec3} */ ([...p]));
    const Q = this.base.Q.map((q) => /** @type {Quat} */ ([...q]));
    this.layOn(P, Q, gaze, ports);
    this.ap.setWorld(P, Q, this.s, this.scales);
  }

  /**
   * Turn the part's bones by its ports (docs/design/rigblocks.md, "Ports"): each port is a pose at its extreme, a turn
   * per bone about an axis in that bone's own frame, scaled by the port's value; a turned bone carries its descendants.
   * Ports the part does not declare are ignored.
   * @param {Vec3[]} P bone heads in the creature's space, changed in place
   * @param {Quat[]} Q bone rotations, changed in place
   * @param {Record<string, number>} values port values (0 .. 1; a negative value turns the other way)
   */
  applyPorts(P, Q, values) {
    /** @type {(Quat | null)[]} */
    const local = this.order.map(() => null);
    let any = false;
    for (const [name, v] of Object.entries(values)) {
      const turns = this.ports[name];
      if (!turns || !v) continue;
      for (const t of turns) {
        const h = (t.angle * v) / 2;
        const s = Math.sin(h);
        /** @type {Quat} */
        const q = [t.axis[0] * s, t.axis[1] * s, t.axis[2] * s, Math.cos(h)];
        local[t.bone] = local[t.bone] ? qmul(/** @type {Quat} */ (local[t.bone]), q) : q;
        any = true;
      }
    }
    if (!any) return;
    for (const i of this.order) {
      const l = local[i];
      if (!l) continue;
      // The turn in the creature's space: about the bone's own axis as it is posed now, carried to every descendant.
      const W = qmul(qmul(Q[i], l), qconj(Q[i]));
      const o = P[i];
      Q[i] = qmul(W, Q[i]);
      for (const j of this.below[i]) {
        const d = qrot(W, sub3(P[j], o));
        P[j] = add3(o, d);
        Q[j] = qmul(W, Q[j]);
      }
    }
  }

  /**
   * The ports, then for an eye the gaze (its ball aimed, its lids shut by the gaze's blink or the ports', whichever is
   * more shut), on a pose.
   * @param {Vec3[]} P
   * @param {Quat[]} Q
   * @param {{ point: number[] | null, blink: number } | null} gaze
   * @param {Record<string, number> | null} ports
   */
  layOn(P, Q, gaze, ports) {
    const eye = this.family === "eye";
    if (ports) {
      if (eye && gaze) {
        const { blink, ...rest } = ports;
        this.applyPorts(P, Q, rest);
      } else this.applyPorts(P, Q, ports);
    }
    if (eye && gaze) this.gaze(P, Q, gaze.point, Math.max(gaze.blink, ports?.blink ?? 0));
  }

  /**
   * @param {ArrayLike<number>} positions
   * @param {ArrayLike<number>} rotations
   * @param {{ point: number[] | null, blink: number } | null} [gaze] for an eye: where it looks and how shut its lids are
   * @param {Record<string, number> | null} [ports] this part's port values, laid on the pose
   */
  pose(positions, rotations, gaze = null, ports = null) {
    /** @type {Vec3[]} */
    const P = [];
    /** @type {Quat[]} */
    const Q = [];
    const bones = this.anatomy.bones;
    for (let i = 0; i < this.follow.length; i++) {
      const a = this.follow[i];
      /** @type {Quat} */
      const qa = [rotations[a * 4], rotations[a * 4 + 1], rotations[a * 4 + 2], rotations[a * 4 + 3]];
      if (this.chain) {
        P.push([positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2]]);
        Q.push(qa);
        continue;
      }
      const D = qmul(qa, qconj(this.restQ[a]));
      const pv = this.pivots[a];
      if (pv) {
        // Turned about the pivot, which rides on its parent bone.
        const b = pv.parent;
        /** @type {Quat} */
        const qb = [rotations[b * 4], rotations[b * 4 + 1], rotations[b * 4 + 2], rotations[b * 4 + 3]];
        const pn = add3([positions[b * 3], positions[b * 3 + 1], positions[b * 3 + 2]], qrot(qmul(qb, qconj(this.restQ[b])), sub3(pv.at, bones[b].head)));
        P.push(add3(pn, qrot(D, sub3(this.restHead[i], pv.at))));
      } else {
        const off = qrot(D, sub3(this.restHead[i], bones[a].head));
        P.push([positions[a * 3] + off[0], positions[a * 3 + 1] + off[1], positions[a * 3 + 2] + off[2]]);
      }
      Q.push(qmul(D, this.restRot[i]));
    }
    this.base = { P: P.map((p) => /** @type {Vec3} */ ([...p])), Q: Q.map((q) => /** @type {Quat} */ ([...q])) };
    this.layOn(P, Q, gaze, ports);
    this.ap.setWorld(P, Q, this.s, this.scales);
  }

  /**
   * An eye rigblock: its ball (`eye`, forward along its x) turned towards a point within a cone, and its lids closed by
   * the manifest's `blink` port (each lid bone's turn about an axis in its own frame, at full closure).
   * @param {Vec3[]} P
   * @param {Quat[]} Q
   * @param {number[] | null} point
   * @param {number} blink
   */
  gaze(P, Q, point, blink) {
    const ie = this.ap.index.get("eye");
    if (point && ie !== undefined) {
      const fwd = qrot(Q[ie], [1, 0, 0]);
      const want = norm3(sub3(/** @type {Vec3} */ ([point[0], point[1], point[2]]), P[ie]));
      const c = Math.max(-1, Math.min(1, fwd[0] * want[0] + fwd[1] * want[1] + fwd[2] * want[2]));
      const angle = Math.min(EYE_REACH, Math.acos(c));
      /** @type {Vec3} */
      const axis = [fwd[1] * want[2] - fwd[2] * want[1], fwd[2] * want[0] - fwd[0] * want[2], fwd[0] * want[1] - fwd[1] * want[0]];
      const al = Math.hypot(axis[0], axis[1], axis[2]);
      if (al > 1e-9 && angle > 1e-6) {
        const h = angle / 2;
        const k = Math.sin(h) / al;
        Q[ie] = qmul([axis[0] * k, axis[1] * k, axis[2] * k, Math.cos(h)], Q[ie]);
      }
    }
    const lids = /** @type {Record<string, [number[], number]> | undefined} */ (this.ap.manifest?.ports?.blink?.bones);
    if (!lids || blink <= 0) return;
    for (const [name, [axis, angle]] of Object.entries(lids)) {
      const i = this.ap.index.get(name);
      if (i === undefined) continue;
      const h = (angle * blink) / 2;
      const s = Math.sin(h) / Math.max(Math.hypot(axis[0], axis[1], axis[2]), 1e-9);
      Q[i] = qmul(Q[i], [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)]);
    }
  }

  dispose() {
    this.ap.dispose();
    this.ap.group.removeFromParent();
  }
}

/**
 * The fits for an anatomy's rigblocks: each planned leg's limb and end, the mouth, the eyes.
 * @param {Anatomy} anatomy
 */
function fitsOf(anatomy) {
  const cover = rigblockCover(anatomy);
  /** @type {{ id: string, fit: ConstructorParameters<typeof Fitted>[2] }[]} */
  const out = [];
  for (const i of [...cover.legs, ...cover.ends]) {
    const part = anatomy.parts[i];
    const pl = /** @type {import("../../core/anatomy/planned-limb.js").PlannedLeg} */ (part.planned);
    const nseg = part.bones.length - 2;
    const mirror = part.side < 0;
    /** @type {Record<string, number>} */
    const limbFollow = {};
    for (let k = 0; k < nseg; k++) limbFollow[`limb.${k}`] = part.bones[k];
    // A skinned leg's limb is the body's skin; only its end is a rigblock.
    if (cover.legs.has(i)) out.push({ id: pl.limb, fit: { mirror, keys: pl.limbKeys, follow: limbFollow, origin: anatomy.bones[part.bones[0]].head, anchor: "limb.0", scale: pl.limbScale, turn: "limb.0" } });
    const f0 = part.bones[nseg];
    const f1 = part.bones[nseg + 1];
    // A hand's fan bones carry its frame (planned-limb.js, `endFrame`): palm down on a limb that walks, palm in on an arm.
    const hand = /** @type {{ socket?: string }} */ (PLANS[pl.end])?.socket === "hand";
    out.push({ id: pl.end, fit: { mirror, keys: pl.endKeys, handles: pl.endHandles ?? handleValues(pl.end, pl.handles ?? []), owner: { kind: "app", slot: part.slot, side: part.side }, follow: { palm: f0, "*": f1 }, origin: anatomy.bones[f0].head, anchor: "palm", scale: pl.endScale, turn: hand ? "palm#frame" : "palm#side" } });
  }
  for (const i of cover.chains) {
    const part = anatomy.parts[i];
    const ch = /** @type {NonNullable<typeof part.chain>} */ (part.chain);
    /** @type {Record<string, number>} */
    const follow = {};
    for (let k = 0; k < part.bones.length - 2; k++) follow[`chain.${k}`] = part.bones[k];
    out.push({ id: ch.plan, fit: { chain: true, owner: { kind: "app", slot: part.slot, side: part.side }, mirror: part.side < 0, keys: ch.keys, follow, origin: anatomy.bones[part.bones[0]].head, anchor: [0, 0, 0], scale: ch.scale } });
  }
  const rb = anatomy.rigblocks;
  // Every mouth a rigblock draws, seated on the skin (part-seats.js); its jaw turns about the part's hinge.
  for (const { m, id, handles, fwd, side, up, s, hinge } of mouthSeats(anatomy)) {
    out.push({ id, fit: { keys: {}, handles, owner: { kind: "mouth", slot: m.slot, side: 0 }, follow: { jaw: m.bone, "*": m.segment }, origin: hinge, anchor: [0, 0, 0], scale: s, turn: qfromBasis(fwd, side, up), pivots: { [m.bone]: { at: hinge, parent: m.segment } } } });
  }
  if (cover.eyes && rb?.eye) {
    for (const r of anatomy.rigid) {
      if (!eyeTakesRigblock(anatomy, r)) continue;
      const fwd = norm3(r.dir);
      // Upright, or as the player has turned it.
      const flat = r.up ? norm3(cross3(r.up, fwd)) : norm3(/** @type {Vec3} */ ([-fwd[1], fwd[0], 0]));
      const up = norm3(/** @type {Vec3} */ ([fwd[1] * flat[2] - fwd[2] * flat[1], fwd[2] * flat[0] - fwd[0] * flat[2], fwd[0] * flat[1] - fwd[1] * flat[0]]));
      const ep = anatomy.parts[r.part];
      out.push({ id: rb.eye, fit: { handles: handleValues(rb.eye, r.handles ?? []), mirror: false, owner: ep ? { kind: "eye", slot: ep.slot, side: ep.side } : undefined, follow: { "*": r.bone }, origin: r.base, anchor: [0, 0, 0], scale: r.radius * 2, turn: qfromBasis(fwd, flat, up) } });
    }
  }
  return out;
}

/** The rigblocks of one creature mesh. */
/** The most an eye rigblock's ball turns from its rest aim, radians. */
const EYE_REACH = 0.55;

export class Rigblocks {
  /** @param {THREE.Object3D} parent where the parts are added (the creature's group, in creature space) */
  constructor(parent) {
    this.parent = parent;
    /** @type {Fitted[]} */
    this.parts = [];
    /**
     * Parts this creature has drawn and does not draw now, by glb and side, to be refitted at the next step of a drag rather
     * than made again (their geometry is shared: `PartMould`).
     * @type {Map<string, PartFrame[]>}
     */
    this.spare = new Map();
    /** All the parts as one mesh, by the form they are in, made when first wanted (`fitDetail`). @type {Map<number, THREE.SkinnedMesh>} */
    this.merged = new Map();
  }

  /** Let the joined meshes go: the parts are about to change. */
  unmerge() {
    for (const m of this.merged.values()) {
      m.removeFromParent();
      m.geometry.dispose();
      /** @type {THREE.Material} */ (m.material).dispose();
      m.skeleton.dispose();
    }
    this.merged.clear();
    for (const p of this.parts) p.ap.group.visible = true;
  }

  /** Draw the parts joined in a form, or each by itself (0). @param {number} level */
  drawMerged(level) {
    const drawn = /** @type {AuthoredPart[]} */ (this.parts.map((p) => p.ap).filter((ap) => ap.meshes.length));
    if (!drawn.length) return;
    if (level && !this.merged.has(level)) {
      const m = mergeParts(drawn, level);
      this.merged.set(level, m);
      this.parent.add(m);
    }
    for (const [l, m] of this.merged) m.visible = l === level;
    for (const p of this.parts) p.ap.group.visible = !level;
  }

  /** A part for a glb and side: a spare one, or a new one, drawn if its glb is loaded. @param {string} id @param {boolean} mirror @returns {PartFrame} */
  take(id, mirror) {
    const kept = this.spare.get(`${id}:${mirror}`)?.pop();
    if (kept) return kept;
    const entry = parsed.get(id);
    if (!entry) return PartFrame.of(PART_FRAMES[id], mirror);
    const ap = new AuthoredPart({ ...entry.gltf, scene: entry.gltf.scene.clone(true) }, entry.bytes, { mirror, mould: entry.moulds[mirror ? 1 : 0] });
    ap.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return ap;
  }

  /**
   * Make a part's mesh ahead of the moment it is wanted, one a call, so that picking it up costs nothing.
   * @param {readonly string[]} ids
   * @returns {boolean} whether one was made (call again for the rest)
   */
  warm(ids) {
    for (const id of ids) {
      if (!parsed.has(id)) continue;
      for (const mirror of [false, true]) {
        const key = `${id}:${mirror}`;
        if (this.spare.get(key)?.length) continue;
        this.spare.set(key, [this.take(id, mirror)]);
        return true;
      }
    }
    return false;
  }

  /** Refit for an anatomy (only the rigblocks already loaded are drawn), using again the meshes it has. @param {Anatomy} anatomy */
  sync(anatomy) {
    this.unmerge();
    for (const p of this.parts) {
      const key = `${p.id}:${p.mirror}`;
      const list = this.spare.get(key);
      if (list) list.push(p.ap);
      else this.spare.set(key, [p.ap]);
    }
    this.parts = fitsOf(anatomy).map(({ id, fit }) => new Fitted(anatomy, id, fit, this.take(id, !!fit.mirror)));
    for (const p of this.parts) {
      p.ap.setDetail(0);
      if (p.ap.group.parent !== this.parent) this.parent.add(p.ap.group);
    }
    for (const list of this.spare.values()) for (const ap of list) ap.group.removeFromParent();
  }

  restPose() {
    for (const p of this.parts) p.restPose();
  }

  /** Draw every part whole (0, as the editor does) or in a lighter form. @param {number} level */
  setDetail(level) {
    if (this.merged.size) this.drawMerged(0);
    for (const p of this.parts) p.ap.setDetail(level);
  }

  /** Draw each part as finely as its size on the screen deserves, and all of them as one mesh once none is large. @param {number} pixels how long one of the creature's own metres is there */
  fitDetail(pixels) {
    let finest = Infinity;
    for (const p of this.parts) {
      p.ap.setDetail(detailFor(p.ap.mould.span * p.s * pixels, p.ap.detail));
      finest = Math.min(finest, p.ap.detail);
    }
    if (this.parts.length) this.drawMerged(finest >= MERGE_FROM ? finest : 0);
  }

  /**
   * @param {ArrayLike<number>} positions
   * @param {ArrayLike<number>} rotations
   * @param {{ point: number[] | null, blink: number } | null} [gaze] where eyes look and how shut they are
   * @param {ReadonlyMap<string, Record<string, number>> | null} [ports] port values by part key (`animated`)
   */
  pose(positions, rotations, gaze = null, ports = null) {
    for (const p of this.parts) p.pose(positions, rotations, gaze, ports?.get(p.key) ?? null);
  }

  /**
   * Lay the gaze and ports on the pose last set, without moving the body (the editor's still body, whose eyes look
   * about and whose parts still move).
   * @param {{ point: number[] | null, blink: number } | null} gaze
   * @param {ReadonlyMap<string, Record<string, number>> | null} ports by part key
   */
  repose(gaze, ports) {
    for (const p of this.parts) p.repose(gaze, ports?.get(p.key) ?? null);
  }

  /**
   * The shape handles of the part an anatomy part's rigblock draws (`Fitted.shapeHandles`): the side the editor picks (the
   * right or only one, as `selectedPart`), else any. Empty for a part no rigblock draws or one without handles.
   * @param {"app" | "eye" | "mouth"} kind
   * @param {number} slot
   * @param {number} [side] the side wanted, when it is drawn
   */
  shapeHandles(kind, slot, side) {
    const mine = this.parts.filter((p) => p.owner && p.owner.kind === kind && p.owner.slot === slot);
    const p = mine.find((q) => q.owner?.side === side) ?? mine.find((q) => /** @type {{ side: number }} */ (q.owner).side <= 0) ?? mine[0];
    return p ? p.shapeHandles() : [];
  }

  /**
   * The anatomy part whose rigblock a ray meets first, as drawn (the skinned meshes, posed), and how far along the ray:
   * for picking a part where it is seen, which for a face's jaw is not where the anatomy's mouth is (`mouthSeats`). A
   * mesh pick costs tens of milliseconds on a big part, so it is for presses, not for every pointer move.
   * @param {THREE.Raycaster} raycaster in world space, with the parts' matrices up to date
   * @returns {{ owner: { kind: "app" | "eye" | "mouth", slot: number, side: number }, distance: number } | null}
   */
  ownerOnRay(raycaster) {
    /** @type {{ owner: { kind: "app" | "eye" | "mouth", slot: number, side: number }, distance: number } | null} */
    let best = null;
    for (const p of this.parts) {
      if (!p.owner || !p.ap.group.visible) continue;
      const hit = raycaster.intersectObject(p.ap.group, true)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { owner: p.owner, distance: hit.distance };
    }
    return best;
  }

  /**
   * Where a mouth a rigblock draws stands, at rest in the creature's space: its hinge and its nose (from its part's
   * length behind the nose), for the editor's ring, which goes round the part as drawn. Null for a mouth the kit draws.
   * @param {number} slot
   * @returns {[Vec3, Vec3] | null}
   */
  mouthSpan(slot) {
    const p = this.parts.find((q) => q.owner?.kind === "mouth" && q.owner.slot === slot);
    const mp = p && MOUTH_PARTS[p.id];
    if (!p || !mp) return null;
    return [p.origin, add3(p.origin, scale3(qrot(p.R, [1, 0, 0]), mp.length * p.s))];
  }

  /** The anatomy parts the rigblocks draw whole (mouths and eyes; a limb's end is not the limb), by kind, slot and side. */
  get drawnWhole() {
    return this.parts.flatMap((p) => (p.owner && p.owner.kind !== "app" ? [p.owner] : []));
  }

  /** The fitted parts that have ports: each one's key, family and port names. */
  get animated() {
    return this.parts.filter((p) => p.portNames.length).map((p) => ({ key: p.key, family: p.family, ports: p.portNames }));
  }

  /**
   * The key of the animated part that a creature bone carries (a foot's first fan bone carries its foot rigblock), or
   * null: how the rig's own motions reach a part's ports (the stride's toe curl to a talon's `toeCurl`).
   * @param {number} bone
   * @returns {string | null}
   */
  keyOf(bone) {
    const p = this.parts.find((q) => q.portNames.length && q.follow.includes(bone));
    return p ? p.key : null;
  }

  /**
   * Where a part is, in the creature's space (its root bone's head as last posed), or null.
   * @param {string} key
   * @returns {Vec3 | null}
   */
  where(key) {
    const p = this.parts.find((q) => q.key === key);
    return p?.base ? /** @type {Vec3} */ ([...p.base.P[0]]) : null;
  }

  /** Paint the parts' skin zones. @param {THREE.Color} colour linear */
  paint(colour) {
    this.unmerge();
    for (const p of this.parts) p.ap.paintZones(colour);
  }

  dispose() {
    this.unmerge();
    for (const p of this.parts) p.dispose();
    for (const list of this.spare.values()) for (const ap of list) ap.dispose();
    this.spare.clear();
    this.parts = [];
  }
}
