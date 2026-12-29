// @ts-check
// What a body asks of the buildings made for it (docs/design/building-editor.md, "It fits the body"). A design is in
// units of how tall its people stand, so one design serves any people, and only its doors and its way up need to
// know the body. Pure.

/**
 * @typedef {object} People
 * @property {number} unit metres to one unit of a design
 * @property {number} tall how tall they stand, units
 * @property {number} long
 * @property {number} wide
 * @property {{ wide: number, tall: number }} door what one gets through, units
 * @property {boolean} climbs whether steps are any use to them
 * @property {boolean} grips whether they can go up a ladder
 */

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));

/**
 * @param {{ bounds: { min: ArrayLike<number>, max: ArrayLike<number> } }} anatomy a body's own space: x ahead, y left, z up
 * @param {{ gait: string, grip: number, legPairs: number }} physiology
 * @returns {People}
 */
export function peopleOf({ bounds: { min, max } }, physiology) {
  const [long, wide, tall] = [0, 1, 2].map((i) => Math.max(0.02, max[i] - min[i]));
  // A long low body needs a room to turn round in as much as a tall one needs head room.
  const unit = Math.max(tall, 0.62 * long, 0.9 * wide);
  return {
    unit,
    tall: tall / unit,
    long: long / unit,
    wide: wide / unit,
    door: { wide: clamp((1.45 * wide) / unit, 0.42, 1.25), tall: clamp((1.2 * tall) / unit, 0.5, 1.2) },
    climbs: physiology.legPairs > 0 && physiology.gait === "walk",
    grips: physiology.grip > 0,
  };
}

/** Somebody of middling build, for when nobody in particular is asked for. @type {People} */
export const ANYBODY = Object.freeze({ unit: 0.45, tall: 1, long: 1.3, wide: 0.6, door: { wide: 0.7, tall: 1.05 }, climbs: true, grips: false });
