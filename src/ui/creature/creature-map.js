// @ts-check
// The Creature stage's round map: the land about one, turned so that the way one looks is up. Water, trees and the rim are
// always on it; one's kin, nest and what hunts one as far as they are known. Food once found stays on it only when the line
// has the memory for it (creature-steps.js). Draws the simulation and changes nothing.

import { FRUIT } from "../../core/stages/creature-forage.js";
import { AWARE } from "../../core/stages/creature-person.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */

/** Pixels to a metre of the land's own picture, metres from the middle of the map to its edge, and how often it is drawn afresh, seconds. */
const FINE = 2;
const REACH = 46;
const EVERY = 1 / 15;

/** @typedef {{ i: number, yaw: number, memory: boolean, dangers: { at: number, aware: number }[], home: number, meal: { x: number, y: number } | null, prey: { at: number }[], refuge: { x: number, y: number, far: number } }} Known */

export class CreatureMap {
  /** @param {HTMLCanvasElement} canvas @param {CreatureStage} stage @param {{ land: string, wild: string, water: string, tree: string }} colours */
  constructor(canvas, stage, colours) {
    this.canvas = canvas;
    this.stage = stage;
    this.wait = 0;
    this.clock = 0;
    this.land = this.paint(colours);
    this.size = 0;
  }

  /** The land itself, once. @param {{ land: string, wild: string, water: string, tree: string }} colours */
  paint(colours) {
    const { ground, food } = this.stage;
    const n = Math.ceil(ground.size * FINE);
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
    g.fillStyle = colours.wild;
    g.fillRect(0, 0, n, n);
    const half = ground.size / 2;
    g.save();
    g.beginPath();
    g.arc(n / 2, n / 2, ground.radius * FINE, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = colours.land;
    g.fillRect(0, 0, n, n);
    for (let y = 1; y < ground.size; y += 2) for (let x = 1; x < ground.size; x += 2) {
      if (Math.hypot(x - half, y - half) > ground.radius + 2) continue;
      // Slopes facing the light are paler, as on a painted map.
      const slope = ground.heightAt(x - 2, y + 2) - ground.heightAt(x + 2, y - 2);
      const shade = Math.max(-0.22, Math.min(0.22, slope * 0.12));
      g.fillStyle = shade > 0 ? `rgba(255,255,230,${shade})` : `rgba(10,40,30,${-shade})`;
      g.fillRect((x - 1) * FINE, n - (y + 1) * FINE, 2 * FINE, 2 * FINE);
    }
    g.fillStyle = colours.water;
    for (let y = 1; y < ground.size; y += 2) for (let x = 1; x < ground.size; x += 2) {
      if (ground.depthAt(x, y) <= 0) continue;
      g.beginPath();
      g.arc(x * FINE, n - y * FINE, 1.5 * FINE, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    g.fillStyle = colours.tree;
    const T = ground.solids;
    for (let k = 0; k < T.count; k++) {
      if (T.plant[k] < 0 || !(T.radius[k] > 0.12)) continue;
      g.beginPath();
      g.arc(T.x[k] * FINE, n - T.y[k] * FINE, (1.1 + T.radius[k] * 2.2) * FINE, 0, Math.PI * 2);
      g.fill();
    }
    void food;
    return c;
  }

  /** @param {Known} known @param {number} dt */
  draw(known, dt) {
    this.clock += dt;
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const { canvas, stage } = this;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const wide = Math.round(canvas.clientWidth * ratio);
    if (!wide) return;
    if (this.size !== wide) canvas.width = canvas.height = this.size = wide;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    const { agents: A, nests: N, food: { forage: F }, carcasses: C, self } = stage;
    const { i, yaw } = known;
    const mid = wide / 2;
    const m = mid / REACH;
    const [ox, oy] = [A.x[i], A.y[i]];
    // Ahead is up: the chart's y runs up the page, its x to the right.
    const a = Math.PI / 2 - yaw;
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const at = (/** @type {number} */ x, /** @type {number} */ y) => {
      const [dx, dy] = [(x - ox) * m, (y - oy) * m];
      return [mid + dx * ca - dy * sa, mid - (dx * sa + dy * ca)];
    };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, wide, wide);
    g.save();
    g.beginPath();
    g.arc(mid, mid, mid, 0, Math.PI * 2);
    g.clip();
    g.translate(mid, mid);
    g.rotate(-a);
    g.scale(m / FINE, m / FINE);
    g.drawImage(this.land, -ox * FINE, -(this.land.height - oy * FINE));
    g.setTransform(1, 0, 0, 1, 0, 0);
    // What it sees, ahead.
    const sees = Math.min(REACH, A.sight[i]) * m;
    const wedge = g.createRadialGradient(mid, mid, 0, mid, mid, sees);
    wedge.addColorStop(0, "rgba(255,250,220,0.34)");
    wedge.addColorStop(1, "rgba(255,250,220,0)");
    g.fillStyle = wedge;
    g.beginPath();
    g.moveTo(mid, mid);
    g.arc(mid, mid, sees, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
    g.fill();

    const dot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {string} */ fill, line = "rgba(12,32,34,0.85)", edge = false) => {
      let [px, py] = at(x, y);
      const d = Math.hypot(px - mid, py - mid);
      const most = mid - r * ratio - 3 * ratio;
      if (d > most) {
        if (!edge) return null;
        px = mid + ((px - mid) / d) * most;
        py = mid + ((py - mid) / d) * most;
      }
      g.beginPath();
      g.arc(px, py, r * ratio, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = 1.2 * ratio;
      g.strokeStyle = line;
      g.stroke();
      return [px, py];
    };
    const eats = A.plant[i] >= 0.2;
    if (F && eats) for (let k = 0; k < F.count; k++) {
      const near = Math.hypot(F.x[k] - ox, F.y[k] - oy) < 14;
      if (!near && !(known.memory && self.found.has(k))) continue;
      const left = (F.on[k] + F.down[k]) / (F.bears[k] * FRUIT);
      dot(F.x[k], F.y[k], 1.6 + 1.5 * Math.min(1, left), left > 0.1 ? "#ff6a5a" : "rgba(120,90,80,0.8)");
    }
    if (A.meat[i] >= 0.2) for (let c = 0; c < C.capacity; c++) if (C.id[c] && C.energy[c] > 0 && Math.hypot(C.x[c] - ox, C.y[c] - oy) < 40) dot(C.x[c], C.y[c], 2.7, "#f2a65a");
    for (const p of known.prey) dot(A.x[p.at], A.y[p.at], 2.2, "#f7d774");
    for (let j = 0; j < A.highWater; j++) if (A.alive[j] && j !== i && A.lineage[j] === A.lineage[i] && Math.hypot(A.x[j] - ox, A.y[j] - oy) < REACH) dot(A.x[j], A.y[j], A.leader[j] === A.id[i] ? 2.9 : 2.1, A.leader[j] === A.id[i] ? "#ffffff" : "#9fe0b0");
    if (known.refuge.far < 14) dot(known.refuge.x, known.refuge.y, 3, "#5fd08a");
    if (known.meal) dot(known.meal.x, known.meal.y, 3.6, eats ? "#ffe27a" : "#ffb35c", undefined, true);
    if (known.home >= 0) {
      const p = dot(N.x[known.home], N.y[known.home], 5.2, "#fff4d8", undefined, true);
      if (p) {
        g.fillStyle = "#17363b";
        g.beginPath();
        g.arc(p[0], p[1] - 0.2 * ratio, 2.6 * ratio, 0, Math.PI);
        g.fill();
      }
    }
    for (const d of known.dangers) {
      if (d.aware === AWARE.unaware) dot(A.x[d.at], A.y[d.at], 2.7, "#c9b7a8");
      else {
        const beat = d.aware === AWARE.chases ? 1 + 0.35 * Math.abs(Math.sin(this.clock * 7)) : 1;
        dot(A.x[d.at], A.y[d.at], 3.6 * beat, d.aware >= AWARE.stalks ? "#ff4a36" : "#ffc33c", "#3a0d08", true);
      }
    }
    // Oneself, the way one faces.
    g.translate(mid, mid);
    g.rotate(-(A.heading[i] + a) + Math.PI / 2);
    g.scale(ratio, ratio);
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5, 5.5);
    g.lineTo(0, 2.8);
    g.lineTo(-5, 5.5);
    g.closePath();
    g.fillStyle = "#fffdf2";
    g.strokeStyle = "#17363b";
    g.lineWidth = 1.6;
    g.stroke();
    g.fill();
    g.restore();
  }
}
