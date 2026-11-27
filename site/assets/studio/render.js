// Draws one graphic as DOM. Shared by the screens (/o/obs, /o/freeshow, /o/stage) and the desk's previews.
// All text goes in with textContent, so nothing typed can become markup.
import { TEMPLATE_BY_ID, pagesOf, pageIndex, timerView, fmtDur, zonedToUtc, ukClock, ukDate, SLOTS } from "./core.js";

const h = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null && text !== "") n.textContent = text;
  return n;
};
const logo = (cls = "g-logo") => { const i = h("img", cls); i.src = "/assets/logo-white.png"; i.alt = ""; return i; };
const mark = (cls = "g-mark") => { const i = h("img", cls); i.src = "/assets/mark-white.png"; i.alt = ""; return i; };

/** Builds the element for an item. ctx = { now(), output }. */
export function renderGraphic(item, ctx) {
  const t = TEMPLATE_BY_ID[item.template];
  const d = item.data || {};
  const root = h("div", `g g-${t.kind} slot-${item.slot}`);
  root.style.zIndex = String(SLOTS[item.slot]?.z ?? 30);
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
      plate.append(h("div", "verse-ref", `${d.ref || ""}${d.version ? ` · ${d.version}` : ""}`));
      plate.append(h("div", "verse-text fit", page));
      root.append(plate);
      break;
    }
    case "verseFull": {
      root.append(h("div", "fs-bg"));
      const box = h("div", "vf-box");
      box.append(h("div", "vf-ref", `${d.ref || ""}${d.version ? ` · ${d.version}` : ""}`));
      box.append(h("div", "vf-text fit", page));
      if (pages.length > 1) box.append(h("div", "vf-page", `${pageIndex(item) + 1} / ${pages.length}`));
      root.append(box);
      break;
    }
    case "sermon": {
      const plate = h("div", "lt-plate lt-sermon");
      plate.append(mark("lt-badge"));
      const col = h("div", "lt-col");
      if (d.series) col.append(h("div", "lt-kicker", d.series));
      col.append(h("div", "lt-name fit-line", d.title));
      if (d.speaker) col.append(h("div", "lt-title", d.speaker));
      plate.append(col);
      root.append(plate);
      break;
    }
    case "strap": {
      root.classList.add(`align-${d.align || "left"}`);
      const plate = h("div", "lt-plate lt-strap");
      plate.append(mark("lt-badge"));
      const col = h("div", "lt-col");
      col.append(h("div", "lt-name fit-line", d.name));
      const sub = [d.title, d.dept].filter(Boolean).join(" · ");
      if (sub) col.append(h("div", "lt-title", sub));
      plate.append(col);
      root.append(plate);
      break;
    }
    case "card": {
      root.append(h("div", "fs-bg"));
      const card = h("div", "card");
      const side = h("div", "card-side"); side.append(logo("card-logo"));
      const main = h("div", "card-main");
      if (d.kicker) main.append(h("div", "card-kicker", d.kicker));
      main.append(h("div", "card-heading fit-line", d.heading));
      if (d.body) main.append(h("div", "card-body fit", d.body));
      const meta = h("div", "card-meta");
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
      box.append(logo("cd-logo"));
      box.append(h("div", "cd-heading", d.heading || "Starting in"));
      const tiles = h("div", "cd-tiles");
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
      const textLine = (d.text || "").replace(/\s+/g, " ").trim();
      run.append(h("span", null, textLine), h("span", "tk-gap", "•"), h("span", null, textLine), h("span", "tk-gap", "•"));
      const speed = [0, 40, 60, 85, 115, 150][d.speed || 3]; // px per second
      run.style.setProperty("--dur", `${Math.max(8, (textLine.length * 26 + 80) / speed)}s`);
      track.append(run);
      bar.append(label, track);
      root.append(bar);
      break;
    }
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

/** Shrinks text marked .fit / .fit-line until it fits its box (text never overflows). */
export function fitAll(root) {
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
          el.append(h("div", "st-label"), h("div", "st-time"), h("div", "st-bar"), h("div", "st-foot"));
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
  return state.order.map((id) => state.items[id]).filter((it) => it && it.state === "on" && it.targets[output])
    .sort((a, b) => (SLOTS[a.slot]?.z ?? 0) - (SLOTS[b.slot]?.z ?? 0) || a.takenAt - b.takenAt);
}

/** A fingerprint so screens only redraw an item when something visible changed. */
export const itemKey = (it) => JSON.stringify([it.template, it.data, it.slot]);
