// @ts-check
// The bone the creature editor draws at each vertebra of the spine (`EditorView.placeSpineOverlay`): a waisted drum with
// raised rims (the centrum), a spine on its back swept towards the tail and a stub to either side, as one closed surface.
// After the bones along the back in Spore's editor, with a real vertebra's parts. Drawn from numbers; no scene state.
import * as THREE from "three";

/** Rings along the bone (its sides), rings on each end's face, and points round it. */
const ALONG = 26;
const FACE = 4;
const ROUND = 44;

/** @param {number} a @param {number} b @param {number} x */
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** A bump of height 1 at 0, `w` wide. @param {number} x @param {number} w */
const bump = (x, w) => Math.exp(-((x / w) ** 2));
/** @param {number} a */
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The bone, its length 1 along x (the tail at +x), its rims 1 across, its back towards +z; its colours are shade alone
 * (white where the bone stands proud, darker in its hollows), to be multiplied by the material's.
 * @returns {THREE.BufferGeometry}
 */
export function vertebraGeometry() {
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const col = [];
  const shade = (/** @type {number} */ k) => col.push(0.5 + 0.5 * k, 0.42 + 0.58 * k, 0.33 + 0.67 * k);
  /** One ring of the skin. @param {number} x @param {number} k its share of the rim's radius (the faces' rings) @param {boolean} side */
  const ring = (x, k, side) => {
    // Rounded rims, a waist between them.
    const rim = smooth(0.5, 0.44, Math.abs(x));
    const waist = smooth(0.4, 0.08, Math.abs(x));
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2; // 0 to the side, a quarter up the back
      const r = (0.455 + 0.045 * rim - 0.115 * waist) * k;
      let y = Math.cos(a) * r;
      let z = Math.sin(a) * r;
      let up = 0;
      let out = 0;
      if (side) {
        up = 0.4 * bump(wrap(a - Math.PI / 2), 0.36) * bump(x - 0.03, 0.23);
        out = 0.2 * (bump(wrap(a - 0.3), 0.34) + bump(wrap(a - Math.PI + 0.3), 0.34)) * bump(x, 0.2);
        y += Math.cos(a) * out;
        z += Math.sin(a) * out * 0.6 + up;
      }
      // The spine on the back leans towards the tail.
      pos.push(x + 0.42 * up, y, z);
      shade(side ? Math.min(1, 1 - 0.62 * waist + 1.7 * up + 2.4 * out) : 0.35 + 0.5 * k);
    }
  };
  const rings = ALONG + 1 + 2 * FACE;
  for (let i = 0; i < FACE; i++) ring(-0.5 + 0.05 * (1 - i / FACE), i / FACE, false);
  for (let i = 0; i <= ALONG; i++) ring(-0.5 + i / ALONG, 1, true);
  for (let i = FACE - 1; i >= 0; i--) ring(0.5 - 0.05 * (1 - i / FACE), i / FACE, false);
  /** @type {number[]} */
  const index = [];
  for (let i = 0; i + 1 < rings; i++)
    for (let j = 0; j < ROUND; j++) {
      const a = i * ROUND + j;
      const b = i * ROUND + ((j + 1) % ROUND);
      index.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
