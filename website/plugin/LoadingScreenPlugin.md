---
prev:
    text: 'GPUPickingPlugin'
    link: './GPUPickingPlugin'

next:
    text: 'FullScreenPlugin'
    link: './FullScreenPlugin'

---

# LoadingScreenPlugin

[//]: # (todo: image)

[Example](https://threepipe.org/examples/#loading-screen-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/interaction/LoadingScreenPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/LoadingScreenPlugin.html)

Loading Screen Plugin adds configurable overlay with a logo that fills with the progress, loading text and the list of loading items. It also provides options to minimize and maximize the loading popup when there is no objects in the scene.

The overlay is automatically added to the viewer container and shown when any files are loading. Behaviour can be configured to change how its shown and hidden, and can even be triggered programmatically.

```typescript
import {ThreeViewer, LoadingScreenPlugin} from 'threepipe'

const viewer = new ThreeViewer({...})

const loadingScreen = viewer.addPluginSync(new LoadingScreenPlugin())
loadingScreen.loadingTextHeader = 'Loading Helmet 3D Model'
loadingScreen.errorTextHeader = 'Error Loading Helmet 3D Model'
loadingScreen.showFileNames = true
loadingScreen.maxFileNames = 8 // more files than this are grouped by kind
loadingScreen.showProcessStates = true
loadingScreen.showProgress = true
loadingScreen.backgroundOpacity = 0.4 // 0-1
loadingScreen.backgroundBlur = 28 // px
```

## The logo and its preset

The threepipe logo is the loader: it fills with the progress, in 3D or in 2D. Its look is a preset, which also has the background and the text color. Pass one with changes, if you like:

```typescript
new ThreeViewer({
    canvas,
    plugins: [new LoadingScreenPlugin({
        preset: 'Sticker',
        colors: ['#0b3dff', '#2f7bff', '#0a2bb8'], // one to three
    })],
})
```

- Without a `preset`, it is the one made for a background that is close to the background color of the scene. Set `presetFromBackground` to `false` for the first one, on white, on every scene.
- Solid presets: `Car paint`, `Blue`, `XYZ`, `Chrome`, `Gold`, `Black glass`, `Pearl` and `Clay`. Flat ones: `Paper` and `White paper` (strips roll out), `Cardboard` (a laser cuts it), `Sticker` and `Holographic` (the print appears, then a corner comes off) and `Enamel pin` (the enamel rises like a liquid).
- `background` and `textColor` change those of the preset.
- `logoMode` is `'3d'`, `'2d'` or `'auto'` (3D, unless the user asked their system for less motion). The 2D logo is always first: 3D starts when a load goes on for longer than 0.4 seconds and the page is idle, so it does not make the load longer. It stays in 2D when there is no WebGL, in the small box of a scene that is already there, and when another viewer on the page has a 3D logo: a browser has only a few WebGL contexts.
- It covers the scene fully until the first load is done, and always with a chosen preset. Set `backgroundOpacity` to see through it.
- The page is white until the script has loaded. For a dark preset or scene, give the page the same background color in its css, or it starts with a white flash. Set the background color of the scene before the first file is loaded, so the loading screen has it from the start.
- `logoPresets` has them all. Add your own: `logoPresets.Mint = {colors: ['#0a7'], background: '#e8fff6', text: '#033'}`.

For your own logo, set `logoImage` to its url, or to `''` for none. The loader is then the progress bar, with the `background` and `textColor` that are set, and presets are not used.

On a page with its own loading state, `showLogo3D` puts the 3D logo alone in an element, while threepipe loads something or before there is a viewer. It adds a canvas and no css:

```typescript
import {logoPresets, showLogo3D} from 'threepipe'

// the element is empty, has a width, and `position: relative`
const stop = showLogo3D(element, () => loaded / total, logoPresets.Gold)
await load()
stop()
```

## Over a scene, and in a small viewer

The first load covers the viewer. When the scene was seen once, more files show in a small box in the corner, and the scene stays visible. Set `minimizeOnSceneObjectLoad` to `false` to cover it each time, or call `minimize()` and `maximize()`.

It is as large as its viewer, not as the page. In a small one, like a card in a list, it leaves out the names of the files, then the text.

## Many files

Up to `maxFileNames` files (8 by default) are listed by name. When more load at the same time, like the textures of a large scene, the list has one row per kind of file, with the progress of all its files. Failed files have their own row:

```
scene.gltf                 processing
+ 500 textures        26% downloading
+ 3 textures                    error
```

Set `maxFileNames` to `0` to always group the files, or to a large number to always list them all.

The kind is from the mime type of the importer of the file, so the formats that import plugins add are grouped too. `fileKinds` has the name of each kind, by the whole mime type or the part before the slash (`''` is for all other files):

```typescript
loadingScreen.fileKinds.image = 'images'
loadingScreen.fileKinds['model/b3dm'] = 'tiles'
```

## Loaders

`loader` is the name of the animation over the text: `Logo` (the default, see above), `Progress bar`, `Spinner 1`, `Progress ring`, `Race track` (a car drives a lap) or `Handwriting` (writes the loading text). In the UI, pick one in the Loader dropdown and press Toggle preview to see it run with a made-up load.

```typescript
loadingScreen.loader = 'Race track'
```

Add your own with `addLoader`: html, and css that follows `--loading-progress`, which goes from 0 to 1 and is already smoothed. The css is only on the page while the loader is selected, so it can also restyle the rest of the loading screen. On a page with more than one viewer, scope such a rule to its own loading screen, like `#assetManagerLoadingScreen:has(.my-loader) #assetManagerLoadingScreenContent { … }`.

```typescript
loadingScreen.addLoader({
    name: 'Filling text',
    html: '<div class="filling-text">MY GAME</div>',
    styles: `.filling-text {
        font: 900 64px/0.75 system-ui, sans-serif;
        color: transparent;
        background: linear-gradient(to top, #1b6cff calc(var(--loading-progress) * 100%), #8884 0) text;
    }`,
})
```

Some css to start from:

- A line that is drawn: an svg `<path pathLength="1">` with `stroke-dasharray: 1; stroke-dashoffset: calc(1 - var(--loading-progress))`
- Something that moves along a path: `offset-path: path('…'); offset-distance: calc(var(--loading-progress) * 100%)`

For what css cannot do, `update(element, progress)` is called on every change. `start(element, plugin)` is called when the loader comes on the screen, to run a canvas for example, and returns the function that stops it. `html` can also be a function that gets the loading text. `loadingScreen.progress` has the same value for code outside the loader, on each `processStateUpdate` event of `viewer.assetManager`.

The progress is the mean of the files of the load, each counted the same whatever its size. It can go back when a file brings more files, like a glTF file and its textures. For a loading screen that shares nothing with this one, extend the base class.

See also the base class [AAssetManagerProcessStatePlugin](./AAssetManagerProcessStatePlugin) to write a custom loading plugin.
