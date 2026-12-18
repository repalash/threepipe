# Vehicle kit sheets

How the sheets at https://files.threepipe.org/p/asset-factory/kits/vehicle/v1/ (parts.png, parts-wire.png,
presets.png, detail.png, presets-lod2.png) were made, 2026-12-18, from the `modelling-editor` checkout:

1. Command files: `VEHICLE_SHEET_OUT=<dir> [VEHICLE_SHEET_LOD=2] npm test --prefix plugins/modelling-parts -- src/kits/vehicle/sheet.gen`
   writes `<dir>/cmds/<name>.json` (one part, or one preset's `assemblyCommands`, then `export`) and `<dir>/cases.json`
   (part types and connectors). The test is skipped without the variable.
2. `flock <lock> npm run build:modelling-cli`, then one CLI session per file:
   `flock <lock> npm run -s modelling -- run <dir>/cmds/<name>.json` (one session per GLB: bug T142).
3. Copy `glb/`, `cases.json`, `sheet.html`, `render.mjs` to the GPU host (`~/ij-work/kit-vehicle/`), link `three` to a
   three.js checkout, `node render.mjs . ./vehicle 8842`: Chromium on ANGLE Metal (logged), sheets `parts` (connectors
   as arrows: orange block-face, green axle, blue axle-hole), `presets` (three views each, ground grid of 0.25 m cells,
   shadows), `detail` (close views) and `parts` wireframe. Materials are assigned by part type in the page.
