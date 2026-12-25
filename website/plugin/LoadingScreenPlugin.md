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

Loading Screen Plugin adds configurable overlay with a logo, loading text, spinner and the list of loading items. It also provides options to minimize and maximize the loading popup when there is no objects in the scene.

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

## Many files

Up to `maxFileNames` files (8 by default) are listed by name. When more load at the same time, like the textures of a large scene, the list has one row per kind of file, with the progress of all its files. Failed files have their own row:

```
500 textures          26% downloading
scene.bin                 downloading
3 textures                      error
```

Set `maxFileNames` to `0` to always group the files, or to a large number to always list them all.

The kind is from the mime type of the importer of the file, so the formats that import plugins add are grouped too. `fileKinds` has the name of each kind, by the whole mime type or the part before the slash (`''` is for all other files):

```typescript
loadingScreen.fileKinds.image = 'images'
loadingScreen.fileKinds['model/b3dm'] = 'tiles'
```

## Loaders

`loader` is the name of the animation over the text: `Spinner 1` (the default), `Progress bar`, `Progress ring`, `Race track` (a car drives a lap) or `Handwriting` (writes the loading text). In the UI, pick one in the Loader dropdown and press Toggle preview to see it run with a made-up load.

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

For what css cannot do, `update(element, progress)` is called on every change. `html` can also be a function that gets the loading text. `loadingScreen.progress` has the same value for code outside the loader, on each `processStateUpdate` event of `viewer.assetManager`.

The progress is the mean of the files of the load, each counted the same whatever its size. It can go back when a file brings more files, like a glTF file and its textures. For a loading screen that shares nothing with this one, extend the base class.

See also the base class [AAssetManagerProcessStatePlugin](./AAssetManagerProcessStatePlugin) to write a custom loading plugin.
