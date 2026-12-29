// @ts-check
// Saving and restoring simulation state as plain data (typed arrays, numbers, strings, arrays, objects),
// which structured clone (and so IndexedDB) can store as it is. A stage is restored by rebuilding it from
// its seed, which re-derives everything fixed (terrain, currents, nutrient field), and then copying the
// saved live state over it. Pure: no DOM, no clock.

import { Rng } from "./rng.js";

/**
 * Which fields are never saved: scratch buffers, derived data and back references, as a test on the
 * object walked and the field's name.
 * @typedef {(owner: object, key: string) => boolean} Skip
 */

/**
 * @param {unknown} v
 * @returns {v is ArrayBufferView & ArrayLike<number> & { slice(): any, set(a: ArrayLike<number>): void }}
 */
function isTyped(v) {
  return ArrayBuffer.isView(v) && !(v instanceof DataView);
}

/**
 * A plain-data copy of `value`: typed arrays copied, `Rng` streams reduced to their state, maps to their
 * entries, objects (plain or class instances) to their own fields less those in `skip`. Functions are left
 * out. Shared references are not preserved, so walk only state that owns what it holds.
 * @param {unknown} value
 * @param {Skip} skip
 * @returns {unknown}
 */
export function snapshotOf(value, skip) {
  if (value === null || typeof value !== "object") return typeof value === "function" ? undefined : value;
  if (isTyped(value)) return value.slice();
  if (value instanceof Rng) return { $rng: value.getState() };
  if (Array.isArray(value)) return value.map((v) => snapshotOf(v, skip));
  if (value instanceof Map) return { $map: [...value].map(([k, v]) => [k, snapshotOf(v, skip)]) };
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (skip(value, k) || typeof v === "function") continue;
    out[k] = snapshotOf(v, skip);
  }
  return out;
}

/**
 * Rebuild plain data from `snapshotOf` into a value: maps and arrays anew, objects as plain objects.
 * @param {unknown} data
 * @returns {any}
 */
function revive(data) {
  if (data === null || typeof data !== "object") return data;
  if (isTyped(data)) return data.slice();
  if (Array.isArray(data)) return data.map(revive);
  const d = /** @type {Record<string, unknown>} */ (data);
  if (d.$map) return new Map(/** @type {[unknown, unknown][]} */ (d.$map).map(([k, v]) => [k, revive(v)]));
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of Object.entries(d)) out[k] = revive(v);
  return out;
}

/**
 * Copy saved state into a live object in place: typed arrays are filled (they keep their identity, so
 * views and references to them stay valid), `Rng` streams take their saved state, nested objects that
 * already exist are restored into, and everything else is replaced.
 * @param {Record<string, any>} target
 * @param {Record<string, unknown>} data
 */
export function restoreInto(target, data) {
  for (const [k, v] of Object.entries(data)) {
    const cur = target[k];
    if (isTyped(cur) && isTyped(v) && cur.length === v.length) cur.set(v);
    else if (cur instanceof Rng && v && typeof v === "object" && "$rng" in v) cur.setState(/** @type {any} */ (v).$rng);
    else if (cur && typeof cur === "object" && !Array.isArray(cur) && !(cur instanceof Map) && !isTyped(cur) && v && typeof v === "object" && !Array.isArray(v) && !("$map" in v)) {
      restoreInto(cur, /** @type {Record<string, unknown>} */ (v));
    } else target[k] = revive(v);
  }
}

/**
 * FNV-1a over every number in a snapshot, in key order: two stages with equal hashes hold the same state
 * (to float32 precision for floats).
 * @param {unknown} data
 */
export function hashOf(data) {
  let h = 2166136261;
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  const mix = (/** @type {number} */ v) => {
    h ^= v;
    h = Math.imul(h, 16777619);
  };
  /** @param {unknown} v */
  const walk = (v) => {
    if (v === null || v === undefined) return mix(0);
    if (typeof v === "number") {
      f32[0] = v;
      return mix(u32[0]);
    }
    if (typeof v === "boolean") return mix(v ? 1 : 2);
    if (typeof v === "string") {
      for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i));
      return;
    }
    if (isTyped(v)) {
      for (let i = 0; i < v.length; i++) walk(v[i]);
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
      return;
    }
    if (typeof v === "object") {
      for (const k of Object.keys(v).sort()) {
        walk(k);
        walk(/** @type {Record<string, unknown>} */ (v)[k]);
      }
    }
  };
  walk(data);
  return h >>> 0;
}
