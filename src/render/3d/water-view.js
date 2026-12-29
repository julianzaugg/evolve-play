// @ts-check
// The water of the Cell stage's play plane, made to look like water, as Spore's does
// (claude_references/spore-cell-stage-video-notes.md; the playthrough at 2:55 and 5:10): folds of light and
// shade sliding under the play plane, rings spreading from swimming cells, glossy bubbles drifting in
// clusters, and trails of small bubbles from cells that dash or jet. Render-only: it reads the stage (where
// cells are, how they swim) and keeps its own rings and bubbles; it never writes the simulation.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { wrapCoord, wrapDelta } from "../../core/spatial.js";
import { FX } from "../../core/stages/effects.js";
import { meets } from "../../core/stages/depth.js";
import { homeView, seenDepth } from "../cell-descent.js";
import { WaterSnow } from "./water-snow.js";
import { hash01 } from "../procedural.js";
import { BENDS } from "./deep-bodies.js";
import { Instances } from "./instances.js";
import { POOL_FOV } from "./pool-camera.js";

/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */

const TAU = Math.PI * 2;
/** How deep the water's light lies under the play plane, over the lens's height: it slides by slower than what swims. */
const RIPPLE_DEPTH = 0.55;
/** The fewest folds along the pool; an even number each way, as the slowest of their layers has half as many. */
const FOLD_BASE = 6;
/** About how many of the water's folds cross the view. */
const FOLDS_ACROSS = 4.6;
/** Broad patches of lighter water across the view, as sunlight through a tide pool: about how many. 2 or 4 only: any other leaves
 * a seam where the pool comes round, as its lattice then holds no whole number of cells. */
const PATCHES_ACROSS = 2;
/** The view's shape the water's own scale is set for, width over height. */
const HOME_SHAPE = 1.6;
/** Clouds from bodies torn open: most at once, how long one lasts (seconds), and how far it spreads, over the body's size. */
const BILLOWS = 16;
const BILLOW_LIFE = 7;
const BILLOW_REACH = 7.5;
/** A ring spreads for this long (seconds), out to this many radii of the cell that left it. */
const RING_LIFE = 1.5;
const RING_REACH = 2.5;
/** A swimming cell leaves a ring every this many seconds, faster than `RING_SPEED` world units a second. */
const RING_EVERY = 0.36;
const RING_SPEED = 6;
/** Clusters of bubbles drifting in the pool, and the most bubbles in one. */
const CLUSTERS = 90;
const CLUSTER_MOST = 7;
/** A trail bubble rises and fades over this long (seconds); a cell jetting or dashing faster than `TRAIL_SPEED` leaves one every `TRAIL_EVERY`. */
const TRAIL_LIFE = 1.4;
const TRAIL_SPEED = 30;
const TRAIL_EVERY = 0.07;
/** Most rings and trail bubbles alive at once. */
const RINGS = 96;
const TRAILS = 160;

/**
 * The body of the water, over what lies under the play plane, as Spore's layers have it (the user, 2026-12-28; measured
 * from the video): dark water with pools of light in it and inky wisps, crumpled among the specks, marbled near the
 * ground. It was folds of light and shade like silk, pale all over, and before that thin bright lines.
 * All of it is as wide against a speck as against a body of many cells: it is drawn at two scales, a doubling apart, and
 * sinking to another step slides from one to the next. The player's zoom never does: it only brings the same water nearer
 * (the user, 2026-12-25, saw the water change as they zoomed).
 */
function rippleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLight: { value: new THREE.Color() },
      uShade: { value: new THREE.Color() },
      uPool: { value: new THREE.Vector2(1, 1) },
      uCells: { value: new THREE.Vector2(1, 1) },
      uSlide: { value: 0 },
      uInk: { value: 0 },
      uStains: { value: 0 },
      uSand: { value: new THREE.Color(0.72, 0.7, 0.6) },
      uStrength: { value: 0 },
      uPatches: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uStrength, uSlide, uPatches, uInk, uStains;
      uniform vec3 uLight, uShade, uSand;
      uniform vec2 uPool, uCells;
      varying vec2 vWorld;
      float h(vec2 i, vec2 period) { i = mod(i, period); return fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453); }
      // Smooth noise and its slope: value, d/dx, d/dy.
      vec3 n(vec2 p, vec2 period) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
        float a = h(i, period), b = h(i + vec2(1, 0), period), c = h(i + vec2(0, 1), period), d = h(i + vec2(1, 1), period);
        float k = a - b - c + d;
        return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
      }
      // Crumpled water: facets, each leaning its own way, as glass seen through broken glass. How light each point is, 0..1.
      float facets(vec2 p, vec2 period, float t) {
        vec2 push = vec2(n(p * 0.5 + vec2(t * 0.05, 3.7), period * 0.5).x, n(p * 0.5 + vec2(8.1, -t * 0.06), period * 0.5).x) - 0.5;
        float lit = 0.0;
        float sum = 0.0;
        for (int o = 0; o < 2; o++) {
          float scale = o == 0 ? 1.0 : 3.0;
          // Smeared a little, more in some places than others, as the video's are.
          vec2 smear = vec2(n(p * 2.0 + 4.4, period * 2.0).x, n(p * 2.0 + 9.2, period * 2.0).x) - 0.5;
          vec2 q = p * scale + push * (1.2 + 0.7 * scale) + smear * 0.5 * scale + 3.1 * float(o);
          vec2 id = floor(q);
          vec2 f = fract(q);
          float d1 = 9.0, d2 = 9.0;
          vec2 to = vec2(0.0), own = vec2(0.0);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 c = id + g;
            vec2 at = vec2(h(c, period * scale), h(c + 41.3, period * scale));
            at = 0.5 + 0.42 * sin(t * 0.12 + 6.28 * at);
            vec2 v = g + at - f;
            float d = dot(v, v);
            if (d < d1) { d2 = d1; d1 = d; to = v; own = c; } else if (d < d2) d2 = d;
          }
          // A facet is lit by its lean, and shades across itself; its edges are soft.
          float lean = h(own + 7.7, period * scale);
          float way = 6.28 * h(own + 19.1, period * scale);
          float tone = lean + 0.75 * dot(to, vec2(cos(way), sin(way)));
          float edge = smoothstep(0.0, 0.3, sqrt(d2) - sqrt(d1));
          float weight = o == 0 ? 0.62 : 0.38;
          lit += weight * mix(0.52, tone, edge);
          sum += weight;
        }
        return clamp(lit / sum, 0.0, 1.0);
      }
      float fbm(vec2 p, vec2 period) {
        return 0.5 * n(p, period).x + 0.25 * n(p * 2.0 + 3.0, period * 2.0).x + 0.14 * n(p * 4.0 + 7.0, period * 4.0).x + 0.07 * n(p * 8.0, period * 8.0).x + 0.04 * n(p * 16.0, period * 16.0).x;
      }
      vec2 warp(vec2 p, vec2 period, float t) {
        return vec2(fbm(p + vec2(3.1, t * 0.02), period), fbm(p + vec2(-t * 0.017, 9.7), period)) - 0.5;
      }
      // Lit pools in dark water (x), and dark wisps drawn out like ink (y).
      vec2 pools(vec2 at, vec2 period, float t) {
        vec2 q = at + 1.7 * warp(at, period, t);
        float v = fbm(q + vec2(t * 0.012, -t * 0.008), period);
        // A pool is lit nearly evenly, with a torn, soft edge, in a wider faint glow.
        float lit = 0.78 * smoothstep(0.52, 0.66, v) + 0.3 * smoothstep(0.42, 0.72, v) * (0.7 + 0.6 * fbm(q * 3.0, period * 3.0));
        vec2 k = at * 2.0 + 2.6 * warp(at * 2.0 + 17.0, period * 2.0, t);
        float ink = smoothstep(0.5, 0.8, fbm(k + 5.0, period * 2.0)) * smoothstep(0.62, 0.36, v);
        return vec2(lit, ink);
      }
      // Marbled water: pale stains with a lit rim, one within another. Pale (x), rim (y).
      vec2 marble(vec2 at, vec2 period, float t) {
        vec2 far = at * 2.0 + 31.0;
        vec2 q = at * 2.0 + 1.5 * (vec2(n(far, period * 2.0).x, n(far + 13.7, period * 2.0).x) - 0.5);
        float v = 0.62 * n(q + vec2(t * 0.01, 0.0), period * 2.0).x + 0.27 * n(q * 2.0 + 5.0, period * 4.0).x + 0.08 * n(q * 5.0, period * 10.0).x + 0.03 * n(q * 13.0, period * 26.0).x;
        float pale = smoothstep(0.5, 0.6, v);
        float rim = exp(-pow((v - 0.51) / 0.035, 2.0)) + 0.4 * exp(-pow((v - 0.61) / 0.025, 2.0)) + 0.3 * exp(-pow((v - 0.4) / 0.03, 2.0));
        return vec2(pale, rim);
      }
      // Lay one colour over what is there.
      void lay(inout vec4 to, vec3 c, float a) {
        float over = a + to.a * (1.0 - a);
        to.rgb = mix(to.rgb, c, a / max(1e-3, over));
        to.a = over;
      }
      void main() {
        vec2 p = vWorld / uPool;
        vec4 w = vec4(uShade, 0.0);
        vec2 broad = uCells * PATCH;
        if (uStrength > 0.0) {
          vec2 fine1 = uCells * 1.0;
          float lit = mix(facets(p * fine1, fine1, uTime), facets(p * fine1 * 2.0 + 17.0, fine1 * 2.0, uTime), uSlide);
          // Whole tracts of it lie in shade.
          float dim = smoothstep(0.62, 0.36, mix(fbm(p * broad + 2.0, broad), fbm(p * broad * 2.0 + 2.0, broad * 2.0), uSlide));
          lit = clamp((lit - 0.5) * 1.35 + 0.68 - 0.42 * dim, 0.0, 1.0);
          lay(w, mix(uShade, uLight, lit), 0.88 * uStrength);
        }
        if (uInk > 0.0 || uPatches > 0.0) {
          vec2 g = mix(pools(p * broad, broad, uTime), pools(p * broad * 2.0 + 17.0, broad * 2.0, uTime), uSlide);
          lay(w, uShade, clamp(g.y * uInk * 0.8, 0.0, 1.0));
          lay(w, uLight, clamp(g.x * uPatches * 0.92, 0.0, 1.0));
        }
        if (uStains > 0.0) {
          vec2 m = mix(marble(p * broad, broad, uTime), marble(p * broad * 2.0 + 17.0, broad * 2.0, uTime), uSlide);
          lay(w, mix(uLight, uSand, 0.38), m.x * 0.6 * uStains);
          lay(w, mix(uLight, vec3(1.0), 0.32), clamp(m.y, 0.0, 1.0) * 0.4 * uStains);
        }
        vec3 c = w.rgb;
        float alpha = w.a;
        gl_FragColor = vec4(c, alpha);
      }`.replaceAll("PATCH", (PATCHES_ACROSS / 4).toFixed(2)),
  });
}

/**
 * The water a stroke throws back: a pale crescent behind the swimmer, brushed in a few strands, that widens and thins away,
 * one after another as it swims (the playthrough at 7:00; never a whole ring). It fades with its age (`aExtra`, 0..1; 2
 * more for another cell's, drawn fainter, so the player's own lead). The swimmer goes the way of the plane's +x.
 */
function ringMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aExtra;
      varying vec2 vUv;
      varying float vAge;
      varying float vOwn;
      void main() {
        vOwn = fract(sin(dot(instanceMatrix[3].xz, vec2(0.71, 0.37))) * 91.7) * 6.28318;
        vUv = uv * 2.0 - 1.0;
        vAge = aExtra;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAge;
      varying float vOwn;
      float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
      float wavy(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        float faint = vAge > 1.5 ? 0.7 : 1.0;
        float age = mod(vAge, 2.0);
        float r = length(vUv);
        // Round from straight behind.
        float a = atan(vUv.y, -vUv.x);
        float reach = 1.45 - 0.35 * age;
        float along = a / reach;
        if (abs(along) >= 1.0) discard;
        float taper = 1.0 - along * along;
        float light = 0.0;
        for (int k = 0; k < 4; k++) {
          float s = float(k);
          // Each strand strays from the next, more the older it is, and is laid on unevenly, as with a dry brush.
          float at = 0.9 - s * (0.035 + 0.03 * age) - (0.03 + 0.05 * age) * wavy(a * 2.4 + vOwn + s * 5.0);
          float wide = (0.02 + 0.04 * age * (0.4 + 0.6 * hash(s + vOwn))) * (0.35 + 0.65 * taper);
          float dry = 0.35 + 0.65 * wavy(a * 9.0 + vOwn * 3.0 + s * 11.0);
          light += exp(-pow((r - at) / wide, 2.0)) * dry * (1.0 - 0.18 * s);
        }
        // The water drawn along within it, a faint breath.
        light += 0.1 * smoothstep(0.3, 0.88, r) * smoothstep(0.95, 0.85, r);
        float fade = pow(1.0 - age, 1.35) * smoothstep(0.0, 0.1, age) * faint;
        gl_FragColor = vec4(0.8, 0.89, 0.97, clamp(light * 1.25, 0.0, 1.0) * taper * fade * 0.95);
      }`,
  });
}

/** A cloud let into the water by a body torn open: rose, billowing, thinning as it spreads (`aExtra`, its age 0..1). */
function billowMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aExtra;
      varying vec2 vUv;
      varying float vAge;
      varying vec2 vOwn;
      void main() {
        vOwn = instanceColor.xy * 40.0;
        vUv = uv * 2.0 - 1.0;
        vAge = aExtra;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAge;
      varying vec2 vOwn;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { return 0.5 * n(p) + 0.27 * n(p * 2.1 + 3.0) + 0.15 * n(p * 4.3 + 7.0) + 0.08 * n(p * 9.0); }
      void main() {
        vec2 q = vUv * 1.7 + vOwn;
        q += (vec2(fbm(q + vAge), fbm(q + 5.2 - vAge)) - 0.5) * 1.6;
        float thick = fbm(q * 1.4);
        float a = smoothstep(0.34, 0.74, thick + 0.5 * (1.0 - length(vUv)) - 0.16) * smoothstep(1.0, 0.55, length(vUv));
        float fade = smoothstep(0.0, 0.06, vAge) * pow(1.0 - vAge, 1.4);
        vec3 c = mix(vec3(0.62, 0.36, 0.66), vec3(0.93, 0.62, 0.83), smoothstep(0.4, 0.75, thick));
        gl_FragColor = vec4(c, a * fade * 0.72);
      }`,
  });
}

/** Glossy, clear bubbles: little but their rim and their highlights show. */
function bubbleMaterial() {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xdfeeff,
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    envMapIntensity: 1.4,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
      totalEmissiveRadiance += vec3(0.8, 0.9, 1.0) * pow(rim, 2.5) * 0.6;
      diffuseColor.a = clamp(diffuseColor.a + pow(rim, 2.5) * 0.55, 0.0, 1.0);`,
    );
  };
  material.customProgramCacheKey = () => "evolve-bubble";
  return material;
}

/** The play plane's water in 3D. Build once; `update` each frame after the 2D pass. */
export class WaterView {
  constructor() {
    /** Everything the view draws; add it to the play plane's scene. */
    this.group = new THREE.Group();
    this.ripples = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), rippleMaterial());
    this.ripples.renderOrder = -3;
    this.ripples.frustumCulled = false;
    this.group.add(this.ripples);
    this.ringMaterial = ringMaterial();
    this.rings = new Instances(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.ringMaterial, this.group, RINGS, -2, true);
    this.bubbleMaterial = bubbleMaterial();
    this.bubbles = new Instances(new THREE.SphereGeometry(1, 16, 12), this.bubbleMaterial, this.group, 256, 3);
    /** Live rings: where, how big their cell, when laid; a ring buffer of `RINGS`. */
    this.ring = { x: new Float64Array(RINGS), y: new Float64Array(RINGS), r: new Float64Array(RINGS), at: new Float64Array(RINGS).fill(-Infinity), turn: new Float64Array(RINGS), mine: new Uint8Array(RINGS), next: 0 };
    /** Live trail bubbles: where, how big, when laid, which way they drift. */
    this.trail = { x: new Float64Array(TRAILS), y: new Float64Array(TRAILS), r: new Float64Array(TRAILS), at: new Float64Array(TRAILS).fill(-Infinity), dx: new Float64Array(TRAILS), dy: new Float64Array(TRAILS), next: 0 };
    /** Per agent slot: when it last left a ring and a trail bubble, and whose slot it was (slots are reused). */
    this.lastRing = new Float64Array(0);
    this.lastTrail = new Float64Array(0);
    this.owner = new Int32Array(0);
    /** The drifting clusters, laid out per stage. */
    this.stage = /** @type {import("../../core/stages/cell.js").CellStage | null} */ (null);
    /** @type {{ x: number, y: number, n: number, seed: number, size: number, ox: Float64Array, oy: Float64Array, or: Float64Array }[]} */
    this.clusters = [];
    this.rng = new Rng("water-view");
    this.snow = new WaterSnow(this.group);
    this.billows = new Instances(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), (this.billowMaterial = billowMaterial()), this.group, BILLOWS, -1.5, true);
    /** @type {{ x: number, y: number, r: number, at: number, own: number }[]} */
    this.bled = [];
    this.seq = 0;
    this.flow = new Float64Array(2);
    this.time = 0;
    /** The strongest rings in view as `compositeMaterial` takes them, to bend what lies under them. */
    this.bends = Array.from({ length: BENDS }, () => new THREE.Vector4());
  }

  /**
   * Lay out the drifting clusters for a stage, and forget the old one's rings.
   * @param {import("../../core/stages/cell.js").CellStage} stage
   */
  attach(stage) {
    this.stage = stage;
    this.time = stage.time;
    this.bled.length = 0;
    this.seq = stage.effects.seq;
    const cap = stage.agents.capacity;
    this.lastRing = new Float64Array(cap).fill(-Infinity);
    this.lastTrail = new Float64Array(cap).fill(-Infinity);
    this.owner = new Int32Array(cap);
    this.ring.at.fill(-Infinity);
    this.trail.at.fill(-Infinity);
    const rng = new Rng(`${stage.seed}/bubbles`);
    this.rng = rng.fork("trails");
    this.clusters = [];
    for (let c = 0; c < CLUSTERS; c++) {
      const n = 1 + rng.int(0, CLUSTER_MOST);
      const size = rng.range(0.6, 2.2);
      const ox = new Float64Array(n);
      const oy = new Float64Array(n);
      const or = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        const a = rng.range(0, TAU);
        const d = k === 0 ? 0 : rng.range(1.2, 3.2) * size;
        ox[k] = Math.cos(a) * d;
        oy[k] = Math.sin(a) * d;
        or[k] = size * rng.range(0.35, 1);
      }
      this.clusters.push({ x: rng.next() * stage.width, y: rng.next() * stage.height, n, seed: c, size, ox, oy, or });
    }
  }

  /**
   * Lay out the water for this frame.
   * @param {CellStageRenderer} view after its `draw`
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   */
  update(view, camera, width, height) {
    const s = view.stage;
    // The water moves on simulation time, so it rests while the game is paused, as the 2D water does.
    const time = s.time;
    if (this.stage !== s) this.attach(s);
    const A = s.agents;
    const W = s.width;
    const H = s.height;
    const halfW = width / camera.zoom / 2;
    const halfH = height / camera.zoom / 2;

    // The water's folds, over the view, in the water's own light and shade.
    const u = /** @type {THREE.ShaderMaterial} */ (this.ripples.material).uniforms;
    u.uTime.value = time;
    const light = view.descent.water.light;
    const shade = view.descent.water.shade;
    // As they are to look on screen: the folds' picture is laid down as it is, unconverted (`compositeMaterial`).
    u.uLight.value.setRGB(light[0] / 255, light[1] / 255, light[2] / 255);
    u.uShade.value.setRGB(shade[0] / 255, shade[1] / 255, shade[2] / 255);
    u.uPool.value.set(W, H);
    // The scale of the folds follows the line's step, in doublings, so that each wraps round the pool with no seam.
    const doublings = Math.max(0, Math.log2((W / (view.descent.home() * HOME_SHAPE)) * (FOLDS_ACROSS / FOLD_BASE)));
    const step = Math.floor(doublings);
    u.uCells.value.set(FOLD_BASE * 2 ** step, 2 * Math.max(1, Math.round((FOLD_BASE * H) / W / 2)) * 2 ** step);
    u.uSlide.value = doublings - step;
    u.uStrength.value = view.descent.water.folds;
    u.uInk.value = view.descent.water.ink;
    u.uStains.value = view.descent.water.stains;
    const sand = view.descent.steps[view.descent.steps.length - 1].light;
    u.uSand.value.setRGB(sand[0] / 255, sand[1] / 255, sand[2] / 255);
    u.uPatches.value = view.descent.water.patches;
    const under = halfH / Math.tan(((POOL_FOV / 2) * Math.PI) / 180);
    this.ripples.position.set(camera.x, -RIPPLE_DEPTH * under, camera.y);
    this.ripples.scale.set(halfW * 2.3 * (1 + RIPPLE_DEPTH), 1, halfH * 2.3 * (1 + RIPPLE_DEPTH));

    // Rings and trails from the cells posed this frame.
    const poses = view.poses;
    const ring = this.ring;
    const trail = this.trail;
    for (let q = 0; q < poses.count; q++) {
      const i = poses.slots[q];
      if (this.owner[i] !== A.id[i]) {
        this.owner[i] = A.id[i];
        this.lastRing[i] = -Infinity;
        this.lastTrail[i] = -Infinity;
      }
      const speed = Math.hypot(A.vx[i], A.vy[i]);
      const r = A.radius[i];
      if (speed > RING_SPEED && time - this.lastRing[i] > RING_EVERY) {
        this.lastRing[i] = time;
        const k = ring.next++ % RINGS;
        const way = Math.atan2(A.vy[i], A.vx[i]);
        ring.turn[k] = way;
        ring.x[k] = view.sx[i] - Math.cos(way) * r * 0.5;
        ring.y[k] = view.sy[i] - Math.sin(way) * r * 0.5;
        ring.r[k] = r;
        ring.at[k] = time;
        ring.mine[k] = poses.mine[i];
      }
      if (speed > TRAIL_SPEED && time - this.lastTrail[i] > TRAIL_EVERY) {
        this.lastTrail[i] = time;
        const k = trail.next++ % TRAILS;
        // Behind the cell, a little to either side.
        const back = -r * 1.05;
        const side = this.rng.range(-0.5, 0.5) * r;
        const ux = A.vx[i] / speed;
        const uy = A.vy[i] / speed;
        trail.x[k] = view.sx[i] + ux * back - uy * side;
        trail.y[k] = view.sy[i] + uy * back + ux * side;
        trail.r[k] = r * this.rng.range(0.06, 0.16);
        trail.dx[k] = -ux * this.rng.range(2, 6) + this.rng.range(-2, 2);
        trail.dy[k] = -uy * this.rng.range(2, 6) + this.rng.range(-2, 2);
        trail.at[k] = time;
      }
    }
    this.rings.begin();
    const bends = this.bends;
    let bent = 0;
    for (let k = 0; k < RINGS; k++) {
      const age = (time - ring.at[k]) / RING_LIFE;
      if (age < 0 || age >= 1) continue;
      const x = camera.x + wrapDelta(ring.x[k] - camera.x, W);
      const y = camera.y + wrapDelta(ring.y[k] - camera.y, H);
      const reach = ring.r[k] * (1.05 + (RING_REACH - 1.05) * Math.sqrt(age));
      this.rings.add(x, -ring.r[k] * 0.45, y, ring.turn[k], reach, 1, reach, 1, 1, 1);
      this.rings.extra(ring.mine[k] ? age : age + 2);
      if (Math.abs(x - camera.x) > halfW + reach || Math.abs(y - camera.y) > halfH + reach) continue;
      // The player's own rings first; another's takes a place only while there is one.
      const at = bent < BENDS ? bent++ : ring.mine[k] ? k % BENDS : -1;
      if (at >= 0) bends[at].set(0.5 + (x - camera.x) / (2 * halfW), 0.5 - (y - camera.y) / (2 * halfH), reach / (2 * halfH), (1 - age) * Math.min(1, age / 0.12));
    }
    for (let k = bent; k < BENDS; k++) bends[k].w = 0;
    this.rings.end();

    this.bubbles.begin();
    // Clusters drifting in the pool, bobbing; few are in view at once.
    for (const c of this.clusters) {
      const bx = c.x + Math.sin(time * 0.13 + c.seed) * 6;
      const by = c.y + Math.cos(time * 0.11 + c.seed * 1.7) * 6;
      const x = camera.x + wrapDelta(bx - camera.x, W);
      const y = camera.y + wrapDelta(by - camera.y, H);
      if (Math.abs(x - camera.x) > halfW + 12 || Math.abs(y - camera.y) > halfH + 12) continue;
      for (let k = 0; k < c.n; k++) {
        const r = c.or[k] * (1 + 0.04 * Math.sin(time * 2.1 + k + c.seed));
        this.bubbles.add(x + c.ox[k], c.size * 1.5 + 0.5 * Math.sin(time * 0.8 + k), y + c.oy[k], 0, r, r, r, 1, 1, 1);
      }
    }
    // Fine bubbles, each step's own; between two steps one step's shrink away as the next one's swell.
    this.carry(s, view, camera);
    const step0 = Math.floor(view.descent.depth);
    const past0 = view.descent.depth - step0;
    this.snow.begin();
    this.snow.hang(view, camera, halfW, halfH, homeView(step0), 1 - past0);
    if (past0 > 0) this.snow.hang(view, camera, halfW, halfH, homeView(step0 + 1), past0);
    this.snow.end(light);
    this.bleed(s, camera, halfW, halfH);
    // Trail bubbles rise towards the lens, drifting back and swelling a little, then burst.
    for (let k = 0; k < TRAILS; k++) {
      const t = time - trail.at[k];
      const age = t / TRAIL_LIFE;
      if (age < 0 || age >= 1) continue;
      const x = camera.x + wrapDelta(trail.x[k] + trail.dx[k] * t - camera.x, W);
      const y = camera.y + wrapDelta(trail.y[k] + trail.dy[k] * t - camera.y, H);
      const r = trail.r[k] * (1 + 0.5 * age) * (age > 0.85 ? (1 - age) / 0.15 : 1);
      this.bubbles.add(x, trail.r[k] * 4 + t * 3, y, 0, r, r, r, 1, 1, 1);
    }
    this.bubbles.end();
  }

  /**
   * Move the water's own bubbles on with the currents: the fine ones sheet by sheet, each at its own depth, and the clusters
   * with the play plane's water and its wakes.
   * @param {import("../../core/stages/cell.js").CellStage} s
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   */
  carry(s, view, camera) {
    const dt = Math.max(0, Math.min(0.1, s.time - this.time));
    this.time = s.time;
    if (dt <= 0) return;
    const v = this.flow;
    this.snow.carry(s, camera, dt);
    for (const c of this.clusters) {
      s.water.sample(c.x, c.y, v);
      let [vx, vy] = v;
      view.water.sample(camera.x + wrapDelta(c.x - camera.x, s.width), camera.y + wrapDelta(c.y - camera.y, s.height), v);
      vx += v[0] * 0.6;
      vy += v[1] * 0.6;
      c.x = wrapCoord(c.x + vx * dt, s.width);
      c.y = wrapCoord(c.y + vy * dt, s.height);
    }
  }

  /**
   * The clouds bodies let into the water as they are torn open, in the player's layer, adrift.
   * @param {import("../../core/stages/cell.js").CellStage} s
   * @param {Camera} camera
   * @param {number} halfW
   * @param {number} halfH
   */
  bleed(s, camera, halfW, halfH) {
    const E = s.effects;
    const seen = seenDepth(s);
    for (let q = Math.max(this.seq, E.oldest); q < E.seq; q++) {
      const k = E.index(q);
      if (E.kind[k] !== FX.burst || (seen >= 0 && E.z[k] >= 0 && !meets(seen, E.z[k]))) continue;
      this.bled.push({ x: E.x[k], y: E.y[k], r: E.size[k], at: E.time[k], own: hash01(q, 91) });
      if (this.bled.length > BILLOWS) this.bled.shift();
    }
    this.seq = E.seq;
    this.bled = this.bled.filter((b) => s.time - b.at < BILLOW_LIFE);
    this.billows.begin();
    for (const b of this.bled) {
      const age = (s.time - b.at) / BILLOW_LIFE;
      s.water.sample(b.x, b.y, this.flow);
      const reach = b.r * BILLOW_REACH * (0.45 + 0.55 * Math.sqrt(age));
      const x = camera.x + wrapDelta(b.x + this.flow[0] * (s.time - b.at) - camera.x, s.width);
      const y = camera.y + wrapDelta(b.y + this.flow[1] * (s.time - b.at) - camera.y, s.height);
      if (Math.abs(x - camera.x) > halfW + reach || Math.abs(y - camera.y) > halfH + reach) continue;
      this.billows.add(x, -2, y, b.own * TAU, reach, 1, reach, b.own, 1 - b.own, 0.5);
      this.billows.extra(age);
    }
    this.billows.end();
  }

  dispose() {
    this.snow.dispose();
    this.billows.dispose();
    this.billowMaterial.dispose();
    this.ripples.geometry.dispose();
    /** @type {THREE.Material} */ (this.ripples.material).dispose();
    this.rings.dispose();
    this.bubbles.dispose();
    this.ringMaterial.dispose();
    this.bubbleMaterial.dispose();
  }
}
