---
prev:
    text: 'GeometryGeneratorPlugin'
    link: './GeometryGeneratorPlugin'

next:
    text: 'ShapeTubeExtrudePlugin'
    link: './ShapeTubeExtrudePlugin'

---

# RuntimeGeneratorPlugin

[Example](https://threepipe.org/examples/#runtime-generator-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/geometry/RuntimeGeneratorPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/RuntimeGeneratorPlugin.html)

RuntimeGeneratorPlugin builds procedural models from **generator modules**: small JavaScript files that make a model from a
few documented parameters (sizes, counts, a style, colours, the level of detail) and a seed. A generator loads like
any other file, and the model it builds stays live: its panel has a control for each parameter, and a change builds it
again.

threepipe's own procedural models (trees, houses, bridges, street furniture and more) are generator modules, listed in
the [asset catalog](../guide/asset-catalog) with the tag `generator`.

```typescript
import {ThreeViewer, RuntimeGeneratorPlugin} from 'threepipe'

const viewer = new ThreeViewer({...})
const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
// a module is code: only modules from trusted folders run (see Security)
generators.trustedUrls.push('https://files.threepipe.org/p/generators/v1/')

// the module's URL, the parameters to change and a seed: the other parameters keep their defaults
const barrel = await viewer.load('https://files.threepipe.org/p/generators/v1/model-barrel.js', {
    fileExtension: 'tpgen', params: {staves: 18}, seed: 3,
})
```

`fileExtension: 'tpgen'` tells the importer the URL is a generator module (a `.js` URL is not a model file). The
result is an object added to the scene like a loaded model; it keeps its recipe in `userData.generator`:

```typescript
barrel.userData.generator
// {url: 'https://files.threepipe.org/p/generators/v1/model-barrel.js', name: 'barrel', version: '…',
//  params: {staves: 18, height: 0.9, …}, seed: 3}
```

## Changing the parameters

Select the object (with [PickingPlugin](./PickingPlugin) and a UI plugin such as
[TweakpaneUiPlugin](../package/plugin-tweakpane)): its panel has a **Generator** folder with a control per parameter
(sliders, dropdowns, checkboxes, colours) in sections (shape, look, detail), the style **Presets**, the **Seed**,
**New seed** and **Reset parameters**. Every change is undoable (Ctrl/Cmd+Z with
[UndoManagerPlugin](./UndoManagerPlugin)); a preset, a new seed or a reset is one step.

From code:

```typescript
await generators.regenerate(barrel, {params: {height: 1.2}})  // the other parameters stay
await generators.regenerate(barrel, {seed: 42})

const module = await generators.module(barrel.userData.generator.url)
module.generator.params   // the documented parameters: type, default, label, min, max, step, options, doc
module.generator.presets  // the style presets: {name: {param: value}}
```

While a build runs, more changes (a dragged slider) are folded into one build with the latest values. Parameter values
are checked against their specs: a number is clamped to its range, an unknown option or a bad colour takes the
default, unknown parameters are dropped.

A click on any part of a generated object selects the whole object, whose panel has the parameters: the plugin sets
`userData.selectWhole` on it, which [PickingPlugin](./PickingPlugin) follows (set it to `false` on an object to select
its parts).

The API: `viewer.load(url, {fileExtension: 'tpgen', params, seed})`, `create(url, {params, seed})` (an object at once,
built when its module has loaded), `regenerate(object, {params, seed})`, `resultOf(object)`, `module(url)`,
`isTrusted(url)`, `trustedUrls`, `provided`, `known`, `refreshAddMenu()` and the `generate` event.

After each build the plugin dispatches `generate` (`{object, result}`): `generators.addEventListener('generate', e => ...)`.
`generators.resultOf(object)` is the current result, with the `extras` the module gave it.

## Motion and the timeline

What moves in a generated object (a windmill's sails, wind in leaves) follows the viewer's timeline
(`viewer.timeline`), like the other timeline-driven animations: it moves while the timeline runs, stops with it, and
follows a seek or a reset. The timeline does not run by default:

```typescript
viewer.timeline.endTime = 0 // no end (by default it loops every 2 s)
viewer.timeline.start()
viewer.timeline.stop()
viewer.timeline.setTime(0) // seek: everything at rest
```

A converge-mode video recording ([CanvasRecorderPlugin](./CanvasRecorderPlugin)) steps the timeline one frame at a
time, so generated motion is recorded at the video's frame rate. Disabling the plugin (`enabled = false`) stops it.

## Saving and loading

A generated object is saved like any object (glTF/GLB, the scene file): with its generated geometry, so any viewer or
engine opens the file, and with its recipe in `userData.generator` (glTF `extras`). When such a file is loaded in a
viewer with RuntimeGeneratorPlugin, the object is built again from its module, live, and the saved geometry gives way to it.
Children that the app added under the generated object are kept. When the module is not trusted (below), the saved
geometry stays.

## Security: trusted URLs

A generator module is code: importing it runs it in the page. And a loaded file can name any module in its recipe. So
the plugin runs only modules under `trustedUrls`:

```typescript
const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
generators.trustedUrls // [the page's origin + '/']
generators.trustedUrls.push('https://example.com/my-generators/') // a folder (ends with /): every module under it
```

- An entry is a folder URL ending in `/` (every module under it), an origin (`https://example.com`: every module on
  it) or the URL of one module.
- The default trusts only the page's own origin (the app's own files; the document's origin, so a sandboxed page, like
  a page on a file host, has none). Anything else is added by the app, which knows where its modules come from: for
  threepipe's models `https://files.threepipe.org/p/generators/v1/` (or a pinned `a/` folder, below), never all of
  `files.threepipe.org`, where anyone with an account can upload files.
- Only `http:`, `https:` and `file:` (Node.js) modules run, never `blob:` or `data:` (a dropped file).
- `trustedUrls` is not saved with the plugin's settings, so a file can't widen it.
- Trust a folder only when you trust everyone who can write to it. On a host where anyone can upload, trust the one
  folder you checked, not the host. Content-addressed folders, which never change, are best: the asset catalog pins
  each generator module and the modules it imports by their SHA-256 in an `a/` folder of `files.threepipe.org`
  (`metadata.generator` of a catalog row: `{url, sha256, chunks: [{url, sha256}]}`). A page that verifies those
  hashes (as the catalog's samples page does) then trusts that folder:

```typescript
const g = row.metadata.generator // a catalog row with the tag `generator`
generators.trustedUrls.push(new URL('./', g.url).href) // its a/ folder, after checking the hashes
await viewer.load(g.url, {fileExtension: 'tpgen', seed: g.seed})
```

## Writing a generator module

A generator module is an ES module with two exports. The least it needs:

```javascript
// crate.js
export const generator = {
    name: 'crate',
    params: {
        size: {type: 'number', default: 1, min: 0.3, max: 3},
    },
}

export function generate({params, provided}) {
    const {Mesh, BoxGeometry, PhysicalMaterial} = provided.threepipe // the app's threepipe
    return new Mesh(new BoxGeometry(params.size, params.size, params.size), new PhysicalMaterial())
}
```

With everything it can have:

```javascript
export const generator = {
    name: 'crate',            // id (required)
    label: 'Crate',           // the object's name (default: name)
    version: '2',             // change it when the output changes for the same parameters and seed (default: '1')
    seed: 1,                  // the default seed (default: 0)
    doc: 'A wooden crate',
    params: {                 // required
        size: {type: 'number', default: 1, min: 0.3, max: 3, step: 0.1, label: 'Size (m)', doc: 'Edge length'},
        planks: {type: 'number', default: 4, min: 2, max: 8, step: 1, doc: 'Planks per side'},
        wood: {type: 'string', default: 'pine', options: {'Pine': 'pine', 'Old oak': 'oak'}, group: 'look'},
        tint: {type: 'color', default: '#c8a36a', doc: 'Colour of the wood', group: 'look'},
        lid: {type: 'boolean', default: true},
    },
    presets: {cube: {size: 1, planks: 4}, long: {size: 2.4, planks: 8}},
    extras: {category: 'containers'},
}

export async function generate({params, seed, viewer, provided}) {
    const object = makeCrate(params, seed, provided.threepipe)
    return {
        object,
        update(delta, time) { /* what moves, see Motion */ },
        dispose() { /* only what the module changed outside its object */ },
        extras: {credits: '...'},
    }
}
```

- `params`: each parameter has `type` (`number`, `boolean`, `string`, `color`: a `#rrggbb` string) and `default`, and
  optionally `label` (the name in the panel, else the key), `doc` (its tooltip), `min`, `max`, `step`, `options` (the
  values of a string: a list of values, or labels to values `{'Old oak': 'oak'}` when the panel should show other
  names) and `group` (the panel section: `shape`, the default, `look` or `detail`). `generate` gets every parameter,
  resolved; with labelled options, it gets the value.
- `generate({params, seed, viewer, provided})`, sync or async, returns the object itself, or a result:
  `{object}` with optionally `update(delta, time)`, `setParams(params)` (applies parameters without a new build and
  resolves `true`, else `false`), `dispose()` and `extras`.
- `dispose()` is only for what the module changed outside its object (the viewer's environment, a shared cache). The
  object's own geometries and materials need nothing: when the object is built again or removed, it leaves the scene and
  the viewer disposes what nothing else uses.
- `extras` (on the `generator` export and on the result) is anything else the module wants to tell its app (a
  catalog's tags, camera views, credits): the plugin passes it through untouched (`module(url).generator.extras`,
  `resultOf(object).extras`, the `generate` event). Other fields of the export are ignored.
- **Motion**: for keyframable motion, put `AnimationClip`s on the generated object (`object.animations`).
  [GLTFAnimationPlugin](./GLTFAnimationPlugin) plays them like a loaded glTF's (on the viewer timeline when its
  `autoIncrementTime` is off), a rebuild replaces them, and they are saved in a GLB. For motion that is not a clip
  (wind in a shader, a mechanism), `update(delta, time)` is called with the timeline time when it changes: `delta` is
  the change since the last call, negative after a seek back, and the first call after a build gets the time since 0.
  Keep the state a function of `time` (or of the sum of the deltas), so a seek and a reset land on the same pose.
- **Use the app's threepipe, never bundle one**: `provided.threepipe`, from the context of `generate`. That is the
  viewer's own `generators.provided`; an app adds other packages there:
  `generators.provided['@threepipe/webgi-plugins'] = await import('@threepipe/webgi-plugins')`.
  A bundled module's top-level code (what runs while it is imported) has no context: a generator build maps its
  `import … from 'threepipe'` (and `'three'`) to the page global `globalThis.__threepipeGenerators`
  (`RuntimeGeneratorPlugin.PROVIDED_GLOBAL`), which the plugin fills before each import. Caveat: the global is the page's, and
  a module is imported once per page, so with two viewers that provide different packages, a module's top level sees
  the ones of the viewer that imported it first (each viewer adds its packages there without removing the others').
  Use `ctx.provided` in `generate` for anything per viewer.
- The same parameters and seed must give the same object: the seed varies small details (stones, leaves, wear), the
  parameters the shape.
- A module is imported once per page and URL; a new version needs a new URL (a versioned or content-addressed
  folder).
- In Node.js the plugin imports `file:` URLs (trust their folder); a generator that draws textures on a canvas needs a
  canvas there.

## Textures and materials

A generator can make a texture or a material instead of an object: `output: 'texture'` or `output: 'material'` in its
`generator` export, and `generate` returns the texture or material (or `{texture}` / `{material}` with `dispose`,
`update`, `setParams` and `extras`, as an object's result).

```javascript
// checker.js
export const generator = {
    name: 'checker',
    output: 'texture',
    params: {squares: {type: 'number', default: 8, min: 2, max: 32, step: 1}},
}

export function generate({params, provided}) {
    const {DataTexture, RepeatWrapping} = provided.threepipe
    const n = 256, cell = n / params.squares
    const data = new Uint8Array(n * n * 4)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
        data.fill((Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? 60 : 230, (y * n + x) * 4, (y * n + x) * 4 + 3)
    for (let i = 3; i < data.length; i += 4) data[i] = 255
    const texture = new DataTexture(data, n, n)
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.needsUpdate = true
    return texture
}
```

```typescript
const checker = await viewer.load<ITexture>('https://example.com/generators/checker.js', {fileExtension: 'tpgen', params: {squares: 4}})
material.map = checker
await generators.regenerate(checker, {params: {squares: 16}}) // the material's map follows: same texture
```

- `viewer.load` returns the texture or material of the first build, with its recipe in `userData.generator`. It stays
  the same instance: each new build is copied into it, so whatever uses it (a material's map, the meshes of a
  material) follows a change. A texture takes the new image and how it is stored (format, filters, wrapping; its
  repeat, offset and rotation stay the app's). A material takes the new values (`setValues`), its userData kept.
- `dispose()` of a material's result frees the textures that build made. Without it, the plugin disposes the textures
  of the old build that the new one doesn't use.
- The panel: a material's parameters are in its own panel (a material extension, `Generator`); a texture's folder is
  `generators.generatorUi(texture)`, and its `uiConfig` when it has none.
- A saved material or texture keeps what was generated and its recipe. When the scene uses it again with the plugin
  added (and its module trusted), it is built live again; when the scene no longer uses it, its result is given back
  (`dispose`). `generators.release(asset)` does that for one that never was in the scene.
- A generator that draws on the CPU (a `DataTexture`) also builds in Node.js: the catalog can make its stills and files
  without a browser.

## Add menu

`generators.known = {barrel: url, windmill: url}` lists generators in the Add menu of
[Object3DGeneratorPlugin](./Object3DGeneratorPlugin) (as `generator-barrel`, ...): the new object is added at once and
built when its module has loaded. Set it before adding the plugin, or call `refreshAddMenu()` after a change.
