// @ts-check
// Putting a body together as a player would, from a bare trunk whose spine is bent and whose limbs are set on and stood on
// the ground (`applyEdit`, limb-care.js), so nothing made here is a body the editor could not make. The Creature stage's
// designs (creature-designs.js) and the random bodies of the test pages are both built with it. Pure.

import { anatomyOf } from "./build.js";
import { applyEdit, leapSession } from "./edit.js";
import { A } from "./genes.js";
import { hangArm, sideOf } from "./limb-care.js";
import { dragHandle, limbHandles, limbLowest, limbOf, limbShapeJoints, shapeFromBalls, turner } from "./limb-pose.js";
import { sculpt } from "./sculpts.js";
import { readChain, withChain } from "./spine.js";
import * as V from "./vec3.js";

/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./build.js").Part} Part */
/** @typedef {import("../rng.js").Rng} Rng */

/** How a trunk is held: along the ground, up on end, reared before its hind part, or leaning forward by degrees. @typedef {"level" | "upright" | "reared" | "stooped" | "leaning" | "low"} Trunk */

/** The vertebrae of a trunk with no neck and no tail, its two of the head counted. */
export const TRUNK = 11;

/** @param {AnatomyGenes} a */
const plain = (a) => anatomyOf(a, null, { rigblocks: "genes" });

/**
 * The spine's directions for a trunk: the head level, then as the trunk stands, then the tail let down level.
 * @param {Trunk} trunk @param {number} count @param {number} neck @param {number} tail @param {Rng} r
 */
function dirsOf(trunk, count, neck, tail, r) {
  const steep = trunk === "upright" ? r.range(1.1, 1.4) : trunk === "reared" ? r.range(0.9, 1.25) : trunk === "stooped" ? r.range(0.45, 0.7) : trunk === "leaning" ? r.range(0.24, 0.34) : trunk === "low" ? 0 : r.range(-0.08, 0.12);
  const body = count - tail;
  const until = trunk === "reared" ? Math.round(neck + (body - neck) * 0.42) : body;
  const lift = neck > 1 && trunk === "level" ? r.range(0.55, 1.05) : 0;
  const wave = r.range(-0.08, 0.08);
  /** @type {number[]} */
  const want = [];
  for (let i = 0; i < count - 1; i++) want.push(i < 2 ? 0 : i < 2 + neck && lift ? -lift : i < until ? -steep : i < body ? wave : -0.18);
  // Eased, so the spine curves and never kinks.
  for (let k = 0; k < 2; k++) for (let i = 1; i + 1 < want.length; i++) want[i] = (want[i - 1] + 2 * want[i] + want[i + 1]) / 4;
  return want;
}

/** How far a limb stretches, metres. @param {Part} p */
function reachOf(p) {
  let l = 0;
  for (let k = 0; k + 1 < p.joints.length; k++) l += Math.hypot(...p.joints[k + 1].map((v, i) => v - p.joints[k][i]));
  return l;
}

/** @param {string} preset @returns {import("./genes.js").SlotKind} */
const blockOf = (preset) => (preset.endsWith("Eye") ? "eye" : MOUTHS.has(preset) ? "mouth" : preset === "antenna" || preset === "barbel" ? "feeler" : DETAILS.has(preset) ? "detail" : "app");
const MOUTHS = new Set(["jaw", "teeth", "beak", "hookBeak"]);
const DETAILS = new Set(["crest", "spikes", "plates", "horn", "curvedHorn", "ramHorn", "antlers", "neckSpines", "bodyStuds"]);

export class Composer {
  /** @param {Rng} r its own stream */
  constructor(r) {
    this.r = r;
    /** @type {AnatomyGenes} */
    this.a = sculpt("blank");
    this.session = leapSession(this.a, null, { all: true });
    this.shop = { build: plain, session: this.session };
    this.count = TRUNK;
    this.neck = 0;
  }

  /**
   * Bend and flesh the spine.
   * @param {{ trunk: Trunk, neck: number, tail: number, girth: [number, number], waist?: [number, number], spacing?: [number, number], depth?: number, taper?: number }} o `neck` and `tail` in vertebrae; `waist` how
   *   much the middle swells; `depth` how much deeper than wide it is made; `taper` how thick the tail begins
   */
  trunk({ trunk, neck, tail, girth, waist: swell = [0.75, 1.1], spacing = [0.052, 0.07], depth = 0, taper = 0.75 }) {
    const { r } = this;
    const count = (this.count = Math.min(32, TRUNK + neck + tail));
    this.neck = neck;
    const thickness = r.range(...girth);
    const waist = r.range(...swell);
    this.a = withChain(this.a, {
      ...readChain(this.a),
      count,
      spacing: r.range(...spacing),
      thickness,
      dirs: dirsOf(trunk, count, neck, tail, r),
      widths: Array.from({ length: count }, (_, i) => {
        if (i < 2) return 0.8 + 0.12 * i;
        if (i < 2 + neck) return 0.55;
        if (i >= count - tail) return taper * (1 - (i - (count - tail)) / tail) ** 0.8 + 0.12;
        const u = (i - 2 - neck) / (count - tail - neck - 2);
        return 0.95 + 0.25 * Math.sin(Math.PI * u) * waist;
      }),
      depthExps: Array.from({ length: count }, () => depth + r.range(-0.12, 0.2)),
    });
    return thickness;
  }

  /** A place along the trunk proper, whatever neck and tail it has. @param {number} u */
  along(u) {
    const { count, neck } = this;
    const trunk = TRUNK / count;
    const from = (2 + neck) / count;
    const head = 2 / TRUNK;
    return u <= head ? (u * TRUNK) / count : from + ((u - head) / (1 - head)) * (trunk - 2 / count) * 0.98;
  }

  /** Set a part on. @param {string} preset @param {number} [at] of the whole body @param {number} [around] @param {Record<string, number>} [genes] @returns {number} its slot */
  add(preset, at, around, genes) {
    const got = applyEdit(this.a, { op: "add", preset, at, around }, this.session);
    if (!got.ok) throw new Error(`${preset}: ${got.reason}`);
    this.a = genes ? applyEdit(got.anat, { op: "setSlot", kind: blockOf(preset), slot: got.slot, values: genes }, this.session).anat : got.anat;
    return got.slot;
  }

  /** @param {number} slot @param {import("./vec3.js").Vec3[]} points */
  shape(slot, points) {
    const w = applyEdit(this.a, { op: "shape", slot, points }, this.session);
    if (w.ok) this.a = w.anat;
  }

  /** @param {import("./build.js").Anatomy} body @param {number} slot @returns {Part} */
  limb(body, slot) {
    return /** @type {Part} */ (limbOf(body, slot, sideOf(this.a, slot)));
  }

  /**
   * Stand tentacles round the body, bowed out from it, each clear of the next.
   * @param {number[]} slots @param {number} share how high they hold it, of their length
   */
  spread(slots, share) {
    const body = plain(this.a);
    slots.forEach((s, i) => {
      const part = this.limb(body, s);
      const long = reachOf(part);
      const fan = (slots.length > 1 ? 0.5 - i / (slots.length - 1) : 0) * 1.1;
      const [x, y] = [Math.sin(fan), Math.cos(fan) * (part.side || 1)];
      const at = (/** @type {number} */ out, /** @type {number} */ up) => /** @type {[number, number, number]} */ ([part.joints[0][0] + x * out * long, part.joints[0][1] + y * out * long, part.joints[0][2] + up * long]);
      this.shape(s, shapeFromBalls(body, part, [at(0.42, -0.1 * share), at(0.62, -share)]));
    });
  }

  /**
   * Stand legs of bone on one ground, their feet under or a little ahead of their hips and beside each other.
   * @param {number[]} slots @param {number} share how far of its reach the shortest-standing leg is let down @param {number} [apart] how far out from the hip its foot stands, of the body's scale
   */
  stand(slots, share, apart = 0.045) {
    let body = plain(this.a);
    const drop = Math.min(...slots.map((s) => reachOf(this.limb(body, s)))) * share;
    const ground = Math.min(...slots.map((s) => this.limb(body, s).joints[0][2])) - drop;
    for (const s of slots) {
      const part = this.limb(body, s);
      const root = part.joints[0];
      const foot = part.joints[part.joints.length - 1];
      const out = part.side === 0 ? 0 : part.side * (Math.abs(root[1]) * 1.15 + apart * body.scale);
      const joints = limbShapeJoints(part).map((j) => part.joints[j]);
      const handles = limbHandles(part);
      const to = /** @type {[number, number, number]} */ ([root[0] + this.r.range(-0.03, 0.05) * body.scale, out, ground + foot[2] - limbLowest(body, part)]);
      this.shape(s, shapeFromBalls(body, part, dragHandle(root, joints, handles, handles.length - 1, to)));
      body = plain(this.a);
    }
  }

  /** Let an arm hang, held a little away from the flank, or the skin is one with it. @param {number} slot */
  hang(slot) {
    this.a = hangArm(this.shop, this.a, slot);
    const body = plain(this.a);
    const part = this.limb(body, slot);
    const shape = shapeFromBalls(body, part, limbShapeJoints(part).map((j) => part.joints[j]));
    const turn = turner(V.normalize(shape[shape.length - 1]), V.normalize([0.3, 0.6, -0.85]));
    this.shape(slot, shape.map((q) => turn(q)));
  }

  /** @param {number} size the size gene */
  size(size) {
    this.a[A.header.size] = size;
  }
}
