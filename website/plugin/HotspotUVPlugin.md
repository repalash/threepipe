---
prev:
    text: 'ShapeTubeExtrudePlugin'
    link: './ShapeTubeExtrudePlugin'

next:
    text: 'GLTFKHRMaterialVariantsPlugin'
    link: './GLTFKHRMaterialVariantsPlugin'

---

# HotspotUVPlugin

[Example](https://threepipe.org/examples/#hotspot-uv-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/geometry/HotspotUVPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/HotspotUVPlugin.html)

Automatic UV mapping for **hotspot textures**. A hotspot texture (or hotspot atlas) is split into rectangles of different
sizes and aspect ratios, and each rectangle is a whole panel with finished edges on all four sides (chamfers, chips, worn
corners). The plugin maps every flat face of a mesh to the rectangle that matches its shape and world size best, so
blockout geometry gets edge detail on every face, with no unwrapping, no baking and no unique textures. One material
can texture a whole level.

Not to be confused with annotation hotspots (points of interest), see [AnnotationsPlugin](../package/plugin-annotations).

```typescript
import {HotspotUVPlugin, PhysicalMaterial} from 'threepipe'

const hotspot = viewer.addPluginSync(HotspotUVPlugin)

const material = new PhysicalMaterial({map, normalMap, roughnessMap})
// the rectangles of the texture, 0-1 from the top left of the image, and the size the whole texture covers in the world
hotspot.setLayout(material, {
    worldSize: 4, // the texture covers 4 x 4 m
    padding: 2 / 1024, // 2 px gutter against mip-map bleeding
    rects: [
        {x: 0, y: 0, w: 0.5, h: 0.5}, // a 2 x 2 m panel
        {x: 0.5, y: 0, w: 0.5, h: 0.25}, // a 2 x 1 m panel
        {x: 0.5, y: 0.5, w: 0.5, h: 0.0625, rotate: false}, // an 8:1 strip, for bevels, kept upright
        // ...
    ],
})

// meshes with this material get hotspot UVs
hotspot.apply(model)  // or hotspot.applyAll() for the whole scene, or the "Apply to selected" button
```

## How it works

For each mesh whose material has a layout (`material.userData.hotspotLayout`):

1. The triangles are split into **islands**: connected faces whose normals stay within `angle` (default 10°) of the
   island's first face. Islands are flat, so a curved surface gives one island per facet, as in a hard surface workflow.
2. Each island gets its **minimum area rectangle** (in its plane), and is turned so that the texture's up is the world
   up on walls (`orientation: 'world'`). Floors and ceilings get the long side of the rectangle along their long side.
3. The **rectangle of the layout** is picked by aspect ratio first (all within `aspectTolerance` of the best are
   candidates), then by world size (the closest), then at random between equal ones (`seed`). A rectangle can be used
   turned by 90° when that fits better, unless it has `rotate: false`.
4. The island's UVs fill the rectangle (inset by `padding`), so the painted edges of the panel land on the edges of the face.

Vertices on the border of two islands are split (a UV seam). The geometry is changed in place, with undo
([UndoManagerPlugin](./UndoManagerPlugin)). The rest of the geometry (other attributes, groups, triangle order) is kept.
Sizes are measured in world space, with the mesh's world transform: a geometry shared by several meshes is mapped once,
for the first one.

With several materials on a mesh, only the triangles of the materials with a layout are mapped. `apply(object, {layout})`
maps every triangle with the given layout instead, without layouts on the materials.

The method is a port of the HotSpot tool of [DreamUV](https://github.com/leukbaars/DreamUV) for Blender (CC0).

## Making a hotspot texture

Draw the rectangles first, then paint (or generate) the panels in them:

- Mix sizes and aspect ratios: squares, 2:1, 4:1, and thin 8:1 strips for bevels and thin sides.
- Keep the content of a rectangle without an up direction (no drips or streaks), as it may be turned. Use
  `rotate: false` for a rectangle that has one. Directional dirt is better as decals on top.
- Leave a gutter between the rectangles (`padding`), or mip-maps bleed the neighbours in at a distance.
- The texture's `flipY` is read from the material's `map` (true for images loaded with three.js loaders, false for glTF).

Normal maps need no tangents: three.js computes the tangent frame from the UVs in the shader when the geometry has no
`tangent` attribute, so turned islands shade right. A `tangent` attribute is computed again after the mapping.

## Without the plugin

The mapping is a function, [hotspotUV](https://threepipe.org/docs/functions/hotspotUV.html), that returns a new geometry
and works in Node.js too:

```typescript
import {hotspotUV} from 'threepipe'

const {geometry, islands} = hotspotUV(mesh.geometry, layout, {matrix: mesh.matrixWorld, seed: 3})
```

## Limits

- Islands are flat: there is no unwrap of curved surfaces, each facet is its own island.
- An island that is not a rectangle (an L shape, a ring) is mapped by its bounding rectangle, so the texture is cut by its outline.
- Trim strips (rows that tile along their length, for long edges) and decals are not supported yet.
- A geometry made by [GeometryGeneratorPlugin](./GeometryGeneratorPlugin) loses the UVs when it is generated again: apply again after.
