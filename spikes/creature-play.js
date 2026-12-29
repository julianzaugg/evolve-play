// @ts-check
// Playing a creature: the real `CreatureStage`, from the creature's own height. One hatches in a nest beside its parents,
// eats, runs, bites, calls, breeds and dies, and goes on as its kin. The nearest creatures have their real bodies
// (`CreatureCast`), the rest are plain (`CreatureCrowd`), on the planet's own ground with its plants, rocks and water
// (`PlanetStage`). `?seed=a&eats=meat&fps=1`, `&planet=0` for plain ground, `&try=grab` to begin grown with things to take
// hold of set out round one, `&try=tools` for a line with hands beside a stick and a fruit tree, `&try=brood` to go straight to shaping a new body for one's kind; `?line=1` plays the line last
// brought out of the pool (`landfall-screen.js`), on its own world. Hook: `window.__play`.

import * as THREE from "three";
import { AudioEngine } from "../src/audio/engine.js";
import { ShapingSounds } from "../src/audio/shaping-sounds.js";
import { CreatureMusic } from "../src/audio/creature-music.js";
import { CreatureSounds } from "../src/audio/creature-sounds.js";
import { ClassicKit } from "../src/audio/creature-kit-classic.js";
import { ModelledKit } from "../src/audio/creature-kit-modelled.js";
import { DEATH, DO } from "../src/core/stages/creature-agents.js";
import { COURT_WITHIN, canCourt, differences, goOnAs, traitsOf } from "../src/core/stages/creature-courting.js";
import { companion, followers, mostFollowers } from "../src/core/stages/creature-company.js";
import { PRESET } from "../src/core/anatomy/presets.js";
import { YOUNG } from "../src/core/stages/creature-nests.js";
import { AWARE, dangersTo } from "../src/core/stages/creature-person.js";
import { STEPS, lineOf, stepOf } from "../src/core/stages/creature-steps.js";
import { TOOL, TOOL_NAMES, canUse, thingInReach, useOf } from "../src/core/stages/creature-tools.js";
import { FRUIT } from "../src/core/stages/creature-forage.js";
import { CreatureHud } from "../src/ui/creature/creature-hud.js";
import { CreatureMap } from "../src/ui/creature/creature-map.js";
import { KIN2 } from "../src/core/stages/creature-mind.js";
import { HOLDS, canMove, carcassInReach, creatureInReach, hangs, mouthFull } from "../src/core/stages/creature-grips.js";
import { bestPlants, bestPrey, nearestCarcass, preyAbout, WORTH } from "../src/core/stages/creature-senses.js";
import { CAPACITY, CREATURE_TICK } from "../src/core/stages/creature.js";
import { setAuthoredEnabled } from "../src/render/3d/authored-select.js";
import { CreatureActing } from "../src/render/creature/acting.js";
import { CreatureCast } from "../src/render/3d/creature-cast.js";
import { CreatureCrowd } from "../src/render/3d/creature-crowd.js";
import { CreatureEffects } from "../src/render/3d/creature-effects.js";
import { CreatureFoodSigns } from "../src/render/3d/creature-food-signs.js";
import { CreaturePatch } from "../src/render/3d/creature-patch.js";
import { CreatureCountry } from "../src/render/3d/creature-country.js";
import { PlanetStage } from "../src/render/3d/planet-stage.js";
import { useRigblockFrames } from "../src/render/3d/rigblocks.js";
import { awaitHatching, awaitKin, youngestOf } from "../src/core/stages/creature-start.js";
import { ANATOMY_LENGTH } from "../src/core/anatomy/genes.js";
import { GENE_COUNT } from "../src/core/genome.js";
import { keepLine, keptLine } from "../src/ui/line-store.js";
import { broodReady } from "./shared/brood-ready.js";
import { handThem, withHands } from "./shared/tool-ground.js";
import { setOut } from "./shared/grab-ground.js";
import { BroodScreen, chip } from "../src/ui/brood-screen.js";
import { stageOf } from "../tools/creature-metrics.js";

/** @typedef {import("../src/core/stages/creature.js").CreatureStage} CreatureStage */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const params = new URLSearchParams(location.search);
/** Begin grown, with a carcass and creatures small and big close by. */
const grabbing = params.get("try") === "grab";
/** Begin grown, with a clutch just laid and the new body to be shaped. */
const brooded = params.get("try") === "brood";
/** Begin grown, of a line that has hands and nearly the wits for a tribe, with a stick and a fruit tree close by. */
const handed = params.get("try") === "tools";
/** The line brought out of the pool, if it is that one that is played. */
const mine = params.get("line") === "1" ? keptLine(GENE_COUNT, ANATOMY_LENGTH) : null;
const meat = params.get("eats") === "meat";
/** A world where one of that diet hatches soon, with others about. */
const FIRST = meat ? "c" : "b";
let seed = mine?.seed ?? (params.get("seed") || FIRST);
/** The home world's kind. */
const world = mine?.world ?? params.get("world") ?? "earthlike";
/** Bodies drawn whole. */
const CAST = Number(params.get("cast") ?? 12);

// ---- Scene ----
const canvas = /** @type {HTMLCanvasElement} */ ($("view"));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
/** Pixels drawn for each of the page's: it starts middling and is fitted to what the machine keeps up with (`fit`). */
let sharp = Math.min(1.5, devicePixelRatio || 1);
renderer.setPixelRatio(sharp);
renderer.toneMapping = THREE.LinearToneMapping;
/** Eyes used to the shade under trees. */
renderer.toneMappingExposure = 1.75;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Drawn afresh every other frame: the parts are most of the triangles, and the eye does not miss it.
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 400);
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6d7650, 0.95));
const sun = new THREE.DirectionalLight(0xfff0d8, 1.55);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
/** How far round the eye the creatures' shadows reach, metres, and how far off their sun stands. */
const SHADED = 12;
const SUN_OFF = 46;
for (const [k, v] of /** @type {const} */ ([["left", -SHADED], ["right", SHADED], ["top", SHADED], ["bottom", -SHADED]])) sun.shadow.camera[k] = v;
sun.shadow.camera.near = SUN_OFF - 20;
sun.shadow.camera.far = SUN_OFF + 20;
// Kept to about a centimetre: the smallest stand on legs of ten, and with a shadow further off than that they seem to float.
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.008;
scene.add(sun, sun.target);

setAuthoredEnabled(false);
/** Worlds tried for a nest of the diet asked for: meat eaters are born in some of them only. */
const WORLDS = 10;
/** @returns {CreatureStage} the world with the line from the pool on it */
const ashore = () => stageOf(seed, { world, own: mine?.founder, near: mine?.near });
let stage = mine ? ashore() : stageOf(seed, { world, own: handed ? withHands() : undefined });
let first = mine ? awaitKin(stage, 0) : handed ? youngestOf(stage, 0) : awaitHatching(stage, { meat });
if (handed) handThem(stage, first);
if (mine && !first) {
  // None hatched in time: one goes on as the youngest of those that came ashore.
  stage = ashore();
  first = youngestOf(stage, 0);
}
for (let k = 2; !mine && !handed && !first && k <= WORLDS; k++) {
  $("text").textContent = `Looking for a nest of ${meat ? "meat" : "plant"} eaters: world ${k}...`;
  // Let the page show it.
  await new Promise((done) => setTimeout(done, 30));
  seed = `${params.get("seed") || FIRST}-${k}`;
  stage = stageOf(seed, { world });
  first = awaitHatching(stage, { meat });
}
if (!mine && seed !== params.get("seed")) {
  // The address is the world played, so it can be come back to.
  const u = new URL(location.href);
  u.searchParams.set("seed", seed);
  history.replaceState(null, "", u);
}
const A = stage.agents;
/** The planet itself under the creatures, or null for plain stand-in ground. */
const planet = params.get("planet") === "0" ? null : new PlanetStage(stage, seed, scene);
if (!planet) scene.background = new THREE.Color(0xa9cfe0);
const patch = new CreaturePatch(scene, stage, { airy: false, on: planet ? planet.standAt : null });
const { standAt, half } = patch;
/** Its open country: grass, flowers, fruit. */
const country = planet ? new CreatureCountry(stage, planet, scene, standAt) : null;
const crowd = new CreatureCrowd(CAPACITY);
crowd.mesh.receiveShadow = true;
scene.add(crowd.mesh);
const cast = new CreatureCast(scene, CAST);
// They wade and swim where there is water, on the real planet.
if (planet) cast.depthAt = crowd.depthAt = planet.depthAt;
/** What they do with each other, and feel. */
/** Seconds since a person's creature last ate: it eats with its hands, and sets its tool down by it to do so. */
let ate = 99;
cast.toolOf = (i) => (A.id[i] === stage.playerId && ate < 0.9 ? "" : TOOL_NAMES[A.tool[i]] ?? "");
const acting = new CreatureActing(stage, (a, b, what) => cast.meet(a, b, what));
cast.partOf = (i) => acting.partOf(i);
const effects = new CreatureEffects(scene, standAt, half);
const foodSigns = new CreatureFoodSigns(scene, stage, standAt, half);
const engine = new AudioEngine();
const newSounds = new URLSearchParams(location.search).get("sound") !== "old";
const kit = () => (newSounds ? new ModelledKit(engine) : new ClassicKit(engine));
const sounds = new CreatureSounds(engine, stage, kit());
sounds.prepare();
const music = new CreatureMusic(engine, seed);
/** Keep the music to the moment; it steps back while the world waits. @param {boolean} live */
function score(live) {
  const i = stage.slotOf(stage.playerId);
  const deep = i >= 0 ? stage.ground.depthAt(A.x[i], A.y[i]) : 0;
  music.update({
    danger: live ? signs.now.danger : 0,
    growth: i >= 0 ? A.growth[i] : 0,
    followers: i >= 0 ? followers(A, i) : 0,
    swimming: i >= 0 && deep > A.tall[i] * A.size[i] * 0.7,
    quiet: !live,
  });
}

// ---- The one played ----
let playing = false;
let paused = false;
/** What was last said in the middle of the screen, until when. */
let newsUntil = 0;
let clock = 0;
let hurt = 0;
/** Darkness between one life and the next, seconds left of it. */
let dark = 0;
let lastHealth = 1;
/** Where one looks, on the chart: it glides from one body to the next. */
const eye = { x: half, y: half, h: 0, size: 0.5, ready: false };
const cam = { yaw: 0, pitch: 0.3, zoom: 1, idle: 9, dist: 4, nook: 0 };

/** @param {string} big @param {string} [small] @param {number} [seconds] */
function tell(big, small = "", seconds = 4) {
  $("news").innerHTML = "";
  $("news").append(big);
  if (small) {
    const s = document.createElement("small");
    s.textContent = small;
    $("news").append(s);
  }
  newsUntil = clock + seconds;
}

// ---- Input ----
const keys = new Set();
const tapped = new Set();
const HELD = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "Space", "ShiftLeft", "ShiftRight", "Tab"];
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || brooding) return;
  engine.start();
  if (!playing) {
    if (e.code === "Enter" && !$("begin").hidden) $("begin").click();
    return;
  }
  if (HELD.includes(e.code)) e.preventDefault();
  if (e.code === "Tab") return hud.showLine(hud.line.hidden);
  if (e.code === "Escape" && !hud.line.hidden) return hud.showLine(false);
  if (e.code === "KeyP" || e.code === "Escape") return pause(!paused);
  if (!e.repeat) tapped.add(e.code);
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
document.addEventListener("visibilitychange", () => engine.setHidden(document.hidden));
let dragging = false;
canvas.addEventListener("pointerdown", (e) => {
  engine.start();
  dragging = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  cam.yaw -= e.movementX * 0.005;
  cam.pitch = Math.max(-0.05, Math.min(1.25, cam.pitch + e.movementY * 0.004));
  cam.idle = 0;
});
for (const k of /** @type {const} */ (["pointerup", "pointercancel"])) canvas.addEventListener(k, () => (dragging = false));
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  cam.zoom = Math.max(0.5, Math.min(4, cam.zoom * Math.exp(e.deltaY * 0.0012)));
}, { passive: false });

/** @param {boolean} on */
function pause(on) {
  paused = on;
  $("pause").innerHTML = SIGNS[on ? "play" : "pause"];
  $("pause").title = on ? "Go on (P)" : "Pause (P)";
  if (on) tell("Paused", "P to go on", 1e9);
  else newsUntil = 0;
}
$("pause").onclick = () => {
  pause(!paused);
  $("pause").blur();
};
$("mute").onclick = () => {
  engine.start();
  engine.setMuted(!engine.muted);
  sayMute();
  $("mute").blur();
};
/** The buttons in the corner. */
const SIGNS = {
  pause: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M7 3.5l13 8.5-13 8.5z"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 9h4l5-4.5v15L7 15H3z"/><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/><path d="M18 6a9 9 0 0 1 0 12"/></g></svg>',
  mute: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 9h4l5-4.5v15L7 15H3z"/><path stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
};
const sayMute = () => {
  $("mute").innerHTML = SIGNS[engine.muted ? "mute" : "sound"];
  $("mute").title = engine.muted ? "Sound is off" : "Sound is on";
};
sayMute();
$("pause").innerHTML = SIGNS.pause;
$("pause").title = "Pause (P)";

const wrap = (/** @type {number} */ a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** The square of food it eats from: that of fruit it can pick first. @param {number} i */
function eatFrom(i) {
  const k = fruitHere(i);
  const { forage: F } = stage.food;
  return k >= 0 && F ? stage.food.cellAt(F.x[k], F.y[k]) : foodSigns.within(i);
}
/** The keys, seen from behind the creature, as what it is asked to do. */
function ask() {
  const on = (/** @type {string[]} */ ...k) => k.some((q) => keys.has(q) || tapped.has(q));
  const ahead = (on("KeyW", "ArrowUp") ? 1 : 0) - (on("KeyS", "ArrowDown") ? 1 : 0);
  const left = (on("KeyA", "ArrowLeft") ? 1 : 0) - (on("KeyD", "ArrowRight") ? 1 : 0);
  const i = stage.slotOf(stage.playerId);
  const goes = ahead !== 0 || left !== 0;
  const steer = goes && i >= 0 ? Math.max(-1, Math.min(1, wrap(cam.yaw + Math.atan2(left, ahead) - A.heading[i]) / 1.2)) : 0;
  Object.assign(stage.input, {
    throttle: goes ? 1 : 0, steer, sprint: on("ShiftLeft", "ShiftRight"), eat: on("KeyF"), from: i >= 0 && on("KeyF") ? eatFrom(i) : -1, bite: on("Space"), call: on("KeyC"), court: on("KeyE") ? suitors.pick : 0,
    hold: tapped.has("KeyV"), toward: goes ? cam.yaw + Math.atan2(left, ahead) : undefined,
    nest: on("KeyN"), give: on("KeyG"), greet: on("KeyR"), show: on("KeyX"), use: on("KeyT"),
  });
  tapped.clear();
}

// ---- What one can do ----
const hud = new CreatureHud($("hud"), [
  { key: "F", code: "KeyF", label: "Eat", sign: "leaf" }, { key: "Space", code: "Space", label: "Bite", sign: "bite" }, { key: "V", code: "KeyV", label: "Hold", sign: "hold" },
  { key: "T", code: "KeyT", label: "Use", sign: "use" }, { key: "C", code: "KeyC", label: "Call", sign: "call" }, { key: "E", code: "KeyE", label: "Court", sign: "court" },
  { key: "R", code: "KeyR", label: "Greet", sign: "greet" }, { key: "X", code: "KeyX", label: "Puff up", sign: "puff" }, { key: "G", code: "KeyG", label: "Feed", sign: "feed" },
  { key: "N", code: "KeyN", label: "Nest", sign: "nest" }, { key: "Q", code: "KeyQ", label: "Sniff", sign: "sniff" },
], (code, down) => {
  engine.start();
  if (!playing || brooding) return;
  if (down) keys.add(code), tapped.add(code);
  else keys.delete(code);
});
const map = new CreatureMap(hud.map, stage, { land: country ? `#${country.mapColour}` : "#8fae5a", wild: "#4d6e4a", water: "#4fa3b8", tree: "#3f7440" });

/** What is about the creature that matters to it. @param {number} i */
function around(i) {
  const sees = Math.max(12, A.sight[i]);
  const out = { mate: -1, prey: -1, greet: -1, young: -1, grown: -1, carcass: -1, plants: -1, /** @type {ReturnType<typeof dangersTo>} */ dangers: dangersTo(stage, i), /** @type {number[]} */ hunters: [] };
  let [md, pd, gd] = [Infinity, Infinity, Infinity];
  const ready = stage.isReady(i);
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i) continue;
    const d = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]);
    if (d > 60) continue;
    const touch = d - A.radius[i] - A.radius[j];
    if (A.unlike(i, j) < KIN2) {
      if (ready && d < sees && d < md && stage.isReady(j)) [md, out.mate] = [d, j];
      if (touch < 4 && A.growth[j] > 0.9 && !A.leader[j] && d < gd) [gd, out.greet] = [d, j];
      if (A.homeId[j] === A.homeId[i] && A.homeId[i]) {
        if (A.growth[i] >= YOUNG && touch < 2.5 && A.growth[j] < YOUNG && A.energy[j] < A.store[j] * (A.doing[i] === DO.feed ? 0.95 : 0.6)) out.young = j;
        if (A.growth[j] > 0.9 && d < 20) out.grown = j;
      }
    } else {
      if (touch < 0.5 && touch < pd) [pd, out.prey] = [touch, j];
    }
  }
  for (const d of out.dangers) if (d.aware >= AWARE.stalks) out.hunters.push(d.at);
  out.carcass = carcassInReach(stage, i);
  out.plants = mouthFull(A, i) ? -1 : foodSigns.within(i);
  return out;
}

/** The fruit it could pick where it stands, or -1. @param {number} i */
const fruitHere = (i) => (A.plant[i] < 0.2 || mouthFull(A, i) ? -1 : stage.food.forage?.near(A.x[i], A.y[i], A.radius[i], A.reach[i] * A.size[i]) ?? -1);
/** Whether there is something under its nose it lives on. @param {number} i @param {ReturnType<typeof around>} near */
const foodHere = (i, near) => near.plants >= 0 || fruitHere(i) >= 0 || (near.carcass >= 0 && A.meat[i] >= 0.2);

/** Ready ones of its own kind about it, nearest first, and the one it would court. */
const suitors = { /** @type {{ j: number, id: number, far: number, touch: number }[]} */ all: [], pick: 0, wait: 0, carded: 0 };
/** What each creature met is like, by id. @type {Map<number, import("../src/core/stages/creature-courting.js").Traits>} */
const known = new Map();
/** @param {number} i */
function traits(i) {
  let t = known.get(A.id[i]);
  if (!t) {
    if (known.size > 200) known.clear();
    known.set(A.id[i], (t = traitsOf({ genome: A.genomeOf(i), anatomy: A.anatomyOf(i) })));
  }
  return t;
}
/** @param {number} i @param {number} dt */
function findSuitors(i, dt) {
  if ((suitors.wait -= dt) <= 0) {
    suitors.wait = 0.4;
    suitors.all = [];
    if (stage.isReady(i)) for (let j = 0; j < A.highWater; j++) if (A.alive[j] && Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) < 30 && canCourt(stage, i, j)) suitors.all.push({ j, id: A.id[j], far: 0, touch: 0 });
  }
  suitors.all = suitors.all.filter((q) => A.alive[q.j] && A.id[q.j] === q.id);
  let best = Infinity;
  suitors.pick = 0;
  for (const q of suitors.all) {
    const [dx, dy] = [A.x[q.j] - A.x[i], A.y[q.j] - A.y[i]];
    q.far = Math.hypot(dx, dy);
    q.touch = q.far - A.radius[i] - A.radius[q.j];
    // The one looked at, among those close by.
    const aside = Math.abs(wrap(Math.atan2(dy, dx) - cam.yaw));
    if (q.far < 6 && q.far + aside * 1.5 < best) [best, suitors.pick] = [q.far + aside * 1.5, q.id];
  }
  suitors.all.sort((a, b) => a.far - b.far);
}

/** The meal it is shown the way to: chosen now and then, and kept to while it lasts. */
const meal = { kind: "", x: 0, y: 0, far: 0, at: -1, id: 0, wait: 0, fruit: false };
/** @param {number} i @param {number} dt */
function chooseMeal(i, dt) {
  const eats = A.meat[i] > A.plant[i];
  if (meal.kind === "prey") {
    const j = stage.slotOf(meal.id);
    if (j < 0) meal.wait = 0;
    else [meal.x, meal.y] = [A.x[j], A.y[j]];
  } else if (meal.kind === "plants" && stage.food.stockAt(meal.at, A.reach[i] * A.size[i], A.digests[i]) < WORTH) meal.wait = 0;
  else if (meal.kind === "carcass" && stage.carcasses.energy[meal.at] <= 0) meal.wait = 0;
  // The bush it was shown is bare by now.
  if (meal.fruit && meal.kind === "plants" && stage.food.fruitAt(meal.at, A.reach[i] * A.size[i]) < 20) meal.wait = 0;
  meal.far = Math.hypot(meal.x - A.x[i], meal.y - A.y[i]);
  if ((meal.wait -= dt) > 0) return;
  meal.wait = 2.5;
  const dead = nearestCarcass(stage, i);
  const plants = bestPlants(stage, i);
  // The young do not hunt: their kin bring them what they need.
  const prey = eats && A.growth[i] >= YOUNG ? bestPrey(stage, i, meal.id) : null;
  const best = eats ? dead ?? prey ?? plants : plants ?? dead;
  meal.kind = !best ? "" : best === dead ? "carcass" : best === prey ? "prey" : "plants";
  if (!best) return;
  Object.assign(meal, best, { id: best === prey ? A.id[best.at] : 0 });
  meal.fruit = false;
  if (best === plants) {
    const reach = A.reach[i] * A.size[i];
    const { forage: F } = stage.food;
    const k = F && stage.food.fruitAt(best.at, reach) > 60 ? F.at(best.at) : -1;
    const q = foodSigns.bestIn(best.at, reach);
    if (F && k >= 0) [meal.x, meal.y, meal.fruit] = [F.x[k], F.y[k], true];
    else if (q) [meal.x, meal.y] = [q.x, q.y];
  }
}
/** Nose down (Q held): lights over what it can eat close by, and marks over every animal it could bring down. */
const sniffing = () => playing && keys.has("KeyQ");
/** The meal shown, in words. */
const mealName = () => (meal.kind === "plants" ? (meal.fruit ? "fruit" : "leaves") : meal.kind);
/** Its icon. */
const mealSign = () => (meal.kind === "plants" ? (meal.fruit ? "berry" : "leaf") : meal.kind === "carcass" ? "meat" : "paw");

/** How it stands with what it holds, or what holds it. @param {number} i @param {ReturnType<typeof around>} near @returns {[string, string] | null} */
function gripped(i, near) {
  if (A.heldBy[i]) return [A.aloft[i] ? "You are carried off! Bite (Space) and struggle (W A S D)" : "Something has hold of you! Bite back (Space), or pull away", "Space"];
  if (A.holds[i] === HOLDS.creature) {
    if (A.lifts[i]) return ["You have it: bite (Space), or carry it off", "Space"];
    return [A.breath[i] < 0.3 ? "Your grip is failing: bite (Space), or let go (V)" : "Hold on: bite (Space), or pull it along", "Space"];
  }
  if (A.holds[i] !== HOLDS.carcass) return null;
  const c = A.held[i];
  const home = stage.nests.homeOf(stage, i);
  const far = home < 0 ? Infinity : Math.hypot(stage.nests.x[home] - A.x[i], stage.nests.y[home] - A.y[i]);
  const eats = A.meat[i] >= 0.2;
  if (canMove(stage, i, c) === "heavy") return eats ? ["Too heavy to drag: eat some of it first (F)", "F"] : ["Too heavy to drag: let go (V)", "V"];
  if (eats && far < 6 && near.young >= 0) return ["Home: let go (V), and your young can eat", "V"];
  if (eats && home >= 0 && stage.nests.brood[home] > 0 && far < 80) return [`Take it to your young: home is ${Math.round(far)} m off`, ""];
  return [A.lifts[i] ? "You carry it: let go with V" : "You drag it, slowly: let go with V", ""];
}

/** @typedef {{ sign: string, title: string, text?: string, mood?: "" | "warn" | "bad", key?: string }} Advice */

/** The one thing worth doing now, or null. @param {number} i @param {ReturnType<typeof around>} near @returns {Advice | null} */
function advise(i, near) {
  const full = A.energy[i] / A.store[i];
  const young = A.growth[i] < YOUNG;
  const grip = gripped(i, near);
  if (grip) return { sign: "hold", title: grip[0].split(": ")[0], text: grip[0].split(": ")[1], key: grip[1], mood: A.heldBy[i] ? "bad" : "" };
  const home = stage.nests.homeOf(stage, i);
  const worst = near.dangers[0];
  const armed = A.tool[i] === TOOL.stone && useOf(stage, i).does === "throw";
  if (worst && worst.aware >= AWARE.stalks) {
    const chased = worst.aware === AWARE.chases;
    if (A.hidden[i] > 0.45) return { sign: "hide", title: "Hidden", text: "Keep still until it has gone", mood: "warn" };
    const hide = refuge.far < 9 ? "into the leaves by the mark, and keep still" : young ? "to your kin" : "and do not stop";
    if (armed) return { sign: "stone", title: chased ? "Throw it!" : "Something creeps up", text: "Your stone will wind it (T)", mood: "bad", key: "T" };
    if (chased) return { sign: "run", title: "Run!", text: `Hold Shift, ${hide}`, mood: "bad", key: young ? "" : "X" };
    return { sign: "alarm", title: "Something is creeping up on you", text: `Slip away ${refuge.far < 9 ? "into the leaves by the mark" : "before it is near"}`, mood: "warn" };
  }
  if (A.carrying[i]) return { sign: "nest", title: "You carry eggs", text: home >= 0 ? "Take them home, or make a nest here" : "Make a nest for them here", key: "N" };
  const food = foodHere(i, near);
  const hungry = full < 0.45;
  // Grass is everywhere, and slow: what is worth the walk is fruit.
  const better = food && near.carcass < 0 && fruitHere(i) < 0 && meal.kind === "plants" && meal.fruit && meal.far < 30;
  /** @type {"" | "warn"} */
  const mood = full < 0.25 ? "warn" : "";
  if (hungry) {
    if (better) return { sign: "berry", title: "Find fruit", text: `By the mark, ${Math.round(meal.far)} m. Grass will do, but it is slow (F)`, key: "F", mood };
    if (food) return { sign: near.carcass >= 0 ? "meat" : fruitHere(i) >= 0 ? "berry" : "leaf", title: "Eat", text: "Hold F until you are full", key: "F", mood };
    // A hunter's kin range far and are often hungry themselves: its young live on what they find dead, and are fed now and then.
    if (young && A.meat[i] > A.plant[i] && meal.kind === "carcass") return { sign: "meat", title: "Find the carcass", text: "Follow the mark, or cry for your kin (C)", mood };
    if (young && home >= 0) return A.callWait[i] <= 0 ? { sign: "call", title: "Cry for food", text: "Your kin will bring it to you", key: "C", mood } : { sign: "hungry", title: heardBy(i) ? "They have heard you" : "Nobody heard you", text: heardBy(i) ? "Stay where you are" : "Look for something yourself", mood };
    if (meal.kind === "prey") return meal.far < 3 ? { sign: "bite", title: "Bite!", key: "Space" } : meal.far < 14 ? { sign: "run", title: "Run it down", text: "Shift to sprint, then bite", key: "Space" } : { sign: "paw", title: "Hunt", text: "Creep up on the one marked", mood };
    if (meal.kind === "carcass") return { sign: "meat", title: "Find the carcass", text: "You smell something dead: follow the mark", mood };
    if (meal.kind === "plants") return { sign: mealSign(), title: meal.fruit ? "Find fruit" : "Find leaves", text: `Follow the mark, ${Math.round(meal.far)} m`, mood };
    return { sign: "hungry", title: "Hungry", text: "Nothing to eat near: walk on and look", mood };
  }
  if (near.carcass >= 0 && full > 0.5 && A.meat[i] >= 0.2 && !young && home >= 0 && stage.nests.brood[home] > 0 && Math.hypot(stage.nests.x[home] - A.x[i], stage.nests.y[home] - A.y[i]) > 9 && canMove(stage, i, near.carcass) !== "heavy") return { sign: "hold", title: "Take this home", text: "Your young are hungry", key: "V" };
  if (near.young >= 0 && full > 0.5) return { sign: "feed", title: "Feed the young one", text: `It is ${Math.round((100 * A.energy[near.young]) / A.store[near.young])}% full: hold G`, key: "G" };
  if (stage.isReady(i)) {
    const q = suitors.all.find((c) => c.id === suitors.pick);
    if (q) return q.touch < COURT_WITHIN ? { sign: "court", title: "Court this one", text: suitors.all.length > 1 ? "Or look at another" : "Or call for others", key: "E" } : { sign: "court", title: "Go closer", text: "It is ready, as you are" };
    return suitors.all.length ? { sign: "court", title: "Choose a mate", text: "Some of your kind are ready: look them over" } : { sign: "call", title: "Call for a mate", text: "You are grown, and well fed", key: "C" };
  }
  const uses = useOf(stage, i).does;
  if (uses === "knock") return { sign: "stick", title: "Knock the fruit down", text: "Your stick reaches it", key: "T" };
  if (uses === "crack") return { sign: "stone", title: "Crack the bones", text: "There is marrow in them", key: "T" };
  if (thingInReach(stage, i) >= 0) return { sign: "hold", title: `Pick up the ${TOOL_NAMES[stage.things.kind[thingInReach(stage, i)]]}`, key: "V" };
  if (food && full < 0.85) return { sign: fruitHere(i) >= 0 ? "berry" : near.carcass >= 0 ? "meat" : "leaf", title: "Eat your fill", text: "You must be well fed to breed", key: "F" };
  if (worst?.aware === AWARE.noticed) return { sign: "eye", title: "You have been seen", text: "It could kill you: keep away", mood: "warn" };
  if (A.growth[i] < 0.999) return young ? { sign: "paw", title: "Grow up", text: "Eat, and stay where your kin can reach you" } : { sign: "paw", title: "Grow to full size", text: "Eat well, and mind the hunters" };
  if (full < 0.72) return { sign: mealSign(), title: "Eat well", text: "Then you can breed" };
  // Nothing presses: what its kind wants next.
  const line = lineOf(stage);
  const at = line ? stepOf(line) : 0;
  if (line && at >= 3 && !A.tool[i]) return { sign: "stick", title: "Find a stick or a stone", text: "Sticks lie under trees" };
  return { sign: "map", title: "Look about you", text: "New fruit, other kinds, company: all of it shapes your next brood" };
}

// ---- Marks over things ----
const P = new THREE.Vector3();
/** Where a place shows on the screen, pixels; held to its edges when it is off it. @param {number} px @param {number} py @param {number} up metres over the ground */
function onScreen(px, py, up) {
  P.set(px - half, standAt(px, py) + up, half - py).project(camera);
  let [sx, sy] = [P.x, P.y];
  if (P.z > 1) [sx, sy] = [-sx, -Math.abs(sy) - 1];
  // Kept on the screen, and clear of the panels along its foot and head.
  const over = Math.max(Math.abs(sx) / 0.9, sy > 0 ? sy / 0.74 : -sy / 0.6);
  const off = over > 1;
  if (off) [sx, sy] = [sx / over, sy / over];
  const x = ((sx + 1) / 2) * innerWidth;
  const y = ((1 - sy) / 2) * innerHeight;
  // Nor under the map.
  return { x, y: x > innerWidth - 215 ? Math.min(y, innerHeight - 215) : y, off, way: Math.atan2(sx, sy) };
}
/** Put a mark over a place, or at the edge of the screen towards it, unless it is only wanted where it is seen. @param {string} name @param {string} kind @param {string} sign @param {number} x @param {number} y @param {number} up @param {string} [note] @param {boolean} [seen] */
function mark(name, kind, sign, x, y, up, note = "", seen = false) {
  const at = onScreen(x, y, up);
  if (!(at.off && seen)) hud.mark(name, kind, sign, at.x, at.y, note);
}

/** Whether any grown one of its nest heard it cry. @param {number} i */
function heardBy(i) {
  for (let j = 0; j < A.highWater; j++) if (A.alive[j] && A.cried[j] === A.id[i] && A.sinceHeard[j] < 12) return true;
  return false;
}

/** The nearest leaves that would hide it, looked for while something is after it. */
const refuge = { x: 0, y: 0, far: Infinity };
/** @param {number} i @param {boolean} hunted */
function findRefuge(i, hunted) {
  const { cover } = stage;
  refuge.far = Infinity;
  if (!hunted || !cover.find(A.x[i], A.y[i], 14, A.reach[i] * A.size[i], A.length[i] * A.size[i])) return;
  Object.assign(refuge, { x: cover.found.x, y: cover.found.y, far: cover.found.far });
}

/** What is said as it grows up, once in each life: from which share of its growth, and what. */
const AGES = /** @type {const} */ ([
  [0.25, "You are finding your feet", "Look about, but stay where your kin can reach you"],
  [YOUNG, "Half grown", "Your kin feed you no more: you find your own food now"],
  [0.999, "You are grown", "Well fed, you can call for a mate (C)"],
]);
const life = { id: 0, stage: 0 };
/** @param {number} i */
function growUp(i) {
  if (life.id !== A.id[i]) {
    life.id = A.id[i];
    life.stage = AGES.filter(([at]) => A.growth[i] >= at).length;
  }
  const next = AGES[life.stage];
  if (!next || A.growth[i] < next[0] || clock < newsUntil) return;
  life.stage++;
  tell(next[1], next[2], 6);
}

/** What the one it would court is like against itself. @param {number} i */
function tellSuitor(i) {
  const card = $("suitor");
  card.hidden = !suitors.pick;
  if (suitors.pick === suitors.carded) return;
  suitors.carded = suitors.pick;
  if (!suitors.pick) return;
  const d = differences(traits(stage.slotOf(suitors.pick)), traits(i), 5);
  card.textContent = "";
  const b = document.createElement("b");
  b.textContent = "This one, against you";
  card.append(b);
  if (d.length) for (const q of d) card.append(chip(q));
  else card.append("much the same");
}

/** What is being eaten, and how much is left of it, over the thing itself. @param {number} i */
function showMeal(i) {
  const { forage: F } = stage.food;
  const k = fruitHere(i);
  const c = carcassInReach(stage, i);
  const eats = A.eating[i] === 1 && (A.doing[i] === DO.graze || A.doing[i] === DO.scavenge);
  if (c >= 0 && A.meat[i] >= 0.2 && (eats || A.speed[i] < 0.3)) {
    const C = stage.carcasses;
    const at = onScreen(C.x[c], C.y[c], 0.35 + C.radius[c] * 1.6);
    const left = C.energy[c] / C.full[c];
    return hud.eating(at.off ? null : { x: at.x, y: at.y, sign: "meat", title: "Meat", text: left > 0.66 ? "plenty left" : left > 0.3 ? "half eaten" : "nearly bare", left, tone: "#f28a5a" });
  }
  if (F && k >= 0) {
    const n = Math.max(1, Math.round(F.within(k, A.reach[i] * A.size[i]) / FRUIT));
    const at = onScreen(F.x[k], F.y[k], F.tall[k] ? 0.7 : 1.15 * F.scale[k]);
    return hud.eating(at.off ? null : { x: at.x, y: at.y, sign: "berry", title: F.tall[k] ? "Fallen fruit" : "Berries", text: `${n} left`, left: Math.min(1, F.within(k, 99) / (F.bears[k] * FRUIT)), tone: "#ff6a5a" });
  }
  if (eats && A.doing[i] === DO.graze) {
    const at = onScreen(A.x[i] + Math.cos(A.heading[i]) * A.length[i] * A.size[i] * 0.6, A.y[i] + Math.sin(A.heading[i]) * A.length[i] * A.size[i] * 0.6, 0.55 * A.tall[i] * A.size[i] + 0.35);
    const cell = A.goal[i];
    const { cap, stock } = stage.food;
    const all = cap[0][cell] + cap[2][cell];
    const least = all * (1 - A.digests[i]);
    return hud.eating({ x: at.x, y: at.y, sign: "leaf", title: "Leaves and grass", text: "slow food", left: all > least ? Math.max(0, (stock[0][cell] + stock[2][cell] - least) / (all - least)) : 0, tone: "#b6dc4d" });
  }
  hud.eating(null);
}

/** When it last came up against the bramble at the rim. */
let rimmed = -99;
/** The highest step its line has been told of. */
let told = -1;
/** @param {number} dt */
function signs(dt) {
  hud.clearMarks();
  $("suitor").hidden = true;
  const i = stage.slotOf(stage.playerId);
  if (i < 0) {
    hud.bar("health", 0);
    hud.eating(null);
    hud.edge({ hurt: 0, hunted: 0, hidden: 0 });
    hud.say(stage.kin.egg ? { sign: "nest", title: hurry ? "Your egg is about to hatch" : "You wait for an egg to hatch", text: hurry ? "Many generations go by" : "One of your kin's" } : null);
    return;
  }
  const near = around(i);
  const full = A.energy[i] / A.store[i];
  chooseMeal(i, dt);
  findSuitors(i, dt);
  findRefuge(i, near.hunters.length > 0 && A.hidden[i] < 0.45);
  if (playing) growUp(i);
  const say = advise(i, near);
  hud.say(playing && clock >= newsUntil ? say : null);
  const best = say?.key ?? "";
  const eatsMeat = A.meat[i] > A.plant[i];
  hud.bar("health", A.health[i] / A.toughness[i], 0.35);
  hud.bar("food", full, 0.3, eatsMeat ? "meat" : "leaf");
  hud.bar("breath", A.breath[i], 0.15);
  hud.bar("growth", A.growth[i]);
  hud.bars.growth.hidden = A.growth[i] > 0.999;
  const f = followers(A, i);
  hud.holding(A.tool[i] ? TOOL_NAMES[A.tool[i]] : f ? "greet" : "", A.tool[i] ? `A ${TOOL_NAMES[A.tool[i]]} in hand` : `${f} of ${mostFollowers(A, i)} come with you`);

  const line = lineOf(stage);
  const step = line ? stepOf(line) : 0;
  if (line) {
    hud.climb(mine?.name || "Your kind", `${A.growth[i] < YOUNG ? "young" : A.growth[i] < 0.999 ? "half grown" : A.age[i] > A.life[i] * 0.85 ? "old" : "grown"} · generation ${A.generation[i]}`, step, line, stage.lived);
    if (told < 0) told = step;
    else if (step > told && clock >= newsUntil && playing) {
      told = step;
      tell(`Your kind has come to ${STEPS[step].name.toLowerCase()}`, STEPS[step].gives, 7);
      sounds.wake();
    }
    $("settle").hidden = true;
  }

  const canMate = suitors.all.some((q) => q.id === suitors.pick && q.touch < COURT_WITHIN);
  const greets = near.greet >= 0 && f < mostFollowers(A, i) && A.growth[i] >= YOUNG;
  const company = A.mingles[i] <= 0 && companion(A, i) >= 0;
  const thing = thingInReach(stage, i);
  const uses = useOf(stage, i).does;
  const fruit = fruitHere(i) >= 0;
  const grown = A.growth[i] > 0.999;
  const act = (/** @type {string} */ key, /** @type {boolean} */ can, /** @type {{ shown?: boolean, label?: string, sign?: string }} */ more = {}) => hud.act(key, { can, best: key === best, ...more });
  act("F", foodHere(i, near), { sign: near.carcass >= 0 && A.meat[i] >= 0.2 ? "meat" : fruit ? "berry" : eatsMeat ? "meat" : "leaf" });
  act("Space", near.prey >= 0 || A.holds[i] === HOLDS.creature);
  act("V", !!A.tool[i] || thing >= 0 || A.holds[i] > 0 || (A.grabWait[i] <= 0 && !A.aloft[i] && (near.carcass >= 0 || creatureInReach(stage, i) >= 0)), { label: A.tool[i] ? "Put down" : A.holds[i] ? "Let go" : thing >= 0 ? "Pick up" : "Hold", sign: thing >= 0 ? TOOL_NAMES[stage.things.kind[thing]] : "hold" });
  act("T", !!uses, { shown: !!A.tool[i], label: uses === "throw" ? "Throw" : uses === "crack" ? "Crack" : uses === "knock" ? "Knock" : "Use", sign: A.tool[i] ? TOOL_NAMES[A.tool[i]] : "use" });
  act("C", A.callWait[i] <= 0, { label: A.growth[i] < YOUNG ? "Cry" : "Call" });
  act("R", greets || company, { label: greets ? "Greet" : "Company" });
  act("X", A.showWait[i] <= 0);
  act("Q", true);
  // What only sometimes makes sense shows only then.
  act("G", near.young >= 0, { shown: near.young >= 0 });
  act("E", canMate, { shown: !!suitors.pick });
  act("N", grown, { shown: grown && (A.carrying[i] > 0 || stage.nests.homeOf(stage, i) < 0) });

  const home = stage.nests.homeOf(stage, i);
  if (home >= 0) {
    const d = Math.hypot(stage.nests.x[home] - A.x[i], stage.nests.y[home] - A.y[i]);
    if (d > 7) mark("nest", "nest", "nest", stage.nests.x[home], stage.nests.y[home], 1.2, `${Math.round(d)} m`, d > 25 && !A.carrying[i]);
  }
  if (refuge.far < 14) mark("refuge", "refuge", "hide", refuge.x, refuge.y, 0.9, `hide ${Math.round(refuge.far)} m`);
  // The way to food, from when there is room for it until there is some to hand.
  if (meal.kind && full < 0.8 && !A.eating[i] && !(meal.kind === "plants" ? fruit || (near.plants >= 0 && !meal.fruit) : meal.kind === "carcass" && near.carcass >= 0)) {
    const tall = meal.kind === "prey" ? (A.length[meal.at] * A.size[meal.at] || 0.5) + 0.4 : meal.fruit ? 1.3 : 0.8;
    mark("meal", meal.kind === "prey" ? "game" : "meal", mealSign(), meal.x, meal.y, tall, `${mealName()} ${Math.round(meal.far)} m`);
  }
  if (sniffing()) {
    preyAbout(stage, i, 6).forEach((p, k) => {
      if (meal.kind === "prey" && meal.id === A.id[p.at]) return;
      mark(`p${k}`, "game", "paw", p.x, p.y, A.length[p.at] * A.size[p.at] + 0.4, `${Math.round(p.far)} m`, k > 0);
    });
    const { forage: F } = stage.food;
    if (F && A.plant[i] >= 0.2) for (let k = 0, n = 0; k < F.count && n < 6; k++) {
      const far = Math.hypot(F.x[k] - A.x[i], F.y[k] - A.y[i]);
      if (far > 28 || F.on[k] + F.down[k] < FRUIT || (meal.fruit && Math.hypot(meal.x - F.x[k], meal.y - F.y[k]) < 1)) continue;
      mark(`f${n++}`, "meal", "berry", F.x[k], F.y[k], F.tall[k] ? F.hangs[k] + 0.6 : 1.3, F.within(k, A.reach[i] * A.size[i]) >= FRUIT ? `${Math.round(far)} m` : "too high", true);
    }
  }
  if (canUse(stage, i) && !A.tool[i] && (sniffing() || thing >= 0)) {
    const k = thing >= 0 ? thing : stage.things.near(A.x[i], A.y[i], 22);
    if (k >= 0) mark("tool", "tool", TOOL_NAMES[stage.things.kind[k]], stage.things.x[k], stage.things.y[k], 0.35, "", true);
  }
  suitors.all.slice(0, 4).forEach((q, k) => mark(`mate${k}`, `mate${q.id === suitors.pick ? " picked" : ""}`, "heart", A.x[q.j], A.y[q.j], A.tall[q.j] * A.size[q.j] + 0.35, q.id === suitors.pick ? "" : `${Math.round(q.far)} m`));
  tellSuitor(i);
  if (near.young >= 0) {
    const j = near.young;
    const giving = A.doing[i] === DO.feed;
    mark("young", "young", giving ? "feed" : "hungry", A.x[j], A.y[j], A.tall[j] * A.size[j] + 0.25, `${giving ? "eating" : "hungry"} ${Math.round((100 * A.energy[j]) / A.store[j])}%`);
  }
  // What could kill it, and whether it knows. One that knows nothing is marked only where it is seen.
  near.dangers.slice(0, 5).forEach((d, k) => {
    if (d.aware === AWARE.unaware && d.far > 30) return;
    const at = onScreen(A.x[d.at], A.y[d.at], A.tall[d.at] * A.size[d.at] + 0.35);
    if (at.off && d.aware < AWARE.stalks) return;
    hud.danger(k, d.aware, at.x, at.y, at.off ? at.way : null);
  });
  showMeal(i);
  if (Math.hypot(A.x[i] - half, A.y[i] - half) > stage.ground.radius - 0.8 - A.radius[i] && A.pace[i] > 0 && clock - rimmed > 12 && clock >= newsUntil) {
    rimmed = clock;
    const wet = stage.ground.depthAt(A.x[i], A.y[i]) > 0.3;
    tell(wet ? "The water is too deep beyond" : "Too thick to push through", wet ? "" : "Your country ends at the bramble", 2.6);
  }
  let danger = 0;
  for (const d of near.dangers) if (d.aware >= AWARE.stalks) danger = Math.max(danger, (d.aware === AWARE.chases ? 1 : 0.45) * (1 - d.far / 70));
  signs.now = { eating: A.eating[i] === 1, danger };
  const health = A.health[i] / A.toughness[i];
  if (health < lastHealth - 0.01) hurt = 1;
  lastHealth = health;
  hud.edge({ hurt: Math.max(hurt * 0.9, health < 0.35 && playing ? 0.45 : 0), hunted: danger > 0.5 ? 0.35 + 0.3 * Math.abs(Math.sin(clock * 5)) : 0, hidden: Math.max(0, Math.min(1, (A.hidden[i] - 0.25) * 4)) });
  map.draw({ i, yaw: cam.yaw, memory: step >= 1, dangers: near.dangers, home, meal: meal.kind && full < 0.8 ? meal : null, prey: sniffing() ? preyAbout(stage, i, 6) : [], refuge }, dt);
}
signs.now = { eating: false, danger: 0 };

// ---- Run ----
let owed = 0;
/** What killed the last one, in words. @param {import("../src/core/stages/creature.js").CreatureEvent} e */
const fate = (e) => (e.type !== "death" ? "" : e.cause === DEATH.killed ? "You were killed" : e.cause === DEATH.starved ? "You starved" : "You died of old age");
let lastPlayer = 0;
/** When a person's kind last took a new body. */
let remade = -1;
let toldAt = -9;
/** Whether it can eat where it stands; if not, it is said why. */
function hasFood() {
  const i = stage.slotOf(stage.playerId);
  if (i < 0) return false;
  const dead = carcassInReach(stage, i) >= 0;
  if (!dead && mouthFull(A, i)) {
    if (clock - toldAt > 3) tell("Your mouth is full", "Let go with V", 2);
    toldAt = clock;
    return false;
  }
  const none = dead ? A.meat[i] < 0.2 : foodSigns.within(i) < 0 && fruitHere(i) < 0;
  const isFull = A.energy[i] > A.store[i] * 0.99;
  if (!none && !isFull) return true;
  if (clock - toldAt < 3) return !none;
  toldAt = clock;
  if (isFull) tell("You are full", "", 2);
  else tell("Nothing you can eat here", meal.kind ? `The nearest ${mealName()}: ${Math.round(meal.far)} m, by the mark` : "Walk on and look", 2.5);
  return !none;
}
function step() {
  if (stage.playerId) ask();
  if (stage.input.eat && !hasFood()) stage.input.eat = false;
  const own = stage.slotOf(stage.playerId);
  if (stage.input.hold && own >= 0 && !A.holds[own] && !A.aloft[own] && !A.tool[own] && carcassInReach(stage, own) < 0 && creatureInReach(stage, own) < 0 && thingInReach(stage, own) < 0) tell("Nothing here to take hold of", "Go right up to a carcass or a creature", 2);
  lastPlayer = stage.playerId || lastPlayer;
  stage.tick();
  crowd.step(A);
  let end = "";
  for (const e of stage.events) {
    if ("x" in e && Math.hypot(e.x - eye.x, e.y - eye.y) < 45) {
      const i = "id" in e ? stage.slotOf(e.id) : -1;
      const long = i >= 0 ? A.length[i] * A.size[i] : 0.5;
      if (e.type === "bite") {
        const j = stage.slotOf(e.target);
        effects.burst(e.x, e.y, (j >= 0 ? A.length[j] * A.size[j] : 0.5) * 0.4, 9, 0xd8503a, 0.018 + 0.02 * long);
      } else if (e.type === "call") for (let k = 0; k < 3; k++) effects.ring(e.x, e.y, 1.2 + long * 2.5, e.id === stage.playerId ? 0xffffff : 0xfff0b8, 1, k * 0.22);
      else if (e.type === "show") effects.ring(e.x, e.y, 1.5 + long * 3, 0xffa24a, 0.6);
      else if (e.type === "hold") effects.burst(e.x, e.y, 0.12 + long * 0.3, 6, 0xb9a98a, 0.014 + 0.014 * long);
      else if (e.type === "missed") effects.burst(e.x, e.y, 0.1 + long * 0.3, 4, 0xe8e2cf, 0.012 + 0.012 * long);
      else if (e.type === "death") effects.burst(e.x, e.y, 0.15, 12, 0xb9a98a, 0.03);
    }
    if (e.type === "death") {
      cast.die(e.id);
      if (e.id === lastPlayer) end = fate(e);
    } else if (e.type === "heir" && hurry && A.generation[stage.slotOf(e.id)] > 0 && A.age[stage.slotOf(e.id)] < 1) {
      hurry = false;
      tell("You hatch", remade === clock ? "Many generations have gone by, and all your kind have their new body" : "Your parents feed and guard you while you are small", 6);
      sounds.wake();
      dark = 1.2;
      eye.ready = false;
      cam.idle = 9;
      lastHealth = 1;
    } else if (e.type === "heir") {
      hurry = false;
      const i = stage.slotOf(e.id);
      const what = A.growth[i] < YOUNG ? "a young one of your kin" : "one of your kin";
      tell(end || "An egg hatches", `You go on as ${what}`, 6);
      sounds.wake();
      dark = 1.6;
      eye.ready = false;
      cam.idle = 9;
      lastHealth = 1;
    } else if (e.type === "over") {
      playing = false;
      cover("Your line is over", `${end || "The last egg is gone"}, and none of your kin are left. It lasted ${Math.floor(stage.time / 60)} minutes.`, "Begin again");
    } else if (e.type === "lay" && e.id === stage.playerId) {
      tell("Your eggs are laid", "Guard them until they hatch");
      laid = !!stage.pair;
    }
    else if (e.type === "redesign") remade = clock;
    else if (e.type === "learn") tell("New parts for your kind", `${e.parts.map((k) => PRESET[k].label).join(", ")}: yours to use at your next mating`, 5);
    else if (e.type === "escaped" && e.id === stage.playerId) tell("You got away", "The quick-witted live to breed", 3);
    else if (e.type === "broke" && e.id === stage.playerId) tell("Your stick broke", "", 2);
    else if (e.type === "use") {
      effects.burst(e.x, e.y, e.does === "knock" ? 1.4 : 0.12, 9, e.does === "knock" ? 0x7fae4a : 0xded8c8, 0.025);
      if (e.does === "throw") effects.ring(e.x, e.y, 0.9, 0xfff0c8, 0.4);
    }
    else if (e.type === "missed" && e.id === stage.playerId) tell("It got away from you", "Those at rest, tired or hurt are easier to hold", 2.2);
    else if (e.type === "loose" && e.lost && e.id === stage.playerId && stage.slotOf(e.target) >= 0) tell("It broke free", "", 2);
    else if (e.type === "loose" && e.lost && e.target === stage.playerId) tell("You broke free!", "Run", 2);
    else if (e.type === "birth" && e.parentId === stage.playerId) tell("One of your eggs has hatched", "", 3);
    else if (e.type === "follow" && e.leader === stage.playerId) tell("One of your kind comes along", "", 2.5);
  }
  // Dust behind what is dragged.
  if (stage.ticks % 3 === 0) {
    const C = stage.carcasses;
    for (let c = 0; c < C.capacity; c++) {
      if (!C.holder[c] || Math.hypot(C.x[c] - eye.x, C.y[c] - eye.y) > 30) continue;
      const h = stage.slotOf(C.holder[c]);
      if (h >= 0 && !A.lifts[h] && Math.hypot(C.x[c] - C.prevX[c], C.y[c] - C.prevY[c]) > 0.02) effects.burst(C.x[c], C.y[c], 0.03, 2, 0xb9a98a, 0.012 + 0.012 * C.length[c]);
    }
  }
  if (grabbing && stage.ticks % 50 === 0) setOut(stage);
  const me = stage.slotOf(stage.playerId);
  if (me >= 0 && A.eating[me] && A.speed[me] < 0.3 && stage.ticks % 5 === 0) {
    const L = A.length[me] * A.size[me];
    const meaty = A.doing[me] === DO.scavenge || A.doing[me] === DO.raid;
    effects.burst(A.x[me] + Math.cos(A.heading[me]) * L * 0.6, A.y[me] + Math.sin(A.heading[me]) * L * 0.6, 0.04 + L * 0.1, 3, meaty ? 0xb5473a : A.fare[me] === 2 ? 0xe08a4a : 0x6fa04c, 0.01 + 0.012 * L);
  }
  // Food goes from mouth to mouth, for all to see.
  if (stage.ticks % 3 === 0) {
    for (const a of cast.actors) {
      const i = a.slot;
      if (!a.ready || a.died >= 0 || A.doing[i] !== DO.feed) continue;
      const j = A.goal[i];
      const touch = A.radius[i] + A.radius[j] + 0.4;
      if (!A.alive[j] || Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) > touch) continue;
      effects.pass(A.x[i], A.y[i], A.length[i] * A.size[i] * 0.6, A.x[j], A.y[j], A.length[j] * A.size[j] * 0.5, 0xf2c14e, 0.01 + 0.011 * A.length[i] * A.size[i]);
    }
  }
  if (end) sounds.fall();
  if (end && stage.kin.egg) tell(end, "You will go on in the next egg to hatch", 8);
  acting.hear(stage.events);
  sounds.hear(stage.events, { x: eye.x, y: eye.y, yaw: cam.yaw });
  sounds.steps({ x: eye.x, y: eye.y, yaw: cam.yaw });
  stage.events.length = 0;
}

/** Its eggs are laid and to be looked over; the brood is on the screen and the world waits; it has gone on as an egg. */
let laid = false;
let brooding = false;
let hurry = false;
/** @type {BroodScreen | null} */
let brood = null;
/** Look over the young in the eggs, and go on as one of them or stay. */
function lookOver() {
  if (!stage.pair) return;
  if (!brood) {
    brood = new BroodScreen($("brood"));
    brood.editor.sounds = new ShapingSounds(engine);
  }
  keys.clear();
  brooding = brood.open(stage, stage.pair, (egg, design) => {
    brooding = false;
    keys.clear();
    tapped.clear();
    if (!egg) return tell("You stay the parent", "Guard your eggs, and feed the young (G)", 5);
    lastPlayer = 0;
    hurry = goOnAs(stage, egg, design);
  });
}

/** @param {string} title @param {string} text @param {string} button */
function cover(title, text, button) {
  $("cover").classList.remove("gone");
  $("title").textContent = title;
  $("text").textContent = text;
  $("begin").textContent = button;
  $("begin").hidden = $("again").hidden = $("other").hidden = false;
}

const aim = new THREE.Vector3();
const want = new THREE.Vector3();
/** Low behind the creature, out of the trunks and off the ground. @param {number} dt */
function follow(dt, /** @type {number} */ mix) {
  const i = stage.slotOf(stage.playerId);
  if (i >= 0) {
    const x = A.prevX[i] + (A.x[i] - A.prevX[i]) * mix;
    const y = A.prevY[i] + (A.y[i] - A.prevY[i]) * mix;
    // A new body far off is glided to, one's own is kept with.
    const far = Math.hypot(x - eye.x, y - eye.y);
    const k = !eye.ready ? 1 : far > 2.5 ? 1 - Math.exp(-dt * 3) : 1 - Math.exp(-dt * 14);
    eye.x += (x - eye.x) * k;
    eye.y += (y - eye.y) * k;
    eye.size += (A.length[i] * A.size[i] - eye.size) * (eye.ready ? 1 - Math.exp(-dt * 2) : 1);
    eye.h += (standAt(x, y) - eye.h) * (eye.ready ? 1 - Math.exp(-dt * 8) : 1);
    cam.idle += dt;
    // Walking on, the view comes round behind.
    if (!eye.ready) cam.yaw = A.heading[i];
    else if (cam.idle > 1.2 && !dragging && A.speed[i] > 0.1 && !keys.has("KeyS") && !hangs(A, i)) cam.yaw += wrap(A.heading[i] - cam.yaw) * (1 - Math.exp(-dt * 1.3));
    eye.ready = true;
  }
  // Hidden, one is looked at from further off: a plant thins away before a lens close to it, and its leaves are the point.
  cam.nook += ((i >= 0 && A.hidden[i] > 0.3 ? 1 : 0) - cam.nook) * (1 - Math.exp(-dt * 2.5));
  if (planet) planet.view.uniforms.uNook.value = cam.nook * 0.9;
  const near = (0.75 + eye.size * 2.5) * cam.zoom;
  const back = near + Math.max(0, 2.9 + eye.size - near) * cam.nook;
  aim.set(eye.x - half, eye.h + eye.size * 0.55 + 0.05, half - eye.y);
  const flat = Math.cos(cam.pitch);
  want.set(-Math.cos(cam.yaw) * flat, Math.sin(cam.pitch), Math.sin(cam.yaw) * flat);
  // Drawn in where a trunk stands between.
  let reach = back;
  const T = stage.ground.solids;
  for (let k = 0; k < T.count; k++) {
    const tx = T.x[k] - half - aim.x;
    const tz = half - T.y[k] - aim.z;
    const along = (tx * want.x + tz * want.z) / Math.max(1e-6, flat);
    if (along < 0.2 || along > back + T.radius[k]) continue;
    const off = Math.abs(tx * want.z - tz * want.x) / Math.max(1e-6, flat);
    if (off < T.radius[k] + 0.12) reach = Math.min(reach, Math.max(0.5, along - Math.sqrt(Math.max(0, (T.radius[k] + 0.12) ** 2 - off * off))));
  }
  cam.dist += (reach - cam.dist) * (reach < cam.dist ? 1 : 1 - Math.exp(-dt * 4));
  camera.position.copy(aim).addScaledVector(want, cam.dist);
  // Clear of the ground under it and just round it, so no slope or bank cuts through the view.
  let floor = -Infinity;
  for (const [ox, oz] of [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]) floor = Math.max(floor, standAt(camera.position.x + ox + half, half - camera.position.z - oz));
  camera.position.y = Math.max(camera.position.y, floor + 0.22);
  camera.lookAt(aim.x, aim.y + eye.size * 0.25, aim.z);
  camera.updateMatrixWorld();
  planet?.look(eye.x, eye.y);
  sun.target.position.copy(aim);
  sun.position.copy(aim).addScaledVector(planet ? planet.flatSun : want.set(-0.46, 0.79, 0.41), SUN_OFF);
}

/** Frame times since the sharpness was last judged, and how long to wait before trying for more after it proved too much. */
const pace = { sum: 0, n: 0, tried: 0, wait: 0, left: 0 };
/** Fewer pixels when frames come late; more, a little at a time, while they do not. A screen that shows sixty a second never says how much time there is to spare, so more is tried, and given up for a while if it is late for it. @param {number} ms */
function fit(ms) {
  if (document.hidden || ms > 250) return;
  pace.sum += ms;
  if (++pace.n < 45) return;
  const mean = pace.sum / pace.n;
  pace.sum = pace.n = 0;
  const most = Math.min(2, devicePixelRatio || 1);
  let next = sharp;
  if (mean > 18.6) {
    next = Math.max(0.8, pace.tried || sharp * 0.88);
    pace.wait = pace.tried ? Math.min(40, 6 + pace.wait * 2) : 6;
    pace.tried = 0;
  } else {
    pace.tried = 0;
    if (pace.left > 0) pace.left--;
    else if (sharp < most - 0.02) [pace.tried, next] = [sharp, Math.min(most, sharp * 1.1)];
  }
  if (next < sharp) pace.left = pace.wait;
  if (Math.abs(next - sharp) < 0.01) return;
  sharp = next;
  renderer.setPixelRatio(sharp);
  resize();
}
let last = performance.now();
let frames = 0;
let since = last;
let slow = 0;
let drawn = 0;
/** One frame of so many seconds. @param {number} dt */
function advance(dt) {
  clock += dt;
  const live = !paused && playing;
  if (live) {
    // The wait for one's own egg is not sat out.
    owed += dt * (hurry ? 6 : 1);
    for (let k = 0; owed >= CREATURE_TICK && k < 5; k++) {
      owed -= CREATURE_TICK;
      step();
    }
    owed = Math.min(owed, CREATURE_TICK);
  }
  if (laid) {
    laid = false;
    lookOver();
  }
  const mix = Math.min(1, owed / CREATURE_TICK);
  follow(dt, mix);
  cast.choose(stage, dt, eye.x, eye.y, stage.playerId);
  // Before one hatches the world waits, but its bodies breathe; paused, they hold still.
  cast.height = canvas.height;
  cast.meetings.rooted = stage.playerId;
  if (live) acting.step(paused ? 0 : dt);
  cast.update(stage, paused ? 0 : dt, mix, standAt, half, camera, live);
  // Dust where one is thrown down.
  acting.smells = sniffing() ? stage.playerId : 0;
  for (const e of cast.heard) {
    if (e.name === "smell.sniff") {
      sounds.sniff(e.x, e.y, { x: eye.x, y: eye.y, yaw: cam.yaw });
      const me = stage.slotOf(e.id);
      // What is on the wind comes to its nose from where it is.
      if (me >= 0 && e.id === stage.playerId && meal.kind) {
        const way = Math.atan2(meal.y - A.y[me], meal.x - A.x[me]);
        const L = A.length[me] * A.size[me];
        for (const off of [-0.12, 0.1]) effects.pass(A.x[me] + Math.cos(way + off) * (L + 1.5), A.y[me] + Math.sin(way + off) * (L + 1.5), 0.32, A.x[me] + Math.cos(A.heading[me]) * L * 0.55, A.y[me] + Math.sin(A.heading[me]) * L * 0.55, 0.4 * A.tall[me] * A.size[me], meal.kind === "plants" ? 0xffd27a : 0xff9a78, 0.022);
      }
      continue;
    }
    const i = stage.slotOf(e.id);
    if (e.name === "meet.thud" && i >= 0) effects.burst(e.x, e.y, 0.1 + 0.3 * A.length[i] * A.size[i], 8, 0xb9a98a, 0.012 + 0.014 * A.length[i] * A.size[i]);
  }
  crowd.update(A, standAt, half, mix, camera.position, undefined, (id) => cast.has(id), stage.carcasses);
  patch.update();
  patch.growTufts();
  {
    const me = stage.slotOf(stage.playerId);
    country?.update({ x: eye.x, y: eye.y, yaw: cam.yaw }, paused ? 0 : dt, me >= 0 && canUse(stage, me) && !A.tool[me], me >= 0 && A.tool[me] && !cast.wields(A.id[me]) ? [{ i: me, down: ate < 2.5 }] : []);
    ate = me >= 0 && A.eating[me] && A.speed[me] < 0.15 ? 0 : ate + dt;
  }
  effects.update(live ? dt : 0);
  {
    const i = playing ? stage.slotOf(stage.playerId) : -1;
    foodSigns.update(i, sniffing() ? 1 : 0, dt, renderer.domElement.height);
  }
  slow -= dt;
  if (slow <= 0) {
    slow = 0.6;
    patch.paint();
  }
  signs(dt);
  hurt = Math.max(0, hurt - dt * 1.6);
  dark = Math.max(0, dark - dt);
  $("fade").style.opacity = String(Math.min(1, dark / 0.8));
  $("news").style.opacity = clock < newsUntil ? "1" : "0";
  sounds.update(dt, live ? signs.now : { eating: false, danger: 0 });
  score(live);
  renderer.shadowMap.needsUpdate = ++drawn % 2 === 0;
  if (planet) planet.render(renderer, camera, paused ? 0 : dt);
  else renderer.render(scene, camera);
}
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  if (brooding) {
    last = now;
    score(false);
    return;
  }
  fit(now - last);
  advance(Math.min(0.1, (now - last) / 1000));
  last = now;
  frames++;
  if (now - since > 500) {
    $("fps").textContent = `${Math.round((frames * 1000) / (now - since))} fps  ${renderer.info.render.calls} draws  ${Math.round(renderer.info.render.triangles / 1000)}k triangles  ${A.count} alive  ${sharp.toFixed(2)}x`;
    frames = 0;
    since = now;
  }
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / Math.max(1, innerHeight);
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
$("fps").hidden = params.get("fps") !== "1";
$("again").onclick = () => {
  const u = new URL(location.href);
  u.searchParams.set("seed", Math.random().toString(36).slice(2, 7));
  location.href = u.href;
};

useRigblockFrames();
{
  const u = new URL(location.href);
  if (meat) u.searchParams.delete("eats");
  else u.searchParams.set("eats", "meat");
  u.searchParams.delete("seed");
  if (handed) u.searchParams.delete("try");
  if (mine) u.searchParams.delete("line");
  $("other").textContent = meat ? "Play a plant eater" : "Play a meat eater";
  $("other").hidden = false;
  $("other").onclick = () => (location.href = u.href);
}
stage.playerId = first;
if (first && grabbing) setOut(stage, true);
if (!first) {
  $("title").textContent = "No nest here";
  $("text").textContent = "Nothing suitable hatched in this world.";
  $("again").hidden = false;
} else {
  const i = stage.slotOf(first);
  if (brooded) cover("A new body for your kind", "Your first clutch is laid. Shape the body all your kind will have, with the parts they know, and hatch into it.", "Open the editor");
  else if (handed) cover("Hands and sticks", "This line has evolved hands, and wits enough to use them. A stick lies by you, and a tree whose fruit hangs too high. V picks up, T uses what you hold: a stick knocks fruit down, a stone cracks bare bones or is thrown at what hunts you.", "Begin");
  else if (grabbing) cover("Take hold", "A carcass and two live creatures, one small and one big, are set out near you, and more come. V takes hold of the nearest and lets go of it. Space bites what you hold. Walk to carry it, drag it, or be dragged.", "Begin");
  else if (mine) {
    // What it lives on is what its mouth can use, by what it hankers after.
    const hunts = A.meat[i] * (0.15 + 0.85 * A.taste[i]) > A.plant[i] * (1 - 0.8 * A.taste[i]);
    cover(`${mine.name} has come ashore`, hunts ? "The first of your kind have made a nest, not far from the water they came from. They eat meat: follow the marks to what lies dead, and hunt what is smaller than you." : "The first of your kind have made a nest, not far from the water they came from. They eat plants: stay near your kin while you are small.", "Begin");
    $("other").hidden = $("again").hidden = true;
    $("back").hidden = false;
  } else cover("You are about to hatch", A.meat[i] > A.plant[i] ? "Your kind eats meat, and your kin hunt far from the nest. Follow the marks to what lies dead, and hide in the leaves when something comes for you." : "Your kind eats plants. Stay by your nest while you are small, cry when you are hungry, and hide in the leaves when something comes for you.", "Hatch");
}
$("begin").onclick = () => {
  if (stage.kin.over) return location.reload();
  engine.start();
  $("cover").classList.add("gone");
  /** @type {HTMLElement} */ (document.activeElement)?.blur();
  playing = true;
  sounds.wake();
  if (brooded && broodReady(stage)) {
    stage.events.length = 0;
    lookOver();
    return;
  }
  tell(grabbing ? "V to take hold" : handed ? "Your kind has hands" : mine && A.growth[stage.slotOf(first)] > 0.2 ? "You are ashore" : "You have hatched", "W A S D to walk, Shift to run, drag to look round, Q to sniff out food, Tab for your kind", 7);
};
frame();
if (planet && first) {
  // The ground is built by workers: the egg waits for it.
  const button = /** @type {HTMLButtonElement} */ ($("begin"));
  button.disabled = true;
  button.textContent = "Growing the world...";
  // The nearest is built first, so half of it is all that shows; and nobody waits for ever.
  const NEEDED = 0.5;
  const since = performance.now();
  const wait = setInterval(() => {
    const done = planet.built / NEEDED;
    button.textContent = `Growing the world: ${Math.round(Math.min(1, done) * 100)}%`;
    if (done < 1 && performance.now() - since < 15000) return;
    clearInterval(wait);
    button.disabled = false;
    button.textContent = brooded ? "Open the editor" : grabbing || mine || handed ? "Begin" : "Hatch";
  }, 120);
}

/** The line is ready to live as a tribe: it goes on in the Tribal stage, with the body and the genes it has. */
$("settle").onclick = () => {
  const i = stage.slotOf(stage.playerId);
  if (i < 0) return;
  keepLine({ seed, world, name: mine?.name ?? "Your kind", near: [...stage.ground.site.dir], founder: { genome: new Float32Array(A.genomeOf(i)), anatomy: new Float32Array(A.anatomyOf(i)), style: A.style[i] } });
  location.href = "./tribal-play.html?line=1";
};

/** @type {any} */ (window).__play = {
  stage, country, hud, cast, acting, cam, effects, lookOver, get brood() { return brood; }, get brooding() { return brooding; }, planet, engine, sounds, music, camera, renderer, advance,
  /** Hold keys for so many seconds, as fast as it goes. @param {string[]} held @param {number} seconds */
  hold: (held, seconds) => {
    for (const k of held) keys.add(k);
    for (let t = 0; t < seconds; t += 1 / 30) advance(1 / 30);
    for (const k of held) keys.delete(k);
  },
  /** Mean milliseconds a frame takes, the graphics card's work included. */
  frameMs: (n = 40) => {
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    const t = performance.now();
    for (let k = 0; k < n; k++) {
      advance(1 / 60);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    return (performance.now() - t) / n;
  },
};
