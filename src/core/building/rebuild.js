// @ts-check
// The same building in another age (docs/design/building-editor.md, "Ages"): its shape stays, and its walls, roofs,
// doors and windows are made as people make them by then. Works both ways, so a ready design may ask for anything and
// have it changed for what there is; and on the sea floor everything is of the sea (undersea.js). Pure.

import { without } from "../build/pieces.js";
import { plotOf, onPlot, partAge } from "./building.js";
import { buildingPart, thereIs } from "./building-parts.js";
import { nameOf } from "./kinds.js";
import { atSea, stuffAtSea } from "./undersea.js";

/** @typedef {import("./building.js").BuildingDesign} BuildingDesign */
/** @typedef {import("../build/pieces.js").Piece} Piece */

/** What each wall is rebuilt in, age by age. @type {Readonly<Record<string, readonly string[]>>} */
const WALLS = Object.freeze({
  hide: ["hide", "mud", "planks", "clay", "brick", "cladding"],
  wattle: ["wattle", "mud", "clay", "clay", "brick", "concrete"],
  thatch: ["thatch", "logs", "planks", "frame", "brick", "curtain"],
  turf: ["turf", "stone", "stone", "ashlar", "ashlar", "concrete"],
  mud: ["mud", "mud", "clay", "clay", "clay", "concrete"],
  logs: ["thatch", "logs", "planks", "frame", "brick", "cladding"],
  stone: ["turf", "stone", "stone", "ashlar", "ashlar", "concrete"],
  clay: ["mud", "clay", "clay", "clay", "clay", "concrete"],
  planks: ["thatch", "logs", "planks", "frame", "brick", "cladding"],
  frame: ["wattle", "logs", "frame", "frame", "brick", "cladding"],
  brick: ["mud", "mud", "brick", "brick", "brick", "curtain"],
  ashlar: ["turf", "stone", "stone", "ashlar", "ashlar", "concrete"],
  iron: ["hide", "logs", "planks", "planks", "iron", "cladding"],
  plates: ["hide", "logs", "planks", "planks", "plates", "cladding"],
  weed: ["weed", "weed", "scales", "scales", "iron", "curtain"],
  crust: ["crust", "stone", "stone", "ashlar", "ashlar", "concrete"],
  nacre: ["crust", "nacre", "nacre", "nacre", "nacre", "nacre"],
  curtain: ["hide", "clay", "clay", "ashlar", "curtain", "curtain"],
  concrete: ["mud", "mud", "clay", "ashlar", "ashlar", "concrete"],
  cladding: ["hide", "logs", "planks", "clay", "plates", "cladding"],
  scales: ["bands", "bands", "scales", "scales", "scales", "scales"],
  gloss: ["mud", "clay", "gloss", "gloss", "gloss", "gloss"],
});
/** @type {Readonly<Record<string, readonly string[]>>} */
const ROOFS = Object.freeze({
  hide: ["hide", "thatch", "thatch", "tiles", "slate", "cladding"],
  thatch: ["thatch", "thatch", "thatch", "tiles", "slate", "metal"],
  turf: ["turf", "turf", "planks", "slate", "slate", "turf"],
  mud: ["mud", "mud", "clay", "tiles", "metal", "concrete"],
  stone: ["turf", "stone", "stone", "slate", "slate", "concrete"],
  clay: ["mud", "clay", "clay", "clay", "metal", "concrete"],
  planks: ["thatch", "thatch", "planks", "tiles", "slate", "metal"],
  tiles: ["thatch", "thatch", "tiles", "tiles", "tiles", "metal"],
  slate: ["turf", "stone", "tiles", "slate", "slate", "metal"],
  metal: ["hide", "clay", "tiles", "metal", "metal", "metal"],
  iron: ["hide", "thatch", "planks", "slate", "iron", "cladding"],
  weed: ["weed", "weed", "gloss", "gloss", "gloss", "gloss"],
  crust: ["crust", "crust", "stone", "nacre", "iron", "concrete"],
  nacre: ["coral", "nacre", "nacre", "nacre", "nacre", "nacre"],
  curtain: ["hide", "thatch", "tiles", "metal", "curtain", "curtain"],
  concrete: ["mud", "mud", "clay", "metal", "metal", "concrete"],
  cladding: ["hide", "thatch", "planks", "metal", "iron", "cladding"],
  solar: ["hide", "thatch", "tiles", "slate", "iron", "solar"],
  scales: ["bands", "bands", "scales", "scales", "scales", "scales"],
  gloss: ["mud", "clay", "gloss", "gloss", "gloss", "gloss"],
});

/** What takes the place of each fitting and block, age by age; "" leaves it out. What is not here stays as it is while there is any. @type {Readonly<Record<string, readonly string[]>>} */
const PIECES = Object.freeze({
  flap: ["flap", "door", "door", "fandoor", "fandoor", "glassdoor"],
  door: ["flap", "door", "door", "fandoor", "fandoor", "glassdoor"],
  archdoor: ["flap", "archdoor", "archdoor", "archdoor", "archdoor", "glassdoor"],
  rounddoor: ["flap", "rounddoor", "rounddoor", "rounddoor", "rounddoor", "rounddoor"],
  doubledoor: ["flap", "archdoor", "doubledoor", "doubledoor", "doubledoor", "glassdoor"],
  fandoor: ["flap", "door", "door", "fandoor", "fandoor", "glassdoor"],
  glassdoor: ["flap", "door", "doubledoor", "doubledoor", "fandoor", "glassdoor"],
  rollerdoor: ["flap", "archdoor", "doubledoor", "doubledoor", "rollerdoor", "rollerdoor"],
  shopfront: ["flap", "archdoor", "doubledoor", "shopfront", "shopfront", "shopfront"],
  hidewindow: ["hidewindow", "window", "shutters", "shutters", "sash", "ribbon"],
  window: ["hidewindow", "window", "window", "window", "sash", "ribbon"],
  shutters: ["hidewindow", "window", "shutters", "shutters", "shutters", "ribbon"],
  slit: ["hidewindow", "slit", "slit", "archwindow", "archwindow", "millwindow"],
  eyewindow: ["hidewindow", "eyewindow", "eyewindow", "eyewindow", "eyewindow", "eyewindow"],
  archwindow: ["hidewindow", "eyewindow", "window", "archwindow", "archwindow", "millwindow"],
  windowrow: ["hidewindow", "window", "windowrow", "windowrow", "sash", "ribbon"],
  sash: ["hidewindow", "window", "windowrow", "windowrow", "sash", "ribbon"],
  ribbon: ["hidewindow", "window", "windowrow", "windowrow", "sash", "ribbon"],
  millwindow: ["hidewindow", "slit", "slit", "archwindow", "millwindow", "millwindow"],
  bay: ["", "window", "windowrow", "bay", "bay", "bay"],
  rose: ["", "eyewindow", "eyewindow", "rose", "rose", "rose"],
  dormer: ["", "", "", "dormer", "dormer", "skylight"],
  skylight: ["", "", "", "dormer", "skylight", "skylight"],
  smokehole: ["smokehole", "smokehole", "chimney", "chimney", "chimney", "aerial"],
  chimney: ["smokehole", "chimney", "chimney", "chimney", "chimney", "aerial"],
  firebowl: ["firebowl", "firebowl", "firebowl", "washing", "washing", "washing"],
  rack: ["rack", "rack", "rack", "washing", "washing", "washing"],
  ladder: ["ladder", "ladder", "ladder", "ladder", "ladder", "ladder"],
  lantern: ["", "", "lantern", "lantern", "lantern", "lantern"],
  gaslamp: ["", "", "", "", "gaslamp", "gaslamp"],
  fence: ["fence", "fence", "fence", "fence", "ironrail", "ironrail"],
  ironrail: ["fence", "fence", "fence", "fence", "ironrail", "ironrail"],
  woodpile: ["woodpile", "woodpile", "woodpile", "woodpile", "woodpile", "aircon"],
  poles: ["poles", "poles", "poles", "finial", "finial", "aerial"],
  finial: ["poles", "poles", "finial", "finial", "finial", "finial"],
  steps: ["", "steps", "steps", "steps", "steps", "steps"],
  pillar: ["stilt", "pillar", "pillar", "column", "column", "column"],
  column: ["stilt", "pillar", "pillar", "column", "column", "column"],
  beams: ["", "beams", "beams", "beams", "", ""],
  awning: ["", "", "awning", "awning", "awning", "canopy"],
  canopy: ["", "", "awning", "awning", "awning", "canopy"],
  bell: ["gong", "gong", "bell", "bell", "bell", "bell"],
  banner: ["totem", "totem", "banner", "banner", "flagpole", "flagpole"],
  beacon: ["beacon", "beacon", "beacon", "beacon", "searchlight", "searchlight"],
  baskets: ["baskets", "baskets", "barrels", "barrels", "barrels", "containers"],
  barrels: ["baskets", "baskets", "barrels", "barrels", "barrels", "containers"],
  bench: ["bench", "bench", "anvil", "anvil", "anvil", "anvil"],
  stones: ["stones", "stones", "stones", "stones", "stones", "stones"],
  // Under the sea.
  weeddoor: ["weeddoor", "shelldoor", "shelldoor", "shelldoor", "hatchdoor", "hatchdoor"],
  shelldoor: ["weeddoor", "shelldoor", "shelldoor", "shelldoor", "hatchdoor", "hatchdoor"],
  hatchdoor: ["weeddoor", "shelldoor", "shelldoor", "shelldoor", "hatchdoor", "hatchdoor"],
  skyhatch: ["", "skyhatch", "skyhatch", "skyhatch", "skyhatch", "skyhatch"],
  peephole: ["peephole", "peephole", "porthole", "porthole", "bubblewindow", "bubblewindow"],
  porthole: ["peephole", "peephole", "porthole", "porthole", "bubblewindow", "bubblewindow"],
  bubblewindow: ["peephole", "peephole", "porthole", "porthole", "bubblewindow", "bubblewindow"],
  glowstalk: ["glowstalk", "glowstalk", "glowstalk", "glowstalk", "searchlight", "searchlight"],
  currentwheel: ["", "", "currentwheel", "currentwheel", "currentwheel", "currentwheel"],
  tidemill: ["millstone", "millstone", "millstone", "millstone", "tidemill", "tidemill"],
  sonar: ["glowstalk", "glowstalk", "glowstalk", "glowstalk", "searchlight", "sonar"],
  // Blocks and roofs.
  bubble: ["dome", "dome", "dome", "dome", "bubble", "bubble"],
  room: ["round", "room", "room", "room", "room", "room"],
  softroom: ["dome", "softroom", "softroom", "softroom", "softroom", "softroom"],
  batter: ["mound", "batter", "batter", "batter", "batter", "batter"],
  jetty: ["round", "room", "jetty", "jetty", "jetty", "jetty"],
  tower: ["round", "batter", "tower", "tower", "tower", "tower"],
  turret: ["round", "round", "turret", "turret", "turret", "turret"],
  slab: ["round", "room", "room", "room", "room", "slab"],
  wedge: ["mound", "batter", "batter", "batter", "batter", "wedge"],
  gable: ["leaf", "gable", "gable", "gable", "gable", "gable"],
  hip: ["leaf", "hip", "hip", "hip", "hip", "hip"],
  pagoda: ["leaf", "pagoda", "pagoda", "pagoda", "pagoda", "pagoda"],
  pyramid: ["cone", "hip", "pyramid", "pyramid", "pyramid", "pyramid"],
  bulb: ["cone", "cap", "cap", "bulb", "bulb", "bulb"],
  greatdome: ["cone", "cap", "cap", "greatdome", "greatdome", "greatdome"],
  mansard: ["leaf", "hip", "hip", "mansard", "mansard", "mansard"],
  spire: ["hat", "hat", "pyramid", "spire", "spire", "spire"],
  barrel: ["leaf", "gable", "barrel", "barrel", "barrel", "barrel"],
  cap: ["cone", "cap", "cap", "cap", "cap", "cap"],
  deck: ["", "deck", "deck", "deck", "deck", "deck"],
  plate: ["leaf", "deck", "deck", "deck", "deck", "plate"],
  saucer: ["cone", "cap", "cap", "greatdome", "greatdome", "saucer"],
});

/** @param {Piece} p @param {string} kind */
function madeAs(p, kind) {
  const was = buildingPart(p.kind);
  const now = buildingPart(kind);
  // A solid keeps its measure, a fitting how large it is for one of its kind; the dials mean other things on another.
  const f = p.size[0] / was.usual[0];
  return { ...p, kind, ...(now.loft ? {} : { size: /** @type {[number, number, number]} */ (now.usual.map((s) => s * f)), form: /** @type {[number, number, number]} */ ([Math.max(-0.6, Math.min(0.6, p.form[0])), 0, 0]) }) };
}

/**
 * A design as it would be built in another age.
 * @param {BuildingDesign} d @param {number} age
 * @param {{ keep?: boolean }} [o] `keep` what there is by then already, and change only what there is not yet
 * @returns {BuildingDesign}
 */
export function inAge(d, age, { keep = false } = {}) {
  const plot = plotOf({ kind: d.kind, age });
  /** @type {readonly Piece[]} */
  let pieces = d.pieces;
  for (const p of d.pieces) {
    const there = keep && partAge(p.kind) <= age;
    if (there && (!d.sea || thereIs(buildingPart(p.kind), true))) continue;
    const then = there ? p.kind : (PIECES[p.kind]?.[age] ?? (partAge(p.kind) <= age ? p.kind : ""));
    // What there is on land by then may be something else again under the sea.
    const kind = d.sea && then ? atSea(then, age) : then;
    if (kind === p.kind) continue;
    pieces = kind ? pieces.map((q) => (q.id === p.id ? madeAs(q, kind) : q)) : without(pieces, p.id);
  }
  /** @param {string} f @param {boolean} roof */
  const stuff = (f, roof) => {
    const then = (roof ? ROOFS : WALLS)[f]?.[age] ?? f;
    return d.sea ? stuffAtSea(then) : then;
  };
  return {
    ...d,
    age,
    pieces: pieces.map((p) => onPlot(p.coat?.finish ? { ...p, coat: { ...p.coat, finish: stuff(p.coat.finish, buildingPart(p.kind).way === "roof") } } : p, plot)),
    paint: { ...d.paint, finish: stuff(d.paint.finish, false), roof: stuff(d.paint.roof, true) },
  };
}

/** The same, for an age that comes after: under its own name, unless that only said what it was. @param {BuildingDesign} d @param {number} age @returns {BuildingDesign} */
export function rebuilt(d, age) {
  if (age === d.age) return d;
  return { ...inAge(d, age), name: d.name === nameOf(d.kind, d.age, d.sea) ? nameOf(d.kind, age, d.sea) : d.name };
}
