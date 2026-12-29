// @ts-check
// Which parts have an authored rigblock (docs/design/rigblocks.md), read from their genes by the same rules the builder
// picks them with, and the authored part that stands in for one that has none. The Creature editor offers and draws only
// authored parts (the user, 2026-12-22): a kind with none is left out of its palette until it is modelled, and a body that
// comes with such a part has the nearest authored one in its place, or, where nothing is near (a fin, a wing, a horn), goes
// without. A new rigblock needs nothing here once the builder's rules pick it. Pure.

import { A, SLOT_BLOCKS, clearHandles, mouthHandlesFromGenes, readSlot, slotPresent, writeShape, writeTurn } from "./genes.js";
import { EYE_RIGBLOCK_GRADE } from "./build.js";
import { limbPlanOf, tentaclePlanOf } from "./planned-limb.js";
import { rungOf } from "./ladders.js";
import { PRESET } from "./presets.js";
import { appendageTags } from "./tags.js";

/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./genes.js").SlotKind} SlotKind */

/** Beaks whose own rigblock is still to be sculpted: the general beak draws them, so the palette would show it four times. */
const AWAITING = new Set(["probeBill", "spoonBill", "crusherBeak"]);

/**
 * The rigblock a part of these genes is drawn by, or null (it is drawn procedurally).
 * @param {SlotKind | "head"} kind
 * @param {Readonly<Record<string, number>>} genes a slot's; genes left out are 0
 * @returns {string | null}
 */
export function rigblockFor(kind, genes) {
  const g = /** @type {Record<string, number>} */ (new Proxy(genes, { get: (t, k) => /** @type {any} */ (t)[k] ?? 0 }));
  if (kind === "app") {
    const plan = limbPlanOf(g, 1);
    return plan ? plan.end : tentaclePlanOf(g);
  }
  if (kind === "eye") return rungOf("eye", g.grade) >= EYE_RIGBLOCK_GRADE ? "round_eye" : null;
  if (kind === "mouth") {
    const rung = rungOf("jaw", g.jaw);
    if (rung === 0) return null;
    if (rung === 1) return g.filter >= 0.6 ? null : "grinding_mouth";
    return g.beak >= 0.5 ? (g.hook >= 0.5 ? "hook_beak" : "beak") : g.teeth >= 0.15 ? "carnivore_jaw" : "grinding_mouth";
  }
  return null;
}

/** The rigblocks that are hands: an arm whose genes give it a foot instead (a claw arm's talon) waits for its own. */
const HANDS = new Set(["hand", "pincer"]);

/** Whether a palette variant is drawn by a rigblock of its own. @param {import("./presets.js").Preset} preset */
export function hasRigblock(preset) {
  const id = rigblockFor(preset.block, preset.genes);
  return !!id && !AWAITING.has(preset.key) && (preset.category !== "arms" || HANDS.has(id));
}

/**
 * The palette variant that stands in for a part with no rigblock, or null when none is near it.
 * @param {SlotKind} kind
 * @param {Readonly<Record<string, number>>} g
 * @returns {string | null}
 */
export function standInFor(kind, g) {
  if (kind === "eye") return "pinholeEye";
  if (kind === "mouth") return "jaw";
  if (kind !== "app") return null;
  const tags = appendageTags(g, 1);
  if (tags.includes("wing")) return null;
  if (tags.includes("tentacle") || (g.skeleton < 0.5 && g.webbing < 0.2)) return "suckerTentacle";
  if (tags.includes("grasper")) return "grasper";
  // A jointed leg on another foot (a single hoof, a web, a hooked claw), and a fleshy, boned fin: a leg by degrees.
  if (tags.includes("foot") || (g.skeleton >= 0.45 && g.joints >= 0.3)) return g.fuse >= 0.4 ? "clovenLeg" : g.keratin >= 0.5 ? "clawedLeg" : "leg";
  return g.skeleton >= 0.5 && g.webbing < 0.2 ? "grasper" : null;
}

/** What a stand-in keeps of the part it replaces: where it is, how it hangs and how big it is. */
const KEPT = new Set(["present", "at", "around", "seated", "lean", "spin", "sweep", "elevation", "length", "girth", "size", "bulge"]);

/** Whether a part made in code draws these genes as they are, laid on the skin or along the limb's bones (`src/render/3d/clay-parts/`): what grows on a hide, feelers, wings and tentacles. @param {SlotKind} kind @param {Readonly<Record<string, number>>} g */
export function codedFor(kind, g) {
  if (kind === "detail" || kind === "feeler") return true;
  if (kind !== "app") return false;
  const tags = appendageTags(g, 1);
  return tags.includes("wing") || (tags.includes("tentacle") && !tags.includes("caudal"));
}

/**
 * A body with only authored parts: each part with no rigblock replaced by the nearest that has one, or taken off.
 * @param {AnatomyGenes} anat not modified
 * @param {{ coded?: boolean }} [options] `coded`: what a part made in code draws is kept as well
 * @returns {{ anat: AnatomyGenes, replaced: { kind: SlotKind, slot: number, by: string }[], removed: { kind: SlotKind, slot: number }[] }}
 */
export function authoredOnly(anat, { coded = false } = {}) {
  const out = new Float32Array(anat);
  /** @type {{ kind: SlotKind, slot: number, by: string }[]} */
  const replaced = [];
  /** @type {{ kind: SlotKind, slot: number }[]} */
  const removed = [];
  for (const kind of /** @type {SlotKind[]} */ (Object.keys(SLOT_BLOCKS))) {
    for (let slot = 0; slot < SLOT_BLOCKS[kind].slots; slot++) {
      if (!slotPresent(out, kind, slot)) continue;
      const g = readSlot(out, kind, slot);
      if (rigblockFor(kind, g) || (coded && codedFor(kind, g))) continue;
      const by = standInFor(kind, g);
      const t = A.slot(kind, slot);
      if (!by) {
        out[t.present] = 0.2;
        if (kind === "app") writeShape(out, slot, null);
        removed.push({ kind, slot });
        continue;
      }
      const preset = PRESET[by].genes;
      for (const k of SLOT_BLOCKS[kind].genes) if (!KEPT.has(k)) out[t[k]] = preset[k] ?? (k in g && ["curl", "studs", "fuse", "membrane", "stalk", "hook", "mandible"].includes(k) ? 0 : g[k]);
      if (kind === "app") {
        // A limb of another build has other joints: it is laid afresh.
        writeShape(out, slot, null);
        for (const k of ["at", "around"]) out[t[k]] = g[k];
        clearHandles(out, "app", slot);
        writeTurn(out, "app", slot, null);
      }
      if (kind === "mouth") mouthHandlesFromGenes(out, slot, true);
      replaced.push({ kind, slot, by });
    }
  }
  return { anat: out, replaced, removed };
}
