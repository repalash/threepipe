# TreeGen Studio's trees as threepipe generators

[TreeGen Studio](https://github.com/SamG-Coder/ProcThreeTree) (ProcThreeTree, by SamG-Coder, MIT) grows trees, shrubs,
flowers, crops, ferns, rocks and other plants from a recipe. This folder turns each of its 2,037 presets into a
threepipe generator: load one and you get the plant with a panel of its recipe. Every slider starts at that preset's
value, so each change is a tweak of the real species, and a new seed grows another specimen of it.

```typescript
const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
generators.trustedUrls.push('https://files.threepipe.org/a/<build>/') // modules run only from trusted folders

const oak = await viewer.load<IObject3D>('https://files.threepipe.org/a/<build>/model-english-oak.js', {
    fileExtension: 'tpgen', seed: 7, params: {habit: 'old', height: 14},
})
await generators.regenerate(oak, {params: {habit: 'winter'}})
```

The modules are in the threepipe catalog as the source `treegen` (one model per preset, its GLB baked from the
module), so you can find a plant by kind, region or habitat and then tweak it.

<details>
<summary>For developers: the build, three.js, what is left out</summary>

- `npm run build:generators:treegen` installs the library at the pinned release (package.json: the release's tarball,
  v2.22.0) and builds `dist/`: `model-<slug>.js` per preset (a one-line module that calls `treegen(name)`), the
  library with `src/treegen.js` in one shared chunk (about 2.2 MB, 0.8 MB gzipped), and `index.json`, the modules'
  names. The catalog scripts stage it as an `a/` folder (scripts/sample-assets, `patch-generators --build`).
- **three.js is threepipe's.** The library is written for three r187; the build points its `three` imports at a module
  that reads the app's threepipe from `globalThis.__threepipeGenerators` (RuntimeGeneratorPlugin fills it before it
  imports a module), so a name threepipe's three doesn't have fails the build, not the page. Its geometry and maps are
  plain data and come out the same on threepipe's three (tests/unit/treegen-generator.test.ts).
- **Parameters** are the fields of the preset's resolved recipe that the library's `rules()` takes back: numbers with
  the range it clamps them to for that preset (`plantLimits`: some kinds have their own), choices and colours. Labels,
  steps and sections are the studio's own (`labels.json`, read from its editor by `npm run labels -- <checkout>`; the
  editor is not in the package). Grasses, flowers, crops and ferns start at `detail: closeup`, their full mesh (the
  library's default draws them as cards).
- **Materials** become threepipe `PhysicalMaterial`s with the same maps and values. The library's shader patches
  (written for r187: bark relief traced per pixel, leaf undersides, wind) are left out, as its own GLB export does.
- **The catalog's files:** `npm run bake:treegen -- --out <dir>` writes each preset as its module builds it with its
  defaults (`buildTree`, the same recipe) at three levels of detail (the library's `planTreeLODs` and `createMeshLOD`)
  as plain GLBs, staged as `a/` folders with a manifest of the rows (scripts/sample-assets/README.md, TreeGen Studio).
  It runs `src/treegen.js` in plain Node: `node-hooks.mjs` resolves the build's `treegen-src/` alias there.
- **A new release:** change the tarball's version in package.json and `VERSION` in src/treegen.js, run the labels
  again from a checkout of that tag, and build a new `a/` folder: the library's rules change between releases, so the
  same seed can grow another tree, and the catalog's rows keep the build they were baked from.

</details>
