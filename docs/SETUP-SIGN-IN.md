# Switching on Google sign-in for Control

Control (`broadcast.photizofiregm.org/control`) only opens after two checks:

1. **Cloudflare Access** asks the person to sign in with Google.
2. **The Broadcast Studio** checks their address is on the media team list.

The list already contains three permanent admins (the church's main addresses, stored only as fingerprints because
this repository is public). Admins add everyone else on the Control page under **Media team › Who can sign in**. Nothing
needs changing in Cloudflare or Google when someone joins or leaves the team.

You do the steps below once. It takes about 15 minutes. You need to be signed in to the Google account that will own
the sign-in app (for example the church's main admin address) and to the Cloudflare account that runs the site.

Until steps A to C are finished, Control shows **"Control is locked"**. That is deliberate: it never opens without sign-in.

---

## A. Pick your Cloudflare team name

1. Go to **one.dash.cloudflare.com** (Cloudflare Zero Trust) and choose the account that runs the site.
2. If this is your first time, it asks for a **team name**. Type `photizo` (or any name that is free) and choose the
   **Free** plan.
3. Your **team domain** is now `photizo.cloudflareaccess.com` (with your team name in front). Write it down: it is
   used in B and C.
   If you already had one, it is under **Settings › Custom pages** (or **Settings › General**) as "Team domain".

## B. Create the Google sign-in app

1. Go to **console.cloud.google.com** and create a project called `Photizo Broadcast` (top bar › project picker ›
   **New project**).
2. Open **APIs & Services › OAuth consent screen** (on newer screens: **Google Auth Platform › Branding**).
   - User type: **External**. App name: `Photizo Broadcast Studio`. Support email: your address. Save.
   - Under **Audience**, click **Publish app** so any Google account can sign in. Google shows no warning for this
     because the app only asks for name and email.
3. Open **APIs & Services › Credentials › Create credentials › OAuth client ID**.
   - Application type: **Web application**. Name: `Cloudflare Access`.
   - **Authorised JavaScript origins**: `https://photizo.cloudflareaccess.com`
   - **Authorised redirect URIs**: `https://photizo.cloudflareaccess.com/cdn-cgi/access/callback`
     (use your own team domain from A.3 in both).
   - Click **Create**. Copy the **Client ID** and **Client secret**. Paste them only into Cloudflare in the next step,
     never into chat or email.

## C. Connect Google to Cloudflare and protect Control

1. In Cloudflare Zero Trust, open **Settings › Authentication › Login methods › Add new › Google**.
   Paste the Client ID and Client secret, **Save**, then click **Test**. You should see your Google name and email.
2. Optional but recommended: also add **One-time PIN** as a login method. It emails a code, so a team member can still
   get in if their address is not a Google account.
3. Open **Access › Applications** (on newer screens: **Access controls › Applications**) › **Add an application** ›
   **Self-hosted**.
   - Application name: `Photizo Broadcast Control`. Session duration: `24 hours`.
   - Public hostname: subdomain `broadcast`, domain `photizofiregm.org`, path `control`.
   - Login methods: tick **Google** (and **One-time PIN** if you added it).
   - Add a policy: name `Signed-in people`, action **Allow**, include **Everyone**.
     This is safe: the Broadcast Studio itself checks the media team list, and anyone not on it sees
     "Not on the media team yet".
   - Save the application.
4. Open the application again and copy its **Application Audience (AUD) Tag** (on the Overview or Basic information tab).
5. Open the main Cloudflare dashboard › **Workers & Pages › photizo-broadcast › Settings › Variables and Secrets** ›
   **Add**:
   - `ACCESS_TEAM` (Text) = your team domain, for example `photizo.cloudflareaccess.com` (no `https://`)
   - `ACCESS_AUD` (Text) = the AUD tag from step 4
   Click **Deploy** (or **Save and deploy**). These stay in place on every future deploy.

## D. Check it works

1. Open `https://broadcast.photizofiregm.org/control` in a private window.
2. Google sign-in appears. Sign in as one of the three permanent admins.
3. The Control page opens and shows **Signed in as … Admin**, with the media team list.
4. Add a test address as **Operator**, sign in with it in another private window, then remove it. That person loses
   access straight away.

### If something goes wrong

| What you see | What it means |
|---|---|
| "Control is locked" | `ACCESS_TEAM` or `ACCESS_AUD` is missing in step C.5, or the Worker has not redeployed yet |
| "Please sign in again (token is for another application)" | `ACCESS_AUD` doesn't match the application's AUD tag |
| "Please sign in again (token from another team)" | `ACCESS_TEAM` doesn't match your team domain |
| Control opens with no Google screen | The Access application path isn't `control` on `broadcast.photizofiregm.org` |
| Google says "redirect_uri_mismatch" | The redirect URI in B.3 doesn't match your team domain exactly |
| "Not on the media team yet" | Sign-in worked; an admin needs to add that address on the Control page |

To sign out, use **Sign out** on the Control page.
