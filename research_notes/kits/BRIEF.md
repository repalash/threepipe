# Kit pilot brief (2026-12-18)

You build one **kit**: parts that snap together, for building games where players assemble things (rockets, vehicles,
towns, brick models). It goes into threepipe's parametric parts package and is the first real use of the connector
core. Read this whole brief, then the files it names, before writing code.

## Where you work
- Checkout: `/home/user/tpme` (branch `modelling-editor` of threepipe, a separate clone). Package:
  `plugins/modelling-parts`. **Edit only your folder** `plugins/modelling-parts/src/kits/<kit>/` (create files
  there freely). Do not edit any other file, do not run git commands that change anything (no commit, no push, no
  stash, no checkout). Other agents work on the other kits in the same checkout at the same time.
- Read first:
  - `plugins/modelling-parts/src/kits/connect.ts`: `Connector`, `KitPartDefinition` (a part plus `connectors()`),
    `assemble()`, `mateTransform`, `radial()`, `assemblyCommands()`, `KIND_PAIRS`. Its test `connect.test.ts` shows use.
  - `plugins/modelling-parts/src/std/`: the standard parts and helpers you should reuse (`geom.ts`: `loft`,
    `hollowLoft`, `revolved`, `swept`, `filletPath`, `rect`, `circle`, `assemble` for shells, `pick` for LOD;
    `schema.ts`: `schema`, `num`, `str`, `result`, `anchor`; parts like `profile/section`, `structure/rail`,
    `fastener/*`). `std/std.test.ts` shows the checks every part must pass.
  - `plugins/modelling-parts/README.md` (Parts and Standard parts sections) for conventions.
- Your folder's `index.ts` already exists and is registered: export your parts in `<KIT>_PARTS` and your example
  builds in `<KIT>_PRESETS` (each a `Placement[]` for `assemble`). Part ids: `kit/<kit>/<name>`.

## Rules for parts
- Metres; y up; a part is built in part space with its base at the origin unless its connectors say otherwise.
- Every part: closed solid(s) wound outwards, valid mesh, deterministic, `lod` 0-2 (fewer faces at 2), one material
  per part (split multi-material things into several parts), named groups and anchors, and `connectors(params)`.
- Connectors: unit `normal` out of the part, `up` perpendicular to it, `kind` from `KIND_PAIRS` or a self-mating kind
  you name (document it), `size` class string, `rollStep` where the connector is square or keyed.
- Real dimensions where the thing is real (cite sources you opened in a `SOURCES.md` in your folder); where it is a
  game convention, choose your own clean module and say so. **Original work only**: no brand or game names in ids,
  titles or docs (no "LEGO", "Kerbal", "Townscaper", etc.); do not copy any game's look, part names or numbers.
  Genre conventions (stack nodes, radial symmetry, snap grids, neighbour-picked modules) are fine.
- Port proven algorithms from papers or open code with a compatible licence instead of inventing them; cite them.

## Tests (required)
`plugins/modelling-parts/src/kits/<kit>/<kit>.test.ts`:
- every part with representative params: valid, closed (every edge on exactly two faces), positive volume,
  deterministic, LOD 2 not heavier than LOD 0 (copy the pattern of `std/std.test.ts`);
- connectors: unit normals, `up` perpendicular, names unique;
- every preset: `assemble(...).errors` is empty, and joined connectors coincide (positions within 1e-6, normals
  opposite);
- dimension checks for the key sizes.
Run: `cd /home/user/tpme && npm test --prefix plugins/modelling-parts -- src/kits/<kit>` and
`npm run typecheck --prefix plugins/modelling-parts` (must be clean; `noUnusedLocals` is on). Other kits' failures
are not yours, but do not leave yours failing.

## Look at it (GPU, required before you report)
- The modelling CLI builds parts by command. Its `dist` is shared: **wrap every build and run in the lock**:
  `flock /tmp/claude-0/s/074736167993/scratchpad/modelling-cli.lock npm run build:modelling-cli` and
  `flock /tmp/claude-0/s/074736167993/scratchpad/modelling-cli.lock npm run -s modelling -- run <cmds.json>`
  (from `/home/user/tpme`). Build after your parts change, before you export.
- One CLI session per exported GLB (bug T142: `export {objects}` still writes every object): each command file =
  the `part` commands of one assembly (`assemblyCommands`) or one part, then
  `{"op":"export","path":"<abs path>.glb","viewerConfig":false}`.
- Render on the GPU host with the ijewelOS CLI `~/.local/bin/ij` (already set up; host
  `palash-mac2-utm-mac-1-s`; `ij put <host path> < file`, `ij get <host path> > file`, `ij -t 600 --wait 3 '<cmd>'`,
  `ij job <id>`). Reuse and adapt `/home/user/threepipe/research_notes/parts-standards/sheet/` (`sheet.html`,
  `render.mjs`, README): use your own host folder `~/ij-work/kit-<kit>/` and your own port (rocket 8841, vehicle
  8842, town 8843, brick 8844). Check the page logs an ANGLE Metal renderer (never software rendering). Make: a
  parts sheet and a sheet of your preset builds. Read your images and fix what looks wrong; repeat.
- Upload the final sheets: `cd /home/user/threepipe && NODE_USE_ENV_PROXY=1 npm run -s cloud:upload -- <png>
  p/asset-factory/kits/<kit>/v1/<name>.png` (public; only your renders).

## Report back
Files written, part list with ids, presets, test counts and results (paste the summary lines), the uploaded sheet
URLs, what you checked by eye on the sheets and what still looks wrong, sources used, and anything in the core
(`connect.ts`) that got in your way (do not edit it: describe the change you want). Budget: be thorough but finish;
about 2-3 hours of work.
