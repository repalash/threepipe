---
prev:
  text: 'ThinFilmLayerPlugin'
  link: './ThinFilmLayerPlugin'

next:
  text: 'AdvancedGroundPlugin'
  link: './AdvancedGroundPlugin'

aside: false
---

# LayeredMaterialPlugin

[Example](https://threepipe.org/examples/#layered-material-plugin/) &mdash;
[API Reference](https://threepipe.org/plugins/webgi-plugins/docs/classes/LayeredMaterialPlugin.html)

<iframe src="https://threepipe.org/examples/layered-material-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Layered Material Plugin Example"></iframe>

Adds a material extension to `PhysicalMaterial` for a second layer in the cavities of a surface, with its own colour, roughness and metalness, like the patina in the recesses of engraved metal. The cavities are found from the curvature of the surface on screen, so no texture or UV is needed.

This plugin is part of the [`@threepipe/webgi-plugins`](../package/webgi-plugins) package:

```bash
npm install @threepipe/webgi-plugins
```

## Usage

```typescript
import {PhysicalMaterial, ThreeViewer} from 'threepipe'
import {LayeredMaterialPlugin} from '@threepipe/webgi-plugins'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    plugins: [LayeredMaterialPlugin],
})

const material = new PhysicalMaterial({color: '#c58b4e', roughness: 0.3, metalness: 1})
LayeredMaterialPlugin.AddLayeredMaterial(material, {
    cavityColor: new Color('#2f7a6a'), // import {Color} from 'threepipe'
    cavityRoughness: 0.8,
    cutoff: -0.2,
})

// change it later
material.userData._layeredMaterial!.cutoff = -0.5
material.setDirty()

// turn it off
material.userData._layeredMaterial!.enable = false
material.setDirty()
```

The same settings are in the UI of each `PhysicalMaterial`.

## Settings

`material.userData._layeredMaterial`:

| Setting | Default | |
|---|---|---|
| `enable` | `true` | On or off for this material |
| `cutoff` | `-0.65` | Curvature below which the surface is a cavity, -1 to 1: higher covers more |
| `cavityColor` | `#585757` | Colour of the layer |
| `cavityRoughness` | `0.5` | Roughness of the layer |
| `cavityMetalness` | `0.5` | How much the reflections take the colour of the layer, 0 to 1 |
| `cavityScale` | `1` | Sharpness of the change to the rest of the surface |
| `stepSize` | `5` | Strength of the curvature |

## Notes

- The curvature is measured between neighbouring pixels, so the layer changes with the zoom and the resolution.
- It also follows the details of a normal or bump map.
- Saved in glTF files as `WEBGI_materials_layered`.
