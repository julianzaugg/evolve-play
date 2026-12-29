// @ts-check
// Render-side fight marks, read from the stage's effects log: wounds where bites, spines and darts landed,
// which leak cytoplasm and heal over a few seconds; the debris they shed, carried off by the currents;
// a hunter's chomp (a lunge and a snapping mouth) and the flinch of what it bites, with flecks of the
// prey drawn into its mouth. Nothing here is read by the simulation.

import { wrapDelta } from "../core/spatial.js";
import { FX } from "../core/stages/effects.js";
import { hsl } from "./procedural.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */
/** @typedef {import("./camera.js").Camera} Camera */
/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

/** Wounds kept at once, across every cell near the camera, and at most this many on one cell. */
export const MAX_WOUNDS = 160;
export const WOUNDS_PER_CELL = 4;
/** Debris particles kept at once. */
export const MAX_DEBRIS = 480;
/** Most debris one burst cell throws out. */
const BURST_DEBRIS = 36;
/** Hunters whose chomp is being animated at once. */
const MAX_CHOMPS = 48;
/** Seconds a wound takes to heal: the base, plus this much more for the most severe. */
const HEAL_BASE = 4;
const HEAL_SEVERE = 5;
/** Seconds a flinch lasts after a hit. */
const FLINCH = 0.25;
/** Seconds a chomp is kept: its lunge, and long enough for the mouthful it starts to be noticed (`CellMotion.bit`). */
const CHOMP_SECONDS = 0.45;
/** Hits nearer than this (radians, around the body) to an open wound tear it further instead of making a new one. */
const SAME_WOUND = 0.7;
/** Debris shed per second by an open wound of full severity. */
const TRICKLE = 4;
/** Events further than this beyond the view are not marked (world units). */
const VIEW_MARGIN = 120;

/** How badly each kind of hit wounds. */
const SEVERITY = { [FX.bite]: 0.35, [FX.spine]: 0.6, [FX.dart]: 0.3, [FX.prick]: 0.18 };

/**
 * @typedef {object} ChompLook
 * @property {number} since seconds since its jaws snapped shut on it
 * @property {number} lunge 0..1, how far the body is thrown toward its prey
 * @property {number} toward direction of the prey, radians
 */

export class FightMarks {
  constructor() {
    this.wId = new Int32Array(MAX_WOUNDS);
    /** Angle around the body, relative to the way the cell faced when it was hit. */
    this.wAngle = new Float64Array(MAX_WOUNDS);
    this.wSeverity = new Float64Array(MAX_WOUNDS);
    /** Stage time of the latest hit on this wound: healing counts from it. */
    this.wHit = new Float64Array(MAX_WOUNDS);
    /** Debris owed by this wound's trickle, carried between frames. */
    this.wOwed = new Float64Array(MAX_WOUNDS);
    this.wounds = 0;

    this.dx = new Float64Array(MAX_DEBRIS);
    this.dy = new Float64Array(MAX_DEBRIS);
    this.dvx = new Float64Array(MAX_DEBRIS);
    this.dvy = new Float64Array(MAX_DEBRIS);
    this.dAge = new Float64Array(MAX_DEBRIS);
    this.dLife = new Float64Array(MAX_DEBRIS);
    this.dSize = new Float64Array(MAX_DEBRIS);
    this.dHue = new Float64Array(MAX_DEBRIS);
    /** 1 for flecks drawn into a mouth (they shrink as they go), 0 for loose debris. */
    this.dSwallowed = new Uint8Array(MAX_DEBRIS);
    this.debris = 0;

    this.cId = new Int32Array(MAX_CHOMPS);
    this.cTime = new Float64Array(MAX_CHOMPS);
    this.cX = new Float64Array(MAX_CHOMPS);
    this.cY = new Float64Array(MAX_CHOMPS);
    this.chomps = 0;

    /** Effects-log sequence already read, and the stage time last seen. */
    this.seq = 0;
    this.time = 0;
    this.scratch = new Float64Array(2);
    /** Small deterministic jitter for debris, so drawing never touches the simulation's random streams. */
    this.jitter = 0;
    /** @type {ChompLook} */
    this.chompLook = { since: 0, lunge: 0, toward: 0 };
  }

  /** A pseudo-random number in [0, 1) for render-only variety. */
  rand() {
    this.jitter = (this.jitter + 0.6180339887498949) % 1;
    return this.jitter;
  }

  /**
   * Read new hits from the effects log, heal wounds and move debris.
   * @param {CellStage} stage
   * @param {Camera} camera
   * @param {number} halfW half the view's width in world units
   * @param {number} halfH
   * @param {(slot: number) => number} facingOf which way a cell faces, radians, as it is drawn
   * @param {Map<number, number>} slotOf agent id to slot, for every living cell
   */
  update(stage, camera, halfW, halfH, facingOf, slotOf) {
    const A = stage.agents;
    const E = stage.effects;
    const now = stage.time;
    const dt = Math.max(0, Math.min(0.1, now - this.time));
    this.time = now;
    for (let q = Math.max(this.seq, E.oldest); q < E.seq; q++) {
      const k = E.index(q);
      const kind = E.kind[k];
      if (kind !== FX.bite && kind !== FX.spine && kind !== FX.dart && kind !== FX.prick && kind !== FX.burst) continue;
      const near =
        Math.abs(wrapDelta(E.x[k] - camera.x, stage.width)) < halfW + VIEW_MARGIN &&
        Math.abs(wrapDelta(E.y[k] - camera.y, stage.height)) < halfH + VIEW_MARGIN;
      if (!near) continue;
      if (kind === FX.burst) {
        // The cell is already gone: its insides spray out from where it was, in its own colour.
        this.splatter(E.x[k], E.y[k], E.size[k], E.hue[k]);
        continue;
      }
      const victim = slotOf.get(E.who[k]);
      if (victim !== undefined) this.hit(stage, victim, E.who[k], E.x[k], E.y[k], SEVERITY[kind], facingOf(victim), now);
      if (kind === FX.bite && victim !== undefined) {
        const biter = slotOf.get(E.by[k]);
        const hue = /** @type {Phenotype} */ (A.phenotype[victim]).hue;
        if (biter !== undefined) this.chomp(stage, biter, E.by[k], E.x[k], E.y[k], hue, now);
      }
    }
    this.seq = E.seq;
    if (dt <= 0) return;

    // Heal: a wound closes over a few seconds, the worst ones slowest, and goes with its cell.
    let w = 0;
    for (let k = 0; k < this.wounds; k++) {
      const slot = slotOf.get(this.wId[k]);
      if (slot === undefined || this.healed(k, now) >= 1) continue;
      this.copyWound(k, w);
      // An open wound leaks: debris trickles out, less as it closes.
      this.wOwed[w] += TRICKLE * this.wSeverity[w] * (1 - this.healed(w, now)) * dt;
      if (this.wOwed[w] >= 1) {
        this.wOwed[w] -= 1;
        const a = facingOf(slot) + this.wAngle[w];
        const r = A.radius[slot];
        const hue = /** @type {Phenotype} */ (A.phenotype[slot]).hue;
        this.shed(A.x[slot] + Math.cos(a) * r, A.y[slot] + Math.sin(a) * r, Math.cos(a), Math.sin(a), 10, hue, r);
      }
      w++;
    }
    this.wounds = w;

    // Debris drifts out, slows in the thick water, and is carried off by the currents.
    const out = this.scratch;
    const drag = Math.exp(-dt * 3);
    let d = 0;
    for (let k = 0; k < this.debris; k++) {
      const age = this.dAge[k] + dt;
      if (age >= this.dLife[k]) continue;
      stage.water.sample(this.dx[k], this.dy[k], out);
      const swallowed = this.dSwallowed[k] === 1;
      this.dx[d] = this.dx[k] + (this.dvx[k] + (swallowed ? 0 : out[0])) * dt;
      this.dy[d] = this.dy[k] + (this.dvy[k] + (swallowed ? 0 : out[1])) * dt;
      this.dvx[d] = swallowed ? this.dvx[k] : this.dvx[k] * drag;
      this.dvy[d] = swallowed ? this.dvy[k] : this.dvy[k] * drag;
      this.dAge[d] = age;
      this.dLife[d] = this.dLife[k];
      this.dSize[d] = this.dSize[k];
      this.dHue[d] = this.dHue[k];
      this.dSwallowed[d] = this.dSwallowed[k];
      d++;
    }
    this.debris = d;

    // Forget chomps that have ended.
    let c = 0;
    for (let k = 0; k < this.chomps; k++) {
      if (now - this.cTime[k] > CHOMP_SECONDS) continue;
      this.cId[c] = this.cId[k];
      this.cTime[c] = this.cTime[k];
      this.cX[c] = this.cX[k];
      this.cY[c] = this.cY[k];
      c++;
    }
    this.chomps = c;
  }

  /**
   * A hit lands on a cell: tear an open wound nearby further, or open a new one, and puff out debris.
   * @param {CellStage} stage
   * @param {number} slot
   * @param {number} id
   * @param {number} x where it landed
   * @param {number} y
   * @param {number} severity 0..1
   * @param {number} facing radians
   * @param {number} now
   */
  hit(stage, slot, id, x, y, severity, facing, now) {
    const A = stage.agents;
    const dx = wrapDelta(x - A.x[slot], stage.width);
    const dy = wrapDelta(y - A.y[slot], stage.height);
    const angle = Math.atan2(dy, dx) - facing;
    let nearest = -1;
    let nearestGap = Infinity;
    let onCell = 0;
    for (let k = 0; k < this.wounds; k++) {
      if (this.wId[k] !== id) continue;
      onCell++;
      const gap = Math.abs(Math.atan2(Math.sin(this.wAngle[k] - angle), Math.cos(this.wAngle[k] - angle)));
      if (gap < nearestGap) {
        nearestGap = gap;
        nearest = k;
      }
    }
    if (nearest >= 0 && (nearestGap < SAME_WOUND || onCell >= WOUNDS_PER_CELL)) {
      this.wSeverity[nearest] = Math.min(1, this.wSeverity[nearest] + severity * 0.6);
      this.wHit[nearest] = now;
    } else {
      let k = this.wounds;
      if (k >= MAX_WOUNDS) {
        // The water is full of wounds: the one that has healed furthest makes room.
        k = 0;
        for (let q = 1; q < this.wounds; q++) if (this.wHit[q] < this.wHit[k]) k = q;
      } else {
        this.wounds++;
      }
      this.wId[k] = id;
      this.wAngle[k] = angle;
      this.wSeverity[k] = severity;
      this.wHit[k] = now;
      this.wOwed[k] = 0;
    }
    const len = Math.hypot(dx, dy) || 1;
    const hue = /** @type {Phenotype} */ (A.phenotype[slot]).hue;
    const puff = Math.round(3 + 6 * severity);
    for (let n = 0; n < puff; n++) this.shed(x, y, dx / len, dy / len, 16 + 22 * this.rand(), hue, A.radius[slot]);
  }

  /**
   * A hunter bites: its mouth snaps shut at the bite point and flecks of its prey stream into it.
   * @param {CellStage} stage
   * @param {number} slot the hunter
   * @param {number} id
   * @param {number} x the bite point
   * @param {number} y
   * @param {number} preyHue the bitten cell's hue, degrees
   * @param {number} now
   */
  chomp(stage, slot, id, x, y, preyHue, now) {
    let k = 0;
    while (k < this.chomps && this.cId[k] !== id) k++;
    if (k === this.chomps) {
      if (this.chomps >= MAX_CHOMPS) return;
      this.chomps++;
    }
    this.cId[k] = id;
    this.cTime[k] = now;
    this.cX[k] = x;
    this.cY[k] = y;
    // Flecks fly from the bite point to the mouth, which sits at the hunter's front.
    const A = stage.agents;
    const r = A.radius[slot];
    const mx = A.x[slot] + Math.cos(A.heading[slot]) * r * 0.9;
    const my = A.y[slot] + Math.sin(A.heading[slot]) * r * 0.9;
    const ddx = wrapDelta(mx - x, stage.width);
    const ddy = wrapDelta(my - y, stage.height);
    const dist = Math.hypot(ddx, ddy);
    for (let n = 0; n < 3; n++) {
      const k2 = this.newDebris();
      if (k2 < 0) return;
      const life = 0.25 + 0.15 * this.rand();
      this.dx[k2] = x + (this.rand() - 0.5) * r * 0.3;
      this.dy[k2] = y + (this.rand() - 0.5) * r * 0.3;
      this.dvx[k2] = ddx / life;
      this.dvy[k2] = ddy / life;
      this.dAge[k2] = 0;
      this.dLife[k2] = dist > 0 ? life : 0.01;
      this.dSize[k2] = Math.max(0.5, r * 0.08);
      this.dHue[k2] = preyHue;
      this.dSwallowed[k2] = 1;
    }
  }

  /**
   * Shed one granule of cytoplasm from a point, thrown out along a direction.
   * @param {number} x
   * @param {number} y
   * @param {number} ux unit direction
   * @param {number} uy
   * @param {number} speed world units per second
   * @param {number} hue degrees
   * @param {number} r radius of the cell it came from
   */
  shed(x, y, ux, uy, speed, hue, r) {
    const k = this.newDebris();
    if (k < 0) return;
    const spread = (this.rand() - 0.5) * 1.6;
    const c = Math.cos(spread);
    const s = Math.sin(spread);
    this.dx[k] = x;
    this.dy[k] = y;
    this.dvx[k] = (ux * c - uy * s) * speed;
    this.dvy[k] = (ux * s + uy * c) * speed;
    this.dAge[k] = 0;
    this.dLife[k] = 1.6 + 1.8 * this.rand();
    this.dSize[k] = Math.max(0.45, r * (0.05 + 0.05 * this.rand()));
    this.dHue[k] = hue;
    this.dSwallowed[k] = 0;
  }

  /**
   * A cell bursting open: a cloud of debris thrown out all around, fastest from a big cell.
   * @param {number} x
   * @param {number} y
   * @param {number} r the cell's radius
   * @param {number} hue
   */
  splatter(x, y, r, hue) {
    const count = Math.min(BURST_DEBRIS, 10 + Math.round(r * 1.4));
    for (let n = 0; n < count; n++) {
      const a = (n / count) * Math.PI * 2 + this.rand() * 0.6;
      const start = r * (0.2 + 0.6 * this.rand());
      this.shed(x + Math.cos(a) * start, y + Math.sin(a) * start, Math.cos(a), Math.sin(a), 18 + 26 * this.rand(), hue, r);
    }
  }

  /** A free debris slot, or -1 when the pool is full. */
  newDebris() {
    return this.debris < MAX_DEBRIS ? this.debris++ : -1;
  }

  /**
   * @param {number} from
   * @param {number} to
   */
  copyWound(from, to) {
    if (from === to) return;
    this.wId[to] = this.wId[from];
    this.wAngle[to] = this.wAngle[from];
    this.wSeverity[to] = this.wSeverity[from];
    this.wHit[to] = this.wHit[from];
    this.wOwed[to] = this.wOwed[from];
  }

  /**
   * How far a wound has healed, 0 fresh .. 1 closed.
   * @param {number} k
   * @param {number} now
   */
  healed(k, now) {
    return Math.max(0, Math.min(1, (now - this.wHit[k]) / (HEAL_BASE + HEAL_SEVERE * this.wSeverity[k])));
  }

  /**
   * The freshest hit on a cell, for its flinch: how hard (0..1) and where, relative to its facing.
   * @param {number} id
   * @param {Float64Array} out [amount, angle]
   */
  flinchOf(id, out) {
    out[0] = 0;
    out[1] = 0;
    for (let k = 0; k < this.wounds; k++) {
      if (this.wId[k] !== id) continue;
      const t = (this.time - this.wHit[k]) / FLINCH;
      if (t >= 1) continue;
      const amount = (1 - t) * (0.5 + 0.5 * this.wSeverity[k]);
      if (amount > out[0]) {
        out[0] = amount;
        out[1] = this.wAngle[k];
      }
    }
  }

  /**
   * A hunter's chomp right now, or null when it is not biting.
   * @param {number} id
   * @param {number} x where the hunter is drawn
   * @param {number} y
   * @param {(x: number, y: number) => [number, number]} place
   * @returns {ChompLook | null}
   */
  chompOf(id, x, y, place) {
    for (let k = 0; k < this.chomps; k++) {
      if (this.cId[k] !== id) continue;
      const t = this.time - this.cTime[k];
      const look = this.chompLook;
      look.since = t;
      // Thrown forward at the snap, then easing back.
      look.lunge = t < 0.06 ? t / 0.06 : Math.max(0, 1 - (t - 0.06) / 0.24);
      const [bx, by] = place(this.cX[k], this.cY[k]);
      look.toward = Math.atan2(by - y, bx - x);
      return look;
    }
    return null;
  }

  /**
   * Draw a cell's wounds over it: a dark, ragged puncture in a pale leak of cytoplasm, closing as it heals.
   * @param {CanvasRenderingContext2D} ctx in world units
   * @param {number} id
   * @param {number} x where the cell is drawn
   * @param {number} y
   * @param {number} r its radius
   * @param {number} aspect length over width, for where its rim is
   * @param {number} facing radians
   * @param {Phenotype} p
   */
  drawWounds(ctx, id, x, y, r, aspect, facing, p) {
    for (let k = 0; k < this.wounds; k++) {
      if (this.wId[k] !== id) continue;
      const open = 1 - this.healed(k, this.time);
      if (open <= 0) continue;
      const sev = this.wSeverity[k];
      const a = this.wAngle[k];
      // On the rim, in the body's frame, then turned with the body.
      const bx = Math.cos(a) * r * aspect * 0.88;
      const by = Math.sin(a) * r * 0.88;
      const cx = x + bx * Math.cos(facing) - by * Math.sin(facing);
      const cy = y + bx * Math.sin(facing) + by * Math.cos(facing);
      const size = r * (0.07 + 0.1 * sev) * (0.4 + 0.6 * open);
      ctx.save();
      ctx.translate(cx, cy);
      // Lay the tear along the membrane.
      ctx.rotate(facing + a + Math.PI / 2);
      const pale = hsl(p.hue, p.saturation * 0.4, Math.min(0.92, p.lightness + 0.35), 0.45 * open);
      // Cytoplasm welling out: a pale glow that fades as the wound seals.
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 3);
      glow.addColorStop(0, pale);
      glow.addColorStop(1, hsl(p.hue, p.saturation * 0.4, Math.min(0.92, p.lightness + 0.35), 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, size * 3, 0, Math.PI * 2);
      ctx.fill();
      // The hole: a dark slit, deepest at its middle, narrowing as it closes.
      const hole = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.5);
      hole.addColorStop(0, `rgba(24, 8, 12, ${(0.85 * open).toFixed(3)})`);
      hole.addColorStop(0.6, `rgba(40, 14, 20, ${(0.55 * open).toFixed(3)})`);
      hole.addColorStop(1, "rgba(40, 14, 20, 0)");
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 1.5, size * (0.35 + 0.35 * open), 0, 0, Math.PI * 2);
      ctx.fill();
      // Torn lips: a ragged edge on each side of the slit.
      ctx.strokeStyle = hsl(p.hue, p.saturation * 0.5, Math.min(0.9, p.lightness + 0.28), 0.75 * open);
      ctx.lineWidth = Math.max(0.25, r * 0.025);
      ctx.lineJoin = "round";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        for (let n = 0; n <= 5; n++) {
          const t = n / 5;
          const jag = ((id * 7 + k * 5 + n * 3 + (side > 0 ? 1 : 0)) % 3) / 2;
          const px = (t - 0.5) * size * 2.6;
          const py = side * size * (0.3 + 0.25 * open) * (1 - (2 * t - 1) ** 2) * (0.6 + 0.6 * jag);
          if (n === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /**
   * Draw the debris: soft granules that fade as they drift, and flecks shrinking into a hunter's mouth.
   * @param {CanvasRenderingContext2D} ctx in world units, camera applied
   * @param {Camera} camera
   * @param {number} width arena width, for wrapping
   * @param {number} height
   */
  drawDebris(ctx, camera, width, height) {
    for (let k = 0; k < this.debris; k++) {
      const t = this.dAge[k] / this.dLife[k];
      const x = camera.x + wrapDelta(this.dx[k] - camera.x, width);
      const y = camera.y + wrapDelta(this.dy[k] - camera.y, height);
      const size = this.dSwallowed[k] ? this.dSize[k] * (1 - 0.6 * t) : this.dSize[k] * (1 - 0.3 * t);
      ctx.fillStyle = hsl(this.dHue[k], 0.35, 0.72, (this.dSwallowed[k] ? 0.85 : 0.65) * (1 - t));
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
