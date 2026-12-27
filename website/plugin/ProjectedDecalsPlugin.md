---
prev:
    text: 'ParallaxMappingPlugin'
    link: './ParallaxMappingPlugin'

next:
    text: 'CanvasSnapshotPlugin'
    link: './CanvasSnapshotPlugin'

---

# ProjectedDecalsPlugin

[Example](https://threepipe.org/examples/#projected-decals-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/material/ProjectedDecalsPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/ProjectedDecalsPlugin.html)

Decals projected in the material, with no decal geometry. A **projector** is a box in the scene; every
`PhysicalMaterial` inside a box shows a rectangle of the decal atlas, mixed into its color (and its roughness)
before the lighting, so the decal is lit like the surface. A projector covers whatever is in its box (the floor and an
object on it at once), and moving, turning or scaling it costs nothing: nothing is rebuilt.

For decals that are geometry (saved as meshes, edge decals along a trim row) see [DecalsPlugin](./DecalsPlugin).

```typescript
import {ProjectedDecalsPlugin, Object3DWidgetsPlugin, TransformControlsPlugin} from 'threepipe'

const decals = viewer.addPluginSync(ProjectedDecalsPlugin)
decals.setAtlas(atlasTexture, {
    rects: [
        {name: 'splat', x: 0, y: 0, w: 0.5, h: 0.5},
        {name: 'hazard', x: 0, y: 0.5, w: 1, h: 0.25},
    ],
})
// or the atlas of DecalsPlugin: decals.useMaterial(decalsPlugin.material)

// a world point and the normal of the surface there (+z of the box points out of it)
decals.addProjector(point, normal, {rect: 0, size: 2, rotation: 0.4})
decals.placing = true // or: a click on a surface adds one (needs PickingPlugin)
```

## Projectors

A projector is any object with `userData.projectedDecal`:

| Setting | Default | |
| --- | --- | --- |
| `rect` | 0 | the rectangle of the atlas layout |
| `opacity` | 1 | |
| `maxAngle` | 70 | surfaces turned more than this (degrees) from the box's +z get no decal, with a soft edge |
| `roughness` | -1 | the roughness where the decal is, -1 keeps the surface's |
| `screen` | false | drawn over the lit image by [ScreenSpaceDecalsPlugin](./ScreenSpaceDecalsPlugin) instead of in the materials |
| `blend` | `'alpha'` | in screen mode: `'alpha'` paints over, `'multiply'` darkens |

Its world matrix is the box: -0.5 to 0.5 on each axis, scaled by the object's scale (width, height, depth), the decal
projected along -z. `addProjector` makes one (an `Object3D` in the scene's model root, with undo), as wide as `size`,
as high as the rectangle's aspect, half as deep as its longer side. Projectors are saved with the scene like any object; the
atlas is set from code.

`addProjector(point, normal, {parent})` puts the projector in another object, so it follows it. The box stays where it
was asked in world space. Under a parent whose scale is not uniform, a box turned against the parent's axes would need
shear, which an object's position, rotation and scale cannot hold: it then goes in the nearest ancestor where it fits
exactly (`placeInParent`), with a warning. It never goes above the model root, which projectors are drawn from and
saved with: if the model root itself is scaled unevenly, the box is the closest one without shear there.

With [Object3DWidgetsPlugin](./Object3DWidgetsPlugin) each projector shows its box (a `DecalProjectorHelper`
widget); a click on the box selects the projector, to move it with [TransformControlsPlugin](./TransformControlsPlugin).

## How it works

A material extension (on every compatible `PhysicalMaterial`, unless `material.userData.projectedDecals` is
`false`): the vertex shader passes the world position (after skinning, morphs, batching and instancing); the fragment
shader, after the normal maps and before the lighting, takes each projector, maps the point into its box, tests that
it is inside and that the surface faces the projector, and mixes the atlas into `diffuseColor` (and `roughnessFactor`)
by the decal's alpha. The projection (a projector matrix, a facing test against the normal, alpha blending into the
diffuse color) follows [three-projected-material](https://github.com/marcofugaro/three-projected-material) (MIT), here
with boxes, an atlas, and a material extension, so the meshes keep their own materials.

The projectors are sent as uniforms each frame (5 vec4 each), up to `MAX_PROJECTED_DECALS` (16): the count is a
uniform, so adding or removing a projector does not compile the materials again, and another atlas is only a new
uniform value. Turning the plugin off, or setting the first atlas, compiles them again.

## Limits

- 16 projectors at a time; more are left out (with a warning).
- The decal is in the color and roughness only, not in the normal (no relief).
- Every material in the box gets the decal, also one behind another (as all projected decals): keep boxes shallow, or
  turn a material off with `userData.projectedDecals = false`.
- Each pixel of each material loops over the projectors: many large materials with many projectors cost fill rate.
