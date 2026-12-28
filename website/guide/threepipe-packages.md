---
prev:
    text: 'Core Plugins'
    link: './core-plugins'

next:
    text: 'FAQ'
    link: './faq'
aside: false
---

# @threepipe Packages

Additional packages and plugins are available with threepipe, and can be found in the [plugins](https://github.com/repalash/threepipe/tree/master/plugins) directory or in some external repository.

These add support for integrating with other libraries, adding new features, and other functionality with different licenses.

Checkout the [model-viewer](https://threepipe.org/examples/#model-viewer) or [tweakpane-editor](https://threepipe.org/examples/#tweakpane-editor) examples which use most of these plugins.

## List of all the packages

- [@threepipe/webgi-plugins](../package/webgi-plugins) - Web [Global Illumination](https://en.wikipedia.org/wiki/Global_illumination) - Realistic rendering plugin pack (SSR, SSRTAO, HDR Bloom, TAA, Depth of Field, SSGI, etc.)
- [@threepipe/plugin-tweakpane](../package/plugin-tweakpane) Tweakpane UI Plugin. Renders a [tweakpane](https://tweakpane.github.io/docs/) UI attached to the viewer for any ui config object.
- [@threepipe/plugin-blueprintjs](../package/plugin-blueprintjs) BlueprintJs UI Plugin. Renders a [blueprintjs](https://blueprintjs.com/) ([React](https://react.dev/)) UI attached to the viewer for any ui config object.
- [@threepipe/plugin-tweakpane-editor](../package/plugin-tweakpane-editor) - Tweakpane Editor Plugin. Uses the tweakpane ui plugin to create a [full editor](https://threepipe.org/examples/tweakpane-editor). 
- [@threepipe/plugin-configurator](../package/plugin-configurator) - Provides `MaterialConfiguratorPlugin` and `SwitchNodePlugin` to allow users to select variations
- [@threepipe/plugin-geometry-generator](../package/plugin-geometry-generator) - Text geometry generator and FontLibrary. All other generators are now in core `threepipe`.
- [@threepipe/plugin-gltf-transform](../package/plugin-gltf-transform) - Plugin to transform gltf models like adding draco compression while exporting gltf files.
- [@threepipe/plugins-extra-importers](../package/plugins-extra-importers) - Plugin for loading more file types supported by various types of loaders in three.js.
- [@threepipe/plugin-network](../package/plugin-network) - Network/Cloud related plugin implementations for Threepipe - `AWSClientPlugin` and `TransfrSharePlugin`.
- [@threepipe/plugin-blend-importer](../package/plugin-blend-importer) - Add support for loading .blend file. (Partial/WIP) ([Blender](https://www.blender.org/))
- [@threepipe/plugin-gaussian-splatting](../package/plugin-gaussian-splatting) - [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) plugin for loading and rendering splat files
- [@threepipe/plugin-svg-renderer](../package/plugin-svg-renderer) - Add support for exporting 3d scene as SVG (WIP) using [three-svg-renderer](https://www.npmjs.com/package/three-svg-renderer).
- [@threepipe/plugin-3d-tiles-renderer](../package/plugin-3d-tiles-renderer) - Plugins for [3d-tiles-renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS), b3dm, i3dm, cmpt, pnts importers.
- [@threepipe/plugin-path-tracing](../package/plugin-path-tracing) - Plugins for [path-tracing](https://en.wikipedia.org/wiki/Path_tracing). Using [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer)
- [@threepipe/plugin-assimpjs](../package/plugin-assimpjs) - Plugin and helpers to load and use [assimpjs](https://github.com/kovacsv/assimpjs) (with fbx, other exporters) in the browser.
- [@threepipe/plugin-timeline-ui](../package/plugin-timeline-ui) - A timeline UI component and plugin to manage global viewer timeline and animations.
- [@threepipe/plugin-r3f](../package/plugin-r3f) - React Three Fiber integration. Provides React components for declarative 3D experiences with ThreePipe viewer context.
- [@threepipe/plugin-troika-text](../package/plugin-troika-text) - [troika-three-text](https://protectwise.github.io/troika/troika-three-text/) integration plugin that provides high performance SDF Text
- [@threepipe/plugin-annotations](../package/plugin-annotations) - 3D annotations (hotspots): numbered markers on objects with a title, a text and a camera view, saved in the scene
- [@threepipe/plugin-materialx](../package/plugin-materialx) - [MaterialX](https://materialx.org) (.mtlx) materials: texture materials (ambientCG, Poly Haven, GPUOpen) as PhysicalMaterial maps, procedural node graphs as generated GLSL
- [@threepipe/plugin-human](../package/plugin-human) - Realistic people on any model: skin with subsurface scattering, strands of hair, eyes
- [@threepipe/plugin-character](../package/plugin-character) - People in a scene, from a GLB: expressions, gaze and blinking
- [@threepipe/plugin-character-creator](../package/plugin-character-creator) - Make realistic people: faces from sliders, at random or from a scan
- [@threepipe/rapier](../package/rapier) - [Rapier](https://rapier.rs) physics for three.js scenes (a fixed-step world, objects following bodies with interpolation, impacts, colliders from meshes) and a threepipe plugin on the core [physics](./physics) components
- [@threepipe/cannon](../package/cannon) - [cannon-es](https://github.com/pmndrs/cannon-es) physics for threepipe (on `@threepipe/cannon-es`, threepipe's fork): a plugin on the same core [physics](./physics) components (switch engines live), queries, events, joints, characters
