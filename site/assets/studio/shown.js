// "Shown before": graphics that have been on air, so they can be used again. Kept on this device by desk.js.
// No DOM, so it can be unit tested.
import { LINK_ITEM, OUTPUTS, TEMPLATE_BY_ID } from "./core.js";
import { partsOf } from "./parts.js";

export const SHOWN_MAX = 80;

/** The same graphic = the same template and words. The page it was on doesn't count. */
export function shownKey(template, data) {
  const { _page, ...words } = data;
  return `${template}|${JSON.stringify(words)}`;
}

/**
 * Adds what is on air now to the list, newest first. Returns the same list when nothing changed.
 * Left out: Scripture from FreeShow (it would fill the list), and any name marked as a child's (children's
 * names are not kept on the device, and consent is asked for each time).
 */
export function recordShown(list, state) {
  let out = list;
  for (const id of state.order) {
    const it = state.items[id];
    if (!it || it.state !== "on" || id === LINK_ITEM || !OUTPUTS.some((o) => it.targets[o])) continue;
    const key = shownKey(it.template, it.data);
    const run = `${id}:${it.takenAt}`; // one showing: words corrected while on air replace the earlier version
    const before = out.find((x) => x.run === run);
    if (it.data.child === true) { if (before) out = out.filter((x) => x !== before); continue; }
    if (!before && out.some((x) => x.key === key && x.at >= it.takenAt)) continue; // the same words, shown twice at once
    // Every screen it was on during this showing, even if it has since been taken off one of them.
    const targets = Object.fromEntries(OUTPUTS.map((o) => [o, Boolean(it.targets[o] || before?.targets[o])]));
    if (before && before.key === key && OUTPUTS.every((o) => before.targets[o] === targets[o]) && JSON.stringify([before.pos, before.parts]) === JSON.stringify([it.pos, it.parts])) continue;
    const { _page, ...data } = it.data;
    out = [{ key, run, template: it.template, data, targets, pos: it.pos, parts: it.parts, at: it.takenAt }, ...out.filter((x) => x.run !== run && x.key !== key)]
      .sort((a, b) => b.at - a.at).slice(0, SHOWN_MAX);
  }
  return out;
}

/** The change that puts a graphic back where it was. Screens and parts it had not been moved on go back to normal. */
export function shownPlace(x, id) {
  const keys = partsOf(TEMPLATE_BY_ID[x.template]).map((p) => p.key);
  return { t: "place", id, pos: Object.fromEntries(OUTPUTS.map((o) => [o, x.pos?.[o] ?? null])),
    parts: Object.fromEntries(OUTPUTS.map((o) => [o, Object.fromEntries(keys.map((k) => [k, x.parts?.[o]?.[k] ?? null]))])) };
}

/** Drops anything in the saved list this version can't use (other versions, damaged storage). */
export const cleanShown = (raw) => (Array.isArray(raw) ? raw : [])
  .filter((x) => x && typeof x.key === "string" && TEMPLATE_BY_ID[x.template] && x.data && typeof x.data === "object" && x.targets && Number.isFinite(x.at))
  .slice(0, SHOWN_MAX);
