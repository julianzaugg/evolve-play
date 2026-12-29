// @ts-check
// Authored legs on a creature: for each leg of an anatomy that an authored family draws (authored-select.js), a skinned
// glb mesh hung from the leg's hip and posed from the rig's own joint angles. Each joint's angle is measured from the
// anatomy's own rest pose, where the glb is built to match (archive/blender-parts/build_leg.py), and applied as a
// local rotation on the matching authored bone: the thigh, shin and foot bones in order, the middle toe's two fan
// bones' angles on every toe. The authored leg is scaled to the anatomy's leg and turned to its rest direction, and
// follows the body bone it hangs from. Render-side only; the bones, and so the rig and the pose arrays, are unchanged.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { qconj, qmul, qrot, restQuat } from "../body-rig/math.js";
import { AuthoredPart } from "./authored-part.js";
import { LEG_FAMILIES, authoredLegs, markAuthoredReady } from "./authored-select.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../body-rig/math.js").Quat} Quat */
/** @typedef {import("../body-rig/math.js").Vec3} Vec3 */

const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;

/** Parsed glbs by family key. @type {Map<string, { gltf: import("three/addons/loaders/GLTFLoader.js").GLTF, bytes: number }>} */
const parsed = new Map();
/** @type {Promise<void> | null} */
let loading = null;

/** Fetch and parse every family's glb once; each family becomes available to `legFamily` as its glb arrives. Only the old test pages ask: the game draws none of these. */
export function loadAuthoredLegs() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loading = Promise.all(
    Object.entries(LEG_FAMILIES).map(async ([key, fam]) => {
      try {
        const res = await fetch(new URL(`../../../archive/parts/${fam.file}`, import.meta.url));
        if (!res.ok) throw new Error(`${fam.file}: ${res.status}`);
        const buf = await res.arrayBuffer();
        parsed.set(key, { gltf: await loader.parseAsync(buf, ""), bytes: buf.byteLength });
        markAuthoredReady(key);
      } catch (e) {
        console.warn("authored leg unavailable:", e);
      }
    }),
  ).then(() => undefined);
  return loading;
}

/** One authored leg on a creature. */
class LegInstance {
  /**
   * @param {Anatomy} anatomy
   * @param {number} partIndex
   * @param {string} key
   */
  constructor(anatomy, partIndex, key) {
    const entry = /** @type {NonNullable<ReturnType<typeof parsed.get>>} */ (parsed.get(key));
    this.part = anatomy.parts[partIndex];
    this.partIndex = partIndex;
    this.anatomy = anatomy;
    this.ap = new AuthoredPart({ scene: clone(entry.gltf.scene) }, entry.bytes);
    const g = this.part.genes;
    // The keys the genes have a counterpart for; the length is the scale, below.
    // Girth and taper are fitted bone by bone below (the shape keys stay at their base), so the leg is as thick as the anatomy's.
    this.ap.setShape({ legLength: 0.5, girth: 0, taper: 0, toeLength: 0.5, clawSize: lerp(0.3, 1, g.keratin ?? 0.5) });
    const bones = anatomy.bones;
    const nseg = this.part.bones.length - 2;
    /** The anatomy bone each authored bone follows: the limb bones in order, the fan bones after them. @type {Record<string, number>} */
    this.follow = {};
    for (let k = 0; k < nseg; k++) this.follow[`app0L${k}`] = this.part.bones[k];
    const f0 = this.part.bones[nseg];
    const f1 = this.part.bones[nseg + 1];
    for (const t of ["f", "t", "i", "r"]) {
      this.follow[`app0L${t}0`] = f0;
      this.follow[`app0L${t}1`] = f1;
    }
    this.restQ = bones.map(restQuat);
    this.qloc = bones.map((b, i) => (b.parent < 0 ? this.restQ[i] : qmul(qconj(this.restQ[b.parent]), this.restQ[i])));
    const b0 = this.part.bones[0];
    this.hip = b0;
    const authoredLen = Array.from({ length: nseg }, (_, k) => `app0L${k}`).reduce((s, n) => {
      const h = this.ap.restPoint(n, 0);
      const t = this.ap.restPoint(n, 1);
      return s + Math.hypot(t[0] - h[0], t[1] - h[1], t[2] - h[2]);
    }, 0);
    const anatomyLen = this.part.bones.slice(0, nseg).reduce((s, i) => s + Math.hypot(bones[i].tail[0] - bones[i].head[0], bones[i].tail[1] - bones[i].head[1], bones[i].tail[2] - bones[i].head[2]), 0);
    this.scale = anatomyLen / authoredLen;
    // The rig plants the anatomy's own foot, so each authored bone is stretched to the anatomy bone's length (the girth keeps the
    // uniform scale): a uniformly scaled leg would miss its planted foot by the difference. The fan's two bones set the toes.
    /** @type {Record<string, number>} */
    this.stretch = {};
    const fit = (/** @type {string} */ name, /** @type {number} */ bone) => {
      const h = this.ap.restPoint(name, 0);
      const t = this.ap.restPoint(name, 1);
      const want = Math.hypot(bones[bone].tail[0] - bones[bone].head[0], bones[bone].tail[1] - bones[bone].head[1], bones[bone].tail[2] - bones[bone].head[2]);
      const have = Math.hypot(t[0] - h[0], t[1] - h[1], t[2] - h[2]) * this.scale;
      return have > 1e-6 ? Math.max(0.3, Math.min(3, want / have)) : 1;
    };
    /** Each bone's girth as a multiple of the glb's, towards the anatomy's own radius for that bone (softened: the glb keeps some shape). @type {Record<string, number>} */
    this.thick = {};
    const radii = this.ap.rig.radius ?? {};
    const fatten = (/** @type {string} */ name, /** @type {number} */ bone) => {
      const have = (radii[name] ?? 0) * this.scale;
      return have > 1e-6 ? Math.max(0.4, Math.min(1.7, (bones[bone].radius / have) ** 0.85)) : 1;
    };
    for (let k = 0; k < nseg; k++) {
      this.stretch[`app0L${k}`] = fit(`app0L${k}`, this.part.bones[k]);
      this.thick[`app0L${k}`] = fatten(`app0L${k}`, this.part.bones[k]);
    }
    for (const t of ["f", "t", "i", "r"]) {
      if (this.ap.index.has(`app0L${t}0`)) {
        this.stretch[`app0L${t}0`] = fit("app0Lf0", f0);
        this.thick[`app0L${t}0`] = fatten(`app0L${t}0`, f0);
      }
      if (this.ap.index.has(`app0L${t}1`)) {
        this.stretch[`app0L${t}1`] = fit("app0Lf1", f1);
        this.thick[`app0L${t}1`] = fatten(`app0L${t}1`, f1);
      }
    }
    /** The turn from the authored thigh's rest frame to the anatomy's. */
    this.align = qmul(this.restQ[b0], qconj(this.ap.restQ[/** @type {number} */ (this.ap.index.get("app0L0"))]));
    this.ap.group.scale.setScalar(this.scale);
    this.ap.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  /** Hang the leg from the hip at rest. */
  restPose() {
    this.place(this.anatomy.bones[this.hip].head, [0, 0, 0, 1]);
    this.ap.pose({}, {}, this.stretch, this.thick);
  }

  /**
   * How far the leg's lowest point (a toe, a claw, a hoof) reaches below its ankle at rest, in the creature's space: what the
   * gait needs to stand the foot on the ground.
   */
  drop() {
    this.restPose();
    this.ap.group.updateMatrix();
    const low = this.ap.lowestZ(this.ap.group.matrix);
    const ankle = this.anatomy.bones[this.part.bones[this.part.bones.length - 2]].head[2];
    return Math.max(0, ankle - low);
  }

  /**
   * Pose from the rig's bone positions and rotations.
   * @param {ArrayLike<number>} positions
   * @param {ArrayLike<number>} rotations
   */
  pose(positions, rotations) {
    const rot = (/** @type {number} */ i) => /** @type {Quat} */ ([rotations[i * 4], rotations[i * 4 + 1], rotations[i * 4 + 2], rotations[i * 4 + 3]]);
    const delta = (/** @type {number} */ i) => {
      const p = this.anatomy.bones[i].parent;
      return qmul(qconj(this.qloc[i]), p < 0 ? rot(i) : qmul(qconj(rot(p)), rot(i)));
    };
    /** @type {Record<string, Quat>} */
    const local = {};
    for (const [name, i] of Object.entries(this.follow)) local[name] = delta(i);
    this.ap.pose({}, local, this.stretch, this.thick);
    const body = this.anatomy.bones[this.hip].parent;
    this.place([positions[this.hip * 3], positions[this.hip * 3 + 1], positions[this.hip * 3 + 2]], body < 0 ? [0, 0, 0, 1] : qmul(rot(body), qconj(this.restQ[body])));
  }

  /** @param {ArrayLike<number>} hip @param {Quat} turn the body bone's turn from its rest */
  place(hip, turn) {
    const g = this.ap.group;
    g.position.set(hip[0], hip[1], hip[2]);
    const q = qmul(turn, this.align);
    g.quaternion.set(q[0], q[1], q[2], q[3]);
  }

  dispose() {
    this.ap.dispose();
    this.ap.group.removeFromParent();
  }
}

/** The authored legs of one creature mesh. */
export class AuthoredLegs {
  /** @param {THREE.Object3D} parent where the legs are added (the creature's group, in creature space) */
  constructor(parent) {
    this.parent = parent;
    /** @type {LegInstance[]} */
    this.legs = [];
  }

  /** Rebuild for an anatomy. @param {Anatomy} anatomy */
  sync(anatomy) {
    for (const l of this.legs) l.dispose();
    this.legs = authoredLegs(anatomy).map((p) => new LegInstance(anatomy, p.part, p.key));
    for (const l of this.legs) {
      this.parent.add(l.ap.group);
      l.restPose();
    }
  }

  restPose() {
    for (const l of this.legs) l.restPose();
  }

  /** How far each authored leg's lowest point is below its ankle, by part index: see `rigAnatomy`. @returns {Map<number, number>} */
  drops() {
    return new Map(this.legs.map((l) => [l.partIndex, l.drop()]));
  }

  /** @param {ArrayLike<number>} positions @param {ArrayLike<number>} rotations */
  pose(positions, rotations) {
    for (const l of this.legs) l.pose(positions, rotations);
  }

  /** Multiply the legs' clay by a colour, as the creature's paint. @param {THREE.ColorRepresentation} colour */
  tint(colour) {
    for (const l of this.legs) l.ap.tint(colour);
  }

  dispose() {
    for (const l of this.legs) l.dispose();
    this.legs = [];
  }
}
