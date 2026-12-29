// @ts-check
// What the weapons of vehicles and ships let fly, each its own thing: a bow an arrow that stays where it strikes, a stone thrower a
// stone, a cannon a ball that skips, a turret shells, a repeater bullets, a rack rockets that burn and a bay bombs that
// fall nose first; a lance burns with a beam. Under water a harpoon draws its line after it, a torpedo runs on its own
// screw and a mine sinks till it lies on something. It leaves from where the weapon is drawn to have its mouth (`Maker.muzzle`), and what is hit throws up
// earth or water. Render-side only: nothing is harmed.

import * as THREE from "three";
import { PaintedKit } from "./finish.js";
import { Maker, block, latheX, tube } from "./maker.js";
import { glowSprite, glowTexture } from "./piece-mesh.js";
import { burn, flameGeometry } from "../space/ship-mesh.js";

/** @typedef {import("./piece-view.js").Shown} Shown */
/** @typedef {import("./puffs.js").Puffs} Puffs */
/** @typedef {"arrow" | "stone" | "ball" | "shell" | "bullet" | "rocket" | "bomb" | "clod" | "harpoon" | "torpedo" | "mine"} ShotKind */
/**
 * How a weapon fires: what, how fast (units a second), how long till the next, how long its arm takes to let go, whether
 * its mouths take turns, and whether fire comes out of them. `fuse` is after how long it goes off, or is gone, where
 * there is no ground; `thrust` how hard a rocket pushes. One with no shot burns with a beam for as long as it fires.
 * @typedef {{ shot: ShotKind | null, pace: number, again: number, wait?: number, turns?: boolean, flash?: number, fuse?: number, thrust?: number }} Arm
 */
/** What a vehicle's do. @type {Readonly<Record<string, Arm>>} */
export const ARMS = Object.freeze({
  ballista: { shot: "arrow", pace: 30, again: 1.1 },
  catapult: { shot: "stone", pace: 17, again: 1.7, wait: 0.13 },
  cannon: { shot: "ball", pace: 32, again: 1.3, flash: 1 },
  turret: { shot: "shell", pace: 46, again: 0.55, turns: true, flash: 0.8 },
  repeater: { shot: "bullet", pace: 60, again: 0.08, flash: 0.34 },
  rack: { shot: "rocket", pace: 9, again: 0.24, turns: true, flash: 0.4 },
  bombbay: { shot: "bomb", pace: 1.2, again: 0.4, turns: true },
  harpoon: { shot: "harpoon", pace: 26, again: 1.2 },
  torpedo: { shot: "torpedo", pace: 5, again: 1.8, fuse: 6, thrust: 14 },
  minelayer: { shot: "mine", pace: 1.4, again: 1.5 },
});
/** What a ship's do, in the yard: a ship is about a vehicle's size there, and nothing falls. @type {Readonly<Record<string, Arm>>} */
export const SHIP_ARMS = Object.freeze({
  repeater: { shot: "bullet", pace: 34, again: 0.08, flash: 0.34, fuse: 1 },
  cannon: { shot: "shell", pace: 18, again: 0.6, flash: 0.8, fuse: 0.5 },
  turret: { shot: "shell", pace: 18, again: 0.32, turns: true, flash: 0.6, fuse: 0.5 },
  lance: { shot: null, pace: 0, again: 0.13 },
  stinger: { shot: null, pace: 0, again: 0.13 },
  rack: { shot: "rocket", pace: 4, again: 0.24, turns: true, flash: 0.4, fuse: 0.95, thrust: 15 },
  bay: { shot: "bomb", pace: 2.4, again: 0.4, turns: true, fuse: 1.7 },
});
/** @type {Readonly<Record<ShotKind, { falls: number, ends: "stick" | "rest" | "blast" | "kick", bounce?: number }>>} */
const WAYS = Object.freeze({
  arrow: { falls: 11, ends: "stick" },
  stone: { falls: 13, ends: "rest", bounce: 0.3 },
  ball: { falls: 13, ends: "rest", bounce: 0.45 },
  shell: { falls: 9, ends: "blast" },
  bullet: { falls: 5, ends: "kick" },
  rocket: { falls: 2.5, ends: "blast" },
  bomb: { falls: 13, ends: "blast" },
  clod: { falls: 15, ends: "rest", bounce: 0.2 },
  harpoon: { falls: 1.6, ends: "stick" },
  torpedo: { falls: 0, ends: "blast" },
  mine: { falls: 2.4, ends: "blast" },
});
const MOST = 90;
/** How long what lies about is left there, seconds. */
const LIES = 5;

const stuff = (/** @type {number} */ c, /** @type {number} */ finish) => ({ main: new THREE.Color(c), second: new THREE.Color(c), finish });
const ASH = stuff(0x9a7146, 13);
const FEATHER = stuff(0xc4392e, 23);
const ROCK = stuff(0x8b867b, 19);
const EARTH = stuff(0x5b4630, 19);
const COPPER = stuff(0xc98238, 2);
const DRAB = stuff(0x4c5a3a, 0);
const WARN = stuff(0xd8a02c, 0);
const CORD = stuff(0xcbb587, 23);

/** Each looks along x, its middle at the origin. @type {Readonly<Record<ShotKind, (m: Maker) => void>>} */
const DRAWN = Object.freeze({
  arrow(m) {
    m.add(ASH, latheX([[-0.42, 0.001], [-0.42, 0.017], [0.36, 0.017], [0.36, 0.001]], 10));
    m.add("steel", latheX([[0.34, 0.001], [0.34, 0.045], [0.5, 0.001]], 10));
    for (let k = 0; k < 3; k++) m.add(FEATHER, block(0.17, 0.075, 0.008).translate(-0.33, 0.045, 0).rotateX((k * 2 * Math.PI) / 3));
  },
  stone(m) {
    m.add(ROCK, lump(0.125, 3));
  },
  ball(m) {
    m.add("dark", new THREE.SphereGeometry(0.1, 20, 14));
  },
  shell(m) {
    m.add("steel", latheX([[-0.13, 0.001], [-0.13, 0.04], [0.02, 0.045], [0.1, 0.03], [0.16, 0.001]], 16));
    m.add(COPPER, latheX([[-0.1, 0.044], [-0.095, 0.05], [-0.065, 0.05], [-0.06, 0.044]], 16));
  },
  bullet(m) {
    m.add(COPPER, latheX([[-0.2, 0.001], [-0.2, 0.034], [0.06, 0.034], [0.19, 0.001]], 10));
  },
  rocket(m) {
    m.add("main", latheX([[-0.26, 0.001], [-0.26, 0.036], [-0.22, 0.044], [0.14, 0.044], [0.14, 0.001]], 16));
    m.add("second", latheX([[0.13, 0.045], [0.2, 0.036], [0.29, 0.001]], 16));
    m.add("dark", latheX([[-0.29, 0.034], [-0.25, 0.024]], 14));
    for (let k = 0; k < 4; k++) m.add("second", block(0.11, 0.075, 0.01).translate(-0.2, 0.07, 0).rotateX((k * Math.PI) / 2));
  },
  bomb(m) {
    m.add(DRAB, latheX([[-0.3, 0.001], [-0.28, 0.035], [-0.1, 0.09], [0.08, 0.115], [0.2, 0.09], [0.27, 0.001]], 22));
    m.add(WARN, latheX([[0.1, 0.113], [0.105, 0.119], [0.135, 0.114], [0.14, 0.107]], 22));
    for (let k = 0; k < 4; k++) m.add(DRAB, block(0.13, 0.1, 0.012).translate(-0.27, 0.06, 0).rotateX(Math.PI / 4 + (k * Math.PI) / 2));
    m.add(DRAB, latheX([[-0.33, 0.108], [-0.33, 0.116], [-0.24, 0.116], [-0.24, 0.108], [-0.33, 0.108]], 22));
    m.add("steel", tube([[-0.05, 0.1, 0], [-0.03, 0.14, 0], [0.01, 0.14, 0], [0.03, 0.11, 0]], 0.009, 8));
  },
  harpoon(m) {
    m.add("steel", latheX([[-0.4, 0.001], [-0.4, 0.018], [0.36, 0.018], [0.36, 0.001]], 10));
    m.add("steel", latheX([[0.34, 0.05], [0.38, 0.045], [0.54, 0.001]], 4));
    for (const s of [1, -1]) m.add("steel", tube([[0.4, 0, 0], [0.34, 0, s * 0.05], [0.26, 0, s * 0.085]], 0.012, 6));
    // The line runs out behind it.
    m.add(CORD, tube([[-0.38, 0.02, 0], [-0.8, 0.07, 0.03], [-1.3, -0.03, -0.05], [-1.9, 0.06, 0.04], [-2.6, 0, 0]], 0.011, 40));
  },
  torpedo(m) {
    m.add("steel", latheX([[-0.46, 0.001], [-0.44, 0.04], [-0.3, 0.095], [-0.16, 0.115], [0.24, 0.115], [0.24, 0.001]], 22));
    m.add(COPPER, latheX([[0.23, 0.116], [0.34, 0.108], [0.42, 0.08], [0.46, 0.001]], 22));
    for (let k = 0; k < 4; k++) m.add("dark", block(0.14, 0.1, 0.012).translate(-0.36, 0.09, 0).rotateX((k * Math.PI) / 2));
    for (let k = 0; k < 3; k++) m.add(COPPER, block(0.03, 0.09, 0.05).rotateY(0.6).translate(-0.47, 0.05, 0).rotateX((k * 2 * Math.PI) / 3));
  },
  mine(m) {
    m.add("dark", new THREE.SphereGeometry(0.16, 22, 16));
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.58, 0.58, 0.58], [-0.58, 0.58, 0.58], [0.58, 0.58, -0.58], [-0.58, 0.58, -0.58]]) m.add("steel", new THREE.SphereGeometry(0.026, 8, 6), { at: [x * 0.175, y * 0.175, z * 0.175] });
  },
  clod(m) {
    m.add(EARTH, lump(0.07, 8));
  },
});
/** What is shot, looking along x at its usual size, painted once and shared: do not change it. @param {ShotKind} kind */
export function shotGeometry(kind) {
  let g = drawnShots.get(kind);
  if (!g) {
    const m = new Maker();
    DRAWN[kind](m);
    drawnShots.set(kind, (g = new PaintedKit().addKit(m.kit, new THREE.Matrix4()).build()));
  }
  return g;
}
/** @type {Map<ShotKind, THREE.BufferGeometry>} */
const drawnShots = new Map();
/** An uneven stone. @param {number} r @param {number} salt */
function lump(r, salt) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    // Corners that meet are moved alike.
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const f = 1 + 0.16 * Math.sin((x * 31 + y * 47 + z * 23) / r + salt);
    p.setXYZ(i, x * f, y * f, z * f);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Something in the air, or lying where it came down.
 * @typedef {{ kind: ShotKind, mesh: THREE.Mesh, way: THREE.Vector3, size: number, age: number, lies: number, hops: number, fuse?: number, thrust: number, flame?: { mesh: THREE.Mesh, glow: THREE.Sprite, r: number, s: number }, spin: number, line?: number }} Shot
 */

const AHEAD = new THREE.Vector3(1, 0, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const some = (/** @type {number} */ s) => (Math.random() - 0.5) * s;

export class Shots {
  /**
   * @param {THREE.Material} material what vehicles are painted with @param {THREE.Material} flame @param {Puffs} puffs
   * @param {((x: number, z: number) => number) | null} ground how high the ground or the sea is; null in space, where nothing falls @param {() => boolean} [wet] whether it is the sea
   * @param {{ on: () => boolean, bubbles: Puffs } | null} [under] whether all of it is under water, and what rises there
   */
  constructor(material, flame, puffs, ground, wet = () => false, under = null) {
    this.under = under;
    this.material = material;
    this.flame = flame;
    this.puffs = puffs;
    this.ground = ground;
    this.wet = wet;
    this.group = new THREE.Group();
    /** @type {Shot[]} */
    this.list = [];
    /** Bursts of light and burnt ground, fading. @type {{ o: THREE.Sprite | THREE.Mesh, left: number, life: number, r: number }[]} */
    this.marks = [];
    /** @type {Map<string, THREE.BufferGeometry>} */
    this.made = new Map();
    this.disc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
    /** Told of each thing that strikes, for its sound. @type {(kind: ShotKind, wet: boolean) => void} */
    this.onHit = () => {};
  }

  /** @param {ShotKind} kind @param {((c: import("./finish.js").Coat) => import("./finish.js").Coat) | undefined} coat @param {string} key */
  geometryOf(kind, coat, key) {
    const name = kind === "rocket" ? `${kind}/${key}` : kind;
    let g = this.made.get(name);
    if (!g) {
      const m = new Maker();
      DRAWN[kind](m);
      g = new PaintedKit().addKit(m.kit, new THREE.Matrix4(), coat).build();
      this.made.set(name, g);
    }
    return g;
  }

  /** Something new in the air. @param {ShotKind} kind @param {THREE.Vector3} at @param {THREE.Vector3} way @param {number} size @param {THREE.BufferGeometry} geometry */
  add(kind, at, way, size, geometry) {
    if (this.list.length >= MOST) this.drop(/** @type {Shot} */ (this.list.shift()));
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.castShadow = kind !== "bullet";
    mesh.position.copy(at);
    mesh.scale.setScalar(size);
    /** @type {Shot} */
    const s = { kind, mesh, way: way.clone(), size, age: 0, lies: 0, hops: 0, thrust: 55, spin: 4 + Math.random() * 5 };
    if (kind === "rocket") {
      const flame = new THREE.Mesh(flameGeometry, this.flame);
      const glow = glowSprite(0xffb060);
      const tail = new THREE.Group().add(flame, glow);
      tail.position.x = -0.28;
      mesh.add(tail);
      s.flame = { mesh: flame, glow, r: 0.045, s: size };
    }
    this.group.add(mesh);
    if (kind === "harpoon") s.line = 0;
    this.list.push(s);
    this.aim(s, 0);
    return s;
  }

  /**
   * A weapon lets go, now or once its arm has swung.
   * @param {Shown} s @param {Arm} arm @param {number} turn which of its mouths, if they take turns @param {THREE.Vector3} carried how fast the vehicle goes
   * @param {(c: import("./finish.js").Coat) => import("./finish.js").Coat} coat @param {string} key of its paint
   */
  loose(s, arm, turn, carried, coat, key) {
    const mouths = s.muzzles;
    if (!mouths.length || !arm.shot) return;
    const size = s.piece.size[0];
    const geometry = this.geometryOf(arm.shot, coat, key);
    for (const g of s.copies) {
      for (const m of arm.turns ? [mouths[turn % mouths.length]] : mouths) {
        const at = v1.set(...m.at).applyMatrix4(g.matrixWorld);
        const way = v2.set(...m.way).transformDirection(g.matrixWorld);
        if (arm.flash) this.muzzle(at, way, arm.flash * size, carried);
        if (this.under?.on()) this.rise(at, 0.5 * size, 12);
        const loose = arm.shot === "bullet" ? 0.025 : 0.008;
        way.x += some(loose);
        way.y += some(loose);
        way.z += some(loose);
        Object.assign(this.add(arm.shot, at, way.multiplyScalar(arm.pace).add(carried), size, geometry), { fuse: arm.fuse, thrust: arm.thrust ?? 55 });
      }
    }
  }

  /** Fire and smoke at a gun's mouth. @param {THREE.Vector3} at @param {THREE.Vector3} way @param {number} big @param {THREE.Vector3} carried */
  muzzle(at, way, big, carried) {
    this.light(at, 0.9 * big, 0.07, 0xffc070);
    for (let n = 0; n < Math.ceil(7 * big); n++) {
      const out = (2 + 5 * Math.random()) * big;
      this.puffs.puff(at, [carried.x + way.x * out + some(1.2 * big), way.y * out + 0.5 + some(0.8), carried.z + way.z * out + some(1.2 * big)], { life: 0.5 + 0.7 * big * Math.random(), size: 0.18 * big, grow: 1.5 * big, tint: [0.78, 0.76, 0.73], thick: 0.55 });
    }
  }
  /** @param {THREE.Vector3} at @param {number} r @param {number} life @param {number} colour */
  light(at, r, life, colour) {
    const o = glowSprite(colour);
    o.position.copy(at);
    // Not cut off where it meets the ground.
    o.material.depthTest = false;
    o.renderOrder = 7;
    this.group.add(o);
    this.marks.push({ o, left: life, life, r });
  }

  /** Pointed the way it flies, or tumbling. @param {Shot} s @param {number} dt */
  aim(s, dt) {
    if (["stone", "ball", "clod"].includes(s.kind)) s.mesh.rotateOnAxis(v1.set(0.3, 0.2, 1).normalize(), -s.spin * dt);
    else if (s.kind === "mine") s.mesh.rotateOnAxis(v1.set(0.4, 1, 0.2).normalize(), 0.8 * dt);
    else if (s.kind === "bomb") {
      // Let go level, and its fins bring its nose down.
      if (s.age === 0) s.mesh.quaternion.setFromUnitVectors(AHEAD, v1.set(s.way.x || 1e-3, 0, s.way.z).normalize());
      s.mesh.quaternion.slerp(q1.setFromUnitVectors(AHEAD, v1.copy(s.way).normalize()), 1 - Math.exp(-3 * dt));
    } else s.mesh.quaternion.setFromUnitVectors(AHEAD, v1.copy(s.way).normalize());
  }

  /** @param {number} dt */
  step(dt) {
    for (const s of this.list) {
      s.age += dt;
      if (s.lies) {
        s.lies -= dt;
        // It sinks away at the last.
        if (s.lies < 0.6) s.mesh.position.y -= dt * 0.4 * s.size;
        if (s.lies <= 0) s.lies = -1;
        continue;
      }
      const w = WAYS[s.kind];
      if (this.ground) s.way.y -= w.falls * dt;
      // Water stops whatever does not drive itself.
      if (this.under?.on()) {
        if (s.kind === "torpedo") {
          const pace = s.way.length();
          s.way.setLength(Math.min(pace + s.thrust * dt, 34));
          s.way.y *= Math.exp(-0.8 * dt);
          this.under.bubbles.puff(v2.copy(s.mesh.position).addScaledVector(s.way, (-0.5 * s.size) / Math.max(1, pace)), [some(0.4), 0.5 + 0.4 * Math.random(), some(0.4)], { life: 1.6, size: 0.05 + 0.09 * Math.random(), grow: 0.05, tint: [0.8, 0.95, 0.95], thick: 0.8 });
        } else s.way.multiplyScalar(Math.exp(-(s.kind === "mine" ? 1.1 : 0.75) * dt));
      }
      if (s.kind === "rocket") {
        const pace = s.way.length();
        s.way.setLength(Math.max(pace, Math.min(pace + s.thrust * dt, 95)));
        burn(/** @type {any} */ (s.flame), 0.9);
// A few along the way gone since the last, so the trail has no gaps.
        for (let k = 0; k < 3; k++) this.puffs.puff(v2.copy(s.mesh.position).addScaledVector(s.way, (-0.3 * s.size) / Math.max(1, pace) - (dt * k) / 3), [some(0.3), some(0.3), some(0.3)], { life: 0.75, size: 0.2 * s.size, grow: 0.7 * s.size, tint: [0.8, 0.79, 0.77], thick: 0.26 });
      }
      s.mesh.position.addScaledVector(s.way, dt);
      this.aim(s, dt);
      const { x, y, z } = s.mesh.position;
      if (!this.ground) {
        if (s.age < (s.fuse ?? 1)) continue;
        if (w.ends === "blast") {
          this.onHit(s.kind, false);
          this.burst(s.mesh.position, (s.kind === "shell" ? 0.6 : 1) * s.size);
        }
        s.lies = -1;
        continue;
      }
      const floor = this.ground(x, z);
      const r = s.kind === "stone" ? 0.11 : s.kind === "ball" ? 0.1 : s.kind === "clod" ? 0.04 : 0;
      if (y > floor + r * s.size) {
        if (s.kind === "torpedo" && s.age > (s.fuse ?? 6)) {
          this.onHit(s.kind, true);
          this.plume(s.mesh.position, s.size);
          s.lies = -1;
        } else if (s.age > 14) s.lies = -1;
        continue;
      }
      s.mesh.position.y = floor + r * s.size;
      this.strike(s, w);
    }
    for (const s of this.list) if (s.lies < 0) this.drop(s);
    this.list = this.list.filter((s) => s.lies >= 0);
    for (const m of this.marks) {
      m.left -= dt;
      const u = Math.max(0, m.left / m.life);
      const material = /** @type {THREE.SpriteMaterial | THREE.MeshBasicMaterial} */ (m.o.material);
      if (m.o instanceof THREE.Sprite) {
        m.o.scale.setScalar(m.r * (2.4 - u));
        material.opacity = u;
      } else material.opacity = 0.8 * Math.min(1, u * 3);
      if (m.left > 0) continue;
      m.o.removeFromParent();
      material.dispose();
    }
    this.marks = this.marks.filter((m) => m.left > 0);
  }

  /** It has come down. @param {Shot} s @param {{ ends: string, bounce?: number }} w */
  strike(s, w) {
    const at = s.mesh.position;
    const wet = this.wet();
    const under = !!this.under?.on();
    if (!s.hops && s.kind !== "clod") this.onHit(s.kind, wet || under);
    if (under && w.ends === "blast") {
      this.plume(at, (s.kind === "mine" ? 1.35 : 1.15) * s.size);
      s.lies = -1;
    } else if (wet) {
      if (s.kind !== "clod") this.splash(at, w.ends === "blast" ? (s.kind === "bomb" ? 2.6 : 1.7) * s.size : s.kind === "bullet" ? 0.25 : s.kind === "arrow" ? 0.35 : 0.8 * s.size);
      s.lies = -1;
    } else if (w.ends === "blast") {
      this.blast(at, (s.kind === "bomb" ? 1.7 : s.kind === "rocket" ? 1.15 : 1) * s.size);
      s.lies = -1;
    } else if (w.ends === "kick") {
      this.earth(at, 0.42, 3);
      s.lies = -1;
    } else if (w.ends === "stick") {
      // Its point goes in, and the rest stands out the way it came.
      // Never so flat that it only lies there.
      v1.copy(s.way).setY(0).normalize();
      v1.setY(-Math.max(0.7, -s.way.y / Math.max(1, Math.hypot(s.way.x, s.way.z)))).normalize();
      s.mesh.quaternion.setFromUnitVectors(AHEAD, v1);
      at.addScaledVector(v1, -0.33 * s.size);
      this.earth(v2.copy(at), 0.2, 3);
      s.lies = LIES;
    } else {
      const hard = -s.way.y;
      if (s.kind !== "clod") this.earth(at, 0.3 + 0.05 * Math.min(8, hard), 5);
      s.hops++;
      s.way.set(s.way.x * 0.6, hard * (w.bounce ?? 0), s.way.z * 0.6);
      s.spin *= 0.7;
      if (hard < 2 || s.hops > 4) s.lies = s.kind === "clod" ? 1 + Math.random() : LIES;
    }
  }

  /** Dust and earth thrown up. @param {THREE.Vector3} at @param {number} big @param {number} n */
  earth(at, big, n) {
    for (let k = 0; k < n; k++) this.puffs.puff(at, [some(2.6 * big), (1 + 2 * Math.random()) * big, some(2.6 * big)], { life: 0.7 + 0.5 * big, size: 0.4 * big, grow: 2.2 * big, tint: [0.5, 0.41, 0.29], thick: 0.5 });
  }
  /** @param {THREE.Vector3} at @param {number} big */
  splash(at, big) {
    for (let k = 0; k < Math.ceil(5 + 9 * big); k++) {
      const up = k % 2 ? 1 : 0.35;
      this.puffs.puff(at, [some(3.4 * big * (1.3 - up)), (1.5 + 3.2 * Math.random()) * big * up, some(3.4 * big * (1.3 - up))], { life: 0.6 + 0.6 * big, size: 0.3 * big, grow: 1.1 * big, tint: [0.93, 0.97, 0.98], thick: 0.65 });
    }
  }
  /** @param {THREE.Vector3} at @param {number} big */
  blast(at, big) {
    // A wink of light, a ball of fire, and the smoke it turns into.
    this.light(v2.copy(at).setY(at.y + 0.3 * big), 0.85 * big, 0.07, 0xffd9a0);
    v2.copy(at).setY(at.y + 0.25 * big);
    for (let k = 0; k < 16; k++) this.puffs.puff(v2, [some(3.4 * big), (0.3 + 1.2 * Math.random()) * big, some(3.4 * big)], { life: 1.7 + 1.2 * Math.random(), size: 0.7 * big, grow: 1.9 * big, tint: k % 2 ? [0.1, 0.09, 0.085] : [0.2, 0.175, 0.15], thick: 0.8 });
    for (let k = 0; k < 16; k++) this.puffs.puff(v2, [some(5 * big), (0.2 + 2.2 * Math.random()) * big, some(5 * big)], { life: 0.3 + 0.3 * Math.random(), size: 0.55 * big, grow: 0.9 * big, tint: k % 3 ? [1.5, 0.36, 0.035] : [2.4, 1.25, 0.25], thick: 1 });
    this.earth(at, 0.9 * big, 6);
    const clod = this.geometryOf("clod", undefined, "");
    for (let k = 0; k < 7; k++) this.add("clod", v1.copy(at).setY(at.y + 0.1), v2.set(some(7), 3 + 4 * Math.random(), some(7)).multiplyScalar(Math.sqrt(big)), big * (0.35 + 0.5 * Math.random()), clod);
    const o = new THREE.Mesh(this.disc, new THREE.MeshBasicMaterial({ color: 0x1c1610, map: glowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    o.position.set(at.x, 0.012, at.z);
    o.scale.set(1.35 * big, 1, 1.1 * big);
    o.rotation.y = Math.random() * 6;
    this.group.add(o);
    this.marks.push({ o, left: 9, life: 9, r: 0 });
  }

  /** Bubbles let go all at once. @param {THREE.Vector3} at @param {number} big @param {number} n */
  rise(at, big, n) {
    for (let k = 0; k < n; k++) this.under?.bubbles.puff(v2.set(at.x + some(big), at.y + some(big), at.z + some(big)), [some(1.6 * big), (0.9 + 1.5 * Math.random()) * (0.6 + 0.5 * big), some(1.6 * big)], { life: 1.6 + 1.6 * Math.random(), size: (0.05 + 0.16 * Math.random() ** 2) * (0.5 + 0.6 * big), grow: 0.08 * big, tint: [0.82, 0.96, 0.96], thick: 0.85 });
  }
  /** Something bursts under water: a wink of light, a ball of gas that falls in on itself, silt, and the bubbles of it. @param {THREE.Vector3} at @param {number} big */
  plume(at, big) {
    this.light(v2.copy(at), 1.3 * big, 0.16, 0xd8fff0);
    for (let k = 0; k < 12; k++) this.puffs.puff(at, [some(5 * big), some(5 * big), some(5 * big)], { life: 0.35 + 0.25 * Math.random(), size: 1.1 * big, grow: 1.3 * big, tint: [0.75, 1.05, 1.0], thick: 0.5 });
    for (let k = 0; k < 12; k++) this.puffs.puff(at, [some(3 * big), 0.2 + 0.5 * Math.random(), some(3 * big)], { life: 2.6 + 1.4 * Math.random(), size: 0.8 * big, grow: 1.6 * big, tint: [0.34, 0.36, 0.3], thick: 0.4 });
    this.rise(at, 1.6 * big, 70);
  }

  /** Where there is no ground: fire flung out every way, and sparks. @param {THREE.Vector3} at @param {number} big */
  burst(at, big) {
    this.light(at, 0.8 * big, 0.08, 0xffd9a0);
    for (let k = 0; k < 30; k++) {
      const spark = k % 3 === 0;
      v2.set(some(1), some(1), some(1)).normalize().multiplyScalar((spark ? 4.5 : 1.7) * big * (0.5 + 0.7 * Math.random()));
      this.puffs.puff(at, [v2.x, v2.y, v2.z], spark ? { life: 0.6 + 0.3 * Math.random(), size: 0.1 * big, grow: -0.05 * big, tint: [2.6, 1.5, 0.4], thick: 1 } : { life: 0.35 + 0.35 * Math.random(), size: 0.4 * big, grow: 0.8 * big, tint: k % 2 ? [1.5, 0.4, 0.05] : [2.4, 1.2, 0.25], thick: 0.95 });
    }
  }

  /** @param {Shot} s */
  drop(s) {
    s.mesh.removeFromParent();
    s.flame?.glow.material.dispose();
  }
  clear() {
    for (const s of this.list) this.drop(s);
    for (const m of this.marks) {
      m.o.removeFromParent();
      /** @type {THREE.Material} */ (m.o.material).dispose();
    }
    this.list = [];
    this.marks = [];
  }
}

/** How far a stone thrower's arm has gone over, 0..1, so long after it was let go; then it is wound back. @param {number} t @param {number} wait @param {number} again */
export const armAt = (t, wait, again) => (t < wait ? (t / wait) ** 2 : 1 - Math.max(0, Math.min(1, (t - wait - 0.25) / (again - wait - 0.45))));
/** How far a gun is thrown back, 0..1. @param {number} t */
export const kickAt = (t) => (t < 0.05 ? t / 0.05 : Math.max(0, 1 - (t - 0.05) / 0.5) ** 2);

const BEAM_VERTEX = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vAlong;
void main() { vAlong = position.x; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const BEAM_FRAGMENT = /* glsl */ `
uniform vec3 uColour; uniform float uPower; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vAlong;
void main() {
  // Hot down the middle, the ship's own light about it, thinning far off.
  float d = abs(dot(normalize(vN), normalize(vV)));
  float core = smoothstep(0.72, 0.95, d);
  float a = (0.75 * pow(d, 2.5) + core) * uPower * (1.0 - smoothstep(0.35, 1.0, vAlong)) * (0.88 + 0.12 * sin(uTime * 70.0 - vAlong * 160.0));
  gl_FragColor = vec4(mix(uColour, vec3(1.0), core * 0.85) * a, a);
}`;
const REACH = 40;
/** A beam along x from the origin, one unit long. */
const beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true).translate(0, -0.5, 0).rotateZ(Math.PI / 2);

/** @typedef {{ fired: number, loosed: boolean, turn: number, whirl: number, round: number, beams: THREE.Mesh[] }} Firing */

/**
 * The weapons of whatever is being tried out: which are ready, how their bits move as they go off, and their shots.
 * Weapons are told by kind (`arms`); where each lets go is drawn into it (`Maker.muzzle`).
 */
export class Battery {
  /** @param {Readonly<Record<string, Arm>>} arms @param {Shots} shots */
  constructor(arms, shots) {
    this.arms = arms;
    this.shots = shots;
    /** @type {WeakMap<Shown, Firing>} */
    this.firing = new WeakMap();
    this.time = { value: 0 };
    this.colour = { value: new THREE.Color() };
  }

  /** Every weapon that is ready goes off. @param {Iterable<Shown>} shown @returns {string[]} the kinds that did */
  fire(shown) {
    /** @type {string[]} */
    const out = [];
    for (const s of shown) {
      const arm = this.arms[s.piece.kind];
      const f = this.firing.get(s);
      if (!arm || (f && f.fired < arm.again)) continue;
      this.firing.set(s, { whirl: 0, round: 0, beams: [], ...f, fired: 0, loosed: false, turn: (f?.turn ?? -1) + 1 });
      out.push(s.piece.kind);
    }
    return out;
  }

  /**
   * Arms swing over, guns are thrown back, barrels go round, and what they threw flies on. What they are on must be in its place.
   * @param {number} dt @param {Iterable<Shown>} shown @param {THREE.Vector3} carried how fast it goes
   * @param {(p: import("../../core/build/pieces.js").Piece) => (c: import("./finish.js").Coat) => import("./finish.js").Coat} coatOf
   */
  step(dt, shown, carried, coatOf) {
    this.time.value += dt;
    for (const s of shown) {
      const arm = this.arms[s.piece.kind];
      const f = this.firing.get(s);
      if (!arm || !f) continue;
      f.fired += dt;
      if (!f.loosed && f.fired >= (arm.wait ?? 0)) {
        f.loosed = true;
        this.shots.loose(s, arm, f.turn, carried, coatOf(s.piece), s.shape);
      }
      if (!arm.shot) this.burnOn(s, f, arm);
      for (const m of s.moving) {
        const { how, axis, at, rate } = m.move;
        if (how === "whirl") {
          // Up to speed at once, and a while running down.
          f.whirl = f.fired < arm.again * 2 ? 1 : f.whirl * Math.exp(-2.2 * dt);
          f.round += rate * f.whirl * dt;
          for (const o of m.meshes) o.quaternion.setFromAxisAngle(v1.set(...axis), f.round);
        } else if (how === "kick") for (const o of m.meshes) o.position.set(at[0] - rate * kickAt(f.fired), at[1], at[2]);
        else if (how === "throw" || how === "load") {
          for (const o of m.meshes) {
            o.quaternion.setFromAxisAngle(v1.set(...axis), rate * armAt(f.fired, arm.wait ?? 0, arm.again));
            if (how === "load") o.visible = !f.loosed || f.fired > arm.again - 0.15;
          }
        }
      }
    }
    this.shots.step(dt);
  }

  /** A beam from each mouth, dying away once it is let go. @param {Shown} s @param {Firing} f @param {Arm} arm */
  burnOn(s, f, arm) {
    if (!f.beams.length) {
      for (const g of s.copies) {
        for (const m of s.muzzles) {
          const material = new THREE.ShaderMaterial({ uniforms: { uColour: this.colour, uPower: { value: 0 }, uTime: this.time }, vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
          const o = new THREE.Mesh(beamGeometry, material);
          o.position.set(...m.at);
          o.quaternion.setFromUnitVectors(AHEAD, v1.set(...m.way).normalize());
          o.scale.set(REACH, 0.055, 0.055);
          o.frustumCulled = false;
          o.renderOrder = 6;
          g.add(o);
          f.beams.push(o);
        }
      }
    }
    const power = Math.max(0, 1 - Math.max(0, f.fired - arm.again) / 0.12);
    for (const o of f.beams) {
      o.visible = power > 0;
      /** @type {THREE.ShaderMaterial} */ (o.material).uniforms.uPower.value = power;
    }
  }

  /** Everything back as it was, and nothing in the air. @param {Iterable<Shown>} shown */
  rest(shown) {
    this.shots.clear();
    for (const s of shown) {
      const f = this.firing.get(s);
      if (!f) continue;
      for (const o of f.beams) {
        o.removeFromParent();
        /** @type {THREE.Material} */ (o.material).dispose();
      }
      this.firing.delete(s);
      for (const m of s.moving) {
        for (const o of m.meshes) {
          o.position.set(...m.move.at);
          o.quaternion.identity();
          o.visible = true;
        }
      }
    }
  }
}
