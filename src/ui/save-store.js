// @ts-check
// Saved games, kept in the browser's IndexedDB (snapshots hold typed arrays and are too big for
// localStorage). Each save is one record: the stage's snapshot, what the game around it needs to resume
// (seed, site, HUD), and a thumbnail of the screen when it was saved.

const DB_NAME = "evolve";
const STORE = "saves";
/** The record the game saves itself to now and then. */
export const AUTOSAVE_ID = "autosave";

/**
 * @typedef {object} SaveRecord
 * @property {string} id
 * @property {number} savedAt milliseconds since the epoch
 * @property {string} seed the planet's seed
 * @property {string} [world] its kind (see `HOME_KINDS`); Earth-like in saves made before there was a choice
 * @property {number} site index into the planet's candidate sites
 * @property {string} place where the pool is, in words
 * @property {string} species the player's species name
 * @property {number} generation
 * @property {string} phase what the player's line has become ("A single cell", "A body of 13 cells", ...)
 * @property {number} time stage time, seconds
 * @property {Blob | null} thumb a JPEG of the screen
 * @property {import("../core/stages/cell.js").StageSnapshot} stage
 * @property {unknown} hud the HUD's own state (see `CellHud.saveState`)
 */

/** @type {Promise<IDBDatabase> | null} */
let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opening = null;
      reject(req.error);
    };
  });
  return opening;
}

/**
 * @template T
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T>} fn
 * @returns {Promise<T>}
 */
async function request(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** @param {SaveRecord} record */
export function putSave(record) {
  return request("readwrite", (s) => s.put(record));
}

/** @param {string} id */
export function getSave(id) {
  return /** @type {Promise<SaveRecord | undefined>} */ (request("readonly", (s) => s.get(id)));
}

/** @param {string} id */
export function deleteSave(id) {
  return request("readwrite", (s) => s.delete(id));
}

/**
 * Every save's summary (no snapshot), newest first.
 * @returns {Promise<Omit<SaveRecord, "stage" | "hud">[]>}
 */
export async function listSaves() {
  const all = /** @type {SaveRecord[]} */ (await request("readonly", (s) => s.getAll()));
  return all.map(({ stage: _s, hud: _h, ...rest }) => rest).sort((a, b) => b.savedAt - a.savedAt);
}

/** A fresh id for a new save. */
export function newSaveId() {
  return `save-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/**
 * A small JPEG of a canvas, or of a stack of canvases of one size composited bottom first, for a save's card.
 * @param {HTMLCanvasElement | HTMLCanvasElement[]} canvases
 * @param {number} [width]
 * @returns {Promise<Blob | null>}
 */
export function thumbnailOf(canvases, width = 320) {
  const stack = Array.isArray(canvases) ? canvases : [canvases];
  const canvas = stack[stack.length - 1];
  const w = Math.max(1, Math.min(width, canvas.width));
  const h = Math.max(1, Math.round((w * canvas.height) / Math.max(1, canvas.width)));
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const ctx = /** @type {CanvasRenderingContext2D} */ (small.getContext("2d"));
  for (const layer of stack) ctx.drawImage(layer, 0, 0, w, h);
  return new Promise((resolve) => small.toBlob((b) => resolve(b), "image/jpeg", 0.8));
}
