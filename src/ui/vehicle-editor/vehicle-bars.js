// @ts-check
// The bars of a vehicle: the same eight for all, but for the second and the fourth,
// which say what matters where it goes: bad going on land and at sea, climbing in the air, and how far down it can go.

/** @typedef {import("../build-editor/stat-bars.js").Bar} Bar */
/** @typedef {import("../../core/vehicle/vehicle-parts.js").Realm} Realm */

const whole = (/** @type {number} */ v) => String(Math.round(v));
const share = (/** @type {number} */ v) => `${Math.round(100 * v)}%`;
const km = (/** @type {number} */ v) => (v === Infinity ? "no fuel" : `${v < 9.95 ? v.toFixed(1) : Math.round(v)} km`);

/** Hours of breath, in words. @param {number} h */
export const airWords = (h) => (!h ? "none" : h < 9.95 ? `${h.toFixed(1)} h` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);

/** @param {{ slim: string, fast: number, ground: string, grit: string, hint: string, speed: string, fourth?: Bar }} o @returns {readonly Bar[]} */
const bars = ({ slim, fast, ground, grit, hint, speed, fourth }) =>
  Object.freeze([
    { key: "speed", label: "Speed", most: fast, show: (v) => `${v < 9.95 ? v.toFixed(1) : Math.round(v)} m/s`, hint: `${speed} ${ground}, against weight. ${slim}` },
    { key: "grit", label: grit, most: 1, show: share, hint },
    { key: "turn", label: "Turning", most: 2, show: (v) => v.toFixed(1), hint: "How quickly it answers; weight dulls it" },
    fourth ?? { key: "tough", label: "Tough", most: 300, show: whole, hint: "What it can take: its frame, and armour" },
    { key: "harm", label: "Harm", most: 100, show: whole, hint: "Against groups in the open, with somebody at each weapon" },
    { key: "breach", label: "Walls", most: 120, show: whole, hint: "Against walls and buildings" },
    { key: "load", label: "Load", most: 30, show: (v) => (v % 1 && v < 9.95 ? v.toFixed(1) : whole(v)), hint: "Loads of goods its holds carry; a roomy body fits a little more" },
    { key: "range", label: "Range", most: 30, show: km, hint: "How far its fuel takes it; a roomy body stores a little more. The planet is 16 km round" },
  ]);

/** What its body's shape does, in two words; "" for a middling one. @param {import("../../core/vehicle/vehicle.js").BodyShape} b */
export function bodyWords({ roomy, broad }) {
  const words = [roomy > 0.25 ? "roomy" : roomy < -0.25 ? "small" : "", broad > 0.25 ? "broad" : broad < -0.25 ? "slim" : ""].filter(Boolean);
  return words.length ? `${words.join(", ")} body` : "";
}

/** @type {Readonly<Record<Realm, readonly Bar[]>>} */
export const VEHICLE_BARS = Object.freeze({
  land: bars({ slim: "A small, light body is a little faster", fast: 28, ground: "on a road", grit: "Off road", speed: "What its engine puts down through its wheels,", hint: "How much of its speed it keeps where there is no road: tracks and legs most, tyres least" }),
  sea: bars({ slim: "A slim hull is a little faster", fast: 28, ground: "on a calm sea", grit: "In swell", speed: "Oars, wind or a screw,", hint: "How much of its speed it keeps in a rough sea: weight, a keel and outriggers steady it" }),
  deep: bars({ slim: "A slim hull is a little faster", fast: 20, ground: "under water", grit: "Dive", speed: "Flippers, a tail or a screw,", hint: "How quickly it goes down and comes up: ballast, against weight", fourth: { key: "depth", label: "Depth", most: 45, show: (v) => `${Math.round(v)} m`, hint: "How far down its hull bears the water: its frame, ribs and a pressure sphere; a roomy hull bears less. The seas are 40 m at their deepest" } }),
  air: bars({ slim: "A slim body is a little faster", fast: 80, ground: "through the air", grit: "Climb", speed: "What pulls or pushes it", hint: "How much more it lifts than it weighs" }),
});
