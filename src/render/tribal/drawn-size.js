// @ts-check
// How large things are drawn in the Tribal stage, by how far off the camera is (the user, 2026-12-24: hard to see and
// to select when zoomed out). Close by all is as large as it is. From there out, bodies are drawn large enough to hold
// their size on the screen, and buildings grow with them, though less. Drawing only: the simulation never sees it.

/** From nearer than the first of these bodies are drawn life size, and from the second they hold their size on the screen, metres of camera distance. */
const TRUE = 7;
const PLAYED = 24;
/** Past this they are left to shrink with the rest, or a camp seen from across the valley would be one heap of them. */
const HELD = 55;
/** What a body held so measures at `PLAYED`, metres between its height and its length. */
const SEEN = 0.72;
/** The most a body is swollen: people stand a quarter of a metre apart and more. */
const MOST = 6;
/** The most a building is swollen. */
const BUILT = 1.8;
/**
 * The most units of a building, in metres, that a swollen one may come to: the widest, a hall, then keeps within its own
 * `room`, so that two set as close as the simulation allows never run into each other.
 */
const WIDEST = 1.03;

/** How many times life size to draw people and animals. @param {number} far metres to the camera @param {number} body what one of one's people measures, metres */
export function bodySwell(far, body) {
  const t = Math.max(0, Math.min(1, (far - TRUE) / (PLAYED - TRUE)));
  const held = Math.max(1, Math.min(MOST, (SEEN * Math.max(PLAYED, Math.min(HELD, far))) / PLAYED / body));
  return 1 + (held - 1) * t * t * (3 - 2 * t);
}

/** How strongly people act close by, and from `PLAYED` out: what is plain to see from near is lost from there. */
const ACTS = Object.freeze([0.9, 1.35]);
/** How strongly to have them act (`CreatureCast.acting`). @param {number} far metres to the camera */
export function actingAt(far) {
  const t = Math.max(0, Math.min(1, (far - TRUE) / (PLAYED - TRUE)));
  return ACTS[0] + (ACTS[1] - ACTS[0]) * t;
}

/** How many times their own size to draw buildings, heaps and fires. @param {number} far metres to the camera @param {number} unit metres to a unit of a building */
export function buildingSwell(far, unit) {
  return Math.max(1, Math.min(BUILT, far / PLAYED, WIDEST / unit));
}
