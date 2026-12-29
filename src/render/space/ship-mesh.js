// @ts-check
// The ship's body, built from its design (src/core/space/ship.js): the same pieces, sections and places the
// stats are worked out from. In the yard each piece is a mesh of its own (yard-view.js); in flight the ship is
// one painted mesh, its glass, its flames and its lights.
//
// Space: x ahead, y up, z right; a ship is about one unit long.

import * as THREE from "three";
import { copiesOf, formOf } from "../../core/build/pieces.js";
import { shipPart } from "../../core/space/ship-parts.js";
import { PaintedKit, finishMaterial } from "../build/finish.js";
import { loftGeometry } from "../build/loft-mesh.js";
import { atRest, coatWith, glassMaterial, glowSprite, standing } from "../build/piece-mesh.js";
import { kickAt } from "../build/shots.js";
import { MAIN, SECOND, partMesh } from "./ship-part-meshes.js";

export { glassMaterial, glowSprite, glowTexture } from "../build/piece-mesh.js";

/** @typedef {import("../../core/space/ship.js").ShipDesign} ShipDesign */
/** @typedef {import("../../core/space/ship.js").ShipPaint} ShipPaint */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../../core/build/pieces.js").Copy} Copy */
/** @typedef {import("../build/maker.js").PartExtras} PartExtras */

// Drawn with the see-through things, after the clouds, so a cloud between the eye and the ship never hides it;
// it still writes depth, so hills do.
const OVER_CLOUDS = 5;
const skin = finishMaterial({ transparent: true });
const glass = glassMaterial();

/**
 * A weapon on a ship: where it lets go, in the ship's body; the barrels of it that move; and seconds since it last fired.
 * @typedef {{ kind: string, mouths: { at: THREE.Vector3, way: THREE.Vector3 }[], bits: { geometry: THREE.BufferGeometry, move: import("../build/maker.js").Move, place: THREE.Matrix4, mesh?: THREE.Mesh, rest?: { at: THREE.Vector3, turn: THREE.Quaternion, along: THREE.Vector3 } }[], fired: number, whirl: number, round: number }} Gun
 */
const spun = new THREE.Quaternion();
const axis = new THREE.Vector3();

/** @type {PartExtras} */
const BARE = Object.freeze({ glass: [], jets: [], lens: null, lights: [] });

/**
 * A piece in its own space, at its own size: a solid drawn out, a fitting at size 1.
 * @param {Piece} p @param {number} [fine]
 * @returns {{ kit: PaintedKit } & PartExtras}
 */
export function pieceMesh(p, fine = 1) {
  const k = shipPart(p.kind);
  if (!k.loft) return partMesh(p.kind, p.form[0], p.form[1]);
  return { kit: new PaintedKit().add(loftGeometry(k.loft, formOf(p), fine), { main: MAIN, second: SECOND, finish: 0 }), ...BARE };
}

/** Where a copy of a piece stands. @param {Piece} p @param {Copy} c @param {THREE.Matrix4} [out] */
export const placeOfCopy = (p, c, out) => standing(p, c, shipPart(p.kind), out);

/**
 * What a piece is painted with: the ship's colours where it has none of its own, in place of the two markers.
 * @param {ShipPaint} paint @param {Piece} p
 */
export const painter = (paint, p) => coatWith({ main: p.coat?.main ?? paint.main, second: p.coat?.second ?? paint.second, glow: paint.glow, finish: p.coat?.finish ?? paint.finish });

/**
 * A whole ship in one: scaled to about one unit, its middle at the origin.
 * @param {ShipDesign} d
 */
function shipOf(d) {
  const kit = new PaintedKit();
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  /** @type {{ mesh: ReturnType<typeof pieceMesh>, place: THREE.Matrix4, paint: ReturnType<typeof painter>, kind: string }[]} */
  const all = [];
  for (const p of d.pieces) {
    const mesh = pieceMesh(p, 0.7);
    const paint = painter(d.paint, p);
    for (const c of copiesOf(p, shipPart(p.kind))) {
      const place = placeOfCopy(p, c);
      all.push({ mesh, place, paint, kind: p.kind });
      // Thin things sticking out do not make a ship big.
      if (shipPart(p.kind).tab !== "details") for (const part of atRest(mesh).parts) for (let i = 0; i < part.position.length; i += 30) box.expandByPoint(v.fromArray(part.position, i).applyMatrix4(place));
    }
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, -0.3, -1), new THREE.Vector3(1, 0.3, 1));
  const size = box.getSize(new THREE.Vector3());
  // Broad and tall ships count for their breadth too, so all look about as big.
  const scale = 1 / Math.max(size.x, 0.86 * size.z, 1.3 * size.y);
  const fit = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(box.getCenter(new THREE.Vector3()).negate()));
  /** @type {THREE.BufferGeometry[]} */
  const panes = [];
  /** @type {{ place: THREE.Matrix4, r: number }[]} */
  const jets = [];
  /** @type {{ at: THREE.Vector3, r: number }[]} */
  const lights = [];
  /** @type {Gun[]} */
  const guns = [];
  /** @type {THREE.Vector3 | null} */
  let lens = null;
  for (const { mesh, place, paint, kind } of all) {
    const m = fit.clone().multiply(place);
    const s = v.setFromMatrixColumn(m, 0).length();
    kit.addKit(mesh.kit, m, paint);
    // Its weapons: where each lets go, and the barrels that move, which are drawn by themselves.
    if (mesh.muzzles || mesh.moves) guns.push({ kind, mouths: (mesh.muzzles ?? []).map(({ at, way }) => ({ at: new THREE.Vector3(...at).applyMatrix4(m), way: new THREE.Vector3(...way).transformDirection(m) })), bits: [], fired: Infinity, whirl: 0, round: 0 });
    for (const move of mesh.moves ?? []) {
      const geometry = new PaintedKit().addKit(move.kit, new THREE.Matrix4(), paint).build();
      guns[guns.length - 1].bits.push({ geometry, move, place: m.clone().multiply(new THREE.Matrix4().makeTranslation(...move.at)) });
    }
    for (const g of mesh.glass) panes.push(g.clone().applyMatrix4(m));
    for (const j of mesh.jets) jets.push({ place: m.clone().multiply(new THREE.Matrix4().makeTranslation(...j.at)), r: j.r });
    for (const l of mesh.lights) lights.push({ at: new THREE.Vector3(...l.at).applyMatrix4(m), r: l.r * s });
    if (mesh.lens) {
      const at = new THREE.Vector3(...mesh.lens).applyMatrix4(m);
      // The beam leaves from the lowest of them.
      if (!lens || at.y < lens.y) lens = at;
    }
  }
  return { geometry: kit.build(), panes, jets, lights, guns, lens: lens ?? new THREE.Vector3(0, (-size.y * scale) / 2, 0) };
}

const FLAME_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLAME_FRAGMENT = /* glsl */ `
uniform vec3 uColour; uniform float uTime; varying vec2 vUv;
void main() {
  // uv.y runs from the tail (0) to the nozzle (1).
  float flick = 0.85 + 0.15 * sin(uTime * 38.0 + vUv.y * 14.0);
  float a = pow(vUv.y, 1.6) * flick;
  gl_FragColor = vec4(mix(uColour, vec3(1.0), pow(vUv.y, 5.0)) * a, a);
}`;

/** A flame along -x from the origin, one unit long and one wide. */
const flameGeometry = new THREE.CylinderGeometry(1, 0.12, 1, 16, 1, true).translate(0, -0.5, 0).rotateZ(-Math.PI / 2);

/** @param {number} colour @param {{ value: number }} time */
export const flameMaterial = (colour, time) =>
  new THREE.ShaderMaterial({ uniforms: { uColour: { value: new THREE.Color(colour) }, uTime: time }, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
export { flameGeometry };

export class ShipMesh {
  /** @param {ShipDesign} design */
  constructor(design) {
    this.group = new THREE.Group();
    /** Tilts with the turn, inside the group that is placed. */
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.time = { value: 0 };
    this.bank = 0;
    this.setDesign(design);
  }

  /** @param {ShipDesign} design */
  setDesign(design) {
    this.clear();
    this.design = design;
    const { geometry, panes, jets, lights, guns, lens } = shipOf(design);
    this.lens = lens;
    this.guns = guns;
    this.turnOf = 0;
    const hull = new THREE.Mesh(geometry, skin);
    hull.renderOrder = OVER_CLOUDS;
    this.body.add(hull);
    for (const bit of guns.flatMap((g) => g.bits)) {
      const mesh = new THREE.Mesh(bit.geometry, skin);
      mesh.renderOrder = OVER_CLOUDS;
      bit.place.decompose(mesh.position, mesh.quaternion, mesh.scale);
      bit.mesh = mesh;
      bit.rest = { at: mesh.position.clone(), turn: mesh.quaternion.clone(), along: new THREE.Vector3().setFromMatrixColumn(bit.place, 0) };
      this.body.add(mesh);
    }
    for (const g of panes) {
      const pane = new THREE.Mesh(g, glass);
      pane.renderOrder = OVER_CLOUDS + 1;
      this.body.add(pane);
    }
    this.flameMaterial = flameMaterial(design.paint.glow, this.time);
    /** @type {{ flame: THREE.Object3D, mesh: THREE.Mesh, glow: THREE.Sprite, r: number, s: number }[]} */
    this.jets = jets.map(({ place, r }) => {
      const flame = new THREE.Group();
      place.decompose(flame.position, flame.quaternion, flame.scale);
      const mesh = new THREE.Mesh(flameGeometry, this.flameMaterial);
      const glow = glowSprite(design.paint.glow);
      mesh.renderOrder = glow.renderOrder = OVER_CLOUDS + 2;
      flame.add(mesh);
      glow.position.copy(flame.position);
      this.body.add(flame, glow);
      return { flame, mesh, glow, r, s: Math.abs(flame.scale.x) };
    });
    for (const l of lights) {
      const s = glowSprite(design.paint.glow);
      s.position.copy(l.at);
      s.scale.setScalar(l.r * 2.4);
      s.material.opacity = 0.7;
      s.renderOrder = OVER_CLOUDS + 2;
      this.body.add(s);
    }
  }

  /**
   * @param {number} dt
   * @param {number} push 0..1 how hard the engines work
   * @param {number} turn -1..1 how hard it turns, right positive
   */
  update(dt, push, turn) {
    this.time.value += dt;
    this.bank += (turn - this.bank) * Math.min(1, dt * 5);
    this.body.rotation.set(this.bank * 0.7, 0, -push * 0.1);
    this.body.position.y = Math.sin(this.time.value * 1.6) * 0.012;
    for (const j of this.jets ?? []) burn(j, push);
    for (const g of this.guns ?? []) {
      if (!g.bits.length || (g.fired > 4 && !g.whirl)) continue;
      g.fired += dt;
      for (const { mesh, move, rest } of g.bits) {
        if (!mesh || !rest) continue;
        if (move.how === "whirl") {
          // Kept going while it fires, and a while running down.
          g.whirl = g.fired < 0.4 ? 1 : g.whirl * Math.exp(-2.2 * dt);
          if (g.whirl < 0.01) g.whirl = 0;
          g.round += move.rate * g.whirl * dt;
          mesh.quaternion.copy(rest.turn).multiply(spun.setFromAxisAngle(axis.set(...move.axis), g.round));
        } else if (move.how === "kick") mesh.position.copy(rest.at).addScaledVector(rest.along, -move.rate * kickAt(g.fired));
      }
    }
  }

  /**
   * One of its weapons of these kinds goes off, each mouth in its turn. @param {readonly string[]} kinds
   * @returns {{ kind: string, at: THREE.Vector3, way: THREE.Vector3 } | null} from where and which way, in the scene; null if it has none
   */
  shoot(kinds) {
    // Every weapon's first mouth, then every one's second: the sides take turns.
    const can = (this.guns ?? []).filter((g) => kinds.includes(g.kind));
    const all = can.flatMap((g) => g.mouths.map((m, k) => ({ g, m, k }))).sort((a, b) => a.k - b.k);
    if (!all.length) return null;
    const { g, m } = all[(this.turnOf = ((this.turnOf ?? 0) + 1) % 5040) % all.length];
    g.fired = 0;
    return { kind: g.kind, ...this.mouthOf(m) };
  }
  /** Where a beam of these weapons leaves the ship now, in the scene. @param {readonly string[]} kinds */
  mouth(kinds) {
    const g = this.guns?.find((q) => kinds.includes(q.kind));
    return g ? this.mouthOf(g.mouths[0]) : null;
  }
  /** @param {{ at: THREE.Vector3, way: THREE.Vector3 }} m */
  mouthOf(m) {
    this.group.updateWorldMatrix(true, true);
    return { at: m.at.clone().applyMatrix4(this.body.matrixWorld), way: m.way.clone().transformDirection(this.body.matrixWorld) };
  }

  clear() {
    for (const o of [...this.body.children]) {
      this.body.remove(o);
      if (o instanceof THREE.Mesh) o.geometry.dispose();
      if (o instanceof THREE.Sprite) o.material.dispose();
    }
    this.flameMaterial?.dispose();
  }
}

/** Draw a flame for how hard its engine works. @param {{ mesh: THREE.Mesh, glow: THREE.Sprite, r: number, s: number }} j @param {number} push 0..1 */
export function burn(j, push) {
  j.mesh.scale.set(j.r * (1.2 + push * 6.5), j.r * 0.82, j.r * 0.82);
  j.glow.scale.setScalar(j.r * j.s * (2.6 + push * 2.6));
}

/** How brightly built things catch the light in every view of the game: less by night. @param {number} day 0..1 */
export const setStudio = (day) => (skin.userData.uniforms.uStudio.value = 0.25 + 0.75 * day);

/** The light the ship and the things people build are seen by, from a sun and the sky. */
export function clayLights() {
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
  const sky = new THREE.HemisphereLight(0xcfe0ff, 0x6b5a48, 1.25);
  return { sun, sky };
}
