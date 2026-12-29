// @ts-check
// What another species says and does when one speaks with it: chosen by what it values, what it remembers and
// how it feels, never by a character out of a list. Lines are plain words; how much of them is understood is
// speech.js's business. `sign` is what anybody can see, whatever is understood. Pure.

import { relationOf, moodOf } from "../people/deeds.js";
import { ofYou, withYou } from "./ties.js";

/** @typedef {import("./empires.js").Empire} Empire */
/** @typedef {import("./manner.js").Manner} Manner */
/** @typedef {import("../people/deeds.js").DeedKey} DeedKey */
/** @typedef {"look" | "nod" | "call" | "display" | "flinch" | "bite" | "eat"} Gesture what it does as it speaks */
/** @typedef {{ line: string, sign: string, gesture: Gesture }} Saying */

/** Ways to greet a stranger, each of which suits some and not others. */
export const GREETINGS = Object.freeze({
  call: { label: "Call out to them", hint: "Loud and open, as animals that live together greet" },
  tall: { label: "Stand tall", hint: "Show your size and hold their eye, as hunters do" },
  still: { label: "Keep still, a way off", hint: "Give them room and let them come to you" },
});
/** @typedef {keyof typeof GREETINGS} Greeting */

/** How well a greeting suits a species, 0..1. @param {Manner} m @param {Greeting} way */
export function suitsThem(m, way) {
  if (way === "call") return m.social * (1 - 0.35 * m.fierce);
  if (way === "tall") return m.fierce * (1 - 0.25 * m.social);
  return (1 - m.social) * (1 - 0.35 * m.fierce) + 0.25 * (1 - m.fierce) * m.watchful;
}

/** The greeting that suits a species best. @param {Manner} m @returns {Greeting} */
export function bestGreeting(m) {
  const ways = /** @type {Greeting[]} */ (Object.keys(GREETINGS));
  return ways.reduce((a, b) => (suitsThem(m, b) > suitsThem(m, a) ? b : a));
}

/** Whether a species lives in company, alone, or neither much. @param {Manner} m */
const herd = (m) => m.social > 0.6;
/** @param {Manner} m */
const loner = (m) => m.social < 0.35;
/** @param {Manner} m */
const hunter = (m) => m.fierce > 0.55;
/** @param {Manner} m */
const browser = (m) => m.fierce < 0.35;

/** One of several ways to say a thing, a different one from visit to visit and from gift to gift. @template T @param {Empire} e @param {readonly T[]} ways @returns {T} */
const turn = (e, ways) => ways[(withYou(e).talk.visits + withYou(e).talk.done.length) % ways.length];

/** The first words, to a stranger out of the dark. How it stands tells which greeting would suit it. @param {Empire} e @returns {Saying} */
export function hailing(e) {
  const way = bestGreeting(e.manner);
  if (suitsThem(e.manner, way) < 0.45) return { line: "You came out of the dark. Who are you?", sign: "It tilts its head and waits.", gesture: "look" };
  if (way === "tall") return { line: "Stop there. Who are you, and what do you hunt?", sign: "It stands square to you and does not look away.", gesture: "display" };
  if (way === "call") return { line: "Look, somebody is there! Who are you? Are there many of you?", sign: "It bobs its head, and others call behind it.", gesture: "call" };
  return { line: "That is near enough. What are you?", sign: "It keeps well back, and makes no sound.", gesture: "look" };
}

/**
 * How a stranger's greeting is taken.
 * @param {Empire} e
 * @param {Greeting} way
 * @param {number} fit 0..1 how well it suits them
 * @returns {Saying}
 */
export function greeted(e, way, fit) {
  const m = e.manner;
  const me = `@${e.name}`;
  if (fit > 0.55) {
    if (way === "tall") return { line: `You stand like a hunter. Good. We are the ${me}, and we take what we can hold.`, sign: "It draws itself up as you do, and then settles.", gesture: "nod" };
    if (way === "call") return { line: `You call as we call! We are the ${me}. Come closer, everybody wants to see you.`, sign: "It calls back at once, and the others join in.", gesture: "call" };
    return { line: `You keep your distance. That is kind. We are the ${me}, and we like it quiet.`, sign: "It breathes out slowly and lowers its head.", gesture: "nod" };
  }
  if (fit < 0.32) {
    if (way === "tall") return { line: `You stand over us like something that bites. We are the ${me}. Are you hungry?`, sign: "It shrinks back a step.", gesture: "flinch" };
    if (way === "call") return { line: hunter(m) ? `So much noise. A hunter is quiet. We are the ${me}.` : `Too loud, and too near. We are the ${me}. Stay where you are.`, sign: "It turns its head away from the noise.", gesture: "flinch" };
    return { line: hunter(m) ? `Why do you stand like prey? We are the ${me}.` : `Why so quiet? Are you ill? Are you alone? We are the ${me}.`, sign: hunter(m) ? "It looks you over as it might look at a meal." : "It looks about for the rest of you.", gesture: "look" };
  }
  return { line: `You are strange to us. We are the ${me}. What do you want here?`, sign: "It looks at you a long while, then dips its head.", gesture: "nod" };
}

/** What a remembered deed sounds like from their side. @type {Readonly<Record<DeedKey, (d: import("../people/deeds.js").Deed, m: Manner) => string>>} */
const RECALLS = Object.freeze({
  met: () => "We remember the day you first came.",
  gift: () => "Your gift was a good one.",
  dealt: () => "You deal fairly.",
  warned: () => "You threatened us. We do not forget a threat.",
  brought: () => "What you brought lives among us now, and we are glad of it.",
  improved: () => "The air is sweeter since you came.",
  spoiled: () => "You changed our sky. Why did you do it?",
  animals: () => "Some of our animals are gone. We saw your light take them.",
  scorched: () => "Everything lay burnt where your ship had passed.",
  close: (_, m) => (herd(m) ? "You live near us now. We hear you at night." : "You settled too near us. We see your lights at night."),
  attacked: () => "You fired on our city.",
  took: () => "You hold a city that was ours.",
  burnt: () => "Our city is ash, and you did it.",
  route: () => "Our ships and yours pass each other every day.",
  pact: () => "You keep your word.",
  helped: () => "You came when we asked. That is worth much.",
  letdown: () => "You said you would bring it. We waited.",
  enemy: () => "Your ships call on those who raid us.",
  ended: () => "You wanted no more of our pact. You said so to our face.",
  broke: () => "You gave us your word, and you broke it.",
  brokeOther: () => "We heard what your word was worth to others.",
  burntOther: (d) => (d.worth > 0 ? "We heard you burnt a city. That was well fought." : "We heard you burnt a city. People lived there."),
});

/** The deed that weighs most with them, or null. @param {Empire} e */
const heaviest = (e) => ofYou(e).deeds.reduce((/** @type {import("../people/deeds.js").Deed | null} */ a, b) => (b.kind !== "met" && Math.abs(b.worth) > Math.abs(a?.worth ?? 0) ? b : a), null);

/** One comes back to them. @param {Empire} e @returns {Saying} */
export function welcomed(e) {
  const mood = moodOf(relationOf(ofYou(e).deeds));
  const deed = heaviest(e);
  const past = deed ? ` ${RECALLS[deed.kind](deed, e.manner)}` : "";
  if (mood === "close") return { line: `${turn(e, ["Our friend is back! Sit down with us.", "There you are. We were talking about you.", "Come in, come in. You need not ask."])}${past}`, sign: "It comes right up to you.", gesture: "call" };
  if (mood === "friendly") return { line: `${turn(e, ["You are welcome here.", "It is good to see your ship.", "You again! Good."])}${past}`, sign: "It dips its head, at ease.", gesture: "nod" };
  if (mood === "neutral") return { line: `${turn(e, ["You came back. Say what you want.", "What brings you here?", "We saw you coming."])}${past}`, sign: "It waits for you to begin.", gesture: "look" };
  return { line: `${turn(e, ["You again.", "What more do you want from us?"])}${past || " We have not forgotten."}`, sign: "It shows its teeth, and does not come nearer.", gesture: "display" };
}

/** A greeting between those who have met. @param {Empire} e @returns {Saying} */
export function greetedAgain(e) {
  const mood = moodOf(relationOf(ofYou(e).deeds));
  if (mood === "hostile" || mood === "cross") return { line: "Keep your greeting. Show us that you mean it.", sign: "It does not answer the greeting.", gesture: "look" };
  if (herd(e.manner)) return { line: turn(e, ["Yes, yes, hello! Everybody is well. Are yours well?", "Hello, hello! Did you sleep well, and eat well?", "Hello! The young ones ask about you every day."]), sign: "It greets you as it would one of its own.", gesture: "call" };
  if (hunter(e.manner)) return { line: turn(e, ["We see you. Speak plainly, we have work to do.", "You look well fed. Good.", "Still alive, then. So are we."]), sign: "It answers your stance with its own.", gesture: "nod" };
  if (loner(e.manner)) return { line: turn(e, ["Good. You remembered to keep back.", "Quietly, please. That is better.", "You may stay a little."]), sign: "It nods, and stays where it is.", gesture: "nod" };
  return { line: turn(e, ["Hello again. You are learning how we do it.", "Hello. The days are long here now.", "Hello. You do that better each time."]), sign: "It dips its head.", gesture: "nod" };
}

/** Who they are, in their own words. @param {Empire} e @param {string} home the world they come from @returns {Saying} */
export function aboutThem(e, home) {
  const m = e.manner;
  const n = e.worlds.length;
  const food = hunter(m) ? "We eat meat, and we catch it ourselves." : browser(m) ? "We eat leaves and roots, and nothing that has a mother." : "We eat what there is.";
  const life = herd(m) ? "We sleep in heaps, and nobody is ever alone." : loner(m) ? "We each keep our own ground, and meet when we must." : "We keep small families.";
  const mind = m.watchful > 0.6 ? " Little happens that we do not see." : m.memory > 0.75 ? " Our old ones remember everything." : "";
  return { line: `We come from @${home}. We live on ${n} ${n === 1 ? "world" : "worlds"} now. ${food} ${life}${mind}`, sign: "It shows you a picture of a world, and then looks at itself.", gesture: "call" };
}

/** What they hold for and against one. @param {Empire} e @returns {Saying} */
export function opinion(e) {
  const m = e.manner;
  const mood = moodOf(relationOf(ofYou(e).deeds));
  const deed = heaviest(e);
  const past = deed ? RECALLS[deed.kind](deed, m) : mood === "neutral" ? "You have done us no good and no harm." : "You came in peace, and we remember it.";
  const wish = loner(m) ? "Do not settle near us." : browser(m) ? "Leave living things alive." : hunter(m) ? "Be strong, or be useful." : "Come and see us more often.";
  const feel = { hostile: "We want you gone.", cross: "We do not trust you.", neutral: "We do not know you yet.", friendly: "We like you.", close: "You are one of us." }[mood];
  return { line: `${feel} ${past} ${wish}`, sign: { hostile: "It bares its teeth.", cross: "It looks at you sideways.", neutral: "It sways its head from side to side.", friendly: "Its eyes are half shut, at ease.", close: "It leans towards you." }[mood], gesture: mood === "hostile" ? "display" : mood === "cross" ? "look" : "nod" };
}

/**
 * How a gift of living things is taken.
 * @param {Empire} e
 * @param {object} how
 * @param {"theirs" | "enough" | "have" | "cold" | "hot" | "airless" | "good" | "some"} how.fare what becomes of it with them
 * @param {import("./biota.js").Role} how.role
 * @param {string} how.name
 * @param {string} how.world where it will live
 * @returns {Saying}
 */
export function given(e, { fare, role, name, world }) {
  const m = e.manner;
  if (fare === "theirs") return { line: browser(m) ? `That is one of ours. Who let you take it? Put it back.` : `That is one of ours. You cannot give us what we have.`, sign: "It knows the creature, and is not pleased.", gesture: "display" };
  if (fare === "enough") return { line: "That is enough for one day. Come again another time.", sign: "It turns its head aside, and will take no more today.", gesture: "nod" };
  if (fare === "have") return { line: `We have @${name} already, and they do well. Thank you all the same.`, sign: "It points: the same creature stands behind it.", gesture: "nod" };
  if (fare === "cold" || fare === "hot" || fare === "airless") {
    const why = fare === "cold" ? "It will freeze with us." : fare === "hot" ? "Our worlds are too hot for it." : "There is no air for it on our worlds.";
    return { line: `You mean well. ${why} We will keep it warm as long as we can.`.replace("keep it warm", fare === "cold" ? "keep it warm" : "care for it"), sign: "It takes the gift with care, and looks worried.", gesture: "look" };
  }
  const place = `@${world}`;
  if (role === "hunter" && browser(m)) return { line: `It has teeth. We will let it go on ${place}, far from our young.`, sign: "It takes the gift at arm's length.", gesture: "flinch" };
  if (role !== "plant" && hunter(m)) return { line: turn(e, [`It looks good to eat. We will let some live on ${place} first.`, `Fat and slow. They will have ${place} to run on, for a while.`]), sign: "It licks its lips, and takes the gift.", gesture: "bite" };
  if (role === "plant" && browser(m)) return { line: turn(e, [`Leaves we have never tasted! They will grow on ${place}. Thank you.`, `It smells of your world. We will plant it on ${place}.`]), sign: "It bends down and smells the leaves.", gesture: "eat" };
  return { line: fare === "good" ? `We had nothing like it on ${place}. It will do well there. Thank you.` : turn(e, [`It can live on ${place}. Thank you.`, `This is kind of you. It will have a home on ${place}.`, `We will look after it on ${place}.`]), sign: "It takes the gift, and dips its head.", gesture: "nod" };
}

/**
 * They come to the table: what they lack most, if anything.
 * @param {Empire} e
 * @param {import("./goods.js").GoodKey | "ship" | null} lack
 * @returns {Saying}
 */
export function atTable(e, lack) {
  const want = lack === "antimatter" ? "We have too little antimatter, and far to go." : lack === "heavy" ? "We have too little heavy metal, and thin walls." : lack === "ship" ? "Our yards are slow, and there are worlds waiting." : "We lack nothing. Show us something living that we have never seen.";
  const start = hunter(e.manner) ? "Put it where we can see it." : herd(e.manner) ? "Good, let us swap! Everybody look." : "Show us what you have.";
  return { line: `${start} ${want}`, sign: "It clears a place between you.", gesture: "nod" };
}

/**
 * What they make of what lies on the table.
 * @param {Empire} e
 * @param {"sour" | "gift" | "nothing" | "insult" | "short" | "near" | "fair" | "more"} how
 * @param {string} [name] of what sours it
 * @returns {Saying}
 */
export function weighed(e, how, name = "") {
  const m = e.manner;
  if (how === "sour") return { line: `@${name} is one of ours. You took it while we were not looking. Take it off the table.`, sign: "It knows the creature, and pushes it back at you.", gesture: "display" };
  if (how === "gift") return { line: "You ask for nothing? Then it is a gift, and we will remember it.", sign: "It looks from the table to you.", gesture: "look" };
  if (how === "nothing") return { line: hunter(m) ? "And what do we get? Nobody hunts for nothing." : "And what do we get for it?", sign: "It looks at your empty side of the table.", gesture: "look" };
  if (how === "insult") return { line: hunter(m) ? "Do you take us for prey?" : herd(m) ? "You are joking. That is a joke, yes?" : "No. That is not worth talking about.", sign: "It leans back.", gesture: "flinch" };
  if (how === "short") return { line: "That is not enough. Put more down, or ask for less.", sign: "It pushes the table a little your way.", gesture: "look" };
  if (how === "near") return { line: "Nearly. A little more, and it is done.", sign: "It leans forward.", gesture: "look" };
  if (how === "fair") return { line: "That is fair. We would take it.", sign: "It dips its head at the table.", gesture: "nod" };
  return { line: "That is more than fair. Are you sure?", sign: "Its eyes go wide.", gesture: "nod" };
}

/** A deal is struck. @param {Empire} e @param {boolean} gift nothing was asked @returns {Saying} */
export function struck(e, gift) {
  if (gift) return { line: "Thank you. We did not ask for it, and we will not forget it.", sign: "It holds what you gave close.", gesture: "nod" };
  if (hunter(e.manner)) return { line: turn(e, ["Done. A straight deal, straight teeth.", "Done. You trade like one who is not afraid."]), sign: "It strikes the ground once.", gesture: "display" };
  if (herd(e.manner)) return { line: turn(e, ["Done, done! Everybody has something now.", "Done! Come and swap again, we like it."]), sign: "Others come running to see what they got.", gesture: "call" };
  return { line: turn(e, ["Done. We are both better off.", "Done. That was well weighed."]), sign: "It takes its side of the table, and dips its head.", gesture: "nod" };
}

/** How a threat is taken. @param {Empire} e @param {boolean} cowed @returns {Saying} */
export function warnedOff(e, cowed) {
  const m = e.manner;
  if (cowed) return hunter(m)
    ? { line: "You have teeth. Good. We will hunt somewhere else.", sign: "It gives ground, with something like respect.", gesture: "nod" }
    : { line: "Please do not shout. We will build nothing near you.", sign: "It backs away and keeps its eyes on you.", gesture: "flinch" };
  return hunter(m)
    ? { line: "You threaten us, with that little ship?", sign: "It rises to its full height.", gesture: "display" }
    : { line: "Do not shout at us. We have guns too.", sign: "It stands its ground.", gesture: "display" };
}

/** Parting. @param {Empire} e @returns {Saying} */
export function farewell(e) {
  const mood = moodOf(relationOf(ofYou(e).deeds));
  if (mood === "hostile" || mood === "cross") return { line: "Go.", sign: "It has already turned away.", gesture: "look" };
  if (herd(e.manner)) return { line: turn(e, ["Come back soon, and bring the others!", "Go well, go well! We will wait for you."]), sign: "They call after you.", gesture: "call" };
  if (loner(e.manner)) return { line: "Go well. Not too soon.", sign: "It watches until you are gone.", gesture: "nod" };
  return { line: "Go well.", sign: "It dips its head.", gesture: "nod" };
}
