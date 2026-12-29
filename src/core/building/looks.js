// @ts-check
// How each way of building looks in each age: what its walls and roofs are made of, their colours, and the shapes it
// keeps to. A people of the cold builds low and steep whether in turf or in concrete, so its towns stay its own from the
// first fire to the last tower. Pure.

/** @typedef {import("./plans/first-homes.js").Style} Style */
/** @typedef {[number, number, number]} Hsl */

/**
 * @typedef {object} Look
 * @property {string} finish
 * @property {string} roof what the roof is made of
 * @property {Hsl} main
 * @property {Hsl} second
 * @property {string} block the shape of its rooms
 * @property {string} top the shape of its roofs
 * @property {string} window
 * @property {string} door
 */

/** @param {string} finish @param {string} roof @param {Hsl} main @param {Hsl} second @param {string} block @param {string} top @param {string} window @param {string} door @returns {Look} */
const look = (finish, roof, main, second, block, top, window, door) => Object.freeze({ finish, roof, main, second, block, top, window, door });

/** @type {Readonly<Record<string, readonly Look[]>>} */
const ON_LAND = Object.freeze({
  turf: [
    look("turf", "turf", [78, 0.3, 0.36], [88, 0.34, 0.32], "mound", "cone", "hidewindow", "flap"),
    look("stone", "turf", [36, 0.1, 0.55], [92, 0.34, 0.33], "softroom", "gable", "slit", "door"),
    look("stone", "planks", [34, 0.12, 0.6], [24, 0.3, 0.31], "softroom", "gable", "window", "door"),
    look("ashlar", "slate", [36, 0.14, 0.66], [212, 0.14, 0.34], "room", "gable", "archwindow", "archdoor"),
    look("ashlar", "slate", [32, 0.16, 0.58], [215, 0.16, 0.3], "room", "mansard", "sash", "fandoor"),
    look("concrete", "turf", [40, 0.06, 0.74], [92, 0.38, 0.36], "room", "deck", "ribbon", "glassdoor"),
  ],
  timber: [
    look("wattle", "thatch", [32, 0.36, 0.5], [42, 0.44, 0.52], "hive", "cone", "hidewindow", "flap"),
    look("logs", "thatch", [28, 0.4, 0.44], [42, 0.46, 0.52], "room", "gable", "window", "door"),
    look("clay", "tiles", [42, 0.42, 0.82], [14, 0.55, 0.42], "room", "gable", "shutters", "door"),
    look("frame", "tiles", [44, 0.4, 0.84], [16, 0.46, 0.36], "room", "gable", "shutters", "fandoor"),
    look("brick", "slate", [12, 0.5, 0.42], [214, 0.14, 0.34], "room", "mansard", "sash", "fandoor"),
    look("curtain", "metal", [200, 0.24, 0.42], [28, 0.42, 0.44], "slab", "plate", "ribbon", "glassdoor"),
  ],
  round: [
    look("wattle", "thatch", [34, 0.4, 0.56], [44, 0.5, 0.52], "round", "cone", "hidewindow", "flap"),
    look("mud", "thatch", [32, 0.42, 0.66], [40, 0.5, 0.5], "round", "cone", "eyewindow", "archdoor"),
    look("planks", "planks", [29, 0.48, 0.56], [20, 0.34, 0.3], "round", "hat", "shutters", "door"),
    look("clay", "tiles", [40, 0.36, 0.84], [18, 0.55, 0.46], "round", "greatdome", "archwindow", "rounddoor"),
    look("brick", "metal", [36, 0.44, 0.66], [160, 0.26, 0.48], "round", "greatdome", "sash", "archdoor"),
    look("curtain", "cladding", [188, 0.3, 0.44], [40, 0.12, 0.88], "round", "saucer", "ribbon", "glassdoor"),
  ],
  stilts: [
    look("thatch", "thatch", [42, 0.4, 0.5], [50, 0.42, 0.46], "round", "leaf", "hidewindow", "flap"),
    look("logs", "thatch", [28, 0.36, 0.46], [44, 0.42, 0.52], "room", "hip", "window", "flap"),
    look("planks", "planks", [28, 0.44, 0.5], [12, 0.42, 0.3], "room", "pagoda", "shutters", "door"),
    look("planks", "tiles", [8, 0.5, 0.4], [168, 0.3, 0.34], "room", "pagoda", "windowrow", "doubledoor"),
    look("planks", "iron", [172, 0.24, 0.6], [6, 0.48, 0.42], "room", "pagoda", "sash", "doubledoor"),
    look("cladding", "solar", [36, 0.3, 0.86], [212, 0.4, 0.28], "slab", "plate", "ribbon", "glassdoor"),
  ],
  mud: [
    look("mud", "mud", [26, 0.46, 0.56], [22, 0.44, 0.44], "dome", "cap", "hidewindow", "flap"),
    look("mud", "mud", [26, 0.52, 0.66], [22, 0.5, 0.52], "batter", "deck", "window", "archdoor"),
    look("clay", "clay", [36, 0.46, 0.8], [18, 0.52, 0.5], "softroom", "deck", "window", "archdoor"),
    look("clay", "gloss", [40, 0.3, 0.9], [198, 0.6, 0.42], "softroom", "greatdome", "archwindow", "archdoor"),
    look("clay", "metal", [30, 0.5, 0.74], [166, 0.3, 0.44], "softroom", "deck", "archwindow", "archdoor"),
    look("concrete", "concrete", [34, 0.3, 0.82], [18, 0.5, 0.52], "wedge", "deck", "ribbon", "glassdoor"),
  ],
  tent: [
    look("hide", "hide", [34, 0.4, 0.68], [32, 0.38, 0.66], "tent", "tent", "hidewindow", "flap"),
    look("hide", "hide", [32, 0.4, 0.64], [20, 0.46, 0.48], "tent", "tent", "hidewindow", "flap"),
    look("clay", "tiles", [38, 0.44, 0.78], [10, 0.52, 0.42], "round", "tent", "window", "door"),
    look("ashlar", "scales", [42, 0.32, 0.76], [8, 0.52, 0.42], "round", "tent", "archwindow", "archdoor"),
    look("brick", "metal", [26, 0.44, 0.52], [164, 0.26, 0.46], "round", "tent", "sash", "archdoor"),
    look("cladding", "cladding", [204, 0.12, 0.78], [36, 0.24, 0.93], "round", "tent", "ribbon", "glassdoor"),
  ],
});

/** Under the sea. @type {Readonly<Record<string, readonly Look[]>>} */
const UNDER_SEA = Object.freeze({
  reef: [
    look("coral", "coral", [10, 0.52, 0.62], [334, 0.42, 0.56], "barnacle", "scallop", "peephole", "weeddoor"),
    look("coral", "nacre", [14, 0.5, 0.64], [186, 0.3, 0.68], "softroom", "scallop", "peephole", "shelldoor"),
    look("coral", "scales", [12, 0.48, 0.64], [178, 0.42, 0.4], "softroom", "scallop", "porthole", "shelldoor"),
    look("ashlar", "nacre", [20, 0.34, 0.72], [340, 0.34, 0.7], "round", "greatdome", "archwindow", "shelldoor"),
    look("plates", "metal", [10, 0.44, 0.6], [168, 0.3, 0.46], "round", "greatdome", "bubblewindow", "hatchdoor"),
    look("cladding", "curtain", [14, 0.44, 0.74], [190, 0.36, 0.5], "round", "saucer", "ribbon", "hatchdoor"),
  ],
  shell: [
    look("crust", "coral", [38, 0.26, 0.62], [28, 0.42, 0.72], "dome", "scallop", "peephole", "weeddoor"),
    look("nacre", "coral", [40, 0.3, 0.82], [18, 0.44, 0.66], "round", "whorl", "peephole", "shelldoor"),
    look("nacre", "gloss", [42, 0.32, 0.84], [22, 0.5, 0.58], "round", "whorl", "porthole", "shelldoor"),
    look("nacre", "gloss", [36, 0.3, 0.86], [198, 0.46, 0.5], "round", "whorl", "archwindow", "shelldoor"),
    look("ashlar", "metal", [38, 0.24, 0.8], [162, 0.32, 0.5], "round", "whorl", "bubblewindow", "hatchdoor"),
    look("cladding", "cladding", [40, 0.22, 0.9], [18, 0.4, 0.68], "round", "whorl", "ribbon", "hatchdoor"),
  ],
  weed: [
    look("weed", "weed", [84, 0.4, 0.36], [58, 0.48, 0.42], "sponge", "jelly", "peephole", "weeddoor"),
    look("weed", "weed", [80, 0.38, 0.42], [286, 0.26, 0.52], "sponge", "jelly", "peephole", "weeddoor"),
    look("scales", "gloss", [96, 0.3, 0.44], [280, 0.32, 0.6], "round", "jelly", "porthole", "shelldoor"),
    look("scales", "gloss", [150, 0.3, 0.42], [288, 0.32, 0.66], "round", "jelly", "archwindow", "shelldoor"),
    look("iron", "curtain", [152, 0.22, 0.44], [286, 0.3, 0.6], "round", "jelly", "bubblewindow", "hatchdoor"),
    look("curtain", "gloss", [164, 0.34, 0.42], [290, 0.34, 0.74], "round", "jelly", "ribbon", "hatchdoor"),
  ],
  rock: [
    look("crust", "crust", [196, 0.14, 0.44], [168, 0.24, 0.42], "mound", "cap", "peephole", "weeddoor"),
    look("stone", "crust", [204, 0.12, 0.52], [160, 0.24, 0.42], "batter", "deck", "peephole", "shelldoor"),
    look("brick", "stone", [206, 0.2, 0.46], [36, 0.24, 0.6], "batter", "cap", "porthole", "shelldoor"),
    look("ashlar", "nacre", [208, 0.16, 0.6], [186, 0.28, 0.62], "room", "greatdome", "archwindow", "shelldoor"),
    look("plates", "iron", [208, 0.18, 0.42], [24, 0.48, 0.46], "room", "barrel", "bubblewindow", "hatchdoor"),
    look("concrete", "concrete", [200, 0.08, 0.72], [22, 0.5, 0.54], "wedge", "deck", "ribbon", "hatchdoor"),
  ],
});
/** By style, then by age: those of the land and those of the sea. @type {Readonly<Record<Style, readonly Look[]>>} */
export const LOOKS = Object.freeze({ .../** @type {any} */ (ON_LAND), ...UNDER_SEA });

export const STYLES = Object.freeze(/** @type {Style[]} */ (Object.keys(ON_LAND)));
export const SEA_STYLES = Object.freeze(/** @type {Style[]} */ (Object.keys(UNDER_SEA)));
/** The ways of building there are. @param {boolean} [sea] */
export const stylesOf = (sea = false) => (sea ? SEA_STYLES : STYLES);

/** What each way of building is called. @type {Readonly<Record<Style, string>>} */
export const STYLE_NAMES = Object.freeze({ turf: "Low and thick, for the cold", timber: "Steep roofs, for wood and weather", round: "Round walls", stilts: "Off the ground, for wet heat", mud: "Thick walls and flat roofs, for dry heat", tent: "Light, and soon moved", reef: "Grown coral, rounded and bright", shell: "Pale shells, wound to a point", weed: "Light and hung in the current", rock: "Thick and low, for the deep" });
