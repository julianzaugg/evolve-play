// @ts-check
// Module worker that builds spherical-planet terrain chunks off the main thread.

import { createFlora } from "../../core/flora.js";
import { createRocks } from "../../core/rocks.js";
import { createSurface, worldOfBody } from "../../core/planet.js";
import { buildChunk, chunkTransferables } from "./chunk-mesh.js";
import { buildRiverFace } from "./river-map.js";

/** @type {import("../../core/world.js").World | null} */
let world = null;
/** @type {import("../../core/planet.js").Surface | null} */
let surface = null;
/** @type {{ flora: import("../../core/flora.js").Flora, rocks: import("../../core/rocks.js").Rocks } | null} */
let grown = null;
let generation = 0;
/** How many times the marks on the ground have been sent. */
let revision = 0;

/** @param {any} msg @param {Transferable[]} [transfer] */
const post = (msg, transfer = []) => /** @type {any} */ (self).postMessage(msg, transfer);

self.onmessage = (/** @type {MessageEvent} */ event) => {
  const msg = event.data;
  if (msg.type === "init") {
    // The rivers and winds come ready made, or every worker would work them out again.
    world = worldOfBody(msg.seed, msg.params, { grid: false, waterCycle: msg.waterCycle });
    surface = createSurface(world, msg.params, { waters: msg.waters });
    surface.marks = msg.marks;
    revision = msg.revision;
    grown = { flora: createFlora(surface, { species: msg.species }), rocks: createRocks(surface) };
    generation = msg.generation;
    return;
  }
  if (msg.type === "marks") {
    if (surface) surface.marks = msg.marks;
    revision = msg.revision;
    return;
  }
  if (msg.generation !== generation || !world || !surface) {
    // Stale request from a previous seed or relief: report it so the pool frees the worker.
    post({ type: "skip", key: msg.key, generation: msg.generation });
    return;
  }
  if (msg.type === "chunk") {
    const chunk = buildChunk(surface, msg.face, msg.level, msg.i, msg.j, undefined, grown);
    post({ type: "chunk", key: msg.key, generation, revision, chunk }, chunkTransferables(chunk));
  } else if (msg.type === "rivers") {
    const data = buildRiverFace(surface, msg.face, msg.size);
    post({ type: "rivers", face: msg.face, generation, data }, [data.buffer]);
  }
};
