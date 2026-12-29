// @ts-check
// The things the test pages give creatures to hold: a fruit, a spear and a carcass, drawn as simply as they can be told apart.

import * as THREE from "three";

/** @typedef {import("../../src/render/body-rig/hold.js").Thing} Thing */
/** @typedef {"food" | "spear" | "corpse"} Kind */
/** And the live ones: which body, how big beside its holder and how heavy. @type {Readonly<Record<"small" | "big", { plan: string, size: number, weight: number }>>} */
export const CREATURES = Object.freeze({ small: { plan: "fourLegs", size: 0.42, weight: 0.12 }, big: { plan: "sixLegs", size: 1.1, weight: 1.6 } });

/** How big and how heavy each is, for a body of this scale. @param {Kind} kind @param {number} S @returns {Omit<Thing, "p" | "q">} */
export const sizeOf = (kind, S) => (kind === "food" ? { half: 0, r: 0.045 * S, weight: 0.03 } : kind === "spear" ? { half: 0.46 * S, r: 0.012 * S, weight: 0.05, at: -0.1 } : { half: 0.24 * S, r: 0.085 * S, weight: 0.5 });

const FRUIT = new THREE.MeshStandardMaterial({ color: 0xd8543a, roughness: 0.55 });
const LEAF = new THREE.MeshStandardMaterial({ color: 0x6f9a3c, roughness: 0.7 });
const WOOD = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.8 });
const STONE = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, roughness: 0.45 });
const HIDE = new THREE.MeshStandardMaterial({ color: 0x9c7f6a, roughness: 0.8 });

/** @param {THREE.Material} m @param {THREE.BufferGeometry} g */
export const piece = (m, g) => Object.assign(new THREE.Mesh(g, m), { castShadow: true, receiveShadow: true });

/** A thing to look at, its length along x. @param {Kind} kind @param {Thing} t */
export function drawn(kind, t) {
  const g = new THREE.Group();
  if (kind === "food") {
    g.add(piece(FRUIT, new THREE.SphereGeometry(t.r, 20, 14)));
    const leaf = piece(LEAF, new THREE.SphereGeometry(t.r * 0.5, 10, 8));
    leaf.scale.set(1, 0.5, 0.25);
    leaf.position.set(t.r * 0.35, 0, t.r * 0.95);
    g.add(leaf);
  } else if (kind === "spear") {
    g.add(piece(WOOD, new THREE.CylinderGeometry(t.r, t.r, t.half * 1.86, 10).rotateZ(Math.PI / 2)));
    const tip = piece(STONE, new THREE.ConeGeometry(t.r * 2.6, t.half * 0.24, 6).rotateZ(-Math.PI / 2));
    tip.position.x = t.half * 0.98;
    tip.scale.z = 0.55;
    g.add(tip);
  } else {
    // A small creature, dead: a body, a head, a tail and four legs in the air of it.
    g.add(piece(HIDE, new THREE.CapsuleGeometry(t.r * 0.95, (t.half - t.r) * 1.3, 6, 16).rotateZ(Math.PI / 2)));
    const head = piece(HIDE, new THREE.SphereGeometry(t.r * 0.72, 16, 12));
    head.position.set(t.half * 0.95, 0, -t.r * 0.1);
    head.scale.set(1.25, 0.9, 0.85);
    g.add(head);
    for (const [x, y] of [[0.45, 0.6], [0.45, -0.6], [-0.5, 0.6], [-0.5, -0.6]]) {
      const leg = piece(HIDE, new THREE.CapsuleGeometry(t.r * 0.2, t.r * 0.8, 4, 8));
      leg.position.set(x * t.half, y * t.r * 1.3, -t.r * 0.45);
      leg.rotation.set(y * 1.3, 0, x);
      g.add(leg);
    }
  }
  return g;
}
