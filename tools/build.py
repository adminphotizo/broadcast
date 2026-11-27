#!/usr/bin/env python3
"""Builds the Broadcast Studio home page into dist/ from site/ and brand.json.

Usage:  python3 tools/build.py
Everything organisation-specific comes from brand.json, so nothing is typed twice.
"""
import hashlib, html, json, math, random, shutil, struct, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE, DIST = ROOT / "site", ROOT / "dist"
B = json.loads((ROOT / "brand.json").read_text())
e = html.escape

# ---------------------------------------------------------------- globe
def globe():
    cx, cy, R = 400, 380, 280
    rnd = random.Random(1038)  # Acts 10:38
    out = ['<svg class="globe" viewBox="0 0 800 760" role="presentation">',
           '<defs>',
           '<radialGradient id="halo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#6b3cff" stop-opacity=".28"/>'
           '<stop offset=".7" stop-color="#3a1a8a" stop-opacity=".12"/><stop offset="1" stop-color="#1a0b33" stop-opacity="0"/></radialGradient>',
           '<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/>'
           '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>',
           '</defs>',
           f'<circle class="halo" cx="{cx}" cy="{cy}" r="{R+90}"/>']
    # latitude rings: back half faint, front half bright
    for lat in (-62, -42, -21, 0, 21, 42, 62):
        y = cy - R * math.sin(math.radians(lat))
        rx = R * math.cos(math.radians(lat)); ry = rx * 0.2
        out.append(f'<path class="lat back" d="M{cx-rx:.1f} {y:.1f}A{rx:.1f} {ry:.1f} 0 0 1 {cx+rx:.1f} {y:.1f}"/>')
        out.append(f'<path class="lat" d="M{cx-rx:.1f} {y:.1f}A{rx:.1f} {ry:.1f} 0 0 0 {cx+rx:.1f} {y:.1f}"/>')
    # meridians (CSS spins them by scaling X with cos)
    for i in range(6):
        out.append(f'<ellipse class="mer m{i}" cx="{cx}" cy="{cy}" rx="{R}" ry="{R}"/>')
    out.append(f'<line class="axis" x1="{cx}" y1="{cy-R}" x2="{cx}" y2="{cy+R}"/>')
    out.append(f'<circle class="rim" cx="{cx}" cy="{cy}" r="{R}"/>')
    # cities on the front face
    pts = []
    while len(pts) < 22:
        lat, lon = rnd.uniform(-58, 58), rnd.uniform(-75, 75)
        x = cx + R * math.cos(math.radians(lat)) * math.sin(math.radians(lon))
        y = cy - R * math.sin(math.radians(lat))
        if all((x - a) ** 2 + (y - b) ** 2 > 45 ** 2 for a, b in pts):
            pts.append((x, y))
    hub = (cx, cy - R * math.sin(math.radians(21)) + R * 0.2 * math.cos(math.radians(21)))  # front of the 21° ring
    for x, y in pts[:9]:  # routes from the hub ("reaching every nation")
        mx, my = (hub[0] + x) / 2, (hub[1] + y) / 2 + 40
        out.append(f'<path class="route" d="M{hub[0]:.1f} {hub[1]:.1f}Q{mx:.1f} {my:.1f} {x:.1f} {y:.1f}"/>')
    for k, (x, y) in enumerate(pts):
        out.append(f'<circle class="dot{" p" if k % 3 == 1 else ""}" cx="{x:.1f}" cy="{y:.1f}" r="{4.5 if k % 4 else 6}"/>')
    for k, (x, y) in enumerate(pts[:3]):
        out.append(f'<circle class="ring r{k+1}" cx="{x:.1f}" cy="{y:.1f}" r="12"/>')
    out.append(f'<circle class="dot" cx="{hub[0]:.1f}" cy="{hub[1]:.1f}" r="8"/><circle class="ring" cx="{hub[0]:.1f}" cy="{hub[1]:.1f}" r="16"/>')
    # tilted orbit with a comet (SMIL motion: no script needed)
    orx, ory = 395, 92
    orbit = f"M{cx-orx} {cy}A{orx} {ory} 0 1 0 {cx+orx} {cy}A{orx} {ory} 0 1 0 {cx-orx} {cy}"
    out.append(f'<g transform="rotate(-14 {cx} {cy})"><path id="orbitpath" class="orbit" d="{orbit}"/>')
    out.append('<g class="trail-g">')
    for k, (r, op) in enumerate([(9, 1), (7, .7), (5.5, .5), (4.5, .35), (3.5, .22), (2.5, .12)]):
        out.append(f'<circle class="comet" r="{r}" opacity="{op}"><animateMotion dur="9s" repeatCount="indefinite" begin="-{k*0.09:.2f}s">'
                   f'<mpath href="#orbitpath"/></animateMotion></circle>')
    out.append('</g></g></svg>')
    css = ["@keyframes spin{"]
    for s in range(25):
        css.append(f"{s/24*100:.2f}%{{transform:scaleX({math.cos(2*math.pi*s/24):.4f})}}")
    css.append("}")
    for i in range(6):
        css.append(f".globe .m{i}{{animation-delay:-{i*2}s}}")
    return "\n".join(out), "\n".join(css)

# ---------------------------------------------------------------- template categories (brief §3.5)
CATS = [
    (1, "Worship", "Worship lyrics lower third, one or two lines; Next and Prev move the lines."),
    (2, "Scripture", "Bible verse as a lower third or full screen, paged; Scripture straight from FreeShow."),
    (3, "Sermon", "Sermon title and preacher ID."),
    (4, "Names", "Pastor and minister name strap: name, title, department; left, centre or right."),
    (5, "Announcements", "Announcement card: kicker, heading, body, when and where."),
    (6, "Camera overlays", "17 branded camera frames for OBS."),
    (7, "Live graphics", "LIVE badge, logo watermark, copyright bar with CCLI details."),
    (8, "Countdowns", "Service countdown to a local date and time; speaker time countdown."),
    (14, "Special", "Scrolling news ticker."),
    (17, "Speaker timers", "Preacher, guest minister, finish-by, presentation, warnings, overtime and grace: one shared timer."),
    (18, "Announcement scrolls", "General, weekly, daily, news, service updates and Emergency, which is never pushed off screen."),
]

# ---------------------------------------------------------------- camera frames (brief §3.7), 192x108 thumbnails
def rr(x, y, w, h, r=3):
    return (f"M{x+r} {y}H{x+w-r}A{r} {r} 0 0 1 {x+w} {y+r}V{y+h-r}A{r} {r} 0 0 1 {x+w-r} {y+h}"
            f"H{x+r}A{r} {r} 0 0 1 {x} {y+h-r}V{y+r}A{r} {r} 0 0 1 {x+r} {y}Z")

def lines(x, y, w, n, gap=6, gold_first=False):
    s = []
    for i in range(n):
        ww = w * (0.55 if (gold_first and i == 0) else (0.9 - 0.15 * (i % 2)))
        s.append(f'<rect class="fr-text{" g" if gold_first and i == 0 else ""}" x="{x}" y="{y+i*gap}" width="{ww:.1f}" height="2.6" rx="1.3"/>')
    return "".join(s)

def frame_svg(holes, extra="", panel=True, labels=False):
    parts = ['<svg viewBox="0 0 192 108" role="img" aria-hidden="true">']
    if not panel:
        parts.append('<rect class="fr-full" width="192" height="108"/>')
    for (x, y, w, h) in holes:
        parts.append(f'<rect class="fr-cam" x="{x}" y="{y}" width="{w}" height="{h}" rx="3"/>')
    if panel:
        d = "M0 0H192V108H0Z" + "".join(rr(*hh) for hh in holes)
        parts.append(f'<path class="fr-panel" fill-rule="evenodd" d="{d}"/>')
        parts.append('<path class="fr-rib" d="M0 104C50 98 120 108 192 101V108H0Z"/>')
        for hh in holes:
            parts.append(f'<path class="fr-hole" d="{rr(*hh)}"/>')
    if labels:
        for i, (x, y, w, h) in enumerate(holes):
            parts.append(f'<rect class="fr-label" x="{x+3}" y="{y+h-10}" width="26" height="7" rx="2"/>'
                         f'<rect class="fr-text g" x="{x+6}" y="{y+h-7.6}" width="18" height="2.2" rx="1"/>')
    parts.append(extra + "</svg>")
    return "".join(parts)

def frames():
    F = []
    F.append((76, "Full Camera Frame", frame_svg([(14, 10, 164, 88)])))
    F.append((80, "Picture-in-Picture", frame_svg([(132, 66, 52, 29.25)], panel=False,
              extra='<path class="fr-hole" d="' + rr(132, 66, 52, 29.25) + '"/>')))
    F.append((81, "Dual Camera", frame_svg([(6, 28, 88, 49.5), (98, 28, 88, 49.5)], labels=True)))
    F.append((83, "Split Screen", frame_svg([(6, 6, 110, 92), (120, 6, 66, 92)], labels=True)))
    # big 16:9 + two stacked 16:9 filling 6..186 exactly: a + 4 + s = 180, a*9/16 = 2*s*9/16 + 4
    s = (180 - 4 - 64 / 9) / 3; a = 180 - 4 - s; hs = s * 9 / 16; y0 = (108 - a * 9 / 16) / 2
    F.append((82, "Triple Camera", frame_svg([(6, round(y0, 2), round(a, 2), round(a * 9 / 16, 2)),
              (round(10 + a, 2), round(y0, 2), round(s, 2), round(hs, 2)),
              (round(10 + a, 2), round(y0 + hs + 4, 2), round(s, 2), round(hs, 2))], labels=True)))
    F.append((239, "Quad Multi-Camera", frame_svg([(14, 6, 80, 45), (98, 6, 80, 45), (14, 55, 80, 45), (98, 55, 80, 45)])))
    F.append((86, "Camera + Scripture", frame_svg([(6, 6, 108, 92)],
              extra=lines(122, 26, 62, 7, gold_first=True))))
    F.append((87, "Camera + Lyrics", frame_svg([(6, 6, 180, 70)], extra=lines(40, 84, 112, 2, gap=7))))
    F.append((88, "Camera + Presentation", frame_svg([(6, 6, 132, 74.25), (142, 6, 44, 24.75)],
              extra=lines(142, 40, 44, 4))))
    F.append((89, "Interview / Testimony", frame_svg([(6, 18, 88, 62), (98, 18, 88, 62)],
              extra='<rect class="fr-label" x="10" y="72" width="50" height="13" rx="2"/><rect class="fr-label" x="102" y="72" width="50" height="13" rx="2"/>'
                    + lines(14, 75, 40, 2, gap=5, gold_first=True) + lines(106, 75, 40, 2, gap=5, gold_first=True))))
    F.append((90, "Guest Video Call", frame_svg([(6, 6, 126, 70.9), (136, 6, 50, 28.1)],
              extra=lines(136, 44, 48, 4, gold_first=True))))
    F.append((84, "Vertical Camera", frame_svg([(68, 4, 56, 99.5)], extra=lines(132, 44, 50, 3, gold_first=True))))
    F.append((91, "Live Camera Border", frame_svg([], panel=False,
              extra='<rect class="fr-ring" x="3" y="3" width="186" height="102" rx="6"/>')))
    c = 'M8 22V8H22M170 8H184V22M184 86V100H170M22 100H8V86'
    F.append((92, "Corners", frame_svg([], panel=False, extra=f'<path class="fr-corner" d="{c}"/>')))
    F.append((240, "Camera + Announcement", frame_svg([(6, 6, 116, 92)], extra=lines(130, 22, 54, 2, gap=8, gold_first=True) + lines(130, 46, 54, 5))))
    F.append((241, "Camera + Countdown", frame_svg([(6, 6, 116, 92)],
              extra=''.join(f'<rect class="fr-label" x="{130+i*14}" y="40" width="12" height="16" rx="2"/>' for i in range(4))
                    + lines(130, 26, 54, 1, gold_first=True) + lines(130, 64, 54, 2))))
    F.append((93, "Multi-Camera ID", frame_svg([(14, 6, 80, 45), (98, 6, 80, 45), (14, 55, 80, 45), (98, 55, 80, 45)], panel=False, labels=True)))
    defs = ('<svg class="fr-defs" aria-hidden="true" focusable="false"><defs>'
            '<linearGradient id="fr-panel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a1d78"/><stop offset="1" stop-color="#150a30"/></linearGradient>'
            '<linearGradient id="fr-cam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a4a6e"/><stop offset=".6" stop-color="#2c2238"/><stop offset="1" stop-color="#1a1424"/></linearGradient>'
            '<linearGradient id="fr-rib" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff6fc0"/><stop offset=".6" stop-color="#ff9f43"/><stop offset="1" stop-color="#8b6cff"/></linearGradient>'
            '<linearGradient id="fr-ringg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6fc0"/><stop offset=".5" stop-color="#ffc857"/><stop offset="1" stop-color="#8b6cff"/></linearGradient>'
            '</defs></svg>')
    items = [defs] + [f'<li class="frame">{svg}<div class="frame-cap"><span class="mono">#{n}</span><span>{e(name)}</span></div></li>'
                      for n, name, svg in F]
    assert len(F) == 17
    return "\n".join(items)

# ---------------------------------------------------------------- Broadcast Kit downloads (brand/processed)
DOWNLOADS = [
    ("ring-logo-white.png", "Ring logo · white lettering", "Dark backgrounds, OBS, video, stings", "dark"),
    ("ring-logo-violet.png", "Ring logo · violet lettering", "White or light backgrounds, print, web", "light"),
    ("logo-white-hd.png", "Logo · white", "Dark backgrounds, lower thirds, corner bug", "dark"),
    ("logo-violet-hd.png", "Logo · violet", "Letters, slides and documents on white", "light"),
    ("mark-white.png", "Flame mark · white", "Small corner watermark, social icons", "dark"),
]

# ---------------------------------------------------------------- assemble
def main():
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(SITE / "assets", DIST / "assets")
    g_svg, g_css = globe()
    css = (SITE / "assets/style.css").read_text().replace("{{GLOBE_CSS}}", g_css)
    (DIST / "assets/style.css").write_text(css)
    # Version stamps: pages ask for style.css?v=<hash>, so a browser can never reuse an old copy after an update.
    ver = lambda b: hashlib.sha256(b).hexdigest()[:10]
    css_v = ver(css.encode())
    js_v = ver((DIST / "assets/control.js").read_bytes())
    (DIST / "assets/version.json").write_text(json.dumps({"css": css_v, "js": js_v}))

    kit = B.get("kitUrl") or ""
    if kit:  # the full kit site (GitHub Pages) once it is published
        kit_href, kit_attrs = e(kit), ' target="_blank" rel="noopener"'
        kit_newtab, kit_cta = "<small>OPENS IN A NEW TAB</small>", "Open the Broadcast Kit"
    else:
        kit_href, kit_attrs = "/kit", ""
        kit_newtab, kit_cta = "<small>LOGOS NOW · MORE COMING</small>", "Open the Broadcast Kit"

    def bar(current):
        tabs = [("home", "/", "Home", ""), ("control", "/control", "Control", ""), ("kit", kit_href, "Broadcast Kit", kit_attrs)]
        cur = ' aria-current="page"'
        links = "".join(f'<a href="{h}"{a}{cur if k == current else ""}>{t}</a>' for k, h, t, a in tabs)
        return ('<header class="bar">\n  <a class="brand" href="/" aria-label="' + e(B["orgName"]) + ' Broadcast Studio home">\n'
                '    <img src="/assets/mark-white.png" alt="" width="29" height="92">\n'
                '    <span class="brand-text"><b>' + e(B["wordmark"]) + '</b><small>BROADCAST STUDIO</small></span>\n  </a>\n'
                '  <nav class="tabs" aria-label="Main">' + links + '</nav>\n</header>')

    # Downloads for /kit: processed brand files, copied next to the site
    (DIST / "assets/brand").mkdir(parents=True, exist_ok=True)
    downloads = []
    for fname, title, use, tone in DOWNLOADS:
        src = ROOT / "brand/processed" / fname
        shutil.copy2(src, DIST / "assets/brand" / fname)
        w, h = struct.unpack(">II", src.read_bytes()[16:24])  # PNG IHDR; no Pillow needed on the build machine
        size = src.stat().st_size
        downloads.append(
            f'<li class="dl dl-{tone}"><div class="dl-prev"><img src="/assets/brand/{fname}" alt="" loading="lazy" width="{w}" height="{h}"></div>'
            f'<div class="dl-info"><b>{e(title)}</b><span>{e(use)}</span><span class="mono">PNG · {w}×{h} · {size/1024/1024:.1f} MB</span></div>'
            f'<a class="btn btn-small" href="/assets/brand/{fname}" download>Download</a></li>'.replace(" 0.0 MB", " <0.1 MB"))

    # Broadcast Kit: FreeShow files (+ import check), OBS kit, zips and the /kit page sections
    sys.path.insert(0, str(ROOT / "tools"))
    import build_kit_site
    kit_parts = build_kit_site.build(DIST)
    kit_css_v = ver((DIST / "assets/kit-templates.css").read_bytes())

    cats = "\n".join(f'<li class="cat"><div class="cat-head"><span class="cat-num mono">{n:02d}</span>'
                     f'<span class="cat-name">{e(name)}</span></div><p>{e(desc)}</p></li>' for n, name, desc in CATS)
    web = B.get("website", "")
    rep = {
        "ORG_NAME": e(B["orgName"]), "ORG_UPPER": e(B["orgName"].upper()),
        "WORDMARK": e(B["wordmark"]), "WORDMARK_TITLE": e(B["wordmark"].title()),
        "COORDS": e(B["coords"]), "HEAD1": e(B["headline"][0]), "HEAD2": e(B["headline"][1]),
        "SCRIPTURE": e(B["scripture"]), "SCRIPTURE_TEXT": e(B["scriptureText"]), "BIBLE": e(B["bible"]),
        "SERVICE_TIMES": e(B["serviceTimes"]), "SERVICE_TIMES_UPPER": e(B["serviceTimes"].upper()),
        "LOCATION": e(B["location"]), "LOCATION_SHORT": e(B["locationShort"]), "TIMEZONE": e(B["timezone"]),
        "MOTTO_UPPER": e(B["motto"].upper()), "STUDIO_DOMAIN_UPPER": e(B["studioDomain"].upper()),
        "WEBSITE": e(web), "WEBSITE_LABEL": e(web.replace("https://", "").rstrip("/")),
        "KIT_HREF": kit_href, "KIT_ATTRS": kit_attrs, "KIT_NEWTAB": kit_newtab, "KIT_CTA": kit_cta,
        "GLOBE_SVG": g_svg, "CATEGORIES": cats, "FRAMES": frames(),
        **kit_parts,
        "BAR_HOME": bar("home"), "BAR_CONTROL": bar("control"), "BAR_KIT": bar("kit"), "DOWNLOADS": "\n".join(downloads),
    }
    for name in ("index", "control", "kit", "display"):
        page = (SITE / f"{name}.template.html").read_text()
        for k, v in rep.items():
            page = page.replace("{{" + k + "}}", v)
        page = page.replace('href="/assets/style.css"', f'href="/assets/style.css?v={css_v}"')
        page = page.replace('src="/assets/control.js"', f'src="/assets/control.js?v={js_v}"')
        page = page.replace('href="/assets/kit-templates.css"', f'href="/assets/kit-templates.css?v={kit_css_v}"')
        assert "{{" not in page, f"unfilled placeholder in {name}"
        assert name == "display" or f"style.css?v={css_v}" in page, f"stylesheet not versioned in {name}"
        assert 'style="' not in page, "inline style would break the strict CSP"
        assert "<script" not in page or name in ("control", "display"), "only the control and screen pages may load scripts"
        (DIST / f"{name}.html").write_text(page)
    assert "{{" not in css
    total = sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file())
    print(f"built dist/ ({total/1024:.0f} KB)")

if __name__ == "__main__":
    main()
