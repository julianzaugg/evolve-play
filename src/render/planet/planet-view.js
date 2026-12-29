// @ts-check
// The spherical planet in three.js: quadtree terrain chunks built by workers, a water sheet, the sky shell,
// a cloud layer and a starfield. Render-side only: it reads the world's fields and never changes them.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { maxRadius } from "../../core/planet.js";
import { CHUNK_QUADS, chunkIndices, heightAcross } from "./chunk-mesh.js";
import { createFlora, sphereToCube } from "../../core/flora.js";
import { createRocks } from "../../core/rocks.js";
import { createSolids } from "../../core/solids.js";
import { ChunkPool } from "./chunk-pool.js";
import { CloudPuffs } from "./cloud-puffs.js";
import { CLEARINGS } from "./flora/flora-shaders.js";
import { FloraView } from "./flora/flora-view.js";
import { GRAIN_SIZE, grainData } from "./ground-noise.js";
import { groundStyle } from "./ground-paint.js";
import { RIVER_MAP_SIZE } from "./river-map.js";
import { Rubble } from "./rubble.js";
import { SPLIT, childKeysOf, coverSet, drawnReach, easeOf, flatten, MAX_LEVEL, nodeKey, selectTree, shadowShows } from "./lod.js";
import {
  HOT_SPOTS,
  REAL_WATER,
  SHELL_VERTEX,
  SKY_FRAGMENT,
  TERRAIN_FRAGMENT,
  TERRAIN_VERTEX,
  WATER_FRAGMENT,
  WATER_VERTEX,
} from "./planet-shaders.js";

/** The ground's grain, computed once and shared by every view. @type {THREE.Data3DTexture | null} */
let grain = null;

function grainTexture() {
  if (grain) return grain;
  grain = new THREE.Data3DTexture(grainData(), GRAIN_SIZE, GRAIN_SIZE, GRAIN_SIZE);
  grain.format = THREE.RGBAFormat;
  grain.wrapS = grain.wrapT = grain.wrapR = THREE.RepeatWrapping;
  grain.magFilter = THREE.LinearFilter;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  // Seen along the ground, as a creature sees it, the grain would otherwise blur away a few steps off.
  grain.anisotropy = 4;
  grain.needsUpdate = true;
  return grain;
}

/** @typedef {import("../../core/planet.js").PlanetParams} PlanetParams */
/** @typedef {import("./chunk-mesh.js").ChunkData} ChunkData */

/**
 * Most chunk meshes kept on the GPU, some 80 KB each; the least recently wanted are dropped first. More than a whole turn
 * on the spot asks for near the ground (about 1800), or looking round throws away and builds the same ground over and over.
 */
const CACHE_LIMIT = 2400;
/** Size of the sun's depth map, in texels a side. */
const SHADOW_SIZE = 2048;

/** Seconds changed ground takes to heave from its old shape to its new one. */
const HEAVE = 0.22;

/** Planet time (which drives the clouds and the ripples on water) that passes in a second at the usual pace. */
export const PLANET_PACE = 3;

const frustum = new THREE.Frustum();
/** What the camera sees, for choosing what to draw from the sun. */
const lit = new THREE.Frustum();
const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const sphere = new THREE.Sphere();
/** A place on the cube: face, u, v. */
const cube = [0, 0, 0];
const ahead = new THREE.Vector3();

/**
 * @typedef {object} ChunkEntry
 * @property {number} level
 * @property {THREE.Mesh} terrain
 * @property {THREE.Mesh | null} water
 * @property {boolean} sea whether its water is sea, which shows from any distance
 * @property {number} used frame it was last wanted
 * @property {[number, number, number]} centre the chunk's centre on the sea-level sphere
 * @property {number} bound radius about the centre holding its vertices at true relief, skirts included
 * @property {number} reach see `ChunkData`, as are the next two
 * @property {number} swell
 * @property {number} tall
 * @property {THREE.Sphere} sphere about its centre, holding all of it as it is drawn now
 * @property {number} low lowest terrain height, world units above sea level
 * @property {number} high highest terrain height
 * @property {import("./flora/chunk-flora.js").ChunkFlora | null} flora the plants that stand on it
 * @property {boolean} stale whether its ground has been changed since it was built: drawn until built again
 * @property {Easing | null} easing its ground on the way from the shape it had to the one it has
 */

/** A chunk's old and new shape. @typedef {{ t: number, height: Float32Array, normal: Float32Array, toHeight: Float32Array, toNormal: Float32Array, toPosition: Float32Array }} Easing */

/** A change to the ground: chunks built before `revision` that lie within reach of it are out of date. @typedef {{ revision: number, dir: ArrayLike<number>, reach: number }} Change */

/**
 * The same world's changed ground, being built out of sight (see `renew`).
 * @typedef {object} Staged
 * @property {PlanetParams} params
 * @property {import("../../core/planet.js").Surface} surface
 * @property {import("../../core/flora.js").Flora} flora
 * @property {Map<number, ChunkEntry>} chunks
 * @property {(THREE.DataTexture | undefined)[]} rivers
 * @property {() => void} done called when it takes the old ground's place
 */

export class PlanetView {
  /**
   * @param {{ seed: string, params: PlanetParams, surface: import("../../core/planet.js").Surface, workers?: number }} options
   *   `surface` the body's ground, whose world places the clouds and whose rivers the workers share;
   *   `workers` how many chunk workers (default: most cores)
   */
  constructor({ seed, params, surface, workers }) {
    /**
     * How much of the toy-globe look the world takes on from orbit, 0..1: 0 draws its hills, air and clouds at
     * their true heights, so it looks as large as it is (the title screen and the introduction).
     */
    this.toy = 1;
    /** Whether it is drawn with nothing growing on it and no clouds over it (the introduction). */
    this.plain = false;
    this.seed = seed;
    this.surface = surface;
    this.world = surface.world;
    this.params = params;
    this.scene = new THREE.Scene();
    this.background = new THREE.Scene();
    this.backgroundCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.frame = 0;
    this.freeze = false;
    /** @type {Staged | null} */
    this.staged = null;
    /** How many times taller relief is drawn now (see `stylise`). */
    this.relief = 1;
    /** Height of the picture in pixels, as last drawn. */
    this.viewHeight = 900;
    /** @type {Map<number, ChunkEntry>} */
    this.chunks = new Map();
    /** @type {number[]} */
    this.drawn = [];
    this.terrainIndex = chunkIndices(CHUNK_QUADS, true);
    /** The `run` attribute of a chunk with no river or lake: still, and sea. */
    this.seaRun = new Float32Array((CHUNK_QUADS + 1) ** 2 * 4);

    this.uniforms = {
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uCam: { value: new THREE.Vector3() },
      uAtmo: { value: new THREE.Vector3() },
      uR: { value: 0 },
      uRa: { value: 0 },
      uRc: { value: 0 },
      uHaze: { value: 0 },
      uTime: { value: 0 },
      uCloudTime: { value: 0 },
      uWindClock: { value: 0 },
      uWindy: { value: 1 },
      uGusts: { value: new THREE.Vector3(100, 37, 1300) },
      uCloudCover: { value: 0.5 },
      uCloudColour: { value: new THREE.Vector3(1, 1, 1) },
      uSkyDensity: { value: 0 },
      uScale: { value: 0 },
      uLevelTint: { value: 0 },
      uZoom: { value: 0 },
      uToy: { value: 1 },
      uShadowMap: { value: /** @type {THREE.Texture | null} */ (null) },
      uShadowMatrix: { value: new THREE.Matrix4() },
      uShadowOn: { value: 0 },
      uShadowTexel: { value: 1 / SHADOW_SIZE },
      uShadowWorld: { value: 1 },
      uShadowDepth: { value: 1 },
      uRelief: { value: 1 },
      uEase: { value: new THREE.Vector2(...easeOf(SPLIT)) },
      uDaySky: { value: 0 },
      uShallow: { value: new THREE.Vector3() },
      uDeep: { value: new THREE.Vector3() },
      // The ground's textures (ground-shaders.js): how much of each, their colours and the way the wind lays sand.
      uGrain: { value: grainTexture() },
      uGroundA: { value: new THREE.Vector4() },
      uGroundB: { value: new THREE.Vector4() },
      uTintA: { value: new THREE.Vector3(1, 1, 1) },
      uTintB: { value: new THREE.Vector3(1, 1, 1) },
      uFleck: { value: new THREE.Vector3() },
      uVein: { value: new THREE.Vector3() },
      uWind: { value: new THREE.Vector3(1, 0, 0) },
      uArcs: { value: 0 },
      uMolten: { value: 0 },
      uFrozen: { value: 0 },
      uLevel: { value: 0 },
      uRivers: { value: /** @type {THREE.CubeTexture | null} */ (null) },
      uRiversOn: { value: 0 },
      uPixel: { value: 0.001 },
      /** How far plants stay whole near the camera, 0..1: up when what it follows is hidden in one. */
      uNook: { value: 0 },
      /** Snow that lies for a season on ground and plants, 0..1. */
      uSnowed: { value: 0 },
      /** How dried out ground and plants are for a season, 0..1, and how far rivers and lakes have fallen, world units. */
      uParched: { value: 0 },
      /** How sunny a meadow what is green looks, 0..1: lighter and warmer, with more light in the shade, for a stage that is looked down on. */
      uMeadow: { value: 0 },
      uEbb: { value: 0 },
      /** Ground kept clear of small plants: see `clear`. */
      uCleared: { value: Array.from({ length: CLEARINGS }, () => new THREE.Vector4(0, 1, 0, 0)) },
      uClearings: { value: 0 },
      /** Ground trodden bare: see `wear`. */
      uWorn: { value: /** @type {THREE.Texture | null} */ (null) },
      uWornOn: { value: 0 },
      uWornAt: { value: new THREE.Vector3(0, 1, 0) },
      uWornEast: { value: new THREE.Vector3() },
      uWornNorth: { value: new THREE.Vector3() },
      uWornLies: { value: new THREE.Vector4(0, 0, 1, 1) },
      /** Grassland: see turf-view.js. */
      uTurf: { value: /** @type {THREE.Texture | null} */ (null) },
      uTurfOn: { value: 0 },
      uTurfAt: { value: new THREE.Vector3(0, 1, 0) },
      uTurfEast: { value: new THREE.Vector3() },
      uTurfNorth: { value: new THREE.Vector3() },
      uTurfColour: { value: new THREE.Vector3() },
      uTurfDry: { value: new THREE.Vector3() },
      uTurfRim: { value: 0.5 },
      /** Ground that glows with heat: where (a unit direction) and how far across, world units; and how hot, 0..1. */
      uHot: { value: Array.from({ length: HOT_SPOTS }, () => new THREE.Vector4(0, 1, 0, 1)) },
      uHeat: { value: new Float32Array(HOT_SPOTS) },
      /** A broken world: its breach's middle and radius, its depth once it is open, and how far it has cracked. */
      uBreach: { value: new THREE.Vector4(0, 1, 0, 1) },
      uBreachDeep: { value: 0 },
      uBroken: { value: 0 },
    };
    const u = this.uniforms;
    this.terrainMaterial = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: TERRAIN_VERTEX,
      fragmentShader: TERRAIN_FRAGMENT,
    });
    // The sun's view of the terrain, for cast shadows: depth only, drawn with the terrain's own lift.
    /** Where the view is drawn, null for the screen: see `Fog` in render/tribal/fog.js. @type {THREE.WebGLRenderTarget | null} */
    this.target = null;
    this.shadowTarget = new THREE.WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, {
      depthTexture: new THREE.DepthTexture(SHADOW_SIZE, SHADOW_SIZE, THREE.UnsignedIntType),
    });
    // Read as shadow comparisons, blended between texels by the hardware.
    const depth = /** @type {THREE.DepthTexture} */ (this.shadowTarget.depthTexture);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.magFilter = depth.minFilter = THREE.LinearFilter;
    this.uniforms.uShadowMap.value = depth;
    this.shadowCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    this.depthMaterial = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: TERRAIN_VERTEX,
      fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    });
    this.shadows = true;
    /** The shadows are drawn once in so many frames: a stage that walks slowly over still ground needs them less often. */
    this.shadowEvery = 1;
    this.shadowTurn = 0;
    /** How finely the ground is cut up (SPLIT in lod.js): see `coarsen`. */
    this.split = SPLIT;
    /** Terrain chunks drawn from the sun in the last frame. */
    this.shadowCalls = 0;
    this.waterMaterial = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    this.terrainGroup = new THREE.Group();
    this.waterGroup = new THREE.Group();
    this.waterGroup.renderOrder = 1;
    this.scene.add(this.terrainGroup, this.waterGroup);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1, 128, 64),
      new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: SHELL_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.sky.renderOrder = 2;
    this.clouds = new CloudPuffs(/** @type {any} */ (u));
    this.plants = new FloraView(/** @type {any} */ (u));
    /** Things on and over the ground that others draw (a ship, cities, herds): they cast no shadow. */
    this.guests = new THREE.Group();
    this.scene.add(this.sky, this.clouds.mesh, this.plants.group, this.guests);

    /** Pieces of a broken world. */
    this.rubble = new Rubble(u.uSun);
    /** Keeps a changed ground out of sight though it is ready, until whoever set this lets it go. */
    this.hold = false;

    this.buildStars();
    this.pool = new ChunkPool((chunk, key, revision) => this.receive(chunk, key, revision), workers);
    /** The latest changes to the ground, for chunks still on their way that were built without them. @type {Change[]} */
    this.changes = [];
    /** When the painted rivers of changed ground are to be drawn again, and on which faces. */
    this.repaint = { at: Infinity, faces: /** @type {Set<number>} */ (new Set()) };
    /** The body's plants: which species there are, and where each one stands. */
    this.flora = createFlora(surface);
    /** The chunks on show when plants were last gathered. @type {string} */
    this.lastShown = "";
    /** The renderer whose shadow map is made. @type {THREE.WebGLRenderer | null} */
    this.prepared = null;
    /** @type {(THREE.DataTexture | undefined)[]} */
    this.riverFaces = [];
    this.pool.onRivers = (face, data) => this.receiveRivers(face, data);
    this.start();
  }

  /**
   * A face of the river map arrived; once all six have, the terrain can paint its rivers.
   * @param {number} face
   * @param {Uint8Array} data
   */
  receiveRivers(face, data) {
    const image = new THREE.DataTexture(data, RIVER_MAP_SIZE, RIVER_MAP_SIZE, THREE.RGFormat);
    image.needsUpdate = true;
    if (this.staged) this.staged.rivers[face] = image;
    else {
      this.riverFaces[face] = image;
      this.paintRivers();
    }
  }

  /**
   * Keep small plants off some of the ground, where people live and work; trees stay. The first `CLEARINGS` count.
   * @param {readonly { dir: ArrayLike<number>, radius: number }[]} places unit directions, and world units
   */
  clear(places) {
    const { uCleared, uClearings } = this.uniforms;
    uClearings.value = Math.min(places.length, CLEARINGS);
    for (let k = 0; k < uClearings.value; k++) uCleared.value[k].set(places[k].dir[0], places[k].dir[1], places[k].dir[2], places[k].radius);
  }

  /**
   * Lay a map of ground trodden bare over the land about a place, or take it away.
   * @param {THREE.Texture | null} map how bare, 0..1, in its red, how much of it is dark tilled earth in its green, and streets in the other two (`place/paving.js`)
   * @param {THREE.Vector3} [at] unit direction of its middle
   * @param {THREE.Vector3} [east] which way its u runs, as long as the planet's radius over the map's width
   * @param {THREE.Vector3} [north] and its v
   * @param {{ x: number, y: number, across: number, size: number }} [lies] where the map's middle is on its chart and how wide it is, metres, and how tall people stand: so that paving lies still when the map moves on
   */
  wear(map, at, east, north, lies) {
    const { uWorn, uWornOn, uWornAt, uWornEast, uWornNorth, uWornLies } = this.uniforms;
    if (lies) uWornLies.value.set(lies.x, lies.y, lies.across, lies.size);
    uWorn.value = map;
    uWornOn.value = map ? 1 : 0;
    if (at) uWornAt.value.copy(at);
    if (east) uWornEast.value.copy(east);
    if (north) uWornNorth.value.copy(north);
  }

  /**
   * How high the ground stands as it is drawn close by, where the finest piece there is built; NaN where it is not. What
   * is worked out from the fields (`Surface.standRadius`) can lie some centimetres off it, which shows under small feet.
   * @param {number} x unit direction @param {number} y @param {number} z
   */
  drawnHeight(x, y, z) {
    sphereToCube(x, y, z, cube);
    const n = 2 ** MAX_LEVEL;
    const a = Math.max(0, Math.min(n - 1, Math.floor(((cube[1] + 1) / 2) * n)));
    const b = Math.max(0, Math.min(n - 1, Math.floor(((cube[2] + 1) / 2) * n)));
    const e = this.chunks.get(nodeKey(cube[0], MAX_LEVEL, a, b));
    if (!e) return NaN;
    const h = /** @type {Float32Array} */ (e.terrain.geometry.attributes.height.array);
    return heightAcross(h, CHUNK_QUADS + 1, 0, CHUNK_QUADS, ((cube[1] + 1) / 2) * n - a, ((cube[2] + 1) / 2) * n - b);
  }

  /** Put the river map up once all six faces are here. */
  paintRivers() {
    if (this.riverFaces.filter(Boolean).length < 6) return;
    this.uniforms.uRivers.value?.dispose();
    const map = new THREE.CubeTexture(/** @type {any} */ (this.riverFaces));
    map.format = THREE.RGFormat;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    this.uniforms.uRivers.value = map;
    this.uniforms.uRiversOn.value = 1;
  }

  /** Let the last body's river map go. */
  dropRivers() {
    this.uniforms.uRivers.value?.dispose();
    this.uniforms.uRivers.value = null;
    this.uniforms.uRiversOn.value = 0;
    this.riverFaces = new Array(6);
  }

  /** Stars and the sun's disc, drawn first with a camera that only rotates. */
  buildStars() {
    const rng = new Rng("evolve-stars").fork("sky");
    const n = 2600;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const y = rng.range(-1, 1);
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 50, y * 50, Math.sin(a) * r * 50], k * 3);
      const b = Math.pow(rng.next(), 3) * 0.9 + 0.1;
      const warm = rng.next();
      col.set([b * (0.85 + warm * 0.15), b * 0.9, b * (1 - warm * 0.15)], k * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true }));
    this.background.add(this.stars);
    const sunTex = new THREE.CanvasTexture(sunSprite());
    this.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sunSprite.scale.setScalar(9);
    this.background.add(this.sunSprite);
  }

  /** What cannot be walked through on this ground, made when first asked for. */
  get solids() {
    if (this.solidsFor !== this.flora) {
      this.solidsFor = this.flora;
      this.solid = createSolids(this.flora, createRocks(this.surface));
    }
    return /** @type {import("../../core/solids.js").Solids} */ (this.solid);
  }

  /** Cut the ground up less finely, for a stage that spends its frames on other things: how many of its own widths off a piece is split, 4 as a rule. @param {number} split */
  coarsen(split) {
    this.split = split;
    this.uniforms.uEase.value.set(...easeOf(split));
  }

  /** (Re)start the world: clear every chunk and lay out the clouds. */
  start() {
    this.dropStaged();
    this.changes = [];
    this.repaint.at = Infinity;
    this.repaint.faces.clear();
    for (const key of [...this.chunks.keys()]) this.evict(key);
    this.drawn = [];
    this.tint(this.params);
    this.buildClouds();
    this.stylise(this.params.radius * 3);
    this.dropRivers();
    this.grow();
  }

  /** The clouds' places, from the world's own damp. */
  buildClouds() {
    this.clouds.build(this.world, this.params, this.seed);
    this.cloudsFor = this.params.wetness;
  }

  /** Hand the body's ground and plants to the workers. @param {import("../../core/flora.js").PlantSpecies[]} [species] */
  grow(species) {
    if (this.flora.surface !== this.surface) this.flora = createFlora(this.surface, { species });
    this.plants.reset(this.flora);
    this.pool.init(this.seed, this.params, this.flora);
    if (this.surface.waters?.next.length) this.pool.requestRivers(RIVER_MAP_SIZE);
  }

  /**
   * The body's sky, clouds and the colours of its seas, which can change from frame to frame.
   * @param {PlanetParams} p the same body: its size and relief stay
   */
  tint(p) {
    this.params = p;
    const u = this.uniforms;
    u.uR.value = p.radius;
    u.uSkyDensity.value = p.skyDensity;
    u.uCloudCover.value = p.cloudCover;
    u.uWindy.value = p.atmosphereHeight > 0 ? p.wind : 0;
    // Whole waves round the globe, so gusts have no seam: fronts about 165 world units apart at home's equator,
    // weather 440, ripples 12.
    u.uGusts.value.set(...[26, 70, 2].map((r) => Math.max(2, Math.round(p.radius / r))));
    u.uCloudColour.value.set(...(p.cloudColour ?? [1, 1, 1]));
    u.uAtmo.value.set(...p.atmosphereColour);
    const linear = (/** @type {number} */ c) => Math.pow(c / 255, 2.2);
    u.uShallow.value.set(...p.look.shallow.map(linear));
    u.uDeep.value.set(...p.look.deep.map(linear));
    const g = groundStyle(this.world.seed, p);
    u.uGroundA.value.set(g.cracks, g.ripples, g.pebbles, g.strata);
    u.uGroundB.value.set(g.craters, g.veins, g.plates, g.flecks);
    u.uTintA.value.set(...g.tintA);
    u.uTintB.value.set(...g.tintB);
    u.uFleck.value.set(...g.fleck.map(linear));
    u.uVein.value.set(...g.vein.map(linear));
    u.uWind.value.set(...g.wind);
    u.uArcs.value = g.arcs ? 1 : 0;
    u.uMolten.value = g.molten ? 1 : 0;
    u.uFrozen.value = g.frozen ? 1 : 0;
    const b = p.breach;
    if (b) u.uBreach.value.set(b.dir[0], b.dir[1], b.dir[2], b.radius);
    u.uBreachDeep.value = b?.depth ?? 0;
    u.uBroken.value = b ? 1 : 0;
    this.rubble.set(this.scene, this.seed, p);
    // A body without air has no sky, haze or clouds.
    this.sky.visible = p.atmosphereHeight > 0 && p.skyDensity > 0;
    this.clouds.mesh.visible = p.atmosphereHeight > 0 && p.cloudCover > 0;
  }

  /**
   * The same world with its ground changed (its seas risen, its climate moved). The new ground is built out of
   * sight while the old one stays, and takes its place in one frame once all that is in view is ready, so
   * neither land nor plants ever blink. Plants stand where the seed puts them, so with the same species those
   * the change leaves alone do not stir.
   * @param {PlanetParams} params
   * @param {import("../../core/planet.js").Surface} surface
   * @param {import("../../core/flora.js").PlantSpecies[]} species its plants, already evolved
   * @param {() => void} done called as it takes the old ground's place: heights are the new ones from then on
   */
  renew(params, surface, species, done) {
    this.dropStaged();
    const flora = createFlora(surface, { species });
    this.staged = { params, surface, flora, chunks: new Map(), rivers: new Array(6), done };
    this.pool.init(this.seed, params, flora);
    if (surface.waters?.next.length) this.pool.requestRivers(RIVER_MAP_SIZE);
  }

  /**
   * The ground has been changed at some places (`surface.marks` holds how). What is drawn there stays until its new
   * shape is built, and then eases into it, so the ground heaves and never blinks.
   * @param {readonly { dir: ArrayLike<number>, reach: number }[]} places
   */
  sculpt(places) {
    if (!places.length) return;
    const revision = this.pool.mark((this.staged?.surface ?? this.surface).marks);
    for (const { dir, reach } of places) {
      this.changes.push({ revision, dir, reach });
      sphereToCube(dir[0], dir[1], dir[2], cube);
      // (The river map's faces come in the cube-sphere's own order.)
      this.repaint.faces.add(cube[0]);
      for (const of of [this.chunks, this.staged?.chunks]) for (const e of of?.values() ?? []) e.stale ||= this.touches(e, dir, reach);
    }
    this.repaint.at = performance.now() + 900;
    if (this.changes.length > 80) this.changes.splice(0, this.changes.length - 80);
  }

  /** Whether a change reaches a chunk. @param {{ centre: [number, number, number], bound: number }} e @param {ArrayLike<number>} dir @param {number} reach */
  touches(e, dir, reach) {
    const R = this.params.radius;
    const off = Math.hypot(e.centre[0] - dir[0] * R, e.centre[1] - dir[1] * R, e.centre[2] - dir[2] * R);
    return off < e.bound + reach + this.params.oceanDepth;
  }

  /** Move changed chunks towards their new shape. @param {number} dt seconds */
  ease(dt) {
    for (const e of this.chunks.values()) {
      const m = e.easing;
      if (!m) continue;
      m.t = Math.min(1, m.t + dt / HEAVE);
      const k = m.t * (2 - m.t);
      const { position, height, normal } = e.terrain.geometry.attributes;
      const at = /** @type {Float32Array} */ (position.array);
      const h = /** @type {Float32Array} */ (height.array);
      const n = /** @type {Float32Array} */ (normal.array);
      for (let v = 0; v < h.length; v++) {
        h[v] = m.height[v] + (m.toHeight[v] - m.height[v]) * k;
        const o = v * 3;
        const x = m.toPosition[o] + e.centre[0];
        const y = m.toPosition[o + 1] + e.centre[1];
        const z = m.toPosition[o + 2] + e.centre[2];
        const f = (h[v] - m.toHeight[v]) / Math.sqrt(x * x + y * y + z * z);
        at[o] = m.toPosition[o] + x * f;
        at[o + 1] = m.toPosition[o + 1] + y * f;
        at[o + 2] = m.toPosition[o + 2] + z * f;
        for (let c = o; c < o + 3; c++) n[c] = m.normal[c] + (m.toNormal[c] - m.normal[c]) * k;
      }
      position.needsUpdate = height.needsUpdate = normal.needsUpdate = true;
      if (m.t >= 1) e.easing = null;
    }
  }

  /** The staged ground takes the old one's place. */
  swap() {
    const next = this.staged;
    if (!next) return;
    this.staged = null;
    for (const key of [...this.chunks.keys()]) this.evict(key);
    this.chunks = next.chunks;
    this.surface = next.surface;
    this.world = next.surface.world;
    const kept = this.flora.species === next.flora.species && this.plants.look?.plantHue === next.params.look.plantHue;
    this.flora = next.flora;
    // The same plants in the same colours keep the meshes they have.
    if (kept) this.plants.look = next.params.look;
    else this.plants.reset(this.flora);
    this.plants.invalidate();
    if (Math.abs(next.params.wetness - (this.cloudsFor ?? 0)) > 0.12) this.buildClouds();
    this.riverFaces = next.rivers;
    if (next.surface.waters?.next.length) this.paintRivers();
    else this.dropRivers();
    this.lastShown = "";
    next.done();
  }

  /** Forget a ground still being built. */
  dropStaged() {
    if (!this.staged) return;
    for (const e of this.staged.chunks.values()) this.scrap(e);
    this.staged = null;
  }

  /**
   * Spore's zoom styling, set from the camera's altitude: from orbit the relief stands taller, the sky
   * swells into a glowing shell, clouds float higher and colours turn bold; near the ground heights are
   * true and the haze thickens, hiding the far side of a small world.
   * @param {number} altitude
   */
  stylise(altitude) {
    const p = this.params;
    const u = this.uniforms;
    const t = Math.max(0, Math.min(1, (Math.log(Math.max(altitude, 1)) - Math.log(60)) / (Math.log(4000) - Math.log(60))));
    const zoom = t * t * (3 - 2 * t);
    const toy = zoom * this.toy;
    const relief = 1 + (p.zoomRelief - 1) * toy;
    this.zoom = zoom;
    this.relief = relief;
    u.uZoom.value = zoom;
    u.uToy.value = this.toy;
    u.uRelief.value = relief;
    const air = p.atmosphereHeight * (1 + 0.9 * toy);
    u.uRa.value = p.radius + air;
    // Thin enough at the shell's top that its edge never shows as a ring.
    u.uScale.value = air / 5.5;
    // Clouds ride above the tallest drawn peaks.
    const above = Math.max(p.cloudHeight, p.relief * relief * 0.55 + p.cloudHeight * 0.6);
    u.uRc.value = p.radius + above * (0.35 + 0.65 * this.toy);
    u.uHaze.value = p.hazeDensity * (2.4 - 1.4 * zoom);
    this.sky.scale.setScalar(Math.max(u.uRa.value, p.radius + 1));
  }

  /**
   * @param {string} seed
   * @param {PlanetParams} params
   * @param {import("../../core/planet.js").Surface} surface that body's ground
   */
  reset(seed, params, surface) {
    this.seed = seed;
    this.params = params;
    this.surface = surface;
    this.world = surface.world;
    this.start();
  }

  /**
   * A chunk arrived from a worker: make its meshes.
   * @param {ChunkData} c
   * @param {number} key
   * @param {number} [revision] which changes to the ground it was built with
   */
  receive(c, key, revision = this.pool.revision) {
    const into = this.staged ? this.staged.chunks : this.chunks;
    const old = into.get(key);
    if (old && !old.stale) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(c.position, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(c.normal, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(c.colour, 3, true));
    const matter = new THREE.InterleavedBuffer(c.matter, 8);
    geo.setAttribute("matter", new THREE.InterleavedBufferAttribute(matter, 4, 0, true));
    geo.setAttribute("matter2", new THREE.InterleavedBufferAttribute(matter, 4, 4, true));
    geo.setAttribute("height", new THREE.BufferAttribute(c.height, 1));
    geo.setAttribute("morph", new THREE.BufferAttribute(c.morph, 2));
    geo.setAttribute("farShade", new THREE.BufferAttribute(c.farShade, 4));
    geo.setAttribute("cavity", new THREE.BufferAttribute(c.cavity, 1));
    geo.setIndex(new THREE.BufferAttribute(this.terrainIndex, 1));
    // Sized for the relief of the moment whenever it is shown (see `update`).
    const around = new THREE.Sphere(new THREE.Vector3(), c.reach);
    geo.boundingSphere = around;
    const terrain = new THREE.Mesh(geo, this.terrainMaterial);
    placeChunk(terrain, c.centre);
    terrain.visible = false;
    const level = c.level;
    terrain.onBeforeRender = () => {
      if (this.uniforms.uLevelTint.value > 0.5) {
        this.uniforms.uLevel.value = level;
        this.terrainMaterial.uniformsNeedUpdate = true;
      }
    };
    this.terrainGroup.add(terrain);
    /** @type {THREE.Mesh | null} */
    let water = null;
    if (c.waterPosition && c.waterDepth) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute("position", new THREE.BufferAttribute(c.waterPosition, 3));
      wg.setAttribute("depth", new THREE.BufferAttribute(c.waterDepth, 1));
      wg.setAttribute("level", new THREE.BufferAttribute(/** @type {Float32Array} */ (c.waterLevel), 1));
      // Without it (a chunk of sea alone) the attribute reads as zeros and a fourth of 1, so say it is sea.
      wg.setAttribute("run", new THREE.BufferAttribute(c.waterRun ?? this.seaRun, 4));
      wg.setAttribute("edge", new THREE.BufferAttribute(/** @type {Float32Array} */ (c.waterEdge), 2));
      wg.setIndex(new THREE.BufferAttribute(/** @type {Uint16Array} */ (c.waterIndex), 1));
      wg.boundingSphere = around;
      water = new THREE.Mesh(wg, this.waterMaterial);
      placeChunk(water, c.centre);
      water.visible = false;
      this.waterGroup.add(water);
    }
    const stale = this.changes.some((m) => m.revision > revision && this.touches(c, m.dir, m.reach));
    /** @type {Easing | null} */
    let easing = null;
    if (old) {
      const was = old.terrain.geometry.attributes;
      const from = /** @type {Float32Array} */ (was.height.array);
      if (old.terrain.visible && from.some((h, v) => Math.abs(h - c.height[v]) > 0.03)) {
        easing = { t: 0, height: from, normal: /** @type {Float32Array} */ (was.normal.array), toHeight: c.height.slice(), toNormal: c.normal.slice(), toPosition: c.position.slice() };
      }
      this.scrap(old);
      this.plants.invalidate();
    }
    into.set(key, { stale, easing, level, terrain, water, sea: c.sea, used: this.frame, centre: c.centre, bound: c.bound, reach: c.reach, swell: c.swell, tall: c.tall, sphere: around, low: c.minHeight, high: c.maxHeight, flora: c.flora });
  }

  /** @param {number} key */
  evict(key) {
    const e = this.chunks.get(key);
    if (!e) return;
    this.scrap(e);
    this.chunks.delete(key);
  }

  /** Free a chunk's meshes. @param {ChunkEntry} e */
  scrap(e) {
    this.terrainGroup.remove(e.terrain);
    e.terrain.geometry.dispose();
    if (e.water) {
      this.waterGroup.remove(e.water);
      e.water.geometry.dispose();
    }
  }

  /**
   * Choose and request chunks for the camera, show the ready ones, and update the shared uniforms.
   * @param {THREE.PerspectiveCamera} camera
   * @param {THREE.Vector3} sun unit vector towards the sun
   * @param {number} time seconds of planet time (drives clouds and ripples)
   * @param {number} altitude camera height above the ground, for the zoom styling
   */
  update(camera, sun, time, altitude) {
    this.stylise(altitude);
    this.frame++;
    const u = this.uniforms;
    u.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, this.viewHeight);
    u.uSun.value.copy(sun);
    u.uCam.value.copy(camera.position);
    u.uTime.value = time;
    // The wind carries clouds round the globe at a pace that reads from orbit, a degree a second; near the
    // ground that is tens of creature lengths a second, so their clock slows with the camera's height.
    const since = this.lastTime === undefined ? 0 : Math.max(0, time - this.lastTime);
    const clock = performance.now();
    const passed = Math.min(0.1, (clock - (this.lastClock ?? clock)) / 1000);
    this.ease(passed);
    this.rubble.update(passed);
    this.lastClock = clock;
    if (clock > this.repaint.at && !this.staged) {
      if (this.surface.waters?.next.length) this.pool.requestRivers(RIVER_MAP_SIZE, [...this.repaint.faces]);
      this.repaint.at = Infinity;
      this.repaint.faces.clear();
    }
    this.lastTime = time;
    u.uWindClock.value += since / PLANET_PACE;
    this.cloudTime = (this.cloudTime ?? time) + since * cloudPace(altitude);
    u.uCloudTime.value = this.cloudTime;
    this.backgroundCamera.quaternion.copy(camera.quaternion);
    this.backgroundCamera.fov = camera.fov;
    this.backgroundCamera.aspect = camera.aspect;
    if (camera.view?.enabled) {
      const v = camera.view;
      this.backgroundCamera.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height);
    } else this.backgroundCamera.clearViewOffset();
    this.backgroundCamera.updateProjectionMatrix();
    this.clouds.update(camera, this.cloudTime, u.uCloudCover.value);
    this.sunSprite.position.copy(sun).multiplyScalar(50);

    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Cull at the camera itself, not the near plane, which is set from what is drawn: culling there could
    // keep a close chunk from ever being drawn and pulling the near plane in.
    camera.getWorldDirection(ahead);
    frustum.planes[5].setFromNormalAndCoplanarPoint(ahead, camera.position);
    if (!this.freeze) {
      const c = camera.position;
      const visible = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ r) =>
        frustum.intersectsSphere(sphere.set(v3.set(x, y, z), r));
      const roots = selectTree(this.params, c.x, c.y, c.z, { visible, relief: this.relief, split: this.split });
      const nodes = flatten(roots);
      // A changed ground comes up once every piece the view asks for is there.
      if (this.staged && !this.hold && nodes.every((n) => /** @type {Staged} */ (this.staged).chunks.has(n.key))) this.swap();
      for (const n of nodes) {
        const e = this.chunks.get(n.key);
        if (e) e.used = this.frame;
      }
      const ready = (/** @type {number} */ k) => this.chunks.has(k);
      this.drawn = coverSet(roots, ready, childKeysOf);
      for (const k of this.drawn) {
        const e = this.chunks.get(k);
        if (e) e.used = this.frame;
      }
      // Coarse and near first: priority is distance over node size, which also puts parents first.
      // Ground that has changed under the player's eyes goes before all else.
      const have = this.staged?.chunks ?? this.chunks;
      const now = new Set(this.changes.length ? this.drawn : []);
      const rank = (/** @type {import("./lod.js").LodNode} */ n) => n.priority - (now.has(n.key) && have.has(n.key) ? 1e6 : 0);
      const wanted = nodes.filter((n) => have.get(n.key)?.stale ?? true).sort((a, b) => rank(a) - rank(b));
      this.pool.request(wanted.slice(0, 64));
      this.wantedLeaves = nodes.filter((n) => !n.children).length;
    }

    const show = new Set(this.drawn);
    const shown = `${this.drawn.length}/${this.drawn.reduce((a, k) => (a + k) % 1e12, 0)}`;
    if (shown !== this.lastShown) this.plants.invalidate();
    this.lastShown = shown;
    this.plants.update(this.entriesOf(this.drawn), camera.position, this.relief, { frustum, ahead, altitude });
    let deepest = 0;
    for (const [k, e] of this.chunks) {
      const on = show.has(k);
      e.terrain.visible = on;
      if (on) e.sphere.radius = drawnReach(e, this.relief);
      // A river's own surface fades out for the painted one: past that there is nothing to draw.
      const at = camera.position;
      if (e.water) e.water.visible = on && (e.sea || Math.hypot(at.x - e.centre[0], at.y - e.centre[1], at.z - e.centre[2]) - e.bound - Math.max(0, e.high) * this.relief < REAL_WATER);
      if (on && e.level > deepest) deepest = e.level;
    }
    this.deepest = deepest;

    if (this.chunks.size > CACHE_LIMIT) {
      const stale = [...this.chunks].filter(([, e]) => e.used < this.frame).sort((a, b) => a[1].used - b[1].used);
      for (let k = 0; k < stale.length && this.chunks.size > CACHE_LIMIT; k++) this.evict(stale[k][0]);
    }
  }

  /** @param {number[]} keys */
  *entriesOf(keys) {
    for (const k of keys) {
      const e = this.chunks.get(k);
      if (e) yield e;
    }
  }

  /**
   * Near and far planes that suit the camera, so depth stays precise from orbit to the ground. The near
   * plane sits at half the distance to the nearest thing drawn: the drawn chunks' ground and the clouds.
   * Set from the tallest peak anywhere on the globe, it fell to a few hundredths of a unit whenever the
   * camera was below that height, and the shallow sea floor then fought the water's surface for depth.
   * @param {THREE.PerspectiveCamera} camera
   * @param {number} altitude above the ground under the camera
   */
  fitClipPlanes(camera, altitude) {
    const p = this.params;
    const camR = camera.position.length();
    const ra = this.uniforms.uRa.value;
    const below = Math.sqrt(Math.max(0, camR * camR - p.radius * p.radius));
    const top = maxRadius(p, this.relief ?? 1);
    const far = below + Math.sqrt(Math.max(ra, top) ** 2 - p.radius * p.radius) + p.relief;
    const gap = Math.min(this.groundGap(camera.position), this.cloudGap(camR));
    camera.near = Math.max(0.03, Math.min(altitude, gap) * 0.5);
    camera.far = Math.max(far, camera.near * 10);
    camera.updateProjectionMatrix();
  }

  /**
   * A lower bound on the distance from a point to the drawn terrain and water: for each drawn chunk, the
   * larger of how far the point is above the chunk's highest ground and how far outside its bounding
   * sphere, both with the relief drawn as tall as it is now. Before any chunk is drawn, the tallest peak.
   * @param {THREE.Vector3} at
   */
  groundGap(at) {
    const p = this.params;
    const relief = this.relief ?? 1;
    const atR = at.length();
    let gap = Infinity;
    for (const k of this.drawn) {
      const e = this.chunks.get(k);
      if (!e) continue;
      // Water lies at sea level, so it counts as ground at height 0.
      const radial = atR - (p.radius + Math.max(0, e.high) * relief);
      const reach = e.bound + Math.max(Math.abs(e.high), Math.abs(e.low)) * relief;
      const away = Math.hypot(at.x - e.centre[0], at.y - e.centre[1], at.z - e.centre[2]) - reach;
      gap = Math.min(gap, Math.max(radial, away));
    }
    return gap === Infinity ? atR - maxRadius(p, relief) : gap;
  }

  /**
   * A lower bound on the distance from the camera to a cloud puff that can show: its distance from the
   * puffs' layer, but never less than the size within which a puff has faded out round the camera.
   * @param {number} camR the camera's distance from the centre
   */
  cloudGap(camR) {
    if (!this.clouds.mesh.visible || !this.clouds.field) return Infinity;
    const u = this.uniforms;
    const grow = 1 + 0.55 * u.uZoom.value;
    const { lowest, highest, smallest } = this.clouds.extent;
    const low = u.uRc.value + lowest * grow;
    const high = u.uRc.value + highest * grow;
    const shell = camR < low ? low - camR : camR > high ? camR - high : 0;
    return Math.max(shell, smallest * grow * 1.2);
  }

  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera
   * @param {{ layered?: boolean }} [options] `layered` draws over what is already there (the galaxy and
   *   the star system behind the planet) instead of clearing to this view's own stars and sun
   */
  render(renderer, camera, options = {}) {
    renderer.autoClear = false;
    this.viewHeight = renderer.domElement.height;
    this.renderShadows(renderer, camera);
    if (!options.layered) {
      renderer.clear();
      renderer.render(this.background, this.backgroundCamera);
    }
    renderer.clearDepth();
    const clouds = this.clouds.mesh.visible;
    const plants = this.plants.group.visible;
    if (this.plain) this.clouds.mesh.visible = this.plants.group.visible = false;
    renderer.render(this.scene, camera);
    this.clouds.mesh.visible = clouds;
    this.plants.group.visible = plants;
  }

  /**
   * Make the shadow map on the GPU, empty. Its shaders compare against it even with shadows off, and WebGL
   * draws nothing at all with a map that was never made.
   * @param {THREE.WebGLRenderer} renderer
   */
  prepare(renderer) {
    if (this.prepared === renderer) return;
    this.prepared = renderer;
    renderer.setRenderTarget(this.shadowTarget);
    renderer.clear();
    renderer.setRenderTarget(this.target);
  }

  /**
   * Draw the terrain's depth from the sun over the part of the planet in view, so mountains and lumps cast
   * shadows. The map is fitted to the ground under the camera, from the whole globe at orbit down to a few
   * hundred units near the ground, and snapped to its texels so shadows do not crawl as the camera moves.
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera
   */
  renderShadows(renderer, camera) {
    const u = this.uniforms;
    const p = this.params;
    this.prepare(renderer);
    if (this.shadows && u.uShadowOn.value && this.shadowTurn++ % this.shadowEvery) return;
    if (!this.shadows || !this.terrainGroup.children.length) {
      u.uShadowOn.value = 0;
      return;
    }
    const top = maxRadius(p, this.relief ?? 1);
    const camR = camera.position.length();
    const altitude = Math.max(1, camR - p.radius);
    const extent = Math.min(top * 1.02, altitude * 1.8 + 45);
    const sun = u.uSun.value;
    const sc = this.shadowCamera;
    // Centre on the ground under the camera, or the planet's centre once the view takes in all of it.
    const centre = v3.copy(camera.position).normalize().multiplyScalar(extent >= top ? 0 : p.radius);
    const texel = (2 * extent) / SHADOW_SIZE;
    // Snap the centre to the map's texel grid, in the sun's frame.
    const up = Math.abs(sun.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up, sun).normalize();
    const upv = new THREE.Vector3().crossVectors(sun, right);
    const a = Math.round(centre.dot(right) / texel) * texel;
    const b = Math.round(centre.dot(upv) / texel) * texel;
    const c = centre.dot(sun);
    const snapped = new THREE.Vector3().addScaledVector(right, a).addScaledVector(upv, b).addScaledVector(sun, c);
    const reach = top * 2.2;
    sc.position.copy(snapped).addScaledVector(sun, reach);
    sc.up.copy(upv);
    sc.lookAt(snapped);
    sc.left = -extent;
    sc.right = extent;
    sc.top = extent;
    sc.bottom = -extent;
    sc.near = 0.1;
    sc.far = reach + top * 1.2;
    sc.updateProjectionMatrix();
    sc.updateMatrixWorld();
    u.uShadowMatrix.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse);
    u.uShadowTexel.value = 1 / SHADOW_SIZE;
    u.uShadowWorld.value = texel;
    u.uShadowDepth.value = 1 / (sc.far - sc.near);
    // The terrain by itself first.
    const hidden = [...(this.rubble.mesh ? [this.rubble.mesh] : []), this.waterGroup, this.sky, this.clouds.mesh, this.plants.group, this.guests].filter((m) => m.visible);
    for (const m of hidden) m.visible = false;
    // Of that, only what could throw its shadow into view.
    lit.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const spared = [];
    for (const e of this.entriesOf(this.drawn)) {
      if (!e.terrain.visible || shadowShows(lit.planes, sun, e.centre[0], e.centre[1], e.centre[2], e.sphere.radius)) continue;
      e.terrain.visible = false;
      spared.push(e.terrain);
    }
    const tint = u.uLevelTint.value;
    u.uLevelTint.value = 0;
    this.scene.overrideMaterial = this.depthMaterial;
    renderer.setRenderTarget(this.shadowTarget);
    renderer.clear();
    renderer.render(this.scene, sc);
    this.scene.overrideMaterial = null;
    this.shadowCalls = renderer.info.render.calls;
    for (const m of spared) m.visible = true;
    // Then the plants, over it.
    this.plants.castWithin(altitude + extent);
    if (this.plants.visible && this.plants.shown) renderer.render(this.plants.shadowScene, sc);
    renderer.setRenderTarget(this.target);
    u.uLevelTint.value = tint;
    for (const m of hidden) m.visible = true;
    u.uShadowOn.value = 1;
  }

  stats() {
    let triangles = 0;
    let water = 0;
    for (const k of this.drawn) {
      const e = this.chunks.get(k);
      if (!e) continue;
      triangles += this.terrainIndex.length / 3;
      if (e.water) water++;
    }
    return {
      drawn: this.drawn.length,
      water,
      cached: this.chunks.size,
      pending: this.pool.pending,
      wantedLeaves: this.wantedLeaves ?? 0,
      deepest: this.deepest ?? 0,
      terrainTriangles: triangles,
      shadowCalls: this.shadowCalls,
      flora: this.plants.stats(),
    };
  }

  dispose() {
    this.dropStaged();
    this.rubble.dispose();
    this.pool.dispose();
    this.dropRivers();
    this.plants.dispose();
    for (const key of [...this.chunks.keys()]) this.evict(key);
  }
}

/**
 * How fast clouds drift for a camera at an altitude, as a share of their pace from orbit: a twenty-fifth
 * near the ground, full from a continent up.
 * @param {number} altitude world units
 */
export function cloudPace(altitude) {
  const t = Math.max(0, Math.min(1, (Math.log(Math.max(altitude, 1)) - Math.log(30)) / (Math.log(3000) - Math.log(30))));
  return 0.04 + 0.96 * t * t * (3 - 2 * t);
}

/**
 * @param {THREE.Mesh} mesh
 * @param {[number, number, number]} centre
 */
function placeChunk(mesh, centre) {
  mesh.position.set(centre[0], centre[1], centre[2]);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
}

/** A soft round glow for the sun seen from space. */
function sunSprite() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,245,1)");
  grad.addColorStop(0.08, "rgba(255,250,230,1)");
  grad.addColorStop(0.2, "rgba(255,220,170,0.35)");
  grad.addColorStop(1, "rgba(255,200,150,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return canvas;
}
