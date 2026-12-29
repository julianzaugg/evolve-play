// @ts-check
// Spike: the seeded planet as a sphere, zoomed continuously from orbit to the ground.
// URL: ?seed=alpha&view=orbit|continent|coast|ground&hour=10. Debug hook: window.__planet.

import * as THREE from "three";
import { createSurface, planetOfKind, worldOfBody } from "../src/core/planet.js";
import { Rng } from "../src/core/rng.js";
import { PlanetView } from "../src/render/planet/planet-view.js";
import { PlanetCamera } from "../src/render/planet/planet-camera.js";
import { attachPlanetInput } from "../src/ui/planet-input.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const query = new URLSearchParams(location.search);

const canvas = /** @type {HTMLCanvasElement} */ ($("view"));
const stage = $("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.PerspectiveCamera(45, 1, 1, 10000);

let seed = query.get("seed") || "alpha";
let kind = query.get("kind") || "earthlike";
let params = planetOfKind(kind, query.get("relief") ? { relief: Number(query.get("relief")) } : {});
let world = worldOfBody(seed, params, { grid: false });
let surface = createSurface(world, params);
const view = new PlanetView({ seed, params, surface });

/** Ground (or sea) radius under a direction as drawn now (relief is taller from orbit); keeps the camera clear. */
function surfaceRadius(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) {
  return params.radius + (surface.standRadius(x, y, z) - params.radius) * (view.relief ?? 1);
}
const control = new PlanetCamera(camera, params.radius, surfaceRadius);

const state = {
  hour: Number(query.get("hour") ?? 9),
  spin: false,
  windSpeed: 3,
  /** Planet time in seconds; starts at a seeded offset so each world's sky differs, and is deterministic. */
  time: 0,
  /** Longitude (radians) the hour is measured from: noon is overhead there. */
  noonLongitude: 0,
};

/** A deterministic warm coast: land just above the sea with water close by, nearest the equator. */
function findCoast() {
  const n = 24000;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const d = new THREE.Vector3();
  const t = new THREE.Vector3();
  let best = null;
  let bestScore = -Infinity;
  for (let k = 0; k < n; k++) {
    const y = 1 - (2 * (k + 0.5)) / n;
    if (Math.abs(y) > 0.55) continue;
    const r = Math.sqrt(1 - y * y);
    d.set(Math.cos(golden * k) * r, y, Math.sin(golden * k) * r);
    const e = surface.elevation(d.x, d.y, d.z, 7);
    if (!params.ocean) {
      // No shore on a dry body: any lowland near the equator.
      if (Math.abs(e) < 0.05) return { focus: d.clone(), sea: new THREE.Vector3(-d.z, 0, d.x).normalize() };
      continue;
    }
    if (e < 0.004 || e > 0.03) continue;
    // Look round for water within about 15 units.
    const step = 15 / params.radius;
    t.set(-d.z, 0, d.x).normalize();
    const b = new THREE.Vector3().crossVectors(d, t);
    let sea = null;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const probe = d.clone().addScaledVector(t, Math.cos(ang) * step).addScaledVector(b, Math.sin(ang) * step).normalize();
      if (surface.elevation(probe.x, probe.y, probe.z, 7) < -0.01) {
        sea = probe;
        break;
      }
    }
    if (!sea) continue;
    const score = 1 - Math.abs(y) - Math.abs(e - 0.012) * 4;
    if (score > bestScore) {
      bestScore = score;
      best = { focus: d.clone(), sea: sea.sub(d).normalize() };
    }
  }
  return best ?? { focus: new THREE.Vector3(1, 0, 0), sea: new THREE.Vector3(0, 0, 1) };
}

/** @type {ReturnType<typeof findCoast> | null} */
let coast = null;
const getCoast = () => (coast ??= findCoast());

/** @param {string} name */
function preset(name) {
  const c = getCoast();
  // Face along the shore, the sea to one side, so the ground view shows land, beach and water.
  const along = new THREE.Vector3().crossVectors(c.focus, c.sea).normalize().lerp(c.sea, 0.45).normalize();
  const R = params.radius;
  if (name === "orbit") control.set({ focus: c.focus, forward: along, dist: R * 3.2 });
  else if (name === "continent") control.set({ focus: c.focus, forward: along, dist: R * 1.1 });
  else if (name === "coast") control.set({ focus: c.focus, forward: along, dist: 160 });
  else control.set({ focus: c.focus, forward: along, dist: 7 });
  // Noon is overhead the focus, so the hour reads as local time there.
  state.noonLongitude = Math.atan2(c.focus.z, c.focus.x);
  for (const b of $("views").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.view === name));
}

const sun = new THREE.Vector3();
function updateSun() {
  const lon = state.noonLongitude + ((state.hour - 12) / 24) * Math.PI * 2;
  const decl = params.axialTilt * 0.6;
  sun.set(Math.cos(decl) * Math.cos(lon), Math.sin(decl), Math.cos(decl) * Math.sin(lon)).normalize();
}

function startTime() {
  state.time = new Rng(seed).fork("planet-sky").range(0, 2000);
}

/** @param {string} s */
function setSeed(s) {
  seed = s || "alpha";
  rebuild();
  startTime();
  /** @type {HTMLInputElement} */ ($("seed")).value = seed;
  preset("orbit");
}

/** New params or seed: rebuild the surface and every chunk. */
function rebuild() {
  world = worldOfBody(seed, params, { grid: false });
  surface = createSurface(world, params);
  control.setRadius(params.radius);
  coast = null;
  view.reset(seed, params, surface);
  for (const b of $("kinds").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.kind === kind));
  syncUrl();
}

/** @param {string} k */
function setKind(k) {
  kind = k;
  params = planetOfKind(kind);
  /** @type {HTMLInputElement} */ ($("relief")).value = String(params.relief);
  $("relief-v").textContent = String(params.relief);
  /** @type {HTMLInputElement} */ ($("cover")).value = String(params.cloudCover);
  $("cover-v").textContent = params.cloudCover.toFixed(2);
  rebuild();
  preset("orbit");
}

function syncUrl() {
  const q = new URLSearchParams(location.search);
  q.set("seed", seed);
  q.set("kind", kind);
  history.replaceState(null, "", `?${q}`);
}

// Panel.
/**
 * @param {string} id
 * @param {number} value
 * @param {(v: number) => void} onInput
 * @param {(v: number) => string} label
 * @param {boolean} [onChange] apply only when released (for rebuilds)
 */
function slider(id, value, onInput, label, onChange = false) {
  const input = /** @type {HTMLInputElement} */ ($(id));
  const out = $(`${id}-v`);
  input.value = String(value);
  out.textContent = label(value);
  input.addEventListener("input", () => {
    out.textContent = label(Number(input.value));
    if (!onChange) onInput(Number(input.value));
  });
  if (onChange) input.addEventListener("change", () => onInput(Number(input.value)));
  return input;
}
const hourInput = slider("hour", state.hour, (v) => (state.hour = v), (v) => `${String(Math.floor(v) % 24).padStart(2, "0")}:${String(Math.floor((v % 1) * 60)).padStart(2, "0")}`);
slider("cover", params.cloudCover, (v) => (view.uniforms.uCloudCover.value = v), (v) => v.toFixed(2));
slider("speed", state.windSpeed, (v) => (state.windSpeed = v), (v) => `${v}x`);
slider(
  "relief",
  params.relief,
  (v) => {
    params = { ...params, relief: v };
    rebuild();
  },
  (v) => String(v),
  true,
);
/**
 * @param {string} id
 * @param {(on: boolean) => void} apply
 */
function toggle(id, apply) {
  const b = $(id);
  b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(on));
    apply(on);
  });
}
toggle("spin", (on) => (state.spin = on));
toggle("tint", (on) => (view.uniforms.uLevelTint.value = on ? 1 : 0));
toggle("wire", (on) => (view.terrainMaterial.wireframe = on));
toggle("freeze", (on) => (view.freeze = on));
$("views").addEventListener("click", (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest("button");
  if (b?.dataset.view) preset(b.dataset.view);
});
$("kinds").addEventListener("click", (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest("button");
  if (b?.dataset.kind) setKind(b.dataset.kind);
});
$("apply-seed").addEventListener("click", () => setSeed(/** @type {HTMLInputElement} */ ($("seed")).value.trim()));
$("seed").addEventListener("keydown", (e) => {
  if (/** @type {KeyboardEvent} */ (e).key === "Enter") setSeed(/** @type {HTMLInputElement} */ ($("seed")).value.trim());
});
let seedCount = 0;
$("random-seed").addEventListener("click", () => setSeed(`world-${new Rng(seed).fork(`next-${++seedCount}`).int(1000, 99999)}`));

// Pointer and keys.
const input = attachPlanetInput(canvas, control);

function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();

// HUD.
const hud = $("hud");
let fps = 60;
let hudTimer = 0;
function drawHud() {
  const s = view.stats();
  const v = control.view();
  hud.textContent = [
    `${fps.toFixed(0)} fps`,
    `chunks ${s.drawn} drawn (${s.water} wet), ${s.cached} cached, ${s.pending} pending`,
    `deepest level ${s.deepest}, triangles ${(renderer.info.render.triangles / 1000).toFixed(0)}k`,
    `altitude ${v.altitude.toFixed(1)}, distance ${v.dist.toFixed(1)}`,
    `tilt ${THREE.MathUtils.radToDeg(v.tilt).toFixed(0)} deg, relief x${(view.relief ?? 1).toFixed(2)}`,
  ].join("\n");
}

let last = performance.now();
function frame(/** @type {number} */ now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
  input.step(dt);
  if (state.spin) {
    state.hour = (state.hour + dt * 0.6) % 24;
    hourInput.value = String(state.hour);
    hourInput.dispatchEvent(new Event("input"));
  }
  state.time += dt * state.windSpeed;
  updateSun();
  control.update(dt);
  view.fitClipPlanes(camera, control.altitude);
  view.update(camera, sun, state.time, control.altitude);
  view.render(renderer, camera);
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.25;
    drawHud();
  }
  requestAnimationFrame(frame);
}

/** @type {HTMLInputElement} */ ($("seed")).value = seed;
startTime();
for (const b of $("kinds").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.kind === kind));
preset(query.get("view") || "orbit");
requestAnimationFrame(frame);

/** Resolves once every wanted chunk is built and drawn (for screenshots and tests). */
function idle(timeout = 20000) {
  const t0 = performance.now();
  // Wait a few frames first, so a view just set has chosen its chunks and the camera has settled.
  const frame0 = view.frame;
  return new Promise((resolve) => {
    const check = () => {
      const s = view.stats();
      const settled = view.frame > frame0 + 30 && Math.abs(control.dist - control.distTarget) < control.dist * 0.01;
      if ((settled && s.pending === 0 && s.drawn > 0) || performance.now() - t0 > timeout) resolve(s);
      else setTimeout(check, 100);
    };
    setTimeout(check, 200);
  });
}

/** @type {any} */ (window).__planet = {
  get world() {
    return world;
  },
  get params() {
    return params;
  },
  view,
  control,
  camera,
  renderer,
  preset,
  setSeed,
  setKind,
  idle,
  /** @param {number} h */
  setHour(h) {
    state.hour = h;
    hourInput.value = String(h);
    hourInput.dispatchEvent(new Event("input"));
  },
  stats: () => ({ ...view.stats(), ...control.view(), fps }),
};
