// @ts-check
// One of the random creatures on the page that tries the rig on them (spikes/creature-moves.html): its body, skin and parts
// drawn by code, its rig, the things and the creatures it finds on its way and what it does with them, on land or in water. It
// moves on the spot, the ground going by under it, and drives itself as a player would: up to a thing, take it, walk on with it, use it.

import * as THREE from "three";
import { physiologyOf } from "../src/core/anatomy/physiology.js";
import { BodyRig } from "../src/render/body-rig/rig.js";
import { fly, lyingAlong } from "../src/render/body-rig/hold.js";
import { Living } from "../src/render/body-rig/living.js";
import { PartPorts } from "../src/render/body-rig/part-ports.js";
import { ClayWear, bodyFor, skinFor } from "../src/render/3d/clay-parts/clay-wear.js";
import { clayPart } from "../src/render/3d/clay-parts/parts.js";
import { CreatureMesh } from "../src/render/3d/creature-mesh.js";
import { MeshClient } from "../src/render/3d/mesh-client.js";
import { useRigblockFrames } from "../src/render/3d/rigblocks.js";
import { Watch } from "./shared/motion-measures.js";
import { goTo } from "./shared/go-to.js";
import { randomBody } from "./shared/random-bodies.js";
import { CREATURES, drawn, piece, sizeOf } from "./shared/things.js";

/** @typedef {import("../src/render/body-rig/hold.js").Thing} Thing */
/** @typedef {import("./shared/things.js").Kind} Kind */
/** What it can be sent after: a thing, or another creature. @typedef {Kind | "small" | "big"} Quarry */

const client = new MeshClient();
let queue = Promise.resolve();

const TARGET = new THREE.MeshStandardMaterial({ color: 0xe7d9b8, roughness: 0.9 });

/** Skins already made, by the body's name: the creatures to catch are the same few. @type {Map<string, Promise<import("../src/render/3d/mesh-job.js").SkinMesh>>} */
const skins = new Map();

/** A random body drawn: its skin and parts, on a rig of its own. */
class Dressed {
  /** @param {import("./shared/random-bodies.js").RandomBody} body @param {"land" | "water"} medium @param {boolean} [keep] whether its skin will be asked for again */
  constructor(body, medium, keep = false) {
    this.body = body;
    this.medium = medium;
    this.keep = keep;
    /** With the tentacles made in code that are its limbs. */
    this.anatomy = bodyFor(body.anatomy, body.worn);
    this.physiology = physiologyOf(body.anatomy, medium);
    this.rig = this.newRig(this.anatomy);
    this.group = new THREE.Group();
    /** @type {CreatureMesh | null} */
    this.creature = null;
    /** @type {ClayWear | null} */
    this.wear = null;
    /** @type {PartPorts | null} */
    this.ports = null;
    this.gone = false;
  }

  /** @param {import("../src/core/anatomy/build.js").Anatomy} anatomy */
  newRig(anatomy) {
    return new BodyRig(anatomy, this.physiology, { medium: this.medium, seed: this.body.key });
  }

  /** @returns {Promise<boolean>} whether it is still wanted once it is made */
  async make() {
    useRigblockFrames();
    if (this.gone) return false;
    const creature = (this.creature = new CreatureMesh(this.anatomy));
    this.wear = new ClayWear(creature, this.body.worn);
    this.rig = this.newRig(creature.rigAnatomy());
    this.ports = new PartPorts(this.rig, this.wear.parts.map((p, i) => {
      const part = clayPart(p.id);
      const bone = Math.max(0, creature.bones.findIndex((b) => b === p.part.object.parent));
      return { key: String(i), bone, side: Math.sign(creature.anatomy.bones[bone].head[1]), ports: [part.port, part.also].filter((x) => !!x).map(String), kind: part.seat === "hand" || part.seat === "foot" || part.seat === "mouth" ? part.seat : /wing/i.test(part.id) ? "wing" : undefined };
    }), this.body.key);
    let job = skins.get(this.body.key);
    if (!job) {
      job = queue.then(() => client.mesh(skinFor(this.anatomy, this.body.worn), "refine"));
      queue = job.then(() => undefined, () => undefined);
      if (this.keep) skins.set(this.body.key, job);
    }
    const skin = await job;
    if (this.gone) return false;
    creature.setSkin(skin);
    creature.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    this.group.add(creature.group);
    return true;
  }

  /** Draw it as its rig stands. @param {number} dt */
  draw(dt) {
    const { rig, creature, wear } = this;
    if (!creature) return;
    const ports = new Map([...creature.toeCurlPorts(rig.feet), ...creature.gripPorts(rig.grips)]);
    creature.setPose(rig.positions, rig.rotations, rig.gaze, ports);
    wear?.follow(ports);
    this.ports?.update(dt);
    wear?.parts.forEach((p, i) => {
      const v = this.ports?.values.get(String(i)) ?? {};
      for (const port of Object.keys(v)) if (port !== "grip" && port !== "toeCurl") p.part.setPort(port, v[port]);
    });
  }

  /** @param {THREE.Vector3} direction @param {THREE.Camera} camera */
  setLight(direction, camera) {
    this.creature?.setLight(direction, camera);
    this.wear?.setLight(direction, camera);
  }

  dispose() {
    this.gone = true;
    this.wear?.dispose();
    this.creature?.dispose();
    this.group.removeFromParent();
  }
}

/** Another creature, to be caught: smaller, or bigger than the one that catches it. */
class Prey {
  /** @param {"small" | "big"} size @param {number} n which of a few @param {"land" | "water"} medium @param {number} scale the catcher's own */
  constructor(size, n, medium, scale) {
    const { plan, size: k, weight } = CREATURES[size];
    this.size = size;
    this.look = new Dressed(randomBody(`prey${n}`, plan), medium, true);
    this.k = (k * scale) / this.look.anatomy.scale;
    this.weight = weight;
    /** @type {Living | null} */
    this.living = null;
    this.ready = this.look.make().then((ok) => {
      if (ok) this.living = new Living(this.look.rig, { weight, scale: this.k });
    });
  }

  /** @param {number} dt @param {import("../src/render/body-rig/rig.js").RigInput} input @param {import("../src/render/body-rig/hold.js").Hold} by */
  step(dt, input, by) {
    const { living, look } = this;
    if (!living || !look.group.parent) return;
    living.step(dt, input, by);
    look.draw(dt);
    look.group.position.set(...living.place.p);
    look.group.quaternion.set(...living.place.q);
    look.group.scale.setScalar(this.k);
  }
}

export class MovingBody {
  /** @param {import("./shared/random-bodies.js").RandomBody} body @param {"land" | "water"} [medium] @param {number} [n] which one it is on the page */
  constructor(body, medium = "land", n = 0) {
    this.body = body;
    this.medium = medium;
    this.n = n;
    this.look = new Dressed(body, medium);
    this.anatomy = this.look.anatomy;
    /** Placed by the page; what is in it is in metres, y up. */
    this.group = new THREE.Group();
    this.holder = new THREE.Group();
    this.holder.rotation.x = -Math.PI / 2;
    this.group.add(this.holder);
    this.watch = new Watch(this.rig);
    /** @type {{ kind: Kind, thing: Thing, mesh: THREE.Group } | null} */
    this.item = null;
    /** The creatures it catches. @type {Map<"small" | "big", Prey>} */
    this.prey = new Map();
    /** The one it is after. @type {Prey | null} */
    this.after = null;
    /** @type {THREE.Mesh | null} */
    this.target = null;
    /** What it is asked to do: walk, stand, or a thing to find and use. @type {"stand" | "walk" | "run" | "turn" | Quarry | "all"} */
    this.asked = "walk";
    /** @type {{ step: string, t: number }} */
    this.now = { step: "walk", t: 0 };
    this.round = 0;
    this.doing = "";
    this.gone = false;
    this.ready = this.make();
  }

  get rig() {
    return this.look.rig;
  }
  get creature() {
    return this.look.creature;
  }
  get wear() {
    return this.look.wear;
  }

  async make() {
    if (!(await this.look.make()) || this.gone) return;
    this.watch = new Watch(this.rig);
    this.holder.add(this.look.group);
    await this.fetch();
    this.step(1 / 60);
  }

  /** The creatures it is to catch are made as soon as they are asked for. */
  async fetch() {
    const sizes = /** @type {("small" | "big")[]} */ (this.asked === "all" ? ["small", "big"] : this.asked === "small" || this.asked === "big" ? [this.asked] : []);
    for (const s of sizes) if (!this.prey.has(s)) this.prey.set(s, new Prey(s, this.n % 3, this.medium, this.anatomy.scale));
    if (this.asked !== "all") await Promise.all(sizes.map((s) => this.prey.get(s)?.ready));
  }

  /** @param {typeof MovingBody.prototype.asked} what */
  ask(what) {
    this.asked = what;
    void this.fetch();
    this.go("walk");
    if (this.rig.hold.held) this.rig.hold.letGo();
    this.rig.hold.reset();
    this.clear();
  }

  clear() {
    this.item?.mesh.removeFromParent();
    this.item = null;
    this.after?.look.group.removeFromParent();
    this.after = null;
    this.target?.removeFromParent();
    this.target = null;
  }

  /** @param {string} step */
  go(step) {
    this.now = { step, t: 0 };
  }

  /** Lay a thing on the ground ahead, or in water leave it afloat there. @param {Kind} kind */
  lay(kind) {
    this.clear();
    const c = Math.cos(this.rig.psi + 0.6);
    const s = Math.sin(this.rig.psi + 0.6);
    const thing = /** @type {Thing} */ ({ p: [0, 0, 0], q: lyingAlong([c, s, 0]), ...sizeOf(kind, this.anatomy.scale) });
    const [, left] = this.rig.hold.spot(thing);
    thing.p = this.rig.hold.before(2.2 * this.rig.L, left, thing.r);
    if (this.medium === "water") thing.p[2] = this.level();
    const mesh = drawn(kind, thing);
    this.holder.add(mesh);
    this.item = { kind, thing, mesh };
  }

  /** How high it swims. */
  level() {
    return this.rig.P[this.rig.spineBones[1]][2];
  }

  /** Set another creature before it, its flank to it. @param {"small" | "big"} size @returns {boolean} whether it is made yet */
  meet(size) {
    const prey = this.prey.get(size);
    if (!prey?.living) return false;
    this.clear();
    this.after = prey;
    const { rig } = this;
    const [x, y] = rig.hold.before(2.2 * rig.L, 0, 0);
    this.holder.add(prey.look.group);
    prey.living.put(x, y, rig.psi + (this.round % 2 ? -1.35 : 1.35), this.medium === "water" ? this.level() : rig.groundZ);
    return true;
  }

  /** What it is after now. @returns {Thing | null} */
  get thing() {
    return this.after?.living?.thing ?? this.item?.thing ?? null;
  }

  /** What to press to bring it to where the thing can be taken. */
  toThing() {
    return goTo(this.rig, /** @type {Thing} */ (this.thing));
  }

  /** What it does this frame. @returns {{ throttle: number, steer: number, rise?: number }} */
  think() {
    const { rig, now } = this;
    const { hold } = rig;
    if (this.asked === "stand") return { throttle: 0, steer: 0 };
    if (this.asked === "walk") return { throttle: 0.55, steer: 0 };
    if (this.asked === "run") return { throttle: 1, steer: 0 };
    if (this.asked === "turn") return { throttle: 0.5, steer: Math.sin(this.rig.time * 0.8) > 0 ? 1 : -1 };
    const kind = this.asked === "all" ? /** @type {const} */ (["food", "spear", "corpse", "small", "big"])[this.round % 5] : this.asked;
    const walk = { throttle: 0.6, steer: 0 };
    const still = { throttle: 0, steer: 0 };
    switch (now.step) {
      case "walk":
        this.doing = "walking";
        if (now.t > 0.6) {
          if (kind !== "small" && kind !== "big") this.lay(kind);
          else if (!this.meet(kind)) return walk;
          this.go("find");
        }
        return walk;
      case "find": {
        this.doing = `going to the ${NAMES[kind]}`;
        const go = this.toThing();
        if (go.there || now.t > 9) {
          hold.take(/** @type {Thing} */ (this.thing));
          this.go("take");
        }
        return go;
      }
      case "take":
        this.doing = `${kind === "small" || kind === "big" ? "grabbing" : "picking up"} the ${NAMES[kind]}`;
        if (!hold.busy) this.go(hold.held ? "carry" : "leave");
        return still;
      case "carry":
        if (!hold.held) this.go("leave");
        this.doing = hold.held?.how === "cling" ? "holding on to it" : hold.held?.how === "drag" ? (this.medium === "water" ? "towing it" : "dragging it") : "carrying it";
        if (now.t > (kind === "food" || kind === "spear" ? 1.8 : 3)) this.go("stop");
        if (hold.held?.how === "cling") return still;
        return hold.held?.how === "drag" ? { throttle: 0.4, steer: 0 } : walk;
      case "stop":
        if (now.t < 0.4) return still;
        if (kind === "food") hold.eat({ bites: 3 });
        else if (kind !== "spear") hold.putDown();
        else {
          this.setUp();
          hold.thrust(this.aimAt());
        }
        this.go("use");
        return still;
      case "use":
        this.doing = kind === "food" ? "eating it" : kind === "spear" ? "thrusting" : kind === "corpse" ? "putting it down" : "letting it go";
        if (!hold.busy) {
          if (kind === "spear" && hold.held) {
            hold.throwAt(this.aimAt());
            this.go("throw");
          } else this.go("leave");
        }
        return still;
      case "throw":
        this.doing = "throwing it";
        if (!hold.busy && !this.item?.thing.v) this.go("leave");
        return still;
      default:
        this.doing = "walking";
        if (now.t > 1.6) {
          this.round++;
          this.go("walk");
        }
        return now.t > 0.5 ? walk : still;
    }
  }

  /** Something to throw at. */
  setUp() {
    const S = this.anatomy.scale;
    this.target = piece(TARGET, new THREE.CylinderGeometry(0.16 * S, 0.16 * S, 0.05 * S, 24).rotateZ(Math.PI / 2));
    const at = this.rig.hold.before(2.4 * this.rig.L, 0, Math.max(0.3 * S, 0.5 * (this.rig.neckAnchor[2] - this.rig.groundZ)));
    this.target.position.set(...at);
    this.target.rotation.z = this.rig.psi;
    this.holder.add(this.target);
  }

  /** @returns {[number, number, number]} */
  aimAt() {
    const p = this.target?.position;
    return p ? [p.x, p.y, p.z] : this.rig.hold.before(2 * this.rig.L, 0, 0.3 * this.rig.L);
  }

  /** @param {number} dt */
  step(dt) {
    const { rig } = this;
    if (!this.creature) return;
    this.now.t += dt;
    const go = this.think();
    const it = this.item;
    const see = !rig.hold.held && this.now.step === "find" ? (this.thing?.p ?? null) : null;
    rig.update(Math.max(1e-3, dt), { throttle: go.throttle, steer: go.steer, rise: go.rise, interest: see });
    this.watch.see();
    if (it) {
      const { thing, mesh } = it;
      if (rig.hold.events.includes("bit")) mesh.scale.multiplyScalar(0.72);
      if (rig.hold.events.includes("ate")) mesh.visible = false;
      if (thing.v) {
        const flying = fly(thing, dt, rig.groundZ, this.medium === "water");
        const t = this.target;
        // It sticks in what it hits.
        if (flying && t && Math.hypot(thing.p[0] - t.position.x, thing.p[1] - t.position.y, thing.p[2] - t.position.z) < thing.half) thing.v = undefined;
      }
      mesh.position.set(...thing.p);
      mesh.quaternion.set(...thing.q);
    }
    // Caught, a big one makes off with whoever holds it; let go, either runs.
    const fled = this.now.step === "leave" || this.now.step === "use" ? 0.9 : rig.hold.held?.how === "cling" ? 0.5 : 0;
    this.after?.step(Math.max(1e-3, dt), { throttle: fled, steer: fled ? 0.25 : 0 }, rig.hold);
    this.look.draw(dt);
    // A swimmer hangs at about the others' height, whatever it swims at.
    const up = this.medium === "water" ? 0.75 * this.anatomy.scale - rig.neckAnchor[2] - rig.zOffset : -rig.groundZ;
    this.holder.position.set(-rig.x, up, rig.y);
  }

  /** @param {THREE.Vector3} direction @param {THREE.Camera} camera */
  setLight(direction, camera) {
    this.look.setLight(direction, camera);
    this.after?.look.setLight(direction, camera);
  }

  dispose() {
    this.gone = true;
    this.clear();
    for (const p of this.prey.values()) p.look.dispose();
    this.look.dispose();
    this.group.removeFromParent();
  }
}

/** @type {Record<Quarry, string>} */
const NAMES = { food: "fruit", spear: "spear", corpse: "carcass", small: "small creature", big: "big creature" };
