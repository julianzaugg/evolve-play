// @ts-check
// Cell stage: a microscopic, wrap-around patch of the planet's richest warm shallows.
// Single cells sense, swim, filter-feed, graze algae, scavenge, hunt each other and divide with
// mutation. Nothing is scripted: which genes spread depends only on who survives and divides.
// The player is one cell, then one body: it grows by eating, and is redesigned by calling a mate (courtship.js).

import { Rng } from "../rng.js";
import { hashOf, restoreInto, snapshotOf } from "../snapshot.js";
import { createNoise2D, fbm } from "../noise.js";
import { G, GENES, GENE_COUNT, THEMES, geneticDistance, mutate, placeByChance, randomGenome } from "../genome.js";
import { PREDATOR_DIET, SIZE_TIERS, partChanges } from "./cell-parts.js";
import { MAX_RADIUS, SPINE_FELT, expressCell } from "../phenotype.js";
import { LAYOUT_SIZE, OLD_LAYOUT_SIZE, UNSIZED_LAYOUT_SIZE, fitLayout, layoutFromGenome, layoutFromOld, layoutFromUnsized } from "../cell-layout.js";
import { PART, inArc } from "../cell-kit.js";
import { barNeed, designedGenome, grownSize, mergeOffers, offersFromBrood, offersFromFragments, offersFromMate, withBite } from "./designs.js";
import { CALL_REST, COURT_REACH, Courtship, MATE_FROM, MATE_PACE, MATE_TO } from "./courtship.js";
import { AgentStore, divisionEnergy } from "../agents.js";
import { Neighbours, SpatialGrid, wrapCoord, wrapDelta } from "../spatial.js";
import { CELL_GENES, FragmentPool, HELD_SLOTS, HeldFragments, SOURCE } from "./fragments.js";
import { Blooms } from "./blooms.js";
import { FOUNDERS, GIANT_LINEAGE, founderGenome, founderOf, founderRoster, lineageOf, primordialGenome, randomFounder } from "./founders.js";
import { CIRCLE_PROBE } from "./circles.js";
import { Shells } from "./shells.js";
import { beginAs, paintStart, wantedBy } from "./ways.js";
import { EffectLog, FX } from "./effects.js";
import { CloudPool } from "./clouds.js";
import { BODY_ENERGY, BODY_TIER, GIANT_RADIUS, GROWTH_RATE, NEWBORN, STARVE_FLOOR, TISSUE_TIER, growthTarget, starveGrowth, tierOf } from "./growth.js";
import { BODY_LAST, YOUNG_COST, YOUNG_STORES, YOUNG_GROWN, HEAL_ABOVE, HEAL_RATE, ORGAN_DIFF, TISSUE_ADHESION, TISSUE_DIFF, canTissue, cellsLeft, sharesOf, tornBy } from "../tissue.js";
import {
  COLONIAL_R,
  FOOD_BODY,
  FOOD_CLASSES,
  FOOD_DENSITY,
  MAX_FOOD_BODY,
  MOUTHFUL_FROM,
  ALGAE_RICHNESS,
  SWIMMER_DART,
  SWIMMER_SPEED,
  SWIMMER_WARY,
  foodBody,
  foodClass,
  foodIsSolid,
  foodYield,
  mouthfulRate,
  inMouthfuls,
  LAYERED_SHARES,
} from "./food.js";
export { MOUTHFUL_FROM };
import { waterViscosity } from "../world.js";
import { FlowField } from "../flow.js";
import { Terrain, VENT_CORE, VENT_HEAT, VENT_SPROUT, VENT_TOXIC } from "./terrain.js";
import { HABITAT, HABITAT_NUTRIENTS } from "./habitats.js";
import { GUARD, GUARDED_FROM, GUARD_COUNT, STAPLES, guardOf } from "./staples.js";
import { relaxRate, relaxVelocity } from "../motion.js";
import { DEEP_CALM, SHEAR, depthOfRadius, foodDepth, lightAtDepth, meets, settle } from "./depth.js";
import { STIR_FROM, STIR_GRIP, STIR_REACH, STIR_SETTLE, STIR_SHARE, stirred } from "./stir.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("../phenotype.js").Phenotype} Phenotype */
/** @typedef {import("./fragments.js").Fragment} Fragment */

/**
 * Local conditions at the stage's site on the planet.
 * @typedef {object} CellEnvironment
 * @property {number} temperature 0..1, speeds metabolism and algal growth
 * @property {number} nutrients 0..1, how rich the water is
 * @property {string} [label]
 */

/**
 * The Cell editor's moment (see `designs.js`): the player's body has met a mate, and waits to be remade as they
 * design it.
 * @typedef {object} PendingDesign
 * @property {number} parentSlot the player's body
 * @property {Genome} parent copy of its genome
 * @property {Genome} base the genes the design starts from: its own
 * @property {number | null} size the size gene it grows to, a tier up, if its growth bar is full, else null
 * @property {boolean} full whether the growth bar was full: a line that could not grow when the editor
 *   opened (past Large it grows only as tissue) grows on leaving it if the offers taken let it
 * @property {import("./designs.js").Offer[]} offers what it may take: mutations from the line's broods, then
 *   what its mate has that it has not, then the fragments it carries
 * @property {Fragment[]} fragments the fragments it carries
 * @property {Float32Array} layout its body plan, where the player starts
 */

/**
 * What a lone adult cell of a genome does, in the game's own units, for the Cell editor's stat bars.
 * @typedef {object} CardStats
 * @property {number} speed top speed, world units per second
 * @property {number} turn turning, degrees per second
 * @property {number} lasts seconds full stores last at rest, at the player's upkeep in this pool
 * @property {number} sense how far the cell notices food and danger, world units
 * @property {number} gape the widest prey it can bite, 0 for a cell that does not bite
 * @property {number} engulf the widest prey it swallows whole, 0 for none
 * @property {number} radius adult radius
 * @property {number} swallowers hunters in the pool now whose mouths fit it
 * @property {string[]} abilities the abilities it can use, by name and key ("Sting (Q)")
 */

/**
 * @typedef {{ type: "design-ready", grows: boolean } | { type: "player-remade", generation: number, genome: Genome, changes: import("./cell-parts.js").PartChange[] } | { type: "mate-answers", x: number, y: number } | { type: "mate-lost" } | { type: "offer", text: string } | { type: "player-died", respawn: "relative" | "spore", chosen?: boolean, x: number, y: number } | { type: "player-divided", generation: number, genome: Genome, grew: boolean } | { type: "fragment", gene: number, value: number, from: number } | { type: "danger" } | { type: "immigrant" } | { type: "multicellular", size: number, generation: number } | { type: "creature-ready", size: number, generation: number } | { type: "tier", tier: number, swallowers: number, hunters: number }} StageEvent
 */

export const ARENA_WIDTH = 1620;
export const ARENA_HEIGHT = 1080;
/** Bump when a saved stage's shape changes, so an old save is refused rather than misread. */
export const SNAPSHOT_VERSION = 11;
/** CellStage fields a snapshot leaves out: fixed by the seed, derived, render-only or scratch. */
const STAGE_UNSAVED = new Set(["options", "env", "water", "flow", "terrain", "field", "agentGrid", "foodGrid", "active", "foodIds", "nearFood", "nearAgents", "flowAt", "burned", "sun", "rockAt", "rockPush", "skirt", "vel", "effects", "lineageCount", "bloomWorld", "bloomFlow", "homes", "mateAt", "waterAtDepth"]);
/** What a snapshot keeps of the shells: where they have drifted to, and how they move. */
const SHELLS_SAVED = new Set(["x", "y", "vx", "vy"]);
/**
 * @typedef {object} StageSnapshot
 * @property {number} version
 * @property {ConstructorParameters<typeof CellStage>[0]} options
 * @property {Record<string, unknown>} state
 * @property {Float32Array} film
 */
/**
 * Daughters in each of the player's broods, each a plain wild mutation (see `broodOnward`): the line goes
 * on as one that changes no part, and the parts the others change are kept as offers for the Cell editor.
 * More than a wild cell's one, so that offers turn up often enough to choose among; it widens what the
 * player sees, not which way the line leans.
 */
export const PLAYER_DAUGHTERS = 4;
/**
 * The Cell stage is complete when the player's body reaches the Body tier with this much specialisation,
 * held for CREATURE_HOLD seconds: a body ready to become a creature (see `checkGoal`).
 */
export const CREATURE_DIFF = ORGAN_DIFF;
export const CREATURE_HOLD = 20;
/** A spore carrying the player's genome drifts in at least this far from where the player died. */
const SPORE_DISTANCE = 300;
/** How far around a place the player's line arrives (its first cell, a spore, a relative it carries on as)
 * no hunter able to swallow it may be, edge to edge, when such a place can be found (`menaceAt`). Most
 * deaths at the Tiny tier came within a minute of arriving, a newborn landed by chance beside a hunter
 * (the user's play-test, 2026-12-15). Where it lands is the player's concession; the pool's rules are
 * unchanged. */
const ARRIVE_CLEAR = 220;
/** Places a spore tries for a quiet one, before taking the quietest it found. */
const ARRIVE_TRIES = 12;
/** Places the player's line tries for one in the open sea with room to grow (`Terrain.inOpenSea`), quiet or
 * not, before giving up: a first cell landed in a reef's pocket it could not swim out of (2026-12-16). */
const ARRIVE_SEA_TRIES = 60;
/** Open water left around a newcomer, so a spore, immigrant or drifting mate never lands in a body. */
const CLEARANCE = 6;
/**
 * The player's first cell: Tiny, among the smallest in the pool (only the Darters are smaller), so most
 * hunters can swallow it and large algae do not fit its mouth, and growing is the way out, as in Spore
 * (2026-12-15; it was 0.42, Medium, and the pool held little that could eat it). Its stickiness is about
 * halfway from the pool's primordial mean towards what tissue needs (`TISSUE_ADHESION`).
 */
const START_SIZE = 0.26;
const START_ADHESION = 0.36;
/** What a cell burns energy on, indexing `CellStage.burned` (see `burnRate`). */
export const BURN = Object.freeze({ body: 0, fragments: 1, warmth: 2, swimming: 3, scald: 4 });

/**
 * Cells this close genetically count as one strain: the player's kind, for the HUD, and a strain shares
 * one immunity to its own toxin.
 */
const STRAIN_DISTANCE = 0.06;
/**
 * How far (genetic distance) a relative of the player's line may have drifted and still be the player's
 * way back (see `fittestRelative`): the player's own kind, a little looser than a strain.
 */
const RELATIVE_DISTANCE = 0.1;

const FIELD_CELL = 20;
const MAX_FOOD = 5000;
const MAX_PLANTS = 4000;
/** Farthest beyond a cell's edge that food can touch it: the widest solid food body, plus a little. */
const FOOD_REACH = MAX_FOOD_BODY + 1.5;
/** Chance each piece of a corpse still carries one of the dead cell's distinctive genes. */
const CORPSE_GENE_CHANCE = 0.3;
/**
 * How far past a cell's edge its pseudopods take hold of a clump of debris, in its radii at full pseudopods, and how
 * fast they draw it in (world units a second): an amoeba goes to its food by its arms.
 */
const POD_REACH = 0.8;
const POD_PULL = 16;
/** Energy a cell takes per second from a piece eaten in mouthfuls. */
export const FOOD_BITE_RATE = 0.6;
/** Seconds between the grazing effects a player's grazing cell logs. */
const GRAZE_FX_EVERY = 0.45;
/** Seconds of grazing a cell weighs a rock's biofilm by, against food it could swim to. */
const GRAZE_LOOKAHEAD = 3;
/** Energy per second full chloroplasts make in full light for a cell of radius 10, before `ENERGY_PACE`. */
const PHOTO_RATE = 0.03;
/** Light above which water burns a cell unshielded by carotenoids. */
const SUNBURN_FROM = 0.78;
/** Energy per second the brightest water burns from an unshielded cell, before `ENERGY_PACE`. */
const SUNBURN = 0.02;
/** Prey with spines above this cannot be wrapped up and swallowed, only bitten. */
const ENGULF_SPINES = 0.12;
export { PREDATOR_DIET };
const NEIGHBOUR_CAP = 192;
/**
 * Pace of the whole energy economy. Metabolism, swimming cost, algal growth and filter feeding all scale
 * together, so the ecological balance is unchanged while life runs at a calmer, more playable tempo.
 */
const ENERGY_PACE = 0.44;
/**
 * Swimming speed (units per second) at which swimming costs what flat out cost every cell before speed was
 * charged: the primordial pool's median top speed. Faster swimmers pay more, slower ones less.
 */
const SPEED_REF = 36;
/**
 * Resting metabolism on top of the pace: cells are thrifty at rest, so a full store lasts long enough to
 * swim around and explore between meals, while food and swimming keep their costs.
 */
const RESTING_BURN = 0.7;
/**
 * The share of resting upkeep the player's own cell pays: a concession to play (decided with the user on
 * 2026-10-21). Resting upkeep is about four fifths of what a human-steered cell burns, and at full price
 * the player spent over a third of its time hungry; at 0.75, about an eighth. Only the player's own cell:
 * wild cells of its genome pay in full.
 */
export const PLAYER_UPKEEP = 0.75;
/**
 * How fast algae sprout. It was 0.6 while colonies of small cells, which feed more efficiently than free
 * cells, made up most of the pool; once only big cells could bond, the pool of mostly free cells halved
 * at that rate, and 1 brought it back to about 180 cells. Terrain (algae clustered in sunlit water, vent
 * blooms, biofilm, photosynthesis) made foraging richer and grew the pool by a quarter to a third; 0.7
 * brought it back to its size before terrain (about 260 to 300 cells, 2026-10-20). When rock biofilm
 * stopped regrowing faster than cells could graze it (2026-10-21), rocks fed far less and the pool shrank
 * by a fifth; 1 restores it (warm 240 cells against 229, temperate 251 against 243, at 10 minutes).
 */
const ALGAE_GROWTH = 1;
/**
 * Algae the pool's water holds: sprouting slows as algae near it (logistic growth), so a small pool's
 * food settles at a standing crop instead of piling up to `MAX_PLANTS` (2026-12-15, with `POOL_ROOM`).
 * 2000 pieces of the first algae's richness, so fewer of the richer pieces (`ALGAE_RICHNESS`).
 */
const PLANT_CAPACITY = 2000 / ALGAE_RICHNESS;
/**
 * Pace of swimming: scales every cell's top speed, so the pool reads calmly without changing who is
 * faster than whom.
 */
const SWIM_PACE = 0.75;
/** Share of top speed a well-fed cell cruises at; hunger raises it towards a full dash. */
const CRUISE = 0.35;
/** Share of top speed a hunter closes in on prey at, before its final dash. */
const STALK = 0.7;
/** Top speed multiplier for a sprint: fleeing for your life, the final strike, or the player's Shift. */
export const SPRINT = 1.5;
/** Share of top speed while wandering with nothing in view. */
const WANDER = 0.3;
/**
 * A wandering cell curves by a turn rate of its own that drifts at random about zero: typically this many
 * radians a second, changing over about `WANDER_MEMORY` seconds, so idle cells swim in gentle curves.
 */
const WANDER_TURN = 0.6;
const WANDER_MEMORY = 1.5;
/**
 * A hungry hunter with nothing in view follows the scent of prey a little beyond its senses, as ciliates
 * and amoebae climb the chemical trail of their prey: every `SCENT_EVERY` seconds or so it sniffs the water
 * out to `SCENT_REACH` times its sense radius (never past `SCENT_MAX`), and heads up the strongest trail, off
 * by a typical `SCENT_ERROR` radians. Scent is any prey's, the player's no more than another's; it carries
 * further down the current than against it (`SCENT_CURRENT`). Following it, a hunter swims at `SCENT_PACE`
 * of its top speed, between a wander and a stalk. The player asked for limits: no hunter finds a cell
 * across the pool (the user, 2026-12-15).
 */
export const SCENT_REACH = 2;
export const SCENT_MAX = 240;
const SCENT_EVERY = 2.5;
const SCENT_ERROR = 0.35;
const SCENT_CURRENT = 0.5;
const SCENT_PACE = 0.5;
/** Current speed (world units a second) at which scent's drift down the current reaches its full effect. */
const SCENT_FLOW = 6;
/** Turning eases off as a cell nears the heading it wants, at this rate per second of the angle left. */
const TURN_EASE = 5;
/** How far past its own edge a wild swimmer looks ahead for a rock to steer round (`skirtRound`). */
const SKIRT_LOOK = 40;
/**
 * A threat must weigh this much to start a flight, and a flight carries on, along the way it last fled,
 * for `FLEE_HOLD` seconds after the threat drops below `FLEE_KEEP` (out of view behind it, say). Without
 * the hold a threat at the edge of view turned a cell back and forth between fleeing and its target.
 */
const FLEE_START = 0.006;
const FLEE_KEEP = 0.002;
const FLEE_HOLD = 0.6;
/** Seconds (per square root of body mass) a swimmer takes to reach the speed it pushes for. */
const THRUST_TIME = 0.25;
/**
 * Seconds (per square root of body mass) a body takes to coast to a stop in the reference water. Real
 * cells live at such low Reynolds numbers that they stop dead; Evolve keeps Spore's glide for feel, but
 * viscous water still shortens it for small bodies.
 */
export const GLIDE = 0.8;
/** Sideways sliding fades this much faster than coasting for a round body; long bodies track harder. */
const SLIP = 0.6;
/**
 * Root-mean-square speed of the pool's eddies between its streams, in world units per second (cells cruise
 * at about 15).
 */
export const CURRENT = 2;
/**
 * How many times faster than the eddies a stream's core runs: a few winding streams at about 11 units per
 * second carry anything adrift along them, and a swimmer riding one travels further for the same thrust.
 */
const STREAMS = 5.5;
/** Seconds the pool's eddies take to cycle. */
const CURRENT_PERIOD = 240;
/** Share of closing speed kept when two bodies bump: water soaks up most of it. */
const RESTITUTION = 0.2;
/** Flesh is a rich meal: a hunter keeps this much more than it takes from its prey's stores. */
const MEAT_GAIN = 1.4;
/** Meat a corpse leaves, per unit of body mass: scavenging keeps hunters a persistent minority. */
const CORPSE_ENERGY = 0.7;
/** Chance a cell killed with no one to take its genes up (poisoned by a cloud) spills a gene fragment. */
const FRAGMENT_CHANCE_KILLED = 0.5;
/** Chance a cell that starves or dies of old age releases one as it breaks down. */
const FRAGMENT_CHANCE_DIED = 0.12;
/** Upkeep of each carried fragment, as a share of a typical cell's resting metabolism: plasmids cost to copy. */
const PLASMID_UPKEEP = 0.003;
/**
 * How many times likelier the gene of a part a cell has, and the pool on average lacks, is to be the one its
 * remains carry: at 1 an Urchin passed on its stylet once in nine, so a part was slow to find even where its
 * bearers live (2026-12-22).
 */
const RARE_PART = 5;
/**
 * Living cells shed genes too, and now and then one drifts within the player's reach: every so many seconds, from this
 * far to that (world units from its cell's edge). A concession to the player, who met a loose fragment about once in
 * four minutes (2026-12-24), where Spore's parts to pick up are a reason to explore. The allele is always one that a
 * cell alive in the pool has, and any cell may take it up first.
 */
export const SHED_EVERY = Object.freeze([35, 65]);
export const SHED_REACH = Object.freeze([70, 170]);
/**
 * For each alga that sprouts, the chance that a scrap of meat drifts in too, by the way of living the player began
 * with, and its energy over an alga's of its size. A concession to a player who begins on meat, who starved (hungry
 * 60% of the time) before they could catch anything; none in a grazer's pool, where it only fed more hunters (deaths
 * 2.5 to 4.6 in ten minutes over 12 seeds).
 */
const SCRAP_SHARE = Object.freeze({ herbivore: 0, omnivore: 0.6, carnivore: 1 });
const SCRAP_RICH = 0.9;
/** How many of the pool's cells are asked for a gene the player's line would gain by, before none is shed. */
const SHED_ASKS = 10;
/** Of those, how many are asked only for a gene the way of living the player's line has taken wants next (`ways.js`). */
const SHED_ASKS_WAY = 5;
/** Chance each carried fragment is spliced into each daughter of a wild cell. */
const SPLICE_CHANCE = 0.5;
export { GIANT_RADIUS };
/** Size tiers of adult bodies, for the HUD and the player's progress events (see cell-parts.js). */
export { SIZE_TIERS };
/**
 * Cells in the primordial pool. Spore's cell stage shows a handful of cells at a time; a pool of 180 that
 * grew to 500 or more made the player one line among hundreds racing for the same food (2026-12-15).
 */
export const POOL_START = 130;
/**
 * Cells the pool's patch of water holds. While the pool is this full, a wild cell ready to divide waits,
 * stores full, for room, as crowded protists hold off dividing; deaths open room. It keeps the pool small
 * and its cells fed, and slows the wild pool's turnover, the pace at which it out-evolved the player's one
 * line. The player's cell is not held back, a concession to play like `PLAYER_UPKEEP`; it still needs a
 * free slot in the store.
 */
export const POOL_ROOM = 200;
/**
 * Cells in the primordial pool per giant among them: six in the pool of `POOL_START`, so a small cell
 * exploring meets one every few minutes (2026-12-15; with two or three it hardly ever did).
 */
const CELLS_PER_GIANT = 15;
/**
 * A newcomer from the open sea lands anywhere in the pool but this close to the player (world units), so
 * it never appears in view out of nothing. It used to land at least 700 away, so newcomers never arrived
 * where the player was (2026-12-15).
 */
const ARRIVAL_CLEAR = 220;
/** Share of the growth bar the player's line loses when its body dies. */
export const DEATH_COST = 0.5;
/** Seconds between checks for newcomers drifting in from the open sea to fill a role the pool lacks. */
const OPEN_SEA_EVERY = 45;
/**
 * The open sea keeps every role in the pool alive: when fewer than this many cells fill a role, one
 * drifts in at each check. A niche that dies out refills naturally, so the threats and the chances a
 * player meets do not hinge on fragile balance.
 */
export const ROLE_FLOOR = Object.freeze({ giants: 4, hunters: 10, armed: 3 });
/** Fewest cells of each founding species the open sea keeps in the pool, as it keeps each role. */
const SPECIES_FLOOR = 3;
/** How much a hunter discounts toxic prey, per unit of the prey's toxin it does not resist. */
const TOXIN_WARINESS = 1.2;
/** Seconds a hunter recoils from the sharpest spines before it may bite again. */
const RECOIL = 0.8;
/** Spines reach a little beyond the arc of the body they grow from (radians). */
const SPINE_REACH = 0.15;
/**
 * Speed (world units per second) a spine stab knocks a body of unit mass away at, from the sharpest spines;
 * heavier bodies are knocked less (by the square root of their mass).
 */
const SPINE_KNOCK = 30;
/**
 * Closing speed (world units per second) above which spines prick what they meet: a cell swimming
 * into spines that face it, or spines swimming into a cell (a ram), alike.
 */
const PRICK_SPEED = 8;
/** Energy the sharpest spines take from a cell they meet at 20 units per second. */
const PRICK_DAMAGE = 0.35;
/** Seconds a pricked cell is spared further pricks, so a body is not shredded by one contact. */
const PRICK_RELOAD = 0.8;
/** How strongly a cell steers clear of spines that face it nearby, against fleeing a threat its size. */
const SPINE_WARINESS = 0.3;
/** Pricks lighter than this are felt but not logged as effects, which would only be noise. */
const PRICK_SHOWN = 0.02;
/** Bodies smaller than this radius feel the full drag of viscous water; bigger ones push through it. */
const VISCOUS_SIZE = 10;
/** Seconds a dart-firing cell needs to reload. */
const DART_RELOAD = 6;
/** Energy a dart costs, scaled by the extrusome gene. */
const DART_COST = 0.06;
/** Seconds a jet's contractile vacuole takes to refill after a jump. */
export const JET_RELOAD = 4;
/** Energy a jump costs, scaled by the jet gene. */
const JET_COST = 0.08;
/** Seconds a jump leaves the cell unable to steer while the burst carries it. */
const JET_TUMBLE = 0.25;
/** Seconds a toxic cell needs to make toxin again after releasing a cloud. */
const TOXIN_COOLDOWN = 5;
/** Energy a toxin cloud costs, scaled by the toxin gene. */
const TOXIN_COST = 0.1;
/** Energy per second a full-strength cloud drains from a cell with no toxin resistance. */
const CLOUD_DAMAGE = 0.6;
/** World units a toxin cloud reaches beyond its maker's body when released; it spreads as it fades. */
export const CLOUD_REACH = 14;
/**
 * How far the HUD looks for predators able to eat the player, edge to edge, as a multiple of the player's
 * sense radius: the cell feels a big body's wake a little beyond what it senses, so sharper senses, which
 * cost upkeep, warn earlier. A fixed 400 units warned of everything long before it mattered.
 */
const DANGER_SENSE = 2;
/**
 * A bite is one mouthful: this many seconds' worth of a hunter's biting rate. Hunters used to chew
 * continuously, so prey that a faster hunter caught could never get away.
 */
const BITE_MOUTHFUL = 0.4;
/**
 * Seconds a hunter spends swallowing each mouthful (its handling time), slowed and with its grip
 * loosened: the window in which bitten prey can break away, for the player's prey and the player alike.
 */
const HANDLING = 0.9;
/** Share of a mouthful a hunter gets when the prey's spines stab it as it bites. */
const SPINY_NIBBLE = 0.1;
/** Share of its top speed a hunter can swim at while it swallows. */
const HANDLING_PACE = 0.35;
/** Speed a bite jolts its prey away at, for a body of unit mass. */
const BITE_JOLT = 14;
/**
 * A bitten cell's escape reflex, as ciliates jump from danger: for ESCAPE_TIME seconds it can swim
 * ESCAPE_SURGE times its top speed (paying for the effort as usual).
 */
const ESCAPE_TIME = 0.7;
const ESCAPE_SURGE = 1.5;
/**
 * How much more a hunter wants live prey that comes within striking reach than its worth from afar: an
 * edible cell that close is a chance taken ahead of food drifting nearby.
 */
const OPPORTUNITY = 4;
/**
 * The least meal worth a chase, as a share of what the hunter needs to divide: smaller prey is left alone unless it bumps into the hunter's mouth, as predators that would
 * starve on mouthfuls ignore them (optimal foraging). The same for every hunter. It sizes threats to their
 * prey: a newborn Tiny cell is beneath most hunters' notice, a grown one is not, and giants chase only big
 * game. Without it, hunters 1.5 times a Tiny cell's size swallowed most of the cells that died at that tier
 * (the user's play-test, 2026-12-15: "hectic and too hard"). Over 16 warm seeds of 10 minutes, 0.15 cut
 * the player's deaths at Tiny from 4.4 to 1.7 per 10 minutes and attacks from 2.7 to 1.5 a minute, with
 * as many cells in view, and hunters held at 7.6 a pool (4.8 before; none died out); 0.25 left pool-wide
 * kills at half (26 a minute against 46).
 */
const MIN_MEAL = 0.15;
/**
 * A body too wide for a hunter's mouth is still bitten: the hunter takes a nibble of its flesh, a share of
 * a full bite as its mouth is of the body's width, raised to this power (`nibbleShare`). Before, a hunter
 * could bite only a body whose whole width fitted its mouth, so nothing in the pool could touch an
 * organism (the user, 2026-12-16: "biting a big body, just maybe not doing much damage", as Spore lets any
 * jaw bite any creature). Only a tissue body's flesh is nibbled (a fused colony's, until colonies were
 * removed on 2026-12-20): a lone cell is still bitten or swallowed whole, or not at all. Squared, a mouth a
 * third of the body's width takes a ninth of a bite. Over 8 seeds of 5 minutes as a 12-cell organism,
 * hunters bit the body in 22% of seconds (2% before; 40% at power 1), with about one nibbler near it, and
 * its stores and growth unchanged: a threat felt, not a killer.
 */
const NIBBLE_POWER = 2;
/**
 * How much of a bite a wall stops, at its thickest: a theca all but shuts a jaw out (0.75 until 2026-12-22,
 * which let any hunter chew through it), and a stylet goes through it.
 */
const WALL_STOPS = 0.9;
const WALL_STOPS_NEEDLE = 0.15;
/** A needle drinks where a jaw tears: a bite with only a stylet takes this much of a jaw's. */
const NEEDLE_BITE = 0.75;
/** Energy per second a stylet draws from a shelled alga, just evolved and at its best. */
const NEEDLE_RATE = Object.freeze([0.35, 0.8]);
/** How much more a gut at its best gets out of a big meal: anything eaten a mouthful at a time, or prey. */
const GUT_GAIN = 0.4;

/**
 * Tentacles (a tissue body's): how far beyond its edge they reach, in body radii, at their weakest and
 * strongest; how long they hold; and how long before they can seize again.
 */
const TENTACLE_REACH = Object.freeze([0.55, 1.1]);
const HOLD_TIME = Object.freeze([1.8, 4]);
const GRAB_RELOAD = 8;
/** The heaviest body tentacles can hold, against their owner's mass. */
const GRAB_MASS = 0.9;
/** Share of its top speed a seized body can still swim at, and how fast it is drawn in to the mouth (per second). */
const HELD_PACE = 0.3;
const DRAW_IN = 4;
/** Share of its stores for dividing a body spends on seizing something, and on a lunge. */
const GRAB_COST = 0.012;
const LUNGE_COST = 0.02;
/**
 * A lunge (a muscled tissue body's): the speed it adds, in the body's own top speeds, at its weakest and
 * strongest; the seconds its jaws strike with it; how much harder they strike; and the time to recover.
 */
const LUNGE_BURST = Object.freeze([1, 1.9]);
const LUNGE_TIME = 0.6;
const LUNGE_BITE = 1.2;
const LUNGE_RELOAD = 5;
/** How much sooner a small brain at its best readies every weapon. */
const NERVE_READY = 0.35;
/**
 * A cell that has just eaten searches nearby for more: for this long after a meal its wandering curves this
 * much tighter (area-restricted search, as real microbes and animals do), so a line stays where its food is
 * and the pool's places keep their own.
 */
const LINGER_TIME = 9;
const LINGER_TURN = 2.4;
/** How far from the middle of a region of its own kind of place a founder may start, world units. */
const HOME_REACH = 200;
/**
 * A cell whose parts open a staple smells it across the pool: with nothing in view it curves towards the nearest
 * place where it grows, this much of the way at a time, a couple of times a second. So lines gather where their
 * parts pay, by their own bodies' leave rather than by any label.
 */
const STAPLE_PULL = 0.3;
const STAPLE_EVERY = 15;
/** Wall from which a cell is drawn to the vents' bacteria: enough to stand the water there. */
const VENT_WALL = 0.5;
/** Share of a vent's sprouts that grow in its scalding mouth, as mats of bacteria. */
const VENT_MATS = 0.4;
/** How far a wall keeps a vent's scald out, per unit of its thickness: a theca is as good as proof. */
const SCALD_WALL = 1.35;

/** Nibbles a hunter counts on in one bout at a big body, for whether it is worth the chase (`MIN_MEAL`). */
const NIBBLE_BOUT = 8;

/**
 * The bumper rule: how big a body a wild hunter takes on, as a share of the widest its mouth closes on. A
 * body at the edge of its gape can be bitten but not held, so a hunter leaves it alone; with an ordinary
 * mouth that is a body about its own size, with a wide one a little bigger. Before (2026-12-22) hunters went
 * for anything their mouths fitted, up to 1.35 times their own radius: two thirds of the bites on a Medium
 * cell came from hunters smaller than it, so growing did not leave its old hunters behind.
 */
export const HOLD = 0.85;
/** The narrowest mouth, against a body's radius, that a wild hunter tries on its skin. */
const NIBBLE_FROM = 0.5;
/** What a body's flesh costs to heal, against what starving gets out of it (`BODY_ENERGY`): food makes flesh well. */
const HEAL_PRICE = 0.35;
/**
 * A body this many times heavier than a small one, bearing down on it faster than `BOW_SPEED`, is weather to
 * be got out of the way of, hunter or not: the small cell feels its bow wave and swims aside.
 */
const BOW_MASS = 2.5;
const BOW_SPEED = 10;
/** How strongly a bow wave turns a small cell aside, against fleeing a threat its size. */
const BOW_WARINESS = 0.35;

/** Meat in a save from before depth rests as a cell this big would (its maker is not known). */
const MEAT_DEPTH_RADIUS = 9;

/**
 * A number in [0, 1) from an integer, for a food piece's place in its class's depth spread: a hash of its
 * serial number, so depth draws nothing from any random stream (adding it shifted none).
 * @param {number} n
 */
function hashUnit(n) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * A save from before parts were counted (version 4, 2026-12-17): every cell's layout, 17 numbers of
 * flagella and eye places, a spine band, length and paint, becomes a body plan of counted parts
 * (`layoutFromOld`), and the player's remembered one too.
 * @param {StageSnapshot} data
 * @returns {StageSnapshot}
 */
function migrateCountedParts(data) {
  const state = /** @type {any} */ (data.state);
  const agents = state.agents;
  const old = /** @type {Float32Array} */ (agents.layouts);
  const genomes = /** @type {Float32Array} */ (agents.genomes);
  const capacity = old.length / OLD_LAYOUT_SIZE;
  const layouts = new Float32Array(capacity * LAYOUT_SIZE);
  for (let i = 0; i < capacity; i++) {
    if (!agents.alive[i]) continue;
    const g = genomes.subarray(i * GENE_COUNT, (i + 1) * GENE_COUNT);
    layouts.set(layoutFromOld(old.subarray(i * OLD_LAYOUT_SIZE, (i + 1) * OLD_LAYOUT_SIZE), g), i * LAYOUT_SIZE);
  }
  agents.layouts = layouts;
  agents.layoutSize = LAYOUT_SIZE;
  const mine = /** @type {Float32Array | undefined} */ (state.lastPlayerLayout);
  if (mine && mine.length === OLD_LAYOUT_SIZE) {
    state.lastPlayerLayout = mine.some((v) => v !== 0) ? layoutFromOld(mine, state.lastPlayerGenome) : new Float32Array(LAYOUT_SIZE);
  }
  return { ...data, version: 5 };
}

/**
 * Stage fields of colonies and the player's old division cards, which saves before version 7 hold: every
 * line now grows as one body, past the single-cell limit only as tissue (2026-12-20), so they are dropped.
 */
const RETIRED_FIELDS = ["pendingBirth", "offer", "readySince", "sinceChoice", "lastPlayerColony", "loneClimb", "colonies", "effR"];

/**
 * A version 6 save made version 7: the retired fields go, and with them every colony and organism. Their
 * cells carry on as free cells where they were (the next tick pushes apart any that overlap).
 * @param {StageSnapshot} data
 * @returns {StageSnapshot}
 */
function migrateNoColonies(data) {
  const state = { ...data.state };
  for (const key of RETIRED_FIELDS) delete state[key];
  return { ...data, state, version: 7 };
}

/**
 * A version 7 save made version 8: every body plan, the player's remembered one and any design's being drawn
 * up, gains its parts' sizes and turns and its body's spine (`layoutFromUnsized`), and the pool its depth layers,
 * which until then were off unless asked for.
 * @param {StageSnapshot} data
 * @returns {StageSnapshot}
 */
function migrateSizedParts(data) {
  const state = /** @type {any} */ ({ ...data.state, depthLayers: true });
  const agents = (state.agents = { ...state.agents });
  const old = /** @type {Float32Array} */ (agents.layouts);
  const capacity = agents.alive.length;
  // A save older still had its plans made whole on the way here (`migrateCountedParts`).
  if (old.length === capacity * UNSIZED_LAYOUT_SIZE) {
    const layouts = new Float32Array(capacity * LAYOUT_SIZE);
    for (let i = 0; i < capacity; i++) if (agents.alive[i]) layouts.set(layoutFromUnsized(old.subarray(i * UNSIZED_LAYOUT_SIZE, (i + 1) * UNSIZED_LAYOUT_SIZE)), i * LAYOUT_SIZE);
    agents.layouts = layouts;
    agents.layoutSize = LAYOUT_SIZE;
  }
  const mine = /** @type {Float32Array | undefined} */ (state.lastPlayerLayout);
  if (mine && mine.length === UNSIZED_LAYOUT_SIZE) state.lastPlayerLayout = mine.some((v) => v !== 0) ? layoutFromUnsized(mine) : new Float32Array(LAYOUT_SIZE);
  if (state.design && state.design.layout?.length === UNSIZED_LAYOUT_SIZE) state.design = { ...state.design, layout: layoutFromUnsized(state.design.layout) };
  return { ...data, state, version: 8 };
}

/** How many founding species there were before version 9: the giants' label came straight after theirs. */
const OLD_FOUNDERS = 7;
/** And before version 10. */
const NICHE_FOUNDERS = 9;

/**
 * A version 8 save made version 9: two founding species more, so the giants' label moves up. Its food has no
 * guards and its cells no organs, which come from now on (see `restore`).
 * @param {StageSnapshot} data
 * @returns {StageSnapshot}
 */
function migrateNiches(data) {
  const state = /** @type {any} */ ({ ...data.state });
  const lineage = Uint8Array.from(state.agents.lineage, (v) => (v === OLD_FOUNDERS + 1 ? NICHE_FOUNDERS + 1 : v));
  state.agents = { ...state.agents, lineage };
  return { ...data, state, version: 9 };
}

/**
 * A version 9 save made version 10: the player's call for a mate replaces the request for the editor at the next
 * division, and an editor left open waits no more (its offers are kept). Cysts are gone: one still asleep wakes.
 * @param {StageSnapshot} data
 * @returns {StageSnapshot}
 */
function migrateCourtship(data) {
  const state = /** @type {any} */ ({ ...data.state, design: null });
  // One founding species more, so the giants' label moves up again.
  const lineage = Uint8Array.from(state.agents.lineage, (v) => (v === NICHE_FOUNDERS + 1 ? GIANT_LINEAGE : v));
  state.agents = { ...state.agents, lineage };
  for (const key of ["layoutAsked", "cyst", "cystAge", "encystRng", "playerCystId"]) delete state[key];
  return { ...data, state, version: 10 };
}

/** @param {number} a */
function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

export { primordialGenome } from "./founders.js";

/**
 * An ordinary hunter from the open sea: a primordial cell with a taste for meat and a mouth for it. Life
 * out there grows as the pool's does, so a newcomer is a little bigger than the pool's typical cell, and
 * can still swallow most of it.
 * @param {Rng} rng
 * @param {number} [poolSize] the pool's mean size gene (the primordial pool's, about 0.4, by default)
 * @returns {Genome}
 */
export function hunterGenome(rng, poolSize = 0.4) {
  // A stalker, the founding hunters' kind, sized for the pool it drifts into.
  const g = founderGenome(rng, founderOf("stalker"));
  g[G.diet] = rng.range(0.6, 0.85);
  g[G.size] = Math.min(0.85, Math.max(0.35, poolSize + rng.range(0, 0.15)));
  g[G.headSize] = rng.range(0.5, 0.75);
  g[G.flagella] = Math.max(g[G.flagella], rng.range(0.4, 0.7));
  g[G.senses] = rng.range(0.4, 0.6);
  return g;
}

/**
 * An armed cell from the open sea: a primordial cell that makes darts or toxin, so weapons always
 * exist in the pool to be evolved from or picked up as fragments.
 * @param {Rng} rng
 * @returns {Genome}
 */
export function armedGenome(rng) {
  // A darting stalker or a toxic bloomer, the founding kinds that carry weapons.
  const darts = rng.chance(0.5);
  const g = founderGenome(rng, founderOf(darts ? "stalker" : "bloomer"));
  g[darts ? G.extrusomes : G.toxin] = Math.max(g[darts ? G.extrusomes : G.toxin], rng.range(0.25, 0.5));
  return g;
}

/**
 * A giant: a primordial predator near the top of the size range, with a wide mouth. It evolves like
 * every other cell; only its starting point differs.
 * @param {Rng} rng
 * @returns {Genome}
 */
export function giantGenome(rng) {
  const g = primordialGenome(rng);
  // Radius about 30 to 36, as before the size gene's top was stretched for tissue bodies (2026-12-19).
  g[G.size] = rng.range(0.893, 0.919);
  g[G.diet] = rng.range(0.8, 0.95);
  g[G.headSize] = rng.range(0.6, 0.8);
  g[G.flagella] = rng.range(0.65, 0.85);
  g[G.senses] = rng.range(0.4, 0.6);
  g[G.adhesion] = Math.min(g[G.adhesion], 0.2);
  return g;
}

export class CellStage {
  /**
   * @param {{ seed: string | number, environment?: CellEnvironment, population?: number, room?: number, capacity?: number, genomes?: Genome[], currents?: number, terrain?: boolean | { rocks?: boolean | number, vents?: boolean | number }, openSea?: boolean, depth?: boolean, way?: import("./ways.js").WayKey }} options
   *   `way` is how the player's first cell lives (`ways.js`; default a plain grazer).
   *   `genomes` seeds the starting population explicitly (used by tests); otherwise it is primordial.
   *   `depth` false: everything on one plane (`depthLayers` off), for tests that isolate a mechanic.
   *   `openSea` false: no newcomers drift in from the open sea (tests that isolate a mechanic).
   *   `currents` overrides the eddies' root-mean-square speed, which the streams scale with (0 for still water).
   *   `terrain` false gives open water with no rocks or vents (light stays), for tests that isolate a mechanic.
   */
  constructor(options) {
    const { seed, environment = { temperature: 0.75, nutrients: 0.8 }, population = POOL_START, room = POOL_ROOM, capacity = 900, currents = CURRENT, terrain = true, openSea = true, depth = true, way = undefined } = options;
    /** What this stage was built from, so a saved game can be rebuilt (see `snapshot`). */
    this.options = { seed, environment, population, room, capacity, currents, terrain, openSea, depth, way };
    /** Cells the pool holds before wild cells wait to divide (see `POOL_ROOM`). */
    this.room = room;
    this.seed = String(seed);
    this.env = environment;
    /** Viscosity of the pool's water relative to 25 °C, from its temperature. */
    this.viscosity = waterViscosity(environment.temperature);
    this.width = ARENA_WIDTH;
    this.height = ARENA_HEIGHT;
    const root = new Rng(this.seed).fork("cell-stage");
    this.rng = root.fork("sim");
    /** Its own stream, so gene transfer never shifts the main simulation's random numbers. */
    this.fragmentRng = root.fork("fragments");
    /** What size each new piece of algae is, on its own stream so food sizes shift no other numbers. */
    this.foodRng = root.fork("food-size");
    /** Whether darts get through a wall; its own stream for the same reason. */
    this.weaponRng = root.fork("weapons");
    /** Where daughters' parts grow (placement reach), on its own stream. */
    this.partRng = root.fork("parts");
    /** Which family of genes each wild mutation mostly touches (see `THEMES`), on its own stream. */
    this.themeRng = root.fork("themes");
    /** The player's broods (see `PLAYER_DAUGHTERS`), on their own stream. */
    this.broodRng = root.fork("brood");
    /** Currents that carry cells, food, fragments and toxin around the pool. */
    this.flow = new FlowField(root.fork("flow"), ARENA_WIDTH, ARENA_HEIGHT, { speed: currents, period: CURRENT_PERIOD, streams: STREAMS });
    /** The pool's ground: rocks with biofilm, vents, and light and shade (see terrain.js). */
    this.terrain = new Terrain(root.fork("terrain"), ARENA_WIDTH, ARENA_HEIGHT, terrain === false ? { rocks: false, vents: false, habitats: false } : terrain === true ? {} : terrain);
    /** The shells other plankton left hanging in it, as solid as the rocks (see shells.js); none in open water. */
    this.shells = depth && terrain !== false && (terrain === true || (terrain.rocks ?? true)) ? new Shells(root.fork("shells"), this.terrain, ARENA_WIDTH, ARENA_HEIGHT) : null;
    /** The water's motion as renderers see it, the same the cells feel (see `waterAt`): a read-only sampler. */
    this.water = {
      width: this.width,
      height: this.height,
      /** The depth it is asked at: the player's, as the view is. */
      z: 0,
      /** @param {number} x @param {number} y @param {Float64Array} out @param {number} [z] */
      sample: (x, y, out, z = this.water.z) => this.waterAt(x, y, out, z),
    };
    /** `waterAt` as the shells ask for it. @type {CellStage["waterAt"]} */
    this.waterAtDepth = (x, y, out, z) => this.waterAt(x, y, out, z);
    /** Scratch vectors, so the tick allocates nothing. */
    this.flowAt = new Float64Array(2);
    /** Light, and what it gives and takes, where the last cell asked about stands (see `sunlight`). */
    this.sun = new Float64Array(3);
    /** What the last cell asked about burns, by cause (see `burnRate`). */
    this.burned = new Float64Array(5);
    this.rockAt = new Float64Array(4);
    /** Scratch for `Terrain.pushOut`: a cell's move out of the rocks and its direction. */
    this.rockPush = new Float64Array(4);
    /** Scratch for `skirtRound`: the wanted direction turned aside from a rock. */
    this.skirt = new Float64Array(2);
    this.vel = new Float64Array(2);

    this.agents = new AgentStore(capacity, expressCell, { layoutSize: LAYOUT_SIZE, layoutOf: layoutFromGenome });
    /** Progress towards multicellular life: when the player's body first became tissue. */
    this.goal = { achieved: false, achievedAt: 0 };
    /** The body's hold at the Body tier towards the Creature stage (see `checkGoal`). */
    this.organism = { since: -1, ready: false, readyAt: 0 };
    /** The player's climb: the highest size tier its body has reached (-1 before the first look). */
    this.climb = { tier: -1 };
    this.agentGrid = new SpatialGrid(this.width, this.height, 60, capacity);
    this.foodGrid = new SpatialGrid(this.width, this.height, 40, MAX_FOOD);
    this.active = new Int32Array(capacity);
    this.foodIds = new Int32Array(MAX_FOOD).map((_, i) => i);
    this.nearFood = new Neighbours(NEIGHBOUR_CAP);
    this.nearAgents = new Neighbours(NEIGHBOUR_CAP);

    this.food = {
      x: new Float64Array(MAX_FOOD),
      y: new Float64Array(MAX_FOOD),
      energy: new Float64Array(MAX_FOOD),
      /** 0 = algae, 1 = meat */
      kind: new Uint8Array(MAX_FOOD),
      /** For drawing only: a stable identity per piece (its shape), the hue of the cell that left
       * meat behind, and the energy a piece started with (so scraps can be seen wasting away). */
      seed: new Uint32Array(MAX_FOOD),
      /** Stage time a piece of algae sprouted, so the renderer can grow it in rather than pop it in. */
      born: new Float64Array(MAX_FOOD),
      tint: new Float32Array(MAX_FOOD),
      full: new Float32Array(MAX_FOOD),
      /** Radius of a piece of algae (its size class), or 0 for meat, which any mouth can tear at. */
      r: new Float32Array(MAX_FOOD),
      /** How it moves through the water where a swimmer has stirred it (see `stirWater`), on top of the current. */
      vx: new Float32Array(MAX_FOOD),
      vy: new Float32Array(MAX_FOOD),
      /** Depth the piece rests at (see `depth.js`): algae with the eaters their size suits, meat where it was made. */
      z: new Float32Array(MAX_FOOD),
      /** 1 for a swimming alga (see `SWIMMER_SPEED`), and the way it swims. */
      swims: new Uint8Array(MAX_FOOD),
      heading: new Float32Array(MAX_FOOD),
      /** A gene a piece of meat still carries from the cell it came from (-1 for none), its allele, and
       * what kind of cell that was: whoever eats the piece takes the gene up as a fragment. */
      gene: new Int8Array(MAX_FOOD).fill(-1),
      allele: new Float32Array(MAX_FOOD),
      /** The diet gene of the hunter a piece of meat came from, 0 for any other's: the player's line, without a jaw,
       * takes it up with the meat (`takeBite`). */
      bite: new Float32Array(MAX_FOOD),
      /** What guards a piece of algae (`GUARD` in staples.js), and how many pieces the pool holds of each. */
      guard: new Uint8Array(MAX_FOOD),
      guards: new Uint16Array(GUARD_COUNT),
      from: new Uint8Array(MAX_FOOD),
      count: 0,
      plants: 0,
      /** Pieces of food ever made, which numbers each one. */
      made: 0,
    };

    // Nutrient field: tileable fBm so the wrap-around arena has no seam.
    this.fieldCols = Math.round(this.width / FIELD_CELL);
    this.fieldRows = Math.round(this.height / FIELD_CELL);
    this.field = new Float32Array(this.fieldCols * this.fieldRows);
    const noise = createNoise2D(root.fork("field"));
    const W = this.width;
    const H = this.height;
    const f = 1 / 420;
    /** @param {number} x @param {number} y */
    const raw = (x, y) => fbm(noise, x * f, y * f, { octaves: 4 });
    let min = Infinity;
    let max = -Infinity;
    for (let j = 0; j < this.fieldRows; j++) {
      for (let i = 0; i < this.fieldCols; i++) {
        const x = (i + 0.5) * FIELD_CELL;
        const y = (j + 0.5) * FIELD_CELL;
        const u = x / W;
        const v = y / H;
        // Blend four offset copies so the field tiles seamlessly in both directions.
        const n =
          raw(x, y) * (1 - u) * (1 - v) + raw(x - W, y) * u * (1 - v) + raw(x, y - H) * (1 - u) * v + raw(x - W, y - H) * u * v;
        this.field[j * this.fieldCols + i] = n;
        min = Math.min(min, n);
        max = Math.max(max, n);
      }
    }
    for (let k = 0; k < this.field.length; k++) {
      // The field is stored as 32-bit floats, so a value can round just below the 64-bit minimum:
      // clamp, or the cube-ish power below turns it into NaN.
      const t = Math.max(0, Math.min(1, (this.field[k] - min) / (max - min)));
      // Patchy: rich blooms separated by poorer water.
      this.field[k] = Math.pow(t, 1.6) * (0.4 + 0.6 * environment.nutrients) + 0.04;
    }
    // Each place has its own water: rich in the weed bed, washed poor over the sand flats.
    for (let j = 0; j < this.fieldRows; j++) {
      for (let i = 0; i < this.fieldCols; i++) {
        this.field[j * this.fieldCols + i] *= this.terrain.habitats.blend(HABITAT_NUTRIENTS, (i + 0.5) * FIELD_CELL, (j + 0.5) * FIELD_CELL);
      }
    }

    this.time = 0;
    this.ticks = 0;
    this.stats = {
      births: 0,
      deaths: 0,
      kills: 0,
      starved: 0,
      agedOut: 0,
      /** Times the player chose to start over. */
      gaveUp: 0,
      maxGeneration: 0,
      immigrants: 0,
      fragmentsReleased: 0,
      fragmentsTaken: 0,
      fragmentsSpliced: 0,
      engulfed: 0,
      darts: 0,
      clouds: 0,
      poisoned: 0,
      pricks: 0,
      jets: 0,
      lunges: 0,
      grabs: 0,
      /** Times a hunter caught a scent of prey (see `sniff`), and how many of those trails led to the player. */
      sniffs: 0,
      sniffsOfPlayer: 0,
    };
    /** Moments worth seeing or hearing, for renderers and audio only. */
    this.effects = new EffectLog((id) => {
      const slot = this.agents.slotOf(id);
      return slot >= 0 ? this.agents.z[slot] : -1;
    });
    /** Per slot: seconds left recoiling from spines, and when the last bite effect was logged. */
    this.recoil = new Float64Array(capacity);
    /** Per slot: seconds until darts are ready, seconds left paralysed, seconds until toxin is ready. */
    this.reload = new Float64Array(capacity);
    /** Per slot: seconds until front spines can wound again. */
    this.prickReload = new Float64Array(capacity);
    /** Per slot: seconds until the jet has refilled, and stage time of the last jump (for drawing). */
    this.jetReload = new Float64Array(capacity);
    this.lastJet = new Float64Array(capacity).fill(-Infinity);
    this.paralysed = new Float64Array(capacity);
    this.toxinCooldown = new Float64Array(capacity);
    /** Toxin clouds in the water. */
    this.clouds = new CloudPool();
    /** Per slot: seconds a hunter has left swallowing its last mouthful. */
    this.handling = new Float64Array(capacity);
    /** Per slot: seconds of escape reflex left after being bitten. */
    this.startled = new Float64Array(capacity);
    /** Per slot: seconds of flight left after a threat fades (see `FLEE_HOLD`), and the way it last fled. */
    this.fleeHold = new Float64Array(capacity);
    this.fleeDX = new Float64Array(capacity);
    this.fleeDY = new Float64Array(capacity);
    /** Per slot: 1 while a cell wanders, its wandering heading kept in `agents.wander`, and how it curves. */
    this.wandering = new Uint8Array(capacity);
    this.wanderTurn = new Float64Array(capacity);
    /** Per slot: when a hunter next sniffs for prey, and 1 while it follows a scent (see `SCENT_REACH`). */
    this.scentAt = new Float64Array(capacity);
    this.scenting = new Uint8Array(capacity);
    /** When hunters sniff and how true they aim, on their own stream so other draws are not shifted. */
    this.scentRng = root.fork("scent");
    /** How swimming algae turn, on their own stream. */
    this.swimmerRng = root.fork("swimmers");
    /** Where wild daughters' new parts grow and how their layouts drift (see `fitLayout`), on their own stream. */
    this.layoutRng = root.fork("layout");
    /** Per slot: when it last ate (see `LINGER_TIME`). */
    this.lastMeal = new Float64Array(capacity).fill(-Infinity);
    /** Per slot: seconds until it can lunge again, and left of a lunge under way. */
    this.lungeReload = new Float64Array(capacity);
    this.lunging = new Float64Array(capacity);
    /**
     * Per slot: seconds until its tentacles can seize again; what they hold (slot and id, 0 for nothing), for
     * how long yet, and the side of the body it is drawn to; and the id of the body holding this one, 0 for none.
     */
    this.grabReload = new Float64Array(capacity);
    this.holdSlot = new Int32Array(capacity);
    this.holdId = new Int32Array(capacity);
    this.holdLeft = new Float64Array(capacity);
    this.holdAt = new Float64Array(capacity);
    this.heldBy = new Int32Array(capacity);
    /** Where a spore with the player's genome drifts in, when the player has no relative left. */
    this.respawnRng = root.fork("respawn");
    /** Upwellings of nutrients that come and go (see `blooms.js`), on their own stream. */
    this.blooms = new Blooms();
    this.bloomRng = root.fork("blooms");
    /** Where blooms prefer to well up (see `bloomWorld.startAt`), on its own stream. */
    this.bloomPlaceRng = root.fork("bloom-place");
    /** What the blooms ask of the pool; made once, so the tick allocates nothing. */
    this.bloomWorld = {
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      /** @param {number} x @param {number} y @returns {[number, number]} */
      flowAt: (x, y) => {
        this.waterAt(x, y, this.bloomFlow);
        return /** @type {[number, number]} */ (/** @type {unknown} */ (this.bloomFlow));
      },
      /** @param {number} x @param {number} y */
      sproutAt: (x, y) => this.addPlantAt(x, y),
      /**
       * A bloom wells up away from the rocks, mostly in the open water, where plankton blooms belong.
       * @param {Rng} rng @returns {[number, number]}
       */
      startAt: (rng) => {
        let x = rng.next() * ARENA_WIDTH;
        let y = rng.next() * ARENA_HEIGHT;
        // Whether a spot suits a bloom is drawn on its own stream, so the blooms' own draws are not shifted.
        const habitats = this.terrain.habitats;
        const suits = () => this.bloomPlaceRng.next() <= 0.15 + 0.85 * habitats.weight(HABITAT.open, x, y);
        for (let tries = 0; tries < 12 && (this.terrain.rockGap(x, y) < 60 || !suits()); tries++) {
          x = rng.next() * ARENA_WIDTH;
          y = rng.next() * ARENA_HEIGHT;
        }
        return /** @type {[number, number]} */ ([x, y]);
      },
    };
    this.bloomFlow = new Float64Array(2);
    /** Newcomers of founding species that have nearly died out (see `openSea`). */
    this.speciesRng = root.fork("species");
    /** Scratch: living cells per lineage label. */
    this.lineageCount = new Int32Array(GIANT_LINEAGE + 1);
    /** The regions each founding species calls home, by lineage label (see `homePoint`). */
    this.homes = FOUNDERS.map((f) => (f.home === undefined ? [] : this.terrain.habitats.regionsOf(f.home)));
    /** Cells of the player's own kind (within STRAIN_DISTANCE of its genome), refreshed every second. */
    this.kin = 0;
    /** The nearest hunter that would take the player's body on (`hunts`), or -1; refreshed every tick. */
    this.dangerSlot = -1;
    this.dangerDist = Infinity;
    this.dangerQuietSince = 0;
    /** How many cells fill each role, refreshed once a simulated second. */
    this.giants = 0;
    this.hunters = 0;
    this.armed = 0;
    this.openSeaTimer = 0;
    /** Loose gene fragments in the water, and those each cell carries. */
    this.fragments = new FragmentPool();
    this.held = new HeldFragments(capacity);
    /** Scratch for fragments carried over from a parent to her first daughter. */
    this.keptGene = new Int8Array(HELD_SLOTS);
    this.keptValue = new Float32Array(HELD_SLOTS);
    this.keptFrom = new Uint8Array(HELD_SLOTS);
    /** Population-mean genome, refreshed once a simulated second: fragments carry what is unusual. */
    this.meanGenome = new Float64Array(GENE_COUNT);
    this.meanAt = -Infinity;
    /** Id of the cell the player controls; 0 when none. */
    this.playerId = 0;
    /** When true the player's cell steers itself and divides without asking. */
    this.autopilot = false;
    /**
     * When true (as in the game), the player's cell drifts whenever the player is not steering it, as
     * Spore's cells do; when false it falls back on the same instincts as every other cell (feed, flee,
     * wander), which headless tools use to stand in for a sensible player.
     */
    this.playerDrifts = false;
    /**
     * Whether depth separates the pool (phase 1 of docs/log/2026-12-18-one-climb-plan.md): bodies and food
     * interact only where their depths meet (`meets` in depth.js). On since 2026-12-22 (`?depth=0` turns it
     * off, for comparing); depths are kept either way, so changing it mid-game is safe.
     */
    this.depthLayers = depth;
    /** Player steering: a direction (not necessarily unit) and whether it is held. */
    this.input = { x: 0, y: 0, active: false, sprint: false };
    /** Abilities the player has asked for, used at the start of the next tick. */
    this.requests = { dart: false, toxin: false, jet: false, lunge: false, grab: false };
    /** The outcome of the player's last ability request, for the HUD. */
    this.lastAbility = { kind: "", ok: false, reason: "", time: -Infinity };
    /** The player's call for a mate, which opens the Cell editor when the two meet (see `callMate`). */
    this.courtship = new Courtship();
    /** Slot of the mate answering the player this tick, or -1. */
    this.mateAt = -1;
    /** Stage time the player's line last grew a size tier. */
    this.grewAt = -Infinity;
    /** Which relative answers, from where, and what is its own in it: on its own stream. */
    this.mateRng = root.fork("mate");
    this.shedRng = root.fork("shed");
    /** Scraps of the dead drifting down (`addScrap`), on their own stream. */
    this.scrapRng = root.fork("scraps");
    this.scrapShare = SCRAP_SHARE[/** @type {keyof typeof SCRAP_SHARE} */ (way ?? "herbivore")];
    /** Stage time the next gene is shed near the player (`shedNear`). */
    this.shedAt = SHED_EVERY[0];
    /**
     * Meals the player's body has eaten since it last grew, filling the growth bar (see `barShare`): when it is
     * full, the line grows a size tier there in the pool.
     */
    this.barMeals = 0;
    /**
     * What the line's broods have thrown up since the editor last opened, kept for it (see `designs.js`).
     * @type {import("./designs.js").Offer[]}
     */
    this.offers = [];
    /**
     * The Cell editor's moment, while it is open: the stage waits for the player.
     * @type {PendingDesign | null}
     */
    this.design = null;
    /** @type {StageEvent[]} */
    this.events = [];
    /** @type {number[]} */
    this.births = [];
    this.immigrantTimer = 0;
    /** Stage time the player's cell was last bitten, for the HUD. */
    this.playerHurtAt = -Infinity;
    /** When the player's cell last touched a rock, and last grazed biofilm from one (stage time). */
    this.playerRockAt = -Infinity;
    this.playerGrazedAt = -Infinity;
    /** When the last grazing effect was logged, so a grazing cell is a gentle trickle, not a stream. */
    this.grazeFxAt = -Infinity;
    /** What last hurt the player: "spines" when it met spines (its own doing, mostly), "held" when tentacles seized it, "nibble" when a hunter
     * too small to bite its whole body nibbled it, "attack" otherwise. */
    /** @type {"spines" | "attack" | "nibble" | "held"} */
    this.playerHurtBy = "attack";
    /** The player's genome as last seen, so a successor can be its closest relative. */
    this.lastPlayerGenome = new Float32Array(GENE_COUNT);
    /** The player's layout as last seen, so a spore comes back laid out as the player left it. */
    this.lastPlayerLayout = new Float32Array(LAYOUT_SIZE);
    this.lastPlayerX = this.width / 2;
    /** Set while the player starts over, so the HUD tells a chosen restart from a death. */
    this.givingUp = false;
    this.lastPlayerY = this.height / 2;

    const spawnRng = root.fork("spawn");
    // The primordial pool is a handful of founding species, each made for a niche (see `FOUNDERS`); the
    // player's cell and the giants take the first and last places below.
    const roster = options.genomes ? null : founderRoster(population);
    const start = options.genomes ?? (roster ?? []).map((f) => founderGenome(spawnRng, f));
    /** Each starting cell's lineage label: its founding species, the giants', or none for the player. */
    const lineages = start.map((_, k) => (roster ? lineageOf(roster[k]) : 0));
    if (!options.genomes && start.length > 0) {
      // The player begins as one unremarkable grazer, alone in a rich spot as in Spore, so the first
      // minutes teach rather than punish: close to the designed default genome, which can feed itself,
      // and a little way up the climb towards bonding.
      const first = randomGenome(spawnRng, 0.08);
      first[G.limbs] = 0;
      first[G.landAdapt] = 0;
      first[G.sessility] = 0;
      first[G.diet] = Math.min(first[G.diet], 0.25);
      // A fair start (2026-12-15): one flagellum and cilia at least those of a typical founder, so the
      // player begins able to swim and filter-feed with the pool rather than in its slowest third. One,
      // not two: a tiny cell with two outswam every hunter in the pool, so nothing could catch it; with
      // one it swims about as fast as a Stalker, and a second is a step its line can evolve.
      first[G.flagella] = Math.min(0.39, Math.max(first[G.flagella], 0.3));
      first[G.cilia] = Math.max(first[G.cilia], 0.5);
      // No weapons yet: darts and toxin are for the lineage to evolve, or gain from gene fragments.
      first[G.extrusomes] = Math.min(first[G.extrusomes], 0.12);
      first[G.toxin] = Math.min(first[G.toxin], 0.12);
      first[G.jet] = Math.min(first[G.jet], 0.12);
      first[G.size] = START_SIZE;
      first[G.adhesion] = START_ADHESION;
      // The way of living the player chose to begin with, if they did (`ways.js`).
      if (way) beginAs(first, way);
      paintStart(first, root.fork("start-paint"));
      start[0] = first;
      lineages[0] = 0;
    }
    if (!options.genomes) {
      // A few giants: large, slow-breeding predators that the small must flee or outgrow.
      const giants = Math.min(Math.floor(start.length / CELLS_PER_GIANT), start.length - 1);
      for (let k = 0; k < giants; k++) {
        start[start.length - 1 - k] = giantGenome(spawnRng);
        lineages[start.length - 1 - k] = GIANT_LINEAGE;
      }
    }
    const [homeX, homeY] = this.richPoint(spawnRng);
    for (let k = 0; k < start.length; k++) {
      const [x, y] = k === 0 ? [homeX + spawnRng.range(-60, 60), homeY + spawnRng.range(-60, 60)] : this.homePoint(spawnRng, lineages[k]);
      const slot = this.agents.spawn(start[k], { x, y, heading: spawnRng.range(-Math.PI, Math.PI), energy: 0, lineage: lineages[k] });
      this.agents.energy[slot] = this.agents.reproduceAt[slot] * (k === 0 ? 0.6 : spawnRng.range(0.35, 0.65));
      // Every body matches its stores: a cell part-way to dividing is part-grown.
      this.agents.setGrowth(slot, growthTarget(this.agents.energy[slot], this.agents.reproduceAt[slot]));
      if (k === 0) this.playerId = this.agents.id[slot];
    }
    // The player's first cell starts in the open sea and out of a hunter's reach, if the pool has such a
    // place near home; the search has its own stream, so no other cell's start moves.
    if (this.playerId) {
      const me = this.agents.slotOf(this.playerId);
      const startRng = root.fork("start");
      const r = this.agents.radius[me];
      const [x, y] = this.arrival(this.agents.x[me], this.agents.y[me], r, this.agents.adultRadius[me], () =>
        this.nearestClear(wrapCoord(homeX + startRng.range(-400, 400), this.width), wrapCoord(homeY + startRng.range(-400, 400), this.height), r),
      );
      this.agents.x[me] = x;
      this.agents.y[me] = y;
    }
    for (let k = 0; k < 1200 / ALGAE_RICHNESS; k++) this.addPlant(spawnRng);
    // The pool's first algae were always there: none grows in.
    this.food.born.fill(-1e9);
  }

  // -------------------------------------------------------------------------------------------
  // Environment
  // -------------------------------------------------------------------------------------------

  /**
   * Nutrient richness at a point: the pool's fixed field and whatever blooms are welling up there.
   * @param {number} x
   * @param {number} y
   */
  nutrientAt(x, y) {
    return this.fieldNutrientAt(x, y) + this.blooms.nutrientAt(x, y, this.width, this.height);
  }

  /**
   * The pool's fixed nutrient field at a point, bilinear on its grid, without the blooms: what the water's
   * baked colour shows (the blooms are drawn over it).
   * @param {number} x
   * @param {number} y
   */
  fieldNutrientAt(x, y) {
    const fx = wrapCoord(x, this.width) / FIELD_CELL - 0.5;
    const fy = wrapCoord(y, this.height) / FIELD_CELL - 0.5;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    const tx = fx - i0;
    const ty = fy - j0;
    const C = this.fieldCols;
    const R = this.fieldRows;
    const i1 = (((i0 + 1) % C) + C) % C;
    const j1 = (((j0 + 1) % R) + R) % R;
    const ia = ((i0 % C) + C) % C;
    const ja = ((j0 % R) + R) % R;
    const a = this.field[ja * C + ia];
    const b = this.field[ja * C + i1];
    const c = this.field[j1 * C + ia];
    const d = this.field[j1 * C + i1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }

  /**
   * A random point, biased towards rich water.
   * @param {Rng} rng
   * @returns {[number, number]}
   */
  richPoint(rng) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = rng.next() * this.width;
      y = rng.next() * this.height;
      if (rng.next() < this.nutrientAt(x, y) * 1.3) break;
    }
    return [x, y];
  }

  /**
   * Where a founder or a newcomer of a lineage starts: in its own kind of place, where the pool has one, or
   * in rich water. Only its start is chosen for it; where its line goes from there is its own affair.
   * @param {Rng} rng
   * @param {number} lineage see `AgentStore.lineage`
   * @returns {[number, number]}
   */
  homePoint(rng, lineage) {
    const homes = this.homes[lineage - 1];
    if (homes?.length) {
      const at = this.terrain.habitats.pointIn(rng, homes[rng.int(0, homes.length)], HOME_REACH, 0.7);
      if (at) return at;
    }
    return this.richPoint(rng);
  }

  /**
   * A random point biased towards rich water, at least some distance from a place (if a few tries allow).
   * @param {Rng} rng
   * @param {number} x
   * @param {number} y
   * @param {number} distance
   * @returns {[number, number]}
   */
  pointAwayFrom(rng, x, y, distance) {
    let point = this.richPoint(rng);
    for (let tries = 0; tries < 8; tries++) {
      const dx = wrapDelta(point[0] - x, this.width);
      const dy = wrapDelta(point[1] - y, this.height);
      if (dx * dx + dy * dy > distance * distance) break;
      point = this.richPoint(rng);
    }
    return point;
  }

  /**
   * Whether a body of radius r could be set down here without landing on a cell.
   * @param {number} x
   * @param {number} y
   * @param {number} r
   */
  isClear(x, y, r) {
    const A = this.agents;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      const min = A.radius[i] + r + CLEARANCE;
      const dx = wrapDelta(A.x[i] - x, this.width);
      const dy = wrapDelta(A.y[i] - y, this.height);
      if (dx * dx + dy * dy < min * min) return false;
    }
    return true;
  }

  /**
   * A rich point, away from a place, where a newcomer of radius r lands in open water.
   * @param {Rng} rng
   * @param {number} x
   * @param {number} y
   * @param {number} distance
   * @param {number} r
   * @returns {[number, number]}
   */
  clearPointAwayFrom(rng, x, y, distance, r) {
    let point = this.pointAwayFrom(rng, x, y, distance);
    for (let tries = 0; tries < 24 && !this.isClear(point[0], point[1], r); tries++) point = this.pointAwayFrom(rng, x, y, distance);
    return this.nearestClear(point[0], point[1], r);
  }

  /**
   * The nearest open water to a point, searched outwards in rings; the point itself if nothing is clear.
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @returns {[number, number]}
   */
  nearestClear(x, y, r) {
    if (this.isClear(x, y, r)) return [x, y];
    for (let ring = 1; ring <= 40; ring++) {
      const d = ring * 12;
      const steps = 8 + ring * 2;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        const px = wrapCoord(x + Math.cos(a) * d, this.width);
        const py = wrapCoord(y + Math.sin(a) * d, this.height);
        if (this.isClear(px, py, r)) return [px, py];
      }
    }
    return [x, y];
  }

  /** @param {Rng} rng */
  addPlant(rng) {
    // Algae sprout in rich water, more where it is sunlit, and never inside a rock.
    let [x, y] = this.richPoint(rng);
    for (let tries = 0; tries < 3 && (rng.next() > 0.4 + 0.6 * this.terrain.lightAt(x, y) || this.terrain.rockGap(x, y) < 3); tries++) {
      [x, y] = this.richPoint(rng);
    }
    if (this.terrain.rockGap(x, y) < 3) return;
    this.addPlantAt(x, y);
    if (this.scrapShare > 0 && this.scrapRng.chance(this.scrapShare)) this.addScrap(this.scrapRng);
  }

  /**
   * A scrap of something dead comes down through the water, as marine snow does: meat enough for a line that lives
   * on it to find its feet before it can catch much.
   * @param {Rng} rng
   */
  addScrap(rng) {
    const x = rng.next() * this.width;
    const y = rng.next() * this.height;
    if (this.terrain.rockGap(x, y) < 3) return;
    const size = FOOD_CLASSES[rng.int(0, 2)];
    this.addMeat(x, y, size.energy * SCRAP_RICH, rng.range(-15, 20), -1, 0, 0, foodDepth(size.r, rng.next()));
  }

  /**
   * A new piece of algae at a point (sized by chance), guarded as the place's staple is (`staples.js`).
   * @param {number} x
   * @param {number} y
   * @param {number} [guard] what guards it (default: as the place and chance have it)
   */
  addPlantAt(x, y, guard = -1) {
    const food = this.food;
    if (food.count >= MAX_FOOD || food.plants >= MAX_PLANTS) return;
    x = wrapCoord(x, this.width);
    y = wrapCoord(y, this.height);
    if (this.terrain.rockGap(x, y) < 3) return;
    const k = food.count++;
    const size = FOOD_CLASSES[foodClass(this.foodRng.next(), this.depthLayers ? LAYERED_SHARES : null)];
    if (guard < 0) guard = size.r >= GUARDED_FROM && size.r < COLONIAL_R ? guardOf(this.terrain.habitats, x, y, hashUnit(food.made ^ 0x2c1b3c6d), food.guards) : GUARD.none;
    // A mat of bacteria sits still, whatever its size.
    const swims = size.swims && guard === GUARD.none;
    const energy = size.energy * (STAPLES[guard]?.rich ?? 1);
    food.guard[k] = guard;
    food.guards[guard]++;
    food.x[k] = x;
    food.y[k] = y;
    food.energy[k] = energy;
    food.kind[k] = 0;
    food.seed[k] = food.made++;
    food.born[k] = this.time;
    food.tint[k] = 0;
    food.full[k] = energy;
    food.r[k] = size.r;
    food.z[k] = foodDepth(size.r, hashUnit(food.seed[k]));
    food.vx[k] = food.vy[k] = 0;
    food.swims[k] = swims ? 1 : 0;
    food.heading[k] = swims ? this.swimmerRng.next() * Math.PI * 2 : 0;
    food.gene[k] = -1;
    food.bite[k] = 0;
    if (guard === GUARD.none) food.plants++;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} energy
   * @param {number} [hue] of the cell it came from, in degrees, for drawing
   * @param {number} [gene] a gene the piece carries from that cell, -1 for none
   * @param {number} [allele] that gene's value
   * @param {number} [from] what kind of cell it came from (a fragment source)
   * @param {number} [z] the depth it was made at
   * @param {number} [bite] the diet gene of the hunter it came from, 0 for any other's
   */
  addMeat(x, y, energy, hue = 0, gene = -1, allele = 0, from = 0, z = 0, bite = 0) {
    const food = this.food;
    if (food.count >= MAX_FOOD) return;
    const k = food.count++;
    food.x[k] = wrapCoord(x, this.width);
    food.y[k] = wrapCoord(y, this.height);
    food.energy[k] = energy;
    food.kind[k] = 1;
    food.seed[k] = food.made++;
    food.tint[k] = hue;
    food.full[k] = energy;
    food.r[k] = 0;
    food.guard[k] = GUARD.none;
    food.z[k] = z;
    food.vx[k] = food.vy[k] = 0;
    food.swims[k] = 0;
    food.gene[k] = gene;
    food.allele[k] = allele;
    food.bite[k] = bite;
    food.from[k] = from;
  }

  // -------------------------------------------------------------------------------------------
  // Simulation
  // -------------------------------------------------------------------------------------------

  /** Seconds-per-second multiplier on metabolism from water temperature. */
  get metabolicRate() {
    return (0.6 + 0.8 * this.env.temperature) * ENERGY_PACE * RESTING_BURN;
  }

  /**
   * Advance one fixed tick. Returns false while the Cell editor is open, waiting for the player.
   * @param {number} dt seconds
   */
  tick(dt) {
    if (this.design) return false;
    const A = this.agents;
    this.ticks++;
    this.time += dt;

    for (let i = 0; i < A.highWater; i++) {
      A.prevX[i] = A.x[i];
      A.prevY[i] = A.y[i];
    }
    // The water carries everything adrift in it; cells are carried as they swim (in `steer`).
    this.flow.setTime(this.time);
    this.water.z = this.depthLayers && this.playerSlot >= 0 ? A.z[this.playerSlot] : 0;
    this.drift(this.food.x, this.food.y, this.food.count, dt, this.food.z, this.food.guard);
    this.drift(this.fragments.x, this.fragments.y, this.fragments.count, dt);
    this.drift(this.clouds.x, this.clouds.y, this.clouds.count, dt, this.clouds.z);
    if (this.terrain.ventCount > 0) {
      this.plumeDrift(this.food.x, this.food.y, this.food.count, dt, this.food.guard);
      this.plumeDrift(this.fragments.x, this.fragments.y, this.fragments.count, dt);
      this.plumeDrift(this.clouds.x, this.clouds.y, this.clouds.count, dt);
    }
    this.glideFood(dt);
    if (this.shells) {
      this.shells.layered = this.depthLayers;
      this.shells.tick(dt, this.waterAtDepth, this.terrain);
    }
    this.terrain.update(dt);
    this.settleFood();

    if (this.time - this.meanAt >= 1) this.refreshMeanGenome();

    this.blooms.update(dt, this.bloomRng, this.bloomWorld);
    // Algae grow faster in warm, rich water.
    // Logistic: sprouting slows as the water fills with algae.
    const room = Math.max(0, 1 - this.food.plants / PLANT_CAPACITY);
    const growth = (50 / ALGAE_RICHNESS) * ALGAE_GROWTH * ENERGY_PACE * (0.4 + 0.6 * this.env.nutrients) * (0.5 + this.env.temperature) * room * dt;
    const sprouts = Math.floor(growth + this.rng.next());
    for (let k = 0; k < sprouts; k++) this.addPlant(this.rng);
    // Mineral water feeds a bloom around each vent.
    const T = this.terrain;
    for (let v = 0; v < T.ventCount; v++) {
      const near = Math.floor((VENT_SPROUT / ALGAE_RICHNESS) * ALGAE_GROWTH * T.ventPower[v] * room * dt + this.rng.next());
      for (let k = 0; k < near; k++) {
        const a = this.rng.range(0, Math.PI * 2);
        const mat = this.rng.next() < VENT_MATS && this.food.guards[GUARD.hot] < /** @type {import("./staples.js").Staple} */ (STAPLES[GUARD.hot]).most;
        const d = VENT_CORE * T.ventShape(v, a) * (mat ? 0.4 + 0.6 * this.rng.next() : 1) + (mat ? 0 : Math.abs(this.rng.normal()) * 90);
        this.addPlantAt(T.ventX[v] + Math.cos(a) * d, T.ventY[v] + Math.sin(a) * d, mat ? GUARD.hot : -1);
      }
    }

    let n = 0;
    for (let i = 0; i < A.highWater; i++) if (A.alive[i]) this.active[n++] = i;
    this.agentGrid.build(this.active, n, A.x, A.y);
    this.swimAlgae(dt);
    this.foodGrid.build(this.foodIds, this.food.count, this.food.x, this.food.y);

    this.births.length = 0;
    for (let i = 0; i < A.highWater; i++) {
      if (this.recoil[i] > 0) this.recoil[i] -= dt;
      if (this.prickReload[i] > 0) this.prickReload[i] -= dt;
      if (this.jetReload[i] > 0) this.jetReload[i] -= dt;
      if (this.reload[i] > 0) this.reload[i] -= dt;
      if (this.paralysed[i] > 0) this.paralysed[i] -= dt;
      if (this.handling[i] > 0) this.handling[i] -= dt;
      if (this.startled[i] > 0) this.startled[i] -= dt;
      if (this.fleeHold[i] > 0) this.fleeHold[i] -= dt;
      if (this.toxinCooldown[i] > 0) this.toxinCooldown[i] -= dt;
      if (this.lungeReload[i] > 0) this.lungeReload[i] -= dt;
      if (this.lunging[i] > 0) this.lunging[i] -= dt;
      if (this.grabReload[i] > 0) this.grabReload[i] -= dt;
    }
    this.clouds.update(dt);
    this.useRequestedAbilities();
    const met = this.metabolicRate;
    this.mateAt = this.courtship.calling ? this.mateSlot : -1;
    for (let k = 0; k < n; k++) {
      const i = this.active[k];
      if (A.alive[i]) this.updateCell(i, dt, met);
    }
    this.holdFast(dt);
    this.grow(dt);
    this.fragments.update(dt);
    if (this.time >= this.shedAt) this.shedNear();
    const live = this.separate(n);
    this.stirWater(live, dt);
    this.collideRocks();
    this.separateFood(live);
    // Eaten food is cleared only now, so the food grid stays valid for the collisions above.
    this.decayFood(dt);
    for (const slot of this.births) {
      // A full pool has no room for a daughter: the cell waits, stores full, rather than lose one.
      if (!A.alive[slot] || A.energy[slot] < A.reproduceAt[slot] || A.room < 1) continue;
      // The player decides when to divide (below).
      if (A.id[slot] === this.playerId && !this.autopilot) continue;
      // A full pool holds off wild divisions until deaths open room.
      if (A.count >= this.room) continue;
      // A body of many cells has young and lives on.
      if (A.cells[slot] > 1) {
        const young = this.mutateWild(A.genome(slot));
        this.spliceByChance(slot, young);
        placeByChance(A.genome(slot), young, this.partRng);
        this.bear(slot, young);
        continue;
      }
      const a = this.mutateWild(A.genome(slot));
      const b = this.mutateWild(A.genome(slot));
      const kept = this.spliceByChance(slot, a);
      this.spliceByChance(slot, b);
      placeByChance(A.genome(slot), b, this.partRng);
      placeByChance(A.genome(slot), a, this.partRng);
      // Fragments the first daughter did not splice in stay with her as plasmids.
      for (let k = 0; k < HELD_SLOTS; k++) this.keptGene[k] = kept & (1 << k) ? this.held.gene[slot * HELD_SLOTS + k] : -1;
      this.keptValue.set(this.held.value.subarray(slot * HELD_SLOTS, (slot + 1) * HELD_SLOTS));
      this.keptFrom.set(this.held.from.subarray(slot * HELD_SLOTS, (slot + 1) * HELD_SLOTS));
      const [first] = this.divide(slot, a, b);
      if (first >= 0) {
        for (let k = 0; k < HELD_SLOTS; k++) {
          if (this.keptGene[k] >= 0) {
            this.held.take(first, this.keptGene[k], this.keptValue[k], /** @type {import("./fragments.js").Source} */ (this.keptFrom[k]));
          }
        }
      }
    }
    this.notePlayerReady();
    this.ensurePlayer();
    this.court(dt);
    this.immigration(dt);
    this.openSea(dt);
    this.noteDanger();
    this.noteClimb();
    this.checkGoal();
    return true;
  }

  /**
   * The player's cell divides by itself once its stores reach what dividing needs, keeping its broods' news for
   * the Cell editor; with the growth bar full, its daughter is a size tier bigger, there in the pool.
   */
  notePlayerReady() {
    const A = this.agents;
    const me = this.autopilot ? -1 : this.playerSlot;
    if (me < 0 || this.design || A.energy[me] < A.reproduceAt[me] || A.room < 1) return;
    if (A.cells[me] > 1) this.playerBears(me);
    else this.divideOnward(me);
    // Tools that play without a person have no mate to swim to: chance designs the line as the bar fills.
    const now = this.playerSlot;
    if (!this.playerDrifts && now >= 0 && this.grewAt === this.time) this.openDesign(now);
  }

  /**
   * Call for a mate, or stop calling. A relative of the player's line some way off answers and swims slowly this
   * way; none in the pool, one drifts in from the open sea. Touching it for a moment opens the Cell editor.
   * @param {boolean} [on] default: the opposite of now
   * @returns {boolean} whether the player is now calling
   */
  callMate(on = !this.courtship.calling) {
    const C = this.courtship;
    if (!on) {
      C.end();
      return false;
    }
    const me = this.playerSlot;
    if (C.calling || me < 0 || this.design || this.time < C.restUntil) return C.calling;
    C.calling = true;
    C.since = this.time;
    C.together = 0;
    this.answer(me);
    return true;
  }

  /** Slot of the mate that answered the player's call, or -1. */
  get mateSlot() {
    return this.courtship.mateId ? this.agents.slotOf(this.courtship.mateId) : -1;
  }

  /**
   * Find who answers the player's call: the nearest free relative in its own layer of the water that is far enough
   * off to be a trip (`MATE_FROM`), else one that drifts in from the open sea.
   * @param {number} me the player's slot
   */
  answer(me) {
    const A = this.agents;
    const C = this.courtship;
    const lacks = this.lacksForTissue(me);
    let best = -1;
    let bestD = MATE_TO;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || i === me || A.lineage[i] !== 0 || !meets(A.restZ[i], A.restZ[me])) continue;
      if (geneticDistance(A.genome(me), A.genome(i)) > RELATIVE_DISTANCE) continue;
      // To a line held at Large, only one that can help it on is an answer.
      if (lacks.length > 0 && !lacks.some(([g, need]) => A.genomes[i * GENE_COUNT + g] >= need)) continue;
      const d = Math.hypot(wrapDelta(A.x[i] - A.x[me], this.width), wrapDelta(A.y[i] - A.y[me], this.height));
      if (d >= MATE_FROM && d < bestD) {
        best = i;
        bestD = d;
      }
    }
    if (best < 0) best = this.driftingMate(me);
    C.mateId = best >= 0 ? A.id[best] : 0;
    if (best >= 0) this.events.push({ type: "mate-answers", x: A.x[best], y: A.y[best] });
    else C.end();
  }

  /**
   * What a line grown as big as one cell can be still lacks to become many: the genes tissue needs that fall short,
   * and what each needs. Empty for a smaller line, whose way on is to eat.
   * @param {number} slot
   * @returns {[number, number][]}
   */
  lacksForTissue(slot) {
    const A = this.agents;
    if (A.cells[slot] > 1 || tierOf(SIZE_TIERS, A.adultRadius[slot]) < TISSUE_TIER - 1) return [];
    const g = A.genome(slot);
    return /** @type {[number, number][]} */ ([[G.adhesion, TISSUE_ADHESION], [G.differentiation, TISSUE_DIFF]]).filter(([gene, need]) => g[gene] < need);
  }

  /**
   * A relative of the player's line drifting in from the open sea: its genome a few mutations on, as a line that
   * has lived elsewhere is, and its size the same, so it lives in the player's own layer.
   * @param {number} me the player's slot
   * @returns {number} its slot, or -1 when the pool is full
   */
  driftingMate(me) {
    const A = this.agents;
    const rng = this.mateRng;
    const genome = new Float32Array(A.genome(me));
    const keep = [G.size, G.adhesion, G.differentiation, G.chlorophyll].map((g) => /** @type {[number, number]} */ ([g, genome[g]]));
    /** @type {Genome} */
    let mate = genome;
    for (let k = 0; k < 3; k++) mate = mutate(mate, rng, { theme: rng.int(0, THEMES.length) });
    for (const [g, v] of keep) mate[g] = v;
    // One that has lived deep at this size is part of the way to being many: it has one of the two genes the line lacks.
    const lacks = this.lacksForTissue(me);
    if (lacks.length > 0) {
      const [g, need] = lacks[rng.int(0, lacks.length)];
      mate[g] = Math.min(1, need + rng.range(0.02, 0.1));
    }
    const r = A.radius[me];
    /** @type {[number, number] | null} */
    let at = null;
    let calm = Infinity;
    for (let k = 0; k < 16; k++) {
      const a = rng.range(-Math.PI, Math.PI);
      const d = rng.range(MATE_FROM, MATE_TO);
      const place = this.nearestClear(wrapCoord(A.x[me] + Math.cos(a) * d, this.width), wrapCoord(A.y[me] + Math.sin(a) * d, this.height), r);
      if (!this.terrain.inOpenSea(place[0], place[1], A.adultRadius[me])) continue;
      const m = this.menaceAt(place[0], place[1], r, ARRIVE_CLEAR / 2);
      if (m >= calm) continue;
      calm = m;
      at = place;
      if (m === 0) break;
    }
    if (!at) return -1;
    const layout = new Float32Array(/** @type {Float32Array} */ (A.layout(me)));
    fitLayout(layout, A.genome(me), mate, rng, false);
    const slot = A.spawn(mate, { x: at[0], y: at[1], heading: rng.range(-Math.PI, Math.PI), energy: 0, growth: A.growth[me], layout });
    if (slot >= 0) A.energy[slot] = A.reproduceAt[slot] * 0.6;
    return slot;
  }

  /**
   * The player's call, a tick on: the mate still there and still in reach of its layer, and the two together long
   * enough to trade genes, which opens the Cell editor.
   * @param {number} dt
   */
  court(dt) {
    const C = this.courtship;
    if (!C.calling || this.design) return;
    const A = this.agents;
    const me = this.playerSlot;
    if (me < 0) return;
    const mate = this.mateSlot;
    if (mate < 0) {
      // Eaten on the way: the call has to be made again.
      C.end();
      this.events.push({ type: "mate-lost" });
      return;
    }
    // The player has grown into another layer since: another relative answers.
    if (!meets(A.restZ[me], A.restZ[mate])) {
      this.answer(me);
      return;
    }
    const gap = Math.hypot(wrapDelta(A.x[mate] - A.x[me], this.width), wrapDelta(A.y[mate] - A.y[me], this.height)) - A.radius[me] - A.radius[mate];
    if (C.meet(gap < COURT_REACH, dt)) this.openDesign(me, mate);
  }

  /**
   * A meal eaten: one by the player's body fills its growth bar.
   * @param {number} i
   * @param {number} energy what the meal gave
   */
  noteMeal(i, energy) {
    if (energy > 0 && this.agents.id[i] === this.playerId) this.barMeals += energy;
  }

  /** How full the player's growth bar is, 0..1. */
  get barShare() {
    const me = this.playerSlot;
    if (me < 0) return 0;
    return Math.min(1, this.barMeals / barNeed(this.agents.adultMass[me]));
  }

  /**
   * The player's brood: `PLAYER_DAUGHTERS` plain wild mutations. The first that changes no part is the daughter the
   * line goes on as (her mother's genes if none is), and every part the others change is kept as an offer for
   * the Cell editor.
   * @param {number} slot
   * @returns {{ parent: Genome, daughter: Genome }}
   */
  broodOnward(slot) {
    const parent = new Float32Array(this.agents.genome(slot));
    const rng = this.broodRng;
    /** @type {Genome[]} */
    const brood = [];
    for (let k = 0; k < PLAYER_DAUGHTERS; k++) brood.push(mutate(parent, rng, { theme: rng.int(0, THEMES.length) }));
    const daughter = brood.find((child) => partChanges(parent, child).length === 0) ?? new Float32Array(parent);
    const had = new Set(this.offers.filter((o) => o.gain).map((o) => o.text));
    this.offers = mergeOffers(this.offers, offersFromBrood(parent, brood), daughter);
    for (const o of this.offers) if (o.gain && !had.has(o.text)) this.events.push({ type: "offer", text: o.text });
    return { parent, daughter };
  }

  /**
   * The size gene the player's line grows to now, or null: its growth bar is full and its genes allow a tier more.
   * @param {Genome} genome
   */
  growsTo(genome) {
    return this.barShare >= 1 ? grownSize(genome) : null;
  }

  /**
   * The player's lone cell divides by itself (or, grown past what one cell can be, becomes a body of many where it
   * is), as a daughter that changes no part, a size tier bigger if its growth
   * bar is full, keeping its fragments and its body plan; her sister, an identical copy, swims off.
   * @param {number} slot
   */
  divideOnward(slot) {
    const A = this.agents;
    const { daughter } = this.broodOnward(slot);
    const size = this.growsTo(daughter);
    if (size !== null) daughter[G.size] = Math.max(daughter[G.size], size);
    if (size !== null && expressCell(daughter).cells !== 1) {
      // Big enough to be tissue, and able: its cells divide and do not part. One body, now of many; no sister swims off.
      this.remake(slot, daughter);
      A.energy[slot] *= 1 - YOUNG_COST;
      this.noteGrown();
      return;
    }
    const layout = new Float32Array(/** @type {Float32Array} */ (A.layout(slot)));
    const held = this.held.list(slot);
    const [mine] = this.divide(slot, daughter, new Float32Array(daughter), layout, new Float32Array(layout));
    if (size !== null) this.noteGrown();
    if (mine < 0) return;
    for (const f of held) this.held.take(mine, f.gene, f.value, f.from);
    this.playerId = A.id[mine];
    this.lastPlayerGenome.set(daughter);
    this.events.push({ type: "player-divided", generation: A.generation[mine], genome: new Float32Array(daughter), grew: size !== null });
  }

  /**
   * The player's body of many cells has young (`bear`) and lives on; with its growth bar full it grows a
   * size tier as it is.
   * @param {number} slot
   */
  playerBears(slot) {
    const { daughter } = this.broodOnward(slot);
    const size = this.growsTo(daughter);
    this.bear(slot, daughter);
    if (size === null) return;
    const genome = new Float32Array(this.agents.genome(slot));
    genome[G.size] = Math.max(genome[G.size], size);
    this.remake(slot, genome);
    this.noteGrown();
  }

  /** The growth bar has grown the line: it starts again. */
  noteGrown() {
    this.barMeals = 0;
    this.grewAt = this.time;
  }

  /**
   * Remake a living body to a new genome and plan where it is, its flesh kept: grown into a bigger adult size it
   * is part-grown, and swells as it feeds.
   * @param {number} slot
   * @param {Genome} genome
   * @param {Float32Array | null} [layout]
   */
  remake(slot, genome, layout = null) {
    const A = this.agents;
    const flesh = A.mass[slot];
    A.setGenome(slot, genome, layout);
    A.setGrowth(slot, Math.max(STARVE_FLOOR + 0.05, Math.min(1, flesh / A.adultMass[slot])));
    this.lastPlayerGenome.set(genome);
  }

  /**
   * The Cell editor's moment: the player's body has met a mate, and is remade as the player designs it. Kept from
   * the line's broods, the mate's own parts and the fragments it carries are its offers. Headless, or on
   * autopilot, chance designs it.
   * @param {number} slot the player's body
   * @param {number} [mate] the slot of the mate it met, or -1
   */
  openDesign(slot, mate = -1) {
    const A = this.agents;
    const parent = new Float32Array(A.genome(slot));
    const fragments = this.held.list(slot);
    const full = this.barShare >= 1;
    const size = full ? grownSize(parent) : null;
    this.design = {
      parentSlot: slot,
      parent,
      base: new Float32Array(parent),
      size,
      full,
      offers: withBite(parent, [...mergeOffers(this.offers, mate >= 0 ? offersFromMate(parent, A.genome(mate)) : [], parent), ...offersFromFragments(parent, fragments)]),
      fragments,
      layout: new Float32Array(/** @type {Float32Array} */ (A.layout(slot))),
    };
    this.courtship.end();
    this.courtship.restUntil = this.time + CALL_REST;
    this.events.push({ type: "design-ready", grows: size !== null });
    if (this.autopilot || !this.playerDrifts) this.chooseRandomDesign();
  }

  /**
   * The player leaves the Cell editor: their body is remade, where it is, with the offers they took (a fragment
   * taken is spliced in and no longer carried) and its parts where they put them.
   * @param {number[]} taken indices into the design's offers
   * @param {Float32Array | null} [layout] its body plan as the player left it (default: as it was)
   */
  finishDesign(taken, layout = null) {
    const design = this.design;
    if (!design) return;
    this.design = null;
    const A = this.agents;
    const slot = design.parentSlot;
    const chosen = taken.map((k) => design.offers[k]).filter(Boolean);
    // One allele per gene: a later offer of the same gene wins.
    let genome = designedGenome(design.base, design.size, chosen);
    // A line held at Large by the tissue rule grows now if what was taken lets it.
    const unlocked = design.size === null && design.full ? grownSize(genome) : null;
    if (unlocked !== null) genome = designedGenome(design.base, unlocked, chosen);
    const spliced = new Set(chosen.flatMap((o) => (o.from === "fragment" && o.fragment !== undefined ? [o.fragment] : [])));
    this.remake(slot, genome, new Float32Array(layout ?? design.layout));
    this.stats.fragmentsSpliced += spliced.size;
    if (design.size !== null || unlocked !== null) this.noteGrown();
    // The mutations taken are spent; the rest wait for the next visit.
    this.offers = mergeOffers(this.offers.filter((o) => !chosen.some((c) => c.gene === o.gene && c.value === o.value)), [], genome);
    this.held.clear(slot);
    design.fragments.forEach((f, k) => {
      if (!spliced.has(k)) this.held.take(slot, f.gene, f.value, f.from);
    });
    this.events.push({ type: "player-remade", generation: A.generation[slot], genome: new Float32Array(genome), changes: partChanges(design.parent, genome) });
  }

  /**
   * Let chance design the player's body, as on autopilot: each offer taken with even odds, and any kind newly
   * unlocked grown where chance puts it (as a wild daughter's).
   */
  chooseRandomDesign() {
    const design = this.design;
    if (!design) return;
    const rng = this.fragmentRng;
    /** @type {number[]} */
    const taken = [];
    design.offers.forEach((_, k) => {
      if (rng.chance(SPLICE_CHANCE)) taken.push(k);
    });
    const genome = designedGenome(design.base, design.size, taken.map((k) => design.offers[k]));
    const layout = new Float32Array(design.layout);
    fitLayout(layout, design.parent, genome, this.layoutRng, false);
    this.finishDesign(taken, layout);
  }

  /**
   * Bodies grow as they feed, towards full size as their stores near what dividing needs, and a sudden
   * meal swells them over a moment rather than at once. Only starving shrinks a body (see `feed`); a body
   * starved below newborn size rebuilds itself from its stores at the price starving paid, so living off
   * the body is never a free loan.
   * @param {number} dt
   */
  grow(dt) {
    const A = this.agents;
    const step = GROWTH_RATE * dt;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || A.growth[i] >= 1) continue;
      let g = A.growth[i];
      if (A.cells[i] > 1) {
        // A body makes good the cells it has lost, or not yet grown, out of its stores.
        const spare = A.energy[i] - HEAL_ABOVE * A.reproduceAt[i];
        if (spare <= 0) continue;
        const price = A.adultMass[i] * BODY_ENERGY * HEAL_PRICE;
        const healed = Math.min(HEAL_RATE * dt, 1 - g, spare / price);
        A.energy[i] -= healed * price;
        A.setGrowth(i, g + healed);
        continue;
      }
      if (g < NEWBORN) {
        if (A.energy[i] <= 0) continue;
        const price = A.adultMass[i] * BODY_ENERGY;
        const rebuilt = Math.min(step, NEWBORN - g, A.energy[i] / price);
        // Spending all of the stores can round to just below zero (energy / price * price): never owe.
        A.energy[i] = Math.max(0, A.energy[i] - rebuilt * price);
        A.setGrowth(i, g + rebuilt);
        continue;
      }
      const target = growthTarget(A.energy[i], A.reproduceAt[i]);
      if (target > g) A.setGrowth(i, Math.min(target, g + step));
    }
  }

  /**
   * Whether a cell is living off its own body: its stores are empty and it is shrinking.
   * @param {number} i slot
   */
  isStarving(i) {
    return this.agents.alive[i] === 1 && this.agents.energy[i] <= 0;
  }

  /**
   * Top swimming speed of a body right now: slowed while paralysed, seized or handling prey, quickened when startled.
   * @param {number} i slot
   */
  topSpeed(i) {
    const slowed =
      (this.paralysed[i] > 0 ? 0.2 : 1) * (this.handling[i] > 0 ? HANDLING_PACE : 1) * (this.startled[i] > 0 ? ESCAPE_SURGE : 1) * (this.heldBy[i] ? HELD_PACE : 1);
    return (this.agents.maxSpeed[i] * SWIM_PACE * slowed) / this.dragOf(i);
  }

  /**
   * Extra drag a body feels from viscous water. At a cell's scale water is thick: viscous drag slows small
   * bodies most (low Reynolds number). Warm pools are the baseline the pace was tuned in, so only colder,
   * thicker water adds drag. A weed bed's strands drag the other way, on bodies too big to slip between
   * them (`weedDrag` in habitats.js).
   * @param {number} i slot
   */
  dragOf(i) {
    const r = this.agents.radius[i];
    return 1 + Math.max(0, this.viscosity - 1) * Math.min(1, VISCOUS_SIZE / r) + this.terrain.habitats.weedDrag(this.agents.x[i], this.agents.y[i], r);
  }

  /**
   * Seconds a body takes to coast to a stop: heavier bodies glide further, thick water stops them sooner.
   * @param {number} mass
   * @param {number} i slot, for its drag
   */
  coastTime(mass, i) {
    return (GLIDE * Math.sqrt(mass)) / this.dragOf(i);
  }

  /**
   * How many ways a body shares a bite or a prick: 1 for a lone cell, a tissue body's bundles of cells.
   * @param {number} slot
   */
  bodyShares(slot) {
    return sharesOf(this.agents.cells[slot]);
  }

  /** Progress towards multicellular life, for the HUD. */
  goalProgress() {
    const slot = this.playerSlot;
    const A = this.agents;
    const adultRadius = slot >= 0 ? A.adultRadius[slot] : 0;
    return {
      adhesion: slot >= 0 ? A.genomes[slot * GENE_COUNT + G.adhesion] : 0,
      size: slot >= 0 ? A.cells[slot] : 0,
      achieved: this.goal.achieved,
      adultRadius,
      // The body as it is now: a cell grows towards its adult size as it eats, and shrinks when it starves.
      radius: slot >= 0 ? A.radius[slot] : 0,
      tier: tierOf(SIZE_TIERS, adultRadius),
      bodyDiff: slot >= 0 ? A.genomes[slot * GENE_COUNT + G.differentiation] : 0,
      creatureDiff: CREATURE_DIFF,
      // The body's climb through tissue: what growing past the single-cell limit takes, and the tier a body
      // must reach to become a creature.
      tissueAdhesion: TISSUE_ADHESION,
      tissueDiff: TISSUE_DIFF,
      canTissue: slot >= 0 && canTissue(A.genome(slot)),
      tissueTier: TISSUE_TIER,
      bodyTier: BODY_TIER,
      creatureHeld: this.organism.since >= 0 ? this.time - this.organism.since : 0,
      creatureHold: CREATURE_HOLD,
      creatureReady: this.organism.ready,
    };
  }

  /**
   * How many of the pool's hunters there are, giants included, and how many of them could swallow the
   * player's grown cell (bite a body of its adult size): what growing has bought, for the HUD. A read-only
   * query.
   * @param {number} slot the player's cell
   * @returns {{ swallowers: number, hunters: number }}
   */
  swallowers(slot) {
    const A = this.agents;
    let swallowers = 0;
    let hunters = 0;
    for (let j = 0; j < A.highWater; j++) {
      if (!A.alive[j] || j === slot || A.diet[j] <= PREDATOR_DIET || !this.bites(j)) continue;
      hunters++;
      if (A.adultRadius[slot] < this.gapeOf(j) * HOLD) swallowers++;
    }
    return { swallowers, hunters };
  }

  /**
   * Announce the player's climb: each size tier its body reaches for the first time. Information only;
   * nothing in the simulation reads it.
   */
  noteClimb() {
    const slot = this.playerSlot;
    if (slot < 0) return;
    const tier = tierOf(SIZE_TIERS, this.agents.adultRadius[slot]);
    if (this.climb.tier < 0) this.climb.tier = tier;
    else if (tier > this.climb.tier) {
      this.climb.tier = tier;
      this.events.push({ type: "tier", tier, ...this.swallowers(slot) });
    }
  }

  /**
   * The player's climb to a body: the line becomes multicellular when its body first grows past the
   * single-cell limit as tissue, and the stage is complete when that body reaches the Body tier with its
   * cells specialised into organs (`CREATURE_DIFF`), held `CREATURE_HOLD` seconds.
   */
  checkGoal() {
    const slot = this.playerSlot;
    const A = this.agents;
    if (slot < 0) return;
    const cells = A.cells[slot];
    if (!this.goal.achieved && cells > 1) {
      this.goal.achieved = true;
      this.goal.achievedAt = this.time;
      this.events.push({ type: "multicellular", size: cells, generation: A.generation[slot] });
    }
    const O = this.organism;
    if (O.ready) return;
    if (cells <= 1 || tierOf(SIZE_TIERS, A.adultRadius[slot]) < BODY_TIER || A.genomes[slot * GENE_COUNT + G.differentiation] < CREATURE_DIFF) {
      O.since = -1;
      return;
    }
    if (O.since < 0) O.since = this.time;
    if (this.time - O.since >= CREATURE_HOLD) {
      O.ready = true;
      O.readyAt = this.time;
      this.events.push({ type: "creature-ready", size: cells, generation: A.generation[slot] });
    }
  }

  /**
   * One cell's sensing, steering, movement, feeding, fighting and bookkeeping.
   * @param {number} i
   * @param {number} dt
   * @param {number} met metabolic multiplier
   */
  updateCell(i, dt, met) {
    const A = this.agents;
    const food = this.food;
    const x = A.x[i];
    const y = A.y[i];
    const r = A.radius[i];
    const diet = A.diet[i];
    const plantEff = Math.min(1, (1 - diet) * 1.15);
    const meatEff = Math.min(1, diet * 1.15);
    const heading = A.heading[i];
    const playerHere = A.id[i] === this.playerId;
    // The player's body obeys the player: it swims where steered, and drifts when let go (or follows its
    // instincts, if the stage says so).
    const isPlayer = playerHere && !this.autopilot && (this.input.active || this.playerDrifts);
    const hunter = diet > PREDATOR_DIET && this.bites(i);
    const bitesAt = A.jawArc[i] | A.styletArc[i];
    const gape = this.gapeOf(i);
    const engulfLimit = this.engulfLimitOf(i);
    if (A.id[i] === this.playerId) {
      this.lastPlayerX = x;
      this.lastPlayerY = y;
      this.lastPlayerGenome.set(A.genome(i));
      this.lastPlayerLayout.set(/** @type {Float32Array} */ (A.layout(i)));
    }

    // ---- Sense: the best food or prey in view, and the pull away from threats.
    const touch = r * 3 + 10;
    const touch2 = touch * touch;
    const fov = A.fieldOfView[i];
    const cosFov = Math.cos(fov);
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    /** @param {number} dx @param {number} dy @param {number} d2 */
    const visible = (dx, dy, d2) => d2 < touch2 || (fov > 0 && (dx * hx + dy * hy) >= cosFov * Math.sqrt(d2));
    let best = 0;
    let tx = 0;
    let ty = 0;
    /** Distance to the best target when it is prey, else -1, and which cell that is. */
    let preyDist = -1;
    let preySlot = -1;
    /** The nearest cell that could eat this one, edge to edge. */
    let threatSlot = -1;
    let threatGap = Infinity;
    let fleeX = 0;
    let fleeY = 0;
    const sense = Math.max(A.senseRadius[i], touch);

    // A free cell whose stores are full is sated: it neither seeks food nor hunts until it has divided or
    // burned some off, so cells waiting for room in a full pool leave the food to the hungry.
    // A mate answering the player's call has other things on its mind too.
    const mate = i === this.mateAt;
    const sated = !isPlayer && (mate || A.energy[i] >= A.reproduceAt[i]);
    if (!isPlayer && !sated) {
      const nf = this.foodGrid.gather(x, y, sense, food.x, food.y, this.nearFood);
      for (let k = 0; k < nf; k++) {
        const j = this.nearFood.index[k];
        if (this.depthLayers && !meets(A.z[i], food.z[j])) continue;
        const e = food.energy[j];
        if (e <= 0) continue;
        const dx = this.nearFood.dx[k];
        const dy = this.nearFood.dy[k];
        const d2 = this.nearFood.d2[k];
        if (!visible(dx, dy, d2)) continue;
        // Food that will not fit the mouth is passed by; specks are worth little to a big mouth.
        const value = e * this.foodEff(j, plantEff, meatEff) * this.pieceYield(i, j);
        if (value < 0.02) continue;
        const score = value / (Math.sqrt(d2) + r);
        if (score > best) {
          best = score;
          tx = dx;
          ty = dy;
        }
      }
      // A rock's biofilm is food too, worth most to a crawler that can graze it well.
      const T = this.terrain;
      if (T.rockCount > 0 && plantEff >= 0.05) {
        const at = this.rockAt;
        const gap = T.rockGap(x, y, at) - r;
        if (gap < sense) {
          const k = at[3];
          const value = Terrain.grazeRate(/** @type {Phenotype} */ (A.phenotype[i]).pseudopods, 0) * GRAZE_LOOKAHEAD * plantEff * T.film[k];
          const score = value / (Math.max(0, gap) + r);
          if (value >= 0.02 && score > best) {
            best = score;
            tx = -at[1] * (Math.max(0, gap) + r);
            ty = -at[2] * (Math.max(0, gap) + r);
          }
        }
      }
    }
    // Every cell shies from a vent's scalding core.
    for (let v = 0; v < this.terrain.ventCount; v++) {
      const T = this.terrain;
      const vdx = wrapDelta(x - T.ventX[v], this.width);
      const vdy = wrapDelta(y - T.ventY[v], this.height);
      const vd = Math.hypot(vdx, vdy) + 1e-6;
      // Measured against the vent's own shape, so cells give a fissure's long ends room too.
      if (T.ventDistance(v, vdx, vdy) < VENT_CORE * 2.5 + r && !isPlayer) {
        // A cell walled against the scald is that much less shy of it.
        const w = (0.6 * this.scaldShare(i)) / (vd + r);
        fleeX += (vdx / vd) * w;
        fleeY += (vdy / vd) * w;
      }
    }
    // Bodies are seen by their edge, so a giant is noticed when its rim comes close, not its centre.
    const na = this.agentGrid.gather(x, y, sense + MAX_RADIUS, A.x, A.y, this.nearAgents);
    // Neighbours close enough to strain the same water.
    let crowd = 1;
    // A recoiling hunter backs away from the spines that hurt it.
    if (this.recoil[i] > 0 && !isPlayer) {
      fleeX -= Math.cos(heading) * 0.05;
      fleeY -= Math.sin(heading) * 0.05;
    }
    for (let k = 0; k < na; k++) {
      const j = this.nearAgents.index[k];
      if (this.depthLayers && !meets(A.z[i], A.z[j])) continue;
      if (j === i || !A.alive[j]) continue;
      const dx = this.nearAgents.dx[k];
      const dy = this.nearAgents.dy[k];
      const d2 = this.nearAgents.d2[k];
      if (d2 < 900) crowd++;
      // The two courting neither fear nor bite each other, whatever they eat.
      if ((i === this.mateAt && A.id[j] === this.playerId) || (j === this.mateAt && playerHere)) continue;
      const d = Math.sqrt(d2) + 1e-6;
      // Contact fights happen whether or not the cell is looking. Predation is gape-limited: a hunter
      // can only bite prey whose whole body fits its mouth, and swallow whole prey much smaller still.
      // Collisions keep cells just touching, so contact allows a small gap.
      // A wild hunter leaves alone a body it could not hold (`HOLD`); the player may try its jaws on any.
      const edible = hunter && A.radius[j] < (playerHere ? gape : gape * HOLD);
      // A body too wide for the mouth is nibbled (`NIBBLE_POWER`), if a bout of it is worth having.
      const nibble = hunter && !edible && this.nibbles(i, j) && (playerHere || this.nibbleWorth(i, j, meatEff));
      const chase = hunter && (edible || nibble);
      if (edible && this.recoil[i] <= 0 && d < r + A.radius[j] + 2) {
        // Spiny prey cannot be wrapped up and swallowed; it can only be bitten, painfully. Each only where
        // a pseudopod or a jaw meets it.
        if (A.radius[j] < engulfLimit && A.spines[j] <= ENGULF_SPINES && this.partFaces(i, A.podArc[i], dx, dy)) this.engulf(i, j, meatEff);
        else if (this.handling[i] <= 0 && this.partFaces(i, bitesAt, dx, dy)) this.bite(i, j, meatEff);
      } else if (nibble && this.recoil[i] <= 0 && this.handling[i] <= 0 && d < r + A.radius[j] + 2 && this.partFaces(i, bitesAt, dx, dy)) {
        this.bite(i, j, meatEff, this.nibbleShare(i, j));
      }
      if (!A.alive[i]) return;
      if (!A.alive[j]) continue;
      // Beyond this cell's senses, measured to the other body's edge, nothing else applies.
      if (d - A.radius[j] > sense) continue;
      // Anything that could eat this body is a threat, whether or not it is hunting.
      const threat = this.menaces(j, i);
      if (threat && d - r - A.radius[j] < threatGap) {
        threatGap = d - r - A.radius[j];
        threatSlot = j;
      }
      if (isPlayer || !visible(dx, dy, d2)) continue;
      if (threat) {
        const w = A.radius[j] / r / (d + r);
        fleeX -= (dx / d) * w;
        fleeY -= (dy / d) * w;
      } else if (!chase && A.speed[j] > BOW_SPEED && A.mass[j] > BOW_MASS * A.mass[i] && this.bearsDown(j, dx, dy, d, r)) {
        // Something much bigger is coming this way: out of the way, whatever it eats.
        const w = (A.radius[j] / r / (d + r)) * BOW_WARINESS;
        fleeX -= (dx / d) * w;
        fleeY -= (dy / d) * w;
      } else if (!chase && A.spines[j] > SPINE_FELT && d - r - A.radius[j] < r && this.spinesFace(j, i)) {
        // Spines pointing this way close by: give them a little room rather than bump into them.
        const w = ((A.spines[j] - SPINE_FELT) * SPINE_WARINESS) / (d + r);
        fleeX -= (dx / d) * w;
        fleeY -= (dy / d) * w;
      } else if (chase && !sated) {
        // A tissue body is poorer prey: a bite takes only what its cells share of it (`bodyShares`).
        // Spines make prey costly, so hunters learn to leave spiky cells alone; toxic prey too, unless the
        // hunter resists its toxin (warning chemistry, as many toxic plankton are left alone).
        const shelter = Math.sqrt(this.bodyShares(j));
        // A body too wide to bite whole is worth what a bout of nibbles at it yields.
        const whole = A.radius[j] < engulfLimit && A.spines[j] <= ENGULF_SPINES ? 2 : 1;
        const flesh = nibble ? this.nibbleYield(i, j, meatEff) : (whole * A.mass[j] * 0.5 * meatEff * (1 - A.armour[j] * (A.stylet[i] > 0 ? 0 : 0.8))) / shelter;
        const value =
          flesh -
          // Tentacles hold a spiny body off its own spikes.
          (A.tentacles[i] > 0 && A.mass[j] < GRAB_MASS * A.mass[i] ? 0 : A.spines[j] * A.spineCover[j] * 1.2) -
          A.toxin[j] * (1 - A.toxin[i]) * TOXIN_WARINESS;
        // A hunter does not chase a meal too small to be worth its while (`MIN_MEAL`); one that bumps into
        // it is still eaten.
        if (value < MIN_MEAL * A.reproduceAt[i]) continue;
        // Prey that strays within striking reach is a chance a hunter takes before drifting food.
        const gap = d - r - A.radius[j];
        const score = (value / (d + r)) * (value > 0 && gap < r * 3 + 40 ? OPPORTUNITY : 1);
        if (score > best) {
          best = score;
          tx = dx;
          ty = dy;
          preyDist = gap;
          preySlot = j;
        }
      }
    }

    // ---- Toxin clouds hurt and repel every cell but their maker's own kind; toxic cells resist.
    const C = this.clouds;
    for (let k = 0; k < C.count; k++) {
      const cdx = wrapDelta(C.x[k] - x, this.width);
      const cdy = wrapDelta(C.y[k] - y, this.height);
      const cd = Math.sqrt(cdx * cdx + cdy * cdy) + 1e-6;
      const reach = C.reach(k);
      if (cd > reach + sense || !this.sameLayer(A.z[i], C.z[k]) || this.spares(k, i)) continue;
      const potency = C.potency(k);
      if (cd < reach + r) {
        A.energy[i] -= potency * CLOUD_DAMAGE * (1 - A.toxin[i]) * dt;
        if (A.energy[i] <= 0 && A.cells[i] <= 1) {
          this.stats.poisoned++;
          // No one is there to take its genes up: a fragment spills into the water.
          this.releaseFragment(i, FRAGMENT_CHANCE_KILLED);
          this.burst(i, 0);
          this.die(i);
          return;
        }
      }
      const w = (potency * 0.08) / (Math.max(1, cd - reach) + r);
      fleeX -= (cdx / cd) * w;
      fleeY -= (cdy / cd) * w;
    }

    // ---- Weapons: wild cells sting prey within reach, or an attacker closing in. The player fires on command.
    if (!isPlayer && !playerHere && A.darts[i] > 0 && this.reload[i] <= 0 && this.paralysed[i] <= 0) {
      const range = A.dartRange[i];
      // A dart never passes through rock: a target behind one is not shot at.
      const target =
        threatSlot >= 0 && threatGap <= range && this.aims(i, threatSlot) ? threatSlot : preySlot >= 0 && preyDist <= range && this.aims(i, preySlot) ? preySlot : -1;
      if (target >= 0) this.fireDart(i, target);
    }

    // ---- Jet: wild cells jump clear of a threat about to strike, or at prey just out of reach.
    if (!isPlayer && !playerHere && this.jetReady(i)) {
      if (threatSlot >= 0 && threatGap < r * 1.5 + 8) {
        const away = Math.hypot(fleeX, fleeY);
        if (away > 0) this.fireJet(i, fleeX / away, fleeY / away);
      } else if (preySlot >= 0 && preyDist > r + 15 && preyDist < r * 3 + 40) {
        const toward = Math.hypot(tx, ty);
        if (toward > 0) this.fireJet(i, tx / toward, ty / toward);
      }
    }

    // ---- Tentacles and muscle: wild bodies seize prey in reach, and lunge at what is just ahead of their jaws
    // or out of the way of a threat behind.
    if (!isPlayer && !playerHere && A.cells[i] > 1) {
      if (preySlot >= 0 && this.canGrab(i, preySlot)) this.grab(i, preySlot);
      if (this.lungeReady(i)) {
        if (threatSlot >= 0 && threatGap < r) {
          if (fleeX * hx + fleeY * hy > 0.7 * Math.hypot(fleeX, fleeY)) this.lunge(i);
        } else if (preySlot >= 0 && preyDist > r * 0.3 && preyDist < r * 2.2 && tx * hx + ty * hy > 0.94 * Math.hypot(tx, ty)) this.lunge(i);
      }
    }

    // ---- Scent: a hungry hunter with nothing in view follows the trail of prey a little beyond its senses.
    if (hunter && !sated && !isPlayer && best === 0 && threatSlot < 0) this.sniff(i, x, y, sense, gape);
    else this.scenting[i] = 0;

    // ---- Steer and move.
    const top = this.topSpeed(i);
    // Cells cruise calmly and dash only when it pays: fleeing, starving, or striking at prey in reach.
    const hunger = Math.max(0, Math.min(1, 1 - A.energy[i] / A.reproduceAt[i]));
    let urge = CRUISE + (1 - CRUISE) * hunger;
    // Hunters stalk briskly and strike at full speed once prey is within reach.
    if (preyDist >= 0) urge = preyDist < r + 15 ? SPRINT : preyDist < r * 3 + 40 ? 1 : Math.max(urge, STALK);
    this.steer(i, dt, isPlayer, fleeX, fleeY, best, tx, ty, urge, top);

    // ---- Energy: resting metabolism, the cost of swimming hard, and the water's hazards (see `burnRate`).
    A.energy[i] -= this.burnRate(i, top, met) * dt;
    this.feed(i, dt, plantEff, meatEff, crowd);
  }

  /**
   * Energy a cell burns per second where it is now, and what it burns it on, written to `this.burned`
   * (indexed by `BURN`) for the HUD. Resting metabolism (its body as grown so far, and its parts);
   * carried gene fragments; a vent's warm water, which speeds metabolism, and its scalding core; and
   * swimming: water's drag grows with speed, so swimming costs the square of the speed actually delivered
   * against one fixed reference, and a fast cell racing flat out burns far more than a slow one.
   * Drifting and being carried cost nothing.
   * @param {number} i
   * @param {number} top its top speed now (`topSpeed`)
   * @param {number} met the pool's metabolic multiplier (`metabolicRate`)
   */
  burnRate(i, top, met) {
    const A = this.agents;
    const out = this.burned;
    const effort = Math.min(SPRINT, A.effort[i]);
    const pace = (effort * top) / SPEED_REF;
    const T = this.terrain;
    const x = A.x[i];
    const y = A.y[i];
    const heat = T.ventCount > 0 ? VENT_HEAT * T.warmth(x, y) : 0;
    const scald = T.ventCount > 0 ? T.core(x, y) : 0;
    // Upkeep scales with the body actually grown, as metabolism does with mass: a half-grown daughter
    // keeps less living tissue than the adult she will be.
    // The player's own cell keeps its body more cheaply (`PLAYER_UPKEEP`).
    out[BURN.body] = A.metabolism[i] * Math.pow(A.growth[i], 0.75) * met * (A.id[i] === this.playerId ? PLAYER_UPKEEP : 1);
    out[BURN.fragments] = PLASMID_UPKEEP * this.held.count(i) * met;
    out[BURN.warmth] = (out[BURN.body] + out[BURN.fragments]) * heat;
    // Swimming costs scale with mass^0.75, like metabolism, so giants are not crushed by their own bulk.
    out[BURN.swimming] = 0.03 * ENERGY_PACE * Math.pow(A.mass[i], 0.75) * pace * pace;
    out[BURN.scald] = scald > 0 ? VENT_TOXIC * scald * this.scaldShare(i) : 0;
    return out[BURN.body] + out[BURN.fragments] + out[BURN.warmth] + out[BURN.swimming] + out[BURN.scald];
  }

  /**
   * How much of a vent's scald gets through to a cell: a wall keeps it out, a theca nearly all of it, and a
   * cell that makes toxin shrugs some off.
   * @param {number} i
   */
  scaldShare(i) {
    const A = this.agents;
    return Math.max(0.04, 1 - SCALD_WALL * A.armour[i]) * (1 - A.toxin[i]);
  }

  /**
   * Light where a cell is, and what it does to the cell, per second: chloroplasts make energy in proportion
   * to it, and the brightest water burns a cell that has no carotenoids to shield it (chloroplasts make the
   * burn worse). Written to `this.sun` as [light, gain, burn]; read-only, so the HUD asks it too.
   * @param {number} i
   */
  sunlight(i) {
    const A = this.agents;
    const p = /** @type {Phenotype} */ (A.phenotype[i]);
    const out = this.sun;
    // With depth layers, light fades down the column: chloroplast lines gain by resting shallow, and the
    // shallow water burns (see depth.js).
    const light = this.terrain.lightAt(A.x[i], A.y[i]) * (this.depthLayers ? lightAtDepth(A.z[i]) : 1);
    out[0] = light;
    out[1] = p.photo > 0 ? PHOTO_RATE * ENERGY_PACE * p.photo * light * (A.radius[i] / 10) : 0;
    out[2] = light > SUNBURN_FROM ? SUNBURN * ENERGY_PACE * ((light - SUNBURN_FROM) / (1 - SUNBURN_FROM)) * (1 + p.photo) * (1 - p.sunShield) : 0;
    return out;
  }

  /**
   * What the player's cell burns per second, by cause (see `BURN`), and in total: a read-only query for the
   * HUD, or null with no cell.
   * @returns {{ total: number, parts: Float64Array } | null}
   */
  playerBurn() {
    const i = this.playerSlot;
    if (i < 0) return null;
    const total = this.burnRate(i, this.topSpeed(i), this.metabolicRate);
    return { total, parts: this.burned };
  }

  /**
   * A hungry hunter with nothing in view sniffs the water now and then (see `SCENT_REACH`): it turns its
   * wandering heading up the strongest trail of prey it could bite, within reach of its scent, aimed with
   * an error. Prey is weighed by its size over the square of its distance, and its scent carries further
   * down the current. The player's cell is prey like any other.
   * @param {number} i the hunter
   * @param {number} x where it senses from
   * @param {number} y
   * @param {number} sense its sense radius
   * @param {number} gape the widest body its mouth can bite
   */
  sniff(i, x, y, sense, gape) {
    if (this.time < this.scentAt[i]) return;
    const rng = this.scentRng;
    this.scentAt[i] = this.time + SCENT_EVERY * (0.75 + 0.5 * rng.next());
    const A = this.agents;
    const reach = Math.min(SCENT_MAX, sense * SCENT_REACH);
    const n = this.agentGrid.gather(x, y, reach, A.x, A.y, this.nearAgents);
    let best = 0;
    let bx = 0;
    let by = 0;
    let bestSlot = -1;
    for (let k = 0; k < n; k++) {
      const j = this.nearAgents.index[k];
      if (this.depthLayers && !meets(A.z[i], A.z[j])) continue;
      if (j === i || !A.alive[j] || A.radius[j] >= gape * HOLD) continue;
      // A trail to a meal not worth the chase is not followed either (`MIN_MEAL`): a whole body is at most
      // its mass in meat.
      if (A.mass[j] < MIN_MEAL * A.reproduceAt[i]) continue;
      const dx = this.nearAgents.dx[k];
      const dy = this.nearAgents.dy[k];
      const d2 = this.nearAgents.d2[k];
      const d = Math.sqrt(d2) + 1e-6;
      // Scent drifts with the water: stronger downstream of its maker, weaker upstream.
      this.waterAt(A.x[j], A.y[j], this.flowAt, A.z[j]);
      const toward = -(this.flowAt[0] * dx + this.flowAt[1] * dy) / d / SCENT_FLOW;
      const w = ((A.radius[j] * A.radius[j]) / (d2 + 1)) * (1 + SCENT_CURRENT * Math.max(-1, Math.min(1, toward)));
      if (w > best) {
        best = w;
        bx = dx;
        by = dy;
        bestSlot = j;
      }
    }
    if (best <= 0) {
      this.scenting[i] = 0;
      return;
    }
    if (this.isPlayers(bestSlot)) this.stats.sniffsOfPlayer++;
    this.scenting[i] = 1;
    this.stats.sniffs++;
    // Head up the trail, as a wandering heading the hunter keeps curving about.
    this.wandering[i] = 1;
    this.wanderTurn[i] = 0;
    this.agents.wander[i] = Math.atan2(by, bx) + rng.normal() * SCENT_ERROR;
  }

  /**
   * Choose a direction (player input, flight, food or wandering) and swim.
   * @param {number} i
   * @param {number} dt
   * @param {boolean} isPlayer
   * @param {number} fleeX
   * @param {number} fleeY
   * @param {number} best
   * @param {number} tx
   * @param {number} ty
   * @param {number} urge throttle when chasing food or prey, 0..1
   * @param {number} top top speed
   */
  steer(i, dt, isPlayer, fleeX, fleeY, best, tx, ty, urge, top) {
    const A = this.agents;
    const heading = A.heading[i];
    let sx = 0;
    let sy = 0;
    let throttle = 0;
    /** How far off what the cell swims for is, when it is something in view. */
    let goal = Infinity;
    if (isPlayer) {
      sx = this.input.x;
      sy = this.input.y;
      throttle = Math.min(1, Math.hypot(sx, sy)) * (this.input.sprint ? SPRINT : 1);
    } else {
      const flee = Math.hypot(fleeX, fleeY);
      const fleeing = flee > FLEE_START || (this.fleeHold[i] > 0 && flee > FLEE_KEEP);
      if (fleeing || this.fleeHold[i] > 0) {
        // A flight holds its course a moment after the threat fades, so a threat at the edge of view
        // does not turn the cell back and forth.
        if (fleeing) {
          this.fleeDX[i] = fleeX / flee;
          this.fleeDY[i] = fleeY / flee;
          this.fleeHold[i] = FLEE_HOLD;
        }
        sx = this.fleeDX[i];
        sy = this.fleeDY[i];
        // A distant threat is watched warily; a close one is fled at full speed.
        throttle = Math.max(urge, Math.min(SPRINT, Math.max(flee, FLEE_START) * 30));
        this.wandering[i] = 0;
      } else if (best > 0) {
        sx = tx;
        sy = ty;
        goal = Math.hypot(tx, ty);
        throttle = urge;
        this.wandering[i] = 0;
      } else if (i === this.mateAt && this.playerSlot >= 0) {
        // Slowly towards the player's call.
        const me = this.playerSlot;
        sx = wrapDelta(A.x[me] - A.x[i], this.width);
        sy = wrapDelta(A.y[me] - A.y[i], this.height);
        goal = Math.hypot(sx, sy);
        throttle = goal < A.radius[i] + A.radius[me] + COURT_REACH / 2 ? 0 : MATE_PACE;
        this.wandering[i] = 0;
      } else {
        // Nothing in view: swim along a heading of its own that drifts slowly, so an idle cell traces
        // gentle curves. (An offset from the present heading kept cells turning at full rate, on the spot.)
        if (!this.wandering[i]) {
          this.wandering[i] = 1;
          this.wanderTurn[i] = 0;
          A.wander[i] = heading;
        }
        // The turn rate wanders as an Ornstein-Uhlenbeck process: smooth, and always drawn back to straight.
        const k = dt / WANDER_MEMORY;
        // Fresh from a meal it curves tighter, searching nearby for more (`LINGER_TIME`).
        const curl = this.time - this.lastMeal[i] < LINGER_TIME ? LINGER_TURN : 1;
        this.wanderTurn[i] += -this.wanderTurn[i] * k + this.rng.normal() * WANDER_TURN * curl * Math.sqrt(2 * k);
        A.wander[i] = wrapAngle(A.wander[i] + this.wanderTurn[i] * dt);
        if ((this.ticks + i) % STAPLE_EVERY === 0) this.followStaple(i);
        sx = Math.cos(A.wander[i]);
        sy = Math.sin(A.wander[i]);
        throttle = this.scenting[i] ? SCENT_PACE : WANDER;
      }
    }
    // A wild body swims round a rock or a shell in its way rather than grinding against it.
    if (!isPlayer && throttle > 0 && (sx !== 0 || sy !== 0)) {
      if (this.terrain.rockCount > 0) {
        this.skirtRound(this.terrain.circles, A.x[i], A.y[i], A.radius[i], 0, sx, sy, goal);
        sx = this.skirt[0];
        sy = this.skirt[1];
      }
      if (this.shells) {
        this.skirtRound(this.shells, A.x[i], A.y[i], A.radius[i], A.z[i], sx, sy, goal);
        sx = this.skirt[0];
        sy = this.skirt[1];
      }
    }
    // A body has a front: it turns towards where it wants to go while it swims (but not while a
    // jump is still carrying it).
    if (throttle > 0 && (sx !== 0 || sy !== 0) && this.time - this.lastJet[i] > JET_TUMBLE) {
      const diff = wrapAngle(Math.atan2(sy, sx) - heading);
      // A weak swimmer turns slower too: turning takes thrust against the water.
      const turn = A.turnRate[i] * dt * (0.4 + 0.6 * Math.min(1, top / SPEED_REF));
      // Easing in as it comes round, rather than overshooting and swinging back.
      const step = diff * Math.min(1, TURN_EASE * dt);
      A.heading[i] = heading + Math.max(-turn, Math.min(turn, step));
      // A wild cell after something behind it slows to come round, instead of circling it.
      if (!isPlayer && best > 0 && this.fleeHold[i] <= 0) throttle *= 0.3 + 0.7 * Math.max(0, Math.cos(diff));
    }

    // Thrust along the heading towards the throttle's share of top speed; heavier bodies accelerate
    // slower and glide further, and whatever the cell is not pushing coasts away against drag.
    const target = top * throttle;
    const h = A.heading[i];
    const root = Math.sqrt(A.mass[i]);
    const coast = this.coastTime(A.mass[i], i);
    const v = this.vel;
    v[0] = A.vx[i];
    v[1] = A.vy[i];
    relaxVelocity(
      v,
      Math.cos(h),
      Math.sin(h),
      target,
      relaxRate(dt, THRUST_TIME * root),
      relaxRate(dt, coast),
      relaxRate(dt, (coast * SLIP) / A.aspect[i]),
    );
    A.vx[i] = v[0];
    A.vy[i] = v[1];
    A.speed[i] = Math.hypot(v[0], v[1]);
    // Effort is the thrust actually delivered, building speed or holding it; coasting is free.
    const along = v[0] * Math.cos(h) + v[1] * Math.sin(h);
    A.effort[i] = top > 0 && target > 0 ? Math.max(0, Math.min(along, target)) / top : 0;
    this.waterAt(A.x[i], A.y[i], this.flowAt, A.z[i]);
    A.x[i] = wrapCoord(A.x[i] + (v[0] + this.flowAt[0]) * dt, this.width);
    A.y[i] = wrapCoord(A.y[i] + (v[1] + this.flowAt[1]) * dt, this.height);
  }

  /**
   * The kind of place where the food a cell's parts open grows (`staples.js`), or -1 for a cell with no such
   * part, or a hunter, which follows its prey instead.
   * @param {number} i
   */
  stapleHome(i) {
    const A = this.agents;
    if (A.diet[i] > PREDATOR_DIET) return -1;
    // Of several, the part it has most of.
    const pods = /** @type {Phenotype} */ (A.phenotype[i]).pseudopods;
    const wall = A.armour[i] >= VENT_WALL ? A.armour[i] - 0.1 : 0;
    const most = Math.max(A.stylet[i], A.toxin[i], pods, wall);
    if (most <= 0) return -1;
    if (most === A.stylet[i]) return HABITAT.reef;
    if (most === A.toxin[i]) return HABITAT.weed;
    return most === pods ? HABITAT.sand : HABITAT.vents;
  }

  /**
   * Curve a wandering cell towards the nearest place its staple grows, when it is not in one already.
   * @param {number} i
   */
  followStaple(i) {
    const home = this.stapleHome(i);
    if (home < 0) return;
    const A = this.agents;
    const H = this.terrain.habitats;
    const x = A.x[i];
    const y = A.y[i];
    if (H.kindAt(x, y) === home) return;
    let best = Infinity;
    let toward = 0;
    for (let g = 0; g < H.regionCount; g++) {
      if (H.regionKind[g] !== home) continue;
      const dx = wrapDelta(H.regionX[g] - x, this.width);
      const dy = wrapDelta(H.regionY[g] - y, this.height);
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        toward = Math.atan2(dy, dx);
      }
    }
    if (best < Infinity) A.wander[i] = wrapAngle(A.wander[i] + STAPLE_PULL * wrapAngle(toward - A.wander[i]));
  }

  /**
   * Turn a wild swimmer's wanted direction aside from a rock or shell in its way, into `this.skirt`: looking
   * `SKIRT_LOOK` past its own width ahead, a body that would meet a rock before what it swims for bends
   * away from the rock's centre, more the nearer the rock, and is turned square to its way when touching.
   * It slides round the rock and comes back to its goal once past. Without it a cell grinds on a rock
   * between it and its food, held by its own thrust (the known issue of 2026-12-15). Something reached
   * at the rock itself, such as its film, is left alone: the rock is no obstacle then.
   * @param {import("./circles.js").Circles} round what stands in its way
   * @param {number} x
   * @param {number} y
   * @param {number} r the body's radius
   * @param {number} z its depth
   * @param {number} sx wanted direction (any length)
   * @param {number} sy
   * @param {number} goal how far off the goal is, Infinity when there is none in view
   */
  skirtRound(round, x, y, r, z, sx, sy, goal) {
    const out = this.skirt;
    out[0] = sx;
    out[1] = sy;
    const len = Math.hypot(sx, sy);
    const ux = sx / len;
    const uy = sy / len;
    const look = r + SKIRT_LOOK;
    const hit = round.rayHit(x, y, ux, uy, look, r, this.rockAt, z);
    if (!(hit < look) || hit + 2 * r >= goal) return;
    const k = this.rockAt[0];
    const cx = wrapDelta(round.x[k] - x, this.width);
    const cy = wrapDelta(round.y[k] - y, this.height);
    // Away from the side the rock's centre lies on: perpendicular to the way, then blended in.
    const side = ux * cy - uy * cx >= 0 ? 1 : -1;
    const px = uy * side;
    const py = -ux * side;
    const w = 1 - hit / look;
    out[0] = (ux * (1 - w) + px * w) * len;
    out[1] = (uy * (1 - w) + py * w) * len;
  }

  /**
   * Filter feeding, engulfing food, ageing, death and readiness to divide.
   * @param {number} i
   * @param {number} dt
   * @param {number} plantEff
   * @param {number} meatEff
   * @param {number} crowd cells sharing the same water
   */
  feed(i, dt, plantEff, meatEff, crowd) {
    const A = this.agents;
    const food = this.food;
    const r = A.radius[i];
    // Filter feeding: plant-eaters strain nutrients from the water, helped by cilia.
    const p = /** @type {Phenotype} */ (A.phenotype[i]);
    // Filter feeding is a real income in rich blooms, but crowded cells share the same water.
    A.energy[i] +=
      ((0.075 * ENERGY_PACE * this.nutrientAt(A.x[i], A.y[i]) * plantEff * (r / 10) * (0.5 + p.ciliaDensity)) / crowd) *
      dt;

    // Light: chloroplasts make energy in proportion to it, and the brightest water burns a cell that has
    // no carotenoids to shield it (chloroplasts make the burn worse).
    const T = this.terrain;
    const sun = this.sunlight(i);
    A.energy[i] += (sun[1] - sun[2]) * dt;
    // Rocks: a cell pressed to one grazes its biofilm, crawlers far better than swimmers.
    if (T.rockCount > 0 && plantEff >= 0.05) {
      const at = this.rockAt;
      if (T.rockGap(A.x[i], A.y[i], at) < r + 3) {
        const want = Terrain.grazeRate(p.pseudopods, A.speed[i]) * plantEff * dt;
        const grazed = T.graze(at[3], want) * A.mouth[i];
        A.energy[i] += grazed;
        this.lastMeal[i] = this.time;
        this.noteMeal(i, grazed);
        // The player sees and hears its cell grazing, and is told when a rock is grazed bare.
        if (A.id[i] === this.playerId) {
          this.playerRockAt = this.time;
          if (grazed > 0) {
            this.playerGrazedAt = this.time;
            if (this.time - this.grazeFxAt >= GRAZE_FX_EVERY) {
              this.grazeFxAt = this.time;
              this.effects.push(FX.graze, A.x[i] - at[1] * r, A.y[i] - at[2] * r, this.time, r, A.id[i]);
            }
          }
        }
      }
    }

    // Engulf food on contact, if it fits the mouth; a large piece is touched from further away.
    // A sated cell (stores full, waiting for room to divide) leaves food where it lies.
    const sated = A.id[i] !== this.playerId && A.energy[i] >= A.reproduceAt[i];
    const nf = sated ? 0 : this.foodGrid.gather(A.x[i], A.y[i], r + FOOD_REACH, food.x, food.y, this.nearFood);
    for (let k = 0; k < nf; k++) {
      const j = this.nearFood.index[k];
      if (this.depthLayers && !meets(A.z[i], food.z[j])) continue;
      const e = food.energy[j];
      if (e <= 0) continue;
      const eff = this.foodEff(j, plantEff, meatEff);
      if (eff < 0.05) continue;
      // A solid piece is eaten from its edge, since the cell cannot swim into it.
      const share = this.pieceYield(i, j);
      if (food.guard[j] === GUARD.clump && share > 0) this.drawIn(i, j, this.nearFood.dx[k], this.nearFood.dy[k], Math.sqrt(this.nearFood.d2[k]), dt);
      const edge = foodIsSolid(food.kind[j], e, share) ? foodBody(food.kind[j], food.r[j], e) : food.r[j] || 2.5;
      const touch = r + 1.5 + edge;
      if (this.nearFood.d2[k] > touch * touch) continue;
      if (share <= 0) continue;
      // Food is taken in only where it touches a mouth, or the part that opens it.
      const guard = food.guard[j];
      const taker = guard === GUARD.shell ? A.styletArc[i] : guard === GUARD.clump ? A.podArc[i] : A.mouthArc[i];
      if (!this.partFaces(i, taker, this.nearFood.dx[k], this.nearFood.dy[k])) continue;
      // A rich piece takes a while to eat, a mouthful at a time, so the first to arrive cannot strip it:
      // a slower cell that reaches it still gets its share.
      const big = inMouthfuls(food.kind[j], e);
      const taken =
        guard === GUARD.shell
          ? Math.min(e, (NEEDLE_RATE[0] + (NEEDLE_RATE[1] - NEEDLE_RATE[0]) * A.stylet[i]) * mouthfulRate(r) * dt)
          : big
            ? Math.min(e, FOOD_BITE_RATE * mouthfulRate(r) * dt)
            : e;
      const first = e >= food.full[j] - 1e-9;
      const got = taken * eff * share * A.mouth[i] * (big ? 1 + GUT_GAIN * A.gut[i] : 1);
      A.energy[i] += got;
      this.noteMeal(i, got);
      this.lastMeal[i] = this.time;
      food.energy[j] = e - taken;
      // A scrap of a dead cell may still carry one of its genes: the first to eat it takes it up.
      if (food.gene[j] >= 0 && this.giveFragment(i, food.gene[j], food.allele[j], /** @type {import("./fragments.js").Source} */ (food.from[j]))) food.gene[j] = -1;
      if (food.bite[j] > 0) this.takeBite(i, food.bite[j], /** @type {import("./fragments.js").Source} */ (food.from[j]));
      // The player hears and sees their own meals (the first mouthful and the last); logging every
      // cell's would only be noise.
      if (A.id[i] === this.playerId && (first || food.energy[j] <= 0)) {
        this.effects.push(food.kind[j] ? FX.meat : FX.eat, food.x[j], food.y[j], this.time, 2, A.id[i]);
      }
    }
    this.takeFragments(i, r + 4);

    A.energy[i] = Math.min(A.energy[i], A.reproduceAt[i] * 1.4);
    A.age[i] += dt;
    A.z[i] = settle(A.z[i], A.restZ[i], dt);
    // Empty stores are paid from the body: the cell shrinks, slows and loses its mouth's reach, and dies
    // only once there is too little of it left.
    let starved = false;
    if (A.energy[i] < 0) {
      const left = starveGrowth(A.growth[i], -A.energy[i], A.adultMass[i]);
      A.energy[i] = 0;
      // The player's own cell does not starve to death: it limps on at the floor until it eats (a
      // concession to play: food is for growth, danger comes from predators; see PLAYER_UPKEEP).
      if (left < STARVE_FLOOR && A.id[i] === this.playerId) A.setGrowth(i, Math.min(A.growth[i], STARVE_FLOOR));
      else if (left < STARVE_FLOOR) starved = true;
      else A.setGrowth(i, left);
    }
    // Ageing runs on the same clock as the energy economy.
    if (starved || A.age[i] * ENERGY_PACE > A.lifespan[i]) {
      if (starved) this.stats.starved++;
      else this.stats.agedOut++;
      this.releaseFragment(i, FRAGMENT_CHANCE_DIED);
      this.die(i);
      return;
    }
    if (A.energy[i] >= A.reproduceAt[i]) this.births.push(i);
  }

  /**
   * How far past its edge cell i's pseudopods take hold of a clump, world units; 0 for a cell with none.
   * @param {number} i
   */
  podReachOf(i) {
    const A = this.agents;
    return A.podArc[i] === 0 ? 0 : A.radius[i] * POD_REACH * /** @type {Phenotype} */ (A.phenotype[i]).pseudopods;
  }

  /**
   * Cell i's pseudopods take hold of a clump of debris within their reach and draw it in to where it is eaten.
   * @param {number} i
   * @param {number} j food index
   * @param {number} dx from the cell to it
   * @param {number} dy
   * @param {number} d how far off its middle is
   * @param {number} dt
   */
  drawIn(i, j, dx, dy, d, dt) {
    const A = this.agents;
    const food = this.food;
    const gap = d - A.radius[i] - foodBody(food.kind[j], food.r[j], food.energy[j]);
    if (gap <= 0 || gap > this.podReachOf(i) || !this.partFaces(i, A.podArc[i], dx, dy)) return;
    const step = Math.min(gap, POD_PULL * dt) / d;
    food.x[j] = wrapCoord(food.x[j] - dx * step, this.width);
    food.y[j] = wrapCoord(food.y[j] - dy * step, this.height);
  }

  /**
   * The nearest clump of debris cell i's pseudopods have hold of, or nearly (`near`, over their reach), or -1: what
   * they stretch out to. A read-only query for the renderer.
   * @param {number} i
   * @param {number} near
   */
  clumpReach(i, near) {
    const A = this.agents;
    const range = this.podReachOf(i) * near;
    if (range <= 0) return -1;
    const food = this.food;
    let best = -1;
    let least = range;
    for (let j = 0; j < food.count; j++) {
      if (food.guard[j] !== GUARD.clump || food.energy[j] <= 0 || (this.depthLayers && !meets(A.z[i], food.z[j]))) continue;
      const dx = wrapDelta(food.x[j] - A.x[i], this.width);
      const dy = wrapDelta(food.y[j] - A.y[i], this.height);
      const gap = Math.hypot(dx, dy) - A.radius[i] - foodBody(0, food.r[j], food.energy[j]);
      if (gap < least && this.partFaces(i, A.podArc[i], dx, dy)) {
        least = gap;
        best = j;
      }
    }
    return best;
  }

  /**
   * Cells are solid: push overlapping pairs apart, the lighter one moving further.
   * @param {number} n number of entries in `this.active` from the start of the tick
   * @returns {number} how many cells, still alive, are now at the front of `this.active`
   */
  separate(n) {
    const A = this.agents;
    let live = 0;
    for (let k = 0; k < n; k++) if (A.alive[this.active[k]]) this.active[live++] = this.active[k];
    this.agentGrid.build(this.active, live, A.x, A.y);
    const near = this.nearAgents;
    for (let k = 0; k < live; k++) {
      const i = this.active[k];
      if (!A.alive[i]) continue;
      const ri = A.radius[i];
      const found = this.agentGrid.gather(A.x[i], A.y[i], ri + MAX_RADIUS, A.x, A.y, near);
      for (let q = 0; q < found; q++) {
        const j = near.index[q];
        if (this.depthLayers && !meets(A.z[i], A.z[j])) continue;
        // Each pair once; neighbour offsets are from i's position at gather time.
        if (j <= i || !A.alive[j]) continue;
        const min = ri + A.radius[j];
        const d2 = near.d2[q];
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const nx = d2 > 0 ? near.dx[q] / d : 1;
        const ny = d2 > 0 ? near.dy[q] / d : 0;
        const overlap = (min - d) * 0.8;
        const mi = A.mass[i];
        const mj = A.mass[j];
        const share = mi / (mi + mj);
        this.shove(i, -nx * overlap * (1 - share), -ny * overlap * (1 - share));
        this.shove(j, nx * overlap * share, ny * overlap * share);
        const closing = (A.vx[j] - A.vx[i]) * nx + (A.vy[j] - A.vy[i]) * ny;
        // Spines prick whatever meets them hard enough on the side they cover, whoever is moving: a
        // cell that swims into spines is hurt as surely as one rammed by them. Measured at the moment
        // of impact, before the bodies bounce apart.
        if (-closing > PRICK_SPEED) {
          if (this.pricks(j, i)) this.prick(j, i, -closing);
          if (A.alive[i] && A.alive[j] && this.pricks(i, j)) this.prick(i, j, -closing);
          if (!A.alive[i]) break;
          if (!A.alive[j]) continue;
        }
        // Bodies closing on each other trade momentum: the lighter one is knocked further. A hunter
        // in contact with prey it can eat grips it instead, so its bite is not knocked loose.
        // A hunter swallowing a mouthful has loosened its grip.
        if ((this.canEat(i, j) && this.handling[i] <= 0) || (this.canEat(j, i) && this.handling[j] <= 0)) continue;
        if (closing < 0) {
          const impulse = (-(1 + RESTITUTION) * closing) / (1 / mi + 1 / mj);
          this.kick(i, (-nx * impulse) / mi, (-ny * impulse) / mi);
          this.kick(j, (nx * impulse) / mj, (ny * impulse) / mj);
        }
      }
    }
    return live;
  }

  /**
   * The water's velocity at a point: the currents plus the vents' rising plumes.
   * @param {number} x
   * @param {number} y
   * @param {Float64Array} out [vx, vy]
   * @param {number} [z] the depth: each layer has its own currents, slower the deeper
   */
  waterAt(x, y, out, z = 0) {
    this.currentAt(x, y, out, z);
    // The currents slow over the sand flats.
    const still = this.terrain.habitats.flowShare(x, y);
    out[0] *= still;
    out[1] *= still;
    // Over a vent the rising water pushes everything outward from it: the pool's eddies fade with its
    // warmth rather than swirling across it.
    const T = this.terrain;
    if (T.ventCount > 0) {
      const calm = 1 - T.warmth(x, y);
      out[0] *= calm;
      out[1] *= calm;
    }
    T.addPlume(x, y, out);
  }

  /**
   * The current alone at a point and a depth (see `SHEAR`), without the vents or the sand's calm.
   * @param {number} x
   * @param {number} y
   * @param {Float64Array} out [vx, vy]
   * @param {number} z
   */
  currentAt(x, y, out, z) {
    if (!this.depthLayers) z = 0;
    this.flow.sample(x + z * SHEAR[0] * this.width, y + z * SHEAR[1] * this.height, out);
    const slow = 1 - DEEP_CALM * z;
    out[0] *= slow;
    out[1] *= slow;
  }

  /**
   * Carry things adrift along the currents, which slow over the sand flats, so what they carry settles there.
   * @param {Float64Array} xs
   * @param {Float64Array} ys
   * @param {number} count
   * @param {number} dt
   * @param {ArrayLike<number> | null} [zs] the depth of each, whose currents carry it; the player's without
   * @param {ArrayLike<number> | null} [anchored] nonzero for each thing that holds fast (guarded algae)
   */
  drift(xs, ys, count, dt, zs = null, anchored = null) {
    const v = this.flowAt;
    const habitats = this.terrain.habitats;
    for (let k = 0; k < count; k++) {
      if (anchored && anchored[k]) continue;
      this.currentAt(xs[k], ys[k], v, zs ? zs[k] : this.water.z);
      const still = habitats.flowShare(xs[k], ys[k]) * dt;
      xs[k] = wrapCoord(xs[k] + v[0] * still, this.width);
      ys[k] = wrapCoord(ys[k] + v[1] * still, this.height);
    }
  }

  /**
   * Carry things adrift in the water out along the vents' plumes.
   * @param {Float64Array} xs
   * @param {Float64Array} ys
   * @param {number} count
   * @param {number} dt
   * @param {ArrayLike<number> | null} [anchored] as for `drift`
   */
  plumeDrift(xs, ys, count, dt, anchored = null) {
    const v = this.vel;
    for (let k = 0; k < count; k++) {
      if (anchored && anchored[k]) continue;
      v[0] = 0;
      v[1] = 0;
      this.terrain.addPlume(xs[k], ys[k], v);
      xs[k] = wrapCoord(xs[k] + v[0] * dt, this.width);
      ys[k] = wrapCoord(ys[k] + v[1] * dt, this.height);
    }
  }

  /**
   * Swimming algae swim in bursts on their flagella, curving at random, and dart away from any cell whose
   * edge comes within `SWIMMER_WARY` of them. They do not swim into rocks: `settleFood` holds them out.
   * @param {number} dt
   */
  swimAlgae(dt) {
    const food = this.food;
    const A = this.agents;
    const rng = this.swimmerRng;
    const near = this.nearAgents;
    for (let k = 0; k < food.count; k++) {
      if (!food.swims[k]) continue;
      let heading = food.heading[k] + rng.normal() * 1.6 * Math.sqrt(dt);
      // Two beats a second or so, each a push and a glide.
      const beat = 0.35 + 0.65 * Math.max(0, Math.sin(this.time * 6 + (food.seed[k] % 97)));
      let speed = SWIMMER_SPEED * beat;
      // A cell bearing down: dart straight away from the nearest.
      const found = this.agentGrid.gather(food.x[k], food.y[k], SWIMMER_WARY + MAX_RADIUS, A.x, A.y, near);
      let gap = SWIMMER_WARY;
      let ax = 0;
      let ay = 0;
      for (let m = 0; m < found; m++) {
        const j = near.index[m];
        if (this.depthLayers && !meets(food.z[k], A.z[j])) continue;
        if (!A.alive[j]) continue;
        const d = Math.sqrt(near.d2[m]);
        if (d - A.radius[j] < gap) {
          gap = d - A.radius[j];
          ax = -near.dx[m];
          ay = -near.dy[m];
        }
      }
      if (gap < SWIMMER_WARY) {
        heading = Math.atan2(ay, ax);
        speed = SWIMMER_SPEED * SWIMMER_DART;
      }
      food.heading[k] = wrapAngle(heading);
      food.x[k] = wrapCoord(food.x[k] + Math.cos(heading) * speed * dt, this.width);
      food.y[k] = wrapCoord(food.y[k] + Math.sin(heading) * speed * dt, this.height);
    }
  }

  /**
   * Swimmers drag the water near them along (`stir.js`), and the loose food, gene fragments and shells in it.
   * @param {number} n live cells at the front of `this.active`
   * @param {number} dt
   */
  stirWater(n, dt) {
    const A = this.agents;
    const { food, fragments: F, shells: S, vel: v, nearFood: near } = this;
    const grip = Math.min(1, STIR_GRIP * dt) * STIR_SHARE;
    for (let q = 0; q < n; q++) {
      const i = this.active[q];
      if (!A.alive[i] || A.speed[i] < STIR_FROM) continue;
      const r = A.radius[i];
      const x = A.x[i];
      const y = A.y[i];
      const vx = A.vx[i];
      const vy = A.vy[i];
      const z = A.z[i];
      const found = this.foodGrid.gather(x, y, r * STIR_REACH, food.x, food.y, near);
      for (let p = 0; p < found; p++) {
        const k = near.index[p];
        // What holds fast, or swims for itself, is not carried off. A clump of debris is.
        if ((food.guard[k] && food.guard[k] !== GUARD.clump) || food.swims[k] || food.energy[k] <= 0 || (this.depthLayers && !meets(z, food.z[k]))) continue;
        stirred(near.dx[p], near.dy[p], r, vx, vy, this.foodValue(i, k) > 0, v);
        food.vx[k] += (v[0] - food.vx[k]) * grip * Math.min(1, Math.hypot(v[0], v[1]) / STIR_FROM);
        food.vy[k] += (v[1] - food.vy[k]) * grip * Math.min(1, Math.hypot(v[0], v[1]) / STIR_FROM);
      }
      for (let k = 0; k < F.count; k++) {
        stirred(wrapDelta(F.x[k] - x, this.width), wrapDelta(F.y[k] - y, this.height), r, vx, vy, true, v);
        F.x[k] = wrapCoord(F.x[k] + v[0] * STIR_SHARE * dt, this.width);
        F.y[k] = wrapCoord(F.y[k] + v[1] * STIR_SHARE * dt, this.height);
      }
      if (!S) continue;
      // The shells about it, by their grid while its wake reaches no further than that tells of; else all of them.
      const reach = r * STIR_REACH;
      const wide = reach > CIRCLE_PROBE;
      const cell = S.cellAt(x, y);
      const end = wide ? S.count : S.first[cell + 1];
      for (let q = wide ? 0 : S.first[cell]; q < end; q++) {
        const k = wide ? q : S.items[q];
        const dx = wrapDelta(S.x[k] - x, this.width);
        if (dx >= reach || dx <= -reach || !S.counts(k, z)) continue;
        const dy = wrapDelta(S.y[k] - y, this.height);
        if (dy >= reach || dy <= -reach) continue;
        stirred(dx, dy, r, vx, vy, false, v);
        // A shell much bigger than the swimmer hardly feels its wake.
        const share = grip * (A.mass[i] / (A.mass[i] + S.mass(k)));
        if (v[0] || v[1]) S.kick(k, (v[0] - S.vx[k]) * share, (v[1] - S.vy[k]) * share);
      }
    }
  }

  /** Food that was stirred glides on, and comes to rest in the water. @param {number} dt */
  glideFood(dt) {
    const food = this.food;
    const settle = Math.exp(-dt / STIR_SETTLE);
    for (let k = 0; k < food.count; k++) {
      if (food.vx[k] === 0 && food.vy[k] === 0) continue;
      food.x[k] = wrapCoord(food.x[k] + food.vx[k] * dt, this.width);
      food.y[k] = wrapCoord(food.y[k] + food.vy[k] * dt, this.height);
      food.vx[k] *= settle;
      food.vy[k] *= settle;
      if (Math.abs(food.vx[k]) + Math.abs(food.vy[k]) < 0.02) food.vx[k] = food.vy[k] = 0;
    }
  }

  /** Food the water carries against a rock or a shell comes to rest against it, never inside it. */
  settleFood() {
    const food = this.food;
    const T = this.terrain;
    const S = this.shells;
    const at = this.rockAt;
    for (let k = 0; k < food.count; k++) {
      const body = food.kind[k] ? 2 : food.r[k] * FOOD_BODY;
      if (S && S.gap(food.x[k], food.y[k], at, food.z[k]) < body) this.nudgeFood(k, body - at[0]);
      if (T.rockCount > 0 && T.rockGap(food.x[k], food.y[k], at) < body) this.nudgeFood(k, body - at[0]);
    }
  }

  /**
   * Move a piece of food off what it rests against, along the way `rockAt` holds.
   * @param {number} k
   * @param {number} push
   */
  nudgeFood(k, push) {
    const food = this.food;
    food.x[k] = wrapCoord(food.x[k] + this.rockAt[1] * push, this.width);
    food.y[k] = wrapCoord(food.y[k] + this.rockAt[2] * push, this.height);
  }

  /**
   * Rocks and shells are solid: a cell is pushed out of a rock and loses the speed it had into it; a cell and a shell push
   * each other, by what they weigh, and share the speed they met at.
   */
  collideRocks() {
    const A = this.agents;
    const T = this.terrain;
    const S = this.shells;
    const out = this.rockPush;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      if (S) this.shoveShells(i, S);
      // Out of every one the cell overlaps at once, not only the nearest: see `Circles.pushOut`.
      if (T.rockCount > 0 && T.pushOut(A.x[i], A.y[i], A.radius[i], out)) this.stopAt(i, out);
    }
  }

  /**
   * Cell i against the shells it presses on.
   * @param {number} i
   * @param {Shells} S
   */
  shoveShells(i, S) {
    const A = this.agents;
    const r = A.radius[i];
    const mc = A.mass[i];
    // No body is wider than the grid tells of (`CIRCLE_PROBE`).
    const cell = S.cellAt(A.x[i], A.y[i]);
    for (let q = S.first[cell]; q < S.first[cell + 1]; q++) {
      const k = S.items[q];
      const min = r + S.r[k];
      const dx = wrapDelta(S.x[k] - A.x[i], this.width);
      if (dx >= min || dx <= -min || !S.counts(k, A.z[i])) continue;
      const dy = wrapDelta(S.y[k] - A.y[i], this.height);
      const d = Math.hypot(dx, dy);
      if (d >= min) continue;
      const nx = d > 1e-6 ? dx / d : 1;
      const ny = d > 1e-6 ? dy / d : 0;
      const share = mc / (mc + S.mass(k));
      const over = min - d;
      S.shift(k, nx * over * share, ny * over * share);
      this.shove(i, -nx * over * (1 - share), -ny * over * (1 - share));
      const closing = (A.vx[i] - S.vx[k]) * nx + (A.vy[i] - S.vy[k]) * ny;
      if (closing <= 0) continue;
      S.kick(k, nx * closing * share, ny * closing * share);
      this.kick(i, -nx * closing * (1 - share), -ny * closing * (1 - share));
    }
  }

  /**
   * Set a cell back outside what it swam into, less the speed it had into it.
   * @param {number} i
   * @param {Float64Array} out the move and its direction (`Circles.pushOut`)
   */
  stopAt(i, out) {
    const A = this.agents;
    this.shove(i, out[0], out[1]);
    const into = A.vx[i] * out[2] + A.vy[i] * out[3];
    if (into < 0) {
      A.vx[i] -= into * out[2];
      A.vy[i] -= into * out[3];
    }
  }

  /**
   * Food is solid to a cell when it is too big for its mouth, or so rich it is eaten a mouthful at a time
   * (`foodIsSolid`), as cells are to each other: the two push apart by mass and the cell loses the share of
   * its speed the food soaks up. A cell eats a large alga or a scrap of meat from its edge, and shoves an
   * alga too big for it aside, rather than swimming over either.
   * @param {number} n live cells at the front of `this.active`
   */
  separateFood(n) {
    const A = this.agents;
    const food = this.food;
    const near = this.nearFood;
    const reach = MAX_FOOD_BODY;
    for (let k = 0; k < n; k++) {
      const i = this.active[k];
      if (!A.alive[i]) continue;
      const r = A.radius[i];
      const found = this.foodGrid.gather(A.x[i], A.y[i], r + reach, food.x, food.y, near);
      if (found === 0) continue;
      const mc = A.mass[i];
      for (let q = 0; q < found; q++) {
        const j = near.index[q];
        if (this.depthLayers && !meets(A.z[i], food.z[j])) continue;
        const fr = food.r[j];
        const e = food.energy[j];
        // A film of bacteria on the rock is swum over.
        if (e <= 0 || food.guard[j] === GUARD.hot || !foodIsSolid(food.kind[j], e, this.pieceYield(i, j))) continue;
        const body = foodBody(food.kind[j], fr, e);
        const min = r + body;
        const d2 = near.d2[q];
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const nx = d2 > 0 ? near.dx[q] / d : 1;
        const ny = d2 > 0 ? near.dy[q] / d : 0;
        const overlap = min - d;
        // Guarded algae hold fast to where they grow, so the cell gives way; a clump of debris is shoved aside.
        const mf = ((FOOD_DENSITY * body * body) / (FOOD_BODY * FOOD_BODY)) * (food.guard[j] && food.guard[j] !== GUARD.clump ? 40 : 1);
        const share = mc / (mc + mf);
        food.x[j] = wrapCoord(food.x[j] + nx * overlap * share, this.width);
        food.y[j] = wrapCoord(food.y[j] + ny * overlap * share, this.height);
        this.shove(i, -nx * overlap * (1 - share), -ny * overlap * (1 - share));
        const closing = A.vx[i] * nx + A.vy[i] * ny;
        if (closing > 0) this.kick(i, -nx * closing * (1 - share), -ny * closing * (1 - share));
      }
    }
  }

  /**
   * Move a body by an offset.
   * @param {number} i
   * @param {number} dx
   * @param {number} dy
   */
  shove(i, dx, dy) {
    const A = this.agents;
    A.x[i] = wrapCoord(A.x[i] + dx, this.width);
    A.y[i] = wrapCoord(A.y[i] + dy, this.height);
  }

  /**
   * Change the swimming velocity of a body by an impulse per unit mass.
   * @param {number} i
   * @param {number} dvx
   * @param {number} dvy
   */
  kick(i, dvx, dvy) {
    const A = this.agents;
    A.vx[i] += dvx;
    A.vy[i] += dvy;
    A.speed[i] = Math.hypot(A.vx[i], A.vy[i]);
  }

  /** Ask to fire the player's darts at the nearest cell in range, at the start of the next tick. */
  requestDart() {
    this.requests.dart = true;
  }

  /** Ask to jump with the player's jet, at the start of the next tick. */
  requestJet() {
    this.requests.jet = true;
  }

  /** Ask to release the player's toxin, at the start of the next tick. */
  requestToxin() {
    this.requests.toxin = true;
  }

  /** Ask to lunge the way the player's body faces, at the start of the next tick. */
  requestLunge() {
    this.requests.lunge = true;
  }

  /** Ask to seize the nearest body the player's tentacles can hold, at the start of the next tick. */
  requestGrab() {
    this.requests.grab = true;
  }

  /** Use the abilities the player asked for, by the same rules wild cells follow. */
  useRequestedAbilities() {
    const { dart, toxin, jet, lunge, grab } = this.requests;
    this.requests.dart = false;
    this.requests.toxin = false;
    this.requests.jet = false;
    this.requests.lunge = false;
    this.requests.grab = false;
    const me = this.playerSlot;
    if (me < 0 || (!dart && !toxin && !jet && !lunge && !grab)) return;
    const A = this.agents;
    /** @param {string} kind @param {boolean} ok @param {string} reason */
    const note = (kind, ok, reason) => (this.lastAbility = { kind, ok, reason, time: this.time });
    if (dart) {
      if (A.darts[me] <= 0) note("dart", false, "Your cell has no darts");
      else if (this.reload[me] > 0) note("dart", false, "Reloading");
      else if (this.paralysed[me] > 0) note("dart", false, "Paralysed");
      else {
        const target = this.nearestTarget(me, A.dartRange[me]);
        if (target < 0) note("dart", false, this.nearestTarget(me, A.dartRange[me], false) >= 0 ? "Something in the way" : "Nothing in range");
        else if (this.fireDart(me, target)) note("dart", true, "Hit: paralysed");
        else note("dart", false, "Blocked by its wall");
      }
    }
    if (jet) {
      if (!(A.jet[me] > 0)) note("jet", false, "Your cell has no jet");
      else if (this.jetReload[me] > 0) note("jet", false, "Refilling");
      else if (this.paralysed[me] > 0) note("jet", false, "Paralysed");
      else {
        // Jump where the player is steering, or straight ahead.
        const steering = this.input.active && (this.input.x !== 0 || this.input.y !== 0);
        const len = steering ? Math.hypot(this.input.x, this.input.y) : 1;
        const h = A.heading[me];
        this.fireJet(me, steering ? this.input.x / len : Math.cos(h), steering ? this.input.y / len : Math.sin(h));
        note("jet", true, "");
      }
    }
    if (lunge) {
      if (!(A.muscle[me] > 0)) note("lunge", false, "Your body has no muscle");
      else if (this.lungeReload[me] > 0) note("lunge", false, "Catching its breath");
      else if (this.paralysed[me] > 0) note("lunge", false, "Paralysed");
      else {
        this.lunge(me);
        note("lunge", true, "");
      }
    }
    if (grab) {
      if (!(A.tentacles[me] > 0)) note("grab", false, "Your body has no tentacles");
      else if (this.holdId[me]) note("grab", false, "Already holding on");
      else if (this.grabReload[me] > 0) note("grab", false, "Not ready to seize again");
      else if (this.paralysed[me] > 0) note("grab", false, "Paralysed");
      else {
        const target = this.nearestToGrab(me);
        if (target < 0) note("grab", false, "Nothing in reach it can hold");
        else {
          this.grab(me, target);
          note("grab", true, "Got it!");
        }
      }
    }
    if (toxin) {
      if (A.toxin[me] <= 0) note("toxin", false, "Your cell makes no toxin");
      else if (this.toxinCooldown[me] > 0) note("toxin", false, "Making more toxin");
      else {
        this.releaseToxin(me);
        note("toxin", true, "");
      }
    }
  }

  /**
   * Whether two depths are of one layer: only then can anything touch, aim at, poison or be told of the other.
   * @param {number} zi
   * @param {number} zj
   */
  sameLayer(zi, zj) {
    return !this.depthLayers || meets(zi, zj);
  }

  /**
   * The cell to aim at, in the cell's own layer: the nearest one able to eat this cell, else the nearest other cell, within range
   * (edge to edge) and in clear sight.
   * @param {number} i
   * @param {number} range
   * @param {boolean} [sight] only cells no rock hides (false: any in range, to tell the player why not)
   */
  nearestTarget(i, range, sight = true) {
    const A = this.agents;
    let best = -1;
    let bestGap = Infinity;
    let bestThreat = false;
    for (let j = 0; j < A.highWater; j++) {
      if (j === i || !A.alive[j] || !this.sameLayer(A.z[i], A.z[j])) continue;
      const gap = Math.hypot(wrapDelta(A.x[j] - A.x[i], this.width), wrapDelta(A.y[j] - A.y[i], this.height)) - A.radius[i] - A.radius[j];
      if (gap > range || (sight && !this.clearShot(i, j))) continue;
      const threat = A.diet[j] > PREDATOR_DIET && A.radius[i] < this.gapeOf(j) && this.bites(j);
      if ((threat && !bestThreat) || (threat === bestThreat && gap < bestGap)) {
        best = j;
        bestGap = gap;
        bestThreat = threat;
      }
    }
    return best;
  }

  /**
   * Whether a dart from cell i can reach cell j: no rock or shell lies on the line between them. A dart is a thin
   * thread, so the line is a line of sight, from i's centre to j's near edge.
   * @param {number} i
   * @param {number} j
   */
  clearShot(i, j) {
    const T = this.terrain;
    const S = this.shells;
    if (T.rockCount === 0 && !S) return true;
    const A = this.agents;
    const dx = wrapDelta(A.x[j] - A.x[i], this.width);
    const dy = wrapDelta(A.y[j] - A.y[i], this.height);
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) return true;
    const reach = d - A.radius[j];
    if (reach <= 0) return true;
    if (S && S.rayHit(A.x[i], A.y[i], dx / d, dy / d, reach, 0, undefined, A.z[i]) <= reach) return false;
    return T.rayHit(A.x[i], A.y[i], dx / d, dy / d, reach, 0) > reach;
  }

  /**
   * The widest body cell i can wrap its pseudopods around and swallow whole. A thick wall leaves no room
   * for pseudopods.
   * @param {number} i
   */
  engulfLimitOf(i) {
    const A = this.agents;
    return A.engulf[i] * (1 - 0.7 * A.armour[i]);
  }

  /**
   * Whether hunter i would swallow cell j whole on contact, rather than bite it. A read-only query.
   * @param {number} i
   * @param {number} j
   */
  canEngulf(i, j) {
    return this.canEat(i, j) && this.agents.radius[j] < this.engulfLimitOf(i) && this.agents.spines[j] <= ENGULF_SPINES;
  }

  /**
   * The nearest cell hunter i could swallow whole within a reach (edge to edge), or -1: what its
   * pseudopods reach for. A read-only query for the renderer.
   * @param {number} i
   * @param {number} range
   */
  engulfReach(i, range) {
    const A = this.agents;
    if (A.diet[i] <= PREDATOR_DIET || this.engulfLimitOf(i) <= 0) return -1;
    let best = -1;
    let bestGap = range;
    for (let j = 0; j < A.highWater; j++) {
      if (j === i || !A.alive[j] || !this.sameLayer(A.z[i], A.z[j]) || !this.canEngulf(i, j)) continue;
      const gap = Math.hypot(wrapDelta(A.x[j] - A.x[i], this.width), wrapDelta(A.y[j] - A.y[i], this.height)) - A.radius[i] - A.radius[j];
      if (gap < bestGap) {
        best = j;
        bestGap = gap;
      }
    }
    return best;
  }

  /**
   * What grazing a rock's biofilm is worth to cell i, weighed as its wild instincts weigh it against food
   * it could swim to: 0 when it cannot graze. A read-only query for the renderer.
   * @param {number} i
   * @param {number} k rock circle
   */
  grazeValue(i, k) {
    const A = this.agents;
    const plantEff = Math.min(1, (1 - A.diet[i]) * 1.15);
    if (plantEff < 0.05) return 0;
    const p = /** @type {Phenotype} */ (A.phenotype[i]);
    return Terrain.grazeRate(p.pseudopods, 0) * GRAZE_LOOKAHEAD * plantEff * this.terrain.film[k] * A.mouth[i];
  }

  /**
   * Whether cell i has the part that opens food with a guard (see `staples.js`): a stylet for a shell, the
   * resistance that comes with a toxin gland for poison, pseudopods to pull a sticky clump apart. What grows
   * in scalding water needs no part to eat, only a wall to get to.
   * @param {number} i
   * @param {number} guard see `GUARD`
   */
  opens(i, guard) {
    const A = this.agents;
    if (guard === GUARD.shell) return A.stylet[i] > 0;
    if (guard === GUARD.poison) return A.toxin[i] > 0;
    if (guard === GUARD.clump) return A.podArc[i] !== 0;
    return true;
  }

  /**
   * What share of a piece of food cell i gets, by the piece's size against its mouth (`foodYield`) and its
   * guard: none of what it cannot open. A stylet drinks a shell's insides through a hole, so no shell is too big.
   * @param {number} i
   * @param {number} j food index
   */
  pieceYield(i, j) {
    const A = this.agents;
    const guard = this.food.guard[j];
    if (guard !== GUARD.none && !this.opens(i, guard)) return 0;
    return foodYield(A.radius[i], guard === GUARD.shell ? Infinity : A.gape[i], this.food.r[j]);
  }

  /**
   * How well a diet digests a piece of food. A clump of debris is dead matter of every sort, so it suits a scavenger
   * as well as a grazer.
   * @param {number} j food index
   * @param {number} plantEff
   * @param {number} meatEff
   */
  foodEff(j, plantEff, meatEff) {
    if (this.food.kind[j]) return meatEff;
    return this.food.guard[j] === GUARD.clump ? Math.min(1, plantEff + meatEff) : plantEff;
  }

  /**
   * The energy cell i would get from a piece of food, from its diet and the piece's size against its
   * mouth: 0 for food it cannot or would not eat. A read-only query for the renderer.
   * @param {number} i
   * @param {number} k food index
   */
  foodValue(i, k) {
    const A = this.agents;
    const food = this.food;
    if (food.energy[k] <= 0) return 0;
    // Food in another layer is out of reach (depth.js).
    if (this.depthLayers && !meets(A.z[i], food.z[k])) return 0;
    const diet = A.diet[i];
    const eff = this.foodEff(k, Math.min(1, (1 - diet) * 1.15), Math.min(1, diet * 1.15));
    if (eff < 0.05) return 0;
    return food.energy[k] * eff * this.pieceYield(i, k) * A.mouth[i];
  }

  /**
   * How loaded any cell's weapons are, 0..1 (0 for a cell without them): for drawing its darts and toxin.
   * @param {number} i
   */
  dartReady(i) {
    return this.agents.darts[i] > 0 ? 1 - Math.max(0, this.reload[i]) / this.reloadOf(i) : 0;
  }

  /** @param {number} i */
  toxinReady(i) {
    return this.agents.toxin[i] > 0 ? 1 - Math.max(0, this.toxinCooldown[i]) / (TOXIN_COOLDOWN * this.readiness(i)) : 0;
  }

  /**
   * How ready the player's abilities are, for the HUD: whether the cell has each, and 0..1 readiness.
   */
  playerAbilities() {
    const A = this.agents;
    const me = this.playerSlot;
    const none = { has: false, ready: 0 };
    if (me < 0) return { dart: none, toxin: none, jet: none, lunge: none, grab: none };
    const soon = this.readiness(me);
    return {
      dart: { has: A.darts[me] > 0, ready: 1 - Math.max(0, this.reload[me]) / this.reloadOf(me) },
      toxin: { has: A.toxin[me] > 0, ready: 1 - Math.max(0, this.toxinCooldown[me]) / (TOXIN_COOLDOWN * soon) },
      jet: { has: A.jet[me] > 0, ready: 1 - Math.max(0, this.jetReload[me]) / (JET_RELOAD * soon) },
      lunge: { has: A.muscle[me] > 0, ready: 1 - Math.max(0, this.lungeReload[me]) / (LUNGE_RELOAD * soon) },
      grab: { has: A.tentacles[me] > 0, ready: this.holdId[me] ? 0 : 1 - Math.max(0, this.grabReload[me]) / (GRAB_RELOAD * soon) },
    };
  }

  /**
   * Fire a stinging dart: it costs energy and a reload, and paralyses the target unless its wall stops it.
   * @param {number} i shooter
   * @param {number} j target
   * @returns {boolean} whether the dart got through
   */
  fireDart(i, j) {
    const A = this.agents;
    A.energy[i] -= DART_COST * (0.5 + A.darts[i]);
    this.reload[i] = this.reloadOf(i);
    this.stats.darts++;
    const blocked = this.weaponRng.chance(0.7 * A.armour[j]);
    this.effects.push(FX.dart, A.x[j], A.y[j], this.time, A.radius[j], A.id[j], A.x[i], A.y[i], A.id[i]);
    if (blocked) return false;
    this.paralysed[j] = Math.max(this.paralysed[j], A.dartParalysis[i]);
    if (this.isPlayers(j)) this.hurtPlayer("attack");
    return true;
  }

  /**
   * Whether a body can jump now.
   * @param {number} i
   */
  jetReady(i) {
    if (this.jetReload[i] > 0 || this.paralysed[i] > 0) return false;
    return this.agents.jet[i] > 0;
  }

  /**
   * Jump: the contractile vacuole at the rear empties in one squirt, throwing the body along a direction. It costs energy, and the vacuole takes a few seconds to refill.
   * @param {number} i
   * @param {number} dirX unit direction
   * @param {number} dirY
   */
  fireJet(i, dirX, dirY) {
    const A = this.agents;
    // Thick water soaks up a small body's jump, as it slows its swimming.
    const burst = (A.jetBurst[i] * SWIM_PACE) / this.dragOf(i);
    if (burst <= 0) return;
    A.heading[i] = Math.atan2(dirY, dirX);
    this.kick(i, dirX * burst, dirY * burst);
    A.energy[i] -= JET_COST * (0.5 + A.jet[i]);
    this.jetReload[i] = JET_RELOAD * this.readiness(i);
    this.lastJet[i] = this.time;
    // A jump tears a seized body free: the jet is the way out of a pair of tentacles.
    this.breakFree(i);
    const x = A.x[i];
    const y = A.y[i];
    const size = A.radius[i];
    // Logged at the rear, with the direction of the jump as its second point.
    this.effects.push(FX.jet, x - dirX * size, y - dirY * size, this.time, size, A.id[i], x + dirX * size * 2, y + dirY * size * 2);
    this.stats.jets++;
  }

  /**
   * Release a toxin cloud around a cell. It costs energy and time to make more.
   * @param {number} i
   */
  releaseToxin(i) {
    const A = this.agents;
    A.energy[i] -= TOXIN_COST * (0.5 + A.toxin[i]);
    this.toxinCooldown[i] = TOXIN_COOLDOWN * this.readiness(i);
    this.clouds.add(A.x[i], A.y[i], A.radius[i] + CLOUD_REACH, A.toxin[i], A.id[i], A.genome(i), A.z[i]);
    this.effects.push(FX.cloud, A.x[i], A.y[i], this.time, A.radius[i], A.id[i]);
    this.stats.clouds++;
  }

  /**
   * Whether toxin cloud k spares cell i: its maker and the maker's strain share the immunity that comes with making it. The same rule holds for every cell, the player's too.
   * @param {number} k cloud
   * @param {number} i slot
   */
  spares(k, i) {
    const A = this.agents;
    const C = this.clouds;
    if (C.owner[k] === A.id[i]) return true;
    // Genetic distance to the maker, without allocating views of the two genomes.
    const a = k * GENE_COUNT;
    const b = i * GENE_COUNT;
    let sum = 0;
    for (let g = 0; g < GENE_COUNT; g++) {
      const d = C.genomes[a + g] - A.genomes[b + g];
      sum += d * d;
    }
    return Math.sqrt(sum / GENE_COUNT) < STRAIN_DISTANCE;
  }

  /**
   * Spines stab a body and knock it back, away from the cell that bears them.
   * @param {number} i the body knocked back
   * @param {number} j the spiny cell
   * @param {number} sharp 0..1, how far the spines are past being felt
   */
  knockBack(i, j, sharp) {
    const A = this.agents;
    const dx = wrapDelta(A.x[i] - A.x[j], this.width);
    const dy = wrapDelta(A.y[i] - A.y[j], this.height);
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const speed = (SPINE_KNOCK * (0.5 + 0.5 * sharp)) / Math.sqrt(A.mass[i]);
    this.kick(i, (dx / len) * speed, (dy / len) * speed);
  }

  /**
   * Whether cell j's spines cover the side cell i is on, measured from j's nose.
   * @param {number} j
   * @param {number} i
   */
  spinesFace(j, i) {
    const A = this.agents;
    const a = this.sideOf(j, wrapDelta(A.x[i] - A.x[j], this.width), wrapDelta(A.y[i] - A.y[j], this.height));
    const m = A.spikeArc[j];
    return inArc(m, a) || inArc(m, a - SPINE_REACH) || inArc(m, a + SPINE_REACH);
  }

  /**
   * Where something at an offset from cell i lies round its membrane, as an angle from where it faces (see
   * `cell-layout.js`): a body faces its heading.
   * @param {number} i
   * @param {number} dx
   * @param {number} dy
   */
  sideOf(i, dx, dy) {
    const A = this.agents;
    const facing = A.heading[i];
    return wrapAngle(Math.atan2(dy, dx) - facing);
  }

  /**
   * Whether one of cell i's parts, by its arc mask, meets something at an offset from it: a mouth meeting
   * food, a jaw or a pseudopod its prey.
   * @param {number} i
   * @param {number} mask
   * @param {number} dx
   * @param {number} dy
   */
  partFaces(i, mask, dx, dy) {
    if (mask === 0xffffffff) return true;
    return inArc(mask, this.sideOf(i, dx, dy));
  }

  /**
   * Whether cell i has a dart sac facing cell j and a clear line to it.
   * @param {number} i
   * @param {number} j
   */
  aims(i, j) {
    const A = this.agents;
    const dx = wrapDelta(A.x[j] - A.x[i], this.width);
    const dy = wrapDelta(A.y[j] - A.y[i], this.height);
    return inArc(A.dartArc[i], this.sideOf(i, dx, dy)) && this.clearShot(i, j);
  }

  /**
   * Seconds cell i needs to reload its darts: each dart sac past the first shortens it.
   * @param {number} i
   */
  reloadOf(i) {
    return (DART_RELOAD * this.readiness(i)) / Math.sqrt(Math.max(1, this.agents.dartSacs[i]));
  }

  /**
   * How long cell i's weapons take to be ready again, against a cell with no brain.
   * @param {number} i
   */
  readiness(i) {
    return 1 - NERVE_READY * this.agents.nerve[i];
  }

  /** Whether a body can lunge now. @param {number} i */
  lungeReady(i) {
    return this.agents.muscle[i] > 0 && this.lungeReload[i] <= 0 && this.paralysed[i] <= 0;
  }

  /**
   * Lunge: every muscle at once throws the body the way it faces, and for a moment its jaws strike harder.
   * @param {number} i
   */
  lunge(i) {
    const A = this.agents;
    const h = A.heading[i];
    const dx = Math.cos(h);
    const dy = Math.sin(h);
    const burst = this.topSpeed(i) * (LUNGE_BURST[0] + (LUNGE_BURST[1] - LUNGE_BURST[0]) * A.muscle[i]);
    this.kick(i, dx * burst, dy * burst);
    A.energy[i] -= LUNGE_COST * A.reproduceAt[i];
    this.lungeReload[i] = LUNGE_RELOAD * this.readiness(i);
    this.lunging[i] = LUNGE_TIME;
    const r = A.radius[i];
    this.effects.push(FX.lunge, A.x[i] - dx * r, A.y[i] - dy * r, this.time, r, A.id[i], A.x[i] + dx * r * 2, A.y[i] + dy * r * 2);
    this.stats.lunges++;
  }

  /** How far beyond its edge a body's tentacles reach. @param {number} i */
  tentacleReach(i) {
    const A = this.agents;
    return A.radius[i] * (TENTACLE_REACH[0] + (TENTACLE_REACH[1] - TENTACLE_REACH[0]) * A.tentacles[i]);
  }

  /**
   * Whether body i's tentacles could seize body j now: they are ready, it is in their reach and layer, on a
   * side they cover, light enough to hold, and in no one else's.
   * @param {number} i
   * @param {number} j
   */
  canGrab(i, j) {
    const A = this.agents;
    if (!(A.tentacles[i] > 0) || this.grabReload[i] > 0 || this.holdId[i] || this.paralysed[i] > 0) return false;
    if (i === j || !A.alive[j] || this.heldBy[j] || A.mass[j] > GRAB_MASS * A.mass[i]) return false;
    if (this.depthLayers && !meets(A.z[i], A.z[j])) return false;
    const dx = wrapDelta(A.x[j] - A.x[i], this.width);
    const dy = wrapDelta(A.y[j] - A.y[i], this.height);
    if (Math.hypot(dx, dy) - A.radius[i] - A.radius[j] > this.tentacleReach(i)) return false;
    return this.partFaces(i, A.tentacleArc[i], dx, dy);
  }

  /** The nearest body i's tentacles could seize, or -1. @param {number} i */
  nearestToGrab(i) {
    const A = this.agents;
    let best = -1;
    let bestGap = Infinity;
    for (let j = 0; j < A.highWater; j++) {
      if (!this.canGrab(i, j)) continue;
      const gap = Math.hypot(wrapDelta(A.x[j] - A.x[i], this.width), wrapDelta(A.y[j] - A.y[i], this.height)) - A.radius[j];
      if (gap < bestGap) {
        best = j;
        bestGap = gap;
      }
    }
    return best;
  }

  /**
   * Seize a body: the tentacles close on it and draw it round to a mouth, held off its own spikes, until their
   * grip tires or it tears free with a jet.
   * @param {number} i
   * @param {number} j
   */
  grab(i, j) {
    const A = this.agents;
    A.energy[i] -= GRAB_COST * A.reproduceAt[i];
    this.holdSlot[i] = j;
    this.holdId[i] = A.id[j];
    this.heldBy[j] = A.id[i];
    this.holdLeft[i] = HOLD_TIME[0] + (HOLD_TIME[1] - HOLD_TIME[0]) * A.tentacles[i];
    // The mouth it is drawn to: a jaw or a needle if the body has one.
    const at = /** @type {Phenotype} */ (A.phenotype[i]).partAngles;
    this.holdAt[i] = at?.[PART.jaw][0] ?? at?.[PART.stylet][0] ?? at?.[PART.filter][0] ?? 0;
    this.effects.push(FX.grab, A.x[j], A.y[j], this.time, A.radius[j], A.id[j], A.x[i], A.y[i], A.id[i]);
    this.stats.grabs++;
    if (this.isPlayers(j)) this.hurtPlayer("held");
  }

  /** Let go of whatever a body holds. @param {number} i */
  letGo(i) {
    if (!this.holdId[i]) return;
    const j = this.holdSlot[i];
    if (this.agents.id[j] === this.holdId[i]) this.heldBy[j] = 0;
    this.holdId[i] = 0;
    this.holdLeft[i] = 0;
    this.grabReload[i] = GRAB_RELOAD * this.readiness(i);
  }

  /** Free a body from whatever holds it. @param {number} j */
  breakFree(j) {
    if (!this.heldBy[j]) return;
    const i = this.agents.slotOf(this.heldBy[j]);
    if (i >= 0) this.letGo(i);
    this.heldBy[j] = 0;
  }

  /**
   * Draw every seized body in to its captor's mouth, the two sharing the pull by their mass, and let go of
   * those whose time is up or who are gone.
   * @param {number} dt
   */
  holdFast(dt) {
    const A = this.agents;
    const pull = 1 - Math.exp(-DRAW_IN * dt);
    for (let i = 0; i < A.highWater; i++) {
      if (!this.holdId[i]) continue;
      const j = this.holdSlot[i];
      this.holdLeft[i] -= dt;
      if (!A.alive[i] || !A.alive[j] || A.id[j] !== this.holdId[i] || this.holdLeft[i] <= 0 || this.paralysed[i] > 0) {
        this.letGo(i);
        continue;
      }
      const a = A.heading[i] + this.holdAt[i];
      const out = A.radius[i] + A.radius[j];
      const dx = wrapDelta(A.x[i] + Math.cos(a) * out - A.x[j], this.width) * pull;
      const dy = wrapDelta(A.y[i] + Math.sin(a) * out - A.y[j], this.height) * pull;
      const share = A.mass[i] / (A.mass[i] + A.mass[j]);
      this.shove(j, dx * share, dy * share);
      this.shove(i, -dx * (1 - share), -dy * (1 - share));
      // It goes where its captor goes.
      A.vx[j] += (A.vx[i] - A.vx[j]) * pull;
      A.vy[j] += (A.vy[i] - A.vy[j]) * pull;
    }
  }

  /**
   * Whether a body is the player's.
   * @param {number} i slot
   */
  isPlayers(i) {
    return this.agents.id[i] === this.playerId;
  }

  /**
   * Note that the player was hurt just now, and by what, for the HUD and the halo: a hit on any cell of
   * its body counts.
   * @param {"spines" | "attack" | "nibble" | "held"} by
   */
  hurtPlayer(by) {
    this.playerHurtAt = this.time;
    this.playerHurtBy = by;
  }

  /**
   * Whether spiny cell j's spines prick cell i on contact: they are sharp enough to be felt, they cover
   * the side i touches, i is not still smarting from a prick, and i is not a hunter biting j, whose
   * bite already meets the spines (see `bite`).
   * @param {number} j the spiny cell
   * @param {number} i the cell it touches
   */
  pricks(j, i) {
    const A = this.agents;
    return A.spines[j] > SPINE_FELT && this.prickReload[i] <= 0 && !this.canEat(i, j) && !this.nibbles(i, j) && this.spinesFace(j, i);
  }

  /**
   * Spiny cell j's spines prick cell i: it loses energy and is knocked away from them. Armour and a
   * tissue body's shared cells soften it.
   * @param {number} j the spiny cell
   * @param {number} i the pricked cell
   * @param {number} closing speed at which they met
   */
  prick(j, i, closing) {
    const A = this.agents;
    this.prickReload[i] = PRICK_RELOAD;
    const sharp = (A.spines[j] - SPINE_FELT) / (1 - SPINE_FELT);
    const damage = (PRICK_DAMAGE * sharp * Math.min(1.5, closing / 20) * (1 - 0.75 * A.armour[i])) / Math.sqrt(this.bodyShares(i));
    A.energy[i] -= damage;
    this.knockBack(i, j, sharp);
    this.stats.pricks++;
    if (damage >= PRICK_SHOWN) {
      const mx = A.x[i] + wrapDelta(A.x[j] - A.x[i], this.width) * (A.radius[i] / (A.radius[i] + A.radius[j]));
      const my = A.y[i] + wrapDelta(A.y[j] - A.y[i], this.height) * (A.radius[i] / (A.radius[i] + A.radius[j]));
      this.effects.push(FX.prick, mx, my, this.time, A.radius[i], A.id[i], mx, my, A.id[j]);
    }
    if (this.isPlayers(i)) this.hurtPlayer("spines");
    // A body of many cells pays for what its stores cannot out of its flesh (`feed`).
    if (A.energy[i] <= 0 && A.cells[i] <= 1) {
      this.stats.kills++;
      this.spoils(j, i);
      this.burst(i, A.id[j]);
      this.die(i);
    }
  }

  /**
   * Whether a body can bite at all: it has a jaw, or a stylet to do a jaw's work.
   * @param {number} j
   */
  bites(j) {
    return (this.agents.jawArc[j] | this.agents.styletArc[j]) !== 0;
  }

  /**
   * Whether body i is a hunter whose mouth fits body j.
   * @param {number} i
   * @param {number} j
   */
  canEat(i, j) {
    return this.agents.diet[i] > PREDATOR_DIET && this.bites(i) && this.agents.radius[j] < this.gapeOf(i);
  }

  /**
   * Whether cell j is a wild hunter that would take on a body of radius r: its jaws close on it and it can
   * hold it (`HOLD`). What prey flees, and what the player is warned of.
   * @param {number} j
   * @param {number} r
   */
  hunts(j, r) {
    return this.agents.diet[j] > PREDATOR_DIET && r < this.gapeOf(j) * HOLD && this.bites(j);
  }

  /**
   * Whether cell j is a hunter that would go for body i: it could hold it (`hunts`), or i is a body of many cells
   * that j would find worth eating away (`nibbleWorth`).
   * @param {number} j
   * @param {number} i
   */
  menaces(j, i) {
    const A = this.agents;
    if (A.diet[j] <= PREDATOR_DIET) return false;
    return this.hunts(j, A.radius[i]) || (A.cells[i] > 1 && this.nibbles(j, i) && this.nibbleWorth(j, i, Math.min(1, A.diet[j] * 1.15)));
  }

  /**
   * Whether body j is bearing down on something at an offset (dx, dy) from it to j, d away: it is close, for
   * its size, and heading this way.
   * @param {number} j
   * @param {number} dx from the thing to j
   * @param {number} dy
   * @param {number} d
   * @param {number} r the thing's radius
   */
  bearsDown(j, dx, dy, d, r) {
    const A = this.agents;
    if (d - r - A.radius[j] > A.radius[j] * 2) return false;
    // Within about 40 degrees of its way.
    return -(A.vx[j] * dx + A.vy[j] * dy) > 0.77 * A.speed[j] * d;
  }

  /**
   * How firmly hunter i grips prey j, 0..1: a body heavier than its own drags it about, and a bite takes less.
   * @param {number} i
   * @param {number} j
   */
  gripOf(i, j) {
    return Math.min(1, this.agents.mass[i] / Math.max(1e-6, this.agents.mass[j]));
  }

  /**
   * Energy a full, unhindered bite by hunter i takes from body j, before the prey's spines or the hunter's
   * grip: by its diet and size, less the prey's wall (which a stylet drills through), shared among a tissue body's cells.
   * @param {number} i
   * @param {number} j
   */
  biteOf(i, j) {
    const A = this.agents;
    return (0.9 * A.diet[i] * (A.radius[i] / 10) * (1 - (A.stylet[i] > 0 ? WALL_STOPS_NEEDLE : WALL_STOPS) * A.armour[j]) * BITE_MOUTHFUL * (A.jawArc[i] ? 1 : NEEDLE_BITE)) / Math.sqrt(this.bodyShares(j));
  }

  /**
   * What a bout of nibbles (`NIBBLE_BOUT`) at a big body gives hunter i.
   * @param {number} i
   * @param {number} j
   * @param {number} meatEff
   */
  nibbleYield(i, j, meatEff) {
    return NIBBLE_BOUT * this.tornOf(i, j) * this.agents.adultMass[j] * CORPSE_ENERGY * meatEff * MEAT_GAIN;
  }

  /**
   * Share of tissue body j a full bite by hunter i tears away (`tornBy`), less what its wall turns.
   * @param {number} i
   * @param {number} j
   */
  tornOf(i, j) {
    const A = this.agents;
    const wall = 1 - (A.stylet[i] > 0 ? WALL_STOPS_NEEDLE : WALL_STOPS) * A.armour[j];
    return tornBy(this.gapeOf(i), A.radius[j]) * wall * (A.jawArc[i] ? 1 : NEEDLE_BITE);
  }

  /** How many new things the Cell editor would offer the player's line now: its broods' gains and its fragments'. */
  get news() {
    const me = this.playerSlot;
    if (me < 0) return 0;
    let n = 0;
    for (const o of this.offers) if (o.gain) n++;
    for (const o of offersFromFragments(this.agents.genome(me), this.held.list(me))) if (o.gain) n++;
    return n;
  }

  /** Cells the player's body has now, and when whole; 1 and 1 for a lone cell. */
  get playerCells() {
    const me = this.playerSlot;
    if (me < 0) return { now: 1, whole: 1 };
    const whole = this.agents.cells[me];
    return { now: cellsLeft(whole, this.agents.growth[me]), whole };
  }

  /**
   * Whether a bout of nibbles at a big body is worth a wild hunter's while (`MIN_MEAL`): only one with a mouth of
   * some size against the body (`NIBBLE_FROM`) gets through its skin, so a small one leaves it alone (the
   * bumper rule).
   * @param {number} i
   * @param {number} j
   * @param {number} meatEff
   */
  nibbleWorth(i, j, meatEff) {
    return this.gapeOf(i) >= NIBBLE_FROM * this.agents.radius[j] && this.nibbleYield(i, j, meatEff) >= MIN_MEAL * this.agents.reproduceAt[i];
  }

  /**
   * Whether hunter i can nibble body j: j is a tissue body too wide for i's mouth (`NIBBLE_POWER`).
   * @param {number} i
   * @param {number} j
   */
  nibbles(i, j) {
    const A = this.agents;
    return A.cells[j] > 1 && A.diet[i] > PREDATOR_DIET && this.bites(i) && A.radius[j] >= this.gapeOf(i);
  }

  /**
   * What share of a full bite hunter i's nibble of body cell j takes: as its mouth is of the body's width,
   * raised to `NIBBLE_POWER`.
   * @param {number} i
   * @param {number} j
   */
  nibbleShare(i, j) {
    return Math.pow(Math.min(1, this.gapeOf(i) / Math.max(1e-6, this.agents.radius[j])), NIBBLE_POWER);
  }

  /**
   * An alga cell i is pressed against but cannot eat, because it is too big for its mouth; -1 when there
   * is none. A read-only query for the HUD and renderer.
   * @param {number} i
   */
  tooBigToEat(i) {
    const A = this.agents;
    if (i < 0 || !A.alive[i]) return -1;
    const food = this.food;
    const r = A.radius[i];
    for (let j = 0; j < food.count; j++) {
      const fr = food.r[j];
      if (food.energy[j] <= 0 || food.kind[j] !== 0 || food.guard[j] !== GUARD.none || foodYield(r, A.gape[i], fr) > 0) continue;
      if (this.depthLayers && !meets(A.z[i], food.z[j])) continue;
      const gap = Math.hypot(wrapDelta(food.x[j] - A.x[i], this.width), wrapDelta(food.y[j] - A.y[i], this.height)) - r - fr * FOOD_BODY;
      if (gap < 2) return j;
    }
    return -1;
  }

  /**
   * A guarded alga cell i is touching but has not the part to open; -1 when there is none. A read-only query
   * for the HUD and renderer, so a shut larder always says what would open it.
   * @param {number} i
   */
  shutFood(i) {
    const A = this.agents;
    if (i < 0 || !A.alive[i]) return -1;
    const food = this.food;
    for (let j = 0; j < food.count; j++) {
      const guard = food.guard[j];
      if (guard === GUARD.none || food.energy[j] <= 0 || this.opens(i, guard)) continue;
      if (this.depthLayers && !meets(A.z[i], food.z[j])) continue;
      const gap = Math.hypot(wrapDelta(food.x[j] - A.x[i], this.width), wrapDelta(food.y[j] - A.y[i], this.height)) - A.radius[i] - food.r[j] * FOOD_BODY;
      if (gap < 2) return j;
    }
    return -1;
  }

  /**
   * A body that hunter i is pressed against but cannot bite, because it is too wide for its mouth; -1
   * when there is none. A read-only query for the HUD and renderer.
   * @param {number} i
   */
  tooBigToBite(i) {
    const A = this.agents;
    if (i < 0 || A.diet[i] <= PREDATOR_DIET) return -1;
    for (let j = 0; j < A.highWater; j++) {
      if (!A.alive[j] || j === i || !this.sameLayer(A.z[i], A.z[j]) || this.canEat(i, j)) continue;
      const gap = Math.hypot(wrapDelta(A.x[j] - A.x[i], this.width), wrapDelta(A.y[j] - A.y[i], this.height)) - A.radius[i] - A.radius[j];
      if (gap < 2) return j;
    }
    return -1;
  }

  /**
   * The widest body a cell can bite.
   * @param {number} i
   */
  gapeOf(i) {
    return this.agents.gape[i];
  }

  /**
   * Predator i swallows prey j whole: the whole body is the meal, and nothing is left behind. Engulfed
   * DNA sometimes survives digestion and stays with the predator as a fragment.
   * @param {number} i
   * @param {number} j
   * @param {number} meatEff
   */
  engulf(i, j, meatEff) {
    const A = this.agents;
    // The prey's stores plus its whole body, as rich as flesh bitten from it.
    const meal = (Math.max(0, A.energy[j]) + CORPSE_ENERGY * A.mass[j]) * meatEff * MEAT_GAIN * (1 + GUT_GAIN * A.gut[i]);
    this.lastMeal[i] = this.time;
    A.energy[i] += meal;
    this.noteMeal(i, meal);
    this.effects.push(FX.engulf, A.x[j], A.y[j], this.time, A.radius[j], A.id[i], A.x[j], A.y[j], A.id[j], /** @type {Phenotype} */ (A.phenotype[j]).hue);
    // Swallowed whole, its genes come too: the hunter takes up its most distinctive one.
    this.spoils(i, j);
    if (this.isPlayers(j)) this.hurtPlayer("attack");
    this.stats.kills++;
    this.stats.engulfed++;
    this.die(j, false);
  }

  /**
   * The open sea beyond the tide pool is full of life, and now and then a cell drifts in to fill a role
   * the pool has lost or nearly lost: a giant, an ordinary hunter, or a cell armed with darts or toxin.
   * Newcomers land well away from the player and then evolve like everyone else.
   * @param {number} dt
   */
  openSea(dt) {
    if (!this.options.openSea) return;
    this.openSeaTimer += dt;
    if (this.openSeaTimer < OPEN_SEA_EVERY) return;
    this.openSeaTimer = 0;
    if (this.agents.count < 12) return;
    if (this.giants < ROLE_FLOOR.giants && this.driftIn(giantGenome(this.rng), GIANT_LINEAGE)) this.giants++;
    if (this.hunters < ROLE_FLOOR.hunters && this.driftIn(hunterGenome(this.rng, this.meanGenome[G.size]), lineageOf(founderOf("stalker")))) this.hunters++;
    if (this.armed < ROLE_FLOOR.armed) {
      const g = armedGenome(this.rng);
      if (this.driftIn(g, lineageOf(founderOf(g[G.toxin] > g[G.extrusomes] ? "bloomer" : "stalker")))) this.armed++;
    }
    // Every founding species stays in the pool: one that has nearly died out is joined by a newcomer of
    // its kind, on its own stream so the roles' newcomers above are unchanged.
    const A = this.agents;
    this.lineageCount.fill(0);
    for (let i = 0; i < A.highWater; i++) if (A.alive[i]) this.lineageCount[A.lineage[i]]++;
    FOUNDERS.forEach((f, k) => {
      if (this.lineageCount[k + 1] < (f.floor ?? SPECIES_FLOOR)) this.driftIn(founderGenome(this.speciesRng, f), k + 1);
    });
  }

  /**
   * A cell drifts in from the open sea, landing anywhere but in the player's sight (`ARRIVAL_CLEAR`).
   * @param {Genome} genome
   * @param {number} lineage its founding species' label (see `AgentStore.lineage`)
   * @returns {boolean} whether there was room
   */
  driftIn(genome, lineage) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 8; tries++) {
      [x, y] = this.homePoint(this.rng, lineage);
      const dx = wrapDelta(x - this.lastPlayerX, this.width);
      const dy = wrapDelta(y - this.lastPlayerY, this.height);
      if (dx * dx + dy * dy > ARRIVAL_CLEAR * ARRIVAL_CLEAR) break;
    }
    [x, y] = this.nearestClear(x, y, expressCell(genome).radius);
    const slot = this.agents.spawn(genome, { x, y, heading: this.rng.range(-3, 3), energy: 0, lineage });
    if (slot < 0) return false;
    this.agents.energy[slot] = this.agents.reproduceAt[slot] * 0.5;
    this.agents.setGrowth(slot, growthTarget(this.agents.energy[slot], this.agents.reproduceAt[slot]));
    this.stats.immigrants++;
    return true;
  }

  /**
   * Find the nearest hunter that would take the player's body on, within `DANGER_SENSE`,
   * for the HUD and renderer,
   * and warn when one comes close after a quiet spell. This is information for the person playing; no
   * cell's behaviour depends on it.
   */
  noteDanger() {
    const A = this.agents;
    const me = this.playerSlot;
    this.dangerSlot = -1;
    this.dangerDist = Infinity;
    if (me >= 0) {
      const x = A.x[me];
      const y = A.y[me];
      const body = A.radius[me];
      const reach = DANGER_SENSE * A.senseRadius[me];
      for (let j = 0; j < A.highWater; j++) {
        // Every hunter that would take the player's body on, and no other (`hunts`): it named only those half
        // as big again, while most bites came from hunters 1.1 to 1.4 times the player's size (2026-12-22).
        if (!A.alive[j] || j === me || !this.menaces(j, me)) continue;
        // A hunter in another layer is no danger (depth.js).
        if (this.depthLayers && !meets(A.z[me], A.z[j])) continue;
        const d = Math.hypot(wrapDelta(A.x[j] - x, this.width), wrapDelta(A.y[j] - y, this.height)) - A.radius[j] - body;
        if (d < reach && d < this.dangerDist) {
          this.dangerDist = d;
          this.dangerSlot = j;
        }
      }
    }
    if (this.dangerSlot < 0) {
      if (this.dangerQuietSince < 0) this.dangerQuietSince = this.time;
      return;
    }
    if (this.dangerQuietSince >= 0 && this.time - this.dangerQuietSince > 15) this.events.push({ type: "danger" });
    this.dangerQuietSince = -1;
  }

  /**
   * Predator i takes a mouthful of prey j on contact, then swallows it (see HANDLING), which jolts the
   * prey free for a moment; spines hurt the attacker.
   * @param {number} i
   * @param {number} j
   * @param {number} meatEff
   * @param {number} [share] of a full bite: less for a nibble at a body too wide for the mouth (`nibbleShare`)
   */
  bite(i, j, meatEff, share = 1) {
    const A = this.agents;
    // Spines on the side the attacker comes from stab it before it can close its mouth: it gets only a
    // nibble, takes a hit, lets go and backs off, for longer the sharper they are. Stubby primordial
    // spines barely register.
    const sharp = Math.max(0, (A.spines[j] - SPINE_FELT) / (1 - SPINE_FELT));
    // Tentacles hold a seized body off its spikes.
    const stabbed = sharp > 0 && this.heldBy[j] !== A.id[i] && this.spinesFace(j, i);
    const struck = this.lunging[i] > 0 ? 1 + LUNGE_BITE * A.muscle[i] : 1;
    // A tissue body's cells share the bite (`biteOf`), and heavy prey is gripped less firmly; a nibble's share
    // already says how little of the body the mouth takes in.
    const damage = struck * share * (stabbed ? SPINY_NIBBLE : 1) * (share < 1 ? 1 : this.gripOf(i, j)) * this.biteOf(i, j);
    this.handling[i] = HANDLING;
    const many = A.cells[j] > 1;
    let taken;
    if (many) {
      // A body of many cells loses the cells the mouth closed on, not its life: it shrinks bite by bite.
      const torn = Math.min(A.growth[j], this.tornOf(i, j) * struck * (stabbed ? SPINY_NIBBLE : 1));
      taken = torn * A.adultMass[j] * CORPSE_ENERGY;
      A.setGrowth(j, Math.max(0.01, A.growth[j] - torn));
      this.effects.push(FX.torn, A.x[j], A.y[j], this.time, torn * A.cells[j], A.id[j]);
    } else {
      taken = Math.min(A.energy[j], damage);
      A.energy[j] -= taken;
    }
    // Flesh is a rich meal: a hunter keeps more than it takes from its prey's stores.
    const got = taken * meatEff * MEAT_GAIN * A.mouth[i] * (1 + GUT_GAIN * A.gut[i]);
    A.energy[i] += got;
    this.noteMeal(i, got);
    this.lastMeal[i] = this.time;
    if (this.isPlayers(j)) this.hurtPlayer(share < 1 ? "nibble" : "attack");
    const mx = A.x[j] + wrapDelta(A.x[i] - A.x[j], this.width) * (A.radius[j] / (A.radius[i] + A.radius[j]));
    const my = A.y[j] + wrapDelta(A.y[i] - A.y[j], this.height) * (A.radius[j] / (A.radius[i] + A.radius[j]));
    this.effects.push(FX.bite, mx, my, this.time, Math.min(A.radius[i], A.radius[j]), A.id[j], mx, my, A.id[i]);
    // The bitten body flinches away from the mouth, less from a nibble.
    const jx = wrapDelta(A.x[j] - A.x[i], this.width);
    const jy = wrapDelta(A.y[j] - A.y[i], this.height);
    const jl = Math.hypot(jx, jy);
    if (jl > 1e-6) {
      const jolt = (share * BITE_JOLT) / Math.sqrt(A.mass[j]);
      this.kick(j, (jx / jl) * jolt, (jy / jl) * jolt);
    }
    this.startled[j] = ESCAPE_TIME;
    // A toxic cell under attack releases a cloud of toxin.
    if (A.toxin[j] > 0 && this.toxinCooldown[j] <= 0 && A.alive[j]) this.releaseToxin(j);
    if (stabbed) {
      A.energy[i] -= 0.25 * sharp;
      this.recoil[i] = RECOIL * sharp;
      this.knockBack(i, j, sharp);
      this.effects.push(FX.spine, mx, my, this.time, A.radius[j], A.id[i], mx, my, A.id[j]);
      if (this.isPlayers(i)) this.hurtPlayer("spines");
    }
    // A killer takes up its victim's most distinctive gene, whichever of them dies.
    if (many ? A.growth[j] < BODY_LAST : A.energy[j] <= 0) {
      this.stats.kills++;
      if (A.alive[i]) this.spoils(i, j);
      this.burst(j, A.id[i]);
      this.die(j);
    }
    // A biter killed on its prey's spines is as dead as any kill; a body of many cells pays out of its flesh.
    if (A.energy[i] <= 0 && A.cells[i] <= 1) {
      this.stats.kills++;
      if (A.alive[j]) this.spoils(j, i);
      this.burst(i, A.id[j]);
      this.die(i);
    }
  }

  /**
   * Log a cell bursting open from a violent death (bites, spines, toxin), for the renderer and audio.
   * Swallowed cells and starved ones do not burst.
   * @param {number} i the dying cell
   * @param {number} by agent id of its killer, 0 for none
   */
  burst(i, by) {
    const A = this.agents;
    this.effects.push(FX.burst, A.x[i], A.y[i], this.time, A.radius[i], A.id[i], A.x[i], A.y[i], by, /** @type {Phenotype} */ (A.phenotype[i]).hue);
  }

  /** Recompute the population-mean genome. */
  refreshMeanGenome() {
    const A = this.agents;
    const mean = this.meanGenome;
    mean.fill(0);
    let n = 0;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      n++;
      const base = i * GENE_COUNT;
      for (let g = 0; g < GENE_COUNT; g++) mean[g] += A.genomes[base + g];
    }
    if (n > 0) for (let g = 0; g < GENE_COUNT; g++) mean[g] /= n;
    this.meanAt = this.time;
    let giants = 0;
    let hunters = 0;
    let armed = 0;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      if (A.adultRadius[i] >= GIANT_RADIUS) giants++;
      else if (A.diet[i] > PREDATOR_DIET) hunters++;
      if (A.darts[i] > 0 || A.toxin[i] > 0) armed++;
    }
    this.giants = giants;
    this.hunters = hunters;
    this.armed = armed;
    // The player's kind: every living cell of its strain, the player's own body included.
    let kin = 0;
    const me = this.playerSlot;
    if (me >= 0) {
      const mine = A.genome(me);
      for (let i = 0; i < A.highWater; i++) if (A.alive[i] && geneticDistance(mine, A.genome(i)) < STRAIN_DISTANCE) kin++;
    }
    this.kin = kin;
  }

  /**
   * A dying cell may release a fragment of its DNA. The fragment carries one of its cell genes, most
   * likely one where it differs most from the population: what made it unusual.
   * @param {number} j
   * @param {number} chance
   */
  releaseFragment(j, chance) {
    if (!this.fragmentRng.chance(chance)) return;
    const gene = this.distinctiveGene(j);
    this.fragments.add(this.agents.x[j], this.agents.y[j], gene, this.agents.genomes[j * GENE_COUNT + gene], this.sourceOf(j));
    this.stats.fragmentsReleased++;
  }

  /** A gene shed by some cell of the pool drifts within the player's reach, if one asked has any its line would gain by. */
  shedNear() {
    const rng = this.shedRng;
    this.shedAt = this.time + rng.range(SHED_EVERY[0], SHED_EVERY[1]);
    const A = this.agents;
    const me = this.playerSlot;
    if (me < 0 || this.held.count(me) >= HELD_SLOTS) return;
    for (let k = 0; k < SHED_ASKS; k++) {
      const j = rng.int(0, A.highWater);
      if (!A.alive[j] || j === me || A.lineage[j] === 0) continue;
      const gene = this.distinctiveGene(j, rng);
      const value = A.genomes[j * GENE_COUNT + gene];
      const from = this.sourceOf(j);
      if (!offersFromFragments(A.genome(me), [{ gene, value, from }]).some((o) => o.gain)) continue;
      // Asked first for what the line's way of living is short of, so that the way it has taken leads somewhere.
      if (k < SHED_ASKS_WAY && !wantedBy(A.genome(me), gene)) continue;
      const a = rng.range(-Math.PI, Math.PI);
      const d = A.radius[me] + rng.range(SHED_REACH[0], SHED_REACH[1]);
      const [x, y] = this.nearestClear(wrapCoord(A.x[me] + Math.cos(a) * d, this.width), wrapCoord(A.y[me] + Math.sin(a) * d, this.height), 6);
      this.fragments.add(x, y, gene, value, from);
      this.stats.fragmentsReleased++;
      return;
    }
  }

  /**
   * One of a cell's genes a fragment of it would carry, most likely what set it apart from the pool.
   * @param {number} j
   * @param {Rng} [rng]
   */
  distinctiveGene(j, rng = this.fragmentRng) {
    const A = this.agents;
    const base = j * GENE_COUNT;
    const mean = this.meanGenome;
    /** How much a gene sets this cell apart: far more for a part it has and the pool mostly lacks. */
    const apart = (/** @type {number} */ g) => {
      const v = A.genomes[base + g];
      const works = GENES[g].works;
      const rare = works !== undefined && v >= works && mean[g] < works && (g !== G.limbGirth || A.muscle[j] > 0);
      return (Math.abs(v - mean[g]) + 0.02) * (rare ? RARE_PART : 1);
    };
    let total = 0;
    for (const g of CELL_GENES) total += apart(g);
    let pick = rng.next() * total;
    for (const g of CELL_GENES) {
      pick -= apart(g);
      if (pick <= 0) return g;
    }
    return CELL_GENES[CELL_GENES.length - 1];
  }

  /**
   * What kind of cell a fragment of this one comes from.
   * @param {number} j
   * @returns {import("./fragments.js").Source}
   */
  sourceOf(j) {
    return this.agents.cells[j] > 1 ? SOURCE.body : this.agents.diet[j] > PREDATOR_DIET ? SOURCE.hunter : SOURCE.grazer;
  }

  /**
   * Cell i takes up a gene as a fragment it carries, if it has room: a gene of a cell it killed or ate.
   * @param {number} i
   * @param {number} gene
   * @param {number} value
   * @param {import("./fragments.js").Source} from
   * @returns {boolean} whether it was taken
   */
  giveFragment(i, gene, value, from) {
    if (!this.held.take(i, gene, value, from)) return false;
    this.stats.fragmentsTaken++;
    if (this.agents.id[i] === this.playerId) this.events.push({ type: "fragment", gene, value, from });
    return true;
  }

  /**
   * Whether cell i is the player's, with no jaw and no gene of one in hand: a hunter's remains would give it that. Also
   * a read-only query for the HUD and renderer. Allocation-free.
   * @param {number} i
   */
  wantsBite(i) {
    const A = this.agents;
    if (i < 0 || A.id[i] !== this.playerId || A.diet[i] > PREDATOR_DIET) return false;
    const H = this.held;
    for (let k = i * HELD_SLOTS; k < (i + 1) * HELD_SLOTS; k++) if (H.gene[k] === G.diet && H.value[k] > PREDATOR_DIET) return false;
    return true;
  }

  /**
   * The player's line, with no jaw of its own, takes up the mouth of a hunter it kills or eats of: always, where a wild
   * cell has it by chance like any other gene. A concession to play (the user, 2026-12-28): the jaw was found only by a
   * lucky mutation, and by a line that began on plants hardly ever. It is the allele that hunter lived by. With its
   * hands full it gives up one that would do it no good, and takes nothing if each would.
   * @param {number} i
   * @param {number} diet the hunter's
   * @param {import("./fragments.js").Source} from
   */
  takeBite(i, diet, from) {
    if (!this.wantsBite(i)) return;
    const A = this.agents;
    const held = this.held.list(i);
    if (!held.some((f) => f.gene === G.diet) && held.length >= HELD_SLOTS) {
      const idle = held.findIndex((f) => !offersFromFragments(A.genome(i), [f]).some((o) => o.gain));
      if (idle < 0) return;
      this.held.clear(i);
      held.forEach((f, k) => {
        if (k !== idle) this.held.take(i, f.gene, f.value, f.from);
      });
    }
    this.giveFragment(i, G.diet, diet, from);
  }

  /**
   * A killer takes up a fragment of its victim's most distinctive gene; if it has no room, the fragment
   * spills into the water where the victim died.
   * @param {number} killer
   * @param {number} victim
   */
  spoils(killer, victim) {
    if (this.agents.diet[victim] > PREDATOR_DIET) this.takeBite(killer, this.agents.diet[victim], this.sourceOf(victim));
    const gene = this.distinctiveGene(victim);
    const value = this.agents.genomes[victim * GENE_COUNT + gene];
    const from = this.sourceOf(victim);
    if (this.giveFragment(killer, gene, value, from)) return;
    this.fragments.add(this.agents.x[victim], this.agents.y[victim], gene, value, from);
    this.stats.fragmentsReleased++;
  }

  /**
   * Take up loose fragments the cell touches, while it has room to carry them.
   * @param {number} i
   * @param {number} reach
   */
  takeFragments(i, reach) {
    const F = this.fragments;
    if (F.count === 0) return;
    const A = this.agents;
    for (let k = 0; k < F.count; k++) {
      if (!F.loose[k]) continue;
      const dx = wrapDelta(F.x[k] - A.x[i], this.width);
      const dy = wrapDelta(F.y[k] - A.y[i], this.height);
      if (dx * dx + dy * dy > reach * reach) continue;
      const from = /** @type {import("./fragments.js").Source} */ (F.from[k]);
      if (!this.held.take(i, F.gene[k], F.value[k], from)) return;
      F.loose[k] = 0;
      this.stats.fragmentsTaken++;
      if (A.id[i] === this.playerId) this.events.push({ type: "fragment", gene: F.gene[k], value: F.value[k], from });
    }
  }

  /**
   * A wild cell's daughter splices in each fragment her parent carried, by chance.
   * @param {number} parent slot
   * @param {Genome} daughter modified in place
   * @returns {number} bit mask of the parent's fragment slots that were carried but not spliced in
   */
  spliceByChance(parent, daughter) {
    const H = this.held;
    let kept = 0;
    for (let k = 0; k < HELD_SLOTS; k++) {
      const i = parent * HELD_SLOTS + k;
      if (H.gene[i] < 0) continue;
      if (this.fragmentRng.chance(SPLICE_CHANCE)) {
        daughter[H.gene[i]] = H.value[i];
        this.stats.fragmentsSpliced++;
      } else {
        kept |= 1 << k;
      }
    }
    return kept;
  }

  /**
   * Death leaves a corpse of meat, unless the body was swallowed whole.
   * @param {number} i
   * @param {boolean} [corpse]
   */
  die(i, corpse = true) {
    const A = this.agents;
    if (!A.alive[i]) return;
    // Very large bodies break into at most a dozen pieces.
    const pieces = Math.min(12, Math.max(1, Math.ceil(A.mass[i] * 1.5)));
    const energy = (CORPSE_ENERGY * A.mass[i]) / pieces;
    const hue = /** @type {Phenotype} */ (A.phenotype[i]).hue;
    const from = this.sourceOf(i);
    for (let k = 0; corpse && k < pieces; k++) {
      const a = (k / pieces) * Math.PI * 2 + A.heading[i];
      // Some pieces still carry one of its distinctive genes, for whoever eats them.
      const gene = this.fragmentRng.chance(CORPSE_GENE_CHANCE) ? this.distinctiveGene(i) : -1;
      const allele = gene >= 0 ? A.genomes[i * GENE_COUNT + gene] : 0;
      this.addMeat(A.x[i] + Math.cos(a) * A.radius[i] * 0.6, A.y[i] + Math.sin(a) * A.radius[i] * 0.6, energy, hue, gene, allele, from, A.z[i], A.diet[i] > PREDATOR_DIET ? A.diet[i] : 0);
    }
    this.stats.deaths++;
    this.clearSlot(i);
    A.kill(i);
  }

  /**
   * Forget per-slot state when a cell leaves its slot, since slots are reused.
   * @param {number} slot
   */
  clearSlot(slot) {
    this.held.clear(slot);
    this.letGo(slot);
    this.breakFree(slot);
    this.grabReload[slot] = 0;
    this.lungeReload[slot] = 0;
    this.lunging[slot] = 0;
    this.lastMeal[slot] = -Infinity;
    this.recoil[slot] = 0;
    this.prickReload[slot] = 0;
    this.jetReload[slot] = 0;
    this.lastJet[slot] = -Infinity;
    this.handling[slot] = 0;
    this.startled[slot] = 0;
    this.fleeHold[slot] = 0;
    this.wandering[slot] = 0;
    this.scentAt[slot] = 0;
    this.scenting[slot] = 0;
    this.reload[slot] = 0;
    this.paralysed[slot] = 0;
    this.toxinCooldown[slot] = 0;
  }

  /** @param {number} dt */
  decayFood(dt) {
    const food = this.food;
    let w = 0;
    let plants = 0;
    food.guards.fill(0);
    for (let k = 0; k < food.count; k++) {
      let e = food.energy[k];
      if (food.kind[k] === 1) e -= 0.008 * dt;
      if (e <= 0.005) continue;
      food.x[w] = food.x[k];
      food.y[w] = food.y[k];
      food.energy[w] = e;
      food.kind[w] = food.kind[k];
      food.seed[w] = food.seed[k];
      food.born[w] = food.born[k];
      food.tint[w] = food.tint[k];
      food.full[w] = food.full[k];
      food.r[w] = food.r[k];
      food.z[w] = food.z[k];
      food.vx[w] = food.vx[k];
      food.vy[w] = food.vy[k];
      food.swims[w] = food.swims[k];
      food.heading[w] = food.heading[k];
      food.guard[w] = food.guard[k];
      food.gene[w] = food.gene[k];
      food.allele[w] = food.allele[k];
      food.bite[w] = food.bite[k];
      food.from[w] = food.from[k];
      food.guards[food.guard[w]]++;
      // Guarded algae are a store of their own: they do not hold back the algae everyone eats.
      if (food.kind[w] === 0 && food.guard[w] === GUARD.none) plants++;
      w++;
    }
    food.count = w;
    food.plants = plants;
  }

  /**
   * Binary fission: the parent becomes two daughters with the given genomes, each swimming off on her own:
   * no line bonds into colonies, and a body grows past the single-cell limit only as tissue
   * (`src/core/tissue.js`). Each daughter takes her mother's layout (where her parts sit): fitted by chance to the parts she has
   * newly gained, and, for a wild daughter, drifting a little (`fitLayout`); or the layout given, which is
   * how the player's own choice of where her parts sit reaches her.
   * @param {number} slot
   * @param {Genome} a
   * @param {Genome} b
   * @param {Float32Array | null} [layoutA] the first daughter's layout, as the player laid it out
   * @param {Float32Array | null} [layoutB] her sister's
   * @returns {[number, number]} daughter slots (-1 if the arena is full)
   */
  divide(slot, a, b, layoutA = null, layoutB = null) {
    const A = this.agents;
    const parentGenome = new Float32Array(A.genome(slot));
    const parentLayout = new Float32Array(/** @type {Float32Array} */ (A.layout(slot)));
    // The player's line is laid out by the player: its daughters' layouts never drift by chance.
    const playerCell = A.id[slot] === this.playerId;
    const wild = !playerCell;
    const layouts = [layoutA, layoutB].map((given, k) => {
      if (given) return given;
      const own = new Float32Array(parentLayout);
      fitLayout(own, parentGenome, k === 0 ? a : b, this.layoutRng, wild);
      return own;
    });
    const x = A.x[slot];
    const y = A.y[slot];
    const h = A.heading[slot];
    // Daughters carry on with their mother's momentum.
    const vx = A.vx[slot];
    const vy = A.vy[slot];
    const share = (A.energy[slot] - 0.1 * A.mass[slot]) / 2;
    const gen = A.generation[slot] + 1;
    const parentId = A.id[slot];
    const r = A.radius[slot];
    const lineage = A.lineage[slot];
    this.clearSlot(slot);
    A.kill(slot);
    /** @type {[number, number]} */
    const out = [-1, -1];
    // Each daughter has half the body (radius times 0.71), so side by side they just touch.
    [a, b].forEach((genome, k) => {
      const side = k === 0 ? 1 : -1;
      out[k] = A.spawn(genome, {
        x: wrapCoord(x - Math.sin(h) * r * 0.71 * side, this.width),
        y: wrapCoord(y + Math.cos(h) * r * 0.71 * side, this.height),
        heading: h + side * 0.5,
        energy: share,
        vx,
        vy,
        parentId,
        generation: gen,
        growth: NEWBORN,
        lineage,
        layout: layouts[k],
      });
    });
    const [sa, sb] = out;
    const playerParent = parentId === this.playerId;
    // On autopilot the player simply carries on as the first daughter.
    if (playerParent && sa >= 0) this.playerId = A.id[sa];
    this.stats.births++;
    this.stats.maxGeneration = Math.max(this.stats.maxGeneration, gen);
    return out;
  }

  /**
   * A body of many cells sheds its young behind it and lives on, where a cell divides in two and is gone: some of
   * its cells are for making young and the rest for staying alive. The young is a small body that swims off to feed
   * (budded, as a hydra's is, or borne live, as many rotifers' are).
   * @param {number} slot
   * @param {Genome} genome the young's
   * @returns {number} the young's slot, or -1 if there is no room
   */
  bear(slot, genome) {
    const A = this.agents;
    const h = A.heading[slot];
    const adult = A.adultRadius[slot];
    // Clear of the body, behind it.
    const back = A.radius[slot] + adult * Math.sqrt(YOUNG_GROWN) + 2;
    const own = new Float32Array(/** @type {Float32Array} */ (A.layout(slot)));
    fitLayout(own, A.genome(slot), genome, this.layoutRng, A.id[slot] !== this.playerId);
    const stores = A.energy[slot];
    const young = A.spawn(genome, {
      x: wrapCoord(A.x[slot] - Math.cos(h) * back, this.width),
      y: wrapCoord(A.y[slot] - Math.sin(h) * back, this.height),
      heading: h + Math.PI,
      energy: stores * YOUNG_STORES,
      parentId: A.id[slot],
      generation: A.generation[slot] + 1,
      growth: YOUNG_GROWN,
      lineage: A.lineage[slot],
      layout: own,
    });
    if (young < 0) return -1;
    A.energy[slot] = stores * (1 - YOUNG_STORES - YOUNG_COST);
    this.stats.births++;
    this.stats.maxGeneration = Math.max(this.stats.maxGeneration, A.generation[young]);
    return young;
  }

  /**
   * What a lone adult cell of this genome would do here, in the game's units (see `CardStats`).
   * @param {Genome} genome
   * @param {Float32Array | null} [layout] where its parts sit (default: as its genes would lay it out)
   * @returns {CardStats}
   */
  statsOf(genome, layout = null) {
    const p = expressCell(genome, layout);
    const drag = 1 + Math.max(0, this.viscosity - 1) * Math.min(1, VISCOUS_SIZE / p.radius);
    const rest = p.metabolism * this.metabolicRate * PLAYER_UPKEEP;
    const A = this.agents;
    let swallowers = 0;
    for (let i = 0; i < A.highWater; i++) {
      if (A.alive[i] && this.hunts(i, p.radius)) swallowers++;
    }
    return {
      speed: (p.maxSwimSpeed * SWIM_PACE) / drag,
      turn: (p.turnRate * 180) / Math.PI,
      lasts: rest > 0 ? divisionEnergy(p.mass) / rest : Infinity,
      sense: p.senseRadius,
      gape: p.diet > PREDATOR_DIET ? p.gape : 0,
      engulf: p.diet > PREDATOR_DIET && p.pseudopods > 0 ? p.engulf : 0,
      radius: p.radius,
      swallowers,
      abilities: [p.darts > 0 ? "Sting (Q)" : "", p.toxin > 0 ? "Toxin (F)" : "", p.jet > 0 ? "Jet (C)" : "", (p.muscle ?? 0) > 0 ? "Lunge (V)" : "", (p.tentacles ?? 0) > 0 ? "Seize (E)" : ""].filter(Boolean),
    };
  }

  /**
   * A wild daughter's mutation: one event, mostly in one family of genes chosen by chance (see `THEMES`).
   * @param {Genome} parent
   */
  mutateWild(parent) {
    return mutate(parent, this.rng, { theme: this.themeRng.int(0, THEMES.length) });
  }

  /**
   * If the player's cell died, the player comes back, as in Spore, with what it had evolved but none of
   * the growth: as its fittest relative, else as a spore with its genome drifting in from elsewhere.
   */
  ensurePlayer() {
    if (this.playerId === 0 || this.design) return;
    const A = this.agents;
    if (A.slotOf(this.playerId) >= 0) return;
    // Where it died, before the cell it comes back as is seen anywhere.
    const x = this.lastPlayerX;
    const y = this.lastPlayerY;
    /** @type {"relative" | "spore"} */
    let respawn = "spore";
    let next = -1;
    next = this.fittestRelative();
    if (next >= 0) respawn = "relative";
    else next = this.spore();
    this.playerId = next >= 0 ? A.id[next] : 0;
    // Dying sets the line back: some of what it had eaten towards its next size went with the body.
    this.barMeals *= 1 - DEATH_COST;
    this.courtship.end();
    this.events.push({ type: "player-died", respawn, chosen: this.givingUp, x, y });
  }

  /**
   * Start over: the player abandons its cell and comes back as its fittest relative, else as a spore. The cell dies as any cell does, leaving its corpse.
   * @returns {boolean} whether there was a cell to give up
   */
  giveUp() {
    const slot = this.playerSlot;
    if (slot < 0 || this.design) return false;
    this.lastPlayerX = this.agents.x[slot];
    this.lastPlayerY = this.agents.y[slot];
    this.lastPlayerGenome.set(this.agents.genome(slot));
    this.lastPlayerLayout.set(/** @type {Float32Array} */ (this.agents.layout(slot)));
    this.stats.gaveUp++;
    this.die(slot);
    this.givingUp = true;
    this.ensurePlayer();
    this.givingUp = false;
    return true;
  }

  /**
   * The free living cell of the player's own line (its sisters' descendants, which live wild under natural
   * selection) that has bred the most: the most generations, then the fullest stores. Coming back as it,
   * rather than as a copy of the genome that died, lets selection act on the player's line: a pick that
   * set the line back loses to a relative whose line did better. Within `RELATIVE_DISTANCE` of the
   * player's genome, so the player stays its own kind. -1 if none lives.
   */
  fittestRelative() {
    const A = this.agents;
    let best = -1;
    let bestGen = -1;
    let bestStores = -1;
    let bestSafe = false;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || A.lineage[i] !== 0) continue;
      if (geneticDistance(this.lastPlayerGenome, A.genome(i)) > RELATIVE_DISTANCE) continue;
      const stores = A.energy[i] / A.reproduceAt[i];
      // One in the open sea with no hunter close enough to swallow it first, then the latest generation,
      // then the best fed.
      const safe = this.terrain.inOpenSea(A.x[i], A.y[i], A.adultRadius[i]) && this.menaceAt(A.x[i], A.y[i], A.radius[i], ARRIVE_CLEAR) === 0;
      if (safe > bestSafe || (safe === bestSafe && (A.generation[i] > bestGen || (A.generation[i] === bestGen && stores > bestStores)))) {
        best = i;
        bestSafe = safe;
        bestGen = A.generation[i];
        bestStores = stores;
      }
    }
    return best;
  }

  /**
   * Where the player's line arrives, starting from a first place and trying others from `next`: the first
   * in the open sea with room to grow to `grown` (see `Terrain.inOpenSea`) and out of every hunter's reach;
   * else the quietest place in the open sea found; else the first place.
   * @param {number} x
   * @param {number} y
   * @param {number} r the newcomer's radius now
   * @param {number} grown its radius grown
   * @param {() => [number, number]} next another place to try
   * @returns {[number, number]}
   */
  arrival(x, y, r, grown, next) {
    const T = this.terrain;
    let open = T.inOpenSea(x, y, grown);
    let menace = this.menaceAt(x, y, r, ARRIVE_CLEAR);
    for (let tries = 1; tries < ARRIVE_SEA_TRIES && !(open && menace === 0) && !(open && tries >= ARRIVE_TRIES); tries++) {
      const [px, py] = next();
      const o = T.inOpenSea(px, py, grown);
      // Never a pocket of a reef for a quieter place.
      if (open && !o) continue;
      const m = this.menaceAt(px, py, r, ARRIVE_CLEAR);
      if ((o && !open) || m < menace) [x, y, open, menace] = [px, py, o, m];
    }
    return [x, y];
  }

  /**
   * How many cells could swallow or bite a body of radius r at (x, y) from within `reach` of it, edge to
   * edge: hunters whose gape takes it. For choosing where the player's line arrives.
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {number} reach
   */
  menaceAt(x, y, r, reach) {
    const A = this.agents;
    let n = 0;
    for (let j = 0; j < A.highWater; j++) {
      if (!A.alive[j] || A.id[j] === this.playerId || !this.hunts(j, r)) continue;
      const d = Math.hypot(wrapDelta(A.x[j] - x, this.width), wrapDelta(A.y[j] - y, this.height)) - A.radius[j] - r;
      if (d < reach) n++;
    }
    return n;
  }

  /**
   * A newborn carrying the player's last genome, drifting in away from where the player died.
   * @returns {number} its slot, or -1 when the pool is full
   */
  spore() {
    const A = this.agents;
    // It settles somewhere rich, as the first cell did, with the stores a cell starts life on.
    const r = expressCell(this.lastPlayerGenome).radius * Math.sqrt(NEWBORN);
    // Somewhere in the open sea that no hunter able to swallow it is close to, if the pool has such a place.
    const away = () => this.clearPointAwayFrom(this.respawnRng, this.lastPlayerX, this.lastPlayerY, SPORE_DISTANCE, r);
    const [x, y] = this.arrival(...away(), r, expressCell(this.lastPlayerGenome).radius, away);
    // Never laid out yet (a pool with no player so far): as its genes lay it out.
    const laid = this.lastPlayerLayout.some((v) => v !== 0) ? new Float32Array(this.lastPlayerLayout) : null;
    const slot = A.spawn(new Float32Array(this.lastPlayerGenome), { x, y, heading: this.respawnRng.range(-Math.PI, Math.PI), energy: 0, growth: NEWBORN, layout: laid });
    if (slot >= 0) A.energy[slot] = A.reproduceAt[slot] * 0.6;
    return slot;
  }

  /**
   * Continue as the living cell genetically closest to a genome. For headless tools that need a player whatever happens, and for a pool too
   * full for a spore; the game itself otherwise always respawns (see `ensurePlayer`).
   * @param {import("../genome.js").Genome} genome
   * @returns {boolean}
   */
  adoptClosest(genome) {
    const A = this.agents;
    let bestSlot = -1;
    let bestD = Infinity;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      const d = geneticDistance(genome, A.genome(i));
      if (d < bestD) {
        bestD = d;
        bestSlot = i;
      }
    }
    if (bestSlot < 0) return false;
    this.playerId = A.id[bestSlot];
    return true;
  }

  /**
   * A near-empty pool is reseeded by spores drifting in, so an ecosystem collapse is not permanent.
   * @param {number} dt
   */
  immigration(dt) {
    if (this.agents.count >= 12) return;
    this.immigrantTimer += dt;
    if (this.immigrantTimer < 4) return;
    this.immigrantTimer = 0;
    const founder = randomFounder(this.rng);
    const genome = founderGenome(this.rng, founder);
    const [rx, ry] = this.richPoint(this.rng);
    const [x, y] = this.nearestClear(rx, ry, expressCell(genome).radius);
    const slot = this.agents.spawn(genome, { x, y, heading: this.rng.range(-3, 3), energy: 0, lineage: lineageOf(founder) });
    if (slot >= 0) {
      this.agents.energy[slot] = this.agents.reproduceAt[slot] * 0.5;
      this.agents.setGrowth(slot, growthTarget(this.agents.energy[slot], this.agents.reproduceAt[slot]));
    }
    this.stats.immigrants++;
    this.events.push({ type: "immigrant" });
  }

  // -------------------------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------------------------

  /** Slot of the player's cell, or -1. */
  get playerSlot() {
    return this.playerId ? this.agents.slotOf(this.playerId) : -1;
  }

  /**
   * Population summary for the HUD and tests.
   */
  summary() {
    const A = this.agents;
    let n = 0;
    let predators = 0;
    let speed = 0;
    const sums = {
      size: 0,
      flagella: 0,
      cilia: 0,
      membrane: 0,
      spines: 0,
      diet: 0,
      senses: 0,
      eyes: 0,
      adhesion: 0,
      pseudopods: 0,
      extrusomes: 0,
      toxin: 0,
    };
    const keys = /** @type {(keyof typeof sums)[]} */ (Object.keys(sums));
    // Hunters in the player's layer, with depth layers on (all of them with layers off or no player).
    const seen = this.depthLayers && this.playerSlot >= 0 ? A.z[this.playerSlot] : -1;
    let predatorsMet = 0;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      n++;
      if (A.diet[i] > PREDATOR_DIET) {
        predators++;
        if (seen < 0 || meets(seen, A.z[i])) predatorsMet++;
      }
      speed += A.maxSpeed[i] * SWIM_PACE;
      const base = i * GENE_COUNT;
      for (const k of keys) sums[k] += A.genomes[base + G[k]];
    }
    /** @type {Record<keyof typeof sums, number>} */
    const means = /** @type {any} */ ({});
    for (const k of keys) means[k] = n ? sums[k] / n : 0;
    // Mean top speed in still, warm water: whether the race for food is still climbing.
    const meanSpeed = n ? speed / n : 0;
    return { population: n, kin: this.kin, predators, predatorsMet, food: this.food.plants, meat: this.food.count - this.food.plants, meanSpeed, means };
  }

  /** Deterministic fingerprint of the simulation state. */
  /**
   * The stage's whole live state as plain data, for saving: everything a tick changes. What the seed fixes
   * (terrain but its biofilm, currents, the nutrient field) and scratch are left out and rebuilt by
   * `restore`.
   * @returns {StageSnapshot}
   */
  snapshot() {
    const skip = (/** @type {object} */ owner, /** @type {string} */ key) =>
      (owner === this && STAGE_UNSAVED.has(key)) || (owner === this.agents && key === "phenotype") || (owner === this.shells && !SHELLS_SAVED.has(key));
    return {
      version: SNAPSHOT_VERSION,
      options: /** @type {StageSnapshot["options"]} */ (snapshotOf(this.options, () => false)),
      state: /** @type {Record<string, unknown>} */ (snapshotOf(this, skip)),
      film: this.terrain.film.slice(),
    };
  }

  /**
   * A stage rebuilt from `snapshot`: made afresh from the same options, then given the saved state. It
   * goes on exactly as the saved stage would have.
   * @param {StageSnapshot} data
   */
  static restore(data) {
    if (data.version === 4) data = migrateCountedParts(data);
    const before = data.version;
    if (data.version === 5) data = { ...data, version: 6 };
    if (data.version === 6) data = migrateNoColonies(data);
    if (data.version === 7) data = migrateSizedParts(data);
    if (data.version === 8) data = migrateNiches(data);
    if (data.version === 9) data = migrateCourtship(data);
    // Until version 11 shells stood still and food was never stirred: both begin at rest where they are.
    if (data.version === 10) data = { ...data, version: 11 };
    if (data.version !== SNAPSHOT_VERSION) throw new Error(`Saved game version ${data.version} is not ${SNAPSHOT_VERSION}`);
    const s = new CellStage(data.options);
    // A new pool's food has guards; what an older save holds has none.
    if (before < 9) {
      s.food.guard.fill(0);
      s.food.guards.fill(0);
    }
    restoreInto(s, data.state);
    s.terrain.film.set(data.film);
    s.shells?.index();
    const A = s.agents;
    for (let i = 0; i < A.capacity; i++) {
      const p = (A.phenotype[i] = A.alive[i] ? A.expressSlot(i) : null);
      // Saves from before bodies were counted in the hundreds hold the old counts.
      if (p) A.cells[i] = p.cells ?? 1;
    }
    // Saves from before depth (version 5): bodies at rest, food where its class rests.
    if (before < 6) {
      for (let i = 0; i < A.capacity; i++) if (A.alive[i]) A.z[i] = A.restZ[i];
      const f = s.food;
      for (let k = 0; k < f.count; k++) f.z[k] = f.kind[k] === 1 ? depthOfRadius(MEAT_DEPTH_RADIUS) : foodDepth(f.r[k], hashUnit(f.seed[k]));
    }
    s.flow.setTime(s.time);
    return s;
  }

  /** A fingerprint of the whole saved state (see `snapshot`), for checking a save round trip. */
  fullStateHash() {
    return hashOf(this.snapshot());
  }

  stateHash() {
    const A = this.agents;
    let h = 2166136261;
    const mix = (/** @type {number} */ v) => {
      h ^= Math.round(v * 1000) | 0;
      h = Math.imul(h, 16777619);
    };
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      mix(A.id[i]);
      mix(A.x[i]);
      mix(A.y[i]);
      mix(A.energy[i]);
    }
    mix(this.food.count);
    return h >>> 0;
  }

  /**
   * Preview phenotype for a genome, e.g. a candidate daughter, laid out as given (else as its genes lay it out).
   * @param {Genome} genome
   * @param {Float32Array | null} [layout]
   */
  static express(genome, layout = null) {
    return expressCell(genome, layout);
  }
}
