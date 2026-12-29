// @ts-check
// What a people must know before it can build a part or a frame (docs/design/vehicle-editor.md, "Technology"). A part
// names one of these; the editor is told which are known (a set of keys) and nothing else about how they are learned,
// so the technology tree decides that alone. The keys are the tree's own. Pure.

/** @typedef {{ label: string, needs: readonly string[] }} KnowHow */

/** @param {string} label @param {string[]} needs @returns {KnowHow} */
const k = (label, ...needs) => Object.freeze({ label, needs: Object.freeze(needs) });

/** What vehicles wait for, each after what it rests on; what rests on nothing here is a tribe's. @type {Readonly<Record<string, KnowHow>>} */
export const KNOW_HOW = Object.freeze({
  rafts: k("Rafts"),
  metal: k("Metal"),
  wheel: k("Wheel and roads", "metal"),
  sails: k("Sails", "rafts"),
  siege: k("Engines of war", "metal"),
  iron: k("Iron", "metal"),
  powder: k("Gunpowder", "iron"),
  balloons: k("Balloons", "sails"),
  steam: k("Steam", "iron"),
  steel: k("Steel", "steam"),
  electricity: k("Electricity", "steam"),
  engines: k("Engines", "electricity"),
  flight: k("Flight", "engines"),
  computing: k("Computing", "engines"),
  rockets: k("Rockets", "engines"),
  clean: k("Clean power", "computing"),
});

/** How far a people may have come, for trying things out: each adds to the one before. */
export const ERAS = Object.freeze([
  { key: "early", label: "Early city", adds: ["rafts", "metal", "wheel"] },
  { key: "middle", label: "Sails and siege", adds: ["sails", "siege", "iron", "powder", "balloons"] },
  { key: "steam", label: "Steam", adds: ["steam", "steel", "electricity"] },
  { key: "engines", label: "Engines and flight", adds: ["engines", "flight"] },
  { key: "late", label: "Rockets and clean power", adds: ["computing", "rockets", "clean"] },
]);

/** Everything known by an era; an unknown one is the last. @param {string} [era] @returns {Set<string>} */
export function knownBy(era) {
  const last = ERAS.findIndex((e) => e.key === era);
  return new Set(ERAS.slice(0, last < 0 ? ERAS.length : last + 1).flatMap((e) => e.adds));
}
/** @param {string} key "" for what anybody can make @param {ReadonlySet<string>} known */
export const knows = (key, known) => !key || known.has(key);
