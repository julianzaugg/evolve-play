// @ts-check
// The Cell stage's food in 3D (docs/log/2026-12-17-cell-3d-plan.md, phase 4): every piece in view as lit,
// glossy beads on the play plane, in Spore's toy look, each kind of alga kept recognisable by how its beads
// are laid out (the 2D art's kinds, src/render/draw-food.js): Chlorella's one to four round cells, a
// cyanobacterial chain, a golden pennate diatom's boat, a centric diatom's disc, a desmid's crescent, a
// Pediastrum's ring, a swimmer with its red eyespot; a large alga a ball of jelly holding a few of its kind,
// which go one by one as it is eaten; meat rough red chunks that shrink and dull as they waste away.
// Instanced: a handful of draw calls for the whole pool. Render-only: it reads the stage and never writes it.

import { meets } from "../../core/stages/depth.js";
import { seenDepth } from "../cell-descent.js";
import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { wrapDelta } from "../../core/spatial.js";
import { ALGA_GLOW, ALGA_RADIUS, ALGA_SCALE, ALGA_VARIANTS, CLUMP_FROM, SPROUT_START, hash01, sproutGrowth } from "../draw-food.js";
import { GUARD } from "../../core/stages/staples.js";
import { COLONIAL_R, FOOD_BODY, MAX_FOOD_BODY, meatRadius } from "../../core/stages/food.js";
import { PART } from "../../core/cell-kit.js";
import { shapeAt } from "../cell-outline.js";
import { Meals } from "../meals.js";
import { Instances } from "./instances.js";

/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../meals.js").Piece} Piece */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */

const TAU = Math.PI * 2;
/** Shapes of meat chunk, each a rough lump. */
const CHUNK_SHAPES = 4;
/** Little cells over a colonial alga's ball, and the turn between them on their spiral (radians). */
const COLONY_CELLS = 90;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Hues of the guarded algae, by guard: diatom amber, dinoflagellate crimson, the green in a clump, sulphur yellow. */
const GUARD_HUES = Object.freeze({ [GUARD.shell]: 40, [GUARD.poison]: 346, [GUARD.clump]: 104 });
/** How high over the play plane food inside a body is drawn, over its radius: just over its skin, under its eyes. */
const INSIDE_LIFT = 0.55;
/** What a shard torn off is lightened towards, so that it flashes as it flies. */
const SHARD_LIGHT = new THREE.Color(0.95, 1, 0.75);
/** Floats per bead in a shape: offset (x, z in the plane, y up), size (along, up, across), colour, turn. */
const BEAD = 10;

/**
 * An alga's beads, in its own frame and the 2D art's painting units (an ordinary alga's radius is
 * `ALGA_RADIUS` of them), worked out once for each kind's variant.
 * @typedef {object} FoodShape
 * @property {Float32Array} beads `BEAD` floats a bead
 * @property {number} count
 */

/** @param {number} h degrees @param {number} s @param {number} l @param {THREE.Color} into */
function hsl(h, s, l, into) {
  return into.setHSL((((h % 360) + 360) % 360) / 360, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l)), THREE.SRGBColorSpace);
}

/** A list of beads being laid out for a shape. */
class Beads {
  constructor() {
    /** @type {number[]} */
    this.data = [];
    this.colour = new THREE.Color();
  }

  /**
   * @param {number} x along the piece
   * @param {number} z across it
   * @param {number} along half-size along its turn
   * @param {number} up half-height
   * @param {number} across half-size across
   * @param {number} turn radians, in the plane
   * @param {number} h hue, degrees
   * @param {number} s
   * @param {number} l
   */
  add(x, z, along, up, across, turn, h, s, l) {
    const c = hsl(h, s, l, this.colour);
    this.data.push(x, 0, z, along, up, across, c.r, c.g, c.b, turn);
  }

  /** @returns {FoodShape} */
  done() {
    return { beads: Float32Array.from(this.data), count: this.data.length / BEAD };
  }
}

/**
 * The beads of one alga of a kind, laid out as the 2D art paints that kind (its painters in
 * src/render/draw-food.js), drawing from the same random stream in the same order, so a variant has the same
 * cells, colours and turn in either backend. In painting units, about the alga's centre.
 * @param {number} kind index into the 2D art's kinds (`FoodArt.kindOf`)
 * @param {Rng} rng the 2D art's stream for the kind's variant
 * @param {Beads} into
 */
function algaBeads(kind, rng, into) {
  switch (kind) {
    case 0: {
      // Chlorella: one to four round green cells.
      const n = 1 + rng.int(0, 4);
      const hue = rng.range(95, 120);
      const r = n === 1 ? rng.range(2.4, 3) : rng.range(1.7, 2.2);
      const spin = rng.range(0, TAU);
      for (let k = 0; k < n; k++) {
        const a = spin + (k / n) * TAU;
        const d = n === 1 ? 0 : r * (n === 2 ? 0.95 : 1.1);
        const rr = r * rng.range(0.9, 1.05);
        rng.range(0, TAU);
        into.add(Math.cos(a) * d, Math.sin(a) * d, rr, rr * 0.8, rr, 0, hue, 0.5, 0.5);
      }
      break;
    }
    case 1: {
      // A cyanobacterial filament: a wavering chain of blue-green beads, the odd pale heterocyst.
      const n = 5 + rng.int(0, 4);
      const bead = rng.range(0.95, 1.15);
      const hue = rng.range(158, 178);
      let a = rng.range(0, TAU);
      let x = 0;
      let z = 0;
      const heterocyst = rng.chance(0.6) ? 1 + rng.int(0, n - 2) : -1;
      /** @type {[number, number][]} */
      const at = [];
      for (let k = 0; k < n; k++) {
        at.push([x, z]);
        a += rng.range(-0.35, 0.35);
        x += Math.cos(a) * bead * 1.85;
        z += Math.sin(a) * bead * 1.85;
      }
      // Centred, and a long chain squeezed to fit, as the 2D sprite does.
      const cx = (at[0][0] + at[n - 1][0]) / 2;
      const cz = (at[0][1] + at[n - 1][1]) / 2;
      let reach = 0;
      for (const [bx, bz] of at) reach = Math.max(reach, Math.hypot(bx - cx, bz - cz));
      const room = 6 - 0.4 - bead * 1.6;
      const squeeze = reach > room ? room / reach : 1;
      at.forEach(([bx, bz], k) => {
        const r = k === heterocyst ? bead * 1.25 : bead;
        if (k === heterocyst) into.add((bx - cx) * squeeze, (bz - cz) * squeeze, r, r * 0.9, r, 0, 70, 0.45, 0.68);
        else into.add((bx - cx) * squeeze, (bz - cz) * squeeze, r, r * 0.9, r, 0, hue, 0.5, 0.45);
      });
      break;
    }
    case 2: {
      // A pennate diatom: a golden boat.
      const half = rng.range(4.4, 5.4);
      const w = rng.range(1.2, 1.55);
      const hue = rng.range(36, 48);
      const turn = rng.range(0, TAU);
      into.add(0, 0, half, w * 0.75, w, turn, hue, 0.5, 0.55);
      break;
    }
    case 3: {
      // A centric diatom: a golden pillbox.
      const r = rng.range(2.9, 3.6);
      const hue = rng.range(38, 50);
      into.add(0, 0, r, r * 0.42, r, 0, hue, 0.45, 0.6);
      break;
    }
    case 4: {
      // A desmid's crescent: overlapping segments along its bow, thinning to its horns.
      const half = rng.range(4.4, 5.1);
      const bend = rng.range(1.4, 2.4);
      const w = rng.range(0.9, 1.2);
      const hue = rng.range(95, 115);
      const turn = rng.range(0, TAU);
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const n = 6;
      // The bow's midline: from (-half, 0) to (half, 0) bowed to `bend` at the middle, centred on its belly.
      /** @param {number} t */
      const at = (t) => [(2 * t - 1) * half, 4 * bend * t * (1 - t) - bend * 0.5];
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const [x, z] = at(t);
        const [x0, z0] = at(t - 0.5 / n);
        const [x1, z1] = at(t + 0.5 / n);
        const along = Math.hypot(x1 - x0, z1 - z0) * 0.72;
        const thick = (w * 0.55 + 0.1) * Math.pow(Math.sin(t * Math.PI), 0.6);
        into.add(x * c - z * s, x * s + z * c, along, thick * 0.8, thick, turn + Math.atan2(z1 - z0, x1 - x0), hue, 0.55, 0.47);
      }
      break;
    }
    default: {
      // Pediastrum: a ring of green cells round one in the middle.
      const hue = rng.range(90, 112);
      const ring = 7 + rng.int(0, 3);
      const r = 0.95;
      into.add(0, 0, r * 1.05, r * 0.8, r * 1.05, 0, hue, 0.5, 0.5);
      for (let k = 0; k < ring; k++) {
        const a = (k / ring) * TAU;
        into.add(Math.cos(a) * 2.35, Math.sin(a) * 2.35, r, r * 0.8, r, 0, hue, 0.5, 0.46);
      }
    }
  }
}

/**
 * Lumps of torn meat, unit radius: balls with soft lumps and folds.
 * @param {number} shape
 */
function chunkGeometry(shape) {
  const g = new THREE.IcosahedronGeometry(1, 5);
  const p = /** @type {THREE.BufferAttribute} */ (g.getAttribute("position"));
  const normal = /** @type {THREE.BufferAttribute} */ (g.getAttribute("normal"));
  const phase = [0, 1, 2, 3, 4, 5].map((k) => hash01(shape * 31 + k, 7) * TAU);
  // Soft lumps and folds, as torn flesh has: a few waves over the ball, never a facet.
  const out = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    0.94 +
    0.15 * Math.sin(2.3 * x + phase[0] + 1.4 * Math.sin(1.9 * z + phase[1])) +
    0.1 * Math.sin(3.7 * z + phase[2] + 1.2 * y) +
    0.055 * Math.sin(6.5 * x - 4.2 * z + phase[3]) * Math.sin(5.1 * y + 3.3 * z + phase[4]);
  const at = (/** @type {THREE.Vector3} */ d) => d.clone().multiplyScalar(out(d.x, d.y, d.z));
  const v = new THREE.Vector3();
  const e = 0.02;
  for (let k = 0; k < p.count; k++) {
    v.fromBufferAttribute(p, k).normalize();
    const here = at(v);
    // The slope from two steps across the ball, so that neighbouring faces share their light.
    const side = new THREE.Vector3(Math.abs(v.y) < 0.9 ? 0 : 1, Math.abs(v.y) < 0.9 ? 1 : 0, 0).cross(v).normalize();
    const up = v.clone().cross(side);
    const a = at(v.clone().addScaledVector(side, e).normalize()).sub(here);
    const b = at(v.clone().addScaledVector(up, e).normalize()).sub(here);
    const n = a.cross(b).normalize();
    p.setXYZ(k, here.x, here.y, here.z);
    normal.setXYZ(k, n.x, n.y, n.z);
  }
  return g;
}

/**
 * A lit, glossy material whose instances glow a little with their own colour, so food reads against the
 * water as the 2D art's faint glow made it.
 * @param {THREE.MeshPhysicalMaterialParameters} params
 * @param {number} glow
 */
function foodMaterial(params, glow) {
  const material = new THREE.MeshPhysicalMaterial(params);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance += vColor * ${glow.toFixed(3)};\n#endif`);
  };
  material.customProgramCacheKey = () => `evolve-food-${glow.toFixed(3)}`;
  return material;
}

/** Every piece of food in view, in 3D. Build once; `update` each frame after the 2D pass. */
export class FoodView {
  constructor() {
    /** Everything the view draws; add it to the play plane's scene. */
    this.group = new THREE.Group();
    const bead = new THREE.SphereGeometry(1, 14, 10);
    this.materials = [
      foodMaterial({ roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3, transparent: true, opacity: 0.94, envMapIntensity: 0.5 }, 0.22),
      foodMaterial({ roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.15, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 0.6 }, 0.12),
      foodMaterial({ roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.35 }, 0.08),
    ];
    this.beads = new Instances(bead, this.materials[0], this.group, 2048);
    this.jellies = new Instances(bead, this.materials[1], this.group, 128, 1);
    /** Food inside a body: lumps seen through its skin. */
    this.insideMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.6, transparent: true, opacity: 0.62, depthWrite: false, envMapIntensity: 0.2 });
    this.inside = new Instances(bead, this.insideMaterial, this.group, 128, 2);
    /** What is being eaten, still to be seen after the stage has done with it. */
    this.meals = new Meals();
    this.chunks = Array.from({ length: CHUNK_SHAPES }, (_, k) => new Instances(chunkGeometry(k), this.materials[2], this.group, 128));
    /** Each kind's variants' shapes, worked out once for the pool's art. @type {FoodShape[]} */
    this.variants = [];
    /** The 2D art the variants were worked out for: a new pool brings new ones. */
    this.art = /** @type {import("../draw-food.js").FoodArt | null} */ (null);
    this.colour = new THREE.Color();
    this.out = new Float64Array(2);
    this.eaten = [0, 0, 0, 0, 0, 0];
    /** A live piece as it is drawn, filled afresh for each. @type {Piece} */
    this.live = { seed: 0, kind: 0, r: 0, guard: 0, swims: 0, heading: 0, tint: 0, energy: 0, full: 0, x: 0, y: 0, frame: 0, bitAt: 0 };
  }

  /**
   * A kind's variant, as the 2D art paints it.
   * @param {import("../draw-food.js").FoodArt} art
   * @param {number} kind
   * @param {number} variant
   */
  shape(art, kind, variant) {
    if (this.art !== art) {
      this.art = art;
      this.variants = [];
    }
    const at = kind * ALGA_VARIANTS + variant;
    let shape = this.variants[at];
    if (!shape) {
      const beads = new Beads();
      algaBeads(kind, new Rng(`${art.seed}/alga/${kind}/${variant}`), beads);
      shape = beads.done();
      this.variants[at] = shape;
    }
    return shape;
  }

  /**
   * Lay a shape's beads at a place.
   * @param {FoodShape} shape
   * @param {number} x @param {number} z @param {number} turn @param {number} unit world units per painting unit
   * @param {number} lift how far below the play plane the piece's middle lies, world units
   */
  lay(shape, x, z, turn, unit, lift) {
    const b = shape.beads;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    for (let k = 0; k < shape.count; k++) {
      const o = k * BEAD;
      const bx = b[o] * unit;
      const bz = b[o + 2] * unit;
      this.beads.add(x + bx * c - bz * s, -lift, z + bx * s + bz * c, turn + b[o + 9], b[o + 3] * unit, b[o + 4] * unit, b[o + 5] * unit, b[o + 6], b[o + 7], b[o + 8]);
    }
  }

  /**
   * Lay out every piece of food in view.
   * @param {CellStageRenderer} view after its `draw`, which moved the water the food sways in
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} time seconds, for animation
   */
  update(view, camera, width, height, time) {
    const s = view.stage;
    const art = view.foodArt;
    const food = s.food;
    const W = s.width;
    const H = s.height;
    const halfW = width / camera.zoom / 2 + MAX_FOOD_BODY;
    const halfH = height / camera.zoom / 2 + MAX_FOOD_BODY;
    const out = this.out;
    const colour = this.colour;
    const piece = this.live;
    this.beads.begin();
    this.jellies.begin();
    this.inside.begin();
    this.meals.begin(s);
    for (const c of this.chunks) c.begin();
    const seen = seenDepth(s);
    for (let k = 0; k < food.count; k++) {
      if (seen >= 0 && !meets(seen, food.z[k])) continue;
      const x0 = camera.x + wrapDelta(food.x[k] - camera.x, W);
      const z0 = camera.y + wrapDelta(food.y[k] - camera.y, H);
      if (Math.abs(x0 - camera.x) > halfW || Math.abs(z0 - camera.y) > halfH) continue;
      this.meals.note(k);
      if (food.energy[k] <= 0) continue;
      const seed = food.seed[k];
      const meat = food.kind[k] === 1;
      // A new sprout swells from a speck.
      const grown = meat ? 1 : sproutGrowth(s.time - food.born[k]);
      const grow = SPROUT_START + (1 - SPROUT_START) * grown;
      // A passing swimmer's wake nudges food aside, and it bobs, as in 2D.
      view.water.sample(x0, z0, out);
      const phase = hash01(seed, 1) * TAU;
      // Guarded algae hold fast, but for a clump of debris.
      const loose = meat || !food.guard[k] || food.guard[k] === GUARD.clump;
      const x = loose ? x0 + Math.max(-3, Math.min(3, out[0] * 0.15)) + Math.sin(time * 0.7 + phase) * 0.35 : x0;
      const z = loose ? z0 + Math.max(-3, Math.min(3, out[1] * 0.15)) + Math.cos(time * 0.6 + phase) * 0.35 : z0;
      // The live piece itself, read through its columns.
      Object.assign(piece, { seed, kind: food.kind[k], r: food.r[k], guard: food.guard[k], swims: food.swims[k], heading: food.heading[k], tint: food.tint[k], energy: food.energy[k], full: food.full[k] });
      this.piece(art, piece, x, z, grow, time);
    }
    this.meals.end();
    const A = s.agents;
    this.meals.each(
      (i) => this.eater(view, i),
      view.place(camera),
      (part, p, x, z, size, deep, r) => {
        if (part === "piece") return this.piece(art, p, x, z, size, time);
        this.colourOf(art, p, colour);
        if (part === "shard") {
          // Bright and leaf-thin, along the way it flies.
          colour.lerp(SHARD_LIGHT, 0.12);
          this.beads.add(x, 1.2, z, deep, size * 2.1, size * 0.4, size * 0.55, colour.r, colour.g, colour.b);
        } else if (part === "crumb") this.beads.add(x, 0.4, z, 0, size, size * 0.8, size, colour.r, colour.g, colour.b);
        else {
          // In a clear bubble of its own, a food vacuole, and browning as it is digested.
          this.inside.add(x, r * INSIDE_LIFT - size, z, 0, size * 1.3, size, size * 1.3, 0.5 + colour.r * 0.3, 0.55 + colour.g * 0.3, 0.42 + colour.b * 0.3);
          this.inside.add(x, r * INSIDE_LIFT, z, 0, size, size, size, colour.r * (1 - 0.25 * deep), colour.g * (1 - 0.45 * deep), colour.b * (1 - 0.5 * deep));
        }
      },
    );
    this.beads.end();
    this.jellies.end();
    this.inside.end();
    for (const c of this.chunks) c.end();
  }

  /**
   * Where a cell takes its food in, as `Meals.each` asks: where it is drawn, its heading and radius, then which way its
   * mouth lies and how far out its lips are.
   * @param {CellStageRenderer} view
   * @param {number} i agent slot
   */
  eater(view, i) {
    const A = view.stage.agents;
    const p = /** @type {import("../../core/phenotype.js").Phenotype} */ (A.phenotype[i]);
    const at = p.partAngles?.[PART.jaw][0] ?? p.partAngles?.[PART.filter][0] ?? 0;
    const along = Math.cos(at) * p.aspect;
    const across = Math.sin(at) * shapeAt(p, at)[0];
    const e = this.eaten;
    e[0] = view.poses.x[i];
    e[1] = view.poses.y[i];
    e[2] = A.heading[i];
    e[3] = A.radius[i];
    e[4] = A.heading[i] + Math.atan2(across, along);
    e[5] = A.radius[i] * Math.hypot(along, across);
    return e;
  }

  /**
   * The colour a piece is made of, for what comes off it.
   * @param {import("../draw-food.js").FoodArt} art
   * @param {Piece} p
   * @param {THREE.Color} into
   */
  colourOf(art, p, into) {
    if (p.kind === 1) return hsl(p.tint, 0.6, 0.42, into);
    if (p.guard) return hsl(GUARD_HUES[p.guard] ?? 100, 0.65, 0.5, into);
    return hsl(p.swims ? 104 : ALGA_GLOW[art.kindOf(p.seed)], 0.55, 0.48, into);
  }

  /**
   * One piece of food: a live one, or one on its way into a mouth.
   * @param {import("../draw-food.js").FoodArt} art
   * @param {Piece} p
   * @param {number} x
   * @param {number} z
   * @param {number} grow its size, as a share of what it is full grown
   * @param {number} time
   */
  piece(art, p, x, z, grow, time) {
    const { seed, r: full } = p;
    const colour = this.colour;
    const turn = hash01(seed, 2) * TAU + time * (hash01(seed, 3) - 0.5) * 0.3;
    const fresh = Math.max(0, Math.min(1, p.energy / (p.full || 1)));
    // It is eaten from the side the first mouth came to, which turns with it.
    const known = this.meals.seen.get(seed) ?? p;
    if (known.from !== undefined) known.side ??= known.from - turn;
    const side = turn + (known.side ?? 0);
    if (p.kind === 1) {
      // A scrap wastes away: it shrinks and dulls.
      const r = meatRadius(p.energy) * grow;
      hsl(p.tint, 0.5 + 0.15 * fresh, 0.3 + 0.14 * fresh, colour);
      this.chunks[seed % CHUNK_SHAPES].add(x, -r * 0.5, z, turn, r, r * 0.6, r * 0.85, colour.r, colour.g, colour.b);
    } else if (p.guard) {
      this.guarded(x, z, full * grow, p.guard, seed, fresh, hash01(seed, 2) * TAU, time);
    } else if (p.swims) {
      // A swimmer: a green teardrop along its heading, a red eyespot at its front.
      const r = full * grow;
      const h = p.heading;
      hsl(104, 0.52, 0.44, colour);
      this.beads.add(x, -r * 0.6, z, h, r * 1.1, r * 0.7, r * 0.8, colour.r, colour.g, colour.b);
      hsl(6, 0.75, 0.52, colour);
      this.beads.add(x + Math.cos(h) * r * 0.55 - Math.sin(h) * r * 0.35, 0, z + Math.sin(h) * r * 0.55 + Math.cos(h) * r * 0.35, 0, r * 0.2, r * 0.2, r * 0.2, colour.r, colour.g, colour.b);
    } else if (full >= COLONIAL_R) {
      this.colony(x, z, full * grow * FOOD_BODY, seed, fresh, turn, side, time);
    } else if (full > CLUMP_FROM) {
      // A large alga: a ball of jelly holding a few of its kind, eaten a mouthful at a time, the jelly last.
      const body = full * grow * FOOD_BODY;
      const kind = art.kindOf(seed);
      hsl(ALGA_GLOW[kind], 0.45, 0.62, colour);
      this.jellies.add(x, -body * 0.35, z, turn, body, body * 0.5, body, colour.r, colour.g, colour.b);
      // A few of its kind round inside, placed and turned as the 2D art places them; they go one by one, the nearest the
      // mouth first, each shrinking as it is eaten.
      const total = 4 + Math.floor(hash01(seed, 6) * 3);
      const left = total * fresh;
      const off = body * 0.42;
      // Most algae reach about 4.5 painting units from their centre; keep each within the jelly.
      const unit = (body * 0.95 - off) / 4.5;
      const place = (/** @type {number} */ n) => turn + (n / total) * TAU + hash01(seed, 7 + n) * 0.5;
      const near = (/** @type {number} */ n) => Math.cos(place(n) - side);
      for (let n = 0; n < total; n++) {
        const a = place(n);
        let nearer = 0;
        for (let k = 0; k < total; k++) if (near(k) > near(n)) nearer++;
        const whole = Math.min(1, left - (total - 1 - nearer));
        if (whole <= 0) continue;
        const variant = Math.floor(hash01(seed, 12 + n) * ALGA_VARIANTS) % ALGA_VARIANTS;
        this.lay(this.shape(art, kind, variant), x + Math.cos(a) * off, z + Math.sin(a) * off, a + hash01(seed, 20 + n) * TAU, unit * (0.45 + 0.55 * whole), body * 0.35);
      }
    } else {
      const r = full * grow;
      // One painting unit, as the 2D art scales its sprites.
      const unit = (ALGA_SCALE * r) / ALGA_RADIUS;
      const variant = Math.floor(hash01(seed, 4) * ALGA_VARIANTS) % ALGA_VARIANTS;
      // Under the play plane, as the 2D draws food under the cells.
      this.lay(this.shape(art, art.kindOf(seed), variant), x, z, turn, unit, unit * 1.6);
    }
  }

  /**
   * A guarded alga, each kind plainly not an ordinary one: a diatom's ribbed amber pillbox with the food glowing
   * inside; a crimson, horned dinoflagellate in a violet haze; a raft of slime and flecks with green caught in it; a
   * brush of sulphur-yellow bacteria. All but the clump hold fast, so none of those sways or drifts. Eaten, each empties from the inside.
   * @param {number} x @param {number} z
   * @param {number} r its class's radius, as grown
   * @param {number} guard see `GUARD`
   * @param {number} seed @param {number} fresh what is left of it, 0..1 @param {number} turn @param {number} time
   */
  guarded(x, z, r, guard, seed, fresh, turn, time) {
    const colour = this.colour;
    const bead = (/** @type {number} */ out, /** @type {number} */ a, /** @type {number} */ up, /** @type {number} */ along, /** @type {number} */ high, /** @type {number} */ across, /** @type {number} */ spin) =>
      this.beads.add(x + Math.cos(a) * out, up, z + Math.sin(a) * out, spin, along, high, across, colour.r, colour.g, colour.b);
    if (guard === GUARD.shell) {
      const R = r * 1.45;
      hsl(96, 0.6, 0.42, colour);
      if (fresh > 0.05) bead(0, 0, -R * 0.32, R * 0.62 * Math.sqrt(fresh), R * 0.3, R * 0.62 * Math.sqrt(fresh), 0);
      hsl(36, 0.75, 0.6, colour);
      this.jellies.add(x, -R * 0.3, z, turn, R, R * 0.5, R, colour.r, colour.g, colour.b);
      // The shell's ribs and rim, thick enough to say it is shut.
      const ribs = r > 4 ? 16 : 11;
      hsl(33, 0.62, 0.5, colour);
      for (let n = 0; n < ribs; n++) {
        const a = turn + (n / ribs) * TAU;
        bead(R * 0.8, a, -R * 0.08, R * 0.25, R * 0.13, R * 0.085, a);
      }
      hsl(42, 0.7, 0.72, colour);
      for (let n = 0; n < ribs * 2; n++) bead(R, turn + (n / (ribs * 2)) * TAU, -R * 0.18, R * 0.1, R * 0.12, R * 0.1, 0);
      bead(0, 0, R * 0.12, R * 0.17, R * 0.07, R * 0.17, 0);
    } else if (guard === GUARD.poison) {
      const n = r > 4 ? 5 : 3;
      const R = r * (r > 4 ? 0.62 : 0.8);
      hsl(292, 0.55, 0.6, colour);
      const swell = 1 + 0.05 * Math.sin(time * 1.8 + seed);
      this.jellies.add(x, -r * 0.4, z, 0, r * 1.7 * swell, r * 0.8, r * 1.7 * swell, colour.r, colour.g, colour.b);
      for (let k = 0; k < Math.ceil(n * fresh); k++) {
        const a = turn + (k / n) * TAU;
        const out = r * 0.72;
        // Two halves and a girdle between them, and a horn at each end.
        hsl(346, 0.72, 0.46, colour);
        bead(out, a, -R * 0.4, R * 0.78, R * 0.55, R * 0.62, a);
        hsl(320, 0.6, 0.3, colour);
        bead(out, a, -R * 0.36, R * 0.12, R * 0.62, R * 0.7, a);
        hsl(12, 0.75, 0.62, colour);
        bead(out + R * 0.95, a, -R * 0.4, R * 0.42, R * 0.12, R * 0.12, a);
        bead(out - R * 0.95, a, -R * 0.4, R * 0.34, R * 0.12, R * 0.12, a);
      }
    } else if (guard === GUARD.clump) {
      // A raft of slime that has caught whatever sinks: flecks of every sort, broken shells, and good algae deep inside.
      // Its lumps go one by one as it is pulled apart, and it slowly turns and works like something soft.
      const R = r * 1.75;
      const spin = turn + 0.12 * Math.sin(time * 0.35 + seed);
      const lumps = r > 4 ? 6 : 5;
      const left = Math.ceil(lumps * fresh);
      hsl(46, 0.42, 0.74, colour);
      for (let k = 0; k < left; k++) {
        const a = spin + (k / lumps) * TAU + hash01(seed, 60 + k) * 0.6;
        const out = R * (0.16 + 0.46 * hash01(seed, 70 + k));
        const big = R * (0.4 + 0.4 * hash01(seed, 80 + k)) * (1 + 0.05 * Math.sin(time * 1.3 + k * 2 + seed));
        this.jellies.add(x + Math.cos(a) * out, -R * 0.3, z + Math.sin(a) * out, a * 3, big * 1.5, big * 0.5, big * 0.85, colour.r, colour.g, colour.b);
      }
      // The food in the middle of it.
      hsl(92, 0.62, 0.46, colour);
      for (let k = 0; k < Math.ceil(4 * fresh); k++) bead(R * 0.3, spin + k * 1.7, -R * 0.1, R * 0.2, R * 0.16, R * 0.2, 0);
      // What has stuck to it, light and dark.
      const bits = r > 4 ? 18 : 12;
      for (let k = 0; k < Math.ceil(bits * fresh); k++) {
        const u = hash01(seed, 90 + k);
        hsl(24 + 30 * u, 0.35, 0.3 + 0.45 * hash01(seed, 110 + k), colour);
        const a = spin + k * GOLDEN_ANGLE;
        bead(R * (0.35 + 0.65 * Math.sqrt((k + 0.5) / bits)), a, R * 0.06, R * (0.05 + 0.07 * u), R * 0.045, R * 0.045, a + u * 5);
      }
      // Threads of slime trailing from it.
      hsl(48, 0.25, 0.78, colour);
      for (let k = 0; k < Math.ceil(4 * fresh); k++) {
        const a = spin + 0.8 + (k / 4) * TAU;
        for (let n = 0; n < 5; n++) bead(R * (1 + n * 0.13), a + 0.06 * n * Math.sin(time * 1.1 + k * 2), -R * 0.25, R * 0.075, R * 0.03, R * 0.03 * (1 - n * 0.13), a);
      }
    } else {
      // Threads of bacteria standing in the hot water, waving at their tips.
      const R = Math.max(r, 1.8) * 1.5;
      const threads = r > 4 ? 9 : 6;
      for (let k = 0; k < Math.ceil(threads * fresh); k++) {
        const a = turn + (k / threads) * TAU + 0.12 * Math.sin(time * 2.4 + k + seed);
        for (let n = 0; n < 4; n++) {
          const t = n / 3;
          hsl(50 - 14 * (1 - t), 0.85, 0.46 + 0.24 * t, colour);
          bead(R * (0.18 + 0.72 * t), a + 0.28 * t * Math.sin(k * 3.1), -R * 0.5 + R * 0.3 * t, R * 0.19, R * 0.12, R * 0.105, a);
        }
      }
    }
  }

  /**
   * A colonial alga, as Volvox: a hollow ball of clear jelly studded all over with little green cells, a few
   * daughter colonies turning slowly inside. It is eaten away from one side, as an apple is, daughters and all.
   * @param {number} x @param {number} z
   * @param {number} body its radius, jelly and all
   * @param {number} seed @param {number} fresh what is left of it, 0..1 @param {number} turn
   * @param {number} side the side it is eaten from, radians @param {number} time
   */
  colony(x, z, body, seed, fresh, turn, side, time) {
    const colour = this.colour;
    const hue = 92 + hash01(seed, 5) * 34;
    const sink = body * 0.35;
    hsl(hue, 0.5, 0.6, colour);
    this.jellies.add(x, -sink, z, turn, body, body * 0.55, body, colour.r, colour.g, colour.b);
    // Sunflower-packed over the dome that faces up, so they crowd towards the rim as on a real sphere.
    hsl(hue + 4, 0.62, 0.42, colour);
    const eaten = 1 - 2 * (1 - fresh);
    for (let n = 0; n < COLONY_CELLS; n++) {
      const t = (n + 0.5) / COLONY_CELLS;
      const out = Math.sin(t * Math.PI * 0.5) * 0.93;
      const a = turn + n * GOLDEN_ANGLE;
      if (Math.cos(a - side) * out > eaten) continue;
      const d = out * body;
      this.beads.add(x + Math.cos(a) * d, -sink + Math.sqrt(1 - out * out) * body * 0.5, z + Math.sin(a) * d, 0, body * 0.055, body * 0.055, body * 0.055, colour.r, colour.g, colour.b);
    }
    const daughters = 3 + Math.floor(hash01(seed, 6) * 3);
    hsl(hue - 6, 0.6, 0.33, colour);
    for (let n = 0; n < daughters; n++) {
      const a = hash01(seed, 10 + n) * TAU + time * 0.12;
      const d = body * (0.22 + 0.33 * hash01(seed, 20 + n));
      if ((Math.cos(a - side) * d) / body > eaten) continue;
      const r = body * (0.13 + 0.07 * hash01(seed, 30 + n));
      this.beads.add(x + Math.cos(a) * d, -sink - body * 0.1, z + Math.sin(a) * d, 0, r, r * 0.8, r, colour.r, colour.g, colour.b);
    }
  }

  dispose() {
    this.beads.dispose();
    this.jellies.dispose();
    for (const c of this.chunks) c.dispose();
    this.inside.dispose();
    this.insideMaterial.dispose();
    for (const m of this.materials) m.dispose();
  }
}
