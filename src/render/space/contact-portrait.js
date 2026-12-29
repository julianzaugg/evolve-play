// @ts-check
// Whoever one speaks with, alive: its own body from its genome, on the ground of its own world under its own
// sky, with its city behind. It breathes, looks at one, makes its gestures and moves its mouth as it speaks.
// Render-side only: it is told what to do and decides nothing.
//
// Space: y up, the creature's nose towards +x, its feet on the ground at the origin, about one unit long.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { CITY_RADIUS } from "../../core/stages/space-surface.js";
import { AnimPlayer } from "../anim/player.js";
import { BodyRig } from "../body-rig/rig.js";
import { WornCreature, WornMesher } from "../3d/clay-parts/clay-view.js";
import { speciesBody } from "./species-bodies.js";
import { buildCity, dropCity } from "./city-mesh.js";

/** @typedef {import("../../core/space/biota.js").Species} Species */
/** @typedef {import("../../core/space/contact-lines.js").Gesture} Gesture */
/** @typedef {import("../../audio/people-speech.js").Syllable} Syllable */

/** Which clip plays each gesture. @type {Readonly<Record<Gesture, string>>} */
const CLIPS = Object.freeze({ look: "nod", nod: "nod", call: "call", display: "display", flinch: "flinch", bite: "bite", eat: "eat" });
/** Radius of the small world it stands on, so the horizon curves away close behind it. */
const GROUND = 46;
/** Where one looks from: turned from its nose, and raised, radians. */
const TURN = 0.62;
const RAISED = 0.13;

const STONES = 34;

/** The top of a small world, a little rough underfoot, its shade mottled. */
function groundGeometry() {
  const g = new THREE.RingGeometry(0.001, 24, 120, 90);
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  const shade = new Float32Array(p.count * 3);
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k);
    const z = p.getZ(k);
    const r2 = x * x + z * z;
    const lump = Math.sin(x * 1.3 + Math.sin(z * 0.9) * 1.7) * Math.sin(z * 1.1 + Math.sin(x * 0.7) * 1.4);
    const fine = Math.sin(x * 7.1 + z * 3.3) * Math.sin(z * 6.3 - x * 2.9);
    // Level where it stands, rolling further off.
    const roll = Math.min(1, Math.max(0, (Math.sqrt(r2) - 1.4) / 4));
    p.setY(k, Math.sqrt(GROUND * GROUND - r2) + lump * 0.14 * roll);
    const s = 0.86 + 0.13 * lump + 0.04 * fine;
    shade.set([s, s, s], k * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  g.computeVertexNormals();
  return g;
}

const SKY_VERTEX = /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDir; uniform vec3 uHigh; uniform vec3 uLow; uniform vec3 uSun;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(uLow, uHigh, smoothstep(-0.12, 0.5, d.y));
  c += vec3(1.0, 0.9, 0.7) * pow(max(0.0, dot(d, uSun)), 24.0) * 0.35;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const v1 = new THREE.Vector3();
const box = new THREE.Vector3();

/** @param {readonly number[]} rgb sRGB 0..255 */
const colourOf = (rgb) => new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);

export class ContactPortrait {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 120);
    this.key = new THREE.DirectionalLight(0xfff3dd, 2.6);
    this.key.position.set(3.2, 5, 1.6);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    for (const k of /** @type {const} */ (["left", "bottom"])) this.key.shadow.camera[k] = -1.6;
    for (const k of /** @type {const} */ (["right", "top"])) this.key.shadow.camera[k] = 1.6;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.01;
    this.rim = new THREE.DirectionalLight(0xffffff, 1.3);
    this.rim.position.set(-3, 2.4, -2.6);
    this.fill = new THREE.HemisphereLight(0xffffff, 0x7c6a4a, 1.6);
    this.scene.add(this.key, this.rim, this.fill);
    this.skyColours = { uHigh: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(-0.72, 0.3, -0.62).normalize() } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), new THREE.ShaderMaterial({ uniforms: this.skyColours, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false }));
    this.scene.add(sky);
    this.ground = new THREE.Mesh(groundGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true }));
    this.ground.position.y = -GROUND;
    this.ground.receiveShadow = true;
    this.stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: 0.9 }), STONES);
    this.stones.castShadow = this.stones.receiveShadow = true;
    this.stones.frustumCulled = false;
    this.scene.add(this.ground, this.stones);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.client = new WornMesher();
    /** @type {WornCreature | null} */
    this.mesh = null;
    /** @type {BodyRig | null} */
    this.rig = null;
    /** @type {AnimPlayer | null} */
    this.player = null;
    /** @type {THREE.Group | null} */
    this.city = null;
    this.ready = false;
    this.wanted = "";
    this.scale = 1;
    /** @type {{ line: readonly Syllable[], from: number, t: number } | null} */
    this.speech = null;
    this.open = 0;
    this.idle = 4;
    this.shy = 0;
    this.time = 0;
    this.running = false;
    this.last = 0;
  }

  /**
   * Bring somebody on. The picture shows the empty ground until the body is made.
   * @param {Species} species
   * @param {object} place
   * @param {import("../../core/planet.js").PlanetParams} place.body their home world as it is now
   * @param {number} place.hue the empire's colour, degrees
   * @param {string} place.city the name of the city behind
   * @returns {Promise<void>} once it stands there
   */
  async show(species, { body, hue, city }) {
    this.dress(body, hue, city);
    if (this.wanted === species.id) return;
    this.wanted = species.id;
    this.ready = false;
    this.speech = null;
    if (this.mesh) {
      this.mesh.group.removeFromParent();
      this.mesh.dispose();
      this.mesh = null;
    }
    // The same body as its herds below the ship.
    const { worn, physiology } = speciesBody(species);
    const mesh = new WornCreature(worn);
    const skin = await this.client.mesh(worn, "refine");
    if (this.wanted !== species.id) {
      mesh.dispose();
      return;
    }
    mesh.setSkin(skin);
    mesh.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    mesh.group.matrixAutoUpdate = false;
    this.mesh = mesh;
    this.holder.add(mesh.group);
    this.rig = new BodyRig(mesh.rigAnatomy(), physiology, { medium: "land", seed: species.id });
    this.rig.reset(0, 0, 0);
    this.player = new AnimPlayer(this.rig, { seed: 7 });
    this.player.play("breathe");
    this.player.play("look");
    const { min, max } = worn.bounds;
    this.scale = 1 / Math.max(max[0] - min[0], max[2] - min[2], (max[1] - min[1]) * 1.2);
    this.frameOn(min, max);
    // Its springs settle before it is seen.
    for (let k = 0; k < 40; k++) this.pose(1 / 30);
    this.ready = true;
  }

  /** Its world's colours, and its city. @param {import("../../core/planet.js").PlanetParams} body @param {number} hue @param {string} name */
  dress(body, hue, name) {
    const air = new THREE.Color(...body.atmosphereColour);
    this.skyColours.uHigh.value.copy(air).multiplyScalar(0.42);
    this.skyColours.uLow.value.copy(air).lerp(new THREE.Color(1, 0.94, 0.86), 0.28).multiplyScalar(0.78);
    this.strew(name, colourOf(body.look.rock));
    /** @type {THREE.MeshStandardMaterial} */ (this.ground.material).color.copy(colourOf(body.look.ground));
    this.fill.color.copy(air).lerp(new THREE.Color(1, 1, 1), 0.7);
    this.fill.groundColor.copy(colourOf(body.look.ground)).multiplyScalar(0.6);
    this.scene.fog = new THREE.Fog(this.skyColours.uLow.value.clone(), 4, 20);
    if (this.city) dropCity(this.city);
    this.city = buildCity({ name, owner: 1, dir: null, pop: 1, hp: 1, fallen: 0, quiet: 99, cool: 0, sortie: 0 }, hue, false);
    // Over its shoulder, on the far side from its nose, standing on the curve of the ground.
    const far = 6.4;
    const side = Math.PI + TURN - 0.2;
    const tilt = far / GROUND;
    this.city.scale.setScalar(1.5 / CITY_RADIUS);
    this.city.position.set(Math.cos(side) * Math.sin(tilt) * GROUND, Math.cos(tilt) * GROUND - GROUND, Math.sin(side) * Math.sin(tilt) * GROUND);
    this.city.quaternion.setFromUnitVectors(v1.set(0, 1, 0), box.copy(this.city.position).setY(this.city.position.y + GROUND).normalize());
    this.scene.add(this.city);
  }

  /** Stones about the place, always the same for a people. @param {string} key @param {THREE.Color} rock */
  strew(key, rock) {
    const rng = new Rng(`portrait-${key}`);
    /** @type {THREE.MeshStandardMaterial} */ (this.stones.material).color.copy(rock);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let k = 0; k < STONES; k++) {
      // Behind and to the sides, never between one and it.
      const a = Math.PI + TURN + rng.range(-0.75, 0.75);
      const r = rng.range(1.5, 7);
      const size = rng.range(0.03, 0.09) * (1 + 0.35 * r);
      q.setFromEuler(new THREE.Euler(rng.range(0, 3), rng.range(0, 6), rng.range(0, 3)));
      m.compose(v1.set(Math.cos(a) * r, Math.sqrt(GROUND * GROUND - r * r) - GROUND + size * 0.2, Math.sin(a) * r), q, box.set(size, size * rng.range(0.5, 0.8), size * rng.range(0.7, 1.2)));
      this.stones.setMatrixAt(k, m);
    }
    this.stones.instanceMatrix.needsUpdate = true;
  }

  /** Stand where the whole of it is seen, its face foremost. @param {readonly number[]} min @param {readonly number[]} max */
  frameOn(min, max) {
    const s = this.scale;
    const way = v1.set(Math.cos(TURN) * Math.cos(RAISED), Math.sin(RAISED), Math.sin(TURN) * Math.cos(RAISED)).clone();
    const high = (max[2] - min[2]) * s;
    // A long tail may run out of the picture; the head never does.
    const back = min[0] + (max[0] - min[0]) * 0.22;
    const look = new THREE.Vector3(((back + max[0]) / 2) * s, high * 0.5, 0);
    this.look = look;
    this.way = way;
    this.corners = [];
    for (const x of [back, max[0]]) for (const y of [min[1], max[1]]) for (const z of [0, high * 1.12]) this.corners.push(new THREE.Vector3(x * s, z, -y * s));
    this.fit();
  }

  /** Draw back until all of it is in the picture, whatever the picture's shape. */
  fit() {
    const { look, way, corners, camera } = this;
    if (!look || !way || !corners) return;
    const place = (/** @type {number} */ d) => {
      camera.position.copy(look).addScaledVector(way, d);
      camera.position.y = Math.max(0.12, camera.position.y);
      camera.lookAt(look);
      camera.updateMatrixWorld();
    };
    let d = 1;
    for (; d < 12; d *= 1.06) {
      place(d);
      if (corners.every((c) => {
        v1.copy(c).project(camera);
        return Math.abs(v1.x) < 0.88 && Math.abs(v1.y) < 0.86;
      })) break;
    }
    place(d);
  }

  /** Make a gesture. @param {Gesture} g */
  act(g) {
    this.player?.play(CLIPS[g]);
    this.idle = 5;
  }

  /** Move its mouth to a line, from so many seconds on. @param {readonly Syllable[]} line @param {number} after */
  say(line, after) {
    this.speech = line.length ? { line, from: after, t: 0 } : null;
  }

  /** Whether it is still speaking. */
  get speaking() {
    return this.speech !== null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (/** @type {number} */ now) => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.frame(dt);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
  }

  /** @param {number} dt */
  frame(dt) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.fit();
    }
    this.time += dt;
    if (this.ready) {
      this.idle -= dt;
      if (this.idle <= 0 && !this.player?.busy && !this.speech) {
        this.idle = 6 + 4 * Math.abs(Math.sin(this.time * 3.7));
        // It looks about, and then back at one.
        this.player?.play("idle");
        this.shy = 3.4;
      }
      if (this.shy > 0 && (this.shy -= dt) <= 0) this.player?.play("look");
      this.pose(dt);
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** @param {number} dt */
  pose(dt) {
    const { rig, mesh, player, camera } = this;
    if (!rig || !mesh || !player) return;
    let want = 0;
    if (this.speech) {
      const s = this.speech;
      s.t += dt;
      const t = s.t - s.from;
      const now = s.line.find((k) => t >= k.at && t < k.at + k.length);
      if (now) want = 0.75 * now.open * Math.sin((Math.PI * (t - now.at)) / now.length);
      const end = s.line[s.line.length - 1];
      if (t > end.at + end.length) this.speech = null;
    }
    this.open += (want - this.open) * Math.min(1, dt * 30);
    // One's own eyes, in the rig's space (x ahead, y left, z up).
    const s = this.scale;
    /** @type {[number, number, number]} */
    const eye = [camera.position.x / s, -camera.position.z / s, camera.position.y / s + rig.groundZ];
    player.targets.focus = eye;
    const anim = player.update(dt);
    rig.update(Math.max(dt, 1e-3), { led: { dx: 0, dy: 0, turn: 0 }, interest: this.shy > 0 ? null : eye, open: this.open, anim });
    mesh.setPose(rig.positions, rig.rotations, rig.gaze, mesh.toeCurlPorts(rig.feet));
    const m = mesh.group.matrix;
    m.makeRotationX(-Math.PI / 2).scale(v1.set(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-rig.x, -rig.y, -rig.groundZ));
    mesh.group.matrixWorldNeedsUpdate = true;
    mesh.setLight(v1.copy(this.rim.position).normalize().negate(), camera);
  }
}
