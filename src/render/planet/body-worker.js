// @ts-check
// Module worker that works out the costly parts of a changed world: its winds, rivers and plants,
// and its picture from afar. They are plain data, so the page makes the world from them in
// a few milliseconds and never stalls.

import { createFlora } from "../../core/flora.js";
import { createSurface, worldOfBody } from "../../core/planet.js";
import { worldPicture } from "./world-picture.js";

/** Width of the picture made of it, texels. */
const PICTURE = 512;

self.onmessage = (/** @type {MessageEvent} */ event) => {
  const { job, seed, params, seaBias, plants, marks } = event.data;
  const world = worldOfBody(seed, params, { grid: false, seaBias });
  const surface = createSurface(world, params);
  const waters = surface.waters ?? undefined;
  // Null keeps the plants the page has.
  const species = plants ? createFlora(surface).species : null;
  // Only once the rivers and plants are settled: they are the world's own, whatever was done to its ground.
  surface.marks = marks;
  const picture = worldPicture(world, params, surface, PICTURE);
  /** @type {any} */ (self).postMessage({ job, waterCycle: world.waterCycle, waters, species, picture }, [picture.buffer]);
};
