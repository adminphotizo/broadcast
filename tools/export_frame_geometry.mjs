#!/usr/bin/env node
// Writes the camera-frame geometry (default settings, both looks) from the Studio's own frames.js, so the kit,
// OBS scenes and FreeShow overlays always match the live control page. Usage: node tools/export_frame_geometry.mjs out.json
import { writeFileSync } from "node:fs";
import { FRAMES, frameGeometry, frameSample, STAGE } from "../site/assets/studio/frames.js";
const out = { stage: STAGE, note: "Default settings (margin 60, gap 24). Positions are top-left x, y, width, height in 1920×1080 pixels.", frames: [] };
for (const f of FRAMES) {
  const d = frameSample(f);
  const g = frameGeometry(f.id, d);
  const slug = f.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  out.frames.push({ num: f.num, id: f.id, name: f.name, slug, panel: g.panel, special: g.special,
    windows: g.windows.map(({ x, y, w, h, label, source, plain }) => ({ x, y, w, h, label, source, ...(plain ? { plain: true } : {}) })),
    panels: g.panels.map(({ kind, x, y, w, h }) => ({ kind, x, y, w, h })), sample: d });
}
writeFileSync(process.argv[2] || "frames.json", JSON.stringify(out, null, 1));
console.log(`frame geometry: ${out.frames.length} frames`);
