// @ts-check
// Plain-language descriptions of genomes and phenotypes for the UI.

import { GENES } from "../core/genome.js";

/** @typedef {import("../core/genome.js").Genome} Genome */

/**
 * A gene's name in the Cell stage, where some general names (such as "Armour") do not fit a cell.
 * @param {number} i gene index
 */
export function cellName(i) {
  return GENES[i].cellLabel ?? GENES[i].label;
}

/**
 * What a gene trades off, in the Cell stage's words.
 * @param {number} i gene index
 */
export function cellCost(i) {
  return GENES[i].cellCost ?? GENES[i].cost;
}
/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

/**
 * The biggest gene changes from parent to child, e.g. "Size +0.12, Armour -0.08".
 * @param {Genome} parent
 * @param {Genome} child
 * @param {number} [count]
 */
export function describeMutations(parent, child, count = 2) {
  const deltas = GENES.map((gene, i) => ({ label: gene.label, d: child[i] - parent[i] }))
    .filter((x) => Math.abs(x.d) > 0.005)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    .slice(0, count);
  if (deltas.length === 0) return "No visible mutation";
  return deltas.map((x) => `${x.label} ${x.d > 0 ? "+" : "-"}${Math.abs(x.d).toFixed(2)}`).join(", ");
}

/**
 * Like `describeMutations`, but splits mutations into expressed ones (named) and silent ones (counted):
 * a mutation is silent when it changes nothing about the organism today, e.g. a limb gene in a cell.
 * Silent mutations are still inherited and can matter later, which is how real neutral drift works.
 * @param {Genome} parent
 * @param {Genome} child
 * @param {(p: Phenotype) => number[]} observe the traits that count as "expressed"
 * @param {(g: Genome) => Phenotype} express
 * @param {number} [count]
 * @param {(i: number) => string} [name] a gene's name for this stage
 * @param {readonly number[]} [first] genes to list before the rest: the family a mutation mostly touched
 */
export function describeExpressedMutations(parent, child, observe, express, count = 3, name = (i) => GENES[i].label, first = []) {
  const base = observe(express(parent));
  const expressed = [];
  let silent = 0;
  for (let i = 0; i < GENES.length; i++) {
    const d = child[i] - parent[i];
    if (Math.abs(d) <= 0.005) continue;
    const probe = new Float32Array(parent);
    probe[i] = child[i];
    const after = observe(express(probe));
    const changed = after.some((v, k) => Math.abs(v - base[k]) > 1e-6 * (1 + Math.abs(base[k])));
    if (!changed) {
      silent++;
      continue;
    }
    // A body part switching off or on is news in itself: say so plainly, and list it first.
    const works = GENES[i].works;
    const event = works === undefined ? "" : parent[i] >= works && child[i] === 0 ? "lost" : parent[i] < works && child[i] >= works ? "gained" : "";
    expressed.push({ label: name(i), d, event, lead: first.includes(i) });
  }
  expressed.sort(
    (a, b) => Number(b.event !== "") - Number(a.event !== "") || Number(b.lead) - Number(a.lead) || Math.abs(b.d) - Math.abs(a.d),
  );
  const parts = expressed
    .slice(0, count)
    .map((x) => (x.event ? `${x.label} ${x.event}` : `${x.label} ${x.d > 0 ? "+" : "-"}${Math.abs(x.d).toFixed(2)}`));
  if (expressed.length > count) parts.push(`${expressed.length - count} more`);
  if (silent > 0) parts.push(`${silent} silent`);
  return parts.length ? parts.join(", ") : "No mutations";
}

/** Where a gene fragment came from, in words, indexed by `SOURCE` in core/stages/fragments.js. */
export const FRAGMENT_SOURCES = Object.freeze(["a grazer", "a hunter", "a tissue body"]);

/** Everything about a cell that a mutation can visibly or functionally change. */
export const observeCell = (/** @type {Phenotype} */ p) => [
  p.radius,
  p.mass,
  p.maxSwimSpeed,
  p.turnRate,
  p.metabolism,
  p.senseRadius,
  p.eyeCount,
  p.armour,
  p.spines,
  p.gape,
  p.engulf,
  p.darts,
  p.toxin,
  p.diet,
  p.flagellaCount,
  p.ciliaDensity,
  p.hue,
  p.saturation,
  p.lightness,
  p.patternHue,
  p.patternScale,
  p.pattern === "none" ? 0 : p.pattern === "stripes" ? 1 : 2,
  p.bodyJoints,
  p.headRadius,
  // Where parts sit counts only while the parts exist.
  p.spineCount > 0 ? p.spineFrom : 0,
  p.spineCount > 0 ? p.spineTo : 0,
  p.flagellaCount > 0 ? p.flagellaAt : 0,
  p.fieldOfView,
  p.mouth,
  p.jet,
  // Matters only to tissue, but a cell carries it on its way there: the editor names it.
  p.differentiation,
  p.stylet ?? 0,
  p.muscle ?? 0,
  p.tentacles ?? 0,
  p.gut ?? 0,
  p.nerve ?? 0,
  p.photo,
  p.sunShield,
];
