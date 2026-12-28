---
prev: 
    text: 'ProgressivePlugin'
    link: './ProgressivePlugin'

next: 
    text: 'DepthBufferPlugin'
    link: './DepthBufferPlugin'

aside: false
---

# SSAAPlugin (Super-Sample Anti-Aliasing Plugin)

[//]: # (todo: image)

[Example](https://threepipe.org/examples/#ssaa-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/pipeline/SSAAPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/SSAAPlugin.html)

<iframe src="https://threepipe.org/examples/ssaa-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Bloom Plugin Example"></iframe>

SSAA Plugin adds support for [Super Sampling Anti-Aliasing](https://en.wikipedia.org/wiki/Supersampling) to the viewer. Simply add the plugin to the viewer to use it.

It jitters the camera view offset over multiple frames, which are then blended by the [ProgressivePlugin](./ProgressivePlugin) to create a higher quality image. This is useful for reducing aliasing artifacts in the scene.

By default, the pipeline only renders once per request animation frame. So we don't get any antialiasing while moving. For that, either use the TAA(Temporal Anti-aliasing) plugin or for the case of simple scenes - render multiple times per frame which can be done by setting `plugin.rendersPerFrame` or `viewer.rendersPerFrame`. Check out the [example](https://threepipe.org/examples/#ssaa-plugin/) to see the effect on frame rate.

In a heavy scene (more than about 40 ms a frame), set `maxQueuedFrames: 2` in the options of the viewer. Else a change while the picture is refined shows only after several frames that wait for the GPU. See [Frame queue](../guide/viewer-api#frame-queue).

```typescript

const ssaa = viewer.addPluginSync(new SSAAPlugin())

ssaa.enabled = true // toggle jittering(if you want to set custom view offset)

ssaa.rendersPerFrame = 4 // render 4 times per frame (max 32 is useful)
```
