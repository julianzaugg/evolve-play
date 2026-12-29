// @ts-check
// Test page for the ship editor: the real component, opened on any ready ship, one by chance or one in a link.
// URL: ?ship=warden, ?chance=7, or #<a packed ship>. Debug hook: window.__shipEditor.

import { AudioEngine } from "../src/audio/engine.js";
import { YardSounds } from "../src/audio/yard-sounds.js";
import { Rng } from "../src/core/rng.js";
import { chanceShip } from "../src/core/space/ship-maker.js";
import { packShip, shipDesign, survey, unpackShip } from "../src/core/space/ship.js";
import { shipPart } from "../src/core/space/ship-parts.js";
import { ShipEditor } from "../src/ui/ship-editor/ship-editor.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const query = new URLSearchParams(location.search);
const audio = new AudioEngine();
window.addEventListener("pointerdown", () => audio.start(), { once: true });
const editor = new ShipEditor($("ship-editor"), new YardSounds(audio));

/** @type {import("../src/core/space/ship.js").ShipDesign} */
let design = query.has("chance") ? chanceShip(new Rng(`chance-${query.get("chance")}`)) : shipDesign(query.get("ship") ?? "wayfarer");
if (location.hash.length > 1) {
  try {
    design = unpackShip(decodeURIComponent(location.hash.slice(1)));
  } catch {
    $("done").textContent = "That link holds no ship.";
  }
}

function open() {
  editor.open({
    design,
    onDone: (d) => {
      design = d;
      $("done").textContent = `${d.name} has left the yard.`;
    },
    onCancel: () => ($("done").textContent = "The ship is as it was."),
  });
}
$("again").addEventListener("click", open);
$("copy").addEventListener("click", async () => {
  const link = `${location.origin}${location.pathname}#${encodeURIComponent(packShip(editor.design))}`;
  try {
    await navigator.clipboard.writeText(link);
    editor.say("Link copied");
  } catch {
    location.hash = encodeURIComponent(packShip(editor.design));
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
  const lines = Object.entries(stats).map(([k, v]) => `${k.padEnd(7)}${v.toFixed(2)}`);
  if (p) lines.push("", `${p.id} ${shipPart(p.kind).name} on ${p.on}, sym ${p.sym}`, `at ${p.at.map((v) => v.toFixed(2)).join(" ")}`, `size ${p.size.map((v) => v.toFixed(2)).join(" ")}`, `form ${p.form.map((v) => v.toFixed(2)).join(" ")}`);
  if (loose.size) lines.push(`loose ${[...loose].join(" ")}`);
  if (editor.view) lines.push("", `${(editor.view.renderer.info.render.triangles / 1000).toFixed(0)}k triangles`);
  $("debug").textContent = lines.join("\n");
}, 200);
open();

/** @type {any} */ (window).__shipEditor = { editor, open, pack: () => packShip(editor.design), survey: () => survey(editor.design), unpackShip, chanceShip, Rng };
