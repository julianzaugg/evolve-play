// @ts-check
// The cheap form of the animals under the ship, for those past the number that have live bodies (herd-cast.js).
// Each species' body is stood in its rest pose and frozen, and every animal of it is an instance of that: many
// bodies for a few draws. Frozen, they do not step; walking, they bob and sway.
//
// Space: the planet frame. A frozen body is x ahead, y up, z right, one unit nose to tail, feet at 0.

import * as THREE from "three";
import { WornCreature } from "../3d/clay-parts/clay-view.js";
import { speciesBody } from "./species-bodies.js";

/** @typedef {import("../../core/space/biota.js").Species} Species */
/** @typedef {import("../../core/stages/space-surface.js").SpaceSurface} SpaceSurface */
/** @typedef {import("../3d/creature-mesh.js").CreatureMesh} CreatureMesh */

/** Most animals of one species drawn at once, and how many bodies are kept made. */
const EACH = 72;
const KEPT = 14;
/** Cells along a frozen body: how finely it is kept. */
const FINENESS = 72;

/**
 * @typedef {object} Body
 * @property {THREE.Group} group
 * @property {THREE.InstancedMesh[]} meshes
 * @property {THREE.InstancedBufferAttribute} place shared by all of them
 * @property {CreatureMesh} from whose materials they wear
 * @property {number} count
 * @property {number} triangles
 * @property {number} used
 */

const TO_SCENE = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
const v = new THREE.Vector3();

/** Whether an object and all it hangs from are shown. @param {THREE.Object3D} o */
function shown(o) {
  for (let p = /** @type {THREE.Object3D | null} */ (o); p; p = p.parent) if (!p.visible) return false;
  return true;
}

/**
 * A much lighter copy of a mesh: vertices that share a cell of a grid become one, and triangles that shrink
 * to nothing go. Coarse close up, but an animal seen from a ship is a few dozen pixels long.
 * @param {THREE.BufferGeometry} g its position is an array of its own
 * @param {number} cell side of a grid cell
 */
function lighten(g, cell) {
  const p = g.getAttribute("position");
  const n = p.count;
  const index = g.index;
  /** @type {Map<string, number>} */
  const cells = new Map();
  const to = new Uint32Array(n);
  /** @type {number[]} */
  const keep = [];
  for (let k = 0; k < n; k++) {
    const key = `${Math.round(p.getX(k) / cell)},${Math.round(p.getY(k) / cell)},${Math.round(p.getZ(k) / cell)}`;
    let c = cells.get(key);
    if (c === undefined) {
      c = keep.length;
      cells.set(key, c);
      keep.push(k);
    }
    to[k] = c;
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const size = a.itemSize;
    const data = new Float32Array(keep.length * size);
    keep.forEach((k, i) => {
      for (let q = 0; q < size; q++) data[i * size + q] = a.getComponent(k, q);
    });
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  /** @type {number[]} */
  const faces = [];
  const groups = g.groups.length ? g.groups : [{ start: 0, count: index ? index.count : n, materialIndex: 0 }];
  /** @type {Set<string>} */
  const seen = new Set();
  for (const s of groups) {
    const first = faces.length;
    for (let k = s.start; k < s.start + s.count; k += 3) {
      const a = to[index ? index.getX(k) : k];
      const b = to[index ? index.getX(k + 1) : k + 1];
      const c = to[index ? index.getX(k + 2) : k + 2];
      if (a === b || b === c || a === c) continue;
      const low = Math.min(a, b, c);
      const key = low === a ? `${a},${b},${c}` : low === b ? `${b},${c},${a}` : `${c},${a},${b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      faces.push(a, b, c);
    }
    if (g.groups.length) out.addGroup(first, faces.length - first, s.materialIndex);
  }
  out.setIndex(faces);
  return out;
}

/**
 * Freeze a creature: many bodies for a few draws.
 * @param {CreatureMesh} creature
 * @param {{ rest?: boolean, each?: number, fine?: number }} [how] `rest`: stood in its rest pose first, else just as it is; `each`: the most of it at once;
 *   `fine`: cells along it, which is how finely it is kept
 * @returns {Body}
 */
export function freeze(creature, { rest = true, each = EACH, fine = FINENESS } = {}) {
  if (rest) creature.restPose();
  creature.group.updateMatrixWorld(true);
  /** @type {{ geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[] }[]} */
  const pieces = [];
  const box = new THREE.Box3();
  creature.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !shown(o)) return;
    const from = /** @type {THREE.BufferGeometry} */ (o.geometry);
    const p = from.getAttribute("position");
    if (!p || !p.count) return;
    if (o instanceof THREE.SkinnedMesh) o.skeleton.update();
    const at = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) {
      o.getVertexPosition(k, v);
      v.applyMatrix4(o.matrixWorld).applyMatrix4(TO_SCENE);
      box.expandByPoint(v);
      v.toArray(at, k * 3);
    }
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(from.attributes)) if (!["position", "normal", "skinIndex", "skinWeight", "tangent"].includes(name)) g.setAttribute(name, a);
    g.setAttribute("position", new THREE.BufferAttribute(at, 3));
    if (from.index) g.setIndex(from.index);
    for (const s of from.groups) g.addGroup(s.start, s.count, s.materialIndex);
    pieces.push({ geometry: g, material: o.material });
  });
  const long = Math.max(1e-3, box.max.x - box.min.x);
  const fit = new THREE.Matrix4().makeScale(1 / long, 1 / long, 1 / long).multiply(new THREE.Matrix4().makeTranslation(-(box.max.x + box.min.x) / 2, -box.min.y, -(box.max.z + box.min.z) / 2));
  const place = new THREE.InstancedBufferAttribute(new Float32Array(each * 16), 16).setUsage(THREE.DynamicDrawUsage);
  const group = new THREE.Group();
  let triangles = 0;
  const meshes = pieces.map(({ geometry: whole, material }) => {
    // Small pieces (eyes, claws) keep a finer grid of their own.
    whole.computeBoundingBox();
    const size = /** @type {THREE.Box3} */ (whole.boundingBox).getSize(v).length();
    const geometry = lighten(whole, Math.max(long / (fine * 3.6), Math.min(long / fine, size / 14)));
    whole.dispose();
    geometry.applyMatrix4(fit);
    geometry.computeVertexNormals();
    triangles += (geometry.index ? geometry.index.count : geometry.getAttribute("position").count) / 3;
    const m = new THREE.InstancedMesh(geometry, material, each);
    m.instanceMatrix = place;
    m.count = 0;
    m.frustumCulled = false;
    group.add(m);
    return m;
  });
  return { group, meshes, place, from: creature, count: 0, triangles, used: 0 };
}

export class HerdView {
  /** @param {import("./species-bodies.js").SpeciesSkins} skins */
  constructor(skins) {
    this.group = new THREE.Group();
    this.skins = skins;
    /** @type {Map<string, Body>} */
    this.bodies = new Map();
    this.time = 0;
    this.light = new THREE.Vector3();
  }

  /** A species' frozen body, or null till its skin is made. @param {Species} species @returns {Body | null} */
  bodyOf(species) {
    const has = this.bodies.get(species.id);
    if (has) return has;
    const skin = this.skins.get(species);
    if (!skin) return null;
    const creature = new WornCreature(speciesBody(species).worn);
    creature.setSkin(skin);
    const body = freeze(creature);
    this.bodies.set(species.id, body);
    this.group.add(body.group);
    return body;
  }
  /** Start a frame. @param {number} dt */
  begin(dt) {
    this.time += dt;
    for (const b of this.bodies.values()) if (b) b.count = 0;
  }

  /**
   * Draw an animal here.
   * @param {Species} species
   * @param {THREE.Matrix4} at its place: x ahead, y up, z right, scaled to its length
   */
  put(species, at) {
    const b = this.bodyOf(species);
    if (!b || b.count >= EACH) return;
    at.toArray(b.place.array, b.count * 16);
    b.count++;
    b.used = this.time;
  }

  /** Finish a frame. @param {THREE.Vector3} sun towards it @param {THREE.Camera} camera */
  end(sun, camera) {
    this.light.copy(sun).negate();
    for (const b of this.bodies.values()) {
      if (!b) continue;
      b.group.visible = b.count > 0;
      if (!b.count) continue;
      b.place.needsUpdate = true;
      for (const m of b.meshes) m.count = b.count;
      b.from.setLight(this.light, camera);
    }
    if (this.bodies.size <= KEPT) return;
    for (const [id, b] of this.bodies) {
      if (!b || this.time - b.used < 30) continue;
      b.group.removeFromParent();
      for (const m of b.meshes) m.geometry.dispose();
      b.from.dispose();
      this.bodies.delete(id);
      break;
    }
  }
}
