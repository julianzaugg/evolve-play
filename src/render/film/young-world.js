// @ts-check
// The home world before there was life on it, for the introduction: a ball of cooling crust over fire, struck
// by the last of what it formed from, then wrapped in cloud that breaks open over the seas. It is drawn over
// the living world, in the system frame, and dissolves to show it (see `fallAt` in voyage.js).

import * as THREE from "three";
import { NOISE } from "./film-noise.js";

const VERTEX = /* glsl */ `
  varying vec3 vPlace;
  varying vec3 vAt;
  void main() {
    vPlace = position;
    vec4 at = modelMatrix * vec4(position, 1.0);
    vAt = at.xyz;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uHeat;
  uniform float uSteam;
  uniform float uRock;
  uniform vec3 uCentre;
  uniform vec4 uMoons[3];
  varying vec3 vPlace;
  varying vec3 vAt;

  ${NOISE}
  // Something that happens somewhere for a moment: a strike on the crust, lightning in the cloud.
  float burst(vec3 p, float seed, float every, float size) {
    float slot = floor(uTime / every + seed);
    float age = fract(uTime / every + seed);
    vec3 at = normalize(vec3(hash(vec3(slot, seed * 71.0, 1.0)), hash(vec3(slot, seed * 71.0, 2.0)), hash(vec3(slot, seed * 71.0, 3.0))) - 0.5);
    float d = distance(p, at);
    return exp(-d * d / (size * size * (0.2 + age))) * pow(1.0 - age, 3.0);
  }

  void main() {
    vec3 ray = normalize(vAt - cameraPosition);
    float depth = distance(vAt, cameraPosition);
    // The moons are drawn already: let one that passes in front show.
    for (int i = 0; i < 3; i++) {
      vec3 o = cameraPosition - uMoons[i].xyz;
      float b = dot(o, ray);
      float c = dot(o, o) - uMoons[i].w * uMoons[i].w;
      if (uMoons[i].w > 0.0 && b * b > c && -b < depth) discard;
    }
    vec3 p = normalize(vPlace);
    vec3 normal = normalize(vAt - uCentre);
    vec3 sun = normalize(-uCentre);
    float facing = max(0.0, -dot(ray, normal));
    float day = smoothstep(-0.15, 0.9, dot(normal, sun));

    // Crust: dark plates, and between them the fire, which draws back into the cracks as it cools.
    vec3 warp = vec3(fbm(p * 2.1 + 3.0), fbm(p * 2.1 + 17.0), fbm(p * 2.1 + 31.0));
    float fire = 0.0;
    vec3 rock = vec3(0.0);
    if (uRock > 0.0) {
      float plates = fbm(p * 2.6 + warp * 1.6 + vec3(0.0, uTime * 0.006, 0.0));
      float cracks = 1.0 - abs(2.0 * fbm(p * 5.0 + warp * 2.2) - 1.0);
      fire = smoothstep(0.66 - 0.19 * uHeat, 0.9 - 0.2 * uHeat, plates) + pow(cracks, 9.0) * (0.25 + 0.75 * uHeat);
      fire = clamp(fire, 0.0, 1.0) * (0.25 + 0.75 * uHeat);
      vec3 crust = mix(vec3(0.030, 0.022, 0.022), vec3(0.14, 0.10, 0.085), fbm(p * 14.0)) * (0.25 + 1.3 * day);
      vec3 glow = mix(vec3(0.42, 0.02, 0.004), vec3(1.0, 0.27, 0.035), fire * fire) * (0.3 + 0.9 * fire) + vec3(0.5, 0.42, 0.18) * pow(fire, 6.0);
      rock = mix(crust, glow, smoothstep(0.02, 0.55, fire));
      float strikes = 0.0;
      for (int i = 0; i < 4; i++) strikes += burst(p, float(i) * 0.27 + 0.1, 2.6 + float(i) * 0.7, 0.13);
      rock += vec3(1.0, 0.72, 0.42) * strikes * 1.5 * uHeat;
      rock += vec3(0.9, 0.28, 0.07) * pow(1.0 - facing, 3.0) * 0.7 * uHeat;
    }

    // Cloud: it thickens in banks, and at the end opens in rifts.
    vec3 cloud = vec3(0.0);
    float cover = 0.0;
    if (uSteam > 0.0) {
      vec3 drift = p * 5.2 + vec3(uTime * 0.012, 0.0, uTime * 0.007);
      float bank = fbm(drift + warp * 1.3);
      // Streamed out along the winds, and curled where they meet.
      vec3 wind = p * vec3(3.1, 7.5, 3.1) + warp * 2.6 + vec3(uTime * 0.02, 41.0, 23.0);
      float curl = fbm(wind + 1.7 * vec3(fbm(wind * 0.9 + 5.0), fbm(wind * 0.9 + 9.0), fbm(wind * 0.9 + 13.0)));
      cover = smoothstep(1.0 - uSteam * 1.12, 1.0 - uSteam * 1.12 + 0.28, bank * 0.85 + 0.15);
      float lit = 0.025 + 0.975 * day;
      cloud = mix(vec3(0.070, 0.050, 0.075), vec3(0.70, 0.46, 0.33), smoothstep(0.3, 0.72, curl)) * lit;
      cloud += vec3(0.55, 0.38, 0.62) * pow(1.0 - facing, 2.5) * (0.04 + day) * 0.9;
      cloud += vec3(0.75, 0.25, 0.10) * uHeat * uRock * 0.16 * fire;
      float bolts = burst(p, 0.13, 0.9, 0.16) + burst(p, 0.57, 1.3, 0.12) + burst(p, 0.81, 0.7, 0.10);
      cloud += vec3(0.62, 0.72, 1.0) * bolts * (1.0 - 0.75 * day);
    }

    vec3 colour = mix(rock, cloud, cover);
    float alpha = max(uRock, cover);
    // A soft edge, so the ball does not end in a hard line against the sky.
    alpha *= smoothstep(0.0, 0.16, facing);
    gl_FragColor = vec4(colour, alpha);
    #include <colorspace_fragment>
  }
`;

export class YoungWorld {
  constructor() {
    this.scene = new THREE.Scene();
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uHeat: { value: 0 },
        uSteam: { value: 0 },
        uRock: { value: 0 },
        uCentre: { value: new THREE.Vector3() },
        uMoons: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      },
    });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), this.material);
    this.scene.add(this.ball);
  }

  /**
   * @param {{ heat: number, steam: number, rock: number }} youth
   * @param {number} time seconds
   * @param {THREE.Vector3} at the world's place in the system frame
   * @param {number} radius how large to draw it, system units
   * @param {THREE.Quaternion} turn the world's turn in the system frame
   * @param {{ position: THREE.Vector3, radius: number }[]} moons
   */
  update(youth, time, at, radius, turn, moons) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uHeat.value = youth.heat;
    u.uSteam.value = youth.steam;
    u.uRock.value = youth.rock;
    u.uCentre.value.copy(at);
    for (let k = 0; k < 3; k++) {
      const moon = moons[k];
      if (moon) u.uMoons.value[k].set(moon.position.x, moon.position.y, moon.position.z, moon.radius);
      else u.uMoons.value[k].set(0, 0, 0, 0);
    }
    this.ball.position.copy(at);
    this.ball.quaternion.copy(turn);
    this.ball.scale.setScalar(radius);
  }

  /**
   * Draw it over what is there (the caller has cleared the depth).
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera the system camera
   */
  render(renderer, camera) {
    renderer.render(this.scene, camera);
  }

  dispose() {
    this.ball.geometry.dispose();
    this.material.dispose();
  }
}
