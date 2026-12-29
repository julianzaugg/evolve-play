// @ts-check
// The building editor (docs/design/building-editor.md): `BuildEditor` on a plot of real ground, for every kind of
// building in every age a people has come to. Shape is looks only, so there are no bars and nothing to get wrong; what it
// offers instead is somebody to build it for, the ages to build it in, and the town it would make. What is not designed
// by hand follows from what is, so nobody has to do them all. It edits designs (src/core/building/building.js): who
// opened it decides what becomes of them.

import * as THREE from "three";
import { ROOF_FINISHES, WALL_FINISHES } from "../../core/build/finishes.js";
import { AGES, LAST_AGE, ageWords, discovery, knownBy } from "../../core/building/ages.js";
import { BUILDING_LIMITS, PIECES_MOST, ageNeeded, carryBuilding, halfOf, nameOf, onEarth, onPlot, packBuilding, partAge, plotOf, setDown } from "../../core/building/building.js";
import { chanceBuilding, readyBuilding, readyBuildings, suggestions, townDesign } from "../../core/building/building-maker.js";
import { BUILDING_PARTS, BUILDING_TABS, buildingPart, thereIs } from "../../core/building/building-parts.js";
import { buildingKind, kindsIn } from "../../core/building/kinds.js";
import { ANYBODY } from "../../core/building/people.js";
import { Rng } from "../../core/rng.js";
import { PiecePictures } from "../../render/build/piece-pictures.js";
import { buildingObject, buildingPieceMesh, wearing } from "../../render/building/building-mesh.js";
import { Guest } from "../../render/building/guest.js";
import { PlotView } from "../../render/building/plot-view.js";
import { BuildEditor, el } from "../build-editor/build-editor.js";
import { buildIcon } from "../build-editor/build-icons.js";
import { Painter } from "../build-editor/painter.js";
import { Shelf } from "../build-editor/shelf.js";
import { BUILDINGS_KEPT } from "./town-store.js";

/** @typedef {import("../../core/building/building.js").BuildingDesign} BuildingDesign */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../build-editor/painter.js").Well} Well */

/** @typedef {import("../../core/building/building-maker.js").TownBook} TownBook */

/**
 * @typedef {object} OpenBuilding
 * @property {TownBook} book what has been designed by hand so far
 * @property {string} [kind] which to begin with
 * @property {number} [age] which age to begin in; the last there is, without
 * @property {number} [reached] the age these people have come to: later ones cannot be built in
 * @property {ReadonlySet<string>} [known] what they have found out (DISCOVERIES in ages.js); all their ages have, without
 * @property {import("../../core/anatomy/genes.js").AnatomyGenes} [body] who it is for
 * @property {import("../../core/building/plans/first-homes.js").Style} [style] the way they build what nobody has designed
 * @property {number} [hue] their colour
 * @property {TownBook} [seaBook] the same as `book`, for what they build on the sea floor
 * @property {readonly ("land" | "sea")[]} [places] where they can build; on land only, without. With both there is a switch
 * @property {boolean} [sea] whether to begin on the sea floor
 * @property {import("../../core/anatomy/genes.js").AnatomyGenes} [seaBody] who lives there: one that swims. A land body is never stood on the sea floor
 * @property {import("../../core/building/plans/first-homes.js").Style} [seaStyle] the way they build there
 * @property {string} [seed] what their ready buildings are made from, so that they are the ones that stand already
 * @property {readonly string[]} [kinds] which kinds there are; all, without
 * @property {(book: TownBook, seaBook: TownBook) => void} onDone
 * @property {() => void} [onCancel]
 */

const WORDS = Object.freeze({ thing: "building", name: "Building name", done: "Build it so (Enter)", cancel: "Leave it as it was", shelf: "Shelf", shelfTip: "Ready buildings, your own, or one by chance", full: `A building of ${PIECES_MOST} pieces is the most`, off: "Not on the plot yet" });
const TOWN = Object.freeze({ key: "town", label: "See a town of them", glyph: "drive", markup: buildIcon("town") });

/** @param {readonly import("../../core/build/finishes.js").Stuff[]} list @param {ReadonlySet<string>} known @param {boolean} sea */
const there = (list, known, sea) => list.filter((f) => (!f.needs || known.has(f.needs)) && thereIs(f, sea));

/** What there is to paint with, for the whole and for one piece by how it goes on. @param {ReadonlySet<string>} known @param {boolean} [sea] @returns {{ whole: readonly Well[], piece: Readonly<Record<string, readonly Well[]>> }} */
function wellsOf(known, sea = false) {
  const [walls, roofs] = [WALL_FINISHES, ROOF_FINISHES].map((list) => there(list, known, sea));
  const two = (/** @type {typeof walls | undefined} */ finishes) => [{ key: "main", label: "Main" }, { key: "second", label: "Second" }].map((w) => ({ ...w, ...(finishes ? { finish: "finish", finishes } : {}) }));
  return {
    whole: [{ key: "main", label: "Walls", finish: "finish", finishes: walls }, { key: "second", label: "Roofs", finish: "roof", finishes: roofs }, { key: "glow", label: "Lights" }],
    piece: { block: two(walls), roof: two(roofs), wall: two(undefined), stand: two(undefined) },
  };
}

/** An age as a picture, for the row of them. */
const AGE_ICONS = Object.freeze(["fire", "hut", "forge", "arch", "cog", "bulb"]);
/** Where a design is kept. @param {string} kind @param {number} age @param {boolean} [sea] */
const slot = (kind, age, sea = false) => `${sea ? "sea:" : ""}${kind}@${age}`;
/** Where one can build. @type {Readonly<Record<"land" | "sea", { label: string, icon: string, tip: string }>>} */
const PLACES = Object.freeze({ land: { label: "Land", icon: "hut", tip: "On dry land" }, sea: { label: "Undersea", icon: "shell", tip: "On the sea floor" } });

/** Things that stand about, but come in pairs all the same. */
const PAIRED = Object.freeze(["pillar", "stilt", "fence", "column", "ironrail", "gaslamp", "obelisk", "flagpole", "battlements", "tree", "kelp", "glowlamp"]);

/** @extends {BuildEditor<BuildingDesign>} */
export class BuildingEditor extends BuildEditor {
  /**
   * @param {HTMLElement} root
   * @param {import("../../audio/yard-sounds.js").YardSounds | null} [sounds]
   */
  constructor(root, sounds = null) {
    super(root, readyBuilding(new Rng("ready-hut"), "hut"), { sounds, tabs: BUILDING_TABS });
    root.classList.add("be");
    this.pictures = new PiecePictures();
    this.people = ANYBODY;
    /** @type {Guest | null} */
    this.guest = null;
    /** Whoever is shown on the sea floor: one that swims. @type {Guest | null} */
    this.diver = null;
    this.chance = new Rng(`site-${Date.now()}`);
    /** The designs made by hand, by `slot`; the one in hand is `design`. @type {Map<string, BuildingDesign>} */
    this.own = new Map();
    /** Those the maker gave, that nobody has touched: they go on following from the others. @type {WeakSet<BuildingDesign>} */
    this.given = new WeakSet();
    this.reached = LAST_AGE;
    /** What can be built with in the age in hand. @type {ReadonlySet<string>} */
    this.known = knownBy(1);
    this.wells = wellsOf(this.known);
    this.sym = 1;
  }

  /** @param {string} kind */
  kindOf(kind) {
    return buildingPart(kind);
  }
  /** Whether what is in hand stands on the sea floor. */
  get sea() {
    return !!this.design.sea;
  }
  /** @param {string} tab */
  kindsOf(tab) {
    return BUILDING_PARTS.filter((p) => p.tab === tab && thereIs(p, this.sea) && (!p.needs || this.known.has(p.needs)));
  }
  /** What this age brought comes first. @param {string} tab */
  groupsOf(tab) {
    const { age } = this.design;
    const all = this.kindsOf(tab);
    const fresh = all.filter((p) => partAge(p.kind) === age);
    if (!age || !fresh.length) return [{ label: "", kinds: all }];
    return [{ label: `New in this age`, kinds: fresh }, { label: "From before", kinds: all.filter((p) => partAge(p.kind) < age) }];
  }
  /** @param {string} kind */
  gifts(kind) {
    const { note, needs } = buildingPart(kind);
    return needs ? `${note}. Came with ${discovery(needs).name.toLowerCase()}` : note;
  }
  get most() {
    return PIECES_MOST;
  }
  get limits() {
    return BUILDING_LIMITS;
  }
  get words() {
    return WORDS;
  }
  get playMode() {
    return TOWN;
  }
  get playHint() {
    return "<span>drag to look round</span><span>scroll to come nearer</span><span><kbd>Esc</kbd> back to the plot</span>";
  }
  get plot() {
    return plotOf(this.design);
  }

  makeView() {
    return new PlotView(this.canvas);
  }
  /** @returns {PlotView} */
  get site() {
    return /** @type {PlotView} */ (this.view);
  }
  furnish() {
    const button = (/** @type {string} */ cls, /** @type {() => void} */ press) => {
      const b = /** @type {HTMLButtonElement} */ (el("button", cls));
      b.type = "button";
      b.addEventListener("click", () => {
        b.blur();
        press();
      });
      return b;
    };
    // The ages, one after another, and what this one builds with.
    this.ages = el("div", "be-ages");
    const row = el("div", "be-agerow");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Which age");
    this.ageButtons = AGES.map((a, age) => {
      const b = button("be-age", () => this.turnTo(this.design.kind, age));
      b.innerHTML = buildIcon(AGE_ICONS[age]);
      b.title = `${a.name}: ${a.built.toLowerCase()}`;
      b.setAttribute("aria-label", a.name);
      row.append(b);
      return b;
    });
    this.ageName = el("strong");
    this.ageBuilt = el("span");
    const said = el("div", "be-said");
    said.append(this.ageName, this.ageBuilt);
    // On land, or on the sea floor.
    this.places = el("div", "be-places");
    this.places.setAttribute("role", "group");
    this.places.setAttribute("aria-label", "Where it stands");
    /** @type {Record<string, HTMLButtonElement>} */
    this.placeButtons = {};
    for (const [key, p] of Object.entries(PLACES)) {
      const b = button("be-place", () => this.turnTo(this.design.kind, this.design.age, key === "sea"));
      b.innerHTML = buildIcon(p.icon);
      b.append(el("span", undefined, p.label));
      b.title = p.tip;
      this.placeButtons[key] = b;
      this.places.append(b);
    }
    const line = el("div", "be-line");
    line.append(this.places, row);
    this.ages.append(line, said);
    // The kinds of building it has.
    this.kinds = el("div", "be-kinds");
    this.kinds.setAttribute("role", "group");
    this.kinds.setAttribute("aria-label", "Which building");
    /** @type {Record<string, HTMLButtonElement>} */
    this.kindButtons = {};
    for (const k of kindsIn(LAST_AGE)) {
      const b = button("be-kind", () => this.turnTo(k.kind, this.design.age));
      b.title = k.says;
      this.kindButtons[k.kind] = b;
      this.kinds.append(b);
    }
    this.palette.after(this.ages, this.kinds);
  }
  /** @returns {Shelf<BuildingDesign>} */
  makeShelf() {
    return new Shelf(this.shelfBox, {
      kept: () => BUILDINGS_KEPT.all().filter((d) => d.kind === this.design.kind && !!d.sea === this.sea && ageNeeded(d) <= this.design.age),
      ready: () => this.ready(),
      suggested: () => this.suggested(),
      drop: (name) => BUILDINGS_KEPT.drop(name),
      take: (d) => this.replace(d),
      chance: () => this.replace(chanceBuilding(this.chance.fork(String(this.chance.next())), this.design.kind, this.people, this.design.age, this.sea)),
      empty: () => this.replace({ ...this.design, name: `New ${nameOf(this.design.kind, this.design.age, this.sea).toLowerCase()}`, pieces: [] }),
      keep: () => this.say(BUILDINGS_KEPT.keep({ ...this.design, name: this.nameInput.value.trim() || this.design.name }) ? `${this.design.name} is on the shelf` : "The browser will not keep it"),
      picture: (d) => this.pictures.whole(packBuilding(d), () => buildingObject(d, 0.6), 4.3),
      rest: () => this.pictures.rest(),
      words: { keep: "Keep this one", ready: "Other ways of building", suggested: "In your people's style" },
    });
  }
  /** One of each way of building. */
  ready() {
    const { kind, age } = this.design;
    return readyBuildings(new Rng(`ready-${kind}`), kind, this.people, { age, sea: this.sea, hue: this.session.hue });
  }
  /** What these people build of themselves, and a few other ways they might: all follow from what has been designed. */
  suggested() {
    const { kind, age } = this.design;
    const theirs = { ...this.follow(kind, age), note: "Goes on following your designs" };
    this.given.add(theirs);
    return [theirs, ...suggestions(this.others(kind, age), kind, age, this.folk())];
  }
  makePainter() {
    this.paint = new Painter(this.painter, "building", {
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
    return this.pictures.of(buildingPart(kind), buildingPieceMesh);
  }
  restPictures() {
    this.pictures.rest();
  }

  /** @param {OpenBuilding & { design?: BuildingDesign }} session */
  open(session) {
    this.guest?.dispose();
    this.guest = session.body ? new Guest(session.body) : null;
    this.diver?.dispose();
    this.diver = session.seaBody ? new Guest(session.seaBody, "water") : null;
    this.reached = session.reached ?? LAST_AGE;
    this.session = session;
    this.own = new Map([session.book, session.seaBook ?? {}].flatMap((book) => Object.values(book).flatMap((ages) => Object.values(ages).map((d) => [slot(d.kind, d.age, d.sea), d]))));
    const places = session.places ?? ["land"];
    const sea = places.includes("sea") && (!!session.sea || !places.includes("land"));
    if (this.places) this.places.hidden = places.length < 2;
    const age = Math.min(this.reached, session.age ?? this.reached);
    const kind = session.kind && buildingKind(session.kind).from <= age ? session.kind : "hut";
    this.learn(age, sea);
    super.open({ ...session, design: this.designAt(kind, age, sea) });
    for (const g of [this.guest, this.diver]) if (g) this.site.guests.add(g.group);
    this.reframe(true);
    this.welcome();
  }
  /** What can be built with in an age. @param {number} age @param {boolean} sea */
  learn(age, sea) {
    // Doors and ways up are for whoever lives there.
    this.people = (sea ? this.diver : this.guest)?.people ?? ANYBODY;
    const { known } = this.session;
    this.known = known ? new Set([...knownBy(age)].filter((k) => known.has(k))) : knownBy(age);
    this.wells = wellsOf(this.known, sea);
  }

  /** Everything designed by hand for one place, by kind and age. @param {boolean} sea @returns {TownBook} */
  book(sea) {
    /** @type {Record<string, Record<number, BuildingDesign>>} */
    const out = {};
    for (const d of this.own.values()) if (!!d.sea === sea) (out[d.kind] ??= {})[d.age] = d;
    return out;
  }
  /** The book without one page. @param {string} kind @param {number} age @param {boolean} [sea] @returns {TownBook} */
  others(kind, age, sea = this.sea) {
    const book = this.book(sea);
    const { [age]: _, ...before } = book[kind] ?? {};
    return { ...book, [kind]: before };
  }
  /** Whose town it is. @param {boolean} [sea] @returns {import("../../core/building/building-maker.js").Townsfolk} */
  folk(sea = this.sea) {
    const { style = "timber", seaStyle = "reef", hue } = this.session;
    return { people: this.people, style: sea ? seaStyle : style, sea, hue, seed: this.session.seed ?? "yours", rng: (name) => new Rng(name) };
  }
  /** What the people build of a kind in an age when nobody has designed it for that age. @param {string} kind @param {number} age @param {boolean} [sea] */
  follow(kind, age, sea = this.sea) {
    return townDesign(this.others(kind, age, sea), kind, age, this.folk(sea)).design;
  }
  /** @param {string} kind @param {number} age @param {boolean} [sea] @returns {BuildingDesign} */
  designAt(kind, age, sea = this.sea) {
    const mine = this.own.get(slot(kind, age, sea));
    if (mine) return mine;
    const d = this.follow(kind, age, sea);
    this.given.add(d);
    return d;
  }
  close() {
    super.close();
    this.guest?.dispose();
    this.guest = null;
    this.diver?.dispose();
    this.diver = null;
  }
  /** Where whoever it is for stands: before the building, out of the way of the door. Under the sea they swim there. */
  welcome() {
    for (const g of [this.guest, this.diver]) if (g) g.group.visible = false;
    const one = this.shownGuest();
    if (!one) return;
    one.group.visible = true;
    one.group.position.set(this.plot.long / 2 + 0.75, this.sea ? 0.35 : 0, -0.34 * this.plot.wide);
    one.group.rotation.y = 0.5;
  }
  /** A land body is never stood on the sea floor. */
  shownGuest() {
    return this.sea ? this.diver : this.guest;
  }

  /** Put another kind on the plot, or the same one in another age or another place; each has its own undo from here. @param {string} kind @param {number} age @param {boolean} [sea] */
  turnTo(kind, age, sea = this.sea) {
    if (this.drag || age > this.reached) return;
    if (buildingKind(kind).from > age) kind = "hut";
    const other = kind !== this.design.kind;
    if (!other && age === this.design.age && sea === this.sea) return;
    this.flushWheel();
    this.stow();
    this.pick(-1);
    this.shelf.toggle(false);
    if (this.playing && other && age === this.design.age && sea === this.sea) this.setMode("build");
    this.learn(age, sea);
    this.design = this.designAt(kind, age, sea);
    this.past = [this.design];
    this.at = 0;
    this.nameInput.value = this.design.name;
    this.site.set(this.design);
    this.setTab(this.tab);
    if (this.playing) this.showTown();
    else {
      this.reframe(true);
      this.welcome();
    }
    this.refresh();
  }
  /** The one in hand goes back among the others, under the name it has now; what nobody has touched is left to follow. */
  stow() {
    const name = this.nameInput.value.trim() || this.design.name;
    const d = name === this.design.name ? this.design : { ...this.design, name };
    if (this.given.has(d)) this.own.delete(slot(d.kind, d.age, d.sea));
    else this.own.set(slot(d.kind, d.age, d.sea), d);
  }

  /** The ages and the kinds, as they stand. */
  showState() {
    const { kind, age } = this.design;
    if (!this.ageButtons || !this.kindButtons || !this.ageName || !this.ageBuilt) return;
    this.ageButtons.forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === age));
      b.disabled = i > this.reached;
      const said = ageWords(i, this.sea);
      b.title = `${said.name}: ${said.built.toLowerCase()}`;
      b.setAttribute("aria-label", said.name);
      b.classList.toggle("past", i < age);
    });
    const { sea } = this;
    const words = ageWords(age, sea);
    this.ageName.textContent = words.name;
    this.ageBuilt.textContent = words.built;
    for (const [key, b] of Object.entries(this.placeButtons ?? {})) b.setAttribute("aria-pressed", String((key === "sea") === sea));
    this.root.classList.toggle("be-sea", sea);
    for (const [k, b] of Object.entries(this.kindButtons)) {
      b.hidden = buildingKind(k).from > age || !!(this.session?.kinds && !this.session.kinds.includes(k));
      b.textContent = nameOf(k, age, sea);
      b.setAttribute("aria-pressed", String(k === kind));
      // Whose design it is: one made by hand has a mark.
      b.classList.toggle("own", k === kind ? !this.given.has(this.design) : this.own.has(slot(k, age, sea)));
    }
  }

  /** Far enough off to see all of it. @param {boolean} first */
  reframe(first) {
    if (!first) return;
    // What stands is placed by its foot, what is solid or on a wall by its middle.
    const top = this.design.pieces.reduce((m, p) => Math.max(m, p.at[1] + halfOf(p, buildingPart(p.kind))[1] * (buildingPart(p.kind).way === "stand" ? 1.7 : 1)), 2.6);
    const far = Math.max(this.plot.long / 4.4, top / 3.5);
    this.site.controls.target.set(0, 0.42 * top, 0);
    this.site.camera.position.set(8.8 * far, 0.42 * top + 2.7 * far, 6.6 * far);
    this.site.shade = Math.max(6, 0.75 * top, 0.95 * this.plot.long);
    if (!this.playing) this.site.light(this.site.shade);
  }
  faults() {
    return this.design.pieces.length ? [] : ["There is nothing on the plot yet"];
  }
  /** @param {BuildingDesign} d @param {OpenBuilding} session */
  handOver(d, session) {
    if (this.given.has(d)) this.own.delete(slot(d.kind, d.age, d.sea));
    else this.own.set(slot(d.kind, d.age, d.sea), { ...d, key: "own", note: "" });
    session.onDone(this.book(false), this.book(true));
  }
  /** @param {BuildingDesign} d */
  replace(d) {
    // What the maker would give stays the maker's.
    if (this.given.has(d)) return super.replace(d);
    const { age } = this.design;
    super.replace({ ...d, age, key: "own", note: "", pieces: d.pieces.map((p) => onPlot(p, this.plot)) });
  }

  // ---- How pieces go together ----------------------------------------------------------------------------------

  /** One chimney and one fire are enough, whatever the windows do. @param {string} kind */
  fresh(kind) {
    const p = super.fresh(kind);
    return this.sym === 1 && buildingPart(kind).way === "stand" && !PAIRED.includes(kind) ? { ...p, sym: 0 } : p;
  }
  /** Rooms, roofs and windows go on walls, never on a window in the wall. @param {Piece} was @param {readonly Piece[]} base */
  seesThrough(was, base) {
    return buildingPart(was.kind).way === "stand" ? [] : base.filter((p) => !buildingPart(p.kind).loft).map((p) => p.id);
  }

  /** @param {readonly Piece[]} pieces @param {Piece} now */
  carried(pieces, now) {
    return carryBuilding(pieces, now, this.plot);
  }
  /** @param {Piece} was @param {import("../build-editor/build-editor.js").Kind} _k @param {Parameters<typeof setDown>[1]} spot @param {boolean} fresh */
  settled(was, _k, spot, fresh) {
    const under = (this.drag?.base ?? this.design.pieces).find((p) => p.id === spot.on);
    return onPlot(setDown(was, spot, under, fresh), this.plot);
  }
  /** @param {Piece} was @param {import("../build-editor/build-editor.js").Kind} _k @param {number} x @param {number} y */
  onGround(was, _k, x, y) {
    const p = this.site.ground(x, y);
    if (!p || Math.abs(p[0]) > this.plot.long / 2 + 0.5 || Math.abs(p[2]) > this.plot.wide / 2 + 0.5) return null;
    return onPlot(onEarth(was, p[0], p[2], was.sym), this.plot);
  }
  /** @param {Piece} p */
  onMiddle(p) {
    return onEarth(p, 0, 0, p.sym);
  }

  // ---- Paint, and the town ---------------------------------------------------------------------------------------

  /** @param {import("../build-editor/painter.js").Paint} c */
  recolour(c) {
    const p = this.piece;
    if (p) this.commit({ ...this.design, pieces: this.design.pieces.map((q) => (q === p ? { ...p, coat: { ...p.coat, ...c } } : q)) });
    else this.commit({ ...this.design, paint: { ...this.design.paint, ...c } });
    this.sounds?.spray();
  }
  showPaint() {
    const p = this.piece;
    const k = p && buildingPart(p.kind);
    this.paint?.show(p ? wearing(this.design.paint, p) : this.design.paint, k ? this.wells.piece[k.way] : this.wells.whole, k ? k.name : null, !!p?.coat);
    this.pictures.rest();
  }

  /** @param {boolean} on */
  setPlay(on) {
    const site = /** @type {PlotView | null} */ (this.view);
    if (!site || on === !!site.town) return;
    this.stow();
    if (on) this.showTown();
    else {
      site.setTown(null);
      this.reframe(true);
      this.welcome();
    }
  }
  /** Everything these people build in this age, in one place. */
  showTown() {
    const { age } = this.design;
    this.site.setTown({ age, hue: this.session.hue, designs: Object.fromEntries(kindsIn(age).filter(({ kind }) => !this.session.kinds || this.session.kinds.includes(kind)).map(({ kind }) => [kind, this.designAt(kind, age)])) });
    // In the town they stand before the hall.
    this.shownGuest()?.group.position.set(this.sea ? 5.6 : 3.2, this.sea ? 0.35 : 0, -1.4);
  }

  /** @param {number} dt */
  frame(dt) {
    super.frame(dt);
    const guest = this.shownGuest();
    if (!guest) return;
    const p = !this.playing && (this.pointer.over || this.drag) ? this.site.onPlane(this.pointer.x, this.pointer.y, [0, 1, 0]) : null;
    guest.sees = p ? new THREE.Vector3(...p) : null;
    guest.update(dt, this.site.camera);
  }
}
