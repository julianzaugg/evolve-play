// @ts-check
// The pages for trying one part of the game at a time, as the title screen's Development page lists them.
// Every test page there is has a card in spikes/index.html.

/** @type {readonly { href: string, name: string, about: string }[]} */
export const DEV_LINKS = Object.freeze([
  { href: "./spikes/landfall.html", name: "Leave the water", about: "From the last cell to the first creature, then live as it" },
  { href: "./spikes/creature-play.html", name: "Live as a creature", about: "The Creature stage, from hatching" },
  { href: "./spikes/creature-play.html?try=tools", name: "Hands and sticks", about: "A creature line that has come as far as tools, a step from a tribe" },
  { href: "./spikes/space-play.html", name: "Fly a ship", about: "The Space stage, with ready-made scenes" },
  { href: "./spikes/building-editor.html", name: "Build a house", about: "The building editor, from the first camp to towers" },
  { href: "./spikes/building-editor.html?place=sea", name: "Build under the sea", about: "The same kinds and ages, on the sea floor" },
  { href: "./spikes/ship-editor.html", name: "Build a ship", about: "The ship editor on its own" },
  { href: "./spikes/vehicle-editor.html?kind=land", name: "Build a vehicle", about: "Carts, cars, tanks and walkers" },
  { href: "./spikes/vehicle-editor.html?kind=sea", name: "Build a boat", about: "From rafts and oars to foils and water jets" },
  { href: "./spikes/vehicle-editor.html?kind=deep", name: "Build a submersible", about: "From a cask with flippers to a pressure sphere" },
  { href: "./spikes/vehicle-editor.html?kind=air", name: "Build a flyer", about: "Balloons, airships, planes and rotors" },
  { href: "./spikes/", name: "All test pages", about: "Editors, galleries and labs, one by one" },
]);
