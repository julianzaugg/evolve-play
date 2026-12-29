// @ts-check
// The play-test panel: jump straight into any stage, with its parameters (the water, the pool, the player's
// genes and body). It draws every stage's parameters from `STAGE_JUMPS` alone, so a new stage needs no UI
// work. Shown at the foot of the planet's intro panel and as a page of the game menu.

import { GENES } from "../core/genome.js";
import { STAGE_JUMPS, jumpOf, jumpSpec } from "../core/stages/jumps.js";

/** @typedef {import("../core/stages/jumps.js").JumpSpec} JumpSpec */
/** @typedef {import("../core/stages/jumps.js").ParamSpec} ParamSpec */

/**
 * @typedef {object} DevJumpHandlers
 * @property {(spec: JumpSpec) => void} onJump
 * @property {(spec: JumpSpec) => string} linkOf the address that jumps as the spec asks
 */

const REMEMBER = "evolve.devJump";

/** The specs last used, per stage, so a tester comes back to their own scenario. */
function remembered() {
  try {
    const raw = localStorage.getItem(REMEMBER);
    const data = raw ? JSON.parse(raw) : null;
    return data && typeof data === "object" ? /** @type {{ stage?: string, specs?: Record<string, Record<string, unknown>> }} */ (data) : {};
  } catch {
    return {};
  }
}

/** @param {number} v @param {ParamSpec} p */
function shown(v, p) {
  const digits = (p.step ?? 1) < 1 ? 2 : 0;
  return `${v.toFixed(digits)}${p.unit ? (p.unit === "×" ? p.unit : ` ${p.unit}`) : ""}`;
}

export class DevJump {
  /**
   * @param {HTMLElement} root
   * @param {DevJumpHandlers} handlers
   */
  constructor(root, handlers) {
    this.root = root;
    this.handlers = handlers;
    const saved = remembered();
    /** @type {Record<string, JumpSpec>} */
    this.specs = {};
    for (const j of STAGE_JUMPS) if (j.built) this.specs[j.key] = jumpSpec(j.key, saved.specs?.[j.key] ?? {});
    this.stage = saved.stage && this.specs[saved.stage] ? saved.stage : "cell";
    root.classList.add("dev-jump");
    this.render();
  }

  /** The spec the panel is set to. */
  get spec() {
    return this.specs[this.stage];
  }

  /**
   * Set the panel to a spec (a `?jump=` link's, say).
   * @param {JumpSpec} spec
   */
  set(spec) {
    if (!this.specs[spec.stage]) return;
    this.specs[spec.stage] = spec;
    this.stage = spec.stage;
    this.save();
    this.render();
  }

  save() {
    try {
      localStorage.setItem(REMEMBER, JSON.stringify({ stage: this.stage, specs: this.specs }));
    } catch {
      // Without storage the panel simply starts from the defaults next time.
    }
  }

  render() {
    const jump = /** @type {import("../core/stages/jumps.js").StageJump} */ (jumpOf(this.stage));
    const stages = document.createElement("div");
    stages.className = "jump-stages";
    stages.setAttribute("role", "group");
    stages.setAttribute("aria-label", "Stage");
    for (const j of STAGE_JUMPS) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = j.label;
      b.disabled = !j.built;
      b.title = j.built ? j.hint : `${j.label}: ${j.hint.toLowerCase()}`;
      b.setAttribute("aria-pressed", String(j.key === this.stage));
      b.addEventListener("click", () => {
        this.stage = j.key;
        this.save();
        this.render();
      });
      stages.append(b);
    }
    const hint = document.createElement("p");
    hint.className = "jump-hint";
    hint.textContent = jump.hint;

    const params = document.createElement("div");
    params.className = "jump-params";
    for (const p of jump.params) if (this.visible(p)) params.append(this.row(p));

    const actions = document.createElement("div");
    actions.className = "jump-actions";
    const go = document.createElement("button");
    go.type = "button";
    go.className = "primary";
    go.textContent = `Jump to ${jump.label.toLowerCase()}`;
    go.addEventListener("click", () => this.handlers.onJump(this.spec));
    const link = document.createElement("button");
    link.type = "button";
    link.textContent = "Copy link";
    link.addEventListener("click", async () => {
      const url = this.handlers.linkOf(this.spec);
      try {
        await navigator.clipboard.writeText(url);
        link.textContent = "Copied";
      } catch {
        // No clipboard (an insecure page, or refused): show the link to copy by hand.
        prompt("Link to this jump", url);
      }
      setTimeout(() => (link.textContent = "Copy link"), 1500);
    });
    const reset = document.createElement("button");
    reset.type = "button";
    reset.textContent = "Defaults";
    reset.title = "Reset this stage's parameters";
    reset.addEventListener("click", () => {
      this.specs[this.stage] = jumpSpec(this.stage);
      this.save();
      this.render();
    });
    actions.append(go, link, reset);
    this.root.replaceChildren(stages, hint, params, actions);
  }

  /** @param {ParamSpec} p */
  visible(p) {
    if (!p.when) return true;
    return Object.entries(p.when).every(([k, values]) => values.includes(/** @type {string | number | boolean} */ (this.spec[k])));
  }

  /**
   * Set one parameter, redrawing the panel when other parameters' visibility may follow it.
   * @param {ParamSpec} p
   * @param {unknown} value
   * @param {boolean} redraw
   */
  put(p, value, redraw) {
    this.specs[this.stage] = jumpSpec(this.stage, { ...this.spec, [p.key]: value });
    this.save();
    if (redraw) this.render();
  }

  /** @param {ParamSpec} p */
  row(p) {
    const row = document.createElement("label");
    row.className = `jump-row jump-${p.kind}`;
    const name = document.createElement("span");
    name.className = "jump-label";
    name.textContent = p.label;
    if (p.hint) row.title = p.hint;
    const value = this.spec[p.key];
    if (p.kind === "number") {
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(p.min ?? 0);
      input.max = String(p.max ?? 1);
      input.step = String(p.step ?? 0.01);
      input.value = String(value);
      const out = document.createElement("output");
      out.textContent = shown(Number(value), p);
      input.addEventListener("input", () => {
        this.put(p, input.valueAsNumber, false);
        out.textContent = shown(Number(this.spec[p.key]), p);
      });
      row.append(name, input, out);
    } else if (p.kind === "select") {
      const select = document.createElement("select");
      for (const o of p.options ?? []) {
        const option = document.createElement("option");
        option.value = o.value;
        option.textContent = o.label;
        select.append(option);
      }
      select.value = String(value);
      select.addEventListener("change", () => this.put(p, select.value, true));
      row.append(name, select);
    } else if (p.kind === "bool") {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = Boolean(value);
      box.addEventListener("change", () => this.put(p, box.checked, true));
      row.append(box, name);
    } else if (p.kind === "text") {
      const input = document.createElement("input");
      input.type = "text";
      input.value = String(value);
      input.placeholder = p.placeholder ?? "";
      input.spellcheck = false;
      input.autocomplete = "off";
      input.addEventListener("input", () => this.put(p, input.value, false));
      row.append(name, input);
    } else {
      return this.genesRow(p);
    }
    return row;
  }

  /**
   * Gene overrides: a row per gene set, each a gene picker and a slider, and a button to add another.
   * @param {ParamSpec} p
   */
  genesRow(p) {
    const box = document.createElement("div");
    box.className = "jump-row jump-genes";
    if (p.hint) box.title = p.hint;
    const head = document.createElement("div");
    head.className = "jump-genes-head";
    const name = document.createElement("span");
    name.className = "jump-label";
    name.textContent = p.label;
    const add = document.createElement("button");
    add.type = "button";
    add.textContent = "Add gene";
    const genes = /** @type {Record<string, number>} */ (this.spec[p.key]);
    // Sliders move without redrawing, so each change starts from the overrides as they are now.
    const now = () => /** @type {Record<string, number>} */ (this.spec[p.key]);
    const free = GENES.find((g) => !(g.key in genes));
    add.disabled = !free;
    add.addEventListener("click", () => {
      if (free) this.put(p, { ...now(), [free.key]: free.init }, true);
    });
    head.append(name, add);
    box.append(head);
    for (const [key, v] of Object.entries(genes)) {
      const line = document.createElement("div");
      line.className = "jump-gene";
      const pick = document.createElement("select");
      pick.setAttribute("aria-label", "Gene");
      for (const g of GENES) {
        if (g.key !== key && g.key in genes) continue;
        const option = document.createElement("option");
        option.value = g.key;
        option.textContent = g.cellLabel ?? g.label;
        pick.append(option);
      }
      pick.value = key;
      pick.addEventListener("change", () => {
        /** @type {Record<string, number>} */
        const next = {};
        for (const [k, n] of Object.entries(now())) next[k === key ? pick.value : k] = n;
        this.put(p, next, true);
      });
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.max = "1";
      slider.step = "0.01";
      slider.value = String(v);
      slider.setAttribute("aria-label", `${key} value`);
      const out = document.createElement("output");
      out.textContent = v.toFixed(2);
      slider.addEventListener("input", () => {
        this.put(p, { ...now(), [key]: slider.valueAsNumber }, false);
        out.textContent = slider.valueAsNumber.toFixed(2);
      });
      const drop = document.createElement("button");
      drop.type = "button";
      drop.className = "jump-drop";
      drop.textContent = "×";
      drop.setAttribute("aria-label", `Remove ${key}`);
      drop.addEventListener("click", () => {
        const next = { ...now() };
        delete next[key];
        this.put(p, next, true);
      });
      line.append(pick, slider, out, drop);
      box.append(line);
    }
    return box;
  }
}
