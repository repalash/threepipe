# Props sets 1 to 3 (shared props, building kit, street furniture): open items (2026-12-16)

Twelve props (demos/props-set, spec props-set.spec.md) are built, checked and ready for the catalog. What is left, in order.

## 1. Write the catalog rows (needs the admin token)

The GLBs, previews and `catalog.json` are uploaded and checked (`insert --remote`: 130 URLs, 12 rows `ok`). From a
`master` checkout:

```bash
mkdir -p tmp/props-set-cat && curl -fsS -o tmp/props-set-cat/catalog.json https://files.threepipe.org/p/props-set/catalog.json
npm run assets -- insert --out tmp/props-set-cat --remote --token-file <.prod.vars> --apply --purge
```

Then set the 12 inventory assets to `done` with their model names (`npm run assets:inventory -- pull`, edit, `check`,
`push`): pallet → pallet, traffic-cone → traffic_cone, bollard → bollard, speed-bump → speed_bump, gas-cylinder →
gas_cylinder, cardboard-box → cardboard_box, road-barrier (jersey) → jersey_barrier, guard-rail → guard_rail,
wheelie-bin → wheelie_bin, dumpster → dumpster, shipping-container → shipping_container, suitcase → suitcase.

## 2. Where the code goes

For now on PR 313's branch (Palash, 2026-12-16: "same pr for now"). It belongs elsewhere:
- `demos/props-set/` and `demos/eurorack-vco/` run on the modelling stack (`modelling-editor`: mesh-kernel, modelling,
  modelling-parts, modelling-cli): they move with it when it lands.
- `scripts/sample-assets/lists/props-set.json` belongs on `master`, next to the other lists.
- `demos/props-set/catalog.mjs` needs `@gltf-transform/core` and `@gltf-transform/functions` 4.2.0 as dev dependencies
  of the modelling stack's package.json.

## 3. A fix for the modelling plugin (not on this branch)

Landed on `modelling-editor` as 5ed2a0be (2026-12-18); without it the bolt and nail heads fail "closed and outward".

`measure` with `mode: topology` rounds area and volume to 1e-5, so a metre-scale part under 1e-5 m³ (a 7 mm nail head)
reads as volume 0 and fails "closed and outward". Fix, made locally on `modelling-editor`, to land with the stack:

```diff
+function roundSig(n: number): number {
+    return n === 0 || !Number.isFinite(n) ? n : Number(n.toPrecision(6))
+}
-        area: round(m.area), volume: round(m.volume),
+        area: roundSig(m.area), volume: roundSig(m.volume),
```
(plugins/modelling/src/commands/checks.ts, `summariseMeasure`)

## 4. Live generators

The rows have the GLBs only (no `generator` tag). When the modelling stack is merged, each builder becomes a generator
module (tpgen) with its params, pinned by hash like the props library's (`assets -- patch-generators`).

## 5. Gaps

- No Safari videos with alpha (`video-*-alpha.mov`): the render ran without `--hevc-host`. Run `assets -- hevc-batch` on a
  Mac with Swift.
- Facet vocabulary (scripts/sample-assets/facets.mjs) has no `material:plastic` or `material:rubber`, and no container
  category: the cone, bin, bump and suitcase have no material facet; the shipping container is `category:structure`.
- Materials are flat colours: no textures, wear, labels or wood grain.
- No photo comparisons: checks are against the standards' numbers.
- The container doors are checked to 180°, not the fold back (~270°): the hinge offset is chosen.

## 6. GPU host (palash-mac2-utm-mac-1-s) set-up made for the render

`~/ij-work/tp-master` (a shallow clone of master with `npm ci`) and `~/ij-work/ffenv` (a Python venv with
`imageio-ffmpeg`: ffmpeg 7.1 with libx264 and libvpx; Homebrew is not allowed for that user). The render command:
`npm run assets -- render --out <out> --page http://127.0.0.1:8805 --browser launch --pw ~/threepipe-catalog --ffmpeg <venv ffmpeg> --video-sizes 512,1024`
(`~/ij-work/render-props.sh`).

## 7. Set 2, the building kit: the same steps

Seventeen kit pieces and the kit house (demos/props-set, kit-set.spec.md; `node demos/props-set/kit/house.mjs`) are
built, checked and uploaded to `https://files.threepipe.org/p/kit-set/v2/` (the first upload at `p/kit-set/` is stale:
delete it). The rows (`scripts/sample-assets/lists/kit-set.json`):

```bash
mkdir -p tmp/kit-set-cat && curl -fsS -o tmp/kit-set-cat/catalog.json https://files.threepipe.org/p/kit-set/v2/catalog.json
npm run assets -- insert --out tmp/kit-set-cat --remote --token-file <.prod.vars> --apply --purge
```

Kit gaps found by the kit house and the renders (to do):
- A corner piece: the house works only with the side walls running past the ends of the front and back walls.
- The kit house is not linked to its pieces in the catalog (`uses` links): manifestRows links only a gallery page.
- Overwriting a p/ file serves the old copy from the CDN: version the path (v2/) or add a purge for p/ files.

## 8. Set 3, street furniture: the same steps

Twelve street props (demos/props-set, street-set.spec.md, its section 4 has the measured numbers) are built, checked and
uploaded to `https://files.threepipe.org/p/street-set/v1/`. The rows (`scripts/sample-assets/lists/street-set.json`):

```bash
mkdir -p tmp/street-set-cat && curl -fsS -o tmp/street-set-cat/catalog.json https://files.threepipe.org/p/street-set/v1/catalog.json
npm run assets -- insert --out tmp/street-set-cat --remote --token-file <.prod.vars> --apply --purge
```

Then the inventory: floodlight, string lights, fuel pump, flagpole, picnic table, vending machine, scaffolding,
construction fence, mailbox, bike rack, bus shelter, street name sign → `done` with their catalog names
(floodlight_mast, string_lights, fuel_dispenser, flagpole, picnic_table, vending_machine, scaffold_bay,
construction_fence, mailbox, bike_rack, bus_shelter, street_name_sign).

Street gaps (to do):
- The street sign has no legend: `decal` rasterises its SVG text in a browser only, and the props are built in Node.
  Build the sign's LOD 0 in a browser session (modelling-cli `--browser`), or give the Node session a rasteriser.
- The scaffold bay does not stack: a lift on a lift needs the bay without its guardrail lift (a param).
- The fence's tiling unit has one foot: a run needs one more at its start (a param, or a separate foot item).
- Changes made to the props-set tools for this set: `b.tile.shared` (parts two tiles share, checked to coincide),
  `meta.originPart` (a prop placed by one part, the flagpole by its pole), `spline` (Catmull-Rom paths for hoses), and
  `add()` now throws on a slot missing from SLOTS (the vending machine's red cans rendered uncoloured until then).
- The GPU host fetches p/ files through the CDN, which caches them for 60 s: a render started right after an upload
  can use the previous views list (it did once here). Wait a minute, or upload each render's files under a new path.
