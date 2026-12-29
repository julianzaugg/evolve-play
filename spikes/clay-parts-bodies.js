// @ts-check
// The bodies the clay parts page dresses (spikes/clay-parts.html): three reference bodies, what each wears when dressed
// up, and where each part goes when it is tried on alone. Preset data and the building of a body; nothing of the game's.

import * as THREE from "three";
import { EYE_RIGBLOCK_GRADE, anatomyOf } from "../src/core/anatomy/build.js";
import { PRESET } from "../src/core/anatomy/presets.js";
import { physiologyOf } from "../src/core/anatomy/physiology.js";
import { SCULPTS, buildSculpt } from "../src/core/anatomy/sculpts.js";
import { BodyRig } from "../src/render/body-rig/rig.js";
import { lyingAlong } from "../src/render/body-rig/hold.js";
import { ClayWear, bodyFor, skinFor } from "../src/render/3d/clay-parts/clay-wear.js";
import { LEGS } from "../src/render/3d/clay-parts/leg-shapes.js";
import { clayPart } from "../src/render/3d/clay-parts/parts.js";
import { CreatureMesh } from "../src/render/3d/creature-mesh.js";
import { MeshClient } from "../src/render/3d/mesh-client.js";
import { useRigblockFrames } from "../src/render/3d/rigblocks.js";
import { drawn, sizeOf } from "./shared/things.js";

/** @typedef {import("../src/render/3d/clay-parts/clay-wear.js").Worn} Worn */
/** @typedef {[import("../src/core/anatomy/genes.js").SlotKind, string, Partial<Record<string, number>>?]} Slot */

/**
 * `header`, `girth` and `paint` go over the reference body's own;
 * `legs` puts its pairs along it elsewhere; `bare` leaves its limbs off; `swims` holds it in water. @type {Record<string, { label: string, from: string, slots?: Slot[], header?: Record<string, number>, girth?: number[], legs?: number[], paint?: Record<string, number>, bare?: boolean, swims?: boolean, wears: Worn[] }>} */
export const BODIES = {
  grazer: {
    label: "The grazer",
    from: "hound",
    wears: [{ id: "grindingMouth" }, { id: "roundEye" }],
  },
  hunter: {
    label: "The hunter",
    from: "biped",
    slots: [["app", "grasper", { at: 0.3, around: 0.62, length: 0.62, girth: 0.5 }]],
    wears: [{ id: "beak" }, { id: "slitEye" }],
  },
  crawler: {
    label: "The crawler",
    from: "hexapod",
    wears: [{ id: "mandibles" }, { id: "compoundEye" }],
  },
  dragon: {
    label: "The long-tail",
    from: "hound",
    header: { vertebrae: 0.85, length: 0.95 },
    girth: [0.5, 0.5, 0.62, 0.68, 0.62, 0.52, 0.42, 0.33, 0.25, 0.18],
    legs: [0.27, 0.56],
    paint: { baseHue: 0.96, baseSat: 0.5, baseLight: 0.42, coatHue: 0.08, coatSat: 0.6, coatLight: 0.55 },
    wears: [{ id: "fangedJaw" }, { id: "browedEye" }],
  },
  flyer: {
    label: "The flyer",
    from: "biped",
    header: { length: 0.3, posture: 0.5 },
    paint: { baseHue: 0.14, baseSat: 0.7, baseLight: 0.6, coatHue: 0.05, coatSat: 0.7, coatLight: 0.45 },
    wears: [{ id: "hookBeak" }, { id: "roundEye" }],
  },
  swimmer: {
    label: "The swimmer",
    from: "tuna",
    bare: true,
    swims: true,
    paint: { baseHue: 0.52, baseSat: 0.55, baseLight: 0.5, coatHue: 0.6, coatSat: 0.6, coatLight: 0.32 },
    wears: [{ id: "plainMouth" }, { id: "roundEye" }],
  },
};

/** Which three try a part on, by its family; the grazer, the hunter and the crawler unless said. @type {Record<string, string[]>} */
const TRIERS = { Tails: ["dragon", "hunter", "swimmer"], "Fins and flippers": ["swimmer", "dragon", "grazer"], Wings: ["flyer", "grazer", "crawler"] };
/** @param {string} id a part @returns {string[]} three bodies */
export const triers = (id) => TRIERS[clayPart(id).group] ?? ["grazer", "hunter", "crawler"];

/** How a body holds its legs or arms for a shape that wants them more bent, or less: genes over its own. @type {Record<string, Partial<Record<string, number>>>} */
export const HELD = { frogLeg: { bend: 0.95, sweep: 0.42, elevation: 0.42 }, flatLeg: { bend: 0.28 }, insectLeg: { bend: 0.85, elevation: 0.6 }, pillar: { bend: 0.3 }, runnerLeg: { length: 0.75 }, raptorArm: { bend: 0.9 }, mantisArm: { bend: 0.95 }, crabArm: { bend: 0.75 }, bonelessArm: { bend: 0.2 } };

/** Mouths that sit on a beak's smaller back, not on lips'. */
export const BEAKS = new Set(["beak", "hookBeak", "probeBill", "spoonBill", "crusherBeak", "sawBill"]);

/** Eyes that stand on the skin, in place of the body's own. */
const SKIN_EYES = new Set(["stalkedEye", "eyespot", "cupEye", "eyeCluster"]);

/** Arms for a body with none, to try a hand on. @type {Slot} */
const ARMS = ["app", "grasper", { at: 0.2, around: 0.5, length: 0.45, girth: 0.5 }];

/** Where each part goes on a body, tried on alone. @type {Record<string, Omit<Worn, "id">>} */
export const PLACE = {
  coneHorn: { at: 0.035, around: 0, size: 0.24, lean: 0.2 },
  curvedHorn: { at: 0.115, around: 0.2, size: 0.27, pair: true },
  ramHorn: { at: 0.125, around: 0.19, size: 0.3, pair: true },
  twistedHorn: { at: 0.085, around: 0.13, size: 0.27, pair: true },
  antler: { at: 0.085, around: 0.17, size: 0.36, pair: true, lean: 0.3 },
  tallSpine: { at: 0.2, around: 0, size: 0.13, row: { to: 0.9, count: 9, swell: 0.7 } },
  spineCluster: { at: 0.5, around: 0.12, size: 0.24, pair: true },
  backPlate: { at: 0.2, around: 0, size: 0.15, row: { to: 0.88, count: 7, swell: 0.9 } },
  scute: { at: 0.24, around: 0.1, size: 0.12, pair: true, row: { to: 0.85, count: 6, swell: 0.4 } },
  domedShell: { at: 0.55, around: 0, size: 0.56, sink: 0.0 },
  spiralShell: { at: 0.6, around: 0, size: 0.62, sink: 0.08 },
  neckFrill: { at: 0.17, around: 0, size: 0.32, sink: 0.05 },
  stalkedEye: { at: 0.06, around: 0.16, size: 0.2, pair: true, lean: 0.2 },
  clubAntenna: { at: 0.04, around: 0.14, size: 0.28, pair: true, lean: 0.15 },
  featherAntenna: { at: 0.04, around: 0.15, size: 0.3, pair: true, lean: 0.15 },
  eyespot: { at: 0.065, around: 0.24, size: 0.13, pair: true },
  cupEye: { at: 0.065, around: 0.22, size: 0.15, pair: true },
  eyeCluster: { at: 0.05, around: 0, size: 0.26, sink: 0.06 },
  threadAntenna: { at: 0.04, around: 0.14, size: 0.26, pair: true, lean: 0.15 },
  elbowAntenna: { at: 0.04, around: 0.16, size: 0.3, pair: true, lean: 0.1 },
  barbel: { at: 0.03, around: 0.72, size: 0.24, pair: true },
  stingFeeler: { at: 0.06, around: 0.5, size: 0.28, pair: true },
  pointedEar: { at: 0.115, around: 0.2, size: 0.27, pair: true, lean: 0.35 },
  roundEar: { at: 0.115, around: 0.22, size: 0.3, pair: true, lean: 0.3 },
  floppyEar: { at: 0.11, around: 0.17, size: 0.28, pair: true, lean: 0.35 },
  finnedEar: { at: 0.12, around: 0.32, size: 0.34, pair: true },
  muzzleNose: { at: 0.07, around: 0, size: 0.17, sink: 0.04, tip: 1.0 },
  slitNostrils: { at: 0.07, around: 0, size: 0.2, sink: 0.03, tip: 1.0 },
  gills: { at: 0.17, around: 0.42, size: 0.32, pair: true },
  thorn: { at: 0.24, around: 0.16, size: 0.12, pair: true, row: { to: 0.85, count: 7, swell: 0.5 } },
  tailClub: { size: 0.5 }, tailSpikes: { size: 0.52 }, tailStinger: { size: 0.5 }, whipTail: { size: 0.5 }, bladeTail: { size: 0.52 }, plumeTail: { size: 0.52 }, tailFin: { size: 0.5 }, fluke: { size: 0.5 },
  flipper: { at: 0.32, around: 0.6, size: 0.42, spin: 0.7, pair: true },
  lobeFin: { at: 0.32, around: 0.62, size: 0.42, spin: 0.8, pair: true },
  skinWing: { at: 0.3, around: 0.2, size: 0.62, pair: true },
  foldedWing: { at: 0.3, around: 0.3, size: 0.62, pair: true },
  featherWing: { at: 0.3, around: 0.2, size: 0.62, pair: true },
  stubWing: { at: 0.3, around: 0.42, size: 0.45, pair: true },
  thinWing: { at: 0.32, around: 0.24, size: 0.6, pair: true },
  suckerTentacle: { at: 0.26, around: 0.42, size: 0.45, spin: -1.25, pair: true },
  clubTentacle: { at: 0.26, around: 0.42, size: 0.45, spin: -1.25, pair: true },
  whipTentacle: { at: 0.26, around: 0.42, size: 0.45, spin: -1.25, pair: true },
  coilTentacle: { at: 0.26, around: 0.42, size: 0.42, spin: -1.25, pair: true },
  feelerTentacle: { at: 0.06, around: 0.2, size: 0.34, pair: true },
  comb: { at: 0.085, around: 0, size: 0.32, sink: 0.05 },
  wattle: { at: 0.07, around: 1, size: 0.3 },
  sail: { at: 0.42, around: 0, size: 0.46 },
  skinFold: { at: 0.5, around: 0, size: 0.55 },
  rayedFin: { at: 0.4, around: 0.45, size: 0.42, spin: 0.85, pair: true },
};

/** The tentacles that are limbs of the bodies they are tried on, and can hold. */
export const LIMBS = new Set(["suckerTentacle", "clubTentacle", "whipTentacle", "coilTentacle"]);
/** How a part is worn on a body, tried on alone. @param {string} id @returns {Omit<Worn, "id">} */
export const tryPlace = (id) => (LIMBS.has(id) ? { at: PLACE[id].at, around: PLACE[id].around, limb: "any" } : PLACE[id]);

/** A creature of each body, dressed up: something from every family. @type {Record<string, Worn[]>} */
export const DRESSED = {
  grazer: [{ id: "drumstick" }, { id: "paw" }, { id: "grindingMouth" }, { id: "roundEye" }, { id: "ramHorn", ...PLACE.ramHorn }, { id: "coneHorn", at: 0.03, around: 0, size: 0.12, lean: 0.2 }, { id: "backPlate", ...PLACE.backPlate }, { id: "scute", at: 0.3, around: 0.3, size: 0.09, pair: true, row: { to: 0.8, count: 5, swell: 0.3 } }],
  hunter: [{ id: "beak" }, { id: "slitEye" }, { id: "hand" }, { id: "neckFrill", ...PLACE.neckFrill }, { id: "tallSpine", at: 0.34, around: 0, size: 0.1, row: { to: 0.92, count: 8, swell: 0.8 } }, { id: "twistedHorn", at: 0.075, around: 0.12, size: 0.17, pair: true }],
  crawler: [{ id: "pillar" }, { id: "paw" }, { id: "mandibles" }, { id: "compoundEye" }, { id: "featherAntenna", ...PLACE.featherAntenna }, { id: "domedShell", at: 0.44, around: 0, size: 0.5 }, { id: "spineCluster", at: 0.8, around: 0.12, size: 0.16, pair: true }],
  dragon: [{ id: "hunterLeg" }, { id: "talonFoot" }, { id: "fangedJaw" }, { id: "browedEye" }, { id: "skinWing", ...PLACE.skinWing, size: 0.7 }, { id: "tailSpikes", ...PLACE.tailSpikes }, { id: "thorn", at: 0.3, around: 0, size: 0.13, row: { to: 0.88, count: 8, swell: 0.3 } }, { id: "curvedHorn", at: 0.1, around: 0.18, size: 0.17, pair: true }],
  flyer: [{ id: "runnerLeg" }, { id: "lobedFoot" }, { id: "hookBeak" }, { id: "sleepyEye" }, { id: "featherWing", ...PLACE.featherWing }, { id: "plumeTail", ...PLACE.plumeTail }, { id: "comb", ...PLACE.comb }, { id: "wattle", ...PLACE.wattle }],
  swimmer: [{ id: "filterMouth" }, { id: "barEye" }, { id: "flipper", ...PLACE.flipper }, { id: "tailFin", ...PLACE.tailFin }, { id: "sail", ...PLACE.sail }, { id: "gills", at: 0.24, around: 0.4, size: 0.24, pair: true }, { id: "barbel", at: 0.05, around: 0.75, size: 0.18, pair: true }],
};

/** One part tried on, with a plain face by code for company. @param {string} key which body @param {Worn} worn @returns {Worn[]} */
export function triedOn(key, worn) {
  const seat = clayPart(worn.id).seat;
  const face = BODIES[key].wears.filter((w) => clayPart(w.id).seat === "mouth");
  return [worn, ...(seat === "mouth" ? [] : face), ...(seat === "eye" || SKIN_EYES.has(worn.id) ? [] : [{ id: "roundEye" }])];
}

const client = new MeshClient();
let queue = Promise.resolve();

/** A creature wearing parts, standing on the ground (y up) at its holder's origin, facing along x. */
export class DressedBody {
  /**
   * @param {string} key which body
   * @param {Worn[]} worn parts drawn by code
   * @param {{ preset?: { key: string, put: Partial<Record<string, number>> } | null, mouth?: string, pincers?: boolean, arms?: boolean, foot?: string, limb?: { key: string, arms: boolean } }} [o] `preset`: a part as the game draws it now, by its preset; `pincers`: its hands the Blender pincer; `arms`: a pair whatever the body; `foot`: which end its legs have; `limb`: its legs, or its arms, as a preset draws them now
   */
  constructor(key, worn, { preset = null, mouth, pincers = false, arms = false, foot, limb } = {}) {
    const body = BODIES[key];
    const spec = SCULPTS[body.from];
    let pair = 0;
    const paint = { ...spec.paint, ...body.paint };
    const seats = new Set(worn.map((w) => clayPart(w.id).seat));
    // Bigger eyes than the reference bodies', as Spore's faces have.
    const slots = [...(spec.slots ?? []).filter((s) => !body.bare || s[0] === "eye").filter((s) => s[0] !== "eye" || !worn.some((w) => SKIN_EYES.has(w.id))).map((s) => /** @type {Slot} */ (s[0] === "eye" ? [s[0], s[1], { ...s[2], size: 0.92, bulge: 0.55, at: 0.07 }] : body.legs && s[0] === "app" ? [s[0], s[1], { ...s[2], at: body.legs[pair++] ?? 0.5 }] : s)), ...(body.slots ?? [])];
    const limbs = worn.filter((w) => LEGS[w.id]);
    if ((arms || seats.has("hand") || limbs.some((w) => LEGS[w.id].on === "apeArm")) && !body.slots) slots.push(ARMS);
    for (const w of limbs) slots.forEach((s, i) => s[0] === "app" && (s[1] === "grasper") === (LEGS[w.id].on === "apeArm") && (slots[i] = [s[0], s[1], { ...s[2], ...HELD[w.id] }]));
    if (limb) slots.forEach((s, i) => s[0] === "app" && (s[1] === "grasper") === limb.arms && (slots[i] = ["app", limb.key, { at: s[2]?.at ?? 0.3, around: s[2]?.around ?? 0.7 }]));
    // A tentacle is a limb the body has, of its own kind.
    for (const w of worn) if (w.limb) slots.push(["app", w.id, { at: w.at, around: w.around }]);
    if (preset) {
      const block = /** @type {import("../src/core/anatomy/genes.js").SlotKind} */ (PRESET[preset.key].block);
      slots.push([block, preset.key, preset.put]);
    }
    const kind = mouth ?? (worn.some((w) => BEAKS.has(w.id)) ? "beak" : "jaw");
    const genes = buildSculpt({ ...spec, header: { ...spec.header, ...body.header }, ...(body.girth ? { girth: body.girth } : {}), paint, slots, mouth: kind, head: { ...spec.head, ...(kind === "jaw" || kind === "beak" ? { teeth: 0 } : kind === "teeth" ? { teeth: 0.7 } : {}), ...(kind === "jaw" ? { snout: 0.4 } : {}) } });
    // A foot or a hand takes the place of the end it was made to, whatever this body's legs and arms have.
    /** @type {Record<string, string>} */
    const ends = worn.some((w) => w.id === "pincer") || pincers ? { hand: "pincer" } : {};
    const on = foot ?? worn.map((w) => clayPart(w.id)).find((p) => p.seat === "foot" && p.on)?.on;
    if (on) for (const end of ["paw", "talon", "hoof"]) ends[end] = on;
    this.anatomy = bodyFor(anatomyOf(genes, null, { rigblocks: { genes: true, eye: "round_eye", eyeGrade: EYE_RIGBLOCK_GRADE, ends } }), worn);
    this.key = key;
    this.worn = worn;
    /** Placed and turned by the page. */
    this.group = new THREE.Group();
    this.holder = new THREE.Group();
    this.holder.rotation.x = -Math.PI / 2;
    this.group.add(this.holder);
    /** @type {CreatureMesh | null} */
    this.creature = null;
    /** @type {ClayWear | null} */
    this.wear = null;
    /** @type {BodyRig | null} */
    this.rig = null;
    this.walking = 0;
    /** How far its fingers and toes are bent at least, 0..1. */
    this.flex = 0;
    /** A fruit it holds, or is after. @type {{ thing: import("../src/render/body-rig/hold.js").Thing, mesh: THREE.Group } | null} */
    this.fruit = null;
    this.gone = false;
    this.ready = this.make();
  }

  async make() {
    const body = BODIES[this.key];
    useRigblockFrames();
    if (this.gone) return;
    const creature = new CreatureMesh(this.anatomy);
    this.creature = creature;
    this.wear = new ClayWear(creature, this.worn);
    // One skin at a time: the worker drops a job that a newer one overtakes.
    const job = queue.then(() => client.mesh(skinFor(this.anatomy, this.worn), "refine"));
    queue = job.then(() => undefined, () => undefined);
    const skin = await job;
    if (this.gone) return;
    creature.setSkin(skin);
    creature.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    this.rig = new BodyRig(creature.rigAnatomy(), physiologyOf(this.anatomy, body.swims ? "water" : "land"), { medium: body.swims ? "water" : "land", seed: this.key });
    this.rig.reset(0, 0, 0);
    this.holder.add(creature.group);
    this.step(1 / 60);
  }

  /** Grow the skin again for what is worn, once a leg's dials have moved. */
  async reskin() {
    const job = queue.then(() => client.mesh(skinFor(this.anatomy, this.worn), "refine"));
    queue = job.then(() => undefined, () => undefined);
    const skin = await job;
    if (!this.gone) this.creature?.setSkin(skin);
  }

  /** Whether it has a tentacle made in code to hold with. */
  get holds() {
    return this.worn.some((w) => w.limb);
  }

  /** Give it a fruit to pick up and hold, or have it put down. @param {boolean} on */
  give(on) {
    const { rig } = this;
    if (!rig || on === !!this.fruit || rig.hold.busy) return;
    if (!on) {
      if (!rig.hold.held) return this.drop();
      rig.hold.putDown();
      return;
    }
    const thing = /** @type {import("../src/render/body-rig/hold.js").Thing} */ ({ p: [0, 0, 0], q: lyingAlong([1, 0, 0]), ...sizeOf("food", this.anatomy.scale) });
    const [ahead, left] = rig.hold.spot(thing);
    thing.p = rig.hold.before(ahead, left, thing.r);
    this.fruit = { thing, mesh: drawn("food", thing) };
    this.holder.add(this.fruit.mesh);
    rig.hold.take(thing);
  }

  drop() {
    this.fruit?.mesh.removeFromParent();
    this.fruit = null;
  }

  /** @param {number} dt */
  step(dt) {
    if (!this.rig || !this.creature) return;
    this.rig.update(Math.max(1e-3, dt), { throttle: this.fruit && !this.rig.hold.held ? 0 : this.walking, steer: 0 });
    const ports = new Map([...this.creature.toeCurlPorts(this.rig.feet), ...this.creature.gripPorts(this.rig.grips)]);
    this.creature.setPose(this.rig.positions, this.rig.rotations, this.rig.gaze, ports);
    this.wear?.follow(ports, this.flex);
    if (this.fruit) {
      this.fruit.mesh.position.set(...this.fruit.thing.p);
      this.fruit.mesh.quaternion.set(...this.fruit.thing.q);
      if (!this.rig.hold.held && !this.rig.hold.busy) this.drop();
    }
    const { x = 0, y = 0, groundZ = 0 } = this.rig;
    // A swimmer hangs at about the others' height.
    this.holder.position.set(-x, BODIES[this.key].swims ? 0.55 * this.anatomy.scale : -groundZ, y);
  }

  /** @param {THREE.Vector3} direction @param {THREE.Camera} camera */
  setLight(direction, camera) {
    this.creature?.setLight(direction, camera);
    this.wear?.setLight(direction, camera);
  }

  /** The middle of the head, in the world. @param {THREE.Vector3} out */
  head(out) {
    const h = this.anatomy.head.centre;
    return this.holder.localToWorld(out.set(h[0], h[1], h[2]));
  }

  dispose() {
    this.gone = true;
    this.wear?.dispose();
    this.creature?.dispose();
    this.group.removeFromParent();
  }
}
