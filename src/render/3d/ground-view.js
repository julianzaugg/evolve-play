// @ts-check
// The pool's ground, far below the Cell stage's play plane, as Spore's last layer of water shows it
// (claude_references/spore-cell-stage-video-notes.md): broad, soft swells of sand with stones and shells lying
// on them, all well out of focus. It is out of sight for most of the climb. At the Tissue step the first shoals
// show through the water, and at the Body step, the last before the line leaves the pool, it lies in sight.
// It is part of the depths (`DepthStack`), so it is drawn small, blurred, and slides under the play plane as the
// view moves. Each place (habitats.js) has its own ground; under open water it falls away.
// Render-only: it reads the stage and never writes it.

import * as THREE from "three";
import { HABITAT, HABITAT_KINDS } from "../../core/stages/habitats.js";
import { wrapDelta } from "../../core/spatial.js";
import { hash01 } from "../procedural.js";
import { Instances } from "./instances.js";

/** @typedef {import("../../core/stages/habitats.js").Habitats} Habitats */
/** @typedef {import("../../core/stages/cell.js").CellStage} CellStage */
/** @typedef {import("../cell-descent.js").DepthStep} DepthStep */
/** @typedef {"stone" | "snail" | "clam"} PieceKind */

/** How far below the play plane the ground lies, in heights of the camera over it: when it first shows, and in sight. */
const GROUND_DEPTH = [1.5, 0.7];
/** How much of the water's haze lies over the ground when it first shows, and in sight. */
const GROUND_HAZE = [0.5, 0.14];
/** The ground's noise cells across the pool: a whole number, so it wraps with the pool. */
const GROUND_CELLS = 10;
/** Swells of sand across the pool, along its width and height: whole numbers, for the same reason. */
const SWELLS = [3, 17];
/** Side of the tiles the pieces are strewn by, world units: divides the pool's 2700 by 1800 exactly. */
const TILE = 90;

/**
 * What lies on the ground: the place it belongs to, how many a tile holds deep in that place, its radius range
 * in world units, and its colour (hue, saturation and lightness, each from and to).
 * @type {ReadonlyArray<{ habitat: number, kind: PieceKind, count: number, size: [number, number], hue: [number, number], sat: [number, number], light: [number, number] }>}
 */
const PIECES = Object.freeze([
  { habitat: HABITAT.sand, kind: "stone", count: 0.2, size: [18, 58], hue: [28, 60], sat: [0.08, 0.2], light: [0.3, 0.5] },
  { habitat: HABITAT.sand, kind: "snail", count: 0.07, size: [26, 56], hue: [28, 40], sat: [0.45, 0.6], light: [0.32, 0.46] },
  { habitat: HABITAT.sand, kind: "clam", count: 0.06, size: [24, 44], hue: [70, 150], sat: [0.12, 0.25], light: [0.45, 0.6] },
  { habitat: HABITAT.reef, kind: "stone", count: 0.5, size: [20, 72], hue: [40, 95], sat: [0.08, 0.2], light: [0.2, 0.36] },
  { habitat: HABITAT.reef, kind: "clam", count: 0.08, size: [24, 44], hue: [12, 34], sat: [0.14, 0.26], light: [0.42, 0.58] },
  { habitat: HABITAT.weed, kind: "stone", count: 0.18, size: [18, 48], hue: [60, 100], sat: [0.15, 0.3], light: [0.2, 0.34] },
  { habitat: HABITAT.weed, kind: "snail", count: 0.05, size: [24, 42], hue: [35, 60], sat: [0.35, 0.5], light: [0.28, 0.4] },
  { habitat: HABITAT.vents, kind: "stone", count: 0.4, size: [18, 58], hue: [12, 45], sat: [0.18, 0.4], light: [0.18, 0.36] },
  { habitat: HABITAT.open, kind: "stone", count: 0.09, size: [18, 56], hue: [28, 60], sat: [0.06, 0.16], light: [0.3, 0.45] },
  { habitat: HABITAT.open, kind: "snail", count: 0.03, size: [26, 52], hue: [28, 40], sat: [0.4, 0.55], light: [0.32, 0.44] },
]);

/**
 * A piece lying on the ground.
 * @typedef {object} GroundPiece
 * @property {PieceKind} kind
 * @property {number} x world units
 * @property {number} y
 * @property {number} r
 * @property {number} turn radians
 * @property {number} flat how flat it is, a share of its radius
 * @property {number} long how much longer than wide it is
 * @property {readonly [number, number, number]} colour linear rgb
 */

/**
 * Everything lying on a pool's ground, from its seed: the same every time.
 * @param {string} seed
 * @param {Habitats} H
 * @returns {GroundPiece[]}
 */
export function groundPieces(seed, H) {
  let s0 = 0;
  for (let k = 0; k < seed.length; k++) s0 = (Math.imul(s0, 31) + seed.charCodeAt(k)) | 0;
  const cols = Math.max(1, Math.round(H.width / TILE));
  const rows = Math.max(1, Math.round(H.height / TILE));
  const tw = H.width / cols;
  const th = H.height / rows;
  const colour = new THREE.Color();
  /** @type {GroundPiece[]} */
  const out = [];
  for (let tile = 0; tile < cols * rows; tile++) {
    const seedAt = s0 ^ Math.imul(tile + 1, 0x27d4eb2d);
    for (let p = 0; p < PIECES.length; p++) {
      const piece = PIECES[p];
      const h = (/** @type {number} */ k) => hash01(seedAt, p * 16 + k);
      const between = (/** @type {readonly [number, number]} */ range, /** @type {number} */ k) => range[0] + (range[1] - range[0]) * h(k);
      const x = ((tile % cols) + h(0)) * tw;
      const y = (Math.floor(tile / cols) + h(1)) * th;
      if (h(2) > piece.count * H.weight(piece.habitat, x, y)) continue;
      colour.setHSL((between(piece.hue, 3) / 360) % 1, between(piece.sat, 4), between(piece.light, 5), THREE.SRGBColorSpace);
      out.push({
        kind: piece.kind,
        x,
        y,
        // Mostly small, now and then a big one.
        r: piece.size[0] + (piece.size[1] - piece.size[0]) * h(6) ** 2,
        turn: h(7) * Math.PI * 2,
        flat: 0.55 + 0.3 * h(8),
        long: piece.kind === "stone" ? 1 + 0.5 * h(9) : 1,
        colour: [colour.r, colour.g, colour.b],
      });
    }
  }
  return out;
}

/**
 * Where the ground shows, shared by its sand and the pieces lying on it: `uGround` of it is in sight (0 none, 1 all),
 * its high shoals first, and under open water it stays lower.
 */
const SHOWING = /* glsl */ `
  uniform sampler2D uPlaces;
  uniform vec2 uPool, uCells;
  uniform float uGround, uHazy;
  uniform vec3 uHaze;
  float h(vec2 i, vec2 period) { i = mod(i, period); return fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p, vec2 period) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(h(i, period), h(i + vec2(1, 0), period), u.x), mix(h(i + vec2(0, 1), period), h(i + vec2(1, 1), period), u.x), u.y);
  }
  float fbm(vec2 p, vec2 period) { return 0.57 * n(p, period) + 0.29 * n(p * 2.0, period * 2.0) + 0.14 * n(p * 4.0, period * 4.0); }
  float showing(vec2 world, vec4 places) {
    float open = clamp(1.0 - dot(places, vec4(1.0)), 0.0, 1.0);
    float shoal = fbm(world / uPool * uCells + 5.0, uCells) - 0.5;
    return smoothstep(0.0, 1.0, uGround * 1.5 - 0.6 * open + shoal * 1.8) * smoothstep(0.0, 0.3, uGround) * mix(0.8, 1.0, uGround);
  }
`;

/** The light on the ground, from the upper left as on the cells (screen-up is -z). */
export const LIGHT = "normalize(vec3(-0.6, 0.62, -0.62))";

/** The ground's sand, silt and rubble. */
function groundMaterial() {
  return new THREE.ShaderMaterial({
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
      ${SHOWING}
      uniform vec2 uSwells;
      varying vec2 vWorld;
      // The ground's height: long swells of sand lying across the pool, wandering, running together and dying away,
      // over broad hollows and rises.
      float height(vec2 at) {
        vec2 u = at / uPool;
        vec2 p = u * uCells;
        float wander = fbm(p + 3.1, uCells);
        float phase = u.x * uSwells.x + u.y * uSwells.y + (wander - 0.5) * 2.4 + (n(p + 8.4, uCells) - 0.5) * 0.8;
        float f = fract(phase);
        // A long back and a shorter lee, rounded at the crest.
        float swell = f < 0.68 ? smoothstep(0.0, 0.68, f) : 1.0 - smoothstep(0.68, 1.0, f);
        float strong = smoothstep(0.3, 0.62, n(p * 1.5 + 21.0, uCells * 1.5));
        return swell * mix(0.25, 1.0, strong) * 15.0 + n(p + 14.0, uCells) * 70.0;
      }
      void main() {
        vec4 places = texture2D(uPlaces, vWorld / uPool);
        float show = showing(vWorld, places);
        if (show < 0.004) discard;
        const float e = 5.0;
        float here = height(vWorld);
        vec3 normal = normalize(vec3(here - height(vWorld + vec2(e, 0.0)), e * 1.5, here - height(vWorld + vec2(0.0, e))));
        float lit = max(0.0, dot(normal, ${LIGHT}));
        vec2 p = vWorld / uPool * uCells;
        // Pushed about, so that no patch shows the noise's lattice.
        p += 1.1 * (vec2(fbm(p + 61.0, uCells), fbm(p + 83.0, uCells)) - 0.5) * 2.0;
        float stain = n(p + 31.0, uCells) * 0.7 + n(p * 2.0 + 13.0, uCells * 2.0) * 0.3;
        float rosy = smoothstep(0.5, 0.72, fbm(p * 2.0 + 47.0, uCells * 2.0));
        // Each place's ground, pale on its rises and dark in its hollows: sand under open water and on the flats.
        vec3 pale = vec3(0.64, 0.51, 0.32), dark = vec3(0.27, 0.2, 0.095);
        pale = mix(pale, vec3(0.24, 0.24, 0.17), places.r); dark = mix(dark, vec3(0.06, 0.075, 0.055), places.r);
        pale = mix(pale, vec3(0.27, 0.27, 0.12), places.g); dark = mix(dark, vec3(0.085, 0.1, 0.04), places.g);
        pale = mix(pale, vec3(0.30, 0.19, 0.11), places.b); dark = mix(dark, vec3(0.07, 0.035, 0.022), places.b);
        vec3 c = mix(dark, pale, smoothstep(0.28, 0.66, stain));
        c = mix(c, vec3(0.72, 0.43, 0.29), rosy * 0.4 * (1.0 - places.g));
        c *= 0.42 + 0.86 * lit;
        gl_FragColor = vec4(mix(c, uHaze, uHazy), show);
      }`,
  });
}

/** The stones and shells lying on the ground, softly lit. `aExtra` is how glossy a piece is. */
function pieceMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    vertexColors: true,
    vertexShader: /* glsl */ `
      ${SHOWING}
      attribute float aExtra;
      varying vec3 vNormalW, vColour;
      varying float vShow, vGloss, vUp;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        // Normals under a stretch: undo the scale twice.
        vec3 size2 = vec3(dot(instanceMatrix[0], instanceMatrix[0]), dot(instanceMatrix[1], instanceMatrix[1]), dot(instanceMatrix[2], instanceMatrix[2]));
        vNormalW = mat3(instanceMatrix) * (normal / size2) * sqrt(size2.x);
        vColour = color * instanceColor;
        vGloss = aExtra;
        vUp = position.y;
        vec2 centre = instanceMatrix[3].xz;
        vShow = smoothstep(0.35, 0.75, showing(centre, texture2D(uPlaces, centre / uPool)));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHazy;
      uniform vec3 uHaze;
      varying vec3 vNormalW, vColour;
      varying float vShow, vGloss, vUp;
      void main() {
        if (vShow < 0.01) discard;
        vec3 nn = normalize(vNormalW);
        vec3 l = ${LIGHT};
        float lit = pow(dot(nn, l) * 0.5 + 0.5, 1.6);
        vec3 c = vColour * (0.16 + 1.35 * lit);
        // Darker where it sinks into the ground, and a sheen where it faces the light.
        c *= 0.55 + 0.45 * smoothstep(-0.1, 0.35, vUp);
        c += vec3(1.0, 0.93, 0.8) * pow(max(0.0, dot(nn, normalize(l + vec3(0.0, 1.0, 0.0)))), 22.0) * vGloss;
        gl_FragColor = vec4(mix(c, uHaze, uHazy), vShow);
      }`,
  });
}

/** The soft shade a piece throws on the ground. */
function shadeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      ${SHOWING}
      varying vec2 vUv;
      varying float vShow;
      void main() {
        vUv = uv * 2.0 - 1.0;
        vec2 centre = instanceMatrix[3].xz;
        vShow = smoothstep(0.35, 0.75, showing(centre, texture2D(uPlaces, centre / uPool)));
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHazy;
      varying vec2 vUv;
      varying float vShow;
      void main() {
        float a = 1.0 - smoothstep(0.45, 1.0, length(vUv));
        gl_FragColor = vec4(0.045, 0.03, 0.02, a * 0.6 * vShow * (1.0 - uHazy));
      }`,
  });
}

/** A water-worn stone: a ball pushed in and out, white, to be coloured. */
function stoneGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 4);
  const at = g.attributes.position;
  const colours = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const y = at.getY(i);
    const z = at.getZ(i);
    const lump = 1 + 0.1 * Math.sin(x * 2.3 + z * 1.7 + 0.6) + 0.07 * Math.sin(z * 3.1 - y * 2.2) + 0.04 * Math.sin(x * 5.1 + y * 4.3);
    at.setXYZ(i, x * lump, y * lump, z * lump);
    const mottle = 0.9 + 0.22 * Math.sin(x * 4.1 + 1.2) * Math.sin(z * 3.7 + y * 2.1);
    colours.fill(mottle, i * 3, i * 3 + 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}

/** A turban snail lying on its side: a tube wound up a cone, swelling to its mouth, banded pale and dark. */
function snailGeometry() {
  const AROUND = 14;
  const ALONG = 96;
  const TURNS = 3.4;
  const at = [];
  const colours = [];
  const index = [];
  for (let i = 0; i <= ALONG; i++) {
    const t = i / ALONG;
    const a = t * TURNS * Math.PI * 2;
    const size = Math.exp((t - 1) * 2.7);
    const ring = 0.5 * size;
    const tube = 0.52 * size;
    // The spire points along -x and up a little, so the whorls are seen from the side and above.
    const rise = -1.15 * (1 - size);
    for (let k = 0; k <= AROUND; k++) {
      const b = (k / AROUND) * Math.PI * 2;
      const out = ring + Math.cos(b) * tube;
      const x = rise + Math.sin(b) * tube * 0.95 + 0.35;
      at.push(x, Math.sin(a) * out + 0.15, Math.cos(a) * out);
      const band = 0.62 + 0.55 * Math.max(0, Math.sin(b * 2 + 0.7)) + 0.18 * Math.sin(a * 7);
      // The mouth's lip is pale, and the throat behind it dark.
      const lip = t > 0.97 ? 1.9 : band;
      colours.push(lip, lip, lip * (t > 0.97 ? 1.25 : 1));
    }
  }
  for (let i = 0; i < ALONG; i++) {
    for (let k = 0; k < AROUND; k++) {
      const p = i * (AROUND + 1) + k;
      const q = p + AROUND + 1;
      index.push(p, q, p + 1, p + 1, q, q + 1);
    }
  }
  // Close the mouth with a dark throat.
  const last = ALONG * (AROUND + 1);
  const hub = at.length / 3;
  at.push(0.35, Math.sin(TURNS * Math.PI * 2) * 0.5 + 0.15, Math.cos(TURNS * Math.PI * 2) * 0.5);
  colours.push(0.12, 0.1, 0.08);
  for (let k = 0; k < AROUND; k++) index.push(last + k, hub, last + k + 1);
  return shell(at, colours, index);
}

/** One valve of a clam lying open side down: a ribbed dome fanning from its hinge, striped across. */
function clamGeometry() {
  const AROUND = 40;
  const OUT = 14;
  const at = [];
  const colours = [];
  const index = [];
  for (let i = 0; i <= OUT; i++) {
    const t = i / OUT;
    for (let k = 0; k <= AROUND; k++) {
      const a = (k / AROUND) * Math.PI * 2;
      const rib = 1 + 0.035 * t * Math.cos(a * 18);
      // Everything grows from the hinge, off to one side of the dome.
      const x = Math.cos(a) * t * rib + 0.55 * (1 - t);
      const z = Math.sin(a) * t * rib * 0.88;
      at.push(x, 0.62 * Math.sqrt(Math.max(0, 1 - t * t)) * rib, z);
      const stripe = 0.85 + 0.35 * Math.sin(t * 24 + 0.8 * Math.sin(a * 3));
      const rosy = Math.max(0, Math.sin(a * 9)) * 0.45;
      colours.push(stripe * (1 + rosy), stripe * (1 - rosy * 0.4), stripe * (1 - rosy * 0.1));
    }
  }
  for (let i = 0; i < OUT; i++) {
    for (let k = 0; k < AROUND; k++) {
      const p = i * (AROUND + 1) + k;
      const q = p + AROUND + 1;
      index.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  return shell(at, colours, index);
}

/**
 * @param {number[]} at
 * @param {number[]} colours
 * @param {number[]} index
 */
function shell(at, colours, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * How much of each place every cell of the habitat map is, as a picture the shaders read (reef, weed, vents and
 * sand in its four channels; open water is what is left).
 * @param {Habitats} H
 */
export function placesTexture(H) {
  const cells = H.cols * H.rows;
  const data = new Uint8Array(cells * 4);
  for (let c = 0; c < cells; c++) for (let k = 1; k < HABITAT_KINDS; k++) data[c * 4 + k - 1] = Math.round(255 * H.weights[k * cells + c]);
  const texture = new THREE.DataTexture(data, H.cols, H.rows, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The ground, for the depths' scene. Build once; `update` each frame. */
export class GroundView {
  constructor() {
    /** Everything the view draws; add it to the depths' scene. */
    this.group = new THREE.Group();
    this.group.visible = false;
    const uniforms = {
      uPlaces: { value: /** @type {THREE.DataTexture | null} */ (null) },
      uPool: { value: new THREE.Vector2(1, 1) },
      uCells: { value: new THREE.Vector2(1, 1) },
      uSwells: { value: new THREE.Vector2(...SWELLS) },
      uGround: { value: 0 },
      uHazy: { value: 0 },
      uHaze: { value: new THREE.Color() },
    };
    this.uniforms = uniforms;
    const materials = [groundMaterial(), pieceMaterial(), shadeMaterial()];
    for (const m of materials) m.uniforms = uniforms;
    this.materials = materials;
    this.sand = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materials[0]);
    this.sand.frustumCulled = false;
    this.sand.renderOrder = 1;
    this.group.add(this.sand);
    this.shades = new Instances(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), materials[2], this.group, 64, 2);
    /** @type {Record<PieceKind, Instances>} */
    this.kinds = {
      stone: new Instances(stoneGeometry(), materials[1], this.group, 64, 3, true),
      snail: new Instances(snailGeometry(), materials[1], this.group, 32, 3, true),
      clam: new Instances(clamGeometry(), materials[1], this.group, 32, 3, true),
    };
    /** @type {GroundPiece[]} */
    this.pieces = [];
    this.stage = /** @type {CellStage | null} */ (null);
  }

  /**
   * Lay out a stage's ground.
   * @param {CellStage} stage
   */
  attach(stage) {
    this.stage = stage;
    const H = stage.terrain.habitats;
    this.uniforms.uPlaces.value?.dispose();
    this.uniforms.uPlaces.value = placesTexture(H);
    this.uniforms.uPool.value.set(stage.width, stage.height);
    // Even, so that the half-steps of the noise's coarser scales are whole too.
    this.uniforms.uCells.value.set(GROUND_CELLS, 2 * Math.max(1, Math.round((GROUND_CELLS * stage.height) / stage.width / 2)));
    this.pieces = groundPieces(stage.seed, H);
  }

  /**
   * Lay the ground out for this frame.
   * @param {CellStage} stage
   * @param {DepthStep} water
   * @param {THREE.Color} haze linear
   * @param {{ x: number, y: number }} camera
   * @param {number} above the camera's height over the play plane, world units
   * @param {number} halfW half the play plane's view, world units
   * @param {number} halfH
   */
  update(stage, water, haze, camera, above, halfW, halfH) {
    const ground = water.ground;
    this.group.visible = ground > 0.005;
    if (!this.group.visible) return;
    if (this.stage !== stage) this.attach(stage);
    const u = this.uniforms;
    u.uGround.value = ground;
    u.uHazy.value = GROUND_HAZE[0] + (GROUND_HAZE[1] - GROUND_HAZE[0]) * ground;
    u.uHaze.value.copy(haze);
    const depth = above * (GROUND_DEPTH[0] + (GROUND_DEPTH[1] - GROUND_DEPTH[0]) * ground);
    const spread = (above + depth) / above;
    const reachX = halfW * spread;
    const reachY = halfH * spread;
    this.sand.position.set(camera.x, -depth, camera.y);
    this.sand.scale.set(reachX * 2.2, 1, reachY * 2.2);
    this.shades.begin();
    for (const kind of Object.values(this.kinds)) kind.begin();
    for (const p of this.pieces) {
      const x = camera.x + wrapDelta(p.x - camera.x, stage.width);
      const y = camera.y + wrapDelta(p.y - camera.y, stage.height);
      if (Math.abs(x - camera.x) > reachX + p.r * 2 || Math.abs(y - camera.y) > reachY + p.r * 2) continue;
      const kind = this.kinds[p.kind];
      kind.add(x, -depth + p.r * p.flat * 0.2, y, p.turn, p.r * p.long, p.r * p.flat, p.r, p.colour[0], p.colour[1], p.colour[2]);
      kind.extra(p.kind === "stone" ? 0.05 : 0.5);
      this.shades.add(x + p.r * 0.32, -depth + 0.5, y + p.r * 0.34, p.turn, p.r * p.long * 1.5, 1, p.r * 1.5, 1, 1, 1);
    }
    this.shades.end();
    for (const kind of Object.values(this.kinds)) kind.end();
  }

  dispose() {
    this.uniforms.uPlaces.value?.dispose();
    this.sand.geometry.dispose();
    this.shades.dispose();
    this.shades.geometry.dispose();
    for (const kind of Object.values(this.kinds)) {
      kind.dispose();
      kind.geometry.dispose();
    }
    for (const m of this.materials) m.dispose();
  }
}
