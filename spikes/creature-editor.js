// @ts-check
// Creature editor playtest (milestone 4): the real CreatureEditor component on preset scenarios. Pick a starting
// body (`?scenario=`: blank, "limbs" to pose limbs by their joint balls, any invented creature, or "reach" for the
// between-leaps rules), drag parts onto it,
// and read the stats. Every part is open; the dev bar's toggle shows locked ones as silhouettes
// with what they need. The palette holds the parts made in code (`spikes/clay-editor/`, which leaves the editor itself and
// the genes alone). Debug hook: window.__creatureEditor.

import { AudioEngine } from "../src/audio/engine.js";
import { ShapingSounds } from "../src/audio/shaping-sounds.js";
import { anatomyOf } from "../src/core/anatomy/build.js";
import { anatomyFromGenome } from "../src/core/anatomy/homology.js";
import { decodeGenome } from "../src/core/genome.js";
import { A, ANATOMY_LENGTH, BODY_LENGTH, HANDLES_LENGTH, SPINE_LENGTH, TURNS_LENGTH, createAnatomy, decodeAnatomy, encodeAnatomy } from "../src/core/anatomy/genes.js";
import { readChain } from "../src/core/anatomy/spine.js";
import { applyEdit, leapSession, reachSession } from "../src/core/anatomy/edit.js";
import { anatomyReach, mutateAnatomy, rollAnatomyReach } from "../src/core/anatomy/mutate.js";
import { physiologyOf } from "../src/core/anatomy/physiology.js";
import { SCULPTS, sculpt } from "../src/core/anatomy/sculpts.js";
import { Rng } from "../src/core/rng.js";
import { limbIntrusion } from "../src/core/anatomy/limb-pose.js";
import { measure } from "./creature-editor-measure.js";
import { ClayEditor } from "./clay-editor/clay-editor.js";
import { setAuthoredEnabled } from "../src/render/3d/authored-select.js";
import { useRigblockFrames } from "../src/render/3d/rigblocks.js";
import { packWorn, unpackWorn } from "./clay-editor/worn-list.js";

/** How many hex digits of `encodeAnatomy` text are genes (four digits each); the rest are real values (eight each). */
const GENE_DIGITS = (ANATOMY_LENGTH - BODY_LENGTH - HANDLES_LENGTH - SPINE_LENGTH - TURNS_LENGTH) * 4;

/**
 * A block's text packed for a link: its genes as four-digit words and its real values (body, handles, spine) as
 * eight-digit words, a run of one word written once with its count (`8000-37`, `bf800000-176`), joined by dots. Most
 * of a body sits at its defaults, so a link shrinks from about 8,000 characters to a few hundred. The reals were once
 * packed as pairs of four-digit words, so a row of unset handles (`bf80.0000` 176 times) never shrank and a link lost
 * nine of them on its way through chat; whole words leave a link short enough to survive address bars and chat.
 * @param {string} hex `encodeAnatomy` text
 */
function packBlock(hex) {
  /** @type {string[]} */
  const out = [];
  /** @param {number} from @param {number} to @param {number} size */
  const runs = (from, to, size) => {
    for (let i = from; i < to; ) {
      const w = hex.slice(i, i + size);
      let n = 1;
      while (i + (n + 1) * size <= to && hex.slice(i + n * size, i + (n + 1) * size) === w) n++;
      out.push(n > 1 ? `${w}-${n}` : w);
      i += n * size;
    }
  };
  runs(0, Math.min(GENE_DIGITS, hex.length), 4);
  runs(GENE_DIGITS, hex.length, 8);
  return out.join(".");
}

/**
 * The block text a `packBlock` link holds (words of four or eight digits, so older links of four-digit words read too).
 * @param {string} packed
 * @returns {string}
 */
function unpackBlock(packed) {
  return packed
    .split(".")
    .map((t) => {
      const [w, n] = t.split("-");
      return /^([0-9a-f]{4}|[0-9a-f]{8})$/i.test(w) ? w.repeat(n ? Math.max(1, Math.min(4096, parseInt(n, 10) || 1)) : 1) : "";
    })
    .join("");
}

const params = new URLSearchParams(location.search);
const root = /** @type {HTMLElement} */ (document.getElementById("root"));
const dev = /** @type {HTMLElement} */ (document.getElementById("dev"));
const out = /** @type {HTMLElement} */ (document.getElementById("out"));

// First: the parts made in code are hung where the rigblocks fit (clay-wear.js). The old authored leg glbs
// (authored-legs.js) cannot follow a limb shaped by its joint balls and are off.
setAuthoredEnabled(false);
useRigblockFrames();

/** What the shared creature wears of them, if the link says. */
const sharedWorn = unpackWorn(params.get("worn"));

const editor = new ClayEditor(root, {
  onDone(anat, name) {
    out.hidden = false;
    out.textContent = `${name}: done, ${anat.length} genes kept`;
    setTimeout(() => (out.hidden = true), 2500);
    /** @type {any} */ (window).__lastDone = { anat, name };
  },
  onCancel() {
    out.hidden = false;
    out.textContent = "cancelled";
    setTimeout(() => (out.hidden = true), 1500);
  },
});

/** The scenarios: a starting body, and the session it is edited under. @type {Record<string, () => import("../src/ui/creature-editor/creature-editor.js").EditorOpen>} */
const SCENARIOS = {
  blank: () => ({ anat: sculpt("blank"), name: "New creature" }),
  reach: () => {
    // A parent and a mutant child: between leaps, only what mutation produced can change.
    const rng = new Rng("reach-demo");
    const parent = sculpt("lobeFin");
    const reach = rollAnatomyReach(rng.fork("reach"));
    const child = mutateAnatomy(parent, rng.fork("anatomy"), { reach, rate: 0.35, gainRate: 0.3, knockoutRate: 0.12 });
    return { anat: child, session: reachSession(parent, child, anatomyReach(parent, child, reach), null), name: "Mutant" };
  },
};
// Joint balls (docs/design/creature-editor.md): a blank spine with two pairs of walking legs and a pair of arms set
// close in front of the fore legs, to pose limbs by their balls and see them kept clear of one another.
SCENARIOS.limbs = () => {
  let anat = sculpt("blank");
  const session = leapSession(anat, null, { all: true });
  for (const [preset, at, around] of /** @type {[string, number, number][]} */ ([["leg", 0.3, 0.7], ["leg", 0.72, 0.7], ["grasper", 0.22, 0.55]])) {
    const r = applyEdit(anat, { op: "add", preset, at, around }, session);
    if (r.ok) anat = r.anat;
  }
  return { anat, name: "Limbs" };
};
for (const k of Object.keys(SCULPTS)) SCENARIOS[k] = () => ({ anat: sculpt(k), name: SCULPTS[k].label });
// From the game's jump: `?from=<genome>` is an organism's Cell-stage genome, grown into its first body.
if (params.get("from")) {
  const genome = decodeGenome(params.get("from") ?? "");
  if (genome) SCENARIOS.organism = () => ({ anat: anatomyFromGenome(genome), genome, name: "Your organism" });
}

/** Why a shared link could not be opened, shown over the editor; empty when it opened or there was none. */
let brokenLink = "";
// A shared creature: `?b=<packed block>` (what Copy link makes) or `?block=<encodeAnatomy text>` opens it as it was.
{
  const text = params.get("b") ? unpackBlock(params.get("b") ?? "") : params.get("block");
  const anat = text ? decodeAnatomy(text) : null;
  if (anat) SCENARIOS.shared = () => ({ anat, name: "Shared creature" });
  // A damaged link says so, rather than quietly opening the blank body as if it were the shared one.
  else if (text !== null) brokenLink = `This link's creature could not be read (${text.length} of ${encodeAnatomy(createAnatomy()).length} digits): it was cut or changed on the way. Copy it again.`;
}

let all = true;
let scenario = "shared" in SCENARIOS ? "shared" : params.get("scenario") && params.get("scenario") in SCENARIOS ? /** @type {string} */ (params.get("scenario")) : "organism" in SCENARIOS ? "organism" : "blank";

function start() {
  const o = SCENARIOS[scenario]();
  editor.open({ ...o, all: all && !o.session, medium: SCULPTS[scenario]?.kind === "land" ? "land" : undefined, .../** @type {{}} */ (scenario === "shared" ? { worn: sharedWorn } : {}) });
}

// A little dev bar: the scenario, and whether every part is open.
const select = document.createElement("select");
for (const k of Object.keys(SCENARIOS)) {
  const o = document.createElement("option");
  o.value = k;
  o.textContent = k;
  select.append(o);
}
select.value = scenario;
select.onchange = () => {
  scenario = select.value;
  start();
};
const allBtn = document.createElement("button");
const label = () => (allBtn.textContent = all ? "All parts open" : "Lineage's parts only");
label();
allBtn.onclick = () => {
  all = !all;
  label();
  start();
};
// Copy a link that opens this body exactly (for a bug report): no console needed.
const linkBtn = document.createElement("button");
linkBtn.textContent = "Copy link";
linkBtn.title = "Copy a link that opens this creature as it is now";
linkBtn.onclick = async () => {
  const url = shareLink();
  try {
    await navigator.clipboard.writeText(url);
    linkBtn.textContent = "Link copied";
  } catch {
    window.prompt("Copy this link", url);
  }
  setTimeout(() => (linkBtn.textContent = "Copy link"), 1500);
};
dev.append("scenario", select, allBtn, linkBtn);
// Out of the way of the editor itself: `?dev=1`, or the backquote key, shows it.
dev.hidden = params.get("dev") !== "1";
window.addEventListener("keydown", (e) => {
  if (e.key === "`") dev.hidden = !dev.hidden;
});

/** A link that opens the body on show as it is now. */
function shareLink() {
  return `${location.origin}${location.pathname}?b=${packBlock(encodeAnatomy(editor.block))}&worn=${encodeURIComponent(packWorn(editor.worn))}`;
}

// Sound: a page may play only from its first press on; the press on the button itself counts.
const audio = new AudioEngine();
editor.sounds = new ShapingSounds(audio);
window.addEventListener("pointerdown", () => audio.start(), { capture: true });
const mute = document.createElement("button");
mute.type = "button";
const sayMute = () => (mute.textContent = audio.muted ? "Sound is off" : "Sound is on");
sayMute();
mute.onclick = () => {
  audio.setMuted(!audio.muted);
  sayMute();
};
document.getElementById("sound")?.append(mute);

start();
if (brokenLink) {
  out.hidden = false;
  out.textContent = brokenLink;
  console.warn(brokenLink);
}

/** @type {any} */ (window).__creatureEditor = {
  editor,
  audio,
  view: editor.view,
  scenario(/** @type {string} */ k) {
    scenario = k;
    select.value = k;
    start();
  },
  anatomy: () => editor.anatomy,
  /** A link that opens this creature as it is now (paste it to share a body for a bug report). */
  link: () => shareLink(),
  block: () => editor.block,
  physiology: (/** @type {"water" | "land"} */ medium = "water") => physiologyOf(/** @type {any} */ (editor.anatomy), medium),
  /** Apply an edit as the editor would, committing it. */
  apply(/** @type {any} */ edit) {
    const r = applyEdit(editor.block, edit, /** @type {any} */ (editor.session));
    if (r.ok) editor.commit(r.anat);
    return r;
  },
  /** Drop a variant at a place (or where it sits by default), as a drag would. */
  place: (/** @type {string} */ key, /** @type {{ at: number, around: number } | null} */ where = null) => {
    const preset = editor.session?.unlocks.find((u) => u.preset.key === key)?.preset;
    return preset ? editor.dropPreset(preset) : false;
  },
  /** Pick a placed part, as a click on it would (`end` for a limb's foot or hand). */
  select: (/** @type {any} */ kind, /** @type {number} */ slot) => {
    if (kind !== "end") return editor.selectSlot(kind, slot);
    editor.selectSlot("app", slot);
    if (editor.selected) editor.select({ ...editor.selected, kind: "end" });
  },
  /** The handles on show, where the pointer takes hold of each (client pixels). */
  handles() {
    const r = editor.canvas.getBoundingClientRect();
    return [...editor.view.handles.shown.values()].filter((h) => !h.going).map((h) => {
      const at = /** @type {{ x: number, y: number }} */ (editor.view.handles.screenOf(h.spec.key));
      return { key: h.spec.key, name: /** @type {any} */ (h.spec).name, label: h.spec.label, x: r.left + at.x, y: r.top + at.y };
    });
  },
  /** How deep each limb sinks into the body or another limb (metres beyond the slack): zero for every posed limb. */
  intrusions() {
    const an = editor.anatomy;
    return an ? an.parts.filter((p) => p.kind === "app").map((p) => ({ slot: p.slot, side: p.side, depth: limbIntrusion(an, p)?.depth ?? 0 })) : [];
  },
  /** Pick the torso, as a click on the body would: the spine overlay shows. */
  torso: () => editor.select({ kind: "torso", slot: 0, side: 0 }),
  /** The spine's chain (spine.js): its vertebrae's count and gap, the parts' frame, and where each vertebra stands. */
  spine() {
    const an = /** @type {any} */ (editor.anatomy);
    const c = readChain(editor.block);
    return { count: c.count, spacing: +c.spacing.toFixed(4), posture: +c.posture.toFixed(3), length: an.length, scale: an.scale, points: an.vertebrae.points, offset: editor.view.offset.toArray() };
  },
  /** Each vertebra's plate on the screen (client pixels), where the pointer grabs it. */
  plates() {
    const v = editor.view;
    const r = v.canvas.getBoundingClientRect();
    v.holder.updateMatrixWorld(true);
    return v.vertebrae.filter((m) => m.visible).map((m) => {
      const w = m.getWorldPosition(m.position.clone()).project(v.camera);
      return { index: m.userData.index, x: r.left + ((w.x + 1) / 2) * r.width, y: r.top + ((1 - w.y) / 2) * r.height };
    });
  },
  /**
   * Drag with a pointer along a path of client points, as a hand would (a move each frame over `ms`), then let go:
   * for a playtest of the spine's drags (grab a plate from `plates()` or a handle from `handles()`).
   * @param {[number, number][]} path
   * @param {number} [ms]
   */
  async drag(path, ms = 900) {
    const c = editor.view.canvas;
    const at = (/** @type {number} */ x, /** @type {number} */ y) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true });
    /** @type {[number, number][]} */
    const pts = [];
    const per = Math.max(2, Math.round(ms / 16 / Math.max(1, path.length - 1)));
    for (let i = 0; i + 1 < path.length; i++) for (let t = 0; t < per; t++) pts.push([path[i][0] + ((path[i + 1][0] - path[i][0]) * t) / per, path[i][1] + ((path[i + 1][1] - path[i][1]) * t) / per]);
    pts.push(path[path.length - 1]);
    c.dispatchEvent(new PointerEvent("pointerdown", { ...at(...pts[0]), button: 0, buttons: 1 }));
    for (const p of pts) {
      window.dispatchEvent(new PointerEvent("pointermove", { ...at(...p), button: -1, buttons: 1 }));
      await new Promise((r) => setTimeout(r, 16));
    }
    window.dispatchEvent(new PointerEvent("pointerup", { ...at(...pts[pts.length - 1]), button: 0, buttons: 0 }));
  },
  /** A limb's slot genes in the committed block. */
  genes(/** @type {number} */ slot) {
    const t = A.app(slot);
    return Object.fromEntries(Object.entries(t).map(([g, i]) => [g, +editor.block[i].toFixed(3)]));
  },
  /** Time the standard drags on this body (creature-editor-measure.js). @param {string[]} [only] */
  measure: (only) => measure(/** @type {any} */ (window).__creatureEditor, only),
  undo: () => editor.undo(),
  redo: () => editor.redo(),
  meshStats: () => editor.view.lastMeshMs,
  anatomyOf,
  A,
};
