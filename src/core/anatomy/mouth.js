// @ts-check
// The mouth's animation port, `mouth.open`: how far the jaw turns about its hinge for an opening from 0
// (shut) to 1 (wide). The rig and the editor's static preview both ask here, so a bite looks the same
// wherever it is drawn.

/** @typedef {import("./build.js").Mouth} Mouth */

/**
 * The jaw's turn (radians, positive pitching its tip down) for an opening.
 * @param {Mouth} mouth
 * @param {number} open 0 shut .. 1 wide
 */
export function jawAngle(mouth, open) {
  const m = mouth.muzzle;
  if (!m) return 0;
  // A longer gape swings wider, from about 35 to 50 degrees.
  const wide = Math.max(0, Math.min(1, mouth.gape / Math.max(1e-6, m.rx * 2.5)));
  // Fangs and a filter's baleen show: those mouths hang a little open at rest.
  const rest = mouth.kind === "filter" ? 0.2 : mouth.kind === "teeth" ? 0.14 : 0;
  return Math.max(rest, Math.min(1, open)) * (0.6 + 0.3 * wide);
}
