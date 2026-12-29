// @ts-check
// The yard: the ship being built hangs over a ring in space (`PieceView` shows it and picks from it), its engines
// burning low, and is flown on the spot for a test. Render-side only.
//
// Space: the ship's own (x ahead, y up, z right) within `holder`, which keeps its middle over the ring.

import * as THREE from "three";
import { shipPart } from "../../core/space/ship-parts.js";
import { PaintedKit, TRIM, finishMaterial } from "../build/finish.js";
import { PieceView } from "../build/piece-view.js";
import { Puffs } from "../build/puffs.js";
import { Battery, SHIP_ARMS, Shots } from "../build/shots.js";
import { burn, flameGeometry, flameMaterial, glowSprite, painter, pieceMesh } from "./ship-mesh.js";
import { makeSky } from "./yard-sky.js";

/** @typedef {import("../../core/space/ship.js").ShipDesign} ShipDesign */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../build/piece-view.js").Hit} Hit */
/** `extra` holds its flames. @typedef {import("../build/piece-view.js").Shown} Shown */
/** @typedef {{ mesh: THREE.Mesh, glow: THREE.Sprite, r: number, s: number }} Jet */

/** How low the ring lies, and how wide it is. */
const RING_Y = -1.35;
const RING = 2.6;

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

export class YardView extends PieceView {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    super(canvas);
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 16;
    this.sky = makeSky();
    this.scene.add(this.sky.mesh);

    this.key = new THREE.DirectionalLight(0xfff1de, 2.7);
    this.key.position.set(3, 7, 4.5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    for (const k of /** @type {const} */ (["left", "bottom"])) this.key.shadow.camera[k] = -3.6;
    for (const k of /** @type {const} */ (["right", "top"])) this.key.shadow.camera[k] = 3.6;
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight(0x7fe0ff, 1.5);
    rim.position.set(-5, 1.5, -5);
    // The ring's own light, from below.
    const under = new THREE.PointLight(0x7ff0ff, 9, 9, 1.6);
    under.position.set(0, RING_Y - 0.4, 0);
    this.scene.add(this.key, rim, under, new THREE.HemisphereLight(0xbcd4ff, 0x2f4a52, 1.05));

    this.ring = makeRing();
    this.scene.add(this.ring);
    this.time = { value: 0 };
    this.flame = flameMaterial(0xffffff, this.time);
    /** Where the ship's middle is, which the view keeps over the ring; null keeps it where it is. @type {THREE.Vector3 | null} */
    this.middle = new THREE.Vector3();
    this.push = 0;
    /** The test flight, while it is on. @type {{ yaw: number, bank: number, pitch: number, rate: number, speed: number } | null} */
    this.flight = null;
    /** The heading the eye has followed so far. */
    this.flown = 0;
    this.puffs = new Puffs();
    this.shots = new Shots(this.material, this.flame, this.puffs, null);
    this.battery = new Battery(SHIP_ARMS, this.shots);
    this.scene.add(this.shots.group, this.puffs.points);
  }

  /** Begin or end a test flight. @param {number | null} rate how fast the ship is, or null to come back to the ring */
  setFlight(rate) {
    if ((rate !== null) === (this.flight !== null)) return;
    if (rate === null) {
      this.flight = null;
      this.battery.rest(this.shown.values());
      this.puffs.clear();
      if (this.stood) this.camera.position.copy(this.stood);
      return;
    }
    this.stood = this.camera.position.clone();
    this.flight = { yaw: 0, bank: 0, pitch: 0, rate, speed: 0 };
    this.flown = 0;
    this.camera.position.set(-6.4, 2.3, 3.4);
  }

  // ---- The ship --------------------------------------------------------------------------------------

  /** @param {string} kind */
  kindOf(kind) {
    return shipPart(kind);
  }
  /** @param {Piece} p */
  meshOf(p) {
    return pieceMesh(p);
  }
  /** @param {Piece} p */
  coatOf(p) {
    return painter(/** @type {ShipDesign} */ (this.design).paint, p);
  }
  paintKey() {
    const { paint } = /** @type {ShipDesign} */ (this.design);
    this.flame.uniforms.uColour.value.set(paint.glow);
    return `${paint.main}/${paint.second}/${paint.glow}/${paint.finish}`;
  }
  glowNow() {
    return /** @type {ShipDesign} */ (this.design).paint.glow;
  }

  /** Its flames. @param {THREE.Group} g @param {import("../build/maker.js").PartMesh} mesh @param {Shown} s */
  dress(g, mesh, s) {
    s.extra ??= [];
    for (const j of mesh.jets) {
      const holder = new THREE.Group();
      holder.position.set(...j.at);
      const flame = new THREE.Mesh(flameGeometry, this.flame);
      const sprite = glowSprite(this.glowNow());
      flame.renderOrder = sprite.renderOrder = 3;
      flame.userData.flame = true;
      holder.add(flame, sprite);
      g.add(holder);
      s.extra.push({ mesh: flame, glow: sprite, r: j.r, s: 1 });
    }
  }
  /** @param {Shown} s @param {Piece} p @param {import("../../core/build/pieces.js").PieceKind} k */
  placed(s, p, k) {
    for (const j of /** @type {Jet[]} */ (s.extra)) j.s = k.loft ? 1 : p.size[0];
  }

  // ---- Each frame ----------------------------------------------------------------------------------------

  /** Every weapon that is ready fires. @returns {string[]} the kinds that did */
  fire() {
    this.battery.colour.value.set(this.glowNow());
    return this.battery.fire(this.shown.values());
  }
  get armed() {
    return /** @type {ShipDesign} */ (this.design).pieces.some((p) => SHIP_ARMS[p.kind]);
  }

  /** @param {number} dt */
  live(dt) {
    this.time.value += dt;
    this.sky.time.value += dt;
    const f = this.flight;
    if (this.middle) this.holder.position.lerp(v1.copy(this.middle).negate(), Math.min(1, dt * 7));
    if (f) {
      this.holder.rotation.set(f.bank, -f.yaw, f.pitch, "YZX");
      this.holder.position.set(0, 0, 0);
      this.holder.rotation.order = "YZX";
      v1.copy(this.middle ?? v2.set(0, 0, 0)).applyEuler(this.holder.rotation);
      this.holder.position.copy(v1).negate();
    } else {
      this.holder.rotation.set(0, 0, 0);
      if (!this.middle) v1.set(0, 0, 0);
      this.holder.position.y += Math.sin(this.time.value * 1.3) * 0.0004;
    }
    this.ring.visible = !f;
    const want = f ? 0.25 + 0.75 * f.speed : 0.06;
    this.push += (want - this.push) * Math.min(1, dt * 4);
    for (const s of this.shown.values()) for (const j of s.extra) burn(j, this.push);
    if (f) {
      this.holder.updateMatrixWorld(true);
      // It is flown on the spot: the sky goes by, and what it fires goes on from there.
      this.battery.step(dt, this.shown.values(), v2.set(0, 0, 0), (p) => this.coatOf(p));
      this.puffs.update(dt, this.camera, this.height * this.renderer.getPixelRatio());
    }
    this.sky.fly(dt, f ? f.speed * f.rate : 0, f ? f.yaw : 0);
    if (f) {
      // The eye goes round with the ship, from wherever the player has put it.
      this.camera.position.applyAxisAngle(v1.set(0, 1, 0), this.flown - f.yaw);
      this.flown = f.yaw;
    }
    this.controls.update();
    this.sky.mesh.position.copy(this.camera.position);
  }
}

/** The ring the ship hangs over: heavy plates in two tiers, with lit slabs let into it. */
function makeRing() {
  const kit = new PaintedKit();
  const plate = { main: new THREE.Color(0x5f7176), second: new THREE.Color(0x3a484d), finish: 4 };
  const pale = { main: new THREE.Color(0x788b90), second: new THREE.Color(0x3a484d), finish: 4 };
  const lit = { main: new THREE.Color(0x1f9aa0), second: new THREE.Color(0x1f9aa0), finish: TRIM.glow };
  const dark = { main: new THREE.Color(0x151c20), second: new THREE.Color(0x151c20), finish: TRIM.dark };
  /** A bent slab. @param {number} from @param {number} to angles @param {number} r0 @param {number} r1 @param {number} low @param {number} tall */
  const slab = (from, to, r0, r1, low, tall) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, from, to, false);
    s.absarc(0, 0, r0, to, from, true);
    s.closePath();
    const b = 0.018;
    return new THREE.ExtrudeGeometry(s, { depth: tall - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 14 }).rotateX(-Math.PI / 2).translate(0, low + b, 0);
  };
  const step = (Math.PI * 2) / 16;
  for (let k = 0; k < 16; k++) {
    const a = k * step;
    kit.add(slab(a + 0.012, a + step - 0.012, RING - 0.16, RING + 0.16, RING_Y - 0.2, 0.22), k % 2 ? plate : pale);
    kit.add(slab(a + step * 0.44, a + step * 0.56, RING - 0.19, RING + 0.19, RING_Y - 0.22, 0.27), dark);
  }
  // Three landings, each with lit slabs between ribs.
  for (const [middle, wide] of [[0.35, 0.62], [2.5, 0.46], [4.3, 0.54]]) {
    kit.add(slab(middle - wide, middle + wide, RING - 0.42, RING - 0.1, RING_Y - 0.12, 0.1), plate);
    const n = 3;
    for (let k = 0; k < n; k++) {
      const a = middle + ((k - (n - 1) / 2) * 2 * wide) / n;
      kit.add(slab(a - 0.1, a + 0.1, RING - 0.12, RING + 0.12, RING_Y - 0.02, 0.07), lit);
      for (const s of [-1, 1]) kit.add(slab(a + s * 0.125 - 0.02, a + s * 0.125 + 0.02, RING - 0.2, RING + 0.2, RING_Y - 0.16, 0.24), dark);
    }
  }
  const ring = new THREE.Mesh(kit.build(), finishMaterial());
  ring.receiveShadow = true;
  return ring;
}
