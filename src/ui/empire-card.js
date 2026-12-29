// @ts-check
// What another empire is like and what it holds for and against the player: its colour and name, a face, the
// sum on a scale, and every deed it remembers with what it counts for. Plain DOM; reads the empire only.

import { moodOf, pointsOf, relationOf } from "../core/people/deeds.js";
import { ARMS, wanting } from "../core/space/arms.js";
import { describe } from "../core/space/manner.js";
import { PACTS } from "../core/space/pacts.js";
import { ofYou, withYou } from "../core/space/ties.js";
import { standsWith } from "../core/stages/space-map.js";
import { starName } from "../core/space/galaxy.js";
import { GOODS } from "../core/space/goods.js";

/** @typedef {import("../core/space/empires.js").Empire} Empire */
/** @typedef {import("../core/people/deeds.js").Mood} Mood */

/** Each mood in a word, its colour, and its mouth: how far the corners sit above (-) or below (+) the middle. */
export const MOODS = /** @type {Readonly<Record<Mood, { word: string, colour: string, mouth: number }>>} */ (
  Object.freeze({
    hostile: { word: "Hostile", colour: "#ff7a6b", mouth: 3.2 },
    cross: { word: "Cross", colour: "#f2ae62", mouth: 1.8 },
    neutral: { word: "Neutral", colour: "#e6d36a", mouth: 0 },
    friendly: { word: "Friendly", colour: "#8ecbf0", mouth: -1.8 },
    close: { word: "Close", colour: "#8fe39b", mouth: -3.2 },
  })
);

/** How they stand to the player, in a word. @param {Empire} e */
export const standing = (e) => (withYou(e).war ? "At war" : MOODS[moodOf(relationOf(ofYou(e).deeds))].word);

/** Changes when, and only when, the card would look different. @param {Empire} e @param {import("../core/stages/space.js").SpaceStage} stage */
export function empireKey(e, stage) {
  const { met, war, pacts, route } = withYou(e);
  const { faithless, deeds } = ofYou(e);
  return [e.id, met, war, e.arms.level, !!wanting(e), e.worlds.length, faithless, pacts.map((p) => `${p.kind}${p.ends}`), route ? `${route.sends}${freighters(route)}` : "", deeds.map((d) => `${d.text}*${d.count}=${pointsOf(d)}`), standsWith(stage, e).map((s) => s.text)].join(":");
}

/** @param {number} n */
export const signed = (n) => (n > 0 ? `+${n}` : String(n));

/** How long a pact has been kept, in words. @param {number} seconds */
export const lasted = (seconds) => (seconds < 60 ? "Just agreed" : seconds < 120 ? "Kept for a minute" : `Kept for ${Math.floor(seconds / 60)} minutes`);

/** What the freighters of a route are doing. @param {import("../core/space/pacts.js").Route} r */
export const freighters = (r) => (r.held ? "Raiders have stopped a freighter" : r.sailing ? "Freighters under way" : r.why || "Loading");

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** @param {{ word: string, colour: string, mouth: number }} mood */
export function face({ word, colour, mouth }) {
  const holder = el("span", "empire-face");
  holder.setAttribute("role", "img");
  holder.setAttribute("aria-label", word);
  const mid = 14.6 + mouth * 0.25;
  holder.innerHTML = `<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="9" fill="${colour}"/><circle cx="7" cy="8" r="1.3" fill="#10202c"/><circle cx="13" cy="8" r="1.3" fill="#10202c"/><path d="M6 ${mid + mouth * 0.35}Q10 ${mid - mouth * 0.9} 14 ${mid + mouth * 0.35}" fill="none" stroke="#10202c" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  return holder;
}

/** What has been agreed with them, or nothing. @param {Empire} e @param {import("../core/stages/space.js").SpaceStage} stage */
function agreements(e, stage) {
  const list = el("ul", "empire-pacts");
  for (const p of withYou(e).pacts) list.append(el("li", undefined, PACTS[p.kind].label + (p.ends ? (p.byThem ? ", which they are ending" : ", which you are ending") : "")));
  const r = withYou(e).route;
  if (r) {
    const li = el("li", undefined, `Your ${GOODS[r.sends].label.toLowerCase()} for their ${GOODS[r.brings].label.toLowerCase()}, ${starName(stage.galaxy, r.mine.star)} to ${starName(stage.galaxy, r.theirs.star)}`);
    li.append(el("small", undefined, freighters(r)));
    list.append(li);
  }
  if (ofYou(e).faithless) list.append(el("li", "against", "They broke their word to you"));
  return list.childElementCount ? list : null;
}

/** How their ships are armed, and what keeps them from arming them better. @param {Empire} e */
function armed(e) {
  const p = el("p", "empire-arms", `Ships armed with ${ARMS[e.arms.level].label}`);
  const wants = wanting(e);
  if (wants) p.append(el("small", undefined, `With ${wants.loads} ${GOODS[wants.good].label.toLowerCase()} they would have ${ARMS[e.arms.level + 1].label}`));
  return p;
}

/** @param {Empire} e @param {import("../core/stages/space.js").SpaceStage} stage */
export function empireCard(e, stage) {
  const relation = relationOf(ofYou(e).deeds);
  const mood = MOODS[withYou(e).war ? "hostile" : moodOf(relation)];
  const card = el("section", "empire");
  const head = el("header");
  const dot = el("span", "empire-dot");
  dot.style.background = `hsl(${e.hue} 80% 62%)`;
  head.append(dot, el("h3", undefined, `The ${e.name}`), face(mood));
  card.append(head);
  const state = el("p", "empire-mood", `${standing(e)} · ${signed(relation)}`);
  state.style.color = mood.colour;
  card.append(state);
  const scale = el("div", "empire-scale");
  const mark = el("i");
  mark.style.left = `${(relation + 100) / 2}%`;
  mark.style.background = mood.colour;
  scale.append(mark);
  card.append(scale);
  if (withYou(e).met) card.append(armed(e));
  const agreed = agreements(e, stage);
  if (agreed) card.append(agreed);
  if (ofYou(e).deeds.length) {
    const list = el("ul", "empire-deeds");
    for (const d of [...ofYou(e).deeds].sort((a, b) => Math.abs(b.worth) - Math.abs(a.worth))) {
      const n = pointsOf(d);
      const li = el("li");
      li.append(el("span", undefined, d.count > 1 ? `${d.text} ×${d.count}` : d.text), el("b", n > 0 ? "for" : "against", signed(n)));
      list.append(li);
    }
    card.append(list);
  } else card.append(el("p", "space-hint", "You have done nothing they remember."));
  const others = standsWith(stage, e);
  if (others.length) {
    const list = el("ul", "empire-pacts empire-others");
    for (const o of others) list.append(el("li", o.against ? "against" : undefined, o.text));
    card.append(list);
  }
  const manner = el("ul", "empire-manner");
  for (const line of describe(e.manner)) manner.append(el("li", undefined, line));
  if (manner.childElementCount) card.append(manner);
  return card;
}
