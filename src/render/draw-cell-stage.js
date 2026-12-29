// @ts-check
// Canvas 2D renderer for the Cell stage: a wrap-around patch of water with nutrient blooms, drifting
// motes, algae, scraps of meat and every cell drawn from its phenotype. Read-only on the simulation.

import { Rng } from "../core/rng.js";
import { createNoise2D } from "../core/noise.js";
import { Neighbours, wrapDelta } from "../core/spatial.js";
import { CellAmbience } from "./cell-ambience.js";
import { DEPTH_STEPS, Descent, seenDepth } from "./cell-descent.js";
import { WaterFlow } from "./water-flow.js";
import { CurrentTrails } from "./current-trails.js";
import { VentBubbles } from "./vent-bubbles.js";
import { Wakes } from "./wakes.js";
import { hash01 } from "./procedural.js";
import { FightMarks } from "./wounds.js";
import { FoodArt } from "./draw-food.js";
import { drawRocks } from "./draw-terrain.js";
import { WeedArt } from "./draw-weed.js";
import { HABITAT_KINDS } from "../core/stages/habitats.js";
import { cellDetail, drawCell } from "./draw-cell.js";
import { CellMotion, blinking, cellWave, mouthful, tempoOf } from "./cell-motion.js";
import { CellPoses, DETAILS, MOODS } from "./cell-poses.js";
import { drawCourtship } from "./draw-mate.js";
import { creaturePalette, css, fragmentColour } from "./palette.js";
import { GENES } from "../core/genome.js";
import { FRAGMENT_LIFETIME, HELD_SLOTS } from "../core/stages/fragments.js";
import { FX } from "../core/stages/effects.js";
import { FOOD_BODY } from "../core/stages/food.js";
import { meets } from "../core/stages/depth.js";
import { PREDATOR_DIET } from "../core/stages/cell.js";
import { wrapAngle } from "./rig.js";
import { SPINE_FELT } from "../core/phenotype.js";
import { CLOUD_LIFETIME } from "../core/stages/clouds.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */
/** @typedef {import("./camera.js").Camera} Camera */
/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

const TEXTURE_SCALE = 0.5;
/** Bodies a membrane can be pressed against at once, and the largest body to look for. */
const MAX_CONTACTS = 4;
/** How far a hunter's pseudopods reach for prey it could swallow, in its own radii (edge to edge). */
const REACH_FOR = 2.5;
/** Most food targets the player's compass points at. */
const FOOD_POINTERS = 3;
/** Energy at which a food pointer shows at full strength: a large alga. */
const RICH_FOOD = 0.6;
/** How far beyond its senses the player's cell is still pointed to a loose gene fragment (world units). */
const GENE_SCENT = 200;
const MAX_CONTACT_RADIUS = 42;
/**
 * How much of the play plane's water veil shows over the depths below it (drawn in 3D under this canvas):
 * clear water shows the depths through a thin veil; rich water is murkier, sunlit water washed with light.
 */
const VEIL_CLEAR = 0.1;
const VEIL_RICH = 0.14;
const VEIL_SUN = 0.15;
/** How much of the veil is gone where the pool's ground is in full sight. */
const GROUND_CLEARS = 0.5;
/** How much of the depths a place's tinge hides. */
const PLACE_MURK = 0.26;
/** And from how far off its pseudopods stretch out to a clump of debris, over how far they take hold of one. */
const CLUMP_FROM = 1.8;
/** What each place stirs into its water (open, reef, weed, vents, sand): its colour, and how strongly it tinges. */
const PLACE_TONES = Object.freeze([
  [0, 0, 0, 0],
  [62, 70, 64, 0.42],
  [42, 64, 40, 0.34],
  [78, 58, 44, 0.4],
  [176, 158, 118, 0.3],
]);


/** How much of what a body has beyond the circle it meets others by is drawn behind it, not before it. */
const SET_BACK = 0.6;
/** How far a body lunges at a mouthful and tugs back with it, over its radius (see `mouthful`). */
const TUG = 0.44;

/**
 * A red light round a body, in the body's own shape, that leaves the body itself to be seen: danger, or a hurt.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y
 * @param {number} r its radius
 * @param {number} aspect how much longer than wide it is
 * @param {number} heading radians
 * @param {number} strength 0..1
 */
function redLight(ctx, x, y, r, aspect, heading, strength) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(aspect * 1.05, 1);
  const glow = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.75);
  glow.addColorStop(0, "rgba(255, 60, 40, 0)");
  glow.addColorStop(0.28, `rgba(255, 60, 40, ${Math.max(0, strength).toFixed(3)})`);
  glow.addColorStop(1, "rgba(255, 60, 40, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.75, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * A jagged splinter, filled, lying along a direction out from a point.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y the point
 * @param {number} a which way, radians
 * @param {number} from how far out it begins
 * @param {number} length
 * @param {number} wide half its width
 */
function bolt(ctx, x, y, a, from, length, wide) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const at = (/** @type {number} */ t, /** @type {number} */ w, /** @type {boolean} */ first) => {
    const d = from + length * t;
    const px = x + c * d - s * w * wide;
    const py = y + s * d + c * w * wide;
    if (first) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  };
  ctx.beginPath();
  at(0, 0, true);
  at(0.42, 1.5, false);
  at(0.5, 0.3, false);
  at(1, 0.5, false);
  at(0.58, -1.5, false);
  at(0.5, -0.3, false);
  ctx.closePath();
  ctx.fill();
}

/** Seconds the player's line takes to go from two cells to a body of many, as it is seen. */
const CLEAVE_SECONDS = 7;

export class CellStageRenderer {
  /**
   * @param {CellStage} stage
   * @param {ReturnType<typeof import("./cell-descent.js").depthSteps>} [steps] its water's layers, in its planet's colours
   */
  constructor(stage, steps = DEPTH_STEPS) {
    this.stage = stage;
    /** Screen-placed (wrapped, interpolated) positions per slot, reused every frame. */
    this.sx = new Float64Array(stage.agents.capacity);
    this.sy = new Float64Array(stage.agents.capacity);
    /** The view's depth in the pool's layers, following the player's line (read by the 3D depth stack too). */
    this.descent = new Descent(steps);
    this.background = this.buildBackground();
    /** The water's veil as a repeating pattern, made on first draw (a pattern belongs to a context). @type {CanvasPattern | null} */
    this.veil = null;
    /** The weed bed's strands. */
    this.weed = new WeedArt(stage.seed);
    this.weedScratch = new Float64Array(2);
    this.ambience = new CellAmbience(stage.seed, stage.width, stage.height);
    /** Fragment colours per gene, built once. */
    this.fragmentCss = GENES.map((g) => {
      const c = fragmentColour(g.group);
      return { glow: css(c, 0.22), solid: css(c, 0.95) };
    });
    this.foodArt = new FoodArt(stage.seed, stage.env.temperature);
    /** Reused drawing options and contact buffers, so drawing cells allocates no objects. */
    /** @type {import("./draw-cell.js").CellDrawOptions} */
    this.look = { contacts: new Float64Array(MAX_CONTACTS * 2), contactCount: 0 };
    this.contacts = /** @type {Float64Array} */ (this.look.contacts);
    /** How each cell in view is posed this frame, for every backend (see `poseCells`). */
    this.poses = new CellPoses(stage.agents.capacity, MAX_CONTACTS);
    /**
     * Whether the cells' bodies are drawn elsewhere, by the 3D
     * layer between `draw`'s two contexts (`CellPoolView`); the 2D pass then draws only what goes over them.
     */
    this.cellsElsewhere = false;
    /** Whether the food is drawn elsewhere, by the 3D layer (`FoodView`); the 2D pass then leaves it out. */
    this.foodElsewhere = false;
    /** Whether the rocks are drawn elsewhere, by the 3D layer (`RockView`); the 2D pass then draws only the vents. */
    this.rocksElsewhere = false;
    /** Whether the weed bed's fronds are drawn elsewhere, by the 3D layer (`WeedView`). */
    this.weedElsewhere = false;
    /** Per slot: phase of each cell's flagellar beat, advanced faster the harder it swims. */
    this.beat = new Float64Array(stage.agents.capacity);
    /** How each body bends, reaches and swallows. */
    this.motion = new CellMotion(stage.agents.capacity);
    this.near = new Neighbours(64);
    /** The food compass's targets: score, direction, kind (0 alga, 1 meat, 2 fragment), strength. */
    this.pointers = { score: new Float64Array(FOOD_POINTERS), angle: new Float64Array(FOOD_POINTERS), kind: new Uint8Array(FOOD_POINTERS), strength: new Float64Array(FOOD_POINTERS), count: 0 };
    /** Render-side water stirred by swimmers, which carries motes and sways food. */
    this.water = new WaterFlow(stage.seed);
    /** Threads carried by the currents, so the streams can be seen. */
    this.currents = new CurrentTrails(stage.seed);
    /** Bubbles and mineral smoke welling out of the vents. */
    this.ventBubbles = new VentBubbles(stage.seed);
    /** The stirred water swimming bodies leave behind them. */
    this.wakes = new Wakes(stage.agents.capacity);
    /** Wounds, debris and chomps, read from the effects log. */
    this.marks = new FightMarks();
    /** Agent id to slot for every living cell, rebuilt each frame. */
    /** @type {Map<number, number>} */
    /** Scratch for `mouthful`. */
    this.eating = { grip: 0, shut: 0, tug: 0, jaw: 0 };
    this.slotOfId = new Map();
    /** Which way a cell is drawn facing: its heading. */
    this.facingOf = (/** @type {number} */ slot) => stage.agents.heading[slot];
    /** Scratch for a cell's flinch: [amount, angle]. */
    this.flinch = new Float64Array(2);
    /** Simulation time the water last advanced to. */
    this.waterTime = stage.time;
    /** Effects-log sequence already turned into bursts of water. */
    this.jetSeq = stage.effects.seq;
    this.flowAt = new Float64Array(2);
  }

  /**
   * The play plane's water: its colour from the nutrient field, light and temperature, with soft caustics, as
   * a veil over the depths, thin where the water is clear, murkier where it is rich or sunlit, and tinged
   * by what the place stirs into it. Tiles seamlessly.
   */
  buildBackground() {
    const s = this.stage;
    const w = Math.round(s.width * TEXTURE_SCALE);
    const h = Math.round(s.height * TEXTURE_SCALE);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    const img = ctx.createImageData(w, h);
    const noise = createNoise2D(new Rng(`${s.seed}/caustics`));
    // The pool's own water, in the middle of its depths.
    const sea = this.descent.steps[2].haze;
    const W = s.width;
    const H = s.height;
    /** @param {number} x @param {number} y */
    const caustic = (x, y) => 1 - Math.abs(noise(x / 130, y / 130));
    const habitats = s.terrain.habitats;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const x = i / TEXTURE_SCALE;
        const y = j / TEXTURE_SCALE;
        const u = x / W;
        const v = y / H;
        // Tileable caustics: blend offset copies like the nutrient field.
        const c =
          caustic(x, y) * (1 - u) * (1 - v) +
          caustic(x - W, y) * u * (1 - v) +
          caustic(x, y - H) * (1 - u) * v +
          caustic(x - W, y - H) * u * v;
        // Sharpened ridges read as soft, out-of-focus light rather than a maze of lines when zoomed out.
        const glow = Math.pow(c, 10) * 0.75;
        // In sunlight the caustics sharpen into a bright net, as sun dapples a shallow floor.
        const net = Math.pow(c, 22);
        const n = s.fieldNutrientAt(x, y);
        // Light is drawn as sunlight, unlike the nutrients' green: sunlit water is brighter and warm gold,
        // dappled with strong caustics, while shaded water is darker and still. That is where chloroplasts
        // pay, and where the brightest of it burns.
        const light = s.terrain.lightAt(x, y);
        const bright = 0.66 + 0.6 * light;
        const play = glow * (0.15 + 1.7 * light * light);
        const sun = Math.pow(Math.max(0, light - 0.45) / 0.55, 1.5);
        // Rich water is green and murky with life; poor water is clear, and the sea's own colour.
        const o = (j * w + i) * 4;
        // Sunlight washes the water towards a pale gold, so it reads as light, not as more green.
        const wash = 0.34 * sun;
        const dapple = net * sun * 45;
        let r = ((sea[0] * (1 - 0.3 * n) + n * 8) * bright) * (1 - wash) + 150 * wash + play * 30 + dapple;
        let g = ((sea[1] * (1 - 0.3 * n) + n * 16) * bright) * (1 - wash) + 136 * wash + play * 32 + dapple * 0.95;
        let b = ((sea[2] * (1 - 0.3 * n) + n * 4) * bright) * (1 - wash) + 84 * wash + play * 24 + dapple * 0.7;
        // Each place tinges its water; the ground itself lies far below, in the depths.
        let murk = 0;
        for (let k = 1; k < HABITAT_KINDS; k++) {
          const tone = PLACE_TONES[k];
          const show = tone[3] * habitats.weight(k, x, y);
          if (show <= 0.002) continue;
          murk += show;
          r += (tone[0] * bright + play * 20 + dapple - r) * show;
          g += (tone[1] * bright + play * 20 + dapple * 0.95 - g) * show;
          b += (tone[2] * bright + play * 16 + dapple * 0.7 - b) * show;
        }
        img.data[o] = r;
        img.data[o + 1] = g;
        img.data[o + 2] = b;
        const veil = Math.min(1, VEIL_CLEAR + VEIL_RICH * n + VEIL_SUN * sun + 0.2 * play);
        img.data[o + 3] = 255 * (veil + (1 - veil) * murk * PLACE_MURK);
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /**
   * Where a point of the pool is drawn: its image nearest the camera, for the 3D layers.
   * @param {Camera} camera
   * @returns {(x: number, y: number) => [number, number]}
   */
  place(camera) {
    const { width, height } = this.stage;
    return (x, y) => [camera.x + wrapDelta(x - camera.x, width), camera.y + wrapDelta(y - camera.y, height)];
  }

  /**
   * Blooms (`src/core/stages/blooms.js`) as the water they enrich: a soft green murk, densest at the
   * centre and breathing slowly, swelling and fading with the bloom. The baked water shows only the fixed
   * nutrient field, so a bloom is seen only through this and the algae it sprouts.
   * @param {CanvasRenderingContext2D} ctx
   * @param {(x: number, y: number) => [number, number]} place
   * @param {(x: number, y: number, r: number) => boolean} inView
   * @param {number} time
   */
  drawBlooms(ctx, place, inView, time) {
    const b = this.stage.blooms;
    for (let k = 0; k < b.live.length; k++) {
      const strength = b.strength(k);
      if (strength <= 0) continue;
      const [x, y] = place(b.x[k], b.y[k]);
      const r = b.radius[k] * (1.9 + 0.08 * Math.sin(time * 0.4 + k * 1.7));
      if (!inView(x, y, r)) continue;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.26 * strength;
      g.addColorStop(0, `rgba(62, 150, 72, ${a})`);
      g.addColorStop(0.45, `rgba(48, 128, 66, ${a * 0.55})`);
      g.addColorStop(1, "rgba(40, 110, 64, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * Draws the pool in two layers: the world under the cells (water, ground, food, wakes)
   * into `ctx`, and the cells and everything over them into `over`, so a 3D canvas can sit between the two.
   * With one context, as before, everything goes into it.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Camera} camera world units are stage units
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} dpr
   * @param {number} alpha interpolation between the previous and current tick, 0..1
   * @param {number} time seconds, for animation only
   * @param {CanvasRenderingContext2D} [over] the layer for the cells and the overlays; `ctx` by default
   */
  draw(ctx, camera, width, height, dpr, alpha, time, over = ctx) {
    const s = this.stage;
    const A = s.agents;
    this.descent.follow(s, time);
    const water = this.descent.water;
    const W = s.width;
    const H = s.height;
    const z = camera.zoom;
    const halfW = width / z / 2;
    const halfH = height / z / 2;

    // The water's veil, over the depths seen through it: one repeating pattern, so it wraps in both
    // directions without seams (tiles drawn edge to edge overlapped, and a translucent veil showed each
    // overlap as a line).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width * dpr, height * dpr);
    camera.apply(ctx, dpr, width, height);
    ctx.imageSmoothingEnabled = true;
    if (!this.veil) {
      this.veil = /** @type {CanvasPattern} */ (ctx.createPattern(this.background, "repeat"));
      this.veil.setTransform(new DOMMatrix().scale(W / this.background.width, H / this.background.height));
    }
    // The water clears over the pool's ground, so its sand and stones are not lost in the murk.
    ctx.globalAlpha = 1 - GROUND_CLEARS * water.ground;
    ctx.fillStyle = this.veil;
    ctx.fillRect(camera.x - halfW - 1, camera.y - halfH - 1, halfW * 2 + 2, halfH * 2 + 2);
    ctx.globalAlpha = 1;

    /**
     * Nearest wrapped image of a stage position to the camera, in camera-relative world units.
     * @param {number} x
     * @param {number} y
     * @returns {[number, number]}
     */
    const place = (x, y) => [camera.x + wrapDelta(x - camera.x, W), camera.y + wrapDelta(y - camera.y, H)];
    const margin = 40;
    /** @param {number} x @param {number} y */
    const onScreen = (x, y) => Math.abs(x - camera.x) < halfW + margin && Math.abs(y - camera.y) < halfH + margin;
    /**
     * Whether anything within a radius of a point is in view: for bodies too big for the plain margin.
     * @param {number} x @param {number} y @param {number} r
     */
    const inView = (x, y, r) => Math.abs(x - camera.x) < halfW + r && Math.abs(y - camera.y) < halfH + r;

    // The water's tint lies only on what the veil drew, never over the depths, which have the water's colour.
    // The pool's ground is one of those depths (`src/render/3d/ground-view.js`).
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    const [hr, hg, hb] = water.tint;
    ctx.fillStyle = `rgba(${hr | 0}, ${hg | 0}, ${hb | 0}, ${water.tint[3].toFixed(3)})`;
    ctx.fillRect(0, 0, width * dpr, height * dpr);
    ctx.restore();
    camera.apply(ctx, dpr, width, height);
    // Rocks lie under everything that swims or drifts.
    if (!this.rocksElsewhere) drawRocks(ctx, s.terrain, camera, halfW, halfH, time);
    // The weed bed's strands rise to the play plane, so cells swim among them.
    if (!this.weedElsewhere) this.weed.drawWeed(ctx, s.terrain, s.water, camera, halfW, halfH, time, this.weedScratch);
    // The water moves on simulation time, so it rests while the game is paused.
    const waterDt = Math.max(0, Math.min(0.1, s.time - this.waterTime));
    this.waterTime = s.time;
    this.ventBubbles.update(s, waterDt);
    this.ventBubbles.draw(ctx, s, camera, halfW, halfH);

    // Cells' positions, interpolated between ticks; the water and everything after need them.
    const sx = this.sx;
    const sy = this.sy;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      const ix = A.prevX[i] + wrapDelta(A.x[i] - A.prevX[i], W) * alpha;
      const iy = A.prevY[i] + wrapDelta(A.y[i] - A.prevY[i], H) * alpha;
      [sx[i], sy[i]] = place(ix, iy);
    }

    this.water.update(s, camera, halfW * 2, halfH * 2, sx, sy, waterDt, time);
    // Flagella and cilia beat faster the harder a cell swims, and whip as it jumps; big bodies beat slower.
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i]) continue;
      const jump = Math.max(0, 1 - (s.time - s.lastJet[i]) / 0.6);
      this.beat[i] += waterDt * tempoOf(A.adultRadius[i]) * (6 + 14 * Math.min(1.5, A.effort[i]) + 30 * jump);
    }
    this.stirForJets(place);
    s.currentAt(camera.x, camera.y, this.flowAt, s.water.z);
    this.ambience.carry(this.flowAt[0] * waterDt, this.flowAt[1] * waterDt);
    this.water.drawMotes(ctx, camera);
    this.currents.update(s.water, camera, halfW * 2, halfH * 2, waterDt);
    this.currents.draw(ctx, camera);
    this.drawBlooms(ctx, place, inView, time);

    // Food: living algae and torn scraps of dead cells.
    if (!this.foodElsewhere) this.foodArt.draw(ctx, s.food, camera, width, height, dpr, time, this.water, W, H, s.time, seenDepth(s));

    this.drawFragments(ctx, place, onScreen, time);

    // Wakes, under the bodies that leave them.
    this.wakes.update(s, sx, sy, waterDt);
    this.wakes.draw(ctx, s, sx, sy, inView);

    // Cells; detail drops when they are only a few pixels across.
    const player = s.playerSlot;

    // Fight marks follow cells by id, since slots are reused.
    const slotOfId = this.slotOfId;
    slotOfId.clear();
    for (let i = 0; i < A.highWater; i++) if (A.alive[i]) slotOfId.set(A.id[i], i);
    this.marks.update(s, camera, halfW, halfH, this.facingOf, slotOfId);
    // A hunting player is shown what fits its mouth, and what it is pressed against but cannot bite.
    const hunting = player >= 0 && A.diet[player] > PREDATOR_DIET;
    const tooBig = hunting ? s.tooBigToBite(player) : -1;
    const playerX = hunting ? sx[player] : 0;
    const playerY = hunting ? sy[player] : 0;
    const playerSense = hunting ? A.senseRadius[player] : 0;
    // The player's eyes watch what matters: a threat first, else the nearest meal; and show how it feels.
    const watch = this.watchFor(player, place);
    const mood = this.moodOf(player);
    if (over !== ctx) {
      // Cells and what is drawn over them go into the upper layer, cleared each frame.
      over.setTransform(1, 0, 0, 1, 0, 0);
      over.clearRect(0, 0, over.canvas.width, over.canvas.height);
      camera.apply(over, dpr, width, height);
      over.imageSmoothingEnabled = true;
      ctx = over;
    }
    // Pose every cell in view once (shared by every backend), then draw them.
    this.poseCells(inView, place, margin, z, watch, mood);
    const poses = this.poses;
    for (let q = 0; q < poses.count; q++) {
      const i = poses.slots[q];
      if (i === player) {
        const hurt = s.time - s.playerHurtAt < 0.6;
        if (hurt) redLight(ctx, poses.x[i], poses.y[i], A.radius[i], /** @type {Phenotype} */ (A.phenotype[i]).aspect, poses.facing[i], 0.75 * (1 - (s.time - s.playerHurtAt) / 0.6));
        if (A.darts[i] > 0) this.drawDartReach(ctx, i, time, z);
      }
      const p = /** @type {Phenotype} */ (A.phenotype[i]);
      const detail = DETAILS[poses.detail[i]];
      const facing = poses.facing[i];
      const x = poses.x[i];
      const y = poses.y[i];
      if (!this.cellsElsewhere) drawCell(ctx, p, x, y, facing, time, A.id[i], detail, poses.lookOf(i, this.look));
      if (detail !== "low") {
        this.marks.drawWounds(ctx, A.id[i], x, y, A.radius[i], p.aspect, facing, p);
        this.drawHeld(ctx, i, sx[i], sy[i], time);
      }
      if (hunting && i !== player && i !== s.mateSlot) {
        if (i === tooBig) this.drawTooBig(ctx, sx[i], sy[i], A.radius[i], time, z);
        else if (Math.hypot(sx[i] - playerX, sy[i] - playerY) - A.radius[i] < playerSense && s.canEat(player, i)) {
          this.drawEdible(ctx, sx[i], sy[i], A.radius[i], A.toxin[i] > 0 && A.toxin[player] <= 0 ? "poison" : A.spines[i] > SPINE_FELT ? "spines" : "", s.canEngulf(player, i), time, z, A.id[i]);
        }
      }
      if (s.paralysed[i] > 0) this.drawParalysis(ctx, sx[i], sy[i], A.radius[i], time, i);
      if (this.poisoned(i, sx[i], sy[i], place)) this.drawPoisoned(ctx, sx[i], sy[i], A.radius[i], time, i);
    }
    // An alga the player is pressed against but cannot fit in its mouth is ringed, as a body too big to bite is.
    const bigFood = player >= 0 ? s.tooBigToEat(player) : -1;
    if (bigFood >= 0) {
      const [fx, fy] = place(s.food.x[bigFood], s.food.y[bigFood]);
      if (onScreen(fx, fy)) this.drawTooBig(ctx, fx, fy, s.food.r[bigFood] * FOOD_BODY, time, z);
    }
    // Debris leaking from wounds drifts over the cells it came from.
    this.marks.drawDebris(ctx, camera, W, H);
    // Toxin hangs over everything in it, so the cells caught inside are seen to be.
    this.drawClouds(ctx, place, onScreen, time);
    this.drawEffects(ctx, place, onScreen);
    if (player >= 0) this.drawFoodCompass(ctx, player, time, z);
    drawCourtship(ctx, s, sx, sy, camera, width, height, dpr);
    this.drawDanger(ctx, camera, width, height, dpr, time, onScreen);
    this.ambience.drawNear(ctx, camera, width, height, dpr, time);
  }

  /**
   * Pose every cell in view for this frame (`this.poses`), in drawing order: where it is drawn, which way
   * it faces, its level of detail and everything its body shows (see `CellPoses`). Read by every backend.
   * Needs `sx`, `sy` and the fight marks updated for this frame.
   * @param {(x: number, y: number, r: number) => boolean} inView
   * @param {(x: number, y: number) => [number, number]} place
   * @param {number} margin world units beyond the view a body may reach into it from
   * @param {number} zoom pixels per world unit
   * @param {[number, number] | null} watch what the player's eyes watch
   * @param {"" | "happy" | "hurt" | "alarm"} mood how the player's eyes read
   */
  poseCells(inView, place, margin, zoom, watch, mood) {
    const s = this.stage;
    const A = s.agents;
    const sx = this.sx;
    const sy = this.sy;
    const poses = this.poses;
    const player = s.playerSlot;
    poses.clear();
    const seen = seenDepth(s);
    for (let i = 0; i < A.highWater; i++) {
      // A cell's flagella and spines reach well beyond its body.
      if (!A.alive[i] || !inView(sx[i], sy[i], A.radius[i] * 3 + margin)) continue;
      // With depth layers, only the bodies the player's line meets are on its plane: the rest, bigger or
      // outgrown, are in the background below it (`DeepBodies`).
      if (seen >= 0 && !meets(seen, A.z[i])) continue;
      const p = /** @type {Phenotype} */ (A.phenotype[i]);
      const detail = cellDetail(A.radius[i] * zoom);
      poses.detail[i] = DETAILS.indexOf(detail);
      const facing = A.heading[i];
      poses.facing[i] = facing;
      poses.add(i);
      poses.vx[i] = A.vx[i];
      poses.vy[i] = A.vy[i];
      poses.fed[i] = Math.min(1, A.energy[i] / A.reproduceAt[i]);
      const jetPulse = Math.max(0, 1 - (s.time - s.lastJet[i]) / 0.6);
      poses.jetPulse[i] = jetPulse;
      poses.beat[i] = this.beat[i];
      poses.stroke[i] = 0.7 + 0.35 * Math.min(1.5, A.effort[i]) + 0.9 * jetPulse;
      const contacts = detail === "low" ? 0 : this.findContacts(i, facing);
      poses.contactCount[i] = contacts;
      const at = i * poses.maxContacts * 2;
      // A body is longer than the circle it meets others by: it is drawn set back, so its mouth and not its middle is
      // at what it touches. The planes it is pressed against are measured from where it is drawn.
      const back = SET_BACK * (p.aspect - 1) * A.radius[i];
      for (let c = 0; c < contacts; c++) {
        poses.contacts[at + c * 2] = this.contacts[c * 2];
        poses.contacts[at + c * 2 + 1] = this.contacts[c * 2 + 1] + back * Math.cos(this.contacts[c * 2]);
      }
      // A biting hunter lunges at its prey and snaps its mouth; a bitten cell flinches where it was hit.
      const chomp = this.marks.chompOf(A.id[i], sx[i], sy[i], place);
      const lunge = chomp ? chomp.lunge * A.radius[i] * 0.15 : 0;
      const x = sx[i] - Math.cos(facing) * back + (chomp ? Math.cos(chomp.toward) * lunge : 0);
      const y = sy[i] - Math.sin(facing) * back + (chomp ? Math.sin(chomp.toward) * lunge : 0);
      poses.x[i] = x;
      poses.y[i] = y;
      // Its mouth works as it eats what does not fight back, too.
      this.motion.update(s, i);
      if (chomp) this.motion.bit(i, s.time - chomp.since);
      const eating = mouthful(detail === "low" ? -1 : s.time - this.motion.biteAt[i], this.eating);
      // It gapes and spreads its whiskers as food comes near, and shuts on it.
      const yearn = (detail === "low" ? 0 : this.motion.yearn[i]) * (1 - eating.grip);
      // A big body is not jerked about by a mouthful.
      const tug = A.radius[i] * TUG * Math.min(1, tempoOf(A.adultRadius[i]));
      poses.x[i] += Math.cos(facing) * eating.tug * tug;
      poses.y[i] += Math.sin(facing) * eating.tug * tug;
      poses.yearn[i] = Math.max(-1, Math.min(1, yearn + eating.tug * 0.9));
      poses.grip[i] = eating.grip > 0 ? eating.grip : -yearn;
      poses.gulp[i] = this.motion.gulpOf(i, s.time);
      poses.bite[i] = Math.max(yearn * 0.95, eating.jaw);
      poses.scale[i] = A.radius[i] / A.adultRadius[i];
      this.marks.flinchOf(A.id[i], this.flinch);
      poses.dent[i] = this.flinch[0];
      poses.dentAt[i] = this.flinch[1];
      const mine = i === player;
      poses.mine[i] = mine ? 1 : 0;
      poses.gaze[i] = mine && watch ? Math.atan2(watch[1] - y, watch[0] - x) - facing : NaN;
      // A blink is the lid that comes up over a contented eye, for a moment.
      poses.mood[i] = eating.shut > 0.5 ? MOODS.indexOf("blink") : mine && mood ? MOODS.indexOf(mood) : s.time - this.motion.biteAt[i] > 1 && blinking(s.time, A.id[i]) ? MOODS.indexOf("blink") : 0;
      // Pseudopods stretch out to a clump they can pull apart, and a hunter's to prey it could swallow whole.
      const prey = detail !== "low" && p.pseudopods > 0.15 ? s.engulfReach(i, A.radius[i] * REACH_FOR) : -1;
      if (prey >= 0) {
        const gap = Math.hypot(sx[prey] - x, sy[prey] - y) - A.radius[i] - A.radius[prey];
        poses.reachAt[i] = Math.atan2(sy[prey] - y, sx[prey] - x) - facing;
        poses.reach[i] = Math.max(0, Math.min(1, 1 - gap / (A.radius[i] * REACH_FOR)));
      } else {
        const clump = detail !== "low" && A.podArc[i] !== 0 ? s.clumpReach(i, CLUMP_FROM) : -1;
        poses.reachAt[i] = NaN;
        poses.reach[i] = 0;
        if (clump >= 0) {
          const dx = wrapDelta(s.food.x[clump] - A.x[i], s.width);
          const dy = wrapDelta(s.food.y[clump] - A.y[i], s.height);
          const gap = Math.hypot(dx, dy) - A.radius[i] - s.food.r[clump] * FOOD_BODY;
          poses.reachAt[i] = Math.atan2(dy, dx) - facing;
          poses.reach[i] = Math.max(0, Math.min(1, (1 - gap / (s.podReachOf(i) * CLUMP_FROM)) * 1.4));
        }
      }
      poses.dartReady[i] = s.dartReady(i);
      poses.toxinReady[i] = s.toxinReady(i);
      this.poseHold(i, x, y, facing);
      poses.flex[i] = Math.max(0, Math.min(1, s.lunging[i] * 2.5));
      // A tissue body swims with its whole length, the more so the more muscle it has, and bends round its turns.
      const many = A.cells[i] > 1;
      // One cell swings its tail and bends too, less, as far as its wall lets it.
      const effort = A.effort[i];
      poses.ripple[i] = many ? (0.07 + 0.1 * A.muscle[i]) * Math.min(1.3, 0.25 + effort + poses.flex[i]) : cellWave(p, effort);
      poses.bend[i] = this.motion.bend[i];
      poses.surge[i] = many ? 0 : 0.045 * Math.min(1.2, effort);
      poses.ball[i] = many && mine ? this.ballOf() : 0;
    }
  }

  /** 1 as the player's line first becomes many cells, falling to 0 as they divide and the body draws out. */
  ballOf() {
    const g = this.stage.goal;
    if (!g.achieved || !(g.achievedAt > 0)) return 0;
    const t = (this.stage.time - g.achievedAt) / CLEAVE_SECONDS;
    return t >= 1 ? 0 : 1 - t;
  }

  /**
   * Pose a body's tentacles: thrown round what they hold, closing quickly and letting go as quickly.
   * @param {number} i
   * @param {number} x where the body is drawn
   * @param {number} y
   * @param {number} facing
   */
  poseHold(i, x, y, facing) {
    const s = this.stage;
    const A = s.agents;
    const poses = this.poses;
    const j = s.holdId[i] ? s.holdSlot[i] : -1;
    const was = poses.grab[i];
    if (j < 0) {
      poses.grab[i] = was > 0.02 ? was * 0.75 : 0;
      return;
    }
    poses.grab[i] = was + (1 - was) * 0.3;
    const scale = A.radius[i] / A.adultRadius[i];
    const dx = (this.sx[j] - x) / scale;
    const dy = (this.sy[j] - y) / scale;
    const c = Math.cos(facing);
    const n = Math.sin(facing);
    poses.holdX[i] = dx * c + dy * n;
    poses.holdY[i] = dy * c - dx * n;
    poses.holdR[i] = A.radius[j] / scale;
  }

  /**
   * New jet jumps throw a burst of water out behind the jumper.
   * @param {(x: number, y: number) => [number, number]} place
   */
  stirForJets(place) {
    const E = this.stage.effects;
    for (let q = Math.max(this.jetSeq, E.oldest); q < E.seq; q++) {
      const k = E.index(q);
      if (E.kind[k] !== FX.jet) continue;
      const [x, y] = place(E.x[k], E.y[k]);
      const [fx, fy] = place(E.x2[k], E.y2[k]);
      const len = Math.hypot(x - fx, y - fy) || 1;
      this.water.burst(x, y, ((x - fx) / len) * 40, ((y - fy) / len) * 40);
    }
    this.jetSeq = E.seq;
  }

  /**
   * Bodies a cell is pressed against, as (angle from its facing, distance to the contact plane) pairs in
   * `this.contacts`, so its membrane can flatten against them. Returns how many there are.
   * @param {number} i
   * @param {number} facing radians
   */
  findContacts(i, facing) {
    const s = this.stage;
    const A = s.agents;
    const near = this.near;
    const found = s.agentGrid.gather(A.x[i], A.y[i], A.radius[i] + MAX_CONTACT_RADIUS, A.x, A.y, near);
    let count = 0;
    for (let q = 0; q < found && count < MAX_CONTACTS; q++) {
      const j = near.index[q];
      if (j === i || !A.alive[j]) continue;
      const d = Math.sqrt(near.d2[q]);
      const reach = A.radius[i] + A.radius[j];
      if (d >= reach + 1.5 || d < 1e-3) continue;
      // The contact plane sits between the two bodies in proportion to their sizes.
      this.contacts[count * 2] = Math.atan2(near.dy[q], near.dx[q]) - facing;
      this.contacts[count * 2 + 1] = (d * A.radius[i]) / reach + 0.4;
      count++;
    }
    return count;
  }

  /**
   * A cell that fits the hunting player's mouth: a closed ring when it could be swallowed whole, else four
   * small corner ticks (bite only), in the mouth's warm colour, dimmer when its spines would make biting
   * it costly, and violet when it is poisonous.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {"" | "spines" | "poison"} harm what biting it would cost
   * @param {boolean} whole small enough to swallow whole (a ring), else only to bite (corner ticks)
   * @param {number} time
   * @param {number} z camera zoom
   * @param {number} seed
   */
  drawEdible(ctx, x, y, r, harm, whole, time, z, seed) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + seed);
    const reach = r * 1.35 + 3 / z;
    const arm = Math.max(2.5 / z, r * 0.3);
    ctx.save();
    const strong = (0.45 + 0.2 * pulse).toFixed(3);
    ctx.strokeStyle = harm === "poison" ? `rgba(206, 120, 246, ${strong})` : harm ? `rgba(255, 205, 150, ${(0.32 + 0.12 * pulse).toFixed(3)})` : `rgba(255, 190, 110, ${(0.65 + 0.25 * pulse).toFixed(3)})`;
    ctx.lineWidth = 2.2 / z;
    ctx.lineCap = "round";
    if (whole) {
      // Small enough to swallow whole: a closed ring, as the pseudopods would close around it.
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(x, y, reach * (1 - 0.06 * pulse), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    for (let n = 0; n < 4; n++) {
      const a = Math.PI / 4 + (n * Math.PI) / 2;
      const cx = x + Math.cos(a) * reach;
      const cy = y + Math.sin(a) * reach;
      // Each tick is an L opening toward the cell.
      const ax = -Math.sign(Math.cos(a));
      const ay = -Math.sign(Math.sin(a));
      ctx.beginPath();
      ctx.moveTo(cx + ax * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + ay * arm);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * A cell the hunting player is pressed against but cannot fit in its mouth: a broken grey-red ring.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {number} time
   * @param {number} z camera zoom
   */
  drawTooBig(ctx, x, y, r, time, z) {
    ctx.save();
    ctx.strokeStyle = `rgba(255, 150, 130, ${(0.55 + 0.2 * Math.sin(time * 6)).toFixed(3)})`;
    ctx.lineWidth = 1.6 / z;
    ctx.setLineDash([4 / z, 4 / z]);
    ctx.lineDashOffset = -time * 8 / z;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.15 + 2 / z, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Recent bites, spine hits, darts, jets and toxin releases, read from the stage's effects log (a bite also shows as
   * a wound and a chomp, `FightMarks`; prey swallowed whole goes down as a meal, `Meals`).
   * @param {CanvasRenderingContext2D} ctx
   * @param {(x: number, y: number) => [number, number]} place
   * @param {(x: number, y: number) => boolean} onScreen
   */
  drawEffects(ctx, place, onScreen) {
    const s = this.stage;
    const E = s.effects;
    const seen = seenDepth(s);
    ctx.save();
    ctx.lineCap = "round";
    for (let q = E.oldest; q < E.seq; q++) {
      const k = E.index(q);
      const age = s.time - E.time[k];
      if (age < 0 || age > 0.6) continue;
      const [x, y] = place(E.x[k], E.y[k]);
      if (!onScreen(x, y)) continue;
      const size = E.size[k];
      const kind = E.kind[k];
      // What happens in the water below is not on this plane.
      if (seen >= 0 && E.z[k] >= 0 && !meets(seen, E.z[k])) continue;
      if (kind === FX.graze) {
        // Flecks of green biofilm scraped from the rock, drifting off and fading.
        const t = age / 0.6;
        ctx.fillStyle = `rgba(150, 215, 110, ${(0.85 * (1 - t)).toFixed(3)})`;
        for (let n = 0; n < 5; n++) {
          const a = (n / 5) * Math.PI * 2 + k * 2.3;
          const d = size * (0.15 + 0.5 * t);
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, Math.max(0.4, size * 0.07 * (1 - 0.5 * t)), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === FX.spine) {
        // A bright starburst: the attacker has been stabbed.
        const t = age / 0.45;
        if (t > 1) continue;
        ctx.strokeStyle = `rgba(255, 246, 200, ${(1 - t).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, size * 0.08);
        for (let n = 0; n < 8; n++) {
          const a = (n / 8) * Math.PI * 2 + k;
          const r0 = size * (0.3 + 0.9 * t);
          const r1 = r0 + size * 0.45 * (1 - t);
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
          ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
          ctx.stroke();
        }
      } else if (kind === FX.burst) {
        // A cell bursting open: its membrane snaps into flying shards around a quick flash, in its own colour. Its debris is thrown by `FightMarks`.
        const t = age / 0.5;
        if (t > 1) continue;
        const hue = Math.round(E.hue[k]);
        const ease = 1 - (1 - t) * (1 - t);
        // A brief flash, gone within the first fifth of the burst.
        const flash = Math.max(0, 1 - t * 5);
        if (flash > 0) {
          ctx.fillStyle = `hsla(${hue}, 70%, 90%, ${(0.6 * flash).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, size * (0.7 + 0.6 * ease), 0, Math.PI * 2);
          ctx.fill();
        }
        // Shards of membrane, each a short arc flung outwards and turning as it goes.
        const shards = 7;
        ctx.lineWidth = Math.max(0.7, size * 0.09);
        ctx.strokeStyle = `hsla(${hue}, 45%, 62%, ${(1 - t).toFixed(3)})`;
        for (let n = 0; n < shards; n++) {
          const a = (n / shards) * Math.PI * 2 + k * 1.7;
          const out = size * (1 + 1.8 * ease);
          const cx = x + Math.cos(a) * out;
          const cy = y + Math.sin(a) * out;
          const spin = a + t * 3 * (n % 2 ? 1 : -1);
          ctx.beginPath();
          ctx.arc(cx - Math.cos(spin) * size * 0.4, cy - Math.sin(spin) * size * 0.4, size * 0.4, spin - 0.5, spin + 0.5);
          ctx.stroke();
        }
      } else if (kind === FX.bite) {
        // Torn: red splinters fanned out from the bite, away from the jaw and back past it, as Spore's are.
        const t = age / 0.5;
        if (t > 1) continue;
        const biter = this.slotOfId.get(E.by[k]);
        const way = biter === undefined ? k : Math.atan2(y - this.sy[biter], x - this.sx[biter]);
        const out = 1 - (1 - t) ** 3;
        const reach = Math.max(12, size * 2.7);
        for (let n = 0; n < 13; n++) {
          const jag = hash01(k, 300 + n);
          const a = way + ((n + 0.5) / 13 - 0.5) * 3.8 + (jag - 0.5) * 0.25;
          const far = reach * (0.4 + (0.55 + 0.75 * hash01(k, 320 + n)) * out);
          ctx.fillStyle = `rgba(${225 + Math.round(30 * jag)}, ${34 + Math.round(40 * jag)}, 26, ${(1 - t * t).toFixed(3)})`;
          bolt(ctx, x, y, a, far, reach * (0.3 + 0.28 * jag) * (1 - 0.5 * t), reach * 0.055);
        }
      } else if (kind === FX.prick) {
        // A prick is a scratch, not a stab: three short, pale ticks pointing back at the spines.
        const t = age / 0.3;
        if (t > 1) continue;
        const [sx, sy] = place(E.x2[k], E.y2[k]);
        ctx.strokeStyle = `rgba(255, 236, 214, ${(0.85 * (1 - t)).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.6, size * 0.05);
        const base = Math.atan2(sy - y, sx - x) + k;
        for (let n = 0; n < 3; n++) {
          const a = base + (n - 1) * 0.7;
          const r0 = size * (0.15 + 0.35 * t);
          const r1 = r0 + size * 0.25 * (1 - t);
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
          ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
          ctx.stroke();
        }
      } else if (kind === FX.dart) {
        // A bright dart on its thread, flying from the shooter, then a flash where it strikes.
        const t = age / 0.45;
        if (t > 1) continue;
        const [fx, fy] = place(E.x2[k], E.y2[k]);
        const fly = Math.min(1, t * 4);
        const hx = fx + (x - fx) * fly;
        const hy = fy + (y - fy) * fly;
        ctx.strokeStyle = `rgba(200, 245, 255, ${(0.55 * (1 - t)).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = `rgba(235, 252, 255, ${(1 - t).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (fly >= 1) {
          const f = (t - 0.25) / 0.75;
          ctx.fillStyle = `rgba(190, 240, 255, ${(0.9 * (1 - f)).toFixed(3)})`;
          for (let n = 0; n < 6; n++) bolt(ctx, x, y, (n / 6) * Math.PI * 2 + k, size * (0.5 + 0.9 * f), size * 0.45, size * 0.09);
        }
      } else if (kind === FX.jet || kind === FX.lunge) {
        // A squirt of water out of the rear: a jet of droplets and a spreading ring.
        const t = age / 0.55;
        if (t > 1) continue;
        const [fx, fy] = place(E.x2[k], E.y2[k]);
        const dx = x - fx;
        const dy = y - fy;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        ctx.strokeStyle = `rgba(215, 245, 255, ${(0.7 * (1 - t)).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, size * 0.1 * (1 - t));
        ctx.beginPath();
        ctx.ellipse(x + ux * size * 0.6 * t, y + uy * size * 0.6 * t, size * (0.4 + 1.1 * t), size * (0.25 + 0.7 * t), Math.atan2(uy, ux), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(225, 250, 255, ${(0.75 * (1 - t)).toFixed(3)})`;
        for (let n = 0; n < 5; n++) {
          const along = size * (0.3 + t * (1.4 + n * 0.35));
          const side = (((k * 7 + n * 13) % 9) / 9 - 0.5) * size * 0.6 * t;
          ctx.beginPath();
          ctx.arc(x + ux * along - uy * side, y + uy * along + ux * side, Math.max(0.6, size * 0.08 * (1 - t)), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === FX.cloud) {
        // The puff of release.
        const t = age / 0.5;
        if (t > 1) continue;
        ctx.strokeStyle = `rgba(200, 140, 230, ${(0.8 * (1 - t)).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, size * 0.15 * (1 - t));
        ctx.beginPath();
        ctx.arc(x, y, size * (1.2 + 1.6 * t), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * Mark the nearest predator that could eat the player: a pulsing red light round it when it is in view, an arrow
   * at the edge of the screen pointing to it when it is not.
   * @param {CanvasRenderingContext2D} ctx
   * @param {import("./camera.js").Camera} camera
   * @param {number} width
   * @param {number} height
   * @param {number} dpr
   * @param {number} time
   * @param {(x: number, y: number) => boolean} onScreen
   */
  drawDanger(ctx, camera, width, height, dpr, time, onScreen) {
    const s = this.stage;
    const d = s.dangerSlot;
    if (d < 0 || !s.agents.alive[d]) return;
    const x = this.sx[d];
    const y = this.sy[d];
    const r = s.agents.radius[d];
    const pulse = 0.55 + 0.45 * Math.sin(time * 6);
    if (onScreen(x, y)) {
      redLight(ctx, this.poses.x[d], this.poses.y[d], r, /** @type {Phenotype} */ (s.agents.phenotype[d]).aspect, s.agents.heading[d], 0.2 + 0.24 * pulse);
      return;
    }
    const [px, py] = camera.worldToScreen(x, y, width, height);
    const cx = width / 2;
    const cy = height / 2;
    const dx = px - cx;
    const dy = py - cy;
    const inset = 30;
    const scale = Math.min((cx - inset) / Math.max(1e-6, Math.abs(dx)), (cy - inset) / Math.max(1e-6, Math.abs(dy)));
    const ex = cx + dx * scale;
    const ey = cy + dy * scale;
    const a = Math.atan2(dy, dx);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(ex, ey);
    ctx.fillStyle = `rgba(255, 80, 60, ${(0.12 + 0.12 * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(a);
    ctx.fillStyle = `rgba(255, 110, 90, ${(0.7 + 0.3 * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, -13);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-10, 13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /**
   * Where the player's eyes look, in camera-relative world units: the predator closing in, else the
   * nearest food it could eat within its senses; null when there is nothing to watch.
   * @param {number} player slot, or -1
   * @param {(x: number, y: number) => [number, number]} place
   * @returns {[number, number] | null}
   */
  watchFor(player, place) {
    const s = this.stage;
    if (player < 0) return null;
    const d = s.dangerSlot;
    if (d >= 0 && s.agents.alive[d]) return [this.sx[d], this.sy[d]];
    const A = s.agents;
    const x = A.x[player];
    const y = A.y[player];
    const sense = A.senseRadius[player];
    const food = s.food;
    let best = sense * sense;
    let bx = 0;
    let by = 0;
    let found = false;
    for (let k = 0; k < food.count; k++) {
      // Only what it could and would eat catches its eye.
      if (s.foodValue(player, k) <= 0) continue;
      const dx = wrapDelta(food.x[k] - x, s.width);
      const dy = wrapDelta(food.y[k] - y, s.height);
      const d2 = dx * dx + dy * dy;
      if (d2 < best) {
        best = d2;
        bx = food.x[k];
        by = food.y[k];
        found = true;
      }
    }
    return found ? place(bx, by) : null;
  }

  /**
   * How the player's cell feels, for its eyes: smarting just after being hurt, alarmed with a predator
   * close, content just after a meal.
   * @param {number} player
   * @returns {"" | "happy" | "hurt" | "alarm"}
   */
  moodOf(player) {
    const s = this.stage;
    if (player < 0) return "";
    if (s.time - s.playerHurtAt < 0.8) return "hurt";
    if (s.dangerSlot >= 0 && s.dangerDist < 120) return "alarm";
    const E = s.effects;
    const id = s.agents.id[player];
    for (let q = E.seq - 1; q >= Math.max(E.oldest, E.seq - 64); q--) {
      const k = E.index(q);
      if (s.time - E.time[k] > 0.7) break;
      if ((E.kind[k] === FX.eat || E.kind[k] === FX.meat) && E.who[k] === id) return "happy";
    }
    return "";
  }

  /**
   * The player's food compass: small chevrons just outside its body pointing at the best food it can
   * sense (what fits its mouth and suits its diet, and gene fragments), green for algae, red for meat,
   * gold for fragments and for a hunter's remains while they would bring a jaw, stronger for richer food. Senses decide what shows: nothing beyond them does.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} player
   * @param {number} time
   * @param {number} z camera zoom
   */
  drawFoodCompass(ctx, player, time, z) {
    const s = this.stage;
    const A = s.agents;
    const cx = this.sx[player];
    const cy = this.sy[player];
    const body = A.radius[player];
    const sense = A.senseRadius[player];
    const wx = A.x[player];
    const wy = A.y[player];
    const P = this.pointers;
    P.count = 0;
    /**
     * Keep the best few targets, by value over distance.
     * @param {number} score
     * @param {number} angle
     * @param {number} kind
     * @param {number} strength
     */
    const offer = (score, angle, kind, strength) => {
      let at = P.count < FOOD_POINTERS ? P.count++ : -1;
      if (at < 0) {
        let worst = 0;
        for (let q = 1; q < FOOD_POINTERS; q++) if (P.score[q] < P.score[worst]) worst = q;
        if (P.score[worst] >= score) return;
        at = worst;
      }
      P.score[at] = score;
      P.angle[at] = angle;
      P.kind[at] = kind;
      P.strength[at] = strength;
    };
    const food = s.food;
    const jawless = s.wantsBite(player);
    for (let k = 0; k < food.count; k++) {
      const dx = wrapDelta(food.x[k] - wx, s.width);
      const dy = wrapDelta(food.y[k] - wy, s.height);
      const d2 = dx * dx + dy * dy;
      // What is left of a hunter carries the jaw a line without one wants: pointed to as the gene it is.
      const jaw = jawless && food.bite[k] > 0;
      if (d2 > (jaw ? sense + GENE_SCENT : sense) ** 2) continue;
      const value = s.foodValue(player, k);
      if (value <= 0) continue;
      const d = Math.sqrt(d2);
      if (jaw) {
        offer((2 * RICH_FOOD) / (d + 20), Math.atan2(dy, dx), 2, 1);
        continue;
      }
      offer(value / (d + 20), Math.atan2(dy, dx), food.kind[k], Math.min(1, value / RICH_FOOD));
    }
    const F = s.fragments;
    for (let k = 0; k < F.count; k++) {
      if (!F.loose[k]) continue;
      const dx = wrapDelta(F.x[k] - wx, s.width);
      const dy = wrapDelta(F.y[k] - wy, s.height);
      const d2 = dx * dx + dy * dy;
      // A gene to pick up is worth a trip, so it is pointed to from further off than a meal.
      if (d2 > (sense + GENE_SCENT) ** 2) continue;
      offer((2 * RICH_FOOD) / (Math.sqrt(d2) + 20), Math.atan2(dy, dx), 2, 1);
    }
    // Rocks with biofilm worth grazing, pointed at their nearest edge.
    const T = s.terrain;
    for (let k = 0; k < T.rockCount; k++) {
      const dx = wrapDelta(T.rockX[k] - wx, s.width);
      const dy = wrapDelta(T.rockY[k] - wy, s.height);
      const gap = Math.hypot(dx, dy) - T.rockR[k];
      if (gap > sense || gap < body * 0.5) continue;
      const value = s.grazeValue(player, k);
      if (value < 0.02) continue;
      offer(value / (Math.max(0, gap) + 20), Math.atan2(dy, dx), 3, Math.min(1, value / RICH_FOOD));
    }
    if (P.count === 0) return;
    // Just outside the player's halo (drawn at 1.9 body radii), so they never sit on the cell.
    const ring = body * 1.98 + 9 / z;
    const size = 7 / z;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.6 / z;
    for (let q = 0; q < P.count; q++) {
      const a = P.angle[q];
      const strength = P.strength[q];
      const bob = (1.5 / z) * Math.sin(time * 4 + q * 2);
      const px = cx + Math.cos(a) * (ring + bob);
      const py = cy + Math.sin(a) * (ring + bob);
      // Algae green, meat red, fragments gold, a rock's biofilm teal.
      const hue = P.kind[q] === 3 ? 165 : P.kind[q] === 2 ? 48 : P.kind[q] === 1 ? 6 : 110;
      const sat = P.kind[q] === 1 ? 75 : 60;
      ctx.strokeStyle = `hsla(${hue}, ${sat}%, 64%, ${(0.45 + 0.55 * strength).toFixed(3)})`;
      const len = size * (0.8 + 0.5 * strength);
      const bx = Math.cos(a);
      const by = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(px - bx * len + -by * len * 0.8, py - by * len + bx * len * 0.8);
      ctx.lineTo(px, py);
      ctx.lineTo(px - bx * len - -by * len * 0.8, py - by * len - bx * len * 0.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Loose gene fragments: short, glowing double helices that slowly turn, fading as they degrade.
   * @param {CanvasRenderingContext2D} ctx
   * @param {(x: number, y: number) => [number, number]} place
   * @param {(x: number, y: number) => boolean} onScreen
   * @param {number} time
   */
  drawFragments(ctx, place, onScreen, time) {
    const F = this.stage.fragments;
    ctx.lineCap = "round";
    // As big beside a body as beside a speck.
    const player = this.stage.playerSlot;
    const big = Math.max(1, player < 0 ? 1 : this.stage.agents.adultRadius[player] / 11);
    for (let k = 0; k < F.count; k++) {
      const [fx, fy] = place(F.x[k], F.y[k] + Math.sin(time * 1.1 + k) * 1.5);
      if (!onScreen(fx, fy)) continue;
      const colours = this.fragmentCss[F.gene[k]];
      ctx.globalAlpha = Math.min(1, (FRAGMENT_LIFETIME - F.age[k]) / 5);
      ctx.fillStyle = colours.glow;
      ctx.beginPath();
      ctx.arc(fx, fy, 8 * big, 0, Math.PI * 2);
      ctx.fill();
      // A ring that beats outwards, so it is seen for the find it is.
      const beat = (time * 0.7 + k * 0.37) % 1;
      ctx.strokeStyle = colours.solid;
      ctx.globalAlpha *= 0.55 * (1 - beat);
      ctx.lineWidth = 0.8 * big;
      ctx.beginPath();
      ctx.arc(fx, fy, (6 + 8 * beat) * big, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = Math.min(1, (FRAGMENT_LIFETIME - F.age[k]) / 5);
      const a = k * 1.3 + time * 0.5;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.strokeStyle = colours.solid;
      ctx.lineWidth = 0.9 * big;
      for (let strand = 0; strand < 2; strand++) {
        ctx.beginPath();
        for (let q = 0; q <= 10; q++) {
          const u = -6 + q * 1.2;
          const v = Math.sin(u * 0.9 + time * 3 + strand * Math.PI) * 1.8;
          const px = fx + (u * c - v * s) * big;
          const py = fy + (u * s + v * c) * big;
          if (q === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * The player's dart reach: a faint ring, brighter when ready, and a mark on the cell Q would hit.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} i the player's slot
   * @param {number} time
   * @param {number} zoom
   */
  drawDartReach(ctx, i, time, zoom) {
    const s = this.stage;
    const A = s.agents;
    const ready = s.reload[i] <= 0;
    ctx.save();
    ctx.strokeStyle = ready ? "rgba(190, 240, 255, 0.28)" : "rgba(190, 240, 255, 0.1)";
    ctx.lineWidth = 1.2 / zoom;
    ctx.setLineDash([3 / zoom, 5 / zoom]);
    ctx.beginPath();
    ctx.arc(this.sx[i], this.sy[i], A.radius[i] + A.dartRange[i], 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const target = ready ? s.nearestTarget(i, A.dartRange[i]) : -1;
    if (target >= 0) {
      // Four ticks closing in on the target.
      const x = this.sx[target];
      const y = this.sy[target];
      const r = A.radius[target] * 1.4 + 3 + Math.sin(time * 6) * 1.2;
      ctx.strokeStyle = "rgba(200, 245, 255, 0.85)";
      ctx.lineWidth = 1.6 / zoom;
      for (let q = 0; q < 4; q++) {
        const a = (q * Math.PI) / 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.lineTo(x + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * Toxin clouds: a swirling violet haze of puffs that spreads and thins as it fades.
   * @param {CanvasRenderingContext2D} ctx
   * @param {(x: number, y: number) => [number, number]} place
   * @param {(x: number, y: number) => boolean} onScreen
   * @param {number} time
   */
  drawClouds(ctx, place, onScreen, time) {
    const C = this.stage.clouds;
    const seen = seenDepth(this.stage);
    for (let k = 0; k < C.count; k++) {
      // One in another layer neither harms nor hides anything here.
      if (seen >= 0 && !meets(seen, C.z[k])) continue;
      const [x, y] = place(C.x[k], C.y[k]);
      const reach = C.reach(k);
      if (!onScreen(x, y) && !onScreen(x + reach, y) && !onScreen(x - reach, y)) continue;
      const fade = 1 - C.age[k] / CLOUD_LIFETIME;
      const strength = 0.5 + 0.5 * C.strength[k];
      // A soft body of haze, then puffs that drift and turn within it.
      const g = ctx.createRadialGradient(x, y, 0, x, y, reach);
      g.addColorStop(0, `rgba(200, 120, 245, ${(0.32 * fade * strength).toFixed(3)})`);
      g.addColorStop(0.7, `rgba(180, 110, 235, ${(0.18 * fade).toFixed(3)})`);
      g.addColorStop(1, "rgba(160, 220, 150, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, reach, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(214, 150, 255, ${(0.14 * fade * strength).toFixed(3)})`;
      for (let p = 0; p < 7; p++) {
        const a = p * 0.9 + C.owner[k] + time * (p % 2 ? 0.5 : -0.4);
        const d = reach * (0.3 + 0.12 * (p % 4));
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, reach * (0.28 + 0.04 * (p % 3)), 0, Math.PI * 2);
        ctx.fill();
      }
      // A thin, rippling edge where the toxin stops.
      ctx.strokeStyle = `rgba(220, 170, 255, ${(0.35 * fade).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.6, reach * 0.025);
      ctx.setLineDash([reach * 0.12, reach * 0.08]);
      ctx.lineDashOffset = -time * reach * 0.3;
      ctx.beginPath();
      ctx.arc(x, y, reach, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /**
   * Whether a cell sits inside a toxin cloud that does not spare it, and is hurt by it (read from the stage).
   * @param {number} i
   * @param {number} x placed position
   * @param {number} y
   * @param {(x: number, y: number) => [number, number]} place
   */
  poisoned(i, x, y, place) {
    const s = this.stage;
    const A = s.agents;
    if (A.toxin[i] >= 1) return false;
    const C = s.clouds;
    for (let k = 0; k < C.count; k++) {
      if (!s.sameLayer(A.z[i], C.z[k]) || s.spares(k, i)) continue;
      const [cx, cy] = place(C.x[k], C.y[k]);
      if (Math.hypot(cx - x, cy - y) < C.reach(k) + A.radius[i]) return true;
    }
    return false;
  }

  /**
   * A poisoned cell: violet bubbles rising off its skin, so the toxin's bite can be seen.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {number} time
   * @param {number} seed
   */
  drawPoisoned(ctx, x, y, r, time, seed) {
    for (let n = 0; n < 8; n++) {
      const t = (time * 1.4 + hash01(seed, 360 + n)) % 1;
      const a = hash01(seed + Math.floor(time * 1.4 + hash01(seed, 360 + n)), 370 + n) * Math.PI * 2;
      const d = r * (0.6 + 0.8 * t);
      ctx.fillStyle = `rgba(205, 110, 245, ${(0.75 * Math.sin(Math.PI * t)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.06 + 0.1 * t), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * A paralysed cell: sparks that jump about its skin where the dart's toxin holds it.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {number} time
   * @param {number} seed
   */
  drawParalysis(ctx, x, y, r, time, seed) {
    const beat = Math.floor(time * 11);
    ctx.fillStyle = `rgba(190, 240, 255, ${(0.6 + 0.3 * Math.sin(time * 23 + seed)).toFixed(3)})`;
    for (let n = 0; n < 5; n++) bolt(ctx, x, y, hash01(seed + beat, 340 + n) * Math.PI * 2, r * (0.75 + 0.35 * hash01(seed + beat, 350 + n)), r * 0.42, r * 0.07);
  }

  /**
   * Fragments a cell carries, as small glowing beads circling inside it.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} i slot
   * @param {number} x
   * @param {number} y
   * @param {number} time
   */
  drawHeld(ctx, i, x, y, time) {
    const H = this.stage.held;
    const r = this.stage.agents.radius[i] * 0.42;
    for (let k = 0; k < HELD_SLOTS; k++) {
      const gene = H.gene[i * HELD_SLOTS + k];
      if (gene < 0) continue;
      const a = time * 0.9 + (k * Math.PI * 2) / HELD_SLOTS + i;
      ctx.fillStyle = this.fragmentCss[gene].solid;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
