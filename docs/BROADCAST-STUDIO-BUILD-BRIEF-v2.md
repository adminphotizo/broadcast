# Broadcast Studio: complete build brief for Claude Code (version 2)

An organisation-neutral specification for a live-production graphics system for a church or any organisation that
streams and projects services or events. It describes the system **as built and running in production** for two
organisations, with every feature, file format detail and lesson learned along the way.

Hand this file to Claude Code together with the organisation's **attached images** (§1). Everything is built from
those images and the answers in §0. Work through the phases in §15 and stop at each acceptance check. Ask before
guessing anything in §0.

| # | Deliverable | Where it runs | What it is |
|---|---|---|---|
| A | **Broadcast Kit** | `/kit` on the Studio domain (or GitHub Pages) | 3D overlays, motion and still backgrounds, FreeShow templates and overlays, OBS scene collection, 17 camera frames, logos, guides, download zips |
| B | **Broadcast Studio** | Cloudflare Worker + Durable Objects | Google sign-in, media-team list, live graphics desk (`/control`), screen pages for OBS / FreeShow / Stage (`/o/:output`), live sync |
| C | **Link program** | The FreeShow/OBS computer (Windows, Mac, Linux) | Scripture from FreeShow, NDI switch, automatic camera placement, health reporting |
| D | **Home page** | `/` on the Studio domain | Public front door with tabs Home, Control, Broadcast Kit |

---

## 0. Intake: ask the owner first (don't guess)

Keep every answer in **one** config file (`brand.json`) so nothing is typed twice.

| Item | Example | Used for |
|---|---|---|
| `orgName` | "Grace Community Church" | On-screen text, titles, guides |
| `short` | "GCC" | File prefixes (`GCC-Intro-Sting.webm`), template names ("GCC Lyrics"), OBS folder `C:/GCC` |
| `wordmark` / `subWordmark` | "GRACE" / "COMMUNITY CHURCH" | Top bar, footer |
| `location` | "Leeds, United Kingdom" | **Town and country only**, never a street address or postcode |
| `coords` (optional) | "LAT 53.80N LON 1.55W" | Decorative HUD text on the home page (town centre, not the building) |
| `timezone` | "Europe/London" | Countdowns, timers, logs |
| `serviceTimes` | "Sundays 10:30" | Home page, countdown defaults |
| `motto`, `headline`, `scripture`, `scriptureText` | "Serving our city", "LIGHT FOR / THE CITY.", "JOHN 8:12" + KJV text | Home hero, sample graphics (taken from the attached artwork when shown there) |
| `studioDomain` | `broadcast.example.org` | Worker custom domain (**DNS changes need the owner's written approval**) |
| `website` | `https://example.org/` | Footer link |
| `kitUrl` | empty, or a GitHub Pages address | Empty = kit served by the Worker at `/kit` (recommended). A URL = the Kit tab opens it in a new tab |
| Repository | `owner/broadcast` | One repository for everything. **Ask if it is public**: then no email address may ever be written into it (§4) |
| Sign-in | Google (+ One-time PIN backup) | Cloudflare Access login methods |
| Permanent admins | 1–3 email addresses | Built-in admins of the media team list (stored as fingerprints if the repo is public) |
| Bible | KJV | Only public-domain translations unless the owner holds a licence |
| CCLI | licence number or none | Copyright bar |
| Motion style | bold or subtle | Spins, bursts, particles |
| Platforms | Windows, Mac or both | OBS collections and link program builds |
| Cameras | how many | Default camera names (Camera 1–4, Slides, Guest) |

Also ask: is the logo final and does a transparent or vector version exist? Does the organisation already have a
website, sign-in system or team list to reuse? Which FreeShow and OBS versions are installed?
Where the owner doesn't answer, use these defaults and say so: `short` from the initials, bold motion, both
platforms, 4 cameras, KJV, no CCLI number.

---

## 1. Attached images (logo, artwork, badge)

The owner attaches some or all of: **the logo**, **a piece of artwork** that shows the look they want (for example a
poster or social graphic) and **a logo on a dark badge** (ring, circle, glow). Treat them as follows.

1. **Never alter the sources.** Copy them to `brand/source/`; write every derived file to `brand/processed/`.
2. **Logo master.** If the logo has an alpha channel, trim it to its alpha bounding box. If it is white or light on a
   dark background, cut it out by **un-multiplying** against the background: measure the background per row from
   the image edges (backgrounds are often vertical gradients), then for each pixel
   `alpha = max over channels of (pixel − bg) / (255 − bg)`, colour = `bg + (pixel − bg) / alpha`. Drop alpha below
   ~3 % (JPEG noise), and remove specks with a connected-component pass that keeps thin letters (keep components with
   > 40 px **or** ≥ 12 px tall). This keeps soft glows as real transparency instead of hard edges.
   Ask for a better file if the result looks rough. Prefer the largest source: a 2000 px poster beats a 500 px crop.
3. **Light-background variants.** White lettering disappears on white. For every logo/badge produce two versions:
   **white** (for dark backgrounds, OBS, video) and a **dark brand colour** (for white/light backgrounds, print, web),
   recolouring only the lettering inside the badge, never the glow. Check both on dark, white and a light tint.
   Make a script for it (`tools/cutout_*.py`) so a better source can be re-processed.
4. **Artwork as the design reference ("perspective").** Extract the look, not the picture: palette, type style,
   glows, gradients, decorative devices (HUD corner brackets, coordinates, starfields, wireframe globes, ribbons,
   orbit lines), headline wording and scripture. Rebuild those elements in CSS/SVG so they scale and animate. Never
   embed the artwork as a background image.
5. **Palette.** 4–6 dominant colours (ignore near-white/black), mapped to roles: `deep`, `navy` (panel), `primary`,
   `accent` (metallic/warm; gold `#FFC857`/`#FF9F43` if the brand has none), `secondary`, `alert` (a red). Check white
   text on `deep` and `navy` meets WCAG AA. Show the owner the palette and a 6-frame preview sheet of the intro sting
   before rendering everything.
6. **Notable shape.** Note any element worth a glint (cross, flame tip, crown) as a fraction of the trimmed logo's
   width/height, e.g. `{ x: 0.075, y: 0.06 }`.
7. **Fonts.** Display Montserrat 700/800, body Inter 400/600, labels JetBrains Mono 500 (all SIL OFL). Bundle
   Latin-subset WOFF2 files (npm `@fontsource/*` is a convenient source). **No Google Fonts or CDNs.** In FreeShow and
   OBS files use fonts present on both Windows and Mac: Arial, Arial Black.
8. **Favicon / touch icon** from the logo's symbol on the brand `navy`.
9. **The home hero may show the badge logo.** If a dark-lettered badge is used on a dark page, fill the inside of
   the ring with a soft light disc so the lettering stays readable.

---

## 2. Architecture and repository layout

One repository, deployed by **Cloudflare Workers Builds** from `main` (build `npm run build`, deploy
`npx wrangler deploy`). Plain ES modules with no front-end framework worked well and keeps one source of truth
shared by the Worker, the browser pages and the link program (Vite + Preact is fine too; the rules are the same).

```
brand.json                         every organisation detail (the only place)
brand/source/, brand/processed/    original images; cut-outs and variants
site/index.template.html           home page          site/kit.template.html     Broadcast Kit page
site/control.template.html         control desk        site/display.template.html screen page
site/assets/style.css              shared tokens + public pages + desk shell
site/assets/fonts/*.woff2          bundled fonts
site/assets/control.js             team list UI
site/assets/studio/core.js         templates, validation, on-air rules (shared everywhere)
site/assets/studio/frames.js       camera-frame geometry + camPlan (single source of truth)
site/assets/studio/render.js       draws every graphic as DOM/SVG (screens + desk previews + kit)
site/assets/studio/desk.js         the desk          site/assets/studio/display.js   the screens
site/assets/studio/studio.css      on-air graphics + desk styles
worker/index.js                    routes, headers, CSPs, sign-in gate
worker/auth.js                     Cloudflare Access JWT check     worker/team.js   media-team Durable Object
worker/team-core.js                email helpers (Node-testable)   worker/room.js   live room Durable Object
apps/link/link.mjs, lib.mjs, VERSION, RELEASE-NOTES.md            link program
kit/scenes/*.html, kit/scenes/lib.js                               deterministic animation scenes
kit/media/, kit/frames/            rendered kit files (committed; rendered locally)
kit/obs/countdown.html, OBS-README.txt, kit/KIT-README.txt, kit/frames/README.txt
tools/build.py                     builds dist/ (pure Python standard library: it runs on Cloudflare's build machine)
tools/build_kit_site.py  build_freeshow.py  verify_import.py  build_obs.py
tools/render.mjs  build-media.sh  render_frames.sh  export_frame_geometry.mjs  cutout_*.py
tests/*.test.mjs                   unit + end-to-end (node --test)
docs/                              BUILD-BRIEF, SETUP-SIGN-IN, SETUP-SCREENS, FREESHOW-LINK, guides
.github/workflows/link-release.yml
wrangler.jsonc  package.json  CLAUDE.md  README.md
```

`wrangler.jsonc`: `main` = `worker/index.js`; `assets` `{ directory: "./dist", binding: "ASSETS",
run_worker_first: true, html_handling: "none", not_found_handling: "none" }`; custom domain route;
`workers_dev: true`; **`preview_urls: false`** (control must never sit on an unprotected preview address);
**`keep_vars: true`** (dashboard variables survive deploys); `observability.enabled`; Durable Objects `TEAM`
(`TeamDirectory`) and `ROOM` (`OverlayRoom`), both `new_sqlite_classes` migrations (no dashboard setup needed).

`tools/build.py` must use only the Python standard library (no Pillow on Cloudflare's build machine; read PNG sizes
from the IHDR bytes) and avoid syntax newer than Python 3.11. Node is available there (used to export frame geometry).

Write the repository rules in `CLAUDE.md` (copy §4's "never break" list, §13 and §14).

---

## 3. Deliverable D: home page (`/`)

Public, **no JavaScript**, strict CSP, no inline `style=""` attributes (CSP `style-src 'self'` blocks them),
bundled fonts, built from the attached artwork's look:

- Sticky bar: logo symbol + wordmark + "BROADCAST STUDIO"; pill tabs **Home** (current), **Control** (`/control`),
  **Broadcast Kit** (`/kit`, or the Pages URL in a new tab with `rel="noopener"`).
- Hero recreating the artwork in CSS/SVG: HUD corner brackets, coordinates, starfield (layered radial-gradient tiles
  drifting slowly), the logo or badge (§1.9), a rule with an accent segment that sweeps, the two-line gradient
  headline with glow (`background-clip:text` + `filter: drop-shadow`; keep each line on one line with
  `white-space:nowrap` and a `clamp()` size), the scripture in mono gold, service times and location. Decorative 3D
  element as SVG animated **without script**: e.g. a wireframe globe whose meridians are ellipses animated with a
  generated `scaleX(cos θ)` keyframe table, latitude rings, pulsing city dots, routes, and a comet on a tilted orbit
  via SMIL `<animateMotion>` (allowed under the CSP).
- Two large cards: "Media team sign-in" and "FreeShow & OBS / Broadcast Kit".
- Sections describing the system: the four parts, "one take, three outputs" mock screens (OBS lower third, FreeShow
  full-screen verse, Stage timer), template categories, camera-frame diagrams (generated SVG from the geometry),
  "safe on air", build plan/phase timeline.
- Footer: logo, location (town and country), service times, website link, brand ribbon (clipped: no horizontal scroll).
- `prefers-reduced-motion`: all animation off. No horizontal scroll at 390 px. **Never redirect `/` into control.**

---

## 4. Sign-in and the media team (never break)

**Two checks, both required** for `/control`, `/control/api/*`, `/control/ws`, `/api/admin/*`:
1. **Cloudflare Access** (Google sign-in, plus One-time PIN as a backup for non-Google addresses).
2. **The media-team list** in the `TeamDirectory` Durable Object. The Access policy is **Allow → Everyone**: the team
   list is the real gate, so people are added/removed in Control without touching Cloudflare.

Worker rules:
- Verify the Access JWT (`Cf-Access-Jwt-Assertion` header or `CF_Authorization` cookie): RS256 only, key from
  `https://<ACCESS_TEAM>/cdn-cgi/access/certs` (cache 1 h, refetch once on an unknown `kid`), `aud` includes
  `ACCESS_AUD`, `iss` = `https://<ACCESS_TEAM>`, `exp`/`nbf` (60 s skew), `email` present. Lower-case the email.
- Missing `ACCESS_TEAM` or `ACCESS_AUD`: **503 "Control is locked", never open.** No token (e.g. workers.dev): 401.
  Bad token: 401 with the reason. Signed in but not on the list: 403 "Not on the media team yet" with a
  "use a different account" link to `/cdn-cgi/access/logout`. These are small branded pages (no script).
- `DEV_AUTH=local` (git-ignored `.dev.vars`) skips sign-in for `wrangler dev` only, **ignored once `ACCESS_AUD` is
  set**; the user comes from an `X-Dev-Email` header or `DEV_EMAIL`.
- Writes (`POST`/`DELETE`) need a same-origin `Origin`, JSON content type and the **admin** role; the control
  WebSocket needs a same-origin `Origin` (cross-site WebSocket hijacking).

Team list:
- Roles **Admin** (can change the list, screen links, link token) and **Operator** (runs the desk).
- **Permanent admins** from §0 can't be removed. If the repository is public, store them only as
  `sha256("<salt>:" + email)` fingerprints plus a masked hint (`ad•••@example.org`); show the full address once that
  person has signed in. Extra permanent admins may come from a dashboard variable `OWNER_EMAILS` (never in the repo).
- Nobody can remove themselves. Every change is logged (who, what, when in local time).
- Control page section "Who can sign in": add form (email + role), list with role/Permanent/You pills, Remove,
  recent changes.

Owner setup guide (`docs/SETUP-SIGN-IN.md`), with the exact pitfalls seen in production:
1. Zero Trust › choose a team name → team domain `<team>.cloudflareaccess.com` (it may be a generated name such as
   `bright-river-1a2b`: use whatever it shows).
2. Google Cloud Console › OAuth client (Web application): JavaScript origin `https://<team>.cloudflareaccess.com`,
   redirect URI `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`. A `redirect_uri_mismatch` error almost
   always means an example team name was copied instead of the real one. Publish the consent screen.
3. Zero Trust › Integrations › Identity providers › Google (paste ID/secret, **Test**); add One-time PIN.
4. Access controls › Applications › Self-hosted: hostname = Studio domain, **path `control`** (without a path the
   whole site, including the home page and kit, asks for a login). Login methods: tick Google (+ PIN), **untick
   "Cloudflare"** (account login confuses volunteers). Policy **Allow → Include Everyone** (without a policy Access
   says "That account does not have access").
5. Copy the application's **AUD tag**. Worker › Settings › Variables: `ACCESS_TEAM` = team domain (no `https://`),
   `ACCESS_AUD` = AUD tag. Deploy. (`ACCESS_TEAM` is not a list of emails.)
6. The Worker's own "Access" tab in the dashboard only lists protected hostnames; don't press "Enable access" there
   (it would protect the whole Worker).

---

## 5. Deliverable B: the Broadcast Studio

### 5.1 Routes, headers and CSPs

| Route | Who | Notes |
|---|---|---|
| `/`, `/index.html` | public | Home CSP |
| `/kit`, `/kit/(media|freeshow|downloads|frames)/…` | public | Kit CSP (adds `media-src 'self'` for preview videos) |
| `/control` | team | Control CSP (`script-src 'self'; connect-src 'self'; frame-src 'self'` for screen previews; `frame-ancestors 'none'`) |
| `/control/api/me`, `team`, `team/:email`, `log`, `screens`, `screens/:output/rotate`, `activity`, `link-token` | team / admin | JSON |
| `/control/ws` | team | live desk connection |
| `/o/:output?k=KEY` | anyone with the key | `obs`, `freeshow`, `stage`; read-only; CSP `frame-ancestors 'self'`; wrong key → 403 page |
| `/o/ws?output=&k=` | screens | read-only WebSocket |
| `/link/ws` | link program | `Authorization: Bearer <link token>` |
| `/healthz` | public | `{"ok":true}` |

Every response: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`.
Pages `Cache-Control: no-store`. Home CSP: `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self';
frame-ancestors 'none'; base-uri 'none'; form-action 'none'`.

**Cache busting is mandatory:** stylesheets and scripts are linked as `file.css?v=<hash of content>` (written by the
build into every page and into `assets/version.json` for the Worker's message pages) and served `immutable` for a
year; unversioned `/assets/*` an hour; Studio modules imported by other modules (`/assets/studio/*`) `no-cache`.
Without this, people who visited before an update see an unstyled page.

Screen links returned by the API are **paths** (`/o/obs?k=…`); the desk adds `location.origin` (correct behind any
proxy and in `wrangler dev`, which rewrites the host).

### 5.2 State, sync and the on-air rules (`core.js`)

- `State = { v: 1, items: {id: Item}, order: [ids], timer, link }`. `Item = { id, template, data, targets
  {obs, freeshow, stage}, state 'cued'|'on'|'off', slot, takenAt, updatedBy, pos?, live? }`.
- **One reducer**, `applyOp(state, op, {who, now})`, used by the room (authoritative) and nowhere bypassed. Ops:
  `add`, `update` (data and/or targets), `take`, `hide`, `delete`, `step` (±1 page), `move` (reorder), `clear`
  (`obs`/`freeshow`/`stage`/`all`), `timer` (`set` minutes or finish-by HH:MM + label + grace + start, `start`,
  `pause`, `add` ±ms, `reset`), `link` (settings patch). Returns `{state, log?, id?}` or `{error}`.
- **Slots and z-order:** background 0, frame 10, fullscreen 20, lower 30, banner 40 (max 2), ticker 45, badge 50
  (max 3), watermark 55. Taking an item pushes the oldest item in the same slot **on each of its target screens**.
  **Emergency** scrolls are never pushed off; only Hide/Clear removes them. Clearing one screen removes that target
  and leaves the item on its other screens.
- **Validation** (`cleanData`): only known fields; text cut to max, `\r\n` normalised, newlines removed from single
  lines; numbers clamped; selects checked; toggles boolean; datetimes `YYYY-MM-DDTHH:MM`; `_page` 0–999. Old saved
  rooms are repaired on load (`normaliseState`: drop unknown templates, rebuild order, **merge defaults for new
  settings**).
- **Safeguarding:** a name strap marked "This person is a child" refuses Show until "Parent or guardian consent given"
  is ticked.
- **Sync:** JSON over WebSocket. The room (SQLite Durable Object, hibernation API) sends a full `snapshot`
  (`{state, now}` + recent log + link status for desks) on connect and after every change; small state makes this
  simpler and safer than field patches. `ping`/`pong` carry server time so screens and desks share one clock. Desk
  ops carry a `ref`; the room answers `ack` (with new `id`) or `error`. Screens and the link may not send ops (error).
  Presence (screens connected per output, signed-in people) goes to desks.
- **Activity log** (200 entries) in local time.
- **Time helpers** in the local zone: `zonedToUtc("YYYY-MM-DDTHH:MM")` (correct across summer time), `untilClock`,
  `timerView` phases ok / 5 min / 2 min / 1 min / grace / over / paused.

### 5.3 Templates (each has a number, a category, fields, defaults, sample data, default screens)

| # | Category | Template |
|---|---|---|
| 101 | 1 Worship | Worship Lyrics – Lower Third (lines per screen 1–2; Next/Prev move lines; blank line = verse break) |
| 201 / 202 | 2 Scripture | Bible Verse – Lower Third (pages ≤160 chars) / Full Screen (pages ≤320, FreeShow by default) |
| 203 | 2 Scripture | Scripture from FreeShow (filled by the link program) |
| 301 / 302 | 3 Sermon | Sermon Title (title, series, speaker) / Preacher ID |
| 401 | 4 Names | Pastor / Minister name strap (name, title, department, left/centre/right, child + consent) |
| 501 | 5 Announcements | Announcement card (kicker, heading, body, when, where; OBS + FreeShow) |
| 76–93, 239–241 | 6 Camera frames | the 17 frames (§6) |
| 701 / 702 / 703 | 7 Live graphics | LIVE badge (corner) / Logo watermark (corner, opacity) / Copyright bar (song, writers, ©, CCLI song + licence) |
| 801 / 802 | 8 Countdowns | Service countdown (to a local date-time, days shown separately, message after start) / Speaker timer – corner |
| 1401 | 14 Special | Scrolling news ticker (speed 1–5) |
| 1701 | 17 Speaker timers | Speaker Timer – Stage Screen (one shared timer; 5/2/1-minute warnings, grace, overtime, finish-by, next item) |
| 1801–1810 | 18 Announcement scrolls | General, Church info, Weekly, Daily (with date), Important, News, Congregational, Service updates, Special notice, **Emergency** |

Paging balances page lengths (no 9-character stub on the last page). All text that may overflow **shrinks to fit**.
Numbers are unique across the library (unit-tested). Reserve the remaining categories for later.

### 5.4 Screens (`/o/obs`, `/o/freeshow`, `/o/stage`)

- A 1920×1080 stage scaled to the window (OBS browser sources are exactly 1920×1080 → scale 1).
- **OBS page is fully transparent**: no `color-scheme` on the real screen page (a dark colour scheme can give the
  page an opaque canvas). Only previews (`?preview=1`) set `color-scheme: dark`, because Chrome paints an iframe
  white when its colour scheme differs from the embedding page.
- Graphics animate in/out with **transform and opacity only**; redraw an item only when its fingerprint changes;
  live numbers (countdowns, timers, clocks) tick 4× a second.
- **Stage** has a black background and shows the speaker timer by itself whenever it is set (unless a full-screen
  item is up): big mono time, label, colour by phase, progress bar, "finish by", next item, local clock.
- Cache the last snapshot in `localStorage`; **never blank the screen on a network error**; reconnect with backoff;
  a replaced key (close code 4003) shows a message only in preview/debug. `?debug=1` shows a safe-area guide.

### 5.5 The control desk (`/control`)

Header "Welcome / Signed in as … (Admin)" and Sign out. Then:

- **Desk bar:** connection pill, On-air pill (pulses red when anything is on), local clock, who is signed in,
  **Split editor** toggle, **Clear all screens** (confirm).
- **Live screen previews** of OBS, FreeShow and Stage (iframes of `?preview=1`, scaled with a ResizeObserver),
  "n connected" per screen, a **moving conic-gradient border** while that screen has something on (masked ring;
  re-apply after the cards load), and Clear per screen.
- **Templates** (left): grouped by category, search by name or number (`/` focuses search). Click → adds the item
  (cued, sample data) and opens it in the active editor.
- **Editor(s)** (centre): **Split editor** shows two panes (A/B, the active one outlined gold); templates and rundown
  items open in the active pane. Each pane: title with number, state badge (Ready/ON AIR/Off), **Send to** segmented
  switch **OBS | FreeShow | Stage | All** (toggles targets; All turns all three on, again turns them off; works while
  on air: one tap moves a graphic between screens), "Showing on …" text, the fields, a live 16:9 preview drawn by
  `render.js`, **Show / Hide / ◀ Prev / Next ▶ / Delete**, page indicator. **Changes go on air as you type**
  (debounced 300 ms; a pending edit is flushed before Show/Next/Prev).
- **Rundown** (right): numbered items, state dot, screens + summary, Show/Hide; click opens it.
- **Speaker timer:** minutes **or** finish-by time, label, grace minutes, Set & start / Start / Pause / −1 / +1 / Clear,
  live readout.
- **Screen links** (copy; admins: **New link** rotates the key, old link stops at once), **FreeShow link** panel
  (§7), **Camera placement** settings (§6), **On-air log**, link to the kit.
- **Move and resize on screen** (built for one organisation, include it): drag a graphic on a live picture of a
  screen, scale slider 0.3–2.5, saved per output in `item.pos[output] = {x, y, s}` (clamped ±1920/±1080), "same on
  every screen"; the screen applies it as a transform on the wrapper about the graphic's centre; frames use
  `placed()` (§6) so OBS positions and camera placement follow.
- Keyboard: **Space** Show, **Esc** Hide, **← →** pages, **1–9** open rundown items (never while typing).
- Toasts for every result; touch targets ≥ 44 px; visible focus rings; works at 390 px with no horizontal scroll.
- Guard against **CSS class clashes** between the public stylesheet, desk and on-air graphics (prefix graphic classes,
  e.g. `gcard-kicker`; a `.live` class on the home page once moved the desk's preview cards).

---

## 6. Camera frames (17 layouts)

`frames.js` is the **single source of window geometry** (1920×1080 px): used by the screens, the editor's OBS position
box, `camPlan()` (link program) and the kit. A frame is an opaque branded panel with see-through windows, drawn as
**one SVG path with `fill-rule: evenodd`** (stage rectangle + rounded-rect holes), plus outlines, labels and text
panels. **The overlay never carries camera video; OBS does.** Frames go to OBS by default.

| # | Frame | Layout |
|---|---|---|
| 76 | Full Camera Frame | one inset window, logo in the margin |
| 80 | Picture-in-Picture | full camera (plain, no panel) + small 16:9 window, size 15–50 % of width, chosen corner |
| 81 | Dual Camera | two 16:9 side by side |
| 83 | Split Screen | two full-height windows, first 30–75 % |
| 82 | Triple Camera | one big 16:9 + two stacked 16:9 filling the width exactly (`a + gap + s = width`, `a·9/16 = 2·s·9/16 + gap`) |
| 239 | Quad Multi-Camera | 2×2 16:9 |
| 86 | Camera + Scripture | camera 35–75 %, left/right, Scripture panel (reference + verse, pages ≤230, Next/Prev) |
| 87 | Camera + Lyrics | camera above, lyrics band below (lines, Next/Prev) |
| 88 | Camera + Presentation | big 16:9 for Slides, small 16:9 speaker, caption panel |
| 89 | Interview / Testimony | two 16:9 windows with name straps (name + title each) |
| 90 | Guest Video Call | big guest window, small house camera, "Joining us from" panel |
| 84 | Vertical Camera | centred 9:16 window + caption |
| 91 | Live Camera Border | animated rotating conic ring (masked) around the full camera |
| 92 | Corners | accent corner brackets only |
| 240 | Camera + Announcement | camera + kicker/heading/details panel |
| 241 | Camera + Countdown | camera + live countdown panel (days separately) |
| 93 | Multi-Camera ID | labels only, for a quad/dual/triple/split grid |

Every frame: **Look** Bold 3D (gradient panel, bevelled metallic gold outline with dark bevel shadow and inner
highlight, brand ribbon along the bottom masked off the windows, a light **sweep** travelling round each window with
`pathLength=1000` dash animation, 4 s loop) or Flat (solid panel, thin outline, small sweep); outer margin 0–200,
gap 0–120, show labels; per window a label and a **camera source** (Camera 1–4, Slides, Guest, Nothing).
**Round window edges, not sizes** (`w = round(x + w) − round(x)`), or neighbouring windows overlap by 1 px.
Use `box-sizing: border-box` inside frames (panel padding otherwise pushes panels off the stage). Unique SVG ids per
drawn instance (several previews on one page).

`placed(rect, pos)`: scale about the stage centre (clamped 0.3–2.5), then offset.

**OBS position box** in the editor: Window, Camera, X, Y, W, H with Copy buttons, plus the hint "Edit Transform ›
Positional alignment Top Left · Bounding box: Scale to outer bounds · Crop to bounding box".

**Automatic camera placement** — `state.link`: `camAuto` (**default off**), `camFit` `fill` (scale to outer bounds +
crop) or `fit` (scale inside), OBS source names `cam1–cam4, camSlides, camGuest` (defaults "Camera 1"… "Slides",
"Guest"). `camPlan(state)` (pure) returns `null` when off; otherwise `{fit, place:[{name,x,y,w,h}], hide:[names]}`
for the newest frame **on air on OBS**; with none, Camera 1 full screen and the other named cameras hidden. A camera
is placed once even if two windows name it; "Nothing" is skipped; cued frames and FreeShow-only frames do nothing.
Desk card "Camera placement": tick box, fill/fit, six source-name inputs, Save.

---

## 7. Deliverable C: the link program (`apps/link/`)

Single source `link.mjs` (+ pure `lib.mjs`), importing `core.js`/`frames.js`; no dependencies (uses the platform
`WebSocket` with a `headers` option, which Node 22+ and Bun both support).

- **Settings** asked on first run (or `--setup`), saved readable by this user only (`%APPDATA%\<App>\config.json`
  or `~/.<app>.json`, mode 600): Studio address, link token, FreeShow API address (`http://localhost:5506`) and
  password, OBS WebSocket address (`ws://localhost:4455`, or `off`) and password. Flags `--version`, `--config`,
  `--poll-ms`.
- **Studio:** WebSocket `/link/ws` with `Authorization: Bearer <token>`; reconnect with backoff; heartbeat every 3 s;
  status messages; on close code 4001 explain the token was refused; on 4002 (another link took over) wait 60 s.
- **FreeShow (verified against FreeShow 1.6.7 source):** `POST /` JSON `{action:"get_output"}`, password as
  `Authorization: Bearer`, 401 = unauthorised, **204 = nothing**, otherwise the active output's `out` object.
  A Bible verse on output is a slide with `id: "temp"` whose `customDynamicValues` hold `scripture_reference`,
  `scripture_name` and `scripture_text` (a list of `[verse number, text]` pairs, or a plain string on a reference
  slide; fall back to `scripture1_*`). Strip markup and entities. Anything else is "no Scripture"; any unexpected
  shape is "not understood". Poll ~3×/s.
  **A new value must be read twice in a row before it is sent** (no flicker). **Fail safe:** unreachable,
  unauthorised or not understood → send `null` at once. On Ctrl+C send `null` before exiting.
- **OBS WebSocket v5:** Hello → Identify with `authentication = base64(sha256(base64(sha256(password + salt)) +
  challenge))`, `eventSubscriptions: 1 << 2` (Scenes). Requests op 6 / responses op 7, 5 s timeout.
  **NDI switch:** for every scene, `GetSceneItemId(ndiSource)` → `SetSceneItemEnabled(ndiOn)`; report
  `source-missing` if no scene has it. **Camera placement:** on every state change and on
  `CurrentProgramSceneChanged`: `camPlan`; if `null`, **never touch OBS**; read the program scene and
  `GetVideoSettings` (scale from 1920×1080); per source `GetSceneItemId` → `SetSceneItemTransform`
  (`positionX/Y`, `alignment: 5`, `boundsType` `OBS_BOUNDS_SCALE_OUTER`/`INNER`, `boundsWidth/Height`, crops 0,
  `cropToBounds` for fill) and `SetSceneItemEnabled(true)`; hide the others. Skip when `[scene, plan]` is unchanged;
  if a change arrives while busy, run once more afterwards (no polling of OBS).
- **Reports** FreeShow `ok|unreachable|unauthorised|not-understood`, OBS `ok|off|unreachable|unauthorised|
  source-missing` (+ detail), version.

Studio side (`room.js`):
- **Link token:** admin makes it in Control (`pfl_` + 256 random bits), **shown once**, only its SHA-256 stored;
  "Make a new link token" replaces it and disconnects the old link; Revoke. One link connection at a time.
- The link may only send `status`, `scripture` and `ping`. `applyLinkScripture(state, value)` (pure, in `core.js`):
  creates/updates the special item `freeshow-scripture` (template 203, first in the rundown), remembers whether
  FreeShow is showing it (`live`), **null always takes it off** (even with Follow off), and with **Follow FreeShow**
  on (default) a verse goes on air by itself. Switching Follow on while FreeShow is showing a verse puts it on air.
- **Watchdog:** Durable Object alarm every 3 s while a link is connected or the item is on; if the link has been
  quiet for 10 s, take the Scripture off and log it.
- Link settings in `state.link`: `follow` (true), `ndiSource` (""), `ndiOn` (false), plus §6's camera settings.
- Desk **FreeShow link** panel: pills (Link connected vX / FreeShow / OBS + detail), current verse with Show/Hide and
  "Open in editor", Follow tick box, NDI source name + **NDI on / NDI off**, download and guide links, and for admins
  the token box (shown once with Copy; Revoke).

**Release:** `.github/workflows/link-release.yml` on tags `link-v*` **and** `workflow_dispatch` with a `tag` input:
run unit tests, check `apps/link/VERSION` matches the tag, `bun build --target=node` → `<app>-link.mjs`
bundle, `bun build --compile --target=bun-{windows-x64,darwin-arm64,darwin-x64,linux-x64}`, `SHA256SUMS.txt`, then
`gh release create "$TAG" --target <sha>` (this creates the tag when run by hand) or `upload --clobber`. Release
notes list which file for which computer and the unsigned-binary steps (Windows SmartScreen **More info › Run
anyway**; Mac right-click › **Open**). If the session cannot push tags, dispatch the workflow through the REST API
(`POST /repos/{owner}/{repo}/actions/workflows/link-release.yml/dispatches`).

---

## 8. Deliverable A: the Broadcast Kit

### 8.1 Deterministic animation pipeline

- Each scene is an HTML page (`kit/scenes/*.html`) exposing `window.renderAt(t)` (pure function of time),
  `window.DURATION`, and `window.sceneReady = true` once images and fonts have loaded. Served over local HTTP (masks
  don't load from `file://`); the renderer maps `/assets/*` to `site/assets/*` so the Studio's own code can be used.
- **3D logo in CSS 3D, no WebGL:** 12–24 stacked copies along `translateZ` as a warm metallic extrusion (darkened,
  sepia-tinted), **front-facing and back-facing sets both with `backface-visibility: hidden`**, a back face rotated
  180°, and a sheen band masked to the logo (`mask-image: url(logo)`).
- Effects: light rays drawn **once on a canvas with a blur filter** (feathered wedges fading out by ~70 % radius;
  hard wedges look like a cheap sunburst), seeded sparks (burst and seamless drift), four-point star glints, SVG
  ribbons drawn with `stroke-dasharray`.
- **Renderer** (`tools/render.mjs`): Playwright (load via `createRequire` so a global install works), 4 browsers in
  parallel, `renderAt(i/fps)` + two animation frames + screenshot with `omitBackground`. VP9 with alpha:
  `libvpx-vp9 -pix_fmt yuva420p -auto-alt-ref 0 -metadata:s:v:0 alpha_mode=1 -b:v 0 -crf 30`; opaque backgrounds
  VP9 `yuv420p -crf 36`. Posters scaled with `scale=min(960\,iw):-2` (never upscale). Stills as JPG (1080p and 4K via
  `deviceScaleFactor: 2`).
- **Verify:** decode with `-c:v libvpx-vp9` (the decoder that keeps alpha): intro has real transparency and a fully
  transparent last frame; transition covers **every pixel** at 0.9, 1.2 and 1.5 s (skewed bands must be wide enough
  for the slant: an 18° skew shifts edges ~245 px); loops: last→first difference ≈ an ordinary frame step. Draw a
  video into a canvas over red in Chromium: transparent corners must stay red.
- `tools/build-media.sh [name]` renders everything or one item. Rendering needs Chromium and ffmpeg, so it runs on a
  computer and the **outputs are committed**; Cloudflare only packages them.

### 8.2 Media

| File | Spec |
|---|---|
| `<S>-Intro-Sting.webm` | 7 s, see-through. Backdrop fades in; light burst; logo flies from deep Z with 1½ turns and overshoot; shock ring; ribbons draw in; sparks; two sheen passes; glint on the notable shape; exits through the camera; last frame fully transparent |
| `<S>-Transition-Sting.webm` | 2.5 s. Four skewed brand bands fully cover 0.9–1.5 s (cut 1.2 s); logo spins in; bands wipe out |
| `<S>-Corner-Logo-3D.webm` | 800×500, 12 s seamless: sway, halo pulse, drifting sparks, sheen, glint, one full spin |
| `<S>-Lower-Third-3D.webm` | 8 s seamless, **no text**: angled 3D plate (name band with accent top edge, title band with alert bottom edge), logo badge, sheen. Text boxes: name x 420, y 828, 880×84; title x 420, y 922, 780×60 |
| `<S>-Motion-Background(-Dark).webm` | 20 s seamless: rays turn exactly one ray-spacing per loop; bokeh wrap whole numbers of times; periodic ribbon waves |
| Stills 1080p + 4K | Welcome (big 3D logo), Lyrics, Scripture (accent frame, reference banner, glass text area), Announcement (logo panel + text side), Sermon (logo, rule, title area) |
| PNGs | corner logo, lower third, transparent logo; every logo variant from §1 |

### 8.3 FreeShow files (verified against FreeShow 1.6.7 import code)

- `.fstemplate` / `.fsoverlay` = zip of `data.json` + media files by base name. `data.json` =
  `{"template"|"overlay": {...}, "files": ["<original path>", ...]}`. On import FreeShow copies each file into its
  data folder and **string-replaces every variant of the original path** (forward slashes, backslashes, JSON-escaped)
  in `data.json`. Use a placeholder path that never exists (`/<S>-FreeShow/media/<file>`). `template.id` becomes the
  id. File names: no `/` (use a slug).
- Template: `{ id, name, color, category: "song"|"scripture"|"presentation", settings: { mode?, backgroundPath? },
  items }`. Text item: `{ style: "top:…px;left:…px;width:…px;height:…px;…", align, lines: [{ align: "text-align:…;",
  text: [{ value, style }] }], textFit: "shrinkToFit" }`. Media item: `{ type: "media", src, style, fit, loop, muted }`.
  Backgrounds via `settings.backgroundPath` (a media item would restart on every slide).
- Scripture templates: `settings.mode = "scripture"` with `{scripture_reference}`, `{scripture_text}`,
  `{scripture_name}`. **Ids must never contain "scripture"** (FreeShow treats those as built-in): use `<s>_bible`.
- Set: Lyrics (motion), Lyrics – Livestream (transparent, lower bar), Scripture (still), Scripture – Motion,
  Scripture – Livestream, Announcement, Sermon, Welcome; overlays Corner Logo 3D, Corner Logo (Static), Lower Third
  (video + 2 text items), Intro Sting (`displayDuration: 7`), Transition Sting (`2.5`); and one overlay per camera
  frame per look.
- `tools/verify_import.py` replays the unzip-and-rewrite for a Windows and a Mac data folder on every file and fails on
  broken JSON, a surviving placeholder, a listed file missing from the zip, a scripture template without
  `{scripture_text}`, an id containing "scripture", or an item without position. (Compare parsed values, not
  re-encoded JSON: re-encoding doubles Windows backslashes.)
- Guide notes: import with **File › Import › More options › Template / Overlay**; for the livestream, a second FreeShow
  output with NDI on using the Livestream templates, received in OBS with the DistroAV plugin; if an older import
  makes Scripture look default, delete the old Scripture templates and import again.

### 8.4 OBS scene collection (checked against OBS 33's importer)

- One JSON per platform, differing only in absolute paths `C:/<S>` and `/Users/Shared/<S>`. Don't use `./` paths (the
  importer joins them without a separator). Required keys: `name`, `sources`, `current_scene` (the importer rejects
  files without them), plus `current_program_scene`, `scene_order`, `transitions`, `current_transition`,
  `transition_duration`. Deterministic `uuid5` ids. Write Windows ids (`text_gdiplus` → FreeType, `dshow_input` →
  `av_capture_input` are converted on Mac); text has `color`, `color1`, `color2` as **ABGR** integers.
- Scenes: Starting Soon (motion background, nested corner logo, countdown browser source), Intro (welcome still +
  intro sting, no loop), Live (Camera 1, corner logo, lower third hidden, Studio Graphics browser source), Sermon
  (lower third shown), Sermon Title, Announcements, Be Right Back, Ending; nested `[Overlay] Corner Logo` and
  `[Overlay] Lower Third` (edit once); **one `<S> Frame • <name>` scene per camera frame** with the cameras under the
  windows (`bounds_type: 3`, bounds = window size, `bounds_crop: true`, top-left alignment 5), the frame WebM on top
  and text sources for labels and panels.
- Sources: Camera 1–4, Slides, Guest as capture devices with empty settings (names must match the Studio's camera
  names); a browser source "Studio Graphics" with an empty URL for the OBS screen link (never put a key in the kit).
- Stinger `obs_stinger_transition` with `path`, `tp_type: 0`, `transition_point: 1200`, set as current.
- `countdown.html` (browser source, transparent): service times editable at the top (day 0 = Sunday, 24-hour),
  `?t=HH:MM` override, days/hours/mins/secs tiles, then a "starting" message for 15 minutes.
- The builder validates that every scene item's `source_uuid` resolves and every file exists.

### 8.5 Camera frames in the kit

`tools/export_frame_geometry.mjs` writes `frames.json` from `frames.js`; `tools/render_frames.sh` renders every frame
in both looks with the **Studio's own renderer** (a harness page importing `render.js`) as a transparent PNG and a
4 s WebM loop (freeze CSS animations with `document.getAnimations()` and set `currentTime` per frame), labels and
panel text hidden. **The build re-exports the geometry and fails if it differs from the committed `frames.json`**
("re-run render_frames.sh"). Check: window centre alpha 0, panel alpha 255, loop seam ≈ frame step.

### 8.6 The kit page and downloads

- Hero with the intro sting playing (over a branded poster, so its transparent start/end isn't black) and buttons:
  full offline kit, OBS kit, FreeShow kit, camera frames, setup guide.
- **Overlays** grid with a CSS-only background switch (checkerboard / lyrics background / black, radio buttons +
  `:has()`; no script). **Backgrounds** (videos + stills with 1080p/4K). **FreeShow templates** previewed from the
  template JSON (positions, sizes, colours, sample text, container-query font sizes; generated CSS file, since inline
  styles are blocked). **Camera frames** grid with a Bold/Flat switch, sample camera behind, window positions, PNG /
  WebM / FreeShow downloads. **OBS kit** steps and scene table. **Logos** (all variants). **All files** table with
  sizes. **Setup guide** (numbered). **Link program** download and guide.
- Use `<video autoplay muted loop playsinline>` attributes (script-created videos must call `play()`).
- **Size limits:** Cloudflare Workers static assets allow **25 MiB per file** (GitHub Pages: 100 MB per file, keep
  zips < 95 MB). The build asserts every zip is under the limit. Ship separate zips: full kit (media + FreeShow +
  logos + READ ME), OBS kit, FreeShow kit, camera frames. Typical sizes: 23 / 10 / 10 / 16 MB.
- Alternative used by one organisation: the kit as its own GitHub Pages site from `/docs`, generated by the build;
  then set `kitUrl` and the Kit tab opens it in a new tab.

---

## 9. Security and privacy checklist

- Never commit secrets (keys, tokens, PINs, `.dev.vars`) or, in a public repository, email addresses.
- Screen keys 128-bit per output, rotatable; link token shown once, hash only, revocable.
- Escape all text (`textContent` everywhere). URLs http(s) only. QR codes generated locally. No stock media from the
  internet. Public-domain Bible text unless licensed. No children's photos by default; a child's name only with the
  consent tick. Location: town and country only.
- Everything served with the headers in §5.1; control and admin writes same-origin; display and link roles can't
  change state.

---

## 10. Testing (all must pass before merging to `main`)

Run with `node --test --test-concurrency=1 tests/*.test.mjs` (**one file at a time**: end-to-end files share one live
room and interfere if run in parallel). End-to-end tests run when `E2E_URL` points at `wrangler dev` with
`.dev.vars` `DEV_AUTH=local`, `DEV_EMAIL`, `OWNER_EMAILS=owner@example.org`.

- **Sign-in (unit):** valid RS256 token → lower-cased email; rejects wrong audience, wrong issuer, expired, not yet
  valid, no email, wrong key with the same kid, tampered payload, `alg: none`, garbage; fails closed without
  settings; key caching and one refresh on rotation; token from header or cookie; email clean-up.
- **Studio rules (unit):** unique numbers; slot replacement per screen; Send-to independence; emergency never pushed;
  badges stack to 3; clearing one screen; validation; child consent; paging (lyrics, balanced verses, clamped
  Next/Prev); local time across summer/winter, finish-by, timer phases, pause; old rooms repaired.
- **Frames (unit):** 17 presets in category 6 going to OBS; every window and panel inside the stage for both looks and
  margins 0/60/200, gaps 0/24/120 and every ratio/size/corner/layout; no overlaps; 16:9 (and 9:16) where promised;
  triple fills the width exactly; adjustable sizes; `placed()` maths and clamping; field cleaning; camera settings
  defaults and validation; `camPlan` off by default, defaults for old rooms, cued frames do nothing, quad placement
  equals the editor positions, re-assigned and "Nothing" sources, FreeShow-only frames ignored, hiding restores
  Camera 1; Scripture/Lyrics frame paging.
- **Link (unit):** FreeShow output parsing (verse pairs, multiple verses, reference string, markup, every "none" and
  "unknown" shape); OBS auth string against an independent calculation; read-twice and immediate-null rules; Follow
  rules (null always off, Follow off never shows, Follow on shows a live verse); settings validation; program
  version equals `VERSION`.
- **End-to-end (HTTP/WebSocket):** public pages and headers, kit downloads; owner is admin; strangers refused; admin
  adds operator, operator can sign in but not change the team; removal locks out at once; activity log; cross-site and
  malformed writes refused (403/400/415); permanent admins and yourself can't be removed; screens need the right key;
  screens can't write; cross-site and non-member desk connections refused; a Show reaches the OBS screen in < 500 ms;
  flicking FreeShow on reaches FreeShow.
- **Browser (Playwright):** a quad frame shown from the real desk: the editor lists 4 OBS positions equal to the
  geometry, and on the real OBS screen window centres have alpha 0 and the panel alpha 255 (read pixels on a blank
  page: the screen page's CSP blocks `data:` images). Screenshot every page at desktop and 390 px: no horizontal
  scroll, no console errors.
- **Link end-to-end:** fake FreeShow REST server + fake OBS WebSocket server (`ws` package, real password challenge)
  + the real link program (`LINK_BIN` to test the compiled binary or bundle): wrong token refused; status ok; Scripture
  follows FreeShow; a song takes it off; not-understood answers take it off and are reported; Follow off updates data
  only; Follow on shows the live verse; NDI enabled in every scene that has the source; with placement off OBS is
  untouched; with it on Camera 1–4 land exactly at the editor's positions with outer bounds, alignment 5 and crop, and
  Slides/Guest hidden; hiding the frame restores Camera 1 full screen and hides 2–4; after `SIGKILL` the watchdog takes
  Scripture off within 10 s. (A test that runs `pkill -f <name>` also kills any shell whose command line contains the
  name.)
- **Kit:** `verify_import.py`; OBS collection validation; alpha, coverage and loop checks (§8.1); frames geometry check;
  zips under the limit; every link on the kit page returns 200 (in a browser: file names may contain en dashes).

---

## 11. Deployment

- Cloudflare Workers Builds deploys `main`. **`main` equals what is live: work on a branch, run everything, then
  fast-forward `main`.** Confirm the production deploy from outside (e.g. a route or page that only the new version has)
  before reporting success; never claim a deploy without checking.
- Dashboard variables (kept by `keep_vars`): `ACCESS_TEAM`, `ACCESS_AUD`, optional `OWNER_EMAILS`. Without the first
  two, Control answers 503.
- The custom domain in `wrangler.jsonc` creates the DNS record on first deploy: **only with the owner's written
  approval**, and the domain must be in the same Cloudflare account.
- Link program releases: bump `apps/link/VERSION` and the `VERSION` constant together, merge, then tag `link-vX.Y.Z` or
  run the workflow by hand with that tag.
- Commit messages describe the owner-facing change and never contain secrets.

---

## 12. Guides to write (plain language, numbered steps, exact menu paths)

`KIT-README.txt` (offline zip), `kit/obs/OBS-README.txt`, `kit/frames/README.txt`, `docs/SETUP-SIGN-IN.md` (§4),
`docs/SETUP-SCREENS.md` (OBS browser source 1920×1080 at the top, untick "Shutdown source when not visible" and
"Refresh browser when scene becomes active", Paste (Reference) into other scenes; FreeShow website item or a
full-screen browser with F11; stage screen full screen; running the desk; camera frames by hand and automatic),
`docs/FREESHOW-LINK.md` (token, FreeShow API and OBS WebSocket settings, download table, unsigned-binary steps, first-run
questions, status message table, NDI, placement, releasing), and a role-tagged Broadcast guide (Everyone, Operator,
Worship & Scripture, Speaker timer, FreeShow link, Head of Media, Setup, When something goes wrong). Use the owner's
spelling (UK or US).

---

## 13. Lessons learned (avoid these)

1. Inline `style=""` attributes are blocked by `style-src 'self'`: generate CSS files; set styles through the CSSOM
   (`el.style.x = …` is allowed).
2. Cache: version-stamp CSS/JS, or returning visitors see an unstyled page after an update.
3. OBS transparency: no `color-scheme` on the real screen page; previews need `color-scheme: dark` inside dark pages.
4. Class-name clashes between the public stylesheet, the desk and on-air graphics break layouts silently.
5. Live preview borders drawn with `::before` outside the card cause a 2–3 px horizontal scroll on phones: pad the row
   or mask the ring.
6. Elements created after the first render (preview cards) must re-apply live state (on-air border, presence counts).
7. Round geometry edges, not sizes; use `border-box` in absolutely positioned panels.
8. `wrangler dev` rewrites the request host: return paths, not absolute URLs, from APIs.
9. Node's `fetch` refuses WebSocket upgrade headers in tests: use real `WebSocket` clients with `headers`.
10. `node --test` runs files in parallel: use `--test-concurrency=1` for tests sharing live state.
11. Python build scripts on Cloudflare: standard library only, Python ≤ 3.11 syntax (no nested same-quote f-strings).
12. Never write team emails into a public repo, including docs and test files; fingerprints only.
13. Access: path `control` only; policy Allow Everyone; real team domain in Google's redirect URI; untick the
    "Cloudflare" login method.
14. FreeShow ids containing "scripture" are hijacked by FreeShow; verify imports by replaying FreeShow's own code.
15. Headless screenshots may not capture large `<video>` layers; check `readyState`/`currentTime` instead.
16. Some environments can push branches but not tags: release via `workflow_dispatch` (the workflow creates the tag).

---

## 14. Repository rules for `CLAUDE.md`

Copy: §4's two-check rule and 503 behaviour; no emails in a public repo; same-origin + JSON + admin for writes; screens
read-only with rotatable 128-bit keys; all on-air rules in `core.js` (never bypassed); screens transparent for OBS;
`preview_urls: false`; never commit secrets; location town and country; public-domain Bible text; no children's
photos; home page without script and with the strict CSP; DNS changes need written approval; kit media rendered
locally and committed, every file/zip under the hosting limit; FreeShow ids never contain "scripture";
`verify_import.py` must pass; frame geometry only in `frames.js` (re-render after changes); automatic placement off
by default and never touching OBS when off; link token shown once and hashed, link may only send status and
Scripture, watchdog 10 s; testing and deployment rules from §10–11.

---

## 15. Phases and acceptance checks

| Phase | Build | Accept when |
|---|---|---|
| 0 | Intake (§0); attached images processed (§1): logo master, dark/light variants, palette, fonts; preview sheet | Owner signs off palette, logo variants and a 6-frame intro preview |
| 1 | Home page (§3) + Worker shell with headers; repo, Workers Builds, custom domain (with approval) | Home live on the domain; 390 px clean; `/control` answers 503 |
| 2 | Sign-in and team (§4) | Unit + e2e pass; owner completes `SETUP-SIGN-IN.md`; signs in with Google; adds and removes a test operator |
| 3 | Studio desk and screens (§5) | Unit, e2e and browser checks pass; Show reaches OBS < 500 ms; split editor and Send to OBS/FreeShow/Stage/All work; screen links connected in real OBS/FreeShow/stage |
| 4 | Kit media, FreeShow files, OBS collection, kit page (§8.1–8.4, 8.6) | Alpha/coverage/loop checks; `verify_import` passes; OBS collection validates; zips under limit; owner imports on the real machines |
| 5 | Camera frames (§6, §8.5) + move/resize | Frame tests and the quad browser test pass; kit frames rendered from the Studio; OBS frame scenes import |
| 6 | Link program (§7) + release | Link e2e passes with source and compiled binary; release published for every platform; owner sees all three status pills green |
| 7 | Guides (§12), rehearsal with the media team | A volunteer runs a practice service from the guides alone |

At every phase: show the owner screenshots, say exactly what was verified and what wasn't (for example "not tested in
a real copy of OBS"), and never claim a deploy succeeded without checking the live site.
