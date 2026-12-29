// @ts-check
// The Creature editor with all the parts made in code on its palette, to try designing with them (spikes/creature-editor.html).
// It is the real editor with another palette: what is worn is kept beside the genes (worn-list.js), step for step with the
// editor's history, so nothing here touches the genes or the editor the game will use. A mouth, eye, foot, hand, leg, arm or tentacle
// goes on as the part of today that carries it, and is moved, turned, sized and posed by the editor's own handles; anything
// else stands on the skin, and its handles and drags are here.

import * as THREE from "three";
import { authoredOnly, rigblockFor } from "../../src/core/anatomy/authored.js";
import { applyEdit } from "../../src/core/anatomy/edit.js";
import { END_PRESET } from "../../src/core/anatomy/ends.js";
import { A, readSlot } from "../../src/core/anatomy/genes.js";
import { placementAt, spinePoint } from "../../src/core/anatomy/placement.js";
import { PRESET } from "../../src/core/anatomy/presets.js";
import * as V from "../../src/core/anatomy/vec3.js";
import { LEGS } from "../../src/render/3d/clay-parts/leg-shapes.js";
import { CLAY_PARTS } from "../../src/render/3d/clay-parts/list.js";
import { canBeLimb } from "../../src/render/3d/clay-parts/parts.js";
import { CreatureEditor } from "../../src/ui/creature-editor/creature-editor.js";
import { icon } from "../../src/ui/creature-editor/icons.js";
import { el, iconButton } from "../../src/ui/creature-editor/panels.js";
import { HELD, PLACE } from "../clay-parts-bodies.js";
import { ClayTiles } from "../../src/render/3d/clay-parts/clay-tiles.js";
import { ClayView, ownerOf } from "../../src/render/3d/clay-parts/clay-view.js";
import { bodyFor } from "../../src/render/3d/clay-parts/clay-wear.js";
import { DialPanel } from "./dial-panel.js";
import { ROW_MOST, WornHistory, carried, claimed, comesWith, dressed, groupOf, hostOf, kept, onSlot, partOf, slotKindOf, withPiece } from "./worn-list.js";

/** @typedef {import("../../src/core/anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../../src/core/anatomy/edit.js").EditSession} EditSession */
/** @typedef {import("../../src/core/anatomy/presets.js").Preset} Preset */
/** @typedef {import("../../src/core/anatomy/ends.js").EndPreset} EndPreset */
/** @typedef {import("../../src/core/anatomy/vec3.js").Vec3} Vec3 */
/** @typedef {import("../../src/ui/creature-editor/part-handles.js").Owner} Owner */
/** @typedef {import("../../src/ui/creature-editor/part-handles.js").PartHandle} PartHandle */
/** @typedef {import("../../src/ui/creature-editor/creature-editor.js").EditorOpen} EditorOpen */
/** @typedef {import("../../src/render/3d/clay-parts/clay-view.js").WornAnatomy} WornAnatomy */
/** @typedef {import("./worn-list.js").Piece} Piece */
/** @typedef {import("../../src/render/3d/clay-parts/clay-wear.js").Worn} Worn */

/** @param {string} group @param {(p: import("../../src/render/3d/clay-parts/list.js").ClayPart) => boolean} [which] */
const family = (group, which = () => true) => CLAY_PARTS.filter((p) => p.group === group && which(p)).map((p) => p.id);
const ARM = (/** @type {{ id: string }} */ p) => LEGS[p.id]?.on === "apeArm";
/** The palette, each tab a list of rows that belong together. @type {readonly { key: string, label: string, rows: string[][] }[]} */
const TABS = Object.freeze([
  { key: "mouths", label: "Mouths", rows: [family("Mouths")] },
  { key: "eyes", label: "Eyes", rows: [family("Eyes")] },
  { key: "limbs", label: "Legs, arms and tentacles", rows: [family("Legs and arms", (p) => !ARM(p)), family("Legs and arms", ARM), family("Tentacles")] },
  { key: "hands", label: "Hands", rows: [family("Hands")] },
  { key: "feet", label: "Feet", rows: [family("Feet")] },
  { key: "senses", label: "Feelers, ears, noses, gills, comb and wattle", rows: [family("Feelers, ears, noses and gills"), family("Comb and wattle")] },
  { key: "horns", label: "Horns, spines, plates and shells", rows: [family("Horns, spines, plates and shells")] },
  { key: "tails", label: "Tails, fins and wings", rows: [family("Tails"), family("Fins and flippers"), family("Wings")] },
]);
/** @type {Record<string, string>} */
const TAB_ICONS = {
  senses: icon("senses"),
  horns: icon("horns"),
  tails: icon("glide"),
};
/** Which tab a part is on. @param {string} id */
const tabOf = (id) => TABS.find((t) => t.rows.some((r) => r.includes(id)))?.key;

/** Parts that go along the back in a row, if wanted. @param {string} id */
const inRows = (id) => !!PLACE[id]?.row || id === "spineCluster" || id === "coneHorn";
/** The least and most a part on the skin may be, of the body's scale. */
const SIZE = Object.freeze({ least: 0.04, most: 1.4 });
/** How near the midline (in `around`) a part snaps onto it, as in the editor; one that belongs there, a plate or a crest, from farther. */
const SNAP = Object.freeze({ any: 0.1, middle: 0.18 });
/** Forward of this (radians over towards the nose) a part is on the front of the face; no part may be further over than the most. */
const TIP = Object.freeze({ least: 0.12, most: 1.35 });
/** A tail goes on when it is let go on this much of the body's hind part. */
const TAIL_FROM = 0.55;

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
/** Whether a part stands on the skin or the tail by itself, with no slot of the genes. @param {Owner | null} o */
const loose = (o) => o?.kind === "skin" || o?.kind === "tail";
/** What is dragged from the palette or copied, before it has a slot or a place. @typedef {Omit<Worn, "slot">[]} Hand */

export class ClayEditor extends CreatureEditor {
  /** @param {HTMLElement} root @param {ConstructorParameters<typeof CreatureEditor>[1]} [handlers] */
  constructor(root, handlers = {}) {
    super(root, handlers);
    this.pictures = new ClayTiles();
    this.dials = new DialPanel(root, (key, value, done) => this.dialled(key, value, done));
    /** What the block being tried wears, while a drag, a slider or the wheel goes on. @type {Piece[] | null} */
    this.trial = null;
    /** What comes with the slot the next edit makes. @type {Hand | null} */
    this.hand = null;
    /** The palette part in hand. @type {string | null} */
    this.part = null;
    /** What was picked when it was taken from its tile. @type {Owner | null} */
    this.before = null;
    /** What a body built just now wears instead, for a part alone. @type {Worn[] | null} */
    this.alone = null;
    /** @type {Piece[]} */
    this.opening = [];
    const strip = /** @type {HTMLElement} */ (this.strip);
    strip.textContent = "";
    /** @type {Record<string, HTMLButtonElement>} */
    const tabs = (this.tabButtons = {});
    for (const tab of TABS) {
      const b = iconButton(tab.label, tab.key, "ce-tab");
      if (TAB_ICONS[tab.key]) b.innerHTML = TAB_ICONS[tab.key];
      b.setAttribute("role", "tab");
      b.dataset.tab = tab.key;
      b.onclick = () => this.setTab(tab.key);
      strip.append(b);
      tabs[tab.key] = b;
    }
  }

  /** @override Parts drawn in code need no rigblock: a tentacle with none stays as it is. @param {AnatomyGenes} anat */
  only(anat) {
    return authoredOnly(anat, { coded: true }).anat;
  }

  /** @override */
  makeView() {
    return new ClayView(this.canvas);
  }

  /** @returns {ClayView} */
  get clay() {
    return /** @type {ClayView} */ (this.view);
  }

  /** What the creature wears. @returns {Piece[]} */
  get worn() {
    return this.history instanceof WornHistory ? this.history.worn : this.opening;
  }

  // ---- What is worn, step for step with the block ------------------------------------------------------------------------

  /** @override @param {EditorOpen & { worn?: Piece[] | null }} o */
  open(o) {
    this.trial = null;
    this.history = null;
    this.opening = o.worn ?? [];
    // A body that comes without a list has its own parts in their versions made in code.
    if (!o.worn) this.opening = dressed(o.anat);
    super.open(o);
    this.history = new WornHistory(this.block, kept(this.opening, this.block));
    this.refresh();
  }

  /** @override @param {AnatomyGenes} anat @returns {import("../../src/core/anatomy/build.js").Anatomy} */
  anatomyOf(anat) {
    const worn = /** @type {Piece[]} */ (this.alone) ?? (this.history && anat === this.history.current ? this.worn : (this.trial ?? this.worn));
    // A limb drawn in code takes the place of the body's own flesh and mesh for it, as in the game.
    return /** @type {WornAnatomy} */ ({ ...bodyFor(super.anatomyOf(anat), worn), worn });
  }

  /** The block again, as one being tried: only what is worn differs. */
  get again() {
    return new Float32Array(this.block);
  }

  /** @override @param {AnatomyGenes} anat @param {{ before: [number, number, number], after: [number, number, number] } | null} [place] */
  commit(anat, place = null) {
    const h = this.history;
    if (h instanceof WornHistory) h.next = kept(this.trial ?? h.worn, anat);
    const ok = super.commit(anat, place);
    if (h instanceof WornHistory) h.next = null;
    this.trial = null;
    this.showDials();
    return ok;
  }

  /** Show, or make permanent, another list on the same block. @param {Piece[]} list @param {boolean} [done] */
  wearNow(list, done = true) {
    this.trial = list;
    if (done) return this.commit(this.again);
    this.preview(this.again);
    return true;
  }

  /** @override @param {boolean} cancelled */
  endDrag(cancelled) {
    if (!this.drag) return;
    super.endDrag(cancelled);
    this.trial = this.hand = this.part = null;
  }

  /** @override */
  refresh() {
    const picked = { selected: this.selected, peek: this.peek };
    // The editor looks its parts up among the genes; these are not there.
    for (const k of /** @type {const} */ (["selected", "peek"])) if (loose(this[k])) this[k] = null;
    super.refresh();
    for (const k of /** @type {const} */ (["selected", "peek"])) if (loose(picked[k]) && this.worn.some((p) => p.uid === picked[k]?.slot)) this[k] = picked[k];
    this.showDials();
  }

  // ---- The palette -------------------------------------------------------------------------------------------------------

  /** @override */
  renderTiles() {
    for (const [k, b] of Object.entries(this.tabButtons ?? {})) b.setAttribute("aria-selected", String(k === this.tab));
    if (!this.session) return;
    const grid = /** @type {HTMLElement} */ (this.grid);
    grid.textContent = "";
    grid.className = "ce-grid";
    this.showDials();
    const tab = /** @type {(typeof TABS)[number]} */ (TABS.find((t) => t.key === this.tab) ?? TABS[0]);
    tab.rows.forEach((row, i) => {
      if (i) grid.append(el("div", "ce-gap"));
      for (const id of row) {
        const p = partOf(id);
        this.addTile(p.label, this.saysOf(id), this.pictures.tile(id), (x, y) => this.startClay(id, x, y), () => this.press(id)).dataset.clay = id;
      }
    });
    this.warm(tab.rows.flat());
  }

  /** @param {string} name @param {string} note @param {Promise<string>} picture @param {(x: number, y: number) => void} drag @param {() => void} press */
  addTile(name, note, picture, drag, press) {
    const b = /** @type {HTMLButtonElement} */ (el("button", `ce-tile pending${this.locked ? " locked" : ""}`));
    b.type = "button";
    b.setAttribute("aria-label", name);
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    b.append(img);
    void picture.then((url) => {
      if (url) img.src = url;
      b.classList.remove("pending");
    });
    const tell = () => this.showTip(name, this.locked ? "Between leaps, new parts come only from mutation" : note, b);
    b.onpointerenter = tell;
    b.onfocus = tell;
    b.onpointerleave = b.onblur = () => this.hideTip();
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (this.locked) return;
      this.hideTip();
      drag(e.clientX, e.clientY);
    };
    b.onkeydown = (e) => {
      if ((e.key !== "Enter" && e.key !== " ") || this.locked) return;
      e.preventDefault();
      e.stopPropagation();
      press();
    };
    this.grid?.append(b);
    return b;
  }

  /** @param {string} id */
  saysOf(id) {
    const p = partOf(id);
    const g = groupOf(id);
    const how = g === "end" ? "Drag it onto the end of a leg or arm" : canBeLimb(id) ? "Drag it on: a limb, posed by its joints. Click: makes the picked tentacle this one" : g === "shape" ? `Drag it on: it brings its ${ARM(p) ? "hand" : "foot"}. Click: gives this shape to the ${ARM(p) ? "arm" : "leg"} picked` : g === "tail" ? "Drag it onto the hind end" : "Drag it on. Click: swaps it for the picked part of its kind";
    return p.noSheet ? `${how}. No reference sheet.` : `${how}.`;
  }

  /** Mesh the limbs of the tab ahead of a drag, one at a time in idle moments. @param {string[]} ids */
  warm(ids) {
    const run = ++this.warmRun;
    const list = ids.filter((id) => groupOf(id) === "shape");
    const next = () => {
      if (run !== this.warmRun || !this.open_) return;
      if (this.drag) return void setTimeout(next, 200);
      const id = list.shift();
      if (!id) return;
      this.hand = comesWith(id);
      const ghost = this.ghostOf(PRESET[/** @type {string} */ (hostOf(id))], false);
      this.hand = null;
      if (ghost.part && !this.view.hasGhost(ghost.key)) this.view.warmGhost(ghost.part.anatomy, ghost.key);
      setTimeout(next, 30);
    };
    setTimeout(next, 300);
  }

  // ---- Putting parts on --------------------------------------------------------------------------------------------------

  /** A part as it goes on this body: the sizes it is known by are for bodies as long as their scale; a short one's are smaller. @param {string} id @returns {Worn} */
  fresh(id) {
    const an = this.anatomy;
    const k = an ? clamp(0.3 + (0.7 * an.length) / an.scale, 0.5, 1.4) : 1;
    return { id, ...PLACE[id], size: k * (PLACE[id]?.size ?? 0.2) };
  }

  /** Take a part from its tile. @param {string} id @param {number} x @param {number} y */
  startClay(id, x, y) {
    const g = groupOf(id);
    this.before = this.selected;
    if (g === "skin" || g === "tail") return this.startLoose({ ...this.fresh(id), row: undefined }, null, x, y, () => this.press(id, this.before));
    // Whatever was being tried is done with before this has a slot.
    this.flushWheel();
    this.hand = comesWith(id);
    this.part = id;
    const host = /** @type {string} */ (hostOf(id));
    if (g === "end") super.startEnd(END_PRESET[host], x, y);
    else super.startTile(PRESET[host], x, y);
  }

  /** A click on a tile: the picked part of its kind becomes this one; with none picked, it goes where such a part goes. @param {string} id @param {Owner | null} [o] the part picked */
  press(id, o = this.selected) {
    const g = groupOf(id);
    this.flushWheel();
    if (g === "skin" || g === "tail") {
      const was = o && loose(o) ? this.worn.find((p) => p.uid === o.slot) : null;
      const swap = was && tabOf(was.id) === tabOf(id) && groupOf(was.id) === g ? was : null;
      const put = this.fresh(id);
      const piece = swap ? { ...put, uid: swap.uid, at: swap.at, around: swap.around, pair: swap.pair, tip: swap.tip, row: inRows(id) ? swap.row : undefined, size: (put.size ?? 0.2) * ((swap.size ?? 0.2) / (this.fresh(swap.id).size ?? 0.2)) } : put;
      const list = withPiece(this.worn, piece);
      const uid = list[list.length - 1].uid;
      this.clay.tryOut(uid);
      this.wearNow(list);
      return this.selectLoose(uid);
    }
    const kind = /** @type {"app" | "eye" | "mouth"} */ (slotKindOf(g));
    const host = /** @type {string} */ (hostOf(id));
    if (g === "end") {
      this.hand = [{ id }];
      this.dropEnd(END_PRESET[host], o && (o.kind === "app" || o.kind === "end") ? o.slot : -1);
      this.hand = this.trial = null;
      return;
    }
    if (o && (o.kind === kind || (kind === "app" && o.kind === "end"))) {
      const picked = g === "shape" ? this.partOf({ ...o, kind: "app" }) : null;
      // A shape goes on a limb of its own kind, and a tentacle's on a tentacle.
      if (g !== "shape" || (canBeLimb(id) ? picked?.tags.includes("tentacle") : picked?.planned?.limb === LEGS[id].on)) {
        const side = o.side;
        let anat = /** @type {AnatomyGenes} */ (this.again);
        // Another kind of mouth sits on another part of today; the same one keeps the size and the turn it has.
        // Another tentacle is another variant, with genes of its own; the same one keeps its shape.
        const other = canBeLimb(id) ? !onSlot(this.worn, "app", o.slot).some((p) => p.id === id) : g !== "shape" && rigblockFor(kind, readSlot(anat, kind, o.slot)) !== rigblockFor(kind, PRESET[host].genes);
        if (other) {
          const r = applyEdit(anat, { op: "preset", kind, slot: o.slot, preset: host }, /** @type {EditSession} */ (this.session));
          if (!r.ok) return this.say(r.reason);
          anat = r.anat;
        }
        // (A tentacle comes as the limb it is; a leg or arm keeps the foot or hand it has.)
        this.trial = claimed(this.worn, canBeLimb(id) ? comesWith(id) : [{ id }], o.slot);
        this.tryNew(this.trial);
        this.commit(anat);
        this.select({ kind: o.kind, slot: o.slot, side });
        return;
      }
    }
    // As the editor adds one: the slot it will take is known from trying.
    const r = applyEdit(this.block, { op: "add", preset: host }, /** @type {EditSession} */ (this.session));
    if (!r.ok) return this.say(r.reason);
    this.hand = comesWith(id);
    this.trial = claimed(this.worn, this.hand, r.slot);
    this.tryNew(this.trial);
    super.dropPreset(PRESET[host]);
    this.hand = this.trial = null;
  }

  /** Have what is new on a list try itself out. @param {Piece[]} list */
  tryNew(list) {
    for (const p of list) if (!this.worn.some((q) => q.uid === p.uid)) this.clay.tryOut(p.uid);
  }

  /** @override @param {Preset} preset */
  dropPreset(preset) {
    if (!this.part) return super.dropPreset(preset);
    // A tile pressed and let go where it is.
    const id = this.part;
    this.part = null;
    this.hand = null;
    this.press(id, this.before);
    return true;
  }

  /**
   * @override
   * @param {import("../../src/core/anatomy/genes.js").SlotKind} kind @param {{ part: any, key: string | undefined }} ghost
   * @param {(w: { at: number, around: number, lean?: number } | null) => import("../../src/core/anatomy/edit.js").EditResult} add
   * @param {boolean} limb @param {number} x @param {number} y @param {() => void} click @param {boolean} [fresh]
   */
  startNew(kind, ghost, add, limb, x, y, click, fresh = true) {
    const { hand } = this;
    super.startNew(kind, ghost, hand ? (w) => {
      const r = add(w);
      if (r.ok) {
        this.trial = claimed(this.worn, hand, r.slot);
        this.tryNew(this.trial);
      }
      return r;
    } : add, limb, x, y, click, fresh);
  }

  /** A shape that wants its limb more bent, or less, has it so when it is put on. @override @param {AnatomyGenes} anat @param {number} slot @param {boolean} fresh */
  poseLimb(anat, slot, fresh) {
    const shape = fresh ? this.hand?.find((w) => HELD[w.id]) : null;
    if (shape) anat = applyEdit(anat, { op: "setSlot", kind: "app", slot, values: HELD[shape.id] }, /** @type {EditSession} */ (this.session)).anat;
    return super.poseLimb(anat, slot, fresh);
  }

  /** @override @param {Preset} preset @param {boolean} end */
  ghostOf(preset, end) {
    if (!this.hand) return super.ghostOf(preset, end);
    this.alone = end ? this.hand : this.hand.map((w) => ({ ...w }));
    const ghost = super.ghostOf(preset, end);
    this.alone = null;
    return { ...ghost, key: `${ghost.key}:${this.hand.map((w) => `${w.id},${w.a},${w.b}`).join("+")}` };
  }

  /** @override @param {import("../../src/core/anatomy/build.js").Anatomy} an @param {Owner} o @param {import("../../src/core/anatomy/build.js").Part} part */
  lone(an, o, part) {
    const got = super.lone(an, o, part);
    if (!got) return got;
    const worn = (/** @type {WornAnatomy} */ (an).worn ?? []).filter((p) => slotKindOf(groupOf(p.id)) && (p.slot === undefined || p.slot === o.slot));
    return { ...got, anatomy: /** @type {any} */ ({ ...got.anatomy, worn }) };
  }

  /** @override @param {EndPreset} end @param {number} slot */
  withEnd(end, slot) {
    if (this.hand) {
      this.trial = claimed(this.worn, this.hand, slot);
      this.tryNew(this.trial);
    }
    const r = super.withEnd(end, slot);
    if (!r) this.trial = null;
    return r;
  }

  /** @override @param {Owner} o @param {number} x @param {number} y */
  startCopy(o, x, y) {
    const { row, uid, ...copy } = /** @type {Piece} */ (this.pieceOf(o) ?? { id: "", uid: 0 });
    if (loose(o)) {
      if (o.kind === "tail" || !copy.id) return false;
      this.startLoose({ ...copy, row }, null, x, y, () => this.showBlock(true));
      return true;
    }
    this.hand = onSlot(this.worn, o.kind === "end" ? "app" : o.kind, o.slot).map(({ uid: _, slot, ...w }) => w);
    if (super.startCopy(o, x, y)) return true;
    this.hand = null;
    return false;
  }

  // ---- Parts that stand on the skin --------------------------------------------------------------------------------------

  /** What is worn on the skin or the tail under a number. @param {Owner} o @returns {Piece | undefined} */
  pieceOf(o) {
    return loose(o) ? (this.trial ?? this.worn).find((p) => p.uid === o.slot) : undefined;
  }

  /** Pick a part on the skin, on the side the camera sees. @param {number} uid */
  selectLoose(uid) {
    const p = this.worn.find((q) => q.uid === uid);
    if (!p) return this.select(null);
    const s = 0.1 * (this.anatomy?.scale ?? 1);
    const near = this.view.depthOf([0, s, 0]) <= this.view.depthOf([0, -s, 0]) ? 1 : -1;
    this.select({ kind: groupOf(p.id), slot: uid, side: groupOf(p.id) === "tail" ? 0 : p.pair ? near : 1 });
  }

  /**
   * Where a part goes at a point of the skin: on the midline when near it, else a pair; on the front of the face it leans
   * over towards the nose.
   * @param {import("../../src/core/anatomy/build.js").Anatomy} base @param {Vec3} p @param {Worn} was
   * @returns {Partial<Worn>}
   */
  spotFor(base, p, was) {
    const w = placementAt(base, p);
    const s = spinePoint(base, w.at, 0);
    const out = V.normalize(V.sub(p, s.p));
    const over = Math.asin(clamp(-V.dot(out, s.tangent), -1, 1));
    const snap = [0, 1].includes(PLACE[was.id]?.around ?? 0.5) ? SNAP.middle : SNAP.any;
    const around = w.around < snap ? 0 : w.around > 1 - snap ? 1 : w.around;
    const row = was.row ? { ...was.row, to: clamp(was.row.to + w.at - (was.at ?? w.at), w.at, 0.97) } : undefined;
    return { at: w.at, around, pair: around > 0 && around < 1, tip: Math.abs(over) < TIP.least ? 0 : clamp(over, -TIP.most, TIP.most), row };
  }

  /** A part alone, to float under the pointer. @param {Worn} w */
  looseGhost(w) {
    const an = /** @type {WornAnatomy} */ (this.anatomyOf(this.block));
    const anatomy = { ...an, prims: [], rigid: [], mouths: [], parts: an.parts.map((p) => ({ ...p, kind: /** @type {any} */ ("gone"), planned: undefined, chain: undefined })), worn: [{ ...w, uid: 0, pair: false, row: undefined, at: 0.5, around: 0, tip: 0 }] };
    const s = groupOf(w.id) === "tail" ? spinePoint(an, 1, 0) : spinePoint(an, 0.5, 1);
    return { anatomy: /** @type {any} */ (anatomy), centre: s.p, size: (w.size ?? 0.2) * an.scale, mouth: true };
  }

  /**
   * Carry a part over the skin: a new one, or one that is on it already (`uid`). Off the body it comes off in hand, and let go
   * there it is gone.
   * @param {Worn} piece @param {number | null} uid @param {number} x @param {number} y @param {() => void} click @param {number} [side] the one of a pair in hand
   */
  startLoose(piece, uid, x, y, click, side = 1) {
    this.flushWheel();
    const { view } = this;
    const base = this.anatomyOf(this.block);
    const tail = groupOf(piece.id) === "tail";
    if (uid === null) this.select(null);
    const others = this.worn.filter((p) => p.uid !== uid);
    const now = uid === null ? null : this.clay.wear?.parts.find((p) => /** @type {Piece} */ (p.w).uid === uid && p.side === side);
    const r = this.canvas.getBoundingClientRect();
    const root = now ? view.project(/** @type {Vec3} */ (new THREE.Vector3().setFromMatrixPosition(now.place).toArray())) : null;
    const grab = root ? { x: x - r.left - root.x, y: y - r.top - root.y } : { x: 0, y: 0 };
    view.setGhost(this.looseGhost(piece));
    if (uid === null) view.moveGhost(x, y);
    /** @type {Piece[] | null} */
    let on = null;
    let off = uid === null;
    const mine = uid ?? this.worn.reduce((n, p) => Math.max(n, p.uid), 0) + 1;
    this.take({
      move: (px, py) => {
        const p = this.overCanvas(px, py) ? this.skinUnder(base, px - grab.x, py - grab.y) : null;
        const spot = p && (tail ? (placementAt(base, p).at > TAIL_FROM ? {} : null) : this.spotFor(base, p, piece));
        if (!spot) {
          view.moveGhost(px, py);
          if (on || !off) this.wearNow(others, false);
          on = null;
          off = true;
          return;
        }
        off = false;
        view.moveGhost(null);
        on = withPiece(others, { ...piece, ...spot, uid: mine });
        this.wearNow(on, false);
      },
      drop: (cancelled) => {
        view.setGhost(null);
        if (cancelled) return this.showBlock(true);
        if (!this.wasMoved(x, y)) return click();
        if (!on) {
          if (uid === null) this.showBlock(true);
          else {
            this.select(null);
            this.wearNow(others);
          }
          return;
        }
        if (uid === null) this.clay.tryOut(mine);
        this.wearNow(on);
        if (uid === null) this.selectLoose(mine);
      },
    }, x, y);
  }

  /** @override @param {number} x @param {number} y */
  startBody(x, y) {
    const o = this.selected;
    const p = o && this.pieceOf(o);
    if (!o || !p) return super.startBody(x, y);
    if (this.locked) return this.take({ move() {}, drop() {} }, x, y);
    // The tail stays on its end; it can only be taken off.
    this.startLoose(p, p.uid, x, y, () => {}, o.side);
  }

  /** @override @param {Owner} o */
  remove(o) {
    if (!loose(o)) return super.remove(o);
    this.select(null);
    this.wearNow(this.worn.filter((p) => p.uid !== o.slot));
  }

  // ---- Handles -----------------------------------------------------------------------------------------------------------

  /** @override @param {Owner} o @returns {PartHandle[]} */
  handlesFor(o) {
    if (!loose(o)) return super.handlesFor(o);
    if (this.locked) return [];
    const hung = this.clay.wear?.parts.find((p) => {
      const q = ownerOf(p);
      return q.kind === o.kind && q.slot === o.slot && q.side === o.side;
    });
    if (!hung) return [];
    const m = hung.place;
    const s = new THREE.Vector3().setFromMatrixColumn(m, 0).length();
    const ball = /** @type {THREE.Sphere} */ (hung.part.object.geometry.boundingSphere);
    const middle = /** @type {Vec3} */ (ball.center.clone().applyMatrix4(m).toArray());
    const way = (/** @type {number} */ k) => /** @type {Vec3} */ (new THREE.Vector3().setFromMatrixColumn(m, k).normalize().toArray());
    const at = /** @type {Vec3} */ (new THREE.Vector3().setFromMatrixPosition(m).toArray());
    const reach = ball.radius * s;
    const out = V.length(V.sub(middle, at)) > 0.2 * reach ? V.normalize(V.sub(middle, at)) : way(0);
    const id = `${o.kind}${o.slot}${o.side}/`;
    /** @type {PartHandle[]} */
    const list = [{ key: `${id}size`, owner: o, name: "size", shape: "size", at: V.addScaled(middle, out, 1.15 * reach), dir: out, size: 0.4 * reach, label: "Size" }];
    if (o.kind === "skin") {
      const foot = partOf(hung.id).foot ?? [0.2, 0.2];
      list.push({ key: `${id}spin`, owner: o, name: "spin", shape: "ring", at, dir: way(0), size: clamp(1.7 * Math.max(...foot) * s, 0.25 * reach, 0.8 * reach), label: "Spin" });
    }
    return list;
  }

  /** The cones that shape a part made in Blender do nothing to one made in code, which has its sliders. @override @param {Owner} o */
  shapesOf(o) {
    const g = o.kind === "app" ? null : o.kind;
    return g && onSlot(this.trial ?? this.worn, g === "end" ? "app" : g, o.slot).some((p) => groupOf(p.id) === g) ? [] : super.shapesOf(o);
  }

  /** @override @param {PartHandle} h @param {number} x @param {number} y */
  startHandle(h, x, y) {
    const p = this.pieceOf(h.owner);
    if (!p) return super.startHandle(h, x, y);
    const r = this.canvas.getBoundingClientRect();
    const hung = this.clay.wear?.parts.find((q) => /** @type {Piece} */ (q.w).uid === p.uid && q.side === h.owner.side);
    const root = hung ? /** @type {Vec3} */ (new THREE.Vector3().setFromMatrixPosition(hung.place).toArray()) : h.at;
    const c = this.view.project(root);
    const from = (/** @type {number} */ px, /** @type {number} */ py) => /** @type {[number, number]} */ ([px - r.left - c.x, py - r.top - c.y]);
    const d0 = Math.max(12, Math.hypot(...from(x, y)));
    const a0 = Math.atan2(-from(x, y)[1], from(x, y)[0]);
    // Seen from outside the ring goes round as the pointer does; from behind, the other way.
    const faces = h.dir && V.dot(this.view.rayInCreature(x, y).dir, h.dir) > 0 ? -1 : 1;
    /** @type {Piece[] | null} */
    let on = null;
    this.take({
      move: (px, py) => {
        const [dx, dy] = from(px, py);
        const next = h.name === "size" ? { size: clamp(((p.size ?? 0.2) * Math.hypot(dx, dy)) / d0, SIZE.least, SIZE.most) } : { spin: wrapped((p.spin ?? 0) + faces * (h.owner.side || 1) * (Math.atan2(-dy, dx) - a0)) };
        on = withPiece(this.worn, { ...p, ...next });
        this.wearNow(on, false);
      },
      drop: (cancelled) => {
        if (on && !cancelled) this.wearNow(on);
        else if (!this.showingBlock) this.showBlock(true);
      },
    }, x, y);
    this.view.handles.held = h.key;
  }

  /** @override @param {Owner} o @param {number} px @param {boolean} deeper @param {number} x @param {number} y */
  swell(o, px, deeper, x, y) {
    const p = this.pieceOf(o);
    if (!p) return super.swell(o, px, deeper, x, y);
    if (this.locked) return;
    this.trial = withPiece(this.trial ?? this.worn, { ...p, size: clamp((p.size ?? 0.2) * Math.exp(clamp(px * 0.0012, -0.12, 0.12)), SIZE.least, SIZE.most) });
    this.linger(o);
    this.pending = new Float32Array(this.pending ?? this.block);
    this.preview(this.pending);
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => this.flushWheel(), 400);
  }

  /** @override @param {any} s @param {import("../../src/core/anatomy/spine.js").Chain} chain @param {"nose" | "tail" | null} end @param {number} k @param {[number, number]} want */
  showChain(s, chain, end, k, want) {
    this.trial = end ? carried(this.worn, this.block, chain.count, end) : null;
    super.showChain(s, chain, end, k, want);
  }

  // ---- The sliders -------------------------------------------------------------------------------------------------------

  /** @override @param {Owner | null} o */
  select(o) {
    super.select(o);
    this.showDials();
  }

  /** The pieces the picked part's sliders are of: a leg shows its own and its foot's. @returns {Piece[]} */
  dialledPieces() {
    const o = this.selected;
    if (!o || this.mode !== "build" || this.locked) return [];
    const p = this.pieceOf(o);
    if (p) return [p];
    const mine = onSlot(this.trial ?? this.worn, o.kind === "end" ? "app" : o.kind, o.slot);
    return mine.filter((q) => o.kind !== "end" || groupOf(q.id) === "end").sort((a, b) => (groupOf(a.id) === "shape" ? 0 : 1) - (groupOf(b.id) === "shape" ? 0 : 1));
  }

  showDials() {
    // The editor picks and draws before this class has its own fields.
    if (!this.dials) return;
    this.dials.show(this.dialledPieces().map((p) => {
      const part = partOf(p.id);
      const dials = /** @type {import("./dial-panel.js").Dial[]} */ (part.dials.map((label, i) => ({ key: `${p.uid}/${i ? "b" : "a"}`, label, value: (i ? p.b : p.a) ?? 0.5 })));
      if (part.seat === "skin" && !p.limb) {
        dials.push({ key: `${p.uid}/lean`, label: "Upright", value: p.lean ?? 0, max: 0.9 });
        if (inRows(p.id)) dials.push({ key: `${p.uid}/row`, label: "In a row", value: p.row?.count ?? 1, min: 1, max: ROW_MOST, step: 1, counts: true });
      }
      return { title: part.label, note: part.noSheet ? "no sheet" : "", dials };
    }));
  }

  /** A slider moved. @param {string} key @param {number} value @param {boolean} done */
  dialled(key, value, done) {
    const [uid, what] = key.split("/");
    const list = this.trial ?? this.worn;
    const p = list.find((q) => q.uid === Number(uid));
    if (!p || this.drag) return;
    let next = { ...p, [what]: value };
    if (what === "row") {
      const at = p.at ?? 0.5;
      // Each stands clear of the next, as far back as the tail lets them.
      const gap = (1.1 * (p.size ?? 0.2) * (this.anatomy?.scale ?? 1) * Math.max(0.4, 2 * (partOf(p.id).foot?.[1] ?? 0.2))) / (this.anatomy?.length ?? 1);
      next = { ...p, row: value > 1 ? { count: value, to: Math.max(at, Math.min(0.96, at + gap * (value - 1))), swell: p.row?.swell ?? PLACE[p.id]?.row?.swell ?? 0.4 } : undefined };
    }
    this.wearNow(list.map((q) => (q === p ? next : q)), done);
  }

  /** @override @param {string} mode */
  setMode(mode) {
    super.setMode(mode);
    this.showDials();
  }
}

/** @param {number} a radians */
const wrapped = (a) => Math.atan2(Math.sin(a), Math.cos(a));
