// @ts-check
// Every cell in view drawn in 3D in a few draw calls: the Cell stage's renderer that scales
// (docs/log/2026-12-17-cell-3d-plan.md, phase 1). Render-only: it never touches simulation state.
//
// How it works:
// - Each frame the CPU writes one row of a float texture per cell: its membrane outline at 64 angles (from
//   `cellOutline`, the same function the 2D renderer traces, so the backends cannot drift), where it is,
//   which way it faces, how it moves, and its colours.
// - Bodies are one instanced draw per layer (cytoplasm, membrane, halo, theca) for every cell: a shared
//   unit grid whose vertices the vertex shader moves onto the cell's outline, deriving normals from
//   neighbouring columns.
// - Parts are instanced by kind across all cells (flagella, basal knobs, cilia, spines, darts, the four
//   pieces of an eye, mouths, the nucleus, organelles). Each instance carries only its cell's row and its
//   own fixed numbers (an angle, a phase); the vertex shader reads the outline and the cell's pose and
//   places it, so flagella beat, cilia sweep and organelles stream on the GPU.
// - The shaders, and the texture's layout they read, are in cell-shaders.js.
// - What never changes for a cell (colours, part angles, counts) is built the first time a key is seen and
//   cached; a frame only copies it. Frames allocate nothing.
//
// Frame: a cell's nose points along +x, its right flank along +z, its back up +y. The play plane's 2D
// (x, y), with y down the screen, is three's (x, z); `depth` is height above the play plane (negative is
// below), so a camera looking down with screen-up along -z sees the cells as the 2D renderer draws them.

import * as THREE from "three";
import { cellOutline } from "../cell-outline.js";
import { COL, COLUMNS, THICK, WIDTH, cellMaterial, haloMaterial, BODY_GLSL, BODY_PLACE, BORE_PLACE, CILIUM_PLACE, DART_PLACE, EYE_BALL_PLACE, EYE_CUP_PLACE, EYE_IRIS_PLACE, EYE_PUPIL_PLACE, EYE_STALK_PLACE, EYE_VERTEX, FLAGELLUM_PLACE, GLAND_PLACE, JET_PLACE, KNOB_PLACE, LIP_PLACE, MANDIBLE_PLACE, MOUTH_VERTEX, NUCLEOLUS_PLACE, NUCLEUS_PLACE, OPENING_PLACE, ORGANELLE_PLACE, ORGANELLE_VERTEX, PART_VERTEX, PATTERN_COLOUR, PATTERN_EMISSIVE, PATTERN_FRAGMENT, RING_HOLE_PLACE, SAC_PLACE, SNOUT_PLACE, SOCKET_PLACE, SPINE_PLACE, STYLET_BULB_PLACE, STYLET_PLACE, TENDRIL_PLACE, POD_PLACE, POD_VERTEX, TENTACLE_PLACE, TENTACLE_VERTEX, MUSCLE_PLACE, MUSCLE_VERTEX, GUT_PLACE, GUT_VERTEX, NERVE_PLACE, THREAD_PLACE, THREAD_VERTEX, THECA_COLOUR, THECA_FRAGMENT, VACUOLE_PLACE } from "./cell-shaders.js";
import { hash01 } from "../procedural.js";
import { eyeAngle, flagellumAngle } from "../../core/cell-layout.js";
import { eyeLook, patchOf } from "../cell-look.js";
import { partScale } from "../tissue-look.js";
import { SPINE_FELT } from "../../core/phenotype.js";
import { PART, isOrgan } from "../../core/cell-kit.js";

/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {import("../cell-outline.js").OutlinePose} OutlinePose */

const TAU = Math.PI * 2;
/** The columns copied from a cell's cached look each frame. */
const STATIC_FROM = COL.base;
const STATIC_COLUMNS = COL.form + 1 - COL.base;
/** On-screen radius, CSS pixels, from which a body is drawn on the finest grid. */
const CLOSE_PIXELS = 40;
/** Frames a cell's cached look is kept after it was last drawn. */
const LOOK_KEEP_FRAMES = 600;
const MOOD_CODES = Object.freeze({ "": 0, happy: 1, hurt: 2, alarm: 3, blink: 4 });

/**
 * How a cell is styled.
 * @typedef {object} CellStyle
 * @property {number} jelly how much of the body is clear: 0 Spore's opaque toy body, 1 a clear protist
 * @property {number} halo brightness of the phase-contrast halo at the membrane's edge
 * @property {boolean} organelles whether the insides are drawn (an opaque body hides them)
 * @property {number} gloss clear coat on the outer surface (the membrane, or an opaque body)
 * @property {number} reflect how much the outer surface reflects its surroundings
 * @property {number} vivid saturation multiplier on the genes' colour
 * @property {number} glow light through the flesh: the body's own colour added as if lit from within, so a
 *   translucent cell keeps its colour where the light does not fall
 */
/**
 * The body styles. `blend` is the Cell stage's look (the user, 2026-12-17): Spore's colours, which pop, in a
 * translucent cell, without Spore's solid, shiny body. The other two are kept for comparison.
 * @type {Readonly<Record<string, CellStyle>>}
 */
export const CELL_STYLES = Object.freeze({
  spore: { jelly: 0, halo: 0.18, organelles: false, gloss: 0.55, reflect: 0.45, vivid: 1, glow: 0 },
  blend: { jelly: 0.4, halo: 0.22, organelles: true, gloss: 0.15, reflect: 0.22, vivid: 1.25, glow: 0.3 },
  microscope: { jelly: 0.85, halo: 0.8, organelles: true, gloss: 0.35, reflect: 0.9, vivid: 1, glow: 0.05 },
});

/**
 * How one cell is drawn this frame: where it is, and how it is posed (the 2D renderer's options, as
 * `CellPoses.lookOf` fills them). Reuse one object across cells; the batch keeps nothing of it.
 * @typedef {OutlinePose & {
 *   x: number, y: number, depth?: number, heading: number,
 *   detail?: "full" | "mid" | "low", pixels?: number, face?: boolean, flagella?: "genes" | "out" | "none",
 *   beat?: number, stroke?: number, gaze?: number, bite?: number, fed?: number,
 *   dartReady?: number, toxinReady?: number, jetPulse?: number, grab?: number, holdX?: number, holdY?: number, holdR?: number, flex?: number, bend?: number, ball?: number, mood?: "" | "happy" | "hurt" | "alarm" | "blink",
 * }} CellBatchPose
 */

/** @param {number} h degrees @param {number} s @param {number} l */
function colour(h, s, l) {
  return new THREE.Color().setHSL((((h % 360) + 360) % 360) / 360, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l)), THREE.SRGBColorSpace);
}

/** Bone colour of spines, lips and flagellum tips: Spore's cream. */
const CREAM = colour(42, 0.55, 0.86);
/** Where a horn leaves its socket, before it pales to cream: Spore's dark-rooted spikes. */
const HORN = colour(24, 0.4, 0.2);

// ---------------------------------------------------------------------------------------------------
// Shared geometry.

/**
 * A closed, indexed ellipsoid grid with one vertex at each pole and no seam, so smooth normals have no
 * crease: rings of `lon` vertices at `lat - 1` latitudes. `aGrid` holds each vertex's outline column (in
 * the 64 columns; -1 at the poles) and polar angle, from which the vertex shader shapes it.
 * @param {number} lon
 * @param {number} lat
 */
function bodyGrid(lon, lat) {
  const count = (lat - 1) * lon + 2;
  const position = new Float32Array(count * 3);
  const grid = new Float32Array(count * 2);
  const put = (/** @type {number} */ v, /** @type {number} */ col, /** @type {number} */ th) => {
    grid[v * 2] = col;
    grid[v * 2 + 1] = th;
    const a = (Math.max(0, col) / COLUMNS) * TAU;
    position.set([Math.cos(a) * Math.sin(th), Math.cos(th) * THICK, Math.sin(a) * Math.sin(th)], v * 3);
  };
  put(0, -1, 0);
  for (let j = 1; j < lat; j++) for (let i = 0; i < lon; i++) put(1 + (j - 1) * lon + i, (i * COLUMNS) / lon, (j / lat) * Math.PI);
  put(count - 1, -1, Math.PI);
  /** @type {number[]} */
  const index = [];
  const at = (/** @type {number} */ j, /** @type {number} */ i) => 1 + (j - 1) * lon + (i % lon);
  for (let i = 0; i < lon; i++) index.push(0, at(1, i + 1), at(1, i));
  for (let j = 1; j < lat - 1; j++) {
    for (let i = 0; i < lon; i++) {
      const a = at(j, i);
      const b = at(j, i + 1);
      const c = at(j + 1, i);
      const d = at(j + 1, i + 1);
      index.push(a, b, c, b, d, c);
    }
  }
  for (let i = 0; i < lon; i++) index.push(count - 1, at(lat - 1, i), at(lat - 1, i + 1));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("aGrid", new THREE.BufferAttribute(grid, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * A tube of `segs + 1` rings of `sides` vertices closed at the tip, for a flagellum: `aTube` holds each
 * vertex's share of the length, its angle round the tube, and 1 for the tip.
 * @param {number} segs
 * @param {number} sides
 */
function tubeGrid(segs, sides) {
  const count = (segs + 1) * sides + 1;
  const tube = new Float32Array(count * 3);
  for (let s = 0; s <= segs; s++) for (let k = 0; k < sides; k++) tube.set([s / segs, (k / sides) * TAU, 0], (s * sides + k) * 3);
  tube.set([1, 0, 1], (count - 1) * 3);
  /** @type {number[]} */
  const index = [];
  for (let s = 0; s < segs; s++) {
    for (let k = 0; k < sides; k++) {
      const a = s * sides + k;
      const b = s * sides + ((k + 1) % sides);
      const d = (s + 1) * sides + k;
      const e = (s + 1) * sides + ((k + 1) % sides);
      index.push(a, d, b, b, d, e);
    }
  }
  for (let k = 0; k < sides; k++) index.push(segs * sides + k, count - 1, segs * sides + ((k + 1) % sides));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aTube", new THREE.BufferAttribute(tube, 3));
  geometry.setIndex(index);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  return geometry;
}

/**
 * A mandible, a unit long: a horny claw that bows out from its root at the origin and hooks back in to the
 * middle line, blunt teeth along its inner edge. `hand` 1 for the right flank's (+z), -1 for the left's.
 * @param {number} hand
 */
function clawGeometry(hand) {
  const rings = 16;
  const sides = 8;
  /** @type {number[]} */
  const position = [];
  /** @type {number[]} */
  const index = [];
  const middle = (/** @type {number} */ t) => [t * 0.96, 0.3 * Math.sin(Math.PI * t * 0.95) - 0.26 * t * t];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const [x, z] = middle(t);
    const [x2, z2] = middle(Math.min(1.02, t + 0.02));
    const len = Math.hypot(x2 - x, z2 - z) || 1;
    // Across the claw, pointing away from the middle line.
    const ax = -(z2 - z) / len;
    const az = (x2 - x) / len;
    const wide = 0.15 * Math.pow(1 - t, 0.7) + 0.006;
    const tooth = t > 0.25 && t < 0.85 ? 0.05 * Math.max(0, Math.sin((t - 0.25) * Math.PI * 10)) * (1 - t * 0.6) : 0;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU;
      const across = Math.cos(a) * wide - (Math.cos(a) < -0.5 ? tooth : 0);
      position.push(x + ax * across, Math.sin(a) * wide * 1.5, (z + az * across) * hand);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let k = 0; k < sides; k++) {
      const a = j * sides + k;
      const b = j * sides + ((k + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      if (hand > 0) index.push(a, b, c, b, d, c);
      else index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Unit geometries shared by every batch, made on first use. */
const unit = (() => {
  /** @type {Record<string, THREE.BufferGeometry> | null} */
  let made = null;
  return () => {
    if (!made) {
      /** @type {THREE.Vector2[]} */
      const profile = [];
      for (let k = 0; k <= 8; k++) profile.push(new THREE.Vector2(1 - 0.45 * (k / 8) ** 2, k / 8));
      made = {
        // Body grids by size on screen: close up, a cell at play zoom, and a small one.
        close: bodyGrid(64, 28),
        full: bodyGrid(40, 18),
        half: bodyGrid(24, 10),
        tube: tubeGrid(18, 7),
        // A gut, fine enough along its length to swell and narrow; and a strand of muscle or nerve.
        coil: tubeGrid(64, 14),
        strand: tubeGrid(48, 6),
        sphere: new THREE.SphereGeometry(1, 20, 14),
        smallSphere: new THREE.SphereGeometry(1, 10, 8),
        // For a cell drawn large by itself, whose eyes would show their corners.
        fineSphere: new THREE.SphereGeometry(1, 48, 32),
        fineCup: new THREE.SphereGeometry(1, 48, 28, 0, TAU, 0, Math.PI * 0.62),
        // Base at the origin, pointing up +y, so a basis aims it along any direction.
        cone: new THREE.ConeGeometry(1, 1, 14, 8).translate(0, 0.5, 0),
        clawRight: clawGeometry(1),
        clawLeft: clawGeometry(-1),
        // A siphon: a bulb drawn in to a neck and flared to a lip, a unit wide and tall.
        siphon: new THREE.LatheGeometry([[0.62, 0], [0.95, 0.14], [1, 0.28], [0.9, 0.45], [0.62, 0.62], [0.52, 0.72], [0.6, 0.84], [0.86, 0.95], [0.9, 0.99], [0.8, 1], [0.62, 0.97]].map(([x, y]) => new THREE.Vector2(x, y)), 18),
        hair: new THREE.CylinderGeometry(0.3, 1, 1, 5, 4).translate(0, 0.5, 0),
        // An eye's stalk: from its root at the origin up +y, a little waisted.
        stem: new THREE.LatheGeometry([[1.25, 0], [0.95, 0.15], [0.74, 0.45], [0.7, 0.75], [0.8, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 10),
        capsule: new THREE.CapsuleGeometry(1, 2, 4, 8),
        cup: new THREE.SphereGeometry(1, 16, 10, 0, TAU, 0, Math.PI * 0.62),
        torus: new THREE.TorusGeometry(1, 0.28, 8, 20),
        // A snout's profile, a unit long and a unit wide; each cell's is scaled to its reach.
        snout: new THREE.LatheGeometry(profile, 18),
      };
    }
    return made;
  };
})();

// ---------------------------------------------------------------------------------------------------
// Instances.

/**
 * One instance list: the instances of one kind of part for every cell this frame, each `stride` floats
 * (the first its cell's row), fed to every mesh drawn from it.
 */
class InstanceList {
  /**
   * @param {number} stride 4 or 8
   * @param {number} capacity
   */
  constructor(stride, capacity) {
    this.stride = stride;
    this.count = 0;
    /** @type {THREE.Mesh[]} */
    this.meshes = [];
    this.alloc(Math.max(1, capacity));
  }

  /** @param {number} capacity */
  alloc(capacity) {
    const old = this.array;
    this.array = new Float32Array(capacity * this.stride);
    if (old) this.array.set(old.subarray(0, this.count * this.stride));
    this.capacity = capacity;
    this.buffer = new THREE.InstancedInterleavedBuffer(this.array, this.stride);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.attributes = [new THREE.InterleavedBufferAttribute(this.buffer, 4, 0)];
    if (this.stride === 8) this.attributes.push(new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    for (const mesh of this.meshes) this.attach(/** @type {THREE.InstancedBufferGeometry} */ (mesh.geometry));
  }

  /** @param {THREE.InstancedBufferGeometry} geometry */
  attach(geometry) {
    geometry.setAttribute("aI0", this.attributes[0]);
    if (this.attributes[1]) geometry.setAttribute("aI1", this.attributes[1]);
    // three caches how many instances the attributes hold the first time it binds them.
    /** @type {any} */ (geometry)._maxInstanceCount = undefined;
  }

  /**
   * A mesh drawn from this list.
   * @param {THREE.BufferGeometry} base its unit geometry, shared
   * @param {THREE.Material} material
   * @param {number} [renderOrder]
   */
  mesh(base, material, renderOrder = 0) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    for (const name of Object.keys(base.attributes)) geometry.setAttribute(name, base.attributes[name]);
    geometry.boundingSphere = base.boundingSphere ?? new THREE.Sphere(new THREE.Vector3(), 1);
    geometry.instanceCount = 0;
    this.attach(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.visible = false;
    this.meshes.push(mesh);
    return mesh;
  }

  /** @param {number} n */
  reserve(n) {
    if (this.count + n > this.capacity) this.alloc(Math.max(this.count + n, this.capacity * 2));
  }

  /**
   * Add one instance carrying only its row.
   * @param {number} row
   */
  pushRow(row) {
    this.reserve(1);
    const at = this.count * this.stride;
    this.array.fill(0, at, at + this.stride);
    this.array[at] = row;
    this.count++;
  }

  /**
   * Add a cell's cached instances, setting their row.
   * @param {Float32Array} chunk whole instances, rows unset
   * @param {number} row
   */
  push(chunk, row) {
    const n = chunk.length / this.stride;
    if (n === 0) return;
    this.reserve(n);
    const at = this.count * this.stride;
    this.array.set(chunk, at);
    for (let k = 0; k < n; k++) this.array[at + k * this.stride] = row;
    this.count += n;
  }

  /** Hand this frame's instances to the GPU. */
  flush() {
    for (const mesh of this.meshes) {
      /** @type {THREE.InstancedBufferGeometry} */ (mesh.geometry).instanceCount = this.count;
      mesh.visible = this.count > 0;
    }
    if (this.count > 0) this.buffer.needsUpdate = true;
  }

  dispose() {
    for (const mesh of this.meshes) mesh.geometry.dispose();
  }
}

/** How far apart the three horns of a spike fan (radians), and how the outer two stand to the middle one. */
const SPIKE_FAN = 0.2;
const SIDE_HORN = 0.5;
/** A filter mouth's tendrils: which side of its middle each stands, for a grazer and for a mixed feeder. */
const GRAZER_TENDRILS = Object.freeze([-1.6, -0.95, -0.35, 0.35, 0.95, 1.6]);
const MIXED_TENDRILS = Object.freeze([-1.4, -0.6, 0.6, 1.4]);
/** Muscle fibres a copy is: three along the flank, then seven hoops across (see `MUSCLE_VERTEX`). */
const MUSCLE_STRANDS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
/** A brain's two lobes, and the threads that run from it: two cords to the tail and two pairs to the skin. */
const NERVE_LOBES = Object.freeze([-1, 1]);
const NERVE_THREADS = Object.freeze([0, 1, 2, 3, 4, 5]);
/** Share of a tissue body's cells that show: those of its upper side, the rest lying under them; and the most drawn. */
const TISSUE_DRAWN = 0.2;
const TISSUE_MOST = 170;
/** Half the arc a dart sac's darts are docked across. */
const DART_FAN = 0.42;

/**
 * What never changes for a cell, worked out once: its texture columns from `COL.base` on, and each part
 * kind's instances (rows unset).
 * @typedef {object} CellLook
 * @property {Phenotype} p
 * @property {number} seed
 * @property {number} seen the frame it was last drawn
 * @property {Float32Array} params
 * @property {number} glance the eyes' glance phase
 * @property {Float32Array} flagellaGenes flagella where the genes put them
 * @property {Float32Array} flagellaOut flagella pointing straight out, as a colony's members beat them
 * @property {Float32Array} cilia
 * @property {Float32Array} spines
 * @property {Float32Array} darts
 * @property {Float32Array} eyes
 * @property {Float32Array} sacs dart sacs
 * @property {Float32Array} rings filter mouths' lips
 * @property {Float32Array} tendrils their feeding tendrils
 * @property {Float32Array} snouts jaws, each [row, angle, how far it reaches, unused]
 * @property {Float32Array} clawsRight their mandibles, by side
 * @property {Float32Array} clawsLeft
 * @property {Float32Array} glands toxin glands and their blisters
 * @property {Float32Array} jets
 * @property {Float32Array} stylets
 * @property {Float32Array} pods an arm a copy
 * @property {Float32Array} tentacles three arms a copy
 * @property {Float32Array} muscles
 * @property {Float32Array} guts
 * @property {Float32Array} nerves a brain's lobes
 * @property {Float32Array} threads its nerves
 * @property {number} tissue a tissue body's cells as drawn, 0 for a lone cell
 * @property {Float32Array} vacuole
 * @property {Float32Array} organelles
 * @property {boolean} theca
 */

/**
 * One kind's placed copies, for laying out its instances: where each sits, its size, turn and level.
 * @param {Phenotype} p
 * @param {number} kind
 * @returns {{ a: number, size: number, turn: number, level: number }[] | null} null for a cell without a plan
 */
function copiesOf(p, kind) {
  const angles = p.partAngles?.[kind];
  if (!angles) return null;
  // On a body of many cells the parts it wears are small and fine; its organs are its own flesh.
  const scale = isOrgan(kind) ? 1 : partScale(p);
  const level = Math.max(1, p.partLevels?.[kind] ?? 1);
  return Array.from(angles, (a, k) => ({ a, size: (p.partSizes?.[kind][k] ?? 1) * scale, turn: p.partTurns?.[kind][k] ?? 0, level }));
}

/** A kind's copies as they are drawn when a cell has no plan of its own: ordinary ones at these angles. */
const plainAt = (/** @type {ArrayLike<number>} */ angles) => Array.from(angles, (a) => ({ a, size: 1, turn: 0, level: 1 }));

/**
 * Part instances as their shaders read them, eight numbers each: the row (unset), the angle, two of the
 * kind's own, then the copy's size, turn and level, and one more of the kind's own.
 * @param {{ a: number, y?: number, z?: number, size: number, turn: number, level: number, w?: number }[]} items
 */
function pack(items) {
  const out = new Float32Array(items.length * 8);
  items.forEach((it, k) => out.set([0, it.a, it.y ?? 0, it.z ?? 0, it.size, it.turn, it.level, it.w ?? 0], k * 8));
  return out;
}

/**
 * @param {Phenotype} p
 * @param {number} seed
 * @param {CellStyle} style
 * @returns {CellLook}
 */
function buildLook(p, seed, style) {
  const r = p.radius;
  const params = new Float32Array(STATIC_COLUMNS * 4);
  /** @param {number} col @param {THREE.Color} c @param {number} w */
  const put = (col, c, w) => params.set([c.r, c.g, c.b, w], (col - STATIC_FROM) * 4);
  const base = colour(p.hue, p.saturation * style.vivid, p.lightness + 0.02);
  // A wall makes the cell more opaque, as the 2D theca is duller and more solid.
  const clear = style.jelly * (1 - 0.6 * Math.min(1, p.armour * 1.2));
  put(COL.base, base, 1 - 0.55 * clear);
  const pattern = p.pattern === "stripes" ? 1 : p.pattern === "spots" ? 2 : 0;
  put(COL.pattern, colour(p.patternHue, Math.min(1, p.saturation + 0.1), p.lightness < 0.5 ? p.lightness + 0.22 : p.lightness - 0.24), pattern);
  put(COL.rim, colour(p.hue, p.saturation * 0.6, 0.8), p.armour >= 0.35 ? Math.min(1, (p.armour - 0.35) * 2.5) : 0);
  params.set([p.patternScale, hash01(seed, 9) * 50, r * (1.8 + p.swimThrust * 0.3), 0], (COL.look - STATIC_FROM) * 4);
  put(COL.membrane, colour(p.hue, p.saturation * style.vivid * 0.85, Math.min(0.88, p.lightness + 0.15)), 0);
  put(COL.dark, colour(p.hue, p.saturation * 0.9, Math.max(p.lightness * 0.6, p.lightness - 0.2)), 0.32 + 0.5 * (p.armour - 0.62));
  put(COL.iris, colour(p.patternHue + 180, 0.55, 0.45), hash01(seed, 31) * 40);
  put(COL.hole, colour(p.hue, p.saturation * 0.8, Math.max(0.06, p.lightness * 0.25)), 0);
  put(COL.theca, colour(p.hue + 15, p.saturation * 0.35, Math.min(0.78, p.lightness + 0.12)), 0);
  put(COL.seam, colour(p.hue, p.saturation * 0.8, Math.max(0.08, p.lightness * 0.3)), 0);
  const widths = p.shape?.widths ?? [1, 1, 1, 1, 1];
  params.set([widths[0], widths[1], widths[2], widths[3]], (COL.form - STATIC_FROM) * 4);

  // Flagella: angle, phase and how far forward each pulls from (1 pulls from the nose).
  /** @param {boolean} out */
  const flagella = (out) => {
    const count = p.flagellaCount;
    const f = out ? 1 : p.flagellaAt;
    const placed = out ? null : copiesOf(p, PART.flagellum);
    const all = placed ?? plainAt(Array.from({ length: count }, (_, k) => flagellumAngle(k, count, f)));
    return pack(
      all.map((c, k) => {
        const a = Math.atan2(Math.sin(c.a), Math.cos(c.a));
        return { ...c, a, y: k * 1.7 + hash01(seed, 20 + k) * 3, z: out ? 1 : placed ? 1 - Math.abs(a) / Math.PI : f };
      }),
    );
  };

  // Cilia in patches where the body plan places them (a cell without one, all round): each a comb of a few long lashes,
  // or a fringe where it lives by them (`patchOf`).
  const patches = copiesOf(p, PART.cilia);
  const patch = patchOf(p);
  /** @type {{ a: number, size: number, turn: number, level: number, y: number, z: number, w: number }[]} */
  const lashes = [];
  if (p.ciliaDensity > 0.04) {
    for (const c of patches ?? plainAt([0.8, -0.8, 2.3, -2.3])) {
      const wide = Math.sqrt(c.size / partScale(p));
      const n = Math.max(2, Math.round(patch.lashes * wide));
      for (let row = 0; row < patch.rows; row++) {
        for (let s = 0; s < n; s++) {
          const off = patch.half * wide * ((2 * s + 1 + row) / n - 1);
          // A comb's lashes stand nearly side by side, raked back; a fringe's fan out with the membrane.
          const rake = (1 - patch.fringe) * (0.3 * Math.sign(Math.sin(c.a)) - 0.45 * off);
          lashes.push({ ...c, a: c.a + off, turn: c.turn + rake, y: row, z: s, w: patch.length });
        }
      }
    }
  }
  const cilia = pack(lashes);

  const blunt = p.spines < SPINE_FELT;
  const hornLength = blunt ? r * 0.16 : r * (0.4 + p.spines * 0.6);
  const hornWidth = r * (blunt ? 0.075 : 0.11);
  /** @type {{ a: number, y: number, z: number, size: number, turn: number, level: number, w: number }[]} */
  const horns = [];
  const spikes = copiesOf(p, PART.spike);
  if (spikes) {
    // Each spike one tall horn and a shorter one either side of it.
    if (p.spines > 0) {
      for (const c of spikes) {
        for (const k of [0, 1, -1]) {
          const share = k === 0 ? 1 : SIDE_HORN;
          const grown = 0.35 + 0.65 * c.size;
          horns.push({ ...c, a: c.a + k * SPIKE_FAN * Math.sqrt(c.size), y: hornWidth * (k === 0 ? 1 : 0.75) * grown, z: hornLength * share * c.size, turn: c.turn + k * 0.12, w: k });
        }
      }
    }
  } else if (p.spineCount > 0) {
    const perSide = Math.max(1, Math.round(p.spineCount / 2));
    const span = p.spineTo - p.spineFrom;
    for (const side of [1, -1]) {
      for (let k = 0; k < perSide; k++) {
        const t = perSide === 1 ? 0.5 : k / (perSide - 1);
        const a = side * (p.spineFrom + span * (span > 3.1 ? (k + 0.5) / perSide : t));
        if (side < 0 && Math.abs(Math.sin(a)) < 0.05) continue;
        horns.push({ a, y: hornWidth * 0.8, z: hornLength * 0.8, size: 1, turn: 0, level: 1, w: 0 });
      }
    }
  }
  const spines = pack(horns);

  // Darts held in each sac, fanned across its arc (a cell without a plan, all round).
  const sacs = p.darts > 0 ? copiesOf(p, PART.dart) : [];
  /** @type {{ a: number, size: number, turn: number, level: number }[]} */
  const held = [];
  if (sacs) {
    const per = Math.round(3 + p.darts * 4);
    for (const c of sacs) for (let d = 0; d < per; d++) held.push({ ...c, a: c.a + DART_FAN * Math.sqrt(c.size) * ((2 * d + 1) / per - 1) });
  } else {
    const n = Math.round(6 + p.darts * 10);
    held.push(...plainAt(Array.from({ length: n }, (_, d) => ((d + 0.5) / n) * TAU)));
  }
  const darts = pack(held.map((h, d) => ({ ...h, y: d, z: held.length })));

  const seeing = copiesOf(p, PART.eye) ?? plainAt(Array.from({ length: p.eyeCount }, (_, k) => eyeAngle(k, p.eyeCount, p.eyeSpread)));
  const eyes = pack(
    seeing.map((c) => {
      const { grown, stalk } = eyeLook(p, c.a);
      return { ...c, y: Math.abs(Math.sin(c.a)) < 0.05 ? 1 : 0, z: p.eyeSize * grown, w: stalk };
    }),
  );

  // Mouths where the body plan puts them: a filter mouth a lipped ring with feeding tendrils (more of them on
  // a grazer), a jaw a stub with two mandibles. A cell without a plan has one, at the nose, as its diet makes it.
  const reach = r * (0.24 + 0.25 * (p.gape / p.radius - 0.9));
  const filters = copiesOf(p, PART.filter) ?? plainAt(p.diet < 0.7 ? [0] : []);
  const jaws = copiesOf(p, PART.jaw) ?? plainAt(p.diet < 0.7 ? [] : [0]);
  const sides = p.diet < 0.35 ? GRAZER_TENDRILS : MIXED_TENDRILS;
  const glands = p.toxin > 0 ? (copiesOf(p, PART.toxin) ?? []) : [];
  const claws = (/** @type {number} */ hand) => pack(jaws.map((c) => ({ ...c, y: reach, z: hand })));

  // A tissue body (past the single-cell limit, `src/core/tissue.js`) shows its cells inside its one smooth
  // outline, each with a nucleus of its own (`tissueAt` in cell-shaders.js), in place of one cell's nucleus
  // and vacuole; and its organs, which no lone cell has.
  const tissue = (p.cells ?? 1) > 1 ? Math.min(TISSUE_MOST, /** @type {number} */ (p.cells) * TISSUE_DRAWN) : 0;
  const organ = (/** @type {number} */ kind) => (tissue > 0 ? (copiesOf(p, kind) ?? []) : []);
  const vacuole = tissue > 0 ? new Float32Array(0) : new Float32Array([0, 0.3 + hash01(seed, 9) * 0.15, hash01(seed, 8), p.jet]);

  // Insides: chloroplasts, carotenoid droplets, food vacuoles (red for a hunter), toxin vesicles.
  const kinds = [
    [p.photo > 0 ? Math.round(5 + p.photo * 12) : 0, 0],
    [p.sunShield > 0 ? Math.round(3 + p.sunShield * 6) : 0, 1],
    [tissue > 0 ? 0 : 4, p.diet > 0.6 ? 4 : 2],
    [p.toxin > 0 ? Math.round(3 + p.toxin * 6) : 0, 3],
  ];
  const total = kinds.reduce((s, [n]) => s + n, 0);
  const organelles = new Float32Array(total * 8);
  let n = 0;
  for (const [count, kind] of kinds) {
    for (let k = 0; k < count; k++) {
      const size = kind === 0 ? 0.1 : kind === 3 ? 0.12 : 0.07 + hash01(seed, 120 + n) * 0.05;
      organelles.set([0, hash01(seed, 40 + n) * TAU, 0.35 + hash01(seed, 80 + n) * 0.45, size, kind, (hash01(seed, 160 + n) - 0.5) * 0.5, 0, 0], n * 8);
      n++;
    }
  }

  return {
    p,
    seed,
    seen: 0,
    params,
    glance: hash01(seed, 5) * 10,
    flagellaGenes: flagella(false),
    flagellaOut: flagella(true),
    cilia,
    spines,
    darts,
    eyes,
    sacs: pack(sacs ?? []),
    rings: pack(filters),
    tendrils: pack(filters.flatMap((c) => sides.map((side, k) => ({ ...c, y: side, z: k * 1.9 + hash01(seed, 60 + k) * 2 })))),
    snouts: pack(jaws.map((c) => ({ ...c, y: reach }))),
    clawsRight: claws(1),
    clawsLeft: claws(-1),
    glands: pack(glands.flatMap((c) => Array.from({ length: c.level }, (_, n) => ({ ...c, y: n })))),
    jets: pack(p.jet > 0 ? (copiesOf(p, PART.jet) ?? []) : []),
    stylets: pack(copiesOf(p, PART.stylet) ?? []),
    pods: pack((p.pseudopods > 0 ? (copiesOf(p, PART.pod) ?? []) : []).map((c, k) => ({ ...c, y: hash01(seed, 170 + k) * TAU }))),
    tentacles: pack(organ(PART.tentacle).flatMap((c, k) => [-1, 0, 1].map((arm) => ({ ...c, y: arm, z: arm * 1.7 + k * 2.3 + hash01(seed, 70 + k) * 3 })))),
    muscles: pack(organ(PART.muscle).flatMap((c) => MUSCLE_STRANDS.map((n) => ({ ...c, y: n })))),
    // From the first mouth to where the plan places it (a body with no mouth, a picture, from the other side).
    guts: pack(organ(PART.gut).map((c) => ({ ...c, y: jaws[0]?.a ?? filters[0]?.a ?? c.a + Math.PI }))),
    nerves: pack(organ(PART.nerve).flatMap((c) => NERVE_LOBES.map((n) => ({ ...c, y: n })))),
    threads: pack(organ(PART.nerve).flatMap((c) => NERVE_THREADS.map((n) => ({ ...c, y: n })))),
    tissue,
    vacuole,
    organelles,
    theca: p.armour >= 0.62,
  };
}

// ---------------------------------------------------------------------------------------------------
// The batch.

/**
 * Every cell of a scene, drawn in a fixed number of draw calls. Each frame: `begin`, `add` each cell in
 * view, `end`; add `group` to a scene once.
 */
export class CellBatch {
  /**
   * @param {{ style?: CellStyle, capacity?: number, fadable?: boolean, fine?: boolean }} [options] `fine` for a cell shown large by itself; `fadable` lets `fade` dim
   *   every cell of the batch at once (all its materials are then drawn as transparent)
   */
  constructor(options = {}) {
    this.style = options.style ?? CELL_STYLES.blend;
    this.fine = options.fine ?? false;
    /** How much of each cell shows, 0..1 (see `fade`). */
    this.opacity = 1;
    /** The batch's meshes; place it in a scene, and move it to move every cell. */
    this.group = new THREE.Group();
    /** Cells added this frame. */
    this.count = 0;
    this.frame = 0;
    this.time = 0;
    /** @type {Map<number, CellLook>} */
    this.looks = new Map();
    this.outline = new Float64Array(COLUMNS * 2);
    /** @type {THREE.DataTexture | null} */
    this.texture = null;
    this.data = new Float32Array(0);
    this.rows = 0;
    /** Uniforms shared by every material of the batch. */
    this.uniforms = {
      uCells: { value: /** @type {THREE.DataTexture | null} */ (null) },
      uTime: { value: 0 },
      uCream: { value: CREAM },
    };
    this.ensureRows(Math.max(1, options.capacity ?? 64));
    /** @type {THREE.Material[]} */
    this.materials = [];
    this.build();
    /** Each material's own opacity (a halo's strength), which `fade` scales. */
    this.baseOpacity = this.materials.map((m) => (m instanceof THREE.ShaderMaterial ? m.uniforms.uStrength.value : m.opacity));
    if (options.fadable) for (const m of this.materials) m.transparent = true;
    this.fadable = options.fadable ?? false;
  }

  /**
   * Dim every cell of the batch, as a layer of water sinking out of sight or rising into view: 1 drawn as
   * built, 0 hidden. Only a fadable batch fades.
   * @param {number} opacity 0..1
   */
  fade(opacity) {
    if (!this.fadable || opacity === this.opacity) return;
    this.opacity = opacity;
    this.materials.forEach((m, k) => {
      if (m instanceof THREE.ShaderMaterial) m.uniforms.uStrength.value = this.baseOpacity[k] * opacity;
      else m.opacity = this.baseOpacity[k] * opacity;
    });
    this.group.visible = opacity > 0.002;
  }

  /** @param {number} rows */
  ensureRows(rows) {
    if (rows <= this.rows) return;
    const next = Math.max(rows, this.rows * 2);
    const data = new Float32Array(WIDTH * next * 4);
    data.set(this.data);
    const texture = new THREE.DataTexture(data, WIDTH, next, THREE.RGBAFormat, THREE.FloatType);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    this.texture?.dispose();
    this.texture = texture;
    this.data = data;
    this.rows = next;
    this.uniforms.uCells.value = texture;
  }

  /** The instance lists and their meshes, one draw call each. */
  build() {
    const style = this.style;
    const g = unit();
    const u = this.uniforms;
    /** @param {THREE.Material} m */
    const own = (m) => (this.materials.push(m), m);
    const clearBody = style.jelly > 0;

    // Bodies, at three grid sizes: close up, full detail, and the rest.
    /** @type {{ body: InstanceList, halo: InstanceList, theca: InstanceList }[]} */
    this.bodies = [];
    const bodyVertex = BODY_GLSL;
    const cytoplasm = own(
      cellMaterial(
        "cytoplasm",
        {
          roughness: 0.5,
          metalness: 0,
          // A clear cell's gloss is on its membrane; an opaque one's on the body itself.
          clearcoat: clearBody ? 0 : style.gloss,
          clearcoatRoughness: 0.3,
          sheen: clearBody ? 0.15 : 0.35,
          sheenColor: new THREE.Color(0.85, 0.85, 0.85),
          sheenRoughness: 0.6,
          transparent: clearBody,
          envMapIntensity: clearBody ? style.reflect * 0.5 : style.reflect,
        },
        { ...u, uInflate: { value: clearBody ? 0.92 : 1 }, uGlow: { value: style.glow } },
        { place: BODY_PLACE, vertex: bodyVertex, fragment: PATTERN_FRAGMENT, colour: PATTERN_COLOUR, emissive: PATTERN_EMISSIVE },
      ),
    );
    // A clear cell is two layers, as the 2D cell is drawn: a coloured cytoplasm inside a clear, glossy
    // membrane tinted with the cell's own colour.
    const membrane = clearBody
      ? own(
          cellMaterial(
            "membrane",
            { roughness: 0.3, clearcoat: style.gloss, clearcoatRoughness: 0.25, transparent: true, opacity: 0.2 + 0.25 * (1 - style.jelly), depthWrite: false, envMapIntensity: style.reflect },
            { ...u, uInflate: { value: 1 }, uGlow: { value: style.glow * 0.5 } },
            {
              place: BODY_PLACE,
              vertex: bodyVertex,
              fragment: "uniform float uGlow;",
              colour: `diffuseColor.rgb = cellTexel(int(vRow + 0.5), ${COL.membrane}).rgb;`,
              emissive: `totalEmissiveRadiance += cellTexel(int(vRow + 0.5), ${COL.base}).rgb * uGlow;`,
            },
          ),
        )
      : null;
    const halo = own(haloMaterial({ ...u, uInflate: { value: 1.05 } }, style.halo));
    const theca = own(
      cellMaterial(
        "theca",
        { roughness: 0.62, clearcoat: 0.25, transparent: true, depthWrite: false, envMapIntensity: 0.5 },
        { ...u, uInflate: { value: 1.025 } },
        { place: BODY_PLACE, vertex: bodyVertex, fragment: THECA_FRAGMENT, colour: THECA_COLOUR, emissive: "" },
      ),
    );
    for (const grid of [g.close, g.full, g.half]) {
      const lists = { body: new InstanceList(4, 64), halo: new InstanceList(4, 64), theca: new InstanceList(4, 16) };
      this.group.add(lists.body.mesh(grid, cytoplasm, 0));
      if (membrane) this.group.add(lists.body.mesh(grid, membrane, 1));
      this.group.add(lists.theca.mesh(grid, theca, 1));
      this.group.add(lists.halo.mesh(grid, halo, 2));
      this.bodies.push(lists);
    }

    const partSkin = { roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.4, envMapIntensity: 0.5 };
    const bone = { roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25, envMapIntensity: 0.6 };
    const part = (/** @type {string} */ key, /** @type {THREE.MeshPhysicalMaterialParameters} */ params, /** @type {string} */ place, /** @type {string} */ vertex = "", /** @type {Record<string, THREE.IUniform>} */ extra = {}) =>
      own(cellMaterial(key, params, { ...u, ...extra }, { place, vertex }));
    // A placed part: its instances carry its size, turn and level too.
    const placed = (/** @type {string} */ key, /** @type {THREE.MeshPhysicalMaterialParameters} */ params, /** @type {string} */ place, /** @type {string} */ vertex = "", /** @type {Record<string, THREE.IUniform>} */ extra = {}) =>
      part(key, params, place, `${PART_VERTEX}\n${vertex}`, extra);
    const horn = { uHorn: { value: HORN } };

    this.flagella = new InstanceList(8, 64);
    this.group.add(this.flagella.mesh(g.tube, placed("flagellum", { roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.5 }, FLAGELLUM_PLACE, "attribute vec3 aTube;")));
    this.group.add(this.flagella.mesh(g.smallSphere, placed("knob", partSkin, KNOB_PLACE)));

    this.cilia = new InstanceList(8, 1024);
    this.group.add(this.cilia.mesh(g.hair, placed("cilium", partSkin, CILIUM_PLACE)));

    this.spines = new InstanceList(8, 128);
    this.group.add(this.spines.mesh(g.cone, placed("spine", bone, SPINE_PLACE, "uniform vec3 uHorn;", horn)));
    this.group.add(this.spines.mesh(g.smallSphere, placed("socket", partSkin, SOCKET_PLACE)));

    this.sacs = new InstanceList(8, 64);
    this.group.add(this.sacs.mesh(g.sphere, placed("sac", { roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false, envMapIntensity: 0.7 }, SAC_PLACE, "uniform vec3 uSac;", { uSac: { value: colour(196, 0.7, 0.66) } })));
    this.darts = new InstanceList(8, 128);
    this.group.add(
      this.darts.mesh(
        g.capsule,
        placed("dart", { roughness: 0.3, metalness: 0, envMapIntensity: 0.4 }, DART_PLACE, "uniform vec3 uDartLoaded, uDartSpent, uDartGlow;", {
          uDartLoaded: { value: new THREE.Color("#e8fbff") },
          uDartSpent: { value: new THREE.Color("#8fa6ad") },
          uDartGlow: { value: new THREE.Color("#6fd3ff").multiplyScalar(0.6) },
        }),
      ),
    );

    this.eyes = new InstanceList(8, 64);
    const eyeUniforms = { uWhite: { value: new THREE.Color(0xf6f8f2) }, uPupil: { value: new THREE.Color(0x0b1418) } };
    const eyeVertex = `uniform vec3 uWhite, uPupil;\n${EYE_VERTEX}`;
    const [cup, ball, small] = this.fine ? [g.fineCup, g.fineSphere, g.fineSphere] : [g.cup, g.sphere, g.smallSphere];
    this.group.add(this.eyes.mesh(g.stem, placed("eye-stalk", partSkin, EYE_STALK_PLACE, eyeVertex, eyeUniforms)));
    this.group.add(this.eyes.mesh(cup, placed("eye-cup", { roughness: 0.5, side: THREE.DoubleSide }, EYE_CUP_PLACE, eyeVertex, eyeUniforms)));
    this.group.add(this.eyes.mesh(ball, placed("eye-ball", { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.8 }, EYE_BALL_PLACE, eyeVertex, eyeUniforms)));
    this.group.add(this.eyes.mesh(small, placed("eye-iris", { roughness: 0.4 }, EYE_IRIS_PLACE, eyeVertex, eyeUniforms)));
    this.group.add(this.eyes.mesh(small, placed("eye-pupil", { roughness: 0.2 }, EYE_PUPIL_PLACE, eyeVertex, eyeUniforms)));

    const hole = { roughness: 0.7 };
    this.rings = new InstanceList(8, 32);
    this.group.add(this.rings.mesh(g.torus, placed("lip", bone, LIP_PLACE, MOUTH_VERTEX)));
    this.group.add(this.rings.mesh(g.sphere, placed("ring-hole", hole, RING_HOLE_PLACE, MOUTH_VERTEX)));
    this.tendrils = new InstanceList(8, 64);
    this.group.add(this.tendrils.mesh(g.tube, placed("tendril", { roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.5 }, TENDRIL_PLACE, "attribute vec3 aTube;")));
    this.snouts = new InstanceList(8, 32);
    this.group.add(this.snouts.mesh(g.snout, placed("snout", partSkin, SNOUT_PLACE, MOUTH_VERTEX)));
    this.group.add(this.snouts.mesh(g.sphere, placed("opening", hole, OPENING_PLACE, MOUTH_VERTEX)));
    this.clawsRight = new InstanceList(8, 32);
    this.clawsLeft = new InstanceList(8, 32);
    const mandible = placed("mandible", bone, MANDIBLE_PLACE, `uniform vec3 uHorn;\n${MOUTH_VERTEX}`, horn);
    this.group.add(this.clawsRight.mesh(g.clawRight, mandible));
    this.group.add(this.clawsLeft.mesh(g.clawLeft, mandible));

    this.glands = new InstanceList(8, 64);
    this.group.add(
      this.glands.mesh(
        g.sphere,
        placed("gland", { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 0.6 }, GLAND_PLACE, "uniform vec3 uGland, uGlandGlow;", {
          uGland: { value: colour(285, 0.55, 0.5) },
          uGlandGlow: { value: colour(290, 0.7, 0.35) },
        }),
      ),
    );
    const glow = { uJetGlow: { value: new THREE.Color("#bff4ff") } };
    this.jets = new InstanceList(8, 32);
    this.group.add(this.jets.mesh(g.siphon, placed("jet", partSkin, JET_PLACE, "uniform vec3 uJetGlow;", glow)));
    this.group.add(this.jets.mesh(g.smallSphere, placed("bore", hole, BORE_PLACE, "uniform vec3 uJetGlow;", glow)));

    this.stylets = new InstanceList(8, 32);
    this.group.add(this.stylets.mesh(g.cone, placed("stylet", bone, STYLET_PLACE, "uniform vec3 uHorn;", horn)));
    this.group.add(this.stylets.mesh(g.smallSphere, placed("stylet-bulb", partSkin, STYLET_BULB_PLACE)));
    this.pods = new InstanceList(8, 32);
    this.group.add(this.pods.mesh(g.tube, placed("pod", { roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3, envMapIntensity: 0.6 }, POD_PLACE, POD_VERTEX)));
    this.tentacles = new InstanceList(8, 32);
    this.group.add(this.tentacles.mesh(g.tube, placed("tentacle", { roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.5 }, TENTACLE_PLACE, TENTACLE_VERTEX)));
    // Organs are clear, as the whole of so small an animal is: seen through its skin and through one another.
    const clear = (/** @type {number} */ opacity) => ({ roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.35, transparent: true, opacity, depthWrite: false });
    this.guts = new InstanceList(8, 16);
    this.group.add(this.guts.mesh(g.coil, placed("gut", clear(0.85), GUT_PLACE, GUT_VERTEX), 0.5));
    this.muscles = new InstanceList(8, 64);
    this.group.add(this.muscles.mesh(g.strand, placed("muscle", clear(0.7), MUSCLE_PLACE, MUSCLE_VERTEX), 0.6));
    this.threads = new InstanceList(8, 32);
    this.group.add(this.threads.mesh(g.strand, placed("nerve-thread", clear(0.75), THREAD_PLACE, THREAD_VERTEX), 0.7));
    this.nerves = new InstanceList(8, 16);
    this.group.add(this.nerves.mesh(g.smallSphere, placed("nerve", clear(0.9), NERVE_PLACE), 0.8));

    // Insides, seen through the jelly.
    this.insides = style.organelles && clearBody;
    this.nuclei = new InstanceList(4, 64);
    this.organelles = new InstanceList(8, 1024);
    if (this.insides) {
      const insideUniforms = { uNucleus: { value: colour(205, 0.35, 0.62) }, uNucleolus: { value: colour(215, 0.4, 0.35) }, uVacuole: { value: new THREE.Color("#e1faff") } };
      const insideVertex = "uniform vec3 uNucleus, uNucleolus, uVacuole;";
      this.group.add(this.nuclei.mesh(g.sphere, part("nucleus", { roughness: 0.5 }, NUCLEUS_PLACE, insideVertex, insideUniforms)));
      this.group.add(this.nuclei.mesh(g.smallSphere, part("nucleolus", { roughness: 0.5 }, NUCLEOLUS_PLACE, insideVertex, insideUniforms)));
      this.group.add(this.nuclei.mesh(g.smallSphere, part("vacuole", { roughness: 0.2, clearcoat: 0.6 }, VACUOLE_PLACE, insideVertex, insideUniforms)));
      this.group.add(
        this.organelles.mesh(
          g.smallSphere,
          part("organelle", { roughness: 0.45 }, ORGANELLE_PLACE, ORGANELLE_VERTEX, {
            // Chloroplast, carotenoid, food (a grazer's), toxin, food (a hunter's).
            uOrganelle: { value: [colour(110, 0.6, 0.38), colour(32, 0.85, 0.55), colour(48, 0.55, 0.6), colour(285, 0.55, 0.5), colour(10, 0.55, 0.42)] },
          }),
        ),
      );
    }
    /** Every list, to clear and flush. */
    this.lists = [...this.bodies.flatMap((b) => [b.body, b.halo, b.theca]), this.flagella, this.cilia, this.spines, this.sacs, this.darts, this.eyes, this.rings, this.tendrils, this.snouts, this.clawsRight, this.clawsLeft, this.glands, this.jets, this.stylets, this.pods, this.tentacles, this.muscles, this.guts, this.nerves, this.threads, this.nuclei, this.organelles];
  }

  /**
   * Start a frame.
   * @param {number} time seconds, the clock the cells breathe and beat by
   */
  begin(time) {
    this.time = time;
    this.count = 0;
    this.frame++;
    for (const list of this.lists) list.count = 0;
  }

  /**
   * Add a cell to this frame.
   * @param {number} key what identifies the cell across frames (an agent's id), to keep its look
   * @param {Phenotype} p
   * @param {number} seed its decoration seed, as the 2D renderer's
   * @param {CellBatchPose} pose
   */
  add(key, p, seed, pose) {
    let look = this.looks.get(key);
    if (!look || look.p !== p || look.seed !== seed) {
      look = buildLook(p, seed, this.style);
      this.looks.set(key, look);
    }
    look.seen = this.frame;
    const row = this.count++;
    this.ensureRows(this.count);
    const data = this.data;
    const at = row * WIDTH * 4;

    // The outline, in the cell's frame at adult size, with each point's radial scale for the body's height.
    const r = p.radius;
    const round = pose.round ?? false;
    // A body just become many cells is a ball that draws out into its shape as they divide.
    const ball = round ? 0 : (pose.ball ?? 0);
    const drawn = 1 - ball * (1 - 1.12 / p.aspect);
    const aspect = (round ? 1 : p.aspect) * drawn;
    const outline = this.outline;
    // Its swimming wave bends the whole of it, in the shader; the outline itself is traced straight.
    const wave = round ? 0 : (pose.ripple ?? 0);
    pose.ripple = 0;
    cellOutline(p, pose.heading, this.time, seed, COLUMNS, pose, outline);
    pose.ripple = wave;
    for (let k = 0; k < COLUMNS; k++) {
      const x = outline[k * 2] * drawn;
      const y = outline[k * 2 + 1] * (1 + ball * 0.42);
      const o = at + k * 4;
      data[o] = x;
      data[o + 1] = y;
      data[o + 2] = Math.hypot(x / (r * aspect), y / r);
      data[o + 3] = 0;
    }
    // What its tentacles hold, in the spare numbers of the first outline columns.
    data[at + 3] = pose.holdX ?? 0;
    data[at + 7] = pose.holdY ?? 0;
    data[at + 11] = pose.holdR ?? 0;
    // And how its whiskers are held.
    data[at + 15] = pose.grip ?? 0;
    // And how far its pseudopods reach, and which way.
    const reachAt = pose.reachAt ?? NaN;
    data[at + 19] = Number.isFinite(reachAt) ? (pose.reach ?? 0) : 0;
    data[at + 23] = Number.isFinite(reachAt) ? reachAt : 0;
    const gaze = pose.gaze ?? NaN;
    const mood = pose.mood ?? "";
    this.put(at, COL.place, pose.x, pose.depth ?? 0, pose.y, pose.heading);
    this.put(at, COL.size, pose.scale ?? 1, r, aspect, look.glance);
    this.put(at, COL.motion, pose.beat ?? this.time * 13, pose.stroke ?? 1, pose.bite ?? 0, pose.fed ?? 0.5);
    this.put(at, COL.state, Number.isFinite(gaze) ? 1 : 0, Number.isFinite(gaze) ? gaze : 0, pose.dartReady ?? 1, pose.toxinReady ?? 1);
    this.put(at, COL.mood, MOOD_CODES[mood] ?? 0, pose.jetPulse ?? 0, p.shape ? p.shape.widths[4] : 1, wave);
    // Two cells at first, then doubling, till they are too many to count.
    const cells = ball > 0 && look.tissue > 0 ? 0.6 * Math.pow(look.tissue / 0.6, 1 - ball) : look.tissue;
    this.put(at, COL.tissue, cells, pose.grab ?? 0, pose.flex ?? 0, round ? 0 : (pose.bend ?? 0));
    data.set(look.params, at + STATIC_FROM * 4);

    // Levels of detail, as the 2D renderer's: small cells drop their halo, spines, cilia and insides. A body
    // takes the finest grid only when it is large on screen.
    const detail = pose.detail ?? "full";
    const lists = this.bodies[detail !== "full" ? 2 : (pose.pixels ?? Infinity) >= CLOSE_PIXELS ? 0 : 1];
    lists.body.pushRow(row);
    if (look.theca) lists.theca.pushRow(row);
    const low = detail === "low";
    if (!low && this.style.halo > 0) lists.halo.pushRow(row);
    const flagella = pose.flagella ?? "genes";
    if (flagella !== "none") this.flagella.push(flagella === "out" ? look.flagellaOut : look.flagellaGenes, row);
    if (!low) {
      this.spines.push(look.spines, row);
      this.cilia.push(look.cilia, row);
      if (this.insides) {
        this.nuclei.push(look.vacuole, row);
        this.organelles.push(look.organelles, row);
      }
    }
    this.darts.push(look.darts, row);
    this.jets.push(look.jets, row);
    this.stylets.push(look.stylets, row);
    this.pods.push(look.pods, row);
    this.tentacles.push(look.tentacles, row);
    if (!low) {
      this.glands.push(look.glands, row);
      this.sacs.push(look.sacs, row);
      // Organs come once there are cells enough to make them.
      if (ball > 0.2) return this.addFace(look, row, low, pose);
      this.muscles.push(look.muscles, row);
      this.guts.push(look.guts, row);
      this.nerves.push(look.nerves, row);
      this.threads.push(look.threads, row);
    }
    this.addFace(look, row, low, pose);
  }

  /**
   * A cell's eyes and mouths, if it shows them.
   * @param {CellLook} look
   * @param {number} row
   * @param {boolean} low
   * @param {CellBatchPose} pose
   */
  addFace(look, row, low, pose) {
    if (pose.face ?? true) {
      this.eyes.push(look.eyes, row);
      this.rings.push(look.rings, row);
      if (!low) this.tendrils.push(look.tendrils, row);
      this.snouts.push(look.snouts, row);
      this.clawsRight.push(look.clawsRight, row);
      this.clawsLeft.push(look.clawsLeft, row);
    }
  }

  /**
   * @param {number} at the row's start
   * @param {number} col
   * @param {number} a @param {number} b @param {number} c @param {number} d
   */
  put(at, col, a, b, c, d) {
    const o = at + col * 4;
    this.data[o] = a;
    this.data[o + 1] = b;
    this.data[o + 2] = c;
    this.data[o + 3] = d;
  }

  /** Leave this frame's bodies and their insides out, so only the parts show (the editor's part pictures). */
  hideBodies() {
    for (const list of [...this.bodies.flatMap((b) => [b.body, b.halo, b.theca]), this.nuclei, this.organelles]) {
      for (const mesh of list.meshes) mesh.visible = false;
    }
  }

  /** Finish the frame: hand it to the GPU, and forget looks long out of view. */
  end() {
    this.uniforms.uTime.value = this.time;
    if (this.texture) this.texture.needsUpdate = true;
    for (const list of this.lists) list.flush();
    if (this.frame % 120 === 0) {
      for (const [key, look] of this.looks) if (this.frame - look.seen > LOOK_KEEP_FRAMES) this.looks.delete(key);
    }
  }

  dispose() {
    for (const list of this.lists) list.dispose();
    for (const m of this.materials) m.dispose();
    this.texture?.dispose();
    this.group.removeFromParent();
  }
}
