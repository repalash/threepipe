---
prev:
    text: 'GeometryGeneratorPlugin'
    link: './GeometryGeneratorPlugin'

next:
    text: 'ShapeTubeExtrudePlugin'
    link: './ShapeTubeExtrudePlugin'

---

# GeneratorPlugin

[Example](https://threepipe.org/examples/#generator-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/geometry/GeneratorPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/GeneratorPlugin.html)

GeneratorPlugin builds procedural models from **generator modules**: small JavaScript files that make a model from a
few documented parameters (sizes, counts, a style, colours, the level of detail) and a seed. A generator loads like
any other file, and the model it builds stays live: its panel has a control for each parameter, and a change builds it
again.

threepipe's own procedural models (trees, houses, bridges, street furniture and more) are generator modules, listed in
the [asset catalog](../guide/asset-catalog) with the tag `generator`.

```typescript
import {ThreeViewer, GeneratorPlugin} from 'threepipe'

const viewer = new ThreeViewer({...})
viewer.addPluginSync(GeneratorPlugin)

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
const generators = viewer.getPlugin(GeneratorPlugin)!
await generators.regenerate(barrel, {params: {height: 1.2}})  // the other parameters stay
await generators.regenerate(barrel, {seed: 42})

const module = await generators.module(barrel.userData.generator.url)
module.generator.params   // the documented parameters: type, default, min, max, step, options, doc
module.generator.presets  // the style presets: {name: {param: value}}
```

While a build runs, more changes (a dragged slider) are folded into one build with the latest values. Parameter values
are checked against their specs: a number is clamped to its range, an unknown option or a bad colour takes the
default, unknown parameters are dropped.

Generated objects that move (a windmill's sails, wind in leaves) animate while `animate` is on, like
[GLTFAnimationPlugin](./GLTFAnimationPlugin) clips, at `animationSpeed`. `resetAnimation()` puts them back to their start (built again, at rest), for a recording or a screenshot that starts from the same state. With `selectWholeObject` (on), a click on any
part of a generated object selects the whole object, whose panel has the parameters.

After each build the plugin dispatches `generate` (`{object, result}`): `generators.addEventListener('generate', e => ...)`.

## Saving and loading

A generated object is saved like any object (glTF/GLB, the scene file): with its generated geometry, so any viewer or
engine opens the file, and with its recipe in `userData.generator` (glTF `extras`). When such a file is loaded in a
viewer with GeneratorPlugin, the object is built again from its module, live, and the saved geometry gives way to it.
Children that the app added under the generated object are kept. When the module is not trusted (below), the saved
geometry stays.

## Security: trusted URLs

A generator module is code: importing it runs it in the page. And a loaded file can name any module in its recipe. So
the plugin runs only modules under `trustedUrls`:

```typescript
const generators = viewer.addPluginSync(GeneratorPlugin)
generators.trustedUrls // [the page's origin + '/', 'https://files.threepipe.org/p/generators/']
generators.trustedUrls.push('https://example.com/my-generators/') // a folder (ends with /): every module under it
```

- An entry is a folder URL ending in `/` (every module under it), an origin (`https://example.com`: every module on
  it) or the URL of one module.
- The default trusts the page's own origin (the app's own files; the document's origin, so a sandboxed page, like a
  page on a file host, has none) and threepipe's generators folder (`GeneratorPlugin.DEFAULT_TRUSTED_URLS`). Not the
  rest of `files.threepipe.org`: anyone with an account can upload files there.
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

A generator module is an ES module with two exports:

```javascript
// my-generator.js
export const generator = {
    name: 'crate',            // id
    label: 'Crate',           // the object's name
    kind: 'model',            // 'model' or 'scene'
    version: '1',             // change it when the output changes for the same parameters and seed
    seed: 1,                  // the default seed
    doc: 'A wooden crate',
    params: {
        size: {type: 'number', default: 1, min: 0.3, max: 3, step: 0.1, doc: 'Edge length (m)'},
        planks: {type: 'number', default: 4, min: 2, max: 8, step: 1, doc: 'Planks per side'},
        wood: {type: 'string', default: 'pine', options: ['pine', 'oak'], doc: 'Wood', group: 'look'},
        tint: {type: 'color', default: '#c8a36a', doc: 'Colour of the wood', group: 'look'},
        lid: {type: 'boolean', default: true, doc: 'With a lid'},
    },
    presets: {cube: {size: 1, planks: 4}, long: {size: 2.4, planks: 8}},
}

export async function generate({params, seed, viewer, provided}) {
    const {Mesh, BoxGeometry, PhysicalMaterial} = provided.threepipe // the app's threepipe
    const geometry = new BoxGeometry(params.size, params.size, params.size)
    const material = new PhysicalMaterial({color: params.tint})
    const object = new Mesh(geometry, material)
    return {
        object,
        dispose() { // when the object is built again or removed
            geometry.dispose()
            material.dispose()
        },
    }
}
```

- `params`: each parameter has `type` (`number`, `boolean`, `string`, `color`: a `#rrggbb` string), `default`, `doc`,
  and optionally `min`, `max`, `step`, `options` (the values of a string) and `group` (the panel section: `shape`,
  the default, `look` or `detail`). `generate` gets every parameter, resolved.
- `generate({params, seed, viewer, provided})` returns `{object, dispose}`, and optionally `update(delta, time)` (called
  every frame while `animate` is on: what moves), `setParams(params)` (applies parameters without a new build and
  resolves `true`, else `false`), `views`, `times` (named camera views and times of day of a scene) and `credits`.
- **Use the app's threepipe, never bundle one**: `provided.threepipe` in `generate`, or for module-level code
  `globalThis.__threepipeGenerators.threepipe` (`GeneratorPlugin.PROVIDED_GLOBAL`), which the plugin sets before it
  imports a module. A bundled build of a generator maps its `import … from 'threepipe'` (and `'three'`) to that global,
  so the module works in any app, bundled or with an import map, with one copy of three.js. An app adds other packages
  the same way: `generators.provided['@threepipe/webgi-plugins'] = await import('@threepipe/webgi-plugins')`. A module
  reads them once, when it is first imported in the page.
- The same parameters and seed must give the same object: the seed varies small details (stones, leaves, wear), the
  parameters the shape.
- A module is imported once per page and URL; a new version needs a new URL (a versioned or content-addressed
  folder).
- In Node.js the plugin imports `file:` URLs (trust their folder); a generator that draws textures on a canvas needs a
  canvas there.

## Add menu

`generators.known = {barrel: url, windmill: url}` lists generators in the Add menu of
[Object3DGeneratorPlugin](./Object3DGeneratorPlugin) (as `generator-barrel`, ...): the new object is added at once and
built when its module has loaded. Set it before adding the plugin, or call `refreshAddMenu()` after a change.
