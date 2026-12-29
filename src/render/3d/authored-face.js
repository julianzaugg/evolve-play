// @ts-check
// Authored faces: a face style the player chooses for the look (`look.face`), drawn from a glb made in Blender
// (archive/blender-parts/build_face.py) in place of the procedural mouth kit. A face is purely visual, so no gene
// picks it: genes pick only the parts that change how a creature moves, grasps or senses (the authored limbs,
// authored-select.js). It is still seated by the anatomy: the face is sized and placed as the mouth genes place the
// procedural muzzle (`anatomy.mouth.muzzle`), and each piece rides on the creature's own bones (the face mask and upper
// muzzle on the head bone, the lower jaw on the jaw bone), so the mouth is an authored piece the rig animates: its
// `mouth.open` port opens the authored jaw as it opens the kit's. The face's eye sockets take the creature's own eyes
// (`faceSockets`). Render-side only.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { headDirToWorld, headToWorldFrame } from "../../core/anatomy/pose.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */

/** The face styles, by key. @type {Readonly<Record<string, { label: string, file: string }>>} */
export const FACE_STYLES = Object.freeze({
  ape: { label: "Ape face", file: "face_ape.glb" },
});

/**
 * The size the glb's muzzle is built at (build_face.py): its half-width, half-length front to back and half-height, metres.
 * The loader scales it to the anatomy's muzzle.
 */
const REF = { halfWidth: 0.05, halfLength: 0.04, halfHeight: 0.03 };
/** Where the face puts the eyes, in its own frame at its reference size (`SOCKETS` in build_face.py). */
const SOCKETS = [
  [-0.006, 0.03, 0.056],
  [-0.006, -0.03, 0.056],
];
/** How far the muzzle stands further out of the head than the procedural one (shares of its half-length), so its jaw opens in front of the face. */
const STAND_OUT = 0.45;

/** Each style's three pieces, in the project's frame (z up), once loaded. @type {Map<string, Record<string, THREE.BufferGeometry>>} */
const pieces = new Map();
/** @type {Promise<void> | null} */
let loading = null;

/** Fetch and parse every face style's glb once. */
export function loadAuthoredFaces() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loading = Promise.all(
    Object.entries(FACE_STYLES).map(async ([key, style]) => {
      try {
        const res = await fetch(new URL(`../../../archive/parts/${style.file}`, import.meta.url));
        if (!res.ok) throw new Error(`${style.file}: ${res.status}`);
        const gltf = await loader.parseAsync(await res.arrayBuffer(), "");
        /** @type {Record<string, THREE.BufferGeometry>} */
        const out = {};
        gltf.scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const g = /** @type {THREE.BufferGeometry} */ (o.geometry).clone();
          // glTF is y-up: Blender's (x, y, z) arrived as (x, z, -y); turn it back.
          g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
          const name = (o.name || "").replace(/\.\d+$/, "");
          out[name] = g;
        });
        pieces.set(key, out);
      } catch (e) {
        console.warn("authored face unavailable:", e);
      }
    }),
  ).then(() => undefined);
  return loading;
}

/** Whether a face style can be drawn now. @param {string | undefined} key */
export function faceReady(key) {
  return !!key && pieces.has(key);
}

/**
 * A face's meshes for an anatomy, each in the creature's rest space with the bone it rides on.
 * @param {Anatomy} an
 * @param {string} key a face style
 * @returns {{ geometry: THREE.BufferGeometry, bone: number }[]}
 */
export function facePieces(an, key) {
  const set = pieces.get(key);
  const m = an.mouth.muzzle;
  if (!set || !m) return [];
  /** @type {{ geometry: THREE.BufferGeometry, bone: number }[]} */
  const out = [];
  // Each piece, from the face's frame into the creature's.
  const place = faceFrame(an);
  const muzzle = (/** @type {THREE.BufferGeometry} */ g) => {
    const p = /** @type {THREE.BufferAttribute} */ (g.getAttribute("position"));
    for (let i = 0; i < p.count; i++) {
      const w = place([p.getX(i), p.getY(i), p.getZ(i)]);
      p.setXYZ(i, w[0], w[1], w[2]);
    }
    g.computeVertexNormals();
    return g;
  };
  if (set.face_upper) out.push({ geometry: muzzle(set.face_upper.clone()), bone: 0 });
  if (set.face_lower) out.push({ geometry: muzzle(set.face_lower.clone()), bone: an.mouth.bone });
  return out;
}

/**
 * The map from the face's own frame (its reference size, centred on the muzzle's middle) to the creature's: scaled to the
 * anatomy's muzzle, stood a little further out of the head than the procedural one, built lying along x in the head's
 * frame, then tilted at the neck and pitched with the body.
 * @param {Anatomy} an
 * @returns {(v: ArrayLike<number>) => [number, number, number]}
 */
function faceFrame(an) {
  const m = /** @type {NonNullable<Anatomy["mouth"]["muzzle"]>} */ (an.mouth.muzzle);
  const sx = m.rx / REF.halfLength;
  const sy = m.w / REF.halfWidth;
  const sz = Math.min(sy, ((m.hu + m.hl) / 2 / REF.halfHeight) * 1.15);
  const cx = m.c[0] + STAND_OUT * m.rx;
  return (v) => headToWorldFrame(an, [cx + v[0] * sx, m.c[1] + v[1] * sy, m.c[2] + v[2] * sz]);
}

/**
 * Where a face style puts the eyes, in the creature's rest space, and the way they face (forward): purely visual, so the
 * face moves the creature's own eyes there, leaving the anatomy as it is.
 * @param {Anatomy} an
 * @param {string} key
 * @returns {{ at: [number, number, number], dir: [number, number, number] }[] | null} left first, or null if the style has no sockets
 */
export function faceSockets(an, key) {
  if (!pieces.has(key) || !an.mouth.muzzle) return null;
  const place = faceFrame(an);
  const fwd = headDirToWorld(an, [1, 0, 0]);
  return SOCKETS.map((s) => ({ at: place(s), dir: /** @type {[number, number, number]} */ ([fwd[0], fwd[1], fwd[2]]) }));
}

/** The faces' clay: their own vertex colours (bare dark skin), matte. */
export function faceMaterial() {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
}
