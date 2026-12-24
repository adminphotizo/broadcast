// Unsaved edits on the desk. No DOM, so it can be unit tested.
// A draft holds only the fields the operator changed. Everything else keeps following the live item, so saving
// a draft never undoes what someone else changed in the meantime.
import { LINK_ITEM } from "./core.js";

const words = (data) => { const { _page, ...rest } = data; return rest; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class Drafts {
  #all = new Map(); // item id -> { patch: { field: value }, base: the item's words when the draft was started }

  has(id) { return this.#all.has(id); }
  get size() { return this.#all.size; }

  /** The item's data with its unsaved edits on top. The page always comes from the live item. */
  data(item) { return { ...item.data, ...(this.#all.get(item.id)?.patch || {}) }; }

  edit(item, key, value) {
    const d = this.#all.get(item.id) || { patch: {}, base: words(item.data) };
    if (value === item.data[key]) delete d.patch[key]; else d.patch[key] = value;
    if (Object.keys(d.patch).length) this.#all.set(item.id, d); else this.#all.delete(item.id);
  }

  /** What to send to save this item. No page in it, so saving never turns the page on air. */
  toSave(item) { return words(this.data(item)); }

  /** The save was accepted: forget what was sent, but keep anything typed since. */
  saved(id, sent) {
    const d = this.#all.get(id);
    if (!d) return;
    for (const [k, v] of Object.entries(d.patch)) if (v === sent[k]) delete d.patch[k];
    d.base = sent;
    if (!Object.keys(d.patch).length) this.#all.delete(id);
  }

  discard(id) { this.#all.delete(id); }

  /**
   * A new state arrived. Forgets drafts of deleted items. A draft of the FreeShow verse is also dropped when
   * FreeShow moves on, or the old verse's words would hide the new one. Returns true if that happened.
   */
  sync(state) {
    for (const id of this.#all.keys()) if (!state.items[id]) this.#all.delete(id);
    const d = this.#all.get(LINK_ITEM);
    if (!d || same(d.base, words(state.items[LINK_ITEM].data))) return false;
    this.#all.delete(LINK_ITEM);
    return true;
  }
}
