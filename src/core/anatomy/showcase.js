// @ts-check
// Showing a part on its own: a plain clay torso with one palette variant on it, and the box round that part,
// so the gallery and the editor's tiles can aim a camera at it. Pure (no three).

import { applyEdit, leapSession } from "./edit.js";
import { buildSculpt } from "./sculpts.js";

/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./presets.js").Preset} Preset */

/** The plain torso: a plump, short body with a head, a pair of eyes and a jaw, and nothing else. */
export const TORSO = Object.freeze({
  label: "Torso",
  header: { size: 0.46, vertebrae: 0.5, length: 0.45, muscle: 0.55, stiffness: 0.5, respiration: 0.3, bladder: 0.3, venom: 0 },
  girth: [0.4, 0.6, 0.72, 0.76, 0.74, 0.68, 0.56, 0.4, 0.26, 0.14],
  depth: 0.58,
  mouth: "jaw",
  head: { width: 0.6, depth: 0.55, snout: 0.35, gape: 0.5, teeth: 0.1 },
  slots: /** @type {[import("./genes.js").SlotKind, string, Partial<Record<string, number>>?][]} */ ([["eye", "lensEye", { at: 0.08, around: 0.3, size: 0.55, bulge: 0.7 }]]),
  paint: { baseHue: 0.1, baseSat: 0.5, baseLight: 0.6, coatHue: 0.02, coatSat: 0.6, coatLight: 0.4, coatPattern: 0.6, coatAmount: 0.35, countershade: 0.7, bellyLight: 0.85 },
});

/**
 * The torso with one variant on it. The eyes' variants go on a torso with no eyes of its own.
 * @param {Preset} preset
 * @param {{ paint?: Partial<Record<string, number>> }} [options]
 * @returns {{ anat: AnatomyGenes, slot: number }}
 */
export function torsoWith(preset, options = {}) {
  const spec = { ...TORSO, slots: preset.block === "eye" ? [] : TORSO.slots, paint: { ...TORSO.paint, ...options.paint } };
  const base = buildSculpt(/** @type {any} */ (spec));
  const r = applyEdit(base, { op: "add", preset: preset.key }, leapSession(base, null, { all: true }));
  if (!r.ok) throw new Error(`${preset.key}: ${r.reason}`);
  return { anat: r.anat, slot: r.slot };
}

/**
 * The box round a placed variant's own part (the right-hand one of a pair), in the creature's metres: its middle
 * and the length of its diagonal. For a head preset, the mouth.
 * @param {Anatomy} an
 * @param {Preset} preset
 * @param {number} slot
 * @returns {{ centre: [number, number, number], size: number }}
 */
export function partBox(an, preset, slot) {
  const part = an.parts.find((p) => p.kind === preset.block && p.slot === slot && p.side <= 0);
  /** @type {[number, number, number]} */
  const min = [Infinity, Infinity, Infinity];
  /** @type {[number, number, number]} */
  const max = [-Infinity, -Infinity, -Infinity];
  const grow = (/** @type {ArrayLike<number>} */ v, r = 0) => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], v[i] - r);
      max[i] = Math.max(max[i], v[i] + r);
    }
  };
  if (!part) {
    grow(an.bounds.min);
    grow(an.bounds.max);
  } else if (part.kind === "mouth") {
    for (const j of part.joints) grow(j, part.size);
  } else {
    for (const j of part.joints) grow(j, part.rootRadius);
    grow(part.fanOrigin);
    for (const r of part.rays) grow([part.fanOrigin[0] + r.dir[0] * r.length, part.fanOrigin[1] + r.dir[1] * r.length, part.fanOrigin[2] + r.dir[2] * r.length]);
    const index = an.parts.indexOf(part);
    for (const r of an.rigid) if (r.part === index) grow([r.base[0] + r.dir[0] * r.length, r.base[1] + r.dir[1] * r.length, r.base[2] + r.dir[2] * r.length], r.radius);
    if (part.anchor) grow(part.anchor);
    for (const p of an.prims) if (part.bones.includes(p.bone)) grow(p.a, p.kind === "ellipsoid" ? p.r[0] : p.ra);
  }
  return { centre: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], size: Math.max(0.01, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])) };
}

/**
 * One part alone, for the editor to show under the pointer while it is dragged in from the palette (as Spore's editor
 * does): the anatomy with only that part's flesh and pieces (its right-hand one of a pair), and the box round it.
 * @param {Anatomy} an a body with the part on it (`torsoWith`)
 * @param {Preset} preset
 * @param {number} slot
 * @returns {{ anatomy: Anatomy, centre: [number, number, number], size: number, mouth?: boolean } | null} `mouth` for a
 *   mouth, which has no flesh of its own and is drawn by itself
 */
export function partAlone(an, preset, slot) {
  if (preset.block === "mouth") {
    // A mouth alone: no flesh, only the mouth (the kit's, or its rigblock).
    const m = (an.mouths ?? [an.mouth]).find((q) => q.slot === slot);
    if (!m) return null;
    const anatomy = { ...an, prims: [], rigid: [], mouth: m, mouths: [m], parts: an.parts.map((p) => (p.kind === "mouth" && p.slot === slot ? p : { ...p, kind: /** @type {any} */ ("gone") })) };
    return { anatomy, mouth: true, ...partBox(an, preset, slot) };
  }
  const part = an.parts.find((p) => p.kind === preset.block && p.slot === slot && p.side <= 0);
  if (!part) return null;
  const index = an.parts.indexOf(part);
  // No mouth either: `mouthRigblock` gives a hinged jaw the grinding mouth whatever `rigblocks.mouth` says, so the torso's
  // own mouth must leave the list, not only its rigblock (the cards of the Feet and hands tab showed the grinding mouth).
  const anatomy = { ...an, rigblocks: an.rigblocks ? { ...an.rigblocks, mouth: undefined } : an.rigblocks, mouths: [], prims: an.prims.filter((p) => (p.group ?? 0) === index + 1), rigid: an.rigid.filter((r) => r.part === index), parts: an.parts.map((p, i) => (i === index ? p : { ...p, kind: /** @type {any} */ ("gone"), planned: undefined, chain: undefined })) };
  // Every other part is gone, its rigblocks too (a pair's other foot was still drawn by its plan).
  return { anatomy, ...partBox(an, preset, slot) };
}

/**
 * A limb's end alone (its foot or hand), for the editor to show under the pointer while a foot or hand is dragged in
 * from the palette: `partAlone` with only the flesh and pieces on the end's bones (the fan, never the limb's), and the
 * box round them.
 * @param {Anatomy} an a body with the limb on it (`torsoWith` of the limb preset the end comes from)
 * @param {Preset} preset that limb preset
 * @param {number} slot
 * @returns {{ anatomy: Anatomy, centre: [number, number, number], size: number } | null}
 */
export function endAlone(an, preset, slot) {
  const alone = partAlone(an, preset, slot);
  if (!alone) return null;
  const part = an.parts.find((p) => p.kind === "app" && p.slot === slot && p.side <= 0);
  if (!part) return null;
  const ends = new Set(part.bones.filter((b) => !an.bones[b].tags.includes("limb")));
  const anatomy = { ...alone.anatomy, prims: alone.anatomy.prims.filter((p) => ends.has(p.bone)), rigid: alone.anatomy.rigid.filter((r) => ends.has(r.bone)) };
  /** @type {[number, number, number]} */
  const min = [Infinity, Infinity, Infinity];
  /** @type {[number, number, number]} */
  const max = [-Infinity, -Infinity, -Infinity];
  const grow = (/** @type {ArrayLike<number>} */ v, r = 0) => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], v[i] - r);
      max[i] = Math.max(max[i], v[i] + r);
    }
  };
  grow(part.fanOrigin);
  for (const r of part.rays) grow([part.fanOrigin[0] + r.dir[0] * r.length, part.fanOrigin[1] + r.dir[1] * r.length, part.fanOrigin[2] + r.dir[2] * r.length]);
  for (const b of ends) {
    grow(an.bones[b].head, an.bones[b].radius);
    grow(an.bones[b].tail, an.bones[b].radius);
  }
  return { anatomy, centre: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], size: Math.max(0.01, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])) };
}
