// Camera frames: the single source of window geometry, in 1920×1080 stage pixels (brief §3.7).
// Used by the screens (to cut the windows), the editor's OBS position box, automatic camera placement (camPlan)
// and the Broadcast Kit (PNG/WebM, OBS scenes, FreeShow overlays). Pure JavaScript, no DOM.

export const STAGE = { w: 1920, h: 1080 };
export const SOURCES = ["Camera 1", "Camera 2", "Camera 3", "Camera 4", "Slides", "Guest", "Nothing"];
export const SOURCE_KEYS = { "Camera 1": "cam1", "Camera 2": "cam2", "Camera 3": "cam3", "Camera 4": "cam4", Slides: "camSlides", Guest: "camGuest" };
const R = 18; // window corner radius

// num, id, name, how many windows, default labels and sources, extra fields
export const FRAMES = [
  { num: 76, id: "full", name: "Full Camera Frame", n: 1, labels: ["Live"], sources: ["Camera 1"] },
  { num: 80, id: "pip", name: "Picture-in-Picture", n: 2, labels: ["Main", "Inset"], sources: ["Camera 1", "Camera 2"] },
  { num: 81, id: "dual", name: "Dual Camera", n: 2, labels: ["Camera 1", "Camera 2"], sources: ["Camera 1", "Camera 2"] },
  { num: 83, id: "split", name: "Split Screen", n: 2, labels: ["Left", "Right"], sources: ["Camera 1", "Camera 2"] },
  { num: 82, id: "triple", name: "Triple Camera", n: 3, labels: ["Main", "Camera 2", "Camera 3"], sources: ["Camera 1", "Camera 2", "Camera 3"] },
  { num: 239, id: "quad", name: "Quad Multi-Camera", n: 4, labels: ["Camera 1", "Camera 2", "Camera 3", "Camera 4"], sources: ["Camera 1", "Camera 2", "Camera 3", "Camera 4"] },
  { num: 86, id: "scripture", name: "Camera + Scripture", n: 1, labels: ["Speaker"], sources: ["Camera 1"] },
  { num: 87, id: "lyrics", name: "Camera + Lyrics", n: 1, labels: ["Worship"], sources: ["Camera 1"] },
  { num: 88, id: "present", name: "Camera + Presentation", n: 2, labels: ["Slides", "Speaker"], sources: ["Slides", "Camera 1"] },
  { num: 89, id: "interview", name: "Interview / Testimony", n: 2, labels: ["Host", "Guest"], sources: ["Camera 1", "Camera 2"] },
  { num: 90, id: "guest", name: "Guest Video Call", n: 2, labels: ["Guest", "Here"], sources: ["Guest", "Camera 1"] },
  { num: 84, id: "vertical", name: "Vertical Camera", n: 1, labels: ["Live"], sources: ["Camera 1"] },
  { num: 91, id: "border", name: "Live Camera Border", n: 1, labels: ["Live"], sources: ["Camera 1"] },
  { num: 92, id: "corners", name: "Corners", n: 1, labels: ["Live"], sources: ["Camera 1"] },
  { num: 240, id: "announce", name: "Camera + Announcement", n: 1, labels: ["Live"], sources: ["Camera 1"] },
  { num: 241, id: "countdown", name: "Camera + Countdown", n: 1, labels: ["Live"], sources: ["Camera 1"] },
  { num: 93, id: "multiid", name: "Multi-Camera ID", n: 4, labels: ["Camera 1", "Camera 2", "Camera 3", "Camera 4"], sources: ["Camera 1", "Camera 2", "Camera 3", "Camera 4"] },
];
export const FRAME_BY_ID = Object.fromEntries(FRAMES.map((f) => [f.id, f]));

const t = (key, label, max, def = "") => ({ key, label, type: "text", max, def });
const a = (key, label, max, def = "") => ({ key, label, type: "textarea", max, def });
const s = (key, label, options, def) => ({ key, label, type: "select", options, def });
const n = (key, label, min, max, def) => ({ key, label, type: "number", min, max, def });
const g = (key, label, def) => ({ key, label, type: "toggle", def });

/** Editor fields for a frame (shared look/margin/gap/labels, per-window label + camera source, and the frame's own). */
export function frameFields(f) {
  const own = {
    pip: [n("size", "Inset size (% of width)", 15, 50, 28), s("corner", "Inset corner", ["bottom-right", "bottom-left", "top-right", "top-left"], "bottom-right")],
    split: [n("ratio", "First window width %", 30, 75, 50)],
    scripture: [n("ratio", "Camera width %", 35, 75, 58), s("side", "Camera on the", ["left", "right"], "left"), t("ref", "Reference", 60, "Acts 10:38"),
      a("text", "Verse text", 3000, "How God anointed Jesus of Nazareth with the Holy Ghost and with power: who went about doing good, and healing all that were oppressed of the devil; for God was with him.")],
    lyrics: [a("text", "Lyrics (one line per line, blank line between verses)", 4000, "Amazing grace, how sweet the sound\nThat saved a wretch like me"), n("lines", "Lines per screen", 1, 2, 2)],
    present: [t("caption", "Caption", 80, "Today's message")],
    interview: [t("name1", "Name 1", 50, "Host name"), t("title1", "Title 1", 60, "Photizo Fire"), t("name2", "Name 2", 50, "Guest name"), t("title2", "Title 2", 60, "Testimony")],
    guest: [t("from", "Joining us from", 60, "Lagos, Nigeria")],
    vertical: [t("caption", "Caption", 80, "Live from Scarborough")],
    announce: [t("kicker", "Kicker", 40, "This week"), t("heading", "Heading", 70, "Prayer & Fire Night"), a("body", "Details", 300, "Friday 19:00 · Scarborough & online")],
    countdown: [t("heading", "Heading", 50, "Service starts in"), { key: "at", label: "Starts at (UK time)", type: "datetime", def: "" }],
    multiid: [s("layout", "Grid layout", ["quad", "dual", "triple", "split"], "quad")],
  }[f.id] || [];
  const plainFrame = ["border", "corners", "multiid"].includes(f.id);
  const base = [s("look", "Look", ["bold", "flat"], "bold"), n("margin", "Outer margin (px)", 0, 200, f.id === "border" || f.id === "corners" ? 30 : 60),
    n("gap", "Gap (px)", 0, 120, 24), g("labels", "Show window labels", !plainFrame || f.id === "multiid")];
  const wins = [];
  for (let i = 0; i < f.n; i++) {
    wins.push(t(`l${i + 1}`, `Window ${i + 1} label`, 30, f.labels[i]));
    wins.push(s(`s${i + 1}`, `Window ${i + 1} camera`, SOURCES, f.sources[i]));
  }
  return [...base, ...own, ...wins];
}
export const frameSample = (f) => Object.fromEntries(frameFields(f).map((x) => [x.key, x.def]));

// ---------------------------------------------------------------- geometry
const r16 = (w) => (w * 9) / 16;
// Round the edges, not the sizes, so neighbouring windows share an exact edge and never overlap.
const box = (x, y, w, h, extra = {}) => {
  const x0 = Math.round(x), y0 = Math.round(y);
  return { x: x0, y: y0, w: Math.round(x + w) - x0, h: Math.round(y + h) - y0, r: R, ...extra };
};

function grid(kind, m, gap) {
  const cw = STAGE.w - 2 * m, ch = STAGE.h - 2 * m;
  if (kind === "dual") {
    let w = (cw - gap) / 2, h = r16(w);
    if (h > ch) { h = ch; w = (h * 16) / 9; }
    const y = (STAGE.h - h) / 2, x0 = (STAGE.w - (2 * w + gap)) / 2;
    return [box(x0, y, w, h), box(x0 + w + gap, y, w, h)];
  }
  if (kind === "quad") {
    let w = (cw - gap) / 2, h = r16(w);
    if (2 * h + gap > ch) { h = (ch - gap) / 2; w = (h * 16) / 9; }
    const x0 = (STAGE.w - (2 * w + gap)) / 2, y0 = (STAGE.h - (2 * h + gap)) / 2;
    return [box(x0, y0, w, h), box(x0 + w + gap, y0, w, h), box(x0, y0 + h + gap, w, h), box(x0 + w + gap, y0 + h + gap, w, h)];
  }
  if (kind === "triple") {
    // big 16:9 + two stacked 16:9 that fill the width exactly: a + gap + s = cw and a·9/16 = 2·s·9/16 + gap
    let s = (cw - gap - (16 * gap) / 9) / 3, A = 2 * s + (16 * gap) / 9;
    if (r16(A) > ch) { const k = ch / r16(A); s *= k; A *= k; }
    const x0 = (STAGE.w - (A + gap + s)) / 2, y0 = (STAGE.h - r16(A)) / 2;
    return [box(x0, y0, A, r16(A)), box(x0 + A + gap, y0, s, r16(s)), box(x0 + A + gap, y0 + r16(s) + gap, s, r16(s))];
  }
  return null;
}

/**
 * Geometry for a frame with its data: { windows: [{x,y,w,h,r,label,source,plain?}], panels: [{kind,x,y,w,h}],
 * panel: draw the opaque branded panel?, ring/corners: special outlines }.
 */
export function frameGeometry(id, d) {
  const f = FRAME_BY_ID[id];
  const m = d.margin, gap = d.gap;
  const cw = STAGE.w - 2 * m, ch = STAGE.h - 2 * m;
  let wins = [], panels = [], panel = true, special = null;
  switch (id) {
    case "full": wins = [box(m, m, cw, ch)]; break;
    case "pip": {
      panel = false;
      const w = (STAGE.w * d.size) / 100, h = r16(w), inset = Math.max(m, 24);
      const x = d.corner.endsWith("left") ? inset : STAGE.w - inset - w;
      const y = d.corner.startsWith("top") ? inset : STAGE.h - inset - h;
      wins = [box(0, 0, STAGE.w, STAGE.h, { r: 0, plain: true }), box(x, y, w, h)];
      break;
    }
    case "dual": wins = grid("dual", m, gap); break;
    case "quad": wins = grid("quad", m, gap); break;
    case "triple": wins = grid("triple", m, gap); break;
    case "split": {
      const w1 = ((cw - gap) * d.ratio) / 100;
      wins = [box(m, m, w1, ch), box(m + w1 + gap, m, cw - gap - w1, ch)];
      break;
    }
    case "scripture": {
      const wc = ((cw - gap) * d.ratio) / 100, wp = cw - gap - wc;
      const left = d.side === "left";
      wins = [box(left ? m : m + wp + gap, m, wc, ch)];
      panels = [{ kind: "scripture", ...box(left ? m + wc + gap : m, m, wp, ch) }];
      break;
    }
    case "lyrics": {
      const band = Math.min(260, ch * 0.3);
      wins = [box(m, m, cw, ch - gap - band)];
      panels = [{ kind: "lyrics", ...box(m, m + ch - band, cw, band) }];
      break;
    }
    case "present": {
      let sW = cw * 0.28, A = cw - gap - sW;
      if (r16(A) > ch) { A = (ch * 16) / 9; sW = cw - gap - A; }
      const y0 = (STAGE.h - r16(A)) / 2;
      wins = [box(m, y0, A, r16(A)), box(m + A + gap, y0, sW, r16(sW))];
      panels = [{ kind: "caption", ...box(m + A + gap, y0 + r16(sW) + gap, sW, r16(A) - r16(sW) - gap) }];
      break;
    }
    case "interview": {
      wins = grid("dual", m, gap);
      panels = wins.map((w, i) => ({ kind: `strap${i + 1}`, ...box(w.x + 24, w.y + w.h - 130, Math.min(w.w - 48, 560), 106) }));
      break;
    }
    case "guest": {
      let sW = cw * 0.3, A = cw - gap - sW;
      if (r16(A) > ch) { A = (ch * 16) / 9; sW = cw - gap - A; }
      const y0 = (STAGE.h - r16(A)) / 2;
      wins = [box(m, y0, A, r16(A)), box(m + A + gap, y0, sW, r16(sW))];
      panels = [{ kind: "from", ...box(m + A + gap, y0 + r16(sW) + gap, sW, r16(A) - r16(sW) - gap) }];
      break;
    }
    case "vertical": {
      const h = ch, w = (h * 9) / 16, x = (STAGE.w - w) / 2;
      wins = [box(x, m, w, h)];
      const pw = Math.min(520, (STAGE.w - w) / 2 - m - gap);
      panels = [{ kind: "caption", ...box(x + w + gap, STAGE.h / 2 - 90, pw, 180) }];
      break;
    }
    case "border": panel = false; special = "ring"; wins = [box(m, m, cw, ch)]; break;
    case "corners": panel = false; special = "corners"; wins = [box(m, m, cw, ch, { r: 0 })]; break;
    case "announce": case "countdown": {
      const wc = (cw - gap) * 0.6;
      wins = [box(m, m, wc, ch)];
      panels = [{ kind: id, ...box(m + wc + gap, m, cw - gap - wc, ch) }];
      break;
    }
    case "multiid": {
      panel = false; special = "labels";
      wins = d.layout === "split" ? [box(m, m, (cw - gap) / 2, ch), box(m + (cw - gap) / 2 + gap, m, (cw - gap) / 2, ch)] : grid(d.layout, m, gap);
      break;
    }
  }
  wins = wins.map((w, i) => ({ ...w, label: d[`l${i + 1}`] ?? f.labels[i], source: d[`s${i + 1}`] ?? f.sources[i] }));
  return { windows: wins, panels, panel, special };
}

/** Maps a rectangle through an item's move/resize: scale about the stage centre, then offset (brief §3.7). */
export function placed(rect, pos) {
  if (!pos) return rect;
  const sc = Math.min(2.5, Math.max(0.3, Number(pos.s) || 1));
  const cx = STAGE.w / 2, cy = STAGE.h / 2;
  return { ...rect, x: Math.round(cx + (rect.x - cx) * sc + (Number(pos.x) || 0)), y: Math.round(cy + (rect.y - cy) * sc + (Number(pos.y) || 0)),
    w: Math.round(rect.w * sc), h: Math.round(rect.h * sc) };
}

// ---------------------------------------------------------------- automatic camera placement (brief §3.8)
// follow: show/hide FreeShow Scripture automatically. ndiSource/ndiOn: the NDI switch (a source enabled or disabled
// in every OBS scene). camAuto: automatic camera placement (off by default).
export const OBS_NAME_MAX = 100;
export const LINK_DEFAULTS = { follow: true, ndiSource: "", ndiOn: false, camAuto: false, camFit: "fill", names: { cam1: "Camera 1", cam2: "Camera 2", cam3: "Camera 3", cam4: "Camera 4", camSlides: "Slides", camGuest: "Guest" }, obsTransition: "", obsTransitionAt: 0 };

export function cleanLink(raw) {
  const out = structuredClone(LINK_DEFAULTS);
  if (!raw || typeof raw !== "object") return out;
  if (typeof raw.camAuto === "boolean") out.camAuto = raw.camAuto;
  if (typeof raw.follow === "boolean") out.follow = raw.follow;
  if (typeof raw.ndiOn === "boolean") out.ndiOn = raw.ndiOn;
  if (typeof raw.ndiSource === "string") out.ndiSource = raw.ndiSource.trim().slice(0, 80);
  // The OBS scene transition picked in Control, and when. A name is used exactly as OBS has it, or not at all.
  if (typeof raw.obsTransition === "string" && raw.obsTransition.length <= OBS_NAME_MAX) out.obsTransition = raw.obsTransition;
  if (Number.isFinite(raw.obsTransitionAt) && raw.obsTransitionAt >= 0) out.obsTransitionAt = raw.obsTransitionAt;
  if (raw.camFit === "fill" || raw.camFit === "fit") out.camFit = raw.camFit;
  for (const k of Object.keys(out.names)) {
    const v = raw.names?.[k];
    if (typeof v === "string" && v.trim()) out.names[k] = v.trim().slice(0, 60);
  }
  return out;
}

/**
 * What the link program should do in OBS. null when automatic placement is off. Otherwise
 * { fit, place: [{ name, x, y, w, h }], hide: [names] } for the frame on air on OBS, or — with no frame — Camera 1
 * full screen and the other named cameras hidden.
 */
export function camPlan(state, frameTemplateId) {
  const link = cleanLink(state.link);
  if (!link.camAuto) return null;
  const all = Object.values(link.names);
  const frame = (state.order || []).map((id) => state.items[id])
    .filter((it) => it && it.state === "on" && it.slot === "frame" && it.targets?.obs)
    .sort((x, y) => y.takenAt - x.takenAt)[0];
  if (!frame) {
    return { fit: link.camFit, place: [{ name: link.names.cam1, x: 0, y: 0, w: STAGE.w, h: STAGE.h }], hide: all.filter((n) => n !== link.names.cam1) };
  }
  const geo = frameGeometry(frameTemplateId(frame.template), frame.data);
  const place = [];
  for (const w of geo.windows) {
    const key = SOURCE_KEYS[w.source];
    if (!key) continue; // "Nothing"
    const name = link.names[key];
    if (place.some((p) => p.name === name)) continue; // a camera can only be in one place
    const r = placed(w, frame.pos?.obs);
    place.push({ name, x: r.x, y: r.y, w: r.w, h: r.h });
  }
  return { fit: link.camFit, place, hide: all.filter((n) => !place.some((p) => p.name === n)) };
}
