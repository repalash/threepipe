---
prev:
  text: 'TriplanarUVMappingPlugin'
  link: './TriplanarUVMappingPlugin'

next:
  text: 'LayeredMaterialPlugin'
  link: './LayeredMaterialPlugin'

aside: false
---

# ThinFilmLayerPlugin

[Example](https://threepipe.org/examples/#thin-film-layer-plugin/) &mdash;
[API Reference](https://threepipe.org/plugins/webgi-plugins/docs/classes/ThinFilmLayerPlugin.html)

<iframe src="https://threepipe.org/examples/thin-film-layer-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Thin Film Layer Plugin Example"></iframe>

Adds a material extension to `PhysicalMaterial` for a film of changing colours over the base colour, like oil on water, a soap bubble or heat-treated metal. The hue of one layer follows the view angle, the hue of the other follows noise. It is an artistic effect: for a physically based one use the `iridescence` of `PhysicalMaterial`.

This plugin is part of the [`@threepipe/webgi-plugins`](../package/webgi-plugins) package:

```bash
npm install @threepipe/webgi-plugins
```

## Usage

```typescript
import {PhysicalMaterial, ThreeViewer} from 'threepipe'
import {ThinFilmLayerPlugin} from '@threepipe/webgi-plugins'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    plugins: [ThinFilmLayerPlugin],
})

const material = new PhysicalMaterial({roughness: 0.2, metalness: 1})
ThinFilmLayerPlugin.AddThinFilmLayer(material, {filmFactor: 0.8})

// change it later
material.userData._thinFilmLayer!.filmFactor = 0.5
material.setDirty()

// turn it off
material.userData._thinFilmLayer!.hasThinFilm = false
material.setDirty()
```

The same settings are in the UI of each `PhysicalMaterial`.

## Settings

`material.userData._thinFilmLayer`:

| Setting | Default | |
|---|---|---|
| `hasThinFilm` | `true` | On or off for this material |
| `filmFactor` | `0.3` | How much of the film is mixed into the base colour, 0 to 1 |
| `baseLayerFactors` | `[0.3, 0.6, 1, 0.9]` | Hue, saturation and value of the layer that follows the view angle, and its weight |
| `noiseLayerFactors` | `[0.7, 0.5, 0.9, 0.7]` | Hue, saturation and value of the layer that follows the noise, and its weight |
| `colorNoiseParams` | `[0.5, 0.5, 0.5, 0.7]` | Scale of the noise in u and v, its randomness and its smoothness |

## Notes

- The noise uses the UVs of the mesh.
- Saved in glTF files as `WEBGI_materials_thin_film_layer`.
