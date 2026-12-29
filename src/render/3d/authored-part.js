// @ts-check
// An authored part: a glTF made in Blender (`archive/parts/*.glb`), skinned on the project's own bone frames. glTF is y-up
// and the project z-up, so the geometry is turned about x on load; the glTF's own bones are not used. A flat skeleton
// is rebuilt in the project's bone frames (x along the bone, z up) from the `rig` JSON in the armature node's extras,
// and a pose is the world position and rotation of each bone, as `CreatureMesh.setPose` takes them. Shape keys move
// the joints too (the extras say how), so a morphed part still bends about its joints. Render-side only.

import * as THREE from "three";
import { compact } from "./part-detail.js";
import { PartFrame, rigFromManifest } from "./part-frame.js";
import { contactNames, unplantedMask } from "./rigblock-select.js";
import { qconj, qmul, qrot, sub } from "../body-rig/math.js";

/** @typedef {import("../body-rig/math.js").Vec3} Vec3 */
/** @typedef {import("../body-rig/math.js").Quat} Quat */


/**
 * glTF is y-up and the project z-up: turn a geometry (positions, normals and the morph targets' deltas) about x.
 * @param {THREE.BufferGeometry} g
 */
function toZUp(g) {
  const turn = (/** @type {THREE.BufferAttribute | THREE.InterleavedBufferAttribute} */ a) => {
    for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i), -a.getZ(i), a.getY(i));
  };
  turn(g.attributes.position);
  turn(g.attributes.normal);
  for (const key of ["position", "normal"]) for (const a of g.morphAttributes[key] ?? []) turn(a);
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

/**
 * Mirror a z-up geometry across y (a left part made right): positions, normals, morph deltas, and the triangles' winding.
 * @param {THREE.BufferGeometry} g
 */
function mirrorY(g) {
  const flip = (/** @type {THREE.BufferAttribute | THREE.InterleavedBufferAttribute} */ a) => {
    for (let i = 0; i < a.count; i++) a.setY(i, -a.getY(i));
  };
  flip(g.attributes.position);
  flip(g.attributes.normal);
  for (const key of ["position", "normal"]) for (const a of g.morphAttributes[key] ?? []) flip(a);
  const idx = g.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, b);
    }
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

/** The skin zones' vertex colours in a rigblock (`ZONES` in archive/blender-parts/parts/partlib.py), linear. */
const SKIN_ZONE = [0.8, 0.8, 0.8];
const SKIN_DARK_ZONE = [0.62, 0.6, 0.58];
/** `skinDark` is the paint at this brightness (`SKIN_DARK` in partlib.py). */
export const SKIN_DARK = 0.72;

/** Which paint a vertex wears: 0 its own colour, 1 the creature's, 2 the creature's darkened. @param {THREE.BufferAttribute | THREE.InterleavedBufferAttribute} c */
function zonesOf(c) {
  const near = (/** @type {number} */ i, /** @type {number[]} */ ref) => Math.abs(c.getX(i) - ref[0]) < 0.02 && Math.abs(c.getY(i) - ref[1]) < 0.02 && Math.abs(c.getZ(i) - ref[2]) < 0.02;
  return Float32Array.from({ length: c.count }, (_, i) => (near(i, SKIN_ZONE) ? 1 : near(i, SKIN_DARK_ZONE) ? 2 : 0));
}

/**
 * What every part of one glb and side shares: its meshes' geometry, whole and in lighter forms (part-detail.js), upright and
 * mirrored once. A part of its own geometry cost some 2 MB and 6 ms each, and a creature has seven (2026-12-22).
 */
export class PartMould {
  /** @param {Uint16Array[]} [lods] the lighter forms' triangles, over the glb's vertices */
  constructor(lods = []) {
    this.lods = lods;
    /** By mesh, then by form. @type {{ forms: THREE.BufferGeometry[], unplanted: Uint8Array | null }[]} */
    this.meshes = [];
    /** Corner to corner of the whole part, its own units. */
    this.span = 1;
  }

  /** A mesh's geometry in a form, made when first wanted. @param {number} k @param {number} level @param {boolean} mirrored */
  form(k, level, mirrored) {
    const { forms } = this.meshes[k];
    const at = Math.min(level, this.lods.length);
    if (forms[at]) return forms[at];
    const whole = forms[0];
    const { keep, index } = compact(this.lods[at - 1], whole.attributes.position.count, mirrored);
    const few = (/** @type {THREE.BufferAttribute | THREE.InterleavedBufferAttribute} */ a) => {
      const n = a.itemSize;
      const data = new Float32Array(keep.length * n);
      for (let i = 0; i < keep.length; i++) for (let c = 0; c < n; c++) data[i * n + c] = a.getComponent(keep[i], c);
      return new THREE.BufferAttribute(data, n);
    };
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(whole.attributes)) g.setAttribute(name, few(a));
    for (const [name, list] of Object.entries(whole.morphAttributes)) g.morphAttributes[name] = list.map(few);
    g.morphTargetsRelative = whole.morphTargetsRelative;
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingBox = whole.boundingBox;
    g.boundingSphere = whole.boundingSphere;
    forms[at] = g;
    return g;
  }
}

export class AuthoredPart extends PartFrame {
  /**
   * @param {import("three/addons/loaders/GLTFLoader.js").GLTF} gltf
   * @param {number} bytes the file's size
   * @param {{ mirror?: boolean, mould?: PartMould }} [options] `mirror`: a left part drawn on the right (geometry and joints
   *   mirrored across y; the bones' `up` is kept, so their frames match the anatomy's, which uses the same `up` on both sides);
   *   `mould`: shared by the parts of this glb and side, else the part has geometry of its own
   */
  constructor(gltf, bytes, options = {}) {
    /** @type {THREE.SkinnedMesh[]} */
    const meshes = [];
    /** @type {string | null} */
    let rigJson = null;
    /** @type {string | null} */
    let partJson = null;
    gltf.scene.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) meshes.push(o);
      if (typeof o.userData?.rig === "string") rigJson = o.userData.rig;
      if (typeof o.userData?.part === "string") partJson = o.userData.part;
    });
    /** The rigblock manifest, for a part built to the standard (null for the older experiments). @type {any} */
    const manifest = partJson ? JSON.parse(partJson) : null;
    if (!rigJson && !manifest) throw new Error("the glb has no `rig` or `part` extras");
    /** @type {import("./part-frame.js").PartSkeleton} */
    const rig = manifest ? rigFromManifest(manifest) : JSON.parse(/** @type {string} */ (rigJson));
    // The glTF loader strips characters such as dots from node names (`limb.0` arrives as `limb0`): map them back.
    const original = new Map(Object.keys(rig.bones).map((n) => [THREE.PropertyBinding.sanitizeNodeName(n), n]));
    // The skin's joints, in the order the vertices index them, by their names in the extras; and the shape keys.
    const names = meshes[0].skeleton.bones.map((b) => original.get(b.name) ?? b.name);
    super(manifest, rig, names, Object.keys(meshes[0].morphTargetDictionary ?? {}), !!options.mirror);
    this.bytes = bytes;
    this.meshes = meshes;
    /** In the project's z-up space: the caller sets it upright in the y-up world. */
    this.group = new THREE.Group();
    this.root = new THREE.Group();
    this.group.add(this.root);
    this.bones = this.names.map((n) => {
      const b = new THREE.Bone();
      b.name = n;
      this.root.add(b);
      return b;
    });
    this.skeleton = new THREE.Skeleton(this.bones, this.names.map(() => new THREE.Matrix4()));
    const shared = !!options.mould;
    this.shared = shared;
    this.mould = options.mould ?? new PartMould();
    /** The form drawn: 0 whole, then lighter (`setDetail`). */
    this.detail = 0;
    /** The creature's paint on the skin zones, rgb linear, and whether there is any. */
    this.paint = { value: new THREE.Vector4(0, 0, 0, 0) };
    // Which vertices may never bear weight: the claws of a part that stands on pads, so the editor plants a foot and lays the
    // test drive's ground by its pads, never by its claw tips (`mesh.userData.unplanted`, 1 for such a vertex).
    const contacts = contactNames(this.manifest);
    for (const [k, mesh] of this.meshes.entries()) {
      if (!this.mould.meshes[k]) {
        const g = mesh.geometry.clone();
        toZUp(g);
        if (this.mirrored) mirrorY(g);
        const c = g.attributes.color;
        if (c) g.setAttribute("aZone", new THREE.BufferAttribute(zonesOf(c), 1));
        this.mould.meshes[k] = { forms: [g], unplanted: c ? unplantedMask(/** @type {ArrayLike<number>} */ (c.array), c.itemSize, contacts) : null };
        if (k === 0) this.mould.span = /** @type {THREE.Box3} */ (g.boundingBox).getSize(new THREE.Vector3()).length();
      }
      const { forms, unplanted } = this.mould.meshes[k];
      mesh.geometry = forms[0];
      if (unplanted) mesh.userData.unplanted = unplanted;
      mesh.material = this.paintable(/** @type {THREE.Material} */ (mesh.material).clone(), !!forms[0].attributes.aZone);
      mesh.removeFromParent();
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      mesh.scale.set(1, 1, 1);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      mesh.bind(this.skeleton, new THREE.Matrix4());
    }
    /** @type {Quat[]} */
    this.qloc = [];
    /** @type {Vec3[]} */
    this.ploc = [];
    this.setShape({});
  }

  /** A material whose skin zones wear this part's paint, whatever geometry it draws. @param {THREE.Material} material @param {boolean} zoned */
  paintable(material, zoned) {
    if (!zoned) return material;
    const { paint } = this;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPaint = paint;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aZone;\nuniform vec4 uPaint;")
        .replace("#include <color_vertex>", `#include <color_vertex>\nif (uPaint.w > 0.5 && aZone > 0.5) vColor.rgb = uPaint.rgb * (aZone > 1.5 ? ${SKIN_DARK} : 1.0);`);
    };
    // One program for every part: they differ only in the uniform.
    material.customProgramCacheKey = () => "authored-part";
    return material;
  }

  /** @override Draw the part whole (0) or in a lighter form (part-detail.js). @param {number} level */
  setDetail(level) {
    if (level === this.detail) return;
    this.detail = level;
    this.meshes.forEach((m, k) => (m.geometry = this.mould.form(k, level, this.mirrored)));
  }

  /** Triangles, vertices, and the most skin influences on any vertex. */
  stats() {
    let tris = 0;
    let verts = 0;
    let influences = 0;
    for (const m of this.meshes) {
      tris += (m.geometry.index?.count ?? 0) / 3;
      verts += m.geometry.attributes.position.count;
      const w = m.geometry.attributes.skinWeight;
      for (let i = 0; i < w.count; i++) {
        let n = 0;
        for (let k = 0; k < 4; k++) if (w.getComponent(i, k) > 1e-4) n++;
        influences = Math.max(influences, n);
      }
    }
    return { tris, verts, influences, meshes: this.meshes.length, bytes: this.bytes, morphTargets: this.keys.length };
  }

  /**
   * Set the shape keys: the morph targets on every mesh, and the skeleton's rest frames to match.
   * @override
   * @param {Record<string, number>} values 0 .. 1 per key
   */
  setShape(values) {
    super.setShape(values);
    for (const m of this.meshes) {
      for (const [k, i] of Object.entries(m.morphTargetDictionary ?? {})) /** @type {number[]} */ (m.morphTargetInfluences)[i] = this.values[k] ?? 0;
    }
    const n = this.names.length;
    this.qloc = this.restQ.map((q, i) => (this.parent[i] < 0 ? q : qmul(qconj(this.restQ[this.parent[i]]), q)));
    this.ploc = this.head.map((h, i) => (this.parent[i] < 0 ? /** @type {Vec3} */ ([0, 0, 0]) : qrot(qconj(this.restQ[this.parent[i]]), sub(h, this.head[this.parent[i]]))));
    for (let i = 0; i < n; i++) {
      const rest = new THREE.Matrix4().compose(new THREE.Vector3(...this.head[i]), new THREE.Quaternion(...this.restQ[i]), new THREE.Vector3(1, 1, 1));
      this.skeleton.boneInverses[i].copy(rest).invert();
    }
    this.pose({}, {});
  }

  /**
   * Pose the bones as the rig does: forward kinematics over the rest frames, with a world rotation (turning a bone and
   * everything below it about its head) or a local one (about its own axes) added to named bones.
   * @param {Record<string, Quat>} worldRot
   * @param {Record<string, Quat>} localRot
   * @param {Record<string, number>} [stretch] a bone's length as a multiple of its rest length (its girth is not touched),
   *   so a part can be fitted to the anatomy's own bone lengths: what hangs from the bone's far end moves with it
   * @param {Record<string, number>} [thick] a bone's girth as a multiple of its rest girth, about its own axis
   */
  pose(worldRot, localRot, stretch = {}, thick = {}) {
    const n = this.names.length;
    /** @type {Vec3[]} */
    const P = [];
    /** @type {Quat[]} */
    const Q = [];
    for (let i = 0; i < n; i++) {
      const p = this.parent[i];
      /** @type {Quat} */
      let q;
      if (p < 0) {
        q = this.restQ[i];
        P[i] = this.head[i];
      } else {
        q = qmul(Q[p], this.qloc[i]);
        const sp = stretch[this.names[p]] ?? 1;
        const o = qrot(Q[p], [this.ploc[i][0] * sp, this.ploc[i][1], this.ploc[i][2]]);
        P[i] = [P[p][0] + o[0], P[p][1] + o[1], P[p][2] + o[2]];
      }
      const w = worldRot[this.names[i]];
      if (w) q = qmul(w, q);
      const l = localRot[this.names[i]];
      if (l) q = qmul(q, l);
      Q[i] = q;
      this.bones[i].position.set(...P[i]);
      this.bones[i].quaternion.set(...q);
      const tk = thick[this.names[i]] ?? 1;
      this.bones[i].scale.set(stretch[this.names[i]] ?? 1, tk, tk);
    }
  }

  /**
   * The lowest point (smallest z) of the skinned, shaped mesh in the space of a matrix applied after it, from the bones' current
   * pose: skinning done here, on the bones' own transforms, so it does not depend on the scene's world matrices being up to date.
   * @param {THREE.Matrix4} after the matrix that takes the part's space to the one measured in (for a leg hung from a hip: its group's matrix)
   * @returns {number}
   */
  lowestZ(after) {
    const skin = this.bones.map((b, i) => new THREE.Matrix4().compose(b.position, b.quaternion, b.scale).multiply(this.skeleton.boneInverses[i]).premultiply(after));
    const v = new THREE.Vector3();
    const t = new THREE.Vector3();
    let low = Infinity;
    for (const m of this.meshes) {
      const pos = m.geometry.attributes.position;
      const si = m.geometry.attributes.skinIndex;
      const sw = m.geometry.attributes.skinWeight;
      const morphs = m.geometry.morphAttributes.position ?? [];
      const w = /** @type {number[]} */ (m.morphTargetInfluences ?? []);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        // The shape keys come first, as on the GPU (glTF's morph targets are relative).
        for (let k = 0; k < morphs.length; k++) {
          if (!w[k]) continue;
          v.x += w[k] * morphs[k].getX(i);
          v.y += w[k] * morphs[k].getY(i);
          v.z += w[k] * morphs[k].getZ(i);
        }
        let z = 0;
        for (let j = 0; j < 4; j++) {
          const wj = sw.getComponent(i, j);
          if (wj > 0) z += wj * t.copy(v).applyMatrix4(skin[si.getComponent(i, j)]).z;
        }
        if (z < low) low = z;
      }
    }
    return low;
  }

  /**
   * Paint a rigblock's skin zones (by their vertex colours): `skin` takes the colour, `skinDark` the colour darkened; teeth, pads,
   * claws, eyes and the mouth's lining keep their own.
   * @param {THREE.Color} colour linear
   * @override
   */
  paintZones(colour) {
    this.paint.value.set(colour.r, colour.g, colour.b, 1);
  }

  /**
   * Pose the bones directly: each bone's position and rotation in the part's parent space, at a uniform scale (a rigblock
   * fitted to an anatomy, never stretched).
   * @param {Vec3[]} P
   * @param {Quat[]} Q
   * @param {number} s
   * @param {(Vec3 | null)[] | null} [scales] each bone's own scale along and across it (a shape handle's), times `s`
   * @override
   */
  setWorld(P, Q, s, scales = null) {
    for (let i = 0; i < this.bones.length; i++) {
      this.bones[i].position.set(...P[i]);
      this.bones[i].quaternion.set(...Q[i]);
      const k = scales?.[i];
      if (k) this.bones[i].scale.set(s * k[0], s * k[1], s * k[2]);
      else this.bones[i].scale.setScalar(s);
    }
  }

  /** Multiply the paint-able material's colour (the clay), leaving the mouth lining and the tongue alone. @param {THREE.ColorRepresentation} colour */
  tint(colour) {
    for (const m of this.meshes) {
      const mat = /** @type {THREE.MeshStandardMaterial} */ (m.material);
      if (mat.name === "beak_clay" || mat.name === "clay_skin" || mat.name === "mouth_skin") mat.color.set(colour);
    }
  }

  dispose() {
    for (const m of this.meshes) {
      /** @type {THREE.Material} */ (m.material).dispose();
      if (!this.shared) m.geometry.dispose();
    }
    this.skeleton.dispose();
  }
}
