// @ts-check
// A star system in three.js: the star with its glow, every world and moon drawn whole from noise (the home
// world from a picture of its own surface, so it matches the globe it turns into up close), rings, and
// orbits with tapering trails, as in Spore. Units are system units (the home world's radius is 1).
// Render-side only: positions come from the system's orbits at a time.

import * as THREE from "three";
import { groundKey } from "../../core/space/terraform.js";
import { SYSTEM, bodyOf, meanAnomaly, moonKey, moonOffset, orbitPoint, planetPosition, splitKey, worldOf } from "../../core/space/system.js";
import { rotateHue, starLeaf } from "../planet/planet-colour.js";
import { Rng } from "../../core/rng.js";
import { BODY_FRAGMENT, BODY_VERTEX, RING_FRAGMENT, RING_VERTEX, STAR_FRAGMENT, TRAIL_FRAGMENT, TRAIL_VERTEX } from "./space-shaders.js";
import { glowTexture } from "./space-textures.js";
import { EMPIRE_COLOUR } from "./galaxy-view.js";

/** @typedef {import("../../core/space/system.js").StarSystem} StarSystem */
/** @typedef {import("../../core/space/system.js").Planet} Planet */

/** sRGB 0..255 or 0..1 to linear. */
const lin = (/** @type {number[]} */ c) => new THREE.Vector3(...c.map((v) => Math.pow(v > 1 ? v / 255 : v, 2.2)));

/**
 * How each kind of world looks from space (sRGB). `style` 0 rocky, 1 banded. Giants pick one of several
 * palettes by their hue.
 * @type {Record<string, { style: number, deep: number[], shallow: number[], land: number[], high: number[], atmo: number[], air: number, sea: number, ice: number, clouds: number, glow?: number, bands?: number }[]>}
 */
const LOOKS = {
  lava: [{ style: 0, deep: [0.9, 0.3, 0.05], shallow: [1.0, 0.62, 0.15], land: [0.2, 0.1, 0.08], high: [0.38, 0.28, 0.24], atmo: [1, 0.45, 0.2], air: 0.35, sea: 0.02, ice: 0, clouds: 0, glow: 1.6 }],
  hot: [
    { style: 1, deep: [0.8, 0.6, 0.3], shallow: [1, 0.95, 0.75], land: [0.92, 0.8, 0.5], high: [0.98, 0.9, 0.68], atmo: [1, 0.85, 0.5], air: 0.8, sea: 0, ice: 0, clouds: 0, bands: 6 },
    { style: 1, deep: [0.7, 0.55, 0.35], shallow: [0.95, 0.9, 0.8], land: [0.85, 0.75, 0.6], high: [0.96, 0.88, 0.72], atmo: [1, 0.9, 0.7], air: 0.8, sea: 0, ice: 0, clouds: 0, bands: 5 },
  ],
  arid: [
    { style: 0, deep: [0.22, 0.35, 0.33], shallow: [0.45, 0.6, 0.5], land: [0.82, 0.55, 0.32], high: [0.6, 0.35, 0.24], atmo: [1, 0.65, 0.4], air: 0.55, sea: -0.35, ice: 0.1, clouds: 0.15 },
    { style: 0, deep: [0.3, 0.25, 0.2], shallow: [0.55, 0.5, 0.4], land: [0.88, 0.7, 0.45], high: [0.75, 0.5, 0.35], atmo: [1, 0.75, 0.5], air: 0.5, sea: -0.45, ice: 0.05, clouds: 0.1 },
  ],
  earthlike: [{ style: 0, deep: [0.03, 0.12, 0.34], shallow: [0.12, 0.5, 0.6], land: [0.25, 0.5, 0.2], high: [0.55, 0.5, 0.4], atmo: [0.4, 0.55, 1], air: 0.8, sea: 0.02, ice: 0.25, clouds: 0.55 }],
  alien: [
    { style: 0, deep: [0.04, 0.22, 0.25], shallow: [0.25, 0.75, 0.55], land: [0.55, 0.3, 0.62], high: [0.82, 0.62, 0.6], atmo: [0.9, 0.45, 0.8], air: 0.8, sea: 0.0, ice: 0.2, clouds: 0.45 },
    { style: 0, deep: [0.15, 0.1, 0.3], shallow: [0.4, 0.35, 0.75], land: [0.75, 0.55, 0.2], high: [0.85, 0.75, 0.55], atmo: [0.6, 0.7, 1], air: 0.8, sea: 0.0, ice: 0.2, clouds: 0.4 },
    { style: 0, deep: [0.05, 0.2, 0.15], shallow: [0.3, 0.6, 0.4], land: [0.75, 0.3, 0.25], high: [0.9, 0.7, 0.5], atmo: [1, 0.55, 0.45], air: 0.8, sea: 0.05, ice: 0.25, clouds: 0.4 },
  ],
  ocean: [{ style: 0, deep: [0.02, 0.1, 0.32], shallow: [0.1, 0.45, 0.72], land: [0.35, 0.55, 0.3], high: [0.6, 0.6, 0.5], atmo: [0.4, 0.6, 1], air: 0.85, sea: 0.32, ice: 0.3, clouds: 0.6 }],
  cold: [{ style: 0, deep: [0.15, 0.25, 0.4], shallow: [0.4, 0.6, 0.7], land: [0.5, 0.55, 0.52], high: [0.88, 0.92, 0.96], atmo: [0.55, 0.7, 1], air: 0.6, sea: -0.1, ice: 0.65, clouds: 0.35 }],
  ice: [{ style: 0, deep: [0.45, 0.6, 0.8], shallow: [0.65, 0.78, 0.9], land: [0.82, 0.88, 0.95], high: [0.96, 0.97, 1], atmo: [0.7, 0.85, 1], air: 0.35, sea: -0.25, ice: 1, clouds: 0.1 }],
  barren: [
    { style: 0, deep: [0.3, 0.28, 0.27], shallow: [0.38, 0.36, 0.34], land: [0.52, 0.49, 0.46], high: [0.72, 0.69, 0.64], atmo: [0, 0, 0], air: 0, sea: -0.25, ice: 0, clouds: 0 },
    { style: 0, deep: [0.35, 0.22, 0.18], shallow: [0.42, 0.3, 0.25], land: [0.6, 0.42, 0.33], high: [0.75, 0.6, 0.5], atmo: [0, 0, 0], air: 0, sea: -0.25, ice: 0, clouds: 0 },
  ],
  gas: [
    { style: 1, deep: [0.6, 0.25, 0.15], shallow: [0.98, 0.92, 0.82], land: [0.78, 0.55, 0.36], high: [0.95, 0.85, 0.66], atmo: [1, 0.85, 0.7], air: 0.5, sea: 0, ice: 0, clouds: 0, bands: 14 },
    { style: 1, deep: [0.35, 0.18, 0.55], shallow: [0.8, 0.7, 0.98], land: [0.48, 0.3, 0.78], high: [0.72, 0.55, 0.95], atmo: [0.75, 0.6, 1], air: 0.55, sea: 0, ice: 0, clouds: 0, bands: 12 },
    { style: 1, deep: [0.2, 0.35, 0.3], shallow: [0.85, 0.95, 0.88], land: [0.4, 0.65, 0.55], high: [0.7, 0.88, 0.75], atmo: [0.6, 1, 0.85], air: 0.5, sea: 0, ice: 0, clouds: 0, bands: 16 },
    { style: 1, deep: [0.55, 0.2, 0.2], shallow: [1, 0.85, 0.8], land: [0.85, 0.45, 0.4], high: [0.98, 0.75, 0.65], atmo: [1, 0.7, 0.65], air: 0.5, sea: 0, ice: 0, clouds: 0, bands: 11 },
  ],
  icegiant: [
    { style: 1, deep: [0.2, 0.35, 0.7], shallow: [0.75, 0.9, 0.98], land: [0.4, 0.65, 0.9], high: [0.55, 0.8, 0.95], atmo: [0.6, 0.85, 1], air: 0.7, sea: 0, ice: 0, clouds: 0, bands: 7 },
    { style: 1, deep: [0.15, 0.45, 0.5], shallow: [0.7, 0.95, 0.95], land: [0.35, 0.7, 0.75], high: [0.55, 0.85, 0.85], atmo: [0.55, 1, 0.95], air: 0.7, sea: 0, ice: 0, clouds: 0, bands: 6 },
  ],
};

/**
 * @param {string} type
 * @param {number} hue 0..1
 */
function lookOf(type, hue) {
  const options = LOOKS[type === "home" ? "earthlike" : type] ?? LOOKS.barren;
  return options[Math.min(options.length - 1, Math.floor(hue * options.length))];
}

/** Plant green as the planet's own palette paints it, before a world's plants turn their hue. */
const PLANT_GREEN = [96, 132, 64];

/**
 * How a world looks from space, in the same colours as the body it is drawn as up close (`bodyOf`), so
 * the small globe and the planet it turns into agree: ground, rock, seas, ice, plants and air from the
 * body's look; the style, cloud and sea amounts from the kind's look. Banded worlds keep their bands.
 * @param {Planet} world a planet or moon (see `worldOf`)
 * @param {import("../../core/planet.js").PlanetParams | null} [body] as it is now, if it has been changed
 */
function lookFor(world, body = bodyOf(world)) {
  const base = lookOf(world.type, world.hue);
  // A broken one glows as molten worlds do.
  if (body?.breach) return { ...lookOf("lava", world.hue), air: 0 };
  if (!body || base.style !== 0) return base;
  const L = body.look;
  const plant = starLeaf(rotateHue([...PLANT_GREEN], L.plantHue), L.light);
  const v = Math.min(1, L.vegetation);
  const land = L.ground.map((g, k) => g + (plant[k] - g) * v * 0.85);
  const air = body.atmosphereHeight > 0;
  return {
    ...base,
    deep: L.deep,
    shallow: L.shallow,
    land,
    high: L.rock,
    // The body's sky colour is linear; the looks here are sRGB.
    atmo: air ? body.atmosphereColour.map((c) => Math.pow(c, 1 / 2.2)) : [0, 0, 0],
    air: air ? base.air : 0,
    sea: body.ocean ? base.sea : -1,
    // Ice caps grow with the cold: small at home's warmth, reaching the tropics on a frozen world.
    ice: Math.max(0, Math.min(1, (330 - world.temperature) / 170)),
    clouds: body.cloudCover > 0 ? base.clouds : 0,
  };
}

/**
 * @typedef {object} BodyEntry
 * @property {THREE.Mesh} mesh
 * @property {THREE.ShaderMaterial} material
 * @property {number} radius
 */

/**
 * @typedef {object} PlanetEntry
 * @property {Planet} planet
 * @property {BodyEntry} body
 * @property {BodyEntry[]} moons
 * @property {THREE.Mesh | null} rings
 * @property {THREE.Mesh} trail
 * @property {THREE.Line} orbit
 * @property {THREE.Vector3} position
 * @property {number} drawRadius radius as drawn now (see worldScale)
 * @property {THREE.Vector3[]} moonPositions where each moon is drawn now
 * @property {number[]} moonRadii each moon's radius as drawn now
 */

const tmp = { x: 0, y: 0, z: 0 };
const HOME_TRAIL = new THREE.Color(1, 0.8, 0.45);
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const near3 = { x: 0, y: 0, z: 0 };

/** Bodies farther than these (system units) from a camera close to a world count as background. */
const BACKGROUND_NEAR = 12;
const BACKGROUND_FAR = 30;
/** Nearest a moon looks on the title screen and in the introduction, in its own radii: about 16 degrees across. */
const NEAREST_MOON = 7;
/** A background body's radius on screen, close to a world: a point of light. */
const DOT_PIXELS = 2.5;

const ta = new THREE.Vector3();
const tb = new THREE.Vector3();
const tq = new THREE.Quaternion();

/**
 * How a world is turned in its system, the same whether it is landed on, drawn whole beside another or
 * drawn as a small globe, so it never jumps when its role changes. A world's own frame keeps its sun in
 * one direction (`sun`, mid-morning over the first tide pool), so its turn follows only where it is on
 * its orbit: that sun turned towards the star, poles kept near the system's.
 * @param {THREE.Vector3} sun the direction of the sun in a world's own frame
 * @param {{ x: number, z: number }} at the world's place in the system frame
 * @param {THREE.Quaternion} out
 */
export function worldTurn(sun, at, out) {
  ta.set(sun.x, 0, sun.z);
  if (ta.lengthSq() < 1e-8) ta.set(1, 0, 0);
  ta.normalize();
  out.setFromUnitVectors(tb.copy(sun).normalize(), ta);
  tb.set(-at.x, 0, -at.z);
  if (tb.lengthSq() < 1e-12) tb.set(1, 0, 0);
  tq.setFromUnitVectors(ta, tb.normalize());
  return out.premultiply(tq);
}

/**
 * How much larger a planet and its moons are drawn now: by the camera's distance to the nearest of them,
 * so near any one of them all are true size and a moon the planet's own view takes over sits where it is.
 * @param {Planet} p
 * @param {number} t
 * @param {THREE.Vector3} cam
 */
export function planetDrawScale(p, t, cam) {
  planetPosition(p, t, near3);
  const px = near3.x;
  const py = near3.y;
  const pz = near3.z;
  let near = Math.hypot(cam.x - px, cam.y - py, cam.z - pz);
  for (const m of p.moons) {
    moonOffset(m, t, near3);
    near = Math.min(near, Math.hypot(cam.x - px - near3.x, cam.y - py - near3.y, cam.z - pz - near3.z));
  }
  return worldScale(near);
}

/**
 * Where a world (by key) is drawn now: a moon sits out from its planet as far as the planet is drawn large.
 * @param {StarSystem} system
 * @param {number} key
 * @param {number} t
 * @param {THREE.Vector3} cam
 * @param {{ x: number, y: number, z: number }} out
 */
export function drawnPosition(system, key, t, cam, out) {
  const { planet, moon } = splitKey(key);
  const p = system.planets[planet];
  if (!p) {
    out.x = out.y = out.z = 0;
    return out;
  }
  const scale = moon >= 0 ? planetDrawScale(p, t, cam) : 1;
  planetPosition(p, t, out);
  if (moon >= 0 && p.moons[moon]) {
    const x = out.x;
    const y = out.y;
    const z = out.z;
    moonOffset(p.moons[moon], t, out);
    out.x = x + out.x * scale;
    out.y = y + out.y * scale;
    out.z = z + out.z * scale;
  }
  return out;
}

const TRAIL = new THREE.Color(0.55, 0.7, 1);

/**
 * How many times larger a world is drawn seen from a distance (system units): true size close up, up to
 * several times larger from across the system, so worlds read at a glance as Spore's do. Close enough for
 * the planet's own view to take over, it is 1, so the two agree.
 * @param {number} dist
 */
export function worldScale(dist) {
  const t = Math.max(0, Math.min(1, (Math.log(Math.max(dist, 1)) - Math.log(40)) / (Math.log(500) - Math.log(40))));
  return 1 + (SYSTEM.drawScale - 1) * t * t * (3 - 2 * t);
}

export class SystemView {
  constructor() {
    this.scene = new THREE.Scene();
    this.sphere = new THREE.SphereGeometry(1, 72, 36);
    /** @type {PlanetEntry[]} */
    this.planets = [];
    /** @type {StarSystem | null} */
    this.system = null;
    this.time = 0;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    /** @type {THREE.Texture | null} */
    /** Which pictures of worlds the meshes were built with. */
    this.pictures = "";
  }

  /**
   * Build the meshes for a system (or clear them for null).
   * @param {StarSystem | null} system
   * @param {Map<number, THREE.Texture>} [textures] pictures of worlds' surfaces by index (the home world,
   *   a world landed on), so their small globes match the globes they turn into up close
   */
  setSystem(system, textures = new Map(), changed = new Map()) {
    const pictures = [...textures].map(([k, t]) => `${k}:${t.uuid}`).join(",") + [...changed].map(([k, b]) => `|${k}:${groundKey(b)}`).join("");
    if (system === this.system && pictures === this.pictures) return;
    this.clear();
    this.system = system;
    this.pictures = pictures;
    if (!system) return;
    const seed = new Rng(`system-look-${system.id}`);
    const starColour = lin(system.star.colour);
    // The star: a churning ball and two glows round it.
    this.starMaterial = new THREE.ShaderMaterial({
      uniforms: { uColour: { value: starColour }, uTime: { value: 0 }, uSeed: { value: new THREE.Vector3(seed.range(0, 50), seed.range(0, 50), seed.range(0, 50)) } },
      vertexShader: BODY_VERTEX,
      fragmentShader: STAR_FRAGMENT,
    });
    this.star = new THREE.Mesh(this.sphere, this.starMaterial);
    this.star.scale.setScalar(system.star.radius);
    this.group.add(this.star);
    const glowColour = new THREE.Color(...system.star.colour.map((c) => c / 255));
    this.glowInner = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: glowColour, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glowInner.scale.setScalar(system.star.radius * 4.2);
    this.glowOuter = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: glowColour, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glowOuter.scale.setScalar(system.star.radius * 14);
    this.glowInner.renderOrder = 10;
    this.glowOuter.renderOrder = 10;
    this.group.add(this.glowInner, this.glowOuter);
    const starWorld = new THREE.Vector3(0, 0, 0);
    this.buildBelt(system, seed);
    this.buildComets(system);
    for (const p of system.planets) {
      const picture = textures.get(p.index) ?? null;
      const body = this.makeBody(lookFor(p, changed.get(p.index)), p.radius, p.hue, picture, starColour, starWorld);
      const moons = p.moons.map((m, k) => this.makeBody(lookFor(/** @type {Planet} */ (worldOf(system, moonKey(p.index, k))), changed.get(moonKey(p.index, k))), m.radius, (p.hue * 13 + k) % 1, textures.get(moonKey(p.index, k)) ?? null, starColour, starWorld));
      let rings = null;
      if (p.rings) {
        const look = lookOf(p.type, p.hue);
        const rg = new THREE.RingGeometry(p.rings.inner, p.rings.outer, 128, 1);
        const rm = new THREE.ShaderMaterial({
          uniforms: {
            uInner: { value: p.rings.inner },
            uOuter: { value: p.rings.outer },
            uColour: { value: lin(look.shallow) },
            uStar: { value: starWorld },
            uCentre: { value: new THREE.Vector3() },
            uRadius: { value: p.radius },
            uSeed: { value: new THREE.Vector3(p.hue * 40, p.hue * 17, 0) },
          },
          vertexShader: RING_VERTEX,
          fragmentShader: RING_FRAGMENT,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        rings = new THREE.Mesh(rg, rm);
        rings.rotation.x = -Math.PI / 2 + p.tilt * 0.6;
        rings.renderOrder = 3;
        this.group.add(rings);
      }
      const { trail, orbit } = this.makeOrbit(p);
      this.planets.push({ planet: p, body, moons, rings, trail, orbit, position: new THREE.Vector3(), drawRadius: p.radius, moonPositions: p.moons.map(() => new THREE.Vector3()), moonRadii: p.moons.map((m) => m.radius) });
    }
  }

  /**
   * An asteroid belt: rubble on near-circular orbits, turning together at the belt's mean rate.
   * @param {StarSystem} system
   * @param {Rng} rng
   */
  buildBelt(system, rng) {
    this.belt = null;
    const belt = system.belt;
    if (!belt) return;
    const n = belt.count;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const r = rng.range(belt.inner, belt.outer) + rng.normal() * (belt.outer - belt.inner) * 0.08;
      const a = rng.range(0, Math.PI * 2);
      pos.set([Math.cos(a) * r, rng.normal() * (belt.outer - belt.inner) * 0.05, Math.sin(a) * r], k * 3);
      const g = rng.range(0.35, 0.7);
      col.set([g * 1.05, g * 0.95, g * 0.85], k * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.belt = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
    this.beltPeriod = SYSTEM.homeYear * Math.pow((belt.inner + belt.outer) / 2 / SYSTEM.homeOrbit, 1.5) / Math.sqrt(system.star.mass);
    this.group.add(this.belt);
  }

  /**
   * Comets: a bright head and a tail streaming away from the star, as in Spore.
   * @param {StarSystem} system
   */
  buildComets(system) {
    /** @type {{ comet: import("../../core/space/system.js").Comet, head: THREE.Sprite, tail: THREE.Line }[]} */
    this.comets = [];
    for (const comet of system.comets) {
      const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xcfe6ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const tg = new THREE.BufferGeometry();
      tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      tg.setAttribute("color", new THREE.BufferAttribute(new Float32Array([0.75, 0.88, 1, 0, 0, 0]), 3));
      const tail = new THREE.Line(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      tail.frustumCulled = false;
      this.group.add(head, tail);
      this.comets.push({ comet, head, tail });
    }
  }

  /**
   * @param {ReturnType<typeof lookOf> | null} look null for the home world's picture
   * @param {number} radius
   * @param {number} hue
   * @param {THREE.Texture | null} map
   * @param {THREE.Vector3} starColour
   * @param {THREE.Vector3} starWorld
   * @returns {BodyEntry}
   */
  makeBody(look, radius, hue, map, starColour, starWorld) {
    const l = look ?? LOOKS.earthlike[0];
    const r = new Rng(`body-${hue}`);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uStyle: { value: map ? 2 : l.style },
        uDeep: { value: lin(l.deep) },
        uShallow: { value: lin(l.shallow) },
        uLand: { value: lin(l.land) },
        uHigh: { value: lin(l.high) },
        uAtmo: { value: lin(l.atmo) },
        uAtmoStrength: { value: l.air },
        uSea: { value: l.sea },
        uIce: { value: l.ice },
        uClouds: { value: map ? 0.35 : l.clouds },
        uGlow: { value: l.glow ?? 0 },
        uBands: { value: l.bands ?? 10 },
        uSeed: { value: new THREE.Vector3(r.range(-50, 50), r.range(-50, 50), r.range(-1, 1)) },
        uStar: { value: starWorld },
        uStarColour: { value: starColour.clone().multiplyScalar(1 / Math.max(starColour.x, starColour.y, starColour.z)).lerp(new THREE.Vector3(1, 1, 1), 0.5) },
        uTime: { value: 0 },
        uMap: { value: map },
      },
      vertexShader: BODY_VERTEX,
      fragmentShader: BODY_FRAGMENT,
    });
    const mesh = new THREE.Mesh(this.sphere, material);
    mesh.scale.setScalar(radius);
    this.group.add(mesh);
    return { mesh, material, radius };
  }

  /**
   * An orbit's faint line and its trail.
   * @param {Planet} p
   */
  makeOrbit(p) {
    const n = 256;
    const line = new Float32Array((n + 1) * 3);
    const pos = new Float32Array((n + 1) * 2 * 3);
    const side = new Float32Array((n + 1) * 2);
    const m = new Float32Array((n + 1) * 2);
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      orbitPoint(p, f * Math.PI * 2, tmp);
      line.set([tmp.x, tmp.y, tmp.z], k * 3);
      for (let s = 0; s < 2; s++) {
        const i = k * 2 + s;
        pos.set([tmp.x, tmp.y, tmp.z], i * 3);
        side[i] = s === 0 ? -1 : 1;
        m[i] = f;
      }
    }
    /** @type {number[]} */
    const index = [];
    for (let k = 0; k < n; k++) {
      const a = k * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    tg.setAttribute("side", new THREE.BufferAttribute(side, 1));
    tg.setAttribute("m", new THREE.BufferAttribute(m, 1));
    tg.setIndex(index);
    const trail = new THREE.Mesh(
      tg,
      new THREE.ShaderMaterial({
        uniforms: { uHead: { value: 0 }, uLength: { value: 0.22 }, uWidth: { value: 1 }, uColour: { value: new THREE.Color(0.6, 0.75, 1) }, uOpacity: { value: 0.8 } },
        vertexShader: TRAIL_VERTEX,
        fragmentShader: TRAIL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    trail.frustumCulled = false;
    trail.renderOrder = 2;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.BufferAttribute(line, 3));
    const orbit = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x8fa6d8, transparent: true, opacity: 0.16, depthWrite: false }));
    orbit.renderOrder = 1;
    this.group.add(orbit, trail);
    return { trail, orbit };
  }

  clear() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      if (o instanceof THREE.Mesh && o.geometry !== this.sphere) o.geometry.dispose();
      if (o instanceof THREE.Line) o.geometry.dispose();
      const m = /** @type {any} */ (o).material;
      if (m && typeof m.dispose === "function") m.dispose();
    }
    this.planets = [];
  }

  /**
   * Move every body to its place at a time, and style the orbits.
   * @param {number} time seconds of space time
   * @param {THREE.PerspectiveCamera} camera system units
   * @param {{ hidden: Set<number>, selected: number, colonies: Set<number>, sun: THREE.Vector3, viewHeight: number, close?: number, starlight?: number, flare?: number, worlds?: number, moons?: number }} view
   *   `close` 0..1 how close the view is to a world: background bodies shrink to points as it nears 1
   *   `starlight` given, everything is drawn at its true size and without the map's lines, and the star this
   *   bright (0..1): the title screen and the introduction. `flare` more glow than that, `worlds` 0..1 how much of
   *   the other worlds there is yet, `moons` of theirs and the home world's
   *   `hidden` worlds (by key) drawn whole by planet renderers instead; `sun` the direction of the sun in
   *   a world's own frame, which turns every globe (`worldTurn`) as its planet renderer is turned
   */
  update(time, camera, view) {
    this.time = time;
    if (!this.system || !this.starMaterial) return;
    this.starMaterial.uniforms.uTime.value = time;
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const perPixel = (2 * Math.tan(fov / 2)) / Math.max(1, view.viewHeight);
    // Close to a world, the system is no longer drawn as a toy: bodies away in the background shrink to
    // lit points a few pixels across, as planets look from a planet. Nearby moons keep their size.
    const close = view.close ?? 0;
    const asItIs = view.starlight !== undefined;
    const starlight = view.starlight ?? 1;
    const glow = Math.max(0.001, starlight + 1.6 * (view.flare ?? 0));
    const others = Math.max(0.001, view.worlds ?? 1);
    /**
     * @param {number} r radius as the system view would draw it
     * @param {number} d its distance from the camera
     */
    const dot = (r, d) => {
      const back = close * THREE.MathUtils.smoothstep(d, BACKGROUND_NEAR, BACKGROUND_FAR);
      return back > 0 ? r * (1 - back) + back * Math.min(r, d * perPixel * DOT_PIXELS) : r;
    };
    for (const e of this.planets) {
      const p = e.planet;
      planetPosition(p, time, tmp);
      e.position.set(tmp.x, tmp.y, tmp.z);
      const scale = asItIs ? 1 : planetDrawScale(p, time, camera.position);
      const shown = p.index === this.system.home && asItIs ? 1 : others;
      e.drawRadius = dot(p.radius * scale, camera.position.distanceTo(e.position)) * shown;
      e.body.mesh.position.copy(e.position);
      e.body.mesh.scale.setScalar(e.drawRadius);
      const own = view.hidden.has(p.index);
      e.body.mesh.visible = !own;
      // A world drawn whole is near the camera: its orbit, or its planet's, would only be a band past it.
      let near = own;
      for (let k = 0; k < e.moons.length; k++) {
        const hid = view.hidden.has(moonKey(p.index, k));
        e.moons[k].mesh.visible = !hid;
        near = near || hid;
      }
      e.trail.visible = e.orbit.visible = !near;
      worldTurn(view.sun, e.position, e.body.mesh.quaternion);
      e.body.material.uniforms.uTime.value = time;
      for (let k = 0; k < e.moons.length; k++) {
        moonOffset(p.moons[k], time, tmp);
        e.moons[k].mesh.position.set(e.position.x + tmp.x * scale, e.position.y + tmp.y * scale, e.position.z + tmp.z * scale);
        e.moonRadii[k] = dot(p.moons[k].radius * scale, camera.position.distanceTo(e.moons[k].mesh.position)) * (view.moons === undefined ? others : Math.max(1e-6, view.moons));
        // A moon that drifts past the title's or the introduction's camera never fills the view.
        if (asItIs) e.moonRadii[k] = Math.min(e.moonRadii[k], camera.position.distanceTo(e.moons[k].mesh.position) / NEAREST_MOON);
        e.moons[k].mesh.scale.setScalar(e.moonRadii[k]);
        e.moonPositions[k].copy(e.moons[k].mesh.position);
        worldTurn(view.sun, e.moonPositions[k], e.moons[k].mesh.quaternion);
      }
      if (e.rings) {
        e.rings.position.copy(e.position);
        e.rings.scale.setScalar(e.drawRadius / p.radius);
        const ru = /** @type {THREE.ShaderMaterial} */ (e.rings.material).uniforms;
        ru.uCentre.value.copy(e.position);
        ru.uRadius.value = e.drawRadius;
      }
      // The trail is a few pixels wide whatever the zoom, and never narrower than the world.
      const dist = camera.position.distanceTo(e.position);
      const tm = /** @type {THREE.ShaderMaterial} */ (e.trail.material);
      const head = meanAnomaly(p, time) / (Math.PI * 2);
      tm.uniforms.uHead.value = head - Math.floor(head);
      tm.uniforms.uWidth.value = Math.max(e.drawRadius * 0.7, dist * perPixel * 3.2);
      const held = view.colonies.has(p.index);
      const selected = p.index === view.selected;
      tm.uniforms.uColour.value.copy(p.index === this.system.home ? HOME_TRAIL : held ? EMPIRE_COLOUR : TRAIL);
      // Orbits and trails are a map of the system: close to a world they fade, as they would be lines
      // drawn across its sky.
      const map = asItIs ? 0 : 1 - close;
      tm.uniforms.uOpacity.value = (selected ? 1 : 0.6) * map;
      /** @type {THREE.LineBasicMaterial} */ (e.orbit.material).opacity = (selected ? 0.45 : 0.16) * map;
      if (map <= 0.01) e.trail.visible = e.orbit.visible = false;
    }
    if (this.belt && this.beltPeriod) {
      this.belt.rotation.y = -((time / this.beltPeriod) % 1) * Math.PI * 2;
      // The belt's rubble is far too small to see from a world: it shows only on the system's map.
      /** @type {THREE.PointsMaterial} */ (this.belt.material).opacity = 0.5 * (1 - close);
      this.belt.visible = close < 0.99 && !asItIs;
    }
    for (const c of this.comets ?? []) {
      c.head.visible = c.tail.visible = close < 0.99 && !asItIs;
      planetPosition(/** @type {any} */ (c.comet), time, tmp);
      c.head.position.set(tmp.x, tmp.y, tmp.z);
      const d = c.head.position.length();
      const cd = camera.position.distanceTo(c.head.position);
      c.head.scale.setScalar(Math.max(0.8, cd * perPixel * 7));
      // The tail points away from the star and grows as the comet nears it.
      const len = Math.min(90, 2600 / Math.max(d, 10));
      const p = /** @type {THREE.BufferAttribute} */ (c.tail.geometry.getAttribute("position"));
      p.setXYZ(0, tmp.x, tmp.y, tmp.z);
      p.setXYZ(1, tmp.x * (1 + len / d), tmp.y * (1 + len / d), tmp.z * (1 + len / d));
      p.needsUpdate = true;
    }
    // The star's glow keeps a little size on screen however far the camera is.
    const sd = camera.position.length();
    const r = this.system.star.radius;
    const minGlow = sd * perPixel * 26;
    this.glowInner?.scale.setScalar(Math.max(r * 4.2, minGlow) * glow);
    this.glowOuter?.scale.setScalar(Math.max(r * 14, minGlow * 2.5) * glow);
    this.star?.scale.setScalar(r * Math.max(0.001, starlight));
    // Close to the star its wide glow would grey the whole view: it fades as the camera nears.
    if (this.glowOuter) /** @type {THREE.SpriteMaterial} */ (this.glowOuter.material).opacity = 0.35 * THREE.MathUtils.smoothstep(sd, r * 4, r * 20);
  }

  /**
   * Where a planet is now (after `update`).
   * @param {number} index
   */
  planetPosition(index) {
    return this.planets[index]?.position ?? null;
  }

  /**
   * Where a world (by key) is drawn now (after `update`), or null.
   * @param {number} key
   */
  positionOf(key) {
    const { planet, moon } = splitKey(key);
    const e = this.planets[planet];
    if (!e) return null;
    return moon < 0 ? e.position : (e.moonPositions[moon] ?? null);
  }

  /**
   * How a world's small globe is turned now (after `update`): the turn its own renderer takes, so the two agree.
   * @param {number} key
   */
  turnOf(key) {
    const { planet, moon } = splitKey(key);
    const e = this.planets[planet];
    if (!e) return null;
    const mesh = moon < 0 ? e.body.mesh : e.moons[moon]?.mesh;
    return mesh ? mesh.quaternion : null;
  }

  /**
   * Whether any world or moon other than one stands on the line between two points.
   * @param {THREE.Vector3} from system units
   * @param {THREE.Vector3} to
   * @param {number} [except] a world's key to leave out (the one the line starts or ends on)
   */
  blocks(from, to, except = -1) {
    const d = v.copy(to).sub(from);
    const len = d.length();
    d.divideScalar(len);
    /**
     * @param {THREE.Object3D} mesh
     * @param {number} radius
     */
    const hit = (mesh, radius) => {
      const t = Math.max(0, Math.min(len, w.copy(mesh.position).sub(from).dot(d)));
      return w.copy(from).addScaledVector(d, t).distanceTo(mesh.position) < radius;
    };
    for (const e of this.planets) {
      if (e.planet.index !== except && hit(e.body.mesh, e.drawRadius)) return true;
      for (let k = 0; k < e.moons.length; k++) if (moonKey(e.planet.index, k) !== except && hit(e.moons[k].mesh, e.moonRadii[k])) return true;
    }
    return false;
  }

  /**
   * The body under a screen point: a planet's index, -1 for the star, or null.
   * @param {number} sx css pixels
   * @param {number} sy
   * @param {THREE.PerspectiveCamera} camera
   * @param {number} w
   * @param {number} h
   */
  pick(sx, sy, camera, w, h) {
    if (!this.system) return null;
    let best = null;
    let bestD = Infinity;
    const v = new THREE.Vector3();
    const fov = THREE.MathUtils.degToRad(camera.fov);
    /**
     * @param {THREE.Vector3} at
     * @param {number} radius
     * @param {number} id
     */
    const test = (at, radius, id) => {
      v.copy(at).project(camera);
      if (v.z > 1) return;
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (0.5 - v.y * 0.5) * h;
      const dist = camera.position.distanceTo(at);
      const px = (radius / dist) * (h / (2 * Math.tan(fov / 2)));
      const d = Math.hypot(x - sx, y - sy);
      if (d < Math.max(px, 14) && d - px < bestD) {
        bestD = d - px;
        best = id;
      }
    };
    test(new THREE.Vector3(), this.system.star.radius, -1);
    for (const e of this.planets) {
      test(e.position, e.drawRadius * 1.2, e.planet.index);
      e.moonPositions.forEach((m, k) => test(m, e.moonRadii[k] * 1.4, moonKey(e.planet.index, k)));
    }
    return best;
  }

  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera
   * @param {number} [near] draw only bodies at least this far from the camera
   * @param {number} [far] and nearer than this; the star, orbits and the rest only when it is Infinity
   */
  render(renderer, camera, near = 0, far = Infinity) {
    if (!this.system) return;
    if (near <= 0 && far === Infinity) {
      renderer.render(this.scene, camera);
      return;
    }
    // Draw only the bodies whose centres lie in the range of distances: worlds and moons never overlap, so
    // a body nearer the camera than a world drawn whole lies wholly in front of it. Everything else (the
    // star, orbits, trails, the belt, comets) lies behind, so goes with the farthest range.
    const bodies = new Set();
    for (const e of this.planets) {
      bodies.add(e.body.mesh);
      for (const m of e.moons) bodies.add(m.mesh);
      if (e.rings) bodies.add(e.rings);
    }
    /** @type {THREE.Object3D[]} */
    const hidden = [];
    let any = false;
    for (const o of this.group.children) {
      if (!o.visible) continue;
      const d = camera.position.distanceTo(o.position);
      const inRange = bodies.has(o) ? d >= near && d < far : far === Infinity;
      if (!inRange) {
        o.visible = false;
        hidden.push(o);
      } else any = true;
    }
    if (any) renderer.render(this.scene, camera);
    for (const o of hidden) o.visible = true;
  }
}
