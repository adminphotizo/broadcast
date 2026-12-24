# Broadcast Studio: build brief for Claude Code

A complete, organisation-neutral specification for building a live-production graphics system for a church or any
organisation that streams and projects services or events. Hand this file to Claude Code together with the
organisation's **logo image** (attached). Everything below is built from that image and the answers in §0.

What gets built (four deliverables that work together):

| # | Deliverable | Where it runs | What it is |
|---|---|---|---|
| A | **Broadcast Kit** | GitHub Pages (static) + offline zip | 3D animated overlays, motion backgrounds, still backgrounds, FreeShow templates/overlays, an OBS scene collection, camera frames, setup guides |
| B | **Broadcast Studio** | Cloudflare Worker + Durable Object | Live control page (`/control`), display pages for OBS / FreeShow / Stage (`/o/:output`), sync over WebSocket |
| C | **Link program** | The FreeShow/OBS computer (Windows, Mac, Linux) | Bridges FreeShow's API and OBS WebSocket to the Studio: Scripture from FreeShow, NDI switch, automatic camera placement |
| D | **Home page** | `/` on the Studio domain | Public landing page with tabs: Home, Control, Broadcast Kit |

Work in the phase order of §9 and stop at each acceptance check. Ask before guessing anything in §0.

---

## 0. Intake: ask the owner first (don't guess)

Fill these placeholders; they are used throughout. Keep them in one config file per repository
(`brand.json` / `packages/core/org.ts`) so nothing is hard-coded twice.

| Placeholder | Example | Used for |
|---|---|---|
| `{{ORG_NAME}}` | "Grace Community Church" | On-screen text, titles, guides |
| `{{SHORT}}` | "GCC" | File prefixes (`GCC-Intro-Sting.webm`), template names ("GCC Lyrics") |
| `{{LOCATION}}` | "Leeds, United Kingdom" | On-air location: **town and country only, never a street address or postcode** |
| `{{TIMEZONE}}` | "Europe/London" | Countdowns, timers, schedules |
| `{{STUDIO_DOMAIN}}` | `broadcast.example.org` | Studio Worker custom domain (DNS changes need the owner's written approval) |
| `{{KIT_REPO}}` | `owner/org-broadcast-kit` | Kit repository (GitHub Pages from `/docs` on `main`) |
| `{{STUDIO_REPO}}` | `owner/org-broadcast` | Studio repository (Cloudflare Workers Builds deploys `main`) |
| `{{ACCESS_TEAM}}` | `orgname.cloudflareaccess.com` | Cloudflare Access team domain for `/control` |
| `{{TEAM_SOURCE}}` | D1 database, Access group, or allow-list | Who counts as the media team (the real gate for `/control`) |
| `{{BIBLE}}` | KJV | Only public-domain translations unless the owner holds a licence |
| `{{SERVICE_TIMES}}` | Sun 10:30, Wed 19:00 | Countdown defaults |
| `{{CCLI}}` | licence number or none | Copyright bar |
| Motion style | Bold or subtle | Intensity of spins, bursts and particles |
| Platforms | Windows, Mac or both | Which scene-collection and link builds to ship |
| Cameras | How many on a typical day | Default camera names, which frames to promote |

Ask also: is the logo final and transparent? Does the organisation already have a website, sign-in system or team
database to reuse (reuse it; don't duplicate)? Which FreeShow and OBS versions are installed?

---

## 1. Brand from the attached image

1. **Logo master.** If the image already has an alpha channel, trim it to its alpha bounding box and save
   `assets/logo.png`. If not, cut it out (flood-fill the background from the edges with a tolerance and keep a
   1–2 px feathered edge). Ask for a better file if the cut-out looks rough. Never alter the source; keep it in
   `brand/source/`, write processed files to `brand/processed/`.
2. **Palette.** Extract 4–6 dominant colours (k-means over opaque pixels, ignore near-white/near-black), then map
   them to roles: `primary` (largest saturated hue), `primaryDeep` (primary darkened ~70%), `accent` (metallic or
   warm highlight; use a gold `#F2C94C`/`#D8A629` pair if the logo has none), `secondary`, `secondaryDeep`,
   `alert` (a red). Check white text on `primaryDeep` and on `secondaryDeep` meets WCAG AA (4.5:1). Show the owner
   the palette before building.
3. **Notable shapes.** Note any element worth animating separately (a crown, cross, flame, ribbon) and its
   coordinates in the trimmed logo, e.g. `{ crown: { x: 949, y: 70 } }`, for glints and highlights.
4. **Fonts.** Display: Montserrat 700/800. Body: Inter 400/600 (both SIL OFL). Bundle WOFF2 files (Latin subset)
   in the Studio; **no Google Fonts or CDN** (offline must work). In FreeShow/OBS files use fonts present on both
   Windows and Mac: Arial, Arial Black, Georgia.
5. **Theme tokens** (CSS custom properties) used everywhere: `--deep --green --emerald --gold --gold2 --navy --red
   --ink --ink2 --panel --panel2 --head --body`, renamed to the organisation's palette roles but kept as the same set.
   Provide four Studio themes: brand default, an alternative (secondary-led), "Pure Light" (light panels, dark
   text) and "Sober" (greys, for funerals and solemn services).

---

## 2. Deliverable A: Broadcast Kit (static site + offline files)

### 2.1 Repository layout

```
src/assets/logo.png                 master logo (from §1)
src/scenes/*.html                   deterministic animation scenes (see 2.2)
tools/render.mjs                    frame renderer (Playwright + ffmpeg)
tools/build-media.sh                renders every video and still
tools/build_freeshow.py             FreeShow .fstemplate / .fsoverlay files
tools/verify_import.py              replays FreeShow's import logic on every file
tools/build_obs.py                  OBS scene collections (Windows + Mac) and the OBS zip
tools/export_frame_geometry.ts      camera-frame geometry from the Studio (one source of truth)
tools/render_frames.mjs             camera-frame PNG/WebM from the Studio's own renderer
tools/build_site.py                 assembles docs/ (the Pages site) and the download zips
site/index.html                     site template (manifest and sizes injected at build time)
frames/frames.json, frames/README.txt
obs/countdown.html, obs/OBS-README.txt
KIT-README.txt                      "READ ME FIRST" inside the offline zip
docs/                               GENERATED: the GitHub Pages site (never hand-edit)
dist/                               GENERATED: render output (git-ignored)
```

### 2.2 Deterministic 3D animation pipeline

- Each scene is an HTML page (1920×1080, transparent body) that exposes `window.renderAt(t)` (a pure function of
  time in seconds), `window.DURATION`, and sets `window.sceneReady = true` once images and fonts have loaded.
- **3D logo:** CSS 3D, no WebGL. Stack 12–24 copies of the logo along `translateZ` as an extrusion (darkened and
  warm-tinted so the edge reads as a metal/plaque side), a front face, and a **back face rotated 180°**. Both
  extrusion sets need `backface-visibility: hidden`, with a mirrored set for the back, otherwise mirrored layers
  poke out when the logo spins past 90°. Add a sheen sweep: a gradient masked to the logo's alpha (`mask-image:
  url(logo.png)`); serve scenes over local HTTP, not `file://`, so masks load.
- **Effects:** light rays drawn once on a canvas (smooth wedges with a radial fade; repeating-conic gradients band
  badly), seeded particle sparks (burst and drift modes, seamless over the loop period), four-point star glints,
  SVG ribbons in brand colours that "draw" in and out with `stroke-dasharray`.
- **Renderer:** Playwright opens the scene, calls `renderAt(i/fps)`, waits two animation frames, screenshots with
  `omitBackground: true`. Use **4 parallel browser workers** (one browser each); otherwise expect about 2 s per
  1080p frame. Encode VP9 with alpha: `libvpx-vp9 -pix_fmt yuva420p -auto-alt-ref 0 -metadata:s:v:0 alpha_mode=1`.
  Opaque backgrounds: VP9 without alpha (and optionally H.264 MP4).
- **Verify alpha** after encoding by decoding a frame with `-c:v libvpx-vp9` (the decoder that keeps alpha) and by
  drawing the video into a canvas in Chromium over a coloured background.

### 2.3 Media to produce

| File | Spec |
|---|---|
| `{{SHORT}}-Intro-Sting.webm` | 7 s, transparent 1080p. Backdrop fades in; light burst; logo flies in from deep Z with a 1½-turn spin and overshoot; shock ring; ribbons draw in; sparks; two sheen passes; glint on the notable shape; exit zooms through camera; last frame fully transparent |
| `{{SHORT}}-Transition-Sting.webm` | 2.5 s. Four skewed brand-colour bands wipe across and **fully cover the screen from 0.9 to 1.5 s** (cut point 1.2 s), logo spins in, bands wipe out |
| `{{SHORT}}-Corner-Logo-3D.webm` | 800×500, 12 s seamless loop: 3D sway, halo pulse, drifting sparks, sheen, glint, one full spin per loop |
| `{{SHORT}}-Lower-Third-3D.webm` | 8 s seamless loop, **no text baked in**: angled 3D plate (primary name band with accent top edge, secondary title band with alert bottom edge), logo badge, sheen. Document the text boxes (name ≈ x 420, y 828, 880×84; title ≈ x 420, y 922, 780×60) |
| `{{SHORT}}-Motion-Background(-Dark).webm` | 20 s seamless loops: slow rays (rotation a multiple of the ray spacing per loop), rising bokeh with integer wraps per loop, flowing ribbon waves |
| Stills (1080p and 4K JPG) | Welcome (big 3D logo), Lyrics, Scripture (accent frame, banner for the reference, glass text area), Announcement (split: logo panel and text side), Sermon (logo top, rule, title area) |
| PNGs | Corner logo still, lower-third still, transparent logo |

### 2.4 FreeShow files (no clicking through FreeShow by hand)

Read FreeShow's own source before writing files (`src/electron/data/import.ts`, `export.ts`,
`src/frontend/converters/importHelpers.ts`, `src/types/Show.ts`); confirm the format against the **current stable
tag**.

- **Format:** `.fstemplate` / `.fsoverlay` = a zip holding `data.json` and the media files by base name.
  `data.json` = `{"template"|"overlay": {...}, "files": ["<original path>", ...]}`. On import FreeShow copies each
  file into its data folder and **string-replaces every occurrence of the original path** in `data.json`. Use a
  placeholder path such as `/{{SHORT}}-FreeShow/media/<file>` that will never exist on a real machine.
- **Template:** `{ id, name, color, category: "song"|"scripture"|"presentation", settings: { mode?, backgroundPath?,
  ... }, items: [...] }`. Text item: `{ style: "top:…px;left:…px;width:…px;height:…px;", align: "align-items: center;
  justify-content: center;", lines: [{ align: "text-align: center;", text: [{ value, style }] }], textFit:
  "shrinkToFit" }`. Media item: `{ type: "media", src, style, fit, loop, muted: true }`. Use `settings.backgroundPath`
  for backgrounds (it carries across slides; a media item would restart on every slide).
- **Scripture templates:** `settings.mode = "scripture"` with dynamic values `{scripture_reference}`,
  `{scripture_number}`, `{scripture_text}`, `{scripture_name}`. **Template IDs must not contain the word
  "scripture"**: FreeShow treats those as its built-in Scripture templates and switches the drawer back to its
  default. Use ids like `org_bible`, `org_bible_motion`.
- **Overlay:** `{ id, name, color, category: null, items: [...], displayDuration? }` (`displayDuration` in seconds
  clears stings by themselves).
- **Set:** Lyrics (motion background), Lyrics – Livestream (transparent, lower bar), Scripture (still),
  Scripture – Motion, Scripture – Livestream, Announcement, Sermon, Welcome; overlays Corner Logo 3D, Corner Logo
  (Static), Lower Third (video and 2 text items), Intro Sting, Transition Sting; one overlay per camera frame per look.
- **Import path for the guides:** File › Import › More options › Template / Overlay.
- **`verify_import.py`** replays FreeShow's unzip-and-rewrite for a Windows and a Mac data folder on every file and
  fails the build if JSON breaks, a placeholder path survives, or a scripture template lacks `{scripture_text}`.

### 2.5 OBS scene collection

Read OBS's importer (`frontend/importers/studio.cpp`) and source save code (`libobs/obs.c`, `obs-scene.c`) first.

- One JSON per platform (Windows and Mac). They differ only in absolute media paths: `C:/{{SHORT}}` and
  `/Users/Shared/{{SHORT}}`. Don't rely on `./` relative paths: the importer joins them to the folder without a
  separator, which only works on Windows. Tell users about **Missing Files › Search Directory** for other folders.
- The importer converts `text_gdiplus` to `text_ft2_source` and `dshow_input` to `av_capture_input` on Mac, so write
  Windows ids. For text, include both `color` (gdiplus) and `color1`/`color2` (FreeType); colours are **ABGR** integers.
- Required top-level keys: `name`, `current_scene`, `current_program_scene`, `scene_order`, `sources`,
  `transitions`, `current_transition`, `transition_duration`. Deterministic UUIDs (`uuid5`) so re-imports are stable.
- **Scenes:** Starting Soon (motion background, 3D logo, countdown browser source), Intro (welcome still and intro
  sting, no loop), Live (Camera 1, nested corner logo, nested lower third hidden), Sermon (lower third shown),
  Sermon Title, Announcements, Be Right Back, Ending; `[Overlay] Corner Logo` and `[Overlay] Lower Third` as nested
  scenes (edit once, updates everywhere); one `{{SHORT}} Frame • …` scene per camera frame (§2.6).
- **Sources:** Camera 1–4, Slides and Guest as capture devices with empty settings (user picks the device). These
  names must match the Studio's default camera names (§3.8).
- **Stinger:** `obs_stinger_transition` with `path`, `tp_type: 0`, `transition_point: 1200`, set as the current
  transition.
- **Countdown page** (`countdown.html`, browser source, transparent): service times editable at the top of the
  file (day 0 = Sunday, 24-hour clock); `?t=HH:MM` overrides; shows days/hours/mins/secs in branded tiles, then a
  "starting" message for 15 minutes.
- Validate every scene item's `source_uuid` and every file path before writing the zip.

### 2.6 Camera frames in the kit

Export geometry from the Studio (`tools/export_frame_geometry.ts` imports `packages/core/frames.ts`) and render the
frames with the Studio's own renderer (`tools/render_frames.mjs` drives a local `wrangler dev`), so the kit always
matches the live control page. For every frame in both looks: transparent PNG with **labels and panel text hidden**
(they become editable OBS text or FreeShow text), and the animated border as a transparent WebM (step the CSS
animation with `document.getAnimations()`, set `currentTime`, screenshot each frame). OBS frame scenes place each
camera with `bounds_type: 3` (scale to outer bounds), `bounds` = window size, `bounds_crop: true` (OBS 31+), and add
text sources for labels and panels.

### 2.7 The site (GitHub Pages from `/docs`)

- Hero with the intro sting playing; buttons: full offline kit, camera frames, OBS kit, setup guide.
- **Overlays** grid previewed over a checkerboard / lyrics background / black (switch). **Templates** grid that
  renders the template JSON (positions, fonts, sample text, a simple shrink-to-fit) over its background.
  **Camera frames** grid with a Bold/Flat switch, sample camera behind, window positions, PNG/WebM and
  `.fsoverlay` downloads, and one zip of all frames. **OBS kit** section with a preview, scene table and steps.
  **Raw media** table with sizes. **Setup guide** (numbered steps).
- Script-created `<video>` elements must call `play()` explicitly (muted) or many won't autoplay.
- Light and dark themes with CSS tokens; no horizontal scroll at 390 px wide; no external CDNs.
- **Every zip stays under 95 MB** (GitHub's limit is 100 MB per file): ship the OBS kit as its own zip instead of
  repeating its media inside the full kit. The build asserts this.

---

## 3. Deliverable B: Broadcast Studio (live control)

### 3.1 Architecture and stack

- **Cloudflare Worker** (`apps/cloud/src/index.ts`) with static assets (`run_worker_first: true`,
  `html_handling: none`), a **SQLite-backed Durable Object** "OverlayRoom" holding the live state and fanning out
  over WebSockets, and (optionally) a read-only D1 binding to the organisation's team database.
- **Front end:** Vite + Preact + plain CSS, one build serving `/` (home), `/control` and `/o/:output`.
  Overlay JS budget: **≤ 120 KB gzipped** in Lite mode. Lite mode animates **only transform and opacity**: no
  backdrop-filter, no big blurs, no WebGL.
- `packages/core` runs everywhere (Worker, browser, link program): no DOM or Node APIs except in `client.ts`.
- `wrangler.jsonc`: custom domain route, `preview_urls: false` (control pages must never sit on an unprotected
  preview address), `keep_vars: true`, `workers_dev: false`, `observability.enabled`.
- Repository rules go in `CLAUDE.md` (copy §6 and §7 here).

### 3.2 Routes

| Route | Who | What |
|---|---|---|
| `/` | public | Home page (Deliverable D). No data, no script, strict CSP |
| `/control`, `/control/*`, `/api/admin/*` | signed-in media team | Control page, guide PDF, display links, link token, activity |
| `/o/:output?k=KEY` | anyone with the key | Display page for `obs`, `freeshow` or `stage` (read-only). Options: `quality=lite|full|auto`, `fps=30|60`, `debug=1` (FPS counter and safe-area guide) |
| `/ws?role=display|control|link` | per role | Live connection |
| `/healthz` | public | `{ok:true}` |

Security headers on every response: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
`X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store` on pages. CSPs: home `default-src 'none'; img-src
'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'`; display pages framable only by `'self'`; control
`frame-ancestors 'none'`.

### 3.3 State model (`packages/core/types.ts`)

- `State = { v: 1, outputs: Record<OutputId, OutputConfig>, items: Record<id, Item>, timer: TimerState,
  settings: Settings, link: LinkSettings }`.
- `OutputConfig`: `enabled, mode ('overlay'|'fullframe'), quality, fps, safeArea %, theme, blackout, reduceMotion`.
- `Item`: `id, template, data, targets {obs, freeshow, stage}, state ('cued'|'on'|'off'), slot, takenAt, autoOutMs?,
  order, pos? (per output {x, y, s}), updatedBy`.
- **Slots and z-order:** background 0, frame 10, fullscreen 20, lower 30, banner 40, ticker 45, badge 50,
  watermark 55, transition 60. One item per slot per output (badge up to 3 stacked, banner 2); taking a new one
  animates the oldest out. Emergency tickers are never pushed off; only Hide/Clear removes them.
- **Sync:** JSON over WebSocket, protocol v1. Client messages: `ping, patch {ops}, take, hide, clear {output|all},
  step {dir}, timer {action}, hello`. Server: `snapshot, patch, pong, presence, log, linkstatus, error`. Each op is
  `{path, value, hlc}`; last writer wins per field by **Hybrid Logical Clock**. Snapshot on every (re)connect.
- **Validation** (`validate.ts`) on every write: known roots only; items created once then field-by-field;
  `cleanData` drops unknown keys, clamps numbers, checks select options, cuts text to max; positions clamped
  (`x` ±1920, `y` ±1080, scale 0.3–2.5). Displays may send only `ping`; any write from a display gets `error`.
- **Displays** cache the last snapshot in `localStorage` and keep showing it through any network problem;
  reconnect with backoff. Never blank the screen on a network error.
- **Activity log** (who did what, UK/local time) and **presence** (display counts per output, signed-in initials).

### 3.4 Access control (never break)

- `/control`, `/api/admin/*` and control WebSockets need a **verified Cloudflare Access JWT** (signature against the
  team's JWKS, audience `ACCESS_AUD`, issuer, expiry) **and** team membership from `{{TEAM_SOURCE}}`. The Access
  policy may let anyone sign in, so the team check is the real gate. Missing `ACCESS_AUD` or team source: **503,
  never open**.
- `DEV_AUTH=local` (in git-ignored `.dev.vars`) skips sign-in for `wrangler dev` only, and is ignored once
  `ACCESS_AUD` is set.
- Same-origin check on control WebSocket upgrades and on admin POST/DELETE (cross-site WebSocket hijacking).
- Display keys: 128-bit random, per output, rotatable from Settings (old link stops at once). Link token for the
  link program: shown once, only a hash stored, revocable.
- Never commit secrets (keys, tokens, PINs). Escape all text (Preact does). URLs http(s) only. QR codes generated
  locally. No stock media fetched from the internet. Only public-domain Bible text unless licensed. Safeguarding: no
  children's photos by default; a child's name only with an explicit consent tick.

### 3.5 Template system (`packages/core/templates.ts`)

A template = component + preset + field descriptors (`text, textarea, number, select, toggle, datetime`), defaults,
default targets, sample data, optional `step` (what Next/Prev move through) and `sources`. Fields build the editor
and validate input. Every template has an owner-facing number (`nums`) and a category. Build at least:

| Category | Templates |
|---|---|
| 1 Worship | Worship Lyrics – Lower Third (lines per screen 1–2; Next/Prev move lines) |
| 2 Scripture | Bible Verse – Lower Third (pages of 160 chars), Bible Verse – Full Screen (pages of 320), Scripture from FreeShow (filled by the link) |
| 3 Sermon | Sermon Title, Preacher ID |
| 4 Names | Pastor / minister name strap (name, title, department, left/centre/right) |
| 5 Announcements | Announcement card (kicker, heading, body, when, where) |
| 6 Camera overlays | 17 camera frames (§3.7) |
| 7 Live graphics | LIVE badge (corner), Logo watermark (corner, opacity), Copyright bar (song, writers, ©, CCLI song + licence) |
| 8 Countdowns | Service countdown (to a local date-time), Speaker time countdown |
| 14 Special | Scrolling news ticker |
| 17 Speaker timers | Preacher countdown, Guest minister, Sermon time limit ("finish by HH:MM"), Presentation countdown, Time remaining, 5/2/1-minute warnings, Overtime, Grace period: all views of **one shared timer** |
| 18 Announcement scrolls | General, Church info, Weekly, Daily (with date), Important, News, Congregational, Service updates, Special notice, **Emergency** (never pushed off screen) |

Reserve the remaining categories (offering, welcome, testimony, transitions, backgrounds, stage display, branding)
for later phases. Text that may overflow shrinks to fit (never overflows).

### 3.6 Control page: "Broadcast OS"

- Desktop-style windows (fold, close, maximise; layout remembered per device), a dock, a menu bar with On Air,
  connection and clock pills, signed-in avatars, Calm mode (no effects) and reduced-motion support, and a boot
  animation. Command palette on Ctrl/⌘ K (search every action and template by name or number).
- **Windows:** Screens (live previews of OBS/FreeShow/Stage with a moving border while live), Templates (by
  category, searchable by name or number), Editor (fields, SHOW / Hide / Prev / Next / Save, per-output target
  chips, "update on air as I type"), Rundown (ordered items, 1–9 shortcuts, show/hide/delete), FreeShow Scripture
  panel, Speaker timer (set, start, pause, ±1 min, grace, silent).
- **Move and resize on screen:** drag the graphic on a live picture of each screen; scale slider; saved per output;
  "same on every screen"; Show/Hide bar remembered per device. The overlay applies it as a transform on the wrapper,
  scaling about the graphic's own centre.
- **Settings dialog:** screen links (copy, new link), organisation details (name, location, CCLI, website), per
  output (switched on, reduce motion, see-through vs solid branded background, theme, safe margin %), link token,
  **camera frames in OBS** (§3.8), activity log.
- **Clear:** per output and all (danger button). **Guide app:** every section tagged by role (Everyone, Operator,
  Worship & Scripture, Speaker timer, FreeShow link, Head of Media, Setup, When something goes wrong), printable;
  `docs/BROADCAST-GUIDE.md` generated from the same source; PDF printed from the app's print styles and served at
  `/control/guide.pdf` to signed-in users only.
- Touch targets ≥ 44 px, visible focus rings, keyboard shortcuts (Space = Show, Esc = Hide, ←/→ = Prev/Next).

### 3.7 Camera frames (the 17 layouts)

`packages/core/frames.ts` is the **single source of window geometry** in 1920×1080 stage pixels. It is used by the
overlay (to cut the windows), by the Editor's **OBS position** box, by the link program (automatic placement) and by
the kit (§2.6). A frame is an opaque branded panel with transparent windows ("holes"), drawn as one SVG path with
`fill-rule: evenodd` (stage rectangle and rounded-rect holes), plus outlines, labels and text panels. **The overlay
never carries camera video; OBS does.**

| # | Frame | Layout |
|---|---|---|
| 76 | Full Camera Frame | One inset window with the logo |
| 80 | Picture-in-Picture | Full camera (plain) and a small window; size 15–50 % of width, corner |
| 81 | Dual Camera | Two 16:9 windows side by side |
| 83 | Split Screen | Two full-height windows, first 30–75 % of the width |
| 82 | Triple Camera | One big 16:9 and two stacked 16:9 that fill the width exactly |
| 239 | Quad Multi-Camera | 2×2 grid of 16:9 windows |
| 86 | Camera + Scripture | Camera on one side (35–75 %), Scripture panel with pages (Next/Prev) |
| 87 | Camera + Lyrics | Camera above, lyrics band below (Next/Prev lines) |
| 88 | Camera + Presentation | Big window for slides, small for the speaker, caption |
| 89 | Interview / Testimony | Two windows with name straps (name and title each) |
| 90 | Guest Video Call | Big window for the guest, small for the house camera, "Joining us from" panel |
| 84 | Vertical Camera | Centred 9:16 window and a caption |
| 91 | Live Camera Border | Animated ring (rotating conic gradient, masked) around the full camera |
| 92 | Corners | Accent corner brackets only |
| 240 | Camera + Announcement | Camera and an announcement panel |
| 241 | Camera + Countdown | Camera and a live countdown panel (days shown separately) |
| 93 | Multi-Camera ID | Labels only, for any grid layout (dual, triple, quad, split) |

Every frame has: **Look** (Bold 3D: gradient panel, bevelled metallic outline, inner highlight, brand ribbon along
the bottom; Flat: solid panel, single thin outline), outer margin (0–200 px), gap (0–120 px), "show window labels",
and per window a label and a **camera source** (Camera 1–4, Slides, Guest, Nothing). Frames go to OBS by default and
ignore the safe margin (they cancel the safe-area inset so the numbers stay exact). `placed()` maps a window through
the item's move/resize (scale about the stage centre, then offset). Rooms saved before frames existed have no
camera settings: always merge defaults.

### 3.8 Automatic camera placement

`LinkSettings` gains `camAuto` (default **off**), `camFit` (`fill` = scale to outer bounds and crop, `fit` = scale
inside), and OBS source names `cam1–cam4, camSlides, camGuest` (defaults "Camera 1"… "Slides", "Guest").
`camPlan(state)` (pure, unit-tested) returns `null` when off; otherwise the sources to place, with rectangles, and the
named cameras to hide. With no frame on the OBS screen, Camera 1 goes back to full screen and the others are hidden. The
Editor's **OBS position** box lists X, Y, W, H per window with Copy buttons, for doing it by hand.

---

## 4. Deliverable C: the link program (`apps/link/link.ts`)

- Runs on the FreeShow computer; single binaries via `bun build --compile` for windows-x64, darwin-arm64,
  darwin-x64, linux-x64, plus a Node 22+ `.mjs`. First run asks for settings (Studio address, link token, FreeShow
  API address and password, OBS WebSocket address and password) and saves them readable by this user only
  (`%APPDATA%\…` or `~/.…`, mode 600). `--setup` changes them.
- **FreeShow → Studio:** polls FreeShow's REST API (`POST / {action:"get_output"}`, port 5506) ~3×/s. A new
  Scripture value must be read twice in a row before it is sent (no flicker). Anything not understood sends `null`
  (take it off). **Fail safe:** if FreeShow is unreachable or the answer isn't understood, nothing goes to air; if the
  program stops, the room takes the Scripture off within 10 s (watchdog). Follow mode shows and hides the
  lower third with FreeShow automatically.
- **OBS (WebSocket v5, port 4455):** auth = `base64(sha256(base64(sha256(password + salt)) + challenge))`;
  subscribe to Scenes events (`1 << 2`). NDI switch: `SetSceneItemEnabled` on the configured source in every scene.
  **Camera placement:** on every state change and on `CurrentProgramSceneChanged`, compute `camPlan`, read the
  program scene and canvas size (`GetVideoSettings`, scale from 1920×1080), then per source `GetSceneItemId`,
  `SetSceneItemTransform` (`positionX/Y`, `alignment: 5`, `boundsType` `OBS_BOUNDS_SCALE_OUTER`/`INNER`,
  `boundsWidth/Height`, crops 0, `cropToBounds` for fill) and `SetSceneItemEnabled`. Skip if the plan is unchanged;
  re-run only if it changed while busy (don't poll OBS). Never touch OBS when automatic placement is off.
- Reports status to the control page (FreeShow ok/unreachable/unauthorised/not-understood; OBS ok/off/unreachable/
  unauthorised/source-missing; version).
- **Release:** a GitHub Actions workflow on tags `link-v*` (and `workflow_dispatch` with a tag input) runs the unit
  tests, builds all binaries and uploads them to a GitHub Release. Document the unsigned-binary steps
  (Windows SmartScreen "More info › Run anyway"; Mac right-click › Open).

---

## 5. Deliverable D: home page (`/`)

Public, plain HTML and CSS (no script), same tokens and bundled fonts as the control page. Sticky bar with the logo and
tabs **Home** (current), **Control** (`/control`) and **Broadcast Kit** (the kit's Pages URL, new tab with
`rel="noopener"`). Hero with the logo and a one-line purpose, two large cards repeating the tabs ("Media team
sign-in" and "FreeShow & OBS · opens in a new tab"), the location in the footer (town and country only), brand
ribbon along the bottom (clipped, so no horizontal scroll), reduced-motion support. Served by the Worker at `/` and
`/index.html` with the home CSP. Never redirect `/` straight into the control page.

---

## 6. Testing (all must pass before merging to `main`)

- **Unit (bun test):** HLC and merge, take/clear rules, validation, templates (unique numbers across the library),
  timers and local-time helpers, FreeShow output parsing, access checks, and **frames**: 17 presets, every window
  inside the stage for both looks and extreme margins, no overlaps in grids, 16:9 where promised, adjustable
  ratios/sizes/corners, `placed()` maths, field cleaning, camera-setting validation, `camPlan` (off by default,
  defaults for old rooms, quad placement, cued frames do nothing, re-assigned sources).
- **Type check** (`tsc --noEmit` for the app and the link program) and **build**.
- **End-to-end** against `wrangler dev` with `DEV_AUTH=local` (Playwright): the OBS page is fully transparent with
  nothing on air; Show reaches OBS in < 500 ms; per-output targets are independent; areas around graphics stay
  transparent; a display link cannot write; a wrong key gets 403; slot replacement; Stage timer phases; a quad frame
  has see-through windows (alpha 0) and an opaque panel (alpha 255), and the Editor lists 4 OBS positions.
- **Link end-to-end** with fake FreeShow and fake OBS servers: Scripture follows FreeShow; fail safe; Follow off;
  NDI switch; **quad frame places Camera 1–4 exactly at the Editor's OBS positions** and hiding the frame restores
  Camera 1 and hides the others; stopping the link takes the Scripture off.
  (Careful: a test that runs `pkill -f <name>` will also kill a shell whose command line contains that name.)
- **Kit:** `verify_import.py`; validation of OBS collections (every item resolves, every file exists); site
  screenshots at desktop and 390 px; all download links exist on disk; zips under 95 MB.

---

## 7. Deployment

- **Studio:** Cloudflare Workers Builds deploys `main` (build `npm run build`, deploy `npx wrangler deploy`).
  `main` equals what is live. Work on a branch, then fast-forward `main`. Non-production (branch) builds may show
  as failed checks on the same commit because preview URLs are off. Check the **production** build for the `main`
  commit before reporting a failure. Set `ACCESS_AUD` in the dashboard (kept by `keep_vars`); `/control` answers 503
  until it is set. DNS changes need the owner's written approval.
- **Kit:** GitHub Pages from `main` › `/docs`; the site is regenerated by `tools/build_site.py` (it deletes and
  rebuilds `docs/`).
- **Link program:** tag `link-vX.Y.Z` (or run the workflow by hand with that tag) after changing it; bump `VERSION`.
- Commit messages describe the owner-facing change; never include secrets.

---

## 8. Guides to write (plain language, for volunteers)

`KIT-README.txt` (offline zip), `obs/OBS-README.txt` (folder location, canvas 1920×1080, Scene Collection ›
Import, cameras, service times, scene list, stinger, FreeShow lyrics via NDI with the DistroAV plugin or window
capture), `frames/README.txt`, Studio `docs/SETUP-OBS.md` (browser source 1920×1080, untick "Shutdown when not
visible" and "Refresh when active", graphics source on top, camera frames by hand and automatic),
`docs/SETUP-FREESHOW.md`, `docs/FREESHOW-LINK.md`, and the role-tagged Broadcast guide (§3.6). Use UK or local
spelling as the owner prefers, short sentences, numbered steps, and exact menu paths.

---

## 9. Phases and acceptance checks

| Phase | Build | Accept when |
|---|---|---|
| 0 | Intake (§0), brand (§1), owner approves palette and motion style | Owner signs off the palette and a 6-frame preview sheet of the intro |
| 1 | Kit media (§2.2–2.3) | Videos decode with alpha; loops are seamless; previews reviewed |
| 2 | FreeShow files and OBS collection (§2.4–2.5), site (§2.7) | `verify_import` passes; collection validates; site live on Pages; owner imports on the real machines |
| 3 | Studio core (§3.1–3.6) and home page (§5) | Unit, type, build and e2e pass; `/control` locked without Access; live on the domain |
| 4 | Link program (§4) | Link e2e passes; release published for every platform |
| 5 | Camera frames and automatic placement (§3.7–3.8, §2.6) | Frame tests pass; quad placement e2e passes; kit frames rendered from the Studio |
| 6 | Guides (§8), rehearsal with the media team | A volunteer runs a mock service from the guide alone |

At every phase: show the owner screenshots, state exactly what was verified and what wasn't (e.g. "not tested in a
real copy of OBS"), and never claim a deploy succeeded without checking the production build.
