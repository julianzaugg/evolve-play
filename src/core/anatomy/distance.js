// @ts-check
// How different two anatomies are: the fixed blocks gene by gene, and the slot blocks by matching each
// part to its most similar counterpart, so the same fin in a different slot is not a difference.

import { geneticDistance } from "../genome.js";
import { bodyShapeDistance } from "./mutate-body.js";
import { ANATOMY_GENES, LEGACY_BODY_GENES, PRESENT, SLOT_BLOCKS, SLOT_KINDS } from "./genes.js";

/** @typedef {import("./genes.js").SlotKind} SlotKind */

/**
 * Genes of the fixed blocks (header, head, paint), compared one to one. The old shape genes in the header and spine are
 * unread, so none of them counts; the body's shape itself is compared by `bodyShapeDistance`.
 */
const FIXED = Object.freeze(ANATOMY_GENES.flatMap((d) => ((d.block === "header" || d.block === "spine" || d.block === "head" || d.block === "paint") && !LEGACY_BODY_GENES.includes(d.index) ? [d.index] : [])));

/** How many genes the body's shape is worth in a distance: about as many as one limb. */
const SHAPE_WEIGHT = 20;

/**
 * Mean squared difference of two slots' genes, placement genes included unless `axesOnly`.
 * @param {ArrayLike<number>} a
 * @param {number} sa
 * @param {ArrayLike<number>} b
 * @param {number} sb
 * @param {SlotKind} kind
 * @param {boolean} axesOnly
 */
export function slotCost(a, sa, b, sb, kind, axesOnly) {
  const block = SLOT_BLOCKS[kind];
  let sum = 0;
  let n = 0;
  for (let j = 0; j < block.stride; j++) {
    const name = block.genes[j];
    if (name === "present" || (axesOnly && (name === "at" || name === "around"))) continue;
    const d = a[block.offsets[sa] + j] - b[block.offsets[sb] + j];
    sum += d * d;
    n++;
  }
  return sum / n;
}

/**
 * Match `b`'s present slots of a kind to `a`'s, greedily by similarity.
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 * @param {SlotKind} kind
 * @param {{ axesOnly?: boolean }} [options] ignore placement, so a moved part still matches itself
 * @returns {Int16Array} for each slot of `b`, the matching slot of `a`, or -1
 */
export function matchSlots(a, b, kind, options = {}) {
  const block = SLOT_BLOCKS[kind];
  const out = new Int16Array(block.slots).fill(-1);
  /** @type {[number, number, number][]} */
  const pairs = [];
  for (let sb = 0; sb < block.slots; sb++) {
    if (b[block.offsets[sb]] < PRESENT) continue;
    for (let sa = 0; sa < block.slots; sa++) {
      if (a[block.offsets[sa]] < PRESENT) continue;
      pairs.push([slotCost(a, sa, b, sb, kind, options.axesOnly ?? false), sa, sb]);
    }
  }
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  const usedA = new Set();
  for (const [, sa, sb] of pairs) {
    if (out[sb] !== -1 || usedA.has(sa)) continue;
    out[sb] = sa;
    usedA.add(sa);
  }
  return out;
}

/**
 * Root-mean-square difference of two anatomies, in [0, 1]. A part one has and the other lacks counts as
 * a full difference over its genes; the body's shape counts as much as `SHAPE_WEIGHT` genes.
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 */
export function anatomyDistance(a, b) {
  const shape = bodyShapeDistance(a, b);
  let sum = shape * shape * SHAPE_WEIGHT;
  let n = SHAPE_WEIGHT;
  for (const i of FIXED) {
    const d = a[i] - b[i];
    sum += d * d;
    n++;
  }
  for (const kind of SLOT_KINDS) {
    const block = SLOT_BLOCKS[kind];
    const genes = block.stride - 1;
    const match = matchSlots(a, b, kind);
    const matchedA = new Set();
    for (let sb = 0; sb < block.slots; sb++) {
      if (match[sb] >= 0) {
        sum += slotCost(a, match[sb], b, sb, kind, false) * genes;
        matchedA.add(match[sb]);
      } else if (b[block.offsets[sb]] >= PRESENT) {
        sum += genes;
      }
    }
    for (let sa = 0; sa < block.slots; sa++) if (a[block.offsets[sa]] >= PRESENT && !matchedA.has(sa)) sum += genes;
    // Over the slots there were before layout 6, so distances stay as they were (many more parts can pass 1: clamped).
    n += block.baseSlots * genes;
  }
  return Math.min(1, Math.sqrt(sum / n));
}

/**
 * Distance between two lineages, genome and anatomy together, in [0, 1].
 * @param {ArrayLike<number>} genomeA
 * @param {ArrayLike<number>} anatA
 * @param {ArrayLike<number>} genomeB
 * @param {ArrayLike<number>} anatB
 */
export function lineageDistance(genomeA, anatA, genomeB, anatB) {
  const g = geneticDistance(/** @type {Float32Array} */ (genomeA), /** @type {Float32Array} */ (genomeB));
  const d = anatomyDistance(anatA, anatB);
  return Math.sqrt((g * g + d * d) / 2);
}
