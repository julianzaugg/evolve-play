// @ts-check
// The ship editor (docs/design/ship-editor.md): the yard, laid out as Spore's was. Pieces are dragged from the
// palette onto the ship, drawn out and turned by handles, painted (`BuildEditor`), and the whole flown on the spot;
// bars show what each change gives and costs. It edits a design (src/core/space/ship.js) and nothing else: who
// opened it decides what becomes of it.

import { Rng } from "../../core/rng.js";
import { FINISHES } from "../../core/build/finishes.js";
import { chanceShip } from "../../core/space/ship-maker.js";
import { PIECES_MOST, SHIP_DESIGNS, packShip, shipDesign, survey, unpackShip, yardTime } from "../../core/space/ship.js";
import { SHIP_PARTS, SHIP_TABS, shipPart } from "../../core/space/ship-parts.js";
import { PiecePictures } from "../../render/build/piece-pictures.js";
import { ShipMesh, pieceMesh } from "../../render/space/ship-mesh.js";
import { YardView } from "../../render/space/yard-view.js";
import { BuildEditor, el } from "../build-editor/build-editor.js";
import { Painter } from "../build-editor/painter.js";
import { Kept, Shelf } from "../build-editor/shelf.js";
import { SHIP_LIMITS } from "./yard-handles.js";
import { YardStats } from "./yard-stats.js";

/** @typedef {import("../../core/space/ship.js").ShipDesign} ShipDesign */

/**
 * @typedef {object} OpenShip
 * @property {ShipDesign} design
 * @property {(design: ShipDesign) => void} onDone
 * @property {() => void} [onCancel]
 * @property {string} [why] why a finished ship cannot be taken here, if it cannot
 */

/** The player's own ships. */
export const HANGAR = new Kept("evolve.ships", packShip, unpackShip);

/** @type {readonly import("../build-editor/painter.js").Well[]} */
const WELLS = Object.freeze([
  { key: "main", label: "Main", finish: "finish", finishes: FINISHES },
  { key: "second", label: "Second", finish: "finish", finishes: FINISHES },
  { key: "glow", label: "Lights", finish: "finish", finishes: FINISHES },
]);
/** The lights are one colour all over. */
const PIECE_WELLS = Object.freeze(WELLS.slice(0, 2));

const WORDS = Object.freeze({ thing: "ship", name: "Ship name", done: "Take her out (Enter)", cancel: "Leave the ship as it was", shelf: "Hangar", shelfTip: "Ready ships, your own, or one by chance", full: `The yard holds a ship of ${PIECES_MOST} pieces`, off: "Not on the ship yet" });
const FLIGHT = Object.freeze({ key: "fly", label: "Test flight", glyph: "drive" });

/** @extends {BuildEditor<ShipDesign>} */
export class ShipEditor extends BuildEditor {
  /**
   * @param {HTMLElement} root
   * @param {import("../../audio/yard-sounds.js").YardSounds | null} [sounds]
   */
  constructor(root, sounds = null) {
    super(root, shipDesign("wayfarer"), { sounds, tabs: SHIP_TABS });
    this.pictures = new PiecePictures();
    this.start = survey(this.design);
    this.chance = new Rng(`yard-${Date.now()}`);
    this.dry = false;
  }

  /** @param {string} kind */
  kindOf(kind) {
    return shipPart(kind);
  }
  /** @param {string} tab */
  kindsOf(tab) {
    return SHIP_PARTS.filter((p) => p.tab === tab);
  }
  /** What a kind gives and weighs, in words. @param {string} kind */
  gifts(kind) {
    const k = shipPart(kind);
    if (k.loft) return k.note;
    return k.mass > 0.06 ? `${k.note}. Weighs ${(k.mass * k.usual[0] ** 2.4).toFixed(2)}` : k.note;
  }
  get most() {
    return PIECES_MOST;
  }
  get limits() {
    return SHIP_LIMITS;
  }
  get words() {
    return WORDS;
  }
  get playMode() {
    return FLIGHT;
  }
  get playHint() {
    return "<span><kbd>W</kbd> thrust</span><span><kbd>A</kbd><kbd>D</kbd> turn</span><span><kbd>Space</kbd> fire</span><span>drag to look round</span><span><kbd>Esc</kbd> back to the yard</span>";
  }

  makeView() {
    const yard = new YardView(this.canvas);
    yard.shots.onHit = (shot, wet) => this.sounds?.strike(shot, wet);
    return yard;
  }
  /** @returns {YardView} */
  get yard() {
    return /** @type {YardView} */ (this.view);
  }
  furnish() {
    this.side = el("div", "se-stats");
    this.stats = new YardStats(this.side);
    this.palette.after(this.side);
  }
  /** @returns {Shelf<ShipDesign>} */
  makeShelf() {
    return new Shelf(this.shelfBox, {
      kept: () => HANGAR.all(),
      ready: () => SHIP_DESIGNS,
      drop: (name) => HANGAR.drop(name),
      take: (d) => this.replace(d),
      chance: () => this.replace(chanceShip(this.chance)),
      empty: () => this.replace({ ...this.design, name: "New ship", pieces: [] }),
      keep: () => this.say(HANGAR.keep({ ...this.design, name: this.nameInput.value.trim() || this.design.name }) ? `${this.design.name} is in the hangar` : "The browser will not keep it"),
      picture: (d) => this.shipPicture(d),
      rest: () => this.pictures.rest(),
      words: { keep: "Keep this ship", ready: "Ready to fly" },
    });
  }
  makePainter() {
    this.paint = new Painter(this.painter, "ship", {
      paint: (c) => this.recolour(c),
      whole: () => this.pick(-1),
      plain: () => {
        const p = this.piece;
        if (p?.coat) this.change({ ...p, coat: undefined });
      },
      picture: (f, a, b) => this.pictures.finish(f, a, b),
    });
  }
  /** @param {string} kind */
  pictureOf(kind) {
    return this.pictures.of(shipPart(kind), pieceMesh);
  }
  restPictures() {
    this.pictures.rest();
  }
  /** @param {ShipDesign} d */
  shipPicture(d) {
    return this.pictures.whole(packShip(d), () => {
      const ship = new ShipMesh(d);
      ship.update(0, 0.1, 0);
      // Flames and glows would only make the picture's frame too wide.
      ship.group.traverse((o) => {
        if (/** @type {any} */ (o).isSprite) o.visible = false;
      });
      return ship.group;
    });
  }

  /** @param {OpenShip} session */
  open(session) {
    this.start = survey(session.design);
    super.open(session);
  }
  /** @param {boolean} first */
  reframe(first) {
    const { middle } = this.now;
    this.yard.middle?.fromArray(middle);
    if (first) this.yard.holder.position.fromArray(middle).negate();
  }
  get now() {
    return survey(this.design);
  }
  faults() {
    const { faults } = this.now;
    const why = /** @type {OpenShip | null} */ (this.session)?.why;
    return faults.length || !why ? faults : [why];
  }
  /** @param {ShipDesign} d @param {OpenShip} session */
  handOver(d, session) {
    session.onDone(d === session.design ? d : { ...d, key: "own", note: "" });
  }
  /** Another ship altogether, as one step. @param {ShipDesign} d */
  replace(d) {
    super.replace({ ...d, key: d.key.startsWith("own") ? "own" : d.key });
  }

  /** @param {import("../build-editor/painter.js").Paint} c */
  recolour(c) {
    const p = this.piece;
    if (p && c.glow === undefined) this.commit({ ...this.design, pieces: this.design.pieces.map((q) => (q === p ? { ...p, coat: { ...p.coat, ...c } } : q)) });
    else this.commit({ ...this.design, paint: { ...this.design.paint, ...c } });
    this.sounds?.spray();
  }
  showPaint() {
    const p = this.piece;
    const { paint } = this.design;
    this.paint?.show({ main: p?.coat?.main ?? paint.main, second: p?.coat?.second ?? paint.second, glow: paint.glow, finish: p?.coat?.finish ?? paint.finish }, p ? PIECE_WELLS : WELLS, p ? shipPart(p.kind).name : null, !!p?.coat);
    this.pictures.rest();
  }
  showState() {
    const { now } = this;
    this.stats?.showShip(now.stats, this.start.stats, { faults: now.faults, loose: now.loose.size, pieces: this.design.pieces.length, seconds: yardTime(this.design) });
    if (this.view) this.view.mark.loose = now.loose;
  }

  /** @param {boolean} on */
  setPlay(on) {
    /** @type {YardView | null} */ (this.view)?.setFlight(on ? this.now.stats.speed : null);
  }
  /** @param {number} dt */
  play(dt) {
    const view = this.yard;
    const f = view.flight;
    if (!f) return;
    const held = (/** @type {string[]} */ ...names) => (names.some((n) => this.keys.has(n)) ? 1 : 0);
    const s = this.now.stats;
    const turn = held("d", "arrowright") - held("a", "arrowleft");
    const go = held("w", "arrowup") - 0.6 * held("s", "arrowdown");
    f.speed += (Math.max(0, 0.18 + 0.82 * go) - f.speed) * Math.min(1, dt * 1.6 * s.turn);
    f.bank += (turn * 0.65 - f.bank) * Math.min(1, dt * 3.4 * s.turn);
    f.pitch += (-0.08 * go - f.pitch) * Math.min(1, dt * 3);
    f.yaw += turn * dt * 1.15 * s.turn;
    // Each weapon fires as fast as it can be loaded, for as long as the key is held.
    if (held(" ")) {
      if (view.armed) for (const kind of new Set(view.fire())) this.sounds?.fire(kind);
      else if (!this.dry) this.say("No guns on this ship");
      this.dry = true;
    } else this.dry = false;
  }
}
