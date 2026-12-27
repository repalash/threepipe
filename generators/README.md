# threepipe generators

Textures and materials made from a few parameters: noise, checkers, bricks, tiles, marble, wood. Load one into a
threepipe viewer and it comes with a panel: drag a slider and the texture or material is drawn again, live, on
everything that uses it.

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
- **A new generator**: copy one of the same kind, keep `output`, give it a `name` (its file's), parameters with
  `default`, `min`, `max`, `step` and `doc`, and add it to the tests (tests/unit/generators-package.test.ts).

</details>
