<div align="center">

<a href="https://threepipe.org"><img src="https://files.threepipe.org/a/25c2193c368224d2/logo.svg" width="72" height="72" alt="threepipe"></a>

# threepipe

**The open cloud for 3D**

Find, make and share 3D in the browser, and build it into your own sites, apps and games.<br>
Open source, on top of [three.js](https://threejs.org/).

[Website](https://threepipe.org/) ·
[Cloud](https://cloud.threepipe.org/catalog) ·
[Light Studio](https://studio.threepipe.org/) ·
[Editor](https://threepipe.org/examples/tweakpane-editor/) ·
[Examples](https://threepipe.org/examples/) ·
[Docs](https://threepipe.org/guide/getting-started.html)

[![npm](https://img.shields.io/npm/v/threepipe.svg)](https://www.npmjs.com/package/threepipe)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://github.com/repalash/threepipe/blob/master/LICENSE)

<a href="https://threepipe.org/"><img src="https://files.threepipe.org/a/25c2193c368224d2/scenes.webp" alt="Five scenes made with threepipe: chrome shapes, an olive tree, a courtyard, a red lamp and a copper ball"></a>

</div>

## threepipe cloud

One place for your 3D: start from free assets, keep your own files next to them, and share them with a link.

[![The front page of the asset catalog](https://files.threepipe.org/a/25c2193c368224d2/catalog.webp)](https://cloud.threepipe.org/catalog)

- **[Asset catalog](https://cloud.threepipe.org/catalog).** Models, materials and environments from many sources, each with its license, and a [free API](https://threepipe.org/guide/asset-catalog.html) to load them
- **[Drive](https://cloud.threepipe.org/drive).** Your files and Light Studio projects, and a link to share them
- **In your app.** Sign-in, file storage, sharing and a feedback dialog, with [@threepipe/plugin-cloud](https://threepipe.org/package/plugin-cloud.html)
- **For agents.** An access link from [your account](https://cloud.threepipe.org/account) lets a coding agent upload and share for you

## Light Studio

A photo studio for 3D models. Place lights, choose a camera and a lens, and make photos, turntables and films. Nothing to install.

[![Light Studio: the photo of a watch on the left, and the set with its lights and camera on the right](https://files.threepipe.org/a/25c2193c368224d2/light-studio.webp)](https://studio.threepipe.org/)

- Up to eight lights with softboxes and other modifiers, in a 3D set you can walk around
- Real-time view, and path tracing for the final picture
- Films from a storyboard of camera moves, as MP4 or WebM

[**Open Light Studio**](https://studio.threepipe.org/) (beta)

## Editor

Set up light, materials, cameras and effects without code, and export one GLB. Your viewer loads it with the same settings. The editor is
a [plugin](https://threepipe.org/package/plugin-tweakpane-editor.html) too, so you can put it in your own app.

[![The editor with a red lamp and its settings](https://files.threepipe.org/a/25c2193c368224d2/editor.webp)](https://threepipe.org/examples/tweakpane-editor/)

## The framework

three.js draws the scene. threepipe adds what an app around it needs: files, rendering effects, controls, settings panels, undo, animation
and saving. You turn on what you need as plugins, and use three.js as before.

### Quick start

Start a new project, and pick a template:

```bash
npm create threepipe@latest
```

Or try it in one HTML file, with nothing to install:

```html
<canvas id="canvas" style="width: 100%; height: 100vh"></canvas>
<script type="module">
  import {ThreeViewer} from 'https://unpkg.com/threepipe@latest/dist/index.mjs'

  const viewer = new ThreeViewer({canvas: document.getElementById('canvas')})

  await viewer.setEnvironmentMap('https://files.threepipe.org/a/db7d18dc4fac0e5a/studio.hdr')
  await viewer.load('https://files.threepipe.org/a/91c98bcdd5ad51e0/lamp.glb', {
    autoCenter: true,
    autoScale: true,
  })
</script>
```

The [Getting started guide](https://threepipe.org/guide/getting-started.html) has the same for
[React](https://threepipe.org/guide/getting-started.html#react), [Next.js](https://threepipe.org/guide/getting-started.html#nextjs),
[Vue](https://threepipe.org/guide/getting-started.html#vue-js) and [Svelte](https://threepipe.org/guide/getting-started.html#svelte),
and templates to open in StackBlitz.

### Add plugins

A plugin adds an effect, a control, a file format or a panel. This one adds ambient occlusion and a panel to change its settings:

```bash
npm install threepipe @threepipe/plugin-tweakpane
```

```ts
import {ThreeViewer, SSAOPlugin} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

const viewer = new ThreeViewer({
  canvas: document.getElementById('canvas') as HTMLCanvasElement,
  plugins: [new SSAOPlugin()],
})

const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
ui.setupPlugins(SSAOPlugin)

await viewer.setEnvironmentMap('https://files.threepipe.org/a/db7d18dc4fac0e5a/studio.hdr')
await viewer.load('https://files.threepipe.org/a/91c98bcdd5ad51e0/lamp.glb', {
  autoCenter: true,
  autoScale: true,
})

// the model with the scene and the plugins' settings in it: load it back and they are set
const glb = await viewer.exportScene()
```

### What you get

- **Files in and out.** glTF, OBJ, FBX, USDZ, STL, PLY, 3DM and [more](https://threepipe.org/guide/features.html#file-formats). Export GLB with your settings in it.
- **Realistic light.** Global illumination, reflections, bloom and depth of field with [WebGi](https://threepipe.org/package/webgi-plugins.html), and [path tracing](https://threepipe.org/package/plugin-path-tracing.html).
- **Editing.** Picking, transform controls, undo, and a settings panel for every plugin, material and object.
- **Animation.** Keyframes for objects, materials, cameras and settings, on one timeline.
- **Physics for games.** [Rapier](https://threepipe.org/package/rapier.html) or [cannon-es](https://threepipe.org/package/cannon.html): characters, ragdolls and things that break.
- **Your own shaders.** [Extend any material](https://threepipe.org/guide/material-extension.html), from several plugins at once.
- **Saving.** The scene and every plugin [write their settings](https://threepipe.org/guide/serialization.html) to the file.

[All features](https://threepipe.org/guide/features.html) · [Core plugins](https://threepipe.org/guide/core-plugins.html) ·
[Write a plugin](https://threepipe.org/guide/plugin-system.html)

### With a coding agent

Give it [threepipe.org/llms.txt](https://threepipe.org/llms.txt) (or [llms-full.txt](https://threepipe.org/llms-full.txt),
all the docs in one file), or start from [this prompt](https://threepipe.org/guide/getting-started.html#start-with-an-agent).
The npm package has an [Agent Skill](https://agentskills.io/); for Claude Code to load it in a project:
`mkdir -p .claude/skills && ln -s ../../node_modules/threepipe/skills/threepipe .claude/skills/threepipe`.

## Made with threepipe

<table>
<tr>
<td width="33%" valign="top"><a href="https://threepipe.org/notes/miniature-worlds.html"><img src="https://files.threepipe.org/a/25c2193c368224d2/miniature-worlds.webp" alt="A harbour village on a small square of land"></a><br><a href="https://threepipe.org/notes/miniature-worlds.html"><b>Miniature worlds</b></a><br>Worlds made in code, lit in real time</td>
<td width="33%" valign="top"><a href="https://threepipe.org/examples/blend-preview/"><img src="https://files.threepipe.org/a/25c2193c368224d2/blend-preview.webp" alt="A mouse in an armchair next to a fireplace"></a><br><a href="https://threepipe.org/examples/blend-preview/"><b>Blender files</b></a><br>Open a .blend file in the browser</td>
<td width="33%" valign="top"><a href="https://threepipe.org/examples/splat-load/"><img src="https://files.threepipe.org/a/25c2193c368224d2/splat-load.webp" alt="A bonsai on a purple cloth, captured as a splat"></a><br><a href="https://threepipe.org/examples/splat-load/"><b>Gaussian splats</b></a><br>Captured objects, next to your models</td>
</tr>
<tr>
<td width="33%" valign="top"><a href="https://threepipe.org/examples/marigold-relight/"><img src="https://files.threepipe.org/a/25c2193c368224d2/marigold-relight.webp" alt="A living room with a sofa"></a><br><a href="https://threepipe.org/examples/marigold-relight/"><b>Relight a photo</b></a><br>Move new lights through a photo of a room</td>
<td width="33%" valign="top"><a href="https://threepipe.org/examples/depthoffield-plugin/"><img src="https://files.threepipe.org/a/25c2193c368224d2/depth-of-field.webp" alt="A figure in an armchair, the room blurred"></a><br><a href="https://threepipe.org/examples/depthoffield-plugin/"><b>Depth of field</b></a><br>Focus like a camera</td>
<td width="33%" valign="top"><a href="https://threepipe.org/examples/shadertoy-player/"><img src="https://files.threepipe.org/a/25c2193c368224d2/shadertoy-player.webp" alt="A tunnel in blue and yellow"></a><br><a href="https://threepipe.org/examples/shadertoy-player/"><b>Shaders</b></a><br>Run Shadertoy shaders</td>
</tr>
</table>

Every [example](https://threepipe.org/examples/) comes with its code, to read, change and run.

## Packages

The core is `threepipe`. Add what you need:

<details>
<summary><b>All packages</b>: rendering, interface, files, physics and cloud</summary>

| Package | What it adds |
|---|---|
| **Rendering** | |
| [@threepipe/webgi-plugins](https://threepipe.org/package/webgi-plugins.html) | Global illumination, reflections, bloom, depth of field, temporal anti-aliasing |
| [@threepipe/plugin-path-tracing](https://threepipe.org/package/plugin-path-tracing.html) | Path traced pictures and light baking |
| [@threepipe/plugin-materialx](https://threepipe.org/package/plugin-materialx.html) | MaterialX (.mtlx) materials |
| [@threepipe/plugin-svg-renderer](https://threepipe.org/package/plugin-svg-renderer.html) | A scene as SVG (GPL 3.0) |
| **Interface** | |
| [@threepipe/plugin-tweakpane](https://threepipe.org/package/plugin-tweakpane.html) | Settings panels |
| [@threepipe/plugin-tweakpane-editor](https://threepipe.org/package/plugin-tweakpane-editor.html) | The editor, to put in your app |
| [@threepipe/plugin-blueprintjs](https://threepipe.org/package/plugin-blueprintjs.html) | Settings panels in Blueprint (React) |
| [@threepipe/plugin-timeline-ui](https://threepipe.org/package/plugin-timeline-ui.html) | An animation timeline |
| [@threepipe/plugin-configurator](https://threepipe.org/package/plugin-configurator.html) | Material and part choices for product configurators |
| [@threepipe/plugin-annotations](https://threepipe.org/package/plugin-annotations.html) | Numbered markers with a text and a camera view |
| [@threepipe/plugin-troika-text](https://threepipe.org/package/plugin-troika-text.html) | Sharp text in the scene |
| [@threepipe/plugin-r3f](https://threepipe.org/package/plugin-r3f.html) | React Three Fiber |
| **Files** | |
| [@threepipe/plugins-extra-importers](https://threepipe.org/package/plugins-extra-importers.html) | 3DS, 3MF, Collada, VOX, PCD and more |
| [@threepipe/plugin-blend-importer](https://threepipe.org/package/plugin-blend-importer.html) | Blender (.blend) files |
| [@threepipe/plugin-gltf-transform](https://threepipe.org/package/plugin-gltf-transform.html) | Compressed glTF exports |
| [@threepipe/plugin-gaussian-splatting](https://threepipe.org/package/plugin-gaussian-splatting.html) | Gaussian splats |
| [@threepipe/plugin-3d-tiles-renderer](https://threepipe.org/package/plugin-3d-tiles-renderer.html) | 3D Tiles: cities and terrain |
| [@threepipe/plugin-assimpjs](https://threepipe.org/package/plugin-assimpjs.html) | FBX and other exports with Assimp |
| **Scene and services** | |
| [@threepipe/rapier](https://threepipe.org/package/rapier.html), [@threepipe/cannon](https://threepipe.org/package/cannon.html) | Physics |
| [@threepipe/plugin-geometry-generator](https://threepipe.org/package/plugin-geometry-generator.html) | Text geometry |
| [@threepipe/plugin-cloud](https://threepipe.org/package/plugin-cloud.html) | Feedback dialog, sign-in, file storage and sharing |
| [@threepipe/plugin-network](https://threepipe.org/package/plugin-network.html) | Uploads to S3 and other storage |

</details>

To make your own, copy [plugins/plugin-template-vite](https://github.com/repalash/threepipe/tree/master/plugins/plugin-template-vite).

## Good to know

- **three.js.** threepipe comes with its own build of three.js (r168 with [changes](https://www.npmjs.com/package/three-modded)). In your
  code, import three.js classes from `threepipe`. Builds with newer versions are on npm as `threepipe@three-r187` and others.
- **Browsers.** Any with WebGL 2. It also runs in Node.js with a polyfill.
- **Status.** Beta. New features come often; the core API should not change much.
- **License.** [Apache 2.0](https://github.com/repalash/threepipe/blob/master/LICENSE), free for commercial use, for the core and the
  packages above, except `@threepipe/plugin-svg-renderer`, which is GPL 3.0.

## Contributing

Issues and pull requests are welcome. To run it from source, with Node.js 20.19+ or 22.12+:

```bash
git clone https://github.com/repalash/threepipe.git
cd threepipe
npm install
npm start     # the examples, at http://localhost:5173/examples/index.html
```

[CONTRIBUTING.md](https://github.com/repalash/threepipe/blob/master/CONTRIBUTING.md) has the rest.
