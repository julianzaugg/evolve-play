// @ts-check
// What each tribe has seen of the valley and what it sees now, in squares (docs/design/tribal-stage.md, "What is seen"). A
// rule and not only a way of drawing: nobody, led by a person or not, can work or build on land that none of theirs has seen.
// Pure.

import { WILD } from "./tribal-measures.js";
import { STEP } from "./tribal-ground.js";

/** @typedef {import("./tribal.js").TribalStage} TribalStage */
/** @typedef {import("./tribal.js").Tribe} Tribe */

/** How far a building's people see from it, metres. */
const FROM = Object.freeze(/** @type {Record<string, number>} */ ({ hearth: 34, watch: 62, outpost: 32 }));
const ELSE = 14;
/** What a camp knows of the land about it when it settles, metres. */
export const KNOWN_AT_FIRST = 48;

export class Sight {
  /** @param {number} size of the chart, metres */
  constructor(size) {
    this.cols = Math.ceil(size / STEP);
    /** Squares seen at some time, and those seen now. */
    this.known = new Uint8Array(this.cols * this.cols);
    this.now = new Uint8Array(this.cols * this.cols);
    /** Others' buildings they have seen, by id. @type {Set<number>} */
    this.buildings = new Set();
  }

  /** @param {number} x @param {number} y */
  cell(x, y) {
    const n = this.cols;
    return Math.max(0, Math.min(n - 1, Math.floor(y / STEP))) * n + Math.max(0, Math.min(n - 1, Math.floor(x / STEP)));
  }
  /** @param {number} x @param {number} y */
  knows(x, y) {
    return this.known[this.cell(x, y)] === 1;
  }
  /** @param {number} x @param {number} y */
  sees(x, y) {
    return this.now[this.cell(x, y)] === 1;
  }

  /** @param {number} x @param {number} y @param {number} r metres */
  look(x, y, r) {
    const n = this.cols;
    const [i0, i1] = [Math.max(0, Math.floor((x - r) / STEP)), Math.min(n - 1, Math.floor((x + r) / STEP))];
    const [j0, j1] = [Math.max(0, Math.floor((y - r) / STEP)), Math.min(n - 1, Math.floor((y + r) / STEP))];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (((i + 0.5) * STEP - x) ** 2 + ((j + 0.5) * STEP - y) ** 2 > r * r) continue;
        this.now[j * n + i] = this.known[j * n + i] = 1;
      }
    }
  }
}

/** Everybody looks about. @param {TribalStage} s */
export function lookAbout(s) {
  const A = s.agents;
  for (const t of s.tribes) t.sight.now.fill(0);
  for (const b of s.buildings) if (b.built >= 1) s.tribes[b.tribe].sight.look(b.x, b.y, FROM[b.kind] ?? ELSE);
  // Far-seeing bodies make better scouts.
  for (let i = 0; i < A.highWater; i++) if (A.alive[i] && A.lineage[i] < WILD) s.tribes[A.lineage[i]].sight.look(A.x[i], A.y[i], Math.max(11, Math.min(24, A.sight[i] * 0.7)) + (s.folk.scout[i] ? 5 : 0));
  for (const t of s.tribes) if (t.alive) for (const b of s.buildings) if (b.tribe !== t.id && t.sight.sees(b.x, b.y)) t.sight.buildings.add(b.id);
}

/** Where a scout goes next: land near home that nobody has seen and one can walk to; false when none is found. @param {TribalStage} s @param {Tribe} t @param {number} i */
export function nextUnseen(s, t, i) {
  const A = s.agents;
  const F = s.folk;
  let best = Infinity;
  for (let k = 0; k < 26; k++) {
    const a = s.fates.next() * Math.PI * 2;
    const d = s.fates.range(14, 40 + k * 4);
    const [x, y] = [A.x[i] + Math.cos(a) * d, A.y[i] + Math.sin(a) * d];
    if (x < 8 || y < 8 || x > s.ground.size - 8 || y > s.ground.size - 8 || t.sight.knows(x, y) || !s.ground.isOpen(x, y)) continue;
    // Near home first, and not back and forth.
    const worth = d + 0.45 * s.homeDistance(t, x, y);
    if (worth >= best || s.valley.pathLength(A.x[i], A.y[i], x, y, t.lore.has("rafts")) > d * 2.5) continue;
    best = worth;
    F.postX[i] = x;
    F.postY[i] = y;
  }
  return best < Infinity;
}
