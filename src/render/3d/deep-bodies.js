// @ts-check
// The bodies below the Cell stage's play plane, big and soft in the haze, as Spore shows them
// (docs/design/cell-stage.md, "Depth layers and the descent"). They are drawn blurred into a picture of
// their own, with clear water around them, which the renderer that owns them lays down under the play
// plane and over the pool's floor: in 3D on the play plane's canvas (`CellPoolView`), so the floor and
// the water's light lie beneath them, and in the 2D backend on the depths' canvas (`DepthStack`).
//
// With depth layers on (`CellStage.depthLayers`), they are the pool's real bodies the player's line does not
// meet, each where it is: bigger ones as deep as they lie, which rise and come into focus where they swim
// as the line grows and settles deeper, arriving on the play plane at their own size; and life the line has
// outgrown, which sinks into the background as it grows, shrinking out of sight (as Spore's earlier levels
// do: one growth on, the old neighbours are still on the plane, as harmless prey). Without
// layers the pool is one plane, and the depths show the pool's bodies of each step still to come, swimming
// in layers that rise as the line descends (`Descent`).
// Render-only: it reads the stage and never writes it.

import * as THREE from "three";
import { CELL_STYLES, CellBatch } from "./cell-batch.js";
import { fitPoolCamera } from "./pool-camera.js";
import { lightPool } from "./cell-pool-view.js";
import { DEPTH_STEPS, aboveSteps, belowSteps, homeView, seenDepth, stepOfSlot } from "../cell-descent.js";
import { meets } from "../../core/stages/depth.js";
import { Rng } from "../../core/rng.js";
import { expressCell } from "../../core/phenotype.js";
import { founderGenome, founderOf } from "../../core/stages/founders.js";
import { wrapCoord, wrapDelta } from "../../core/spatial.js";
import { hash01 } from "../procedural.js";
import { blinking, cellWave, tempoOf } from "../cell-motion.js";

/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */
/** @typedef {import("./cell-batch.js").CellBatchPose} CellBatchPose */
/** @typedef {import("../../core/stages/cell.js").CellStage} CellStage */

const TAU = Math.PI * 2;
/** The depths' resolution, as a share of the screen's: soft, and cheap. */
export const DEEP_RESOLUTION = 0.4;
/** How far apart the layers lie, in heights of the camera over the play plane. */
export const LAYER_GAP = 0.9;
/**
 * How much bigger than its own size a stand-in body is drawn for each step below the play plane it lies
 * (layers off, when the pool's bodies of each step are shown below without their sizes setting their depth).
 */
export const GIANT_GROWTH = 2.6;
/**
 * The same for the real bodies below (layers on), which are already as much bigger than the line as their
 * depth says: enough to read as giants through the haze, as Spore's do, and 1 on arriving at the plane.
 */
export const REAL_GROWTH = 1.7;
/**
 * Life the line has outgrown sinks out of sight this many times sooner than what is still to come fades: the depths show
 * the big things ahead, not the small ones behind (the user, 2026-12-28).
 */
const OUTGROWN = 30;
/**
 * The real bodies below are seen to swim no faster than this, in their own lengths a second, and turn no faster than
 * this, radians a second: a giant far down moves slowly, which is much of what says it is a giant (the user,
 * 2026-12-28: the background's organisms were too fast). A body is drawn following its true place at that pace; as the
 * line nears its depth it is let catch up, so it arrives on the play plane where it is.
 */
const DRIFT_PACE = 0.16;
const DRIFT_TURN = 0.2;
/** Layers this many steps below the play plane and deeper are lost in the haze. */
export const DEEPEST = 3;
/** The most bodies a layer holds, spread over the pool's whole area (layers off). */
const GIANT_SLOTS = 32;
/** About how many of a layer's bodies are in view one step below (layers off): few, so the depths stay calm. */
const GIANTS_IN_VIEW = 0.6;
/** Seconds between choosing again, from the pool, the bodies of the slots out of view (layers off). */
const RESAMPLE_SECONDS = 9;
/** How fast the bodies below swim, in body lengths a second, at most and least (layers off). */
const SWIM_PACE = [0.12, 0.3];
/** The deep cells' style: the play plane's, without the halo, which would glow through the haze. */
const DEEP_STYLE = Object.freeze({ ...CELL_STYLES.blend, halo: 0 });
/** The blur's passes, each this many pixels between taps at the depths' resolution. */
const BLUR_PASSES = Object.freeze([1, 2]);
/**
 * With depth layers, the real bodies below are drawn in bands this many steps deep (see `belowSteps`), each
 * band a batch that fades as one: the bands nearest the plane fade as their bodies arrive on it, the
 * deepest into the haze.
 */
export const BAND_STEPS = 0.5;
/** Bands of real bodies: down to `DEEPEST`, where the haze takes them. */
const BANDS = Math.ceil(DEEPEST / BAND_STEPS);

/**
 * How much of a body this many steps below the plane shows: fading in from the haze and, nearest the plane,
 * out as it arrives there, where the play plane draws it sharp. 0 to 1.
 * @param {number} rel steps below the play plane
 */
export function deepFade(rel) {
  return smooth(-0.15, 0.35, rel) * (1 - smooth(DEEPEST - 1.8, DEEPEST, rel));
}

/**
 * A body of the pool drawn below, as it was when chosen.
 * @typedef {object} DeepBody
 * @property {Phenotype} p
 * @property {number} seed
 * @property {number} radius world units
 */

/**
 * A body swimming below (layers off); positions wrap with the pool, so the depths do too.
 * @typedef {object} GiantSlot
 * @property {number} x world units
 * @property {number} y
 * @property {number} heading the way it swims, radians
 * @property {number} pace body lengths a second
 * @property {number} wander how much its course wanders
 * @property {number} phase
 * @property {number} pick where among the step's bodies it picks its own, 0..1
 * @property {number} seen the frame it was last in view
 * @property {DeepBody | null} body
 */

/**
 * Blurs a picture in two passes of a 9-tap Gaussian, keeping its clear water clear: the result, in `a`, is
 * premultiplied by its alpha, ready to lay over what is under it (`DeepBodies.composite`).
 */
export class Blur {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {number} resolution the picture's size as a share of the renderer's drawing buffer
   */
  constructor(renderer, resolution) {
    this.renderer = renderer;
    this.resolution = resolution;
    this.a = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
    this.b = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: null }, uStep: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform vec2 uStep;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uTex, vUv) * 0.227;
          c += (texture2D(uTex, vUv + uStep * 1.38) + texture2D(uTex, vUv - uStep * 1.38)) * 0.316;
          c += (texture2D(uTex, vUv + uStep * 3.23) + texture2D(uTex, vUv - uStep * 3.23)) * 0.070;
          gl_FragColor = c;
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blur);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.size = new THREE.Vector2();
  }

  /**
   * Draw a scene into the picture over clear water, blurred.
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   */
  render(scene, camera) {
    const r = this.renderer;
    r.getDrawingBufferSize(this.size);
    const w = Math.max(1, Math.round(this.size.x * this.resolution));
    const h = Math.max(1, Math.round(this.size.y * this.resolution));
    if (this.a.width !== w || this.a.height !== h) {
      this.a.setSize(w, h);
      this.b.setSize(w, h);
    }
    r.setRenderTarget(this.a);
    r.setClearColor(0x000000, 0);
    r.autoClear = true;
    r.render(scene, camera);
    this.quad.material = this.blur;
    // Two passes, the second wider: the depths are well out of focus, as Spore's are.
    for (const spread of BLUR_PASSES) {
      this.blur.uniforms.uTex.value = this.a.texture;
      this.blur.uniforms.uStep.value.set(spread / w, 0);
      r.setRenderTarget(this.b);
      r.render(this.quadScene, this.quadCamera);
      this.blur.uniforms.uTex.value = this.b.texture;
      this.blur.uniforms.uStep.value.set(0, spread / h);
      r.setRenderTarget(this.a);
      r.render(this.quadScene, this.quadCamera);
    }
    r.setRenderTarget(null);
  }

  dispose() {
    this.a.dispose();
    this.b.dispose();
    this.blur.dispose();
  }
}

/** Most rings on the water that bend what lies under it at once. */
export const BENDS = 8;

/**
 * Lays a premultiplied picture over what the canvas already holds.
 * Rings on the water bend it (`uRings`: middle and radius in the picture's own height, and strength).
 * @param {THREE.Texture} texture
 * @param {boolean} [linear] whether its colours are linear, to be brought to the canvas's; else they are laid down as they are
 */
export function compositeMaterial(texture, linear = true) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: texture },
      uRings: { value: Array.from({ length: BENDS }, () => new THREE.Vector4()) },
      uAspect: { value: 1 },
    },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex;
      uniform vec4 uRings[${BENDS}];
      uniform float uAspect;
      varying vec2 vUv;
      void main() {
        // The swell of a ring bends what is seen through it, as a lens does, towards and away from its middle by turns.
        vec2 at = vUv;
        for (int k = 0; k < ${BENDS}; k++) {
          if (uRings[k].w <= 0.0) continue;
          vec2 d = (vUv - uRings[k].xy) * vec2(uAspect, 1.0);
          float r = length(d) / uRings[k].z;
          float back = (1.0 - r) / 0.42;
          if (back <= 0.0 || back >= 1.6) continue;
          float swell = sin(back * 9.0) * exp(-back * 1.9) * smoothstep(0.0, 0.12, back) * uRings[k].w;
          at -= normalize(d + 1e-5) / vec2(uAspect, 1.0) * swell * uRings[k].z * 0.16;
        }
        vec4 c = texture2D(uTex, at);
        float a = clamp(c.a, 0.0, 1.0);
        // The picture is linear and premultiplied: bring its colour to the canvas's, then premultiply again.
        gl_FragColor = vec4(a > 0.0 ? c.rgb / a : vec3(0.0), 1.0);
        ${linear ? "#include <colorspace_fragment>" : ""}
        gl_FragColor = vec4(gl_FragColor.rgb * a, a);
      }`,
  });
}

/** One layer below (layers off): a step's bodies, drawn by a batch of their own so the layer fades as one. */
class DeepLayer {
  /**
   * @param {number} step
   * @param {Rng} rng
   * @param {number} width the pool's
   * @param {number} height
   */
  constructor(step, rng, width, height) {
    this.step = step;
    this.batch = new CellBatch({ style: DEEP_STYLE, capacity: 16, fadable: true });
    /** @type {GiantSlot[]} */
    this.slots = [];
    for (let k = 0; k < GIANT_SLOTS; k++) {
      this.slots.push({
        x: rng.next() * width,
        y: rng.next() * height,
        heading: rng.range(-Math.PI, Math.PI),
        pace: rng.range(SWIM_PACE[0], SWIM_PACE[1]),
        wander: rng.range(0.15, 0.4),
        phase: rng.range(0, TAU),
        pick: rng.next(),
        seen: -1,
        body: null,
      });
    }
  }
}

/**
 * The giants far below (the user, 2026-12-28: the background is to show the bigger things to come, as Spore's does). The
 * pool's own bodies are drawn below wherever they are, but few are much bigger than a line that has grown; so in the open
 * water under every step a few of the kinds that live deepest pass by, a good part of the view across, very slowly. They
 * are only drawn: they belong to no layer the line meets, and fade out as it reaches the ground.
 */
const GIANT_KINDS = Object.freeze(["grasper", "reaver", "clinger"]);
/** How many are in view at each step, on the average; how far down they pass; and how big they look, over the view's height. */
const PASSING = Object.freeze([0.12, 0.6, 0.6, 0.8, 0.5, 0]);
const PASSING_DEEP = 1.5;
const PASSING_SIZE = Object.freeze([0.2, 0.42]);
/** How much of a passing giant shows through the haze. */
const PASSING_SHOWS = 0.62;
/** Its pace, in its own lengths a second. */
const PASSING_PACE = 0.035;

/** @typedef {{ x: number, y: number, heading: number, wander: number, phase: number, r: number, p: Phenotype, seed: number }} Passer */

/**
 * The giants passing under one step's water, laid out over the pool.
 * @param {CellStage} stage
 * @param {number} step
 * @returns {Passer[]}
 */
export function passersOf(stage, step) {
  const rng = new Rng(`${stage.seed}/giants-${step}`);
  const home = homeView(step);
  const wide = 1 + LAYER_GAP * PASSING_DEEP;
  const count = Math.round((PASSING[step] * stage.width * stage.height) / (home * home * 1.7 * wide * wide));
  return Array.from({ length: PASSING[step] ? Math.max(2, count) : 0 }, (_, k) => {
    const r = rng.fork(`${k}`);
    const g = founderGenome(r.fork("genome"), founderOf(r.pick(GIANT_KINDS)));
    return {
      x: r.next() * stage.width,
      y: r.next() * stage.height,
      heading: r.range(-Math.PI, Math.PI),
      wander: r.range(0.02, 0.06),
      phase: r.range(0, TAU),
      // As it looks from the play plane, so as much bigger as it lies further off.
      r: home * wide * (PASSING_SIZE[0] + (PASSING_SIZE[1] - PASSING_SIZE[0]) * r.next()),
      p: expressCell(g),
      seed: 7001 + step * 97 + k,
    };
  });
}

/** The bodies below the play plane, blurred into a picture (`blur.a`) for `composite` to lay down. */
export class DeepBodies {
  /**
   * @param {THREE.WebGLRenderer} renderer the renderer of the canvas they are laid on
   * @param {number} resolution the picture's size as a share of that renderer's drawing buffer
   */
  constructor(renderer, resolution) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    lightPool(this.scene, renderer);
    this.fog = new THREE.Fog(0x000000, 1, 2);
    this.scene.fog = this.fog;
    this.camera = new THREE.PerspectiveCamera();
    this.blur = new Blur(renderer, resolution);
    this.show = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compositeMaterial(this.blur.a.texture));
    this.show.frustumCulled = false;
    this.showScene = new THREE.Scene();
    this.showScene.add(this.show);
    this.showCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    /** The step layers (layers off). @type {DeepLayer[]} */
    this.layers = [];
    /** The real bodies' bands (layers on), nearest the plane first. */
    this.bands = Array.from({ length: BANDS }, () => new CellBatch({ style: DEEP_STYLE, capacity: 16, fadable: true }));
    for (const band of this.bands) this.scene.add(band.group);
    /** The giants passing far below: a batch, and each step's own. */
    this.passing = new CellBatch({ style: DEEP_STYLE, capacity: 16, fadable: true });
    this.scene.add(this.passing.group);
    /** @type {Passer[][]} */
    this.passers = [];
    /** The stage whose bodies the layers show; the layers are laid out again for a new one. */
    this.stage = /** @type {CellStage | null} */ (null);
    /** When the layers' bodies were last chosen, seconds. */
    this.chosenAt = -Infinity;
    /** Frames drawn, and the simulation's clock at the last, for the stand-ins' swimming. */
    this.frame = 0;
    this.lastTime = NaN;
    /** Whether anything was drawn into the picture this frame (`composite` skips an empty one). */
    this.any = false;
    /** Where each real body below is drawn, by slot: its place and facing, whose slot it was, and when. */
    this.drawn = { x: new Float64Array(0), y: new Float64Array(0), facing: new Float64Array(0), id: new Int32Array(0), at: new Float64Array(0), beat: new Float64Array(0) };
    /** @type {CellBatchPose} */
    this.pose = { x: 0, y: 0, heading: 0, detail: "mid", face: true, flagella: "genes", round: false };
    this.colour = new THREE.Color();
  }

  /**
   * Lay out the step layers for a stage: where each slot's body drifts is the stage seed's.
   * @param {CellStage} stage
   */
  attach(stage) {
    for (const layer of this.layers) {
      this.scene.remove(layer.batch.group);
      layer.batch.dispose();
    }
    this.stage = stage;
    const rng = new Rng(`${stage.seed}/depths`);
    this.layers = DEPTH_STEPS.map((_, step) => new DeepLayer(step, rng.fork(`layer-${step}`), stage.width, stage.height));
    for (const layer of this.layers) this.scene.add(layer.batch.group);
    this.passers = DEPTH_STEPS.map((_, step) => passersOf(stage, step));
    this.chosenAt = -Infinity;
    const slots = stage.agents.capacity;
    this.drawn = { x: new Float64Array(slots), y: new Float64Array(slots), facing: new Float64Array(slots), id: new Int32Array(slots), at: new Float64Array(slots).fill(-Infinity), beat: new Float64Array(slots) };
  }

  /**
   * Move where a real body below is drawn towards its true place, at a giant's pace.
   * @param {CellStage} s
   * @param {number} i its slot
   * @param {number} rel how many steps below the play plane it lies
   */
  follow(s, i, rel) {
    const A = s.agents;
    const D = this.drawn;
    const dt = s.time - D.at[i];
    D.at[i] = s.time;
    // Not drawn a moment ago: it is where it is.
    if (D.id[i] !== A.id[i] || !(dt >= 0 && dt < 1)) {
      D.id[i] = A.id[i];
      D.x[i] = A.x[i];
      D.y[i] = A.y[i];
      D.facing[i] = A.heading[i];
      return;
    }
    const dx = wrapDelta(A.x[i] - D.x[i], s.width);
    const dy = wrapDelta(A.y[i] - D.y[i], s.height);
    const away = Math.hypot(dx, dy);
    // Free to catch up as it nears the plane.
    const hurry = 1 - smooth(0.1, 0.6, rel);
    const long = 2 * A.radius[i];
    const most = long * (DRIFT_PACE + 6 * hurry);
    // It eases off as it comes to its place, and stretches its pace a little when left far behind.
    const speed = Math.min(most * Math.max(1, Math.min(2, away / (long * 4))), away / (0.8 - 0.7 * hurry));
    if (away > 1e-6) {
      const step = Math.min(away, speed * dt);
      D.x[i] = (((D.x[i] + (dx / away) * step) % s.width) + s.width) % s.width;
      D.y[i] = (((D.y[i] + (dy / away) * step) % s.height) + s.height) % s.height;
    }
    // It faces the way it is seen to go, or its own way at rest.
    const going = Math.min(1, speed / Math.max(1e-6, long * DRIFT_PACE * 0.5)) * (1 - hurry);
    const face = A.heading[i] + wrapTurn(Math.atan2(dy, dx) - A.heading[i]) * going;
    const turn = wrapTurn(face - D.facing[i]);
    const by = (DRIFT_TURN + 12 * hurry) * dt;
    D.facing[i] = wrapTurn(D.facing[i] + Math.max(-by, Math.min(by, turn * Math.min(1, dt * (1.5 + 10 * hurry)))));
    D.beat[i] += dt * tempoOf(A.radius[i] * 2) * (4 + 5 * Math.min(1, speed / Math.max(1e-6, long * DRIFT_PACE)));
  }

  /**
   * Draw the bodies below into the picture.
   * @param {CellStageRenderer} view after its `draw`, which posed this frame and moved its `descent` on
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} time seconds
   */
  render(view, camera, width, height, time) {
    const s = view.stage;
    if (this.stage !== s) this.attach(s);
    this.frame++;
    // The stand-ins swim on the simulation's clock, so they rest while the game is paused, as the pool does.
    const dt = Number.isNaN(this.lastTime) ? 0 : Math.max(0, Math.min(0.1, s.time - this.lastTime));
    this.lastTime = s.time;
    fitPoolCamera(this.camera, camera, width, height);
    const above = this.camera.position.y;
    const water = view.descent.water;
    const haze = this.colour.setRGB(water.haze[0] / 255, water.haze[1] / 255, water.haze[2] / 255, THREE.SRGBColorSpace);
    this.fog.color.copy(haze);
    this.fog.near = above;
    this.fog.far = above * (1 + LAYER_GAP * (DEEPEST - 0.8));
    const seen = seenDepth(s);
    this.any = seen >= 0 ? this.drawReal(view, camera, width, height, time, seen) : this.drawSteps(view, camera, width, height, time, dt);
    this.any = this.drawPassing(view, camera, width, height, time, dt) || this.any;
    for (const layer of this.layers) layer.batch.group.visible = seen < 0 && layer.batch.opacity > 0.002;
    for (const band of this.bands) band.group.visible = seen >= 0 && band.opacity > 0.002;
    if (this.any) this.blur.render(this.scene, this.camera);
  }

  /**
   * The giants passing far below; between two steps, one step's fade as the next one's come.
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} width
   * @param {number} height
   * @param {number} time
   * @param {number} dt seconds since the last frame
   * @returns {boolean} whether any was drawn
   */
  drawPassing(view, camera, width, height, time, dt) {
    const s = view.stage;
    const at = view.descent.depth;
    const step = Math.round(at);
    const near = 1 - 2 * Math.abs(at - step);
    const batch = this.passing;
    batch.fade(PASSING_SHOWS * smooth(0, 0.8, near));
    batch.begin(time);
    const above = this.camera.position.y;
    const depth = above * LAYER_GAP * PASSING_DEEP;
    const spread = 1 + LAYER_GAP * PASSING_DEEP;
    const halfW = (width / camera.zoom / 2) * spread;
    const halfH = (height / camera.zoom / 2) * spread;
    const pose = this.pose;
    let any = false;
    for (const g of this.passers[step]) {
      g.heading += Math.sin(s.time * g.wander + g.phase) * 0.05 * dt;
      const speed = PASSING_PACE * 2 * g.r;
      g.x = wrapCoord(g.x + Math.cos(g.heading) * speed * dt, s.width);
      g.y = wrapCoord(g.y + Math.sin(g.heading) * speed * dt, s.height);
      const x = camera.x + wrapDelta(g.x - camera.x, s.width);
      const y = camera.y + wrapDelta(g.y - camera.y, s.height);
      const room = g.r * 2.2;
      if (batch.opacity <= 0.002 || Math.abs(x - camera.x) > halfW + room || Math.abs(y - camera.y) > halfH + room) continue;
      pose.x = x;
      pose.y = y;
      pose.depth = -depth;
      pose.heading = g.heading;
      pose.scale = g.r / g.p.radius;
      pose.round = false;
      pose.flagella = "genes";
      pose.face = true;
      pose.beat = s.time * 1.1 + g.phase;
      pose.ripple = 0.1;
      pose.mood = blinking(s.time * 0.4, g.seed) ? "happy" : "";
      pose.pixels = (g.r * camera.zoom) / spread;
      batch.add(g.seed, g.p, g.seed, pose);
      any = true;
    }
    batch.end();
    batch.group.visible = any;
    return any;
  }

  /** Lay the picture over what the canvas holds now (the depths' backdrop, or nothing yet on the play plane's). */
  composite() {
    if (!this.any) return;
    const r = this.renderer;
    r.setRenderTarget(null);
    r.autoClear = false;
    r.render(this.showScene, this.showCamera);
    r.autoClear = true;
  }

  /**
   * The real bodies deeper than the line meets, where they are (depth layers on).
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} width
   * @param {number} height
   * @param {number} time
   * @param {number} seen the player's depth
   * @returns {boolean} whether any was drawn
   */
  drawReal(view, camera, width, height, time, seen) {
    const s = view.stage;
    const A = s.agents;
    const above = this.camera.position.y;
    const halfW = width / camera.zoom / 2;
    const halfH = height / camera.zoom / 2;
    const pose = this.pose;
    const player = s.playerSlot;
    for (let b = 0; b < BANDS; b++) {
      const band = this.bands[b];
      band.fade(deepFade((b + 0.5) * BAND_STEPS));
      band.begin(time);
    }
    let any = false;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || i === player) continue;
      // Bigger life is drawn bigger the deeper it lies; life the line has outgrown sinks into the same
      // background at its own size and is soon lost, as Spore's earlier levels are.
      const below = belowSteps(seen, A.z[i]);
      const rel = below >= 0 ? below : aboveSteps(seen, A.z[i]) * OUTGROWN;
      if (rel < 0 || rel >= DEEPEST) continue;
      const band = this.bands[Math.min(BANDS - 1, Math.floor(rel / BAND_STEPS))];
      if (band.opacity <= 0.002) continue;
      const depth = above * LAYER_GAP * rel;
      const grow = below >= 0 ? 1 + REAL_GROWTH * rel : 1;
      const spread = (above + depth) / above;
      this.follow(s, i, rel);
      const x = camera.x + wrapDelta(this.drawn.x[i] - camera.x, s.width);
      const y = camera.y + wrapDelta(this.drawn.y[i] - camera.y, s.height);
      const r = A.radius[i] * grow * 3;
      if (Math.abs(x - camera.x) > halfW * spread + r || Math.abs(y - camera.y) > halfH * spread + r) continue;
      const p = /** @type {Phenotype} */ (A.phenotype[i]);
      pose.x = x;
      pose.y = y;
      pose.depth = -depth;
      pose.heading = this.drawn.facing[i];
      pose.scale = (A.radius[i] / A.adultRadius[i]) * grow;
      pose.round = false;
      pose.flagella = "genes";
      pose.face = true;
      pose.beat = this.drawn.beat[i];
      pose.ripple = A.cells[i] > 1 ? 0.11 : cellWave(p, 0.6);
      pose.mood = blinking(s.time * 0.6, A.id[i]) ? "happy" : "";
      pose.pixels = (A.radius[i] * grow * camera.zoom) / spread;
      band.add(A.id[i], p, A.id[i], pose);
      any = true;
    }
    for (const band of this.bands) band.end();
    return any;
  }

  /**
   * The pool's bodies of each step still to come, in layers that rise as the line descends (layers off).
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} width
   * @param {number} height
   * @param {number} time
   * @param {number} dt seconds since the last frame
   * @returns {boolean} whether any was drawn
   */
  drawSteps(view, camera, width, height, time, dt) {
    const s = view.stage;
    if (time - this.chosenAt > RESAMPLE_SECONDS || time < this.chosenAt) {
      this.choose(view, camera, width, height);
      this.chosenAt = time;
    }
    const above = this.camera.position.y;
    const descent = view.descent;
    // Each step still to come, deeper the further off, bigger the deeper (so a body arrives at its own size
    // when its layer reaches the play plane), fading in from the haze and out as it arrives.
    const halfW = width / camera.zoom / 2;
    const halfH = height / camera.zoom / 2;
    const pose = this.pose;
    let any = false;
    for (const layer of this.layers) {
      const rel = layer.step - descent.depth;
      const fade = smooth(0, 0.35, rel) * (1 - smooth(DEEPEST - 1.8, DEEPEST, rel));
      layer.batch.fade(fade);
      if (fade <= 0.002) continue;
      const depth = above * LAYER_GAP * rel;
      const grow = 1 + GIANT_GROWTH * rel;
      // How far from the camera's centre a body can lie and still be in view, at this depth.
      const spread = (above + depth) / above;
      const batch = layer.batch;
      batch.begin(time);
      for (const slot of layer.slots) {
        const body = slot.body;
        if (!body) continue;
        const r = body.radius * grow;
        // It swims: on along its heading at a pace of its own size, its course wandering.
        slot.heading += Math.sin(s.time * slot.wander + slot.phase) * 0.35 * dt;
        const speed = slot.pace * 2 * r;
        slot.x = (((slot.x + Math.cos(slot.heading) * speed * dt) % s.width) + s.width) % s.width;
        slot.y = (((slot.y + Math.sin(slot.heading) * speed * dt) % s.height) + s.height) % s.height;
        const x = camera.x + wrapDelta(slot.x - camera.x, s.width);
        const y = camera.y + wrapDelta(slot.y - camera.y, s.height);
        if (Math.abs(x - camera.x) > halfW * spread + r || Math.abs(y - camera.y) > halfH * spread + r) continue;
        slot.seen = this.frame;
        pose.x = x;
        pose.y = y;
        pose.depth = -depth;
        pose.heading = slot.heading;
        pose.scale = grow;
        pose.round = false;
        pose.flagella = "genes";
        pose.face = true;
        pose.beat = s.time * 6 + hash01(body.seed, 4) * 10;
        pose.pixels = (body.p.radius * grow * camera.zoom) / spread;
        batch.add(body.seed, body.p, body.seed, pose);
        any = true;
      }
      batch.end();
    }
    return any;
  }

  /**
   * Choose each step layer's bodies from the pool: its bodies of that step, each
   * slot showing one by its own pick, so what lies below is what the line will meet. A slot with no body of
   * its step in the pool shows nothing.
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   */
  choose(view, camera, width, height) {
    const s = view.stage;
    const A = s.agents;
    const player = s.playerSlot;
    /** @type {number[][]} candidates by step */
    const byStep = DEPTH_STEPS.map(() => /** @type {number[]} */ ([]));
    const seen = seenDepth(s);
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || i === player) continue;
      if (seen >= 0 && meets(seen, A.z[i])) continue;
      byStep[stepOfSlot(s, i)].push(i);
    }
    // One step below, the view is `1 + LAYER_GAP` times as wide as the play plane's.
    const wide = (1 + LAYER_GAP) * (1 + LAYER_GAP);
    const shown = (width / camera.zoom) * (height / camera.zoom) * wide;
    const active = Math.round(GIANTS_IN_VIEW * ((s.width * s.height) / shown));
    const wanted = Math.max(1, Math.min(GIANT_SLOTS, active));
    for (const layer of this.layers) {
      const candidates = byStep[layer.step];
      // A slot in view keeps its body, so nothing pops; the rest are chosen again, enough of them filled
      // that about `GIANTS_IN_VIEW` are in view.
      for (let k = 0; k < GIANT_SLOTS; k++) {
        const slot = layer.slots[k];
        if (slot.seen >= this.frame - 1 && slot.body) continue;
        slot.body = k < wanted && candidates.length > 0 ? this.bodyOf(s, candidates[Math.floor(slot.pick * candidates.length)]) : null;
      }
    }
  }

  /**
   * A body of the pool as it is now, to draw below (layers off).
   * @param {CellStage} s
   * @param {number} i its slot
   * @returns {DeepBody}
   */
  bodyOf(s, i) {
    const A = s.agents;
    return { p: /** @type {Phenotype} */ (A.phenotype[i]), seed: A.id[i], radius: A.adultRadius[i] };
  }

  dispose() {
    for (const layer of this.layers) layer.batch.dispose();
    for (const band of this.bands) band.dispose();
    this.passing.dispose();
    this.blur.dispose();
    /** @type {THREE.Material} */ (this.show.material).dispose();
  }
}

/** An angle within half a turn either way. @param {number} a */
function wrapTurn(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** @param {number} a @param {number} b @param {number} x */
function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
