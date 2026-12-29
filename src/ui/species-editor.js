// @ts-check
// The Creature editor as the Creature stage has it: the body is dressed in the parts made in code that its style gives it, as
// it will be in the world, and the palette holds the parts such creatures grow, those the line does not know yet locked. Horns,
// spines, feelers and wings are dragged over the skin like any other part, and the wheel sizes them.

import { anatomyOf } from "../core/anatomy/build.js";
import { authoredOnly } from "../core/anatomy/authored.js";
import { applyEdit, leapSession } from "../core/anatomy/edit.js";
import { END_PRESETS } from "../core/anatomy/ends.js";
import { GROWN } from "../core/stages/creature-species.js";
import { ClayTiles } from "../render/3d/clay-parts/clay-tiles.js";
import { ClayView, dressed } from "../render/3d/clay-parts/clay-view.js";
import { groupOf } from "../render/3d/clay-parts/parts.js";
import { CreatureEditor } from "./creature-editor/creature-editor.js";

/** @typedef {import("../core/anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../core/anatomy/presets.js").Preset} Preset */

/** @param {(p: Preset) => boolean} which */
const some = (which) => GROWN.filter(which);
const ends = END_PRESETS.filter((e) => GROWN.some((p) => p.key === e.from));
/** @type {readonly import("./creature-editor/creature-editor.js").PaletteTab[]} */
const TABS = Object.freeze([
  { key: "mouths", label: "Mouths", groups: () => [some((p) => p.block === "mouth")] },
  { key: "eyes", label: "Eyes and feelers", groups: () => [some((p) => p.block === "eye"), some((p) => p.block === "feeler")] },
  { key: "limbs", label: "Legs, arms and tentacles", groups: () => [some((p) => p.category === "legs"), some((p) => p.category === "arms"), some((p) => p.block === "app" && p.category === "tentacles")] },
  { key: "feet", label: "Feet and hands", groups: () => [ends] },
  { key: "horns", label: "Horns, spines, plates and crests", groups: () => [some((p) => p.block === "detail")] },
  { key: "glide", label: "Wings", groups: () => [some((p) => p.category === "wings")] },
]);

export class SpeciesEditor extends CreatureEditor {
  /** Its looks; set before it is opened. */
  style = 0;

  /** @param {HTMLElement} root @param {ConstructorParameters<typeof CreatureEditor>[1]} [handlers] */
  constructor(root, handlers = {}) {
    super(root, handlers);
    this.pictures = new ClayTiles();
    // What is in hand and not on the body floats as its picture.
    this.card = document.createElement("img");
    this.card.className = "se-card";
    this.card.alt = "";
    this.card.hidden = true;
    root.append(this.card);
    const view = this.view;
    view.moveGhost = (/** @type {number | null} */ x, y = 0) => {
      this.card.hidden = x === null || !this.card.src || !this.drag;
      if (x === null) return;
      const r = root.getBoundingClientRect();
      this.card.style.transform = `translate(${x - r.left}px, ${y - r.top}px) translate(-50%, -50%)`;
    };
  }

  /** @override */
  get tabs() {
    return TABS;
  }

  /** @override */
  makeView() {
    return new ClayView(this.canvas, { fixed: true });
  }

  /** @override @param {AnatomyGenes} anat */
  only(anat) {
    return authoredOnly(anat, { coded: true }).anat;
  }

  /** @override @param {AnatomyGenes} anat */
  anatomyOf(anat) {
    return dressed(anatomyOf(anat, null, { rigblocks: "genes" }), this.style ?? 0);
  }

  /** @override */
  dispose() {
    super.dispose();
    this.pictures.renderer.dispose();
  }

  /** The part made in code that draws a part of a body, or "". @param {AnatomyGenes} anat @param {string} kind @param {number} slot @param {boolean} [end] a limb's foot or hand */
  wornBy(anat, kind, slot, end = false) {
    const worn = /** @type {import("../render/3d/clay-parts/clay-view.js").WornAnatomy} */ (this.anatomyOf(anat)).worn ?? [];
    const group = kind === "app" ? (end ? "end" : "shape") : kind;
    const it = worn.find((w) => w.of && w.of.kind === kind && w.of.slot === slot) ?? worn.find((w) => !w.of && w.slot === slot && (w.limb ? kind === "app" : groupOf(w.id) === group));
    return it?.id ?? "";
  }

  /** What a palette part will look like on this creature. @param {Preset} preset @param {boolean} end */
  looksOf(preset, end) {
    const r = applyEdit(this.block, { op: "add", preset: preset.key }, leapSession(this.block, null, { all: true }));
    return r.ok ? this.wornBy(r.anat, preset.block, r.slot, end) : "";
  }

  /** @override @param {Preset} preset @param {boolean} end */
  picture(preset, end) {
    const id = this.looksOf(preset, end);
    return id ? this.pictures.tile(id) : super.picture(preset, end);
  }

  /** Take a picture in hand. @param {string} id */
  hold(id) {
    this.card.hidden = true;
    this.card.removeAttribute("src");
    if (id) void this.pictures.tile(id).then((url) => (this.card.src = url));
  }

  /** @override @param {Preset} preset @param {boolean} end */
  ghostOf(preset, end) {
    this.hold(this.looksOf(preset, end));
    return { part: null, key: preset.key };
  }

  /** @override @param {import("../core/anatomy/build.js").Anatomy} _an @param {import("./creature-editor/part-handles.js").Owner} o @returns {any} */
  lone(_an, o) {
    this.hold(this.wornBy(this.block, o.kind === "end" ? "app" : o.kind, o.slot, o.kind === "end"));
    return null;
  }

  /** @override Nothing floats but pictures, so there is nothing to mesh ahead. */
  warmGhosts() {}

  /** @override @param {boolean} cancelled */
  endDrag(cancelled) {
    super.endDrag(cancelled);
    this.card.hidden = true;
  }

  /** @override A body of another build may wear other parts: the tiles show those. */
  open(/** @type {import("./creature-editor/creature-editor.js").EditorOpen} */ o) {
    if (!this.tabs.some((t) => t.key === this.tab)) this.tab = "mouths";
    super.open(o);
  }
}
