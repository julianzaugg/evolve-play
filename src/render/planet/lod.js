// @ts-check
// Level of detail for the spherical planet: which quadtree nodes of the six cube faces to draw for a camera
// position, and which already-built meshes cover them while finer ones are still being made. Pure, so the
// selection can be tested without a GPU.

import { cubeToSphere, FACE_COUNT, maxRadius, nodeArc, nodeRange } from "../../core/planet.js";

/** @typedef {import("../../core/planet.js").PlanetParams} PlanetParams */

/**
 * @typedef {object} LodNode
 * @property {number} key unique id of the node (see `nodeKey`)
 * @property {number} face
 * @property {number} level
 * @property {number} i
 * @property {number} j
 * @property {number} priority smaller is more urgent: distance over the node's size
 * @property {LodNode[] | null} children null for a leaf the camera wants drawn as it is
 */

/** Deepest level: a chunk there spans about 8 world units, a quad about a quarter of one. */
export const MAX_LEVEL = 9;
/** A node splits when the camera is closer than this many node widths. */
export const SPLIT = 4;
/**
 * Between which distances, in a parent chunk's widths, ground eases into that chunk's shape (MORPH in planet-shaders.js):
 * from where the last of a node's children may still be split to where it is itself given up.
 * @param {number} split
 */
export const easeOf = (split) => [(split + 1.5) / 2, split * 0.975];

/**
 * A numeric key for a node, unique across faces and levels.
 * @param {number} face
 * @param {number} level
 * @param {number} i
 * @param {number} j
 */
export function nodeKey(face, level, i, j) {
  return ((face * 16 + level) * 32768 + i) * 32768 + j;
}

const tmp = [0, 0, 0];

/**
 * The quadtree the camera wants: every face's nodes, split where the camera is close, with nodes hidden
 * behind the horizon left out, but for those beside one that shows.
 * @param {PlanetParams} p
 * @param {number} cx camera position, planet at the origin
 * @param {number} cy
 * @param {number} cz
 * @param {{ maxLevel?: number, split?: number, relief?: number, visible?: (x: number, y: number, z: number, r: number) => boolean }} [options]
 *   relief: how many times taller relief is drawn (taller peaks show from further past the horizon)
 *   visible: whether a sphere is in view; nodes out of view are not split, so the detail follows the view
 * @returns {LodNode[]} roots (faces wholly behind the horizon are absent)
 */
export function selectTree(p, cx, cy, cz, options = {}) {
  const maxLevel = options.maxLevel ?? MAX_LEVEL;
  const split = options.split ?? SPLIT;
  const visible = options.visible;
  const R = p.radius;
  const camR = Math.sqrt(cx * cx + cy * cy + cz * cz);
  const ux = cx / camR;
  const uy = cy / camR;
  const uz = cz / camR;
  // The camera sees ground up to its own horizon, plus peaks that rise above it beyond.
  // In a broken world the ground may curve away far below it, and the far wall shows from inside.
  const low = R - (p.breach?.depth ?? 0) * (options.relief ?? 1);
  const horizon = (camR > low ? Math.acos(low / camR) : 0) + Math.acos(low / maxRadius(p, options.relief ?? 1));

  /**
   * A node beyond the horizon, whole.
   * @param {number} face
   * @param {number} level
   * @param {number} i
   * @param {number} j
   * @returns {LodNode}
   */
  function plain(face, level, i, j) {
    const { u0, v0, size } = nodeRange(level, i, j);
    cubeToSphere(face, u0 + size / 2, v0 + size / 2, tmp);
    const arc = nodeArc(p, level);
    const dist = Math.max(0, Math.hypot(tmp[0] * R - cx, tmp[1] * R - cy, tmp[2] * R - cz) - arc * 0.75);
    return { key: nodeKey(face, level, i, j), face, level, i, j, priority: dist / arc, children: null };
  }

  /**
   * @param {number} face
   * @param {number} level
   * @param {number} i
   * @param {number} j
   * @returns {LodNode | null}
   */
  function visit(face, level, i, j) {
    const { u0, v0, size } = nodeRange(level, i, j);
    cubeToSphere(face, u0 + size / 2, v0 + size / 2, tmp);
    const arc = nodeArc(p, level);
    // Half the diagonal, with room for the spherified cube's stretch near face corners.
    const angularRadius = Math.min(Math.PI, (arc * 0.85) / R);
    const cosA = tmp[0] * ux + tmp[1] * uy + tmp[2] * uz;
    const angle = Math.acos(Math.max(-1, Math.min(1, cosA)));
    if (angle > horizon + angularRadius) return null;
    const dx = tmp[0] * R - cx;
    const dy = tmp[1] * R - cy;
    const dz = tmp[2] * R - cz;
    const dist = Math.max(0, Math.sqrt(dx * dx + dy * dy + dz * dz) - arc * 0.75);
    /** @type {LodNode} */
    const node = { key: nodeKey(face, level, i, j), face, level, i, j, priority: dist / arc, children: null };
    const inView = !visible || level < 2 || visible(tmp[0] * R, tmp[1] * R, tmp[2] * R, arc * 0.85 + maxRadius(p, options.relief ?? 1) - low);
    if (level < maxLevel && dist < split * arc && inView) {
      const kids = [0, 1, 2, 3].map((q) => visit(face, level + 1, i * 2 + (q & 1), j * 2 + (q >> 1)));
      // Every child behind the horizon: nothing of this node is visible after all.
      if (kids.every((kid) => !kid)) return null;
      // One behind the horizon stays, as it is: were it left out, then on coming up over the horizon, not yet built, it
      // would have this whole node stand in for its children, and the ground under the camera would go with them.
      node.children = kids.map((kid, q) => kid ?? plain(face, level + 1, i * 2 + (q & 1), j * 2 + (q >> 1)));
    }
    return node;
  }

  /** @type {LodNode[]} */
  const roots = [];
  for (let f = 0; f < FACE_COUNT; f++) {
    const r = visit(f, 0, 0, 0);
    if (r) roots.push(r);
  }
  return roots;
}

/**
 * How far from its centre anything of a chunk is drawn, with relief drawn so many times taller. Kept tight:
 * what is culled by it is most of the ground near the camera, and each chunk drawn for nothing costs a call.
 * @param {{ reach: number, swell: number, tall: number }} chunk see `ChunkData`
 * @param {number} relief
 */
export const drawnReach = ({ reach, swell, tall }, relief) => reach + swell * relief + tall * (relief - 1);

/**
 * Whether the shadow of a sphere could fall anywhere in view: whether the sphere, or any of the ground it darkens
 * down-sun of it, may lie within the view's planes. Never false for one whose shadow shows.
 * @param {readonly { normal: { x: number, y: number, z: number }, constant: number }[]} planes the view's, facing in
 * @param {{ x: number, y: number, z: number }} sun unit vector towards the sun
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} r
 */
export function shadowShows(planes, sun, x, y, z, r) {
  for (const { normal: n, constant } of planes) {
    // Outside this plane, and its shadow runs along it or further away.
    if (n.x * x + n.y * y + n.z * z + constant < -r && n.x * sun.x + n.y * sun.y + n.z * sun.z >= 0) return false;
  }
  return true;
}

/**
 * Every node in the tree, parents before children.
 * @param {LodNode[]} roots
 * @returns {LodNode[]}
 */
export function flatten(roots) {
  /** @type {LodNode[]} */
  const out = [];
  /** @param {LodNode} n */
  const walk = (n) => {
    out.push(n);
    if (n.children) for (const c of n.children) walk(c);
  };
  for (const r of roots) walk(r);
  return out;
}

/**
 * The leaves of the tree: what the camera would draw if every mesh were ready.
 * @param {LodNode[]} roots
 */
export function leaves(roots) {
  return flatten(roots).filter((n) => !n.children);
}

/**
 * Keys of ready meshes that cover the tree without overlap: each wanted leaf if it is ready, else the
 * nearest ready ancestor standing in for the whole subtree, else (just after zooming out) the leaf's
 * four ready children. Regions with nothing ready are left empty.
 * @param {LodNode[]} roots
 * @param {(key: number) => boolean} ready
 * @param {(n: LodNode) => number[]} childKeys keys of a node's four children
 * @returns {number[]}
 */
export function coverSet(roots, ready, childKeys) {
  /** @type {number[]} */
  const out = [];
  /**
   * @param {LodNode} n
   * @returns {number[] | null}
   */
  function cover(n) {
    if (!n.children) {
      if (ready(n.key)) return [n.key];
      const kids = childKeys(n);
      return kids.every(ready) ? kids : null;
    }
    /** @type {number[]} */
    const parts = [];
    let complete = true;
    for (const c of n.children) {
      const r = cover(c);
      if (!r) {
        complete = false;
        break;
      }
      parts.push(...r);
    }
    if (complete) return parts;
    return ready(n.key) ? [n.key] : null;
  }
  for (const r of roots) {
    const c = cover(r);
    if (c) out.push(...c);
  }
  return out;
}

/**
 * @param {LodNode} n
 * @returns {number[]}
 */
export function childKeysOf(n) {
  const out = [];
  for (let q = 0; q < 4; q++) out.push(nodeKey(n.face, n.level + 1, n.i * 2 + (q & 1), n.j * 2 + (q >> 1)));
  return out;
}
