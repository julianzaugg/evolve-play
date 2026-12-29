// @ts-check
// A creature with a weapon in its grip, in whatever it has to hold it with: a hand, a tentacle, a claw. It takes it up once,
// carries it, and strikes with it. Only for show: who is hurt is the simulation's. The movement is the rig's
// (`src/render/body-rig/hold.js`); bodies with nothing but a mouth carry theirs on the back (`tribal-land.js`).

import * as THREE from "three";
import { WEAPON_LENGTH, weaponMaterial, weaponModel } from "../tribal/weapon-models.js";

/** @typedef {import("../body-rig/rig.js").BodyRig} BodyRig */
/** @typedef {import("../body-rig/hold.js").Thing} Thing */

/** Where along it each is held, -1 its butt .. 1 its point: what is swung by its end. @type {Readonly<Record<string, number>>} */
const GRIPS = Object.freeze({ club: -0.55, axe: -0.55, sword: -0.55, sabre: -0.55, hatchet: -0.55, pick: -0.5, mallet: -0.5, hoe: -0.45, fishspear: -0.35, chisel: -0.3, stick: -0.5, stone: 0, crossbow: -0.35, rifle: -0.3, longgun: -0.3, autorifle: -0.3, rocket: -0.15 });
/** How each is used that is not thrust: see `Hold.wieldAt`. @type {Readonly<Record<string, "level" | "draw" | "hurl" | "swing">>} */
const USES = Object.freeze({ club: "swing", axe: "swing", sword: "swing", bow: "draw", javelin: "hurl", crossbow: "level", rifle: "level", longgun: "level", autorifle: "level", rocket: "level" });
/** How long a body is to its arms, at most, for what it holds. */
const ARMS = 2.1;
/** Seconds before it tries again to take up what it lost. */
const AGAIN = 60;

export class Wield {
  /** @param {BodyRig} rig @param {THREE.Object3D} group drawn in the rig's own space */
  constructor(rig, group) {
    this.rig = rig;
    this.group = group;
    this.tool = "";
    /** @type {Thing | null} */
    this.thing = null;
    /** @type {THREE.Mesh | null} */
    this.mesh = null;
    this.wait = 0;
  }

  /** Whether it is seen in its grip. */
  get shown() {
    return !!this.mesh?.visible;
  }

  /** What it is to be armed with now, "" for nothing. @param {string} tool a key of `weaponModel` @param {boolean} [stands] whether it stands at its work, so that a foot can be spared for it */
  take(tool, stands = false) {
    const { hold } = this.rig;
    if (tool !== this.tool) {
      this.drop();
      this.tool = tool;
      this.wait = 0;
    }
    if (!tool || this.thing || !(hold.armed || (stands && hold.raises.length)) || this.wait-- > 0) return;
    // Made to fit the arm: a long body with short arms has no use for a tool as long as its tail.
    const arm = Math.max(...hold.graspers.map((g) => (g.kind === "mouth" ? 0 : g.reach)));
    const half = (WEAPON_LENGTH[tool] ?? 0.6) * Math.min(this.rig.L, ARMS * arm) * 0.5;
    /** @type {Thing} */
    const thing = { p: [0, 0, 0], q: [0, 0, 0, 1], half, r: 0.018 * this.rig.L, weight: 0.03, sure: true, at: GRIPS[tool] ?? 0 };
    const [ahead, left] = hold.spot(thing);
    thing.p = hold.before(ahead, left, thing.r);
    if (!hold.take(thing)) {
      this.wait = AGAIN;
      return;
    }
    this.thing = thing;
    this.mesh = new THREE.Mesh(weaponModel(tool), weaponMaterial);
    this.mesh.scale.setScalar(half * 2);
    this.mesh.visible = false;
    this.mesh.castShadow = true;
    this.group.add(this.mesh);
  }

  /** Strike at a place with it. @param {[number, number, number] | null} at in the rig's space @returns {boolean} whether it has anything to strike with */
  strike(at) {
    const { hold } = this.rig;
    if (!this.shown || !hold.held) return false;
    const to = at ?? /** @type {[number, number, number]} */ ([this.rig.x + Math.cos(this.rig.psi) * this.rig.L, this.rig.y + Math.sin(this.rig.psi) * this.rig.L, this.rig.groundZ + this.rig.L * 0.3]);
    const how = USES[this.tool];
    if (!hold.busy) how ? hold.wieldAt(to, how) : hold.thrust(to);
    return true;
  }

  /** Once the rig is posed: it goes with the hand. */
  follow() {
    const { thing, mesh } = this;
    if (!thing || !mesh) return;
    const { hold } = this.rig;
    if (hold.held?.thing === thing) mesh.visible = true;
    else if (!hold.busy && !hold.aim) {
      // It has been let go of: taken up again after a while.
      mesh.removeFromParent();
      this.thing = this.mesh = null;
      this.wait = AGAIN;
      return;
    }
    mesh.position.set(...thing.p);
    mesh.quaternion.set(...thing.q);
  }

  drop() {
    if (!this.thing) return;
    this.rig.hold.letGo();
    this.mesh?.removeFromParent();
    this.thing = this.mesh = null;
  }

  dispose() {
    this.drop();
  }
}
