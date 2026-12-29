// @ts-check
// Puts parts drawn by code on a creature: on its skin, in the place of its rigblocks (a mouth, its eyes, its hands), each
// hung on the bone it rides, or as its soft limbs, laid along their bones (clay-limb.js): whatever moves the body carries
// them.

import * as THREE from "three";
import { qrot } from "../../body-rig/math.js";
import { bodySurfaceOnRay } from "../../../core/anatomy/placement.js";
import { isSoft, softened } from "../soft-finish.js";
import { layLimb, limbsWorn, withLimbs } from "./clay-limb.js";
import { ClayObject } from "./clay-material.js";
import { bossOf, rooted, seatOf, tailSeat, withBosses } from "./clay-seat.js";
import { withLegs } from "./leg-shapes.js";
import { clayMesh, clayPart } from "./parts.js";

/** @typedef {import("../../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * A part and how it is worn. On the skin: where, how big, and whether on both sides or in a row along the back; in the
 * place of a rigblock, or as a limb, only its dials matter.
 * @typedef {object} Worn
 * @property {string} id
 * @property {number} [a] @property {number} [b]
 * @property {number} [at] @property {number} [around] @property {number} [size] @property {number} [spin] @property {number} [lean] @property {number} [sink] @property {number} [tip]
 * @property {boolean} [pair]
 * @property {"arm" | "leg" | "any"} [limb] a tentacle that is the body's soft limbs of that role, not a thing on its skin
 * @property {number} [slot] only for the limb, eye or mouth of this slot, where a body's others wear something else
 * @property {{ kind: "detail" | "feeler" | "app", slot: number }} [of] the part of the genes it draws, where it stands on the skin for one
 * @property {{ to: number, count: number, swell?: number }} [row] `swell`: how much bigger in the middle
 */

/** Which way the body's grain runs on a bone: along it, away from the nose or the limb's root. @param {Anatomy} anatomy @param {number} bone */
function grainAt(anatomy, bone) {
  const b = anatomy.bones[bone];
  const way = b.name === "jaw" ? -1 : 1;
  return [0, 1, 2].map((k) => (b.tail[k] - b.head[k]) * way);
}

/** Many small ones in a row need not each be drawn as finely as one large. @param {Worn} w */
export const formOf = (w) => (w.row ? 1 : 0);

/** The body as its skin is drawn: with the soft finish, filled out. @param {Anatomy} anatomy */
const drawnBody = (anatomy) => (isSoft(anatomy) ? softened(anatomy) : anatomy);

/** How far the soft finish has raised the skin at a place, that a part there may stand on it as it did. @param {Anatomy} anatomy @param {V3} p @param {V3} out */
function raised(anatomy, p, out) {
  if (!isSoft(anatomy)) return 0;
  const far = anatomy.scale;
  const from = /** @type {V3} */ ([p[0] + out[0] * far, p[1] + out[1] * far, p[2] + out[2] * far]);
  const back = /** @type {V3} */ ([-out[0], -out[1], -out[2]]);
  const [was, is] = [anatomy, softened(anatomy)].map((a) => bodySurfaceOnRay(a, from, back));
  return was && is ? Math.max(0, (is[0] - was[0]) * out[0] + (is[1] - was[1]) * out[1] + (is[2] - was[2]) * out[2]) : 0;
}

/** The skin seats of what is worn. @param {Anatomy} anatomy @param {Worn[]} worn */
export function seatsOf(anatomy, worn) {
  anatomy = drawnBody(anatomy);
  /** @type {{ w: Worn, seat: import("./clay-seat.js").Seat, at: number, side: number }[]} */
  const out = [];
  for (const w of worn) {
    const { seat: kind } = clayPart(w.id);
    if (w.limb) continue;
    if (kind === "tail") out.push({ w, at: 1, side: 0, seat: tailSeat(anatomy, { size: w.size ?? 0.4 }) });
    if (kind !== "skin") continue;
    const n = w.row?.count ?? 1;
    for (let k = 0; k < n; k++) {
      const u = n > 1 ? k / (n - 1) : 0;
      const at = (w.at ?? 0.5) + ((w.row?.to ?? 0) - (w.at ?? 0.5)) * u;
      const size = (w.size ?? 0.2) * (1 + (w.row?.swell ?? 0) * Math.sin(Math.PI * u));
      for (const side of w.pair ? [1, -1] : [1]) out.push({ w, at, side, seat: seatOf(anatomy, { at, around: w.around ?? 0, size, side, spin: w.spin, lean: w.lean, sink: w.sink, tip: w.tip }) });
    }
  }
  return out;
}

/**
 * The body as it is with what it wears for limbs: what the creature, its rig and its skin are all to be made from.
 * @param {Anatomy} anatomy @param {readonly Worn[]} worn @returns {Anatomy}
 */
export const bodyFor = (anatomy, worn) => withLimbs(anatomy, worn);

/** The body as its skin is to be meshed for what it wears. @param {Anatomy} anatomy from `bodyFor` @param {Worn[]} worn @returns {Anatomy} */
export function skinFor(anatomy, worn) {
  for (const w of worn) if (clayPart(w.id).seat === "leg") {
    // Smooth skin has none of a pillar leg's loose folds.
    const b = w.id === "pillar" && isSoft(anatomy) ? 0 : (w.b ?? 0.5);
    anatomy = withLegs(anatomy, w.id, w.a ?? 0.5, b, w.slot);
  }
  return withBosses(anatomy, seatsOf(anatomy, worn).map(({ w, seat, at }) => bossOf(seat, /** @type {[number, number]} */ (clayPart(w.id).foot), at, clayPart(w.id).seat === "tail" ? 1 : undefined)));
}

export class ClayWear {
  /**
   * @param {import("../creature-mesh.js").CreatureMesh} creature made from `bodyFor`
   * @param {Worn[]} worn
   * @param {ClayWear | null} [was] what the creature wore a moment ago, on the bones it had then: parts it still wears are hung again, not made again
   */
  constructor(creature, worn, was = null) {
    this.creature = creature;
    /** `key`: the rigblock it stands in for, by which the rig drives its ports; `side`: 1 left, -1 right; `slot`: of the limb, eye or mouth it is on, else -1; `place`: where it is at rest, in the creature's space; `limb`: the part of the body it is. @type {{ id: string, w: Worn, part: ClayObject, key: string, side: number, slot: number, place: THREE.Matrix4, limb?: number }[]} */
    this.parts = [];
    const anatomy = creature.anatomy;
    const like = { paint: anatomy.paint, length: anatomy.length, scale: anatomy.scale };
    const spare = [...(was?.parts ?? [])];
    /** One it wore already: the same in every way, else the same part with its dials elsewhere. @param {Worn} w @param {import("./clay.js").ClayMesh} mesh */
    const kept = (w, mesh) => {
      let i = spare.findIndex((p) => p.limb === undefined && p.part.mesh === mesh);
      if (i < 0) i = spare.findIndex((p) => p.limb === undefined && p.id === w.id && p.part.holds(mesh));
      return i < 0 ? null : spare.splice(i, 1)[0].part;
    };
    const hang = (/** @type {Worn} */ w, /** @type {THREE.Matrix4} */ place, /** @type {number} */ bone, /** @type {import("./clay-material.js").Rooted} */ root, side = 0, slot = -1, key = "") => {
      const mesh = clayMesh(w.id, w.a, w.b, formOf(w));
      const again = kept(w, mesh);
      if (again) {
        if (again.mesh !== mesh) again.setMesh(mesh);
        again.fit({ ...like, root, rest: place, flow: grainAt(anatomy, bone) });
      }
      const part = again ?? new ClayObject(mesh, { ...like, root, rest: place, flow: grainAt(anatomy, bone) });
      part.object.matrixAutoUpdate = false;
      part.object.matrix.copy(creature.rest[bone]).invert().multiply(place);
      creature.bones[bone].add(part.object);
      this.parts.push({ id: w.id, w, part, key, side, slot, place });
    };
    const at = (/** @type {V3} */ o, /** @type {[V3, V3, V3]} */ [x, y, z], /** @type {number} */ s) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)).scale(new THREE.Vector3(s, s, s)).setPosition(...o);
    for (const { w, seat, side } of seatsOf(anatomy, worn)) hang(w, at(seat.at, seat.axes, seat.size), seat.bone, seat.root, side);
    for (const [limb, w] of limbsWorn(anatomy, worn)) {
      const laid = layLimb(anatomy, limb, w);
      // A limb's grain runs down it.
      const part = new ClayObject(laid.mesh, { ...like, laid, skeleton: creature.skeleton, flow: [0, 0, -1] });
      creature.group.add(part.object);
      this.parts.push({ id: w.id, w, part, key: "", side: anatomy.parts[limb].side, slot: anatomy.parts[limb].slot, place: new THREE.Matrix4(), limb });
    }
    for (const w of worn) {
      const kind = clayPart(w.id).seat;
      if (kind === "skin" || kind === "tail" || kind === "leg") continue;
      for (const f of creature.rigblocks.parts) {
        if (f.family !== kind || (w.slot !== undefined && f.owner?.slot !== w.slot)) continue;
        const s = (f.s * (kind === "mouth" ? (WIDTH[f.id] ?? 1) : 1)) / (WIDTH[w.id] ?? 1);
        // An eye's outer corner is behind on both sides: the left one is drawn the other way about.
        const flip = f.mirror || (kind === "eye" && (f.owner?.side ?? 0) > 0);
        const axes = /** @type {[V3, V3, V3]} */ ([qrot(f.R, [1, 0, 0]), qrot(f.R, [0, flip ? -1 : 1, 0]), qrot(f.R, [0, 0, 1])]);
        f.ap.group.visible = false;
        const trunk = f.follow[Math.max(0, f.ap.parent.indexOf(-1))];
        // Where the part's own origin comes: a foot's is on the ground under its socket.
        let o = f.toCreature([0, 0, 0]);
        if (kind === "eye") {
          const up = raised(anatomy, o, axes[0]) + (isSoft(anatomy) ? (w.id === "wideEye" ? 0.06 : 0.1) * s : 0);
          o = [o[0] + axes[0][0] * up, o[1] + axes[0][1] * up, o[2] + axes[0][2] * up];
        }
        hang(w, at(o, axes, s), trunk, { ...rooted(anatomy, f.origin, axes, s), ...(kind === "hand" || kind === "foot" ? { round: /** @type {[number, number, number, number]} */ ([0, 0, 0, 0.35]), limb: true } : {}) }, f.owner?.side ?? 0, f.owner?.slot ?? -1, f.key);
      }
    }
    for (const p of spare) p.part.dispose();
    if (was) was.parts = [];
  }

  /** Move each part by its own port, and its second one; hands and feet are moved by `follow`. @param {number} value @param {number} [also] */
  setPorts(value, also = 0) {
    for (const p of this.parts) {
      const kind = clayPart(p.id);
      if (kind.port && kind.port !== "grip" && kind.port !== "toeCurl") p.part.setPort(kind.port, value);
      if (kind.also) p.part.setPort(kind.also, also);
    }
  }

  /**
   * Move the hands and feet as the body rig says (its grips and the stride's toe curl), at least as far as `least`.
   * @param {ReadonlyMap<string, Record<string, number>>} ports by part key (`CreatureMesh.gripPorts`, `toeCurlPorts`) @param {number} [least]
   */
  follow(ports, least = 0) {
    for (const p of this.parts) for (const port of ["grip", "toeCurl"]) p.part.setPort(port, Math.max(least, ports.get(p.key)?.[port] ?? 0));
  }

  /** Draw each part in a lighter form. @param {number} form */
  setForm(form) {
    for (const p of this.parts) {
      if (p.limb !== undefined) p.part.setLaid(layLimb(this.creature.anatomy, p.limb, p.w, form));
      else p.part.setMesh(clayMesh(p.id, p.w.a, p.w.b, Math.max(form, formOf(p.w))));
    }
  }

  /** @param {THREE.Vector3} direction @param {THREE.Camera} camera */
  setLight(direction, camera) {
    for (const p of this.parts) p.part.setLight(direction, camera);
  }

  /** Triangles drawn. */
  get triangles() {
    return this.parts.reduce((n, p) => n + p.part.mesh.index.length / 3, 0);
  }

  dispose() {
    for (const p of this.parts) p.part.dispose();
    this.parts = [];
  }
}

/** How many of its own units each mouth is across, so one can stand in another's place; and an insect's eye is bigger than most. @type {Record<string, number>} */
const WIDTH = { grinding_mouth: 1.3, beak: 1, hook_beak: 1.04, carnivore_jaw: 0.96, compoundEye: 0.78, grindingMouth: 1.14, mandibles: 0.95, stagMandibles: 1, crushMandibles: 1, fangedJaw: 0.96, sabreJaw: 0.96, longSnout: 0.9, underbiteJaw: 1.02, needleMaw: 1.06, browsingLips: 0.92, gnawer: 0.96, tuskedMouth: 0.94, plainMouth: 1.12, filterMouth: 0.96, raspingSucker: 1.0, threeJawSucker: 0.94, proboscis: 0.95, shortTrunk: 0.92, coiledTube: 0.85, crusherBeak: 1.04 };
