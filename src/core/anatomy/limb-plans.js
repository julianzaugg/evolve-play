// @ts-check
// Limb plans: the shape authority for authored limbs and their ends (docs/design/rigblocks.md, "Proportions").
// A plan says how a family's skeleton is laid out at unit size: its segments' shares and rest angles, its sockets, its
// collar and joint radii, the girdle it implies, its contact points, how its shape keys move it, and its scale range.
// The anatomy lays its bones along the plan, the Blender build models the part to it (`tools/export-plans.js` writes
// it as JSON for Blender), and the loader only scales a part uniformly, so the body takes its proportions from the part.
// Plain data and pure functions: no glb is ever read here, so `src/core/` stays deterministic and free of assets.

/** @typedef {import("./vec3.js").Vec3} Vec3 */

/**
 * A limb (leg, arm): a serial chain from its root socket (the hip or shoulder) to its end socket (where a foot or hand
 * sits). Modelled as a left limb hanging down at rest, bending in its own x-z plane (x forward, z up).
 * @typedef {object} LimbPlan
 * @property {"limb"} kind
 * @property {string} label
 * @property {string[]} tags capability tags the part carries (`foot`, `grasper`)
 * @property {string} end the end socket's kind (`foot`, `hand`)
 * @property {number[]} shares each segment's share of the limb's length (they sum to 1)
 * @property {number[]} lean each segment's angle from straight down, radians, positive leaning forward (+x)
 * @property {number[]} radii the flesh radius at the root, at each inner joint and at the end socket (shares of length)
 * @property {{ radius: number, inset: number }} collar the root ring (radius as a share of length; inset as a share of it)
 * @property {number[]} [slimRadii] joint radii at girth 0 (the `heavy` key then runs both ways about the plan's own)
 * @property {{ kind: "hip" | "shoulder", width: number, depth: number, height: number }} girdle shares of length
 * @property {{ min: number, default: number, max: number, long?: number }} scale the limb's length as a share of the body's
 *   length; `long`, if given, is how far the last of the length gene's range (past `LONG_FROM`) runs on beyond `max`
 * @property {Record<string, string>} genes which slot gene drives each shape key (function only)
 * @property {Record<string, { shares?: number[], lean?: number[], radii?: number[] }>} keys each shape key's values at 1
 *   (linear from the base at 0); a key that changes neither shares nor lean nor radii (a muscle key) is not listed
 * @property {LimbStyle} [style] the flesh the body's skin grows over the limb's bones (a skinned limb style); without it the
 *   limb's flesh is a plain cone per segment
 */

/**
 * A limb style: the limb's flesh as data the implicit skin is generated from, as Spore's limb types were (one skin over
 * the torso and limbs; only the ends and the head's parts are rigblocks). The flesh is a run of rings along the limb's
 * joint chain: the anatomy joins each ring to the next with an elliptical tube, owned by the bone it lies on, so the
 * skin's weights follow the bones. Rings sit at arc shares of the limb's length (0 the root socket, 1 the end socket;
 * beyond either end, along the end bone) or at a joint plus a share (`[joint, d]`, so a kneecap stays on the knee when a
 * key moves it). Shares of the limb's length throughout.
 * @typedef {object} LimbStyle
 * @property {[number | [number, number], number, number, number][]} rings each ring's place, its lateral half-width,
 *   its half-depth in the bend plane, and how far its centre sits forward of the joint chain (+ forward)
 * @property {number} fillet the blend radius where the limb meets the trunk, a share of the collar's radius (a joint,
 *   never a melt: small against the old 0.9 of the limb's thickness)
 * @property {number} exit the arc share up to which a ring's tube may blend with the trunk (the rings that meet it); the
 *   rest join one another with a hard union, so the limb has no rings of blend bulge along it
 */

/**
 * An end part (foot, hand): digits and pads on a root socket. Unit size is the part's length from its socket to the
 * tip of its longest digit along the ground. Modelled flat on the ground for a foot, with the socket above it.
 * @typedef {object} EndPlan
 * @property {"end"} kind
 * @property {string} label
 * @property {string[]} tags
 * @property {"foot" | "hand"} socket which limb end it fits
 * @property {number} socketHeight how far above the sole the socket sits (share of length)
 * @property {number} socketRadius the collar's radius at the socket (share of length); the limb's end radius matches it
 * @property {{ name: string, at: Vec3 }[]} contacts named sole points in the part's frame (share of length)
 * @property {{ count: number, segments: number, spread: number, shares: number[], restCurl: number[] }} digits the
 *   forward digits: how many, bones each, their fan (radians, total), each bone's share of the digit, and rest curl
 * @property {{ min: number, default: number, max: number }} scale the part's length as a share of its limb's length
 * @property {Record<string, string>} genes which slot gene drives each shape key (function only)
 * @property {Vec3} palm where the palm (metatarsus or metacarpus) ends and the digits fan out: the anatomy's first fan bone
 *   runs from the socket to here
 * @property {Vec3} tip the middle digit's tip: the anatomy's second fan bone runs from the palm's end to here
 * @property {number} [inner] how far in towards the body the part reaches from its socket (a hand's thumb), share of
 *   length: a pair stands this far apart (without it, as far as its contacts reach)
 * @property {number} [restOpen] how far a hinged digit modelled closed (a pincer's dactyl) is opened about its hinge for
 *   the part's rest, radians, so its `grip` port closes it
 * @property {{ segments: number, length: number }} [back] a digit pointing backwards (a bird's hallux): its bones and its
 *   length as a share of the part's
 */

/**
 * A chain (a tentacle, later a tail or an antenna): a whole soft limb as one rigblock, `chain.0` .. `chain.n-1`, from its
 * root socket outward. The anatomy lays its bones along the player's path with exactly these lengths in proportion, so the
 * part is fitted with one uniform scale and bends along the path without a tear.
 * @typedef {object} ChainPlan
 * @property {"chain"} kind
 * @property {string} label
 * @property {string[]} tags
 * @property {number[]} lengths each bone's length at unit size (the glb's, in its own units)
 * @property {Vec3[]} [rest] each bone's direction at rest, in the part's frame (x out from the root, y the axis it bends
 *   about, the underside -z): the shape the part is drawn in at its preset's genes. The glb is skinned straight, and the
 *   anatomy lays the chain along these, so the part's own curve is a pose and nothing is unrolled from a curled bind. A
 *   chain that walks (tagged a foot) is laid by its genes alone, standing on its tip.
 * @property {{ curl: number, bend: number }} [restGenes] the curl and bend genes `rest` stands for: the anatomy adds only
 *   the genes' difference from these
 * @property {{ radius: number, inset: number }} collar the root ring
 * @property {{ min: number, default: number, max: number }} scale the part's unit as a share of the limb's length
 * @property {Record<string, string>} genes which slot gene drives each shape key (function only)
 */

/** @typedef {LimbPlan | EndPlan | ChainPlan} Plan */

/**
 * The plans, by family key. The first reference quadruped's are `quadLeg` and `paw` (decided 2026-11-13: legs and feet
 * are separate rigblocks); more families are added as their parts are modelled and signed off.
 * @type {Readonly<Record<string, Plan>>}
 */
export const PLANS = Object.freeze({
  // A clay mammal's leg, digitigrade as a dog's or a cat's: a heavy thigh angled forward, then one straight stretch back
  // and down (the shin and a long metatarsus in line, the hock a point on it, not a bend) to the ball of the foot, where the
  // paw sits: a leg has the hip, one knee and the foot, as the player's three balls show (the user, 2026-11-24). Front and hind legs use the same plan.
  quadLeg: Object.freeze(/** @type {LimbPlan} */ ({
    kind: "limb",
    label: "Mammal leg",
    tags: ["foot"],
    end: "foot",
    shares: [0.4, 0.36, 0.24],
    lean: [0.42, -0.215, -0.215],
    radii: [0.16, 0.1, 0.07, 0.075],
    collar: { radius: 0.17, inset: 0.35 },
    // A small hip mass: the leg meets the body at a narrow root, as Spore's do, not through a haunch as wide as the thigh.
    girdle: { kind: "hip", width: 0.3, depth: 0.28, height: 0.24 },
    genes: { long: "length", heavy: "girth" },
    // The radii at girth 0 (a slim leg); the plan's own are at `GIRTH_BASE`, the heavy key's at 1 (limbShape).
    slimRadii: [0.09, 0.058, 0.042, 0.048],
    scale: { min: 0.25, default: 0.45, max: 0.75 },
    keys: {
      // A runner's leg: a longer metatarsus, more upright.
      long: { shares: [0.36, 0.34, 0.3], lean: [0.36, -0.18, -0.18] },
      // A heavy leg: thicker everywhere, the thigh most.
      heavy: { radii: [0.26, 0.17, 0.115, 0.105] },
    },
    // The signed-off quad_leg glb's profile (archive/blender-parts/parts/quad_leg.py), now the skin's: a haunch deep
    // from front to back, a kneecap forward of the knee and a calf behind the shin, a heel point at the hock, a slim
    // metatarsus and a cuff that takes the paw. Joint 1 is the knee, joint 2 the hock. The cuff flares to the end radius, so the
    // end part's collar (as wide as the end radius, cut flat at the socket) has no rim: the skin runs into it.
    style: {
      rings: [
        [-0.07, 0.045, 0.055, -0.01],
        [-0.045, 0.06, 0.07, -0.01],
        [-0.015, 0.076, 0.09, -0.015],
        [0.06, 0.092, 0.12, -0.03],
        [0.16, 0.1, 0.14, -0.04],
        [0.27, 0.095, 0.13, -0.025],
        [[1, -0.05], 0.08, 0.105, 0],
        [[1, 0], 0.072, 0.095, 0.014],
        [[1, 0.05], 0.068, 0.088, 0],
        [[1, 0.12], 0.066, 0.095, -0.022],
        [[1, 0.2], 0.058, 0.08, -0.016],
        [[2, -0.05], 0.046, 0.054, -0.004],
        [[2, 0], 0.05, 0.066, -0.022],
        [[2, 0.045], 0.043, 0.05, 0],
        [0.9, 0.043, 0.047, 0.004],
        [0.94, 0.05, 0.054, 0.004],
        [0.97, 0.062, 0.065, 0.002],
        [1.0, 0.079, 0.079, 0],
        [1.02, 0.079, 0.079, 0],
      ],
      fillet: 0.12,
      exit: 0.1,
    },
  })),
  // An ape's arm (2026-12-14, from `claude_references/generated/various_241126/ape_arm_*.jpg`): a big round shoulder, a
  // moderate upper arm leaning a little back, the elbow a point behind, and a massive forearm leaning forward that tapers
  // to a wrist cuff for the hand. Two bones (the shoulder, the elbow and the wrist, as the player's three balls show); the
  // fist in the sheet is the hand's, a rigblock. Joint 1 is the elbow.
  apeArm: Object.freeze(/** @type {LimbPlan} */ ({
    kind: "limb",
    label: "Ape arm",
    tags: ["grasper"],
    end: "hand",
    shares: [0.46, 0.54],
    lean: [-0.12, 0.34],
    radii: [0.12, 0.075, 0.055],
    collar: { radius: 0.12, inset: 0.35 },
    girdle: { kind: "shoulder", width: 0.32, depth: 0.3, height: 0.26 },
    genes: { heavy: "girth" },
    slimRadii: [0.08, 0.05, 0.04],
    // Shorter than a leg at the same gene: an arm hangs beside the legs (Spore's do) unless its genes make it long
    // enough to reach the ground and walk: the last of the gene's range runs on to `long`, as far as a tall body's shoulders
    // stand above the ground (at 0.6 no arm ever reached it beside legs, and an ape's hung in the air).
    scale: { min: 0.2, default: 0.36, max: 0.6, long: 0.78 },
    keys: {
      // A heavy arm: thicker everywhere, the forearm and shoulder most (the sheet's).
      heavy: { radii: [0.18, 0.105, 0.075] },
    },
    style: {
      rings: [
        [-0.07, 0.075, 0.075, 0],
        [-0.035, 0.108, 0.108, 0],
        [0.0, 0.128, 0.13, 0.004],
        [0.06, 0.132, 0.136, 0.01],
        [0.13, 0.1, 0.11, 0.01],
        [0.22, 0.072, 0.086, 0.004],
        [0.33, 0.07, 0.084, -0.006],
        [[1, -0.06], 0.068, 0.078, -0.012],
        [[1, 0], 0.07, 0.084, -0.024],
        [[1, 0.05], 0.09, 0.096, 0.004],
        [[1, 0.13], 0.112, 0.114, 0.014],
        [[1, 0.25], 0.112, 0.11, 0.012],
        [[1, 0.36], 0.094, 0.09, 0.006],
        // The wrist flattens in the palm's plane to the hand's own wrist (0.19 wide, 0.09 thick at its socket radius
        // 0.15): thin across (hw, towards the body, where a hanging hand's palm faces) and wide in the bend plane (hd,
        // where its thumb points), so the cuff runs into the hand's wrist instead of standing round it like a sleeve.
        [0.93, 0.058, 0.074, 0],
        [0.97, 0.044, 0.07, 0],
        [1.0, 0.036, 0.067, 0],
        [1.02, 0.036, 0.067, 0],
      ],
      fillet: 0.12,
      exit: 0.08,
    },
  })),
  // A padded paw with four short, packed toes and short claws: a big central pad, four toe pads, seated claws (the clay
  // look: oversized, soft), under a short flat collar at the socket (no pastern: the leg's skin carries it, as Spore's
  // feet carry none of their leg). Digitigrade: no heel on the ground. Pad 0 is the inner toe (towards the body, -y on a
  // left foot).
  paw: Object.freeze(/** @type {EndPlan} */ ({
    kind: "end",
    label: "Padded paw",
    tags: ["foot"],
    socket: "foot",
    socketHeight: 0.22,
    socketRadius: 0.2,
    contacts: [
      { name: "ball", at: [0.07, 0, 0] },
      { name: "pad.0", at: [0.26, -0.2, 0] },
      { name: "pad.1", at: [0.33, -0.07, 0] },
      { name: "pad.2", at: [0.33, 0.07, 0] },
      { name: "pad.3", at: [0.26, 0.2, 0] },
    ],
    digits: { count: 4, segments: 2, spread: 0.7, shares: [0.55, 0.45], restCurl: [0.15, 0.25] },
    scale: { min: 0.22, default: 0.32, max: 0.45 },
    genes: { toeLength: "rays", spread: "spread", clawSize: "keratin" },
    palm: [0.16, 0, 0.13],
    tip: [0.4, 0, 0.07],
  })),
  // The Feet family, round 1 (authored 2026-11-23, awaiting the user's sign-off on their review sheets before they are
  // picked by genes): each is modelled to its plan in archive/blender-parts/parts/<key>.py.
  // A bird's foot: a ball under a short flat collar at the socket (no tarsus: the leg's skin carries it), three long
  // forward toes of three bones with a hooked claw each, and a back toe (the hallux) that grips. Long toes spread wide: it
  // stands on little but grasps well. The palm is the ball the toes leave from.
  talon: Object.freeze(/** @type {EndPlan} */ ({
    kind: "end",
    label: "Talon foot",
    tags: ["foot", "grasper"],
    socket: "foot",
    socketHeight: 0.5,
    socketRadius: 0.2,
    contacts: [
      { name: "ball", at: [0.04, 0, 0] },
      { name: "toe.0", at: [0.4, -0.24, 0] },
      { name: "toe.1", at: [0.56, 0, 0] },
      { name: "toe.2", at: [0.4, 0.24, 0] },
    ],
    digits: { count: 3, segments: 3, spread: 1.0, shares: [0.38, 0.33, 0.29], restCurl: [0.05, 0.1, 0.2] },
    back: { segments: 2, length: 0.22 },
    scale: { min: 0.3, default: 0.42, max: 0.6 },
    genes: { toeLength: "rays", spread: "spread", clawSize: "keratin" },
    palm: [0.08, 0, 0.42],
    tip: [0.68, 0, 0.04],
  })),
  // A cloven hoof: a coronet band over two keratin claws with a cleft between them; no pastern (the leg ends at the
  // socket, as Spore's feet carry none of their leg). A small, hard contact: fast on firm ground, no grip.
  hoof: Object.freeze(/** @type {EndPlan} */ ({
    kind: "end",
    label: "Cloven hoof",
    tags: ["foot"],
    socket: "foot",
    socketHeight: 0.46,
    // Wider than the half-hoof's own stub needs, so the hoof is about one and a quarter times the leg's width, as a
    // cow's is (at 0.15 it was 1.7 times and read as too big, the user 2026-11-24).
    socketRadius: 0.2,
    contacts: [
      { name: "claw.0", at: [0.3, -0.13, 0] },
      { name: "claw.1", at: [0.3, 0.13, 0] },
    ],
    digits: { count: 2, segments: 1, spread: 0.12, shares: [1], restCurl: [0] },
    scale: { min: 0.18, default: 0.26, max: 0.36 },
    genes: { spread: "spread", clawSize: "keratin" },
    palm: [0.16, 0, 0.3],
    tip: [0.64, 0, 0.02],
  })),
  // A webbed foot: four long, slender toes joined by a web to near their tips, each ending in a round bulb. A paddle in
  // water, splayed weight on mud.
  webFoot: Object.freeze(/** @type {EndPlan} */ ({
    kind: "end",
    label: "Webbed foot",
    tags: ["foot", "paddle"],
    socket: "foot",
    socketHeight: 0.2,
    socketRadius: 0.13,
    contacts: [
      { name: "heel", at: [0.02, 0, 0] },
      { name: "toe.0", at: [0.66, -0.42, 0] },
      { name: "toe.1", at: [0.86, -0.14, 0] },
      { name: "toe.2", at: [0.86, 0.14, 0] },
      { name: "toe.3", at: [0.66, 0.42, 0] },
    ],
    digits: { count: 4, segments: 2, spread: 1.0, shares: [0.5, 0.5], restCurl: [0.05, 0.08] },
    scale: { min: 0.3, default: 0.42, max: 0.62 },
    genes: { toeLength: "rays", spread: "spread", web: "webbing" },
    palm: [0.12, 0, 0.06],
    tip: [0.9, 0, 0.03],
  })),
  // A gripping foot (a gecko's): five splayed toes, each widening into a broad adhesive pad ridged with lamellae, no
  // claws. Climbs smooth surfaces; weak in a fight.
  gripFoot: Object.freeze(/** @type {EndPlan} */ ({
    kind: "end",
    label: "Gripping foot",
    tags: ["foot", "climber"],
    socket: "foot",
    socketHeight: 0.22,
    socketRadius: 0.14,
    contacts: [
      { name: "palm", at: [0.08, 0, 0] },
      { name: "pad.0", at: [0.3, -0.5, 0] },
      { name: "pad.1", at: [0.62, -0.3, 0] },
      { name: "pad.2", at: [0.74, 0, 0] },
      { name: "pad.3", at: [0.62, 0.3, 0] },
      { name: "pad.4", at: [0.36, 0.48, 0] },
    ],
    digits: { count: 5, segments: 2, spread: 2.2, shares: [0.55, 0.45], restCurl: [0.0, -0.1] },
    scale: { min: 0.28, default: 0.38, max: 0.55 },
    genes: { toeLength: "rays", spread: "spread", padSize: "pad" },
    palm: [0.14, 0, 0.07],
    tip: [0.76, 0, 0.03],
  })),
  // The sucker tentacle (the Tentacles family, round 1, 2026-11-24; archive/parts/tentacle/sucker_tentacle.glb): eight bones
  // from the root, nearly straight with a curl at the tip, two rows of suckers on the underside. The lengths are the glb's
  // own bones (the glb's manifest), in its units; the anatomy rests the part on the player's path with the same proportions.
  suckerTentacle: Object.freeze(/** @type {ChainPlan} */ ({
    kind: "chain",
    label: "Sucker tentacle",
    tags: ["tentacle", "grasper", "prehensile"],
    lengths: [0.1083, 0.1032, 0.1238, 0.0954, 0.0901, 0.1006, 0.0791, 0.0426, 0.0366, 0.0329, 0.0292, 0.0268, 0.0247, 0.0226, 0.0213, 0.02, 0.0189, 0.0179],
    // From archive/blender-parts/parts/tentacle.py (its `rest`): the reference's gentle S and the curl at the tip.
    rest: [
      [0.9975, 0.0, 0.0711], [0.9554, 0.0, 0.2954], [0.9256, 0.0, 0.3786], [0.9758, 0.0, 0.2187], [0.9976, -0.0001, -0.0692], [0.9558, -0.0623, -0.2875],
      [0.9059, -0.264, -0.3311], [0.6035, -0.5768, -0.5506], [0.0599, -0.7096, -0.7021], [-0.5217, -0.6458, -0.5574], [-0.922, -0.3351, -0.1938], [-0.9596, 0.1174, 0.2559],
      [-0.5906, 0.5309, 0.6077], [0.0411, 0.716, 0.6968], [0.6607, 0.5819, 0.4743], [0.9837, 0.1775, 0.03], [0.8448, -0.3147, -0.4327], [0.2984, -0.6589, -0.6905],
    ],
    restGenes: { curl: 0.4, bend: 0.4 },
    collar: { radius: 0.068, inset: 0.35 },
    scale: { min: 0.3, default: 0.6, max: 1.0 },
    genes: { thick: "girth" },
  })),
  // A five-fingered hand (the Hands family; picked by genes on a grasping arm, `armPlanOf`), from a generated mesh of its
  // reference sheet (archive/blender-parts/supplied/hand.conform.json, 2026-12-22; it replaced a scripted sculpt): a broad
  // palm with a big two-lobed pad, four thick fingers of three segments, each with a tip pad, a band at its middle joint, a
  // knuckle pad on the back and a pointed nail, and an opposed thumb of two segments. The hand reaches from the wrist
  // socket at the origin along +x, palm down (-z); the thumb is on the inner side (-y).
  hand: Object.freeze(/** @type {EndPlan} */ ({
    kind: "end",
    label: "Five-fingered hand",
    tags: ["grasper", "hand"],
    socket: "hand",
    socketHeight: 0,
    socketRadius: 0.15,
    contacts: [
      { name: "grasp", at: [0.28, 0, -0.12] },
      { name: "knuckle.0", at: [0.535, -0.155, 0.11] },
      { name: "knuckle.1", at: [0.555, -0.03, 0.115] },
      { name: "knuckle.2", at: [0.54, 0.092, 0.105] },
      { name: "knuckle.3", at: [0.48, 0.192, 0.085] },
    ],
    digits: { count: 4, segments: 3, spread: 0.32, shares: [0.42, 0.31, 0.27], restCurl: [0.08, 0.1, 0.08] },
    back: { segments: 2, length: 0.4 },
    scale: { min: 0.22, default: 0.3, max: 0.42 },
    genes: { fingerLength: "rays", spread: "spread" },
    palm: [0.5, 0, 0],
    tip: [0.985, -0.012, -0.055],
    inner: 0.4,
  })),
  // A crab's pincer (the chela; the first part modelled outside the project, to docs/reference/part-modelling-brief.md,
  // 2026-12-21): a knobbly shell hand with a fixed finger (the pollex) growing from its lower front, and a movable finger
  // (the dactyl) hinged at its top front. Both are rigid: `palm` carries the hand and the fixed finger, `digit.0.0` the
  // dactyl. The hand reaches from the wrist socket at the origin along +x, the fingers closing towards -z. The supplied
  // model is closed; the build opens the dactyl by `restOpen` about the hinge, so `grip` closes it and
  // the part rests a little open. `palm` ends at the hinge; `tip` is the dactyl's tip at that rest.
  pincer: Object.freeze(/** @type {EndPlan} */ ({
    kind: "end",
    label: "Pincer",
    tags: ["grasper", "hand"],
    socket: "hand",
    socketHeight: 0,
    socketRadius: 0.15,
    contacts: [
      { name: "grasp", at: [0.75, 0, -0.04] },
      // The fixed finger's underside, its lowest point: what a claw on a walking limb stands on.
      { name: "under", at: [0.7, 0, -0.335] },
    ],
    digits: { count: 1, segments: 1, spread: 0, shares: [1], restCurl: [0] },
    scale: { min: 0.25, default: 0.34, max: 0.48 },
    genes: {},
    palm: [0.6, 0, 0.12],
    tip: [0.902, 0, 0.033],
    restOpen: 0.3,
    inner: 0.24,
  })),
});

const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;

/** The girth at which a limb has the plan's own radii. */
const GIRTH_BASE = 0.3;

/**
 * A limb plan's shares, lean and radii at some shape-key values (missing keys are 0).
 * @param {LimbPlan} plan
 * @param {Record<string, number>} [keys]
 */
export function limbShape(plan, keys = {}) {
  let shares = plan.shares.slice();
  let lean = plan.lean.slice();
  let radii = plan.radii.slice();
  for (const [name, at1] of Object.entries(plan.keys)) {
    const t = Math.min(1, Math.max(0, keys[name] ?? 0));
    if (name === "heavy" && plan.slimRadii && at1.radii) {
      // Girth runs both ways about the plan's own radii: slimmer below GIRTH_BASE, heavier above it.
      radii = t < GIRTH_BASE ? plan.radii.map((r, i) => lerp(/** @type {number[]} */ (plan.slimRadii)[i], r, t / GIRTH_BASE)) : plan.radii.map((r, i) => lerp(r, /** @type {number[]} */ (at1.radii)[i], (t - GIRTH_BASE) / (1 - GIRTH_BASE)));
      continue;
    }
    if (!t) continue;
    if (at1.shares) shares = shares.map((s, i) => lerp(s, /** @type {number[]} */ (at1.shares)[i], t));
    if (at1.lean) lean = lean.map((s, i) => lerp(s, /** @type {number[]} */ (at1.lean)[i], t));
    if (at1.radii) radii = radii.map((s, i) => lerp(s, /** @type {number[]} */ (at1.radii)[i], t));
  }
  // `flex` is the pose, not a shape key: it scales every joint's lean (1 is the plan's rest pose, 0 a straight limb), so
  // a knee bends deeper or straightens while every bone keeps its length.
  const flex = keys.flex ?? 1;
  if (flex !== 1) lean = lean.map((l) => l * flex);
  const sum = shares.reduce((a, b) => a + b, 0);
  return { shares: shares.map((s) => s / sum), lean, radii };
}

/**
 * The joints of a limb at unit length, from the root socket (the origin) to the end socket, in the limb's own frame
 * (x forward, z up; it hangs down and bends in the x-z plane).
 * @param {LimbPlan} plan
 * @param {Record<string, number>} [keys]
 * @returns {Vec3[]}
 */
export function limbJoints(plan, keys = {}) {
  const { shares, lean } = limbShape(plan, keys);
  /** @type {Vec3[]} */
  const out = [[0, 0, 0]];
  let x = 0;
  let z = 0;
  shares.forEach((s, i) => {
    x += s * Math.sin(lean[i]);
    z -= s * Math.cos(lean[i]);
    out.push([x, 0, z]);
  });
  return out;
}

/**
 * A limb style's rings at unit length, in the limb's own frame (as `limbJoints`): each ring's centre, its forward axis
 * (in the bend plane, square to the limb there: the depth axis), its half-width and half-depth, its arc share and the
 * bone (segment) it lies on. The heavy keys thicken the rings by their segment's radius, as the glb's did.
 * These are the style's control rings, a cage; `limbSkinRings` smooths them into the skin's.
 * @param {LimbPlan} plan
 * @param {Record<string, number>} [keys]
 * @returns {{ c: Vec3, fwd: Vec3, hw: number, hd: number, s: number, seg: number }[]}
 */
export function limbRings(plan, keys = {}) {
  const style = plan.style;
  if (!style) return [];
  const J = limbJoints(plan, keys);
  const { shares, radii } = limbShape(plan, keys);
  const edges = shareEdges(shares);
  const segOf = (/** @type {number} */ s) => segmentAt(edges, s);
  /** A point on the joint chain at arc share s (beyond either end, along the end bone). */
  const point = (/** @type {number} */ s) => {
    const i = segOf(s);
    const t = (s - edges[i]) / shares[i];
    return /** @type {Vec3} */ ([J[i][0] + (J[i + 1][0] - J[i][0]) * t, 0, J[i][2] + (J[i + 1][2] - J[i][2]) * t]);
  };
  const at = style.rings.map(([p]) => (Array.isArray(p) ? edges[p[0]] + p[1] : p));
  const centres = at.map(point);
  return style.rings.map(([, hw, hd, off], i) => {
    const s = at[i];
    const fwd = forwardOf(centres[Math.max(0, i - 1)], centres[Math.min(centres.length - 1, i + 1)]);
    const seg = segOf(s);
    // The last segment's rings run into the end part's collar, whose radius is the end radius (not the segment's): the
    // ratio moves from the segment's to the end's across it, so a slim or a heavy leg still meets its foot without a rim.
    const last = seg === shares.length - 1 && radii.length > shares.length;
    const tEnd = last ? Math.min(1, Math.max(0, (s - edges[seg]) / shares[seg])) : 0;
    const f = last ? lerp(radii[seg] / plan.radii[seg], radii[seg + 1] / plan.radii[seg + 1], tEnd * tEnd) : radii[seg] / plan.radii[seg];
    const c = centres[i];
    return { c: /** @type {Vec3} */ ([c[0] + fwd[0] * off * f, 0, c[2] + fwd[2] * off * f]), fwd, hw: hw * f, hd: hd * f, s, seg };
  });
}

/**
 * The skin's rings for a limb style: its control rings smoothed by a uniform cubic B-spline (ends clamped), `per` rings
 * to each span. A B-spline is what subdividing the rings' cage tends to along the limb, so the skin takes the shape the
 * authored glb had, and consecutive rings are near enough in line that joining them with hard unions leaves no creases.
 * @param {LimbPlan} plan
 * @param {Record<string, number>} [keys]
 * @param {number} [per]
 * @returns {{ c: Vec3, fwd: Vec3, hw: number, hd: number, s: number, seg: number }[]}
 */
export function limbSkinRings(plan, keys = {}, per = 4) {
  const cage = limbRings(plan, keys);
  if (cage.length < 2) return cage;
  const edges = shareEdges(limbShape(plan, keys).shares);
  // Clamped ends: the first and last control rings are tripled, so the curve starts and ends on them.
  const P = [cage[0], cage[0], ...cage, cage[cage.length - 1], cage[cage.length - 1]];
  /** @type {{ c: Vec3, hw: number, hd: number, s: number }[]} */
  const fine = [];
  for (let i = 0; i + 3 < P.length; i++) {
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
      const mix = (/** @type {(r: (typeof cage)[number]) => number} */ f) => w[0] * f(P[i]) + w[1] * f(P[i + 1]) + w[2] * f(P[i + 2]) + w[3] * f(P[i + 3]);
      fine.push({ c: [mix((r) => r.c[0]), 0, mix((r) => r.c[2])], hw: mix((r) => r.hw), hd: mix((r) => r.hd), s: mix((r) => r.s) });
    }
  }
  const last = cage[cage.length - 1];
  fine.push({ c: last.c, hw: last.hw, hd: last.hd, s: last.s });
  return fine.map((r, i) => ({ ...r, fwd: forwardOf(fine[Math.max(0, i - 1)].c, fine[Math.min(fine.length - 1, i + 1)].c), seg: segmentAt(edges, r.s) }));
}

/** The arc shares where each segment starts, and the end (1). @param {number[]} shares */
function shareEdges(shares) {
  /** @type {number[]} */
  const edges = [0];
  for (const sh of shares) edges.push(edges[edges.length - 1] + sh);
  return edges;
}

/** The segment holding arc share s (the first or last beyond the ends). @param {number[]} edges @param {number} s */
function segmentAt(edges, s) {
  let i = 0;
  while (i < edges.length - 2 && s >= edges[i + 1]) i++;
  return i;
}

/** The forward axis square to the chain from a to b, in the bend plane (x-z), pointing forward (+x). @param {Vec3} a @param {Vec3} b @returns {Vec3} */
function forwardOf(a, b) {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const l = Math.hypot(dx, dz) || 1;
  return dz > 0 ? [dz / l, 0, -dx / l] : [-dz / l, 0, dx / l];
}

/**
 * The straight distance from a limb's root socket to its end socket at unit length (its rest reach).
 * @param {LimbPlan} plan
 * @param {Record<string, number>} [keys]
 */
export function limbReach(plan, keys = {}) {
  const j = limbJoints(plan, keys);
  const e = j[j.length - 1];
  return Math.hypot(e[0], e[1], e[2]);
}

/** Where in the length gene's range a limb with a `long` scale starts to run on beyond its `max`. */
const LONG_FROM = 0.7;

/**
 * A plan's scale from a 0..1 size gene: the share of its parent's length (the body's for a limb, the limb's for an end).
 * @param {Plan} plan
 * @param {number} size
 */
export function planScale(plan, size) {
  const { min, max, long = max } = /** @type {LimbPlan["scale"]} */ (plan.scale);
  const t = Math.min(1, Math.max(0, size));
  const past = Math.max(0, (t - LONG_FROM) / (1 - LONG_FROM));
  return lerp(min, max, t) + (long - max) * past * past;
}

/** Every plan as plain JSON, with each limb's joints at its keys' extremes, for the Blender builds. */
export function plansForExport() {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [key, plan] of Object.entries(PLANS)) {
    if (plan.kind === "limb") {
      /** @type {Record<string, Vec3[]>} */
      const at = { base: limbJoints(plan) };
      for (const k of Object.keys(plan.keys)) at[k] = limbJoints(plan, { [k]: 1 });
      out[key] = { ...plan, joints: at };
    } else out[key] = plan;
  }
  return out;
}

/**
 * A plan's shape-key values from a slot's genes (its `genes` map; a key with no gene stays at 0).
 * @param {Plan} plan
 * @param {Record<string, number>} genes
 * @returns {Record<string, number>}
 */
export function planKeys(plan, genes) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [key, gene] of Object.entries(plan.genes)) out[key] = Math.min(1, Math.max(0, genes[gene] ?? 0));
  return out;
}
