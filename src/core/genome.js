// @ts-check
// Genome: a fixed-length vector of float genes in [0, 1].
// Genes mutate randomly; nothing here knows about fitness. Phenotype mapping lives in phenotype.js.

/** @typedef {import("./rng.js").Rng} Rng */
/** @typedef {Float32Array} Genome */

/**
 * @typedef {object} GeneDef
 * @property {string} key
 * @property {string} label
 * @property {"body" | "motion" | "limbs" | "defence" | "diet" | "senses" | "look" | "mind"} group
 * @property {number} init typical starting value for a primordial population
 * @property {string} cost what this gene trades off against
 * @property {string} [cellLabel] name in the Cell stage, where the general name does not fit a cell
 * @property {string} [cellCost] trade-off in the Cell stage's words
 * @property {boolean} [cellDormant] for a structure a single cell cannot have (limbs, horns, a brain): the gene
 *   is inherited and drifts, but a cell does not express it, so it neither costs nor does anything there
 * @property {number} [works] for a body part that mutation can knock out: the value from which it works
 * @property {PartGroup} [placement] for a placement gene: which group of parts it places on the body
 */

/** @typedef {"spines" | "flagella" | "eyes"} PartGroup */

/**
 * What a look gene does in the Cell stage: nothing yet. Microbes find each other by touch, flow and scent,
 * not colour, so colour drifts freely here; it is expected to matter once creatures have eyes to see it.
 * A cell's working pigments are their own genes (chlorophyll, carotenoid), drawn as organelles.
 */
const COSMETIC = "cosmetic in the Cell stage: microbes find each other by touch and scent, not colour, so it drifts freely; it may matter once creatures can see";

/** @type {readonly GeneDef[]} */
export const GENES = Object.freeze([
  {
    key: "size",
    label: "Size",
    group: "body",
    init: 0.25,
    cost: "metabolism scales with mass^0.75; slower to accelerate",
    cellCost: "bigger cells store more and can swallow bigger food and prey, and past what one cell can be only tissue grows bigger; they burn more energy and take longer to grow and divide",
  },
  { key: "elongation", label: "Elongation", group: "body", init: 0.3, cost: "longer bodies turn slower and cost more tissue" },
  { key: "taper", label: "Taper", group: "body", init: 0.5, cost: "shifts mass between head and tail" },
  { key: "headSize", label: "Head size", group: "body", init: 0.4, cost: "bigger head adds mass, holds bigger brain and mouth" },
  { key: "tail", label: "Tail", group: "body", init: 0.3, cost: "balance and turning vs drag" },
  { key: "flagella", label: "Flagella", group: "motion", init: 0.3, cost: "thrust in water, energy per stroke", works: 0.2 },
  { key: "cilia", label: "Cilia", group: "motion", init: 0.3, cost: "manoeuvrability, constant upkeep", works: 0.08 },
  { key: "limbs", label: "Limb pairs", group: "limbs", init: 0.0, cost: "walking thrust on land, mass and upkeep", cellDormant: true },
  { key: "limbLength", label: "Limb length", group: "limbs", init: 0.4, cost: "stride vs stability and mass", cellDormant: true },
  { key: "posture", label: "Posture (sprawl to erect)", group: "limbs", init: 0.2, cost: "erect legs stride faster; sprawling legs are steadier and turn tighter", cellDormant: true },
  { key: "heelRaise", label: "Heel stance (flat to toe-walking)", group: "limbs", init: 0.3, cost: "walking on the toes lengthens the stride; flat feet are steadier and cheaper to stand on", cellDormant: true },
  {
    key: "limbGirth",
    label: "Limb girth",
    group: "limbs",
    init: 0.4,
    cost: "carries mass and power vs tissue upkeep",
    // Muscle, wherever a body has it: bands along a tissue body's flanks, then a creature's limbs.
    cellLabel: "Muscle",
    cellCost: "in a body of many cells, from 0.50, muscle bands that swim by undulating and lunge (V); a share of the body's upkeep. One cell alone has none",
    works: 0.5,
  },
  { key: "digits", label: "Digits", group: "limbs", init: 0.5, cost: "one digit is a fast hoof with no grip; more digits grip and manipulate at an upkeep cost", cellDormant: true },
  {
    key: "grasp",
    label: "Grasping hands",
    group: "limbs",
    init: 0.0,
    cost: "front limbs become arms: manipulation and tools, but no walking thrust from them",
    // What seizes, wherever a body has it: a tissue body's tentacles, then a creature's arms and hands.
    cellLabel: "Tentacles",
    cellCost: "in a body of many cells, tentacles that seize prey (E) and hold its spikes off; upkeep and drag. One cell alone has none",
    works: 0.2,
  },
  { key: "upright", label: "Uprightness", group: "limbs", init: 0.3, cost: "rearing the torso frees the hands and raises the eyes, but slows running", cellDormant: true },
  { key: "armLength", label: "Arm length", group: "limbs", init: 0.4, cost: "reach and climbing vs mass and upkeep", cellDormant: true },
  {
    key: "membrane",
    label: "Armour",
    group: "defence",
    init: 0.2,
    cost: "damage resistance vs speed and upkeep",
    cellLabel: "Cell wall",
    cellCost: "a thicker pellicle or shell blunts bites and stops darts, but slows swimming and costs upkeep",
  },
  {
    key: "spines",
    label: "Spines",
    group: "defence",
    init: 0.1,
    cost: "hurt anything that bites, at an upkeep cost",
    cellCost: "hurt anything that bites them, and ram what they point at; upkeep grows with how much of the body they cover",
    works: 0.2,
  },
  {
    key: "horns",
    label: "Horns",
    group: "defence",
    init: 0.0,
    cost: "head weapon and display vs mass carried on the head",
    // A hard point carried on the head: a cell's drilling stylet, then a creature's horns.
    cellLabel: "Stylet",
    cellCost: "a hollow needle that drills through walls and shells and drinks what is inside, slowly; upkeep and drag",
    works: 0.2,
  },
  {
    key: "diet",
    label: "Diet (plant to meat)",
    group: "diet",
    init: 0.2,
    cost: "carnivores eat richer food that fights back",
    cellLabel: "Diet (grazer to hunter)",
    cellCost: "grazers live on algae and filtered water; hunters eat richer flesh that fights back",
  },
  {
    key: "senses",
    label: "Senses",
    group: "senses",
    init: 0.3,
    cost: "detection radius vs neural upkeep",
    cellCost: "how far the cell detects food and danger, against upkeep; eyes need a little of it",
  },
  { key: "eyes", label: "Eye count", group: "senses", init: 0.3, cost: "wider field of view vs upkeep" },
  { key: "hue", label: "Hue", group: "look", init: 0.35, cost: "camouflage depends on the local biome", cellCost: COSMETIC },
  { key: "lightness", label: "Lightness", group: "look", init: 0.5, cost: "camouflage depends on the local biome", cellCost: COSMETIC },
  { key: "saturation", label: "Saturation", group: "look", init: 0.6, cost: "vivid display vs drab camouflage", cellCost: COSMETIC },
  { key: "pattern", label: "Pattern", group: "look", init: 0.2, cost: "disruptive camouflage vs display", cellCost: COSMETIC },
  { key: "patternScale", label: "Pattern scale", group: "look", init: 0.5, cost: "cosmetic within camouflage", cellCost: COSMETIC },
  { key: "patternHue", label: "Pattern hue", group: "look", init: 0.5, cost: "cosmetic within camouflage", cellCost: COSMETIC },
  {
    key: "adhesion",
    label: "Adhesion",
    group: "mind",
    init: 0.25,
    cost: "colonial living vs independent movement",
    cellLabel: "Stickiness",
    cellCost: "from 0.40, a body's cells can hold together as tissue (with specialisation), so it can grow past one cell; costs energy and adds drag",
  },
  { key: "landAdapt", label: "Land adaptation", group: "mind", init: 0.0, cost: "air breathing vs swimming efficiency", cellDormant: true },
  { key: "sociality", label: "Sociality", group: "mind", init: 0.1, cost: "group benefits vs competition with kin", cellDormant: true },
  {
    key: "intellect",
    label: "Intellect",
    group: "mind",
    init: 0.05,
    cost: "planning vs expensive brain tissue",
    // Nerve tissue, wherever a body has it: a tissue body's brain, then a creature's brain.
    cellLabel: "Brain",
    cellCost: "in a body of many cells, a small brain that senses further and readies its weapons sooner; the dearest tissue there is. One cell alone has none",
    works: 0.2,
  },
  { key: "neuralLink", label: "Neural link", group: "mind", init: 0.0, cost: "gestalt control of other bodies vs fragility", cellDormant: true },
  { key: "sessility", label: "Sessility", group: "mind", init: 0.0, cost: "rooted safety and size vs no movement", cellDormant: true },
  // Appended so earlier gene indices stay stable.
  {
    key: "pseudopods",
    label: "Pseudopods",
    group: "motion",
    init: 0.1,
    cost: "engulf prey whole and crawl slowly; a flexible membrane costs upkeep and cannot engulf through a thick wall",
    works: 0.15,
  },
  {
    key: "extrusomes",
    label: "Stinging darts",
    group: "defence",
    init: 0.05,
    cost: "paralysing darts at short range; upkeep, and energy for every shot",
    works: 0.2,
  },
  {
    key: "toxin",
    label: "Toxin",
    group: "defence",
    init: 0.05,
    cost: "a toxic cloud when attacked, and resistance to other toxins; upkeep",
    works: 0.2,
  },
  {
    key: "jet",
    label: "Jet",
    group: "motion",
    init: 0.05,
    cost: "an escape jump from a contractile vacuole at the rear: upkeep, energy for every jump, and time to refill",
    works: 0.2,
  },
  {
    key: "spineAt",
    label: "Spine position (front to back)",
    group: "defence",
    init: 0.5,
    cost: "front spines ram what they hit and guard the head, but crowd the mouth; rear spines guard a fleeing body",
    placement: "spines",
  },
  {
    key: "spineSpread",
    label: "Spine coverage",
    group: "defence",
    init: 0.9,
    cost: "covering more of the body takes more spines: more upkeep and drag",
    placement: "spines",
  },
  {
    key: "flagellaAt",
    label: "Flagella position (rear to front)",
    group: "motion",
    init: 0,
    cost: "rear flagella push hardest; front flagella pull, turning sharply but slower, and crowd the mouth",
    placement: "flagella",
  },
  {
    key: "eyeSpread",
    label: "Eye placement (forward to sides)",
    group: "senses",
    init: 0.5,
    cost: "forward eyes see further in a narrow cone; eyes on the sides see around the body but less far",
    placement: "eyes",
  },
  {
    key: "differentiation",
    label: "Differentiation",
    group: "body",
    init: 0,
    cost: "in a multicellular body, cells that specialise give up reproducing",
    cellLabel: "Specialisation",
    cellCost:
      "from 0.15, a body's cells can share the work of one body as tissue (with stickiness), so it can grow past one cell; in tissue, more makes the body swim faster, and from 0.35 its cells become organs",
  },
  {
    key: "encystment",
    label: "Encystment",
    group: "defence",
    init: 0.3,
    cost: "unread since cysts were cut from the Cell stage (2026-12-22); kept so later genes keep their places",
    cellDormant: true,
  },
  {
    key: "chlorophyll",
    label: "Chlorophyll",
    group: "diet",
    init: 0.05,
    cost: "energy from sunlight, against upkeep and the weight of chloroplasts; worse sunburn in bright water",
    cellLabel: "Chloroplasts",
    cellCost:
      "green chloroplasts that turn light into energy, as Euglena's do: worth most in sunlit shallows and nothing in shade, against upkeep, a little speed, and more harm from the brightest light",
  },
  {
    key: "carotenoid",
    label: "Carotenoid",
    group: "defence",
    init: 0.05,
    cost: "orange pigment that shields against harsh light, against upkeep",
    cellLabel: "Sun shield",
    cellCost: "orange carotenoid droplets that shield the cell from the harm of the brightest light, against upkeep; useless in shade",
  },
]);

export const GENE_COUNT = GENES.length;

/** Gene index by key, e.g. `genome[G.size]`. */
export const G = /** @type {Readonly<Record<string, number>>} */ (
  Object.freeze(Object.fromEntries(GENES.map((g, i) => [g.key, i])))
);

/** Indices of body-part genes that mutation can knock out, or switch on from nothing. */
export const PART_GENES = Object.freeze(GENES.flatMap((g, i) => (g.works === undefined ? [] : [i])));
/** Indices of placement genes, which mutate by reach (see `placementReach`) rather than point mutation. */
export const PLACEMENT_GENES = Object.freeze(GENES.flatMap((g, i) => (g.placement ? [i] : [])));
/** Indices of genes a single cell carries but does not express (see `GeneDef.cellDormant`). */
export const CELL_DORMANT_GENES = Object.freeze(GENES.flatMap((g, i) => (g.cellDormant ? [i] : [])));

/**
 * Each group of parts that can be placed on a body: its placement genes, and the gene (and value) at
 * which the parts are present at all.
 * @type {Readonly<Record<PartGroup, { genes: readonly number[], part: number, present: number }>>}
 */
export const PART_GROUPS = Object.freeze({
  spines: { genes: [G.spineAt, G.spineSpread], part: G.spines, present: 0.12 },
  flagella: { genes: [G.flagellaAt], part: G.flagella, present: 0.2 },
  // Eyes need a little of the senses gene (see `express`).
  eyes: { genes: [G.eyeSpread], part: G.senses, present: 0.08 },
});

/** @param {number} v */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * @param {ArrayLike<number>} [values] defaults to each gene's `init`
 * @returns {Genome}
 */
export function createGenome(values) {
  const g = new Float32Array(GENE_COUNT);
  for (let i = 0; i < GENE_COUNT; i++) g[i] = clamp01(values ? values[i] : GENES[i].init);
  return g;
}

/**
 * A random genome scattered around the primordial `init` values.
 * @param {Rng} rng
 * @param {number} [spread] 0 gives the init genome, 1 gives uniform random genes
 * @returns {Genome}
 */
export function randomGenome(rng, spread = 0.25) {
  const g = new Float32Array(GENE_COUNT);
  for (let i = 0; i < GENE_COUNT; i++) {
    const uniform = rng.next();
    g[i] = clamp01(GENES[i].init + (uniform - GENES[i].init) * spread);
  }
  return g;
}

/** @param {Genome} genome @returns {Genome} */
export function cloneGenome(genome) {
  return new Float32Array(genome);
}

/**
 * @typedef {object} Theme
 * @property {string} key
 * @property {string} label what the player reads on a division card
 * @property {string} note one line on what the family of genes decides
 * @property {readonly number[]} genes
 */

/**
 * Families of genes that tend to change together. Real mutations cluster: a change in one regulatory gene
 * or developmental pathway shifts a whole suite of related traits at once. So each mutation event mostly
 * touches one family (`THEME_FOCUS` times the usual rate) and only lightly the rest (`THEME_BACKGROUND`),
 * for wild cells and the player alike; the player sees one card per family. Within a family the direction
 * is pure chance: a Tissue offer may as well lower stickiness as raise it.
 * @type {readonly Theme[]}
 */
export const THEMES = Object.freeze([
  {
    key: "feeding",
    label: "Feeding",
    note: "what it eats and how: diet, mouth, pseudopods, stylet, tentacles, chlorophyll",
    genes: Object.freeze([G.diet, G.headSize, G.pseudopods, G.chlorophyll, G.horns, G.grasp]),
  },
  {
    key: "movement",
    label: "Movement",
    note: "how it swims: flagella, cilia, the jet, muscle, body shape",
    genes: Object.freeze([G.flagella, G.cilia, G.jet, G.elongation, G.tail, G.taper, G.limbGirth]),
  },
  {
    key: "defence",
    label: "Defence",
    note: "how it survives attack: wall, spines, darts, toxin, sun shield",
    genes: Object.freeze([G.membrane, G.spines, G.extrusomes, G.toxin, G.carotenoid]),
  },
  {
    key: "tissue",
    label: "Tissue",
    note: "growing past one cell: size, stickiness, specialisation",
    genes: Object.freeze([G.size, G.adhesion, G.differentiation]),
  },
  {
    key: "senses",
    label: "Senses",
    note: "what it notices: sense range, eyes and nerves",
    genes: Object.freeze([G.senses, G.eyes, G.intellect]),
  },
]);
/** How much likelier a gene in the mutating family is to change than usual, and a gene outside it. */
export const THEME_FOCUS = 3;
export const THEME_BACKGROUND = 0.3;

/**
 * Per-gene factors on the mutation rates for one family (see `THEMES`), by family set and background rate.
 * @type {Map<readonly Theme[], Map<string, Float32Array>>}
 */
const THEME_FACTORS = new Map();

/**
 * @param {readonly Theme[]} families
 * @param {number} theme
 * @param {number} background
 */
function themeFactors(families, theme, background) {
  let cache = THEME_FACTORS.get(families);
  if (!cache) THEME_FACTORS.set(families, (cache = new Map()));
  const key = `${theme}:${background}`;
  let f = cache.get(key);
  if (!f) {
    f = new Float32Array(GENE_COUNT).fill(background);
    for (const i of families[theme].genes) f[i] = THEME_FOCUS;
    cache.set(key, f);
  }
  return f;
}

/**
 * @typedef {object} MutationOptions
 * @property {number} [theme] index into `THEMES`: the family this mutation event mostly touches; without
 *   one, every gene mutates at the plain rate
 * @property {number} [rate] chance each gene receives a small point mutation
 * @property {number} [sigma] standard deviation of point mutations
 * @property {number} [macroRate] chance each gene is redrawn uniformly (rare large jump)
 * @property {number} [knockoutRate] chance a working body part is lost outright (loss of function, the
 *   commonest kind of real mutation: there are many ways to break a part and few to build one)
 * @property {number} [gainRate] chance an absent body part switches on at a working level
 * @property {number} [background] rate factor outside the family (default `THEME_BACKGROUND`)
 * @property {readonly Theme[]} [families] the family set `theme` indexes (default `THEMES`)
 */

/**
 * Return a mutated copy; the parent is never modified. Placement genes are left alone here: they move
 * by reach at division (see `placementReach`).
 * @param {Genome} parent
 * @param {Rng} rng
 * @param {MutationOptions} [options]
 * @returns {Genome}
 */
export function mutate(parent, rng, options = {}) {
  const { theme, rate = 0.3, sigma = 0.07, macroRate = 0.01, knockoutRate = 0.01, gainRate = 0.006, background, families = THEMES } = options;
  const factor = theme === undefined ? null : themeFactors(families, theme, background ?? THEME_BACKGROUND);
  const child = new Float32Array(parent);
  for (let i = 0; i < GENE_COUNT; i++) {
    if (GENES[i].placement) continue;
    const f = factor ? factor[i] : 1;
    if (rng.chance(macroRate * f)) child[i] = rng.next();
    else if (rng.chance(Math.min(0.95, rate * f))) child[i] = clamp01(child[i] + rng.normal() * sigma);
  }
  for (const i of PART_GENES) {
    const works = /** @type {number} */ (GENES[i].works);
    const f = factor ? factor[i] : 1;
    if (child[i] >= works && rng.chance(knockoutRate * f)) child[i] = 0;
    else if (child[i] < works && rng.chance(gainRate * f)) child[i] = clamp01(works + rng.next() * 0.25);
  }
  return child;
}

/**
 * How far each placement gene may move at one division, as a half-width in gene units: usually not at
 * all, sometimes a step, rarely anywhere (a large developmental change).
 * @param {Rng} rng
 * @returns {Float32Array} indexed like the genome; zero for genes that are not placement genes
 */
export function rollReach(rng) {
  const reach = new Float32Array(GENE_COUNT);
  for (const i of PLACEMENT_GENES) {
    const roll = rng.next();
    reach[i] = roll < 0.55 ? 0 : roll < 0.95 ? 0.08 + Math.abs(rng.normal()) * 0.1 : 1;
  }
  return reach;
}

/**
 * Whether a group of parts is present on a genome.
 * @param {Genome} genome
 * @param {PartGroup} group
 */
export function hasParts(genome, group) {
  const g = PART_GROUPS[group];
  return genome[g.part] >= g.present;
}

/**
 * The range each placement gene of a daughter may take: within this division's reach of the parent's
 * value, or anywhere for a group of parts the daughter has newly gained (a new part can arise anywhere).
 * @param {Genome} parent
 * @param {Genome} daughter
 * @param {Float32Array} reach from `rollReach`
 * @returns {{ lo: Float32Array, hi: Float32Array }} indexed like the genome
 */
export function placementReach(parent, daughter, reach) {
  const lo = new Float32Array(GENE_COUNT);
  const hi = new Float32Array(GENE_COUNT);
  for (const [group, def] of Object.entries(PART_GROUPS)) {
    const fresh = !hasParts(parent, /** @type {PartGroup} */ (group)) && hasParts(daughter, /** @type {PartGroup} */ (group));
    for (const i of def.genes) {
      lo[i] = fresh ? 0 : clamp01(parent[i] - reach[i]);
      hi[i] = fresh ? 1 : clamp01(parent[i] + reach[i]);
    }
  }
  return { lo, hi };
}

/**
 * Place a wild daughter's parts by chance, anywhere within their reach. The player makes the same
 * choice deliberately in the editor.
 * @param {Genome} parent
 * @param {Genome} daughter modified in place
 * @param {Rng} rng
 */
export function placeByChance(parent, daughter, rng) {
  const { lo, hi } = placementReach(parent, daughter, rollReach(rng));
  for (const i of PLACEMENT_GENES) daughter[i] = lo[i] + rng.next() * (hi[i] - lo[i]);
}

/**
 * Uniform crossover of two parents.
 * @param {Genome} a
 * @param {Genome} b
 * @param {Rng} rng
 * @returns {Genome}
 */
export function crossover(a, b, rng) {
  const child = new Float32Array(GENE_COUNT);
  for (let i = 0; i < GENE_COUNT; i++) child[i] = rng.chance(0.5) ? a[i] : b[i];
  return child;
}

/** Hex digits per gene in `encodeGenome`, and the integer scale they write a gene's value on. */
const HEX = 4;
const SCALE = 0xffff;

/**
 * A genome as text, for links: four hex digits per gene, in gene order.
 * @param {ArrayLike<number>} genome
 */
export function encodeGenome(genome) {
  let s = "";
  for (let i = 0; i < GENE_COUNT; i++) s += Math.round(Math.min(1, Math.max(0, genome[i])) * SCALE).toString(16).padStart(HEX, "0");
  return s;
}

/**
 * The genome `encodeGenome` wrote, or null if the text is not one. A shorter text (from before genes were
 * appended) leaves the later genes at their defaults.
 * @param {string} text
 * @returns {Genome | null}
 */
export function decodeGenome(text) {
  if (!/^[0-9a-f]*$/i.test(text) || text.length % HEX !== 0 || text.length === 0 || text.length > GENE_COUNT * HEX) return null;
  const g = createGenome();
  for (let i = 0; i * HEX < text.length; i++) g[i] = parseInt(text.slice(i * HEX, (i + 1) * HEX), 16) / SCALE;
  return g;
}

/**
 * Root-mean-square difference across genes, in [0, 1].
 * @param {Genome} a
 * @param {Genome} b
 * @returns {number}
 */
export function geneticDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < GENE_COUNT; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum / GENE_COUNT);
}
