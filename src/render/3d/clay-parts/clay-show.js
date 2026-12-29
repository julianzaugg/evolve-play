// @ts-check
// How a creature part made in code is shown by itself: stood up, turned to its best side and sized to fit. For the page that
// shows them all (spikes/clay-parts.html) and the tiles of the creature editor's trial of them (spikes/clay-editor/).

import * as THREE from "three";
import { CLAY_PARTS, clayPart } from "./parts.js";

/** Turned from the part's own frame to the page's (y up): a part of the back stands up, one of the flank or the face looks out. @param {string} seat @param {boolean} [flank] */
export function upright(seat, flank = false) {
  const g = new THREE.Group();
  const m = flank ? new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)) : seat === "skin" ? new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)) : new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0));
  g.quaternion.setFromRotationMatrix(m);
  return g;
}

/** @param {THREE.Group} stand @param {THREE.Object3D} what @param {number} span @param {number} yaw @param {number} [pitch] */
export function framed(stand, what, span, yaw, pitch = 0) {
  stand.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(what);
  const ball = box.getBoundingSphere(new THREE.Sphere());
  const turn = new THREE.Group();
  // Its best side first: a face looks at you, a horn stands in profile.
  const best = new THREE.Group();
  best.rotation.set(pitch, yaw, 0);
  turn.add(best);
  const k = span / (2 * ball.radius);
  stand.position.copy(ball.center).multiplyScalar(-k);
  stand.scale.setScalar(k);
  best.add(stand);
  const group = new THREE.Group();
  group.add(turn);
  return { group, turn };
}

/** What is flat, or lies with its face up, is tipped to be seen. @type {Record<string, number>} */
export const BEST_PITCH = { fluke: 0.75, plumeTail: 0.6, eyespot: 0.7, cupEye: 0.45, slitNostrils: 0.6, muzzleNose: 0.35, stagMandibles: 0.5, crushMandibles: 0.45, webbedFoot: 0.3, lobedFoot: 0.35, grippingFoot: 0.35, suckerFoot: 0.3, webbedHand: 0.35, diggingHand: 0.3, tailClub: 0.35 };
/** How far each is turned to be shown from its best side. @param {string} id */
export const bestYaw = (id) => ({ neckFrill: -1.3, domedShell: -0.35, ramHorn: 0.1, stalkedEye: -1.0, featherAntenna: -1.5, mandibles: -1.1, beak: -0.75, hand: -0.5, paw: -0.7, pointedEar: -1.15, roundEar: -1.15, floppyEar: -1.0, eyeCluster: -1.1, muzzleNose: -1.2, slitNostrils: -1.2, comb: 0.1, fluke: -0.9, plumeTail: -0.7, tailClub: -0.6 })[id] ?? (clayPart(id).seat === "leg" ? 0 : clayPart(id).seat === "tail" ? -0.15 : undefined) ?? (CLAY_PARTS.find((p) => p.id === id)?.seat === "skin" ? 0 : id === "pincer" ? -0.2 : -1.15);
