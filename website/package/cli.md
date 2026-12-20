---
prev:
    text: '@threepipe/plugin-annotations'
    link: './plugin-annotations'

next: false

aside: false
---

# @threepipe/cli

[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/cli/src/main.mjs)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/cli.svg)](https://www.npmjs.com/package/@threepipe/cli)

Render, inspect and convert 3D models, and run three.js scripts, from a terminal.

```bash
npm install -g @threepipe/cli
threepipe helmet.glb --snapshot
```

It is a threepipe viewer, so it opens what threepipe opens: glTF (also with Draco and meshopt compression), OBJ, FBX, STL, PLY and USDZ, with the settings saved in the file. Needs Node.js 22.15 or later.

## Render

```bash
threepipe model.glb --snapshot                        # model.png
threepipe model.glb --snapshot out.webp -W 1920 -H 1080 --env-map studio.hdr --bg-color '#eeeeee'
threepipe model.glb --sheet                           # front, right, back, left, top and iso in one image
threepipe model.glb --sheet --views 8                 # 8 turns around the model
```

### The look

A model without a look of its own is rendered in a small studio: a white background, a glossy ground with soft shadows and reflections, ambient occlusion, bloom, a soft light, and a long lens from the side. It is made with threepipe's WebGL renderer and the [WebGi plugins](https://threepipe.org/package/webgi-plugins.html), in a headless Chromium:

```bash
npm install -g playwright && npx playwright install chromium   # once; the CLI offers it too
```

What a file brings stays: its camera, and all of its look when it has a viewer config saved by threepipe, with an environment or effects.

| | |
|---|---|
| `--transparent` | a cut-out: no background and no ground |
| `--no-ground`, `--no-ssao` | the studio without these |
| `--env-map`, `--bg-color`, `--bg-map`, `--camera-position`, `--fov`, `--tonemap`, `--exposure` | your own light, background and camera |
| `--look plain` | none of the effects, the same camera and light |
| `--samples 512` | more passes, for smoother reflections and edges (128 by default) |

### In the terminal

`--show` draws the render in the terminal: real pixels with the Kitty, iTerm2 and Sixel protocols (Kitty, Ghostty, iTerm2, WezTerm, Warp, VS Code and others), coloured blocks anywhere else. `--show blocks` picks one. When the output is not a terminal, it saves the image and prints its path.

```bash
threepipe model.glb --show
```

### Saved scenes and settings

`--config` applies a `.vjson` file: a whole scene saved by an editor (camera, light, background, ground, effects), which then replaces the studio, or the settings of one plugin. Flags still change it. Files of the older WebGi editor work too, as do models saved by it; what threepipe can't draw yet, like its diamond materials, is named in a message.

```bash
threepipe ring.glb --snapshot --config studio.vjson
```

### Without a browser

`--renderer webgpu` renders in Node.js: quick, with nothing else to install, and without a GPU if there is none. It has the same camera, light and background, and draws materials, lights, shadows and tone mapping, but not the ground, the reflections and the other effects. Old material types (Phong and Lambert, common in FBX and OBJ files) get no light from the environment there.

```bash
threepipe model.glb --snapshot --renderer webgpu
```

### On another machine

The browser can be one that already runs, like a Playwright server on a machine with a GPU. The files go through the connection, so nothing has to be shared or served. Both sides need the same Playwright version.

```bash
threepipe model.glb --snapshot --browser-url ws://gpu-machine:3000/   # or THREEPIPE_BROWSER_URL
```

`THREEPIPE_BROWSER_HEADERS` holds headers for the connection, as JSON. With `--json`, `gpu` names the GPU that rendered.

## Inspect and convert

```bash
threepipe model.glb --info                            # meshes, materials, textures, animations, bounds
threepipe model.fbx -o model.glb
threepipe model.glb --snapshot --info -o small.glb    # several at once
```

With `--json`, stdout is one JSON object and everything else goes to stderr. A render in it has its path and size, and a `warning` when the image is one flat colour (the model is out of view, or was not drawn) or the model is black.

## Scripts

`-f` runs a file and `-e` runs code, the same way, in Node.js with the browser APIs that three.js uses (canvas, images, `fetch` of files, workers, WebGPU). A project's own `three` is used when it has one, of any recent version; threepipe is only loaded when you import it.

```js
// scene.mjs: threepipe -f scene.mjs
import * as THREE from 'three/webgpu'
import { saveCanvas } from '@threepipe/cli/helpers'

const renderer = new THREE.WebGPURenderer({ antialias: true })
renderer.setSize(800, 600)
await renderer.init()

const scene = new THREE.Scene()
scene.add(new THREE.HemisphereLight('white', 'gray', 3))
scene.add(new THREE.Mesh(new THREE.TorusKnotGeometry(), new THREE.MeshStandardMaterial({ color: 'tomato' })))
const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 100)
camera.position.z = 5

renderer.render(scene, camera)
await saveCanvas(renderer.domElement, 'knot.png')
```

`context()` gives a script the model, the viewer and the flags of the command. It renders with WebGPU; add `--renderer browser` to run the script in the browser, with the studio:

```js
// threepipe -f red.mjs chair.glb --snapshot
import { context } from '@threepipe/cli/helpers'

const { viewer, snapshot, convert } = await context()
viewer.scene.modelRoot.traverse(o => o.material?.color?.set('red'))
await snapshot('red.png')
await convert('red.glb')
```

Also in `@threepipe/cli/helpers`: `getViewer`, `loadModel`, `setupScene`, `snapshot`, `renderViews`, `convert`, `info`, `getStats`, `ls`, `readFile` and `writeFile`.

## Files it can reach

The CLI reads and writes in the working directory and the folders of the files you name. `--sandbox` allows only those files, `--no-sandbox` everything. This limits the CLI and the helpers, not your own script, which is Node.js code.

## The WebGPU package

WebGPU in Node.js, for scripts and `--renderer webgpu`, comes from [`@drawcall/webgpu`](https://github.com/drawcall-ai/webgpu), which brings a CPU renderer for machines without a GPU. To use Dawn's [`webgpu`](https://www.npmjs.com/package/webgpu) instead, install it and add `--webgpu webgpu`, or set `THREEPIPE_WEBGPU=webgpu`.

All flags: `threepipe --help`.
