// @ts-check
// The dead, as arrays: a body lies as it was until it is eaten or rots, then its bones, then nothing. The Creature and the
// Tribal stage keep them alike, so both are drawn by the same things.

import { ANATOMY_LENGTH } from "../anatomy/genes.js";

/** @param {number} n places */
export function createCarcasses(n) {
  const f = () => new Float64Array(n);
  return {
    capacity: n,
    /** Whose body it was, 0 for an empty place. */
    id: new Int32Array(n),
    x: f(),
    y: f(),
    energy: f(),
    full: f(),
    age: f(),
    /** Length of the body that lies there, metres. */
    length: f(),
    /** How thick it is, its weight whole, its share of its adult length, and the way it lies. */
    radius: f(),
    mass: f(),
    size: f(),
    heading: f(),
    /** Where it lay at the start of the tick, for interpolation. */
    prevX: f(),
    prevY: f(),
    prevHeading: f(),
    /** Seconds it has been bare bones. */
    bare: f(),
    /** Whether its bones have been cracked open. */
    cracked: new Uint8Array(n),
    /** Who has hold of it, an id. */
    holder: new Int32Array(n),
    lineage: new Uint16Array(n),
    style: new Int32Array(n),
    anatomies: new Float32Array(n * ANATOMY_LENGTH),
  };
}

/** @typedef {ReturnType<typeof createCarcasses>} Carcasses */
