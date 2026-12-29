// @ts-check
// Instances of one mesh for the Cell stage's 3D views, laid out afresh each frame: each placed on the play
// plane, turned in it, scaled along, up and across, and coloured; the buffers grow as needed. Render-only.

import * as THREE from "three";

/** Instances of one mesh, grown as needed; `count` of them drawn this frame. */
export class Instances {
  /**
   * @param {THREE.BufferGeometry} geometry
   * @param {THREE.Material} material
   * @param {THREE.Group} group
   * @param {number} capacity
   * @param {number} [renderOrder]
   * @param {boolean} [extra] whether each instance carries one more number (`aExtra` in the shaders, set
   *   with `extra`); the geometry is then this mesh's own
   */
  constructor(geometry, material, group, capacity, renderOrder = 0, extra = false) {
    this.geometry = extra ? geometry.clone() : geometry;
    this.material = material;
    this.group = group;
    this.renderOrder = renderOrder;
    /** @type {THREE.InstancedBufferAttribute | null} */
    this.extras = null;
    this.hasExtra = extra;
    this.mesh = this.make(capacity);
    this.count = 0;
  }

  /** @param {number} capacity */
  make(capacity) {
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = this.renderOrder;
    mesh.count = 0;
    if (this.hasExtra) {
      const extras = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
      extras.setUsage(THREE.DynamicDrawUsage);
      if (this.extras) extras.array.set(this.extras.array);
      this.extras = extras;
      this.geometry.setAttribute("aExtra", extras);
    }
    this.group.add(mesh);
    return mesh;
  }

  /**
   * Add an instance: at (x, y, z), turned in the plane, scaled along, up and across, of a colour.
   * @param {number} x @param {number} y @param {number} z
   * @param {number} turn radians, from +x towards +z
   * @param {number} a along @param {number} b up @param {number} c across
   * @param {number} red @param {number} green @param {number} blue
   */
  add(x, y, z, turn, a, b, c, red, green, blue) {
    if (this.count >= this.mesh.instanceMatrix.count) {
      const old = this.mesh;
      this.mesh = this.make(old.instanceMatrix.count * 2);
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      /** @type {THREE.InstancedBufferAttribute} */ (this.mesh.instanceColor).array.set(/** @type {THREE.InstancedBufferAttribute} */ (old.instanceColor).array);
      old.removeFromParent();
      old.dispose();
    }
    const m = this.mesh.instanceMatrix.array;
    const o = this.count * 16;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    m[o] = a * cos;
    m[o + 1] = 0;
    m[o + 2] = a * sin;
    m[o + 3] = 0;
    m[o + 4] = 0;
    m[o + 5] = b;
    m[o + 6] = 0;
    m[o + 7] = 0;
    m[o + 8] = -c * sin;
    m[o + 9] = 0;
    m[o + 10] = c * cos;
    m[o + 11] = 0;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    const col = /** @type {THREE.InstancedBufferAttribute} */ (this.mesh.instanceColor).array;
    col[this.count * 3] = red;
    col[this.count * 3 + 1] = green;
    col[this.count * 3 + 2] = blue;
    this.count++;
  }

  /**
   * Set the last instance's extra number.
   * @param {number} value
   */
  extra(value) {
    /** @type {THREE.InstancedBufferAttribute} */ (this.extras).array[this.count - 1] = value;
  }

  begin() {
    this.count = 0;
  }

  end() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    /** @type {THREE.InstancedBufferAttribute} */ (this.mesh.instanceColor).needsUpdate = true;
    if (this.extras) this.extras.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}
