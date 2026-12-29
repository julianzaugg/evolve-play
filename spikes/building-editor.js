// @ts-check
// Test page for the building editor: the real component, for people of any body. What is built here is what the
// player's cities are made of in the Space stage.
// URL: ?body=small|low|giant|crawler or any word for a body by chance, ?kind=temple, ?age=fires|earth|forge|sail|steam|engine,
// ?place=sea to begin on the sea floor, ?reached=forge for a people that has come no further, ?fresh=1 to begin from the ready ones, or #<a packed building>.
// Debug hook: window.__building.

import { AudioEngine } from "../src/audio/engine.js";
import { SiteSounds } from "../src/audio/site-sounds.js";
import { LAST_AGE, ageIndex } from "../src/core/building/ages.js";
import { halfOf, packBuilding, unpackBuilding } from "../src/core/building/building.js";
import { chanceBuilding, readyBuilding, readyBuildings } from "../src/core/building/building-maker.js";
import { buildingPart } from "../src/core/building/building-parts.js";
import { Rng } from "../src/core/rng.js";
import { sculpt } from "../src/core/anatomy/sculpts.js";
import { randomFounder } from "../src/core/stages/creature-founders.js";
import { setAuthoredEnabled } from "../src/render/3d/authored-select.js";
import { seaPeople } from "./shared/sea-people.js";
import { BuildingEditor } from "../src/ui/building-editor/building-editor.js";
import { setTownNow, townNow } from "../src/ui/building-editor/town-store.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const query = new URLSearchParams(location.search);
const audio = new AudioEngine();
window.addEventListener("pointerdown", () => audio.start(), { once: true });
setAuthoredEnabled(false);
const editor = new BuildingEditor($("building-editor"), new SiteSounds(audio));

/** Bodies worth trying a building on: others are whoever that word gives. @type {Record<string, () => import("../src/core/anatomy/genes.js").AnatomyGenes>} */
const BODIES = { crawler: () => sculpt("eel"), low: () => randomFounder(new Rng("load-6")).anatomy, giant: () => randomFounder(new Rng("load-9")).anatomy, small: () => randomFounder(new Rng("load-3")).anatomy };
const word = query.get("body") ?? "load-1";
const body = (BODIES[word] ?? (() => randomFounder(new Rng(word)).anatomy))();

/** @type {import("../src/core/building/building-maker.js").TownBook} */
let book = query.get("fresh") ? {} : townNow();
/** @type {import("../src/core/building/building-maker.js").TownBook} */
let seaBook = query.get("fresh") ? {} : townNow(true);
let sea = query.get("place") === "sea";
let kind = query.get("kind") ?? "hut";
const reached = ageIndex(query.get("reached")) < 0 ? LAST_AGE : ageIndex(query.get("reached"));
// From the second age, where there is most to build with by hand, unless the link says.
let age = Math.min(reached, ageIndex(query.get("age")) < 0 ? 1 : ageIndex(query.get("age")));
if (location.hash.length > 1) {
  try {
    const d = unpackBuilding(decodeURIComponent(location.hash.slice(1)));
    sea = !!d.sea;
    if (sea) seaBook = { ...seaBook, [d.kind]: { ...seaBook[d.kind], [d.age]: d } };
    else book = { ...book, [d.kind]: { ...book[d.kind], [d.age]: d } };
    kind = d.kind;
    age = d.age;
  } catch {
    $("done").textContent = "That link holds no building.";
  }
}

function open() {
  editor.open({
    book,
    seaBook,
    places: ["land", "sea"],
    sea,
    kind,
    age,
    reached,
    body,
    seaBody: seaPeople(),
    onDone: (all, under) => {
      book = all;
      seaBook = under;
      setTownNow(all);
      setTownNow(under, true);
      const n = [all, under].flatMap((b) => Object.values(b)).reduce((sum, ages) => sum + Object.keys(ages).length, 0);
      $("done").textContent = n ? `Your people build ${n === 1 ? "one building" : `${n} buildings`} to your design, and the rest to match. Your cities in the Space stage are made of those on land.` : "Your people build as they always have.";
    },
    onCancel: () => ($("done").textContent = "They go on building as they did."),
  });
}
$("again").addEventListener("click", open);
$("copy").addEventListener("click", async () => {
  const text = encodeURIComponent(packBuilding(editor.design));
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
  const { people: q, piece: p } = editor;
  const f = (/** @type {readonly number[]} */ v) => v.map((x) => x.toFixed(2)).join(" ");
  const lines = [`${editor.design.pieces.length} pieces`, `people ${q.unit.toFixed(2)} m to a unit`, `door ${q.door.wide.toFixed(2)} by ${q.door.tall.toFixed(2)}, ${q.climbs ? "climbs" : "cannot climb"}`];
  if (p) lines.push("", `${p.id} ${buildingPart(p.kind).name} on ${p.on}, sym ${p.sym}`, `at ${f(p.at)}`, `size ${f(p.size)}`, `half ${f(halfOf(p, buildingPart(p.kind)))}`, `form ${f(p.form)}`);
  if (editor.view) lines.push("", `${(editor.view.renderer.info.render.triangles / 1000).toFixed(0)}k triangles`);
  $("debug").textContent = lines.join("\n");
}, 200);
open();

/** @type {any} */ (window).__building = { editor, open, pack: () => packBuilding(editor.design), unpackBuilding, chanceBuilding, readyBuilding, readyBuildings, Rng, get book() { return book; }, get seaBook() { return seaBook; } };
