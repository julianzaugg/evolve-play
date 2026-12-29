// @ts-check
// A rigblock's skeleton without its mesh: its bones' names, rest frames, shape-key joints and ports. It is all that fitting
// takes (rigblocks.js), and so all the game reads of the archived Blender parts, whose places the parts made in code are
// hung on (part-frames.js holds the data). `AuthoredPart` adds the mesh, for the pages that still draw one. Render-side only.

import * as THREE from "three";
import { qconj, restQuat } from "../body-rig/math.js";

/** @typedef {import("../body-rig/math.js").Vec3} Vec3 */
/** @typedef {import("../body-rig/math.js").Quat} Quat */
/** @typedef {{ radius?: Record<string, number>, keys: Record<string, Record<string, [number[], number[]]>>, bones: Record<string, { parent: string | null, head: number[], tail: number[], up: number[] }> }} PartSkeleton */
/** @typedef {{ names: string[], part: any }} FrameData `part`: the manifest's family, bones, keys and ports */

/**
 * A rigblock's `part` manifest (docs/design/rigblocks.md) as a skeleton: bones by name, and each shape key's joints at its
 * extreme.
 * @param {any} part
 * @returns {PartSkeleton}
 */
export function rigFromManifest(part) {
  /** @type {Record<string, Record<string, [number[], number[]]>>} */
  const keys = {};
  for (const [k, bones] of Object.entries(part.keys ?? {})) {
    keys[k] = {};
    for (const [b, j] of Object.entries(/** @type {Record<string, { head: number[], tail: number[] }>} */ (bones))) keys[k][b] = [j.head, j.tail];
  }
  return { bones: part.bones, keys };
}

export class PartFrame {
  /**
   * @param {any} manifest the part's manifest, or null for the older experiments
   * @param {PartSkeleton} rig mirrored here for a left part drawn on the right, so it must be this part's own
   * @param {string[]} names the bones in the order the skin indexes them
   * @param {string[]} keys the shape keys
   * @param {boolean} mirrored joints mirrored across y (the bones' `up` is kept, so their frames match the anatomy's, which uses the same `up` on both sides)
   */
  constructor(manifest, rig, names, keys, mirrored) {
    this.manifest = manifest;
    this.rig = rig;
    this.mirrored = mirrored;
    if (mirrored) {
      const m = (/** @type {number[]} */ v) => [v[0], -v[1], v[2]];
      for (const b of Object.values(rig.bones)) Object.assign(b, { head: m(b.head), tail: m(b.tail) });
      for (const k of Object.values(rig.keys)) for (const j of Object.values(k)) Object.assign(j, [m(j[0]), m(j[1])]);
    }
    this.names = names;
    this.index = new Map(names.map((n, i) => [n, i]));
    this.parent = names.map((n) => {
      const p = rig.bones[n].parent;
      return p ? (this.index.get(p) ?? -1) : -1;
    });
    this.keys = keys;
    /** @type {Record<string, number>} */
    this.values = Object.fromEntries(keys.map((k) => [k, 0]));
    /** @type {Vec3[]} */
    this.head = [];
    /** @type {Vec3[]} */
    this.tail = [];
    /** @type {Quat[]} */
    this.restQ = [];
  }

  /**
   * A frame from its data, with nothing to draw.
   * @param {FrameData} data
   * @param {boolean} mirrored
   */
  static of(data, mirrored) {
    const manifest = structuredClone(data.part);
    const frame = new PartFrame(manifest, rigFromManifest(manifest), data.names, Object.keys(manifest.keys), mirrored);
    frame.setShape({});
    return frame;
  }

  /** A joint's rest position for the current shape keys (the keys move joints by the amounts in the manifest). @param {string} name @param {0 | 1} which 0 head, 1 tail @returns {Vec3} */
  restPoint(name, which) {
    const base = this.rig.bones[name][which === 0 ? "head" : "tail"];
    const out = [base[0], base[1], base[2]];
    for (const k of this.keys) {
      const moved = this.rig.keys[k]?.[name]?.[which];
      if (!moved) continue;
      for (let i = 0; i < 3; i++) out[i] += this.values[k] * (moved[i] - base[i]);
    }
    return /** @type {Vec3} */ (out);
  }

  /**
   * Set the shape keys, and the skeleton's rest frames to match.
   * @param {Record<string, number>} values 0 .. 1 per key
   */
  setShape(values) {
    for (const k of this.keys) this.values[k] = values[k] ?? this.values[k] ?? 0;
    this.head = this.names.map((nm) => this.restPoint(nm, 0));
    this.tail = this.names.map((nm) => this.restPoint(nm, 1));
    this.restQ = this.names.map((nm, i) => restQuat({ head: this.head[i], tail: this.tail[i], up: /** @type {Vec3} */ (this.rig.bones[nm].up) }));
  }

  // What fitting asks of a part's mesh, where there is none (`AuthoredPart` draws).

  /** An empty group, so it is placed among the creature's parts like any other. */
  group = new THREE.Group();
  /** @type {THREE.SkinnedMesh[]} */
  meshes = [];
  /** @type {THREE.Bone[]} */
  bones = [];
  detail = 0;
  mould = { span: 0 };
  /** @param {Vec3[]} _P @param {Quat[]} _Q @param {number} _s @param {(Vec3 | null)[] | null} [_scales] */
  setWorld(_P, _Q, _s, _scales = null) {}
  /** @param {number} _level */
  setDetail(_level) {}
  /** @param {THREE.Color} _colour */
  paintZones(_colour) {}
  dispose() {}
}
