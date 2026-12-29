// @ts-check
// One cell drawn in 3D, for views that show a cell on its own (the 3D spike's gallery, editor previews): a
// `CellBatch` of one, so a lone cell and a pool of cells are drawn by the same code. Render-only.
//
// Frame: the cell's nose points along +x, its right flank along +z, its back up +y; place and turn it with
// `group`, or pass its heading to `update`.

import { CELL_STYLES, CellBatch } from "./cell-batch.js";

export { CELL_STYLES };

/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */
/** @typedef {import("./cell-batch.js").CellStyle} CellStyle */
/** @typedef {import("./cell-batch.js").CellBatchPose} CellBatchPose */

/**
 * How a lone cell is drawn this frame: any of a batch's pose (`CellBatchPose`), its velocity along three's
 * z given as `vz`.
 * @typedef {Partial<CellBatchPose> & { vz?: number }} CellPose
 */

/** The pose fields passed through to the batch as they are. */
const PASSED = /** @type {const} */ (["beat", "stroke", "gaze", "bite", "fed", "face", "flagella", "round", "dartReady", "toxinReady", "jetPulse", "mood", "dent", "dentAt", "reachAt", "reach", "grab", "holdX", "holdY", "holdR", "flex", "ripple", "bend", "surge", "yearn", "gulp", "ball", "contacts", "contactCount"]);

/** A cell drawn in 3D. Build once per cell; call `update` each frame; `dispose` when it goes. */
export class CellModel {
  /**
   * @param {Phenotype} p
   * @param {number} seed per-organism decoration seed, as the 2D renderer's
   * @param {{ style?: CellStyle, detail?: "full" | "mid" | "low" }} [options]
   */
  constructor(p, seed, options = {}) {
    this.p = p;
    this.seed = seed;
    this.detail = options.detail ?? "full";
    this.batch = new CellBatch({ style: options.style, capacity: 1, fine: true });
    /** The whole cell; place it as the cell moves. */
    this.group = this.batch.group;
    /** @type {CellBatchPose} */
    this.pose = { x: 0, y: 0, heading: 0 };
  }

  /**
   * Pose the cell for a frame.
   * @param {number} time seconds
   * @param {CellPose} [pose]
   */
  update(time, pose = {}) {
    const look = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (this.pose));
    for (const key of PASSED) look[key] = pose[key];
    this.pose.heading = pose.heading ?? 0;
    this.pose.vx = pose.vx ?? 0;
    this.pose.vy = pose.vz ?? pose.vy ?? 0;
    this.pose.detail = this.detail;
    this.batch.begin(time);
    this.batch.add(0, this.p, this.seed, this.pose);
    this.batch.end();
  }

  dispose() {
    this.batch.dispose();
  }
}
