#!/usr/bin/env bash
# Renders every video and still in the Broadcast Kit into kit/media/ (needs Playwright's Chromium and ffmpeg).
# Usage: tools/build-media.sh [only-this-name]
set -euo pipefail
cd "$(dirname "$0")/.."
S=$(python3 -c "import json;print(json.load(open('brand.json'))['short'])")
M=kit/media
mkdir -p "$M"
want="${1:-}"
r() { local name="$1"; shift; if [ -z "$want" ] || [ "$want" = "$name" ]; then node tools/render.mjs "$@"; fi; }

r intro      --scene intro      --out "$M/$S-Intro-Sting.webm"        --alpha --crf 31 --poster 3.8
r transition --scene transition --out "$M/$S-Transition-Sting.webm"   --alpha --crf 31 --poster 1.2
r corner     --scene corner     --out "$M/$S-Corner-Logo-3D.webm"     --alpha --w 800 --h 500 --crf 30 --poster 1
r lower      --scene lowerthird --out "$M/$S-Lower-Third-3D.webm"     --alpha --crf 30 --poster 2
r bg         --scene background --out "$M/$S-Motion-Background.webm" --crf 36 --poster 5
r bgdark     --scene background --out "$M/$S-Motion-Background-Dark.webm" --query dark=1 --crf 36 --poster 5
for kind in welcome lyrics scripture announcement sermon; do
  K="$(tr '[:lower:]' '[:upper:]' <<< "${kind:0:1}")${kind:1}"
  r "still-$kind" --scene still --query "kind=$kind" --still "$M/$S-$K-1080p.jpg"
  r "still-$kind" --scene still --query "kind=$kind" --still "$M/$S-$K-4K.jpg" --scale 2
done
r pngs --scene corner     --png "$M/$S-Corner-Logo.png" --at 0 --w 800 --h 500
r pngs --scene lowerthird --png "$M/$S-Lower-Third.png" --at 0
if [ -z "$want" ] || [ "$want" = pngs ]; then cp site/assets/logo-white.png "$M/$S-Logo-Transparent.png"; fi
ls -la "$M"
