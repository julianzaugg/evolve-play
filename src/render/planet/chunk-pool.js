// @ts-check
// A pool of chunk workers with a priority queue. The caller asks for nodes each frame in priority order;
// the pool keeps every worker busy with the most urgent ones and hands results back as they arrive.

/** @typedef {import("./chunk-mesh.js").ChunkData} ChunkData */

/**
 * @typedef {object} ChunkRequest
 * @property {number} key
 * @property {number} face
 * @property {number} level
 * @property {number} i
 * @property {number} j
 */

/** Requests in flight per worker, so a worker never idles waiting for the next message. */
const DEPTH = 2;

export class ChunkPool {
  /**
   * @param {(chunk: ChunkData, key: number, revision: number) => void} onChunk `revision` which marks on the
   *   ground it was built with (see `mark`)
   * @param {number} [size] number of workers
   */
  constructor(onChunk, size) {
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
    const n = size ?? Math.max(2, Math.min(8, cores - 1));
    this.onChunk = onChunk;
    /** @type {((face: number, data: Uint8Array) => void) | null} a face of the river map is ready */
    this.onRivers = null;
    this.generation = 0;
    /** Counts the marks sent to the workers. */
    this.revision = 0;
    /** @type {Worker[]} */
    this.workers = [];
    /** @type {number[]} */
    this.busy = [];
    /** @type {Set<number>} */
    this.inFlight = new Set();
    /** @type {ChunkRequest[]} */
    this.queue = [];
    for (let w = 0; w < n; w++) {
      const worker = new Worker(new URL("./chunk-worker.js", import.meta.url), { type: "module" });
      worker.onmessage = (e) => this.receive(w, e.data);
      worker.onerror = (e) => console.error("chunk worker error", e.message);
      this.workers.push(worker);
      this.busy.push(0);
    }
  }

  /**
   * Start a new world: every queued and in-flight request from the old one is dropped.
   * @param {string} seed
   * @param {import("../../core/planet.js").PlanetParams} params
   * @param {import("../../core/flora.js").Flora} flora the body's plants, whose species, and the ground they
   *   stand on, the workers share
   */
  init(seed, params, flora) {
    this.generation++;
    this.queue.length = 0;
    this.inFlight.clear();
    const { species, surface } = flora;
    const { waterCycle } = surface.world;
    const waters = surface.waters ?? undefined;
    for (const w of this.workers) w.postMessage({ type: "init", seed, params, waterCycle, waters, species, marks: surface.marks, revision: this.revision, generation: this.generation });
  }

  /**
   * The ground has been changed here and there: every chunk asked for from now on is built with these marks.
   * @param {readonly import("../../core/ground-marks.js").Mark[]} marks
   * @returns {number} the revision such chunks come back with
   */
  mark(marks) {
    this.revision++;
    for (const w of this.workers) w.postMessage({ type: "marks", marks, revision: this.revision });
    return this.revision;
  }

  /**
   * Replace the queue with these requests, most urgent first. Nodes already in flight are skipped.
   * @param {ChunkRequest[]} requests
   */
  request(requests) {
    this.queue = requests.filter((r) => !this.inFlight.has(r.key));
    this.pump();
  }

  /**
   * Ask for the body's river map (see river-map.js), a face to each worker in turn.
   * @param {number} size
   * @param {readonly number[]} [faces] only these
   */
  requestRivers(size, faces = [0, 1, 2, 3, 4, 5]) {
    for (const face of faces) {
      const w = face % this.workers.length;
      this.busy[w]++;
      this.workers[w].postMessage({ type: "rivers", generation: this.generation, face, size });
    }
  }

  /** Requests waiting plus in flight. */
  get pending() {
    return this.queue.length + this.inFlight.size;
  }

  pump() {
    for (let w = 0; w < this.workers.length; w++) {
      while (this.busy[w] < DEPTH && this.queue.length) {
        const r = /** @type {ChunkRequest} */ (this.queue.shift());
        if (this.inFlight.has(r.key)) continue;
        this.inFlight.add(r.key);
        this.busy[w]++;
        this.workers[w].postMessage({ type: "chunk", generation: this.generation, ...r });
      }
    }
  }

  /**
   * @param {number} w
   * @param {any} msg
   */
  receive(w, msg) {
    this.busy[w] = Math.max(0, this.busy[w] - 1);
    if (msg.type === "chunk" && msg.generation === this.generation) {
      this.inFlight.delete(msg.key);
      this.onChunk(msg.chunk, msg.key, msg.revision);
    } else if (msg.type === "rivers") {
      if (msg.generation === this.generation) this.onRivers?.(msg.face, msg.data);
    } else if (msg.generation === this.generation) {
      this.inFlight.delete(msg.key);
    }
    this.pump();
  }

  dispose() {
    for (const w of this.workers) w.terminate();
    this.workers.length = 0;
  }
}
