// @ts-check
// The anatomy layer: anatomy genes -> a renderer-neutral body (`anatomyOf`), as design.md planned.
// It lists the spine and its bones, the implicit-surface primitives the skin is meshed from, the parts
// with their attachment frames and capability tags, the rigid pieces (eyes, teeth, claws, spikes, fin
// membranes, feelers) and the paint. Both renderers, the rig and the physiology read it; none of them
// decides anatomy.
//
// Coordinates: metres, x forward, y left, z up, so the rig's ground plane stays (x, y). The body's middle
// (u = 0.5) sits at the origin; u runs 0 at the nose to 1 at the tail tip.

import { compileField, evalField } from "./field.js";
import { bakeNeck, bakePose, rotateDir, rotatePoint } from "./pose.js";
import { frameAlong, turnFrame } from "./turns.js";
import { A, LOOK_GENES, PAINT_GENES, SLOT_BLOCKS, faceMouthSlot, mouthSlots, onMidline, readShape, readSlot, readTurn, slotPresent } from "./genes.js";
import { rungOf } from "./ladders.js";
import { limbRoles } from "./limb-roles.js";
import { appendageTags, placeTags, segmentsOf, smoothstep } from "./tags.js";
import { buildPlannedLeg, legPlanFor, tentaclePlanOf } from "./planned-limb.js";
import { handleValues, mouthAmounts, shapedSpan } from "./handles.js";
import { PLANS, planKeys } from "./limb-plans.js";
import { chainCurve, headSpan, readChain } from "./spine.js";
import * as V from "./vec3.js";

/** @typedef {import("./vec3.js").Vec3} Vec3 */
/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */

/** The least eye grade (`rungOf("eye", grade)`: 0 eyespot .. 3 lens) the round eye rigblock stands in for: an eye with a ball. */
export const EYE_RIGBLOCK_GRADE = 2;
/** The fewest and the most spine segments (the head's included) a body can have: the `vertebrae` gene spans them. */
export const MIN_SEGMENTS = 8;
export const MAX_SEGMENTS = 28;

/** Skin regions, written per vertex for the material (colour, translucency, pattern). */
export const REGION = Object.freeze({ trunk: 0, head: 1, limb: 2, fin: 3, keratin: 4, plate: 5, mouth: 6, eye: 7, slit: 8 });

/**
 * An implicit-surface primitive. Distances are signed (negative inside). `add` primitives are combined by
 * polynomial smooth-min with blend radius `blend` (0 is a hard union), in list order; `sub` primitives
 * then carve with a smooth max.
 * @typedef {object} Prim
 * @property {"tube" | "cone" | "ellipsoid"} kind tube: a segment with an elliptical cross-section
 *   ([half-width, half-height] at each end, `up` giving the height axis) and ellipsoidal caps; cone: a
 *   round cone (radii `ra`, `rb`); ellipsoid: centre `a`, radii `r` along the frame `axes`
 * @property {"add" | "sub"} op
 * @property {Vec3} a
 * @property {Vec3} b
 * @property {number} ra
 * @property {number} rb
 * @property {[number, number]} ea tube cross-section at a
 * @property {[number, number]} eb tube cross-section at b
 * @property {Vec3} up
 * @property {Vec3} r ellipsoid radii
 * @property {[Vec3, Vec3, Vec3]} axes ellipsoid frame
 * @property {number} blend
 * @property {number} bone
 * @property {number} region
 * @property {[number, number]} u pattern coordinate (body lengths along the spine or limb) at a and b
 * @property {number} volume cubic metres (0 for carving)
 * @property {number} [group] blend group (field.js): 0 the body, else its part's index + 1, so parts never web together
 * @property {boolean} [flat] a tube with flat ends instead of ellipsoidal caps (an authored part's socket, part-seats.js)
 * @property {boolean} [standIn] flesh that stands in for an authored rigblock where none is drawn (the Canvas backend):
 *   it counts for mass and drag, but the 3D skin leaves it out, since the rigblock is drawn there (`meshAnatomy`)
 */

/**
 * @typedef {object} Bone
 * @property {string} name
 * @property {number} parent -1 for the root
 * @property {Vec3} head rest position of the joint it turns about
 * @property {Vec3} tail
 * @property {Vec3} up a rest direction perpendicular to the bone, fixing its roll
 * @property {number} radius flesh around it
 * @property {string[]} tags
 * @property {number} part index into `parts`, or -1 for the spine and head
 */

/**
 * @typedef {object} Ray a fin ray or digit, at rest
 * @property {Vec3} dir
 * @property {number} length
 * @property {number} web share of its length the membrane reaches
 */

/**
 * @typedef {object} Part
 * @property {"app" | "eye" | "feeler" | "detail" | "mouth"} kind
 * @property {"app" | "eye" | "feeler" | "detail" | "mouth"} [was] its kind, where a part made in code draws it and `kind` says so (clay-dress.js)
 * @property {number} slot
 * @property {number} side 1 left, -1 right, 0 midline
 * @property {number} at u along the body
 * @property {number} around 0 dorsal .. 1 ventral
 * @property {Record<string, number>} genes the slot's genes
 * @property {string[]} tags
 * @property {import("./limb-roles.js").LimbRole} [role] whether a limb is a leg or an arm on this body (limb-roles.js); its tag too
 * @property {number[]} bones root first
 * @property {number} segment the spine segment it hangs from
 * @property {{ origin: Vec3, normal: Vec3, dir: Vec3, chord: Vec3, plane: Vec3 }} frame where it
 *   attaches: the body's outward normal there, the part's direction, the trailing direction and the
 *   normal of the plane it lies in (a fin's membrane)
 * @property {string} ladder
 * @property {number} rung
 * @property {number} length metres
 * @property {number} rootRadius
 * @property {Vec3[]} joints rest positions, root first (appendages and feelers)
 * @property {boolean} [shaped] an appendage the player shaped by its joint balls (it stands and walks as shaped)
 * @property {Vec3} fanOrigin where the rays or digits fan out
 * @property {Ray[]} rays
 * @property {number} area membrane area, square metres (one side)
 * @property {number} flesh flesh volume, cubic metres
 * @property {number} keratin keratin volume (claws, horns, beaks, spikes)
 * @property {number} plate bony plate volume
 * @property {number} size a representative radius (eyes) or height
 * @property {Vec3 | null} [anchor] where a wing's patagium meets the flank
 * @property {number} [anchorBone] the spine bone it hangs from
 * @property {number} [digitFlesh] cubic metres of flesh in the digits laid on the skin (not in the primitives)
 * @property {import("./planned-limb.js").PlannedLeg} [planned] a leg laid along limb plans (planned-limb.js): what the
 *   renderer needs to fit its authored parts
 * @property {import("./planned-limb.js").ChainFit} [chain] a soft limb laid along a chain plan (the sucker tentacle): its
 *   bones carry the plan's lengths in proportion, so its rigblock is fitted without a tear
 * @property {number} [girdleVolume] cubic metres of hip or shoulder mass a planned leg adds to the trunk
 * @property {{ x: Vec3, y: Vec3, z: Vec3 }} [seat] the frame an eye, a seated mouth or an authored foot or hand is set down in
 *   (x out of the skin or ahead, y left, z up), before the player's turn (`A.turn`), which is written in it
 * @property {number} [sizeShare] an eye's built size against its default (0.5 .. 2, by its size gene): what sight reads
 * @property {{ width: number, height: number }} [span] an eye's shaped ball against its default shape (its shape
 *   handles, where the eye rigblock draws it; 1 otherwise): what sight reads
 * @property {{ p: Vec3, n: Vec3, bone: number, bone2: number, w: number }[]} [run] a crest's skin points along its run: the
 *   point, the skin's normal there, the spine bones it hangs from and the share of the second
 */

/**
 * @typedef {object} Rigid a piece drawn as its own mesh, attached to bones
 * @property {"eye" | "eyespot" | "tooth" | "claw" | "hoof" | "digit" | "sucker" | "spike" | "membrane" | "feeler" | "slit"} kind
 * @property {number} part index into `parts`, or -1
 * @property {number} bone
 * @property {Vec3} base
 * @property {Vec3} dir
 * @property {number} length
 * @property {number} radius
 * @property {number} grade eyes: 0 eyespot .. 3 lens
 * @property {number} region
 * @property {number} [u] pattern coordinate (body lengths along the limb) at the base, for a digit
 * @property {Vec3} [up] an eye's up, for one the player has turned (`A.turn`)
 * @property {number[]} [handles] an eye's kept shape-handle values (layout 8), for the rigblock that draws it
 */

/**
 * @typedef {object} Mouth
 * @property {"sucker" | "filter" | "jaw" | "teeth" | "beak"} kind
 * @property {number} rung on the jaw ladder
 * @property {Vec3} tip the front of the mouth
 * @property {Vec3} joint the jaw joint (the corner of the mouth)
 * @property {number} z height of the mouth line
 * @property {number} gape how far back the mouth opens, metres
 * @property {number} width
 * @property {number} bone the jaw bone
 * @property {{ c: Vec3, rx: number, w: number, hu: number, hl: number, hinge: Vec3 } | null} muzzle the mouth part
 *   laid on the snout's tip (null for a sucker): centre, half-length, half-width, heights of the upper and lower
 *   jaw, and the line the jaw turns about; nothing is cut from the body
 * @property {{ a: Vec3, radius: number } | null} pit a sucker's pit: centre of its ring and the ring's radius
 * @property {{ count: number, length: number } | null} teeth teeth along each jaw, per side
 * @property {number} beak how much of a beak (0 when the mouth is not one)
 * @property {number} hook how far the upper bill's tip hooks down
 * @property {number} tipRadius the snout's tip radius, the mouth's scale
 * @property {number} slot its mouth slot
 * @property {{ o: Vec3, x: Vec3, y: Vec3, z: Vec3, n: Vec3 } | null} frame where a mouth the player seated stands (`n` the skin's
 *   normal there, which `x` is until the mouth is turned): its muzzle and
 *   pit are laid in this frame (x out of the skin along the mouth, z its up), not the head's; null for the face's
 *   mouth, whose muzzle and pit are in the body's frame as built, lying along x
 * @property {[number, number, number] | null} [turn] the face's mouth: how far the player has turned it (a seated one's frame is turned already)
 * @property {number} segment the spine bone it rides on (0, the head, for the face's mouth)
 * @property {number[]} [handles] its slot's kept shape-handle values (layout 8), for the rigblock that draws it
 */

/**
 * @typedef {object} Anatomy
 * @property {Float32Array} genes
 * @property {number} length the trunk's length from nose to tail tip at rest, metres: what `u` along the body spans
 * @property {number} scale the body's scale, metres (`bodyLength(size)`): what the head, the parts and the trunk's
 *   thickness are sized by, and the unit of a limb's shape; equal to `length` when no neck or tail length is added
 * @property {{ count: number, u: number[], points: Vec3[] }} vertebrae the spine's chain as the player shapes it
 *   (`A.spine`): each vertebra's place along the body (`u`, 0 nose .. 1 tail tip; a part's `at` is read in the same
 *   coordinate) and where it stands in the creature's space
 * @property {number} radius the body's reference half-width
 * @property {{ joints: Vec3[], u: number[], radii: number[], depths: number[], bones: number[], headLength: number }} spine
 *   joints from the nose to the tail tip at rest; `bones[i]` joins joint i to i + 1
 * @property {{ centre: Vec3, radii: Vec3, bone: number }} head
 * @property {Mouth} mouth the first mouth (the face's, if one sits there): every body has at least one
 * @property {Mouth[]} mouths every mouth, the first first
 * @property {Bone[]} bones
 * @property {Prim[]} prims
 * @property {Part[]} parts
 * @property {Rigid[]} rigid
 * @property {Record<string, number>} paint
 * @property {import("./pose.js").Pose} pose how the body is pitched (it was built lying along x, then pitched about its hips)
 * @property {{ min: Vec3, max: Vec3 }} bounds
 * @property {{ trunk: number, head: number, flesh: number, keratin: number, plate: number, membrane: number }} volumes
 *   cubic metres (membrane: square metres of fin)
 * @property {import("./planned-limb.js").RigblockChoice | null} rigblocks the rigblocks the body was built from, where its
 *   sculpt chose them (the reference bodies); null for every other body
 */

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;
/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Body length in metres for the size gene: about 8 cm to 3 m.
 * @param {number} size
 */
export function bodyLength(size) {
  return 0.08 * 40 ** size;
}


/** Most trunk sub-tubes the spine is meshed from, so a short spine is still smooth. */
const TRUNK_TUBES = 24;
/** Fewest rays drawn in a fin. */
const MIN_RAYS = 3;
/** From this `membrane` value a limb carries a wing's patagium (skin back to the flank). */
export const WING_FROM = 0.12;
/** From this `studs` value a limb carries suckers (a tentacle) or knobs (any other limb). */
export const STUDS_FROM = 0.12;
/** From this `stalk` value an eye stands out on a stalk. */
export const STALK_FROM = 0.12;
/** From this `branch` value a horn carries tines (antlers). */
export const BRANCH_FROM = 0.12;

/**
 * The spine's centre line as the player shaped it (`A.spine`, spine.js), in the creature's side plane, posture and all:
 * `u` runs from the nose (0) to the tail's tip (1) through every vertebra, the middle (u 0.5) at the origin. Before the
 * anatomy's own layout (which builds the body about its hips and stands it up, `anatomyOf`), so the editor reads the
 * chain's own shape here.
 * @param {ArrayLike<number>} anat
 * @returns {{ S: number, L: number, centre: (u: number) => Vec3, tangent: (u: number) => Vec3 }}
 */
export function spineCentre(anat) {
  const S = bodyLength(anat[A.header.size]);
  const curve = chainCurve(readChain(anat), S);
  return {
    S,
    L: curve.L,
    centre: (u) => {
      const p = curve.centre(u);
      return [p[0], 0, p[1]];
    },
    tangent: (u) => {
      const t = curve.tangent(u);
      return [t[0], 0, t[1]];
    },
  };
}

/** Volume of a round cone (frustum plus half the caps it shares with neighbours). */
const coneVolume = (/** @type {number} */ h, /** @type {number} */ r1, /** @type {number} */ r2) => (Math.PI / 3) * h * (r1 * r1 + r1 * r2 + r2 * r2);

/**
 * A mouth's scale from its `size` gene: 1 at 0.5, from half to double.
 * @param {number} size
 */
const mouthSize = (size) => Math.pow(2, 2 * (size - 0.5));
/**
 * How much the snout draws a jaw out (its hinge-to-tip length, the bite's out-lever) against a jaw at the snout's
 * default (`MOUTH_HANDLE_DEFAULTS.forward`, 0.3), where it is 1: a long snout bites faster and weaker.
 * @param {number} snout
 */
export const jawSnout = (snout) => 0.85 + 0.5 * snout;
/**
 * An eye's radius at the size gene's middle, against the head's (or the body's) smaller half-size there: the eye scales
 * from half of this to twice it (`mouthSize`), Spore's creature parts' range (aligned 2026-12-13; it ran 0.18 to 0.55).
 */
export const EYE_SIZE = 0.365;

/** The face's mouth genes when no mouth sits on the face: a short, closed snout. @type {Record<string, number>} */
const MOUTHLESS = Object.freeze({ snout: 0, mouthAt: 0.5, gape: 0.3, jaw: 0.5, teeth: 0, beak: 0, filter: 0, jawMuscle: 0, hook: 0, mandible: 0 });

/**
 * Build the anatomy an anatomy-gene block grows.
 * @param {ArrayLike<number>} anat
 * @param {ArrayLike<number> | null} [genome] the Cell-stage genome (unused for shape for now; kept so the
 *   signature can read cell-level genes such as pigments without changing callers)
 * @param {{ rigblocks?: import("./planned-limb.js").RigblockChoice | "genes" | null }} [options] `rigblocks`: lay the legs
 *   along limb plans and name the authored mouth and eyes, as a reference body's sculpt says, or as each part's genes pick
 *   ("genes", the editor's bodies; docs/design/rigblocks.md); without it, every part is procedural
 * @returns {Anatomy}
 */
export function anatomyOf(anat, genome = null, options = {}) {
  void genome;
  let body = layBody(anat, options, NO_ARMS);
  const roles = limbRoles(body);
  // Whether a limb is a leg or an arm is the whole body's to say, so it is known only once the body is laid; one that could
  // walk but turns out an arm is laid again as one (a tentacle along its resting curve, a hand on along its forearm).
  const arms = new Set([...roles].filter(([i, r]) => r === "arm" && layAsArm(body.parts[i])).map(([i]) => body.parts[i].slot));
  if (arms.size) body = layBody(anat, options, arms);
  for (const [i, r] of roles) {
    const p = body.parts[i];
    p.role = r;
    if (!p.tags.includes(r)) p.tags.push(r);
  }
  return body;
}

/** @type {ReadonlySet<number>} */
const NO_ARMS = new Set();
/**
 * Whether a limb is laid otherwise as an arm than as the leg its form allows: a tentacle, and a hand whose forearm points
 * down enough to have been set palm to the ground (`endFrame`).
 * @param {Part} p
 */
function layAsArm(p) {
  if (!p.tags.includes("foot")) return false;
  if (p.tags.includes("tentacle")) return true;
  if (!p.tags.includes("grasper") || !p.planned) return false;
  const [a, b] = p.joints.slice(-2);
  return b[2] - a[2] < -0.5 * V.distance(a, b);
}

/**
 * Lay a body from its block.
 * @param {ArrayLike<number>} anat
 * @param {{ rigblocks?: import("./planned-limb.js").RigblockChoice | "genes" | null }} options as `anatomyOf`'s
 * @param {ReadonlySet<number>} arms the limb slots that could walk but are arms on this body (limb-roles.js)
 * @returns {Anatomy}
 */
function layBody(anat, options, arms) {
  // "genes": every part's genes pick its rigblock where a signed-off one fits (the editor); a sculpt's choice forces them.
  /** @type {import("./planned-limb.js").RigblockChoice | null} */
  const rigblocks = options.rigblocks === "genes" ? { genes: true, eye: "round_eye", eyeGrade: EYE_RIGBLOCK_GRADE } : (options.rigblocks ?? null);
  const H = (/** @type {string} */ k) => anat[A.header[k]];
  // The face's mouth (the first unseated one), whose genes shape the snout as the one mouth's always did; with every
  // mouth seated elsewhere the face is a snout-less one.
  const face = faceMouthSlot(anat);
  /** A head gene, or a gene of the face's mouth. @param {string} k */
  const Hd = (k) => (k in A.head ? anat[A.head[k]] : face >= 0 ? anat[A.mouth(face)[k]] : (MOUTHLESS[k] ?? 0));
  /** A slot's kept handle values (layout 8). @param {"app" | "eye" | "mouth"} kind @param {number} slot */
  const kept = (kind, slot) => A.handles(kind, slot).map((i) => anat[i]);
  // A mouth's shape (its snout, gape and teeth) is the player's, from its handles (decided 2026-12-12); its genes pick its
  // kind (`jaw`, `beak`, `filter`, whether it is toothed) and its muscle.
  const faceShape = face >= 0 ? mouthAmounts(kept("mouth", face)) : { snout: MOUTHLESS.snout, gape: MOUTHLESS.gape, teeth: MOUTHLESS.teeth };
  // S sizes everything on the body; L is how long the trunk runs from the nose to the tail's tip, which `u` (and a part's
  // `at`) spans: the spine's chain of vertebrae (`A.spine`, spine.js).
  const S = bodyLength(H("size"));
  const chain = readChain(anat);
  const curve = chainCurve(chain, S);
  const L = curve.L;
  const R = S * chain.thickness;
  const halfWidth = (/** @type {number} */ u) => R * curve.width(u);
  const depthRatio = (/** @type {number} */ u) => 2 ** curve.depthExp(u);
  const halfHeight = (/** @type {number} */ u) => halfWidth(u) * depthRatio(u);
  // The head ends where its own length does (its genes'), wherever the chain runs: as much body as the player adds goes
  // behind it, as a neck.
  const headLength = Math.min(0.45, (headSpan(anat) * S) / Math.max(1e-9, L));
  // The chain's shape is the body's posture, as in Spore (there is no posture to set). The body is built lying along x and
  // stood up again (`bakePose`): the limbs and parts are laid in that lying frame, which is the chain turned back by its
  // `posture` (an older body's pitch, else level), so bending the spine never swings the legs. The head is a rigid bone,
  // tilted onto the chain's nose (`bakeNeck`).
  const pitch = chain.posture;
  const lying = (/** @type {number} */ u) => {
    const p = curve.centre(u);
    const c = Math.cos(-pitch);
    const si = Math.sin(-pitch);
    return /** @type {[number, number]} */ ([p[0] * c - p[1] * si, p[0] * si + p[1] * c]);
  };
  const neckAt = lying(headLength);
  const noseAt = lying(0);
  const neckPitch = Math.atan2(noseAt[1] - neckAt[1], noseAt[0] - neckAt[0]);
  // Ahead of the neck the line is laid turned back by the head's tilt about the neck, so tilting the head (`bakeNeck`) puts
  // it back on the chain: the trunk there follows the chain however it curls, and the head's own pieces (built along x
  // at the neck, below) come out along its nose.
  const cq = Math.cos(-neckPitch);
  const sq = Math.sin(-neckPitch);
  /** @returns {Vec3} */
  const centre = (/** @type {number} */ u) => {
    const p = lying(u);
    if (u >= headLength) return [p[0], 0, p[1]];
    const x = p[0] - neckAt[0];
    const z = p[1] - neckAt[1];
    return [neckAt[0] + x * cq - z * sq, 0, neckAt[1] + x * sq + z * cq];
  };

  /** @type {Bone[]} */
  const bones = [];
  /** @type {Prim[]} */
  const prims = [];
  /** @type {Part[]} */
  const parts = [];
  /** @type {Rigid[]} */
  const rigid = [];
  const volumes = { trunk: 0, head: 0, flesh: 0, keratin: 0, plate: 0, membrane: 0 };

  /** @param {Partial<Prim> & { kind: Prim["kind"], bone: number, region: number }} p */
  const prim = (p) => {
    /** @type {Prim} */
    const full = {
      op: "add",
      a: [0, 0, 0],
      b: [0, 0, 0],
      ra: 0,
      rb: 0,
      ea: [0, 0],
      eb: [0, 0],
      up: [0, 0, 1],
      r: [0, 0, 0],
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      blend: 0,
      u: [0, 0],
      volume: 0,
      ...p,
    };
    prims.push(full);
    return full;
  };

  // The spine: the first bone spans the head, the rest share the body evenly.
  // The head ends where the neck's length goes in, so lengthening the trunk leaves the head as it was.
  const segments = Math.round(clamp(chain.count - 1, MIN_SEGMENTS, MAX_SEGMENTS));
  /** @type {number[]} */
  const spineU = [0, headLength];
  for (let k = 1; k < segments; k++) spineU.push(headLength + ((1 - headLength) * k) / (segments - 1));
  const joints = spineU.map(centre);
  /** @type {number[]} */
  const spineBones = [];
  for (let k = 0; k < segments; k++) {
    const tags = k === 0 ? ["spine", "head"] : k >= segments - 2 ? ["spine", "tailTip"] : ["spine"];
    bones.push({
      name: k === 0 ? "head" : `spine${k}`,
      parent: k - 1,
      head: joints[k],
      tail: joints[k + 1],
      up: [0, 0, 1],
      radius: Math.min(halfWidth(spineU[k]), halfHeight(spineU[k])),
      tags,
      part: -1,
    });
    spineBones.push(k);
  }
  /** The spine segment a point at u hangs from. */
  const segmentAt = (/** @type {number} */ u) => {
    for (let k = segments - 1; k >= 0; k--) if (u >= spineU[k]) return Math.min(k, segments - 1);
    return 0;
  };

  // Trunk: elliptical tubes, a few per bone, hard-unioned so their joins leave no rings.
  const perBone = Math.max(1, Math.ceil(TRUNK_TUBES / segments));
  for (let k = 0; k < segments; k++) {
    for (let s = 0; s < perBone; s++) {
      const u0 = lerp(spineU[k], spineU[k + 1], s / perBone);
      const u1 = lerp(spineU[k], spineU[k + 1], (s + 1) / perBone);
      const a = centre(u0);
      const b = centre(u1);
      const ea = /** @type {[number, number]} */ ([halfWidth(u0), halfHeight(u0)]);
      const eb = /** @type {[number, number]} */ ([halfWidth(u1), halfHeight(u1)]);
      const h = V.distance(a, b);
      const volume = (Math.PI * h * (ea[0] * ea[1] + eb[0] * eb[1] + Math.sqrt(ea[0] * ea[1] * eb[0] * eb[1]))) / 3;
      volumes.trunk += volume;
      // The height axis is the spine's normal, so a steeply bent body keeps its cross-section square to it.
      const axisDir = V.normalize(V.sub(b, a));
      // Square to the spine in its side plane, however far it turns (up and over, or back on itself).
      prim({ kind: "tube", a, b, ea, eb, up: V.normalize(V.cross([0, 1, 0], axisDir), [0, 0, 1]), blend: 0, bone: k, region: k === 0 ? REGION.head : REGION.trunk, u: [u0, u1], volume });
    }
  }
  // The caps at nose and tail add a little.
  volumes.trunk += (2 / 3) * Math.PI * halfWidth(0) * halfHeight(0) * Math.min(halfWidth(0), halfHeight(0));
  volumes.trunk += (2 / 3) * Math.PI * halfWidth(1) * halfHeight(1) * Math.min(halfWidth(1), halfHeight(1));

  // Head: a cranium, a snout and the mouth.
  const hu = headLength * 0.55;
  const hc = centre(hu);
  const hRadii = /** @type {Vec3} */ ([
    headLength * L * 0.62,
    Math.max(halfWidth(hu) * lerp(0.75, 1.45, Hd("width")), 0.25 * R),
    Math.max(halfHeight(hu) * lerp(0.75, 1.4, Hd("depth")), 0.25 * R),
  ]);
  const headVolume = (4 / 3) * Math.PI * hRadii[0] * hRadii[1] * hRadii[2];
  volumes.head += headVolume * 0.5;
  prim({ kind: "ellipsoid", a: hc, r: hRadii, blend: 0.7 * Math.min(hRadii[1], hRadii[2]), bone: 0, region: REGION.head, u: [hu, hu], volume: headVolume * 0.5 });
  const nose = centre(0);
  const snout = faceShape.snout;
  const tipR = Math.min(hRadii[1], hRadii[2]) * lerp(0.6, 0.22, snout);
  const tip = /** @type {Vec3} */ ([nose[0] + lerp(-0.15, 0.7, snout) * hRadii[0], 0, hc[2] + (0.5 - Hd("mouthAt")) * 0.4 * hRadii[2]]);
  const snoutBase = /** @type {Vec3} */ ([hc[0] + hRadii[0] * 0.1, 0, hc[2]]);
  const snoutVolume = coneVolume(V.distance(snoutBase, tip), Math.min(hRadii[1], hRadii[2]) * 0.7, tipR);
  volumes.head += snoutVolume;
  prim({ kind: "cone", a: snoutBase, b: tip, ra: Math.min(hRadii[1], hRadii[2]) * 0.7, rb: tipR, blend: 0.5 * tipR, bone: 0, region: REGION.head, u: [hu, 0], volume: snoutVolume });

  const jawRung = rungOf("jaw", Hd("jaw"));
  const gape = faceShape.gape;
  const filter = Hd("filter");
  const beak = Hd("beak");
  // The teeth gene says whether the jaw is toothed (its kind); the teeth's size is the handle's.
  const toothedGene = Hd("teeth");
  const teeth = faceShape.teeth;
  const mouthKind =
    jawRung === 0 ? (filter >= 0.5 ? "filter" : "sucker") : jawRung === 2 ? (beak >= 0.5 ? "beak" : toothedGene >= 0.15 ? "teeth" : "jaw") : filter >= 0.6 ? "filter" : "jaw";
  // A toothed jaw is the carnivore jaw rigblock, where the genes pick the parts.
  if (rigblocks?.genes && mouthKind === "teeth") rigblocks.mouth = "carnivore_jaw";
  const mouthZ = tip[2] - (Hd("mouthAt") - 0.3) * 0.5 * tipR;
  const mouthTip = /** @type {Vec3} */ ([tip[0] + tipR * 0.85, 0, mouthZ]);
  // The jaw's length from its hinge to its tip, the bite's out-lever: the gape opens it back, the snout draws it out.
  const gapeLength = (jawRung === 0 && mouthKind === "sucker" ? 0.15 : lerp(0.3, 1.25, gape) * jawSnout(snout)) * hRadii[0];
  const jointPoint = /** @type {Vec3} */ ([mouthTip[0] - gapeLength - tipR * 0.3, 0, mouthZ]);
  const mouthWidth = Math.min(hRadii[1], lerp(0.45, 1.05, gape) * hRadii[1]);
  /**
   * Where the head's skin is along the axis at a height: the frontmost x inside it. The mouth is set on the
   * skin, whatever the head's shape (a big head reaches well past the snout's tip).
   * @param {number} z
   */
  const skinFrontAt = (z) => {
    const span = Math.max(L, S);
    const field = compileField({ length: L, prims, bounds: { min: [-span, -span, -span], max: [span, span, span] } });
    let x = Math.max(tip[0] + 2 * tipR, hc[0] + hRadii[0]) + 0.05 * S;
    const step = 0.004 * S;
    while (evalField(field, x, 0, z) > 0 && x > -span) x -= step;
    let lo = x;
    let hi = x + step;
    for (let k = 0; k < 20; k++) {
      const mid = (lo + hi) / 2;
      if (evalField(field, mid, 0, z) < 0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  // The mouth is a part laid on the head (src/render/3d/mouth-kit.js), as Spore laid its mouths: a muzzle
  // of its own, an upper jaw on the head bone and a lower jaw on the jaw bone, set on the snout's tip with
  // its back inside the head. The head's skin is whole; nothing is cut from it. Here are the muzzle's size
  // and place, from the mouth genes; the kit makes its meshes.
  let mw = Math.min(mouthWidth * 0.95, hRadii[1] * 0.82);
  let mh = Math.min(mw * lerp(0.55, 0.85, gape), hRadii[2] * 0.6);
  let mrx = clamp(Math.max(0.5 * gapeLength, 0.55 * mw), 0.45 * mw, 0.9 * mw);
  // The mouth's size (the editor's wheel): 1 at 0.5, as every mouth was before it had one.
  // Each kind of mouth has its own proportions: a bill is long (longer with the snout gene), tall and narrow with a
  // small gape and broad and flat with a wide one; fangs sit in a longer muzzle; a filter's is wide and short.
  if (mouthKind === "beak") {
    // A bill is sized by the head it sits on: tall and narrow with a small gape, broad and flat with a wide one, and
    // from half a head to three heads long with the snout gene.
    mw = hRadii[1] * lerp(0.34, 0.85, gape);
    mh = hRadii[2] * lerp(0.75, 0.3, gape);
    mrx = hRadii[0] * lerp(1.1, 3.4, snout);
  } else if (mouthKind === "filter") {
    mw = Math.min(mw * 1.25, hRadii[1] * 0.95);
    mh *= 1.15;
    mrx *= 0.9;
  } else if (mouthKind === "teeth") {
    mrx *= 1.3;
    mh *= 1.1;
  } else mrx *= 1.1;
  const faceSize = mouthSize(face >= 0 ? anat[A.mouth(face).size] : 0.5);
  mw *= faceSize;
  mh *= faceSize;
  mrx *= faceSize;
  // Set so that a little over half its length stands out beyond the skin at the snout's tip.
  const front = skinFrontAt(mouthZ);
  // A bill stands almost all the way out of the face; other mouths a little over half.
  const mc = /** @type {Vec3} */ ([mouthKind === "beak" ? front + 0.1 * mrx : front - 0.45 * mrx, 0, mouthZ]);
  // The jaw turns about a line across the muzzle's back, through its middle.
  const hingeAt = /** @type {Vec3} */ ([mc[0] - 0.55 * mrx, 0, mouthZ]);
  const jawBone = face >= 0 ? bones.length : -1;
  // The player may have turned the face's mouth where it stands (`A.turn`).
  const faceSeat = { x: /** @type {Vec3} */ ([1, 0, 0]), y: /** @type {Vec3} */ ([0, 1, 0]), z: /** @type {Vec3} */ ([0, 0, 1]) };
  const faceTurn = face >= 0 ? readTurn(anat, "mouth", face) : null;
  const faceFrame = turnFrame(faceSeat, faceTurn);
  if (face >= 0)
    bones.push({
      name: "jaw",
      parent: 0,
      head: hingeAt,
      tail: faceTurn ? V.addScaled(hingeAt, faceFrame.x, 1.55 * mrx) : [mc[0] + mrx, 0, mouthZ],
      up: faceFrame.z,
      radius: tipR,
      tags: ["jaw", "mouth"],
      part: -1,
    });
  /** @type {Mouth["muzzle"]} */
  let muzzle = null;
  /** @type {Mouth["pit"]} */
  let pit = null;
  /** @type {{ count: number, length: number } | null} */
  let mouthTeeth = null;
  if (face < 0) {
    // No mouth on the face.
  } else if (mouthKind === "sucker") {
    // A round oral disc at the snout's tip: a boss in the field, and a ring lip round a dark pit laid on it.
    const pr = tipR * lerp(0.45, 0.85, gape);
    prim({ kind: "ellipsoid", a: [tip[0] + tipR * 0.25, 0, mouthZ], r: [tipR * 0.55, tipR * 1.05, tipR * 1.05], blend: tipR * 0.35, bone: 0, region: REGION.head, u: [0, 0] });
    pit = { a: [front - 0.1 * pr, 0, mouthZ], radius: pr };
  } else {
    muzzle = { c: mc, rx: mrx, w: mw, hu: mh * 0.85, hl: mh * 0.95, hinge: hingeAt };
    const jawVolume = (4 / 3) * Math.PI * mrx * mw * mh * 0.5;
    volumes.head += jawVolume * lerp(0.6, 1.4, Hd("jawMuscle"));
    if (mouthKind === "beak") {
      // Keratin jaws, upper and lower.
      const bl = mrx * 2;
      const v1 = coneVolume(bl, mw * 0.5, mw * 0.08);
      volumes.keratin += 2 * v1 * lerp(0.6, 1.2, beak);
    }
    if (mouthKind === "teeth" || (mouthKind === "jaw" && toothedGene >= 0.3)) {
      const count = Math.round(lerp(2, 7, teeth));
      const tl = (mouthKind === "teeth" ? lerp(0.3, 0.8, teeth) : lerp(0.12, 0.34, teeth)) * mh;
      volumes.keratin += 4 * count * coneVolume(tl, tl * 0.32, 0) * 0.5;
      mouthTeeth = { count, length: tl };
    }
  }

  // Cheeks and a head crest.
  const cheek = Hd("cheek") + 0.5 * Hd("jawMuscle");
  if (cheek > 0.2) {
    const cr = hRadii[1] * lerp(0.15, 0.55, (cheek - 0.2) / 1.3);
    for (const side of [1, -1]) {
      const v = (4 / 3) * Math.PI * cr * cr * cr * 0.6;
      volumes.head += v;
      prim({ kind: "ellipsoid", a: [jointPoint[0] + cr * 0.3, side * hRadii[1] * 0.68, mouthZ + hRadii[2] * 0.15], r: [cr * 1.2, cr * 0.8, cr], blend: cr * 0.8, bone: 0, region: REGION.head, u: [hu, hu], volume: v });
    }
  }
  if (Hd("crest") > 0.25) {
    const ch = hRadii[2] * lerp(0.15, 0.9, (Hd("crest") - 0.25) / 0.75);
    const v = (4 / 3) * Math.PI * hRadii[0] * 0.9 * hRadii[1] * 0.1 * ch;
    volumes.head += v;
    prim({ kind: "ellipsoid", a: [hc[0] - hRadii[0] * 0.25, 0, hc[2] + hRadii[2] * 0.85], r: [hRadii[0] * 0.9, Math.max(hRadii[1] * 0.1, 0.012 * S), ch], blend: hRadii[1] * 0.25, bone: 0, region: REGION.head, u: [hu, hu], volume: v });
  }
  /** The head's surface along a ray from c, if it is struck. */
  const headHit = (/** @type {Vec3} */ c, /** @type {Vec3} */ d) => {
    const o = V.sub(c, hc);
    const qa = (d[0] / hRadii[0]) ** 2 + (d[1] / hRadii[1]) ** 2 + (d[2] / hRadii[2]) ** 2;
    const qb = 2 * ((o[0] * d[0]) / hRadii[0] ** 2 + (o[1] * d[1]) / hRadii[1] ** 2 + (o[2] * d[2]) / hRadii[2] ** 2);
    const qc = (o[0] / hRadii[0]) ** 2 + (o[1] / hRadii[1]) ** 2 + (o[2] / hRadii[2]) ** 2 - 1;
    const disc = qb * qb - 4 * qa * qc;
    if (disc < 0) return -1;
    return (-qb + Math.sqrt(disc)) / (2 * qa);
  };

  /**
   * Where a part at (u, around) on one side meets the skin, and the skin's outward normal there.
   * @param {number} u
   * @param {number} around 0 dorsal .. 1 ventral
   * @param {number} side
   * @returns {{ p: Vec3, n: Vec3 }}
   */
  const surface = (u, around, side) => {
    const theta = around * Math.PI;
    const dy = side * Math.sin(theta);
    const dz = Math.cos(theta);
    const c = centre(u);
    const radial = (/** @type {number} */ uu) => 1 / Math.sqrt((dy / halfWidth(uu)) ** 2 + (dz / halfHeight(uu)) ** 2);
    const t = radial(u);
    const e = 0.01;
    const slope = (radial(Math.min(1, u + e)) - radial(Math.max(0, u - e))) / (2 * e * L);
    // Round the spine where it is: its back is square to it in the side plane (as the trunk's tubes are), so a part on a
    // stretch that turns up or down sits on its skin, not inside it.
    const ahead = V.normalize(V.sub(centre(Math.max(0, u - e)), centre(Math.min(1, u + e))), [1, 0, 0]);
    const back = /** @type {Vec3} */ ([-ahead[2], 0, ahead[0]]);
    /** @type {Vec3} */
    let p = V.addScaled(V.addScaled(c, [0, 1, 0], dy * t), back, dz * t);
    /** @type {Vec3} */
    let n = V.normalize(V.addScaled(V.addScaled(V.scale(ahead, slope), [0, 1, 0], dy / halfWidth(u) ** 2), back, dz / halfHeight(u) ** 2));
    const th = headHit(c, [0, dy, dz]);
    if (th > t) {
      p = [c[0], c[1] + dy * th, c[2] + dz * th];
      const q = V.sub(p, hc);
      n = V.normalize([q[0] / hRadii[0] ** 2, q[1] / hRadii[1] ** 2, q[2] / hRadii[2] ** 2]);
    }
    if (u >= 0.985) {
      // The tail's cap.
      const back = Math.min(halfWidth(1), halfHeight(1));
      p = V.addScaled(V.addScaled(centre(1), [1, 0, 0], -back * 0.6), [0, dy, dz], t * 0.4);
      n = V.normalize(V.addScaled([-1, 0, 0], [0, dy, dz], 0.5));
    }
    return { p, n };
  };

  // Gill slits behind the head while the body breathes water: pressed lines in the skin, drawn as rigid
  // pieces (a carved groove thinner than the mesher's cells would tear the skin).
  const respiration = H("respiration");
  if (respiration < 0.6) {
    const count = Math.round(lerp(4, 2, respiration / 0.6));
    for (let i = 0; i < count; i++) {
      const u = Math.min(1, headLength + ((0.02 + i * 0.03) * S) / L);
      for (const side of [1, -1]) {
        const { p, n } = surface(u, 0.5, side);
        const up = V.normalize(V.reject([0, 0, 1], n));
        const height = halfHeight(u) * lerp(0.55, 0.35, i / Math.max(1, count - 1));
        rigid.push({ kind: "slit", part: -1, bone: segmentAt(u), base: V.addScaled(V.addScaled(p, up, -height * 0.5), n, -0.002 * S), dir: up, length: height, radius: 0.007 * S, grade: 0, region: REGION.slit });
      }
    }
  }

  /**
   * A slot's genes with its place moved onto the trunk: every part is laid out in the trunk's coordinate (its genes go
   * back on the part as they are, below).
   * @param {Record<string, number>} genes
   */
  const slotOnTrunk = (genes) => genes;

  // Appendages.
  const app = SLOT_BLOCKS.app;
  for (let s = 0; s < app.slots; s++) {
    if (!slotPresent(anat, "app", s)) continue;
    const g = slotOnTrunk(readSlot(anat, "app", s));
    const midline = onMidline(g.around);
    for (const side of midline ? [0] : [1, -1]) buildAppendage(s, g, side, midline);
  }

  /** The pitch the body bakes into a part at `at`: its own, and the head's tilt about the neck on the head's bone. @param {number} at */
  function bakedPitch(at) {
    const p = (Math.abs(pitch) < 1e-4 ? 0 : pitch) + (segmentAt(at) === 0 && Math.abs(neckPitch) >= 1e-4 ? neckPitch : 0);
    return Math.abs(p) < 1e-4 ? 0 : p;
  }

  /**
   * @param {number} slot
   * @param {Record<string, number>} g
   * @param {number} side
   * @param {boolean} midline
   */
  function buildAppendage(slot, g, side, midline) {
    const planned = legPlanFor(g, side, rigblocks);
    if (planned) {
      const shape = (/** @type {Vec3} */ root, /** @type {number} */ nseg) => shapeJoints(anat, slot, side, nseg, root, S);
      const part = buildPlannedLeg({ L, S, bones, prim, surface, segmentAt, region: REGION, partIndex: parts.length, shape, pitch: bakedPitch(g.at), handles: kept("app", slot), turn: readTurn(anat, "app", slot), arm: arms.has(slot) }, slot, g, side, planned);
      volumes.flesh += part.flesh;
      volumes.trunk += part.girdleVolume ?? 0;
      parts.push(part);
      return;
    }
    const around = midline ? (g.around < 0.5 ? 0 : 1) : g.around;
    const caudal = midline && (1 - g.at) * L <= 0.03 * S;
    const { p: base, n } = surface(g.at, around, side);
    const back = /** @type {Vec3} */ ([-1, 0, 0]);
    const backPerp = V.perpendicular(n, back);
    const sweep = g.sweep * (Math.PI / 2) * 0.95;
    let dir = caudal ? back : V.normalize(V.add(V.scale(n, Math.cos(sweep)), V.scale(backPerp, Math.sin(sweep))));
    if (!midline) dir = V.normalize(V.add(dir, [0, 0, (g.elevation - 0.5) * 1.6]));
    let chord = V.reject(back, dir);
    if (V.length(chord) > 0.2) chord = V.normalize(chord);
    else if (!midline && g.skeleton >= 0.5 && V.length(V.reject([0, 0, 1], dir)) > 0.2) {
      // A jointed limb pointing straight back (a leg hanging from an upright body): it bends in the body's own
      // vertical plane, the back of the body being the way it bends "back" in.
      chord = V.normalize(V.reject([0, 0, 1], dir));
    } else chord = V.perpendicular(dir, V.length(V.reject(n, dir)) > 0.2 ? n : [0, 0, 1]);
    const plane = V.normalize(V.cross(dir, chord));

    const rung = rungOf("limb", g.skeleton);
    const fleshy = smoothstep(0.3, 0.75, g.skeleton);
    // A limb with neither bone nor web is a tentacle: soft, tapering, free to curl, all of it limb.
    const tentacle = g.webbing < 0.2 && g.skeleton < 0.5;
    // A tentacle the body's rigblocks draw is laid along its chain plan: its bones, and their proportions, are the part's.
    const chainKey = tentacle && rigblocks?.genes ? tentaclePlanOf(g) : null;
    const chainPlan = chainKey ? /** @type {import("./limb-plans.js").ChainPlan} */ (PLANS[chainKey]) : null;
    const chainSum = chainPlan ? chainPlan.lengths.reduce((a, b) => a + b, 0) : 1;
    const nseg = chainPlan ? chainPlan.lengths.length : tentacle ? 4 + Math.round(g.joints * 3) : segmentsOf(g.joints);
    // Smooth curves are drawn in finer steps than the bones that carry them.
    const sub = chainPlan ? 1 : tentacle ? 3 : 1;
    const length = S * lerp(0.06, tentacle ? 0.8 : 0.5, g.length);
    const localR = Math.min(halfWidth(g.at), halfHeight(g.at));
    // A fin's root is a fleshy lobe; at least a thickness the mesher resolves, so it never breaks into beads.
    const r0 = Math.max(localR * lerp(0.15, 0.6, g.girth) * lerp(0.6, 1, fleshy), 0.014 * S);
    // A limb with bone is jointed: its segments have their own lengths (thigh, shin, foot) and zigzag at the knee and
    // ankle (a leg's knee points forward, an arm's elbow back); it keeps its thickness, as a limb does, and a joint
    // bulges. The rest of the limbs (fins, wings' membranes) bend in one smooth arc.
    const skeletal = !tentacle && g.skeleton >= 0.5 && segmentsOf(g.joints) >= 2;
    const tipRatio = tentacle ? lerp(1, 0.07, g.taper) : skeletal ? lerp(1, 0.55, g.taper) : lerp(1, 0.2, g.taper);
    // Fins fan out near the root; a leg's toes are short and stubby at its end; a wing's fingers start
    // half way out; a tentacle's tip is its last eighth.
    const wing = g.membrane >= WING_FROM && !midline;
    const fanAt = tentacle ? (g.fuse >= 0.5 ? lerp(0.88, 0.68, (g.fuse - 0.5) * 2) : 0.88) : lerp(lerp(0.12, 0.84, fleshy), 0.5, wing ? Math.min(1, g.membrane * 1.4) : 0);
    const bend = (g.bend - 0.5) * 1.4;
    const parent = segmentAt(g.at);
    const partIndex = parts.length;
    // An arm that could have walked is no foot; one with bone keeps the tag, by which the physiology has always counted it.
    const tags = [...appendageTags(g, side).filter((t) => !(tentacle && t === "foot" && arms.has(slot))), ...placeTags(g.at, side)];

    // The limb proper: jointed segments from inside the skin to the fan.
    const root = V.addScaled(base, n, -r0 * 0.6);
    const uRoot = 0.5 - base[0] / L;
    const uFan = uRoot + (length * fanAt + r0 * 0.6) / L;
    const fineN = nseg * sub;
    // A jointed limb is folded at rest: its reach (hip to ankle) is its length, so its segments are longer than that.
    const flexHalf = lerp(0.25, 1.15, g.bend) / 2;
    let totalLen = (length * fanAt + r0 * 0.6) / (skeletal ? Math.cos(Math.min(1.1, flexHalf * 1.05)) : 1);
    // Segment lengths: equal, or for a jointed limb the proportions of a thigh, a shin and a foot.
    const ratios = skeletal ? ({ 2: [0.52, 0.48], 3: [0.4, 0.4, 0.2], 4: [0.34, 0.34, 0.2, 0.12] }[Math.min(4, nseg)] ?? []) : [];
    const segLens = Array.from({ length: nseg }, (_, k) => (chainPlan ? (chainPlan.lengths[k] / chainSum) * totalLen : ratios.length ? (ratios[Math.min(k, ratios.length - 1)] / ratios.slice(0, nseg).reduce((a, b) => a + b, 0)) * totalLen : totalLen / nseg));
    const segLen = totalLen / nseg;
    const stepLen = segLen / sub;
    /** How far along the whole path each fine point is (0 root, 1 end), for the thickness. */
    const frac = [0];
    for (let k = 0; k < nseg; k++) for (let j = 0; j < sub; j++) frac.push(frac[frac.length - 1] + segLens[k] / sub / totalLen);
    // Curl turns the limb more and more towards its tip (a coil); a tentacle also bends smoothly with `bend`. A chain
    // part with a rest curve is laid along it (its x out along `dir`, its y the bending axis `plane`, its z `dir` x
    // `plane`), and the genes curl and bend it only by how far they are from the curve's own (`restGenes`). A tentacle
    // that walks (a foot) is laid by its genes alone: it stands on its tip, which the curve curls off the ground.
    const rest = chainPlan?.rest && chainPlan.rest.length === nseg && !tags.includes("foot") ? chainPlan.rest : null;
    const restGenes = rest ? chainPlan?.restGenes ?? { curl: 0, bend: 0.5 } : { curl: 0, bend: 0.5 };
    const across = V.cross(dir, plane);
    const restDirs = rest ? rest.map((v) => V.normalize(V.add(V.add(V.scale(dir, v[0]), V.scale(plane, v[1])), V.scale(across, v[2])))) : null;
    const curlTotal = (g.curl - restGenes.curl) * 2.4 * Math.PI * (tentacle ? 1 : skeletal ? 0 : 0.35);
    const tentBend = tentacle ? (g.bend - restGenes.bend) * 1.4 * 2.2 : 0;
    /** The genes' turn so far along a chain with a rest curve, laid on top of it. */
    let extra = 0;
    // The zigzag of a jointed limb: each segment's turn from the limb's direction, in units of half the knee's flex. A
    // leg's thigh leans forward and its shin back; an arm's the other way round.
    const flex = lerp(0.25, 1.15, g.bend) / 2;
    const zig = [-1, 1, -0.5, 0.15, -0.1].slice(0, nseg);
    const handed = tags.includes("foot") ? 1 : -1;
    /** @type {Vec3[]} */
    const pts = [root];
    /** @type {Vec3[]} every point of the path, `sub` to a bone */
    const fine = [root];
    /** @type {Vec3[]} the direction of each fine step */
    const fineDir = [];
    let d = dir;
    for (let k = 0; k < nseg; k++) {
      if (skeletal) d = V.rotate(dir, plane, handed * flex * zig[k]);
      else if (k > 0 && !tentacle) d = V.rotate(d, plane, bend);
      for (let j = 0; j < sub; j++) {
        const i = k * sub + j;
        const turn = (curlTotal * ((i + 0.5) * 2)) / fineN / fineN + tentBend / fineN;
        if (restDirs) {
          extra += turn;
          d = V.rotate(restDirs[k], plane, extra);
        } else if (turn) d = V.rotate(d, plane, turn);
        fineDir.push(d);
        fine.push(V.addScaled(fine[fine.length - 1], d, segLens[k] / sub));
      }
      pts.push(fine[fine.length - 1]);
    }
    // A foot lies forward of the shin (a hoof or a toe-walker's stands more upright); a hand hangs on the arm's line.
    const footAngle = tags.includes("foot") ? lerp(0.75, 1.3, g.pad) * (1 - 0.75 * Math.max(g.fuse, g.keratin > 0.6 ? 0.4 : 0)) : 0.25;
    let fanDir = tentacle ? d : skeletal ? V.rotate(d, plane, -footAngle) : V.rotate(d, plane, bend * 0.5);
    // A limb the player shaped by its joint balls lies on its shape: its joints where they were put (its bones stretch to
    // them, as Spore's did), a soft limb along a smooth path through them. A foot stays as its genes set it, level on the
    // ground; any other end turns with the last bone.
    let shaped = shapeJoints(anat, slot, side, nseg, root, S);
    // A chain's bones keep the plan's proportions along the player's path.
    if (shaped && chainPlan) shaped = resampleShares(smoothPath(shaped, 8), chainPlan.lengths);
    if (shaped) {
      const lastBefore = d;
      pts.splice(0, pts.length, ...shaped);
      fine.splice(0, fine.length, ...(sub > 1 ? smoothPath(shaped, sub) : shaped));
      fineDir.splice(0, fineDir.length);
      for (let i = 0; i + 1 < fine.length; i++) fineDir.push(V.normalize(V.sub(fine[i + 1], fine[i])));
      d = fineDir[fineDir.length - 1];
      for (let k = 0; k < nseg; k++) {
        segLens[k] = 0;
        for (let j = 0; j < sub; j++) segLens[k] += V.distance(fine[k * sub + j], fine[k * sub + j + 1]);
      }
      totalLen = segLens.reduce((a, b) => a + b, 0);
      frac.splice(1);
      for (let i = 0; i + 1 < fine.length; i++) frac.push(frac[i] + V.distance(fine[i], fine[i + 1]) / totalLen);
      if (!tags.includes("foot")) fanDir = turnLike(lastBefore, d, fanDir);
    }
    const fanOrigin = pts[nseg];
    /** @type {number[]} */
    const partBones = [];
    let flesh = 0;
    const radiusAt = (/** @type {number} */ s) => r0 * lerp(1, tipRatio, s);
    const radiusAtFine = (/** @type {number} */ i) => radiusAt(frac[i]);
    for (let k = 0; k < nseg; k++) {
      const bi = bones.length;
      partBones.push(bi);
      bones.push({
        name: `app${slot}${side > 0 ? "L" : side < 0 ? "R" : "M"}${k}`,
        parent: k === 0 ? parent : bi - 1,
        head: pts[k],
        tail: pts[k + 1],
        up: plane,
        radius: radiusAtFine(k * sub),
        tags: ["limb", ...tags],
        part: partIndex,
      });
      for (let j = 0; j < sub; j++) {
        const i = k * sub + j;
        const ra = radiusAtFine(i);
        const rb = radiusAtFine(i + 1);
        const stepHere = V.distance(fine[i], fine[i + 1]);
        const volume = coneVolume(stepHere, ra, rb);
        flesh += volume;
        // A fin's fleshy lobe wears the body's skin; a limb has its own pattern coordinates.
        // Pattern coordinates run on from the body's at the root (body lengths along the limb), so the skin's
        // pattern does not jump where the limb leaves the body.
        prim({ kind: "cone", a: fine[i], b: fine[i + 1], ra, rb, blend: i === 0 ? r0 * 0.9 : ra * 0.35, bone: bi, region: fleshy < 0.45 && !tentacle ? REGION.trunk : REGION.limb, u: [uRoot + (frac[i] * totalLen) / L, uRoot + (frac[i + 1] * totalLen) / L], up: plane, volume });
      }
      // A knee or an elbow bulges a little where two segments meet.
      if (skeletal && k > 0) {
        const rj = radiusAtFine(k * sub) * 1.14;
        prim({ kind: "ellipsoid", a: pts[k], r: [rj, rj, rj], blend: rj * 0.55, bone: bi - 1, region: REGION.limb, u: [uRoot + (frac[k * sub] * totalLen) / L, uRoot + (frac[k * sub] * totalLen) / L], volume: 0 });
      }
    }

    // The fan: fin rays, or digits, from the end of the limb. Fused digits make a cloven or a single hoof.
    const fuse = fleshy >= 0.45 ? g.fuse : 0;
    let rays = Math.max(1, Math.round(lerp(MIN_RAYS, 16, g.rays) * (1 - fleshy) + (1 + g.rays * 4) * fleshy));
    if (tentacle) rays = 1;
    else if (fuse >= 0.85) rays = 1;
    else if (fuse >= 0.4) rays = Math.min(rays, 2);
    const half = lerp(lerp(0.12, 1.15, g.spread), lerp(0.05, 0.75, g.spread), fleshy) * (fuse >= 0.4 ? lerp(1, 0.45, fuse) : 1);
    const fanLength = length * (1 - fanAt);
    const web = tentacle || g.webbing < 0.15 ? 0 : lerp(0.35, 1, smoothstep(0.15, 0.7, g.webbing));
    const fork = (0.5 - g.taper) * 1.3;
    const hand = tags.includes("grasper") && rays >= 4;
    /** @type {Ray[]} */
    const rayList = [];
    for (let i = 0; i < rays; i++) {
      const f = rays === 1 ? 0 : (i / (rays - 1)) * 2 - 1;
      // A hand's first digit is a thumb: set wide of the others, and short.
      const thumb = hand && i === 0;
      const rd = V.rotate(fanDir, plane, f * half * (thumb ? 1.45 : 1));
      // A foot's or hand's digits are longer than a fin's rays are, for their share of the limb.
      const rl = fanLength * Math.max(0.25, 1 + fork * (f * f - 0.35)) * (thumb ? 0.7 : 1) * lerp(1, 0.6, fuse) * lerp(1, 2.2, fleshy);
      rayList.push({ dir: rd, length: rl, web });
    }
    // Two fan bones along the middle ray carry the fin's or foot's flex.
    const midLen = fanLength * Math.max(0.25, 1 - fork * 0.35);
    const f0 = bones.length;
    const fanMid = V.addScaled(fanOrigin, fanDir, midLen * 0.5);
    const fanTip = V.addScaled(fanOrigin, fanDir, midLen);
    const fanTags = ["fan", ...tags];
    bones.push({ name: `app${slot}${side > 0 ? "L" : side < 0 ? "R" : "M"}f0`, parent: partBones[nseg - 1], head: fanOrigin, tail: fanMid, up: plane, radius: r0 * tipRatio, tags: fanTags, part: partIndex });
    bones.push({ name: `app${slot}${side > 0 ? "L" : side < 0 ? "R" : "M"}f1`, parent: f0, head: fanMid, tail: fanTip, up: plane, radius: r0 * tipRatio * 0.7, tags: fanTags, part: partIndex });
    partBones.push(f0, f0 + 1);

    let area = 0;
    let keratin = 0;
    let digitFlesh = 0;
    const fanR = r0 * tipRatio;
    if (tentacle) {
      // The tip tapers on to a point, or ends in a club when digits are "fused" past a threshold.
      const club = g.fuse >= 0.5 ? lerp(1.3, 2.6, (g.fuse - 0.5) * 2) : 1;
      const tipR = Math.max(club > 1 ? r0 * lerp(1.0, 1.6, (g.fuse - 0.5) * 2) : fanR * 0.4, 0.006 * S);
      const v1 = coneVolume(midLen * 0.5, fanR, tipR);
      const v2 = coneVolume(midLen * 0.5, tipR, club > 1 ? tipR * 0.7 : tipR * 0.3);
      flesh += v1 + v2;
      prim({ kind: "cone", a: fanOrigin, b: fanMid, ra: fanR, rb: tipR, blend: fanR * 0.35, bone: f0, region: REGION.limb, u: [uFan, uFan + midLen / (2 * L)], up: plane, volume: v1 });
      prim({ kind: "cone", a: fanMid, b: fanTip, ra: tipR, rb: club > 1 ? tipR * 0.7 : tipR * 0.3, blend: tipR * 0.5, bone: f0 + 1, region: REGION.limb, u: [uFan + midLen / (2 * L), uFan + midLen / L], up: plane, volume: v2 });
    } else if (fleshy >= 0.45) {
      // Fleshy digits, a pad under them and claws (or hooves) at their tips.
      const pincer = rays <= 2 && g.keratin >= 0.6 && fuse < 0.4;
      const dr = Math.max(fanR * lerp(1.05, 0.62, (rays - 1) / 4), 0.006 * S) * lerp(1, 1.7, fuse) * (pincer ? 1.25 : 1);
      if (g.pad >= 0.3) {
        const pr = fanR * lerp(0.9, 1.4, g.pad * (1 - 0.7 * fuse));
        const v = (4 / 3) * Math.PI * pr * pr * pr * 0.5;
        flesh += v;
        prim({ kind: "ellipsoid", a: V.addScaled(fanOrigin, fanDir, pr * 0.3), r: [pr, pr * 0.9, pr * 0.55], axes: [fanDir, V.normalize(V.cross(plane, fanDir)), plane], blend: pr * 0.5, bone: f0, region: REGION.limb, u: [uFan, uFan], volume: v });
      }
      for (const ray of rayList) {
        const end = V.addScaled(fanOrigin, ray.dir, ray.length);
        // The digit is laid on the skin (src/render/3d/part-kits/digits.js): thinner than the mesher's cells.
        const v = coneVolume(ray.length, dr, dr * 0.75);
        flesh += v;
        digitFlesh += v;
        rigid.push({ kind: "digit", part: partIndex, bone: f0 + 1, base: fanOrigin, dir: ray.dir, length: ray.length, radius: dr, grade: 0, region: REGION.limb, u: uFan });
        if (fuse >= 0.4) {
          // A hoof: a keratin cap over the digit's end, rounded in front and flat underneath.
          const hl = dr * 1.5;
          keratin += coneVolume(hl, dr * 1.05, dr * 0.85);
          rigid.push({ kind: "hoof", part: partIndex, bone: f0 + 1, base: V.addScaled(end, ray.dir, -hl * 0.55), dir: ray.dir, length: hl, radius: dr * 1.05, grade: 0, region: REGION.keratin });
        } else if (g.keratin >= 0.3) {
          const cl = dr * lerp(1.2, 3.6, g.keratin) * (pincer ? 1.9 : 1);
          keratin += coneVolume(cl, dr * 0.5, 0);
          rigid.push({ kind: "claw", part: partIndex, bone: f0 + 1, base: V.addScaled(end, ray.dir, -dr * 0.3), dir: clawDir(ray.dir, pincer), length: cl, radius: dr * (pincer ? 0.7 : 0.55), grade: 0, region: REGION.keratin });
        }
      }
    }
    if (web > 0) {
      for (let i = 0; i + 1 < rayList.length; i++) {
        const a = rayList[i];
        const b = rayList[i + 1];
        const angle = Math.acos(clamp(V.dot(a.dir, b.dir), -1, 1));
        area += 0.5 * a.length * web * b.length * web * Math.sin(angle);
      }
      if (rayList.length === 1) area += rayList[0].length * fanR * 2 * web;
      rigid.push({ kind: "membrane", part: partIndex, bone: f0, base: fanOrigin, dir: fanDir, length: midLen, radius: fanR, grade: 0, region: REGION.fin });
    }

    // Studs: suckers along a tentacle's inner side (the side it curls towards), armour knobs along a limb's outside.
    if (g.studs >= STUDS_FROM) {
      const count = 3 + Math.round(g.studs * 11);
      const turning = curlTotal + tentBend;
      for (let m = 0; m < count; m++) {
        const s = lerp(0.1, 0.94, (m + 0.5) / count);
        const idx = Math.min(fineN - 1, Math.floor(s * fineN));
        const frac = s * fineN - idx;
        const along = V.addScaled(fine[idx], fineDir[idx], V.distance(fine[idx], fine[idx + 1]) * frac);
        const toward = V.normalize(V.cross(plane, fineDir[idx]));
        const inward = turning < 0 ? V.scale(toward, -1) : toward;
        const rAt = radiusAt(s);
        const bone = partBones[Math.floor(idx / sub)];
        if (tentacle) {
          const sr = rAt * lerp(0.55, 0.88, g.studs);
          rigid.push({ kind: "sucker", part: partIndex, bone, base: V.addScaled(along, inward, rAt * 0.72), dir: inward, length: sr * 0.7, radius: sr, grade: 0, region: REGION.keratin });
        } else {
          const kr = rAt * lerp(0.35, 0.55, g.studs);
          keratin += coneVolume(kr * 1.4, kr, 0);
          rigid.push({ kind: "spike", part: partIndex, bone, base: V.addScaled(along, inward, -rAt * 0.75), dir: V.scale(inward, -1), length: kr * 1.4, radius: kr, grade: 0, region: REGION.keratin });
        }
      }
    }

    // A wing's patagium: skin from the arm back to the flank, behind the fingers' own web.
    /** @type {Vec3 | null} */
    let anchor = null;
    let anchorBone = parent;
    if (wing) {
      const au = clamp(g.at + (lerp(0.05, 0.3, g.membrane) * S) / L, 0, 0.96);
      anchor = surface(au, clamp(around - 0.1, 0.05, 0.95), side).p;
      anchorBone = segmentAt(au);
      const lastTip = V.addScaled(fanOrigin, rayList[rayList.length - 1].dir, rayList[rayList.length - 1].length);
      const tri = (/** @type {Vec3} */ a, /** @type {Vec3} */ b, /** @type {Vec3} */ c) => 0.5 * V.length(V.cross(V.sub(b, a), V.sub(c, a)));
      area += tri(anchor, root, fanOrigin) + tri(anchor, fanOrigin, lastTip);
    }
    volumes.flesh += flesh;
    volumes.keratin += keratin;
    volumes.membrane += area;
    parts.push({
      kind: "app",
      slot,
      side,
      at: g.at,
      around,
      genes: g,
      tags,
      bones: partBones,
      segment: parent,
      frame: { origin: base, normal: n, dir, chord, plane },
      ladder: "limb",
      rung,
      length,
      rootRadius: r0,
      joints: pts,
      shaped: !!shaped,
      chain: chainPlan && chainKey ? { plan: chainKey, scale: totalLen / chainSum, keys: planKeys(chainPlan, g) } : undefined,
      fanOrigin,
      rays: rayList,
      area,
      flesh,
      keratin,
      plate: 0,
      size: length,
      anchor,
      anchorBone,
      digitFlesh,
    });
  }

  // Eyes.
  for (let s = 0; s < SLOT_BLOCKS.eye.slots; s++) {
    if (!slotPresent(anat, "eye", s)) continue;
    const g = slotOnTrunk(readSlot(anat, "eye", s));
    const midline = onMidline(g.around);
    const grade = rungOf("eye", g.grade);
    for (const side of midline ? [0] : [1, -1]) {
      const around = midline ? (g.around < 0.5 ? 0 : 1) : g.around;
      const { p, n } = surface(g.at, around, side);
      const near = g.at < headLength * 1.2 ? Math.min(hRadii[1], hRadii[2]) : Math.min(halfWidth(g.at), halfHeight(g.at));
      // Big, expressive eyes (the look is playful clay, not anatomy): grade changes them less than size.
      // Its size: half to twice its default with the size gene, as Spore's parts scale (and as a mouth's does).
      const re = near * EYE_SIZE * mouthSize(g.size) * lerp(0.75, 1, grade / 3);
      const bone = segmentAt(g.at);
      // The way it looks: out of the skin and a little ahead, then as the player has turned it (`A.turn`).
      const turn = readTurn(anat, "eye", s);
      const eyeSeat = frameAlong(V.normalize(V.addScaled(n, [1, 0, 0], 0.35)), rotateDir([0, 0, 1], -bakedPitch(g.at)));
      const gazeFrame = turnFrame(eyeSeat, turn, side < 0);
      const look = gazeFrame.x;
      const partIndex = parts.length;
      const centreAt = V.addScaled(p, n, re * lerp(-0.5, 0.45, g.bulge));
      // A stalk carries the eye out of the head: flesh in the field, the eye at its tip.
      const stalkLen = grade > 0 && g.stalk >= STALK_FROM ? re * lerp(1.2, 6, g.stalk) : 0;
      const stalkDir = V.normalize(V.addScaled(n, [0, 0, 1], 0.5));
      const eyeAt = stalkLen ? V.addScaled(p, stalkDir, stalkLen + re * 0.35) : centreAt;
      if (grade === 0) {
        rigid.push({ kind: "eyespot", part: partIndex, bone, base: V.addScaled(p, n, -re * 0.05), dir: n, length: 0, radius: re, grade, region: REGION.eye });
      } else {
        if (stalkLen) {
          const a0 = V.addScaled(p, n, -re * 0.6);
          const v = coneVolume(V.distance(a0, eyeAt), re * 0.62, re * 0.5);
          volumes.flesh += v;
          prim({ kind: "cone", a: a0, b: V.addScaled(eyeAt, stalkDir, -re * 0.3), ra: re * 0.62, rb: re * 0.5, blend: re * 0.7, bone, region: REGION.head, u: [g.at, g.at], volume: v });
        } else {
          // The socket: a rim round the back of the eye, which stands out of it.
          prim({ kind: "ellipsoid", a: V.addScaled(centreAt, n, -re * 0.55), r: [re * 1.15, re * 1.15, re * 1.15], blend: re * 0.6, bone, region: REGION.head, u: [g.at, g.at], volume: 0 });
        }
        rigid.push({ kind: "eye", part: partIndex, bone, base: eyeAt, dir: look, length: 0, radius: re, grade, region: REGION.eye, ...(turn ? { up: gazeFrame.z } : {}), handles: kept("eye", s) });
      }
      // An eye the eye rigblock draws takes its shape handles: sight reads the shaped ball's size (docs/design/part-handles.md).
      const eyeRig = grade > 0 && rigblocks?.eye && (!rigblocks.genes || grade >= (rigblocks.eyeGrade ?? 0)) ? rigblocks.eye : null;
      const span = eyeRig ? shapedSpan(eyeRig, handleValues(eyeRig, kept("eye", s)), "eye") : { width: 1, height: 1 };
      parts.push({
        kind: "eye",
        slot: s,
        side,
        at: g.at,
        around,
        genes: g,
        tags: ["eye", ...placeTags(g.at, side)],
        bones: [bone],
        segment: bone,
        frame: { origin: p, normal: n, dir: look, chord: [-1, 0, 0], plane: V.normalize(V.cross(look, [0, 0, 1])) },
        ladder: "eye",
        rung: grade,
        length: 0,
        rootRadius: re,
        joints: [eyeAt],
        fanOrigin: eyeAt,
        rays: [],
        area: 0,
        flesh: 0,
        keratin: 0,
        plate: 0,
        size: re,
        sizeShare: mouthSize(g.size),
        span,
        seat: eyeSeat,
      });
    }
  }

  // Feelers: thin tubes of three bones.
  for (let s = 0; s < SLOT_BLOCKS.feeler.slots; s++) {
    if (!slotPresent(anat, "feeler", s)) continue;
    const g = slotOnTrunk(readSlot(anat, "feeler", s));
    const midline = onMidline(g.around);
    for (const side of midline ? [0] : [1, -1]) {
      const around = midline ? (g.around < 0.5 ? 0 : 1) : g.around;
      const { p, n } = surface(g.at, around, side);
      const length = S * lerp(0.04, 0.55, g.length);
      const radius = Math.max(R * lerp(0.025, 0.12, g.girth), 0.0025 * S);
      const droop = around > 0.5 ? -0.5 : 0.35;
      const partIndex = parts.length;
      /** @type {number[]} */
      const partBones = [];
      /** @type {Vec3[]} */
      const pts = [V.addScaled(p, n, -radius)];
      let d = V.normalize(V.addScaled(n, [1, 0, 0], 0.9));
      for (let k = 0; k < 3; k++) {
        d = V.normalize(V.add(d, [k === 0 ? 0 : -0.25, 0, droop * 0.35]));
        pts.push(V.addScaled(pts[k], d, length / 3));
        const bi = bones.length;
        partBones.push(bi);
        bones.push({ name: `feeler${s}${side > 0 ? "L" : side < 0 ? "R" : "M"}${k}`, parent: k === 0 ? segmentAt(g.at) : bi - 1, head: pts[k], tail: pts[k + 1], up: [0, 0, 1], radius: radius * lerp(1, 0.3, k / 3), tags: ["feeler", "soft"], part: partIndex });
      }
      const flesh = coneVolume(length, radius, radius * 0.25);
      volumes.flesh += flesh;
      prim({ kind: "ellipsoid", a: p, r: [radius * 1.8, radius * 1.8, radius * 1.8], blend: radius * 1.2, bone: partBones[0], region: REGION.limb, u: [g.at, g.at], volume: 0 });
      rigid.push({ kind: "feeler", part: partIndex, bone: partBones[0], base: pts[0], dir: d, length, radius, grade: g.sting >= 0.5 ? 1 : 0, region: REGION.limb });
      parts.push({
        kind: "feeler",
        slot: s,
        side,
        at: g.at,
        around,
        genes: g,
        tags: ["feeler", "soft", ...(g.sting >= 0.5 ? ["sting"] : []), ...placeTags(g.at, side)],
        bones: partBones,
        segment: segmentAt(g.at),
        frame: { origin: p, normal: n, dir: V.normalize(V.sub(pts[3], pts[0])), chord: [-1, 0, 0], plane: [0, 0, 1] },
        ladder: "feeler",
        rung: rungOf("feeler", g.sting),
        length,
        rootRadius: radius,
        joints: pts,
        fanOrigin: pts[3],
        rays: [],
        area: 0,
        flesh,
        keratin: 0,
        plate: 0,
        size: length,
      });
    }
  }

  // Details: crests, spike rows, plates and horns, one ladder of skin outgrowths.
  for (let s = 0; s < SLOT_BLOCKS.detail.slots; s++) {
    if (!slotPresent(anat, "detail", s)) continue;
    const genes = readSlot(anat, "detail", s);
    const g = slotOnTrunk(genes);
    const midline = onMidline(g.around);
    const rung = rungOf("dermal", g.kind);
    const kind = /** @type {const} */ (["crest", "spikes", "plates", "horn"])[rung];
    for (const side of midline ? [0] : [1, -1]) {
      const around = midline ? (g.around < 0.5 ? 0 : 1) : g.around;
      const partIndex = parts.length;
      // A run's length is in body scales.
      const half = (lerp(0.02, 0.32, g.span) * S) / L;
      const from = clamp(genes.at - half, 0, 1);
      const to = clamp(genes.at + half, 0, 1);
      const count = kind === "horn" ? (g.count >= 0.5 ? 2 : 1) : kind === "crest" ? Math.max(3, Math.round(lerp(4, 14, g.count))) : 1 + Math.round(g.count * 11);
      let keratin = 0;
      let plate = 0;
      let flesh = 0;
      let area = 0;
      let size = 0;
      /** @type {NonNullable<Part["run"]>} */
      const run = [];
      const { p: p0, n: n0 } = surface(g.at, around, side);
      /** @type {number[]} */
      const used = [];
      if (kind === "crest") {
        // A ridge of skin: a membrane on rays along the span.
        const height = R * lerp(0.25, 1.8, g.size) * lerp(0.6, 1.4, g.length);
        const ex = /** @type {Vec3} */ ([-1, 0, 0]);
        const start = surface(from, around, side);
        const end = surface(to, around, side);
        const runLen = Math.max(V.distance(start.p, end.p), 0.01 * S);
        area = 0.5 * runLen * height * 1.1;
        size = height;
        const bone = segmentAt(g.at);
        used.push(bone);
        rigid.push({ kind: "membrane", part: partIndex, bone, base: start.p, dir: ex, length: runLen, radius: height, grade: count, region: REGION.fin });
        // The skin points the crest stands on, from the spine, so it follows a bent or pitched body.
        const rays = Math.max(3, count);
        for (let i = 0; i < rays; i++) {
          const u = lerp(from, to, i / (rays - 1));
          const sk = surface(u, around, side);
          const k = segmentAt(u);
          const span = (spineU[Math.min(segments, k + 1)] ?? 1) - spineU[k] || 1;
          const frac = k + 1 >= segments ? 0 : (u - spineU[k]) / span;
          const other = frac < 0.5 ? Math.max(0, k - 1) : Math.min(segments - 1, k + 1);
          run.push({ p: sk.p, n: sk.n, bone: k, bone2: other, w: frac < 0.5 ? 0.5 - frac : frac - 0.5 });
        }
        flesh += area * 0.004;
      } else if (kind === "spikes" || kind === "plates") {
        for (let i = 0; i < count; i++) {
          const u = count === 1 ? g.at : lerp(from, to, i / (count - 1));
          const { p, n } = surface(u, around, side);
          const bone = segmentAt(u);
          used.push(bone);
          if (kind === "spikes") {
            const len = R * lerp(0.15, 1.3, g.length);
            const rad = len * lerp(0.1, 0.3, g.size);
            const dir = V.normalize(V.addScaled(n, [-1, 0, 0], g.sweep * 1.6));
            keratin += coneVolume(len, rad, 0);
            size = len;
            rigid.push({ kind: "spike", part: partIndex, bone, base: V.addScaled(p, n, -rad * 0.4), dir, length: len, radius: rad, grade: 0, region: REGION.keratin });
          } else {
            const w = R * lerp(0.18, 0.75, g.size);
            const th = R * lerp(0.05, 0.2, g.length);
            const tangent = V.normalize(V.reject([-1, 0, 0], n));
            const tilt = V.normalize(V.addScaled(n, tangent, (g.sweep - 0.5) * 0.8));
            const v = (4 / 3) * Math.PI * w * w * 0.85 * th;
            plate += v;
            size = w;
            prim({
              kind: "ellipsoid",
              a: V.addScaled(p, n, th * 0.2),
              r: [w, w * 0.85, th],
              axes: [V.normalize(V.reject(tangent, tilt)), V.normalize(V.cross(tilt, V.normalize(V.reject(tangent, tilt)))), tilt],
              blend: th * 0.6,
              bone,
              region: REGION.plate,
              u: [u, u],
              volume: v,
            });
          }
        }
      } else {
        // Horns: a tapering curve of round cones, leaning forward and curving back by sweep and curl (a ram's
        // coil), with tines off the beam at a high branch (antlers), two stacked at a high count.
        const len = R * lerp(0.35, 2.4, g.length) * 1.7;
        // A broad boss (span) widens the base.
        const rad = len * lerp(0.1, 0.32, g.size) * lerp(0.8, 1.4, g.span);
        const bone = segmentAt(g.at);
        used.push(bone);
        const PIECES = 6;
        const tines = g.branch >= BRANCH_FROM ? Math.round(lerp(1, 4, g.branch)) : 0;
        for (let h = 0; h < count; h++) {
          const at = V.addScaled(p0, [-1, 0, 0], h * rad * 2.4);
          const l = len * (h === 0 ? 1 : 0.6);
          let dirH = V.normalize(V.addScaled(n0, [1, 0, 0], 0.9 - g.sweep * 1.8));
          const axis = V.normalize(V.cross(dirH, [-1, 0, 0]), [0, 1, 0]);
          // Turning: the old two-bend curve, plus the curl, more towards the tip.
          const turnBase = Math.atan(g.sweep * 0.8 + 0.2);
          const turnCurl = g.curl * 2 * Math.PI * 0.75;
          const radiusH = (/** @type {number} */ t) => rad * (1 - 0.92 * t ** 0.85);
          let from = V.addScaled(at, n0, -rad * 0.5);
          for (let i = 0; i < PIECES; i++) {
            const t0 = i / PIECES;
            const t1 = (i + 1) / PIECES;
            const turn = (turnBase * (i > 0 ? 1 : 0.2)) / (PIECES - 1) + (turnCurl * (i + 0.5) * 2) / PIECES / PIECES;
            dirH = V.rotate(dirH, axis, turn);
            const to = V.addScaled(from, dirH, (l * (i === 0 ? 1.1 : 1)) / PIECES);
            const v = coneVolume(V.distance(from, to), radiusH(t0), radiusH(t1));
            keratin += v;
            prim({ kind: "cone", a: from, b: to, ra: radiusH(t0), rb: radiusH(t1), blend: i === 0 ? rad * 0.6 : radiusH(t0) * 0.3, bone, region: REGION.keratin, u: [g.at, g.at], up: [0, 1, 0], volume: v });
            // Tines leave the beam from the middle to the tip, pointing up and forward.
            for (let k = 0; k < tines; k++) {
              const tt = lerp(0.3, 0.8, tines === 1 ? 0.5 : k / (tines - 1));
              if (tt < t0 || tt >= t1) continue;
              const tineDir = V.normalize(V.addScaled(V.addScaled(dirH, n0, 0.5), [1, 0, 0], 0.7));
              const tl = l * lerp(0.5, 0.2, tt) * lerp(0.7, 1.1, g.branch);
              const r1 = radiusH(tt) * 0.6;
              const tv = coneVolume(tl, r1, r1 * 0.12);
              keratin += tv;
              prim({ kind: "cone", a: V.addScaled(from, dirH, 0), b: V.addScaled(from, tineDir, tl), ra: r1, rb: r1 * 0.12, blend: r1 * 0.5, bone, region: REGION.keratin, u: [g.at, g.at], up: [0, 1, 0], volume: tv });
            }
            from = to;
          }
        }
        size = len;
      }
      volumes.keratin += keratin;
      volumes.plate += plate;
      volumes.flesh += flesh;
      volumes.membrane += area;
      parts.push({
        kind: "detail",
        slot: s,
        side,
        at: g.at,
        around,
        genes: g,
        tags: [kind, ...(kind === "crest" ? ["fin", "soft"] : []), ...placeTags(g.at, side)],
        bones: used.length ? [...new Set(used)] : [segmentAt(g.at)],
        segment: segmentAt(g.at),
        frame: { origin: p0, normal: n0, dir: n0, chord: [-1, 0, 0], plane: V.perpendicular(n0, [0, 1, 0]) },
        ladder: "dermal",
        rung,
        length: kind === "crest" ? (to - from) * L : 0,
        rootRadius: 0,
        joints: [p0],
        fanOrigin: p0,
        rays: [],
        area,
        flesh,
        keratin,
        plate,
        size,
        run: run.length ? run : undefined,
      });
    }
  }

  /** @type {Mouth[]} */
  const mouths = [];
  // The face's mouth as a part, so the rig and stats can find it by its tag.
  if (face >= 0) {
  mouths.push(/** @type {Mouth} */ ({ kind: mouthKind, rung: jawRung, tip: mouthTip, joint: hingeAt, z: mouthZ, gape: gapeLength, width: mouthWidth, bone: jawBone, muzzle, pit, teeth: mouthTeeth, beak: mouthKind === "beak" ? beak : 0, hook: Hd("hook"), tipRadius: tipR, slot: face, frame: null, segment: 0, turn: faceTurn, handles: kept("mouth", face) }));
  parts.push({
    kind: "mouth",
    slot: face,
    side: 0,
    at: 0,
    around: 0.5,
    genes: readSlot(anat, "mouth", face),
    tags: ["mouth", "front", "midline", ...(mouthKind === "filter" ? ["filter"] : [])],
    bones: [jawBone],
    segment: 0,
    frame: { origin: mouthTip, normal: [1, 0, 0], dir: [1, 0, 0], chord: [-1, 0, 0], plane: [0, 0, 1] },
    seat: faceSeat,
    ladder: "jaw",
    rung: jawRung,
    length: gapeLength,
    rootRadius: mouthWidth,
    joints: [jointPoint, mouthTip],
    fanOrigin: mouthTip,
    rays: [],
    area: 0,
    flesh: 0,
    keratin: 0,
    plate: 0,
    size: mouthWidth,
  });
  }

  // Mouths the player seated: anywhere on the skin, each a part of its own on the spine bone under it.
  /** The body's own skin (trunk and head) as a field, for seating mouths on; built once, when first needed. @type {import("./field.js").Field | null} */
  let seatField = null;
  for (const s of mouthSlots(anat)) {
    if (s === face) continue;
    const m = seatMouth(readSlot(anat, "mouth", s), s);
    mouths.push(m.mouth);
    parts.push(m.part);
  }

  /**
   * A mouth seated where the player put it. Its seat is a ray from the spine's middle at `at`, round the body by
   * `around` (a mouth is one part, never a pair, so its `around` goes all the way round: 0 the back, 0.25 the left flank,
   * 0.5 the belly, 0.75 the right), leaned by `lean` towards the nose (above 0.5) or the tail, out to where it meets the
   * body's own skin: so a mouth goes anywhere, the front of the face included (a full lean at the nose). It faces out
   * along that ray, turned about it by `spin`, and is sized by `size` against the head. Its muzzle is the face mouth's
   * shape for the same genes, laid in its own frame with its back a little inside the skin.
   * @param {Record<string, number>} g0 the slot's genes
   * @param {number} slot
   * @returns {{ mouth: Mouth, part: Part }}
   */
  function seatMouth(g0, slot) {
    return seatMouthAt(g0, slot);
  }

  /**
   * Where a seated mouth's ray meets the body's own skin (trunk and head, never a part), the ray's direction, and the
   * skin's outward normal there, which the mouth faces along (a part sits on the skin square to it, as Spore's do).
   * @param {Record<string, number>} g the slot's genes, `at` along the trunk
   * @returns {{ p: Vec3, x: Vec3, n: Vec3 }}
   */
  function mouthSeat(g) {
    const th = g.around * 2 * Math.PI;
    const phi = (g.lean - 0.5) * Math.PI * 0.9;
    let x = /** @type {Vec3} */ (V.normalize([Math.sin(phi), Math.cos(phi) * Math.sin(th), Math.cos(phi) * Math.cos(th)]));
    let c = seatCentre(g.at);
    // The skin is found as it will be drawn: the head tilted onto the neck (`bakeNeck`). A seat on the head is laid in
    // the head's own frame (it tilts with it), so its ray is tilted out and what it finds tilted back.
    const tilt = Math.abs(neckPitch) < 1e-4 ? 0 : neckPitch;
    const onHead = tilt !== 0 && segmentAt(g.at) === 0;
    if (onHead) {
      c = rotatePoint(c, tilt, joints[1]);
      x = rotateDir(x, tilt);
    }
    if (!seatField) {
      const span = Math.max(L, S);
      const head = new Set([0, jawBone]);
      /** The body's own flesh (never a part's), with the head's tilted onto the neck. @type {Prim[]} */
      const skin = prims
        .filter((q) => q.op !== "sub" && (bones[q.bone]?.part ?? -1) < 0)
        .map((q) =>
          tilt === 0 || !head.has(q.bone)
            ? q
            : { ...q, a: rotatePoint(q.a, tilt, joints[1]), b: rotatePoint(q.b, tilt, joints[1]), up: rotateDir(q.up, tilt), axes: /** @type {[Vec3, Vec3, Vec3]} */ (q.axes.map((d) => rotateDir(d, tilt))) },
        );
      seatField = compileField({ length: L, prims: skin, bounds: { min: [-span, -span, -span], max: [span, span, span] } });
    }
    // Out from the middle until outside the skin, then halve the step back onto it.
    const step = 0.004 * S;
    let t = 0;
    while (t < 2 * S && evalField(seatField, c[0] + x[0] * t, c[1] + x[1] * t, c[2] + x[2] * t) < 0) t += step;
    let lo = Math.max(0, t - step);
    let hi = t;
    for (let k = 0; k < 20; k++) {
      const mid = (lo + hi) / 2;
      if (evalField(seatField, c[0] + x[0] * mid, c[1] + x[1] * mid, c[2] + x[2] * mid) < 0) lo = mid;
      else hi = mid;
    }
    const p = V.addScaled(c, x, (lo + hi) / 2);
    const n = skinNormal(p, x);
    if (!onHead) return { p, x, n };
    return { p: rotatePoint(p, -tilt, joints[1]), x: rotateDir(x, -tilt), n: rotateDir(n, -tilt) };
  }

  /**
   * Where a seat's ray starts: on the straight line between the spine's joints at `u`, which the editor reads back
   * (`spinePoint`, `mouthSeatAt` in placement.js), so a part dropped on the skin is seated where it was dropped. (The
   * chain's curve between two joints would put the ray's start, and so the seat, off from where the editor measured it.)
   * @param {number} u
   * @returns {Vec3}
   */
  function seatCentre(u) {
    const k = segmentAt(u);
    const t = clamp((u - spineU[k]) / ((spineU[k + 1] - spineU[k]) || 1), 0, 1);
    return /** @type {Vec3} */ (V.lerp3(joints[k], joints[k + 1], t));
  }

  /**
   * The body's own skin's outward normal at a point on it (the seat field's gradient), else `fallback`.
   * @param {Vec3} p
   * @param {Vec3} fallback
   * @returns {Vec3}
   */
  function skinNormal(p, fallback) {
    const f = /** @type {import("./field.js").Field} */ (seatField);
    const e = 0.002 * S;
    const gx = evalField(f, p[0] + e, p[1], p[2]) - evalField(f, p[0] - e, p[1], p[2]);
    const gy = evalField(f, p[0], p[1] + e, p[2]) - evalField(f, p[0], p[1] - e, p[2]);
    const gz = evalField(f, p[0], p[1], p[2] + e) - evalField(f, p[0], p[1], p[2] - e);
    const l = Math.hypot(gx, gy, gz);
    return l > 1e-12 ? [gx / l, gy / l, gz / l] : fallback;
  }

  /**
   * @param {Record<string, number>} g0
   * @param {number} slot
   * @returns {{ mouth: Mouth, part: Part }}
   */
  function seatMouthAt(g0, slot) {
    const g = slotOnTrunk(g0);
    const { p, n } = mouthSeat(g);
    // It faces out along the skin's normal where it sits, not along the ray that found the place (from the spine's
    // middle, which on a rounded or curled body leans a part off its skin and leaves its back standing off it).
    const x0 = n;
    // Its up: the body's up off the axis, else the nose's way; then turned about the axis by `spin`.
    let up0 = V.reject([0, 0, 1], x0);
    if (V.length(up0) < 1e-3) up0 = V.reject([1, 0, 0], x0);
    up0 = V.normalize(up0);
    const psi = (g.spin - 0.5) * 2 * Math.PI;
    const side0 = V.cross(up0, x0);
    const z0 = V.normalize(V.add(V.scale(up0, Math.cos(psi)), V.scale(side0, Math.sin(psi))));
    // Then as the player has turned it about its place (`A.turn`).
    const seat = { x: x0, y: V.cross(z0, x0), z: z0 };
    const { x, y, z } = turnFrame(seat, readTurn(anat, "mouth", slot));
    /** A point of the mouth's frame in the body's. @param {Vec3} q */
    const at = (q) => V.add(p, V.add(V.scale(x, q[0]), V.add(V.scale(y, q[1]), V.scale(z, q[2]))));
    const k = mouthSize(g.size);
    const rung = rungOf("jaw", g.jaw);
    const kind = rung === 0 ? (g.filter >= 0.5 ? "filter" : "sucker") : rung === 2 ? (g.beak >= 0.5 ? "beak" : g.teeth >= 0.15 ? "teeth" : "jaw") : g.filter >= 0.6 ? "filter" : "jaw";
    if (rigblocks?.genes && kind === "teeth") rigblocks.mouth = "carnivore_jaw";
    // Its shape is the player's (its handles); its genes give its kind and muscle.
    const ma = mouthAmounts(kept("mouth", slot));
    const r0 = Math.min(hRadii[1], hRadii[2]) * k;
    const tR = r0 * lerp(0.6, 0.22, ma.snout);
    const gapeLen = (rung === 0 && kind === "sucker" ? 0.15 : lerp(0.3, 1.25, ma.gape) * jawSnout(ma.snout)) * hRadii[0] * k;
    const width = Math.min(hRadii[1] * k, lerp(0.45, 1.05, ma.gape) * hRadii[1] * k);
    let w = Math.min(width * 0.95, hRadii[1] * k * 0.82);
    let h = Math.min(w * lerp(0.55, 0.85, ma.gape), hRadii[2] * k * 0.6);
    let rx = clamp(Math.max(0.5 * gapeLen, 0.55 * w), 0.45 * w, 0.9 * w);
    if (kind === "beak") {
      w = hRadii[1] * k * lerp(0.34, 0.85, ma.gape);
      h = hRadii[2] * k * lerp(0.75, 0.3, ma.gape);
      rx = hRadii[0] * k * lerp(1.1, 3.4, ma.snout);
    } else if (kind === "filter") {
      w *= 1.25;
      h *= 1.15;
      rx *= 0.9;
    } else if (kind === "teeth") {
      rx *= 1.3;
      h *= 1.1;
    } else rx *= 1.1;
    const bone = segmentAt(g.at);
    const jaw = bones.length;
    const cx = kind === "beak" ? 0.1 * rx : -0.45 * rx;
    const hinge = /** @type {Vec3} */ ([cx - 0.55 * rx, 0, 0]);
    const tipL = /** @type {Vec3} */ ([cx + rx, 0, 0]);
    bones.push({ name: `jaw${slot}`, parent: bone, head: at(hinge), tail: at(tipL), up: z, radius: tR, tags: ["jaw", "mouth"], part: -1 });
    /** @type {Mouth["muzzle"]} */
    let muzzle = null;
    /** @type {Mouth["pit"]} */
    let pit = null;
    /** @type {{ count: number, length: number } | null} */
    let teethOut = null;
    if (kind === "sucker") {
      const pr = tR * lerp(0.45, 0.85, ma.gape);
      // Its oral disc is flesh of its own (every part costs: pillar 2).
      const dv = (4 / 3) * Math.PI * tR * 0.55 * (tR * 1.05) ** 2;
      volumes.head += dv;
      prim({ kind: "ellipsoid", a: at([tR * 0.25, 0, 0]), r: [tR * 0.55, tR * 1.05, tR * 1.05], axes: [x, y, z], blend: tR * 0.35, bone, region: REGION.head, u: [g.at, g.at], volume: dv });
      pit = { a: [-0.1 * pr, 0, 0], radius: pr };
    } else {
      muzzle = { c: [cx, 0, 0], rx, w, hu: h * 0.85, hl: h * 0.95, hinge };
      const jawVolume = (4 / 3) * Math.PI * rx * w * h * 0.5;
      volumes.head += jawVolume * lerp(0.6, 1.4, g.jawMuscle);
      if (kind === "beak") volumes.keratin += 2 * coneVolume(rx * 2, w * 0.5, w * 0.08) * lerp(0.6, 1.2, g.beak);
      if (kind === "teeth" || (kind === "jaw" && g.teeth >= 0.3)) {
        const count = Math.round(lerp(2, 7, ma.teeth));
        const tl = (kind === "teeth" ? lerp(0.3, 0.8, ma.teeth) : lerp(0.12, 0.34, ma.teeth)) * h;
        volumes.keratin += 4 * count * coneVolume(tl, tl * 0.32, 0) * 0.5;
        teethOut = { count, length: tl };
      }
    }
    const tip = at(tipL);
    const joint = at(hinge);
    /** @type {Mouth} */
    const mouth = { kind, rung, tip, joint, z: tip[2], gape: gapeLen, width, bone: jaw, muzzle, pit, teeth: teethOut, beak: kind === "beak" ? g.beak : 0, hook: g.hook, tipRadius: tR, slot, frame: { o: p, x, y, z, n: x0 }, segment: bone, handles: kept("mouth", slot) };
    /** @type {Part} */
    const part = {
      kind: "mouth",
      slot,
      side: 0,
      at: g.at,
      around: g.around,
      genes: g0,
      tags: ["mouth", ...placeTags(g.at, 0), ...(kind === "filter" ? ["filter"] : [])],
      bones: [jaw],
      segment: bone,
      frame: { origin: tip, normal: n, dir: x, chord: V.scale(x, -1), plane: z },
      seat,
      ladder: "jaw",
      rung,
      length: gapeLen,
      rootRadius: width,
      joints: [joint, tip],
      fanOrigin: tip,
      rays: [],
      area: 0,
      flesh: 0,
      keratin: 0,
      plate: 0,
      size: width,
    };
    return { mouth, part };
  }

  // Posture: the body, built lying along x, is pitched about its hips (its pitch and its head's tilt are the chain's, above).
  const pose = { pitch: Math.abs(pitch) < 1e-4 ? 0 : pitch, pivot: /** @type {Vec3} */ (centre(0.7)), neck: { pitch: Math.abs(neckPitch) < 1e-4 ? 0 : neckPitch, pivot: /** @type {Vec3} */ (joints[1]) } };
  const spineOut = { joints, u: spineU, radii: spineU.map(halfWidth), depths: spineU.map(halfHeight), bones: spineBones, headLength };
  const headOut = { centre: hc, radii: hRadii, bone: 0 };
  // The muzzle and the pit stay in the body's frame (the mouth kit builds them lying down and pitches what it draws).
  // A body with no mouth (the blank trunk) has none drawn or counted; the rig and the stats still read a place for one: a closed,
  // hidden stub on the head's bone at the snout's tip.
  const mouthOut = mouths[0] ?? /** @type {Mouth} */ ({ kind: "teeth", rung: jawRung, tip: mouthTip, joint: hingeAt, z: mouthZ, gape: 0, width: 0, bone: 0, muzzle: null, pit: null, teeth: null, beak: 0, hook: 0, tipRadius: 0, slot: -1, frame: null, segment: 0 });
  // The head's own tilt about the neck, then the body's pitch.
  const headBones = new Set(face >= 0 ? [0, jawBone] : [0]);
  for (const part of parts) if (part.segment === 0) for (const b of part.bones) headBones.add(b);
  bakeNeck({ bones, prims, parts, rigid, spine: spineOut, head: headOut, mouth: mouthOut, mouths }, pose.neck, headBones);
  bakePose({ bones, prims, parts, rigid, spine: spineOut, head: headOut, mouth: mouthOut, mouths }, pose);

  // Bounds of everything that is drawn.
  /** @type {Vec3} */
  const min = [Infinity, Infinity, Infinity];
  /** @type {Vec3} */
  const max = [-Infinity, -Infinity, -Infinity];
  const grow = (/** @type {Vec3} */ p, /** @type {number} */ r) => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i] - r);
      max[i] = Math.max(max[i], p[i] + r);
    }
  };
  for (const p of prims) {
    if (p.op === "sub") continue;
    if (p.kind === "ellipsoid") {
      const r = Math.max(p.r[0], p.r[1], p.r[2]);
      grow(p.a, r + p.blend * 0.25);
    } else if (p.kind === "tube") {
      grow(p.a, Math.max(p.ea[0], p.ea[1]) + p.blend * 0.25);
      grow(p.b, Math.max(p.eb[0], p.eb[1]) + p.blend * 0.25);
    } else {
      grow(p.a, p.ra + p.blend * 0.25);
      grow(p.b, p.rb + p.blend * 0.25);
    }
  }
  for (const part of parts) for (const r of part.rays) grow(V.addScaled(part.fanOrigin, r.dir, r.length), 0);
  for (const r of rigid) if (r.kind !== "membrane") grow(V.addScaled(r.base, r.dir, r.length), r.radius);

  // A part carries its genes as they are written, in the body's coordinate; its `at` is where it sits on the trunk.
  for (const part of parts) if (part.kind !== "mouth") part.genes = readSlot(anat, part.kind, part.slot);

  /** @type {Record<string, number>} */
  // Blend groups: each part's flesh blends only with itself and the body (the bone it is built on says which part).
  for (const p of prims) {
    const part = bones[p.bone]?.part ?? -1;
    p.group = part >= 0 ? part + 1 : 0;
  }
  const paint = {};
  for (const k of PAINT_GENES) paint[k] = anat[A.paint[k]];
  for (const k of LOOK_GENES) paint[k] = anat[A.look[k]];

  return {
    genes: new Float32Array(anat),
    length: L,
    scale: S,
    vertebrae: {
      count: chain.count,
      u: curve.points.map((_, i) => i / (chain.count - 1)),
      // The chain as laid, moved as the body was by standing it up about its hips (a turn there and back, so a shift).
      points: curve.points.map((q) => {
        const turned = rotatePoint(pose.pivot, pose.pitch, [0, 0, 0]);
        return /** @type {Vec3} */ ([q[0] + pose.pivot[0] - turned[0], 0, q[1] + pose.pivot[2] - turned[2]]);
      }),
    },
    radius: R,
    spine: spineOut,
    head: headOut,
    mouth: mouthOut,
    mouths,
    bones,
    prims,
    parts,
    rigid,
    paint,
    pose,
    bounds: { min, max },
    volumes,
    rigblocks,
  };
}

/**
 * A claw's direction: along its digit, hooked a little down (a pincer's hardly at all), but never steeper
 * than a shallow slope, so a foot standing on its toe pads is not propped up on its claws.
 * @param {Vec3} dir the digit's direction
 * @param {boolean} pincer
 * @returns {Vec3}
 */
function clawDir(dir, pincer) {
  const d = V.normalize(V.addScaled(dir, [0, 0, -1], pincer ? 0.05 : 0.12));
  const flat = Math.hypot(d[0], d[1]);
  const slope = -0.35;
  if (d[2] >= slope * flat || flat < 1e-6) return d;
  return V.normalize([d[0], d[1], slope * flat]);
}

/**
 * A shaped limb's joints in the body's frame, from its root: the shape's points (the left side's, mirrored for the
 * right), resampled along a smooth path through them when the limb has another number of segments. Null when the limb
 * is unshaped.
 * @param {ArrayLike<number>} anat
 * @param {number} slot
 * @param {number} side
 * @param {number} nseg
 * @param {Vec3} root
 * @param {number} L the body's scale (`Anatomy.scale`), the unit a shape is kept in
 * @returns {Vec3[] | null}
 */
function shapeJoints(anat, slot, side, nseg, root, L) {
  const shape = readShape(anat, slot);
  if (!shape) return null;
  const mirror = side < 0 ? -1 : 1;
  /** @type {Vec3[]} */
  const path = [root, ...shape.map((p) => /** @type {Vec3} */ ([root[0] + p[0] * L, root[1] + p[1] * L * mirror, root[2] + p[2] * L]))];
  // A limb whose segment count is not its shape's (a soft limb shaped by two balls, or a leg that gained a joint since)
  // is laid along a smooth path through the shape's points.
  return path.length === nseg + 1 ? path : resamplePath(smoothPath(path, 8), nseg);
}

/**
 * A polyline resampled into pieces whose lengths are in the proportions of `shares`, over the whole of its length.
 * @param {Vec3[]} path
 * @param {number[]} shares
 * @returns {Vec3[]}
 */
function resampleShares(path, shares) {
  const cum = [0];
  for (let i = 0; i + 1 < path.length; i++) cum.push(cum[i] + V.distance(path[i], path[i + 1]));
  const total = cum[cum.length - 1] || 1;
  const sum = shares.reduce((a, b) => a + b, 0);
  /** @type {Vec3[]} */
  const out = [path[0]];
  let at = 0;
  let j = 0;
  for (const sh of shares) {
    at += (sh / sum) * total;
    while (j + 2 < cum.length && cum[j + 1] < at) j++;
    const t = cum[j + 1] > cum[j] ? Math.min(1, Math.max(0, (at - cum[j]) / (cum[j + 1] - cum[j]))) : 0;
    out.push(V.lerp3(path[j], path[j + 1], t));
  }
  return out;
}

/**
 * A polyline resampled into n pieces of equal length along it.
 * @param {Vec3[]} path
 * @param {number} n
 * @returns {Vec3[]}
 */
function resamplePath(path, n) {
  const cum = [0];
  for (let i = 0; i + 1 < path.length; i++) cum.push(cum[i] + V.distance(path[i], path[i + 1]));
  const total = cum[cum.length - 1] || 1;
  /** @type {Vec3[]} */
  const out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = (k / n) * total;
    while (j + 2 < cum.length && cum[j + 1] < s) j++;
    const t = cum[j + 1] > cum[j] ? Math.min(1, Math.max(0, (s - cum[j]) / (cum[j + 1] - cum[j]))) : 0;
    out.push(V.lerp3(path[j], path[j + 1], t));
  }
  return out;
}

/**
 * A smooth path through points (a uniform Catmull-Rom spline), `sub` steps between each two, the points included.
 * @param {Vec3[]} pts
 * @param {number} sub
 * @returns {Vec3[]}
 */
function smoothPath(pts, sub) {
  /** @type {Vec3[]} */
  const out = [pts[0]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 1; j <= sub; j++) {
      const t = j / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push(/** @type {Vec3} */ ([0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3))));
    }
  }
  return out;
}

/**
 * A direction turned by the turn that takes one direction to another.
 * @param {Vec3} from unit
 * @param {Vec3} to unit
 * @param {Vec3} v
 * @returns {Vec3}
 */
function turnLike(from, to, v) {
  const axis = V.cross(from, to);
  const s = V.length(axis);
  if (s < 1e-9) return v;
  return V.rotate(v, V.scale(axis, 1 / s), Math.atan2(s, V.dot(from, to)));
}
