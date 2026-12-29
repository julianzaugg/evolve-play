// @ts-check
// What goes on in a world's ground once it has been set off: volcanoes that build their mountain and burn on, and
// canyons that tear open. It belongs to the world and not to the ship's visit, so it runs its course whether or
// not the ship stays to watch: every tick where the ship is, and with the slow life of worlds anywhere else.

import { MARKS_MOST, reachOf } from "../ground-marks.js";
import { angleBetween } from "../space/sphere-walk.js";
import { AIR_MAX } from "../space/terraform.js";
import { PLANET_RADIUS } from "../world.js";
import { CITY_RADIUS } from "./space-surface.js";
import { BLOWS } from "./space-tools.js";

/** @typedef {import("../ground-marks.js").Mark} Mark */
/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("./space.js").WorldState} WorldState */

/** Plain data, saved with its world: `t` seconds since it began, `dir` its middle. @typedef {{ kind: "volcano" | "canyon", dir: number[], t: number }} Upheaval */

const LEAVES = Object.freeze({ volcano: "cone", canyon: "canyon" });

/** The mark an upheaval is making: the latest of its kind at its place. @param {WorldState} state @param {Upheaval} u */
export const markOf = (state, u) => state.marks.findLast((m) => m.kind === LEAVES[u.kind] && m.dir.every((v, k) => v === u.dir[k])) ?? null;

/** The ground under a mark is not what it was: whoever draws it is told, and so is whatever lives there if the ship is by. @param {SpaceStage} stage @param {WorldState} state @param {Mark} m */
export function changed(stage, state, m) {
  state.touched = true;
  const reach = reachOf(m);
  stage.events.push({ type: "ground", star: state.star, world: state.world, dir: [...m.dir], reach });
  if (stage.scene?.state === state) stage.scene.works.drown(m.dir, reach);
}

/** Lay a mark on a world's ground. @param {SpaceStage} stage @param {WorldState} state @param {Mark} m */
export function lay(stage, state, m) {
  const { marks } = state;
  marks.push(m);
  if (marks.length > MARKS_MOST) changed(stage, state, /** @type {Mark} */ (marks.shift()));
  changed(stage, state, m);
}

/** @param {SpaceStage} stage @param {WorldState} state @param {number} dt seconds */
export function tickUpheavals(stage, state, dt) {
  if (!state.upheavals.length) return;
  for (const u of state.upheavals) {
    u.t += dt;
    if (u.kind === "volcano") burn(stage, state, u, dt);
    else tear(stage, state, u);
  }
  if (state.upheavals.some(over)) state.upheavals = state.upheavals.filter((u) => !over(u));
}

/** @param {Upheaval} u */
const over = (u) => u.t >= (u.kind === "volcano" ? BLOWS.volcano.seconds : BLOWS.canyon.grows);

/** @param {SpaceStage} stage @param {WorldState} state @param {Upheaval} u @param {number} dt */
function burn(stage, state, u, dt) {
  const v = BLOWS.volcano;
  const { climate } = state;
  // Never more than its whole length gives, however long the last step.
  const share = Math.max(0, Math.min(dt, v.seconds - (u.t - dt))) / v.seconds;
  climate.heat += v.warms * share;
  climate.air = Math.min(AIR_MAX, climate.air + v.thickens * share);
  state.touched = true;
  const grown = Math.min(1, u.t / v.grows);
  const cone = markOf(state, u);
  const was = cone ? cone.amount / v.height : 0;
  if (was >= grown || (grown < 1 && grown - was < 0.04)) return;
  if (cone) {
    cone.amount = v.height * grown;
    changed(stage, state, cone);
    return;
  }
  // Under a city its shield saved the mountain cannot rise.
  const radius = PLANET_RADIUS * (stage.planetOf(state.star, state.world)?.radius ?? 1);
  if (state.cities.some((c) => c.dir && c.fallen < 2 && angleBetween(c.dir, u.dir) * radius < CITY_RADIUS + v.radius * 0.5)) return;
  lay(stage, state, { kind: "cone", dir: [...u.dir], radius: v.radius, amount: v.height * grown, share: 1, burn: 0.95 });
}

/** @param {SpaceStage} stage @param {WorldState} state @param {Upheaval} u */
function tear(stage, state, u) {
  const gorge = markOf(state, u);
  if (!gorge) return;
  const open = Math.min(1, 0.05 + 0.95 * Math.sqrt(u.t / BLOWS.canyon.grows));
  if (open <= gorge.share || (open < 1 && open - gorge.share < 0.05)) return;
  gorge.share = open;
  changed(stage, state, gorge);
}
