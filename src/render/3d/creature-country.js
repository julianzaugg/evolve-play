// @ts-check
// The open country of a Creature stage's patch as it is drawn (creature-glade.js): the planet's own plants thinned as the
// simulation has them, grass and flowers about the eye, and fruit, sticks and stones. Render-side only.

import * as THREE from "three";
import { createNoise3D } from "../../core/noise.js";
import { Rng } from "../../core/rng.js";
import { WILD_FROM, openness, stands, statureOf } from "../../core/stages/creature-glade.js";
import { plantPalette } from "../planet/flora/plant-colour.js";
import { PUSHERS, TurfField, TurfView } from "../planet/turf-view.js";
import { ForageView } from "./forage-view.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */
/** @typedef {import("./planet-stage.js").PlanetStage} PlanetStage */

/** How far out the grass runs on past the patch's rim, metres. */
const PAST = 34;
/** Seconds between looks at what has been grazed, and how far about the eye, metres. */
const LOOK = 0.35;
const ABOUT = 42;
/** How much thicker the air is drawn than it is, so that what is far off steps back. */
const HAZE = 2.2;
/** A nest's trodden ground, times the nest's own radius. */
const TRODDEN = 3.6;

const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;

/**
 * The colours of a world's grass: its low plants' leaves, made light and clear enough to be the ground of a picture that
 * creatures stand out from.
 * @param {CreatureStage} stage
 * @returns {import("../planet/turf-view.js").TurfColours}
 */
export function turfColours(stage) {
  const { species, surface } = stage.flora;
  const look = surface.params.look;
  const mean = new THREE.Color(0, 0, 0);
  const low = species.filter((s) => s.traits.stratum === 2);
  for (const s of low) {
    const { leaf } = plantPalette(s.genome, look, s.lineage);
    const c = new THREE.Color().setRGB(leaf[0] / 255, leaf[1] / 255, leaf[2] / 255, THREE.SRGBColorSpace);
    mean.add(c.multiplyScalar(1 / low.length));
  }
  const hsl = { h: 0.24, s: 0.5, l: 0.4 };
  if (low.length) mean.getHSL(hsl, THREE.SRGBColorSpace);
  const of = (/** @type {number} */ h, /** @type {number} */ s, /** @type {number} */ l) => {
    const c = new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l, THREE.SRGBColorSpace);
    return new THREE.Vector3(c.r, c.g, c.b);
  };
  const s = Math.max(0.42, Math.min(0.62, hsl.s));
  const r = new Rng(`${stage.seed}/flowers`);
  const heads = r.pick([[0.96, 0.14, 0.78], [0.13, 0.6, 0.9], [0.02, 0.75, 0.12], [0.9, 0.55, 0.13]]).map((h, k) => of(h, k === 2 ? 0.35 : 0.72, k === 2 ? 0.86 : 0.66));
  // Towards yellow where it is green, a little on round the wheel where it is not.
  const warm = hsl.h > 0.15 && hsl.h < 0.45 ? -0.045 : 0.03;
  return { root: of(hsl.h + 0.015, s, 0.2), tip: of(hsl.h + warm * 0.45, s * 0.92, 0.41), dry: of(hsl.h + warm * 1.9, s * 0.8, 0.5), heads };
}

export class CreatureCountry {
  /**
   * @param {CreatureStage} stage
   * @param {PlanetStage} planet
   * @param {THREE.Scene} scene the stage's own, flat
   * @param {(x: number, y: number) => number} standAt height of the ground in the scene, mounds counted
   */
  constructor(stage, planet, scene, standAt) {
    this.stage = stage;
    this.planet = planet;
    const { ground, food } = stage;
    const { view } = planet;
    view.plants.openUp({ dir: ground.site.dir, radius: ground.surface.params.radius, ends: WILD_FROM, open: openness, stands, statureOf });
    view.coarsen(2.7);
    view.shadowEvery = 3;
    view.uniforms.uDaySky.value = 1;
    view.uniforms.uHaze.value *= HAZE;
    const half = ground.size / 2;
    const noise = createNoise3D(new Rng(`${stage.seed}/turf`));
    const lives = stage.flora.species.length > 0;
    this.field = new TurfField(ground.size, (x, y) => {
      const off = Math.hypot(x - half, y - half) - ground.radius;
      if (!lives || off > PAST) return [0, 0];
      // Thinner towards water, where the ground is wet and trodden.
      let dry = 0;
      for (const [a, b] of [[0, 0], [1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]]) if (off > 0 ? ground.depthAt(x + a, y + b) <= 0 : ground.isOpen(x + a, y + b)) dry += 0.2;
      const c = food.cellAt(x, y);
      const rich = food.cap[2][c] > 0 ? Math.min(1, food.cap[2][c] / 2600) : 0.5;
      // Here and there the earth lies bare.
      const patch = noise(x / 15, y / 15, 2) * 0.62 + noise(x / 4.6, y / 4.6, 7) * 0.38;
      const bare = Math.max(0, Math.min(1, (patch - 0.42) * 5));
      const much = Math.max(0, dry * 1.5 - 0.5) * lerp(0.72, 1, rich) * (1 - bare) * Math.min(1, (PAST - off) / 14);
      const rank = Math.max(0, Math.min(1, 0.42 + 0.55 * noise(x / 27, y / 27, 13) + 0.2 * noise(x / 7, y / 7, 17)));
      return [much, rank];
    });
    this.colours = turfColours(stage);
    const c = this.colours;
    /** The grass's own colour, for a map: six digits. */
    this.mapColour = new THREE.Color(c.tip.x, c.tip.y, c.tip.z).lerp(new THREE.Color(c.root.x, c.root.y, c.root.z), 0.25).getHexString();
    this.turf = new TurfView(view, ground.chart, this.field, this.colours, ground.radius + PAST, planet.groundAt);
    this.forage = new ForageView(scene, stage, planet, standAt, half);
    this.wait = 0;
    /** @type {{ x: number, y: number, radius: number }[]} */
    this.bodies = [];
  }

  /**
   * @param {{ x: number, y: number, yaw: number }} eye what is looked at, and the way the view looks
   * @param {number} dt seconds
   * @param {boolean} [tools] whether sticks and stones are of use to who looks
   * @param {readonly { i: number, down: boolean }[]} [bare] see `ForageView.update`
   */
  update(eye, dt, tools = false, bare = []) {
    const { agents: A, nests: N, food } = this.stage;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = LOOK;
      const clear = [];
      for (let k = 0; k < N.capacity; k++) if (N.id[k]) clear.push({ x: N.x[k], y: N.y[k], radius: N.radius[k] * TRODDEN });
      this.field.update(eye.x, eye.y, ABOUT, food.grassAt, clear);
      // Nor does anything else grow on a nest.
      const { chart } = this.stage.ground;
      this.planet.view.plants.keepClear(clear.map((c) => ({ dir: chart.toDir(c.x, c.y, [0, 0, 0]), radius: c.radius, foot: true })));
    }
    const near = [];
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || A.aloft[i]) continue;
      const d = Math.hypot(A.x[i] - eye.x, A.y[i] - eye.y);
      if (d < 13) near.push({ x: A.x[i], y: A.y[i], radius: Math.max(0.12, A.radius[i] * 0.95), d });
    }
    near.sort((a, b) => a.d - b.d).length = Math.min(near.length, PUSHERS);
    this.turf.update(eye, { x: Math.cos(eye.yaw), y: Math.sin(eye.yaw) }, this.planet.frame, near, dt);
    this.forage.update(eye, dt, tools, bare);
  }
}
