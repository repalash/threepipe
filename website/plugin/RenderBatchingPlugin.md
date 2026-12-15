---
prev:
    text: 'ViewOverridesPlugin'
    link: './ViewOverridesPlugin'

next:
    text: '@threepipe/webgi-plugins'
    link: '../package/webgi-plugins'

---

# RenderBatchingPlugin

[Example](https://threepipe.org/examples/#render-batching/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/rendering/RenderBatchingPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/RenderBatchingPlugin.html)

RenderBatchingPlugin draws the meshes that share a geometry and a material as one `InstancedMesh` per chunk of the scene. Each scene pass (the G-buffer, the main render, the shadow maps, the velocity buffer) then makes one draw call for them instead of one per mesh. In the `render-batching` example, 1,000 copies of a mesh go from 1,721 to 31 draw calls per frame (G-buffer 854 to 9, main render 856 to 11), and their shadow map from 1,001 to 9.

The scene does not change. The meshes stay where they are, with their geometry, material, name and data, so picking, the editor, undo, saving and export work on them as before. The plugin keeps the batches in its own group, which is not saved or exported, and marks each batched mesh with `drawnBy`: the renderer leaves it out and draws the batch in its place.

Needs three-modded 0.168.10011 or newer (`Object3D.drawnBy`, see `RenderBatchingPlugin.supported`). With an older three.js, the plugin warns once and batches nothing.

```typescript
import {ThreeViewer, RenderBatchingPlugin} from 'threepipe'

const viewer = new ThreeViewer({...})
const batching = viewer.addPluginSync(RenderBatchingPlugin)

// the batches are built before the next render, and follow the scene
console.log(batching.batchCount, batching.batchedCount)
```

## What is batched

A mesh is batched when it is visible, opaque (not transparent, no transmission), has one material and no morph targets, is not skinned, instanced or batched, has no custom depth or G-buffer material, has at most `maxTriangles` triangles, and is not selected (`PickingPlugin`: the outline draws the selected objects). Set `userData.batchDisabled` on a mesh to keep it out.

Meshes with the same key are one batch, from `minInstances` meshes (default 2). The key is the material, the geometry, whether the mesh is mirrored (a negative scale: mirrored meshes have their own batch, which carries the mirror), `castShadow`, `receiveShadow`, `renderOrder`, the layers, `frustumCulled` and the chunk.

Meshes with the same material and different geometries are not batched yet (that needs `BatchedMesh`, with the three.js of a later three-modded lane).

## Chunks

A batch is culled by the camera as a whole, so the plugin splits the scene into chunks, and a batch only holds the meshes of one chunk:
- `auto` (default): `chunksPerAxis` cells (default 4) along the longest side of the scene bounds.
- `fixed`: cells of `chunkSize` world units.
- `none`: one batch per key for the whole scene.

More chunks cull better and draw more calls.

## Changes

Before each render, the instances follow the world matrices of their meshes, so a moved or animated mesh moves its instance. A change in the scene (an object added or removed, a material or geometry swapped, visibility) or in the selection checks the groups again, and only the batches whose meshes changed are built again. `refresh()` checks them again from code.

GPU picking (`GPUPickingPlugin`) draws the meshes themselves, not the batches (`renderer.userData.drawProxiedObjects`), so a pick returns the mesh.

## Measuring

`PerfPanelPlugin` shows the draw calls of each pass (the By pass row, `stats.passes`), with and without the plugin.
