// @ts-check
// Pointing at craft in the air, and the marks that make them easy to see and follow: which one is under the
// pointer as it is drawn on the screen, brackets and what is left of its hull, and arrows to those out of view.
// Reads the stage and the views; the lock itself is handed to the stage as `input.target`.

import * as THREE from "three";
import { tag } from "../render/space/space-overlay.js";

/** @typedef {import("../core/stages/space-surface.js").Craft} Craft */
/** `r` half its length as drawn, pixels. @typedef {{ craft: Craft, x: number, y: number, r: number }} Seen */

/** How far from a craft's edge the pointer may be and still be on it, pixels: they are small and quick. */
const SLACK = 26;
/** While the trigger is held a lock lasts until the pointer is this far off. */
const HOLDS = 150;
/** Clear of the panels round the screen: left and right, top, bottom. */
const EDGE = Object.freeze({ side: 46, top: 96, bottom: 230 });

const at = new THREE.Vector3();
const ray = new THREE.Vector3();
const local = new THREE.Vector3();

export class CraftAim {
  constructor() {
    /** The craft pointed at, or 0. */
    this.target = 0;
    /** Every craft on the screen at the last look. @type {Seen[]} */
    this.seen = [];
    /** Directions to those that are not: from the middle of the screen. @type {{ craft: Craft, x: number, y: number }[]} */
    this.beyond = [];
    /** What each had left when last drawn, and how freshly it was hurt, 0..1. @type {Map<number, { hp: number, hurt: number }>} */
    this.health = new Map();
    this.time = 0;
  }

  /**
   * Find every craft on the screen.
   * @param {readonly Craft[]} crafts
   * @param {ReadonlyMap<number, { group: THREE.Object3D }>} meshes as drawn
   * @param {THREE.PerspectiveCamera} camera @param {number} w @param {number} h
   */
  look(crafts, meshes, camera, w, h) {
    this.seen = [];
    this.beyond = [];
    const focal = h / 2 / Math.tan((camera.fov * Math.PI) / 360);
    for (const craft of crafts) {
      const g = meshes.get(craft.id)?.group;
      if (!g) continue;
      at.copy(g.position);
      local.copy(at).applyMatrix4(camera.matrixWorldInverse);
      const x = w / 2 + (local.x / Math.abs(local.z)) * focal;
      const y = h / 2 - (local.y / Math.abs(local.z)) * focal;
      const inside = local.z < 0 && x > 0 && x < w && y > 0 && y < h && !behindWorld(camera.position, at);
      if (inside) this.seen.push({ craft, x, y, r: (0.5 * g.scale.x * focal) / -local.z });
      else {
        const l = Math.hypot(local.x, local.y) || 1;
        this.beyond.push({ craft, x: local.x / l, y: -local.y / l });
      }
    }
  }

  /** The craft at a place on the screen, or null. @param {number} x @param {number} y @param {number} [slack] */
  under(x, y, slack = SLACK) {
    /** @type {Seen | null} */
    let best = null;
    let least = slack;
    for (const s of this.seen) {
      const off = Math.hypot(s.x - x, s.y - y) - s.r;
      if (off < least) [least, best] = [off, s];
    }
    return best?.craft ?? null;
  }

  /**
   * What is pointed at now.
   * @param {{ x: number, y: number, inside: boolean } | null} pointer null for whichever is nearest the ship
   * @param {boolean} firing
   * @param {(c: Craft) => number} far from the ship
   */
  lock(pointer, firing, far) {
    const held = this.seen.find((s) => s.craft.id === this.target);
    if (firing && held && (!pointer || Math.hypot(held.x - pointer.x, held.y - pointer.y) < HOLDS)) return this.target;
    if (pointer) this.target = pointer.inside ? (this.under(pointer.x, pointer.y)?.id ?? 0) : 0;
    else this.target = this.seen.reduce((/** @type {Craft | null} */ a, s) => (!a || far(s.craft) < far(a) ? s.craft : a), null)?.id ?? 0;
    return this.target;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h @param {number} dt
   * @param {{ hueOf: (owner: number) => number, nameOf: (owner: number) => string }} who
   */
  draw(ctx, w, h, dt, { hueOf, nameOf }) {
    this.time += dt;
    const alive = new Set([...this.seen, ...this.beyond].map((s) => s.craft.id));
    for (const id of this.health.keys()) if (!alive.has(id)) this.health.delete(id);
    ctx.save();
    ctx.lineCap = "round";
    // The one pointed at over the others.
    this.seen.sort((a, b) => Number(a.craft.id === this.target) - Number(b.craft.id === this.target));
    for (const { craft, x, y, r } of this.seen) {
      const on = craft.id === this.target;
      const had = this.health.get(craft.id) ?? { hp: craft.hp, hurt: 0 };
      had.hurt = craft.hp < had.hp - 1e-3 ? 1 : Math.max(0, had.hurt - dt * 5);
      had.hp = craft.hp;
      this.health.set(craft.id, had);
      const colour = had.hurt > 0.4 ? "#ffffff" : on ? "#ffd75e" : `hsl(${hueOf(craft.owner)} 90% 70%)`;
      const s = Math.max(15, r + 7) + (on ? 2 + Math.sin(this.time * 9) * 1.5 : 0);
      brackets(ctx, x, y, s, "rgba(8,12,18,0.75)", on ? 5 : 4);
      brackets(ctx, x, y, s, colour, on ? 2.6 : 1.6);
      if (on || craft.hp < craft.hull) {
        ctx.fillStyle = "rgba(10,16,24,0.85)";
        ctx.fillRect(x - 24, y + s + 5, 48, 6);
        ctx.fillStyle = craft.hp < craft.hull * 0.35 ? "#ff7a62" : "#ffd75e";
        ctx.fillRect(x - 23, y + s + 6, (46 * Math.max(0, craft.hp)) / craft.hull, 4);
      }
      if (!on) continue;
      const text = `${nameOf(craft.owner)} raider: ${carries(craft.can)}`;
      ctx.font = "600 12px system-ui, sans-serif";
      tag(ctx, text, x - ctx.measureText(text).width / 2 - 7, y - s - 16, { colour: "#ffe9a8", bold: true });
    }
    const mx = w / 2;
    const my = (EDGE.top + h - EDGE.bottom) / 2;
    for (const { craft, x, y } of this.beyond) {
      const k = Math.min((mx - EDGE.side) / Math.max(1e-3, Math.abs(x)), (my - EDGE.top) / Math.max(1e-3, Math.abs(y)));
      ctx.save();
      ctx.translate(mx + x * k, my + y * k);
      ctx.rotate(Math.atan2(y, x));
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-7, 9);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, -9);
      ctx.closePath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(8,12,18,0.8)";
      ctx.stroke();
      ctx.fillStyle = `hsl(${hueOf(craft.owner)} 90% 66%)`;
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

/** Whether the world itself stands between the eye and a place over it. @param {THREE.Vector3} eye @param {THREE.Vector3} place */
function behindWorld(eye, place) {
  ray.copy(place).sub(eye);
  const long = ray.length();
  ray.divideScalar(long);
  const t = -eye.dot(ray);
  if (t <= 0 || t >= long) return false;
  // Hills aside: where the line of sight comes nearest the middle, is it well under the place's own height?
  return eye.lengthSq() - t * t < (place.length() - 160) ** 2;
}

/** What it fights with, in words. @param {import("../core/space/arms.js").RaiderStats} can */
const carries = (can) => [can.guns && "guns", can.laser && "laser", can.missiles && "missiles"].filter(Boolean).join(", ");

/** Four corners round a place. @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} s @param {string} colour @param {number} width */
function brackets(ctx, x, y, s, colour, width) {
  const l = s * 0.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(x + a * (s - l), y + b * s);
    ctx.lineTo(x + a * s, y + b * s);
    ctx.lineTo(x + a * s, y + b * (s - l));
  }
  ctx.stroke();
}
