// Shared toolkit for the kit's animation scenes. Every scene is a pure function of time:
// window.renderAt(t) draws the frame at t seconds, so the renderer can capture frames exactly and in any order.
export const LOGO = "/site/assets/logo-white.png";   // 744×414, transparent
export const MARK = "/site/assets/mark-white.png";   // flame mark alone
export const RING = "/brand/processed/ring-logo-white.png";
// Notable shape: the tip of the flame, as a fraction of the logo's width/height (for glints).
export const FLAME_TIP = { x: 0.075, y: 0.06 };
export const C = { deep: "#0f0824", navy: "#1d0f3d", violet: "#8b6cff", lav: "#c9b8ff", mag: "#ff6fc0", gold: "#ffc857", gold2: "#ff9f43", red: "#ff4d6d" };

export const params = new URLSearchParams(location.search);
export const W = Number(params.get("w")) || 1920;
export const H = Number(params.get("h")) || 1080;

// ---------------------------------------------------------------- maths
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a)); // 0→1 between a and b
export const easeOut = (x) => 1 - (1 - x) ** 3;
export const easeIn = (x) => x ** 3;
export const easeInOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const backOut = (x, s = 1.7) => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2;
export const TAU = Math.PI * 2;
export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- DOM helpers
export function el(tag, style = {}, parent) {
  const n = document.createElement(tag);
  Object.assign(n.style, style);
  if (parent) parent.append(n);
  return n;
}
export function stage({ background = "transparent" } = {}) {
  document.documentElement.style.background = "transparent";
  Object.assign(document.body.style, { margin: "0", width: `${W}px`, height: `${H}px`, overflow: "hidden", background });
  return el("div", { position: "absolute", inset: "0", perspective: "1600px", perspectiveOrigin: "50% 50%", overflow: "hidden" }, document.body);
}

// ---------------------------------------------------------------- 3D logo (CSS 3D, no WebGL)
// A stack of copies along Z makes the extrusion; front-facing and back-facing sets both hide their backs,
// so nothing mirrored pokes through when the logo turns past 90°.
export function logo3D(parent, { src = LOGO, width = 744, height = 414, depth = 26, layers = 18, edge = "brightness(0.55) sepia(1) saturate(2.2) hue-rotate(5deg)" } = {}) {
  const root = el("div", { position: "absolute", left: "50%", top: "50%", width: `${width}px`, height: `${height}px`, marginLeft: `${-width / 2}px`, marginTop: `${-height / 2}px`, transformStyle: "preserve-3d" }, parent);
  const img = (z, rotY, filter, extra = {}) => {
    const i = el("img", { position: "absolute", inset: "0", width: "100%", height: "100%", backfaceVisibility: "hidden", transform: `translateZ(${z}px) rotateY(${rotY}deg)`, filter, ...extra }, root);
    i.src = src; i.alt = "";
    return i;
  };
  for (let i = 1; i < layers; i++) {
    const z = -(depth * i) / layers;
    const shade = `${edge} brightness(${1 - (0.35 * i) / layers})`;
    img(z, 0, shade); img(z, 180, shade);
  }
  img(-depth, 180, "brightness(0.9)"); // back face
  const front = img(0, 0, "drop-shadow(0 0 2px rgba(255,255,255,.6))");
  // sheen: a bright band masked to the logo's own shape
  const sheen = el("div", { position: "absolute", inset: "0", transform: "translateZ(0.5px)", backfaceVisibility: "hidden",
    maskImage: `url(${src})`, webkitMaskImage: `url(${src})`, maskSize: "100% 100%", webkitMaskSize: "100% 100%",
    background: "linear-gradient(110deg, transparent 40%, rgba(255,240,200,.95) 50%, transparent 60%)", backgroundSize: "300% 100%", backgroundRepeat: "no-repeat", opacity: "0" }, root);
  return {
    root, front,
    set({ x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, o = 1 }) {
      root.style.transform = `translate3d(${x}px,${y}px,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s})`;
      root.style.opacity = String(o);
    },
    sheen(p) { // p 0→1 sweeps across; outside that range hidden
      if (p <= 0 || p >= 1) { sheen.style.opacity = "0"; return; }
      sheen.style.opacity = "1";
      sheen.style.backgroundPosition = `${lerp(100, 0, p)}% 0`;
    },
  };
}

// ---------------------------------------------------------------- light rays (drawn once on a canvas; smooth wedges)
export function rays(parent, { size = 2400, count = 16, color = "255,214,150", inner = 0.0 } = {}) {
  const c = el("canvas", { position: "absolute", left: "50%", top: "50%", width: `${size}px`, height: `${size}px`, marginLeft: `${-size / 2}px`, marginTop: `${-size / 2}px` }, parent);
  c.width = c.height = size;
  const g = c.getContext("2d");
  const r = size / 2;
  g.filter = `blur(${Math.round(size / 90)}px)`; // feathered beams, no hard edges or banding
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const wid = (TAU / count) * (i % 2 ? 0.22 : 0.36);
    const strength = i % 3 === 0 ? 0.42 : 0.26;
    const grad = g.createRadialGradient(r, r, r * inner, r, r, r * 0.72);
    grad.addColorStop(0, `rgba(${color},${strength})`); grad.addColorStop(0.4, `rgba(${color},${strength * 0.45})`); grad.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(r, r); g.arc(r, r, r * 0.72, a - wid / 2, a + wid / 2); g.closePath(); g.fill();
  }
  g.filter = "none";
  g.globalCompositeOperation = "destination-out"; // soft centre so rays don't form a hard star
  const hole = g.createRadialGradient(r, r, 0, r, r, r * 0.12);
  hole.addColorStop(0, "rgba(0,0,0,0.6)"); hole.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = hole; g.fillRect(0, 0, size, size);
  return { el: c, set({ rot = 0, s = 1, o = 1 }) { c.style.transform = `rotate(${rot}deg) scale(${s})`; c.style.opacity = String(o); } };
}

// ---------------------------------------------------------------- sparks (seeded; burst or seamless drift)
export function sparks(parent, { n = 80, seed = 7, colors = [C.gold, C.gold2, C.mag, "#ffffff"] } = {}) {
  const r = rng(seed);
  const list = Array.from({ length: n }, () => {
    const d = el("div", { position: "absolute", left: "0", top: "0", borderRadius: "50%", willChange: "transform,opacity" }, parent);
    const size = 3 + r() * 7;
    const col = colors[Math.floor(r() * colors.length)];
    Object.assign(d.style, { width: `${size}px`, height: `${size}px`, background: col, boxShadow: `0 0 ${size * 2.5}px ${col}` });
    return { d, a: r() * TAU, v: 300 + r() * 900, life: 0.8 + r() * 1.4, x: r(), y: r(), sp: 0.3 + r() * 0.9, ph: r(), tw: 1 + Math.floor(r() * 3) };
  });
  return {
    // explosion from (cx, cy) starting at time t0
    burst(t, t0, cx, cy) {
      for (const p of list) {
        const k = t - t0;
        if (k < 0 || k > p.life) { p.d.style.opacity = "0"; continue; }
        const f = k / p.life;
        const dist = p.v * easeOut(f) * 0.9;
        const x = cx + Math.cos(p.a) * dist, y = cy + Math.sin(p.a) * dist + 120 * f * f;
        p.d.style.transform = `translate(${x}px,${y}px) scale(${1 - f * 0.6})`;
        p.d.style.opacity = String((1 - f) * (0.6 + 0.4 * Math.sin(k * 30 * p.tw) ** 2));
      }
    },
    // gentle rising drift; every particle wraps a whole number of times per `period`, so loops are seamless
    drift(t, period, w, h) {
      for (const p of list) {
        const f = ((t / period) * p.tw + p.ph) % 1;
        const x = p.x * w + Math.sin(TAU * ((t / period) * p.tw + p.ph)) * 30;
        const y = h + 20 - f * (h + 40);
        p.d.style.transform = `translate(${x}px,${y}px)`;
        p.d.style.opacity = String(Math.sin(Math.PI * f) * 0.9);
      }
    },
    hide() { for (const p of list) p.d.style.opacity = "0"; },
  };
}

// ---------------------------------------------------------------- four-point star glint
export function glint(parent, size = 120) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "-50 -50 100 100");
  Object.assign(svg.style, { position: "absolute", left: "0", top: "0", width: `${size}px`, height: `${size}px`, marginLeft: `${-size / 2}px`, marginTop: `${-size / 2}px`, overflow: "visible", filter: "drop-shadow(0 0 6px #fff8d0)" });
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", "M0 -50 C4 -6 6 -4 50 0 C6 4 4 6 0 50 C-4 6 -6 4 -50 0 C-6 -4 -4 -6 0 -50Z");
  p.setAttribute("fill", "#fffbe8");
  svg.append(p);
  parent.append(svg);
  return { set({ x, y, s = 1, o = 1, rot = 0 }) { svg.style.transform = `translate(${x}px,${y}px) rotate(${rot}deg) scale(${s})`; svg.style.opacity = String(o); } };
}

// ---------------------------------------------------------------- ribbons (SVG strokes that draw in and out)
export function ribbons(parent, paths, { width = W, height = H } = {}) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  Object.assign(svg.style, { position: "absolute", inset: "0", width: "100%", height: "100%", overflow: "visible" });
  const items = paths.map(({ d, color, w = 10, glow = 12 }) => {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", color); p.setAttribute("stroke-width", w); p.setAttribute("stroke-linecap", "round");
    p.style.filter = `drop-shadow(0 0 ${glow}px ${color})`;
    svg.append(p);
    return p;
  });
  parent.append(svg);
  const lens = items.map((p) => p.getTotalLength());
  return {
    // draw: 0→1 grows the stroke; erase: 0→1 removes it from the start
    set(i, draw, erase = 0) {
      const L = lens[i];
      const shown = L * clamp(draw) * (1 - clamp(erase));
      items[i].style.strokeDasharray = `${shown} ${L * 2}`;
      items[i].style.strokeDashoffset = String(-L * clamp(erase) * clamp(draw));
      items[i].style.opacity = shown > 0.5 ? "1" : "0";
    },
    count: items.length,
  };
}

// ---------------------------------------------------------------- ready signal
export async function ready(renderAt, duration) {
  window.renderAt = renderAt;
  window.DURATION = duration;
  await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
  await document.fonts.ready;
  renderAt(0);
  window.sceneReady = true;
}
