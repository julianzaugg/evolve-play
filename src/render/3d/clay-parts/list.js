// @ts-check
// The list of creature parts drawn by code: what each is called, what its two dials do, what moves, how it stands on a
// body, and what the game draws for it now. Data alone; parts.js draws them. By family, in the order of the part
// catalogue (docs/design/part-catalogue.md).

/**
 * How a part stands on a body:
 * - `skin`: on the skin where it is put, x out of it and z ahead, in a boss of the body's own flesh (`foot`: the half widths
 *   of its foot across and ahead, in the part's units);
 * - `tail`: on the end of the spine, x on along it and z up, its foot the same;
 * - `eye`, `mouth`, `hand`, `foot`: in the place of that kind of rigblock, in its frame and at its scale;
 * - `leg`: not hung on the body but grown in its skin, over the bones it has.
 * @typedef {object} ClayPart
 * @property {string} id
 * @property {string} label
 * @property {string} group
 * @property {"skin" | "tail" | "eye" | "mouth" | "hand" | "foot" | "leg"} seat
 * @property {[number, number]} [foot]
 * @property {string} [on] for a foot or a hand, the end of a limb whose place it takes (an end plan, limb-plans.js), when not the paw or the hand: it has that one's socket
 * @property {[string, string]} dials
 * @property {string} [port] what it can do, if it moves: the name of its one port
 * @property {string} [also] a second port: a jaw's snarl, a wing's flap
 * @property {{ rigblock: string } | { preset: string, note: string } | { legs: string }} [beside] what the game draws for this kind now: a Blender part, or
 *   what the older code draws from the genes
 * @property {boolean} [noSheet] nobody has drawn a reference sheet of it: made from the catalogue's note and the real animal
 * @property {boolean} [open] its mesh has an open back, buried in the body
 */

/** @type {readonly ClayPart[]} */
export const CLAY_PARTS = Object.freeze([
  // Mouths
  { id: "grindingMouth", label: "Grinding mouth", group: "Mouths", seat: "mouth", dials: ["Width", "Snout"], port: "open", beside: { rigblock: "grinding_mouth" }, open: true },
  { id: "fangedJaw", label: "Fanged jaw", group: "Mouths", seat: "mouth", dials: ["Muzzle", "Fangs"], port: "open", also: "snarl", beside: { rigblock: "carnivore_jaw" }, open: true },
  { id: "longSnout", label: "Long-snouted jaw", group: "Mouths", seat: "mouth", dials: ["Snout", "Teeth"], port: "open", also: "snarl", open: true, noSheet: true },
  { id: "underbiteJaw", label: "Blunt underbite jaw", group: "Mouths", seat: "mouth", dials: ["Underbite", "Lower fangs"], port: "open", also: "snarl", open: true, noSheet: true },
  { id: "needleMaw", label: "Needle maw", group: "Mouths", seat: "mouth", dials: ["Teeth", "Upturned"], port: "open", also: "snarl", open: true, noSheet: true },
  { id: "sabreJaw", label: "Sabre jaw", group: "Mouths", seat: "mouth", dials: ["Sabres", "Curve"], port: "open", also: "snarl", open: true, noSheet: true },
  { id: "browsingLips", label: "Browsing lips", group: "Mouths", seat: "mouth", dials: ["Muzzle", "Droop"], port: "open", also: "snarl", open: true, noSheet: true },
  { id: "gnawer", label: "Gnawer", group: "Mouths", seat: "mouth", dials: ["Chisels", "Cheeks"], port: "open", also: "snarl", open: true, noSheet: true },
  { id: "tuskedMouth", label: "Tusked mouth", group: "Mouths", seat: "mouth", dials: ["Tusks", "Snout"], port: "open", also: "snarl", open: true, noSheet: true },
  { id: "plainMouth", label: "Wide plain mouth", group: "Mouths", seat: "mouth", dials: ["Width", "Smile"], port: "open", also: "fill", open: true, noSheet: true },
  { id: "filterMouth", label: "Filter mouth", group: "Mouths", seat: "mouth", dials: ["Comb", "Pouch"], port: "open", also: "fill", open: true, beside: { preset: "filterMouth", note: "drawn by the older code" }, noSheet: true },
  { id: "beak", label: "Beak", group: "Mouths", seat: "mouth", dials: ["Length", "Hook"], port: "open", beside: { rigblock: "beak" }, open: true },
  { id: "hookBeak", label: "Hooked beak", group: "Mouths", seat: "mouth", dials: ["Hook", "Depth"], port: "open", open: true, beside: { rigblock: "hook_beak" } },
  { id: "probeBill", label: "Probing bill", group: "Mouths", seat: "mouth", dials: ["Length", "Curve"], port: "open", open: true, beside: { preset: "probeBill", note: "drawn by the older code" } },
  { id: "spoonBill", label: "Spoon bill", group: "Mouths", seat: "mouth", dials: ["Length", "Spoon"], port: "open", open: true, beside: { preset: "spoonBill", note: "drawn by the older code" } },
  { id: "crusherBeak", label: "Crusher beak", group: "Mouths", seat: "mouth", dials: ["Length", "Depth"], port: "open", open: true, beside: { preset: "crusherBeak", note: "drawn by the older code" } },
  { id: "sawBill", label: "Saw-edged bill", group: "Mouths", seat: "mouth", dials: ["Length", "Saw"], port: "open", open: true, noSheet: true },
  { id: "mandibles", label: "Mandibles", group: "Mouths", seat: "mouth", dials: ["Length", "Hook"], port: "open" },
  { id: "stagMandibles", label: "Stag mandibles", group: "Mouths", seat: "mouth", dials: ["Length", "Bow"], port: "open", noSheet: true },
  { id: "crushMandibles", label: "Crushing mandibles", group: "Mouths", seat: "mouth", dials: ["Length", "Bulk"], port: "open", noSheet: true },
  { id: "raspingSucker", label: "Rasping sucker", group: "Mouths", seat: "mouth", dials: ["Width", "Teeth"], port: "open", open: true, beside: { preset: "sucker", note: "drawn by the older code" } },
  { id: "threeJawSucker", label: "Three-jawed sucker", group: "Mouths", seat: "mouth", dials: ["Width", "Jaws"], port: "open", open: true, noSheet: true },
  { id: "proboscis", label: "Proboscis", group: "Mouths", seat: "mouth", dials: ["Length", "Thickness"], port: "curl", beside: { preset: "proboscis", note: "drawn by the older code" }, noSheet: true },
  { id: "shortTrunk", label: "Short trunk", group: "Mouths", seat: "mouth", dials: ["Length", "Droop"], port: "curl", noSheet: true },
  { id: "coiledTube", label: "Coiled tongue tube", group: "Mouths", seat: "mouth", dials: ["Turns", "Thickness"], port: "uncoil", noSheet: true },
  // Feet
  { id: "paw", label: "Padded paw", group: "Feet", seat: "foot", dials: ["Toe length", "Claws"], port: "toeCurl", beside: { rigblock: "paw" } },
  { id: "flatFoot", label: "Flat-soled foot", group: "Feet", seat: "foot", on: "paw", dials: ["Sole", "Claws"], port: "toeCurl", beside: { preset: "plantLeg", note: "drawn by the older code, leg and all" }, noSheet: true },
  { id: "pillarFoot", label: "Pillar foot", group: "Feet", seat: "foot", on: "paw", dials: ["Width", "Nails"], port: "toeCurl", noSheet: true, open: true },
  { id: "talonFoot", label: "Talon foot", group: "Feet", seat: "foot", on: "talon", dials: ["Toe length", "Talons"], port: "toeCurl", beside: { rigblock: "talon" } },
  { id: "sickleFoot", label: "Sickle-claw foot", group: "Feet", seat: "foot", on: "talon", dials: ["Sickle", "Toe length"], port: "toeCurl", noSheet: true },
  { id: "runningFoot", label: "Two-toed running foot", group: "Feet", seat: "foot", on: "talon", dials: ["Toe length", "Plumpness"], port: "toeCurl", noSheet: true },
  { id: "clovenHoof", label: "Cloven hoof", group: "Feet", seat: "foot", on: "hoof", dials: ["Split", "Size"], port: "toeCurl", beside: { rigblock: "hoof" }, open: true },
  { id: "singleHoof", label: "Single hoof", group: "Feet", seat: "foot", on: "hoof", dials: ["Flare", "Height"], port: "toeCurl", beside: { preset: "hoofLeg", note: "drawn by the older code, leg and all" }, noSheet: true, open: true },
  { id: "threeHoof", label: "Three-toed hoof", group: "Feet", seat: "foot", on: "paw", dials: ["Spread", "Nails"], port: "toeCurl", noSheet: true },
  { id: "webbedFoot", label: "Webbed foot", group: "Feet", seat: "foot", on: "paw", dials: ["Toe length", "Spread"], port: "toeCurl", beside: { preset: "webFoot", note: "drawn by the older code, leg and all" }, noSheet: true },
  { id: "lobedFoot", label: "Lobed-toe foot", group: "Feet", seat: "foot", on: "paw", dials: ["Toe length", "Flaps"], port: "toeCurl", noSheet: true },
  { id: "grippingFoot", label: "Gripping foot", group: "Feet", seat: "foot", on: "paw", dials: ["Toe length", "Pads"], port: "toeCurl", noSheet: true },
  { id: "suckerFoot", label: "Sucker-toed foot", group: "Feet", seat: "foot", on: "paw", dials: ["Toe length", "Discs"], port: "toeCurl", noSheet: true },
  { id: "insectFoot", label: "Insect foot", group: "Feet", seat: "foot", on: "paw", dials: ["Length", "Hooks"], port: "toeCurl", beside: { preset: "insectLeg", note: "drawn by the older code, leg and all" }, noSheet: true },
  { id: "pointFoot", label: "Point foot", group: "Feet", seat: "foot", on: "hoof", dials: ["Thickness", "Bow"], port: "toeCurl", noSheet: true },
  // Hands
  { id: "hand", label: "Five-fingered hand", group: "Hands", seat: "hand", dials: ["Finger length", "Plumpness"], port: "grip", beside: { rigblock: "hand" } },
  { id: "longHand", label: "Long-fingered hand", group: "Hands", seat: "hand", dials: ["Finger length", "Knuckles"], port: "grip", noSheet: true },
  { id: "webbedHand", label: "Webbed hand", group: "Hands", seat: "hand", dials: ["Finger length", "Web"], port: "grip", noSheet: true },
  { id: "threeFinger", label: "Three-fingered grasper", group: "Hands", seat: "hand", dials: ["Finger length", "Plumpness"], port: "grip", beside: { preset: "grabber", note: "drawn by the older code, arm and all" }, noSheet: true },
  { id: "twoFinger", label: "Two-fingered grasper", group: "Hands", seat: "hand", dials: ["Finger length", "Gap"], port: "grip", noSheet: true },
  { id: "climbingHand", label: "Padded climbing hand", group: "Hands", seat: "hand", dials: ["Finger length", "Discs"], port: "grip", noSheet: true },
  { id: "clawHand", label: "Hooked claw hand", group: "Hands", seat: "hand", dials: ["Finger length", "Claws"], port: "grip", beside: { preset: "raptorArm", note: "drawn by the older code, arm and all" }, noSheet: true },
  { id: "slothHooks", label: "Sloth hooks", group: "Hands", seat: "hand", dials: ["Hooks", "Curl"], port: "grip", noSheet: true },
  { id: "diggingHand", label: "Digging hand", group: "Hands", seat: "hand", dials: ["Nails", "Width"], port: "grip", noSheet: true },
  { id: "scytheHand", label: "Scythe hand", group: "Hands", seat: "hand", dials: ["Blade", "Teeth"], port: "grip", beside: { preset: "scytheArm", note: "drawn by the older code, arm and all" }, noSheet: true },
  { id: "pincer", label: "Pincer", group: "Hands", seat: "hand", dials: ["Finger length", "Bulk"], port: "open", beside: { rigblock: "pincer" } },
  { id: "slenderPincer", label: "Slender pincer", group: "Hands", seat: "hand", dials: ["Finger length", "Bow"], port: "open", noSheet: true },
  // Eyes
  { id: "roundEye", label: "Round eye", group: "Eyes", seat: "eye", dials: ["Wide awake", "Iris"], port: "blink", beside: { rigblock: "round_eye" }, noSheet: true },
  { id: "slitEye", label: "Slit eye", group: "Eyes", seat: "eye", dials: ["Pupil", "Brow"], port: "blink", beside: { rigblock: "round_eye" }, noSheet: true },
  { id: "compoundEye", label: "Compound eye", group: "Eyes", seat: "eye", dials: ["Bulge", "Facets"], open: true },
  { id: "stalkedEye", label: "Stalked eye", group: "Eyes", seat: "skin", foot: [0.22, 0.22], dials: ["Stalk", "Eye size"], port: "blink", beside: { preset: "stalkEye", note: "drawn by the older code" } },
  { id: "barEye", label: "Bar eye", group: "Eyes", seat: "eye", dials: ["Bar", "Wide awake"], port: "blink", beside: { rigblock: "round_eye" }, noSheet: true },
  { id: "beadEye", label: "Dark bead eye", group: "Eyes", seat: "eye", dials: ["Size", "Rim"], port: "blink", beside: { rigblock: "round_eye" }, noSheet: true },
  { id: "browedEye", label: "Browed eye", group: "Eyes", seat: "eye", dials: ["Brow", "Slope"], port: "blink", also: "frown", beside: { rigblock: "round_eye" }, noSheet: true },
  { id: "sleepyEye", label: "Sleepy eye", group: "Eyes", seat: "eye", dials: ["Awake", "Bags"], port: "blink", beside: { rigblock: "round_eye" }, noSheet: true },
  { id: "eyespot", label: "Eyespot", group: "Eyes", seat: "skin", foot: [0.4, 0.42], dials: ["Size", "Rim"], beside: { preset: "eyespot", note: "drawn by the older code" }, open: true, noSheet: true },
  { id: "cupEye", label: "Cup eye", group: "Eyes", seat: "skin", foot: [0.44, 0.46], dials: ["Opening", "Height"], beside: { preset: "cupEye", note: "drawn by the older code" }, open: true, noSheet: true },
  { id: "eyeCluster", label: "Eye cluster", group: "Eyes", seat: "skin", foot: [0.42, 0.34], dials: ["Bead size", "How many"] },
  // Feelers, ears, noses and gills
  { id: "clubAntenna", label: "Clubbed feeler", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.11, 0.11], dials: ["Length", "Club"], beside: { preset: "antenna", note: "drawn by the older code" } },
  { id: "featherAntenna", label: "Feathered feeler", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.11, 0.11], dials: ["Length", "Width"] },
  { id: "threadAntenna", label: "Thread feeler", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.1, 0.1], dials: ["Length", "Arc"], port: "flick", beside: { preset: "antenna", note: "drawn by the older code" } },
  { id: "elbowAntenna", label: "Elbowed feeler", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.12, 0.12], dials: ["Length", "Elbow"], port: "flick" },
  { id: "barbel", label: "Barbel", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.12, 0.12], dials: ["Length", "Thickness"], port: "flick", beside: { preset: "barbel", note: "drawn by the older code" }, noSheet: true },
  { id: "stingFeeler", label: "Stinging feeler", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.12, 0.12], dials: ["Length", "Bulbs"], port: "flick", beside: { preset: "stinger", note: "drawn by the older code" }, noSheet: true },
  { id: "pointedEar", label: "Pointed ear", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.13, 0.12], dials: ["Height", "Width"], port: "flick", noSheet: true },
  { id: "roundEar", label: "Round ear", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.11, 0.1], dials: ["Size", "Cup"], port: "flick", noSheet: true },
  { id: "floppyEar", label: "Long floppy ear", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.13, 0.12], dials: ["Length", "Width"], port: "flick", noSheet: true },
  { id: "finnedEar", label: "Finned ear", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.1, 0.15], dials: ["Length", "Spread"], port: "flick", noSheet: true },
  { id: "muzzleNose", label: "Muzzle nose", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.32, 0.26], dials: ["Size", "Plumpness"], port: "sniff", noSheet: true },
  { id: "slitNostrils", label: "Slit nostrils", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.42, 0.4], dials: ["Length", "Slant"], port: "close", noSheet: true },
  { id: "gills", label: "External gills", group: "Feelers, ears, noses and gills", seat: "skin", foot: [0.16, 0.28], dials: ["Length", "Fringe"], port: "flick", noSheet: true },
  // Horns, spines, plates and shells
  { id: "coneHorn", label: "Cone horn", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.31, 0.34], dials: ["Length", "Lean"], beside: { preset: "horn", note: "drawn by the older code" } },
  { id: "curvedHorn", label: "Curved horn", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.25, 0.25], dials: ["Length", "Curl"], beside: { preset: "curvedHorn", note: "drawn by the older code" } },
  { id: "ramHorn", label: "Ram horn", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.28, 0.28], dials: ["Turns", "Thickness"], beside: { preset: "ramHorn", note: "drawn by the older code" } },
  { id: "twistedHorn", label: "Twisted horn", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.24, 0.24], dials: ["Length", "Twist"] },
  { id: "antler", label: "Antler", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.14, 0.14], dials: ["Height", "Tines"], beside: { preset: "antlers", note: "drawn by the older code" } },
  { id: "tallSpine", label: "Tall spine", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.16, 0.3], dials: ["Length", "Sweep"], beside: { preset: "spikes", note: "drawn by the older code" }, noSheet: true },
  { id: "thorn", label: "Thorn", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.16, 0.23], dials: ["Size", "Hook"], noSheet: true },
  { id: "spineCluster", label: "Spine cluster", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.36, 0.36], dials: ["Length", "How many"], noSheet: true },
  { id: "backPlate", label: "Back plate", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.16, 0.36], dials: ["Height", "Width"], beside: { preset: "plates", note: "drawn by the older code" }, noSheet: true },
  { id: "scute", label: "Scute", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.42, 0.58], dials: ["Length", "Keel"], beside: { preset: "bodyStuds", note: "drawn by the older code" }, noSheet: true },
  { id: "domedShell", label: "Domed shell", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.4, 0.5], dials: ["Height", "Knobs"], noSheet: true },
  { id: "spiralShell", label: "Spiral shell", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.3, 0.3], dials: ["Growth", "Point"], noSheet: true },
  { id: "neckFrill", label: "Neck frill", group: "Horns, spines, plates and shells", seat: "skin", foot: [0.2, 0.12], dials: ["Size", "Upright"], noSheet: true },
  // Tails
  { id: "tailClub", label: "Tail club", group: "Tails", seat: "tail", foot: [0.14, 0.14], dials: ["Size", "Lobes"], port: "swing", beside: { preset: "clubTail", note: "drawn by the older code" }, noSheet: true },
  { id: "tailSpikes", label: "Tail spikes", group: "Tails", seat: "tail", foot: [0.14, 0.14], dials: ["Length", "How many"], port: "swing", noSheet: true },
  { id: "tailStinger", label: "Tail stinger", group: "Tails", seat: "tail", foot: [0.14, 0.14], dials: ["Bulb", "Barb"], port: "strike", noSheet: true },
  { id: "whipTail", label: "Whip tail", group: "Tails", seat: "tail", foot: [0.14, 0.14], dials: ["Length", "Thickness"], port: "swing", beside: { preset: "whipTail", note: "drawn by the older code" }, noSheet: true },
  { id: "bladeTail", label: "Blade tail", group: "Tails", seat: "tail", foot: [0.14, 0.14], dials: ["Length", "Depth"], port: "swing", beside: { preset: "bladeTail", note: "drawn by the older code" }, noSheet: true },
  { id: "plumeTail", label: "Plume tail", group: "Tails", seat: "tail", foot: [0.14, 0.14], dials: ["Length", "Spread"], port: "fold", beside: { preset: "plumeTail", note: "drawn by the older code" }, noSheet: true },
  // Fins and flippers
  { id: "rayedFin", label: "Rayed fin", group: "Fins and flippers", seat: "skin", foot: [0.14, 0.34], dials: ["Length", "Spread"], beside: { preset: "pectoral", note: "drawn by the older code" }, noSheet: true },
  { id: "flipper", label: "Paddle flipper", group: "Fins and flippers", seat: "skin", foot: [0.13, 0.17], dials: ["Length", "Width"], port: "flap", beside: { preset: "paddle", note: "drawn by the older code" }, noSheet: true },
  { id: "tailFin", label: "Tail fin", group: "Fins and flippers", seat: "tail", foot: [0.1, 0.14], dials: ["Length", "Fork"], port: "swing", noSheet: true },
  { id: "lobeFin", label: "Lobe fin", group: "Fins and flippers", seat: "skin", foot: [0.12, 0.17], dials: ["Length", "Fringe"], port: "flap", beside: { preset: "lobeFin", note: "drawn by the older code" }, noSheet: true },
  { id: "fluke", label: "Tail fluke", group: "Fins and flippers", seat: "tail", foot: [0.15, 0.14], dials: ["Span", "Sweep"], port: "flap", noSheet: true },
  { id: "sail", label: "Sail", group: "Fins and flippers", seat: "skin", foot: [0.06, 0.3], dials: ["Height", "Rays"], port: "fold", noSheet: true },
  { id: "skinFold", label: "Skin fold", group: "Fins and flippers", seat: "skin", foot: [0.07, 0.3], dials: ["Height", "Ripple"], port: "flick", beside: { preset: "crest", note: "drawn by the older code" }, noSheet: true },
  // Wings
  { id: "skinWing", label: "Skin wing", group: "Wings", seat: "skin", foot: [0.1, 0.12], dials: ["Length", "Depth"], port: "fold", also: "flap", beside: { preset: "batWing", note: "drawn by the older code" } },
  { id: "foldedWing", label: "Folded wing", group: "Wings", seat: "skin", foot: [0.1, 0.12], dials: ["Length", "Depth"], port: "spread", also: "flap", beside: { preset: "foldedWing", note: "drawn by the older code" }, noSheet: true },
  { id: "featherWing", label: "Feathered wing", group: "Wings", seat: "skin", foot: [0.12, 0.14], dials: ["Length", "Breadth"], port: "fold", also: "flap", beside: { preset: "featherFan", note: "drawn by the older code" }, noSheet: true },
  { id: "stubWing", label: "Stub wing", group: "Wings", seat: "skin", foot: [0.1, 0.14], dials: ["Length", "Width"], port: "flap", beside: { preset: "stubWing", note: "drawn by the older code" }, noSheet: true },
  { id: "thinWing", label: "Thin wing", group: "Wings", seat: "skin", foot: [0.07, 0.08], dials: ["Length", "Width"], port: "flap", beside: { preset: "insectWing", note: "drawn by the older code" }, noSheet: true },
  // Tentacles
  { id: "suckerTentacle", label: "Sucker tentacle", group: "Tentacles", seat: "skin", foot: [0.19, 0.19], dials: ["Length", "Suckers"], port: "curl", beside: { preset: "suckerTentacle", note: "made in Blender" } },
  { id: "clubTentacle", label: "Club tentacle", group: "Tentacles", seat: "skin", foot: [0.13, 0.13], dials: ["Length", "Club"], port: "curl", beside: { preset: "clubTentacle", note: "drawn by the older code" }, noSheet: true },
  { id: "whipTentacle", label: "Whip tentacle", group: "Tentacles", seat: "skin", foot: [0.1, 0.1], dials: ["Length", "Thickness"], port: "curl", beside: { preset: "whipTentacle", note: "drawn by the older code" }, noSheet: true },
  { id: "coilTentacle", label: "Coiling tentacle", group: "Tentacles", seat: "skin", foot: [0.17, 0.17], dials: ["Turns", "Thickness"], port: "uncoil", beside: { preset: "coilTentacle", note: "drawn by the older code" }, noSheet: true },
  { id: "feelerTentacle", label: "Sensory tentacle", group: "Tentacles", seat: "skin", foot: [0.13, 0.13], dials: ["Length", "Tip"], port: "curl", beside: { preset: "feelerTentacle", note: "drawn by the older code" }, noSheet: true },
  // Comb and wattle
  { id: "comb", label: "Fleshy comb", group: "Comb and wattle", seat: "skin", foot: [0.09, 0.4], dials: ["Height", "Points"], port: "flick", noSheet: true },
  { id: "wattle", label: "Wattle", group: "Comb and wattle", seat: "skin", foot: [0.17, 0.15], dials: ["Length", "Plumpness"], port: "flick", noSheet: true },
  // Legs and arms
  { id: "mammalLeg", label: "Mammal leg", group: "Legs and arms", seat: "leg", dials: ["Thigh", "Shank"] },
  { id: "drumstick", label: "Drumstick leg", group: "Legs and arms", seat: "leg", dials: ["Thigh", "Shank"], beside: { legs: "the mammal leg" } },
  { id: "hunterLeg", label: "Hunter's leg", group: "Legs and arms", seat: "leg", dials: ["Thigh", "Calf"], beside: { legs: "the mammal leg" }, noSheet: true },
  { id: "flatLeg", label: "Flat-footed leg", group: "Legs and arms", seat: "leg", dials: ["Thickness", "Calf"], beside: { legs: "the mammal leg" }, noSheet: true },
  { id: "runnerLeg", label: "Runner's leg", group: "Legs and arms", seat: "leg", dials: ["Thigh", "Bone"], beside: { legs: "the mammal leg" }, noSheet: true },
  { id: "pillar", label: "Pillar leg", group: "Legs and arms", seat: "leg", dials: ["Thickness", "Folds"], beside: { legs: "the mammal leg" }, noSheet: true },
  { id: "frogLeg", label: "Frog leg", group: "Legs and arms", seat: "leg", dials: ["Thigh", "Calf"], beside: { legs: "the mammal leg" }, noSheet: true },
  { id: "insectLeg", label: "Insect leg", group: "Legs and arms", seat: "leg", dials: ["Thickness", "Pinch"], beside: { legs: "the mammal leg" } },
  { id: "apeArm", label: "Ape arm", group: "Legs and arms", seat: "leg", dials: ["Shoulder", "Forearm"] },
  { id: "simpleArm", label: "Simple arm", group: "Legs and arms", seat: "leg", dials: ["Thickness", "Forearm"], beside: { legs: "the ape arm" }, noSheet: true },
  { id: "raptorArm", label: "Raptor arm", group: "Legs and arms", seat: "leg", dials: ["Thickness", "Elbow"], beside: { legs: "the ape arm" }, noSheet: true },
  { id: "mantisArm", label: "Mantis arm", group: "Legs and arms", seat: "leg", dials: ["Upper arm", "Forearm"], beside: { legs: "the ape arm" }, noSheet: true },
  { id: "crabArm", label: "Crab arm", group: "Legs and arms", seat: "leg", dials: ["Bulk", "Pinch"], beside: { legs: "the ape arm" } },
  { id: "bonelessArm", label: "Boneless arm", group: "Legs and arms", seat: "leg", dials: ["Thickness", "Rings"], beside: { legs: "the ape arm" } },
  // Made with the soft finish, to grow out of the skin (soft-parts.js)
  { id: "snubBeak", label: "Snub beak", group: "Mouths", seat: "mouth", dials: ["Length", "Droop"], port: "open", noSheet: true },
  { id: "wideEye", label: "Wide soft eye", group: "Eyes", seat: "eye", dials: ["Open", "Look ahead"], port: "blink", noSheet: true },
  { id: "stoutHorn", label: "Stout horn", group: "Horns", seat: "skin", foot: [0.2, 0.2], dials: ["Length", "Back or forward"], noSheet: true },
  { id: "skinBlade", label: "Skin blade", group: "Spines and plates", seat: "skin", foot: [0.1, 0.22], dials: ["Height", "Sweep back"], noSheet: true },
  { id: "skinSpike", label: "Skin spike", group: "Spines and plates", seat: "skin", foot: [0.2, 0.2], dials: ["Length", "Sweep back"], noSheet: true },
  { id: "columnFoot", label: "Column foot", group: "Feet", seat: "foot", on: "paw", dials: ["Width", "Claws"], port: "toeCurl", noSheet: true },
  { id: "leafTail", label: "Leaf tail", group: "Tails", seat: "tail", foot: [0.14, 0.14], dials: ["Length", "Fan"], port: "swing", noSheet: true },
]);
