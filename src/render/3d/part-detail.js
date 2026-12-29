// @ts-check
// How finely an authored part is drawn. A part is sculpted for the editor's close-ups (up to 90,000 triangles), and on a
// creature across a clearing it is a few dozen pixels, so each has lighter forms, made once by tools/part-lods.js and picked
// by how large the part is on the screen. Plain data and functions: no three.js, no DOM.

/** Triangles wanted in each lighter form (a part with few to begin with gets fewer: a third, a ninth and so on). */
export const LOD_TARGETS = Object.freeze([12000, 1500, 350]);
/** A part longer than this on the screen, in pixels, is drawn whole; longer than the next in its first lighter form; ... */
export const LOD_PIXELS = Object.freeze([420, 130, 40]);
/** Once every part of a creature is in this form or a lighter one, they are drawn as one mesh (merged-parts.js). */
export const MERGE_FROM = 2;
/** How far past a mark a part must go before it changes back, so that one at the mark does not flicker. */
const HOLD = 1.15;

const MAGIC = 0x4c4f4431;

/**
 * Which form suits a part.
 * @param {number} pixels its length on the screen
 * @param {number} [now] the form it is drawn in
 * @returns {number} 0 the whole part, then lighter
 */
export function detailFor(pixels, now = -1) {
  let level = 0;
  for (let k = 0; k < LOD_PIXELS.length; k++) {
    const mark = now > k ? LOD_PIXELS[k] * HOLD : LOD_PIXELS[k];
    if (pixels < mark) level = k + 1;
  }
  return level;
}

/** A glb's check sum, to tell when it has been rebuilt. @param {ArrayBuffer} buf */
export function glbSum(buf) {
  const b = new Uint8Array(buf);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193);
  return h >>> 0;
}

/**
 * The lighter forms as a file: a header of 32-bit numbers (magic, the glb's sum, its vertices, how many forms, then each
 * form's indices), and the indices, 16 bits each.
 * @param {ArrayLike<number>[]} levels
 * @param {number} vertices
 * @param {number} sum
 * @returns {ArrayBuffer}
 */
export function packLods(levels, vertices, sum) {
  if (vertices > 65535) throw new Error("too many vertices for 16-bit indices");
  const head = Uint32Array.from([MAGIC, sum, vertices, levels.length, ...levels.map((l) => l.length)]);
  const all = levels.flatMap((l) => Array.from(l));
  const out = new ArrayBuffer(head.byteLength + all.length * 2);
  new Uint32Array(out, 0, head.length).set(head);
  new Uint16Array(out, head.byteLength).set(all);
  return out;
}

/**
 * @param {ArrayBuffer} buf
 * @returns {{ sum: number, vertices: number, levels: Uint16Array[] }}
 */
export function unpackLods(buf) {
  const h = new Uint32Array(buf, 0, 4);
  if (h[0] !== MAGIC) throw new Error("not a part's lighter forms");
  const counts = new Uint32Array(buf, 16, h[3]);
  let at = 16 + h[3] * 4;
  const levels = Array.from(counts, (n) => {
    const l = new Uint16Array(buf, at, n);
    at += n * 2;
    return l;
  });
  return { sum: h[1], vertices: h[2], levels };
}

/**
 * The vertices a triangle list uses, in order, and the list over those alone.
 * @param {ArrayLike<number>} index
 * @param {number} vertices
 * @param {boolean} [flip] wind the triangles the other way (a mirrored part)
 * @returns {{ keep: Uint32Array, index: Uint16Array }}
 */
export function compact(index, vertices, flip = false) {
  const to = new Int32Array(vertices).fill(-1);
  /** @type {number[]} */
  const keep = [];
  const out = new Uint16Array(index.length);
  for (let i = 0; i < index.length; i++) {
    const v = index[flip && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i];
    if (to[v] < 0) {
      to[v] = keep.length;
      keep.push(v);
    }
    out[i] = to[v];
  }
  return { keep: Uint32Array.from(keep), index: out };
}
