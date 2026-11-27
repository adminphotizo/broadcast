#!/usr/bin/env python3
"""Builds the Broadcast Kit: FreeShow files (+ import check), OBS kit, download zips, and the /kit page sections.
Called from tools/build.py. Uses only the Python standard library (it runs on Cloudflare's build machine)."""
import html, json, shutil, struct, subprocess, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_freeshow, build_obs  # noqa: E402

B = json.loads((ROOT / "brand.json").read_text())
S = B["short"]
MEDIA = ROOT / "kit/media"
e = html.escape
LIMIT = 25 * 1024 * 1024  # Cloudflare Workers static assets: 25 MiB per file (stricter than GitHub's 100 MB)

def mb(n): return f"{n / 1024 / 1024:.1f} MB" if n >= 102400 else f"{max(1, round(n / 1024))} KB"
def png_size(p): return struct.unpack(">II", p.read_bytes()[16:24])

VIDEOS = [  # file, title, description, kind
    (f"{S}-Intro-Sting.webm", "Intro sting", "7 s · see-through · logo flies in, light burst, ribbons, sparks, exits through the camera", "overlay"),
    (f"{S}-Transition-Sting.webm", "Transition sting", "2.5 s · see-through · full cover 0.9–1.5 s, cut at 1.2 s (OBS stinger)", "overlay"),
    (f"{S}-Corner-Logo-3D.webm", "Corner logo 3D", "12 s seamless loop · 800 × 500 · see-through", "overlay"),
    (f"{S}-Lower-Third-3D.webm", "Lower third 3D", "8 s loop · no text baked in · name box 420,828 880×84 · title box 420,922 780×60", "overlay"),
    (f"{S}-Motion-Background.webm", "Motion background", "20 s seamless loop · 1920 × 1080", "background"),
    (f"{S}-Motion-Background-Dark.webm", "Motion background (dark)", "20 s seamless loop · for Scripture and quiet moments", "background"),
]
STILLS = ["Welcome", "Lyrics", "Scripture", "Announcement", "Sermon"]
PNGS = [(f"{S}-Corner-Logo.png", "Corner logo (still)"), (f"{S}-Lower-Third.png", "Lower third (still)"), (f"{S}-Logo-Transparent.png", "Logo (transparent)")]

def build(dist: Path):
    """Returns the HTML/CSS snippets for the kit page and writes all files under dist/kit/."""
    out = dist / "kit"
    (out / "media").mkdir(parents=True, exist_ok=True)
    (out / "downloads").mkdir(parents=True, exist_ok=True)
    for f in MEDIA.iterdir():
        shutil.copy2(f, out / "media" / f.name)

    # Camera frames: geometry comes from the Studio's frames.js; the rendered files must match it.
    fresh = ROOT / "dist-kit/frames.json"
    fresh.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", str(ROOT / "tools/export_frame_geometry.mjs"), str(fresh)], check=True, capture_output=True)
    committed = json.loads((ROOT / "kit/frames/frames.json").read_text())
    if json.loads(fresh.read_text()) != committed:
        sys.exit("Camera frame geometry changed since the frames were rendered: run tools/render_frames.sh and commit kit/frames/")
    frames_out = out / "frames"
    (frames_out / "freeshow").mkdir(parents=True, exist_ok=True)
    for f in (ROOT / "kit/frames").iterdir(): shutil.copy2(f, frames_out / f.name)

    build_freeshow.main()
    r = subprocess.run([sys.executable, str(ROOT / "tools/verify_import.py")], capture_output=True, text=True)
    print(r.stdout.strip().splitlines()[-1])
    if r.returncode: sys.exit("FreeShow import check failed:\n" + r.stdout)
    build_obs.main()
    fs_dir, obs_dir = ROOT / "dist-kit/freeshow", ROOT / "dist-kit/obs"
    ffs_dir = ROOT / "dist-kit/frames-freeshow"
    for f in ffs_dir.iterdir(): shutil.copy2(f, frames_out / "freeshow" / f.name)
    (out / "freeshow").mkdir(exist_ok=True)
    for f in fs_dir.iterdir(): shutil.copy2(f, out / "freeshow" / f.name)

    def zipdir(name, entries):
        path = out / "downloads" / name
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for src, arc in entries:
                z.write(src, arc, compress_type=zipfile.ZIP_STORED if src.suffix in (".webm", ".jpg", ".png", ".fstemplate", ".fsoverlay") else zipfile.ZIP_DEFLATED)
        size = path.stat().st_size
        assert size < LIMIT, f"{name} is {mb(size)}: over the 25 MiB hosting limit"
        return name, size

    media_files = [f for f in sorted(MEDIA.iterdir()) if "-poster" not in f.name]
    logos = sorted((ROOT / "brand/processed").glob("*.png"))
    zips = [
        zipdir(f"{S}-Broadcast-Kit.zip", [(ROOT / "kit/KIT-README.txt", "READ ME FIRST.txt")] + [(f, f"media/{f.name}") for f in media_files]
               + [(f, f"freeshow/{f.name}") for f in sorted(fs_dir.iterdir())] + [(f, f"logos/{f.name}") for f in logos]),
        zipdir(f"{S}-OBS-Kit.zip", [(f, str(f.relative_to(obs_dir))) for f in sorted(obs_dir.rglob("*")) if f.is_file()]),
        zipdir(f"{S}-Camera-Frames.zip", [(f, f.name) for f in sorted((ROOT / "kit/frames").iterdir())] + [(f, f"freeshow/{f.name}") for f in sorted(ffs_dir.iterdir())]),
        zipdir(f"{S}-FreeShow-Kit.zip", [(ROOT / "kit/KIT-README.txt", "READ ME FIRST.txt")] + [(f, f.name) for f in sorted(fs_dir.iterdir())]),
    ]
    zinfo = {n: s for n, s in zips}

    # ---- overlays & backgrounds (videos with posters)
    def video_card(fname, title, desc, kind):
        size = (MEDIA / fname).stat().st_size
        poster = fname.replace(".webm", "-poster.png")
        cls = "kv-ov" if kind == "overlay" else "kv-bg"
        return (f'<li class="kv {cls}"><div class="kv-prev"><video src="/kit/media/{fname}" poster="/kit/media/{poster}" autoplay muted loop playsinline preload="metadata"></video></div>'
                f'<div class="dl-info"><b>{e(title)}</b><span>{e(desc)}</span><span class="mono">WEBM · {mb(size)}</span></div>'
                f'<a class="btn btn-small" href="/kit/media/{fname}" download>Download</a></li>')
    overlays = "\n".join(video_card(*v) for v in VIDEOS if v[3] == "overlay")
    backgrounds = "\n".join(video_card(*v) for v in VIDEOS if v[3] == "background")
    stills = []
    for k in STILLS:
        f1, f4 = f"{S}-{k}-1080p.jpg", f"{S}-{k}-4K.jpg"
        stills.append(f'<li class="kv kv-still"><div class="kv-prev"><img src="/kit/media/{f1}" alt="{e(k)} background" loading="lazy" width="1920" height="1080"></div>'
                      f'<div class="dl-info"><b>{e(k)}</b><span class="mono">JPG · 1080p {mb((MEDIA / f1).stat().st_size)} · 4K {mb((MEDIA / f4).stat().st_size)}</span></div>'
                      f'<div class="kv-btns"><a class="btn btn-small" href="/kit/media/{f1}" download>1080p</a><a class="btn btn-ghost btn-small" href="/kit/media/{f4}" download>4K</a></div></li>')

    # ---- FreeShow template previews: drawn from the template JSON (positions, fonts, sample text)
    css = []
    previews = []
    samples = {"Lyrics": "Amazing grace, how sweet the sound<br>that saved a wretch like me", "{scripture_reference}": "Acts 10:38",
               "{scripture_text}": e(B["scriptureText"]), "{scripture_name}": "King James Version", "Heading": "Prayer &amp; Fire Night",
               "Details": "Friday 19:00 · Scarborough &amp; online", "Sermon title": "The Nations Are Taken", "Speaker": "Preacher's name",
               "Welcome": "Welcome to Photizo", "Name": "Pastor's name", "Title": "Senior Pastor"}
    def item_css(cls, style):
        props = dict(p.split(":", 1) for p in style.strip(";").split(";") if ":" in p)
        px = lambda k: float(props.get(k, "0px").replace("px", ""))
        css.append(f".{cls}{{left:{px('left') / 19.2:.3f}%;top:{px('top') / 10.8:.3f}%;width:{px('width') / 19.2:.3f}%;height:{px('height') / 10.8:.3f}%}}")
        extra = {k: v for k, v in props.items() if k not in ("top", "left", "width", "height")}
        if extra: css.append(f".{cls}{{{';'.join(f'{k}:{v}' for k, v in extra.items() if k != 'padding')}}}")
    def render_items(prefix, items):
        parts = []
        for i, it in enumerate(items):
            cls = f"{prefix}-{i}"
            item_css(cls, it["style"])
            if it.get("type") == "media":
                src = it["src"].rsplit("/", 1)[1]
                tag = f'<img src="/kit/media/{src.replace(".webm", "-poster.png")}" alt="">' if src.endswith(".webm") else f'<img src="/kit/media/{src}" alt="">'
                parts.append(f'<div class="tp-item tp-media {cls}">{tag}</div>')
            else:
                t = it["lines"][0]["text"][0]
                st = dict(p.split(":", 1) for p in t["style"].strip(";").split(";") if ":" in p)
                size = float(st.get("font-size", "40px").replace("px", ""))
                css.append(f".{cls} .tp-t{{font-size:calc({size / 19.2:.3f}cqw);color:{st.get('color', '#fff')};font-weight:{st.get('font-weight', 'bold')};text-align:{it['lines'][0]['align'].split(':')[1].strip(' ;')}}}")
                parts.append(f'<div class="tp-item tp-text {cls}"><span class="tp-t">{samples.get(t["value"], e(t["value"]))}</span></div>')
        return "".join(parts)
    for n, t in enumerate(build_freeshow.TEMPLATES):
        bg = t["settings"].get("backgroundPath", "")
        bgf = bg.rsplit("/", 1)[1] if bg else ""
        bgimg = f'<img class="tp-bg" src="/kit/media/{bgf.replace(".webm", "-poster.png")}" alt="">' if bgf else ""
        fname = f"{t['name']}.fstemplate"
        previews.append(f'<li class="kv"><div class="kv-prev tp{" tp-clear" if not bgf else ""}">{bgimg}{render_items(f"tp{n}", t["items"])}</div>'
                        f'<div class="dl-info"><b>{e(t["name"])}</b><span>{e({"song": "Songs", "scripture": "Scripture (FreeShow Bible drawer)", "presentation": "Slides"}[t["category"]])}</span>'
                        f'<span class="mono">FSTEMPLATE · {mb((fs_dir / fname).stat().st_size)}</span></div>'
                        f'<a class="btn btn-small" href="/kit/freeshow/{e(fname)}" download>Download</a></li>')
    fs_overlays = "".join(f'<li><a href="/kit/freeshow/{e(o["name"])}.fsoverlay" download>{e(o["name"])}</a> <span class="mono">{mb((fs_dir / (o["name"] + ".fsoverlay")).stat().st_size)}</span></li>'
                          for o in build_freeshow.OVERLAYS)

    # ---- OBS scene table
    coll = json.loads((obs_dir / S / f"{S}-Scenes-Windows.json").read_text())
    scene_src = {s["name"]: s for s in coll["sources"] if s["id"] == "scene"}
    rows = "".join(f'<tr><th scope="row">{e(n["name"])}</th><td>{e(", ".join(i["name"] for i in scene_src[n["name"]]["settings"]["items"]))}</td></tr>' for n in coll["scene_order"])

    media_rows = "".join(f'<tr><td><a href="/kit/media/{e(f.name)}" download>{e(f.name)}</a></td><td class="mono">{mb(f.stat().st_size)}</td></tr>' for f in media_files)

    # ---- camera frames grid
    geo = committed["frames"]
    cards = []
    for f in geo:
        base = f"/kit/frames/{S}-Frame-{f['slug']}"
        wins = "".join(f'<li><b>{e(w["source"])}</b> <span class="mono">X {w["x"]} · Y {w["y"]} · {w["w"]}×{w["h"]}</span></li>'
                       for w in f["windows"] if w["source"] != "Nothing")
        links = lambda L: (f'<div class="kv-btns fr-dl fr-dl-{L.lower()}"><a class="btn btn-small" href="{base}-{L}.png" download>PNG</a>'
                           f'<a class="btn btn-ghost btn-small" href="{base}-{L}.webm" download>WebM</a>'
                           f'<a class="btn btn-ghost btn-small" href="/kit/frames/freeshow/{S}-Frame-{f["slug"]}-{L}.fsoverlay" download>FreeShow</a></div>')
        cards.append(f'<li class="kv kv-frame"><div class="kv-prev fr-prev"><img class="fr-bold-img" src="{base}-Bold.png" alt="" loading="lazy" width="1920" height="1080">'
                     f'<img class="fr-flat-img" src="{base}-Flat.png" alt="" loading="lazy" width="1920" height="1080"></div>'
                     f'<div class="dl-info"><b><span class="mono fr-num">#{f["num"]}</span> {e(f["name"])}</b><ul class="fr-wins">{wins}</ul></div>{links("Bold")}{links("Flat")}</li>')
    (dist / "assets/kit-templates.css").write_text("\n".join(css))
    return {
        "KIT_ZIP_FULL": f"/kit/downloads/{S}-Broadcast-Kit.zip", "KIT_ZIP_FULL_SIZE": mb(zinfo[f"{S}-Broadcast-Kit.zip"]),
        "KIT_ZIP_OBS": f"/kit/downloads/{S}-OBS-Kit.zip", "KIT_ZIP_OBS_SIZE": mb(zinfo[f"{S}-OBS-Kit.zip"]),
        "KIT_ZIP_FRAMES": f"/kit/downloads/{S}-Camera-Frames.zip", "KIT_ZIP_FRAMES_SIZE": mb(zinfo[f"{S}-Camera-Frames.zip"]), "KIT_FRAMES": "\n".join(cards),
        "KIT_ZIP_FS": f"/kit/downloads/{S}-FreeShow-Kit.zip", "KIT_ZIP_FS_SIZE": mb(zinfo[f"{S}-FreeShow-Kit.zip"]),
        "KIT_HERO_VIDEO": f"/kit/media/{S}-Intro-Sting.webm", "KIT_HERO_POSTER": f"/kit/media/{S}-Intro-Sting-poster.png",
        "KIT_OVERLAYS": overlays, "KIT_BACKGROUNDS": backgrounds, "KIT_STILLS": "\n".join(stills), "KIT_TEMPLATES": "\n".join(previews),
        "KIT_FS_OVERLAYS": fs_overlays, "KIT_OBS_ROWS": rows, "KIT_MEDIA_ROWS": media_rows, "SHORT": e(S),
        "KIT_PNGS": "".join(f'<li><a href="/kit/media/{f}" download>{e(t)}</a> <span class="mono">PNG · {mb((MEDIA / f).stat().st_size)}</span></li>' for f, t in PNGS),
    }
