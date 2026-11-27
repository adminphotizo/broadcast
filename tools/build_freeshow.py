#!/usr/bin/env python3
"""Builds FreeShow templates (.fstemplate) and overlays (.fsoverlay) into dist-kit/freeshow/.

Format checked against FreeShow v1.6.7 (src/electron/data/import.ts, src/frontend/converters/importHelpers.ts,
src/types/Show.ts): a zip holding data.json = {"template"|"overlay": {...}, "files": [...]} and each media file by
its base name. On import FreeShow copies each file into its data folder and replaces every occurrence of the
original path in data.json, so we use a placeholder path that never exists on a real machine.
Import in FreeShow: File › Import › More options › Template / Overlay.
"""
import json, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
B = json.loads((ROOT / "brand.json").read_text())
S = B["short"]
MEDIA = ROOT / "kit/media"
OUT = ROOT / "dist-kit/freeshow"
PLACEHOLDER = f"/{S}-FreeShow/media/"
FONT = "Arial"  # present on Windows and Mac; FreeShow shows system fonts
P = B["palette"]

def media(name):
    path = MEDIA / name
    assert path.exists(), f"missing media {name}"
    return PLACEHOLDER + name

def box(x, y, w, h):
    return f"top:{y}px;left:{x}px;width:{w}px;height:{h}px;"

def text_item(x, y, w, h, value, size, *, bold=True, color="#FFFFFF", align="center", valign="center", extra="", item_style=""):
    style = (f"font-family:{FONT};font-size:{size}px;font-weight:{'bold' if bold else 'normal'};color:{color};"
             f"line-height:1.25;text-shadow:2px 2px 8px rgba(0,0,0,0.55);{extra}")
    return {
        "style": box(x, y, w, h) + item_style,
        "align": f"align-items:{'flex-start' if valign == 'top' else 'flex-end' if valign == 'bottom' else 'center'};justify-content:center;",
        "lines": [{"align": f"text-align:{align};", "text": [{"value": value, "style": style}]}],
        "textFit": "shrinkToFit",
    }

def media_item(src, x=0, y=0, w=1920, h=1080, loop=True, fit="contain"):
    return {"type": "media", "src": src, "style": box(x, y, w, h), "fit": fit, "loop": loop, "muted": True}

# ---------------------------------------------------------------- templates
TEMPLATES = [
    {"id": f"{S.lower()}_lyrics", "name": f"{S} Lyrics", "category": "song", "color": P["violet"],
     "settings": {"backgroundPath": media(f"{S}-Motion-Background.webm")},
     "items": [text_item(140, 260, 1640, 560, "Lyrics", 96)]},
    {"id": f"{S.lower()}_lyrics_stream", "name": f"{S} Lyrics – Livestream", "category": "song", "color": P["magenta"],
     "settings": {},
     "items": [text_item(160, 800, 1600, 200, "Lyrics", 60,
                         item_style=f"background-color:rgba(29,15,61,0.88);border-radius:22px;border-top:4px solid {P['gold']};padding:10px 30px;")]},
    {"id": f"{S.lower()}_bible", "name": f"{S} Scripture", "category": "scripture", "color": P["gold"],
     "settings": {"mode": "scripture", "backgroundPath": media(f"{S}-Scripture-1080p.jpg")},
     "items": [text_item(660, 170, 600, 86, "{scripture_reference}", 40, color="#1A0B33"),
               text_item(230, 320, 1460, 520, "{scripture_text}", 64, bold=False),
               text_item(1180, 870, 520, 50, "{scripture_name}", 26, bold=False, color=P["lavender"], align="right")]},
    {"id": f"{S.lower()}_bible_motion", "name": f"{S} Scripture – Motion", "category": "scripture", "color": P["gold"],
     "settings": {"mode": "scripture", "backgroundPath": media(f"{S}-Motion-Background-Dark.webm")},
     "items": [text_item(560, 120, 800, 90, "{scripture_reference}", 44, color=P["gold"]),
               text_item(180, 250, 1560, 640, "{scripture_text}", 66, bold=False),
               text_item(1180, 930, 560, 50, "{scripture_name}", 26, bold=False, color=P["lavender"], align="right")]},
    {"id": f"{S.lower()}_bible_stream", "name": f"{S} Scripture – Livestream", "category": "scripture", "color": P["gold2"],
     "settings": {"mode": "scripture"},
     "items": [text_item(160, 700, 1600, 300, "{scripture_text}", 46, bold=False,
                         item_style=f"background-color:rgba(29,15,61,0.9);border-radius:22px;border-top:4px solid {P['gold']};padding:14px 30px;"),
               text_item(200, 640, 640, 56, "{scripture_reference}", 30, color="#1A0B33",
                         item_style=f"background:linear-gradient(90deg,{P['gold']},{P['gold2']});border-radius:999px;")]},
    {"id": f"{S.lower()}_announcement", "name": f"{S} Announcement", "category": "presentation", "color": P["violet"],
     "settings": {"backgroundPath": media(f"{S}-Announcement-1080p.jpg")},
     "items": [text_item(870, 230, 880, 170, "Heading", 84),
               text_item(870, 420, 880, 400, "Details", 46, bold=False, valign="top")]},
    {"id": f"{S.lower()}_sermon", "name": f"{S} Sermon", "category": "presentation", "color": P["violet"],
     "settings": {"backgroundPath": media(f"{S}-Sermon-1080p.jpg")},
     "items": [text_item(300, 470, 1320, 220, "Sermon title", 96),
               text_item(300, 700, 1320, 120, "Speaker", 48, bold=False, color=P["gold"])]},
    {"id": f"{S.lower()}_welcome", "name": f"{S} Welcome", "category": "presentation", "color": P["magenta"],
     "settings": {"backgroundPath": media(f"{S}-Welcome-1080p.jpg")},
     "items": [text_item(260, 880, 1400, 110, "Welcome", 60)]},
]

# ---------------------------------------------------------------- overlays
OVERLAYS = [
    {"id": f"{S.lower()}_corner_3d", "name": f"{S} Corner Logo 3D", "color": P["violet"], "category": None,
     "items": [media_item(media(f"{S}-Corner-Logo-3D.webm"), 1480, 30, 400, 250)]},
    {"id": f"{S.lower()}_corner", "name": f"{S} Corner Logo (Static)", "color": P["violet"], "category": None,
     "items": [media_item(media(f"{S}-Corner-Logo.png"), 1480, 30, 400, 250, loop=False)]},
    {"id": f"{S.lower()}_lower_third", "name": f"{S} Lower Third", "color": P["magenta"], "category": None,
     "items": [media_item(media(f"{S}-Lower-Third-3D.webm")),
               text_item(420, 828, 880, 84, "Name", 54, align="left"),
               text_item(420, 922, 780, 60, "Title", 34, bold=False, align="left")]},
    {"id": f"{S.lower()}_intro", "name": f"{S} Intro Sting", "color": P["gold"], "category": None, "displayDuration": 7,
     "items": [media_item(media(f"{S}-Intro-Sting.webm"), loop=False)]},
    {"id": f"{S.lower()}_transition", "name": f"{S} Transition Sting", "color": P["gold"], "category": None, "displayDuration": 2.5,
     "items": [media_item(media(f"{S}-Transition-Sting.webm"), loop=False)]},
]

def referenced(obj):
    """Every placeholder media path inside an object."""
    s = json.dumps(obj)
    out, i = [], 0
    while (i := s.find(PLACEHOLDER, i)) >= 0:
        end = s.find('"', i)
        out.append(s[i:end]); i = end
    return sorted(set(out))

def write(kind, obj, out_dir=None):
    obj = dict(obj)
    fname = obj.pop("file", None) or obj["name"]
    files = referenced(obj)
    data = {kind: obj, "files": files}
    ext = ".fstemplate" if kind == "template" else ".fsoverlay"
    out = (out_dir or OUT) / f"{fname}{ext}"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("data.json", json.dumps(data, ensure_ascii=False, indent=1))
        for f in files:
            name = f.rsplit("/", 1)[1]
            src = MEDIA / name if (MEDIA / name).exists() else FRAMES_DIR / name
            z.write(src, name, compress_type=zipfile.ZIP_STORED)  # media is already compressed
    return out

FRAMES_DIR = ROOT / "kit/frames"
OUT_FRAMES = ROOT / "dist-kit/frames-freeshow"

def frame_overlays():
    """One overlay per camera frame per look: the animated frame plus editable text for labels and panels."""
    geo = json.loads((FRAMES_DIR / "frames.json").read_text())
    sample = {"scripture": "{Scripture text}", "lyrics": "Lyrics", "caption": "Caption", "strap1": "Name 1", "strap2": "Name 2",
              "from": "Joining us from", "announce": "Announcement", "countdown": "Countdown"}
    out = []
    for f in geo["frames"]:
        for look in ("Bold", "Flat"):
            file = f"{S}-Frame-{f['slug']}-{look}.webm"
            assert (FRAMES_DIR / file).exists(), f"missing {file}: run tools/render_frames.sh"
            items = [{"type": "media", "src": PLACEHOLDER + file, "style": box(0, 0, 1920, 1080), "fit": "contain", "loop": True, "muted": True}]
            if f["sample"].get("labels"):
                for w in f["windows"]:
                    if not w.get("plain") and w["label"]:
                        items.append(text_item(w["x"] + 22, w["y"] + w["h"] - 70, min(420, w["w"] - 44), 56, w["label"], 28, align="left"))
            for pnl in f["panels"]:
                items.append(text_item(pnl["x"] + 30, pnl["y"] + 30, pnl["w"] - 60, pnl["h"] - 60, sample.get(pnl["kind"], ""), 44))
            # ids never contain "scripture" (FreeShow reserves those); file names use the slug (no "/")
            out.append({"id": f"{S.lower()}_frame_{f['id'].replace('scripture', 'bible')}_{look.lower()}", "name": f"{S} Frame {f['name']} ({look})",
                        "file": f"{S}-Frame-{f['slug']}-{look}", "color": P["violet"], "category": None, "items": items})
    return out

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.fs*"):
        old.unlink()
    for t in TEMPLATES:
        assert "scripture" not in t["id"], "FreeShow treats ids containing 'scripture' as its built-in templates"
        print("template", write("template", t).name)
    for o in OVERLAYS:
        print("overlay ", write("overlay", o).name)
    OUT_FRAMES.mkdir(parents=True, exist_ok=True)
    for old in OUT_FRAMES.glob("*.fs*"):
        old.unlink()
    frames = frame_overlays()
    for o in frames:
        write("overlay", o, OUT_FRAMES)
    print(f"frame overlays: {len(frames)}")

if __name__ == "__main__":
    main()
