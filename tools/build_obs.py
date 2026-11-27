#!/usr/bin/env python3
"""Builds the OBS scene collections (Windows + Mac) and the OBS kit folder into dist-kit/obs/.

Notes from OBS's importer and save code:
- One JSON per platform; they differ only in absolute media paths (C:/PFGM and /Users/Shared/PFGM). Relative ./ paths
  are joined without a separator on import, which only works on Windows, so we don't use them.
- Windows source ids are written; OBS converts text_gdiplus → text_ft2_source and dshow_input → av_capture_input on Mac.
  Text carries both `color` (GDI+) and `color1`/`color2` (FreeType). Colours are ABGR integers.
- Deterministic UUIDs (uuid5) so re-imports replace rather than duplicate.
"""
import json, shutil, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
B = json.loads((ROOT / "brand.json").read_text())
S = B["short"]
MEDIA = ROOT / "kit/media"
FRAMES_DIR = ROOT / "kit/frames"
OUT = ROOT / "dist-kit/obs"
NS = uuid.UUID("6f1c5c1e-4a1b-4d8e-9b55-0c0ffee0b0b5")
PLATFORMS = {"Windows": f"C:/{S}", "Mac": f"/Users/Shared/{S}"}
# Names must match the Studio's default camera names (automatic camera placement, brief §3.8).
CAMERAS = ["Camera 1", "Camera 2", "Camera 3", "Camera 4", "Slides", "Guest"]

def uid(name): return str(uuid.uuid5(NS, name))
def abgr(hex_rgb, a=255):
    h = hex_rgb.lstrip("#"); r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return (a << 24) | (b << 16) | (g << 8) | r

class Collection:
    def __init__(self, base):
        self.base = base
        self.sources = []
        self.files = set()

    def path(self, rel):
        self.files.add(rel)
        return f"{self.base}/{rel}"

    def source(self, name, sid, settings, **extra):
        src = {"name": name, "uuid": uid(name), "id": sid, "versioned_id": sid, "settings": settings, "enabled": True,
               "flags": 0, "volume": 1.0, "balance": 0.5, "mixers": 255 if sid in ("ffmpeg_source", "dshow_input", "browser_source") else 0,
               "muted": sid != "dshow_input", "sync": 0, "monitoring_type": 0, "private_settings": {}, "hotkeys": {}, "filters": []}
        src.update(extra)
        self.sources.append(src)
        return name

    def media(self, name, file, loop=True, restart=True):
        return self.source(name, "ffmpeg_source", {"local_file": self.path(f"media/{file}"), "is_local_file": True, "looping": loop,
                                                   "restart_on_activate": restart, "close_when_inactive": False, "hw_decode": False, "clear_on_media_end": not loop})
    def frame_media(self, name, file):
        return self.source(name, "ffmpeg_source", {"local_file": self.path(f"frames/{file}"), "is_local_file": True, "looping": True,
                                                   "restart_on_activate": False, "close_when_inactive": False, "hw_decode": False})
    def image(self, name, file):
        return self.source(name, "image_source", {"file": self.path(f"media/{file}"), "unload": False})
    def text(self, name, text, size=72, color="#FFFFFF", face="Arial", bold=True):
        c = abgr(color)
        return self.source(name, "text_gdiplus", {"text": text, "font": {"face": face, "size": size, "style": "Bold" if bold else "Regular", "flags": 1 if bold else 0},
                                                  "color": c, "color1": c, "color2": c, "outline": False, "drop_shadow": True, "align": "center"},
                           versioned_id="text_gdiplus_v3")
    def browser(self, name, url="", local=None, width=1920, height=1080):
        st = {"width": width, "height": height, "fps": 30, "shutdown": False, "restart_when_active": False, "reroute_audio": False,
              "css": "body { background-color: rgba(0, 0, 0, 0); margin: 0px auto; overflow: hidden; }"}
        if local: st.update({"is_local_file": True, "local_file": self.path(local)})
        else: st.update({"is_local_file": False, "url": url})
        return self.source(name, "browser_source", st)

    def scene(self, name, items):
        out = []
        for i, it in enumerate(items, 1):
            src = it["src"]
            item = {"name": src, "source_uuid": uid(src), "visible": it.get("visible", True), "locked": False, "rot": 0.0,
                    "pos": {"x": it.get("x", 0.0), "y": it.get("y", 0.0)}, "scale": {"x": it.get("s", 1.0), "y": it.get("s", 1.0)},
                    "align": 5, "bounds_type": it.get("bounds_type", 0), "bounds_align": 0, "bounds_crop": it.get("bounds_crop", False),
                    "bounds": {"x": it.get("bw", 0.0), "y": it.get("bh", 0.0)}, "crop_left": 0, "crop_top": 0, "crop_right": 0, "crop_bottom": 0,
                    "id": i, "group_item_backup": False, "scale_filter": "disable", "blend_method": "default", "blend_type": "normal",
                    "show_transition": {"duration": 0}, "hide_transition": {"duration": 0}, "private_settings": {}}
            out.append(item)
        self.source(name, "scene", {"id_counter": len(items), "custom_size": False, "items": out}, mixers=0, muted=False)
        return name

def full(src, **k):  # fill the 1920×1080 canvas
    return {"src": src, "bounds_type": 2, "bw": 1920.0, "bh": 1080.0, **k}

def build(platform, base):
    c = Collection(base)
    # sources
    for cam in CAMERAS:
        c.source(cam, "dshow_input", {}, versioned_id="dshow_input")  # empty settings: pick the device in OBS
    c.media(f"{S} Motion Background", f"{S}-Motion-Background.webm")
    c.media(f"{S} Motion Background (Dark)", f"{S}-Motion-Background-Dark.webm")
    c.media(f"{S} Corner Logo 3D", f"{S}-Corner-Logo-3D.webm")
    c.media(f"{S} Lower Third 3D", f"{S}-Lower-Third-3D.webm")
    c.media(f"{S} Intro Sting", f"{S}-Intro-Sting.webm", loop=False)
    for k in ("Welcome", "Sermon", "Announcement"):
        c.image(f"{S} {k} Background", f"{S}-{k}-1080p.jpg")
    c.browser(f"{S} Countdown", local="countdown.html")
    c.browser(f"{S} Studio Graphics", url="about:blank")  # paste the OBS link from Control › Screen links
    c.text("Lower Third Name", "Name", 54)
    c.text("Lower Third Title", "Title", 34, bold=False)
    c.text("Sermon Title Text", "Sermon title", 96)
    c.text("Announcement Text", "Announcement", 84)
    c.text("Be Right Back Text", "We'll be right back", 96)
    c.text("Ending Text", "Thank you for joining us", 90)
    # nested overlay scenes (edit once, updates everywhere)
    c.scene("[Overlay] Corner Logo", [{"src": f"{S} Corner Logo 3D", "x": 1480.0, "y": 30.0, "s": 0.5}])
    c.scene("[Overlay] Lower Third", [full(f"{S} Lower Third 3D"), {"src": "Lower Third Name", "x": 430.0, "y": 838.0}, {"src": "Lower Third Title", "x": 430.0, "y": 930.0}])
    graphics = full(f"{S} Studio Graphics")
    scenes = [
        ("Starting Soon", [full(f"{S} Motion Background"), {"src": "[Overlay] Corner Logo"}, full(f"{S} Countdown")]),
        ("Intro", [full(f"{S} Welcome Background"), full(f"{S} Intro Sting")]),
        ("Live", [full("Camera 1"), {"src": "[Overlay] Corner Logo"}, {"src": "[Overlay] Lower Third", "visible": False}, graphics]),
        ("Sermon", [full("Camera 1"), {"src": "[Overlay] Corner Logo"}, {"src": "[Overlay] Lower Third"}, graphics]),
        ("Sermon Title", [full(f"{S} Sermon Background"), {"src": "Sermon Title Text", "x": 300.0, "y": 520.0}, graphics]),
        ("Announcements", [full(f"{S} Announcement Background"), {"src": "Announcement Text", "x": 880.0, "y": 300.0}, graphics]),
        ("Be Right Back", [full(f"{S} Motion Background (Dark)"), {"src": "[Overlay] Corner Logo"}, {"src": "Be Right Back Text", "x": 420.0, "y": 480.0}]),
        ("Ending", [full(f"{S} Motion Background"), {"src": "[Overlay] Corner Logo"}, {"src": "Ending Text", "x": 360.0, "y": 480.0}]),
    ]
    for name, items in scenes:
        c.scene(name, items)
    # Camera frames: frame on top, cameras behind it in the windows (scale to outer bounds + crop), text editable.
    geo = json.loads((FRAMES_DIR / "frames.json").read_text())
    panel_text = {"scripture": "Scripture text", "lyrics": "Lyrics", "caption": "Caption", "strap1": "Name 1", "strap2": "Name 2",
                  "from": "Joining us from", "announce": "Announcement", "countdown": "Countdown"}
    for f in geo["frames"]:
        media = c.frame_media(f"{S} Frame {f['name']}", f"{S}-Frame-{f['slug']}-Bold.webm")
        items = []
        for w in f["windows"]:
            if w["source"] == "Nothing" or w["source"] in [i["src"] for i in items]: continue
            items.append({"src": w["source"], "x": float(w["x"]), "y": float(w["y"]), "bounds_type": 3, "bw": float(w["w"]), "bh": float(w["h"]), "bounds_crop": True})
        items.append(full(media))
        if f["sample"].get("labels"):
            for w in f["windows"]:
                if w.get("plain") or not w["label"]: continue
                items.append({"src": c.text(f"{f['name']} · {w['label']}", w["label"], 28), "x": float(w["x"] + 30), "y": float(w["y"] + w["h"] - 58)})
        for pnl in f["panels"]:
            items.append({"src": c.text(f"{f['name']} · {panel_text.get(pnl['kind'], pnl['kind'])}", panel_text.get(pnl["kind"], ""), 40), "x": float(pnl["x"] + 40), "y": float(pnl["y"] + 40)})
        c.scene(f"{S} Frame • {f['name']}", items)
        scenes.append((f"{S} Frame • {f['name']}", items))
    coll = {
        "name": f"{S} Broadcast", "current_scene": "Starting Soon", "current_program_scene": "Starting Soon",
        "scene_order": [{"name": n} for n, _ in scenes] + [{"name": "[Overlay] Corner Logo"}, {"name": "[Overlay] Lower Third"}],
        "sources": c.sources, "groups": [], "quick_transitions": [], "saved_projectors": [], "preview_locked": False, "scaling_enabled": False,
        "transitions": [{"name": f"{S} Stinger", "id": "obs_stinger_transition", "settings": {"path": c.path(f"media/{S}-Transition-Sting.webm"),
                         "tp_type": 0, "transition_point": 1200, "audio_monitoring": 0, "audio_fade_style": 0}}],
        "current_transition": f"{S} Stinger", "transition_duration": 300, "modules": {},
    }
    validate(coll, c.files)
    return coll, c.files

def validate(coll, files):
    names = {s["name"]: s for s in coll["sources"]}
    uuids = {s["uuid"] for s in coll["sources"]}
    assert len(names) == len(coll["sources"]), "duplicate source names"
    for k in ("name", "current_scene", "current_program_scene", "scene_order", "sources", "transitions", "current_transition", "transition_duration"):
        assert k in coll, f"missing {k}"
    for s in coll["sources"]:
        if s["id"] == "scene":
            for it in s["settings"]["items"]:
                assert it["source_uuid"] in uuids and it["name"] in names, f"{s['name']}: item {it['name']} doesn't resolve"
    for n in [x["name"] for x in coll["scene_order"]] + [coll["current_scene"]]:
        assert names.get(n, {}).get("id") == "scene", f"scene {n} missing"
    for rel in files:
        local = MEDIA / rel.split("/", 1)[1] if rel.startswith("media/") else FRAMES_DIR / rel.split("/", 1)[1] if rel.startswith("frames/") else ROOT / "kit/obs" / rel
        assert local.exists(), f"file missing: {rel}"

def main():
    if OUT.exists(): shutil.rmtree(OUT)
    folder = OUT / S
    (folder / "media").mkdir(parents=True)
    all_files = set()
    for platform, base in PLATFORMS.items():
        coll, files = build(platform, base)
        all_files |= files
        (folder / f"{S}-Scenes-{platform}.json").write_text(json.dumps(coll, indent=1))
        print(f"OBS collection ({platform}): {len(coll['sources'])} sources, {len(files)} files")
    for rel in sorted(all_files):
        src = MEDIA / rel.split("/", 1)[1] if rel.startswith("media/") else FRAMES_DIR / rel.split("/", 1)[1] if rel.startswith("frames/") else ROOT / "kit/obs" / rel
        dst = folder / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
    shutil.copy2(ROOT / "kit/obs/OBS-README.txt", folder / "OBS-README.txt")

if __name__ == "__main__":
    main()
