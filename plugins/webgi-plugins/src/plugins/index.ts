import {VelocityBufferPlugin} from './buffer/VelocityBufferPlugin'
import {BloomPlugin} from './postprocessing/BloomPlugin'
import {DepthOfFieldPlugin} from './postprocessing/DepthOfFieldPlugin'
import {SSContactShadowsPlugin} from './postprocessing/SSContactShadowsPlugin'
import {SSReflectionPlugin} from './postprocessing/SSReflectionPlugin'
import {TemporalAAPlugin} from './postprocessing/TemporalAAPlugin'
import {OutlinePlugin} from "./postprocessing/OutlinePlugin";
import {SSGIPlugin} from "./postprocessing/SSGIPlugin";
import {AnisotropyPlugin} from "./extras/AnisotropyPlugin";
import {AdvancedGroundPlugin} from "./extras/AdvancedGroundPlugin";
import {WatchHandsPlugin} from "./extras/WatchHandsPlugin";
import {TriplanarUVMappingPlugin} from './extras/TriplanarUVMappingPlugin'
import {ThinFilmLayerPlugin} from './extras/ThinFilmLayerPlugin'
import {LayeredMaterialPlugin} from './extras/LayeredMaterialPlugin'

export {TemporalAAPlugin, TemporalAAPluginPass} from './postprocessing/TemporalAAPlugin'
export {VelocityBufferPlugin, SSVelocityMaterial} from './buffer/VelocityBufferPlugin'
export type {VelocityBufferPluginPass, VelocityBufferPluginTarget} from './buffer/VelocityBufferPlugin'
export {BloomPlugin, BloomPluginPass} from './postprocessing/BloomPlugin'
export {SSReflectionPlugin, SSReflectionPluginPass, type SSReflectionPluginTarget} from './postprocessing/SSReflectionPlugin'
export {SSGIPlugin, SSGIPluginPass, type SSGIPluginTarget} from './postprocessing/SSGIPlugin'
export {SSContactShadowsPlugin} from './postprocessing/SSContactShadowsPlugin'
export {DepthOfFieldPlugin, DepthOfFieldPluginPass} from './postprocessing/DepthOfFieldPlugin'
export {OutlinePlugin, OutlineRenderPass, type OutlinePluginPass, type OutlinePluginTarget} from './postprocessing/OutlinePlugin'
export {AnisotropyPlugin, anisotropyGLTFExtension} from "./extras/AnisotropyPlugin";
export {AdvancedGroundPlugin} from "./extras/AdvancedGroundPlugin";
export {WatchHandsPlugin} from "./extras/WatchHandsPlugin";
export {TriplanarUVMappingPlugin, triplanarMappingGLTFExtension} from './extras/TriplanarUVMappingPlugin'
export {ThinFilmLayerPlugin, thinFilmLayerGLTFExtension} from './extras/ThinFilmLayerPlugin'
export {LayeredMaterialPlugin, layeredMaterialGLTFExtension} from './extras/LayeredMaterialPlugin'
export {AreaLightShadowPlugin, ambientDirections, areaSamples, casterSphere, casterState, ViewTurns} from './lighting/AreaLightShadowPlugin'
export {SoftboxPlugin} from './lighting/SoftboxPlugin'
export {PortraitCameraPlugin, lensPoint, shiftLens} from './camera/PortraitCameraPlugin'

/** The plugins that work together in one viewer. AreaLightShadowPlugin is not in it (every rect area light gets shadows with it), nor PortraitCameraPlugin (it takes the place of TonemapPlugin). */
export const webgiPlugins = [
    TemporalAAPlugin,
    VelocityBufferPlugin,
    BloomPlugin,
    SSReflectionPlugin,
    SSContactShadowsPlugin,
    DepthOfFieldPlugin,
    OutlinePlugin,
    SSGIPlugin,
    AnisotropyPlugin,
    AdvancedGroundPlugin,
    WatchHandsPlugin,
    TriplanarUVMappingPlugin,
    ThinFilmLayerPlugin,
    LayeredMaterialPlugin,
]
