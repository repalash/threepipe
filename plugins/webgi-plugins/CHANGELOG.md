# Changelog for @threepipe/webgi-plugins

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [0.9.0-r187.1] - 2026-12-15

Was 0.8.0-r187.1 (not published), which sorts below the released 0.8.0.

Release candidate of the three.js r187 upgrade lane, under the npm dist-tag `three-r187`, for threepipe 0.8.0-r187.1: the changes listed under [Unreleased] below. Its peer range is `threepipe >=0.8.0-r187.1`: its shaders need the `packingOnce` chunk and the shaders of three.js r186 and later (`AnisotropyPlugin` patches the direct lobe of r186's `RE_Direct_Physical`), which threepipe 0.8.0-r187.1 brings.

## [Unreleased]

### Added

- `TriplanarUVMappingPlugin`, `ThinFilmLayerPlugin` and `LayeredMaterialPlugin`, the material extensions of webgi v0. Files saved with them in the old WebGi editor show them again (`WEBGI_materials_triplanar`, `WEBGI_materials_thin_film_layer`, `WEBGI_materials_layered`), and they are saved in glTF files
  - Triplanar mapping: the base colour, roughness, metalness, normal and bump maps are projected from the three axes, in world or object space, without UVs. Works on materials with `transmission`, which did not compile in v0, and with instanced and batched meshes
  - Thin film: a film of changing colours over the base colour, by view angle and noise
  - Layered: a second layer with its own colour, roughness and metalness in the cavities of a surface, found from its curvature on screen
- `TemporalAAPlugin`: a debug `Split` slider on its pass, like the ones of `SSReflectionPlugin` and `SSGIPlugin`: left of it the current frame without TAA, right of it with TAA. Off (0) it is not compiled in
- `TemporalAAPlugin`: a debug `Clamp history` toggle on its pass (`clamp`, on by default). Off, the history is kept as reprojected, not clamped to the colours around each pixel, so history taken from the wrong place (a moving object without its motion) shows as ghosting. Off, the clamp is compiled out
- `VelocityBufferPlugin`: a debug `split` (0 to 1, not saved with the plugin's settings): left of it the buffer holds the camera's motion only, as without the plugin, so TAA and the screen-space reflections and GI smear moving objects there and the difference shows in one image. Off (0) it is not compiled in
- `SSGIPlugin`: spatiotemporal denoiser (`SSGIPluginPass.denoiser`). The GI history is reprojected with the velocity buffer (or the camera matrices without one) and kept only on the same surface, then a variance-guided a-trous filter cleans what is left (every iteration compares against the temporal variance; SVGF also filters the variance per iteration, which doubled the AO flicker in motion here). The anti-lag test takes the noise of the new samples at least from the history's own variance, so areas where few rays hit do not lose their history whenever a 3x3 window has no hit. GI is now stable while the camera and objects move; before, it reset on every moving frame. Each camera keeps its own history, so virtual cameras (`VirtualCamerasPlugin`) accumulate too; a camera that skips a frame of the main camera starts over and its history is freed. On a device that cannot render half float the history is 8 bits, with the moments and the history length stored scaled (up to 255 frames). New settings: history length in motion and when still, anti-lag, spatial iterations and filter tolerances, and a debug view (raw, temporal, history length, variance)
- `SSGIPluginPass.denoiser` and `SSReflectionPluginPass.denoiser` are threepipe's `SpatioTemporalDenoiser` (exported by `threepipe`, which `TransmissionPlugin` uses too). A change of its settings renders a new frame
- `SSGIPlugin`: `rawTarget` (the trace and its temporal gradient, before the denoiser); on the pass `rawTarget`, `normalDepthTexture`, `warmupPending` and `renderedFrame`
- `SSGIPlugin`: `radianceClamp` setting, a luminance cap on the light read at ray hits (fewer fireflies)
- `SSGIPlugin`: `maxScreenRadius` setting (default 1), an upper bound of the ray length in screen heights at each pixel's depth. A small model in front of a large backdrop (a car in a mountain scene) keeps its contact occlusion without tuning the ray length
- `SSGIPlugin`: temporal gradient, after A-SVGF. Each ray also reads the frame before the last one at its hit point, so the denoiser knows how much the light over the same rays changed. The denoiser moves its history by that change and shortens it in proportion to a change above `gradientThreshold` (10%). After a light moves or changes color, the bounce light now follows in a few frames (Cornell box, light moved from the red to the green wall: 90% settled after 7 frames, was 43; the same change on a still scene: 13 frames, was 27). New denoiser settings `gradientAntiLag` (0 turns it off and skips its reads and the copy of the last frame) and `gradientThreshold`. Costs one more texture read per ray, 9 gradient reads per pixel in the denoiser and one full-screen copy per changing frame (still frames skip it); memory: a copy of the last frame, a second texture on the raw GI target and a scratch target for the spatial filter (the filter used the raw target before). The raw GI target is now always half float (the gradient is signed)
- `SSGIPlugin`: warm-up after a history reset (`warmupFrames`, default 16). After the first frame of a camera, a resize or skipped frames, the GI renders that many frames without its temporal history and as changing frames, so the bounce light builds up (one bounce per frame) before a still image starts to accumulate. Before, a still image started to average under-bounced frames and stayed too dark: GI 11.8% too dark in a closed Cornell box and 17.7% in a sunlit room after 64 still frames; with the warm-up 2.1% in both. `SSGIPluginPass.resetHistory()` starts it by hand, for example after a large lighting change in a still scene
- `SSReflectionPlugin`: trace pass mode (`new SSReflectionPlugin(false)`, `inlineShaderRayTrace = false`), so reflections stay clean while the camera moves. A full-screen pass traces the reflection rays from the G-buffer (the plugin writes each surface's roughness, material roughness times `roughnessMap` on the first uv set, into the free channel x of the G-buffer flags, for each draw: each group of a material array gets its own), and a `SpatioTemporalDenoiser` in reflection mode filters the result. Materials read the denoised reflections; glass and alpha-blended materials, which do not write the G-buffer, still trace inline. The look matches the inline trace (a pixel where any ray hit shows the mean color of its hits). On a rough metal floor at 960x540 in a camera orbit (software WebGL, RMSE on the 0-255 scale in the reflections): frame-to-frame flicker of fine detail 3.92 (inline) -> 0.71, grain 7.7 -> 1.6. A converged still loses the diagonal streaks of the inline trace. Costs a full-screen trace and the denoiser passes and targets. Each camera keeps its own history, as in `SSGIPlugin`. On a device that cannot render half float, every material traces inline. The inline trace stays the default
- `SSReflectionPlugin` trace pass mode: `halfResolutionTrace` (default on) traces one pixel of every 2x2 block per frame, a different one each frame, and upsamples with the depth and normals before the denoiser; steadier in camera motion than the full-resolution trace, at about a quarter of the trace cost
- `SSReflectionPlugin` trace pass mode: `mirrorRoughness` (default 0.1): materials below this roughness trace inline in their own shader, and the trace pass skips them. A mirror needs no denoiser, and the inline trace keeps its detail
- `SpatioTemporalDenoiser`: reflection mode (third constructor argument) with the input `reflectionData` (hit distance and roughness) and the settings `historyClamp`, `parallaxHistory`, `prefilterRadius`, `prefilterMaxRadius` and `historyOnStop`. The history is reprojected with the reflected point behind the surface (Stachowiak 2015); on changing frames a prefilter blurs the raw reflections over half their lobe size on screen and the history is clamped against it; the history is shorter where a glossy reflection and its surface move apart. `historyOnStop` limits the motion history a still image keeps when the camera stops
- `GIComposer`: combines the indirect light of several GI modules in one material patch. A module registers a `GIEnvProvider` with `GIComposer.Get(viewer)`. A provider gives the environment light (`fragmentSample`; per pixel, the active provider with the highest priority that has a value replaces three.js's environment irradiance, and can scale the environment reflection by its share of the open-sky light), the occlusion of the environment light (`fragmentOcclusion`; the minimum over the providers, for the diffuse light and for the reflections, clearcoat included), or both. Where a provider's light holds the occlusion of the scene (`includesOcclusion`), SSGI applies only the material's own AO map there and the occlusion providers do not apply; where it also holds the bounce (`includesBounce`), SSGI adds no bounce there. With SSGI, the darker of its occlusion and the providers' applies; without SSGI the composer applies the providers' occlusion after the AO map. `appliesTo(material)` limits a provider to some materials. With no provider registered the composer registers no material extension and costs nothing; SSGI does not import it

### Changed

- `AnisotropyPlugin` glTF export uses the async `writeMaterialAsync` hook and `processTextureAsync` (three.js r170 made `GLTFExporter` async and no longer calls `writeMaterial`; without this, exported files silently lost the anisotropy extension)
- `LayeredMaterialPlugin` with three.js r187: the cavity layer is applied to the split colours of `PhysicalMaterial` (`diffuseContribution`, `specularColorBlended`, and `specularColor` and `diffuseColor`, which the environment light mixes by the metalness), so the layer looks the same in direct and environment light as with r168
- `AnisotropyPlugin` with three.js r181: the anisotropic lobe is the single-scattering term of `BRDF_GGX_Multiscatter`, which r181 uses for direct lights, so anisotropic materials keep its energy compensation (with r181 the old patch did not find its anchor, and direct light on anisotropic materials was isotropic)
- The shader patches use the metalness-blended colors of three.js r182's `PhysicalMaterial` struct (#32190), `diffuseContribution` and `specularColorBlended`, where they used `diffuseColor` and `specularColor` (now the base color and the dielectric F0): the SSGI patch, the SSR patch, the physical mode of `Reflector2` and `AnisotropyPlugin`. With the old names a metal got the dielectric F0 and its full base color as diffuse color
- `AnisotropyPlugin` with three.js r186: `RE_Direct_Physical` calls `BRDF_GGX` and scales it by `material.multiScatteringCompensation` in place of `BRDF_GGX_Multiscatter` (#34046). The anisotropic lobe takes the place of that `BRDF_GGX` call, with `specularColorBlended` as F0, and the compensation applies to it as to the isotropic lobe; the retroreflection lobe of r186 stays isotropic. With r186 and later the old patch fell back to the pre-r181 path, whose F0 is the dielectric `specularColor` since r182, so an anisotropic metal reflected like a dielectric
- `ShadowMapBaker` (`AdvancedGroundPlugin`) renders its own light space depth of the shadow casters into its own target (`depthTarget`) and compares the ground against it, and no longer changes `renderer.shadowMap.type` on each bake frame. Since three.js r182 each change of the type disposed and created again every shadow map of the scene and set `needsUpdate` on every material, twice on each bake frame. The casters are drawn as three.js draws a shadow map (the shadow side of the material, alpha test, maps, displacement, clipping with `clipShadows`, `customDepthMaterial`, skinning, morph targets, instancing); the baked shadow is the one of `BasicShadowMap` as before, in the same `target` (RGBA8, the packed lit fraction). New `lightsPerFrame` (default 4, saved): the light positions rendered on each frame; the baked shadow at the end is made of the same `maxFrameNumber` light positions for any value. `shadowMapType` is deprecated, has no effect and is not saved; a saved value is ignored, and its UI is removed. The ground material is no longer updated (`needsUpdate`) during a bake, only when the baked map is assigned
- License: Apache 2.0, like threepipe, replacing the webgi Free Forever License of 0.8.0. Releases up to 0.8.0 keep the license they shipped with
- `SSGIPlugin`: new ray estimator. Rays are cosine-weighted and averaged (the old one took the maximum of the rays) and the noise changes on every frame (with `renderManager.stableNoise`, counted from the last history reset, so a still image converges to the same result). The look of existing scenes changes: bounce light is physically scaled, so `intensity` defaults to 1 (was 2), and `falloff` defaults to 0, no distance falloff (was 0.7). `falloff` is now an exponent on the hit distance (it was a multiplier)
- `SSGIPlugin`: scenes saved before this change (they carry `bilateralPass`) map the old defaults to the new ones on load: `intensity` is halved, `falloff` 0.7 becomes 0, and `objectRadius` is halved with `autoRadius` on, which keeps the old ray length (`objectRadius * scene bounding radius`, which the old shader used with `autoRadius` on or off)
- `SSGIPlugin`: `autoRadius` ray length is `2 * objectRadius * scene bounding radius`, so `objectRadius = 1` crosses the scene. With `autoRadius` off, `objectRadius` is the ray length in world units (it was multiplied by the scene bounding radius)
- `SSGIPlugin`: the pass runs after the velocity buffer pass, so it reprojects with this frame's velocities
- `SSGIPlugin`: the GI history is always half float, also when the GI buffer is 8-bit
- `SSGIPlugin`: UI ranges `Ray Count` up to 8 (was 5) and `Step count` up to 32 (was 16)
- `SSGIPlugin`: the GI buffer defaults to half float (`HalfFloatType`), so bounce light above 1 is kept. The half-float targets fall back to 8 bits on a device that cannot render half float (`EXT_color_buffer_half_float`, or `EXT_color_buffer_float` in WebGL2); the temporal gradient is then not used
- `SSGIPlugin`: `smoothEnabled` now turns the denoiser's spatial filter on or off; the bilateral filter pass is removed
- `SSGIPlugin`: the material's own occlusion map (`aoMap`) is kept: the darker of the baked and the screen-space occlusion applies. Before, SSGI removed the baked map, so models with baked occlusion lost their contact shadows
- `SSGIPlugin`: the occlusion also applies to the clearcoat and sheen environment reflections, as three.js does for `aoMap`
- `SSGIPlugin`: SSGI applies only to materials that write the G-buffer. Glass (transmission) and alpha-blended materials no longer get the occlusion of the surface behind them, which darkened their reflections in the shape of that surface
- `SSGIPlugin`: the `Object Radius` slider is labeled `Ray length` and goes down to 0.001 (was 0.01)
- `SSReflectionPlugin`: in trace pass mode the reflection buffer defaults to half float (was 8-bit), and the pass runs after the velocity buffer pass; `sizeMultiplier` must be 1 there (other values are refused with a warning)

### Fixed

- `SSContactShadowsPlugin` with a shadow-casting `SunLight` (three.js r187): the plugin gives each `getShadow` the light direction, and r187's `getSunShadow` called `getShadow` without it, so every physical material failed to compile. `getSunShadow` now takes the light direction too and passes it on, so sun shadows get the contact shadow, as directional and spot light shadows do
- `SSContactShadowsPlugin`: with `CascadedShadowsPlugin` also added (even disabled), materials lit by a light with shadows and no cascades compiled no shader (`'getShadow' : no matching overloaded function found`): of the shadow calls in the lights chunk, only the first (one of the cascades') got the light's direction its `getShadow` takes. Every call gets it now
- `SSGIPlugin`, `SSReflectionPlugin`: a transparent material that draws as opaque (opacity 1, no map or alpha map) but is left out of the G-buffer (`userData.renderToGBuffer` or `renderToDepth` false) took the SSGI and SSR of the surface behind it; it is now treated as not in the G-buffer, as `GBufferRenderPass` does
- `OutlinePlugin` hides the box widget of the `PickingPlugin` with `PickingPlugin.setWidgetHidden`, not `widgetEnabled`, so it does not undo another plugin that hides it (`SelectionOutlinePlugin` of the tweakpane editor), and a removed `OutlinePlugin` stops hiding it (the box stayed off). The box also follows a change of the selection made while the transparency animation runs (a selected line keeps its box). On a threepipe before `setWidgetHidden` it hides the box through `widgetEnabled`, as before
- `SSGIPlugin`, `SSReflectionPlugin`, `SSContactShadowsPlugin`, `AnisotropyPlugin` and the `ShadowMapBaker` extension list the defines they set on materials (`MaterialExtension.ownedDefines`), so they are removed with the plugin
- `AdvancedGroundPlugin` baked shadows (`ShadowMapBaker`): the lights at the scene root (CascadedShadowsPlugin's cascades, ViewOverridesPlugin's lights) keep lighting the scene after a bake. Each bake frame left every other light out (an empty `layers`), but put back only the lights under the model root, so those kept the empty layers and gave no light or shadow. The bake now puts back exactly the lights it changed (`hideLightsExcept`)
- Screen-space effects with an orthographic camera: `SSReflectionPlugin` takes the view direction from the projection (the camera axis in orthographic), `getWorldPositionFromViewZ` (TAA, SSR, SSRTAO) uses the general formula of `screenToView3`, and `traceRay` (`ssrt.glsl`: SSR, SSGI, SSRTAO, contact shadows) scales the depth of a ray clipped at the screen edge with its other components (the depth along it was wrong with an orthographic camera). No change with a perspective camera
- `OutlinePlugin`: its pass still rendered the selection into the outline buffer every frame while the plugin was disabled (only the screen shader was off); the pass now follows the plugin's `enabled`
- `OutlinePlugin`: listeners stayed after the plugin was removed. The PickingPlugin `selectedObjectChanged` listener is managed with `viewer.forPlugin`, and the `document` `mousemove` listener is a named handler removed in `onRemove`
- `SSContactShadowsPlugin` with three.js r182: the contact shadow is added to each `getShadow` (r182 has one for each shadow map type, PCF with a `sampler2DShadow`). The plugin changed the first one only, now the VSM one, so with the default `PCFShadowMap` the materials did not compile
- `SSContactShadowsPlugin` with `CascadedShadowsPlugin`: every directional and spot `getShadow` call gets the light direction, also the four that `CascadedShadowsPlugin` adds; with both plugins a material did not compile
- `AnisotropyPlugin`: the anisotropic lobe passes its dot products to three.js's `D_GGX_Anisotropic( alphaT, alphaB, dotNH, dotTH, dotBH )` in that order; it passed them in Filament's order (`dotTH, dotBH, dotNH`), so the distribution of the direct light used the wrong angles. Anisotropic highlights look different
- `SSContactShadowsPlugin` and the inline ray trace of `SSReflectionPlugin` include `<packing>`, which three.js r182 removed from the material shaders; `ShadowMapBaker` (`AdvancedGroundPlugin`) includes it for its baked map, and `FSShadowMaterial` for `ShadowMaterial`
- `SSContactShadowsPlugin` and the inline ray trace of `SSReflectionPlugin` include `<packing>`, which three.js r182 removed from the material shaders; `ShadowMapBaker` (`AdvancedGroundPlugin`) includes it for its baked map
- `SSGIPlugin`: the GI was always added to the specular reflection, also with SSR on: the patch tested `SSR_ENABLED`, which nothing defines since the port (SSR sets `SSREFL_ENABLED`). With SSR on, the reflections now come from SSR where it traces (roughness below 0.9); rougher surfaces keep the GI
- `SSGIPlugin`: removing and adding the plugin again left the new pass without the G-buffer unpack extension
- `SSGIPlugin`: orthographic cameras: the trace placed its ray origins and hit points with the perspective formula
- `SSGIPlugin`: orthographic cameras: the material read the GI buffer at the point mirrored through the screen centre (it projected `vViewPosition`, which three.js stores negated), so surfaces showed the light and occlusion of other objects
- `VelocityBufferPlugin`: instanced meshes get per-instance motion. The previous model matrix was kept per object, so
  every instance moved with the mesh only (the camera's motion for a static mesh) and TAA and the SSGI/SSR history
  smeared moving instances. The previous instance matrices are kept in a float texture per instanced mesh and read
  in the vertex shader with `texelFetch(gl_InstanceID)`. Removing the plugin releases them (and its listeners on the
  meshes), not only disposing each mesh.
- `VelocityBufferPlugin`: an object with several material groups had no motion in every group after the first (the
  previous matrix was copied at each group's draw); previous matrices now advance once per velocity render.
- `SSReflectionPlugin`: the ray noise is seeded with `ssrFrameIndex` (the frame count since the last change with `renderManager.stableNoise`, so the noise stays the same in motion; the total frame count without it), taken mod 64 with a golden-ratio offset for each block of 64 frames, so a still image keeps getting new samples past 64 frames
- `SSReflectionPlugin`: the non-inline path (`inlineShaderRayTrace = false`) compiles again; `#if SSREFL_ENABLED == 2` ran in the pass material, where the macro is not defined

### Removed

- `SSGIPlugin`: the bilateral filter pass (`SSGIPluginPass.bilateralPass`) and `BilateralFilterPass`; the denoiser's spatial filter replaces it
- `shadersUtils2.calculateGI` (`ssrtao.glsl`), the old GI shader; the trace is in the SSGI pass now

## [0.8.0] - 2026-12-01

### Changed

- License: the webgi Free Forever License replaces the modified GNU GPL-3.0-only notice, from 0.8.0 (including its prereleases, such as 0.8.0-r172.1); see LICENSE and THIRD_PARTY_NOTICES.md. Releases up to 0.7.0 keep the license they carried

### Fixed

- `BloomPlugin` and `DepthOfFieldPlugin`: setting a setting of their pass in code renders again: the bloom Threshold, Soft Threshold, Intensity, Background Bloom and Debug, and the depth of field Depth Range, Near and Far Blur Scale. They changed only the shader values, so a viewer at rest showed the change only at its next render; the Tweakpane panel hid it because its own change marks the viewer dirty. They now call `setDirty` like the settings of `SSAOPluginPass`

## [0.7.0] - 2026-10-24

### Changed

- License unchanged: the modified GNU GPL-3.0-only notice of 0.6.x, see LICENSE; third-party notices in THIRD_PARTY_NOTICES.md
- Package moved into the threepipe plugin layout; the plugins and their API are unchanged
- `peerDependencies`: `threepipe` `>=0.5.1` (was `>=0.4.0`)
- The bundle is no longer minified, like the other threepipe plugins; the package also ships `src`
- Shader provenance: unused helpers and dead code removed; the TAA sharpening and the light sampling are rewritten from their formulas

### Fixed

- `AdvancedGroundPlugin`: planar reflections created a new 1024x1024 render target on every reflection update; the target is now created once, reused, and disposed in `onRemove`
- `WatchHandsPlugin`: a watch without a second hand never moved, and an hour or minute offset change waited for the second hand; any hand off its target rotation now updates all hands
- `SSGIPlugin`: disabling or removing SSGI left SSAO disabled for good; SSGI now gives the SSAO disable key back when it is off or removed
- `SSGIPlugin`: the material's SSGI "Enabled" toggle (`userData.ssgiDisabled`) had no effect on rendering; it now turns SSGI off for that material
- `VelocityBufferPlugin`: the per-material opt-out (`userData.VelocityBuffer.disabled`) worked the wrong way round; it is now passed as the inverse of `renderToGBuffer`
- `VelocityBufferPlugin`: alpha-mapped meshes wrote motion vectors over their cut-out texels (and the alpha map had no UV channel); the velocity shader now applies the alpha test like the GBuffer material
- `AdvancedGroundPlugin`: removing the plugin left the shadow baker's render target, blur material and light in place; `ShadowMapBaker.dispose()` frees them and `onRemove` calls it. `RandomizedDirectionalLight.dispose()` now frees its shadow map

## [0.6.4]

- Fix for SSContact Shadow plugin after threepipe/three.js update

## [0.6.3]

- Ground fix for widget update

## [0.6.2]

- Support for multiple object selection in OutlinePlugin (since threepipe 0.5.0)

## [0.6.1] - 2025-11-07

### Changed

- Compile with tsconfig target ES2020


## [0.6.0] - 2025-11-07

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.4.0](https://github.com/repalash/threepipe/releases/tag/v0.4.0)
- Add `enabled` parameter to `BloomPlugin` constructor
- Updates and type changes for three.js r163
- Some type fixes.
- Compile with tsconfig target ES2022

## [0.5.11] - 2025-10-04

### Changed

- Disable SSAO and SSCS on ground mesh material in `AdvancedGroundPlugin` by setting `userData.ssaoDisabled` and `userData.sscsDisabled` to `true`.

## [0.5.10] - 2025-09-03

### Added

- Add exports field to package.json

## [0.5.9] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to >=[0.2.0](https://github.com/repalash/threepipe/releases/tag/v0.2.0)

## [0.5.7] - 2025-09-01

### Added

- Batching shader snippets in `VelocityBufferPlugin`
- Handle extension cleanup in `VelocityBufferPlugin`, `SSGIPlugin`, `SSReflectionPlugin`

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/webgi-plugins
[0.7.0]: https://github.com/repalash/threepipe/tree/master/plugins/webgi-plugins
[0.5.7]: https://webgi.dev/
