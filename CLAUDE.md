# Photizo Broadcast Studio: repository rules

The full specification is `docs/BUILD-BRIEF.md`. Organisation details live only in `brand.json`.

## Never break
- `/control`, `/control/api/*`, `/api/admin/*` and control WebSockets need a verified Cloudflare Access JWT **and**
  media-team membership (`worker/team.js`). Missing `ACCESS_TEAM`/`ACCESS_AUD`: answer 503, never open.
- This repository is **public**: never write team email addresses into it. Built-in admins are stored as SHA-256
  fingerprints in `worker/team.js`; extra permanent admins go in the dashboard variable `OWNER_EMAILS`.
- Team writes need same-origin `Origin`, JSON, and the admin role. Permanent admins and yourself can't be removed.
- Screens (`/o/:output?k=`) are read-only: any write from a screen gets an error. Screen keys are 128-bit, rotatable.
  The control WebSocket (`/control/ws`) needs sign-in, team membership and a same-origin `Origin`.
- All on-air rules live in `site/assets/studio/core.js` (`applyOp`); the room and the desk both use it. Never
  bypass it. Screen pages must stay transparent for OBS (no colour scheme on the real screen page).
- Screens and the link program get trimmed snapshots (`stateForScreen`, `stateForLink` in `core.js`): only graphics on
  air, never who edited them. A new state field a screen or the link needs must be added there **and** in `normaliseState`.
- Desk edits are drafts (`drafts.js`) until Save or Show. Nothing else, including Prev/Next, may send unsaved edits.
- A graphic's position goes on the `.place` wrapper (`render.js`), never on `.g`, and `pos`/`parts`/`layer` stay out of
  `itemKey`: moving must not redraw. The wrapper scales about 960,540, the same as `placed()` in `frames.js`, or cameras
  and frame windows drift apart. Frames have no movable parts, no safe margin and no live drag, for the same reason.
- `drag` messages are shown, never saved; letting go sends one `place`. An emergency scroll is always in front (`layerOf`).
- Only FreeShow may have a solid background. OBS must stay see-through.
- Room storage key `state_backup_2026` is the rundown from before the 2026 update. Never overwrite or delete it.
- Room storage key `state_backup_before_media` is the same kind of copy, from before stings, kit videos and YouTube. An older
  version of the site deletes rundown items whose template it doesn't know: before going back to one, an admin restores
  that copy (Control › Saved copies) or deletes those items. Restoring goes through `applyOp`, with a copy only the room can supply.
- Previews (`?preview`) are real screen pages: video there is always muted. YouTube plays only through
  `youtube-nocookie.com`, only from the id in `youtube.js`, on screens only (`DISPLAY_CSP`), and only its player gets a referrer.
- `itemKey` decides what restarts a video. Stings (`secs` in `core.js`) are taken off by the room when they end, and a screen never
  starts one late, so a page that reloads can't replay it.
- `preview_urls: false` stays in `wrangler.jsonc`. Never commit secrets (keys, tokens, PINs, `.dev.vars`).
- On-air location is town and country only (Scarborough, United Kingdom). No street address or postcode.
- Public-domain Bible text (KJV) only unless a licence is held. No children's photos by default.
- The home page (`/`) has no script and the strict home CSP; no inline `style=""` attributes; no CDNs.
- DNS changes need the owner's written approval.

- Kit media in `kit/media/` is rendered locally (`tools/build-media.sh`) and committed. Every file and zip stays under
  25 MiB (Cloudflare static asset limit). FreeShow template ids never contain "scripture". `verify_import.py` must pass.

- Camera frame geometry lives only in `site/assets/studio/frames.js`. After changing it, run `tools/render_frames.sh`
  and commit `kit/frames/` (the build checks they match). Frames never carry camera video; OBS does.
  Automatic camera placement (`state.link.camAuto`) is off by default and must never touch OBS when off.

- The OBS transition picker (`link.obsTransition`, `link.obsTransitionAt`): the room sets the time, and the link program uses each pick
  once (`TransitionPicks` in `apps/link/lib.mjs`). Never re-apply a pick on reconnect: it would undo a change made in OBS itself.
- Search (`palette.js`) and the guide (`guide.js`) open as dialogs. Desk keys must do nothing while a dialog is open. Search may open
  and add items, never show them, and clearing a screen from it asks first. When a feature changes, change `guide.js` too.
- Link program: the link token is shown once, only its SHA-256 is stored; `/link/ws` needs `Authorization: Bearer`.
  The link may only send status and Scripture; anything not understood sends null (off air). The room's watchdog
  takes FreeShow Scripture off within 10 s of the link going quiet. Bump `apps/link/VERSION` and `VERSION` in
  `link.mjs` together, then tag `link-vX.Y.Z` to release.

## Testing (before merging to `main`)
- `python3 tools/build.py` must pass its assertions; check pages at desktop and 390 px with no horizontal scroll.
- `npm test` (unit) and, with `npm run dev` running, `E2E_URL=http://localhost:8787 npm test` (end-to-end).
- Later phases add unit (bun test), type check, and Playwright e2e against `wrangler dev` (brief §6).

## Deployment
- Cloudflare Workers Builds deploys `main` (build `npm run build`, deploy `npx wrangler deploy`). `main` equals what is live.
  Work on a branch, then fast-forward `main`. Check the production build for the `main` commit before reporting a failure.
- Commit messages describe the owner-facing change.
