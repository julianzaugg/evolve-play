// @ts-check
// Small DOM helpers for interfaces refreshed every frame: each writes only when the value changes, so
// steady HUD updates never replace nodes under the pointer or restyle what has not changed.

/**
 * @param {HTMLElement} el
 * @param {string} text
 */
export function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

/**
 * @param {Element} el
 * @param {string} name
 * @param {string} value
 */
export function setAttr(el, name, value) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/**
 * Set an inline style property (including custom properties such as `--ready`).
 * @param {HTMLElement} el
 * @param {string} name
 * @param {string} value
 */
export function setStyle(el, name, value) {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

/** Markup last written by `setHtml`, per element. */
const written = new WeakMap();

/**
 * Replace an element's markup only when it differs from what was last written.
 * @param {HTMLElement} el
 * @param {string} html
 */
export function setHtml(el, html) {
  if (written.get(el) === html) return;
  written.set(el, html);
  el.innerHTML = html;
}
