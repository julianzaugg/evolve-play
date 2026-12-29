// @ts-check
// At the nest with a person's new brood (the user, 2026-12-24, as in Spore): the whole of their species may be given a new
// body here, in the Creature editor, and one of the young is chosen to go on as. When it hatches all their kind have that body.
// Leaving, a person stays the parent and nothing changes.

import { finishEdit } from "../core/anatomy/edit.js";
import { PRESET } from "../core/anatomy/presets.js";
import { differences, eggSlot, inEgg, openRedesign, traitsOf } from "../core/stages/creature-courting.js";
import { PART_CHANGES, partChanges, whyNot } from "../core/stages/creature-species.js";
import { el } from "./creature-editor/panels.js";
import { SpeciesEditor } from "./species-editor.js";

/** @typedef {import("../core/stages/creature.js").CreatureStage} CreatureStage */
/** @typedef {import("../core/stages/creature-courting.js").Pair} Pair */
/** @typedef {import("../core/stages/creature-courting.js").Traits} Traits */
/** @typedef {{ from: Float32Array, to: Float32Array }} Design the line's body as it was, and as it is to be */

export class BroodScreen {
  /** @param {HTMLElement} root an element to fill */
  constructor(root) {
    this.root = root;
    root.classList.add("brood");
    const stage = el("div", "brood-editor");
    root.append(stage);
    this.editor = new SpeciesEditor(stage, { onDone: (anat) => this.leave(anat), onCancel: () => this.leave(null) });
    this.bar = el("div", "brood-bar");
    this.head = el("div", "brood-head");
    this.head.textContent = "A new body for your kind";
    this.about = el("div", "brood-hint");
    this.changed = el("div", "brood-changed");
    this.changed.setAttribute("role", "status");
    this.told = el("div", "brood-told");
    this.tabs = el("div", "brood-tabs");
    this.tabs.setAttribute("role", "tablist");
    this.bar.append(this.head, this.about, this.changed, this.told, this.tabs);
    this.stay = /** @type {HTMLButtonElement} */ (el("button", "brood-stay"));
    this.stay.type = "button";
    this.stay.textContent = "Stay the parent";
    this.stay.title = "Your kind keeps the body it has";
    this.stay.onclick = () => this.editor.cancel();
    this.play = /** @type {HTMLButtonElement} */ (el("button", "brood-play"));
    this.play.type = "button";
    this.play.textContent = "Hatch";
    this.play.onclick = () => this.editor.finish();
    // Enter in the editor ends it too: whichever way, a body that could not live is not hatched.
    const finish = this.editor.finish.bind(this.editor);
    this.editor.finish = () => {
      this.editor.flushWheel();
      const why = whyNot(finishEdit(this.editor.block));
      if (why) return this.editor.say(why);
      finish();
    };
    const foot = el("div", "brood-foot");
    foot.append(this.stay, this.play);
    root.append(this.bar, foot);
    /** @type {{ egg: number, genome: Float32Array }[]} */
    this.young = [];
    this.at = 0;
    this.mode = "";
    /** @type {Traits | null} */
    this.parent = null;
    /** The body the editor opened on, as it stood there. */
    this.from = new Float32Array(0);
    /** The block last told of. @type {Float32Array | null} */
    this.shown = null;
    /** @type {((egg: number, design: Design | null) => void) | null} */
    this.then = null;
    this.editor.view.frameHooks.push(() => {
      if (this.root.hidden) return;
      this.tell();
      const room = this.bar.offsetHeight + 24;
      if (this.mode === this.editor.mode && Math.abs(room - this.editor.headroom) < 8) return;
      this.mode = this.editor.mode;
      this.editor.headroom = room;
      this.editor.fitView();
      if (this.mode !== "drive") this.editor.view.frame();
    });
  }

  /**
   * Open on the young a pair has in its nest.
   * @param {CreatureStage} s
   * @param {Pair} pair
   * @param {(egg: number, design: Design | null) => void} then called on leaving: the egg gone on as, or 0; and the new body, or null for the old one
   * @returns {boolean} false when there are none to look at
   */
  open(s, pair, then) {
    this.young = [];
    for (const egg of pair.eggs) {
      const e = eggSlot(s, egg);
      if (e >= 0) this.young.push({ egg, genome: inEgg(s, e).genome });
    }
    if (!this.young.length) return false;
    const { session, sprouted } = openRedesign(s, pair);
    this.then = then;
    this.parent = traitsOf(pair.mother);
    this.about.textContent = sprouted ? `This brood brings something new: ${PRESET[sprouted].label.toLowerCase()}. Meet other creatures to learn their parts.` : "Your kind knows every part there is.";
    this.tabs.textContent = "";
    const ask = el("span", "brood-ask");
    ask.textContent = "Go on as";
    this.tabs.append(ask);
    this.young.forEach((y, k) => {
      const b = /** @type {HTMLButtonElement} */ (el("button", "brood-tab"));
      b.type = "button";
      b.setAttribute("role", "tab");
      b.textContent = `${k + 1}`;
      const d = differences(traitsOf({ genome: y.genome, anatomy: pair.mother.anatomy }), /** @type {Traits} */ (this.parent), 4);
      b.title = `Young one ${k + 1}: ${d.map((q) => q.text).join(", ") || "much like you"}`;
      b.setAttribute("aria-label", b.title);
      b.onclick = () => this.choose(k);
      this.tabs.append(b);
    });
    this.tabs.hidden = this.young.length < 2;
    this.root.hidden = false;
    this.editor.style = pair.mother.style ?? 0;
    this.editor.open({ anat: session.start, session, name: "Your kind", medium: "land" });
    this.from = new Float32Array(this.editor.block);
    this.choose(0);
    return true;
  }

  /** @param {number} k which of the young to go on as */
  choose(k) {
    this.at = k;
    [...this.tabs.querySelectorAll("button")].forEach((b, n) => b.setAttribute("aria-selected", String(n === k)));
    this.shown = null;
    this.tell();
  }

  /** How the body as it is now, on the young one chosen, differs from the parent's. */
  tell() {
    if (this.root.hidden || !this.editor.history || this.shown === this.editor.block) return;
    this.shown = this.editor.block;
    const n = partChanges(this.from, this.editor.block);
    this.changed.textContent = `Parts changed: ${n} of ${PART_CHANGES}. Shape and paint are free.`;
    this.changed.classList.toggle("full", n >= PART_CHANGES);
    const d = differences(traitsOf({ genome: this.young[this.at].genome, anatomy: finishEdit(this.editor.block) }), /** @type {Traits} */ (this.parent), 5);
    this.told.textContent = "";
    this.told.append("Against you: ");
    if (!d.length) this.told.append("much the same");
    for (const q of d) this.told.append(chip(q));
  }

  /** @param {Float32Array | null} anat */
  leave(anat) {
    this.root.hidden = true;
    const { then } = this;
    this.then = null;
    if (!anat) return then?.(0, null);
    const from = finishEdit(this.from);
    then?.(this.young[this.at].egg, anat.some((v, i) => v !== from[i]) ? { from, to: anat } : null);
  }
}

/** A difference as a chip, coloured by whether it serves its owner. @param {{ text: string, good: number }} d */
export function chip(d) {
  const e = el("span", `chip ${d.good > 0 ? "better" : d.good < 0 ? "worse" : ""}`);
  e.textContent = d.text;
  return e;
}
