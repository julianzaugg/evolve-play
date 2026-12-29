// @ts-check
// The depths under the Cell stage's play plane, as Spore shows them (docs/design/cell-stage.md, "Depth
// layers and the descent"; docs/log/2026-12-17-cell-3d-plan.md, phase 3): far below, a backdrop of the
// water's light rippling over dark shapes, in the haze of the layer the line is in. It is the lowest of the
// stage's canvases, under the 2D world's veil. Towards the end of the climb the pool's ground (`GroundView`)
// comes into sight over the backdrop. The whole picture sways a little, as what lies under moving water does.
// The bodies below (`DeepBodies`) lie over the ground, so in 3D they are laid down on the play plane's
// canvas; only the 2D backend lays them here, over the backdrop. Drawn at half of the page's
// resolution or less and blurred, so it is out of focus and costs little. Render-only: it reads the stage and
// never writes it.

import * as THREE from "three";
import { fitPoolCamera } from "./pool-camera.js";
import { GroundView } from "./ground-view.js";
import { VentView } from "./vent-view.js";
import { Blur, DEEPEST, DeepBodies, LAYER_GAP } from "./deep-bodies.js";

/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */

/** The backdrop's noise cells across the pool: whole numbers, so it wraps with the pool. */
const BACKDROP_CELLS = 12;

/** The backdrop far below: the water's light rippling in caustics over soft dark shapes, wrapping with the pool. */
function backdropMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLight: { value: new THREE.Color() },
      uShade: { value: new THREE.Color() },
      uHaze: { value: new THREE.Color() },
      uFog: { value: 0.5 },
      uPool: { value: new THREE.Vector2(1, 1) },
      uCells: { value: new THREE.Vector2(1, 1) },
    },
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFog;
      uniform vec3 uLight, uShade, uHaze;
      uniform vec2 uPool, uCells;
      varying vec2 vWorld;
      // Value noise on a lattice that repeats every \`period\` cells, so the pattern wraps with the pool.
      float h(vec2 i, vec2 period) { i = mod(i, period); return fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p, vec2 period) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        return mix(mix(h(i, period), h(i + vec2(1, 0), period), u.x), mix(h(i + vec2(0, 1), period), h(i + vec2(1, 1), period), u.x), u.y);
      }
      float fbm(vec2 p, vec2 period) { return 0.5 * n(p, period) + 0.25 * n(p * 2.0, period * 2.0) + 0.125 * n(p * 4.0, period * 4.0); }
      float caustic(vec2 p, vec2 period, float t) {
        // Bright creases where two drifting noise fields cross, as light focused by a rippled surface.
        float a = fbm(p + vec2(t * 0.05, t * 0.03), period);
        float b = fbm(p * 2.0 - vec2(t * 0.04, -t * 0.05) + 3.7, period * 2.0);
        return pow(max(0.0, 1.0 - abs(a - b) * 3.0), 3.0);
      }
      void main() {
        // The lattice's cells: uCells of them across the pool, so the pattern wraps with it.
        vec2 period = uCells;
        vec2 p = vWorld / uPool * period;
        // Pushed about, so that no shape shows the noise's lattice.
        p += 1.4 * (vec2(fbm(p + 23.0, period), fbm(p + 57.0, period)) - 0.44) * 2.0;
        float shapes = smoothstep(0.38, 0.72, fbm(p + 11.0, period));
        float far = smoothstep(0.45, 0.8, fbm(p * 2.0 - 4.0, period * 2.0));
        vec3 c = mix(uLight * 0.8, uShade, shapes * 0.7 + far * 0.2);
        c += uLight * caustic(p, period, uTime) * 0.05;
        gl_FragColor = vec4(mix(c, uHaze, uFog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Pixels of the depths' picture to a CSS pixel: the same on every screen, so it is as soft on all of them. */
const DEPTHS_RESOLUTION = 0.5;
/** How far the depths sway under the moving water, as a share of the step's home view. */
const SWAY = 0.0045;

/**
 * Shows the depths' picture bent by the water over it: slow swells push what lies below to and fro.
 * @param {THREE.Texture} texture linear colours
 */
function swayMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: { uTex: { value: texture }, uTime: { value: 0 }, uAt: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uSpan: { value: 1 } },
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex;
      uniform float uTime, uAspect, uSpan;
      uniform vec2 uAt;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * uSpan + uAt;
        vec2 push = vec2(sin(p.y * 13.0 + uTime * 0.9 + 1.7 * sin(p.x * 5.0 - uTime * 0.4)), sin(p.x * 11.0 - uTime * 0.7 + 1.7 * sin(p.y * 6.0 + uTime * 0.5)));
        push += 0.5 * vec2(sin(p.y * 27.0 - uTime * 1.3 + p.x * 9.0), sin(p.x * 24.0 + uTime * 1.1 - p.y * 8.0));
        gl_FragColor = vec4(texture2D(uTex, vUv + push * ${SWAY} / vec2(uAspect, 1.0) / uSpan).rgb, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export class DepthStack {
  /** @param {HTMLCanvasElement} canvas the stack's lowest canvas */
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color();
    this.camera = new THREE.PerspectiveCamera();
    // The canvas is already at the depths' resolution.
    this.blur = new Blur(renderer, 1);
    this.show = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), swayMaterial(this.blur.a.texture));
    this.show.frustumCulled = false;
    this.showScene = new THREE.Scene();
    this.showScene.add(this.show);
    this.showCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backdropMaterial());
    this.backdrop.rotation.x = -Math.PI / 2;
    this.scene.add(this.backdrop);
    /** The pool's ground, in sight from the Tissue step. */
    this.ground = new GroundView();
    this.scene.add(this.ground.group);
    this.vents = new VentView();
    this.scene.add(this.vents.group);
    /** The bodies below, laid over the backdrop when the play plane's canvas does not (the 2D backend). */
    this.bodies = /** @type {DeepBodies | null} */ (null);
  }

  /**
   * Fit the canvas to the view.
   * @param {number} width CSS pixels
   * @param {number} height
   */
  resize(width, height) {
    this.renderer.setPixelRatio(DEPTHS_RESOLUTION);
    this.renderer.setSize(width, height, false);
  }

  /**
   * Draw the depths under the view the 2D pass drew.
   * @param {CellStageRenderer} view after its `draw`, which moved its `descent` on
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} time seconds
   * @param {boolean} withBodies lay the bodies below here too (the 2D backend, whose play plane has no 3D canvas)
   */
  render(view, camera, width, height, time, withBodies) {
    const s = view.stage;
    fitPoolCamera(this.camera, camera, width, height);
    const above = this.camera.position.y;
    const water = view.descent.water;
    const haze = /** @type {THREE.Color} */ (this.scene.background).setRGB(water.haze[0] / 255, water.haze[1] / 255, water.haze[2] / 255, THREE.SRGBColorSpace);
    const fogNear = above;
    const fogFar = above * (1 + LAYER_GAP * (DEEPEST - 0.8));

    // The backdrop: far below, under the deepest layer in sight, at every step.
    const backDepth = above * LAYER_GAP * (DEEPEST + 0.05);
    const u = /** @type {THREE.ShaderMaterial} */ (this.backdrop.material).uniforms;
    u.uTime.value = time;
    u.uLight.value.setRGB(water.light[0] / 255, water.light[1] / 255, water.light[2] / 255, THREE.SRGBColorSpace);
    u.uShade.value.setRGB(water.shade[0] / 255, water.shade[1] / 255, water.shade[2] / 255, THREE.SRGBColorSpace);
    u.uHaze.value.copy(haze);
    u.uFog.value = Math.min(0.85, Math.max(0, (above + backDepth - fogNear) / (fogFar - fogNear)) * 0.9);
    u.uPool.value.set(s.width, s.height);
    u.uCells.value.set(BACKDROP_CELLS, Math.max(1, Math.round((BACKDROP_CELLS * s.height) / s.width)));
    const reach = (Math.max(width, height) / camera.zoom) * ((above + backDepth) / above) * 1.2;
    this.backdrop.position.set(camera.x, -backDepth, camera.y);
    this.backdrop.scale.set(reach, reach, 1);
    this.ground.update(s, water, haze, camera, above, width / camera.zoom / 2, height / camera.zoom / 2);
    this.vents.update(s.terrain, haze, camera, above);
    this.blur.render(this.scene, this.camera);
    // The sway keeps to the pool, not the screen or the zoom, and rests with the simulation.
    const sway = /** @type {THREE.ShaderMaterial} */ (this.show.material).uniforms;
    sway.uTime.value = s.time;
    const home = view.descent.home();
    sway.uAt.value.set(camera.x / home, -camera.y / home);
    sway.uSpan.value = height / camera.zoom / home;
    sway.uAspect.value = width / Math.max(1, height);

    if (withBodies) {
      this.bodies ??= new DeepBodies(this.renderer, 1);
      this.bodies.render(view, camera, width, height, time);
    } else if (this.bodies) {
      this.bodies.dispose();
      this.bodies = null;
    }
    this.redraw();
  }

  /** Show the last frame again, so the canvas can be read in this task (a save's thumbnail). */
  redraw() {
    const r = this.renderer;
    r.setRenderTarget(null);
    r.autoClear = true;
    r.render(this.showScene, this.showCamera);
    this.bodies?.composite();
  }

  dispose() {
    this.bodies?.dispose();
    this.ground.dispose();
    this.vents.dispose();
    this.blur.dispose();
    /** @type {THREE.Material} */ (this.show.material).dispose();
    this.renderer.dispose();
  }
}
