// @ts-check
// Phenotype: genome -> traits in real units, including the costs that make every gene a trade-off.
// Stage-agnostic: the same phenotype describes a cell, a creature or a tribe member; `expressCell` reads a
// genome as a single cell does, leaving dormant the genes for structures a cell cannot have.

import { CELL_DORMANT_GENES, G, GENE_COUNT } from "./genome.js";
import { SINGLE_CELL_RADIUS, TISSUE_SWIM, bodyUpkeep, canTissue, cellsOf } from "./tissue.js";
import { L, PAINT, alongShape, anglesOf, bodyShape, evenFlesh, eyeReach, flagellaImbalance, layoutFromGenome, partCount, sizeAt, sizesOf, turnsOf, wrapLayoutAngle } from "./cell-layout.js";
import { cellForm } from "./cell-form.js";
import { DART_ARC, KINDS, KIND_COUNT, MOUTH_ARC, PART, POD_ARC, SPIKE_ARC, STYLET_ARC, TENTACLE_ARC, addArc, arcCover, isOrgan, kindLevel, kindQuality, kindStrength, kindWorks } from "./cell-kit.js";

/** @typedef {import("./genome.js").Genome} Genome */

/**
 * @typedef {object} Phenotype
 * @property {number} mass relative body mass (1 = baseline)
 * @property {number} radius body half-width in world units
 * @property {number} gape widest prey (effective radius) the mouth can bite
 * @property {number} pseudopods 0..1 engulfing and crawling
 * @property {number} engulf widest prey swallowed whole, before the predator's own wall is taken into account
 * @property {number} darts 0..1 stinging-dart strength; 0 when too weak to fire
 * @property {number} dartRange world units
 * @property {number} dartParalysis seconds a hit target is paralysed
 * @property {number} toxin 0..1 toxin strength; 0 when too weak to release a cloud
 * @property {number[]} spineRadii half-width of each spine joint, head first
 * @property {number} bodyJoints how many of `spineRadii` are body (the rest are tail)
 * @property {number} spineSpacing distance between spine joints
 * @property {number} aspect a single cell's length over its width as drawn (1 is round)
 * @property {number} [slip] how drawn out it is to the water (default `aspect`)
 * @property {number} headRadius
 * @property {number} flagellaCount 0..4
 * @property {number} ciliaDensity 0..1
 * @property {number} limbPairs 0..4, arms included
 * @property {number} legPairs limb pairs used for walking
 * @property {number} armPairs 0 or 1: the front pair becomes arms with hands
 * @property {number} limbLength total limb length
 * @property {number} limbWidth limb thickness at the hip
 * @property {number} posture 0 sprawling (knees out) .. 1 erect (legs under the body)
 * @property {boolean} digitigrade walks on the toes with a raised ankle (from the heel stance gene)
 * @property {number} digitCount toes or fingers per limb, 1..5
 * @property {"hoof" | "paw" | "claw"} foot
 * @property {number} uprightness 0 horizontal body .. 1 torso reared fully upright (bipeds, or anything with arms)
 * @property {number} armLength arm length (arms only)
 * @property {number} hornCount 0..2
 * @property {number} hornLength
 * @property {number} armour 0..1
 * @property {number} spines 0..1
 * @property {number} spineFrom start of the arc the spines cover, in radians from the nose (0) to the
 *   tail (pi); the arc is mirrored on both flanks
 * @property {number} spineTo end of that arc
 * @property {number} spineCover share of the body the spines cover, 0..1
 * @property {number} spineCount spines drawn on the body (0 when they are too stubby to see)
 * @property {number} flagellaAt 0 rear (pushing) .. 1 front (pulling)
 * @property {number} eyeSpread 0 eyes set forward .. 1 eyes on the sides
 * @property {number} fieldOfView half-angle of what the eyes see, radians (0 without eyes)
 * @property {Float32Array} [flagellaAngles] a cell's flagella, each where it sits (signed radians from the
 *   nose, positive on the right flank); only for a cell expressed with its layout (`expressCell`)
 * @property {Float32Array} [eyeAngles] a cell's eyes, likewise
 * @property {Float32Array[]} [partAngles] a cell's working parts of each kind (indexed by `PART`), each
 *   where it sits; only for a cell
 * @property {Float32Array[]} [partSizes] how big each of those parts is (1 an ordinary one), in the same order
 * @property {Float32Array[]} [partTurns] how far each is turned from straight out of the membrane, radians
 * @property {Uint8Array} [partLevels] each kind's level, 1 to 3, 0 for one it has not unlocked (`kindLevel`)
 * @property {{ widths: Float32Array, bends: Float32Array, plain: boolean }} [shape] a cell's body as its spine
 *   shapes it (see `bodyShape` in cell-layout.js)
 * @property {number} [mouthArc] arc mask (see `cell-kit.js`) of where a cell's mouths take food in
 * @property {number} [jawArc] where its jaws bite
 * @property {number} [podArc] where its pseudopods engulf
 * @property {number} [spikeArc] where its spikes prick
 * @property {number} [dartArc] where its dart sacs fire
 * @property {number} [dartSacs] how many dart sacs it carries: each speeds reloading
 * @property {number} [styletArc] where its stylets drill
 * @property {number} [stylet] 0..1 how fast a stylet drinks; 0 for none
 * @property {number} [tentacleArc] where its tentacles seize
 * @property {number} [tentacles] 0..1 how strongly its tentacles hold; 0 for none
 * @property {number} [muscle] 0..1 how hard its muscle lunges; 0 for none
 * @property {number} [gut] 0..1 how much more its gut gets from a big meal; 0 for none
 * @property {number} [nerve] 0..1 how much its brain quickens it; 0 for none
 * @property {number} [cells] how many cells a cell's body is made of: 1, or a tissue body's count past the
 *   single-cell limit (see `src/core/tissue.js`); only for a cell (`expressCell`)
 * @property {number} mouth share of food a cell's mouth takes in, after spines or flagella crowd it
 * @property {number} jet 0..1 jet strength; 0 when too weak to jump
 * @property {number} jetBurst speed a jump adds, in world units per second
 * @property {number} diet 0 herbivore .. 1 carnivore
 * @property {number} senseRadius detection radius in world units
 * @property {number} eyeCount 0..4
 * @property {number} eyeSize eye radius relative to head radius
 * @property {number} hue degrees
 * @property {number} saturation 0..1
 * @property {number} lightness 0..1
 * @property {"none" | "stripes" | "spots"} pattern
 * @property {number} patternScale 0..1
 * @property {number} patternHue degrees
 * @property {number} swimThrust
 * @property {number} walkThrust
 * @property {number} maxSwimSpeed world units per second
 * @property {number} maxWalkSpeed world units per second
 * @property {number} turnRate radians per second
 * @property {number} metabolism energy spent per second at rest
 * @property {number} adhesion
 * @property {number} landAdapt
 * @property {number} sociality
 * @property {number} intellect
 * @property {number} neuralLink
 * @property {number} sessility
 * @property {number} differentiation how far a body's cells specialise (see `canTissue` in tissue.js)
 * @property {number} photo chloroplasts: how much energy the cell makes from light, 0..1
 * @property {number} sunShield carotenoids: how well the cell is shielded from harsh light, 0..1
 */

/** Pigments need this much of their gene to have any effect (or be drawn): a trace does nothing. */
const PIGMENT_THRESHOLD = 0.1;

/** Energy per second toxin costs a cell at full strength, a gene's worth (`metabolism`). Raised from 0.012
 * (the darts' and the jet's price) to 0.03 on 2026-12-16: over 3 seeds of 6 minutes the pool's mean toxin
 * gene fell from 0.18 to 0.10, and toxic cells from 28% to 15%. */
export const TOXIN_UPKEEP = 0.03;
/** Darts, toxin and the jet need this much of their gene before a cell can use them at all. */
export const WEAPON_THRESHOLD = 0.2;
/** Spines below this are too stubby to see, or to count as covering anything. */
export const SPINE_VISIBLE = 0.12;
/** Spines below this are blunt nubs: an attacker does not feel them and they cannot ram. */
export const SPINE_FELT = 0.2;
/** Spines that start within this angle of the nose (radians) cover the front: they ram and crowd the mouth. */
export const FRONT_ARC = 0.35;

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * How much the size gene's top past the single-cell limit is stretched, so that a tissue body reaches
 * `MAX_RADIUS` (the user's choice of two tissue tiers, 2026-12-19); below the limit the curve is as it was.
 */
const PAST_LIMIT = (60 - SINGLE_CELL_RADIUS) / (40 - SINGLE_CELL_RADIUS);

/**
 * Adult body radius for a size gene value: ordinary cells span about 5 to 16 units; the steep top of the
 * range is room for giants and, past the single-cell limit (`SINGLE_CELL_RADIUS`), for tissue bodies, up to
 * `MAX_RADIUS`. A lone cell that large pays for diffusion (`bodyUpkeep`).
 * @param {number} size gene value in [0, 1]
 */
export function radiusOf(size) {
  const r = lerp(5, 16, size) + 24 * Math.pow(size, 6);
  return r <= SINGLE_CELL_RADIUS ? r : SINGLE_CELL_RADIUS + (r - SINGLE_CELL_RADIUS) * PAST_LIMIT;
}

/** The largest body the size gene grows: a tissue body at the top of the Body tier. */
export const MAX_RADIUS = radiusOf(1);

/** Scratch genome for `expressCell`, so expressing a cell allocates no genome copy. */
const cellScratch = new Float32Array(GENE_COUNT);

/**
 * Thrust lost to flagella that all push from one flank, as a share of the cell's swimming speed at the
 * most lopsided (see `flagellaImbalance`): a lopsided cell spends it holding its course.
 */
export const LOPSIDED_THRUST = 0.2;
/**
 * How much faster a body drawn out to the full is, streamlined, than a round one: a long body turns slower
 * and costs more tissue (as the elongation gene did), and slips through the water a little easier.
 */
export const STREAMLINE = 0.2;
/**
 * How a cell's motors grow with its body: past radius `STRIDE_FROM` the same motors drive a bigger body this
 * power of its radius harder, as longer flagella and more cilia do (large protists swim at least as fast as
 * small ones, in absolute terms). Without it speed fell as the inverse of radius, so the same cell swam at 40
 * Tiny and at 19 Large, outpaced by nearly every hunter of its layer (2026-12-22, `tools/tier-survival.js`).
 * Size is still paid for: a bigger body turns slower (`TURN_FALL`), gathers way slower, burns more to swim
 * and covers fewer of its own lengths a second.
 */
export const STRIDE_POWER = 0.6;
export const STRIDE_FROM = 8;
/** A body turns this power of its radius (past `STRIDE_FROM`) slower: small prey can dodge a big mouth. */
export const TURN_FALL = 0.3;
/**
 * A lone cell past the single-cell limit cannot feed its motors by diffusion: what they gained with size
 * fades by this power of how far past it is, so a lone giant of radius 30 swims as if it had gained nothing.
 */
const GIANT_FADE = 3.7;

/**
 * How much harder a body's motors drive it than a small cell's would (see `STRIDE_POWER`), 1 or more.
 * @param {number} radius adult radius
 * @param {boolean} tissue whether it is tissue past the single-cell limit, or could be (`canTissue`)
 */
export function strideOf(radius, tissue) {
  const grown = Math.pow(Math.max(1, Math.min(radius, SINGLE_CELL_RADIUS) / STRIDE_FROM), STRIDE_POWER);
  if (tissue || radius <= SINGLE_CELL_RADIUS) return grown;
  return Math.max(1, grown * Math.pow(SINGLE_CELL_RADIUS / radius, GIANT_FADE));
}

/** Eyes set this far round the body see this much beyond their own angle (radians). */
const EYE_CONE = 0.35;

/**
 * The genes of a cell's placeable parts: by themselves they do nothing and cost nothing in a cell; each
 * copy its body plan places does, at the gene's level (see `cell-kit.js`). The eye count gene, which a
 * creature reads, does nothing in a cell at all: its body plan holds its eyes.
 */
const PART_GENES = Object.freeze([G.flagella, G.cilia, G.pseudopods, G.spines, G.extrusomes, G.toxin, G.jet, G.eyes, G.horns, G.limbGirth, G.grasp, G.intellect]);
/** Patches of cilia that make a full ring: the cilia gene's whole effect (more patches add no more). */
export const CILIA_FULL = 4;
/** Pseudopods that make the gene's whole engulfing reach; more add only crawling. */
const PODS_FULL = 2;
/** Energy per second a mouth costs, and a jaw (muscle and teeth) more. */
const MOUTH_UPKEEP = 0.003;
const JAW_UPKEEP = 0.005;
/** Energy per second a stylet costs at full strength: a stiff needle and the glands that soften what it drills. */
const STYLET_UPKEEP = 0.012;
/** How much a stylet drags on the swimming speed: it is held out in front. */
const STYLET_DRAG = 0.03;
/**
 * What organs cost: each a share of the body's own resting upkeep, as organs are a share of a body's tissue,
 * so they weigh as much on a Body as on the first tissue. Muscle and tentacles idle cheaply, a gut costs
 * something to line, and nerve is the dearest tissue there is.
 */
export const ORGAN_UPKEEP = Object.freeze({ muscle: 0.07, tentacle: 0.07, gut: 0.1, nerve: 0.2 });
/** What a full set of rear muscle adds to a body's speed, and a full set on the flanks to its turning. */
const MUSCLE_SPEED = 0.3;
const MUSCLE_TURN = 0.35;
/** Muscle bands that make the full set. */
const MUSCLE_FULL = 2;
/** How much a gut slows the body that carries it, and tentacles trailing in the water. */
const GUT_DRAG = 0.08;
const TENTACLE_DRAG = 0.04;
/** How much further a small brain senses. */
const NERVE_SENSE = 0.35;
/** How much each toxin gland past the first strengthens the cloud, up to full strength. */
const GLAND_GAIN = 0.35;
/** How much a second jet adds to the dash, against the first. */
const SECOND_JET = 0.6;
/**
 * What a copy's size costs and gives. Its upkeep goes as its size to `SIZE_UPKEEP`, more than any of its
 * effects do, and a bigger part catches more water (`SIZE_DRAG`, on the swimming speed, for its area past an
 * ordinary one's): one big part does more than one small one, but never as much for its price as two would.
 */
export const SIZE_UPKEEP = 1.4;
const SIZE_DRAG = 0.02;
/** How much of a turned part's turn its arc follows: a jaw turned aside bites, and a spike pricks, more that way. */
const TURN_ARC = 0.6;
/** What the widest and narrowest of a body's joints do to its swimming, and its bend: see `shapeEffects`. */
const WIDTH_DRAG = 0.3;
const TAIL_STREAM = 0.1;
const ENDS_TURN = 0.2;
const BEND_DRAG = 0.25;
const BEND_TURN = 0.3;
const HEAD_GAPE = 0.2;

/**
 * What a body's shape does. The spine only moves flesh about, so each shape gives something up: a body
 * pulled wide anywhere pushes more water aside; one that narrows to its tail slips along, one blunt behind
 * drags; flesh kept near the middle turns easier than flesh at the ends; a broad head opens a wider mouth; a
 * body bent like a comma turns well (as curved bacteria do) but swims a little crabwise.
 * @param {{ widths: Float32Array, bends: Float32Array, plain: boolean }} shape
 * @returns {{ speed: number, turn: number, gape: number }} multipliers, 1 for a plain oval
 */
export function shapeEffects(shape) {
  if (shape.plain) return { speed: 1, turn: 1, gape: 1 };
  const w = shape.widths;
  const last = w.length - 1;
  const widest = Math.max(1, ...w);
  const head = alongShape(w, 0.15);
  const tail = alongShape(w, 0.85);
  let bend = 0;
  for (const b of shape.bends) bend = Math.max(bend, Math.abs(b));
  return {
    speed: Math.pow(widest, -WIDTH_DRAG) * (1 + TAIL_STREAM * (1 - tail)) * (1 - BEND_DRAG * bend),
    turn: (1 + ENDS_TURN * (1 - (w[0] + w[last]) / 2)) * (1 + BEND_TURN * bend),
    gape: 1 + HEAD_GAPE * (head - 1),
  };
}

/**
 * The shape of a body of many cells: an animal's, not a cell's. Its cells are laid out along it, a head, a neck,
 * a trunk and a tail, as a gastrotrich's or a flatworm's are, where one cell is a drop drawn in by its own skin.
 * It is drawn out longer (`TISSUE_ASPECT`, by the plan's length) and slimmer (`TISSUE_FORM`, nose to tail, which
 * the plan's own spine shapes further), its area as a cell's of its radius. The body moves flesh about and adds none,
 * so this is a look and where parts sit, not a strength (`shapeEffects` reads the plan's shape alone).
 */
export const TISSUE_ASPECT = Object.freeze([1.6, 2.1]);
export const TISSUE_FORM = Object.freeze([0.72, 0.62, 0.8, 0.74, 0.44]);

/**
 * A plan's shape on a body of many cells.
 * @param {{ widths: Float32Array, bends: Float32Array, plain: boolean }} shape
 */
function animalShape(shape) {
  return { widths: shape.widths.map((w, j) => w * TISSUE_FORM[j]), bends: shape.bends, plain: false };
}

/** How drawn out one cell is seen to be, by its plan's length: a swimmer's drop, never quite a ball. */
export const CELL_ASPECT = Object.freeze([1.24, 1.9]);

/**
 * The shape of one cell: its way of living's (`cell-form.js`) over its plan's own. As with a body of many cells it is
 * a look and where parts sit, not a strength: `shapeEffects` reads the plan's shape alone.
 * @param {{ widths: Float32Array, bends: Float32Array, plain: boolean }} shape
 * @param {import("./cell-form.js").CellForm} form
 */
function cellShape(shape, form) {
  return { widths: evenFlesh(shape.widths.map((w, j) => w * form.widths[j])), bends: shape.bends, plain: false };
}

/** No working parts of a kind. */
const NONE = new Float32Array(0);

/**
 * Express a genome as a single cell: genes for structures a cell cannot have (limbs, horns, a brain, a
 * neural link, air breathing) are dormant, so they neither cost nor do anything. They are still inherited
 * and drift by mutation, ready for the stages that express them.
 * What a cell carries, where each part sits, how drawn out it is and how it is painted come from its body
 * plan (`cell-layout.js`), player data; a gene unlocks a kind of part and sets how good each copy is
 * (`cell-kit.js`). A cell expressed without a plan is built as its genes imply (`layoutFromGenome`).
 * Every copy pays upkeep, and where it sits pays for itself: rear flagella push hardest and front ones turn
 * sharper and crowd the mouth, flagella all on one flank waste thrust (`LOPSIDED_THRUST`), forward eyes see
 * further and spread eyes wider, eyes set round the body see round it, spikes beside a mouth crowd it,
 * mouths, jaws, pseudopods, spikes and dart sacs act only within their arcs, a jet off the axis drives
 * less straight ahead, and a longer body swims straighter but turns slower and costs more tissue.
 * @param {Genome} g
 * @param {Float32Array | null} [layout]
 * @returns {Phenotype}
 */
export function expressCell(g, layout = null) {
  cellScratch.set(g);
  for (const i of CELL_DORMANT_GENES) cellScratch[i] = 0;
  const lay = layout ?? layoutFromGenome(g);
  // The body without its parts: the parts are added below, copy by copy.
  for (const i of PART_GENES) cellScratch[i] = 0;
  cellScratch[G.flagellaAt] = 0;
  cellScratch[G.eyeSpread] = 0.5;
  cellScratch[G.elongation] = lay[L.length];
  for (const [slot, gene] of PAINT) cellScratch[gene] = lay[slot];
  const p = express(cellScratch);

  // Past the single-cell limit a body is tissue, many cells sharing the work, or a lone giant; only tissue
  // has the use of organs.
  const tissue = canTissue(g);
  const cells = cellsOf(p.radius, tissue);

  /** @type {Float32Array[]} */
  const parts = [];
  /** @type {Float32Array[]} */
  const sizes = [];
  /** @type {Float32Array[]} */
  const turns = [];
  for (let kind = 0; kind < KIND_COUNT; kind++) {
    const works = kindWorks(kind, g) && (cells > 1 || !isOrgan(kind));
    parts.push(works ? anglesOf(lay, kind) : NONE);
    sizes.push(works ? sizesOf(lay, kind) : NONE);
    turns.push(works ? turnsOf(lay, kind) : NONE);
  }
  // The way each copy points, for what works by its aim; what its size adds up to; and its upkeep's worth.
  const aimed = (/** @type {number} */ kind) => parts[kind].map((a, k) => a + turns[kind][k]);
  const total = (/** @type {number} */ kind) => sizes[kind].reduce((sum, s) => sum + s, 0);
  const paid = (/** @type {number} */ kind) => sizes[kind].reduce((sum, s) => sum + Math.pow(s, SIZE_UPKEEP), 0);
  const biggest = (/** @type {number} */ kind) => sizes[kind].reduce((most, s) => Math.max(most, s), 0);
  /** An arc mask of every copy of a kind: a bigger copy covers a wider arc, a turned one leans its way. */
  const arcOf = (/** @type {number} */ kind, /** @type {number} */ half, /** @type {number} */ mask) => {
    const at = anglesOf(lay, kind);
    const size = sizesOf(lay, kind);
    const turn = turnsOf(lay, kind);
    for (let k = 0; k < at.length; k++) mask = addArc(mask, at[k] + TURN_ARC * turn[k], half * Math.sqrt(size[k]));
    return mask;
  };
  const shape = bodyShape(lay);
  const formed = shapeEffects(shape);
  const quality = (/** @type {number} */ kind) => kindQuality(kind, g);
  const gene = (/** @type {number} */ kind) => g[KINDS[kind].gene];

  // Mouths: a jaw takes food in as a filter mouth does even where it cannot bite.
  const mouthArc = arcOf(PART.jaw, MOUTH_ARC, arcOf(PART.filter, MOUTH_ARC, 0));
  const jawArc = parts[PART.jaw].length ? arcOf(PART.jaw, MOUTH_ARC, 0) : 0;
  // The biggest mouth sets the gape, and a broad head opens it wider.
  const mouthSizes = [...sizesOf(lay, PART.filter), ...sizesOf(lay, PART.jaw)];
  const mouthCost = (/** @type {number} */ kind) => sizesOf(lay, kind).reduce((sum, s) => sum + Math.pow(s, SIZE_UPKEEP), 0);
  p.gape *= Math.pow(mouthSizes.length ? Math.max(...mouthSizes) : 1, GAPE_SIZE) * formed.gape;

  // Movement.
  const flagella = parts[PART.flagellum];
  const stroke = 0.9 * lerp(0.8, 1.3, quality(PART.flagellum));
  let flagellaThrust = 0;
  let front = 0;
  const push = aimed(PART.flagellum);
  for (let k = 0; k < flagella.length; k++) {
    // Where it sits crowds the mouth and pulls the nose round; the way it points is the way it drives.
    front += 1 - Math.abs(flagella[k]) / Math.PI;
    const aim = 1 - Math.abs(wrapLayoutAngle(push[k])) / Math.PI;
    flagellaThrust += stroke * sizes[PART.flagellum][k] * (1 - 0.18 * aim);
  }
  const flagellaAt = flagella.length ? front / flagella.length : 0;
  const ciliaDensity = Math.min(1, (gene(PART.cilia) * total(PART.cilia)) / CILIA_FULL);
  const pods = total(PART.pod);
  const pseudopods = gene(PART.pod) * Math.min(1, pods / PODS_FULL);
  const crawl = (gene(PART.pod) * pods) / PODS_FULL;
  const motors = flagellaThrust + ciliaDensity * 0.6 + crawl * 0.35;
  const swimThrust = motors + BASE_THRUST + (CRAWL_THRUST - BASE_THRUST) * Math.exp(-motors / CRAWL_FADE);

  // Weapons.
  const spikeArc = parts[PART.spike].length ? arcOf(PART.spike, SPIKE_ARC, 0) : 0;
  // A longer spike goes in deeper.
  const spines = parts[PART.spike].length ? Math.min(1, gene(PART.spike) * Math.sqrt(biggest(PART.spike))) : 0;
  const spineCover = arcCover(spikeArc);
  const spineDrag = 1 + 0.15 * spines * lerp(0.4, 1, spineCover);
  const dartArc = parts[PART.dart].length ? arcOf(PART.dart, DART_ARC, 0) : 0;
  const darts = parts[PART.dart].length ? Math.min(1, gene(PART.dart) * Math.sqrt(biggest(PART.dart))) : 0;
  const glands = total(PART.toxin);
  const toxin = glands ? Math.min(1, gene(PART.toxin) * Math.max(0.5, 1 + GLAND_GAIN * (glands - 1))) : 0;
  // A jet drives straight ahead from the tail, half as well from a flank, and not at all from the nose.
  const aims = Array.from(aimed(PART.jet), (a, k) => (0.5 - 0.5 * Math.cos(a)) * Math.sqrt(sizes[PART.jet][k])).sort((a, b) => b - a);
  const jet = aims.length ? gene(PART.jet) : 0;
  const jetAim = aims.length ? aims[0] + SECOND_JET * (aims[1] ?? 0) : 0;
  const podArc = parts[PART.pod].length ? arcOf(PART.pod, POD_ARC, 0) : 0;

  // The needle, and the organs of a tissue body.
  const strong = (/** @type {number} */ kind, /** @type {number} */ copies) => (copies > 0 ? kindStrength(kind, g) * Math.min(1, copies) : 0);
  const styletArc = parts[PART.stylet].length ? arcOf(PART.stylet, STYLET_ARC, 0) : 0;
  const stylet = strong(PART.stylet, Math.sqrt(biggest(PART.stylet)));
  const tentacleArc = parts[PART.tentacle].length ? arcOf(PART.tentacle, TENTACLE_ARC, 0) : 0;
  const tentacles = strong(PART.tentacle, Math.sqrt(total(PART.tentacle) / 2));
  const muscle = strong(PART.muscle, total(PART.muscle) / MUSCLE_FULL);
  // Muscle at the rear drives the body on; on the flanks it bends it round.
  let rear = 0;
  for (const a of parts[PART.muscle]) rear += 0.5 - 0.5 * Math.cos(a);
  if (parts[PART.muscle].length) rear /= parts[PART.muscle].length;
  const gut = strong(PART.gut, total(PART.gut));
  const nerve = strong(PART.nerve, Math.sqrt(total(PART.nerve)));

  // Eyes.
  const eyes = parts[PART.eye];
  const eyeCount = eyes.length;
  const side = eyeReach(aimed(PART.eye));
  // The outermost eye's angle off the nose, as the old placement gene fanned it (0.65 rad at 0, 1.75 at 1).
  const eyeSpread = eyeCount > 0 ? Math.min(1, Math.max(0, (side - 0.65) / 1.1)) : 0.5;
  const fovScale = eyeSpread < 0.5 ? lerp(0.7, 1, eyeSpread * 2) : lerp(1, 1.35, (eyeSpread - 0.5) * 2);
  const rangeScale = eyeSpread < 0.5 ? lerp(1.2, 1, eyeSpread * 2) : lerp(1, 0.85, (eyeSpread - 0.5) * 2);
  const fov = eyeCount === 0 ? 0 : Math.min(Math.PI, (Math.PI / 3) * (1 + eyeCount * 0.6) * fovScale);

  // What the body without parts swims at, per unit of thrust: mass, wall, stickiness, size and chloroplasts.
  const pace = p.maxSwimSpeed / p.swimThrust;
  const turnBase = p.turnRate / lerp(1.5, 5, 0);
  // Spikes beside a mouth and flagella at the front crowd it.
  const crowded = mouthArc ? arcCover(spikeArc & mouthArc) / arcCover(mouthArc) : 0;
  const mouth = (1 - 0.5 * spines * crowded) * (1 - 0.15 * flagellaAt * Math.min(1, flagella.length / 2));

  p.flagellaCount = flagella.length;
  p.flagellaAt = flagellaAt;
  p.ciliaDensity = ciliaDensity;
  p.pseudopods = pseudopods;
  p.swimThrust = swimThrust;
  // Parts bigger than ordinary catch more water, and smaller ones less.
  let caught = 0;
  for (let k = 0; k < partCount(lay); k++) caught += sizeAt(lay, k) ** 2 - 1;
  const partDrag = Math.max(0.85, 1 + SIZE_DRAG * caught);
  p.maxSwimSpeed = (pace * swimThrust * (1 - LOPSIDED_THRUST * flagellaImbalance(push, sizes[PART.flagellum])) * (1 + STREAMLINE * lay[L.length]) * formed.speed) / (spineDrag * partDrag * (1 + STYLET_DRAG * total(PART.stylet) + GUT_DRAG * gut + TENTACLE_DRAG * total(PART.tentacle)));
  p.maxSwimSpeed *= 1 + MUSCLE_SPEED * muscle * rear;
  p.turnRate = turnBase * lerp(1.5, 5, ciliaDensity) * (flagella.length ? 1 + 0.5 * flagellaAt : 1) * formed.turn * (1 + MUSCLE_TURN * muscle * (1 - rear));
  p.mouth = mouth;
  p.engulf = p.gape * 0.9 * Math.sqrt(pseudopods) * mouth;
  p.spines = spines;
  p.spineCover = spineCover;
  p.spineFrom = spines ? Math.max(0, Math.min(...Array.from(parts[PART.spike], (a) => Math.abs(a))) - SPIKE_ARC) : 0;
  p.spineTo = spines ? Math.min(Math.PI, Math.max(...Array.from(parts[PART.spike], (a) => Math.abs(a))) + SPIKE_ARC) : 0;
  p.spineCount = spines ? parts[PART.spike].length * 3 : 0;
  p.darts = darts;
  p.dartRange = p.radius * 2 + 25 + 60 * gene(PART.dart);
  p.dartParalysis = 1 + 3 * gene(PART.dart);
  p.toxin = toxin;
  p.jet = jet;
  p.jetBurst = jet > 0 ? ((28 + 40 * jet) / Math.sqrt(p.mass)) * jetAim : 0;
  p.eyeCount = eyeCount;
  p.eyeSpread = eyeSpread;
  p.fieldOfView = eyeCount > 0 ? Math.min(Math.PI, Math.max(fov, side + EYE_CONE)) : 0;
  // The biggest eye sees furthest.
  p.senseRadius *= eyeCount > 0 ? rangeScale * Math.pow(biggest(PART.eye), EYE_SIZE) : 1;
  p.senseRadius *= 1 + NERVE_SENSE * nerve;
  // The body's upkeep, less the one eye the bare body was expressed with, plus every copy's.
  p.metabolism +=
    -0.003 * (g[G.senses] < 0.08 ? 0 : 1) +
    0.012 * paid(PART.flagellum) +
    0.01 * Math.min(1, (gene(PART.cilia) * paid(PART.cilia)) / CILIA_FULL) +
    0.005 * gene(PART.pod) * paid(PART.pod) +
    0.012 * spines * lerp(0.25, 1, spineCover) * meanPaid(sizes[PART.spike]) +
    0.003 * paid(PART.eye) +
    0.012 * gene(PART.dart) * paid(PART.dart) +
    TOXIN_UPKEEP * gene(PART.toxin) * paid(PART.toxin) +
    0.012 * jet * paid(PART.jet) +
    MOUTH_UPKEEP * mouthCost(PART.filter) +
    JAW_UPKEEP * mouthCost(PART.jaw) +
    STYLET_UPKEEP * stylet * paid(PART.stylet);
  p.metabolism *=
    1 +
    ORGAN_UPKEEP.muscle * kindStrength(PART.muscle, g) * paid(PART.muscle) +
    ORGAN_UPKEEP.tentacle * kindStrength(PART.tentacle, g) * paid(PART.tentacle) +
    ORGAN_UPKEEP.gut * kindStrength(PART.gut, g) * paid(PART.gut) +
    ORGAN_UPKEEP.nerve * kindStrength(PART.nerve, g) * paid(PART.nerve);
  p.partAngles = parts;
  p.partSizes = sizes;
  p.partTurns = turns;
  p.partLevels = Uint8Array.from(KINDS, (_, kind) => (cells > 1 || !isOrgan(kind) ? kindLevel(kind, g) : 0));
  const form = cellForm(g);
  p.shape = cells > 1 ? animalShape(shape) : cellShape(shape, form);
  // How it slips through the water keeps to its plan's length; how it is drawn is its form's.
  p.slip = cells > 1 ? lerp(TISSUE_ASPECT[0], TISSUE_ASPECT[1], lay[L.length]) : p.aspect;
  p.aspect = cells > 1 ? p.slip : form.aspect * lerp(CELL_ASPECT[0], CELL_ASPECT[1], lay[L.length]);
  p.flagellaAngles = flagella;
  p.eyeAngles = eyes;
  p.mouthArc = mouthArc;
  p.jawArc = jawArc;
  p.podArc = podArc;
  p.spikeArc = spikeArc;
  p.dartArc = dartArc;
  p.dartSacs = parts[PART.dart].length;
  p.styletArc = styletArc;
  p.stylet = stylet;
  p.tentacleArc = tentacleArc;
  p.tentacles = tentacles;
  p.muscle = muscle;
  p.gut = gut;
  p.nerve = nerve;
  // Past the single-cell limit: tissue's shared work, or a lone giant paying for diffusion.
  p.cells = cells;
  p.metabolism *= bodyUpkeep(p.radius, tissue);
  if (p.cells > 1) p.maxSwimSpeed *= 1 + TISSUE_SWIM * g[G.differentiation];
  // A bigger body's motors drive it harder, and it turns slower.
  p.maxSwimSpeed *= strideOf(p.radius, tissue);
  p.turnRate /= Math.pow(Math.max(1, p.radius / STRIDE_FROM), TURN_FALL);
  return p;
}

/** How much wider the biggest mouth opens the gape, and how much further the biggest eye sees, by this power of its size. */
const GAPE_SIZE = 0.3;
const EYE_SIZE = 0.25;

/**
 * What a kind's sizes cost on average, against ordinary copies: 1 for none or all ordinary.
 * @param {Float32Array} sizes
 */
function meanPaid(sizes) {
  return sizes.length ? sizes.reduce((sum, s) => sum + Math.pow(s, SIZE_UPKEEP), 0) / sizes.length : 1;
}

/** Thrust every cell gets from gliding, whatever its motors. */
const BASE_THRUST = 0.2;
/** Thrust a cell with no motors at all gets: about 40% of an ordinary swimmer's speed. */
const CRAWL_THRUST = 0.55;
/**
 * Motor thrust over which the crawl floor fades out; at least CRAWL_THRUST - BASE_THRUST, so the first
 * bit of any motor still adds more than the floor it replaces.
 */
const CRAWL_FADE = 0.4;

/**
 * The spine profile a genome grows, for a body of half-width `radius`: a head bulb, a body peak, then a
 * taper into the tail. The Creature stage's body is built on it.
 * @param {ArrayLike<number>} g
 * @param {number} radius
 * @returns {{ spineRadii: number[], bodyJoints: number, headRadius: number, spineSpacing: number }}
 *   `spineRadii` is the half-width at each joint, head first; the first `bodyJoints` are body, the rest tail
 */
export function spineProfile(g, radius) {
  const bodyJoints = Math.round(lerp(4, 10, g[G.elongation]));
  const tailJoints = Math.round(lerp(1, 7, g[G.tail]));
  const headRadius = radius * lerp(0.65, 1.2, g[G.headSize]);
  const taper = g[G.taper];
  /** @type {number[]} */
  const spineRadii = [];
  for (let i = 0; i < bodyJoints; i++) {
    const t = bodyJoints === 1 ? 0 : i / (bodyJoints - 1);
    const neck = i === 1 ? 0.82 : 1;
    const bulge = Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.15));
    const r = i === 0 ? headRadius : radius * neck * lerp(1, lerp(0.95, 0.55, taper), t) * lerp(0.75, 1, bulge);
    spineRadii.push(r);
  }
  const lastBody = spineRadii[spineRadii.length - 1];
  for (let i = 1; i <= tailJoints; i++) {
    spineRadii.push(lastBody * Math.pow(1 - i / (tailJoints + 1), 1.2) + 0.6);
  }
  return { spineRadii, bodyJoints, headRadius, spineSpacing: radius * 0.75 };
}

/**
 * The rest length of the spine segment ending at a joint of half-width `r`: thinner joints sit closer.
 * @param {number} r the joint's half-width
 * @param {number} radius the body's half-width
 * @param {number} spacing the spine's spacing (see `spineProfile`)
 */
export function spineSegment(r, radius, spacing) {
  return spacing * Math.min(1.1, Math.max(0.5, 0.5 + 0.5 * (r / radius)));
}

/**
 * Express a genome as a phenotype.
 * @param {Genome} g
 * @returns {Phenotype}
 */
export function express(g) {
  const size = g[G.size];
  const limbPairs = Math.min(4, Math.floor(g[G.limbs] * 5));
  const limbGirth = g[G.limbGirth];
  const horns = g[G.horns];
  const baseRadius = lerp(5, 16, size);
  const radius = radiusOf(size);
  const mass =
    lerp(0.4, 4, size * size) *
    (radius / baseRadius) ** 2 *
    (1 +
      0.3 * g[G.headSize] +
      0.25 * g[G.elongation] +
      0.05 * limbPairs * limbGirth +
      0.15 * horns +
      0.04 * (limbPairs >= 2 && g[G.grasp] > 0.5 ? 1 : 0) * g[G.armLength]);

  const { spineRadii, bodyJoints, headRadius, spineSpacing } = spineProfile(g, radius);

  const flagellaCount = Math.min(4, Math.floor(g[G.flagella] * 5));
  const ciliaDensity = g[G.cilia];
  const limbLength = radius * lerp(1.8, 4.5, g[G.limbLength]);
  // Spore-like limb anatomy, but evolved rather than bought: arms, posture, digits and feet are genes.
  const armPairs = limbPairs >= 2 && g[G.grasp] > 0.5 ? 1 : 0;
  const legPairs = limbPairs - armPairs;
  const posture = g[G.posture];
  const digitCount = 1 + Math.min(4, Math.floor(g[G.digits] * 5));
  const foot = digitCount === 1 ? "hoof" : g[G.diet] > 0.6 ? "claw" : "paw";
  const hornCount = horns < 0.15 ? 0 : horns < 0.6 ? 1 : 2;
  // Anything with arms can rear up its torso (ape, centaur); armless bipeds only lean (bird, raptor).
  const uprightness = armPairs > 0 ? lerp(0.25, 1, g[G.upright]) : legPairs === 1 ? lerp(0.1, 0.5, g[G.upright]) : 0;
  const armour = g[G.membrane];
  const spines = g[G.spines];
  // Spines sit in a mirrored arc on both flanks, centred somewhere from the nose to the tail.
  const spineCentre = g[G.spineAt] * Math.PI;
  const spineHalf = lerp(0.2, Math.PI, g[G.spineSpread]);
  const spineFrom = Math.max(0, spineCentre - spineHalf);
  const spineTo = Math.min(Math.PI, spineCentre + spineHalf);
  const spineCover = spines >= SPINE_VISIBLE ? (spineTo - spineFrom) / Math.PI : 0;
  // Spines over the nose guard and ram, but get in the way of eating.
  const spineFront = spines >= SPINE_VISIBLE ? Math.max(0, 1 - spineFrom / FRONT_ARC) : 0;
  const flagellaAt = g[G.flagellaAt];
  const eyeSpread = g[G.eyeSpread];
  // Eyes set forward see further in a narrower cone; eyes on the sides see wider but less far.
  const fovScale = eyeSpread < 0.5 ? lerp(0.7, 1, eyeSpread * 2) : lerp(1, 1.35, (eyeSpread - 0.5) * 2);
  const rangeScale = eyeSpread < 0.5 ? lerp(1.2, 1, eyeSpread * 2) : lerp(1, 0.85, (eyeSpread - 0.5) * 2);
  const jet = g[G.jet] >= WEAPON_THRESHOLD ? g[G.jet] : 0;
  const senses = g[G.senses];
  const eyeCount = senses < 0.08 ? 0 : 1 + Math.min(3, Math.floor(g[G.eyes] * 4));
  const intellect = g[G.intellect];
  const landAdapt = g[G.landAdapt];

  // Locomotion: thrust is bought with energy; mass and armour resist it.
  const pseudopods = g[G.pseudopods];
  // Pseudopods crawl slowly whether or not the cell has flagella.
  // Flagella pushing from the rear drive hardest; pulling from the front trades thrust for turning.
  const flagellaThrust = flagellaCount * 0.9 * (1 - 0.18 * flagellaAt);
  const motors = flagellaThrust + ciliaDensity * 0.6 + pseudopods * 0.35;
  // Every cell glides a little by flows in its own cortex; a cell with few motors leans on that more,
  // so losing them leaves it slow but not stranded. The floor fades as motors take over, so each motor
  // still adds speed and ordinary swimmers are barely changed.
  const glide = BASE_THRUST + (CRAWL_THRUST - BASE_THRUST) * Math.exp(-motors / CRAWL_FADE);
  const swimThrust = (motors + glide) * lerp(1, 0.6, landAdapt);
  const walkThrust =
    legPairs === 0
      ? 0.05
      : legPairs *
        0.5 *
        lerp(0.6, 1.4, g[G.limbLength]) *
        lerp(0.3, 1, landAdapt) *
        lerp(0.85, 1.25, posture) *
        lerp(0.93, 1.1, g[G.heelRaise]) *
        lerp(0.8, 1.15, limbGirth) *
        (foot === "hoof" ? 1.15 : 1) *
        lerp(1, 0.8, uprightness);
  const resistance = Math.sqrt(mass) * (1 + 0.7 * armour) * (1 + 0.15 * spines * lerp(0.4, 1, spineCover));
  // Sticky cells drag a little more through the water.
  const sessile = (1 - g[G.sessility]) * (1 - 0.08 * g[G.adhesion]);
  // A giant beats far more flagella and cilia: speed grows with body length beyond the ordinary range,
  // as large protists swim faster in absolute terms.
  const reach = radius / baseRadius;
  // Chloroplasts are heavy cargo: a green cell swims a little slower.
  const photo = g[G.chlorophyll] >= PIGMENT_THRESHOLD ? g[G.chlorophyll] : 0;
  const sunShield = g[G.carotenoid] >= PIGMENT_THRESHOLD ? g[G.carotenoid] : 0;
  const maxSwimSpeed = ((40 * swimThrust * sessile * reach) / resistance) * (1 - 0.15 * photo);
  const maxWalkSpeed = (40 * walkThrust * sessile * reach) / resistance;
  // Leg posture and stance only affect turning when there are legs to stand on.
  const legTurning = legPairs > 0 ? lerp(1.15, 0.9, posture) * lerp(1.05, 0.95, g[G.heelRaise]) : 1;
  const pulling = flagellaCount > 0 ? 1 + 0.5 * flagellaAt : 1;
  const turnRate = (lerp(1.5, 5, ciliaDensity) / (1 + 0.6 * g[G.elongation])) * (1 + 0.3 * g[G.tail]) * legTurning * pulling;

  const metabolism =
    0.02 * Math.pow(mass, 0.75) +
    0.012 * (flagellaCount + limbPairs * lerp(0.8, 1.4, g[G.limbLength]) * lerp(0.8, 1.3, limbGirth)) +
    0.002 * digitCount * limbPairs +
    0.004 * uprightness * g[G.heelRaise] +
    0.01 * armPairs +
    0.006 * armPairs * g[G.armLength] +
    0.01 * horns +
    0.01 * ciliaDensity +
    0.015 * armour * mass +
    0.012 * spines * lerp(0.25, 1, spineCover) +
    0.008 * senses +
    0.003 * eyeCount +
    0.03 * intellect * intellect +
    0.01 * g[G.neuralLink] +
    // Making adhesion molecules costs energy.
    0.008 * g[G.adhesion] +
    0.01 * pseudopods +
    0.012 * g[G.extrusomes] +
    // Toxin is a rich secondary metabolite, made and stored all the time: dearer than the other weapons.
    // At the darts' price, hunters' wariness of toxic prey made it nearly free protection, and a third to
    // a half of a pool carried it (the user's play-test, 2026-12-15).
    TOXIN_UPKEEP * g[G.toxin] +
    0.012 * g[G.jet] +
    // Chloroplasts and carotenoid droplets are made and kept up.
    0.012 * photo +
    0.006 * sunShield;

  // Front spines and front flagella crowd the mouth.
  const mouth = (1 - 0.5 * spines * spineFront) * (1 - 0.15 * flagellaAt * Math.min(1, flagellaCount / 2));
  const fieldOfView = eyeCount === 0 ? 0 : Math.min(Math.PI, (Math.PI / 3) * (1 + eyeCount * 0.6) * fovScale);
  const patternGene = g[G.pattern];
  const hue = g[G.hue] * 360;

  return {
    mass,
    radius,
    gape: radius * lerp(0.9, 1.35, g[G.headSize]),
    pseudopods,
    engulf: radius * lerp(0.9, 1.35, g[G.headSize]) * 0.9 * Math.sqrt(pseudopods) * mouth,
    darts: g[G.extrusomes] >= WEAPON_THRESHOLD ? g[G.extrusomes] : 0,
    // Toxicysts fire on long threads: reach is a few body widths, more with a stronger gene.
    dartRange: radius * 2 + 25 + 60 * g[G.extrusomes],
    dartParalysis: 1 + 3 * g[G.extrusomes],
    toxin: g[G.toxin] >= WEAPON_THRESHOLD ? g[G.toxin] : 0,
    spineRadii,
    bodyJoints,
    spineSpacing,
    aspect: 1 + ((bodyJoints - 4) / 6) * 0.75,
    headRadius,
    flagellaCount,
    ciliaDensity,
    limbPairs,
    legPairs,
    armPairs,
    limbLength,
    limbWidth: radius * lerp(0.24, 0.52, limbGirth),
    posture,
    // Hooves always stand on the tip; otherwise toe-walking is its own gene (apes and bears walk flat).
    digitigrade: legPairs > 0 && (g[G.heelRaise] > 0.5 || foot === "hoof"),
    digitCount,
    foot,
    uprightness,
    armLength: limbLength * lerp(0.55, 1.3, g[G.armLength]),
    hornCount,
    hornLength: headRadius * lerp(0.6, 1.8, horns),
    armour,
    spines,
    spineFrom,
    spineTo,
    spineCover,
    spineCount: spines >= SPINE_VISIBLE ? Math.max(1, Math.round((4 + spines * 14) * lerp(0.3, 1, spineCover))) : 0,
    flagellaAt,
    eyeSpread,
    fieldOfView,
    mouth,
    jet,
    jetBurst: jet > 0 ? (28 + 40 * jet) / Math.sqrt(mass) : 0,
    diet: g[G.diet],
    // Raised eyes see further, and so do eyes set forward.
    senseRadius: radius * lerp(3, 14, senses) * (1 + 0.35 * uprightness) * (eyeCount > 0 ? rangeScale : 1),
    eyeCount,
    eyeSize: lerp(0.16, 0.38, senses),
    hue,
    // Armour (hide, shell) reads as duller.
    saturation: lerp(0.08, 0.8, g[G.saturation]) * lerp(1, 0.6, armour),
    lightness: lerp(0.14, 0.72, g[G.lightness]),
    pattern: patternGene < 0.34 ? "none" : patternGene < 0.67 ? "stripes" : "spots",
    patternScale: g[G.patternScale],
    patternHue: (hue + (g[G.patternHue] - 0.5) * 220 + 360) % 360,
    swimThrust,
    walkThrust,
    maxSwimSpeed,
    maxWalkSpeed,
    turnRate,
    metabolism,
    adhesion: g[G.adhesion],
    landAdapt,
    sociality: g[G.sociality],
    intellect,
    neuralLink: g[G.neuralLink],
    sessility: g[G.sessility],
    differentiation: g[G.differentiation],
    photo,
    sunShield,
  };
}
