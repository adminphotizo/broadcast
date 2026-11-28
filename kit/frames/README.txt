PHOTIZO FIRE GLOBAL MINISTRIES · CAMERA FRAMES
==============================================

17 camera frames in two looks: Bold (3D gradient panel, gold bevelled outline, brand ribbon) and Flat (solid panel,
thin outline). Each frame is an opaque branded panel with see-through windows: your cameras go BEHIND it.

  PFGM-Frame-<name>-Bold.png / -Flat.png    still, see-through windows
  PFGM-Frame-<name>-Bold.webm / -Flat.webm  4 s seamless loop with the moving highlight (see-through)
  freeshow/*.fsoverlay                      FreeShow overlays (File › Import › More options › Overlay)
  frames.json                               every window's position: x, y, width, height in 1920×1080 pixels

Labels and panel text are NOT baked in: they are separate, editable text in OBS and FreeShow.

OBS by hand
  1. Put the frame (PNG or WebM as a Media Source) at the TOP of the scene, full screen.
  2. Put each camera underneath. Right-click the camera › Transform › Edit Transform:
       Positional alignment: Top Left · Position: x, y from frames.json (or Control's OBS position box)
       Bounding box type: Scale to outer bounds · Bounding box size: width, height · tick Crop to bounding box
  The OBS kit already contains a ready scene for every frame: "PFGM Frame • <name>".

Automatic placement
  The Broadcast Studio can place the cameras for you (Control › Camera placement) when the link program is
  running on the OBS computer (see docs/FREESHOW-LINK.md).
