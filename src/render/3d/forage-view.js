// @ts-check
// The Creature stage's fruit, the bramble round its country, and the sticks and stones that lie about. Bushes, trees and
// fruit are plants like the planet's own, drawn by its shaders in its scene (forage-shapes.js): the same leaves and bark,
// sun, wind and haze. Every fruit that is on them is there to be counted, gone one by one as it is eaten by whoever eats it,
// and they shake as they are picked or knocked. Reads the simulation and changes nothing.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { BERRIES, FALLS, FRUIT } from "../../core/stages/creature-forage.js";
import { TOOL } from "../../core/stages/creature-tools.js";
import { PLANT_FLOATS, packLean, packReach } from "../planet/flora/chunk-flora.js";
import { PLANT_FRAGMENT, PLANT_VERTEX } from "../planet/flora/flora-shaders.js";
import { DETAIL } from "../planet/flora/flora-view.js";
import { HANGS, SPOTS, berryBush, bramble, fruitShape, fruitTree } from "../planet/flora/forage-shapes.js";
import { plantPalette } from "../planet/flora/plant-colour.js";
import { PLANT_LODS } from "../planet/flora/plant-mesh.js";
import { ClayKit, ball, clay, rod } from "../space/clay-kit.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */
/** @typedef {import("./planet-stage.js").PlanetStage} PlanetStage */

/** Colours of each kind's fruit: three berries and the trees', sRGB. @type {readonly (readonly [number, number, number])[]} */
export const FRUIT_COLOURS = Object.freeze([[222, 42, 52], [128, 62, 190], [246, 132, 30], [250, 186, 52]]);
/** How wide a berry and a tree's fruit are, metres. */
const ACROSS = Object.freeze([0.092, 0.13]);
/** Fruits under a tree shown at most. */
const FALLEN = 9;
/** Less of a fruit than this is none. */
const CRUMB = 0.06;
/** Seconds a plant shakes. */
const SHAKES = 0.55;
/** How far off fruit is drawn, metres. */
const SHOWN = 80;
/** Bramble plants stand so far apart round the rim, in two rows so far past it, and are drawn within so far of the eye, metres. */
const THICK = 1.55;
const ROWS = Object.freeze([1.9, 3.6]);
const HEDGED = 95;
/** The bush layer's levels of detail serve. */
const LAYER = 1;

/** For a world where nothing else grows. @type {import("../planet/flora/plant-colour.js").PlantPalette} */
const BARE = { leaf: [92, 122, 52], deep: [46, 72, 36], young: [140, 164, 78], bark: [112, 88, 62], bloom: [220, 80, 70], thorn: [170, 140, 100], pollen: [230, 200, 90], straw: [190, 170, 100], glow: 0 };

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const FIELDS = /** @type {[string, number][]} */ ([["iPlace", 4], ["iForm", 4], ["iMorph", 2]]);

export class ForageView {
  /**
   * @param {THREE.Object3D} parent the flat scene, for what lies on the ground
   * @param {CreatureStage} stage
   * @param {PlanetStage} planet
   * @param {(x: number, y: number) => number} standAt height of the ground in the flat scene
   * @param {number} half
   */
  constructor(parent, stage, planet, standAt, half) {
    this.stage = stage;
    this.planet = planet;
    this.standAt = standAt;
    this.half = half;
    const F = /** @type {import("../../core/stages/creature-forage.js").Forage} */ (stage.food.forage);
    this.F = F;
    const { plants, uniforms } = planet.view;
    this.plants = plants;
    const look = stage.ground.surface.params.look;
    const bushy = stage.flora.species.filter((s) => s.traits.stratum === 1);
    const woody = stage.flora.species.filter((s) => s.traits.stratum === 0);
    const all = stage.flora.species;
    const paletteOf = (/** @type {typeof all} */ from, /** @type {number} */ k) => {
      const s = from[k % Math.max(1, from.length)] ?? all[0];
      if (!s) return BARE;
      const p = plantPalette(s.genome, look, s.lineage);
      return { ...p, glow: 0 };
    };
    /** One batch a level of detail. @param {(lod: number) => import("../planet/flora/plant-mesh.js").PlantGeometry} of */
    const levels = (of) => Array.from({ length: PLANT_LODS }, (_, lod) => {
      const { body, depth } = plants.materials[LAYER][lod];
      const b = plants.makeBatch(of(lod), body, depth, PLANT_FLOATS, FIELDS);
      b.mesh.renderOrder = b.shadow.renderOrder = lod;
      return b;
    });
    // Fruit is drawn whole out to where it is too small to see.
    const fruity = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uBand: { value: new THREE.Vector4(0, 0, 1e9, 1e9 + 1) }, uGone: { value: new THREE.Vector2(SHOWN * 0.7, SHOWN) }, uTree: { value: 0 } }, vertexShader: PLANT_VERTEX, fragmentShader: PLANT_FRAGMENT, side: THREE.DoubleSide });
    this.kinds = Array.from({ length: BERRIES + 1 }, (_, kind) => {
      const tall = kind === BERRIES;
      const palette = tall ? paletteOf(woody.length ? woody : bushy, 1) : paletteOf(bushy.length ? bushy : woody, kind);
      const near = tall ? fruitTree(palette, 0) : berryBush(kind, palette, 0);
      return {
        kind,
        tall,
        who: Array.from({ length: F.count }, (_, k) => k).filter((k) => F.kind[k] === kind),
        spots: near.spots,
        levels: levels((lod) => (lod === 0 ? near.shape : tall ? fruitTree(palette, lod).shape : berryBush(kind, palette, lod).shape)),
        fruit: plants.makeBatch(fruitShape(FRUIT_COLOURS[kind], palette, tall), fruity, null, PLANT_FLOATS, FIELDS),
      };
    });
    const thorny = paletteOf(bushy.length ? bushy : woody, 1);
    this.hedge = levels((lod) => bramble(thorny, lod));
    /** Where bramble stands: all round the rim, but not in open water. @type {{ x: number, y: number, size: number, turn: number, own: number }[]} */
    this.thicket = [];
    const { ground } = stage;
    const r = new Rng(`${stage.seed}/bramble`);
    for (const past of ROWS) {
      const out = ground.radius + past;
      const n = Math.round((Math.PI * 2 * out) / THICK);
      for (let k = 0; k < n; k++) {
        const a = ((k + (past > 2 ? 0.5 : 0)) / n) * Math.PI * 2 + r.range(-0.003, 0.003);
        const [x, y] = [half + Math.cos(a) * out, half + Math.sin(a) * out];
        const own = r.next();
        const size = r.range(0.75, 1.1);
        if (ground.depthAt(x, y) > 0.35) continue;
        // Broadside to whoever comes up to it.
        this.thicket.push({ x, y, size, turn: Math.PI / 2 - a + r.range(-0.3, 0.3), own });
      }
    }

    /** Seconds of shaking left for each plant, and what the simulation had counted. */
    this.shaking = new Float32Array(F.count);
    this.shaken = Uint16Array.from(F.shaken);

    this.group = new THREE.Group();
    parent.add(this.group);
    const matt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const set = (/** @type {THREE.BufferGeometry} */ g) => {
      const mesh = new THREE.InstancedMesh(g, matt, stage.things.count + 4);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.sticks = set(stick());
    this.stones = set(stone());
    this.clock = 0;
    this.d = [0, 0, 0];
    this.at = { x: NaN, y: NaN };
  }

  /**
   * Set a plant down on the planet.
   * @param {import("../planet/flora/flora-view.js").Batch} b
   * @param {number} x chart @param {number} y @param {number} size @param {number} turn @param {number} high as tall as it stands @param {number} wide @param {number} own its own number
   * @param {{ x: number, y: number, z: number } | null} [off] from its foot, in the plant's own frame before it is turned: x east, y up, z south
   * @param {number} [lean] how far it is tipped, 0..1 @param {number} [way] radians @param {number} [about] how far that frame is turned
   */
  put(b, x, y, size, turn, high, wide, own, off = null, lean = 0, way = 0, about = 0) {
    const f = PLANT_FLOATS;
    if ((b.count + 1) * f > b.buffer.array.length) this.plants.resize(b, b.count * 2 + 8);
    const d = this.stage.ground.chart.toDir(x, y, this.d);
    const h = this.planet.groundAt(x, y);
    const R = this.planet.R + h + (off ? off.y : 0);
    let [px, py, pz] = [d[0] * R, d[1] * R, d[2] * R];
    if (off) {
      const flat = Math.hypot(d[0], d[2]) || 1;
      const [ex, ez] = [-d[2] / flat, d[0] / flat];
      const [nx, ny, nz] = [d[1] * ez, d[2] * ex - d[0] * ez, -d[1] * ex];
      const [c, s] = [Math.cos(about), Math.sin(about)];
      const [ox, oz] = [c * off.x - s * off.z, s * off.x + c * off.z];
      px += ex * ox - nx * oz;
      py += -ny * oz;
      pz += ez * ox - nz * oz;
    }
    const to = b.buffer.array;
    const o = b.count++ * f;
    to[o] = px;
    to[o + 1] = py;
    to[o + 2] = pz;
    to[o + 3] = h;
    to[o + 4] = size;
    to[o + 5] = turn;
    to[o + 6] = packReach(high, wide);
    to[o + 7] = own;
    to[o + 8] = 0;
    to[o + 9] = lean > 0.002 ? packLean(lean, way) : 100;
  }

  /** @param {import("../planet/flora/flora-view.js").Batch} b */
  done(b) {
    b.mesh.visible = b.shadow.visible = b.count > 0;
    /** @type {THREE.InstancedBufferGeometry} */ (b.mesh.geometry).instanceCount = b.count;
    b.buffer.clearUpdateRanges();
    b.buffer.addUpdateRange(0, b.count * b.floats);
    b.buffer.needsUpdate = true;
  }

  /** In which levels of detail something so far off may show. @param {number} far @param {number} lod */
  static shows(far, lod) {
    const { steps, gone } = DETAIL[LAYER];
    return far < (lod < steps.length ? steps[lod][1] + 5 : gone[1]) && far > (lod ? steps[lod - 1][0] - 5 : -1);
  }

  /**
   * @param {{ x: number, y: number }} eye @param {number} dt seconds
   * @param {boolean} [marked] whether sticks and stones are of use to who looks
   * @param {readonly { i: number, down: boolean }[]} [bare] slots of those whose tool is not seen in their grip: it is shown before their face, or by them on the ground
   */
  update(eye, dt, marked = false, bare = []) {
    const { F, half, stage } = this;
    this.clock += dt;
    for (let k = 0; k < F.count; k++) {
      if (F.shaken[k] !== this.shaken[k]) {
        this.shaken[k] = F.shaken[k];
        this.shaking[k] = SHAKES;
      }
      this.shaking[k] = Math.max(0, this.shaking[k] - dt);
    }
    for (const { tall, who, spots, levels, fruit } of this.kinds) {
      for (const b of levels) b.count = 0;
      fruit.count = 0;
      for (const k of who) {
        const far = Math.hypot(F.x[k] - eye.x, F.y[k] - eye.y);
        const size = tall ? F.hangs[k] / HANGS : F.scale[k];
        const left = this.shaking[k] / SHAKES;
        const wag = left > 0 ? Math.abs(Math.sin(left * 19)) * left * (tall ? 0.025 : 0.07) : 0;
        const own = (k * 0.618034) % 1;
        const way = left * 40;
        for (let lod = 0; lod < levels.length; lod++) if (ForageView.shows(far, lod)) this.put(levels[lod], F.x[k], F.y[k], size, F.turn[k], tall ? size * 4.4 : size, tall ? size * 1.5 : size * 0.75, own, null, wag, way);
        if (far > SHOWN) continue;
        const across = ACROSS[tall ? 1 : 0];
        const has = F.on[k] / FRUIT - CRUMB;
        for (let q = 0; q < Math.min(SPOTS, Math.ceil(has)); q++) {
          // The last of them is as big as what is left of it.
          const big = across * Math.cbrt(Math.min(1, has - q + CRUMB));
          const [x, y, z] = spots[q];
          this.put(fruit, F.x[k], F.y[k], big, q * 1.7, 0.1, 0.1, own, { x: x * size, y: y * size - (tall ? big * 0.4 : 0), z: z * size }, 0, 0, F.turn[k]);
        }
        const down = F.down[k] / FRUIT - CRUMB;
        for (let q = 0; q < Math.min(FALLEN, Math.ceil(down)); q++) {
          const a = q * 2.4 + F.turn[k];
          const d = 0.35 + (FALLS - 0.35) * ((q * 0.618 + 0.3) % 1);
          const big = across * Math.cbrt(Math.min(1, down - q + CRUMB));
          this.put(fruit, F.x[k] + Math.cos(a) * d, F.y[k] + Math.sin(a) * d, big, a, 0.1, 0.1, own, { x: 0, y: big * 0.55, z: 0 });
        }
      }
      for (const b of levels) this.done(b);
      this.done(fruit);
    }
    // The bramble stands still: gathered afresh only as the eye moves on.
    if (!(Math.hypot(eye.x - this.at.x, eye.y - this.at.y) < 3) || this.clock - (this.gathered ?? 0) > 2) {
      this.gathered = this.clock;
      this.at = { x: eye.x, y: eye.y };
      for (const b of this.hedge) b.count = 0;
      for (const t of this.thicket) {
        const far = Math.hypot(t.x - eye.x, t.y - eye.y);
        if (far < HEDGED) for (let lod = 0; lod < this.hedge.length; lod++) if (ForageView.shows(far + (far < 8 ? -3 : 0), lod) || ForageView.shows(far + 3, lod)) this.put(this.hedge[lod], t.x, t.y, t.size, t.turn, 1, t.size, t.own);
      }
      for (const b of this.hedge) this.done(b);
    }

    const T = stage.things;
    let [a, b] = [0, 0];
    for (let k = 0; k < T.count; k++) {
      if (!T.kind[k] || Math.hypot(T.x[k] - eye.x, T.y[k] - eye.y) > SHOWN) continue;
      const y = this.standAt(T.x[k], T.y[k]);
      // Those that are of use lift a little and settle again, to catch the eye.
      const lift = marked && Math.hypot(T.x[k] - eye.x, T.y[k] - eye.y) < 9 ? 0.05 * Math.max(0, Math.sin(this.clock * 3 + k)) : 0;
      Q.setFromEuler(E.set(0.05, T.turn[k], 0.06));
      M.compose(P.set(T.x[k] - half, y + 0.05 + lift, half - T.y[k]), Q, S.setScalar(T.kind[k] === TOOL.stick ? 0.62 : 0.8));
      if (T.kind[k] === TOOL.stick) this.sticks.setMatrixAt(a++, M);
      else this.stones.setMatrixAt(b++, M);
    }
    const { agents: A } = stage;
    for (const { i, down } of bare) {
      const long = A.length[i] * A.size[i];
      const way = A.heading[i] + (down ? 1.25 : 0);
      const out = down ? A.radius[i] + 0.22 : long * 0.62;
      const [x, y] = [A.x[i] + Math.cos(way) * out, A.y[i] + Math.sin(way) * out];
      Q.setFromEuler(E.set(0, A.heading[i] + (down ? 0.3 : Math.PI / 2), down ? 0.03 : 0.12));
      M.compose(P.set(x - half, this.standAt(x, y) + (down ? 0.05 : 0.55 * A.tall[i] * A.size[i]), half - y), Q, S.setScalar(A.tool[i] === TOOL.stick ? 0.62 : 0.8));
      if (A.tool[i] === TOOL.stick) this.sticks.setMatrixAt(a++, M);
      else this.stones.setMatrixAt(b++, M);
    }
    this.sticks.count = a;
    this.stones.count = b;
    this.sticks.instanceMatrix.needsUpdate = this.stones.instanceMatrix.needsUpdate = true;
  }
}

/** A branch, lying along x. */
function stick() {
  const k = new ClayKit();
  k.add(rod(0.035), clay(28, 0.36, 0.46), { size: [0.95, 0.95, 0.95] });
  k.add(rod(0.06), clay(28, 0.34, 0.42), { at: [0.2, 0.04, 0.07], turn: [0, -0.7, 0.4], size: 0.26 });
  k.add(ball(8, 6), clay(28, 0.3, 0.4), { at: [-0.45, 0, 0], size: [0.05, 0.045, 0.045] });
  return k.build();
}
/** A stone that fills a hand. */
function stone() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const r = new Rng("handstone");
  const p = g.attributes.position;
  /** @type {Map<string, number>} */
  const by = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    const s = by.get(key) ?? r.range(0.8, 1.12);
    by.set(key, s);
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return new ClayKit().add(g, clay(212, 0.09, 0.62), { size: [0.12, 0.085, 0.1] }).build();
}
