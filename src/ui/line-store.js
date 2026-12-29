// @ts-check
// The line a player brought out of the pool, kept in the browser between the Cell stage and the Creature stage's page: its
// founder, the world it is on, and where on it the pool lies.

/** @typedef {import("../core/stages/creature-founders.js").Founder} Founder */
/** @typedef {{ seed: string, world: string, name: string, near: number[] | null, founder: Founder }} Line */

const KEY = "evolve.line";

/** @param {Line} line */
export function keepLine({ seed, world, name, near, founder }) {
  localStorage.setItem(KEY, JSON.stringify({ seed, world, name, near, genome: Array.from(founder.genome), anatomy: Array.from(founder.anatomy), style: founder.style ?? 0 }));
}

/**
 * The line last brought ashore, or null when there is none or it cannot be read.
 * @param {number} genes how many genes a genome has now, and `values` how many an anatomy: one from an older game is let go
 * @param {number} values
 * @returns {Line | null}
 */
export function keptLine(genes, values) {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!d || d.genome?.length !== genes || d.anatomy?.length !== values) return null;
    return { seed: String(d.seed), world: String(d.world ?? "earthlike"), name: String(d.name), near: Array.isArray(d.near) ? d.near : null, founder: { genome: Float32Array.from(d.genome), anatomy: Float32Array.from(d.anatomy), style: Number(d.style) || 0 } };
  } catch {
    return null;
  }
}
