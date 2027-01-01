---
prev: 
    text: 'SSAOPlugin'
    link: './SSAOPlugin'

next: 
    text: 'TransmissionPlugin'
    link: './TransmissionPlugin'

---

# ScreenSpaceDecalsPlugin

[Example](https://threepipe.org/examples/#projected-decals-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/pipeline/ScreenSpaceDecalsPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/ScreenSpaceDecalsPlugin.html)

Decals drawn over the lit image: a fullscreen pass after the render and before the tone mapping reads the depth and
normals of the G-buffer, finds the world position of each pixel, and blends the decals of the projectors inside it.
They land on **any opaque surface whatever its material** (unlit, custom shaders) and cost the same whatever the
scene, but they are **not lit**.

It draws the projectors of [ProjectedDecalsPlugin](./ProjectedDecalsPlugin) (and its atlas) whose settings have
`screen: true`; the material extension of that plugin leaves those out. The same projector can switch between the two.

```typescript
import {ProjectedDecalsPlugin, ScreenSpaceDecalsPlugin} from 'threepipe'

const projected = viewer.addPluginSync(ProjectedDecalsPlugin)
viewer.addPluginSync(ScreenSpaceDecalsPlugin) // adds GBufferPlugin
projected.setAtlas(atlas, layout)

// dirt multiplied over whatever is under it
projected.addProjector(point, normal, {rect: 0, size: 2, screen: true, blend: 'multiply'})
// a sign painted over the lit color
projected.addProjector(point2, normal2, {rect: 1, size: 1, screen: true, blend: 'alpha'})
```

## Blend modes

- `'multiply'`: the lit color times the decal's color, by its alpha. Darkening marks (dirt, soot, stains, wet
  patches) look right, as they take the lighting of the surface under them.
- `'alpha'` (default): the decal's color over the lit color, by its alpha. It is not shaded: right for signs, glowing
  or stylised marks, too bright in shadow for painted ones (use the material decals of ProjectedDecalsPlugin there).

## Compared with the decals in the materials

| | ProjectedDecalsPlugin (in the materials) | ScreenSpaceDecalsPlugin (over the image) |
| --- | --- | --- |
| Lighting | lit like the surface (color and roughness) | not lit (multiply takes the light under it) |
| Surfaces | `PhysicalMaterial` | any opaque surface in the G-buffer |
| Cost | in every material's pixels, for its projectors | once per screen pixel |
| Transparent objects | on them | behind them, drawn over them |
| Shader compiles | every receiving material, once | its own pass, once; no material |

## Limits

- Not lit, see the blend modes.
- Transparent objects are not in the G-buffer depth: a decal behind glass is drawn over the glass.
- Up to 16 projectors in screen mode, like the material decals.
- With no projector in screen mode the pass draws nothing (and copies nothing).
