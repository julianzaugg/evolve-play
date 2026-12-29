// @ts-check
// Things strewn over open ground or sea floor round whatever is being looked at: always the same in the same place, and
// only as many as can be seen. Render-side only.

import * as THREE from "three";

/** Something strewn over the squares round the vehicle, always the same in the same place. */
export class Strewn {
  /**
   * @param {THREE.BufferGeometry} geometry @param {THREE.Material} material
   * @param {{ square: number, reach: number, each: number, salt: number, size: [number, number], free: (x: number, z: number) => boolean, lie?: number, ground?: (x: number, z: number) => number }} o `reach` in squares, `each` to a square, `lie` how far each may lean, `ground` how high it is there
   */
  constructor(geometry, material, o) {
    this.o = o;
    const n = (2 * o.reach + 1) ** 2 * o.each;
    this.mesh = new THREE.InstancedMesh(geometry, material, n);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.at = "";
  }

  /** Where things may stand has changed. */
  again() {
    this.at = "";
  }

  /** @param {number} x @param {number} z */
  about(x, z) {
    const { square, reach, each, salt, size, free, lie = 0, ground = () => 0 } = this.o;
    const [cx, cz] = [Math.floor(x / square), Math.floor(z / square)];
    const key = `${cx}/${cz}`;
    if (key === this.at) return;
    this.at = key;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let k = 0;
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        for (let n = 0; n < each; n++) {
          const r = (/** @type {number} */ s) => {
            const v = Math.sin((cx + i) * 127.1 + (cz + j) * 311.7 + n * 74.7 + s * 19.19 + salt) * 43758.5453;
            return v - Math.floor(v);
          };
          const [px, pz] = [(cx + i + r(1)) * square, (cz + j + r(2)) * square];
          if (!free(px, pz)) continue;
          const s = size[0] + (size[1] - size[0]) * r(3) ** 1.6;
          this.mesh.setMatrixAt(k++, m.compose(new THREE.Vector3(px, ground(px, pz), pz), q.setFromEuler(e.set(lie * (r(5) - 0.5), r(4) * 6.283, lie * (r(6) - 0.5))), new THREE.Vector3(s, s * (0.85 + 0.35 * r(7)), s)));
        }
      }
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A ball pushed about, so that no two sides are alike. @param {number} r @param {number} salt @param {number} [much] */
export function lump(r, salt, much = 0.16) {
  const g = new THREE.SphereGeometry(1, 20, 14);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const f = r * (1 + much * (Math.sin(3.1 * x + salt) + Math.sin(4.3 * y + 1.7 * salt) + Math.sin(3.7 * z + 2.3 * salt)) * 0.6);
    p.setXYZ(i, x * f, y * f, z * f);
  }
  g.computeVertexNormals();
  return g;
}
