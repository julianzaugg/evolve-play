// @ts-check
// Small signs of what happens, so it can be seen: bits that fly from a bite or a mouthful, and rings that run out over the
// ground from a call or a display. Render-side, driven by the simulation's events; its scatter is its own and changes nothing.

import * as THREE from "three";

const BITS = 160;
const RINGS = 24;

export class CreatureEffects {
  /** @param {THREE.Object3D} parent @param {(x: number, y: number) => number} heightAt @param {number} half */
  constructor(parent, heightAt, half) {
    this.heightAt = heightAt;
    this.half = half;
    this.bits = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), BITS);
    this.bits.frustumCulled = false;
    /** @type {{ p: THREE.Vector3, v: THREE.Vector3, t: number, size: number, floor: number }[]} */
    this.flying = Array.from({ length: BITS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, size: 0, floor: 0 }));
    this.next = 0;
    const ring = new THREE.RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2);
    /** @type {{ mesh: THREE.Mesh, t: number, life: number, reach: number, wait: number }[]} */
    this.rings = Array.from({ length: RINGS }, () => {
      const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      mesh.visible = false;
      parent.add(mesh);
      return { mesh, t: 0, life: 0, reach: 0, wait: 0 };
    });
    this.nextRing = 0;
    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
    for (let k = 0; k < BITS; k++) {
      this.bits.setMatrixAt(k, this.m.makeScale(0, 0, 0));
      this.bits.setColorAt(k, this.c);
    }
    parent.add(this.bits);
    /** Its own scatter. */
    this.seed = 1;
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /**
   * Bits flying up from a place.
   * @param {number} x chart @param {number} y @param {number} up metres above the ground
   * @param {number} n how many @param {number} colour @param {number} size metres
   */
  burst(x, y, up, n, colour, size) {
    const floor = this.heightAt(x, y);
    for (let k = 0; k < n; k++) {
      const b = this.flying[this.next];
      this.bits.setColorAt(this.next, this.c.set(colour).offsetHSL(0, 0, (this.random() - 0.5) * 0.16));
      this.next = (this.next + 1) % BITS;
      const a = this.random() * Math.PI * 2;
      const out = 0.4 + this.random() * 1.3;
      b.p.set(x - this.half, floor + up, this.half - y);
      b.v.set(Math.cos(a) * out, 1.1 + this.random() * 1.6, Math.sin(a) * out);
      b.t = 0.55 + this.random() * 0.35;
      b.size = size * (0.6 + this.random() * 0.8);
      b.floor = floor;
    }
    /** @type {THREE.InstancedBufferAttribute} */ (this.bits.instanceColor).needsUpdate = true;
  }

  /**
   * A bit passed from one place to another, in an arc.
   * @param {number} x0 @param {number} y0 @param {number} up0 @param {number} x1 @param {number} y1 @param {number} up1 @param {number} colour @param {number} size
   */
  pass(x0, y0, up0, x1, y1, up1, colour, size) {
    const b = this.flying[this.next];
    this.bits.setColorAt(this.next, this.c.set(colour));
    this.next = (this.next + 1) % BITS;
    const T = 0.45;
    b.p.set(x0 - this.half, this.heightAt(x0, y0) + up0, this.half - y0);
    const y = this.heightAt(x1, y1) + up1;
    b.v.set((x1 - x0) / T, (y - b.p.y) / T + 3.5 * T, (y0 - y1) / T);
    b.t = T;
    b.size = size;
    b.floor = -1e9;
    /** @type {THREE.InstancedBufferAttribute} */ (this.bits.instanceColor).needsUpdate = true;
  }

  /**
   * A ring running out over the ground.
   * @param {number} x @param {number} y @param {number} reach metres @param {number} colour @param {number} [life] seconds @param {number} [wait]
   */
  ring(x, y, reach, colour, life = 0.9, wait = 0) {
    const r = this.rings[this.nextRing];
    this.nextRing = (this.nextRing + 1) % RINGS;
    r.mesh.position.set(x - this.half, this.heightAt(x, y) + 0.12, this.half - y);
    /** @type {THREE.MeshBasicMaterial} */ (r.mesh.material).color.set(colour);
    Object.assign(r, { t: 0, life, reach, wait });
  }

  /** @param {number} dt */
  update(dt) {
    for (let k = 0; k < BITS; k++) {
      const b = this.flying[k];
      if (b.t <= 0) continue;
      b.t -= dt;
      b.v.y -= 7 * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < b.floor + 0.01) {
        b.p.y = b.floor + 0.01;
        b.v.set(0, 0, 0);
      }
      const s = b.t > 0 ? b.size * Math.min(1, b.t * 5) : 0;
      this.bits.setMatrixAt(k, this.m.makeScale(s, s, s).setPosition(b.p));
    }
    this.bits.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.wait -= dt;
      if (r.wait > 0) continue;
      r.t += dt;
      const u = r.t / r.life;
      r.mesh.visible = u < 1;
      if (u >= 1) r.life = 0;
      const s = r.reach * (1 - (1 - Math.min(1, u)) ** 2) + 0.05;
      r.mesh.scale.set(s, 1, s);
      /** @type {THREE.MeshBasicMaterial} */ (r.mesh.material).opacity = 0.75 * (1 - Math.min(1, u));
    }
  }
}
