// @ts-check
// The mesh worker: meshes anatomies off the main thread. Workers ignore import maps, so this imports only
// relative, pure files and never three. The latest job wins: a job that arrives while another is queued
// replaces it, so a fast drag never builds a backlog of stale meshes.

import { meshAnatomy } from "./mesh-job.js";

/** @typedef {{ id: number, anatomy: import("../../core/anatomy/build.js").Anatomy, quality: "draft" | "live" | "refine" }} Job */

/** @type {Job | null} */
let pending = null;
let scheduled = false;

self.onmessage = (/** @type {MessageEvent<Job>} */ e) => {
  pending = e.data;
  if (!scheduled) {
    scheduled = true;
    setTimeout(run, 0);
  }
};

function run() {
  scheduled = false;
  const job = pending;
  pending = null;
  if (!job) return;
  const m = meshAnatomy(job.anatomy, job.quality);
  /** @type {any} */ (self).postMessage({ id: job.id, ...m }, [m.positions.buffer, m.normals.buffer, m.indices.buffer, m.skinIndex.buffer, m.skinWeight.buffer, m.region.buffer, m.flow.buffer, ...(m.soft ? [m.soft.buffer] : [])]);
  if (pending && !scheduled) {
    scheduled = true;
    setTimeout(run, 0);
  }
}
