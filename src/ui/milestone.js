// @ts-check
// Stage-complete moment: shown once when the player's lineage achieves a stage transition.

/**
 * @param {HTMLElement} root
 * @param {{ title: string, body: string[], picture?: HTMLElement, note?: string, actions: { label: string, primary?: boolean, onClick: () => void }[] }} content
 */
export function showMilestone(root, content) {
  root.replaceChildren();
  const box = document.createElement("div");
  box.className = "milestone";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "milestone-title");
  const h = document.createElement("h2");
  h.id = "milestone-title";
  h.textContent = content.title;
  box.append(h);
  for (const text of content.body) {
    const p = document.createElement("p");
    p.textContent = text;
    box.append(p);
  }
  if (content.picture) box.append(content.picture);
  if (content.note) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = content.note;
    box.append(p);
  }
  const actions = document.createElement("div");
  actions.className = "actions";
  for (const action of content.actions) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = action.label;
    if (action.primary) b.className = "primary";
    b.addEventListener("click", () => {
      root.hidden = true;
      action.onClick();
    });
    actions.append(b);
  }
  box.append(actions);
  root.append(box);
  root.hidden = false;
  /** @type {HTMLElement | null} */ (actions.querySelector("button.primary") ?? actions.querySelector("button"))?.focus();
}
