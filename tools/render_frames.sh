#!/usr/bin/env bash
# Renders every camera frame in both looks with the Studio's own renderer into kit/frames/:
# a transparent PNG and a 4 s animated WebM (labels and panel text hidden; they become editable text in OBS/FreeShow).
# Usage: tools/render_frames.sh [frame-id]
set -euo pipefail
cd "$(dirname "$0")/.."
S=$(python3 -c "import json;print(json.load(open('brand.json'))['short'])")
mkdir -p kit/frames
node tools/export_frame_geometry.mjs kit/frames/frames.json
python3 - "$S" "${1:-}" <<'PY' | while read -r id slug; do
import json, sys
for f in json.load(open("kit/frames/frames.json"))["frames"]:
    if not sys.argv[2] or f["id"] == sys.argv[2]: print(f["id"], f["slug"])
PY
  for look in bold flat; do
    L=$([ "$look" = bold ] && echo Bold || echo Flat)
    node tools/render.mjs --scene frame --query "frame=$id&look=$look&hide=1" --png "kit/frames/$S-Frame-$slug-$L.png" --at 0 >/dev/null
    node tools/render.mjs --scene frame --query "frame=$id&look=$look&hide=1" --out "kit/frames/$S-Frame-$slug-$L.webm" --alpha --crf 32 | grep -v frames$ || true
  done
done
ls kit/frames | wc -l; du -sh kit/frames
