// @ts-check
// Cities as models: a paved disc inside a wall in its owner's colours, a hall in the middle and houses round it that
// fill in as its people grow, the way that people builds (`townOf`: for the player, what they designed); under a glass
// dome where the air cannot be breathed; black stumps once ruined. Laid out from the city's name, so each is its own
// and always the same.
//
// Space: y up from the ground, world units.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { CITY_RADIUS } from "../../core/stages/space-surface.js";
import { FROM_AFAR, buildingMaterial, wholeBuilding } from "../building/building-mesh.js";
import { townOf } from "../building/home-town.js";
import { ClayKit, ball, clay, hoop, post } from "./clay-kit.js";

/** How much larger than life its buildings stand, so that they can be made out from a ship. */
const HOUSE = 2.6;
const HALL = 4.7;

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
const dome = new THREE.MeshStandardMaterial({ color: 0xbfeaff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });

const UP = new THREE.Vector3(0, 1, 0);

/** What a city's model depends on: it is built again when this changes. @param {import("../../core/stages/space.js").City} c @param {boolean} covered */
export const cityLook = (c, covered) => `${c.name}|${c.owner}|${c.fallen}|${Math.round(c.pop * 9)}|${covered ? 1 : 0}`;

/**
 * @param {import("../../core/stages/space.js").City} c
 * @param {number} hue its owner's
 * @param {boolean} covered whether it needs a dome
 */
export function buildCity(c, hue, covered) {
  const rng = new Rng(`city-look-${c.name}`);
  const R = CITY_RADIUS;
  const ruin = c.fallen === 2;
  const burnt = (/** @type {THREE.Color} */ k) => (ruin ? k.lerp(new THREE.Color(0x14110f), 0.88) : k);
  const kit = new ClayKit();
  const pave = burnt(clay(35, 0.18, 0.62));
  const wall = burnt(clay(hue, 0.35, 0.45));
  const roof = burnt(clay(hue, 0.62, 0.52));
  const pale = burnt(clay(38, 0.3, 0.8));
  // The disc stands on a deep footing, so a slope never shows under it.
  kit.add(post(1, 1.04, 40), burnt(clay(30, 0.15, 0.42)), { at: [0, -46, 0], size: [R, 48, R] });
  kit.add(post(0.97, 0.97, 40), pave, { at: [0, 2, 0], size: [R, 0.6, R] });
  kit.add(hoop(0.035), wall, { at: [0, 4, 0], size: [R, R * 1.4, R] });
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    kit.add(post(0.8, 1, 10), wall, { at: [Math.cos(a) * R, 0, Math.sin(a) * R], size: [2.6, ruin ? rng.range(3, 8) : 9, 2.6] });
    if (!ruin) kit.add(ball(10, 7), roof, { at: [Math.cos(a) * R, 9.4, Math.sin(a) * R], size: 2.7 });
  }
  const tall = (0.45 + 0.55 * c.pop) * (ruin ? 0.35 : 1);
  // Houses on two rings, more of them the more people there are.
  const homes = Math.round(5 + 25 * c.pop);
  /** @type {[number, number][]} */
  const plots = [];
  for (let k = 0; k < 12; k++) plots.push([0.42, (k / 12) * Math.PI * 2 + 0.2]);
  for (let k = 0; k < 18; k++) plots.push([0.74, (k / 18) * Math.PI * 2]);
  const order = plots.map((p, k) => ({ p, k, r: rng.next() - (k < 12 ? 0.5 : 0) })).sort((a, b) => a.r - b.r);
  const group = new THREE.Group();
  if (ruin) {
    kit.add(post(0.78, 1, 20), pale, { at: [0, 2, 0], size: [9, 24 * tall, 9] });
    for (const { p, k } of order.slice(0, homes)) {
      const r = rng.fork(`house${k}`);
      const lean = r.range(-0.25, 0.25);
      kit.add(post(r.range(0.75, 1.05), 1, 14), pale, { at: [Math.cos(p[1]) * p[0] * R, 2, Math.sin(p[1]) * p[0] * R], turn: [lean, 0, lean], size: [r.range(4, 6.4), r.range(1.5, 6), r.range(4, 6.4)] });
    }
  } else {
    const { hut, hall } = townOf(c.owner, hue);
    const houses = new THREE.InstancedMesh(wholeBuilding(hut, FROM_AFAR).geometry, buildingMaterial, homes);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    order.slice(0, homes).forEach(({ p, k }, i) => {
      const r = rng.fork(`house${k}`);
      const s = HOUSE * r.range(0.86, 1.12);
      // Each looks in at the hall, more or less.
      q.setFromAxisAngle(UP, Math.PI - p[1] + r.range(-0.3, 0.3));
      houses.setMatrixAt(i, m.compose(new THREE.Vector3(Math.cos(p[1]) * p[0] * R, 2.3, Math.sin(p[1]) * p[0] * R), q, new THREE.Vector3(s, s, s)));
    });
    const middle = new THREE.Mesh(wholeBuilding(hall, FROM_AFAR).geometry, buildingMaterial);
    middle.position.y = 2.3;
    middle.scale.setScalar(HALL * (0.75 + 0.25 * c.pop));
    group.add(houses, middle);
  }
  group.add(new THREE.Mesh(kit.build(), material));
  if (covered && !ruin) {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), dome);
    shell.scale.set(R * 1.02, Math.max(34, 60 * tall), R * 1.02);
    shell.renderOrder = 4;
    group.add(shell);
  }
  return group;
}

/** @param {THREE.Group} g */
export function dropCity(g) {
  g.removeFromParent();
  for (const o of g.children) if (o instanceof THREE.Mesh) o.geometry.dispose();
}
