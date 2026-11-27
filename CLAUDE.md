# Photizo Broadcast Studio: repository rules

The full specification is `docs/BUILD-BRIEF.md`. Organisation details live only in `brand.json`.

## Never break
- `/control`, `/api/admin/*` and control WebSockets need a verified Cloudflare Access JWT **and** media-team membership.
  Missing `ACCESS_AUD` or team source: answer 503, never open.
- `preview_urls: false` stays in `wrangler.jsonc`. Never commit secrets (keys, tokens, PINs, `.dev.vars`).
- On-air location is town and country only (Scarborough, United Kingdom). No street address or postcode.
- Public-domain Bible text (KJV) only unless a licence is held. No children's photos by default.
- The home page (`/`) has no script and the strict home CSP; no inline `style=""` attributes; no CDNs.
- DNS changes need the owner's written approval.

## Testing (before merging to `main`)
- `python3 tools/build.py` must pass its assertions; check the page at desktop and 390 px with no horizontal scroll.
- Later phases add unit (bun test), type check, and Playwright e2e against `wrangler dev` (brief §6).

## Deployment
- Cloudflare Workers Builds deploys `main` (build `npm run build`, deploy `npx wrangler deploy`). `main` equals what is live.
  Work on a branch, then fast-forward `main`. Check the production build for the `main` commit before reporting a failure.
- Commit messages describe the owner-facing change.
