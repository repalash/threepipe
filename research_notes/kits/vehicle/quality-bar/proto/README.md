# Tier-B prototype: one car generator, four bodies (2026-12-18)

`body.mjs` builds a car through the modelling command API (modelling-editor branch, CLI `session`):

    cd <modelling-editor checkout>
    BODY=sedan|hatch|wagon|pickup OUT=/abs/car.glb npm run -s modelling -- session /abs/body.mjs --out-dir /abs/run

- Shell: one closed loft from a side profile (roof line, belt line, sill), a plan (half-width) and one cabin
  cross-section whose height runs from 0 (bonnet, boot) to the full greenhouse, with tumblehome growing with height.
  Ends are raked and rounded; window and pillar edges fall on stations so their outlines are straight.
- Wheel arches: cylinder booleans; pickup bed: one box boolean. Panel lines: `groove` (doors, bonnet, boot).
- Regions by face (glass, black trim, wheel wells, bed liner), split with `separate`.
- Bolt-ons: lamps (housing + lens), grille with bars, swept bumpers, plates, mirrors, handles, exhaust.
  Wheels: kit/vehicle tyre and rim parts from the tyre designation (lod 2).
- Paint: `material {preset: "car-paint"}` (modelling-editor c3aae62b; before it, `../clearcoat.mjs` added the coat);
  `../merge.mjs` counts draw calls after merging by material (strips material extras first: each object gets its own
  material copy with a uuid in extras, so nothing is shared).

Results (LOD0): sedan 28,994 tris, hatch 26,186, wagon 27,894, pickup 26,404; after merging by material 13-14
materials, 19-20 draw calls (8 wheel parts kept apart). Renders:
https://files.threepipe.org/p/asset-factory/kits/vehicle/quality-bar/prototype-before-after.png

Update (modelling-editor fb11cc80, the material library): named materials (`tinted-glass`, `lens-head`, `lens-tail`)
and a delivery step that joins every part but the wheels into the body (`MERGE=0` skips it). GLB without any
post-process: 12 materials, 18 draw calls (body 10, four wheels 2 each), sedan 2.9 MB.
