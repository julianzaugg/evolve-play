// @ts-check
// Everything that burns, bursts, smokes or shakes over a world while the ship is there: the tools at work and
// where they strike, shots and what they leave, asteroids, ice comets, volcanoes and cities on fire. It is told
// what happens and reads the stage; it never changes it. As with the ship, most of it is sized by how far the
// view is from the ground, so it reads the same from low and high; craters and mountains have their own size.
//
// Space: the planet frame (world units, the planet's centre at the origin).

import * as THREE from "three";
import { beside, tangentAt } from "../../../core/space/sphere-walk.js";
import { CITY_RADIUS } from "../../../core/stages/space-surface.js";
import { G } from "../../../core/genome.js";
import { BLOWS, beamWidth } from "../../../core/stages/space-tools.js";
import { markOf } from "../../../core/stages/space-upheavals.js";
import { finishMaterial, PaintedKit } from "../../build/finish.js";
import { shotGeometry } from "../../build/shots.js";
import { glowTexture } from "../ship-mesh.js";
import { BEAMS, Beam } from "./beam.js";
import { HotSpots } from "./hot-spots.js";
import { Motes } from "./motes.js";
import { Shocks } from "./shocks.js";

/** @typedef {import("../../../core/stages/space.js").SpaceStage} SpaceStage */
/** @typedef {import("../../../core/stages/space-surface.js").Shot} Shot */
/** @typedef {import("./shocks.js").GroundRadius} GroundRadius */
/** The ships as they are drawn. @typedef {{ ship: import("../ship-mesh.js").ShipMesh, craft: ReadonlyMap<number, import("../ship-mesh.js").ShipMesh> }} Ships */

const SMOKE = 0x57504c;
const SOOT = 0x2b2624;
const FLASHES = 14;
const SHOTS = 48;
const RAYS = 8;
const COMETS = 5;
/** Seconds a world takes to come apart once a Planet Buster has struck. */
export const BREAKS_IN = 4.6;

/** Which weapons of a ship each thing in the air comes from. */
const FROM = Object.freeze({ gun: ["repeater", "cannon", "turret"], ray: ["lance", "stinger"], missile: ["rack"], bomb: ["bay"], buster: ["bay"], asteroid: [] });

/** Faster than this through air, world units a second, a falling animal trails fire. */
const GLOWS = 105;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const c1 = new THREE.Color();
const turned = new THREE.Quaternion();

/**
 * How long an animal is drawn. Read from a ship they are far larger than life, the small ones most, and more the higher up.
 * @param {number} length its own @param {number} dist of the view
 */
export const drawnLength = (length, dist) => Math.min(34, 2 + dist / 26) * (0.6 + 0.8 * Math.sqrt(length));

/** @param {THREE.Vector3} out @param {ArrayLike<number>} a */
const up3 = (out, a) => out.set(a[0], a[1], a[2]);
/** @param {number} colour */
const glow = (colour) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.renderOrder = 7;
  s.visible = false;
  return s;
};

/** A lump of rock, one unit across. @param {number} detail */
function boulder(detail) {
  const g = new THREE.IcosahedronGeometry(0.5, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    v1.fromBufferAttribute(p, i);
    const n = Math.sin(v1.x * 9 + 1) * Math.sin(v1.y * 8 + 2) * Math.sin(v1.z * 10) + 0.5 * Math.sin(v1.x * 19 + v1.z * 13);
    v1.multiplyScalar(1 + 0.17 * n);
    p.setXYZ(i, v1.x, v1.y, v1.z);
  }
  g.computeVertexNormals();
  return g;
}

export class ShipFx {
  constructor() {
    this.group = new THREE.Group();
    this.motes = new Motes();
    this.shocks = new Shocks();
    this.spots = new HotSpots();
    this.beam = new Beam();
    this.footGlow = glow(0xffffff);
    this.lensGlow = glow(0xffffff);
    this.group.add(this.motes.mesh, this.shocks.group, this.beam.group, this.footGlow, this.lensGlow);
    this.flashes = Array.from({ length: FLASHES }, () => ({ sprite: glow(0xffffff), t: 1, seconds: 1, size: 1 }));
    this.nextFlash = 0;
    this.group.add(...this.flashes.map((f) => f.sprite));

    // Laser light, for raiders' lances.
    this.raySkin = new THREE.MeshBasicMaterial({ color: 0xff3a72, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const rayShape = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, true).translate(0, 0.5, 0);
    this.rays = Array.from({ length: RAYS }, () => {
      const mesh = new THREE.Mesh(rayShape, this.raySkin);
      const halo = glow(0xff4a86);
      mesh.renderOrder = 7;
      this.group.add(mesh, halo);
      return { mesh, halo };
    });
    /** Where each shot left the barrel, and what it is. @type {WeakMap<Shot, { at: THREE.Vector3 | null, ship: import("../ship-mesh.js").ShipMesh | null, as: "bullet" | "shell" }>} */
    this.left = new WeakMap();
    // A missile: a pale body, a red nose, four fins. Nose along Y.
    const kit = new PaintedKit();
    const coat = (/** @type {number} */ c) => ({ main: new THREE.Color(c), second: new THREE.Color(c), finish: 0 });
    kit.add(new THREE.CylinderGeometry(0.13, 0.15, 0.7, 12), coat(0xf0ebe0));
    kit.add(new THREE.ConeGeometry(0.13, 0.32, 12).translate(0, 0.51, 0), coat(0xe2452f));
    for (let k = 0; k < 4; k++) kit.add(new THREE.BoxGeometry(0.24, 0.24, 0.03).translate(0.2, -0.28, 0).rotateY((k * Math.PI) / 2), coat(0xe2452f));
    const missile = kit.build();
    const paint = finishMaterial();
    this.rounds = Array.from({ length: SHOTS }, () => {
      const mesh = new THREE.Mesh(shotGeometry("bullet"), paint);
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    });
    const clay = new THREE.MeshStandardMaterial({ color: 0x6d5f57, roughness: 1, emissive: 0xff4a10, emissiveIntensity: 0.25 });
    const ice = new THREE.MeshStandardMaterial({ color: 0xdff4ff, roughness: 0.3, emissive: 0x3a6f8c });
    const round = boulder(3);
    const pool = (/** @type {number} */ n, /** @type {THREE.BufferGeometry} */ g, /** @type {THREE.Material} */ m) =>
      Array.from({ length: n }, () => {
        const mesh = new THREE.Mesh(g, m);
        mesh.visible = false;
        this.group.add(mesh);
        return mesh;
      });
    /** @type {Record<"missile" | "bomb" | "asteroid" | "buster", THREE.Mesh[]>} */
    // The Planet Buster: a dark ball in a cage of red-hot bands, with a spike to go in first. Down along Y.
    const cage = new PaintedKit();
    cage.add(new THREE.SphereGeometry(0.36, 24, 18), coat(0x23262d));
    for (const y of [-0.2, 0, 0.2]) cage.add(new THREE.TorusGeometry(Math.sqrt(0.36 ** 2 - y * y) + 0.02, 0.035, 8, 30).rotateX(Math.PI / 2).translate(0, y, 0), coat(0xff4a1c));
    cage.add(new THREE.ConeGeometry(0.13, 0.4, 14).translate(0, 0.52, 0), coat(0xc9ccd2));
    for (let k = 0; k < 3; k++) cage.add(new THREE.BoxGeometry(0.3, 0.3, 0.05).translate(0.3, -0.36, 0).rotateY((k * Math.PI * 2) / 3), coat(0x4b505b));
    this.bodies = { missile: pool(24, missile, paint), bomb: pool(6, shotGeometry("bomb"), paint), asteroid: pool(3, round, clay), buster: pool(1, cage.build(), paint) };
    this.comets = pool(COMETS, boulder(2), ice).map((mesh, k) => ({ mesh, t: -k * 0.2, to: new THREE.Vector3(), from: new THREE.Vector3() }));
    /** Where a tool is about to strike, or is working. */
    this.wait = { puff: 0, pulse: 0 };
    /** A world coming apart: where it was struck, and seconds since. @type {{ dir: number[], t: number } | null} */
    this.breaking = null;
    /** How hard the view shakes now, world units. */
    this.shake = 0;
    this.time = 0;
    /** What everything is sized by: the view's distance, the ground as drawn, its colour. @type {{ dist: number, groundRadius: GroundRadius, radius: number, soil: number }} */
    this.now = { dist: 300, groundRadius: () => 1, radius: 1, soil: 0x8a7a60 };
  }

  /** Whether something that happens so many times a second happens in this frame, perhaps more than once. @param {number} rate @param {number} dt */
  times(rate, dt) {
    const n = rate * dt;
    return Math.floor(n) + (this.motes.rng.next() < n % 1 ? 1 : 0);
  }

  /** The ground at a place, as drawn. @param {ArrayLike<number>} dir @param {number} [above] @param {THREE.Vector3} [out] */
  onGround(dir, above = 0, out = new THREE.Vector3()) {
    return up3(out, dir).multiplyScalar(this.now.groundRadius(dir[0], dir[1], dir[2]) + above);
  }

  // --- Single things -------------------------------------------------------------------------------------

  /** @param {THREE.Vector3} at @param {number} size @param {number} seconds @param {number} colour */
  flash(at, size, seconds, colour) {
    const f = this.flashes[this.nextFlash++ % FLASHES];
    Object.assign(f, { t: 0, seconds, size });
    f.sprite.position.copy(at);
    f.sprite.material.color.setHex(colour);
  }

  /** @param {THREE.Vector3} at @param {number} s size @param {THREE.Vector3} v @param {number} [life] */
  fire(at, s, v, life = 0.7) {
    const { motes: m } = this;
    m.add({ at, v, life: life * m.range(0.7, 1.3), from: s * 0.45, to: s * m.range(0.9, 1.5), colour: 0xffc04a, turns: 0xc8260a, alpha: 0.85, glow: 0.92, drag: 1.8, fall: -s * 0.5 });
  }

  /** @param {THREE.Vector3} at @param {number} s @param {THREE.Vector3} v @param {number} [life] @param {number} [colour] @param {number} [alpha] */
  smoke(at, s, v, life = 2.4, colour = SMOKE, alpha = 0.62) {
    const { motes: m } = this;
    m.add({ at, v, life: life * m.range(0.7, 1.3), from: s * 0.5, to: s * m.range(1.5, 2.4), colour, alpha, drag: 1.1, fall: -s * 0.22 });
  }

  /** @param {THREE.Vector3} at @param {number} s @param {THREE.Vector3} v @param {number} [colour] @param {number} [life] */
  spark(at, s, v, colour = 0xffd27a, life = 0.9) {
    const { motes: m } = this;
    m.add({ at, v, life: life * m.range(0.5, 1.2), from: s * 0.09, to: s * 0.03, colour, turns: 0xff5a1a, glow: 1, drag: 0.4, fall: s * 2.2, drawn: 0.05 });
  }

  /**
   * Something blows up.
   * @param {ArrayLike<number>} dir @param {number} height above the ground @param {number} size world units, about the fireball's
   * @param {"small" | "big" | "vast"} how
   */
  explode(dir, height, size, how) {
    const { motes: m } = this;
    const at = this.onGround(dir, height + size * 0.08);
    const up = up3(new THREE.Vector3(), dir);
    const n = how === "small" ? 1 : how === "big" ? 2.4 : 6;
    const low = height < size;
    this.flash(at, size * (how === "vast" ? 5 : 3.4), how === "vast" ? 0.7 : 0.3, 0xfff0c8);
    for (let k = 0; k < 7 * n; k++) this.fire(at, size * m.range(0.5, 0.95), m.outward(up, size * m.range(0.4, 2.1), m.range(0.05, 0.9)), how === "vast" ? 1.4 : 0.75);
    for (let k = 0; k < 5 * n; k++) this.smoke(v1.copy(at).addScaledVector(up, size * 0.15), size * m.range(0.6, 1), m.outward(up, size * m.range(0.3, 1.2), m.range(0.3, 1)), how === "vast" ? 5 : 2.2, k % 3 ? SMOKE : SOOT);
    for (let k = 0; k < 9 * n; k++) this.spark(at, size, m.outward(up, size * m.range(1.5, 3.8), m.range(0.1, 0.95)));
    if (low) {
      this.shocks.throwRocks(at, Math.round(how === "small" ? 3 : how === "big" ? 16 : 70), size * 2.1, size * (how === "vast" ? 0.13 : 0.11), this.now.soil, size * 2.4);
      this.spots.heat(dir, size * (how === "small" ? 0.45 : 0.8), how === "small" ? 2.5 : 9, this.now.radius);
      // Dust driven out along the ground.
      if (how !== "small") for (let k = 0; k < 14 * n; k++) this.smoke(at, size * m.range(0.5, 0.8), m.outward(up, size * m.range(1.6, 3), 0.06), how === "vast" ? 3.6 : 1.8, this.now.soil, 0.5);
    }
    if (how !== "small") {
      this.shocks.ring(dir, size * (how === "vast" ? 4.6 : 3.2), how === "vast" ? 1.6 : 0.75, 0xffb060, low);
      if (how === "vast") this.shocks.ring(dir, size * 6.5, 2.6, 0xffe2b8);
    }
    this.jolt(size * (how === "small" ? 0.012 : how === "big" ? 0.05 : 0.16));
  }

  /** Shake the view. @param {number} much world units */
  jolt(much) {
    this.shake = Math.min(this.now.dist * 0.05, Math.max(this.shake, much));
  }

  /** @param {{ type: string } & Record<string, any>} v something that happened in the stage */
  hear(v) {
    const { dist } = this.now;
    if (v.type === "burst") {
      if (v.kind === "buster") this.explode(v.dir, 0, Math.max(70, dist * 0.13), "big");
      else if (v.kind === "asteroid") this.explode(v.dir, 0, Math.max(BLOWS.asteroid.radius * 1.1, dist * 0.16), "vast");
      else if (v.kind === "bomb") this.explode(v.dir, 0, Math.max(BLOWS.bomb.radius * 1.5, dist * 0.085), "big");
      else if (v.kind === "missile") this.explode(v.dir, v.height, Math.max(9, dist * 0.042), "small");
      else this.explode(v.dir, v.height, dist * (v.big ? 0.075 : 0.026), v.big ? "big" : "small");
    } else if (v.type === "eruption") {
      this.explode(v.dir, 0, Math.max(60, dist * 0.1), "big");
      this.shocks.ring(v.dir, BLOWS.volcano.radius * 2.6, 2.2, 0xff8a3a);
      this.jolt(dist * 0.03);
    } else if (v.type === "world-broken") {
      this.breaking = { dir: [...v.dir], t: 0 };
      for (const d of v.cities) this.cityBursts(d, CITY_RADIUS, true);
    } else if (v.type === "splash") this.splash(v.dir, this.lengthOf(1.4) * (0.7 + 0.7 * v.hard));
    else if (v.type === "thud") this.dust(v.dir, this.lengthOf(1.4), 8);
    else if (v.type === "animal-lost") this.animalLost(v.how, v.species, v.dir);
    else if (v.type === "asteroid") this.shocks.ring(v.dir, BLOWS.asteroid.radius, 1.2, 0xff4a3a);
  }

  /** About how long an animal of a length is drawn from here. @param {number} length */
  lengthOf(length) {
    return drawnLength(length, this.now.dist);
  }

  /** Water thrown up. @param {ArrayLike<number>} dir @param {number} s how big the animal is drawn */
  splash(dir, s) {
    const { motes: m } = this;
    const at = this.onGround(dir, s * 0.1);
    const up = up3(new THREE.Vector3(), dir);
    for (let k = 0; k < 22; k++) m.add({ at, v: m.outward(up, s * m.range(1.2, 3.4), m.range(0.65, 0.97)), life: m.range(0.6, 1.2), from: s * 0.22, to: s * 0.1, colour: 0xe8f7ff, alpha: 0.9, drag: 0.3, fall: s * 5 });
    for (let k = 0; k < 10; k++) this.smoke(at, s * 0.5, m.outward(up, s * m.range(0.6, 1.4), 0.15), 0.9, 0xdff2ff, 0.5);
    this.shocks.ring(dir, s * 2.6, 1.1, 0xbfe6ff);
  }

  /** Dust from where something came down. @param {ArrayLike<number>} dir @param {number} s @param {number} n */
  dust(dir, s, n) {
    const { motes: m } = this;
    const at = this.onGround(dir, s * 0.1);
    const up = up3(new THREE.Vector3(), dir);
    for (let k = 0; k < n; k++) this.smoke(at, s * m.range(0.35, 0.6), m.outward(up, s * m.range(0.8, 2), m.range(0.05, 0.35)), 1.1, this.now.soil, 0.6);
  }

  /** The end of an animal: it comes apart like the clay it is made of, or is gone under the water. @param {string} how @param {import("../../../core/space/biota.js").Species} species @param {ArrayLike<number>} dir */
  animalLost(how, species, dir) {
    const { motes: m } = this;
    const s = this.lengthOf(species.length);
    const up = up3(new THREE.Vector3(), dir);
    if (how === "drowned") {
      const at = this.onGround(dir, 0);
      for (let k = 0; k < 9; k++) m.add({ at: m.outward(up, s * m.range(0, 0.35), 0).add(at), v: m.outward(up, s * 0.3, 0.8), life: m.range(0.7, 1.8), from: s * 0.06, to: s * 0.2, colour: 0xf2fbff, alpha: 0.8 });
      this.shocks.ring(dir, s * 1.6, 1.4, 0xbfe6ff);
      return;
    }
    const coat = c1.setHSL(species.genome?.[G.hue] ?? 0.1, 0.55, 0.52).getHex();
    const at = this.onGround(dir, s * 0.35);
    // Without air nothing slows the pieces, and they fly far.
    const wide = how === "burst" ? 1.7 : 1;
    this.shocks.throwRocks(at, how === "burst" ? 26 : 16, s * 2.4 * wide, s * 0.17, coat, s * 3.2, how === "burst" ? 0.5 : 0.8);
    if (how === "burst") {
      this.flash(at, s * 2.6, 0.16, 0xffffff);
      for (let k = 0; k < 18; k++) this.smoke(at, s * m.range(0.3, 0.6), m.outward(up, s * m.range(1.5, 4), m.range(-0.2, 0.9)), 0.8, k % 3 ? 0xf3f8ff : coat, 0.6);
      for (let k = 0; k < 16; k++) m.add({ at, v: m.outward(up, s * m.range(2, 5), m.range(-0.1, 0.95)), life: m.range(0.7, 1.5), from: s * 0.05, to: s * 0.03, colour: 0xe6f6ff, glow: 0.9, drawn: 0.05 });
    } else if (how === "burnt") {
      for (let k = 0; k < 14; k++) this.fire(at, s * m.range(0.5, 0.9), m.outward(up, s * m.range(0.8, 2.4), 0.8));
      for (let k = 0; k < 5; k++) this.smoke(at, s * 0.7, m.outward(up, s, 0.9), 2.2, SOOT);
    } else {
      this.dust(dir, s, 22);
      this.shocks.ring(dir, s * 3, 0.6, 0xe8d8b8);
      this.jolt(s * 0.02);
    }
  }

  /** An animal struggling in the water. @param {THREE.Vector3} at the water over it @param {number} s @param {number} under 0..1 how far it has gone down @param {number} dt */
  paddling(at, s, under, dt) {
    const { motes: m } = this;
    const up = v3.copy(at).normalize().clone();
    for (let k = this.times(34 * (1 - under), dt); k > 0; k--) m.add({ at: m.outward(up, s * m.range(0.2, 0.5), 0).add(at), v: m.outward(up, s * m.range(0.7, 1.8), 0.85), life: 0.6, from: s * 0.2, to: s * 0.1, colour: 0xf4fbff, alpha: 0.95, fall: s * 4 });
    for (let k = this.times(12 * under, dt); k > 0; k--) m.add({ at: m.outward(up, s * m.range(0, 0.3), 0).add(at), v: m.outward(up, s * 0.2, 0.7), life: 0.7, from: s * 0.05, to: s * 0.16, colour: 0xf2fbff, alpha: 0.8 });
    if (this.times(1.6 * (1 - under), dt)) this.shocks.ring([up.x, up.y, up.z], s * 1.5, 1.1, 0xd8f0ff);
  }

  /** An animal flying through the air leaves a pale streak, and one that falls fast into thick air trails fire. @param {THREE.Vector3} at @param {number} s @param {THREE.Vector3} v its way @param {number} thick the air there, 1 at home's ground @param {number} dt */
  hurtling(at, s, v, thick, dt) {
    const { motes: m } = this;
    const pace = v.length();
    if (pace < 25) return;
    const falling = v.dot(v2.copy(at).normalize()) < 0;
    // So many to its own length, laid back along the way it came, so that the streak is whole at any speed.
    for (let k = Math.min(12, this.times((pace * 5) / s, dt)); k > 0; k--) this.smoke(v1.copy(at).addScaledVector(v, -dt * m.range(0, 1)), s * 0.34, m.outward(v2.copy(v).normalize(), s * 0.12, 0), 1.6, 0xffffff, 0.2);
    if (!falling || pace < GLOWS || thick < 0.06) return;
    const hot = Math.min(1, (pace - GLOWS) / 90);
    for (let k = this.times(30 + 60 * hot, dt); k > 0; k--) this.fire(at, s * m.range(0.35, 0.6 + 0.3 * hot), v1.copy(v).multiplyScalar(0.45), 0.45);
  }

  /** The world comes apart: everything over the breach goes up at once. @param {ArrayLike<number>} dir @param {number} breach its radius */
  comeApart(dir, breach) {
    this.breaking = null;
    const { motes: m } = this;
    const R = this.now.radius;
    const up = up3(new THREE.Vector3(), dir);
    const mid = up.clone().multiplyScalar(R);
    this.flash(v1.copy(mid).addScaledVector(up, breach * 0.2), breach * 9, 1.5, 0xffffff);
    this.flash(v1, breach * 5, 3.2, 0xffb468);
    for (const [reach, seconds, colour] of [[1.9, 2, 0xffe0b0], [3.6, 3.4, 0xff8a3a], [5.2, 5, 0xff5a2a]]) this.shocks.ring(dir, breach * reach, seconds, colour, seconds === 2);
    for (let k = 0; k < 330; k++) {
      const at = m.outward(up, breach * Math.sqrt(m.rng.next()), 0).add(mid);
      this.fire(at, breach * m.range(0.14, 0.4), m.outward(up, breach * m.range(0.12, 0.75), m.range(0.35, 1)), m.range(1.6, 4));
    }
    for (let k = 0; k < 150; k++) {
      const at = m.outward(up, breach * m.range(0.2, 1.05), 0).add(mid);
      this.smoke(at, breach * m.range(0.16, 0.34), m.outward(up, breach * m.range(0.08, 0.34), m.range(0.2, 0.9)), 8, k % 3 ? SOOT : SMOKE, 0.6);
    }
    for (let k = 0; k < 420; k++) this.spark(mid, breach * 0.32, m.outward(up, breach * m.range(0.4, 1.7), m.range(0.2, 1)), 0xffd090, 4);
    for (let k = 0; k < 6; k++) this.shocks.throwRocks(m.outward(up, breach * m.range(0, 0.7), 0).add(mid), 34, breach * 0.5, breach * 0.05, 0x5b4c46, breach * 0.16, 1);
    this.jolt(Infinity);
  }

  /** Until then it cracks and spouts, ever further from where it was struck and ever harder. @param {number} dt */
  drawBreaking(dt) {
    const b = this.breaking;
    if (!b) return;
    b.t += dt;
    const { motes: m } = this;
    const much = Math.min(1, b.t / BREAKS_IN);
    const t = tangentAt([0.3, 0.9, 0.2], b.dir);
    for (let k = this.times(3 + 13 * much, dt); k > 0; k--) {
      const a = m.range(0, Math.PI * 2);
      const r = BLOWS.buster.radius * m.range(0.08, 0.2 + 1.6 * much);
      const at = beside(b.dir, t, Math.cos(a) * r, Math.sin(a) * r);
      const size = this.now.dist * m.range(0.02, 0.05) * (0.6 + much);
      const up = up3(new THREE.Vector3(), at);
      const from = this.onGround(at, 1);
      for (let j = 0; j < 9; j++) this.fire(from, size * m.range(0.5, 1), m.outward(up, size * m.range(2, 5), 0.96), 1);
      for (let j = 0; j < 6; j++) this.spark(from, size * 1.4, m.outward(up, size * m.range(4, 8), m.range(0.7, 0.98)), 0xffc070, 1.4);
      this.smoke(from, size, m.outward(up, size * 1.5, 0.9), 3, SOOT, 0.6);
      this.flash(from, size * 4, 0.3, 0xff9a4a);
    }
    this.jolt(this.now.dist * 0.016 * much * much);
  }

  /** Canyons tearing open from their middle outwards. @param {readonly import("../../../core/ground-marks.js").Mark[]} gorges @param {number} dt */
  drawGorges(gorges, dt) {
    const { motes: m, now } = this;
    for (const mark of gorges) {
      const way = /** @type {number[]} */ (mark.way);
      const s = mark.radius;
      const half = ((mark.long ?? 0) / 2) * mark.share;
      const place = (/** @type {number} */ u, /** @type {number} */ v) => beside(mark.dir, way, u / now.radius, v / now.radius);
      for (let k = this.times(80, dt); k > 0; k--) {
        // Most of it where the ground is tearing now, at either end.
        const u = m.rng.next() < 0.6 ? half * (m.rng.next() < 0.5 ? -1 : 1) * m.range(0.8, 1) : half * m.range(-1, 1);
        const at = place(u, s * m.range(-1.3, 1.3));
        const up = up3(new THREE.Vector3(), at);
        this.smoke(this.onGround(at, 2), s * m.range(0.6, 1.1), m.outward(up, s * m.range(0.5, 1.4), m.range(0.4, 0.95)), 2.6, now.soil, 0.55);
      }
      for (let k = this.times(16, dt); k > 0; k--) this.shocks.throwRocks(this.onGround(place(half * (k % 2 ? -1 : 1) * m.range(0.7, 1), s * m.range(-1, 1)), 2), 3, s * 2.2, s * 0.2, now.soil, s * 2.6, 1);
      this.jolt(now.dist * 0.007);
    }
  }

  /** A city gives in, or is burnt: it goes up in several places. @param {ArrayLike<number>} dir @param {number} radius @param {boolean} whole */
  cityBursts(dir, radius, whole) {
    const t = tangentAt([0.3, 0.9, 0.2], [dir[0], dir[1], dir[2]]);
    for (let k = 0; k < (whole ? 9 : 4); k++) {
      const a = this.motes.range(0, 7);
      const r = (radius * Math.sqrt(this.motes.range(0, 0.8))) / this.now.radius;
      this.explode(beside(dir, t, Math.cos(a) * r, Math.sin(a) * r), 6, radius * this.motes.range(0.28, whole ? 0.6 : 0.4), k % 3 ? "small" : "big");
    }
  }

  // --- Every frame ---------------------------------------------------------------------------------------

  /** Fires in a city that has been hurt. @param {THREE.Vector3} at @param {number} radius @param {number} much 0..1 @param {number} dt */
  burning(at, radius, much, dt) {
    const { motes: m } = this;
    for (let k = this.times(9 * much, dt); k > 0; k--) {
      const up = v3.copy(at).normalize();
      const p = m.outward(up, radius * Math.sqrt(m.range(0, 0.6)), 0).add(at).addScaledVector(up, 4);
      this.smoke(p, radius * 0.2, v2.copy(up).multiplyScalar(radius * 0.35), 3, SOOT, 0.55);
      if (m.rng.next() < 0.7) this.fire(p, radius * 0.16, v2.copy(up).multiplyScalar(radius * 0.2), 0.8);
    }
  }

  /**
   * Where a shot leaves: the barrel, tube or bay it came out of, the first time it is seen. Null for what a city fires.
   * @param {Shot} s @param {SpaceStage} stage @param {Ships} ships
   */
  leaving(s, stage, ships) {
    let from = this.left.get(s);
    if (from) return from;
    /** @type {import("../ship-mesh.js").ShipMesh | null | undefined} */
    let ship = null;
    if (s.own ? s.gun || s.kind !== "bolt" : true) {
      ship = ships.ship;
      if (!s.own) {
        // The raider that is there; with nobody there it is a city that fires.
        const { scene } = stage;
        const by = scene?.craft.find((c) => c.owner !== 0 && Math.abs(c.height - s.fromHeight) < 14 && scene.far(c.dir, s.from) < 25);
        ship = by && ships.craft.get(by.id);
      }
    }
    const went = ship?.shoot(FROM[s.kind === "bolt" ? (s.ray ? "ray" : "gun") : s.kind]) ?? null;
    from = { at: went?.at ?? null, ship: ship ?? null, as: went?.kind === "repeater" ? "bullet" : "shell" };
    this.left.set(s, from);
    if (went && s.kind === "bolt" && !s.ray) {
      const size = this.now.dist * (from.as === "bullet" ? 0.012 : 0.02);
      this.flash(went.at, size * 1.6, 0.06, 0xffc070);
      this.smoke(went.at, size * 0.7, went.way.multiplyScalar(size * 3), 0.5, 0xc9c4bc, 0.4);
    }
    return from;
  }

  /** @param {readonly Shot[]} shots @param {number} dt @param {SpaceStage} stage @param {Ships} ships */
  drawShots(shots, dt, stage, ships) {
    const { dist } = this.now;
    const { motes: m } = this;
    for (const list of Object.values(this.bodies)) for (const b of list) b.visible = false;
    const used = { missile: 0, bomb: 0, asteroid: 0, buster: 0 };
    let round = 0;
    let ray = 0;
    for (const s of shots) {
      if (s.t < 0) continue;
      const from = this.leaving(s, stage, ships);
      const a = from.at ?? this.onGround(s.from, s.fromHeight);
      const b = this.onGround(s.to, s.toHeight);
      const long = a.distanceTo(b);
      // Where it is along its way, and a little before.
      const place = (/** @type {number} */ t, /** @type {THREE.Vector3} */ out) => {
        if (s.kind === "bolt") return out.copy(a).lerp(b, t);
        if (s.kind === "bomb" || s.kind === "buster") {
          // It keeps the ship's way for a moment, then drops.
          up3(v3, s.to);
          const flat = out.copy(b).sub(a).addScaledVector(v3, -out.dot(v3));
          return out.copy(flat).multiplyScalar(Math.sqrt(t)).add(a).addScaledVector(v3, (b.dot(v3) - a.dot(v3)) * t * t);
        }
        if (s.kind === "asteroid") return out.copy(a).lerp(b, t ** 1.25);
        out.copy(a).lerp(b, t * t * (1.6 - 0.6 * t));
        const swing = Math.sin(Math.PI * Math.min(1, t * 1.05)) * (1 - t * 0.5);
        v2.copy(b).sub(a).cross(v3.copy(a).normalize()).normalize();
        return out.addScaledVector(v2, swing * long * 0.24 * (s.bend ?? 0)).addScaledVector(v3, swing * long * 0.16);
      };
      const at = place(s.t, new THREE.Vector3());
      const way = at.clone().sub(place(Math.max(0, s.t - 0.03), new THREE.Vector3()));
      if (way.lengthSq() < 1e-6) way.copy(b).sub(a);
      way.normalize();
      if (s.ray) {
        // A beam the whole way at once, from the tip as it is now, dying as it ends.
        const d = this.rays[ray++];
        if (!d) continue;
        const tip = from.ship?.mouth(FROM.ray)?.at ?? a;
        const w = (dist * 0.0042 + 0.2) * (1 - 0.7 * s.t * s.t);
        d.mesh.visible = d.halo.visible = true;
        d.mesh.position.copy(tip);
        d.mesh.quaternion.setFromUnitVectors(Y, v1.copy(b).sub(tip).normalize());
        d.mesh.scale.set(w, tip.distanceTo(b), w);
        d.halo.position.copy(tip);
        d.halo.scale.setScalar(w * 5);
        continue;
      }
      if (s.kind === "bolt") {
        const mesh = this.rounds[round++];
        if (!mesh) continue;
        mesh.visible = true;
        mesh.geometry = shotGeometry(from.as);
        mesh.position.copy(at);
        mesh.quaternion.setFromUnitVectors(X, way);
        // Larger than life, as the ship is, so that they are seen from high up.
        mesh.scale.setScalar(dist * (from.as === "bullet" ? 0.034 : 0.075) + 0.6);
        continue;
      }
      const body = this.bodies[s.kind][used[s.kind]++];
      if (!body) continue;
      body.visible = true;
      body.position.copy(at);
      if (s.kind === "missile") {
        const size = dist * 0.034 + 1;
        body.quaternion.setFromUnitVectors(Y, way);
        body.scale.setScalar(size);
        v1.copy(at).addScaledVector(way, -size * 0.55);
        for (let k = this.times(60, dt); k > 0; k--) this.smoke(v1, size * 0.42, m.outward(v2.copy(way), size * 0.4, 0), 0.9, 0xd8d2ca, 0.5);
        this.fire(v1, size * 0.5, v2.copy(way).multiplyScalar(-size * 3), 0.16);
      } else if (s.kind === "buster") {
        const size = dist * 0.085 + 6;
        body.quaternion.setFromUnitVectors(Y, way).multiply(turned.setFromAxisAngle(Y, this.time * 5));
        body.scale.setScalar(size);
        if (Math.sin(s.t * s.t * 70) > 0.2) this.flash(at, size * 3, 0.06, 0xff3a1a);
        for (let k = this.times(50, dt); k > 0; k--) this.fire(v1.copy(at).addScaledVector(way, -size * 0.5), size * 0.45, v2.copy(way).multiplyScalar(-size * 1.4), 0.5);
      } else if (s.kind === "bomb") {
        // Its fins keep it nose first.
        const size = dist * 0.06 + 4;
        body.quaternion.setFromUnitVectors(X, way);
        body.scale.setScalar(size);
        for (let k = this.times(18, dt); k > 0; k--) this.smoke(v1.copy(at).addScaledVector(way, -size * 0.32), size * 0.12, v2.copy(way).multiplyScalar(-size * 0.2), 0.6, 0xe6e4e0, 0.28);
      } else {
        const size = Math.max(46, dist * 0.075);
        body.scale.setScalar(size);
        body.rotation.set(this.time * 1.7, this.time * 1.1, 0);
        this.flash(v1.copy(at).addScaledVector(way, size * 0.2), size * 3.4, 0.08, 0xff9a4a);
        for (let k = this.times(130, dt); k > 0; k--) {
          const off = m.outward(way, size * m.range(0.1, 0.45), 0).add(at).addScaledVector(way, -size * m.range(0, 0.9));
          this.fire(off, size * m.range(0.5, 1), v2.copy(way).multiplyScalar(-size * 0.6), 0.75);
          if (k % 2) this.smoke(off, size * 0.7, v2.copy(way).multiplyScalar(size * 0.3), 3, SOOT, 0.55);
        }
        for (let k = this.times(40, dt); k > 0; k--) this.spark(at, size, m.outward(way, size * 2, -0.7), 0xffc070, 1);
        this.jolt(dist * 0.012 * s.t * s.t);
      }
    }
    for (; round < this.rounds.length; round++) this.rounds[round].visible = false;
    for (; ray < this.rays.length; ray++) this.rays[ray].mesh.visible = this.rays[ray].halo.visible = false;
  }

  /** Fountains of fire over burning mountains. @param {readonly { dir: number[], t: number }[]} eruptions @param {number} dt */
  drawEruptions(eruptions, dt) {
    const { motes: m } = this;
    const v = BLOWS.volcano;
    for (const e of eruptions) {
      const up = up3(new THREE.Vector3(), e.dir);
      const mouth = this.onGround(e.dir, 1);
      const s = v.radius * 0.3;
      const much = Math.min(1, e.t * 1.5) * Math.min(1, (v.seconds - e.t) / 6);
      const surge = 0.65 + 0.35 * Math.sin(e.t * 2.3) * Math.sin(e.t * 5.1);
      this.spots.heat(e.dir, v.radius * (0.3 + 0.55 * Math.min(1, e.t / 9)), 45, this.now.radius);
      for (let k = this.times(75 * much, dt); k > 0; k--) this.fire(mouth, s * m.range(0.35, 0.8), m.outward(up, s * m.range(2.2, 4.2) * surge, m.range(0.93, 1)), 1.1);
      for (let k = this.times(60 * much, dt); k > 0; k--) this.spark(mouth, s * 1.7, m.outward(up, s * m.range(3, 6) * surge, m.range(0.8, 0.99)), 0xffb24a, 2.2);
      for (let k = this.times(17 * much, dt); k > 0; k--) this.smoke(v1.copy(mouth).addScaledVector(up, s * 1.6), s * m.range(1, 1.7), m.outward(up, s * m.range(1.8, 2.6), 0.97), 5.5, k % 2 ? SOOT : SMOKE, 0.7);
      if (this.times(7 * much * surge, dt)) this.shocks.throwRocks(mouth, 2, s * 4, s * 0.16, 0x54453e, s * 3.2, 1);
      // Runs of lava down its sides, each its own way.
      if (e.t > 2) {
        const t = tangentAt([0.3, 0.9, 0.2], e.dir);
        for (let k = 0; k < 4; k++) {
          const a = k * 1.7 + e.dir[0] * 9;
          const r = (v.radius * Math.min(0.95, 0.12 * (e.t - 2)) * (0.75 + 0.1 * k)) / this.now.radius;
          this.spots.heat(beside(e.dir, t, Math.cos(a) * r, Math.sin(a) * r), v.radius * 0.17, 26, this.now.radius);
        }
      }
      this.jolt(this.now.dist * 0.0035 * much * surge);
    }
  }

  /** Ice comets, one after another, while water is brought. @param {boolean} on @param {THREE.Vector3} aim @param {number} dt */
  drawComets(on, aim, dt) {
    const { dist } = this.now;
    const { motes: m } = this;
    for (const c of this.comets) {
      c.mesh.visible = false;
      if (c.t < 0) {
        c.t += dt;
        if (!on) c.t = Math.min(c.t, -0.05);
        if (c.t < 0) continue;
        c.t = 0;
        const up = v3.copy(aim).normalize();
        c.to.copy(aim).add(m.outward(up, dist * m.range(0, 0.13), 0));
        c.from.copy(c.to).addScaledVector(up, dist * 0.85).add(m.outward(up, dist * 0.55, 0));
      }
      c.t += dt / 0.8;
      const size = dist * 0.034;
      if (c.t >= 1) {
        const up = v3.copy(c.to).normalize().clone();
        this.flash(c.to, size * 6, 0.25, 0xbfeaff);
        for (let k = 0; k < 9; k++) this.smoke(c.to, size * 1.3, m.outward(up, size * m.range(1.5, 4.5), m.range(0.05, 0.6)), 1.7, 0xeaf6ff, 0.6);
        for (let k = 0; k < 9; k++) this.spark(c.to, size * 1.6, m.outward(up, size * m.range(4, 8), m.range(0.3, 0.9)), 0xd6f3ff, 0.8);
        this.shocks.ring([up.x, up.y, up.z], size * 6, 0.7, 0x7fd0ff);
        this.jolt(dist * 0.003);
        c.t = -m.range(0.05, 0.3);
        continue;
      }
      const at = v1.copy(c.from).lerp(c.to, c.t ** 1.3);
      c.mesh.visible = true;
      c.mesh.position.copy(at);
      c.mesh.rotation.set(this.time * 3, this.time * 2, 0);
      c.mesh.scale.setScalar(size);
      const back = v2.copy(c.from).sub(c.to).normalize().multiplyScalar(size);
      for (let k = this.times(80, dt); k > 0; k--) m.add({ at, v: back, life: 0.6, from: size * 0.9, to: size * 0.3, colour: 0xd8f4ff, turns: 0x4aa8e8, alpha: 0.6, glow: 0.8 });
    }
  }

  /**
   * The tool at work: its beam, and what it does where it falls.
   * @param {string} tool the tool working now, or "" @param {ArrayLike<number> | null} dir @param {THREE.Vector3} aim @param {THREE.Vector3} lens @param {number} width of a shaping beam @param {number} dt @param {boolean} [aloft] whether it falls on a craft in the air
   */
  drawTool(tool, dir, aim, lens, width, dt, aloft = false) {
    const { dist, radius } = this.now;
    const { motes: m, wait } = this;
    this.beam.update(tool, aim, lens, dist, dt);
    const lit = this.beam.group.visible;
    this.footGlow.visible = this.lensGlow.visible = lit;
    if (lit) {
      const { colour } = this.beam.style;
      const fade = this.beam.fade;
      for (const [g, at, size] of /** @type {[THREE.Sprite, THREE.Vector3, number][]} */ ([[this.footGlow, aim, 0.13], [this.lensGlow, lens, 0.055]])) {
        g.position.copy(at);
        g.scale.setScalar(dist * size * (0.9 + 0.1 * Math.sin(this.time * 27)) * (0.6 + 0.4 * fade));
        g.material.color.setHex(colour).multiplyScalar(fade);
      }
    }
    this.drawComets(tool === "flood", aim, dt);
    if (!tool || !dir || !BEAMS[tool]) {
      wait.pulse = 0;
      return;
    }
    if (aloft) {
      const out = v3.copy(aim).normalize().clone();
      const s = dist * 0.03;
      for (let k = this.times(50, dt); k > 0; k--) this.spark(aim, s * 1.4, m.outward(out, s * m.range(2, 6), m.range(-0.6, 0.9)), 0xffb0a0, 0.5);
      for (let k = this.times(16, dt); k > 0; k--) this.fire(aim, s * 0.6, m.outward(out, s, 0.3), 0.3);
      return;
    }
    const up = up3(new THREE.Vector3(), dir);
    const s = dist * 0.05;
    wait.pulse -= dt;
    const pulse = wait.pulse <= 0;
    if (tool === "warm") {
      this.spots.heat(dir, dist * 0.055, 4, radius);
      for (let k = this.times(34, dt); k > 0; k--) this.fire(aim, s * m.range(0.7, 1.4), m.outward(up, s * m.range(0.6, 2.4), m.range(0.1, 0.9)), 0.6);
      for (let k = this.times(26, dt); k > 0; k--) this.spark(aim, s * 1.6, m.outward(up, s * m.range(2, 5), m.range(0.3, 0.95)));
    } else if (tool === "laser") {
      this.spots.heat(dir, dist * 0.02 + 2, 5, radius);
      for (let k = this.times(55, dt); k > 0; k--) this.spark(aim, s * 1.2, m.outward(up, s * m.range(2, 6), m.range(0.2, 0.95)), 0xffb0a0, 0.6);
      for (let k = this.times(14, dt); k > 0; k--) this.smoke(aim, s * 0.5, v1.copy(up).multiplyScalar(s * 1.3), 1.4, SOOT, 0.5);
      for (let k = this.times(14, dt); k > 0; k--) this.fire(aim, s * 0.55, m.outward(up, s, 0.6), 0.35);
      this.jolt(dist * 0.0009);
    } else if (tool === "raise" || tool === "lower" || tool === "level") {
      // The ground's own dust and stones, from all over the ground that moves.
      const over = Math.max(width * 0.75, s);
      for (let k = this.times(26, dt); k > 0; k--) {
        const p = m.outward(up, over * Math.sqrt(m.range(0, 1)), 0).add(aim);
        const h = this.now.groundRadius(...unit3(p));
        this.smoke(p.setLength(h), over * m.range(0.16, 0.34), m.outward(up, over * 0.3, tool === "lower" ? 0.1 : 0.7), 1.5, this.now.soil, 0.55);
      }
      if (this.times(tool === "level" ? 3 : 9, dt)) {
        const p = m.outward(up, over * m.range(0.1, 0.8), 0).add(aim);
        this.shocks.throwRocks(p.setLength(this.now.groundRadius(...unit3(p))), 2, over * 0.9, over * 0.055, this.now.soil, over * 1.5, 1);
      }
      if (pulse) {
        this.shocks.ring(dir, width * 1.05, 0.8, BEAMS[tool].colour);
        wait.pulse = 0.42;
      }
      this.jolt(dist * 0.0022);
    } else if (tool === "cool") {
      for (let k = this.times(30, dt); k > 0; k--) this.smoke(aim, s * m.range(0.6, 1), m.outward(up, s * m.range(0.8, 2.6), m.range(0.04, 0.4)), 1.6, 0xe6f6ff, 0.5);
      for (let k = this.times(34, dt); k > 0; k--) this.spark(aim, s * 1.1, m.outward(up, s * m.range(1.5, 4), m.range(0.3, 0.9)), 0xd2f2ff, 1.1);
    } else if (tool === "take") {
      for (let k = this.times(26, dt); k > 0; k--) {
        const p = m.outward(up, s * m.range(0.2, 1), 0).add(aim);
        m.add({ at: p, v: v1.copy(lens).sub(p).multiplyScalar(0.8), life: 1, from: s * 0.12, to: s * 0.05, colour: 0xfff7a8, glow: 1, drawn: 0.06 });
      }
    } else {
      // Air and water, drawn up or let out.
      const pale = tool === "drain" ? 0xd8fff8 : tool === "thin" ? 0xe2d4ff : 0xffffff;
      for (let k = this.times(24, dt); k > 0; k--) {
        const p = m.outward(up, s * m.range(0.3, 2.2), 0).add(aim);
        this.smoke(p, s * m.range(0.6, 1.1), v1.copy(tool === "thicken" ? up : v2.copy(lens).sub(p).normalize()).multiplyScalar(s * m.range(1, 3)), 1.5, pale, 0.45);
      }
    }
    if (!pulse) return;
    // The whole sky answers: clouds driven outward, as in Spore, and a ring of the tool's own light.
    wait.pulse = 0.62;
    if (tool === "laser" || tool === "take") return;
    this.shocks.ring(dir, dist * 0.3, 1.1, BEAMS[tool].colour);
    if (tool === "flood" || tool === "level") return;
    const white = tool === "warm" ? 0xf4e2d2 : 0xf4f8ff;
    for (let k = 0; k < 13; k++) {
      const v = m.outward(up, dist * m.range(0.16, 0.3), 0.08);
      m.add({ at: v1.copy(aim).addScaledVector(v, 0.35).addScaledVector(up, dist * 0.05), v, life: m.range(1.6, 2.6), from: dist * 0.05, to: dist * m.range(0.13, 0.2), colour: white, alpha: 0.42, drag: 0.7 });
    }
  }

  /**
   * @param {object} now
   * @param {SpaceStage} now.stage
   * @param {THREE.Camera} now.camera
   * @param {THREE.Vector3} now.sun
   * @param {number} now.day 0..1
   * @param {THREE.Vector3} now.aim where the tool points, on the ground
   * @param {boolean} now.aloft whether that is a craft in the air
   * @param {THREE.Vector3} now.lens where its beam leaves the ship
   * @param {number} now.dt
   * @param {Ships["ship"]} now.ship the player's, as drawn
   * @param {Ships["craft"]} now.craft everybody else's
   */
  update({ stage, camera, sun, day, aim, aloft, lens, dt, ship, craft }) {
    const scene = stage.scene;
    if (!scene) return;
    this.time += dt;
    this.drawTool(stage.working && (aloft || stage.input.aim) ? stage.input.tool : "", stage.input.aim ?? stage.ship.dir, aim, lens, beamWidth(stage.ship.height), dt, aloft);
    this.drawShots(scene.shots, dt, stage, { ship, craft });
    const { state } = scene;
    this.drawEruptions(state.upheavals.filter((u) => u.kind === "volcano"), dt);
    this.drawGorges(state.upheavals.filter((u) => u.kind === "canyon").flatMap((u) => markOf(state, u) ?? []), dt);
    this.drawBreaking(dt);
    for (const f of this.flashes) {
      f.t = Math.min(1, f.t + dt / f.seconds);
      f.sprite.visible = f.t < 1;
      f.sprite.scale.setScalar(f.size * (0.6 + 0.4 * Math.sqrt(f.t)));
      f.sprite.material.opacity = (1 - f.t) ** 1.4;
    }
    this.shocks.update(dt, this.now.groundRadius, this.now.radius);
    this.motes.update(dt, camera, sun, day);
    this.spots.cool(dt);
    this.shake *= Math.exp(-dt * 5);
  }

  /** Another world: nothing goes on burning. */
  clear() {
    this.motes.clear();
    this.shocks.clear();
    this.spots.spots = [];
    this.breaking = null;
    this.shake = 0;
  }
}

/** A place's direction, for asking the ground. @param {THREE.Vector3} p @returns {[number, number, number]} */
function unit3(p) {
  const l = p.length() || 1;
  return [p.x / l, p.y / l, p.z / l];
}
