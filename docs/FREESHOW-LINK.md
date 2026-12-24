# The link program (FreeShow and OBS computer)

The link program runs on the computer that has FreeShow and OBS. It:

- sends the Bible verse shown in FreeShow to the Broadcast Studio, so it can go on the stream as a lower third
  (**Follow FreeShow** shows and hides it automatically);
- turns the NDI source on or off in every OBS scene from Control (the **NDI switch**);
- places the cameras in OBS when a camera frame is shown, if **automatic camera placement** is switched on.

It is fail safe: if FreeShow can't be reached or its answer isn't understood, nothing goes on air; if the link
program stops, the Studio takes the Scripture off within 10 seconds.

## 1. Get ready (once)

1. **Make a link token.** In Control › **FreeShow link** › **Make a link token** (admins only). Copy it. It is shown
   once; if you lose it, make a new one (the old one stops working).
2. **FreeShow:** Settings › Connection, turn on the **API** (REST, port **5506**). Set a password if you like.
3. **OBS:** Tools › **WebSocket Server Settings**: tick **Enable WebSocket server** (port **4455**), set a password,
   click **Show Connect Info** to see it. Apply.

## 2. Download and run

Download the file for your computer from the
[latest release](https://github.com/adminphotizo/broadcast/releases/latest):

| Computer | File |
|---|---|
| Windows | `photizo-link-windows-x64.exe` |
| Mac (Apple silicon, M1 and later) | `photizo-link-darwin-arm64` |
| Mac (Intel) | `photizo-link-darwin-x64` |
| Linux | `photizo-link-linux-x64` |
| Any computer with Node.js 22+ | `photizo-link.mjs` (run `node photizo-link.mjs`) |

The programs are not code-signed yet:

- **Windows:** double-click the `.exe`. If **Windows protected your PC** appears, click **More info › Run anyway**.
- **Mac:** move the file to your Applications or Documents folder. Right-click it › **Open** › **Open** (only the first
  time). If it won't open, in Terminal run `chmod +x ~/Downloads/photizo-link-darwin-arm64` and try again.

The first time, it asks for:

| Question | Answer |
|---|---|
| Studio address | `https://broadcast.photizofiregm.org` (press Enter) |
| Link token | the token from step 1.1 |
| FreeShow API address | `http://localhost:5506` (press Enter) |
| FreeShow API password | FreeShow's API password, or Enter if none |
| OBS WebSocket address | `ws://localhost:4455` (press Enter), or `off` if you don't use OBS on this computer |
| OBS WebSocket password | the password from OBS |

The settings are saved so only your user account can read them:
Windows `%APPDATA%\PhotizoLink\config.json`, Mac/Linux `~/.photizo-link.json`.
To change them later, run the program with `--setup` (Windows: make a shortcut and add ` --setup` after the path).

Leave the window open during the service. It shows what it is doing, for example `Scripture: John 3:16`.

## 3. Check it in Control

Control › **FreeShow link** shows **Link connected**, **FreeShow connected** and **OBS connected**. Show a verse in
FreeShow's Bible drawer: it appears in the panel, and with **Follow FreeShow** on it goes on the stream.

| Message | What to do |
|---|---|
| Link program not connected | Is the link window open? Is the token right? (Run with `--setup`.) |
| FreeShow not reachable | Is FreeShow open with the API turned on (port 5506)? |
| FreeShow password wrong | Run with `--setup` and type FreeShow's API password again |
| FreeShow answer not understood | Scripture is kept off air (fail safe). Tell the Head of Media your FreeShow version |
| OBS not reachable / password wrong | Check OBS › Tools › WebSocket Server Settings, run with `--setup` |
| OBS source missing | A camera or NDI source name in Control doesn't match OBS. Fix the names in Control |

## NDI switch

In Control › FreeShow link, type the name of FreeShow's NDI source exactly as it appears in OBS (for example
`FreeShow NDI`), then press **NDI on** or **NDI off**. The link turns that source on or off in every OBS scene.

## OBS transition

With version 1.1.0 or later, **OBS transition** under the OBS screen in Control lists the scene transitions from OBS. Pick one
and OBS uses it for the next scene change. A pick is used once: a change made in OBS afterwards stays, even after a restart.

## Updating the link program

Close the link window, download the new version from **Control › FreeShow link › Download**, and start it. Your settings are
kept. While it is closed, FreeShow Scripture comes off the stream, so don't update during a service. An older version keeps working.

## Automatic camera placement

In Control › **Camera placement**, tick **Place cameras in OBS automatically** and make sure the camera names match
your OBS sources (Camera 1–4, Slides, Guest). When a camera frame is shown on OBS, the link moves each camera into its
window in the current scene; when the frame is hidden, Camera 1 goes back to full screen and the others are hidden.
When this is off, the link never moves anything in OBS.

## For the Head of Media: releasing a new version

Change `apps/link/`, bump `apps/link/VERSION` and the `VERSION` line in `apps/link/link.mjs`, merge to `main`, then
push a tag `link-vX.Y.Z` (or run the **Link program release** workflow by hand with that tag). GitHub Actions runs the
tests, builds every platform and publishes the release.
