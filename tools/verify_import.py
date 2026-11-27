#!/usr/bin/env python3
"""Replays FreeShow v1.6.7's import (extractZipDataAndMedia) on every .fstemplate / .fsoverlay, for a Windows and a
Mac data folder, and fails if anything would break: JSON that no longer parses, a placeholder path that survives,
a file listed but missing from the zip, a scripture template without {scripture_text}, or an id containing 'scripture'.
"""
import json, re, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
B = json.loads((ROOT / "brand.json").read_text())
PLACEHOLDER = f"/{B['short']}-FreeShow/media/"
DATA_FOLDERS = {"windows": r"C:\Users\Media\Documents\FreeShow\Imports\Templates", "mac": "/Users/media/Documents/FreeShow/Imports/Templates"}

def replay(content: str, files, folder: str, windows: bool) -> str:
    """Same string replacement as FreeShow: every path variant replaced by the new path (backslashes JSON-escaped)."""
    def esc_json(v): return v.replace("\\", "\\\\")
    for raw in files:
        base = raw.rsplit("/", 1)[1]
        stem, ext = base.rsplit(".", 1)
        new = (folder + ("\\" if windows else "/") + f"{stem}_{abs(hash(raw)) % 10**8}.{ext}")
        variants = [raw, raw.replace("/", "\\"), raw.replace("\\", "/"), esc_json(raw.replace("/", "\\"))]
        for v in variants:
            content = re.sub(re.escape(v), lambda _m: esc_json(new), content)
    return content

def check(path: Path) -> list:
    errs = []
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        if "data.json" not in names:
            return [f"{path.name}: no data.json"]
        content = z.read("data.json").decode("utf-8")
    data = json.loads(content)
    kind = "template" if "template" in data else "overlay" if "overlay" in data else None
    if not kind:
        return [f"{path.name}: data.json has neither template nor overlay"]
    obj = data[kind]
    if not obj.get("items"):
        errs.append(f"{path.name}: no items (FreeShow skips it)")
    for f in data.get("files", []):
        if f.rsplit("/", 1)[1] not in names:
            errs.append(f"{path.name}: {f} listed but not in the zip")
    if PLACEHOLDER in content and not data.get("files"):
        errs.append(f"{path.name}: placeholder paths but no files list")
    if "scripture" in str(obj.get("id", "")):
        errs.append(f"{path.name}: id contains 'scripture'")
    if kind == "template" and obj.get("settings", {}).get("mode") == "scripture" and "{scripture_text}" not in content:
        errs.append(f"{path.name}: scripture template without {{scripture_text}}")
    for item in obj.get("items", []):
        if not isinstance(item.get("style"), str) or "width:" not in item["style"]:
            errs.append(f"{path.name}: item without a position/size style")
        if item.get("type") == "media" and not item.get("src"):
            errs.append(f"{path.name}: media item without src")
    for osname, folder in DATA_FOLDERS.items():
        out = replay(content, data.get("files", []), folder, osname == "windows")
        try:
            parsed = json.loads(out)
        except json.JSONDecodeError as e:
            errs.append(f"{path.name} ({osname}): JSON breaks after import: {e}"); continue
        if PLACEHOLDER in out:
            errs.append(f"{path.name} ({osname}): placeholder path survives import")
        def walk(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    if k in ("src", "backgroundPath") and isinstance(v, str): yield v
                    else: yield from walk(v)
            elif isinstance(o, list):
                for v in o: yield from walk(v)
        for src in walk(parsed):
            if not src.startswith(folder):
                errs.append(f"{path.name} ({osname}): media path not rewritten: {src}")
    return errs

def main():
    files = sorted((ROOT / "dist-kit/freeshow").glob("*.fs*")) + sorted((ROOT / "dist-kit/frames-freeshow").glob("*.fs*"))
    if not files:
        sys.exit("no FreeShow files found; run tools/build_freeshow.py first")
    errors = [e for f in files for e in check(f)]
    for e in errors:
        print("FAIL", e)
    print(f"verify_import: {len(files)} files, {len(errors)} problems")
    sys.exit(1 if errors else 0)

if __name__ == "__main__":
    main()
