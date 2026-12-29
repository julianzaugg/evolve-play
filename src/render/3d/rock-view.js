// @ts-check
// The tide pool's rocks in 3D (docs/log/2026-12-17-cell-3d-plan.md, phase 4): each of a rock's circles a
// lumpy stone standing up out of the deep to just under the play plane, so a blob of overlapping circles reads as one
// craggy boulder; it is seen through the water, as everything below is (the user, 2026-12-28: they seemed to lie on top
// of it): the water's colour lies over it, more the further down its flanks go, until its foot is lost in the haze;
// moss on the stones' flanks and filamentous algae growing out from their edge, as thick as the biofilm the
// simulation keeps on each circle, so grazing thins them one strand at a time as in 2D (the same strands,
// by the same hashes, as src/render/draw-terrain.js); a broad dark foot under each. Instanced: a few draw calls for the whole pool. Render-only.

import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { wrapDelta } from "../../core/spatial.js";
import { hash01 } from "../procedural.js";
import { Instances } from "./instances.js";
import { poolView } from "./pool-camera.js";

/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */

const TAU = Math.PI * 2;
/** Shapes of stone, each a lump. */
const STONE_SHAPES = 4;
/** A stone's height over its radius, from its waist up and from there down. */
const STONE_RISE = 0.6;
const STONE_ROOT = 1.5;
/** How far under the play plane its waist lies, over its radius: its top comes nearly up to the plane. */
const STONE_SUNK = 0.62;
/** How much of the water's colour lies over a stone's top, and over its flanks at the waist. */
const WATER_TOP = 0.46;
const WATER_WAIST = 0.9;
/** How much of the water's colour the algae on it take. */
const WATER_ALGAE = 0.44;
/** World units of rock edge per algal strand, and a strand's longest reach out from the stone (as in 2D). */
const STRAND_EVERY = 1.6;
const STRAND_LENGTH = 6.5;
/** How finely a stone's outline is measured, steps round it; and how far its hollows are filled out to its circle. */
const RIM_STEPS = 64;
const RIM_FILL = 0.6;
/** Where a strand is rooted, as a share of the outline there: a little inside it, so it grows out of the stone. */
const ROOT = 0.95;
/** A strand's two segments, as the 2D's two passes: where each runs along it, its colour, its thickness. */
const SEGMENTS = Object.freeze([
  Object.freeze({ from: 0, to: 0.65, hue: 98, sat: 0.45, light: 0.26, thick: 0.42 }),
  Object.freeze({ from: 0.55, to: 1, hue: 84, sat: 0.55, light: 0.42, thick: 0.3 }),
]);

/**
 * A lump of stone, unit radius: a sphere with its surface pushed in and out by a few octaves of smooth
 * noise, mostly up and down, flattened underneath, and scaled so it reaches exactly to its circle and no
 * further: the circle is where cells stop, so none can slip under the stone's edge.
 * @param {number} shape
 */
function stoneGeometry(shape) {
  const g = new THREE.IcosahedronGeometry(1, 4);
  const p = /** @type {THREE.BufferAttribute} */ (g.getAttribute("position"));
  const v = new THREE.Vector3();
  /** Smooth bumps: a sum of a few waves in random directions. */
  const waves = Array.from({ length: 9 }, (_, k) => {
    const d = new THREE.Vector3(hash01(shape * 31 + k, 1) - 0.5, hash01(shape * 31 + k, 2) - 0.5, hash01(shape * 31 + k, 3) - 0.5).normalize();
    return { d, f: 1.5 + 3.5 * hash01(shape * 31 + k, 4), ph: hash01(shape * 31 + k, 5) * TAU, a: 0.09 / (1 + k * 0.35) };
  });
  for (let k = 0; k < p.count; k++) {
    v.fromBufferAttribute(p, k);
    let bump = 0;
    for (const w of waves) bump += w.a * Math.sin(v.dot(w.d) * w.f + w.ph);
    // The lumps go mostly into the stone's height, so its outline stays close to its circle.
    v.x *= 1 + bump * 0.35;
    v.z *= 1 + bump * 0.35;
    v.y *= 1 + bump * 2;
    // Down from its waist it widens a little and goes deep.
    if (v.y < 0) v.y *= STONE_ROOT;
    p.setXYZ(k, v.x, v.y, v.z);
  }
  let reach = 0;
  for (let k = 0; k < p.count; k++) reach = Math.max(reach, Math.hypot(p.getX(k), p.getZ(k)));
  for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) / reach, p.getY(k), p.getZ(k) / reach);
  // Its hollows are filled most of the way out, so a cell stopped at the circle is stopped by stone, not water.
  const hollow = stoneRim(g);
  for (let k = 0; k < p.count; k++) {
    const out = 1 + (1 / rimAt(hollow, Math.atan2(p.getZ(k), p.getX(k))) - 1) * RIM_FILL;
    p.setXYZ(k, p.getX(k) * out, p.getY(k), p.getZ(k) * out);
  }
  // The icosahedron repeats each corner per face; joined, its normals are smooth.
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const smooth = mergeVertices(g, 1e-5);
  smooth.computeVertexNormals();
  return smooth;
}

/**
 * A stone's outline seen from above: how far it reaches at each of `RIM_STEPS` angles round it.
 * @param {THREE.BufferGeometry} g
 */
export function stoneRim(g) {
  const p = g.getAttribute("position");
  const rim = new Float32Array(RIM_STEPS);
  // The furthest corner in each direction, a corner counting for the directions beside its own too.
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k);
    const z = p.getZ(k);
    const at = Math.round((Math.atan2(z, x) / TAU) * RIM_STEPS);
    for (let d = -1; d <= 1; d++) {
      const j = (at + d + RIM_STEPS) % RIM_STEPS;
      const a = (j / RIM_STEPS) * TAU;
      rim[j] = Math.max(rim[j], x * Math.cos(a) + z * Math.sin(a));
    }
  }
  return rim;
}

/** The outline's reach at an angle, in the stone's own frame. @param {Float32Array} rim @param {number} a */
export function rimAt(rim, a) {
  const t = ((((a / TAU) % 1) + 1) % 1) * RIM_STEPS;
  const j = Math.floor(t);
  const f = t - j;
  return Math.min(1, rim[j % RIM_STEPS] * (1 - f) + rim[(j + 1) % RIM_STEPS] * f);
}

/**
 * Whether a point on circle k's rim lies within another circle of its rock.
 * @param {import("../../core/stages/terrain.js").Terrain} T
 * @param {number} k
 * @param {number} first
 * @param {number} last
 * @param {number} dx from k's middle
 * @param {number} dy
 */
export function covered(T, k, first, last, dx, dy) {
  for (let j = first; j < last; j++) {
    if (j === k) continue;
    if (Math.hypot(wrapDelta(T.rockX[k] - T.rockX[j], T.width) + dx, wrapDelta(T.rockY[k] - T.rockY[j], T.height) + dy) < T.rockR[j] * 0.97) return true;
  }
  return false;
}

/** Rough stone, mossy on its flanks as thickly as the instance's film (`aExtra`, 0..1). */
function stoneMaterial() {
  const uniforms = { uWater: { value: new THREE.Color() } };
  const material = new THREE.MeshPhysicalMaterial({ roughness: 0.88, metalness: 0, envMapIntensity: 0.25, sheen: 0.2, sheenRoughness: 0.8, sheenColor: new THREE.Color(0.6, 0.7, 0.5) });
  material.userData.water = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aExtra;\nvarying float vFilm;\nvarying float vFlank;\nvarying vec3 vStone;\nvarying float vHigh;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFilm = aExtra;\nvFlank = 1.0 - normalize(objectNormal).y;\n// Its pattern goes with the stone, told apart by its own shade: worked out from where it is drawn, which follows the\n// lens, it slid over the stone as the view moved (the user, 2026-12-28).\nvStone = position * 9.0 + instanceColor * 190.0;\nvHigh = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying float vFilm;
        varying float vFlank;
        varying vec3 vStone;
        varying float vHigh;
        uniform vec3 uWater;
        float stoneHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        // Smooth value noise: no grid shows, as stepped noise did.
        float stoneNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(stoneHash(i), stoneHash(i + vec3(1, 0, 0)), f.x), mix(stoneHash(i + vec3(0, 1, 0)), stoneHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(stoneHash(i + vec3(0, 0, 1)), stoneHash(i + vec3(1, 0, 1)), f.x), mix(stoneHash(i + vec3(0, 1, 1)), stoneHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
        }`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // A broad mottle, a fine grain of lighter and darker sediment, and dark crevices.
        float mottle = stoneNoise(vStone * 0.18) - 0.5;
        float grain = stoneNoise(vStone * 1.3) - 0.5;
        float crevice = smoothstep(0.62, 0.78, stoneNoise(vStone * 0.45 + 7.3));
        diffuseColor.rgb *= (1.0 + 0.34 * mottle + 0.06 * grain) * (1.0 - 0.3 * crevice);
        // Moss as thick as the film: a coat on the flanks down to the water line, and patches on top.
        float patches = smoothstep(0.42, 0.78, stoneNoise(vStone * 0.24 + 2.0));
        float moss = vFilm * max(smoothstep(0.4, 0.85, vFlank), patches * 0.75);
        vec3 mossColour = mix(vec3(0.11, 0.22, 0.08), vec3(0.2, 0.34, 0.1), stoneNoise(vStone * 0.9));
        diffuseColor.rgb = mix(diffuseColor.rgb, mossColour, moss * 0.7);`,
      )
      // The water over it, laid on what has been lit, before it is brought to the screen's colours.
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        float down = 1.0 - smoothstep(-0.12, 0.72, vHigh);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uWater, mix(${WATER_TOP.toFixed(3)}, ${WATER_WAIST.toFixed(3)}, down * down * (3.0 - 2.0 * down) * 0.6 + 0.4 * pow(clamp(vFlank, 0.0, 1.0), 2.5)));`,
      );
  };
  material.customProgramCacheKey = () => "evolve-stone-under";
  return material;
}

/** A stone's foot, a soft round darkness fading out into the water. */
function shadowTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  r.addColorStop(0, "rgba(255,255,255,0.95)");
  r.addColorStop(0.5, "rgba(255,255,255,0.8)");
  r.addColorStop(0.75, "rgba(255,255,255,0.32)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/** Every rock in view, in 3D. Build once; `update` each frame. */
export class RockView {
  constructor() {
    /** Everything the view draws; add it to the play plane's scene. */
    this.group = new THREE.Group();
    this.stoneMaterial = stoneMaterial();
    const shapes = Array.from({ length: STONE_SHAPES }, (_, k) => stoneGeometry(k));
    this.stones = shapes.map((g) => new Instances(g, this.stoneMaterial, this.group, 64, 0, true));
    /** Each shape's outline, which its algae grow from. */
    this.rims = shapes.map(stoneRim);
    this.strandMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.55, clearcoat: 0.3, envMapIntensity: 0.3 });
    const capsule = new THREE.SphereGeometry(1, 8, 6);
    this.strands = new Instances(capsule, this.strandMaterial, this.group, 1024);
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });
    this.shadows = new Instances(quad, this.shadowMaterial, this.group, 64, -2);
    this.colour = new THREE.Color();
    this.water = new THREE.Color();
    this.foot = new THREE.Color();
    this.p0 = new Float64Array(2);
    this.p1 = new Float64Array(2);
  }

  /**
   * Lay out every rock in view.
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} time seconds, for the algae's sway
   */
  update(view, camera, width, height, time) {
    const T = view.stage.terrain;
    const W = T.width;
    const H = T.height;
    const halfW = width / camera.zoom / 2;
    const halfH = height / camera.zoom / 2;
    for (const s of this.stones) s.begin();
    this.strands.begin();
    this.shadows.begin();
    const c = this.colour;
    const { haze, shade } = view.descent.water;
    const water = this.water.setRGB(haze[0] / 255, haze[1] / 255, haze[2] / 255, THREE.SRGBColorSpace);
    const foot = this.foot.setRGB(shade[0] / 255, shade[1] / 255, shade[2] / 255, THREE.SRGBColorSpace).lerp(water, 0.25);
    const seen = this.stoneMaterial.userData.water;
    seen.uWater.value.copy(water);
    // The nearer the lens, the bigger: sunk, a stone is made a little wider, so its waist is seen where cells stop.
    const above = poolView(camera, width, height).above;
    for (let b = 0; b < T.blobCount; b++) {
      const first = T.blobFirst[b];
      const last = T.blobFirst[b + 1];
      if (first === last) continue;
      const bx = camera.x + wrapDelta(T.rockX[first] - camera.x, W);
      const by = camera.y + wrapDelta(T.rockY[first] - camera.y, H);
      if (Math.abs(bx - camera.x) > halfW + 160 || Math.abs(by - camera.y) > halfH + 160) continue;
      for (let k = first; k < last; k++) {
        const x = bx + wrapDelta(T.rockX[k] - T.rockX[first], W);
        const z = by + wrapDelta(T.rockY[k] - T.rockY[first], H);
        const R = T.rockR[k];
        if (Math.abs(x - camera.x) > halfW + R + STRAND_LENGTH || Math.abs(z - camera.y) > halfH + R + STRAND_LENGTH) continue;
        // The stone: lit as the 2D stone is coloured, a little different each.
        c.setHSL((33 + 6 * (hash01(k, 8) - 0.5)) / 360, 0.14, 0.2 + 0.05 * hash01(k, 9), THREE.SRGBColorSpace);
        const stones = this.stones[k % STONE_SHAPES];
        const wide = R * (1 + (R * STONE_SUNK) / above);
        const lens = (/** @type {number} */ v, /** @type {number} */ mid) => mid + (v - mid) * (1 + (R * STONE_SUNK) / above);
        stones.add(lens(x, camera.x), -R * STONE_SUNK, lens(z, camera.y), hash01(k, 10) * TAU, wide, R * STONE_RISE, wide, c.r, c.g, c.b);
        stones.extra(T.film[k]);
        this.shadows.add(x, -R * 1.2, z, 0, R * 1.75, 1, R * 1.75, foot.r, foot.g, foot.b);
        this.algae(k, x, z, R, T.film[k], time, T, first, last);
      }
    }
    for (const s of this.stones) s.end();
    this.strands.end();
    this.shadows.end();
  }

  /**
   * A circle's filamentous algae: strands out from the stone's edge, each standing while the film it needs
   * is left, darker stems and paler tips, beads on a few, swaying (as `drawAlgae` in 2D).
   * @param {number} k the circle
   * @param {number} x its centre
   * @param {number} z
   * @param {number} R its radius
   * @param {number} film 0..1
   * @param {number} time
   * @param {import("../../core/stages/terrain.js").Terrain} T
   * @param {number} first the circles of its rock, `first` up to `last`: none grows where another stone stands
   * @param {number} last
   */
  algae(k, x, z, R, film, time, T, first, last) {
    if (film < 0.02) return;
    const strands = Math.max(6, Math.round((TAU * R) / STRAND_EVERY));
    const c = this.colour;
    const rim = this.rims[k % STONE_SHAPES];
    const turned = hash01(k, 10) * TAU;
    for (let s = 0; s < strands; s++) {
      const h = k * 1009 + s;
      if (hash01(h, 40) > film * 1.05) continue;
      const a = ((s + hash01(h, 41) * 0.8) / strands) * TAU;
      const len = STRAND_LENGTH * (0.45 + 0.55 * hash01(h, 42)) * (0.6 + 0.4 * film);
      const sway = 0.35 * Math.sin(time * (0.9 + 0.5 * hash01(h, 43)) + hash01(h, 44) * TAU);
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const root = R * rimAt(rim, a - turned) * ROOT;
      const bx = x + ux * root;
      const bz = z + uz * root;
      if (covered(T, k, first, last, ux * R, uz * R)) continue;
      for (const seg of SEGMENTS) {
        this.strandAt(seg.from, bx, bz, ux, uz, len, sway, h, this.p0);
        this.strandAt(seg.to, bx, bz, ux, uz, len, sway, h, this.p1);
        const x0 = this.p0[0];
        const z0 = this.p0[1];
        const x1 = this.p1[0];
        const z1 = this.p1[1];
        const half = Math.hypot(x1 - x0, z1 - z0) / 2;
        c.setHSL(seg.hue / 360, seg.sat, seg.light, THREE.SRGBColorSpace).lerp(this.water, WATER_ALGAE);
        this.strands.add((x0 + x1) / 2, -0.8, (z0 + z1) / 2, Math.atan2(z1 - z0, x1 - x0), half + seg.thick, seg.thick, seg.thick, c.r, c.g, c.b);
      }
      // A pale bead at the tip of a few.
      if (hash01(h, 48) <= 0.18) {
        c.setHSL(78 / 360, 0.6, 0.58, THREE.SRGBColorSpace).lerp(this.water, WATER_ALGAE * 0.7);
        this.strands.add(this.p1[0], -0.8, this.p1[1], 0, 0.55, 0.55, 0.55, c.r, c.g, c.b);
      }
    }
  }

  /**
   * Where a strand is at a share of its length: out from the stone, bending sideways as it sways (as in 2D).
   * @param {number} u 0 at the stone, 1 at the tip
   * @param {number} bx where it grows from
   * @param {number} bz
   * @param {number} ux the way out from the stone
   * @param {number} uz
   * @param {number} len
   * @param {number} sway
   * @param {number} h the strand's hash
   * @param {Float64Array} out
   */
  strandAt(u, bx, bz, ux, uz, len, sway, h, out) {
    const bend = sway * u * u * len + Math.sin(u * 7 + hash01(h, 45) * 6) * 0.35;
    out[0] = bx + ux * len * u - uz * bend;
    out[1] = bz + uz * len * u + ux * bend;
  }

  dispose() {
    for (const s of this.stones) s.dispose();
    this.strands.dispose();
    this.shadows.dispose();
    this.stoneMaterial.dispose();
    this.strandMaterial.dispose();
    this.shadowMaterial.dispose();
  }
}
