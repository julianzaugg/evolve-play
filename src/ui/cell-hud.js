// @ts-check
// Cell stage heads-up display: the player's cell, the population, and population-mean genes over time
// so evolution is visible as it happens.

import { G, GENES } from "../core/genome.js";
import { CARNIVORE_DIET, OMNIVORE_DIET, PREDATOR_DIET } from "../core/stages/cell-parts.js";
import { css, fragmentColour } from "../render/palette.js";
import { FRAGMENT_SOURCES, cellName, describeExpressedMutations, observeCell } from "./genes.js";
import { loadSpeciesName, saveSpeciesName, speciesName } from "./species-name.js";
import { expressCell } from "../core/phenotype.js";
import { setAttr, setHtml, setStyle, setText } from "./dom.js";
import { SIZE_TIERS } from "../core/stages/cell.js";
import { wrapDelta } from "../core/spatial.js";
import { offersFromFragments } from "../core/stages/designs.js";
import { TISSUE_TIER, tierOf } from "../core/stages/growth.js";
import { canTissue } from "../core/tissue.js";
import { HABITAT_KEYS } from "../core/stages/habitats.js";
import { BITE_HOW, WAYS, WAY_KEYS, pathOf } from "../core/stages/ways.js";
import { WAY_COLOURS, WAY_ICONS } from "./way-icons.js";
import { PLACES, STAPLE_KEYS, canLiveOn, stapleOf } from "./places.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */
/** @typedef {import("../core/stages/cell.js").StageEvent} StageEvent */
/** @typedef {{ genome: Float32Array, generation: number, change: string }} Ancestor */

/** Genes charted in the HUD, keyed as in `CellStage.summary().means`, with what each does for a cell. */
const CHARTED = /** @type {const} */ ([
  ["flagella", "Flagella", "Whip-like tails: swimming speed, at an energy cost"],
  ["cilia", "Cilia", "Hair-like fringe: turning and filter feeding, constant upkeep"],
  ["senses", "Senses", "How far the cell can detect food and danger, costs upkeep"],
  ["size", "Size", "Bigger cells store more and can eat smaller ones, but burn more energy"],
  ["membrane", "Cell wall", "A thicker membrane or shell blunts bites but slows swimming"],
  ["spines", "Spines", "Prick anything that bumps into them or bites, at an upkeep cost"],
  ["toxin", "Toxin", "From 0.20, a toxic cloud when attacked; resists other toxins"],
  ["extrusomes", "Stinging darts", "From 0.20, paralysing darts at short range"],
  ["pseudopods", "Pseudopods", "Engulf smaller prey whole and crawl slowly"],
  ["diet", "Meat in diet", "0 grazes algae and filters water; 1 hunts and scavenges"],
  ["adhesion", "Stickiness", "From 0.40, cells hold together: with specialisation, a body grows past one cell as tissue"],
]);
/** @type {Partial<Record<StageEvent["type"], string>>} */
const ANNOUNCEMENTS = {
  immigrant: "Spores drift into the nearly empty pool.",
  danger: "Something big enough to swallow you is close. Flee, make yourself costly to bite, or grow too big to eat.",
};
/** How deep in a place the player's cell must be before it counts as there, 0..1. */
const PLACE_DEPTH = 0.7;
/** The steps to many cells, each announced by a banner across the screen: a title and what it means. */
/** @type {Record<"multicellular", [string, string]>} */
const MILESTONES = {
  multicellular: ["Multicellular life", "Your cell divides and does not part: many cells, one body. It no longer splits in two. It is eaten away cell by cell, heals as it feeds, and can grow organs."],
};
/** How the player comes back after its cell dies. */
const RESPAWNS = {
  relative: "Your cell died, but your line lives on: you carry on as the relative whose line has done best.",
  spore: "Your cell died. A spore of your kind drifts in: you start again small, with all you had evolved.",
};
/** How the player comes back after choosing to start over. */
const RESTARTS = {
  relative: "You start over as the relative whose line has done best.",
  spore: "You start over: a spore of your kind drifts in, small, with all you had evolved.",
};
/** How long a milestone banner stays, in seconds (its CSS animation runs as long). */
const MILESTONE_SECONDS = 6;
/** How long the Start over button waits for its second press, in milliseconds. */
const RESTART_CONFIRM = 2500;
/** What each new size tier means, announced when the player's cells first reach it (by tier index). */
const TIER_NEWS = /** @type {Record<number, string>} */ ({
  1: "Your cell has grown into deeper water: the view opens out, and algae fill you up.",
  2: "Deeper still: the view opens out, and big enough mouths can now swallow large algae.",
  3: "Deep water, among the giants: the pool's smallest cells have faded into the background.",
  4: "Down to the dim floor, among the giants.",
  5: "A Body: specialise its cells into organs, and your line is ready to leave the water's cells behind.",
});
/**
 * What growing has bought: how many of the pool's hunters (giants among them, as in the HUD's count)
 * could still swallow the player's grown cell.
 * @param {number} swallowers
 * @param {number} hunters
 */
export function swallowerNews(swallowers, hunters) {
  if (hunters === 0) return "";
  if (swallowers === 0) return "Nothing in the pool can swallow you now.";
  if (swallowers === hunters) return `All ${hunters} of the pool's hunters can still swallow you.`;
  return `${swallowers} of the pool's ${hunters} hunters can still swallow you.`;
}

/** How each ability is introduced the first time the player's cell has it. */
const ABILITY_INTROS = {
  dart: "Your cell can fire stinging darts: Sting (Q) paralyses the nearest cell in reach.",
  toxin: "Your cell makes toxin: Toxin (F) releases a cloud that drains everything around it.",
  jet: "Your cell has a jet: Jet (C) jumps where you are steering, then it takes a few seconds to refill.",
  lunge: "Your body has muscle: Lunge (V) throws it forward, and for a moment its jaws strike harder.",
  grab: "Your body has tentacles: Seize (E) takes hold of prey near you and draws it to your mouth, spikes and all.",
};
const HISTORY = 90;
/** Ancestors shown in the line under the stats. */
const MAX_ANCESTORS = 40;
/** Where the genes panel remembers being opened, per browser. */
const STORAGE_GENES_OPEN = "evolve.hud.genesOpen";
/** And where the status panel's "More" does. */
const STORAGE_MORE_OPEN = "evolve.hud.moreOpen";
/**
 * Small icons for the ability buttons, drawn in the colour each ability has in the pool: a dart for the
 * stinging trichocysts (cyan), a drop for toxin (violet), a burst of water for the jet (amber), and
 * chevrons for sprinting (gold).
 */
const ICONS = Object.freeze({
  sprint: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4l4 4-4 4M8 4l4 4-4 4"/></svg>`,
  dart: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13L12 4M8 4h4v4"/></svg>`,
  toxin: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5C6 5.5 4.5 7.5 4.5 9.5a3.5 3.5 0 0 0 7 0C11.5 7.5 10 5.5 8 2.5z"/></svg>`,
  lunge: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 11c2.5-5 4-5 6-1.5M8 9.500c1.500-3 3-4 5.500-5M10.500 3.500l3.500.6-1.200 3.300"/></svg>`,
  grab: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13c0-4 .5-8 3.500-9.500M8 14c-.5-4 0-7.500 1-10M13 13c.5-3.500-.5-6-2-8.500"/><circle cx="8.500" cy="3" r="1"/></svg>`,
  jet: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5.5c2-1.5 4 1.5 6 0M2 10.5c2-1.5 4 1.5 6 0M10 4l4 4-4 4"/></svg>`,
});

/** Levels as the player reads them. */
const ROMAN = ["", "I", "II", "III"];

/**
 * Where a diet stands along the line from plants to meat, 0..1, each way a third of it.
 * @param {number} diet
 */
export function wayShare(diet) {
  const [a, b] = [OMNIVORE_DIET, CARNIVORE_DIET];
  if (diet < a) return diet / a / 3;
  if (diet < b) return (1 + (diet - a) / (b - a)) / 3;
  return Math.min(1, (2 + (diet - b) / (1 - b)) / 3);
}

/** Simulated seconds between history samples. */
const SAMPLE_EVERY = 4;

export class CellHud {
  /** @param {HTMLElement} root */
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="panel cell-status">
        <h2 class="stage-heading">Cell stage</h2>
        <input class="species" type="text" maxlength="40" spellcheck="false" aria-label="Your species' name: click to rename" title="Your species: click to rename it" />
        <div class="body-cells" role="meter" aria-label="Your body's cells" hidden><div></div></div>
        <p class="body-cells-label" hidden></p>
        <div class="energy" role="meter" aria-label="Energy towards division" aria-valuemin="0" aria-valuemax="100">
          <div class="energy-fill"></div>
          <div class="energy-extra"></div>
        </div>
        <p class="energy-label"></p>
        <button type="button" class="layout-btn" data-action="mate" aria-pressed="false" title="Call a mate (L): a relative answers from some way off. Swim to it, stay together a moment, and the Cell editor opens"><span class="mate-text">Call a mate</span><b class="mate-news" hidden></b><kbd>L</kbd></button>
        <div class="held" hidden><span class="held-label">Carrying</span><span class="held-list"></span></div>
        <section class="way" aria-label="Your way of living">
          <div class="way-line" role="img"><i class="way-mark"></i>${WAY_KEYS.map((k) => `<span class="way-stop" data-way="${k}" style="--way: ${WAY_COLOURS[k]}" title="${WAYS[k].name}: eats ${WAYS[k].eats}. ${WAYS[k].plan}">${WAY_ICONS[k]}</span>`).join("")}</div>
          <p class="way-name"></p>
          <ol class="way-steps"></ol>
          <p class="way-bite" hidden><b>To get a jaw</b> ${BITE_HOW}</p>
        </section>
        <details class="cell-more">
          <summary>More</summary>
          <dl class="cell-stats"></dl>
          <p class="cell-place"></p>
          <p class="energy-burn" title="How long full stores (what dividing needs) would last at what your cell burns right now, and what it burns them on"></p>
          <dl class="cell-stats cell-facts"></dl>
        </details>
        <div class="goal">
          <h3 class="goal-title-row"><span class="goal-title">Path to multicellular life</span><button type="button" class="goal-help" data-action="help-multicell" title="How becoming multicellular works" aria-label="How becoming multicellular works">?</button></h3>
          <div class="goal-row"><span class="goal-label-1">Body size</span><span class="goal-body"></span></div>
          <div class="goal-bar goal-bar-1"><span class="goal-ghost" hidden></span><div class="goal-body-bar"></div><i class="goal-mark goal-body-mark"></i></div>
          <div class="goal-row"><span class="goal-label-2">Stickiness</span><span class="goal-adh"></span></div>
          <div class="goal-bar goal-bar-2"><span class="goal-ghost" hidden></span><div class="goal-adh-bar"></div><i class="goal-mark goal-adh-mark"></i></div>
          <div class="goal-row"><span class="goal-label-3">Specialisation</span><span class="goal-size"></span></div>
          <div class="goal-bar goal-bar-3"><span class="goal-ghost" hidden></span><div class="goal-size-bar"></div><i class="goal-mark goal-size-mark" hidden></i></div>
          <p class="goal-hint"></p>
          <button type="button" class="goal-go" data-action="landfall" title="Shape the creature your line becomes, and go on in the Creature stage" hidden>Go ashore</button>
        </div>
      </div>
      <div class="panel cell-genes">
        <button type="button" class="genes-toggle" data-action="genes" aria-expanded="false" aria-controls="cell-genes-body" title="Population genes (G)">
          <span>Population genes</span><kbd>G</kbd><i class="chevron" aria-hidden="true"></i>
        </button>
        <div class="genes-body" id="cell-genes-body" hidden>
        <p class="hint intro">Average genes of every living cell. Rising lines are traits natural selection is favouring right now.</p>
        <div class="gene-rows"></div>
        <p class="hint">Lines show the last six minutes. Hover a gene for what it does.</p>
        </div>
      </div>
      <div class="panel cell-controls">
        <button type="button" data-action="pause" aria-pressed="false">Pause</button>
        <button type="button" data-action="slower" aria-label="Slower">-</button>
        <span class="speed"></span>
        <button type="button" data-action="faster" aria-label="Faster">+</button>
        <button type="button" data-action="autopilot" aria-pressed="false">Autopilot</button>
        <button type="button" data-action="restart" title="Start over (K twice): abandon this cell and come back as your best relative or a spore">Start over <kbd>K</kbd></button>
        <button type="button" data-action="menu" title="Menu: save, load, help, sound, planet (Esc)">Menu <kbd>Esc</kbd></button>
      </div>
      <div class="climb">
        <p class="grow-label"></p>
        <div class="grow" role="meter" aria-label="Meals towards your next size" aria-valuemin="0" aria-valuemax="100"><div class="grow-fill"></div>
          <ol class="climb-steps" aria-hidden="true">${SIZE_TIERS.map((t) => `<li>${t.name}</li>`).join("")}</ol>
        </div>
      </div>
      <div class="abilities" aria-label="Abilities">
        <button type="button" class="ability sprint" data-hold="sprint"><i class="ability-ring">${ICONS.sprint}</i>Sprint <kbd>Shift</kbd></button>
        <button type="button" class="ability dart" data-action="dart" hidden><i class="ability-ring">${ICONS.dart}</i>Sting <kbd>Q</kbd></button>
        <button type="button" class="ability toxin" data-action="toxin" hidden><i class="ability-ring">${ICONS.toxin}</i>Toxin <kbd>F</kbd></button>
        <button type="button" class="ability jet" data-action="jet" hidden><i class="ability-ring">${ICONS.jet}</i>Jet <kbd>C</kbd></button>
        <button type="button" class="ability lunge" data-action="lunge" hidden><i class="ability-ring">${ICONS.lunge}</i>Lunge <kbd>V</kbd></button>
        <button type="button" class="ability grab" data-action="grab" hidden><i class="ability-ring">${ICONS.grab}</i>Seize <kbd>E</kbd></button>
        <span class="ability-note" aria-live="polite"></span>
      </div>
      <div class="toasts" aria-live="polite"></div>
      <div class="milestone-banner" role="status" aria-live="polite" hidden><strong></strong><span></span></div>`;
    this.place = /** @type {HTMLElement} */ (root.querySelector(".cell-place"));
    this.banner = /** @type {HTMLElement} */ (root.querySelector(".milestone-banner"));
    /** @type {ReturnType<typeof setTimeout> | null} */
    this.bannerTimer = null;
    this.fill = /** @type {HTMLElement} */ (root.querySelector(".energy-fill"));
    this.extra = /** @type {HTMLElement} */ (root.querySelector(".energy-extra"));
    this.burn = /** @type {HTMLElement} */ (root.querySelector(".energy-burn"));
    this.sprintBtn = /** @type {HTMLElement} */ (root.querySelector('[data-hold="sprint"]'));
    this.meter = /** @type {HTMLElement} */ (root.querySelector(".energy"));
    this.grow = /** @type {HTMLElement} */ (root.querySelector(".grow"));
    this.growFill = /** @type {HTMLElement} */ (root.querySelector(".grow-fill"));
    this.growLabel = /** @type {HTMLElement} */ (root.querySelector(".grow-label"));
    this.energyLabel = /** @type {HTMLElement} */ (root.querySelector(".energy-label"));
    this.mateText = /** @type {HTMLElement} */ (root.querySelector(".mate-text"));
    this.mateNews = /** @type {HTMLElement} */ (root.querySelector(".mate-news"));
    this.climbSteps = /** @type {HTMLElement[]} */ ([...root.querySelectorAll(".climb-steps li")]);
    this.goalEl = /** @type {HTMLElement} */ (root.querySelector(".goal"));
    this.wayEl = /** @type {HTMLElement} */ (root.querySelector(".way"));
    this.wayMark = /** @type {HTMLElement} */ (root.querySelector(".way-mark"));
    this.wayName = /** @type {HTMLElement} */ (root.querySelector(".way-name"));
    this.waySteps = /** @type {HTMLElement} */ (root.querySelector(".way-steps"));
    this.wayBite = /** @type {HTMLElement} */ (root.querySelector(".way-bite"));
    /** What the way panel was last built from. */
    this.wayKey = "";
    this.heading = /** @type {HTMLElement} */ (root.querySelector(".stage-heading"));
    this.layoutBtn = /** @type {HTMLButtonElement} */ (root.querySelector(".layout-btn"));
    this.held = /** @type {HTMLElement} */ (root.querySelector(".held"));
    this.heldList = /** @type {HTMLElement} */ (root.querySelector(".held-list"));
    this.heldKey = "";
    this.cells = /** @type {HTMLElement} */ (root.querySelector(".body-cells"));
    this.cellsFill = /** @type {HTMLElement} */ (root.querySelector(".body-cells div"));
    this.cellsLabel = /** @type {HTMLElement} */ (root.querySelector(".body-cells-label"));
    this.stats = /** @type {HTMLElement} */ (root.querySelector(".cell-stats"));
    /** What is only for the curious, folded away until asked for, and remembered. */
    this.more = /** @type {HTMLDetailsElement} */ (root.querySelector(".cell-more"));
    this.facts = /** @type {HTMLElement} */ (root.querySelector(".cell-facts"));
    this.more.open = load(STORAGE_MORE_OPEN) === "1";
    this.more.addEventListener("toggle", () => save(STORAGE_MORE_OPEN, this.more.open ? "1" : "0"));
    // As the buttons: a mouse click leaves nothing focused for the Space shortcut to press again.
    this.more.addEventListener("click", (e) => {
      if (e.detail > 0) /** @type {HTMLElement} */ (e.target).closest("summary")?.blur();
    });
    /** The keys of the rows last built in `stats`, so values can be written in place. */
    this.statKeys = "";
    this.factKeys = "";
    this.goalAdh = /** @type {HTMLElement} */ (root.querySelector(".goal-adh"));
    this.goalAdhBar = /** @type {HTMLElement} */ (root.querySelector(".goal-adh-bar"));
    this.goalMark = /** @type {HTMLElement} */ (root.querySelector(".goal-adh-mark"));
    this.goalBody = /** @type {HTMLElement} */ (root.querySelector(".goal-body"));
    this.goalBodyBar = /** @type {HTMLElement} */ (root.querySelector(".goal-body-bar"));
    this.goalBodyMark = /** @type {HTMLElement} */ (root.querySelector(".goal-body-mark"));
    this.goalSize = /** @type {HTMLElement} */ (root.querySelector(".goal-size"));
    this.goalSizeBar = /** @type {HTMLElement} */ (root.querySelector(".goal-size-bar"));
    this.goalHint = /** @type {HTMLElement} */ (root.querySelector(".goal-hint"));
    this.goalGo = /** @type {HTMLElement} */ (root.querySelector(".goal-go"));
    /** @type {import("../core/stages/cell.js").CellStage | null} */
    this.stage = null;
    this.generatedName = "";
    /** The player's line, oldest first: each form it took, and what changed from the one before. */
    /** @type {Ancestor[]} */
    this.ancestors = [];
    this.speciesInput = /** @type {HTMLInputElement} */ (root.querySelector(".species"));
    this.speciesInput.addEventListener("change", () => this.rename(this.speciesInput.value));
    // Enter or Escape finishes renaming, so game keys work again.
    this.speciesInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "Escape") this.speciesInput.blur();
      e.stopPropagation();
    });
    this.goalTitle = /** @type {HTMLElement} */ (root.querySelector(".goal-title"));
    this.goalLabels = [1, 2, 3].map((k) => /** @type {HTMLElement} */ (root.querySelector(`.goal-label-${k}`)));
    this.goalBars = [1, 2, 3].map((k) => /** @type {HTMLElement} */ (root.querySelector(`.goal-bar-${k}`)));
    this.goalSizeMark = /** @type {HTMLElement} */ (root.querySelector(".goal-size-mark"));
    this.goalGhosts = this.goalBars.map((bar) => /** @type {HTMLElement} */ (bar.querySelector(".goal-ghost")));
    this.speed = /** @type {HTMLElement} */ (root.querySelector(".speed"));
    this.toasts = /** @type {HTMLElement} */ (root.querySelector(".toasts"));
    this.dartBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="dart"]'));
    this.toxinBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="toxin"]'));
    this.jetBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="jet"]'));
    this.lungeBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="lunge"]'));
    this.grabBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="grab"]'));
    /** Abilities the player has been told about, so each is introduced once. */
    this.introduced = new Set();
    /** Habitat keys of the places the player's cell has been told about. */
    /** @type {Set<string>} */
    this.placesMet = new Set();
    /** The place the player's cell is in, by habitat key. */
    this.placeKey = "";
    /** Whether the player has been told once that their line has something new. */
    this.offered = false;
    this.abilityNote = /** @type {HTMLElement} */ (root.querySelector(".ability-note"));
    this.pauseBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="pause"]'));
    this.autopilotBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="autopilot"]'));
    this.restartBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-action="restart"]'));
    /** When Start over was first pressed (performance time), or -Infinity: a second press confirms. */
    this.restartArmedAt = -Infinity;
    this.genesToggle = /** @type {HTMLButtonElement} */ (root.querySelector(".genes-toggle"));
    this.genesBody = /** @type {HTMLElement} */ (root.querySelector(".genes-body"));
    // The chart is for the curious, not for play: it starts folded away unless this player opened it before.
    this.setGenesOpen(load(STORAGE_GENES_OPEN) === "1", false);
    /** @type {Record<string, { value: HTMLElement, bar: HTMLElement, canvas: HTMLCanvasElement, history: number[] }>} */
    this.rows = {};
    const rows = /** @type {HTMLElement} */ (root.querySelector(".gene-rows"));
    for (const [key, label, help] of CHARTED) {
      const row = document.createElement("div");
      row.className = "gene-row";
      row.title = help;
      row.innerHTML = `<span class="gene-label">${label}</span><span class="gene-value"></span><div class="gene-bar"><div></div></div><canvas class="spark"></canvas>`;
      rows.append(row);
      this.rows[key] = {
        value: /** @type {HTMLElement} */ (row.querySelector(".gene-value")),
        bar: /** @type {HTMLElement} */ (row.querySelector(".gene-bar div")),
        canvas: /** @type {HTMLCanvasElement} */ (row.querySelector(".spark")),
        history: [],
      };
    }
    this.lastSample = -Infinity;
    this.lastUpdate = 0;
  }

  /**
   * Start over takes two presses, so a stray click or key never throws a cell away: the first arms the
   * button, a second within `RESTART_CONFIRM` confirms.
   * @param {number} [now] performance time in milliseconds
   * @returns {boolean} whether this press confirms
   */
  requestRestart(now = performance.now()) {
    if (now - this.restartArmedAt < RESTART_CONFIRM) {
      this.disarmRestart();
      return true;
    }
    this.restartArmedAt = now;
    setText(this.restartBtn, "Press again");
    this.restartBtn.classList.add("armed");
    return false;
  }

  disarmRestart() {
    this.restartArmedAt = -Infinity;
    setText(this.restartBtn, "Start over");
    this.restartBtn.classList.remove("armed");
  }

  /**
   * @param {(action: string) => void} handler
   */
  onAction(handler) {
    this.root.addEventListener("click", (e) => {
      const button = /** @type {HTMLButtonElement | null} */ (/** @type {HTMLElement} */ (e.target).closest("button[data-action]"));
      if (!button) return;
      // A mouse click should not leave the button focused, or the next Space (the pause shortcut) would
      // also press it. Keyboard users who tabbed to the button keep their focus.
      if (e.detail > 0) button.blur();
      handler(/** @type {string} */ (button.getAttribute("data-action")));
    });
  }

  /**
   * Press-and-hold for the Sprint button (touch screens have no Shift key).
   * @param {(held: boolean) => void} handler
   */
  onSprint(handler) {
    const button = this.sprintBtn;
    button.addEventListener("pointerdown", (e) => {
      button.setPointerCapture(e.pointerId);
      handler(true);
    });
    const release = () => handler(false);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  }

  /**
   * Show whether the cell is sprinting, by Shift or the button, so a sprint is never on unseen.
   * @param {boolean} on
   */
  showSprint(on) {
    setAttr(this.sprintBtn, "aria-pressed", on ? "true" : "false");
  }

  /** Whether the population genes panel is open. */
  get genesOpen() {
    return !this.genesBody.hidden;
  }

  /**
   * Open or fold away the population genes panel.
   * @param {boolean} open
   * @param {boolean} [remember] keep the choice for next time
   */
  setGenesOpen(open, remember = true) {
    this.genesBody.hidden = !open;
    this.genesToggle.setAttribute("aria-expanded", String(open));
    this.root.querySelector(".cell-genes")?.classList.toggle("open", open);
    if (remember) save(STORAGE_GENES_OPEN, open ? "1" : "0");
  }

  toggleGenes() {
    this.setGenesOpen(!this.genesOpen);
  }

  /** Forget the charted history, e.g. after a new world is generated. */
  reset() {
    for (const row of Object.values(this.rows)) row.history = [];
    this.lastSample = -Infinity;
    this.introduced.clear();
    this.placesMet.clear();
    this.placeKey = "";
  }

  /**
   * @param {CellStage} stage
   * @param {{ speed: number, autopilot: boolean, place: string, muted: boolean }} state
   */
  update(stage, state) {
    if (stage !== this.stage) this.meet(stage);
    const now = performance.now();
    if (stage.time - this.lastSample >= SAMPLE_EVERY) {
      this.lastSample = stage.time;
      const { means } = stage.summary();
      for (const [key] of CHARTED) {
        const h = this.rows[key].history;
        h.push(means[key]);
        if (h.length > HISTORY) h.shift();
      }
    }
    if (this.restartArmedAt > -Infinity && now - this.restartArmedAt >= RESTART_CONFIRM) this.disarmRestart();
    if (now - this.lastUpdate < 100) return;
    this.lastUpdate = now;

    const A = stage.agents;
    const slot = stage.playerSlot;
    const summary = stage.summary();
    setText(this.place, state.place);
    if (slot >= 0) {
      const full = A.energy[slot] / A.reproduceAt[slot];
      const ratio = Math.min(1, full);
      const torn = A.cells[slot] > 1 && A.growth[slot] < 0.995;
      const hurt = stage.time - stage.playerHurtAt < 0.6;
      const hungry = ratio < 0.2;
      // Empty stores: the cell lives off its own body, shrinking towards the size at which it starves.
      const starving = stage.isStarving(slot);
      setStyle(this.fill, "width", `${(ratio * 100).toFixed(1)}%`);
      // Stores can run to 1.4 times what dividing needs; the surplus is the cushion a ready cell lives on.
      setStyle(this.extra, "width", `${(Math.max(0, Math.min(1, (full - 1) / 0.4)) * 100).toFixed(1)}%`);
      setAttr(this.meter, "aria-valuenow", String(Math.floor(ratio * 100)));
      this.meter.classList.toggle("danger", hurt || hungry);
      this.energyLabel.classList.toggle("danger", hurt || hungry);
      const crowded = A.room < 1;
      this.updateMate(stage, slot);
      const many = A.cells[slot] > 1;
      // One cell or a body of many: two ways of living, so the panel says which it is and counts by its own measure.
      setText(this.heading, many ? "A body of many cells" : "A single cell");
      this.root.dataset.body = many ? "many" : "one";
      const whole = stage.playerCells;
      // Floor, so the label never says 100% before the cell is ready.
      const percent = Math.floor(ratio * 100);
      if (hurt)
        setText(
          this.energyLabel,
          stage.playerHurtBy === "spines"
            ? "Ouch, spines! Keep clear of them."
            : stage.playerHurtBy === "held"
              ? stage.agents.jet[slot] > 0
                ? "Seized! Jet (C) to tear free"
                : "Seized by tentacles: a jet would tear you free"
            : stage.playerHurtBy === "nibble"
              ? "A hunter is tearing cells from your body: shake it off, or fight"
              : many
                ? "Your body is losing cells: get clear, then eat to heal"
                : "Under attack: swim away!",
        );
      else if (stage.time - stage.playerGrazedAt < 0.5) setText(this.energyLabel, `Grazing the rock's biofilm (${percent}%)`);
      else if (stage.time - stage.playerRockAt < 0.5 && !starving) setText(this.energyLabel, `This rock is grazed bare: its film regrows slowly (${percent}%)`);
      else if (ratio >= 1 && crowded) setText(this.energyLabel, "Stores full, but the pool is too crowded for a daughter: wait a moment");
      else if (ratio >= 1) setText(this.energyLabel, "Stores full");
      else if (starving) setText(this.energyLabel, `Starving: living off your body, now ${Math.round(A.growth[slot] * 100)}% of full size. Eat!`);
      else if (hungry) setText(this.energyLabel, `Hungry (${percent}%): find algae or a rich bloom`);
      else setText(this.energyLabel, many ? (torn ? "Stores: healing you" : "Stores: young when full") : "Stores: divide when full");
      this.cells.hidden = !many;
      if (many) {
        setStyle(this.cellsFill, "width", `${((whole.now / whole.whole) * 100).toFixed(1)}%`);
        this.cells.classList.toggle("low", whole.now < whole.whole * 0.38);
        this.cells.classList.toggle("hurt", hurt);
        setText(this.cellsLabel, whole.now >= whole.whole ? `${whole.whole} cells` : `${whole.now} of ${whole.whole} cells`);
      }
      this.cellsLabel.hidden = !many;
      setText(this.burn, burnText(stage, slot));
      this.updateGrow(stage, slot);
      this.updateHeld(stage, slot);
      this.updateWay(stage, slot);
    } else {
      setText(this.burn, "");
      this.updateHeld(stage, -1);
      this.cells.hidden = this.cellsLabel.hidden = true;
      this.layoutBtn.hidden = true;
      this.updateGrow(stage, -1);
      setStyle(this.fill, "width", "0%");
      setText(this.energyLabel, "Coming back...");
    }
    this.updatePlace(stage, slot);
    const stats = [
      ...(this.placeKey ? [["Where", `<button type="button" class="place-link" data-action="help-places" title="What this place does (Places in the pool)" aria-label="${PLACES[this.placeKey].name}: what this place does">${PLACES[this.placeKey].name}</button>`]] : []),
      ...this.stapleRow(stage, slot),
    ];
    const facts = [
      ["Generation", slot >= 0 ? String(A.generation[slot]) : "-"],
      ["Your kind", `${summary.kin} of ${summary.population} cells`],
      ["Hunters", String(summary.predatorsMet ?? summary.predators)],
      ["Time", formatTime(stage.time)],
    ];
    this.statKeys = fillRows(this.stats, stats, this.statKeys);
    if (this.more.open) this.factKeys = fillRows(this.facts, facts, this.factKeys);
    this.updateGoal(stage);
    this.updateAbilities(stage);
    setText(this.speed, state.speed === 0 ? "paused" : `${state.speed}x`);
    setAttr(this.pauseBtn, "aria-pressed", String(state.speed === 0));
    setText(this.pauseBtn, state.speed === 0 ? "Resume" : "Pause");
    setAttr(this.autopilotBtn, "aria-pressed", String(state.autopilot));

    // History keeps sampling while the panel is folded away; only the drawing waits.
    if (!this.genesOpen) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const [key] of CHARTED) {
      const row = this.rows[key];
      const v = summary.means[key];
      setText(row.value, v.toFixed(2));
      setStyle(row.bar, "width", `${(v * 100).toFixed(1)}%`);
      drawSpark(row.canvas, row.history, dpr);
    }
  }

  /**
   * The call for a mate, which opens the Cell editor: whether it is worth making (new parts on offer), and once made,
   * how far off the mate that answered is.
   * @param {CellStage} stage
   * @param {number} slot
   */
  updateMate(stage, slot) {
    const btn = this.layoutBtn;
    const C = stage.courtship;
    btn.hidden = false;
    const news = stage.news;
    const mate = stage.mateSlot;
    const wait = Math.ceil(C.restUntil - stage.time);
    btn.disabled = !C.calling && wait > 0;
    setAttr(btn, "aria-pressed", String(C.calling));
    btn.classList.toggle("news", !C.calling && !btn.disabled && news > 0);
    if (C.calling && mate >= 0) {
      const A = stage.agents;
      const d = Math.hypot(wrapDelta(A.x[mate] - A.x[slot], stage.width), wrapDelta(A.y[mate] - A.y[slot], stage.height)) - A.radius[slot] - A.radius[mate];
      setText(this.mateText, C.together > 0 ? "Stay together..." : `Swim to your mate: ${Math.max(0, Math.round(d))} away`);
    } else setText(this.mateText, btn.disabled ? `Call a mate in ${wait} s` : "Call a mate");
    this.mateNews.hidden = C.calling || news === 0;
    setText(this.mateNews, `${news} new`);
  }

  /**
   * The growth bar: meals towards the next size, which the line grows to there in the pool.
   * @param {import("../core/stages/cell.js").CellStage} stage
   * @param {number} slot the player's cell, or -1
   */
  updateGrow(stage, slot) {
    this.grow.hidden = slot < 0;
    this.growLabel.hidden = slot < 0;
    if (slot < 0) return;
    const share = stage.barShare;
    const full = share >= 1;
    const tierNow = tierOf(SIZE_TIERS, stage.agents.adultRadius[slot]);
    // One bar for the whole climb, a stretch of it to each size, as Spore's is.
    setStyle(this.growFill, "width", `${(((tierNow + (SIZE_TIERS[tierNow + 1] ? Math.min(1, share) : 1)) / SIZE_TIERS.length) * 100).toFixed(2)}%`);
    this.climbSteps.forEach((li, k) => setAttr(li, "data-at", k === tierNow ? "here" : k < tierNow ? "past" : ""));
    setAttr(this.grow, "aria-valuenow", String(Math.floor(share * 100)));
    this.grow.classList.toggle("full", full);
    const tier = tierOf(SIZE_TIERS, stage.agents.adultRadius[slot]);
    const next = SIZE_TIERS[tier + 1];
    // Past Large only tissue grows: a line that cannot is held at its size until its genes allow it.
    const held = next !== undefined && tier + 1 >= TISSUE_TIER && !canTissue(stage.agents.genome(slot));
    const bigger = next && !held ? next.name : "";
    // The last size there is: nothing left to fill.
    this.growLabel.hidden = next === undefined;
    if (held) setText(this.growLabel, full ? "Too big for one cell: become many. Call a mate for stickiness and specialisation" : "Eat to grow: many cells next");
    else setText(this.growLabel, full ? `Ready to grow ${bigger} as your stores fill` : `Eat to grow: ${bigger} next`);
  }

  /**
   * The line's way of living: where it stands from plants to meat, and the parts that serve it, those it has ticked,
   * and for the next one what it is good for and where it is found.
   * @param {CellStage} stage
   * @param {number} slot
   */
  updateWay(stage, slot) {
    const genome = stage.agents.genome(slot);
    const diet = genome[G.diet];
    // An omnivore's path has a jaw as a step; a herbivore's does not, and it can be had from there all the same.
    this.wayBite.hidden = diet >= OMNIVORE_DIET || !stage.wantsBite(slot);
    setStyle(this.wayMark, "left", `${(wayShare(diet) * 100).toFixed(1)}%`);
    const key = `${stage.agents.id[slot]}/${stage.agents.cells[slot] > 1}/${Array.from(genome, (v) => v.toFixed(2)).join()}`;
    if (key === this.wayKey) return;
    this.wayKey = key;
    const path = pathOf(genome);
    this.wayEl.dataset.way = path.way.key;
    this.wayEl.style.setProperty("--way", WAY_COLOURS[path.way.key]);
    setText(this.wayName, `${path.way.name}: eats ${path.way.eats}`);
    for (const el of this.wayEl.querySelectorAll(".way-stop")) setAttr(/** @type {HTMLElement} */ (el), "data-on", String(/** @type {HTMLElement} */ (el).dataset.way === path.way.key));
    this.waySteps.replaceChildren(
      ...path.steps.map((s, k) => {
        const li = document.createElement("li");
        li.dataset.state = s.done ? "done" : k === path.next ? "next" : "later";
        const name = document.createElement("b");
        name.textContent = `${s.label}${s.level > 1 && !s.done ? ` ${ROMAN[s.level]}` : ""}`;
        li.append(name);
        li.title = `${s.label}: ${s.why}. Found with ${s.where}`;
        if (k === path.next) {
          const more = document.createElement("span");
          more.textContent = `${s.why.charAt(0).toUpperCase()}${s.why.slice(1)}. Look for ${s.where}.${s.how ? ` ${s.how}` : ""}`;
          li.append(more);
        }
        return li;
      }),
    );
  }

  /**
   * The gene fragments the player's cell carries, rebuilt only when they change.
   * @param {CellStage} stage
   * @param {number} slot
   */
  updateHeld(stage, slot) {
    const list = slot >= 0 ? stage.held.list(slot) : [];
    const key = list.map((f) => `${f.gene}:${f.value.toFixed(2)}`).join(",");
    if (key === this.heldKey) return;
    this.heldKey = key;
    this.held.hidden = list.length === 0;
    this.heldList.replaceChildren(
      ...list.map((f) => {
        const gene = GENES[f.gene];
        const chip = document.createElement("span");
        chip.className = "held-chip";
        chip.style.setProperty("--glow", css(fragmentColour(gene.group)));
        chip.textContent = geneNews(stage.agents.genome(slot), f) || cellName(f.gene);
        chip.title = `A gene fragment your cell carries. In the Cell editor you can splice it in: its ${cellName(f.gene)} gene becomes ${f.value.toFixed(2)}. Carrying it costs a little energy.`;
        return chip;
      }),
    );
  }

  /**
   * Show only the abilities the player's cell has evolved, each with a ring that fills as it recovers.
   * @param {CellStage} stage
   */
  updateAbilities(stage) {
    const a = stage.playerAbilities();
    for (const [button, ability, name] of /** @type {const} */ ([
      [this.dartBtn, a.dart, "dart"],
      [this.toxinBtn, a.toxin, "toxin"],
      [this.jetBtn, a.jet, "jet"],
      [this.lungeBtn, a.lunge, "lunge"],
      [this.grabBtn, a.grab, "grab"],
    ])) {
      button.hidden = !ability.has;
      if (ability.has && !this.introduced.has(name)) {
        this.introduced.add(name);
        this.toast(ABILITY_INTROS[name]);
      }
      setStyle(button, "--ready", ability.ready.toFixed(3));
      button.classList.toggle("ready", ability.ready >= 1);
    }
    const last = stage.lastAbility;
    const recent = last.reason !== "" && stage.time - last.time < 1.5;
    // A hunter pressed against a body too wide for its mouth is told why it is not biting.
    const tooBig = !recent && stage.tooBigToBite(stage.playerSlot) >= 0;
    // So is a cell nosing at an alga too big for its mouth.
    const tooBigFood = !recent && !tooBig && stage.tooBigToEat(stage.playerSlot) >= 0;
    // And one touching food it has not the part to open is told which part would.
    const shut = !recent && !tooBig && !tooBigFood ? stage.shutFood(stage.playerSlot) : -1;
    const why = shut >= 0 ? STAPLE_KEYS[stage.food.guard[shut]].shut : "";
    setText(this.abilityNote, recent ? last.reason : tooBig ? "Too big to bite" : tooBigFood ? "Too big to eat: grow first" : why);
    this.abilityNote.classList.toggle("ok", recent && last.ok);
  }

  /** @param {CellStage} stage */
  updateGoal(stage) {
    const g = stage.goalProgress();
    const pct = (/** @type {number} */ v) => Math.max(0, Math.min(1, v));
    // One body, from the smallest cells to the Body: a tier at a time in the Cell editor; past Large only
    // as tissue, which takes a sticky coat and specialised cells; then specialised into organs, held.
    const tissue = g.tier >= g.tissueTier;
    const atBody = g.tier >= g.bodyTier;
    // Body size on a log scale, from the smallest cells to the largest body, marked where the next gate is.
    const lo = Math.log(5);
    const hi = Math.log(SIZE_TIERS[g.bodyTier].from * 1.5);
    const share = (/** @type {number} */ r) => pct((Math.log(Math.max(5, r)) - lo) / (hi - lo));
    const gate = tissue ? SIZE_TIERS[g.bodyTier].from : SIZE_TIERS[g.tissueTier].from;
    const diffMark = tissue ? g.creatureDiff : g.tissueDiff;
    const ready = atBody && g.bodyDiff >= g.creatureDiff;
    const title = tissue ? "Path to the Creature stage" : "Path to multicellular life";
    /** @type {{ label: string, text: string, share: number, ghost?: number, mark: number, met: boolean, tip: string }[]} */
    const rows = [
      {
        label: "Body size",
        // Now, then grown: eating fills the bar towards the adult size your genes set.
        text: SIZE_TIERS[g.tier].name,
        share: share(g.radius),
        ghost: share(g.adultRadius),
        mark: share(gate),
        met: g.adultRadius >= gate,
        tip: tissue
          ? `Radius ${bodyText(g.radius, g.adultRadius)}: your body now, then fully grown. Each time the growth bar fills it goes a tier up; at the mark it is a Body`
          : `Radius ${bodyText(g.radius, g.adultRadius)}: your cell now, then fully grown. Each time the growth bar fills it goes a tier up; past the mark one cell cannot feed its middle, so only tissue grows bigger`,
      },
      {
        label: "Stickiness",
        text: threshold(g.adhesion, g.tissueAdhesion, "holds tissue"),
        share: pct(g.adhesion),
        mark: g.tissueAdhesion,
        met: g.adhesion >= g.tissueAdhesion,
        tip: `Your stickiness gene, ${g.adhesion.toFixed(2)} of the ${g.tissueAdhesion.toFixed(2)} tissue needs: from the mark your cells can hold together as tissue. Offers in the Cell editor change it`,
      },
      {
        label: "Specialisation",
        text: threshold(g.bodyDiff, diffMark, tissue ? "organs" : "enough"),
        share: pct(g.bodyDiff),
        mark: diffMark,
        met: g.bodyDiff >= diffMark,
        tip: tissue
          ? "Your specialisation gene: from the mark your body's cells become organs, and a Body ready to become a creature"
          : "Your specialisation gene: from the mark your cells can share the work of one body as tissue. Offers in the Cell editor change it",
      },
    ];
    // The next step, in words: what the bars mean for what to do now.
    const hint = g.creatureReady
      ? ""
      : ready
        ? `Your body is ready: hold on for ${Math.max(0, Math.ceil(g.creatureHold - g.creatureHeld))} more seconds.`
        : atBody
          ? "Next: call a mate (L) and raise specialisation to the mark: your body's cells become organs."
          : tissue
            ? "Next: eat to fill the growth bar; your next growth makes your body a Body."
            : g.tier < g.tissueTier - 1
              ? "Next: eat to fill the growth bar, and your cell goes a size up. Call a mate (L) to put new parts on it."
              : g.canTissue
                ? "Next: eat to fill the growth bar. Your next growth turns your cell into tissue: many cells, one body."
                : "Next: one cell can grow no bigger. Call a mate (L) and take stickiness and specialisation up to the marks, to become many.";
    // What many cells take is news only to a line near enough to it.
    this.goalEl.hidden = g.tier < g.tissueTier - 1;
    setText(this.goalTitle, title);
    const texts = [this.goalBody, this.goalAdh, this.goalSize];
    const bars = [this.goalBodyBar, this.goalAdhBar, this.goalSizeBar];
    const marks = [this.goalBodyMark, this.goalMark, this.goalSizeMark];
    rows.forEach((row, k) => {
      setText(this.goalLabels[k], row.label);
      setText(texts[k], row.text);
      setStyle(bars[k], "width", `${(row.share * 100).toFixed(1)}%`);
      const ghost = this.goalGhosts[k];
      ghost.hidden = row.ghost === undefined;
      if (row.ghost !== undefined) setStyle(ghost, "width", `${(row.ghost * 100).toFixed(1)}%`);
      bars[k].classList.toggle("met", row.met);
      marks[k].hidden = row.mark < 0;
      if (row.mark >= 0) setStyle(marks[k], "left", `${(row.mark * 100).toFixed(1)}%`);
      setAttr(this.goalBars[k], "title", row.tip);
      setAttr(/** @type {HTMLElement} */ (this.goalLabels[k].parentElement), "title", row.tip);
    });
    setText(this.goalHint, hint);
    this.goalHint.hidden = hint === "";
    this.goalGo.hidden = !g.creatureReady;
  }

  /**
   * A new stage: name its species (or recall the name given before) and start its line of ancestors.
   * @param {import("../core/stages/cell.js").CellStage} stage
   */
  meet(stage) {
    this.stage = stage;
    const slot = stage.playerSlot;
    const first = slot >= 0 ? new Float32Array(stage.agents.genome(slot)) : new Float32Array(stage.lastPlayerGenome);
    this.generatedName = speciesName(stage.seed, first);
    this.speciesInput.value = loadSpeciesName(stage.seed) ?? this.generatedName;
    this.ancestors.length = 0;
    this.addAncestor(first, slot >= 0 ? stage.agents.generation[slot] : 0);
  }

  /**
   * What the HUD remembers that a saved game must keep: the line of ancestors, the species' name and the
   * abilities already introduced.
   */
  saveState() {
    return {
      ancestors: this.ancestors.map((a) => ({ ...a, genome: new Float32Array(a.genome) })),
      species: this.speciesName,
      introduced: [...this.introduced],
      places: [...this.placesMet],
    };
  }

  /**
   * Take up a loaded game: its stage and what the HUD remembered of it (see `saveState`).
   * @param {import("../core/stages/cell.js").CellStage} stage
   * @param {any} data
   */
  restoreState(stage, data) {
    this.reset();
    this.stage = stage;
    const slot = stage.playerSlot;
    this.generatedName = speciesName(stage.seed, slot >= 0 ? new Float32Array(stage.agents.genome(slot)) : new Float32Array(stage.lastPlayerGenome));
    this.speciesInput.value = data?.species || this.generatedName;
    this.ancestors = Array.isArray(data?.ancestors) ? data.ancestors : [];
    for (const k of data?.introduced ?? []) this.introduced.add(k);
    for (const k of data?.places ?? []) this.placesMet.add(k);
  }

  /** Give the player's species a name; an empty one is the name it came with. @param {string} name */
  rename(name) {
    this.speciesInput.value = name.trim().replace(/\s+/g, " ") || this.generatedName;
    if (this.stage) saveSpeciesName(this.stage.seed, this.speciesInput.value);
  }

  /** The player's species name, as shown. */
  get speciesName() {
    return this.speciesInput.value || this.generatedName;
  }

  /**
   * Add a form to the line of ancestors, with what changed from the one before (shown as the line leaves the pool).
   * @param {Float32Array} genome
   * @param {number} generation
   */
  addAncestor(genome, generation) {
    const previous = this.ancestors[this.ancestors.length - 1];
    const change = previous ? describeExpressedMutations(previous.genome, genome, observeCell, expressCell, 3, cellName) : "your first cell";
    this.ancestors.push({ genome, generation, change: change || "no visible change" });
    // Keep the most recent forms; the line is a reminder, not a record.
    if (this.ancestors.length > MAX_ANCESTORS) this.ancestors.shift();
  }

  /**
   * The staple of the place the player's cell is in, and whether it can eat it.
   * @param {CellStage} stage
   * @param {number} slot
   * @returns {[string, string][]} a stats row, or none
   */
  stapleRow(stage, slot) {
    const staple = this.placeKey && slot >= 0 ? stapleOf(HABITAT_KEYS.indexOf(/** @type {any} */ (this.placeKey))) : null;
    if (!staple) return [];
    const mine = canLiveOn(stage, slot, staple.guard);
    return [["Grows here", `<span class="staple" data-mine="${mine}" title="${mine ? "Your cell can live on it" : `It takes ${staple.part}`}">${staple.name}${mine ? "" : `: needs ${staple.part}`}</span>`]];
  }

  /**
   * Which of the pool's places the player's cell is in, told the first time it swims well into each kind.
   * @param {CellStage} stage
   * @param {number} slot
   */
  updatePlace(stage, slot) {
    if (slot < 0) return;
    const x = stage.agents.x[slot];
    const y = stage.agents.y[slot];
    const habitats = stage.terrain.habitats;
    const kind = habitats.kindAt(x, y);
    // A border is crossed only once the cell is well into the new place, so it does not flicker.
    if (this.placeKey && habitats.weight(kind, x, y) < PLACE_DEPTH) return;
    const key = HABITAT_KEYS[kind];
    if (key === this.placeKey) return;
    this.placeKey = key;
    if (this.placesMet.has(key)) return;
    this.placesMet.add(key);
    const staple = stapleOf(kind);
    const mine = staple && canLiveOn(stage, slot, staple.guard);
    this.toast(`${PLACES[key].name}. ${PLACES[key].blurb}${staple ? (mine ? " Your cell can live on it." : ` You need ${staple.part} to eat it.`) : ""}`);
  }

  /** @param {StageEvent} event */
  announce(event) {
    if (event.type === "player-died") {
      this.toast((event.chosen ? RESTARTS : RESPAWNS)[event.respawn]);
      return;
    }
    if (event.type === "player-divided") {
      this.addAncestor(event.genome, event.generation);
      // The first is worth explaining; after that it is what cells do.
      if (event.generation === 1) this.toast("You divided in two. You go on as one half; your sister swims off.");
      return;
    }
    if (event.type === "player-remade") {
      this.addAncestor(event.genome, event.generation);
      return;
    }
    if (event.type === "mate-answers") {
      this.toast("A relative answers your call. Follow the rose arrow and touch it.");
      return;
    }
    if (event.type === "mate-lost") {
      this.toast("Your mate was lost on the way. Call again (L).");
      return;
    }
    if (event.type === "offer") {
      if (!this.offered) this.toast(`Your line has something new: ${event.text}. Call a mate (L) to use it.`);
      this.offered = true;
      return;
    }
    if (event.type === "tier") {
      // A new tier is a new layer of the water: the camera steps out and the water changes colour, so say why.
      this.milestone(SIZE_TIERS[event.tier].name, `${TIER_NEWS[event.tier] ?? "Your cell has grown."} ${swallowerNews(event.swallowers, event.hunters)}`);
      return;
    }
    if (event.type === "fragment") {
      const slot = this.stage?.playerSlot ?? -1;
      const news = slot >= 0 && this.stage ? geneNews(this.stage.agents.genome(slot), { gene: event.gene, value: event.value, from: /** @type {any} */ (event.from) }) : "";
      this.toast(`A gene from ${FRAGMENT_SOURCES[event.from]}: ${news ? `${news}. Call a mate (L) to use it.` : `${cellName(event.gene)}, no better than your own.`}`);
      return;
    }
    if (event.type === "multicellular") {
      const [title, line] = MILESTONES[event.type];
      this.milestone(title, line);
      return;
    }
    const text = ANNOUNCEMENTS[event.type];
    if (text) this.toast(text);
  }

  /**
   * A banner across the screen for a step on the way to many cells: it rises in, holds a few seconds and
   * fades, without stopping the game.
   * @param {string} title
   * @param {string} line
   */
  milestone(title, line) {
    setText(/** @type {HTMLElement} */ (this.banner.querySelector("strong")), title);
    setText(/** @type {HTMLElement} */ (this.banner.querySelector("span")), line);
    this.banner.hidden = false;
    // Restart the animation even if a banner is already showing.
    this.banner.classList.remove("showing");
    void this.banner.offsetWidth;
    this.banner.classList.add("showing");
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      this.banner.hidden = true;
      this.banner.classList.remove("showing");
    }, MILESTONE_SECONDS * 1000);
  }

  /** @param {string} text */
  toast(text) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = text;
    this.toasts.append(el);
    setTimeout(() => el.classList.add("leaving"), 4200);
    setTimeout(() => el.remove(), 4800);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild?.remove();
  }
}

/**
 * @param {string} key
 * @returns {string | null}
 */
function load(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {string} value
 */
function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private windows, blocked site data); the choice then lasts a session.
  }
}

/**
 * A body's radius for the HUD: as it is now, then fully grown; just the one number once it is grown.
 * @param {number} radius
 * @param {number} adultRadius
 */
export function bodyText(radius, adultRadius) {
  return adultRadius - radius < 0.05 ? adultRadius.toFixed(1) : `${radius.toFixed(1)} → ${adultRadius.toFixed(1)}`;
}

/**
 * How near a gene is to the level a step needs, in words: "90% there", or what it does once it is.
 * @param {number} value
 * @param {number} need
 * @param {string} met
 */
export function threshold(value, need, met) {
  return value >= need ? met : `${Math.min(99, Math.floor((value / need) * 100))}% there`;
}

/**
 * Rows of facts in a list. They are rebuilt only when which rows there are changes; otherwise each value is written in
 * place, so a button in one (the place's) is not replaced under the pointer.
 * @param {HTMLElement} list
 * @param {string[][]} rows a name and its value each
 * @param {string} built the names it was last built with
 * @returns {string} the names it is built with now
 */
function fillRows(list, rows, built) {
  const names = rows.map(([k]) => k).join("|");
  if (built !== names) setHtml(list, rows.map(([k]) => `<dt>${k}</dt><dd></dd>`).join(""));
  const values = list.querySelectorAll("dd");
  rows.forEach(([, v], k) => setHtml(/** @type {HTMLElement} */ (values[k]), v));
  return names;
}

/**
 * What a gene fragment would do for a line, as the editor offers it ("Jet gained", "Flagella I to II"); "" for nothing.
 * @param {Float32Array} genome
 * @param {import("../core/stages/fragments.js").Fragment} f
 */
function geneNews(genome, f) {
  if (f.gene === G.diet && f.value > PREDATOR_DIET && genome[G.diet] <= PREDATOR_DIET) return "a jaw, to bite with";
  return offersFromFragments(new Float32Array(genome), [f])[0]?.text ?? "";
}

/** @param {number} seconds */
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * A trend line of one gene's population mean. The newest sample sits at the right edge and the vertical
 * scale fits the recent range (at least 0.1 wide), so slow selection is still visible.
 * @param {HTMLCanvasElement} canvas
 * @param {number[]} history values in [0, 1]
 * @param {number} dpr
 */
function drawSpark(canvas, history, dpr) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0) return;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (history.length < 3) return;
  let lo = Math.min(...history);
  let hi = Math.max(...history);
  const span = Math.max(0.1, hi - lo);
  const mid = (lo + hi) / 2;
  lo = mid - span / 2;
  hi = mid + span / 2;
  const step = w / (HISTORY - 1);
  const x0 = w - (history.length - 1) * step;
  ctx.strokeStyle = "rgba(127, 208, 141, 0.95)";
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  history.forEach((v, i) => {
    const x = x0 + i * step;
    const y = h - 2 - ((v - lo) / (hi - lo)) * (h - 4);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

/** What each cause of burning is called on the HUD, indexed by `BURN`. */
const BURN_NAMES = ["body", "fragments", "warm vent", "swimming", "scalding vent"];

/**
 * How long the player's cell could live on full stores at its present burn, and what the burn goes on:
 * the biggest share first, and only those worth naming.
 * @param {CellStage} stage
 * @param {number} slot
 */
function burnText(stage, slot) {
  const burn = stage.playerBurn();
  if (!burn || burn.total <= 0) return "";
  const lasts = stage.agents.reproduceAt[slot] / burn.total;
  const parts = Array.from(burn.parts, (v, k) => /** @type {[string, number]} */ ([BURN_NAMES[k], v / burn.total]))
    .filter(([, share]) => share >= 0.03)
    .sort((a, b) => b[1] - a[1])
    .map(([name, share]) => `${name} ${Math.round(share * 100)}%`);
  return `Full stores last ${Math.round(lasts)} s at this pace: ${parts.join(", ")}${sunText(stage, slot, burn.total)}`;
}

/**
 * What the light where the player's cell is does for it, when it does anything: what its chloroplasts
 * earn, against what it burns, or that the bright water burns it.
 * @param {CellStage} stage
 * @param {number} slot
 * @param {number} total what the cell burns per second
 */
function sunText(stage, slot, total) {
  const [light, gain, burn] = stage.sunlight(slot);
  const shown = Math.round(light * 100);
  if (burn > gain && burn > 0.03 * total) return `. Bright sun (${shown}%) burns you: carotenoids shield`;
  if (gain > 0) return `. Sunlight ${shown}%: your chloroplasts earn ${Math.round((gain / total) * 100)}% of that`;
  return "";
}

