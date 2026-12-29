// @ts-check
// What a clip does to a body as a whole (`AnimFrame.whole`): it hops, is squashed as it lands and stretched as it leaps, and
// tips or spins about its feet. The rig knows nothing of it: whoever draws the body lays it on top, in the rig's own space.

import * as THREE from "three";

const [AT, TO, SIZE] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const [Q, R] = [new THREE.Quaternion(), new THREE.Quaternion()];
const [X, Y, Z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const M = new THREE.Matrix4();
/** Tipped further than this it is no longer on its feet, radians. */
const LIES = 0.5;

/**
 * @param {import("./player.js").Whole} w
 * @param {{ place: readonly [number, number], groundZ: number, psi: number, P?: readonly (readonly number[])[], trunkRods?: readonly { b: number, r: number }[], feet: { plant?: readonly number[] | null }[] }} rig
 * @param {THREE.Matrix4} out
 * @returns {boolean} whether it does anything
 */
export function wholeMatrix(w, rig, out) {
  if (Math.abs(w.hop) + Math.abs(w.ahead) + Math.abs(w.stretch) + Math.abs(w.pitch) + Math.abs(w.roll) + Math.abs(w.yaw) < 1e-5) return false;
  const [x, y] = rig.place;
  // About the middle of the feet, in the heading's frame: it keeps its bulk as it changes its height.
  const tall = 1 + w.stretch;
  const wide = 1 / Math.sqrt(tall);
  Q.setFromAxisAngle(Z, rig.psi + w.yaw).multiply(R.setFromAxisAngle(Y, w.pitch)).multiply(R.setFromAxisAngle(X, w.roll));
  out.compose(AT.set(x + Math.cos(rig.psi) * w.ahead, y + Math.sin(rig.psi) * w.ahead, rig.groundZ + w.hop), Q, SIZE.set(wide, wide, tall));
  Q.setFromAxisAngle(Z, -rig.psi);
  M.compose(TO.set(-x, -y, -rig.groundZ).applyQuaternion(Q), Q, SIZE.set(1, 1, 1));
  out.multiply(M);
  // Tipped about the middle of its feet, one side of them would go into the ground: it is lifted by as much.
  let low = 0;
  for (const { plant } of rig.feet) if (plant) low = Math.min(low, AT.set(plant[0], plant[1], rig.groundZ).applyMatrix4(out).z - rig.groundZ);
  // Rolling over, it goes on its flank and its back: whatever of its trunk is lowest is what it lies on (ears and arms give way).
  const tilt = Math.acos(Math.max(-1, Math.min(1, Math.cos(w.roll) * Math.cos(w.pitch))));
  if (tilt > LIES && rig.P && rig.trunkRods) {
    let all = Infinity;
    for (const { b, r } of rig.trunkRods) all = Math.min(all, AT.set(rig.P[b][0], rig.P[b][1], rig.P[b][2]).applyMatrix4(out).z - r - rig.groundZ);
    low += (all - w.hop - low) * Math.min(1, (tilt - LIES) / 0.4);
  }
  out.elements[14] -= low;
  return true;
}
