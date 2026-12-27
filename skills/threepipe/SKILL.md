---
name: threepipe
description: Build 3D web apps with threepipe, a framework on three.js for model viewers, product configurators, editors and photoreal rendering in the browser. Rendering, materials, post-processing, importers, exporters and UI come as plugins. Use when code imports threepipe or @threepipe/*, or when asked for a 3D viewer, a configurator or realistic rendering on the web.
license: Apache-2.0
---

# threepipe

threepipe is a 3D web framework built on three.js: load a model, add plugins, render. Use its viewer, plugins and
classes instead of writing the same feature again in plain three.js.

## Start

`npm install threepipe`, or a new project with `npm create threepipe@latest`.

```ts
import {ThreeViewer} from 'threepipe'

const viewer = new ThreeViewer({canvas: document.getElementById('canvas') as HTMLCanvasElement})
await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
await viewer.load('https://samples.threepipe.org/demos/classic-watch.glb', {autoCenter: true, autoScale: true})
```

## Rules

- Import three.js classes from `threepipe`: it bundles its own three.js (the fork `three-modded`). With an import map,
  map `three` to threepipe too.
- Add a feature as a plugin: `viewer.addPluginSync(SomePlugin)` (a class or an instance), `await viewer.addPlugin(...)`
  for plugins that load files, or the `plugins` option of `ThreeViewer`. Get one with `viewer.getPlugin(SomePlugin)`.
- Prefer the extended classes: `PhysicalMaterial` for `MeshPhysicalMaterial` and `MeshStandardMaterial`,
  `UnlitMaterial` for `MeshBasicMaterial`.
- Realistic rendering (reflections, global illumination, bloom, depth of field, temporal anti-aliasing) comes from
  `@threepipe/webgi-plugins`; other features from the `@threepipe/*` packages.
- Viewer and plugin settings are saved with the scene (GLB or JSON) and loaded with it.

## Find more

- All the docs in one file: https://threepipe.org/llms-full.txt, and the index: https://threepipe.org/llms.txt
- A plugin: `https://threepipe.org/plugin/<PluginName>.md`; a package: `https://threepipe.org/package/<name>.md`
- Examples with their source: https://threepipe.org/examples/llms.txt
- The source of threepipe is in this package: `node_modules/threepipe/src`
