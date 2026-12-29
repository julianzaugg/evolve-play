// @ts-check
// How a creature of the test pages goes up to a thing to take it: what a player would press.

import { clamp } from "../../src/render/body-rig/math.js";

/** @param {import("../../src/render/body-rig/rig.js").BodyRig} rig @param {import("../../src/render/body-rig/hold.js").Thing} thing @returns {{ throttle: number, steer: number, rise: number, there: boolean }} */
export function goTo(rig, thing) {
  const L = rig.L;
  const [far, off, up] = rig.hold.toward(thing);
  const wet = rig.medium === "water";
  // A swimmer cannot stop dead: it begins to take a thing as it comes up to it, and brakes for it.
  const near = wet ? 0.22 * L : 0.035 * L;
  const aside = wet ? 0.2 * L : 0.12 * L;
  const there = Math.abs(far) < near && Math.abs(off) < aside && Math.abs(up) < 0.2 * L;
  if (there) return { throttle: 0, steer: 0, rise: 0, there: Math.abs(rig.speed) < (wet ? 0.6 : 0.05) * L };
  // Turned as it goes; one that is beside the thing goes on past it and comes round again.
  const steer = far > (wet ? 0.1 : 0.25) * L ? clamp((3 * off) / Math.max(far, 0.4 * L), -1, 1) : 0;
  return { throttle: clamp(((wet ? 1 : 1.6) * far) / L, -0.5, wet ? 0.6 : 0.75) || 0, steer, rise: wet ? clamp((3 * up) / L, -1, 1) : 0, there: false };
}
