// @ts-check
// Speaking with another species: whoever it is, alive on the left; what it says, as far as one understands
// it, on the right; and below, what one can say or give. The game waits behind it. It sends the stage orders
// (src/core/stages/space-contact.js) and shows what comes back; every rule is there.

import { develop } from "../../core/stages/creature-agents.js";
import { speciesOf } from "../../core/space/biota.js";
import { FULL, PLAIN } from "../../core/space/speech.js";
import { meet, part, prospects, replies, say } from "../../core/stages/space-contact.js";
import { promises, propose, withdraw } from "../../core/stages/space-pacts.js";
import { answerAsk, inquire, requestOf } from "../../core/stages/space-asks.js";
import { ofYou, withYou } from "../../core/space/ties.js";
import { moodOf, relationOf } from "../../core/people/deeds.js";
import { speak, syllables, voiceGesture } from "../../audio/people-speech.js";
import { voiceOf } from "../../audio/creature-voice.js";
import { ContactPortrait } from "../../render/space/contact-portrait.js";
import { TradeTable } from "./trade-table.js";
import { clock } from "../space-side.js";
import { empireCard, face, lasted, MOODS, signed, standing } from "../empire-card.js";

/** @typedef {import("../../core/stages/space.js").SpaceStage} SpaceStage */
/** @typedef {import("../../core/space/empires.js").Empire} Empire */
/** @typedef {import("../../core/stages/space-contact.js").Heard} Heard */

/** Seconds a parting stays up before the screen closes by itself. */
const PARTS_IN = 2.2;
const ROLE_WORDS = /** @type {const} */ ({ plant: "a plant", grazer: "a plant eater", hunter: "a hunter" });

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag @param {string} [cls] @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class ContactScreen {
  /** @param {HTMLElement} root @param {import("../../audio/engine.js").AudioEngine} audio */
  constructor(root, audio) {
    this.root = root;
    this.audio = audio;
    this.isOpen = false;
    root.hidden = true;
    root.classList.add("contact");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    this.canvas = el("canvas", "ct-portrait");
    this.sign = el("p", "ct-sign");
    const left = el("figure", "ct-who");
    left.append(this.canvas, this.sign);
    this.dot = el("span", "empire-dot");
    this.name = el("h2");
    this.name.id = "contact-name";
    root.setAttribute("aria-labelledby", this.name.id);
    this.feeling = el("button", "ct-feeling");
    this.feeling.type = "button";
    this.feeling.title = "Why they feel as they do";
    this.feeling.addEventListener("click", () => this.reasons.toggleAttribute("hidden"));
    this.grasp = el("div", "ct-grasp");
    this.graspFill = el("i");
    const track = el("span", "sh-track");
    // Where they begin to be followed, and where nothing is lost.
    for (const at of [PLAIN, FULL]) {
      const b = el("b");
      b.style.left = `${at * 100}%`;
      track.append(b);
    }
    track.append(this.graspFill);
    this.graspText = el("small");
    this.grasp.append(el("span", "sh-label", "Understanding"), track, this.graspText);
    const head = el("header");
    head.append(this.dot, this.name, this.feeling);
    this.reasons = el("div", "ct-reasons");
    this.reasons.hidden = true;
    this.words = el("p", "ct-words");
    this.words.setAttribute("aria-live", "polite");
    this.change = el("p", "ct-change");
    const right = el("div", "ct-says");
    right.append(head, this.grasp, this.words, this.change, this.reasons);
    this.list = el("div", "ct-replies");
    const top = el("div", "ct-top");
    top.append(left, right);
    this.bench = el("div", "ct-table");
    this.bench.hidden = true;
    this.panel = el("section", "ct-panel panel");
    this.panel.append(top, this.list, this.bench);
    root.append(this.panel);
    /** What was said last. @type {Heard | null} */
    this.shown = null;
    this.table = new TradeTable(this.bench, {
      words: (h) => this.write(h),
      struck: (h, from) => {
        this.note(from);
        this.hearIt(h);
        this.refresh();
      },
      leave: () => this.trade(false, this.agreeing),
    });
    /** @type {ContactPortrait | null} */
    this.portrait = null;
    /** @type {{ stage: SpaceStage, id: number, onClose: () => void } | null} */
    this.session = null;
    this.giving = false;
    this.trading = false;
    this.agreeing = false;
    this.helping = false;
    this.leaving = 0;
    window.addEventListener("keydown", (e) => this.key(e), { capture: true });
  }

  /** @returns {Empire | null} */
  get empire() {
    return this.session?.stage.empireOf(this.session.id) ?? null;
  }

  /** @param {{ stage: SpaceStage, id: number, onClose: () => void }} session @returns {boolean} whether they answer */
  open(session) {
    const { stage, id } = session;
    const first = meet(stage, id);
    const e = stage.empireOf(id);
    if (!first || !e) return false;
    this.session = session;
    this.isOpen = true;
    this.giving = false;
    this.trading = false;
    this.agreeing = false;
    this.helping = false;
    this.leaving = 0;
    this.reasons.hidden = true;
    this.root.hidden = false;
    this.dot.style.background = `hsl(${e.hue} 80% 62%)`;
    this.name.textContent = `The ${e.name}`;
    this.change.textContent = "";
    const planet = stage.planetOf(e.home.star, e.home.world);
    const species = planet && speciesOf(e.home.star, planet).find((s) => s.id === e.species);
    const body = stage.bodyOf(e.home.star, e.home.world);
    if (!species?.genome || !species.anatomy || !body) return false;
    const { physiology: p } = develop(species.anatomy);
    this.voice = voiceOf(species.genome, p.mass, p.diet.meat ** 2);
    this.canvas.setAttribute("aria-label", `One of the ${e.name}`);
    this.portrait ??= new ContactPortrait(this.canvas);
    this.portrait.start();
    this.shown = null;
    this.hearIt(first);
    this.refresh();
    this.list.querySelector("button")?.focus({ preventScroll: true });
    // The first gesture and words again wait for the body to be there.
    const was = this.portrait.wanted;
    void this.portrait.show(species, { body, hue: e.hue, city: `${e.name}-home` }).then(() => {
      if (this.session === session && was !== species.id && this.shown === first) this.perform(first);
    });
    return true;
  }

  close() {
    if (!this.isOpen) return;
    clearTimeout(this.leaving);
    this.isOpen = false;
    this.root.hidden = true;
    this.portrait?.stop();
    const session = this.session;
    this.session = null;
    session?.onClose();
  }

  /** Show what they said, and let them say it. @param {Heard} h */
  hearIt(h) {
    this.write(h);
    this.perform(h);
  }

  /** @param {Heard} h */
  write(h) {
    // The same words again would only flicker.
    if (this.shown && this.shown.sign === h.sign && this.words.childElementCount && JSON.stringify(this.shown.words) === JSON.stringify(h.words)) return;
    this.shown = h;
    this.sign.textContent = h.sign;
    this.words.replaceChildren();
    h.words.forEach((w, k) => {
      const s = el("span");
      if (w.clear) s.append(w.text);
      else {
        const theirs = el("em", "ct-theirs", w.text);
        theirs.title = "A word of theirs you do not know yet";
        s.append(theirs);
      }
      s.append(w.after.trimEnd());
      s.style.animationDelay = `${0.05 + k * 0.05}s`;
      this.words.append(s, " ");
    });
  }

  /** @param {Heard} h */
  perform(h) {
    if (!this.voice) return;
    const line = syllables(h.words, this.voice);
    const after = voiceGesture(this.audio, this.voice, h.gesture);
    this.portrait?.act(h.gesture);
    this.portrait?.say(line, after);
    speak(this.audio, this.voice, line.map((s) => ({ ...s, at: s.at + after })), h.gesture === "display" ? 0.35 : 0);
  }

  /** Bring the title, the reasons and the replies up to date. */
  refresh() {
    const e = this.empire;
    if (!e) return;
    const relation = relationOf(ofYou(e).deeds);
    const mood = MOODS[withYou(e).war ? "hostile" : moodOf(relation)];
    const score = el("span", undefined, `${standing(e)} ${signed(relation)}`);
    score.style.color = mood.colour;
    this.feeling.replaceChildren(score, face(mood));
    this.reasons.replaceChildren(empireCard(e, /** @type {SpaceStage} */ (this.session?.stage)));
    this.graspFill.style.width = `${withYou(e).known * 100}%`;
    this.graspText.textContent = withYou(e).known >= FULL ? "Every word" : withYou(e).known >= PLAIN ? "Most of it" : withYou(e).known > 0.12 ? "A few words" : "Only signs";
    this.list.replaceChildren();
    this.list.classList.toggle("ct-hold", this.giving);
    this.list.hidden = this.trading;
    this.bench.hidden = !this.trading;
    this.panel.classList.toggle("ct-trading", this.trading);
    if (this.trading) return;
    if (this.giving) this.listHold(e);
    else if (this.agreeing) this.listPromises(e);
    else if (this.helping) this.listNeed(e);
    else this.listReplies(e);
    [...this.list.querySelectorAll("button")].forEach((b, k) => b.prepend(el("kbd", undefined, b.dataset.key ?? String(k + 1))));
  }

  /** @param {string} label @param {string} hint @param {() => void} press @param {{ done?: boolean, cls?: string }} [how] */
  reply(label, hint, press, { done = false, cls = "" } = {}) {
    const b = el("button", `ct-reply ${cls}`);
    b.type = "button";
    b.disabled = done;
    b.append(el("span", "ct-label", label), el("small", undefined, hint));
    b.addEventListener("click", press);
    this.list.append(b);
    return b;
  }

  /** @param {Empire} e */
  listReplies(e) {
    const { stage, id } = /** @type {NonNullable<typeof this.session>} */ (this.session);
    for (const r of replies(stage, id)) {
      const empty = r.key === "give" && !stage.ship.cargo.length;
      const press = { give: () => this.offer(), trade: () => this.trade(true, false, withYou(e).war ? "pact:peace" : ""), pacts: () => this.agree(), need: () => this.ask() }[r.key] ?? (() => (r.key.startsWith("pact:") ? this.settle(r.key) : this.answer(r.key)));
      this.reply(r.label, r.done ? "Not again on this visit" : r.why || r.hint, press, { done: r.done || empty || !!r.why });
    }
    this.reply(withYou(e).war ? "Leave" : withYou(e).met ? "Goodbye" : "Back away", withYou(e).war ? "The war goes on" : withYou(e).met ? "Come again another day" : "Leave them be, without a word", () => this.leave(), { cls: "ct-leave" }).dataset.key = "Esc";
  }

  /** What is in the hold, and what they would make of it. @param {Empire} e */
  listHold(e) {
    const { stage } = /** @type {NonNullable<typeof this.session>} */ (this.session);
    const fares = /** @type {const} */ ({ theirs: "They come from there", have: "They have it already", cold: "It would freeze with them", hot: "It would be too hot with them", airless: "It could not breathe with them", good: "They have nothing like it, and it would do well", some: "It could live with them" });
    for (const c of stage.ship.cargo) {
      const { fare } = prospects(stage, e, c.species);
      this.reply(`${c.species.name}, ${ROLE_WORDS[c.species.role]}`, `${Math.min(4, c.count)} of ${c.count}. ${fares[fare]}`, () => this.answer("give", c.species.id), { cls: `ct-${c.species.role}` });
    }
    this.reply("Something else", "Keep what is in the hold", () => this.offer(false), { cls: "ct-leave" }).dataset.key = "Esc";
  }

  /** What they need, and what the player can say to it. @param {Empire} e */
  listNeed(e) {
    const { stage, id } = /** @type {NonNullable<typeof this.session>} */ (this.session);
    const r = requestOf(stage, e);
    if (!r) return;
    const facts = el("dl", "ct-need");
    for (const [what, text] of [["They need", r.needs], ["For", r.where], ["They give", r.gives], [r.promised ? "You promised" : "It can wait", r.promised ? `${clock(r.left)} left` : clock(r.left)], ["Where", r.such]]) if (text) facts.append(el("dt", undefined, what), el("dd", undefined, text));
    this.list.append(facts);
    for (const a of r.answers) {
      this.reply(a.label, a.hint, () => {
        if (this.leaving) return;
        const from = stage.events.length;
        const h = answerAsk(stage, id, a.key);
        if (!h) return;
        this.helping = false;
        this.note(from);
        this.hearIt(h);
        this.refresh();
        this.focusFirst();
      }, { cls: a.key === "give" ? "ct-kept" : "" });
    }
    this.reply("Something else", r.promised ? "Your promise stands" : "Leave it open for now", () => this.ask(false), { cls: "ct-leave" }).dataset.key = "Esc";
  }

  /** Ask what they need, or go back to the rest. */
  ask(on = true) {
    const e = this.empire;
    const session = this.session;
    if (!e || !session || this.leaving) return;
    if (on) this.hearIt(inquire(session.stage, e));
    this.helping = on && !!requestOf(session.stage, e);
    this.change.textContent = "";
    this.refresh();
    this.focusFirst();
  }

  focusFirst() {
    /** @type {HTMLButtonElement | null} */ (this.list.querySelector("button:not(:disabled)"))?.focus({ preventScroll: true });
  }

  /** What is agreed between the two, and what could be. @param {Empire} e */
  listPromises(e) {
    const { stage } = /** @type {NonNullable<typeof this.session>} */ (this.session);
    for (const p of promises(stage, e)) {
      if (p.kept) {
        const route = p.kind === "route";
        const since = withYou(e).pacts.find((o) => o.kind === p.kind)?.since;
        const how = p.ends ? (p.byThem ? `They have given notice: it ends in ${p.ends} s` : `It ends in ${p.ends} s. Say so if you would rather keep it`) : route ? `${p.owes}. Ending it calls the freighters home` : `${p.owes}. ${lasted(stage.time - (since ?? 0))}. Ending it takes a minute's notice`;
        this.reply(p.ends ? (p.byThem ? p.label : `Keep: ${p.label}`) : `End: ${p.label}`, how, () => this.settle(p.key, true), { done: p.byThem, cls: "ct-kept" });
      } else this.reply(p.label, p.why || `${p.owes}. ${p.worth >= 0 ? "They would agree" : "They want something for it"}`, () => (p.worth >= 0 ? this.settle(p.key) : this.trade(true, true, p.key)), { done: p.why !== "" });
    }
    this.reply("Something else", "Leave things as they are", () => this.agree(false), { cls: "ct-leave" }).dataset.key = "Esc";
  }

  /** Go to the list of agreements, or leave it. */
  agree(on = true) {
    this.agreeing = on;
    this.refresh();
    this.focusFirst();
  }

  /** Ask for a promise, or end one. @param {string} key @param {boolean} [ends] */
  settle(key, ends = false) {
    const session = this.session;
    if (!session || this.leaving) return;
    const from = session.stage.events.length;
    const h = (ends ? withdraw : propose)(session.stage, session.id, key);
    if (!h) return;
    this.note(from);
    this.hearIt(h);
    this.refresh();
    this.focusFirst();
  }

  offer(on = true) {
    this.giving = on;
    this.refresh();
    this.list.querySelector("button")?.focus({ preventScroll: true });
  }

  /** Go to the table, or leave it. @param {boolean} [on] @param {boolean} [agreeing] whether it is come to from the agreements, and goes back to them @param {string} [asked] a promise that lies on it from the start */
  trade(on = true, agreeing = false, asked = "") {
    const e = this.empire;
    const stage = this.session?.stage;
    if (!e || !stage || this.leaving) return;
    this.trading = on;
    this.agreeing = agreeing;
    this.change.textContent = "";
    this.refresh();
    if (on) {
      this.table.open(stage, e, asked);
      if (this.shown) this.perform(this.shown);
    } else this.list.querySelector("button")?.focus({ preventScroll: true });
  }

  /** @param {string} key @param {string} [species] */
  answer(key, species) {
    const session = this.session;
    if (!session || this.leaving) return;
    const { stage, id } = session;
    const from = stage.events.length;
    const h = say(stage, id, key, species);
    if (!h) return;
    this.giving = false;
    this.note(from);
    this.hearIt(h);
    this.refresh();
    this.focusFirst();
  }

  /** Say what they make of what was just done: here, and not again when the screen closes. @param {number} from where its news begins */
  note(from) {
    const { stage, id } = /** @type {NonNullable<typeof this.session>} */ (this.session);
    const news = stage.events.splice(from);
    const deeds = news.filter((v) => v.type === "deed" && v.empire === id);
    // What has just been agreed is told here; the rest waits for the dashboard.
    const agreed = news.filter((v) => (v.type === "pact" || v.type === "route-open" || v.type === "route-over" || v.type === "ask-done") && v.empire === id);
    stage.events.push(...news.filter((v) => !deeds.includes(v) && !agreed.includes(v)));
    const war = news.some((v) => v.type === "war" && v.empire === id);
    const says = agreed.map((v) => (v.type === "ask-done" ? (v.gives ? `They give you ${v.gives}` : "They have nothing to give but their thanks") : v.type === "route-over" ? "The freighters go home" : v.type === "route-open" ? "Your freighters set out" : v.kind === "peace" ? "The war is over" : `Agreed: ${v.label.toLowerCase()}`));
    this.change.textContent = war ? "They are at war with you" : [...says, ...deeds.map((v) => `${v.text} (${signed(v.worth)})`)].join(". ");
    this.change.dataset.good = String(!war && deeds.every((v) => v.worth >= 0));
  }

  leave() {
    const session = this.session;
    if (!session) return;
    if (this.leaving || !(this.empire && withYou(this.empire).met) || withYou(this.empire).war) {
      part(session.stage, session.id);
      this.close();
      return;
    }
    const h = part(session.stage, session.id);
    if (h) this.hearIt(h);
    this.change.textContent = "";
    this.list.replaceChildren();
    this.leaving = window.setTimeout(() => this.close(), PARTS_IN * 1000);
  }

  /** @param {KeyboardEvent} e */
  key(e) {
    if (!this.isOpen || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Tab" || e.key === "Enter" || e.key === " ") return;
    e.stopImmediatePropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      if (!this.reasons.hidden) this.reasons.hidden = true;
      else if (this.giving) this.offer(false);
      else if (this.trading) this.trade(false, this.agreeing);
      else if (this.agreeing) this.agree(false);
      else if (this.helping) this.ask(false);
      else if (this.leaving) this.close();
      else this.leave();
      return;
    }
    if (this.trading) return;
    const n = Number(e.key);
    if (n >= 1) /** @type {HTMLButtonElement | undefined} */ (this.list.querySelectorAll("button")[n - 1])?.click();
  }
}
