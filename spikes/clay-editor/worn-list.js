// @ts-check
// What a creature in the editor's trial of the parts made in code wears (spikes/creature-editor.html): a list kept beside the
// genes, never in them. A mouth, an eye, a foot, a hand, a tentacle or a limb's shape goes with a slot of the genes, whose own part of
// today (its host) gives it its place, its bones and its numbers; everything else stands on the skin where it was put.
// Pure: no DOM, no three.

import { anatomyOf } from "../../src/core/anatomy/build.js";
import { rigblockFor } from "../../src/core/anatomy/authored.js";
import { A, PRESENT, SLOT_BLOCKS, readSlot } from "../../src/core/anatomy/genes.js";
import { headSpan, headVertebrae, readChain, remapAt } from "../../src/core/anatomy/spine.js";
import { CLAY_PARTS } from "../../src/render/3d/clay-parts/list.js";
import { tentacleOf } from "../../src/render/3d/clay-parts/clay-dress.js";
import { canBeLimb, groupOf as drawnGroup } from "../../src/render/3d/clay-parts/parts.js";
import { History, sameBlock } from "../../src/ui/creature-editor/history.js";

/** @typedef {import("../../src/core/anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../../src/render/3d/clay-parts/clay-wear.js").Worn} Worn */
/** @typedef {import("../../src/render/3d/clay-parts/list.js").ClayPart} ClayPart */
/** One thing worn: `uid` names it for as long as the creature is edited. @typedef {Worn & { uid: number }} Piece */
/** @typedef {import("../../src/render/3d/clay-parts/parts.js").Group} Group */

/** What a part is on, here: a tentacle is a limb, as in the game, not a thing on the skin. @param {string} id @returns {Group} */
export const groupOf = (id) => (canBeLimb(id) ? "shape" : drawnGroup(id));

/** @type {Map<string, ClayPart>} */
const BY_ID = new Map(CLAY_PARTS.map((p) => [p.id, p]));
/** @param {string} id @returns {ClayPart} */
export const partOf = (id) => /** @type {ClayPart} */ (BY_ID.get(id));

/** The kind of slot a group goes with, or null. @param {Group} g @returns {"app" | "eye" | "mouth" | null} */
export const slotKindOf = (g) => (g === "end" || g === "shape" ? "app" : g === "eye" || g === "mouth" ? g : null);

/** Mouths that take a place other than the hinged jaw's. @type {Record<string, string>} */
const MOUTH_HOST = { fangedJaw: "teeth", longSnout: "teeth", underbiteJaw: "teeth", needleMaw: "teeth", sabreJaw: "teeth", beak: "beak", probeBill: "beak", spoonBill: "beak", crusherBeak: "beak", sawBill: "beak", hookBeak: "hookBeak" };
/** Each shape of leg and arm: the limb of today it is laid over, and the foot or hand it comes with. @type {Record<string, [preset: string, end: string]>} */
const LIMB_HOST = {
  mammalLeg: ["leg", "paw"], drumstick: ["clawedLeg", "talonFoot"], hunterLeg: ["clawedLeg", "talonFoot"], flatLeg: ["leg", "flatFoot"], runnerLeg: ["clovenLeg", "clovenHoof"], pillar: ["leg", "pillarFoot"], frogLeg: ["leg", "webbedFoot"], insectLeg: ["leg", "insectFoot"],
  apeArm: ["grasper", "hand"], simpleArm: ["grasper", "threeFinger"], raptorArm: ["grasper", "clawHand"], mantisArm: ["grasper", "scytheHand"], crabArm: ["grasper", "pincer"], bonelessArm: ["grasper", "twoFinger"],
};
/** The end of today each kind of foot takes the place of. @type {Record<string, string>} */
const FOOT_HOST = { paw: "pawFoot", talon: "clawFoot", hoof: "clovenHoof" };

/** The variant of today that carries a part, or null for one that stands on the skin by itself; a foot's or hand's is an end preset. @param {string} id @returns {string | null} */
export function hostOf(id) {
  const { seat, on } = partOf(id);
  // A tentacle is carried by the variant of the same name.
  if (canBeLimb(id)) return id;
  if (seat === "mouth") return MOUTH_HOST[id] ?? "jaw";
  if (seat === "eye") return "lensEye";
  if (seat === "leg") return LIMB_HOST[id][0];
  if (seat === "foot") return FOOT_HOST[on ?? "paw"];
  return seat === "hand" ? "graspHand" : null;
}

/** What comes on with a part from the palette: a leg brings its foot. @param {string} id @returns {Omit<Worn, "slot">[]} */
export const comesWith = (id) => {
  if (canBeLimb(id)) return [{ id, limb: "any" }];
  return partOf(id).seat === "leg" ? [{ id }, { id: LIMB_HOST[id][1] }] : [{ id }];
};

/** @param {readonly Piece[]} list */
const nextUid = (list) => list.reduce((n, p) => Math.max(n, p.uid), 0) + 1;

/**
 * The list with something more on it, in the place of what it replaces: the same piece, the same place on the same slot, or
 * the tail the body has.
 * @param {readonly Piece[]} list @param {Worn & { uid?: number }} worn @returns {Piece[]}
 */
export function withPiece(list, worn) {
  const g = groupOf(worn.id);
  const uid = worn.uid ?? nextUid(list);
  const gone = (/** @type {Piece} */ p) => p.uid === uid || (groupOf(p.id) === g && (g === "tail" || (g !== "skin" && p.slot === worn.slot)));
  return [...list.filter((p) => !gone(p)), { ...worn, uid }];
}

/** @param {readonly Piece[]} list @param {readonly Omit<Worn, "slot">[]} worn @param {number} slot */
export const claimed = (list, worn, slot) => worn.reduce((l, w) => withPiece(l, { ...w, slot }), /** @type {Piece[]} */ ([...list]));

/** What a slot wears. @param {readonly Piece[]} list @param {string} kind a slot kind @param {number} slot */
export const onSlot = (list, kind, slot) => list.filter((p) => slotKindOf(groupOf(p.id)) === kind && p.slot === slot);

/** Without what the genes no longer have a place for. @param {readonly Piece[]} list @param {AnatomyGenes} anat @returns {Piece[]} */
export const kept = (list, anat) => list.filter((p) => {
  const kind = slotKindOf(groupOf(p.id));
  return !kind || (p.slot !== undefined && p.slot >= 0 && p.slot < SLOT_BLOCKS[kind].slots && anat[A.slot(kind, p.slot).present] >= PRESENT);
});

/** The part made in code for each made in Blender. @type {Record<string, string>} */
const IN_CODE = { grinding_mouth: "grindingMouth", carnivore_jaw: "fangedJaw", beak: "beak", hook_beak: "hookBeak", round_eye: "roundEye", paw: "paw", talon: "talonFoot", hoof: "clovenHoof", hand: "hand", pincer: "pincer" };
/** A body's own parts, each in its version made in code. @param {AnatomyGenes} anat @returns {Piece[]} */
export function dressed(anat) {
  /** @type {Piece[]} */
  let list = [];
  for (const kind of /** @type {const} */ (["mouth", "eye", "app"])) {
    for (let slot = 0; slot < SLOT_BLOCKS[kind].slots; slot++) {
      if (anat[A.slot(kind, slot).present] < PRESENT) continue;
      const id = IN_CODE[rigblockFor(kind, readSlot(anat, kind, slot)) ?? ""];
      if (id) list = withPiece(list, { id, slot });
    }
  }
  // Its tentacles, as the game draws them.
  for (const p of anatomyOf(anat).parts) {
    if (p.kind === "app" && p.tags.includes("tentacle") && p.role && p.genes) list = withPiece(list, { id: tentacleOf(p.genes, p.role), limb: "any", slot: p.slot });
  }
  return list;
}

/** The list once the spine has gained or lost vertebrae at an end: everything stays on its vertebra. @param {readonly Piece[]} list @param {AnatomyGenes} anat before @param {number} count after @param {"nose" | "tail"} end @returns {Piece[]} */
export function carried(list, anat, count, end) {
  const c = readChain(anat);
  const head = headVertebrae(headSpan(anat), c.spacing);
  const go = (/** @type {number} */ at) => remapAt(at, c.count, count, end, head);
  return list.map((p) => (p.at === undefined || count === c.count ? p : { ...p, at: go(p.at), ...(p.row ? { row: { ...p.row, to: go(p.row.to) } } : {}) }));
}

/** The numbers a piece may carry in a link, and their ranges. @type {Record<string, [number, number]>} */
const NUMBERS = { slot: [0, 64], a: [0, 1], b: [0, 1], at: [0, 1], around: [0, 1], size: [0.02, 2], spin: [-7, 7], lean: [0, 0.95], sink: [-1, 1], tip: [-1.4, 1.4] };
const round = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;

/** The list as text for a link. @param {readonly Piece[]} list */
export const packWorn = (list) => JSON.stringify(list.map((p) => ({ id: p.id, ...Object.fromEntries(Object.keys(NUMBERS).filter((k) => /** @type {any} */ (p)[k] !== undefined).map((k) => [k, round(/** @type {any} */ (p)[k])])), ...(p.pair ? { pair: 1 } : {}), ...(p.row ? { row: [round(p.row.to), p.row.count, round(p.row.swell ?? 0)] } : {}) })));

/** The list a link holds; what makes no sense in it is left out. @param {string | null} text @returns {Piece[] | null} null when it cannot be read at all */
export function unpackWorn(text) {
  if (!text) return null;
  /** @type {any} */
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  /** @type {Piece[]} */
  let list = [];
  for (const q of raw.slice(0, 200)) {
    if (!q || typeof q !== "object" || !BY_ID.has(q.id)) continue;
    /** @type {any} */
    const p = { id: q.id };
    for (const [k, [lo, hi]] of Object.entries(NUMBERS)) if (Number.isFinite(q[k])) p[k] = Math.max(lo, Math.min(hi, q[k]));
    if (q.pair) p.pair = true;
    if (Array.isArray(q.row) && q.row.length === 3 && q.row.every(Number.isFinite)) p.row = { to: Math.max(0, Math.min(1, q.row[0])), count: Math.max(2, Math.min(ROW_MOST, Math.round(q.row[1]))), swell: Math.max(0, Math.min(2, q.row[2])) };
    if (canBeLimb(p.id)) p.limb = "any";
    if (slotKindOf(groupOf(p.id)) && !Number.isInteger(p.slot)) continue;
    list = withPiece(list, p);
  }
  return list;
}

/** The most of one part in a row along the back. */
export const ROW_MOST = 12;

/** The editor's undo and redo, with what was worn at each step. */
export class WornHistory extends History {
  /** @param {AnatomyGenes} first @param {Piece[]} worn */
  constructor(first, worn) {
    super(first);
    /** @type {Piece[][]} */
    this.worns = [worn];
    /** What goes with the next block pushed. @type {Piece[] | null} */
    this.next = null;
  }

  get worn() {
    return this.worns[this.at];
  }

  /** A new state, when the block or what is worn differs. @override @param {AnatomyGenes} anat @param {import("../../src/ui/creature-editor/history.js").Place | null} [place] */
  push(anat, place = null) {
    const worn = this.next ?? this.worn;
    if (sameBlock(anat, this.current) && JSON.stringify(worn) === JSON.stringify(this.worn)) return false;
    for (const l of [this.stack, this.places, this.worns]) l.length = this.at + 1;
    this.stack.push(new Float32Array(anat));
    this.places.push(place ? [place[0], place[1], place[2]] : null);
    this.worns.push(worn);
    if (this.stack.length > this.cap) for (const l of [this.stack, this.places, this.worns]) l.shift();
    this.at = this.stack.length - 1;
    return true;
  }
}
