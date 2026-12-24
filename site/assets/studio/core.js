// Broadcast Studio core: templates, validation and the on-air rules.
// Pure JavaScript with no DOM or Node APIs, so the Worker (Durable Object), the control desk and the screens share it.

import { FRAMES, frameFields, frameSample, cleanLink, LINK_DEFAULTS, OBS_NAME_MAX, camPlan as framesCamPlan } from "./frames.js";
import { partsOf } from "./parts.js";
import { youtubeId } from "./youtube.js";

export const OUTPUTS = ["obs", "freeshow", "stage"];
export const OUTPUT_NAMES = { obs: "OBS", freeshow: "FreeShow", stage: "Stage" };
export const TZ = "Europe/London";

// Slots decide layering and what replaces what (brief §3.3).
export const SLOTS = {
  background: { z: 0, max: 1 }, frame: { z: 10, max: 1 }, fullscreen: { z: 20, max: 1 }, lower: { z: 30, max: 1 },
  banner: { z: 40, max: 2 }, ticker: { z: 45, max: 1 }, badge: { z: 50, max: 3 }, watermark: { z: 55, max: 1 },
  transition: { z: 995, max: 1 }, // stings: over everything, however it was ordered, except an emergency scroll
};

export const CATEGORIES = {
  1: "Worship", 2: "Scripture", 3: "Sermon", 4: "Names", 5: "Announcements", 6: "Camera frames", 7: "Live graphics",
  8: "Countdowns", 10: "Stings", 13: "Moving backgrounds", 14: "Special", 17: "Speaker timers", 18: "Announcement scrolls", 19: "YouTube video",
};

const T = (o) => o; // readability
const text = (key, label, max = 120, extra = {}) => ({ key, label, type: "text", max, ...extra });
const area = (key, label, max = 2000, extra = {}) => ({ key, label, type: "textarea", max, ...extra });
const sel = (key, label, options, extra = {}) => ({ key, label, type: "select", options, ...extra });
const num = (key, label, min, max, extra = {}) => ({ key, label, type: "number", min, max, ...extra });
const tog = (key, label, extra = {}) => ({ key, label, type: "toggle", ...extra });
const when = (key, label, extra = {}) => ({ key, label, type: "datetime", ...extra });
const ON_OBS = { obs: true, freeshow: false, stage: false };
const ON_FREESHOW = { obs: false, freeshow: true, stage: false };
const ON_BOTH = { obs: true, freeshow: true, stage: false };
const CORNERS = ["top-right", "top-left", "bottom-right", "bottom-left"];
const STING_HELP = "Plays once, then comes off by itself. Press Show again to replay it.";
const BG_HELP = "Fills the whole screen behind the other graphics. On OBS it covers the cameras; on FreeShow it covers FreeShow's own slides.";
const youtubeFields = (...more) => [
  text("url", "YouTube link", 300, { placeholder: "https://www.youtube.com/watch?v=…", help: "A watch, youtu.be, Shorts or Live link. The owner must allow it to play on other sites." }),
  text("start", "Start at (optional)", 8, { placeholder: "1:30", help: "Minutes:seconds. Empty: the link's own time, or the beginning." }),
  ...more,
  tog("sound", "Sound on (other people's music can bring a copyright claim on the stream)", { def: false }),
  tog("loop", "Repeat when it ends (otherwise hide it before the end, or YouTube shows its own end screen)", { def: false }),
];

const SCROLLS = [
  ["general", "General", 1801, "Announcements"], ["info", "Church info", 1802, "Church information"],
  ["weekly", "Weekly", 1803, "This week"], ["daily", "Daily", 1804, "Today"], ["important", "Important", 1805, "Important"],
  ["news", "News", 1806, "News"], ["congregational", "Congregational", 1807, "Church family"],
  ["service", "Service updates", 1808, "Service update"], ["special", "Special notice", 1809, "Special notice"],
  ["emergency", "Emergency", 1810, "Emergency"],
];

export const TEMPLATES = [
  T({ id: "lyrics_lt", num: 101, cat: 1, name: "Worship Lyrics – Lower Third", kind: "lyrics", slot: "lower", targets: ON_OBS,
    fields: [text("title", "Song title", 80), area("lyrics", "Lyrics (one line per line, blank line between verses)", 6000),
      num("lines", "Lines per screen", 1, 2, { def: 2 })],
    sample: { title: "Amazing Grace", lyrics: "Amazing grace, how sweet the sound\nThat saved a wretch like me\nI once was lost, but now am found\nWas blind, but now I see", lines: 2 } }),
  T({ id: "verse_lt", num: 201, cat: 2, name: "Bible Verse – Lower Third", kind: "verse", slot: "lower", targets: ON_OBS,
    fields: [text("ref", "Reference", 60), area("text", "Verse text", 4000), sel("version", "Version", ["KJV"], { def: "KJV" })],
    sample: { ref: "Acts 10:38", version: "KJV", text: "How God anointed Jesus of Nazareth with the Holy Ghost and with power: who went about doing good, and healing all that were oppressed of the devil; for God was with him." } }),
  T({ id: "verse_fs", num: 202, cat: 2, name: "Bible Verse – Full Screen", kind: "verseFull", slot: "fullscreen",
    targets: { obs: false, freeshow: true, stage: false },
    fields: [text("ref", "Reference", 60), area("text", "Verse text", 6000), sel("version", "Version", ["KJV"], { def: "KJV" })],
    sample: { ref: "Psalm 23:1-3", version: "KJV", text: "The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake." } }),
  T({ id: "freeshow_verse", num: 203, cat: 2, name: "Scripture from FreeShow", kind: "verse", slot: "lower", targets: ON_OBS,
    fields: [text("ref", "Reference", 80), area("text", "Verse text (filled by the link program)", 4000), text("version", "Version", 60)],
    sample: { ref: "", text: "", version: "" } }),
  T({ id: "sermon_title", num: 301, cat: 3, name: "Sermon Title", kind: "sermon", slot: "lower", targets: ON_OBS,
    fields: [text("title", "Sermon title", 90), text("series", "Series (optional)", 60), text("speaker", "Speaker (optional)", 60)],
    sample: { title: "The Nations Are Taken", series: "Reaching Every Nation", speaker: "" } }),
  T({ id: "preacher_id", num: 302, cat: 3, name: "Preacher ID", kind: "strap", slot: "lower", targets: ON_OBS,
    fields: [text("name", "Name", 60), text("title", "Title", 80)],
    sample: { name: "Preacher's name", title: "Photizo Fire Global Ministries" } }),
  T({ id: "name_strap", num: 401, cat: 4, name: "Pastor / Minister Name Strap", kind: "strap", slot: "lower", targets: ON_OBS,
    fields: [text("name", "Name", 60), text("title", "Title", 80), text("dept", "Department (optional)", 60),
      sel("align", "Position", ["left", "centre", "right"], { def: "left" }),
      tog("child", "This person is a child", { def: false }), tog("consent", "Parent or guardian consent given", { def: false })],
    sample: { name: "Pastor's name", title: "Senior Pastor", dept: "", align: "left", child: false, consent: false } }),
  T({ id: "lower_third_3d", num: 402, cat: 4, name: "3D Lower Third", kind: "kitLower", media: "Lower-Third-3D", slot: "lower", targets: ON_OBS,
    fields: [text("name", "Name", 60), text("title", "Title", 80),
      tog("child", "This person is a child", { def: false }), tog("consent", "Parent or guardian consent given", { def: false })],
    sample: { name: "Pastor's name", title: "Senior Pastor", child: false, consent: false } }),
  T({ id: "announcement", num: 501, cat: 5, name: "Announcement Card", kind: "card", slot: "fullscreen",
    targets: { obs: true, freeshow: true, stage: false },
    fields: [text("kicker", "Kicker", 40), text("heading", "Heading", 80), area("body", "Details", 400), text("when", "When", 60), text("where", "Where", 60)],
    sample: { kicker: "This week", heading: "Prayer & Fire Night", body: "Join us for an evening of worship and prayer for the nations.", when: "Friday 19:00", where: "Scarborough & online" } }),
  T({ id: "live_badge", num: 701, cat: 7, name: "LIVE Badge", kind: "live", slot: "badge", targets: ON_OBS,
    fields: [text("label", "Label", 16, { def: "LIVE" }), sel("corner", "Corner", ["top-left", "top-right"], { def: "top-left" })],
    sample: { label: "LIVE", corner: "top-left" } }),
  T({ id: "logo_bug", num: 702, cat: 7, name: "Logo Watermark", kind: "bug", slot: "watermark", targets: ON_OBS,
    fields: [sel("corner", "Corner", ["top-right", "top-left", "bottom-right", "bottom-left"], { def: "top-right" }), num("opacity", "Opacity %", 20, 100, { def: 85 })],
    sample: { corner: "top-right", opacity: 85 } }),
  T({ id: "copyright", num: 703, cat: 7, name: "Copyright Bar", kind: "copyright", slot: "banner", targets: ON_OBS,
    fields: [text("song", "Song", 80), text("writers", "Writers", 120), text("copy", "© line", 120), text("ccliSong", "CCLI song number", 12), text("ccliLicence", "CCLI licence number", 12)],
    sample: { song: "Amazing Grace", writers: "John Newton", copy: "Public domain", ccliSong: "", ccliLicence: "" } }),
  T({ id: "logo_3d", num: 704, cat: 7, name: "Corner Logo – 3D", kind: "kitLogo", media: "Corner-Logo-3D", slot: "watermark", targets: ON_OBS,
    fields: [sel("corner", "Corner", CORNERS, { def: "top-right" })], sample: { corner: "top-right" } }),
  T({ id: "logo_glow", num: 705, cat: 7, name: "Corner Logo – Still", kind: "kitLogo", media: "Corner-Logo", still: true, slot: "watermark", targets: ON_OBS,
    fields: [sel("corner", "Corner", CORNERS, { def: "top-right" })], sample: { corner: "top-right" } }),
  T({ id: "service_countdown", num: 801, cat: 8, name: "Service Countdown", kind: "countdown", slot: "fullscreen",
    targets: { obs: true, freeshow: true, stage: false },
    fields: [text("heading", "Heading", 60), when("at", "Starts at (UK time)"), text("after", "Message when it starts", 60)],
    sample: { heading: "Service starts in", at: "", after: "Welcome! We're starting now" } }),
  T({ id: "timer_corner", num: 802, cat: 8, name: "Speaker Time Countdown – Corner", kind: "timerCorner", slot: "badge", targets: ON_OBS,
    fields: [], sample: {} }),
  // Broadcast Kit videos (kit/media). secs: how long a sting runs; it is taken off when it ends.
  T({ id: "sting_intro", num: 1001, cat: 10, name: "Intro Sting", kind: "sting", media: "Intro-Sting", secs: 7, slot: "transition", targets: ON_BOTH, note: STING_HELP, fields: [], sample: {} }),
  T({ id: "sting_transition", num: 1002, cat: 10, name: "Transition Sting", kind: "sting", media: "Transition-Sting", secs: 2.5, slot: "transition", targets: ON_OBS, note: STING_HELP, fields: [], sample: {} }),
  T({ id: "bg_motion", num: 1301, cat: 13, name: "Motion Background", kind: "kitBg", media: "Motion-Background", slot: "background", targets: ON_FREESHOW, note: BG_HELP, fields: [], sample: {} }),
  T({ id: "bg_motion_dark", num: 1302, cat: 13, name: "Motion Background – Dark", kind: "kitBg", media: "Motion-Background-Dark", slot: "background", targets: ON_FREESHOW, note: BG_HELP, fields: [], sample: {} }),
  T({ id: "ticker", num: 1401, cat: 14, name: "Scrolling News Ticker", kind: "ticker", slot: "ticker", targets: ON_OBS,
    fields: [text("label", "Label", 24, { def: "News" }), area("text", "Ticker text", 600), num("speed", "Speed", 1, 5, { def: 3 })],
    sample: { label: "News", text: "Welcome to Photizo Fire Global Ministries • Sundays 11:00 in Scarborough and online • Reaching every nation", speed: 3 } }),
  T({ id: "stage_timer", num: 1701, cat: 17, name: "Speaker Timer – Stage Screen", kind: "stageTimer", slot: "fullscreen",
    targets: { obs: false, freeshow: false, stage: true }, fields: [text("next", "Next in the service (optional)", 60)], sample: { next: "" } }),
  ...SCROLLS.map(([key, label, n, def]) => T({
    id: `scroll_${key}`, num: n, cat: 18, name: `Announcement Scroll – ${label}`, kind: "ticker", slot: "ticker", targets: ON_OBS,
    scroll: key, emergency: key === "emergency",
    fields: [text("label", "Label", 24, { def }), area("text", "Scroll text", 600), num("speed", "Speed", 1, 5, { def: key === "emergency" ? 2 : 3 }),
      ...(key === "daily" ? [tog("date", "Show today's date", { def: true })] : [])],
    sample: { label: def, text: key === "emergency" ? "Please follow the stewards' directions." : "Type the announcement here.", speed: key === "emergency" ? 2 : 3, ...(key === "daily" ? { date: true } : {}) },
  })),
  T({ id: "youtube_full", num: 1901, cat: 19, name: "YouTube Video – Full Screen", kind: "youtube", slot: "fullscreen", targets: ON_BOTH,
    fields: youtubeFields(), sample: { url: "", start: "", sound: false, loop: false } }),
  T({ id: "youtube_pip", num: 1902, cat: 19, name: "YouTube Video – Picture in Picture", kind: "youtube", pip: true, slot: "banner", targets: ON_OBS,
    fields: youtubeFields(sel("corner", "Corner", CORNERS, { def: "bottom-right" }), num("size", "Size (% of the screen's width)", 15, 60, { def: 32 }), sel("border", "Border", ["gold", "none"], { def: "gold" })),
    sample: { url: "", start: "", sound: false, loop: false, corner: "bottom-right", size: 32, border: "gold" } }),
  // Category 6: the 17 camera frames (geometry in frames.js). They go to OBS by default; OBS carries the cameras.
  ...FRAMES.map((f) => T({ id: `frame_${f.id}`, num: f.num, cat: 6, name: f.name, kind: "frame", frame: f.id, slot: "frame", targets: ON_OBS,
    fields: frameFields(f), sample: frameSample(f) })),
];

export const TEMPLATE_BY_ID = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));
export const frameOf = (templateId) => TEMPLATE_BY_ID[templateId]?.frame;
/** Automatic camera placement plan for the link program (null when switched off). */
export const camPlan = (state) => framesCamPlan(state, frameOf);

// ---------------------------------------------------------------- Scripture from FreeShow (the link program)
export const LINK_ITEM = "freeshow-scripture";
/**
 * Applies what the link program read from FreeShow. value = { ref, text, version } or null (nothing, or not
 * understood). Fail safe: null always takes the Scripture off. With Follow on, a verse goes on air by itself.
 */
export function applyLinkScripture(state0, value, { now = Date.now() } = {}) {
  let s = structuredClone(state0);
  const existing = s.items[LINK_ITEM];
  if (!value) {
    if (existing) existing.live = false; // FreeShow is no longer showing it
    if (existing?.state === "on") { existing.state = "off"; existing.updatedBy = "FreeShow link"; return { state: s, log: "FreeShow Scripture went off" }; }
    return { state: s, changed: Boolean(existing) };
  }
  if (!existing) {
    const t = TEMPLATE_BY_ID.freeshow_verse;
    s.items[LINK_ITEM] = { id: LINK_ITEM, template: t.id, data: cleanData(t.id, {}), targets: cleanTargets(null, t.targets), state: "cued", slot: t.slot, takenAt: 0, updatedBy: "FreeShow link" };
    s.order.unshift(LINK_ITEM);
  }
  const it = s.items[LINK_ITEM];
  it.live = true; // FreeShow is showing this verse now
  const data = cleanData(it.template, { ref: value.ref, text: value.text, version: value.version, _page: 0 });
  const changed = data.ref !== it.data.ref || data.text !== it.data.text || data.version !== it.data.version;
  if (changed) { it.data = data; it.updatedBy = "FreeShow link"; }
  if (s.link.follow && it.state !== "on") {
    const r = applyOp(s, { t: "take", id: LINK_ITEM }, { who: "FreeShow link", now });
    if (!r.error) return { state: r.state, log: `FreeShow Scripture on air: ${data.ref}` };
  }
  return { state: s, changed };
}

// ------------------------------------------------------------------ paging (Next / Prev)
function greedy(words, max) {
  const pages = [];
  let cur = "";
  for (const w of words) {
    if (cur && (cur + " " + w).length > max) { pages.push(cur); cur = w; } else cur = cur ? cur + " " + w : w;
  }
  if (cur) pages.push(cur);
  return pages;
}
/** Splits text into pages of at most `max` characters, balanced so the last page isn't a stub. */
export function splitPages(textIn, max) {
  const words = String(textIn || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return [""];
  const first = greedy(words, max);
  if (first.length < 2) return first;
  const total = words.join(" ").length;
  for (let target = Math.ceil(total / first.length); target <= max; target += 4) {
    const even = greedy(words, target);
    if (even.length === first.length) return even;
  }
  return first;
}

export function pagesOf(item) {
  const t = TEMPLATE_BY_ID[item.template];
  const d = item.data || {};
  if (!t) return [""];
  if (t.kind === "frame" && t.frame === "scripture") return splitPages(d.text, 230);
  if (t.kind === "lyrics" || (t.kind === "frame" && t.frame === "lyrics")) {
    const lines = String((t.kind === "lyrics" ? d.lyrics : d.text) || "").split("\n").map((s) => s.trim());
    const per = d.lines === 1 ? 1 : 2;
    const pages = [];
    let block = [];
    const flush = () => { for (let i = 0; i < block.length; i += per) pages.push(block.slice(i, i + per).join("\n")); block = []; };
    for (const l of lines) { if (l) block.push(l); else flush(); }
    flush();
    return pages.length ? pages : [""];
  }
  if (t.kind === "verse") return splitPages(d.text, 160);
  if (t.kind === "verseFull") return splitPages(d.text, 320);
  return [""];
}

export const pageIndex = (item) => Math.min(Math.max(0, item.data?._page | 0), pagesOf(item).length - 1);

// ------------------------------------------------------------------ validation
export function cleanData(template, raw) {
  const t = TEMPLATE_BY_ID[template];
  const out = {};
  const src = raw && typeof raw === "object" ? raw : {};
  for (const f of t.fields) {
    let v = src[f.key];
    if (f.type === "text" || f.type === "textarea") {
      v = typeof v === "string" ? v : (f.def ?? "");
      v = v.replace(/\r\n?/g, "\n");
      if (f.type === "text") v = v.replace(/\n/g, " ");
      out[f.key] = v.slice(0, f.max);
    } else if (f.type === "number") {
      let n = Number(v);
      if (!Number.isFinite(n)) n = f.def ?? f.min;
      out[f.key] = Math.min(f.max, Math.max(f.min, Math.round(n)));
    } else if (f.type === "select") {
      out[f.key] = f.options.includes(v) ? v : (f.def ?? f.options[0]);
    } else if (f.type === "toggle") {
      out[f.key] = typeof v === "boolean" ? v : Boolean(f.def);
    } else if (f.type === "datetime") {
      out[f.key] = typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? v : "";
    }
  }
  const page = Number(src._page);
  out._page = Number.isFinite(page) ? Math.max(0, Math.min(999, Math.floor(page))) : 0;
  return out;
}

export function cleanTargets(raw, fallback) {
  const out = {};
  for (const o of OUTPUTS) out[o] = typeof raw?.[o] === "boolean" ? raw[o] : Boolean(fallback?.[o]);
  return out;
}

// ------------------------------------------------------------------ position, layers and screen settings
export const POS_LIMITS = { x: 1920, y: 1080, sMin: 0.3, sMax: 2.5 };
/** { x, y, s } within the limits; undefined when it isn't a position, or is where the template puts it anyway. */
export function cleanPos(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  const [x, y, s] = [raw.x ?? 0, raw.y ?? 0, raw.s ?? 1];
  if (![x, y, s].every(Number.isFinite)) return undefined;
  const lim = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const p = { x: Math.round(lim(x, -POS_LIMITS.x, POS_LIMITS.x)) + 0, y: Math.round(lim(y, -POS_LIMITS.y, POS_LIMITS.y)) + 0,
    s: Math.round(lim(s, POS_LIMITS.sMin, POS_LIMITS.sMax) * 100) / 100 };
  return p.x || p.y || p.s !== 1 ? p : undefined;
}
const mapDefined = (keys, fn) => {
  const out = {};
  for (const k of keys) { const v = fn(k); if (v !== undefined) out[k] = v; }
  return Object.keys(out).length ? out : undefined;
};
/** An item's position, parts and layer, checked. Only what is set is there. */
function cleanPlace(it) {
  const parts = partsOf(TEMPLATE_BY_ID[it.template]).map((p) => p.key);
  const all = {
    pos: mapDefined(OUTPUTS, (o) => cleanPos(it.pos?.[o])),
    parts: mapDefined(OUTPUTS, (o) => mapDefined(parts, (k) => cleanPos(it.parts?.[o]?.[k]))),
    layer: mapDefined(OUTPUTS, (o) => { const n = it.layer?.[o]; return Number.isInteger(n) && n >= 0 && n <= 999 ? n : undefined; }),
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
}
/** What an item is stacked by on a screen. An emergency scroll is always in front of everything. */
export const layerOf = (it, output) => (TEMPLATE_BY_ID[it.template]?.emergency ? 1000 : it.layer?.[output] ?? SLOTS[it.slot]?.z ?? 0);

export const OUTPUT_DEFAULTS = { enabled: true, mode: "overlay", safeArea: 0, reduceMotion: false };
// OBS must stay see-through or the cameras disappear, and the Stage page is always dark. Only FreeShow has the choice.
export const canBeSolid = (output) => output === "freeshow";
function cleanOutput(output, raw) {
  const d = OUTPUT_DEFAULTS, r = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : d.enabled,
    mode: r.mode === "solid" && canBeSolid(output) ? "solid" : d.mode,
    safeArea: Number.isFinite(r.safeArea) ? Math.min(10, Math.max(0, Math.round(r.safeArea))) : d.safeArea,
    reduceMotion: typeof r.reduceMotion === "boolean" ? r.reduceMotion : d.reduceMotion,
  };
}
const cleanOutputs = (raw) => Object.fromEntries(OUTPUTS.map((o) => [o, cleanOutput(o, raw?.[o])]));
const okLicence = (v) => typeof v === "string" && /^[\d ]{0,12}$/.test(v);
const cleanSettings = (raw) => ({ ccliLicence: okLicence(raw?.ccliLicence) ? raw.ccliLicence.trim() : "" });
/** The item's data with the church-wide defaults filled in (the CCLI licence on the Copyright Bar). */
export function filledData(it, settings) {
  return it.template === "copyright" && !it.data.ccliLicence && settings?.ccliLicence ? { ...it.data, ccliLicence: settings.ccliLicence } : it.data;
}

/** Checks a "drag" message (a graphic being moved right now; shown but never saved). Returns it cleaned, or null. */
export function cleanDrag(state, m) {
  const it = typeof m?.id === "string" && Object.hasOwn(state.items, m.id) ? state.items[m.id] : null;
  if (!it || !OUTPUTS.includes(m.output) || ![m.x, m.y, m.s].every(Number.isFinite)) return null;
  // A camera frame jumps once, when it is let go: its windows must move together with the cameras, which OBS places from saved positions.
  if (TEMPLATE_BY_ID[it.template].kind === "frame") return null;
  if (m.part !== undefined && !partsOf(TEMPLATE_BY_ID[it.template]).some((p) => p.key === m.part)) return null;
  return { t: "drag", id: it.id, output: m.output, ...(m.part !== undefined ? { part: m.part } : {}), ...(cleanPos(m) || { x: 0, y: 0, s: 1 }) };
}
/** The item with one position replaced on one screen: the whole graphic's, or one part's. */
export function withPos(it, output, part, p) {
  if (!part) return { ...it, pos: { ...it.pos, [output]: p } };
  return { ...it, parts: { ...it.parts, [output]: { ...it.parts?.[output], [part]: p } } };
}

export function emptyState() {
  return { v: 1, items: {}, order: [], timer: { mode: "idle", durationMs: 0, remainingMs: 0, endsAt: 0, label: "", finishBy: "", graceMs: 0 }, link: structuredClone(LINK_DEFAULTS), outputs: cleanOutputs(), settings: cleanSettings() };
}

// Fills in anything a saved room is missing (rooms saved by older versions).
export function normaliseState(s) {
  const base = emptyState();
  if (!s || typeof s !== "object" || s.v !== 1) return base;
  const items = {};
  for (const [id, it] of Object.entries(s.items || {})) {
    if (!TEMPLATE_BY_ID[it?.template]) continue;
    const { pos, parts, layer, ...rest } = it;
    items[id] = { ...rest, ...cleanPlace(it), data: cleanData(it.template, it.data), targets: cleanTargets(it.targets, TEMPLATE_BY_ID[it.template].targets) };
  }
  const order = [...new Set(Array.isArray(s.order) ? s.order : [])].filter((id) => items[id]);
  for (const id of Object.keys(items)) if (!order.includes(id)) order.push(id);
  // Rooms saved before camera frames existed have no camera settings: always merge the defaults.
  return { v: 1, items, order, timer: { ...base.timer, ...(s.timer || {}) }, link: cleanLink(s.link), outputs: cleanOutputs(s.outputs), settings: cleanSettings(s.settings) };
}

// ------------------------------------------------------------------ what each connection receives
// A screen link is a shared secret, so a screen only gets what it is showing: never the rest of the rundown, and
// never who edited it. The link program gets its own version, because it also needs the camera and NDI settings.
const PUBLIC_ITEM = ["id", "template", "data", "targets", "state", "slot", "takenAt", "pos", "parts", "layer"];
function onAirOnly(state, wanted) {
  const items = {};
  const order = state.order.filter((id) => state.items[id]?.state === "on" && wanted(state.items[id]));
  for (const id of order) {
    items[id] = Object.fromEntries(PUBLIC_ITEM.filter((k) => state.items[id][k] !== undefined).map((k) => [k, state.items[id][k]]));
    const { child, consent, ...data } = filledData(items[id], state.settings); // child, consent: notes for the desk, not for screens
    items[id].data = data;
  }
  return { v: 1, items, order };
}
export function stateForScreen(state, output) {
  const cfg = state.outputs[output];
  const view = onAirOnly(state, (it) => cfg.enabled && it.targets[output]);
  for (const it of Object.values(view.items)) {
    for (const k of ["pos", "parts", "layer"]) { // this screen's own place only
      if (it[k]?.[output] === undefined) delete it[k]; else it[k] = { [output]: it[k][output] };
    }
  }
  return { ...view, timer: state.timer, outputs: { [output]: cfg } };
}
export function stateForLink(state) {
  const view = onAirOnly(state, () => true);
  // OBS switched off: no frame is showing there, so cameras must not be placed for one.
  if (!state.outputs.obs.enabled) for (const it of Object.values(view.items)) it.targets = { ...it.targets, obs: false };
  return { ...view, link: state.link };
}

// ------------------------------------------------------------------ the on-air rules (one reducer)
const MAX_ITEMS = 120;
const needsConsent = (data) => data.child === true && data.consent !== true;
const needsLink = (it, data) => TEMPLATE_BY_ID[it.template].kind === "youtube" && !youtubeId(data.url);

// A sting plays once. Left on air it would play again on any screen that reloads, so the room hides it when it ends.
const STING_SPARE_MS = 1000; // for a screen that starts the video a little late
export const stingMs = (it) => (TEMPLATE_BY_ID[it.template]?.secs || 0) * 1000;
/** Stings on air: [{ id, at }], at = when to take each one off. */
export const stingsDue = (state) => Object.values(state.items).filter((it) => it.state === "on" && stingMs(it)).map((it) => ({ id: it.id, at: it.takenAt + stingMs(it) + STING_SPARE_MS }));

/**
 * Applies one operation from a control client. Returns { state, log } on success or { error }.
 * The state passed in is never mutated.
 */
export function applyOp(state0, op, { who = "someone", now = Date.now(), newId = () => crypto.randomUUID(), saved } = {}) {
  const s = structuredClone(state0);
  const it = op && typeof op.id === "string" ? s.items[op.id] : null;
  const name = (x) => `${TEMPLATE_BY_ID[x.template]?.name || x.template}`;
  switch (op?.t) {
    case "add": {
      const t = TEMPLATE_BY_ID[op.template];
      if (!t) return { error: "Unknown template." };
      if (Object.keys(s.items).length >= MAX_ITEMS) return { error: "The rundown is full. Delete some items first." };
      const id = newId();
      const data = cleanData(t.id, op.data ?? t.sample);
      s.items[id] = { id, template: t.id, data, targets: cleanTargets(op.targets, t.targets), state: "cued", slot: t.slot, takenAt: 0, updatedBy: who };
      s.order.push(id);
      return { state: s, id, log: `added ${t.name}` };
    }
    case "update": {
      if (!it) return { error: "That item no longer exists." };
      if (op.data !== undefined) {
        const keepPage = op.data && "_page" in op.data ? op.data._page : it.data._page;
        const data = cleanData(it.template, { ...op.data, _page: keepPage });
        if (it.state === "on" && needsConsent(data)) {
          return { error: "This is marked as a child's name and is on air. Tick the consent box, or hide it first." };
        }
        if (it.state === "on" && needsLink(it, data)) return { error: "That isn't a YouTube link, and this video is on air. Fix the link, or hide it first." };
        it.data = data;
      }
      if (op.targets !== undefined) it.targets = cleanTargets(op.targets, it.targets);
      it.updatedBy = who;
      return { state: s };
    }
    case "take": {
      if (!it) return { error: "That item no longer exists." };
      if (needsConsent(it.data)) {
        return { error: "This is marked as a child's name. Tick the consent box before showing it." };
      }
      if (needsLink(it, it.data)) return { error: "Paste a YouTube link before showing it." };
      const max = SLOTS[it.slot]?.max ?? 1;
      for (const o of OUTPUTS) {
        if (!it.targets[o]) continue;
        const same = Object.values(s.items)
          .filter((x) => x.id !== it.id && x.state === "on" && x.slot === it.slot && x.targets[o])
          .sort((a, b) => a.takenAt - b.takenAt);
        const pushable = same.filter((x) => !TEMPLATE_BY_ID[x.template].emergency);
        let over = same.length + 1 - max;
        for (const x of pushable) { if (over-- <= 0) break; x.state = "off"; }
      }
      it.state = "on";
      it.takenAt = now;
      it.updatedBy = who;
      return { state: s, log: `showed ${name(it)}` };
    }
    case "hide": {
      if (!it) return { error: "That item no longer exists." };
      if (op.output !== undefined) {
        if (!OUTPUTS.includes(op.output)) return { error: "Unknown screen." };
        if (it.state !== "on" || !it.targets[op.output]) return { state: s }; // not on that screen: nothing to do
        // Still on elsewhere: untick this screen. Otherwise it goes off and keeps its screens for next time.
        if (OUTPUTS.some((o) => o !== op.output && it.targets[o])) it.targets[op.output] = false; else it.state = "off";
        it.updatedBy = who;
        return { state: s, log: `took ${name(it)} off ${OUTPUT_NAMES[op.output]}` };
      }
      it.state = "off";
      it.updatedBy = who;
      return { state: s, log: `hid ${name(it)}` };
    }
    case "delete": {
      if (!it) return { error: "That item no longer exists." };
      delete s.items[op.id];
      s.order = s.order.filter((x) => x !== op.id);
      return { state: s, log: `deleted ${name(it)}` };
    }
    case "step": {
      if (!it) return { error: "That item no longer exists." };
      const n = pagesOf(it).length;
      const dir = op.dir === -1 ? -1 : 1;
      it.data._page = Math.max(0, Math.min(n - 1, pageIndex(it) + dir));
      it.updatedBy = who;
      return { state: s };
    }
    case "move": {
      // Exactly the same items, each once: a repeated id would push another item out of the rundown.
      const ids = Array.isArray(op.order) ? op.order : [];
      if (ids.length !== s.order.length || new Set(ids).size !== ids.length || !ids.every((x) => s.order.includes(x))) return { error: "Reorder doesn't match the rundown." };
      s.order = ids;
      return { state: s };
    }
    case "place": {
      if (!it) return { error: "That item no longer exists." };
      // Only the screens and parts named in the message change. null puts one back where the template puts it.
      const known = new Set(partsOf(TEMPLATE_BY_ID[it.template]).map((p) => p.key));
      const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
      const good = (p) => p === null || (isMap(p) && [p.x ?? 0, p.y ?? 0, p.s ?? 1].every(Number.isFinite));
      for (const m of [op.pos, op.parts]) {
        if (m !== undefined && (!isMap(m) || Object.keys(m).some((o) => !OUTPUTS.includes(o)))) return { error: "Unknown screen." };
      }
      for (const [o, p] of Object.entries(op.pos || {})) {
        if (!good(p)) return { error: "That isn't a position." };
        it.pos = { ...it.pos, [o]: p };
      }
      for (const [o, row] of Object.entries(op.parts || {})) {
        if (!isMap(row) || Object.keys(row).some((k) => !known.has(k))) return { error: "That part of the graphic can't be moved on its own." };
        if (!Object.values(row).every(good)) return { error: "That isn't a position." };
        it.parts = { ...it.parts, [o]: { ...it.parts?.[o], ...row } };
      }
      const place = cleanPlace(it);
      for (const k of ["pos", "parts"]) if (place[k]) it[k] = place[k]; else delete it[k];
      it.updatedBy = who;
      return { state: s };
    }
    case "layer": {
      if (!OUTPUTS.includes(op.output)) return { error: "Unknown screen." };
      const ids = op.order;
      if (!Array.isArray(ids) || ids.length > 99 || new Set(ids).size !== ids.length || !ids.every((x) => s.order.includes(x))) return { error: "That order doesn't match the rundown." };
      const set = (x, n) => {
        const { [op.output]: _, ...rest } = x.layer || {};
        const layer = n === undefined ? rest : { ...rest, [op.output]: n };
        if (Object.keys(layer).length) x.layer = layer; else delete x.layer;
      };
      if (!ids.length) for (const x of Object.values(s.items)) set(x);
      ids.forEach((id, i) => set(s.items[id], (i + 1) * 10)); // back first
      return { state: s, log: ids.length ? `changed what is in front on ${OUTPUT_NAMES[op.output]}` : `put ${OUTPUT_NAMES[op.output]} back to the usual order` };
    }
    case "output": {
      if (!OUTPUTS.includes(op.output)) return { error: "Unknown screen." };
      const p = op.patch && typeof op.patch === "object" ? op.patch : {};
      if (p.mode === "solid" && !canBeSolid(op.output)) return { error: `${OUTPUT_NAMES[op.output]} can't have a solid background.` };
      const was = s.outputs[op.output];
      const next = cleanOutput(op.output, { ...was, ...p });
      s.outputs[op.output] = next;
      const what = next.enabled !== was.enabled ? `switched ${OUTPUT_NAMES[op.output]} ${next.enabled ? "on" : "off"}` : `changed the ${OUTPUT_NAMES[op.output]} screen settings`;
      return { state: s, log: what };
    }
    case "settings": {
      const p = op.patch && typeof op.patch === "object" ? op.patch : {};
      if (p.ccliLicence !== undefined && !okLicence(p.ccliLicence)) return { error: "The CCLI licence number can only have digits and spaces, 12 at most." };
      s.settings = cleanSettings({ ...s.settings, ...p });
      return { state: s, log: "changed the CCLI licence number" };
    }
    case "clear": {
      const target = op.output;
      if (target !== "all" && !OUTPUTS.includes(target)) return { error: "Unknown screen." };
      let n = 0;
      for (const x of Object.values(s.items)) {
        if (x.state !== "on") continue;
        if (target === "all") { x.state = "off"; n++; continue; }
        if (x.targets[target]) {
          const others = OUTPUTS.filter((o) => o !== target && x.targets[o]);
          if (others.length) x.targets[target] = false; else x.state = "off";
          n++;
        }
      }
      return { state: s, log: target === "all" ? `cleared every screen (${n})` : `cleared ${OUTPUT_NAMES[target]} (${n})` };
    }
    case "restore": {
      // Puts back a saved copy of the rundown. The copy (`saved`) only ever comes from the room's own storage: sent by
      // a desk, this does nothing. Screen, camera and timer settings stay as they are now, and nothing goes on air.
      if (!saved) return { error: "There is no saved copy to put back." };
      if (Object.values(s.items).some((x) => x.state === "on")) return { error: "Something is on air. Clear all screens first, then restore." };
      const old = normaliseState(saved);
      for (const x of Object.values(old.items)) { x.state = x.state === "on" ? "off" : x.state; delete x.live; }
      s.items = old.items;
      s.order = old.order;
      return { state: s, log: `restored a saved rundown (${s.order.length} items)` };
    }
    case "timer":
      return timerOp(s, op, now, who);
    case "link": {
      const p = op.patch && typeof op.patch === "object" ? op.patch : {};
      const wasFollow = s.link.follow;
      const pick = p.obsTransition;
      if (pick !== undefined && (typeof pick !== "string" || !pick || pick.length > OBS_NAME_MAX)) return { error: "OBS has no transition with that name." };
      // The time of a pick is set here, never by the sender: the link program uses each pick once, by its time.
      s.link = cleanLink({ ...s.link, ...p, names: { ...s.link.names, ...(p.names || {}) },
        obsTransitionAt: pick === undefined ? s.link.obsTransitionAt : Math.max(now, s.link.obsTransitionAt + 1) });
      // Follow switched on while FreeShow is showing a verse: put it on air now.
      const fi = s.items[LINK_ITEM];
      if (!wasFollow && s.link.follow && fi?.live && fi.state !== "on") {
        const r = applyOp(s, { t: "take", id: LINK_ITEM }, { who, now });
        if (!r.error) return { state: r.state, log: "turned Follow FreeShow on" };
      }
      return { state: s, log: pick === undefined ? "changed the FreeShow link or camera settings" : `picked the OBS transition “${pick}”` };
    }
    default:
      return { error: "Unknown action." };
  }
}

function timerOp(s, op, now, who) {
  const tm = s.timer;
  const remaining = () => (tm.mode === "running" ? tm.endsAt - now : tm.remainingMs);
  switch (op.action) {
    case "set": {
      let ms;
      if (typeof op.finishBy === "string" && /^\d{2}:\d{2}$/.test(op.finishBy)) {
        ms = untilClock(op.finishBy, now);
        tm.finishBy = op.finishBy;
      } else {
        const mins = Math.max(0, Math.min(600, Number(op.minutes) || 0));
        ms = Math.round(mins * 60_000);
        tm.finishBy = "";
      }
      tm.label = String(op.label || "").slice(0, 40);
      tm.durationMs = ms;
      tm.remainingMs = ms;
      tm.graceMs = Math.max(0, Math.min(30, Number(op.graceMinutes) || 0)) * 60_000;
      tm.mode = op.start ? "running" : "paused";
      tm.endsAt = now + ms;
      return { state: s, log: `set the speaker timer to ${fmtDur(ms)}${tm.label ? ` (${tm.label})` : ""}` };
    }
    case "start":
      if (tm.mode === "running" || !tm.durationMs) return { state: s };
      tm.endsAt = now + tm.remainingMs; tm.mode = "running";
      return { state: s, log: "started the speaker timer" };
    case "pause":
      if (tm.mode !== "running") return { state: s };
      tm.remainingMs = tm.endsAt - now; tm.mode = "paused";
      return { state: s, log: "paused the speaker timer" };
    case "add": {
      const delta = Math.max(-600_000, Math.min(600_000, Number(op.ms) || 0));
      if (tm.mode === "running") tm.endsAt += delta; else tm.remainingMs += delta;
      tm.durationMs = Math.max(0, tm.durationMs + delta);
      return { state: s };
    }
    case "reset":
      s.timer = { ...emptyState().timer };
      return { state: s, log: "cleared the speaker timer" };
    default:
      return { error: "Unknown timer action." };
  }
}

// ------------------------------------------------------------------ time helpers (UK time)
const fmtCache = new Map();
function partsIn(ts, tz = TZ) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    fmtCache.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
function offsetAt(ts, tz) {
  const p = partsIn(ts, tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ts / 1000) * 1000;
}
/** "2026-12-06T11:00" in UK time → epoch ms. */
export function zonedToUtc(local, tz = TZ) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local || "");
  if (!m) return NaN;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const first = guess - offsetAt(guess, tz);
  return guess - offsetAt(first, tz);
}
/** Milliseconds from now until the next HH:MM in UK time (today, or tomorrow if passed). */
export function untilClock(hhmm, now = Date.now(), tz = TZ) {
  const p = partsIn(now, tz);
  const pad = (n) => String(n).padStart(2, "0");
  let at = zonedToUtc(`${p.y}-${pad(p.mo)}-${pad(p.d)}T${hhmm}`, tz);
  if (at <= now) at += 86_400_000;
  return at - now;
}
export function ukClock(ts = Date.now()) {
  const p = partsIn(ts);
  return `${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`;
}
export function ukDate(ts = Date.now()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(ts));
}
export function fmtDur(ms) {
  const neg = ms < 0;
  let t = Math.round(Math.abs(ms) / 1000);
  const h = Math.floor(t / 3600); t -= h * 3600;
  const m = Math.floor(t / 60); const sec = t - m * 60;
  const body = h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
  return neg ? `+${body}` : body;
}

/** Speaker timer view: remaining ms and which phase it is in (brief §3.5, category 17). */
export function timerView(tm, now = Date.now()) {
  if (!tm || tm.mode === "idle" || !tm.durationMs) return { phase: "idle", remainingMs: 0 };
  const remainingMs = tm.mode === "running" ? tm.endsAt - now : tm.remainingMs;
  let phase = "ok";
  if (remainingMs <= 0) phase = -remainingMs <= (tm.graceMs || 0) ? "grace" : "over";
  else if (remainingMs <= 60_000) phase = "1min";
  else if (remainingMs <= 120_000) phase = "2min";
  else if (remainingMs <= 300_000) phase = "5min";
  return { phase, remainingMs, paused: tm.mode === "paused" };
}
