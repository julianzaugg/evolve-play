// @ts-check
// Test page for the vehicle editors: the real component, for land, sea, undersea and air, with what the people know
// and breathe to choose. URL: ?kind=land|sea|deep|air, ?breath=air (they breathe water otherwise), ?era=early|middle|steam|engines|late, ?ready=<a ready one>, ?chance=7, ?body=small|giant or
// any word for a body by chance, ?fresh=1 to begin from the ready ones, or #<a packed vehicle>. Debug hook: window.__vehicle.

import { AudioEngine } from "../src/audio/engine.js";
import { SiteSounds } from "../src/audio/site-sounds.js";
import { Rng } from "../src/core/rng.js";
import { randomFounder } from "../src/core/stages/creature-founders.js";
import { ERAS, knownBy } from "../src/core/vehicle/know-how.js";
import { READY_VEHICLES, readyVehicle } from "../src/core/vehicle/ready-vehicles.js";
import { chanceVehicle } from "../src/core/vehicle/vehicle-maker.js";
import { vehiclePart } from "../src/core/vehicle/vehicle-parts.js";
import { VEHICLES, modernise, packVehicle, survey, unpackVehicle } from "../src/core/vehicle/vehicle.js";
import { setAuthoredEnabled } from "../src/render/3d/authored-select.js";
import { seaPeople } from "./shared/sea-people.js";
import { VehicleEditor } from "../src/ui/vehicle-editor/vehicle-editor.js";
import { fleetNow, setFleetNow } from "../src/ui/vehicle-editor/vehicle-store.js";

/** @typedef {import("../src/core/vehicle/vehicle-parts.js").Realm} Realm */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const query = new URLSearchParams(location.search);
const audio = new AudioEngine();
window.addEventListener("pointerdown", () => audio.start(), { once: true });
setAuthoredEnabled(false);
const editor = new VehicleEditor($("vehicle-editor"), new SiteSounds(audio));

/** Bodies worth trying one on: others are whoever that word gives. @type {Record<string, string>} */
const BODIES = { giant: "load-9", small: "load-3", low: "load-6" };
const word = query.get("body") ?? "load-1";
const body = randomFounder(new Rng(BODIES[word] ?? word)).anatomy;

const era = /** @type {HTMLSelectElement} */ ($("era"));
for (const e of ERAS) era.append(new Option(e.label, e.key));
era.value = ERAS.some((e) => e.key === query.get("era")) ? /** @type {string} */ (query.get("era")) : "late";
era.addEventListener("change", () => {
  era.blur();
  editor.setKnown(knownBy(era.value));
});

const breath = /** @type {HTMLSelectElement} */ ($("breath"));
breath.value = query.get("breath") === "air" ? "air" : "water";
breath.addEventListener("change", () => {
  breath.blur();
  editor.setBreath(/** @type {import("../src/core/vehicle/vehicle.js").Breath} */ (breath.value));
});

let designs = query.get("fresh") ? {} : fleetNow();
let kind = /** @type {Realm} */ (Object.hasOwn(VEHICLES, query.get("kind") ?? "") ? query.get("kind") : "land");
/** @param {import("../src/core/vehicle/vehicle.js").VehicleDesign} d */
const begin = (d) => {
  designs = { ...designs, [d.kind]: d };
  kind = d.kind;
};
if (READY_VEHICLES.some((d) => d.key === query.get("ready"))) begin(readyVehicle(query.get("ready") ?? ""));
if (query.has("chance")) begin(chanceVehicle(new Rng(`chance-${query.get("chance")}`), kind, knownBy(era.value)));
if (location.hash.length > 1) {
  try {
    begin(unpackVehicle(decodeURIComponent(location.hash.slice(1))));
  } catch {
    $("done").textContent = "That link holds no vehicle.";
  }
}

function open() {
  editor.open({
    designs,
    kind,
    known: knownBy(era.value),
    body,
    seaBody: seaPeople(),
    breath: /** @type {import("../src/core/vehicle/vehicle.js").Breath} */ (breath.value),
    onDone: (fleet) => {
      designs = { ...designs, ...fleet };
      kind = editor.design.kind;
      setFleetNow(designs);
      $("done").textContent = `Your works build ${Object.values(fleet).map((d) => `the ${d.name}`).join(", ")} now.`;
    },
    onCancel: () => ($("done").textContent = "They go on building as they did."),
  });
}
$("again").addEventListener("click", open);
$("copy").addEventListener("click", async () => {
  const text = encodeURIComponent(packVehicle(editor.design));
  try {
    await navigator.clipboard.writeText(`${location.origin}${location.pathname}#${text}`);
    editor.say("Link copied");
  } catch {
    location.hash = text;
    editor.say("The link is in the address bar");
  }
});
$("show").addEventListener("click", () => {
  const on = $("debug").hidden;
  $("debug").hidden = !on;
  $("show").setAttribute("aria-pressed", String(on));
});
setInterval(() => {
  if ($("debug").hidden || !editor.isOpen) return;
  const { stats, loose } = survey(editor.design);
  const p = editor.piece;
  const f = (/** @type {readonly number[]} */ v) => v.map((x) => x.toFixed(2)).join(" ");
  const lines = Object.entries(stats).map(([k, v]) => `${k.padEnd(7)}${typeof v === "number" ? v.toFixed(2) : JSON.stringify(v)}`);
  if (p) lines.push("", `${p.id} ${vehiclePart(p.kind).name} on ${p.on}, sym ${p.sym}`, `at ${f(p.at)}`, `size ${f(p.size)}`, `form ${f(p.form)}`);
  if (loose.size) lines.push(`loose ${[...loose].join(" ")}`);
  if (editor.view) lines.push("", `${(editor.view.renderer.info.render.triangles / 1000).toFixed(0)}k triangles, ${editor.view.renderer.info.render.calls} draws`);
  $("debug").textContent = lines.join("\n");
}, 200);
open();

/** @type {any} */ (window).__vehicle = { editor, open, pack: () => packVehicle(editor.design), survey: () => survey(editor.design), unpackVehicle, chanceVehicle, modernise, knownBy, readyVehicle, READY_VEHICLES, Rng };
