// @ts-check
// What lies behind the yard: a dark sky with drifting teal clouds, stars and a few bright pink ones, and dust
// that streams by when the ship is flown on the spot.

import * as THREE from "three";

const VERTEX = /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAGMENT = /* glsl */ `
varying vec3 vDir; uniform float uTime;
float h(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
vec3 stars(vec3 d, float scale, float share, vec3 tint) {
  vec3 p = d * scale; vec3 c = floor(p); vec3 out3 = vec3(0.0);
  float k = h(c); if (k > share) return out3;
  vec3 at = c + 0.25 + 0.5 * vec3(h(c + 1.7), h(c + 3.1), h(c + 5.3));
  float r = length(p - at); float w = scale * 0.0011;
  float lit = 0.4 + 0.6 * h(c + 9.0); lit *= 0.85 + 0.15 * sin(uTime * (1.0 + 3.0 * k / share) + k * 90.0);
  return tint * lit * (smoothstep(0.03 + w, 0.0, r) + 0.22 * smoothstep(0.2, 0.0, r));
}
void main() {
  vec3 d = normalize(vDir);
  float a = fbm(d * 2.1 + vec3(0.0, uTime * 0.004, 0.0)); float b = fbm(d * 4.3 + a * 1.6 + 4.0);
  float cloud = smoothstep(0.46, 0.86, a * 0.72 + b * 0.42);
  vec3 col = vec3(0.004, 0.007, 0.013);
  col += vec3(0.02, 0.15, 0.17) * cloud + vec3(0.05, 0.27, 0.3) * cloud * cloud * smoothstep(0.35, 0.75, b);
  col += vec3(0.03, 0.02, 0.08) * smoothstep(0.5, 0.9, fbm(d * 1.6 + 11.0));
  col += stars(d, 62.0, 0.07, vec3(0.75, 0.85, 1.0)) * 0.8 + stars(d, 27.0, 0.035, vec3(1.0)) + stars(d, 21.0, 0.018, vec3(1.0, 0.45, 0.85)) * 1.3;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DUST = 260;

export function makeSky() {
  const time = { value: 0 };
  const mesh = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), new THREE.ShaderMaterial({ uniforms: { uTime: time }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, depthWrite: false }));
  dome.renderOrder = -1;
  mesh.add(dome);

  // Dust: short lines that run past, drawn only in flight.
  const at = new Float32Array(DUST * 3);
  let seed = 7;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < DUST; i++) at.set([(next() - 0.5) * 60, (next() - 0.5) * 30, (next() - 0.5) * 60], i * 3);
  const line = new THREE.BufferGeometry();
  line.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST * 6), 3));
  const dust = new THREE.LineSegments(line, new THREE.LineBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0, depthWrite: false }));
  dust.frustumCulled = false;
  mesh.add(dust);

  return {
    mesh,
    time,
    /** @param {number} dt @param {number} speed 0 stands still @param {number} heading */
    fly(dt, speed, heading) {
      const m = /** @type {THREE.LineBasicMaterial} */ (dust.material);
      m.opacity += ((speed > 0 ? 0.55 : 0) - m.opacity) * Math.min(1, dt * 3);
      dust.visible = m.opacity > 0.01;
      if (!dust.visible) return;
      const p = /** @type {THREE.BufferAttribute} */ (line.getAttribute("position"));
      const dx = Math.cos(heading) * speed * 26;
      const dz = Math.sin(heading) * speed * 26;
      const wrap = (/** @type {number} */ v, /** @type {number} */ r) => ((((v + r) % (2 * r)) + 2 * r) % (2 * r)) - r;
      for (let i = 0; i < DUST; i++) {
        at[i * 3] = wrap(at[i * 3] - dx * dt, 30);
        at[i * 3 + 2] = wrap(at[i * 3 + 2] - dz * dt, 30);
        const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
        p.setXYZ(i * 2, x, y, z);
        p.setXYZ(i * 2 + 1, x + dx * 0.045, y, z + dz * 0.045);
      }
      p.needsUpdate = true;
    },
  };
}
