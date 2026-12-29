// @ts-check
// Meshes anatomies in a module worker, or on the main thread when workers are unavailable. Render-side
// glue shared by the playtest pages and, later, the editor. The latest request wins: a request that arrives
// while another waits replaces it (the worker drops the stale one), so a fast drag never builds a backlog.

import { meshAnatomy } from "./mesh-job.js";
import { skinAnatomy } from "./authored-select.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("./mesh-job.js").SkinMesh} SkinMesh */

export class MeshClient {
  constructor() {
    /** @type {Worker | null} */
    this.worker = null;
    try {
      this.worker = new Worker(new URL("./mesh-worker.js", import.meta.url), { type: "module" });
    } catch {
      this.worker = null;
    }
    this.nextId = 0;
    /** @type {Map<number, (m: SkinMesh) => void>} */
    this.waiting = new Map();
    if (this.worker) this.worker.onmessage = (e) => this.waiting.get(e.data.id)?.(e.data);
  }

  /**
   * Mesh an anatomy. Jobs sent one after another are all answered; the worker only drops one that a
   * newer job replaces before it starts.
   * @param {Anatomy} anatomy
   * @param {"draft" | "live" | "refine"} quality
   * @returns {Promise<SkinMesh>}
   */
  mesh(anatomy, quality) {
    // Authored parts draw their own legs: the skin leaves their flesh out.
    anatomy = skinAnatomy(anatomy);
    const worker = this.worker;
    if (!worker) return Promise.resolve(meshAnatomy(anatomy, quality));
    const id = ++this.nextId;
    return new Promise((resolve) => {
      this.waiting.set(id, (m) => {
        this.waiting.delete(id);
        resolve(m);
      });
      worker.postMessage({ id, anatomy, quality });
    });
  }
}
