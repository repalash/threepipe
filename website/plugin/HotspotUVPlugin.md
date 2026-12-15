---
prev:
    text: 'PathToolPlugin'
    link: './PathToolPlugin'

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

## Trims

A row as wide as the texture is a row of a **trim sheet**: it tiles along u (its `tile` is true unless set to `false`;
a narrower rectangle cannot tile, as wrapping repeats the whole width). Long thin faces are laid along a row instead of
being stretched into a rectangle:

- An island that no rectangle fits within `aspectTolerance` gets the row whose world height is closest to its short
  side (within `trimFit`, 2 times by default). Its long side runs along u, scaled evenly so its short side fills the
  row, past 1, starting at a random point (`seed`).
- **Chains**: islands of the same height that share the edge at their ends, with the same up, are laid one after the
  other along a row, so the texture runs on without a break: the facets of a cylinder's band, the four sides of a slab,
  a bevel around a top. A closed loop is scaled to a whole number of repeats (at most half a repeat of stretch), so it
  has no seam. A chain that a rectangle fits stays panels.
- The plugin sets `wrapS` to `RepeatWrapping` on the textures of a material whose layout has a row (undone with the
  UVs). A texture put on the material later needs it too, and a texture made for a trim sheet should repeat along x.

`trims: false` uses the rows as rectangles, `chains: false` lays every island on its own (Trims and Chains in the UI).

## Ready made layouts and guide images

The plugin has ready made layouts, `hotspotLayoutPresets` (the Layout dropdown of its UI):

| Layout | Rectangles | The texture covers |
| --- | --- | --- |
| `basic` | 17: 2 x 2 m panels down to 8:1 strips | 4 x 4 m |
| `large-panels` | big panels for walls and floors, a row of strips | 8 x 8 m |
| `fine` | smaller panels, three rows of strips, for detailed props | 4 x 4 m |
| `trims-and-panels` | three full-width rows at the top for long edges, panels and strips below | 4 x 4 m |

For each, **Download guide image** gives a PNG of the rectangles with black lines between them, and **Download
layout** its JSON. Paint the panels over the guide, or give it to an image model to fill (see below), then use the
texture with that layout:

```typescript
const layout = hotspot.getPreset('trims-and-panels')
await hotspot.downloadGuide(layout)          // hotspot-guide-layout.png, or hotspot.guideImage(layout) for the Blob
hotspot.setLayout(material, layout)          // once the texture painted on the guide is on the material
```

`generateHotspotLayout({grid, seed, largest, maxAspect, trimRows, stripRows, detail})` makes a new layout: it cuts a
grid again and again until every rectangle has a power-of-two aspect ratio (1:1, 2:1, 4:1, 8:1), with full-width rows
at the top (`trimRows`) and rows of 8:1 strips at the bottom (`stripRows`). The same seed gives the same layout.
`hotspotGuideSVG(layout, {size, lineWidth, labels, fill})` draws any layout as an SVG string (also in Node.js);
`labels: true` writes the name of each rectangle with an arrow to its top, to check the mapping (as in the example's
Show rectangles), not for an image model, which would paint the letters.

## Making a hotspot texture

With an image model: give it the guide image and ask for one map at a time in the same conversation, so the maps line
up, for example:

1. "Fill each rectangle of this guide with a concrete panel with chamfered, worn edges and seams on the lines. Top
   down, flat light, no perspective." (the color map)
2. "Remove the streaks and drips: the panels are turned when used." (content without an up direction, see below)
3. "Now the normal map of the same texture." and "Now the roughness map: rough concrete, smoother where it is worn,
   on the edges."

Check the result against the guide: the seams have to stay on its lines. The maps are drawn, not computed from one
another, so they can disagree a little; a height map turned into a normal map in an image editor is more exact.
Check the terms of the model before using its images in public work.

By hand, draw the rectangles first, then paint the panels in them:

- Mix sizes and aspect ratios: squares, 2:1, 4:1, and thin 8:1 strips for bevels and thin sides.
- Keep the content of a rectangle without an up direction (no drips or streaks), as it may be turned. Use
  `rotate: false` for a rectangle that has one. Directional dirt is better as decals on top.
- Leave a gutter between the rectangles (`padding`), or mip-maps bleed the neighbours in at a distance.
- The texture's `flipY` is read from the material's atlas: its `map`, else its first other texture (a normal or roughness atlas without a color map); true for images loaded with three.js loaders, false for glTF. `apply(object, {flipY})` sets it.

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
- Rows tile along u only (no tiling columns), and a chain needs islands with the same up (a turned island breaks it).
- Decals are not supported yet.
- A geometry made by [GeometryGeneratorPlugin](./GeometryGeneratorPlugin) loses the UVs when it is generated again: apply again after.
