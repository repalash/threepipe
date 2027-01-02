# threepipe generators

Textures, materials and things made from a few parameters: noise, checkers, bricks, tiles, marble, wood, and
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

## Things from grammars

A grammar is a thing written as rules: a chair into legs, a seat and a back, the back into posts and slats; a lot into a
house and a garden, the house into floors, each floor into bays. The grammar modules build one live, with a slider for each
of its numbers (the floors, the boosters, how ruined), the plot's size and the seed; its styles are presets of the sliders
(the panel's Presets folder). How to write one: [the guide](https://threepipe.org/guide/grammars).

```typescript
const hall = await viewer.load<IObject3D>('https://files.threepipe.org/a/<build>/model-grammar-parametric-hall.js', {
    fileExtension: 'tpgen', params: {Floors: 6},
})
const {generator} = await generators.module(hall.userData.generator.url)
await generators.regenerate(hall, {params: generator.presets.Grand}) // {Floors: 6}
```

| Grammars | |
| --- | --- |
| `model-grammar-chair` | a wooden chair; wide it is a bench, high a bar stool, without its back a stool |
| `model-grammar-rocket` | a rocket on its pad: tanks, boosters and fins as many as you like, a tower with an arm to the cabin |
| `model-grammar-ruins` | ruins of cut stone in five plans: a hall, an arcade by a pool, a shrine, a temple, a theatre |
| `model-grammar-cottage` | a thatched timber cottage with its yard, fence and well |
| `model-grammar-house` | a family of houses, of one or two storeys and a wing, each with its yard |
| `model-grammar-facade-street` | a row of town houses, each its own width, floors, colour and roof; Old town or Modern |
| `model-grammar-facade-street-kit` | the same street with Kenney's windows and doors (CC0, from the catalog) |
| `model-grammar-detailed-villa` | a modern villa with a garage, a deck and a gable roof |
| `model-grammar-medieval-castle` | a castle of curtain walls, towers, wings around a courtyard and a keep |
| `model-grammar-parametric-hall` | a civic hall: a colonnade, windows of one style, its Modest and Grand styles |
| `model-grammar-simple-building` | the classic: a shop front, two floors of windows, a roof |
| `model-grammar` | any grammar: its text and its registry (materials and pieces) are parameters |

The language is the CGA dialect of [symbios-shape](https://github.com/TheJanusStream/symbios-shape) (MIT,
TheJanusStream), ported to TypeScript in `src/lib/grammar`. The first seven are threepipe's; the villa,
castle, hall and simple building are its and [bevy_symbios_shape](https://github.com/TheJanusStream/bevy_symbios_shape)'s
examples (MIT, TheJanusStream), with their colours.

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
  over lines too), and `<name>.json`, its registry: `{materials: {<id>: {color:
  '#rrggbb', roughness, metalness, opacity}}, meshes: {<id>: 'stretch' | 'round'}, roundSegments, defaultMaterial,
  pieces: {<id>: {url, fit?, rotate?, size?, offset?, key?}}}` (a material id is a `Mat("…")` of the text, a mesh id
  an `I("…")`; a 'stretch' mesh gets UVs once per face, a 'round' one an elliptical prism; a piece draws the mesh id
  as a model file of the catalog, an https URL on files.threepipe.org). Comment lines describe the module: `// @label`, `// @doc`, `// @credit`,
  `// @size 20 x 16` (the width and depth it starts from, else 16 x 16; with a third number, a height, it starts from a box; `@lot` is the same), `// @seed 99`, `// @root Car` (else the rule `Start`, or `Lot`), and `// @param Floors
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
  materials are colours for now (the examples' Bevy textures are not ported); catalog materials, kit pieces and props
  come next.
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
- **A new generator**: copy one of the same kind, keep `output`, give it a `name` (its file's), parameters with
  `default`, `min`, `max`, `step` and `doc`, and add it to the tests (tests/unit/generators-package.test.ts).

</details>
