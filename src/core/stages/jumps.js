// @ts-check
// Play-test jumps: build any stage ready to play, from a plain description (a `JumpSpec`), so a tester can
// start at any size tier, tissue included, in any water, without first playing the minutes it takes to get there.
// Every stage registers itself in `STAGE_JUMPS` with the parameters it takes; the UI draws them from this
// data alone, so a new stage adds an entry and a builder. A jump never changes the simulation's rules: it
// builds the pool as the game would, then gives the player's line the genes and body asked for.

import { G } from "../genome.js";
import { layoutFromGenome } from "../cell-layout.js";
import { CURRENT, CellStage, POOL_START, SIZE_TIERS } from "./cell.js";
import { MAX_RADIUS, radiusOf } from "../phenotype.js";
import { TISSUE_TIER, tierOf } from "./growth.js";
import { SPACE_SCENES } from "./space-scenes.js";
import { ORGAN_DIFF, TISSUE_ADHESION, TISSUE_DIFF } from "../tissue.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("./cell.js").CellEnvironment} CellEnvironment */

/**
 * One parameter a stage takes, described as data so the UI can draw it.
 * `when` shows it only while other parameters hold the given values.
 * @typedef {object} ParamSpec
 * @property {string} key
 * @property {string} label
 * @property {"number" | "select" | "bool" | "text" | "genes"} kind
 * @property {number | string | boolean | Record<string, number>} default
 * @property {number} [min]
 * @property {number} [max]
 * @property {number} [step]
 * @property {string} [unit]
 * @property {readonly { value: string, label: string }[]} [options]
 * @property {string} [hint]
 * @property {string} [placeholder] for text
 * @property {Record<string, readonly (string | number | boolean)[]>} [when]
 */

/**
 * @typedef {object} StageJump
 * @property {string} key
 * @property {string} label
 * @property {string} hint
 * @property {boolean} built whether the stage can be played yet
 * @property {readonly ParamSpec[]} params
 */

/**
 * Everything a jump needs, as plain values: the stage's key and its parameters by key.
 * @typedef {{ stage: string } & Record<string, number | string | boolean | Record<string, number>>} JumpSpec
 */

/** Water temperature in °C from the planet's 0..1 scale, and back (see `celsius` in world.js). */
export const tempFromCelsius = (/** @type {number} */ c) => (c + 12) / 42;

/**
 * Starting genes for the player's line, each a few genes set on top of the pool's usual starting cell.
 * @type {readonly { key: string, label: string, genes: { readonly [key: string]: number | undefined } }[]}
 */
export const PLAYER_PRESETS = Object.freeze([
  { key: "start", label: "The usual start", genes: {} },
  { key: "driller", label: "Reef driller", genes: { diet: 0.1, horns: 0.55, spines: 0.45, cilia: 0.4 } },
  { key: "ember", label: "Vent dweller", genes: { diet: 0.1, membrane: 0.75, jet: 0.45, cilia: 0.4 } },
  { key: "seizer", label: "Seizing hunter, with every organ", genes: { diet: 0.85, headSize: 0.65, flagella: 0.6, senses: 0.55, eyes: 0.5, grasp: 0.8, limbGirth: 0.85, intellect: 0.6, differentiation: 0.4 } },
  { key: "grazer", label: "Grazer", genes: { diet: 0.08, cilia: 0.6, pseudopods: 0.55 } },
  { key: "hunter", label: "Hunter", genes: { diet: 0.85, size: 0.6, headSize: 0.7, flagella: 0.7, senses: 0.6, eyes: 0.5 } },
  { key: "photo", label: "Photosynthesiser", genes: { diet: 0.05, chlorophyll: 0.7, carotenoid: 0.45 } },
  { key: "swimmer", label: "Fast swimmer", genes: { flagella: 0.85, cilia: 0.5, size: 0.38 } },
  { key: "creature", label: "Ready for the Creature stage", genes: { size: 0.52, adhesion: 0.62, differentiation: 0.4, senses: 0.5, eyes: 0.45, flagella: 0.6 } },
]);

const SITES = Object.freeze([
  { value: "warm", label: "Warm soup" },
  { value: "temperate", label: "Temperate shallows" },
  { value: "cold", label: "Cold shallows" },
  { value: "custom", label: "Custom water" },
]);

const AUTO = { value: "auto", label: "As the seed makes" };
const counts = (/** @type {number} */ max) => [AUTO, ...Array.from({ length: max + 1 }, (_, k) => ({ value: String(k), label: String(k) }))];

/** The world and the pool: shared by every Cell-stage jump. */
const POOL_PARAMS = Object.freeze([
  { key: "seed", label: "World seed", kind: "text", default: "", hint: "Empty keeps the planet you are on", placeholder: "This planet" },
  { key: "site", label: "Where", kind: "select", default: "warm", options: SITES },
  {
    key: "sea",
    label: "Kind of planet",
    kind: "select",
    default: "home",
    options: [["home", "This planet's sea"], ["ocean", "Ocean world"], ["alien", "Alien world"], ["arid", "Arid world"], ["cold", "Cold world"], ["ice", "Ice world"], ["lava", "Lava world"]].map(([value, label]) => ({ value, label })),
    hint: "The water takes its colours from the planet's sea and ground; it is only a look",
  },
  { key: "temp", label: "Water temperature", kind: "number", default: 24, min: -5, max: 32, step: 1, unit: "°C", when: { site: ["custom"] } },
  { key: "nutrients", label: "Nutrients", kind: "number", default: 0.8, min: 0, max: 1, step: 0.05, when: { site: ["custom"] } },
  { key: "pop", label: "Population", kind: "number", default: POOL_START, min: 20, max: 500, step: 10, hint: "Cells in the pool at the start" },
  { key: "currents", label: "Currents", kind: "number", default: 1, min: 0, max: 3, step: 0.25, unit: "×", hint: "Multiple of the usual eddies and streams" },
  { key: "rocks", label: "Rock outcrops", kind: "select", default: "auto", options: counts(8) },
  { key: "vents", label: "Vents", kind: "select", default: "auto", options: counts(4) },
]).map((p) => /** @type {ParamSpec} */ (p));

/** The player's line: shared by every Cell-stage jump. */
const PLAYER_PARAMS = Object.freeze([
  { key: "preset", label: "Starting genes", kind: "select", default: "start", options: PLAYER_PRESETS.map((p) => ({ value: p.key, label: p.label })) },
  { key: "genes", label: "Gene overrides", kind: "genes", default: {}, hint: "Set any gene; the body asked for raises stickiness, size and specialisation if it needs them" },
  { key: "autopilot", label: "Autopilot", kind: "bool", default: false },
  { key: "speed", label: "Start at speed", kind: "select", default: "1", options: ["0", "1", "2", "4", "8", "16"].map((v) => ({ value: v, label: v === "0" ? "Paused" : `${v}×` })) },
]).map((p) => /** @type {ParamSpec} */ (p));

/** @type {readonly StageJump[]} */
export const STAGE_JUMPS = Object.freeze([
  {
    key: "cell",
    label: "Cell",
    hint: "One body, alone: a cell as the game begins, or grown to any size tier, tissue included",
    built: true,
    params: [
      ...POOL_PARAMS,
      {
        key: "tier",
        label: "Size tier",
        kind: "select",
        default: "Tiny",
        options: SIZE_TIERS.map((t) => ({ value: t.name, label: t.name })),
        hint: "Tissue and Body give the line the stickiness and specialisation tissue needs",
      },
      ...PLAYER_PARAMS,
    ].map((p) => /** @type {ParamSpec} */ (p)),
  },
  {
    key: "creature",
    label: "Creature",
    hint: "The way out of the pool: shape the creature a line becomes, then live as it",
    built: true,
    params: [
      { key: "seed", label: "World seed", kind: "text", default: "", hint: "Empty keeps the planet you are on", placeholder: "This planet" },
      { key: "from", label: "From", kind: "select", default: "player", options: [{ value: "player", label: "The body you are playing" }, { value: "preset", label: "Starting genes below" }] },
      { key: "preset", label: "Starting genes", kind: "select", default: "creature", options: PLAYER_PRESETS.map((p) => ({ value: p.key, label: p.label })), when: { from: ["preset"] } },
      { key: "genes", label: "Gene overrides", kind: "genes", default: {}, when: { from: ["preset"] } },
    ].map((p) => /** @type {ParamSpec} */ (p)),
  },
  { key: "tribal", label: "Tribal", hint: "Not built yet", built: false, params: [] },
  { key: "civilization", label: "Civilization", hint: "Not built yet", built: false, params: [] },
  {
    key: "space",
    label: "Space",
    // A ship to fly, the home world held, and a galaxy of worlds to change and settle (src/core/stages/space.js).
    hint: "A ship, and a galaxy of worlds to visit, change, settle and fight over",
    built: true,
    params: [
      { key: "seed", label: "World seed", kind: "text", default: "", hint: "Empty keeps the planet you are on", placeholder: "This planet" },
      {
        key: "scene",
        label: "Scene",
        kind: "select",
        default: "free",
        hint: "Ready-made situations, so there is no need to play up to them",
        options: SPACE_SCENES.map((s) => ({ value: s.key, label: s.label })),
      },
      {
        key: "view",
        label: "Start at",
        kind: "select",
        when: { scene: ["free"] },
        default: "planet",
        options: [
          { value: "planet", label: "Flying over home" },
          { value: "system", label: "The home system" },
          { value: "galaxy", label: "The galaxy" },
        ],
      },
      { key: "ships", label: "Colony ships", kind: "number", default: 3, min: 0, max: 3, step: 1 },
    ].map((p) => /** @type {ParamSpec} */ (p)),
  },
]);

/** @param {string} key */
export function jumpOf(key) {
  return STAGE_JUMPS.find((j) => j.key === key) ?? null;
}

/**
 * A complete spec for a stage: its defaults, overlaid with what was given, each value checked against its
 * parameter (numbers clamped and stepped, selects limited to their options, genes to real gene keys).
 * @param {string} stage
 * @param {Record<string, unknown>} [given]
 * @returns {JumpSpec}
 */
export function jumpSpec(stage, given = {}) {
  const jump = jumpOf(stage);
  if (!jump) throw new Error(`no stage "${stage}"`);
  /** @type {JumpSpec} */
  const spec = { stage };
  for (const p of jump.params) spec[p.key] = checked(p, given[p.key]);
  return spec;
}

/**
 * @param {ParamSpec} p
 * @param {unknown} value
 * @returns {number | string | boolean | Record<string, number>}
 */
function checked(p, value) {
  if (value === undefined || value === null) return p.kind === "genes" ? { ...(/** @type {Record<string, number>} */ (p.default)) } : p.default;
  if (p.kind === "number") {
    const v = Number(value);
    if (!Number.isFinite(v)) return p.default;
    const lo = p.min ?? -Infinity;
    const hi = p.max ?? Infinity;
    const stepped = p.step ? lo + Math.round((Math.min(hi, Math.max(lo, v)) - lo) / p.step) * p.step : v;
    // Round off the float noise stepping leaves (0.30000000000000004).
    return Math.min(hi, Math.max(lo, Math.round(stepped * 1e6) / 1e6));
  }
  if (p.kind === "bool") return value === true || value === "1" || value === "true";
  if (p.kind === "genes") {
    /** @type {Record<string, number>} */
    const out = {};
    if (typeof value === "object") {
      for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (value))) {
        const n = Number(v);
        if (k in G && Number.isFinite(n)) out[k] = Math.min(1, Math.max(0, n));
      }
    }
    return out;
  }
  const s = String(value);
  if (!p.options) return s.trim();
  return p.options.some((o) => o.value === s) ? s : p.default;
}

/**
 * A spec as URL query entries: only what differs from the stage's defaults, so links stay short.
 * Gene overrides are written `key:value,key:value`.
 * @param {JumpSpec} spec
 * @returns {[string, string][]}
 */
export function jumpToQuery(spec) {
  const jump = jumpOf(spec.stage);
  if (!jump) return [];
  /** @type {[string, string][]} */
  const out = [["jump", spec.stage]];
  for (const p of jump.params) {
    const v = spec[p.key];
    if (p.kind === "genes") {
      const entries = Object.entries(/** @type {Record<string, number>} */ (v ?? {}));
      if (entries.length) out.push([p.key, entries.map(([k, n]) => `${k}:${+n.toFixed(3)}`).join(",")]);
    } else if (p.kind === "bool") {
      if (v !== p.default) out.push([p.key, v ? "1" : "0"]);
    } else if (v !== p.default && v !== "") out.push([p.key, String(v)]);
  }
  return out;
}

/**
 * The spec a URL's query asks for, or null when it asks for no jump (or an unknown stage).
 * @param {Iterable<[string, string]>} entries
 * @returns {JumpSpec | null}
 */
export function jumpFromQuery(entries) {
  /** @type {Record<string, unknown>} */
  const given = {};
  for (const [k, v] of entries) given[k] = v;
  const stage = given.jump;
  if (typeof stage !== "string" || !jumpOf(stage)) return null;
  if (typeof given.genes === "string") {
    /** @type {Record<string, number>} */
    const genes = {};
    for (const pair of given.genes.split(",")) {
      const [k, v] = pair.split(":");
      if (k && v !== undefined) genes[k.trim()] = Number(v);
    }
    given.genes = genes;
  }
  return jumpSpec(stage, given);
}

/**
 * The size gene that grows a cell to this adult radius (`radiusOf` rises with the gene).
 * @param {number} radius
 */
function sizeForRadius(radius) {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (radiusOf(mid) < radius) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * The player's genome a spec asks for: the given starting genome, then the preset's genes, then the
 * overrides, then whatever the body asked for needs (tissue's stickiness and specialisation; a creature's
 * organs).
 * @param {Genome} start the pool's usual starting cell
 * @param {JumpSpec} spec
 * @returns {Genome}
 */
export function playerGenomeFor(start, spec) {
  const g = new Float32Array(start);
  const preset = PLAYER_PRESETS.find((p) => p.key === spec.preset) ?? PLAYER_PRESETS[0];
  for (const [k, v] of Object.entries(preset.genes)) if (v !== undefined) g[G[k]] = v;
  for (const [k, v] of Object.entries(/** @type {Record<string, number>} */ (spec.genes ?? {}))) if (k in G) g[G[k]] = v;
  // A size tier: the middle of it (as `grownSize` grows a line), and past the single-cell limit what
  // tissue needs, a little past each gate.
  const tier = spec.stage === "cell" ? SIZE_TIERS.findIndex((t) => t.name === spec.tier) : 0;
  if (tier > 0) {
    const top = tier + 1 < SIZE_TIERS.length ? SIZE_TIERS[tier + 1].from : MAX_RADIUS;
    g[G.size] = sizeForRadius(Math.sqrt(SIZE_TIERS[tier].from * top));
    if (tier >= TISSUE_TIER) {
      g[G.adhesion] = Math.max(g[G.adhesion], TISSUE_ADHESION + 0.02);
      g[G.differentiation] = Math.max(g[G.differentiation], TISSUE_DIFF + 0.02);
    }
  }
  if (spec.stage === "creature") {
    // A little past each gate, so a 32-bit genome never rounds just below it.
    g[G.adhesion] = Math.max(g[G.adhesion], TISSUE_ADHESION + 0.02);
    g[G.differentiation] = Math.max(g[G.differentiation], ORGAN_DIFF + 0.02);
  }
  return g;
}

/**
 * The environment a Cell-stage spec asks for, given the planet's site for its band (null for custom water).
 * @param {JumpSpec} spec
 * @param {CellEnvironment | null} site
 * @returns {CellEnvironment}
 */
export function environmentFor(spec, site) {
  if (spec.site !== "custom" && site) return site;
  const c = Number(spec.temp);
  return { temperature: tempFromCelsius(c), nutrients: Number(spec.nutrients), label: `Custom water, ${c}°C` };
}

/**
 * A Cell stage ready to play as a spec asks: the pool built as the game builds it, and the player's line
 * given its genes. Milestones the player's line is already past are marked passed, so arriving raises no
 * banners for them.
 * @param {JumpSpec} spec
 * @param {CellEnvironment} environment
 * @param {string} seed the stage's seed
 */
export function cellStageFor(spec, environment, seed) {
  const rocks = spec.rocks === "auto" ? true : Number(spec.rocks);
  const vents = spec.vents === "auto" ? true : Number(spec.vents);
  const stage = new CellStage({
    seed,
    environment,
    population: Number(spec.pop),
    currents: CURRENT * Number(spec.currents),
    terrain: rocks === true && vents === true ? true : { rocks, vents },
  });
  const A = stage.agents;
  const genome = playerGenomeFor(A.genome(stage.playerSlot), spec);
  // Its body as those genes lay one out, so a preset's parts are on it (a hunter's jaw, a body's organs).
  A.setGenome(stage.playerSlot, genome, layoutFromGenome(genome));
  const me = stage.playerSlot;
  // It arrives at the depth it rests at, among its own size of neighbours, not sinking from a Tiny cell's.
  A.z[me] = A.restZ[me];
  // A body grown to a tier arrives fed, so it is not starving as it lands; and a tissue body is already
  // multicellular, which is not news.
  if (A.adultRadius[me] > 8) A.energy[me] = Math.max(A.energy[me], A.reproduceAt[me] * 0.75);
  if (A.cells[me] > 1) {
    stage.goal.achieved = true;
    // And it arrives whole, not as one just born.
    A.setGrowth(me, 1);
  }
  // Nor is the tier it arrives in.
  stage.climb.tier = tierOf(SIZE_TIERS, A.adultRadius[me]);
  stage.autopilot = Boolean(spec.autopilot);
  return stage;
}
