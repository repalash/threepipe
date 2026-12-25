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
downloading: 500 textures - 26%
downloading: scene.bin
error: 3 textures
```

Set `maxFileNames` to `0` to always group the files, or to a large number to always list them all.

The kind is from the mime type of the importer of the file, so the formats that import plugins add are grouped too. `fileKinds` has the name of each kind, by the whole mime type or the part before the slash (`''` is for all other files):

```typescript
loadingScreen.fileKinds.image = 'images'
loadingScreen.fileKinds['model/b3dm'] = 'tiles'
```

See also the base class [AAssetManagerProcessStatePlugin](./AAssetManagerProcessStatePlugin) to write a custom loading plugin.
