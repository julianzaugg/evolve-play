// @ts-check
// The editor's frame for anything built out of pieces, laid out as Spore's was: a palette, the thing on show, its
// handles, undo, mirror and ring, the wheel, a painter and a shelf of designs. The ship editor and the building
// editor are this with their own pieces (docs/design/ship-editor.md, docs/design/building-editor.md).

import * as THREE from "three";
import { astride, carry, copiesOf, fromCopy, hubOf, restingOn, settle, tidy, wayFrom, without } from "../../core/build/pieces.js";
import { NO_TURN, about, add, cross, dot, mul, sub, turned, unit } from "../../core/build/turn.js";
import { icon } from "../creature-editor/icons.js";
import { pieceHandles, pulled, sized } from "./piece-handles.js";
import { buildIcon } from "./build-icons.js";

/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../../core/build/turn.js").Vec3} Vec3 */
/** @typedef {import("./piece-handles.js").PieceHandle} PieceHandle */
/** @typedef {import("../../render/build/piece-view.js").PieceView} PieceView */
/** @typedef {import("./piece-handles.js").DialledKind & { tab: string, name: string, note: string }} Kind */

/** Pixels a press may wander before it is a drag. */
const SLOP = 4;
const UNDO_MOST = 200;

/** @param {string} tag @param {string} [cls] @param {string} [text] */
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
/** @param {string} label @param {string} markup @param {string} cls @param {() => void} press */
export function iconButton(label, markup, cls, press) {
  const b = /** @type {HTMLButtonElement} */ (el("button", cls));
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  b.innerHTML = markup;
  b.addEventListener("click", () => {
    b.blur();
    press();
  });
  return b;
}

/**
 * What the pointer has in hand.
 * @typedef {object} Drag
 * @property {"piece" | "handle"} what
 * @property {number} x where it was pressed, CSS pixels in the canvas
 * @property {number} y
 * @property {boolean} live whether it has moved enough to count
 * @property {Piece} was the piece as it was taken
 * @property {readonly Piece[]} base every piece as it was
 * @property {boolean} fresh whether the piece comes from the palette
 * @property {boolean} off whether letting go here takes it away
 * @property {PieceHandle} [handle]
 * @property {number} [from] the pull, or the angle, when the handle was taken
 * @property {number} [turned] what a ring has turned through so far
 * @property {ReadonlySet<number>} except what the pointer sees through
 */

/** What is built: any design made of pieces, with a name. @typedef {{ readonly pieces: readonly Piece[], readonly name: string }} Built */
/** A way to look at the thing: `play` for the one it is tried out in. `markup` is its icon, when `glyph` alone does not name one. @typedef {{ key: string, label: string, glyph: string, markup?: string }} Mode */

/**
 * An editor of things built of pieces. Pieces are dragged from the palette onto the thing, drawn out and turned by
 * handles, and painted. What a piece is, how the thing is shown and what may be done with it when it is ready are for
 * the editor of each thing to say (`ShipEditor`, `BuildingEditor`): the methods under "For each editor to say".
 * It edits a design and nothing else.
 * @template {Built} D
 */
export class BuildEditor {
  /**
   * @param {HTMLElement} root
   * @param {D} design
   * @param {{ sounds?: import("../../audio/yard-sounds.js").YardSounds | null, tabs: readonly { key: string, label: string }[] }} o
   */
  constructor(root, design, { sounds = null, tabs }) {
    this.root = root;
    this.sounds = sounds;
    this.isOpen = false;
    root.hidden = true;
    root.classList.add("ce", "se");
    this.tabList = tabs;
    /** @type {PieceView | null} */
    this.view = null;
    /** @type {D} */
    this.design = design;
    /** @type {D[]} */
    this.past = [this.design];
    this.at = 0;
    this.picked = -1;
    /** Which of its copies was picked. */
    this.copy = 0;
    this.hover = -1;
    /** "build", "paint", or the one the thing is tried out in. */
    this.mode = "build";
    this.tab = tabs[0].key;
    /** How a new piece comes: a pair, alone, or a ring. */
    this.sym = 1;
    this.axes = false;
    /** @type {Drag | null} */
    this.drag = null;
    /** Who opened it, and what they want with it. @type {any} */
    this.session = null;
    this.pointer = { x: 0, y: 0, over: false };
    /** @type {Set<string>} */
    this.keys = new Set();
    this.surveyIn = 0;
    this.build();
  }

  // ---- For each editor to say ----------------------------------------------------------------------------------

  /** What the pieces are. @param {string} kind @returns {Kind} */
  kindOf(kind) {
    throw new Error(`no piece ${kind}`);
  }
  /** The kinds under a tab. @param {string} _tab @returns {readonly Kind[]} */
  kindsOf(_tab) {
    return [];
  }
  /** How they are set out: under headings, or all together. @param {string} tab @returns {readonly { label: string, kinds: readonly Kind[] }[]} */
  groupsOf(tab) {
    return [{ label: "", kinds: this.kindsOf(tab) }];
  }
  /** What a kind is good for, in a few words. @param {string} _kind */
  gifts(_kind) {
    return "";
  }
  /** Why a kind cannot be used yet, "" when it can. @param {string} _kind */
  closed(_kind) {
    return "";
  }
  /** The most pieces it may have. */
  get most() {
    return 80;
  }
  /** Sizes a piece may be. @returns {import("./piece-handles.js").Limits} */
  get limits() {
    return { solid: [0.12, 4.6], fitting: [0.18, 2] };
  }
  /** @returns {{ thing: string, name: string, done: string, cancel: string, shelf: string, shelfTip: string, full: string, off: string }} */
  get words() {
    return { thing: "thing", name: "Name", done: "Done", cancel: "Leave it as it was", shelf: "Kept", shelfTip: "", full: "It holds no more pieces", off: "Not on it yet" };
  }
  /** Besides building and painting. @returns {Mode} */
  get playMode() {
    return { key: "play", label: "Try it", glyph: "drive" };
  }
  /** @returns {PieceView} */
  makeView() {
    throw new Error("no view");
  }
  /** Panels of its own. */
  furnish() {}
  /** @returns {{ toggle: (open?: boolean) => void, open: boolean }} */
  makeShelf() {
    throw new Error("no shelf");
  }
  makePainter() {}
  /** A kind's picture for the palette. @param {string} _kind @returns {HTMLCanvasElement} */
  pictureOf(_kind) {
    return document.createElement("canvas");
  }
  restPictures() {}
  /** Whatever it must be to be finished; the first is said. @returns {readonly string[]} */
  faults() {
    return [];
  }
  /** The finished design goes to who asked for it. @param {D} _d @param {any} _session */
  handOver(_d, _session) {}
  /** Everything beside it that follows from the design. */
  showState() {}
  showPaint() {}
  /** The view when it is opened, or the design has settled. @param {boolean} _first */
  reframe(_first) {}
  /** @param {boolean} _on */
  setPlay(_on) {}
  /** @param {number} _dt */
  play(_dt) {}
  /** Pieces with one of them changed: what rests on it goes along. @param {readonly Piece[]} pieces @param {Piece} now @returns {Piece[]} */
  carried(pieces, now) {
    return carry(pieces, now, (kind) => this.kindOf(kind));
  }
  /**
   * A piece set down on another.
   * @param {Piece} was @param {Kind} k
   * @param {{ point: Vec3, normal: Vec3, on: number, sym: number, hub?: [number, number] }} spot
   * @param {boolean} _fresh whether it comes from the palette
   * @returns {Piece}
   */
  settled(was, k, spot, _fresh) {
    return settle(was, k, spot);
  }
  /** Pieces the pointer sees through while this one is in hand. @param {Piece} _was @param {readonly Piece[]} _base @returns {Iterable<number>} */
  seesThrough(_was, _base) {
    return [];
  }
  /** Where it goes when it is over nothing of the thing; null leaves it hanging. @param {Piece} _was @param {Kind} _k @param {number} _x @param {number} _y @param {boolean} _fresh @returns {Piece | null} */
  onGround(_was, _k, _x, _y, _fresh) {
    return null;
  }

  // ---- Layout ----------------------------------------------------------------------------------------------

  build() {
    const { root } = this;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "ce-view";
    this.canvas.setAttribute("aria-label", `The ${this.words.thing} being built`);
    this.palette = el("div", "ce-palette");
    const strip = el("div", "ce-strip");
    strip.setAttribute("role", "tablist");
    /** @type {Record<string, HTMLButtonElement>} */
    this.tabs = {};
    for (const t of this.tabList) {
      const b = iconButton(t.label, buildIcon(t.key), "ce-tab", () => this.setTab(t.key));
      b.setAttribute("role", "tab");
      this.tabs[t.key] = b;
      strip.append(b);
    }
    this.strip = strip;
    this.grid = el("div", "ce-grid");
    this.painter = el("div", "ce-grid paint");
    this.palette.append(strip, this.grid, this.painter);

    const modes = el("div", "ce-modes");
    /** @type {Record<string, HTMLButtonElement>} */
    this.modeButtons = {};
    for (const { key, label, glyph, markup } of /** @type {Mode[]} */ ([{ key: "build", label: "Build", glyph: "build" }, this.playMode, { key: "paint", label: "Paint", glyph: "paint" }])) {
      const b = iconButton(label, markup ?? icon(glyph), `ce-mode ${glyph}`, () => this.setMode(key));
      modes.append(b);
      this.modeButtons[key] = b;
    }

    const bottom = el("div", "ce-bottom");
    const left = el("div", "se-hangarbar");
    this.shelfButton = /** @type {HTMLButtonElement} */ (el("button", "se-plain", this.words.shelf));
    this.shelfButton.type = "button";
    this.shelfButton.title = this.words.shelfTip;
    this.shelfButton.addEventListener("click", () => this.shelf.toggle());
    left.append(this.shelfButton);
    this.nameInput = /** @type {HTMLInputElement} */ (el("input", "ce-name"));
    this.nameInput.type = "text";
    this.nameInput.maxLength = 24;
    this.nameInput.spellcheck = false;
    this.nameInput.setAttribute("aria-label", this.words.name);
    this.nameInput.addEventListener("change", () => {
      const name = this.nameInput.value.trim();
      if (name && name !== this.design.name) this.commit({ ...this.design, name });
      this.nameInput.value = this.design.name;
    });
    this.undoButton = iconButton("Undo (Ctrl+Z)", icon("undo"), "ce-small", () => this.undo(-1));
    this.redoButton = iconButton("Redo (Ctrl+Shift+Z)", icon("redo"), "ce-small", () => this.undo(1));
    // How the piece in hand, or the next one, comes.
    this.symBox = el("div", "se-sym");
    this.symBox.setAttribute("role", "group");
    this.symBox.setAttribute("aria-label", "How many");
    this.symButtons = {
      one: iconButton("One only", buildIcon("one"), "ce-small", () => this.setSym(0)),
      pair: iconButton("On both sides (M)", buildIcon("pair"), "ce-small", () => this.setSym(1)),
      ring: iconButton("In a ring", buildIcon("ring"), "ce-small", () => this.setSym(this.symNow() >= 3 ? this.symNow() : 5)),
    };
    this.fewer = iconButton("One fewer in the ring", "−", "ce-small se-step", () => this.setSym(Math.max(3, this.symNow() - 1)));
    this.count = el("span", "se-count");
    this.more = iconButton("One more in the ring", "+", "ce-small se-step", () => this.setSym(Math.min(12, this.symNow() + 1)));
    this.symBox.append(this.symButtons.one, this.symButtons.pair, this.symButtons.ring, this.fewer, this.count, this.more);
    this.pieceBox = el("div", "se-piece");
    this.flipButton = iconButton("Turn it end for end (F)", buildIcon("flip"), "ce-small", () => this.flip());
    this.copyButton = iconButton("Another like it (C)", buildIcon("copy"), "ce-small", () => this.duplicate());
    this.binButton = iconButton("Take it off (Delete)", buildIcon("bin"), "ce-small", () => this.remove());
    this.pieceBox.append(this.flipButton, this.copyButton, this.binButton);
    const middle = el("div", "ce-middle");
    middle.append(this.nameInput, this.undoButton, this.redoButton, this.symBox, this.pieceBox);
    const ending = el("div", "ce-ending");
    this.cancelButton = iconButton(this.words.cancel, icon("cancel"), "ce-end cancel", () => this.cancel());
    this.doneButton = iconButton(this.words.done, icon("done"), "ce-end done", () => this.finish());
    ending.append(this.cancelButton, this.doneButton);
    bottom.append(left, middle, ending);

    this.shelfBox = el("div", "se-hangar");
    this.shelf = this.makeShelf();
    this.makePainter();
    this.tip = el("div", "ce-tip");
    this.tip.setAttribute("role", "status");
    this.note = el("div", "se-note");
    this.note.setAttribute("role", "status");
    this.flyHint = el("div", "ce-drivehint");
    this.flyHint.innerHTML = this.playHint;
    this.carry = el("div", "se-carry");
    root.append(this.canvas, this.palette, modes, bottom, this.shelfBox, this.tip, this.note, this.flyHint, this.carry);
    this.furnish();
  }

  /** Which keys do what while it is tried out, as markup. */
  get playHint() {
    return "";
  }

  /** One kind in the palette. @param {Kind} p */
  tile(p) {
    const b = /** @type {HTMLButtonElement} */ (el("button", "ce-tile"));
    b.type = "button";
    b.dataset.kind = p.kind;
    b.setAttribute("aria-label", p.name);
    b.append(this.pictureOf(p.kind));
    const closed = this.closed(p.kind);
    b.classList.toggle("se-closed", !!closed);
    b.setAttribute("aria-disabled", String(!!closed));
    b.addEventListener("pointerdown", (e) => this.tileDown(e, p.kind));
    b.addEventListener("pointerenter", (e) => this.tell(p.name, closed || this.gifts(p.kind), e));
    b.addEventListener("pointerleave", () => this.tell(""));
    // By keyboard: it goes on by itself.
    b.addEventListener("click", (e) => {
      if (e.detail === 0) this.addAtMiddle(p.kind);
    });
    return b;
  }

  /** @param {string} key */
  setTab(key) {
    this.tab = key;
    for (const [k, b] of Object.entries(this.tabs)) b.setAttribute("aria-selected", String(k === key));
    this.grid.replaceChildren(...this.groupsOf(key).flatMap(({ label, kinds }) => [...(label ? [el("h3", "se-head", label)] : []), ...kinds.map((p) => this.tile(p))]));
    this.restPictures();
    this.grid.scrollTop = 0;
    this.sounds?.tap();
  }

  get playing() {
    return this.mode === this.playMode.key;
  }

  /** @param {string} mode */
  setMode(mode) {
    if (this.drag) return;
    this.mode = mode;
    this.shelf.toggle(false);
    for (const [k, b] of Object.entries(this.modeButtons)) b.setAttribute("aria-pressed", String(k === mode));
    this.root.classList.toggle("ce-driving", this.playing);
    this.root.classList.toggle("ce-painting", mode === "paint");
    this.grid.hidden = mode === "paint";
    this.painter.hidden = mode !== "paint";
    this.setPlay(this.playing);
    if (this.playing) {
      this.pick(-1);
      this.canvas.focus();
    }
    this.keys.clear();
    this.fitView();
    this.refresh();
  }

  fitView() {
    if (!this.view) return;
    const w = this.palette.getBoundingClientRect().width;
    const h = this.canvas.clientHeight || 1;
    this.view.setFree(this.playing ? { left: 0, right: 0, top: 0, bottom: 0 } : { left: Math.min(w, 0.62 * (this.canvas.clientWidth || 1)), right: Math.min(190, 0.16 * this.canvas.clientWidth), top: 0, bottom: Math.min(60, h * 0.1) });
  }

  // ---- Opening and closing ---------------------------------------------------------------------------------------

  /** @param {any} session who asks, and the `design` to begin with; the editor of each thing says what else is in it */
  open(session) {
    this.session = session;
    this.isOpen = true;
    this.root.hidden = false;
    this.design = session.design;
    this.past = [this.design];
    this.at = 0;
    this.picked = this.hover = -1;
    if (!this.view) {
      this.view = this.makeView();
      this.view.hooks.push((dt) => this.frame(dt));
    }
    this.stop = new AbortController();
    const on = { signal: this.stop.signal };
    // Taken before the camera sees them, when they are for the thing.
    this.canvas.addEventListener("pointerdown", (e) => this.canvasDown(e), { capture: true, ...on });
    this.canvas.addEventListener("wheel", (e) => this.wheel(e), { capture: true, passive: false, ...on });
    this.canvas.addEventListener("pointerleave", () => (this.pointer.over = false), on);
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault(), on);
    window.addEventListener("pointermove", (e) => this.move(e), on);
    window.addEventListener("pointerup", (e) => this.release(e), on);
    window.addEventListener("pointercancel", (e) => this.release(e), on);
    window.addEventListener("keydown", (e) => this.key(e), { capture: true, ...on });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
      e.stopPropagation();
    }, { capture: true, ...on });
    window.addEventListener("blur", () => this.keys.clear(), on);
    window.addEventListener("resize", () => this.fitView(), on);
    this.nameInput.value = this.design.name;
    this.setTab(this.tab);
    this.setMode("build");
    this.view.set(this.design);
    this.reframe(true);
    this.view.start();
    this.refresh();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.session = null;
    this.stop?.abort();
    this.view?.stop();
    this.drop();
    this.restPictures();
    this.root.hidden = true;
    this.tell("");
  }

  finish() {
    const { session } = this;
    if (!session || this.drag) return;
    const [fault] = this.faults();
    if (fault) return this.say(fault);
    const name = this.nameInput.value.trim() || this.design.name;
    const d = name === this.design.name ? this.design : { ...this.design, name };
    this.sounds?.launch();
    this.close();
    this.handOver(d, session);
  }

  cancel() {
    const { session } = this;
    if (this.drag) return;
    this.close();
    session?.onCancel?.();
  }

  // ---- The design --------------------------------------------------------------------------------------------------

  /** The picked piece. @returns {Piece | null} */
  get piece() {
    return this.design.pieces.find((p) => p.id === this.picked) ?? null;
  }

  nextId() {
    return this.design.pieces.reduce((m, p) => Math.max(m, p.id + 1), 0);
  }

  /** Show a design without making a step of it. @param {D} d */
  try_(d) {
    this.design = d;
    this.view?.set(d);
    this.surveyIn = Math.min(this.surveyIn, 0.06);
  }

  /** A new state, which undo comes back from. @param {D} d */
  commit(d) {
    this.past.length = this.at + 1;
    if (this.past[this.at] !== d) this.past.push(d);
    if (this.past.length > UNDO_MOST) this.past.shift();
    this.at = this.past.length - 1;
    this.try_(d);
    this.reframe(false);
    this.refresh();
  }

  /** @param {number} by */
  undo(by) {
    this.flushWheel();
    const to = this.at + by;
    if (this.drag || to < 0 || to >= this.past.length) return;
    this.at = to;
    this.try_(this.past[to]);
    this.reframe(false);
    if (!this.piece) this.picked = -1;
    this.nameInput.value = this.design.name;
    this.sounds?.tap();
    this.refresh();
  }

  /** Another design altogether, as one step. @param {D} d */
  replace(d) {
    this.pick(-1);
    this.commit(d);
    this.nameInput.value = d.name;
    this.sounds?.set(0.8);
  }

  /** The picked piece changed, with what rests on it. @param {Piece} p */
  change(p) {
    this.commit({ ...this.design, pieces: this.carried(this.design.pieces, p) });
  }

  /** @param {number} id @param {number} [copy] */
  pick(id, copy = 0) {
    this.flushWheel();
    this.picked = id;
    this.copy = copy;
    this.refresh();
  }

  symNow() {
    const p = this.piece;
    return p ? Math.abs(p.sym) : this.sym;
  }

  /** @param {number} n */
  setSym(n) {
    this.sym = n;
    const p = this.piece;
    if (p && p.sym !== n) {
      const k = this.kindOf(p.kind);
      const under = this.design.pieces.find((q) => q.id === p.on);
      const next = { ...p, sym: n, hub: n >= 3 && under ? hubOf(under) : undefined };
      if (!next.hub) delete next.hub;
      this.change(tidy(next, k));
      this.copy = 0;
    }
    this.sounds?.tap();
    this.refresh();
  }

  flip() {
    const p = this.piece;
    if (!p) return;
    const k = this.kindOf(p.kind);
    // End for end about its own upright, so it stands where it stood.
    const q = about(turned(p.turn, [0, 1, 0]), Math.PI);
    const turn = mul(q, p.turn);
    this.commit({ ...this.design, pieces: this.design.pieces.map((o) => (o === p ? { ...p, turn, ...(k.loft ? {} : { own: mul(p.own ?? NO_TURN, about([0, 1, 0], Math.PI)) }) } : o)) });
    this.sounds?.set(0.4);
  }

  remove() {
    const p = this.piece;
    if (!p) return;
    this.picked = -1;
    this.commit({ ...this.design, pieces: without(this.design.pieces, p.id) });
    this.sounds?.away();
  }

  duplicate() {
    const p = this.piece;
    if (!p || this.full()) return;
    const id = this.nextId();
    const far = this.kindOf(p.kind).loft ? p.size[0] * 0.5 : p.size[0] * 0.8;
    this.picked = id;
    this.commit({ ...this.design, pieces: [...this.design.pieces, { ...p, id, at: [p.at[0] - far, p.at[1], p.at[2]] }] });
    this.sounds?.set(0.4);
  }

  full() {
    if (this.design.pieces.length < this.most) return false;
    this.say(this.words.full);
    return true;
  }

  /** Whether a kind cannot be used yet; if so it is said why. @param {string} kind */
  shut(kind) {
    const why = this.closed(kind);
    if (why) this.say(why);
    return !!why;
  }

  /** A new piece of a kind, not yet anywhere. @param {string} kind @returns {Piece} */
  fresh(kind) {
    const k = this.kindOf(kind);
    return { id: this.nextId(), kind, at: [0, 0, 0], turn: NO_TURN, size: [...k.usual], form: [0, 0, 0], sym: this.sym, on: -1 };
  }

  /** Put a piece on without a pointer: on top of the biggest solid. @param {string} kind */
  addAtMiddle(kind) {
    if (this.shut(kind) || this.full()) return;
    const p = this.fresh(kind);
    const under = this.design.pieces.find((q) => this.kindOf(q.kind).loft);
    const put = under ? this.settled(p, this.kindOf(kind), { point: add(under.at, [0, under.size[1] / 2, 0]), normal: [0, 1, 0], on: under.id, sym: p.sym, hub: hubOf(under) }, true) : this.onMiddle(p);
    this.commit({ ...this.design, pieces: [...this.design.pieces, put] });
    this.pick(put.id);
    this.sounds?.set(0.5);
  }

  /** A first piece, put down without a pointer. @param {Piece} p @returns {Piece} */
  onMiddle(p) {
    return p;
  }

  // ---- The pointer ---------------------------------------------------------------------------------------------------

  /** @param {{ clientX: number, clientY: number }} e */
  where(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** @param {PointerEvent} e @param {string} kind */
  tileDown(e, kind) {
    if (e.button !== 0 || this.shut(kind) || this.full()) return;
    e.preventDefault();
    const { x, y } = this.where(e);
    this.tell("");
    this.flushWheel();
    this.drag = { what: "piece", x, y, live: true, was: this.fresh(kind), base: this.design.pieces, fresh: true, off: true, except: new Set() };
    this.carry.replaceChildren(copyOf(this.pictureOf(kind)));
    this.restPictures();
    document.body.classList.add("ce-grabbing");
    this.sounds?.lift(this.kindOf(kind).loft ? 0.8 : 0.3);
    this.dragPiece(x, y, false);
  }

  /** @param {PointerEvent} e */
  canvasDown(e) {
    this.shelf.toggle(false);
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.button !== 0 || !this.view || this.playing) return;
    this.flushWheel();
    const { x, y } = this.where(e);
    const handle = this.mode === "build" ? /** @type {PieceHandle | null} */ (this.view.handles.pick(x, y)) : null;
    const p = this.piece;
    const take = () => {
      e.stopImmediatePropagation();
      this.canvas.setPointerCapture(e.pointerId);
    };
    if (handle && p) {
      take();
      this.drag = { what: "handle", x, y, live: true, was: p, base: this.design.pieces, fresh: false, off: false, handle, except: new Set(), turned: 0 };
      this.drag.from = handle.shape === "ring" ? this.angleOn(handle, x, y) : this.along(handle, x, y);
      this.view.handles.held = handle.key;
      this.sounds?.lift(0.2);
      return;
    }
    const hit = this.view.pick(x, y);
    if (!hit) {
      // A press beside it turns the view; if it does not move, it lets go of the piece.
      this.letGo = { x, y };
      return;
    }
    take();
    this.pick(hit.id, hit.copy);
    if (this.mode === "paint") return;
    const was = /** @type {Piece} */ (this.piece);
    const except = restingOn(this.design.pieces, was.id);
    except.add(was.id);
    this.drag = { what: "piece", x, y, live: false, was, base: this.design.pieces, fresh: false, off: false, except };
    // With Alt a copy comes away and the first stays.
    if (e.altKey && !this.full()) {
      const twin = { ...was, id: this.nextId() };
      Object.assign(this.drag, { was: twin, fresh: true, except: new Set([twin.id]) });
      this.picked = twin.id;
    }
  }

  /** @param {PointerEvent} e */
  move(e) {
    const { x, y } = this.where(e);
    this.pointer = { x, y, over: e.target === this.canvas };
    const { drag, view } = this;
    if (!drag || !view) return;
    if (!drag.live) {
      if (Math.hypot(x - drag.x, y - drag.y) < SLOP) return;
      drag.live = true;
      document.body.classList.add("ce-grabbing");
      this.sounds?.lift(this.kindOf(drag.was.kind).loft ? 0.8 : 0.3);
    }
    if (drag.what === "piece") this.dragPiece(x, y, e.shiftKey);
    else this.dragHandle(x, y);
  }

  /** @param {number} x @param {number} y @param {boolean} free let it hang where it is held */
  dragPiece(x, y, free) {
    const { drag, view } = this;
    if (!drag || !view) return;
    const { was, base, fresh } = drag;
    const k = this.kindOf(was.kind);
    const box = this.palette.getBoundingClientRect();
    const overPalette = x < box.right - this.canvas.getBoundingClientRect().left && (fresh || x < drag.x - 30 || drag.x > box.right);
    this.carry.style.transform = `translate(${x}px, ${y}px)`;
    const showCarry = fresh && overPalette;
    this.carry.classList.toggle("show", showCarry);
    if (overPalette) {
      drag.off = true;
      if (fresh) this.try_({ ...this.design, pieces: base });
      this.tell(fresh ? "" : "Let go to take it off", "", { clientX: x, clientY: y });
      view.mark.off = fresh ? -1 : was.id;
      return;
    }
    const alone = !base.some((p) => p.id !== was.id);
    const hit = free || alone ? null : this.reach(x, y, new Set([was.id, ...drag.except, ...this.seesThrough(was, base)]));
    /** @type {Piece} */
    let now;
    /** @type {Piece | null} */
    let ground;
    if (hit) {
      const under = /** @type {Piece} */ (base.find((p) => p.id === hit.id));
      const copies = copiesOf(under, this.kindOf(under.kind));
      const c = copies[hit.copy] ?? copies[0];
      // Set down on one of a pair or a ring, it goes on all of them; a ring goes round what it is set on.
      const sym = copies.length > 1 && (under.sym >= 3 || was.sym < 3) ? under.sym : was.sym < 0 ? 0 : was.sym;
      now = this.settled(was, k, { point: fromCopy(c, hit.point), normal: wayFrom(c, hit.normal), on: hit.id, sym, hub: hubOf(under) }, fresh);
      this.copy = hit.copy;
      drag.off = false;
    } else if (!free && (ground = this.onGround(was, k, x, y, fresh))) {
      now = ground;
      this.copy = 0;
      drag.off = false;
    } else {
      // Off it: it hangs in the air, and stays there only when it is meant to.
      const root = was.on === -1 && !fresh;
      const depth = fresh ? [0, 0, 0] : was.at;
      const p = view.onPlane(x, y, depth);
      const from = root ? view.onPlane(drag.x, drag.y, depth) : null;
      /** @type {Vec3} */
      const at = p ? (from ? add(was.at, sub(p, from)) : p) : [...was.at];
      // The hull in the middle stays there: drawn aside it would come apart into two.
      if (was.sym < 3 && (Math.abs(at[2]) < 0.14 || (root && was.sym === 1 && astride(was, k)))) at[2] = 0;
      if (alone && fresh) at.fill(0);
      now = tidy({ ...was, at, on: root ? -1 : free ? was.on : -1, sym: was.sym >= 3 && fresh ? 1 : was.sym }, k);
      drag.off = !(free || root || alone);
      this.copy = 0;
    }
    this.picked = now.id;
    view.mark.off = drag.off ? now.id : -1;
    this.try_({ ...this.design, pieces: fresh ? [...base, now] : this.carried(base, now) });
    this.tell(drag.off ? (fresh ? this.words.off : "Let go to take it off") : "", drag.off ? "Hold Shift to leave it hanging here" : "", { clientX: x, clientY: y });
  }

  /** What of it is under the pointer, or a little way beside it, so an edge is easy to hit. @param {number} x @param {number} y @param {ReadonlySet<number>} except */
  reach(x, y, except) {
    const view = /** @type {PieceView} */ (this.view);
    for (const r of [0, 9, 20]) {
      for (let k = 0; k < (r ? 8 : 1); k++) {
        const hit = view.pick(x + r * Math.cos((k * Math.PI) / 4), y + r * Math.sin((k * Math.PI) / 4), except);
        if (hit) return hit;
      }
    }
    return null;
  }

  /** How far along a handle's way the pointer is. @param {PieceHandle} h @param {number} x @param {number} y */
  along(h, x, y) {
    const view = /** @type {PieceView} */ (this.view);
    const a = view.screenOf(h.at);
    const dir = h.dir ?? [0, 1, 0];
    const b = view.screenOf(add(h.at, /** @type {Vec3} */ (dir.map((v) => v * 0.25))));
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    // Pointing at the eye it hardly moves on the screen: up is out, at the scale of the view.
    if (l2 < 30) return (-(y - a.y) * 0.25) / Math.max(8, Math.abs(view.screenOf(add(h.at, [0, 0.25, 0])).y - a.y));
    return (((x - a.x) * dx + (y - a.y) * dy) / l2) * 0.25;
  }

  /** Where round a ring the pointer is, radians. @param {PieceHandle} h @param {number} x @param {number} y */
  angleOn(h, x, y) {
    const view = /** @type {PieceView} */ (this.view);
    const axis = /** @type {Vec3} */ (h.dir);
    const eye = unit(sub(this.eye(), h.at));
    if (Math.abs(dot(eye, axis)) < 0.22) {
      // Near edge on it is a line: along it the pointer turns the piece as a wheel's rim turns.
      const way = unit(cross(axis, eye));
      const a = view.screenOf(h.at);
      const b = view.screenOf(add(h.at, way));
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (l * l * h.size);
    }
    const p = view.onPlane(x, y, h.at, axis);
    if (!p) return 0;
    const u = unit(Math.abs(axis[1]) < 0.9 ? cross(axis, [0, 1, 0]) : cross(axis, [1, 0, 0]));
    const v = cross(axis, u);
    const d = sub(p, h.at);
    return Math.atan2(dot(d, v), dot(d, u));
  }

  /** The eye, in the thing's space. @returns {Vec3} */
  eye() {
    const view = /** @type {PieceView} */ (this.view);
    const p = view.holder.worldToLocal(view.camera.position.clone());
    return [p.x, p.y, p.z];
  }

  /** @param {number} x @param {number} y */
  dragHandle(x, y) {
    const { drag } = this;
    const h = drag?.handle;
    if (!drag || !h) return;
    /** @type {Piece} */
    let now;
    if (h.shape === "ring") {
      const a = this.angleOn(h, x, y);
      let step = a - /** @type {number} */ (drag.from);
      step -= Math.round(step / (2 * Math.PI)) * 2 * Math.PI;
      drag.from = a;
      drag.turned = (drag.turned ?? 0) + step;
      // It catches at every eighth of a turn.
      const eighth = Math.PI / 4;
      const near = Math.round(drag.turned / eighth) * eighth;
      const turn = Math.abs(near - drag.turned) < 0.07 ? near : drag.turned;
      const c = copiesOf(drag.was, this.kindOf(drag.was.kind))[this.copy];
      now = pulled(drag.was, this.kindOf(drag.was.kind), this.limits, h.name, c?.mirror ? -turn : turn);
      this.sounds?.notch(0.5 + 0.5 * Math.sin(turn));
    } else {
      const pull = this.along(h, x, y) - /** @type {number} */ (drag.from);
      now = pulled(drag.was, this.kindOf(drag.was.kind), this.limits, h.name, pull, h.gain);
      if (Math.abs(pull - (drag.turned ?? 0)) > 0.04) {
        drag.turned = pull;
        this.sounds?.notch(0.5 + pull * 0.4);
      }
    }
    this.try_({ ...this.design, pieces: this.carried(drag.base, now) });
  }

  /** @param {PointerEvent} e */
  release(e) {
    const { drag, view } = this;
    const { x, y } = this.where(e);
    if (!drag) {
      if (this.letGo && Math.hypot(x - this.letGo.x, y - this.letGo.y) < SLOP) this.pick(-1);
      this.letGo = null;
      return;
    }
    this.drop();
    if (!drag.live) return;
    const heavy = this.kindOf(drag.was.kind).loft ? 0.85 : 0.35;
    if (drag.what === "piece" && drag.off) {
      this.picked = -1;
      if (drag.fresh) {
        this.try_(this.past[this.at]);
        this.refresh();
      } else this.commit({ ...this.design, pieces: without(drag.base, drag.was.id) });
      this.sounds?.away();
      return;
    }
    this.commit(this.design);
    if (drag.what === "piece") this.sounds?.set(heavy);
    if (view) view.markKey = "";
  }

  /** Nothing in hand any more. */
  drop() {
    this.drag = null;
    this.letGo = null;
    this.carry.classList.remove("show");
    document.body.classList.remove("ce-grabbing");
    if (this.view) {
      this.view.handles.held = null;
      this.view.mark.off = -1;
    }
    this.tell("");
  }

  /** Over a piece the wheel makes it bigger or smaller; elsewhere the view comes nearer. @param {WheelEvent} e */
  wheel(e) {
    e.preventDefault();
    if (this.mode !== "build" || this.drag || !this.view) return;
    const { x, y } = this.where(e);
    const hit = this.view.pick(x, y);
    if (!hit) return;
    e.stopImmediatePropagation();
    if (hit.id !== this.picked) this.pick(hit.id, hit.copy);
    this.resize_(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 30 : 1) * 0.0014));
  }

  /** @param {number} by */
  resize_(by) {
    const p = this.piece;
    if (!p) return;
    this.try_({ ...this.design, pieces: this.carried(this.design.pieces, sized(p, this.kindOf(p.kind), this.limits, by)) });
    this.sounds?.notch(0.5 + 0.2 * Math.log(p.size[0] / this.kindOf(p.kind).usual[0] + 1));
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => this.flushWheel(), 350);
  }

  /** A run of the wheel is one step, made when it rests or something else begins. */
  flushWheel() {
    if (!this.wheelTimer) return;
    clearTimeout(this.wheelTimer);
    this.wheelTimer = 0;
    if (this.design !== this.past[this.at]) this.commit(this.design);
  }

  // ---- Keys -----------------------------------------------------------------------------------------------------------

  /** @param {KeyboardEvent} e */
  key(e) {
    // The game under it hears nothing.
    e.stopPropagation();
    if (e.target instanceof HTMLInputElement) {
      if (e.key === "Enter" || e.key === "Escape") e.target.blur();
      return;
    }
    const k = e.key.toLowerCase();
    const cmd = e.metaKey || e.ctrlKey;
    if (cmd && k === "z") {
      e.preventDefault();
      return this.undo(e.shiftKey ? 1 : -1);
    }
    if (cmd && k === "y") return this.undo(1);
    if (cmd) return;
    if (this.playing) {
      this.keys.add(k);
      if (k === "escape") this.setMode("build");
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
      return;
    }
    if (k === "escape") {
      if (this.shelf.open) this.shelf.toggle(false);
      else if (this.picked >= 0) this.pick(-1);
      else this.cancel();
    } else if (k === "enter" && !(e.target instanceof HTMLButtonElement)) this.finish();
    else if (this.drag) return;
    else if (k === "delete" || k === "backspace") {
      e.preventDefault();
      this.remove();
    } else if (k === "tab" && this.picked >= 0 && this.mode === "build" && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      this.axes = !this.axes;
      this.refresh();
    } else if (k === "f") this.flip();
    else if (k === "c") this.duplicate();
    else if (k === "m") this.setSym(this.symNow() === 1 ? 0 : 1);
    else if ((k === "arrowup" || k === "arrowdown") && this.picked >= 0) {
      e.preventDefault();
      this.resize_(k === "arrowup" ? 1.05 : 1 / 1.05);
    }
  }

  // ---- Telling -----------------------------------------------------------------------------------------------------------

  /** A few words by the pointer. @param {string} title @param {string} [text] @param {{ clientX: number, clientY: number }} [e] */
  tell(title, text = "", e) {
    this.tip.classList.toggle("show", !!title);
    if (!title) return;
    this.tip.replaceChildren(el("b", undefined, title), ...(text ? [el("span", undefined, text)] : []));
    if (!e) return;
    const r = this.root.getBoundingClientRect();
    const x = Math.min(e.clientX - r.left + 18, r.width - this.tip.offsetWidth - 8);
    const y = Math.min(e.clientY - r.top + 20, r.height - this.tip.offsetHeight - 48);
    this.tip.style.left = `${x}px`;
    this.tip.style.top = `${y}px`;
  }

  /** @param {string} text */
  say(text) {
    this.note.textContent = text;
    this.note.classList.add("show");
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => this.note.classList.remove("show"), 3200);
  }

  /** Everything that follows from the design and what is picked. */
  refresh() {
    const p = this.piece;
    this.undoButton.disabled = this.at === 0;
    this.redoButton.disabled = this.at + 1 >= this.past.length;
    const n = this.symNow();
    this.symButtons.one.setAttribute("aria-pressed", String(n === 0));
    this.symButtons.pair.setAttribute("aria-pressed", String(n === 1));
    this.symButtons.ring.setAttribute("aria-pressed", String(n >= 3));
    this.fewer.hidden = this.more.hidden = this.count.hidden = n < 3;
    this.count.textContent = String(n);
    for (const b of [this.flipButton, this.copyButton, this.binButton]) b.disabled = !p;
    if (this.mode === "paint") this.showPaint();
    this.showNow();
  }

  /** What follows from the design is said again, now. */
  showNow() {
    this.showState();
    const [fault] = this.faults();
    this.doneButton.classList.toggle("se-off", !!fault);
    this.doneButton.title = fault ?? this.words.done;
    this.surveyIn = Infinity;
  }

  // ---- Each frame ----------------------------------------------------------------------------------------------------------

  /** @param {number} dt */
  frame(dt) {
    const view = /** @type {PieceView} */ (this.view);
    this.surveyIn -= dt;
    if (this.surveyIn <= 0) this.showNow();
    if (this.playing) {
      view.handles.set([]);
      view.mark.hover = view.mark.picked = -1;
      return this.play(dt);
    }
    const p = this.piece;
    const busy = this.drag?.what === "piece" && this.drag.live;
    view.handles.hidden = busy || view.turning || this.mode !== "build";
    if (p && this.mode === "build") {
      const c = copiesOf(p, this.kindOf(p.kind))[this.copy] ?? copiesOf(p, this.kindOf(p.kind))[0];
      const shown = view.shown.get(p.id);
      view.handles.set(pieceHandles(p, this.kindOf(p.kind), c, shown ? boxOf(shown.geometry) : null, this.axes));
    } else view.handles.set([]);
    // What is under the pointer lights up, and says what it is.
    let over = null;
    let hover = -1;
    if (this.pointer.over && !this.drag && !view.turning) {
      over = this.mode === "build" ? view.handles.pick(this.pointer.x, this.pointer.y) : null;
      if (!over) hover = view.pick(this.pointer.x, this.pointer.y)?.id ?? -1;
      this.canvas.style.cursor = over || hover >= 0 ? "grab" : "";
      if (over) this.tell(over.label, "", { clientX: this.pointer.x, clientY: this.pointer.y });
      else this.tell("");
    }
    view.handles.hover = over?.key ?? null;
    view.mark.hover = hover === this.picked ? -1 : hover;
    view.mark.picked = this.mode === "paint" || busy ? -1 : this.picked;
    if (this.mode === "paint" && this.picked >= 0) view.mark.picked = this.picked;
  }
}

/** @param {THREE.BufferGeometry} g */
function boxOf(g) {
  if (!g.boundingBox) g.computeBoundingBox();
  const b = /** @type {THREE.Box3} */ (g.boundingBox);
  return { min: b.min.toArray(), max: b.max.toArray() };
}

/** @param {HTMLCanvasElement} c */
export function copyOf(c) {
  const out = document.createElement("canvas");
  out.width = c.width;
  out.height = c.height;
  /** @type {CanvasRenderingContext2D} */ (out.getContext("2d")).drawImage(c, 0, 0);
  return out;
}
