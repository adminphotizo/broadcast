# Connecting OBS, FreeShow and the stage screen

Each screen has its own private link. Get them from **Control › Screen links › Copy link**.
Keep the links private: anyone with a link can *see* that screen (they can never change anything).
If a link leaks, an admin presses **New link**. The old link stops at once, so paste the new one in.

## OBS (the livestream)

1. In OBS, select the scene you stream from (for example **Live**), then under **Sources** click **+** › **Browser**.
2. Name it `Photizo Graphics` and click **OK**.
3. Paste the **OBS** link into **URL**. Set **Width** `1920` and **Height** `1080`.
4. **Untick** "Shutdown source when not visible" and "Refresh browser when scene becomes active".
5. Click **OK**. In the Sources list, drag `Photizo Graphics` to the **top**, so graphics sit above the cameras.
6. To use it in other scenes: right-click it › **Copy**, go to the other scene › right-click in Sources › **Paste (Reference)**.

The page is see-through: you only see graphics when something is shown on OBS.

## FreeShow (the projector)

1. In FreeShow, add a web page to the output: use a **Website** item (or a web overlay) and paste the **FreeShow** link.
2. Make it fill the whole slide (1920 × 1080).
3. Full-screen graphics (Scripture, announcements, countdowns) bring their own branded background.
   Lower thirds sit over whatever FreeShow is showing.

FreeShow's menus differ between versions. If you can't find a web item, open the link in a browser window on the
projector computer and press **F11** for full screen instead.

## Stage screen (for the preacher)

1. On the computer or TV browser that drives the stage screen, open the **Stage** link.
2. Press **F11** (Windows) or **Ctrl+Cmd+F** (Mac) for full screen.
3. The speaker timer appears by itself whenever it is set in **Control › Speaker timer**.
   It turns gold at 5 minutes, orange at 2 and 1, shows a grace period, then red for overtime.

## Running the desk

- **Search**: press **Ctrl K** (**⌘ K** on a Mac) or **Search**. It finds rundown items, actions and templates. Opening
  something never puts it on air, and anything that clears a screen asks first.
- **Guide**: press **Guide** or **?** for the guide inside Control.
- **Templates** (left): click one to add it to the rundown and open it in the editor.
- **Send to**: tap **OBS**, **FreeShow**, **Stage** or **All**. One tap moves a graphic between screens, even while it's on air.
- **Split editor**: two editors side by side, so OBS can show one graphic while FreeShow shows another.
  Click a side to make it active (gold outline); templates and rundown items open there.
- **Show / Hide / Prev / Next**. Keys: **Space** show, **Esc** hide, **← →** pages, **1–9** open a rundown item.
- **Editing**: your edits stay in the editor until you press **Save** or **Show**, so half-typed words never reach the
  stream. The rundown marks items with unsaved changes. **Undo edits** goes back to the saved words. Tick
  **Live typing** if you want the screens to change as you type (remembered on that device). **Send to** always acts at once.
- **Reorder the rundown**: drag the ⠿ handle, or select it and press **↑** or **↓**. **Esc** cancels a drag.
- **Take one graphic off one screen**: press **✕** next to it under that screen's preview. It stays on the other screens.
- **Shown before** (next to Rundown): graphics that were on air while Control was open on that device. **Use again** opens
  one in the editor; **Show now** puts it straight back on its screens. Children's names and FreeShow Scripture are not kept.
- **Move and resize** (under the editor's preview): pick the screen, then drag the preview. It moves on that screen only
  and saves when you let go; **Esc** puts it back. Arrow keys move it 10 pixels, **Shift** and an arrow 50.
  Under **Move**, pick a part (name, title, time…) to move or resize it on its own. **Use on every screen** copies the
  position to the other two. Camera frames move in one piece, and jump on OBS when you let go. If **Automatic placement**
  is off, enter the new numbers from the **OBS position** box in OBS, or the cameras won't match the frame.
- **In front on …** (same panel, when a screen shows two or more graphics): **↑** and **↓** change which is in front.
  **Usual order** undoes that. An emergency scroll is always in front.
- **Settings** (under each screen): **Switched on** (off shows nothing there, whatever you press), **Solid background**
  (FreeShow only), **Safe margin** (draws graphics in from the edges; not camera frames or full-screen graphics) and
  **Reduced motion** (no entrances or flashing; scrolls still move).
- **Church CCLI licence number** (in any Copyright Bar): saved once, used on every bar whose own box is empty.
- **Clear OBS / FreeShow / Stage** under each preview, or **Clear all screens** at the top.
- A screen keeps its last picture if the internet drops, and reconnects by itself.

## OBS transition

**OBS transition**, under the OBS screen, picks what OBS plays when it changes scene. The menu shows what OBS is using now. If
someone changes it in OBS itself, Control follows and never changes it back. It needs the link program **1.1.0 or later** on
the OBS computer ([docs/FREESHOW-LINK.md](FREESHOW-LINK.md)); with an older one the menu is grey. A scene with its own transition override keeps that one.

## Stings, moving logos and backgrounds

These are the Broadcast Kit's videos, played from Control. They have no sound.

- **Intro Sting** (#1001) and **Transition Sting** (#1002) play once over everything and come off by themselves.
  Press **Show** to play one again. Only an emergency scroll stays in front of them.
- **Corner Logo – 3D** (#704), **Corner Logo – Still** (#705) and **3D Lower Third** (#402) loop until you hide them.
- **Motion Background** (#1301, dark #1302) fills the whole screen behind the other graphics. On OBS it covers the cameras.
  On FreeShow it covers FreeShow's own slides, so use it only when the words come from Control.
- The editor shows a still picture. The live previews at the top of Control show the video.
- **Reduced motion** holds the looping videos still. Stings and YouTube still play.

## YouTube video

1. Add **YouTube Video – Full Screen** (#1901) or **Picture in Picture** (#1902) and paste the link.
2. Check it in the live preview, then press **Show**. The owner must allow the video to play on other sites. If not, YouTube
   shows an error on the screen, so test every video before the service.
3. It is **muted** unless you tick **Sound on**. Other people's music can bring a copyright claim on the stream.
   Previews in Control are always muted. With sound on, a normal web browser may refuse to start the video by itself; OBS should not.
4. **Hide it before it ends**, or tick **Repeat**. YouTube shows its own end screen otherwise.
5. Moving it, or changing its corner, size or border, doesn't restart it. Pressing **Show again**, changing the link, start time,
   sound or repeat, or refreshing the screen does. OBS and FreeShow each play their own copy, a moment apart.

## Saved copies (admins)

**Control › Saved copies** can put back an earlier rundown. Clear all screens first. Nothing goes on air, and the rundown you
replace is kept as **Before the last restore**. Screen, camera and timer settings stay as they are.

## Camera frames

Frames (Templates › Camera frames) are branded panels with see-through windows. They go to **OBS**; your cameras sit
behind them in OBS.

1. Add a frame, choose **Bold** or **Flat**, and set the margin, gap and labels. Pick which camera goes in each window.
2. The **OBS position** box under the preview lists X, Y, W and H for every window. In OBS, right-click a camera ›
   **Transform › Edit Transform**: Positional alignment **Top Left**, the X/Y position, Bounding box type
   **Scale to outer bounds**, the W/H as bounding box size, tick **Crop to bounding box**.
3. Easier: import the OBS kit; it has a ready scene for every frame (**PFGM Frame • …**) with the cameras placed.
4. **Automatic placement** (Control › Camera placement) moves the cameras for you when the link program is
   running on the OBS computer ([docs/FREESHOW-LINK.md](FREESHOW-LINK.md)). It is off until you switch it on.
