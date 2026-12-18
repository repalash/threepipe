# The workflow on the modelling stack: commands

What sets 1-3 (shared props, building kit, street furniture, 2026-12-16) ran. The modelling stack is on branch
`modelling-editor` until it lands on master (the mesh kernel first, PR #357), so the builders run in a checkout of it.

## Set up

```bash
git fetch origin modelling-editor && git worktree add ../tpme origin/modelling-editor   # cloud sessions: a second clone
cd ../tpme && npm ci && npm run build:modelling-cli                                       # builds plugins/modelling-cli/dist/cli.mjs
cp -r <this checkout>/demos/props-set demos/                                              # the builders, until they move with the stack
```

`run.mjs` calls `plugins/modelling-cli/dist/cli.mjs` (the `npm run modelling` CLI) in Node: no browser, no GPU.

## Standard parts

Lumber, tubes, bent rails, posts, frames, fasteners, hinges, handles, knobs, glass, legs and feet are parts of
`@threepipe/modelling-parts` (metres, sizes by name: `"2x6"`, `"M8"`, `"48.3x3.2"`, `"IPE 160"`; its README lists them).
In a builder: `b.part(name, slot, type, params, {position, rotation})`, and `b.board(name, slot, min, max)` for a board
filling a box (length on the longest axis, eased edges at LOD 0). Use a part instead of hand-built boxes and sweeps:
the picnic table's 14 boards and the bike rack's hoop moved to parts with identical check numbers.

## Build and check one model

```bash
node demos/props-set/run.mjs <id> [--lods 0,1,2] [--out tmp/props-set]
```

Writes `<out>/<id>/<id>-lod<n>.glb`, `cmds-lod<n>.json`, `result-lod<n>.json` and `check-report.md`. It scores what
the builder declared: envelope, landmarks, section widths, contacts, gaps, openings, motion clearance, tiling, closed
and outward parts, real mesh intersections for every pair whose boxes overlap (allowed touches listed with a reason),
triangle budget per LOD. A failing check prints its numbers in mm.

After a change to `lib.mjs` or `run.mjs`, run every earlier model again: their results must stay the same.

## Look (GPU host)

Never software rendering. The ijewelOS host `palash-mac2-utm-mac-1-s` (`~/.local/bin/ij`; host jobs with
`ij -t 900 --wait 3 'bash -lc "…"'`, files with `ij put` / `ij get`) renders in Chromium on ANGLE Metal. Make a sheet
per model (front, side, top, three-quarter, close-ups of the junctions) and a set scene with a 1.8 m figure for scale.

## Export and catalog

```bash
node demos/props-set/catalog.mjs --set <props|kit|street> [--out tmp/<set>-set-catalog]
npm run cloud:upload -- tmp/<set>-set-catalog p/<set>-set/v<n>/
```

Each GLB is one LOD: a root `<name>_lod<n>`, one mesh per material slot, moving parts as child nodes at their pivots
(`extras.axis`, `extras.limits`), collision boxes in the root's extras; the modelling plugin's own glTF extensions are
left out. Then, from a `master` checkout:

```bash
npm run assets -- render --out <out> --page <dev server> --video-sizes 512,1024       # previews, on the GPU host
npm run cloud:upload -- <out>/p/samples p/samples/
npm run assets -- insert --out <out> --remote --token-file <.prod.vars>                # dry run; --apply needs the admin token
```

Finally set the assets to `done` in the inventory with their model names (`npm run assets:inventory -- pull`, edit,
`check`, `push --note "…"`).

## Known limits (2026-12-16)

- Flat colours only: no textures, wear, labels or wood grain.
- Text (sign legends) needs a browser session: the builds run in Node.
- No photo comparisons yet: checks are against the standards' numbers.
- Not live generators yet: each builder becomes a generator module once the stack lands.
- `measure` rounds area and volume to 1e-5 m³: a 7 mm part reads as volume 0 (fix in `issues/open/props-set-catalog.md`).
