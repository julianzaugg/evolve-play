// @ts-check
// The Cell editor's palette, as Spore's: a row each of mouths, movement, weapons and eyes, every kind of
// part a tile, and a row for what the body itself is made of (its wall, chloroplasts, sun shield, sticky coat
// and specialised cells), whose offers are taken with a click. A kind the line has evolved is bright, with its level and how many the design carries; a
// kind an offer brings (a mutation in the line, or a fragment the cell carries) glows, and dragging it on
// takes that offer; a kind not yet evolved is a dark slot. Pure functions, kept apart from the DOM.

import { JAW_DIET, KINDS, KIND_COUNT, PART, ROWS, isOrgan, kindLevel } from "../../core/cell-kit.js";
import { countKind } from "../../core/cell-layout.js";
import { G } from "../../core/genome.js";
import { expressCell, radiusOf } from "../../core/phenotype.js";
import { BITE_HOW } from "../../core/stages/ways.js";
import { CELL_PARTS, partChanges } from "../../core/stages/cell-parts.js";
import { TISSUE_ADHESION, TISSUE_DIFF, canTissue, cellsOf } from "../../core/tissue.js";

/** @typedef {import("../../core/genome.js").Genome} Genome */
/** @typedef {import("../../core/stages/designs.js").Offer} Offer */
/** @typedef {import("../../core/cell-kit.js").Row} Row */

/** The part (see `CELL_PARTS`) whose offers unlock or raise each kind, by kind; none for a filter mouth. */
export const KIND_OFFER = Object.freeze(["", "mouth", "pseudopods", "flagella", "cilia", "jet", "spines", "darts", "toxin", "eyes", "stylet", "muscle", "tentacles", "", "nerve"]);

/** The sound each kind makes in the hand (`PART_TIMBRES`), by kind. */
export const KIND_TIMBRE = Object.freeze(/** @type {const} */ (["eyes", "eyes", "flagella", "flagella", "flagella", "jet", "spines", "spines", "jet", "eyes", "spines", "organ", "organ", "organ", "eyes"]));

/** Row headings, as Spore's palette asks them. */
export const ROW_NAMES = Object.freeze({ mouths: "Mouths", movement: "Movement", weapons: "Weapons", eyes: "Senses", organs: "Organs" });

/** Which cells carry each kind, and where they live, for a slot not yet evolved (see `FOUNDERS`). */
const WHERE = Object.freeze([
  "",
  "hunters",
  "Crawlers in slack water",
  "most swimmers in open water",
  "Drifters in the open water's blooms",
  "Embers at the vents",
  "Urchins on the reef",
  "Stalkers, which hunt in every kind of water",
  "Bloomers in the weed beds",
  "almost any cell",
  "Urchins on the reef",
  "Clingers, the bodies of many cells",
  "Graspers, the great hunters of the deep",
  "bodies of many cells",
  "the biggest bodies of the deep",
]);

/** What each kind opens or beats, for the palette: the reason to go and find it. */
const FOR = Object.freeze({
  jaw: "Bites soft cells; a thick wall turns it.",
  pod: "Opens the rich clumps of debris in slack water.",
  toxin: "Makes you proof against poison, so you can eat the weed beds' poison algae.",
  stylet: "Opens the reef's shelled algae, and drills through walls no jaw can bite.",
  tentacle: "Holds spiny prey off its spikes.",
});

/**
 * What the body itself may be made of: each a part of `CELL_PARTS` with no place on the membrane.
 * @type {readonly { key: string, label: string, does: string }[]}
 */
export const BODY_KINDS = Object.freeze([
  { key: "wall", label: "Wall", does: "blunts bites and darts; heavy, and slow to swim in" },
  { key: "chloroplasts", label: "Chloroplasts", does: "make food from light; best near the surface" },
  { key: "shield", label: "Sun shield", does: "keeps the brightest light from burning you" },
  { key: "sticky", label: "Sticky coat", does: "holds cells together: a body of many needs it" },
  { key: "specialised", label: "Specialised", does: "share a body's work: a body of many needs them" },
  { key: "mouth", label: "Diet", does: "what your mouths take best, from algae to meat" },
]);

/**
 * One of the body's own tiles.
 * @typedef {object} BodyTile
 * @property {string} key
 * @property {string} label
 * @property {string} does
 * @property {number} level as the player reads it, 0 for none
 * @property {string} levelName
 * @property {number} gain the offer that raises it, or -1
 * @property {number} loss the offer that lowers it, or -1
 * @property {number} taken the offer of it taken, or -1
 * @property {number} towards how near the mark tissue needs it is, 0..1; -1 where tissue asks nothing
 */

/**
 * The body's tiles for a design.
 * @param {Genome} genome the design's genes, with the offers taken so far
 * @param {Offer[]} offers
 * @param {Set<number>} taken
 * @returns {BodyTile[]}
 */
export function bodyTiles(genome, offers, taken) {
  const p = expressCell(genome);
  const own = bodyOffers(offers);
  return BODY_KINDS.map(({ key, label, does }) => {
    const part = /** @type {(typeof CELL_PARTS)[number]} */ (CELL_PARTS.find((c) => c.key === key));
    const level = part.level(genome, p);
    const at = (/** @type {boolean} */ gain) => own.find((k) => offers[k].key === key && offers[k].gain === gain && !taken.has(k)) ?? -1;
    const mark = key === "sticky" ? genome[G.adhesion] / TISSUE_ADHESION : key === "specialised" ? genome[G.differentiation] / TISSUE_DIFF : -1;
    return { key, label, does, level, levelName: part.names[level], gain: at(true), loss: at(false), taken: own.find((k) => offers[k].key === key && taken.has(k)) ?? -1, towards: Math.min(1, mark) };
  });
}

/** Level names, as the player reads them. */
const ROMAN = ["", "I", "II", "III"];

/**
 * One tile.
 * @typedef {object} Tile
 * @property {number} kind
 * @property {string} label
 * @property {Row} row
 * @property {string} does
 * @property {"ready" | "new" | "locked" | "later"} state ready: evolved and placeable; new: an offer brings it;
 *   later: an organ, which only a body of many cells can use; locked: not evolved
 * @property {number} level 0 locked, else I to III
 * @property {string} levelName
 * @property {number} count copies the design carries
 * @property {number} max
 * @property {number} offer the offer that unlocks it (for a new kind) or raises it (for an evolved one), or -1
 * @property {string} offerText
 * @property {number} taken the offer of it taken already (which brought it or raised it), or -1
 * @property {string} nextLevel the level the offer would raise it to, "" for none
 * @property {string} hint
 * @property {string} where where a kind not yet evolved is found
 * @property {string} use what it opens or beats, "" for nothing in particular
 */

/**
 * Whether an offer unlocks or raises a kind.
 * @param {number} kind
 * @param {Offer} o
 */
export function offerForKind(kind, o) {
  if (!o.gain || o.key !== KIND_OFFER[kind]) return false;
  // A mouth offer brings a jaw only when it raises the diet past biting.
  return kind !== PART.jaw || o.value > JAW_DIET;
}

/**
 * The palette for a design.
 * @param {Genome} genome the design's genes, with the offers taken so far
 * @param {Float32Array} layout its body plan
 * @param {Offer[]} offers what the design may take
 * @param {Set<number>} taken
 * @returns {Tile[]}
 */
export function paletteOf(genome, layout, offers, taken) {
  /** @type {Tile[]} */
  const out = [];
  const many = cellsOf(radiusOf(genome[G.size]), canTissue(genome)) > 1;
  for (let kind = 0; kind < KIND_COUNT; kind++) {
    const d = KINDS[kind];
    const later = isOrgan(kind) && !many;
    const level = later ? 0 : kindLevel(kind, genome);
    const offer = offers.findIndex((o, k) => !taken.has(k) && offerForKind(kind, o));
    const state = later ? "later" : level > 0 ? "ready" : offer >= 0 ? "new" : "locked";
    const offerText = offer >= 0 ? offers[offer].text + (offers[offer].from === "fragment" ? " (from a fragment you carry)" : offers[offer].from === "mate" ? " (from your mate)" : " (a mutation in your line)") : "";
    out.push({
      kind,
      label: d.label,
      row: d.row,
      does: d.does,
      state,
      level,
      levelName: ROMAN[level] ?? "",
      count: countKind(layout, kind),
      max: d.max,
      offer,
      offerText,
      taken: offers.findIndex((o, k) => taken.has(k) && offerForKind(kind, o)),
      nextLevel: offer >= 0 && level > 0 ? ROMAN[kindLevel(kind, withAllele(genome, offers[offer]))] : "",
      where: WHERE[kind],
      use: /** @type {Record<string, string>} */ (FOR)[d.key] ?? "",
      hint:
        state === "later"
          ? "An organ: it takes a body of many cells."
          : state === "locked"
          ? `Not yet evolved: ${kind === PART.jaw ? BITE_HOW : `a mutation in your line may bring it, or take it from ${WHERE[kind]}.`}`
          : state === "new"
            ? `New: ${offerText}. Drag it onto your cell to take it.`
            : `${d.does}. Level ${ROMAN[level]}; ${countKind(layout, kind)} of at most ${d.max}.`,
    });
  }
  return out;
}

/**
 * A genome with an offer taken.
 * @param {Genome} genome
 * @param {Offer} o
 */
function withAllele(genome, o) {
  const g = new Float32Array(genome);
  g[o.gene] = o.value;
  return g;
}

/**
 * One thing a visit to the editor has changed.
 * @typedef {object} Change
 * @property {string} text as the player reads it: "Spike I, 2 of them", "Flagellum I to II", "Eye: 1 to 3"
 * @property {"new" | "up" | "more" | "less" | "size"} sort a kind the body did not have, a better level, more or
 *   fewer copies (or a lower level), a size up
 * @property {number} kind the kind of part, or -1 for the body's own
 */

/**
 * What a design changes against the body it began from: parts gained, raised, added and taken off, what the body
 * is made of, and its size. What the editor shows as this visit's work.
 * @param {Genome} before
 * @param {Float32Array} layoutBefore
 * @param {Genome} after
 * @param {Float32Array} layoutAfter
 * @returns {Change[]}
 */
export function changesOf(before, layoutBefore, after, layoutAfter) {
  /** @type {Change[]} */
  const out = [];
  const size = partChanges(before, after).find((c) => c.key === "size");
  if (size) out.push({ text: size.text.replace(/^Size: /, "Grows: "), sort: "size", kind: -1 });
  KINDS.forEach((d, kind) => {
    const n0 = countKind(layoutBefore, kind);
    const n1 = countKind(layoutAfter, kind);
    const l0 = kindLevel(kind, before);
    const l1 = kindLevel(kind, after);
    if (n1 > 0 && n0 === 0) out.push({ text: `${d.label} ${d.gene < 0 ? "" : `${ROMAN[l1]} `}× ${n1}`, sort: "new", kind });
    else {
      if (l1 !== l0 && n1 > 0) out.push({ text: `${d.label} ${ROMAN[l0] || "0"} → ${ROMAN[l1] || "0"}`, sort: l1 > l0 ? "up" : "less", kind });
      if (n1 !== n0) out.push({ text: n1 === 0 ? `No ${d.label.toLowerCase()}` : `${d.label} × ${n0} → ${n1}`, sort: n1 > n0 ? "more" : "less", kind });
    }
  });
  const own = new Set(BODY_KINDS.map((b) => b.key));
  for (const c of partChanges(before, after)) if (own.has(c.key)) out.push({ text: c.text, sort: c.gain ? "up" : "less", kind: -1 });
  return out;
}

/**
 * The offers that are not about a kind of part: the body's own (wall, chloroplasts, sun shield, sticky
 * coat, specialisation), a diet that changes the mouth without bringing a jaw, and any loss.
 * @param {Offer[]} offers
 * @returns {number[]} their indices
 */
export function bodyOffers(offers) {
  /** @type {number[]} */
  const out = [];
  offers.forEach((o, k) => {
    for (let kind = 0; kind < KIND_COUNT; kind++) if (offerForKind(kind, o)) return;
    // A kind's level raised is taken on its tile; a kind's loss is not worth a body offer, since its
    // copies can simply be taken off.
    if (o.gain && KIND_OFFER.includes(o.key) && o.key !== "mouth") return;
    if (!o.gain && KIND_OFFER.includes(o.key) && o.key !== "mouth") return;
    out.push(k);
  });
  return out;
}

export { ROWS };
