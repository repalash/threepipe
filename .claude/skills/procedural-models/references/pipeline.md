# The webgi props pipeline (frozen 2026-12-15)

> Frozen: no new models on the webgi PropBuilder library. This file is kept to read and fix the 97 old models. New
> models follow `kernel-pipeline.md`.

From the procedural-models context doc (2026-12-08) and what worked in practice.

## Steps

1. **Write the model** in the library: a `PropDef` in a family file, registered (vehicles in `vehicles.ts`
   `VEHICLES`, others in `props/index.ts`), facets in `props/facets.ts` (`MODEL_FACETS`), its id in
   `generators/models.json`. Conventions in the props README: metres, origin on the ground at the base centre, front
   +z, left +x, shared parameter names, slots from `materials.ts`, palettes, LOD distances by size.
2. **Build the modules** in threepipe `feat/generators-proto` (a worktree; build its `dist` with `npm run build`):
   `GEN_ONLY='^model-<id>$' THREEPIPE_DIST=<that dist/index.mjs> npm run generators:build -- <webgi worlds/generators> examples/generator-prop/gen`
   (`WEBGI_DIST` only if a module imports the webgi plugins).
3. **Check in Node**: `THREEPIPE_DIST=... ISOLATE=1 npm run generators:check -- examples/generator-prop/gen <regex>`.
   It must pass with no warnings. Also hash every other model before and after a library change: unrelated models
   must not change.
4. **Look on a real GPU** (never software rendering): the ijewelOS host `palash-mac2-utm-mac-1-s` (Chromium there
   renders WebGL2 on ANGLE Metal). Serve `examples/generator-models/index.html` with `dist/index.mjs`,
   `plugins/tweakpane/dist/index.mjs` and `examples/generator-prop/gen/` (copy with `ij put`, serve with
   `python3 -m http.server`, drive with Playwright from `~/threepipe-catalog/node_modules`). The page's API:
   `window.models.load(name, params, seed)`, `setLod`, `frame(dir, margin)`. A sample sheet per model: default,
   every preset, a colour/material change, LOD 2, `detail` 0.25, plus the views the spec names.
   (The page's import map lacks `@threepipe/plugin-tweakpane` outside the dev server: add it when serving statically.)
5. **Export GLBs**: `props/export-glbs.mjs` (LOD 0-2 + manifest entries), validate every GLB with the glTF Validator
   (0 errors).
6. **Publish** (ask if unsure): GLBs to `p/ssgi-worlds/props/<id>/`, merging entries into the live manifest; modules
   (all, with `chunks/` and `index.json`) to `p/generators/v1/`; `npm run cloud:upload -- <dir> <prefix>`.
7. **Catalog rows** on `feat/catalog-scripts` (`assets:catalog`, `assets:render`, `assets:insert`).

## Lessons

- A model must register every material key its slots offer (the check tries them all).
- Low `detail` and far LODs can drop or warp parts: look at LOD 2 and detail 0.25 on the GPU.
- A child's bounds come from its pieces moved by its matrix, not its turned bounding box.
- The generator page grounds at y = 0: a model stands on its origin.
