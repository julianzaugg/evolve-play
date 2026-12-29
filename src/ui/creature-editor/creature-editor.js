// @ts-check
// The Creature editor, laid out and handled as Spore's was (docs/design/creature-editor.md): a palette of parts on the left,
// the creature on a stone dais in a glade, small badges of what it can do at the top right, its name, undo, redo, leave and
// done along the bottom. A part is dragged from its tile onto the skin, where it slides, faces out, snaps to the midline and
// mirrors as the pointer goes; a placed one is grabbed where it stands, and shaped by the handles that show on it. Every
// edit goes through `applyEdit`, so the leap and reach rules (what is open, what mutation allows) are the core's, not this
// file's, and a whole drag is one step of the history.
//
// The view (three.js) is `EditorView`; this file holds the session: the block, the history, the selection and the drags.
// Which handles a part shows is part-handles.js, what limbs do of their own accord limb-care.js, the panels panels.js.

import { A, HANDLE_UNSET, clamp01, faceMouthSlot, readTurn } from "../../core/anatomy/genes.js";
import { anatomyOf } from "../../core/anatomy/build.js";
import { authoredOnly, hasRigblock, rigblockFor } from "../../core/anatomy/authored.js";
import { DEPTH_EXP_MAX, WIDTH_MAX, WIDTH_MIN, dirsOf, dragChain, drawEnd, readChain, resizeBody } from "../../core/anatomy/spine.js";
import { applyEdit, finishEdit, leapSession } from "../../core/anatomy/edit.js";
import { FAMILIES, variantsOf } from "../../core/anatomy/families.js";
import { limbHandles, limbLowest, limbOf, limbShapeJoints, shapeLimb } from "../../core/anatomy/limb-pose.js";
import { bodyPointNearRay, bodySurfaceOnRay, mouthSeatAt, placementAt, vertebraNear } from "../../core/anatomy/placement.js";
import { physiologyOf } from "../../core/anatomy/physiology.js";
import { PRESET } from "../../core/anatomy/presets.js";
import { END_PRESETS } from "../../core/anatomy/ends.js";
import { FOOT_AROUND } from "../../core/anatomy/tags.js";
import { endAlone, partAlone, torsoWith } from "../../core/anatomy/showcase.js";
import { turnBy } from "../../core/anatomy/turns.js";
import * as V from "../../core/anatomy/vec3.js";
import { EditorView } from "../../render/3d/editor-view.js";
import { PartTiles } from "../../render/3d/part-tiles.js";
import { mouthSeats } from "../../render/3d/part-seats.js";
import { onAuthoredReady } from "../../render/3d/authored-select.js";
import { standRoom } from "../../render/body-rig/legs.js";
import { fitStance } from "../../render/body-rig/stand-fit.js";
import { History } from "./history.js";
import { PaintPanel } from "./paint-panel.js";
import { Badges, el, esc, iconButton, shadePanel } from "./panels.js";
import { handlesOf, ofFrame, pivotOf } from "./part-handles.js";
import { clearGrown, clearLimb, footingsOf, hangArm, isLeg, keepFeet, plantLeg, slideApart } from "../../core/anatomy/limb-care.js";

/** @typedef {import("../../core/anatomy/edit.js").EditSession} EditSession */
/** @typedef {import("../../core/anatomy/edit.js").Edit} Edit */
/** @typedef {import("../../core/anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../../core/anatomy/genes.js").SlotKind} SlotKind */
/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Part} Part */
/** @typedef {import("../../core/anatomy/presets.js").Preset} Preset */
/** @typedef {import("../../core/anatomy/ends.js").EndPreset} EndPreset */
/** @typedef {import("../../core/anatomy/vec3.js").Vec3} Vec3 */
/** @typedef {import("./part-handles.js").Owner} Owner a part (`end`: a limb's foot or hand; `torso`: the body itself) */
/** @typedef {import("./part-handles.js").PartHandle} PartHandle */

/**
 * What the editor opens on.
 * @typedef {object} EditorOpen
 * @property {AnatomyGenes} anat the anatomy block to edit
 * @property {EditSession} [session] a reach session; by default a leap session from `anat`
 * @property {ArrayLike<number> | null} [genome] the Cell-stage genome, for what a lineage already carries
 * @property {boolean} [all] open every part (the dev toggle)
 * @property {string} [name]
 * @property {"water" | "land"} [medium] which medium the stats are for
 */

/**
 * A drag in hand. `move` follows the pointer (at most once a frame), `drop` ends it (`cancelled`: Escape took it back).
 * @typedef {object} Drag
 * @property {(x: number, y: number) => void} move client pixels
 * @property {(cancelled: boolean) => void} drop
 * @property {number} x0 where it began
 * @property {number} y0
 * @property {boolean} moved
 * @property {"nose" | "tail" | null} [end] the end of the spine it draws out
 * @property {boolean} [camera] it is the camera's, not ours
 * @property {() => number} [size] how big what it draws out is now: log2 of its size over the size it had
 */

/** The least room (a share of the body's length) legs must leave to stand together at one height: see `standRoom`. */
const MIN_STAND_ROOM = 0.03;
/** How far a press may wander and still be a click (CSS pixels). */
const CLICK = 4;
/** The wheel: the factor per pixel of scroll (a mouse's notch is about 100 px, a trackpad sends many small ones), the most one event may do, and the share its neighbours take. */
const WHEEL = Object.freeze({ width: 0.0012, most: 0.12, neighbour: 0.6, next: 0.18, depth: 0.0016, size: 0.0005, sizeMost: 0.05 });
/** The longest step (in gaps between vertebrae) a vertebra's drag takes along the pointer's path. */
const SPINE_STEP = 0.2;
/** How near the back's or belly's midline (in `around`) a part snaps onto it, as in Spore; a leg only onto the belly's. */
const SNAP = 0.1;
const LONE_SNAP = 0.14;
/** How near (CSS pixels) a foot or hand must be dragged to a limb's end to go on it. */
const END_REACH = 70;
/** A turn less than this (radians) from the way a part is set down snaps back to it. */
const DETENT = 0.07;
/** The furthest an eye or a mouth may point from straight out of its skin (radians). */
const AIM_MOST = Object.freeze({ eye: 0.95, mouth: 1.1 });
/** Milliseconds a part's handles stay after the pointer leaves it, so it can cross to them. */
const LINGER = 420;
/** The clay the palette's parts are made of: bone white, as Spore's limbs were. */
const BONE = Object.freeze({ baseHue: 0.09, baseSat: 0.24, baseLight: 0.86, coatAmount: 0, countershade: 0, detailAmount: 0 });

/** Palette variants with a rigblock, by the tab they were drawn up on. @param {string} tab */
const variants = (tab) => FAMILIES.filter((f) => f.tab === tab).flatMap(variantsOf).filter(hasRigblock);
/** Feet or hands: one tile for each rigblock (several limb presets end in the same one). @param {"foot" | "hand"} kind */
function ends(kind) {
  const seen = new Set();
  return END_PRESETS.filter((e) => {
    const id = e.kind === kind ? rigblockFor("app", PRESET[e.from].genes) : null;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
/** @typedef {{ key: string, label: string, groups: () => (Preset[] | EndPreset[])[] }} PaletteTab */
/** The palette's tabs, as Spore's: each a list of rows of parts that belong together. @type {readonly PaletteTab[]} */
const TABS = Object.freeze([
  { key: "mouths", label: "Mouths", groups: () => [variants("mouths")] },
  { key: "eyes", label: "Eyes", groups: () => [variants("eyes")] },
  { key: "limbs", label: "Arms and legs", groups: () => [variants("arms"), variants("legs"), variants("tentacles")] },
  { key: "hands", label: "Hands", groups: () => [ends("hand")] },
  { key: "feet", label: "Feet", groups: () => [ends("foot")] },
]);

/** The slot kind that holds a part (a foot or hand is its limb's). @param {Owner} o @returns {SlotKind} */
const slotKind = (o) => /** @type {SlotKind} */ (o.kind === "end" ? "app" : o.kind);
/** @param {Owner | null} a @param {Owner | null} b */
const same = (a, b) => a === b || (!!a && !!b && a.kind === b.kind && a.slot === b.slot && a.side === b.side);

export class CreatureEditor {
  /**
   * @param {HTMLElement} root an element to fill (it is given the editor's layout)
   * @param {{ onDone?: (anat: AnatomyGenes, name: string) => void, onCancel?: () => void }} [handlers]
   * @param {{ view?: EditorView, tiles?: PartTiles }} [options] the caller loads the parts' glbs first (`loadRigblocks`)
   */
  constructor(root, handlers = {}, options = {}) {
    this.root = root;
    this.handlers = handlers;
    root.classList.add("ce");
    root.textContent = "";
    this.canvas = /** @type {HTMLCanvasElement} */ (el("canvas", "ce-view"));
    root.append(this.canvas);
    this.view = options.view ?? this.makeView();
    this.tiles = options.tiles ?? new PartTiles();
    this.painter = new PaintPanel();
    /** What is heard as it is worked with, if the page gives it sounds. @type {import("../../audio/shaping-sounds.js").ShapingSounds | null} */
    this.sounds = null;
    /** @type {EditSession | null} */
    this.session = null;
    /** @type {History | null} */
    this.history = null;
    /** The body on show (a preview while a drag goes on). @type {Anatomy | null} */
    this.anatomy = null;
    /** Whether the body on show is the committed block (not a preview). */
    this.showingBlock = false;
    this.tab = "mouths";
    this.mode = "build";
    this.open_ = false;
    /** The part picked, or null. @type {Owner | null} */
    this.selected = null;
    /** The part under the pointer, whose handles show too, and until when they stay once it has gone (ms). @type {Owner | null} */
    this.peek = null;
    this.peekUntil = 0;
    /** Whether a turning part shows a ring for every axis (Tab). */
    this.axes = false;
    /** @type {Drag | null} */
    this.drag = null;
    /** The end of the spine the body on show was drawn out at, if any. @type {"nose" | "tail" | null} */
    this.grown = null;
    /** What the wheel has made of the block and not yet committed. @type {AnatomyGenes | null} */
    this.pending = null;
    /** How far this run of the wheel has scrolled, as growth. */
    this.scrolled = 0;
    /** @type {any} */
    this.wheelTimer = 0;
    /** The pointer, client pixels, and whether it has moved since the last frame. */
    this.pointer = { x: -1, y: -1, fresh: false, over: false };
    /** @type {"water" | "land"} */
    this.medium = "water";
    /** The stats at the session's start. @type {Record<string, number>} */
    this.startStats = {};
    this.warmRun = 0;
    /** What is taken at the top of the window, CSS pixels (more when whoever opened it lays something there). */
    this.headroom = 20;
    this.build();
    // A part's glb landing changes what its tile shows: draw the tiles again.
    onAuthoredReady(() => {
      this.tiles.clear();
      if (this.open_ && this.mode === "build") this.renderTiles();
    });
    this.bindEvents();
    this.view.frameHooks.push(() => this.frame());
  }

  /** A body as this editor can show and build it. @param {AnatomyGenes} anat @returns {AnatomyGenes} */
  only(anat) {
    return authoredOnly(anat).anat;
  }

  /** The palette's tabs. @returns {readonly PaletteTab[]} */
  get tabs() {
    return TABS;
  }

  /** The picture on a part's tile, a data URL. @param {Preset} preset @param {boolean} end only its foot or hand @returns {Promise<string>} */
  picture(preset, end) {
    return this.tiles.tile(preset, { end, build: (a) => this.anatomyOf(a), paint: BONE });
  }

  /** The view on the editor's canvas (a trial page gives its own: spikes/clay-editor/). @returns {EditorView} */
  makeView() {
    return new EditorView(this.canvas);
  }

  /** @returns {AnatomyGenes} the committed block */
  get block() {
    return /** @type {History} */ (this.history).current;
  }

  /** How limbs are cared for (limb-care.js). */
  get shop() {
    return { build: (/** @type {AnatomyGenes} */ a) => this.anatomyOf(a), session: /** @type {EditSession} */ (this.session) };
  }

  /** Whether parts and the body keep their parent's shape (between leaps). */
  get locked() {
    return this.session?.mode === "reach";
  }

  // ---- Layout ------------------------------------------------------------------------------------------------------

  build() {
    const root = this.root;
    const left = el("div", "ce-palette");
    this.strip = el("div", "ce-strip");
    this.strip.setAttribute("role", "tablist");
    /** @type {Record<string, HTMLButtonElement>} */
    this.tabButtons = {};
    for (const tab of this.tabs) {
      const b = iconButton(tab.label, tab.key, "ce-tab");
      b.setAttribute("role", "tab");
      b.dataset.tab = tab.key;
      b.onclick = () => this.setTab(tab.key);
      this.strip.append(b);
      this.tabButtons[tab.key] = b;
    }
    this.grid = el("div", "ce-grid");
    left.append(this.strip, this.grid);
    this.palette = left;

    const modes = el("div", "ce-modes");
    /** @type {Record<string, HTMLButtonElement>} */
    this.modeButtons = {};
    for (const [key, label] of [["build", "Build"], ["drive", "Test drive"], ["paint", "Paint"]]) {
      const b = iconButton(label, key, `ce-mode ${key}`);
      b.dataset.mode = key;
      b.onclick = () => this.setMode(key);
      modes.append(b);
      this.modeButtons[key] = b;
    }
    this.modes = modes;
    // In the test drive: walk a field or swim open water.
    const medium = el("div", "ce-medium");
    /** @type {Record<string, HTMLButtonElement>} */
    this.mediumButtons = {};
    for (const [key, label] of [["land", "Land"], ["water", "Water"]]) {
      const b = iconButton(label, key, "ce-mode small");
      b.onclick = () => this.setDriveMedium(/** @type {"land" | "water"} */ (key));
      medium.append(b);
      this.mediumButtons[key] = b;
    }
    this.driveMedium = /** @type {"land" | "water"} */ ("land");

    const right = el("div", "ce-stats");
    this.badges = new Badges(right);

    const bottom = el("div", "ce-bottom");
    this.nameInput = /** @type {HTMLInputElement} */ (el("input", "ce-name"));
    this.nameInput.type = "text";
    this.nameInput.maxLength = 24;
    this.nameInput.spellcheck = false;
    this.nameInput.setAttribute("aria-label", "Creature name");
    this.undoButton = iconButton("Undo (Ctrl+Z)", "undo", "ce-small");
    this.redoButton = iconButton("Redo (Ctrl+Shift+Z)", "redo", "ce-small");
    this.cancelButton = iconButton("Leave without it", "cancel", "ce-end cancel");
    this.doneButton = iconButton("Done (Enter)", "done", "ce-end done");
    this.undoButton.onclick = () => this.undo();
    this.redoButton.onclick = () => this.redo();
    this.cancelButton.onclick = () => this.cancel();
    this.doneButton.onclick = () => this.finish();
    const middle = el("div", "ce-middle");
    middle.append(this.nameInput, this.undoButton, this.redoButton);
    const ending = el("div", "ce-ending");
    ending.append(this.cancelButton, this.doneButton);
    bottom.append(middle, ending);

    // A few words by the pointer: what a handle does, what a tile is.
    this.tip = el("div", "ce-tip");
    this.tip.setAttribute("role", "status");
    this.driveHint = el("div", "ce-drivehint");
    root.append(left, modes, medium, right, bottom, this.tip, this.driveHint);
  }

  bindEvents() {
    // The press and the wheel are taken before the camera sees them, when they are for the creature.
    this.canvas.addEventListener("pointerdown", (e) => this.canvasDown(e), true);
    this.canvas.addEventListener("wheel", (e) => this.wheel(e), { capture: true, passive: false });
    this.canvas.addEventListener("pointerleave", () => (this.pointer.over = false));
    this.keyHandler = (/** @type {KeyboardEvent} */ e) => this.key(e);
    this.moveHandler = (/** @type {PointerEvent} */ e) => this.pointerMove(e);
    this.upHandler = (/** @type {PointerEvent} */ e) => this.pointerUp(e);
    this.resizeHandler = () => this.fitView();
    window.addEventListener("keydown", this.keyHandler);
    window.addEventListener("pointermove", this.moveHandler);
    window.addEventListener("pointerup", this.upHandler);
    window.addEventListener("pointercancel", this.upHandler);
    window.addEventListener("resize", this.resizeHandler);
  }

  /** The creature is framed in what the panels leave free of the window. */
  fitView() {
    const w = this.palette.getBoundingClientRect();
    const covered = this.mode === "drive" ? 0 : w.width;
    // In a narrow window the palette would leave no room at all: the creature then stands half behind it.
    this.view.setFree({ left: Math.min(covered, 0.62 * (this.canvas.clientWidth || 1)), right: this.mode === "drive" ? 0 : 104, bottom: 44, top: this.mode === "drive" ? 0 : this.headroom });
  }

  // ---- Opening and closing -------------------------------------------------------------------------------------------

  /** Start a session. @param {EditorOpen} o */
  open(o) {
    // Only authored parts are drawn here: a part that has no rigblock yet takes the nearest that has (authored.js).
    let anat = this.only(o.anat);
    this.session = o.session ?? leapSession(anat, o.genome ?? null, { all: o.all });
    // A body that arrives with legs that cannot stand together (an older link, a mutant) has their lengths mended.
    if (!this.locked) anat = fitStance(anat, this.session, MIN_STAND_ROOM).anat;
    this.history = new History(anat);
    this.showingBlock = true;
    this.pending = null;
    this.drag = null;
    this.selected = null;
    this.peek = null;
    this.nameInput.value = o.name ?? "Creature";
    const opened = this.anatomyOf(anat);
    // The stats are for the medium the body is built for: given, else land for a body that opens on legs, else water.
    this.medium = o.medium ?? (opened.parts.some((p) => p.tags.includes("foot")) ? "land" : "water");
    this.root.hidden = false;
    this.open_ = true;
    this.anatomy = opened;
    this.startStats = this.statValues(opened);
    this.fitView();
    this.view.reset();
    void this.view.setAnatomy(opened, "refine").then(() => this.view.frame());
    this.view.standFor(...this.openingStand(anat, opened));
    this.view.frame();
    this.setMode("build");
    this.refresh();
  }

  /**
   * Where a body opened in the editor is held, as its lowest point (metres, the creature's space) and whether that is its
   * own feet. A body on legs stands on them; one without floats over the dais as Spore's bean does, as high as a Walking
   * leg dropped under it reaches, so legs dropped on it reach down to the stone.
   * @param {AnatomyGenes} anat
   * @param {Anatomy} anatomy
   * @returns {[number, boolean]}
   */
  openingStand(anat, anatomy) {
    const low = anatomy.bounds.min[2];
    if (anatomy.parts.some((p) => p.kind === "app" && p.tags.includes("foot"))) return [low, true];
    const probe = applyEdit(anat, { op: "add", preset: "leg" }, leapSession(anat, null, { all: true }));
    if (!probe.ok) return [low, false];
    const withLeg = this.anatomyOf(probe.anat);
    const leg = limbOf(withLeg, probe.slot, -1);
    return [Math.min(low, leg ? limbLowest(withLeg, leg) : withLeg.bounds.min[2]), false];
  }

  close() {
    this.open_ = false;
    this.root.hidden = true;
  }

  /** Leave with the anatomy. */
  finish() {
    if (!this.history) return;
    this.flushWheel();
    const anat = finishEdit(this.block);
    this.close();
    this.handlers.onDone?.(anat, this.nameInput.value);
  }

  /** Leave without it. */
  cancel() {
    this.close();
    this.handlers.onCancel?.();
  }

  dispose() {
    window.removeEventListener("keydown", this.keyHandler);
    window.removeEventListener("pointermove", this.moveHandler);
    window.removeEventListener("pointerup", this.upHandler);
    window.removeEventListener("pointercancel", this.upHandler);
    window.removeEventListener("resize", this.resizeHandler);
    this.view.dispose();
    this.tiles.dispose();
    this.painter.dispose();
  }

  // ---- The palette ---------------------------------------------------------------------------------------------------

  /** @param {string} tab */
  setTab(tab) {
    this.tab = tab;
    if (this.mode !== "build") this.setMode("build");
    else this.renderTiles();
  }

  /** @param {string} mode */
  setMode(mode) {
    if (this.drag) this.endDrag(true);
    this.flushWheel();
    this.hideTip();
    if (this.mode === "drive" && mode !== "drive") this.endDrive();
    this.mode = mode;
    for (const [k, b] of Object.entries(this.modeButtons)) b.setAttribute("aria-pressed", String(k === mode));
    this.root.classList.toggle("ce-painting", mode === "paint");
    if (mode === "drive") {
      this.startDrive();
      return;
    }
    if (mode === "paint") {
      this.select(null);
      this.renderPaint();
    } else this.renderTiles();
  }

  /** The body an anatomy block makes, built from the rigblocks its genes pick. @param {AnatomyGenes} anat */
  anatomyOf(anat) {
    return anatomyOf(anat, null, { rigblocks: "genes" });
  }

  renderTiles() {
    for (const [k, b] of Object.entries(this.tabButtons)) b.setAttribute("aria-selected", String(k === this.tab));
    const session = this.session;
    if (!session) return;
    this.grid.textContent = "";
    this.grid.className = "ce-grid";
    const groups = /** @type {(typeof TABS)[number]} */ (this.tabs.find((t) => t.key === this.tab)).groups();
    /** @type {{ preset: Preset, end: boolean }[]} */
    const warm = [];
    groups.forEach((group, i) => {
      if (!group.length) return;
      if (i > 0) this.grid.append(el("div", "ce-gap"));
      for (const item of group) {
        const end = "from" in item ? item : null;
        const preset = end ? PRESET[end.from] : /** @type {Preset} */ (item);
        const unlock = session.unlocks.find((u) => u.preset.key === preset.key);
        const usable = unlock?.status === "open" || (unlock?.status === "next" && session.mode === "leap");
        const needs = usable ? "" : unlock?.needs || "Not evolved yet";
        const b = /** @type {HTMLButtonElement} */ (el("button", `ce-tile pending${usable ? "" : " locked"}`));
        b.type = "button";
        if (end) b.dataset.end = end.key;
        else b.dataset.preset = preset.key;
        b.setAttribute("aria-label", item.label + (usable ? "" : ` (${needs})`));
        const img = document.createElement("img");
        img.alt = "";
        img.draggable = false;
        b.append(img);
        void this.picture(preset, !!end).then((url) => {
          if (url) img.src = url;
          b.classList.remove("pending");
        });
        if (usable) warm.push({ preset, end: !!end });
        const tell = () => this.showTip(item.label, usable ? item.note : needs, b);
        b.onpointerenter = tell;
        b.onfocus = tell;
        b.onpointerleave = () => this.hideTip();
        b.onblur = () => this.hideTip();
        b.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          if (!usable) return;
          this.hideTip();
          if (end) this.startEnd(end, e.clientX, e.clientY);
          else this.startTile(preset, e.clientX, e.clientY);
        };
        b.onkeydown = (e) => {
          if ((e.key !== "Enter" && e.key !== " ") || !usable) return;
          e.preventDefault();
          e.stopPropagation();
          if (end) this.dropEnd(end, this.selected && slotKind(this.selected) === "app" ? this.selected.slot : -1);
          else this.dropPreset(preset);
        };
        this.grid.append(b);
      }
    });
    this.warmGhosts(warm);
  }

  renderPaint() {
    /** The block's index of a paint or look gene. @param {string} k */
    const at = (k) => A.paint[k] ?? A.look[k];
    /** @param {Record<string, number>} values */
    const painted = (values) => {
      let anat = this.block;
      for (const [k, v] of Object.entries(values)) anat = applyEdit(anat, { op: "set", index: at(k), value: v }, /** @type {EditSession} */ (this.session)).anat;
      return anat;
    };
    const reach = this.session?.reach;
    this.grid.className = "ce-grid paint";
    if (reach) {
      shadePanel(this.grid, (gene) => this.block[at(gene)], (values) => {
        this.commit(painted(values));
        this.renderPaint();
      }, (gene) => [reach.lo[at(gene)], reach.hi[at(gene)]]);
      return;
    }
    const paint = Object.fromEntries([...Object.keys(A.paint), ...Object.keys(A.look)].map((k) => [k, this.block[at(k)]]));
    this.painter.show(this.grid, paint, (values, live) => {
      if (live) return void this.preview(painted(values));
      this.commit(painted(values));
      this.renderPaint();
    });
  }

  // ---- A few words by the pointer ------------------------------------------------------------------------------------

  /**
   * @param {string} name
   * @param {string} [note]
   * @param {HTMLElement | null} [by] beside this, else by the pointer
   */
  showTip(name, note = "", by = null) {
    this.tip.innerHTML = `<b>${esc(name)}</b>${note ? `<span>${esc(note)}</span>` : ""}`;
    this.tip.classList.add("show");
    const r = this.root.getBoundingClientRect();
    if (by) {
      const b = by.getBoundingClientRect();
      this.tip.style.left = `${b.right - r.left - 6}px`;
      this.tip.style.top = `${b.top - r.top + b.height * 0.55}px`;
    } else {
      this.tip.style.left = `${this.pointer.x - r.left + 18}px`;
      this.tip.style.top = `${this.pointer.y - r.top + 14}px`;
    }
    clearTimeout(this.tipTimer);
  }

  hideTip() {
    clearTimeout(this.tipTimer);
    this.tip.classList.remove("show");
  }

  /** Say why something was refused, by the pointer, for a moment. @param {string} text */
  say(text) {
    if (!text) return;
    this.showTip(text);
    this.tipTimer = setTimeout(() => this.hideTip(), 1800);
  }

  /** @type {any} */
  tipTimer = 0;

  // ---- The pointer ---------------------------------------------------------------------------------------------------

  /** @param {PointerEvent} e */
  pointerMove(e) {
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    this.pointer.fresh = true;
    this.pointer.over = e.target === this.canvas;
    const d = this.drag;
    if (d && !d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > CLICK) {
      d.moved = true;
      this.hideTip();
    }
  }

  /** @param {PointerEvent} e */
  pointerUp(e) {
    if (!this.drag) return;
    // The last move first, so the drop is where the pointer let go.
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    if (this.drag.moved) this.drag.move(e.clientX, e.clientY);
    this.endDrag(e.type === "pointercancel");
  }

  /** @param {boolean} cancelled */
  endDrag(cancelled) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.view.controls.enabled = true;
    this.view.handles.held = null;
    document.body.classList.remove("ce-grabbing");
    d.drop(cancelled);
    if (d.moved && !d.camera && !cancelled) this.sounds?.setDown();
    this.pointer.fresh = true;
  }

  /**
   * Take a drag in hand.
   * @param {Partial<Drag> & { move: Drag["move"], drop: Drag["drop"] }} d
   * @param {number} x
   * @param {number} y
   */
  take(d, x, y) {
    this.flushWheel();
    this.view.controls.enabled = !!d.camera;
    this.drag = { x0: x, y0: y, moved: false, ...d };
    if (d.camera) return;
    document.body.classList.add("ce-grabbing");
    this.sounds?.click();
  }

  /** Once a frame, after drawing: the drag follows the pointer, or what is under the pointer lights up. */
  frame() {
    if (!this.open_ || this.mode !== "build") {
      this.view.handles.set([]);
      this.view.marks.picked = this.view.marks.hovered = null;
      return;
    }
    if (this.pointer.fresh) {
      this.pointer.fresh = false;
      if (this.drag) {
        if (this.drag.moved && !this.drag.camera) {
          this.drag.move(this.pointer.x, this.pointer.y);
          if (this.drag.size) this.sounds?.stretch(this.drag.size());
        }
      } else this.hover();
    }
    this.showMarks();
  }

  /** What is under the pointer while nothing is in hand: a handle, a vertebra, a part, the body. */
  hover() {
    const v = this.view;
    const { x, y, over } = this.pointer;
    const r = this.canvas.getBoundingClientRect();
    const handle = over ? /** @type {PartHandle | null} */ (v.handles.pick(x - r.left, y - r.top)) : null;
    const was = v.handles.hover;
    v.handles.hover = handle?.key ?? null;
    if (handle) {
      this.canvas.style.cursor = "grab";
      v.marks.hovered = null;
      v.setHoverVertebra(-1);
      this.linger(handle.owner);
      if (was !== handle.key) {
        this.hideTip();
        this.tipTimer = setTimeout(() => !this.drag && this.view.handles.hover === handle.key && this.showTip(handle.label), 450);
      }
      return;
    }
    if (was) this.hideTip();
    const plate = over ? v.vertebraAt(x, y) : -1;
    const owner = over ? v.partAt(x, y) : null;
    // A plate lies on the trunk; whatever stands in front of it comes first.
    const spine = plate >= 0 && (!owner || owner.kind === "torso") ? plate : -1;
    v.setHoverVertebra(spine);
    if (owner) this.linger(owner);
    v.marks.hovered = owner && !(owner.kind === "torso" && spine >= 0) ? owner : null;
    this.canvas.style.cursor = owner || spine >= 0 ? "grab" : "";
  }

  /** Show a part's handles while the pointer is on it or them, and a little after. @param {Owner} owner */
  linger(owner) {
    this.peek = owner;
    this.peekUntil = performance.now() + LINGER;
  }

  /** The handles, the outline and the spine for the part picked and the one under the pointer. */
  showMarks() {
    const v = this.view;
    if (this.peek && !this.drag && performance.now() > this.peekUntil && !v.marks.hovered && !v.handles.hover) this.peek = null;
    const free = !this.drag || this.drag.camera || !this.drag.moved;
    /** @type {PartHandle[]} */
    const specs = [];
    const shown = same(this.selected, this.peek) ? [this.selected] : [this.selected, this.peek];
    for (const o of shown) if (o) specs.push(...this.handlesFor(o));
    // A part in hand shows nothing but the handle that holds it.
    v.handles.set(free || v.handles.held ? specs : []);
    v.showSpine(shown.some((o) => o?.kind === "torso") && (free || !!this.drag?.end || this.bending));
    v.marks.picked = free && this.selected && this.selected.kind !== "app" ? this.selected : null;
    if (!free) v.marks.hovered = null;
  }

  /** Whether a vertebra is in hand (the spine stays on show). */
  bending = false;

  /** The built part an owner names, or null. @param {Owner} o @param {Anatomy | null} [an] */
  partOf(o, an = this.anatomy) {
    if (!an) return null;
    const kind = slotKind(o);
    const all = an.parts.filter((p) => (p.was ?? p.kind) === kind && p.slot === o.slot);
    return all.find((p) => p.side === o.side) ?? all[0] ?? null;
  }

  /** The player's turn of a part, from the block on show. @param {Owner} o */
  turnOf(o) {
    const k = slotKind(o);
    return k === "app" || k === "eye" || k === "mouth" ? readTurn(this.anatomy?.genes ?? this.block, k, o.slot) : null;
  }

  /** @param {Owner} o @returns {PartHandle[]} */
  handlesFor(o) {
    if (o.kind === "torso") {
      const ax = this.view.endAxes;
      if (!ax || this.locked || !this.anatomy) return [];
      return /** @type {const} */ (["nose", "tail"]).map((which) => ({ key: `arrow:${which}`, name: `arrow:${which}`, owner: o, shape: "arrow", at: ax[which].p, dir: ax[which].out, size: 0.13 * /** @type {Anatomy} */ (this.anatomy).scale, label: "Lengthen" }));
    }
    const part = this.partOf(o);
    // What a part made in code draws has no handles: it is dragged about, and the wheel sizes it.
    if (!part || part.was) return [];
    return handlesOf({ owner: { ...o, side: part.side }, part, turn: this.turnOf(o), shapes: o.kind === "app" ? [] : this.shapesOf(o), span: o.kind === "mouth" ? this.view.mouthSpan(o.slot) : null, locked: this.locked, axes: this.axes });
  }

  /** A part's shape handles, as fitted. @param {Owner} o */
  shapesOf(o) {
    const k = slotKind(o);
    const rb = this.view.creature?.rigblocks;
    return rb && (k === "app" || k === "eye" || k === "mouth") ? rb.shapeHandles(k, o.slot, o.side).filter((h) => h.index >= 0) : [];
  }

  // ---- Presses -------------------------------------------------------------------------------------------------------

  /**
   * A press on the creature, before the camera sees it: a handle, a vertebra, a part, the body, or nothing, in which case
   * the camera turns.
   * @param {PointerEvent} e
   */
  canvasDown(e) {
    if (e.button !== 0 || !this.open_ || this.mode !== "build" || this.drag || !this.anatomy) return;
    /** @type {HTMLElement | null} */ (document.activeElement)?.blur?.();
    this.flushWheel();
    const { clientX: x, clientY: y } = e;
    Object.assign(this.pointer, { x, y, over: true });
    this.hover();
    const v = this.view;
    const r = this.canvas.getBoundingClientRect();
    const ours = () => {
      e.stopImmediatePropagation();
      e.preventDefault();
      this.hideTip();
    };
    const handle = /** @type {PartHandle | null} */ (v.handles.pick(x - r.left, y - r.top));
    if (handle) {
      ours();
      this.select(handle.owner);
      this.startHandle(handle, x, y);
      return;
    }
    const owner = v.partAt(x, y);
    const plate = v.vertebraAt(x, y);
    if (plate >= 0 && (!owner || owner.kind === "torso")) {
      ours();
      this.select({ kind: "torso", slot: 0, side: 0 });
      if (this.locked) this.say("Between leaps a body keeps its parent's shape");
      else this.startVertebra(plate, x, y);
      return;
    }
    if (!owner) {
      // Empty space: the camera turns, and a click there lets go of the part picked.
      this.take({ camera: true, move() {}, drop: () => {} }, x, y);
      const d = /** @type {Drag} */ (this.drag);
      d.drop = () => !d.moved && this.select(null);
      return;
    }
    ours();
    if (e.altKey && owner.kind !== "torso" && this.startCopy(owner, x, y)) return;
    this.select(owner);
    if (owner.kind === "eye" || owner.kind === "mouth" || this.partOf(owner)?.was) this.startMove(owner, x, y);
    else if (owner.kind === "end") {
      const joints = this.handlesFor({ ...owner, kind: "app" }).filter((h) => h.name.startsWith("joint"));
      if (joints.length) this.startJoint(owner, joints.length - 1, x, y);
      else this.startBody(x, y);
    } else this.startBody(x, y);
  }

  /** @param {Owner | null} o */
  select(o) {
    this.selected = o;
    if (o) return;
    this.peek = null;
    this.hideTip();
  }

  // ---- Placing parts -------------------------------------------------------------------------------------------------

  /** Whether a point of the window is the canvas, not a panel over it. @param {number} x @param {number} y */
  overCanvas(x, y) {
    return document.elementFromPoint(x, y) === this.canvas;
  }

  /**
   * Where on the body a part held at a point of the window goes: the skin under it, or the body near the pointer's ray (over
   * a thin limb, say), or null away from it. Measured on the body as it was when the drag began, never on the preview, which
   * holds the part itself.
   * @param {Anatomy} base
   * @param {number} x
   * @param {number} y
   * @returns {Vec3 | null}
   */
  skinUnder(base, x, y) {
    const ray = this.view.rayInCreature(x, y);
    return bodySurfaceOnRay(base, ray.origin, ray.dir) ?? bodyPointNearRay(base, ray.origin, ray.dir);
  }

  /**
   * The genes that seat a part at a point of the skin, snapped to the midline when near it.
   * @param {SlotKind} kind
   * @param {boolean} limb a leg or an arm
   * @param {Anatomy} base
   * @param {Vec3} p
   * @returns {{ at: number, around: number, lean?: number }}
   */
  seatFor(kind, limb, base, p) {
    if (kind === "mouth") return mouthSeatAt(base, Math.abs(p[1]) < 0.045 * base.scale ? [p[0], 0, p[2]] : p);
    const w = placementAt(base, p);
    // A leg or arm dropped on the belly's midline is a single limb there; anywhere else it is a pair, kept off the midline
    // and below the flank's foot line (higher it would be no leg).
    if (limb) w.around = w.around >= 1 - LONE_SNAP ? 1 : Math.min(Math.max(w.around, FOOT_AROUND + 0.02), 1 - LONE_SNAP);
    else if (w.around < SNAP) w.around = 0;
    else if (w.around > 1 - SNAP) w.around = 1;
    return { at: w.at, around: w.around };
  }

  /**
   * A limb just set down, posed as Spore poses one: a leg reaches the stone, an arm hangs, and it is clear of the rest.
   * @param {AnatomyGenes} anat
   * @param {number} slot
   * @param {boolean} fresh from the palette (an arm moved keeps the pose it has)
   * @returns {{ anat: AnatomyGenes, anatomy: Anatomy }}
   */
  poseLimb(anat, slot, fresh) {
    const shop = this.shop;
    const rig = rigblockFor("app", /** @type {any} */ (Object.fromEntries(Object.entries(A.app(slot)).map(([k, i]) => [k, anat[i]]))));
    if (fresh && (rig === "hand" || rig === "pincer")) anat = hangArm(shop, anat, slot);
    const planted = plantLeg(shop, anat, slot, this.view.groundZ());
    return clearLimb(shop, planted.anat, slot, false, planted.anatomy);
  }

  /**
   * Drag a new part from its tile. It floats under the pointer until it finds the body, and there slides over the skin.
   * @param {Preset} preset
   * @param {number} x
   * @param {number} y
   */
  startTile(preset, x, y) {
    this.select(null);
    const add = (/** @type {{ at: number, around: number, lean?: number } | null} */ w) => applyEdit(this.block, w ? { op: "add", preset: preset.key, ...w } : { op: "add", preset: preset.key }, /** @type {EditSession} */ (this.session));
    this.startNew(preset.block === "head" ? "mouth" : preset.block, this.ghostOf(preset, false), add, preset.category === "legs" || preset.category === "arms", x, y, () => this.dropPreset(preset));
  }

  /**
   * Drag off a copy of a placed part (Alt, as in Spore): its genes, its shape and its turn.
   * @param {Owner} o
   * @param {number} x
   * @param {number} y
   * @returns {boolean} false when there is no room for another
   */
  startCopy(o, x, y) {
    const kind = slotKind(o);
    const base = this.anatomyOf(this.block);
    const part = this.partOf(o, base);
    const session = /** @type {EditSession} */ (this.session);
    // Any variant of its kind makes the slot; the part's own values then fill it.
    const key = kind === "app" ? "leg" : kind === "eye" ? "lensEye" : "jaw";
    const from = this.block;
    const add = (/** @type {{ at: number, around: number, lean?: number } | null} */ w) => {
      const r = applyEdit(from, { op: "add", preset: key, at: w?.at ?? part?.at, around: w?.around ?? part?.around, lean: w?.lean }, session);
      if (!r.ok) return r;
      const s = A.slot(kind, o.slot);
      const t = A.slot(kind, r.slot);
      for (const g of Object.keys(t)) if (!["present", "seated", "at", "around", "lean"].includes(g)) r.anat[t[g]] = from[s[g]];
      if (kind === "app" || kind === "eye" || kind === "mouth") {
        A.handles(kind, r.slot).forEach((i, k) => (r.anat[i] = from[A.handles(kind, o.slot)[k]]));
        A.turn(kind, r.slot).forEach((i, k) => (r.anat[i] = from[A.turn(kind, o.slot)[k]]));
      }
      if (kind === "app") {
        const [a, b] = [A.shape(o.slot), A.shape(r.slot)];
        r.anat[b.posed] = from[a.posed];
        b.points.forEach((q, k) => q.forEach((i, c) => (r.anat[i] = from[a.points[k][c]])));
      }
      return r;
    };
    if (!part || part.was || !add(null).ok) return false;
    const legs = kind === "app" && !part.chain;
    this.select(null);
    this.startNew(kind, { part: this.lone(base, o, part), key: undefined }, add, legs, x, y, () => this.showBlock(true), false);
    return true;
  }

  /** A placed part alone, to float under the pointer, held by its root. @param {Anatomy} an @param {Owner} o @param {Part} part */
  lone(an, o, part) {
    const alone = partAlone(an, /** @type {any} */ ({ block: slotKind(o) }), o.slot);
    return alone && part.kind === "app" ? { ...alone, centre: /** @type {[number, number, number]} */ ([...(limbOf(an, o.slot, -1) ?? part).joints[0]]) } : alone;
  }

  /**
   * @param {SlotKind} kind
   * @param {{ part: any, key: string | undefined }} ghost
   * @param {(w: { at: number, around: number, lean?: number } | null) => import("../../core/anatomy/edit.js").EditResult} add
   * @param {boolean} limb
   * @param {number} x
   * @param {number} y
   * @param {() => void} click what a click without a drag does
   * @param {boolean} [fresh] from the palette
   */
  startNew(kind, ghost, add, limb, x, y, click, fresh = true) {
    const view = this.view;
    const base = this.anatomyOf(this.block);
    view.setGhost(ghost.part, ghost.key);
    view.moveGhost(x, y);
    /** @type {{ anat: AnatomyGenes, slot: number } | null} */
    let result = null;
    /** Whether the part has flesh the mesher must make before it can be seen on the body, and has it. */
    let meshed = kind !== "app";
    let waiting = false;
    let over = false;
    const move = (/** @type {number} */ px, /** @type {number} */ py) => {
      const p = this.overCanvas(px, py) ? this.skinUnder(base, px, py) : null;
      over = !!p;
      if (!p) {
        view.moveGhost(px, py);
        if (result) {
          result = null;
          meshed = kind !== "app";
          this.preview(this.block);
        }
        return;
      }
      const r = add(this.seatFor(kind, limb, base, p));
      if (!r.ok) {
        view.moveGhost(px, py);
        this.say(r.reason);
        return;
      }
      const posed = kind === "app" && limb ? this.poseLimb(r.anat, r.slot, fresh) : { anat: r.anat, anatomy: this.anatomyOf(r.anat) };
      result = { anat: posed.anat, slot: r.slot };
      if (meshed) {
        view.moveGhost(null);
        this.preview(posed.anat, posed.anatomy);
        return;
      }
      // The limb's flesh is part of the skin: it stays in hand until the first skin that has it is ready, so it never
      // shows as a foot without a leg.
      view.moveGhost(px, py);
      if (waiting) return;
      waiting = true;
      void view.setAnatomy(posed.anatomy, "live").then(() => {
        waiting = false;
        if (this.drag !== drag) return;
        if (!over) {
          this.preview(this.block);
          return;
        }
        meshed = true;
        this.showingBlock = false;
        move(this.pointer.x, this.pointer.y);
      });
    };
    this.take({
      move,
      drop: (cancelled) => {
        view.setGhost(null);
        if (cancelled) return this.showBlock(true);
        if (!drag.moved) return click();
        if (!over || !result) return this.showBlock(true);
        this.commit(kind === "app" ? slideApart(this.shop, result.anat, result.slot) : result.anat);
        this.selectSlot(kind, result.slot);
      },
    }, x, y);
    const drag = this.drag;
  }

  /** Pick the part a slot holds, on the side the camera sees. @param {SlotKind} kind @param {number} slot */
  selectSlot(kind, slot) {
    const sides = (this.anatomy?.parts ?? []).filter((p) => (p.was ?? p.kind) === kind && p.slot === slot);
    const part = sides.sort((a, b) => this.view.depthOf(a.joints[0]) - this.view.depthOf(b.joints[0]))[0];
    this.select(part ? { kind, slot, side: part.side } : null);
  }

  /** A click on a tile: the part goes where its preset puts it. @param {Preset} preset */
  dropPreset(preset) {
    const r = applyEdit(this.block, { op: "add", preset: preset.key }, /** @type {EditSession} */ (this.session));
    if (!r.ok) {
      this.say(r.reason);
      this.showBlock(true);
      return false;
    }
    let anat = r.anat;
    if (preset.block === "app") {
      if (preset.category !== "tentacles" && preset.category !== "wings") anat = this.poseLimb(anat, r.slot, true).anat;
      anat = slideApart(this.shop, anat, r.slot);
    }
    if (!this.commit(anat)) return false;
    this.selectSlot(preset.block === "head" ? "mouth" : preset.block, r.slot);
    return true;
  }

  /**
   * A palette part alone, as it floats under the pointer: in this creature's paint, held by a limb's root or its middle,
   * with the key its mesh is kept under.
   * @param {Preset} preset
   * @param {boolean} end only its foot or hand
   */
  ghostOf(preset, end) {
    const paint = Object.fromEntries(Object.entries(A.paint).map(([k, i]) => [k, this.block[i]]));
    const key = `${end ? "end" : "part"}:${preset.key}:${Object.values(paint).map((v) => v.toFixed(3)).join(",")}`;
    const shown = torsoWith(preset, { paint });
    let anat = shown.anat;
    if (preset.category === "arms") anat = hangArm({ ...this.shop, session: leapSession(anat, null, { all: true }) }, anat, shown.slot);
    const an = this.anatomyOf(anat);
    if (end) return { part: endAlone(an, preset, shown.slot), key };
    const part = this.partOf({ kind: preset.block, slot: shown.slot, side: -1 }, an);
    return { part: part ? this.lone(an, { kind: preset.block, slot: shown.slot, side: -1 }, part) : null, key };
  }

  /**
   * Mesh the floating parts of the tiles on show ahead of a drag, one in an idle moment at a time, so a part is under the
   * pointer the moment it is picked up.
   * @param {{ preset: Preset, end: boolean }[]} list
   */
  warmGhosts(list) {
    const run = ++this.warmRun;
    const ids = [...new Set(list.map((i) => /** @type {string} */ (rigblockFor(i.preset.block, i.preset.genes))))];
    const next = () => {
      if (run !== this.warmRun || !this.open_) return;
      if (this.drag) return void setTimeout(next, 200);
      if (this.view.warmParts(ids)) return void setTimeout(next, 30);
      const item = list.shift();
      if (!item) return;
      const ghost = this.ghostOf(item.preset, item.end);
      if (ghost.part && !ghost.part.mouth && !this.view.hasGhost(ghost.key)) this.view.warmGhost(ghost.part.anatomy, ghost.key);
      setTimeout(next, 30);
    };
    setTimeout(next, 200);
  }

  // ---- Feet and hands ------------------------------------------------------------------------------------------------
  // A foot or a hand is dragged onto the end of a placed limb: near one it goes on at once, and let go there it stays.
  // Only the limb's end genes change (ends.js).

  /**
   * A limb's slot with an end's genes, or null when the limb cannot wear it (nothing authored draws the two together).
   * @param {EndPreset} end
   * @param {number} slot
   */
  withEnd(end, slot) {
    const r = applyEdit(this.block, { op: "setSlot", kind: "app", slot, values: end.genes }, /** @type {EditSession} */ (this.session));
    const t = A.app(slot);
    const wears = rigblockFor("app", /** @type {any} */ (Object.fromEntries(Object.entries(t).map(([k, i]) => [k, r.anat[i]]))));
    if (!r.ok || wears !== rigblockFor("app", PRESET[end.from].genes)) return null;
    // The foot it had was the player's shape and turn; the new one is as it comes.
    A.handles("app", slot).forEach((i) => (r.anat[i] = HANDLE_UNSET));
    A.turn("app", slot).forEach((i) => (r.anat[i] = 0));
    return plantLeg(this.shop, r.anat, slot, this.view.groundZ());
  }

  /** @param {EndPreset} end @param {number} x @param {number} y */
  startEnd(end, x, y) {
    const view = this.view;
    const ghost = this.ghostOf(PRESET[end.from], true);
    const base = /** @type {Anatomy} */ (this.anatomy);
    view.setGhost(ghost.part, ghost.key);
    view.moveGhost(x, y);
    let slot = -1;
    /** @type {{ anat: AnatomyGenes, anatomy: Anatomy } | null} */
    let result = null;
    this.take({
      move: (px, py) => {
        const near = this.overCanvas(px, py) ? this.limbEndNear(base, px, py) : -1;
        view.moveGhost(near >= 0 && (near !== slot || result) ? null : px, py);
        if (near === slot) return;
        slot = near;
        result = near >= 0 ? this.withEnd(end, near) : null;
        if (result) this.preview(result.anat, result.anatomy);
        else {
          view.moveGhost(px, py);
          this.preview(this.block);
          if (near >= 0) this.say("That limb cannot carry it");
        }
      },
      drop: (cancelled) => {
        view.setGhost(null);
        if (cancelled) return this.showBlock(true);
        const picked = this.selected && slotKind(this.selected) === "app" ? this.selected.slot : -1;
        if (!this.wasMoved(x, y)) this.dropEnd(end, picked);
        else if (result) {
          this.commit(result.anat);
          this.selectSlot("app", slot);
        } else this.showBlock(true);
      },
    }, x, y);
  }

  /** Whether the pointer has left the place a press began. @param {number} x @param {number} y */
  wasMoved(x, y) {
    return Math.hypot(this.pointer.x - x, this.pointer.y - y) > CLICK;
  }

  /** Put a foot or hand on a limb. @param {EndPreset} end @param {number} slot */
  dropEnd(end, slot) {
    const r = slot >= 0 ? this.withEnd(end, slot) : null;
    if (!r) {
      this.say(slot < 0 ? "Drag it onto the end of a limb" : "That limb cannot carry it");
      return false;
    }
    this.commit(r.anat);
    this.selectSlot("app", slot);
    return true;
  }

  /** The slot of the limb whose end is nearest a point of the window, within reach, or -1. @param {Anatomy} an @param {number} x @param {number} y */
  limbEndNear(an, x, y) {
    const r = this.canvas.getBoundingClientRect();
    let best = -1;
    let low = END_REACH;
    for (const part of an.parts) {
      if (part.kind !== "app" || part.chain) continue;
      const q = this.view.project(part.joints[part.joints.length - 1]);
      const d = Math.hypot(r.left + q.x - x, r.top + q.y - y);
      if (!q.visible || d >= low) continue;
      low = d;
      best = part.slot;
    }
    return best;
  }

  // ---- Placed parts --------------------------------------------------------------------------------------------------

  /**
   * Move a placed part over the skin. It keeps to the pointer as it was grabbed, so it never jumps to it; away from the body
   * it comes off in hand, and let go there it is gone.
   * @param {Owner} o
   * @param {number} x
   * @param {number} y
   */
  startMove(o, x, y) {
    const view = this.view;
    const session = /** @type {EditSession} */ (this.session);
    const kind = slotKind(o);
    const base = this.anatomyOf(this.block);
    const part = this.partOf(o, base);
    if (!part) return;
    const limb = kind === "app" && !part.chain && !part.was;
    const leg = limb && isLeg(part) && limbLowest(base, part) - view.groundZ() < 0.05 * base.length;
    const grown = kind === "mouth" && o.slot === faceMouthSlot(this.block) ? this.faceSizeGain(base, o.slot) : 0;
    const root = kind === "app" ? part.joints[0] : kind === "mouth" ? (view.mouthSpan(o.slot)?.[0] ?? part.joints[0]) : part.frame.origin;
    const r = this.canvas.getBoundingClientRect();
    const q = view.project(root);
    const grab = { x: x - (r.left + q.x), y: y - (r.top + q.y) };
    /** @type {AnatomyGenes | null} */
    let result = null;
    let off = false;
    this.take({
      move: (px, py) => {
        const p = this.overCanvas(px, py) ? this.skinUnder(base, px - grab.x, py - grab.y) : null;
        if (!p) {
          if (!off) {
            off = true;
            view.setGhost(this.lone(base, o, part));
            this.preview(applyEdit(this.block, { op: "remove", kind, slot: o.slot }, session).anat);
          }
          result = null;
          view.moveGhost(px, py);
          return;
        }
        if (off) {
          off = false;
          view.moveGhost(null);
        }
        /** @type {Record<string, number>} */
        const values = { ...this.seatFor(kind, limb, base, p) };
        if (kind === "mouth") {
          values.seated = 1;
          if (grown) values.size = clamp01(this.block[A.mouth(o.slot).size] + grown);
        }
        const moved = applyEdit(this.block, { op: "setSlot", kind, slot: o.slot, values }, session).anat;
        const next = leg ? this.poseLimb(moved, o.slot, false) : limb ? clearLimb(this.shop, moved, o.slot) : { anat: moved, anatomy: this.anatomyOf(moved) };
        result = next.anat;
        this.preview(next.anat, next.anatomy);
      },
      drop: (cancelled) => {
        view.setGhost(null);
        if (cancelled || (!result && !off)) {
          if (!this.showingBlock) this.showBlock(true);
          return;
        }
        if (result) return void this.commit(result);
        this.remove(o);
      },
    }, x, y);
  }

  /** How much larger (in its `size` gene) the face's mouth must be to stay as big once it is seated like any other. @param {Anatomy} base @param {number} slot */
  faceSizeGain(base, slot) {
    const face = mouthSeats(base).find((m) => m.m.slot === slot);
    const part = this.partOf({ kind: "mouth", slot, side: 0 }, base);
    if (!face || !part) return 0;
    const seat = mouthSeatAt(base, part.joints[1]);
    const r = applyEdit(this.block, { op: "setSlot", kind: "mouth", slot, values: { ...seat, seated: 1 } }, /** @type {EditSession} */ (this.session));
    const seated = mouthSeats(this.anatomyOf(r.anat)).find((m) => m.m.slot === slot);
    return seated ? Math.log2(face.s / seated.s) / 2 : 0;
  }

  /** Take a part off. @param {Owner} o */
  remove(o) {
    if (o.kind === "torso") return;
    const r = applyEdit(this.block, { op: "remove", kind: slotKind(o), slot: o.slot }, /** @type {EditSession} */ (this.session));
    if (!r.ok) {
      this.say(r.reason);
      this.showBlock(true);
      return;
    }
    this.select(null);
    this.commit(r.anat);
  }

  // ---- Handles -------------------------------------------------------------------------------------------------------

  /** @param {PartHandle} h @param {number} x @param {number} y */
  startHandle(h, x, y) {
    if (h.name.startsWith("arrow:")) this.startArrow(h.name === "arrow:nose" ? "nose" : "tail", x, y);
    else if (h.name === "root") this.startMove(h.owner, x, y);
    else if (h.name.startsWith("joint")) this.startJoint(h.owner, Number(h.name.slice(5)), x, y);
    else if (h.name.startsWith("shape:")) this.startShape(h, x, y);
    else if (h.name === "aim") this.startAim(h, x, y);
    else if (h.name === "spin" || h.name.startsWith("turn:")) this.startSpin(h, x, y);
    else this.startScale(h, x, y);
    if (this.drag) this.view.handles.held = h.key;
  }

  /**
   * A drag that tries an edit at every move and keeps the last: one step of the history.
   * @param {number} x
   * @param {number} y
   * @param {(px: number, py: number) => Edit | null} edit what the pointer makes of it, or null to stay as it is
   * @param {(block: AnatomyGenes) => number} [size] how big the part is in a block, log2 of its size before (`Drag.size`)
   */
  startEdit(x, y, edit, size) {
    /** @type {AnatomyGenes | null} */
    let result = null;
    this.take({
      size: size && (() => size(result ?? this.block)),
      move: (px, py) => {
        const e = edit(px, py);
        if (!e) return;
        const r = applyEdit(this.block, e, /** @type {EditSession} */ (this.session));
        if (!r.ok) return this.say(r.reason);
        result = r.anat;
        this.preview(r.anat);
      },
      drop: (cancelled) => {
        if (result && !cancelled) this.commit(result);
        else if (!this.showingBlock) this.showBlock(true);
      },
    }, x, y);
  }

  /** How a part stands, for turning it. @param {Owner} o */
  pivot(o) {
    const part = this.partOf(o);
    return part ? { part, p: pivotOf(part, o.kind === "end", this.turnOf(o), o.kind === "mouth" ? this.view.mouthSpan(o.slot) : null) } : null;
  }

  /**
   * The edit that turns a part from how it stood by an angle about an axis (the creature's space).
   * @param {Owner} o
   * @param {Part} part
   * @param {import("./part-handles.js").Pivot} p
   * @param {Vec3} axis unit
   * @param {number} angle
   * @returns {Edit | null}
   */
  turnEdit(o, part, p, axis, angle) {
    const a = ofFrame(p.seat, axis);
    // The turn is kept as the left part's; the right one is its mirror image.
    const left = /** @type {Vec3} */ (part.side < 0 ? [-a[0], a[1], -a[2]] : a);
    const k = /** @type {"app" | "eye" | "mouth"} */ (slotKind(o));
    const turn = turnBy(readTurn(this.block, k, o.slot), V.normalize(left), angle);
    // An eye or a mouth never turns into the flesh it sits on.
    if (o.kind === "eye" || o.kind === "mouth") {
      const w = V.length(turn);
      const ahead = w < 1e-6 ? 1 : V.rotate([1, 0, 0], V.scale(turn, 1 / w), w)[0];
      if (ahead < Math.cos(AIM_MOST[o.kind])) return null;
    }
    return { op: "turn", kind: k, slot: o.slot, turn: V.length(turn) < DETENT ? null : turn };
  }

  /** The ring: the part goes round with the pointer. @param {PartHandle} h @param {number} x @param {number} y */
  startSpin(h, x, y) {
    const got = this.pivot(h.owner);
    if (!got?.p || !h.dir) return;
    const { part, p } = got;
    const axis = h.dir;
    const frame = this.view.creatureFrame();
    const u = V.perpendicular(axis, [0, 0, 1]);
    const w = V.cross(axis, u);
    const r = this.canvas.getBoundingClientRect();
    const c = this.view.project(p.at);
    const centre = { x: r.left + c.x, y: r.top + c.y };
    const first = this.view.rayInCreature(x, y, frame);
    const faceOn = V.dot(first.dir, axis);
    /** Where the pointer is round the ring, radians. @param {number} px @param {number} py @returns {number | null} */
    const angleAt = (px, py) => {
      // Seen near edge on, the ring is a line: along it the pointer turns the part as a wheel's rim turns.
      if (Math.abs(faceOn) < 0.22) {
        const at = this.view.project(V.addScaled(p.at, V.normalize(V.cross(axis, first.dir)), h.size));
        const dx = at.x - c.x;
        const dy = at.y - c.y;
        const l = Math.hypot(dx, dy) || 1;
        return (((px - x) * dx + (py - y) * dy) / l / l) * Math.sign(faceOn || 1);
      }
      if (Math.hypot(px - centre.x, py - centre.y) < 6) return null;
      const ray = this.view.rayInCreature(px, py, frame);
      const hit = rayPlane(ray.origin, ray.dir, p.at, axis);
      if (!hit) return null;
      const d = V.sub(hit, p.at);
      return Math.atan2(V.dot(d, w), V.dot(d, u));
    };
    const a0 = angleAt(x, y) ?? 0;
    this.startEdit(x, y, (px, py) => {
      const a = angleAt(px, py);
      return a === null ? null : this.turnEdit(h.owner, part, p, axis, a - a0);
    });
  }

  /** The ball on a stalk: the part points where the ball is led, about the middle it stands on. @param {PartHandle} h @param {number} x @param {number} y */
  startAim(h, x, y) {
    const got = this.pivot(h.owner);
    if (!got?.p) return;
    const { part, p } = got;
    const frame = this.view.creatureFrame();
    const arm = V.sub(h.at, p.at);
    const R = V.length(arm);
    const first = this.view.rayInCreature(x, y, frame);
    // On the near half of the ball's sphere, or the far one, as it was grabbed.
    const near = V.dot(arm, first.dir) <= 0 ? -1 : 1;
    const wayTo = (/** @type {number} */ px, /** @type {number} */ py) => {
      const { origin, dir } = this.view.rayInCreature(px, py, frame);
      const to = V.sub(p.at, origin);
      const along = V.dot(to, dir);
      const out = V.sub(V.scale(dir, along), to);
      const d2 = V.dot(out, out);
      return V.normalize(d2 >= R * R ? out : V.addScaled(out, dir, near * Math.sqrt(R * R - d2)));
    };
    const from = wayTo(x, y);
    this.startEdit(x, y, (px, py) => {
      const to = wayTo(px, py);
      const axis = V.cross(from, to);
      const s = V.length(axis);
      return s < 1e-6 ? null : this.turnEdit(h.owner, part, p, V.scale(axis, 1 / s), Math.atan2(s, V.dot(from, to)));
    });
  }

  /** The two cones back to back: drawn out, an eye or a mouth grows, a limb thickens. @param {PartHandle} h @param {number} x @param {number} y */
  startScale(h, x, y) {
    const part = this.partOf(h.owner);
    if (!part) return;
    const r = this.canvas.getBoundingClientRect();
    const thick = h.name === "thick";
    const pivot = thick ? V.addScaled(h.at, /** @type {Vec3} */ (h.dir), -2.2 * part.rootRadius) : /** @type {Vec3} */ (this.pivot(h.owner)?.p?.at ?? part.joints[0]);
    const c = this.view.project(pivot);
    const from = (/** @type {number} */ px, /** @type {number} */ py) => Math.max(8, Math.hypot(px - r.left - c.x, py - r.top - c.y));
    const d0 = from(x, y);
    const kind = slotKind(h.owner);
    const gene = thick ? "girth" : "size";
    const at = A.slot(kind, h.owner.slot)[gene];
    const v0 = this.block[at];
    const doubling = thick ? 1.4 : 2;
    // A size gene doubles a part over half its range (`mouthSize` in build.js), so the part keeps to the pointer.
    this.startEdit(x, y, (px, py) => ({ op: "setSlot", kind, slot: h.owner.slot, values: { [gene]: clamp01(v0 + Math.log2(from(px, py) / d0) / doubling) } }), (b) => (b[at] - v0) * doubling);
  }

  /** A cone: the part's shape is drawn out along the cone's way. @param {PartHandle} h @param {number} x @param {number} y */
  startShape(h, x, y) {
    const s = this.shapesOf(h.owner).find((q) => `shape:${q.name}` === h.name);
    if (!s) return;
    const a = this.view.project(s.from);
    const b = this.view.project(s.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy);
    // At least so many pixels from one end to the other, so a small part is not a hair trigger.
    const run = Math.max(l, 70);
    const k = /** @type {"app" | "eye" | "mouth"} */ (slotKind(h.owner));
    if (l < 2) return;
    let drawn = 0;
    this.startEdit(x, y, (px, py) => {
      const value = clamp01(s.value + ((px - x) * dx + (py - y) * dy) / l / run);
      drawn = value - s.value;
      return { op: "handles", kind: k, slot: h.owner.slot, values: { [s.index]: value } };
    }, () => drawn);
  }

  /** Put a cone back to its part's default shape (a double click). @param {PartHandle} h */
  resetShape(h) {
    const s = this.shapesOf(h.owner).find((q) => `shape:${q.name}` === h.name);
    if (!s) return;
    const r = applyEdit(this.block, { op: "handles", kind: /** @type {"app" | "eye" | "mouth"} */ (slotKind(h.owner)), slot: h.owner.slot, values: { [s.index]: HANDLE_UNSET } }, /** @type {EditSession} */ (this.session));
    if (r.ok) this.commit(r.anat);
  }

  /**
   * A joint's ball: the knee goes anywhere, its bones stretching to it; the end leads the limb as a chain about its root,
   * folding within its reach and drawn out beyond it. A foot stops on the stone, and settles onto it when near.
   * @param {Owner} o
   * @param {number} which
   * @param {number} x
   * @param {number} y
   */
  startJoint(o, which, x, y) {
    const anatomy = this.anatomyOf(this.block);
    const part = this.partOf(o, anatomy);
    if (!part || this.locked) return;
    const balls = limbShapeJoints(part).map((j) => part.joints[j]);
    const handles = limbHandles(part);
    const at = balls[handles[which]];
    const { right, up } = this.view.screenAxes();
    const normal = V.normalize(V.cross(right, up));
    const frame = this.view.creatureFrame();
    const first = this.view.rayInCreature(x, y, frame);
    const grab = V.sub(at, rayPlane(first.origin, first.dir, at, normal) ?? at);
    const stands = which === handles.length - 1 && isLeg(part);
    const long = (/** @type {typeof part | null | undefined} */ p) => (p ? p.joints.reduce((sum, j, i) => sum + (i ? V.distance(j, p.joints[i - 1]) : 0), 0) : 0);
    const long0 = long(part);
    const sole = this.view.groundZ() + (stands ? at[2] - limbLowest(anatomy, part) : 0);
    /** @type {AnatomyGenes | null} */
    let result = null;
    this.take({
      size: () => Math.log2((long(this.partOf(o)) || long0) / long0),
      move: (px, py) => {
        const ray = this.view.rayInCreature(px, py, frame);
        const hit = rayPlane(ray.origin, ray.dir, at, normal);
        if (!hit) return;
        const target = V.add(hit, grab);
        if (stands && target[2] < sole + 0.035 * anatomy.scale) target[2] = sole;
        const r = shapeLimb({
          anatomy, part, balls, handles, which, target, pushes: 2,
          build: (/** @type {AnatomyGenes} */ a) => this.anatomyOf(a),
          write: (points) => {
            const w = applyEdit(this.block, { op: "shape", slot: o.slot, points }, /** @type {EditSession} */ (this.session));
            return w.ok ? w.anat : null;
          },
        });
        if (!r) return;
        result = r.anat;
        this.preview(r.anat, r.anatomy);
      },
      drop: (cancelled) => {
        if (result && !cancelled) this.commit(result);
        else if (!this.showingBlock) this.showBlock(true);
      },
    }, x, y);
  }

  // ---- The spine and the body ----------------------------------------------------------------------------------------

  /**
   * What a spine drag keeps from its start: the chain and its vertebrae as they stand (in the creature's side plane, x and
   * z), where the creature stood, and the feet that stand on the stone. Null if the pointer's ray runs along the side plane
   * (the creature seen end on), where no drag in that plane can be read.
   * @param {number} x
   * @param {number} y
   */
  spineStart(x, y) {
    const an = /** @type {Anatomy} */ (this.anatomy);
    const frame = this.view.creatureFrame();
    const pointer = this.sidePoint(x, y, frame);
    if (!pointer) {
      this.say("Turn it to its side to shape the spine");
      return null;
    }
    const ground = this.view.groundZ();
    const chain = readChain(this.block);
    return {
      an,
      chain,
      gap: chain.spacing * an.scale,
      pts: an.vertebrae.points.map((p) => /** @type {[number, number]} */ ([p[0], p[2]])),
      pointer,
      frame,
      place: this.placeNow(),
      feet: footingsOf(an, ground, (p) => this.view.toScene(p)),
      /** The last body the drag made, and where it stands. @type {{ anat: AnatomyGenes, place: [number, number, number] } | null} */
      result: null,
    };
  }

  /** Where the pointer meets the body's side plane, in the creature's space (x, z), or null along it. @param {number} x @param {number} y @param {import("three").Matrix4} frame @returns {[number, number] | null} */
  sidePoint(x, y, frame) {
    const ray = this.view.rayInCreature(x, y, frame);
    if (Math.abs(ray.dir[1]) < 0.05) return null;
    const t = -ray.origin[1] / ray.dir[1];
    return [ray.origin[0] + ray.dir[0] * t, ray.origin[2] + ray.dir[2] * t];
  }

  /**
   * Dragging a vertebra shapes the spine as Spore's does: the vertebra stays under the pointer and draws the rest of the
   * spine along with it on both sides, less the farther along it is (`dragChain`). The spine never changes length, and standing feet stay where they stand.
   * @param {number} k
   * @param {number} x
   * @param {number} y
   */
  startVertebra(k, x, y) {
    const s = this.spineStart(x, y);
    if (!s) return;
    const f0 = vertebraFrame(s.pts, k);
    const g = [s.pointer[0] - s.pts[k][0], s.pointer[1] - s.pts[k][1]];
    // Where on the vertebra it was grabbed, in its own frame: the plate sits on the spine's back, so as the spine turns the
    // grabbed point turns with it and stays under the pointer.
    const hold = [g[0] * f0.t[0] + g[1] * f0.t[1], g[0] * f0.up[0] + g[1] * f0.up[1]];
    let pts = s.pts;
    let from = s.pointer;
    this.bending = true;
    this.view.setHoverVertebra(k);
    this.take({
      move: (px, py) => {
        const to = this.sidePoint(px, py, s.frame);
        if (!to) return;
        // Along the pointer's path in short steps, so the shape depends on where the pointer went, not on the frame rate.
        const steps = Math.min(60, Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (SPINE_STEP * s.gap))));
        for (let i = 1; i <= steps; i++) {
          const p = [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps];
          const f = vertebraFrame(pts, k);
          pts = dragChain(pts, k, [p[0] - hold[0] * f.t[0] - hold[1] * f.up[0], p[1] - hold[0] * f.t[1] - hold[1] * f.up[1]], s.gap);
        }
        from = to;
        this.showChain(s, { ...s.chain, dirs: dirsOf(pts) }, null, k, pts[k]);
      },
      drop: (cancelled) => {
        this.bending = false;
        this.view.setHoverVertebra(-1);
        this.endSpine(s, cancelled);
      },
    }, x, y);
  }

  /**
   * Dragging an end's arrow lengthens or shortens the spine there, the body already there staying as it is (`drawEnd`):
   * drawn out, the end gains vertebrae the end one's size, curving to the pointer; drawn in, it loses them and the vertebra left at the end keeps its size, so a short
   * body stays round. Every part stays on its vertebra.
   * @param {"nose" | "tail"} end
   * @param {number} x
   * @param {number} y
   */
  startArrow(end, x, y) {
    const s = this.spineStart(x, y);
    if (!s) return;
    const nose = end === "nose";
    const n0 = s.pts.length;
    const tip = s.pts[nose ? 0 : n0 - 1];
    const grab = [s.pointer[0] - tip[0], s.pointer[1] - tip[1]];
    this.take({
      end,
      size: () => Math.log2(/** @type {Anatomy} */ (this.anatomy).length / s.an.length),
      move: (px, py) => {
        const to = this.sidePoint(px, py, s.frame);
        if (!to) return;
        const target = /** @type {[number, number]} */ ([to[0] - grab[0], to[1] - grab[1]]);
        const pts = drawEnd(s.pts, end, target, s.gap);
        const chain = resizeBody(this.block, end, pts.length);
        // The end that stayed holds the body where it stood.
        const k = nose ? pts.length - 1 : 0;
        this.showChain(s, { ...chain, dirs: dirsOf(pts) }, end, k, pts[k]);
      },
      drop: (cancelled) => this.endSpine(s, cancelled),
    }, x, y);
  }

  /**
   * Show a spine a drag has shaped: the body held so the vertebra the drag leads stands where the drag put it, and its
   * standing feet kept on their spots.
   * @param {NonNullable<ReturnType<CreatureEditor["spineStart"]>>} s
   * @param {import("../../core/anatomy/spine.js").Chain} chain
   * @param {"nose" | "tail" | null} end the end that grew or shrank, if any (its parts stay on their vertebrae)
   * @param {number} k the vertebra that leads
   * @param {[number, number]} want where it should stand, in the creature's side plane as the drag began
   */
  showChain(s, chain, end, k, want) {
    const r = applyEdit(this.block, end ? { op: "spine", chain, end } : { op: "spine", chain }, /** @type {EditSession} */ (this.session));
    if (!r.ok) return;
    let next = { anat: r.anat, anatomy: this.anatomyOf(r.anat) };
    const at = next.anatomy.vertebrae.points[k];
    const scale = this.view.scale;
    const dx = (want[0] - at[0]) * scale;
    const dz = (want[1] - at[2]) * scale;
    const [x0, y0, lift0] = s.place;
    /** @type {[number, number, number]} */
    const place = [x0 + dx, y0, lift0 + dz];
    if (s.feet.length) {
      const ground = this.view.groundZ(place[2]);
      next = keepFeet(this.shop, next.anat, next.anatomy, s.feet, (p) => {
        const q = this.view.fromScene(p, place);
        return [q[0], q[1], Math.max(q[2], ground)];
      });
    }
    s.result = { anat: next.anat, place };
    this.view.offsetOnShow(next.anatomy, place[0], place[1], place[2], true);
    this.preview(next.anat, next.anatomy);
  }

  /** @param {NonNullable<ReturnType<CreatureEditor["spineStart"]>>} s @param {boolean} cancelled */
  endSpine(s, cancelled) {
    if (s.result && !cancelled) {
      this.view.nextOffset = [...s.result.place, true];
      if (this.commit(s.result.anat, { before: s.place, after: s.result.place })) return;
    } else if (this.showingBlock) return;
    // Put back where it stood when the drag began.
    this.view.nextOffset = [...s.place, true];
    this.showBlock(true);
  }

  /** The body itself in hand: along the dais when it stands on feet, anywhere in the screen's plane when it floats. @param {number} x @param {number} y */
  startBody(x, y) {
    const v = this.view;
    const an = /** @type {Anatomy} */ (this.anatomy);
    const feet = an.parts.some(isLeg);
    const offset = v.offset.clone();
    const lift = v.liftTarget;
    const at = (/** @type {number} */ px, /** @type {number} */ py) => (feet ? v.groundPoint(px, py) : v.cameraPlanePoint(px, py));
    const from = at(x, y);
    const lowest = feet ? lift : v.restHeight();
    this.take({
      move: (px, py) => {
        const q = at(px, py);
        if (!q || !from) return;
        if (feet) v.moveCreature(offset.x + (q.x - from.x), offset.y + (q.z - from.z));
        else v.floatCreature(offset.x + (q.x - from.x), lift + (q.y - from.y), offset.y + (q.z - from.z), lowest);
      },
      drop: (cancelled) => {
        if (cancelled) v.floatCreature(offset.x, lift, offset.y, -Infinity);
      },
    }, x, y);
  }

  /**
   * The wheel over the creature shapes it, as in Spore: a part grows, a limb thickens, the vertebra under the pointer swells
   * (with Shift it deepens); elsewhere the camera comes nearer.
   * @param {WheelEvent} e
   */
  wheel(e) {
    if (!this.open_ || this.mode !== "build" || !this.anatomy) return;
    if (this.drag) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const v = this.view;
    const r = this.canvas.getBoundingClientRect();
    const handle = /** @type {PartHandle | null} */ (v.handles.pick(e.clientX - r.left, e.clientY - r.top));
    const owner = handle?.owner ?? v.partAt(e.clientX, e.clientY);
    if (!owner) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.swell(owner, -e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1), e.shiftKey, e.clientX, e.clientY);
  }

  /**
   * @param {Owner} o
   * @param {number} px pixels of scroll, up positive
   * @param {boolean} deeper the vertebra's depth rather than its width
   * @param {number} x
   * @param {number} y
   */
  swell(o, px, deeper, x, y) {
    const base = this.pending ?? this.block;
    const session = /** @type {EditSession} */ (this.session);
    let out = base;
    const most = (/** @type {number} */ v, /** @type {number} */ m) => Math.max(-m, Math.min(m, v));
    if (o.kind === "torso") {
      if (this.locked) return this.say("Between leaps a body keeps its parent's shape");
      const an = this.anatomyOf(this.block);
      const ray = this.view.rayInCreature(x, y);
      const p = bodySurfaceOnRay(an, ray.origin, ray.dir) ?? bodyPointNearRay(an, ray.origin, ray.dir);
      const plate = this.view.vertebraAt(x, y);
      if (!p && plate < 0) return;
      const at = plate >= 0 ? plate : vertebraNear(an, /** @type {Vec3} */ (p)).vertebra;
      const c = readChain(base);
      const widths = c.widths.slice();
      const depthExps = c.depthExps.slice();
      for (const [k, w] of [[at, 1], [at - 1, WHEEL.neighbour], [at + 1, WHEEL.neighbour], [at - 2, WHEEL.next], [at + 2, WHEEL.next]]) {
        if (k < 0 || k >= c.count) continue;
        if (deeper) depthExps[k] = most(depthExps[k] + px * WHEEL.depth * w, DEPTH_EXP_MAX);
        else widths[k] = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, widths[k] * Math.exp(most(px * WHEEL.width, WHEEL.most) * w)));
      }
      out = applyEdit(base, { op: "spine", chain: { ...c, widths, depthExps } }, session).anat;
      this.linger(o);
      this.view.setHoverVertebra(at);
    } else {
      const kind = slotKind(o);
      const gene = this.partOf(o)?.was ? (kind === "detail" ? "size" : "length") : kind === "app" ? "girth" : "size";
      const i = A.slot(kind, o.slot)[gene];
      out = applyEdit(base, { op: "setSlot", kind, slot: o.slot, values: { [gene]: clamp01(base[i] + most(px * WHEEL.size, WHEEL.sizeMost)) } }, session).anat;
      this.linger(o);
    }
    if (out.some((v, i) => v !== base[i])) {
      if (!this.pending) {
        this.scrolled = 0;
        this.sounds?.click();
      }
      this.scrolled += px * WHEEL.width;
      this.sounds?.stretch(this.scrolled);
    }
    this.pending = out;
    this.preview(out);
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => this.flushWheel(), 400);
  }

  /** A run of the wheel is one step, made when it rests or something else begins. */
  flushWheel() {
    clearTimeout(this.wheelTimer);
    const p = this.pending;
    this.pending = null;
    if (p) this.commit(p);
  }

  // ---- The block, its history, and what is on show ---------------------------------------------------------------------

  /**
   * Make an edit permanent: one step of the history. Refused (false, the body springs back) when it leaves legs that cannot
   * stand together even with their lengths mended.
   * @param {AnatomyGenes} anat
   * @param {{ before: [number, number, number], after: [number, number, number] } | null} [place] where the creature stood
   *   before the edit and stands after it, when the edit moved it (a spine drag)
   * @returns {boolean}
   */
  commit(anat, place = null) {
    const session = /** @type {EditSession} */ (this.session);
    if (!this.locked) anat = clearGrown(this.shop, this.block, anat);
    const room = standRoom(this.anatomyOf(anat));
    if (room < MIN_STAND_ROOM && room < standRoom(this.anatomyOf(this.block)) - 1e-6) {
      const mended = this.locked ? { anat, fitted: false } : fitStance(anat, session, MIN_STAND_ROOM);
      if (!mended.fitted) {
        this.say("Those legs could not stand together");
        this.showBlock(true);
        return false;
      }
      anat = mended.anat;
    }
    const h = /** @type {History} */ (this.history);
    // Where the creature stood before, if not yet noted, so an undo can put it back.
    if (!h.place) h.placeNow(place?.before ?? this.placeNow());
    h.push(anat, place?.after ?? null);
    // What a drag has just shown is on show already: the skin is carried on from it.
    this.showBlock(!this.showingBlock);
    this.view.reframeIfOutgrown();
    return true;
  }

  /** Where the creature stands now: its offset (x, z) and its height. @returns {[number, number, number]} */
  placeNow() {
    return [this.view.offset.x, this.view.offset.y, this.view.liftTarget];
  }

  /**
   * Show the committed body (cancelling a preview), finely meshed.
   * @param {boolean} [live] whether it follows from what is on show (a drag let go), so the skin is carried onto it at once;
   *   otherwise (an undo, a new part) the body changes when its skin is ready, all together
   */
  showBlock(live = false) {
    this.showingBlock = true;
    const an = this.anatomyOf(this.block);
    this.anatomy = an;
    void this.view.setAnatomy(an, "refine", { live, end: this.grown });
    this.grown = null;
    this.refresh();
  }

  /**
   * Show a body that is not committed (a drag in hand).
   * @param {AnatomyGenes} anat
   * @param {Anatomy} [built] the body it makes, when already built
   */
  preview(anat, built = this.anatomyOf(anat)) {
    this.showingBlock = false;
    this.anatomy = built;
    this.grown = this.drag?.end ?? null;
    void this.view.setAnatomy(built, "live", { live: true, end: this.grown });
    this.renderStats();
  }

  undo() {
    this.step((h) => h.canUndo && !!h.undo());
  }

  redo() {
    this.step((h) => h.canRedo && !!h.redo());
  }

  /** @param {(h: History) => boolean} go */
  step(go) {
    if (this.drag) return;
    this.flushWheel();
    const h = this.history;
    if (!h || !go(h)) return;
    // Stood where it stood with that block, if that was noted.
    if (h.place) this.view.nextOffset = [...h.place, true];
    this.showBlock();
    if (this.mode === "paint") this.renderPaint();
  }

  /** Redraw everything that follows from the committed body. */
  refresh() {
    const h = /** @type {History} */ (this.history);
    this.undoButton.disabled = !h.canUndo;
    this.redoButton.disabled = !h.canRedo;
    this.renderStats();
    for (const k of /** @type {const} */ (["selected", "peek"])) {
      const o = this[k];
      if (o && o.kind !== "torso" && this.block[A.slot(slotKind(o), o.slot).present] < 0.5) this[k] = null;
    }
  }

  /** @param {Anatomy} an @returns {Record<string, number>} */
  statValues(an) {
    const p = physiologyOf(an, this.medium);
    // Per body scale, so a longer trunk alone neither speeds a creature up nor slows it down on the badges.
    const L = an.scale;
    return {
      speed: (this.medium === "water" ? p.swimSpeed : p.walkSpeed) / L,
      agility: p.turnRate,
      bite: p.biteForce / Math.max(1e-9, p.mass * 9.81),
      sight: p.sight / L,
      defence: p.defence,
      grip: p.grip,
      herbivore: p.diet.plant,
      carnivore: p.diet.meat,
      filter: p.diet.plankton,
    };
  }

  renderStats() {
    if (this.anatomy) this.badges.show(this.statValues(this.anatomy), this.startStats);
  }

  // ---- Test drive ----------------------------------------------------------------------------------------------------

  /**
   * Test drive, in this window as in Spore: the panels give way to a field, and the body is walked about it (W and S, A and
   * D, Space; Escape or Build to come back). Nothing is changed in the body.
   */
  startDrive() {
    if (!this.history || !this.anatomy) return;
    this.select(null);
    this.hideTip();
    this.root.classList.add("ce-driving");
    this.fitView();
    this.setDriveMedium(this.driveMedium);
    if (!this.view.driving) {
      this.setMode("build");
      return;
    }
    // The button that was pressed must not take the space bar (a bite) as a click.
    /** @type {HTMLElement | null} */ (document.activeElement)?.blur?.();
  }

  /** Walk a field or swim open water, the same body. @param {"land" | "water"} medium */
  setDriveMedium(medium) {
    this.driveMedium = medium;
    for (const [k, b] of Object.entries(this.mediumButtons)) b.setAttribute("aria-pressed", String(k === medium));
    if (this.mode !== "drive") return;
    this.view.stopDrive();
    this.view.startDrive(medium);
    const keys = (/** @type {string} */ k, /** @type {string} */ what) => `<span>${k.split(" ").map((c) => `<kbd>${c}</kbd>`).join("")} ${what}</span>`;
    this.driveHint.innerHTML = [keys("W S", medium === "water" ? "swim" : "walk"), keys("A D", "turn"), medium === "water" ? keys("Q E", "sink, rise") : "", keys("Space", "bite"), keys("C", "call"), keys("F", "eat"), keys("R", "rear up")].join("");
  }

  /** Back from the test drive to the dais, the body as it was. */
  endDrive() {
    this.root.classList.remove("ce-driving");
    this.view.stopDrive();
    this.mode = "build";
    this.fitView();
    this.showBlock();
    this.view.frame();
  }

  // ---- Keys ----------------------------------------------------------------------------------------------------------

  /** @param {KeyboardEvent} e */
  key(e) {
    if (!this.open_) return;
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (target === this.nameInput) {
      if (e.key === "Enter" || e.key === "Escape") target.blur();
      return;
    }
    const k = e.key.toLowerCase();
    if (this.mode === "drive") {
      // The drive's keys belong to the view; the editor's shortcuts wait.
      if (k === "escape") this.setMode("build");
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const take = (/** @type {() => void} */ f) => {
      e.preventDefault();
      f();
    };
    if (mod && k === "z") take(() => (e.shiftKey ? this.redo() : this.undo()));
    else if (mod && k === "y") take(() => this.redo());
    else if (mod) return;
    else if (k === "delete" || k === "backspace") {
      if (this.selected && !this.drag) take(() => this.remove(/** @type {Owner} */ (this.selected)));
    } else if (k === "escape") {
      if (this.drag) this.endDrag(true);
      else this.select(null);
    } else if (k === "arrowup" || k === "arrowdown") {
      // As the wheel does, for the part picked or under the pointer (Spore's up and down keys).
      const o = this.peek ?? this.selected;
      if (o && !this.drag && target?.tagName !== "BUTTON") take(() => this.swell(o, k === "arrowup" ? 60 : -60, e.shiftKey, this.pointer.x, this.pointer.y));
    } else if (k === "tab" && target?.tagName !== "BUTTON" && this.selected) take(() => (this.axes = !this.axes));
    else if (k === "enter" && target?.tagName !== "BUTTON") this.finish();
    else if (k === "f") this.view.frame();
    else if (k === "1") this.setMode("build");
    else if (k === "2") this.setMode("paint");
    else if (k === "3") this.setMode("drive");
  }
}

// ---- Small helpers ---------------------------------------------------------------------------------------------------

/** @param {[number, number]} a @returns {[number, number]} */
const norm2 = (a) => {
  const l = Math.hypot(a[0], a[1]);
  return l > 1e-12 ? [a[0] / l, a[1] / l] : [1, 0];
};

/**
 * A vertebra's frame in the side plane: `t` along the spine towards the tail, `up` its back (square to it).
 * @param {readonly [number, number][]} pts
 * @param {number} k
 */
function vertebraFrame(pts, k) {
  const a = pts[Math.max(0, k - 1)];
  const b = pts[Math.min(pts.length - 1, k + 1)];
  const t = norm2([b[0] - a[0], b[1] - a[1]]);
  return { t, up: /** @type {[number, number]} */ ([t[1], -t[0]]) };
}

/**
 * Where a ray meets a plane, or null if it runs along it or away from it.
 * @param {Vec3} ro
 * @param {Vec3} rd unit
 * @param {Vec3} at a point of the plane
 * @param {Vec3} n the plane's normal
 * @returns {Vec3 | null}
 */
function rayPlane(ro, rd, at, n) {
  const den = V.dot(rd, n);
  if (Math.abs(den) < 1e-6) return null;
  const t = V.dot(V.sub(at, ro), n) / den;
  return t < 0 ? null : V.addScaled(ro, rd, t);
}
