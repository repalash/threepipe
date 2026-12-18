# Standard parts sheet

How the sheets at https://files.threepipe.org/p/asset-factory/standard-parts/v1/ (parts-clay.png, parts-metal.png,
parts-wire.png) were made, 2026-12-18:

1. In a `modelling-editor` checkout with `npm run build:modelling-cli`: one CLI session per part (export ignores
   `objects` in a Node session, so a shared session writes every earlier part into each file):
   split `cmds.json` into pairs (`part` + `export`) and run each with `npm run modelling -- run <pair>.json`.
2. Copy `glb/`, `cases.json`, `sheet.html`, `render.mjs` to the GPU host, link `three` to a three.js checkout
   (`ln -sfn ~/ij-work/tp-master/node_modules/three three`), run `node render.mjs . ../parts`: Chromium on ANGLE Metal
   (the page logs the renderer string), one 1800 x 1800 sheet per mode.
