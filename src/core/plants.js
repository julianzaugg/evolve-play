// @ts-check
// Plants as genomes: what each gene does and what it costs, how well a plant does in a climate, and how one
// ancestral plant radiates into a world's species by mutation and selection. Nothing here says which plants
// belong in which biome: a mix is whatever does best there (see flora.js for where each plant stands).
// Pure and deterministic.

import { Rng } from "./rng.js";

/**
 * @typedef {object} PlantGene
 * @property {string} key
 * @property {string} label
 * @property {string} cost what it trades off against; a look gene costs nothing and does nothing
 * @property {boolean} [look]
 */

/** @type {readonly PlantGene[]} */
export const PLANT_GENES = Object.freeze([
  { key: "stature", label: "Height", cost: "reaches the light and leaves grazers below; needs wood to stand, water lifted to its top and a long season to pay for both" },
  { key: "wood", label: "Wood", cost: "holds a tall plant up and is poor eating; slow to grow and dear to keep" },
  { key: "leafArea", label: "Leaf area", cost: "catches light; loses water, the more so in heat" },
  { key: "leafSize", label: "Leaf size", cost: "broad blades gather the dim light under other plants; they lose water faster and frost ruins them" },
  { key: "storage", label: "Water storage", cost: "carries a plant through drought; takes the place of leaves, and freezes" },
  { key: "roots", label: "Root depth", cost: "finds water in dry ground; growth spent out of the light" },
  { key: "thorns", label: "Thorns", cost: "keep mouths off; growth spent on spikes" },
  { key: "toxin", label: "Toxin", cost: "poisons what eats it; costs upkeep in every leaf" },
  { key: "seedSize", label: "Seed size", cost: "a big seed gets a start in deep shade; few are made and they do not travel" },
  { key: "warmth", label: "Warmth it likes", cost: "does best in one band of temperature and worse either side" },
  { key: "hardiness", label: "Hardiness", cost: "widens that band and survives frost; slows growth everywhere" },
  { key: "crown", label: "Crown (spire to spread)", cost: "a spire catches a low sun and sheds snow; a spread crown catches a high one" },
  { key: "branching", label: "Branching", cost: "look only", look: true },
  { key: "droop", label: "Droop", cost: "look only", look: true },
  { key: "curl", label: "Curl", cost: "look only", look: true },
  { key: "hue", label: "Leaf hue", cost: "look only", look: true },
  { key: "shade", label: "Leaf shade (dark to pale)", cost: "a dark leaf takes in all of a dim red star's light and scorches under a blue one's; a pale leaf sheds the fierce light and starves in the dim. Under a sun like ours either will do" },
  { key: "bloom", label: "Bloom", cost: "look only", look: true },
  { key: "bloomHue", label: "Bloom hue", cost: "look only", look: true },
  { key: "bark", label: "Bark", cost: "look only", look: true },
]);

/** Gene index by key, e.g. `PG.stature`. */
export const PG = /** @type {Readonly<Record<string, number>>} */ (Object.freeze(Object.fromEntries(PLANT_GENES.map((g, i) => [g.key, i]))));

/** The layers a plant can stand in, tallest first. */
export const STRATA = /** @type {const} */ (["canopy", "shrub", "ground"]);
/** Heights that divide them, world units. */
export const CANOPY_FROM = 5;
export const SHRUB_FROM = 1.2;

/** @param {number} v */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * What a genome amounts to, in world units and shares.
 * @typedef {object} PlantTraits
 * @property {number} height full-grown, world units
 * @property {number} spread radius of its crown
 * @property {0 | 1 | 2} stratum index into STRATA
 * @property {number} edible food in a full-grown plant, in units of a square world unit of fresh leaf: what a
 *   grazer would get from all of it, wood left standing
 * @property {number} reach height above the ground its food starts at; a grazer has to reach that high
 * @property {number} thorns 0..1 how much it hurts to bite
 * @property {number} toxin 0..1 how poisonous its leaves are
 * @property {number} cover 0..1 how well it hides something standing in it
 * @property {number} water 0..1 water it stores: worth drinking from in a desert
 */

/** Times taller the tallest gene stands than the lowest. */
const TALLEST = 64;
/** Height in world units for the stature gene. @param {number} g */
export const heightOfGene = (g) => 0.3 * Math.pow(TALLEST, g);

/**
 * @param {ArrayLike<number>} g genome
 * @returns {PlantTraits}
 */
export function plantTraits(g) {
  const height = heightOfGene(g[PG.stature]);
  const stratum = height >= CANOPY_FROM ? 0 : height >= SHRUB_FROM ? 1 : 2;
  const spread = height * (0.16 + 0.3 * g[PG.crown]) * (0.75 + 0.5 * g[PG.leafArea]) * (1 - 0.45 * g[PG.storage]) + 0.12;
  const leaf = g[PG.leafArea] * spread * spread * Math.PI * (0.6 + 0.4 * (1 - g[PG.crown])) * (1 + 0.6 * g[PG.storage]);
  return {
    height,
    spread,
    stratum: /** @type {0 | 1 | 2} */ (stratum),
    edible: leaf * (1 - 0.35 * g[PG.wood]),
    reach: stratum === 0 ? height * (0.12 + 0.35 * g[PG.crown]) : 0,
    thorns: g[PG.thorns],
    toxin: g[PG.toxin],
    cover: stratum === 0 ? 0.25 : clamp01(g[PG.leafArea] * 0.8 + 0.2) * smoothstep(0.4, 2, height),
    water: g[PG.storage],
  };
}

/**
 * A place, as a plant feels it.
 * @typedef {object} Habitat
 * @property {number} temperature 0..1
 * @property {number} moisture 0..1
 * @property {number} shade 0 open sky .. 1 under a closed canopy
 * @property {number} [light] the star's light, -1 dim and red .. 0 like our sun's (the default) .. 1 fierce and blue
 */

/**
 * How well a plant does in a place: what it makes from light, water and warmth, less what its body costs and
 * what is eaten from it. Below 0 it cannot live there. The one rule every plant is judged by.
 * @param {ArrayLike<number>} g
 * @param {Habitat} at
 */
export function vigour(g, { temperature: t, moisture: m, shade, light: star = 0 }) {
  const tall = g[PG.stature];
  const wood = g[PG.wood];
  const leaf = g[PG.leafArea];
  const blade = g[PG.leafSize];
  const store = g[PG.storage];
  const cold = 1 - smoothstep(0.1, 0.42, t);
  const dry = 1 - m;

  // Light: a plant that out-tops the canopy is out of its shade.
  const light = 1 - shade * (1 - smoothstep(0.62, 0.8, tall)) * (0.92 - 0.3 * blade);
  // A low sun lights a spire's side, a high one the top of a spread crown.
  const aim = 1 - 0.22 * Math.abs(g[PG.crown] - smoothstep(0.2, 0.75, t)) * smoothstep(0.35, 0.7, tall);
  // Where growing is good, neighbours race each other up, and whoever is left low loses out.
  const crowd = smoothstep(0.2, 0.75, m) * smoothstep(0.12, 0.6, t);
  const race = 1 - 0.85 * crowd * Math.exp(-2.3 * tall);
  const caught = (1 - Math.exp(-3 * leaf * light)) * aim * race * (1 - 0.3 * store);

  // Water: leaves lose it in the heat; roots and stores make up for dry ground.
  // A plant that stores water keeps its pores shut by day, and one that lifts it high pays for every step.
  const lost = leaf * (0.3 + 1.15 * t) * (0.5 + 0.6 * blade) * (1 - 0.3 * shade) * (1 - 0.6 * store) + tall * tall * (0.35 + 0.45 * t);
  const found = m * 1.15 + dry * (0.2 * g[PG.roots] + 0.3 * store);
  const watered = clamp01(1 - 1.7 * Math.max(0, lost - found));

  // Warmth: a band about what it likes; frost on top for tender plants.
  const band = 0.13 + 0.17 * g[PG.hardiness];
  const warm = Math.exp(-(((t - g[PG.warmth]) / band) ** 2));
  const frost = cold * (0.3 * blade + 0.75 * store + 0.18 * (1 - g[PG.hardiness]));

  // Leaves suited to the star: near black under a red dwarf, pale under a blue giant.
  const suited = 1 - 0.45 * Math.abs(star) * (g[PG.shade] - (star < 0 ? 0 : 1)) ** 2;

  const made = caught * suited * watered * warm * (0.2 + 0.9 * smoothstep(0.08, 0.6, t));

  // Its body's upkeep. Standing taller than its wood can hold costs more and more.
  const flop = Math.max(0, tall - 0.32 - 0.75 * wood);
  let spent = 0.03 + 0.07 * tall * tall + 0.06 * wood * (0.4 + tall) + 0.16 * cold * tall * tall + 0.05 * leaf + 1.6 * flop * flop;
  spent += 0.055 * g[PG.roots] + 0.05 * g[PG.thorns] + 0.06 * g[PG.toxin] + 0.06 * g[PG.hardiness] + 0.04 * store;

  // Grazers gather where plants grow fast, and take the leaves they can reach. Low soft plants grow back.
  const grazers = 0.05 + 0.16 * m * smoothstep(0.15, 0.6, t) + 0.08 * dry;
  const inReach = 1 - 0.75 * smoothstep(0.5, 0.8, tall);
  const guard = 1 - (1 - 0.75 * g[PG.thorns]) * (1 - 0.8 * g[PG.toxin]);
  const regrows = 1 - 0.55 * (1 - smoothstep(0.1, 0.4, tall)) * (1 - wood);
  const eaten = grazers * inReach * (1 - guard) * regrows * (0.4 + 0.6 * leaf + 0.5 * store);

  // Seeds: big ones get up through shade, many small ones find open ground.
  const seeds = 0.09 * (1 - Math.abs(g[PG.seedSize] - (0.2 + 0.65 * shade)));
  return made + seeds - spent - eaten - frost * 0.35;
}

/** Fraction of genes a daughter lineage changes in one step of the radiation, and by how much. */
const MUTATION_RATE = 0.3;
const MUTATION_SIZE = 0.09;
/** Steps each lineage is given to fit its new home. */
const STEPS = 220;

/**
 * @typedef {object} PlantSpecies
 * @property {number} id its place in the world's list of species
 * @property {Float32Array} genome
 * @property {PlantTraits} traits
 * @property {Habitat} origin the climate its line fitted itself to
 * @property {string} lineage its way of being a plant, inherited unchanged (see plant-form.js)
 */

/** How far a line's looks may stray from its founder's in a lineage other than home's: a world's plants look like
 * each other's kin, and unlike another world's. */
const KINSHIP = 0.2;
/** Share of lines that descend from a world's second lineage, where it has one. */
const SECOND = 0.35;

/**
 * A world's plants: one ancestor, whose descendants spread to each climate the world has and to each height
 * there is a living at, changing a little at a time and keeping what does better. Lines that cannot make a
 * living die out, so a desert may be left without trees and an icy world without anything at all.
 * @param {string} seed
 * @param {{ temperature: number, moisture: number }[]} climates the climates found on its land
 * @param {number} [light] its star's light (see `Habitat`)
 * @param {readonly string[]} [lineages] the ways of being a plant its first plants hit upon, commonest first
 * @returns {PlantSpecies[]}
 */
export function radiate(seed, climates, light = 0, lineages = ["leaf"]) {
  const root = new Rng(seed).fork("plants");
  const n = PLANT_GENES.length;
  // The ancestor: a small, soft, leafy herb, with this world's own looks.
  const ancestor = new Float32Array(n);
  {
    const rng = root.fork("ancestor");
    for (let i = 0; i < n; i++) {
      // Its looks are anything; so is its leaves' shade, which matters only under another kind of star.
      const v = rng.next();
      ancestor[i] = PLANT_GENES[i].look || i === PG.shade ? v : 0.3 + 0.2 * v;
    }
    ancestor[PG.stature] = 0.25;
    ancestor[PG.wood] = 0.1;
    ancestor[PG.leafArea] = 0.5;
    ancestor[PG.thorns] = ancestor[PG.toxin] = ancestor[PG.storage] = 0.05;
  }
  // Another lineage's founder: the same small herb by its working genes, with looks of its own.
  const founders = lineages.map((name, k) => {
    if (name === "leaf") return null;
    const rng = root.fork(`founder-${k}-${name}`);
    return Float32Array.from(ancestor, (v, i) => (PLANT_GENES[i].look ? rng.range(0.12, 0.88) : v));
  });
  /** @type {PlantSpecies[]} */
  const species = [];
  for (const [c, climate] of climates.entries()) {
    // Two trees, two shrubs and two low plants try each climate.
    for (let line = 0; line < 6; line++) {
      const stratum = line >> 1;
      const rng = root.fork(`line-${c}-${line}`);
      // Trees live in the light; what stands beneath them, in as much shade as such a climate's trees cast.
      const shade = stratum === 0 ? 0.25 : line & 1 ? 0.7 * smoothstep(0.3, 0.6, climate.moisture) : 0.1;
      const home = { ...climate, shade, light };
      const [lo, hi] = stratum === 0 ? [CANOPY_FROM * 1.05, 19] : stratum === 1 ? [SHRUB_FROM * 1.05, CANOPY_FROM * 0.9] : [0.32, SHRUB_FROM * 0.9];
      const kin = lineages.length > 1 && root.fork(`lineage-${c}-${line}`).chance(SECOND) ? 1 : 0;
      const founder = founders[kin];
      const genome = (founder ?? ancestor).slice();
      genome[PG.warmth] = climate.temperature;
      if (stratum < 2) genome[PG.wood] = 0.6;
      const low = Math.log(lo / 0.3) / Math.log(TALLEST);
      const high = Math.log(hi / 0.3) / Math.log(TALLEST);
      genome[PG.stature] = low + (high - low) * rng.next();
      let best = vigour(genome, home);
      const child = new Float32Array(n);
      for (let step = 0; step < STEPS; step++) {
        for (let i = 0; i < n; i++) {
          let v = genome[i];
          if (rng.next() < MUTATION_RATE) v += rng.normal() * MUTATION_SIZE;
          child[i] = clamp01(founder && PLANT_GENES[i].look ? Math.max(founder[i] - KINSHIP, Math.min(founder[i] + KINSHIP, v)) : v);
        }
        child[PG.stature] = Math.max(low, Math.min(high, child[PG.stature]));
        const fit = vigour(child, home);
        // Better, or as good and merely different: looks and other neutral genes drift.
        if (fit >= best - 0.0015) {
          genome.set(child);
          best = Math.max(best - 0.0015, fit);
        }
      }
      if (best <= LIVING) continue;
      species.push({ id: species.length, genome, traits: plantTraits(genome), origin: home, lineage: lineages[kin] });
    }
  }
  return species;
}

/** Vigour below which a plant does not hold its ground against the weather. */
export const LIVING = 0.06;
/** Moisture at which each layer's first plants stand alone, and at which it can close over the ground. */
const SPACED = [
  [0.2, 0.72],
  [0.12, 0.7],
  [0.05, 0.48],
];
/** How sharply doing better turns into standing in greater numbers. */
const CONTEST = 34;

/**
 * Which plants a place holds, layer by layer: within a layer the species that do best there crowd out the
 * rest, and how much of the ground a layer covers follows how well its best do. The trees' shade then falls
 * on what grows beneath them.
 * @typedef {object} Community
 * @property {number[]} cover 0..1 per stratum: how much of the ground that layer covers
 * @property {{ species: number, share: number }[][]} mix per stratum, commonest first; shares sum to 1
 */

/**
 * @param {readonly PlantSpecies[]} species
 * @param {{ temperature: number, moisture: number, light?: number }} climate
 * @returns {Community}
 */
export function communityOf(species, climate) {
  const at = { ...climate, shade: 0.25 };
  /** @type {Community} */
  const out = { cover: [0, 0, 0], mix: [[], [], []] };
  for (let s = 0; s < 3; s++) {
    if (s > 0) at.shade = Math.max(at.shade * 0.4, out.cover[0] * 0.75);
    let best = -Infinity;
    /** @type {[number, number][]} */
    const found = [];
    for (const p of species) {
      if (p.traits.stratum !== s) continue;
      const v = vigour(p.genome, at);
      if (v <= LIVING) continue;
      found.push([p.id, v]);
      if (v > best) best = v;
    }
    if (!found.length) continue;
    let sum = 0;
    const shares = found.map(([id, v]) => {
      const w = Math.exp((v - best) * CONTEST);
      sum += w;
      return { species: id, share: w };
    });
    for (const x of shares) x.share /= sum;
    out.mix[s] = shares.filter((x) => x.share > 0.015).sort((a, b) => b.share - a.share || a.species - b.species);
    const kept = out.mix[s].reduce((a, x) => a + x.share, 0);
    for (const x of out.mix[s]) x.share /= kept;
    // Doing well covers the ground; in dry country each plant needs the water of more ground than it stands
    // on, so they grow apart, the bigger the further. Those that store it can live closer.
    let stored = 0;
    for (const x of out.mix[s]) stored += x.share * species[x.species].genome[PG.storage];
    const watered = smoothstep(SPACED[s][0], SPACED[s][1], climate.moisture + 0.16 * stored);
    out.cover[s] = smoothstep(LIVING, 0.36, best) * watered;
  }
  return out;
}
