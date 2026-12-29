// @ts-check
// What the ship on the ring can do, as bars beside the numbers, each marked with where the ship was when the
// yard opened, so what a piece gives and what it costs are seen together.

import { partsFor } from "../../core/space/ship-parts.js";
import { MASS_MOST, PIECES_MOST } from "../../core/space/ship.js";
import { StatBars } from "../build-editor/stat-bars.js";

/** @typedef {import("../../core/space/ship.js").ShipStats} ShipStats */

const beam = (/** @type {number} */ v) => (v ? v.toFixed(2) : "none");
const fire = (/** @type {number} */ v) => (v ? String(Math.round(v)) : "none");

/** `power` for what only a fitting of its own gives. @type {readonly { key: keyof ShipStats, label: string, most: number, show: (v: number) => string, hint: string, power?: import("../../core/space/ship-parts.js").Power }[]} */
const BARS = Object.freeze([
  { key: "speed", label: "Speed", most: 1.8, show: (v) => v.toFixed(2), hint: "Engines against weight and a broad front" },
  { key: "turn", label: "Turning", most: 2.2, show: (v) => v.toFixed(2), hint: "Wings, and engines that point down, against weight" },
  { key: "range", label: "Jump", most: 75, show: (v) => `${Math.round(v)} ly`, hint: "Light years on one jump: stored energy against weight and thirsty engines" },
  { key: "energy", label: "Energy", most: 240, show: (v) => String(Math.round(v)), hint: "Room in the hull, and fuel tanks" },
  { key: "hull", label: "Hull", most: 320, show: (v) => String(Math.round(v)), hint: "Damage it can take: a big hull, and armour" },
  { key: "hold", label: "Hold", most: 16, show: (v) => String(v), hint: "Kinds of living thing it can carry: room, cargo pods and gardens" },
  { key: "lift", label: "Lifting", most: 2, show: beam, hint: "Taking animals and seeds aboard, and how fast", power: "lift" },
  { key: "climate", label: "Climate", most: 2, show: beam, hint: "Changing heat, air and water, and how fast", power: "climate" },
  { key: "land", label: "Ground", most: 2, show: beam, hint: "Shaping the land, volcanoes, canyons and asteroids, and how fast", power: "land" },
  { key: "guns", label: "Guns", most: 60, show: fire, hint: "Damage a second to raiders, half to walls", power: "guns" },
  { key: "laser", label: "Laser", most: 60, show: fire, hint: "Damage a second to raiders and walls", power: "laser" },
  { key: "missiles", label: "Missiles", most: 60, show: fire, hint: "Seek raiders, or fall on a city", power: "missiles" },
  { key: "bombs", label: "Bombs", most: 60, show: fire, hint: "For cities only. Also lets the ship carry a Planet Buster", power: "bombs" },
]);

export class YardStats extends StatBars {
  /** @param {HTMLElement} root */
  constructor(root) {
    super(root, BARS.map((b) => (b.power ? { ...b, may: true, hint: `${b.hint}. From: ${partsFor(b.power).join(", ")}` } : b)), { hint: "Every piece weighs, and the yards work on it as long as it is heavy", lines: 2 });
  }

  /**
   * @param {ShipStats} now @param {ShipStats} was
   * @param {{ faults: string[], loose: number, pieces: number, seconds: number }} more
   */
  showShip(now, was, { faults, loose, pieces, seconds }) {
    super.show(now, was, {
      lines: [`Weight ${now.mass.toFixed(1)} of ${MASS_MOST} · ${seconds} s in the yard`, `${pieces} of ${PIECES_MOST} pieces`],
      faults,
      hints: loose ? [loose === 1 ? "One piece hangs loose and does nothing" : `${loose} pieces hang loose and do nothing`] : [],
    });
  }
}
