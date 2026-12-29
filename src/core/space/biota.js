// @ts-check
// Living things between the worlds: which animals and plants a living world has, and how those brought to
// another world fare there. A species does well where the warmth suits it and there is something to eat, so a
// transplant takes, starves or freezes by its own genes and the world's climate, never by a script (pillar
// 3); one that hangs on slowly bends to its new home, because only those it suits leave young. A line founded
// by a few individuals carries little variation and spreads slowly. Pure.

import { G } from "../genome.js";
import { Rng } from "../rng.js";
import { develop } from "../stages/creature-agents.js";
import { randomFounder } from "../stages/creature-founders.js";
import { nameOf } from "./names.js";
import { nativeClimate, temperatureOf } from "./terraform.js";

/** @typedef {import("./system.js").Planet} Planet */
/** @typedef {import("./terraform.js").Climate} Climate */
/** @typedef {"plant" | "grazer" | "hunter"} Role what it eats: light, plants, or animals */

/**
 * @typedef {object} Species
 * @property {string} id unique in the galaxy: its world's seed and its place there
 * @property {string} name
 * @property {Role} role
 * @property {number} length world units, nose to tail (a plant's height)
 * @property {number} ideal kelvin it lives best at
 * @property {number} width kelvin either side it still manages
 * @property {number} star the world it evolved on
 * @property {number} world
 * @property {import("../genome.js").Genome | null} genome null for plants
 * @property {import("../anatomy/genes.js").AnatomyGenes | null} anatomy
 */

/**
 * A species living on a world.
 * @typedef {object} Line
 * @property {Species} species
 * @property {number} pop 0..1 how full of it the world is
 * @property {number} ideal kelvin it does best at now: it bends towards its world over generations
 * @property {number} founders individuals brought in, 0 for a native line
 * @property {boolean} [thanked] whether those who hold the world have marked that it took
 * @property {number} [by] the people that brought it (ties.js), the player if left out
 */

/** What is needed to tell how a species would fare somewhere, without growing its body. @typedef {Pick<Species, "id" | "role" | "ideal" | "width" | "star" | "world">} Sketch */
/** @typedef {Sketch & { genome: import("../genome.js").Genome | null, anatomy: import("../anatomy/genes.js").AnatomyGenes | null, tall: number }} Drawn */

/** Animals a living world is known for, and how many bodies may be drawn to find them. */
const HERBIVORES = 3;
const HUNTERS = 2;
const DRAWS = 24;
const PLANTS = 3;

/** @type {Map<string, Species[]>} */
const known = new Map();
const KNOWN_MOST = 48;

/**
 * The species of a world as they are drawn from its seed, before their bodies are grown.
 * @param {number} star
 * @param {Planet} p
 * @returns {Drawn[]}
 */
function drawSpecies(star, p) {
  const c = nativeClimate(p);
  /** @type {Drawn[]} */
  const out = [];
  const rng = new Rng(p.seed).fork("fauna");
  const kelvin = temperatureOf(p, c);
  if (c.life > 0) {
    // Lichens and scrub on the hard worlds, whole floras on the living ones.
    for (let k = 0; k < (p.life ? PLANTS : 1); k++) {
      const r = rng.fork(`plant${k}`);
      out.push({ id: `${p.seed}/plant${k}`, role: "plant", tall: [3, 8, 18][k] * r.range(0.8, 1.25), ideal: kelvin + r.range(-8, 8), width: r.range(26, 44), star, world: p.index, genome: null, anatomy: null });
    }
  }
  if (p.life) {
    /** @type {Drawn[]} */
    const grazers = [];
    /** @type {Drawn[]} */
    const hunters = [];
    for (let k = 0; k < DRAWS && (grazers.length < HERBIVORES || hunters.length < HUNTERS); k++) {
      const r = rng.fork(`animal${k}`);
      const { genome, anatomy } = randomFounder(r);
      const role = genome[G.diet] >= 0.5 ? "hunter" : "grazer";
      const into = role === "hunter" ? hunters : grazers;
      if (into.length >= (role === "hunter" ? HUNTERS : HERBIVORES)) continue;
      into.push({ id: `${p.seed}/animal${k}`, role, tall: 0, ideal: kelvin + r.range(-6, 6), width: r.range(16, 34), star, world: p.index, genome, anatomy });
    }
    out.push(...grazers, ...hunters);
  }
  return out;
}

/** @type {Map<string, readonly Sketch[]>} */
const sketched = new Map();
const SKETCHED_MOST = 600;

/** The species of a world as far as it takes to say how they would fare elsewhere: many times quicker than `speciesOf`, for looking over many worlds. @param {number} star @param {Planet} p @returns {readonly Sketch[]} */
export function sketchOf(star, p) {
  const hit = sketched.get(p.seed);
  if (hit) return hit;
  const out = drawSpecies(star, p).map(({ id, role, ideal, width, world }) => ({ id, role, ideal, width, star, world }));
  sketched.set(p.seed, out);
  if (sketched.size > SKETCHED_MOST) sketched.delete(/** @type {string} */ (sketched.keys().next().value));
  return out;
}

/**
 * The species of a world, plants first, then plant eaters, then hunters (empty on a dead one). Deterministic
 * from the world's own seed; an animal's part in the food web is read off its genes and mouth.
 * @param {number} star
 * @param {Planet} p
 * @returns {Species[]}
 */
export function speciesOf(star, p) {
  const hit = known.get(p.seed);
  if (hit) return hit;
  const out = drawSpecies(star, p).map(({ tall, ...s }) => {
    const b = s.anatomy ? develop(s.anatomy).anatomy.bounds : null;
    // Named as they were drawn: "animal3" is the third drawn, kept or not.
    const [, kind, k] = /** @type {RegExpExecArray} */ (/\/(plant|animal)(\d+)$/.exec(s.id));
    return { ...s, name: nameOf(p.seed, `${kind}-${k}`), length: b ? Math.max(0.3, b.max[0] - b.min[0]) : tall };
  });
  known.set(p.seed, out);
  if (known.size > KNOWN_MOST) known.delete(/** @type {string} */ (known.keys().next().value));
  return out;
}

/** The lines a world has before anyone touches it. @param {number} star @param {Planet} p @returns {Line[]} */
export function nativeLines(star, p) {
  const c = nativeClimate(p);
  const share = { plant: c.life / (p.life ? PLANTS : 1), grazer: 0.3, hunter: 0.2 };
  return speciesOf(star, p).map((species) => ({ species, pop: share[species.role], ideal: species.ideal, founders: 0 }));
}

/**
 * How well a climate suits a line, 0..1.
 * @param {{ species: Pick<Species, "role" | "width">, ideal: number }} l
 * @param {number} kelvin
 * @param {Climate} c
 */
export function suits(l, kelvin, c) {
  const d = (kelvin - l.ideal) / l.species.width;
  const breath = l.species.role === "plant" ? c.air / 0.2 : (c.air - 0.15) / 0.35;
  const drink = c.water / (l.species.role === "plant" ? 0.1 : 0.06);
  return Math.exp(-0.5 * d * d) * Math.max(0, Math.min(1, breath)) * Math.max(0, Math.min(1, drink));
}

/** How fast each kind fills an empty world, a second at its best. */
const GROWS = Object.freeze({ plant: 0.09, grazer: 0.07, hunter: 0.055 });
/** Less than this and a line is gone. */
const GONE = 0.012;
/** Share of the gap to its world's warmth a line closes in a second, when selection has something to work on. */
const BENDS = 1 / 700;
/** What merely staying alive takes. */
const TOLL = 0.06;
/** What there is to live on: ground and light, then plants, then prey. @param {Role} role @param {Record<Role, number>} total */
const roomFor = (role, total) => (role === "plant" ? 1 : role === "grazer" ? Math.min(1, total.plant * 1.3) : Math.min(0.8, total.grazer * 0.8));
/** Individuals that carry most of a species' variation. */
const VARIED = 6;

/**
 * How lines share out their world for a while. Changes them in place and drops the dead.
 * @param {Line[]} lines
 * @param {number} kelvin
 * @param {Climate} c
 * @param {number} dt seconds
 * @returns {Line[]} those that died out
 */
export function live(lines, kelvin, c, dt) {
  const total = { plant: 0, grazer: 0, hunter: 0 };
  for (const l of lines) total[l.species.role] += l.pop;
  /** @type {Line[]} */
  const lost = [];
  for (let k = lines.length - 1; k >= 0; k--) {
    const l = lines[k];
    const role = l.species.role;
    const fit = suits(l, kelvin, c);
    const room = roomFor(role, total);
    const variety = l.founders ? 0.35 + 0.65 * Math.min(1, l.founders / VARIED) : 1;
    const crowd = total[role];
    // Below what the ground feeds it grows; above, or where the climate is wrong, it dwindles.
    const rate = GROWS[role] * (fit * room - crowd * (0.55 + 0.45 * fit) - TOLL) * (fit * room > crowd ? variety : 1);
    l.pop = Math.min(1, l.pop + l.pop * rate * dt * 2.2);
    if (fit > 0.02) l.ideal += (kelvin - l.ideal) * BENDS * variety * dt;
    if (l.pop < GONE) lost.push(...lines.splice(k, 1));
  }
  return lost;
}

/** A link of the food web counts once this much of it lives. */
export const LINK = Object.freeze({ plant: 0.22, grazer: 0.14, hunter: 0.08 });

/** What a handful grows to before it can be said to have taken hold, times what it was. */
const TAKEN = 1.2;
/** Whether a line somebody brought has taken hold: it does its part in the food web, and there are more of it than were let go. @param {Line} l */
export const tookHold = (l) => l.founders > 0 && l.pop >= Math.max(LINK[l.species.role], TAKEN * founding(l.species.role, Math.min(4, l.founders)));

/**
 * How many links of the food web hold, 0 to 3: plants, those that eat them, those that eat those. Each keeps
 * the one before in balance, so a hunter without prey, or grazers without plants, holds nothing.
 * @param {readonly Line[]} lines
 */
export function links(lines) {
  let n = 0;
  for (const role of /** @type {const} */ (["plant", "grazer", "hunter"])) {
    let sum = 0;
    for (const l of lines) if (l.species.role === role) sum += l.pop;
    if (sum < LINK[role]) break;
    n++;
  }
  return n;
}

/**
 * How full of a species a world would get, 0..1, if some were brought there now: what `live` would settle to.
 * @param {Pick<Species, "role" | "width" | "ideal">} species
 * @param {readonly Line[]} lines those there already
 * @param {number} kelvin
 * @param {Climate} c
 */
export function wouldFill(species, lines, kelvin, c) {
  const total = { plant: 0, grazer: 0, hunter: 0 };
  for (const l of lines) total[l.species.role] += l.pop;
  const fit = suits({ species, ideal: species.ideal }, kelvin, c);
  return Math.max(0, (fit * roomFor(species.role, total) - TOLL) / (0.55 + 0.45 * fit));
}

/** What so many individuals let go together are of a full world. @param {Role} role @param {number} n */
export const founding = (role, n) => n * (role === "plant" ? 0.06 : 0.035);

/** Living cover of the ground, 0..1. @param {readonly Line[]} lines */
export function coverOf(lines) {
  let sum = 0;
  for (const l of lines) if (l.species.role === "plant") sum += l.pop;
  return Math.min(1, sum);
}
