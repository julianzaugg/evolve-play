// @ts-check
// The animals under the ship in their real bodies: the skin, parts, rig and clips of the Creature stage, so they walk
// on their own legs, look about, graze, paddle when they are in water and kick when the beam has them. The nearest
// ones in view get such a body; the rest are drawn frozen (herd-view.js). Render-side only: it reads where each animal
// is drawn and moves a rig to match, and changes nothing in the stage.
//
// Each animal is drawn larger than it is, to be made out from a ship, and its rig is led in the body's own measure, so
// that its steps keep to the ground at any size.
//
// Space: what `put` is given maps x ahead, y up, z right, one unit nose to tail, feet at 0, into the planet frame.
// A rig's own is x ahead, y left, z up.

import * as THREE from "three";
import { AnimPlayer } from "../anim/player.js";
import { wholeMatrix } from "../anim/whole.js";
import { PartPorts } from "../body-rig/part-ports.js";
import { BodyRig } from "../body-rig/rig.js";
import { WornCreature } from "../3d/clay-parts/clay-view.js";
import { fitParts, hangPose } from "../3d/creature-cast.js";
import { speciesBody } from "./species-bodies.js";

/** @typedef {import("../../core/space/biota.js").Species} Species */

/** Most live bodies at once, how many are bound in a frame, and how long one unused is kept, seconds. */
const MOST = 64;
const MAKES = 2;
const KEEPS = 30;
/** One that has a body counts as this much nearer than it is, so that two at the same distance do not keep changing places. */
const HOLDS = 0.85;
/** Farther than this since the last frame, in body lengths, it was set down anew rather than walked. */
const LEAPT = 3;
/** Under this many body lengths a second it is standing. */
const STILL = 0.04;
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const Y = new THREE.Vector3(0, 1, 0);

const at3 = new THREE.Vector3();
const v = new THREE.Vector3();
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();

/**
 * An animal to be drawn.
 * @typedef {object} Animal
 * @property {number} id
 * @property {Species} species
 * @property {ArrayLike<number>} dir from the world's middle to it, unit
 * @property {ArrayLike<number>} way which way it faces, unit, along the ground
 * @property {number} radius the world's
 * @property {number} size how long it is drawn, world units
 * @property {"ground" | "water" | "flail"} on on its feet, in water up to its shoulders, or with nothing under it
 */

/**
 * @typedef {object} Actor
 * @property {number} id the animal it plays, 0 for none
 * @property {string} species
 * @property {WornCreature} mesh
 * @property {BodyRig} rig
 * @property {PartPorts} ports
 * @property {AnimPlayer} player
 * @property {import("../anim/player.js").Whole | null} whole
 * @property {number} form
 * @property {number[]} dir where it was last drawn
 * @property {number[]} way
 * @property {number} seen the frame it was last drawn
 * @property {number} used the time it was last drawn
 * @property {number} next seconds till it does something of its own
 * @property {number} stood seconds it has stood still
 * @property {number} roll where it is in its own run of chances
 */

/** @param {number} n 0..1, always the same for the same number */
const chance = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export class HerdCast {
  /** @param {import("./species-bodies.js").SpeciesSkins} skins */
  constructor(skins) {
    this.group = new THREE.Group();
    this.skins = skins;
    /** @type {Actor[]} */
    this.actors = [];
    /** @type {Map<number, Actor>} */
    this.byId = new Map();
    /** Those in view this frame. @type {{ id: number, species: Species, far: number }[]} */
    this.seen = [];
    this.frame = 0;
    this.time = 0;
    this.dt = 0;
    /** Pixels down the canvas, which says how finely parts are drawn. */
    this.height = 1000;
    this.light = new THREE.Vector3();
    /** @type {THREE.PerspectiveCamera | null} */
    this.camera = null;
    this.frustum = new THREE.Frustum();
    this.ball = new THREE.Sphere();
  }

  /** Whether an animal is drawn with a live body. @param {number} id @param {Species} species */
  has(id, species) {
    return this.byId.get(id)?.species === species.id;
  }

  /** Start a frame. @param {number} dt @param {THREE.PerspectiveCamera} camera @param {THREE.Vector3} sun towards it @param {number} height pixels down the canvas */
  begin(dt, camera, sun, height) {
    this.frame++;
    this.time += dt;
    this.dt = dt;
    this.camera = camera;
    this.height = height;
    this.light.copy(sun).negate();
    this.seen.length = 0;
    this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const a of this.actors) a.mesh.group.visible = false;
  }

  /**
   * Draw an animal with its live body, if it has one. False if it has none, and is to be drawn frozen. Out of view
   * there is nothing to draw, and it says true.
   * @param {Animal} animal
   * @param {THREE.Matrix4} at its place (see the head of this file), scaled to the length it is drawn at
   */
  put(animal, at) {
    const camera = /** @type {THREE.PerspectiveCamera} */ (this.camera);
    at3.setFromMatrixPosition(at);
    this.ball.set(at3, animal.size * 1.6);
    const a = this.byId.get(animal.id);
    if (!this.frustum.intersectsSphere(this.ball)) return true;
    const far = at3.distanceTo(camera.position);
    this.seen.push({ id: animal.id, species: animal.species, far: a ? far * HOLDS : far });
    if (!a || a.species !== animal.species.id) return false;
    this.act(a, animal, at, far);
    return true;
  }

  /** @param {Actor} a @param {Animal} animal @param {THREE.Matrix4} at @param {number} far from the camera */
  act(a, animal, at, far) {
    const { rig, player } = a;
    const { dir, way, size, on } = animal;
    const body = speciesBody(animal.species);
    const dt = this.dt;
    /** Body metres to a world unit. */
    const measure = body.length / size;
    // How it has gone since it was last drawn: ahead, to its left, and turned, about its own up.
    const moved = [(dir[0] - a.dir[0]) * animal.radius, (dir[1] - a.dir[1]) * animal.radius, (dir[2] - a.dir[2]) * animal.radius];
    const left = [dir[1] * way[2] - dir[2] * way[1], dir[2] * way[0] - dir[0] * way[2], dir[0] * way[1] - dir[1] * way[0]];
    const held = on === "flail";
    let ahead = moved[0] * way[0] + moved[1] * way[1] + moved[2] * way[2];
    let across = moved[0] * left[0] + moved[1] * left[1] + moved[2] * left[2];
    const turn = Math.atan2(
      dir[0] * (a.way[1] * way[2] - a.way[2] * way[1]) + dir[1] * (a.way[2] * way[0] - a.way[0] * way[2]) + dir[2] * (a.way[0] * way[1] - a.way[1] * way[0]),
      a.way[0] * way[0] + a.way[1] * way[1] + a.way[2] * way[2],
    );
    // Out of view for a while, or set down somewhere else: it stands afresh. What is carried or thrown goes nowhere of its own.
    const fresh = a.seen !== this.frame - 1 || (!held && Math.hypot(...moved) > size * LEAPT);
    if (fresh || held) ahead = across = 0;
    for (let k = 0; k < 3; k++) {
      a.dir[k] = dir[k];
      a.way[k] = way[k];
    }
    a.seen = this.frame;
    a.used = this.time;
    // How deep the water is for it, body metres: enough to float it, so that its shoulders are at the top.
    const depth = on === "water" ? rig.floatLine * 1.6 : 0;
    if (dt > 0 || fresh) {
      const step = Math.max(dt, 1e-3);
      const pace = Math.hypot(ahead, across) / step / size;
      const still = on === "ground" && pace < STILL;
      this.amuse(a, animal, still, step);
      const L = rig.L;
      player.targets.focus = [rig.x + Math.cos(rig.psi) * L * 1.1, rig.y + Math.sin(rig.psi) * L * 1.1, rig.groundZ + L * 0.35];
      const anim = player.update(step);
      let fwd = ahead * measure;
      const lft = across * measure;
      // With nothing under it its legs still go, and in water it paddles.
      if (on !== "ground") fwd += rig.maxSpeed * (held ? 0.9 : 0.4) * step;
      const psi = rig.psi;
      const turned = fresh || held ? 0 : turn;
      // The rig is led by its neck, about which it turns: as it turns on the spot its neck goes round.
      const [nx, ny] = rig.neckAnchor;
      const c = Math.cos(psi + turned) - Math.cos(psi);
      const s = Math.sin(psi + turned) - Math.sin(psi);
      // The animal is placed by its middle, the rig by its origin, which swings round the middle as it turns.
      const nose = nx - body.middle;
      const led = { dx: fwd * Math.cos(psi) - lft * Math.sin(psi) + c * nose - s * ny, dy: fwd * Math.sin(psi) + lft * Math.cos(psi) + s * nose + c * ny, turn: turned };
      rig.update(step, { led, anim, depth });
      a.whole = anim.whole ?? null;
    }
    const camera = /** @type {THREE.PerspectiveCamera} */ (this.camera);
    const scale = size / body.length;
    fitParts(a, (this.height * camera.projectionMatrix.elements[5] * scale * a.mesh.anatomy.scale) / (2 * Math.max(0.1, far - size * 0.5)));
    hangPose(a, dt);

    const [px, py] = rig.place;
    const g = a.mesh.group;
    g.matrix.copy(at);
    g.matrix.multiply(m.makeScale(1 / body.length, 1 / body.length, 1 / body.length));
    g.matrix.multiply(m.makeRotationFromQuaternion(q.setFromAxisAngle(Y, -rig.psi).multiply(TURN)));
    g.matrix.multiply(m.makeTranslation(v.set(-(px + Math.cos(rig.psi) * body.middle), -(py + Math.sin(rig.psi) * body.middle), -(rig.groundZ + depth))));
    if (a.whole && wholeMatrix(a.whole, rig, m)) g.matrix.multiply(m);
    g.matrixWorldNeedsUpdate = true;
    g.visible = true;
    a.mesh.setLight(this.light, camera);
  }

  /**
   * Standing, it looks about, and now and then grazes or calls; on the move it only goes.
   * @param {Actor} a @param {Animal} animal @param {boolean} still @param {number} dt
   */
  amuse(a, animal, still, dt) {
    const { player } = a;
    a.stood = still ? a.stood + dt : 0;
    const looks = a.stood > 0.4;
    if (looks !== player.playing("idle")) {
      if (looks) player.play("idle");
      else player.stop("idle");
    }
    a.next -= dt;
    if (!still || a.next > 0 || player.busy) return;
    const roll = chance(animal.id + ++a.roll * 0.618);
    a.next = 2 + 5 * chance(animal.id * 3 + a.roll);
    if (animal.species.role === "grazer") player.play(roll < 0.75 ? "eat" : "call");
    else if (roll < 0.35) player.play(roll < 0.2 ? "call" : "display");
  }

  /** Finish a frame: give bodies to the nearest in view that have none, and let go of those long unused. */
  end() {
    this.seen.sort((x, y) => x.far - y.far);
    const wanted = this.seen.slice(0, MOST);
    const keep = new Set(wanted.map((s) => s.id));
    let made = 0;
    for (const s of wanted) {
      if (made >= MAKES) break;
      const has = this.byId.get(s.id);
      if (has && has.species === s.species.id) continue;
      if (has) this.release(has);
      if (this.bind(s.id, s.species, keep)) made++;
    }
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (this.time - a.used < KEEPS) continue;
      this.release(a);
      a.mesh.group.removeFromParent();
      a.mesh.dispose();
      this.actors.splice(i, 1);
    }
  }

  /** @param {Actor} a */
  release(a) {
    if (a.id) this.byId.delete(a.id);
    a.id = 0;
  }

  /**
   * Give an animal a body: one of its kind that is free, a new one, or one taken from the longest unseen.
   * @param {number} id @param {Species} species @param {Set<number>} keep those who are not to lose theirs
   */
  bind(id, species, keep) {
    const skin = this.skins.get(species);
    if (!skin) return false;
    const body = speciesBody(species);
    const spare = (/** @type {Actor} */ a) => !keep.has(a.id);
    let a = this.actors.find((x) => x.species === species.id && spare(x));
    if (!a && this.actors.length >= MOST) {
      a = this.actors.filter(spare).sort((x, y) => x.used - y.used)[0];
      if (!a) return false;
    }
    if (a) this.release(a);
    else {
      const mesh = new WornCreature(body.worn);
      mesh.group.matrixAutoUpdate = false;
      mesh.group.visible = false;
      this.group.add(mesh.group);
      a = /** @type {Actor} */ (/** @type {unknown} */ ({ mesh, species: "" }));
      this.actors.push(a);
    }
    if (a.species !== species.id) {
      if (a.species) a.mesh.setAnatomy(body.worn);
      a.mesh.setSkin(skin);
      a.species = species.id;
    }
    a.rig = new BodyRig(a.mesh.rigAnatomy(), body.physiology, { medium: "land", seed: String(id) });
    // The rig may run as fast as the animal can, a small one's quick steps included.
    a.rig.speedScale = Math.max(1, (body.physiology.sprintSpeed / Math.max(0.05, body.physiology.walkSpeed)) * 1.6);
    a.rig.reset(0, 0, 0);
    a.ports = new PartPorts(a.rig, a.mesh.movables(), String(id));
    a.form = 0;
    a.player = new AnimPlayer(a.rig, { seed: id });
    a.player.play("breathe");
    a.whole = null;
    a.id = id;
    a.dir = [0, 0, 0];
    a.way = [0, 0, 0];
    a.seen = 0;
    a.used = this.time;
    a.next = 4 * chance(id);
    a.stood = 0;
    a.roll = 0;
    this.byId.set(id, a);
    return true;
  }
}
