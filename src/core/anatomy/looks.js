// @ts-check
// The choices of a creature's look beyond its paint's colours: its hide's texture, its pattern, what its horns,
// bones and teeth are like, its finish, and the colours the paint's hue genes cannot reach (white to black).
// Each is one look gene (genes.js, `LOOK_GENES`) holding the choice's place in its list; 0 is always "as it
// was before there was a choice", so an older body looks as it did.
//
// Looks are cosmetic: they change nothing the simulation reads (what a skin costs stays with `SKIN_GENES`). They are
// never point-mutated; a species shares them, and they change in the wild where a daughter line begins.

/** How many places a look gene has: a list may grow to this without moving what saved creatures chose. */
const PLACES = 16;

/** The hide's texture. `natural` is the smooth clay, showing only what the body evolved. */
export const HIDES = Object.freeze(["natural", "leather", "pebbled", "scales", "fur", "feathers", "shell", "warts", "slick"]);
/** Patterns beyond the coat pattern gene's four; `classic` leaves it to that gene. */
export const MARKINGS = Object.freeze(["classic", "tiger", "rosettes", "patches", "lines", "marble", "dipped", "saddle"]);
/** What horns, claws, beaks, plates, bone and teeth are like. */
export const HARDS = Object.freeze(["ivory", "ringed", "dark", "weathered", "pearl", "amber", "stone", "painted"]);
/** How the skin takes the light; `natural` leaves it to the body's wetness and sheen. */
export const FINISHES = Object.freeze(["natural", "matte", "satin", "gloss", "pearly"]);
/** Set colours; `own` leaves it to the colour genes (and, for a belly, to the body's colour). */
export const TINTS = Object.freeze(["own", "snow", "cream", "sand", "tan", "cocoa", "slate", "charcoal", "ink", "rose", "peach", "butter", "mint", "sky", "lilac"]);

/** The gene value that stands for the choice at `index`. @param {number} index */
export const lookValue = (index) => index / (PLACES - 1);

/** Which of `list` a gene value chooses. @param {number | undefined} value @param {readonly string[]} list */
export function lookIndex(value, list) {
  const i = Math.round((value ?? 0) * (PLACES - 1));
  return i >= 0 && i < list.length ? i : 0;
}
