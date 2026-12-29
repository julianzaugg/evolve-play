// @ts-check
// Smooth noise for the introduction's shaders, and the plain screen-filling square they are drawn on.

import * as THREE from "three";

export const NOISE = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 6; i++) {
      s += a * noise(p);
      p = p * 2.03 + 11.7;
      a *= 0.5;
    }
    return s;
  }
`;

/**
 * A material drawn over the whole screen, whatever the camera.
 * @param {string} fragment its `vUv` runs 0..1 over the screen
 * @param {Record<string, THREE.IUniform>} uniforms
 * @param {THREE.ShaderMaterialParameters} [more]
 */
export function screenPass(fragment, uniforms, more = {}) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    ...more,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return { mesh, material };
}

/** For a shader drawn into a `SoftPass`: its colour made ready for the screen, which the pass then only copies. */
export const TO_SCREEN = /* glsl */ `
  vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(0.0031308, c)); }
`;

/**
 * Draws soft things (fire, gas) on a picture a few times smaller than the screen and lays that over it: they look
 * the same, and cost a ninth as much at a third of the size.
 */
export class SoftPass {
  /** @param {number} times how many times smaller @param {THREE.Blending} blending how it is laid over */
  constructor(times, blending) {
    this.times = times;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
    const { mesh, material } = screenPass("uniform sampler2D uPicture; varying vec2 vUv; void main() { gl_FragColor = texture2D(uPicture, vUv); }", { uPicture: { value: this.target.texture } }, { blending });
    this.mesh = mesh;
    this.material = material;
    this.scene = new THREE.Scene();
    this.scene.add(mesh);
    this.camera = new THREE.Camera();
    this.clear = new THREE.Color();
  }

  /** @param {THREE.WebGLRenderer} renderer @param {THREE.Scene} scene @param {THREE.Camera} camera */
  render(renderer, scene, camera) {
    const w = Math.max(1, Math.round(renderer.domElement.width / this.times));
    const h = Math.max(1, Math.round(renderer.domElement.height / this.times));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    renderer.getClearColor(this.clear);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clear, alpha);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
