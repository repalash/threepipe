---
prev:
    text: 'HotspotUVPlugin'
    link: './HotspotUVPlugin'

next:
    text: 'GLTFKHRMaterialVariantsPlugin'
    link: './GLTFKHRMaterialVariantsPlugin'

---

# DecalsPlugin

[Example](https://threepipe.org/examples/#hotspot-uv-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/geometry/DecalsPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/DecalsPlugin.html)

Mesh decals: extra geometry over a surface with a transparent decal material. Decals are children of the mesh they
are on (`userData.decal`), so they move with it and are saved with the scene like any mesh. Every change has undo
([UndoManagerPlugin](./UndoManagerPlugin)).

- **Edge decals**: the band of the walls under their top edge (leaks, drips) or above their bottom edge (dirt,
  splashes), laid along a tiling row of the decal atlas around the whole object without a break.
- **Placed decals**: a rectangle of the decal atlas projected on the faces under it, at a click or from code.

It is the decal half of a hotspot workflow ([HotspotUVPlugin](./HotspotUVPlugin)): the hotspot texture has no up
direction, so directional dirt goes on decals.

```typescript
import {DecalsPlugin} from 'threepipe'

const decals = viewer.addPluginSync(DecalsPlugin)
// the atlas: rows as wide as the texture for edge decals, other rectangles for placed decals
decals.material = decals.createMaterial(decalTexture, {
    worldSize: 4, // the texture covers 4 x 4 m: a row 1/8 high is a 0.5 m band
    rects: [
        {name: 'leaks', x: 0, y: 0, w: 1, h: 1 / 8},
        {name: 'dirt', x: 0, y: 1 / 8, w: 1, h: 1 / 8},
        {name: 'hazard', x: 0, y: 0.25, w: 0.5, h: 1 / 8},
        {name: 'arrow', x: 0.5, y: 0.25, w: 0.25, h: 0.25},
    ],
})

decals.addEdgeDecals(building, {edge: 'top', row: 0, height: 0.9}) // leaks under the roof edge
decals.addEdgeDecals(building, {edge: 'bottom', row: 1, height: 0.5}) // dirt at the base
decals.placeDecal(wall, point, normal, {rect: 2, size: 2}) // world point and normal, e.g. from a raycast
decals.placing = true // or: a click places the decal picked in the UI (needs PickingPlugin)
```

## Edge decals

`addEdgeDecals(object, {edge, height, row})` makes, for each mesh of the object:

1. The walls: faces whose normal is within `maxSlope` (45°) of horizontal, grouped into the walls that touch.
2. The band: each group clipped to `height` under its highest point (`edge: 'top'`) or over its lowest (`'bottom'`).
3. A shell: the band moved out by the plugin's `offset` (2 mm) along the average normal of the faces at each point,
   so walls that meet at a corner still share it (no crack).
4. UVs with [hotspotUV](./HotspotUVPlugin#trims) onto the rows of the atlas (or the `row` given): the band's
   pieces are chained around the object, so the leaks run on without a break, and stay upright (edge decal rows are
   never turned).

The texture of a row has to repeat along x, and its `wrapS` must be `RepeatWrapping`. A wall drawn with `BackSide`
gets its band on its back, the side shown; a `DoubleSide` wall gets it on its front.

## Placed decals

`placeDecal(target, point, normal, {rect, size, rotation})` projects a rectangle of the atlas along `-normal` on the
faces of `target` inside a box `size` wide (its height follows the rectangle's aspect). Faces turned more than
`maxAngle` (80°) from the decal's direction are left out, so a decal does not wrap onto the back of a thin wall. With
`placing` on (Place decals in the UI), a click on a mesh places the decal picked in Decal, with the Decal size and
Decal rotation, instead of selecting. Only faces the mesh draws get a decal (its draw range, the groups of visible
materials), and on the back of a `DoubleSide` or `BackSide` face the decal is on the side seen, turned toward it.

On an `InstancedMesh`, pass `{instanceId}` to place the decal on that instance (a click does this): the decal is
a child of the InstancedMesh and is made with the instance's matrix (`surfaceMatrix(object, instanceId)`). It does
not follow a later change of the instance's matrix.

The geometry is made by `projectDecalGeometry(mesh, projector, size, {rect, maxAngle})`, a port of three.js'
[DecalGeometry](https://threejs.org/docs/#examples/en/geometries/DecalGeometry) (MIT) with the facing limit and the
UVs in a rectangle of an atlas. Like DecalGeometry, it is made once: a decal does not follow a change of the mesh.

## The decal material

`createMaterial(map, layout)` makes a transparent `PhysicalMaterial` drawn over the surface: no depth write and a
polygon offset against flicker. The layout goes in `material.userData.hotspotLayout`, as for HotspotUVPlugin, and
is saved with the material.

Decal meshes are not selectable (`userData.userSelectable = false`), cast no shadow, and are left alone by
HotspotUVPlugin. `removeDecals(object)` (Remove decals of selected) removes the decals of an object and its children.

## Limits

- Decals are geometry: many of them on dense meshes cost triangles and draw calls; they do not follow a deformation
  (skinning, morph targets) or a later change of the mesh.
- Edge bands follow world up: walls with an overhang or a slope above `maxSlope` get none.
- `addEdgeDecals` skips an `InstancedMesh`: its instances can be turned differently, so one band does not fit them all.
