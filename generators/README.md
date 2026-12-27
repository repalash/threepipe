# threepipe generators

Textures, materials and buildings made from a few parameters: noise, checkers, bricks, tiles, marble, wood, and
houses and castles from grammars. Load one into a threepipe viewer and it comes with a panel: drag a slider and the
texture, material or building is made again, live, on everything that uses it.

```typescript
const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
generators.trustedUrls.push('https://files.threepipe.org/a/<build>/') // modules run only from trusted folders

const marble = await viewer.load<IMaterial>('https://files.threepipe.org/a/<build>/material-marble.js', {
    fileExtension: 'tpgen', params: {veins: 3}, seed: 7,
})
mesh.material = marble
await generators.regenerate(marble, {params: {turbulence: 1.4}}) // the mesh follows: same material
```

Each one is a small ES module for [RuntimeGeneratorPlugin](../website/plugin/RuntimeGeneratorPlugin.md): it exports
`generator` (its name, what it makes, its parameters) and `generate`. They draw on the CPU into `DataTexture`s, so they
work in Node.js too, and the same parameters and seed always give the same pixels. Most of them tile.

## What's here

| Textures | | Materials | |
| --- | --- | --- | --- |
| `texture-noise` | Perlin, value, cellular and simplex noise, octaves, ridges, warping | `material-bricks` | bricks in recessed mortar, worn |
| `texture-checker` | a checker board | `material-tiles` | glazed tiles in rough grout |
| `texture-bricks` | bricks in mortar | `material-marble` | polished marble, veins of a sine bent by turbulence |
| `texture-tiles` | square tiles in grout | `material-wood` | a board: growth rings and grain |
| `texture-hexagons` | hexagonal tiles | `material-terrazzo` | stone chips in a polished binder |
| `texture-stripes` | stripes, across, up or diagonal | | |
| `texture-dots` | dots, in a grid or staggered | | |
| `texture-gradient` | linear or radial, two or three colours | | |

Each has presets (the panel's Presets folder): `clouds`, `cracks` and `marble` for noise, `nero` and `verde` for
marble, `walnut` for wood, and so on.

## Buildings from grammars

A grammar is a building written as rules: split the lot into a house and a garage, the house into floors, each
floor into bays, each bay into wall and window, and put a roof on top. The grammar modules build one live, with a
slider for each of its numbers (the floors, a storey's height, how ruined), the lot's size and the seed; its styles
are presets of the sliders (the panel's Presets folder):

```typescript
const hall = await viewer.load<IObject3D>('https://files.threepipe.org/a/<build>/model-grammar-parametric-hall.js', {
    fileExtension: 'tpgen', params: {Floors: 6},
})
const {generator} = await generators.module(hall.userData.generator.url)
await generators.regenerate(hall, {params: generator.presets.Grand}) // {Floors: 6}
```

| Grammars | |
| --- | --- |
| `model-home` | a home in its garden, 1100 to 2500: four styles, five more footprints, seven more roof shapes, fifteen finishes, furnished rooms, what the years add; sixteen presets (Wave house, Mansard residence, …), and `show` for a part or one piece alone |
| `model-grammar-cottage` | a first-age cottage in its yard: a timber frame on a stone plinth, a plank door, shuttered windows, a thatched roof, a sooty stone chimney; a fence, a woodpile, barrels, a well, grass, a tree and a shrub; of generated pieces and catalog materials, weathered; Wear, Grass |
| `model-grammar-house` | a family of first-age houses: the seed picks the plan (rectangle, outshut, L, T, side annex), the storeys (1, 1½ with dormers, 2, jettied), the roof (gable, hip, half-hip, saltbox; thatch, old thatch, shingles, turf), the walls (timber frame with lime, ochre, rose or blue plaster or brick, stone, logs; braces, studs, crosses), the door, porch and chimneys, the windows and the yard; Wealth, Culture (Lowland, Northern, Southern presets) |
| `model-grammar-ruins` | a ruined temple compound: broken walls, a colonnade, a well or an apse, rubble; Fresh or Ancient |
| `model-grammar-facade-street` | a row of town houses, each its own width, floors, colour and roof; Old town or Modern |
| `model-grammar-facade-street-kit` | the same street with Kenney's windows and doors (CC0, from the catalog) |
| `model-grammar-detailed-villa` | a modern villa with a garage, a deck and a gable roof |
| `model-grammar-medieval-castle` | a castle of curtain walls, towers, wings around a courtyard and a keep |
| `model-grammar-parametric-hall` | a civic hall: a colonnade, windows of one style, its Modest and Grand styles |
| `model-grammar-simple-building` | the classic: a shop front, two floors of windows, a roof |
| `model-grammar-rts-*` | Gablecrown's sixteen buildings ([examples/grammar-rts](../examples/grammar-rts/GRAMMARS.md)): each through four ages (timber and thatch; stone footings and tile; two storeys, glazing and banners; cut stone, slate, towers and gilding) with the game's Age, Level, Wear, Wealth, Culture and Stone; flags in the owner's colour (`Banner`), panes that light at night (`Glass`), smoke vents (`SmokeCap`) |
| `model-grammar-rts-hall` | the Hearthhall: a longhouse with crossed horns and a fire pit in a palisade, then a stone footing, porch and bell post, a two-storey hall with a bell turret and banners, an ashlar hall with a clock tower, a copper spire and a fountain; Level (wings) |
| `model-grammar-rts-house` | the Homestead: house.cga's family of plans, storeys, roofs and walls through the ages (thatch and turf; a stone plinth and tiles; two storeys, glazing, window boxes and painted doors; stone, slate, a walled garden and finials); Level (a bigger plan, wings, a busier yard) |
| `model-grammar-rts-farm` | the Field: tilled ridges and a crop by Growth (bare, green, golden with a hay rick and stooks), a scarecrow; wattle, rails, then a dry-stone wall and an irrigation ditch |
| `model-grammar-rts-granary` | the Granary: a timber granary on staddle stones, a stone granary, a stone tower windmill, a brick mill house beside a brick windmill |
| `model-grammar-rts-market` | the Market: stalls under awnings round a square (more by Age and Level), a covered market hall on posts, then a stone arcade hall with a cupola and a market cross |
| `model-grammar-rts-lumber` | the Sawpit: an open shed over log piles, a saw pit, a gantry crane, a stone-and-timber saw house |
| `model-grammar-rts-quarry` | the Quarry Lodge: a hut, a stone lodge with a chimney, an upper storey, cut stone; heaps, then dressed blocks, a derrick, a jib crane on a cart track, a winch house |
| `model-grammar-rts-smithy` | the Forge: open-fronted under a canopy, glowing hearths, chimneys, an anvil, a quench trough, spear racks; wattle, brick, two storeys, a cut-stone guild forge |
| `model-grammar-rts-barracks` | the Muster Yard: a barrack hall behind a training yard of straw dummies and spear racks; palisade, stone footing, a stone wall and gate arch, a battlemented hall with a corner tower |
| `model-grammar-rts-range` | the Fletchery: an open shed with bow racks facing straw targets before an earth bank; a fletcher's house, a cut-stone gallery |
| `model-grammar-rts-stable` | the Paddock: a gable-front barn beside a fenced paddock of troughs and hay racks; a stall block, cut stone with clock and weather-vane cupolas |
| `model-grammar-rts-workshop` | the Siegeworks: a tall-gabled shed over a half-built engine, beam stacks, a crane; a walled hall and a gantry, a cut-stone siege hall |
| `model-grammar-rts-tower` | the Watchtower: timber on braced legs, a stone base with a timber top, a crenellated tower with a hoarding, a round tower with a slate cone |
| `model-grammar-rts-wall` | a wall tile (2 m) with an arm to each linked side (N E S W attrs): pointed stakes, then stone with a walk and merlons, a capped pillar |
| `model-grammar-rts-gate` | the Gate (6 × 2 m): towers either side of an open passage; palisade towers, then a stone gatehouse with a raised portcullis |
| `model-grammar-rts-monument` | the Lantern Spire: a stepped plinth with obelisks and braziers, a buttressed tower of stages, a glass lantern under a gilded roof; Level (its stages, 31 to 37 m) |
| `model-grammar` | any grammar: its text and its registry (materials and meshes) are parameters |

The language is the CGA dialect of [symbios-shape](https://github.com/TheJanusStream/symbios-shape) (MIT,
TheJanusStream), ported to TypeScript in `src/lib/grammar`. The cottage, the ruins and the street are threepipe's;
the villa, castle, hall and simple building are its and [bevy_symbios_shape](https://github.com/TheJanusStream/bevy_symbios_shape)'s
examples (MIT, TheJanusStream), with their colours.

The cottage is built of pieces made for each part's size (planks, stone courses, timber frames, thatch, logs, grass
tufts: below) with Poly Haven's materials (CC0, copied to the catalog), each at its real-world size: `rough_wood`
(timber, door, shutters, fence, logs; 0.5 m), `weathered_planks` (the barrels' staves; 2 m), `white_plaster_02`
(plaster; 1 m), `clay_plaster` (worn panels; 2 m), `rock_boulder_dry` (plinth, chimney, well; 1.8 m), `reed_roof_03`
(thatch; 2.5 m), `thatch_roof_angled` (old thatch; 0.54 m), `cobblestone_floor_08` (the path; 2 m), `sparse_grass`
(2 m), `dirt_floor` (earth; 2.07 m); `sharetextures/dark-olive-slate` the chimney's cap. For the tile roofs of later
ages the catalog has `poly-haven/clay_roof_tiles_02` (2.5 m). The tree and shrub are treegen's (`treegen/post-oak-young`,
`treegen/american-elderberry`, their LOD1; MIT, SamG-Coder).

<details>
<summary>For developers: building, the noise, adding a generator</summary>

- `npm run build:generators` compiles `generators/src` to plain ES modules in `generators/dist` (tsc, no bundler: a
  module imports only its own `lib/`, and gets threepipe from the app as `ctx.provided.threepipe`). It reads threepipe's
  types from the core's build (`lib/index.d.ts`: `npm run build` first).
- For the catalog, a build goes to an `a/` folder with each module pinned by its sha256, as the model generators are
  (scripts/sample-assets, `patch-generators`). The catalog page's texture and material viewers don't run generators
  yet: that's the next step.
- **The noise** (`src/lib/noise.ts`) is ported, not invented: classic gradient noise and its periodic form from Stefan
  Gustavson's `noise1234.c` (`noise2`, `pnoise2`; public domain), simplex from his `simplexnoise1234.c` (`snoise2`;
  public domain), cellular noise from webgl-noise's `cellular2D.glsl` (Gustavson, MIT). The seed shuffles the
  permutation table, or moves the cells. Marble is Ken Perlin's `sin(x + turbulence)` (An Image Synthesizer, 1985).
- **Tiling**: a periodic noise repeats every whole number of cells, so `scale` and `lacunarity` are whole numbers.
  Simplex noise has no periodic form in 2D: a simplex texture doesn't tile.
- **Normal maps** are in OpenGL's convention (three.js's), from the height by central differences; a DataTexture is
  not flipped, so row 0 is v = 0.
- **Grammars** are in `grammars/`: `<name>.cga`, the text (one statement per line, or over several: a line that starts
  with white space, `|`, `}` or `)`, or inside a `/* … */` comment, continues one; comments are `//` and `/* … */`,
  over lines too), and `<name>.json`, its registry: `{materials: {<id>: {color, roughness, metalness, opacity} |
  {catalog, url, scale?, rotate?, tint?, color?}}, meshes: {<id>: 'stretch' | 'round'}, roundSegments,
  defaultMaterial, pieces: {<id>: {url, fit?, rotate?, size?, offset?, key?} | {gen, depth?, variants?, …}}}` (a
  material id is a `Mat("…")` of the text, a mesh id an `I("…")`; a 'stretch' mesh gets UVs once per face, a 'round'
  one an elliptical prism; a piece draws the mesh id as a model file of the catalog, an https URL on
  files.threepipe.org, or as a generated piece, below; a catalog material is below too). Comment lines describe the module: `// @label`, `// @doc`, `// @credit`,
  `// @lot 20 x 16` (the lot's default size, else 16 x 16), `// @seed 99`, `// @root Lot`, and `// @param Floors
  2..12 step 1 "Floors"` (an attr's range and label; without one, from a quarter to four times its value, whole steps
  from 1 for a whole number). `// @param width 20..80` and `// @param depth 16..64` are the lot sliders' ranges (else
  a quarter to four times the lot): set them where the grammar's fixed sizes need a smallest lot. A default outside
  its range is an error, and a unit test derives every module at each slider's min and max (the lot at both mins and
  both maxes too) on two seeds: a range must derive everywhere. Any other `// @word` comment is an error (a misspelt directive fails the build, not
  silently). Each style is a preset: the values of every attr (the declared ones, then the style's, through its
  `extends`); a style may set only attrs. The module gives every attr to the interpreter from its slider and selects
  no style: a preset is the style, applied to the sliders.
  `npm run build:generators` writes `dist/model-grammar-<name>.js` for each (a few lines: `grammarModule(text,
  registry, {name})`) after tsc, and `dist/grammars.json`; a grammar that does not parse fails the build. The
  examples' materials are colours (their Bevy textures are not ported).
  A family of buildings (house.cga) makes each choice once a house: `Pick("key") { 10% Choice(0.05) | … | 10%
  Choice(0.95) }` gives every part that asks the key the same bucket u, and the rule's guards turn u, `Wealth` and
  `Culture` into the option (so Wealth and culture shift the odds and the house stays coherent). Each choice's
  `Label` goes on pieces no later choice labels (a shape has one label: a later one replaces it), so a model's labels
  name the house's options (the tests count them).
  A grammar adapts to wide slider ranges by its rules, not by stretching: the cottage's and the house's footprint is a
  part of the lot clamped between a small building and a long one (and never more than leaves room for its steps or
  porch); the plans that need room (an L, a T, an annex, an outshut) are picked only where they fit, else the
  rectangle; bays, windows, dormers and chimneys are counted by length; a yard piece needs its own size (a tree its
  crown's room) or is meadow; and beyond the pieces by the house a big yard is a field of about 6 m cells (beds, pens,
  haystacks, trees), a big meadow cells of 8 m (one scatter places at most 1,024). A cottage's wall over 3.6 m is two
  framed tiers with a loft's beam between; on a lot deeper than wide its ridge runs back. The slider test
  (tests/unit/grammar/grammar-modules.test.ts) derives every module at each parameter's ends, the lot's four corners
  alone and with every other parameter at either end, on three seeds.
  Two things of the dialect (upstream's, kept): `||` inside `when(…)` breaks a rule (its variants are split on `|`): write
  `max(a, b)` (comparisons give 1 or 0); and a Split whose floating slots get no room fails (`~1` of size 0 is an
  error), so a fixed slot next to floats is at most a part of the scope (`min(h, scope.y * 0.9)`).
  A rule's arguments are evaluated where the rule is called, before its shapes exist: in `Repeat(X, 2) { Bay(split.i) }`
  every tile gets its parent's `split.i`. Read a tile's index in the tile's own rule and pass it on from there
  (`Bay --> Split(X) { 0.2: Post | ~1: Body(split.i, split.n) }`), as the cottage does.
- **Polygon lots** (`src/lib/grammar/footprint.ts`, `roof-footprint.ts`, `skeleton.ts`, threepipe's own, not in
  symbios-shape): a lot can be a drawn polygon instead of a rectangle. The modules' `footprint` parameter is JSON
  `[[x, z], …]` in metres (either winding; empty is the width × depth rectangle); the lot is then the polygon, its
  bounds the width and depth, and the object stands where the points are (not centred). In code,
  `interpreter.derive(scopeFromFootprint(points), 'Lot')`. The scope carries the polygon (`Scope.footprint`,
  normalized like the `Polygon` profile, so `Size` and `Scale` stretch it) and the ops follow it: `Extrude` makes the
  prism; `Comp(Faces)` gives `Top` and `Bottom` as footprints (so `Top: RoofTop` with `RoofTop --> Roof(Hip, 30)`
  works) and a side per edge, a wall face like a box's (`Front`, `Back`, `Left`, `Right` by the nearest direction,
  `Side` all, `split.i` the edge); `Split(X|Z)`, `Repeat` and `SplitArea` clip the polygon to each slot (a slot
  through two arms gets two pieces, an empty one none); `Offset(-d)` insets by the straight skeleton (`Inside`, none
  when it collapses; `Border` a strip per edge) and `Offset(+d)` outsets by the miter; `Roof` builds hips, valleys,
  gables (where a wing's end allows one), mansards, sheds and flat roofs over any simple polygon from its straight
  skeleton (a port of kendzi-straight-skeleton, by way of StraightSkeletonNet and straight-skeleton 1.x: BSD-3,
  Apache-2.0, MIT); a terminal meshes as the polygon's prism. A box lot is as before (a rectangle's `Offset` on the
  lot itself still needs a face, as upstream).
- **Kit pieces** (`src/lib/grammar/pieces.ts`): bevy_symbios_shape places a registered scene with the terminal's
  transform alone (the scope's centroid, rotation, and its size as the scale), assuming the scene is unit-scale, as
  its own meshes are (the unit box [−0.5, 0.5]³). A piece's model is put into that box: `stretch` (the default) maps
  its bounding box onto it, axis by axis; `fit` scales it uniformly to the largest size inside the scope (a face's
  depth of 0 keeps the piece's own); `tile` repeats it along the scope's X at its proportions. `rotate` (degrees
  about Y) turns a piece to face +Z, a face's outward normal, first; `size` gives its proportions, `offset` moves it
  in fractions of the scope, `key` names the catalog asset (credits, relations). A module loads each piece once per
  viewer (`viewer.import`) and draws it as one InstancedMesh per mesh of the piece over all its placements, with the
  piece's own materials. Kenney's kits are CC0 with a shared colour atlas next to each GLB (`Textures/colormap.png`),
  their pieces Y up with the pivot at the bottom centre; Modular Buildings' face +Z (its windows' and doors' boxes
  are mapped whole, so the pivot does not matter), the Building Kit's walls face ±X (`rotate: 90` or `-90`).
- **Generated pieces** (`src/lib/grammar/pieces-*.ts`, threepipe's own code): a registry piece `{gen: <name>, …its
  parameters}` draws its mesh id with a mesh made for each terminal's size, in metres, so it fits its scope exactly
  instead of a unit mesh stretched to it: placed with the terminal's rotation and translation. An axis of size 0 (a
  face of `Comp(Faces)` or a roof's slope) takes the piece's `depth`, outward along the face's normal. The
  generators (metres; `segments` 1 is a chamfer, 2 and up a round bevel):

  | `gen` | builds | parameters (defaults) |
  | --- | --- | --- |
  | `bevel` | a box with bevelled edges: beams, posts, slabs, steps, a ridge roll | `radius` 0.02, `segments` 2 |
  | `planks` | boards side by side, each a bevelled box, set back, shortened and leaned a little at random; a backing board behind the gaps | `axis` 'y' (or 'x'), `width` 0.16, `gap` 0.006, `bevel` 0.005, `segments` 2, `jitterDepth` 0.006, `jitterLength` 0.015, `jitterTilt` 0.004, `backing` 0.3 (of the depth) |
  | `stones` | courses of stones of random lengths, staggered, bevelled, set back at random; a mortar block behind the joints | `course` 0.28, `lengthMin` 0.3, `lengthMax` 0.6, `gap` 0.012, `bevel` 0.025, `segments` 2, `jitter` 0.015, `mortar` 0.02 |
  | `tiles` | rows of overlapping tiles up a slope (X the eave, Y up the slope), every other row shifted half a tile, each lying on the row below; a deck behind | `width` 0.22, `length` 0.32, `overlap` 0.45, `thickness` 0.018, `gap` 0.004, `bevel` 0.003, `segments` 1, `jitter` 0.006 |
  | `thatch` | one mass with a slight layering: layers up a slope, each a round-bevelled strip the eave's width standing off the layer below by a little, its lower edge wavering (smooth noise), the eave's layer thicker with a round nose, the texture running on across the layers; a deck behind | `layer` 0.4, `length` 0.9, `thickness` 0.16, `ragged` 0.12 (at most a tenth of `wave`), `lift` 0.3 (of the thickness), `eave` 1.5, `wave` 1, `bevel` 0.07, `segments` 3 |
  | `frame` | a timber frame on a wall: sill, plate, posts by `spacing`, rails, braces in the end bays (or every bay, crossed, none), each timber set back at random | `post` 0.16, `beam` 0.15, `spacing` 1.2, `rails` 1, `braces` 'ends' ('none', 'all', 'cross'), `brace` 0.12, `bevel` 0.012, `segments` 2, `sill` 1, `plate` 1, `posts` 1, `lean` 'out' ('left', 'right'), `jitter` 0.004 |
  | `post` | a round post or column along Y filling the box (an ellipse in a box that is not square), tapered, with flutes, or bulging (a barrel); along X or Z (a wheel) | `segments` 12, `taper` 0, `flutes` 0, `fluteDepth` 0.12, `bulge` 0, `axis` 'y' |
  | `logs` | a woodpile: round logs along Z (or X) in settled rows, each a little thinner and shorter at random | `radius` 0.08, `axis` 'z', `jitter` 0.15, `jitterLength` 0.05, `segments` 9 |
  | `tuft` | a grass tuft: tapered blades leaning out and bending, double-sided | `blades` 14, `width` 0.08, `lean` 0.5 |

  Each also takes `depth` (its thickness on a face; per generator 0.04 to 0.5) and `variants` (4). UVs are metres,
  each face projected on its plane, `u` along the piece's grain (a plank's length, a post's height); tangents by
  mikktspace. A mesh depends on its size, so for instancing they are shared by (generator, parameters, size rounded
  to 1 cm, seed bucket): the instance's scale is the size over the rounded size (within half a centimetre of 1;
  sides under 5 cm are not rounded); the seed is a hash of the mesh id and the terminal's position (to 1 cm, so it
  stays while other parts change), its bucket that seed modulo `variants`: a few variants per size, neighbours
  differ and equal parts share a mesh. A module keeps the meshes across builds (up to 4,000, then starts again).
  Faces nothing can see are left out (a tile's back on the deck, a row's top under the next). On a face that is not
  a rectangle (a hip's triangles and trapezoids, a half-hip's hexagon: the terminal's face profile), a piece is
  clipped to the outline: each height of its rectangle is mapped onto the outline's width there (normals exact,
  UVs taken after the map, so a texture is not squeezed), and tiles count their columns by the width of their row.
  Thatch and tiles follow a hip's outline well; planks and stones on a triangle are squeezed to its apex, not cut.
  A `bevel` piece's texture is offset by its seed (equal panels do not show the same patch).
- **Weathering** (`src/lib/grammar/weather.ts`): a material of the registry (plain or from the catalog) may have
  `weather: {grime, grimeHeight, grimeColor, damp, dampHeight, soot, sootFrom, sootColor, edges, vary, varyScale,
  ground, noise}`
  (strengths 0 to 1, heights in metres): darker and rougher near the ground fading by `grimeHeight`, a damp band below
  `dampHeight` with a wavering edge, soot on the tops of pieces from `sootFrom` of their height, worn edges lighter on
  the bevels, and `vary`: a large-scale variation of the colour (noise every `varyScale` metres, 3 by default: a
  second, macro scale that breaks a texture's visible repeats on walls and roofs). The module registers it on the material as a threepipe material extension (its uniforms that
  material's). It reads the fragment's world height (above `ground`, default 0: the lot) and two numbers per vertex of a
  generated piece, the attribute `weather`: the vertex's place in a bevel band (0 on a flat face, 1 at the bevel's
  middle) and its height in the piece (0 to 1). So it holds under instancing (one mesh at many heights), needs no
  texture of its own (a grime or AO map would be per mesh and end the sharing), and costs a few instructions and a
  value noise a fragment. Bevy's meshes and kit pieces get zeros: grime and damp only. A unit test compiles it
  (tests/unit/grammar/weather-compile.test.ts: three's physical material extended as threepipe does, built in
  headless Chromium's software GL, a mesh and an InstancedMesh).
- **Catalog materials**: `{catalog: '<source>/<name>', url: '<its .pmat, or a model whose first material it is, on
  files.threepipe.org>', scale?, rotate?, tint?, color?, weather?}`. `scale` is the catalog row's
  `metadata.dimensions` (a Poly Haven set's real-world size, mm) in metres. A module loads each file once per viewer
  (`viewer.import`), and makes, per scale, turn and tint, a clone whose textures (clones sharing their images)
  repeat every `scale` metres (the UVs are metres, Bevy's and the generated pieces'), turned by `rotate` degrees, its
  colour multiplied by `tint`; the loaded material stays as it is. `color` is its plain colour where the file is not
  loaded (a view of colours only, as the grammar explorer). The catalog's materials on files.threepipe.org are
  ShareTextures', cgbookcase's, physically-based's and the Poly Haven sets copied there (`.pmat`, CC0;
  scripts/sample-assets `poly-haven-materials-copied`); the other Poly Haven and ambientCG ones are on their own hosts,
  not allowed here.
- **A new generator**: copy one of the same kind, keep `output`, give it a `name` (its file's), parameters with
  `default`, `min`, `max`, `step` and `doc`, and add it to the tests (tests/unit/generators-package.test.ts).

</details>
