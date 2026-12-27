---
prev:
  text: 'AnisotropyPlugin'
  link: './AnisotropyPlugin'

next:
  text: 'ThinFilmLayerPlugin'
  link: './ThinFilmLayerPlugin'

aside: false
---

# TriplanarUVMappingPlugin

[Example](https://threepipe.org/examples/#triplanar-uv-mapping-plugin/) &mdash;
[API Reference](https://threepipe.org/plugins/webgi-plugins/docs/classes/TriplanarUVMappingPlugin.html)

<iframe src="https://threepipe.org/examples/triplanar-uv-mapping-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Triplanar UV Mapping Plugin Example"></iframe>

Adds a material extension to `PhysicalMaterial` that projects its textures from the three axes and blends them by the direction of the surface, instead of using the UVs of the mesh. Use it for models without UVs, like CAD files and scans, or with stretched ones. The texture has the same size on every object.

This plugin is part of the [`@threepipe/webgi-plugins`](../package/webgi-plugins) package:

```bash
npm install @threepipe/webgi-plugins
```

## Usage

```typescript
import {PhysicalMaterial, ThreeViewer} from 'threepipe'
import {TriplanarUVMappingPlugin} from '@threepipe/webgi-plugins'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    plugins: [TriplanarUVMappingPlugin],
})

const material = new PhysicalMaterial({map: texture, normalMap: normalTexture})
TriplanarUVMappingPlugin.AddTriplanarMapping(material, {scaleFactor: 2, blendFactor: 4})

// change it later
material.userData._triplanarMapping!.scaleFactor = 1
material.setDirty()

// turn it off
material.userData._triplanarMapping!.enable = false
material.setDirty()
```

The same settings are in the UI of each `PhysicalMaterial`.

## Settings

`material.userData._triplanarMapping`:

| Setting | Default | |
|---|---|---|
| `enable` | `true` | On or off for this material |
| `scaleFactor` | `1` | Scale of the texture coordinates: higher is a smaller pattern |
| `blendFactor` | `1` | Sharpness of the blend between the three projections, 1 and up |
| `offsetFactor` | `0` | Part of the blend that is cut off, 0 to 0.5 |
| `fixToObject` | `false` | Project in the space of the object, so the textures move with it. Off, they are fixed to the world |

## Notes

- The base colour, roughness, metalness, normal and bump maps are projected. Other maps (ambient occlusion, emissive, alpha) use the UVs.
- The `repeat`, `offset` and `rotation` of the projected textures are not used: set `scaleFactor`.
- Set the wrapping of the textures to `RepeatWrapping`.
- Saved in glTF files as `WEBGI_materials_triplanar`.
