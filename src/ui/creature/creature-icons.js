// @ts-check
// Icons of the Creature stage's screen: one weight of line and one manner, drawn in a square of 24. Colours come from the text.

/** @type {Readonly<Record<string, string>>} */
const DRAWN = Object.freeze({
  heart: '<path fill="currentColor" d="M12 20.4C5.6 15.8 2.8 12.3 2.8 8.7 2.8 5.9 4.9 4 7.4 4c1.9 0 3.5 1 4.6 2.8C13.1 5 14.7 4 16.6 4c2.5 0 4.6 1.9 4.6 4.7 0 3.6-2.8 7.1-9.2 11.7z"/>',
  leaf: '<path fill="currentColor" d="M20.5 3.5C11 3.5 4.5 7.6 4.5 14.3c0 1.3.3 2.5.8 3.5L3.3 20l1.5 1.3 2-2.2c1.1.7 2.4 1 3.8 1 7 0 9.9-7.2 9.9-16.6z"/><path stroke="var(--cut)" stroke-width="1.5" fill="none" stroke-linecap="round" d="M7 17.5c2.5-4 5.5-6.5 9.5-8.5"/>',
  meat: '<path fill="currentColor" d="M14.5 3C10 3 6.5 6.5 6.5 10.8c0 1.4.4 2.5 1 3.5l-2.7 2.6a2.2 2.2 0 1 0 1 2.2 2.2 2.2 0 1 0 2-1.2l2.3-2.4c1 .5 2.2.8 3.5.8 4.2 0 7.4-3.2 7.4-7.2C21 5.8 18.3 3 14.5 3z"/><circle cx="14.8" cy="8.8" r="2.3" fill="var(--cut)"/>',
  berry: '<g fill="currentColor"><circle cx="8" cy="15.5" r="4.5"/><circle cx="16" cy="15.5" r="4.5"/><circle cx="12" cy="9.8" r="4.2"/></g><path d="M12 6c.3-2 1.7-3.2 4-3.5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  breath: '<g fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M3 9h11a3 3 0 1 0-3-3"/><path d="M3 13.5h15a3 3 0 1 1-3 3"/><path d="M3 18h7"/></g>',
  bite: '<path fill="currentColor" d="M3.5 6c5-2 12-2 17 0l-1.7 5.5-2.3-3-2.2 3.5L12 8.5 9.7 12 7.5 8.5l-2.3 3zM4.5 18c4.5 2 10.5 2 15 0l-1.5-4-2.2 2-1.9-2.5L12 16l-1.9-2.5L8.2 16 6 14z"/>',
  hold: '<path fill="currentColor" d="M8 11V5.5a1.5 1.5 0 0 1 3 0V10h.6V4a1.5 1.5 0 0 1 3 0v6h.6V5.5a1.5 1.5 0 0 1 3 0v8.8c0 4-2.7 6.7-6.4 6.7-3 0-4.8-1.4-6.2-4.2l-2.3-4.6c-.7-1.5 1-2.6 2.2-1.4z"/>',
  call: '<circle cx="7" cy="12" r="3" fill="currentColor"/><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12.5 7.5a7 7 0 0 1 0 9"/><path d="M16.5 4.5a12 12 0 0 1 0 15"/></g>',
  greet: '<g fill="currentColor"><circle cx="8" cy="7.5" r="3.2"/><circle cx="16.5" cy="8.5" r="2.7"/><path d="M2.5 19c0-4 2.2-6.5 5.5-6.5s5.5 2.5 5.5 6.5zM14.8 19h6.7c0-3.5-1.8-6-5-6-.9 0-1.7.2-2.4.6.8 1.4.9 3.2.7 5.4z"/></g>',
  puff: '<path fill="currentColor" d="M12 2.5l2 4.2 4.3-1.9-.8 4.6 4.5 1.3-3.7 2.8 2.6 3.9-4.7.1L15.5 22 12 18.8 8.5 22l-.7-4.5-4.7-.1 2.6-3.9L2 10.7l4.5-1.3-.8-4.6L10 6.7z"/>',
  feed: '<path fill="currentColor" d="M3 13.5h18c0 4.2-3.7 7-9 7s-9-2.8-9-7z"/><path fill="currentColor" d="M12 11.5c-2.5-1.6-3.7-3-3.7-4.7 0-1.4 1-2.3 2.1-2.3.7 0 1.3.3 1.6.9.3-.6.9-.9 1.6-.9 1.1 0 2.1.9 2.1 2.3 0 1.7-1.2 3.1-3.7 4.7z"/>',
  nest: '<path fill="currentColor" d="M2.5 13h19c-.6 4.6-4 7.5-9.5 7.5S3.1 17.6 2.5 13z"/><g fill="currentColor"><ellipse cx="8.3" cy="8.8" rx="2.7" ry="3.4"/><ellipse cx="15.2" cy="8.3" rx="2.9" ry="3.8"/></g>',
  sniff: '<path fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" d="M11.5 3.5c.4 4-3.5 6-4 9.5-.4 2.6 2 3.5 3.5 2.5"/><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 11c1.6-1.5 3.3 1.5 5 0"/><path d="M14 15.5c1.6-1.5 3.3 1.5 5 0"/><path d="M9 20c1.6-1.5 3.3 1.5 5 0"/></g>',
  use: '<path stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M4 20L14.5 9.5"/><path fill="currentColor" d="M12.5 4.5L16 3l5 5-1.5 3.5-3 .5-4-4z"/>',
  court: '<path fill="currentColor" d="M9.5 18.5C4.8 15 2.5 12.2 2.5 9.3 2.5 7 4.2 5.4 6.2 5.4c1.4 0 2.6.8 3.3 2 .7-1.2 1.9-2 3.3-2 2 0 3.7 1.6 3.7 3.9 0 2.9-2.3 5.7-7 9.2z"/><path fill="currentColor" d="M17.3 20.5c-1.3-.9-2.4-1.8-3.2-2.6 2.7-2.5 4.2-4.8 4.3-7.4 1.8-.1 3.3 1.2 3.3 3.1 0 2.1-1.4 4.2-4.4 6.9z"/>',
  hide: '<path fill="currentColor" d="M12 21v-7C7.5 14 4.5 11.5 4 6c4 .2 6.7 2 8 5 .5-4 3-7 8-8 .5 6-2.5 10-6.5 10.7V21z"/>',
  run: '<g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7.5l4.5 2-2.5 5 4 2.5-1 4.5"/><path d="M11 14.5l-2.5 4H4.5"/><path d="M9 7.5L6 10.5M13.5 9.5l2.5 2.5h3"/></g><circle cx="15.5" cy="4.5" r="2.2" fill="currentColor"/>',
  eye: '<path fill="currentColor" d="M12 5C6.5 5 3 9.5 1.8 12 3 14.5 6.5 19 12 19s9-4.5 10.2-7C21 9.5 17.5 5 12 5z"/><circle cx="12" cy="12" r="3.7" fill="var(--cut)"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/>',
  alarm: '<path fill="currentColor" d="M10.3 3h3.4l-.6 11.5h-2.2z"/><circle cx="12" cy="19" r="2.1" fill="currentColor"/>',
  asleep: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M3 10c4 5 14 5 18 0M6.5 13.5L5 16.5M12 14.5V18M17.5 13.5l1.5 3"/>',
  brain: '<path fill="currentColor" d="M11 4.2C10.2 3 8.2 2.8 7.1 4 5.3 4 4.2 5.5 4.5 7.1 2.9 7.9 2.5 10 3.5 11.3c-1 1.5-.5 3.5 1 4.3.100 1.9 1.7 3.2 3.4 2.9.9 1.3 2.5 1.5 3.1.4zM13 4.2c.8-1.2 2.8-1.4 3.9-.2 1.8 0 2.9 1.5 2.6 3.1 1.6.8 2 2.9 1 4.2 1 1.5.5 3.5-1 4.3-.1 1.9-1.7 3.2-3.4 2.9-.9 1.3-2.5 1.5-3.1.4z"/><path fill="currentColor" d="M10 20h4v1.8h-4z"/>',
  map: '<path fill="currentColor" d="M3 5.5L9 3l6 2.5L21 3v15.5L15 21l-6-2.5L3 21z"/><path stroke="var(--cut)" stroke-width="1.5" d="M9 3.5v15M15 5.5v15"/>',
  tribe: '<path fill="currentColor" d="M12 3l9.5 17h-6L12 13l-3.5 7h-6z"/><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10.5 1.8L12 4l1.5-2.2"/>',
  paw: '<g fill="currentColor"><ellipse cx="6" cy="10.5" rx="2" ry="2.7"/><ellipse cx="10" cy="6.5" rx="2" ry="2.8"/><ellipse cx="14.5" cy="6.5" rx="2" ry="2.8"/><ellipse cx="18.3" cy="10.5" rx="2" ry="2.7"/><path d="M12.2 11.5c3 0 5.3 3 5.3 5.6 0 2-1.5 2.9-3 2.9-1 0-1.5-.4-2.3-.4s-1.4.4-2.4.4c-1.5 0-2.9-.9-2.9-2.9 0-2.6 2.3-5.6 5.3-5.6z"/></g>',
  hungry: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><g fill="currentColor"><circle cx="8.7" cy="10" r="1.5"/><circle cx="15.3" cy="10" r="1.5"/><ellipse cx="12" cy="15.7" rx="2.4" ry="2.8"/></g>',
  stick: '<g fill="none" stroke="currentColor" stroke-linecap="round"><path stroke-width="3" d="M4.5 19.5l15-15"/><path stroke-width="2.3" d="M12 12l5.5 1M9 15l-1-5"/></g>',
  stone: '<path fill="currentColor" d="M7.5 6l6-2 6.5 4 1 6.5-4.5 5-8.5.5-5-5 .500-5z"/><path stroke="var(--cut)" stroke-width="1.4" fill="none" d="M7.5 6l4 4.5L20 8M11.5 10.5L9 19.5"/>',
  walk: '<g fill="currentColor"><ellipse cx="8" cy="8" rx="2.7" ry="4"/><ellipse cx="7.5" cy="15" rx="1.9" ry="1.8"/><ellipse cx="16" cy="12" rx="2.7" ry="4"/><ellipse cx="16.5" cy="19" rx="1.9" ry="1.8"/></g>',
  done: '<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.5l5 5 10-11"/>',
});

/** An icon as markup, for `innerHTML` of an element of our own. @param {string} name */
export const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${DRAWN[name] ?? DRAWN.eye}</svg>`;
export const ICONS = Object.freeze(Object.keys(DRAWN));
