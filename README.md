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

## Broadcast Kit
`/kit` serves the logo downloads from `brand/processed/` (listed in `DOWNLOADS` in `tools/build.py`). When the full kit
site is published, set `"kitUrl"` in `brand.json` and the tab opens it in a new tab instead.
