# Photizo Broadcast Studio: repository rules

The full specification is `docs/BUILD-BRIEF.md`. Organisation details live only in `brand.json`.

## Never break
- `/control`, `/control/api/*`, `/api/admin/*` and control WebSockets need a verified Cloudflare Access JWT **and**
  media-team membership (`worker/team.js`). Missing `ACCESS_TEAM`/`ACCESS_AUD`: answer 503, never open.
- This repository is **public**: never write team email addresses into it. Built-in admins are stored as SHA-256
  fingerprints in `worker/team.js`; extra permanent admins go in the dashboard variable `OWNER_EMAILS`.
- Team writes need same-origin `Origin`, JSON, and the admin role. Permanent admins and yourself can't be removed.
- `preview_urls: false` stays in `wrangler.jsonc`. Never commit secrets (keys, tokens, PINs, `.dev.vars`).
- On-air location is town and country only (Scarborough, United Kingdom). No street address or postcode.
- Public-domain Bible text (KJV) only unless a licence is held. No children's photos by default.
- The home page (`/`) has no script and the strict home CSP; no inline `style=""` attributes; no CDNs.
- DNS changes need the owner's written approval.

## Testing (before merging to `main`)
- `python3 tools/build.py` must pass its assertions; check pages at desktop and 390 px with no horizontal scroll.
- `npm test` (unit) and, with `npm run dev` running, `E2E_URL=http://localhost:8787 npm test` (end-to-end).
- Later phases add unit (bun test), type check, and Playwright e2e against `wrangler dev` (brief §6).

## Deployment
- Cloudflare Workers Builds deploys `main` (build `npm run build`, deploy `npx wrangler deploy`). `main` equals what is live.
  Work on a branch, then fast-forward `main`. Check the production build for the `main` commit before reporting a failure.
- Commit messages describe the owner-facing change.
