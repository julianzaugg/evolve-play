// @ts-check
// The cast: real bodies (skin, authored parts, rig and clips) for the creatures nearest to where one looks, acting out what
// the simulation says they do. The rest of the crowd stays plain (`creature-crowd.js`). A pool: a body that is let go is
// remade as the next creature, one at a time, so its parts' meshes are used again and no frame builds more than one.
//
// The simulation says where a creature is, and leads its rig there step by step (`RigInput.led`), so planted feet stay
// planted: a body shoved or turned steps to catch up, and does not slide. Reads the simulation and never changes it.
//
// Space: the scene's x is the chart's east, y up, z south; a body's own is x ahead, y left, z up.

import * as THREE from "three";
import { ANATOMY_LENGTH } from "../../core/anatomy/genes.js";
import { DO, develop } from "../../core/stages/creature-agents.js";
import { SHOWS } from "../../core/stages/creature-company.js";
import { BONES } from "../../core/stages/creature.js";
import { AnimPlayer } from "../anim/player.js";
import { wholeMatrix } from "../anim/whole.js";
import { PartPorts } from "../body-rig/part-ports.js";
import { BodyRig } from "../body-rig/rig.js";
import { WornCreature, WornMesher, dressed } from "./clay-parts/clay-view.js";
import { drumModel, weaponMaterial } from "../tribal/weapon-models.js";
import { Meetings } from "./creature-meetings.js";
import { Clasp } from "./creature-clasp.js";
import { Meal } from "./creature-meal.js";
import { Wield } from "./creature-wield.js";
import { Remains } from "./creature-remains.js";
import { SharedSkins } from "./skin-fit.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */

/** Seconds between two bodies being made, and how much nearer another must be to take one's place. */
const MAKE_EVERY = 0.12;
const NEARER = 1.35;
/** Seconds a body takes to fall, its bones to sink into the ground at the end, and one let go of to come down to where it is. */
const FALL = 0.7;
const SINKS = 5;
const SETTLES = 0.35;
/** Pixels a body's scale spans below which its parts are drawn in lighter forms, and how far past a mark it goes before it changes back. */
const FORMS = [230, 80];
/** Kinds of body whose skins are kept, to be fitted to others of the kind. */
const KINDS = 24;
const HOLD = 1.15;
/** What one goes on with till the other has come up to it. */
const KEEPS = new Set(["grieve", "sit", "shiver", "hunger"]);
/** How much less a dead body is worth drawing whole than a live one as near. */
const DEAD = 1.3;
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * What a stage has one of its creatures act, over what the cast makes of the simulation by itself.
 * @typedef {object} Part
 * @property {string} does what it goes on with (a loop of `ACTIONS`), or ""
 * @property {string} once what it does now, once, or "": it is read once and then the stage's to clear
 * @property {boolean} eats whether what the simulation calls eating is eating, and not work done bent down
 * @property {{ x: number, y: number, up: number } | null} looks what it looks at, a chart point and metres over the ground
 * @property {number} beat seconds the loop takes when the simulation has a beat for it, or 0
 * @property {number} at where in the loop it should be then, 0..1
 */

/**
 * @typedef {object} Actor
 * @property {string} does the loop it plays of its part
 * @property {string} wants the loop its stage would have it play, though it be busy with another
 * @property {THREE.Group | null} drum one drum, or one for each hand
 * @property {import("../anim/player.js").Whole | null} whole
 * @property {number} id the creature it plays, 0 for none
 * @property {number} slot its slot when last seen
 * @property {WornCreature} mesh
 * @property {PartPorts} ports what its parts do of themselves
 * @property {number} form how finely its parts are drawn
 * @property {BodyRig} rig
 * @property {AnimPlayer} player
 * @property {boolean} ready whether its skin has come
 * @property {number} bites the store's counts last frame, to see what is new
 * @property {number} calls
 * @property {number} wounds
 * @property {boolean} shown
 * @property {boolean} posed whether the rig has been posed yet
 * @property {boolean} away whether it has been out of view since its rig last moved
 * @property {number} died seconds since it died, or -1
 * @property {number} dead the place of its carcass, or -1
 * @property {Remains} remains
 * @property {Clasp} clasp what it holds
 * @property {THREE.Matrix4} last where another had it, and how long ago it was let go of, seconds
 * @property {number} loose
 * @property {Meal} meal what it eats from its hand, if it has one
 * @property {Wield} wield what it is armed with
 * @property {{ x: number, y: number, size: number, heading: number }} at where it was last
 * @property {{ x: number, y: number, heading: number }} was where its rig has been led to
 * @property {{ x: number, y: number, heading: number }} off how far it has gone from where the simulation has it, to be with another
 * @property {boolean} there whether it is where it was going
 * @property {THREE.Vector3} scene its place on the ground in the scene
 * @property {import("../anim/exchanges.js").Measure | null} measure
 * @property {import("./creature-solid.js").Solid | null} solid how thick it is all over
 * @property {string} make which body it has: alike for all that are made alike
 */

export class CreatureCast {
  /**
   * @param {THREE.Object3D} parent
   * @param {number} most bodies at once
   */
  constructor(parent, most) {
    this.parent = parent;
    this.most = most;
    /** @type {Actor[]} */
    this.actors = [];
    /** Actors by creature id. @type {Map<number, Actor>} */
    this.byId = new Map();
    /** Those who are doing something with each other. */
    this.meetings = new Meetings(parent);
    /** What was heard of them this frame: the events of their clips, by name, on the chart. @type {{ name: string, id: number, x: number, y: number }[]} */
    this.heard = [];
    this.client = new WornMesher();
    this.meshing = false;
    /** Kin share one skin, fitted to each. */
    this.skins = new SharedSkins(KINDS);
    /** Pixels down the canvas, which says how finely parts are drawn: set it when the canvas changes. */
    this.height = 1000;
    /** @type {Actor[]} */
    this.queue = [];
    this.wait = 0;
    this.normal = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.mid = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.q2 = new THREE.Quaternion();
    this.m = new THREE.Matrix4();
    /** Who is not to be seen, by id, and what each is armed with, by slot ("" for nothing): a stage's to say. */
    this.hides = (/** @type {number} */ id) => id < 0;
    this.toolOf = (/** @type {number} */ i) => /** @type {string} */ (i < 0 ? "x" : "");
    /** How deep the water is that a creature goes through on its own feet, metres, by place and slot: 0 on dry land or a raft. A stage's to say. */
    this.depthAt = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ i) => (i < -9 ? x + y : 0);
    /** How many times life size they are drawn, for a stage seen from far off: the simulation knows nothing of it. */
    this.swell = 1;
    /** Who struck each last, by slot, as an id: which way a blow throws it. A stage's to say if it keeps it elsewhere. @type {((i: number) => number) | null} */
    this.strikerOf = null;
    /** What each is to act, by slot, or null: a stage's to say. */
    this.partOf = (/** @type {number} */ i) => /** @type {Part | null} */ (i < -9 ? null : null);
    /** How strongly they act (`AnimPlayer.strength`), and the time all dancers share, seconds. */
    this.acting = 1;
    this.clock = 0;
    this.frustum = new THREE.Frustum();
    this.ball = new THREE.Sphere();
  }

  /** Whether a creature is drawn by the cast now, so the crowd leaves it out. @param {number} id */
  has(id) {
    const a = this.byId.get(id);
    return !!a && a.ready;
  }

  /**
   * Have two creatures do something with each other (a key of `EXCHANGES`), the first to the second: drawn only.
   * @param {number} a an id @param {number} b @param {string} what
   * @returns {number} about how many seconds it takes them, or 0 if they cannot: not drawn, too far apart, or busy
   */
  meet(a, b, what) {
    return this.meetings.begin(this.byId.get(a), this.byId.get(b), what);
  }

  /** How far from where the simulation has it one is drawn, on the chart, metres, or null where it is. @param {number} id */
  offOf(id) {
    const off = this.byId.get(id)?.off;
    return off && (off.x || off.y) ? off : null;
  }

  /** Whether one is with another now. @param {number} id */
  meets(id) {
    const a = this.byId.get(id);
    return !!a && !!this.meetings.of(a);
  }

  /** Whether what a creature is armed with is drawn in its grip. @param {number} id */
  wields(id) {
    const a = this.byId.get(id);
    return !!a && a.ready && a.wield.shown;
  }

  /**
   * Give a creature, or a carcass, a body: one that is free, or a new one.
   * @param {CreatureStage} s @param {number} i its slot @param {boolean} dead whether that is a carcass's @param {Actor | null} free
   */
  cast(s, i, dead, free) {
    const A = s.agents;
    const C = s.carcasses;
    const id = dead ? C.id[i] : A.id[i];
    const grown = develop(dead ? C.anatomies.subarray(i * ANATOMY_LENGTH, (i + 1) * ANATOMY_LENGTH) : A.anatomyOf(i));
    const { physiology } = grown;
    const anatomy = dressed(grown.anatomy, dead ? C.style[i] : A.style[i]);
    let a = free;
    if (a) {
      this.byId.delete(a.id);
      this.free(a);
      a.remains.clear();
      a.mesh.setAnatomy(anatomy);
    } else {
      const mesh = new WornCreature(anatomy);
      a = /** @type {Actor} */ (/** @type {unknown} */ ({ mesh, remains: new Remains(mesh), last: new THREE.Matrix4() }));
      this.actors.push(a);
      this.parent.add(mesh.group);
      mesh.group.matrixAutoUpdate = false;
    }
    a.id = id;
    a.shape = dead ? 0 : A.shape[i];
    a.slot = dead ? -1 : i;
    a.dead = dead ? i : -1;
    a.ready = false;
    a.mesh.group.visible = false;
    const at = dead ? { x: C.x[i], y: C.y[i], size: C.size[i], heading: C.heading[i] } : { x: A.x[i], y: A.y[i], size: A.size[i], heading: A.heading[i] };
    a.rig = new BodyRig(a.mesh.rigAnatomy(), physiology, { medium: "land", seed: String(id) });
    // The rig may run as fast as the creature can, a small one's quick steps included.
    a.rig.speedScale = Math.max(1, (physiology.sprintSpeed / Math.max(0.05, physiology.walkSpeed)) * 1.6);
    a.rig.reset(0, 0, at.heading);
    a.ports = new PartPorts(a.rig, a.mesh.movables(), String(id));
    a.form = 0;
    a.player = new AnimPlayer(a.rig, { seed: id });
    a.player.play("breathe");
    a.meal?.dispose();
    a.meal = new Meal(a.rig, a.mesh.group);
    a.wield?.dispose();
    a.wield = new Wield(a.rig, a.mesh.group);
    a.clasp = new Clasp(a);
    a.does = a.wants = "";
    a.whole = null;
    a.drum?.removeFromParent();
    a.drum = null;
    a.bites = dead ? 0 : A.bites[i];
    a.calls = dead ? 0 : A.calls[i];
    a.wounds = dead ? 0 : A.wounds[i];
    a.shown = false;
    a.posed = false;
    a.away = false;
    a.died = dead ? C.age[i] : -1;
    a.loose = Infinity;
    a.at = at;
    a.was = { x: at.x, y: at.y, heading: at.heading };
    a.off = { x: 0, y: 0, heading: 0 };
    a.there = true;
    a.scene = new THREE.Vector3();
    a.measure = null;
    a.solid = null;
    a.make = dead ? "" : `${A.lineage[i]}/${A.shape[i]}/${A.style[i]}`;
    this.byId.set(id, a);
    this.queue.push(a);
    void this.skin();
    return a;
  }

  /** Nothing holds a body that is let go of, nor does it hold anything. @param {Actor} a */
  free(a) {
    a.clasp.drop();
    for (const o of this.actors) if (o.clasp?.other === a) o.clasp.drop();
  }

  /** Make the skins one after another (the worker drops a job that a newer one overtakes): fitted from one of its kin, or meshed if it is the first of its kind. */
  async skin() {
    if (this.meshing) return;
    this.meshing = true;
    for (let a = this.queue.shift(); a; a = this.queue.shift()) {
      const { id, mesh } = a;
      const of = mesh.anatomy;
      let m = this.skins.find(of);
      if (!m) {
        m = await this.client.mesh(of, "live");
        this.skins.keep(of, m);
      }
      if (a.id !== id || mesh.anatomy !== of) continue;
      mesh.setSkin(m);
      mesh.group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.castShadow = true;
      });
      a.ready = true;
    }
    this.meshing = false;
  }

  /** What died: if it has a body here, the body falls. @param {number} id */
  die(id) {
    const a = this.byId.get(id);
    if (a && a.died < 0) a.died = 0;
  }

  /**
   * Choose who has a body, and make one if it is time.
   * @param {CreatureStage} s
   * @param {number} dt
   * @param {number} x where one looks, on the chart
   * @param {number} y
   * @param {number} first the id of the creature that always has one, or 0
   * @param {number} [off] how far off the camera is, metres. From afar all are about as near as each other, and none takes
   *   another's place for being nearer the middle of the picture: bodies that kept changing places were seen to flash
   */
  choose(s, dt, x, y, first, off = 0) {
    this.wait -= dt;
    if (this.wait > 0 || this.queue.length > 1) return;
    const A = s.agents;
    const C = s.carcasses;
    let want = -1;
    let dead = false;
    let near = Infinity;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || this.byId.has(A.id[i]) || this.hides(A.id[i])) continue;
      const d = A.id[i] === first ? -1 : Math.hypot(A.x[i] - x, A.y[i] - y, off) / (1.2 + 0.5 * A.length[i] * A.size[i]);
      if (d < near) [near, want] = [d, i];
    }
    for (let c = 0; c < C.capacity; c++) {
      if (!C.id[c] || this.byId.has(C.id[c]) || C.bare[c] > BONES - SINKS) continue;
      const d = (Math.hypot(C.x[c] - x, C.y[c] - y, off) * DEAD) / (1.2 + 0.5 * C.length[c]);
      if (d < near) [near, want, dead] = [d, c, true];
    }
    if (want < 0) return;
    /** @type {Actor | null} */
    let free = null;
    if (this.actors.length >= this.most) {
      let far = near < 0 ? -2 : near * NEARER;
      for (const a of this.actors) {
        if (a.id === first && a.died < 0) continue;
        const d = a.id === 0 ? Infinity : (Math.hypot(a.at.x - x, a.at.y - y, off) * (a.died < 0 ? 1 : DEAD)) / (1.2 + (0.5 * a.rig.L * a.at.size) / this.swell);
        if (d > far) [far, free] = [d, a];
      }
      if (!free) return;
    }
    this.wait = MAKE_EVERY;
    this.cast(s, want, dead, free);
  }

  /**
   * Act out this frame.
   * @param {CreatureStage} s
   * @param {number} dt seconds
   * @param {number} mix how far from the last tick to this one, 0..1
   * @param {(x: number, y: number) => number} heightAt where a foot stands, scene metres
   * @param {number} half half the chart's size
   * @param {THREE.Camera} camera
   * @param {boolean} [goes] false while the world stands still: the bodies stay where they are, but breathe and look about
   */
  update(s, dt, mix, heightAt, half, camera, goes = true) {
    this.goes = goes;
    this.clock += dt;
    this.heard.length = 0;
    const A = s.agents;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const C = s.carcasses;
    for (const a of this.actors) {
      if (!a.id) continue;
      if (a.died < 0 && (A.id[a.slot] !== a.id || !A.alive[a.slot])) {
        const i = s.slotOf(a.id);
        if (i >= 0) a.slot = i;
        else a.died = 0;
      }
      // Its species has a new body: it is made anew.
      if (a.died < 0 && a.shape !== A.shape[a.slot]) {
        this.release(a);
        continue;
      }
      if (a.died >= 0 && (a.dead < 0 || C.id[a.dead] !== a.id)) a.dead = C.id.indexOf(a.id);
      if (a.died >= 0 && a.dead < 0) this.release(a);
    }
    // Those that hold before those they hold, who are drawn where they are held.
    const held = this.actors.filter((a) => a.id && this.holderOf(s, a));
    const all = [...this.actors.filter((q) => q.id && !held.includes(q)), ...held];
    for (const a of all) {
      const alive = a.died < 0;
      const i = alive ? a.slot : a.dead;
      const from = alive ? A : C;
      const turn = from.heading[i] - from.prevHeading[i];
      a.at.x = from.prevX[i] + (from.x[i] - from.prevX[i]) * mix;
      a.at.y = from.prevY[i] + (from.y[i] - from.prevY[i]) * mix;
      a.at.heading = from.prevHeading[i] + (turn - Math.PI * 2 * Math.round(turn / (Math.PI * 2))) * mix;
      a.at.size = from.size[i] * this.swell;
      if (!alive) a.died += dt;
    }
    this.meetings.step(s, all, dt);
    for (const a of all) {
      const alive = a.died < 0;
      const i = alive ? a.slot : a.dead;
      a.scene.set(a.at.x - half, heightAt(a.at.x, a.at.y), half - a.at.y);
      if (!a.ready) continue;
      // Out of view, with room for its shadow, it is not drawn, and only its clocks go on.
      const long = a.rig.L * a.at.size;
      this.ball.set(this.v.set(a.at.x - half, heightAt(a.at.x, a.at.y) + long * 0.4, half - a.at.y), long * 1.1 + 1.2);
      a.mesh.group.visible = this.frustum.intersectsSphere(this.ball) && !(alive && this.hides(a.id));
      if (!a.mesh.group.visible) {
        // Its rig is brought along when it is next seen.
        a.away = true;
        a.clasp.drop();
        a.loose = Infinity;
        if (alive) {
          a.bites = A.bites[i];
          a.calls = A.calls[i];
          a.wounds = A.wounds[i];
        }
        continue;
      }
      this.act(s, a, dt, heightAt, half, camera);
    }
    this.meetings.carry();
  }

  /** The drawn creature that holds one, or null. @param {CreatureStage} s @param {Actor} a */
  holderOf(s, a) {
    const id = a.died < 0 ? s.agents.heldBy[a.slot] : a.dead >= 0 ? s.carcasses.holder[a.dead] : 0;
    return id ? (this.byId.get(id) ?? null) : null;
  }

  /** @param {Actor} a */
  release(a) {
    this.byId.delete(a.id);
    this.free(a);
    a.id = 0;
    a.ready = false;
    a.mesh.group.visible = false;
  }

  /** One goes on with its part. @param {Actor} a @param {Part} part @param {number} dt */
  play(a, part, dt) {
    const { player, rig } = a;
    if (part.does !== a.does) {
      if (a.does) player.stop(a.does);
      if (part.does) player.play(part.does);
      a.does = part.does;
    }
    if (part.once) player.play(part.once);
    if (part.beat && dt > 0) player.pace(part.does, part.beat, part.at, dt);
    const drums = part.does === "drum";
    if (drums && !a.drum) {
      a.drum = new THREE.Group();
      for (let k = 0; k < 2; k++) {
        const one = new THREE.Mesh(drumModel(), weaponMaterial);
        one.castShadow = true;
        one.rotation.x = Math.PI / 2;
        a.drum.add(one);
      }
      a.drum.userData.at = null;
      a.mesh.group.add(a.drum);
    } else if (!drums && a.drum) {
      a.drum.removeFromParent();
      a.drum = null;
    }
    if (!a.drum) return;
    // Before its shoulders and as high as its hands come down with ease, however it holds itself: set there as it sits down.
    // The hands then go to the skin of the drum itself (the clip's `onto`).
    const hands = rig.hold.graspers.filter((g) => g.kind !== "mouth" && (!g.foot || rig.hold.raises.includes(g))).slice(0, 2);
    if (!hands.length) return;
    const reach = Math.min(...hands.map((g) => g.reach));
    const c = Math.cos(rig.psi);
    const sn = Math.sin(rig.psi);
    const roots = hands.map((g) => g.shoulder(rig));
    const mean = (/** @type {(p: number[]) => number} */ of) => roots.reduce((t, p) => t + of(p), 0) / roots.length;
    const apart = Math.max(...hands.map((g) => Math.abs(g.root[1])));
    // Each hand comes down before its own shoulder: on one drum, or where they are far apart on a drum each.
    const out = Math.max(0.21 * reach, apart - 0.3 * reach);
    const two = out > 0.45 * reach;
    const wide = (two ? 0.85 : 0.95) * reach;
    const ahead = 0.52;
    const want = [mean((p) => (p[0] - rig.x) * c + (p[1] - rig.y) * sn) + ahead * reach, Math.max(0.1 * rig.L, mean((p) => p[2]) - rig.groundZ - 0.55 * reach), mean((p) => (p[1] - rig.y) * c - (p[0] - rig.x) * sn)];
    const d = a.drum.userData;
    const k = 1 - Math.exp(-2.5 * dt);
    d.at = d.at ? [d.at[0] + (want[0] - d.at[0]) * k, d.at[1] + (want[1] - d.at[1]) * k, d.at[2] + (want[2] - d.at[2]) * k] : want;
    const [x, y] = [rig.x + c * d.at[0] - sn * d.at[2], rig.y + sn * d.at[0] + c * d.at[2]];
    a.drum.children.forEach((one, k) => {
      const off = two ? (k ? -out : out) : 0;
      one.visible = two || !k;
      one.scale.set(wide, d.at[1], wide);
      one.position.set(x - sn * off, y + c * off, rig.groundZ);
    });
    // A hand each side of its middle, on the skin.
    for (const [name, side] of /** @type {const} */ ([["drum left", 1], ["drum right", -1]])) player.targets[name] = [x - sn * side * out, y + c * side * out, rig.groundZ + d.at[1] * 0.99 + 0.02 * rig.L];
  }

  /** Which way a blow throws one: away from what bit it. @param {CreatureStage} s @param {number} i its slot @param {number} heading */
  struck(s, i, heading) {
    const A = s.agents;
    const by = this.strikerOf ? this.strikerOf(i) : A.biterId[i];
    const j = by ? s.slotOf(by) : -1;
    if (j < 0) return "flinch";
    const way = Math.atan2(A.y[j] - A.y[i], A.x[j] - A.x[i]) - heading;
    const [c, sn] = [Math.cos(way), Math.sin(way)];
    return Math.abs(c) > Math.abs(sn) ? (c > 0 ? "struckBack" : "struckOn") : sn > 0 ? "struckRight" : "struckLeft";
  }

  /** @param {CreatureStage} s @param {Actor} a @param {number} dt @param {(x: number, y: number) => number} heightAt @param {number} half @param {THREE.Camera} camera */
  act(s, a, dt, heightAt, half, camera) {
    const A = s.agents;
    const { goes } = this;
    const { rig, player, at } = a;
    const i = a.slot;
    const alive = a.died < 0;
    const size = at.size;
    // In water it stands on the bed, and the rig wades or swims it up to the surface (`RigInput.depth`).
    const sunk = alive ? this.depthAt(at.x, at.y, i) : 0;
    const [px, py] = rig.place;
    /** A chart point (and scene height) in the rig's own space. @param {number} x @param {number} y @param {number} h @returns {[number, number, number]} */
    const own = (x, y, h) => {
      const c = Math.cos(rig.psi - at.heading);
      const sn = Math.sin(rig.psi - at.heading);
      const dx = (x - at.x) / size;
      const dy = (y - at.y) / size;
      return [px + dx * c - dy * sn, py + dx * sn + dy * c, (h - heightAt(at.x, at.y) + sunk) / size + rig.groundZ];
    };
    /** @type {[number, number, number] | null} */
    let interest = null;
    let blink = -1;
    const by = this.holderOf(s, a);
    /** Whether another has it in its hands or jaws, off its feet. */
    const hung = !!by && by.clasp.other === a && by.clasp.carries;
    if (alive) {
      const has = A.holds[i] ? (this.byId.get(A.heldId[i]) ?? null) : null;
      a.clasp.reach(has, !!has && has.died < 0, A.lifts[i] === 1, dt);
      const part = this.partOf(i);
      const pair = this.meetings.of(a);
      a.wants = part?.does ?? "";
      player.strength = this.acting;
      player.clock = this.clock - dt;
      if (part) this.play(a, pair ? { ...part, does: pair.on ? "" : (KEEPS.has(part.does) ? part.does : ""), once: "", beat: 0 } : part, dt);
      // What it is about, it looks at.
      const j = A.goalId[i] ? A.goal[i] : -1;
      const goal = j >= 0 && A.alive[j] ? this.byId.get(A.goalId[i]) : undefined;
      if (pair) {
        this.meetings.aim(a, pair.who[pair.who[0] === a ? 1 : 0]);
        interest = player.targets.focus;
      } else if (goal?.ready && goal.posed && goal.died < 0) {
        // Fed or courted, its face; else what a bite is to close on.
        this.meetings.aim(a, goal);
        if (A.doing[i] !== DO.feed && A.doing[i] !== DO.court) player.targets.focus = player.targets.flesh;
        interest = player.targets.focus;
      } else if (j >= 0 && A.alive[j]) {
        interest = own(A.x[j], A.y[j], heightAt(A.x[j], A.y[j]) + 0.5 * A.length[j] * A.size[j] * this.swell);
        player.targets.focus = interest;
      } else if (part?.looks) {
        const { x, y, up } = part.looks;
        interest = own(x, y, heightAt(x, y) + up * this.swell);
        player.targets.focus = interest;
      } else {
        const L = rig.L;
        player.targets.focus = [rig.x + Math.cos(rig.psi) * L * 1.1, rig.y + Math.sin(rig.psi) * L * 1.1, rig.groundZ + L * 0.35];
      }
      const hurt = A.bites[i] !== a.bites || A.wounds[i] !== a.wounds;
      // With hands it takes a piece and eats from them, or gives it to its young; with none it puts its mouth to the food.
      const gives = A.doing[i] === DO.feed && j >= 0 && A.eating[j] > 0;
      const still = A.speed[i] < 0.15;
      a.wield.take(!pair && (a.rig.hold.armed || still) ? this.toolOf(i) : "", still);
      const handy = !a.wield.tool && a.meal.act(!pair && !A.holds[i] && !hurt && still && ((A.eating[i] > 0 && (!part || part.eats)) || gives), A.doing[i] === DO.graze ? (A.fare[i] === 2 ? "fruit" : "leaf") : "meat", gives ? interest : null);
      if (A.bites[i] !== a.bites) {
        // At work the blow is the loop's own.
        if (!(part && part.does && part.does !== "ready" && part.does !== "stalk") && !a.wield.strike(interest)) player.play("bite");
      }
      else if (A.wounds[i] !== a.wounds) player.play(this.struck(s, i, at.heading));
      else if (A.calls[i] !== a.calls) player.play("call");
      else if (A.shows[i] > 0 && !a.shown) player.play("display");
      else if (A.eating[i] && (!part || part.eats) && still && !handy && !player.busy) player.play("eat");
      a.bites = A.bites[i];
      a.calls = A.calls[i];
      a.wounds = A.wounds[i];
      a.shown = A.shows[i] > 0;
      // One that hides lies low; a person's creature lies down only for that.
      const lies = !pair && A.speed[i] < 0.05 && !A.eating[i] && !A.aloft[i] && !A.holds[i] && (A.hidden[i] > 0.45 ? A.doing[i] === DO.rest || A.doing[i] === DO.hide : A.doing[i] === DO.rest && A.id[i] !== s.playerId);
      if (lies !== player.playing("rest")) {
        if (lies) player.play("rest");
        else player.stop("rest");
      }
    } else {
      blink = 1;
      a.meal.stop();
      a.wield.take("");
    }
    // With no time to pass the rig is left alone: its springs would climb, not hold (the user saw bodies float up).
    if (dt > 0 || !a.posed) {
      const anim = player.update(alive ? dt : 0);
      a.whole = alive ? (anim.whole ?? null) : null;
      // Making room for each other they step, whatever they are at.
      if (alive && !a.there && this.meetings.of(a)) anim.legs = "locomote";
      for (const name of anim.events) if (name.startsWith("meet.") || name === "smell.sniff") this.heard.push({ name, id: a.id, x: at.x, y: at.y });
      if (hung && alive && dt > 0) {
        by?.clasp.kick(dt);
        a.away = true;
      } else if (a.away) {
        rig.reset(rig.x, rig.y, at.heading);
        a.was = { x: at.x, y: at.y, heading: at.heading };
        a.away = false;
        // The dead are posed once.
        if (!alive) a.posed = false;
      }
      if ((alive && !(hung && dt > 0)) || !a.posed) {
        const turn = at.heading - a.was.heading;
        // The rig is led by its neck, about which it turns: as it turns on the spot its neck goes round.
        const [nx, ny] = rig.neckAnchor;
        const c = Math.cos(at.heading) - Math.cos(a.was.heading);
        const sn = Math.sin(at.heading) - Math.sin(a.was.heading);
        const led = { dx: (at.x - a.was.x) / size + c * nx - sn * ny, dy: (at.y - a.was.y) / size + sn * nx + c * ny, turn: turn - Math.PI * 2 * Math.round(turn / (Math.PI * 2)) };
        rig.update(Math.max(dt, 1e-3), { led, interest, anim, depth: sunk / size });
        a.was = { x: at.x, y: at.y, heading: at.heading };
      }
      a.posed = true;
      a.meal.follow();
      a.wield.follow();
    }
    // Down the view a metre at arm's length is half the canvas over the tangent of half the angle seen.
    const off = Math.max(0.1, this.ball.center.distanceTo(camera.position) - rig.L * size * 0.5);
    fitParts(a, (this.height * camera.projectionMatrix.elements[5] * size * a.mesh.anatomy.scale) / (2 * off));
    hangPose(a, dt, alive, blink);

    // Laid on the ground, tilted most of the way with it.
    const g = a.mesh.group;
    const reach = Math.max(0.25, rig.L * size * 0.4);
    const h = heightAt(at.x, at.y) - sunk;
    const c = Math.cos(at.heading);
    const sn = Math.sin(at.heading);
    const fore = heightAt(at.x + c * reach, at.y + sn * reach) - heightAt(at.x - c * reach, at.y - sn * reach);
    const side = heightAt(at.x - sn * reach, at.y + c * reach) - heightAt(at.x + sn * reach, at.y - c * reach);
    const k = 0.8 / (2 * reach);
    // Scene normal from the slopes ahead and to the left.
    this.normal.set(-(fore * c - side * sn) * k, 1, (fore * sn + side * c) * k).normalize();
    this.q.setFromUnitVectors(UP, this.normal);
    this.q2.setFromAxisAngle(UP, at.heading - rig.psi);
    this.q.multiply(this.q2);
    let up = 0;
    /** The point of it that is over its place: under its feet, or the middle of its trunk as it lies. */
    const [mx, my] = rig.place;
    const mid = this.mid.set(mx, my, rig.groundZ);
    if (!alive) {
      // It keels over on its side and lies as thick as it is.
      const t = Math.min(1, a.died / FALL);
      const e = t * t * (3 - 2 * t);
      this.q2.setFromAxisAngle(this.v.set(Math.cos(rig.psi), 0, -Math.sin(rig.psi)), (a.id % 2 ? 1 : -1) * e * Math.PI * 0.47);
      this.q.multiply(this.q2);
      const sunk = a.dead >= 0 ? Math.max(0, s.carcasses.bare[a.dead] - BONES + SINKS) / SINKS : 0;
      const thick = a.mesh.anatomy.radius * size;
      mid.lerp(this.v.set(...middleOf(rig)), e);
      up = (mid.z - rig.groundZ) * size * (1 - e) + (e * 0.8 - 2.2 * sunk) * thick;
    }
    this.q.multiply(TURN);
    const swell = alive && A.shows[i] > 0 ? 1 + 0.18 * Math.sin(Math.min(1, A.shows[i] / SHOWS) * Math.PI) : 1;
    const scale = size * swell;
    g.matrix.compose(this.v.set(at.x - half, h + up, half - at.y), this.q, new THREE.Vector3(scale, scale, scale));
    // The rig's own place, brought to the middle.
    g.matrix.multiply(this.m.makeTranslation(mid.negate()));
    if (a.whole && !hung && wholeMatrix(a.whole, rig, this.m)) g.matrix.multiply(this.m);
    if (hung && by) {
      by.clasp.place(g.matrix);
      a.last.copy(g.matrix).multiply(this.m.makeTranslation(...middleOf(rig)));
      a.loose = 0;
    } else if (a.loose < SETTLES) {
      // Let go of, it comes down to where the simulation has it, turning about its own middle however its rig is posed now.
      a.loose += dt;
      const t = Math.min(1, a.loose / SETTLES);
      const [x, y, z] = middleOf(rig);
      g.matrix.multiply(this.m.makeTranslation(x, y, z));
      blend(a.last, g.matrix, t * t * (3 - 2 * t), g.matrix);
      g.matrix.multiply(this.m.makeTranslation(-x, -y, -z));
    }
    if (!alive && a.dead >= 0) {
      const C = s.carcasses;
      a.remains.show(1 - C.energy[a.dead] / C.full[a.dead]);
    } else if (!goes && !a.remains.primed) {
      // While the world waits to begin there is time to get ready.
      a.remains.primed = true;
      a.remains.show(0);
    } else if (a.remains.primed) a.remains.show(0);
    g.matrixWorldNeedsUpdate = true;
    a.mesh.setLight(LIGHT, camera);
  }
}

/** A body with the parts it wears, its rig, and what its parts do of themselves. @typedef {Pick<Actor, "mesh" | "rig" | "ports" | "form">} Posed */

/** Draw a body's parts as finely as its size on the screen asks. @param {Posed} a @param {number} pixels */
export function fitParts(a, pixels) {
  let form = 0;
  FORMS.forEach((mark, k) => {
    if (pixels < mark * (a.form > k ? HOLD : 1)) form = k + 1;
  });
  if (form === a.form) return;
  a.form = form;
  a.mesh.wear.setForm(form);
}

/**
 * Set a body as its rig has it, its parts doing what they do.
 * @param {Posed} a @param {number} dt @param {boolean} [alive] the dead shut their eyes and do nothing
 * @param {number} [blink] 0..1 eyes held this far shut, or -1 to leave them to the rig
 */
export function hangPose(a, dt, alive = true, blink = -1) {
  const { rig } = a;
  const gaze = blink >= 0 ? { point: null, blink } : rig.gaze;
  const ports = a.mesh.toeCurlPorts(rig.feet);
  for (const [key, v] of a.mesh.gripPorts(rig.grips)) ports.set(key, v);
  a.mesh.setPose(rig.positions, rig.rotations, gaze, ports);
  const { wear } = a.mesh;
  wear.follow(ports);
  if (alive) a.ports.update(dt);
  wear.parts.forEach((p, n) => {
    const does = a.ports.values.get(String(n)) ?? {};
    for (const port of Object.keys(does)) if (port !== "grip" && port !== "toeCurl") p.part.setPort(port, alive ? does[port] : port === "blink" ? 1 : 0);
  });
}

/** The middle of a body's trunk, as it is posed. @param {BodyRig} rig @returns {[number, number, number]} */
function middleOf(rig) {
  const n = rig.spineBones.length;
  const from = Math.min(rig.neckChain.length, n - 2);
  const [a, b] = [rig.P[rig.spineBones[from]], rig.P[rig.spineBones[Math.max(from + 1, Math.round(0.75 * (n - 1)))]]];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

const [P0, P1, S0, S1] = Array.from({ length: 4 }, () => new THREE.Vector3());
const [Q0, Q1] = [new THREE.Quaternion(), new THREE.Quaternion()];
/** A place part of the way between two. @param {THREE.Matrix4} from @param {THREE.Matrix4} to @param {number} t @param {THREE.Matrix4} out */
function blend(from, to, t, out) {
  from.decompose(P0, Q0, S0);
  to.decompose(P1, Q1, S1);
  out.compose(P0.lerp(P1, t), Q0.slerp(Q1, t), S0.lerp(S1, t));
}

const LIGHT = new THREE.Vector3(0.4, -0.75, -0.5).normalize();
