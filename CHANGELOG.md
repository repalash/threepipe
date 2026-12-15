# Changelog

All notable changes to this project will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [0.8.0-r182.1] - 2026-12-15

Was 0.7.0-r182.1 (not published), which sorts below the released 0.7.0.

Release candidate of the three.js r182 upgrade lane, under the npm dist-tag `three-r182`, with `three-modded` and `three-types-modded` 0.182.10001-rc.2: the changes listed under [Unreleased] below, `master`'s and the r172, r177, r180 and r181 upgrades among them. threepipe also re-exports three.js r182's `ExternalTexture`, `Timer` and console functions (`log`, `warn`, `error`, `warnOnce`, `setConsoleFunction`, `getConsoleFunction`); `CubeDepthTexture` and `WebXRController` follow in a later rc, with three-types-modded 0.182.10001-rc.3, which types them as exports.

An app that installs the release candidate pins `three` and `@types/three` to the same versions with `overrides`, since other packages' ranges (such as `uiconfig-tweakpane`'s peer `@types/three`) do not match prerelease versions:

```json
"dependencies": {
    "threepipe": "0.8.0-r182.1",
    "three": "npm:three-modded@0.182.10001-rc.2",
    "@types/three": "npm:three-types-modded@0.182.10001-rc.2"
},
"overrides": {
    "three": "$three",
    "@types/three": "$@types/three"
}
```

## [Unreleased]

### Added

- [`RuntimeGeneratorPlugin`](https://threepipe.org/plugin/RuntimeGeneratorPlugin.html): procedural models from generator modules (ES modules that export `generator`, a name and the documented parameters, and `generate(ctx)`, which returns the object or a result), like the asset catalog's procedural models. A parameter can have a `label` and labelled `options`. `viewer.load(url, {fileExtension: 'tpgen', params, seed})` builds one; its panel has a control per parameter in sections, the style presets, the seed, New seed and Reset (undoable, a preset is one step); `regenerate(object, {params, seed})` from code, a change while a build runs folded into one more build. The object keeps its recipe in `userData.generator` (`GeneratorRecipe`): a saved file has the geometry and the recipe, and is built again live when it loads. What moves follows `viewer.timeline` (a result's `update(delta, time)`; clips on the generated object are played by `GLTFAnimationPlugin`); `extras` of a module and of a result are passed through; `known` adds generators to the Add menu of `Object3DGeneratorPlugin`. Only modules under `trustedUrls` run: by default only the page's own origin, never `blob:` or `data:`; nothing saved with the plugin's settings. Example `runtime-generator-plugin`
- `userData.selectWhole` (and `selectWholeTarget(hit)`): a click on any part of an object marked so selects the object, not the part (`PickingPlugin`; the nearest marked parent). `RuntimeGeneratorPlugin` marks the objects it generates
- `PickingPlugin.setWidgetHidden(owner, hidden)` and `widgetHidden`: a plugin that shows the selection its own way (an outline, an overlay) hides the box widget of the selection and the hover while it does, without changing `widgetEnabled`. The box shows again when no owner hides it, so two such plugins do not undo each other
- `MaterialExtension.ownedDefines`: the defines that an extension sets on the material itself (in `onObjectRender` or `shaderExtender`), a list or a function that returns one; removed with the extension (see Fixed). The core extensions that set defines list them: `SSAOPlugin`, `ClearcoatTintPlugin`, `CustomBumpMapPlugin`, `NoiseBumpMaterialPlugin`, `ParallaxMappingPlugin`, `FragmentClippingExtensionPlugin`, `TransmissionPlugin`
- Component state arrays: the state property types `numberArray` and `booleanArray` (a default like `[0, 0, 0]` otherwise types the property as an array of the literal `0`, and assigning `[1, 0, 0]` is refused), and the generated UI of an array of numbers or booleans (a folder with a number input or checkbox per element, which assigns a new array)
- `Object3DComponent.ExecutionOrder` (static, default 0): the order components run in `start`, `preFrame` and `update`, lower first, the same value in the order they were added (as Unity's script execution order); `stop` runs in the reverse order
- `ExtendedRenderPass.transmissionHook` (`TransmissionRenderHook`): a plugin can give three's transmission render the target it samples (`beforeTransmission`, for example a filtered copy of the scene instead of its mipmaps) and wrap the draw of the transmissive objects (`renderTransmission`), with the scene and the objects drawn so far from `sceneSoFar(rect)` (the rectangle resolved from MSAA, or blended from the transparent target with RGBM). Without a hook nothing changes.
- Toasts say who shows them: `viewer.actions` sends `source` (the id of the action) and, with an error, `error` (what the action threw, else the `error` of its result); `CanvasRecorderPlugin` sends `source: 'CanvasRecorder'` and the error of the recorder. They are not shown: an app that wraps `ThreeViewer.Dialog.toast` changes the message of one source, adds a button (`action`) or shows nothing. Needs `ts-browser-helpers` 0.24.0 (the dependency is now `>=0.24.0`), which also adds the `action` button and the pause on hover of the toasts. threepipe exports the types `IDialogToastOptions`, `IDialogToastAction` and `DialogToastKind` for such a wrapper. The Dialog Toasts example uses the example card, with a toast with a button and a switch that wraps `toast`. See [Dialogs and toasts](https://threepipe.org/guide/viewer-api.html#dialogs-and-toasts).
- `PickingPlugin.selectParent(obj?)` and the action `picking.selectParent` (no key; the Select Parent button of the selection UI calls it). The actions Focus, Hide or show, Duplicate, Delete and Select the parent have an `icon`, for a UI that shows them as buttons; the Duplicate Object and Delete Object buttons of an object's uiConfig have the same icons, so a folder header or the inspector head shows them as icons (Tweakpane and Blueprint draw SVG markup). The `label` and `icon` of an action can be getters that follow a state: Hide or show is `Hide` with the eye, and `Show` with the crossed eye while the first selected object is hidden.
- `UiTags.Inline` (`inline`): a `context-menu` button that stays in its folder in a UI that moves the menu buttons out of the settings (the inspector of the tweakpane editor).
- `TransmissionPlugin`: rough and thick glass for `PhysicalMaterial` with `transmission`. `mode`: the blur of the scene behind rough glass, three's mipmaps (`mipmap`), a Gaussian mip chain (`gaussian`, `TransmissionBlurPass`), or the chain with the level from the distance to the surface behind the glass (`depth-aware`, the default; G-buffer depth). `refractionModel`: refraction at the front and at the back surface of the object (`backface`, the default, from `TransmissionBackfacePass`), a sphere or slab proxy, no offset (`thin`) or three's step (`fixed`), and the exit ray traced to the opaque scene in screen space. A material can have its own model (`userData.transmissionRefractionModel`, Refraction model in its UI). Examples `transmission-plugin` (scenes, options and debug views), `transmission-test` and `transmission-models-test`
- `TransmissionPlugin`: glass seen through glass, and sampled rough glass. `sortedTransmission` (on): the transmissive objects are drawn one at a time, the farthest first, each over the glass drawn before it (`TransmissionSorter`), so liquids in glasses and glass behind glass show, with the blur chain refreshed only where glass overlaps glass; `sortedGlassDepth`: how the exit ray meets the glass drawn before it (`TransmissionGlassDepthPass`). Refraction models `traced` (every glass surface along the ray, in a BVH of the glass, `TransmissionGlassTracer`; needs three-mesh-bvh, loaded the first time a traced material is in view: `new TransmissionPlugin(true, {load: () => import('three-mesh-bvh')})`) and `peeled` (the same from depth-peeled layers, `TransmissionPeelPass`, `peelLayers`). `sampled`: GGX microfacets accumulated while the camera is still; `denoise`: rough glass sampled every frame and denoised (`TransmissionDenoisePass`, `SpatioTemporalDenoiser`). Example `glass-cornell-box`
- Examples: the card in the `bvh-plugin` example, with its stats as live rows of the card, in place of its hand-made panel
- Examples: the card in the `shadertoy-player` example (play, pause, step, reset, time, frame, resolution, edit, download), in place of its Tweakpane panel
- [`PathToolPlugin`](https://threepipe.org/plugin/PathToolPlugin.html): draw and edit 3D paths on the screen, like the vector edit of Figma. One tool with an edit state and a pen, on any object whose geometry has a curve in `geometry.userData.generationParams.curve` (a `GeometryGeneratorPlugin` line, a path that the pen drew, a camera path). Edit: drag a point on a plane facing the camera (Shift, also during the drag, keeps its height; X, Y or Z during the drag locks it to that world axis, the same key unlocks it), or drag one of the axis arrows (red X, green Y, blue Z) of the selected point to move it along that axis; an anchor moves its Bezier handles and a joint moves both curves; `+` between two points adds one (a Bezier is split, the shape stays); Alt+click or Delete removes one; a double-click on a point makes it smooth (handles on one line through it, from its neighbours) or a corner, Ctrl+drag (Cmd on a Mac) pulls out new handles like the bend tool of Figma, and the UI has Smooth point / Sharp point for the selected point and Smooth all / Sharp all points for the path (a line or a spline becomes cubic Beziers, the points stay; sharp keeps the handles of a point and smooth puts them back, so a double-click by mistake loses nothing). Pen: click to add a point at the active end (on the surface under the pointer, also the visible ground of a ground plugin, else the ground plane at its height; a click near the horizon or with a level camera goes on a plane facing the camera, so a point is never far away; Shift keeps the height), drag to pull out smooth Bezier handles, click the other end to close, click the line to add a point, drag a point or a handle to move it; hold Space or Alt and drag to rotate the camera. A new path is a `line` with a `CurvePath3` of cubic Beziers, made at its second point, so it stays editable and saves in a glb. Each change is one undo step with `UndoManagerPlugin`, the new object too. Its keys are actions in `viewer.actions` (group `Path`): Shift+P draws a path, Enter edits the selected line, and while the tool is on P turns the pen on or off, Enter is done, Esc cancels a drag, then turns the pen off, then is done, Delete or Backspace removes a point, X, Y and Z lock the axis of a drag, `pathTool.smoothPoint` (no key) makes the selected point smooth or sharp. The hint names the keys of the state and wraps on a narrow screen (`--sh-hint-bottom` puts it above a bar at the bottom of the viewer, as in the tweakpane editor); a finger hits a point from at least 22 px. Events `editStart`, `editEnd`, `pointChange`, `created`, `stateChange`; `draw`, `edit`, `setPen`, `stop`, `movePoint`, `addPoint`, `removePoint`, `isPointSmooth`, `setPointSmooth`, `setSmooth` for code. Examples: `examples/path-tool-plugin` (a toolbar of its actions, Smooth for the selected point too, a list of the paths, a tube that follows a line on `pointChange`), and the tool in `examples/follow-path-constraint` (double-click the path: the model follows the edit) and in `examples/tweakpane-editor` (the Pen button of the tool bar, the Interaction mode)
- Curve edit helpers (`three/utils`): `getCurveEditPoints` (the editable points of a curve, each joint of a path once, with the anchor of each Bezier handle), `setCurveEditPoint`, `curvePointMover` (a drag that keeps the vectors of its point), `snapshotCurve` and `restoreCurve` (each vector with its value, for undo), `getCurveSegments`, `addCurvePoint` (at `t` of a segment), `removeCurvePoint`, `canAddCurvePoints`, `getCurveEnds`, `extendCurve` and `closeCurve` (the pen; a closed path gets `autoClose`, so it is still closed when loaded from a file; a 2D `SplineCurve` cannot be closed), `cloneCurve` (keeps shared joints shared), `updateCurveArcLengths` (also resets the cached lengths of the curves of a path), and for corners `isCurvePointSmooth`, `setCurvePointSmooth`, `setCurveSmooth`, `getCurvePointHandles` and `curveToBezier` (each segment a cubic Bezier with the same anchors: a line and a quadratic Bezier keep their shape, a spline gets handles along its tangents)
- `convertCurve(curve, type)` (`three/utils`): a line, a Bezier, a spline or a path as another of these types, from its points, with its shape as far as the type can keep it
- `isMacPlatform()` (utils): true on a Mac, an iPhone or an iPad, where `Mod` of the shortcut helpers is Cmd
- `LineGeometryGenerator`: the `samplePerCurve` parameter samples each curve of a path with `segments` divisions, so the joints between curves are vertices (opt-in; the default arc-length sampling is unchanged)

### Changed

- `TransmissionPlugin` `depth-aware`: the blur of rough glass is calibrated against Blender Cycles (GGX glass) instead of three-gpu-pathtracer, whose rough transmission is not GGX. The cone is 1.16 times the GGX spherical Gaussian (light crosses two rough surfaces), and `thicknessWeight` defaults to 0.5 (was 0): a 6 mm rough slab now blurs within 5% of Cycles for roughness 0.2 to 0.35 (was 20% too sharp), a solid ball with half the error. The prefiltered blur and the sampled or denoised one now agree, so rough glass no longer changes look when it starts or stops moving
- [`USDZLoadPlugin`](https://threepipe.org/plugin/USDZLoadPlugin.html) uses the three.js r187 `USDLoader` (three-modded): binary USD (`.usdc`, binary `.usd` and `.usdz` with a USDC layer) loads, as written by Houdini Solaris and most USD tools. `.usda` and text `.usd` load directly, without the zip workaround. `USDLoader` is exported from `threepipe`; `USDZLoader` is now its deprecated subclass. UVs in a `float2[]` primvar with another name than `st` (the Smithsonian's USDZ files) load too
- Upgrade `three` to v0.168.10010 and `@types/three` to v0.168.10005 (`USDLoader` and its types)
- `DropzonePlugin.promptForUrl()` returns what `load()` returns (the loaded assets), since it sends no `drop` event; it returned nothing
- **Breaking:** a component's array state is a value. The default of an array state property, an array assigned to one and an array of a loaded state (`setState`, a saved scene) are frozen (an assigned or loaded array is kept as a frozen copy, so the caller's array can still change): an edit in place, such as `this.items.push(x)` or `this.size[0] = 1`, throws a `TypeError` instead of changing the default of every instance, or the state, without a change handler or a save. Assign a new array instead (`this.items = [...this.items, x]`)
- glTF export no longer writes `asset.subversion` (not a glTF property: glTF validators reported `UNEXPECTED_PROPERTY /asset/subversion`). The legacy bump scale is known per material from the `legacyBumpScale` flag in `WEBGI_material_extras`; files that have `asset.subversion` are still read. `GLTFWriter2.TPAssetVersion` is deprecated
- `LineHelper` only draws: the points of a line are dots of a constant size on the screen (`Points` with `sizeAttenuation: false`). A click on a dot (also on a Bezier handle off the line) picks the line, within `pickRadius` of it on the screen (a part of the view height, default 0.01). The cube handles at the control points of a curve, with their `isWidgetHandle`, `transformControls` gizmo and write back to the curve, are removed, so there is one way to edit a curve. `showPoints` hides the points. The properties `handleSize`, `editableHandleSize`, `handleColor` and `editableHandleColor` are now `pointSize`, `curvePointSize` (in pixels), `pointColor` and `curvePointColor`. Migration: to edit the points of a curve, add `PathToolPlugin` (double-click the line, or `pathTool.edit(line)`)
- Upgrade `three` from v0.168.10010 to v0.182.10001 (three.js r182, through r172, r177, r180 and r181)
  - **Breaking** `RenderManager.exportRenderTarget()` is async and returns `Promise<BlobExt>` (three.js r169 made `EXRExporter.parse()` async); `RenderTargetPreviewPlugin.downloadTarget()` returns a promise too
  - **Breaking** glTF export is async (three.js r170): `GLTFWriter2.processObjects/processMaterial/processTexture` are now `processObjectsAsync/processMaterialAsync/processTextureAsync`, and glTF exporter plugins must implement `writeMaterialAsync` instead of `writeMaterial` — the old hook is silently ignored by three, so material extensions would be dropped from exports. All built-in extensions are updated. The `writeMesh`, `writeNode`, `beforeParse` and `afterParse` hooks may return a promise (three-modded awaits them)
  - `DisplayP3ColorSpace` moved out of three.js core (r170). threepipe registers Display P3 from `three/examples/jsm/math/ColorSpaces.js`, so the `ColorSpace` ui mapping keeps working
  - `colorSpace` in `CreateRenderTargetOptions`, `getTexelDecoding` and `textureDataToImageData` accepts any registered color space (`string`), like `Texture.colorSpace` in three.js
  - `LineMaterial2` ui properties are accessor overrides, as three.js types `LineMaterial`'s properties as accessors
  - `TiltLoadPlugin` removed from `@threepipe/plugins-extra-importers` (three.js r169 removed `TiltLoader`)
  - glTF export of non-PBR materials (e.g. OBJ/MTL Phong materials) writes `roughnessFactor: 1, metallicFactor: 0` instead of `0.5, 0.5` (three.js r170, #29692); such materials look less glossy after an export/import round trip
  - glTF export of a compressed texture that cannot be written as is (a KTX2 texture without its source, `KTX2LoadPlugin.SAVE_SOURCE_BLOBS` off) decompresses it as before: three.js r170 does that only with texture utils, which `GLTFExporter2` now sets (`setTextureUtils({decompress})`); without them the export threw
  - Fork patches that three.js now has upstream are dropped from `three-modded` (`Material.allowOverride`, `LightShadow.copy` of `normalBias`, `textureIndex` in `readRenderTargetPixels`, `KTX2Loader` `crossOrigin`), no change in threepipe's API
  - `ImageUtils.getDataURL(image, type = 'image/png')` always returns a PNG (three.js r177), the fork's `forcePng` second argument is removed. `GLTFViewerConfigExtension` no longer passes it
  - glTF export writes parent nodes before their children (three.js r177, #31125), so node indices in exported files change and exported glb/gltf files differ byte-wise from earlier versions for the same scene
  - Material JSON `metadata.version` is `4.7` (three.js r177) instead of the fork's `4.6001`. Files saved by earlier versions load as before (the legacy bump scale is only applied for `<= 4.6`)
  - **Breaking** `CreateRenderTargetOptions.format` is a `PixelFormat` instead of a `number` (three.js r177 types `RenderTargetOptions.format` as `PixelFormat`), callers passing a plain `number` have to pass a `PixelFormat` constant. Added the `isPixelFormat()` type guard to check a `Texture.format`
  - `LineMaterial2` places the `beforeAccumulation` shader marker before `#include <logdepthbuf_fragment>`, as three.js r177 (#31144) moved `vec4 diffuseColor = ` to the start of `main()`. The marker stays after the discards and the final alpha, like before
  - `ExtendedShaderPass.dispose()` disposes the full-screen quad through `super.dispose()`: three.js r175 renamed `ShaderPass.fsQuad` to `_fsQuad`, so the quad was no longer disposed
  - `.hdr` files load with three.js `HDRLoader` (r180 renamed `RGBELoader`, which now warns when constructed). threepipe exports `HDRLoader`; its `RGBELoader` export stays for now and is deprecated
  - `MultiplyBlending` and `SubtractiveBlending` need `material.premultipliedAlpha = true` from three.js r178; without it three.js logs an error and the draw keeps the blend function of the draw before. A threepipe material keeps `premultipliedAlpha` on while its `blending` is one of them, in any order of setting (code, the UI, `copy()`, `setValues()`, a loaded material, so files saved before load right), and the Blending folder of the material UI has a Premultiplied Alpha toggle. With them, a material's color is multiplied by its alpha in the shader (`PREMULTIPLIED_ALPHA`)
  - The `premultipliedAlpha` set on a material is kept apart from the one Multiply and Subtractive blending force: changing `blending` to another mode (or undoing the change in the UI) gives it back, so `CustomBlending` with `SrcAlphaFactor` or `NoBlending` with an opacity below 1 do not apply alpha twice. `toJSON()`, the glTF material extras and `copy()`/`clone()` take that value (`iMaterialCommons.userPremultipliedAlpha(material)`), and the Premultiplied Alpha toggle is disabled while one of the two modes is set
  - The types (three-types-modded 0.180.10001) type `Material.uuid` as writable, add back `Material.id` and `Material.defines`, and type `AnimationClip.userData` as `Record<string, any>` (upstream r178–r180 changed them)
  - PBR materials look slightly different with three.js r181: indirect specular light uses a DFG lookup table, rough materials (roughness above 0.5) keep more energy and are a bit brighter (multiple-scattering compensation), and PMREM reflections are improved
  - `AnisotropyPlugin` (webgi-plugins): the anisotropic lobe is the single-scattering term of three.js r181's `BRDF_GGX_Multiscatter` for direct lights, so anisotropic materials get the same energy compensation. With r181 the old patch did not find its anchor and direct light on anisotropic materials was isotropic
  - The types (three-types-modded 0.181.10001) put the image type first: `Texture<TImage, TEventMap>` (three.js types r181). `ITexture<TE>` extends `Texture<any, TE>`, so code using `ITexture` does not change. `Source` needs its data type (`Source<any>`), `TextureImageData` is `DataTextureImageData` (`textureDataToImageData` takes it), and `Texture.DEFAULT_IMAGE` can be set (upstream r181 types it as `null`)
  - three.js r181 writes its messages with `log()`, `warn()` and `error()` (still prefixed `THREE.`), which an app can redirect with `setConsoleFunction()`
  - **Breaking** three.js r182 renders shadow maps to depth textures (`light.shadow.map.depthTexture`), sampled with a hardware comparison for `PCFShadowMap`, and a point light's shadow map is a cube render target with a cube depth texture. Code that reads packed depth from `shadow.map.texture`, or draws a point light's shadow map as a 2D texture, needs a change (the `point-light` example no longer previews it). Changing `renderer.shadowMap.type` recompiles the materials and makes new shadow maps
  - **Breaking** with `VSMShadowMap`, point lights cast no shadow: three.js r182 warns "VSM shadow maps are not supported for PointLights" and skips them (the Shadow Map Type of `RenderManager` still offers VSM)
  - The shadow pass of three.js r182 uses only the depth buffer: the color output and the depth packing of a `customDepthMaterial` or `customDistanceMaterial` have no effect. `ShaderLib.distanceRGBA` and its `distanceRGBA_vert`/`distanceRGBA_frag` chunks are renamed `distance`, and it writes the distance unpacked
  - **Breaking** `PCFSoftShadowMap` is deprecated (three.js r182): `PCFShadowMap` is soft now, and `PCFSoftShadowMap` warns and renders as `PCFShadowMap` (the r183 check, #32593, which three-modded has). The shadow map type dropdown of `RenderManager` no longer offers it, a saved or set `PCFSoftShadowMap` there is `PCFShadowMap`, and the examples use `PCFShadowMap`. `ShadowMapBaker` (`AdvancedGroundPlugin`, webgi-plugins) renders its own depth pass and no longer changes `renderer.shadowMap.type` (which made new shadow maps and recompiled the materials on each bake frame); its `shadowMapType` is deprecated, has no effect and is not saved, and the baked shadow type dropdown is removed (see the webgi-plugins changelog)
  - **Breaking** the material shaders of three.js r182 no longer include `<packing>` (only the depth material does). A material extension that uses its functions (`unpackRGBAToDepth`, `perspectiveDepthToViewZ`, ...) includes it: `#include <packingOnce>`, a new shader chunk that includes it once (it defines `THREE_PACKING_INCLUDED`, which `cameraHelpers` checks too). The unpack extensions of `GBufferPlugin` and `DepthBufferPlugin` add their snippet after `#include <common>` with it when the shader has neither `<packing>` nor their own include; without that the contact shadows and the inline SSR of webgi-plugins did not compile
  - **Breaking** the `PhysicalMaterial` struct of the shaders splits its colors (three.js r182, #32190): `diffuseColor` is the base color and `diffuseContribution` the diffuse part, `specularColor` the dielectric F0 and `specularColorBlended` the F0 mixed with the base color by metalness. Shader patches that read `material.diffuseColor` or `material.specularColor` for the lighting use `diffuseContribution` and `specularColorBlended`, as the webgi-plugins patches (SSGI, SSR, `Reflector2`, `AnisotropyPlugin`) now do
  - `MeshNormalMaterial` writes `normalize( normal ) * 0.5 + 0.5` (three.js r182); the world normals view of `ViewOverridesPlugin` replaces that line
  - `SSContactShadowsPlugin` (webgi-plugins) adds the contact shadow to each `getShadow` of three.js r182 (one for each shadow map type; with the default `PCFShadowMap` the material did not compile), and to every directional and spot call, also those that `CascadedShadowsPlugin` adds (with both plugins a material did not compile, also before r182)
  - `VOXLoadPlugin` (extra-importers) uses the `VOXLoader` result of three.js r182 (#32488): the scene of the file, so its models keep their positions; `VOXMesh` is deprecated. The r182 release candidates of webgi-plugins and extra-importers need threepipe 0.8.0-r182.1 (peer range `>=0.8.0-r182.1`)
  - `ICameraControls.domElement` can be an `SVGElement`, as `Controls.domElement` in the r182 types
  - `OrbitControls` (and `OrbitControls3`) listen to `pointermove` and `pointerup` on the document of their element (`domElement.ownerDocument`, three.js r182), so a drag goes on outside the canvas; an element without an `ownerDocument` (a fake one in tests, an `OffscreenCanvas`) does not work with them
  - PBR materials look different with three.js r182: the indirect light computes multiple scattering separately for the dielectric and the metal parts and mixes them by metalness; the diffuse energy conservation uses the dielectric scattering of each color channel instead of its maximum; the multiple-scattering compensation of direct light (`BRDF_GGX_Multiscatter`) has a corrected denominator; the iridescence of metals uses the base color; sheen has energy compensation in direct and indirect light, a new albedo fit, and its roughness is clamped at 0.0001 instead of 0.07; `V_GGX_SmithCorrelated_Anisotropic` is no longer clamped to 1, which changes the anisotropic lobe of `AnisotropyPlugin` (webgi-plugins) too
- The ranges of `ts-browser-helpers` (`^0.24.0`), `uiconfig.js` (`^0.5.2`) and the optional peer `three-mesh-bvh` (`^0.9.5`) are `^` (were `>=`, which allowed any later, breaking, 0.x version)
- `GBufferPlugin` draws each kind of opaque material with its own `GBufferMaterial` variant (`materialVariants`, default `true`): the shared G-buffer material reconfigured itself and set `needsUpdate` on every draw, so three.js rebuilt every draw's program parameters and cache key (the top source of garbage in a scene with ~400 G-buffer draws a frame). A variant (`GBufferMaterial.stableSource`) is forced on its objects for the pass, draws the object's own material and keeps its program. Transparent, transmissive, hidden (`visible: false`), `pluginsDisabled` and `renderToGBuffer: false` materials, `customGBufferMaterial` and `forcedOverrideMaterial` objects keep the shared material. `updateMaterialDefines` no longer makes an array per call
- `RootScene` recomputes the scene bounds and the camera's near/far once per frame, before rendering, instead of on every `refreshScene`: each object added or removed called it (twice for an add), and each call walked the whole scene twice, so spawning N objects in a frame cost 4N scene walks (measured: 9-42 ms in a frame that adds 6-19 debris meshes). `sceneUpdate` still fires for every change as before. `flushSceneBounds()` recomputes on demand: call it to read fresh near/far right after changing the scene outside the render loop (`updateShaderProperties`, `GPUPickingPlugin.pick` and `BasicSVGRendererPlugin.render` call it). `FrameFadePlugin` no longer stops a transition for the scene's automatic near/far refit (it follows a scene change, which fades on its own)

### Fixed

- `AnisotropyPlugin` (webgi-plugins): the anisotropic lobe passes its dot products to three.js's `D_GGX_Anisotropic( alphaT, alphaB, dotNH, dotTH, dotBH )` in that order; it passed them in Filament's order (`dotTH, dotBH, dotNH`), so the distribution of the direct light used the wrong angles. Anisotropic highlights look different
- EXR files load as half float on devices without float render targets: `getTextureDataType()` gives `UnsignedByteType` there, which `EXRLoader` does not decode (it only outputs half or full float)
- `ViewOverridesPlugin` linear depth view with three.js r179 and later: the patch now replaces every `fragCoordZ` declaration of the depth shader (r179 has one for the reversed depth buffer and one for the normal one, and changed the spacing the old patch matched)
- `CascadedShadowsPlugin` marks the materials dirty only when its defines change (the cascade count, on/off, `fade`), not on every camera move: three.js rebuilt every draw's program parameters and cache key each frame (about 2.6 MB of garbage a frame with ~1200 draws). The new cascade breaks reach the shaders as uniforms, as before
- The npm package no longer has the unit tests (`*.test.ts` in `src` and their `.d.ts` in `dist`)
- `TransmissionPlugin`: frosted glass moving past other glass no longer flips between its denoised and its prefiltered blur. The real-time denoiser stays on in the frames where glass overlaps glass (sorted): glass reads it unless it is over a part of the scene refreshed for glass behind it (`readsDenoised`). The sorter's screen rectangle of an object is of the convex hull of its vertices (`transmissionHullPoints`), not of its bounding box, so glass next to glass is no longer counted as overlapping
- `SSAAPlugin` keeps a camera's view offset (`setViewOffset`: a lens shift, a tile of a larger render): the jitter replaced the view with its own and then cleared it, so every jittered frame showed the whole view instead. It now moves the view's offsets by the sample, in the view's own units (as `GPUPickingPlugin` does with a pixel), in place, so the camera's aspect is not set (an autoAspect camera with a view of another shape would otherwise be marked dirty every frame, as in #205), and puts them back after the render
- `GBufferMaterial` draws materials with `alphaHash`: their program did not compile (`vPosition`, which three's `begin_vertex` sets for the hash, was not declared), so they were missing from the G-buffer; the hash now cuts the same pixels as the render
- `GBufferMaterial` multiplies the alpha of its alpha cut by the material's `opacity`, as three.js does: a pixel the render discards (`alphaTest` above the opacity times the alpha of the `map` and `alphaMap`, or `alphaHash`) was still written to the G-buffer
- Removing a material extension left its defines on the material, so it compiled with them although the code that reads them was gone (after removing `SSGIPlugin`, its `SSRTAO_ENABLED` kept the occlusion of other modules from applying). `MaterialExtender.UnregisterExtensions` removes the keys of the extension's `extraDefines` and its `ownedDefines`, except the ones that an extension still on the material lists too
- The Curve Type dropdown of a curve (`createCurveTypeDropdown`: the line, tube and shape tube generators, and each curve of a path) keeps the points of the curve: a pen path (`CurvePath3`) or a spline made another type had default points, and a line made a cubic Bezier had its handles at the origin. A curve with points now becomes the new type with them (`convertCurve`): a path or a cubic Bezier keeps the shape of a line, a quadratic Bezier and a cubic convert both ways, a spline goes through each point, a closed curve stays closed. An ellipse or an arc keeps its values by name, as before
- `RenderManager` shadow budget (`maxShadowMaps`) with cameras rendered in turn (VirtualCamerasPlugin) whose budgets differ: the shadow maps were drawn again on every switch of budget, so every frame. A light's map is now drawn again only when it is out of date: drawn before the last `resetShadows()`, never drawn, or drawn for a camera that sees other shadow casters (three.js draws the casters in the layers of the rendered camera, so such a map had the shadows of objects this camera doesn't show). The budget's own redraws no longer count as a scene change, so they don't make the other cameras' maps out of date. Also: a light that starts casting shadows within the budget gets its map
- `RenderManager.maxShadowMaps` counts the `map` of every spot light, with or without shadows: three.js samples it either way, so it comes off the budget first. Before, only a shadow-casting spot light's map counted, and dropping that light's shadow was counted as freeing two textures when it frees one, so a shader could still pass the GPU's texture limit
- glTF import: a file that uses `EXT_materials_bump` (three.js `GLTFExporter` r159 and later) no longer gets the legacy bump scale (three.js < r158) on its bump maps. Before, a bump mapped material without threepipe's own flag, in a file from another three.js app (no viewer config, written by `THREE.GLTFExporter`), loaded as legacy, with the wrong bump strength
- OBJ files that load at the same time (several `viewer.load` calls at once) each get the materials of their own `.mtl`: the asset importer shares one `OBJLoader2`, which kept the url of the file and the materials of its `mtllib` on the loader. A file whose text arrived after another file had finished failed with `Cannot read properties of undefined (reading 'startsWith')`, and a file without `mtllib` took the materials of the file loaded before it
- `DropzonePlugin.promptForFile()`: the file dialog takes several files, like a drop, so a model can be opened with the files it uses (an .obj with its .mtl and textures, a .gltf with its .bin); it took one file
- Screen-space effects with an orthographic camera: `screenToView3` (`cameraHelpers.glsl`) and `screenToView` (`simpleCameraHelpers.glsl`) rebuilt view positions with the perspective formula only; now the general one (clip w from the projection), the same values for perspective. `SSAOPlugin` sizes its radius from the projection matrix instead of the camera's `fov` (an orthographic camera has none: SSAO gave nothing), and divides it by clip w. With a perspective camera renders are unchanged, except that SSAO now follows the camera's `zoom` (1 by default). New GLSL helper `viewDirectionToCamera(viewPos)`. The maths is in one place, the new GLSL chunk `projectionHelpers`: `screenToViewProjection(projectionMatrix, uv, viewZ)`, which `screenToView3`, `screenToView` and `getWorldPositionFromViewZ` (`@threepipe/webgi-plugins`) use; the names and signatures of the chunks are unchanged
- `SSAOPlugin` (material patch) and `FragmentClippingExtensionPlugin` (circle, ellipse and rectangle modes) with an orthographic camera: they projected `vViewPosition`, which three.js stores negated, so the AO map was read, and the clipping shape drawn, at the point mirrored through the screen centre. With a perspective camera the sign cancels in the divide by w, so nothing changes there
- `EntityComponentPlugin.GetComponent(obj, Type)` (and `GetComponents`, `GetComponentData`, `GetComponentInParent`, `GetComponentsInParent`) matches instances of `Type` and of its subclasses only (the new `EntityComponentPlugin.ComponentIs`): a component that is only an instance of one of `Type`'s bases no longer matches, so asking for a subclass doesn't return its sibling. A base class without a `ComponentType` of its own (an abstract one) no longer counts as `Object3DComponent`, which every component is (`getComponentTypes`, the new `ownComponentType`). `getComponentsOfType(Base)` finds the subclasses too, as `GetComponents` does
- `EntityComponentPlugin`'s frame loop no longer calls the empty `preFrame` and `update` of components that don't override them, and doesn't allocate each frame: 2000 components with 1 in 10 updating took 173 us a frame, 32 now (Node)
- `MaterialManager`: a material that comes back into the scene loses the extensions the manager gave it that were unregistered meanwhile (a plugin removed while the material was out of the scene, where `unregisterMaterialExtension` does not reach it). Before, it kept the old extension next to the new instance's, and its shader failed to compile (`'ssgiIntensity' : redefinition`), for example when a world that adds SSGI was loaded a second time.
- sRGB video textures in `ExtendedShaderMaterial` (shader passes, `ExtendedCopyPass`) are decoded in the shader, as three.js does for a `map` (`DECODE_VIDEO_TEXTURE`): three.js uploads videos linear, so they looked too light
- `getGBufferFlags` (GLSL) rounds the flags read from the G-buffer instead of truncating them: on some GPUs `n / 255 * 255` lands just below `n`, and a flag value came back as `n - 1`
- `tweakpane` image input: downloading a Float/HalfFloat `DataTexture` as EXR threw `EXRExporter.parse: Unsupported first parameter`
- `maxShadowMaps` counts only the lights the render camera sees, as three.js renders them: a light outside the camera's layers took a shadow slot, so `AdvancedGroundPlugin`'s baked-shadow light (layer 5, casting only into its bake) could take the shadow of a real light at the texture limit, and the warning could name it. Each layers mask of a render camera gets its own budget, kept until the scene changes, so a camera switch, a change of its layers or cameras rendered in turn (`VirtualCamerasPlugin`) use the right one. After changing the layers of a light, call `renderManager.shadowBudgetNeedsUpdate()`
- `Box3B.expandByObject` measures every instance of an `InstancedMesh` also when precise (`autoCenter`, `autoScale`): the precise path read the vertices of one instance, as three.js avoids, so a model of instances (a 3D Tiles `.i3dm` or `.cmpt` of trees) was scaled to the size of one and the camera then fitted to all of them, far away
- `Box3B.expandByObject` measures a `SkinnedMesh` in its pose before its first render: its bone matrices are set by the renderer, so they were zeros and the mesh measured as one point (`autoCenter`, `autoScale`, and the bounding box `fitToView` keeps)
- `fileExtension` in the import options picks the loader also for a url that ends in the extension of another loader that already exists (a `.gltf` url with `fileExtension: 'phmatgltf'` after a glTF was loaded got the glTF loader, a `.zip` url with `'acgzip'` the zip loader)
- A texture loaded from a file (in a zip, a dropped file) no longer keeps the file name as `userData.rootPath`: a saved material or scene with it fetched that name relative to the page on load (a 404 and errors, then the saved image was used)
- The import of a file in a zip, or of a dropped file, says done for its path (`importFile` event, the loading screen) also with `processRaw: false`; it stayed at 'downloading'
- `PointLight2` and `RectAreaLight2` `power` works again: an `onChange` decorator on `power` replaced three.js's accessor (computed from `intensity`; setting it sets `intensity`) with a stored value, so `power` read `undefined` and the Power slider did not change the light. A unit test checks both lights
- Controls without a target (`threeFirstPerson`, `pointerLock`, `deviceOrientation`) turn the camera again: with `autoLookAtTarget` on (the viewer sets it on its camera), each update of the camera turned it back to its `target`, so looking around did nothing. While the user can use such controls, the camera no longer looks at its target; with the controls disabled or interactions off (a camera animation), it still does
- With controls without a target, the camera's `target` follows the view (straight ahead, at the distance it had when the controls started or when it was last set from outside, also while walking), so turning interactions off (a drag of `TransformControlsPlugin`, the start of a camera animation) keeps the view instead of snapping back to the old target; `PointerLockControls2.moveForward` and `moveRight` send `change`, so the target follows a walk too; disabled `PointerLockControls2` (`enabled = false`) no longer turn the camera with the mouse moves made meanwhile
- `FirstPersonControls2` sends `change` only when the camera moved or turned, not on every frame, so progressive rendering settles while it is in use
- `camera.setView()` puts a world space view (`isWorldSpace`, the default, as `getView()` makes it) in the space of the camera's parent: a camera under a moved or rotated parent got the world position and rotation as its local ones (`CameraViewPlugin` views, `fitObject`)
- `camera.fitObject()` and `CameraViewPlugin.animateToTarget` (and `animateToFitObject`, `animateToObject` with no duration) turn the camera to the target themselves, also while controls without a target are in use; `FirstPersonControls2` keeps a turn of the camera made from outside (`setView`, `fitObject`) instead of going back to its own look direction on the next update
- A spherical camera animation run directly (`PopmotionPlugin.animateCamera`, interactions on) faces its target in every frame also while controls without a target are in use; `cameraLooksAtTargetOnDirty(camera)` tells whether `setDirty` turns a camera to its target, for code that moves the target
- Removing a material extension (`MaterialExtender.UnregisterExtensions`, `material.unregisterMaterialExtensions`, a plugin that is removed or disposed) recompiles the material: it did not set `needsUpdate` (adding one does), so the material kept the shader changes of the extension until something else changed it. `onUnregister` of an extension now runs only when it was on the material, and `UnregisterExtensions` returns the removed extensions. A unit test checks it
- A loaded file with point clouds or raw shader materials (`PointsMaterial`, `RawShaderMaterial`: no threepipe class) logged `No material template found for type` as an error and `Failed to convert material to IMaterial` as a warning for each material. These materials are upgraded in place, as before, now without the error and the warning
- Legacy bump scale (three.js < r158 bump maps) detection when importing glTF (`GLTFMaterialExtrasExtension`) — the check compared `asset.version`, which is `2.0` in every file since June 2025, so every file with a bump map and material extras was flagged as legacy. Now per material: `legacyBumpScale` in `WEBGI_material_extras` → `normalizedScale` in `WEBGI_materials_bumpmap` → `userData.legacyBumpScale` → the file (`GLTFMaterialExtrasExtension.IsLegacyBumpScaleFile`): `asset.subversion`, `asset.version` `2.001`, the viewer config version (threepipe < 0.0.44, webgi < 0.12.0-dev.5, also webgi files without `metadata.generator`), else legacy only when written by `THREE.GLTFExporter`. See the [legacy bump scale notes](./website/notes/legacy-bump-scale.md)
  - The glTF export writes `legacyBumpScale` (`true`/`false`) in `WEBGI_material_extras` for every material with a bump map, so later imports don't depend on file versions (draco/glTF-Transform drops `asset.subversion`)
  - `PhysicalMaterial.legacyBumpScale` property (sets `userData.legacyBumpScale` and the `BUMP_MAP_SCALE_LEGACY` define), and a `Legacy Bump Scale` checkbox in the material UI (shown when the material has a bump map)
  - `setValues`/`copy` apply the define from `userData.legacyBumpScale` also when the bump map is set later
  - `GLTFMaterialsBumpMapExtension` export writes `normalizedScale` and always writes `bumpScale`, same as webgi (the exporter is still not registered in `GLTFExporter2`, bump maps are exported as `EXT_materials_bump`)
- Fix the map being dropped on glTF export when `displacementScale` or `lightMapIntensity` is `0` but a map is set (`GLTFMaterialsDisplacementMapExtension`, `GLTFMaterialsLightMapExtension`)
- Fix empty `WEBGI_materials_alphamap` / `WEBGI_materials_lightmap` / `WEBGI_materials_displacementmap` extensions being written to every material on glTF export
- `GLTFDracoExportPlugin`(plugin-gltf-transform): register `EXT_materials_bump`, the bump map was dropped from materials in the glTF-Transform round-trip (draco export)
- The GBuffer, depth and normal passes leave out a material with `allowOverride: false` (like the `ShaderMaterial` of a third-party renderer such as Spark's splats). three.js draws such a material with its own shader instead of the override material of the pass, so a transparent one with opacity 1 and no map, which the pass draws as opaque, wrote its colour into the depth and normal targets. A material is still drawn when it sets `userData.renderToGBuffer` or `renderToDepth` to `true`, or when the pass forces it on the object (`customDepthMaterial`, `customGBufferMaterial`)
- `Box3B.expandByObject` passes `ignoreObject` on to the children, so an object it leaves out is left out at any depth, not only at the top (`expandByObjects` takes it too). `RootScene.getBounds` and `getModelBounds` skip nested widgets now; scenes whose bounds included them get tighter bounds and auto near and far planes
- `AssetManager.unregisterGltfExtension` removes the export hook of the extension from the glTF exporters (it compared the hook's function name with the extension name, so the hook stayed), and `registerGltfExtension` with a name already registered replaces the hook instead of adding a second one
- `Object3DManager.registerObjectExtension` calls `onRegister` for the objects that were already registered and get the extension, as its documentation says; before, only objects registered later got it
- threepipe exports `Controls`, `TextureUtils` and `TextureSource` from three.js, so code that imports them from `three` works with `three` mapped to threepipe. A unit test checks that every three.js export is re-exported
- `MaterialConfiguratorPlugin`: a swatch clicked while another variation animated sometimes did not show its change until its animation ended: the first animation to end (or one stopped by the next click) turned `FrameFadePlugin` on again, and each step of the other then showed the last frame again. Each animation now keeps the frame fade off with its own key. The swatch animation also blends the textures (it had no render manager for `lerpTexture`, which warned at each step)
- `PopmotionPlugin` and `GLTFAnimationPlugin` now turn `FrameFadePlugin` off while they animate, as they were meant to: they looked it up as `'FrameFade'`, a name it does not have. `GLTFAnimationPlugin` turns it on again with the key it turned it off with, and both turn it on again when they are removed during an animation. Removing `PopmotionPlugin` stops its running animations, so their promises settle
- `FrameFadePlugin`: a fade cut off by `disable()` stops, instead of going on with its old saved frame when the plugin is turned on again (after an animation, for example)
- `LineHelper` follows its line after a change: the points of a regenerated curve (a point moved, added or removed) stayed at the old positions. The update waited for a `beforeRender` event of the object, which objects do not dispatch; the helper now updates in `preRender`, like the light and camera helpers
- `LineGeometryGenerator`: a line of a `CurvePath` (a `CurvePath3`, a path of `PathToolPlugin`) whose points changed was regenerated with the old lengths of its curves, so its vertices were spaced wrong along the path (crowded on a curve that grew, missing on one that shrank). `CurvePath.updateArcLengths` keeps the cached lengths of each curve; the generator now resets them too (`updateCurveArcLengths`)


### Changed

- `PolyhavenMaterialGLTFLoader` (`fileExtension: 'phmatgltf'`) moved from core to `@threepipe/plugins-extra-importers` (`PolyhavenMaterialLoadPlugin`): an app that loads Poly Haven material glTFs adds that plugin

## [0.7.0] - 2026-12-01

### Added

- glTF: ambient and hemisphere lights are saved, with the `WEBGI_lights_ambient` extension (`GLTFLightsAmbientExtension`, in `GLTFExporter2.ExportExtensions` and `GLTFLoader2.ImportExtensions`). `KHR_lights_punctual` has only directional, point and spot lights, so these lights were left out of saved scenes (the node stayed, as an empty object). The lights are in an array at the root of the file and nodes use them by index, as in `KHR_lights_punctual`; on import the node is an `AmbientLight2` or `HemisphereLight2`. See [Saving three.js properties in glTF](https://threepipe.org/notes/gltf-three-extras-ext.html)
- `GeometryGeneratorPlugin`: an `archWall` generator (`ArchWallGeometryGenerator`), a wall with a row of round-arched openings like an arcade. Its parameters (width, height, thickness, number of arches, opening width and height, curve segments) are editable like the other generated geometries. It stands on y = 0, with smooth normals along the arches and sharp corners
- `RenderManager.maxShadowMaps` (`'auto'`, a number, or `Infinity`): a budget for shadow-casting lights. Each shadow-casting point, spot or directional light adds a shadow map to the shader of every lit material, and a GPU allows only `renderer.capabilities.maxTextures` textures per shader (16 on Apple GPUs); past that no shader compiled and nothing was drawn (Mr Elephant from Blender's demo files, 16 shadow-casting lights, opened empty on a Mac). Lights over the budget don't cast shadows while rendering (directional first, then point and spot lights by intensity keep theirs), with a warning that names them; `castShadow` stays as it is in the scene, the UI and exports. `'auto'` is `maxTextures - RenderManager.SHADOW_TEXTURE_RESERVE` (10)
- `RenderManager` `shaderError` event: after a frame, for each shader program three.js couldn't compile or link (its objects aren't drawn), with the material name, the logs and `tooManyTextures`, so an app can tell the user instead of showing an empty view
- uiconfig.js 0.5.2: the `icon` of a config (`UiObjectConfig.icon`); a config can be drawn by several renderers at once (`config.uiRefresh` refreshes each); one tooltip hook for every renderer (`UiConfigRendererBase.Tooltip`, `titleTooltip`, `setElementTooltip`, types `UiTooltipHook`, `UiTooltipInfo`)
- `UiConfigForm`, a plain-DOM form and toolbar for uiconfig.js configs (`uiconfig.js/dom`), with `lucideIcons`, `lucideIcon`, `addIcons` and `isIntegerName`, exported by threepipe (before, only by `@threepipe/plugin-tweakpane-editor`, which still exports them)
- Examples: a card at the top left of the canvas (`createExampleCard` in `examples/examples-utils/example-card.ts`) with the title of the example, a short description of what it shows and what to try, its controls, its own elements (`content`, e.g. a list of results), a link to its source (the file and the branch of the examples info tab, so also an example in an `index.html` only) and a button that opens the info tab; collapsible, at the bottom on a phone (collapsed at first). The controls are uiconfig configs drawn by `UiConfigForm` (`stack` layout): icons, groups, toggle buttons, live readouts, and a spinner while an action runs; a button can be an action in `viewer.actions` with its key (`exampleAction`). It replaces `createSimpleButtons` in 22 examples, and the download buttons of the converter examples. Its info button opens the examples info tab through the `tp-example-info-toggle` event (`TOGGLE_EVENT`)
- Material panel: **Shadow Side** (Auto, Front, Back, Double), the faces drawn into the shadow maps (`material.shadowSide`; Auto is the three.js default, the side opposite to Side). Website note [Shadows: shadow side and bias](https://threepipe.org/notes/shadows.html): which faces cast, the two biases and their units, acne and peter-panning, and which to use
- `RootScene.backgroundBlurriness` is saved with the scene, shows in its UI (Background Blurriness) and renders the change: it blurs a background texture or environment map (0 to 1) as in three.js, while the environment light stays sharp
- `TonemapPlugin` warns once when the background tone mapping is turned off (`scene.backgroundTonemap` or `tonemapBackground`) and the viewer has no GBufferPlugin or DepthBufferPlugin: the screen pass finds the background pixels from the depth, so the background stayed tone mapped with no message
- Examples: a small button on each example page, with a link to its source and a prompt to copy for an agent (it replaces the code preview panel)
- `ObjectPicker.cycleWrap` (default `false`): clicking an already-selected object cycles to the next one under the cursor and wraps round to the front instead of clearing the selection, so clicking the only object under the cursor keeps it selected (Blender's behaviour)
- `ObjectPicker.cycleThroughHits` (default `true`, as in webgi): set it to `false` to always pick the front object under the cursor instead of cycling through the objects behind it
- `materialPreviewSettingsKey(options)`: the key of the viewer settings that change a material preview (environment map, intensity, rotation, tone mapping, output colour space), from `materialPreviewOptionsFromViewer`; the cache of `MaterialPreviewPlugin` uses it, and a caller that shows a preview can ask again when it changes
- `PickingPlugin.selectionUi` (default `true`): set it to `false` when the app shows the selection in another place (the `InspectorPlugin` of `@threepipe/plugin-tweakpane-editor` does); the UI of the plugin then shows only the picking settings, not the uiConfig, the geometry and the materials of the selection
- `PickingPlugin.keyboardShortcuts` (default `true`, deprecated): `false` takes the keys off the actions of the plugin (`PickingPlugin.actions`); an app sets the keys in `viewer.actions` instead (`setShortcut`, or `enabled = false` for all the keys)
- [`BVHPlugin`](https://threepipe.org/plugin/BVHPlugin.html): fast raycasts (picking, hover) on big meshes. It builds [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) trees for the mesh geometries after the frame, within a time budget, and the meshes raycast with `acceleratedRaycast` (same hits). Meshes from `autoMinTriangles` triangles get a tree; `userData.bvh` (`auto`, `on`, `off`) sets it per object. A geometry update refits or rebuilds the tree. `getBVH` gives the trees to other code. three-mesh-bvh is not a dependency of threepipe (an optional peer dependency, `>=0.9.5`; 0.9.17 and later build trees faster and with a fraction of the memory): pass it with the `load` or `lib` option, or map it in an import map. Example: `examples/bvh-plugin`
  - `statusOf(mesh)` gives the state of a mesh's tree (`Off` while the plugin is disabled), the BVH sections of the meshes refresh when their tree is built or dropped, and `memoryMB` is the memory of the trees (the size of their buffers)
  - A `geometry.boundsTree` set from outside that is not a `MeshBVH` (a `SkinnedMeshBVH`, `PointsBVH` or `LineSegmentsBVH` of three-mesh-bvh 0.9) is not adopted, so those meshes keep the raycast of three.js. The types accept three-mesh-bvh's `GeometryBVH`
  - The module of the default loader is `BVHPlugin.LIBRARY_MODULE`, like the other runtime-loaded libraries (see [dynamically loaded files](https://threepipe.org/notes/dynamically-loaded-files.html)), so the bundler of an app that does not install three-mesh-bvh does not try to resolve it
- New package [`@threepipe/plugin-annotations`](https://threepipe.org/package/plugin-annotations.html): `AnnotationsPlugin`, 3D annotations like Sketchfab's. Numbered markers on objects with a title, a text and a saved camera view; a click flies the camera to the view. Editable mode to add, edit, move and delete; the edits and the selection are undoable, and `dragOnlySelected` lets only the open annotation be dragged. `closeOnCanvasInteraction` closes the card on any click, drag or wheel zoom on the canvas. `compactCard`: a title-and-text card and a tour bar (‹ title ›) at the bottom that fades while the camera moves; `showCloseButton`. `renderCardContent` lets the app render the card from its values in `Annotation.data`. Saved in the viewer config and in the exported .glb. Example: `examples/annotations-plugin`
- [`GPUPickingPlugin`](https://threepipe.org/plugin/GPUPickingPlugin.html): `pick(x, y, filter?)` finds the front-most mesh under a point of the canvas by rendering object ids and depth into a 1×1 float target (the camera narrowed to that pixel), with the hit point, distance and world normal (on the side the camera sees; each mesh is drawn with the side of its material, so culled faces are not hit; the interpolated vertex normal, or the flat one for flat shading, octahedral-encoded in the free channels of the same pixel). One small draw, no triangle tests and no tree in memory; for hover and clicks on what is visible. Perspective and orthographic cameras, skinned, morphed, instanced and batched meshes; wireframe materials are hit on their lines, and the global clipping planes of the renderer cut the pick. It implements `IGPUPicker` (`isGPUPicker`, `pick`), the one interface for GPU pickers, so code that picks can find any of them among the plugins. Example: `examples/gpu-picking-plugin` (a marker and a normal arrow at the picked point)
- [`viewer.actions`](https://threepipe.org/guide/viewer-api.html#actions-and-shortcuts) (`ViewerActions`, made by each `ThreeViewer`): a registry of actions (`ViewerAction`: `id`, `label`, `icon`, `shortcut`, `group`, `repeat`, `priority`, `capture`, `enabled()`, `run()`, which can return or resolve to `{error, warn}`, the `ViewerActionResult`). `register(action | actions)` returns a function that removes them; `unregister(id)`, `get(id)`, `list(group?)`, `run(id)`; events `actionRun` (with the result) and `actionsChange`. A `keydown` listener on the window runs the shortcuts of the actions while the viewer has some: it leaves keys typed in text fields and keys that another handler used, runs only enabled actions, calls `preventDefault` only when an action runs, and the action registered last wins a shared key. Plugins register their actions in `onAdded` and remove them in `onRemove`. It adds no element to the page; its `uiConfig` (an `Actions` folder: the keys on or off, the toasts on or off, and a button for each action with its key) shows where a UI adds it (the Tweakpane editor shows it in its settings). `new ViewerActions()` without a viewer is a registry for a UI that is not part of one. `ThreeViewer.dispose` removes its listeners. Example: `examples/viewer-actions`
  - An action can have more keys (`shortcut: string | string[]`), a `priority` (the higher one runs when two enabled actions have the same key) and `capture` (its key runs before the handlers of the focused element, while the focus is in its viewer or on the page); a focused button, checkbox or radio button keeps Space and Enter, and a focused widget that moves with the arrow keys (a select, a range input, a tree, a list box, a menu, tabs, a toolbar) keeps the arrows, Home, End, PageUp and PageDown, also from a capture action (`isTargetKey`); a letter shortcut matches the place of the key only when the key types no Latin letter (on QWERTZ, the Z key is not `Y`); `setShortcut(id, keys | null | undefined)` and `shortcutOf(id)`: the app sets the keys in one place, also for an action registered later; `toastResults` (default `true`): the `error` and the `warn` of each run show in a toast of the viewer dialog (`viewer.dialog.toast`); with more viewers on the page, a key is for the viewer that has the focus, else for the one with the last pointer press (`viewerTakesKey`); `shortcutsOf(shortcut)`; `suspend()` and `resume()` (counted) turn the keys off for a modal UI, and while the page has an open modal `<dialog>` no key runs an action of a viewer that is not in it (`suspended`)
- Shortcut helpers (utils): `parseShortcut`, `matchShortcut` and `formatShortcut` for strings like `'Mod+Z'`, `'Shift+D'`, `'Delete'` (`Mod` is Cmd on a Mac and Ctrl on other platforms; a key name matches the character or, for a letter, a digit or a sign, its place on the keyboard; a `KeyboardEvent.code` like `KeyC` matches only its place; `formatShortcut` gives `⇧⌘Z` on a Mac and `Ctrl+Shift+Z` elsewhere, a sign that needs Shift without it: `?`, not `Shift+?`, and a numpad key as `Num +`), and `isTextTarget(target)` (an input that takes text, a text area, a select or an editable element; not a checkbox, a radio button, a button, a colour or a file input)
- The keys of the core plugins are actions, registered in `viewer.actions` while the plugin is added, so a UI lists them and the app changes their keys in one place: `PickingPlugin.actions` (Mod+A/D/C/X/V and Mod+Shift+D as letters, which follow the printed key on any layout; Escape, Delete or Backspace, H, Shift+H, F, Alt+G/R/S; a key that needs a selection is left to other handlers without one), `UndoManagerPlugin.actions` (Mod+Z; Mod+Shift+Z or Mod+Y; letters, so the Z key of a German keyboard undoes; a held key repeats; off while the plugin is disabled; the hot keys of `JSUndoManager` are off, so a key typed in a text field stays with the field), `TransformControls2.actions` (W, E, R, Q, + or =, -, X, Y, Z, Space, places on the keyboard; they also work while Shift is held down to snap), `PivotControls.actions` (Q, + or =, -, X, Y, Z, Space; with the transform gizmo on too, the gizmo whose handle was pressed last in that viewer takes the keys they share, else the transform gizmo), `PivotEditPlugin.actions` (P; Escape ends the pivot edit before it clears the selection). `gizmoActions(prefix, group, target)` makes the shared gizmo actions (it replaces the internal `handleGizmoKeyDown`)
- The viewer dialog has `toast(message, {kind, duration, container})` (`htmlDialogWrapper` shows a small chip, `windowDialogWrapper` writes to the console). Example: `examples/dialog-toasts`
- [`CanvasRecorderPlugin`](https://threepipe.org/plugin/CanvasRecorderPlugin.html), ported from webgi: records the canvas to MP4 (ffmpeg.js, `FFMPEGRecorder.LIBRARY_PATH`), to the browser's `MediaRecorder` format (`mimeType: 'auto'`) or to an image sequence. Converge mode captures a frame after the `ProgressivePlugin` converges and steps the animations by `1 / videoFrameRate` per frame. A recording keeps the format, frame rate and converge mode it started with (`recordingSettings`). Also `record(action)`, `recordCamera360`, `download360Recording`, the recorders `FFMPEGRecorder`, `CanvasMediaRecorder`, `ImageSequenceRecorder` and `ACanvasRecorder`, and an example. A recording does not start on a disabled viewer or with rendering paused; when rendering stops during one, `record()` resolves with the frames recorded so far and `stopRecording()` does not wait for frames
- `CanvasRecorderPlugin.frameSink`: an image sequence gives its frames, in order, to a sink instead of only a folder from the browser's picker: `DirectoryFrameSink` (a folder the user picks: the default where the browser can pick one, Chromium on a page that is not sandboxed), `ZipFrameSink` (one zip download, in every browser and with no picker: the default in Safari and Firefox), a function, or an object with `start`, `write`, `finish` and `dispose` (`defaultFrameSink()` gives the default). In converge mode the next frame waits for the sink. "Save frames to" in the plugin UI picks Folder or Zip download, and lists only what the browser can do. `registerRecorder(name, factory, match?, ui?)` adds a recorder under its own name, ahead of the built-in ones, with an optional entry in the format list (`unregisterRecorder` removes it)
- `CanvasRecorderPlugin.toastErrors` (default true): a failed recording shows why in a toast where the viewer's dialog has toasts (a browser or a sandboxed page that cannot save to a folder, a write that failed); cancelling the folder picker shows none. The `error` event has the error (`{error}`), and a failed `record()` rejects with it
- `CameraViewPlugin.recordAllViews()` (and its UI button) records the animation through all the camera views with the `CanvasRecorderPlugin`
- `ProgressivePlugin.postFrameConvergedRecordingDelta()` returns the recording delta of a `CanvasRecorderPlugin` (it was a stub that returned -1). `ViewerTimeline` reads it in seconds, and `GLTFAnimationPlugin` applies `animationSpeed` (and the scroll and drag factors) to it
- `ThreeViewer.enabled` dispatches `viewerEnabled` or `viewerDisabled` when it changes (also when the WebGL context is lost and restored), as `renderEnabled` dispatches `renderEnabled`/`renderDisabled`. A wait for `postFrame` can end on it, since a disabled viewer sends no frames
- `ThreeViewer.nextFrame()`: waits for the next frame and resolves `true`, or `false` when the viewer is disabled or disposed before it (a disabled viewer does not wait). The screenshot methods and `CanvasSnapshotPlugin` use it
- [`PerfPanelPlugin`](https://threepipe.org/plugin/PerfPanelPlugin.html): an opt-in FPS pill and performance card over the canvas (frame times, render CPU time, renders per second, draw calls and triangles of all passes, canvas, GPU, JS heap), with warnings for a capped frame rate (Chrome Energy Saver, Low Power Mode), CPU or GPU bound, battery, software rendering and a hidden tab. Stats in `stats` and the `update` event. Example: `examples/perf-panel-plugin`; also in the `tweakpane-editor` example (Debug tab)
  - Drag the pill or the card header to move the panel; it stays inside the container (also on a resize), a press that moves less than 3 px is still a click, and setting `position` (the Position dropdown) puts it back in a corner. The dragged place is runtime only. The open card is viewer UI (`z-index` 150 and up in the CONTRIBUTING layers table) and stacks with the other panels of that layer by the last press, so the dock of the sticky notes no longer hides it once it is opened; the pill stays at 12
- [`ViewOverridesPlugin`](https://threepipe.org/plugin/ViewOverridesPlugin.html): view the scene with one debug material (unlit, linear depth, view or world normals, material ID, UV sets) or with preset lights or another environment map (20 environment presets: 1k HDRs on samples.threepipe.org, from Poly Haven, webgi and the three.js examples), applied only while rendering, so the scene, its materials and lights do not change. Fat lines stay lines: their own material in the unlit view, the depth ramp in the depth view, the color of their material in the material ID view, grey in the normal views and magenta in the UV view. Widgets (an object with `isWidget` or `assetType` `'widget'`, and its children) keep their own materials in every view. Example: `examples/view-overrides-plugin`
- `raiseOnPress(element)` (utils): a press on a registered floating panel brings it in front of the other registered panels, through the CSS variable `--ui-raise` that the panel adds to the z-index of its UI layer. Used by `PerfPanelPlugin` and the sticky notes of the tweakpane editor.
- The `basic` uiConfig tag (`UiTags.Basic`) marks the few fields that a simple view shows, like an editor inspector with an "All" toggle. The core tags it on objects (visible, name, shadows, position, rotation, scale), materials (name, color, map, opacity, transparent, roughness, metalness, normal map, emissive, transmission, ior, thickness), line materials, lights (enabled, name, color, intensity, cast shadow, spot angle and penumbra, point distance, rect area size), cameras (name, field of view or zoom) and the Enabled toggle of the core material extensions. Tag fields, not folders: a simple view shows a folder only for the basic fields in it, and a folder with the tag as a whole. Tags are metadata, the full UI does not change. `findTaggedUiConfigs(config, tag)` lists the tagged configs of a tree with the folders above them, `hasUiTag(config, tag)` checks one config. See [UI Configuration](https://threepipe.org/guide/ui-config.html#basic-fields)
- [`Object3DWidgetsPlugin`](https://threepipe.org/plugin/Object3DWidgetsPlugin.html): lights and cameras get a round icon at their position. It always faces the camera, keeps its size in pixels, is drawn on top of the scene and is not in the GBuffer, the depth passes, shadows or exports. Each kind (directional, spot, point light, perspective and orthographic camera) has its own colour and icon; a light icon has a dot in the light's colour. A click on an icon selects its light or camera through the `PickingPlugin`, also when a model is in front of it. Options with UI: `showIcons` (default `true`), `iconSize` in CSS pixels (default 22), `iconMode` and `showShadowFrustum` (default `false`): the frustum of the shadow camera of a directional or spot light that casts shadows (`ALightHelperWidget.shadowHelper`)
- `Object3DWidgetsPlugin.iconMode` (`'dom'` or `'sprite'`, default `'dom'`, a dropdown in the UI) sets how the icons are drawn, and switches all icons at runtime. `'dom'`: SVG elements in a layer over the canvas (`WidgetIconOverlay`, `z-index` 8), sharp at any pixel ratio and never in a render, screenshot or recording; a click or tap selects the object through the picker as a click on a sprite does (the same check, `hitObject` event, picking mode, multi-select and click limits; no pointer cursor on icons that cannot be selected), the pointer on an icon hovers the object when hover is on, the nearer icon is on top, icons behind the camera are hidden; without a viewer container in a page the icons are sprites. `'sprite'`: camera-facing quads in the scene (`WidgetIcon`, an unlit mesh that writes only its GBuffer flags, so it is not tone mapped), seen in WebXR and with an offscreen canvas and part of a render; their texture is drawn at about one texel per device pixel (`iconSize` times the render scale) and again only when one of them changes. In both modes, where icons overlap the nearer one gets the click, and an icon whose centre is just out of the view still shows at the edge (the sprites are not frustum culled). A hidden sprite icon and the lines of the shadow frustum are not picked, and a click there goes to what is behind them
- `widgetKinds`, `getWidgetKind`, `getWidgetIconShapes`, `getWidgetIconSvg`, `createWidgetIconTexture`, `getWidgetIconTextureSize` and `widgetIconLayout` (`src/three/widgets/widgetKinds.ts`): the colour and the icon of each kind of light and camera, the shapes of the icon (one definition), drawn as SVG or on a canvas texture, for any UI that shows lights and cameras. `WidgetIcon` is the icon sprite, `WidgetIconOverlay` the DOM layer of the icons. `AHelperWidget` has `kind`, `color`, `showIcon`, `iconSize`, `iconMode`, `hasIcon` and `icon`
- `ObjectPicker.selectableFor(object)`: the object that a pick on `object` gives (it or its nearest visible parent that meets `selectionCondition`), used by the ray hits of `checkIntersection` and by the DOM icons of `Object3DWidgetsPlugin`. `isPickable` also accepts a widget itself, and returns false for a part of a widget with `userData.userSelectable === false` (or under one). A ray hit on a part of a widget that is not picked no longer goes up to the widget. `AHelperWidget.batchUpdate(fn)` sets several options with one update
- `ObjectPicker.selectHit(hit, event)` and `hoverHit(hit)`: select or hover a hit as a click or a pointer move on the canvas does (the `hitObject` event, which can consume a click, the picking mode, multi-select). The canvas pointer uses them, and so do the DOM icons of `Object3DWidgetsPlugin`
- `UiTags` lists all the uiConfig tags that threepipe sets: `ContextMenu` (`context-menu`), `HeaderAction`, `Interaction`, `Advanced`, `Performance`, `Debug`, `Widget`, `GeneratedGeometry`, `Animation`, `Constraints` and `Constraint`, next to `Basic`. The values are the same strings as before, and the core configs use the enum members in place of the string literals. See [UI Configuration](https://threepipe.org/guide/ui-config.html#tags)
- `userData.renderToFlags` on materials: a material that is not drawn into the GBuffer (`renderToGBuffer: false`) writes only the GBuffer flags of its pixels, no depth and no normal, so SSAO, SSR, depth of field and outlines do not change. It is drawn after the other objects, without depth write and with its own depth test; pixels with an alpha of about 0 are left out, and it has no blending. Not set, nothing changes. The helper widgets (light, camera, skeleton and bone helpers, `BoxSelectionWidget`) set it, so with their `toneMapped: false` the screen pass no longer tone maps them and they keep their exact colors (they looked grey). With the flags texture (`renderFlagsBuffer`, on by default), for materials drawn by the GBuffer material (`allowOverride` true, or fat lines). `GBufferRenderPass.renderFlagsOnly` and `flagsOnlyMaterials`, `GBufferMaterial.flagsOnlyMaterials`. See [GBufferPlugin](https://threepipe.org/plugin/GBufferPlugin.html#materials-in-the-gbuffer)
- Material previews for an inspector: [`MaterialPreviewPlugin`](https://threepipe.org/notes/material-previews.html) renders a preview of a material on a sphere, a cube or a given mesh (`request(material, {shape, geometry, size}, callback)`, with `cancel()` on the returned handle). It renders in `preFrame`, at most `maxPerFrame` (1) per frame, renders a changed material in the next frame and at most every `dragInterval` (32) ms while the material changes continuously (a `materialUpdate` with `last: false` during a drag, or changes without `last` less than `dragInterval` apart from an animation or a material transition; the last change renders too), has its settings in its UI (`enabled`, `size`, `maxPerFrame`, `dragInterval`, `maxCacheSize`; not saved with the viewer), shares one render between equal requests, lets materials take turns (the preview rendered longest ago first), takes a view (`cameraDirection`, `cameraDistance`) and its own `dragInterval` per request, skips changes that do not change the look (`ignoreChange`, a rename by default), renders a material with `vertexColors` with its own colour on the preset shapes (they have a white vertex colour), and caches the previews by material, shape, geometry, size and change counter (and the viewer's environment map and tone mapping). Examples: `examples/material-preview` (the simple use), `examples/material-preview-inspector` (the materials of a model) and `examples/material-preview-lab` (a palette with animated materials, and the benchmark)
- Offscreen snapshots: `snapObjectPixels`, `snapObjectToCanvas` and `snapObject(renderer, object, {size, toneMapping, outputColorSpace})` render into a small half float target, tone map it with the functions of `TonemapPlugin` (three.js tone mapping, exposure, contrast, saturation), convert to sRGB and read back only that target. The canvas is not changed, so no `viewer.setDirty()` is needed and the progressive rendering does not restart. Screen space material extensions (SSAO, SSR) are off in this render. `SnapObjectResources` keeps the targets between snapshots
- `MaterialPreviewGenerator.renderToCanvas` and `renderPixels`: offscreen material previews with options for the shape (`mesh` with a geometry, fitted to its bounds), size, environment map (intensity, rotation), tone mapping and output colour space. `materialPreviewOptionsFromViewer(viewer, material?)` returns the options of the viewer, so the colours of a preview match the viewport; with a material, the tone mapping follows its opt-out (`TonemapPlugin.isMaterialTonemapped`: `userData.gBufferData.tonemapEnabled = false` or `postTonemap = false`, when the screen pass reads the GBuffer flags). `generate` renders offscreen when `options.size` is set. The hemisphere light of the preview scene (`light` option) is off by default only when there is an environment map and the material is lit by it (`MeshStandardMaterial`, `MeshPhysicalMaterial`); Phong, Lambert and unlit materials keep the light, so they are not black

### Changed

- `TransformControls2` and `PivotControls` do not listen to keys themselves now: their plugins register the keys (`actions`) in `viewer.actions`. An app that makes a gizmo without its plugin registers them: `viewer.actions.register(controls.actions)`
- Uses ts-browser-helpers 0.23.0 (was 0.20.0). The dialogs of `viewer.dialog` with a UI plugin (`htmlDialogWrapper`: alert, confirm, prompt, choose) are modal `<dialog>` elements: the page behind an open dialog takes no click and no focus, and a close by the browser (Escape, the Android back gesture) resolves the dialog as its Escape does. They have the look of a Figma-like UI, a dark mode and CSS variables (`--dialog-*`) for an app's theme.
- `ObjectPicker.setSelected` of a list switches the selection mode as its first item does (a list of objects after a material: object mode again), as a single item does
- `EditorViewWidgetPlugin`: the container of the widget has the class `editor-view-widget`, so a page can place it (the floating layout of the tweakpane editor frame keeps it out of its cards).
- `Object3DWidgetsPlugin` depends on `GBufferPlugin` and adds it to the viewer: the widgets have `toneMapped: false`, which works through the GBuffer flags. Without them, the tone mapping changed the colours of the helper lines and of the `'sprite'` icons
- Prereleases: `npm i threepipe@next` installs a prerelease of the next version (dist-tag `next`), and the three.js upgrade lanes publish under `three-rNNN`. With plugins under npm, add `"overrides": {"threepipe": "$threepipe"}` (npm does not count a prerelease as matching a plugin's peer range); see the [FAQ](https://threepipe.org/guide/faq.html#prereleases)
- The lines of `CameraHelper2` are drawn in the camera colour from `widgetKinds`: the frustum, cone, up and target lines in one colour and the cross darker. The light helpers (`DirectionalLightHelper2`, `SpotLightHelper2`, `PointLightHelper2`) keep the light colour for their lines, and the shadow frustum uses it too. `color` still sets another colour, and a change of `color` now redraws the widget. The helpers share one line material setup (`AHelperWidget._createLineMaterial`)
- The `loadAsset` event of `AssetManager` has `options`: the add options given to `loadImported` (without `autoSetEnvironment` and `autoSetBackground`), so a listener can tell that a viewer config in the asset was not imported (`importConfig: false`)
- Built with Vite 8 (Rolldown and Oxc): the published bundles keep the same bundled dependency versions and target Chrome/Edge 111, Firefox 114 and Safari 16.4 (was Chrome/Edge 107, Firefox 104, Safari 16)
- `lib/index.js` keeps its `@license` banner (the old minifier removed it)
- The declaration files are written by TypeScript 7 (`tsc --emitDeclarationOnly`) instead of `vite-plugin-dts`. They are the same apart from formatting (`import type`, union order, quotes) and type-check with TypeScript 5.0, 5.8, 6.0 and 7.0; their source map links point to the `.d.ts.map` next to them (they pointed to missing files)

### Fixed

- Transparent objects with `rgbm: true` (the viewer default) had their opacity applied twice: the transparent layer is already premultiplied by alpha, and `ExtendedRenderPass` multiplied it by alpha again when it put it over the opaque layer, so faint parts came out too dark (a white plane at opacity 0.5 over black was sRGB 137 instead of 188; 0.25 was 71 instead of 137). They now match `rgbm: false`. Scenes with transparent or transmissive objects with opacity below 1 look brighter there. Example: `examples/transparent-rgbm` (the same scene with rgbm on and off, side by side)
- `autoScale` keeps the lighting of a model that brings its own lights. It scaled the object but not its point and spot lights, which fall off with distance^decay in world units, so a scaled-down scene came out 1/scale^decay too bright (an imported 30 m room scaled to radius 1 turned white). It now scales point and spot light intensity by scale^decay and their `distance`, the size of rect area lights, and the near/far of perspective shadow cameras; undo restores them
- The shadow maps are drawn again after a material change that changes what casts: Side, Shadow Side, Visible, Wireframe, Alpha Test, the map and alpha map, the displacement map, scale and bias, and the clipping planes (the `change` of `setDirty`, listed in `ThreeViewer.ShadowMaterialChanges`), a `setDirty()` with no `change`, and an object getting another material. Before, the old shadows stayed until something else reset them: for the first frames of a change with `SSAAPlugin` (it draws them again from the second frame), and for good without it
- `IAssetImporter` declares `resolveURL(url)`, which `AssetImporter` has (`@threepipe/plugin-blend-importer` calls it)
- `ChromaticAberrationPlugin`: the Intensity slider goes to 1 (was 0.3), so the panel shows the default of 0.5 (it showed 0.300 while the effect used 0.5)
- Camera UI: one Controls Mode dropdown. `PerspectiveCamera2` and `OrthographicCamera2` also had a second one, from a `@uiDropdown` on `controlsMode` that listed the modes once, when the camera was made (only `orbit`). Setting a mode that a plugin adds (seen with `deviceOrientation`) while the UI showed the camera could set it back to none, so the overlay of the `device-orientation-controls-plugin` example left the camera with no controls on its first tap. The dropdown of `makeICameraCommonUiConfig` stays: it lists the modes again when a plugin adds one, and no longer lists `orbit` twice
- Examples: the gallery deletes the custom example that was clicked (it read the id from the wrong place and removed the last one); the `gltf-spec-gloss-import` link has its trailing slash, so its deep link and its page work; `ogc-tiles-mars` is in the gallery (the docs link to it); the Loading text before an example starts is dark, like the spinner (it was light grey on the white page); the titles of 11 examples that were copied from another one (e.g. vue-sfc-sample was "React/TSX Sample") name their example, with their e2e checks; the Tweakpane panel of the examples starts collapsed on phones (124 examples forced it open, over most of the canvas), and the featured plugin's folder starts open in bloom, material configurator, glTF animation and the HDRi and advanced ground examples
- Progressive rendering converges at a fractional render scale (for example a device pixel ratio of 1.25 or 1.5, or a render scale fitted to a frame budget): the jitter of `SSAAPlugin` calls `setViewOffset` with the render size times the render scale, and three sets the camera's aspect to that ratio, which can differ from the canvas ratio in the last bit. `PerspectiveCamera2` with `autoAspect` reset it and marked itself dirty on every jittered frame, so the frame count never passed 2 or 3, and converge-mode recordings of `CanvasRecorderPlugin` never stepped. With `autoAspect`, an aspect equal to the canvas ratio within float rounding is no longer a change
- `PickingPlugin`: clearing the selection because the plugin was disabled no longer records an undo step
- `ObjectPicker.setSelected`: selecting the already selected object again (a click on an object selected from code, or a cycle that comes round to it) no longer dispatches `selectedObjectChanged` or records an undo step; only the stored hit is updated
- `Dropzone`: drops whose `DataTransfer` was built by script (`new DataTransfer()` + `items.add(file)`) or whose items give no file entry are read from `dataTransfer.files` instead of being ignored
- `PickingPlugin.widgetEnabled = false` also detaches the hover widget. Before, the hover box stayed on the last hovered object, because the hover updates do not move it while the widgets are off (with `hoverEnabled`, when `OutlinePlugin` or `SelectionOutlinePlugin` turns the widgets off)
- `GBufferPlugin`: the GBuffer ignored the alpha of `map` and `alphaMap`: three.js compiles the map chunks only for a material with its own `map` (`alphaMap`), and `GBufferMaterial` only set the uniforms. So a cutout (leaves, lace, a decal with `alphaTest`) wrote depth, normal and flags over its whole quad, and SSAO, SSR, depth of field and outlines saw a solid surface. `GBufferMaterial` now defines `USE_MAP` and `USE_ALPHAMAP` with their UV, also for a GBuffer material set on the object (`customGBufferMaterial`), with the `alphaTest` of the object's material (with a material array, the material of each geometry group), the UV set of each texture (`Texture.channel`) and `userData.inverseAlphaMap`. The `alphaTest` itself did not cut either: three.js sets the `alphaTest` uniform only for its own materials, and the GBuffer material now sets it. With `alphaTest` 0 nothing is cut, as in the render; a flags-only draw (`renderToFlags`) leaves out the pixels with an alpha of about 0
- GBuffer, depth and normal buffer passes: a transparent material with `userData.renderToGBuffer` (or `renderToDepth`) set to `false` is left out, also when it has no maps and an opacity of 1. Such a material was drawn as opaque, so it wrote depth and normal. When neither is set, it still draws as opaque
- `GBufferPlugin`: fat lines (`LineSegments2`, `Line2`, `Wireframe`, drawn with their `customGBufferMaterial`) write the GBuffer flags of the plugins, like the other objects. Their flags had all the bits on, so for example `toneMapped: false` or `userData.postTonemap = false` on a line material did not stop the tone mapping
- `TonemapPlugin`: a material with `toneMapped: false` is no longer tone mapped. The tonemap bit of the GBuffer flags now also reads `material.toneMapped` (after `userData.gBufferData.tonemapEnabled` and the legacy `userData.postTonemap`, which still win), so the three.js flag works, also on glTF materials that `GLTFMaterialExtrasExtension` loads with it. Objects that are not drawn into the GBuffer (`userData.renderToGBuffer = false`, like the helper widgets) are not changed by this
- `MaterialConfiguratorBasePlugin`: the generated previews (`generate:sphere`, `generate:cube`, `generate:cylinder`) render offscreen at `previewSize` (256, `Preview size` in the plugin UI) pixels with the viewer's environment map and tone mapping, so their colours match the viewport. Before, they were rendered to the canvas without tone mapping and in the linear output of the renderer (darker and more saturated than the viewport), the whole canvas was encoded as a png, and the screen space effects of the viewport (SSAO, SSR) sampled the main view's buffers in the preview
- `SwitchNodeBasePlugin`: the previews of the nodes render offscreen at `previewSize` (256, `Preview size (px)` in the plugin UI) pixels in the viewer's scene, with the viewer's tone mapping and a transparent background. Before, the whole canvas was rendered with a square camera (the thumbnail was stretched to the canvas shape), without tone mapping, and encoded as a png. `getPreview` and `MaterialConfiguratorBasePlugin.getPreview` no longer call `viewer.setDirty()` by default (`viewerSetDirty` is `false`), since the previews do not change the canvas
- `snapObject` puts back the layers of the object when the object was hidden, and when the render throws
- `renderer.renderWithModes` puts back the render mode flags (`screenSpaceRendering`, `backgroundRender`...) when the render throws. Before, a throwing render left them set, for example SSAO stayed off in the main view after a failed preview render
- `Dropzone` (and `DropzonePlugin`): a dropped file loads in a sandboxed page (an iframe or a page served with `CSP: sandbox`, like the PR previews on files.threepipe.org). The browser refuses `FileSystemFileEntry.file()` there, and the drop stopped with "Could not load file … EncodingError". A dropped file whose entry cannot be read is now taken from `dataTransfer.files`. A file or folder that still cannot be read is logged and skipped, and the other files load; a drop where nothing can be read is a `droperror`
- The examples page opens the Tweakpane Editor of the same build (`./tweakpane-editor/`), not the one on threepipe.org. It also works in a sandboxed page: it read `localStorage` on load, which throws there, so the list did not open any example (a click left the page). Without storage, custom examples and edited files are not kept
- `LoadingScreenPlugin`: every file entry is one line on a narrow screen. Before, an entry with a long file name wrapped after the state (`downloading:` alone on its line, the name on the next) and a name wider than the screen pushed the list out of it. Each entry is now its own row: a long name is truncated with an ellipsis, and the state and the progress stay visible. The layout on wide screens does not change
- Screenshots no longer wait forever when the viewer renders no frame: a disabled viewer (`enabled` false, also after a lost WebGL context, or disabled while they wait) or paused or failed rendering (`renderEnabled` false). `getScreenshotDataUrl` and `getScreenshotBlob` read the canvas as it is; `CanvasSnapshotPlugin` warns, puts back its changes (progressive frame count, pixel ratio, camera interactions) and returns `undefined`
- Runtime `userData` keys are no longer saved with objects. The rule: keys that start with `_` are kept on clone and in JSON but not in glTF; keys that start with `__` are kept nowhere (not on clone, not in JSON, not in glTF). `toJSON` of every threepipe object (meshes, lights, cameras, groups) now leaves out the `__` keys, at every depth, in `object.userData` and in the camera `userData`, like clone does. New `copyPublicUserData` helper for the glTF filter (`_` and `__`)
- `copyUserData` (and clone) keeps public keys named like `Object.prototype` methods, such as `toString`
- A camera from a loaded file or viewer config no longer becomes the main camera. Files saved while the camera was the main camera carry `userData.__isMainCamera`; loading such a file into a viewer with another main camera (like an editor camera) marked the default camera as main, and its controls stayed disabled when it later became the main camera. `PerspectiveCamera2.fromJSON` and `OrthographicCamera2.fromJSON` now ignore the `__` `userData` keys in the data and keep their own
- glTF import: keys that start with `__` in the `extras` of a glTF file (from other tools) are not put into `userData`
- glTF light extras: the shadow camera `userData` is written and read without the private keys
- `CameraViewPlugin.animateToView` and `InteractionPromptPlugin` turn the user interactions back on for the camera they animated. Before, they turned them on for the main camera at the end, so a camera that stopped being the main camera during the animation stayed locked (its controls off), for example after a switch to an editor camera. `animateToView` with a `camera` argument that is not the main camera had the same problem. A new main camera now stops the interaction prompt, which puts its camera back.
- The GBuffer, depth and normal buffer passes (`GBufferRenderPass`) put back the `forcedOverrideMaterial` that an object had after their render (new `forceObjectMaterial` and `restoreObjectMaterial`), instead of deleting it. The depth and GBuffer line materials (`createLineDepthMaterial`, `createLineGBufferMaterial`) take the line material of the object when another material is forced on it. The shader merge of these line materials is the new `mergeLineShader` helper (`src/utils/line-material.ts`)
- `PickingPlugin`: `userData.userSelectable = false`, `userData.bboxVisible = false` and `visible = false` on a picked object or on one of its parents keep it out of the selection again. The selection condition walked to the scene root before it checked them, so it only checked the root: the ground mesh of `BaseGroundPlugin` could be selected, and a click on a Troika text selected its inner text mesh instead of the text wrapper. The condition is exported as `isPickable`
- glTF/glb export writes the same file for the same input. The images are encoded asynchronously and three.js gave each one the next bufferView when it finished, so the image order in the file changed between exports. `GLTFWriter2` now writes the image bufferViews in the order of the images, once all the pending work is done (also work that pending extension work starts). The e2e tests had a test-only patch for this, which the production build removed, so the `glb-export` test failed on every run; the patch is removed

## [0.6.1] - 2026-11-15

### Fixed

- `AssetImporter` works in sandboxed documents (an opaque origin, like a page served with `CSP: sandbox` without `allow-same-origin`, or a sandboxed iframe): any read of `window.caches` throws a SecurityError there, and the viewer stopped before it started. The importer now skips Cache Storage when the page can't use it


## [0.6.0] - 2026-10-23

### Added

- `NormalBufferPlugin.renderTransparent` (default `true`, serialized, UI toggle): set it to `false` to apply the same material rule as the GBuffer depth to the normal buffer, with the `userData.renderToDepth` and `userData.renderToGBuffer` overrides (objects with a custom GBuffer or normal material can still differ); for screen-space effects that combine both buffers
- Add [`@threepipe/webgi-plugins`](https://threepipe.org/package/webgi-plugins.html) package page to the website, with the live showcase viewer from webgi.dev

### Changed

- Switch `three` and `@types/three` dependencies from GitHub Releases tgz URLs to npm packages using `npm:` aliases
  - [`three-modded`](https://www.npmjs.com/package/three-modded) ([GitHub](https://github.com/repalash/three.js-modded))
  - [`three-types-modded`](https://www.npmjs.com/package/three-types-modded) ([GitHub](https://github.com/repalash/three-ts-types))
- Set up CI/CD with OIDC trusted publishing for both `three-modded` and `three-types-modded` npm packages
- Upgrade `three` from v0.163.10003 to v0.168.10008 (see details below)
- Fix `Iterator.forEach()` — use `Array.from()` for Map.keys() iteration (pre-node22 compat)
- Keep GBuffer `unpackNormal` finite for finite encodings outside the valid disk (including quantization at its boundary), preventing NaNs from the square root from propagating into screen-space filters. Valid encodings are unchanged; out-of-range results are not necessarily unit normals
- Fix `npm run build-examples` on a fresh clone without `examples/.env`: `generate-example-env` now exports every key of `examples/sample.env` (empty when unset), so examples importing `CESIUM_ION_API_TOKEN` and others type-check

### Fixed

- Type declarations resolve under `moduleResolution: node16 | nodenext`. Relative imports in the emitted `.d.ts` files of threepipe and every plugin now carry `.js` (`./core/index.js`); without it those consumers got none of the exports and `declare module` augmentations did not apply. The build fails when a declaration imports a path consumers cannot resolve (`fixDtsImports` in `scripts/vite-utils.mjs`)
- Declarations no longer import extensionless `three/...` subpaths that only `moduleResolution: node` resolves (`TransformControls`, `PolyhavenMaterialGLTFLoader`; `lerp` in #57)
- Plugin declarations that no consumer could resolve: `plugin-extra-importers`, `plugin-geometry-generator` and `plugin-svg-renderer` emitted `import('./threepipe')` from their tsconfig `paths` alias (now `import('three')`), `plugin-3d-tiles-renderer` imported an extensionless `GLTFLoader` path, `plugin-gaussian-splatting` did not ship `ISort.d.ts` and its `exports` named a `types` file that is not in the package (now `./dist/index.d.ts`, first), and the `plugin-gltf-transform` `/lib` declarations kept extensionless imports and a deep `@gltf-transform/extensions/dist/...` import that the package does not export (`EncoderOptions` now comes from `KHRDracoMeshCompression.setEncoderOptions`)
- `Importer.onCtor` is a method signature, so importer plugins (`STLLoadPlugin`, `KTX2LoadPlugin`, ...) type-check in consumers with `strict` and `skipLibCheck: false`
- Add `npm run test:types`: a static check of the built declarations of core and every plugin (`.js` on relative imports, `exports` `types` first and present, a plugin's declarations import only its dependencies, optional peers or threepipe's); it also packs threepipe and `@threepipe/plugin-tweakpane` and type-checks a consumer project under TypeScript 5.0, 5.8, 6.0 and 7.0 with `bundler`, `node16`, `nodenext` and `node` resolution; the publish workflow runs it before every publish
- Fix `CascadedShadowsPlugin` shadows not rendering (regression from v0.3.0) — `refreshAttachedLight` was picking up a cascade light as the source due to `_lightAutoAttached` being set after `@onChange` fired synchronously; added re-entrancy guard to `refreshLights`; removed stale uniform upload optimization that skipped re-upload after shader recompilation
- `DRACOLoader2`: enable WASM decoder by default
  - Removed `setDecoderConfig({type: 'js'})` hack from constructor — decoder now uses WASM build when available, auto-falls back to JS via three.js's built-in `typeof WebAssembly !== 'object'` check
  - Fixed `initDecoder()` / `initEncoder()` to pass loader config (including `wasmBinary`) and await the `onModuleLoaded` emscripten callback before resolving — required for async WASM init; previously the WASM branch was dead code because the config was never forwarded to the module factory
  - Added `decoderModulePending` cache in `initDecoder()` symmetric with `encoderPending`
  - Encoder default stays `{type: 'js'}` (documented on the field) because the default CDN path (`cdn.jsdelivr.net/gh/google/draco@1.5.6/javascript/`) does not ship `draco_encoder.wasm`; override to `{}` or `{type: 'wasm'}` only if your decoder path hosts it (e.g. `draco3dgltf` npm package)
  - Added `DRACOLoader2.SetDecoderWasmBinary(wrapperJs, wasmBinary)` helper for bundling the WASM decoder with app source, symmetric with `SetDecoderJsString`
  - Updated `SetDecoderJsString` docblock: users bundling only the JS build should also call `setDecoderConfig({type: 'js'})` on the instance to skip the wasm fetch
  - Removed duplicate `setDecoderConfig({type: 'js'})` hack from `GLTFDracoExporterBase` (plugin-gltf-transform)
- `AssetImporter.removeImporter` now also removes (and disposes) the loaders created by the importer. They were still used for new files after the importer was removed, so replacing the importer for an extension had no effect once a file of that type was loaded
- `AssetImporter.clearLoaderCache` removes the handlers of the disposed loaders from the loading manager, the disposed loaders were still returned for new files
- `drc-load` example: add `LoadingScreenPlugin`
- `overrideThreeCache` (`src/three/utils/cache.ts`): reject invalid payloads on both read and write
  - On `threeCache.add`, skip payloads whose `byteLength` / `size` / `length` is 0 — previously a one-off corrupted fetch (extension interference, aborted network, flaky response) persisted a 0-byte `Response` to `CacheStorage` that replayed on every subsequent load
  - On `threeCache.get`, if the cached `Response` decodes to an empty payload or fails to decode (e.g. truncated json), delete the stale entry and return `undefined` so three.js falls through to a fresh network fetch. Existing 0-byte cached entries auto-heal on the next load
  - Symptom this fixes: "THREE.DRACOLoader: Unexpected geometry type" (or similar binary-decode errors) persisting in one browser profile while working in Incognito
  - Fix every `FileLoader` load throwing `Cannot read properties of undefined (reading 'then')` when no `CacheStorage` is available (insecure context, `file://`, Node) — the cache is no longer patched without a storage, three.js `Cache` is used as is
  - Fix the original three.js `Cache` functions being lost when `overrideThreeCache` is called again after a call without a storage
  - Fix `json` and `document` responses being stored as `[object Object]` / `[object XMLDocument]` — they are serialized before writing to the storage
  - Fix urls that merely start with `blob` (like `blobstore/file.glb`) being skipped, only `blob:` urls are
- Fix EXR export of render targets failing with `ReferenceError: texture is not defined` in `EXRExporter` (`exportRenderTarget`, render target preview "Download", `AssetExporter`) — broken in 0.5.1 with three v0.163.10003, fixed in `three-modded` 0.168.10004.
- Fix `DepthBufferPlugin` background being read as the near plane after the r168 upgrade — three.js changed `packDepthToRGBA` (most significant byte moved from alpha to red), so the depth target's black clear color unpacked to ~0 instead of ~1. With the plugin as the primary gbuffer this made `ScreenPass` drop the scene background (alpha 0) and disabled `tonemapBackground`/`clipBackground`. The target is now cleared to the packed far value for the active `depthPacking` (white for RGBA, RGB and RG, black for Basic).
- Fix textures randomly missing on OBJ+MTL models — `MTLLoader2` waited only 50ms for each texture and created the material without the map when the image took longer (the map was then never added). Independent maps and used materials now load concurrently; the loader waits for every texture to load or fail, so `viewer.load()` of an `.obj` resolves with complete materials. (`obj-to-glb` example exported untextured or partly textured models because of this)
- Fix loads hanging forever (e.g. `viewer.load()` of an `.obj` with MTL textures) when the `CacheStorage` lookup fails (storage unavailable, quota, corrupted entry) — `overrideThreeCache`'s `threeCache.get` rejected, and `ImageLoader` doesn't handle that rejection, so neither `onLoad` nor `onError` fired. A failed lookup is now treated as a cache miss (warns, falls through to the network). Failures in `threeCache.add`/`remove` are warned instead of leaving unhandled promise rejections.
- `snapObject` (and so `MaterialPreviewGenerator` and switch node previews) now clears to transparent explicitly instead of using the clear color left by the last pass. Previews have a transparent background, and the previous clear color and alpha are restored even if rendering or PNG encoding fails.
- Fix `OrbitControls` (`three-modded` 0.168.10007, 0.168.10008): with damping disabled, perspective wheel/pinch zoom applies the full step; constructing the controls keeps the camera distance; an `update()` with nothing to apply leaves the camera position exactly as set (it drifted by floating point error on every idle update).
- Fix EXR export with ZIP/ZIPS compression writing corrupt data for partial or incompressible blocks (`three-modded` 0.168.10008).
- Fix `Texture` construction throwing in Node.js, where `ImageData` is not defined (`three-modded` 0.168.10008).
- Note: RGBA-packed depth (depth and shadow map targets, and their exported images) has a different byte layout since three.js r167. Values decoded with `unpackRGBAToDepth` in the same version are unchanged.

### three.js r168 Upgrade

- Upgrade `three` from v0.163.10003 to v0.168.10008 and `@types/three` to v0.168.10003
- Upgrade `ts-browser-helpers` to >=0.20.0
- ETC1 compressed textures with an sRGB `colorSpace` are now decoded as sRGB — three.js uploads ETC1 as ETC2 since r164, which has an sRGB variant (previously the color space was ignored for ETC1). Such textures render darker than before, matching the same image in BC/ASTC.
- Update `getShadow` GLSL calls — r168 adds `shadowIntensity` parameter (6 args instead of 5). Updated in `CascadedShadowsPlugin` (4 calls), `progressive-hdr-shadows-exp` example, and `SSContactShadowsPlugin` (webgi)
- Remove `useLegacyLights` — deprecated since r155, removed from r168 types. Removed from `IRenderManager` interface, `RenderManager` getter/setter, and viewer config migration
- Update `IRenderTarget.depthTexture` type to `DepthTexture | null` (r168 nullability change)
- Add `nodes: Record<string, any>` to `SerializationResourcesType` to satisfy r168's `JSONMeta` interface
- Add `__register`/`__unregister` events to `IObject3DEventMap`, `MaterialEventMap`, `BufferGeometryEventMap`, and `TextureEventMap` for r168 strict event map typing
- Widen `IScene.addObject` constraint to accept raw `Object3D | IObject3D` — returns `T & IObject3D` so users get the upgraded type without casts
- Add `toJSON(meta?: any): any` override to `ILight` to resolve dual-extend conflict between `Light` and `IObject3D`
- Update `MaterialExtender` callbacks to accept `WebGLRenderer` (matching r168 event map types), cast to `IWebGLRenderer` inside
- Update `ICameraControls.domElement` type to `HTMLElement | Document | null` for r168 OrbitControls compat
- Fix `ExtendedRenderPass` — explicitly type `renderer.properties.get()` result for r168 stricter types
- Cast to `IObject3D` in `AHelperWidget` for `addEventListener` calls (r168 strict `Object3DEventMap`)
- Add `RootScene` `@ts-expect-error` on narrowed `addEventListener` override (intentionally narrower than parent)
- Fix `Uint8Array<ArrayBuffer>` generic syntax removed (TS 5.8 compat with r168 types)
- Add support for `RGBDepthPacking` and `RGDepthPacking` in `depthPackingStrategies` and `DepthBufferPlugin`.

## [0.5.1] - 2026-04-05

### Added

- Add keyboard shortcuts in `PickingPlugin`:
  - Delete/Backspace — delete selected (with confirmation dialog)
  - Ctrl+D — duplicate with smart offset; Ctrl+Shift+D — duplicate with alternate mode
  - Ctrl+C/X/V — copy/cut/paste (paste into containers, as siblings next to leaf objects)
  - H — toggle visibility; Shift+H — unhide all
  - F — focus/zoom camera to fit all selected objects
  - Alt+G — reset position; Alt+R — reset rotation; Alt+S — reset scale
- Add `DuplicateTracker` with two modes (`simple`/`compound`), configurable via `duplicateMode` property and UI dropdown. Offset applies only when selection is unchanged since last duplicate. Fully undoable with save/restore state.
- Add `ObjectClipboard` — internal clipboard for copy/cut/paste. Clones (copy) or moves (cut) directly to destination parent. UUID-preserving cut+paste (single paste).
- Add `duplicateObjects()` and `deleteObjects()` batch functions in `iObjectCommons` with single undo entry
- Add `handleGizmoKeyDown()` — shared keyboard handler for `TransformControls2` and `PivotControls`

### Fixed

- Fix ShiftRight not activating snapping in `TransformControls2`
- Add missing `selectionFilterTest` on `PivotControlsPlugin` — consistent with `TransformControlsPlugin`

## [0.5.0] - 2026-03-30

### Added

- Add `PivotControlsPlugin` — interactive pivot gizmos with all transform handles (translation, rotation, scaling) visible simultaneously
- Add `PivotEditPlugin` — interactive pivot point (origin) editing with presets (center, bottom, origin) and drag-to-move gizmo, toggle with `P` key
- Add `MultiSelectHelper` — shared helper for multi-object transform support in both `TransformControlsPlugin` and `PivotControlsPlugin`
- Add multi-select support in `PickingPlugin` — hold Shift/Ctrl/Cmd to select multiple objects, with `multiSelectEnabled` toggle and `getSelectedObjects()`, `toggleSelectedObject()` methods
- Add multi-select support in `TransformControlsPlugin` — transform multiple selected objects together via a median-positioned dummy
- Add `PivotControls` (three.js level) — standalone pivot control gizmo implementation with arrow, slider, rotator, and scaler handles
- Add widget handle picking support in `ObjectPicker` — resolve widget handles from raycast hits for interactive gizmo interaction
- Add `compensateSharedGeometry` parameter to `pivotToPoint` — adjusts positions of other meshes sharing the same geometry so they stay in place
- Add `ShapeTubeExtrudePlugin` — interactive extrusion of flat geometry along a curve path with configurable cross-sections, shape scaling, and multi-material splits
- Add `tube`, `shape`, `tubeShape`, and `line` geometry generators to `GeometryGeneratorPlugin` for creating tubes along curves, flat 2D shapes, tubes with arbitrary cross-sections, and curve/path visualization
- Move `LineGeometryGenerator` from `@threepipe/plugin-geometry-generator` to core — line/curve types are core three.js and needed by other core generators
- Add `TubeShapeGeometry` — extrudes a closed 2D Shape along a 3D Curve path with support for arbitrary cross-section shapes
- Add `EllipseCurve3D` — 3D version of three.js EllipseCurve for creating circular/elliptical 3D paths
- Add `camera.fitObject()` on `ICamera` — instantly frames the camera to fit given objects, computing fitting distance and setting position/target
- Add `duration=0` support in `viewer.fitToView`, `CameraViewPlugin.animateToFitObject`, and `CameraViewPlugin.animateToTarget` — sets view instantly without animation
- `PopmotionPlugin.animateCamera` — `normalizeDuration` option scales animation duration based on travel distance and skips animation when camera is already at target. Enabled by default when duration is not explicitly provided.

### Fixed

- Fix `SwitchNodeBasePlugin` PickingPlugin ordering bug — now uses `viewer.forPlugin()` so PickingPlugin can be added in any order
- Fix `SwitchNodeBasePlugin.snapIcons()` — `return` changed to `continue` so all children get icons instead of exiting early
- Fix `BaseGroundPlugin.setGeometry()` — new geometry was never assigned to `_geometry`, making the method a no-op
- Fix `MaterialConfiguratorPlugin`/`SwitchNodePlugin` context menus not dismissing before dialog prompts
- Fix `ACameraControlsPlugin` — remove `@ts-expect-error` hacks, extract register/unregister methods
- Fix plugin package naming inconsistencies — 15 plugins had wrong names in README/CHANGELOG headings (missing `plugin-` prefix)
- Fix website plugin doc prev/next navigation — 41 pages had wrong links, now match sidebar order
- Fix broken doc links — wrong source paths (UndoManagerPlugin, SSAOPlugin), wrong example URLs (svg-renderer, glb-export), wrong NPM badge (svg-renderer), typos (PickingPLugin, HDRiGrounPlugin)
- Fix `RenderManager` — `renderTargetToCanvas`, `renderTargetToDataUrl`, and `exportRenderTarget` now accept `{texture}` / `{textures}` wrappers (e.g. standalone depth textures), blitting to a temp render target via `_withResolvedTarget` for pixel readback
- Fix `EXRExporter2` — handle data textures correctly
- Fix `RenderTargetPreviewPlugin` — use MRT render target with `textureIndex` for GBuffer previews instead of `{texture}` wrappers
- Fix `CurveUiHelper` ArcCurve — use `xRadius` instance property (not `aRadius` constructor param), sync `yRadius` to keep arcs circular

### Changed

- `SwitchNodePlugin` — implement context menus (Rename title, Rename node, Remove Section, Select) — previously stubbed
- Add documentation pages for base/abstract plugins: MaterialConfiguratorBasePlugin, SwitchNodeBasePlugin, AAssetManagerProcessStatePlugin, ACameraControlsPlugin, BaseImporterPlugin, PipelinePassPlugin, AScreenPassExtensionPlugin
- Add `base-ground-plugin` example
- Add TailwindCSSCDNPlugin to website sidebar
- Add 7 missing plugin doc pages to website with correct prev/next chain
- Add "Specialized Base Classes" section to plugin system guide
- Update cross-references across website docs to use relative links instead of API doc URLs
- `TweakpaneUiPlugin` — `setupPluginUi` "plugin not found" warning now shows PluginType/name for easier debugging
- `PickingPlugin` — `selectedObjectChanged` event now includes `objects` and `lastValues` arrays for multi-select
- `ObjectPicker` — `setSelected` now accepts arrays for multi-select, removed old multiselection TODOs
- `TransformControlsPlugin` — refactored to use `MultiSelectHelper`, supports multi-object transforms with undo/redo
- `HierarchyUiPlugin` (tweakpane-editor) — support Shift/Ctrl/Cmd click for multi-select in hierarchy panel, skip hierarchy rebuild for widget changes
- `BaseGroundPlugin` — ignore widget and widget root objects when refreshing ground transform
- Added pivot controls and pivot edit toolbar buttons to tweakpane editor
- Add CI publish workflow with automated build verification, npm publishing, and Discord notifications
- Move geometry generators (plane, box, sphere, circle, torus, cylinder, line) into core threepipe. `@threepipe/plugin-geometry-generator` now only provides the text generator and FontLibrary.
- Map/Set spread fixes for old node.js use.

## [0.4.4] - 2026-03-02

### Changed

- Fix shader patch error in `ClearcoatTintPlugin` material extension
- Add `AssetImporter.autoSetName` (default `true`), to control whether the asset name should be set automatically from the file name when importing from files/blobs.
- Add `TransformControlsPlugin.selectionFilterTest` to filter/swap objects that can be selected for transform controls.
- Set `allowOverride` `false` for materials in `TransformControls`
- `Object3DGeneratorPlugin` - separate `object-empty` and `object-group` to generate `Object3D` and `Group` respectively.
- Add `PolyhavenMaterialGLTFLoader` to load Polyhaven materials(called textures) available as glTF files.
- Add `timeline`(object), `resized`(boolean) to `preFrame` event in `ThreeViewer`
- Add editor snapshots in docs
- Add `preFrame` dispatch for plugins in `EntityComponentPlugin`
- Add documentation pages for webgi package plugins.
- Fix shadow map not being recreated when changing shadow map size from the UI (directional, spot, point), made `_mapSizeChanged` internal public function (from protected).
- Add ability to undo after removing constraints from an object from the UI.
- `ObjectConstraint.remove` now returns an undo function.  
- Add `uiConfig` for GLTF Animation Actions (for clipData). 
- Add `active` parameter in action clipData.
- Add `uiConfig` to `StatePropConfig` (for `Object3DComponent`)
- Remove `enabled` from `Object3DComponent`. It needs to be implemented in subclass if required.
- Add `TailwindCSSCDNPlugin`
- Add undo support in `Object3DGeneratorPlugin`.
- Add `undo`, `redo` helper functions in `UndoManagerPlugin`.

## [0.4.3] - 2025-12-01

### Changed

- `updateShaderProperties` now returns `void` instead of `this` in all objects implementing `IShaderPropertiesUpdater`
- `Object3DComponent` UI refresh fix.
- Use `trackUndo: false` on select event when a new object is generated with `Object3DGeneratorPlugin`.
- `PickingPlugin` renders a `folder` instead of `panel`
- Move `select` event type from `Object3DEventMap` to `IObject3DEventMap`
- Add `dispersion` to `PhysicalMaterial.MaterialProperties` for future three.js
- Refresh `RenderManager` `uiConfig` on property changes like resize.
- Check for empty files in `glbEncryptionPreparser` and `GLTFLoader2`, loading empty glb files now return an empty `Group` (can be controlled with `GLTFLoader2.AllowEmptyFiles`)
- Prefer `rootBlob` over `rootPath` when setting names in `AssetImporter`(only for assets loaded from files/blobs and without a name for the root asset)
- Add `groups` UI in geometry ui config
- Remove bounds for light intensity UI Config (for all lights)
- Rename `ecs` to `ecp` in `ComponentCtx` for `EntityComponentPlugin`
- Better error logging, several small fixes in `EntityComponentPlugin`
- `Object3DWidgetsPlugin` - add function `refreshObject` to check adn recreate widget for an object if required.
- Fix for `RootScene.refreshScene` being called multiple times on calling `setDirty` on the scene.
- Add context buttons to `Object3DComponent` uiConfig
- Sort `Object3DComponent` `uiConfig` based on where the properties are defined
- Lights - Add `uiConfig` for `name` property and its update event.
- Small improvements to camera and object uiconfig.
- Some refactor and added helper functions in `EntityComponentPlugin`.
- Support for non-standard `renderer.resetCurrentMaterial`(`WebGLRenderer`) in GBuffer, Depth and Normal material overrides.
- Export `MeshDepthMaterialOverride` and `MeshNormalMaterialOverride`
- Set `allowOverride` to `false` for helper(widget) materials.
- Add support for `overrideRenderEnvironment` in `RootScene`.
- Save last camera in the viewer when `activateMain` is called, to revert to the correct camera on `deactivateMain`

## [0.4.2] - 2025-10-27

- Several typescript and other fixes related to issues with some typescript versions/settings.
- Update three.js version in package.json `peerDependencies` to `r163`

## [0.4.0] - 2025-10-27

### Added

- Add `EntityComponentPlugin`, `Object3DComponent` to add reusable, serializable components to objects in the scene.
- Add `renderBackground` property to `ExtendedRenderPass`
- Add `toggleEnvironmentBackground` to `RootScene` and its uiConfig. Allows to toggle the background rendering between environment and separate background map.
- Add option `importAsModelRoot` in GLTFLoader2 options
- Support extras in GLTF document root during and save back when exporting a gltf file
- `GLTFLoader2` saves the current `path/resourcePath` as `resourcePath` in the gltf document extras/userData.
- Use the resourcePath saved in extras to resolve embedded assets if required/possible.
- Add `controlsMode` dropdown to `uiConfig` and serialize `controlsMode` in `OrthographicCamera2`, `PerspectiveCamera2`.
- Add `lastValue` property to `selectedObjectChanged` event in `ObjectPicker` and `PickingPlugin`
- Add automatic `type` to `ThreeSerialization.PrimitiveSerializer`
- Use `deserialize` `changeKey` to update camera projection matrix
- Automatically deserialize json files of serializable classes(with `serializableClassId`) when loaded with `AssetManager`.
- Add `showFar` to `CameraHelper2` to hide fructum and far plane.
- Export `ConvexHull` from three addons.
- `GLTFExporter2` - feature to ability to export extra resources present in any item/node's `userData`
- `GLTFExporter2` - bundle extra resources in glTF asset extras when a file is exported without viewer config. 
- `GLTFLoader2` - import asset's bundled resources if available in glTF asset extras
- `GLTFLoader2` - pass deserialized meta to `deserializeUserData` to resolve resource references.
- Add `importedBundledResources` to `RootSceneImportResult` (similar to `importedViewerConfig`).
- Add `meta` parameter to `toJSON` and `fromJSON` in `ThreeViewer`.
- Better event dispatcher in `ThreeViewer` to dispatch preFrame events with sorting order.
- Add parameter `inSceneRoot` to Object3DWidgetsPlugin (default false). If set to true, all objects in the `RootScene` will be attached a widget, otherwise only objects in `RootScene.modelRoot`.
- Add `_basePath` option in `GLTFExporter2` to clear from sub-asset uri if absolute URLs are used.

### Fixes

- Disable `rootPath` being set inside assets that are loaded from local files like when dropping or importing from file blobs.
- Fix for empty objects in CameraViewPlugin.animateToFitObject
- Subscribe to objects properly in `Object3DWidgetsPlugin` using `Object3DManager`.
- Removed sync plugins synchronously during viewer dispose.
- Fix crash when `TransformControlsPlugin` is attached to an ancestor of itself

### Changed

- Update three.js to [r163](https://github.com/mrdoob/three.js/wiki/Migration-Guide#162--r163).
- Deprecate `RootScene.envMapIntensity` in favor of `Scene.environmentIntensity` 
- Remove `RootScene.environment.rotation` in favor of `Scene.environmentRotation` 
- Remove `WebGLMultipleRenderTargets` since `WebGLRenderTarget` now supports `textureCount`, simplify render target functions.
- Support for `WebGL1` completely dropped since WebGL2 has high adoption now.
- Add `trackUndo` in `Object3DEventMap.select` (default `true`)
- Set default `name` of `RootScene` to 'RootScene'
- Do not attach `SelectionWidget` to an object that's not in the `RootScene` 
- Move renderManager above scene and timeline in `ThreeViewer` UI Config
- Keep the selection widget visible when transform controls are enabled
- Changed `autoScale` and `autoCenter` signature in `IObject3D`, they now return `void` instead of `this`
- Use object `visible` property to prevent extra updates in widget helpers when object is invisible.
- Improved type support when using `IObject3D`
- From three - When using an instance of HTMLImageElement for a texture, the renderer uses now naturalWidth and naturalHeight instead of width and height for computing the image dimensions. This enables simplifications on app level if the images are part of the DOM and resized with CSS.
- Set background blur inside CSS class instead of setting directly on element style in `LoadingScreenPlugin`

### Examples

- Add example - [entity-component-plugin](https://threepipe.org/examples/#entity-component-plugin/) - Sample usage of `EntityComponentPlugin` to add components to objects.
- Add example - [entity-component-custom](https://threepipe.org/examples/#entity-component-custom/) - Sample usage of `EntityComponentPlugin` with a custom component.
- Add example - [gltf-export-base-path](https://threepipe.org/examples/#gltf-export-base-path/) - Example showing the use of `viewer.export` to export a glTF(JSON) file while preserving resource/base path.

## [0.3.0] - 2025-10-13

### Added

- Add [`backgroundColor`](https://threepipe.org/docs/interfaces/ThreeViewerOptions.html#backgroundColor) to `ThreeViewerOptions` to set initial background color of the scene. Note that background map can be set by `load.background` in the options.
- Add `uiconfig` in `RootScene` to toggle transparent background.
- Add `backgroundTonemap` in `RootScene` to toggle tonemapping of background color and map.
- Add `Group2` class, use in `Object3DGeneratorPlugin` when creating empty object.
- Add `warn` parameter to `shaderReplaceString`
- Add `objectActionsUiConfig` to extended light classes (`AmbientLight2`, `DirectionalLight2`, `HemisphereLight2`, `PointLight2`, `RectAreaLight2`, `SpotLight2`) for consistent UI actions across light types.
- Dispatch `lightAdd`, `lightRemove` events, and track all lights in `Object3DManager`, add function `getLights`.
- Add `mapMode` to `ContactShadowGroundPlugin` (Values = `'alphaMap' | 'aoMap' | 'map'`), to control which slot the depth map is assigned to in the material. Default is `aoMap`.
- Add `refreshAttachedLight` to `CascadedShadowsPlugin` to be able to manually refresh the auto attached light.
- Add `near`, `far`, `controlsMode` settings to `makeICameraCommonUiConfig`
- Add `auto` to `GLTFLoader2.CreateUniqueNames` and `LoadFileOptions.createUniqueNames`. When set to auto (default), unique names are created only when importing a model root(scene)
- Add `ImportAssetOptions.cacheAsset`(default true), can be set to `false` to disable caching an asset(in asset manager cache if provided) when importing.
- Add parameter `uuid` in `MaterialManager.create` to set material uuid explicitly when creating a material.
- Add support for `forcedOverrideGeometry` in `IObject3D` to override geometry accessor of a mesh. (similar to `forcedOverrideMaterial`).
- Add `oldTexture`, `texture` to `environmentChanged` and `backgroundChanged` events in `RootScene`, `ISceneEventMap`.
- Add `RootScene.disposeTextures(clear = true)` to remove and dispose all textures set directly on the scene.
- Add `IViewerPlugin.constructor.PluginTags`, these can be set and used by plugins for filtering/categorisation etc
- Add `pickingMode` to `ObjectPicker` (defaults to `auto`)
- Add functions `isNonRelativeUrl` and `getFittingDistance`
- Add support for `userData.isPlaceholder` in `IGeometry` and `IMaterial` to mark them as placeholder that should not be saved
- Add `AssetExporter.exportHooks` for a better way to process individual object components/assets when exporting.
- Add support for placeholder materials during import and export of 'gltf' files. Materials with `userData.isPlaceholder` set to `true` are not exported and a dummy material is assigned during import.
- Add property `unregisterExtensionsOnRemove` in `MaterialManager`. Defaults to `false`. Hence by default, Material Extensions are not removed from material when its disposed or removed from the scene. 
- Add static property `JSONMaterialLoader.FindExistingMaterial`, if set to true, the loader will attempt to find any existing material with the same uuid from `MaterialManager` and deserialize into that. 
- Add static property `TypeAlias: string[]` to `IMaterial`
- Add a way to register custom `Importer` to import files with extension `json` and a custom `type` property
- Add support in `JSONMaterialLoader` to load material files with extension `json`. 
- Add `ThreeSerialization.PrimitiveSerializer` and `ThreeSerialization.MakeSerializable`.
- Add more information and examples for serialization in the [Serialization Guide](https://threepipe.org/guide/serialization.html). 
- Make many three.js utility classes serializable by default that support it like `Curve`, `Shape`(and their subclasses), `AnimationClip` etc
- Add `DynamicImportPlugin` as a sample plugin to demonstrate dynamic imports of modules plugins with hot reload.
- Add constructor parameter `attach` in `AHelperWidget` to be able to manually attach later in subclasses.
- Add utility function `getPlugins` in `ThreeViewer` to get plugins of a type or a parent type, support parent types in `addPluginListener` in `ThreeViewer`

### Changed

**Breaking changes**
- Set canvas style to `100%`(when viewer is created) if not explicitly set in canvas inline style and no `maxWidth`/`maxHeight` is set in css. This is done to prevent canvas auto-resizing to huge sizes when not set.
- Change `ThreeViewer.renderEnabled` functionality to run the animation loop and fire frame events, but skip rendering using the render manager.
- Changed default `mapMode` in `ContactShadowGroundPlugin` to `aoMap`, this is different from previous value of `alphaMap` and hence changes the default results from the plugin.
- Moved object material and geometry UI Config to `PickingPlugin`(from `object.uiConfig`). They are now populated only when the object is selected.
- Auto unwrap(ignore root and take children) single scene with the name `AuxScene` in glTF/glb files.
- Remove `IMaterialTemplate` and `IMaterialGenerator`, and static property `IMaterial.MaterialTempalate`, which are now replaced with `IMaterial['constructor']`.
- Remove `MaterialManager.templates`, replaced with `ThreeSerialization.SerializableMaterials`.

**Changes**
- Set `colorSpace` of texture returned by [dataTextureFromVec4](https://threepipe.org/docs/functions/dataTextureFromVec4.html) to `LinearSRGBColorSpace` to be consistent with other texture creation functions.
- Remove `uiconfig` for `tonemapBackground` in `TonemapPlugin` in favor of `backgroundTonemap` UI in `RootScene`.
- Better toggle for `autoNearFarEnabled` in `PickingPlugin`
  - Set `mapMode` to `alphaMap`, and `material.color` to `0x111111` to achieve the same result as before.
- Make `controlsCtors` public readonly in `ICamera`
- Avoid creating widgets for objects that have `userData.disableWidgets` set to `true`
- Use `options.exportExt` when exporting materials in `AssetExporter`
- Set `GLTFLoader2.CreateUniqueNames` to `auto` by default.
- Set asset/object/material/texture `name` to the file name being imported if it's empty string. Earlier the complete URL was set to `name`.
- `iMaterialCommons.getMapsForMaterial` now returns a `Map` of property names to textures.
- `iMaterialCommons.getMapsForObject3D` now returns a `Map` of property names to textures.
- Changed parameter type of `maps` in `checkTexMapReference` from `Set` to `Map`.
- Better `importFile` event file tracking in `AssetImporter` using some events from `LoadingManager`.
- Add `enableAutoNearFar` and `disableAutoNearFar` functions in `RootScene` and deprecate boolean `autoNearFarEnabled` property. These can be used by multiple plugins to enable/disable auto near/far without interfering with each other.
- `rootPath`(the path from where an asset was loaded) is now set in `userData` even when its relative/host-relative URL. It is now also set before the `processRawStart` event in `AssetImporter`.
- Change automatic material unregistration to happen when removed from the scene (unregister from Object3DManager), instead of material dispose.
- Remove `MaterialManager` from `SerializationMetaType`, and remove dependency of `MaterialManager` in `ThreeSerialization` and `MetaImporter`. Materials are now not immediately registered in `MaterialManager` when deserialized.
- Handle `null` (mouse) `pointer` in `TransformControls.js`
- Change `IImporter.ext` type to `ValOrFunc<string[]>` from `string[]`
- Simplify unregister logic in PickingPlugin when object is removed

### Fixes

- Sync `color` with the attached light in `CascadedShadowsPlugin`.
- Improve `attachedLight` handling in `CascadedShadowsPlugin`, to avoid issues when the light is added without `castShadow` flag.
- Use `exportExt` when exporting models in AssetExporter
- Avoid changing background color and dispatching events when the same color is passed to `RootScene.setBackgroundColor()`.
- Dispatch frame events and update timeline and object extensions when `ThreeViewer.renderEnabled` is `false`
- Subscribe to `texturesChanged` on objects and `backgroundChanged`, `environmentChanged` on scene in `Object3DManager` to correctly update texture references on objects.
- Avoid calling `controls.update`(camera) when `update` is defined but not a function.
- Catch uncaught errors and log as warnings when saving files/responses in storage/cache in `overrideThreeCache`
- Texture uuid save fix in `GLTFWriter2`
- Fix for plugin constructor replacing existing plugin when duplicate plugin is added to `ThreeViewer`
- Prevent internal three.js `Cache` from being patched multiple times
- Fix for `mainCameraChange` event not working in `EditorViewWidgetPlugin`
- `SSAAPlugin` now respects `camera.aspect` when `camera.autoAspect` is `false`.
- Fix for issues with far clipping in large scenes when using `PickingPlugin`

### Examples

- Add example - [gltf-export](https://threepipe.org/examples/#gltf-export/) - Example showing the use of `viewer.export` to export a glTF(JSON) file with and without embedded assets.
- Add example - [sky-shader-simple](https://threepipe.org/examples/#sky-shader-simple/) - Example showing a simple sky shader from three.js addons.
- Add example - [sky-shader-simple-ts](https://threepipe.org/examples/#sky-shader-simple-ts/) - TypeScript decorator(for UI and API) version of the above example.

## [0.2.0] - 2025-09-03

### Added

- Add `indexInParent` parameter to `AddObjectOptions`
- Add `projectionUpdated` parameter to `ICameraSetDirtyOptions`, which is set automatically when any projection related property is changed on cameras
- Add `Forced Linear Depth` (`material.userData.forcedLinearDepth`) to automatic material UI config under blending
- Add `IUniform.needsUpdate` type
- Add `autoRadius` to `SSAOPluginPass`
- Add `CascadedShadowsPlugin` for directional light shadows with cascades CSM. This is same as [three-csm](https://github.com/StrandedKitty/three-csm) implementation at the moment.

### Changed

- Cleanup in how `IObject3D.objectProcessor` is assigned and called
- Remove `objectProcessor` parameter in `iObjectCommons.upgradeObject3D`
- Dispatch `camera.setDirty` events when camera properties changed in `RootScene`
- Improve automatic `near`, `far` properties update in `RootScene`, when `autoNearFar` is `true`.
- Set default value for `minNearPlane` and `maxFarPlane` to `undefined`.
- Remove automatic call to `updateProjectionMatrix` when near/far are changed. It is called in `camera.setDirty()` now, hence `setDirty` needs to be called explicitly when changing it. Alternatively, `iCameraCommons.setNearFar()` can be used to change near/far and call `setDirty` automatically.
- Set mesh in `BaseGroundPlugin` invisible when the scene is empty.
- Set default value in cameras - `near = 0.1`, `far = 1000` to remain consistent with three.js defaults. These are applicable when `autoNearFar` is `false`.

### Fixed

- Fixes in `GBufferMaterial` rendering when `customGBufferMaterial` is used.

### Examples

- Add example - [cascaded-shadows-plugin-basic](https://threepipe.org/examples/#cascaded-shadows-plugin-basic/) - Sample usage of `CascadedShadowsPlugin`
- Add example - [three-csm-basic](https://threepipe.org/examples/#three-csm-basic/) - Sample usage of `CSM` addon in three.js directly without a plugin.


## [0.1.1] - 2025-09-01

### Fixes

- Revert `objectProcessor` change that resulted in breaking some material processing.

## [0.1.0] - 2025-09-01

### Changes

- Initial Framework Release.

[unreleased]: https://github.com/repalash/threepipe/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/repalash/releases/tag/v0.2.0
[0.1.0]: https://github.com/repalash/releases/tag/v0.1.0
