# Gablecrown's buildings on the shared architecture system: a plan

The shared architecture system is being built elsewhere (one building definition, a shared grammar, LODs from city
to close-up). It is meant to publish RuntimeGeneratorPlugin modules on threepipe's grammar engine, with RTS hooks.
Until it is out, the game keeps its rts-* grammars. This plan is what the switch needs.

## What the game asks of a building module today (view/buildings.ts, sim/world.ts `grammarParams`)

- **Loading:** a `.js` module that `viewer.import(url, {fileExtension: 'tpgen', params, seed})` loads. Rebuilds go
  through `RuntimeGeneratorPlugin.regenerate(object, {params})`.
- **Params:**
  - `width` and `depth` (the lot in metres), `Age` 0-3, `Level`, `Wear` 0-1 (in sixths), `Wealth`, `Culture`, `Stone`
    (in quarters), `Grass`.
  - A field's `Growth`; a wall's links `N E S W`.
  - A drawn lot's `footprint` (a JSON polygon) and `Drawn` 1.
- **What the game reads back:**
  - Meshes, possibly instanced; materials named by role, e.g. `Glass` (lit at night), `Tuft`/`Crop` (no shadow).
  - The `SmokeCap` mesh id (where smoke rises).
  - The object's height (how far construction has risen).
- **Done by the game, not the grammar:**
  - Construction progress: a reveal by height.
  - Owner colour: the team tint is set on the materials (`_material(material, owner)`).
  - Damage: through `Wear`.
  - The far LOD: one box per piece (`_farOf`).

## What the shared system should provide (asked for)

1. **The same loading contract:** the params above, or a documented mapping. The game sends its sim values and
   maps them if names differ.
2. **RTS hooks as params:**
   - `progress` 0-1, so a site can show scaffolding instead of a height reveal.
   - `damage` 0-1, apart from wear: cracks, missing tiles, fire scars.
   - `owner` colour as a param, so banners and trims are part of the model.
   - `footprintTiles` (w × h in 2 m tiles) with a lot inset.
   - Families: civic (hall, house, granary, market), military (barracks, range, stable, workshop, tower, walls and
     gates), works (farm, lumber, quarry).
3. **LODs from the module,** not the game's boxes. A city LOD (silhouette and roof colour, under 300 triangles) and
   a mid LOD. The game picks one by camera distance; its batching works per material and geometry.
4. **Stable rebuilds:**
   - Small param changes (wear, wealth, growth) must keep the geometry's layout, so the game can swap in place.
   - Pieces must not be coplanar (no z-fighting at RTS distances).
   - The same seed and params must give the same model.

## The switch

1. Map each `BUILDINGS[type].grammar` to the new module's URL and its params (sim/defs.ts, view/buildings.ts
   `paramsOf`). Keep the rts-* modules as the fallback when a type is missing.
2. Replace the height reveal with the module's `progress`, when it has one.
3. Replace `_farOf` with the module's city LOD.
4. Checks:
   - tools/visual.mjs before and after: flicker, pops, fps, draw calls, triangles.
   - The grammar-rts unit tests (each type builds at each age, under a triangle budget).
   - The e2e.

## Until then

Raise the rts-* grammars toward the house project's detail (s/meadow-eras-01: plinths, framed openings, eaves, ridge
pieces, weathering), one family at a time, measured with tools/visual.mjs.
