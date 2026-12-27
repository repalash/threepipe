---
prev:
    text: 'RenderBatchingPlugin'
    link: './RenderBatchingPlugin'

next:
    text: '@threepipe/webgi-plugins'
    link: '../package/webgi-plugins'

---

# ImpostorPlugin

[Scanned worlds example](https://threepipe.org/examples/#render-batching-showcase/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/rendering/ImpostorPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/ImpostorPlugin.html)

ImpostorPlugin replaces the far copies of an object with an octahedral impostor: one small mesh that faces the camera and shows views of the object baked on the GPU. It is the technique of Fortnite's trees ([Ryan Brucks, 2018](https://shaderbits.com/blog/octahedral-impostors)) and, by fan analysis of its trailers, of GTA VI's distant trees ([vault80](https://vault80.com/blog/impostors-eight-quads/)). A tree of 24,000 triangles becomes 16.

```typescript
import {ThreeViewer, ImpostorPlugin, LOD} from 'threepipe'

const viewer = new ThreeViewer({...})
const impostors = viewer.addPluginSync(ImpostorPlugin)

const tree = new LOD()
tree.addLevel(treeHigh, 0)
tree.addLevel(treeLow, 40)
// a last level, where the tree is smaller on the screen than a frame of the impostor
impostors.addImpostorLevel(tree)
viewer.scene.addObject(tree)
```

## How it works

- **Bake** ([`bakeImpostor`](https://threepipe.org/docs/functions/bakeImpostor.html)): the object is drawn from the directions of the vertices of an octahedral grid (12×12 by default, over the upper half of the sphere for objects not seen from below), each through an orthographic camera fitted to its bounding sphere. Two atlases: albedo and alpha (sRGB), and the normal in the object's space with the depth (half size, as Fortnite's). The empty pixels of each frame are filled from their neighbours, so filtering and mip maps keep the colours at the cut. The bake uses each mesh's colour, map, vertex colours, alpha map, alpha test, normal map and side.
- **Draw**: the camera's direction in the object's space picks the three frames of its triangle of the grid, blended by their weights. Each frame is projected to the camera's ray through the pixel (virtual frame projection) and shifted by its baked depth (one parallax step), so the frames line up while they blend.
- **Light**: the impostor is a `PhysicalMaterial` with the baked normals and the specular, IOR and roughness of the object's main material (the most triangles: a tree's leaves), lit by the scene's lights and environment, with fog and received shadows. Filtered normals lit as one are brighter than the leaves they stand for, each lit on its own: the colour is scaled by the length of the averaged normal (`varianceShading`, after Toksvig 2004).
- **Cutout mesh**: eight horizontal bands, each as wide as the object is at that height over all the frames, as GTA VI's impostors are drawn. They cover a third to half of a quad for a tree, and a band-less quad costs the empty pixels too.
- **Passes**: the material extension of the impostor is in the G-buffer (GBufferPlugin's variant of the material: depth and normals for SSAO and SSR) and in its shadow materials (`customDepthMaterial`, `customDistanceMaterial`), where the light's camera picks the frames: a directional light's shadow is the object seen from the sun. The material's `shadowSide` is `DoubleSide`: three.js draws shadow maps with the other side of a material, which would cull the camera facing mesh.

## LOD and batching

`addImpostorLevel(lod, options)` bakes a level of the LOD (`source`, default the finest) and adds the impostor at the distance where the object covers no more pixels on the screen than a frame (`switchDistance`), or at `options.distance`; never before the level after the source. The levels at or past that distance are removed: the impostor draws those copies. `options.scale`: the scale the copies are drawn at, when the LOD's distances are made for it.

Copies of the LOD (`lod.clone()`) share the impostor's mesh and materials (`ImpostorMesh` keeps its shadow materials on copy, which `Object3D.copy` leaves out). An object with the same meshes gets the impostor already baked, so the scaled prototypes of one scan share one bake. RenderBatchingPlugin batches the impostor level as any LOD level: thousands of far trees in one instanced draw per chunk.

The impostor mesh is not exported (`userData.excludeFromExport`): it is made again from its source.

## At the switch

The scanned forest, each copy alone at its switch distance (camera 15% past it), mesh against impostor, post-processing and cascaded shadows on: the trees' colours within about 10% (fir from 5° above the horizon: 116, 125, 87 against 109, 117, 74; pine: 75, 76, 65 against 64, 64, 55), mean difference 2 to 4 of 255 over the tree, with its shadow on the ground. What differs is the pattern of the leaves (the impostor's pixel is another leaf than the mesh's), which TAA and the distance hide; from 35° above, the fir is about 15% brighter.

## Memory and quality

The switch distance follows from the size of a frame: a 2048² atlas of 12×12 frames (170 pixels each) can stand in for a tree from about half the distance of a 1024² atlas, so it replaces more of the mid levels, at four times the texture memory.

| Atlas | Frames | Frame | Memory (albedo, normal and depth at half size, with mips) |
| --- | --- | --- | --- |
| 1024² | 12×12 | 85 px | about 7 MB |
| 2048² | 12×12 | 170 px | about 28 MB |

In the forest of the scanned worlds example (2,600 trees, 1,200 saplings, M4 Pro, post-processing on, along its path), the trees in 2048² atlases and the saplings and rocks in 1024² (16 impostors, 257 MB): 4,963 draws and 89 ms per frame against 8,079 draws and 105 ms with the meshes alone (post-processing off: 68 against 87 ms). With every impostor in 2048² (388 MB): 78 ms. Objects scaled up into walls (the cove's cliffs, the canyon's walls) keep their meshes there: an impostor that covers much of the screen costs more than its mesh (nine texture reads per pixel and a cut alpha).

## Settings

- `frames` (12): frames per side of the grid. Fewer frames are larger for the same atlas, more frames blend less.
- `atlasSize` (1024): size of the albedo atlas in pixels.
- `hemisphere` (true): views from above the horizon only.
- `bands` (8): horizontal bands of the cutout mesh (0: one quad).
- `parallax` (0.5): the share of the baked depth that shifts the frames into each other.
- `varianceShading` (1): how much the spread of the normals under a pixel darkens it.

Not yet: the impostor's depth is the depth of its mesh (no pixel depth offset), so it meets the ground and other objects along a plane through its center; and the bake runs on the main thread when the LOD is added (tens of milliseconds per object).
