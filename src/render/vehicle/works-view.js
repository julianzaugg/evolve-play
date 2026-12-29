// @ts-check
// The works: the vehicle being built stands in its yard, floats at its jetty, hangs in the water over a reef or waits in the open to rise (`PieceView`
// shows it and picks from it), and is then tried out: driven down a road and off it, sailed out of the bay into a swell,
// taken down where the reef falls away, or flown, as fast as it really is. Render-side only.
//
// Space: the vehicle's own (x ahead, y up, z right) within `holder`, which is put where the vehicle is in the scenery.

import * as THREE from "three";
import { sectionAt } from "../../core/build/loft.js";
import { formOf } from "../../core/build/pieces.js";
import { vehicleStats } from "../../core/vehicle/vehicle.js";
import { vehiclePart } from "../../core/vehicle/vehicle-parts.js";
import { loftGeometry } from "../build/loft-mesh.js";
import { PieceView } from "../build/piece-view.js";
import { coatWith, glowSprite } from "../build/piece-mesh.js";
import { PaintedKit } from "../build/finish.js";
import { Puffs } from "../build/puffs.js";
import { SURFACE } from "../build/undersea.js";
import { ARMS, Battery, Shots } from "../build/shots.js";
import { burn, flameGeometry, flameMaterial } from "../space/ship-mesh.js";
import { runBelt } from "./belt.js";
import { mountKey, mountOf } from "./mounts.js";
import { Scenery } from "./scenery.js";
import { vehicleMaterial, vehiclePieceMesh, wearing } from "./vehicle-mesh.js";
import { Walker } from "./walk.js";

/** @typedef {import("../../core/vehicle/vehicle.js").VehicleDesign} VehicleDesign */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../build/piece-view.js").Shown} Shown */
/**
 * A trial, while it is on: where the vehicle is and how it goes. `go` and `steer` are what it is asked to do, -1..1,
 * `rise` the same for a flyer, or what dives: `high` is how far it is above where it was, and `aim` where it is to be.
 * @typedef {{ x: number, z: number, high: number, yaw: number, speed: number, bank: number, pitch: number, go: number, steer: number, rise: number, aim: number, pressed?: boolean }} Trial
 */

/** Units of the scenery to a metre: the people stand about 0.45 m. */
const UNITS = 1 / 0.45;
/** How near under the surface a submersible comes, units, and how far over the floor one waits in the works. */
const UNDER = 1.6;
const HANGS = 0.55;
/** What bears a lamp that shows the way. */
const LAMPS = new Set(["searchlight", "lure", "glassnose", "sphere", "hatchtower"]);
/**
 * Keeps the sea out of an open hull. The vehicle marks its pixels 1; the hull as if it were closed, drawn next and never
 * seen, makes those it covers 2: what lies inside. The water is not drawn there (`Scenery.water`).
 */
const LID = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.IncrementStencilOp });
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(1, 0, 0);
const ease = (/** @type {number} */ dt, /** @type {number} */ pace) => 1 - Math.exp(-dt * pace);

export class WorksView extends PieceView {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    super(canvas, { fov: 30, from: [7.6, 3.6, 8.4], near: 0.1, far: 1500 });
    this.renderer.toneMappingExposure = 1;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 34;
    this.controls.maxPolarAngle = Math.PI * 0.54;
    this.scenery = new Scenery();
    this.scene.add(this.scenery.group);
    this.scene.fog = new THREE.Fog(0xb9d0d8, 90, 480);
    this.sun = new THREE.DirectionalLight(0xfff0d6, 2.7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.055;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -10;
    c.right = c.top = 10;
    c.far = 60;
    this.hemi = new THREE.HemisphereLight(0xe2ecf4, 0x99916e, 2.3);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    /** The beam of a submersible's lamps: there only under water. */
    this.beam = new THREE.SpotLight(0xe8fff4, 0, 60, 0.5, 0.7, 1.1);
    this.beam.position.set(1, 0.2, 0);
    this.beam.target.position.set(16, -3.4, 0);
    this.beam.visible = false;
    this.holder.add(this.beam, this.beam.target);
    for (const m of [this.material, vehicleMaterial]) m.userData.uniforms.uStudio.value = 0.5;
    Object.assign(this.material, { stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
    this.time = { value: 0 };
    this.flame = flameMaterial(0xffffff, this.time);
    this.puffs = new Puffs();
    this.bubbles = new Puffs({ bubbles: true });
    this.scene.add(this.puffs.points, this.bubbles.points);
    /** Whoever it is built for: stands beside it, in the vehicle's place but not its turn. */
    this.guests = new THREE.Group();
    this.scene.add(this.guests);
    /** How far the vehicle's own middle is over the ground or the water. */
    this.lift = 0;
    this.wantLift = 0;
    this.fresh = true;
    /** Whether something is in hand, while the vehicle must keep still. */
    this.held = false;
    /** @type {Trial | null} */
    this.trial = null;
    this.gone = 0;
    this.turned = 0;
    /** The way its wheels have gone: a flyer's turn only while they touch the ground. */
    this.rolled = 0;
    this.walker = new Walker();
    /** The wheels that turn into a bend. @type {Set<number>} */
    this.leading = new Set();
    this.smokeIn = 0;
    this.carried = new THREE.Vector3();
    this.shots = new Shots(this.material, this.flame, this.puffs, (x, z) => (this.vehicle.kind === "sea" ? this.scenery.swell(x, z) : this.deep ? this.scenery.bed(x, z) : 0), () => this.vehicle.kind === "sea", { on: () => this.deep, bubbles: this.bubbles });
    this.battery = new Battery(ARMS, this.shots);
    this.scene.add(this.shots.group);
  }

  // ---- The vehicle ----------------------------------------------------------------------------------------

  /** @param {string} kind */
  kindOf(kind) {
    return vehiclePart(kind);
  }
  /** @param {Piece} p */
  meshOf(p) {
    return vehiclePieceMesh(p);
  }
  /** @returns {VehicleDesign} */
  get vehicle() {
    return this.design;
  }
  /** Whether it is under the sea. */
  get deep() {
    return this.vehicle?.kind === "deep";
  }
  /** @param {Piece} p */
  coatOf(p) {
    return coatWith(wearing(this.vehicle.paint, p));
  }
  paintKey() {
    const { paint } = this.vehicle;
    this.flame.uniforms.uColour.value.set(paint.glow);
    return Object.values(paint).join("/");
  }
  glowNow() {
    return this.vehicle.paint.glow;
  }

  /** @param {VehicleDesign} design */
  set(design) {
    if (design.kind !== this.design?.kind) {
      this.scenery.setRealm(design.kind);
      this.beam.visible = design.kind === "deep";
      if (design.kind !== "deep") this.daylight();
      this.fresh = true;
    }
    super.set(design);
    this.wantLift = NaN;
    this.mount();
    // The foremost wheels, where there are others behind them.
    const wheels = design.pieces.filter((p) => ["cartwheel", "ironwheel", "tyre"].includes(p.kind));
    const first = Math.max(...wheels.map((p) => p.at[0]));
    this.leading = new Set(wheels.some((p) => p.at[0] < first - 0.5) ? wheels.filter((p) => p.at[0] > first - 0.2).map((p) => p.id) : []);
  }
  /** As it is over land and sea. */
  daylight() {
    const fog = /** @type {THREE.Fog} */ (this.scene.fog);
    fog.color.set(0xb9d0d8);
    fog.near = 90;
    fog.far = 480;
    this.sun.color.set(0xfff0d6);
    this.sun.intensity = 2.7;
    this.hemi.color.set(0xe2ecf4);
    this.hemi.groundColor.set(0x99916e);
    this.hemi.intensity = 2.3;
    this.material.userData.uniforms.uSea.value.set(0, 0);
    this.material.userData.uniforms.uStudio.value = 0.5;
  }
  /** As it is so far down: bluer and darker, till only its own lamps are left. @param {number} dt @param {number} y where it is, in the scenery */
  gloom(dt, y) {
    const { deep } = this.scenery;
    if (!deep) return;
    deep.about(dt, this.holder.position.x, this.holder.position.z, this.camera);
    const lit = deep.sink(-y);
    const fog = /** @type {THREE.Fog} */ (this.scene.fog);
    fog.color.copy(deep.fog.value);
    fog.near = 6;
    fog.far = 52 + 40 * lit;
    this.sun.color.set(0xd9fff2);
    this.sun.intensity = 2.3 * lit;
    this.hemi.color.set(0x8fd8dc);
    this.hemi.groundColor.set(0x4c6a5c);
    this.hemi.intensity = 0.35 + 1.25 * lit;
    this.beam.intensity = this.vehicle.pieces.some((p) => LAMPS.has(p.kind)) ? 420 * (1 - 0.9 * lit) : 0;
    this.material.userData.uniforms.uSea.value.set(0.5 * lit, this.time.value);
    this.material.userData.uniforms.uStudio.value = 0.16 + 0.3 * lit;
  }
  /** Draw what holds the wheels and legs to the body, where that has changed. */
  mount() {
    const { pieces } = this.vehicle;
    for (const s of this.shown.values()) {
      const key = mountKey(s.piece, pieces);
      if (!s.extra || s.extra.mounted === key) continue;
      this.unmount(s);
      s.extra.mounted = key;
      const kit = key ? mountOf(s.piece, pieces) : null;
      if (!kit) continue;
      const geometry = new PaintedKit().addKit(kit, new THREE.Matrix4(), this.coatOf(s.piece)).build();
      s.extra.mounts = s.copies.map((g, copy) => {
        const o = new THREE.Mesh(geometry, this.material);
        o.castShadow = o.receiveShadow = true;
        o.userData = { id: s.piece.id, copy };
        g.add(o);
        return o;
      });
    }
  }
  /** @param {Shown} s */
  unmount(s) {
    for (const o of s.extra?.mounts ?? []) o.removeFromParent();
    s.extra?.mounts?.[0]?.geometry.dispose();
    if (s.extra) s.extra.mounts = null;
  }
  /** Its flames and its smoke. @param {THREE.Group} g @param {import("../build/maker.js").PartMesh} mesh @param {Shown} s */
  dress(g, mesh, s) {
    s.extra ??= { jets: [], smokes: mesh.smokes ?? [] };
    const { loft } = vehiclePart(s.piece.kind);
    if (loft?.carve?.kind === "tub") {
      s.extra.lid ??= loftGeometry({ ...loft, carve: undefined }, { ...formOf(s.piece), size: s.piece.size.map((v) => v * 0.985) }, 0.5);
      const lid = new THREE.Mesh(s.extra.lid, LID);
      lid.renderOrder = 1;
      g.add(new THREE.Group().add(lid));
    }
    for (const j of mesh.jets) {
      const holder = new THREE.Group();
      holder.position.set(...j.at);
      const flame = new THREE.Mesh(flameGeometry, this.flame);
      const sprite = glowSprite(this.glowNow());
      flame.renderOrder = sprite.renderOrder = 3;
      holder.add(flame, sprite);
      holder.visible = !!this.trial;
      g.add(holder);
      s.extra.jets.push({ mesh: flame, glow: sprite, r: j.r, s: 1, holder });
    }
  }

  /** @param {Shown} s */
  drop(s) {
    this.unmount(s);
    super.drop(s);
    s.extra?.lid?.dispose();
  }

  /** How high the vehicle's middle stands: on its lowest part, or as deep in the water as it is laden. */
  standing() {
    const d = this.vehicle;
    if (d.kind === "sea") return this.afloat();
    let low = Infinity;
    for (const s of this.shown.values()) {
      const k = vehiclePart(s.piece.kind);
      if (k.tab === "details" && !k.rests) continue;
      for (const g of s.copies) {
        const e = g.matrix.elements;
        const least = (/** @type {THREE.BufferGeometry} */ o, /** @type {readonly number[]} */ at) => {
          const p = o.getAttribute("position");
          for (let i = 0; i < p.count; i++) low = Math.min(low, e[1] * (p.getX(i) + at[0]) + e[5] * (p.getY(i) + at[1]) + e[9] * (p.getZ(i) + at[2]) + e[13]);
        };
        least(s.geometry, [0, 0, 0]);
        for (const m of s.moving) least(m.geometry, m.move.at);
      }
    }
    return low === Infinity ? 0.6 : (d.kind === "deep" ? HANGS : 0) - low;
  }
  /** By the lowest of its solids amidships, whose ends may rise as they like. */
  afloat() {
    let low = Infinity;
    let top = 0;
    for (const p of this.vehicle.pieces) {
      const { loft } = vehiclePart(p.kind);
      if (!loft) continue;
      const m = sectionAt(loft, formOf(p), 0.5);
      const flat = loft.axis === "x";
      const [under, over] = flat ? [m.down - m.lift, m.up + m.lift] : [p.size[1] / 2, p.size[1] / 2];
      if (p.at[1] - under < low - 0.05 || (p.at[1] - under < low + 0.05 && p.at[1] + over > top)) [low, top] = [p.at[1] - under, p.at[1] + over];
    }
    if (low === Infinity) return 0.3;
    const { mass, bears } = vehicleStats(this.vehicle);
    // Never so deep that water would stand in an open boat.
    return -(low + (top - low) * Math.min(0.56, 0.32 + 0.26 * (mass / bears)));
  }

  /** The middle of all of it and how far it reaches, in its own space. */
  extent() {
    const box = new THREE.Box3();
    for (const s of this.shown.values()) {
      if (!s.geometry.boundingBox) s.geometry.computeBoundingBox();
      for (const g of s.copies) box.union(/** @type {THREE.Box3} */ (s.geometry.boundingBox).clone().applyMatrix4(g.matrix));
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-1.5, -0.4, -0.8), new THREE.Vector3(1.5, 0.6, 0.8));
    return box.getBoundingSphere(new THREE.Sphere());
  }

  /** Look at the whole of it. */
  frameAll() {
    const { center, radius } = this.extent();
    this.lift = this.wantLift = this.standing();
    this.fresh = false;
    const far = Math.max(7.5, radius * 3.5);
    this.controls.target.set(center.x, Math.max(0.5, center.y + this.lift), 0);
    this.camera.position.set(0.6, 0.3, 0.74).normalize().multiplyScalar(far).add(this.controls.target);
  }

  /** Where the pointer's line meets the ground, in the vehicle's space. @param {number} x @param {number} y */
  ground(x, y) {
    return this.onPlane(x, y, [0, -this.lift, 0], [0, 1, 0]);
  }

  // ---- Trying it out ------------------------------------------------------------------------------------------

  /** Begin or end a trial. @param {boolean} on */
  setTrial(on) {
    if (on === !!this.trial) return;
    this.scenery.setTrying(on);
    for (const s of this.shown.values()) for (const j of s.extra?.jets ?? []) j.holder.visible = on;
    this.controls.maxDistance = on ? 60 : 34;
    if (on) {
      this.home();
      this.stood = { from: this.camera.position.clone(), to: this.controls.target.clone() };
      this.trial = { x: 0, z: 0, high: 0, yaw: 0, speed: 0, bank: 0, pitch: 0, go: 0, steer: 0, rise: 0, aim: this.deep ? 2 : 20 };
      this.gone = this.turned = this.rolled = 0;
      this.walker.begin(this.shown.values(), { x: 0, z: 0, yaw: 0, speed: 0, turning: 0 });
      const { radius } = this.extent();
      this.camera.position.set(-2.9, 1.25, 1.5).normalize().multiplyScalar(Math.max(9, radius * 4.1)).add(this.controls.target);
      return;
    }
    this.trial = null;
    this.home();
    this.puffs.clear();
    this.bubbles.clear();
    this.battery.rest(this.shown.values());
    for (const s of this.shown.values()) for (const m of s.moving) {
      if (m.move.how === "belt") runBelt(m, 0);
      for (const o of m.meshes) {
        o.position.set(...m.move.at);
        o.quaternion.identity();
        o.visible = true;
      }
    }
    if (this.stood) {
      this.camera.position.copy(this.stood.from);
      this.controls.target.copy(this.stood.to);
    }
  }

  /** Back in the works. */
  home() {
    this.holder.position.set(0, this.lift, 0);
    this.holder.rotation.set(0, 0, 0);
  }

  /** @param {number} dt @param {Trial} t */
  drive(dt, t) {
    const s = vehicleStats(this.vehicle);
    const { kind } = this.vehicle;
    const rough = kind === "air" ? 0 : this.scenery.rough(t.x, t.z);
    const top = s.speed * UNITS * (1 - rough * (1 - s.grit));
    // A slow one is soon at its best; a fast one takes a while.
    const pace = 1.5 / (1 + 0.035 * top);
    const was = t.speed;
    t.speed += (top * Math.max(-0.25, t.go) - t.speed) * ease(dt, t.go ? pace * 1.4 : 0.6);
    /** How hard it pulls away or slows. */
    const pull = (t.speed - was) / Math.max(1e-3, dt);
    const flies = kind !== "air" || t.high > 0.3;
    // A tail or a thruster can swing it round where it is.
    const swims = kind === "deep";
    // Turns tighter when slow; nothing turns on the spot but what is in the air.
    const grip = swims ? (0.4 + 0.6 * Math.min(1, Math.abs(t.speed) / 5)) * (t.speed < -0.2 ? -1 : 1) : kind === "air" ? 0.45 + 0.55 * Math.min(1, t.speed / 12) : Math.min(1, Math.abs(t.speed) / 5) * Math.sign(t.speed || 1);
    const rate = t.steer * grip * Math.min(1.5, 0.75 * s.turn) * (flies ? 1 : 0.4) * Math.min(1, 26 / Math.max(26, Math.abs(t.speed)) + 0.25);
    t.yaw += rate * dt;
    t.x += Math.cos(t.yaw) * t.speed * dt;
    t.z += Math.sin(t.yaw) * t.speed * dt;
    this.gone += t.speed * dt;
    if (kind !== "air" || t.high < 0.15) this.rolled += t.speed * dt;
    let [wantBank, wantPitch] = [0, 0];
    let y = this.lift;
    if (kind === "air") {
      const able = s.grit > 0 || this.airborne;
      t.aim = Math.max(0, Math.min(90, t.aim + t.rise * dt * (4 + 14 * s.grit)));
      // Wings want speed first.
      const holds = able ? (this.winged ? Math.min(1, Math.max(0, t.speed / Math.max(1, s.speed * UNITS) - 0.35) * 2.4) : 1) : 0;
      const climb = (t.aim * holds - t.high) * ease(dt, 0.35 + 0.9 * s.grit);
      t.high = Math.max(0, t.high + climb);
      wantBank = rate * (this.winged ? 0.75 : 0.16);
      wantPitch = Math.max(-0.35, Math.min(0.35, (climb / Math.max(1e-3, dt)) * (this.winged ? 0.03 : 0.008)));
      y += t.high + (this.winged ? 0 : 0.12 * Math.sin(this.time.value * 0.9)) * Math.min(1, t.high);
    } else if (swims) {
      // Down no further than its hull bears, never through the floor, and always under the surface.
      const floor = this.scenery.bed(t.x, t.z);
      const crush = SURFACE - s.depth * UNITS - this.lift;
      const roof = SURFACE - UNDER - this.lift - this.tallness;
      if (s.grit > 0) t.aim += t.rise * dt * (2.5 + 9 * s.grit);
      t.aim = Math.max(Math.max(floor, crush), Math.min(roof, t.aim));
      t.pressed = t.rise < 0 && t.aim <= crush + 0.01 && crush > floor;
      const climb = (t.aim - t.high) * ease(dt, 0.5 + 1.1 * s.grit);
      t.high = Math.max(floor, t.high + climb);
      wantBank = rate * 0.3;
      wantPitch = Math.max(-0.45, Math.min(0.45, (climb / Math.max(1e-3, dt)) * 0.07));
      y += t.high + 0.05 * Math.sin(this.time.value * 0.8);
    } else if (kind === "sea") {
      const at = (/** @type {number} */ ahead, /** @type {number} */ right) => this.scenery.swell(t.x + Math.cos(t.yaw) * ahead - Math.sin(t.yaw) * right, t.z + Math.sin(t.yaw) * ahead + Math.cos(t.yaw) * right);
      const [f, b, r, l] = [at(2, 0), at(-2, 0), at(0, 1), at(0, -1)];
      y += (f + b + r + l) / 4;
      wantPitch = Math.atan2(f - b, 4) + 0.05 * Math.min(1, t.speed / 25) * Math.max(0, t.go);
      wantBank = -Math.atan2(r - l, 2) * (1.25 - 0.7 * s.grit) + rate * 0.12;
      // On foils it comes up out of the water.
      if (this.vehicle.pieces.some((p) => p.kind === "foil")) y += 0.45 * Math.max(0, Math.min(1, t.speed / 25 - 0.25)) * (1 - rough);
    } else {
      const walks = this.walker.legs.length > 0;
      // Legs take up what wheels are thrown about by.
      const jolt = rough * Math.min(1, Math.abs(t.speed) / 6) * (1.1 - s.grit) * (walks ? 0.3 : 1);
      const j = this.gone;
      y += jolt * 0.09 * (Math.sin(j * 1.7) + Math.sin(j * 2.9 + 1)) + this.walker.bob;
      wantBank = jolt * 0.06 * Math.sin(j * 1.3 + 2) - rate * 0.05 * Math.min(1, Math.abs(t.speed) / 15) * (walks ? -1.6 : 1);
      wantPitch = jolt * 0.05 * Math.sin(j * 1.9) + Math.max(-0.05, Math.min(0.05, pull * 0.004));
    }
    t.bank += (wantBank - t.bank) * ease(dt, 4);
    t.pitch += (wantPitch - t.pitch) * ease(dt, 4);
    this.holder.position.set(t.x, y, t.z);
    this.holder.rotation.set(t.bank, -t.yaw, t.pitch, "YZX");
    this.walker.step(dt, { x: t.x, z: t.z, yaw: t.yaw, speed: t.speed, turning: rate });
    this.walker.pose(this.holder);
    this.fumes(dt, t, rough);
  }
  /** How far down its middle is, metres. */
  get depth() {
    return Math.max(0, SURFACE - this.holder.position.y) / UNITS;
  }
  /** How far it reaches above its own middle. */
  get tallness() {
    const { center, radius } = this.extent();
    return Math.max(0.5, Math.min(center.y + radius, 2.2));
  }
  /** Bubbles from whatever drives it, and now and then a breath let go. @param {number} dt @param {Trial} t */
  fizz(dt, t) {
    this.smokeIn -= dt;
    if (this.smokeIn > 0) return;
    this.smokeIn = 0.05;
    const some = (/** @type {number} */ v) => (Math.random() - 0.5) * v;
    const busy = Math.min(1, Math.abs(t.go) * 0.6 + Math.abs(t.speed) * 0.06);
    const bubble = (/** @type {THREE.Matrix4} */ m, /** @type {[number, number, number]} */ at, /** @type {number} */ size, /** @type {number} */ spread) => {
      v1.set(at[0] + some(0.2), at[1] + some(spread), at[2] + some(spread)).applyMatrix4(m);
      this.bubbles.puff(v1, [some(0.5), 0.55 + 0.7 * Math.random(), some(0.5)], { life: 1.8 + 1.4 * Math.random(), size: size * (0.4 + Math.random() ** 2), grow: 0.03, tint: [0.8, 0.95, 0.95], thick: 0.75 });
    };
    for (const s of this.shown.values()) {
      const { kind } = s.piece;
      for (const g of s.copies) {
        if (["screw", "waterjet", "thruster"].includes(kind) && Math.random() < busy) for (let k = 0; k < 2; k++) bubble(g.matrixWorld, [-0.45, 0, 0], 0.12, 0.5);
        else if ((kind === "fishtail" || kind === "flippers") && Math.random() < 0.3 * busy) bubble(g.matrixWorld, [-0.4, 0, 0.3], 0.09, 0.5);
        else if (["divebell", "aircask", "airtanks", "airmaker"].includes(kind) && Math.random() < 0.05) bubble(g.matrixWorld, [0, 0.1, 0], 0.13, 0.2);
        // Air let out of the tanks as it goes down, or blown in as it comes up.
        else if (kind === "ballasttank" && t.rise && Math.random() < 0.5) bubble(g.matrixWorld, [some(1.2), -0.35, 0], 0.13, 0.2);
      }
    }
    const { x, z } = this.holder.position;
    const low = this.holder.position.y - this.lift - this.scenery.bed(x, z);
    // Silt off the floor when it goes close over it.
    if (low < 1.4 && Math.abs(t.speed) > 2 && Math.random() < 0.5) this.puffs.puff(v1.set(x + some(1.5) - Math.cos(t.yaw) * 1.5, this.scenery.bed(x, z) + 0.15, z + some(1.5) - Math.sin(t.yaw) * 1.5), [some(0.6), 0.25, some(0.6)], { life: 2.4, size: 0.4, grow: 1.4, tint: [0.42, 0.42, 0.34], thick: 0.22 * this.scenery.deep.light.value });
  }
  /** Whether it is held up without speed. */
  get airborne() {
    return !this.winged;
  }
  get winged() {
    return !this.vehicle.pieces.some((p) => ["balloon", "gasbag", "rotor"].includes(p.kind));
  }

  /** Smoke from what burns, and dust or spray behind. @param {number} dt @param {Trial} t @param {number} rough */
  fumes(dt, t, rough) {
    if (this.deep) return this.fizz(dt, t);
    // A puff where each foot comes down.
    for (const f of this.walker.landed) this.puffs.puff(v1.copy(f).setY(0.05), [(Math.random() - 0.5) * 0.6, 0.35, (Math.random() - 0.5) * 0.6], { life: 0.8, size: 0.2, grow: 1.1, tint: [0.6, 0.5, 0.36], thick: 0.14 + 0.2 * rough });
    this.smokeIn -= dt;
    if (this.smokeIn > 0) return;
    this.smokeIn = 0.07;
    const { kind } = this.vehicle;
    const busy = 0.35 + 0.65 * Math.abs(t.go);
    const burning = this.vehicle.pieces.some((p) => vehiclePart(p.kind).gives.thirst);
    const jitter = (/** @type {number} */ s) => (Math.random() - 0.5) * s;
    for (const s of this.shown.values()) {
      const coal = s.piece.kind === "boiler" || s.piece.kind === "funnel";
      if (burning) {
        for (const m of s.extra.smokes) {
          for (const g of s.copies) {
            if (Math.random() > busy) continue;
            v1.set(...m.at).applyMatrix4(g.matrixWorld);
            const r = m.r * s.piece.size[0];
            this.puffs.puff(v1, [jitter(0.4), 1.3 + Math.random(), jitter(0.4)], { life: coal ? 2.4 : 0.9, size: r * (coal ? 4 : 2.4), grow: r * (coal ? 15 : 7), tint: coal ? [0.1, 0.1, 0.11] : [0.36, 0.36, 0.38], thick: coal ? 0.9 : 0.36 });
          }
        }
      }
      if (Math.abs(t.speed) < 1.5) continue;
      const k = vehiclePart(s.piece.kind);
      if (kind === "land" && k.foot && k.kind !== "leg") {
        for (const g of s.copies) {
          if (Math.random() > 0.22 + 0.3 * rough + Math.abs(t.speed) * 0.01) continue;
          v1.set(-0.4, -(k.box?.[1] ?? 0) * 0.95, 0).applyMatrix4(g.matrixWorld);
          this.puffs.puff(v1, [jitter(0.7), 0.35 + 0.4 * Math.random(), jitter(0.7)], { life: 1.1, size: 0.25, grow: 1.5, tint: [0.6, 0.5, 0.36], thick: 0.26 });
        }
      } else if (kind === "sea" && k.loft && s === this.hull) {
        const l = s.piece.size[0];
        for (const [x, z, w] of [[-0.48, 0.12, 1.2], [-0.48, -0.12, 1.2], [0.34, 0.36, 0.7], [0.34, -0.36, 0.7]]) {
          v1.set(x * l, 0, z * s.piece.size[2]).applyMatrix4(s.copies[0].matrixWorld);
          v1.y = this.scenery.swell(v1.x, v1.z) + 0.05;
          const out = v2.set(0, 0, Math.sign(z)).applyQuaternion(this.holder.quaternion);
          this.puffs.puff(v1, [out.x * 0.8 * w, 0.05, out.z * 0.8 * w], { life: 1.9, size: 0.3 * w, grow: 1.3 * w, tint: [0.93, 0.97, 0.98], thick: 0.4 * Math.min(1, t.speed / 9) });
        }
      }
    }
  }
  /** The biggest of its solids. */
  get hull() {
    let best = null;
    let most = 0;
    for (const s of this.shown.values()) {
      const v = vehiclePart(s.piece.kind).loft ? s.piece.size[0] * s.piece.size[1] * s.piece.size[2] : 0;
      if (v > most) [best, most] = [s, v];
    }
    return best;
  }

  /** Wheels turn with the way gone, screws with the engine, oars pull and sails breathe. @param {number} dt @param {Trial} t */
  move(dt, t) {
    const push = Math.abs(t.go) * 0.85 + 0.15;
    this.turned += dt * push * 9;
    const row = this.turned * 0.34;
    let i = 0;
    for (const s of this.shown.values()) {
      i++;
      const size = s.piece.size[0];
      const { kind } = s.piece;
      for (const m of s.moving) {
        const { how, axis, rate } = m.move;
        v1.set(...axis).normalize();
        if (how === "belt") runBelt(m, this.rolled / size);
        m.meshes.forEach((o, copy) => {
          if (["walk", "belt", "throw", "load", "kick", "whirl"].includes(how)) return;
          if (how === "roll") {
            o.quaternion.setFromAxisAngle(v1, (-this.rolled / (0.5 * size)) * rate);
            // The mirrored one of a pair is drawn the other way about.
            if (this.leading.has(s.piece.id)) o.quaternion.premultiply(q1.setFromAxisAngle(UP, -0.34 * t.steer * Math.sign(s.copies[copy].matrix.determinant())));
          }
          else if (how === "spin") o.quaternion.setFromAxisAngle(v1, -this.turned * rate);
          else if (how === "beat") o.quaternion.setFromAxisAngle(v1, rate * (0.35 + 0.65 * Math.min(1, Math.abs(t.speed) / 4 + Math.abs(t.go))) * Math.sin(this.turned * 0.55) - 0.3 * t.steer);
          else if (how === "sway") {
            const steers = kind === "rudder" || kind === "wheelseat";
            o.quaternion.setFromAxisAngle(v1, steers ? t.steer * (kind === "rudder" ? 0.5 : -0.9) : 0.08 * Math.sin(this.time.value * 1.1 + i));
          } else {
            // Forward clear of the water, then back through it.
            q1.setFromAxisAngle(UP, 0.5 * Math.sin(row));
            q2.setFromAxisAngle(AHEAD, -0.22 * Math.max(0, -Math.cos(row)) - 0.04);
            o.quaternion.copy(q1).multiply(q2);
          }
        });
      }
      for (const j of s.extra.jets) {
        j.s = size;
        burn(j, push * 0.9);
      }
    }
  }

  /** Every weapon that is ready fires. @returns {string[]} the kinds that did */
  fire() {
    return this.battery.fire(this.shown.values());
  }
  get armed() {
    return this.vehicle.pieces.some((p) => ARMS[p.kind]);
  }

  // ---- Each frame -------------------------------------------------------------------------------------------------

  /** @param {number} dt */
  live(dt) {
    this.time.value += dt;
    const { trial: t } = this;
    if (Number.isNaN(this.wantLift) && !this.held) this.wantLift = this.standing();
    if (!Number.isNaN(this.wantLift)) this.lift = this.fresh ? this.wantLift : this.lift + (this.wantLift - this.lift) * ease(dt, 9);
    const was = v2.copy(this.holder.position).clone();
    const yaw = t?.yaw ?? 0;
    if (t) {
      this.drive(dt, t);
      this.move(dt, t);
      this.holder.updateMatrixWorld(true);
      this.battery.step(dt, this.shown.values(), this.carried.set(Math.cos(t.yaw) * t.speed, 0, Math.sin(t.yaw) * t.speed), (p) => this.coatOf(p));
      // The eye goes along and comes round behind, from wherever the player has put it.
      const step = v1.copy(this.holder.position).sub(was);
      if (this.vehicle.kind !== "air" && !this.deep) step.y *= 0.3;
      this.controls.target.add(step);
      this.camera.position.add(step);
      const offset = v1.copy(this.camera.position).sub(this.controls.target).applyAxisAngle(UP, -(t.yaw - yaw));
      this.camera.position.copy(this.controls.target).add(offset);
    } else {
      this.home();
    }
    const { x, z } = this.holder.position;
    this.scenery.about(dt, x, z);
    this.scenery.sky.position.copy(this.camera.position);
    this.sun.target.position.set(x, 0.8 + (t?.high ?? 0), z);
    this.sun.position.copy(this.sun.target.position).add(v1.set(14, 19, 10));
    if (this.deep) this.gloom(dt, t ? this.holder.position.y - this.lift : 0);
    this.bubbles.update(dt, this.camera, this.height * this.renderer.getPixelRatio());
    this.puffs.update(dt, this.camera, this.height * this.renderer.getPixelRatio());
    this.controls.update();
    // Never under the ground or the water.
    const floor = this.vehicle.kind === "sea" ? this.scenery.swell(this.camera.position.x, this.camera.position.z) + 0.35 : this.deep ? this.scenery.bed(this.camera.position.x, this.camera.position.z) + 0.3 : 0.25;
    if (this.camera.position.y < floor) this.camera.position.y = floor;
  }
}
