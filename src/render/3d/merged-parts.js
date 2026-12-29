// @ts-check
// A small creature's authored parts as one mesh: seven parts are seven draws (and as many again for shadows), which for
// forty creatures cost more than all their triangles (2026-12-22). Their shape keys and paint, which stay put once a part is
// fitted, are laid into the vertices; the bones are the parts' own, so posing the parts poses this. Render-side only.

import * as THREE from "three";
import { SKIN_DARK } from "./authored-part.js";

/**
 * @param {import("./authored-part.js").AuthoredPart[]} parts fitted and painted, all under one parent
 * @param {number} level the form each is drawn in (part-detail.js)
 * @returns {THREE.SkinnedMesh} to be put under the parts' parent
 */
export function mergeParts(parts, level) {
  const pieces = parts.flatMap((ap) => ap.meshes.map((mesh, k) => ({ ap, mesh, g: ap.mould.form(k, level, ap.mirrored) })));
  const count = pieces.reduce((n, { g }) => n + g.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const colour = new Float32Array(count * 3);
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  /** @type {number[]} */
  const index = [];
  /** @type {THREE.Bone[]} */
  const bones = [];
  /** @type {THREE.Matrix4[]} */
  const inverses = [];
  /** Where each part's bones begin. @type {Map<object, number>} */
  const first = new Map();
  for (const ap of parts) {
    first.set(ap, bones.length);
    bones.push(...ap.bones);
    inverses.push(...ap.skeleton.boneInverses.map((m) => m.clone()));
  }
  let at = 0;
  for (const { ap, mesh, g } of pieces) {
    const a = g.attributes;
    const n = a.position.count;
    const b0 = /** @type {number} */ (first.get(ap));
    const keys = /** @type {number[]} */ (mesh.morphTargetInfluences ?? []).map((w, k) => ({ w, p: g.morphAttributes.position?.[k], q: g.morphAttributes.normal?.[k] })).filter((x) => x.w);
    const paint = ap.paint.value;
    for (let i = 0; i < n; i++) {
      const v = at + i;
      const zone = paint.w && a.aZone ? a.aZone.getX(i) : 0;
      const dark = zone > 1.5 ? SKIN_DARK : 1;
      for (let c = 0; c < 3; c++) {
        let p = a.position.getComponent(i, c);
        let q = a.normal.getComponent(i, c);
        for (const k of keys) {
          if (k.p) p += k.w * k.p.getComponent(i, c);
          if (k.q) q += k.w * k.q.getComponent(i, c);
        }
        position[v * 3 + c] = p;
        normal[v * 3 + c] = q;
        colour[v * 3 + c] = zone ? paint.getComponent(c) * dark : a.color ? a.color.getComponent(i, c) : 1;
      }
      for (let c = 0; c < 4; c++) {
        skinIndex[v * 4 + c] = b0 + a.skinIndex.getComponent(i, c);
        skinWeight[v * 4 + c] = a.skinWeight.getComponent(i, c);
      }
    }
    const idx = /** @type {THREE.BufferAttribute} */ (g.index);
    for (let i = 0; i < idx.count; i++) index.push(at + idx.getX(i));
    at += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colour, 3));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
  g.setIndex(index);
  const material = /** @type {THREE.MeshStandardMaterial} */ (parts[0].meshes[0].material).clone();
  material.vertexColors = true;
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  return mesh;
}
