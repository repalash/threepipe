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
[Open world example](https://threepipe.org/examples/#render-batching-world/) &mdash;
[Scanned worlds example](https://threepipe.org/examples/#render-batching-showcase/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/rendering/RenderBatchingPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/RenderBatchingPlugin.html)

RenderBatchingPlugin draws the meshes that share a geometry and a material as one `InstancedMesh` per chunk of the scene. Each scene pass (the G-buffer, the main render, the shadow maps, the velocity buffer) then makes one draw call for them instead of one per mesh. In the `render-batching` example, 1,000 copies of a mesh go from 1,721 to 31 draw calls per frame (G-buffer 854 to 9, main render 856 to 11), and their shadow map from 1,001 to 9.

It is for scenes assembled at runtime: a level editor, procedural placement, objects spawned or duplicated by a game, many copies of the same downloaded model. A glTF exported with `EXT_mesh_gpu_instancing` (as the catalog's worlds are) is already instanced and gains nothing.

In the `render-batching-world` example, an open world of separate copies of catalog models, on an Apple M4 Pro (Chrome), with SSAO, SSR, bloom, TAA and cascaded shadows, a moving camera, median of 60 frames:

| Size | Objects | Meshes | Batching off | Batching on |
| --- | --- | --- | --- | --- |
| medium | 8,862 | 18,201 | 18,514 draws, 135 ms (7 fps) | 1,150 draws, 18 ms (56 fps) |
| large | 21,959 | 44,191 | 44,949 draws, 320 ms (3 fps) | 1,386 draws, 37 ms (27 fps) |
| huge | 43,858 | 87,525 | 88,864 draws, 710 ms (1.4 fps) | 1,455 draws, 74 ms (14 fps) |

A batch is culled as a whole chunk, so it draws more triangles (105 M against 41 M at the large size, all passes), and the GPU becomes the limit. Levels of detail and static props fix both sides. The large world again, trees, rocks and plants as LODs of the catalog's lod0/lod1/lod2 files, batching on, post-processing on (frame = the longer of CPU and GPU):

| Large world | Triangles | CPU | GPU | Frame |
| --- | --- | --- | --- | --- |
| lod0 only | 105 M | 34 ms | 37 ms | 37 ms |
| lod0 only, static props | 105 M | 8 ms | 41 ms | 41 ms |
| LODs | 26 M | 93 ms | 14 ms | 93 ms |
| LODs, static props | 26 M | 17 ms | 15 ms | 17 ms (60 fps) |

LODs cut the triangles four times, but each LOD level is a few more objects in the scene (217,000 at this size), and three.js updates the world matrix of every one every frame: 60 ms. [Static subtrees](#static-subtrees) skip that.

At this many objects, walking the scene graph costs more than the draws. The plugin marks each subtree that the batches draw whole (a placed copy of a model) with `proxiedSubtree`, and the renderer, the shadow maps and the G-buffer pass skip it; `RenderManager.updateMatricesOncePerFrame` updates the world matrices once per frame, not in every pass.

The scene does not change. The meshes stay where they are, with their geometry, material, name and data, so picking, the editor, undo, saving and export work on them as before. The plugin keeps the batches in its own group, which is not saved or exported, and marks each batched mesh with `drawnBy`: the renderer leaves it out and draws the batch in its place.

Needs three-modded 0.168.10011 or newer (`Object3D.drawnBy` and `Object3D.matrixWorldStatic`, see `RenderBatchingPlugin.supported`). With an older three.js, the plugin warns once and batches nothing.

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

## Levels of detail

Copies of a three.js `LOD` (with `autoUpdate` and two levels or more) whose levels have the same meshes, distances and hysteresis form an LOD batch: one `InstancedMesh` per mesh of each level, per chunk (by the position of the LOD). Each copy picks its level from its distance to the main camera as `LOD.update` does, hysteresis included, and is an instance of that level's meshes. A copy that changes level moves to the other level's instances, and only the instances that changed are uploaded. A chunk whose copies are all at one level, and that lies inside that level's distances, picks no level at all.

A level may be empty (an `Object3D` with no mesh): the copy is not drawn past that distance, as ground cover in a game. The copies keep `getCurrentLevel()` and the visibility of their levels as `LOD.update` sets them.

A level with a mesh that cannot be batched (more than `maxTriangles`, as the near levels of a dense scan, or transparent) is left to three.js: it culls and draws each copy at that level, and the other levels are batched. Near copies are few and heavy, so culling each one is worth its draw call; far copies are many and light, and go in the batches. A LOD that cannot be batched at all (a light, a hidden or selected part, no batchable level) is left to three.js, and none of its meshes is batched on its own: the LOD shows and hides them every frame.

```typescript
const tree = new LOD()
tree.addLevel(lod0, 0, 0.1)
tree.addLevel(lod1, 70, 0.1)
tree.addLevel(lod2, 170, 0.1)
for (const p of positions) {
    const copy = tree.clone() // shares the geometries and materials
    copy.position.copy(p)
    viewer.scene.addObject(copy)
}
// the copies are batched by level
```

The `render-batching-showcase` example builds scenes of dense photogrammetry in this way: Poly Haven scans of 1 to 17 million triangles (cliffs, rocks, trees, ships), each as a LOD of four levels made by `npm run assets -- scan-lods` (meshoptimizer: 600k, 120k, 24k and 5k triangles; foliage thinned by leaf instead of simplified), placed thousands of times. Each level's switching distance is where its triangles would be about 2 pixels on screen.

## Static subtrees

A world of placed props does not move. Set `matrixWorldStatic` (three-modded) on the group that holds them: the scene does not update their world matrices every frame, and the plugin does not check them for moves every frame, only after a change in the scene or `refresh()`. Each LOD level is a few objects, so a large LOD world has hundreds of thousands of them; walking them all is most of the frame without it (see the numbers above).

`setDirty()` on an object in a static subtree updates its world matrices (the editor, the gizmos and the object UI call it). After moving one in code without `setDirty()`, call `updateMatrixWorld()` on it and `refresh()`; after moving the static group itself, set its `matrixWorldNeedsUpdate`.

```typescript
const props = new Object3D()
props.matrixWorldStatic = true
viewer.scene.addObject(props)
```

## Chunks


A batch is culled by the camera as a whole, so the plugin splits the scene into chunks, and a batch only holds the meshes of one chunk:
- `auto` (default): `chunksPerAxis` cells (default 4) along the longest side of the scene bounds.
- `fixed`: cells of `chunkSize` world units.
- `none`: one batch per key for the whole scene.

More chunks cull better and draw more calls.

A batch whose instances are heavy (at least `cullTriangles`, default 4,000: the near levels of a dense scan) is culled instance by instance before each render instead: its buffer has one list for each camera, the instances in view of that render's camera, and for a shadow caster the ones each shadow camera sees (each cascade of `CascadedShadowsPlugin`, a spot light; a point light all), and each draw takes the list of its camera. A shadow map so draws the same triangles as three.js culling each object (the cove of the showcase: 192 M with batching and without); the shadow lists are made only in a render that draws the shadow maps (threepipe draws them when the scene or the view changed). Without it, a chunk of heavy copies around the camera is drawn whole, behind it too: in the forest of the `render-batching-showcase` example, 58 M triangles a frame against 23 M for three.js culling each object; with it, 27 M. Set `cullTriangles` to 0 to cull by chunk only.

## Changes

Before each render, the instances follow the world matrices of their meshes, so a moved or animated mesh moves its instance. A change in the scene (an object added or removed, a material or geometry swapped, visibility) or in the selection checks the groups again, and only the batches whose meshes changed are built again. `refresh()` checks them again from code.

GPU picking (`GPUPickingPlugin`) draws the meshes themselves, not the batches (`renderer.userData.drawProxiedObjects`), so a pick returns the mesh.

## Measuring

`PerfPanelPlugin` shows the draw calls of each pass (the By pass row, `stats.passes`), with and without the plugin.
