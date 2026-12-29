// @ts-check
// The surfaces a built thing can be painted with, in the order the painter shows them; how each is drawn is in
// src/render/build/finish.js. Pure.

export const FINISHES = Object.freeze([
  { key: "clay", label: "Matt" },
  { key: "gloss", label: "Gloss" },
  { key: "metal", label: "Bare metal" },
  { key: "panels", label: "Panels" },
  { key: "plates", label: "Riveted plates" },
  { key: "worn", label: "Worn" },
  { key: "twotone", label: "Two-tone" },
  { key: "stripes", label: "Racing stripe" },
  { key: "bands", label: "Bands" },
  { key: "camo", label: "Camouflage" },
  { key: "scales", label: "Scales" },
  { key: "hazard", label: "Hazard" },
]);

/** What houses are made of, by the number the shader knows each by. @type {Readonly<Record<string, number>>} */
const STUFFS = Object.freeze({ thatch: 12, planks: 13, logs: 14, stone: 15, brick: 16, tiles: 17, hide: 18, mud: 19, turf: 24, wattle: 25, frame: 26, ashlar: 27, slate: 28, iron: 29, concrete: 30, curtain: 31, solar: 32, cladding: 33, coral: 34, nacre: 35, weed: 36, crust: 37 });

/**
 * For walls, and for roofs, in the order the painter shows them. `where` is for what there is only on land or only under
 * the sea. `needs` is the discovery that brings a stuff
 * (src/core/building/ages.js); without one there has always been some.
 * @typedef {{ key: string, label: string, needs?: string, where?: "land" | "sea" }} Stuff
 */
/** @type {readonly Stuff[]} */
export const WALL_FINISHES = Object.freeze([
  { key: "hide", label: "Hide", where: "land" },
  { key: "wattle", label: "Woven sticks", where: "land" },
  { key: "thatch", label: "Reeds", where: "land" },
  { key: "turf", label: "Turf", where: "land" },
  { key: "mud", label: "Mud", where: "land" },
  { key: "coral", label: "Coral", where: "sea" },
  { key: "weed", label: "Woven weed", where: "sea" },
  { key: "crust", label: "Crusted rock", where: "sea" },
  { key: "nacre", label: "Mother-of-pearl", needs: "masonry", where: "sea" },
  { key: "bands", label: "Bands" },
  { key: "camo", label: "Patches" },
  { key: "logs", label: "Logs", needs: "masonry", where: "land" },
  { key: "stone", label: "Rough stone", needs: "masonry" },
  { key: "clay", label: "Plaster", needs: "masonry" },
  { key: "planks", label: "Planks", needs: "metal", where: "land" },
  { key: "frame", label: "Timber frame", needs: "metal", where: "land" },
  { key: "brick", label: "Brick", needs: "metal" },
  { key: "scales", label: "Scales", needs: "metal" },
  { key: "gloss", label: "Glazed", needs: "metal" },
  { key: "ashlar", label: "Dressed stone", needs: "arches" },
  { key: "iron", label: "Sheet iron", needs: "steel" },
  { key: "plates", label: "Riveted iron", needs: "steel" },
  { key: "curtain", label: "Glass wall", needs: "steel" },
  { key: "concrete", label: "Concrete", needs: "engines" },
  { key: "cladding", label: "Panels", needs: "engines" },
]);
/** @type {readonly Stuff[]} */
export const ROOF_FINISHES = Object.freeze([
  { key: "hide", label: "Hide", where: "land" },
  { key: "thatch", label: "Thatch", where: "land" },
  { key: "turf", label: "Turf", where: "land" },
  { key: "mud", label: "Mud", where: "land" },
  { key: "coral", label: "Coral", where: "sea" },
  { key: "weed", label: "Woven weed", where: "sea" },
  { key: "crust", label: "Crusted rock", where: "sea" },
  { key: "nacre", label: "Mother-of-pearl", needs: "masonry", where: "sea" },
  { key: "bands", label: "Bands" },
  { key: "camo", label: "Patches" },
  { key: "stone", label: "Slabs", needs: "masonry" },
  { key: "clay", label: "Plaster", needs: "masonry" },
  { key: "planks", label: "Boards", needs: "metal", where: "land" },
  { key: "tiles", label: "Tiles", needs: "metal", where: "land" },
  { key: "scales", label: "Scales", needs: "metal" },
  { key: "gloss", label: "Glazed", needs: "metal" },
  { key: "slate", label: "Slate", needs: "arches", where: "land" },
  { key: "metal", label: "Sheet copper", needs: "arches" },
  { key: "iron", label: "Sheet iron", needs: "steel" },
  { key: "curtain", label: "Glass", needs: "steel" },
  { key: "concrete", label: "Concrete", needs: "engines" },
  { key: "cladding", label: "Panels", needs: "engines" },
  { key: "solar", label: "Solar cells", needs: "clean", where: "land" },
]);

/** The number a finish is drawn by; an unknown one is matt. @param {string | undefined} key */
export const finishIndex = (key) => STUFFS[key ?? ""] ?? Math.max(0, FINISHES.findIndex((f) => f.key === key));

/** @param {number} h degrees @param {number} s @param {number} l @returns {number} 0xRRGGBB */
export function hueColour(h, s, l) {
  const f = (/** @type {number} */ n) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}
