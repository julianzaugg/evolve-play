// @ts-check
// What people have in their hands, as models: the weapons of fighters and the tools of those at work, each one long, lying
// along x with its point ahead, held at its middle; and the drum they beat. Render-side only.

import * as THREE from "three";
import { basket } from "./resource-models.js";
import { ClayKit, ball, clay, hoop, post, rod } from "../space/clay-kit.js";

const WOOD = () => clay(28, 0.42, 0.36);
const PALE = () => clay(36, 0.45, 0.58);
const STONE = () => clay(210, 0.06, 0.6);
const CORD = () => clay(40, 0.35, 0.68);
const BRONZE = () => clay(38, 0.55, 0.5);
const IRON = () => clay(212, 0.1, 0.32);

/** A long gun: its stock, lock and barrel. @param {ClayKit} k @param {{ barrel: number, thick: number, stock?: THREE.Color }} o */
function gun(k, { barrel, thick, stock = WOOD() }) {
  k.add(rod(thick), IRON(), { at: [0.5 - barrel / 2, 0.025, 0], size: [barrel, 1, 1] });
  k.add(new THREE.BoxGeometry(1, 1, 1), stock, { at: [-0.06, 0, 0], size: [0.42, 0.065, 0.05] });
  k.add(new THREE.BoxGeometry(1, 1, 1), stock, { at: [-0.37, -0.045, 0], turn: [0, 0, 0.2], size: [0.28, 0.12, 0.05] });
  k.add(new THREE.BoxGeometry(1, 1, 1), IRON(), { at: [-0.12, 0.03, 0], size: [0.18, 0.06, 0.056] });
  k.add(new THREE.BoxGeometry(1, 1, 1), IRON(), { at: [0.47, 0.055, 0], size: [0.02, 0.035, 0.01] });
}

/** How long each is, a share of its bearer's length. @type {Readonly<Record<string, number>>} */
export const WEAPON_LENGTH = Object.freeze({ club: 0.62, axe: 0.68, sword: 0.72, bronzespear: 1.4, pike: 1.85, crossbow: 0.72, rifle: 0.95, longgun: 1.2, autorifle: 0.85, rocket: 1.05, spear: 1.35, javelin: 0.9, bow: 0.95, hatchet: 0.88, pick: 0.98, mallet: 0.74, hoe: 1.3, fishspear: 1.45, chisel: 0.5, stick: 1.05, stone: 0.3 });

/** @type {Readonly<Record<string, (k: ClayKit) => void>>} */
const MODELS = Object.freeze({
  club(k) {
    k.add(rod(0.035), WOOD(), { at: [-0.1, 0, 0], size: [0.8, 1, 1] });
    k.add(ball(12, 8), WOOD(), { at: [0.34, 0, 0], size: [0.2, 0.095, 0.095] });
    for (let q = 0; q < 5; q++) k.add(new THREE.ConeGeometry(1, 1, 5), STONE(), { at: [0.36, Math.cos(q * 1.257) * 0.1, Math.sin(q * 1.257) * 0.1], turn: [q * 1.257, 0, 0], size: [0.026, 0.07, 0.026] });
  },
  axe(k) {
    k.add(rod(0.03), WOOD(), { size: 1 });
    k.add(new THREE.CylinderGeometry(1, 1, 1, 14), STONE(), { at: [0.36, 0.1, 0], turn: [Math.PI / 2, 0, 0], size: [0.13, 0.045, 0.16] });
    k.add(ball(10, 6), CORD(), { at: [0.36, 0, 0], size: [0.07, 0.05, 0.05] });
  },
  spear(k) {
    k.add(rod(0.014), WOOD(), { size: 1 });
    k.add(new THREE.ConeGeometry(1, 1, 5).rotateZ(-Math.PI / 2), STONE(), { at: [0.54, 0, 0], size: [0.17, 0.045, 0.018] });
    k.add(ball(8, 6), CORD(), { at: [0.45, 0, 0], size: [0.045, 0.024, 0.024] });
  },
  javelin(k) {
    k.add(rod(0.014), PALE(), { size: 1 });
    k.add(new THREE.ConeGeometry(1, 1, 5).rotateZ(-Math.PI / 2), STONE(), { at: [0.53, 0, 0], size: [0.13, 0.034, 0.014] });
    for (const y of [-1, 1]) k.add(new THREE.BoxGeometry(1, 1, 1), clay(8, 0.6, 0.5), { at: [-0.42, y * 0.03, 0], size: [0.14, 0.045, 0.006] });
  },
  sword(k) {
    k.add(new THREE.CylinderGeometry(1, 1, 1, 4).rotateZ(-Math.PI / 2), BRONZE(), { at: [0.12, 0, 0], size: [0.6, 0.055, 0.016] });
    k.add(new THREE.ConeGeometry(1, 1, 4).rotateZ(-Math.PI / 2), BRONZE(), { at: [0.48, 0, 0], size: [0.13, 0.055, 0.016] });
    k.add(rod(0.026), WOOD(), { at: [-0.34, 0, 0], size: [0.28, 1, 1] });
    k.add(new THREE.BoxGeometry(1, 1, 1), BRONZE(), { at: [-0.19, 0, 0], size: [0.04, 0.2, 0.05] });
    k.add(ball(8, 6), BRONZE(), { at: [-0.49, 0, 0], size: 0.036 });
  },
  bronzespear(k) {
    k.add(rod(0.014), WOOD(), { size: 1 });
    k.add(new THREE.ConeGeometry(1, 1, 4).rotateZ(-Math.PI / 2), BRONZE(), { at: [0.55, 0, 0], size: [0.2, 0.055, 0.014] });
    k.add(rod(0.024), BRONZE(), { at: [0.42, 0, 0], size: [0.09, 1, 1] });
  },
  pike(k) {
    k.add(rod(0.011), PALE(), { size: 1 });
    k.add(new THREE.ConeGeometry(1, 1, 4).rotateZ(-Math.PI / 2), IRON(), { at: [0.55, 0, 0], size: [0.13, 0.03, 0.01] });
    k.add(rod(0.017), IRON(), { at: [0.44, 0, 0], size: [0.12, 1, 1] });
    k.add(new THREE.BoxGeometry(1, 1, 1), IRON(), { at: [0.47, 0, 0], size: [0.012, 0.1, 0.012] });
  },
  crossbow(k) {
    k.add(new THREE.BoxGeometry(1, 1, 1), WOOD(), { at: [-0.05, 0, 0], size: [0.9, 0.07, 0.06] });
    for (const s of [-1, 1]) for (let q = 0; q < 4; q++) k.add(rod(0.022), IRON(), { at: [0.36 - q * q * 0.016, 0.03, s * (0.06 + q * 0.11)], turn: [0, s * (1.45 - 0.1 * q - 1.5708 * 2), 0], size: [0.13, 1, 1] });
    for (const s of [-1, 1]) k.add(rod(0.006), CORD(), { at: [0.13, 0.035, s * 0.21], turn: [0, s * 1.06, 0], size: [0.48, 1, 1] });
    k.add(rod(0.012), PALE(), { at: [0.22, 0.05, 0], size: [0.5, 1, 1] });
  },
  rifle: (k) => gun(k, { barrel: 0.62, thick: 0.018 }),
  longgun(k) {
    gun(k, { barrel: 0.72, thick: 0.015 });
    k.add(rod(0.024), IRON(), { at: [0.02, 0.095, 0], size: [0.26, 1, 1] });
    for (const x of [-0.07, 0.1]) k.add(new THREE.BoxGeometry(1, 1, 1), IRON(), { at: [x, 0.065, 0], size: [0.02, 0.05, 0.02] });
  },
  autorifle(k) {
    gun(k, { barrel: 0.46, thick: 0.02, stock: IRON() });
    k.add(new THREE.BoxGeometry(1, 1, 1), IRON(), { at: [0.05, -0.13, 0], turn: [0, 0, 0.22], size: [0.07, 0.2, 0.034] });
    k.add(new THREE.BoxGeometry(1, 1, 1), WOOD(), { at: [0.24, 0.01, 0], size: [0.24, 0.06, 0.055] });
  },
  rocket(k) {
    k.add(rod(0.06), clay(95, 0.2, 0.34), { size: [0.9, 1, 1] });
    k.add(new THREE.ConeGeometry(1, 1, 12, 1, true).rotateZ(Math.PI / 2), IRON(), { at: [-0.47, 0, 0], size: [0.14, 0.1, 0.1] });
    k.add(new THREE.ConeGeometry(1, 1, 12).rotateZ(-Math.PI / 2), clay(12, 0.7, 0.45), { at: [0.52, 0, 0], size: [0.2, 0.09, 0.09] });
    k.add(new THREE.BoxGeometry(1, 1, 1), IRON(), { at: [0.05, -0.11, 0], size: [0.05, 0.14, 0.04] });
    k.add(new THREE.BoxGeometry(1, 1, 1), IRON(), { at: [0.1, 0.09, 0.02], size: [0.1, 0.05, 0.02] });
  },
  bow(k) {
    // Its belly ahead, the string behind.
    for (let q = 0; q < 10; q++) {
      const at = (/** @type {number} */ u) => [Math.sin(u * 1.15) * 0.55, Math.cos(u * 1.15) * 0.42 - 0.17];
      const [x0, y0] = at((q / 10) * 2 - 1);
      const [x1, y1] = at(((q + 1) / 10) * 2 - 1);
      k.add(rod(0.022), WOOD(), { at: [(x0 + x1) / 2, (y0 + y1) / 2, 0], turn: [0, 0, Math.atan2(y1 - y0, x1 - x0)], size: [Math.hypot(x1 - x0, y1 - y0) * 1.1, 1, 1] });
    }
    k.add(rod(0.006), CORD(), { at: [0, 0, 0], size: [1, 1, 1] });
  },
});
/** What those at work hold: large heads, to be known from far off. @type {Readonly<Record<string, (k: ClayKit) => void>>} */
const TOOLS = Object.freeze({
  hatchet(k) {
    k.add(rod(0.036), WOOD(), { size: 1 });
    k.add(new THREE.CylinderGeometry(1, 1, 1, 14, 1, false, -0.9, 1.8), STONE(), { at: [0.36, 0.02, 0], turn: [Math.PI / 2, 0, 0], size: [0.2, 0.06, 0.26] });
    k.add(ball(10, 6), CORD(), { at: [0.36, 0, 0], size: [0.08, 0.06, 0.06] });
  },
  pick(k) {
    k.add(rod(0.032), WOOD(), { size: 1 });
    for (const y of [-1, 1]) k.add(new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0).rotateZ(y > 0 ? 0 : Math.PI), STONE(), { at: [0.4, 0, 0], turn: [0, 0, y * 0.25], size: [0.06, 0.3, 0.05] });
    k.add(ball(10, 6), CORD(), { at: [0.4, 0, 0], size: [0.075, 0.065, 0.065] });
  },
  mallet(k) {
    k.add(rod(0.042), WOOD(), { size: 1 });
    k.add(new THREE.CylinderGeometry(1, 1, 1, 14), PALE(), { at: [0.36, 0, 0], size: [0.13, 0.4, 0.13] });
  },
  hoe(k) {
    k.add(rod(0.02), WOOD(), { size: 1 });
    k.add(new THREE.ConeGeometry(1, 1, 5), STONE(), { at: [0.45, -0.1, 0], turn: [0, 0, Math.PI - 0.35], size: [0.035, 0.24, 0.085] });
    k.add(ball(8, 6), CORD(), { at: [0.46, 0, 0], size: [0.045, 0.034, 0.034] });
  },
  fishspear(k) {
    k.add(rod(0.014), PALE(), { size: 1 });
    for (const y of [-1, 0, 1]) k.add(new THREE.ConeGeometry(1, 1, 5).rotateZ(-Math.PI / 2), STONE(), { at: [0.56, y * 0.035, 0], turn: [0, 0, y * 0.16], size: [0.17, 0.014, 0.014] });
    k.add(ball(8, 6), CORD(), { at: [0.48, 0, 0], size: [0.04, 0.035, 0.026] });
  },
  // What a creature picks up, before anybody makes a thing.
  stick(k) {
    k.add(rod(0.03), WOOD(), { size: 1 });
    k.add(rod(0.06), WOOD(), { at: [0.24, 0.05, 0.05], turn: [0, -0.6, 0.5], size: 0.24 });
    k.add(ball(8, 6), WOOD(), { at: [-0.47, 0, 0], size: [0.05, 0.042, 0.042] });
  },
  stone(k) {
    k.add(new THREE.IcosahedronGeometry(1, 1), STONE(), { size: [0.5, 0.36, 0.42] });
  },
  chisel(k) {
    k.add(ball(12, 8), STONE(), { at: [0.2, 0, 0], size: [0.3, 0.17, 0.15] });
    k.add(rod(0.08), CORD(), { at: [-0.2, 0, 0], size: [0.6, 1, 1] });
  },
});
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
export { material as weaponMaterial };
/** @type {Map<string, THREE.BufferGeometry>} */
const made = new Map();
/** @param {string} key */
export function weaponModel(key) {
  let g = made.get(key);
  if (!g) {
    const k = new ClayKit();
    (MODELS[key] ?? TOOLS[key] ?? MODELS.club)(k);
    made.set(key, (g = k.build()));
  }
  return g;
}
export const WEAPONS = Object.freeze(Object.keys(MODELS));

/** A skin drum, one high and about as wide, standing on y = 0. */
export function drumModel() {
  let g = made.get("drum");
  if (!g) {
    const k = new ClayKit();
    k.add(post(0.5, 0.38, 20), WOOD(), { size: [1, 0.92, 1] });
    k.add(ball(20, 8), PALE(), { at: [0, 0.92, 0], size: [0.5, 0.07, 0.5] });
    for (const y of [0.18, 0.84]) k.add(hoop(0.07), CORD(), { at: [0, y, 0], size: y > 0.5 ? 0.51 : 0.42 });
    for (let q = 0; q < 10; q++) k.add(rod(0.03).rotateZ(Math.PI / 2).rotateX((q % 2 ? 1 : -1) * 0.3).rotateY(-q * 0.628), CORD(), { at: [Math.cos(q * 0.628) * 0.47, 0.51, Math.sin(q * 0.628) * 0.47], size: 0.66 });
    made.set("drum", (g = k.build()));
  }
  return g;
}

/** What one gives another: a basket heaped with fruit, one across, standing on y = 0. */
export function giftModel() {
  let g = made.get("gift");
  if (!g) {
    const k = new ClayKit();
    basket(k, [0, 0, 0], 1, "fruit", 3);
    made.set("gift", (g = k.build()));
  }
  return g;
}

/** A round shield of hide on a hoop, one across, its face along x. */
export function shieldModel() {
  const k = new ClayKit();
  k.add(ball(18, 10), new THREE.Color(1, 1, 1), { size: [0.09, 0.47, 0.47] });
  k.add(hoop(0.09), WOOD(), { turn: [0, 0, Math.PI / 2], size: [0.48, 0.48, 0.48] });
  k.add(ball(10, 8), PALE(), { at: [0.08, 0, 0], size: [0.06, 0.12, 0.12] });
  return k.build();
}
