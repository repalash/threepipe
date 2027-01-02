# Generator fit

**Good for** fitting the dimensions of a generated object to silhouettes from one or more calibrated cameras.<br>
**Limit** It cannot invent geometry missing from the generator or judge visual quality.

Run `npm run build:all`, `npm run build:generators` and `npm run serve`. Open `/examples/generator-fit/`. Choose the number of reference views, enable the controls to search and click **Fit generator**. Orange shows missing silhouette, cyan shows excess. **Save JSON** records the selected metadata, calibrated poses, landmark errors, every distinct trial, its per-view overlap and timing, and the winning patch.

| Experiment | Reference | Candidate |
| --- | --- | --- |
| Parametric hall | Six floors on a 24 × 20 lot | `model-grammar-parametric-hall` from its defaults |
| House | Wall height 3.4 and roof height 4.4 | `model-grammar-house` from its defaults, sketch mode on both sides so no external materials or kit downloads are needed |
| Villa | `model-grammar-detailed-villa` | The same hall generator and controls as the first experiment |

## Reuse in another example

Import `fitGenerator` and `controls` from `./fit.js`. Load the asset using RuntimeGeneratorPlugin from a trusted module. Keep it in the scene and pass the plugin, asset, selected keys, reference views and a capture callback. For example, with a loaded object, a viewer, and an array of views:

```ts
const {generator} = await generators.module(object.userData.generator.url)
const keys = controls(generator).map(c => c.name)
const result = await fitGenerator(generators, object, keys, views, async(pose, index) => {
    // Set the camera and viewport to match views[index].image before capturing.
    setCameraAndViewport(pose, views[index].image)
    return captureVisualFrame(viewer, {gbuffer: true})
})
```

- A view is `{image, pose}` with a known camera, or `{image, initial, landmarks, fitFov?}` for [camera fitting](../reference-fit/README.md). The image needs width, height, RGBA data and a nonempty foreground mask. Supply a matching single-sampled G-buffer or your own mask for the candidate. Keep other objects out of the mask.
- The demo renders targets at 320 × 240 and supplies eight synthetic world-to-pixel correspondences per view. These are fixed calibration points independent of the building. The fitter starts near the correct side, solves each pose and vertical field of view once, then locks the cameras. No target parameters enter the search. Real images need calibration observations or a known pose and a registered foreground mask.
- Only bounded numeric controls participate. The generator declares their names, bounds, steps and defaults. Live values are the starting point. Each patch contains only selected keys. Other values and the seed stay fixed. Steps are anchored at the minimum, omitted steps are continuous. An error restores the starting patch.
- Each distinct candidate calls `generators.regenerate(object, {params})` once, then captures each view in order. Time per trial includes regeneration, capture and comparison. It excludes setup, calibration, UI updates, duplicate proposals and reapplying the winner. Keep the generator deterministic and avoid editing the live object during fitting.
- The loss is one minus mean silhouette intersection over union (IoU), equally weighted per view. After the bounded coordinate search, the fitter checks coupled moves on up to three stepped axes whose individual changes cost least. A wall can grow while a roof shrinks. The final patch stays applied to the live object.
- A view below `minOverlap` (default 0.85) returns `shape-mismatch` even when the mean passes. This diagnoses a failed fit with the chosen controls. A local minimum, poor segmentation or camera calibration may also explain a mismatch. High overlap alone says little about hidden geometry, materials or the uniqueness of the recipe.

Run `npm run test:unit -- tests/unit/generator-fit.test.ts` and `npm run test:e2e -- --grep generator-fit`.
