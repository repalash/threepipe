---
prev:
    text: 'CanvasRecorderPlugin'
    link: './CanvasRecorderPlugin'

next: 
    text: 'FileTransferPlugin'
    link: './FileTransferPlugin'

aside: false
---

# AssetExporterPlugin

[//]: # (todo: image)

[Example](https://threepipe.org/examples/#asset-exporter-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/export/AssetExporterPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/AssetExporterPlugin.html)

<iframe src="https://threepipe.org/examples/asset-exporter-plugin/" style="width:100%;height:600px;border:none;" loading="lazy" title="Threepipe Asset Exporter Plugin Example"></iframe>

Asset Exporter Plugin provides options and methods to export the scene, object GLB or Viewer Config.
All the functionality is available in the viewer(and `AssetExporter`) directly, this plugin only provides an ui-config and maintains state of the options which is saved as plugin configuration along with glb/vjson file

```typescript
import {ThreeViewer, AssetExporterPlugin} from 'threepipe'

const viewer = new ThreeViewer({...})

const assetExporter = viewer.addPluginSync(new AssetExporterPlugin())
// check the existing options
console.log(assetExporter.exportOptions)
// enable/disable viewer config/json embedding in glb
assetExporter.exportOptions.viewerConfig = true
// set encryption
assetExporter.exportOptions.encrypt = true
assetExporter.exportOptions.encryptKey = 'superstrongpassword' // comment this to get prompted for a key during export.
// the key is never saved: toJSON leaves it out of the plugin's settings (in presets and in the viewer config of exported files)

// on an iPhone or an iPad, an export that may need more memory than Safari allows (about 1 GB, estimated from the
// geometry and textures) asks the user first (viewer.dialog.confirm): Safari reloads the page when it runs out
viewer.assetManager.exporter.memoryBudget = 1.5e9 // bytes, Infinity for no check; or {memoryCheck: false} for one export

// export scene as blob
const blob = await assetExporter.exportScene()
// or export and download directly
await assetExporter.downloadSceneGlb()

// export the object selected with the PickingPlugin
const blob2 = await assetExporter.exportSelected(undefined, true) // true to also download

// export a specific object
const object = viewer.scene.getObjectByName('objectName')
const blob3 = await viewer.export(object, assetExporter.exportOptions)
```
Note: when downloading the model through the plugin, it uses viewer.export, which downloads the files by default, but uploads it to remote destinations when overloaded using `FileTransferPlugin`.
