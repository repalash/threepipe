---
prev:
  text: 'DepthOfFieldPlugin (Depth of Field)'
  link: './DepthOfFieldPlugin'

next:
  text: 'AnisotropyPlugin'
  link: './AnisotropyPlugin'

aside: false
---

# SSGIPlugin (Screen Space Global Illumination Plugin)

[Example](https://threepipe.org/examples/#ssgi-plugin/) &mdash;
[API Reference](https://threepipe.org/plugins/webgi-plugins/docs/classes/SSGIPlugin.html)

<iframe src="https://threepipe.org/examples/ssgi-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe SSGI Plugin Example"></iframe>

Screen Space Global Illumination (SSGI) Plugin adds realistic indirect lighting to the scene by simulating light bounces and diffuse reflections using screen-space ray-tracing, creating natural ambient lighting that responds to scene geometry and colors.

The SSGIPlugin implements an advanced screen-space ray-tracing algorithm that traces rays from surface points through the depth buffer to gather indirect illumination from visible surfaces. This creates physically-plausible global illumination effects including color bleeding, soft shadows, and ambient occlusion without the computational cost of traditional ray-tracing or light probes.

## Features

- **Screen-Space Ray-Traced Global Illumination**: Traces multiple rays per pixel to gather indirect light
- **Color Bleeding**: Simulates light bouncing between colored surfaces
- **Combined AO and GI**: Single pass for both ambient occlusion and global illumination
- **Stable in Motion**: A spatiotemporal denoiser reprojects the GI history with the velocity buffer and filters what is left, so GI stays stable while the camera and objects move
- **Follows Light Changes**: A temporal gradient shortens the history where the light changed, so bounce light follows a moved light within a few frames
- **Configurable Ray Count**: Balance quality vs performance with adjustable ray samples
- **Automatic Radius Calculation**: Adapts to scene scale automatically
- **Per-Material Control**: Enable or disable SSGI for individual materials
- **SSAO Compatibility**: Automatically disables SSAOPlugin when enabled to avoid conflicts
- **GBuffer Integration**: Leverages depth and normal data for accurate ray-tracing
- **Velocity Buffer Support**: Works with motion vectors for temporal stability
- **Progressive Rendering**: Higher quality with progressive frame accumulation
- **Debug Split View**: Compare SSGI on/off side-by-side

## Installation

This plugin is part of the [`@threepipe/webgi-plugins`](../package/webgi-plugins) package:

```bash
npm install @threepipe/webgi-plugins
```

## Basic Setup

```typescript
import {ThreeViewer, GBufferPlugin, SSAAPlugin, BaseGroundPlugin} from 'threepipe'
import {SSGIPlugin, VelocityBufferPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'

const viewer = new ThreeViewer({
    canvas: document.getElementById('canvas'),
    msaa: false,
    plugins: [
        GBufferPlugin, 
        SSAAPlugin, 
        TemporalAAPlugin, 
        VelocityBufferPlugin
    ]
})

// Enable stable noise for cleaner results
viewer.renderManager.stableNoise = true

// Add SSGI plugin
const ssgi = viewer.addPluginSync(new SSGIPlugin())

// Add ground after SSGI for proper ordering
viewer.addPluginSync(new BaseGroundPlugin())

// Load environment
await viewer.setEnvironmentMap('environment.hdr', {
    setBackground: true
})

// Load model - SSGI applies automatically
await viewer.load('model.glb')
```

With this setup, all physically-based materials will receive realistic indirect lighting that responds to nearby geometry and colors, creating a more grounded and believable scene.

## Configuration

### Global Illumination Quality

Control the quality and strength of global illumination:

```typescript
const ssgiPass = ssgi.pass

// Ray count: number of rays traced per pixel (1-8)
ssgiPass.rayCount = 4 // Balanced (default)
ssgiPass.rayCount = 8 // Maximum quality
ssgiPass.rayCount = 2 // Better performance

// Step count: ray-marching steps per ray (1-32)
ssgiPass.stepCount = 8  // Balanced (default)
ssgiPass.stepCount = 16 // Higher accuracy
ssgiPass.stepCount = 4  // Faster but less accurate

// Intensity: strength of indirect lighting (0-4)
ssgiPass.intensity = 1    // Default, physically scaled bounce light
ssgiPass.intensity = 1.5  // Stronger GI effect
ssgiPass.intensity = 0.5  // Subtle GI
```

Rays are cosine-weighted and averaged, and the noise changes every frame, so the bounce light is physically scaled at `intensity = 1`. Higher ray and step counts produce smoother, more accurate global illumination but at a performance cost. Lower values are suitable for real-time applications or less powerful hardware.

### Spatial Parameters

Configure the spatial behavior of the ray-tracing:

```typescript
const ssgiPass = ssgi.pass

// Auto radius: automatically calculate ray distance based on scene
ssgiPass.autoRadius = true // Default, recommended

// Ray length (objectRadius, 0.001-10): with autoRadius, a fraction of the scene diameter (1 crosses the scene);
// without, world units
ssgiPass.objectRadius = 1   // Default
ssgiPass.objectRadius = 0.2 // A small model inside a large scene, with autoRadius

// Max screen radius: upper bound of the ray length in screen heights at each pixel's depth (0.05-2)
ssgiPass.maxScreenRadius = 1 // Default: a model in front of a large backdrop keeps its contact occlusion

// Tolerance: ray-marching tolerance (0.1-5)
ssgiPass.tolerance = 1   // Default
ssgiPass.tolerance = 1.5 // More forgiving, smoother
ssgiPass.tolerance = 0.5 // Stricter, more detailed

// Bias: prevents self-intersection artifacts (-0.3 to 0.3)
ssgiPass.bias = 0.001 // Default, minimal bias
ssgiPass.bias = 0.01  // Reduce self-shadowing artifacts
```

The `autoRadius` setting is recommended as it adapts to the scene bounds. Turn it off to give the ray length in world units, for example 5 m inside a room. Scenes saved with older versions are mapped to the new ray length on load.

### Visual Tuning

Fine-tune the appearance of global illumination:

```typescript
const ssgiPass = ssgi.pass

// Power: contrast/falloff curve for GI (0-3)
ssgiPass.power = 1.1 // Default
ssgiPass.power = 1.5 // Stronger contrast
ssgiPass.power = 0.8 // Softer, more uniform

// Falloff: exponent of the distance falloff of hits along a ray (0-4)
ssgiPass.falloff = 0   // Default, no falloff (physically based)
ssgiPass.falloff = 1.5 // Keeps the occlusion and bounce close to contact

// Radiance clamp: luminance cap of the light read at a hit, against fireflies from highlights (0.5-64)
ssgiPass.radianceClamp = 8 // Default
```

The `power` parameter is the exponent on the visibility that darkens the environment light. `falloff` keeps the effect near contact when raised. Raise `radianceClamp` for scenes whose lit surfaces are brighter than 8 (physical light units).

### Denoiser

The GI is denoised over time and space (`ssgiPass.denoiser`, a `SpatioTemporalDenoiser`):

1. **Temporal**: the history is reprojected with the velocity buffer (or the camera matrices without one) and kept only on the same surface. It accumulates up to `maxHistory` frames in motion and `maxHistoryStill` frames when still. An anti-lag test shortens it where the new samples disagree, and a temporal gradient (each ray also reads the frame before the last one at its hit) shortens it where the light changed. Each camera keeps its own history, so virtual cameras (`VirtualCamerasPlugin`) are denoised over time too.
2. **Spatial**: a variance-guided a-trous filter cleans what is left, along surfaces (edge-stopping on luminance, normal and depth).

```typescript
const ssgiPass = ssgi.pass
const denoiser = ssgiPass.denoiser

// The spatial filter on or off (the temporal part stays)
ssgiPass.smoothEnabled = true // Default, recommended

denoiser.maxHistory = 16        // Frames of history while moving (default)
denoiser.maxHistoryStill = 256  // Frames of history when still (default)
denoiser.antiLag = 1            // Shortens the history where new samples disagree (0 off)
denoiser.gradientAntiLag = 1    // Shortens it where the light changed (0 off, also its cost)
denoiser.gradientThreshold = 0.1
denoiser.spatialIterations = 4  // A-trous iterations (0 off)

// Debug views: 0 none, 1 raw, 2 temporal, 3 history length, 4 variance
denoiser.debugView = 1
```

After a history reset (the first frame of a camera, a resize or skipped frames), the GI renders `warmupFrames` (default 16) changing frames before a still image starts to accumulate, so the bounce light builds up first. Call `ssgiPass.resetHistory()` after a large lighting change in a still scene to start one by hand.

### GI Toggle

Enable or disable global illumination independently:

```typescript
const ssgiPass = ssgi.pass

// Toggle GI on/off (still calculates AO when disabled)
ssgiPass.giEnabled = true  // Default, full SSGI
ssgiPass.giEnabled = false // Only ambient occlusion
```

When `giEnabled` is false, the plugin functions primarily as an ambient occlusion effect without the color bleeding and indirect lighting contributions.

## Buffer Configuration

Configure the render target for custom quality/performance trade-offs:

```typescript
import {HalfFloatType, UnsignedByteType} from 'threepipe'

// Create with custom buffer settings
const ssgi = new SSGIPlugin(
    HalfFloatType,  // Buffer type: HalfFloatType or UnsignedByteType
    1.0,            // Size multiplier: 0.5 for half-res, 1.0 for full-res
    true            // Enabled by default
)

viewer.addPluginSync(ssgi)
```

Using `HalfFloatType` provides higher precision for better quality but uses more memory. Lower `sizeMultiplier` values (e.g., 0.5) can significantly improve performance by computing SSGI at a lower resolution, though with some quality loss.

## Per-Material Control

Control SSGI behavior on individual materials:

```typescript
// Disable SSGI for specific material
material.userData.ssgiDisabled = true

// Re-enable
material.userData.ssgiDisabled = false

// Disable all ambient occlusion effects
material.userData.ssaoDisabled = true

// Disable all plugin effects
material.userData.pluginsDisabled = true
```

This is useful when certain materials shouldn't receive global illumination, such as emissive surfaces, skyboxes, or special effects.

## Rendering Control

Configure when and how SSGI renders:

```typescript
const ssgiPass = ssgi.pass

// Render with camera movement (vs. only after stabilization)
ssgiPass.renderWithCamera = true // Default, real-time
ssgiPass.renderWithCamera = false // Only render when stationary
```

Setting `renderWithCamera` to false can improve performance during camera movement by only computing SSGI when the camera stops, useful for progressive rendering workflows.

## Debug Mode

Use split-screen debug mode to compare with/without SSGI:

```typescript
const ssgiPass = ssgi.pass

// Split screen at position (0-1, left to right)
ssgiPass.split = 0.5 // 50% split - left without, right with SSGI
ssgiPass.split = 0   // No split, full SSGI (default)
ssgiPass.split = 0.7 // 70% split
```

The split view is invaluable for tuning SSGI parameters and demonstrating the effect to others.

## Performance Considerations

SSGI is computationally expensive. Here are optimization strategies:

### For Better Performance:
- Reduce `rayCount` (2-3 instead of 4)
- Lower `stepCount` (4-6 instead of 8+)
- Use `sizeMultiplier: 0.5` for half-resolution
- Set `renderWithCamera: false` for progressive rendering
- Disable `smoothEnabled` (the spatial filter) or lower `denoiser.spatialIterations` if performance is critical

### For Better Quality:
- Increase `rayCount` (4-8)
- Increase `stepCount` (16-32)
- Use `HalfFloatType` for buffer
- Keep `smoothEnabled` on
- Ensure `VelocityBufferPlugin` is active (the denoiser reprojects its history with it) and `TemporalAAPlugin`
- Enable stable noise: `viewer.renderManager.stableNoise = true`
- Use progressive rendering for static scenes

## Integration with Other Plugins

### Recommended Plugin Stack

```typescript
import {
    ThreeViewer, 
    GBufferPlugin, 
    SSAAPlugin,
    BaseGroundPlugin,
    ProgressivePlugin
} from 'threepipe'
import {
    SSGIPlugin,
    VelocityBufferPlugin,
    TemporalAAPlugin,
    BloomPlugin
} from '@threepipe/webgi-plugins'

const viewer = new ThreeViewer({
    canvas: document.getElementById('canvas'),
    plugins: [
        GBufferPlugin,           // Required for SSGI
        SSAAPlugin,              // Anti-aliasing
        VelocityBufferPlugin,    // Motion vectors for the denoiser
        TemporalAAPlugin,        // Temporal anti-aliasing
        ProgressivePlugin,       // Progressive quality
        BloomPlugin              // Post-processing
    ]
})

// Add SSGI before ground/environment plugins
const ssgi = viewer.addPluginSync(new SSGIPlugin())

// Add ground and other plugins after
viewer.addPluginSync(new BaseGroundPlugin())
```

### Plugin Compatibility

- **Required**: `GBufferPlugin` - Provides depth and normal data
- **Recommended**: `VelocityBufferPlugin` - Motion vectors for the denoiser's reprojection (moving objects keep their history)
- **Recommended**: `TemporalAAPlugin` - Reduces noise over time
- **Recommended**: `ProgressivePlugin` - Accumulates quality in static scenes
- **Compatible**: `BloomPlugin`, `SSReflectionPlugin` (can be used together)
- **Conflicts**: `SSAOPlugin` - SSGI automatically disables SSAO when enabled

### Other GI Modules (GIComposer)

GI modules register a provider with the `GIComposer` of the viewer, which combines them in one material patch. A
provider gives the environment light of a material (lightmaps, environment shadows), the occlusion of the environment
light (a sky visibility grid), or both.

- Environment light: per pixel, the active provider with the highest priority that has a value replaces three.js's
  environment irradiance. Where its light already holds the occlusion of the scene (`includesOcclusion`), SSGI applies
  only the material's own AO map there; where it also holds the bounce light (`includesBounce`), SSGI adds no bounce
  there (it would count part of it twice).
- Occlusion: the minimum over the providers. With SSGI the darker of SSGI's occlusion and the providers' applies;
  without SSGI the composer applies it after the material's AO map.

```typescript
import {GIComposer, GIEnvProvider} from '@threepipe/webgi-plugins'

const provider: GIEnvProvider = {
    id: 'myLight', // in the material cache key: letters, digits and _
    priority: 1, // the highest priority with a value for a pixel gives its environment light
    isActive: () => true,
    includesOcclusion: () => true,
    specularOcclusion: () => true, // scale the environment reflection by this light / the open environment
    fragmentPars: 'uniform float myLightScale;',
    fragmentSample: 'giEnvSample = vec4(iblIrradiance * myLightScale, 1.0);', // a > 0.01: this pixel has a value
    // fragmentOcclusion: 'giOccSample = vec2(diffuseVisibility, specularVisibility);',
    uniforms: {myLightScale: {value: 0.5}},
    appliesTo: (material) => !material.transparent, // optional: only some materials
}
GIComposer.Get(viewer).register(provider)
// GIComposer.Get(viewer).unregister(provider)
```

With no provider registered, the composer adds no code to the materials.

### Plugin Ordering

The SSGI plugin should be added **before** ground and environment plugins to ensure proper rendering order:

```typescript
// Correct order
viewer.addPluginSync(new SSGIPlugin())
viewer.addPluginSync(new BaseGroundPlugin())

// If ground is added first, you'll see a console warning
```

## Common Use Cases

### Architectural Visualization

```typescript
const ssgi = viewer.addPluginSync(new SSGIPlugin(HalfFloatType, 1.0))
const ssgiPass = ssgi.pass

ssgiPass.rayCount = 4
ssgiPass.stepCount = 16
ssgiPass.autoRadius = false
ssgiPass.objectRadius = 5 // metres: rays cross the room
ssgiPass.maxScreenRadius = 1.5
ssgiPass.smoothEnabled = true

// Use progressive rendering for best quality
viewer.renderManager.stableNoise = true
```

### Product Visualization

```typescript
const ssgi = viewer.addPluginSync(new SSGIPlugin(HalfFloatType, 1.0))
const ssgiPass = ssgi.pass

ssgiPass.rayCount = 4
ssgiPass.stepCount = 16
ssgiPass.objectRadius = 0.2 // A fifth of the scene diameter
ssgiPass.bias = 0.005 // Reduce self-shadowing
ssgiPass.smoothEnabled = true
```

### Real-Time Interactive

```typescript
const ssgi = viewer.addPluginSync(new SSGIPlugin(UnsignedByteType, 0.5))
const ssgiPass = ssgi.pass

ssgiPass.rayCount = 2
ssgiPass.stepCount = 6
ssgiPass.renderWithCamera = true
```

### Static Scene (Maximum Quality)

```typescript
const ssgi = viewer.addPluginSync(new SSGIPlugin(HalfFloatType, 1.0))
const ssgiPass = ssgi.pass

ssgiPass.rayCount = 8
ssgiPass.stepCount = 32
ssgiPass.smoothEnabled = true
ssgiPass.renderWithCamera = false // Progressive only

viewer.renderManager.stableNoise = true
```

## Technical Details

### Algorithm Overview

The SSGI algorithm works in several stages:

1. **Ray Generation**: Cosine-weighted rays are generated per pixel in the hemisphere around the surface normal, with noise that changes every frame
2. **Ray Marching**: Each ray is traced through the depth buffer using iterative steps
3. **Intersection Testing**: When a ray hits geometry, the color of the last frame at that point is read (capped by `radianceClamp`), so bounces add up over frames
4. **Accumulation**: The ray samples are averaged into the GI (rgb) and the occlusion (alpha)
5. **Temporal Denoising**: The history is reprojected with the velocity buffer, kept on the same surface, and shortened where the samples or the light changed
6. **Spatial Denoising**: A variance-guided a-trous filter cleans what is left along surfaces
7. **Material Integration**: Final SSGI is applied to materials during rendering

### Buffer Requirements

- Requires `GBufferPlugin` for depth and normal data
- Render targets: the GI buffer that the materials read (`HalfFloatType` by default, or `UnsignedByteType`), the raw trace with its temporal gradient, two history targets, a scratch target for the spatial filter, a copy of the last frame's G-buffer and, with the gradient on, a copy of the last frame
- The raw, history and scratch targets use half float, or 8 bits on a device that cannot render half float (the gradient is then not used)
- Optional velocity buffer for the reprojection of the history

### Shader Integration

SSGI integrates at the material level, modifying the lighting calculation:
- Adds indirect diffuse lighting based on ray-traced samples
- Darkens areas with low sample visibility (ambient occlusion)
- Respects material roughness and metalness properties
- Compatible only with `PhysicalMaterial` (PBR materials)

## Limitations

- **Screen-Space Only**: Can only reflect/illuminate what's visible on screen
- **No Off-Screen Lighting**: Objects outside the view frustum don't contribute
- **Performance Cost**: Ray-tracing per pixel is expensive, especially at high quality
- **Disocclusion**: Surfaces that appear from behind others start without history and are noisier for a few frames
- **Edge Bleeding**: Near screen edges, GI may show artifacts or missing information
- **Material Compatibility**: Only works with physically-based materials

## API Reference

See the [SSGIPlugin API documentation](https://threepipe.org/plugins/webgi-plugins/docs/classes/SSGIPlugin.html) for detailed information on all properties and methods.

## Related Plugins

- [SSReflectionPlugin](./SSReflectionPlugin) - Screen-space reflections for metallic surfaces
- [SSContactShadowsPlugin](./SSContactShadowsPlugin) - Enhanced contact shadows
- [TemporalAAPlugin](./TemporalAAPlugin) - Temporal anti-aliasing for noise reduction
- [VelocityBufferPlugin](./VelocityBufferPlugin) - Motion vectors for temporal effects
- [BloomPlugin](./BloomPlugin) - HDR bloom and glow effects
