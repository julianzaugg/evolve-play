// @ts-check
// A people of the sea for the undersea editors' playtest pages: a sculpted swimmer with something to hold a tool with.

import { applyEdit, leapSession } from "../../src/core/anatomy/edit.js";
import { sculpt } from "../../src/core/anatomy/sculpts.js";

/** @returns {import("../../src/core/anatomy/genes.js").AnatomyGenes} */
export function seaPeople() {
  const body = sculpt("bobblefin");
  const r = applyEdit(body, { op: "add", preset: "suckerTentacle", at: 0.3, around: 0.8 }, leapSession(body, null, { all: true }));
  if (!r.ok) throw new Error(`sea people: ${r.reason}`);
  return r.anat;
}
