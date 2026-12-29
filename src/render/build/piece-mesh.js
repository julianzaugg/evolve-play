// @ts-check
// What every built thing's drawing shares: where a copy of a piece stands, what it is painted with, glass and the
// soft glow of a light. Knows nothing of what is being built.

import * as THREE from "three";
import { finishIndex } from "../../core/build/finishes.js";
import { atCopy, wayAt } from "../../core/build/pieces.js";
import { turned } from "../../core/build/turn.js";
import { PaintedKit } from "./finish.js";
import { MAIN, SECOND } from "./maker.js";

/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../../core/build/pieces.js").Copy} Copy */

export const glassMaterial = () => new THREE.MeshStandardMaterial({ color: 0x8fdcff, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.42, emissive: 0x1d5a78, emissiveIntensity: 0.5, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false });

/** A fitting with everything that moves on it at rest, in one. @param {import("./maker.js").PartMesh} mesh */
export function atRest(mesh) {
  if (!mesh.moves?.length) return mesh.kit;
  const kit = new PaintedKit();
  kit.parts.push(...mesh.kit.parts);
  for (const m of mesh.moves) kit.addKit(m.kit, new THREE.Matrix4().makeTranslation(...m.at));
  return kit;
}

/** Where a copy of a piece stands. @param {Piece} p @param {Copy} c @param {import("../../core/build/pieces.js").PieceKind} k @param {THREE.Matrix4} [out] */
export function standing(p, c, k, out = new THREE.Matrix4()) {
  const s = k.loft ? 1 : p.size[0];
  const [x, y, z] = [[s, 0, 0], [0, s, 0], [0, 0, s]].map((v) => wayAt(c, turned(p.turn, v)));
  const at = atCopy(c, p.at);
  return out.set(x[0], y[0], z[0], at[0], x[1], y[1], z[1], at[1], x[2], y[2], z[2], at[2], 0, 0, 0, 1);
}

/**
 * Puts paint in place of the two markers the pieces are drawn with.
 * @param {{ main: number, second: number, glow: number, finish: string }} paint
 */
export function coatWith(paint) {
  const main = new THREE.Color(paint.main);
  const second = new THREE.Color(paint.second);
  const glow = new THREE.Color(paint.glow);
  const finish = finishIndex(paint.finish);
  const put = (/** @type {THREE.Color} */ c) => (c === MAIN ? main : c === SECOND ? second : c);
  return (/** @type {import("./finish.js").Coat} */ c) => ({ main: c.finish === 22 ? glow : put(c.main), second: put(c.second), finish: c.finish === 0 ? finish : c.finish });
}

/** A soft round light. @type {THREE.CanvasTexture | null} */
let glowMap = null;
export function glowTexture() {
  if (glowMap) return glowMap;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glowMap = new THREE.CanvasTexture(c);
  return glowMap;
}

/** @param {number | THREE.Color} colour */
export const glowSprite = (colour) => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
