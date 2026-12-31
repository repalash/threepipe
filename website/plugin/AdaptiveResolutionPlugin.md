---
prev:
    text: 'SSAAPlugin'
    link: './SSAAPlugin'

next:
    text: 'DepthBufferPlugin'
    link: './DepthBufferPlugin'

aside: false
---

# AdaptiveResolutionPlugin

[Example](https://threepipe.org/examples/#adaptive-resolution/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/pipeline/AdaptiveResolutionPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/AdaptiveResolutionPlugin.html)

<iframe src="https://threepipe.org/examples/adaptive-resolution/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Adaptive Resolution Plugin Example"></iframe>

Draws fewer pixels while something moves, on devices that are too slow for all of them. A still picture always has the full resolution. It goes by the time between the frames that are drawn: fast devices never notice it, and there is no list of devices.

```typescript
import {AdaptiveResolutionPlugin, ProgressivePlugin, SSAAPlugin, ThreeViewer} from 'threepipe'

const viewer = new ThreeViewer({
    canvas,
    renderScale: 'auto',
    maxQueuedFrames: 2, // needed to measure a slow GPU
    plugins: [new ProgressivePlugin(32), SSAAPlugin, AdaptiveResolutionPlugin],
})
const adaptive = viewer.getPlugin(AdaptiveResolutionPlugin)!
adaptive.targetFrameRate = 40 // to reach while something moves
adaptive.minScale = 0.75 // the lowest renderScale. 1: a pixel for each CSS pixel
adaptive.addEventListener('scaleChange', e => console.log('in motion:', e.scale)) // share of the full resolution
```

## When to use it

- Heavy pixels: many effects, large screens, `renderScale` of 2, hair, glass, area lights.
- With `ProgressivePlugin`, where a still picture gets better over time anyway.

It does not help when the CPU is what takes long (many objects, meshes that are made again). It notices that, and goes back to the full resolution. Set `adaptive.busy = true` while the page works like that, for example during `await makeMesh()`: such frames are not counted.

## How it decides

- After 5 to 10 slow frames it goes straight to the resolution that should fit: 80, 65, 50 or 40 % of each side.
- If frames do not get faster then, it measures the resolution before once more, as the scene may have become heavier meanwhile. When fewer pixels really do not help, it stays with the full resolution, and tries again after 10 seconds, then less and less often, or as soon as the load changes. This is what happens with a battery saver that holds the page at 30 frames a second.
- With time to spare it tries one step up, at first after 2.5 seconds, and less often each time that it was too much.
- 0.2 seconds after the last change the full resolution comes back. Recordings (`CanvasRecorderPlugin`) and XR are left alone.
