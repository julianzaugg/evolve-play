// @ts-check
// The gene glossary: every gene a cell expresses, with what it costs, built from the genes' own
// descriptions, for the game menu's help.

import { GENES } from "../core/genome.js";
import { expressCell } from "../core/phenotype.js";
import { cellCost, cellName, observeCell } from "./genes.js";

/** @typedef {{ i: number, tag: "" | "lost" | "gained" | "silent", changed: boolean }} GlossaryEntry */

/**
 * The genes in glossary order: those `child` changes from `parent` first (parts gained or lost, then the
 * biggest changes, silent ones last), then every other gene a cell expresses.
 * @param {Float32Array} parent
 * @param {Float32Array | null} child
 * @returns {GlossaryEntry[]}
 */
export function glossaryEntries(parent, child) {
  const base = observeCell(expressCell(parent));
  /** @type {(GlossaryEntry & { rank: number })[]} */
  const changed = [];
  /** @type {GlossaryEntry[]} */
  const rest = [];
  for (let i = 0; i < GENES.length; i++) {
    if (!child || Math.abs(child[i] - parent[i]) <= 0.005) {
      if (!GENES[i].cellDormant) rest.push({ i, tag: "", changed: false });
      continue;
    }
    const works = GENES[i].works;
    const event = works === undefined ? "" : parent[i] >= works && child[i] === 0 ? "lost" : parent[i] < works && child[i] >= works ? "gained" : "";
    const probe = new Float32Array(parent);
    probe[i] = child[i];
    const after = observeCell(expressCell(probe));
    const silent = !after.some((v, k) => Math.abs(v - base[k]) > 1e-6 * (1 + Math.abs(base[k])));
    const d = Math.abs(child[i] - parent[i]);
    changed.push({ i, tag: silent ? "silent" : event, changed: true, rank: silent ? -1 : event ? 2 + d : d });
  }
  changed.sort((a, b) => b.rank - a.rank);
  return [...changed.map(({ i, tag }) => ({ i, tag, changed: true })), ...rest];
}

/**
 * Fill a `<dl>` with the glossary: each gene's name and what it trades, with the change a mutation makes
 * (`child`), or the genome's own value when `values` is set.
 * @param {HTMLElement} list
 * @param {Float32Array} parent
 * @param {Float32Array | null} child
 * @param {{ values?: boolean, classes?: { delta: string, tag: string } }} [options]
 */
export function fillGlossary(list, parent, child, options = {}) {
  const { values = false, classes = { delta: "editor-help-delta", tag: "editor-help-tag" } } = options;
  list.replaceChildren(
    ...glossaryEntries(parent, child).flatMap(({ i, tag, changed }) => {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = cellName(i);
      const cost = cellCost(i);
      dd.textContent = `${cost.charAt(0).toUpperCase()}${cost.slice(1)}.`;
      if (child && changed) {
        dt.className = dd.className = "hit";
        const delta = document.createElement("span");
        delta.className = classes.delta;
        delta.textContent = `${parent[i].toFixed(2)} → ${child[i].toFixed(2)}`;
        dt.append(delta);
        if (tag) {
          const label = document.createElement("span");
          label.className = classes.tag;
          label.dataset.tag = tag;
          label.textContent = tag;
          dt.append(label);
        }
      } else if (values) {
        const value = document.createElement("span");
        value.className = classes.delta;
        value.textContent = parent[i].toFixed(2);
        dt.append(value);
      }
      return [dt, dd];
    }),
  );
}

/** Names of the genes a single cell carries but does not use, whose mutations are silent. */
export function dormantGeneNames() {
  return GENES.flatMap((gene, i) => (gene.cellDormant ? [cellName(i)] : []));
}
