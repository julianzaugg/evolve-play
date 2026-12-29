// @ts-check
// The planet's moving air: prevailing winds by latitude, and the rain they carry. Air picks up water over
// the sea, drops it as it crosses land and most of all where the ground lifts it, so the windward side of a
// range is wet and its lee, and the far side of a continent, are dry (a rain shadow). Worked out once on the
// coarse lattice. Pure and deterministic.

import { MAX_NEIGHBOURS } from "./lattice.js";

/**
 * Prevailing wind at a latitude: three belts a hemisphere, as on Earth. Trades blow from the east and
 * towards the equator, westerlies from the west and towards the pole, polar winds from the east again.
 * @param {number} lat radians, north positive
 * @returns {{ east: number, north: number }} direction the air moves in; up to about 1 strong
 */
export function prevailingWind(lat) {
  return { east: -Math.cos(lat * 3), north: -0.4 * Math.sin(lat * 6) };
}

/** Sweeps of the air over the lattice. Each carries it a step or more; a continent is about 40 across. */
const SWEEPS = 26;
/** Share of the gap to saturation that air over the sea takes up in one lattice step. */
const UPTAKE = 0.3;
/** Share of its water the air drops in one lattice step over level land. */
const BASE_RAIN = 0.022;
/** Extra share dropped per unit of elevation the air is lifted in one step. */
const LIFT_RAIN = 3;
/** Lift in one step that wrings nothing out: ordinary rough ground, not a range. */
const LIFT_FREE = 0.012;
/** Water plants and soils give back to dry air over land, as a share of the gap to `RECYCLED`. */
const RECYCLE = 0.03;
const RECYCLED = 0.3;
/** How far the rain moves the moisture field, and the most it can. */
const GAIN = 0.62;
const LIMIT = 0.32;

/**
 * How much wetter or drier each lattice point is for the winds and mountains round it: added to the
 * moisture field. Its mean over land is 0, so a world keeps its share of dry and wet ground and only where
 * they lie changes.
 * @param {object} lattice
 * @param {Float32Array} lattice.dir
 * @param {number} lattice.count
 * @param {Int32Array} lattice.neighbours see `latticeNeighbours`
 * @param {Float32Array} elevation the body's elevation at each point (sea level 0)
 * @param {boolean} ocean whether the low ground holds liquid
 * @returns {Float32Array}
 */
export function rainShadow({ dir, count, neighbours }, elevation, ocean) {
  const K = MAX_NEIGHBOURS;
  const out = new Float32Array(count);
  if (!ocean) return out;
  // Where each point's air comes from: its upwind neighbours, the more directly upwind the more.
  const from = new Float32Array(count * K);
  const lift = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = dir[i * 3];
    const y = dir[i * 3 + 1];
    const z = dir[i * 3 + 2];
    const r = Math.sqrt(x * x + z * z) || 1e-9;
    const wind = prevailingWind(Math.asin(Math.max(-1, Math.min(1, y))));
    // East is along increasing longitude (atan2(z, x)); north is towards +y.
    const wx = (-z / r) * wind.east + ((-x * y) / r) * wind.north;
    const wy = r * wind.north;
    const wz = (x / r) * wind.east + ((-z * y) / r) * wind.north;
    let norm = 0;
    let base = 0;
    for (let k = 0; k < K; k++) {
      const j = neighbours[i * K + k];
      if (j < 0) break;
      const dx = dir[j * 3] - x;
      const dy = dir[j * 3 + 1] - y;
      const dz = dir[j * 3 + 2] - z;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const up = -(dx * wx + dy * wy + dz * wz) / len;
      // A little from every side, so calm belts mix rather than stand still.
      const w = (up > 0 ? up * up : 0) + 0.015;
      from[i * K + k] = w;
      norm += w;
      base += w * Math.max(0, elevation[j]);
    }
    for (let k = 0; k < K; k++) from[i * K + k] /= norm || 1;
    lift[i] = Math.max(0, Math.max(0, elevation[i]) - base / (norm || 1) - LIFT_FREE);
  }
  const water = new Float32Array(count).fill(0.5);
  const rain = new Float32Array(count);
  for (let s = 0; s < SWEEPS; s++) {
    for (let n = 0; n < count; n++) {
      // Alternate the order, so air moving either way along the lattice is carried far in few sweeps.
      const i = s & 1 ? count - 1 - n : n;
      let q = 0;
      for (let k = 0; k < K; k++) {
        const j = neighbours[i * K + k];
        if (j < 0) break;
        q += from[i * K + k] * water[j];
      }
      if (elevation[i] < 0) {
        q += (1 - q) * UPTAKE;
        rain[i] = q;
      } else {
        if (q < RECYCLED) q += (RECYCLED - q) * RECYCLE;
        const share = Math.min(0.6, BASE_RAIN + LIFT_RAIN * lift[i]);
        // Rain as air this wet gives over level land, more where it is lifted.
        rain[i] = q * (1 + 6 * Math.min(0.2, share - BASE_RAIN));
        q -= q * share;
      }
      water[i] = q;
    }
  }
  let mean = 0;
  let land = 0;
  for (let i = 0; i < count; i++) {
    if (elevation[i] < 0) continue;
    mean += rain[i];
    land++;
  }
  mean /= land || 1;
  // Eased towards its limits, so a wet coast is a gradient and not a plateau.
  for (let i = 0; i < count; i++) out[i] = LIMIT * Math.tanh(((rain[i] - mean) * GAIN) / LIMIT);
  return out;
}
