# TODO: generator modules for the code-built game models

Later task. The 12 models of procedural-from-games.json (11 from Peaks, 1 from the Motion Bricks park) are in the
catalog as static GLBs for now. This is the work to give each a live generator module (RuntimeGeneratorPlugin `tpgen`).

## What exists

- **The GLBs and how they were made**: exports/export-peaks.mjs and exports/export-soma.mjs
  (`npm run assets -- export-peaks --src <threepipe-webgi checkout> --out <dir>`, `export-soma --src <three-motionbricks checkout>`).
  They run the games' own builders in headless Chromium and export with threepipe. They are the reference output a module must match.
- **The parameters**: procedural-from-games.json, one item per model: the builder's real inputs with the game's defaults,
  proposed ranges, dependencies, outputs and notes.
- **The module contract**:
  - threepipe-webgi examples/ssgi-demo/worlds/props/README.md: PropDef contract v2, units and frame (y up, the model on
    y = 0, front +z), slots, detail/lods, the seed rule, docs style.
  - worlds/generators/propGenerator.ts: a PropDef as a generator.
  - threepipe generators/ (texture and material modules) and generators/treegen (a library as one module per preset,
    with a shared chunk).
- **Building and checking the props modules**: scripts/build-generators.mjs and scripts/check-generators.mjs are on the
  threepipe branch `feat/generators-proto`, not on master.

## To do

1. **Decide where they live.** Peaks code is private, so its modules go into threepipe-webgi as PropDefs in
   worlds/props/ next to the existing 97 props. They are built into the same webgi props build.
   The SOMA mannequin is Apache-2.0 and public. It can be a threepipe generator that imports three-motionbricks, in
   generators/ or as its own folder like treegen.
2. **Port the builders as PropDefs**, keeping the geometry code as it is. Put the hard-coded dimensions behind the
   params of the JSON. Shared code goes into kits (each kit one shared chunk):
   - the Peaks car kit: Batch, palette, wheelGeometry, suspension, driver, buildSkinned;
   - the farm, mine and oilfield materials mapped to props material keys and slots.
3. **Things to settle first:**
   - **Cars face +x.** The props convention is +z, so rotate them in the module.
   - **Car rest pose.** The export settled the planck sim for 3 s. A module should compute the static pose from
     VehicleConfig (hub sag, seat weld) without planck, and check it against exports/peaks-*.glb.
   - **Landmark materials.** They are kit/surface.ts shaders on Poly Haven scans, and the GLBs only have them baked into
     vertex colours. A module could use the live props materials instead.
   - **Overlap with existing props.** fence, hay_bales, ore_cart, boulder and plank_bridge already exist. For each
     Peaks one, decide between a style preset of the existing prop and a new model:
     - the Peaks bridge is a rope bridge, so it becomes `rope_bridge`;
     - the stylised trees get `style:stylised`.
   - **One module per car.** The four cars share only the kit, so they are separate models.
   - **The set rows.** Fences, hay, rocks and rails, and the coin and fuel can, are sets. They become separate small
     modules.
4. **Check** each module with check-generators.mjs: the defaults, presets, colours, detail, levels, finite geometry,
   and the same hash for the same params and seed. Its default output should match the exported GLB's bounds and
   triangles (exports.json).
5. **Pin and publish:**
   - Build the modules.
   - Stage the build with `npm run assets -- patch-generators --build <build> --out <dir>`. That makes an a/ folder,
     each module pinned by sha256.
   - Add the folder id to `GENERATOR_FOLDERS` in services/cloud/src/catalogRules.ts and deploy that before any row
     uses it.
   - Upload with `assets -- upload`.
   - Patch the rows with `npm run assets -- patch-generators --source <source> --base <a/ folder URL> --dir <copy> --prefix model- --apply`.
     That writes `metadata.generator` {url, sha256, chunks}, the js file entry and the `generator` tag.
6. **Re-bake** the GLB of each row from its module (bake-variants / examples/_bake-generator), so that the file and
   the module agree.

## Known issue found on the way

three's GLTFExporter writes a skin's `skeleton` as `skeleton.bones[0]`. glTF requires the joints' common root there
(Khronos validator: SKIN_SKELETON_INVALID). The Peaks cars' bones are siblings, so export-peaks parents them to bone 0
(identity) before the export. The exporter should write the common root instead, or leave it out.
