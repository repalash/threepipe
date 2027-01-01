import simpleCameraHelpers from './shaders/simpleCameraHelpers.glsl'
import cameraHelpers from './shaders/cameraHelpers.glsl'
import projectionHelpers from './shaders/projectionHelpers.glsl'
import randomHelpers from './shaders/randomHelpers.glsl'
import blueNoiseHelpers from './shaders/blueNoiseHelpers.glsl'
import defaultVertex from './shaders/defaultVertex.glsl'
import defaultFragment from './shaders/defaultFragment.glsl'
import voronoiNoise from './shaders/voronoiNoise.glsl'

export const shaderUtils = {
    projectionHelpers, simpleCameraHelpers, cameraHelpers, randomHelpers, blueNoiseHelpers, defaultVertex, defaultFragment, voronoiNoise,
}
