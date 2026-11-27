# Photizo Broadcast Studio: home page (broadcast.photizofiregm.org)

Deliverable D of the Broadcast Studio brief: the public front door, plus the Worker that serves it.
Styled after the "The Nations Are Taken" artwork: deep violet sky, HUD corners, wireframe globe.

- `brand.json`: every organisation detail (name, location, times, palette, kit URL). Edit here only.
- `site/`: page template and CSS (no JavaScript; strict CSP). Fonts bundled (Montserrat, Inter, JetBrains Mono, all SIL OFL).
- `tools/build.py`: fills the template and draws the globe and the 17 camera-frame diagrams into `dist/`.
- `worker/index.js`: Cloudflare Worker. `/` with the home CSP; `/healthz`; `/control`, `/api/admin/*`, `/ws` answer **503**
  until Phase 3 (never open).
- `brand/source/`: your original images (untouched). `brand/processed/`: logo cut-outs.

## Run it locally
```
npm run dev        # builds, then serves the real Worker code at http://localhost:8787
```

## Deploy (needs the owner's Cloudflare account)
1. Push this folder to a GitHub repository and connect it in Cloudflare › Workers & Pages › Create › Import a repository.
   Build command `npm run build`, deploy command `npx wrangler deploy`.
2. The custom domain `broadcast.photizofiregm.org` in `wrangler.jsonc` creates the DNS record on deploy:
   only with the owner's written approval. The zone photizofiregm.org must be on the same Cloudflare account.

## When the Broadcast Kit is published
Set `"kitUrl"` in `brand.json` to its GitHub Pages address and rebuild. The tab and card then open it in a new tab.
