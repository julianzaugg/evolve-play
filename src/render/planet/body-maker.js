// @ts-check
// Makes changed worlds off the main thread (body-worker.js). One at a time; while one is being made only the
// newest request waits, so a world under a beam is rebuilt as often as the worker can manage and no more.

import { createSurface, worldOfBody } from "../../core/planet.js";

/** @typedef {import("../../core/planet.js").PlanetParams} PlanetParams */

/**
 * @typedef {object} MadeBody
 * @property {PlanetParams} params
 * @property {import("../../core/world.js").World} world
 * @property {import("../../core/planet.js").Surface} surface
 * @property {import("../../core/flora.js").PlantSpecies[] | null} species plants evolved for it, or null to keep those it has
 * @property {Uint8ClampedArray} picture see `worldPicture`
 */

/** A body to make; `plants` whether to evolve its plants anew; `marks` what has been done to its ground, a list that is kept. @typedef {{ seed: string, params: PlanetParams, seaBias: number, plants: boolean, marks?: readonly import("../../core/ground-marks.js").Mark[], done: (made: MadeBody) => void }} Job */

export class BodyMaker {
  constructor() {
    /** @type {Worker | null} */
    this.worker = null;
    /** @type {Job | null} */
    this.now = null;
    /** @type {Job | null} */
    this.next = null;
    this.job = 0;
  }

  get busy() {
    return this.now !== null;
  }

  /** @param {Job} job */
  make(job) {
    if (this.now) {
      this.next = job;
      return;
    }
    if (!this.worker) {
      this.worker = new Worker(new URL("./body-worker.js", import.meta.url), { type: "module" });
      this.worker.onmessage = (e) => this.receive(e.data);
      this.worker.onerror = (e) => {
        console.error("body worker error", e.message);
        this.now = null;
      };
    }
    this.now = job;
    this.worker.postMessage({ job: ++this.job, seed: job.seed, params: job.params, seaBias: job.seaBias, plants: job.plants, marks: job.marks ?? [] });
  }

  /** @param {any} msg */
  receive(msg) {
    const job = this.now;
    this.now = null;
    if (!job || msg.job !== this.job) return;
    const world = worldOfBody(job.seed, job.params, { grid: false, waterCycle: msg.waterCycle, seaBias: job.seaBias });
    const surface = createSurface(world, job.params, { waters: msg.waters });
    surface.marks = job.marks ?? [];
    job.done({ params: job.params, world, surface, species: msg.species, picture: msg.picture });
    const next = this.next;
    this.next = null;
    if (next) this.make(next);
  }

  /** Forget what is being made and what waits (another galaxy). */
  drop() {
    this.next = null;
    if (this.now) this.now.done = () => {};
  }
}
