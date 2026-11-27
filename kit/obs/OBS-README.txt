PHOTIZO FIRE GLOBAL MINISTRIES · OBS KIT
========================================

What this is
  A ready-made OBS scene collection: Starting Soon (with a countdown), Intro, Live, Sermon, Sermon Title,
  Announcements, Be Right Back and Ending, plus a branded stinger transition.

1. Put the folder in the right place
   Windows: copy the whole PFGM folder so it is   C:\PFGM
   Mac:     copy the whole PFGM folder so it is   /Users/Shared/PFGM
   (In Finder: Go › Go to Folder… › /Users/Shared)

2. Set OBS to 1920 × 1080
   Settings › Video › Base (Canvas) Resolution 1920x1080 and Output (Scaled) Resolution 1920x1080.

3. Import the scenes
   Scene Collection › Import › click the … button › choose
     Windows: C:\PFGM\PFGM-Scenes-Windows.json
     Mac:     /Users/Shared/PFGM/PFGM-Scenes-Mac.json
   Tick it, click Import, then Scene Collection › PFGM Broadcast.

   If you put the folder somewhere else, OBS shows "Missing Files". Click Search Directory, choose your
   PFGM folder, then Apply.

4. Choose your cameras
   In the Sources list, double-click Camera 1 and pick your camera. Do the same for Camera 2–4, Slides and Guest
   if you use them. Keep these names: the Broadcast Studio uses them to place cameras automatically.

5. Service times for the countdown
   Open countdown.html in Notepad (Windows) or TextEdit (Mac). At the top, edit SERVICE_TIMES.
   day: 0 = Sunday, 1 = Monday … 6 = Saturday. time: 24-hour clock, e.g. "11:00". Save.
   One-off time: in OBS, double-click PFGM Countdown and add ?t=18:30 to the end of the file address.

6. Live graphics from the Broadcast Studio
   In Control › Screen links, press Copy link next to OBS. In OBS, double-click "PFGM Studio Graphics"
   (in the Live scene), untick Local file, paste the link into URL, click OK. It is see-through until you show
   something from Control.

7. The stinger
   The transition "PFGM Stinger" is already selected. It cuts at 1.2 seconds, when the screen is fully covered.

8. FreeShow lyrics in OBS
   Either send FreeShow's output with NDI (install the DistroAV plugin in OBS and turn on NDI in FreeShow's output
   settings), or add a Window Capture of FreeShow's output window.

Scenes
  Starting Soon   motion background, 3D corner logo, countdown
  Intro           welcome background and the 7-second intro sting
  Live            Camera 1, corner logo, lower third (hidden: click the eye to show), Studio graphics
  Sermon          Camera 1 with the lower third showing
  Sermon Title    sermon background with an editable title
  Announcements   announcement background with editable text
  Be Right Back   dark motion background with a message
  Ending          motion background with a thank-you message
  [Overlay] Corner Logo and [Overlay] Lower Third are used inside the other scenes: edit them once and every
  scene updates. Double-click "Lower Third Name" / "Lower Third Title" to change the words.
