// @ts-check
// A cell's body plan: the parts it carries, where each sits on the membrane, how big it is and which way it
// is turned; how drawn out its body is, and the short spine that shapes it; and how it is painted. Player data, as the creature's body shape is (docs/reference/decisions.md, "The
// Cell stage follows the same rule"): a gene unlocks a kind of part and sets how good each copy is (see
// `cell-kit.js`); how many copies there are and where they sit are the body plan's. It is inherited as it
// is, never point-mutated as a gene is; the player builds their own cell in the Cell editor, and a wild
// cell's newly unlocked kinds grow by chance and its plan drifts a little at each division (`fitLayout`),
// so selection still acts on what wild cells carry and where. Every copy is paid for (see `expressCell`).
// See docs/log/2026-12-17-cell-editor-plan.md.
//
// Angles are measured round the membrane from the nose: 0 the nose, pi the tail, positive on the right
// flank. A part off the body's axis usually has a mirror partner on the other flank, which follows it.
// Pure data and functions: no DOM, no randomness of its own.

import { G } from "./genome.js";
import { KINDS, KIND_COUNT, PART, SPIKE_ARC, kindWorks } from "./cell-kit.js";

/** @typedef {import("./genome.js").Genome} Genome */
/** @typedef {import("./rng.js").Rng} Rng */
/** A cell's body plan: `LAYOUT_SIZE` numbers, indexed by `L`. @typedef {Float32Array} Layout */
/**
 * One placed part, as read out of a body plan.
 * @typedef {object} Placed
 * @property {number} kind see `PART`
 * @property {number} angle
 * @property {number} partner index of its mirror partner, or -1
 * @property {number} [size] how big the copy is against an ordinary one (default 1; `PART_SIZE`)
 * @property {number} [turn] how far it is turned from pointing straight out of the membrane, radians, positive
 *   as angles are (default 0; at most `TURN_MOST`); a mirror partner's is the opposite
 */

/** Most flagella and eyes a cell can carry. */
export const MAX_FLAGELLA = KINDS[PART.flagellum].max;
export const MAX_EYES = KINDS[PART.eye].max;
/** Most parts one cell can carry, of every kind together. */
export const MAX_PARTS = 32;
/** Numbers a placed part takes: its kind, its angle, its mirror partner's index (-1 for none), its size and its turn. */
export const PART_STRIDE = 5;
/** Smallest and biggest a copy may be, against an ordinary one. */
export const PART_SIZE = Object.freeze({ min: 0.6, max: 1.8 });
/** Farthest a copy may be turned from straight out of the membrane (radians). */
export const TURN_MOST = 1.1;
/**
 * The spine that shapes a cell's body: joints evenly from the nose (0) to the tail, each with a width (against
 * the plain oval's there) and a bend (how far the body's middle line is pulled aside there, in body radii).
 * Player data, like the parts. The widths move the body's flesh about and never add any (`bodyShape`).
 */
export const SPINE_JOINTS = 5;
export const JOINT_WIDTH = Object.freeze({ min: 0.45, max: 1.7 });
export const JOINT_BEND = 0.6;

/**
 * Where each value sits in a body plan. Paint is kept in the encoding of the matching look genes (0..1), so
 * a plan made from a genome looks as that genome did.
 */
export const L = Object.freeze({
  /** How drawn out the body is, 0 round .. 1 long (the elongation gene's encoding). */
  length: 0,
  hue: 1,
  saturation: 2,
  lightness: 3,
  pattern: 4,
  patternScale: 5,
  patternHue: 6,
  /** How many parts are placed. */
  count: 7,
  /** The spine's widths and bends, `SPINE_JOINTS` of each, nose first. */
  widths: 8,
  bends: 8 + SPINE_JOINTS,
  /** The placed parts, `PART_STRIDE` numbers each. */
  parts: 8 + 2 * SPINE_JOINTS,
});
export const LAYOUT_SIZE = L.parts + PART_STRIDE * MAX_PARTS;

/** The paint's slots and the look genes they replace in a cell. */
export const PAINT = Object.freeze([
  [L.hue, G.hue],
  [L.saturation, G.saturation],
  [L.lightness, G.lightness],
  [L.pattern, G.pattern],
  [L.patternScale, G.patternScale],
  [L.patternHue, G.patternHue],
]);

/** A part this close (radians) to the nose or the tail sits on the body's axis, alone, with no mirror. */
export const ON_AXIS = 0.14;
/** Flagella in pairs keep this far (radians) from the nose and the tail, clear of each other on the axis. */
export const FLAGELLA_PAIR_EDGE = 0.25;

/** @param {Layout} lay */
export const partCount = (lay) => lay[L.count] | 0;
/** @param {Layout} lay @param {number} k */
export const kindAt = (lay, k) => lay[L.parts + k * PART_STRIDE] | 0;
/** @param {Layout} lay @param {number} k */
export const angleAt = (lay, k) => lay[L.parts + k * PART_STRIDE + 1];
/** @param {Layout} lay @param {number} k */
export const partnerOf = (lay, k) => Math.round(lay[L.parts + k * PART_STRIDE + 2]);
/** @param {Layout} lay @param {number} k */
export const sizeAt = (lay, k) => lay[L.parts + k * PART_STRIDE + 3];
/** @param {Layout} lay @param {number} k */
export const turnAt = (lay, k) => lay[L.parts + k * PART_STRIDE + 4];
/** @param {Layout} lay @param {number} j */
export const widthAt = (lay, j) => lay[L.widths + j];
/** @param {Layout} lay @param {number} j */
export const bendAt = (lay, j) => lay[L.bends + j];

/**
 * Whether an angle sits on the body's axis (at the nose or the tail).
 * @param {number} a
 */
export function onAxis(a) {
  const w = Math.abs(wrapLayoutAngle(a));
  return w < ON_AXIS || Math.PI - w < ON_AXIS;
}

/**
 * An angle on the axis snapped to it: 0 at the nose, pi at the tail; any other angle as it is, wrapped.
 * @param {number} a
 */
function snapAxis(a) {
  const w = wrapLayoutAngle(a);
  if (Math.abs(w) < ON_AXIS) return 0;
  if (Math.PI - Math.abs(w) < ON_AXIS) return Math.PI;
  return w;
}

/**
 * The parts of a body plan, as a list (for editing and expressing; not for a tick).
 * @param {Layout} lay
 * @returns {Placed[]}
 */
export function partsOf(lay) {
  const out = [];
  for (let k = 0; k < partCount(lay); k++) out.push({ kind: kindAt(lay, k), angle: angleAt(lay, k), partner: partnerOf(lay, k), size: sizeAt(lay, k), turn: turnAt(lay, k) });
  return out;
}

/**
 * Write a list of parts into a body plan, in place of its own (as many as fit).
 * @param {Layout} lay
 * @param {Placed[]} parts
 */
export function setParts(lay, parts) {
  const n = Math.min(MAX_PARTS, parts.length);
  lay[L.count] = n;
  for (let k = 0; k < MAX_PARTS; k++) {
    const at = L.parts + k * PART_STRIDE;
    const p = k < n ? parts[k] : null;
    lay[at] = p ? p.kind : 0;
    lay[at + 1] = p ? p.angle : 0;
    lay[at + 2] = p && p.partner >= 0 && p.partner < n ? p.partner : -1;
    lay[at + 3] = p ? (p.size ?? 1) : 0;
    lay[at + 4] = p ? (p.turn ?? 0) : 0;
  }
}

/**
 * How many copies of a kind a body plan carries.
 * @param {Layout} lay
 * @param {number} kind
 */
export function countKind(lay, kind) {
  let n = 0;
  for (let k = 0; k < partCount(lay); k++) if (kindAt(lay, k) === kind) n++;
  return n;
}

/**
 * The angles of every copy of a kind, in the order they were placed.
 * @param {Layout} lay
 * @param {number} kind
 * @returns {Float32Array}
 */
export function anglesOf(lay, kind) {
  const out = new Float32Array(countKind(lay, kind));
  let n = 0;
  for (let k = 0; k < partCount(lay); k++) if (kindAt(lay, k) === kind) out[n++] = angleAt(lay, k);
  return out;
}

/**
 * One number of every copy of a kind, in the order they were placed.
 * @param {Layout} lay
 * @param {number} kind
 * @param {number} slot 3 its size, 4 its turn
 */
function numbersOf(lay, kind, slot) {
  const out = new Float32Array(countKind(lay, kind));
  let n = 0;
  for (let k = 0; k < partCount(lay); k++) if (kindAt(lay, k) === kind) out[n++] = lay[L.parts + k * PART_STRIDE + slot];
  return out;
}
/** The sizes of every copy of a kind, in the order of `anglesOf`. @param {Layout} lay @param {number} kind */
export const sizesOf = (lay, kind) => numbersOf(lay, kind, 3);
/** The turns of every copy of a kind, in the order of `anglesOf`. @param {Layout} lay @param {number} kind */
export const turnsOf = (lay, kind) => numbersOf(lay, kind, 4);

/**
 * Whether a body plan has room for `copies` more of a kind.
 * @param {Layout} lay
 * @param {number} kind
 * @param {number} copies
 */
export function roomFor(lay, kind, copies) {
  return partCount(lay) + copies <= MAX_PARTS && countKind(lay, kind) + copies <= KINDS[kind].max;
}

/**
 * Place a part, with its mirror partner on the other flank unless it sits on the axis or `mirror` is off.
 * A part on the axis snaps to it. Nothing is placed if there is no room for it (and its partner).
 * @param {Layout} lay
 * @param {number} kind
 * @param {number} angle
 * @param {boolean} [mirror]
 * @returns {number} the new part's index, or -1
 */
export function addPart(lay, kind, angle, mirror = true) {
  const a = snapAxis(angle);
  const pair = mirror && !onAxis(a);
  if (!roomFor(lay, kind, pair ? 2 : 1)) return -1;
  const parts = partsOf(lay);
  const k = parts.length;
  parts.push({ kind, angle: a, partner: pair ? k + 1 : -1, size: 1, turn: 0 });
  if (pair) parts.push({ kind, angle: mirrored(a), partner: k, size: 1, turn: 0 });
  setParts(lay, parts);
  return k;
}

/**
 * Remove a part and its mirror partner.
 * @param {Layout} lay
 * @param {number} k
 */
export function removePart(lay, k) {
  const parts = partsOf(lay);
  if (k < 0 || k >= parts.length) return;
  const gone = new Set([k]);
  if (parts[k].partner >= 0) gone.add(parts[k].partner);
  setParts(lay, keepParts(parts, gone));
}

/**
 * The parts not removed, their partners renumbered.
 * @param {Placed[]} parts
 * @param {Set<number>} gone
 */
function keepParts(parts, gone) {
  /** @type {number[]} */
  const index = [];
  let n = 0;
  for (let k = 0; k < parts.length; k++) index.push(gone.has(k) ? -1 : n++);
  return parts.flatMap((p, k) => (gone.has(k) ? [] : [{ ...p, partner: p.partner >= 0 ? index[p.partner] : -1 }]));
}

/**
 * Move a part; its mirror partner follows as its mirror.
 * @param {Layout} lay
 * @param {number} k
 * @param {number} angle
 */
export function movePart(lay, k, angle) {
  if (k < 0 || k >= partCount(lay)) return;
  const a = wrapLayoutAngle(angle);
  lay[L.parts + k * PART_STRIDE + 1] = a;
  const partner = partnerOf(lay, k);
  if (partner >= 0) lay[L.parts + partner * PART_STRIDE + 1] = mirrored(a);
}

/**
 * Resize a part, within `PART_SIZE`; its mirror partner follows.
 * @param {Layout} lay
 * @param {number} k
 * @param {number} size
 */
export function resizePart(lay, k, size) {
  if (k < 0 || k >= partCount(lay)) return;
  const s = Math.min(PART_SIZE.max, Math.max(PART_SIZE.min, size));
  for (const j of [k, partnerOf(lay, k)]) if (j >= 0) lay[L.parts + j * PART_STRIDE + 3] = s;
}

/**
 * Turn a part, within `TURN_MOST` of straight out of the membrane; its mirror partner turns the other way.
 * @param {Layout} lay
 * @param {number} k
 * @param {number} turn radians
 */
export function turnPart(lay, k, turn) {
  if (k < 0 || k >= partCount(lay)) return;
  const t = Math.min(TURN_MOST, Math.max(-TURN_MOST, turn));
  lay[L.parts + k * PART_STRIDE + 4] = t;
  const partner = partnerOf(lay, k);
  if (partner >= 0) lay[L.parts + partner * PART_STRIDE + 4] = -t;
}

/**
 * Shape a joint of the body's spine: how wide the body is there, and how far aside its middle line is pulled.
 * @param {Layout} lay
 * @param {number} j the joint, 0 at the nose
 * @param {number} width
 * @param {number} bend
 */
export function shapeJoint(lay, j, width, bend) {
  if (j < 0 || j >= SPINE_JOINTS) return;
  lay[L.widths + j] = Math.min(JOINT_WIDTH.max, Math.max(JOINT_WIDTH.min, width));
  lay[L.bends + j] = Math.min(JOINT_BEND, Math.max(-JOINT_BEND, bend));
}

/** Each joint's share of a plain oval's area: what a width there weighs in the body's flesh. */
const JOINT_AREA = (() => {
  const out = new Float64Array(SPINE_JOINTS);
  const n = 400;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const h = Math.sqrt(1 - (1 - 2 * u) ** 2);
    const at = u * (SPINE_JOINTS - 1);
    const j = Math.min(SPINE_JOINTS - 2, Math.floor(at));
    const f = smooth(at - j);
    out[j] += h * (1 - f);
    out[j + 1] += h * f;
    total += h;
  }
  return out.map((v) => v / total);
})();

/** @param {number} t 0..1 */
function smooth(t) {
  return t * t * (3 - 2 * t);
}

/**
 * The shape a body plan's spine gives the body, ready to read at any point along it (`alongShape`): the
 * widths scaled so that together they hold just the plain oval's flesh (pulling one joint wide thins the
 * rest, as dough does), and the bends centred, so the body turns about its middle.
 * @param {Layout} lay
 * @returns {{ widths: Float32Array, bends: Float32Array, plain: boolean }} `plain` for an unshaped oval
 */
export function bodyShape(lay) {
  const bends = new Float32Array(SPINE_JOINTS);
  /** @type {number[]} */
  const drawn = [];
  let middle = 0;
  let plain = true;
  for (let j = 0; j < SPINE_JOINTS; j++) {
    const w = widthAt(lay, j);
    if (w !== 1 || bendAt(lay, j) !== 0) plain = false;
    drawn.push(w);
    middle += bendAt(lay, j) * JOINT_AREA[j];
  }
  for (let j = 0; j < SPINE_JOINTS; j++) bends[j] = bendAt(lay, j) - middle;
  return { widths: evenFlesh(drawn), bends, plain };
}

/**
 * Widths along a body scaled so that together they hold just the plain oval's flesh.
 * @param {ArrayLike<number>} widths one a joint
 * @returns {Float32Array}
 */
export function evenFlesh(widths) {
  let flesh = 0;
  for (let j = 0; j < SPINE_JOINTS; j++) flesh += widths[j] * JOINT_AREA[j];
  return Float32Array.from({ length: SPINE_JOINTS }, (_, j) => widths[j] / flesh);
}

/**
 * A joint value read smoothly at a point along the body.
 * @param {ArrayLike<number>} values one a joint
 * @param {number} u 0 the nose .. 1 the tail
 */
export function alongShape(values, u) {
  const at = Math.min(1, Math.max(0, u)) * (SPINE_JOINTS - 1);
  const j = Math.min(SPINE_JOINTS - 2, Math.floor(at));
  const f = smooth(at - j);
  return values[j] * (1 - f) + values[j + 1] * f;
}

/**
 * Settle a part where it was set down, as Spore's editor does: on the axis it snaps to it and stands
 * alone (its partner, if any, goes); off the axis, a part with no partner gains one on the other flank if
 * `mirror` is on and there is room.
 * @param {Layout} lay
 * @param {number} k
 * @param {boolean} [mirror]
 * @returns {number} the part's index afterwards (removing a partner may renumber it)
 */
export function settlePart(lay, k, mirror = true) {
  if (k < 0 || k >= partCount(lay)) return -1;
  const a = angleAt(lay, k);
  const partner = partnerOf(lay, k);
  if (onAxis(a)) {
    const parts = partsOf(lay);
    parts[k].angle = snapAxis(a);
    parts[k].turn = 0;
    if (partner < 0) {
      setParts(lay, parts);
      return k;
    }
    parts[k].partner = -1;
    setParts(lay, keepParts(parts, new Set([partner])));
    return partner < k ? k - 1 : k;
  }
  if (partner < 0 && mirror && roomFor(lay, kindAt(lay, k), 1)) {
    const parts = partsOf(lay);
    parts[k].partner = parts.length;
    parts.push({ ...parts[k], angle: mirrored(a), partner: k, turn: -(parts[k].turn ?? 0) });
    setParts(lay, parts);
  }
  return k;
}

/**
 * Where flagellum `k` of `count` grows under the old placement gene, as a signed angle: pairs mirrored on
 * both flanks around the gene's angle, fanning towards the middle of the body; a lone flagellum on the
 * right flank wherever the gene put it; the odd one of three on the axis at the nearer end. Used to lay
 * out a cell made from a genome alone (a founder, a newcomer, an old save), so it looks as it always did.
 * @param {number} k
 * @param {number} count
 * @param {number} at flagella position gene, 0 rear .. 1 front
 */
export function flagellumAngle(k, count, at) {
  const centre = Math.PI * (1 - at);
  if (count === 1) return centre;
  if (count % 2 === 1 && k === count - 1) return centre > Math.PI / 2 ? Math.PI : 0;
  const pair = Math.floor(k / 2);
  const edge = FLAGELLA_PAIR_EDGE;
  const a = Math.max(edge, Math.min(Math.PI - edge, centre + (centre > Math.PI / 2 ? -1 : 1) * pair * 0.32));
  return k % 2 === 0 ? a : -a;
}

/**
 * Where eye `k` of `count` sat under the old eye placement gene: just behind the nose, fanning out on both
 * flanks as the gene spread them; a lone one, or an odd one out, on the midline.
 * @param {number} k
 * @param {number} count
 * @param {number} spread eye placement gene, 0 forward .. 1 to the sides
 */
export function eyeAngle(k, count, spread) {
  const fan = 0.15 + spread * 1.1;
  if (count % 2 === 1 && k === count - 1) return 0;
  const pairs = Math.floor(count / 2);
  const t = pairs <= 1 ? 1 : Math.floor(k / 2) / (pairs - 1);
  return (k % 2 === 0 ? 1 : -1) * (0.5 + t * fan);
}

/** How many flagella a genome grew before counts were the body plan's (a founder's count). @param {ArrayLike<number>} g */
export const flagellaOf = (g) => Math.min(MAX_FLAGELLA, Math.floor(g[G.flagella] * 5));
/** How many eyes a genome grew before counts were the body plan's (a founder's count). @param {ArrayLike<number>} g */
export const eyesOf = (g) => (g[G.senses] < 0.08 ? 0 : 1 + Math.min(MAX_EYES - 1, Math.floor(g[G.eyes] * 4)));

/**
 * Add parts at a list of angles, pairing each angle with its mirror image among them (as the old placement
 * genes laid parts out in mirrored pairs).
 * @param {Placed[]} parts
 * @param {number} kind
 * @param {number[]} angles
 */
function pushMirrored(parts, kind, angles) {
  const used = new Set();
  angles.forEach((a, i) => {
    if (used.has(i)) return;
    used.add(i);
    const k = parts.length;
    const twin = onAxis(a) ? -1 : angles.findIndex((b, j) => !used.has(j) && Math.abs(b + a) < 1e-4);
    parts.push({ kind, angle: snapAxis(a), partner: twin >= 0 ? k + 1 : -1 });
    if (twin >= 0) {
      used.add(twin);
      parts.push({ kind, angle: angles[twin], partner: k });
    }
  });
}

/**
 * The spike clusters along a mirrored band from `from` to `to` (radians from the nose, 0..pi): as few as
 * cover it end to end, at most four a flank, each flank's beside its mirror; one on the axis stands alone.
 * @param {number} from
 * @param {number} to
 * @returns {number[]} signed angles
 */
function spikesAlong(from, to) {
  const n = Math.max(1, Math.min(4, Math.ceil((to - from) / (2 * SPIKE_ARC) - 1e-6)));
  /** @type {number[]} */
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = n === 1 ? (from + to) / 2 : from + SPIKE_ARC + ((to - from - 2 * SPIKE_ARC) * k) / (n - 1);
    if (onAxis(a)) out.push(a);
    else out.push(a, -a);
  }
  return out;
}

/**
 * The body plan a genome implies, as its genes laid a cell out before the plan was the player's: its
 * flagella and eyes where the placement genes put them, its spines as clusters along their old band, a jaw
 * for a hunter and a filter mouth otherwise, a pair of pseudopods, four patches of cilia, a jet at the
 * rear, a dart sac at the nose and a toxin gland at the rear, each only if its gene unlocks it; its length
 * and paint its genes'. Founders, newcomers and spores are built so, so the pool looks as it did.
 * @param {ArrayLike<number>} g
 * @returns {Layout}
 */
export function layoutFromGenome(g) {
  const out = new Float32Array(LAYOUT_SIZE);
  out[L.length] = g[G.elongation];
  for (const [slot, gene] of PAINT) out[slot] = g[gene];
  shapeFromGenome(out, g);
  const centre = g[G.spineAt] * Math.PI;
  const half = 0.2 + (Math.PI - 0.2) * g[G.spineSpread];
  setParts(
    out,
    genomeParts(g, {
      flagella: Array.from({ length: flagellaOf(g) }, (_, k) => flagellumAngle(k, flagellaOf(g), g[G.flagellaAt])),
      eyes: Array.from({ length: eyesOf(g) }, (_, k) => eyeAngle(k, eyesOf(g), g[G.eyeSpread])),
      spineFrom: Math.max(0, centre - half),
      spineTo: Math.min(Math.PI, centre + half),
    }),
  );
  return out;
}

/**
 * A founder's or newcomer's body, shaped as its taper and head genes would have it (genes a cell otherwise
 * leaves dormant): from an egg, broad in front, to a pear, broad behind. Only a line's start: from then on its
 * shape is its plan's, and drifts as the rest of it does.
 * @param {Layout} lay
 * @param {ArrayLike<number>} g
 */
function shapeFromGenome(lay, g) {
  const lean = (g[G.taper] - 0.5) * 0.7;
  for (let j = 0; j < SPINE_JOINTS; j++) {
    const t = 1 - (2 * j) / (SPINE_JOINTS - 1);
    lay[L.widths + j] = 1 + lean * t;
    lay[L.bends + j] = 0;
  }
}

/**
 * Parts as a genome implies them, given where its flagella, eyes and spines sit.
 * @param {ArrayLike<number>} g
 * @param {{ flagella: number[], eyes: number[], spineFrom: number, spineTo: number }} at
 * @returns {Placed[]}
 */
function genomeParts(g, at) {
  /** @type {Placed[]} */
  const parts = [];
  parts.push({ kind: kindWorks(PART.jaw, g) ? PART.jaw : PART.filter, angle: 0, partner: -1 });
  if (kindWorks(PART.flagellum, g)) pushMirrored(parts, PART.flagellum, at.flagella);
  if (kindWorks(PART.eye, g)) pushMirrored(parts, PART.eye, at.eyes);
  if (kindWorks(PART.cilia, g)) pushMirrored(parts, PART.cilia, [0.8, -0.8, 2.3, -2.3]);
  if (kindWorks(PART.pod, g)) pushMirrored(parts, PART.pod, [0.6, -0.6]);
  if (kindWorks(PART.spike, g)) pushMirrored(parts, PART.spike, spikesAlong(at.spineFrom, at.spineTo));
  if (kindWorks(PART.jet, g)) pushMirrored(parts, PART.jet, [Math.PI]);
  if (kindWorks(PART.dart, g)) pushMirrored(parts, PART.dart, [0]);
  if (kindWorks(PART.toxin, g)) pushMirrored(parts, PART.toxin, [Math.PI]);
  // A stylet stands at the nose, before the mouth it feeds. Organs lie dormant in the plan of a line that is
  // still one cell, and work once it grows into tissue.
  if (kindWorks(PART.stylet, g)) pushMirrored(parts, PART.stylet, [0]);
  if (kindWorks(PART.muscle, g)) pushMirrored(parts, PART.muscle, [2.2, -2.2]);
  if (kindWorks(PART.tentacle, g)) pushMirrored(parts, PART.tentacle, [0.45, -0.45]);
  if (kindWorks(PART.gut, g)) pushMirrored(parts, PART.gut, [Math.PI]);
  if (kindWorks(PART.nerve, g)) pushMirrored(parts, PART.nerve, [0]);
  return parts.slice(0, MAX_PARTS);
}

/** Size of a body plan before parts were counted (saves up to version 4): flagella, eyes, a spine band, length and paint. */
export const OLD_LAYOUT_SIZE = 17;

/**
 * A body plan from a layout saved before parts were counted: its flagella and eyes where they were, its
 * spine band as clusters, its other parts as its genes imply, its length and paint as they were.
 * @param {ArrayLike<number>} old `OLD_LAYOUT_SIZE` numbers
 * @param {ArrayLike<number>} g the cell's genome
 * @returns {Layout}
 */
export function layoutFromOld(old, g) {
  const out = new Float32Array(LAYOUT_SIZE);
  out[L.length] = old[10];
  for (let k = 0; k < 6; k++) out[L.hue + k] = old[11 + k];
  out.fill(1, L.widths, L.widths + SPINE_JOINTS);
  const flagella = flagellaOf(g);
  const eyes = eyesOf(g);
  setParts(
    out,
    genomeParts(g, {
      flagella: Array.from({ length: flagella }, (_, k) => old[k]),
      eyes: Array.from({ length: eyes }, (_, k) => old[4 + k]),
      spineFrom: old[8],
      spineTo: old[9],
    }),
  );
  return out;
}

/** Numbers in a body plan before parts had a size and a turn, and bodies a spine (saves of versions 5 to 7). */
export const UNSIZED_LAYOUT_SIZE = 8 + 3 * MAX_PARTS;

/**
 * A body plan from one saved before parts had a size and a turn: every part as it was, of ordinary size and
 * pointing straight out, on a plain oval body.
 * @param {ArrayLike<number>} old `UNSIZED_LAYOUT_SIZE` numbers
 * @returns {Layout}
 */
export function layoutFromUnsized(old) {
  const out = new Float32Array(LAYOUT_SIZE);
  for (let k = 0; k < L.count; k++) out[k] = old[k];
  out.fill(1, L.widths, L.widths + SPINE_JOINTS);
  setParts(
    out,
    Array.from({ length: Math.min(MAX_PARTS, old[L.count] | 0) }, (_, k) => ({ kind: old[8 + k * 3], angle: old[9 + k * 3], partner: Math.round(old[10 + k * 3]) })),
  );
  return out;
}

/**
 * How much of the flagella's push is wasted sideways: 0 when they are balanced about the body's axis,
 * 1 when every one pushes from the same flank at right angles. A lopsided cell spends that share of its
 * thrust holding its course.
 * @param {ArrayLike<number>} angles the way each flagellum pushes from: where it sits, and how it is turned
 * @param {ArrayLike<number> | null} [sizes] how big each is, and so how hard it pushes (default all alike)
 */
export function flagellaImbalance(angles, sizes = null) {
  if (angles.length === 0) return 0;
  let side = 0;
  let all = 0;
  for (let k = 0; k < angles.length; k++) {
    const s = sizes ? sizes[k] : 1;
    side += Math.sin(angles[k]) * s;
    all += s;
  }
  return Math.min(1, Math.abs(side / all));
}

/**
 * The widest angle off the nose any eye looks from, 0 for none: eyes set on the flanks or the rear see
 * round the body.
 * @param {ArrayLike<number>} angles the eyes'
 */
export function eyeReach(angles) {
  let most = 0;
  for (let k = 0; k < angles.length; k++) most = Math.max(most, Math.abs(wrapLayoutAngle(angles[k])));
  return most;
}

/**
 * The mirror of an angle across the body's axis.
 * @param {number} a
 */
export function mirrored(a) {
  return wrapLayoutAngle(-a);
}

/**
 * An angle wrapped into (-pi, pi].
 * @param {number} a
 */
export function wrapLayoutAngle(a) {
  const w = a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
  return w === -Math.PI ? Math.PI : w;
}

/** Chance a wild daughter's plan drifts at all, and how far a part or the body's length drifts when it does. */
const DRIFT_CHANCE = 0.3;
const DRIFT_ANGLE = 0.25;
const DRIFT_LENGTH = 0.04;
/** How far a part's size and turn, and a spine joint's width and bend, drift when they do. */
const DRIFT_SIZE = 0.12;
const DRIFT_TURN = 0.2;
const DRIFT_WIDTH = 0.08;
const DRIFT_BEND = 0.04;

/**
 * Where a kind newly unlocked starts for the player, before they move it: mouths and darts at the nose,
 * flagella, jets and toxin glands at the tail, pseudopods beside the mouth, cilia, spikes and eyes in pairs; a
 * stylet at the nose, muscle along the flanks, tentacles by the mouth, a gut and a small brain inside.
 * @type {readonly number[]}
 */
const KIND_START = Object.freeze([0, 0, 0.6, Math.PI, 1.2, Math.PI, 1.6, 0, Math.PI, 0.55, 0, 2.2, 0.45, Math.PI, 0]);

/**
 * Whether a body plan still has a mouth besides part `k`: a cell may never lose its last mouth.
 * @param {Layout} lay
 * @param {number} k
 */
function otherMouth(lay, k) {
  const partner = partnerOf(lay, k);
  for (let j = 0; j < partCount(lay); j++) {
    if (j === k || j === partner) continue;
    const kind = kindAt(lay, j);
    if (kind === PART.filter || kind === PART.jaw) return true;
  }
  return false;
}

/**
 * Fit an inherited body plan to a daughter whose genes differ from her mother's: each kind she has newly
 * unlocked grows a copy, or a mirrored pair. With `rng`, at a place and as one copy or a pair by chance, as
 * for a wild daughter; without, where a player would most likely want it to start (`KIND_START`), for the
 * player to move. With `drift`, a wild daughter's plan also wanders a little, one change at a time: a part
 * moves (with its partner), grows or shrinks or turns a little, a copy of a kind she has is added, one is lost
 * (never her last mouth), or her body lengthens, swells or bends a little; so what wild cells carry, and where, evolves by selection.
 * @param {Layout} layout modified in place
 * @param {ArrayLike<number>} parent the mother's genome
 * @param {ArrayLike<number>} child the daughter's genome
 * @param {Rng | null} rng
 * @param {boolean} drift
 */
export function fitLayout(layout, parent, child, rng, drift) {
  for (let kind = 0; kind < KIND_COUNT; kind++) {
    if (kindWorks(kind, parent) || !kindWorks(kind, child) || countKind(layout, kind) > 0) continue;
    const a = rng ? (rng.next() * 2 - 1) * Math.PI : KIND_START[kind];
    addPart(layout, kind, a, rng ? rng.chance(0.6) : true);
  }
  if (!rng || !drift || !rng.chance(DRIFT_CHANCE)) return;
  const n = partCount(layout);
  const roll = rng.next();
  if (roll < 0.3 && n > 0) {
    const k = rng.int(0, n);
    movePart(layout, k, angleAt(layout, k) + rng.normal() * DRIFT_ANGLE);
    settlePart(layout, k, partnerOf(layout, k) >= 0);
  } else if (roll < 0.45 && n > 0) {
    const k = rng.int(0, n);
    if (rng.chance(0.6)) resizePart(layout, k, sizeAt(layout, k) + rng.normal() * DRIFT_SIZE);
    else if (!onAxis(angleAt(layout, k))) turnPart(layout, k, turnAt(layout, k) + rng.normal() * DRIFT_TURN);
  } else if (roll < 0.62) {
    /** @type {number[]} */
    const kinds = [];
    for (let kind = 0; kind < KIND_COUNT; kind++) if (kindWorks(kind, child) && countKind(layout, kind) > 0) kinds.push(kind);
    if (kinds.length) addPart(layout, kinds[rng.int(0, kinds.length)], (rng.next() * 2 - 1) * Math.PI, rng.chance(0.6));
  } else if (roll < 0.8 && n > 0) {
    const k = rng.int(0, n);
    const kind = kindAt(layout, k);
    if ((kind !== PART.filter && kind !== PART.jaw) || otherMouth(layout, k)) removePart(layout, k);
  } else if (roll < 0.92) {
    const j = rng.int(0, SPINE_JOINTS);
    shapeJoint(layout, j, widthAt(layout, j) + rng.normal() * DRIFT_WIDTH, bendAt(layout, j) + rng.normal() * DRIFT_BEND);
  } else {
    layout[L.length] = clamp01(layout[L.length] + rng.normal() * DRIFT_LENGTH);
  }
}

/** @param {number} v */
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
