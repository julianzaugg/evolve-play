// @ts-check
// Game bootstrap: a fixed-timestep simulation loop decoupled from requestAnimationFrame rendering.
// Two views of one world: the spherical planet (three.js, one continuous zoom from orbit to the ground)
// and, zoomed into a chosen tide pool on its coast, the microscopic Cell stage (Canvas 2D).

import * as THREE from "three";
import { Rng } from "./core/rng.js";
import { BIOMES, celsius, directionOf, emptySample, findCandidateSites, latLonOf } from "./core/world.js";
import { homeBody, homeKindOf } from "./core/home.js";
import { createSurface, planetOfKind, worldOfBody } from "./core/planet.js";
import { CellStage, SIZE_TIERS } from "./core/stages/cell.js";
import { tierOf } from "./core/stages/growth.js";
import { SHORES } from "./core/stages/landfall.js";
import { cellStageFor, environmentFor, jumpFromQuery, jumpSpec, jumpToQuery, playerGenomeFor } from "./core/stages/jumps.js";
import { createGenome } from "./core/genome.js";
import { wrapDelta } from "./core/spatial.js";
import { CELL_ZOOM, Camera, loneCellZoom, senseZoomLimit } from "./render/camera.js";
import { depthSteps } from "./render/cell-descent.js";
import { CellStageRenderer } from "./render/draw-cell-stage.js";
import { CellPoolView } from "./render/3d/cell-pool-view.js";
import { DepthStack } from "./render/3d/depth-stack.js";
import { PLANET_PACE, PlanetView } from "./render/planet/planet-view.js";
import { PlanetCamera } from "./render/planet/planet-camera.js";
import { mapWater, planetColour, surfaceColour } from "./render/planet/planet-colour.js";
import { worldPicture } from "./render/planet/world-picture.js";
import { attachPlanetInput } from "./ui/planet-input.js";
import { CellHud } from "./ui/cell-hud.js";
import { WAYS, WAY_KEYS } from "./core/stages/ways.js";
import { WAY_COLOURS, WAY_ICONS } from "./ui/way-icons.js";
import { CellControls } from "./ui/cell-controls.js";
import { CellCreator } from "./ui/cell-creator/cell-creator.js";
import { AudioEngine } from "./audio/engine.js";
import { CellSoundscape } from "./audio/cell-sounds.js";
import { Music } from "./audio/music.js";
import { spaceFor } from "./audio/mix.js";
import { EditorSounds } from "./audio/editor-sounds.js";
import { ShapingSounds } from "./audio/shaping-sounds.js";
import { LandfallScreen, lineOfForms } from "./ui/landfall-screen.js";
import { keepLine } from "./ui/line-store.js";
import { showMilestone } from "./ui/milestone.js";
import { GameMenu } from "./ui/game-menu.js";
import { AUTOSAVE_ID, deleteSave, getSave, newSaveId, putSave, thumbnailOf } from "./ui/save-store.js";
import { DevJump } from "./ui/dev-jump.js";
import { mountOptions, pixelRatio } from "./ui/options-page.js";
import { Opening } from "./ui/title/opening.js";
import { createGalaxy } from "./core/space/galaxy.js";
import { WORLD_TYPES, bodyOf, moonKey, splitKey, systemOf, worldOf, worldPosition } from "./core/space/system.js";
import { BURN, loadsOf } from "./core/space/goods.js";
import { SpaceStage } from "./core/stages/space.js";
import { fronts, lanes } from "./core/stages/space-map.js";
import { prepareScene } from "./core/stages/space-scenes.js";
import { GalaxyView } from "./render/space/galaxy-view.js";
import { SystemView } from "./render/space/system-view.js";
import { SpaceNavigator, landable } from "./render/space/space-camera.js";
import { drawSpaceOverlay, pickStar } from "./render/space/space-overlay.js";
import { SpacePanel } from "./ui/space-panel.js";
import { attachSpaceInput } from "./ui/space-input.js";
import { YardSounds } from "./audio/yard-sounds.js";
import { ShipEditor } from "./ui/ship-editor/ship-editor.js";
import { townNow } from "./ui/building-editor/town-store.js";
import { setHomeTown } from "./render/building/home-town.js";
import { SpaceCommand } from "./ui/space-command.js";
import { ContactScreen } from "./ui/space-contact/contact-screen.js";

/** @typedef {import("./core/world.js").World} World */
/** @typedef {ReturnType<typeof findCandidateSites>[number]} Site */

// The player's cities are made of what they designed (docs/design/building-editor.md).
setHomeTown(townNow());

/** Simulation ticks per second. Rendering runs at display rate and never mutates sim state. */
const TICK_RATE = 30;
const TICK = 1 / TICK_RATE;
/** Never simulate more than this many ticks per frame, so a stalled tab cannot spiral. */
const MAX_TICKS_PER_FRAME = 240;
const SPEEDS = [0, 1, 2, 4, 8, 16];
/** Distance the dive ends at, a few units above the pool, in world units. */
const DIVE_DIST = 5;
/** The planet view's distances: the whole globe, and where surfacing from the pool pulls back to. */
const ORBIT_DIST = 3.2;
const SURFACE_DIST = 0.55;
const DIVE_SECONDS = 2.2;
/** After the player's cell dies, the camera stays where it died for this long (stage seconds), so the burst is seen. */
const DEATH_HOLD = 1.3;
/**
 * At each step of the line (a new size tier, multicellular life) the camera
 * pulls back to show the new body, as Spore's does while the layer below rises into the play plane (the
 * descent, `DESCENT_SECONDS`, takes as long as the pull out): out to this share of its zoom over the first
 * `PULL_OUT` seconds, held, and back in by `PULL_SECONDS`.
 */
const PULL_DEPTH = 0.45;
const PULL_OUT = 1.4;
const PULL_HOLD = 3.4;
const PULL_SECONDS = 6;
/** Becoming many cells is watched close up instead: the camera leans in by this share as they divide. */
const LEAN_IN = -0.85;
/** How much closer the camera frames a body of many cells than a lone cell of its size. */
const BODY_VIEW = 0.95;
/** How often the game saves itself (real seconds of play). */
const AUTOSAVE_EVERY = 180;
const FADE_SECONDS = 0.35;
/** Size of the minimap's picture of the whole planet (longitude across, latitude down). */
const MINIMAP_W = 192;
const MINIMAP_H = 96;

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("world"));
const planetCanvas = /** @type {HTMLCanvasElement} */ (document.getElementById("planet"));
const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
/** The Cell stage's lowest canvas: the pool's world under the cells, below the 3D canvas (see index.html). */
const underCanvas = /** @type {HTMLCanvasElement} */ (document.getElementById("under"));
const underCtx = /** @type {CanvasRenderingContext2D} */ (underCanvas.getContext("2d"));
/** The lowest canvas of the Cell stage's stack: the depths below the play plane, in 3D. */
const deepCanvas = /** @type {HTMLCanvasElement} */ (document.getElementById("deep"));
const hud = /** @type {HTMLElement} */ (document.getElementById("hud"));
const minimap = /** @type {HTMLCanvasElement} */ (document.getElementById("minimap"));
const minimapCtx = /** @type {CanvasRenderingContext2D} */ (minimap.getContext("2d"));
const seedForm = /** @type {HTMLFormElement} */ (document.getElementById("seed-form"));
const seedInput = /** @type {HTMLInputElement} */ (document.getElementById("seed"));
const randomBtn = /** @type {HTMLButtonElement} */ (document.getElementById("random-seed"));
const wayOptions = /** @type {HTMLElement} */ (document.getElementById("way-options"));
/** How the player's first cell is to live, chosen before life begins. @type {import("./core/stages/ways.js").WayKey} */
let startWay = "herbivore";
const beginBtn = /** @type {HTMLButtonElement} */ (document.getElementById("begin"));
const siteText = /** @type {HTMLElement} */ (document.getElementById("site-text"));
const siteOptions = /** @type {HTMLElement} */ (document.getElementById("site-options"));
const fade = /** @type {HTMLElement} */ (document.getElementById("fade"));

const params = new URLSearchParams(location.search);
/** The last world played, so the title screen opens over it. */
const LAST_SEED = "evolve.last-seed";
const LAST_KIND = "evolve.last-world-kind";
function lastKind() {
  try {
    return localStorage.getItem(LAST_KIND);
  } catch {
    return null;
  }
}
function lastSeed() {
  try {
    return localStorage.getItem(LAST_SEED);
  } catch {
    return null;
  }
}
/**
 * The Cell stage's play plane in 3D (its cells, food, rocks and weed so far; docs/log/2026-12-17-cell-3d-plan.md); `?render=2d`
 * keeps them in 2D for side-by-side checks.
 */
const pool3d = params.get("render") !== "2d";
/** `?depth=0` turns off the depth layers (`CellStage.depthLayers`), to compare the pool on one plane. */
const depthLayers = params.get("depth") !== "0";
document.body.dataset.cells = pool3d ? "3d" : "2d";
const state = {
  /** @type {"planet" | "cell"} */
  mode: "planet",
  speedIndex: 1,
  /** Speed to return to when the player resumes. */
  resumeIndex: 1,
  seed: params.get("seed") ?? lastSeed() ?? "evolve",
  // A link that names a world means that one; only an address that names none takes up the last one's kind.
  kind: homeKindOf(params.get("world") ?? (params.has("seed") ? null : lastKind())),
  /** @type {{ kind: "dive" | "surface", start: number, switched: boolean } | null} */
  transition: null,
};
const cellCamera = new Camera({ minZoom: 0.5, maxZoom: 20 });
cellCamera.zoom = CELL_ZOOM;
/**
 * While set, the camera holds on where the player's cell died, and the news of what comes next waits.
 * @type {{ x: number, y: number, until: number, events: import("./core/stages/cell.js").StageEvent[] } | null}
 */
let deathHold = null;
/** When the camera's pull-back for a milestone began (performance.now), or null. */
/** @type {number | null} */
let pullAt = null;
/** How far this milestone's look goes, as a share of the framing's zoom: out, or in below 0. */
let pullTo = PULL_DEPTH;

/**
 * How far the camera is pulled back for a milestone now: 1 when it is not.
 * @param {number} now performance.now()
 */
function pullBack(now) {
  if (pullAt === null) return 1;
  const t = (now - pullAt) / 1000;
  if (t >= PULL_SECONDS) {
    pullAt = null;
    return 1;
  }
  const smooth = (/** @type {number} */ k) => k * k * (3 - 2 * k);
  const e = t < PULL_OUT ? smooth(t / PULL_OUT) : t < PULL_HOLD ? 1 : 1 - smooth((t - PULL_HOLD) / (PULL_SECONDS - PULL_HOLD));
  return 1 - pullTo * e;
}
/** The player's own zoom (scroll wheel), on top of the automatic zoom that frames their body. */
let cellUserZoom = 1;
/** How far the player may zoom in past the automatic framing. */
const CELL_USER_ZOOM_MAX = 2.5;
/**
 * How far the player may zoom out past the automatic framing (and never past what its senses reach): a
 * little more room around the cell, not a survey of the pool. At the sense limit alone, a new cell could
 * see about 260 units across and the pool was no longer something to explore (the user, 2026-12-15).
 */
const CELL_USER_ZOOM_OUT = 1.5;
/** The home planet as a body: the kind chosen at the new game (`HOME_KINDS`). */
let body = homeBody(state.seed, state.kind);
/** @type {World} */
let world = worldOfBody(state.seed, body);
/** The look of another kind of planet a play-test's pool is to be of (`?sea=`), or null for this one's. @type {import("./core/planet.js").PlanetLook | null} */
let seaLook = null;
/** The home world's fields (`world` is the planet frame's, another world's after landing there). */
let homeWorld = world;
let ground = createSurface(world, body);
/** Places life could begin, one per temperature band; the player picks one before diving. */
let sites = findCandidateSites(world);
/** @type {Site} */
let site = sites[0];
/** @type {HTMLCanvasElement} */
let minimapImage = buildMinimapImage(world, ground);

// The planet view: three.js on its own canvas under the 2D one, which draws markers over it.
// Cleared transparent in the Cell stage, where it sits between the 2D world under the cells and the overlays.
const glRenderer = new THREE.WebGLRenderer({ canvas: planetCanvas, antialias: true, alpha: true });
glRenderer.setPixelRatio(pixelRatio());
glRenderer.outputColorSpace = THREE.SRGBColorSpace;
const planetCamera = new THREE.PerspectiveCamera(45, 1, 1, 10000);
/** The Cell stage's cells on the three.js canvas, built on first use. @type {CellPoolView | null} */
let cellPool = null;
/** The depths under the Cell stage's play plane, on their own canvas, built on first use. @type {DepthStack | null} */
let depthStack = null;
/** The planet frame's renderer: the home world's at first, the landed world's after landing elsewhere. */
let planetView = new PlanetView({ seed: state.seed, params: body, surface: ground });
/** The camera's controller: a focus on the surface, a heading and a distance. */
const planet = new PlanetCamera(planetCamera, body.radius, (x, y, z) => body.radius + (ground.standRadius(x, y, z) - body.radius) * (planetView.relief ?? 1));
// Near the ground the view goes round trunks and boulders, not through them.
planet.solids = () => planetView.solids;
const planetInput = attachPlanetInput(planetCanvas, planet, {
  active: () => state.mode === "planet" && !state.transition && !overlayOpen() && nav.anchor === "planet" && !nav.goal && !command?.piloting,
});
const sun = new THREE.Vector3();

// Space: the galaxy of this seed, its systems derived on demand, and the camera that zooms out from the
// planet to its system and the galaxy (see docs/design/space.md).
let galaxy = createGalaxy(state.seed, { home: state.kind });
const nav = new SpaceNavigator({ galaxy, planet, planetCamera, sun, radius: body.radius });
const galaxyView = new GalaxyView(galaxy);
const systemView = new SystemView();
/**
 * A world drawn whole by a planet renderer of its own: the planet frame's world, and any other world with
 * ground near the camera (a moon beside the planet, the planet seen from its moon). Each keeps its fields,
 * body, renderer and a picture of its surface for its small globe from afar; the home world's is kept for
 * good, others are let go when the camera leaves them.
 * @typedef {object} WorldView
 * @property {number} star
 * @property {number} index the world's key in its system
 * @property {World} world
 * @property {import("./core/planet.js").PlanetParams} body
 * @property {ReturnType<typeof createSurface>} ground
 * @property {PlanetView} view
 * @property {THREE.Texture} texture
 * @property {THREE.PerspectiveCamera} camera its own, for when it is drawn while another world holds the frame
 * @property {number} dist the camera's distance from it this frame, system units
 */
/** @type {Map<string, WorldView>} */
const worldViews = new Map();
/** Terrain workers for a world drawn beside the frame's (the frame's renderer takes most cores). */
const NEIGHBOUR_WORKERS = 3;
/**
 * A world beside the frame's is drawn whole closer than this many of its radii (about ten degrees across):
 * its renderer is made at 1.6 times this and let go at 2.5 times.
 */
const NEIGHBOUR_RADII = 12;
/** @param {number} star @param {number} index */
const viewKey = (star, index) => `${star}:${index}`;
/** @type {WorldView} */
let homeView = {
  star: galaxy.home,
  index: Math.max(0, systemOf(galaxy, galaxy.home).home),
  world,
  body,
  ground,
  view: planetView,
  texture: buildWorldTexture(world, body, ground),
  // Its own, for when it is drawn beside another world: the frame's renderer draws with `planetCamera`.
  camera: new THREE.PerspectiveCamera(45, 1, 1, 10000),
  dist: 0,
};
worldViews.set(viewKey(homeView.star, homeView.index), homeView);
/** @type {WorldView} */
let frameView = homeView;
nav.onFrame = loadFrame;
/** The Space stage, once reached (a play-test jump for now); null before. @type {SpaceStage | null} */
let spaceStage = null;
/** The ship in the player's hands, with the Space stage. @type {SpaceCommand | null} */
let command = null;
/** Held systems the galaxy view last drew, to redraw the territory only when it changes. */
let empireKey = "";
let spaceAccumulator = 0;
/** The star or world under the pointer in the space views (-2 none). */
let spaceHover = -2;
const spacePanel = new SpacePanel(/** @type {HTMLElement} */ (document.getElementById("space-bar")), /** @type {HTMLElement} */ (document.getElementById("space-card")), {
  go: (level) => goToLevel(level),
  visit: (star) => nav.goTo("system", { star }),
  closeIn: (index) => nav.goTo("planet", { star: nav.star, planet: index }),
  selectWorld: (index) => nav.selectPlanet(index),
  colonise: (star, index) => {
    if (spaceStage?.colonise(star, index)) spacePanel.signature = "";
  },
  jump: (star) => command?.jump(star),
  approach: (index) => command?.approach(index),
  speak: (id) => command?.speak(id),
});
attachSpaceInput(planetCanvas, nav, {
  active: () => state.mode === "planet" && !state.transition && !overlayOpen() && nav.anchor !== "planet",
  wheel: () => state.mode === "planet" && !state.transition && !overlayOpen() && nav.anchor !== "planet",
  click: (x, y) => {
    nav.goal = null;
    if (nav.anchor === "galaxy") nav.select(pickStar(nav, x, y, planetCanvas.clientWidth, planetCanvas.clientHeight));
    else if (nav.anchor === "system") {
      const hit = systemView.pick(x, y, nav.systemCamera, planetCanvas.clientWidth, planetCanvas.clientHeight);
      nav.selectPlanet(hit ?? -1);
    }
  },
  double: (x, y) => {
    if (nav.anchor === "galaxy") {
      const s = pickStar(nav, x, y, planetCanvas.clientWidth, planetCanvas.clientHeight);
      // With a ship, a double-click takes it there if it can go.
      if (s >= 0 && !command?.jump(s)) nav.goTo("system", { star: s });
    } else if (nav.anchor === "system") {
      const hit = systemView.pick(x, y, nav.systemCamera, planetCanvas.clientWidth, planetCanvas.clientHeight);
      if (hit !== null && hit >= 0) nav.goTo("planet", { star: nav.star, planet: hit });
    }
  },
});

/**
 * Fly to a scale: the home world's whole globe, the system in view, or the galaxy.
 * @param {"planet" | "system" | "galaxy"} level
 */
function goToLevel(level) {
  if (state.transition) return;
  if (level === "planet" && command) {
    // With a ship, the planet is the one it is at.
    if (!command.piloting) command.toShip();
    return;
  }
  if (level === "planet" && nav.anchor === "planet" && nav.atHome) {
    planet.flyTo({ focus: planet.focus, dist: body.radius * ORBIT_DIST }, 1.2);
    return;
  }
  nav.goTo(level);
}

/**
 * Load a world into the planet frame: its fields from its own seed, its body from its kind, the terrain
 * renderer and the planet camera on it. The home world keeps the fields it was made with.
 * @param {number} star
 * @param {number} index
 */
function loadFrame(star, index) {
  const entry = worldViewOf(star, index);
  if (!entry) return;
  frameView = entry;
  world = entry.world;
  body = entry.body;
  ground = entry.ground;
  planetView = entry.view;
  planet.setRadius(body.radius);
  nav.setFrame(star, index);
}

/**
 * A world's renderer, made when first asked for (null for a world without ground). The home world's
 * already exists; another's builds its fields (about 70 ms), body and surface picture.
 * @param {number} star
 * @param {number} index the world's key in its system
 * @returns {WorldView | null}
 */
function worldViewOf(star, index) {
  const key = viewKey(star, index);
  const known = worldViews.get(key);
  if (known) return known;
  const p = worldOf(systemOf(galaxy, star), index);
  const params = p && (spaceStage ? spaceStage.bodyOf(star, index) : bodyOf(p));
  if (!p || !params) return null;
  const w = worldOfBody(p.seed, params);
  const g = createSurface(w, params);
  g.marks = spaceStage?.worlds.get(key)?.marks ?? [];
  /** @type {WorldView} */
  const entry = {
    star,
    index,
    world: w,
    body: params,
    ground: g,
    view: new PlanetView({ seed: p.seed, params, surface: g, workers: NEIGHBOUR_WORKERS }),
    texture: buildWorldTexture(w, params, g, 512),
    camera: new THREE.PerspectiveCamera(45, 1, 1, 10000),
    dist: 0,
  };
  worldViews.set(key, entry);
  return entry;
}

/** @param {WorldView} entry */
function dropWorldView(entry) {
  entry.view.dispose();
  entry.texture.dispose();
  worldViews.delete(viewKey(entry.star, entry.index));
}

const worldAt = { x: 0, y: 0, z: 0 };
const turnBack = new THREE.Quaternion();
const viewSun = new THREE.Vector3();

/**
 * The worlds to draw whole this frame, farthest first: the planet frame's when the navigator draws it, and
 * every other world with ground near the camera. Makes renderers a little before they are needed and lets
 * go of those the camera has left (never the home world's or the frame's).
 * @returns {WorldView[]}
 */
function wholeWorlds() {
  /** @type {WorldView[]} */
  const out = [];
  const cam = nav.systemCamera.position;
  const system = systemOf(galaxy, nav.star);
  let made = false;
  // (Not on the title or in the introduction, where a moon close by is kept small.)
  if (nav.anchor !== "galaxy" && !opening.active) {
    for (const p of system.planets) {
      const keys = [p.index, ...p.moons.map((_, k) => moonKey(p.index, k))];
      for (const key of keys) {
        const w = worldOf(system, key);
        if (!w || !landable(w)) continue;
        if (nav.star === nav.frameStar && key === nav.framePlanet) continue;
        worldPosition(system, key, nav.time, worldAt);
        const d = Math.hypot(cam.x - worldAt.x, cam.y - worldAt.y, cam.z - worldAt.z);
        const lim = NEIGHBOUR_RADII * w.radius;
        let entry = worldViews.get(viewKey(nav.star, key)) ?? null;
        // One new renderer a frame at most, so a crowded system never stalls a frame twice over.
        if (!entry && !made && d < lim * 1.6) {
          entry = worldViewOf(nav.star, key);
          made = true;
        }
        // One the camera has backed into would only show its insides.
        if (entry && d < lim && d > w.radius * 1.12) {
          entry.dist = d;
          out.push(entry);
        }
      }
    }
  }
  if (nav.planetLayer) {
    frameView.dist = nav.systemCamera.position.distanceTo(nav.framePosition);
    out.push(frameView);
  }
  // Let go of renderers the camera has left.
  for (const entry of [...worldViews.values()]) {
    if (entry === homeView || entry === frameView || out.includes(entry)) continue;
    const w = worldOf(systemOf(galaxy, entry.star), entry.index);
    let far = entry.star !== nav.star || !w;
    if (!far && w) {
      worldPosition(systemOf(galaxy, entry.star), entry.index, nav.time, worldAt);
      far = Math.hypot(cam.x - worldAt.x, cam.y - worldAt.y, cam.z - worldAt.z) > NEIGHBOUR_RADII * w.radius * 2.5;
    }
    if (far) dropWorldView(entry);
  }
  return out.sort((a, b) => b.dist - a.dist);
}

/**
 * Point a world's own camera where the system camera is, in that world's frame (turned as its small globe
 * is), and light it from its star.
 * @param {WorldView} entry
 * @param {THREE.Quaternion} turn the world's turn in the system frame
 * @param {THREE.Vector3} at the world's place in the system frame
 */
function aimWorldView(entry, turn, at) {
  const sc = nav.systemCamera;
  const cam = entry.camera;
  turnBack.copy(turn).invert();
  cam.position.copy(sc.position).sub(at).multiplyScalar(nav.radius).applyQuaternion(turnBack);
  cam.quaternion.multiplyQuaternions(turnBack, sc.quaternion);
  cam.fov = planetCamera.fov;
  cam.aspect = planetCamera.aspect;
  if (planetCamera.view?.enabled) {
    const v = planetCamera.view;
    cam.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height);
  } else cam.clearViewOffset();
  cam.updateMatrixWorld();
  viewSun.copy(at).negate().normalize().applyQuaternion(turnBack);
  const altitude = Math.max(1, cam.position.length() - entry.body.radius);
  entry.view.fitClipPlanes(cam, altitude);
  entry.view.update(cam, viewSun, planetTime, altitude);
}

/**
 * A world's surface as a texture for its small globe in the system view.
 * @param {World} w
 * @param {import("./core/planet.js").PlanetParams} params
 * @param {ReturnType<typeof createSurface>} surface the body's ground, for its heights
 * @param {number} [tw] width in texels (height is half)
 */
function buildWorldTexture(w, params, surface, tw = 768) {
  return pictureTexture(worldPicture(w, params, surface, tw), tw);
}

/**
 * @param {Uint8ClampedArray} picture see `worldPicture`
 * @param {number} tw its width
 */
function pictureTexture(picture, tw) {
  const c = document.createElement("canvas");
  c.width = tw;
  c.height = tw / 2;
  const cctx = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const img = cctx.createImageData(tw, tw / 2);
  img.data.set(picture);
  cctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}
/** Planet time in seconds, for drifting clouds and ripples: render-side, from a seeded start. */
let planetTime = 0;
const pointer = { x: -1, y: -1, inside: false };
/** @type {CellStage | null} */
let stage = null;
/** @type {CellStageRenderer | null} */
let stageRenderer = null;

const audio = new AudioEngine();
const music = new Music(audio, state.seed);
const editorSounds = new EditorSounds(audio, state.seed);
/** @type {CellSoundscape | null} */
let sounds = null;
const cellHud = new CellHud(/** @type {HTMLElement} */ (document.getElementById("cell-hud")));
// The Spore-style Cell editor, which opens when the player's body meets the mate it called.
const creator = new CellCreator(/** @type {HTMLElement} */ (document.getElementById("creator")), {
  onDone: (taken, layout) => stage?.finishDesign(taken, layout),
  stats: (genome, layout) => /** @type {CellStage} */ (stage).statsOf(genome, layout),
  name: { get: () => cellHud.speciesName, set: (name) => cellHud.rename(name) },
}, editorSounds);
/** Where the line's first creature is shaped, made when it is first wanted. @type {LandfallScreen | null} */
let landfall = null;
/** Whether an editor of the player's own body is open: the Cell editor, or the first creature's. */
const editorOpen = () => creator.isOpen || !!landfall?.isOpen;
/** Close them, whatever was being done there. */
function closeEditors() {
  creator.close();
  if (landfall?.isOpen) landfall.editor.cancel();
}
const controls = new CellControls(canvas, {
  active: () => state.mode === "cell" && !state.transition && !editorOpen() && !overlayOpen(),
  onZoom: (f) => {
    cellUserZoom = clampCellUserZoom(cellUserZoom * f);
  },
});

/** Scale names for the continuous zoom, from the planet down to the ground. */
function scaleName() {
  const a = planet.altitude;
  if (a > 4000) return "Planet";
  if (a > 900) return "Continent";
  if (a > 120) return "Region";
  if (a > 15) return "Creature";
  return "Close-up";
}

/** The sun stands where it is mid-morning over the chosen pool, so the planet opens in daylight. */
function placeSun() {
  const lon = Math.atan2(site.dir[2], site.dir[0]) + ((10 - 12) / 24) * Math.PI * 2;
  const decl = body.axialTilt * 0.6;
  sun.set(Math.cos(decl) * Math.cos(lon), Math.sin(decl), Math.cos(decl) * Math.sin(lon)).normalize();
}

/**
 * Human-readable description of a site.
 * @param {Site} [where]
 */
function siteLabel(where = site) {
  const s = where.sample;
  const lat = where.lat;
  const degrees = Math.round(celsius(s.temperature));
  const richness = s.nutrients > 0.55 ? "rich" : s.nutrients > 0.35 ? "moderate" : "thin";
  return `${BIOMES[s.biome].label} at ${Math.abs(lat).toFixed(0)}°${lat >= 0 ? "N" : "S"}, ${degrees}°C, ${richness} nutrients`;
}

/** Where the lineage lives: the pool's own water (a play-test jump may set custom water), else the site. */
function placeLabel() {
  return stage?.env.label ?? siteLabel();
}

/**
 * The whole planet unrolled (longitude across, latitude down) in the planet's own colours.
 * @param {World} w
 * @param {ReturnType<typeof createSurface>} surface its ground, for its rivers and lakes
 */
function buildMinimapImage(w, surface) {
  const c = document.createElement("canvas");
  c.width = MINIMAP_W;
  c.height = MINIMAP_H;
  const cctx = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const img = cctx.createImageData(MINIMAP_W, MINIMAP_H);
  const s = emptySample();
  const rgb = [0, 0, 0];
  for (let j = 0; j < MINIMAP_H; j++) {
    for (let i = 0; i < MINIMAP_W; i++) {
      const d = directionOf(90 - ((j + 0.5) / MINIMAP_H) * 180, ((i + 0.5) / MINIMAP_W) * 360 - 180);
      w.sampleInto(s, d[0], d[1], d[2], 5);
      // Earth's map colours for Earth-like; another kind of world in its own.
      if (surface.params.kind === "earthlike") surfaceColour(s, s.elevation, rgb);
      else planetColour(s, s.elevation, surface.params, rgb);
      if (s.elevation >= 0) mapWater(rgb, surface.waterNear(d[0], d[1], d[2]), (2 * Math.PI * surface.params.radius) / MINIMAP_W, surface.params);
      const k = (j * MINIMAP_W + i) * 4;
      img.data[k] = rgb[0];
      img.data[k + 1] = rgb[1];
      img.data[k + 2] = rgb[2];
      img.data[k + 3] = 255;
    }
  }
  cctx.putImageData(img, 0, 0);
  return c;
}

/** Keep this world's seed for the next visit's title screen. */
function rememberSeed() {
  try {
    localStorage.setItem(LAST_SEED, state.seed);
    localStorage.setItem(LAST_KIND, state.kind);
  } catch {
    // Storage can be unavailable; the title then opens over the first world.
  }
}

/**
 * @param {string} seed
 * @param {string} [kind] a key of HOME_KINDS; this world's if not given
 */
function generate(seed, kind = state.kind) {
  state.seed = seed.trim() || "evolve";
  state.kind = homeKindOf(kind);
  seedInput.value = state.seed;
  body = homeBody(state.seed, state.kind);
  world = homeWorld = worldOfBody(state.seed, body);
  planet.setRadius(body.radius);
  ground = createSurface(world, body);
  // Other worlds' renderers belonged to the old galaxy; the home world's is kept and remade below.
  for (const entry of [...worldViews.values()]) if (entry !== homeView) dropWorldView(entry);
  planetView = homeView.view;
  sites = findCandidateSites(world);
  site = sites[0];
  planetView.reset(state.seed, body, ground);
  minimapImage = buildMinimapImage(world, ground);
  galaxy = createGalaxy(state.seed, { home: state.kind });
  galaxyView.setGalaxy(galaxy);
  nav.setGalaxy(galaxy);
  homeView.texture.dispose();
  worldViews.clear();
  homeView = { ...homeView, star: galaxy.home, index: Math.max(0, systemOf(galaxy, galaxy.home).home), world, body, ground, texture: buildWorldTexture(world, body, ground) };
  worldViews.set(viewKey(homeView.star, homeView.index), homeView);
  frameView = homeView;
  endSpace();
  empireKey = "";
  planetTime = new Rng(state.seed).fork("planet-sky").range(0, 2000);
  placeSun();
  stage = null;
  stageRenderer = null;
  sounds?.stop();
  sounds = null;
  music.setSeed(state.seed);
  editorSounds.setSeed(state.seed);
  cellHud.reset();
  updateSitePanel();
  const url = new URL(location.href);
  url.searchParams.set("seed", state.seed);
  if (state.kind === "earthlike") url.searchParams.delete("world");
  else url.searchParams.set("world", state.kind);
  history.replaceState(null, "", url);
  rememberSeed();
  fitPlanet();
}

function updateSitePanel() {
  const place = placeLabel();
  const inSentence = place.charAt(0).toLowerCase() + place.slice(1);
  siteOptions.replaceChildren();
  wayOptions.hidden = !!stage;
  wayOptions.replaceChildren();
  if (stage) {
    siteText.textContent = `Your lineage lives in the ${inSentence}.`;
    beginBtn.textContent = "Return to the tide pool";
    return;
  }
  siteText.textContent = "Choose where life begins. Each pool's water sets different pressures.";
  for (const candidate of sites) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "site-option";
    option.setAttribute("aria-pressed", String(candidate === site));
    const name = document.createElement("strong");
    name.textContent = candidate.band.label;
    const where = document.createElement("span");
    where.textContent = siteLabel(candidate);
    const hint = document.createElement("span");
    hint.className = "site-hint";
    hint.textContent = candidate.band.hint;
    option.append(name, where, hint);
    option.addEventListener("click", () => {
      site = candidate;
      // Turn the globe to it, coming in a little if far out.
      planet.flyTo({ focus: site.dir, dist: Math.min(planet.dist, body.radius * 1.6) }, 1.4);
      updateSitePanel();
    });
    siteOptions.append(option);
  }
  const asks = document.createElement("p");
  asks.textContent = `How will it live? ${WAYS[startWay].name}: ${WAYS[startWay].plan}`;
  wayOptions.append(asks);
  for (const key of WAY_KEYS) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "way-option";
    option.setAttribute("role", "radio");
    option.setAttribute("aria-checked", String(key === startWay));
    option.style.setProperty("--way", WAY_COLOURS[key]);
    option.innerHTML = `${WAY_ICONS[key]}<span>${WAYS[key].name}</span>`;
    option.title = `Eats ${WAYS[key].eats}. ${WAYS[key].plan}`;
    option.addEventListener("click", () => {
      startWay = key;
      updateSitePanel();
    });
    wayOptions.append(option);
  }
  beginBtn.textContent = `Begin life: ${site.band.label.toLowerCase()}`;
}

/** The whole globe, over the chosen pool. */
function fitPlanet() {
  if (!nav.atHome) loadFrame(nav.homeStar, nav.homePlanet);
  nav.anchor = "planet";
  nav.goal = null;
  nav.star = nav.homeStar;
  planet.set({ focus: new THREE.Vector3(...site.dir), forward: new THREE.Vector3(0, 1, 0), dist: body.radius * ORBIT_DIST });
}

function ensureStage() {
  if (stage) return;
  attachStage(
    new CellStage({
      seed: `${state.seed}/cell`,
      environment: { temperature: site.sample.temperature, nutrients: site.sample.nutrients, label: siteLabel() },
      way: startWay,
    }),
  );
  cellHud.reset();
}

/**
 * Make a stage the one being played: its renderer, sounds and camera.
 * @param {CellStage} next
 */
function attachStage(next) {
  sounds?.stop();
  stage = next;
  // Your cell swims only where you steer it and drifts when you let go (Autopilot hands it to chance).
  stage.playerDrifts = true;
  stage.depthLayers = depthLayers;
  // The pool is of the planet's own sea, or of the kind of planet a play-test asks for.
  const steps = depthSteps(seaLook ?? body.look, stage.env);
  stageRenderer = new CellStageRenderer(stage, steps);
  creator.steps = steps;
  stageRenderer.cellsElsewhere = pool3d;
  stageRenderer.foodElsewhere = pool3d;
  stageRenderer.rocksElsewhere = pool3d;
  stageRenderer.weedElsewhere = pool3d;
  sounds = new CellSoundscape(audio, stage);
  deathHold = null;
  accumulator = 0;
  const slot = stage.playerSlot;
  cellCamera.x = slot >= 0 ? stage.agents.x[slot] : stage.lastPlayerX;
  cellCamera.y = slot >= 0 ? stage.agents.y[slot] : stage.lastPlayerY;
  // Arrive already framing the player's body, rather than zooming in after the dive.
  cellUserZoom = clampCellUserZoom(cellUserZoom);
  cellCamera.zoom = cellFraming().framing * cellUserZoom;
}

/** What the player's line has become, in words, for a save's card. */
function phaseText() {
  const slot = stage ? stage.playerSlot : -1;
  if (!stage || slot < 0) return "A cell";
  const cells = stage.agents.cells[slot];
  return cells > 1 ? `A body of ${cells} cells` : "A single cell";
}

/** The Cell stage's canvases, bottom first, its 3D layers drawn again so they can be read. */
function cellStack() {
  /** @type {HTMLCanvasElement[]} */
  const stack = [];
  if (depthStack) {
    depthStack.redraw();
    stack.push(deepCanvas);
  }
  stack.push(underCanvas);
  if (pool3d && cellPool) {
    cellPool.redraw();
    stack.push(planetCanvas);
  }
  stack.push(canvas);
  return stack;
}

/**
 * Save the game in play to a record (a new one when `id` is null), with a picture of the screen.
 * @param {string | null} id
 */
async function saveGame(id) {
  if (!stage) throw new Error("there is no game to save");
  const slot = stage.playerSlot;
  await putSave({
    id: id ?? newSaveId(),
    savedAt: Date.now(),
    seed: state.seed,
    world: state.kind,
    site: Math.max(0, sites.indexOf(site)),
    place: placeLabel(),
    species: cellHud.speciesName,
    generation: slot >= 0 ? stage.agents.generation[slot] : 0,
    phase: phaseText(),
    time: stage.time,
    thumb: await thumbnailOf(cellStack()),
    stage: stage.snapshot(),
    hud: cellHud.saveState(),
  });
}

/**
 * Load a saved game: its planet and site, then its pool exactly as it was.
 * @param {string} id
 */
async function loadGame(id) {
  const record = await getSave(id);
  if (!record) throw new Error("that save is gone");
  const restored = CellStage.restore(record.stage);
  opening.leave();
  closeEditors();
  const kind = homeKindOf(record.world);
  if (record.seed !== state.seed || kind !== state.kind) generate(record.seed, kind);
  site = sites[record.site] ?? sites[0];
  attachStage(restored);
  cellHud.restoreState(restored, record.hud);
  state.transition = null;
  fade.classList.remove("on");
  setMode("cell");
  lastAutosave = performance.now();
}

/** Query keys a jump writes into the address, cleared when the player goes back to the planet. */
const JUMP_KEYS = ["jump", "site", "sea", "temp", "nutrients", "pop", "currents", "rocks", "vents", "preset", "genes", "autopilot", "speed", "from", "scene", "view", "ships"];

/** @param {import("./core/stages/jumps.js").JumpSpec} spec */
function jumpLink(spec) {
  const url = new URL(location.href);
  for (const k of JUMP_KEYS) url.searchParams.delete(k);
  url.searchParams.set("seed", spec.seed ? String(spec.seed) : state.seed);
  for (const [k, v] of jumpToQuery(spec)) if (k !== "seed") url.searchParams.set(k, v);
  return url.href;
}

/**
 * The genome a creature spec asks for: that of the body being played, once it is many cells, or the spec's own.
 * @param {import("./core/stages/jumps.js").JumpSpec} spec
 */
function creatureGenome(spec) {
  const slot = stage ? stage.playerSlot : -1;
  if (spec.from === "player" && stage && slot >= 0 && stage.agents.cells[slot] > 1) return new Float32Array(stage.agents.genome(slot));
  return playerGenomeFor(createGenome(), spec);
}

/**
 * Play-test: arrive in a stage as a spec asks, without playing the way there (see `STAGE_JUMPS`). A
 * partial spec (`{ stage: "cell", seed: "x" }` from the console) takes the stage's defaults for the rest.
 * @param {import("./core/stages/jumps.js").JumpSpec} given
 */
function jumpTo(given) {
  const spec = jumpSpec(given.stage, given);
  if (spec.stage === "creature") {
    const genome = creatureGenome(spec);
    menu.close();
    opening.leave();
    closeEditors();
    if (spec.seed && String(spec.seed) !== state.seed) {
      if (stage) setMode("planet");
      generate(String(spec.seed));
    }
    openLandfall(genome);
    return;
  }
  menu.close();
  opening.leave();
  closeEditors();
  const seed = spec.seed ? String(spec.seed) : state.seed;
  if (seed !== state.seed) generate(seed);
  if (spec.stage === "space") {
    jumpToSpace(spec);
    return;
  }
  if (spec.site !== "custom") site = sites.find((s) => s.band.key === spec.site) ?? sites[0];
  const water = { temperature: site.sample.temperature, nutrients: site.sample.nutrients, label: siteLabel() };
  seaLook = spec.sea && spec.sea !== "home" ? planetOfKind(String(spec.sea)).look : null;
  attachStage(cellStageFor(spec, environmentFor(spec, water), `${state.seed}/cell`));
  cellHud.reset();
  state.transition = null;
  fade.classList.remove("on");
  planet.set({ focus: new THREE.Vector3(...site.dir), dist: DIVE_DIST });
  setMode("cell");
  const speed = SPEEDS.indexOf(Number(spec.speed));
  state.speedIndex = speed >= 0 ? speed : 1;
  state.resumeIndex = Math.max(1, state.speedIndex);
  history.replaceState(null, "", jumpLink(spec));
  lastAutosave = performance.now();
}

/** Leave the Space stage: its ship, its dashboard and every world it changed. */
function endSpace() {
  command?.dispose();
  command = null;
  spaceStage = null;
}

/** Out of the Space stage and back to the planet as its seed has it, whatever was done to it out there. */
function leaveSpace() {
  const url = new URL(location.href);
  for (const k of JUMP_KEYS) url.searchParams.delete(k);
  history.replaceState(null, "", url);
  generate(state.seed);
}

/**
 * A world was built again after its climate moved. Its picture from afar changes at once; its fields and
 * ground when the planet view has the new ground ready to show.
 * @param {import("./ui/space-command.js").HostView} entry
 * @param {import("./render/planet/body-maker.js").MadeBody} made
 * @param {() => void} done called once the new ground stands
 */
function remade(entry, made, done) {
  entry.texture.dispose();
  entry.texture = pictureTexture(made.picture, 512);
  entry.view.renew(made.params, made.surface, made.species ?? entry.view.flora.species, () => {
    Object.assign(entry, { world: made.world, body: made.params, ground: made.surface });
    if (entry === frameView) {
      world = entry.world;
      body = entry.body;
      ground = entry.ground;
    }
    done();
  });
}

/**
 * The Space stage, from a play-test jump: the home world held, ships ready, the camera flying out.
 * @param {import("./core/stages/jumps.js").JumpSpec} spec
 */
function jumpToSpace(spec) {
  state.transition = null;
  fade.classList.remove("on");
  setMode("planet");
  fitPlanet();
  // Worlds changed in an earlier visit are as the seed has them again.
  if (spaceStage) generate(state.seed);
  endSpace();
  spaceStage = new SpaceStage({ seed: state.seed, galaxy });
  spaceStage.ships = Number(spec.ships);
  spaceAccumulator = 0;
  command = new SpaceCommand(
    {
      nav, planet, planetCamera, sun, audio, remade,
      pictured: (entry, picture) => {
        entry.texture.dispose();
        entry.texture = pictureTexture(picture, 512);
      },
      toggleSound: () => toggleSound(),
      openMenu: () => openMenu(),
      openYard: (session) => {
        shipEditor ??= new ShipEditor(/** @type {HTMLElement} */ (document.getElementById("ship-editor")), new YardSounds(audio));
        shipEditor.open(session);
      },
      openContact: (session) => {
        contact ??= new ContactScreen(/** @type {HTMLElement} */ (document.getElementById("contact")), audio);
        return contact.open(session);
      },
      canvas: planetCanvas,
      frame: () => frameView,
      viewOf: (star, index) => worldViews.get(viewKey(star, index)) ?? null,
      active: () => state.mode === "planet" && !state.transition && !overlayOpen(),
    },
    spaceStage,
    /** @type {HTMLElement} */ (document.getElementById("space-hud")),
  );
  const scene = prepareScene(spaceStage, String(spec.scene));
  if (scene) nav.goTo("planet", { star: scene.star, planet: scene.world });
  else if (spec.view === "galaxy" || spec.view === "system") nav.goTo(spec.view);
  else nav.goTo("planet");
  history.replaceState(null, "", jumpLink(spec));
}

/** @type {import("./ui/dev-jump.js").DevJumpHandlers} */
const jumpHandlers = {
  onJump: (spec) => {
    // Jumping is a user gesture, so sound can start, as "Begin life" does.
    audio.start();
    jumpTo(spec);
  },
  linkOf: jumpLink,
};

let lastAutosave = performance.now();
/** Save to the autosave record now and then, and when the page is hidden, quietly. */
function autosave() {
  if (!stage || state.mode !== "cell" || editorOpen()) return;
  lastAutosave = performance.now();
  saveGame(AUTOSAVE_ID).catch((err) => console.warn("Autosave failed:", err));
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) autosave();
  audio.setHidden(document.hidden);
});

const menu = new GameMenu({
  canSave: () => stage !== null && state.mode === "cell",
  onSave: saveGame,
  onLoad: loadGame,
  onAction: (action) => {
    if (action === "title") toTitle();
    else if (action === "planet") {
      if (command) leaveSpace();
      else surface();
    }
    else if (action === "restart" && stage && !editorOpen()) stage.giveUp();
  },
  mountOptions: showOptions,
  genome: () => (stage && stage.playerSlot >= 0 ? new Float32Array(stage.agents.genome(stage.playerSlot)) : null),
  onOpenChange: (open) => holdPause(open),
  mountJump: (root) => new DevJump(root, jumpHandlers),
});

/** The yard where ships are built, made when it is first wanted. @type {ShipEditor | null} */
let shipEditor = null;
/** Where one speaks with another species, made when it is first wanted. @type {ContactScreen | null} */
let contact = null;

/** @param {HTMLElement} root */
function showOptions(root) {
  mountOptions(root, { audio, onPicture: resize });
}

/** A name for a world nobody has seen: user-facing entropy, not simulation state, so it comes from the clock. */
function newSeed() {
  const r = new Rng(`${Date.now()}-${performance.now()}`);
  const words = ["pandora", "dyson", "gaia", "tethys", "kepler", "mote", "aurora", "primus", "tidepool", "eden"];
  return `${r.pick(words)}-${r.int(100, 999)}`;
}

/** The title screen and the introduction. */
const opening = new Opening(/** @type {HTMLElement} */ (document.getElementById("title")), /** @type {HTMLElement} */ (document.getElementById("opening-intro")), {
  nav,
  sun,
  placeSun,
  audio,
  startWorld: (seed, kind) => {
    keepAutosave();
    generate(seed, kind);
  },
  seed: () => state.seed,
  world: () => homeWorld,
  fitPlanet,
  fade: (dark) => fade.classList.toggle("on", dark),
  ready: () => planetView.drawn.length > 0 && planetView.stats().pending === 0,
  title: {
    resume: loadGame,
    newSeed,
    openSaves: () => menu.open("load"),
    mountOptions: showOptions,
    mountJump: (root) => new DevJump(root, jumpHandlers),
  },
});

/** A new game writes its own autosave: the last game's becomes an ordinary save, so it is not lost. */
async function keepAutosave() {
  try {
    const last = await getSave(AUTOSAVE_ID);
    if (!last) return;
    await putSave({ ...last, id: newSaveId() });
    await deleteSave(AUTOSAVE_ID);
  } catch (err) {
    console.warn("The last game's autosave could not be kept:", err);
  }
}

/** Save the game in play, then go back to the title screen, over its world. */
async function toTitle() {
  if (stage && state.mode === "cell" && !editorOpen()) {
    try {
      await saveGame(AUTOSAVE_ID);
    } catch (err) {
      console.warn("Autosave failed:", err);
    }
  }
  opening.through(() => {
    closeEditors();
    state.transition = null;
    const url = new URL(location.href);
    for (const k of JUMP_KEYS) url.searchParams.delete(k);
    history.replaceState(null, "", url);
    // The world as its seed has it, with nothing in play.
    generate(state.seed);
    setMode("planet");
    opening.openTitle();
  });
}

/** Whether the title, the menu, the yard or a talk is open. */
function overlayOpen() {
  return opening.active || menu.isOpen || !!shipEditor?.isOpen || !!contact?.isOpen || !!landfall?.isOpen;
}

/** Overlays that pause the game while open, and the speed to go back to. */
let overlays = 0;
let overlayResume = 1;
/** @param {boolean} open */
function holdPause(open) {
  if (open) {
    if (overlays++ === 0) {
      overlayResume = state.speedIndex;
      state.speedIndex = 0;
      controls.reset();
    }
  } else if (overlays > 0 && --overlays === 0) state.speedIndex = overlayResume;
}

/**
 * Open the game menu, at a page of help when given one.
 * @param {string} [topic]
 */
function openMenu(topic) {
  if (opening.active || editorOpen()) return;
  menu.open(topic ? "help" : "main", topic);
}

/** Fly down to the chosen pool, then fade into the microscopic pool. */
function dive() {
  if (state.transition) return;
  opening.leave();
  if (nav.anchor !== "planet" || nav.goal || !nav.atHome) {
    // From space, fly home to the whole globe first.
    nav.goTo("planet");
    nav.onArrive = () => {
      nav.onArrive = null;
      dive();
    };
    return;
  }
  ensureStage();
  planetInput.release();
  planet.flyTo({ focus: site.dir, dist: DIVE_DIST }, DIVE_SECONDS);
  state.transition = { kind: "dive", start: performance.now(), switched: false };
}

/** Fade out of the pool and pull back to the planet above the site. */
function surface() {
  if (state.transition) return;
  closeEditors();
  const url = new URL(location.href);
  for (const k of JUMP_KEYS) url.searchParams.delete(k);
  history.replaceState(null, "", url);
  state.transition = { kind: "surface", start: performance.now(), switched: false };
  fade.classList.add("on");
}

/** @param {"planet" | "cell"} mode */
function setMode(mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
  updateSitePanel();
}

/** @param {number} now */
function advanceTransition(now) {
  const t = state.transition;
  if (!t) return;
  const elapsed = (now - t.start) / 1000;
  if (t.kind === "dive") {
    // The camera flies itself (see dive); this only times the fade.
    if (!t.switched && elapsed > DIVE_SECONDS - FADE_SECONDS) fade.classList.add("on");
    if (!t.switched && elapsed > DIVE_SECONDS) {
      t.switched = true;
      setMode("cell");
      fade.classList.remove("on");
    }
    if (elapsed > DIVE_SECONDS + FADE_SECONDS) state.transition = null;
  } else {
    if (!t.switched && elapsed > FADE_SECONDS) {
      t.switched = true;
      setMode("planet");
      // Rise from just above the pool to see its coast, then the continent.
      planet.set({ focus: new THREE.Vector3(...site.dir), dist: DIVE_DIST });
      planet.flyTo({ focus: site.dir, dist: body.radius * SURFACE_DIST }, DIVE_SECONDS);
      fade.classList.remove("on");
    }
    if (t.switched && !planet.flying) state.transition = null;
  }
}

/**
 * Keys for the game. Planet panning keys are the planet input's; these are the rest.
 * @param {string} key
 * @returns {boolean} whether the key was handled (it then does nothing else, such as pressing a button)
 */
function onKey(key) {
  if (opening.active && !menu.isOpen) {
    if (opening.key(key)) return true;
    if (key.toLowerCase() !== "m") return false;
    toggleSound();
    return true;
  }
  // The menu handles its own keys.
  if (overlayOpen()) return false;
  if (state.mode === "cell") {
    if (state.transition) return false;
    const k = key.toLowerCase();
    const playing = stage !== null && !editorOpen();
    // The simulation already waits while the editor is open, where Space presses the focused card.
    if (key === "Escape" && !editorOpen()) openMenu();
    else if (key === " " && !editorOpen()) togglePause();
    else if (key === "+" || key === "=") state.speedIndex = Math.min(SPEEDS.length - 1, state.speedIndex + 1);
    else if (key === "-") state.speedIndex = Math.max(1, state.speedIndex - 1);
    else if (k === "p") toggleAutopilot();
    else if (k === "l" && playing) stage?.callMate();
    else if (k === "q" && playing) stage?.requestDart();
    else if (k === "f" && playing) stage?.requestToxin();
    else if (k === "c" && playing) stage?.requestJet();
    else if (k === "v" && playing) stage?.requestLunge();
    else if (k === "e" && playing) stage?.requestGrab();
    else if (k === "m") toggleSound();
    else if (k === "g") cellHud.toggleGenes();
    else if (k === "k" && playing) restart();
    // A shortcut does only its own job: it must not also press a focused button.
    else return false;
    return true;
  }
  if (key.toLowerCase() === "m") {
    toggleSound();
    return true;
  }
  if (key === "Home" || key === "1") {
    goToLevel("planet");
    return true;
  }
  if (key === "2") {
    goToLevel("system");
    return true;
  }
  if (key === "3") {
    goToLevel("galaxy");
    return true;
  }
  if (key === "Escape") {
    openMenu();
    return true;
  }
  return false;
}
window.addEventListener("keydown", (e) => {
  const t = e.target;
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
  if (onKey(e.key)) e.preventDefault();
});
for (const surfaceEl of [canvas, planetCanvas]) {
  surfaceEl.addEventListener("pointermove", (e) => {
    const rect = surfaceEl.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
    pointer.inside = true;
  });
  surfaceEl.addEventListener("pointerleave", () => {
    pointer.inside = false;
  });
}
minimap.addEventListener("pointerdown", (e) => {
  if (state.transition) return;
  const rect = minimap.getBoundingClientRect();
  const lon = ((e.clientX - rect.left) / rect.width) * 360 - 180;
  const lat = 90 - ((e.clientY - rect.top) / rect.height) * 180;
  planet.flyTo({ focus: directionOf(Math.max(-89, Math.min(89, lat)), lon), dist: planet.dist }, 1);
});
seedForm.addEventListener("submit", (e) => {
  e.preventDefault();
  generate(seedInput.value);
});
randomBtn.addEventListener("click", () => generate(newSeed()));
document.getElementById("to-title")?.addEventListener("click", () => toTitle());
beginBtn.addEventListener("click", () => {
  // Browsers only start audio from a user gesture.
  audio.start();
  dive();
});

/**
 * The line is ready to leave the pool: what it was, what it has become, and the way out.
 * @param {number} size
 * @param {number} generation
 */
function celebrateOrganism(size, generation) {
  const previous = state.speedIndex;
  state.speedIndex = 0;
  const resume = () => (state.speedIndex = previous || state.resumeIndex);
  /** @type {{ label: string, primary?: boolean, onClick: () => void }[]} */
  const ways = Object.entries(SHORES).filter(([, shore]) => shore.built).map(([key, shore], k) => ({
    label: shore.name,
    primary: k === 0,
    onClick: () => {
      resume();
      leavePool(/** @type {import("./core/stages/landfall.js").ShoreKey} */ (key));
    },
  }));
  showMilestone(/** @type {HTMLElement} */ (document.getElementById("milestone")), {
    title: "Ready to leave the water",
    body: [`${generation > 1 ? `In ${generation} generations ` : ""}${cellHud.speciesName} has grown from a single cell to a body of ${size}, with organs of its own. The pool has become small for it.`],
    picture: lineOfForms(cellHud.ancestors),
    note: "You can stay as long as you like: the way out stays open.",
    actions: [{ label: "Not yet", onClick: resume }, ...ways],
  });
}

/** Shape the player's body for the way out it takes. @param {import("./core/stages/landfall.js").ShoreKey} [shore] */
function leavePool(shore = "land") {
  if (!stage || stage.playerSlot < 0 || editorOpen()) return;
  openLandfall(new Float32Array(stage.agents.genome(stage.playerSlot)), shore);
}

/**
 * Open the creature editor on the body a Cell-stage genome has become. Finished, the line goes on in the Creature stage, on
 * this world, on the coast nearest the pool.
 * @param {Float32Array} genome
 * @param {import("./core/stages/landfall.js").ShoreKey} [shore]
 */
function openLandfall(genome, shore = "land") {
  landfall ??= new LandfallScreen(/** @type {HTMLElement} */ (document.getElementById("landfall")), new ShapingSounds(audio));
  holdPause(true);
  landfall.open({ genome, name: (stage && cellHud.speciesName) || "Your creature", shore }, (founder, name) => {
    holdPause(false);
    if (founder) void comeAshore(founder, name);
  });
}

/**
 * Into the Creature stage with the line's founder. The pool is saved first, so it can be come back to.
 * @param {import("./core/stages/creature-founders.js").Founder} founder
 * @param {string} name
 */
async function comeAshore(founder, name) {
  keepLine({ seed: state.seed, world: state.kind, name, near: [...site.dir], founder });
  fade.classList.add("on");
  if (stage && state.mode === "cell") {
    try {
      await saveGame(AUTOSAVE_ID);
    } catch (err) {
      console.warn("Autosave failed:", err);
    }
  }
  audio.carryMute();
  location.href = "./spikes/creature-play.html?line=1";
}

/** Keep the generative music in step with the game. */
function updateMusic() {
  opening.updateMusic();
  const inPool = state.mode === "cell" && stage !== null;
  const me = stage ? stage.playerSlot : -1;
  music.update({
    danger: stage && stage.dangerSlot >= 0 ? Math.max(0, 1 - stage.dangerDist / 400) : 0,
    cells: stage && me >= 0 ? stage.bodyShares(me) : 1,
    editor: editorOpen(),
    achieved: stage?.goal.achieved ?? false,
    inPool,
    hushed: opening.active,
    space: state.mode === "planet" ? (nav.anchor === "planet" ? spaceFor(planet.altitude, body.radius) : 1) : 0,
  });
}

const soundBtn = /** @type {HTMLButtonElement} */ (document.getElementById("planet-sound"));
const soundLabel = /** @type {HTMLElement} */ (document.getElementById("planet-sound-label"));
soundBtn.addEventListener("click", () => toggleSound());

function toggleSound() {
  const { waking } = audio;
  audio.start();
  // Pressed while all was silent, it means "let me hear it", whatever it said.
  audio.setMuted(waking ? false : !audio.muted);
  showSound();
}

/** Keep the planet's sound button saying what it does. */
function showSound() {
  // It says what was chosen: before the first press the browser holds all sound back, which is not "off".
  soundLabel.textContent = audio.muted ? "Sound off" : "Sound on";
  soundBtn.title = audio.muted ? "Turn the music and sound on (M)" : "Turn the music and sound off (M)";
  document.body.dataset.waiting = String(!audio.running && !audio.muted);
}
showSound();
audio.onChange = showSound;

/** Pause, or resume at the speed the game was paused from. */
function togglePause() {
  if (state.speedIndex === 0) {
    state.speedIndex = state.resumeIndex;
  } else {
    state.resumeIndex = state.speedIndex;
    state.speedIndex = 0;
  }
}

/** Start over, on the second press of the button or key: abandon this cell and come back as a relative or spore. */
function restart() {
  if (!stage || editorOpen()) return;
  if (cellHud.requestRestart()) stage.giveUp();
}

function toggleAutopilot() {
  if (stage) stage.autopilot = !stage.autopilot;
}

cellHud.onSprint((held) => {
  controls.sprintButton = held;
});
cellHud.onAction((action) => {
  if (action === "pause") togglePause();
  else if (action === "slower") state.speedIndex = Math.max(1, state.speedIndex - 1);
  else if (action === "faster") state.speedIndex = Math.min(SPEEDS.length - 1, state.speedIndex + 1);
  else if (action === "autopilot") toggleAutopilot();
  else if (action === "mate") stage?.callMate();
  else if (action === "dart") stage?.requestDart();
  else if (action === "sound") toggleSound();
  else if (action === "toxin") stage?.requestToxin();
  else if (action === "jet") stage?.requestJet();
  else if (action === "lunge") stage?.requestLunge();
  else if (action === "grab") stage?.requestGrab();
  else if (action === "planet") surface();
  else if (action === "restart") restart();
  else if (action === "genes") cellHud.toggleGenes();
  else if (action === "menu") openMenu();
  else if (action === "landfall") leavePool();
  else if (action === "help-multicell") openMenu("multicell");
  else if (action === "help-places") openMenu("places");
});

function resize() {
  const dpr = pixelRatio();
  glRenderer.setPixelRatio(dpr);
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  underCanvas.width = canvas.width;
  underCanvas.height = canvas.height;
  depthStack?.resize(canvas.clientWidth, canvas.clientHeight);
  glRenderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  planetCamera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  planetCamera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();
seedInput.value = state.seed;
planetTime = new Rng(state.seed).fork("planet-sky").range(0, 2000);
placeSun();
setMode("planet");
fitPlanet();

function drawMinimap() {
  const w = minimap.clientWidth;
  const h = minimap.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (minimap.width !== Math.round(w * dpr)) {
    minimap.width = Math.round(w * dpr);
    minimap.height = Math.round(h * dpr);
  }
  minimapCtx.setTransform(1, 0, 0, 1, 0, 0);
  minimapCtx.imageSmoothingEnabled = true;
  minimapCtx.drawImage(minimapImage, 0, 0, minimap.width, minimap.height);
  /** Minimap position of a direction. */
  const at = (/** @type {number} */ dx, /** @type {number} */ dy, /** @type {number} */ dz) => {
    const { lat, lon } = latLonOf(dx, dy, dz);
    return [((lon + 180) / 360) * minimap.width, ((90 - lat) / 180) * minimap.height];
  };
  // The chosen pool, and before life begins the other places it could, dimmer.
  for (const where of stage ? [site] : sites) {
    const [x, y] = at(...where.dir);
    minimapCtx.fillStyle = where === site ? "#ffe08a" : "rgba(255, 255, 255, 0.75)";
    minimapCtx.beginPath();
    minimapCtx.arc(x, y, (where === site ? 2.5 : 2) * dpr, 0, Math.PI * 2);
    minimapCtx.fill();
  }
  // Where the camera looks: a ring as wide as the view, drawn again across the date line.
  const [fx, fy] = at(planet.focus.x, planet.focus.y, planet.focus.z);
  const halfView = Math.atan2(planet.dist * Math.tan(THREE.MathUtils.degToRad(planetCamera.fov / 2)), body.radius);
  const ring = Math.max(3 * dpr, (Math.min(halfView, Math.PI / 2) / Math.PI) * minimap.height);
  minimapCtx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  minimapCtx.lineWidth = Math.max(1, dpr);
  for (const offset of [-minimap.width, 0, minimap.width]) {
    minimapCtx.beginPath();
    minimapCtx.ellipse(fx + offset, fy, ring, ring, 0, 0, Math.PI * 2);
    minimapCtx.stroke();
  }
}

/** A site's place in the system frame, to test whether a moon hides it. */
const siteInSystem = new THREE.Vector3();

/**
 * Markers over the places life could begin: the chosen one pulses gold; before life begins, the
 * others show dimmer so the player can compare them.
 * @param {number} w
 * @param {number} h
 * @param {number} dpr
 * @param {number} time
 */
function drawSiteMarker(w, h, dpr, time) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cam = planetCamera.position;
  const p = new THREE.Vector3();
  for (const where of stage ? [site] : sites) {
    const [dx, dy, dz] = where.dir;
    const r = body.radius + (ground.standRadius(dx, dy, dz) - body.radius) * (planetView.relief ?? 1);
    p.set(dx * r, dy * r, dz * r);
    // Hidden on the far side of the globe, or behind a moon passing in front.
    if (dx * (cam.x - p.x) + dy * (cam.y - p.y) + dz * (cam.z - p.z) <= 0) continue;
    const inSystem = siteInSystem.copy(p).applyQuaternion(nav.planetTurn).multiplyScalar(1 / nav.radius).add(nav.framePosition);
    if (systemView.blocks(nav.systemCamera.position, inSystem, nav.framePlanet)) continue;
    p.project(planetCamera);
    if (p.z > 1) continue;
    const sx = (p.x * 0.5 + 0.5) * w;
    const sy = (0.5 - p.y * 0.5) * h;
    if (sx < -50 || sy < -50 || sx > w + 50 || sy > h + 50) continue;
    const chosen = where === site;
    if (chosen) {
      const pulse = (time * 0.6) % 1;
      ctx.strokeStyle = `rgba(255, 224, 138, ${0.9 * (1 - pulse)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 6 + pulse * 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = chosen ? "#ffe08a" : "rgba(255, 255, 255, 0.8)";
    ctx.beginPath();
    ctx.arc(sx, sy, chosen ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
    if (state.transition) continue;
    ctx.font = `${chosen ? 600 : 500} 12px system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    const label = stage?.goal.achieved ? "First multicellular life" : stage ? "Your tide pool" : where.band.label;
    const tw = ctx.measureText(label).width;
    ctx.fillRect(sx + 12, sy - 10, tw + 12, 20);
    ctx.fillStyle = chosen ? "#fff4d6" : "rgba(255, 255, 255, 0.75)";
    ctx.fillText(label, sx + 18, sy);
  }
}

/**
 * The Cell stage's automatic framing zoom for the player's body, and the sense limit below which the camera
 * may not zoom out.
 * @returns {{ framing: number, limit: number }}
 */
function cellFraming() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const slot = stage ? stage.playerSlot : -1;
  // A canvas not laid out yet (a hidden page) has no size to frame against.
  if (!stage || slot < 0 || w <= 0 || h <= 0) return { framing: CELL_ZOOM, limit: cellCamera.minZoom };
  // The body is framed by its size tier, not its exact size, as in Spore: within a tier it visibly swells on
  // screen across generations, and reaching the next tier steps the camera out (with a pull-back, see the
  // "tier" event below).
  const adult = stage.agents.adultRadius[slot];
  // A body of many cells fills more of the view than a cell ever does: it is slimmer, and there is more of it to see.
  const framing = loneCellZoom(adult, SIZE_TIERS, tierOf(SIZE_TIERS, adult), w, h) * (stage.agents.cells[slot] > 1 ? BODY_VIEW : 1);
  return { framing, limit: senseZoomLimit(stage.agents.senseRadius[slot], w, h) };
}

/**
 * Clamp the player's wheel zoom so the camera stops at the sense limit, and scrolling past it builds no hidden
 * slack: zooming back in responds at once.
 * @param {number} userZoom
 */
function clampCellUserZoom(userZoom) {
  const { framing, limit } = cellFraming();
  const lo = Math.max(limit, cellCamera.minZoom, framing / CELL_USER_ZOOM_OUT) / framing;
  const hi = Math.max(lo, Math.min(CELL_USER_ZOOM_MAX, cellCamera.maxZoom / framing));
  return Math.max(lo, Math.min(hi, userZoom));
}

/**
 * @param {number} alpha interpolation within the current tick
 * @param {number} dt seconds since the last frame
 * @param {number} time
 */
function renderCell(alpha, dt, time) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = canvas.width / Math.max(1, w);
  if (!stage || !stageRenderer) return;
  const A = stage.agents;
  const slot = stage.playerSlot;
  if (deathHold) {
    // Stay on the burst a moment before following the cell the player comes back as.
    const follow = Math.min(1, dt * 6);
    cellCamera.x += wrapDelta(deathHold.x - cellCamera.x, stage.width) * follow;
    cellCamera.y += wrapDelta(deathHold.y - cellCamera.y, stage.height) * follow;
  } else if (slot >= 0) {
    // Follow the player's interpolated position across the wrap-around edges.
    const px = A.prevX[slot] + wrapDelta(A.x[slot] - A.prevX[slot], stage.width) * alpha;
    const py = A.prevY[slot] + wrapDelta(A.y[slot] - A.prevY[slot], stage.height) * alpha;
    const follow = Math.min(1, dt * 6);
    cellCamera.x += wrapDelta(px - cellCamera.x, stage.width) * follow;
    cellCamera.y += wrapDelta(py - cellCamera.y, stage.height) * follow;
    // Close in on a small cell and pull back as the body grows, so a big body keeps room around it, as in Spore,
    // but never further out than the player's senses reach.
    // The player's zoom is re-clamped every frame, as senses and size change, so it never runs past the limit.
    cellUserZoom = clampCellUserZoom(cellUserZoom);
    // A milestone's pull-back may go past the senses' limit for a moment: it is a look, not a view to play in.
    const target = cellFraming().framing * cellUserZoom * pullBack(performance.now());
    const clamped = Math.max(cellCamera.minZoom, Math.min(cellCamera.maxZoom, target));
    cellCamera.zoom += (clamped - cellCamera.zoom) * Math.min(1, dt * 1.5);
  }
  cellCamera.x = ((cellCamera.x % stage.width) + stage.width) % stage.width;
  cellCamera.y = ((cellCamera.y % stage.height) + stage.height) % stage.height;
  stageRenderer.draw(underCtx, cellCamera, w, h, dpr, alpha, time, ctx);
  if (!depthStack) {
    depthStack = new DepthStack(deepCanvas);
    depthStack.resize(w, h);
  }
  depthStack.render(stageRenderer, cellCamera, w, h, time, !pool3d);
  if (pool3d) {
    cellPool ??= new CellPoolView(glRenderer);
    cellPool.render(stageRenderer, cellCamera, w, h, time);
  }
  cellHud.update(stage, { speed: SPEEDS[state.speedIndex], autopilot: stage.autopilot, place: placeLabel(), muted: audio.muted });
  sounds?.update(cellCamera, w, h, SPEEDS[state.speedIndex] > 0 && !editorOpen());
}

/** How far the globe is drawn from the middle of the screen, css pixels. */
const aside = { x: 0, y: 0 };
const ray = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

/**
 * The direction from the planet's centre under the pointer, or null off the globe.
 * @param {number} w
 * @param {number} h
 */
function pointedDirection(w, h) {
  pointerNdc.set((pointer.x / w) * 2 - 1, 1 - (pointer.y / h) * 2);
  ray.setFromCamera(pointerNdc, planetCamera);
  const o = ray.ray.origin;
  const d = ray.ray.direction;
  const b = o.dot(d);
  const c = o.lengthSq() - body.radius * body.radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t < 0) return null;
  return o.clone().addScaledVector(d, t).normalize();
}

/**
 * @param {number} time
 * @param {number} dt
 */
function renderPlanet(time, dt) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = canvas.width / Math.max(1, w);
  planetInput.step(dt);
  // Centre the globe in the room the panel leaves beside it.
  const intro = document.getElementById("intro");
  // (A fixed panel has no offsetParent; a hidden one has no client rects.)
  const panelRight = intro && intro.getClientRects().length ? intro.getBoundingClientRect().right : 0;
  const shift = panelRight > 0 && panelRight < w * 0.6 ? panelRight / 2 : 0;
  // Eased, so the globe slides over for the panel when the introduction hands it to the player.
  const [toX, toY] = opening.active ? opening.shift(w, h) : [shift, 0];
  const slide = opening.active ? 1 : 1 - Math.exp(-dt * 2.5);
  aside.x = Math.abs(toX - aside.x) < 0.5 ? toX : aside.x + (toX - aside.x) * slide;
  aside.y = Math.abs(toY - aside.y) < 0.5 ? toY : aside.y + (toY - aside.y) * slide;
  const { x: asideX, y: asideY } = aside;
  const was = planetCamera.view;
  if (asideX !== -(was?.offsetX ?? 0) || asideY !== -(was?.offsetY ?? 0) || was?.fullWidth !== w || was?.fullHeight !== h) {
    if (asideX || asideY) planetCamera.setViewOffset(w, h, -asideX, -asideY, w, h);
    else planetCamera.clearViewOffset();
  }
  command?.follow(dt);
  if (nav.anchor === "planet") planet.update(dt);
  // Planets move on their orbits in space time: the Space stage's once reached, a clock before.
  // Orbits run on their own clock, at the pace of the view (see SpaceNavigator.advance).
  nav.advance(dt);
  nav.update(dt);
  planetTime += dt * PLANET_PACE;
  command?.dress(dt);
  // Eased, so the globe takes on its toy look as the introduction hands it over.
  planetView.toy += (opening.toy - planetView.toy) * (opening.active ? 1 : 1 - Math.exp(-dt * 1.5));
  planetView.uniforms.uParched.value = opening.bare ?? 0;
  planetView.plain = opening.plain;
  renderSpaceLayers(h, dt);
  // The 2D canvas lies over the globe, clear but for the markers.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  document.body.dataset.space = nav.anchor === "planet" && !nav.atHome ? "away" : nav.anchor;
  spacePanel.update(nav, spaceStage);
  if (opening.active) {
    return;
  }
  if (nav.anchor !== "planet") {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    spaceHover = -2;
    if (pointer.inside && !nav.goal) {
      if (nav.anchor === "galaxy") spaceHover = pickStar(nav, pointer.x, pointer.y, w, h);
      else spaceHover = systemView.pick(pointer.x, pointer.y, nav.systemCamera, w, h) ?? -2;
    }
    /** @type {Set<number>} */
    const colonies = new Set();
    for (const c of spaceStage?.colonies ?? []) if (c.star === nav.star) colonies.add(c.planet);
    drawSpaceOverlay(ctx, nav, systemView, {
      w,
      h,
      pointer,
      hovered: spaceHover,
      held: spaceStage?.held ?? null,
      colonies,
      reachable: spaceStage ? (s) => /** @type {SpaceStage} */ (spaceStage).reachable(s) : null,
      raids: spaceStage?.raids.map((r) => ({ star: r.star, seconds: Math.max(0, Math.ceil(r.until - /** @type {SpaceStage} */ (spaceStage).time)), freight: r.route > 0 })),
      level: spaceStage ? (k) => /** @type {SpaceStage} */ (spaceStage).levelAt(nav.star, k) : undefined,
      owner: spaceStage ? (s, k) => /** @type {SpaceStage} */ (spaceStage).empireOf(k < 0 ? /** @type {SpaceStage} */ (spaceStage).rivalAt(s) : /** @type {SpaceStage} */ (spaceStage).ownerOf(s, k)) : undefined,
    });
    command?.overlay(ctx, w, h, dt);
    hud.textContent =
      `${nav.scaleName()} view\n` +
      (nav.anchor === "galaxy"
        ? "drag to pan, right-drag to turn, scroll to zoom, click a star, double-click to fly there"
        : "drag to turn, scroll to zoom, click a world, double-click to fly there") +
      "\n1 planet  2 system  3 galaxy";
    return;
  }
  if (command) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    command.overlay(ctx, w, h, dt);
    return;
  }
  if (nav.atHome) {
    drawSiteMarker(w, h, dpr, time);
    drawMinimap();
  }

  let here = "";
  const d = pointer.inside ? pointedDirection(w, h) : null;
  if (d) {
    const s = ground.climateInto(emptySample(), d.x, d.y, d.z, ground.elevation(d.x, d.y, d.z, 10));
    const { lat } = latLonOf(d.x, d.y, d.z);
    here =
      `${BIOMES[s.biome].label}  ${Math.abs(lat).toFixed(0)}°${lat >= 0 ? "N" : "S"}\n` +
      `elevation ${s.elevation.toFixed(2)}  temp ${s.temperature.toFixed(2)}  moisture ${s.moisture.toFixed(2)}  nutrients ${s.nutrients.toFixed(2)}\n`;
  }
  const loading = planetView.stats().pending > 0 ? "  drawing..." : "";
  const away = nav.atHome ? null : nav.frameWorld;
  hud.textContent =
    (away ? `${away.name}, ${WORLD_TYPES[away.type].label.toLowerCase()}${away.moon ? `, a moon of ${nav.system.planets[splitKey(away.index).planet].name}` : ` of ${nav.system.name}`}\n` : "") +
    here +
    `${scaleName()} view  altitude ${planet.altitude.toFixed(0)}${loading}\n` +
    (away ? "drag to turn the globe, scroll to zoom, 1 home, 2 system, 3 galaxy" : "drag to turn the globe, scroll to zoom, right-drag to tilt, Home for the whole planet");
}

/**
 * Draw space back to front, each scale in its own frame with its own camera: the galaxy, then the star
 * system, then the planet. Each clears only depth, so nearer scales draw over farther ones.
 * @param {number} h css pixels
 * @param {number} dt
 */
function renderSpaceLayers(h, dt) {
  glRenderer.autoClear = false;
  glRenderer.setRenderTarget(null);
  glRenderer.setClearColor(0x000000, 1);
  glRenderer.clear();
  const aspect = planetCanvas.clientWidth / Math.max(1, h);
  if (opening.covered) {
    // Nothing of space is seen; the planet gets its ground ready for when it is.
    const altitude = Math.max(1, planetCamera.position.length() - body.radius);
    planetView.fitClipPlanes(planetCamera, altitude);
    planetView.update(planetCamera, sun, planetTime, altitude);
    opening.renderFilm(glRenderer, systemView, aspect);
    return;
  }
  const viewHeight = h * glRenderer.getPixelRatio();
  const drawSystem = nav.systemLayer;
  galaxyView.update(nav.galaxyCamera, { viewHeight, hideStar: nav.star, hide: drawSystem ? nav.starHidden : 0, focusDist: nav.anchor === "galaxy" ? nav.gal.dist : nav.galaxyCamera.position.distanceTo(nav.starPosition(nav.star)), spin: nav.spin });
  const held = spaceStage ? [...spaceStage.held.keys()] : [];
  // The ring is how far the ship can jump from where it is.
  const ringAt = spaceStage ? spaceStage.ship.star : -1;
  const others = (spaceStage?.empires ?? []).map((e) => ({ stars: e.worlds.map((w) => w.star), hue: e.hue }));
  const hueOf = (/** @type {number} */ id) => spaceStage?.empireOf(id)?.hue ?? 0;
  const routes = spaceStage ? lanes(spaceStage).map((l) => ({ from: l.route.mine.star, to: l.route.theirs.star, hue: hueOf(l.high), ...(l.low ? { by: hueOf(l.low) } : {}) })) : [];
  const wars = spaceStage ? fronts(spaceStage) : [];
  // And how far on the antimatter there is, in a fainter one.
  const farthest = spaceStage ? spaceStage.stats.range + BURN.leap * Math.min(BURN.most, loadsOf(spaceStage.store, "antimatter")) : 0;
  const key = `${held.join(",")}|${ringAt}|${spaceStage?.stats.range}|${farthest}|${others.map((o) => o.stars.join(",")).join("|")}|${routes.map((r) => `${r.from}-${r.to}`).join()}|${wars.map((r) => `${r.from}-${r.to}`).join()}`;
  if (key !== empireKey) {
    empireKey = key;
    galaxyView.setEmpire(spaceStage ? { stars: held, range: spaceStage.stats.range, far: farthest, ringAt, others, routes, fronts: wars } : null);
  }
  galaxyView.render(glRenderer, nav.galaxyCamera);
  // Worlds near the camera are drawn whole, each by its own planet renderer; the rest of the system (small
  // globes, the star, orbits) is drawn between them, farthest first. Layers share no depth (their units
  // differ by orders of magnitude), but worlds never overlap, so ordering by distance is exact.
  const whole = drawSystem || nav.planetLayer ? wholeWorlds() : [];
  if (drawSystem) {
    glRenderer.clearDepth();
    /** @type {Map<number, THREE.Texture>} */
    const pictures = new Map();
    for (const entry of worldViews.values()) if (entry.star === nav.star) pictures.set(entry.index, entry.texture);
    systemView.setSystem(systemOf(galaxy, nav.star), pictures, command?.changedIn(nav.star));
    /** @type {Set<number>} */
    const colonies = new Set();
    for (const c of spaceStage?.colonies ?? []) if (c.star === nav.star) colonies.add(c.planet);
    systemView.update(nav.time, nav.systemCamera, {
      hidden: new Set([...whole.map((e) => e.index), ...(opening.covers ? [nav.homePlanet] : [])]),
      ...opening.systemLook,
      selected: nav.anchor === "system" ? nav.selectedPlanet : -1,
      colonies,
      sun,
      viewHeight: h,
      // How close the view is to a world: at the planet, fully; across the system, not at all.
      close: nav.anchor === "planet" ? 1 : nav.anchor === "system" ? 1 - THREE.MathUtils.smoothstep(Math.log(nav.sys.dist), Math.log(15), Math.log(120)) : 0,
    });
  }
  let far = Infinity;
  for (const entry of whole) {
    if (drawSystem) systemView.render(glRenderer, nav.systemCamera, entry.dist, far);
    if (entry === frameView) {
      const altitude = nav.anchor === "planet" ? planet.altitude : Math.max(1, planetCamera.position.length() - body.radius);
      planetView.fitClipPlanes(planetCamera, altitude);
      planetView.update(planetCamera, sun, planetTime, altitude);
      if (!opening.covers) planetView.render(glRenderer, planetCamera, { layered: true });
    } else {
      const turn = systemView.turnOf(entry.index);
      const at = systemView.positionOf(entry.index);
      if (!turn || !at) continue;
      aimWorldView(entry, turn, at);
      entry.view.render(glRenderer, entry.camera, { layered: true });
    }
    glRenderer.clearDepth();
    far = entry.dist;
  }
  if (drawSystem) systemView.render(glRenderer, nav.systemCamera, 0, far);
  opening.renderFilm(glRenderer, systemView, aspect);
  command?.renderFar(glRenderer, dt);
}

let accumulator = 0;
let last = performance.now();
/**
 * Advance and draw one frame.
 * @param {number} now milliseconds, as requestAnimationFrame gives
 */
function step(now) {
  const dt = Math.max(0, Math.min(0.25, (now - last) / 1000));
  last = now;
  // The yard covers everything and draws itself: the game under it waits.
  if (shipEditor?.isOpen) return updateMusic();
  // While one speaks with another species time stands still, and the last picture stays behind the panel.
  if (contact?.isOpen) return updateMusic();
  advanceTransition(now);
  if (state.mode === "cell" && stage && !state.transition) {
    // Autopilot settles a design still waiting, by chance.
    if (stage.autopilot && stage.design) {
      closeEditors();
      stage.chooseRandomDesign();
    }
    if (stage.design && !editorOpen()) creator.open(stage.design);
    const slot = stage.playerSlot;
    if (deathHold && stage.time >= deathHold.until) {
      for (const event of deathHold.events) cellHud.announce(event);
      deathHold = null;
    }
    if (slot >= 0 && !deathHold) {
      const [sx, sy] = cellCamera.worldToScreen(
        cellCamera.x + wrapDelta(stage.agents.x[slot] - cellCamera.x, stage.width),
        cellCamera.y + wrapDelta(stage.agents.y[slot] - cellCamera.y, stage.height),
        canvas.clientWidth,
        canvas.clientHeight,
      );
      Object.assign(stage.input, controls.steer(sx, sy));
    } else {
      // No cell to steer while coming back: nothing carries over to the next one.
      Object.assign(stage.input, { x: 0, y: 0, active: false, sprint: false });
    }
    cellHud.showSprint(stage.input.active && stage.input.sprint);
    accumulator += dt * SPEEDS[state.speedIndex];
    let ticks = 0;
    while (accumulator >= TICK && ticks < MAX_TICKS_PER_FRAME) {
      if (!stage.tick(TICK)) {
        accumulator = 0;
        break;
      }
      accumulator -= TICK;
      ticks++;
    }
    if (ticks === MAX_TICKS_PER_FRAME) accumulator = 0;
    for (const event of stage.events.splice(0)) {
      if (event.type === "player-died") {
        deathHold = { x: event.x, y: event.y, until: stage.time + DEATH_HOLD, events: [] };
        controls.reset();
      }
      // News of what the player comes back as waits until the camera leaves the burst.
      if (deathHold) deathHold.events.push(event);
      else cellHud.announce(event);
      sounds?.onEvent(event);
      if (event.type === "tier" || event.type === "multicellular") {
        music.swell();
        pullAt = performance.now();
        pullTo = event.type === "multicellular" ? LEAN_IN : PULL_DEPTH;
      }
      if (event.type === "creature-ready") celebrateOrganism(event.size, event.generation);
    }
    // A player always comes back (see ensurePlayer); only a pool too full for a spore leaves none.
    if (stage.playerId === 0) stage.adoptClosest(stage.lastPlayerGenome);
    if (performance.now() - lastAutosave > AUTOSAVE_EVERY * 1000) autosave();
  }
  if (spaceStage && state.mode === "planet") {
    command?.steer(dt);
    spaceAccumulator += dt;
    let ticks = 0;
    while (spaceAccumulator >= TICK && ticks++ < MAX_TICKS_PER_FRAME) {
      spaceStage.tick(TICK);
      spaceAccumulator -= TICK;
    }
  }
  if (state.mode === "cell") renderCell(Math.min(1, accumulator / TICK), dt, now / 1000);
  else renderPlanet(now / 1000, dt);
  updateMusic();
}

/** @param {number} now */
function frame(now) {
  step(now);
  requestAnimationFrame(frame);
}
updateSitePanel();
const asked = jumpFromQuery(params);
if (asked) {
  // The jump panel opens set to the link's spec.
  new DevJump(document.createElement("div"), jumpHandlers).set(asked);
  jumpTo(asked);
}
// `?title=0` opens the planet itself, for play-tests and automated checks.
else if (params.get("title") !== "0") {
  // Dark from the very first frame, not fading to it.
  fade.style.transition = "none";
  fade.classList.add("on");
  void fade.offsetWidth;
  fade.style.transition = "";
  opening.openTitle();
}
// Browsers only start sound from a user gesture, so the first press or key anywhere starts it: turning the
// globe is enough to hear the planet's music.
const wake = () => audio.start();
// Every press asks again: a browser may refuse the first, or put sound to sleep later (it costs nothing while it runs).
window.addEventListener("pointerdown", wake);
window.addEventListener("keydown", wake);
requestAnimationFrame(frame);

/** Debug hook for automated checks and E2E inspection. */
/** @type {any} */ (window).__evolve = {
  state,
  planet,
  planetCamera,
  get planetView() {
    return planetView;
  },
  nav,
  galaxyView,
  systemView,
  worldViews,
  get galaxy() {
    return galaxy;
  },
  get spaceStage() {
    return spaceStage;
  },
  get command() {
    return command;
  },
  get shipEditor() {
    return shipEditor;
  },
  get contact() {
    return contact;
  },
  cellCamera,
  creator,
  audio,
  music,
  controls,
  get world() {
    return world;
  },
  get site() {
    return site;
  },
  get stage() {
    return stage;
  },
  get cellRenderer() {
    return stageRenderer;
  },
  get cellPool() {
    return cellPool;
  },
  get depthStack() {
    return depthStack;
  },
  /**
   * Hold the Cell stage's view at a depth step (0 Tiny to 5 Body; see `DEPTH_STEPS`), to play-test the
   * descent; null follows the line again.
   * @param {number | null} step
   */
  depth(step) {
    if (stageRenderer) stageRenderer.descent.hold = step;
  },
  /**
   * Turn the depth layers on or off in the running pool (`CellStage.depthLayers`; `?depth=1` starts with
   * them on), to compare the two in one play-test. Returns the setting now.
   * @param {boolean} on
   */
  layers(on) {
    if (stage) stage.depthLayers = !!on;
    return stage?.depthLayers ?? false;
  },
  generate,
  dive,
  surface,
  menu,
  saveGame,
  loadGame,
  jump: jumpTo,
  opening,
  toTitle,
  get landfall() {
    return landfall;
  },
  leavePool,
  /**
   * Run frames by hand (for automated checks while the page is hidden and animation frames stop).
   * @param {number} seconds
   * @param {number} [fps]
   */
  advance(seconds, fps = 60) {
    for (let k = 0; k < seconds * fps; k++) step(last + 1000 / fps);
  },
  TICK_RATE,
};
