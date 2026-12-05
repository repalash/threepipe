# Changelog for @threepipe/webgi-plugins

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [0.9.0-r187.1] - 2026-12-05

Was 0.8.0-r187.1 (not published), which sorts below the released 0.8.0.

Release candidate of the three.js r187 upgrade lane, under the npm dist-tag `three-r187`, for threepipe 0.8.0-r187.1: the changes listed under [Unreleased] below. Its peer range is `threepipe >=0.8.0-r187.1`: its shaders need the `packingOnce` chunk and the shaders of three.js r186 and later (`AnisotropyPlugin` patches the direct lobe of r186's `RE_Direct_Physical`), which threepipe 0.8.0-r187.1 brings.

## [Unreleased]

### Added

- `TemporalAAPlugin`: a debug `Split` slider on its pass, like the ones of `SSReflectionPlugin` and `SSGIPlugin`: left of it the current frame without TAA, right of it with TAA. Off (0) it is not compiled in
- `TemporalAAPlugin`: a debug `Clamp history` toggle on its pass (`clamp`, on by default). Off, the history is kept as reprojected, not clamped to the colours around each pixel, so history taken from the wrong place (a moving object without its motion) shows as ghosting. Off, the clamp is compiled out
- `VelocityBufferPlugin`: a debug `split` (0 to 1): left of it the buffer holds the camera's motion only, as without the plugin, so TAA and the screen-space reflections and GI smear moving objects there and the difference shows in one image. Off (0) it is not compiled in

### Changed

- `AnisotropyPlugin` glTF export uses the async `writeMaterialAsync` hook and `processTextureAsync` (three.js r170 made `GLTFExporter` async and no longer calls `writeMaterial`; without this, exported files silently lost the anisotropy extension)
- `AnisotropyPlugin` with three.js r181: the anisotropic lobe is the single-scattering term of `BRDF_GGX_Multiscatter`, which r181 uses for direct lights, so anisotropic materials keep its energy compensation (with r181 the old patch did not find its anchor, and direct light on anisotropic materials was isotropic)
- The shader patches use the metalness-blended colors of three.js r182's `PhysicalMaterial` struct (#32190), `diffuseContribution` and `specularColorBlended`, where they used `diffuseColor` and `specularColor` (now the base color and the dielectric F0): the SSGI patch, the SSR patch, the physical mode of `Reflector2` and `AnisotropyPlugin`. With the old names a metal got the dielectric F0 and its full base color as diffuse color
- `AnisotropyPlugin` with three.js r186: `RE_Direct_Physical` calls `BRDF_GGX` and scales it by `material.multiScatteringCompensation` in place of `BRDF_GGX_Multiscatter` (#34046). The anisotropic lobe takes the place of that `BRDF_GGX` call, with `specularColorBlended` as F0, and the compensation applies to it as to the isotropic lobe; the retroreflection lobe of r186 stays isotropic. With r186 and later the old patch fell back to the pre-r181 path, whose F0 is the dielectric `specularColor` since r182, so an anisotropic metal reflected like a dielectric
- `ShadowMapBaker` (`AdvancedGroundPlugin`) renders its own light space depth of the shadow casters into its own target (`depthTarget`) and compares the ground against it, and no longer changes `renderer.shadowMap.type` on each bake frame. Since three.js r182 each change of the type disposed and created again every shadow map of the scene and set `needsUpdate` on every material, twice on each bake frame. The casters are drawn as three.js draws a shadow map (the shadow side of the material, alpha test, maps, displacement, clipping with `clipShadows`, `customDepthMaterial`, skinning, morph targets, instancing); the baked shadow is the one of `BasicShadowMap` as before, in the same `target` (RGBA8, the packed lit fraction). New `lightsPerFrame` (default 4, saved): the light positions rendered on each frame; the baked shadow at the end is made of the same `maxFrameNumber` light positions for any value. `shadowMapType` is deprecated, has no effect and is not saved; a saved value is ignored, and its UI is removed. The ground material is no longer updated (`needsUpdate`) during a bake, only when the baked map is assigned
- License: Apache 2.0, like threepipe, replacing the webgi Free Forever License of 0.8.0. Releases up to 0.8.0 keep the license they shipped with

### Fixed

- `OutlinePlugin`: its pass still rendered the selection into the outline buffer every frame while the plugin was disabled (only the screen shader was off); the pass now follows the plugin's `enabled`
- `OutlinePlugin`: listeners stayed after the plugin was removed. The PickingPlugin `selectedObjectChanged` listener is managed with `viewer.forPlugin`, and the `document` `mousemove` listener is a named handler removed in `onRemove`
- `SSContactShadowsPlugin` with three.js r182: the contact shadow is added to each `getShadow` (r182 has one for each shadow map type, PCF with a `sampler2DShadow`). The plugin changed the first one only, now the VSM one, so with the default `PCFShadowMap` the materials did not compile
- `SSContactShadowsPlugin` with `CascadedShadowsPlugin`: every directional and spot `getShadow` call gets the light direction, also the four that `CascadedShadowsPlugin` adds; with both plugins a material did not compile
- `AnisotropyPlugin`: the anisotropic lobe passes its dot products to three.js's `D_GGX_Anisotropic( alphaT, alphaB, dotNH, dotTH, dotBH )` in that order; it passed them in Filament's order (`dotTH, dotBH, dotNH`), so the distribution of the direct light used the wrong angles. Anisotropic highlights look different
- `SSContactShadowsPlugin` and the inline ray trace of `SSReflectionPlugin` include `<packing>`, which three.js r182 removed from the material shaders; `ShadowMapBaker` (`AdvancedGroundPlugin`) includes it for its baked map, and `FSShadowMaterial` for `ShadowMaterial`

## [0.8.0] - 2026-12-01

### Changed

- License: the webgi Free Forever License replaces the modified GNU GPL-3.0-only notice, from 0.8.0 (including its prereleases, such as 0.8.0-r172.1); see LICENSE and THIRD_PARTY_NOTICES.md. Releases up to 0.7.0 keep the license they carried

### Fixed

- `BloomPlugin` and `DepthOfFieldPlugin`: setting a setting of their pass in code renders again: the bloom Threshold, Soft Threshold, Intensity, Background Bloom and Debug, and the depth of field Depth Range, Near and Far Blur Scale. They changed only the shader values, so a viewer at rest showed the change only at its next render; the Tweakpane panel hid it because its own change marks the viewer dirty. They now call `setDirty` like the settings of `SSAOPluginPass`

### Fixed

- `VelocityBufferPlugin`: instanced meshes get per-instance motion. The previous model matrix was kept per object, so
  every instance moved with the mesh only (the camera's motion for a static mesh) and TAA and the SSGI/SSR history
  smeared moving instances. The previous instance matrices are kept in a float texture per instanced mesh and read
  in the vertex shader with `texelFetch(gl_InstanceID)`. Removing the plugin releases them (and its listeners on the
  meshes), not only disposing each mesh.
- `VelocityBufferPlugin`: an object with several material groups had no motion in every group after the first (the
  previous matrix was copied at each group's draw); previous matrices now advance once per velocity render.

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

[unreleased]: https://github.com/repalash/threepipe/tree/dev/plugins/webgi-plugins
[0.7.0]: https://github.com/repalash/threepipe/tree/dev/plugins/webgi-plugins
[0.5.7]: https://webgi.dev/
