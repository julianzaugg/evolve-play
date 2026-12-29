// @ts-check
// The plot: the building being made stands on its own worn ground among grass, in daylight, with one of the people it
// is for beside it, or on the sea floor among coral and weed (`PieceView` shows the building and picks from it). For "Town" it is drawn many times over, as its
// people would build it. Render-side only.
//
// Space: x to the front, y up from the ground, z right; one unit is how tall the people stand.

import * as THREE from "three";
import { buildingPart } from "../../core/building/building-parts.js";
import { BUILDINGS, buildingKind, plotOf, signFor } from "../../core/building/building.js";
import { dress, strokesOf } from "../../core/place/dressing.js";
import { halfWide, layOf, streetsOf, yardOf } from "../../core/place/streets.js";
import { Rng } from "../../core/rng.js";
import { PAVING_GLSL, drawStreets } from "../place/paving.js";
import { PlaceDress } from "../place/place-dress.js";
import { propModel } from "../place/props.js";
import { PieceView } from "../build/piece-view.js";
import { Undersea } from "../build/undersea.js";
import { coatWith } from "../build/piece-mesh.js";
import { buildingPieceMesh, buildingMaterial, buildingObject, wearing, wholeBuilding } from "./building-mesh.js";

/** @typedef {import("../../core/building/building.js").BuildingDesign} BuildingDesign */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */

/** How wide a piece of ground a town's streets are mapped on, and the squares of that map a side. */
const TOWN_ACROSS = 96;
const TOWN_SQUARES = 512;
/** How far a town's open middle reaches. */
const SQUARE = 7.4;

const SKY_VERTEX = /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDir;
void main() {
  float y = normalize(vDir).y;
  vec3 col = mix(vec3(0.78, 0.86, 0.86), vec3(0.27, 0.52, 0.78), smoothstep(-0.02, 0.55, y));
  gl_FragColor = vec4(mix(vec3(0.52, 0.62, 0.42), col, smoothstep(-0.09, 0.0, y)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const GROUND_FRAGMENT = /* glsl */ `
uniform vec2 uPlot; uniform float uTown; uniform float uPaved; uniform float uReach; uniform sampler2D uStreets; uniform float uTrod; varying vec3 vAt;
${PAVING_GLSL}
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 x) { vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y); }`;
const GROUND_COLOUR = /* glsl */ `
#include <color_fragment>
{
  vec2 p = vAt.xz; float a = gNoise(p * 0.7) * 0.6 + gNoise(p * 2.6) * 0.4; float fine = gNoise(p * 11.0);
  vec3 grass = mix(vec3(0.13, 0.26, 0.06), vec3(0.27, 0.4, 0.1), a) * (0.82 + 0.3 * fine);
  vec3 earth = mix(vec3(0.42, 0.29, 0.16), vec3(0.56, 0.42, 0.26), a) * (0.88 + 0.18 * fine);
  vec2 e = abs(p) - uPlot + 0.35; float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.35;
  // A path from the door, too.
  float path = max(abs(p.y + 0.35 * sin(p.x * 0.5)) - 0.55, uPlot.x - 0.6 - p.x); d = min(d, path);
  d = mix(d, 9.0, uTown);
  // Trodden earth, then cobbles, then slabs.
  float slabs = smoothstep(1.2, 2.0, uPaved); vec2 c = p * mix(2.6, 0.9, slabs); c.x += 0.5 * mod(floor(c.y), 2.0) * (1.0 - slabs); vec2 e2 = abs(fract(c) - 0.5); float tone = gHash(floor(c));
  float gap = smoothstep(mix(0.36, 0.475, slabs), 0.5, max(e2.x, e2.y)) * clamp(0.5 / max(fwidth(c.x), fwidth(c.y)) - 0.6, 0.0, 1.0);
  vec3 stones = mix(vec3(0.36, 0.33, 0.29), vec3(0.47, 0.465, 0.45), slabs) * mix(0.82 + 0.36 * tone, 0.95 + 0.08 * tone, slabs) * (1.0 - 0.42 * gap);
  earth = mix(earth, stones, smoothstep(0.2, 1.0, uPaved));
  if (uTown > 0.5) grass = mix(vec3(0.24, 0.40, 0.07), vec3(0.40, 0.53, 0.13), a) * (0.88 + 0.22 * fine);
  diffuseColor.rgb = mix(grass, earth, (1.0 - smoothstep(-0.12, 0.22, d + 0.34 * (a - 0.5) + 0.1 * (fine - 0.5))));
  // A town's streets and square, found from its doors.
  if (uTown > 0.5 && max(abs(p.x), abs(p.y)) < ${(TOWN_ACROSS / 2).toFixed(1)}) {
    vec2 laid = texture2D(uStreets, vec2(p.x, -p.y) / ${TOWN_ACROSS.toFixed(1)} + 0.5).ba;
    vec4 street = paving(vec2(p.x, -p.y), laid, max(fwidth(p.x), fwidth(p.y)), a * 2.0 - 1.0);
    if (uTrod > 0.5) street = vec4(mix(vec3(0.42, 0.29, 0.16), vec3(0.56, 0.42, 0.26), a) * (0.88 + 0.18 * fine), smoothstep(0.47, 0.54, laid.x + 0.05 * (a - 0.5) + 0.03 * (fine - 0.5)));
    diffuseColor.rgb = mix(diffuseColor.rgb, street.rgb * street.rgb * 0.95, street.a);
  }
}`;

/** How far a place under the sea is from worn or paved ground, below 0 on it: the plot, or a town's middle and its ways. */
const SEA_WORN = /* glsl */ `
  vec2 e = abs(p) - uPlot + 0.35; float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.35; float r = length(p);
  float way = (0.5 - 0.5 * cos(atan(p.y, p.x) * 8.0)) * 2.4 + r * 0.06 - 1.7; return mix(d, min(r - 7.0, max(way, r - uReach)), uTown);`;

/** How paved the ground about a building is, age by age: 0 trodden, 1 cobbled, 2 laid with slabs. */
const PAVED = Object.freeze([0, 0, 0.4, 1, 1, 2]);

export class PlotView extends PieceView {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    super(canvas, { fov: 30, from: [9.4, 4.2, 6.4], far: 260 });
    this.renderer.toneMappingExposure = 1;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 46;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 1.3, 0);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 16), new THREE.ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false }));
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog(0xc4d6d0, 34, 120);
    this.sun = new THREE.DirectionalLight(0xfff0d6, 2.7);
    this.sun.position.set(9, 13, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.hemi = new THREE.HemisphereLight(0xe2ecf4, 0xa39a72, 2.5);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    // Out of doors there is more to light things than a studio's lamps.
    for (const m of [this.material, buildingMaterial]) m.userData.uniforms.uStudio.value = 0.45;

    this.worn = { uPlot: { value: new THREE.Vector2(2.2, 2.2) }, uTown: { value: 0 }, uPaved: { value: 0 }, uReach: { value: 17 }, uStreets: { value: /** @type {THREE.DataTexture | null} */ (null) }, uTrod: { value: 0 } };
    const earth = new THREE.MeshStandardMaterial({ roughness: 1 });
    earth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.worn);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${GROUND_FRAGMENT}`).replace("#include <color_fragment>", GROUND_COLOUR);
    };
    this.earth = new THREE.Mesh(new THREE.CircleGeometry(110, 64).rotateX(-Math.PI / 2), earth);
    this.earth.receiveShadow = true;
    this.scene.add(this.earth);
    this.grass = grass();
    this.scene.add(this.grass);

    /** The sea floor: made when something is first built there. @type {Undersea | null} */
    this.under = null;
    this.sea = false;
    /** The sign of its trade, when the design has none of its own. @type {THREE.Mesh | null} */
    this.sign = null;
    this.signKey = "";
    /** The town it is shown in, while it is. @type {THREE.Group | null} */
    this.town = null;
    /** Its streets' furniture and traffic, on land. @type {PlaceDress | null} */
    this.dressed = null;
    this.townAge = 0;
    /** Whoever stands beside it: put in by the editor, sized to its units. */
    this.guests = new THREE.Group();
    this.scene.add(this.guests);
    /** How far about the plot there is light and shade. */
    this.shade = 6;
    this.light(this.shade);
  }

  /** Stand it on land, or on the sea floor. @param {boolean} sea */
  setSea(sea) {
    if (sea === this.sea) return;
    this.sea = sea;
    const { uPlot, uTown, uReach } = this.worn;
    if (sea && !this.under) {
      // Clear of the plot and of whoever swims up to it; in a town, of the whole of it.
      const free = (/** @type {number} */ x, /** @type {number} */ z) => (this.town ? Math.hypot(x, z) > uReach.value + 1 : Math.abs(x) > uPlot.value.x + 1.2 || Math.abs(z) > uPlot.value.y + 0.9) && !(!this.town && x > 0 && Math.abs(z) < 2.2 && x < 9);
      this.under = new Undersea({ level: true, bare: 3, free, worn: SEA_WORN, uniforms: { uPlot, uTown, uReach } });
      this.scene.add(this.under.group);
    }
    if (this.under) this.under.group.visible = sea;
    this.sky.visible = this.earth.visible = !sea;
    this.sun.color.set(sea ? 0xd9fff2 : 0xfff0d6);
    this.sun.intensity = sea ? 2.4 : 2.7;
    this.hemi.color.set(sea ? 0x9adcdf : 0xe2ecf4);
    this.hemi.groundColor.set(sea ? 0x5f7f6c : 0xa39a72);
    this.hemi.intensity = sea ? 1.9 : 2.5;
    const u = this.material.userData.uniforms;
    u.uSea.value.set(0, 0);
    u.uStudio.value = sea ? 0.35 : 0.45;
    this.haze();
  }
  /** How far can be seen, and what grows where. */
  haze() {
    const fog = /** @type {THREE.Fog} */ (this.scene.fog);
    if (this.sea && this.under) {
      fog.color.copy(this.under.fog.value);
      [fog.near, fog.far] = this.town ? [34, 128] : [12, 74];
      this.under.again();
    } else {
      fog.color.set(0xc4d6d0);
      [fog.near, fog.far] = [34, 120];
    }
    this.grass.visible = !this.sea && !this.town;
  }

  /** How far about the middle there is light and shade. @param {number} reach */
  light(reach) {
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -reach;
    c.right = c.top = reach;
    c.far = 16 + 5 * reach;
    this.sun.position.set(9, 13, 6).multiplyScalar(reach / 6);
    c.updateProjectionMatrix();
  }

  /** @param {string} kind */
  kindOf(kind) {
    return buildingPart(kind);
  }
  /** @param {Piece} p */
  meshOf(p) {
    return buildingPieceMesh(p);
  }
  /** @param {Piece} p */
  coatOf(p) {
    return coatWith(wearing(/** @type {BuildingDesign} */ (this.design).paint, p));
  }
  paintKey() {
    return Object.values(/** @type {BuildingDesign} */ (this.design).paint).join("/");
  }
  glowNow() {
    return /** @type {BuildingDesign} */ (this.design).paint.glow;
  }

  /** @param {BuildingDesign} design */
  set(design) {
    super.set(design);
    const plot = plotOf(design);
    this.setSea(!!design.sea);
    this.worn.uPaved.value = this.town ? this.worn.uPaved.value : PAVED[design.age];
    if (this.under) this.under.paved.value = Math.min(1, this.worn.uPaved.value);
    if (this.worn.uPlot.value.x !== plot.long / 2 || this.worn.uPlot.value.y !== plot.wide / 2) this.under?.again();
    this.worn.uPlot.value.set(plot.long / 2, plot.wide / 2);
    const sign = signFor(design);
    const key = sign ? `${sign.kind}/${design.kind}/${design.age}/${!!design.sea}/${this.paintKey()}` : "";
    if (key === this.signKey) return;
    this.signKey = key;
    if (this.sign) {
      this.sign.removeFromParent();
      this.sign.geometry.dispose();
      this.sign = null;
    }
    if (!sign) return;
    this.sign = buildingObject({ ...design, pieces: [sign] });
    // Lit as what stands beside it: a town on land may be drawn with the shared one at the same time.
    this.sign.material = this.material;
    this.scene.add(this.sign);
  }

  /** Where the pointer's line meets the ground, or null. @param {number} x @param {number} y @returns {[number, number, number] | null} */
  ground(x, y) {
    const p = this.onPlane(x, y, [0, 0, 0], [0, 1, 0]);
    return p && Math.hypot(p[0], p[2]) < 60 ? p : null;
  }

  /**
   * Show it as a town of its people in an age, or by itself again. From one age to another the view stays where it is.
   * @param {{ age: number, hue?: number, designs: Readonly<Record<string, BuildingDesign>> } | null} town
   */
  setTown(town) {
    const was = !!this.town;
    if (this.town) {
      this.town.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      this.town.removeFromParent();
      this.town = null;
      this.dressed?.dispose();
      this.dressed = null;
    }
    const alone = !town;
    this.holder.visible = alone;
    if (this.sign) this.sign.visible = alone;
    this.worn.uTown.value = alone ? 0 : 1;
    this.controls.maxDistance = alone ? 46 : 95;
    this.light(alone ? this.shade : 34);
    this.townAge = town?.age ?? 0;
    if (!town) {
      this.haze();
      if (this.stood) {
        this.camera.position.copy(this.stood.from);
        this.controls.target.copy(this.stood.to);
      }
      return;
    }
    this.worn.uPaved.value = PAVED[town.age];
    if (this.under) this.under.paved.value = Math.min(1, PAVED[town.age]);
    if (!was) {
      this.stood = { from: this.camera.position.clone(), to: this.controls.target.clone() };
      this.camera.position.set(38, 28, 29);
      this.controls.target.set(0, 2, 0);
    }
    const { group, reach, plots } = townOf(town.designs, town.age, this.sea ? this.material : buildingMaterial, this.sea);
    if (!this.sea) this.lay(group, plots, town.age, town.hue ?? 205);
    this.worn.uReach.value = reach;
    this.town = group;
    this.scene.add(group);
    this.haze();
  }

  /** Streets, a square with its fire, and what lies about, for a town on land. @param {THREE.Group} group @param {ReturnType<typeof townPlots>} plots @param {number} age @param {number} hue */
  lay(group, plots, age, hue) {
    // The plan has its y the other way from the ground's z.
    const middle = { x: 0, y: 0 };
    const stands = plots.map((p, id) => ({ id, kind: p.kind, x: p.x, y: -p.z, room: Math.max(buildingKind(p.kind).long, buildingKind(p.kind).wide) * 0.56, turn: p.turn }));
    const streets = streetsOf({ middle, square: SQUARE, size: 1, doors: stands.map((s) => ({ ...s, main: ["hall", "market", "temple"].includes(s.kind) })) });
    this.dressed = new PlaceDress(group, 1, hue);
    const roads = streets.map((s) => ({ line: s.line, wide: halfWide(age, s.main), lay: Math.max(1, layOf(age)), main: s.main }));
    this.dressed.age = age;
    this.dressed.set(dress({ seed: "town", age, middle, square: SQUARE, size: 1, stands, streets, fire: 2.4 }), strokesOf({ age, size: 1, middle, square: SQUARE, streets }), age >= 4 ? roads : []);
    const { lay: under, out } = yardOf(age);
    const yards = stands.map((s) => ({ line: [s], wide: s.room * 0.9 + out, lay: under, yard: true }));
    const { uStreets, uTrod } = this.worn;
    if (!uStreets.value) {
      uStreets.value = new THREE.DataTexture(new Uint8Array(TOWN_SQUARES * TOWN_SQUARES * 4), TOWN_SQUARES, TOWN_SQUARES, THREE.RGBAFormat);
      uStreets.value.magFilter = uStreets.value.minFilter = THREE.LinearFilter;
    }
    const data = /** @type {Uint8Array} */ (/** @type {any} */ (uStreets.value.image).data);
    data.fill(0);
    drawStreets(data, TOWN_SQUARES, TOWN_SQUARES / TOWN_ACROSS, middle, 1, [...yards, ...roads, { line: [middle], wide: SQUARE, lay: Math.max(1, layOf(age, true)) }]);
    uStreets.value.needsUpdate = true;
    uTrod.value = age < 2 ? 1 : 0;
    // The first fire, kept: in a bowl, in a ring of dressed stone, on a monument.
    const fire = new THREE.Mesh(propModel(age < 2 ? "campfire" : age < 4 ? "hearthstone" : "monument", hue).clone(), buildingMaterial);
    fire.castShadow = fire.receiveShadow = true;
    group.add(fire);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1, 9).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffb43c }));
    flame.position.y = age < 4 ? 0.16 : 2.2;
    group.add(flame);
  }

  /** @param {number} dt */
  live(dt) {
    this.controls.update();
    this.dressed?.update(dt, () => 0, { x: 0, y: 0 }, 1, false);
    if (this.sea && this.under) {
      this.under.about(dt, this.controls.target.x, this.controls.target.z, this.camera);
      this.under.sink(0);
      this.material.userData.uniforms.uSea.value.set(0.5, this.under.time.value);
    }
    // Never under the ground.
    if (this.camera.position.y < 0.25) this.camera.position.y = 0.25;
    this.sky.position.copy(this.camera.position);
  }
}

/** How many homes stand on the second and third ring, age by age. */
const HOMES = Object.freeze([[7, 0], [12, 0], [16, 6], [18, 16], [19, 24], [11, 17]]);

/**
 * Where a town's buildings stand round its hall: the ones there is one of on the first ring, homes in the gaps between
 * them and on the rings beyond, each turned to look inward, more or less.
 * @param {Rng} rng @param {readonly string[]} kinds the kinds there is one of @param {number} age
 */
export function townPlots(rng, kinds, age) {
  /** @type {{ kind: string, x: number, z: number, turn: number, size: number }[]} */
  const out = [];
  const put = (/** @type {string} */ kind, /** @type {number} */ a, /** @type {number} */ far, loose = 0.3) => out.push({ kind, x: Math.cos(a) * far, z: Math.sin(a) * far, turn: Math.PI - a + rng.range(-loose, loose), size: kind === "hut" ? rng.range(0.9, 1.08) : 1 });
  // Never straight before the hall, which looks along x.
  // The same kind has the same place in every age.
  const seats = [6, 3, 1, 4, 0, 2, 5, 7];
  for (let k = 0; k < seats.length; k++) put(kinds[k] ?? "hut", ((seats[k] + 0.5) / seats.length) * Math.PI * 2, 10.8 + rng.range(-0.1, 0.4), 0.08);
  HOMES[age].forEach((n, i) => {
    for (let k = 0; k < n; k++) put("hut", ((k + 0.5 + rng.range(-0.08, 0.08)) / n) * Math.PI * 2, (age === 5 ? 19 + i * 8 : 17.6 + i * 6.2) + rng.range(-0.4, 0.4));
  });
  return out;
}

/**
 * The same for a town on land, which has a square in its middle that the hall and the rest look onto, and homes in the
 * streets behind them.
 * @param {Rng} rng @param {readonly string[]} kinds the kinds there is one of, the hall among them @param {number} age @returns {ReturnType<typeof townPlots>}
 */
export function squarePlots(rng, kinds, age) {
  /** @type {ReturnType<typeof townPlots>} */
  const out = [];
  const put = (/** @type {string} */ kind, /** @type {number} */ a, /** @type {number} */ far, /** @type {number} */ loose) => out.push({ kind, x: Math.cos(a) * far, z: Math.sin(a) * far, turn: Math.PI - a + rng.range(-loose, loose), size: 1 });
  // The same kind has the same place in every age; the hall is across from whoever looks.
  const seats = Object.keys(BUILDINGS).filter((k) => k !== "hut");
  seats.sort((a, b) => SEATS.indexOf(a) - SEATS.indexOf(b));
  seats.forEach((kind, k) => put(kinds.includes(kind) ? kind : "hut", Math.PI * 1.25 + (k / seats.length) * Math.PI * 2, 13.4 + rng.range(-0.2, 0.5), 0.1));
  HOMES[age].forEach((n, i) => {
    for (let k = 0; k < n; k++) put("hut", ((k + 0.5 + rng.range(-0.14, 0.14)) / n) * Math.PI * 2, 21.8 + i * 7.4 + rng.range(-0.7, 0.9), 0.35);
  });
  return out;
}
/** Round the square, from the hall on. */
const SEATS = Object.freeze(["hall", "market", "store", "workshop", "watch", "mill", "school", "temple"]);

/** @param {Readonly<Record<string, BuildingDesign>>} designs @param {number} age @param {THREE.Material} material @param {boolean} sea */
function townOf(designs, age, material, sea) {
  const group = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  const plots = sea ? townPlots(new Rng("town"), Object.keys(designs).filter((k) => k !== "hut" && k !== "hall"), age) : squarePlots(new Rng("town"), Object.keys(designs), age);
  if (sea) plots.push({ kind: "hall", x: 0, z: 0, turn: 0, size: 1 });
  for (const kind of Object.keys(designs)) {
    const here = plots.filter((p) => p.kind === kind);
    const mesh = new THREE.InstancedMesh(wholeBuilding(designs[kind], kind === "hut" ? 0.4 : 0.6).geometry, material, here.length);
    here.forEach((p, k) => mesh.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), new THREE.Quaternion().setFromAxisAngle(up, p.turn), new THREE.Vector3(p.size, p.size, p.size))));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, plots, reach: 5 + Math.max(...plots.map((p) => Math.hypot(p.x, p.z))) };
}

/** Tufts about the plot, thinner further out. */
function grass() {
  const rng = new Rng("plot-grass");
  const blade = new THREE.ConeGeometry(0.028, 0.34, 3, 1).translate(0, 0.15, 0);
  const n = 2600;
  const mesh = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ color: 0x5f8a2c, roughness: 1 }), n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  for (let k = 0; k < n; ) {
    const a = rng.range(0, Math.PI * 2);
    const r = 4.9 + 15 * rng.next() ** 1.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Not on the path.
    if (x > 0 && Math.abs(z + 0.35 * Math.sin(x * 0.5)) < 0.8) continue;
    const tuft = rng.int(3, 8);
    for (let i = 0; i < tuft && k < n; i++, k++) {
      const s = rng.range(0.5, 1.25);
      m.compose(new THREE.Vector3(x + rng.range(-0.12, 0.12), 0, z + rng.range(-0.12, 0.12)), q.setFromEuler(e.set(rng.range(-0.35, 0.35), rng.range(0, 6), rng.range(-0.35, 0.35))), new THREE.Vector3(s, s, s));
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, c.setHSL(rng.range(0.2, 0.28), 0.5, rng.range(0.22, 0.4)));
    }
  }
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
