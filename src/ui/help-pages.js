// @ts-check
// The help pages, as data: how to play the Cell stage, what the marks around your cell mean, how cells
// feed, and how a lineage becomes multicellular. Numbers come from the simulation's own constants, so the
// pages never drift from the rules. The gene glossary is built live from your cell's genome.

import { CREATURE_DIFF, CREATURE_HOLD, SIZE_TIERS } from "../core/stages/cell.js";
import { BODY_TIER, TISSUE_TIER } from "../core/stages/growth.js";
import { SINGLE_CELL_RADIUS, TISSUE_ADHESION, TISSUE_DIFF } from "../core/tissue.js";
import { PLACE_LIST } from "./places.js";

/**
 * @typedef {object} HelpPage
 * @property {string} key
 * @property {string} title
 * @property {string} html the page's body; empty for a page built live (the genes)
 */

/** @type {readonly HelpPage[]} */
export const HELP_PAGES = Object.freeze([
  {
    key: "controls",
    title: "Controls",
    html: `
      <dl class="help-keys">
        <dt>Mouse held, or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Swim. The further the pointer from your cell, the harder it swims. Let go and it drifts.</dd>
        <dt><kbd>Shift</kbd></dt><dd>Sprint: faster, and much hungrier.</dd>
        <dt>Scroll</dt><dd>Zoom. How far you can zoom out depends on how far your cell senses.</dd>
        <dt><kbd>L</kbd></dt><dd>Call a mate. A relative answers from some way off: swim to it and stay together a moment, and the Cell editor opens.</dd>
        <dt><kbd>Q</kbd> <kbd>F</kbd> <kbd>C</kbd></dt><dd>Sting, toxin and jet, once your line has evolved them.</dd>
        <dt><kbd>V</kbd> <kbd>E</kbd></dt><dd>Lunge and seize, once your body has muscle and tentacles.</dd>
        <dt><kbd>G</kbd></dt><dd>Population genes: what selection is favouring across the pool.</dd>
        <dt><kbd>Space</kbd>, <kbd>+</kbd> <kbd>-</kbd></dt><dd>Pause, and change the speed of time.</dd>
        <dt><kbd>P</kbd></dt><dd>Autopilot: your cell fends for itself.</dd>
        <dt><kbd>M</kbd></dt><dd>Sound on or off.</dd>
        <dt><kbd>K</kbd> twice</dt><dd>Start over: abandon this cell and come back as the relative whose line has done best, else as a spore.</dd>
        <dt><kbd>Esc</kbd></dt><dd>This menu: save, load, help.</dd>
      </dl>`,
  },
  {
    key: "rings",
    title: "Marks around your cell",
    html: `
      <ul class="help-list">
        <li><b>Red ring:</b> your cell is being hurt.</li>
        <li><b>Dashed blue ring:</b> how far your darts reach, if you have them (faint while reloading).</li>
        <li><b>Chevrons:</b> the best food you can sense and eat. Green is algae, red is meat, gold a gene fragment (or a hunter's remains, while you have no jaw), teal a rock's biofilm to graze.</li>
        <li><b>Closed ring round another cell:</b> prey small enough to swallow whole. <b>Corner ticks:</b> prey you can only bite.</li>
        <li><b>Arrow at the edge of the view:</b> a hunter that would take you on, out of sight.</li>
        <li><b>Violet dots inside a cell:</b> toxin, nothing else.</li>
      </ul>`,
  },
  {
    key: "feeding",
    title: "Food and feeding",
    html: `
      <h4>Your mouth and diet</h4>
      <p>The diet gene runs from grazer to hunter, and your mouth shows it.</p>
      <p>A filter mouth is a lipped ring with tendrils that sweep food in; a hunter's jaw has two mandibles that gape and snap.</p>
      <p>From about the middle of the range a cell can bite other cells; past it, it digests meat well and plants badly.</p>
      <p>A line is a herbivore, an omnivore or a carnivore. The panel shows which yours is, the parts that serve it, and where to look for the next one. To change, call a mate and choose another way over the mouths in the Cell editor, when your line has a mouth for it on offer.</p>
      <p>To get a jaw, eat what is left of a hunter, or kill one: you then carry the gene of its jaw. Call a mate and drag the jaw on. You can take it in part and stay an omnivore, or whole and become a carnivore.</p>
      <p>Head size widens the mouth, which decides what fits in it.</p>
      <h4>Algae and meat</h4>
      <p>Algae grow fastest in warm, rich and sunlit water.</p>
      <p>A piece too big for your mouth is ringed and solid: grow first, or eat it a mouthful at a time if it is soft.</p>
      <p>Dead cells leave meat, which slowly rots away. Some pieces carry one of the dead cell's genes.</p>
      <h4>Guarded food</h4>
      <p>Each place grows a rich food of its own that takes one part to eat: a stylet for shelled algae on the reef, a toxin gland for poison algae in the weed, pseudopods for the sticky clumps of debris in slack water, and a thick wall to stand the vents where bacteria grow.</p>
      <p>Go where a part lives to find it: kill or scavenge a cell that carries it, and its gene may come to you.</p>
      <h4>Straining the water</h4>
      <p>Grazers strain nutrients from the water as they go, more with cilia and in the rich blooms of the pool.</p>
      <h4>Grazing rocks</h4>
      <p>Rocks grow a green film of biofilm. Touch a rock and stay slow to graze it: pseudopods graze faster.</p>
      <p>The film runs out as you graze, thinning to bare stone, and grows back over a few minutes, so a grazer has to move along.</p>
      <h4>Light and photosynthesis</h4>
      <p>Sunlit water looks paler, with caustics shimmering on the floor; rocks cast shade.</p>
      <p>Chlorophyll (a Feeding gene) earns energy from light, best in medium-bright open water and for big, slow cells.</p>
      <p>It is a top-up, not a diet: it costs upkeep and makes you slower.</p>
      <p>The brightest water burns cells, and chlorophyll ones more; carotenoids (a Defence gene) shield them.</p>
      <h4>Vents</h4>
      <p>Warm water near a vent speeds metabolism (algae bloom there, but you burn faster), and its core scalds.</p>`,
  },
  {
    key: "places",
    title: "Places in the pool",
    html: `
      <p>The pool is a map of places, each with its own light, food and water. The status panel names the one you are in.</p>
      ${PLACE_LIST.map(
        (p) => `
      <h4>${p.name}</h4>
      <ul class="help-list">${p.effects.map((e) => `<li>${e}</li>`).join("")}</ul>
      <p><i>${p.tip}</i></p>`,
      ).join("")}`,
  },
  {
    key: "multicell",
    title: "Becoming multicellular",
    html: `
      <h4>One body, growing</h4>
      <p>Your line climbs as one body. Your cell divides by itself whenever its stores are full; you carry on as the daughter and her sister swims off.</p>
      <p>Eating fills the growth bar. When it is full your line grows a size tier, there in the pool. If you die, half of what is in the bar is lost.</p>
      <h4>New parts: call a mate</h4>
      <p>Growing does not change your parts. For that, press <kbd>L</kbd> to call a mate. A relative answers and a rose arrow points to it; touch it for a moment, the two of you trade genes, and the Cell editor opens. What it offers is what your line's daughters, your mate and the gene fragments you carry have that you have not.</p>
      <h4>Past what one cell can be</h4>
      <p>A single cell cannot feed its own middle past a radius of ${SINGLE_CELL_RADIUS}: food and oxygen have to cross its skin. So at ${SIZE_TIERS[TISSUE_TIER - 1].name} your cell can grow no bigger alone.</p>
      <p>To grow on, it needs two parts, offered in the Cell editor when mutation or a mate brings them:</p>
      <ul class="help-list">
        <li><b>Stickiness ${TISSUE_ADHESION.toFixed(2)} or more</b>, so its cells hold together.</li>
        <li><b>Specialisation ${TISSUE_DIFF.toFixed(2)} or more</b>, so its cells share the work of one body.</li>
      </ul>
      <p>The HUD shows both: "Stickiness 0.36, tissue from 0.40" means your gene is 0.36 and tissue needs 0.40.</p>
      <p>With both, your next growth turns your cell into a body of many cells (the ${SIZE_TIERS[TISSUE_TIER].name} tier), and life changes:</p>
      <ul class="help-list">
        <li><b>It does not split.</b> A cell divides in two and is gone in its daughters; a body bears small young and lives on.</li>
        <li><b>It is not swallowed at a bite.</b> Hunters tear cells from it. The HUD counts what is left, and below a quarter the body dies.</li>
        <li><b>It heals</b> out of its stores, so eat after a fight.</li>
        <li><b>It is limber,</b> bending through its turns, and slower to turn than a cell. Packs of big cells that would leave a cell your size alone come to tear at you.</li>
      </ul>
      <h4>Organs</h4>
      <p>A body of many cells can grow organs, which no lone cell can: muscle to swim and lunge with, tentacles to seize, a gut to get more out of big meals, and a small brain to sense further. Each takes a share of the body's upkeep.</p>
      <h4>The Creature stage</h4>
      <p>A ${SIZE_TIERS[BODY_TIER].name} with specialisation ${CREATURE_DIFF.toFixed(2)}, its cells now organs, held for ${CREATURE_HOLD} seconds, is ready to become a creature.</p>
      <p>Every other line in the pool follows the same rules: the big many-celled bodies you meet grew as tissue too.</p>`,
  },
  {
    key: "abilities",
    title: "Abilities",
    html: `
      <ul class="help-list">
        <li><b>Sprint</b> (<kbd>Shift</kbd>): every cell can, at a steep cost in energy.</li>
        <li><b>Sting</b> (<kbd>Q</kbd>): darts (extrusomes) that paralyse the nearest cell in reach for a few seconds.</li>
        <li><b>Toxin</b> (<kbd>F</kbd>): a cloud that drains every cell in it but your own kind.</li>
        <li><b>Jet</b> (<kbd>C</kbd>): a sudden leap, for escapes.</li>
        <li><b>Lunge</b> (<kbd>V</kbd>): a body with muscle throws itself forward and bites harder for a moment.</li>
        <li><b>Seize</b> (<kbd>E</kbd>): a body with tentacles takes hold of smaller prey, draws it to its mouth and holds it off its spikes. A jet tears free.</li>
      </ul>
      <p>Abilities arrive when a daughter gains the part (darts, toxin, a jet) or from gene fragments, and each costs upkeep.</p>`,
  },
  {
    key: "evolving",
    title: "Dividing and evolving",
    html: `
      <h4>Food is for growing</h4>
      <p>Eating fills your stores. Full stores grow your cell to its adult size and pay for dividing, so feeding well means evolving faster.</p>
      <p>Your cell does not starve to death: with empty stores it shrinks and slows until it eats. What kills it is being eaten.</p>
      <h4>Parts</h4>
      <p>Your cell is a handful of parts, each with a level: its mouth, size, flagella, cilia, pseudopods, jet, spines, darts, toxin, eyes, stylet, wall, chloroplasts, sun shield and sticky coat. Each part does something in play, and each costs upkeep.</p>
      <p>Your genes underneath drift a little at every division, but a part keeps its level until a daughter changes it.</p>
      <h4>What your line offers</h4>
      <p>Your cell divides by itself, and you carry on as a daughter whose parts are as yours.</p>
      <p>Each division throws up a brood of daughters. When one changes a part (grows one, loses one, steps it up or down), that change is kept as an offer for the Cell editor, as are the gene fragments your cell carries.</p>
      <p>Every offer is one that mutation produced: you choose among real variation, never design. A step down is shown as a step down; take only the steps you want.</p>
      <h4>Laying out your cell</h4>
      <p>Where your cell's parts sit is yours, as in Spore: in the editor, drag any part round the cell, or off it; pull a chosen part's knob to turn it and make it bigger or smaller (or use the wheel); pull the body's spine to lengthen or bend it, and swell it with the wheel; and paint it. Try it swims it round the dish before you leave. You can call a mate just for this, with nothing new to put on.</p>
      <p>Each place has its trade-offs: flagella at the tail push hardest, at the nose they turn sharper and crowd the mouth, all on one side they waste thrust; eyes forward see further, spread round the body see wider; spines over the nose crowd the mouth; a long body is faster but turns slower. Colour costs nothing.</p>`,
  },
  { key: "genes", title: "Genes", html: "" },
]);
