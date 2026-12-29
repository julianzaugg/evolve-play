// @ts-check
// How a skin meshed for one spine is laid along another that has gained or lost vertebrae at one end, until its own mesh
// comes (`CreatureMesh.carrySkin`). Pure.

/** How many of the spine's bones at an end stretch or gather as it is drawn out or in. */
const END_BONES = 5;

/**
 * Where each joint of a spine of `n0` bones lies along one of `n1` (in its joints), when one end was drawn out or in: the
 * far part keeps its joints, counted from the end that stayed, and the few bones at the changed end share what is there.
 * The first bone is the head's, which only ever moves whole.
 * @param {number} n0
 * @param {number} n1
 * @param {"nose" | "tail" | null} end
 * @returns {(k: number) => number}
 */
export function spineCarry(n0, n1, end) {
  if (n0 === n1) return (k) => k;
  if (end === "nose") {
    // Counted from the tail: r joints from it, of the n - 1 bones behind the head.
    const keep = Math.max(0, Math.min(n0, n1) - 1 - END_BONES);
    return (k) => {
      const r = n0 - k;
      return n1 - (r <= keep ? r : keep + ((r - keep) / Math.max(1, n0 - 1 - keep)) * (n1 - 1 - keep));
    };
  }
  const keep = Math.max(1, Math.min(n0, n1) - END_BONES);
  return (k) => (k <= keep ? k : keep + ((k - keep) / Math.max(1, n0 - keep)) * (n1 - keep));
}
