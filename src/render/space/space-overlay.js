// @ts-check
// Markers drawn over space on the 2D canvas: the home pin, held and selected stars, names under the
// pointer, and tags on the worlds of a system (habitability, name, whose it is), as Spore does.

import * as THREE from "three";
import { starName } from "../../core/space/galaxy.js";
import { WORLD_TYPES, moonKey } from "../../core/space/system.js";

/** @typedef {import("./space-camera.js").SpaceNavigator} SpaceNavigator */
/** @typedef {import("./system-view.js").SystemView} SystemView */

const v = new THREE.Vector3();

/**
 * Screen position of a point, or null when behind the camera.
 * @param {THREE.Vector3} p
 * @param {THREE.Camera} camera
 * @param {number} w
 * @param {number} h
 */
export function screenOf(p, camera, w, h) {
  v.copy(p).project(camera);
  if (v.z > 1 || v.z < -1) return null;
  return [(v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h];
}

/**
 * Spore's crosshair on the selected world.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} s inner radius, pixels
 */
function crosshair(ctx, x, y, s) {
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.lineWidth = 2;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * s, y + dy * s);
    ctx.lineTo(x + dx * (s + 8), y + dy * (s + 8));
    ctx.stroke();
  }
}

/**
 * Whether the star (at the origin) stands between the camera and a point.
 * @param {THREE.Vector3} cam
 * @param {THREE.Vector3} p
 * @param {number} radius the star's
 */
function behindStar(cam, p, radius) {
  const dx = p.x - cam.x;
  const dy = p.y - cam.y;
  const dz = p.z - cam.z;
  const len = Math.hypot(dx, dy, dz);
  // The point on the line of sight nearest the star, if it lies between camera and point.
  const t = -(cam.x * dx + cam.y * dy + cam.z * dz) / (len * len);
  if (t <= 0 || t >= 1) return false;
  return Math.hypot(cam.x + dx * t, cam.y + dy * t, cam.z + dz * t) < radius;
}

/**
 * A label in a dark rounded box.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x left
 * @param {number} y middle
 * @param {{ bold?: boolean, colour?: string, badge?: string, badgeColour?: string }} [style]
 */
export function tag(ctx, text, x, y, style = {}) {
  ctx.font = `${style.bold ? 600 : 500} 12px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const badgeW = style.badge ? ctx.measureText(style.badge).width + 10 : 0;
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = "rgba(10, 16, 24, 0.72)";
  ctx.beginPath();
  ctx.roundRect(x, y - 10, tw + badgeW + 14, 20, 5);
  ctx.fill();
  ctx.strokeStyle = "rgba(140, 180, 220, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
  if (style.badge) {
    ctx.fillStyle = style.badgeColour ?? "#9fc3e8";
    ctx.fillText(style.badge, x + 7, y);
  }
  ctx.fillStyle = style.colour ?? "#e8eef4";
  ctx.fillText(text, x + 7 + badgeW, y);
}

/**
 * The home pin: a white marker on a stalk above a point.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 */
function homePin(ctx, x, y) {
  const top = y - 34;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x, top + 10);
  ctx.stroke();
  ctx.fillStyle = "#f4f6f8";
  ctx.beginPath();
  ctx.arc(x, top, 10, Math.PI * 0.8, Math.PI * 2.2);
  ctx.lineTo(x, top + 15);
  ctx.closePath();
  ctx.fill();
  // A house.
  ctx.fillStyle = "#2a3a4e";
  ctx.beginPath();
  ctx.moveTo(x - 5, top + 1);
  ctx.lineTo(x, top - 5);
  ctx.lineTo(x + 5, top + 1);
  ctx.lineTo(x + 3.5, top + 1);
  ctx.lineTo(x + 3.5, top + 5);
  ctx.lineTo(x - 3.5, top + 5);
  ctx.lineTo(x - 3.5, top + 1);
  ctx.closePath();
  ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {string} colour
 * @param {number} [width]
 */
function ring(ctx, x, y, r, colour, width = 2) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Draw the markers for the view.
 * @param {CanvasRenderingContext2D} ctx css-pixel transform already set
 * @param {SpaceNavigator} nav
 * @param {SystemView} systemView
 * @param {{ w: number, h: number, pointer: { x: number, y: number, inside: boolean }, hovered: number, held: Map<number, number> | null, colonies: Set<number>, reachable: ((star: number) => boolean) | null, level?: (world: number) => number, raids?: { star: number, seconds: number, freight: boolean }[], owner?: (star: number, world: number) => { name: string, hue: number } | null }} view
 *   `hovered` the star (galaxy) or world (system; -1 the star, -2 none) under the pointer; `held` the
 *   Space stage's held systems; `colonies` the worlds held in the system in view; `level` how livable a world
 *   is now; `raids` stars raiders are bound for, and how soon; `owner` the other empire holding a world (or, for world -1, a star)
 */
export function drawSpaceOverlay(ctx, nav, systemView, view) {
  const { w, h } = view;
  const g = nav.galaxy;
  if (nav.anchor === "galaxy") {
    const cam = nav.galaxyCamera;
    const p = new THREE.Vector3();
    // Held systems: green rings.
    if (view.held) {
      for (const s of view.held.keys()) {
        const at = screenOf(nav.starPosition(s, p), cam, w, h);
        if (at) ring(ctx, at[0], at[1], 7, "rgba(110, 200, 255, 0.95)", 2);
      }
    }
    const home = screenOf(nav.starPosition(nav.homeStar, p), cam, w, h);
    if (home) homePin(ctx, home[0], home[1]);
    const sel = nav.selectedStar;
    if (sel >= 0) {
      const at = screenOf(nav.starPosition(sel, p), cam, w, h);
      if (at) {
        ring(ctx, at[0], at[1], 11, "rgba(160, 170, 255, 0.95)", 3);
        tag(ctx, starName(g, sel), at[0] + 16, at[1] - 16, { bold: true });
      }
    }
    if (view.hovered >= 0 && view.hovered !== sel) {
      const at = screenOf(nav.starPosition(view.hovered, p), cam, w, h);
      if (at) {
        ring(ctx, at[0], at[1], 9, "rgba(255, 255, 255, 0.6)", 1.5);
        const reach = view.reachable ? (view.reachable(view.hovered) ? "" : "  beyond reach") : "";
        const owner = view.owner?.(view.hovered, -1);
        tag(ctx, starName(g, view.hovered) + (owner ? `  ${owner.name}` : reach), at[0] + 14, at[1] - 14, owner ? { colour: `hsl(${owner.hue} 90% 78%)` } : {});
      }
    }
    // Over everything else: there is little time.
    for (const r of view.raids ?? []) {
      const at = screenOf(nav.starPosition(r.star, p), cam, w, h);
      if (!at) continue;
      ring(ctx, at[0], at[1], 14, "rgba(255, 110, 90, 0.95)", 2.5);
      tag(ctx, `${r.freight ? "Freighter stopped by raiders" : "Raiders"}, ${r.seconds} s`, at[0] + 20, at[1] + 18, { colour: "#ff9a8a" });
    }
    return;
  }
  if (nav.anchor !== "system") return;
  const system = systemView.system;
  if (!system) return;
  const cam = nav.systemCamera;
  const fov = THREE.MathUtils.degToRad(cam.fov);
  const pxPerUnit = h / (2 * Math.tan(fov / 2));
  for (const e of systemView.planets) {
    const p = e.planet;
    const at = screenOf(e.position, cam, w, h);
    if (!at) continue;
    const r = (e.drawRadius / cam.position.distanceTo(e.position)) * pxPerUnit;
    // No tag on a world hidden behind the star.
    if (behindStar(cam.position, e.position, system.star.radius)) continue;
    const selected = p.index === nav.selectedPlanet;
    const hovered = p.index === view.hovered;
    const home = nav.star === nav.homeStar && p.index === nav.homePlanet;
    const held = view.colonies.has(p.index);
    if (selected) crosshair(ctx, at[0], at[1], Math.max(10, r + 6));
    else if (held) ring(ctx, at[0], at[1], Math.max(8, r + 4), "rgba(110, 200, 255, 0.9)", 2);
    if (r > 90 && !selected) continue;
    {
      const rival = view.owner?.(nav.star, p.index);
      const owner = home ? "Home" : held ? "Colony" : rival ? rival.name : "";
      const level = view.level?.(p.index) ?? p.habitability;
      const label = owner ? `${p.name} · ${owner}` : p.name;
      const life = WORLD_TYPES[p.type].rocky ? `T${level}` : "Giant";
      tag(ctx, label, at[0] + Math.max(10, r * 0.75) + 4, at[1] - Math.max(10, r * 0.75) - 4, {
        bold: selected,
        badge: life,
        badgeColour: level >= 3 ? "#8fe39b" : level === 2 ? "#d8e38f" : level === 1 ? "#e3b98f" : "#9aa7b4",
        colour: rival ? `hsl(${rival.hue} 90% 78%)` : selected || hovered ? "#ffffff" : "rgba(232, 238, 244, 0.78)",
      });
    }
  }
  // Moons: a crosshair and a tag when picked or under the pointer.
  for (const e of systemView.planets) {
    e.moonPositions.forEach((at3, k) => {
      const key = moonKey(e.planet.index, k);
      const selected = key === nav.selectedPlanet;
      if (!selected && key !== view.hovered) return;
      if (behindStar(cam.position, at3, system.star.radius)) return;
      const at = screenOf(at3, cam, w, h);
      if (!at) return;
      const r = (e.moonRadii[k] / cam.position.distanceTo(at3)) * pxPerUnit;
      if (selected) crosshair(ctx, at[0], at[1], Math.max(8, r + 5));
      const m = e.planet.moons[k];
      tag(ctx, `${m.name} · moon`, at[0] + Math.max(8, r * 0.75) + 4, at[1] + Math.max(8, r * 0.75) + 4, {
        bold: selected,
        badge: m.type === "ice" ? "T1" : "T0",
        badgeColour: m.type === "ice" ? "#e3b98f" : "#9aa7b4",
      });
    });
  }
  if (view.hovered === -1) {
    const at = screenOf(new THREE.Vector3(), cam, w, h);
    if (at) tag(ctx, `${system.name} · ${system.star.label}`, at[0] + 18, at[1] + 26, { bold: nav.selectedPlanet === -1 });
  }
}

/**
 * The star under a screen point in the galaxy view, or -1.
 * @param {SpaceNavigator} nav
 * @param {number} sx css pixels
 * @param {number} sy
 * @param {number} w
 * @param {number} h
 * @param {number} [radius] pixels
 */
export function pickStar(nav, sx, sy, w, h, radius = 12) {
  const g = nav.galaxy;
  const cam = nav.galaxyCamera;
  const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const e = m.elements;
  let best = -1;
  let bestD = radius * radius;
  for (let k = 0; k < g.count; k++) {
    const x = g.x[k];
    const y = g.y[k];
    const z = g.z[k];
    const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (cw <= 0) continue;
    const px = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / cw) * 0.5 + 0.5;
    const py = 0.5 - ((e[1] * x + e[5] * y + e[9] * z + e[13]) / cw) * 0.5;
    const dx = px * w - sx;
    const dy = py * h - sy;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}
