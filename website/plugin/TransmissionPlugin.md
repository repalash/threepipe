---
prev: 
    text: 'SSAOPlugin'
    link: './SSAOPlugin'

next: 
    text: 'CascadedShadowsPlugin'
    link: './CascadedShadowsPlugin'

aside: false
---

# TransmissionPlugin

[Example](https://threepipe.org/examples/#transmission-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/rendering/TransmissionPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/TransmissionPlugin.html)

<iframe src="https://threepipe.org/examples/transmission-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Transmission Plugin Example"></iframe>

The [`TransmissionPlugin`](https://threepipe.org/docs/classes/TransmissionPlugin.html) makes glass look better: `PhysicalMaterial` with `transmission` (three.js `MeshPhysicalMaterial`, glTF `KHR_materials_transmission` and `KHR_materials_volume`). It changes two things in three.js's transmission:

- **How rough glass blurs the scene behind it** ([`mode`](#blur-mode)). three.js samples the mipmaps of the transmission target, a box filter: rough glass looks blocky, and with RGBM it averages encoded values, so it gets darker and blotchy. The plugin samples a Gaussian mip chain instead, and in `depth-aware` mode picks the blur from the distance to the surface behind the glass, so glass close to a surface shows it sharper.
- **Where thick glass looks through itself** ([`refractionModel`](#refraction-model)). three.js refracts once at the front surface and looks a fixed step of `thickness` further. The plugin refracts at the front and at the back surface (the real back faces of the object, or a sphere or slab), then traces the ray to the opaque scene behind in screen space.

```typescript
import {ThreeViewer, GBufferPlugin, TransmissionPlugin} from 'threepipe'

const viewer = new ThreeViewer({
    canvas: document.getElementById('canvas') as HTMLCanvasElement,
    // GBufferPlugin: the depth of the opaque scene, for 'depth-aware' and the trace of the refraction models
    plugins: [GBufferPlugin, TransmissionPlugin],
})

await viewer.load('https://samples.threepipe.org/khronos/GlassVaseFlowers.glb')
```

Add the plugin before the materials are created (like other plugins with a material extension). Without the [`GBufferPlugin`](./GBufferPlugin), `depth-aware` works as `gaussian`, and the refraction models sample the point where the ray leaves the glass, without a trace.

## Blur mode

`mode` sets how rough glass blurs the scene behind it.

| Mode | What the glass samples | Level of the blur |
|---|---|---|
| `mipmap` | the mipmaps three.js generates, as without the plugin | from the roughness only |
| `gaussian` | a Gaussian mip chain in linear HalfFloat colour ([`TransmissionBlurPass`](https://threepipe.org/docs/classes/TransmissionBlurPass.html)), also with MSAA and RGBM | from the roughness only |
| `depth-aware` (default) | the same chain | the cone of the rough surface (GGX) times the distance from the glass to the surface behind it (G-buffer depth) |

- `sigma` (default 1): the standard deviation of the Gaussian of each level, in texels of the level it reads. In `depth-aware` it is a quality setting only: the level is chosen from the exact blur of the chain, so the size of the blur does not depend on it. In `gaussian` it also sets the blur of each level.
- `thicknessWeight` (default 0, `depth-aware`): adds the path inside the glass to the distance behind it. 0 matched path-traced references best for solid glass; a thick flat slab lying on a surface needs about 0.5.

## Refraction model

`refractionModel` sets where a thick glass pixel looks through the glass. A material can have its own model: `material.userData.transmissionRefractionModel`, or **Refraction model** in the material's UI (saved with the material and in glTF extras).

| Model | Exit point and direction | Good for |
|---|---|---|
| `backface` (default) | refracts at the front and at the real back surface of the object, from a render of the back faces of the glass in view (Wyman 2005); the sphere where a pixel has no back face of its own object | solid glass, resin, gems; hollow glass refracts as if solid |
| `sphere` | the sphere of diameter `thickness` tangent at the pixel (Filament) | balls, drops, round shapes |
| `slab` | parallel faces `thickness` apart: the ray leaves in the view direction, shifted (Filament) | panes, flat blocks; wrong at grazing angles on curved shapes |
| `thin` | no offset | windows, sheets, thin shells |
| `fixed` | three.js: one refraction, a step of `thickness`, the screen there | as without the plugin |

Every model but `fixed` traces the exit ray against the G-buffer depth (`traceSteps` steps, refined by a binary search) and falls back to the environment map when the ray leaves the screen. A material with `thickness` 0 is thin-walled (`KHR_materials_volume`): `thin` in every model but `fixed`. The attenuation colour (`attenuationColor`, `attenuationDistance`) absorbs over the path of the model inside the glass.

- `traceSteps` (8, 16 or 32, default 32): the steps of the trace. A change recompiles the transmissive materials.
- `traceThickness` (default 1): the thickness of the surfaces of the depth buffer, in steps of the trace. Smaller lets rays pass behind thin objects; larger makes thin objects block more.

## Cost

The plugin adds a pass only for what is visible: the blur chain in `gaussian` and `depth-aware` while a transmissive object is in view, and the back faces while a material in view uses `backface` (one render of the glass objects). Without glass in view it adds nothing and allocates no target. `mipmap` with `fixed` is three.js's own shader and render.

## Disabling

```typescript
const transmission = viewer.getPlugin(TransmissionPlugin)!
transmission.enabled = false // three.js transmission, as without the plugin

material.userData.pluginsDisabled = true // three.js transmission on one material
```

## Examples

- [Transmission Plugin](https://threepipe.org/examples/#transmission-plugin/): glass scenes with every option and debug views (the blur level, the gap behind the glass, the exit point, the path inside, total internal reflection, where the trace ends, the texture the glass samples).
- [Transmission Test](https://threepipe.org/examples/#transmission-test/): glass balls by roughness and index of refraction.
- [Transmission Models Test](https://threepipe.org/examples/#transmission-models-test/): the refraction models on a sphere, a box, a torus knot and a lens.

## Serialization

`enabled`, `mode`, `sigma`, `thicknessWeight`, `refractionModel`, `traceSteps` and `traceThickness` are saved with the viewer config, see [serialization](../guide/serialization).

## References

- Chris Wyman, [An Approximate Image-Space Approach for Interactive Refraction](https://doi.org/10.1145/1073204.1073310), SIGGRAPH 2005 (`backface`).
- [Filament](https://github.com/google/filament), `refractedRaySolidSphere` and `refractionSolidBox` (`sphere`, `slab`).
- Cigolle et al., [A Survey of Efficient Representations for Independent Unit Vectors](https://jcgt.org/published/0003/02/01/), JCGT 2014 (octahedral normals of the back faces).
