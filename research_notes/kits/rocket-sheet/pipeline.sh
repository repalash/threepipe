#!/bin/bash
# rebuild the CLI, regenerate commands, export GLBs, pack for the GPU host
set -e
R=/tmp/claude-0/s/074736167993/scratchpad/rocket
L=/tmp/claude-0/s/074736167993/scratchpad/modelling-cli.lock
cd $R/gen && /home/user/tpme/node_modules/.bin/esbuild gen.ts --bundle --platform=node --format=esm --outfile=gen.mjs --alias:@threepipe/mesh-kernel=/home/user/tpme/plugins/mesh-kernel/src/index.ts --log-level=warning
rm -f $R/cmds/*.json $R/glb/*.glb
node gen.mjs $R/cmds $R/glb
cd /home/user/tpme
flock $L npm run build:modelling-cli > $R/gen/build.log 2>&1 || { tail -20 $R/gen/build.log; exit 1; }
for f in $R/cmds/*.json; do flock $L npm run -s modelling -- run $f > $R/gen/$(basename $f .json).log 2>&1 || echo "FAIL $f"; done
cp $R/cases.json $R/sheet/
cd $R && tar czf up.tgz -C sheet sheet.html render.mjs cases.json -C .. glb
ls glb | wc -l
