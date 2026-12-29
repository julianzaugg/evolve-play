// @ts-check
// What another species says when it wants something: why, what it would give, and how it takes the answer. As in
// contact-lines.js a line follows from what it values, and `sign` is what anybody can see. Pure.

/** @typedef {import("./empires.js").Empire} Empire */
/** @typedef {import("./asks.js").Ask} Ask */
/** @typedef {import("./contact-lines.js").Saying} Saying */

/** @param {Empire} e */
const herd = (e) => e.manner.social > 0.6;
/** @param {Empire} e */
const hunter = (e) => e.manner.fierce > 0.55;

const NUMBERS = /** @type {const} */ (["no", "one load", "two loads", "three loads"]);
/** @param {string} good */
const plain = (good) => (good === "heavy" ? "heavy metal" : "antimatter");

/** How warm somewhere is, in a word. @param {number} kelvin */
const warmth = (kelvin) => (kelvin < 262 ? "bitter cold" : kelvin < 278 ? "cold" : kelvin < 300 ? "mild" : kelvin < 315 ? "warm" : "very hot");

/** Why they need it. @param {Ask} a @param {string} world @param {string} other */
function why(a, world, other) {
  if (a.what === "good") return `We have no ${plain(a.good)}, and without it the work on @${world} stands still.`;
  if (a.what === "word") return `The @${other} have ${plain(a.good)}, and we have none. They do not know us. Speak for us.`;
  if (a.role === "plant") return `The air on @${world} is good now, and nothing grows there. It is ${warmth(a.kelvin)}. Our plants die of it.`;
  if (a.role === "grazer") return `@${world} is green now, and nothing eats the green. It is ${warmth(a.kelvin)}. Our animals do not last there.`;
  return `The herds on @${world} eat everything bare. They need something with teeth behind them, and it is ${warmth(a.kelvin)} there.`;
}

/** They say what they need. @param {Empire} e @param {Ask} a @param {string} world @param {string} [other] the people they want a word with @returns {Saying} */
export function asking(e, a, world, other = "") {
  const give = a.offer ? `We would give ${NUMBERS[a.offer.loads]} of ${plain(a.offer.good)} for it.` : hunter(e) ? "We have nothing to give for it. We would owe you." : "We can only thank you for it.";
  return { line: `${why(a, world, other)} ${give}`, sign: hunter(e) ? "It does not like to ask, and looks past you." : herd(e) ? "They all look at you at once." : "It shows you a picture of the world, and turns it slowly.", gesture: "look" };
}

/** They lack nothing now. @param {Empire} e @returns {Saying} */
export const needsNothing = (e) => ({ line: hunter(e) ? "Nothing. We take care of ourselves." : herd(e) ? "Nothing at all! Sit down, and eat with us." : "We have what we need. It is kind of you to ask.", sign: "It opens its hands, and they are full.", gesture: "nod" });

/** One has said one would see to it. @param {Empire} e @returns {Saying} */
export const hopes = (e) => ({ line: hunter(e) ? "Good. We will wait for you, and ask nobody else." : "You would do that? Then we will wait for you, and ask nobody else.", sign: "Its ears come up.", gesture: "nod" });

/** One has said no, and it was no promise. @param {Empire} e @returns {Saying} */
export const noMatter = (e) => ({ line: hunter(e) ? "Then we find it ourselves." : "It is no matter. We only asked.", sign: "It shakes itself, and speaks of something else.", gesture: "nod" });

/** One takes a promise back. @param {Empire} e @returns {Saying} */
export const letDown = (e) => ({ line: hunter(e) ? "You said you would. We will know that the next time." : "But you said you would. We told everybody.", sign: "It looks at you a long while.", gesture: "flinch" });

/** One still has it to bring. @param {Empire} e @param {Ask} a @param {string} world @param {string} [other] @returns {Saying} */
export const reminds = (e, a, world, other = "") => ({ line: `Did you bring it? ${why(a, world, other)}`, sign: "It looks behind you, at your ship.", gesture: "look" });

/** It has been brought. @param {Empire} e @param {Ask} a @returns {Saying} */
export function thanks(e, a) {
  const what = a.what === "life" ? "Look at it run!" : a.what === "good" ? "Now the work goes on." : "They have answered us.";
  if (a.what === "life" && a.role === "plant") return { line: herd(e) ? "Look, it is putting down roots already! You came when we asked." : "It will grow. You came when we asked, and that we keep.", sign: "It holds the first leaf up to the light.", gesture: "nod" };
  return { line: herd(e) ? `${what} You came when we asked. Everybody will hear of it!` : hunter(e) ? `${what} You keep your word. There are not many who do.` : `${what} You came when we asked, and that we keep.`, sign: herd(e) ? "They crowd round to touch you." : "It lowers its head to you.", gesture: herd(e) ? "call" : "nod" };
}
