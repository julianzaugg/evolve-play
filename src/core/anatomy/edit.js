// @ts-check
// The editor's rules, pure: what an edit may change. At a body-plan radiation (a leap) the player picks
// the founder's form freely among the parts the lineage has earned (open) and the next rung up; between
// leaps the same editor only chooses within what mutation produced (reach mode), as the Cell editor does.
// Every part still costs physiology; nothing here is free.
//
// Slots keep their indices for the whole session, so a selection stays valid; `finishEdit`
// canonicalises once at the end.

import { A, ANATOMY_GENES, HANDLES_PER_SLOT, HANDLE_UNSET, PRESENT, SLOT_BLOCKS, SLOT_KINDS, ZERO_GENES, canonicalise, clamp01, clearHandles, faceMouth, freeSlot, mouthHandlesFromGenes, readShape, readSlot, writeShape, writeTurn } from "./genes.js";
import { matchSlots, slotCost } from "./distance.js";
import { LADDERS, rungOf, rungRange, unlocksOf } from "./ladders.js";
import { PRESET } from "./presets.js";
import { FOOT_AROUND } from "./tags.js";
import { limbPlanOf } from "./planned-limb.js";
import { PLANS } from "./limb-plans.js";
import { headSpan, headVertebrae, readChain, remapAt, withChain } from "./spine.js";

/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./genes.js").SlotKind} SlotKind */
/** @typedef {import("./ladders.js").Unlock} Unlock */

/**
 * @typedef {object} EditSession
 * @property {"leap" | "reach"} mode
 * @property {AnatomyGenes} start the anatomy the session opened on
 * @property {Unlock[]} unlocks from `unlocksOf` at the start
 * @property {{ lo: Float32Array, hi: Float32Array } | null} [reach] reach mode: the range of every gene
 * @property {Partial<Record<SlotKind, number>>} [gained] reach mode: parts of each kind mutation gained;
 *   they are on the child already, free to be placed anywhere
 * @property {Set<number>} [removable] reach mode: `present` genes of the parts mutation knocked out, which
 *   the player may drag off
 * @property {{ most: number, count: (now: AnatomyGenes) => number }} [limit] how many parts may be other than they were at the start
 * @property {Readonly<Record<string, Readonly<Record<string, number>>>>} [variants] genes a palette part has here in place of its own
 */

/**
 * @typedef {{ op: "add", preset: string, at?: number, around?: number, lean?: number }
 *   | { op: "remove", kind: SlotKind, slot: number }
 *   | { op: "set", index: number, value: number }
 *   | { op: "setSlot", kind: SlotKind, slot: number, values: Partial<Record<string, number>> }
 *   | { op: "preset", kind: SlotKind | "head", slot: number, preset: string }
 *   | { op: "shape", slot: number, points: ArrayLike<ArrayLike<number>> | null }
 *   | { op: "spine", chain: import("./spine.js").Chain, end?: "nose" | "tail" }
 *   | { op: "turn", kind: "app" | "eye" | "mouth", slot: number, turn: ArrayLike<number> | null }
 *   | { op: "handles", kind: "app" | "eye" | "mouth", slot: number, values: Readonly<Record<number, number>> }} Edit
 * `shape` gives a limb (an app slot) the shape the player pulled it into by its joint balls (`writeShape`), or clears it.
 * `body` sets values of the body's shape (`A.body`: the spine's bend, the pitch, the lengths, the thickness), by their
 * indices, in real units; the shape is the founder's, so between leaps (reach mode) it is refused, as a limb's is.
 * `turn` turns an eye, a mouth or a limb's foot or hand from the way it is set down (`A.turn`): a rotation vector in the
 * part's own frame; player data too.
 * `handles` sets a part's shape handles (docs/design/part-handles.md): by the index of each handle in the part's family
 * order (0 .. `HANDLES_PER_SLOT` - 1), a progress 0 .. 1 or `HANDLE_UNSET` (back to the part's default). One value
 * shapes both sides of a mirrored pair (they are one slot). Player data, so between leaps it is refused too.
 */

/**
 * @typedef {object} EditResult
 * @property {AnatomyGenes} anat a new block (the input is never modified)
 * @property {boolean} ok
 * @property {string} reason why an edit was refused or clamped, for the editor to say
 * @property {number} slot the slot an add filled, else the edited slot, else -1
 */

/** Ladder axis gene -> ladder key. */
const LADDER_AXIS = (() => {
  /** @type {Map<number, string>} */
  const m = new Map();
  for (const ladder of Object.values(LADDERS)) {
    for (let s = 0; s < SLOT_BLOCKS[ladder.block].slots; s++) m.set(A.slot(ladder.block, s)[ladder.axis], ladder.key);
  }
  return m;
})();

/**
 * A leap session, with the unlocks a genome and discoveries give.
 * @param {AnatomyGenes} anat
 * @param {ArrayLike<number> | null} genome
 * @param {{ discovered?: string[], all?: boolean }} [options]
 * @returns {EditSession}
 */
export function leapSession(anat, genome, options = {}) {
  return { mode: "leap", start: new Float32Array(anat), unlocks: unlocksOf(anat, genome, options.discovered ?? [], { all: options.all }) };
}

/**
 * A reach session between a parent and the child mutation produced: placement within the rolled reach,
 * every other gene between the parent's value and the child's, new parts only where mutation gained them, and
 * only the parts it knocked out removed. The session opens on the child with its knocked-out parts still
 * on the body, so the player takes a loss by dragging the part off, as in the Cell editor.
 * @param {AnatomyGenes} parent
 * @param {AnatomyGenes} child
 * @param {{ lo: Float32Array, hi: Float32Array }} placement from `anatomyReach`
 * @param {ArrayLike<number> | null} genome
 * @returns {EditSession}
 */
export function reachSession(parent, child, placement, genome) {
  const start = new Float32Array(child);
  const lo = new Float32Array(child);
  const hi = new Float32Array(child);
  for (const d of ANATOMY_GENES) {
    const i = d.index;
    if (d.role === "placement") {
      lo[i] = placement.lo[i];
      hi[i] = placement.hi[i];
    } else if (d.role !== "present") {
      lo[i] = Math.min(parent[i], child[i]);
      hi[i] = Math.max(parent[i], child[i]);
    }
  }
  /** @type {Partial<Record<SlotKind, number>>} */
  const gained = {};
  /** @type {Set<number>} */
  const removable = new Set();
  for (const kind of SLOT_KINDS) {
    const block = SLOT_BLOCKS[kind];
    const match = matchSlots(parent, child, kind, { axesOnly: true });
    const kept = new Set(match);
    const used = new Set();
    for (let sp = 0; sp < block.slots; sp++) {
      if (parent[A.slot(kind, sp).present] < PRESENT || kept.has(sp)) continue;
      // Knocked out: its genes lie dormant in a child slot; put it back on the body, removable.
      let best = -1;
      let low = Infinity;
      for (let sc = 0; sc < block.slots; sc++) {
        if (child[A.slot(kind, sc).present] >= PRESENT || used.has(sc)) continue;
        const cost = slotCost(parent, sp, child, sc, kind, true);
        if (cost < low) {
          low = cost;
          best = sc;
        }
      }
      if (best < 0) continue;
      used.add(best);
      const tc = A.slot(kind, best);
      const tp = A.slot(kind, sp);
      start[tc.present] = 1;
      for (const k of ["at", "around"]) start[tc[k]] = lo[tc[k]] = hi[tc[k]] = parent[tp[k]];
      removable.add(tc.present);
    }
    gained[kind] = Math.max(0, countPresent(child, kind) - countPresent(parent, kind));
  }
  return { mode: "reach", start, unlocks: unlocksOf(child, genome), reach: { lo, hi }, gained, removable };
}

/**
 * @param {ArrayLike<number>} anat
 * @param {SlotKind} kind
 */
export function countPresent(anat, kind) {
  let n = 0;
  for (let s = 0; s < SLOT_BLOCKS[kind].slots; s++) if (anat[A.slot(kind, s).present] >= PRESENT) n++;
  return n;
}

/**
 * The highest rung of a ladder the session allows: open rungs, and the next one at a leap.
 * @param {EditSession} session
 * @param {string} ladder
 */
export function allowedRung(session, ladder) {
  let top = -1;
  for (const u of session.unlocks) {
    if (u.preset.ladder !== ladder) continue;
    if (u.status === "open" || (u.status === "next" && session.mode === "leap")) top = Math.max(top, u.preset.rung);
  }
  return top;
}

/**
 * Clamp one gene value to what the session allows.
 * @param {EditSession} session
 * @param {number} index
 * @param {number} value
 * @returns {{ value: number, reason: string }}
 */
function allow(session, index, value) {
  let v = clamp01(value);
  let reason = "";
  if (session.mode === "reach" && session.reach) {
    const { lo, hi } = session.reach;
    const c = Math.min(hi[index], Math.max(lo[index], v));
    if (Math.abs(c - v) > 1e-6) reason = "beyond what mutation reached this time";
    v = c;
  }
  const ladder = LADDER_AXIS.get(index);
  if (ladder) {
    const top = allowedRung(session, ladder);
    if (rungOf(ladder, v) > top) {
      const next = LADDERS[ladder].rungs[Math.min(top + 1, LADDERS[ladder].rungs.length - 1)];
      reason = `needs: ${LADDERS[ladder].rungs[Math.max(0, top)].label.toLowerCase()} first, before ${next.label.toLowerCase()}`;
      v = top < 0 ? 0 : rungRange(ladder, top)[1] - 1e-3;
    }
  }
  return { value: v, reason };
}

/** Edits that can put a part on, take one off or make it another. */
const CHANGES_PARTS = new Set(["add", "remove", "preset", "setSlot"]);

/**
 * Apply one edit.
 * @param {AnatomyGenes} anat
 * @param {Edit} edit
 * @param {EditSession} session
 * @returns {EditResult}
 */
export function applyEdit(anat, edit, session) {
  const r = change(anat, edit, session);
  const { limit } = session;
  if (!r.ok || !limit || !CHANGES_PARTS.has(edit.op)) return r;
  const n = limit.count(r.anat);
  // Going back towards what it was is always allowed.
  if (n <= limit.most || n <= limit.count(anat)) return r;
  return { anat: new Float32Array(anat), ok: false, reason: `Only ${limit.most} parts can change at one mating`, slot: -1 };
}

/** @param {AnatomyGenes} anat @param {Edit} edit @param {EditSession} session @returns {EditResult} */
function change(anat, edit, session) {
  const out = new Float32Array(anat);
  switch (edit.op) {
    case "set": {
      const d = ANATOMY_GENES[edit.index];
      if (!d) return { anat: out, ok: false, reason: "no such gene", slot: -1 };
      if (d.role === "present") return { anat: out, ok: false, reason: "add or remove the part instead", slot: -1 };
      if (d.block === "body") return { anat: out, ok: false, reason: "the body's shape is real values: use the body edit", slot: -1 };
      const { value, reason } = allow(session, edit.index, edit.value);
      out[edit.index] = value;
      return { anat: out, ok: true, reason, slot: d.slot };
    }
    case "setSlot": {
      const t = A.slot(edit.kind, edit.slot);
      let why = "";
      for (const [k, v] of Object.entries(edit.values)) {
        if (k === "present" || !(k in t)) continue;
        const { value, reason } = allow(session, t[k], /** @type {number} */ (v));
        out[t[k]] = value;
        why ||= reason;
      }
      // A shaped limb is laid by the joints the player gave it, not by its length gene, so the length slider did nothing to
      // it (a limb could be dragged longer and never shortened): the shape is scaled about the root by the change the
      // gene makes to the limb's length.
      if (edit.kind === "app" && "length" in edit.values) rescaleShape(anat, out, edit.slot);
      return { anat: out, ok: true, reason: why, slot: edit.slot };
    }
    case "shape": {
      const t = A.slot("app", edit.slot);
      if (out[t.present] < PRESENT) return { anat: out, ok: false, reason: "nothing there", slot: -1 };
      if (session.mode === "reach") return { anat: out, ok: false, reason: "between leaps a limb keeps its parent's shape", slot: -1 };
      writeShape(out, edit.slot, edit.points);
      return { anat: out, ok: true, reason: "", slot: edit.slot };
    }
    case "spine": {
      // The spine's chain of vertebrae (spine.js): bent, thickened, or grown or shortened at one end (`end`), when every
      // part stays on its vertebra.
      if (session.mode === "reach") return { anat: out, ok: false, reason: "between leaps a body keeps its parent's shape", slot: -1 };
      const c = edit.chain;
      const finite = [c.count, c.spacing, c.thickness, ...c.dirs, ...c.widths, ...c.depthExps].every(Number.isFinite);
      if (!finite || c.dirs.length < c.count - 1 || c.widths.length < c.count || c.depthExps.length < c.count) return { anat: new Float32Array(anat), ok: false, reason: "no such spine", slot: -1 };
      const before = readChain(anat);
      const shaped = withChain(out, c);
      const after = readChain(shaped);
      if (edit.end && after.count !== before.count) {
        const head = headVertebrae(headSpan(anat), before.spacing);
        for (const kind of SLOT_KINDS) for (let s = 0; s < SLOT_BLOCKS[kind].slots; s++) {
          const t = A.slot(kind, s);
          if ("at" in t) shaped[t.at] = remapAt(shaped[t.at], before.count, after.count, edit.end, head);
        }
      }
      return { anat: shaped, ok: true, reason: "", slot: -1 };
    }
    case "turn": {
      if (session.mode === "reach") return { anat: out, ok: false, reason: "between leaps a part keeps its parent's shape", slot: -1 };
      const t = A.slot(edit.kind, edit.slot);
      if (!t || out[t.present] < PRESENT) return { anat: out, ok: false, reason: "nothing there", slot: -1 };
      if (edit.turn && !Array.from(edit.turn).every(Number.isFinite)) return { anat: out, ok: false, reason: "no such turn", slot: -1 };
      writeTurn(out, edit.kind, edit.slot, edit.turn);
      return { anat: out, ok: true, reason: "", slot: edit.slot };
    }
    case "handles": {
      if (session.mode === "reach") return { anat: out, ok: false, reason: "between leaps a part keeps its parent's shape", slot: -1 };
      const t = A.slot(edit.kind, edit.slot);
      if (!t || out[t.present] < PRESENT) return { anat: out, ok: false, reason: "nothing there", slot: -1 };
      const idx = A.handles(edit.kind, edit.slot);
      for (const [k, v] of Object.entries(edit.values)) {
        const j = Number(k);
        if (!(j >= 0 && j < HANDLES_PER_SLOT) || !Number.isFinite(v)) return { anat: new Float32Array(anat), ok: false, reason: "no such handle", slot: -1 };
        out[idx[j]] = v === HANDLE_UNSET ? HANDLE_UNSET : clamp01(v);
      }
      return { anat: out, ok: true, reason: "", slot: edit.slot };
    }
    case "remove": {
      const t = A.slot(edit.kind, edit.slot);
      if (out[t.present] < PRESENT) return { anat: out, ok: false, reason: "nothing there", slot: -1 };
      if (edit.kind === "mouth" && countPresent(out, "mouth") <= 1) return { anat: out, ok: false, reason: "a creature needs a mouth to eat", slot: -1 };
      if (session.mode === "reach" && !session.removable?.has(t.present)) {
        return { anat: out, ok: false, reason: "mutation did not lose this part", slot: -1 };
      }
      out[t.present] = 0.2;
      if (edit.kind === "app") writeShape(out, edit.slot, null);
      return { anat: out, ok: true, reason: "", slot: edit.slot };
    }
    case "add":
    case "preset": {
      const preset = PRESET[edit.preset];
      if (!preset) return { anat: out, ok: false, reason: "no such part", slot: -1 };
      const unlock = session.unlocks.find((u) => u.preset.key === preset.key);
      const usable = unlock && (unlock.status === "open" || (unlock.status === "next" && session.mode === "leap"));
      if (!usable) return { anat: out, ok: false, reason: unlock?.needs || "not yet evolved", slot: -1 };
      const genes = { ...preset.genes, ...session.variants?.[preset.key] };
      if (preset.block === "mouth" && (edit.op === "preset" || edit.at === undefined)) {
        // A mouth chosen without a place (a click on its tile) becomes the face's mouth, as the one mouth was before
        // mouths were free parts: the mouth on the face (else the first) takes its genes. Its family genes start from
        // zero (not there) unless the preset sets them.
        const slot = edit.op === "preset" ? edit.slot : faceMouth(out);
        const t = A.mouth(slot);
        for (const k of ZERO_GENES) if (k in t) out[t[k]] = 0;
        for (const [k, v] of Object.entries(genes)) out[t[k]] = session.mode === "reach" ? allow(session, t[k], v).value : v;
        // Its shape is the preset's (a mouth's snout, gape and teeth are its handles since layout 8).
        mouthHandlesFromGenes(out, slot, true);
        // On a body with no mouth (the blank trunk) this gives it one, on the face.
        if (out[t.present] < 0.5) {
          out[t.present] = 1;
          out[t.seated] = 0;
        }
        return { anat: out, ok: true, reason: "", slot };
      }
      const kind = preset.block;
      let slot = edit.op === "preset" ? edit.slot : freeSlot(out, kind);
      if (slot < 0) return { anat: out, ok: false, reason: `no room for another ${kind === "app" ? "fin or limb" : kind}`, slot: -1 };
      if (edit.op === "add" && session.mode === "reach") {
        // Between leaps a new part arrives only by mutation: the child already carries any it gained, free
        // to be placed anywhere (see `anatomyReach`).
        return { anat: out, ok: false, reason: "between leaps, new parts come only from mutation", slot: -1 };
      }
      const t = A.slot(kind, slot);
      for (const k of ZERO_GENES) if (k in t) out[t[k]] = 0;
      for (const [k, v] of Object.entries(genes)) {
        if (edit.op === "preset" && (k === "at" || k === "around")) continue;
        out[t[k]] = v;
      }
      out[t.present] = 1;
      // A new limb is laid from its genes until it is shaped; a new part shows its handles' defaults (a mouth, the
      // preset's shape).
      if (kind === "app") writeShape(out, slot, null);
      if (kind === "app" || kind === "eye") clearHandles(out, kind, slot);
      if (kind === "app" || kind === "eye" || kind === "mouth") writeTurn(out, kind, slot, null);
      if (kind === "mouth") mouthHandlesFromGenes(out, slot, true);
      if (edit.op === "add") {
        if (edit.at !== undefined) out[t.at] = clamp01(edit.at);
        if (edit.around !== undefined) out[t.around] = clamp01(edit.around);
        // A leg or arm set higher than the foot line is no foot and draws as the old procedural limb (an authored foot
        // dropped near the back came out procedural), so it is kept on the flank wherever it was dropped.
        if (kind === "app" && (preset.category === "legs" || preset.category === "arms")) out[t.around] = Math.max(out[t.around], FOOT_AROUND + 0.02);
      }
      if (kind === "mouth") {
        // A mouth dropped on the body sits where it was dropped, facing out of the skin there.
        out[t.seated] = 1;
        out[t.lean] = clamp01(edit.lean ?? 0.5);
        out[t.spin] = 0.5;
        out[t.size] = 0.5;
      }
      return { anat: out, ok: true, reason: "", slot };
    }
  }
}

/**
 * The anatomy to keep when the editor closes: canonicalised, so slot order means the same in any two.
 * @param {AnatomyGenes} anat
 */
export function finishEdit(anat) {
  return canonicalise(new Float32Array(anat));
}



/**
 * Scale a shaped limb about its root by the change a length gene makes to the limb's length: its plan's scale range
 * for a limb laid on plans, else the appendage's own (`build.js`: both linear in the gene).
 * @param {AnatomyGenes} before the block before the change
 * @param {AnatomyGenes} after the block with the new length gene; its shape is rewritten in place
 * @param {number} slot
 */
function rescaleShape(before, after, slot) {
  const points = readShape(after, slot);
  if (!points) return;
  const g0 = readSlot(before, "app", slot);
  const g1 = readSlot(after, "app", slot);
  const plan = limbPlanOf(g0, 1);
  const range = plan ? /** @type {{ scale: { min: number, max: number } }} */ (PLANS[plan.limb]).scale : { min: 0.06, max: 0.5 };
  const at = (/** @type {number} */ v) => range.min + (range.max - range.min) * Math.min(1, Math.max(0, v));
  const ratio = at(g1.length) / Math.max(at(g0.length), 1e-9);
  if (Math.abs(ratio - 1) < 1e-9) return;
  writeShape(after, slot, points.map((q) => [q[0] * ratio, q[1] * ratio, q[2] * ratio]));
}
