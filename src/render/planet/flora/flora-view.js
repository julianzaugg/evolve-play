// @ts-check
// Draws the plants of the terrain chunks on show: one draw call for each species at each level of detail,
// its instances gathered from the chunks whenever those change or the camera has moved enough to matter.
// Render-side only; which plants there are, and where, comes from the world (src/core/flora.js).

import * as THREE from "three";
import { Rng } from "../../../core/rng.js";
import { CLUMP_FLOATS, CLUMPS, PLANT_FLOATS, ROCK_KINDS, clumpSpread, packReach, plantSpread } from "./chunk-flora.js";
import { clearingsNear, copyClear, sameClearings } from "./clearings.js";
import {
  CLUMP_FRAGMENT,
  CLUMP_VERTEX,
  PLANT_DEPTH_FRAGMENT,
  PLANT_DEPTH_VERTEX,
  PLANT_FRAGMENT,
  PLANT_VERTEX,
} from "./flora-shaders.js";
import { ROCK_SHAPES } from "../../../core/rocks.js";
import { buildGrove, buildPlant, buildRock, PLANT_LODS } from "./plant-mesh.js";

/** @typedef {import("./chunk-flora.js").ChunkFlora} ChunkFlora */
/** @typedef {import("./clearings.js").Clearing} Clearing */

/**
 * Distances, in world units, at which each layer (trees, shrubs, low plants, then rocks) changes to its next level of
 * detail, each change spread from the first number to the second; and where its plants shrink away.
 */
export const DETAIL = Object.freeze([
  { steps: [[42, 56], [150, 190]], gone: [760, 980] },
  { steps: [[24, 32], [72, 92]], gone: [150, 205] },
  { steps: [[12, 17], [36, 46]], gone: [80, 112] },
  // Rocks.
  { steps: [[16, 22], [60, 80]], gone: [240, 330] },
]);
/**
 * How far trees are drawn one by one, as a share of what DETAIL says: near the ground closer trees hide the
 * rest, so groves take over sooner; from above, all the way.
 * @param {number} altitude world units
 */
export function treeReach(altitude) {
  const t = Math.max(0, Math.min(1, (altitude - 25) / 325));
  return 0.55 + 0.45 * t * t * (3 - 2 * t);
}

const sphere = new THREE.Sphere();
/** Room for one plant, to ask whether it stands clear. */
const spare = new Float32Array(PLANT_FLOATS);

/** The widest a crown or a grove reaches from its foot, world units. */
const WIDEST = 64;

/** Cosine of how far the camera may turn before plants are gathered again: about 4 degrees. */
const TURNED = 0.9976;

/** Distances over which groves come in and go out, per size in CLUMPS. */
const GROVES = [
  [740, 1000, 1900, 2250],
  [1900, 2250, 0, 0],
];

/**
 * Open country about a place (creature-glade.js): how open it is so far from its middle, whether a plant of a layer stands
 * there by its own number, and what share of its size it is.
 * @typedef {{ dir: ArrayLike<number>, radius: number, ends: number, open: (far: number) => number, stands: (layer: number, own: number, open: number) => boolean, statureOf: (layer: number, open: number) => number }} Glade
 */

/**
 * @typedef {object} Batch
 * @property {THREE.Mesh} mesh
 * @property {THREE.Mesh} shadow the same instances as the sun sees them
 * @property {THREE.InstancedInterleavedBuffer} buffer
 * @property {number} count
 * @property {number} floats per instance
 */

export class FloraView {
  /** @param {Record<string, { value: any }>} uniforms the planet's shared uniforms */
  constructor(uniforms) {
    this.uniforms = uniforms;
    this.group = new THREE.Group();
    // Before the ground, the nearest first: what a plant hides is then never shaded.
    this.group.renderOrder = -1;
    /** Drawn from the sun's side with the terrain's shadows. */
    this.shadowScene = new THREE.Scene();
    /** @type {Map<number, Batch>} by species times level of detail */
    this.batches = new Map();
    /** @type {Batch[]} one a clump size */
    this.groves = [];
    /** @type {readonly import("../../../core/plants.js").PlantSpecies[]} */
    this.species = [];
    /** @type {import("../../../core/planet.js").PlanetLook | null} */
    this.look = null;
    /** Where the camera was when plants were last gathered, and how far it may go before the next time. */
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.slack = 2;
    this.stale = true;
    /** Which way the camera looked when plants were last gathered. */
    this.facing = new THREE.Vector3();
    this.reach = 1;
    /** Ground that is built on, where nothing is drawn. @type {readonly Clearing[]} */
    this.clearings = [];
    /** Plants that stand by a stage's word and not by the world's: see `plant`. @type {{ flora: ChunkFlora, centre: [number, number, number], bound: number, high: number }[]} */
    this.planted = [];
    /** Country a stage has opened up: which plants stand about a place, and how big. Null for the world as it grows. @type {Glade | null} */
    this.glade = null;
    uniforms.uReach = { value: 1 };
    this.shown = 0;
    this.visible = true;
    this.seed = "";
    this.materials = DETAIL.map(({ steps, gone }) =>
      Array.from({ length: PLANT_LODS }, (_, lod) => {
        const from = lod > 0 ? steps[lod - 1] : [0, 0];
        const to = lod < PLANT_LODS - 1 ? steps[lod] : [1e9, 1e9 + 1];
        const own = { uBand: { value: new THREE.Vector4(from[0], from[1], to[0], to[1]) }, uGone: { value: new THREE.Vector2(gone[0], gone[1]) }, uTree: { value: gone[1] > 500 ? 1 : 0 } };
        const shared = { ...uniforms, ...own };
        return {
          near: lod > 0 ? from[0] : 0,
          far: lod < PLANT_LODS - 1 ? to[1] : gone[1] / 0.86,
          body: new THREE.ShaderMaterial({ uniforms: shared, vertexShader: PLANT_VERTEX, fragmentShader: PLANT_FRAGMENT, side: THREE.DoubleSide }),
          depth: new THREE.ShaderMaterial({ uniforms: shared, vertexShader: PLANT_DEPTH_VERTEX, fragmentShader: PLANT_DEPTH_FRAGMENT, side: THREE.DoubleSide }),
        };
      }),
    );
    this.groveMaterials = GROVES.map((band) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, uBand: { value: new THREE.Vector4(...band) }, uNearGrove: { value: band[3] ? 1 : 0 } }, vertexShader: CLUMP_VERTEX, fragmentShader: CLUMP_FRAGMENT }));
  }

  /**
   * Another world: let its last one's plants go.
   * @param {import("../../../core/flora.js").Flora} flora
   */
  reset(flora) {
    this.clear();
    this.species = flora.species;
    this.look = flora.surface.params.look;
    this.stale = true;
    this.seed = flora.surface.world.seed;
    if (!flora.species.length) return;
    for (const material of this.groveMaterials) this.groves.push(this.makeBatch(buildGrove(new Rng(flora.surface.world.seed).fork("grove")), material, null, CLUMP_FLOATS, [["iPlace", 4], ["iForm", 3], ["iColour", 3], ["iMorph", 2]]));
    for (const b of this.groves) b.mesh.renderOrder = PLANT_LODS;
  }

  clear() {
    for (const b of [...this.batches.values(), ...this.groves]) {
      this.group.remove(b.mesh);
      this.shadowScene.remove(b.shadow);
      b.mesh.geometry.dispose();
    }
    this.batches.clear();
    this.groves = [];
    this.shown = 0;
  }

  /**
   * @param {import("./plant-mesh.js").PlantGeometry} shape
   * @param {THREE.ShaderMaterial} material
   * @param {THREE.ShaderMaterial | null} depth
   * @param {number} floats
   * @param {[string, number][]} fields
   * @returns {Batch}
   */
  makeBatch(shape, material, depth, floats, fields) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(shape.position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(shape.normal, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(shape.color, 4, true));
    geometry.setAttribute("sway", new THREE.BufferAttribute(shape.sway, 4));
    geometry.setAttribute("skin", new THREE.BufferAttribute(shape.skin, 4));
    geometry.setIndex(new THREE.BufferAttribute(shape.index, 1));
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, material);
    const shadow = new THREE.Mesh(geometry, depth ?? material);
    mesh.frustumCulled = shadow.frustumCulled = false;
    mesh.visible = shadow.visible = false;
    this.group.add(mesh);
    if (depth) this.shadowScene.add(shadow);
    /** @type {Batch & { fields: [string, number][] }} */
    const batch = { mesh, shadow, buffer: /** @type {any} */ (null), count: 0, floats, fields };
    this.resize(batch, 64);
    return batch;
  }

  /**
   * Room for more instances.
   * @param {any} batch
   * @param {number} capacity
   */
  resize(batch, capacity) {
    const old = batch.buffer?.array;
    const array = new Float32Array(capacity * batch.floats);
    if (old) array.set(old.subarray(0, batch.count * batch.floats));
    batch.buffer = new THREE.InstancedInterleavedBuffer(array, batch.floats, 1);
    batch.buffer.setUsage(THREE.DynamicDrawUsage);
    // three.js remembers the first capacity it drew and never draws more instances than that.
    batch.mesh.geometry._maxInstanceCount = capacity;
    let offset = 0;
    for (const [name, size] of batch.fields) {
      batch.mesh.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(batch.buffer, size, offset));
      offset += size;
    }
  }

  /**
   * @param {any} batch
   * @param {Float32Array} from
   * @param {number} first
   * @param {number} count
   * @param {readonly Clearing[]} clearings those near enough to matter
   * @param {(from: Float32Array, at: number) => number} spreadOf
   */
  append(batch, from, first, count, clearings, spreadOf) {
    const f = batch.floats;
    if ((batch.count + count) * f > batch.buffer.array.length) this.resize(batch, Math.ceil((batch.count + count) * 1.6));
    if (clearings.length) {
      batch.count += copyClear(from, first, count, f, (at) => spreadOf(from, at), clearings, batch.buffer.array, batch.count * f);
      return;
    }
    batch.buffer.array.set(from.subarray(first * f, (first + count) * f), batch.count * f);
    batch.count += count;
  }

  /** Draw a place as open country. @param {Glade | null} glade */
  openUp(glade) {
    this.glade = glade;
    this.stale = true;
  }

  /**
   * Copy the plants that stand in open country, each as big as it is there.
   * @param {any} batch @param {Float32Array} from @param {number} first @param {number} count @param {number} layer @param {Glade} glade @param {readonly Clearing[]} [clearings] those near enough to matter
   */
  thin(batch, from, first, count, layer, glade, clearings = this.clearings) {
    const f = PLANT_FLOATS;
    if ((batch.count + count) * f > batch.buffer.array.length) this.resize(batch, Math.ceil((batch.count + count) * 1.6));
    const to = batch.buffer.array;
    for (let i = first; i < first + count; i++) {
      const o = i * f;
      const r = Math.hypot(from[o], from[o + 1], from[o + 2]);
      const open = glade.open(Math.hypot(from[o] / r - glade.dir[0], from[o + 1] / r - glade.dir[1], from[o + 2] / r - glade.dir[2]) * glade.radius);
      if (open > 0 && !glade.stands(layer, from[o + 7], open)) continue;
      if (clearings.length && !copyClear(from, i, 1, f, () => 0, clearings, spare, 0)) continue;
      const at = batch.count++ * f;
      for (let k = 0; k < f; k++) to[at + k] = from[o + k];
      const size = open > 0 ? glade.statureOf(layer, open) : 1;
      if (size === 1) continue;
      to[at + 4] *= size;
      to[at + 6] = packReach(Math.floor(from[o + 6]) * 0.125 * size, plantSpread(from, o) * size);
    }
  }

  /** Draw nothing on this ground, and everything again on what was clear before. @param {readonly Clearing[]} clearings */
  keepClear(clearings) {
    if (sameClearings(clearings, this.clearings)) return;
    this.clearings = clearings;
    this.stale = true;
  }

  /**
   * Draw more plants beside the world's own, as its chunks' are.
   * @param {{ flora: ChunkFlora, centre: [number, number, number], bound: number, high: number }[]} planted
   */
  plant(planted) {
    this.planted = planted;
    this.stale = true;
  }

  /** The chunks on show have changed. */
  invalidate() {
    this.stale = true;
  }

  /**
   * Gather the plants of the chunks on show.
   * @param {Iterable<{ flora?: ChunkFlora | null, centre: [number, number, number], bound: number, high: number }>} chunks
   * @param {THREE.Vector3} eye
   * @param {number} relief how many times taller relief is drawn
   * @param {{ frustum: THREE.Frustum, ahead: THREE.Vector3, altitude: number }} view what the camera takes in
   */
  update(chunks, eye, relief, { frustum, ahead, altitude }) {
    this.group.visible = this.visible;
    if (!this.look || !this.visible) return;
    // Bands are padded below by as much as the camera may move before the next gathering.
    const moved = eye.distanceTo(this.at);
    const reach = treeReach(altitude);
    this.uniforms.uReach.value = reach;
    if (!this.stale && moved < this.slack * 0.5 && ahead.dot(this.facing) > TURNED && Math.abs(reach - this.reach) < 0.02) return;
    this.facing.copy(ahead);
    this.reach = reach;
    this.stale = false;
    this.at.copy(eye);
    let nearest = Infinity;
    for (const b of this.batches.values()) b.count = 0;
    for (const b of this.groves) b.count = 0;
    const list = [];
    /** What a stage has put there stands where the world's own was cleared away. */
    const put = new Set(this.planted);
    for (const c of [...chunks, ...this.planted]) {
      if (!c.flora) continue;
      const lift = Math.max(0, c.high) * (relief - 1);
      const d = Math.hypot(eye.x - c.centre[0], eye.y - c.centre[1], eye.z - c.centre[2]);
      const size = c.bound + lift;
      nearest = Math.min(nearest, d - size);
      // Plants out of view are left out, but for a margin the camera may turn through before the next
      // gathering, and those near enough to throw a shadow into view.
      sphere.center.set(c.centre[0], c.centre[1], c.centre[2]);
      sphere.radius = size + 25 + d * 0.09;
      if (d - size > 70 && !frustum.intersectsSphere(sphere)) continue;
      const g = this.glade;
      const opened = !!g && !put.has(/** @type {any} */ (c)) && Math.hypot(c.centre[0] - g.dir[0] * g.radius, c.centre[1] - g.dir[1] * g.radius, c.centre[2] - g.dir[2] * g.radius) < g.ends + size + 40;
      list.push({ opened, flora: c.flora, lo: d - size, hi: d + size, clearings: put.has(/** @type {any} */ (c)) ? [] : clearingsNear(this.clearings, c.centre, size, WIDEST) });
    }
    this.slack = Math.max(2, Math.min(60, Math.max(0, nearest) * 0.08));
    const pad = this.slack;
    for (const { flora, lo, hi, clearings, opened } of list) {
      const { runs, plants, clumps } = flora;
      for (let r = 0; r < runs.length; r += 3) {
        const levels = this.materials[this.layerOf(runs[r])];
        for (let lod = 0; lod < PLANT_LODS; lod++) {
          const far = levels[lod].far * (lod === PLANT_LODS - 1 && this.layerOf(runs[r]) === 0 ? reach + 0.03 : 1);
          if (hi + pad < levels[lod].near || lo - pad > far) continue;
          const layer = this.layerOf(runs[r]);
          if (this.glade && layer < 3 && opened) this.thin(this.batchOf(runs[r], lod), plants, runs[r + 1], runs[r + 2], layer, this.glade, clearings);
          else this.append(this.batchOf(runs[r], lod), plants, runs[r + 1], runs[r + 2], clearings, plantSpread);
        }
      }
      for (let k = 0; k < CLUMPS.length; k++) if (clumps[k].length && hi + pad > GROVES[k][0] * 0.9 * (k === 0 ? reach - 0.03 : 1)) this.append(this.groves[k], clumps[k], 0, clumps[k].length / CLUMP_FLOATS, clearings, clumpSpread);
    }
    this.shown = 0;
    for (const b of [...this.batches.values(), ...this.groves]) {
      const on = b.count > 0;
      b.mesh.visible = b.shadow.visible = on;
      /** @type {THREE.InstancedBufferGeometry} */ (b.mesh.geometry).instanceCount = b.count;
      if (!on) continue;
      this.shown += b.count;
      b.buffer.clearUpdateRanges();
      b.buffer.addUpdateRange(0, b.count * b.floats);
      b.buffer.needsUpdate = true;
    }
  }

  /**
   * @param {number} id
   * @param {number} lod
   */
  batchOf(id, lod) {
    const key = id * PLANT_LODS + lod;
    let b = this.batches.get(key);
    if (!b) {
      const { body, depth } = this.materials[this.layerOf(id)][lod];
      b = this.makeBatch(this.shapeOf(id, lod), body, depth, PLANT_FLOATS, [["iPlace", 4], ["iForm", 4], ["iMorph", 2]]);
      b.mesh.renderOrder = b.shadow.renderOrder = lod;
      this.batches.set(key, b);
    }
    return b;
  }

  /** Which row of DETAIL a kind keeps to. @param {number} id a species' index, or past the last a rock's kind */
  layerOf(id) {
    return id < this.species.length ? this.species[id].traits.stratum : 3;
  }

  /** @param {number} id @param {number} lod */
  shapeOf(id, lod) {
    const look = /** @type {import("../../../core/planet.js").PlanetLook} */ (this.look);
    if (id < this.species.length) return buildPlant(this.species[id].genome, look, lod, this.species[id].lineage);
    const kind = (id - this.species.length) % ROCK_KINDS;
    const shape = kind % ROCK_SHAPES;
    return buildRock(shape, new Rng(this.seed).fork(`rock-${shape}`), look, kind >= ROCK_SHAPES, lod);
  }

  /**
   * Leave out of the sun's view the plants too far off for its map to reach.
   * @param {number} reach furthest from the camera that a shadow can fall, world units
   */
  castWithin(reach) {
    for (const [key, b] of this.batches) {
      const { near } = this.materials[this.layerOf(Math.floor(key / PLANT_LODS))][key % PLANT_LODS];
      b.shadow.visible = b.count > 0 && near < reach;
    }
  }

  stats() {
    let calls = 0;
    let triangles = 0;
    for (const b of [...this.batches.values(), ...this.groves]) {
      if (!b.count) continue;
      calls++;
      triangles += (b.count * /** @type {THREE.BufferAttribute} */ (b.mesh.geometry.index).count) / 3;
    }
    return { plants: this.shown, calls, triangles };
  }

  dispose() {
    this.clear();
    for (const list of this.materials) {
      for (const m of list) {
        m.body.dispose();
        m.depth.dispose();
      }
    }
    for (const m of this.groveMaterials) m.dispose();
  }
}
