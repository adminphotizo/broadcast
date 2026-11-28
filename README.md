# Photizo Broadcast Studio: home page (broadcast.photizofiregm.org)

Deliverable D of the Broadcast Studio brief: the public front door, plus the Worker that serves it.
Styled after the "The Nations Are Taken" artwork: deep violet sky, HUD corners, wireframe globe.

- `brand.json`: every organisation detail (name, location, times, palette, kit URL). Edit here only.
- `site/`: page template and CSS (no JavaScript; strict CSP). Fonts bundled (Montserrat, Inter, JetBrains Mono, all SIL OFL).
- `tools/build.py`: fills the template and draws the globe and the 17 camera-frame diagrams into `dist/`.
- `worker/`: Cloudflare Worker. `/` and `/kit` are public (no script, strict CSP). `/control` needs Google sign-in through
  Cloudflare Access **and** a place on the media team list (`worker/team.js`, a SQLite Durable Object). Without
  `ACCESS_TEAM` and `ACCESS_AUD` it answers 503 (never open). Setup: **[docs/SETUP-SIGN-IN.md](docs/SETUP-SIGN-IN.md)**.
- `site/assets/studio/`: the live Studio. `core.js` (templates, validation, on-air rules; shared with the Worker),
  `render.js` (graphics), `desk.js` (Control desk: split editor, Send to OBS/FreeShow/Stage/All, rundown, timer),
  `display.js` (screen pages). `worker/room.js` is the live room (Durable Object + WebSockets).
  Connecting screens: **[docs/SETUP-SCREENS.md](docs/SETUP-SCREENS.md)**.
- `tests/`: sign-in checks and Studio rules (unit), and end-to-end checks against `wrangler dev`.
- `brand/source/`: your original images (untouched). `brand/processed/`: logo cut-outs.

## Run it locally
```
npm install
printf 'DEV_AUTH=local\nDEV_EMAIL=owner@example.org\nOWNER_EMAILS=owner@example.org\n' > .dev.vars
npm run dev                               # http://localhost:8787 (sign-in skipped; X-Dev-Email header picks the user)
E2E_URL=http://localhost:8787 npm test    # in a second terminal; plain `npm test` runs the unit tests only
```

## Deploy (needs the owner's Cloudflare account)
1. Push this folder to a GitHub repository and connect it in Cloudflare › Workers & Pages › Create › Import a repository.
   Build command `npm run build`, deploy command `npx wrangler deploy`.
2. The custom domain `broadcast.photizofiregm.org` in `wrangler.jsonc` creates the DNS record on deploy:
   only with the owner's written approval. The zone photizofiregm.org must be on the same Cloudflare account.

## Link program
- `apps/link/link.mjs` (+ pure helpers in `lib.mjs`): FreeShow REST (`get_output`, port 5506) → Studio over
  `/link/ws` (link token, Bearer); OBS WebSocket v5 (port 4455) for the NDI switch and automatic camera placement.
- Releases: `.github/workflows/link-release.yml` builds Windows/Mac/Linux binaries with `bun build --compile` and a
  Node `.mjs` on tags `link-v*`. Guide: [docs/FREESHOW-LINK.md](docs/FREESHOW-LINK.md).
- Tests: `tests/link.test.mjs` (unit) and `tests/link-e2e.test.mjs` (fake FreeShow + fake OBS against wrangler dev;
  `LINK_BIN=path` tests a compiled binary).

## Camera frames
- `site/assets/studio/frames.js` is the single source of window geometry (17 frames, 1920×1080 px), used by the
  screens, the editor's OBS position box, `camPlan()` (automatic placement, off by default) and the kit.
- `tools/render_frames.sh` renders every frame in both looks into `kit/frames/` (PNG + 4 s WebM, labels hidden) with
  the Studio's own renderer and writes `kit/frames/frames.json`. The build fails if the geometry has changed since,
  so re-run it after changing `frames.js`.

## Broadcast Kit media
- `kit/scenes/*.html`: deterministic animation scenes (`renderAt(t)`), CSS 3D logo, rays, sparks, ribbons, glints.
- `tools/build-media.sh` renders everything into `kit/media/` with `tools/render.mjs` (Playwright + ffmpeg, VP9 with
  alpha). Needs Chromium and ffmpeg, so it runs on a computer, not on Cloudflare; the rendered files are committed.
  Re-render one item: `tools/build-media.sh intro` (names: intro, transition, corner, lower, bg, bgdark, still-*, pngs).
- `tools/build_freeshow.py` (FreeShow 1.6.7 format) + `tools/verify_import.py` (replays FreeShow's import),
  `tools/build_obs.py` (OBS collections for Windows and Mac), `tools/build_kit_site.py` (zips and the /kit page).
  These run inside `npm run build`; every zip must stay under Cloudflare's 25 MiB file limit (the build checks).

## Broadcast Kit
`/kit` serves the logo downloads from `brand/processed/` (listed in `DOWNLOADS` in `tools/build.py`). When the full kit
site is published, set `"kitUrl"` in `brand.json` and the tab opens it in a new tab instead.
