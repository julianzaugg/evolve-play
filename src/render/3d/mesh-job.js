// @ts-check
// One meshing job: an anatomy to a skinned skin mesh, ready for a buffer geometry. Pure (no three), so
// the worker can run it, and so can the main thread when there is no worker (tests, fallbacks).

import { compileField } from "../../core/anatomy/field.js";
import { meshLimbs } from "./limb-nets.js";
import { minRadiusFor, resolutionFor } from "./surface-nets.js";
import { isSoft, softShade, softened } from "./soft-finish.js";
import { skinWeights } from "./skin-weights.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */

/**
 * @typedef {object} SkinMesh
 * @property {Float32Array} positions
 * @property {Float32Array} normals
 * @property {Uint32Array} indices
 * @property {Uint16Array} skinIndex four per vertex
 * @property {Float32Array} skinWeight
 * @property {Float32Array} region (u, v, region, thickness) per vertex
 * @property {Float32Array} flow three a vertex: which way the hide's grain runs
 * @property {Float32Array} [soft] three a vertex, on a body with the soft finish (soft-finish.js, `softShade`)
 * @property {{ quality: "draft" | "live" | "refine", res: number, cell: number, ms: number, vertices: number, triangles: number }} stats
 */

/**
 * The anatomy as the 3D skin meshes it: without the flesh that stands in for an authored rigblock (`Prim.standIn`).
 * The rigblock is drawn in its place, and a stand-in wider than the rigblock's socket would swell round it (a planned
 * hand's showed as a blunt cap over the wrist).
 * @param {Anatomy} anatomy
 * @returns {Anatomy}
 */
export function skinAnatomy(anatomy) {
  return anatomy.prims.some((p) => p.standIn) ? { ...anatomy, prims: anatomy.prims.filter((p) => !p.standIn) } : anatomy;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * Mesh an anatomy's skin.
 * @param {Anatomy} anatomy
 * @param {"draft" | "live" | "refine"} quality
 * @returns {SkinMesh}
 */
export function meshAnatomy(anatomy, quality) {
  const t0 = now();
  anatomy = skinAnatomy(anatomy);
  const soft = isSoft(anatomy);
  if (soft) anatomy = softened(anatomy);
  const res = resolutionFor(anatomy, quality);
  const minRadius = minRadiusFor(anatomy, res);
  const mesh = meshLimbs(anatomy, res, minRadius);
  const field = compileField(anatomy, { minRadius, margin: 1.4 * minRadius });
  const skin = skinWeights(field, anatomy, mesh.positions, mesh.cell, mesh);
  return {
    positions: mesh.positions,
    normals: mesh.normals,
    indices: mesh.indices,
    ...skin,
    ...(soft ? { soft: softShade(anatomy, mesh.positions, mesh.normals, mesh.cell, minRadius) } : {}),
    stats: { quality, res, cell: mesh.cell, ms: now() - t0, vertices: mesh.positions.length / 3, triangles: mesh.indices.length / 3 },
  };
}
