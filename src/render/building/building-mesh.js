// @ts-check
// A building drawn from its design (src/core/building/building.js): a piece at a time for the editor, or the whole of
// it as one mesh, once for however many of it a town has.

import * as THREE from "three";
import { copiesOf, formOf } from "../../core/build/pieces.js";
import { buildingPart } from "../../core/building/building-parts.js";
import { signFor } from "../../core/building/building.js";
import { PaintedKit, finishMaterial } from "../build/finish.js";
import { loftGeometry } from "../build/loft-mesh.js";
import { MAIN, SECOND } from "../build/maker.js";
import { coatWith, standing } from "../build/piece-mesh.js";
import { buildingPartMesh } from "./building-part-meshes.js";

/** @typedef {import("../../core/building/building.js").BuildingDesign} BuildingDesign */
/** @typedef {import("../../core/building/building.js").BuildingPaint} BuildingPaint */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../build/maker.js").PartMesh} PartMesh */

/** What every building in a town is painted with. */
export const buildingMaterial = finishMaterial();

/** A piece in its own space, at its own size: a solid drawn out, a fitting at size 1. @param {Piece} p @param {number} [fine] @returns {PartMesh} */
export function buildingPieceMesh(p, fine = 1) {
  const k = buildingPart(p.kind);
  if (!k.loft) return buildingPartMesh(p.kind, p.form[0], p.form[1]);
  return { kit: new PaintedKit().add(loftGeometry(k.loft, formOf(p), fine), { main: MAIN, second: SECOND, finish: 0 }), glass: [], jets: [], lens: null, lights: [] };
}

/** What a piece wears: walls and roofs each their own, and whatever is fitted to them the roofs' colour for trim. @param {BuildingPaint} paint @param {Piece} p */
export function wearing(paint, p) {
  const { way } = buildingPart(p.kind);
  const [main, second, finish] = way === "block" ? [paint.main, paint.second, paint.finish] : way === "roof" ? [paint.second, paint.main, paint.roof] : [paint.second, paint.main, paint.finish];
  return { main: p.coat?.main ?? main, second: p.coat?.second ?? second, glow: paint.glow, finish: p.coat?.finish ?? finish };
}

/** Seen from a ship, bits smaller than this (corner to corner, units) are left out: knobs, bars, fruit. */
const TINY = 0.34;
/** How fine a building is asked for when it is for a ship to look down on. */
export const FROM_AFAR = 0.2;

/** @param {PaintedKit} kit @param {number} size how large the fitting is */
function withoutTiny(kit, size) {
  const out = new PaintedKit();
  out.parts = kit.parts.filter(({ position: p }) => {
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      low[i % 3] = Math.min(low[i % 3], p[i]);
      high[i % 3] = Math.max(high[i % 3], p[i]);
    }
    return Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) * size > TINY;
  });
  return out;
}

/**
 * A whole building in one, standing on the ground at the middle of its plot, with the sign of its trade if the design
 * has none.
 * @param {BuildingDesign} d @param {number} [fine] 1 to look at closely, less from far off, FROM_AFAR for a city seen from a ship
 * @returns {{ geometry: THREE.BufferGeometry, lights: { at: THREE.Vector3, r: number }[] }}
 */
export function wholeBuilding(d, fine = 0.4) {
  /** @type {{ at: THREE.Vector3, r: number }[]} */
  const lights = [];
  const sign = signFor(d);
  return { geometry: piecesKit(sign ? [...d.pieces, sign] : d.pieces, d.paint, fine, lights).build(), lights };
}

/** Pieces as they stand, painted and gathered into one. @param {readonly Piece[]} pieces @param {BuildingPaint} colours @param {number} fine @param {{ at: THREE.Vector3, r: number }[]} [lights] theirs are added to these */
export function piecesKit(pieces, colours, fine, lights = []) {
  const kit = new PaintedKit();
  for (const p of pieces) {
    const k = buildingPart(p.kind);
    const mesh = buildingPieceMesh(p, fine);
    const paint = coatWith(wearing(colours, p));
    const body = fine <= FROM_AFAR && !k.loft ? withoutTiny(mesh.kit, p.size[0]) : mesh.kit;
    for (const c of copiesOf(p, k)) {
      const place = standing(p, c, k);
      kit.addKit(body, place, paint);
      for (const l of mesh.lights) lights.push({ at: new THREE.Vector3(...l.at).applyMatrix4(place), r: l.r * (k.loft ? 1 : p.size[0]) });
    }
  }
  return kit;
}

/** @param {BuildingDesign} d @param {number} [fine] */
export function buildingObject(d, fine = 1) {
  const mesh = new THREE.Mesh(wholeBuilding(d, fine).geometry, buildingMaterial);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
