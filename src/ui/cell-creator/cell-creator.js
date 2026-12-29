// @ts-check
// The Cell editor, as Spore's (docs/design/cell-editor.md): the daughter in a petri dish, drawn in 3D; a palette
// of pictures of the parts the line has evolved; drag a part on (it comes with its mirror on the other flank),
// drag a placed part round the membrane, or off it to take it away; a chosen part's knob turns and resizes it;
// the body's own spine shows under the pointer, to pull long, bend, or swell with the wheel; bars that move as
// the design changes; a paint mode. Nothing on screen says more than a picture can: words come up beside what
// the pointer is on, or on the part chosen, and a short list says what this visit has changed. Every copy of a part pays its upkeep and drag, so the design is tested in the pool. The
// stage waits while it is open.
//
// It reads a `PendingDesign` (see `CellStage.openDesign`) and hands back the offers taken and the body plan;
// it never touches the stage itself. Where the handles are and what they mean is in `creator-handles.js`.

import { G, createGenome } from "../../core/genome.js";
import { expressCell, radiusOf } from "../../core/phenotype.js";
import { KINDS, PART, ROWS } from "../../core/cell-kit.js";
import {
  JOINT_BEND,
  JOINT_WIDTH,
  L,
  LAYOUT_SIZE,
  SPINE_JOINTS,
  addPart,
  angleAt,
  bendAt,
  countKind,
  kindAt,
  movePart,
  onAxis,
  partCount,
  partnerOf,
  removePart,
  PART_SIZE,
  resizePart,
  settlePart,
  shapeJoint,
  sizeAt,
  turnAt,
  turnPart,
  widthAt,
} from "../../core/cell-layout.js";
import { SIZE_TIERS } from "../../core/stages/cell-parts.js";
import { designedGenome, grownSize } from "../../core/stages/designs.js";
import { tierOf } from "../../core/stages/growth.js";
import { DishView, partPictures } from "./dish-view.js";
import { BODY_KINDS, KIND_TIMBRE as TIMBRE, ROW_NAMES, bodyTiles, changesOf, offerForKind, paletteOf } from "./creator-palette.js";
import { drawHandles, jointAt, knobTo, partHandle, partUnder } from "./creator-handles.js";
import { statBars } from "./creator-stats.js";
import { fillPaint } from "./creator-paint.js";
import { mouthful } from "../../render/cell-motion.js";
import { DishSwim, RING_SECONDS, placeFor } from "./dish-swim.js";
import { BODY_PICTURES, ICONS } from "./creator-icons.js";
import { BITE_HOW, WAYS, WAY_KEYS, wayOf } from "../../core/stages/ways.js";
import { WAY_COLOURS, WAY_ICONS } from "../way-icons.js";
import { DEPTH_STEPS } from "../../render/cell-descent.js";

/** @typedef {import("../../core/genome.js").Genome} Genome */
/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {import("../../core/stages/cell.js").PendingDesign} PendingDesign */
/** @typedef {import("../../core/stages/cell.js").CardStats} CardStats */
/** @typedef {import("./creator-palette.js").Tile} Tile */
/** @typedef {import("./creator-palette.js").BodyTile} BodyTile */
/** @typedef {import("../../audio/editor-sounds.js").EditorSounds} EditorSounds */

/**
 * @typedef {object} CreatorHandlers
 * @property {(taken: number[], layout: Float32Array) => void} onDone the player leaves the editor
 * @property {(genome: Genome, layout: Float32Array) => CardStats} stats what a design does in this pool
 * @property {{ get: () => string, set: (name: string) => void }} [name] the species' name, shown and renamed here too
 */

/**
 * A drag: a new part from the palette, a placed part, a chosen part's knob, or a joint of the spine.
 * @typedef {{ type: "new", kind: number, offer: number, pointer: number, x: number, y: number, snapped: boolean, angle: number, moved?: boolean, fromX?: number, fromY?: number }
 *   | { type: "move", k: number, kind: number, pointer: number, x: number, y: number, off: boolean, moved: boolean, grab: number, lastAngle: number, alone: boolean }
 *   | { type: "knob", k: number, kind: number, pointer: number, moved: boolean, x: number, y: number }
 *   | { type: "joint", j: number, pointer: number, moved: boolean, x: number, y: number, length: number, bends: number[] }} Drag
 */

/** One state of the design, for undo and redo. @typedef {{ layout: Float32Array, taken: number[], implicit: number[] }} Step */

/** CSS pixels from a part's knob or a joint within which a press takes hold of it (a part is held anywhere on it). */
const GRAB_KNOB = 20;
const GRAB_JOINT = 18;
/** On a joint's own dot the joint is meant, whatever organ lies under it. */
const ON_JOINT = 9;
/** A press this still (CSS pixels) is a click, not a drag. */
const STILL = 3;
/** A part dragged this many CSS pixels outside the membrane comes off the cell. */
const OFF_GAP = 64;
/** A new part snaps onto the membrane from this far outside it (and anywhere inside). */
const SNAP_GAP = 100;
/** How close to the body's middle line, in CSS pixels, a held part snaps to it. */
const AXIS_PULL = 0.14;
/** Picture size of a palette tile, CSS pixels. */
const TILE = 84;
/** How much the design's undo remembers. */
const UNDO_DEPTH = 60;
/** How fast the wheel resizes a part or swells a joint, per pixel of its travel, and the most one event does. */
const WHEEL = 0.0016;
const WHEEL_MOST = 0.12;
/** Milliseconds of rest after which the wheel's next turn is a new step to undo. */
const WHEEL_REST = 500;
/** How much of a spine joint's pull or swelling its neighbours take, by how many joints away they are. */
const CARRY = Object.freeze([1, 0.45, 0.1]);
/** How far round from a part its copy is set down (radians). */
const COPY_STEP = 0.42;
/** How far Q and E turn a part (radians). */
const KEY_TURN = 0.12;
/** The dish's radius as a share of the shorter side of its box (`.creator-petri` in the stylesheet). */
const GLASS = 0.47;
/** Seconds the opening hint stays. */
const HINT_SECONDS = 6;

/** The palette's tabs: a row of kinds of part each, then what the body itself is made of. */
const TABS = Object.freeze(/** @type {const} */ ([...ROWS, "body"]));
/** @typedef {(typeof TABS)[number]} Tab */
/** Seconds a change's marks show: the words that rise from it, and the ring that runs out from the body. */
const FLASH_SECONDS = 1.9;
const PULSE_SECONDS = 0.9;
/** The least a bar must move, as a share of its length, for the change to be called out, and the most called out at once. */
const FLASH_LEAST = 0.012;
const FLASH_MOST = 3;

/** Seed of the cell's decorations in the dish. */
const SEED = 7000;

export class CellCreator {
  /**
   * @param {HTMLElement} root
   * @param {CreatorHandlers} handlers
   * @param {EditorSounds | null} [sounds]
   */
  constructor(root, handlers, sounds = null) {
    /** The water of the pool's layers, whose colour lights the dish. @type {ReturnType<typeof import("../../render/cell-descent.js").depthSteps>} */
    this.steps = DEPTH_STEPS;
    this.root = root;
    this.handlers = handlers;
    this.sounds = sounds;
    this.isOpen = false;
    /** @type {PendingDesign | null} */
    this.design = null;
    /** The body plan as the player has it. */
    this.layout = new Float32Array(0);
    /** Offers taken, by index into the design's. */
    /** @type {Set<number>} */
    this.taken = new Set();
    /** Offers taken by dragging their kind on, given back if every copy comes off again. */
    /** @type {Set<number>} */
    this.implicit = new Set();
    /** @type {Step[]} */
    this.undo = [];
    /** @type {Step[]} */
    this.redo = [];
    this.mirror = true;
    /** Which tab of the palette is open. @type {Tab} */
    this.tab = "mouths";
    /** The bars as they stood when the design was last at rest, and when a change last ran out from the body. */
    /** @type {import("./creator-stats.js").StatBar[] | null} */
    this.rested = null;
    this.pulsedAt = -Infinity;
    /** What was just taken or given back, by name, for `callOut`. */
    this.news = "";
    /** @type {"build" | "swim" | "paint"} */
    this.mode = "build";
    /** The design being tried out, and where the pointer leads it, in the dish's CSS pixels. */
    /** Scratch for `mouthful`. */
    this.eating = { grip: 0, shut: 0, tug: 0, jaw: 0 };
    this.swim = new DishSwim(Math.random);
    /** @type {[number, number] | null} */
    this.pointer = null;
    /** @type {Drag | null} */
    this.drag = null;
    /** The placed part under the pointer, or -1, and the one whose knob shows. */
    this.hover = -1;
    this.chosen = -1;
    /** The kind whose tile is pointed at, whose copies on the cell glow, or -1. */
    this.lit = -1;
    /** Whether the pointer is over the body, whose spine then shows, and the joint under it. */
    this.overBody = false;
    this.joint = -1;
    /** When the wheel last turned, and what it was turning, so a run of it is one step to undo. */
    this.wheeled = { at: -Infinity, what: "" };
    /** Whether the design changed since the page last showed it: many moves a frame are shown once. */
    this.stale = false;
    /** The design as shown now. */
    /** @type {{ genome: Genome, p: Phenotype } | null} */
    this.shown = null;
    /** @type {Map<string, string>} */
    this.pictures = new Map();
    /** Whether the player has been told how to build, this session. */
    this.told = false;
    this.start = performance.now();
    this.frame = 0;
    /** @type {DishView | null} */
    this.dish = null;
    this.onKey = (/** @type {KeyboardEvent} */ e) => this.key(e);
    this.onResize = () => this.fit();
  }

  /**
   * Open on a design.
   * @param {PendingDesign} design
   */
  open(design) {
    this.design = design;
    this.layout = new Float32Array(design.layout);
    this.taken = new Set();
    this.implicit = new Set();
    this.undo = [];
    this.redo = [];
    this.mode = "build";
    this.drag = null;
    this.hover = this.chosen = this.joint = this.lit = -1;
    this.bars = undefined;
    this.barsFrom = undefined;
    this.rested = null;
    this.pulsedAt = -Infinity;
    this.overBody = false;
    this.isOpen = true;
    // Open where there is something new.
    const news = paletteOf(design.base, this.layout, design.offers, new Set()).find((t) => t.offer >= 0);
    this.tab = news ? news.row : design.offers.some((o) => o.gain && o.key !== "mouth") ? "body" : "mouths";
    this.build();
    this.root.hidden = false;
    this.refresh();
    this.fit();
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("resize", this.onResize);
    this.start = performance.now();
    if (!this.told) {
      this.told = true;
      this.say("Drag parts on and off. Pull the spine to shape the body. Then try it out above.", HINT_SECONDS);
    }
    const loop = (/** @type {number} */ now) => {
      if (!this.isOpen) return;
      this.draw(now);
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.sayTimer);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("resize", this.onResize);
    this.root.hidden = true;
    this.design = null;
  }

  /** Leave the editor with the body as it was when it opened, taking nothing. */
  leave() {
    if (!this.design) return;
    const layout = new Float32Array(this.design.layout);
    this.sounds?.lose();
    this.close();
    this.handlers.onDone([], layout);
  }

  /** Leave the editor with the design as it is. */
  done() {
    if (!this.design) return;
    const taken = [...this.taken].sort((a, b) => a - b);
    const layout = new Float32Array(this.layout);
    this.sounds?.divide();
    this.close();
    this.handlers.onDone(taken, layout);
  }

  // ---------------------------------------------------------------------------------------------
  // The design
  // ---------------------------------------------------------------------------------------------

  /** The design's genes: the daughter's own, grown, with the offers taken. */
  genome() {
    const d = /** @type {PendingDesign} */ (this.design);
    const chosen = [...this.taken].sort((a, b) => a - b).map((k) => d.offers[k]);
    const genome = designedGenome(d.base, d.size, chosen);
    // A line held at Large by the tissue rule grows once the offers taken let it, as leaving would have it.
    const unlocked = d.size === null && d.full ? grownSize(genome) : null;
    return unlocked === null ? genome : designedGenome(d.base, unlocked, chosen);
  }

  /** @returns {Step} */
  step() {
    return { layout: new Float32Array(this.layout), taken: [...this.taken], implicit: [...this.implicit] };
  }

  /** Remember the design before a change, for undo. */
  remember() {
    this.undo.push(this.step());
    if (this.undo.length > UNDO_DEPTH) this.undo.shift();
    this.redo = [];
  }

  /** @param {Step} s */
  restore(s) {
    this.layout = s.layout;
    this.taken = new Set(s.taken);
    this.implicit = new Set(s.implicit);
    this.hover = this.chosen = -1;
    this.refresh();
    this.refreshPaint();
  }

  /** Go back one change. */
  back() {
    const last = this.undo.pop();
    if (!last) return;
    this.redo.push(this.step());
    this.sounds?.lose();
    this.restore(last);
  }

  /** Make the change last undone again. */
  forward() {
    const next = this.redo.pop();
    if (!next) return;
    this.undo.push(this.step());
    this.sounds?.shimmer();
    this.restore(next);
  }

  /** Drop the change being made, as if it had never begun. */
  cancel() {
    const last = this.undo.pop();
    if (last) this.restore(last);
  }

  /**
   * Express a design (or the one shown), with its plan.
   * @param {Float32Array} [layout]
   */
  express(layout = this.layout) {
    const genome = this.genome();
    return { genome, p: expressCell(genome, layout) };
  }

  /** Show the design as it is now: the dish, the palette and the bars. */
  refresh() {
    this.stale = false;
    this.shown = this.express();
    this.dish?.setCell(this.shown.p, SEED);
    this.refreshPalette();
    this.refreshStats();
    this.refreshTools();
    this.refreshChanges();
    this.callOut();
  }

  /**
   * Say what a change just did, where it was made: the bars it moved most rise from the part as words, green for
   * better and red for worse, and a ring runs out from the body. Only once the design is at rest, not all through a drag.
   */
  callOut() {
    if (this.drag || !this.bars) return;
    const news = this.news;
    this.news = "";
    const before = this.rested;
    this.rested = this.bars;
    if (!before || !this.dish || !this.shown || !this.page) return;
    const moved = this.bars
      .map((b, k) => ({ label: b.label, by: b.value - before[k].value }))
      .filter((m) => Math.abs(m.by) > FLASH_LEAST)
      .sort((a, b) => Math.abs(b.by) - Math.abs(a.by))
      .slice(0, FLASH_MOST);
    if (!moved.length && !news) return;
    this.pulsedAt = performance.now();
    const left = /** @type {HTMLElement} */ (this.dishEl).offsetLeft;
    // Under the body, clear of the part just set and its card.
    const at = [this.dish.cx, Math.min(this.dish.height - 20, this.dish.cy + this.dish.scale * this.shown.p.radius * 1.3 + 150)];
    const el = document.createElement("div");
    el.className = "creator-flash";
    el.style.left = `${Math.round(left + at[0])}px`;
    el.style.top = `${Math.round(at[1])}px`;
    if (news) {
      // What was taken, by name: some of it moves no bar, and shows nowhere on the body.
      const word = document.createElement("span");
      word.dataset.sort = "news";
      word.textContent = news;
      el.append(word);
    }
    for (const m of moved) {
      const word = document.createElement("span");
      word.dataset.sort = m.by > 0 ? "better" : "worse";
      word.textContent = `${m.label} ${m.by > 0 ? "▲" : "▼"}`;
      el.append(word);
    }
    this.page.querySelector(".creator-flash")?.remove();
    this.page.append(el);
    setTimeout(() => el.remove(), FLASH_SECONDS * 1000);
  }

  /** Show the design at the next frame: for a drag, which may move many times in one. */
  touch() {
    this.stale = true;
  }

  // ---------------------------------------------------------------------------------------------
  // The page
  // ---------------------------------------------------------------------------------------------

  build() {
    this.root.innerHTML = `
      <div class="creator" role="dialog" aria-modal="true" aria-label="Cell editor">
        <div class="creator-dish">
          <div class="creator-petri"></div>
          <canvas class="creator-3d"></canvas>
          <canvas class="creator-marks"></canvas>
        </div>
        <aside class="creator-palette" aria-label="Parts"><div class="creator-tabs" role="tablist"></div><div class="creator-shelf"></div></aside>
        <section class="creator-paint" aria-label="Paint" hidden></section>
        <div class="creator-bar" aria-hidden="true"></div>
        <div class="creator-modes" role="tablist">
          <button type="button" role="tab" class="creator-mode" data-mode="build" title="Build" aria-label="Build">${ICONS.build}</button>
          <button type="button" role="tab" class="creator-mode small" data-mode="swim" title="Try it: swim it in the dish (T)" aria-label="Try it">${ICONS.swim}</button>
          <button type="button" role="tab" class="creator-mode" data-mode="paint" title="Paint (P)" aria-label="Paint">${ICONS.paint}</button>
        </div>
        <div class="creator-side">
          <p class="creator-way-now"></p>
          <section class="creator-stats" aria-label="What your cell does"></section>
          <section class="creator-changes" aria-label="This visit's changes" aria-live="polite"><h3></h3><ul></ul></section>
        </div>
        <ol class="creator-tiers" aria-label="Size"></ol>
        <div class="creator-tools">
          <input class="creator-name" type="text" maxlength="40" spellcheck="false" aria-label="Your species' name" title="Your species: click to rename it" hidden />
          <button type="button" data-tool="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${ICONS.undo}</button>
          <button type="button" data-tool="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${ICONS.redo}</button>
          <button type="button" data-tool="mirror" title="Mirror parts across the body (M)" aria-label="Mirror parts across the body">${ICONS.mirror}</button>
        </div>
        <button type="button" class="creator-cancel" title="Leave it as it was" aria-label="Leave it as it was">${ICONS.cancel}</button>
        <button type="button" class="creator-done" title="Back to the pool (Enter)" aria-label="Done">${ICONS.done}</button>
        <p class="creator-hint" aria-live="polite"></p>
        <div class="creator-part" hidden>
          <div><b></b><em></em><span></span></div>
          <button type="button" class="copy" title="Another like it (C)" aria-label="Another like it">${ICONS.copy}</button>
          <button type="button" class="bin" title="Take it off (Delete)" aria-label="Take it off">${ICONS.remove}</button>
        </div>
        <div class="creator-tip" role="tooltip" hidden></div>
        <img class="creator-ghost" alt="" hidden />
      </div>`;
    const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (this.root.querySelector(s));
    this.page = q(".creator");
    this.paletteEl = q(".creator-palette");
    this.wayNowEl = q(".creator-way-now");
    this.dishEl = q(".creator-dish");
    this.canvas3d = /** @type {HTMLCanvasElement} */ (q(".creator-3d"));
    this.marks = /** @type {HTMLCanvasElement} */ (q(".creator-marks"));
    this.hintEl = q(".creator-hint");
    this.statsEl = q(".creator-stats");
    this.paintEl = q(".creator-paint");
    this.tipEl = q(".creator-tip");
    this.partEl = q(".creator-part");
    this.changesEl = q(".creator-changes");
    this.tiersEl = q(".creator-tiers");
    this.ghost = /** @type {HTMLImageElement} */ (q(".creator-ghost"));
    // The dish keeps one renderer for the editor's life; the page around it is rebuilt each time it opens.
    if (!this.dish) this.dish = new DishView(document.createElement("canvas"));
    this.canvas3d.replaceWith(this.dish.canvas);
    this.dish.canvas.className = "creator-3d";
    this.canvas3d = this.dish.canvas;
    if (this.pictures.size === 0) this.pictures = partPictures([...iconParts(), ...iconBodies()], TILE);

    for (const b of this.root.querySelectorAll(".creator-mode")) b.addEventListener("click", () => this.setMode(/** @type {"build" | "swim" | "paint"} */ (/** @type {HTMLElement} */ (b).dataset.mode)));
    q(".creator-done").addEventListener("click", () => this.done());
    q(".creator-cancel").addEventListener("click", () => this.leave());
    const { name } = this.handlers;
    const nameEl = /** @type {HTMLInputElement} */ (q(".creator-name"));
    if (name) {
      nameEl.hidden = false;
      nameEl.value = name.get();
      nameEl.addEventListener("change", () => {
        name.set(nameEl.value);
        nameEl.value = name.get();
      });
      // Typing a name is not the editor's keys; Enter or Escape is done with it.
      nameEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") nameEl.blur();
        e.stopPropagation();
      });
    }
    q(".creator-part .copy").addEventListener("click", () => this.copy(this.chosen));
    q(".creator-part .bin").addEventListener("click", () => {
      if (this.chosen < 0) return;
      this.remember();
      this.takeOff(this.chosen);
    });
    q('[data-tool="undo"]').addEventListener("click", () => this.back());
    q('[data-tool="redo"]').addEventListener("click", () => this.forward());
    q('[data-tool="mirror"]').addEventListener("click", () => this.setMirror(!this.mirror));
    const marks = this.marks;
    marks.addEventListener("pointerdown", (e) => this.press(e));
    marks.addEventListener("pointermove", (e) => this.move(e));
    marks.addEventListener("pointerup", (e) => this.release(e));
    marks.addEventListener("pointercancel", (e) => this.release(e, true));
    marks.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
    marks.addEventListener("dblclick", (e) => this.reset(e));
    marks.addEventListener("pointerleave", () => {
      this.pointer = null;
      if (!this.drag) this.point(-1, false, -1);
    });
    this.buildPalette();
    this.buildTiers();
    this.setMode("build");
    this.setMirror(this.mirror);
  }

  /** Size the dish to its box. */
  fit() {
    if (!this.dish || !this.shown || !this.dishEl) return;
    const box = this.dishEl.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    const dpr = window.devicePixelRatio || 1;
    this.dish.resize(box.width, box.height, dpr, this.shown.p.radius, this.shown.p.aspect);
    const marks = /** @type {HTMLCanvasElement} */ (this.marks);
    marks.width = Math.round(box.width * dpr);
    marks.height = Math.round(box.height * dpr);
  }

  /** @param {"build" | "swim" | "paint"} mode */
  setMode(mode) {
    if (this.drag) return;
    this.mode = mode;
    if (this.page) this.page.dataset.mode = mode;
    for (const b of this.root.querySelectorAll(".creator-mode")) b.setAttribute("aria-selected", String(/** @type {HTMLElement} */ (b).dataset.mode === mode));
    /** @type {HTMLElement} */ (this.paletteEl).hidden = mode !== "build";
    /** @type {HTMLElement} */ (this.paintEl).hidden = mode !== "paint";
    this.page?.querySelector(".creator-flash")?.remove();
    this.point(-1, false, -1);
    this.chosen = -1;
    if (this.partEl) this.partEl.hidden = true;
    this.tip(null);
    this.refreshPaint();
    // The palette and the paints are on opposite sides, so the dish moves over.
    this.fit();
    if (mode === "swim" && this.shown) {
      this.swim.reset(this.shown.p.radius, this.trialStats().speed);
      this.swamAt = performance.now();
      this.say(`Your cell follows the pointer, as fast as it will in the pool.${this.shown.p.jet > 0 ? " C: jet." : ""}`, HINT_SECONDS);
    }
  }

  /** What the design does in this pool. */
  trialStats() {
    const { genome } = /** @type {{ genome: Genome }} */ (this.shown);
    return this.handlers.stats(genome, this.layout);
  }

  /** @param {boolean} on */
  setMirror(on) {
    this.mirror = on;
    this.root.querySelector('[data-tool="mirror"]')?.setAttribute("aria-pressed", String(on));
  }

  /** Open a tab of the palette. @param {Tab} tab */
  setTab(tab) {
    this.tab = tab;
    this.tip(null);
    for (const b of this.root.querySelectorAll(".creator-tab")) b.setAttribute("aria-selected", String(/** @type {HTMLElement} */ (b).dataset.tab === tab));
    for (const s of this.root.querySelectorAll(".creator-row")) /** @type {HTMLElement} */ (s).hidden = /** @type {HTMLElement} */ (s).dataset.row !== tab;
  }

  /** The three ways of living, over the mouths: which the design follows, and which an offer would lead to. */
  buildWays() {
    const ways = document.createElement("div");
    ways.className = "creator-ways";
    for (const key of WAY_KEYS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "creator-way";
      b.dataset.way = key;
      b.style.setProperty("--way", WAY_COLOURS[key]);
      b.innerHTML = `${WAY_ICONS[key]}<span>${WAYS[key].name}</span>`;
      b.addEventListener("click", () => this.pressWay(key));
      ways.append(b);
    }
    const note = document.createElement("p");
    note.className = "creator-ways-note";
    ways.append(note);
    return ways;
  }

  /**
   * The offer that would lead the design to a way of living: one to take, or the one taken to give back.
   * @param {import("../../core/stages/ways.js").WayKey} key
   */
  wayOffer(key) {
    const d = /** @type {PendingDesign} */ (this.design);
    const open = d.offers.findIndex((o, k) => o.gene === G.diet && !this.taken.has(k) && wayOf(o.value) === key);
    if (open >= 0) return open;
    // Its own way before the offer it took: giving that back returns it there.
    return wayOf(d.base[G.diet]) === key ? d.offers.findIndex((o, k) => o.gene === G.diet && this.taken.has(k)) : -1;
  }

  /** @param {import("../../core/stages/ways.js").WayKey} key */
  pressWay(key) {
    if (!this.shown || wayOf(this.shown.genome[G.diet]) === key) return;
    const k = this.wayOffer(key);
    if (k >= 0) {
      this.toggleOffer(k);
      return;
    }
    this.sounds?.refuse();
    this.say(key === "herbivore" ? "Your line has thrown up no gentler mouth yet. Genes from grazers bring one." : `Your line has no taste for meat on offer yet. ${BITE_HOW}`, 5);
  }

  refreshWays() {
    if (!this.shown) return;
    const now = wayOf(this.shown.genome[G.diet]);
    for (const el of this.root.querySelectorAll(".creator-way")) {
      const b = /** @type {HTMLElement} */ (el);
      const key = /** @type {import("../../core/stages/ways.js").WayKey} */ (b.dataset.way);
      b.dataset.state = key === now ? "here" : this.wayOffer(key) >= 0 ? "open" : "shut";
      b.setAttribute("aria-pressed", String(key === now));
      b.title = `Eats ${WAYS[key].eats}`;
    }
    const note = this.root.querySelector(".creator-ways-note");
    if (note) note.textContent = WAYS[now].plan;
    const el = this.wayNowEl;
    if (!el || el.dataset.way === now) return;
    el.dataset.way = now;
    el.style.setProperty("--way", WAY_COLOURS[now]);
    el.innerHTML = `<span>${WAYS[now].name}</span><i>${WAY_ICONS[now]}</i>`;
  }

  buildPalette() {
    const el = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (this.paletteEl).querySelector(".creator-shelf"));
    const strip = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (this.paletteEl).querySelector(".creator-tabs"));
    el.replaceChildren();
    strip.replaceChildren();
    for (const tab of TABS) {
      const name = tab === "body" ? "Body" : ROW_NAMES[tab];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "creator-tab";
      b.dataset.tab = tab;
      b.setAttribute("role", "tab");
      b.title = name;
      b.setAttribute("aria-label", name);
      b.innerHTML = `${ICONS[tab]}<i class="tab-news" hidden></i>`;
      b.addEventListener("click", () => this.setTab(tab));
      strip.append(b);
    }
    /** @param {string} name */
    const rowOf = (name) => {
      const section = document.createElement("section");
      section.className = "creator-row";
      section.setAttribute("aria-label", name);
      const heading = document.createElement("h3");
      heading.textContent = name;
      section.append(heading);
      el.append(section);
      return section;
    };
    for (const row of ROWS) {
      const tiles = rowOf(ROW_NAMES[row]);
      tiles.dataset.row = row;
      if (row === "mouths") tiles.append(this.buildWays());
      if (row === "organs") {
        const note = document.createElement("p");
        note.className = "creator-note";
        tiles.append(note);
      }
      KINDS.forEach((k, kind) => {
        if (k.row !== row) return;
        const tile = this.tileEl(this.pictures.get(k.key) ?? "", k.label);
        tile.dataset.kind = String(kind);
        tile.addEventListener("pointerdown", (e) => this.pressTile(e, kind));
        tile.addEventListener("pointerenter", () => {
          this.lit = kind;
          this.tipKind(tile, kind);
        });
        tile.addEventListener("pointerleave", () => (this.lit = -1));
        tile.addEventListener("focus", () => this.tipKind(tile, kind));
        // By keyboard: it goes on by itself.
        tile.addEventListener("click", (e) => {
          if (e.detail === 0) this.addByKey(kind);
        });
        const up = /** @type {HTMLElement} */ (tile.querySelector(".tile-up"));
        up.addEventListener("pointerdown", (e) => e.stopPropagation());
        up.addEventListener("click", (e) => {
          e.stopPropagation();
          const t = this.tiles?.[kind];
          if (t && t.offer >= 0) this.toggleOffer(t.offer);
          else if (t && t.taken >= 0) this.toggleOffer(t.taken);
          this.tipKind(tile, kind);
        });
        tiles.append(tile);
      });
    }
    const body = rowOf("Body");
    body.dataset.row = "body";
    const about = document.createElement("p");
    about.className = "creator-note";
    about.textContent = "What your body is made of. These sit nowhere on it: they change the whole of it.";
    body.append(about);
    for (const { key, label, does } of BODY_KINDS) {
      // A diet is chosen over the mouths.
      if (key === "mouth") continue;
      const tile = this.tileEl(BODY_PICTURES[/** @type {keyof typeof BODY_PICTURES} */ (key)] ?? this.pictures.get(`body-${key}`) ?? "", label);
      tile.dataset.body = key;
      tile.classList.add("body-tile");
      tile.addEventListener("click", () => this.pressBody(key));
      tile.addEventListener("pointerenter", () => this.tipBody(tile, key));
      tile.addEventListener("focus", () => this.tipBody(tile, key));
      const less = document.createElement("span");
      less.className = "tile-less";
      less.setAttribute("role", "button");
      less.textContent = "−";
      less.hidden = true;
      less.addEventListener("click", (e) => {
        e.stopPropagation();
        const t = this.bodies?.find((b) => b.key === key);
        if (t && t.loss >= 0) this.toggleOffer(t.loss);
        this.tipBody(tile, key);
      });
      tile.append(less);
      const says = document.createElement("span");
      says.className = "tile-does";
      const act = document.createElement("span");
      act.className = "tile-act";
      says.textContent = `${does.charAt(0).toUpperCase()}${does.slice(1)}.`;
      tile.append(says, act);
      if (key === "sticky" || key === "specialised") {
        const bar = document.createElement("span");
        bar.className = "tile-bar";
        bar.innerHTML = "<i></i>";
        tile.append(bar);
      }
      body.append(tile);
    }
    el.addEventListener("pointerleave", () => this.tip(null));
    el.addEventListener("scroll", () => this.tip(null));
    this.setTab(this.tab);
  }

  /** @param {string} picture @param {string} name */
  tileEl(picture, name) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "creator-tile";
    tile.innerHTML = `<span class="tile-burst"></span><img alt="" draggable="false" src="${picture}" /><span class="tile-name"></span><span class="tile-pips"></span><span class="tile-count" hidden></span><span class="tile-up" role="button" hidden></span>`;
    /** @type {HTMLElement} */ (tile.querySelector(".tile-name")).textContent = name;
    tile.addEventListener("blur", () => this.tip(null));
    return tile;
  }

  refreshPalette() {
    const d = this.design;
    if (!d || !this.shown) return;
    /** @type {Tile[]} */
    this.tiles = paletteOf(this.shown.genome, this.layout, d.offers, this.taken);
    for (const t of this.tiles) {
      const el = /** @type {HTMLElement | null} */ (this.paletteEl?.querySelector(`[data-kind="${t.kind}"]`));
      if (!el) continue;
      el.dataset.state = t.state;
      el.dataset.full = String(t.count >= t.max);
      el.dataset.on = String(t.count > 0 && t.state === "ready");
      // The filter mouth every cell can grow has no levels.
      pips(el, t.state === "ready" && KINDS[t.kind].gene >= 0 ? t.level : 0, 3);
      const count = /** @type {HTMLElement} */ (el.querySelector(".tile-count"));
      count.hidden = !(t.state === "ready" && t.count > 0);
      count.textContent = `×${t.count}`;
      // An evolved kind an offer would raise: a chip to take it, saying to what; taken, a tick that gives it back.
      const up = /** @type {HTMLElement} */ (el.querySelector(".tile-up"));
      const raised = t.state === "ready" && t.offer < 0 && t.taken >= 0 && !this.implicit.has(t.taken);
      up.hidden = !(t.state === "ready" && t.offer >= 0) && !raised;
      up.dataset.taken = String(raised);
      up.textContent = raised ? "✓" : `▲ ${t.nextLevel}`;
      el.setAttribute("aria-label", `${t.label}: ${t.hint}`);
    }
    /** @type {BodyTile[]} */
    this.bodies = bodyTiles(this.shown.genome, d.offers, this.taken);
    for (const b of this.bodies) {
      const el = /** @type {HTMLElement | null} */ (this.paletteEl?.querySelector(`[data-body="${b.key}"]`));
      if (!el) continue;
      const had = b.level > 0 || b.key === "mouth" || b.key === "wall";
      el.dataset.state = b.gain >= 0 ? "new" : b.taken >= 0 ? "taken" : had ? "ready" : "locked";
      pips(el, b.level, 0);
      el.dataset.on = String(b.level > 0);
      /** @type {HTMLElement} */ (el.querySelector(".tile-less")).hidden = b.loss < 0;
      const bar = /** @type {HTMLElement | null} */ (el.querySelector(".tile-bar"));
      if (bar) {
        /** @type {HTMLElement} */ (bar.firstElementChild).style.width = `${Math.round(Math.max(0, b.towards) * 100)}%`;
        bar.dataset.met = String(b.towards >= 1);
      }
      el.setAttribute("aria-label", `${b.label}: ${b.levelName}`);
      const act = /** @type {HTMLElement} */ (el.querySelector(".tile-act"));
      const offer = b.gain >= 0 ? d.offers[b.gain] : null;
      // Plainly what a press does: take what is offered, or give it back.
      act.textContent = offer ? `Take: ${offer.text.replace(/^[^:]*: /, "").replace(/^.*→ /, "")}` : b.taken >= 0 ? "✓ Taken" : b.level > 0 ? b.levelName : "None on offer";
      act.dataset.sort = offer ? "take" : b.taken >= 0 ? "taken" : "";
    }
    this.refreshWays();
    const many = (this.shown.p.cells ?? 1) > 1;
    const note = this.paletteEl?.querySelector('[data-row="organs"] .creator-note');
    const share = (/** @type {string} */ key) => `${Math.round(Math.max(0, this.bodies?.find((b) => b.key === key)?.towards ?? 0) * 100)}%`;
    if (note)
      note.textContent = many
        ? "Organs work inside your body: drag one on, and it shows through your skin."
        : `Organs take a body of many cells. It needs to outgrow Large, a sticky coat (${share("sticky")} there) and specialised cells (${share("specialised")} there).`;
    // A dot on each tab with something new to take.
    for (const tab of TABS) {
      const news = tab === "body" ? this.bodies.some((b) => b.key !== "mouth" && b.gain >= 0) : this.tiles.some((t) => t.row === tab && t.offer >= 0) || (tab === "mouths" && WAY_KEYS.some((k) => this.wayOffer(k) >= 0 && this.wayOffer(k) !== [...this.taken].find((j) => d.offers[j].gene === G.diet)));
      const dot = /** @type {HTMLElement | null} */ (this.paletteEl?.querySelector(`[data-tab="${tab}"] .tab-news`));
      if (dot) dot.hidden = !news;
    }
  }

  buildTiers() {
    const el = /** @type {HTMLElement} */ (this.tiersEl);
    el.replaceChildren();
    SIZE_TIERS.forEach((t, k) => {
      const li = document.createElement("li");
      li.title = t.name;
      li.style.setProperty("--k", String(k));
      el.append(li);
    });
    const name = document.createElement("span");
    el.append(name);
  }

  refreshStats() {
    const d = this.design;
    const el = this.statsEl;
    if (!d || !this.shown || !el) return;
    const bars = statBars(this.shown.p, this.handlers.stats(this.shown.genome, this.layout));
    // Where each bar stood as the editor opened, marked on it: what the visit has bought and cost.
    const began = this.barsFrom ?? (this.barsFrom = statBars(expressCell(d.parent, d.layout), this.handlers.stats(d.parent, d.layout)));
    if (el.childElementCount !== bars.length) {
      el.innerHTML = bars.map((b) => `<div class="stat" data-stat="${b.key}">${ICONS[/** @type {keyof typeof ICONS} */ (b.key)]}<span class="stat-name">${b.label}</span><span class="stat-bar"><i></i><u></u></span></div>`).join("");
      el.querySelectorAll(".stat").forEach((row, k) => {
        row.addEventListener("pointerenter", () => {
          const b = this.bars?.[k];
          if (b) this.tip(/** @type {HTMLElement} */ (row), b.label, b.detail, b.tip);
        });
        row.addEventListener("pointerleave", () => this.tip(null));
      });
    }
    bars.forEach((b, k) => {
      const row = /** @type {HTMLElement} */ (el.children[k]);
      const was = this.bars?.[k]?.value ?? b.value;
      if (Math.abs(b.value - was) > 0.004) {
        row.dataset.moved = b.value > was ? "up" : "down";
        row.getAnimations().forEach((a) => a.cancel());
        row.animate([{ filter: "brightness(1.7)" }, { filter: "brightness(1)" }], 450);
      }
      const start = began[k].value;
      const [lo, hi] = [Math.min(start, b.value), Math.max(start, b.value)];
      /** @type {HTMLElement} */ (row.querySelector("i")).style.width = `${(lo * 100).toFixed(1)}%`;
      const gap = /** @type {HTMLElement} */ (row.querySelector("u"));
      gap.style.left = `${(lo * 100).toFixed(1)}%`;
      gap.style.width = `${((hi - lo) * 100).toFixed(1)}%`;
      row.dataset.change = hi - lo < 0.008 ? "" : b.value > start ? "better" : "worse";
      row.setAttribute("aria-label", `${b.label}: ${b.detail}`);
    });
    this.bars = bars;

    // The tiers of the climb: filled up to the mother's, the daughter's own lit.
    const from = tierOf(SIZE_TIERS, radiusOf(d.parent[G.size]));
    const to = tierOf(SIZE_TIERS, this.shown.p.radius);
    const tiers = /** @type {HTMLElement} */ (this.tiersEl);
    SIZE_TIERS.forEach((_, k) => (/** @type {HTMLElement} */ (tiers.children[k]).dataset.at = k === to ? (to > from ? "grown" : "here") : k < to ? "past" : ""));
    /** @type {HTMLElement} */ (tiers.lastElementChild).textContent = SIZE_TIERS[to].name;
    // The slide is lit by the water the line lives in.
    const water = this.steps[Math.min(this.steps.length - 1, to)];
    this.page?.style.setProperty("--water", `rgb(${water.haze.join(" ")})`);
    this.page?.style.setProperty("--water-light", `rgb(${water.light.join(" ")})`);
  }

  /** What this visit has changed so far, as a short list; before anything is, how much is on offer. */
  refreshChanges() {
    const d = this.design;
    const el = this.changesEl;
    if (!d || !el || !this.shown) return;
    const changes = changesOf(d.parent, d.layout, this.shown.genome, this.layout);
    const waiting = d.offers.filter((o, k) => o.gain && !this.taken.has(k)).length;
    /** @type {HTMLElement} */ (el.querySelector("h3")).textContent = changes.length ? "This visit" : waiting ? `${waiting} new to try` : "Nothing new";
    const list = /** @type {HTMLElement} */ (el.querySelector("ul"));
    list.replaceChildren(
      ...changes.map((c) => {
        const li = document.createElement("li");
        li.dataset.sort = c.sort;
        li.textContent = c.text;
        li.addEventListener("pointerenter", () => (this.lit = c.kind));
        li.addEventListener("pointerleave", () => (this.lit = -1));
        return li;
      }),
    );
  }

  /** The card of the part chosen: its name, level, how many there are, what it does, and a button to take it off. */
  showPart() {
    const el = this.partEl;
    const dish = this.dish;
    if (!el || !dish || !this.shown) return;
    const k = this.drag || this.mode !== "build" ? -1 : this.chosen;
    el.hidden = k < 0;
    if (k < 0) return;
    const kind = kindAt(this.layout, k);
    const t = this.tiles?.[kind];
    if (t) {
      /** @type {HTMLElement} */ (el.querySelector("b")).textContent = `${t.label}${KINDS[kind].gene >= 0 && t.levelName ? ` ${t.levelName}` : ""}`;
      /** @type {HTMLElement} */ (el.querySelector("em")).textContent = `${t.count} of ${t.max}`;
      /** @type {HTMLElement} */ (el.querySelector("span")).textContent = `${t.does.charAt(0).toUpperCase()}${t.does.slice(1)}.`;
    }
    // Beyond its knob, so it never covers the part; kept within the dish.
    const { base, knob } = partHandle(dish, this.shown.p, this.layout, k, this.now(), SEED);
    const l = Math.hypot(knob[0] - base[0], knob[1] - base[1]) || 1;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const ux = (knob[0] - base[0]) / l;
    const uy = (knob[1] - base[1]) / l;
    const x = knob[0] + ux * (24 + w / 2) - w / 2;
    const y = knob[1] + uy * (24 + h / 2) - h / 2;
    const left = /** @type {HTMLElement} */ (this.dishEl).offsetLeft;
    const top = Math.max(74, Math.min(dish.height - h - 14, y));
    // Clear of the bars in the corner.
    const side = /** @type {HTMLElement} */ (this.root.querySelector(".creator-side")).getBoundingClientRect();
    const most = top < side.bottom + 8 ? dish.width - side.width - 24 : dish.width - 8;
    el.style.transform = `translate(${Math.round(left + Math.max(8, Math.min(most - w, x)))}px, ${Math.round(top)}px)`;
  }

  refreshTools() {
    /** @type {HTMLButtonElement} */ (this.root.querySelector('[data-tool="undo"]')).disabled = this.undo.length === 0;
    /** @type {HTMLButtonElement} */ (this.root.querySelector('[data-tool="redo"]')).disabled = this.redo.length === 0;
  }

  refreshPaint() {
    if (this.paintEl && !this.paintEl.hidden) fillPaint(this.paintEl, this.layout, (values) => this.paint(values));
  }

  /**
   * Paint the design.
   * @param {Record<number, number>} values by slot of the plan
   */
  paint(values) {
    this.remember();
    for (const [slot, v] of Object.entries(values)) this.layout[Number(slot)] = v;
    this.sounds?.shimmer();
    this.refresh();
    this.refreshPaint();
  }

  /**
   * Say something in a line under the dish, for a while.
   * @param {string} text
   * @param {number} [seconds]
   */
  say(text, seconds = 3) {
    const el = this.hintEl;
    if (!el) return;
    el.textContent = text;
    el.classList.add("on");
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => el.classList.remove("on"), seconds * 1000);
  }

  /**
   * A small card beside something on the page: what it is and does; null puts it away.
   * @param {HTMLElement | null} by
   * @param {string} [title]
   * @param {string} [level]
   * @param {string} [does]
   */
  tip(by, title = "", level = "", does = "") {
    const el = this.tipEl;
    if (!el) return;
    el.hidden = !by || !!this.drag;
    if (!by || this.drag) return;
    el.innerHTML = `<b></b><em></em><span></span>`;
    /** @type {HTMLElement} */ (el.children[0]).textContent = title;
    /** @type {HTMLElement} */ (el.children[1]).textContent = level;
    /** @type {HTMLElement} */ (el.children[2]).textContent = does;
    const box = by.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    const page = this.root.getBoundingClientRect();
    // Beside it on whichever side has room, else above.
    let x = box.right + 10;
    let y = box.top + box.height / 2 - own.height / 2;
    if (x + own.width > page.right - 8) x = box.left - own.width - 10;
    if (x < page.left + 8) {
      x = Math.min(page.right - own.width - 8, Math.max(page.left + 8, box.left));
      y = box.top - own.height - 10;
    }
    y = Math.min(page.bottom - own.height - 8, Math.max(page.top + 8, y));
    el.style.transform = `translate(${Math.round(x - page.left)}px, ${Math.round(y - page.top)}px)`;
  }

  /** @param {HTMLElement} tile @param {number} kind */
  tipKind(tile, kind) {
    const t = this.tiles?.[kind];
    if (!t) return;
    const level = t.state === "ready" ? `${KINDS[kind].gene >= 0 ? `Level ${t.levelName}, ` : ""}${t.count ? `${t.count} of ${t.max} on your cell` : "none on your cell"}` : t.state === "new" ? "New: drag it on" : t.state === "later" ? "An organ" : "Not yet evolved";
    const does = `${t.does.charAt(0).toUpperCase()}${t.does.slice(1)}.${t.use ? ` ${t.use}` : ""}`;
    const more = t.state === "locked" ? ` ${kind === PART.jaw ? BITE_HOW : `Hunt or scavenge ${t.where} to find it.`}` : t.state === "later" ? " It takes a body of many cells: grow past Large." : t.offer >= 0 && t.state === "ready" ? ` ${t.offerText}.` : "";
    this.tip(tile, t.label, level, `${does}${more}`);
  }

  /** @param {HTMLElement} tile @param {string} key */
  tipBody(tile, key) {
    const b = this.bodies?.find((x) => x.key === key);
    const d = this.design;
    if (!b || !d) return;
    const offer = b.gain >= 0 ? d.offers[b.gain].text : b.taken >= 0 ? `Taken: ${d.offers[b.taken].text}` : b.loss >= 0 ? d.offers[b.loss].text : "";
    this.tip(tile, b.label, b.levelName, offer ? `${b.does}. ${offer}` : b.does);
  }

  /**
   * A click on one of the body's tiles takes what is offered of it, or gives it back.
   * @param {string} key
   */
  pressBody(key) {
    const b = this.bodies?.find((x) => x.key === key);
    if (!b) return;
    const k = b.gain >= 0 ? b.gain : b.taken;
    if (k < 0) this.sounds?.refuse();
    else this.toggleOffer(k);
    this.tip(null);
  }

  /**
   * Take or give back an offer.
   * @param {number} k
   */
  toggleOffer(k) {
    const d = /** @type {PendingDesign} */ (this.design);
    this.remember();
    const had = this.shown?.p.radius ?? 0;
    if (this.taken.has(k)) {
      this.taken.delete(k);
      this.sounds?.splice(false);
    } else {
      // One allele per gene: taking an offer gives back any other of the same gene.
      for (const j of [...this.taken]) if (d.offers[j].gene === d.offers[k].gene) this.taken.delete(j);
      this.taken.add(k);
      this.sounds?.splice(true);
    }
    this.implicit.delete(k);
    this.news = this.taken.has(k) ? d.offers[k].text : "Given back";
    this.refresh();
    // Taking the last thing tissue needed grows the daughter there and then.
    if ((this.shown?.p.radius ?? 0) !== had) this.fit();
  }

  // ---------------------------------------------------------------------------------------------
  // Handling parts and the spine
  // ---------------------------------------------------------------------------------------------

  /** Seconds since the editor opened, for the membrane's breathing. */
  now() {
    return (performance.now() - this.start) / 1000;
  }

  /**
   * A pointer in the dish's CSS pixels.
   * @param {MouseEvent} e
   * @returns {[number, number]}
   */
  local(e) {
    const box = /** @type {HTMLElement} */ (this.dishEl).getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  }

  /**
   * The placed part under a point in the dish, or -1: a part is held anywhere it is drawn (creator-grips.js).
   * @param {number} x
   * @param {number} y
   */
  partAt(x, y) {
    if (!this.dish || !this.shown) return -1;
    if (jointAt(this.dish, this.shown.p, x, y, ON_JOINT) >= 0 && this.overBody) return -1;
    return partUnder(this.dish, this.shown.p, this.layout, this.now(), SEED, x, y);
  }

  /** Whether a point is on the chosen part's knob. @param {number} x @param {number} y */
  onKnob(x, y) {
    if (this.chosen < 0 || !this.dish || !this.shown) return false;
    const { knob } = partHandle(this.dish, this.shown.p, this.layout, this.chosen, this.now(), SEED);
    return Math.hypot(knob[0] - x, knob[1] - y) < GRAB_KNOB;
  }

  /**
   * What the pointer is over.
   * @param {number} part
   * @param {boolean} body
   * @param {number} joint
   */
  point(part, body, joint) {
    this.hover = part;
    this.overBody = body;
    this.joint = joint;
    const marks = this.marks;
    if (marks) marks.style.cursor = this.drag ? "grabbing" : part >= 0 || joint >= 0 ? "grab" : "default";
  }

  /**
   * A press on a palette tile starts dragging a new copy of its kind.
   * @param {PointerEvent} e
   * @param {number} kind
   */
  pressTile(e, kind) {
    if (e.button !== 0 || this.drag) return;
    const t = this.tiles?.[kind];
    if (!t) return;
    if (t.state === "locked" || t.state === "later") {
      this.sounds?.refuse();
      return;
    }
    if (t.count >= t.max) {
      this.sounds?.refuse();
      this.say(`That is as many as your cell can carry (${t.max}).`);
      return;
    }
    e.preventDefault();
    const [x, y] = this.local(e);
    this.drag = { type: "new", kind, offer: t.state === "new" ? t.offer : -1, pointer: e.pointerId, x, y, snapped: false, angle: 0, moved: false, fromX: e.clientX, fromY: e.clientY };
    this.chosen = -1;
    this.tip(null);
    this.sounds?.pickUp(TIMBRE[kind], 0.5);
    const ghost = /** @type {HTMLImageElement} */ (this.ghost);
    ghost.src = this.pictures.get(KINDS[kind].key) ?? "";
    ghost.hidden = false;
    this.placeGhost(e);
    const move = (/** @type {PointerEvent} */ ev) => {
      if (ev.pointerId === e.pointerId) this.moveNew(ev);
    };
    const up = (/** @type {PointerEvent} */ ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      this.dropNew(ev.type === "pointercancel");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  /** A part put on without a pointer: where its kind works best. @param {number} kind */
  addByKey(kind) {
    const t = this.tiles?.[kind];
    if (!t || this.drag) return;
    if (t.state === "locked" || t.state === "later" || t.count >= t.max) {
      this.sounds?.refuse();
      return;
    }
    this.drag = { type: "new", kind, offer: t.state === "new" ? t.offer : -1, pointer: -1, x: 0, y: 0, snapped: false, angle: 0, moved: false };
    this.dropNew(false);
  }

  /**
   * Another of a placed part, beside it, as big and turned as it is (its mirror too).
   * @param {number} k
   */
  copy(k) {
    if (k < 0 || this.drag) return;
    const kind = kindAt(this.layout, k);
    const [size, turn, a] = [sizeAt(this.layout, k), turnAt(this.layout, k), angleAt(this.layout, k)];
    this.remember();
    // Towards the middle of its flank, where there is most room.
    const side = a < 0 ? -1 : 1;
    const at = a + side * (Math.abs(a) > Math.PI / 2 ? -COPY_STEP : COPY_STEP);
    let j = addPart(this.layout, kind, at, this.mirror);
    if (j < 0) j = addPart(this.layout, kind, at, false);
    if (j < 0) {
      this.cancel();
      this.sounds?.refuse();
      this.say(`That is as many as your cell can carry (${KINDS[kind].max}).`);
      return;
    }
    resizePart(this.layout, j, size);
    turnPart(this.layout, j, turn);
    this.sounds?.drop(TIMBRE[kind], Math.abs(at) / Math.PI, true);
    this.refresh();
    this.chosen = j;
  }

  /** @param {PointerEvent} e */
  placeGhost(e) {
    const ghost = /** @type {HTMLImageElement} */ (this.ghost);
    const page = this.root.getBoundingClientRect();
    ghost.style.transform = `translate(${e.clientX - page.left - TILE / 2}px, ${e.clientY - page.top - TILE / 2}px)`;
  }

  /** @param {PointerEvent} e */
  moveNew(e) {
    const drag = this.drag;
    if (!drag || drag.type !== "new" || !this.dish || !this.shown) return;
    this.placeGhost(e);
    if (Math.hypot(e.clientX - (drag.fromX ?? 0), e.clientY - (drag.fromY ?? 0)) >= STILL) drag.moved = true;
    const [x, y] = this.local(e);
    drag.x = x;
    drag.y = y;
    const gap = this.dish.rimGap(this.shown.p, x, y, this.now(), SEED);
    // Over the palette it is being put back.
    const over = /** @type {HTMLElement} */ (this.paletteEl).getBoundingClientRect();
    const back = e.clientX >= over.left && e.clientX <= over.right && e.clientY >= over.top && e.clientY <= over.bottom;
    const snapped = !back && gap < SNAP_GAP;
    const angle = this.toAxis(this.dish.angleAt(this.shown.p, x, y));
    if (snapped && (!drag.snapped || Math.abs(angle - drag.angle) > 0.05)) this.sounds?.drag(TIMBRE[drag.kind], Math.abs(angle) / Math.PI, 200);
    drag.snapped = snapped;
    drag.angle = angle;
    /** @type {HTMLImageElement} */ (this.ghost).classList.toggle("snapped", snapped);
  }

  /** An angle drawn onto the body's middle line when it is close to it. @param {number} a */
  toAxis(a) {
    if (Math.abs(a) < AXIS_PULL) return 0;
    return Math.PI - Math.abs(a) < AXIS_PULL ? Math.PI : a;
  }

  /** @param {boolean} cancelled */
  dropNew(cancelled) {
    const drag = this.drag;
    this.drag = null;
    /** @type {HTMLImageElement} */ (this.ghost).hidden = true;
    if (!drag || drag.type !== "new") return;
    // Only pressed, it goes where its kind works best.
    const clicked = !cancelled && !drag.snapped && !drag.moved;
    if (clicked) drag.angle = placeFor(this.layout, drag.kind);
    if (!clicked && (cancelled || !drag.snapped)) {
      this.sounds?.lose();
      return;
    }
    this.remember();
    if (drag.offer >= 0 && !this.taken.has(drag.offer)) {
      this.taken.add(drag.offer);
      this.implicit.add(drag.offer);
    }
    let k = addPart(this.layout, drag.kind, drag.angle, this.mirror);
    // Room for one but not for its mirror: it goes on alone.
    if (k < 0) k = addPart(this.layout, drag.kind, drag.angle, false);
    if (k < 0) {
      this.cancel();
      this.sounds?.refuse();
      return;
    }
    this.sounds?.drop(TIMBRE[drag.kind], Math.abs(drag.angle) / Math.PI, true);
    this.refresh();
    this.chosen = k;
  }

  /** @param {PointerEvent} e */
  press(e) {
    if (e.button !== 0 || this.drag || this.mode !== "build" || !this.shown || !this.dish) return;
    const [x, y] = this.local(e);
    const marks = /** @type {HTMLCanvasElement} */ (this.marks);
    if (this.onKnob(x, y)) {
      this.remember();
      const kind = kindAt(this.layout, this.chosen);
      this.drag = { type: "knob", k: this.chosen, kind, pointer: e.pointerId, moved: false, x, y };
      this.sounds?.pickUp(TIMBRE[kind], sizeAt(this.layout, this.chosen) / 2);
    } else {
      const k = this.partAt(x, y);
      const j = k < 0 ? jointAt(this.dish, this.shown.p, x, y, GRAB_JOINT) : -1;
      if (k >= 0) {
        this.remember();
        const kind = kindAt(this.layout, k);
        const a = angleAt(this.layout, k);
        // Held where it was taken hold of, so it does not jump to the pointer.
        const grab = a - this.dish.angleAt(this.shown.p, x, y);
        this.drag = { type: "move", k, kind, pointer: e.pointerId, x, y, off: false, moved: false, grab: Math.atan2(Math.sin(grab), Math.cos(grab)), lastAngle: a, alone: partnerOf(this.layout, k) < 0 && !onAxis(a) };
        this.sounds?.pickUp(TIMBRE[kind], Math.abs(a) / Math.PI);
      } else if (j >= 0) {
        this.remember();
        this.chosen = -1;
        this.drag = { type: "joint", j, pointer: e.pointerId, moved: false, x, y, length: this.layout[L.length], bends: Array.from({ length: SPINE_JOINTS }, (_, i) => bendAt(this.layout, i)) };
        this.sounds?.pickUp("jet", j / (SPINE_JOINTS - 1));
      } else {
        this.chosen = -1;
        return;
      }
    }
    marks.setPointerCapture(e.pointerId);
    marks.style.cursor = "grabbing";
  }

  /** @param {PointerEvent} e */
  move(e) {
    if (!this.dish || !this.shown) return;
    const [x, y] = this.local(e);
    this.pointer = [x, y];
    if (this.mode !== "build") return;
    const drag = this.drag;
    if (!drag) {
      const knob = this.onKnob(x, y);
      const part = knob ? this.chosen : this.partAt(x, y);
      const inside = this.dish.rimGap(this.shown.p, x, y, this.now(), SEED) < 14;
      this.point(part, inside, part < 0 && inside ? jointAt(this.dish, this.shown.p, x, y, GRAB_JOINT) : -1);
      return;
    }
    if (drag.pointer !== e.pointerId || drag.type === "new") return;
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < STILL) return;
    drag.moved = true;
    if (drag.type === "knob") this.moveKnob(drag, x, y);
    else if (drag.type === "joint") this.moveJoint(drag, x, y);
    else this.movePlaced(drag, x, y);
  }

  /** @param {Extract<Drag, { type: "move" }>} drag @param {number} x @param {number} y */
  movePlaced(drag, x, y) {
    const dish = /** @type {DishView} */ (this.dish);
    const p = /** @type {{ p: Phenotype }} */ (this.shown).p;
    drag.x = x;
    drag.y = y;
    // The hold eases out as it goes, so by the time it has travelled the part is under the pointer.
    drag.grab *= 0.9;
    drag.off = dish.rimGap(p, x, y, this.now(), SEED) > OFF_GAP;
    if (!drag.off) {
      const a = this.toAxis(Math.atan2(Math.sin(dish.angleAt(p, x, y) + drag.grab), Math.cos(dish.angleAt(p, x, y) + drag.grab)));
      movePart(this.layout, drag.k, a);
      if (Math.abs(a - drag.lastAngle) > 0.05) {
        this.sounds?.drag(TIMBRE[drag.kind], Math.abs(a) / Math.PI, 200);
        drag.lastAngle = a;
      }
    }
    this.touch();
  }

  /** @param {Extract<Drag, { type: "knob" }>} drag @param {number} x @param {number} y */
  moveKnob(drag, x, y) {
    const { size, turn, limit } = knobTo(/** @type {DishView} */ (this.dish), /** @type {{ p: Phenotype }} */ (this.shown).p, this.layout, drag.k, this.now(), SEED, x, y);
    resizePart(this.layout, drag.k, size);
    turnPart(this.layout, drag.k, turn);
    if (limit > 0.05) this.sounds?.stretch(limit);
    else this.sounds?.drag(TIMBRE[drag.kind], 1 - sizeAt(this.layout, drag.k) / 2, 200);
    this.touch();
  }

  /** @param {Extract<Drag, { type: "joint" }>} drag @param {number} x @param {number} y */
  moveJoint(drag, x, y) {
    const dish = /** @type {DishView} */ (this.dish);
    const p = /** @type {{ p: Phenotype }} */ (this.shown).p;
    const unit = dish.scale * p.radius;
    // Aside bends the body there; the ends pull out along it too. A little sideways is taken for none.
    const aside = (drag.y - y) / unit;
    const by = Math.abs(aside) < 0.05 ? 0 : aside;
    for (let i = 0; i < SPINE_JOINTS; i++) {
      // The joints beside it come along part of the way, so the body curves rather than kinks.
      const bend = drag.bends[i] + by * (CARRY[Math.abs(i - drag.j)] ?? 0);
      shapeJoint(this.layout, i, widthAt(this.layout, i), Math.abs(bend) < 0.04 ? 0 : bend);
    }
    let past = Math.max(0, Math.abs(drag.bends[drag.j] + by) - JOINT_BEND);
    if (drag.j === 0 || drag.j === SPINE_JOINTS - 1) {
      const out = ((drag.j === 0 ? drag.x - x : x - drag.x) / unit) * 0.9;
      const length = drag.length + out;
      this.layout[L.length] = Math.max(0, Math.min(1, length));
      past = Math.max(past, -length, length - 1);
    }
    if (past > 0.08) this.sounds?.stretch(past);
    else this.sounds?.drag("jet", this.layout[L.length], 150);
    this.touch();
  }

  /**
   * @param {PointerEvent} e
   * @param {boolean} [cancelled]
   */
  release(e, cancelled = false) {
    const drag = this.drag;
    if (!drag || drag.pointer !== e.pointerId || drag.type === "new") return;
    this.drag = null;
    const marks = /** @type {HTMLCanvasElement} */ (this.marks);
    if (marks.hasPointerCapture(e.pointerId)) marks.releasePointerCapture(e.pointerId);
    if (cancelled) {
      this.cancel();
      return;
    }
    if (!drag.moved) {
      // A click changes nothing, but chooses the part.
      this.undo.pop();
      if (drag.type === "move") this.chosen = drag.k;
      this.refreshTools();
      return;
    }
    if (drag.type === "move") {
      if (drag.off) {
        this.takeOff(drag.k);
        return;
      }
      // A part from the middle line gains its mirror as it leaves it; one that stood alone on a flank stays so.
      this.chosen = settlePart(this.layout, drag.k, this.mirror && !drag.alone);
      this.sounds?.drop(TIMBRE[drag.kind], Math.abs(angleAt(this.layout, this.chosen)) / Math.PI, false);
    } else if (drag.type === "knob") this.sounds?.drop(TIMBRE[drag.kind], 0.5, false);
    else this.sounds?.drop("jet", drag.j / (SPINE_JOINTS - 1), false);
    this.refresh();
    this.move(e);
  }

  /**
   * The wheel over a part resizes it, over a joint of the spine swells or slims the body there.
   * @param {WheelEvent} e
   */
  wheel(e) {
    if (this.mode !== "build" || this.drag || !this.shown) return;
    const k = this.hover >= 0 ? this.hover : this.joint < 0 ? this.chosen : -1;
    if (k < 0 && this.joint < 0) return;
    e.preventDefault();
    const by = Math.exp(Math.max(-WHEEL_MOST, Math.min(WHEEL_MOST, -e.deltaY * WHEEL)));
    const what = k >= 0 ? `part ${k}` : `joint ${this.joint}`;
    const now = performance.now();
    if (this.wheeled.what !== what || now - this.wheeled.at > WHEEL_REST) this.remember();
    this.wheeled = { at: now, what };
    if (k >= 0) {
      resizePart(this.layout, k, sizeAt(this.layout, k) * by);
      this.chosen = k;
      this.sounds?.drag(TIMBRE[kindAt(this.layout, k)], 1 - sizeAt(this.layout, k) / 2, 200);
    } else {
      const j = this.joint;
      const width = widthAt(this.layout, j) * by;
      for (let i = 0; i < SPINE_JOINTS; i++) shapeJoint(this.layout, i, widthAt(this.layout, i) * by ** (CARRY[Math.abs(i - j)] ?? 0), bendAt(this.layout, i));
      if (width > JOINT_WIDTH.max || width < JOINT_WIDTH.min) this.sounds?.stretch(0.3);
      else this.sounds?.drag("jet", 1 - width / 2, 150);
    }
    this.touch();
  }

  /**
   * A double click puts a part back to its ordinary size, pointing straight out, or a joint back to the oval.
   * @param {MouseEvent} e
   */
  reset(e) {
    if (this.mode !== "build" || !this.shown || !this.dish) return;
    const [x, y] = this.local(e);
    const k = this.onKnob(x, y) ? this.chosen : this.partAt(x, y);
    const j = k < 0 ? jointAt(this.dish, this.shown.p, x, y, GRAB_JOINT) : -1;
    if (k < 0 && j < 0) return;
    this.remember();
    if (k >= 0) {
      resizePart(this.layout, k, 1);
      turnPart(this.layout, k, 0);
    } else shapeJoint(this.layout, j, 1, 0);
    this.sounds?.shimmer();
    this.refresh();
  }

  /**
   * Take a placed part (and its mirror) off the cell; a cell always keeps a mouth. The design was remembered
   * before the drag or key that led here.
   * @param {number} k
   */
  takeOff(k) {
    const kind = kindAt(this.layout, k);
    const mouth = kind === PART.filter || kind === PART.jaw;
    const mouths = countKind(this.layout, PART.filter) + countKind(this.layout, PART.jaw);
    if (mouth && mouths - (partnerOf(this.layout, k) >= 0 ? 2 : 1) < 1) {
      this.cancel();
      this.sounds?.refuse();
      this.say("A cell needs a mouth: place another first.");
      return;
    }
    removePart(this.layout, k);
    // An offer taken only by dragging its kind on goes back if no copy is left.
    if (countKind(this.layout, kind) === 0) {
      for (const o of [...this.implicit]) {
        if (offerForKind(kind, /** @type {PendingDesign} */ (this.design).offers[o])) {
          this.implicit.delete(o);
          this.taken.delete(o);
        }
      }
    }
    this.sounds?.lose();
    this.chosen = -1;
    this.point(-1, false, -1);
    this.refresh();
  }

  /** @param {KeyboardEvent} e */
  key(e) {
    if (!this.isOpen) return;
    const key = e.key.toLowerCase();
    const k = this.chosen >= 0 ? this.chosen : this.hover;
    if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
      e.preventDefault();
      if (key === "y" || e.shiftKey) this.forward();
      else this.back();
    } else if ((e.key === "Delete" || e.key === "Backspace") && k >= 0 && !this.drag) {
      e.preventDefault();
      this.remember();
      this.takeOff(k);
    } else if (e.key === "Enter" && !(/** @type {HTMLElement | null} */ (e.target)?.closest?.("button"))) {
      e.preventDefault();
      this.done();
    } else if (e.key === "Escape") {
      if (this.mode === "swim") this.setMode("build");
      this.chosen = -1;
    } else if ((key === "q" || key === "e") && k >= 0 && !this.drag && this.mode === "build") {
      this.remember();
      turnPart(this.layout, k, turnAt(this.layout, k) + (key === "q" ? -KEY_TURN : KEY_TURN));
      this.chosen = k;
      this.refresh();
    } else if (key === "c" && this.mode === "swim") this.dash();
    else if (key === "c" && k >= 0 && this.mode === "build" && !e.ctrlKey && !e.metaKey) this.copy(k);
    else if (key === "t") this.setMode(this.mode === "swim" ? "build" : "swim");
    else if (key === "m") this.setMirror(!this.mirror);
    else if (key === "p") this.setMode(this.mode === "paint" ? "build" : "paint");
    e.stopPropagation();
  }

  // ---------------------------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------------------------

  /** A dash with the jet, while the design is tried out. */
  dash() {
    if (!this.shown || !(this.shown.p.jet > 0)) return;
    if (this.swim.dash(this.trialStats().speed)) this.sounds?.drop("jet", 0.2, false);
  }

  /** The design swimming in the dish. @param {number} now */
  drawSwim(now) {
    const dish = /** @type {DishView} */ (this.dish);
    const { p } = /** @type {{ p: Phenotype }} */ (this.shown);
    const swim = this.swim;
    const dt = Math.min(0.05, Math.max(0, (now - (this.swamAt ?? now)) / 1000));
    this.swamAt = now;
    const glass = Math.min(dish.width, dish.height) * GLASS;
    const scale = glass / swim.room;
    const aim = this.pointer ? { x: (this.pointer[0] - dish.cx) / scale, y: (this.pointer[1] - dish.cy) / scale } : null;
    const ate = swim.ateAt;
    // In steps short enough that a quick turner does not overshoot.
    swim.step(dt, aim, p, this.trialStats(), this.layout);
    if (swim.ateAt !== ate) this.sounds?.drop("eyes", 0.5, false);
    this.beat = (this.beat ?? 0) + dt * (6 + 14 * swim.effort);
    const jet = Math.max(0, 1 - (swim.time - swim.dashedAt) / 0.6);
    const many = (p.cells ?? 1) > 1;
    const eating = mouthful(swim.time - swim.ateAt, this.eating);
    dish.renderSwim((now - this.start) / 1000, swim, glass, {
      beat: this.beat + jet * 6,
      stroke: 0.7 + 0.35 * swim.effort + 0.9 * jet,
      jetPulse: jet,
      bite: eating.jaw,
      grip: eating.grip,
      yearn: eating.tug * 0.9,
      mood: eating.shut > 0.5 ? "blink" : swim.time - swim.ateAt < 0.9 ? "happy" : "",
      gaze: aim ? Math.atan2(aim.y - swim.y, aim.x - swim.x) - swim.heading : NaN,
      ripple: many ? 0.1 * (0.25 + swim.effort) : 0,
      bend: many ? Math.max(-0.6, Math.min(0.6, swim.turning * 0.35)) : 0,
    });
    const canvas = /** @type {HTMLCanvasElement} */ (this.marks);
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    const dpr = canvas.width / Math.max(1, dish.width);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dish.width, dish.height);
    // Its wake: rings on the water, behind it.
    for (const ring of swim.rings) {
      const age = (swim.time - ring.at) / RING_SECONDS;
      ctx.strokeStyle = `rgba(235, 248, 255, ${(0.4 * (1 - age) ** 2).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(dish.cx + ring.x * scale, dish.cy + ring.y * scale, p.radius * scale * (1 + 1.6 * Math.sqrt(age)), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /**
   * The ring that runs out from the body as a change is applied.
   * @param {CanvasRenderingContext2D} ctx
   * @param {DishView} dish
   * @param {Phenotype} p
   * @param {number} t the dish's clock, seconds
   * @param {number} now
   */
  drawPulse(ctx, dish, p, t, now) {
    const u = (now - this.pulsedAt) / 1000 / PULSE_SECONDS;
    if (!(u >= 0 && u < 1)) return;
    ctx.strokeStyle = `rgba(255, 244, 190, ${(0.9 * (1 - u) ** 2).toFixed(3)})`;
    ctx.lineWidth = 2 + 7 * (1 - u);
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) {
      const [x, y] = dish.rimPoint(p, (k / 48) * Math.PI * 2, t, SEED, 1 + 0.55 * u);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  /** @param {number} now */
  draw(now) {
    const dish = this.dish;
    if (!dish) return;
    if (this.stale) this.refresh();
    if (!this.shown) return;
    if (this.mode === "swim") {
      this.drawSwim(now);
      return;
    }
    const t = (now - this.start) / 1000;
    const drag = this.drag;
    // While a new part is held over the membrane, or a placed one off it, the dish shows the result.
    let p = this.shown.p;
    let layout = this.layout;
    if (drag?.type === "new" && drag.snapped) {
      layout = new Float32Array(this.layout);
      const taken = new Set(this.taken);
      if (drag.offer >= 0) taken.add(drag.offer);
      if (addPart(layout, drag.kind, drag.angle, this.mirror) < 0) addPart(layout, drag.kind, drag.angle, false);
      const d = /** @type {PendingDesign} */ (this.design);
      p = expressCell(designedGenome(d.base, d.size, [...taken].sort((a, b) => a - b).map((k) => d.offers[k])), layout);
    } else if (drag?.type === "move" && drag.off) {
      layout = new Float32Array(this.layout);
      removePart(layout, drag.k);
      p = expressCell(this.shown.genome, layout);
    }
    dish.setCell(p, SEED);
    // It watches the pointer.
    const at = this.drag ? [this.drag.x, this.drag.y] : this.pointer;
    const [f, r] = at ? dish.toCell(at[0], at[1]) : [0, 0];
    dish.render(t, { gaze: at ? Math.atan2(r, f) : NaN });
    this.showPart();

    const canvas = /** @type {HTMLCanvasElement} */ (this.marks);
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    const dpr = canvas.width / Math.max(1, dish.width);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dish.width, dish.height);
    if (this.mode !== "build") return;
    this.drawPulse(ctx, dish, p, t, now);
    const held = drag?.type === "move" || drag?.type === "new";
    drawHandles(ctx, dish, p, layout, t, SEED, {
      hover: drag || layout !== this.layout ? -1 : this.hover,
      lit: drag ? -1 : this.lit,
      chosen: held || layout !== this.layout ? -1 : this.chosen,
      holding: drag?.type === "knob",
      spine: drag ? drag.type === "joint" : this.overBody && this.hover < 0,
      joint: drag?.type === "joint" ? drag.j : this.joint,
      axis: drag && held && (drag.type === "new" ? drag.snapped : !drag.off) ? 1 : 0,
      off: drag?.type === "move" && drag.off ? { x: drag.x, y: drag.y } : null,
    });
  }
}

/**
 * A tile's level as filled pips, out of `most` (0: only the filled ones show).
 * @param {HTMLElement} tile @param {number} level @param {number} most
 */
function pips(tile, level, most) {
  const el = /** @type {HTMLElement} */ (tile.querySelector(".tile-pips"));
  const all = level > 0 ? Math.max(level, most) : 0;
  const key = `${level}/${all}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.innerHTML = Array.from({ length: all }, (_, k) => `<i${k < level ? "" : ' class="empty"'}></i>`).join("");
}

/**
 * What each palette picture shows: one copy of the kind by itself, pointing up, framed on it. A pseudopod is
 * the body's own flesh, so its picture has the body in it.
 * @returns {{ key: string, p: Phenotype, seed: number, centre: number, half: number, body?: boolean }[]}
 */
function iconParts() {
  // Each is found wherever it stands on the body, and framed close; a pseudopod with the body it flows from.
  const framed = (/** @type {number} */ kind) => (kind === PART.pod ? { centre: 1.25, half: 1.35, body: true } : { centre: 0.9, half: 2.8 });
  return KINDS.map((k, kind) => {
    const g = iconGenome();
    // An organ shows only in a body of many cells.
    if (k.organ) Object.entries({ size: 0.9, adhesion: 0.6, differentiation: 0.6 }).forEach(([key, v]) => (g[G[key]] = v));
    if (k.gene >= 0) g[k.gene] = Math.max(g[k.gene], kind === PART.jaw ? 0.9 : k.works + (1 - k.works) * 0.5);
    const lay = plainPlan();
    // Muscle shows best as the pair of flanks it works on.
    if (kind === PART.muscle) addPart(lay, kind, Math.PI / 2, true);
    else addPart(lay, kind, 0, false);
    // Their strands are finer than a tile can show at an ordinary size.
    if (kind === PART.muscle || kind === PART.nerve) resizePart(lay, 0, PART_SIZE.max);
    return { key: k.key, p: expressCell(g, lay), seed: SEED + kind, ...framed(kind) };
  });
}

/** The one picture of the body's own that a cell shows best: a theca's plates (the rest are `BODY_PICTURES`). */
function iconBodies() {
  const g = iconGenome();
  g[G.membrane] = 0.85;
  return [{ key: "body-wall", p: expressCell(g, plainPlan()), seed: SEED + 20, centre: 0, half: 1.4, body: true }];
}

/** A neutral genome for the palette's pictures: no parts of its own, a pale cream body. */
function iconGenome() {
  const g = createGenome();
  for (const k of ["flagella", "cilia", "pseudopods", "spines", "extrusomes", "toxin", "jet", "horns", "grasp", "limbGirth", "intellect", "differentiation", "limbs", "membrane", "chlorophyll", "carotenoid"]) g[G[k]] = 0;
  g[G.size] = 0.4;
  g[G.senses] = 0.5;
  g[G.headSize] = 0.4;
  g[G.diet] = 0.2;
  return g;
}

/** A plan with no parts, painted a pale cream. */
function plainPlan() {
  const lay = new Float32Array(LAYOUT_SIZE);
  lay.fill(1, L.widths, L.widths + SPINE_JOINTS);
  lay[L.length] = 0.2;
  lay[L.hue] = 0.1;
  lay[L.saturation] = 0.45;
  lay[L.lightness] = 0.7;
  lay[L.pattern] = 0.1;
  lay[L.patternScale] = 0.5;
  lay[L.patternHue] = 0.5;
  return lay;
}
