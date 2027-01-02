---
prev:
    text: 'Exporting Files'
    link: './exporting-files'

next:
    text: 'UI Configuration'
    link: './ui-config'
---

# Render pipeline

Threepipe includes a [RenderManager](https://threepipe.org/docs/classes/RenderManager.html) for managing the composition pipeline, and provides helpers for rendering and render target management.

The `RenderManager` includes an [EffectComposer](https://threejs.org/docs/#api/en/postprocessing/EffectComposer) from three.js for rendering passes and a [WebGLRenderer](https://threejs.org/docs/#api/en/renderers/WebGLRenderer) for rendering, but the pass management and sorting is managed by the `RenderManager` itself.

The `RenderManager` inherits from [RenderTargetManager](https://threepipe.org/docs/classes/RenderTargetManager.html)
which provides utilities for creating, tracking and destroying dedicated and temporary render targets.

The main render pipeline supports progressive rendering and is fully configurable. Plugins and applications can add custom passes, effects, and shaders to the pipeline.

Plugins like [GBufferPlugin](https://threepipe.org/docs/classes/GBufferPlugin.html), [SSAOPlugin](https://threepipe.org/docs/classes/SSAOPlugin.html), [TonemapPlugin](https://threepipe.org/docs/classes/TonemapPlugin.html), etc. interact and extend the render pipeline by adding custom passes to the render pipeline and material extensions to the material manager.

## Render Targets

Render targets can be created
using the `viewer.renderManager.createTarget` and `viewer.renderManager.createTargetCustom` methods.
These can then be disposed using the `viewer.renderManager.disposeTarget` method when not needed anymore.

Or to create temp targets for one time/temporary use `viewer.renderManager.getTempTarget` and `viewer.renderManager.releaseTempTarget` methods can be used. All created render targets are tracked in the `RenderManager`, and are resized and disposed automatically when needed along with the viewer.

```typescript
const newTarget = viewer.renderManager.createTarget({sizeMultiplier: 1})
// or
const newTarget2 = viewer.renderManager.createTarget({size: {
    width: 1024,
    height: 1024,
  },
  type: HalfFloatType
})
// or clone an existing target
const newTarget3 = viewer.renderManager.composerTarget.clone()
// for multi-sample render target
const newTarget4 = viewer.renderManager.createTarget({sizeMultiplier: 1, samples: 4})

// or create a custom target
const newTarget5 = viewer.renderManager.createTargetCustom(
    {width: 1024, height: 1024},
    {type: HalfFloatType},
    WebGLCubeRenderTarget
)

// dispose targets
viewer.renderManager.disposeTarget(newTarget)
viewer.renderManager.disposeTarget(newTarget2)
viewer.renderManager.disposeTarget(newTarget3)
viewer.renderManager.disposeTarget(newTarget4)
viewer.renderManager.disposeTarget(newTarget5)

// get a temporary target
const tempTarget = viewer.renderManager.getTempTarget({sizeMultiplier: 1})
// release the temporary target
viewer.renderManager.releaseTempTarget(tempTarget)
```

::: tip
Render targets created with a `sizeMultiplier` are automatically resized when the canvas is resized.
:::

## Passes

By default, the render pipeline([`ViewerRenderManager`](https://threepipe.org/docs/classes/ViewerRenderManager.html) includes 2 passes -
[RenderPass](https://threepipe.org/docs/classes/ExtendedRenderPass.html) for rendering the scene hierarchy and [ScreenPass](https://threepipe.org/docs/classes/ScreenPass.html) for rendering the final output on the canvas.

More passes can be added and removed from the pipeline
using the [registerPass](https://threepipe.org/docs/classes/RenderManager.html#registerpass) and [unregisterPass](https://threepipe.org/docs/classes/RenderManager.html#unregisterpass) methods.

The pipeline passes need to follow the interface of [IPipelinePass](https://threepipe.org/docs/interfaces/IPipelinePass.html) and [PipelinePassPlugin](../plugin/PipelinePassPlugin).
Which adds some important parameters over the three.js Pass,
like pass id and support for defining where the pass should be added in the pipeline and it's dependants.

```typescript
const pass = new GBufferRenderPass('customPass', viewer.renderManager.createTarget({sizeMultiplier: 1}))
pass.before = ['render'] // Add the pass before the render pass
pass.after = [] // Add the pass after these passes (none in this case)
pass.required = ['render'] // render pass is required to be in the pipeline for this. throws an error if not found
viewer.renderManager.registerPass(pass)
```

::: info
See [PipelinePassPlugin](../plugin/PipelinePassPlugin) for an abstract plugin
that provides the boilerplate to create a plugin that registers a custom pass in the pipeline.
Check [NormalBufferPlugin](https://threepipe.org/docs/classes/NormalBufferPlugin.html) for an example of that.
:::

::: tip
All effects in post-processing or material extension need not be a separate pass in the pipeline.
Most effects can be achieved with either extending the scene object material shaders or the Screen Pass material shader using [Material extension](./material-extension) system
:::

## Visual validation

A change can be invisible from the front or leave the silhouette intact. In the
[visual validation example](https://threepipe.org/examples/#visual-validation/), remove the rear switch,
then select **Material ID only**. The first change appears in two views. The second changes no visible
colour, but the material labels differ in all four views. Save the contact sheet as PNG or the measurements as JSON.

For a fixed view, capture the scene before and after an edit. Wait for assets to load, pause animation
and camera controls, and keep the resolution, camera, clipping planes and lights fixed.

```ts
import {captureVisualFrame, compareVisualFrames, GBufferPlugin} from 'threepipe'

viewer.addPluginSync(new GBufferPlugin()) // once, if not already installed
viewer.renderManager.stableNoise = true
viewer.scene.mainCamera.autoNearFar = false
const before = await captureVisualFrame(viewer, {gbuffer: true})
// Edit the scene here.
const after = await captureVisualFrame(viewer, {gbuffer: true})
const {metrics, heatmap} = compareVisualFrames(before, after, {
    color: 2, depth: 0.0001, normalDegrees: 1,
    maxChangedFraction: 0.0005, minIoU: 0.999,
})
console.log(metrics.passed, metrics.regions)
```

- The default comparison is exact. A change in any RGBA byte above `color`, in depth above `depth`
  (fraction of the near-to-far range), in normal angle above `normalDegrees`, in material ID or in
  foreground coverage counts once per pixel. RGB is ignored where both alpha values are zero.
- `maxChangedFraction` limits changed pixels as a fraction of the entire frame. `minIoU` sets a lower bound
  on silhouette intersection divided by union (1 for two empty masks). Both conditions must pass.
  Use `compareVisualViews({front, back}, {front: newFront, back: newBack}, options)` to require every view to pass.
- `heatmap` is top-down RGBA8. Pink marks missing foreground, cyan marks added foreground, yellow to red
  shows colour changes and violet marks geometry or ID changes alone. `metrics.regions` gives the bounds
  of the three largest groups of changed pixels connected along edges.

Capture with `gbuffer: true` reads back a matching, single-sampled RGBA8 G-buffer. Its mask covers only
surfaces drawn in that pass. Depth, view-space normals and IDs are compared where both masks have foreground.
For repeatable IDs, enable the flags attachment and assign stable byte values such as
`material.userData.gBufferData = {materialId: 7}`. Readback can stall the GPU, so capture on demand.

For colour alone, omit `gbuffer`. The comparison functions also accept `ImageData` or plain
`{width, height, data}` frames in Node.js. Align a photo with its render first. Supply a one-byte-per-pixel
`mask` on both frames for opaque backgrounds, otherwise nonzero alpha defines foreground.
Frame dimensions, optional channels and view names must match. Captures also check the view and projection matrices.

### Flicker and pops

Some defects only show over time. In the [visual sequences example](https://threepipe.org/examples/#visual-sequences/),
select **Light flicker**: each frame passes when compared as a still, and the sequence fails.

`compareVisualSequences` takes two lists of frames of the same scene, camera path and timing. From the candidate's change
between two frames it subtracts the reference's change, so motion that both have cancels. So does a difference that
stays the same in every frame: use `compareVisualFrames` for that.

```ts
import {captureVisualFrame, compareVisualSequences, VisualFrame} from 'threepipe'

const captureSequence = async() => {
    const frames: VisualFrame[] = []
    for (let i = 0; i < 24; i++) {
        setPose(i) // move the camera and the scene to frame i, not to the time of a clock
        frames.push(await captureVisualFrame(viewer))
    }
    return frames
}
const reference = await captureSequence()
// Change the scene or a plugin here.
const candidate = await captureSequence()
const {metrics, heatmap} = compareVisualSequences(reference, candidate, {color: 2, maxChangedFraction: 0.0005})
console.log(metrics.passed, metrics.flicker, metrics.worst.frame, metrics.regions)
```

- `metrics.flicker` is the RMS of these differences over RGB, 0 to 255. `metrics.steps` has it for each pair of frames and
  `metrics.worst` is the largest. In papers on denoisers it is the tPSNR, `20 * Math.log10(255 / metrics.flicker)`.
- `color` and `maxChangedFraction` work as above, for each step, and `maxFlicker` limits the flicker of each step. Every
  step has to pass, so a long sequence does not hide a pop in one frame. That pop is two steps, there and back.
- `heatmap` shows the flicker of each pixel over the whole sequence, from black to red, yellow and white. `gain` (8)
  magnifies it. For one moment, pass two frames: `compareVisualSequences(reference.slice(8, 10), candidate.slice(8, 10))`.
- To choose between two settings that are both noisy, compare each with a converged or supersampled reference, not with
  the other: the noise of both would add up. For a still view, one converged frame is enough: `[still]`.

Frames stay in memory, about 8 MB each at 1920 × 1080, so use a small canvas or a short sequence. Saved frames need a
lossless format such as PNG: the artifacts of JPG and video change from frame to frame and count as flicker.
