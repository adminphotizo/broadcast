// Draws one graphic as DOM. Shared by the screens (/o/obs, /o/freeshow, /o/stage) and the desk's previews.
// All text goes in with textContent, so nothing typed can become markup.
import { TEMPLATE_BY_ID, pagesOf, pageIndex, timerView, fmtDur, zonedToUtc, ukClock, ukDate, layerOf } from "./core.js";
import { frameGeometry, STAGE } from "./frames.js";
import { youtubeId, youtubeSrc } from "./youtube.js";

const h = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null && text !== "") n.textContent = text;
  return n;
};
const logo = (cls = "g-logo") => { const i = h("img", cls); i.src = "/assets/logo-white.png"; i.alt = ""; return i; };
const mark = (cls = "g-mark") => { const i = h("img", cls); i.src = "/assets/mark-white.png"; i.alt = ""; return i; };

const part = (el, key) => { el.dataset.part = key; return el; }; // can be moved on its own (parts.js)

/**
 * The wrapper that carries a graphic's position on one screen. The graphic inside keeps `transform` for its entrance.
 * Everything scales about the centre of the 1920×1080 stage, the same as placed() in frames.js, so camera windows and
 * cameras stay together. Set from script: the page's security rules block style attributes in HTML.
 */
export function wrapGraphic(item, ctx) {
  const w = h("div", "place");
  w.append(renderGraphic(item, ctx));
  return w;
}
// The safe margin draws graphics in from the edges. Camera frames must match the cameras, and full-screen graphics
// fill the screen and already keep their words well inside it, so neither is touched.
export const safeScale = (item, cfg) => (["frame", "fullscreen", "background", "transition"].includes(item.slot) ? 1 : 1 - (2 * (cfg?.safeArea || 0)) / 100);
const move = (p, k = 1) => { const s = (p?.s ?? 1) * k; return p || s !== 1 ? `translate(${p?.x ?? 0}px, ${p?.y ?? 0}px) scale(${s})` : ""; };
/** Puts a wrapped graphic and its parts where they belong on a screen. Never redraws it. */
export function applyPlace(wrap, item, output, cfg) {
  wrap.style.transform = move(item.pos?.[output], safeScale(item, cfg));
  for (const el of wrap.querySelectorAll("[data-part]")) el.style.transform = move(item.parts?.[output]?.[el.dataset.part]);
  // Picture in picture: corner, size and border are set here too, so changing them never restarts the video.
  const pip = wrap.querySelector(".yt-pip");
  if (pip) {
    const d = item.data;
    pip.className = `yt-pip corner-${d.corner}${d.border === "none" ? "" : " bordered"}`;
    pip.style.width = `${Math.round((d.size / 100) * STAGE.w)}px`;
  }
}

/**
 * A Broadcast Kit video. ctx.still (the editor, which redraws as you type) shows its poster picture instead.
 * Always muted: the kit has no sound, and browsers only start muted videos by themselves.
 */
function kitMedia(t, ctx) {
  const file = `/kit/media/PFGM-${t.media}`;
  if (t.still || ctx.still) { const i = h("img", "kit-media"); i.src = t.still ? `${file}.png` : `${file}-poster.png`; i.alt = ""; return i; }
  const v = h("video", "kit-media");
  Object.assign(v, { muted: true, autoplay: true, playsInline: true, loop: !t.secs, preload: "auto", src: `${file}.webm` });
  return v;
}
/** The stings' files, so a screen can fetch them before they are needed. */
export const stingFiles = () => Object.values(TEMPLATE_BY_ID).filter((t) => t.secs).map((t) => `/kit/media/PFGM-${t.media}.webm`);

/** Builds the element for an item. ctx = { now(), output, quiet: always mute (previews), still: pictures instead of videos }. */
export function renderGraphic(item, ctx) {
  const t = TEMPLATE_BY_ID[item.template];
  const d = item.data || {};
  const root = h("div", `g g-${t.kind} slot-${item.slot}`);
  root.dataset.id = item.id;
  const pages = pagesOf(item);
  const page = pages[pageIndex(item)] || "";

  switch (t.kind) {
    case "lyrics": {
      const plate = h("div", "lt-plate lt-lyrics");
      plate.append(mark("lt-badge"));
      const body = h("div", "lt-body fit");
      for (const line of page.split("\n")) body.append(h("div", "lyric-line", line));
      plate.append(body);
      root.append(plate);
      break;
    }
    case "verse": {
      const plate = h("div", "lt-plate lt-verse");
      plate.append(part(h("div", "verse-ref", `${d.ref || ""}${d.version ? ` · ${d.version}` : ""}`), "ref"));
      plate.append(part(h("div", "verse-text fit", page), "text"));
      root.append(plate);
      break;
    }
    case "verseFull": {
      root.append(h("div", "fs-bg"));
      const box = h("div", "vf-box");
      box.append(part(h("div", "vf-ref", `${d.ref || ""}${d.version ? ` · ${d.version}` : ""}`), "ref"));
      box.append(part(h("div", "vf-text fit", page), "text"));
      if (pages.length > 1) box.append(part(h("div", "vf-page", `${pageIndex(item) + 1} / ${pages.length}`), "page"));
      root.append(box);
      break;
    }
    case "sermon": {
      const plate = h("div", "lt-plate lt-sermon");
      plate.append(mark("lt-badge"));
      const col = h("div", "lt-col");
      if (d.series) col.append(part(h("div", "lt-kicker", d.series), "series"));
      col.append(part(h("div", "lt-name fit-line", d.title), "title"));
      if (d.speaker) col.append(part(h("div", "lt-title", d.speaker), "speaker"));
      plate.append(col);
      root.append(plate);
      break;
    }
    case "strap": {
      root.classList.add(`align-${d.align || "left"}`);
      const plate = h("div", "lt-plate lt-strap");
      plate.append(mark("lt-badge"));
      const col = h("div", "lt-col");
      col.append(part(h("div", "lt-name fit-line", d.name), "name"));
      const sub = [d.title, d.dept].filter(Boolean).join(" · ");
      if (sub) col.append(part(h("div", "lt-title", sub), "title"));
      plate.append(col);
      root.append(plate);
      break;
    }
    case "card": {
      root.append(h("div", "fs-bg"));
      const card = h("div", "card");
      const side = h("div", "card-side"); side.append(logo("card-logo"));
      const main = h("div", "card-main");
      if (d.kicker) main.append(part(h("div", "gcard-kicker", d.kicker), "kicker"));
      main.append(part(h("div", "card-heading fit-line", d.heading), "heading"));
      if (d.body) main.append(part(h("div", "card-body fit", d.body), "body"));
      const meta = part(h("div", "card-meta"), "meta");
      if (d.when) meta.append(h("span", "card-when", d.when));
      if (d.where) meta.append(h("span", "card-where", d.where));
      if (d.when || d.where) main.append(meta);
      card.append(side, main);
      root.append(card);
      break;
    }
    case "live": {
      root.classList.add(`corner-${d.corner || "top-left"}`);
      const b = h("div", "live-badge");
      b.append(h("span", "live-dot"), h("span", null, d.label || "LIVE"));
      root.append(b);
      break;
    }
    case "bug": {
      root.classList.add(`corner-${d.corner || "top-right"}`);
      const i = logo("bug-logo");
      i.style.opacity = String((d.opacity ?? 85) / 100);
      root.append(i);
      break;
    }
    case "copyright": {
      const bar = h("div", "copy-bar");
      const bits = [d.song && `“${d.song}”`, d.writers, d.copy && `© ${d.copy.replace(/^©\s*/, "")}`,
        d.ccliSong && `CCLI song ${d.ccliSong}`, d.ccliLicence && `CCLI licence ${d.ccliLicence}`].filter(Boolean);
      bar.textContent = bits.join("  ·  ");
      root.append(bar);
      break;
    }
    case "countdown": {
      root.append(h("div", "fs-bg"));
      const box = h("div", "cd-box");
      box.append(part(logo("cd-logo"), "logo"));
      box.append(part(h("div", "cd-heading", d.heading || "Starting in"), "heading"));
      const tiles = part(h("div", "cd-tiles"), "time");
      tiles.dataset.tick = "countdown";
      tiles.dataset.at = String(zonedToUtc(d.at));
      tiles.dataset.after = d.after || "";
      box.append(tiles);
      root.append(box);
      break;
    }
    case "timerCorner": {
      const b = h("div", "tc-box");
      b.dataset.tick = "timer";
      root.append(b);
      break;
    }
    case "ticker": {
      if (t.emergency) root.classList.add("emergency");
      const bar = h("div", "tk-bar");
      const label = h("div", "tk-label", d.label || t.name);
      if (d.date) label.append(h("span", "tk-date", ukDate(ctx.now())));
      const track = h("div", "tk-track");
      const run = h("div", "tk-run");
      run.dataset.text = (d.text || "").replace(/\s+/g, " ").trim();
      run.dataset.speed = String(d.speed || 3); // fitAll fills the bar once it can be measured
      track.append(run);
      bar.append(label, track);
      root.append(bar);
      break;
    }
    case "sting":
    case "kitBg":
      root.append(kitMedia(t, ctx));
      break;
    case "kitLogo":
      root.classList.add(`corner-${d.corner}`);
      root.append(kitMedia(t, ctx));
      break;
    case "kitLower":
      root.append(kitMedia(t, ctx), part(h("div", "kl-name fit-line", d.name), "name"));
      if (d.title) root.append(part(h("div", "kl-title fit-line", d.title), "title"));
      break;
    case "youtube": {
      const box = h("div", t.pip ? "yt-pip" : "yt-full");
      const src = youtubeSrc(d, ctx.quiet);
      if (ctx.still) box.append(h("div", "yt-note", src ? `YouTube video ${youtubeId(d.url)}. It plays on the screens and in the live previews.` : "Paste a YouTube link"));
      else if (src) {
        const f = h("iframe", "yt-player");
        f.title = "YouTube video";
        f.allow = "autoplay; encrypted-media";
        f.referrerPolicy = "strict-origin-when-cross-origin"; // YouTube won't play without one; the rest of the site sends none
        f.src = src;
        box.append(f);
      }
      root.append(box);
      break;
    }
    case "frame":
      renderFrame(root, item, t, d, page, pages, ctx);
      break;
    case "stageTimer": {
      const box = h("div", "st-box");
      box.dataset.tick = "stage";
      if (d.next) box.dataset.next = d.next;
      root.append(box);
      break;
    }
    default:
      root.append(h("div", null, t.name));
  }
  return root;
}

// ---------------------------------------------------------------- camera frames
const SVG = "http://www.w3.org/2000/svg";
const sv = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (parent) parent.append(n);
  return n;
};
const rr = (x, y, w, h, r) => (r ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  : `M${x} ${y}H${x + w}V${y + h}H${x}Z`);
let frameSeq = 0;

/** Draws a camera frame: an opaque branded panel with see-through windows (one SVG path, even-odd), outlines,
 *  labels and text panels. The cameras themselves come from OBS underneath. ctx.hideText hides labels and panel text. */
function renderFrame(root, item, t, d, page, pages, ctx) {
  const geo = frameGeometry(t.frame, d);
  const bold = d.look !== "flat";
  const uid = `fr${++frameSeq}`;
  root.classList.add(`fr-${t.frame}`, bold ? "fr-bold" : "fr-flat");
  const svg = sv("svg", { viewBox: `0 0 ${STAGE.w} ${STAGE.h}`, width: STAGE.w, height: STAGE.h, class: "fr-svg" }, root);
  const defs = sv("defs", {}, svg);
  const lg = (id, stops, x2 = 1, y2 = 1) => { const g = sv("linearGradient", { id: `${uid}-${id}`, x1: 0, y1: 0, x2, y2 }, defs); for (const [o, c, a = 1] of stops) sv("stop", { offset: o, "stop-color": c, "stop-opacity": a }, g); };
  lg("panel", [[0, "#3a1d78"], [0.55, "#1d0f3d"], [1, "#120a2a"]]);
  lg("metal", [[0, "#fff3c4"], [0.3, "#ffc857"], [0.55, "#b77a1c"], [0.8, "#ffd98a"], [1, "#ff9f43"]], 1, 0);
  lg("rib", [[0, "#ff6fc0", 0], [0.2, "#ff6fc0"], [0.6, "#ff9f43"], [1, "#8b6cff", 0]], 1, 0);
  const holes = geo.windows.filter((w) => !w.plain);
  if (geo.panel) {
    const mask = sv("mask", { id: `${uid}-m` }, defs);
    sv("rect", { width: STAGE.w, height: STAGE.h, fill: "#fff" }, mask);
    for (const w of holes) sv("path", { d: rr(w.x, w.y, w.w, w.h, w.r), fill: "#000" }, mask);
    sv("path", { d: `M0 0H${STAGE.w}V${STAGE.h}H0Z` + holes.map((w) => rr(w.x, w.y, w.w, w.h, w.r)).join(""), "fill-rule": "evenodd",
      fill: bold ? `url(#${uid}-panel)` : "#1d0f3d", class: "fr-panel" }, svg);
    if (bold) { // brand ribbon along the bottom, kept off the windows by the mask
      const g = sv("g", { mask: `url(#${uid}-m)` }, svg);
      sv("path", { d: `M-20 ${STAGE.h - 34}C${STAGE.w * 0.3} ${STAGE.h - 70} ${STAGE.w * 0.62} ${STAGE.h - 8} ${STAGE.w + 20} ${STAGE.h - 46}`, stroke: `url(#${uid}-rib)`, "stroke-width": 10, fill: "none", class: "fr-ribbon" }, g);
      sv("path", { d: `M-20 ${STAGE.h - 16}C${STAGE.w * 0.35} ${STAGE.h - 44} ${STAGE.w * 0.66} ${STAGE.h + 4} ${STAGE.w + 20} ${STAGE.h - 26}`, stroke: `url(#${uid}-rib)`, "stroke-width": 4, fill: "none", opacity: 0.7 }, g);
    }
  }
  if (geo.special === "ring") {
    const w = geo.windows[0];
    const ring = h("div", "fr-ring");
    Object.assign(ring.style, { left: `${w.x - 8}px`, top: `${w.y - 8}px`, width: `${w.w + 16}px`, height: `${w.h + 16}px`, borderRadius: `${w.r + 8}px` });
    root.append(ring);
  } else if (geo.special === "corners") {
    const w = geo.windows[0], L = Math.min(140, w.w / 5);
    const c = (x, y, dx, dy) => `M${x} ${y + dy * L}V${y}H${x + dx * L}`;
    sv("path", { d: [c(w.x, w.y, 1, 1), c(w.x + w.w, w.y, -1, 1), c(w.x + w.w, w.y + w.h, -1, -1), c(w.x, w.y + w.h, 1, -1)].join(""),
      stroke: bold ? `url(#${uid}-metal)` : "#ffc857", "stroke-width": bold ? 12 : 6, fill: "none", "stroke-linecap": "round", class: "fr-corners" }, svg);
  } else if (geo.special !== "labels") {
    for (const w of holes) {
      const dpath = rr(w.x, w.y, w.w, w.h, w.r);
      if (bold) {
        sv("path", { d: dpath, stroke: "#0a0418", "stroke-width": 12, fill: "none", opacity: 0.55 }, svg);        // bevel shadow
        sv("path", { d: dpath, stroke: `url(#${uid}-metal)`, "stroke-width": 7, fill: "none" }, svg);              // metallic edge
        const inner = rr(w.x + 5, w.y + 5, w.w - 10, w.h - 10, Math.max(0, w.r - 5));
        sv("path", { d: inner, stroke: "rgba(255,255,255,.35)", "stroke-width": 1.5, fill: "none" }, svg);         // inner highlight
        sv("path", { d: dpath, stroke: "#fffbe8", "stroke-width": 7, fill: "none", pathLength: 1000, class: "fr-sweep" }, svg);
      } else {
        sv("path", { d: dpath, stroke: "#c9b8ff", "stroke-width": 2.5, fill: "none" }, svg);
        sv("path", { d: dpath, stroke: "#ffc857", "stroke-width": 2.5, fill: "none", pathLength: 1000, class: "fr-sweep fr-sweep-flat" }, svg);
      }
    }
  }
  if (t.frame === "full" && geo.panel && d.margin >= 40 && !ctx.hideText) {
    const lg2 = h("img", "fr-logo"); lg2.src = "/assets/logo-white.png"; lg2.alt = "";
    const hgt = Math.min(110, d.margin * 0.8);
    Object.assign(lg2.style, { height: `${hgt}px`, right: `${d.margin + 20}px`, top: `${(d.margin - hgt) / 2}px` });
    root.append(lg2);
  }
  // window labels
  if (d.labels && !ctx.hideText) {
    for (const w of geo.windows) {
      if (w.plain || !w.label) continue;
      const chip = h("div", "fr-label", w.label);
      Object.assign(chip.style, { left: `${w.x + 22}px`, top: `${w.y + w.h - 64}px`, maxWidth: `${w.w - 44}px` });
      root.append(chip);
    }
  }
  // text panels
  for (const p of geo.panels) {
    const el = h("div", `fr-pane fr-pane-${p.kind}`);
    Object.assign(el.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` });
    root.append(el);
    if (ctx.hideText) continue;
    if (p.kind === "scripture") {
      el.append(h("div", "fp-ref", d.ref));
      el.append(h("div", "fp-verse fit", page));
      if (pages.length > 1) el.append(h("div", "fp-page", `${pageIndex(item) + 1} / ${pages.length}`));
    } else if (p.kind === "lyrics") {
      const b = h("div", "fp-lyrics fit");
      for (const line of page.split("\n")) b.append(h("div", null, line));
      el.append(b);
    } else if (p.kind === "caption") {
      const m = h("img", "fp-mark"); m.src = "/assets/mark-white.png"; m.alt = "";
      el.append(m, h("div", "fp-caption fit", d.caption));
    } else if (p.kind === "strap1" || p.kind === "strap2") {
      const i = p.kind.slice(-1);
      el.append(h("div", "fp-name fit-line", d[`name${i}`]), h("div", "fp-title", d[`title${i}`]));
    } else if (p.kind === "from") {
      el.append(h("div", "fp-kicker", "Joining us from"), h("div", "fp-heading fit", d.from));
    } else if (p.kind === "announce") {
      if (d.kicker) el.append(h("div", "fp-kicker", d.kicker));
      el.append(h("div", "fp-heading fit-line", d.heading));
      if (d.body) el.append(h("div", "fp-body fit", d.body));
    } else if (p.kind === "countdown") {
      el.append(h("div", "fp-heading", d.heading));
      const tiles = h("div", "cd-tiles fp-tiles");
      tiles.dataset.tick = "countdown"; tiles.dataset.at = String(zonedToUtc(d.at)); tiles.dataset.after = "Starting now";
      el.append(tiles);
    }
  }
}

// A scroll's text, repeated until half of it is at least as wide as the bar. It then slides by exactly that half and
// starts again, so the bar is always full and the join never shows.
const SCROLL_SPEED = [0, 28, 42, 60, 80, 105]; // pixels a second
function fillScroll(run) {
  const text = run.dataset.text, bar = run.parentElement.clientWidth;
  if (!text || !bar) { run.replaceChildren(); return; }
  const lap = (n) => Array.from({ length: n }, () => [h("span", null, text), h("span", "tk-gap", "•")]).flat();
  run.replaceChildren(...lap(2));
  const one = run.offsetWidth / 2;
  const n = Math.max(1, Math.ceil(bar / one));
  if (n > 1) run.replaceChildren(...lap(2 * n));
  run.style.setProperty("--dur", `${(n * one) / SCROLL_SPEED[run.dataset.speed]}s`);
}

/** Fills the scrolls, and shrinks text marked .fit / .fit-line until it fits its box (text never overflows). */
export function fitAll(root) {
  for (const run of root.querySelectorAll(".tk-run")) fillScroll(run);
  for (const el of root.querySelectorAll(".fit, .fit-line")) {
    el.style.fontSize = "";
    let size = parseFloat(getComputedStyle(el).fontSize) || 40;
    const min = size * 0.45;
    let guard = 40;
    while (guard-- > 0 && size > min && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
      size *= 0.93;
      el.style.fontSize = `${size}px`;
    }
  }
}

/** Updates live numbers (countdowns, timers, clocks). Call a few times a second. */
export function tickAll(root, timer, now) {
  for (const el of root.querySelectorAll("[data-tick]")) {
    const kind = el.dataset.tick;
    if (kind === "countdown") {
      const at = Number(el.dataset.at);
      const left = Number.isFinite(at) ? at - now : NaN;
      let key;
      if (!Number.isFinite(left)) key = "unset";
      else if (left <= 0) key = left > -15 * 60_000 ? "after" : "done";
      else {
        const s = Math.floor(left / 1000);
        const parts = [["days", Math.floor(s / 86400)], ["hours", Math.floor(s / 3600) % 24], ["mins", Math.floor(s / 60) % 60], ["secs", s % 60]];
        const shown = parts[0][1] > 0 ? parts : parts.slice(1);
        key = shown.map(([, v]) => v).join(":");
        if (el.dataset.key !== key) {
          el.replaceChildren(...shown.map(([label, v]) => {
            const tile = h("div", "cd-tile");
            tile.append(h("b", null, String(v).padStart(2, "0")), h("span", null, label));
            return tile;
          }));
        }
      }
      if (el.dataset.key !== key && (key === "unset" || key === "after" || key === "done")) {
        el.replaceChildren(h("div", "cd-after", key === "unset" ? "Set a start time in the editor" : (el.dataset.after || "Starting now")));
      }
      el.dataset.key = key;
    } else if (kind === "timer" || kind === "stage") {
      const v = timerView(timer, now);
      const txt = v.phase === "idle" ? "--:--" : fmtDur(v.remainingMs);
      const cls = `phase-${v.phase}${v.paused ? " paused" : ""}`;
      if (kind === "timer") {
        if (el.textContent !== txt) el.textContent = txt;
        el.className = `tc-box ${cls}`;
      } else {
        el.className = `st-box ${cls}`;
        if (!el.firstChild) {
          el.append(...["label", "time", "bar", "foot"].map((k) => part(h("div", `st-${k}`), k)));
          el.querySelector(".st-bar").append(h("span"));
        }
        const label = { idle: "No timer set", ok: timer.label || "Time remaining", "5min": "5 minutes left", "2min": "2 minutes left",
          "1min": "1 minute left", grace: "Grace period · please wrap up", over: "Overtime" }[v.phase];
        el.querySelector(".st-label").textContent = `${label}${v.paused ? " · paused" : ""}`;
        el.querySelector(".st-time").textContent = txt;
        const frac = timer.durationMs ? Math.max(0, Math.min(1, v.remainingMs / timer.durationMs)) : 0;
        el.querySelector(".st-bar span").style.transform = `scaleX(${frac})`;
        const foot = [timer.finishBy && `Finish by ${timer.finishBy}`, el.dataset.next && `Next: ${el.dataset.next}`, `Now ${ukClock(now)}`].filter(Boolean).join("   ·   ");
        el.querySelector(".st-foot").textContent = foot;
      }
    } else if (kind === "clock") {
      const txt = ukClock(now);
      if (el.textContent !== txt) el.textContent = txt;
    }
  }
}

/** Items that should be visible on a screen, lowest layer first. */
export function visibleFor(state, output) {
  if (state.outputs?.[output]?.enabled === false) return [];
  return state.order.map((id) => state.items[id]).filter((it) => it && it.state === "on" && it.targets[output])
    .sort((a, b) => layerOf(a, output) - layerOf(b, output) || a.takenAt - b.takenAt);
}

/** A fingerprint so screens only redraw an item when its words or look changed. Position, parts and layer are left out
 *  on purpose: moving a graphic must not replay its entrance or restart its video. A sting or a YouTube video also
 *  starts again when it is shown again; a video ignores changes that don't need a new player. */
export function itemKey(it) {
  const kind = TEMPLATE_BY_ID[it.template]?.kind;
  if (kind === "youtube") return JSON.stringify([it.template, youtubeSrc(it.data), it.takenAt]);
  if (kind === "sting") return JSON.stringify([it.template, it.takenAt]);
  return JSON.stringify([it.template, it.data, it.slot]);
}
