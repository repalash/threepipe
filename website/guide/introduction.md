---
next:
    text: 'Getting Started'
    link: './getting-started'
---

# Introduction

threepipe is a TypeScript framework for building 3D viewers, configurators and editors on top of three.js. Start with a [ThreeViewer](./viewer-api.md) and add plugins for the parts of your scene that need them.

## Choose a starting point

| I want to | Start here |
| --- | --- |
| Render a model | [Load a studio lamp](./getting-started.md#your-first-viewer) and switch on its light |
| Improve the lighting | [Compare indirect light](../plugin/SSGIPlugin.md) in the courtyard |
| Tune a material | [Open the coupe in an editor](./editors.md) |
| Find models and HDRIs | [Browse the public catalog](https://cloud.threepipe.org/catalog) or [query the API](./asset-catalog.md) |

## How the pieces fit

The viewer owns the scene, camera and render loop. Plugins add importers, effects and tools. The editor reads their controls from [uiconfig](https://github.com/repalash/uiconfig.js). You can save the scene and plugin settings in a GLB and restore them in a viewer with the same plugins.

## Examples

Open [Examples](https://threepipe.org/examples/) and press `/` to search. Press Enter to open a match. In the playground, press `.` outside the editor to switch between code and the full preview. Use **Save and run** to test a change.

[Browse the source on GitHub](https://github.com/repalash/threepipe/tree/master/examples/) · [Follow the device showcase tutorial](https://tympanus.net/codrops/2024/08/07/interactive-3d-device-showcase-with-threepipe/)

### Sample

This viewer adds contact shadows and progressive sampling to a loaded model.

```typescript
import {
  ContactShadowGroundPlugin,
  IObject3D,
  LoadingScreenPlugin,
  ProgressivePlugin,
  SSAAPlugin,
  ThreeViewer
} from 'threepipe';
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane';

async function init() {

  const viewer = new ThreeViewer({
    // The canvas element where the scene will be rendered
    canvas: document.getElementById('threepipe-canvas') as HTMLCanvasElement,
    // Enable/Disable MSAA (Multi-Sample Anti-Aliasing)
    msaa: false,
    // Set the render scale automatically based on the device pixel ratio
    renderScale: "auto",
    // Enable/Disable tone mapping
    tonemap: true,
    // Add some plugins
    plugins: [
        // Show a loading screen while the model is downloading
        LoadingScreenPlugin,
        // Enable progressive rendering and SSAA
        ProgressivePlugin, SSAAPlugin,
        // Add a ground with contact shadows
        ContactShadowGroundPlugin
    ]
  });

  // Add a plugin with a debug UI for tweaking parameters
  const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true));

  // Load an environment map
  await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {
    // The environment map can also be used as the scene background
    setBackground: false,
  });

  // Load a 3D model with auto-center and auto-scale options
  const result = await viewer.load<IObject3D>('https://threejs.org/examples/models/gltf/DamagedHelmet/glTF/DamagedHelmet.gltf', {
    autoCenter: true,
    autoScale: true,
  });

  // Add some debug UI elements for tweaking parameters
  ui.setupPlugins(SSAAPlugin)
  ui.appendChild(viewer.scene.uiConfig)
  ui.appendChild(viewer.scene.mainCamera.uiConfig)

  // Every object, material, etc has a UI config that can be added to the UI to configure it.
  const model = result?.getObjectByName('node_damagedHelmet_-6514');
  if (model) ui.appendChild(model.uiConfig, {expanded: false});

}

init();
```

The `ThreeViewer` class is used to create a new 3D viewer instance. It includes several components including a `Scene`, `Camera`(with `OrbitControls`), `Renderer`, `RenderManager`, `AssetManager`, and some default plugins(like `TonemapPlugin`). It is set up to provide a quickstart to create a three.js app with all the required components. 

Additionally, plugins like `LoadingScreenPlugin`, `ProgressivePlugin`, `SSAAPlugin`, and `ContactShadowGroundPlugin` are added to extend the functionality of the viewer.

Check out this sample on CodePen: [threepipe-sample](https://codepen.io/repalash/pen/GRbEONZ?editors=0010)

## License
The core framework([src](https://github.com/repalash/threepipe/tree/master/src), [dist](https://github.com/repalash/threepipe/tree/master/dist), [examples](https://github.com/repalash/threepipe/tree/master/examples) folders) and any [plugins](https://github.com/repalash/threepipe/tree/master/plugins) without a separate license are under the Free [Apache 2.0 license](https://github.com/repalash/threepipe/tree/master/LICENSE).

Some plugins(in the [plugins](https://github.com/repalash/threepipe/tree/master/plugins) folder) might have different licenses. Check the individual plugin documentation and the source folder/files for more details.

## Status
The project is in `beta` stage and under active development. Many features and integrations will be added but the core API will not change significantly in future releases.

## API Reference/Docs

Check the list of all functions, classes and types in the [API Reference Docs](https://threepipe.org/docs/).

## Contributing

Contributions to threepipe are welcome and encouraged! Feel free to open issues and pull requests on the [GitHub repository](https://github.com/repalash/threepipe).


