// @ts-check
// Somebody to stand beside a building being made: one of the people it is for, in their real body, breathing and
// looking about. Under the sea it is one of a people of the sea, and hangs in the water treading it. Render-side only.
//
// Space: the plot's (y up), scaled to a design's units; `group` is put where they are to stand.

import * as THREE from "three";
import { peopleOf } from "../../core/building/people.js";
import { physiologyOf } from "../../core/anatomy/physiology.js";
import { develop } from "../../core/stages/creature-agents.js";
import { WornCreature, WornMesher, dressed } from "../3d/clay-parts/clay-view.js";
import { useRigblockFrames } from "../3d/rigblocks.js";
import { AnimPlayer } from "../anim/player.js";
import { BodyRig } from "../body-rig/rig.js";

const LIGHT = new THREE.Vector3(-0.55, -0.75, -0.35).normalize();

export class Guest {
  /** @param {import("../../core/anatomy/genes.js").AnatomyGenes} genes @param {"land" | "water"} [medium] where they live */
  constructor(genes, medium = "land") {
    this.medium = medium;
    this.body = develop(genes);
    if (medium === "water") this.body.physiology = physiologyOf(this.body.anatomy, "water");
    /** What they ask of a building. */
    this.people = peopleOf(this.body.anatomy, this.body.physiology);
    this.group = new THREE.Group();
    this.gone = false;
    /** Where the pointer is, in the plot's space, to look at; or null. @type {THREE.Vector3 | null} */
    this.sees = null;
    this.ready = this.come();
  }

  async come() {
    useRigblockFrames();
    const { anatomy, physiology } = this.body;
    const worn = dressed(anatomy, -1);
    const mesh = new WornCreature(worn);
    mesh.setSkin(await new WornMesher().mesh(worn, "refine"));
    if (this.gone) return mesh.dispose();
    mesh.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    this.mesh = mesh;
    this.rig = new BodyRig(mesh.rigAnatomy(), physiology, { medium: this.medium, seed: "guest" });
    this.rig.reset(0, 0, 0);
    this.player = new AnimPlayer(this.rig, { seed: 1 });
    this.player.play("breathe");
    this.holder = new THREE.Group();
    this.holder.rotation.x = -Math.PI / 2;
    this.holder.scale.setScalar(1 / this.people.unit);
    this.holder.add(mesh.group);
    this.group.add(this.holder);
  }

  /** @param {number} dt @param {THREE.Camera} camera */
  update(dt, camera) {
    const { mesh, rig, player, holder } = this;
    if (!mesh || !rig || !player || !holder) return;
    /** @type {[number, number, number] | null} */
    let interest = null;
    if (this.sees) {
      const v = holder.worldToLocal(this.sees.clone());
      interest = [v.x, v.y, v.z];
    }
    const anim = player.update(dt);
    rig.update(Math.max(1e-3, dt), { throttle: 0, steer: 0, interest, anim });
    mesh.setPose(rig.positions, rig.rotations, rig.gaze, mesh.toeCurlPorts(rig.feet));
    mesh.group.position.set(-rig.x, -rig.y, -rig.groundZ);
    mesh.setLight(LIGHT, camera);
  }

  dispose() {
    this.gone = true;
    this.group.removeFromParent();
    this.mesh?.dispose();
  }
}
