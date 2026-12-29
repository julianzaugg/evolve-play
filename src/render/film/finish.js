// @ts-check
// The finishing pass every scene of the introduction goes through, so that a galaxy, a cell and a shore look like
// one film: light that spills, ink in the shadows and ember in the lights, a darkened edge and a fine grain.

import * as THREE from "three";
import { screenPass } from "./film-noise.js";

const BLUR = /* glsl */ `
  uniform sampler2D uPicture;
  uniform vec2 uStep;
  uniform float uOver;
  varying vec2 vUv;
  vec3 take(vec2 at) { vec3 c = min(texture2D(uPicture, at).rgb, vec3(12.0)); return c * smoothstep(uOver * 0.5, uOver * 1.5 + 1e-4, max(c.r, max(c.g, c.b))); }
  void main() {
    vec3 s = take(vUv) * 0.1964;
    s += (take(vUv + uStep * 1.41) + take(vUv - uStep * 1.41)) * 0.2969;
    s += (take(vUv + uStep * 3.29) + take(vUv - uStep * 3.29)) * 0.0945;
    s += (take(vUv + uStep * 5.18) + take(vUv - uStep * 5.18)) * 0.0104;
    gl_FragColor = vec4(s, 1.0);
  }
`;

const FINISH = /* glsl */ `
  uniform sampler2D uPicture;
  uniform sampler2D uNear;
  uniform sampler2D uWide;
  uniform float uAspect;
  uniform float uTime;
  uniform float uUnify;
  uniform sampler2D uUnder;
  uniform float uMix;
  uniform float uFade;
  uniform float uFlash;
  varying vec2 vUv;
  float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
  void main() {
    vec3 c = texture2D(uPicture, vUv).rgb;
    if (uMix < 1.0) c = mix(texture2D(uUnder, vUv).rgb, c, uMix);
    c += texture2D(uNear, vUv).rgb * 0.22 + texture2D(uWide, vUv).rgb * 0.20;
    // Every hue is drawn towards the two the film has: ink for what is dark or cold, ember for what is lit or warm.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float warm = smoothstep(-0.25, 0.35, (c.r - c.b) / (c.r + c.g + c.b + 1e-4));
    vec3 ink = vec3(0.50, 0.95, 1.85);
    vec3 ember = vec3(1.75, 0.86, 0.36);
    vec3 two = mix(ink, ember, warm) * l;
    c = mix(c, two, uUnify);
    // Rolled off; the very brightest goes to pale gold.
    c = 1.0 - exp(-pow(max(c, vec3(0.0)), vec3(1.14)) * 1.35);
    c = mix(c, vec3(1.0, 0.95, 0.86) * max(c.r, max(c.g, c.b)), smoothstep(0.75, 1.0, l) * 0.6);
    vec2 p = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0);
    c *= 1.0 - 0.75 * smoothstep(0.30, 1.05, length(p));
    c += vec3(0.0010, 0.0016, 0.0034) * (1.0 - uFade);
    c = mix(c, vec3(1.0, 0.97, 0.92), uFlash) * (1.0 - uFade);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(0.0031308, c));
    c += (grain(gl_FragCoord.xy) - 0.5) * 0.030 * (1.0 - uFade);
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** The screen as the game has drawn it, taken back to light as it was before this pass rolls it off. */
const TAKE = /* glsl */ `
  uniform sampler2D uScreen;
  uniform float uGain;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(uScreen, vUv).rgb;
    c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
    gl_FragColor = vec4(pow(-log(1.0 - min(c, vec3(0.982))) / 1.35, vec3(0.877)) * uGain, 1.0);
  }
`;
const COPY = "uniform sampler2D uPicture; varying vec2 vUv; void main() { gl_FragColor = texture2D(uPicture, vUv); }";

/** The most pixels a scene is drawn on: haze, grain and depth hide the rest, and it is half the work. */
const MOST = 1_500_000;

const plain = { transparent: false, blending: THREE.NoBlending };

export class Finish {
  constructor() {
    this.wideOf = this.highOf = 0;
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    /** What a scene is drawn into: linear light, brighter than white where it is. */
    this.picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.near = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, half));
    this.wide = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, half));
    this.blur = screenPass(BLUR, { uPicture: { value: null }, uStep: { value: new THREE.Vector2() }, uOver: { value: 0 } }, plain);
    this.last = screenPass(FINISH, { uPicture: { value: this.picture.texture }, uNear: { value: this.near[1].texture }, uWide: { value: this.wide[1].texture }, uAspect: { value: 1 }, uTime: { value: 0 }, uUnify: { value: 0.45 }, uUnder: { value: null }, uMix: { value: 1 }, uFade: { value: 0 }, uFlash: { value: 0 } }, plain);
    this.take = screenPass(TAKE, { uScreen: { value: null }, uGain: { value: 1 } }, { ...plain, depthWrite: false });
    this.copy = screenPass(COPY, { uPicture: { value: this.picture.texture } }, plain);
    /** The scene before, while one gives way to the next. */
    this.under = new THREE.WebGLRenderTarget(4, 4, half);
    this.last.material.uniforms.uUnder.value = this.under.texture;
    /** @type {THREE.FramebufferTexture | null} */
    this.screen = null;
    this.scene = new THREE.Scene();
    this.veil = screenPass("uniform float uAlpha; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uAlpha); }", { uAlpha: { value: 0 } });
    this.passes = [this.blur, this.last, this.take, this.copy, this.veil];
    this.scene.add(...this.passes.map((p) => p.mesh));
    this.camera = new THREE.Camera();
  }

  /** @param {number} wide @param {number} high the screen's pixels: scenes are drawn on no more than `MOST` */
  setSize(wide, high) {
    if (this.wideOf === wide && this.highOf === high) return;
    [this.wideOf, this.highOf] = [wide, high];
    const less = Math.min(1, Math.sqrt(MOST / (wide * high)));
    const [w, h] = [Math.round(wide * less), Math.round(high * less)];
    this.picture.setSize(w, h);
    this.under.setSize(w, h);
    this.screen?.dispose();
    this.screen = new THREE.FramebufferTexture(wide, high);
    this.screen.minFilter = this.screen.magFilter = THREE.LinearFilter;
    this.take.material.uniforms.uScreen.value = this.screen;
    for (const t of this.near) t.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    for (const t of this.wide) t.setSize(Math.ceil(w / 16), Math.ceil(h / 16));
  }

  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.WebGLRenderTarget} to @param {THREE.Texture} from
   * @param {number} x @param {number} y the step, in texture widths and heights @param {number} over how bright a thing is to spill
   */
  pass(renderer, to, from, x, y, over) {
    const u = this.blur.material.uniforms;
    u.uPicture.value = from;
    u.uStep.value.set(x, y);
    u.uOver.value = over;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }

  /** Draw one pass alone. @param {{ mesh: THREE.Mesh }} pass @param {THREE.WebGLRenderer} renderer @param {THREE.WebGLRenderTarget | null} to */
  draw(pass, renderer, to) {
    for (const p of this.passes) p.mesh.visible = p === pass;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }

  /** Take what is on the screen for the picture. @param {THREE.WebGLRenderer} renderer @param {number} [gain] how much brighter */
  grab(renderer, gain = 1) {
    renderer.setRenderTarget(null);
    renderer.copyFramebufferToTexture(new THREE.Vector2(0, 0), /** @type {THREE.FramebufferTexture} */ (this.screen));
    this.take.material.uniforms.uGain.value = gain;
    renderer.setRenderTarget(this.picture);
    renderer.clear();
    this.draw(this.take, renderer, this.picture);
  }

  /** Darken the picture. @param {THREE.WebGLRenderer} renderer @param {number} much how much of it stays */
  dim(renderer, much) {
    this.veil.material.uniforms.uAlpha.value = 1 - much;
    this.draw(this.veil, renderer, this.picture);
  }

  /** Put the picture by, for the next to be drawn over it. @param {THREE.WebGLRenderer} renderer */
  keep(renderer) {
    this.draw(this.copy, renderer, this.under);
  }

  /**
   * Lay the picture on the screen.
   * @param {THREE.WebGLRenderer} renderer @param {number} time seconds
   * @param {{ mix?: number, fade?: number, flash?: number, unify?: number }} [o] `mix` how much of the picture, against the one put by; `fade` to black, `flash` to white, `unify` how far every hue is drawn to the film's two
   */
  render(renderer, time, { mix = 1, fade = 0, flash = 0, unify = 0.45 } = {}) {
    const [n, w] = [this.near, this.wide];
    for (const p of this.passes) p.mesh.visible = p === this.blur;
    this.pass(renderer, n[0], this.picture.texture, 1 / n[0].width, 0, 0.5);
    this.pass(renderer, n[1], n[0].texture, 0, 1 / n[0].height, 0);
    this.pass(renderer, n[0], n[1].texture, 1.4 / n[0].width, 0, 0);
    this.pass(renderer, n[1], n[0].texture, 0, 1.4 / n[0].height, 0);
    this.pass(renderer, w[0], n[1].texture, 1.6 / w[0].width, 0, 0);
    this.pass(renderer, w[1], w[0].texture, 0, 1.6 / w[0].height, 0);
    // Again, wider: a small bright thing would else show the weave of the first.
    this.pass(renderer, w[0], w[1].texture, 2.3 / w[0].width, 0, 0);
    this.pass(renderer, w[1], w[0].texture, 0, 2.3 / w[0].height, 0);
    const u = this.last.material.uniforms;
    u.uAspect.value = this.picture.width / this.picture.height;
    u.uTime.value = time % 10;
    Object.assign(u.uMix, { value: mix });
    u.uFade.value = fade;
    u.uUnify.value = unify;
    u.uFlash.value = flash;
    this.draw(this.last, renderer, null);
  }

  dispose() {
    for (const t of [this.picture, this.under, ...this.near, ...this.wide]) t.dispose();
    this.screen?.dispose();
    for (const p of this.passes) {
      p.mesh.geometry.dispose();
      p.material.dispose();
    }
  }
}
