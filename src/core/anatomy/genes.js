// @ts-check
// Anatomy genes: the creature's body plan as a block of float genes in [0, 1], carried beside the genome.
//
// The block is separate from `GENES` (src/core/genome.js) on purpose: appending there would add draws
// inside `mutate` and shift every seeded stream. It is mutated on its own stream (`rng.fork("anatomy")`,
// see mutate.js). Every structure is a point on continuous axes, never a discrete part type: an appendage
// slot is one gene block, so a fin can become a leg by degrees (`skeleton` and `webbing`); named palette
// parts are presets on those axes (presets.js).
//
// Layout (offsets are frozen, so saved anatomies stay readable):
// - header (10): body size, build, posture and neck;
// - spine (10 stations x 3): girth, depth and lift, interpolated along the body (u 0 nose .. 1 tail tip);
// - head and mouth (12);
// - appendages (8 slots x 20), eyes (3 x 7), feelers (2 x 6), details (6 x 11): slot blocks, each with
//   `present` (>= 0.5 expresses it), `at` (u along the body) and `around` (0 dorsal midline .. 1 ventral
//   midline; within `MIDLINE` of either end a part is single, otherwise a mirrored pair);
// - paint and skin (24); the neck's and the tail's length (2, layout 5, in what were the first two reserve genes);
//   reserve (2);
// - limb shapes (8 app slots x 13, layout 4): the shape the player gave a limb in the editor, by its joint balls
//   (`posed`, then up to `SHAPE_POINTS` joints relative to the limb's root). An unshaped limb is laid from its genes;
// - mouths (layout 6, 8 slots): every mouth is a free part like any other, placed anywhere (`seated`, `at`, `around`,
//   `lean`, `spin`) or, unseated, on the face where `mouthAt` puts it; its family genes are the ones the head held
//   before layout 6, which stay in the head block unused (`LEGACY_MOUTH_GENES`) so the block's offsets and every
//   mutation draw keep; a body always has a mouth (the editor and mutation never take the last);
// - more slots of every kind (layout 6: 16 limbs with their shapes, 9 eyes, 6 feelers, 18 details), appended after
//   all of that so every older offset, saved block and mutation draw stays as it was: parts are free, as in Spore,
//   up to a cap for performance only. A slot's genes are found through `A.slot` and `SLOT_BLOCKS[kind].offsets`,
//   never by arithmetic on a base;
// - the body's shape (layout 7, `A.body`): the spine's bend, the body's pitch, the neck's tilt, the neck's and tail's
//   length, the vertebrae and the thickness along the body. These are NOT genes: they are real values in real units
//   (radians, body lengths), set by the player in the editor, inherited as they are and never point-mutated (decisions.md,
//   "Genes pick parts and scale them"). They are appended after everything, so every older offset keeps; the header's,
//   the spine's and the trunk's old genes (`LEGACY_BODY_GENES`) stay in place, unread, so every mutation draw keeps;
// - the parts' shape handles (layout 8, `A.handles`): per limb, eye and mouth slot, `HANDLES_PER_SLOT` real values, each
//   a handle's progress 0 .. 1 or `HANDLE_UNSET` (the part's default). Player data like the body's shape, never mutated
//   (docs/design/part-handles.md); a mouth's handles carry what were its `snout`, `gape` and `teeth` genes;
// - the spine (layout 9, `A.spine`): Spore's chain of vertebrae, nose first: how many, the gap between them and the
//   body's thickness, then per vertebra the direction from it to the next (radians, in the body's side plane, absolute:
//   the body's posture is the chain's own), its half-width multiplier and its depth's log2 ratio. Player data like the
//   rest of the body's shape; it replaces layout 7's stations, pitch, neck tilt and neck and tail lengths, which stay in
//   place, unread, and are converted into the chain when an older block is read (`spineFromLegacy`);
// - the parts' turns (layout 10, `A.turn`): how far the player has turned an eye, a mouth or a limb's foot or hand from the
//   way it is set down, by the editor's ring and ball: a rotation vector (radians) in the part's own frame. Player data,
//   never mutated; zero in every older block.
// - the look (layout 11, `A.look`): the choices beyond the paint's colours (looks.js): hide, pattern, horn and bone,
//   finish, set colours. A species shares them, they are never point-mutated, and they are 0 (the old look) in an older block.

/** @typedef {Float32Array} AnatomyGenes */
/** @typedef {{ count: number, spacing: number, thickness: number, posture: number, dir: (i: number) => number, width: (i: number) => number, depthExp: (i: number) => number }} SpineOffsets */
/** @typedef {{ pitch: number, neckPitch: number, neckLength: number, tailLength: number, vertebrae: number, thickness: number, angle: (i: number) => number, width: (i: number) => number, depthExp: (i: number) => number }} BodyOffsets */

/** A slot is expressed from this value of its `present` gene; below it, it drifts dormant. */
export const PRESENT = 0.5;
/** Within this of either end of `around` a part sits on the midline, single; otherwise it is a pair. */
export const MIDLINE = 0.06;

/** The header as laid out (offsets are frozen): the shape ones (`vertebrae`, `length`, `posture`, `neck`) are layout 7's `A.body` now. */
export const HEADER_GENES = Object.freeze(["size", "vertebrae", "length", "muscle", "stiffness", "respiration", "bladder", "venom", "posture", "neck"]);
/** The header's genes that are still genes: the body's size and physiology. */
export const HEADER_LIVE_GENES = Object.freeze(["size", "muscle", "stiffness", "respiration", "bladder", "venom"]);
export const STATIONS = 10;
export const STATION_GENES = Object.freeze(["girth", "depth", "lift"]);
/** The head block as laid out: its own shape genes, and the mouth's genes from before layout 6 (unused since). */
export const HEAD_GENES = Object.freeze(["width", "depth", "snout", "gape", "jaw", "teeth", "beak", "filter", "mouthAt", "crest", "cheek", "jawMuscle", "hook", "mandible"]);
/** The mouth's genes the head held before layout 6: unused since (each mouth is a slot), kept in place. */
export const LEGACY_MOUTH_GENES = Object.freeze(["snout", "gape", "jaw", "teeth", "beak", "filter", "mouthAt", "jawMuscle", "hook", "mandible"]);
/** The head's own genes: its shape. */
export const HEAD_SHAPE_GENES = Object.freeze(HEAD_GENES.filter((g) => !LEGACY_MOUTH_GENES.includes(g)));
/**
 * A mouth slot (layout 6): `seated` (below 0.5 the mouth sits on the face, where `mouthAt` puts it, as every mouth did
 * before; from 0.5 it sits where the player put it), its seat on the skin (`at`, `around` as other parts, `lean` tilting
 * its axis from the skin's normal towards the nose (above 0.5) or the tail, `spin` about that axis) and `size`, then
 * the mouth's family genes.
 */
export const MOUTH_GENES = Object.freeze(["present", "seated", "at", "around", "lean", "spin", "size", ...LEGACY_MOUTH_GENES]);
/**
 * The mouth's genes that shaped it until layout 8 and are read no more: its snout and gape are its handles now (the
 * player's, decided 2026-12-12). They keep their place, and mutation still draws for them, so every stream keeps; the
 * `teeth` gene stays read, as the mouth's kind (toothed or not), while the teeth's size is a handle.
 */
export const MOUTH_SHAPE_GENES = Object.freeze(["snout", "gape"]);
export const APP_GENES = Object.freeze([
  "present", "at", "around", "sweep", "elevation", "length", "girth", "taper",
  "joints", "bend", "skeleton", "webbing", "rays", "spread", "keratin", "pad",
  "curl", "studs", "fuse", "membrane",
]);
export const EYE_GENES = Object.freeze(["present", "at", "around", "size", "grade", "bulge", "stalk"]);
export const FEELER_GENES = Object.freeze(["present", "at", "around", "length", "girth", "sting"]);
export const DETAIL_GENES = Object.freeze(["present", "kind", "at", "around", "length", "size", "count", "span", "sweep", "branch", "curl"]);
export const PAINT_GENES = Object.freeze([
  "baseHue", "baseSat", "baseLight",
  "coatHue", "coatSat", "coatLight", "coatPattern", "coatScale", "coatAmount", "coatWarp",
  "detailHue", "detailSat", "detailLight", "detailPattern", "detailScale", "detailAmount",
  "countershade", "bellyLight", "finTint", "sheen",
  "scaleSize", "scaleRelief", "wetness", "plating",
]);
/** Skin genes in the paint block that are not cosmetic: they carry real costs (see physiology.js). */
export const SKIN_GENES = Object.freeze(["scaleSize", "scaleRelief", "wetness", "plating"]);
/**
 * The trunk's length at each end (layout 5): length put in behind the head (a longer neck) and before the tail's tip,
 * or taken out there; 0.5 adds none (trunk-map.js). The head, the parts and the profile stay as they were, so these
 * lengthen or shorten the body without growing or moving anything on it (the editor's end cones write them).
 * They sit where the first two reserve genes were, so the block's length and every mutation draw are unchanged.
 */
export const TRUNK_GENES = Object.freeze(["neckLength", "tailLength"]);
export const RESERVE = 2;
/**
 * The look's genes (layout 11, appended): which hide, pattern, hard surface and finish (looks.js), the hide's grain size
 * and depth, and the set colour of the body, markings, spots and belly.
 */
export const LOOK_GENES = Object.freeze(["hide", "hideSize", "hideDepth", "marking", "hard", "finish", "baseTint", "coatTint", "detailTint", "bellyTint"]);
/** What a look gene holds when nothing was chosen: no choice, but a middling grain at a middling depth. @param {string} name */
export const lookDefault = (name) => (name === "hideSize" || name === "hideDepth" ? 0.5 : 0);
/** Most joints a limb's shape holds (its joints between root and end, and its end). */
export const SHAPE_POINTS = 4;
/** A shape's coordinates span this many body lengths either way of the limb's root (0.5 is the root). */
export const SHAPE_RANGE = 1;

/**
 * Genes added with the part families that start at zero, which means "not there": a blank body, and every
 * older preset, keeps its look until a part asks for them.
 *  - curl: a limb, tail or horn coils along its length (tentacles, horns);
 *  - studs: knobs or suckers along a limb's underside; fuse: digits joined into a hoof or a paw;
 *  - membrane: skin stretched between a limb and the body (a wing), not between its rays (a fin);
 *  - branch: tines on a horn (antlers); stalk: an eye carried out on a stalk;
 *  - hook: a beak's hooked tip; mandible: paired jaws that open sideways.
 */
export const ZERO_GENES = Object.freeze(["curl", "studs", "fuse", "membrane", "branch", "stalk", "hook", "mandible"]);

/** @typedef {"app" | "eye" | "feeler" | "detail" | "mouth"} SlotKind */

/**
 * @typedef {object} SlotBlock
 * @property {SlotKind} kind
 * @property {number} slots how many (the cap; layout 6)
 * @property {number} baseSlots how many there were before layout 6 (the rest live in the extension)
 * @property {readonly number[]} offsets each slot's first gene (its `present`)
 * @property {number} stride genes per slot
 * @property {readonly string[]} genes
 */

const HEADER_BASE = 0;
const SPINE_BASE = HEADER_BASE + HEADER_GENES.length;
const HEAD_BASE = SPINE_BASE + STATIONS * STATION_GENES.length;
const APP_BASE = HEAD_BASE + HEAD_GENES.length;
/** Slots of each kind before layout 6. */
const BASE_SLOTS = Object.freeze({ app: 8, eye: 3, feeler: 2, detail: 6, mouth: 0 });
/** Slots of each kind (layout 6): parts are free, as in Spore; the cap is for performance only. */
const SLOTS = Object.freeze({ app: 24, eye: 12, feeler: 8, detail: 24, mouth: 8 });
const APP_SLOTS = SLOTS.app;
const EYE_BASE = APP_BASE + BASE_SLOTS.app * APP_GENES.length;
const FEELER_BASE = EYE_BASE + BASE_SLOTS.eye * EYE_GENES.length;
const DETAIL_BASE = FEELER_BASE + BASE_SLOTS.feeler * FEELER_GENES.length;
const PAINT_BASE = DETAIL_BASE + BASE_SLOTS.detail * DETAIL_GENES.length;
const TRUNK_BASE = PAINT_BASE + PAINT_GENES.length;
const RESERVE_BASE = TRUNK_BASE + TRUNK_GENES.length;

const SHAPE_BASE = RESERVE_BASE + RESERVE;
const SHAPE_STRIDE = 1 + 3 * SHAPE_POINTS;
/** The block's length in layout 5, which `decodeAnatomy` still reads. */
const LAYOUT5_LENGTH = SHAPE_BASE + BASE_SLOTS.app * SHAPE_STRIDE;

// Layout 6: the extension, slots beyond the first ones of each kind, then their limbs' shapes.
const EXT_APP_BASE = LAYOUT5_LENGTH;
const EXT_EYE_BASE = EXT_APP_BASE + (SLOTS.app - BASE_SLOTS.app) * APP_GENES.length;
const EXT_FEELER_BASE = EXT_EYE_BASE + (SLOTS.eye - BASE_SLOTS.eye) * EYE_GENES.length;
const EXT_DETAIL_BASE = EXT_FEELER_BASE + (SLOTS.feeler - BASE_SLOTS.feeler) * FEELER_GENES.length;
const EXT_SHAPE_BASE = EXT_DETAIL_BASE + (SLOTS.detail - BASE_SLOTS.detail) * DETAIL_GENES.length;

const EXT_MOUTH_BASE = EXT_SHAPE_BASE + (SLOTS.app - BASE_SLOTS.app) * SHAPE_STRIDE;

/** The block's length in layout 6, which `decodeAnatomy` still reads. */
const LAYOUT6_LENGTH = EXT_MOUTH_BASE + SLOTS.mouth * MOUTH_GENES.length;

/**
 * The body's shape values (layout 7), in order: the body's pitch about its hips and the head's tilt about the neck
 * (radians), the length put in or taken out at the neck and at the tail (body scales), the vertebrae (a count), the
 * thickness (the reference half-width over the body scale); then, per station along the body, the spine's direction
 * (radians), the half-width multiplier and the depth's log2 ratio, which build.js reads interpolated along the body.
 */
export const BODY_FIELDS = Object.freeze(["pitch", "neckPitch", "neckLength", "tailLength", "vertebrae", "thickness"]);
export const BODY_STATION_FIELDS = Object.freeze(["angle", "width", "depthExp"]);
const BODY_BASE = LAYOUT6_LENGTH;
const BODY_STATION_BASE = BODY_BASE + BODY_FIELDS.length;
/** The most the body may pitch about its hips, either way (radians), and the head tilt about the neck (radians). */
export const PITCH_MAX = 1.66;
export const NECK_PITCH_MAX = 1.4;
/** How many shape values the body section holds. */
export const BODY_LENGTH = BODY_FIELDS.length + STATIONS * BODY_STATION_FIELDS.length;

/** The block's length in layout 7, which `decodeAnatomy` still reads (and gives every handle its default). */
const LAYOUT7_LENGTH = LAYOUT6_LENGTH + BODY_LENGTH;

/**
 * Layout 8: each limb's, eye's and mouth's shape handles (docs/design/part-handles.md), `HANDLES_PER_SLOT` a slot, in the
 * order of the part's family's handle names (`FAMILY_HANDLES` in handles.js). Real values: a handle's progress 0 .. 1,
 * or `HANDLE_UNSET` for the part's default.
 */
export const HANDLES_PER_SLOT = 4;
/** A handle value never set: the part shows its handle's default. */
export const HANDLE_UNSET = -1;
/** @type {readonly ("app" | "eye" | "mouth")[]} */
export const HANDLE_KINDS = Object.freeze(["app", "eye", "mouth"]);
const HANDLE_BASE = LAYOUT7_LENGTH;
const HANDLE_KIND_BASE = Object.freeze({ app: HANDLE_BASE, eye: HANDLE_BASE + SLOTS.app * HANDLES_PER_SLOT, mouth: HANDLE_BASE + (SLOTS.app + SLOTS.eye) * HANDLES_PER_SLOT });
/** How many handle values the block holds. */
export const HANDLES_LENGTH = (SLOTS.app + SLOTS.eye + SLOTS.mouth) * HANDLES_PER_SLOT;

/** The block's length in layout 8, which `decodeAnatomy` still reads (and converts its body into a chain). */
const LAYOUT8_LENGTH = LAYOUT7_LENGTH + HANDLES_LENGTH;

/**
 * Layout 9: the spine as Spore's chain of vertebrae (docs/design/creature-editor.md, "The spine"). `count` vertebrae
 * from the nose to the tail's tip, `spacing` apart (body scales), and the body's `thickness` (its reference half-width
 * over the body scale), and `posture`: the pitch of the frame the limbs and parts are laid in (radians, positive lifts the
 * nose; an older body's pitch, 0 for a new one), which bending the spine never turns, so legs keep hanging as they were;
 * then per vertebra `dir` (the direction from it to the next, radians: 0 runs level from the nose
 * towards the tail, a positive one carries the tail end up), `width` (its half-width over the thickness) and `depthExp`
 * (the log2 of its depth over its width). Vertebrae past `count` are unused.
 */
export const SPINE_FIELDS = Object.freeze(["count", "spacing", "thickness", "posture"]);
export const VERTEBRA_FIELDS = Object.freeze(["dir", "width", "depthExp"]);
/** Fewest and most vertebrae a spine has (Spore's shortest bean and its long worm). */
export const MIN_VERTEBRAE = 3;
export const MAX_VERTEBRAE = 32;
const SPINE9_BASE = LAYOUT8_LENGTH;
const VERTEBRA_BASE = SPINE9_BASE + SPINE_FIELDS.length;
/** How many values the spine section holds. */
export const SPINE_LENGTH = SPINE_FIELDS.length + MAX_VERTEBRAE * VERTEBRA_FIELDS.length;

/** The block's length in layout 9, which `decodeAnatomy` still reads (and gives every part no turn). */
const LAYOUT9_LENGTH = LAYOUT8_LENGTH + SPINE_LENGTH;

/**
 * Layout 10: each limb's end's (its foot or hand), eye's and mouth's turn from the way it is set down: a rotation vector in
 * the part's own frame at rest (x out of the skin or ahead along the foot, y its left, z its up), radians, written for the
 * left part of a pair and mirrored for the right. The player's, as a part's handles are.
 */
export const TURN_FIELDS = 3;
const TURN_BASE = LAYOUT9_LENGTH;
const TURN_KIND_BASE = Object.freeze({ app: TURN_BASE, eye: TURN_BASE + SLOTS.app * TURN_FIELDS, mouth: TURN_BASE + (SLOTS.app + SLOTS.eye) * TURN_FIELDS });
/** How many turn values the block holds. */
export const TURNS_LENGTH = (SLOTS.app + SLOTS.eye + SLOTS.mouth) * TURN_FIELDS;

/** The block's length in layout 10, which `decodeAnatomy` still reads (and gives it no choice of look). */
const LAYOUT10_LENGTH = LAYOUT9_LENGTH + TURNS_LENGTH;
const LOOK_BASE = LAYOUT10_LENGTH;

export const ANATOMY_LENGTH = LAYOUT10_LENGTH + LOOK_GENES.length;

/** Where an app slot's shape starts. @param {number} slot */
const shapeOffset = (slot) => (slot < BASE_SLOTS.app ? SHAPE_BASE + slot * SHAPE_STRIDE : EXT_SHAPE_BASE + (slot - BASE_SLOTS.app) * SHAPE_STRIDE);

/**
 * Each slot's first gene: the first slots where they always were, the rest in the extension.
 * @param {number} base @param {number} extBase @param {number} n @param {number} total @param {number} stride
 */
const slotOffsets = (base, extBase, n, total, stride) => Object.freeze(Array.from({ length: total }, (_, s) => (s < n ? base + s * stride : extBase + (s - n) * stride)));
/** The block's layout version (11 appends the look's choices, none made in an older block; 10 appends the parts' turns, none in an older block; 9 appends the spine as a chain of vertebrae, converted from layout 7's body on reading an older block; 8 appends the parts' shape handles; an older block gives every part its defaults, and its mouths' handles their old genes); 1 was the 290-gene block; 2 added the part-family genes (`ZERO_GENES`), 3 the header's `posture` (0.5 lies level; each side of it pitches the body about its hips) and `neck` (0.5 keeps the head in line; each side tilts it about the neck), 4 the limb shapes (appended, so a layout-3 block reads as one with no limb shaped), 5 the neck's and tail's length (`TRUNK_GENES`, in the first two reserve genes, which a blank block leaves at 0.5, a trunk as long as before), 6 more slots of every kind (appended; an older block reads as one with them empty), 7 the body's shape as real values (appended; an older block's header, spine and trunk genes are converted into it on decode). A saved block of an older layout needs migrating before use. */
export const ANATOMY_LAYOUT = 11;
/** The block's length in layout 3, which `decodeAnatomy` still reads. */
const LAYOUT3_LENGTH = SHAPE_BASE;

/** @type {Readonly<Record<SlotKind, SlotBlock>>} */
export const SLOT_BLOCKS = Object.freeze({
  app: Object.freeze({ kind: "app", slots: SLOTS.app, baseSlots: BASE_SLOTS.app, offsets: slotOffsets(APP_BASE, EXT_APP_BASE, BASE_SLOTS.app, SLOTS.app, APP_GENES.length), stride: APP_GENES.length, genes: APP_GENES }),
  eye: Object.freeze({ kind: "eye", slots: SLOTS.eye, baseSlots: BASE_SLOTS.eye, offsets: slotOffsets(EYE_BASE, EXT_EYE_BASE, BASE_SLOTS.eye, SLOTS.eye, EYE_GENES.length), stride: EYE_GENES.length, genes: EYE_GENES }),
  feeler: Object.freeze({ kind: "feeler", slots: SLOTS.feeler, baseSlots: BASE_SLOTS.feeler, offsets: slotOffsets(FEELER_BASE, EXT_FEELER_BASE, BASE_SLOTS.feeler, SLOTS.feeler, FEELER_GENES.length), stride: FEELER_GENES.length, genes: FEELER_GENES }),
  detail: Object.freeze({ kind: "detail", slots: SLOTS.detail, baseSlots: BASE_SLOTS.detail, offsets: slotOffsets(DETAIL_BASE, EXT_DETAIL_BASE, BASE_SLOTS.detail, SLOTS.detail, DETAIL_GENES.length), stride: DETAIL_GENES.length, genes: DETAIL_GENES }),
  mouth: Object.freeze({ kind: "mouth", slots: SLOTS.mouth, baseSlots: BASE_SLOTS.mouth, offsets: slotOffsets(EXT_MOUTH_BASE, EXT_MOUTH_BASE, 0, SLOTS.mouth, MOUTH_GENES.length), stride: MOUTH_GENES.length, genes: MOUTH_GENES }),
});
export const SLOT_KINDS = /** @type {readonly SlotKind[]} */ (Object.freeze(["app", "eye", "feeler", "detail", "mouth"]));

/**
 * @param {readonly string[]} names
 * @param {number} base
 * @returns {Readonly<Record<string, number>>}
 */
const table = (names, base) => Object.freeze(Object.fromEntries(names.map((n, i) => [n, base + i])));

/** @param {SlotKind} kind */
const slotTables = (kind) => {
  const b = SLOT_BLOCKS[kind];
  return Object.freeze(Array.from({ length: b.slots }, (_, s) => table(b.genes, b.offsets[s])));
};
/** @type {Readonly<Record<SlotKind, readonly Readonly<Record<string, number>>[]>>} */
const SLOT_TABLES = Object.freeze({ app: slotTables("app"), eye: slotTables("eye"), feeler: slotTables("feeler"), detail: slotTables("detail"), mouth: slotTables("mouth") });

/**
 * Gene offsets: `A.header.size`, `A.spine.girth(i)`, `A.head.width`, `A.mouth(0).jaw`, `A.app(slot).skeleton`, `A.paint.wetness`.
 */
export const A = Object.freeze({
  /** The header's genes: the body's `size` and physiology (`muscle`, `stiffness`, `respiration`, `bladder`, `venom`). Its shape is `A.body`. */
  header: Object.freeze(Object.fromEntries(HEADER_LIVE_GENES.map((n) => [n, HEADER_BASE + HEADER_GENES.indexOf(n)]))),
  /**
   * Where the body's shape lived before layout 7 (as genes in [0, 1]): read only to migrate an older block (`bodyFromGenes`).
   * The genes are still in the block, unread.
   */
  legacyBody: Object.freeze({ ...table(HEADER_GENES, HEADER_BASE), ...table(TRUNK_GENES, TRUNK_BASE) }),
  /** The old spine genes of station `i`: `girth(i)`, `depth(i)` and `lift(i)` (layout 6 and before). */
  legacySpine: Object.freeze({
    /** @param {number} i station */
    girth: (i) => SPINE_BASE + i * 3,
    /** @param {number} i */
    depth: (i) => SPINE_BASE + i * 3 + 1,
    /** @param {number} i */
    lift: (i) => SPINE_BASE + i * 3 + 2,
  }),
  /** The head's shape genes (`width`, `depth`, `crest`, `cheek`); a mouth's genes are its slot's (`A.mouth`). */
  head: Object.freeze(Object.fromEntries(HEAD_SHAPE_GENES.map((n) => [n, HEAD_BASE + HEAD_GENES.indexOf(n)]))),
  /** Where the head held the mouth's genes before layout 6 (read only to migrate an older block). */
  legacyMouth: Object.freeze(Object.fromEntries(LEGACY_MOUTH_GENES.map((n) => [n, HEAD_BASE + HEAD_GENES.indexOf(n)]))),
  /** @param {number} slot */
  app: (slot) => SLOT_TABLES.app[slot],
  /** @param {number} slot */
  eye: (slot) => SLOT_TABLES.eye[slot],
  /** @param {number} slot */
  feeler: (slot) => SLOT_TABLES.feeler[slot],
  /** @param {number} slot */
  detail: (slot) => SLOT_TABLES.detail[slot],
  /** @param {number} slot */
  mouth: (slot) => SLOT_TABLES.mouth[slot],
  /**
   * @param {SlotKind} kind
   * @param {number} slot
   * @returns {Readonly<Record<string, number>>}
   */
  slot: (kind, slot) => SLOT_TABLES[kind][slot],
  paint: table(PAINT_GENES, PAINT_BASE),
  look: table(LOOK_GENES, LOOK_BASE),
  reserve: RESERVE_BASE,
  /**
   * The body's shape as layout 7 and 8 held it: real values, read only to convert an older block into the spine
   * (`spineFromLegacy`). `A.body.pitch`, `neckPitch`, `neckLength`, `tailLength`, `vertebrae`, `thickness`, and per
   * station `A.body.angle(i)`, `width(i)`, `depthExp(i)`.
   */
  body: /** @type {Readonly<BodyOffsets>} */ (
    Object.freeze({
      ...table(BODY_FIELDS, BODY_BASE),
      /** @param {number} i station */
      angle: (i) => BODY_STATION_BASE + i,
      /** @param {number} i */
      width: (i) => BODY_STATION_BASE + STATIONS + i,
      /** @param {number} i */
      depthExp: (i) => BODY_STATION_BASE + 2 * STATIONS + i,
    })
  ),
  /**
   * The spine (layout 9): `A.spine.count`, `spacing`, `thickness`, and per vertebra `dir(i)`, `width(i)`, `depthExp(i)`.
   * Real values, the player's, never mutated.
   */
  spine: /** @type {Readonly<SpineOffsets>} */ (
    Object.freeze({
      ...table(SPINE_FIELDS, SPINE9_BASE),
      /** @param {number} i vertebra */
      dir: (i) => VERTEBRA_BASE + i,
      /** @param {number} i */
      width: (i) => VERTEBRA_BASE + MAX_VERTEBRAE + i,
      /** @param {number} i */
      depthExp: (i) => VERTEBRA_BASE + 2 * MAX_VERTEBRAE + i,
    })
  ),
  /**
   * A limb's shape: `posed` (0 unshaped, else the number of points over `SHAPE_POINTS`) and each point's x, y, z.
   * @param {number} slot an app slot
   */
  shape: (slot) => {
    const base = shapeOffset(slot);
    return { posed: base, points: Array.from({ length: SHAPE_POINTS }, (_, k) => /** @type {[number, number, number]} */ ([base + 1 + k * 3, base + 2 + k * 3, base + 3 + k * 3])) };
  },
  /**
   * A part's shape handles (layout 8): the indices of its slot's `HANDLES_PER_SLOT` values, in its family's handle order.
   * @param {"app" | "eye" | "mouth"} kind
   * @param {number} slot
   * @returns {number[]}
   */
  handles: (kind, slot) => Array.from({ length: HANDLES_PER_SLOT }, (_, k) => HANDLE_KIND_BASE[kind] + slot * HANDLES_PER_SLOT + k),
  /**
   * A part's turn (layout 10): the indices of its rotation vector's x, y and z.
   * @param {"app" | "eye" | "mouth"} kind
   * @param {number} slot
   * @returns {[number, number, number]}
   */
  turn: (kind, slot) => {
    const i = TURN_KIND_BASE[kind] + slot * TURN_FIELDS;
    return [i, i + 1, i + 2];
  },
});

/** @typedef {"trunk" | "limbs" | "head" | "senses" | "armour" | "skin"} AnatomyThemeKey */

/**
 * @typedef {object} AnatomyGeneDef
 * @property {number} index
 * @property {string} key e.g. "app3.skeleton"
 * @property {"header" | "spine" | "head" | SlotKind | "paint" | "reserve" | "shape" | "body" | "handle" | "turn" | "look"} block
 * @property {number} slot slot or station, -1 for the fixed blocks
 * @property {string} name gene name within the block
 * @property {"axis" | "present" | "placement" | "skin" | "paint" | "reserve" | "shape" | "look"} role `placement` genes move by
 *   reach, never by point mutation; `paint` genes are cosmetic; `shape` is a limb's shape or the body's shape (layout 7:
 *   real values, not genes) from the editor, inherited as it is (never point-mutated); `look` is a cosmetic choice
 *   (looks.js), inherited as it is too
 * @property {AnatomyThemeKey | null} theme the family it mutates with
 * @property {boolean} ext in layout 6's extension (more slots): mutated on its own sub-stream, so older draws keep
 */

/** A part's seat on the body: placed by the player or by reach, never by point mutation. */
const SEAT_GENES = Object.freeze(["at", "around", "seated", "lean", "spin"]);

/** @param {SlotKind} kind @returns {AnatomyThemeKey} */
const slotTheme = (kind) => (kind === "app" ? "limbs" : kind === "detail" ? "armour" : kind === "mouth" ? "head" : "senses");

/** @type {readonly AnatomyGeneDef[]} */
export const ANATOMY_GENES = Object.freeze(
  (() => {
    /** @type {AnatomyGeneDef[]} */
    const out = [];
    // The body's old shape genes keep their place and theme (so mutation draws for them as before) but carry nothing:
    // the shape is `A.body` since layout 7.
    HEADER_GENES.forEach((name, i) =>
      out.push({ index: HEADER_BASE + i, key: `header.${name}`, block: "header", slot: -1, name, role: HEADER_LIVE_GENES.includes(name) ? "axis" : "reserve", theme: name === "venom" ? "armour" : "trunk", ext: false }),
    );
    for (let s = 0; s < STATIONS; s++) {
      STATION_GENES.forEach((name, j) =>
        out.push({ index: SPINE_BASE + s * 3 + j, key: `spine${s}.${name}`, block: "spine", slot: s, name, role: "reserve", theme: "trunk", ext: false }),
      );
    }
    // The legacy mouth genes keep their place and theme (so mutation draws for them as before) but carry nothing.
    HEAD_GENES.forEach((name, i) => out.push({ index: HEAD_BASE + i, key: `head.${name}`, block: "head", slot: -1, name, role: LEGACY_MOUTH_GENES.includes(name) ? "reserve" : "axis", theme: "head", ext: false }));
    /** @param {SlotKind} kind @param {number} s */
    const slotDefs = (kind, s) => {
      const b = SLOT_BLOCKS[kind];
      b.genes.forEach((name, j) =>
        out.push({
          index: b.offsets[s] + j,
          key: `${kind}${s}.${name}`,
          block: kind,
          slot: s,
          name,
          role: name === "present" ? "present" : SEAT_GENES.includes(name) ? "placement" : kind === "mouth" && MOUTH_SHAPE_GENES.includes(name) ? "reserve" : "axis",
          theme: slotTheme(kind),
          ext: s >= b.baseSlots,
        }),
      );
    };
    /** @param {number} s */
    const shapeDefs = (s) => {
      const base = shapeOffset(s);
      const ext = s >= BASE_SLOTS.app;
      out.push({ index: base, key: `shape${s}.posed`, block: "shape", slot: s, name: "posed", role: "shape", theme: "limbs", ext });
      for (let k = 0; k < SHAPE_POINTS; k++) {
        ["x", "y", "z"].forEach((c, j) => out.push({ index: base + 1 + k * 3 + j, key: `shape${s}.p${k}${c}`, block: "shape", slot: s, name: `p${k}${c}`, role: "shape", theme: "limbs", ext }));
      }
    };
    for (const kind of SLOT_KINDS) {
      const b = SLOT_BLOCKS[kind];
      for (let s = 0; s < b.baseSlots; s++) {
        b.genes.forEach((name, j) =>
          out.push({
            index: b.offsets[s] + j,
            key: `${kind}${s}.${name}`,
            block: kind,
            slot: s,
            name,
            role: name === "present" ? "present" : name === "at" || name === "around" ? "placement" : "axis",
            theme: slotTheme(kind),
            ext: false,
          }),
        );
      }
    }
    PAINT_GENES.forEach((name, i) =>
      out.push({
        index: PAINT_BASE + i,
        key: `paint.${name}`,
        block: "paint",
        slot: -1,
        name,
        role: SKIN_GENES.includes(name) ? "skin" : "paint",
        theme: name === "plating" || name === "scaleRelief" ? "armour" : "skin",
        ext: false,
      }),
    );
    TRUNK_GENES.forEach((name, i) => out.push({ index: TRUNK_BASE + i, key: `header.${name}`, block: "header", slot: -1, name, role: "reserve", theme: "trunk", ext: false }));
    for (let i = 0; i < RESERVE; i++) out.push({ index: RESERVE_BASE + i, key: `reserve${i}`, block: "reserve", slot: -1, name: `reserve${i}`, role: "reserve", theme: null, ext: false });
    for (let s = 0; s < BASE_SLOTS.app; s++) shapeDefs(s);
    // Layout 6's extension, in the order it is laid out.
    for (const kind of /** @type {const} */ (["app", "eye", "feeler", "detail"])) for (let s = SLOT_BLOCKS[kind].baseSlots; s < SLOT_BLOCKS[kind].slots; s++) slotDefs(kind, s);
    for (let s = BASE_SLOTS.app; s < SLOTS.app; s++) shapeDefs(s);
    for (let s = 0; s < SLOTS.mouth; s++) slotDefs("mouth", s);
    // Layout 7: the body's shape, real values that are never mutated.
    BODY_FIELDS.forEach((name, i) => out.push({ index: BODY_BASE + i, key: `body.${name}`, block: "body", slot: -1, name, role: "shape", theme: null, ext: false }));
    for (const name of BODY_STATION_FIELDS) for (let s = 0; s < STATIONS; s++) out.push({ index: /** @type {Record<string, (i: number) => number>} */ (/** @type {unknown} */ (A.body))[name](s), key: `body${s}.${name}`, block: "body", slot: s, name, role: "shape", theme: null, ext: false });
    // Layout 8: the parts' shape handles, player data that is never mutated.
    for (const kind of HANDLE_KINDS) for (let s = 0; s < SLOTS[kind]; s++) A.handles(kind, s).forEach((index, k) => out.push({ index, key: `${kind}${s}.handle${k}`, block: "handle", slot: s, name: `handle${k}`, role: "shape", theme: null, ext: true }));
    // Layout 9: the spine's chain of vertebrae, player data that is never mutated.
    const turns = HANDLE_KINDS.flatMap((kind) => Array.from({ length: SLOTS[kind] }, (_, s) => A.turn(kind, s).map((index, k) => ({ index, key: `${kind}${s}.turn${"xyz"[k]}`, block: /** @type {const} */ ("turn"), slot: s, name: `turn${"xyz"[k]}`, role: /** @type {const} */ ("shape"), theme: null, ext: true }))).flat());
    SPINE_FIELDS.forEach((name, i) => out.push({ index: SPINE9_BASE + i, key: `spine.${name}`, block: "body", slot: -1, name, role: "shape", theme: null, ext: false }));
    for (const name of VERTEBRA_FIELDS) for (let v = 0; v < MAX_VERTEBRAE; v++) out.push({ index: /** @type {Record<string, (i: number) => number>} */ (/** @type {unknown} */ (A.spine))[name](v), key: `vertebra${v}.${name}`, block: "body", slot: v, name, role: "shape", theme: null, ext: false });
    // Layout 10: the parts' turns, player data that is never mutated.
    out.push(...turns);
    // Layout 11: the look's choices, cosmetic and never point-mutated.
    LOOK_GENES.forEach((name, i) => out.push({ index: LOOK_BASE + i, key: `look.${name}`, block: "look", slot: -1, name, role: "look", theme: null, ext: true }));
    return out.map((d) => Object.freeze(d));
  })(),
);

/** Indices of the placement genes (`at`, `around` of every slot), which move by reach. */
export const ANATOMY_PLACEMENT = Object.freeze(ANATOMY_GENES.flatMap((d) => (d.role === "placement" ? [d.index] : [])));

/** @param {number} v */
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A blank block: every value in the middle of its range and every slot absent. */
export function createAnatomy() {
  const a = new Float32Array(ANATOMY_LENGTH).fill(0.5);
  for (const kind of SLOT_KINDS) {
    for (let s = 0; s < SLOT_BLOCKS[kind].slots; s++) {
      const t = A.slot(kind, s);
      a[t.present] = 0;
      for (const k of ZERO_GENES) if (k in t) a[t[k]] = 0;
    }
  }
  for (const k of ZERO_GENES) if (k in A.legacyMouth) a[A.legacyMouth[k]] = 0;
  for (let s = 0; s < APP_SLOTS; s++) a[A.shape(s).posed] = 0;
  // Every body has a mouth: the first, on the face (unseated), as a blank body always had.
  const m = A.mouth(0);
  a[m.present] = 1;
  a[m.seated] = 0;
  neutralBody(a);
  a.fill(HANDLE_UNSET, HANDLE_BASE, HANDLE_BASE + HANDLES_LENGTH);
  a.fill(0, SPINE9_BASE, SPINE9_BASE + SPINE_LENGTH);
  spineFromLegacy(a);
  a.fill(0, TURN_BASE, TURN_BASE + TURNS_LENGTH);
  for (const k of LOOK_GENES) a[A.look[k]] = lookDefault(k);
  return a;
}

/**
 * A part's turn from the way it is set down (`A.turn`): a rotation vector in its own frame, or null when it has none.
 * @param {ArrayLike<number>} a
 * @param {"app" | "eye" | "mouth"} kind
 * @param {number} slot
 * @returns {[number, number, number] | null}
 */
export function readTurn(a, kind, slot) {
  const v = /** @type {[number, number, number]} */ (A.turn(kind, slot).map((i) => (Number.isFinite(a[i]) ? a[i] : 0)));
  return Math.hypot(...v) < 1e-5 ? null : v;
}

/**
 * Set a part's turn (null: as it is set down).
 * @param {AnatomyGenes} a modified in place
 * @param {"app" | "eye" | "mouth"} kind
 * @param {number} slot
 * @param {ArrayLike<number> | null} turn
 */
export function writeTurn(a, kind, slot, turn) {
  A.turn(kind, slot).forEach((i, k) => (a[i] = turn ? turn[k] : 0));
}

/**
 * A mouth slot's handles from its old genes (`snout`, `gape`, `teeth`), which shaped the mouth until layout 8: how an
 * older block, a sculpt or a palette preset gets the shape its genes gave (once; the handles are the player's after).
 * Only handles never set are written, unless `force` (a mouth just placed from a preset takes the preset's shape).
 * @param {AnatomyGenes} a modified in place
 * @param {number} slot
 * @param {boolean} [force]
 */
export function mouthHandlesFromGenes(a, slot, force = false) {
  const t = A.mouth(slot);
  const h = A.handles("mouth", slot);
  // The mouth family's handle order (FAMILY_HANDLES.mouth in handles.js): forward (snout), left (gape), teeth.
  ["snout", "gape", "teeth"].forEach((g, k) => {
    if (force || a[h[k]] === HANDLE_UNSET) a[h[k]] = clamp01(a[t[g]]);
  });
}

/** Every mouth slot's handles from its old genes where never set (`mouthHandlesFromGenes`). @param {AnatomyGenes} a modified in place */
export function mouthsFromGenes(a) {
  for (let s = 0; s < SLOTS.mouth; s++) mouthHandlesFromGenes(a, s);
  return a;
}

/** Set a slot's handles back to their defaults (a part just added). @param {AnatomyGenes} a @param {"app" | "eye" | "mouth"} kind @param {number} slot */
export function clearHandles(a, kind, slot) {
  for (const i of A.handles(kind, slot)) a[i] = HANDLE_UNSET;
}

/** The neutral body shape: level, head in line, no length put in or out, eighteen vertebrae, a middling thickness, a straight spine of even width and depth. @param {AnatomyGenes} a modified in place */
function neutralBody(a) {
  a[A.body.pitch] = 0;
  a[A.body.neckPitch] = 0;
  a[A.body.neckLength] = 0;
  a[A.body.tailLength] = 0;
  a[A.body.vertebrae] = legacyVertebrae(0.5);
  a[A.body.thickness] = legacyThickness(0.5);
  for (let i = 0; i < STATIONS; i++) {
    a[A.body.angle(i)] = 0;
    a[A.body.width(i)] = legacyWidth(0.5);
    a[A.body.depthExp(i)] = 0;
  }
}

// How the body's shape genes (layout 6 and before) mapped to real values, to convert an older block.
/** @param {number} g */
const legacyVertebrae = (g) => 8 + (28 - 8) * g;
/** @param {number} g */
const legacyThickness = (g) => 0.17 + (0.035 - 0.17) * g;
/** @param {number} g */
const legacyWidth = (g) => 0.08 + (1.9 - 0.08) * g;
/** The length a neck or tail gene added, in body scales: none at 0.5, up to 1 at 1, down to 0.45 less at 0. @param {number} g */
const legacyStretch = (g) => (g >= 0.5 ? (g - 0.5) * 2 : (g - 0.5) * 2 * 0.45);

/** The indices of the header's, the spine's and the trunk's old shape genes: still in the block, unread since layout 7. */
export const LEGACY_BODY_GENES = Object.freeze(
  [...["vertebrae", "length", "posture", "neck", "neckLength", "tailLength"].map((k) => A.legacyBody[k]), ...Array.from({ length: STATIONS }, (_, i) => [A.legacySpine.girth(i), A.legacySpine.depth(i), A.legacySpine.lift(i)]).flat()].sort((x, y) => x - y),
);

/**
 * Fill the body's shape (`A.body`) from the old shape genes of the same block, as they were read before layout 7, and
 * neutralise those genes (nothing reads them any more). Reads an older block, or a reference body authored in genes.
 * @param {AnatomyGenes} a modified in place
 */
export function bodyFromGenes(a) {
  const L = A.legacyBody;
  const S = A.legacySpine;
  a[A.body.pitch] = (a[L.posture] - 0.5) * 2 * PITCH_MAX;
  a[A.body.neckPitch] = (a[L.neck] - 0.5) * 2 * NECK_PITCH_MAX;
  a[A.body.neckLength] = legacyStretch(a[L.neckLength]);
  a[A.body.tailLength] = legacyStretch(a[L.tailLength]);
  a[A.body.vertebrae] = legacyVertebrae(a[L.vertebrae]);
  a[A.body.thickness] = legacyThickness(a[L.length]);
  for (let i = 0; i < STATIONS; i++) {
    a[A.body.angle(i)] = (a[S.lift(i)] - 0.5) * 2.4;
    a[A.body.width(i)] = legacyWidth(a[S.girth(i)]);
    a[A.body.depthExp(i)] = (a[S.depth(i)] - 0.5) * 2.4;
  }
  for (const i of LEGACY_BODY_GENES) a[i] = 0.5;
}

/**
 * Catmull-Rom through evenly spaced values, clamped at the ends: how values held at stations or vertebrae are read
 * between them.
 * @param {ArrayLike<number>} values
 * @param {number} u 0..1 over the values
 * @param {number} [n] how many of the values to read (default all)
 */
export function station(values, u, n = values.length) {
  if (n < 2) return values[0];
  const s = (u < 0 ? 0 : u > 1 ? 1 : u) * (n - 1);
  const i = Math.min(n - 2, Math.floor(s));
  const t = s - i;
  const p0 = values[Math.max(0, i - 1)];
  const p1 = values[i];
  const p2 = values[i + 1];
  const p3 = values[Math.min(n - 1, i + 2)];
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

// How layout 7 and 8 laid the body out from `A.body` (trunk-map.js and build.js's spine before layout 9), frozen here
// so an older block converts into the spine exactly as it was drawn. Lengths are in body scales.
/** The old trunk's knots, from the nose: where its neck's and tail's lengths went in (trunk-map.js before layout 9). @param {ArrayLike<number>} a */
function legacyTrunkMap(a) {
  const face = faceMouthSlot(a);
  const h = face >= 0 ? a[A.handles("mouth", face)[0]] : 0;
  const snout = face < 0 ? 0 : h === HANDLE_UNSET || !Number.isFinite(h) ? 0.3 : clamp01(h);
  const neckCut = 0.08 + 0.09 * ((a[A.head.width] + a[A.head.depth] + snout) / 3);
  const tailCut = 0.86;
  const mid = (neckCut + tailCut) / 2;
  const stretch = (/** @type {number} */ v) => Math.max(-0.45, Math.min(1, v));
  const neck = Math.max(stretch(a[A.body.neckLength]), -0.75 * (mid - neckCut));
  const tail = Math.max(stretch(a[A.body.tailLength]), -0.75 * (tailCut - mid));
  const g = [0, neckCut];
  const d = [0, neckCut];
  if (neck > 0) g.push(neckCut), d.push(neckCut + neck);
  g.push(mid), d.push(mid + neck);
  if (tail > 0) g.push(tailCut, tailCut), d.push(tailCut + neck, tailCut + neck + tail);
  else g.push(tailCut), d.push(tailCut + neck + tail);
  g.push(1), d.push(1 + neck + tail);
  return { neckCut, total: 1 + neck + tail, g, d };
}

/** The old trunk's length in body scales, as layout 7 and 8 drew it (reference bodies are still authored that way). @param {ArrayLike<number>} a */
export function legacyTrunkLength(a) {
  return legacyTrunkMap(a).total;
}

/** The old trunk coordinate (0 nose .. 1 tail tip) of an old body coordinate. @param {ReturnType<typeof legacyTrunkMap>} m @param {number} g */
function legacyTrunkU(m, g) {
  const n = m.g.length;
  for (let k = 0; k + 1 < n; k++) {
    if (m.g[k + 1] <= m.g[k] || (g > m.g[k + 1] && k + 2 < n)) continue;
    return (m.d[k] + ((g - m.g[k]) / (m.g[k + 1] - m.g[k])) * (m.d[k + 1] - m.d[k])) / m.total;
  }
  return 1;
}

/** The old body coordinate of an old trunk coordinate. @param {ReturnType<typeof legacyTrunkMap>} m @param {number} u */
function legacyBodyU(m, u) {
  const x = u * m.total;
  const n = m.d.length;
  for (let k = 0; k + 1 < n; k++) {
    if (x > m.d[k + 1] && k + 2 < n) continue;
    const span = m.d[k + 1] - m.d[k];
    return clamp01(span <= 0 ? m.g[k] : m.g[k] + ((x - m.d[k]) / span) * (m.g[k + 1] - m.g[k]));
  }
  return 1;
}

/**
 * Write the spine (`A.spine`) from the body as layout 7 and 8 held it (`A.body`), as it was drawn: its vertebrae laid on
 * its old centre line, pitched about its hips and with the head tilted at the neck, so the chain's directions carry the
 * posture; their widths and depths from its old stations. Every part's `at`, written along the old body's own
 * coordinate (which the neck's and tail's lengths stretched), moves onto the chain's (0 nose .. 1 tail tip). Call it once,
 * after the old values and the slots are final (reading an older block, or building a body authored the old way).
 * @param {AnatomyGenes} a modified in place
 * @returns {AnatomyGenes}
 */
export function spineFromLegacy(a) {
  const B = A.body;
  const map = legacyTrunkMap(a);
  const segments = Math.round(Math.max(8, Math.min(28, a[B.vertebrae])));
  const count = Math.max(MIN_VERTEBRAE, Math.min(MAX_VERTEBRAE, segments + 1));
  const angles = Array.from({ length: STATIONS }, (_, i) => a[B.angle(i)]);
  const widths = Array.from({ length: STATIONS }, (_, i) => a[B.width(i)]);
  const depths = Array.from({ length: STATIONS }, (_, i) => a[B.depthExp(i)]);
  // The old centre line: its stations' directions laid end to end along the trunk.
  const N = 400;
  const ds = map.total / N;
  const xs = new Float64Array(N + 1);
  const zs = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) {
    const th = Math.max(-1.5, Math.min(1.5, station(angles, legacyBodyU(map, (i - 0.5) / N))));
    xs[i] = xs[i - 1] - Math.cos(th) * ds;
    zs[i] = zs[i - 1] + Math.sin(th) * ds;
  }
  const at = (/** @type {Float64Array} */ arr, /** @type {number} */ u) => {
    const x = clamp01(u) * N;
    const i = Math.min(N - 1, Math.floor(x));
    return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
  };
  /** @type {(p: [number, number], c: [number, number], r: number) => [number, number]} */
  const turn = (p, c, r) => [c[0] + (p[0] - c[0]) * Math.cos(r) - (p[1] - c[1]) * Math.sin(r), c[1] + (p[0] - c[0]) * Math.sin(r) + (p[1] - c[1]) * Math.cos(r)];
  const headU = legacyTrunkU(map, map.neckCut);
  /** @type {[number, number]} */
  const neck = [at(xs, headU), at(zs, headU)];
  const us = Array.from({ length: count }, (_, i) => i / (count - 1));
  const points = us.map((u) => {
    /** @type {[number, number]} */
    let p = [at(xs, u), at(zs, u)];
    // The head was a rigid bone, built straight on from the neck and tilted there: its vertebrae lie along it.
    if (u < headU) p = turn([neck[0] + (headU - u) * map.total, neck[1]], neck, a[B.neckPitch]);
    return turn(p, [0, 0], a[B.pitch]);
  });
  const S = A.spine;
  a.fill(0, SPINE9_BASE, SPINE9_BASE + SPINE_LENGTH);
  a[S.count] = count;
  a[S.spacing] = map.total / (count - 1);
  a[S.thickness] = a[B.thickness];
  a[S.posture] = a[B.pitch];
  us.forEach((u, i) => {
    if (i + 1 < count) a[S.dir(i)] = Math.atan2(points[i + 1][1] - points[i][1], -(points[i + 1][0] - points[i][0]));
    a[S.width(i)] = Math.max(0.05, station(widths, legacyBodyU(map, u)));
    a[S.depthExp(i)] = Math.max(-2, Math.min(2, station(depths, legacyBodyU(map, u))));
  });
  for (const kind of SLOT_KINDS) for (let s = 0; s < SLOT_BLOCKS[kind].slots; s++) {
    const t = A.slot(kind, s);
    if ("at" in t) a[t.at] = clamp01(legacyTrunkU(map, a[t.at]));
  }
  return a;
}

/**
 * The first mouth of an older block (before layout 6) from the genes its head held: on the face, unseated.
 * @param {AnatomyGenes} a modified in place
 */
function migrateMouth(a) {
  const m = A.mouth(0);
  for (const k of LEGACY_MOUTH_GENES) a[m[k]] = a[A.legacyMouth[k]];
  a[m.present] = 1;
  a[m.seated] = 0;
}

/**
 * A limb's shape: its joints from its root, in body lengths, in the body's own frame for the left side (the right side
 * mirrors it), or null when the limb is laid from its genes.
 * @param {ArrayLike<number>} a
 * @param {number} slot
 * @returns {[number, number, number][] | null}
 */
export function readShape(a, slot) {
  const t = A.shape(slot);
  const n = Math.round(a[t.posed] * SHAPE_POINTS);
  if (n < 1) return null;
  return t.points.slice(0, n).map((p) => /** @type {[number, number, number]} */ (p.map((i) => (a[i] - 0.5) * 2 * SHAPE_RANGE)));
}

/**
 * Set a limb's shape (up to `SHAPE_POINTS` joints from its root, in body lengths, left side), or clear it with null.
 * @param {AnatomyGenes} a modified in place
 * @param {number} slot
 * @param {ArrayLike<ArrayLike<number>> | null} points
 */
export function writeShape(a, slot, points) {
  const t = A.shape(slot);
  const n = points ? Math.min(SHAPE_POINTS, points.length) : 0;
  a[t.posed] = n / SHAPE_POINTS;
  t.points.forEach((idx, k) => idx.forEach((i, j) => (a[i] = k < n && points ? clamp01(0.5 + points[k][j] / (2 * SHAPE_RANGE)) : 0.5)));
}

/** @param {AnatomyGenes} a */
export function cloneAnatomy(a) {
  return new Float32Array(a);
}

/**
 * Whether a slot is expressed.
 * @param {ArrayLike<number>} a
 * @param {SlotKind} kind
 * @param {number} slot
 */
export function slotPresent(a, kind, slot) {
  return a[A.slot(kind, slot).present] >= PRESENT;
}

/**
 * The mouth on the face (the first unseated one), else the first mouth: where a mouth chosen without a place goes.
 * @param {ArrayLike<number>} anat
 */
export function faceMouth(anat) {
  let first = -1;
  for (let s = 0; s < SLOTS.mouth; s++) {
    const t = A.mouth(s);
    if (anat[t.present] < PRESENT) continue;
    if (anat[t.seated] < 0.5) return s;
    if (first < 0) first = s;
  }
  return Math.max(0, first);
}

/**
 * The face's mouth slot (the first present, unseated mouth), or -1 when every mouth was put elsewhere: the head's snout
 * is that mouth's.
 * @param {ArrayLike<number>} anat
 */
export function faceMouthSlot(anat) {
  for (const s of mouthSlots(anat)) if (anat[A.mouth(s).seated] < 0.5) return s;
  return -1;
}

/**
 * The mouth slots a body expresses: none for the blank trunk (the editor's starting body, as in Spore), which the player
 * gives a mouth by dropping one on it. The editor's remove and mutation never take the last one.
 * @param {ArrayLike<number>} anat
 * @returns {number[]}
 */
export function mouthSlots(anat) {
  const out = [];
  for (let s = 0; s < SLOTS.mouth; s++) if (anat[A.mouth(s).present] >= PRESENT) out.push(s);
  return out;
}

/**
 * Whether a part at `around` sits on the midline (single) rather than as a mirrored pair.
 * @param {number} around
 */
export function onMidline(around) {
  return around <= MIDLINE || around >= 1 - MIDLINE;
}

/**
 * Write values into a slot.
 * @param {AnatomyGenes} a
 * @param {SlotKind} kind
 * @param {number} slot
 * @param {Partial<Record<string, number>>} values
 */
export function setSlot(a, kind, slot, values) {
  const t = A.slot(kind, slot);
  for (const [k, v] of Object.entries(values)) {
    if (!(k in t)) throw new Error(`no ${kind} gene ${k}`);
    a[t[k]] = clamp01(/** @type {number} */ (v));
  }
}

/**
 * Read a slot's genes as a plain object.
 * @param {ArrayLike<number>} a
 * @param {SlotKind} kind
 * @param {number} slot
 * @returns {Record<string, number>}
 */
export function readSlot(a, kind, slot) {
  const t = A.slot(kind, slot);
  /** @type {Record<string, number>} */
  const out = {};
  for (const [k, i] of Object.entries(t)) out[k] = a[i];
  return out;
}

/**
 * The first absent slot of a kind, or -1.
 * @param {ArrayLike<number>} a
 * @param {SlotKind} kind
 */
export function freeSlot(a, kind) {
  for (let s = 0; s < SLOT_BLOCKS[kind].slots; s++) if (!slotPresent(a, kind, s)) return s;
  return -1;
}

/**
 * Sort each kind's slots into a canonical order: present first, then front to back, then dorsal to
 * ventral. Slot identity then means the same thing in any two anatomies, which distance and mutation
 * rely on; call it after every change.
 * @param {AnatomyGenes} a modified in place
 * @returns {AnatomyGenes}
 */
export function canonicalise(a) {
  for (const kind of SLOT_KINDS) {
    const b = SLOT_BLOCKS[kind];
    const rows = [];
    for (let s = 0; s < b.slots; s++) rows.push(Array.from(a.subarray(b.offsets[s], b.offsets[s] + b.stride)));
    const present = b.genes.indexOf("present");
    const at = b.genes.indexOf("at");
    const around = b.genes.indexOf("around");
    const order = rows.map((_, s) => s);
    order.sort((i, j) => {
      const p = rows[i];
      const q = rows[j];
      const pp = p[present] >= PRESENT ? 0 : 1;
      const qp = q[present] >= PRESENT ? 0 : 1;
      return pp - qp || p[at] - q[at] || p[around] - q[around] || q[present] - p[present];
    });
    // A limb's shape and a part's handles move with its slot.
    const shapes = kind === "app" ? order.map((s) => Array.from(a.subarray(shapeOffset(s), shapeOffset(s) + SHAPE_STRIDE))) : null;
    const hk = kind === "app" || kind === "eye" || kind === "mouth" ? kind : null;
    const handles = hk ? order.map((s) => A.handles(hk, s).map((i) => a[i])) : null;
    order.forEach((from, s) => a.set(rows[from], b.offsets[s]));
    if (shapes) shapes.forEach((row, s) => a.set(row, shapeOffset(s)));
    const turned = hk ? order.map((s) => A.turn(hk, s).map((i) => a[i])) : null;
    if (hk && turned) turned.forEach((row, s) => writeTurn(a, hk, s, row));
    if (hk && handles) handles.forEach((row, s) => A.handles(hk, s).forEach((i, k) => (a[i] = row[k])));
  }
  return a;
}

/**
 * A block as text, for links: four hex digits per gene, in gene order (the layout `ANATOMY_LAYOUT` names).
 * @param {ArrayLike<number>} anat
 */
export function encodeAnatomy(anat) {
  let s = "";
  for (let i = 0; i < LAYOUT6_LENGTH; i++) s += Math.round(clamp01(anat[i]) * 65535).toString(16).padStart(4, "0");
  // The body's shape is real values: each as the eight hex digits of its 32-bit float.
  const view = new DataView(new ArrayBuffer(4));
  for (let i = LAYOUT6_LENGTH; i < ANATOMY_LENGTH; i++) {
    view.setFloat32(0, anat[i] ?? (i >= TURN_BASE ? 0 : HANDLE_UNSET));
    s += view.getUint32(0).toString(16).padStart(8, "0");
  }
  return s;
}

/**
 * The block `encodeAnatomy` wrote, or null if the text is not one of this layout.
 * @param {string} text
 * @returns {AnatomyGenes | null}
 */
export function decodeAnatomy(text) {
  if (!/^[0-9a-f]*$/i.test(text)) return null;
  // Layout 7 is layout 6's genes in four digits each, then the body's shape in eight; layout 8 adds the handles in eight,
  // layout 9 the spine in eight, layout 10 the parts' turns in eight, layout 11 the look in eight (none in an older block).
  const reals = (text.length - LAYOUT6_LENGTH * 4) / 8;
  const isBody = reals === BODY_LENGTH || reals === BODY_LENGTH + HANDLES_LENGTH || reals === BODY_LENGTH + HANDLES_LENGTH + SPINE_LENGTH || reals === BODY_LENGTH + HANDLES_LENGTH + SPINE_LENGTH + TURNS_LENGTH || reals === BODY_LENGTH + HANDLES_LENGTH + SPINE_LENGTH + TURNS_LENGTH + LOOK_GENES.length;
  const n = isBody ? LAYOUT6_LENGTH : text.length / 4;
  // A layout-3 block (before limb shapes) reads as one with no limb shaped, and a layout-3 or 5 block as one with the
  // extension's slots (layout 6) empty; a block before layout 7 has its body's shape in its old genes.
  if (n !== LAYOUT6_LENGTH && n !== LAYOUT5_LENGTH && n !== LAYOUT3_LENGTH) return null;
  const a = createAnatomy();
  if (n === LAYOUT3_LENGTH) for (let i = n; i < LAYOUT5_LENGTH; i++) a[i] = 0.5;
  for (let s = 0; s < BASE_SLOTS.app; s++) a[A.shape(s).posed] = 0;
  for (let i = 0; i < n; i++) a[i] = parseInt(text.slice(i * 4, i * 4 + 4), 16) / 65535;
  if (n < LAYOUT6_LENGTH) migrateMouth(a);
  if (isBody) {
    const view = new DataView(new ArrayBuffer(4));
    for (let i = 0; i < reals; i++) {
      view.setUint32(0, parseInt(text.slice(LAYOUT6_LENGTH * 4 + i * 8, LAYOUT6_LENGTH * 4 + i * 8 + 8), 16));
      const v = view.getFloat32(0);
      a[LAYOUT6_LENGTH + i] = Number.isFinite(v) ? v : i < BODY_LENGTH || i >= BODY_LENGTH + HANDLES_LENGTH ? 0 : HANDLE_UNSET;
    }
  } else bodyFromGenes(a);
  // A block before layout 8: its mouths keep the shape their genes gave.
  if (reals < BODY_LENGTH + HANDLES_LENGTH) mouthsFromGenes(a);
  // A block before layout 9: its body becomes the chain of vertebrae it was drawn as.
  if (reals < BODY_LENGTH + HANDLES_LENGTH + SPINE_LENGTH) spineFromLegacy(a);
  return a;
}
