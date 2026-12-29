// @ts-check
// A vehicle drawn from its design (src/core/vehicle/vehicle.js): a piece at a time for the editor, or the whole of it at
// rest as one painted mesh and its glass.

import * as THREE from "three";
import { copiesOf, formOf } from "../../core/build/pieces.js";
import { vehiclePart } from "../../core/vehicle/vehicle-parts.js";
import { PaintedKit, finishMaterial } from "../build/finish.js";
import { loftGeometry } from "../build/loft-mesh.js";
import { COATS, MAIN, SECOND, block } from "../build/maker.js";
import { atRest, coatWith, glassMaterial, standing } from "../build/piece-mesh.js";
import { mountOf } from "./mounts.js";
import { vehiclePartMesh } from "./vehicle-part-meshes.js";

/** @typedef {import("../../core/vehicle/vehicle.js").VehicleDesign} VehicleDesign */
/** @typedef {import("../../core/vehicle/vehicle.js").VehiclePaint} VehiclePaint */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../build/maker.js").PartMesh} PartMesh */

/** What every vehicle is painted with. */
export const vehicleMaterial = finishMaterial();
const glass = glassMaterial();

/** A piece in its own space, at its own size: a solid drawn out, a fitting at size 1. @param {Piece} p @param {number} [fine] @returns {PartMesh} */
export function vehiclePieceMesh(p, fine = 1) {
  const k = vehiclePart(p.kind);
  // On a hull its ribs are drawn to that hull (mounts.js): here is only the plate they are riveted to.
  if (p.kind === "ribs" && p.on >= 0) return { kit: new PaintedKit().add(block(0.3, 0.16, 0.05), COATS.steel), glass: [], jets: [], lens: null, lights: [] };
  if (!k.loft) return vehiclePartMesh(p.kind, p.form[0], p.form[1]);
  return { kit: new PaintedKit().add(loftGeometry(k.loft, formOf(p), fine), { main: MAIN, second: SECOND, finish: 0 }), glass: [], jets: [], lens: null, lights: [] };
}

/** Finishes that only wood has. */
const WOODEN = new Set(["planks", "logs"]);
/** What a piece wears: the vehicle's paint where it has none of its own, though metal is never planked. @param {VehiclePaint} paint @param {Piece} p */
export function wearing(paint, p) {
  const k = vehiclePart(p.kind);
  const metal = !k.loft && !k.price.wood && !!(k.price.metal || k.needs);
  return { main: p.coat?.main ?? paint.main, second: p.coat?.second ?? paint.second, glow: paint.glow, finish: p.coat?.finish ?? (metal && WOODEN.has(paint.finish) ? "clay" : paint.finish) };
}

/** A whole vehicle at rest. @param {VehicleDesign} d @param {number} [fine] 1 to look at closely, less from far off */
export function vehicleObject(d, fine = 0.6) {
  const kit = new PaintedKit();
  const group = new THREE.Group();
  for (const p of d.pieces) {
    const k = vehiclePart(p.kind);
    const mesh = vehiclePieceMesh(p, fine);
    const paint = coatWith(wearing(d.paint, p));
    const mount = mountOf(p, d.pieces);
    for (const c of copiesOf(p, k)) {
      const place = standing(p, c, k);
      kit.addKit(atRest(mesh), place, paint);
      if (mount) kit.addKit(mount, place, paint);
      for (const pane of mesh.glass) group.add(new THREE.Mesh(pane.clone().applyMatrix4(place), glass));
    }
  }
  const body = new THREE.Mesh(kit.build(), vehicleMaterial);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  return group;
}
