// @ts-check
// What another species says when it is asked for its word, gives it, or has had enough of a war. As in
// contact-lines.js a line follows from what it values and how it feels, and `sign` is what anybody can see. Pure.

/** @typedef {import("./empires.js").Empire} Empire */
/** @typedef {import("./manner.js").Manner} Manner */
/** @typedef {import("./contact-lines.js").Saying} Saying */
/** @typedef {import("./pacts.js").PactKind} PactKind */

/** @param {Manner} m */
const herd = (m) => m.social > 0.6;
/** @param {Manner} m */
const loner = (m) => m.social < 0.35;
/** @param {Manner} m */
const hunter = (m) => m.fierce > 0.55;

/** In a war, somebody has come to speak. @param {Empire} e @param {boolean} willing whether they have had enough @returns {Saying} */
export function parley(e, willing) {
  const m = e.manner;
  if (willing) return hunter(m)
    ? { line: "You fight well. We are tired, and so are you. Say what you came to say.", sign: "It has come without its guard, and lies down where you can see it.", gesture: "look" }
    : { line: "Too many are dead. We want to sleep again. Did you come to end it?", sign: "It looks worn, and does not stand up.", gesture: "look" };
  return hunter(m)
    ? { line: "You come here, in a war? You have courage. Be quick.", sign: "It shows its teeth, but it does not strike.", gesture: "display" }
    : { line: "Why should we talk with you? You hurt us.", sign: "It keeps its distance, and its guards stay close.", gesture: "display" };
}

/** One has shown them empty hands in a war. @param {Empire} e @returns {Saying} */
export function calmed(e) {
  return hunter(e.manner)
    ? { line: "No guns today. Good. We see you.", sign: "It walks round you once, and sits.", gesture: "look" }
    : { line: "You did not come to fight. Then stay a little, and speak.", sign: "Its guards step back.", gesture: "nod" };
}

/** They agree to a pact, or to a route. @param {Empire} e @param {PactKind | "route"} kind @returns {Saying} */
export function agreed(e, kind) {
  const m = e.manner;
  if (kind === "peace") return hunter(m)
    ? { line: "Then it is over. We will hunt somewhere else.", sign: "It lowers its head, and shows you its neck.", gesture: "nod" }
    : { line: "It is over. Tell your people. We will tell ours, and everybody can go home.", sign: "A sound goes up behind it, on and on.", gesture: "call" };
  if (kind === "borders") return loner(m)
    ? { line: "Yes. Your side, and our side. That is all we ever wanted.", sign: "It breathes out, and its shoulders sink.", gesture: "nod" }
    : { line: "We will keep to our stars, and you will keep to yours.", sign: "It draws a line on the ground between you.", gesture: "nod" };
  if (kind === "harbours") return herd(m)
    ? { line: "Come whenever you like! There is always room, and something to eat.", sign: "It calls the others to come and look.", gesture: "call" }
    : { line: "Our harbours are open to you. Bring your hurt ships, and we will bring ours.", sign: "It shows you the way in.", gesture: "nod" };
  return herd(m)
    ? { line: "Ships back and forth, all the time! We will know each other's names soon.", sign: "They are already arguing over who may fly.", gesture: "call" }
    : { line: "One load each way. Be on time, and we will be too.", sign: "It marks the days on the ground.", gesture: "nod" };
}

/** They will not, or not for nothing. @param {Empire} e @param {PactKind | "route"} kind @param {boolean} never whether no price would move them now @returns {Saying} */
export function declined(e, kind, never) {
  const m = e.manner;
  if (kind === "peace") return hunter(m)
    ? { line: "Not yet. You owe us blood, or something as good. Put it on the table.", sign: "It taps the ground before it.", gesture: "display" }
    : { line: "After what you did? Words are not enough. Bring something that mends it.", sign: "It turns its back, and then looks round.", gesture: "look" };
  if (never) return { line: "We do not know you well enough to give you our word.", sign: "It shakes itself, as if it were wet.", gesture: "look" };
  if (kind === "borders" && herd(m)) return { line: "A line between friends? Why? Give us something for it, then.", sign: "It looks puzzled.", gesture: "look" };
  if (kind === "harbours" && loner(m)) return { line: "Your ships, in our harbours? Every day? That would have to be worth it.", sign: "It takes a step back.", gesture: "flinch" };
  if (kind === "route") return { line: "We would give more than we got. Make it worth our while.", sign: "It weighs one paw against the other.", gesture: "look" };
  return { line: "Perhaps, one day. Or for something good, today.", sign: "It leaves the question lying there.", gesture: "look" };
}

/** One gives them notice, or takes it back. @param {Empire} e @param {boolean} back @returns {Saying} */
export function noticed(e, back) {
  if (back) return { line: "You have thought again. Good. We say no more about it.", sign: "Its ears come up.", gesture: "nod" };
  return hunter(e.manner)
    ? { line: "You say it to our face. That is honest, at least.", sign: "It holds your eye a long while.", gesture: "look" }
    : { line: "Did we do something wrong? Then so be it. You have told us in good time.", sign: "It lowers its head.", gesture: "flinch" };
}

/** The freighters are called home. @param {Empire} e @returns {Saying} */
export const routeEnds = (e) => (herd(e.manner)
  ? { line: "No more ships? The young ones will ask where they are.", sign: "It looks up at the sky.", gesture: "look" }
  : { line: "Then we fetch our ship home.", sign: "It nods, and strikes something out.", gesture: "nod" });

/** What a peace is worth to them, as they come to the table in a war. @param {Empire} e @param {number} worth of peace to them @returns {Saying} */
export function terms(e, worth) {
  if (worth >= 0) return { line: "We want it to end. We would even give something for it.", sign: "It looks at the empty table, and at you.", gesture: "look" };
  return hunter(e.manner)
    ? { line: "What is peace worth to you? Show us.", sign: "It leans over the table.", gesture: "display" }
    : { line: "Peace has to mend something. What did you bring?", sign: "It keeps its hands to itself.", gesture: "look" };
}

/** In a war nothing else is dealt in. @param {Empire} e @returns {Saying} */
export const peaceFirst = (e) => ({ line: hunter(e.manner) ? "We do not trade with prey, or with enemies. First the peace." : "First the peace. Then we can talk about the rest.", sign: "It pushes your things back across the table.", gesture: "look" });

/** Only their word is on the table, and nothing is asked. @param {Empire} e @returns {Saying} */
export const freely = (e) => ({ line: loner(e.manner) ? "We would agree to that, gladly." : "Only that? Then yes.", sign: "It dips its head at the table.", gesture: "nod" });
