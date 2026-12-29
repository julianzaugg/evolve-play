// @ts-check
// Eating from the hand, in the Creature stage: a creature with arms, tentacles or claws to spare takes a piece of what the
// simulation says it is eating, brings it to its mouth and eats it, piece after piece, or holds one out to its young. Only for
// show: what is eaten, and how fast, is the simulation's. The movement is the rig's (`src/render/body-rig/hold.js`).

import * as THREE from "three";

/** @typedef {import("../body-rig/rig.js").BodyRig} BodyRig */
/** @typedef {import("../body-rig/hold.js").Thing} Thing */

/** How big a piece is, a share of the body's length. */
const PIECE = 0.05;
const LEAF = new THREE.MeshStandardMaterial({ color: 0xa9cf4e, roughness: 0.75 });
const MEAT = new THREE.MeshStandardMaterial({ color: 0xa84a3f, roughness: 0.55 });
/** A torn lump, and a sprig: three leaves from a point. */
const LUMP = new THREE.IcosahedronGeometry(1, 1).scale(1.25, 0.9, 0.8);
const FRUIT = new THREE.MeshStandardMaterial({ color: 0xf0963c, roughness: 0.4 });
const ROUND = new THREE.SphereGeometry(1.05, 12, 9);
const BLADE = new THREE.SphereGeometry(1, 8, 6).scale(1.5, 0.55, 0.14);

export class Meal {
  /** @param {BodyRig} rig @param {THREE.Object3D} group drawn in the rig's own space */
  constructor(rig, group) {
    this.rig = rig;
    this.group = group;
    /** @type {{ thing: Thing, mesh: THREE.Group } | null} */
    this.piece = null;
    /** Whom it is for, when it is not for itself: a place at their mouth. @type {[number, number, number] | null} */
    this.to = null;
  }

  /**
   * What it is about now.
   * @param {boolean} eats whether it stands and eats, or gives
   * @param {"leaf" | "meat" | "fruit"} kind
   * @param {[number, number, number] | null} to whom it gives to, in the rig's space
   * @returns {boolean} whether it does it by hand
   */
  act(eats, kind, to) {
    const { hold } = this.rig;
    if (!hold.armed) return false;
    if (!eats) {
      // It finishes a mouthful it has begun, unless it is off.
      if (this.piece && (!hold.held || Math.abs(this.rig.speed) > 0.3 * this.rig.L)) this.stop();
      return !!this.piece;
    }
    this.to = to;
    if (!this.piece) {
      const r = PIECE * this.rig.L;
      /** @type {Thing} */
      const thing = { p: [0, 0, 0], q: [0, 0, 0, 1], half: 0, r, weight: 0.02 };
      const [ahead, left] = hold.spot(thing);
      // Leaves are picked a little off the ground.
      thing.p = hold.before(ahead, left, kind === "meat" ? r : 0.12 * this.rig.L);
      if (!hold.take(thing)) return false;
      const mesh = new THREE.Group();
      if (kind === "meat") mesh.add(new THREE.Mesh(LUMP, MEAT));
      else if (kind === "fruit") mesh.add(new THREE.Mesh(ROUND, FRUIT));
      else {
        for (const turn of [-0.7, 0, 0.7]) {
          const leaf = new THREE.Mesh(BLADE, LEAF);
          leaf.position.set(Math.cos(turn), Math.sin(turn), 0);
          leaf.rotation.z = turn;
          mesh.add(leaf);
        }
      }
      mesh.scale.setScalar(r);
      mesh.visible = false;
      this.group.add(mesh);
      this.piece = { thing, mesh };
    } else if (hold.held && !hold.busy) {
      if (this.to) hold.offer(this.to);
      else hold.eat({ bites: 2 });
    }
    return true;
  }

  /** Once the rig is posed: the piece goes with the hand. */
  follow() {
    const { piece } = this;
    if (!piece) return;
    const { hold } = this.rig;
    if (hold.events.includes("took")) piece.mesh.visible = true;
    if (hold.events.includes("bit")) piece.mesh.scale.multiplyScalar(0.7);
    if (["ate", "gave", "missed", "dropped"].some((e) => hold.events.includes(/** @type {any} */ (e)))) return this.clear();
    piece.mesh.position.set(...piece.thing.p);
    piece.mesh.quaternion.set(...piece.thing.q);
  }

  /** Leave off at once. */
  stop() {
    if (!this.piece) return;
    this.rig.hold.letGo();
    this.clear();
  }

  clear() {
    this.piece?.mesh.removeFromParent();
    this.piece = null;
  }

  dispose() {
    this.clear();
  }
}
