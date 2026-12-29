// @ts-check
// The vehicle editor (docs/design/vehicle-editor.md): `BuildEditor` in a works, for what goes on land, at sea, under it and in
// the air. Its working parts decide what it can do, shown as bars; its body is looks. What can be used depends on what the
// people know, and what they learn later improves what they have already built ("Bring it up to date"). It edits designs
// (src/core/vehicle/vehicle.js): who opened it decides what becomes of them.

import * as THREE from "three";
import { FINISHES } from "../../core/build/finishes.js";
import { Rng } from "../../core/rng.js";
import { KNOW_HOW, knownBy, knows } from "../../core/vehicle/know-how.js";
import { readyFor } from "../../core/vehicle/ready-vehicles.js";
import { chanceVehicle } from "../../core/vehicle/vehicle-maker.js";
import { MOVERS, VEHICLE_TABS, partsFor, vehiclePart } from "../../core/vehicle/vehicle-parts.js";
import { FRAMES, PIECES_MOST, VEHICLES, VEHICLE_LIMITS, breathless, carryVehicle, inBay, modernise, packVehicle, setDown, survey, unknownIn, vehicleStats, wants } from "../../core/vehicle/vehicle.js";
import { PiecePictures } from "../../render/build/piece-pictures.js";
import { Guest } from "../../render/building/guest.js";
import { vehicleObject, vehiclePieceMesh, wearing } from "../../render/vehicle/vehicle-mesh.js";
import { WorksView } from "../../render/vehicle/works-view.js";
import { BuildEditor, el } from "../build-editor/build-editor.js";
import { buildIcon } from "../build-editor/build-icons.js";
import { Painter } from "../build-editor/painter.js";
import { Shelf } from "../build-editor/shelf.js";
import { StatBars } from "../build-editor/stat-bars.js";
import { setAttr, setText } from "../dom.js";
import { VEHICLE_BARS, airWords, bodyWords } from "./vehicle-bars.js";
import { VEHICLES_KEPT } from "./vehicle-store.js";

/** @typedef {import("../../core/vehicle/vehicle.js").VehicleDesign} VehicleDesign */
/** @typedef {import("../../core/vehicle/vehicle.js").FrameKey} FrameKey */
/** @typedef {import("../../core/vehicle/vehicle-parts.js").Realm} Realm */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("./vehicle-store.js").Fleet} Fleet */

/**
 * @typedef {object} OpenVehicles
 * @property {Fleet} designs what is built now, by kind; a kind left out starts from the best ready one that can be built
 * @property {Realm} [kind] which to begin with
 * @property {ReadonlySet<string>} [known] what the people know (keys of the technology tree); everything if left out
 * @property {import("../../core/anatomy/genes.js").AnatomyGenes} [body] who it is for
 * @property {import("../../core/anatomy/genes.js").AnatomyGenes} [seaBody] who is shown under the sea instead: one that swims. Without it `body`, if they breathe water; a land body is never stood on the sea floor
 * @property {import("../../core/vehicle/vehicle.js").Breath} [breath] what they breathe: a people of the sea needs no air to take down with it. Air, if left out
 * @property {(designs: Fleet) => void} onDone gets only those that can be built
 * @property {() => void} [onCancel]
 */

const WORDS = Object.freeze({ thing: "vehicle", name: "Vehicle name", done: "Build it so (Enter)", cancel: "Leave it as it was", shelf: "Shelf", shelfTip: "Ready vehicles, your own, or one by chance", full: `A vehicle of ${PIECES_MOST} pieces is the most`, off: "Not on it yet" });
const TRIAL = Object.freeze({ key: "try", label: "Try it out", glyph: "drive" });
/** Icons of the third tab, by where the vehicle goes. @type {Readonly<Record<Realm, string>>} */
const MOVER_ICONS = Object.freeze({ land: "movers", sea: "sails", deep: "fins", air: "lifts" });
/** The switch at the top, and the headings of what is for each. @type {Readonly<Record<Realm, { icon: string, tip: string, heading: string }>>} */
const PLACES = Object.freeze({
  land: { icon: "bodies", tip: "Carts, cars, tanks and walkers", heading: "On land" },
  sea: { icon: "sails", tip: "Boats and ships", heading: "At sea" },
  deep: { icon: "deep", tip: "Diving bells, submarines and deep-sea craft", heading: "Under the sea" },
  air: { icon: "planes", tip: "Balloons, airships, planes and rotors", heading: "In the air" },
});
const REALMS = /** @type {Realm[]} */ (Object.keys(VEHICLES));
const FRAME_KEYS = /** @type {FrameKey[]} */ (Object.keys(FRAMES));

/** @type {readonly import("../build-editor/painter.js").Well[]} */
const WELLS = Object.freeze([
  { key: "main", label: "Main", finish: "finish", finishes: Object.freeze([...FINISHES.slice(0, 11), { key: "planks", label: "Planks" }]) },
  { key: "second", label: "Second", finish: "finish", finishes: Object.freeze([...FINISHES.slice(0, 11), { key: "planks", label: "Planks" }]) },
  { key: "glow", label: "Lights" },
]);
const PIECE_WELLS = Object.freeze(WELLS.slice(0, 2));

/** What comes in pairs of its own accord; the rest one at a time, or as the player says. */
const PAIRED = Object.freeze(["side", "wing"]);

/** @extends {BuildEditor<VehicleDesign>} */
export class VehicleEditor extends BuildEditor {
  /**
   * @param {HTMLElement} root
   * @param {import("../../audio/yard-sounds.js").YardSounds | null} [sounds]
   */
  constructor(root, sounds = null) {
    super(root, readyFor("land")[0], { sounds, tabs: VEHICLE_TABS });
    root.classList.add("ve");
    this.pictures = new PiecePictures();
    this.known = /** @type {ReadonlySet<string>} */ (knownBy());
    /** @type {import("../../core/vehicle/vehicle.js").Breath} */
    this.breath = "air";
    /** @type {Guest | null} */
    this.guest = null;
    /** Whoever is shown under the sea: one that swims. @type {Guest | null} */
    this.diver = null;
    this.chance = new Rng(`works-${Date.now()}`);
    /** The designs of this sitting, by kind; the one in hand is `design`. @type {Record<Realm, VehicleDesign>} */
    this.designs = { land: this.design, sea: readyFor("sea")[0], deep: readyFor("deep")[0], air: readyFor("air")[0] };
    this.start = this.design;
    this.dry = false;
    this.pressed = false;
  }

  /** @param {string} kind */
  kindOf(kind) {
    return vehiclePart(kind);
  }
  /** Bodies under where they are meant for, this kind's first: any may be used anywhere. @param {string} tab */
  groupsOf(tab) {
    if (tab !== "bodies") return super.groupsOf(tab);
    const all = this.kindsOf(tab);
    return this.realmsFrom(this.design.kind).map((r) => ({ label: PLACES[r].heading, kinds: all.filter((p) => vehiclePart(p.kind).realms[0] === r) }));
  }
  /** All of them, one first. @param {Realm} first */
  realmsFrom(first) {
    return [first, ...REALMS.filter((r) => r !== first)];
  }
  /** What is known first, then what is not yet. @param {string} tab */
  kindsOf(tab) {
    const all = partsFor(tab, this.design.kind);
    return [...all.filter((p) => !this.closed(p.kind)), ...all.filter((p) => this.closed(p.kind))];
  }
  /** @param {string} kind */
  closed(kind) {
    const { needs } = vehiclePart(kind);
    return this.known && !knows(needs, this.known) ? `Needs ${KNOW_HOW[needs].label}` : "";
  }
  /** What a kind gives and costs, in words. @param {string} kind */
  gifts(kind) {
    const k = vehiclePart(kind);
    if (!k.mass) return k.note;
    const price = [k.price.wood && `${k.price.wood} wood`, k.price.metal && `${k.price.metal} metal`].filter(Boolean).join(" and ");
    return `${k.note}. Weighs ${k.mass.toFixed(2)}${price ? `, takes ${price}` : ""}`;
  }
  get most() {
    return PIECES_MOST;
  }
  get limits() {
    return VEHICLE_LIMITS;
  }
  get words() {
    return WORDS;
  }
  get playMode() {
    return TRIAL;
  }
  get bay() {
    return VEHICLES[this.design.kind];
  }

  makeView() {
    const works = new WorksView(this.canvas);
    works.shots.onHit = (shot, wet) => this.sounds?.strike(shot, wet);
    return works;
  }
  /** @returns {WorksView} */
  get works() {
    return /** @type {WorksView} */ (this.view);
  }

  furnish() {
    this.kinds = el("div", "ve-kinds");
    this.kinds.setAttribute("role", "group");
    this.kinds.setAttribute("aria-label", "Where it goes");
    /** @type {Record<string, HTMLButtonElement>} */
    this.kindButtons = {};
    for (const kind of REALMS) {
      const b = this.plainButton("ve-kind", "", () => this.turnTo(kind));
      b.innerHTML = buildIcon(PLACES[kind].icon);
      b.append(el("span", undefined, VEHICLES[kind].name));
      b.title = PLACES[kind].tip;
      this.kindButtons[kind] = b;
      this.kinds.append(b);
    }
    this.side = el("div", "se-stats");
    this.stats = new StatBars(this.side, VEHICLE_BARS.land, { hint: "Every working part weighs, and is paid for in goods and in days", lines: 4 });
    // What its frame is made of.
    const box = el("div", "ve-frames");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "What its frame is made of");
    /** @type {Record<string, HTMLButtonElement>} */
    this.frameButtons = {};
    for (const key of FRAME_KEYS) {
      const b = this.plainButton("ve-frame", FRAMES[key].label, () => this.setFrame(key));
      this.frameButtons[key] = b;
      box.append(b);
    }
    this.stats.load.before(box);
    this.renew = this.plainButton("se-plain ve-renew", "Bring it up to date", () => this.bringUp());
    this.renew.title = "Every part becomes the newest of its kind your people can make";
    this.side.append(this.renew);
    this.palette.after(this.kinds, this.side);
  }
  /** @param {string} cls @param {string} text @param {() => void} press */
  plainButton(cls, text, press) {
    const b = /** @type {HTMLButtonElement} */ (el("button", cls, text));
    b.type = "button";
    b.addEventListener("click", () => {
      b.blur();
      press();
    });
    return b;
  }

  /** @returns {Shelf<VehicleDesign>} */
  makeShelf() {
    return new Shelf(this.shelfBox, {
      kept: () => VEHICLES_KEPT.all(),
      ready: () => this.ready(this.design.kind),
      // Whatever is in hand, the others are there to be seen.
      groups: () => this.realmsFrom(this.design.kind).map((r) => ({ label: `${PLACES[r].heading}: ready to build`, designs: this.ready(r) })),
      drop: (name) => VEHICLES_KEPT.drop(name),
      take: (d) => {
        this.turnTo(d.kind);
        this.replace(d);
      },
      chance: () => {
        if (this.design.kind === "air" && !this.known.has("balloons")) return this.say(`Nothing flies yet: that needs ${KNOW_HOW.balloons.label}`);
        this.replace(chanceVehicle(this.chance.fork(String(this.chance.next())), this.design.kind, this.known));
      },
      empty: () => this.replace({ ...this.design, name: "New vehicle", frame: "timber", pieces: [] }),
      keep: () => this.say(VEHICLES_KEPT.keep({ ...this.design, name: this.nameInput.value.trim() || this.design.name }) ? `${this.design.name} is on the shelf` : "The browser will not keep it"),
      picture: (d) => this.pictures.whole(packVehicle(d), () => vehicleObject(d), 3.5),
      rest: () => this.pictures.rest(),
      words: { keep: "Keep this one", ready: "Ready to build" },
    });
  }
  /** The ready ones, those that can be built first; the others say what they wait for. @param {Realm} kind */
  ready(kind) {
    const all = readyFor(kind).map((d) => {
      const lacks = unknownIn(d, this.known);
      return { d, lacks: lacks.length, card: lacks.length ? { ...d, note: `Needs ${lacks.map((n) => KNOW_HOW[n].label).join(", ")}` } : d };
    });
    return [...all.filter((a) => !a.lacks), ...all.filter((a) => a.lacks)].map((a) => a.card);
  }
  /** The latest ready one that can be built; the first if none can. @param {Realm} kind */
  bestReady(kind) {
    return readyFor(kind).filter((d) => !unknownIn(d, this.known).length).pop() ?? readyFor(kind)[0];
  }
  makePainter() {
    this.paint = new Painter(this.painter, "vehicle", {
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
    return this.pictures.of(vehiclePart(kind), vehiclePieceMesh);
  }
  restPictures() {
    this.pictures.rest();
  }

  /** @param {OpenVehicles & { design?: VehicleDesign }} session */
  open(session) {
    this.known = session.known ?? knownBy();
    this.breath = session.breath ?? "air";
    this.guest?.dispose();
    this.guest = session.body ? new Guest(session.body) : null;
    this.diver?.dispose();
    const sea = session.seaBody ?? (this.breath === "water" ? session.body : undefined);
    this.diver = sea ? new Guest(sea, "water") : null;
    for (const kind of REALMS) this.designs[kind] = session.designs[kind] ?? this.bestReady(kind);
    const kind = session.kind ?? "land";
    this.start = this.designs[kind];
    this.dressTabs(kind);
    super.open({ ...session, design: this.designs[kind] });
    for (const g of [this.guest, this.diver]) if (g) this.works.guests.add(g.group);
    this.welcome();
  }
  close() {
    super.close();
    this.guest?.dispose();
    this.guest = null;
    this.diver?.dispose();
    this.diver = null;
  }
  /** What the people know has changed. @param {ReadonlySet<string>} known */
  setKnown(known) {
    this.known = known;
    if (!this.isOpen) return;
    this.shelf.toggle(false);
    if (this.mode !== "paint") this.setTab(this.tab);
    this.refresh();
  }

  /** Whether they need air to take down with them. @param {import("../../core/vehicle/vehicle.js").Breath} breath */
  setBreath(breath) {
    this.breath = breath;
    if (this.isOpen) this.welcome();
    if (this.isOpen) this.refresh();
  }

  /** Whoever it is for stands beside it, clear of its wheels, its oars or its wings; under the sea, one of the sea swims there. */
  welcome() {
    for (const [k, b] of Object.entries(this.kindButtons)) b.setAttribute("aria-pressed", String(k === this.design.kind));
    if (!this.view) return;
    const { kind } = this.design;
    for (const g of [this.guest, this.diver]) if (g) g.group.visible = false;
    const one = this.shownGuest();
    if (!one) return;
    one.group.visible = !this.playing;
    const sea = kind === "sea";
    // On the jetty, or before the yard's vehicle.
    // A swimmer hangs a little way up off the sea floor, clear of the hull and side on enough to be seen for what it is.
    if (kind === "deep") {
      one.group.position.set(2.2, 0.9, -2.7);
      one.group.rotation.y = 0.15;
      return;
    }
    one.group.position.set(sea ? 1.6 : 1, sea ? 0.67 : 0, sea ? -4 : kind === "air" ? -3.6 : -2.4);
    one.group.rotation.y = sea ? -Math.PI / 2 : -0.9;
  }
  /** Who belongs where the works are: air breathers build for the deep without being able to stand there. */
  shownGuest() {
    if (this.design.kind !== "deep") return this.guest;
    return this.breath === "water" ? this.diver : null;
  }

  /** The third tab is wheels, sails or wings. @param {Realm} kind */
  dressTabs(kind) {
    const b = this.tabs.movers;
    b.innerHTML = buildIcon(MOVER_ICONS[kind]);
    b.title = MOVERS[kind];
    b.setAttribute("aria-label", MOVERS[kind]);
    this.stats?.setBars(VEHICLE_BARS[kind]);
  }

  /** Put another kind in the works; each has its own undo from here. @param {Realm} kind */
  turnTo(kind) {
    if (this.drag || kind === this.design.kind) return;
    this.flushWheel();
    this.stow();
    this.pick(-1);
    this.shelf.toggle(false);
    if (this.playing) this.setMode("build");
    this.design = this.designs[kind];
    this.start = this.design;
    this.past = [this.design];
    this.at = 0;
    this.nameInput.value = this.design.name;
    this.dressTabs(kind);
    this.works.set(this.design);
    this.reframe(true);
    this.welcome();
    if (this.mode !== "paint") this.setTab(this.tab);
    this.refresh();
  }
  /** The one in hand goes back among the others, under the name it has now. */
  stow() {
    const name = this.nameInput.value.trim() || this.design.name;
    this.designs[this.design.kind] = name === this.design.name ? this.design : { ...this.design, name };
  }

  /** @param {boolean} first */
  reframe(first) {
    if (first) this.works.frameAll();
  }
  faults() {
    const { faults } = survey(this.design);
    return [wants(this.design, this.known), ...faults, breathless(this.design, this.breath)].filter(Boolean);
  }
  /** @param {VehicleDesign} d @param {OpenVehicles} session */
  handOver(d, session) {
    /** @type {Fleet} */
    const out = {};
    for (const [kind, one] of Object.entries({ ...this.designs, [d.kind]: d })) if (survey(one).complete && !unknownIn(one, this.known).length && !breathless(one, this.breath)) out[/** @type {Realm} */ (kind)] = { ...one, key: "own", note: "" };
    session.onDone(out);
  }
  /** @param {VehicleDesign} d */
  replace(d) {
    super.replace({ ...d, key: "own", note: "" });
    this.reframe(true);
  }

  /** @param {FrameKey} frame */
  setFrame(frame) {
    const { needs, label } = FRAMES[frame];
    if (!knows(needs, this.known)) return this.say(`A frame of ${label.toLowerCase()} needs ${KNOW_HOW[needs].label}`);
    if (frame === this.design.frame) return;
    this.commit({ ...this.design, frame });
    this.sounds?.set(frame === "timber" ? 0.4 : 0.9);
  }
  bringUp() {
    const d = modernise(this.design, this.known);
    if (d === this.design) return;
    this.pick(-1);
    this.commit(d);
    this.sounds?.launch();
  }

  // ---- How pieces go together ----------------------------------------------------------------------------------

  /** One engine and one mast are enough, whatever the wheels do. @param {string} kind */
  fresh(kind) {
    const p = super.fresh(kind);
    const { way } = vehiclePart(kind);
    return this.sym === 1 && way !== "solid" && !PAIRED.includes(way) ? { ...p, sym: 0 } : p;
  }
  /** @param {readonly Piece[]} pieces @param {Piece} now */
  carried(pieces, now) {
    return carryVehicle(pieces, now, this.bay);
  }
  /** Everything goes on the body and what stands on it, never on a wheel or a sail. @param {Piece} was @param {readonly Piece[]} base */
  seesThrough(was, base) {
    return base.filter((p) => p.id !== was.id && !vehiclePart(p.kind).loft).map((p) => p.id);
  }
  /** @param {Piece} was @param {import("../build-editor/build-editor.js").Kind} _k @param {Parameters<typeof setDown>[1]} spot @param {boolean} fresh */
  settled(was, _k, spot, fresh) {
    const others = (this.drag?.base ?? this.design.pieces).filter((p) => p.id !== was.id);
    return inBay(setDown(was, spot, others, fresh), this.bay);
  }

  // ---- Paint and figures ------------------------------------------------------------------------------------------

  /** @param {import("../build-editor/painter.js").Paint} c */
  recolour(c) {
    const p = this.piece;
    if (p && c.glow === undefined) this.commit({ ...this.design, pieces: this.design.pieces.map((q) => (q === p ? { ...p, coat: { ...p.coat, ...c } } : q)) });
    else this.commit({ ...this.design, paint: { ...this.design.paint, ...c } });
    this.sounds?.spray();
  }
  showPaint() {
    const p = this.piece;
    this.paint?.show(p ? wearing(this.design.paint, p) : this.design.paint, p ? PIECE_WELLS : WELLS, p ? vehiclePart(p.kind).name : null, !!p?.coat);
    this.pictures.rest();
  }
  showState() {
    const { stats: s, hints, loose, body } = survey(this.design);
    const shape = bodyWords(body);
    const price = [s.price.wood && `${s.price.wood} wood`, s.price.metal && `${s.price.metal} metal`].filter(Boolean).join(", ");
    const breath = this.design.kind !== "deep" ? "" : this.breath === "water" ? "They breathe the sea, and need no air" : s.air ? `Air for ${airWords(s.air)} under water` : "No air";
    this.stats?.show(s, survey(this.start).stats, {
      lines: [`Weight ${s.mass.toFixed(1)} of ${s.bears.toFixed(1)} · crew ${s.uses ? `${s.hands} for ${s.uses} ${s.uses === 1 ? "job" : "jobs"}` : s.hands}`, `Costs ${price || "nothing"} · ${s.work} ${s.work === 1 ? "day" : "days"}`, `${this.design.pieces.length} of ${PIECES_MOST} pieces${shape && ` · ${shape}`}`, breath],
      faults: this.faults(),
      hints,
    });
    for (const [key, b] of Object.entries(this.frameButtons)) {
      const f = FRAMES[/** @type {FrameKey} */ (key)];
      const known = knows(f.needs, this.known);
      setAttr(b, "aria-pressed", String(key === this.design.frame));
      setAttr(b, "aria-disabled", String(!known));
      b.title = known ? `${f.label}: ${f.note.toLowerCase()}` : `Needs ${KNOW_HOW[f.needs].label}`;
    }
    this.renew.hidden = modernise(this.design, this.known) === this.design;
    if (this.view) this.view.mark.loose = loose;
  }

  // ---- The trial --------------------------------------------------------------------------------------------------

  /** @param {boolean} on */
  setPlay(on) {
    const works = /** @type {WorksView | null} */ (this.view);
    if (!works || on === !!works.trial) return;
    works.setTrial(on);
    if (on) {
      const { kind } = this.design;
      this.flyHint.innerHTML = `<span><kbd>W</kbd> ${kind === "sea" ? "make way" : "go"}</span><span><kbd>S</kbd> back</span><span><kbd>A</kbd><kbd>D</kbd> turn</span>${kind === "air" || kind === "deep" ? "<span><kbd>E</kbd><kbd>Q</kbd> up, down</span>" : ""}<span><kbd>Space</kbd> fire</span><span>drag to look round</span><span><kbd>Esc</kbd> back to the works</span><b class="ve-dial"></b>`;
      this.dial = /** @type {HTMLElement} */ (this.flyHint.querySelector(".ve-dial"));
      const [fault] = this.faults();
      if (fault) this.say(fault);
      this.pressed = false;
    }
    this.welcome();
  }
  /** @param {number} dt */
  play(dt) {
    const t = this.works.trial;
    if (!t) return;
    const held = (/** @type {string[]} */ ...names) => (names.some((n) => this.keys.has(n)) ? 1 : 0);
    t.go = held("w", "arrowup") - held("s", "arrowdown");
    t.steer += (held("d", "arrowright") - held("a", "arrowleft") - t.steer) * Math.min(1, dt * 6);
    t.rise = held("e") - held("q");
    // Each weapon fires as fast as it can be loaded, for as long as the key is held.
    if (held(" ")) {
      if (this.works.armed) for (const kind of new Set(this.works.fire())) this.sounds?.fire(kind);
      else if (!this.dry) this.say("It has no weapon");
      this.dry = true;
    } else this.dry = false;
    const { kind } = this.design;
    if (kind === "deep") {
      const down = this.works.depth;
      if (t.pressed && !this.pressed) this.say(`Its hull bears no more than ${Math.round(vehicleStats(this.design).depth)} m of water`);
      this.pressed = !!t.pressed;
      if (this.dial) setText(this.dial, `${(Math.abs(t.speed) * 0.45).toFixed(1)} m/s, ${Math.round(down)} m down`);
      return;
    }
    const rough = kind === "air" ? 0 : this.works.scenery.rough(t.x, t.z);
    const where = kind === "air" ? `${Math.round(t.high * 0.45)} m up` : kind === "sea" ? (rough > 0.5 ? "open sea" : rough > 0.08 ? "swell" : "calm") : rough > 0.5 ? "off the road" : "on the road";
    if (this.dial) setText(this.dial, `${(Math.abs(t.speed) * 0.45).toFixed(1)} m/s, ${where}`);
  }

  /** @param {number} dt */
  frame(dt) {
    this.works.held = !!this.drag;
    super.frame(dt);
    const guest = this.shownGuest();
    if (!guest || this.playing) return;
    const p = this.pointer.over || this.drag ? this.works.onPlane(this.pointer.x, this.pointer.y, [0, 0, 0]) : null;
    guest.sees = p ? this.works.holder.localToWorld(new THREE.Vector3(...p)) : null;
    guest.update(dt, this.works.camera);
  }
}
