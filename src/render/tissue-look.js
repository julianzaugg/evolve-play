// @ts-check
// How a body of many cells is told from a single cell at a glance, whatever is drawing it. A part of a given
// make is about as big on any body, so on a body hundreds of times a cell's mass each is small and fine: that
// alone says how big it is, as a mouse's whiskers and an elephant's do. Pure, render-side.

/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

/** A part's size on a body of many cells, against the same part's on a lone cell, both measured in body radii. */
export const TISSUE_PARTS = 0.6;

/** Whether a phenotype is a body of many cells. @param {Phenotype} p */
export const isTissue = (p) => (p.cells ?? 1) > 1;

/** What a body's outside parts are drawn at, against their size on a lone cell. @param {Phenotype} p */
export const partScale = (p) => (isTissue(p) ? TISSUE_PARTS : 1);
