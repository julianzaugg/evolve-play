// @ts-check
// A creature in three.js, built from its anatomy: the meshed skin as a SkinnedMesh on a Skeleton made from
// the anatomy's bones in the rest pose, driven each frame on the GPU (no per-frame normal recompute, the
// 0.5 art spike's main cost). Rigid pieces ride on bones: eyes (looking where they are told), teeth,
// claws and spikes; fin membranes and crests are skinned ribbons between their rays; feelers are skinned
// tubes. All bones hang flat from one root in the creature's own space (x forward, y left, z up), so a
// pose is just a position and rotation per bone, which is what the pose solver gives.
//
// Owns no simulation state: it draws an anatomy and a pose.

import * as THREE from "three";
import { CURL_FULL } from "../body-rig/gait-styles.js";
import { jawAngle } from "../../core/anatomy/mouth.js";
import { buildMouths } from "./mouth-kit.js";
import { buildDigits } from "./part-kits/digits.js";
import { AuthoredLegs } from "./authored-legs.js";
import { anatomyPalette } from "../palette.js";
import { faceMaterial, facePieces, faceReady, faceSockets } from "./authored-face.js";
import { rigAnatomy, skinAnatomy } from "./authored-select.js";
import { Rigblocks, mouthCovered } from "./rigblocks.js";
import { spineCarry } from "./spine-carry.js";
import { colourOf, makeEyeMaterial, makeFinMaterial, makeKeratinMaterial, makeSkinMaterial, makeSlitMaterial, makeSuckerMaterial, makeTongueMaterial, makeLiningMaterial } from "./skin-material.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Bone} AnatomyBone */
/** @typedef {import("./mesh-job.js").SkinMesh} SkinMesh */
/** @typedef {[number, number, number]} Vec3 */

/**
 * A bone's rest frame: x along the bone, z its `up`, y completing a right-handed frame.
 * @param {AnatomyBone} bone
 * @returns {THREE.Matrix4}
 */
export function restMatrix(bone) {
  const x = new THREE.Vector3().subVectors(new THREE.Vector3(...bone.tail), new THREE.Vector3(...bone.head));
  if (x.lengthSq() < 1e-14) x.set(1, 0, 0);
  x.normalize();
  const z = new THREE.Vector3(...bone.up);
  z.addScaledVector(x, -z.dot(x));
  if (z.lengthSq() < 1e-10) z.set(0, 0, 1).addScaledVector(x, -x.z);
  if (z.lengthSq() < 1e-10) z.set(0, 1, 0);
  z.normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(...bone.head);
}

/** @param {readonly number[]} a @param {readonly number[]} b */
const distance3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * What the player chose for the creature's look beyond its paint: purely visual, so no gene sets it.
 * @typedef {object} Look
 * @property {string} [face] an authored face style (`FACE_STYLES` in authored-face.js) in place of the procedural mouth
 * @property {boolean} [noMouth] draw no mouth (a part shown alone, such as the editor's part under the pointer)
 */

export class CreatureMesh {
  /**
   * @param {Anatomy} anatomy
   * @param {{ look?: Look }} [options]
   */
  constructor(anatomy, options = {}) {
    /** What the player chose for the look (not `look`, which turns the eyes). @type {Look} */
    this.appearance = options.look ?? {};
    /** The authored faces' clay. */
    this.faceClay = faceMaterial();
    /** The creature's root: place and turn this in the world. */
    this.group = new THREE.Group();
    this.group.name = "creature";
    /** @type {Anatomy} */
    this.anatomy = anatomy;
    this.skin = makeSkinMaterial(anatomy.paint, anatomy.length, anatomy.scale);
    this.fin = makeFinMaterial(anatomy.paint);
    this.keratin = makeKeratinMaterial(anatomy.paint);
    this.hoof = hoofMaterial(this.keratin);
    this.slit = makeSlitMaterial(anatomy.paint);
    this.tongue = makeTongueMaterial(anatomy.paint);
    this.sucker = makeSuckerMaterial(anatomy.paint);
    this.lining = makeLiningMaterial(anatomy.paint);
    /** The mouth part's pieces, rebuilt with each anatomy. @type {THREE.Object3D[]} */
    this.kitObjects = [];
    /** @type {THREE.Bone[]} */
    this.bones = [];
    /** @type {THREE.Matrix4[]} */
    this.rest = [];
    this.skeleton = new THREE.Skeleton([]);
    this.root = new THREE.Object3D();
    this.group.add(this.root);
    this.body = new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.skin);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.body.frustumCulled = false;
    // Hidden until the first skin arrives from the mesher.
    this.body.visible = false;
    this.group.add(this.body);
    /** The anatomy the skin on show was meshed for. @type {Anatomy | null} */
    this.skinOf = null;
    /** The skin's own bones while it is carried onto a newer anatomy (`carrySkin`), or null. @type {THREE.Object3D | null} */
    this.carrier = null;
    /** @type {THREE.SkinnedMesh | null} */
    this.membranes = null;
    /** @type {THREE.SkinnedMesh | null} */
    this.feelers = null;
    /** @type {{ mesh: THREE.Mesh, bone: number, look: THREE.Vector3, base: THREE.Quaternion }[]} */
    this.eyes = [];
    /** @type {THREE.Object3D[]} */
    this.attached = [];
    /** Authored parts that replace procedural legs (authored-select.js), drawn as their own skinned meshes. */
    this.authored = new AuthoredLegs(this.group);
    /** The rigblocks a reference body is built from (rigblocks.js): its planned legs, its mouth, its eyes. */
    this.rigblocks = new Rigblocks(this.group);
    this.setAnatomy(anatomy);
  }

  /**
   * Rebuild the skeleton and rigid pieces for a new anatomy. The skin keeps its last mesh until `setSkin`
   * brings one for this anatomy (the mesh worker is asynchronous); with `carry` that mesh is posed onto the new anatomy
   * meanwhile, so the skin follows a drag at every frame and the mesher only refines it.
   * @param {Anatomy} anatomy
   * @param {{ carry?: boolean, end?: "nose" | "tail" | null }} [options] `end`: the end of the spine that gained or lost
   *   vertebrae, if one did
   */
  setAnatomy(anatomy, options = {}) {
    this.anatomy = anatomy;
    for (const o of this.attached) {
      o.removeFromParent();
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    }
    this.attached = [];
    for (const e of this.eyes) /** @type {THREE.Material} */ (e.mesh.material).dispose();
    this.eyes = [];
    for (const b of this.bones) b.removeFromParent();
    this.bones = anatomy.bones.map((b, i) => {
      const bone = new THREE.Bone();
      bone.name = b.name || `bone${i}`;
      return bone;
    });
    this.rest = anatomy.bones.map(restMatrix);
    for (let i = 0; i < this.bones.length; i++) {
      this.root.add(this.bones[i]);
      this.rest[i].decompose(this.bones[i].position, this.bones[i].quaternion, this.bones[i].scale);
    }
    this.skeleton = new THREE.Skeleton(this.bones, this.rest.map((m) => m.clone().invert()));
    this.body.bind(this.skeleton, new THREE.Matrix4());
    this.skin.setPaint(anatomy.paint, anatomy.length, anatomy.scale);
    this.fin.setPaint(anatomy.paint);
    this.keratin.color.copy(makeKeratinMaterial(anatomy.paint).color);
    this.hoof.color.copy(this.keratin.color).multiplyScalar(0.42);
    this.slit.color.copy(makeSlitMaterial(anatomy.paint).color);
    this.tongue.color.copy(makeTongueMaterial(anatomy.paint).color);
    this.sucker.color.copy(makeSuckerMaterial(anatomy.paint).color);
    this.lining.color.copy(makeLiningMaterial(anatomy.paint).color);
    // The rigid pieces and digit kits of a leg an authored part draws are left out (and so is its flesh, in the mesher).
    this.shown = skinAnatomy(anatomy);
    this.buildRigid();
    // A chosen face style draws the mouth (and a brow) in place of the procedural kit, once its glb has loaded.
    const face = faceReady(this.appearance.face) ? /** @type {string} */ (this.appearance.face) : null;
    // Every mouth: the kit draws each one a rigblock does not (a toothed mouth is the carnivore jaw rigblock).
    this.buildMouth(face || this.appearance.noMouth ? null : buildMouths(anatomy, (m) => mouthCovered(anatomy, m)), buildDigits(this.shown));
    if (face) this.buildFace(face);
    this.buildMembranes();
    this.buildFeelers();
    this.authored.sync(anatomy);
    this.authored.tint(authoredTint(anatomy));
    this.rigblocks.sync(anatomy);
    this.rigblocks.paint(rigblockPaint(anatomy));
    if (options.carry) this.carrySkin(options.end ?? null);
    else this.dropCarrier();
  }

  /**
   * Pose the skin on show, meshed for an older anatomy, onto the current one: each of its bones is laid on the bone of the
   * same name, stretched to its length and swollen to its thickness. A bone the body no longer has draws in to nothing, a
   * bone the skin has not got yet waits for its mesh. Along the spine a body that gained or lost vertebrae at one end
   * stretches or gathers the few bones there over what there is now (`spineCarry`), so the end is under the pointer, and
   * bent as it is, before it is meshed.
   * @param {"nose" | "tail" | null} end
   */
  carrySkin(end) {
    const from = this.skinOf;
    this.dropCarrier();
    if (!from || from === this.anatomy) return;
    const to = this.anatomy;
    /** @type {Map<string, number>} */
    const byName = new Map(to.bones.map((b, i) => [b.name, i]));
    const n0 = from.spine.bones.length;
    const n1 = to.spine.bones.length;
    const along = spineCarry(n0, n1, end);
    const joints = to.spine.joints;
    /** A point of the spine now, by joint and share of the way to the next. @param {number} s @returns {Vec3} */
    const onSpine = (s) => {
      const j = Math.max(0, Math.min(n1 - 1, Math.floor(s)));
      const f = Math.max(0, Math.min(1, s - j));
      const [a, b] = [joints[j], joints[j + 1]];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    };
    const carrier = new THREE.Object3D();
    const bones = from.bones.map((b, i) => {
      const bone = new THREE.Bone();
      carrier.add(bone);
      const length = distance3(b.head, b.tail) || 1e-9;
      const k = from.spine.bones.indexOf(i);
      const same = k > 0 ? Math.min(n1 - 1, Math.floor((along(k) + along(k + 1)) / 2)) : k === 0 ? 0 : (byName.get(b.name) ?? -1);
      if (same < 0) {
        bone.position.set(...b.head);
        bone.scale.setScalar(1e-4);
        return bone;
      }
      const a = to.bones[same];
      const laid = k > 0 && n0 !== n1 ? { ...a, head: onSpine(along(k)), tail: onSpine(along(k + 1)) } : a;
      const m = restMatrix(laid);
      bone.position.setFromMatrixPosition(m);
      bone.quaternion.setFromRotationMatrix(m);
      const thick = Math.min(4, Math.max(0.25, a.radius / Math.max(1e-9, b.radius)));
      bone.scale.set(Math.max(1e-3, distance3(laid.head, laid.tail) / length), thick, thick);
      return bone;
    });
    this.carrier = carrier;
    this.root.add(carrier);
    this.body.bind(new THREE.Skeleton(bones, from.bones.map((b) => restMatrix(b).invert())), new THREE.Matrix4());
  }

  /** Let the skin ride on the creature's own bones again. */
  dropCarrier() {
    if (!this.carrier) return;
    this.carrier.removeFromParent();
    this.carrier = null;
    this.body.skeleton.dispose();
    this.body.bind(this.skeleton, new THREE.Matrix4());
  }

  /**
   * Show a meshed skin (from the mesh worker), made for the current anatomy, or for an older one (`of`) that the body has
   * moved on from while it was made: it is then carried onto the current one.
   * @param {SkinMesh} m
   * @param {Anatomy} [of]
   * @param {"nose" | "tail" | null} [end] the end of the spine that has changed since `of`
   */
  setSkin(m, of = this.anatomy, end = null) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(m.positions, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(m.normals, 3));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(m.skinIndex, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(m.skinWeight, 4));
    g.setAttribute("aRegion", new THREE.BufferAttribute(m.region, 4));
    g.setAttribute("aFlow", new THREE.BufferAttribute(m.flow, 3));
    if (m.soft) g.setAttribute("aSoft", new THREE.BufferAttribute(m.soft, 3));
    g.setIndex(new THREE.BufferAttribute(m.indices, 1));
    g.computeBoundingSphere();
    this.body.geometry.dispose();
    this.body.geometry = g;
    this.skinOf = of;
    this.dropCarrier();
    this.body.bind(this.skeleton, new THREE.Matrix4());
    if (of !== this.anatomy) this.carrySkin(end);
    this.body.boundingSphere = null;
    this.body.visible = true;
  }

  /**
   * Aim the back light at every skin material.
   * @param {THREE.Vector3} worldDir
   * @param {THREE.Camera} camera
   */
  setLight(worldDir, camera) {
    this.skin.setLight(worldDir, camera);
  }

  /**
   * The mouth part: jaw shells, linings and lips (each on its bone), teeth and a tongue. It is laid on the
   * head and cuts nothing from it.
   * @param {import("./mouth-kit.js").MouthKit | null} kit
   * @param {import("./mouth-kit.js").PartMesh[]} [others] other parts laid on the skin (the digits of feet and hands)
   */
  buildMouth(kit, others = []) {
    for (const o of this.kitObjects) {
      o.removeFromParent();
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    }
    this.kitObjects = [];
    for (const part of [...(kit ? kit.meshes : []), ...others]) {
      const n = part.positions.length / 3;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(part.positions, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(part.normals, 3));
      g.setAttribute("aRegion", new THREE.BufferAttribute(part.region, 4));
      if (part.shade) g.setAttribute("color", new THREE.BufferAttribute(part.shade, 3));
      const si = new Uint16Array(n * 4);
      const sw = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) {
        si[v * 4] = part.bone;
        sw[v * 4] = 1;
      }
      g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
      g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
      g.setIndex(new THREE.BufferAttribute(part.indices, 1));
      const mesh = new THREE.SkinnedMesh(g, part.shade ? this.lining : this.skin);
      mesh.frustumCulled = false;
      mesh.castShadow = !part.shade;
      mesh.receiveShadow = true;
      mesh.bind(this.skeleton, new THREE.Matrix4());
      this.group.add(mesh);
      this.kitObjects.push(mesh);
    }

    if (!kit) return;
    // Teeth and beak halves, merged per bone into one keratin mesh each.
    /** @type {Map<number, THREE.BufferGeometry[]>} */
    const keratin = new Map();
    const inv = this.rest.map((mm) => mm.clone().invert());
    for (const piece of kit.teeth) {
      const toBone = inv[piece.bone];
      const base = new THREE.Vector3(...piece.base).applyMatrix4(toBone);
      const dir = new THREE.Vector3(...piece.dir).transformDirection(toBone);
      // A blunt tooth is flat-topped; a fang comes to a point.
      const cone = piece.top ? new THREE.CylinderGeometry(piece.radius * piece.top, piece.radius, piece.length, 10, 3) : new THREE.ConeGeometry(piece.radius, piece.length, 10, 3);
      cone.translate(0, piece.length / 2, 0);
      const pos = cone.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const t = pos.getY(i) / piece.length;
        pos.setZ(i, pos.getZ(i) - 0.1 * piece.length * t * t);
      }
      cone.computeVertexNormals();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      cone.applyMatrix4(new THREE.Matrix4().compose(base, q, new THREE.Vector3(1, 1, 1)));
      const list = keratin.get(piece.bone) ?? [];
      list.push(cone);
      keratin.set(piece.bone, list);
    }
    // Thin plates (baleen), merged with the teeth.
    for (const piece of kit.plates ?? []) {
      const toBone = inv[piece.bone];
      const base = new THREE.Vector3(...piece.base).applyMatrix4(toBone);
      const dir = new THREE.Vector3(...piece.dir).transformDirection(toBone);
      const box = new THREE.BoxGeometry(piece.width, piece.length, piece.thickness);
      box.translate(0, piece.length / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      box.applyMatrix4(new THREE.Matrix4().compose(base, q, new THREE.Vector3(1, 1, 1)));
      const list = keratin.get(piece.bone) ?? [];
      list.push(box);
      keratin.set(piece.bone, list);
    }
    for (const [bone, list] of keratin) {
      const mesh = new THREE.Mesh(mergeGeometries(list), this.keratin);
      mesh.castShadow = true;
      this.bones[bone].add(mesh);
      this.kitObjects.push(mesh);
    }
    for (const t of /** @type {any} */ (kit).tongues ?? (kit.tongue ? [kit.tongue] : [])) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), this.tongue);
      const toBone = inv[t.bone];
      mesh.position.set(...t.centre).applyMatrix4(toBone);
      mesh.scale.set(...t.radii);
      this.bones[t.bone].add(mesh);
      this.kitObjects.push(mesh);
    }
  }

  /**
   * Open the mouth: the jaw turns about its hinge (the animation port `mouth.open`; the rig drives it by
   * the mouth tag).
   * @param {number} open 0 shut .. 1 wide
   */
  setMouth(open) {
    // Every mouth opens together.
    for (const m of this.anatomy.mouths ?? [this.anatomy.mouth]) {
      if (!m.muzzle) continue;
      const bone = this.bones[m.bone];
      const angle = jawAngle(m, open);
      this.rest[m.bone].decompose(bone.position, bone.quaternion, bone.scale);
      bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle));
    }
  }

  /** The anatomy the body rig should walk: with the authored legs' own feet in place of the procedural digits and claws. */
  rigAnatomy() {
    return rigAnatomy(this.anatomy, this.authored.drops());
  }

  /** Put every bone back in its rest pose. */
  restPose() {
    for (let i = 0; i < this.bones.length; i++) this.rest[i].decompose(this.bones[i].position, this.bones[i].quaternion, this.bones[i].scale);
    this.authored.restPose();
    this.rigblocks.restPose();
  }

  /**
   * Pose the bones: a position and rotation per bone in the creature's space, and the eyes where the rig's gaze looks.
   * @param {Float32Array | Float64Array} positions 3 per bone
   * @param {Float32Array | Float64Array} rotations 4 per bone (x, y, z, w)
   * @param {{ point: number[] | null, blink: number } | null} [gaze] where the eyes look (a point in the creature's space)
   *   and how shut their lids are (`BodyRig.gaze`); without it the eyes keep their rest aim and stay open
   * @param {ReadonlyMap<string, Record<string, number>> | null} [ports] the authored parts' port values, by part key
   */
  setPose(positions, rotations, gaze = null, ports = null) {
    for (let i = 0; i < this.bones.length; i++) {
      this.bones[i].position.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      this.bones[i].quaternion.set(rotations[i * 4], rotations[i * 4 + 1], rotations[i * 4 + 2], rotations[i * 4 + 3]);
    }
    this.authored.pose(positions, rotations);
    this.rigblocks.pose(positions, rotations, gaze, ports);
    if (gaze) this.aimEyes(positions, rotations, gaze.point, gaze.blink);
  }

  /**
   * Turn the eyes, close their lids and move the authored parts by their ports without moving the body: on whatever pose
   * the bones hold (the editor shows a body as built, still, while its eyes look about and its feet, hands, mouths and
   * eyes move).
   * @param {number[] | null} point where the eyes look, in the creature's space
   * @param {number} blink 0 open .. 1 shut
   * @param {ReadonlyMap<string, Record<string, number>> | null} [ports] the authored parts' port values, by part key
   */
  setGaze(point, blink, ports = null) {
    const n = this.bones.length;
    const positions = new Float64Array(n * 3);
    const rotations = new Float64Array(n * 4);
    for (let i = 0; i < n; i++) {
      const b = this.bones[i];
      positions.set([b.position.x, b.position.y, b.position.z], i * 3);
      rotations.set([b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], i * 4);
    }
    this.aimEyes(positions, rotations, point, blink);
    this.rigblocks.repose({ point, blink }, ports);
  }

  /**
   * Move the authored parts by their ports on the pose the bones hold, without moving the body or turning the eyes.
   * @param {ReadonlyMap<string, Record<string, number>>} ports by part key
   */
  setPorts(ports) {
    this.rigblocks.repose(null, ports);
  }

  /**
   * The stride's toe curl as port values on the authored feet (each foot's `toeCurl`, a share of `CURL_FULL`), by part key.
   * Marks each foot whose toes an authored part curls (`curlByPort`), so the rig leaves its toe bone to the port.
   * @param {readonly import("../body-rig/legs.js").Foot[]} feet
   * @returns {Map<string, Record<string, number>>}
   */
  toeCurlPorts(feet) {
    /** @type {Map<string, Record<string, number>>} */
    const out = new Map();
    for (const f of feet) {
      const key = this.rigblocks.keyOf(f.fan[0]);
      f.curlByPort = !!key;
      if (key && f.curl) out.set(key, { toeCurl: f.curl / CURL_FULL });
    }
    return out;
  }

  /**
   * The rig's hand grips as port values on the authored hands (each hand's `grip`), by part key.
   * @param {ReadonlyMap<number, number>} grips by the hand's first fan bone (`BodyRig.grips`)
   * @returns {Map<string, Record<string, number>>}
   */
  gripPorts(grips) {
    /** @type {Map<string, Record<string, number>>} */
    const out = new Map();
    for (const [bone, g] of grips) {
      const key = this.rigblocks.keyOf(bone);
      if (key) out.set(key, { grip: g });
    }
    return out;
  }

  /** The authored parts that have ports: key, family and port names (`Rigblocks.animated`). */
  get animatedParts() {
    return this.rigblocks.animated;
  }

  /**
   * The procedural eyes: each turned towards a point within a cone round its rest aim, its lids closed by `blink`. Read
   * from the pose itself (not the bones' world matrices, which update only at render), so the eyes never trail a frame.
   * @param {ArrayLike<number>} positions
   * @param {ArrayLike<number>} rotations
   * @param {number[] | null} point
   * @param {number} blink 0 open .. 1 shut
   * @param {number} [reach] radians an eye may turn
   */
  aimEyes(positions, rotations, point, blink, reach = 0.55) {
    const qb = new THREE.Quaternion();
    const local = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3();
    for (const e of this.eyes) {
      const b = e.bone;
      if (point) {
        qb.set(rotations[b * 4], rotations[b * 4 + 1], rotations[b * 4 + 2], rotations[b * 4 + 3]);
        local.set(point[0] - positions[b * 3], point[1] - positions[b * 3 + 1], point[2] - positions[b * 3 + 2]).applyQuaternion(qb.invert());
        local.sub(e.mesh.position).normalize();
        const angle = Math.min(reach, e.look.angleTo(local));
        const axis = new THREE.Vector3().crossVectors(e.look, local);
        if (axis.lengthSq() > 1e-10) e.mesh.quaternion.copy(q.setFromAxisAngle(axis.normalize(), angle)).multiply(e.base);
        else e.mesh.quaternion.copy(e.base);
      } else e.mesh.quaternion.copy(e.base);
      const lid = /** @type {THREE.Material} */ (e.mesh.material).userData.lid;
      if (lid) {
        lid.uLid.value = blink;
        // The head's up (its bone's z) in the ball's own frame.
        lid.uLidUp.value.copy(up.set(0, 0, 1).applyQuaternion(q.copy(e.mesh.quaternion).invert()));
      }
    }
  }

  /**
   * Turn the eyes towards a point in the creature's space, each within a cone round its rest aim.
   * @param {THREE.Vector3 | null} target
   * @param {number} [reach] radians an eye may turn
   */
  look(target, reach = 0.5) {
    const local = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const e of this.eyes) {
      if (!target) {
        e.mesh.quaternion.copy(e.base);
        continue;
      }
      const bone = this.bones[e.bone];
      local.copy(target);
      bone.worldToLocal(local.applyMatrix4(this.group.matrixWorld));
      local.sub(e.mesh.position).normalize();
      const from = e.look;
      const angle = Math.min(reach, from.angleTo(local));
      const axis = new THREE.Vector3().crossVectors(from, local);
      if (axis.lengthSq() < 1e-10) {
        e.mesh.quaternion.copy(e.base);
        continue;
      }
      q.setFromAxisAngle(axis.normalize(), angle);
      e.mesh.quaternion.copy(q).multiply(e.base);
    }
  }

  /**
   * An authored face's pieces, each riding on its bone like the rigid pieces (removed with them).
   * @param {string} key
   */
  buildFace(key) {
    const inv = this.rest.map((m) => m.clone().invert());
    for (const { geometry, bone } of facePieces(this.anatomy, key)) {
      geometry.applyMatrix4(inv[bone]);
      const mesh = new THREE.Mesh(geometry, this.faceClay);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.bones[bone].add(mesh);
      this.attached.push(mesh);
    }
    // The face's sockets take the head's own eyes, looking forward (left socket for the left eye).
    const sockets = faceSockets(this.anatomy, key);
    if (!sockets) return;
    const zUp = new THREE.Vector3(0, 0, 1);
    const onHead = this.eyes.filter((e) => e.bone === 0);
    const side = (/** @type {(typeof onHead)[number]} */ e) => e.mesh.position.clone().applyMatrix4(this.rest[0]).y;
    const left = onHead.filter((e) => side(e) > 0).sort((a, b) => side(b) - side(a))[0];
    const right = onHead.filter((e) => side(e) < 0).sort((a, b) => side(a) - side(b))[0];
    [left, right].forEach((e, i) => {
      if (!e) return;
      const s = sockets[i];
      const dir = new THREE.Vector3(...s.dir).transformDirection(inv[0]);
      e.mesh.position.copy(new THREE.Vector3(...s.at).applyMatrix4(inv[0]));
      e.mesh.quaternion.setFromUnitVectors(zUp, dir);
      e.look.copy(dir);
      e.base.copy(e.mesh.quaternion);
    });
  }

  /**
   * Change the creature's chosen look (rebuilds what it draws).
   * @param {Look} look
   */
  setAppearance(look) {
    this.appearance = look;
    this.setAnatomy(this.anatomy);
  }

  /** Eyes, teeth, claws and spikes, each riding on its bone. */
  buildRigid() {
    const an = this.shown;
    /** @type {Map<number, THREE.BufferGeometry[]>} */
    const keratin = new Map();
    const inv = this.rest.map((m) => m.clone().invert());
    const zUp = new THREE.Vector3(0, 0, 1);
    for (const r of an.rigid) {
      if (r.kind === "membrane" || r.kind === "feeler" || r.kind === "digit") continue;
      const toBone = inv[r.bone];
      const base = new THREE.Vector3(...r.base).applyMatrix4(toBone);
      const dir = new THREE.Vector3(...r.dir).transformDirection(toBone);
      if (r.kind === "slit") {
        const g = new THREE.CapsuleGeometry(r.radius, r.length, 4, 8);
        g.applyMatrix4(new THREE.Matrix4().compose(base.clone().addScaledVector(dir, r.length / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), new THREE.Vector3(1, 1, 0.55)));
        const mesh = new THREE.Mesh(g, this.slit);
        this.bones[r.bone].add(mesh);
        this.attached.push(mesh);
        continue;
      }
      if (r.kind === "sucker") {
        // A cup on the tentacle's inner side, its lip facing out.
        const g = suckerGeometry(r.radius, r.length);
        g.applyMatrix4(new THREE.Matrix4().compose(base, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), new THREE.Vector3(1, 1, 1)));
        const mesh = new THREE.Mesh(g, this.sucker);
        mesh.castShadow = true;
        this.bones[r.bone].add(mesh);
        this.attached.push(mesh);
        continue;
      }
      if (r.kind === "hoof") {
        const g = hoofGeometry(r.radius, r.length);
        g.applyMatrix4(new THREE.Matrix4().compose(base, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), new THREE.Vector3(1, 1, 1)));
        const mesh = new THREE.Mesh(g, this.hoof);
        mesh.castShadow = true;
        this.bones[r.bone].add(mesh);
        this.attached.push(mesh);
        continue;
      }
      if (r.kind === "eye" || r.kind === "eyespot") {
        const geometry = r.kind === "eyespot" ? new THREE.SphereGeometry(r.radius, 16, 10) : new THREE.SphereGeometry(r.radius, 28, 20);
        const mesh = new THREE.Mesh(geometry, makeEyeMaterial(an.paint, r.grade));
        mesh.position.copy(base);
        mesh.quaternion.setFromUnitVectors(zUp, dir);
        if (r.kind === "eyespot") mesh.scale.set(1, 1, 0.25);
        mesh.castShadow = false;
        this.bones[r.bone].add(mesh);
        this.attached.push(mesh);
        this.eyes.push({ mesh, bone: r.bone, look: dir.clone(), base: mesh.quaternion.clone() });
        continue;
      }
      // A cone from its base along its direction, curved a little for claws and teeth. A claw curls down, towards the
      // ground, as claws do (it curled whichever way its turn happened to put it, sideways on some feet).
      const cone = new THREE.ConeGeometry(r.radius, r.length, 10, 3);
      cone.translate(0, r.length / 2, 0);
      const pos = cone.getAttribute("position");
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const down = new THREE.Vector3(0, 0, -1).transformDirection(toBone);
      down.addScaledVector(dir, -down.dot(dir));
      const curlDown = r.kind === "claw" && down.lengthSq() > 1e-6;
      if (curlDown) down.normalize();
      const bend = r.kind === "claw" ? 0.35 : r.kind === "tooth" ? 0.12 : 0.05;
      if (!curlDown) {
        for (let i = 0; i < pos.count; i++) {
          const t = pos.getY(i) / r.length;
          pos.setZ(i, pos.getZ(i) - bend * r.length * t * t);
        }
      }
      cone.applyMatrix4(new THREE.Matrix4().compose(base, q, new THREE.Vector3(1, 1, 1)));
      if (curlDown) {
        // Bent towards the share of the way down that lies across the claw.
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          const t = v.clone().sub(base).dot(dir) / r.length;
          v.addScaledVector(down, bend * r.length * t * t);
          pos.setXYZ(i, v.x, v.y, v.z);
        }
      }
      cone.computeVertexNormals();
      const list = keratin.get(r.bone) ?? [];
      list.push(cone);
      keratin.set(r.bone, list);
    }
    for (const [bone, list] of keratin) {
      const merged = mergeGeometries(list);
      const mesh = new THREE.Mesh(merged, this.keratin);
      mesh.castShadow = true;
      this.bones[bone].add(mesh);
      this.attached.push(mesh);
    }
  }

  /** Fin membranes between their rays, and crests along the back, as one skinned mesh. */
  buildMembranes() {
    const an = this.anatomy;
    /** @type {number[]} */
    const pos = [];
    /** @type {number[]} */
    const fin = [];
    /** @type {number[]} */
    const si = [];
    /** @type {number[]} */
    const sw = [];
    /** @type {number[]} */
    const idx = [];
    const ALONG = 7;
    /**
     * @param {Vec3} p
     * @param {number[]} bones
     * @param {number[]} weights
     * @param {[number, number, number, number]} f
     */
    const vertex = (p, bones, weights, f) => {
      pos.push(p[0], p[1], p[2]);
      fin.push(...f);
      for (let k = 0; k < 4; k++) {
        si.push(bones[k] ?? 0);
        sw.push(weights[k] ?? 0);
      }
      return pos.length / 3 - 1;
    };
    for (const part of an.parts) {
      if (part.kind !== "app" || part.rays.length < 2 || part.rays[0].web <= 0) continue;
      const limb = part.bones[part.bones.length - 3];
      const f0 = part.bones[part.bones.length - 2];
      const f1 = part.bones[part.bones.length - 1];
      const o = part.fanOrigin;
      const n = part.rays.length;
      // Between each pair of rays, interpolated ones: directions blended, reaches on a smooth curve, so
      // the fin's edge is a curve, not a row of points.
      const SUB = 4;
      const reachOf = (/** @type {number} */ r) => {
        const c = Math.max(0, Math.min(n - 1, r));
        return part.rays[c].length * part.rays[c].web;
      };
      /** @type {number[][]} */
      const grid = [];
      for (let r = 0; r < n; r++) {
        for (let sub = 0; sub < (r + 1 < n ? SUB : 1); sub++) {
          const f = sub / SUB;
          const a = part.rays[r];
          const b = part.rays[Math.min(n - 1, r + 1)];
          const dir = new THREE.Vector3(...a.dir).lerp(new THREE.Vector3(...b.dir), f).normalize();
          // Catmull-Rom through the neighbouring reaches.
          const p0 = reachOf(r - 1);
          const p1 = reachOf(r);
          const p2 = reachOf(r + 1);
          const p3 = reachOf(r + 2);
          const reach = 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
          /** @type {number[]} */
          const row = [];
          for (let k = 0; k <= ALONG; k++) {
            const s = k / ALONG;
            const p = /** @type {Vec3} */ ([o[0] + dir.x * reach * s, o[1] + dir.y * reach * s, o[2] + dir.z * reach * s]);
            const wl = Math.max(0, 1 - s / 0.35);
            const w1 = Math.max(0, (s - 0.4) / 0.6);
            const w0 = Math.max(0, 1 - wl - w1);
            row.push(vertex(p, [limb, f0, f1], [wl, w0, w1], [s, r + f, a.web, n]));
          }
          grid.push(row);
        }
      }
      for (let r = 0; r + 1 < grid.length; r++) {
        for (let k = 0; k < ALONG; k++) {
          const v00 = grid[r][k];
          const v01 = grid[r][k + 1];
          const v10 = grid[r + 1][k];
          const v11 = grid[r + 1][k + 1];
          idx.push(v00, v10, v11, v00, v11, v01);
        }
      }
    }
    // A wing's patagium: skin from the arm and the last finger back to the flank, as a fan of strips from
    // the anchor on the body to each point of the limb's leading edge.
    for (const part of an.parts) {
      if (part.kind !== "app" || !part.anchor || part.rays.length < 1) continue;
      const nseg = part.bones.length - 2;
      const anchor = new THREE.Vector3(...part.anchor);
      const anchorBone = part.anchorBone ?? part.segment;
      const last = part.rays[part.rays.length - 1];
      /** @type {{ p: THREE.Vector3, bone: number }[]} */
      const edge = part.joints.map((j, k) => ({ p: new THREE.Vector3(...j), bone: part.bones[Math.min(k, nseg)] }));
      edge[edge.length - 1].bone = part.bones[nseg];
      edge.push({ p: new THREE.Vector3(...part.fanOrigin).addScaledVector(new THREE.Vector3(...last.dir), last.length), bone: part.bones[nseg + 1] });
      const T = 5;
      /** @type {number[][]} */
      const grid = [];
      for (const e of edge) {
        /** @type {number[]} */
        const row = [];
        for (let t = 0; t <= T; t++) {
          const f = t / T;
          const p = anchor.clone().lerp(e.p, f);
          // Sag a little towards the body's middle, like skin hanging between its supports.
          row.push(vertex([p.x, p.y, p.z], [anchorBone, e.bone], [1 - f, f], [f, 0, 1, 0]));
        }
        grid.push(row);
      }
      for (let r = 0; r + 1 < grid.length; r++) {
        for (let t = 0; t < T; t++) idx.push(grid[r][t], grid[r + 1][t], grid[r + 1][t + 1], grid[r][t], grid[r + 1][t + 1], grid[r][t + 1]);
      }
    }
    // Crests: a ribbon of rays along the body, arched, leaning back, standing on the skin points the anatomy lists.
    for (const r of an.rigid) {
      if (r.kind !== "membrane") continue;
      const part = an.parts[r.part];
      if (part.kind !== "detail" || !part.run) continue;
      const run = part.run;
      const rays = run.length;
      const height = r.radius;
      const lean = part.genes.sweep * 0.8;
      /** @type {number[][]} */
      const grid = [];
      for (let i = 0; i < rays; i++) {
        const f = i / (rays - 1);
        const here = run[i];
        // Leaning back is towards the tail: along the run.
        const a = run[Math.max(0, i - 1)].p;
        const b = run[Math.min(rays - 1, i + 1)].p;
        const tail = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const h = height * Math.pow(Math.sin(Math.PI * Math.min(1, f * 0.85 + 0.08)), 0.6);
        /** @type {number[]} */
        const row = [];
        for (let k = 0; k <= ALONG; k++) {
          const s = k / ALONG;
          // Rooted a little inside the skin, rising along the skin's normal and leaning back.
          const out = h * s - height * 0.15;
          const p = /** @type {Vec3} */ ([here.p[0] + here.n[0] * out + tail.x * lean * h * s, here.p[1] + here.n[1] * out + tail.y * lean * h * s, here.p[2] + here.n[2] * out + tail.z * lean * h * s]);
          row.push(vertex(p, [here.bone, here.bone2], [1 - here.w, here.w], [s, i, 1, rays]));
        }
        grid.push(row);
      }
      for (let i = 0; i + 1 < rays; i++) {
        for (let a = 0; a < ALONG; a++) idx.push(grid[i][a], grid[i + 1][a], grid[i + 1][a + 1], grid[i][a], grid[i + 1][a + 1], grid[i][a + 1]);
      }
    }
    if (this.membranes) {
      this.membranes.geometry.dispose();
      this.membranes.removeFromParent();
      this.membranes = null;
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aFin", new THREE.Float32BufferAttribute(fin, 4));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(g, this.fin);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    mesh.bind(this.skeleton, new THREE.Matrix4());
    this.group.add(mesh);
    this.membranes = mesh;
  }

  /** Feelers as skinned tubes along their bones. */
  buildFeelers() {
    const an = this.anatomy;
    /** @type {number[]} */
    const pos = [];
    /** @type {number[]} */
    const nor = [];
    /** @type {number[]} */
    const reg = [];
    /** @type {number[]} */
    const si = [];
    /** @type {number[]} */
    const sw = [];
    /** @type {number[]} */
    const idx = [];
    const AROUND = 8;
    const ALONG = 12;
    for (const part of an.parts) {
      if (part.kind !== "feeler") continue;
      const pts = part.joints.map((p) => new THREE.Vector3(...p));
      const curve = new THREE.CatmullRomCurve3(pts);
      const frames = curve.computeFrenetFrames(ALONG, false);
      const start = pos.length / 3;
      for (let a = 0; a <= ALONG; a++) {
        const s = a / ALONG;
        const c = curve.getPointAt(s);
        const r = part.rootRadius * (1 - 0.8 * s);
        const seg = Math.min(2, Math.floor(s * 3));
        const t = s * 3 - seg;
        const b0 = part.bones[seg];
        const b1 = part.bones[Math.min(2, seg + 1)];
        for (let k = 0; k < AROUND; k++) {
          const ang = (k / AROUND) * Math.PI * 2;
          const nrm = new THREE.Vector3().addScaledVector(frames.normals[a], Math.cos(ang)).addScaledVector(frames.binormals[a], Math.sin(ang));
          pos.push(c.x + nrm.x * r, c.y + nrm.y * r, c.z + nrm.z * r);
          nor.push(nrm.x, nrm.y, nrm.z);
          reg.push(4 + part.slot + s, k / AROUND, 2, r);
          si.push(b0, b1, 0, 0);
          sw.push(1 - t * 0.5, t * 0.5, 0, 0);
        }
      }
      for (let a = 0; a < ALONG; a++) {
        for (let k = 0; k < AROUND; k++) {
          const i0 = start + a * AROUND + k;
          const i1 = start + a * AROUND + ((k + 1) % AROUND);
          idx.push(i0, i0 + AROUND, i1, i1, i0 + AROUND, i1 + AROUND);
        }
      }
    }
    if (this.feelers) {
      this.feelers.geometry.dispose();
      this.feelers.removeFromParent();
      this.feelers = null;
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("aRegion", new THREE.Float32BufferAttribute(reg, 4));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    const mesh = new THREE.SkinnedMesh(g, this.skin);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.bind(this.skeleton, new THREE.Matrix4());
    this.group.add(mesh);
    this.feelers = mesh;
  }

  /** Free GPU resources. */
  dispose() {
    this.body.geometry.dispose();
    this.membranes?.geometry.dispose();
    this.feelers?.geometry.dispose();
    for (const o of this.attached) if (o instanceof THREE.Mesh) o.geometry.dispose();
    for (const e of this.eyes) /** @type {THREE.Material} */ (e.mesh.material).dispose();
    this.authored.dispose();
    this.rigblocks.dispose();
    this.faceClay.dispose();
    this.skin.dispose();
    this.fin.dispose();
    this.keratin.dispose();
    this.hoof.dispose();
    this.slit.dispose();
    this.tongue.dispose();
    this.sucker.dispose();
    this.lining.dispose();
    for (const o of this.kitObjects) if (o instanceof THREE.Mesh) o.geometry.dispose();
    this.group.removeFromParent();
  }
}

/**
 * Hoof horn: the keratin colour, much darker.
 * @param {THREE.MeshPhysicalMaterial} keratin
 */
function hoofMaterial(keratin) {
  return new THREE.MeshPhysicalMaterial({ color: keratin.color.clone().multiplyScalar(0.42), roughness: 0.5, sheen: 0.2 });
}

/**
 * A sucker: a shallow cup with a raised lip, about a Y axis, the lip towards +Y.
 * @param {number} radius
 * @param {number} length height of the lip
 */
function suckerGeometry(radius, length) {
  const R = radius;
  const H = Math.max(length, radius * 0.4);
  const profile = [
    [0, 0.12], [0.3, 0.14], [0.58, 0.34], [0.76, 0.7], [0.9, 0.97], [1.04, 0.86], [1.1, 0.45], [1.0, 0.02], [0.55, -0.18], [0, -0.22],
  ].map(([x, y]) => new THREE.Vector2(x * R, y * H));
  return new THREE.LatheGeometry(profile, 16);
}

/**
 * A hoof: a keratin cap over a digit's end, about a Y axis along the digit, rounded in front.
 * @param {number} radius
 * @param {number} length
 */
function hoofGeometry(radius, length) {
  const profile = [
    [0.0, -0.02], [0.86, 0.0], [1.0, 0.14], [1.0, 0.55], [0.88, 0.8], [0.6, 0.95], [0.0, 1.0],
  ].map(([x, y]) => new THREE.Vector2(x * radius, y * length));
  return new THREE.LatheGeometry(profile, 18);
}

/**
 * Merge non-indexed or indexed geometries with position and normal into one indexed geometry.
 * @param {THREE.BufferGeometry[]} list
 */
function mergeGeometries(list) {
  let vcount = 0;
  let icount = 0;
  for (const g of list) {
    vcount += g.getAttribute("position").count;
    icount += g.index ? g.index.count : g.getAttribute("position").count;
  }
  const pos = new Float32Array(vcount * 3);
  const nor = new Float32Array(vcount * 3);
  const idx = new Uint32Array(icount);
  let vo = 0;
  let io = 0;
  for (const g of list) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    pos.set(/** @type {Float32Array} */ (p.array), vo * 3);
    nor.set(/** @type {Float32Array} */ (n.array), vo * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo;
    else for (let i = 0; i < p.count; i++) idx[io++] = i + vo;
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** The authored parts' clay colour (cream, `CREAM` in archive/blender-parts/build_leg.py), which the tint multiplies. */
const AUTHORED_CLAY = new THREE.Color(0.98, 0.88, 0.68);

/**
 * The creature's skin colour as a multiplier for an authored part's clay: the colour the skin shader gives a limb (the palette's
 * base, read as sRGB exactly as `colourOf` reads it, a shade darker on a limb), divided by the clay's cream, so an authored limb
 * wears the body's own colour rather than a paler, yellower one.
 * @param {Anatomy} anatomy
 */
function authoredTint(anatomy) {
  const c = colourOf(anatomyPalette(anatomy.paint).base).multiplyScalar(LIMB_SHADE);
  return new THREE.Color(Math.min(1.2, c.r / AUTHORED_CLAY.r), Math.min(1.2, c.g / AUTHORED_CLAY.g), Math.min(1.2, c.b / AUTHORED_CLAY.b));
}

/**
 * The colour a rigblock's skin zones take: the skin shader's limb colour (the palette's base, a shade darker on a limb), so a
 * part wears the body's own colour.
 * @param {Anatomy} anatomy
 */
function rigblockPaint(anatomy) {
  return colourOf(anatomyPalette(anatomy.paint).base).multiplyScalar(LIMB_SHADE);
}

/** How much darker the skin shader paints a limb than the trunk (`col *= 1.0 - 0.12 * limb` in skin-material.js). */
const LIMB_SHADE = 0.88;
