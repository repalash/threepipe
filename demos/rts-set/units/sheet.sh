#!/bin/bash
# bash demos/rts-set/units/sheet.sh [out-name] [query]: render tmp/rts-set/units/cases.json on the GPU host (BRIEF.md),
# into tmp/rts-set/units/<out-name>.png (default sheet).
set -e
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="${1:-sheet}"; Q="${2:-cell=360}"
cd "$ROOT/tmp/rts-set/units"
FILES=$(node -e 'console.log(require("./cases.json").map(c => c.file).join(" "))')
PRIV="${UNITS_TMP:-/tmp/claude-0/s/074736167993/scratchpad/units}"; mkdir -p "$PRIV"
TGZ="$PRIV/rts-units.tgz"
tar czf "$TGZ" cases.json $FILES -C "$ROOT/demos/rts-set/sheet" sheet.html render.mjs
ij put '~/ij-work/rts-units.tgz' < "$TGZ"
ij -t 400 "rm -rf ~/ij-work/rts-units && mkdir -p ~/ij-work/rts-units && cd ~/ij-work/rts-units && tar xzf ../rts-units.tgz && ln -sfn ~/ij-work/tp-master/node_modules/three three && node render.mjs . ./sheet.png 8874 '$Q'"
ij get '~/ij-work/rts-units/sheet.png' > "$OUT.png"
ij get '~/ij-work/rts-units/sheet.json' > "$OUT.json" || true
echo "$ROOT/tmp/rts-set/units/$OUT.png"
