// @ts-check
// Leaving the pool (landfall.js): the Creature editor, on the body the line has become, with little to put on it but the
// limbs of the shore it makes for (the user, 2026-12-28, after Spore's own way from its cells to its creatures). Finished,
// the body is the founder of the player's line in the next stage; left, the line stays in the pool.

import { finishEdit } from "../core/anatomy/edit.js";
import { SHORES, bodyFor, founderFrom, landfallSession, notReady } from "../core/stages/landfall.js";
import { GROWN } from "../core/stages/creature-species.js";
import { expressCell } from "../core/phenotype.js";
import { drawCell } from "../render/draw-cell.js";
import { setAuthoredEnabled } from "../render/3d/authored-select.js";
import { useRigblockFrames } from "../render/3d/rigblocks.js";
import { el } from "./creature-editor/panels.js";
import { SpeciesEditor } from "./species-editor.js";

/** @typedef {import("../core/stages/landfall.js").ShoreKey} ShoreKey */
/** @typedef {import("../core/stages/creature-founders.js").Founder} Founder */
/** @typedef {{ genome: Float32Array, name: string, shore?: ShoreKey }} Arrival */

/** The Creature editor with two tabs only: the shore's limbs, and what the line has of its own. */
class LandfallEditor extends SpeciesEditor {
  /** @type {ShoreKey} */
  shore = "land";
  /** @override */
  get tabs() {
    const open = (/** @type {"inherited" | "discovered"} */ source) => {
      const keys = new Set((this.session?.unlocks ?? []).filter((u) => u.status === "open" && u.source === source).map((u) => u.preset.key));
      return GROWN.filter((p) => keys.has(p.key));
    };
    return [
      { key: "limbs", label: "New limbs", groups: () => [open("discovered")] },
      // Another of what it has: a mouth is not among them, as it has the one.
      { key: "eyes", label: "What your line has", groups: () => [open("inherited").filter((p) => p.block !== "mouth")] },
    ];
  }

  /** @override */
  open(/** @type {import("./creature-editor/creature-editor.js").EditorOpen} */ o) {
    this.tab = "limbs";
    super.open(o);
  }
}

export class LandfallScreen {
  /**
   * @param {HTMLElement} root an element to fill
   * @param {import("../audio/shaping-sounds.js").ShapingSounds | null} [sounds]
   */
  constructor(root, sounds = null) {
    this.root = root;
    root.classList.add("brood", "landfall");
    // The parts made in code hang where the exported frames say, as in the Creature stage.
    setAuthoredEnabled(false);
    useRigblockFrames();
    const stage = el("div", "brood-editor");
    root.append(stage);
    this.editor = new LandfallEditor(stage, { onDone: (anat, name) => this.leave(anat, name), onCancel: () => this.leave(null, "") });
    this.editor.sounds = sounds;
    this.bar = el("div", "brood-bar");
    this.head = el("div", "brood-head");
    this.head.textContent = "Out of the water";
    this.about = el("div", "brood-hint");
    /** What it still needs, or that it is ready. */
    this.state = el("div", "brood-changed");
    this.state.setAttribute("role", "status");
    this.bar.append(this.head, this.about, this.state);
    const stay = /** @type {HTMLButtonElement} */ (el("button", "brood-stay"));
    stay.type = "button";
    stay.textContent = "Not yet";
    stay.title = "Stay in the pool: you can leave it whenever you like";
    stay.onclick = () => this.editor.cancel();
    this.go = /** @type {HTMLButtonElement} */ (el("button", "brood-play"));
    this.go.type = "button";
    this.go.onclick = () => this.editor.finish();
    const foot = el("div", "brood-foot");
    foot.append(stay, this.go);
    root.append(this.bar, foot);
    // Enter ends it too: whichever way, a body that could not live ashore is told why and stays.
    const finish = this.editor.finish.bind(this.editor);
    this.editor.finish = () => {
      this.editor.flushWheel();
      const why = notReady(finishEdit(this.editor.block), this.shore);
      if (why) return this.editor.say(why);
      finish();
    };
    /** @type {ShoreKey} */
    this.shore = "land";
    /** @type {Arrival | null} */
    this.arrival = null;
    /** @type {((founder: Founder | null, name: string) => void) | null} */
    this.then = null;
    /** The block last looked at. @type {Float32Array | null} */
    this.shown = null;
    this.editor.view.frameHooks.push(() => {
      if (this.root.hidden) return;
      this.tell();
      const room = this.bar.offsetHeight + 24;
      if (Math.abs(room - this.editor.headroom) < 8) return;
      this.editor.headroom = room;
      this.editor.fitView();
      if (this.editor.mode !== "drive") this.editor.view.frame();
    });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  /**
   * Open on the body a genome has become.
   * @param {Arrival} arrival
   * @param {(founder: Founder | null, name: string) => void} then called on leaving: the line's founder, or null to stay
   */
  open(arrival, then) {
    this.arrival = arrival;
    this.then = then;
    this.shore = arrival.shore ?? "land";
    const shore = SHORES[this.shore];
    this.about.textContent = shore.ask;
    this.go.textContent = shore.name;
    const body = bodyFor(arrival.genome);
    this.editor.shore = this.shore;
    this.editor.style = founderFrom(arrival.genome, body).style ?? 0;
    this.shown = null;
    this.root.hidden = false;
    this.editor.open({ anat: body, session: landfallSession(body, this.shore), name: arrival.name, medium: shore.medium });
  }

  /** Whether it could live where it is going, as it is now. */
  tell() {
    if (!this.editor.history || this.shown === this.editor.block) return;
    this.shown = this.editor.block;
    const why = notReady(finishEdit(this.editor.block), this.shore);
    this.state.textContent = why ? `${why}.` : "It could live there.";
    this.state.classList.toggle("full", !!why);
    this.go.classList.toggle("waiting", !!why);
  }

  /** @param {Float32Array | null} anat @param {string} name */
  leave(anat, name) {
    this.root.hidden = true;
    const { then, arrival } = this;
    this.then = null;
    then?.(anat && arrival ? founderFrom(arrival.genome, anat) : null, name);
  }

  dispose() {
    this.editor.dispose();
    this.root.replaceChildren();
  }
}

/**
 * The forms a line has taken, oldest first, drawn small in a row: what it was, on its way out.
 * @param {readonly { genome: Float32Array, generation: number, change: string }[]} forms
 * @param {number} [most] how many to show; the first and the last always are
 */
export function lineOfForms(forms, most = 6) {
  const row = el("div", "line-forms");
  const n = Math.min(most, forms.length);
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  for (let k = 0; k < n; k++) {
    const form = forms[n === 1 ? forms.length - 1 : Math.round((k * (forms.length - 1)) / (n - 1))];
    const card = el("figure", "line-form");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 84 * dpr;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    const p = expressCell(form.genome);
    // Each bigger than the last, as they were, but none too small to see.
    const scale = ((84 * dpr * 0.32) / (p.radius * Math.max(1, p.aspect))) * (0.62 + 0.38 * (n === 1 ? 1 : k / (n - 1)));
    ctx.setTransform(scale, 0, 0, scale, 42 * dpr, 42 * dpr);
    drawCell(ctx, p, 0, 0, -Math.PI / 2, 0, form.generation + 1, "full", { face: true });
    const said = document.createElement("figcaption");
    said.textContent = `Generation ${form.generation}`;
    card.title = form.change;
    card.append(canvas, said);
    row.append(card);
  }
  return row;
}
