#!/bin/bash
# bash demos/rts-set/run.sh <set> <asset> : build demos/rts-set/<set>/<asset>.mjs in one CLI session (the CLI is
# already built; do not rebuild it) and write tmp/rts-set/<set>/<asset>.glb and its transcript.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SET="$1"; ASSET="$2"
[ -f "$ROOT/demos/rts-set/$SET/$ASSET.mjs" ] || { echo "no demos/rts-set/$SET/$ASSET.mjs"; exit 1; }
OUTDIR="$ROOT/tmp/rts-set/$SET"; mkdir -p "$OUTDIR/run-$ASSET"
cd "$ROOT"
OUT="$OUTDIR/$ASSET.glb" npm run -s modelling -- session "$ROOT/demos/rts-set/$SET/$ASSET.mjs" --out-dir "$OUTDIR/run-$ASSET" 2>&1 | grep -v "initialized"
[ -f "$OUTDIR/$ASSET.glb" ] && echo "glb: $OUTDIR/$ASSET.glb ($(wc -c < "$OUTDIR/$ASSET.glb") bytes)"
