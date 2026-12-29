// @ts-check
// What a species looks like, for everything in Space that draws one: the body the Creature stage would give it (its
// genes grown, dressed in the parts made in code) and the skin meshed for it. One place, so that the herds below the
// ship and the portrait of someone speaking are the same animal, and each skin is meshed once.

import { Rng } from "../../core/rng.js";
import { develop } from "../../core/stages/creature-agents.js";
import { WornMesher, dressed } from "../3d/clay-parts/clay-view.js";
import { useRigblockFrames } from "../3d/rigblocks.js";

/** @typedef {import("../../core/space/biota.js").Species} Species */
/** @typedef {import("../3d/surface-nets.js").SkinMesh} SkinMesh */

/**
 * @typedef {object} SpeciesBody
 * @property {ReturnType<typeof dressed>} worn
 * @property {import("../../core/anatomy/physiology.js").Physiology} physiology
 * @property {number} length nose to tail, the body's own metres
 * @property {number} middle how far ahead of the body's origin the middle of that is
 * @property {number} tall its height as a share of its length
 */

/** Bodies and skins kept, the last asked for at the end. */
const KEPT = 24;

/** @type {Map<string, SpeciesBody>} */
const bodies = new Map();

/** @template T @param {Map<string, T>} map @param {string} key @param {T} value */
function keep(map, key, value) {
  map.delete(key);
  map.set(key, value);
  if (map.size > KEPT) map.delete(/** @type {string} */ (map.keys().next().value));
}

/** @param {Species} species @returns {SpeciesBody} */
export function speciesBody(species) {
  let body = bodies.get(species.id);
  if (!body) {
    // The parts made in code are hung where these fit (clay-wear.js): without them there are no mouths, eyes, hands or feet.
    useRigblockFrames();
    const { anatomy, physiology } = develop(/** @type {import("../../core/anatomy/genes.js").AnatomyGenes} */ (species.anatomy));
    // A style of no design: each species its own picks among the parts that do each job.
    const worn = dressed(anatomy, -Math.ceil(new Rng(species.id).range(1, 4096)));
    const { min, max } = anatomy.bounds;
    const length = Math.max(1e-3, max[0] - min[0]);
    body = { worn, physiology, length, middle: (max[0] + min[0]) / 2, tall: (max[2] - min[2]) / length };
  }
  keep(bodies, species.id, body);
  return body;
}

/** The skins of the species about, meshed one after another off the main thread. */
export class SpeciesSkins {
  constructor() {
    this.client = new WornMesher();
    /** @type {Map<string, SkinMesh>} */
    this.skins = new Map();
    /** @type {Map<string, Species>} */
    this.asked = new Map();
    this.meshing = false;
  }

  /** A species' skin, or null till it is made. @param {Species} species @returns {SkinMesh | null} */
  get(species) {
    const skin = this.skins.get(species.id);
    if (skin) {
      keep(this.skins, species.id, skin);
      return skin;
    }
    this.asked.set(species.id, species);
    void this.make();
    return null;
  }

  async make() {
    if (this.meshing) return;
    this.meshing = true;
    for (let next = this.asked.values().next(); !next.done; next = this.asked.values().next()) {
      const species = next.value;
      const skin = await this.client.mesh(speciesBody(species).worn, "live");
      keep(this.skins, species.id, skin);
      this.asked.delete(species.id);
    }
    this.meshing = false;
  }
}
