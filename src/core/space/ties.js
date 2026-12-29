// @ts-check
// What is between two peoples. Every pair has one record, the player's lineage being number 0 and under the same
// rules as anybody (pillar 6): what both share (how well they understand each other, a war, pacts, freighters)
// and how each of the two holds the other. The record is kept by the higher number, so all that is between the
// player and an empire lies on the empire. In a record `ours` and `mine` are the lower number's, `theirs` the
// higher's; with the player that reads as the player would say it. Pure plain data.

/** @typedef {import("./empires.js").Empire} Empire */

/**
 * Anybody who can deal with others: an empire, or the player's lineage (`SpaceStage.you`).
 * @typedef {object} Party
 * @property {number} id
 * @property {string} name
 * @property {import("./manner.js").Manner} manner
 * @property {import("./goods.js").Store} store
 * @property {{ star: number, world: number }[]} worlds
 */

/**
 * How one of the two holds the other.
 * @typedef {object} View
 * @property {import("../people/deeds.js").Deed[]} deeds what it remembers of the other; the relation is their sum
 * @property {number} shy space time until which it settles nowhere near the other, having been warned off
 * @property {number} weary how much it has had of the war, 1 a fill of it (pacts.js)
 * @property {number} sues space time from which it may ask for peace again
 * @property {number} wary space time until which it promises nothing new, a pact having ended
 * @property {number} faithless space time at which it broke its word to the other, or 0
 * @property {number} raid seconds until it raids, at war
 * @property {string} front the world of the other's it is fighting over, as "star:world", or ""
 */

/**
 * @typedef {object} Tie
 * @property {boolean} met whether they have greeted each other
 * @property {number} known 0..1 how well the two understand each other
 * @property {{ at: number, visits: number, done: string[] }} talk when the player last spoke with them, how often, and what has been said on this visit
 * @property {number} beat seconds until the two next have to do with each other; the player comes when it likes
 * @property {boolean} war
 * @property {import("./pacts.js").Pact[]} pacts what they have promised each other
 * @property {import("./pacts.js").Route | null} route the freighters between the two
 * @property {import("./asks.js").Ask | null} ask what the higher number has asked of the player, until it is answered or over
 * @property {number} asks space time from which they may call the player about it again
 * @property {boolean} introduced whether somebody has spoken for the one to the other, so that they deal over a longer way
 * @property {View} ours how the lower number holds the higher; the player's is its own affair, and stays empty
 * @property {View} theirs how the higher number holds the lower
 */

/** @returns {View} */
const stranger = () => ({ deeds: [], shy: 0, weary: 0, sues: 0, wary: 0, faithless: 0, raid: 0, front: "" });

/** Two who have never heard of each other. @returns {Tie} */
export const newTie = () => ({ met: false, known: 0, talk: { at: -1e9, visits: 0, done: [] }, beat: 0, war: false, pacts: [], route: null, ask: null, asks: 0, introduced: false, ours: stranger(), theirs: stranger() });

/** What is between two. @param {{ id: number }} a @param {{ id: number }} b @returns {Tie} */
export const tieOf = (a, b) => (a.id > b.id ? /** @type {Empire} */ (a).ties[b.id] : /** @type {Empire} */ (b).ties[a.id]);

/** How one holds another. @param {{ id: number }} who @param {{ id: number }} whom */
export const viewOf = (who, whom) => tieOf(who, whom)[who.id > whom.id ? "theirs" : "ours"];

/** What is between an empire and the player. @param {Empire} e */
export const withYou = (e) => e.ties[0];
/** How an empire holds the player. @param {Empire} e */
export const ofYou = (e) => e.ties[0].theirs;

/** A people by name, at the head of a sentence or within one. @param {{ id: number, name: string }} p @param {boolean} [first] */
export const called = (p, first = false) => (p.id === 0 ? (first ? "You" : "you") : `${first ? "The" : "the"} ${p.name}`);

/**
 * What somebody did, in words that fit whoever did it: {S} and {s} stand for them at the head of a sentence and
 * within one, {p} for what is theirs, {o} for the two together. "You burnt Teshoa", "The Vesh burnt Teshoa".
 * @param {{ id: number, name: string }} who
 * @param {string} text
 */
export const worded = (who, text) => text.replace(/\{([Sspo])\}/g, (_, k) => (k === "S" ? called(who, true) : k === "s" ? called(who) : k === "p" ? (who.id ? "their" : "your") : who.id ? "them" : "you"));
