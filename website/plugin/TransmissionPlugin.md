---
prev: 
    text: 'ScreenSpaceDecalsPlugin'
    link: './ScreenSpaceDecalsPlugin'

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

The [`TransmissionPlugin`](https://threepipe.org/docs/classes/TransmissionPlugin.html) makes glass look better: `PhysicalMaterial` with `transmission` (three.js `MeshPhysicalMaterial`, glTF `KHR_materials_transmission` and `KHR_materials_volume`). It changes four things in three.js's transmission:

- **How rough glass blurs the scene behind it** ([`mode`](#blur-mode)). three.js samples the mipmaps of the transmission target, a box filter: rough glass looks blocky, and with RGBM it averages encoded values, so it gets darker and blotchy. The plugin samples a Gaussian mip chain instead, and in `depth-aware` mode picks the blur from the distance to the surface behind the glass, so glass close to a surface shows it sharper.
- **Where thick glass looks through itself** ([`refractionModel`](#refraction-model)). three.js refracts once at the front surface and looks a fixed step of `thickness` further. The plugin refracts at the front and at the back surface (the real back faces of the object, a sphere or slab, or every glass surface along the ray), then traces the ray to the opaque scene behind in screen space.
- **Glass seen through glass** ([`sortedTransmission`](#glass-through-glass)). three.js transmissive objects see only the opaque scene: a liquid in a glass, or a glass behind another, disappears behind the glass in front. The plugin draws the glass objects one after the other, the farthest first, each over the glass drawn before it.
- **Rough glass, sampled** ([`sampled`, `denoise`](#sampled-rough-glass)). Rough glass refracts through a sampled rough interface, as EEVEE does, accumulated while the camera is still, or denoised every frame.

```typescript
import {ThreeViewer, GBufferPlugin, ProgressivePlugin, TransmissionPlugin} from 'threepipe'

const viewer = new ThreeViewer({
    canvas: document.getElementById('canvas') as HTMLCanvasElement,
    // GBufferPlugin: the depth of the opaque scene, for 'depth-aware' and the trace of the refraction models;
    // ProgressivePlugin: frames while the camera is still, so the denoised rough glass converges
    plugins: [GBufferPlugin, ProgressivePlugin, TransmissionPlugin],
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
- `thicknessWeight` (default 0.5, `depth-aware`): adds this share of the path inside the glass to the distance behind it. 0.5 matched Blender Cycles (GGX glass) best for solid glass and thick slabs.

## Refraction model

`refractionModel` sets where a thick glass pixel looks through the glass. A material can have its own model: `material.userData.transmissionRefractionModel`, or **Refraction model** in the material's UI (saved with the material and in glTF extras).

| Model | Exit point and direction | Good for |
|---|---|---|
| `backface` (default) | refracts at the front and at the real back surface of the object, from a render of the back faces of the glass in view (Wyman 2005); the sphere where a pixel has no back face of its own object | solid glass, resin, gems; hollow glass refracts as if solid |
| `sphere` | the sphere of diameter `thickness` tangent at the pixel (Filament) | balls, drops, round shapes |
| `slab` | parallel faces `thickness` apart: the ray leaves in the view direction, shifted (Filament) | panes, flat blocks |
| `thin` | no offset | windows, sheets, thin shells |
| `traced` | every glass surface along the ray, ray traced in a BVH of the glass (three-mesh-bvh), with the index and absorption of each material, the inner reflections, and total internal reflection | hollow glass, thick bottoms, liquids in glass, glass behind glass |
| `peeled` | the same path, with the surfaces from depth-peeled layers of the glass on the screen ([`TransmissionPeelPass`](https://threepipe.org/docs/classes/TransmissionPeelPass.html)) instead of a BVH | the same, and skinned or morphed glass; surfaces off the screen or behind more than `peelLayers` layers are missed |
| `fixed` | three.js: one refraction, a step of `thickness`, the screen there | as without the plugin |

Every model but `fixed` traces the exit ray against the G-buffer depth (`traceSteps` steps, refined by a binary search) and falls back to the environment map when the ray leaves the screen. A material with `thickness` 0 is thin-walled (`KHR_materials_volume`): `thin` in every model but `fixed`. The attenuation colour (`attenuationColor`, `attenuationDistance`) absorbs over the path of the model inside the glass.

- `traceSteps` (8, 16 or 32, default 32): the steps of the trace. A change recompiles the transmissive materials.
- `traceThickness` (default 1): the thickness of the surfaces of the depth buffer, in steps of the trace. Smaller lets rays pass behind thin objects; larger makes thin objects block more.
- `peelLayers` (2, 4, 6 or 8, default 6, `peeled`): the surfaces along a view ray the model can follow. A glass wall is 2, a liquid inside 2 more. Each layer is one more render of the glass and an RGBA float texture of the render size.

### `traced` and three-mesh-bvh

`traced` needs [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) (0.9.5 or newer), an optional dependency of threepipe: install it and give the plugin a loader, or the module.

```typescript
// with a bundler: three-mesh-bvh goes in its own chunk, loaded the first time a traced material is in view
viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))

// or the module, when the page already has it
import * as bvh from 'three-mesh-bvh'
viewer.addPluginSync(new TransmissionPlugin(true, {lib: bvh}))
```

Without options the plugin loads `three-mesh-bvh` with a native dynamic import, which needs an import map entry (CDN builds). Until it is loaded, traced materials render with `sphere`. The BVH is of the static geometry, in world space: it is built again only when the traced meshes, their geometry, transforms or materials change. Instanced, skinned and morphed meshes are not traced: a `traced` material on them is drawn with `sphere`, also where it is traced on other meshes (use `peeled` for them).

## Glass through glass

`sortedTransmission` (default on) draws the transmissive objects one at a time, the farthest first, each over the scene with the glass drawn before it, so a liquid in a glass and a glass behind another are seen through the glass in front, with every refraction model. The plugin finds the objects that overlap on the screen (the rectangles of their outlines: the convex hull of the vertices) and puts them in layers: the blur chain is made again only before an object that overlaps glass drawn since the last refresh, and only in the rectangle that changed. When no glass overlaps another, the frame is drawn as without it, at no cost. An object inside another one (ice in water) refracts by the ratio of the two indices of refraction.

- `sortedGlassDepth` (`off`, `layers` or `refresh`, default `refresh`): how the exit ray of a glass meets the glass drawn before it, so a liquid fills its glass up to the walls. `refresh` adds the front faces of the glass drawn at each refresh of the chain; `layers` renders them once, a channel per layer (up to 4); `off` traces to the opaque scene only. Not for `traced` and `peeled`, which meet the glass along the ray themselves.

It needs a blur mode other than `mipmap`, and works with MSAA and RGBM.

A `traced` or `peeled` ray goes through glass with `transmission` 1 only, and takes the absorption, the `color` tint and the `roughness` of each glass it enters: the rough glass on the way widens the blur of what is seen through it, and with sampling (`sampled`, `denoise`) the ray goes through a sampled microfacet there. The values are the material's own, not its maps. A partly diffuse material (`transmission` below 1) or a blended one (`transparent`, `opacity` below 1) stops it like an opaque surface: the glass in front samples that object, shaded and blended, in the scene drawn before it. Without `sortedTransmission`, that scene doesn't have the object yet.

Known limit: `traced` (or `peeled`) glass behind glass of another model, with more of its own model in front, is counted twice. With traced glass A at the back, glass B of another model in the middle and traced glass C in front, drawing B puts A into the scene behind, and C then sees A both in that scene and along its own ray. Use one model for glass that overlaps this way.

## Sampled rough glass

The blur chain is a good estimate of rough glass, but a single blur level per pixel. Two options sample the rough surface instead (refraction models other than `fixed`):

- `sampled` (default on): while [`ProgressivePlugin`](./ProgressivePlugin) accumulates frames with jitter ([`SSAAPlugin`](./SSAAPlugin)), each frame refracts through one sampled rough interface and keeps only part of the blur, so the accumulated frames converge to the rough lobe. As in Blender's EEVEE, the first refraction of thick glass goes along the dominant direction of its lobe and the exit is sampled from the visible GGX normals (spherical caps, Dupuy and Benyoub 2023). `traced` and `peeled` sample a GGX microfacet at each glass surface they cross. While the camera moves, the blur is used.
- `sampleRoughnessScale` (default 1.6): the roughness of the sampled exit, as a scale of the material's GGX alpha. EEVEE uses the material's own (1), which blurs less than light crossing two rough surfaces; 1.6 spreads one sampled surface as two (a Monte Carlo fit), the look the blur is calibrated to against Blender Cycles.
- `denoise` (default on): every frame, moving or not, rough glass (roughness above 0) is sampled with one ray of its lobe per pixel in a separate render (its random numbers from the renderer's blue noise, `renderManager.blueNoiseTexture`, so the noise of a frame is fine-grained), then denoised as EEVEE denoises its traced rays ([`TransmissionRayDenoiser`](https://threepipe.org/docs/classes/TransmissionRayDenoiser.html)): each pixel reuses up to 16 rays of its neighbours, weighted by how likely its own lobe sends light their way over how likely they were sampled (Stachowiak 2015), then a temporal pass clamped to the new light around the pixel, then a small bilateral filter where it is still noisy. The glass reads the result. While the view is still, the passes average the light itself and the temporal pass keeps a plain running mean, so a still view converges to the same light as `sampled` (EEVEE's averages in log space and its clamp darken small bright lights and narrow the blur; they stay in motion, where they cut the noise). Two more renders of the glass objects and three full-screen passes, only with rough glass in view. `traced` and `peeled` glass, and glass with `dispersion` (a path per colour), keeps its own ray (no reuse): the spatial pass measures how noisy the same glass around it is, and the temporal and bilateral passes filter it. In the sorted render, glass over a part of the scene refreshed for glass behind it takes the prefiltered blur; the rest stays denoised.

::: warning Add ProgressivePlugin with `denoise`
The denoiser converges over the frames, and a still view only gets more frames from [`ProgressivePlugin`](./ProgressivePlugin). Without it, rendering stops a frame or two after the camera does, and rough glass stays as noisy as in motion.
:::

## Cost

The plugin adds a pass only for what is visible: the blur chain in `gaussian` and `depth-aware` while a transmissive object is in view, the back faces while a material in view uses `backface` (one render of the glass objects), the peeled layers for `peeled`, the BVH for `traced` (built once for a static scene), the denoiser for rough glass, and the refreshes of the chain only where glass overlaps glass. Without glass in view it adds nothing and allocates no target. `mipmap` with `fixed` is three.js's own shader and render.

With `traced` and `peeled`, a material with `dispersion` (three.js r163) splits each ray into its three colour channels, as three.js does; while a glass with dispersion is among the glass of the model, glass without it is traced per channel too (three traces instead of one), so the colours of the glass behind it stay apart.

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
- [Glass Cornell Box](https://threepipe.org/examples/#glass-cornell-box/): glassware with liquids and ice, frosted glass, and the path tracer to compare.

## Serialization

`enabled`, `mode`, `sigma`, `thicknessWeight`, `refractionModel`, `traceSteps`, `traceThickness`, `peelLayers`, `sampled`, `sampleRoughnessScale`, `denoise`, `sortedTransmission` and `sortedGlassDepth` are saved with the viewer config, see [serialization](../guide/serialization).

## References

- Chris Wyman, [An Approximate Image-Space Approach for Interactive Refraction](https://doi.org/10.1145/1073204.1073310), SIGGRAPH 2005 (`backface`).
- [Filament](https://github.com/google/filament), `refractedRaySolidSphere` and `refractionSolidBox` (`sphere`, `slab`).
- Cigolle et al., [A Survey of Efficient Representations for Independent Unit Vectors](https://jcgt.org/published/0003/02/01/), JCGT 2014 (octahedral normals of the back faces).
- Cass Everitt, [Interactive Order-Independent Transparency](https://developer.nvidia.com/content/interactive-order-independent-transparency), NVIDIA 2001 (`peeled`).
- Walter et al., [Microfacet Models for Refraction through Rough Surfaces](https://doi.org/10.2312/EGWR/EGSR07/195-206), EGSR 2007 (`sampled`: the density of a refracted direction, and the microfacets of `traced` and `peeled`).
- Dupuy and Benyoub, [Sampling Visible GGX Normals with Spherical Caps](https://doi.org/10.1111/cgf.14867), HPG 2023 (`sampled`).
- Stachowiak, [Stochastic Screen-Space Reflections](https://advances.realtimerendering.com/s2015/index.html), SIGGRAPH 2015 (`denoise`: the ray reuse).
- Blender EEVEE, its ray tracing and ray denoiser (the sampling of thick glass and the three passes of `denoise`, written from its behaviour).
- Christoph Peters, [Free blue noise textures](https://momentsingraphics.de/BlueNoise.html), CC0 (the random numbers of `sampled` and `denoise`); Roberts, [The Unreasonable Effectiveness of Quasirandom Sequences](https://extremelearning.com.au/unreasonable-effectiveness-of-quasirandom-sequences/), 2018 (their shift each frame).
