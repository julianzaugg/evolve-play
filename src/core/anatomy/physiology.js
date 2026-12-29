// @ts-check
// Physiology from morphology: the single function the stats panel and, later, the simulation read.
// Spore's creature stats were part tags and its shapes cosmetic; here every number follows from the
// built body (`anatomyOf`): mass from tissue volumes and densities, drag from the body's fineness and
// what sticks out of it, thrust from muscle and the propulsors' span and efficiency, walking only with
// skeletal, jointed legs that can carry the weight, bite from the jaw's levers, sight from each eye's
// grade, size and aim, and upkeep from tissue mass^0.75 plus nerves, muscle, venom and breathing. So every
// part costs mass, drag and upkeep, and every gene trades off (tests/physiology.test.js checks it).
//
// The numbers are physically motivated, not physically exact: they are meant to rank bodies sensibly.

import { A } from "./genes.js";
import { express } from "../phenotype.js";
import { createGenome } from "../genome.js";
import { MAX_SEGMENTS, MIN_SEGMENTS, REGION } from "./build.js";
import { dirToBody, toBodyFrame } from "./pose.js";
import { smoothstep } from "./tags.js";
import { addScaled, dot, sub } from "./vec3.js";

/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Part} Part */
/** @typedef {import("../phenotype.js").Phenotype} Phenotype */
/** @typedef {"water" | "land"} Medium */

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;
/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const RHO_WATER = 1025;
const GRAVITY = 9.81;
const BONE = 1500;
const KERATIN = 1300;
const PLATE = 1900;
/** Sustained power of swimming muscle, watts per kilogram. */
const MUSCLE_POWER = 4;
/**
 * Jetting (the `jet` swim mode): a body driven by its arms rather than a tail or fins. The least share of the trunk's
 * flesh its tentacles must hold to drive it (a pair of sucker tentacles holds about 0.045 of a small body's).
 */
const JET_ARMS = 0.04;
/**
 * A jet's propulsive efficiency: a pulsed jet throws its water backwards in gulps, so it cruises slower than the same
 * body's own wave would (a bean with a pair of sucker tentacles about 0.85 of the bean's speed, 2026-12-14): its price
 * for the bursts.
 */
const JET_EFFICIENCY = 0.12;
/**
 * How hard a jet starts, against a fish's start on the same trunk muscle (its burst): the arms' muscle adds to the
 * trunk's, and a pair of sucker tentacles starts about twice as hard as the bean alone.
 */
const JET_BURST = 0.9;
/** How far a jetting octopod's arms trail along the flow, against how they stand at rest (1 would be straight back). */
const JET_TRAIL = 0.9;

/**
 * Paddling (the `paddle` swim mode): a body driven by strokes of its legs and arms. The share of a stroke in which its
 * blades push (the rest brings them back).
 */
const PADDLE_POWER = 0.42;
/** How much of the trunk's muscle a stroke can use: the shoulders and hips drive the limbs, the flanks do not. */
const PADDLE_TRUNK = 0.42;
/** The best a stroke can do, slip aside: what its recovery and its splashing cost. */
const PADDLE_EFFICIENCY = 0.62;
/**
 * A stroking limb's drag against its drag held across the flow, as a standing leg is: pushing, it goes back faster than
 * the water; coming forward, it is folded and edge on.
 */
const PADDLE_FOLD = 0.25;
/** The drag coefficient of a blade pushed flat through the water. */
const BLADE_DRAG = 1.2;
/** How much of a limb's own side pushes water besides its foot or hand. */
const SHANK_PUSH = 0.12;

/**
 * Whether a part is a limb that can stroke: a boned leg or arm. Tentacles jet, wings and fins push by their own rules.
 * The rig strokes the same limbs (`src/render/body-rig/swim-plan.js`).
 * @param {Part} part
 */
export function strokes(part) {
  if (part.kind !== "app" || part.bones.length < 3) return false;
  const has = (/** @type {string} */ t) => part.tags.includes(t);
  if (has("tentacle") || has("wing") || has("caudal")) return false;
  if (has("foot") || has("grasper")) return true;
  return part.genes.skeleton >= 0.55 && !has("fin");
}

/**
 * How much water a limb's end moves, square metres: the fan its toes spread, mostly gaps until webbing fills it.
 * @param {Part} part
 */
export function bladeArea(part) {
  const ray = part.rays.length ? Math.max(...part.rays.map((r) => r.length)) : 0;
  const broad = Math.max(ray, 0.96 * part.rootRadius);
  return broad * broad * (0.35 + 1.2 * clamp(part.genes.webbing ?? 0, 0, 1)) + part.area;
}
/** A walker's burst over its walk, with no muscle and with the most. */
const SPRINT = [1.5, 2.8];
/** How much more of a burst hooves give, on every leg. */
const HOOF_SPRINT = 1.5;
/** Basal metabolism, watts per kg^0.75 (an ectotherm's). */
const BASAL = 0.8;
/** Sight range in body lengths by eye grade (eyespot, cup, pinhole, lens). */
const EYE_RANGE = [1.2, 3.5, 9, 24];
/** Half-angle of each eye's field, degrees, by grade. */
const EYE_FIELD = [85, 75, 62, 72];
/** Neural upkeep of an eye, as a share of basal metabolism, by grade. */
const EYE_COST = [0.008, 0.025, 0.07, 0.16];

/**
 * @typedef {"anguilliform" | "subcarangiform" | "carangiform" | "thunniform" | "labriform" | "rajiform" | "jet" | "paddle"} SwimMode
 *   `paddle`: strokes of the legs and arms, which outswim the body's own wave;
 *   `jet`: an octopod, driven by its arms (tentacles) rather than a tail or fins: it swims in pulses, its arms trailing
 */

/**
 * @typedef {object} PartStats what one part adds
 * @property {number} part index into `anatomy.parts`
 * @property {number} mass kg
 * @property {number} drag m^2 of drag area
 * @property {number} upkeep W
 * @property {number} thrust share of propulsion
 */

/**
 * @typedef {object} Physiology
 * @property {Medium} medium
 * @property {number} length m
 * @property {number} mass kg
 * @property {number} volume m^3
 * @property {number} buoyancy net lift over weight in water (0 neutral, negative sinks)
 * @property {number} buoyancyError |buoyancy|
 * @property {number} fineness length over the widest diameter
 * @property {number} frontalArea m^2
 * @property {number} wettedArea m^2
 * @property {number} drag drag area (Cd x A), m^2
 * @property {number} thrust sustained propulsive power, W
 * @property {number} swimSpeed m/s
 * @property {number} accel fast-start acceleration, m/s^2
 * @property {number} turnRate rad/s
 * @property {number} stability 0..1, against rolling and yawing
 * @property {SwimMode} swimMode
 * @property {number} limbDrive 0 .. 1, how far strokes of the legs and arms outdo the body's own wave (above 0.5 it paddles)
 * @property {{ power: number, wavelength: number, head: number, tail: number, frequency: number }} wave the
 *   swimming wave: amplitude envelope (exponent, head and tail amplitude in body lengths), wavelength in
 *   body lengths and tail-beat frequency at cruise
 * @property {number} walkSpeed m/s on land (a belly crawl without legs)
 * @property {number} sprintSpeed m/s on land in a burst, by the muscle that drives the legs
 * @property {"walk" | "crawl"} gait
 * @property {number} legPairs
 * @property {number} support how well the legs carry the weight on land (1 carries it)
 * @property {number} landStability 0..1
 * @property {number} biteForce N
 * @property {number} biteSpeed relative closing speed
 * @property {{ plankton: number, plant: number, meat: number }} diet affinities 0..1
 * @property {number} sight m, in water
 * @property {number} sightLand m, from the eyes' height
 * @property {number} fieldOfView degrees, around
 * @property {number} binocular degrees seen by both sides
 * @property {number} touch m reached ahead by feelers
 * @property {number} touchField how much of the flanks feelers cover, 0..1
 * @property {number} grip how well limbs hold (hands, curled limbs, suckers), 0..
 * @property {number} glide how well wings carry the body through the air, 0..
 * @property {number} defence 0..1
 * @property {number} venom 0..1
 * @property {number} breathCost W spent breathing in this medium
 * @property {number} upkeep W at rest
 * @property {PartStats[]} parts
 */

/**
 * The physiology of a body in water or on land.
 * @param {Anatomy} anatomy
 * @param {Medium} [medium]
 * @returns {Physiology}
 */
export function physiologyOf(anatomy, medium = "water") {
  const a = anatomy.genes;
  const H = (/** @type {string} */ k) => a[A.header[k]];
  const Hd = (/** @type {string} */ k) => a[A.head[k]];
  // Every mouth's own genes; the first (the face's) is the one the body's measures go by where one mouth must.
  const mouths = anatomy.mouths ?? [anatomy.mouth];
  /** A gene of a mouth. @param {import("./build.js").Mouth} m @param {string} k */
  const Mg = (m, k) => a[A.mouth(m.slot)[k]];
  const P = (/** @type {string} */ k) => a[A.paint[k]];
  // L is the trunk's length (what a long body pays for in turning and gains in undulation); S the body's scale, which
  // parts, membranes and senses are reckoned against, so a longer trunk alone does not make them better.
  const L = anatomy.length;
  const S = anatomy.scale;
  const R = anatomy.radius;
  const muscle = H("muscle");
  const flesh = lerp(1000, 1075, muscle);
  // Along the body, in the frame it was built in: a pitched body is read as lying down for the lengthwise things.
  const bx = (/** @type {import("./vec3.js").Vec3} */ p) => toBodyFrame(anatomy, p)[0];

  // Mass, volume, and where they sit (for the centre of mass).
  let mass = 0;
  let volume = 0;
  let mz = 0;
  let mx = 0;
  for (const p of anatomy.prims) {
    if (p.op === "sub" || p.volume <= 0) continue;
    const rho = p.region === REGION.keratin ? KERATIN : p.region === REGION.plate ? PLATE : p.region === REGION.head ? 1100 : flesh;
    const m = rho * p.volume;
    mass += m;
    volume += p.volume;
    mz += m * (p.kind === "ellipsoid" ? p.a[2] : (p.a[2] + p.b[2]) / 2);
    mx += m * (p.kind === "ellipsoid" ? bx(p.a) : (bx(p.a) + bx(p.b)) / 2);
  }
  /** Mass outside the primitives, placed at a point. */
  const extra = (/** @type {number} */ m, /** @type {number} */ v, /** @type {import("./vec3.js").Vec3} */ at) => {
    mass += m;
    volume += v;
    mz += m * at[2];
    mx += m * bx(at);
  };
  // What the primitives do not hold: bone in limbs, fin membranes, claws, spikes, teeth, eyes, feelers and
  // crests. A part's own mass (for the breakdown) includes the flesh of its primitives.
  /** @type {PartStats[]} */
  const partStats = anatomy.parts.map((_, i) => ({ part: i, mass: 0, drag: 0, upkeep: 0, thrust: 0 }));
  for (let i = 0; i < anatomy.parts.length; i++) {
    const part = anatomy.parts[i];
    const at = part.frame.origin;
    const membraneVolume = part.area * 0.004 * S;
    let own = membraneVolume * flesh;
    extra(membraneVolume * flesh, membraneVolume, at);
    if (part.kind === "app") {
      const bone = part.flesh * part.genes.skeleton * 0.25 * (BONE - flesh);
      extra(bone + part.keratin * KERATIN, part.keratin, at);
      // Digits are laid on the skin, not in the primitives: their flesh is counted here.
      extra((part.digitFlesh ?? 0) * flesh, part.digitFlesh ?? 0, at);
      own += part.flesh * flesh + bone + part.keratin * KERATIN;
    } else if (part.kind === "eye") {
      // A shaped eye (its handles) is as big as its ball's shaped width and height.
      const v = (4 / 3) * Math.PI * part.size ** 3 * (part.span ? part.span.width * part.span.height : 1) * (part.rung === 0 ? 0.05 : 1);
      extra(v * 1050, v, at);
      own += v * 1050;
    } else if (part.kind === "feeler") {
      extra(part.flesh * flesh, part.flesh, at);
      own += part.flesh * flesh;
    } else if (part.kind === "detail") {
      // Plates and horns are primitives; spikes are rigid keratin and a crest is skin.
      const rigidKeratin = part.tags[0] === "spikes" ? part.keratin : 0;
      extra(rigidKeratin * KERATIN + part.flesh * flesh, rigidKeratin + part.flesh, at);
      own += part.keratin * KERATIN + part.plate * PLATE + part.flesh * flesh;
    }
    partStats[i].mass = own;
  }
  /** The part a mouth is, for its own line of stats. @param {import("./build.js").Mouth} m */
  const mouthPart = (m) => partStats[anatomy.parts.findIndex((p) => p.kind === "mouth" && p.slot === m.slot)] ?? null;
  // Each mouth's teeth and beak are kit pieces (mouth-kit.js), counted from the mouth's numbers.
  for (const mouth of mouths) {
    const ps = mouthPart(mouth);
    const before = mass;
    // A mouth the player seated brings its muzzle's flesh with it (the face's mouth sits on the snout's): about a
    // quarter of its outline's ellipsoid (half stands out of the body, and a mouth is hollow).
    if (mouth.frame && mouth.muzzle) {
      const z = mouth.muzzle;
      const v = (4 / 3) * Math.PI * z.rx * z.w * ((z.hu + z.hl) / 2) * 0.25;
      extra(v * flesh, v, mouth.tip);
    }
    if (mouth.teeth) {
      const tooth = (Math.PI / 3) * (mouth.teeth.length * 0.42) ** 2 * mouth.teeth.length;
      extra(4 * mouth.teeth.count * tooth * KERATIN, 4 * mouth.teeth.count * tooth, mouth.tip);
    }
    if (mouth.kind === "beak") {
      const bl = mouth.gape * 0.65 + mouth.tipRadius * 0.5;
      const v = (Math.PI / 3) * bl * (mouth.tipRadius * 0.75) ** 2 * (1.2 + 0.8 * mouth.beak) * 0.6;
      extra(v * KERATIN, v, mouth.tip);
    }
    if (ps) ps.mass += mass - before;
    // A seated sucker's oral disc is flesh of the body's (a primitive on the spine bone under it): shown as the mouth's.
    if (ps && mouth.frame && mouth.pit) ps.mass += (4 / 3) * Math.PI * 0.55 * 1.05 ** 2 * mouth.tipRadius ** 3 * flesh;
  }
  const comZ = mz / mass;
  const comX = mx / mass;
  // Wetted area of the trunk, head and limbs, and the skin's plating on it.
  let wetted = 0;
  for (const p of anatomy.prims) {
    if (p.op === "sub") continue;
    if (p.kind === "tube") wetted += Math.PI * ((p.ea[0] + p.ea[1] + p.eb[0] + p.eb[1]) / 2) * Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
    else if (p.kind === "cone") wetted += Math.PI * (p.ra + p.rb) * Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
    else if (p.volume > 0) wetted += (4 * Math.PI * ((p.r[0] * p.r[1]) ** 1.6 + (p.r[0] * p.r[2]) ** 1.6 + (p.r[1] * p.r[2]) ** 1.6) ** (1 / 1.6)) / 3 ** (1 / 1.6) * 0.5;
  }
  wetted += 2 * anatomy.volumes.membrane;
  const plating = P("plating");
  const platingMass = wetted * plating * 0.004 * S * PLATE;
  mass += platingMass;
  volume += wetted * plating * 0.004 * S;

  // Buoyancy: the swim bladder adds displacement without mass.
  const bladder = H("bladder") * 0.08 * volume;
  const buoyancy = (RHO_WATER * (volume + bladder) - mass) / mass;

  // Shape and drag.
  let widest = 0;
  for (let i = 0; i < anatomy.spine.radii.length; i++) widest = Math.max(widest, Math.sqrt(anatomy.spine.radii[i] * anatomy.spine.depths[i]));
  widest = Math.max(widest, Math.sqrt(anatomy.head.radii[1] * anatomy.head.radii[2]));
  const fullLength = Math.max(L, bx(anatomy.mouth.tip) - bx(anatomy.spine.joints[anatomy.spine.joints.length - 1]));
  const fineness = fullLength / (2 * widest);
  const wet = P("wetness");
  const relief = P("scaleRelief");
  const cf = 0.004 * (1 + 0.8 * relief + 0.3 * plating) * (1 - 0.25 * wet);
  const d = 1 / fineness;
  // An undulating body drags about three times as much as a rigid one (Lighthill).
  const bodyDrag = 3 * cf * (1 + 1.5 * d ** 1.5 + 7 * d ** 3) * wetted;
  let frontal = Math.PI * widest * widest;
  let drag = bodyDrag;
  // Midline curvature: a body held bent meets the water side-on.
  let bendDrag = 0;
  const js = anatomy.spine.joints;
  for (let i = 1; i + 1 < js.length; i++) bendDrag += Math.abs(js[i - 1][2] + js[i + 1][2] - 2 * js[i][2]);
  drag += bendDrag * widest * 0.3;
  // The mouths: a filter's open gape drags while it feeds.
  for (const m of mouths) {
    drag += Mg(m, "filter") * m.width * m.gape * 0.25;
    // A seated mouth's muzzle stands out of the body into the flow (the face's is the snout's own front).
    if (m.frame && m.muzzle) {
      const dm = 0.3 * m.muzzle.w * (m.muzzle.hu + m.muzzle.hl);
      drag += dm;
      const ps = mouthPart(m);
      if (ps) ps.drag += dm;
    }
  }

  // Flexibility: vertebrae loosen the body, stiffness, plates and big scales stiffen it.
  const plateCover = clamp(anatomy.volumes.plate / Math.max(1e-9, 0.02 * volume), 0, 1);
  const flex = clamp((1 - H("stiffness")) * lerp(0.6, 1.2, clamp((anatomy.spine.bones.length - MIN_SEGMENTS) / (MAX_SEGMENTS - MIN_SEGMENTS), 0, 1)) * (1 - 0.35 * plateCover) * (1 - 0.25 * P("scaleSize")), 0.05, 1.2);

  // Per part: drag, propulsion, control surfaces.
  let caudalArea = 0;
  let caudalSpan = 0;
  let pectoralArea = 0;
  let keel = 0;
  let control = 0;
  let finThrust = 0;
  let finEfficiency = 0;
  /** Fin area other than the tail's. */
  let finArea = 0;
  // The arms (tentacles): how many, their flesh and muscle, and their drag at rest and trailing behind a jet.
  let arms = 0;
  let armFlesh = 0;
  let armMuscle = 0;
  let armDragRest = 0;
  let armDragTrail = 0;
  // The limbs that can stroke: their muscle, the area they push with, and their drag held out.
  let strokeMuscle = 0;
  let strokeArea = 0;
  let strokeDrag = 0;
  let legs = 0;
  let legLength = 0;
  let legSupport = 0;
  let legGrip = 0;
  let hooved = 0;
  let props = 0;
  let claws = 0;
  let touch = 0;
  let touchField = 0;
  let bottomTaste = 0;
  let sting = 0;
  let spikes = 0;
  let horns = 0;
  let crest = 0;
  let detailDefence = 0;
  let skids = 0;
  let footWidth = 0;
  let jointCost = 0;
  let grip = 0;
  let glide = 0;
  let studDefence = 0;
  for (let i = 0; i < anatomy.parts.length; i++) {
    const part = anatomy.parts[i];
    const ps = partStats[i];
    const g = part.genes;
    if (part.kind === "app") {
      const tip = part.rays.length ? addScaled(part.fanOrigin, part.rays[(part.rays.length - 1) >> 1].dir, part.rays[(part.rays.length - 1) >> 1].length) : part.fanOrigin;
      const span = sub(tip, part.joints[0]);
      const spanLen = Math.hypot(...span) || 1e-9;
      // How far the part trails back along the flow: swept fins drag less and steer less.
      const back = clamp(-dirToBody(anatomy, span)[0] / spanLen, 0, 1);
      const vertical = Math.abs(span[2] / spanLen);
      const fleshy = smoothstep(0.3, 0.75, g.skeleton);
      // Membrane: friction on both sides, and pressure drag where it faces the flow.
      const face = Math.abs(dirToBody(anatomy, part.frame.plane)[0]);
      const finDrag = part.area * (2 * cf * 1.2 + 0.9 * face * face) * (1 - 0.5 * back);
      // Flesh: a bluff cylinder across the flow.
      const limbDrag = part.length * lerp(0.12, 1, fleshy) * part.rootRadius * 1.6 * Math.sqrt(1 - back * back) * 0.9;
      ps.drag = finDrag + limbDrag;
      drag += ps.drag;
      if (part.tags.includes("tentacle") && !part.tags.includes("caudal")) {
        arms++;
        armFlesh += part.flesh;
        armMuscle += part.flesh * flesh * 0.4 * lerp(0.6, 1.3, g.girth);
        armDragRest += limbDrag;
        armDragTrail += part.length * lerp(0.12, 1, fleshy) * part.rootRadius * 1.6 * Math.sqrt(1 - JET_TRAIL * JET_TRAIL) * 0.9;
      }
      if (strokes(part)) {
        strokeMuscle += part.flesh * flesh * 0.4 * lerp(0.6, 1.3, g.girth);
        strokeArea += bladeArea(part) + SHANK_PUSH * part.length * part.rootRadius * lerp(0.7, 1.1, g.joints);
        strokeDrag += limbDrag;
      }
      frontal += part.length * part.rootRadius * (1 - back);
      const lever = (comX - bx(part.frame.origin)) / L;
      // Fused digits and joined rays stiffen a limb, and cost it its fine control.
      const stiffRays = lerp(0.6, 1, g.rays) * lerp(1, 1.25, g.keratin) * lerp(1, 1.2, g.fuse);
      const muscleRoot = lerp(0.6, 1.3, g.girth);
      if (part.tags.includes("caudal")) {
        caudalArea += part.area;
        let top = 0;
        let bottom = 0;
        for (const r of part.rays) {
          const z = r.dir[2] * r.length * r.web;
          top = Math.max(top, z);
          bottom = Math.min(bottom, z);
        }
        caudalSpan += top - bottom + part.rootRadius;
        ps.thrust = part.area * stiffRays;
      } else if (part.area > 0) {
        // Paired and median fins: sculling thrust at low speed, steering, and keels.
        const lateral = 1 - vertical;
        finArea += part.area;
        const ventral = part.around > 0.5 ? 1 : 0;
        const dihedral = part.side !== 0 ? (g.elevation - 0.5) : 0;
        const steer = part.area * lerp(1, 0.5, back) * lerp(0.7, 1.3, g.joints) * (1 - 0.6 * dihedral) * lerp(1, 1.25, g.keratin) * lerp(1, 0.65, g.fuse);
        control += steer * lateral * (1 + 0.6 * clamp(lever, -1, 1));
        keel += part.area * (vertical * lerp(0.8, 1.25, ventral) + 0.6 * dihedral * lateral) * (1 - 0.6 * clamp(lever, -1, 1));
        if (part.tags.includes("front") && part.side !== 0) pectoralArea += part.area;
        const scull = part.area * stiffRays * muscleRoot * lerp(0.6, 1.2, g.joints) * lateral * (1 - fleshy * 0.5);
        finThrust += scull;
        finEfficiency += scull * stiffRays;
        ps.thrust = scull;
      }
      if (part.tags.includes("foot")) {
        legs++;
        hooved += g.fuse;
        legLength += part.length * lerp(0.6, 0.95, g.skeleton) * Math.cos(clamp((g.bend - 0.5) * 1.4, -1.2, 1.2) * 0.5);
        legSupport += Math.PI * part.rootRadius ** 2 * g.skeleton * lerp(0.7, 1.2, g.joints) * lerp(1, 1.5, g.fuse);
        legGrip += lerp(0.6, 1, g.pad) * (1 - 0.6 * smoothstep(0.15, 0.7, g.webbing)) * lerp(0.8, 1.1, g.rays) * lerp(1, 0.7, g.fuse);
      } else if (g.skeleton >= 0.35 || g.pad >= 0.3) {
        // A boned fin or a padded one can prop the body on the bottom and push it along.
        props += part.length * g.skeleton * lerp(0.7, 1.3, part.around) * lerp(0.8, 1.3, g.pad) * lerp(0.8, 1.2, g.joints);
      }
      if (part.tags.includes("claw")) claws += g.keratin * lerp(0.5, 1, g.rays);
      if (fleshy < 0.45) {
        // A fin's rays stiffened with keratin, and a fleshy pad at its base: both weigh, and a pad drags.
        const rayKeratin = part.area * 0.0015 * S * g.keratin;
        const pad = (4 / 3) * Math.PI * (part.rootRadius * lerp(0.4, 1.2, g.pad)) ** 3 * g.pad;
        extra(rayKeratin * KERATIN + pad * flesh, rayKeratin + pad, part.frame.origin);
        ps.mass += rayKeratin * KERATIN + pad * flesh;
        const padDrag = Math.PI * (part.rootRadius * lerp(0.4, 1.2, g.pad)) ** 2 * 0.5 * g.pad;
        ps.drag += padDrag;
        drag += padDrag;
      } else if (part.rays.length > 1) {
        // Spread digits: a broad foot stands steadier, and drags in water.
        const width = part.rays[0].length * Math.sin(Math.acos(clamp(dot(part.rays[0].dir, part.rays[part.rays.length - 1].dir), -1, 1)) / 2) * 2;
        footWidth += width;
        const digitDrag = width * part.rootRadius * 0.6;
        ps.drag += digitDrag;
        drag += digitDrag;
        if (strokes(part)) strokeDrag += digitDrag;
      }
      jointCost += part.joints.length - 1 + 0.15 * part.rays.length * g.skeleton;
      // Fused, rigid digits prop the body on the ground.
      props += part.length * g.skeleton * g.fuse * 0.6;
      // Grip: a curled limb wraps, suckers hold, a hand closes. Studs on a limb that does not curl are knobs of armour.
      const tentacle = part.tags.includes("tentacle");
      grip += ((part.length / S) * (g.curl * lerp(0.6, 1.2, g.girth) + (tentacle ? g.studs * 0.8 : 0) + (part.tags.includes("grasper") ? 0.6 : 0))) * 4;
      if (!tentacle) studDefence += g.studs * (part.length / S) * 0.35;
      // A wing carries weight through the air by its area; it costs mass and drag in any medium.
      glide += (part.area * g.membrane) / Math.max(1e-9, S * S);
    } else if (part.kind === "eye") {
      const bulge = g.bulge;
      ps.drag = Math.PI * part.size * part.size * (part.span ? part.span.width * part.span.height : 1) * (bulge * 0.4 + g.stalk * 1.5);
      drag += ps.drag;
    } else if (part.kind === "feeler") {
      const dir = part.frame.dir;
      const dirB = dirToBody(anatomy, dir);
      const ahead = Math.max(0, bx(part.joints[part.joints.length - 1]) - bx(anatomy.mouth.tip));
      touch = Math.max(touch, ahead + part.length * 0.2 * (1 + dirB[0]) * lerp(0.8, 1.2, g.girth));
      touchField = Math.max(touchField, clamp(part.at * 1.6 + 0.2, 0, 1) * clamp(part.length / S * 3, 0, 1));
      if (part.around > 0.5) bottomTaste += lerp(0.5, 1, g.girth) * part.length / S;
      if (g.sting >= 0.5) sting += g.sting * lerp(0.6, 1.3, g.girth);
      ps.drag = part.length * part.rootRadius * 1.1 * Math.sqrt(1 - Math.max(0, dirB[0]) ** 2 * 0.8);
      drag += ps.drag;
    } else if (part.kind === "detail") {
      const front = lerp(1.3, 0.8, part.at);
      const top = part.around < 0.5 ? 1.12 : 0.9;
      const sweep = lerp(1.15, 0.7, g.sweep);
      const kind = part.tags[0];
      let dd = 0;
      const before = [spikes, horns, detailDefence, crest];
      if (kind === "crest") {
        // More rays make a stiffer keel, and a crest leaning back drags less and steadies less.
        const stiff = lerp(0.7, 1.2, g.count) * lerp(1.15, 0.8, g.sweep);
        crest += part.area * stiff * (part.around > 0.5 ? 1.25 : 1);
        dd = part.area * (2 * cf + 0.02) * stiff;
        detailDefence += part.area / (S * S) * 0.5;
      } else if (kind === "spikes") {
        const n = anatomy.rigid.filter((r) => r.part === i).length;
        const sp = anatomy.rigid.find((r) => r.part === i);
        const len = sp ? sp.length : 0;
        // Spread along more of the body, spikes guard more of it, and each meets the water alone.
        const cover = lerp(0.8, 1.25, g.span);
        spikes += n * len / S * sweep * front * top * cover;
        dd = n * len * (sp ? sp.radius : 0) * 1.2 * sweep * front * cover;
      } else if (kind === "plates") {
        const cover = lerp(0.8, 1.25, g.span);
        detailDefence += (part.plate / Math.max(1e-9, volume)) * 25 * front * top * lerp(1, 0.9, g.sweep) * cover;
        dd = part.plate ** (2 / 3) * 0.12 * front * lerp(1.15, 0.8, g.sweep) * cover;
      } else {
        horns += part.keratin / Math.max(1e-9, volume) * 40 * front * sweep * top;
        dd = part.size * part.size * 0.25 * lerp(0.5, 0.15, g.sweep) * front;
      }
      // Branching (tines, barbs) adds defence and drag; curling an outgrowth back lowers both.
      const reach = lerp(1, 0.7, g.curl) * (1 + 0.5 * g.branch);
      spikes = before[0] + (spikes - before[0]) * reach;
      horns = before[1] + (horns - before[1]) * reach;
      detailDefence = before[2] + (detailDefence - before[2]) * reach;
      crest = before[3] + (crest - before[3]) * lerp(1, 0.85, g.curl) * (1 + 0.4 * g.branch);
      dd *= lerp(1, 0.65, g.curl) * (1 + 0.6 * g.branch);
      // Plates and spikes on the belly are skids on land; a keel there catches the ground.
      if (part.around > 0.5) skids += 0.3 * (kind === "plates" ? 1.5 : kind === "crest" ? -0.6 : 1);
      ps.drag = dd;
      drag += dd;
    }
  }
  keel += crest * 0.8;
  if (Hd("crest") > 0.25) keel += (Hd("crest") - 0.25) * anatomy.head.radii[0] * anatomy.head.radii[2] * 0.6;

  // Swimming: muscle power through the propulsors' efficiency against drag.
  const trunkMuscle = (anatomy.volumes.trunk * flesh) * lerp(0.25, 0.65, muscle);
  let limbMuscle = 0;
  for (const part of anatomy.parts) if (part.kind === "app") limbMuscle += part.flesh * flesh * 0.4 * lerp(0.6, 1.3, part.genes.girth);
  const tailDepth = 2 * anatomy.spine.depths[Math.floor(anatomy.spine.depths.length * 0.85)];
  const caudalAR = caudalArea > 0 ? (caudalSpan * caudalSpan) / caudalArea : 0;
  const lunate = smoothstep(1, 5, caudalAR) * H("stiffness");
  const waveEff = 0.5 + 0.18 * flex * clamp(fineness / 10, 0, 1.2);
  const tailEff = lerp(0.55, 0.9, lunate);
  const spanEff = caudalSpan + 0.6 * tailDepth * flex;
  const propEff = (caudalArea > 0 ? tailEff : waveEff) * (spanEff / (spanEff + 0.35 * widest * 2)) + 0.05 * clamp(finEfficiency / (S * S * 0.01), 0, 1);
  // An octopod: arms that hold enough of the body's flesh, and outweigh its tail and fins, drive it as a jet. The trunk
  // (the mantle) and the arms both pull; the arms trail along the flow, so they drag less than they stand at rest.
  const armShare = armFlesh / Math.max(1e-12, anatomy.volumes.trunk);
  const jet = arms >= 2 && armShare >= JET_ARMS && armShare > (caudalArea + 0.5 * finArea) / (S * S);
  const power = jet ? MUSCLE_POWER * (trunkMuscle + armMuscle) : MUSCLE_POWER * (trunkMuscle + 0.3 * limbMuscle * clamp(finThrust / (finThrust + caudalArea + 1e-9), 0, 1));
  const fishEff = jet ? JET_EFFICIENCY : propEff;
  // A supple body swimming by its wave lays its limbs back along itself, as a newt does; a stiff one leaves them hanging.
  const laid = (1 - PADDLE_FOLD) * strokeDrag * smoothstep(0.65, 0.95, flex);
  const waveDrag = Math.max(1e-9, jet ? drag - armDragRest + armDragTrail : drag - laid);
  const waveSpeed = Math.cbrt((2 * fishEff * power) / (RHO_WATER * waveDrag));
  // Paddling: the blades slip back through the water as fast as it takes for their drag to match the body's, so a small
  // foot wastes most of the stroke and a broad or webbed one little. A body paddles when that outswims its wave.
  const paddleDrag = Math.max(1e-9, drag - (1 - PADDLE_FOLD) * strokeDrag);
  const paddlePower = MUSCLE_POWER * (strokeMuscle + PADDLE_TRUNK * trunkMuscle);
  const hold = strokeArea > 0 ? 1 / (1 + Math.sqrt(paddleDrag / (BLADE_DRAG * PADDLE_POWER * strokeArea))) : 0;
  const paddleEff = PADDLE_EFFICIENCY * hold;
  const paddleSpeed = Math.cbrt((2 * paddleEff * paddlePower) / (RHO_WATER * paddleDrag));
  const paddling = !jet && paddleSpeed > waveSpeed;
  // How far the limbs outdo the wave, by the power each puts into the water: even at 0.5, where the mode changes.
  const limbDrive = jet || !strokeArea ? 0 : paddleSpeed ** 3 / (paddleSpeed ** 3 + waveSpeed ** 3);
  const swimEff = paddling ? paddleEff : fishEff;
  const swimPower = paddling ? paddlePower : power;
  const swimSpeed = paddling ? paddleSpeed : waveSpeed;
  const start = (/** @type {number} */ force) => (MUSCLE_POWER * 6 * force) / mass / Math.max(0.2, Math.sqrt(S));
  const accel = jet ? start(JET_BURST * (trunkMuscle + armMuscle) * 0.5) : Math.max(start(trunkMuscle * (spanEff / (spanEff + widest))), start((strokeMuscle + PADDLE_TRUNK * trunkMuscle) * hold));
  const stability = 1 - Math.exp(-((keel / (0.012 * S * S)) + 0.4 * clamp(anatomy.spine.depths[4] / Math.max(1e-9, anatomy.spine.radii[4]) - 0.6, 0, 2) + 3 * H("bladder") * 0.08 + 0.35 * H("stiffness") + 0.3));
  const turnRate = (4.5 * (0.35 + flex) * (1 + 6 * Math.sqrt(control) / L)) / Math.sqrt(L / 0.3) / (1 + 0.8 * stability) * (1 - 0.3 * H("bladder"));

  // Swim mode and the wave the rig plays.
  const depthRatio = anatomy.spine.depths[4] / Math.max(1e-9, anatomy.spine.radii[4]);
  /** @type {SwimMode} */
  let swimMode;
  if (jet) swimMode = "jet";
  else if (paddling) swimMode = "paddle";
  else if (pectoralArea > 1.5 * caudalArea && depthRatio < 0.75 && pectoralArea > 0.02 * S * S) swimMode = "rajiform";
  else if (flex > 0.75 && fineness > 7) swimMode = "anguilliform";
  else if (pectoralArea > 2 * caudalArea && pectoralArea > 0.01 * S * S && flex < 0.6) swimMode = "labriform";
  else if (H("stiffness") > 0.62 && caudalAR > 2.2) swimMode = "thunniform";
  else if (flex > 0.5) swimMode = "subcarangiform";
  else swimMode = "carangiform";
  const WAVES = {
    anguilliform: { power: 1, wavelength: 0.65, head: 0.04, tail: 0.1 },
    subcarangiform: { power: 2, wavelength: 0.9, head: 0.02, tail: 0.1 },
    carangiform: { power: 3, wavelength: 1, head: 0.012, tail: 0.1 },
    thunniform: { power: 6, wavelength: 1.25, head: 0.006, tail: 0.09 },
    labriform: { power: 5, wavelength: 1, head: 0.004, tail: 0.04 },
    rajiform: { power: 5, wavelength: 1.1, head: 0.004, tail: 0.03 },
    // A paddler's own wave, before the rig takes most of it away for the limbs (its `waveShare`).
    paddle: { power: 3, wavelength: 1, head: 0.012, tail: 0.1 },
    // An octopod's body barely bends: its arms and its pulses move it (the rig's `armMotion`).
    jet: { power: 6, wavelength: 1.4, head: 0.002, tail: 0.008 },
  };
  const w = WAVES[swimMode];
  // A jet's frequency is its pulse rate: a small octopod pulses quickly, a large one slowly (about once a second at 0.3 m).
  const wave = { ...w, frequency: jet ? clamp(Math.sqrt(0.3 / Math.max(L, 0.01)), 0.4, 2.2) : clamp((0.6 * swimSpeed) / (w.wavelength * L * 0.6 + 1e-9) / 2, 0.3, 8) };

  // Land: legs that carry the weight walk; otherwise the body crawls on its belly, its props and skids.
  const weight = mass * GRAVITY;
  const legPairs = Math.floor(legs / 2);
  const support = legs ? (legSupport * 4e6) / weight : 0;
  const bottomLine = js.reduce((s, j, i) => s + j[2] - anatomy.spine.depths[i], 0) / js.length;
  const comHeight = comZ - bottomLine;
  const crawl = L * 0.05 * (0.4 + flex) * (1 + 1.2 * clamp(props / S, 0, 1.5)) * (1 + skids * 0.4) / (1 + 0.6 * plateCover);
  // A single leg hops (Spore's lone leg): slower than a pair walks, and never as steady.
  const hop = legs === 1;
  const walk = legs >= 1 && support >= 0.5 ? Math.sqrt(GRAVITY * Math.max(legLength / Math.max(1, legs / Math.max(1, legPairs) / 2), 1e-4)) * 0.55 * clamp(legGrip / legs, 0.2, 1.2) * Math.min(1, support) * (hop ? 0.55 : lerp(0.7, 1, Math.min(1, legPairs / 2))) : 0;
  const gait = walk > crawl ? "walk" : "crawl";
  const walkSpeed = Math.max(walk, crawl);
  // A burst on the body's muscle: a lean body barely quickens, a muscular one more than doubles its pace. Muscle's upkeep is
  // its price. A belly crawl has little to give.
  // A hoof grips and turns worse than a pad at a walk, and is made for running.
  const sprintSpeed = walkSpeed * (gait === "walk" ? lerp(SPRINT[0], SPRINT[1], muscle) * lerp(1, HOOF_SPRINT, clamp(hooved / Math.max(1, legs), 0, 1)) : 1.3);
  const landStability = clamp((legs >= 4 ? 0.8 : legs >= 2 ? 0.5 : 0.35) + 0.1 * clamp(props / S, 0, 2) + 0.08 * skids + 0.3 * clamp(footWidth / S, 0, 1), 0, 1.6) / (1 + (3 * Math.max(0, comHeight)) / S);

  // Bite: jaw muscle's cross-section through the jaw's levers, for each mouth; the body bites with its strongest and
  // eats each food with the mouth best at it (a second mouth is a real choice: it costs its mass and drag).
  const hr = anatomy.head.radii;
  /** @param {import("./build.js").Mouth} m */
  const mouthWork = (m) => {
    const G = (/** @type {string} */ k) => Mg(m, k);
    const rung = m.rung;
    const jawMuscle = G("jawMuscle") + 0.4 * Hd("cheek");
    const muscleArea = jawMuscle * hr[1] * hr[2] * 0.6;
    const inLever = hr[2] * 0.55;
    // The jaw's length from its hinge to its tip (the gape opens it back, the snout draws it out): read from the shaped
    // jaw, never from its handles.
    const outLever = Math.max(m.gape, 1e-4);
    // Mandibles: paired blades closing from the sides, quick but weak.
    const mandible = G("mandible");
    const biteForce = (rung === 0 ? (m.kind === "filter" ? 0.05 : 0.25) * 3e5 * muscleArea : 3e5 * muscleArea * (inLever / outLever) * lerp(0.8, 1.2, rung / 2)) * lerp(1, 0.65, mandible) * lerp(1, 1.2, G("hook"));
    const biteSpeed = (outLever / inLever) * Math.pow(Math.max(0.05, jawMuscle), 0.3) * (rung === 0 ? 0.5 : 1) * lerp(1, 1.6, mandible);
    const relBite = biteForce / weight;
    const mouthHeight = Math.max(0, m.z - bottomLine);
    const lowMouth = 1 / (1 + (2 * mouthHeight) / R);
    // How much tooth the jaw carries, from its teeth as built (their count and length against the jaw's height): the
    // teeth's size is the player's (the mouth's handles), whether it is toothed at all the genes'.
    const jawHeight = m.muzzle ? (m.muzzle.hu + m.muzzle.hl) / 1.8 : 0;
    const toothed = m.teeth && jawHeight > 0 ? clamp((m.teeth.count * m.teeth.length) / (5.6 * jawHeight), 0, 1) : 0;
    const beaked = m.kind === "beak" ? G("beak") : 0;
    // A jaw with next to no teeth and strong muscle grinds: the grazers' mouth (2026-12-23), as good on leaves as a beak and
    // poor on meat. A plain jaw with a few teeth does not.
    const grinds = rung >= 1 && !beaked ? smoothstep(0.25, 0.05, G("teeth")) * clamp(G("jawMuscle") * 1.5, 0, 1) : 0;
    const gapeWidth = m.width / Math.max(1e-9, widest);
    // How wide the mouth opens against the head (its gape as built, 0 .. 1 over the range a gape spans).
    const opening = clamp((m.width / Math.max(1e-9, hr[1]) - 0.45) / 0.6, 0, 1);
    return {
      biteForce,
      biteSpeed,
      // Its upkeep: a jaw's nerves and a toothed mouth's renewal.
      upkeep: 0.02 * rung + 0.04 * toothed,
      diet: {
        plankton: clamp(G("filter") * clamp(gapeWidth, 0, 1.2) * (1 - 0.3 * rung / 2) * lerp(1.1, 0.75, G("mouthAt")) + 0.1 * opening * (1 - lowMouth * 0.5), 0, 1),
        plant: clamp((0.25 + 0.6 * beaked + 0.6 * grinds + 0.15 * clamp(relBite, 0, 2)) * (0.55 + 0.45 * lowMouth) * lerp(0.85, 1.15, G("mouthAt")) * (1 - 0.4 * toothed) * (1 - 0.3 * G("hook")) + 0.1 * bottomTaste, 0, 1),
        meat: clamp((0.15 + 0.35 * (rung / 2) + 0.4 * toothed + 0.2 * clamp(relBite, 0, 2)) * lerp(0.8, 1.15, opening) * (1 - 0.4 * beaked) * (1 - 0.45 * grinds) * (1 + 0.25 * G("hook")) + 0.15 * claws, 0, 1),
      },
    };
  };
  // A body with no mouth (the blank trunk) cannot bite or eat.
  const works = mouths.length ? mouths.map(mouthWork) : [{ biteForce: 0, biteSpeed: 0, upkeep: 0, diet: { plankton: 0, plant: 0, meat: 0 } }];
  const strongest = works.reduce((b, w) => (w.biteForce > b.biteForce ? w : b), works[0]);
  const biteForce = strongest.biteForce;
  const biteSpeed = strongest.biteSpeed;
  let eyeBottom = 0;
  const diet = {
    plankton: Math.max(...works.map((w) => w.diet.plankton)),
    plant: Math.max(...works.map((w) => w.diet.plant)),
    meat: Math.max(...works.map((w) => w.diet.meat)),
  };

  // Senses: each eye by its grade, size and aim.
  let sight = 0;
  let sightLand = 0;
  /** @type {{ az: number, half: number, side: number }[]} */
  const fields = [];
  let eyeUpkeep = 0;
  const basal = BASAL * Math.pow(mass, 0.75);
  for (let i = 0; i < anatomy.parts.length; i++) {
    const part = anatomy.parts[i];
    if (part.kind !== "eye") continue;
    const g = part.genes;
    const grade = part.rung;
    // Bulging eyes clear the head a little; eyes looking up see prey against the light.
    // A shaped eye (its handles) sees by its shaped ball's size: a wider, taller ball gathers more light.
    const shaped = part.span ? Math.sqrt(part.span.width * part.span.height) : 1;
    const range = S * EYE_RANGE[grade] * (part.sizeShare ?? lerp(0.5, 1.5, g.size)) * shaped * (1 + 0.15 * part.frame.dir[2]) * lerp(0.92, 1.08, g.bulge) * lerp(1, 1.25, g.stalk);
    sight += range * range;
    const height = Math.max(0.02 * R, part.joints[0][2] - bottomLine);
    sightLand += (S * EYE_RANGE[grade] * (part.sizeShare ?? lerp(0.5, 1.5, g.size)) * shaped * Math.sqrt(height / R)) ** 2;
    fields.push({ az: Math.atan2(part.frame.dir[1], part.frame.dir[0]), half: (EYE_FIELD[grade] * Math.PI) / 180 * lerp(0.85, 1.2, g.bulge) * lerp(1, 1.2, g.stalk), side: part.side });
    if (part.around > 0.5) eyeBottom = Math.max(eyeBottom, part.around - 0.5);
    const cost = basal * EYE_COST[grade] * (part.sizeShare ?? lerp(0.5, 1.5, g.size)) * shaped * lerp(1, 1.3, g.stalk);
    eyeUpkeep += cost;
    partStats[i].upkeep += cost;
  }
  // Every eye adds to what is seen, the best most.
  sight = Math.sqrt(sight);
  sightLand = Math.sqrt(sightLand);
  diet.plant = clamp(diet.plant * (1 + 0.3 * eyeBottom), 0, 1);
  let fov = 0;
  let binocular = 0;
  for (let deg = 0; deg < 360; deg++) {
    const az = ((deg - 180) * Math.PI) / 180;
    let left = false;
    let right = false;
    let any = 0;
    for (const f of fields) {
      let dAz = Math.abs(az - f.az);
      if (dAz > Math.PI) dAz = 2 * Math.PI - dAz;
      if (dAz <= f.half) {
        any++;
        if (f.side > 0) left = true;
        else if (f.side < 0) right = true;
        else left = right = true;
      }
    }
    if (any) fov++;
    if (left && right) binocular++;
  }

  // Defence.
  const venom = H("venom") >= 0.2 ? H("venom") : 0;
  const scaleArmour = 0.25 * relief + 0.2 * P("scaleSize") * (0.3 + relief);
  // Bulging, wide-set eyes are exposed: a small cut to defence.
  const exposed = anatomy.parts.reduce((sum, p) => sum + (p.kind === "eye" ? p.genes.bulge * 0.04 + p.genes.stalk * 0.1 : 0), 0);
  const defence = (1 - Math.exp(-(detailDefence + studDefence + spikes * 1.2 + horns + 1.5 * plating + scaleArmour + 0.6 * venom + 0.5 * sting + 0.3 * claws))) * (1 - Math.min(0.5, exposed));

  // Breathing: gills cost on land, lungs in water; moist skin breathes in water and dries out on land.
  const respiration = H("respiration");
  const breathCost =
    medium === "water"
      ? basal * (0.05 + 0.35 * respiration) * (1 - 0.3 * wet)
      : basal * (0.05 + 0.45 * (1 - respiration) + 0.3 * wet);

  // Upkeep.
  const keratinMass = anatomy.volumes.keratin * KERATIN + anatomy.volumes.plate * PLATE + platingMass;
  let upkeep =
    basal +
    basal * 0.5 * (lerp(0.25, 0.65, muscle) - 0.25) +
    eyeUpkeep +
    basal * 0.002 * anatomy.spine.bones.length +
    basal * 0.03 * H("bladder") +
    basal * 0.12 * venom +
    basal * 0.2 * (keratinMass / mass) +
    basal * 0.015 * jointCost +
    basal * works.reduce((sum, w) => sum + w.upkeep, 0) +
    basal * (0.03 * wet + 0.02 * (1 - P("scaleSize")) + 0.03 * relief + 0.06 * plating) +
    breathCost;
  for (let i = 0; i < anatomy.parts.length; i++) {
    const part = anatomy.parts[i];
    const g = part.genes;
    let c = (basal * 0.6 * partStats[i].mass) / mass;
    if (part.kind === "feeler") c += basal * (0.01 + 0.05 * (g.sting >= 0.5 ? g.sting : 0));
    if (part.kind === "app") c += basal * (0.01 * part.rays.length * (0.3 + g.skeleton) + 0.012 * g.curl + 0.008 * g.studs + 0.02 * g.membrane);
    partStats[i].upkeep += c;
    upkeep += c;
  }
  if (medium === "water") upkeep += basal * 0.3 * Math.abs(buoyancy);

  return {
    medium,
    length: L,
    mass,
    volume,
    buoyancy,
    buoyancyError: Math.abs(buoyancy),
    fineness,
    frontalArea: frontal,
    wettedArea: wetted,
    drag,
    thrust: swimPower * swimEff,
    swimSpeed,
    accel,
    turnRate,
    stability,
    swimMode,
    limbDrive,
    wave,
    walkSpeed,
    sprintSpeed,
    gait,
    legPairs,
    support,
    landStability,
    biteForce,
    biteSpeed,
    diet,
    sight,
    sightLand,
    fieldOfView: fov,
    binocular,
    touch,
    touchField,
    grip,
    glide,
    defence,
    venom,
    breathCost,
    upkeep,
    parts: partStats,
  };
}

/**
 * Stats the editor scores, and which way is better (1 higher, -1 lower).
 * @type {Readonly<Record<string, 1 | -1>>}
 */
export const STAT_SIGNS = Object.freeze({
  swimSpeed: 1,
  accel: 1,
  turnRate: 1,
  stability: 1,
  thrust: 1,
  drag: -1,
  buoyancyError: -1,
  walkSpeed: 1,
  sprintSpeed: 1,
  support: 1,
  landStability: 1,
  biteForce: 1,
  biteSpeed: 1,
  "diet.plankton": 1,
  "diet.plant": 1,
  "diet.meat": 1,
  sight: 1,
  sightLand: 1,
  fieldOfView: 1,
  binocular: 1,
  touch: 1,
  touchField: 1,
  grip: 1,
  glide: 1,
  defence: 1,
  breathCost: -1,
  upkeep: -1,
});

/**
 * A scored stat's value.
 * @param {Physiology} p
 * @param {string} key a key of `STAT_SIGNS`
 */
export function statValue(p, key) {
  if (key.startsWith("diet.")) return p.diet[/** @type {"plankton" | "plant" | "meat"} */ (key.slice(5))];
  return /** @type {any} */ (p)[key];
}

/** World units per metre, for the 2D simulation's phenotype. */
export const WORLD_PER_METRE = 60;

/**
 * A `Phenotype`-compatible view of a creature, so `CreatureRig`, the 2D level of detail and the
 * simulation's caches keep working: the genome's own expression with the body's shape, motion and
 * costs taken from the anatomy.
 * @param {Anatomy} anatomy
 * @param {ArrayLike<number> | null} [genome]
 * @param {Physiology} [physiology]
 * @returns {Phenotype}
 */
export function phenotypeFromAnatomy(anatomy, genome = null, physiology = physiologyOf(anatomy, "water")) {
  const base = express(/** @type {Float32Array} */ (genome ?? createGenome()));
  const scale = WORLD_PER_METRE;
  const radius = anatomy.radius * scale;
  const spineRadii = anatomy.spine.radii.map((r) => r * scale);
  const feet = anatomy.parts.filter((p) => p.tags.includes("foot"));
  const eyes = anatomy.parts.filter((p) => p.kind === "eye");
  const paint = anatomy.paint;
  const land = physiologyOf(anatomy, "land");
  return {
    ...base,
    mass: physiology.mass,
    radius,
    spineRadii,
    bodyJoints: Math.max(1, Math.round(spineRadii.length * 0.7)),
    spineSpacing: (anatomy.length * scale) / Math.max(1, spineRadii.length - 1),
    headRadius: anatomy.head.radii[1] * scale,
    aspect: physiology.fineness / 2,
    limbPairs: Math.min(4, Math.floor(feet.length / 2)),
    legPairs: Math.min(4, Math.floor(feet.length / 2)),
    armPairs: 0,
    limbLength: feet.length ? feet[0].length * scale : base.limbLength,
    limbWidth: feet.length ? feet[0].rootRadius * scale : base.limbWidth,
    eyeCount: Math.min(4, eyes.length),
    eyeSize: eyes.length ? eyes[0].size / Math.max(1e-9, anatomy.head.radii[1]) : base.eyeSize,
    hue: paint.baseHue * 360,
    saturation: lerp(0.08, 0.8, paint.baseSat),
    lightness: lerp(0.14, 0.72, paint.baseLight),
    pattern: paint.coatAmount < 0.25 ? "none" : paint.coatPattern < 0.5 ? "stripes" : "spots",
    patternScale: paint.coatScale,
    patternHue: paint.coatHue * 360,
    maxSwimSpeed: physiology.swimSpeed * scale,
    maxWalkSpeed: land.walkSpeed * scale,
    turnRate: physiology.turnRate,
    metabolism: physiology.upkeep,
    senseRadius: Math.max(physiology.sight, physiology.touch) * scale,
    fieldOfView: (physiology.fieldOfView / 2) * (Math.PI / 180),
  };
}
