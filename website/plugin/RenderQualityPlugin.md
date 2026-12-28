---
prev:
  text: '@threepipe/webgi-plugins'
  link: '../package/webgi-plugins'

next:
  text: 'TemporalAAPlugin'
  link: './TemporalAAPlugin'

aside: false
---

# RenderQualityPlugin

[Example](https://threepipe.org/examples/#render-quality-plugin/) &mdash;
[API Reference](https://threepipe.org/plugins/webgi-plugins/docs/classes/RenderQualityPlugin.html)

<iframe src="https://threepipe.org/examples/render-quality-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Render Quality Plugin Example"></iframe>

The best picture a machine can hold, with one plugin and nothing to set. Made for games and other apps where the camera or the scene moves all the time.

```typescript
import {DirectionalLight2, ThreeViewer} from 'threepipe'
import {RenderQualityPlugin} from '@threepipe/webgi-plugins'

const viewer = new ThreeViewer({
    canvas: document.getElementById('canvas'),
    plugins: [RenderQualityPlugin],
})

// a sun needs no shadow settings
const sun = new DirectionalLight2(0xffffff, 5)
sun.position.set(30, 40, 20)
sun.lookAt(0, 0, 0)
sun.castShadow = true
viewer.scene.addObject(sun)
```

It adds the plugins that a level needs, in the right order and set up for each other, and removes them again when a level has no use for them. With the plugin off or removed the viewer renders as before.

## Levels

By default (`quality = 'auto'`) it measures the time of the frames and moves between the levels to hold `targetFps` (60). Resolution goes first, because it changes without a hitch. A level that was too much is tried again more and more seldom. On phones it stops at `medium`.

| | low | medium | high | ultra |
|---|---|---|---|---|
| Pixels for each CSS pixel, at most | 1.25 | 1 | 1.5 | 2 |
| Smooth edges, still and moving ([TAA](./TemporalAAPlugin), [SSAA](./SSAAPlugin)) | | yes | yes | yes |
| Sun shadows that fit the scene ([cascades](./CascadedShadowsPlugin)) | 1 of 1024 | 2 of 2048 | 3 of 2048 | 3 of 4096 |
| Light from around | environment | [SSAO](./SSAOPlugin) | [bounced light](./SSGIPlugin) | bounced light |
| [Contact shadows](./SSContactShadowsPlugin) | | yes | yes | yes |
| [Reflections of the scene](./SSReflectionPlugin) | | | | yes |

Time of a frame on an iPad Pro (1366x917), in ms, on the scenes of the example. 60 frames a second need less than 16.7:

| Scene | Off | `low` | `medium` | `high` | `ultra` |
| --- | --- | --- | --- | --- | --- |
| Street | 4 | 5 | 9 | 19 | 61 |
| Stress test, 600 boxes | 4 | 5 | 10 | 22 | 72 |
| Stress test, 3000 boxes | 5 | | 11 | 25 | |
| Harbour town, 2.2 million triangles | 4 | 7 | 12 | 37 | |

There `auto` settles on `medium`. `ultra` is for a desktop with a strong graphics card.

```typescript
const quality = viewer.getPlugin(RenderQualityPlugin)!

quality.quality = 'high'     // one level, whatever the frame rate
quality.quality = 'auto'
quality.targetFps = 30
quality.maxQuality = 'high'  // auto does not go above it

quality.addEventListener('qualityChange', ({level, resolution}) => console.log(level, resolution))

// a level of your own making
quality.levels.medium.cascades = 3
quality.refresh()
```

## What it leaves to you

- **The look**: tone mapping, bloom, depth of field, colour grading and the like are not touched.
- **Your own plugins**: a plugin that you added is left as it is, at every level. Add `SSAOPlugin` yourself to give it your settings.
- **The viewer's options**: create the viewer without `msaa`, which costs time and adds nothing to the smooth edges from `medium` up.

## Good to know

- `auto` works while frames are drawn one after the other, as in a game. A viewer that draws only on a change stays where it is.
- The time of the graphics card is known in Chrome and Edge on computers. There, frames that are late because of the app's own code do not lower the quality. Elsewhere it goes by the frame rate alone.
- The plugins it adds are not saved with the viewer's config; its own settings are.
- A model that draws its outline with a slightly larger dark shell around it shadows itself, more clearly the sharper the shadows are. Set `castShadow = false` on the shell.
